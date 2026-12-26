const ORDINALS = [
  "",
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
  "tenth",
  "eleventh",
  "twelfth",
  "thirteenth",
  "fourteenth",
  "fifteenth",
  "sixteenth",
  "seventeenth",
  "eighteenth",
  "nineteenth",
  "twentieth",
];

/** Engine overs are 1-based. Cricket notation uses completed overs: 0.1, 1.1, 19.6. */
export function deliveryNotation(over: number, delivery: number) {
  return over - 1 + "." + delivery;
}

/** Spoken over name, distinct from delivery notation. Over 1 is "the first over". */
export function ordinalOver(over: number) {
  const name = ORDINALS[over];
  return name ? "the " + name + " over" : "over " + over;
}

export function completedOvers(legal: number) {
  return Math.floor(legal / 6) + "." + (legal % 6);
}

export function battingTeam(innings: number) {
  return innings === 1 ? "India" : "Australia";
}

export function bowlingTeam(innings: number) {
  return innings === 1 ? "Australia" : "India";
}

export function scoreText(runs: number, wickets: number) {
  return runs + "/" + wickets;
}
