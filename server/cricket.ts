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
  };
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
  if (legal) {
    s.free = false;
    s.legal++;
    batter.balls++;
    batter.runs += runs;
    if (runs === 4) batter.fours++;
    if (runs === 6) batter.sixes++;
    if (result === "W") {
      batter.out = true;
      s.wickets++;
      if (s.wickets < 10) s.striker = s.wickets + 1;
    }
    if (Boolean(runs % 2) !== (s.legal % 6 === 0))
      [s.striker, s.partner] = [s.partner, s.striker];
  } else if (result === "Nb") s.free = true;
  s.runRate = s.legal ? +((6 * s.runs) / s.legal).toFixed(2) : 0;
  s.overs = Math.floor(s.legal / 6) + "." + (s.legal % 6);
  s.ended =
    s.legal === 120 || s.wickets === 10 || s.runs > (s.first?.runs ?? Infinity);
  if (s.ended) s.free = false;
  return { ...ball, state: s };
}
