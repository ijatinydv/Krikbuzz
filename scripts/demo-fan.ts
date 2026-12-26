import { db, run } from "../server/store.ts";
import { randomBytes, scryptSync } from "node:crypto";
// Intentionally public, unprivileged demo identity. Never reuse this password.
const salt = randomBytes(16).toString("hex");
const stored =
  salt + ":" + scryptSync("StadiumDemo24!", salt, 64).toString("hex");
const email = "viewer@krikbuzz.example";
const result = await run(
  db,
  "INSERT OR IGNORE INTO users(name,email,password,role) VALUES(?,?,?,'fan')",
  "Demo Fan",
  email,
  stored,
);
console.log(
  result.rowsAffected
    ? "Created the optional demo fan."
    : "Existing account left unchanged.",
);
