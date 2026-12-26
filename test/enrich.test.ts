import test from "node:test";
import assert from "node:assert/strict";
import { deliver } from "../server/cricket.ts";
import { commentaries, commentary, highlights } from "../server/ai.ts";

test("local commentary covers every closely spaced delivery without OpenAI", async (t) => {
  let fetches = 0;
  t.mock.method(globalThis, "fetch", async () => {
    fetches++;
    throw Error("OpenAI must not run for commentary");
  });
  const batch = [0, 1, 2, 4, 6, "W", "Nb", "Wd"].map((outcome, i) => ({
    ...deliver(undefined, outcome),
    at: i * 2400,
    seq: i + 1,
    commentary: "fallback",
  }));
  const lines = await commentaries(batch);
  assert.equal(lines.length, 8);
  assert.equal(fetches, 0);
  assert.match(lines[3]!, /four/i);
  assert.match(lines[5]!, /wicket|out/i);
  assert.match(
    (await commentary(batch[0]))!,
    /R Sharma|Dot|no run|nothing|quiet/i,
  );
  const ended = { ...batch[0], state: { ...batch[0].state, ended: true } };
  assert.equal((await highlights(ended)).length, 3);
});
