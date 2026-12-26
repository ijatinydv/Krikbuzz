import assert from "node:assert/strict";
import { once } from "node:events";
import WebSocket from "ws";
const base = (process.argv[2] || "http://localhost:3000").replace(/\/$/, "");
const url = base.replace(/^http/, "ws") + "/ws?matchId=demo&since=";
const latest = async () => {
  const r = await fetch(base + "/api/matches", {
    signal: AbortSignal.timeout(90000),
  });
  assert.equal(r.status, 200);
  return (await r.json())[0].seq;
};
const start = await latest();
const clients = [];
const now = () => performance.timeOrigin + performance.now();
async function watch(cursor) {
  const ws = new WebSocket(url + cursor, {
    handshakeTimeout: 30000,
    perMessageDeflate: false,
  });
  const c = { ws, seq: cursor, events: new Map() };
  clients.push(c);
  ws.on("message", (raw) => {
    const received = now();
    const b = JSON.parse(raw);
    if (b.type !== "ball") return;
    assert.equal(b.seq, c.seq + 1, "missing, duplicate or out of order");
    c.seq = b.seq;
    c.events.set(b.seq, { received, at: b.at });
  });
  await once(ws, "open");
  return c;
}
async function waitFor(group, last) {
  const deadline = now() + 45000;
  while (group.some((c) => c.seq < last)) {
    assert.ok(
      now() < deadline && group.every((c) => c.ws.readyState === 1),
      "client disconnected or timed out",
    );
    await new Promise((r) => setTimeout(r, 25));
  }
}
// At the moment the server samples its clock, the client clock lies
// between send and receipt. Use the worst-case end of the tightest bound.
async function sync(ws) {
  let upper = Infinity,
    lower = -Infinity;
  for (let i = 0; i < 5; i++) {
    const begin = now();
    const stamp = await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(Error("clock probe timeout")),
        5000,
      );
      function receive(raw) {
        const m = JSON.parse(raw);
        if (m.type !== "clock") return;
        clearTimeout(timer);
        ws.off("message", receive);
        resolve(m.at);
      }
      ws.on("message", receive);
      ws.send("clock");
    });
    lower = Math.max(lower, stamp - 1 - now());
    upper = Math.min(upper, stamp + 1 - begin);
  }
  return { upper, lower };
}
try {
  const t = now();
  const group = await Promise.all(
    Array.from({ length: 50 }, () => watch(start)),
  );
  console.log("50 handshakes (ms)", Math.round(now() - t));
  const before = await sync(group[0].ws);
  const from = await latest();
  await waitFor(group, from);
  const end = from + 6;
  await waitFor(group, end);
  const after = await sync(group[0].ws);
  const upper = Math.max(before.upper, after.upper);
  const samples = [];
  for (const c of group)
    for (let i = from + 1; i <= end; i++) {
      const e = c.events.get(i);
      samples.push(e.received - e.at + upper);
    }
  const reconnect = await watch(from);
  await waitFor([reconnect], end + 1);
  console.log(
    JSON.stringify({
      first: from + 1,
      last: end,
      ordered: samples.length,
      clockBounds: [before, after],
      maxUpperMs: Math.ceil(Math.max(...samples)),
      replayed: end - from,
      liveAfterReplay: true,
    }),
  );
  assert.ok(
    before.lower <= before.upper && after.lower <= after.upper,
    "clock estimates unstable",
  );
  assert.equal(samples.length, 300);
  assert.ok(
    Math.min(...samples) >= 0 && Math.max(...samples) < 1000,
    "cannot establish subsecond delivery",
  );
} finally {
  for (const c of clients) c.ws.terminate();
}
