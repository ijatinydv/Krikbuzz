import { writeFileSync } from "node:fs";
import { deliver, start } from "../server/cricket.ts";
import {
  commentaryDecision,
  highlightDecision,
} from "../server/local-ai.ts";
import { deliveryNotation } from "../server/format.ts";
import { buildCommentaryContext } from "../server/local-features.ts";

function mulberry32(seed) {
  return function rand() {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];
}

const rand = mulberry32(99);
const matches = 100;
let deliveries = 0;
let commented = 0;
let ml = 0;
let factualErrors = 0;
let notationErrors = 0;
let consecutiveSame = 0;
let consecutivePairs = 0;
let highlightDupes = 0;
let innings = 0;
const latencies = [];
const templatesByResult = new Map();
const samples = [];

for (let game = 1; game <= matches; game++) {
  let firstState = start(game);
  for (const inningsNo of [1, 2]) {
    const history = [];
    let ball;
    let state = inningsNo === 1 ? firstState : start(game, firstState);
    while (!state.ended) {
      const started = process.hrtime.bigint();
      ball = deliver(state, undefined);
      const recent = history.slice(-12);
      const decision = commentaryDecision(
        { ...ball, seq: deliveries + 1 },
        recent,
      );
      latencies.push(Number(process.hrtime.bigint() - started) / 1e6);
      deliveries++;
      if (decision.text) commented++;
      if (decision.source === "local-ml") ml++;
      const notation = deliveryNotation(ball.over, ball.delivery);
      if (!notation.startsWith(ball.over - 1 + ".")) notationErrors++;
      if (decision.text.includes(ball.over + "." + ball.delivery) && ball.over !== ball.over - 1)
        notationErrors++;
      const ctx = buildCommentaryContext(ball, recent);
      if (ball.result === "Nb" && ball.state.ended && /free hit follows|carries over/i.test(decision.text))
        factualErrors++;
      if (ball.result === "Nb" && !ball.state.ended && ball.freeHit && !/carries over|free hit/i.test(decision.text))
        factualErrors++;
      if (ball.freeHit && ball.result === "Wd" && !ball.state.ended && !/free hit/i.test(decision.text))
        factualErrors++;
      if (/long-on|cover drive|yorker|crowd|swing|spin|clean bowled/i.test(decision.text))
        factualErrors++;
      if (
        ctx.justFifty &&
        !ctx.winning &&
        !ctx.allOut &&
        !/fifty|hundred/i.test(decision.text)
      )
        factualErrors++;
      if (/will need 0\b/.test(decision.text)) factualErrors++;
      if (!decision.text.includes(ball.batter)) factualErrors++;
      const key = String(ball.result);
      const set = templatesByResult.get(key) ?? new Set();
      set.add(decision.template);
      templatesByResult.set(key, set);
      const prev = history.at(-1);
      if (prev?.commentaryTemplate) {
        consecutivePairs++;
        if (prev.commentaryTemplate === decision.template) consecutiveSame++;
      }
      history.push({ ...ball, commentaryTemplate: decision.template });
      if (samples.length < 20 && (deliveries % 37 === 0 || ball.state.ended))
        samples.push({
          notation,
          result: ball.result,
          commentary: decision.text,
          source: decision.source,
        });
      state = ball.state;
    }
    firstState = state;
    const recap = highlightDecision(ball, history);
    innings++;
    if (new Set(recap.lines).size !== 3) highlightDupes++;
    const names = [];
    for (const line of recap.lines) {
      for (const player of ball.state.players) {
        if (player.runs && line.includes(player.name) && /off|fifty|hundred|led|made|scored/.test(line))
          names.push(player.name);
      }
    }
    if (new Set(names).size !== names.length) highlightDupes++;
  }
}

const memory = process.memoryUsage();
const report = {
  matches,
  deliveries,
  commentaryCoverage: commented / deliveries,
  localMlShare: ml / deliveries,
  factualErrors,
  notationErrors,
  consecutiveIdenticalTemplateRate: consecutivePairs
    ? consecutiveSame / consecutivePairs
    : 0,
  templateDiversity: Object.fromEntries(
    [...templatesByResult.entries()].map(([key, set]) => [key, set.size]),
  ),
  semanticHighlightDuplicates: highlightDupes,
  innings,
  latencyMs: {
    median: percentile(latencies, 0.5),
    p95: percentile(latencies, 0.95),
  },
  memoryMb: {
    heapUsed: memory.heapUsed / 1024 / 1024,
    rss: memory.rss / 1024 / 1024,
  },
  backgroundOpenAIRequests:
    "not measured in this script; see test/idle-ai.test.ts mocked request counts",
  samples,
};

writeFileSync("models/quality-eval.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
if (report.commentaryCoverage < 1) throw Error("missing commentary");
if (report.localMlShare < 0.95) throw Error("too much factual fallback");
if (report.factualErrors) throw Error("factual errors detected");
if (report.notationErrors) throw Error("notation errors detected");
