import type { Player, State } from "./cricket.ts";
import {
  battingTeam,
  bowlingTeam,
  completedOvers,
  deliveryNotation,
  ordinalOver,
  scoreText,
} from "./format.ts";

export const COMMENTARY_MODEL = "krikbuzz-commentary-ranker-v2";
export const HIGHLIGHT_MODEL = "krikbuzz-highlight-ranker-v2";

export type CommentaryBall = {
  batter: string;
  bowler: string;
  freeHit: boolean;
  over: number;
  delivery: number;
  result: string | number;
  legal: boolean;
  innings: number;
  runs: number;
  seq?: number;
  game?: number;
  commentaryTemplate?: string;
  state?: State;
};

export type RecentDelivery = {
  batter: string;
  bowler: string;
  result: string | number;
  legal: boolean;
  runs: number;
  over: number;
  delivery: number;
  innings?: number;
  game?: number;
  freeHit?: boolean;
  commentaryTemplate?: string;
  state?: Pick<State, "legal" | "runs" | "wickets" | "ended">;
};

export type PlayerFact = Player;

export type HighlightBall = {
  innings: number;
  game?: number;
  state: {
    runs: number;
    wickets: number;
    legal: number;
    overs?: string;
    runRate?: number;
    ended?: boolean;
    first: { runs: number; wickets: number; legal: number } | null;
    players: PlayerFact[];
    partnership?: State["partnership"];
    bestPartnership?: number;
    extras?: number;
    dots?: number;
    bowling?: State["bowling"];
    powerplay?: State["powerplay"];
    deathRuns?: number;
    maxCollapse?: number;
  };
};

export type HighlightHistoryBall = RecentDelivery & {
  state?: Pick<State, "legal" | "runs" | "wickets">;
};

export type CommentaryCandidate = {
  id: string;
  text: string;
  tags: string[];
  eligible: (ctx: CommentaryContext) => boolean;
};

export type CommentaryContext = {
  ball: CommentaryBall;
  key: string;
  notation: string;
  overName: string;
  team: string;
  bowling: string;
  score: string;
  phase: "powerplay" | "middle" | "death";
  ended: boolean;
  freeHit: boolean;
  freeHitNext: boolean;
  consecutiveDots: number;
  consecutiveBoundaries: number;
  consecutiveSixes: number;
  previousLegalDot: boolean;
  previousNoBall: boolean;
  overEnded: boolean;
  overRuns: number;
  batterRuns: number;
  batterBalls: number;
  justFifty: boolean;
  justHundred: boolean;
  strikeRotated: boolean;
  partnership: number;
  partnershipFifty: boolean;
  partnershipHundred: boolean;
  powerplayEnd: boolean;
  chase: boolean;
  needed: number;
  remaining: number;
  target: number;
  chaseWon: boolean;
  chaseLost: boolean;
  tied: boolean;
  allOut: boolean;
  winning: boolean;
  seq: number;
  recentTemplates: string[];
};

export type HighlightCandidate = {
  id: string;
  group: string;
  overlap: string[];
  text: string;
  features: number[];
};

const COMMENTARY_TAGS = [
  "generic",
  "phase",
  "freehit",
  "milestone",
  "pattern",
  "pressure",
  "outcome",
  "score",
] as const;

export function resultKey(result: string | number) {
  return String(result);
}

function sameInnings(ball: CommentaryBall, item: RecentDelivery) {
  return (
    (item.game == null || ball.game == null || item.game === ball.game) &&
    (item.innings == null || item.innings === ball.innings)
  );
}

function scoredOffBat(ball: CommentaryBall) {
  return ball.legal && resultKey(ball.result) !== "W" ? Number(ball.result) || 0 : 0;
}

