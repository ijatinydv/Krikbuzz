import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import {
  start,
  deliver,
  next,
  bucket,
  points,
  rebuildAggregates,
} from "../server/cricket.ts";
const play = (xs: (string | number)[], s = start()) =>
  xs.reduce<ReturnType<typeof start>>((a, x) => deliver(a, x).state, s);
test("extras and protected delivery", () => {
  const s = play(["Nb", "Wd", "W", 4]);
  assert.deepEqual([s.overs, s.runs, s.wickets, s.runRate], ["0.2", 6, 0, 18]);
});
test("free hit carries over a wide and clears after a legal ball", () => {
  const afterNoBall = deliver(start(), "Nb").state;
  assert.equal(afterNoBall.free, true);
  const afterWide = deliver(afterNoBall, "Wd");
  assert.equal(afterWide.freeHit, true);
  assert.equal(afterWide.state.free, true);
  const afterLegal = deliver(afterWide.state, 0);
  assert.equal(afterLegal.freeHit, true);
  assert.equal(afterLegal.state.free, false);
});
test("end of over and odd run cancel rotations", () =>
  assert.equal(play([0, 0, 0, 0, 0, 1]).striker, 0));
test("all out then target and loop", () => {
  const s = play(Array(10).fill("W"));
  assert.equal(next(s).innings, 2);
  assert.equal(next(play([1], s)).game, 2);
});
test("bucket boundaries and adjacent points", () => {
  assert.deepEqual([5, 6, 10, 11].map(bucket), ["0-5", "6-10", "6-10", "11+"]);
  assert.deepEqual(
    [4, 8, 12].map((n) => points("0-5", bucket(n))),
    [10, 3, 0],
  );
});
test("opening wides stay in the new over total", () => {
  let state = play(Array(6).fill(0));
  assert.equal(state.legal, 6);
  state = deliver(state, "Wd").state;
  assert.equal(state.overRuns, 1);
  state = deliver(state, "Wd").state;
  assert.equal(state.overRuns, 2);
  state = deliver(state, 4).state;
  assert.equal(state.overRuns, 6);
});
test("consecutive no-balls at the start of an over keep every extra", () => {
  let state = play(Array(6).fill(1));
  assert.equal(state.overRuns, 6);
  state = deliver(state, "Nb").state;
  assert.equal(state.overRuns, 1);
  state = deliver(state, "Nb").state;
  assert.equal(state.overRuns, 2);
  state = deliver(state, "Nb").state;
  assert.equal(state.overRuns, 3);
});
test("mixed extras at the start of an over accumulate", () => {
  let state = play(Array(6).fill(0));
  for (const extra of ["Wd", "Nb", "Wd"] as const)
    state = deliver(state, extra).state;
  assert.equal(state.legal, 6);
  assert.equal(state.overRuns, 3);
  assert.equal(state.runs, 3);
});
test("prediction buckets include opening extras", () => {
  let state = play(Array(6).fill(0));
  state = play(["Wd", "Wd", 4, 4, 1, 0, 0, 0], state);
  assert.equal(state.legal, 12);
  assert.equal(state.overRuns, 11);
  assert.equal(bucket(state.overRuns ?? 0), "11+");
  assert.equal(bucket(9), "6-10");
});
test("powerplay snapshot is frozen after the sixth legal ball of the sixth over", () => {
  let state = start();
  while (state.legal < 36) state = deliver(state, 1).state;
  assert.deepEqual(state.powerplay, { runs: 36, wickets: 0 });
  const afterWide = deliver(state, "Wd");
  assert.equal(afterWide.over, 7);
  assert.deepEqual(afterWide.state.powerplay, { runs: 36, wickets: 0 });
  const afterNoBall = deliver(afterWide.state, "Nb");
  assert.deepEqual(afterNoBall.state.powerplay, { runs: 36, wickets: 0 });
  assert.equal(afterNoBall.state.runs, 38);
});
test("historical reconstruction preserves opening extras and powerplay", () => {
  const history = [];
  let state = start();
  for (let i = 0; i < 6; i++) {
    const ball = deliver(state, 1);
    history.push(ball);
    state = ball.state;
  }
  for (const extra of ["Wd", "Nb"] as const) {
    const ball = deliver(state, extra);
    history.push(ball);
    state = ball.state;
  }
  assert.equal(state.overRuns, 2);
  const extrasRebuilt = rebuildAggregates(state, history);
  assert.equal(extrasRebuilt.overRuns, 2);

  while (state.legal < 36) {
    const ball = deliver(state, 1);
    history.push(ball);
    state = ball.state;
  }
  const frozen = { ...state.powerplay };
  for (const extra of ["Wd", "Nb"] as const) {
    const ball = deliver(state, extra);
    history.push(ball);
    state = ball.state;
  }
  const rebuilt = rebuildAggregates(state, history);
  assert.equal(rebuilt.overRuns, 2);
  assert.deepEqual(rebuilt.powerplay, frozen);
});
test("restart keeps over totals, powerplay and scored buckets", () => {
  const folder = mkdtempSync(join(tmpdir(), "krikbuzz-over-"));
  const env = {
    ...process.env,
    DB_FILE: join(folder, "over.sqlite"),
    TURSO_DATABASE_URL: "",
    TURSO_AUTH_TOKEN: "",
    NODE_ENV: "test" as const,
  };
  const run = (body: string) =>
    execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `
import {tick,last,db,balls} from "./server/store.ts"
import {rebuildAggregates,bucket} from "./server/cricket.ts"
// Select a specific outcome from the simulator's first 15 overs.
async function bowl(index) {
  Math.random = () => (index + 0.5) / 19;
  return tick(true);
}
${body}
db.close()
`,
      ],
      { env, encoding: "utf8" },
    );
  try {
    const before = JSON.parse(
      run(`
for (let i = 0; i < 36; i++) await bowl(3); // singles
await db.execute("INSERT INTO picks VALUES(1,1,1,7,'6-10',NULL)");
await bowl(12); // wide
await bowl(13); // no-ball
const lastBall = await last();
const history = await balls(db, "WHERE game=? AND innings=? ORDER BY seq", lastBall.game, lastBall.innings);
const rebuilt = rebuildAggregates(lastBall.state, history);
const overBalls = history.filter((ball) => ball.over === lastBall.over);
const overSum = overBalls.reduce((n, ball) => n + ball.runs, 0);
console.log(JSON.stringify({ lastBall, rebuilt, overSum, bucket: bucket(lastBall.state.overRuns ?? 0) }));
`),
    );
    assert.equal(before.overSum, 2);
    assert.deepEqual(before.lastBall.state.powerplay, { runs: 36, wickets: 0 });
    assert.equal(before.lastBall.state.overRuns, before.overSum);
    assert.equal(before.rebuilt.overRuns, before.lastBall.state.overRuns);
    assert.deepEqual(before.rebuilt.powerplay, before.lastBall.state.powerplay);
    const after = JSON.parse(
      run(`
const restored = await last();
const history = await balls(db, "WHERE game=? AND innings=? ORDER BY seq", restored.game, restored.innings);
const rebuilt = rebuildAggregates(restored.state, history);
await bowl(9); // four, bringing the over to six including extras
for (let i = 0; i < 5; i++) await bowl(0);
const final = await last();
const points = (await db.execute("SELECT points FROM picks WHERE uid=1")).rows[0].points;
console.log(JSON.stringify({ restored, rebuilt, final, points }));
`),
    );
    assert.equal(after.restored.state.overRuns, before.lastBall.state.overRuns);
    assert.deepEqual(
      after.restored.state.powerplay,
      before.lastBall.state.powerplay,
    );
    assert.equal(after.rebuilt.overRuns, after.restored.state.overRuns);
    assert.deepEqual(after.rebuilt.powerplay, after.restored.state.powerplay);
    assert.equal(after.final.state.overRuns, 6);
    assert.equal(after.points, 10);
    assert.deepEqual(after.final.state.powerplay, before.lastBall.state.powerplay);
  } finally {
    rmSync(folder, { recursive: true, maxRetries: 3 });
  }
});
