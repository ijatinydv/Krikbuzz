import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deliver, start } from "../server/cricket.ts";
import {
  COMMENTARY_CANDIDATE_LIST,
  COMMENTARY_MODEL,
  HIGHLIGHT_MODEL,
  buildCommentaryContext,
  commentaryFeatures,
  eligibleCommentary,
  highlightCandidates,
  preferredCommentaryId,
  preferredHighlightIds,
  selectDiverseHighlights,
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

function dot(weights, features) {
  return weights.reduce((sum, weight, i) => sum + weight * features[i], 0);
}

function trainBinary(examples, featureCount, rand, epochs = 50) {
  const weights = Array.from({ length: featureCount }, () => (rand() - 0.5) * 0.05);
  const lr = 0.2;
  for (let epoch = 0; epoch < epochs; epoch++) {
    for (const example of examples) {
      const z = dot(weights, example.features);
      const pred = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));
      const error = (pred - example.label) * (example.label ? 6 : 1);
      for (let i = 0; i < featureCount; i++)
        weights[i] -= lr * error * example.features[i];
    }
  }
  return weights;
}

function simulateInnings(rand, first = null, game = 1) {
  let state = first
    ? start(game, {
        runs: first.runs,
        wickets: first.wickets,
        legal: first.legal,
        players: first.players,
      })
    : start(game);
  const pool = [0, 0, 0, 1, 1, 1, 2, 2, 4, 6, "W", "Wd", "Nb"];
  const balls = [];
  let ball;
  while (!state.ended) {
    const outcome = pool[Math.floor(rand() * pool.length)];
    ball = deliver(state, outcome);
    balls.push(ball);
    state = ball.state;
  }
  return balls;
}

function commentaryRows(matches) {
  const rows = [];
  for (const match of matches) {
    const recent = [];
    for (const ball of match) {
      const ctx = buildCommentaryContext(ball, recent);
      const preferred = preferredCommentaryId(ball, recent);
      for (const candidate of eligibleCommentary(ctx)) {
        rows.push({
          features: commentaryFeatures(ctx, candidate),
          label: candidate.id === preferred ? 1 : 0,
          id: candidate.id,
          preferred,
        });
      }
      recent.push({ ...ball, commentaryTemplate: preferred });
      if (recent.length > 12) recent.shift();
    }
  }
  return rows;
}

function highlightRows(inningsList) {
  return inningsList.flatMap((balls) => {
    const last = balls.at(-1);
    const preferred = new Set(preferredHighlightIds(last, balls));
    return highlightCandidates(last, balls).map((candidate) => ({
      id: candidate.id,
      text: candidate.text,
      features: candidate.features,
      label: preferred.has(candidate.id) ? 1 : 0,
      preferred: [...preferred],
    }));
  });
}

function commentaryPick(weights, ball, recent) {
  const ctx = buildCommentaryContext(ball, recent);
  return eligibleCommentary(ctx)
    .map((candidate) => ({
      id: candidate.id,
      score: dot(weights, commentaryFeatures(ctx, candidate)),
    }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))[0]?.id;
}

