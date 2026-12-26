import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { WebSocketServer, WebSocket } from "ws";
import * as push from "web-push";
import { api, cursor } from "./api.ts";
import {
  tick,
  last,
  since,
  db,
  board,
  rows,
  run,
  saveBall,
  persistentRemote,
  history,
} from "./store.ts";
import { commentaries, configured, highlights } from "./ai.ts";
import { STALE_MS, watching } from "./audience.ts";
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
const lastSeen = new Map<WebSocket, number>();
function viewers() {
  return [...offsets.keys()].map((ws) => ({
    readyState: ws.readyState,
    lastSeen: lastSeen.get(ws) ?? 0,
  }));
}
function live() {
  return watching(viewers());
}
function touch(ws: WebSocket) {
  lastSeen.set(ws, Date.now());
}
function send(ws: WebSocket, data: string) {
  if (ws.readyState !== 1) return;
  if (ws.bufferedAmount > 4_000_000) {
    ws.terminate();
    return;
  }
  ws.send(data);
}
// Keep a single cursor for both replay and live fan-out.
const replaying = new Set<WebSocket>();
let highWater = (await last())?.seq ?? 0;
async function drain(ws: WebSocket) {
  if (replaying.has(ws)) return;
  replaying.add(ws);
  try {
    while (ws.readyState === WebSocket.OPEN) {
      const from = offsets.get(ws);
      if (from === undefined || from >= highWater) return;
      if (ws.bufferedAmount > 512000) {
        await new Promise((r) => setTimeout(r, 50));
        continue;
      }
      const batch = await since(from);
      if (!batch.length) throw Error("Replay gap");
      for (const b of batch) {
        if (ws.readyState !== WebSocket.OPEN) return;
        send(ws, JSON.stringify({ type: "ball", ...b }));
        offsets.set(ws, b.seq);
      }
    }
  } catch {
    ws.terminate();
  } finally {
    replaying.delete(ws);
  }
}
function broadcast(event: { type?: string; seq?: number }) {
  if (event.type === "ball") highWater = Math.max(highWater, event.seq!);
  const data = JSON.stringify(event);
  for (const [ws, seq] of offsets) {
    if (event.type === "ball") {
      if (replaying.has(ws) || seq >= event.seq!) continue;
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
const retried = new Set<number>();
async function enrichBatch() {
  if (!live()) {
    pending.length = 0;
    retried.clear();
    return;
  }
  const batch = pending.splice(0, 12);
  if (!batch.length) return;
  const lines = await commentaries(batch);
  for (const [i, b] of batch.entries()) {
    const commentary = lines[i];
    if (!commentary) {
      if (!retried.has(b.seq)) {
        retried.add(b.seq);
        pending.push(b);
      } else retried.delete(b.seq);
      continue;
    }
    retried.delete(b.seq);
    const updated = { ...b, commentary, assisted: true };
    await saveBall(updated);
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
    for (const row of await rows(db, "SELECT * FROM pushes")) {
      void push
        .sendNotification(
          JSON.parse(String(row.subscription)),
          JSON.stringify({ body: b.commentary }),
          { TTL: 60 },
        )
        .catch((err) => {
          if ([404, 410].includes(err.statusCode))
            void run(
              db,
              "DELETE FROM pushes WHERE endpoint=?",
              row.endpoint,
            ).catch(console.error);
        });
    }
  if (b.state.ended) {
    b.summary = await highlights(b, live());
    await saveBall(b);
    announce({
      type: "commentary",
      seq: b.seq,
      commentary: b.commentary,
      summary: b.summary,
    });
  }
  if (configured && live()) pending.push(b);
}
let nextAt = 0;
async function simulate(force = true) {
  const b = await tick(force);
  if (!b) return;
  nextAt = b.at + 2390;
  announce({ type: "ball", ...b });
  void enrich(b).catch(console.error);
  if (b.state.ended || (b.legal && b.state.legal % 6 === 0))
    announce({ type: "board", leaderboard: await board() });
}
async function pump() {
  try {
    await simulate(false);
  } catch (e) {
    console.error(e);
  }
  setTimeout(pump, Math.max(120, nextAt - Date.now()));
}
await pump();
if (pub)
  setInterval(async () => {
    try {
      highWater = Math.max(highWater, (await last())?.seq ?? 0);
      for (const [ws, n] of offsets) if (n < highWater) void drain(ws);
    } catch (e) {
      console.error(e);
    }
  }, 500);
console.log("Storage:", persistentRemote ? "Turso" : "local SQLite");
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
    if (req.method === "GET" && url.pathname === "/api/matches/demo/balls") {
      const after = cursor(url);
      await pipeline(Readable.from(history(after)), res);
      return;
    }
    res.end(JSON.stringify(await api(req, url, announce, simulate)));
  } catch (e) {
    if (res.headersSent || res.destroyed) return;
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
    if (url.searchParams.get("matchId") !== "demo" || n > highWater)
      return socket.destroy();
    hub.handleUpgrade(req, socket, head, (ws) => {
      offsets.set(ws, n);
      touch(ws);
      ws.on("error", () => ws.terminate());
      ws.on("close", () => {
        offsets.delete(ws);
        lastSeen.delete(ws);
        if (!live()) {
          pending.length = 0;
          retried.clear();
        }
      });
      ws.on("pong", () => touch(ws));
      ws.on("message", (raw) => {
        touch(ws);
        if (raw.toString() === "clock")
          send(ws, JSON.stringify({ type: "clock", at: Date.now() }));
      });
      drain(ws);
    });
  } catch {
    socket.destroy();
  }
});
setInterval(() => {
  const now = Date.now();
  for (const ws of offsets.keys()) {
    if (now - (lastSeen.get(ws) ?? 0) > STALE_MS) ws.terminate();
    else if (ws.readyState === 1) ws.ping();
  }
  if (!live()) {
    pending.length = 0;
    retried.clear();
  }
}, 15000).unref();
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
