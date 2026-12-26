import {
  createClient,
  type Client,
  type Transaction,
  type InValue,
} from "@libsql/client";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import {
  deliver,
  bucket,
  points,
  needsHydration,
  rebuildAggregates,
  type Ball,
} from "./cricket.ts";
import {
  commentaryDecision,
  commentaryProvenance,
  highlightDecision,
  highlightProvenance,
} from "./local-ai.ts";

function setting(value?: string) {
  return value
    ?.trim()
    .replace(/^(['"])(.*)\1$/, "$2")
    .trim();
}
const remote = setting(process.env.TURSO_DATABASE_URL);
const token = setting(process.env.TURSO_AUTH_TOKEN)
  ?.replace(/^Bearer\s+/i, "")
  .trim();
if (Boolean(remote) !== Boolean(token))
  throw Error("Both Turso settings are required");
if (remote && !/^(libsql|https):\/\/[a-z0-9.-]+\.turso\.io\/?$/i.test(remote))
  throw Error("Use the database URL from Turso");
const file = process.env.DB_FILE || "data/live.sqlite";
if (!remote && file !== ":memory:")
  mkdirSync(dirname(file), { recursive: true });
export const persistentRemote = !!remote;
export const db = createClient({
  url:
    remote ||
    "file:" +
      encodeURI(file).replaceAll("#", "%23").replaceAll("?", "%3F") +
      (file === ":memory:" ? "?cache=shared" : ""),
  authToken: token,
});
type Connection = Client | Transaction;
export async function rows(c: Connection, sql: string, ...args: InValue[]) {
  return (await c.execute({ sql, args })).rows;
}
export async function one(c: Connection, sql: string, ...args: InValue[]) {
  return (await rows(c, sql, ...args))[0];
}
export async function run(c: Connection, sql: string, ...args: InValue[]) {
  return c.execute({ sql, args });
}
if (!remote)
  await db.executeMultiple(
    "PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;",
  );
await db.executeMultiple(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT,email TEXT UNIQUE,password TEXT,role TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,uid INTEGER,expires INTEGER);
CREATE TABLE IF NOT EXISTS balls(seq INTEGER PRIMARY KEY,game INTEGER,innings INTEGER,over INTEGER,at INTEGER,payload TEXT);
CREATE INDEX IF NOT EXISTS by_over ON balls(game,innings,over);
CREATE TABLE IF NOT EXISTS picks(uid INTEGER,game INTEGER,innings INTEGER,over INTEGER,bucket TEXT,points INTEGER,PRIMARY KEY(uid,game,innings,over));
CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY,uid INTEGER,text TEXT,at INTEGER);
CREATE TABLE IF NOT EXISTS pushes(endpoint TEXT PRIMARY KEY,subscription TEXT);
`);

// Serialize local writers before taking a database write lock, including after an error.
let writer: Promise<unknown> = Promise.resolve();
export function atomic<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
  const task = writer.then(async () => {
    const tx = await db.transaction("write");
    try {
      const result = await fn(tx);
      await tx.commit();
      return result;
    } finally {
      tx.close();
    }
  });
  writer = task.catch(() => {});
  return task;
}
export const pack = (ball: object) => deflateRawSync(JSON.stringify(ball));
export async function* history(from: number) {
  const stop = (await last())?.seq ?? 0;
  yield '{"balls":[';
  let cursor = from;
  while (cursor < stop) {
    const batch = await since(cursor, Math.min(stop - cursor, 256));
    if (!batch.length) throw Error("Missing history");
    yield (cursor === from ? "" : ",") + JSON.stringify(batch).slice(1, -1);
    cursor = batch.at(-1)!.seq;
  }
  yield "]}";
}
export async function balls(
  c: Connection,
  where: string,
  ...args: number[]
): Promise<Ball[]> {
  return (await rows(c, "SELECT seq,payload FROM balls " + where, ...args)).map(
    (r) => {
      const payload =
        typeof r.payload === "string"
          ? r.payload
          : inflateRawSync(Buffer.from(r.payload as ArrayBuffer)).toString();
      return { ...JSON.parse(payload), seq: Number(r.seq) };
    },
  );
}
export const last = async (c: Connection = db) =>
  (await balls(c, "ORDER BY seq DESC LIMIT 1"))[0] as Ball | undefined;
export const since = (seq: number, limit = 128) =>
  balls(db, "WHERE seq>? ORDER BY seq LIMIT ?", seq, limit);
export const board = () =>
  rows(
    db,
    "SELECT uid,name,sum(points) points FROM picks JOIN users ON users.id=uid WHERE points IS NOT NULL GROUP BY uid ORDER BY points DESC,uid LIMIT 50",
  );
export const chats = async () =>
  (
    await rows(
      db,
      "SELECT chat.id,name,text,at FROM chat JOIN users ON users.id=uid ORDER BY chat.id DESC LIMIT 50",
    )
  ).reverse();
export const saveBall = (b: Ball) =>
  run(db, "UPDATE balls SET payload=? WHERE seq=?", pack(b), b.seq);
let recentDeliveries: Ball[] = [];
let cachedSeq = 0;

async function inningsHistory(tx: Transaction, game: number, innings: number) {
  return balls(tx, "WHERE game=? AND innings=? ORDER BY seq", game, innings);
}

async function hydrateState(tx: Transaction, prev?: Ball) {
  if (!prev || !needsHydration(prev.state)) return prev;
  const history = await inningsHistory(tx, prev.game, prev.innings);
  return { ...prev, state: rebuildAggregates(prev.state, history) };
}

async function recentFor(tx: Transaction, prev?: Ball) {
  if (!prev) {
    recentDeliveries = [];
    cachedSeq = 0;
    return recentDeliveries;
  }
  if (cachedSeq === prev.seq && recentDeliveries.at(-1)?.seq === prev.seq)
    return recentDeliveries.filter(
      (item) => item.game === prev.game && item.innings === prev.innings,
    );
  recentDeliveries = (
    await balls(
      tx,
      "WHERE game=? AND innings=? ORDER BY seq DESC LIMIT 12",
      prev.game,
      prev.innings,
    )
  ).reverse();
  cachedSeq = prev.seq;
  return recentDeliveries;
}

export function tick(force = false) {
  return atomic(async (tx) => {
    const stored = await last(tx);
    const minGap = process.env.NODE_ENV === "test" ? 15 : 2300;
    if (!force && stored && Date.now() - stored.at < minGap) return;
    const prev = await hydrateState(tx, stored);
    const b = deliver(prev?.state);
    const { game, innings, over } = b;
    const recent = await recentFor(tx, prev);
    const decision = commentaryDecision(
      { ...b, seq: (prev?.seq ?? 0) + 1 },
      recent,
    );
    const at = Date.now();
    const summary = b.state.ended ? highlightDecision(b) : undefined;
    const payload = {
      ...b,
      at,
      commentary: decision.text,
      commentaryTemplate: decision.template,
      ...commentaryProvenance(decision.source),
      ...(summary
        ? {
            summary: summary.lines,
            ...highlightProvenance(summary.source),
          }
        : {}),
    };

    const seq = (prev?.seq ?? 0) + 1;
    await run(
      tx,
      "INSERT INTO balls(seq,game,innings,over,at,payload) VALUES(?,?,?,?,?,?)",
      seq,
      game,
      innings,
      over,
      at,
      pack(payload),
    );
    if (b.state.ended || (b.legal && b.state.legal % 6 === 0)) {
      const actual = bucket(b.state.overRuns ?? 0);
      await run(
        tx,
        "UPDATE picks SET points=CASE bucket WHEN '0-5' THEN ? WHEN '6-10' THEN ? ELSE ? END WHERE game=? AND innings=? AND over=?",
        points("0-5", actual),
        points("6-10", actual),
        points("11+", actual),
        game,
        innings,
        over,
      );
      if (b.state.ended)
        await run(
          tx,
          "DELETE FROM picks WHERE game=? AND innings=? AND points IS NULL",
          game,
          innings,
        );
    }
    const saved = { ...payload, seq } as Ball;
    recentDeliveries = [...recent, saved]
      .filter((item) => item.game === game && item.innings === innings)
      .slice(-12);
    cachedSeq = seq;
    return saved;
  });
}
