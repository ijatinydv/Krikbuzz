import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const folder = mkdtempSync(join(tmpdir(), "krikbuzz-test-"));

import { execFileSync } from "node:child_process";
test("restart in a new process and replay across games and pages", () => {
  const env = {
    ...process.env,
    DB_FILE: join(folder, "replay.sqlite"),
    TURSO_DATABASE_URL: "",
    TURSO_AUTH_TOKEN: "",
  };
  const run = (body: string) =>
    execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `
import {tick,db,last,since,history} from "./server/store.ts"
Math.random=()=>0
${body}
db.close()
`,
      ],
      { env, encoding: "utf8" },
    );
  try {
    const original = JSON.parse(
      run(
        "for(let i=0;i<350;i++)await tick(true); console.log(JSON.stringify(await last()))",
      ),
    );
    assert.ok(original.game > 1);
    const result = JSON.parse(
      run(`
const restored=await last()
const next=await tick(true)
const seq=[]
for(;;){
const batch=await since(seq.at(-1)??3)
if(!batch.length)break
if(batch.length>128)throw Error("Oversized batch")
seq.push(...batch.map(b=>b.seq))
}
let streamed=""
for await(const part of history(3))streamed+=part
console.log(JSON.stringify({restored,next:next.seq,seq,stream:JSON.parse(streamed).balls.map(b=>b.seq)}))
`),
    );
    assert.deepEqual(result.restored, original);
    assert.equal(result.next, 351);
    assert.deepEqual(result.stream, result.seq);
    assert.deepEqual(
      result.seq,
      Array.from({ length: 348 }, (_, i) => i + 4),
    );
  } finally {
    rmSync(folder, { recursive: true, maxRetries: 3 });
  }
});
