import test from "node:test";
import assert from "node:assert/strict";
import { start, deliver, next, bucket, points } from "../server/cricket.ts";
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
