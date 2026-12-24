import test from "node:test";
import assert from "node:assert/strict";
import { deliver } from "../server/cricket.ts";

test("model output cannot inject scores or bypass constrained moderation", async (t) => {
  process.env.OPENAI_API_KEY = "mock-only";
  const ai = await import("../server/ai.ts");
  const requests: {
    url: string;
    body: { model: string; reasoning_effort?: string };
  }[] = [];
  let content = "999 invented runs";
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    requests.push({ url, body: JSON.parse(String(init.body)) });
    return Response.json({ choices: [{ message: { content } }] });
  });
  const ball = {
    ...deliver(undefined, 4),
    seq: 1,
    at: 0,
    commentary: "P Cummins to R Sharma — Four!",
  };
  const answer = await ai.ask("Who is the top scorer?", ball);
  assert.match(answer.answer, /4 runs/);
  assert.doesNotMatch(answer.answer, /999/);
  assert.equal(requests[0].url, "https://api.openai.com/v1/chat/completions");
  assert.equal(requests[0].body.model, "gpt-6-luna");
  assert.equal(requests[0].body.reasoning_effort, "none");
  assert.equal(await ai.commentary(ball), undefined);
  content = "Four";
  assert.match((await ai.commentary(ball))!, /Four!/);
  content = "R Sharma";
  const named = await ai.ask("How many runs does Sharma have?", ball);
  assert.equal(named.source, "openai");
  assert.match(named.answer, /4 off 1/);
  assert.equal(named.evidence.runs, 4);
  content = "999";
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
