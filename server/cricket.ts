export type Player = {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out?: boolean;
};
type Innings = {
  runs: number;
  wickets: number;
  legal: number;
  players: Player[];
};
export type Partnership = {
  runs: number;
  balls: number;
  batters: [string, string];
  announced: number[];
  unknown?: boolean;
};
export type BowlingFigure = {
  runs: number;
  wickets: number;
  balls: number;
};
export type State = Innings & {
  game: number;
  innings: number;
  first: Innings | null;
  striker: number;
  partner: number;
  free: boolean;
  ended?: boolean;
  runRate?: number;
  overs?: string;
  partnership?: Partnership;
  bestPartnership?: number;
  lastPartnership?: number;
  overRuns?: number;
  extras?: number;
  dots?: number;
  bowling?: Record<string, BowlingFigure>;
  powerplay?: { runs: number; wickets: number } | null;
  deathRuns?: number;
  legalWindow?: string[];
  maxCollapse?: number;
  overComplete?: boolean;
};
export type AggregateBall = {
  runs: number;
  legal: boolean;
  result: string | number;
  bowler: string;
  over: number;
  batter?: string;
};
export type Ball = ReturnType<typeof deliver> & {
  seq: number;
  at: number;
  commentary: string;
  summary?: string[];
  assisted?: boolean;
  commentarySource?: "local-ml" | "factual";
  commentaryModel?: string;
  commentaryTemplate?: string;
  summarySource?: "local-ml" | "factual";
  summaryModel?: string;
};
const teams = [
  "R Sharma,S Gill,V Kohli,S Yadav,R Pant,H Pandya,R Jadeja,A Patel,K Yadav,J Bumrah,A Singh",
  "T Head,D Warner,M Marsh,G Maxwell,S Smith,M Stoinis,T David,P Cummins,M Starc,A Zampa,J Hazlewood",
].map((s) => s.split(","));
export function start(game = 1, first: Innings | null = null): State {
  return {
    game,
    innings: first ? 2 : 1,
    first,
    runs: 0,
    wickets: 0,
    legal: 0,
    striker: 0,
    partner: 1,
    free: false,
    players: teams[first ? 1 : 0].map((name) => ({
      name,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
    })),
    partnership: {
      runs: 0,
      balls: 0,
      batters: [
        teams[first ? 1 : 0][0],
        teams[first ? 1 : 0][1],
      ],
      announced: [],
    },
    bestPartnership: 0,
    lastPartnership: 0,
    overRuns: 0,
    extras: 0,
    dots: 0,
    bowling: {},
    powerplay: null,
    deathRuns: 0,
    legalWindow: [],
    maxCollapse: 0,
    overComplete: false,
  };
}
export function needsHydration(state?: State) {
  return (
    !state?.partnership ||
    state.partnership.unknown ||
    !state.bowling ||
    state.extras == null ||
    !state.legalWindow ||
    state.overComplete == null
  );
}
export function rebuildAggregates(state: State, history: AggregateBall[]) {
  const nextState = structuredClone(state);
  const opened = start(state.game, state.first);
  nextState.partnership = opened.partnership;
  nextState.bestPartnership = 0;
  nextState.lastPartnership = 0;
  nextState.overRuns = 0;
  nextState.extras = 0;
  nextState.dots = 0;
  nextState.bowling = {};
  nextState.powerplay = null;
  nextState.deathRuns = 0;
  nextState.legalWindow = [];
  nextState.maxCollapse = 0;
  nextState.overComplete = false;
  let legal = 0;
  let wickets = 0;
  let runs = 0;
  let striker = 0;
  let partner = 1;
  const players = opened.players.map((player) => player.name);
  for (const ball of history) {
    if (nextState.overComplete) nextState.overRuns = 0;
    nextState.overComplete = false;
    nextState.overRuns! += ball.runs;
    nextState.partnership!.runs += ball.runs;
    runs += ball.runs;
    if (!ball.legal) nextState.extras! += ball.runs;
    const figure = (nextState.bowling![ball.bowler] ??= {
      runs: 0,
      wickets: 0,
      balls: 0,
    });
    figure.runs += ball.runs;
    if (ball.legal) {
      figure.balls++;
      nextState.partnership!.balls++;
      legal++;
      if (String(ball.result) === "0") nextState.dots! += 1;
      if (String(ball.result) === "W") {
        figure.wickets++;
        wickets++;
        nextState.lastPartnership = nextState.partnership!.runs;
        nextState.bestPartnership = Math.max(
          nextState.bestPartnership!,
          nextState.partnership!.runs,
        );
        if (wickets < 10) striker = wickets + 1;
      }
      if (
        Boolean((String(ball.result) === "W" ? 0 : Number(ball.result) || 0) % 2) !==
        (legal % 6 === 0)
      )
        [striker, partner] = [partner, striker];
      if (String(ball.result) === "W" && wickets < 10)
        nextState.partnership = {
          runs: 0,
          balls: 0,
          batters: [players[striker], players[partner]],
          announced: [],
        };
      else if (String(ball.result) !== "W")
        nextState.partnership!.batters = [players[striker], players[partner]];
      nextState.legalWindow = [
        ...(nextState.legalWindow ?? []),
        String(ball.result),
      ].slice(-12);
      nextState.maxCollapse = Math.max(
        nextState.maxCollapse ?? 0,
        nextState.legalWindow.filter((item) => item === "W").length,
      );
      if (legal % 6 === 0) nextState.overComplete = true;
      if (legal === 36) nextState.powerplay = { runs, wickets };
    }
    if (ball.over >= 16) nextState.deathRuns! += ball.runs;
    for (const mark of [50, 100, 150, 200])
      if (
        nextState.partnership!.runs >= mark &&
        !nextState.partnership!.announced.includes(mark)
      )
        nextState.partnership!.announced.push(mark);
  }
  nextState.bestPartnership = Math.max(
    nextState.bestPartnership!,
    nextState.partnership!.runs,
  );
  if (
    runs !== state.runs ||
    legal !== state.legal ||
    wickets !== state.wickets
  ) {
    nextState.partnership = {
      runs: 0,
      balls: 0,
      batters: [state.players[state.striker].name, state.players[state.partner].name],
      announced: [],
      unknown: true,
    };
  }
  return nextState;
}
export const bucket = (n: number) => (n < 6 ? "0-5" : n < 11 ? "6-10" : "11+");
export const buckets = ["0-5", "6-10", "11+"];
export function points(a: string, b: string) {
  return [10, 3, 0][Math.abs(buckets.indexOf(a) - buckets.indexOf(b))];
}
export function next(s?: State): State {
  if (!s?.ended) return s || start();
  return s.first
    ? start(s.game + 1)
    : start(s.game, {
        runs: s.runs,
        wickets: s.wickets,
        legal: s.legal,
        players: s.players,
      });
}
export function deliver(previous?: State, outcome?: string | number) {
  const s = structuredClone(next(previous));
  if (!s.partnership || !s.bowling) {
    s.partnership = {
      runs: 0,
      balls: 0,
      batters: [s.players[s.striker].name, s.players[s.partner].name],
      announced: [],
      unknown: true,
    };
    s.bestPartnership ??= 0;
    s.lastPartnership ??= 0;
    s.overRuns ??= 0;
    s.extras ??= 0;
    s.dots ??= 0;
    s.bowling ??= {};
    s.powerplay ??= null;
    s.deathRuns ??= 0;
    s.legalWindow ??= [];
    s.maxCollapse ??= 0;
    s.overComplete ??= false;
  }
  if (s.overComplete) s.overRuns = 0;
  s.overComplete = false;
  const over = Math.floor(s.legal / 6) + 1;
  const batter = s.players[s.striker],
    bowler = teams[2 - s.innings][10 - ((over - 1) % 5)];
  const pool = [
    0,
    0,
    0,
    1,
    1,
    1,
    1,
    2,
    2,
    4,
    6,
    "W",
    "Wd",
    "Nb",
    ...(over > 15 ? [4, 6, "W"] : [0, 1, 1, 0, 4]),
  ];
  let result = outcome ?? pool[Math.floor(Math.random() * pool.length)];
  const legal = !["Wd", "Nb"].includes(String(result));
  if (s.free && result === "W") result = 0;
  const runs = legal ? Number(result) || 0 : 1;
  const ball = {
    game: s.game,
    innings: s.innings,
    over,
    delivery: (s.legal % 6) + 1,
    batter: batter.name,
    bowler,
    result,
    runs,
    legal,
    freeHit: s.free,
  };
  s.runs += runs;
  s.overRuns = (s.overRuns ?? 0) + runs;
  s.partnership!.runs += runs;
  if (!legal) s.extras = (s.extras ?? 0) + runs;
  const figure = (s.bowling![bowler] ??= { runs: 0, wickets: 0, balls: 0 });
  figure.runs += runs;
  if (legal) {
    s.free = false;
    s.legal++;
    s.partnership!.balls++;
    figure.balls++;
    batter.balls++;
    batter.runs += runs;
    if (result !== "W" && runs === 0) s.dots = (s.dots ?? 0) + 1;
    if (runs === 4) batter.fours++;
    if (runs === 6) batter.sixes++;
    if (result === "W") {
      batter.out = true;
      s.wickets++;
      figure.wickets++;
      s.lastPartnership = s.partnership!.runs;
      s.bestPartnership = Math.max(s.bestPartnership ?? 0, s.partnership!.runs);
      if (s.wickets < 10) s.striker = s.wickets + 1;
    }
    if (Boolean(runs % 2) !== (s.legal % 6 === 0))
      [s.striker, s.partner] = [s.partner, s.striker];
    if (result === "W" && s.wickets < 10)
      s.partnership = {
        runs: 0,
        balls: 0,
        batters: [s.players[s.striker].name, s.players[s.partner].name],
        announced: [],
        unknown: s.partnership!.unknown,
      };
    else if (result !== "W" && !s.partnership!.unknown)
      s.partnership!.batters = [
        s.players[s.striker].name,
        s.players[s.partner].name,
      ];
    s.legalWindow = [...(s.legalWindow ?? []), String(result)].slice(-12);
    s.maxCollapse = Math.max(
      s.maxCollapse ?? 0,
      s.legalWindow.filter((item) => item === "W").length,
    );
    if (s.legal % 6 === 0) s.overComplete = true;
    if (s.legal === 36) s.powerplay = { runs: s.runs, wickets: s.wickets };
  } else if (result === "Nb") s.free = true;
  if (over >= 16) s.deathRuns = (s.deathRuns ?? 0) + runs;
  if (!s.partnership!.unknown)
    for (const mark of [50, 100, 150, 200])
      if (
        s.partnership!.runs >= mark &&
        !s.partnership!.announced.includes(mark)
      )
        s.partnership!.announced.push(mark);
  s.bestPartnership = Math.max(s.bestPartnership ?? 0, s.partnership!.runs);
  s.runRate = s.legal ? +((6 * s.runs) / s.legal).toFixed(2) : 0;
  s.overs = Math.floor(s.legal / 6) + "." + (s.legal % 6);
  s.ended =
    s.legal === 120 || s.wickets === 10 || s.runs > (s.first?.runs ?? Infinity);
  if (s.ended) s.free = false;
  return { ...ball, state: s };
}
