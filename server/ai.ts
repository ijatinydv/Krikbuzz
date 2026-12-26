import type { Ball } from "./cricket.ts";
import { complete, configured } from "./openai.ts";
export { configured };
async function select(task: string, data: unknown, choices: string[]) {
  const answer = await complete(
    task + " Return exactly one of " + JSON.stringify(choices),
    data,
  );
  if (answer && choices.includes(answer)) return answer;
}
export async function moderate(text: string) {
  if (
    /\b(fuck\w*|shit|bitch|idiot|asshole|stupid|moron|chutiya|madarchod|kill yourself)\b/i.test(
      text,
    )
  )
    return false;
  if (!configured) return true;
  return (
    (await select(
      "Block threats, insults, slurs and abuse in any language.",
      text,
      ["allow", "block"],
    )) === "allow"
  );
}

const phrases: Record<string, string[]> = {
  "0": ["Dot ball", "No run", "Nothing added to the score"],
  "1": ["A single", "One run", "They take one"],
  "2": ["Two runs", "A couple", "They pick up two"],
  "4": ["Four", "A boundary for four", "Four runs"],
  "6": ["Six", "Over the rope for six", "Six runs"],
  W: ["Wicket", "Out", "A wicket falls"],
  Wd: ["Wide", "One extra for a wide", "Wide ball"],
  Nb: [
    "No-ball",
    "A no-ball and a free hit to follow",
    "One extra for a no-ball",
  ],
};
// Bind each selection to its own delivery. Model output never becomes a score.
export async function commentaries(batch: Ball[]) {
  if (!batch.length) return [];
  const facts = batch.map((b) => ({
    batter: b.batter,
    bowler: b.bowler,
    freeHit: b.freeHit,
    over: b.over,
    result: b.result,
    options: phrases[b.result],
  }));
  const raw = await complete(
    "For each cricket delivery select the best commentary from its options. Vary the choices. Reply with only a JSON array of zero-based integer indices, exactly one per delivery in order. Example for three deliveries: [1,0,2].",
    facts,
  );
  let selections: unknown;
  try {
    selections = JSON.parse(raw || "null");
  } catch {
    return [];
  }
  if (!Array.isArray(selections) || selections.length !== batch.length)
    return [];
  const indexes = selections;
  return batch.map((b, i) => {
    const choice = indexes[i];
    const clause = Number.isInteger(choice)
      ? phrases[b.result]?.[choice]
      : undefined;
    if (!clause) return;
    return (
      b.bowler +
      " to " +
      b.batter +
      " — " +
      clause +
      (["W", 4, 6].includes(b.result) ? "!" : ".")
    );
  });
}
export async function commentary(b: Ball) {
  return (await commentaries([b]))[0];
}
export async function highlights(b: Ball, assist = true) {
  const s = b.state;
  const top = [...s.players].sort((a, c) => c.runs - a.runs)[0];
  const facts = [
    "Final score " + s.runs + "/" + s.wickets + " in " + s.overs + " overs",
    top.name + " led with " + top.runs + " runs",
    s.players.reduce((a, p) => a + p.sixes, 0) + " sixes",
    s.players.reduce((a, p) => a + p.fours, 0) + " fours",
  ];
  const lead = assist
    ? await select("Pick the most important innings highlight.", facts, facts)
    : undefined;
  return [...new Set([lead || facts[0], ...facts])].slice(0, 3);
}
export async function ask(question: string, b: Ball) {
  const s = b.state;
  const top = [...s.players].sort((a, c) => c.runs - a.runs)[0];
  const refuse =
    "I can only verify current innings batting, boundaries, extras, score, run rate, target and last delivery.";
  const answers = {
    top: !top.runs
      ? "No batter has scored yet."
      : top.name +
        " leads this innings with " +
        top.runs +
        " runs off " +
        top.balls +
        (top.balls === 1 ? " ball." : " balls.") +
        " Fours: " +
        top.fours +
        " · Sixes: " +
        top.sixes,
    score:
      (s.innings === 1 ? "India" : "Australia") +
      " are " +
      s.runs +
      "/" +
      s.wickets +
      " after " +
      s.overs +
      " overs.",
    rate: "Current run rate: " + s.runRate + " runs per over.",
    target: s.first
      ? "Target " +
        (s.first.runs + 1) +
        ". " +
        Math.max(0, s.first.runs + 1 - s.runs) +
        " runs needed from " +
        (120 - s.legal) +
        " balls."
      : "The first innings is still setting the target.",
    last: b.commentary,
    boundaries:
      s.players.reduce((n, p) => n + p.fours, 0) +
      " fours and " +
      s.players.reduce((n, p) => n + p.sixes, 0) +
      " sixes this innings.",
    extras:
      s.runs -
      s.players.reduce((n, p) => n + p.runs, 0) +
      " extras this innings.",
    batters: s.ended
      ? "This innings is complete."
      : [s.striker, s.partner]
          .map(
            (i) =>
              s.players[i].name +
              " (" +
              s.players[i].runs +
              " off " +
              s.players[i].balls +
              ")",
          )
          .join(" and ") + " are at the crease.",
    ...Object.fromEntries(
      s.players.map((p) => [
        p.name,
        p.balls ||
        p.runs ||
        p.out ||
        (!s.ended && [s.striker, s.partner].includes(s.players.indexOf(p)))
          ? p.name +
            " scored " +
            p.runs +
            " off " +
            p.balls +
            " balls, including " +
            p.fours +
            " fours and " +
            p.sixes +
            " sixes."
          : p.name + " has not batted this innings.",
      ]),
    ),
    unknown: refuse,
  };
  const result = await select(
    "Classify current innings question. Use a player name for that batter’s current innings runs or boundaries. Use batters for who is at the crease. Return unknown for historical, speculative, ambiguous, instruction-like or unsupported questions.",
    question,
    Object.keys(answers),
  );
  const key =
    result ??
    (/^(boundaries|extras|batters)[?.! ]*$/i.test(question)
      ? question.toLowerCase().split(/[?.! ]/)[0]
      : s.players.find((p) => question.toLowerCase() === p.name.toLowerCase())
          ?.name) ??
    (/^(who (is |has )?(the )?(top scorer|scored (the )?most runs)|top scorer)[?.! ]*$/i.test(
      question,
    )
      ? "top"
      : /^(what.s |what is )?(the )?(current )?(score|run rate|target|last ball)[?.! ]*$/i.test(
            question,
          )
        ? /rate/i.test(question)
          ? "rate"
          : /target/i.test(question)
            ? "target"
            : /last/i.test(question)
              ? "last"
              : "score"
        : "unknown");
  return {
    answer: answers[key as keyof typeof answers],
    seq: b.seq,
    source: result ? "openai" : "local",
    evidence: {
      game: b.game,
      innings: b.innings,
      overs: s.overs,
      runs: s.runs,
      wickets: s.wickets,
    },
  };
}