export function buildCommentaryContext(
  ball: CommentaryBall,
  recent: RecentDelivery[] = [],
): CommentaryContext {
  const prior = recent.filter((item) => sameInnings(ball, item));
  const history = [...prior, ball];
  const state = ball.state;
  const key = resultKey(ball.result);
  let consecutiveDots = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    const item = history[i];
    if (!item.legal) break;
    if (resultKey(item.result) === "0") consecutiveDots++;
    else break;
  }
  let consecutiveBoundaries = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    const item = history[i];
    if (!item.legal) break;
    const value = resultKey(item.result);
    if (value === "4" || value === "6") consecutiveBoundaries++;
    else break;
  }
  let consecutiveSixes = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    const item = history[i];
    if (!item.legal) break;
    if (resultKey(item.result) === "6") consecutiveSixes++;
    else break;
  }
  const previous = prior.at(-1);
  const previousLegalDot = !!(
    previous?.legal && resultKey(previous.result) === "0"
  );
  const previousNoBall = resultKey(previous?.result ?? "") === "Nb";
  const overBalls = history.filter((item) => item.over === ball.over);
  const overEnded = !!(ball.legal && state && state.legal % 6 === 0);
  const batter = state?.players.find((player) => player.name === ball.batter);
  const scored = scoredOffBat(ball);
  const batterRuns = batter?.runs ?? scored;
  const batterBalls = batter?.balls ?? (ball.legal ? 1 : 0);
  const tracked = state?.partnership;
  const partnership =
    tracked && !tracked.unknown
      ? tracked.runs
      : 0;
  const previousPartnership = partnership - ball.runs;
  const first = state?.first ?? null;
  const target = first ? first.runs + 1 : state ? state.runs + 1 : 0;
  const needed = first ? Math.max(0, target - state!.runs) : 0;
  const remaining = state ? Math.max(0, 120 - state.legal) : 0;
  const ended = !!state?.ended;
  const chaseWon = !!(ended && first && state!.runs > first.runs);
  const tied = !!(ended && first && state!.runs === first.runs);
  const chaseLost = !!(ended && first && state!.runs < first.runs);
  const phase =
    ball.over <= 6 ? "powerplay" : ball.over >= 16 ? "death" : "middle";
  return {
    ball,
    key,
    notation: deliveryNotation(ball.over, ball.delivery),
    overName: ordinalOver(ball.over),
    team: battingTeam(ball.innings),
    bowling: bowlingTeam(ball.innings),
    score: state ? scoreText(state.runs, state.wickets) : String(ball.runs),
    phase,
    ended,
    freeHit: ball.freeHit,
    freeHitNext: !!state?.free && !ended,
    consecutiveDots,
    consecutiveBoundaries,
    consecutiveSixes,
    previousLegalDot,
    previousNoBall,
    overEnded,
    overRuns: state?.overRuns ?? overBalls.reduce((sum, item) => sum + item.runs, 0),
    batterRuns,
    batterBalls,
    justFifty: batterRuns >= 50 && batterRuns - scored < 50,
    justHundred: batterRuns >= 100 && batterRuns - scored < 100,
    strikeRotated:
      ball.legal && scored % 2 === 1 && !overEnded && key !== "W",
    partnership,
    partnershipFifty:
      !!tracked &&
      !tracked.unknown &&
      key !== "W" &&
      partnership >= 50 &&
      previousPartnership < 50,
    partnershipHundred:
      !!tracked &&
      !tracked.unknown &&
      key !== "W" &&
      partnership >= 100 &&
      previousPartnership < 100,
    powerplayEnd: !!(ball.legal && state?.legal === 36 && !ended),
    chase: ball.innings === 2 && !!first,
    needed,
    remaining,
    target,
    chaseWon,
    chaseLost,
    tied,
    allOut: !!(ended && state?.wickets === 10),
    winning: chaseWon,
    seq: ball.seq ?? prior.length + 1,
    recentTemplates: prior
      .map((item) => item.commentaryTemplate)
      .filter((id): id is string => !!id)
      .slice(-4),
  };
}

function resultIs(ctx: CommentaryContext, key: string) {
  return ctx.key === key;
}

