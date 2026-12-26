import { db, run } from "../server/store.ts";
const email = process.argv[2]?.trim().toLowerCase();
if (
  !email ||
  email === "viewer@krikbuzz.example" ||
  !(await run(db, "UPDATE users SET role='admin' WHERE email=?", email))
    .rowsAffected
)
  throw Error("Supply an existing account email");
console.log("Admin role granted");
