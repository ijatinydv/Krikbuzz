import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import type { IncomingMessage } from "node:http";
process.env.DB_FILE = ":memory:";
delete process.env.TURSO_DATABASE_URL;
delete process.env.TURSO_AUTH_TOKEN;
delete process.env.OPENAI_API_KEY;
const { api } = await import("../server/api.ts");
const { db, tick, last, since, board } = await import("../server/store.ts");
let token = "";
async function call(path: string, body?: object) {
  const req = Object.assign(Readable.from([JSON.stringify(body || {})]), {
    method: body ? "POST" : "GET",
    socket: { remoteAddress: "test" },
    headers: { authorization: "Bearer " + token },
  }) as unknown as IncomingMessage;
  return JSON.parse(
    JSON.stringify(
      await api(
        req,
        new URL("/api/" + path, "http://localhost"),
        () => {},
        () => tick(true),
      ),
    ),
  );
}
const demo = "matches/demo/";
test("full fan contract", async (t) => {
  t.mock.method(Math, "random", () => 0);
  await tick(true);
  assert.deepEqual(await call("health"), { status: "ok" });
  assert.equal((await call("matches"))[0].id, "demo");
  const user = {
    email: "fan@example.org",
    name: "Fan",
    password: "correct-pass",
    role: "admin",
  };
  assert.equal((await call("auth/signup", user)).user.role, "fan");
  token = (await call("auth/login", user)).token;
  await assert.rejects(call(demo + "simulate", {}), { status: 403 });
  const pick = { innings: 1, over: 2, bucket: "6-10" };
  await call(demo + "predictions", pick);
  await assert.rejects(call(demo + "predictions", pick), { status: 409 });
  await assert.rejects(call(demo + "predictions", { ...pick, over: 1 }), {
    status: 409,
  });
  while ((await last())!.state.legal < 12) await tick(true);
  assert.equal((await board()).length, 1);
  assert.deepEqual((await call(demo + "balls?since=2")).balls, await since(2));
  await assert.rejects(call(demo + "chat", { text: "you idiot" }), {
    status: 422,
  });
  for (let i = 0; i < 5; i++) await call(demo + "chat", { text: "Good game" });
  await assert.rejects(call(demo + "chat", { text: "Too fast" }), {
    status: 429,
  });
  assert.match(
    (await call(demo + "ask", { question: "Who is the top scorer?" })).answer,
    /No batter has scored yet/,
  );
  assert.match(
    (await call(demo + "ask", { question: "Predict 2035" })).answer,
    /only verify/,
  );
  await db.execute("UPDATE users SET role='admin'");
  await call(demo + "simulate", {});
  while ((await last())!.over < 20) await tick(true);
  const opening = { game: 1, innings: 2, over: 1, bucket: "0-5" };
  await call(demo + "predictions", opening);
  while ((await last())!.innings === 1) await tick(true);
  await assert.rejects(call(demo + "predictions", opening), { status: 409 });
  while ((await last())!.state.legal < 6) await tick(true);
  assert.equal((await board())[0].points, 13);
});
