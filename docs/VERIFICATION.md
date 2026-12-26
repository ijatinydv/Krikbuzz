# Verification

This file records checks that were actually run. It is not a guarantee of future results.

## Local automated tests

Commands:

```sh
npm run check
npm test
npm run build
npm run check:history
npm run verify:ai
```

On 26 December 2026, before the documentation update:

- `npm run check` passed
- `npm test` passed 8/8
- `npm run build` passed
- `npm run verify:ai` passed grounding, commentary, clean chat, non-denylisted abuse rejection, historical refusal and three recap facts

## Production persistence evidence

These values were recorded from the live Turso-backed service and must survive a later redeploy:

| Check | Value |
| --- | --- |
| Delivery 12 timestamp | `1798255686013` |
| Game 1, innings 1, over 3 runs | 8 |
| Demo fan leaderboard points | at least 10 |
| Storage snapshot | `turso` |

Query delivery 12 with `GET /api/matches/demo/balls?since=11` and read only the first returned ball. Do not load the full history into memory.

## Earlier production benchmark

A previous 50-client run against https://krikbuzz-ndxl.onrender.com reported:

```json
{
  "first": 18,
  "last": 23,
  "ordered": 300,
  "maxUpperMs": 381,
  "replayed": 6,
  "liveAfterReplay": true
}
```

That run waited for all 50 sockets to connect, calibrated clocks with WebSocket probes, then measured six live deliveries per client. Connection setup took 16.682 seconds and was excluded from live-delivery latency. These numbers will be replaced after the next production rerun.

## Push, voice and Redis

- Headless Chrome previously failed a real push subscription with a permission error. Private or automated windows often cannot use Web Push.
- A local Chrome profile with notification permission granted successfully created and removed a wicket-alert subscription after the VAPID key was passed as bytes.
- Physical-phone delivery has not been observed here.
- Voice Ask was tested with an injected transcript. Actual microphone capture still needs a person at the device.
- Redis Pub/Sub is implemented. A two-instance production deployment is not verified.
