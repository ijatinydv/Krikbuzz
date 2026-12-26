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
- `npm test` passed 24/24, including delivery notation, free-hit carry, milestone/chase/all-out/tie commentary, semantic highlight diversity, inference fallback, mocked OpenAI isolation and restart replay
- `npm run build` passed
- `npm run check:history` found no secrets in git history before the new commits
- `npm run train:local-ai` retrained both v2 rankers. Commentary held-out editorial agreement 0.631 on 2,837 deliveries from unseen matches. Highlight held-out mean overlap 0.958 and semantic diversity 1.00 on 24 innings
- `npm run eval:local-ai` simulated 100 complete matches and 25,084 deliveries. Commentary coverage 100%. Local ML share 100%. Factual errors detected 0. Notation errors 0. Consecutive identical template rate 0.38%. Semantic highlight duplicates 0. Median / p95 inference latency 0.032 ms / 0.076 ms. Heap about 12.2 MB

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

## Local UI

`npm run browser -- http://127.0.0.1:3460` passed responsive widths 1440 / 820 / 390 / 320, local Ask fallback, Smart Catch-Up and offline reload.

A separate browser pass confirmed live commentary wrapping at 320, 390, 820 and 1440, scoreboard notation such as `0.1` and `3.6`, and the scorecard table. An innings recap was not visible in that browser pass because the local innings had not yet ended. Recap content was checked in unit tests and simulated innings.

## Production status

This pass pushed source to `main`. Production deployment of the new commentary and highlight rankers was not verified. The previous production notes below remain historical.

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

That benchmark was not re-run in this pass.

## Remaining limits

- Render Free can sleep. The keep-alive requests do not guarantee uptime through 31 January 2027.
- Ask the match answers current-innings questions only.
- Local commentary is learned ranking over grounded templates, not free-form generation.
- Held-out commentary agreement is about 0.63 because several eligible lines can fit the same ball. That figure is not a human quality score.
- Ask the Match and chat moderation still call OpenAI when a user asks or posts.
- After this change is pushed, Render must deploy it before the live host serves the v2 commentary.
