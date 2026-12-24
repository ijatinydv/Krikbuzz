import test from "node:test";
import assert from "node:assert/strict";
import { shouldEnrichBackground } from "../server/ai.ts";

test("background commentary and recap call the model only when a fan is connected", () => {
  assert.equal(shouldEnrichBackground(0), false);
  assert.equal(shouldEnrichBackground(1), true);
  assert.equal(shouldEnrichBackground(12), true);
});

test("background commentary calls the model at most once every 10 seconds", () => {
  const now = 20_000;
  assert.equal(shouldEnrichBackground(1, 0, now), true);
  assert.equal(shouldEnrichBackground(1, now - 9_999, now), false);
  assert.equal(shouldEnrichBackground(1, now - 10_000, now), true);
  assert.equal(shouldEnrichBackground(0, 0, now), false);
});