export const COMMENTARY_CANDIDATE_LIST: CommentaryCandidate[] = [
  {
    id: "dot-quiet",
    text: "{bowler} keeps {batter} quiet. Another dot.",
    tags: ["generic"],
    eligible: (ctx) =>
      resultIs(ctx, "0") &&
      !ctx.freeHit &&
      ctx.previousLegalDot &&
      ctx.consecutiveDots === 2,
  },
  {
    id: "dot-score",
    text: "No run to {batter}. {team} are {score}.",
    tags: ["score"],
    eligible: (ctx) => resultIs(ctx, "0") && !ctx.ended,
  },
  {
    id: "dot-notation",
    text: "{notation}: {bowler} to {batter}, dot ball.",
    tags: ["generic"],
    eligible: (ctx) => resultIs(ctx, "0"),
  },
  {
    id: "dot-powerplay",
    text: "Powerplay dot from {bowler}. {batter} adds nothing.",
    tags: ["phase"],
    eligible: (ctx) =>
      resultIs(ctx, "0") && ctx.phase === "powerplay" && !ctx.freeHit,
  },
  {
    id: "dot-death",
    text: "Death-over dot. {batter} takes no run off {bowler}.",
    tags: ["phase"],
    eligible: (ctx) => resultIs(ctx, "0") && ctx.phase === "death" && !ctx.freeHit,
  },
  {
    id: "dot-three",
    text: "{batter} is tied down. Three dots in a row.",
    tags: ["pattern"],
    eligible: (ctx) =>
      resultIs(ctx, "0") && ctx.consecutiveDots >= 3 && !ctx.freeHit,
  },
  {
    id: "dot-free",
    text: "Free hit for {batter}, and a dot off {bowler}.",
    tags: ["freehit"],
    eligible: (ctx) => resultIs(ctx, "0") && ctx.freeHit,
  },
  {
    id: "dot-chase",
    text: "{batter} takes no run. {team} need {needed} from {remaining} balls.",
    tags: ["pressure"],
    eligible: (ctx) =>
      resultIs(ctx, "0") && ctx.chase && !ctx.ended && ctx.remaining > 0,
  },
  {
    id: "one-rotate",
    text: "{batter} takes one and rotates the strike.",
    tags: ["generic"],
    eligible: (ctx) => resultIs(ctx, "1") && ctx.strikeRotated && !ctx.freeHit,
  },
  {
    id: "one-end",
    text: "{batter} takes a single off {bowler}. {team} are {score}.",
    tags: ["score"],
    eligible: (ctx) => resultIs(ctx, "1") && !ctx.strikeRotated,
  },
  {
    id: "one-plain",
    text: "Single for {batter} off {bowler}.",
    tags: ["generic"],
    eligible: (ctx) => resultIs(ctx, "1") && !ctx.freeHit,
  },
  {
    id: "one-powerplay",
    text: "Powerplay single. {batter} takes one off {bowler}.",
    tags: ["phase"],
    eligible: (ctx) =>
      resultIs(ctx, "1") && ctx.phase === "powerplay" && !ctx.freeHit,
  },
  {
    id: "one-death",
    text: "Death overs: {batter} takes one off {bowler}.",
    tags: ["phase"],
    eligible: (ctx) => resultIs(ctx, "1") && ctx.phase === "death" && !ctx.freeHit,
  },
  {
    id: "one-free",
    text: "Free hit: {batter} takes one off {bowler}.",
    tags: ["freehit"],
    eligible: (ctx) => resultIs(ctx, "1") && ctx.freeHit,
  },
  {
    id: "one-chase",
    text: "{batter} takes one. {team} need {needed} from {remaining} balls.",
    tags: ["pressure"],
    eligible: (ctx) =>
      resultIs(ctx, "1") && ctx.chase && !ctx.ended && ctx.remaining > 0,
  },
  {
    id: "two-plain",
    text: "{batter} collects two off {bowler}.",
    tags: ["generic"],
    eligible: (ctx) => resultIs(ctx, "2") && !ctx.freeHit,
  },
  {
    id: "two-score",
    text: "Two runs for {batter}. {team} move to {score}.",
    tags: ["score"],
    eligible: (ctx) => resultIs(ctx, "2"),
  },
  {
    id: "two-powerplay",
    text: "Powerplay: {batter} takes two off {bowler}.",
    tags: ["phase"],
    eligible: (ctx) =>
      resultIs(ctx, "2") && ctx.phase === "powerplay" && !ctx.freeHit,
  },
  {
    id: "two-death",
    text: "Useful two for {batter} in the death overs.",
    tags: ["phase"],
    eligible: (ctx) => resultIs(ctx, "2") && ctx.phase === "death" && !ctx.freeHit,
  },
  {
    id: "two-free",
    text: "Free hit: {batter} runs two off {bowler}.",
    tags: ["freehit"],
    eligible: (ctx) => resultIs(ctx, "2") && ctx.freeHit,
  },
  {
    id: "two-chase",
    text: "{batter} takes two. {team} need {needed} from {remaining} balls.",
    tags: ["pressure"],
    eligible: (ctx) =>
      resultIs(ctx, "2") && ctx.chase && !ctx.ended && ctx.remaining > 0,
  },
  {
    id: "four-plain",
    text: "Four for {batter}! {team} move to {score}.",
    tags: ["generic", "score"],
    eligible: (ctx) => resultIs(ctx, "4") && !ctx.freeHit && !ctx.winning,
  },
  {
    id: "four-boundary",
    text: "{batter} finds the boundary off {bowler}.",
    tags: ["generic"],
    eligible: (ctx) => resultIs(ctx, "4") && !ctx.winning,
  },
  {
    id: "four-together",
    text: "Back-to-back boundaries. {batter} hits four off {bowler}.",
    tags: ["pattern"],
    eligible: (ctx) =>
      resultIs(ctx, "4") && ctx.consecutiveBoundaries >= 2 && !ctx.winning,
  },
  {
    id: "four-powerplay",
    text: "Powerplay four for {batter} off {bowler}.",
    tags: ["phase"],
    eligible: (ctx) =>
      resultIs(ctx, "4") && ctx.phase === "powerplay" && !ctx.freeHit,
  },
  {
    id: "four-death",
    text: "Death-over four! {batter} hits four off {bowler}.",
    tags: ["phase"],
    eligible: (ctx) => resultIs(ctx, "4") && ctx.phase === "death" && !ctx.freeHit,
  },
  {
    id: "four-free",
    text: "Free hit, and {batter} hits four off {bowler}.",
    tags: ["freehit"],
    eligible: (ctx) => resultIs(ctx, "4") && ctx.freeHit,
  },
  {
    id: "four-chase",
    text: "Four for {batter}. {team} need {needed} from {remaining} balls.",
    tags: ["pressure"],
    eligible: (ctx) =>
      resultIs(ctx, "4") && ctx.chase && !ctx.ended && ctx.remaining > 0,
  },
  {
    id: "four-win",
    text: "Four for {batter}! {team} complete the chase.",
    tags: ["outcome"],
    eligible: (ctx) => resultIs(ctx, "4") && ctx.winning,
  },
  {
    id: "six-plain",
    text: "Six for {batter}! That takes {batter} to {batterRuns}.",
    tags: ["generic"],
    eligible: (ctx) => resultIs(ctx, "6") && !ctx.freeHit && !ctx.winning,
  },
  {
    id: "six-score",
    text: "{batter} hits six off {bowler}. {team} are {score}.",
    tags: ["score"],
    eligible: (ctx) => resultIs(ctx, "6") && !ctx.winning,
  },
  {
    id: "six-together",
    text: "Back-to-back sixes. {batter} hits six off {bowler}.",
    tags: ["pattern"],
    eligible: (ctx) =>
      resultIs(ctx, "6") && ctx.consecutiveSixes >= 2 && !ctx.winning,
  },
  {
    id: "six-boundary-together",
    text: "Back-to-back boundaries. {batter} hits six off {bowler}.",
    tags: ["pattern"],
    eligible: (ctx) =>
      resultIs(ctx, "6") &&
      ctx.consecutiveBoundaries >= 2 &&
      ctx.consecutiveSixes < 2 &&
      !ctx.winning,
  },
  {
    id: "six-powerplay",
    text: "Powerplay six for {batter} off {bowler}.",
    tags: ["phase"],
    eligible: (ctx) =>
      resultIs(ctx, "6") && ctx.phase === "powerplay" && !ctx.freeHit,
  },
  {
    id: "six-death",
    text: "Death-over six! {batter} hits six off {bowler}.",
    tags: ["phase"],
    eligible: (ctx) => resultIs(ctx, "6") && ctx.phase === "death" && !ctx.freeHit,
  },
  {
    id: "six-free",
    text: "Free hit, and {batter} hits six off {bowler}.",
    tags: ["freehit"],
    eligible: (ctx) => resultIs(ctx, "6") && ctx.freeHit,
  },
  {
    id: "six-chase",
    text: "Six for {batter}. {team} need {needed} from {remaining} balls.",
    tags: ["pressure"],
    eligible: (ctx) =>
      resultIs(ctx, "6") && ctx.chase && !ctx.ended && ctx.remaining > 0,
  },
  {
    id: "six-win",
    text: "Six for {batter}! {team} complete the chase.",
    tags: ["outcome"],
    eligible: (ctx) => resultIs(ctx, "6") && ctx.winning,
  },
  {
    id: "wicket-gone",
    text: "Gone! {batter} departs for {batterRuns} off {batterBalls}.",
    tags: ["generic"],
    eligible: (ctx) => resultIs(ctx, "W") && !ctx.allOut,
  },
  {
    id: "wicket-bowler",
    text: "Wicket. {bowler} removes {batter}. {team} are {score}.",
    tags: ["score"],
    eligible: (ctx) => resultIs(ctx, "W") && !ctx.ended,
  },
  {
    id: "wicket-powerplay",
    text: "Powerplay wicket: {batter} is out to {bowler}.",
    tags: ["phase"],
    eligible: (ctx) => resultIs(ctx, "W") && ctx.phase === "powerplay" && !ctx.allOut,
  },
  {
    id: "wicket-death",
    text: "Death-over wicket. {batter} is out to {bowler}.",
    tags: ["phase"],
    eligible: (ctx) => resultIs(ctx, "W") && ctx.phase === "death" && !ctx.allOut,
  },
  {
    id: "wicket-chase",
    text: "{batter} is out. {team} need {needed} from {remaining} balls.",
    tags: ["pressure"],
    eligible: (ctx) =>
      resultIs(ctx, "W") && ctx.chase && !ctx.ended && ctx.remaining > 0,
  },
  {
    id: "wicket-allout",
    text: "{batter} is out. All out for {scoreRuns}. {bowling} will need {target}.",
    tags: ["outcome"],
    eligible: (ctx) => resultIs(ctx, "W") && ctx.allOut && ctx.ball.innings === 1,
  },
  {
    id: "wicket-allout-chase",
    text: "{batter} is out. {team} are all out for {scoreRuns}.",
    tags: ["outcome"],
    eligible: (ctx) => resultIs(ctx, "W") && ctx.allOut && ctx.ball.innings === 2,
  },
  {
    id: "wide-plain",
    text: "Wide from {bowler}. An extra run and another delivery for {batter}.",
    tags: ["generic"],
    eligible: (ctx) => resultIs(ctx, "Wd") && !ctx.freeHit && !ctx.ended,
  },
  {
    id: "wide-score",
    text: "Wide from {bowler}. {batter} keeps strike. {team} are {score}.",
    tags: ["score"],
    eligible: (ctx) => resultIs(ctx, "Wd") && !ctx.freeHit && !ctx.ended,
  },
  {
    id: "wide-free",
    text: "Wide from {bowler}. The free hit carries over for {batter}.",
    tags: ["freehit"],
    eligible: (ctx) => resultIs(ctx, "Wd") && ctx.freeHit && ctx.freeHitNext,
  },
  {
    id: "wide-end",
    text: "Wide from {bowler}. {batter} sees the innings end at {score}.",
    tags: ["outcome"],
    eligible: (ctx) => resultIs(ctx, "Wd") && ctx.ended && !ctx.winning,
  },
  {
    id: "wide-win",
    text: "Wide from {bowler}. {batter} sees {team} complete the chase.",
    tags: ["outcome"],
    eligible: (ctx) => resultIs(ctx, "Wd") && ctx.winning,
  },
  {
    id: "nb-free",
    text: "No-ball from {bowler}. A free hit follows for {batter}.",
    tags: ["freehit"],
    eligible: (ctx) => resultIs(ctx, "Nb") && !ctx.freeHit && ctx.freeHitNext,
  },
  {
    id: "nb-carry",
    text: "Another no-ball from {bowler}. The free hit carries over for {batter}.",
    tags: ["freehit"],
    eligible: (ctx) =>
      resultIs(ctx, "Nb") && ctx.freeHit && ctx.freeHitNext && ctx.previousNoBall,
  },
  {
    id: "nb-carry-extra",
    text: "No-ball from {bowler}. The free hit carries over for {batter}.",
    tags: ["freehit"],
    eligible: (ctx) =>
      resultIs(ctx, "Nb") &&
      ctx.freeHit &&
      ctx.freeHitNext &&
      !ctx.previousNoBall,
  },
  {
    id: "nb-plain",
    text: "No-ball from {bowler} to {batter}. One extra, and the ball is rebowled.",
    tags: ["generic"],
    eligible: () => false,
  },
  {
    id: "nb-win",
    text: "No-ball from {bowler}. {batter} sees {team} complete the chase.",
    tags: ["outcome"],
    eligible: (ctx) => resultIs(ctx, "Nb") && ctx.winning,
  },
  {
    id: "nb-end",
    text: "No-ball from {bowler}. {batter} sees the innings end at {score}.",
    tags: ["outcome"],
    eligible: (ctx) => resultIs(ctx, "Nb") && ctx.ended && !ctx.winning,
  },
  {
    id: "fifty",
    text: "Fifty for {batter}, {batterRuns} off {batterBalls} balls.",
    tags: ["milestone"],
    eligible: (ctx) => ctx.justFifty && !ctx.justHundred && !ctx.winning,
  },
  {
    id: "hundred",
    text: "Hundred for {batter}, {batterRuns} off {batterBalls} balls.",
    tags: ["milestone"],
    eligible: (ctx) => ctx.justHundred && !ctx.winning,
  },
  {
    id: "partnership-fifty",
    text: "A 50-run partnership for {team}. {batter} is batting.",
    tags: ["milestone"],
    eligible: (ctx) => ctx.partnershipFifty && !ctx.ended,
  },
  {
    id: "partnership-four",
    text: "Four for {batter}! That brings up a fifty partnership.",
    tags: ["milestone"],
    eligible: (ctx) =>
      resultIs(ctx, "4") && ctx.partnershipFifty && !ctx.winning,
  },
  {
    id: "partnership-hundred",
    text: "A 100-run partnership for {team}. {batter} is batting.",
    tags: ["milestone"],
    eligible: (ctx) => ctx.partnershipHundred && !ctx.ended,
  },
  {
    id: "partnership-fifty-freehit",
    text: "A 50-run partnership for {team}. Free hit for {batter}.",
    tags: ["milestone", "freehit"],
    eligible: (ctx) =>
      ctx.partnershipFifty &&
      !ctx.ended &&
      (ctx.freeHit || ctx.key === "Nb" || (ctx.key === "Wd" && ctx.freeHit)),
  },
  {
    id: "partnership-hundred-freehit",
    text: "A 100-run partnership for {team}. Free hit for {batter}.",
    tags: ["milestone", "freehit"],
    eligible: (ctx) =>
      ctx.partnershipHundred &&
      !ctx.ended &&
      (ctx.freeHit || ctx.key === "Nb" || (ctx.key === "Wd" && ctx.freeHit)),
  },
  {
    id: "powerplay-end",
    text: "Powerplay complete. {team} are {score}. {batter} faced that ball.",
    tags: ["phase"],
    eligible: (ctx) => ctx.powerplayEnd,
  },
  {
    id: "over-expensive",
    text: "{batter} faces the last ball. That makes it {overRuns} runs from the over.",
    tags: ["phase"],
    eligible: (ctx) => ctx.overEnded && ctx.overRuns >= 12 && !ctx.ended,
  },
  {
    id: "win-remain",
    text: "That seals it! {batter} helps {team} complete the chase with {remaining} balls remaining.",
    tags: ["outcome"],
    eligible: (ctx) => ctx.winning && ctx.remaining > 0,
  },
  {
    id: "win-generic",
    text: "{batter} finishes it. {team} complete the chase.",
    tags: ["outcome"],
    eligible: (ctx) => ctx.winning,
  },
  {
    id: "tie-end",
    text: "Scores tied. {batter} finishes the innings with {team} on {score}.",
    tags: ["outcome"],
    eligible: (ctx) => ctx.tied,
  },
  {
    id: "first-end",
    text: "Innings complete. {team} finish on {score}. {batter} faced the last ball.",
    tags: ["outcome"],
    eligible: (ctx) => ctx.ended && ctx.ball.innings === 1 && !ctx.allOut,
  },
  {
    id: "chase-short",
    text: "{team} finish on {score}, short of {target}. {batter} faced the last ball.",
    tags: ["outcome"],
    eligible: (ctx) => ctx.chaseLost && !ctx.allOut,
  },
];

