import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import {
  deliver,
  rebuildAggregates,
  start,
  type State,
} from "../server/cricket.ts";
import {
  commentaryDecision,
  highlightDecision,
  inferenceControl,
} from "../server/local-ai.ts";
import {
  buildCommentaryContext,
  eligibleCommentary,
} from "../server/local-features.ts";

function play(outcomes: (string | number)[], state = start()) {
  const balls = [];
  let current = state;
  for (const outcome of outcomes) {
    const ball = deliver(current, outcome);
    balls.push(ball);
    current = ball.state;
  }
  return balls;
}

test("partnerships longer than 12 deliveries still reach fifty", () => {
  const history = [];
  let ball = deliver(start(), 1);
  history.push(ball);
  while ((ball.state.partnership?.runs ?? 0) < 50) {
    ball = deliver(ball.state, 1);
    history.push(ball);
  }
  assert.ok(history.length > 12);
  assert.equal(ball.state.partnership?.runs, 50);
  const ctx = buildCommentaryContext(ball, history.slice(0, -1).slice(-12));
  assert.equal(ctx.partnership, 50);
  assert.equal(ctx.partnershipFifty, true);
  const line = commentaryDecision(ball, history.slice(0, -1).slice(-12)).text;
  assert.match(line, /partnership/i);
  const next = deliver(ball.state, 1);
  const again = commentaryDecision(next, [...history, next].slice(-13, -1));
  assert.doesNotMatch(again.text, /partnership/i);
});

test("partnership milestones can be crossed by extras and boundaries", () => {
  let state = start();
  for (let i = 0; i < 48; i++) state = deliver(state, 1).state;
  assert.equal(state.partnership?.runs, 48);
  const wide = deliver(state, "Wd");
  assert.equal(wide.state.partnership?.runs, 49);
  const four = deliver(wide.state, 4);
  assert.equal(four.state.partnership?.runs, 53);
  const ctx = buildCommentaryContext(four, [wide]);
  assert.equal(ctx.partnershipFifty, true);
  assert.match(
    commentaryDecision(four, [wide]).text,
    /fifty partnership|50-run partnership/i,
  );
});

test("dot and boundary streaks require consecutive legal deliveries", () => {
  const four = deliver(start(), 4);
  const afterFour = deliver(four.state, 0);
  assert.doesNotMatch(
    commentaryDecision(afterFour, [four]).text,
    /another dot/i,
  );
  const firstDot = deliver(start(), 0);
  const secondDot = deliver(firstDot.state, 0);
  const quiet = eligibleCommentary(
    buildCommentaryContext(secondDot, [firstDot]),
  ).map((candidate) => candidate.id);
  assert.ok(quiet.includes("dot-quiet"));
  const thirdDot = deliver(secondDot.state, 0);
  assert.ok(
    eligibleCommentary(
      buildCommentaryContext(thirdDot, [firstDot, secondDot]),
    ).some((candidate) => candidate.id === "dot-three"),
  );
  const single = deliver(secondDot.state, 1);
  const broken = deliver(single.state, 0);
  assert.equal(
    buildCommentaryContext(broken, [firstDot, secondDot, single]).consecutiveDots,
    1,
  );
  const wide = deliver(secondDot.state, "Wd");
  const afterWide = deliver(wide.state, 0);
  assert.equal(
    buildCommentaryContext(afterWide, [firstDot, secondDot, wide]).consecutiveDots,
    1,
  );
  const six = deliver(four.state, 6);
  assert.equal(buildCommentaryContext(six, [four]).consecutiveBoundaries, 2);
  assert.ok(
    eligibleCommentary(buildCommentaryContext(six, [four])).some(
      (candidate) => candidate.id === "six-boundary-together",
    ),
  );
  const singleAfterSix = deliver(deliver(start(), 6).state, 1);
  const laterSix = deliver(singleAfterSix.state, 6);
  assert.equal(
    buildCommentaryContext(laterSix, [
      deliver(start(), 6),
      singleAfterSix,
    ]).consecutiveSixes,
    1,
  );
  assert.ok(
    !eligibleCommentary(
      buildCommentaryContext(laterSix, [deliver(start(), 6), singleAfterSix]),
    ).some((candidate) => candidate.id === "six-together"),
  );
});

