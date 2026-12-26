import assert from "node:assert/strict";
import test from "node:test";
import { STALE_MS, watching } from "../server/audience.ts";

test("health-only traffic is not a viewer", () => {
  assert.equal(watching([], Date.now()), false);
});

test("an open socket with a recent heartbeat counts as a viewer", () => {
  const now = 1_000_000;
  assert.equal(watching([{ readyState: 1, lastSeen: now - 1000 }], now), true);
});

test("closed or stale sockets do not keep AI active", () => {
  const now = 1_000_000;
  assert.equal(watching([{ readyState: 3, lastSeen: now }], now), false);
  assert.equal(
    watching([{ readyState: 1, lastSeen: now - STALE_MS - 1 }], now),
    false,
  );
});
