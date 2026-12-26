import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { deliver, start } from "../server/cricket.ts";
import { localCommentary, localHighlights } from "../server/local-ai.ts";
import {
  COMMENTARY_CANDIDATES,
  fillCommentary,
  resultKey,
} from "../server/local-features.ts";

const evaluation = JSON.parse(
  readFileSync(new URL("../models/evaluation.json", import.meta.url), "utf8"),
);

test("held-out local models meet the recorded accuracy thresholds", () => {
  assert.ok(evaluation.commentary.heldOutAccuracy >= 0.9);
  assert.ok(evaluation.highlights.heldOut.meanOverlap >= 0.8);
  assert.equal(evaluation.commentary.heldOutExamples > 0, true);
});

test("every delivery result gets grounded local commentary from learned weights", () => {
  for (const outcome of [0, 1, 2, 4, 6, "W", "Wd", "Nb"] as const) {
    const ball = deliver(undefined, outcome);
    const line = localCommentary(ball);
    const allowed = COMMENTARY_CANDIDATES[resultKey(ball.result)].map((template) =>
      fillCommentary(template, ball),
    );
    assert.ok(allowed.includes(line), line);
    assert.match(line, new RegExp(ball.batter));
    assert.match(line, new RegExp(ball.bowler));
  }
});

test("completed innings receive three distinct ranked highlights", () => {
  let ball = deliver(start(), 4);
  while (!ball.state.ended) ball = deliver(ball.state);
  const highlights = localHighlights(ball);
  assert.equal(highlights.length, 3);
  assert.equal(new Set(highlights).size, 3);
  assert.ok(highlights.some((line) => line.includes(String(ball.state.runs))));
});

test("local inference stays cheap enough for Render Free", () => {
  const ball = deliver(undefined, 6);
  const started = process.hrtime.bigint();
  for (let i = 0; i < 2000; i++) localCommentary(ball);
  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  const memory = process.memoryUsage().heapUsed / 1024 / 1024;
  assert.ok(elapsedMs < 250, "2000 commentary inferences took " + elapsedMs + "ms");
  assert.ok(memory < 256, "heap used " + memory + "MB");
});
