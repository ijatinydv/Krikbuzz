import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { deliver, bucket, points, type Ball } from "./cricket.ts";
const file = process.env.DB_FILE || "data/live.sqlite";
if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
export const db = new DatabaseSync(file);
db.exec(`
PRAGMA busy_timeout=5000;
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT,email TEXT UNIQUE,password TEXT,role TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,uid INTEGER,expires INTEGER);
CREATE TABLE IF NOT EXISTS balls(seq INTEGER PRIMARY KEY,game INTEGER,innings INTEGER,over INTEGER,at INTEGER,payload TEXT);
CREATE INDEX IF NOT EXISTS by_over ON balls(game,innings,over);
CREATE TABLE IF NOT EXISTS picks(uid INTEGER,game INTEGER,innings INTEGER,over INTEGER,bucket TEXT,points INTEGER,PRIMARY KEY(uid,game,innings,over));
CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY,uid INTEGER,text TEXT,at INTEGER);
CREATE TABLE IF NOT EXISTS pushes(endpoint TEXT PRIMARY KEY,subscription TEXT);
`);
export function atomic<T>(fn: () => T) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const value = fn();
    db.exec("COMMIT");
    return value;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export function balls(where: string, ...args: number[]): Ball[] {
  return db
    .prepare("SELECT seq,payload FROM balls " + where)
    .all(...args)
    .map((r) => ({ ...JSON.parse(String(r.payload)), seq: r.seq }));
}
export const last = () =>
  balls("ORDER BY seq DESC LIMIT 1")[0] as Ball | undefined;
export const since = (seq: number) =>
  balls("WHERE seq>? ORDER BY seq LIMIT 128", seq);
export const board = () =>
  db
    .prepare(
      "SELECT uid,name,sum(points) points FROM picks JOIN users ON users.id=uid WHERE points IS NOT NULL GROUP BY uid ORDER BY points DESC,uid LIMIT 50",
    )
    .all();
export const chats = () =>
  db
    .prepare(
      "SELECT chat.id,name,text,at FROM chat JOIN users ON users.id=uid ORDER BY chat.id DESC LIMIT 50",
    )
    .all()
    .reverse();
export function tick(force = false) {
  return atomic(() => {
    const prev = last();
    if (!force && prev && Date.now() - prev.at < 2300) return;
    const b = deliver(prev?.state);
    const { game, innings, over, result, batter, bowler } = b;
    const commentary =
      bowler +
      " to " +
      batter +
      " — " +
      ({
        W: "Out!",
        Wd: "Wide",
        Nb: "No ball",
        0: "Dot ball",
        4: "Four!",
        6: "Six!",
      }[result] || result + " run" + (result === 1 ? "" : "s"));
    const at = Date.now();
    const payload = { ...b, at, commentary };
    const seq = Number(
      db
        .prepare(
          "INSERT INTO balls(game,innings,over,at,payload) VALUES(?,?,?,?,?)",
        )
        .run(game, innings, over, at, JSON.stringify(payload)).lastInsertRowid,
    );
    if (b.state.ended || (b.legal && b.state.legal % 6 === 0)) {
      const total = balls(
        "WHERE game=? AND innings=? AND over=?",
        game,
        innings,
        over,
      ).reduce((n, x) => n + x.runs, 0);
      for (const choice of ["0-5", "6-10", "11+"])
        db.prepare(
          "UPDATE picks SET points=? WHERE game=? AND innings=? AND over=? AND bucket=?",
        ).run(points(choice, bucket(total)), game, innings, over, choice);
      if (b.state.ended)
        db.prepare(
          "DELETE FROM picks WHERE game=? AND innings=? AND points IS NULL",
        ).run(game, innings);
    }
    return { ...payload, seq } as Ball;
  });
}
