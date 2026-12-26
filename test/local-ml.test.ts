import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { deliver, start } from "../server/cricket.ts";
import {
  commentaryDecision,
  highlightDecision,
  inferenceControl,
  localCommentary,
  localHighlights,
} from "../server/local-ai.ts";
import {
  COMMENTARY_CANDIDATE_LIST,
  buildCommentaryContext,
  eligibleCommentary,
  fillCommentary,
} from "../server/local-features.ts";
import { deliveryNotation } from "../server/format.ts";

const evaluation = JSON.parse(
  readFileSync(new URL("../models/evaluation.json", import.meta.url), "utf8"),
);

test("held-out local models meet the recorded agreement thresholds", () => {
  assert.ok(evaluation.commentary.heldOutAgreement >= 0.45);
  assert.ok(evaluation.highlights.heldOut.meanOverlap >= 0.6);
  assert.ok(evaluation.highlights.heldOut.semanticDiversity >= 0.99);
  assert.equal(evaluation.commentary.heldOutDeliveries > 0, true);
});

test("delivery notation matches the scoreboard", () => {
  const first = deliver(undefined, 0);
  assert.equal(first.over, 1);
  assert.equal(first.delivery, 1);
  assert.equal(deliveryNotation(first.over, first.delivery), "0.1");
  let ball = first;
  while (ball.state.legal < 6) ball = deliver(ball.state, 0);
  assert.equal(deliveryNotation(ball.over, ball.delivery), "0.6");
  const second = deliver(ball.state, 1);
  assert.equal(deliveryNotation(second.over, second.delivery), "1.1");
  let last = second;
  while (last.state.legal < 120) last = deliver(last.state, 0);
  assert.equal(deliveryNotation(last.over, last.delivery), "19.6");
});

test("every delivery result gets grounded local commentary from learned weights", () => {
  for (const outcome of [0, 1, 2, 4, 6, "W", "Wd", "Nb"] as const) {
    const ball = deliver(undefined, outcome);
    const decision = commentaryDecision(ball);
    const ctx = buildCommentaryContext(ball);
    const allowed = eligibleCommentary(ctx).map((candidate) =>
      fillCommentary(candidate.text, ctx),
    );
    assert.equal(decision.source, "local-ml", decision.text);
    assert.ok(
      allowed.includes(decision.text) || decision.template === "factual",
      decision.text,
    );
    assert.match(decision.text, new RegExp(ball.batter));
    assert.doesNotMatch(decision.text, /Free hit does not apply/);
    assert.doesNotMatch(decision.text, /\b1\.1\b/);
  }
});

test("free hits carry across consecutive illegal deliveries", () => {
  const first = deliver(undefined, "Nb");
  assert.equal(first.state.free, true);
  assert.match(localCommentary(first), /free hit follows/i);
  const second = deliver(first.state, "Nb");
  assert.equal(second.freeHit, true);
  assert.equal(second.state.free, true);
  assert.match(localCommentary(second, [first]), /carries over/i);
  const wide = deliver(second.state, "Wd");
  assert.equal(wide.freeHit, true);
  assert.equal(wide.state.free, true);
  assert.match(localCommentary(wide, [first, second]), /carries over|free hit/i);
  const legal = deliver(wide.state, 4);
  assert.equal(legal.freeHit, true);
  assert.equal(legal.state.free, false);
  assert.match(localCommentary(legal, [first, second, wide]), /free hit/i);
});

test("an innings-ending extra does not promise another delivery", () => {
  let ball = deliver(start(), 1);
  while (ball.state.legal < 120) ball = deliver(ball.state, 1);
  const first = ball.state;
  let chase = deliver(first, 0);
  while (!chase.state.ended && chase.state.runs < first.runs)
    chase = deliver(chase.state, 6);
  if (chase.state.ended) {
    const last = chase;
    assert.equal(last.state.free, false);
    assert.doesNotMatch(localCommentary(last), /free hit follows|carries over/i);
    return;
  }
  const extra = deliver(chase.state, "Nb");
  if (extra.state.ended) {
    assert.equal(extra.state.free, false);
    assert.doesNotMatch(
      localCommentary(extra),
      /free hit follows|carries over|free hit next/i,
    );
  }
});

test("consecutive dots stay accurate without repeating one template", () => {
  let ball = deliver(undefined, 0);
  const recent = [{ ...ball, commentaryTemplate: commentaryDecision(ball).template }];
  const lines = [commentaryDecision(ball).text];
  const templates = [recent[0].commentaryTemplate];
  for (let i = 0; i < 3; i++) {
    ball = deliver(ball.state, 0);
    const decision = commentaryDecision({ ...ball, seq: i + 2 }, recent);
    lines.push(decision.text);
    templates.push(decision.template);
    recent.push({ ...ball, commentaryTemplate: decision.template });
  }
  assert.equal(lines.length, 4);
  assert.ok(lines.every((line) => /dot|no run|nothing|quiet|tied down/i.test(line)));
  assert.ok(new Set(templates).size >= 2, templates.join(","));
  assert.match(lines.at(-1)!, /three dots|tied down|dot|no run/i);
});

