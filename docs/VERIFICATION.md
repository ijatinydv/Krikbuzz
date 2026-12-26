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
npm run verify:ai
```

Results from this pass:

- `npm run check` passed
- `npm test` passed 16/16, including mocked OpenAI isolation, local commentary coverage, highlight ranking and held-out model thresholds
- `npm run build` passed
- `npm run check:history` found no secrets in git history
- `npm run train:local-ai` retrained both rankers. Commentary held-out accuracy 1.00 on 360 examples. Highlight held-out mean overlap 1.00 on 48 innings
- `npm run verify:ai` passed local commentary, OpenAI grounding, clean chat, non-denylisted abuse rejection, historical refusal and three recap facts

Local inference measurement on this machine: 5,000 commentary rankings in 31.61 ms, 2,000 highlight rankings in 44.55 ms, heap about 8.8 MB.

`node scripts/check-live.mjs http://127.0.0.1:3456` passed health, grounded OpenAI Ask, demo fan login, admin denial, abuse rejection and 4 of 4 settled deliveries with `commentarySource: "local-ml"`.

`npm run browser -- http://127.0.0.1:3456` with `CHECK_OPENAI=1` and `CHECK_DEMO_FAN=1` passed responsive widths, grounded Ask, demo fan login, Smart Catch-Up and offline reload. The live feed showed local commentary lines and the Ask answer was labeled GPT-6 Luna.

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

## Production persistence across redeploy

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

Delivery 12 was read from `GET /api/matches/demo/balls?since=11` without printing the full history.

## Production functional checks

Earlier `node scripts/check-live.mjs https://krikbuzz-ndxl.onrender.com` runs passed health, grounded Ask, demo fan login, admin denial and abuse rejection.

`npm run browser -- https://krikbuzz-ndxl.onrender.com` with `CHECK_OPENAI=1` and `CHECK_DEMO_FAN=1` passed responsive widths 1440 / 820 / 390 / 320, grounded Ask, demo fan login, Smart Catch-Up and offline reload.

`node scripts/bonus.mjs https://krikbuzz-ndxl.onrender.com` passed synthetic speech recognition to a real Ask submission, and injected Chrome push to service-worker notification display.

## Production 50-client benchmark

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

50 handshakes took 16411 ms. That setup time is separate from live-delivery latency. All 300 live events were ordered, and the conservative latency upper bound was 303 ms.

## Push, voice and Redis

- A desktop Chrome profile with notification permission granted subscribed to wicket alerts on the live URL. `POST /api/matches/demo/push` returned 200, and the bell switched to the enabled state.
- Headless or private windows can still fail Web Push. Physical-phone delivery was not observed in this pass.
- Voice Ask was tested with an injected transcript. Actual microphone capture still needs a person at the device.
- Redis Pub/Sub is implemented. A two-instance production deployment is not verified.

## Production observation before local ML

On 26 December 2026 the live host was healthy. Codex reported that commit `e4ad151` had been deployed, including a later manual redeploy. A snapshot sampled after that report still showed recent deliveries with OpenAI-style assisted commentary, for example seq 4407–4416. The last two balls in that sample, seq 4417–4418, still had factual fallback text. That pattern matches the previous batched OpenAI commentary path. Viewer-gated production savings were therefore not confirmed.

This local-ML change removes background OpenAI calls entirely. Production confirmation of `commentarySource: "local-ml"` needs a deploy of the new `main` commit.

## Remaining limits

- Render Free can sleep. The keep-alive requests do not guarantee uptime through 31 January 2027.
- Ask the match answers current-innings questions only.
- Local commentary is learned ranking over grounded templates, not free-form generation. That keeps every line inside ball facts and inside Render Free memory.
- Perfect held-out accuracy is expected here because the labels are a deterministic function of the same features the ranker sees. The runtime path still uses trained weights, not the labeling functions.
- Ask the Match and chat moderation still call OpenAI when a user asks or posts.
- After this change is pushed, Render must deploy it before the live host stops background OpenAI commentary.
