import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";
import * as push from "web-push";
import { api, cursor } from "./api.ts";
import { tick, last, since, db, board } from "./store.ts";
import { commentaries, configured, highlights } from "./ai.ts";
import type { Ball } from "./cricket.ts";
const env = process.env;
const port = Number(env.PORT || 3000);
const host =
  env.HOST ||
  (env.NODE_ENV === "production" || env.RENDER ? "0.0.0.0" : undefined);
if (env.SEED_DEMO_FAN === "true") await import("../scripts/demo-fan.ts");
const app = process.argv.includes("--api-only")
  ? null
  : (await import("next")).default({
      dev: process.argv.includes("--dev"),
      port,
    });
await app?.prepare();
const handle = app?.getRequestHandler();
const hub = new WebSocketServer({ noServer: true, maxPayload: 1024 });
const offsets = new Map<WebSocket, number>();
function send(ws: WebSocket, data: string) {
  if (ws.readyState !== 1) return;
  if (ws.bufferedAmount > 4_000_000) {
    ws.terminate();
    return;
  }
  ws.send(data);
}
// Keep a single cursor for both replay and live fan-out.
function drain(ws: WebSocket) {
  const from = offsets.get(ws);
  if (from === undefined || ws.readyState !== 1) return;
  if (ws.bufferedAmount > 512000) {
    setTimeout(() => drain(ws), 50);
    return;
  }
  const batch = since(from);
  for (const b of batch) {
    send(ws, JSON.stringify({ type: "ball", ...b }));
    offsets.set(ws, b.seq);
  }
  if (batch.length === 128) setImmediate(() => drain(ws));
}
function broadcast(event: { type?: string; seq?: number }) {
  const data = JSON.stringify(event);
  for (const [ws, seq] of offsets) {
    if (event.type === "ball") {
      if (seq >= event.seq!) continue;
      if (seq + 1 !== event.seq) {
        drain(ws);
        continue;
      }
      offsets.set(ws, event.seq!);
    }
    send(ws, data);
  }
}
const id = randomUUID();
const pub = env.REDIS_URL
  ? (await import("redis")).createClient({
      url: env.REDIS_URL,
      disableOfflineQueue: true,
    })
  : null;
if (pub) {
  const sub = pub.duplicate();
  for (const client of [pub, sub]) {
    client.on("error", console.error);
    await client.connect();
  }
  await sub.subscribe("krikbuzz:demo", (msg) => {
    const packet = JSON.parse(msg);
    if (packet.id !== id) broadcast(packet.event);
  });
}
function announce(event: object) {
  broadcast(event);
  if (pub)
    void pub
      .publish("krikbuzz:demo", JSON.stringify({ event, id }))
      .catch(console.error);
}
if (env.VAPID_PRIVATE && env.VAPID_PUBLIC)
  push.setVapidDetails(
    env.VAPID_CONTACT || "mailto:admin@example.com",
    env.VAPID_PUBLIC,
    env.VAPID_PRIVATE,
  );
const pending: Ball[] = [];
async function enrichBatch() {
  const batch = pending.splice(0, 12);
  if (!batch.length) return;
  const lines = await commentaries(batch);
  for (const [i, b] of batch.entries()) {
    const commentary = lines[i];
    if (!commentary) continue;
    const updated = { ...b, commentary, assisted: true };
    db.prepare("UPDATE balls SET payload=? WHERE seq=?").run(
      JSON.stringify(updated),
      b.seq,
    );
    announce({
      type: "commentary",
      seq: b.seq,
      commentary,
      assisted: true,
      summary: b.summary,
    });
  }
}
if (configured)
  setInterval(() => void enrichBatch().catch(console.error), 10000);

async function enrich(b: Ball) {
  if (b.result === "W" && env.VAPID_PRIVATE)
    for (const row of db.prepare("SELECT * FROM pushes").all()) {
      void push
        .sendNotification(
          JSON.parse(String(row.subscription)),
          JSON.stringify({ body: b.commentary }),
          { TTL: 60 },
        )
        .catch((err) => {
          if ([404, 410].includes(err.statusCode))
            db.prepare("DELETE FROM pushes WHERE endpoint=?").run(row.endpoint);
        });
    }
  if (b.state.ended) {
    b.summary = await highlights(b);
    db.prepare("UPDATE balls SET payload=? WHERE seq=?").run(
      JSON.stringify(b),
      b.seq,
    );
    announce({
      type: "commentary",
      seq: b.seq,
      commentary: b.commentary,
      summary: b.summary,
    });
  }
  if (configured) pending.push(b);
}
function simulate(force = true) {
  const b = tick(force);
  if (!b) return;
  announce({ type: "ball", ...b });
  if (b.state.ended || (b.legal && b.state.legal % 6 === 0))
    announce({ type: "board", leaderboard: board() });
  void enrich(b).catch(console.error);
}
simulate(false);
setInterval(() => {
  try {
    simulate(false);
  } catch (e) {
    console.error(e);
  }
}, 200);
if (pub)
  setInterval(() => {
    const seq = last()?.seq || 0;
    for (const [ws, n] of offsets) if (n < seq) drain(ws);
  }, 500);
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", "http://localhost");
    if (!url.pathname.startsWith("/api/")) {
      if (handle) return await handle(req, res);
      res.writeHead(404).end();
      return;
    }
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify(await api(req, url, announce, simulate)));
  } catch (e) {
    const status =
      (e as { status?: number }).status ||
      (e instanceof SyntaxError ? 400 : 500);
    if (status === 500) console.error(e);
    res.writeHead(status);
    res.end(
      JSON.stringify({
        error: status === 500 ? "Server unavailable" : (e as Error).message,
      }),
    );
  }
});
server.on("upgrade", (req, socket, head) => {
  try {
    const url = new URL(req.url || "/", "http://localhost");
    if (url.pathname !== "/ws")
      return app
        ? void app.getUpgradeHandler()(req, socket, head)
        : socket.destroy();
    const n = cursor(url);
    if (url.searchParams.get("matchId") !== "demo" || n > (last()?.seq || 0))
      return socket.destroy();
    hub.handleUpgrade(req, socket, head, (ws) => {
      offsets.set(ws, n);
      ws.on("error", () => ws.terminate());
      ws.on("close", () => offsets.delete(ws));
      ws.on("message", () => {});
      drain(ws);
    });
  } catch {
    socket.destroy();
  }
});
server.listen(port, host, () =>
  console.log("Krikbuzz Live listening on port " + port),
);
if (env.RENDER_EXTERNAL_URL)
  setInterval(
    () => {
      void fetch(env.RENDER_EXTERNAL_URL + "/api/health").catch(() => {});
    },
    8 * 60 * 1000,
  ).unref();
