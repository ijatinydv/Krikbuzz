import assert from "node:assert/strict";
import WebSocket from "ws";
const base = process.argv[2] || "http://localhost:3000";
const url = base.replace(/^http/, "ws") + "/ws?matchId=demo&since=";
const snapshot = async () =>
  (await (await fetch(base + "/api/matches")).json())[0].seq;
const first = await snapshot();
let max = 0;
function watch(from, count, measure) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url + from);
    const timeout = setTimeout(() => {
      ws.terminate();
      reject(Error("stream timeout"));
    }, 30000);
    let seq = from;
    ws.on("error", reject);
    ws.on("message", (data) => {
      const b = JSON.parse(data);
      if (b.type !== "ball") return;
      assert.equal(b.seq, ++seq);
      if (measure && seq > from + 1) max = Math.max(max, Date.now() - b.at);
      if (seq === from + count) {
        clearTimeout(timeout);
        ws.close();
        resolve(seq);
      }
    });
  });
}
await Promise.all(Array.from({ length: 50 }, () => watch(first, 5, true)));
await watch(first, 6, false);
console.log(
  "50 ordered streams and reconnect passed. Max delay (ms), excluding first delivery:",
  max,
);
assert.ok(max < 1000);
