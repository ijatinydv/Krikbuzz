import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { WebSocket } from "ws";

const folder = mkdtempSync(join(tmpdir(), "krikbuzz-idle-"));

async function listen(server: ReturnType<typeof createServer>) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error("No mock port");
  return address.port;
}

async function waitForHealth(origin: string) {
  const started = Date.now();
  while (Date.now() - started < 15000) {
    try {
      const health = await fetch(origin + "/api/health");
      if (health.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 50));
  }
  throw Error("server did not become healthy");
}

function startApp(appPort: number, mockPort: number, dbFile: string) {
  return spawn(process.execPath, ["server/index.ts", "--api-only"], {
    env: {
      ...process.env,
      PORT: String(appPort),
      HOST: "127.0.0.1",
      NODE_ENV: "test",
      DB_FILE: dbFile,
      TURSO_DATABASE_URL: "",
      TURSO_AUTH_TOKEN: "",
      OPENAI_API_KEY: "mock-only",
      OPENAI_API_BASE: "http://127.0.0.1:" + mockPort,
      SEED_DEMO_FAN: "",
      RENDER_EXTERNAL_URL: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
}

async function stop(child: ReturnType<typeof spawn>) {
  child.kill();
  await Promise.race([
    once(child, "exit"),
    new Promise((r) => setTimeout(r, 2000)),
  ]);
}

test("automatic match processing never calls OpenAI", async (t) => {
  let calls = 0;
  const bodies: unknown[] = [];
  const mock = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(chunk as Buffer));
    req.on("end", () => {
      calls++;
      const body = JSON.parse(Buffer.concat(chunks).toString() || "{}");
      bodies.push(body);
      const raw = body.messages?.[1]?.content || "null";
      const data = JSON.parse(raw);
      const text = String(data).toLowerCase();
      const content = text.includes("1983")
        ? "unknown"
        : text.includes("top scorer")
          ? "top"
          : "allow";
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          choices: [{ message: { content }, finish_reason: "stop" }],
        }),
      );
    });
  });
  const mockPort = await listen(mock);
  const probe = createServer();
  const appPort = await listen(probe);
  await new Promise((r) => probe.close(r));
  const dbFile = join(folder, "idle.sqlite");
  let child = startApp(appPort, mockPort, dbFile);
  t.after(async () => {
    await stop(child);
    mock.close();
    rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
  });
  const origin = "http://127.0.0.1:" + appPort;
  await waitForHealth(origin);
  const latest = async () =>
    (await fetch(origin + "/api/matches").then((r) => r.json()))[0].seq;
  const ballsSince = async (seq: number) =>
    (
      await fetch(origin + "/api/matches/demo/balls?since=" + seq).then((r) =>
        r.json(),
      )
    ).balls as {
      seq: number;
      batter: string;
      commentary: string;
      commentarySource?: string;
      summary?: string[];
      summarySource?: string;
      state: { ended?: boolean };
    }[];

  await fetch(origin + "/api/health");
  const idleFrom = await latest();
  await new Promise((r) => setTimeout(r, 800));
  assert.equal(calls, 0, "zero viewers and health checks must not call OpenAI");
  const idleTo = await latest();
  const idleBalls = (await ballsSince(idleFrom)).filter((b) => b.seq <= idleTo);
  assert.ok(idleBalls.length >= 3);
  assert.ok(idleBalls.length >= 3);
  assert.ok(
    idleBalls.every(
      (b) =>
        b.commentarySource === "local-ml" && b.commentary.includes(b.batter),
    ),
    "every idle delivery needs local ML commentary",
  );

  const sockets = await Promise.all(
    Array.from({ length: 50 }, async () => {
      const ws = new WebSocket(
        "ws://127.0.0.1:" +
          appPort +
          "/ws?matchId=demo&since=" +
          (await latest()),
      );
      await once(ws, "open");
      return ws;
    }),
  );
  const hiddenFrom = await latest();
  await new Promise((r) => setTimeout(r, 800));
  assert.equal(calls, 0, "50 connected or hidden-tab sockets must not call OpenAI");
  const watched = await ballsSince(hiddenFrom);
  assert.ok(watched.length >= 3);
  assert.ok(watched.every((b) => b.commentarySource === "local-ml"));

  const inningsDeadline = Date.now() + 60000;
  let summaries = (await ballsSince(0)).filter((b) => b.summary);
  while (summaries.length < 2 && Date.now() < inningsDeadline) {
    await new Promise((r) => setTimeout(r, 200));
    summaries = (await ballsSince(0)).filter((b) => b.summary);
  }
  assert.ok(summaries.length >= 2, "expected multiple completed innings");
  assert.ok(
    summaries.every(
      (b) =>
        b.summary?.length === 3 &&
        new Set(b.summary).size === 3 &&
        b.summarySource === "local-ml",
    ),
  );
  assert.equal(calls, 0, "completed innings must not call OpenAI");

  for (const ws of sockets) ws.close();
  await stop(child);
  child = startApp(appPort, mockPort, dbFile);
  await waitForHealth(origin);
  const restartFrom = await latest();
  const reconnect = new WebSocket(
    "ws://127.0.0.1:" + appPort + "/ws?matchId=demo&since=" + restartFrom,
  );
  await once(reconnect, "open");
  await new Promise((r) => setTimeout(r, 800));
  reconnect.close();
  assert.equal(calls, 0, "restart and reconnect must not call OpenAI");
  const resumed = await ballsSince(restartFrom);
  assert.ok(resumed.length >= 2);
  assert.ok(resumed.every((b) => b.commentarySource === "local-ml"));

  const answer = await fetch(origin + "/api/matches/demo/ask", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ question: "Who is the top scorer?" }),
  }).then((r) => r.json());
  assert.equal(answer.source, "openai");
  assert.ok(calls >= 1, "explicit Ask must call OpenAI");
  const afterAsk = calls;

  const user = {
    email: "fan@example.org",
    name: "Fan",
    password: "correct-pass",
  };
  await fetch(origin + "/api/auth/signup", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(user),
  });
  const login = await fetch(origin + "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(user),
  }).then((r) => r.json());
  const chat = await fetch(origin + "/api/matches/demo/chat", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + login.token,
    },
    body: JSON.stringify({ text: "Well played" }),
  });
  assert.equal(chat.status, 200);
  assert.ok(calls > afterAsk, "chat moderation must call OpenAI");
});
