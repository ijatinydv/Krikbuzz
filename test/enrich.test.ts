import test from "node:test";
import assert from "node:assert/strict";
import { deliver } from "../server/cricket.ts";
test("one model selection per delivery without dropping closely spaced balls", async (t) => {
  process.env.OPENAI_API_KEY = "mock-only";
  const { commentaries } = await import("../server/ai.ts");
  const batch = [0, 1, 2, 4, 6, "W", "Nb", "Wd"].map((outcome, i) => ({
    ...deliver(undefined, outcome),
    at: i * 2400,
    seq: i + 1,
    commentary: "fallback",
  }));
  let content = "[0,1,0,0,2,1,0,0]";
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ choices: [{ message: { content } }] }),
  );
  const lines = await commentaries(batch);
  assert.equal(lines.filter(Boolean).length, 8);
  assert.match(lines[3]!, /Four!/);
  assert.match(lines[5]!, /Out!/);
  content = "[1,0]";
  assert.deepEqual(await commentaries(batch), []);
  content = "[999]";
  assert.equal((await commentaries(batch.slice(0, 1)))[0], undefined);
});
