import test from "node:test";
import assert from "node:assert/strict";
import { shouldEnrichBackground } from "../server/ai.ts";

test("background commentary and recap call the model only when a fan is connected", () => {
  assert.equal(shouldEnrichBackground(0), false);
  assert.equal(shouldEnrichBackground(1), true);
  assert.equal(shouldEnrichBackground(12), true);
});
