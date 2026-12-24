# Krikbuzz Live

A live cricket match centre for unreliable networks. A simulated India vs Australia T20 runs all day. If a fan drops offline, reconnecting replays every missed ball in order.

- Live: https://krikbuzz-ndxl.onrender.com
- Health: https://krikbuzz-ndxl.onrender.com/api/health

All scores are simulated. The public match id is `demo`.

## Try it

1. Open the live link. The score should move within a few seconds.
2. Watch as a guest, or sign in to predict and chat.
3. Turn the network off, wait for a few balls, then reconnect. Missed deliveries appear in order.

| Role | Email | Password |
| --- | --- | --- |
| Fan | `viewer@krikbuzz.example` | `StadiumDemo24!` |

This public fan has no admin rights. You can also create your own account. No public admin login is shared.

## Architecture

![Krikbuzz Live architecture](docs/architecture.png)

One Node process serves the Next.js UI, HTTP API, WebSocket hub and ball simulator. SQLite stores users, sequenced balls, predictions and chat. GPT-6 Luna is used only for constrained choices. Redis is optional for a second instance.

Details: [ARCHITECTURE.md](ARCHITECTURE.md)

### How a reconnecting fan gets missed balls

Every delivery is stored with an increasing integer `seq`. The client connects to `/ws?matchId=demo&since=<seq>`. The server sends every stored ball after that cursor, in order, then continues with live balls. The browser ignores duplicates and reconnects if a gap appears.

### How Ask the match avoids invented stats

The model only classifies the question into a known intent. The server computes the answer from the stored scorecard and returns the delivery `seq` as evidence. Historical or unsupported questions are refused.

### What breaks first at 100,000 fans

Outbound bandwidth and per-socket buffering. Each ball is a small JSON frame sent to every connected fan. The next step is compact deltas, match-partitioned WebSocket gateways, and Postgres instead of one SQLite file.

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

## Features

| Item | Status |
| --- | --- |
| M1 Auth and roles | Signup, login, fan/admin checks on the server |
| M2 Live feed | Sequenced balls, legal-ball overs, run rate, looping demo |
| M3 Realtime | WebSocket fan-out and ordered reconnect replay |
| M4 Predictions | Next-over buckets, lock at over start, 10 / 3 / 0 scoring |
| M5 Chat | Realtime chat, 5 messages / 10 s, AI moderation |
| M6 AI | Commentary while a fan is watching, plus grounded Ask the match |
| M7 UI | Mobile-first layout, loading, empty and error states |
| G1 Redis | Implemented, optional |
| G2 Recap | Three factual innings highlights |
| Bonus | Offline scorecard, voice Ask, wicket push when configured |

## AI usage

Runtime model: `gpt-6-luna` via `OPENAI_API_KEY`.

| Use | What the model sees | What the server does |
| --- | --- | --- |
| Commentary | Ball facts | Picks one allowed phrase after the ball is already live, only while a fan is connected, at most every 10 seconds |
| Ask | Question text | Maps intent to stored stats and evidence when a user asks |
| Chat | Message text | Allow or block after a local denylist when a user posts |
| Recap | Verified innings facts | Chooses a lead highlight while a fan is connected; server writes the three facts |

The model cannot write scores. Questions and chat text may be sent to OpenAI. Passwords and account records are not sent.

## Local setup

Need Node 24.14+. Copy [.env.example](.env.example) to `.env`. Do not commit `.env`.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. Use the custom Node entrypoint. `next dev` alone does not start the match server.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Local development |
| `npm start` | Production. Background AI runs only while a fan is connected |
| `npm test` | Contract, scoring, replay and grounding tests |
| `npm run load` | 50 WebSocket clients |

`OPENAI_API_KEY` enables GPT-6 Luna. Background commentary and recap call the model only while at least one fan is on the WebSocket, and commentary at most every 10 seconds. Ask and chat still call it when a user asks or posts. Without a key, commentary and Ask use local fallbacks.