export const COMMENTARY_CANDIDATES: Record<string, string[]> = Object.fromEntries(
  ["0", "1", "2", "4", "6", "W", "Wd", "Nb"].map((key) => [
    key,
    COMMENTARY_CANDIDATE_LIST.map((candidate) => candidate.text),
  ]),
);

export function eligibleCommentary(ctx: CommentaryContext) {
  return COMMENTARY_CANDIDATE_LIST.filter((candidate) => candidate.eligible(ctx));
}

export function fillCommentary(template: string, ctx: CommentaryContext) {
  const scoreRuns = ctx.ball.state ? String(ctx.ball.state.runs) : ctx.score;
  return template
    .replaceAll("{bowler}", ctx.ball.bowler)
    .replaceAll("{batter}", ctx.ball.batter)
    .replaceAll("{over}", String(ctx.ball.over - 1))
    .replaceAll("{delivery}", String(ctx.ball.delivery))
    .replaceAll("{notation}", ctx.notation)
    .replaceAll("{overName}", ctx.overName)
    .replaceAll("{team}", ctx.team)
    .replaceAll("{bowling}", ctx.bowling)
    .replaceAll("{score}", ctx.score)
    .replaceAll("{scoreRuns}", scoreRuns)
    .replaceAll("{batterRuns}", String(ctx.batterRuns))
    .replaceAll("{batterBalls}", String(ctx.batterBalls))
    .replaceAll("{needed}", String(ctx.needed))
    .replaceAll("{remaining}", String(ctx.remaining))
    .replaceAll("{target}", String(ctx.target || ctx.needed))
    .replaceAll("{overRuns}", String(ctx.overRuns))
    .replaceAll("{partnership}", String(ctx.partnership));
}

