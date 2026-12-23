import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const folder = mkdtempSync(join(tmpdir(), "krikbuzz-test-"));
process.env.DB_FILE = join(folder, "replay.sqlite");
test("reopen SQLite at the same cursor, replay across games in order", async (t) => {
  t.mock.method(Math, "random", () => 0);
  const original = await import("../server/store.ts");
  try {
    for (let i = 0; i < 350; i++) original.tick(true);
    const last = original.last()!;
    assert.ok(last.game > 1);
    original.db.close();
    const reloaded = (await import(
      "../server/store.ts?reopen" as string
    )) as typeof original;
    try {
      assert.deepEqual(reloaded.last(), last);
      const next = reloaded.tick(true)!;
      assert.equal(next.seq, 351);
      let cursor = 3;
      for (;;) {
        const batch = reloaded.since(cursor);
        if (!batch.length) break;
        assert.ok(batch.length <= 128);
        for (const ball of batch) assert.equal(ball.seq, ++cursor);
      }
      assert.equal(cursor, 351);
    } finally {
      reloaded.db.close();
    }
  } finally {
    if (original.db.isOpen) original.db.close();
    rmSync(folder, { recursive: true });
  }
});
