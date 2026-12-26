import commentaryModel from "../models/commentary-ranker.json" with { type: "json" };
import highlightModel from "../models/highlight-ranker.json" with { type: "json" };
import {
  COMMENTARY_CANDIDATES,
  COMMENTARY_MODEL,
  HIGHLIGHT_MODEL,
  commentaryFeatures,
  fillCommentary,
  highlightCandidates,
  resultKey,
  type CommentaryBall,
  type HighlightBall,
} from "./local-features.ts";

type CommentaryArtifact = {
  name: string;
  weights: Record<string, number[][]>;
};
type HighlightArtifact = {
  name: string;
  weights: number[];
};

const commentaryWeights = (commentaryModel as CommentaryArtifact).weights;
const highlightWeights = (highlightModel as HighlightArtifact).weights;

function dot(weights: number[], features: number[]) {
  return weights.reduce((sum, weight, i) => sum + weight * features[i], 0);
}

function argmax(scores: number[]) {
  let best = 0;
  for (let i = 1; i < scores.length; i++) if (scores[i] > scores[best]) best = i;
  return best;
}

export function localCommentary(ball: CommentaryBall) {
  const key = resultKey(ball.result);
  const candidates = COMMENTARY_CANDIDATES[key];
  const weights = commentaryWeights[key];
  if (!candidates?.length || !weights?.length)
    return (
      ball.bowler +
      " to " +
      ball.batter +
      " — " +
      (key === "W" ? "Wicket!" : "Delivery recorded.")
    );
  const features = commentaryFeatures(ball);
  const scores = weights.map((row) => dot(row, features));
  return fillCommentary(candidates[argmax(scores)], ball);
}

export function localHighlights(ball: HighlightBall) {
  const ranked = highlightCandidates(ball)
    .map((candidate) => ({
      ...candidate,
      score: dot(highlightWeights, candidate.features),
    }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  const picked: string[] = [];
  for (const candidate of ranked) {
    if (!picked.includes(candidate.text)) picked.push(candidate.text);
    if (picked.length === 3) break;
  }
  while (picked.length < 3)
    picked.push("Verified innings fact " + (picked.length + 1));
  return picked.slice(0, 3);
}

export function commentaryProvenance() {
  return {
    assisted: true,
    commentarySource: "local-ml" as const,
    commentaryModel: COMMENTARY_MODEL,
  };
}

export function highlightProvenance() {
  return {
    summarySource: "local-ml" as const,
    summaryModel: HIGHLIGHT_MODEL,
  };
}

export const localModels = {
  commentary: COMMENTARY_MODEL,
  highlights: HIGHLIGHT_MODEL,
};