export function factualCommentary(ball: CommentaryBall) {
  const ctx = buildCommentaryContext(ball);
  const result =
    ctx.key === "W"
      ? "wicket"
      : ctx.key === "Wd"
        ? "wide"
        : ctx.key === "Nb"
          ? "no-ball"
          : ctx.key === "0"
            ? "dot ball"
            : ctx.key + (ctx.key === "1" ? " run" : " runs");
  return (
    ctx.notation +
    " " +
    ball.bowler +
    " to " +
    ball.batter +
    ", " +
    result +
    ". " +
    ctx.team +
    " " +
    ctx.score +
    "."
  );
}

export function commentaryFeatures(
  ctx: CommentaryContext,
  candidate: CommentaryCandidate,
) {
  const tag = (name: (typeof COMMENTARY_TAGS)[number]) =>
    candidate.tags.includes(name) ? 1 : 0;
  return [
    1,
    ctx.key === "0" ? 1 : 0,
    ctx.key === "1" ? 1 : 0,
    ctx.key === "2" ? 1 : 0,
    ctx.key === "4" ? 1 : 0,
    ctx.key === "6" ? 1 : 0,
    ctx.key === "W" ? 1 : 0,
    ctx.key === "Wd" ? 1 : 0,
    ctx.key === "Nb" ? 1 : 0,
    ctx.freeHit ? 1 : 0,
    ctx.freeHitNext ? 1 : 0,
    ctx.ball.over / 20,
    ctx.ball.delivery / 6,
    ctx.ball.legal ? 1 : 0,
    ctx.ball.innings === 2 ? 1 : 0,
    ctx.phase === "powerplay" ? 1 : 0,
    ctx.phase === "death" ? 1 : 0,
    ctx.phase === "middle" ? 1 : 0,
    ctx.ended ? 1 : 0,
    Math.min(ctx.consecutiveDots, 6) / 6,
    ctx.justFifty ? 1 : 0,
    ctx.justHundred ? 1 : 0,
    ctx.chase ? 1 : 0,
    Math.min(ctx.needed, 60) / 60,
    Math.min(ctx.remaining, 120) / 120,
    ctx.overEnded ? 1 : 0,
    Math.min(ctx.overRuns, 24) / 24,
    Math.min(ctx.batterRuns, 100) / 100,
    ctx.winning ? 1 : 0,
    ctx.allOut ? 1 : 0,
    ctx.tied ? 1 : 0,
    ctx.powerplayEnd ? 1 : 0,
    ctx.partnershipFifty ? 1 : 0,
    tag("generic"),
    tag("phase"),
    tag("freehit"),
    tag("milestone"),
    tag("pattern"),
    tag("pressure"),
    tag("outcome"),
    tag("score"),
    (ctx.freeHit ? 1 : 0) * tag("freehit"),
    (ctx.freeHitNext ? 1 : 0) * tag("freehit"),
    (ctx.justFifty || ctx.justHundred ? 1 : 0) * tag("milestone"),
    (ctx.consecutiveDots >= 3 ? 1 : 0) * tag("pattern"),
    (ctx.chase && ctx.remaining <= 24 ? 1 : 0) * tag("pressure"),
    (ctx.ended ? 1 : 0) * tag("outcome"),
    (ctx.phase !== "middle" ? 1 : 0) * tag("phase"),
    (ctx.winning ? 1 : 0) * tag("outcome"),
  ];
}

