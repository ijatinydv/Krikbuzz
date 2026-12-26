import commentaryModel from "../models/commentary-ranker.json" with { type: "json" };
import highlightModel from "../models/highlight-ranker.json" with { type: "json" };
import {
  COMMENTARY_MODEL,
  HIGHLIGHT_MODEL,
  buildCommentaryContext,
  commentaryFeatures,
  eligibleCommentary,
  factualCommentary,
  fillCommentary,
  highlightCandidates,
  selectDiverseHighlights,
  type CommentaryBall,
  type HighlightBall,
  type HighlightHistoryBall,
  type RecentDelivery,
} from "./local-features.ts";

type CommentaryArtifact = {
  name: string;
  weights: number[];
};
type HighlightArtifact = {
  name: string;
  weights: number[];
};

const commentaryWeights = (commentaryModel as CommentaryArtifact).weights;
const highlightWeights = (highlightModel as HighlightArtifact).weights;

export const inferenceControl = {
  failCommentary: false,
  failHighlights: false,
};

function dot(weights: number[], features: number[]) {
  return weights.reduce((sum, weight, i) => sum + weight * (features[i] ?? 0), 0);
}

function fallbackCommentary(ball: CommentaryBall) {
  return {
    text: factualCommentary(ball),
    source: "factual" as const,
    model: undefined,
    template: "factual",
  };
}

export function commentaryDecision(
  ball: CommentaryBall,
  recent: RecentDelivery[] = [],
) {
  try {
    if (
      inferenceControl.failCommentary ||
      process.env.FORCE_LOCAL_AI_FAILURE === "1"
    )
      throw Error("commentary inference failed");
    if (!commentaryWeights?.length) throw Error("missing commentary weights");
    const ctx = buildCommentaryContext(ball, recent);
    const eligible = eligibleCommentary(ctx);
    if (!eligible.length) throw Error("no eligible commentary");
    const ranked = eligible
      .map((candidate) => {
        const features = commentaryFeatures(ctx, candidate);
        if (features.length !== commentaryWeights.length)
          throw Error("commentary feature mismatch");
        let score = dot(commentaryWeights, features);
        if (ctx.recentTemplates.includes(candidate.id)) score -= 1.25;
        const tie = ((ctx.seq * 17 + candidate.id.length * 13) % 97) / 10000;
        return { candidate, score: score + tie };
      })
      .sort(
        (a, b) =>
          b.score - a.score || a.candidate.id.localeCompare(b.candidate.id),
      );
    const recentIds = new Set(ctx.recentTemplates.slice(-3));
    const milestone = ranked.find(
      (item) =>
        item.candidate.tags.includes("milestone") &&
        (item.candidate.id === "fifty" || item.candidate.id === "hundred"),
    );
    const needsFreeHit = (ctx.freeHit || ctx.key === "Nb") && !ctx.ended;
    const partnershipMark =
      ranked.find(
        (item) =>
          item.candidate.id.startsWith("partnership") &&
          (!needsFreeHit || item.candidate.tags.includes("freehit")),
      ) ??
      ranked.find((item) => item.candidate.id.startsWith("partnership"));
    const outcome = ranked.find((item) =>
      item.candidate.tags.includes("outcome"),
    );
    const freeHitLine = ranked.find((item) =>
      item.candidate.tags.includes("freehit"),
    );
    const chosen =
      ctx.winning && outcome
        ? outcome.candidate
        : (ctx.justFifty || ctx.justHundred) &&
            !ctx.winning &&
            !ctx.allOut &&
            milestone
          ? milestone.candidate
          : (ctx.partnershipFifty || ctx.partnershipHundred) &&
              !ctx.winning &&
              partnershipMark
            ? partnershipMark.candidate
            : (ctx.freeHit || ctx.key === "Nb") && !ctx.ended && freeHitLine
              ? freeHitLine.candidate
              : (ranked.find((item) => !recentIds.has(item.candidate.id))
                  ?.candidate ?? ranked[0].candidate);
    const text = fillCommentary(chosen.text, ctx);
    if (!text || text.includes("{") || !text.includes(ball.batter))
      throw Error("ungrounded commentary");
    if (/another dot/i.test(text) && ctx.consecutiveDots < 2)
      throw Error("unsupported streak");
    if (/three dots in a row/i.test(text) && ctx.consecutiveDots < 3)
      throw Error("unsupported streak");
    if (/back-to-back/i.test(text) && ctx.consecutiveBoundaries < 2)
      throw Error("unsupported streak");
    if (/carries over/i.test(text) && !ctx.freeHitNext)
      throw Error("unsupported free hit");
    if (/another delivery/i.test(text) && ctx.ended)
      throw Error("innings already ended");
    if (/rotates the strike/i.test(text) && !ctx.strikeRotated)
      throw Error("unsupported strike rotation");
    if (/keeps strike/i.test(text) && (ctx.ended || ctx.key !== "Wd"))
      throw Error("unsupported strike claim");
    if (/fifty partnership/i.test(text) && !ctx.partnershipFifty)
      throw Error("unsupported partnership");
    if (/50-run partnership/i.test(text) && !ctx.partnershipFifty)
      throw Error("unsupported partnership");
    if (/100-run partnership/i.test(text) && !ctx.partnershipHundred)
      throw Error("unsupported partnership");
    if (/another no-ball/i.test(text) && !ctx.previousNoBall)
      throw Error("unsupported streak");
    if (/back-to-back sixes/i.test(text) && ctx.consecutiveSixes < 2)
      throw Error("unsupported streak");
    return {
      text,
      source: "local-ml" as const,
      model: COMMENTARY_MODEL,
      template: chosen.id,
    };
  } catch {
    return fallbackCommentary(ball);
  }
}

