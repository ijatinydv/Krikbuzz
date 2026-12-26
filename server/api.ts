import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import type { IncomingMessage } from "node:http";
import {
  db,
  balls,
  board,
  chats,
  last,
  atomic,
  one,
  run,
  persistentRemote,
} from "./store.ts";
import { ask, moderate, configured } from "./ai.ts";
import { buckets, next } from "./cricket.ts";
const hash = promisify(scrypt);
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
export function fail(status: number, message: string): never {
  throw Object.assign(Error(message), { status });
}
export function cursor(url: URL) {
  const n = Number(url.searchParams.get("since") || 0);
  if (!Number.isSafeInteger(n) || n < 0) fail(400, "Invalid cursor");
  return n;
}
const limits = new Map<string, number[]>();
function limit(key: string, n: number, ms: number) {
  const times = (limits.get(key) || []).filter((t) => Date.now() - t < ms);
  if (times.length >= n) fail(429, "Please slow down");
  limits.set(key, [...times, Date.now()]);
}
setInterval(() => {
  for (const [k, v] of limits)
    if (Date.now() - v.at(-1)! > 60000) limits.delete(k);
}, 60000).unref();
export async function api(
  req: IncomingMessage,
  url: URL,
  announce: (event: object) => void,
  simulate: () => Promise<unknown>,
) {
  const p = url.pathname;
  const match = "/api/matches/demo";
  if (req.method === "GET") {
    if (p === "/api/health") return { status: "ok" };
    if (p === "/api/matches")
      return [{ id: "demo", name: "India vs Australia", ...(await last()) }];
    if (p === match + "/balls")
      return {
        balls: await balls(db, "WHERE seq>? ORDER BY seq", cursor(url)),
      };
    if (p === match + "/leaderboard") return { leaderboard: await board() };
    if (p === match + "/chat") return { messages: await chats() };
    if (p === match + "/snapshot")
      return {
        balls: (await balls(db, "ORDER BY seq DESC LIMIT 150")).reverse(),
        messages: await chats(),
        leaderboard: await board(),
        ai: configured,
        storage: persistentRemote ? "turso" : "sqlite",
        key: process.env.VAPID_PUBLIC,
      };
    fail(404, "Not found");
  }
  if (req.method !== "POST") fail(405, "POST required");
  let raw = "";
  req.setEncoding("utf8");
  for await (const part of req) {
    raw += part;
    if (raw.length > 8192) fail(413, "Body too large");
  }
  const body = JSON.parse(raw || "{}");
  const field = (key: string, max = 300) => {
    const v = body?.[key];
    if (typeof v !== "string" || !v.trim() || v.length > max)
      fail(400, "Invalid " + key);
    return key === "password" ? v : v.trim();
  };
  const ip = req.socket.remoteAddress || "";
  if (p === "/api/auth/signup" || p === "/api/auth/login") {
    limit("auth" + ip, 80, 60000);
    const email = field("email", 254).toLowerCase(),
      password = field("password", 256);
    if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 8)
      fail(400, "Enter a valid email and at least 8 password characters");
    const signup = p.endsWith("signup");
    const row = await one(db, "SELECT * FROM users WHERE email=?", email);
    const [salt, saved] =
      signup || !row
        ? [randomBytes(16).toString("hex"), ""]
        : String(row.password).split(":");
    const key = (await hash(password, salt, 64)) as Buffer;
    if (signup) {
      if (
        !(
          await run(
            db,
            "INSERT OR IGNORE INTO users(name,email,password,role) VALUES(?,?,?,'fan')",
            field("name", 40),
            email,
            salt + ":" + key.toString("hex"),
          )
        ).rowsAffected
      )
        fail(409, "Email already registered");
    } else if (!row || !timingSafeEqual(key, Buffer.from(saved, "hex")))
      fail(401, "Invalid login");
    const user = await one(
      db,
      "SELECT id,email,name,role FROM users WHERE email=?",
      email,
    );
    const token = randomBytes(32).toString("hex");
    await run(
      db,
      "INSERT INTO sessions VALUES(?,?,?)",
      digest(token),
      user.id,
      Date.now() + 604800000,
    );
    return { token, user };
  }
  if (!p.startsWith(match + "/")) fail(404, "Unknown match");
  if (p === match + "/ask") {
    limit("ask" + ip, 40, 60000);
    return ask(field("question"), (await last())!);
  }
  const user = await one(
    db,
    "SELECT id,role FROM sessions JOIN users ON uid=id WHERE token=? AND expires>?",
    digest(req.headers.authorization?.match(/^Bearer (.+)$/)?.[1] || ""),
    Date.now(),
  );
  if (!user) fail(401, "Sign in to participate");
  const uid = user.id;
  if (p === match + "/simulate") {
    if (user.role !== "admin") fail(403, "Admin only");
    await simulate();
    return last();
  }
  if (p === match + "/predictions")
    return atomic(async (tx) => {
      const prev = (await last(tx))!,
        s = next(prev.state);
      const { innings, over, bucket, game } = body || {};
      if (
        !buckets.includes(bucket) ||
        !Number.isInteger(over) ||
        over < 1 ||
        over > 20
      )
        fail(400, "Invalid prediction");
      const opening =
        !prev.state.ended &&
        prev.over === 20 &&
        over === 1 &&
        innings === (s.innings === 1 ? 2 : 1) &&
        game === s.game + (s.innings === 2 ? 1 : 0);
      if (
        !opening &&
        ((game != null && game !== s.game) ||
          innings !== s.innings ||
          over <= (prev.state.ended ? 0 : prev.over))
      )
        fail(409, "Over locked");
      if (
        !(
          await run(
            tx,
            "INSERT OR IGNORE INTO picks VALUES(?,?,?,?,?,NULL)",
            uid,
            opening ? game : s.game,
            innings,
            over,
            bucket,
          )
        ).rowsAffected
      )
        fail(409, "Prediction already saved");
      return { innings, over, bucket };
    });
  if (p === match + "/chat") {
    const text = field("text");
    limit("chat-attempt" + uid, 10, 10000);
    if (!(await moderate(text))) fail(422, "Message blocked by moderation");
    limit("chat" + uid, 5, 10000);
    await atomic(async (tx) => {
      if (
        Number(
          (
            await one(
              tx,
              "SELECT count(*) n FROM chat WHERE uid=? AND at>?",
              uid,
              Date.now() - 10000,
            )
          )?.n,
        ) >= 5
      )
        fail(429, "Please slow down");
      await run(
        tx,
        "INSERT INTO chat(uid,text,at) VALUES(?,?,?)",
        uid,
        text,
        Date.now(),
      );
    });
    announce({ type: "chat", messages: await chats() });
    return { ok: true };
  }
  if (p === match + "/push") {
    const endpoint = new URL(field("endpoint", 2048));
    if (
      endpoint.protocol !== "https:" ||
      !/^((fcm\.googleapis\.com|web\.push\.apple\.com|updates\.push\.services\.mozilla\.com)|[\w.-]+\.notify\.windows\.com)$/.test(
        endpoint.hostname,
      ) ||
      endpoint.port ||
      !body.keys?.auth ||
      !body.keys?.p256dh
    )
      fail(400, "Unsupported subscription");
    await run(
      db,
      "INSERT OR REPLACE INTO pushes VALUES(?,?)",
      body.endpoint,
      raw,
    );
    return { ok: true };
  }
  fail(404, "Not found");
}
