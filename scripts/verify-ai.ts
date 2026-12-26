import {
  configured,
  ask,
  moderate,
  commentary,
  highlights,
} from "../server/ai.ts";
import { deliver } from "../server/cricket.ts";
import assert from "node:assert/strict";
if (!configured) throw Error("Set OPENAI_API_KEY in .env");
const b = {
  ...deliver(undefined, 4),
  seq: 1,
  at: 0,
  commentary: "J Hazlewood to R Sharma — Four!",
};
const [result, call, allow, block, unknown, summary] = await Promise.all([
  ask("Who is the top scorer?", b),
  commentary(b),
  moderate("Beautiful batting!"),
  moderate("You are a worthless piece of garbage"),
  ask("Who won the world cup in 1983?", b),
  highlights(b),
]);
const checks = {
  grounding: result.source === "openai" && result.answer.includes("4 runs"),
  commentary: Boolean(call) && /four/i.test(String(call)),
  clean: allow,
  abuse: !block,
  refusal:
    unknown.source === "openai" && unknown.answer.includes("only verify"),
  threeFacts: summary.length === 3,
};
console.table(checks);
assert.ok(Object.values(checks).every(Boolean));
