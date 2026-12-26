# Verification

This file records checks that were actually run. It is not a guarantee of future results.

Date: 26 December 2026. Live URL: https://krikbuzz-ndxl.onrender.com

## Local automated tests

```sh
npm run check
npm test
npm run build
npm run check:history
npm run train:local-ai
npm run eval:local-ai
```

Results from this pass:

- `npm run check` passed
- `npm test` passed 33/33, including partnership tracking beyond 12 deliveries, extras and boundary milestones, restart persistence, streak eligibility, free-hit carry, winning extras, tied and zero-run recaps, failed-chase margins, inference fallback, mocked OpenAI isolation and restart replay
- `npm run build` passed
- `npm run check:history` found no secrets in git history before the new commits
- `npm run train:local-ai` retrained both v2 rankers. Commentary held-out editorial agreement 0.626 on 2,837 deliveries. Highlight held-out mean overlap 0.958 and semantic diversity 1.00 on 24 innings
- `npm run eval:local-ai` simulated 100 complete matches and 25,234 deliveries with a seeded RNG. Commentary coverage 100%. Local ML share 100%. Factual errors 0. Partnership milestone errors 0 / 222. Incorrect streak statements 0. Notation errors 0. Consecutive identical template rate 0.36%. Semantic highlight duplicates 0. Median / p95 / max inference latency 0.049 ms / 0.107 ms / 6.97 ms. Heap about 14.0 MB

`npm run verify:ai` was not run in this pass, to avoid unnecessary paid OpenAI requests.

## Mocked OpenAI isolation

`test/idle-ai.test.ts` starts `--api-only` with a mock completions endpoint and asserts actual request counts:

- zero OpenAI calls with no viewers, including `GET /api/health`
- every idle delivery has `commentarySource: "local-ml"`
- zero automatic OpenAI calls with 50 connected sockets
- hidden-tab style sockets that stay open do not create OpenAI calls
- two completed innings each store three `local-ml` highlights and still make zero OpenAI calls
- restart and reconnect make zero OpenAI calls
- explicit Ask the Match calls the mock OpenAI endpoint
- chat moderation calls the mock OpenAI endpoint

`assisted=true` is not used as proof of paid OpenAI usage.

A one-viewer case was not isolated as its own assertion. The 50-socket case covers concurrent spectators.

## Local realtime benchmark

Two `npm run load -- http://127.0.0.1:3470` runs against a local production-mode `--api-only` server:

| Run | Handshakes | Ordered samples | maxUpperMs | Replay | Live after replay |
| --- | --- | --- | --- | --- | --- |
| 1 | 39 ms | 300 | 10 | 6 | true |
| 2 | 29 ms | 300 | 11 | 6 | true |

Handshake duration is reported separately from live delivery latency. The benchmark definition was not changed.

## Local UI

`npm run browser -- http://127.0.0.1:3460` passed responsive widths 1440 / 820 / 390 / 320, local Ask fallback, Smart Catch-Up and offline reload in the previous pass. This pass did not redesign the UI.

## Production status

GitHub `main` is `c60c8b8a14495a14f8eca35ddd38818bb1267027`. The Render dashboard was not accessible from this environment. Production evidence after the push:

| Check | Result |
| --- | --- |
| `GET /api/health` | `{ "status": "ok" }` |
| Snapshot storage | `turso` |
| Latest delivery model | `krikbuzz-commentary-ranker-v2`, `commentarySource: "local-ml"` |
| Persisted partnership state | Present, for example seq 8079 partnership `{ runs: 4, balls: 5, batters: ["R Sharma","S Yadav"] }` |
| New innings recap | seq 8063: `India win by 51 runs` / `Australia finish on 121/10 after 11.5 overs` / `D Warner leads the scoring with 26 off 14` |

An older recap at seq 7985 still uses the previous wording. That payload was stored before the new process started and was not rewritten.

## Production 50-client benchmark

Two `npm run load -- https://krikbuzz-ndxl.onrender.com` runs after the new partnership fields appeared on the live feed:

| Run | Handshakes | First-last seq | Ordered samples | maxUpperMs | Replay | Live after replay |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 16349 ms | 8053-8058 | 300 | 317 | 6 | true |
| 2 | 17475 ms | 8070-8075 | 300 | 487 | 6 | true |

Handshake duration is reported separately from live delivery latency. Both runs stayed under 1,000 ms.

## Earlier production persistence across redeploy

Commit `a7ddf2c` was pushed to `main` and Render redeployed. After that deploy:

| Check | Result |
| --- | --- |
| Snapshot storage | `turso` |
| Snapshot AI | `true` |
| Delivery 12 timestamp | `1798255686013` |
| Game 1, innings 1, over 3 | 6 deliveries, 8 runs |
| Demo fan leaderboard | uid 1, 10 points |
| Sequence after deploy | continued from 402 to 404, then kept increasing |
| Match identity | Simulation continued as game 2 |

## Earlier production functional checks

Earlier `node scripts/check-live.mjs https://krikbuzz-ndxl.onrender.com` runs passed health, grounded Ask, demo fan login, admin denial and abuse rejection.

`npm run browser -- https://krikbuzz-ndxl.onrender.com` with `CHECK_OPENAI=1` and `CHECK_DEMO_FAN=1` passed responsive widths 1440 / 820 / 390 / 320, grounded Ask, demo fan login, Smart Catch-Up and offline reload.

`node scripts/bonus.mjs https://krikbuzz-ndxl.onrender.com` passed synthetic speech recognition to a real Ask submission, and injected Chrome push to service-worker notification display.

## Earlier production 50-client benchmark

`npm run load -- https://krikbuzz-ndxl.onrender.com`:

```json
{
  "first": 439,
  "last": 444,
  "ordered": 300,
  "maxUpperMs": 303,
  "replayed": 6,
  "liveAfterReplay": true
}
```

That earlier 303 ms result predates the current hot-path changes.

## Remaining limits

- Render Free can sleep. The keep-alive requests do not guarantee uptime through 31 January 2027.
- Ask the match answers current-innings questions only.
- Local commentary is learned ranking over grounded templates, not free-form generation.
- Held-out commentary agreement is about 0.63 because several eligible lines can fit the same ball. That figure is not a human quality score.
- Ask the Match and chat moderation still call OpenAI when a user asks or posts.
- Render dashboard deploy records were not available here. Live partnership fields and the new recap wording are the production evidence used in this pass.
- A two-instance Redis deployment was not re-verified.
