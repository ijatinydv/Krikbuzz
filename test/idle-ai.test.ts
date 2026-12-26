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

test("background OpenAI runs only while a live viewer is connected", async (t) => {
  let calls = 0;
  const mock = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(chunk as Buffer));
    req.on("end", () => {
      calls++;
      const body = JSON.parse(Buffer.concat(chunks).toString() || "{}");
      const data = JSON.parse(body.messages?.[1]?.content || "null");
      const content = Array.isArray(data)
        ? data[0]?.options
          ? JSON.stringify(data.map(() => 0))
          : data[0]
        : "unknown";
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
  const child = spawn(process.execPath, ["server/index.ts", "--api-only"], {
    env: {
      ...process.env,
      PORT: String(appPort),
      HOST: "127.0.0.1",
      NODE_ENV: "test",
      DB_FILE: join(folder, "idle.sqlite"),
      TURSO_DATABASE_URL: "",
      TURSO_AUTH_TOKEN: "",
      OPENAI_API_KEY: "mock-only",
      OPENAI_API_BASE: "http://127.0.0.1:" + mockPort,
      SEED_DEMO_FAN: "",
      RENDER_EXTERNAL_URL: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.after(async () => {
    child.kill();
    await Promise.race([
      once(child, "exit"),
      new Promise((r) => setTimeout(r, 2000)),
    ]);
    mock.close();
    rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
  });
  const origin = "http://127.0.0.1:" + appPort;
  const started = Date.now();
  while (Date.now() - started < 15000) {
    try {
      const health = await fetch(origin + "/api/health");
      if (health.ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  await fetch(origin + "/api/health");
  await new Promise((r) => setTimeout(r, 12000));
  assert.equal(calls, 0, "idle health checks must not call OpenAI");

  const latest = async () =>
    (await fetch(origin + "/api/matches").then((r) => r.json()))[0].seq;
  const sockets = await Promise.all(
    Array.from({ length: 2 }, async () => {
      const ws = new WebSocket(
        "ws://127.0.0.1:" + appPort + "/ws?matchId=demo&since=" + (await latest()),
      );
      await once(ws, "open");
      ws.send("ping");
      return ws;
    }),
  );
  const beforeWatch = calls;
  await new Promise((r) => setTimeout(r, 14000));
  assert.ok(calls > beforeWatch, "viewers should resume batched commentary");

  for (const ws of sockets) ws.close();
  await new Promise((r) => setTimeout(r, 500));
  const afterClose = calls;
  const idleFrom = await latest();
  await fetch(origin + "/api/health");
  await new Promise((r) => setTimeout(r, 12000));
  assert.equal(calls, afterClose, "last disconnect must stop background AI");
  const idleTo = await latest();
  const idleBalls = (
    await fetch(origin + "/api/matches/demo/balls?since=" + idleFrom).then((r) =>
      r.json(),
    )
  ).balls.filter((b: { seq: number }) => b.seq <= idleTo);
  assert.ok(idleBalls.length >= 3);
  assert.ok(
    idleBalls.every((b: { assisted?: boolean }) => !b.assisted),
    "idle deliveries must keep factual commentary",
  );

  const reconnect = new WebSocket(
    "ws://127.0.0.1:" + appPort + "/ws?matchId=demo&since=" + idleTo,
  );
  await once(reconnect, "open");
  reconnect.send("ping");
  await new Promise((r) => setTimeout(r, 14000));
  const resumed = calls - afterClose;
  reconnect.close();
  assert.ok(resumed > 0, "reconnect should resume AI");
  assert.ok(
    resumed <= 3,
    "reconnect must not drain an idle backlog, got " + resumed,
  );
});
