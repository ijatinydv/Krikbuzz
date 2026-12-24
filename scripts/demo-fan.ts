import { db } from "../server/store.ts";
import { randomBytes, scryptSync } from "node:crypto";
// Intentionally public, unprivileged demo identity. Never reuse this password.
const salt = randomBytes(16).toString("hex");
const stored =
  salt + ":" + scryptSync("StadiumDemo24!", salt, 64).toString("hex");
const email = "viewer@krikbuzz.example";
const result = db
  .prepare(
    "INSERT OR IGNORE INTO users(name,email,password,role) VALUES(?,?,?,'fan')",
  )
  .run("Demo Fan", email, stored);
console.log(
  result.changes
    ? "Created the optional demo fan."
    : "Existing account left unchanged.",
);
