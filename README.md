# Krikbuzz Live

Miss the network. Never miss the match.

A live cricket match centre for unreliable networks. A simulated India vs Australia T20 runs continuously. If a fan drops offline, reconnecting replays every missed ball in order, reports the missed runs and wickets, and restores the latest score.

- Live: https://krikbuzz-ndxl.onrender.com
- Health: https://krikbuzz-ndxl.onrender.com/api/health
- Source: https://github.com/ijatinydv/Krikbuzz

All scores are simulated. The public match id is `demo`. No external cricket API is used.

## Try it

1. Open the live link. The first load can take about a minute if the free Render instance is waking up.
2. Watch as a guest, or sign in to predict, chat and enable wicket alerts.
3. Turn the network off, wait for a few balls, then reconnect. Missed deliveries appear in order.

| Role | Email | Password |
| --- | --- | --- |
| Fan | `viewer@krikbuzz.example` | `StadiumDemo24!` |

This public fan has no admin rights. You can also create your own account. No public admin login is shared.

## Architecture

![Krikbuzz Live architecture](docs/architecture.png)

One Node process serves the Next.js UI, HTTP API, WebSocket hub and ball simulator. Production stores users, sequenced balls, predictions and chat in Turso through libSQL. Local development falls back to a SQLite file when Turso is not configured. Delivery snapshots are compressed. Local trained rankers write commentary and innings highlights. GPT-6 Luna is used only when a person asks a question or posts chat. Redis is optional for a second instance.

Details: [ARCHITECTURE.md](ARCHITECTURE.md)

Verification notes: [docs/VERIFICATION.md](docs/VERIFICATION.md)

### How a reconnecting fan gets missed balls

Every delivery is stored with an increasing integer `seq`. The client connects to `/ws?matchId=demo&since=<seq>`. The server sends every stored ball after that cursor, in order, then continues with live balls. The browser ignores duplicates and reconnects if a gap appears.

### How Ask the match avoids invented stats

The model only classifies the question into a known intent. The server computes the answer from the stored scorecard and returns the delivery `seq` as evidence. Historical or unsupported questions are refused.

### What breaks first at 100,000 fans

Outbound bandwidth and per-socket buffering. Each ball is a JSON frame sent to every connected fan. The next step is compact score deltas, match-partitioned WebSocket gateways, and a shared database sized for many writers.

## Required API

| Method | Path | Result |
| --- | --- | --- |
| GET | `/api/health` | `{ "status": "ok" }` |
| POST | `/api/auth/signup` | `{ email, password, name }` → token and user |
| POST | `/api/auth/login` | `{ email, password }` → token and user |
| GET | `/api/matches` | Includes `demo` |
| GET | `/api/matches/:id/balls?since=<seq>` | Balls after `seq` |
| WS | `/ws?matchId=<id>&since=<seq>` | `{ "type": "ball", "seq": ... }` |
| POST | `/api/matches/:id/predictions` | `{ innings, over, bucket }` with `0-5`, `6-10` or `11+` |
| GET | `/api/matches/:id/leaderboard` | Points table |
| POST | `/api/matches/:id/chat` | `{ text }`. Abuse `422`, rate limit `429` |
| POST | `/api/matches/:id/ask` | `{ question }` → `{ "answer": "..." }` |
| POST | `/api/matches/:id/simulate` | Admin only |

Fan writes use `Authorization: Bearer <token>`. Signup always creates a `fan`. Roles are enforced on the server.

Helper routes used by the UI: `GET /api/matches/demo/snapshot`, `GET /api/matches/demo/chat`, `POST /api/matches/demo/push`.

## Features

| Item | Status |
| --- | --- |
| M1 Auth and roles | Signup, login, fan/admin checks on the server |
| M2 Live feed | Sequenced balls, legal-ball overs, run rate, looping demo |
| M3 Realtime | WebSocket fan-out and ordered reconnect replay |
| M4 Predictions | Next-over buckets, lock at over start, 10 / 3 / 0 scoring |
| M5 Chat | Realtime chat, 5 messages / 10 s, denylist plus AI moderation |
| M6 AI | Local ML commentary for every ball from ball facts only, grounded Ask the match |
| M7 UI | Mobile-first layout, loading, empty and error states |
| G1 Redis | Implemented, optional. A two-instance production deployment is not verified |
| G2 Recap | Three locally ranked innings highlights |
| Bonus | Offline scorecard, voice Ask, wicket push when configured |

