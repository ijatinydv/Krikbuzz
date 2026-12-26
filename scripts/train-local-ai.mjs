import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deliver, start } from "../server/cricket.ts";
import {
  COMMENTARY_CANDIDATES,
  COMMENTARY_MODEL,
  HIGHLIGHT_MODEL,
  commentaryFeatures,
  highlightCandidates,
  preferredCommentaryIndex,
  preferredHighlightIds,
  resultKey,
} from "../server/local-features.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "models");
mkdirSync(outDir, { recursive: true });

function mulberry32(seed) {
  return function rand() {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function softmax(logits) {
  const max = Math.max(...logits);
  const exps = logits.map((value) => Math.exp(value - max));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((value) => value / sum);
}

function dot(weights, features) {
  return weights.reduce((sum, weight, i) => sum + weight * features[i], 0);
}

function zeros(rows, cols) {
  return Array.from({ length: rows }, () => Array(cols).fill(0));
}

function trainSoftmax(examples, classes, featureCount, rand, epochs = 80) {
  const weights = zeros(classes, featureCount);
  for (let row = 0; row < classes; row++)
    for (let col = 0; col < featureCount; col++)
      weights[row][col] = (rand() - 0.5) * 0.05;
  const lr = 0.35;
  for (let epoch = 0; epoch < epochs; epoch++) {
    for (const example of examples) {
      const logits = weights.map((row) => dot(row, example.features));
      const probs = softmax(logits);
      for (let k = 0; k < classes; k++) {
        const error = probs[k] - (k === example.label ? 1 : 0);
        for (let i = 0; i < featureCount; i++)
          weights[k][i] -= lr * error * example.features[i];
      }
    }
  }
  return weights;
}

function trainBinary(examples, featureCount, rand, epochs = 60) {
  const weights = Array.from({ length: featureCount }, () => (rand() - 0.5) * 0.05);
  const lr = 0.25;
  for (let epoch = 0; epoch < epochs; epoch++) {
    for (const example of examples) {
      const z = dot(weights, example.features);
      const pred = 1 / (1 + Math.exp(-z));
      const error = pred - example.label;
      for (let i = 0; i < featureCount; i++)
        weights[i] -= lr * error * example.features[i];
    }
  }
  return weights;
}

function split(examples, rand, holdout = 0.2) {
  const copy = [...examples];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  const cut = Math.max(1, Math.floor(copy.length * holdout));
  return { test: copy.slice(0, cut), train: copy.slice(cut) };
}

function commentaryExamples() {
  const results = [0, 1, 2, 4, 6, "W", "Wd", "Nb"];
  const batters = ["R Sharma", "V Kohli", "T Head", "S Smith"];
  const bowlers = ["J Bumrah", "P Cummins", "A Zampa", "M Starc"];
  const examples = [];
  for (const result of results) {
    for (const innings of [1, 2]) {
      for (let over = 1; over <= 20; over++) {
        for (const delivery of [1, 3, 6]) {
          for (const freeHit of [false, true]) {
            if (freeHit && result === "W") continue;
            const ball = {
              batter: batters[(over + delivery) % batters.length],
              bowler: bowlers[(over + innings) % bowlers.length],
              freeHit,
              over,
              delivery,
              result,
              legal: result !== "Wd" && result !== "Nb",
              innings,
              runs: result === "W" ? 0 : Number(result) || (result === "Wd" || result === "Nb" ? 1 : 0),
            };
            examples.push({
              ball,
              features: commentaryFeatures(ball),
              label: preferredCommentaryIndex(ball),
              result: resultKey(result),
            });
          }
        }
      }
    }
  }
  return examples;
}

function simulateInnings(rand, first = null) {
  let state = first
    ? start(1, {
        runs: first.runs,
        wickets: first.wickets,
        legal: first.legal,
        players: first.players,
      })
    : start();
  const pool = [0, 0, 1, 1, 1, 2, 4, 6, "W", "Wd", "Nb"];
  let ball;
  while (!state.ended) {
    const outcome = pool[Math.floor(rand() * pool.length)];
    ball = deliver(state, outcome);
    state = ball.state;
  }
  return ball;
}

function highlightExamples(rand, count) {
  const examples = [];
  for (let i = 0; i < count; i++) {
    const first = simulateInnings(rand);
    const chase = simulateInnings(rand, first.state);
    for (const ball of [first, chase]) {
      const candidates = highlightCandidates(ball);
      const preferred = new Set(preferredHighlightIds(ball));
      examples.push({
        ball: {
          innings: ball.innings,
          runs: ball.state.runs,
          wickets: ball.state.wickets,
        },
        preferred: [...preferred],
        candidates: candidates.map((candidate) => ({
          id: candidate.id,
          text: candidate.text,
          features: candidate.features,
          label: preferred.has(candidate.id) ? 1 : 0,
        })),
      });
    }
  }
  return examples;
}

function accuracyCommentary(weightsByResult, examples) {
  let correct = 0;
  for (const example of examples) {
    const weights = weightsByResult[example.result];
    const logits = weights.map((row) => dot(row, example.features));
    const pred = logits.indexOf(Math.max(...logits));
    if (pred === example.label) correct++;
  }
  return correct / examples.length;
}

function highlightTop3(weights, example) {
  return example.candidates
    .map((candidate) => ({
      id: candidate.id,
      score: dot(weights, candidate.features),
    }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, 3)
    .map((item) => item.id);
}

function highlightMetrics(weights, examples) {
  let exact = 0;
  let overlap = 0;
  for (const example of examples) {
    const predicted = highlightTop3(weights, example);
    const preferred = new Set(example.preferred);
    const hits = predicted.filter((id) => preferred.has(id)).length;
    overlap += hits / 3;
    if (hits === 3) exact++;
  }
  return {
    exactMatch: exact / examples.length,
    meanOverlap: overlap / examples.length,
  };
}

const rand = mulberry32(20261226);
const commentary = commentaryExamples();
const commentarySplit = split(commentary, rand);
const featureCount = commentary[0].features.length;
const commentaryWeights = {};
for (const result of Object.keys(COMMENTARY_CANDIDATES)) {
  const train = commentarySplit.train.filter((example) => example.result === result);
  commentaryWeights[result] = trainSoftmax(
    train,
    COMMENTARY_CANDIDATES[result].length,
    featureCount,
    rand,
  );
}

const highlights = highlightExamples(rand, 120);
const highlightSplit = split(highlights, rand);
const highlightTrainRows = highlightSplit.train.flatMap((example) => example.candidates);
const highlightWeights = trainBinary(
  highlightTrainRows,
  highlightTrainRows[0].features.length,
  rand,
);

const commentaryEval = {
  model: COMMENTARY_MODEL,
  trainExamples: commentarySplit.train.length,
  heldOutExamples: commentarySplit.test.length,
  trainAccuracy: accuracyCommentary(commentaryWeights, commentarySplit.train),
  heldOutAccuracy: accuracyCommentary(commentaryWeights, commentarySplit.test),
};
const highlightEval = {
  model: HIGHLIGHT_MODEL,
  trainInnings: highlightSplit.train.length,
  heldOutInnings: highlightSplit.test.length,
  train: highlightMetrics(highlightWeights, highlightSplit.train),
  heldOut: highlightMetrics(highlightWeights, highlightSplit.test),
};

writeFileSync(
  join(outDir, "commentary-examples.json"),
  JSON.stringify(
    commentary.map((example) => ({
      result: example.result,
      label: example.label,
      ball: example.ball,
    })),
    null,
    2,
  ),
);
writeFileSync(
  join(outDir, "highlight-examples.json"),
  JSON.stringify(
    highlights.map((example) => ({
      innings: example.ball.innings,
      runs: example.ball.runs,
      wickets: example.ball.wickets,
      preferred: example.preferred,
      candidates: example.candidates.map((candidate) => candidate.id),
    })),
    null,
    2,
  ),
);
writeFileSync(
  join(outDir, "commentary-ranker.json"),
  JSON.stringify(
    {
      name: COMMENTARY_MODEL,
      kind: "multinomial-logistic-regression",
      trainedAt: "2026-12-26",
      featureCount,
      candidates: COMMENTARY_CANDIDATES,
      weights: commentaryWeights,
    },
    null,
    2,
  ),
);
writeFileSync(
  join(outDir, "highlight-ranker.json"),
  JSON.stringify(
    {
      name: HIGHLIGHT_MODEL,
      kind: "binary-logistic-regression",
      trainedAt: "2026-12-26",
      featureCount: highlightWeights.length,
      weights: highlightWeights,
    },
    null,
    2,
  ),
);
writeFileSync(
  join(outDir, "evaluation.json"),
  JSON.stringify({ commentary: commentaryEval, highlights: highlightEval }, null, 2),
);

console.log(JSON.stringify({ commentary: commentaryEval, highlights: highlightEval }, null, 2));
if (commentaryEval.heldOutAccuracy < 0.9)
  throw Error("Commentary held-out accuracy below 0.90");
if (highlightEval.heldOut.meanOverlap < 0.8)
  throw Error("Highlight held-out overlap below 0.80");
