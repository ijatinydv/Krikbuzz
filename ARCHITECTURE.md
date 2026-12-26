# Krikbuzz Live

## Components

```mermaid
flowchart LR
  UI[Next.js client and service worker] <-->|HTTP and WebSocket| Hub[Node server]
  Hub -->|libSQL| DB[(Turso in production, SQLite locally)]
  Sim[Simulator] -->|commit| DB
  Sim -->|after commit| Hub
  Hub <-->|optional| Redis[(Redis Pub/Sub)]
  Redis <--> Peer[Second Node process]
  Peer --> DB
  Hub --> AI[Constrained AI adapter]
  AI --> Model[OpenAI GPT-6 Luna]
  Hub --> Push[Web Push]
```

## Data model

| Table | Keys and purpose |
| --- | --- |
| users | id, unique email, display name, salted password hash and server role |
| sessions | token digest, uid pointing to users.id, expiry timestamp |
| balls | seq primary key, game, innings, over, timestamp and compressed delivery payload with full post-ball state |
| picks | composite primary key of uid, game, innings and over. Bucket and nullable points |
| chat | id, uid, text and timestamp. One room for demo |
| pushes | endpoint primary key and subscription JSON |

The application relates users to sessions, picks and messages by uid. One public match room keeps a continuous event log across game resets. Sequence numbers never reset. Delivery payloads are stored with raw deflate. Readers still accept older uncompressed JSON rows.

A second public match would require a match key on events, picks and chat. Full snapshots simplify replay and evidence at the cost of repeated player data.

## Wire contract

| Method | Path | Contract |
| --- | --- | --- |
| GET | /api/health | status ok |
| POST | /api/auth/signup | email, password, name → token and user |
| POST | /api/auth/login | email, password → token and user |
| GET | /api/matches | Includes demo and latest delivery |
| GET | /api/matches/:id/balls?since=<seq> | balls strictly after seq, streamed as JSON |
| WS | /ws?matchId=<id>&since=<seq> | type ball with increasing integer seq, plus commentary, chat and board updates |
| POST | /api/matches/:id/predictions | innings, over, bucket. Optional game prevents stale picks across resets |
| GET | /api/matches/:id/leaderboard | leaderboard by cumulative points |
| POST | /api/matches/:id/chat | text. Blocked content returns 422, over limit 429 |
| POST | /api/matches/:id/ask | question → answer with evidence and source |
| POST | /api/matches/:id/simulate | Admin only |

Use demo for :id. Fan writes use a Bearer token, except public questions. Helper routes provide GET snapshot, GET chat and POST push under the same match prefix. Existing names are preserved.

## One simulated match

The public match ID is always `demo`. India bats first. Each T20 gets a game number, two innings and one-based over numbers. Display labels use completed overs and the next legal ball position. Wides and no-balls add one run without moving the legal counter. The next legal delivery after a no-ball is protected. The simulator models simple dismissals and excludes run-outs, byes and runs off no-balls.

## Delivery lifecycle

1. The simulator attempts a write transaction about every 2.3 seconds. It reads the last persisted delivery and exits if too little time has elapsed. An admin can request an extra tick.
2. The pure reducer advances strike, wickets, runs and target. A new row receives a sequence that never resets across innings, games or process restarts. The same transaction settles completed overs. Each pick is unique by user, game, innings and over.
3. After commit the server broadcasts a ball to the local WebSocket hub and optionally publishes it over Redis. Each socket holds the last sent sequence. A gap triggers ordered reads in batches of 128. Slow readers pause during replay and disconnect at the buffer limit. The browser only advances its cursor after receiving an ordered message.
4. The stored delivery includes factual local commentary immediately, so the live feed never waits for the model. If OpenAI is configured and at least one live WebSocket viewer is connected, the delivery is queued. Every 10 seconds the server sends up to 12 pending deliveries. The model returns one allowed phrase index per delivery. Valid choices replace the stored commentary and are pushed to connected clients. Invalid or failed selections keep the factual text and get one retry. Idle deliveries are not queued, and startup does not rebuild a paid backlog.
5. Wicket pushes run outside scoring. End-of-innings highlights are three verified facts. The model chooses which fact to lead only while a live viewer is connected.

## Grounding

The model sees a bounded list of options. It can classify a question, choose commentary or prioritize a highlight. Viewer presence is an open match WebSocket with a recent heartbeat. Stale sockets are terminated and do not keep background AI active. HTTP health checks are not viewers. The server constructs every statistic from the corresponding persisted snapshot and returns its sequence as evidence. Unsupported questions receive a refusal. A wrong intent classification can still answer the wrong question. Chat uses a local denylist followed by model classification when configured. A model outage leaves deterministic commentary and limited Q&A available. Chat posts that need model classification fail closed if the model does not return `allow`.

## Process and data boundaries

Next.js serves the App Router UI. The Node entrypoint owns HTTP API routes, upgrades and simulation. Sessions use opaque bearer tokens, hashed in the database with seven-day expiry. Passwords use salted scrypt. Account creation always assigns fan. Admin promotion requires local operator access. The PWA keeps the latest public score in local storage. The service worker caches the app shell and static assets. It skips API responses. The browser session token lives in local storage, making XSS prevention important.

Production uses Turso so match history, users, predictions and chat survive Render Free restarts. Local development uses SQLite through the same libSQL client when Turso is not configured. Both Turso settings are required together.

Render Free can sleep. The browser sends a WebSocket ping every 20 seconds, and the server calls its own `/api/health` every 8 minutes. That is a convenience, not an uptime guarantee. Hosting must remain a long-running Node process with HTTPS and WebSocket upgrades on the same origin.

## Capacity and failure modes

The first bottleneck at 100,000 fans is likely outbound bandwidth or per-socket buffering. A 1.5 KB frame to 100,000 sockets costs roughly 150 MB per delivery before TLS. Measure actual payload sizes, event loop lag, queue depth and latency before sizing. Split compact deltas from snapshots, partition WebSocket gateways by match and keep durable storage reachable from every gateway. Sequence replay remains the repair mechanism. Redis Pub/Sub alone loses messages during outages.

Current Redis mode supports processes sharing the same database. A 500 ms sweep repairs missed ball events when Redis is enabled. Chat and leaderboard changes refresh on reconnect. The public demo currently runs one Render instance. A genuine two-instance production deployment is not verified.

`GET /api/matches/:id/balls?since=<seq>` streams every later ball so a long history is not assembled as one in-memory array on the server. The UI snapshot still loads only the latest 150 deliveries. Clients that reconnect from a very old cursor still receive the full gap.

The simulator keeps producing a ball about every 2.3 seconds even when nobody is watching, because the public demo must stay live. Background commentary and model-assisted recaps run only while a live viewer is connected. That avoids idle OpenAI spend. Deliveries produced while idle keep factual commentary. When a fan returns, AI resumes for new deliveries only.