## AI usage

Background models: `krikbuzz-commentary-ranker-v2` and `krikbuzz-highlight-ranker-v2`, trained in this repository and loaded from `models/`. On-demand model: `gpt-6-luna` via `OPENAI_API_KEY`.

| Use | What the model sees | What the server does |
| --- | --- | --- |
| Commentary | Ball result, players, scoreboard notation, free hit, score, phase, partnership state and recent deliveries | A local candidate ranker selects one eligible grounded line. The line is stored with `commentarySource: "local-ml"` before broadcast |
| Ask | Question text | GPT-6 Luna maps intent to stored stats and evidence when a user asks |
| Chat | Message text | Local denylist, then GPT-6 Luna allow/block when a user posts |
| Recap | Verified innings aggregates | A local logistic ranker stores three highlights with distinct fact identities when an innings ends |

The local models cannot write scores or invent shot details. Delivery labels use cricket notation such as `0.1` and `19.6`. Retrain with `npm run train:local-ai`. Held-out metrics are in `models/evaluation.json` and [docs/MODEL_EVALUATION.md](docs/MODEL_EVALUATION.md). Usage boundaries are in [docs/AI_USAGE.md](docs/AI_USAGE.md). Questions and chat text may be sent to OpenAI. Passwords and account records are not sent.

The demo match keeps running with no viewers. Commentary and recaps stay local in that case, and also while fans are connected, while tabs are hidden, after reconnects, and after restarts. Health checks and Render keep-alive requests do not call OpenAI. Ask the Match and chat moderation still call OpenAI when a user asks or posts. `assisted=true` marks local ML commentary; it is not proof of a paid OpenAI request.

Development also used Cursor, Codex and Grok to implement, test and document the project. The running product calls OpenAI only through the constrained adapter in `server/openai.ts`.

## Local setup

Need Node 24.14+. Copy [.env.example](.env.example) to `.env`. Do not commit `.env`.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. Use the custom Node entrypoint. `next dev` alone does not start the match server.

Without Turso settings, the server stores data in `DB_FILE` (default `data/live.sqlite`). Set both `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` to use Turso.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Local development |
| `npm start` | Production server |
| `npm run check` | TypeScript |
| `npm test` | Contract, scoring, replay, grounding, local ML and zero-background-OpenAI tests |
| `npm run build` | Next.js production build |
| `npm run check:history` | Scan git history for secrets |
| `npm run train:local-ai` | Retrain the local commentary and highlight rankers |
| `npm run eval:local-ai` | Simulate 100 matches and measure commentary quality |
| `npm run verify:ai` | Local commentary plus live OpenAI Ask and moderation smoke test |
| `npm run load -- <url>` | 50 WebSocket clients, clock-calibrated latency, reconnect replay |
| `node scripts/check-live.mjs <url>` | Health, auth, Ask, abuse rejection, then local ML commentary coverage |
| `npm run browser -- <url>` | Responsive layout, Ask, catch-up and offline reload |
| `node scripts/bonus.mjs <url>` | Synthetic voice Ask and injected push display |

`OPENAI_API_KEY` enables GPT-6 Luna for Ask the Match and chat moderation. Commentary and innings recaps do not need a key. Without a key, Ask uses local fallbacks and chat uses the denylist only.

## Deploy

The live service is Render Free in Oregon, using the existing custom Node server. Do not deploy this app as a static or serverless Next.js site: that omits the WebSocket hub and simulator.

1. Create a free Turso database and copy its URL and token.
2. Create a Render web service from this repository.
3. Build: `npm ci && npm run build`
4. Start: `npm start`
5. Health check: `/api/health`
6. Set `NODE_ENV=production`, `SEED_DEMO_FAN=true`, `OPENAI_API_KEY`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, and the three VAPID variables.

`render.yaml` lists the same settings. Secrets stay in the host dashboard.

Render Free can sleep when idle. The browser sends a WebSocket heartbeat, and the server requests its own `/api/health` every 8 minutes. That does not guarantee uninterrupted uptime.

## Limits

- The demo is simulated cricket, not a real match feed.
- Ask the match answers current-innings questions only.
- A reconnecting client may replay a long gap; history is streamed, but a very old `since=0` client still receives every stored ball.
- Push delivery depends on the browser, permission state and the push service. Private windows often block Web Push.
- Voice Ask needs a browser speech API and microphone permission.
- Redis fan-out is implemented for a second process, but the public demo currently runs one instance.
