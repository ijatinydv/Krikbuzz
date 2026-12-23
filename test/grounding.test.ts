import test from "node:test";
import assert from "node:assert/strict";
import { deliver } from "../server/cricket.ts";

test("model output cannot inject scores or bypass constrained moderation", async (t) => {
  process.env.LLM_MODEL = "test";
  process.env.LLM_KEY = "test";
  const ai = await import("../server/ai.ts");
  let content = "999 invented runs";
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ choices: [{ message: { content } }] }),
  );
  const ball = {
    ...deliver(undefined, 4),
    seq: 1,
    at: 0,
    commentary: "P Cummins to R Sharma — Four!",
  };
  const answer = await ai.ask("Who is the top scorer?", ball);
  assert.match(answer.answer, /4 runs/);
  assert.doesNotMatch(answer.answer, /999/);
  assert.equal(await ai.describe(ball), ball.commentary);
  assert.equal(await ai.moderate("hi"), false);
  content = "allow";
  assert.equal(await ai.moderate("hi"), true);
  content = "unknown";
  assert.match(
    (await ai.ask("What happened in the 1990s?", ball)).answer,
    /only verify/,
  );
  assert.equal((await ai.highlights(ball)).length, 3);
});
