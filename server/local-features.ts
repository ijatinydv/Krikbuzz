export const COMMENTARY_MODEL = "krikbuzz-commentary-ranker-v1";
export const HIGHLIGHT_MODEL = "krikbuzz-highlight-ranker-v1";

export const COMMENTARY_CANDIDATES: Record<string, string[]> = {
  "0": [
    "{bowler} to {batter} — Dot ball.",
    "{bowler} to {batter} — No run from this delivery.",
    "Over {over}.{delivery}: {batter} adds nothing off {bowler}.",
    "Powerplay over {over}: {bowler} to {batter}, dot ball.",
    "Death over {over}: {bowler} to {batter}, no run.",
    "Free hit: {bowler} to {batter}, still a dot ball.",
    "Chase ball {over}.{delivery}: {batter} takes no run off {bowler}.",
  ],
  "1": [
    "{bowler} to {batter} — One run.",
    "{bowler} to {batter} — A single to {batter}.",
    "Over {over}.{delivery}: {batter} takes one off {bowler}.",
    "Powerplay over {over}: {batter} takes a single off {bowler}.",
    "Death over {over}: {batter} takes one off {bowler}.",
    "Free hit: {bowler} to {batter}, one run.",
    "Chase ball {over}.{delivery}: {batter} takes one off {bowler}.",
  ],
  "2": [
    "{bowler} to {batter} — Two runs.",
    "{bowler} to {batter} — {batter} collects two.",
    "Over {over}.{delivery}: two runs to {batter} off {bowler}.",
    "Powerplay over {over}: {batter} takes two off {bowler}.",
    "Death over {over}: {batter} takes two off {bowler}.",
    "Free hit: {bowler} to {batter}, two runs.",
    "Chase ball {over}.{delivery}: {batter} takes two off {bowler}.",
  ],
  "4": [
    "{bowler} to {batter} — Four!",
    "{bowler} to {batter} — Boundary for four.",
    "Over {over}.{delivery}: {batter} hits four off {bowler}.",
    "Powerplay over {over}: {batter} hits four off {bowler}!",
    "Death over {over}: {batter} hits four off {bowler}!",
    "Free hit: {bowler} to {batter}, four!",
    "Chase ball {over}.{delivery}: {batter} hits four off {bowler}!",
  ],
  "6": [
    "{bowler} to {batter} — Six!",
    "{bowler} to {batter} — Maximum, six runs.",
    "Over {over}.{delivery}: {batter} hits six off {bowler}.",
    "Powerplay over {over}: {batter} hits six off {bowler}!",
    "Death over {over}: {batter} hits six off {bowler}!",
    "Free hit: {bowler} to {batter}, six!",
    "Chase ball {over}.{delivery}: {batter} hits six off {bowler}!",
  ],
  W: [
    "{bowler} to {batter} — Wicket!",
    "{bowler} to {batter} — {batter} is out.",
    "Over {over}.{delivery}: wicket, {batter} out to {bowler}.",
    "Powerplay over {over}: {bowler} takes the wicket of {batter}!",
    "Death over {over}: {bowler} takes the wicket of {batter}!",
    "Free hit: {bowler} to {batter}, wicket.",
    "Chase ball {over}.{delivery}: {batter} is out to {bowler}!",
  ],
  Wd: [
    "{bowler} to {batter} — Wide, one extra.",
    "{bowler} to {batter} — Wide ball.",
    "Over {over}.{delivery}: wide from {bowler} to {batter}.",
    "Powerplay over {over}: wide from {bowler} to {batter}, one extra.",
    "Death over {over}: wide from {bowler} to {batter}, one extra.",
    "Free hit after the previous ball; this delivery is a wide from {bowler} to {batter}.",
    "Chase ball {over}.{delivery}: wide from {bowler} to {batter}, one extra.",
  ],
  Nb: [
    "{bowler} to {batter} — No-ball, one extra, free hit to follow.",
    "{bowler} to {batter} — No-ball.",
    "Over {over}.{delivery}: no-ball from {bowler} to {batter}.",
    "Powerplay over {over}: no-ball from {bowler} to {batter}, free hit next.",
    "Death over {over}: no-ball from {bowler} to {batter}, free hit next.",
    "Free hit does not apply to this no-ball from {bowler} to {batter}.",
    "Chase ball {over}.{delivery}: no-ball from {bowler} to {batter}, free hit next.",
  ],
};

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
};

export type PlayerFact = {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out?: boolean;
};

export type HighlightBall = {
  innings: number;
  state: {
    runs: number;
    wickets: number;
    legal: number;
    overs?: string;
    runRate?: number;
    ended?: boolean;
    first: { runs: number; wickets: number; legal: number } | null;
    players: PlayerFact[];
  };
};

export type HighlightCandidate = {
  id: string;
  text: string;
  features: number[];
};

export function resultKey(result: string | number) {
  return String(result);
}

export function commentaryFeatures(b: CommentaryBall) {
  const key = resultKey(b.result);
  return [
    1,
    key === "0" ? 1 : 0,
    key === "1" ? 1 : 0,
    key === "2" ? 1 : 0,
    key === "4" ? 1 : 0,
    key === "6" ? 1 : 0,
    key === "W" ? 1 : 0,
    key === "Wd" ? 1 : 0,
    key === "Nb" ? 1 : 0,
    b.freeHit ? 1 : 0,
    b.over / 20,
    b.delivery / 6,
    b.legal ? 1 : 0,
    b.innings === 2 ? 1 : 0,
    b.over <= 6 ? 1 : 0,
    b.over >= 16 ? 1 : 0,
    b.over > 6 && b.over < 16 ? 1 : 0,
  ];
}

