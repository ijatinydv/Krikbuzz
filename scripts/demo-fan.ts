import { db } from "../server/store.ts";
import { randomBytes, scryptSync } from "node:crypto";
// Intentionally public, unprivileged demo identity. Never reuse this password.
const salt = randomBytes(16).toString("hex");
const stored =
  salt + ":" + scryptSync("StadiumDemo24!", salt, 64).toString("hex");
const email = "viewer@krikbuzz.example";
const existing = db.prepare("SELECT role FROM users WHERE email=?").get(email);
if (existing)
  throw Error(
    "Demo email already exists. Refusing to alter an existing account.",
  );
db.prepare(
  "INSERT INTO users(name,email,password,role) VALUES(?,?,?,'fan')",
).run("Demo Fan", email, stored);
console.log("Created the optional demo fan.");