export function editorialCommentaryScore(
  candidate: CommentaryCandidate,
  ctx: CommentaryContext,
) {
  if (!candidate.eligible(ctx)) return -Infinity;
  let score = 4;
  if (candidate.tags.includes("outcome") && ctx.ended) score += 60;
  if (candidate.tags.includes("milestone") && (ctx.justFifty || ctx.justHundred))
    score += 50;
  if (candidate.tags.includes("milestone") && ctx.partnershipFifty) score += 28;
  if (
    candidate.tags.includes("freehit") &&
    (ctx.freeHit || ctx.key === "Nb" || (ctx.key === "Wd" && ctx.freeHit))
  )
    score += 36;
  if (candidate.tags.includes("pattern") && ctx.consecutiveDots >= 3) score += 32;
  if (candidate.tags.includes("pressure") && ctx.chase && ctx.remaining <= 24)
    score += 24;
  if (candidate.tags.includes("phase") && ctx.powerplayEnd) score += 30;
  if (candidate.tags.includes("phase") && ctx.overEnded && ctx.overRuns >= 12)
    score += 22;
  if (candidate.tags.includes("phase") && ctx.phase !== "middle") score += 2;
  if (candidate.tags.includes("score")) score += 3;
  if (ctx.recentTemplates.includes(candidate.id)) score -= 10;
  score += ((ctx.seq + candidate.id.length) % 3) * 0.2;
  return score;
}

