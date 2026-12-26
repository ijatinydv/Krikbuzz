import assert from "node:assert/strict";
import { once } from "node:events";
import WebSocket from "ws";
const base = process.argv[2] || "http://localhost:3000";
const path = "/api/matches/demo/";
let token = "";
async function request(url, body, expected = 200) {
  const res = await fetch(base + url, {
    method: body ? "POST" : "GET",
    signal: AbortSignal.timeout(60000),
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + token,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  assert.equal(res.status, expected, url + " returned " + res.status);
  return res.json();
}
assert.deepEqual(await request("/api/health"), { status: "ok" });
const snapshot = await request(path + "snapshot");
const b = snapshot.balls.at(-1);
console.log(
  "Last delivery",
  b.seq,
  b.at,
  "AI",
  snapshot.ai,
  "push",
  !!snapshot.key,
);
assert.ok(snapshot.ai && b);
const [answer, refusal] = await Promise.all(
  ["Who is the top scorer?", "Who won the 1983 World Cup?"].map((question) =>
    request(path + "ask", { question }),
  ),
);
assert.equal(answer.source, "openai");
assert.equal(refusal.source, "openai");
assert.match(refusal.answer, /only verify/);
const { balls } = await request(path + "balls?since=" + (answer.seq - 1));
const saved = balls[0];
assert.equal(saved.seq, answer.seq);
const best = Math.max(...saved.state.players.map((p) => p.runs));
if (best) assert.ok(answer.answer.includes("with " + best + " runs"));
else assert.match(answer.answer, /No batter/);
assert.equal(saved.state.runs, answer.evidence.runs);
console.log("Verified stored runs, highest score and refusal at", answer.seq);
const auth = await request("/api/auth/login", {
  email: "viewer@krikbuzz.example",
  password: "StadiumDemo24!",
});
token = auth.token;
assert.equal(auth.user.role, "fan");
await request(path + "simulate", {}, 403);
await request(path + "chat", { text: "idiot" }, 422);
console.log("Demo login, admin denial and abuse rejection passed");
const first = (await request("/api/matches"))[0].seq;
const socket = new WebSocket(
  base.replace(/^http/, "ws") + "/ws?matchId=demo&since=" + first,
);
await once(socket, "open");
socket.send("ping");
await new Promise((r) => setTimeout(r, 16000));
const history = (await request(path + "balls?since=" + first)).balls;
socket.close();
assert.ok(history.length >= 6);
const settled = history.slice(0, 4);
for (const [i, ball] of history.entries()) {
  assert.equal(ball.seq, first + 1 + i);
  if (i)
    assert.ok(ball.at - history[i - 1].at <= 3000, "ball cadence exceeded 3s");
}
console.log(
  "Local ML commentary coverage",
  settled.filter((x) => x.commentarySource === "local-ml").length,
  "of",
  settled.length,
  "settled deliveries",
);
assert.ok(
  settled.every(
    (x) =>
      x.commentarySource === "local-ml" &&
      x.commentaryModel &&
      x.commentary.includes(x.batter),
  ),
);
const recap = history.find((x) => x.summary);
if (recap)
  assert.equal(recap.summary.length, 3, "completed innings need three highlights");
