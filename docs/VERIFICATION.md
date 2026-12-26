# Verification

This file records checks that were actually run. It is not a guarantee of future results.

Date: 26 December 2026. Live URL: https://krikbuzz-ndxl.onrender.com

## Local automated tests

```sh
npm run check
npm test
npm run build
npm run check:history
npm run verify:ai
```

Results from this pass:

- `npm run check` passed
- `npm test` passed 12/12, including viewer-gated background AI with a mocked OpenAI server
- `npm run build` passed
- `npm run check:history` found no secrets in git history
- `npm run verify:ai` passed grounding, commentary, clean chat, non-denylisted abuse rejection, historical refusal and three recap facts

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

`node scripts/check-live.mjs https://krikbuzz-ndxl.onrender.com` passed:

- health `{ "status": "ok" }`
- grounded top-scorer answer and historical refusal from OpenAI
- demo fan login
- fan denied admin simulate
- denylisted abuse rejected
- 4 of 4 settled deliveries had AI commentary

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

## Remaining limits

- Render Free can sleep. The keep-alive requests do not guarantee uptime through 31 January 2027.
- Ask the match answers current-innings questions only.
- Background commentary and model-assisted recaps run only while a live WebSocket viewer is connected. Idle simulation keeps factual commentary and does not enqueue those deliveries for later paid processing.
- Ask the Match and chat moderation still call OpenAI when a user asks or posts.