function highlightTop3(weights, balls) {
  const last = balls.at(-1);
  const ranked = highlightCandidates(last, balls)
    .map((candidate) => ({
      ...candidate,
      score: dot(weights, candidate.features),
    }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return selectDiverseHighlights(ranked).map((candidate) => candidate.id);
}

function commentaryAgreement(weights, matches) {
  let correct = 0;
  let total = 0;
  for (const match of matches) {
    const recent = [];
    for (const ball of match) {
      const preferred = preferredCommentaryId(ball, recent);
      const predicted = commentaryPick(weights, ball, recent);
      if (predicted === preferred) correct++;
      total++;
      recent.push({ ...ball, commentaryTemplate: predicted });
      if (recent.length > 12) recent.shift();
    }
  }
  return total ? correct / total : 0;
}

function highlightMetrics(weights, inningsList) {
  let exact = 0;
  let overlap = 0;
  let diverse = 0;
  for (const balls of inningsList) {
    const predicted = highlightTop3(weights, balls);
    const preferred = new Set(preferredHighlightIds(balls.at(-1), balls));
    const hits = predicted.filter((id) => preferred.has(id)).length;
    overlap += hits / 3;
    if (hits === 3) exact++;
    const picked = highlightCandidates(balls.at(-1), balls).filter((candidate) =>
      predicted.includes(candidate.id),
    );
    const used = new Set();
    let collided = false;
    for (const candidate of picked) {
      if (candidate.overlap.some((key) => used.has(key))) collided = true;
      candidate.overlap.forEach((key) => used.add(key));
    }
    if (picked.length === 3 && !collided) diverse++;
  }
  return {
    exactMatch: exact / inningsList.length,
    meanOverlap: overlap / inningsList.length,
    semanticDiversity: diverse / inningsList.length,
  };
}

function buildMatches(seed, count) {
  const rand = mulberry32(seed);
  const matches = [];
  const innings = [];
  for (let i = 0; i < count; i++) {
    const first = simulateInnings(rand, null, i + 1);
    const chase = simulateInnings(rand, first.at(-1).state, i + 1);
    matches.push([...first, ...chase]);
    innings.push(first, chase);
  }
  return { matches, innings };
}

const trainSet = buildMatches(20261226, 40);
const heldOutSet = buildMatches(20261227, 12);
const unseenSet = buildMatches(20261301, 8);

const commentaryTrain = commentaryRows(trainSet.matches);
const featureCount = commentaryTrain[0].features.length;
const commentaryWeights = trainBinary(
  commentaryTrain,
  featureCount,
  mulberry32(7),
);

const highlightTrain = highlightRows(trainSet.innings);
const highlightWeights = trainBinary(
  highlightTrain,
  highlightTrain[0].features.length,
  mulberry32(11),
);

const commentaryEval = {
  model: COMMENTARY_MODEL,
  trainDeliveries: trainSet.matches.reduce((n, match) => n + match.length, 0),
  heldOutDeliveries: heldOutSet.matches.reduce((n, match) => n + match.length, 0),
  unseenDeliveries: unseenSet.matches.reduce((n, match) => n + match.length, 0),
  trainAgreement: commentaryAgreement(commentaryWeights, trainSet.matches),
  heldOutAgreement: commentaryAgreement(commentaryWeights, heldOutSet.matches),
  unseenAgreement: commentaryAgreement(commentaryWeights, unseenSet.matches),
  candidateCount: COMMENTARY_CANDIDATE_LIST.length,
  note: "Agreement is with editorial labels on held-out matches, not a claim of commentary quality.",
};
const highlightEval = {
  model: HIGHLIGHT_MODEL,
  trainInnings: trainSet.innings.length,
  heldOutInnings: heldOutSet.innings.length,
  unseenInnings: unseenSet.innings.length,
  train: highlightMetrics(highlightWeights, trainSet.innings),
  heldOut: highlightMetrics(highlightWeights, heldOutSet.innings),
  unseen: highlightMetrics(highlightWeights, unseenSet.innings),
};

writeFileSync(
  join(outDir, "commentary-examples.json"),
  JSON.stringify(
    {
      trainMatches: trainSet.matches.length,
      heldOutSeed: 20261227,
      unseenSeed: 20261301,
      candidates: COMMENTARY_CANDIDATE_LIST.map((candidate) => candidate.id),
    },
    null,
    2,
  ),
);
writeFileSync(
  join(outDir, "highlight-examples.json"),
  JSON.stringify(
    heldOutSet.innings.map((balls) => ({
      innings: balls.at(-1).innings,
      runs: balls.at(-1).state.runs,
      wickets: balls.at(-1).state.wickets,
      preferred: preferredHighlightIds(balls.at(-1), balls),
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
      kind: "candidate-logistic-regression",
      trainedAt: "2026-12-26",
      seed: 20261226,
      featureCount,
      candidates: COMMENTARY_CANDIDATE_LIST.map((candidate) => ({
        id: candidate.id,
        text: candidate.text,
        tags: candidate.tags,
      })),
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
      seed: 20261226,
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
if (commentaryEval.heldOutAgreement < 0.45)
  throw Error("Commentary held-out agreement below 0.45");
if (highlightEval.heldOut.meanOverlap < 0.6)
  throw Error("Highlight held-out overlap below 0.60");
if (highlightEval.heldOut.semanticDiversity < 0.99)
  throw Error("Highlight semantic diversity below 0.99");