export function fillCommentary(template: string, b: CommentaryBall) {
  return template
    .replaceAll("{bowler}", b.bowler)
    .replaceAll("{batter}", b.batter)
    .replaceAll("{over}", String(b.over))
    .replaceAll("{delivery}", String(b.delivery));
}

export function preferredCommentaryIndex(b: CommentaryBall) {
  if (b.freeHit) return 5;
  if (b.over >= 16) return 4;
  if (b.innings === 2) return 6;
  if (b.over <= 6) return 3;
  if (b.delivery === 1) return 2;
  return b.legal ? 0 : 1;
}

function highlightFeatures(
  kind: string,
  value: number,
  innings: number,
  ended: boolean,
) {
  const kinds = [
    "score",
    "top",
    "second",
    "fours",
    "sixes",
    "wickets",
    "chase-win",
    "chase-loss",
    "fifty",
    "hundred",
    "rate",
    "all-out",
  ];
  return [
    1,
    ...kinds.map((name) => (name === kind ? 1 : 0)),
    Math.min(value, 200) / 100,
    innings === 2 ? 1 : 0,
    ended ? 1 : 0,
  ];
}

export function highlightCandidates(b: HighlightBall): HighlightCandidate[] {
  const s = b.state;
  const players = [...s.players].sort((a, c) => c.runs - a.runs || c.balls - a.balls);
  const top = players[0];
  const second = players[1];
  const fours = s.players.reduce((n, p) => n + p.fours, 0);
  const sixes = s.players.reduce((n, p) => n + p.sixes, 0);
  const overs = s.overs ?? Math.floor(s.legal / 6) + "." + (s.legal % 6);
  const items: HighlightCandidate[] = [
    {
      id: "score",
      text: "Final score " + s.runs + "/" + s.wickets + " in " + overs + " overs",
      features: highlightFeatures("score", s.runs, b.innings, !!s.ended),
    },
    {
      id: "top",
      text: top.runs
        ? top.name + " led with " + top.runs + " runs off " + top.balls + " balls"
        : "No batter scored in this innings",
      features: highlightFeatures("top", top.runs, b.innings, !!s.ended),
    },
    {
      id: "fours",
      text: fours + " fours in the innings",
      features: highlightFeatures("fours", fours, b.innings, !!s.ended),
    },
    {
      id: "sixes",
      text: sixes + " sixes in the innings",
      features: highlightFeatures("sixes", sixes, b.innings, !!s.ended),
    },
    {
      id: "wickets",
      text: s.wickets + " wickets fell",
      features: highlightFeatures("wickets", s.wickets, b.innings, !!s.ended),
    },
    {
      id: "rate",
      text: "Innings run rate " + (s.runRate ?? 0),
      features: highlightFeatures("rate", s.runRate ?? 0, b.innings, !!s.ended),
    },
  ];
  if (second?.runs)
    items.push({
      id: "second",
      text: second.name + " made " + second.runs + " runs off " + second.balls + " balls",
      features: highlightFeatures("second", second.runs, b.innings, !!s.ended),
    });
  if (s.wickets === 10)
    items.push({
      id: "all-out",
      text: "The batting side was bowled out for " + s.runs,
      features: highlightFeatures("all-out", s.runs, b.innings, !!s.ended),
    });
  if (s.first) {
    const target = s.first.runs + 1;
    if (s.runs >= target)
      items.push({
        id: "chase-win",
        text:
          "Chased " +
          target +
          " with " +
          Math.max(0, 120 - s.legal) +
          " balls remaining",
        features: highlightFeatures("chase-win", target, b.innings, !!s.ended),
      });
    else
      items.push({
        id: "chase-loss",
        text: "Finished " + s.runs + "/" + s.wickets + ", short of the target " + target,
        features: highlightFeatures("chase-loss", target, b.innings, !!s.ended),
      });
  }
  for (const player of s.players) {
    if (player.runs >= 100)
      items.push({
        id: "hundred-" + player.name,
        text: player.name + " scored a hundred, " + player.runs + " off " + player.balls,
        features: highlightFeatures("hundred", player.runs, b.innings, !!s.ended),
      });
    else if (player.runs >= 50)
      items.push({
        id: "fifty-" + player.name,
        text: player.name + " scored fifty, " + player.runs + " off " + player.balls,
        features: highlightFeatures("fifty", player.runs, b.innings, !!s.ended),
      });
  }
  return items;
}

export function preferredHighlightIds(b: HighlightBall) {
  const ranked = highlightCandidates(b)
    .map((item) => {
      const kind = item.id.split("-")[0];
      const value = item.features[13] * 100;
      let score = 0;
      if (item.id === "chase-win" || item.id === "chase-loss") score = 100;
      else if (kind === "hundred") score = 95;
      else if (item.id === "score") score = 88;
      else if (kind === "fifty") score = 80;
      else if (item.id === "all-out") score = 76;
      else if (item.id === "top") score = 70 + Math.min(value, 40) / 10;
      else if (item.id === "sixes") score = 40 + value;
      else if (item.id === "wickets") score = 36 + value;
      else if (item.id === "fours") score = 30 + value / 2;
      else if (item.id === "second") score = 28 + value / 5;
      else score = 10;
      return { id: item.id, score };
    })
    .sort((a, c) => c.score - a.score || a.id.localeCompare(c.id));
  return ranked.slice(0, 3).map((item) => item.id);
}

export function commentaryFactTokens(b: CommentaryBall) {
  return [b.bowler, b.batter, String(b.over), String(b.delivery)];
}