export function preferredCommentaryId(
  ball: CommentaryBall,
  recent: RecentDelivery[] = [],
) {
  const ctx = buildCommentaryContext(ball, recent);
  const ranked = eligibleCommentary(ctx)
    .map((candidate) => ({
      id: candidate.id,
      score: editorialCommentaryScore(candidate, ctx),
    }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return ranked[0]?.id ?? "";
}

export function commentaryFactTokens(b: CommentaryBall) {
  return [b.bowler, b.batter, deliveryNotation(b.over, b.delivery)];
}

function highlightFeatures(
  kind: string,
  value: number,
  innings: number,
  ended: boolean,
) {
  const kinds = [
    "score",
    "outcome",
    "top",
    "second",
    "boundaries",
    "wickets",
    "fifty",
    "hundred",
    "rate",
    "all-out",
    "bowling",
    "powerplay",
    "death",
    "partnership",
    "collapse",
    "extras",
    "dots",
  ];
  return [
    1,
    ...kinds.map((name) => (name === kind ? 1 : 0)),
    Math.min(value, 200) / 100,
    innings === 2 ? 1 : 0,
    ended ? 1 : 0,
  ];
}

function inningsBalls(
  ball: HighlightBall,
  history: HighlightHistoryBall[] = [],
) {
  return history.filter(
    (item) => item.innings == null || item.innings === ball.innings,
  );
}

export function highlightCandidates(
  b: HighlightBall,
  history: HighlightHistoryBall[] = [],
): HighlightCandidate[] {
  const s = b.state;
  const players = [...s.players].sort(
    (a, c) => c.runs - a.runs || a.balls - c.balls,
  );
  const top = players[0];
  const second = players[1];
  const fours = s.players.reduce((n, p) => n + p.fours, 0);
  const sixes = s.players.reduce((n, p) => n + p.sixes, 0);
  const overs = s.overs ?? completedOvers(s.legal);
  const balls = inningsBalls(b, history);
  const leaders = s.players.filter((player) => player.runs === top.runs && top.runs > 0);
  const extras =
    s.extras ??
    balls.filter((item) => !item.legal).reduce((n, item) => n + item.runs, 0);
  const dots =
    s.dots ??
    balls.filter((item) => item.legal && resultKey(item.result) === "0").length;
  const items: HighlightCandidate[] = [
    {
      id: "score",
      group: "score",
      overlap: ["score"],
      text:
        battingTeam(b.innings) +
        " finish on " +
        s.runs +
        "/" +
        s.wickets +
        " after " +
        overs +
        " overs",
      features: highlightFeatures("score", s.runs, b.innings, !!s.ended),
    },
    {
      id: "top",
      group: "batting:" + (leaders[0]?.name ?? top.name),
      overlap: top.runs
        ? leaders.map((player) => "bat:" + player.name)
        : ["score", "bat-empty"],
      text: !top.runs
        ? "No batter scored in this innings"
        : leaders.length > 1
          ? leaders.map((player) => player.name).join(" and ") +
            " share the top score with " +
            top.runs
          : top.name + " leads the scoring with " + top.runs + " off " + top.balls,
      features: highlightFeatures("top", top.runs, b.innings, !!s.ended),
    },
    {
      id: "boundaries",
      group: "boundaries",
      overlap: ["boundaries"],
      text:
        fours + sixes
          ? fours + " fours and " + sixes + " sixes in the innings"
          : "No boundaries were hit",
      features: highlightFeatures(
        "boundaries",
        fours + sixes,
        b.innings,
        !!s.ended,
      ),
    },
    {
      id: "wickets",
      group: "wickets",
      overlap: ["wickets"],
      text: s.wickets ? s.wickets + " wickets fell" : "No wickets fell",
      features: highlightFeatures("wickets", s.wickets, b.innings, !!s.ended),
    },
    {
      id: "rate",
      group: "rate",
      overlap: ["rate"],
      text: "Innings run rate " + (s.runRate ?? 0),
      features: highlightFeatures("rate", s.runRate ?? 0, b.innings, !!s.ended),
    },
    {
      id: "extras",
      group: "extras",
      overlap: ["extras"],
      text: extras ? extras + " extras in the innings" : "No extras were conceded",
      features: highlightFeatures("extras", extras, b.innings, !!s.ended),
    },
    {
      id: "dots",
      group: "dots",
      overlap: ["dots"],
      text: s.legal
        ? dots +
          " dot balls, " +
          Math.round((100 * dots) / s.legal) +
          "% of legal deliveries"
        : "No legal deliveries were bowled",
      features: highlightFeatures("dots", dots, b.innings, !!s.ended),
    },
  ];
  if (second && second.runs && second.name !== top.name)
    items.push({
      id: "second",
      group: "batting:" + second.name,
      overlap: ["bat:" + second.name],
      text: second.name + " made " + second.runs + " off " + second.balls,
      features: highlightFeatures("second", second.runs, b.innings, !!s.ended),
    });
  if (s.wickets === 10)
    items.push({
      id: "all-out",
      group: "outcome",
      overlap: ["outcome", "wickets"],
      text: battingTeam(b.innings) + " were bowled out for " + s.runs,
      features: highlightFeatures("all-out", s.runs, b.innings, !!s.ended),
    });
  if (s.first) {
    const target = s.first.runs + 1;
    if (s.runs > s.first.runs)
      items.push({
        id: "chase-win",
        group: "outcome",
        overlap: ["outcome"],
        text:
          battingTeam(b.innings) +
          " complete the chase with " +
          Math.max(0, 120 - s.legal) +
          " balls remaining",
        features: highlightFeatures("outcome", target, b.innings, !!s.ended),
      });
    else if (s.runs === s.first.runs)
      items.push({
        id: "tie",
        group: "outcome",
        overlap: ["outcome"],
        text: "The match is tied",
        features: highlightFeatures("outcome", s.runs, b.innings, !!s.ended),
      });
    else {
      const margin = s.first.runs - s.runs;
      items.push({
        id: "chase-loss",
        group: "outcome",
        overlap: ["outcome"],
        text:
          bowlingTeam(b.innings) +
          " win by " +
          margin +
          " run" +
          (margin === 1 ? "" : "s"),
        features: highlightFeatures("outcome", margin, b.innings, !!s.ended),
      });
    }
  } else {
    items.push({
      id: "target",
      group: "outcome",
      overlap: ["outcome"],
      text: bowlingTeam(b.innings) + " will need " + (s.runs + 1) + " to win",
      features: highlightFeatures("outcome", s.runs + 1, b.innings, !!s.ended),
    });
  }
  for (const player of s.players) {
    if (player.runs >= 100)
      items.push({
        id: "hundred-" + player.name,
        group: "batting:" + player.name,
        overlap: ["bat:" + player.name],
        text:
          player.name +
          " scored a hundred, " +
          player.runs +
          " off " +
          player.balls,
        features: highlightFeatures("hundred", player.runs, b.innings, !!s.ended),
      });
    else if (player.runs >= 50)
      items.push({
        id: "fifty-" + player.name,
        group: "batting:" + player.name,
        overlap: ["bat:" + player.name],
        text:
          player.name + " scored fifty, " + player.runs + " off " + player.balls,
        features: highlightFeatures("fifty", player.runs, b.innings, !!s.ended),
      });
  }
  const bowlingFigures = s.bowling
    ? Object.entries(s.bowling)
    : (() => {
        const bowling = new Map<string, { runs: number; wickets: number }>();
        for (const item of balls) {
          const row = bowling.get(item.bowler) ?? { runs: 0, wickets: 0 };
          row.runs += item.runs;
          if (resultKey(item.result) === "W") row.wickets++;
          bowling.set(item.bowler, row);
        }
        return [...bowling.entries()];
      })();
  const best = [...bowlingFigures].sort(
    (a, c) => c[1].wickets - a[1].wickets || a[1].runs - c[1].runs,
  )[0];
  if (best && best[1].wickets)
    items.push({
      id: "bowling",
      group: "bowling",
      overlap: ["bowling"],
      text:
        best[0] +
        " took " +
        best[1].wickets +
        " wicket" +
        (best[1].wickets === 1 ? "" : "s") +
        " for " +
        best[1].runs +
        " runs",
      features: highlightFeatures(
        "bowling",
        best[1].wickets,
        b.innings,
        !!s.ended,
      ),
    });
  const powerplay =
    s.powerplay ??
    (() => {
      const power = balls.filter((item) => item.over <= 6);
      const lastPower = [...power].reverse().find((item) => item.state);
      return lastPower?.state
        ? { runs: lastPower.state.runs, wickets: lastPower.state.wickets }
        : null;
    })();
  if (powerplay && (powerplay.runs > 0 || s.runs > 0))
    items.push({
      id: "powerplay",
      group: "powerplay",
      overlap: ["powerplay"],
      text:
        battingTeam(b.innings) +
        " add " +
        powerplay.runs +
        " runs during the powerplay",
      features: highlightFeatures(
        "powerplay",
        powerplay.runs,
        b.innings,
        !!s.ended,
      ),
    });
  const deathRuns =
    s.deathRuns ??
    balls
      .filter((item) => item.over >= 16)
      .reduce((n, item) => n + item.runs, 0);
  if ((s.legal > 90 || balls.some((item) => item.over >= 16)) && deathRuns > 0)
    items.push({
      id: "death",
      group: "death",
      overlap: ["death"],
      text: deathRuns + " runs came in the death overs",
      features: highlightFeatures("death", deathRuns, b.innings, !!s.ended),
    });
  let bestStand = s.bestPartnership ?? 0;
  if (!bestStand && balls.length) {
    let current = 0;
    for (const item of balls) {
      current += item.runs;
      if (current > bestStand) bestStand = current;
      if (resultKey(item.result) === "W") current = 0;
    }
  }
  if (bestStand >= 30)
    items.push({
      id: "partnership",
      group: "partnership",
      overlap: ["partnership"],
      text: "Best partnership of the innings: " + bestStand + " runs",
      features: highlightFeatures(
        "partnership",
        bestStand,
        b.innings,
        !!s.ended,
      ),
    });
  let collapse = s.maxCollapse ?? 0;
  if (!collapse && balls.length) {
    let windowWickets = 0;
    const recentLegal: string[] = [];
    for (const item of balls) {
      if (!item.legal) continue;
      recentLegal.push(resultKey(item.result));
      if (resultKey(item.result) === "W") windowWickets++;
      if (recentLegal.length > 12) {
        const removed = recentLegal.shift();
        if (removed === "W") windowWickets--;
      }
      collapse = Math.max(collapse, windowWickets);
    }
  }
  if (collapse >= 3)
    items.push({
      id: "collapse",
      group: "collapse",
      overlap: ["collapse", "wickets"],
      text: collapse + " wickets fell in a short spell",
      features: highlightFeatures("collapse", collapse, b.innings, !!s.ended),
    });
  return items;
}

export function preferredHighlightIds(
  b: HighlightBall,
  history: HighlightHistoryBall[] = [],
) {
  const ranked = highlightCandidates(b, history)
    .map((item) => {
      const kind = item.id.split("-")[0];
      const value = item.features[item.features.length - 3] * 100;
      let score = 0;
      if (item.id === "chase-win" || item.id === "chase-loss" || item.id === "tie")
        score = 100;
      else if (item.id === "target") score = 92;
      else if (kind === "hundred") score = 95;
      else if (item.id === "score") score = 88;
      else if (kind === "fifty") score = 80;
      else if (item.id === "all-out") score = 84;
      else if (item.id === "top") score = 70 + Math.min(value, 40) / 10;
      else if (item.id === "bowling") score = 62 + value;
      else if (item.id === "collapse") score = 58 + value;
      else if (item.id === "partnership") score = 50 + value / 10;
      else if (item.id === "powerplay") score = 46;
      else if (item.id === "death") score = 44 + value / 10;
      else if (item.id === "boundaries") score = 30 + value / 2;
      else if (item.id === "wickets") score = 28 + value;
      else if (item.id === "second") score = 26 + value / 5;
      else if (item.id === "extras") score = 22;
      else if (item.id === "dots") score = 20;
      else score = 10;
      return { id: item.id, group: item.group, overlap: item.overlap, score };
    })
    .sort((a, c) => c.score - a.score || a.id.localeCompare(c.id));
  const picked: string[] = [];
  const used = new Set<string>();
  for (const item of ranked) {
    if (item.overlap.some((key) => used.has(key))) continue;
    picked.push(item.id);
    item.overlap.forEach((key) => used.add(key));
    if (picked.length === 3) break;
  }
  return picked;
}

export function selectDiverseHighlights(
  ranked: HighlightCandidate[],
): HighlightCandidate[] {
  const picked: HighlightCandidate[] = [];
  const used = new Set<string>();
  const texts = new Set<string>();
  for (const candidate of ranked) {
    if (
      texts.has(candidate.text) ||
      candidate.overlap.some((key) => used.has(key))
    )
      continue;
    picked.push(candidate);
    candidate.overlap.forEach((key) => used.add(key));
    texts.add(candidate.text);
    if (picked.length === 3) break;
  }
  return picked;
}
