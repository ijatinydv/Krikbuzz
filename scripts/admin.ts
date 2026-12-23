import { db } from "../server/store.ts";
const email = process.argv[2]?.trim().toLowerCase();
if (
  !email ||
  email === "viewer@krikbuzz.example" ||
  !db.prepare("UPDATE users SET role='admin' WHERE email=?").run(email).changes
)
  throw Error("Supply an existing account email");
console.log("Admin role granted");