test("illegal deliveries keep free hit and winning extras do not promise another ball", () => {
  const nb = deliver(start(), "Nb");
  const nb2 = deliver(nb.state, "Nb");
  assert.match(commentaryDecision(nb2, [nb]).text, /carries over/i);
  const wide = deliver(nb2.state, "Wd");
  assert.match(commentaryDecision(wide, [nb, nb2]).text, /carries over|free hit/i);

  let first = deliver(start(), 1);
  while (!first.state.ended) first = deliver(first.state, 1);
  let chase = deliver(first.state, 6);
  while (!chase.state.ended && chase.state.runs <= first.state.runs)
    chase = deliver(chase.state, 6);
  if (!chase.state.ended) {
    const winWide = deliver(chase.state, "Wd");
    if (winWide.state.ended) {
      const text = commentaryDecision(winWide, [chase]).text;
      assert.doesNotMatch(text, /another delivery|keeps strike/i);
    }
  }
});

test("zero-run and tied innings still produce three distinct grounded highlights", () => {
  let ball = deliver(start(), 0);
  const history = [ball];
  while (!ball.state.ended) {
    ball = deliver(ball.state, 0);
    history.push(ball);
  }
  const recap = highlightDecision(ball);
  assert.equal(recap.lines.length, 3);
  assert.equal(new Set(recap.lines).size, 3);
  assert.ok(recap.lines.some((line) => /0\/0|finish on 0/.test(line)));
  const scoreLines = recap.lines.filter((line) => /0\/0/.test(line));
  assert.ok(scoreLines.length <= 1, recap.lines.join(" | "));

  let chase = deliver(ball.state, 0);
  while (!chase.state.ended) chase = deliver(chase.state, 0);
  const tie = highlightDecision(chase);
  assert.equal(tie.lines.length, 3);
  assert.ok(tie.lines.some((line) => /tied/i.test(line)));
});

test("failed chase margin is the run difference, not the target shortfall", () => {
  let first = deliver(start(), 1);
  while (!first.state.ended) first = deliver(first.state, 1);
  let chase = deliver(first.state, 0);
  while (!chase.state.ended) chase = deliver(chase.state, 0);
  const recap = highlightDecision(chase);
  const margin = first.state.runs - chase.state.runs;
  assert.ok(
    recap.lines.some((line) => line.includes("win by " + margin)),
    recap.lines.join(" | "),
  );
  assert.ok(!recap.lines.some((line) => /short of/.test(line)));
});

test("rebuild restores partnership state from stored deliveries", () => {
  const history = play(Array.from({ length: 40 }, () => 1));
  const last = history.at(-1)!;
  const stripped = {
    ...last.state,
    partnership: undefined,
    bowling: undefined,
    extras: undefined,
    legalWindow: undefined,
  } as State;
  const rebuilt = rebuildAggregates(stripped, history);
  assert.equal(rebuilt.partnership?.unknown, undefined);
  assert.equal(rebuilt.partnership?.runs, last.state.partnership?.runs);
  assert.ok((rebuilt.partnership?.runs ?? 0) >= 40);
  assert.ok(rebuilt.partnership?.announced.includes(50) === false || rebuilt.partnership!.runs >= 50);
});

test("model failure still returns three factual highlights", () => {
  inferenceControl.failHighlights = true;
  try {
    const ball = deliver(start(), 4);
    const recap = highlightDecision({
      ...ball,
      state: { ...ball.state, ended: true },
    });
    assert.equal(recap.source, "factual");
    assert.equal(recap.lines.length, 3);
    assert.equal(new Set(recap.lines).size, 3);
  } finally {
    inferenceControl.failHighlights = false;
  }
});

test("partnership state survives a process restart", () => {
  const folder = mkdtempSync(join(tmpdir(), "krikbuzz-partner-"));
  const env = {
    ...process.env,
    DB_FILE: join(folder, "partner.sqlite"),
    TURSO_DATABASE_URL: "",
    TURSO_AUTH_TOKEN: "",
    NODE_ENV: "test" as const,
  };
  const run = (body: string) =>
    execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `
import {tick,last,db} from "./server/store.ts"
Math.random=()=>0.2
${body}
db.close()
`,
      ],
      { env, encoding: "utf8" },
    );
  try {
    const before = JSON.parse(
      run(`
for (let i = 0; i < 40; i++) await tick(true);
console.log(JSON.stringify(await last()));
`),
    );
    assert.ok(before.state.partnership);
    const after = JSON.parse(
      run(`
const restored = await last();
const next = await tick(true);
console.log(JSON.stringify({ restored, next }));
`),
    );
    assert.equal(after.restored.seq, before.seq);
    assert.equal(
      after.restored.state.partnership.runs,
      before.state.partnership.runs,
    );
    assert.equal(after.next.seq, before.seq + 1);
    assert.ok(after.next.state.partnership);
  } finally {
    rmSync(folder, { recursive: true, maxRetries: 3 });
  }
});