test("completed innings receive three semantically distinct highlights", () => {
  let ball = deliver(start(), 4);
  const history = [ball];
  while (!ball.state.ended) {
    ball = deliver(ball.state);
    history.push(ball);
  }
  const decision = highlightDecision(ball, history);
  assert.equal(decision.lines.length, 3);
  assert.equal(new Set(decision.lines).size, 3);
  assert.ok(decision.lines.some((line) => line.includes(String(ball.state.runs))));
  assert.ok(decision.lines.every((line) => !/Verified innings fact/.test(line)));
  const batting = decision.lines.filter((line) =>
    ball.state.players.some(
      (player) => player.runs && line.includes(player.name),
    ),
  );
  const names = batting.flatMap((line) =>
    ball.state.players
      .filter((player) => line.includes(player.name))
      .map((player) => player.name),
  );
  assert.equal(new Set(names).size, names.length);
});

test("inference failure returns factual commentary and still yields three highlights", () => {
  inferenceControl.failCommentary = true;
  inferenceControl.failHighlights = true;
  try {
    const ball = deliver(undefined, 6);
    const commentary = commentaryDecision(ball);
    assert.equal(commentary.source, "factual");
    assert.match(commentary.text, /R Sharma/);
    const highlights = highlightDecision({
      ...ball,
      state: { ...ball.state, ended: true },
    });
    assert.equal(highlights.lines.length, 3);
    assert.equal(new Set(highlights.lines).size, 3);
  } finally {
    inferenceControl.failCommentary = false;
    inferenceControl.failHighlights = false;
  }
});

test("every commentary candidate names the batter", () => {
  assert.ok(
    COMMENTARY_CANDIDATE_LIST.every((candidate) =>
      candidate.text.includes("{batter}"),
    ),
  );
});

test("milestones, chase wins, all-outs and ties stay factual", () => {
  let ball = deliver(start(), 6);
  const history = [ball];
  while (!ball.state.players.some((player) => player.runs >= 50) && !ball.state.ended) {
    ball = deliver(ball.state, 6);
    history.push(ball);
  }
  const fifty = history.find((item, i) => {
    const prev = history[i - 1]?.state.players.find((p) => p.name === item.batter);
    const now = item.state.players.find((p) => p.name === item.batter);
    return (now?.runs ?? 0) >= 50 && (prev?.runs ?? 0) < 50;
  });
  if (fifty) {
    const line = localCommentary(fifty, history.slice(0, history.indexOf(fifty)));
    assert.match(line, /fifty|hundred/i);
    assert.match(line, new RegExp(fifty.batter));
  }

  const allOutHistory = [];
  let allOut = deliver(start(), "W");
  allOutHistory.push(allOut);
  while (!allOut.state.ended) {
    allOut = deliver(allOut.state, "W");
    allOutHistory.push(allOut);
  }
  assert.equal(allOut.state.wickets, 10);
  assert.match(localCommentary(allOut, allOutHistory.slice(0, -1)), /all out|out/i);
  const allOutRecap = highlightDecision(allOut, allOutHistory);
  assert.equal(allOutRecap.lines.length, 3);
  assert.ok(allOutRecap.lines.some((line) => /bowled out|10 wickets|all out/i.test(line) || line.includes(String(allOut.state.runs))));

  let first = deliver(start(), 0);
  while (!first.state.ended) first = deliver(first.state, 0);
  let chase = deliver(first.state, 0);
  while (!chase.state.ended) chase = deliver(chase.state, 0);
  assert.equal(chase.state.runs, first.state.runs);
  assert.match(localCommentary(chase), /tied/i);
  const tieRecap = highlightDecision(chase, [chase]);
  assert.ok(tieRecap.lines.some((line) => /tied/i.test(line)));

  let winFirst = deliver(start(), 1);
  while (!winFirst.state.ended) winFirst = deliver(winFirst.state, 1);
  let win = deliver(winFirst.state, 6);
  while (!win.state.ended) win = deliver(win.state, 6);
  assert.ok(win.state.runs > winFirst.state.runs);
  assert.match(localCommentary(win), /chase|seals it|complete/i);
});

test("local inference stays cheap enough for Render Free", () => {
  const ball = deliver(undefined, 6);
  const started = process.hrtime.bigint();
  for (let i = 0; i < 2000; i++) localCommentary(ball);
  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  const memory = process.memoryUsage().heapUsed / 1024 / 1024;
  assert.ok(elapsedMs < 400, "2000 commentary inferences took " + elapsedMs + "ms");
  assert.ok(memory < 256, "heap used " + memory + "MB");
  assert.ok(COMMENTARY_CANDIDATE_LIST.length >= 40);
  assert.equal(localHighlights({ ...ball, state: { ...ball.state, ended: true } }).length, 3);
});
