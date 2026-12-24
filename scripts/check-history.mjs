import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
const env = existsSync(".env") ? parseEnv(readFileSync(".env", "utf8")) : {};
const local = Object.entries(env)
  .filter(
    ([k, v]) =>
      /PRIVATE|TOKEN|SECRET|PASSWORD|API_KEY|REDIS_URL/.test(k) &&
      v.length > 10,
  )
  .map(([, v]) => v);
const suspect =
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\b(?:gh[pousr]_|github_pat_|sk-)[\w-]{20,}|(?:OPENAI_API_KEY|NOVITA_API_KEY|VAPID_PRIVATE|LLM_KEY)\s*=\s*["']?[\w-]{16,}/;
const seen = new Set();
const commits = git("rev-list", "--all").trim().split("\n");
for (const commit of commits) {
  const inspect = (name, data) => {
    if (suspect.test(data) || local.some((value) => data.includes(value))) {
      console.error("Review", commit.slice(0, 8), name);
      process.exitCode = 1;
    }
  };
  inspect("message", git("show", "-s", "--format=%B", commit));
  for (const item of git("ls-tree", "-r", "-z", commit)
    .split("\0")
    .filter(Boolean)) {
    const [meta, name] = item.split("\t");
    const sha = meta.split(" ")[2];
    if (/(^|\/)(\.env($|\.(?!example$))|.*\.sqlite$)/.test(name)) {
      console.error("Unexpected private file", name);
      process.exitCode = 1;
    }
    if (seen.has(sha)) continue;
    seen.add(sha);
    inspect(name, git("cat-file", "blob", sha));
  }
}
console.log(
  "Checked",
  commits.length,
  "commits and",
  seen.size,
  "unique objects. Findings:",
  process.exitCode ? "review required" : "none detected",
);