export function localCommentary(
  ball: CommentaryBall,
  recent: RecentDelivery[] = [],
) {
  return commentaryDecision(ball, recent).text;
}

function factualHighlights(ball: HighlightBall) {
  const candidates = highlightCandidates(ball);
  const picked = selectDiverseHighlights(candidates);
  if (picked.length < 3) {
    for (const candidate of candidates) {
      if (picked.some((item) => item.text === candidate.text)) continue;
      if (
        picked.some((item) =>
          item.overlap.some((key) => candidate.overlap.includes(key)),
        )
      )
        continue;
      picked.push(candidate);
      if (picked.length === 3) break;
    }
  }
  return picked.map((item) => item.text);
}

export function highlightDecision(
  ball: HighlightBall,
  history: HighlightHistoryBall[] = [],
) {
  try {
    if (
      inferenceControl.failHighlights ||
      process.env.FORCE_LOCAL_AI_FAILURE === "1"
    )
      throw Error("highlight inference failed");
    if (!highlightWeights?.length) throw Error("missing highlight weights");
    const ranked = highlightCandidates(ball, history)
      .map((candidate) => {
        if (candidate.features.length !== highlightWeights.length)
          throw Error("highlight feature mismatch");
        return {
          ...candidate,
          score: dot(highlightWeights, candidate.features),
        };
      })
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
    const picked = selectDiverseHighlights(ranked);
    if (picked.length < 3) {
      for (const candidate of ranked) {
        if (
          picked.some((item) =>
            item.overlap.some((key) => candidate.overlap.includes(key)),
          )
        )
          continue;
        picked.push(candidate);
        if (picked.length === 3) break;
      }
    }
    if (picked.length < 3 || picked.some((item) => /Verified innings fact/.test(item.text)))
      throw Error("incomplete highlights");
    return {
      lines: picked.map((item) => item.text),
      source: "local-ml" as const,
      model: HIGHLIGHT_MODEL,
    };
  } catch {
    return {
      lines: factualHighlights(ball),
      source: "factual" as const,
      model: undefined,
    };
  }
}

export function localHighlights(
  ball: HighlightBall,
  history: HighlightHistoryBall[] = [],
) {
  return highlightDecision(ball, history).lines;
}

export function commentaryProvenance(
  source: "local-ml" | "factual" = "local-ml",
) {
  return source === "local-ml"
    ? {
        assisted: true,
        commentarySource: "local-ml" as const,
        commentaryModel: COMMENTARY_MODEL,
      }
    : {
        assisted: false,
        commentarySource: "factual" as const,
      };
}

export function highlightProvenance(
  source: "local-ml" | "factual" = "local-ml",
) {
  return source === "local-ml"
    ? {
        summarySource: "local-ml" as const,
        summaryModel: HIGHLIGHT_MODEL,
      }
    : { summarySource: "factual" as const };
}

export const localModels = {
  commentary: COMMENTARY_MODEL,
  highlights: HIGHLIGHT_MODEL,
};
