# Krikbuzz Live

## Components

```mermaid
flowchart LR
  UI[Next.js client and service worker] <-->|HTTP and WebSocket| Hub[Node server]
  Hub -->|transactions and replay| DB[(SQLite WAL)]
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
| balls | seq primary key, game, innings, over, timestamp and JSON delivery with full post-ball state |
| picks | composite primary key of uid, game, innings and over. Bucket and nullable points |
| chat | id, uid, text and timestamp. One room for demo |
| pushes | endpoint primary key and subscription JSON |

The application relates users to sessions, picks and messages by uid. One public match room keeps a continuous event log across game resets. A second public match would require a match key on events, picks and chat. Full snapshots simplify replay and evidence at the cost of repeated player data.

## Wire contract

| Method | Path | Contract |
| --- | --- | --- |
| GET | /api/health | status ok |
| POST | /api/auth/signup | email, password, name → token and user |
| POST | /api/auth/login | email, password → token and user |
| GET | /api/matches | Includes demo and latest delivery |
| GET | /api/matches/:id/balls?since=<seq> | balls strictly after seq |
| WS | /ws?matchId=<id>&since=<seq> | type ball with increasing integer seq, plus commentary, chat and board updates |
| POST | /api/matches/:id/predictions | innings, over, bucket. Optional game prevents stale picks across resets |
| GET | /api/matches/:id/leaderboard | leaderboard by cumulative points |
| POST | /api/matches/:id/chat | text. Blocked content returns 422, over limit 429 |
| POST | /api/matches/:id/ask | question → answer with evidence and source |
| POST | /api/matches/:id/simulate | Admin only |

Use demo for :id. Fan writes use a Bearer token, except public questions. Helper routes provide GET snapshot, GET chat and POST push under the same match prefix. Existing names are preserved. The supplied challenge did not specify additional named LLM tools.

## One simulated match

The public match ID is always `demo`. India bats first. Each T20 gets a game number, two innings and one-based over numbers. Display labels use completed overs and the next legal ball position. Wides and no-balls add one run without moving the legal counter. The next legal delivery after a no-ball is protected. The simulator models simple dismissals and excludes run-outs, byes and runs off no-balls.

## Delivery lifecycle

1. Every 200 ms the simulator attempts a SQLite immediate transaction. It reads the last persisted delivery and exits if less than 2300 ms elapsed. The writer lock serializes automatic ticks across local processes. An admin can request an extra tick.
2. The pure reducer advances strike, wickets, runs and target. A new row receives a sequence that never resets across innings, games or process restarts. The same transaction settles completed overs. Each pick is unique by user, game, innings and over. A pick and the first delivery race for the same writer lock.
3. After commit the server broadcasts a ball to the local WebSocket hub and optionally publishes it over Redis. Each socket holds the last sent sequence. A gap triggers ordered reads in batches of 128. Both live dispatch and replay advance the same cursor in synchronous sections. Slow readers pause during replay and disconnect at the buffer limit. The browser only advances its cursor after receiving an ordered message.
4. The initial delivery includes factual local commentary immediately. Background work requests a commentary choice from the configured model only while at least one fan is connected on the WebSocket hub, and at most once every 10 seconds. If nobody is connected, the stored ball keeps that local text and the model is not called. An update replaces commentary by sequence if the selection differs. Wicket pushes run outside scoring. End-of-innings highlights use the model only while a fan is connected. Ask and chat still call the model when a user asks or posts.

## Grounding

The model sees a bounded list of options. It can classify a question, choose commentary or prioritize a highlight. Background commentary and recap run only while a fan is connected, and commentary at most every 10 seconds. The server constructs every statistic from the corresponding persisted snapshot and returns its sequence as evidence. Unsupported questions receive a refusal. A wrong intent classification can still answer the wrong question. Chat uses a local denylist followed by model classification when configured. A model outage blocks moderated posts and leaves deterministic commentary and limited Q&A available.

## Process and data boundaries

Next.js serves the App Router UI. The Node entrypoint owns HTTP API routes, upgrades and simulation. Sessions use opaque bearer tokens, hashed in SQLite with seven-day expiry. Passwords use salted scrypt. Account creation always assigns fan. Admin promotion requires local operator access. The PWA keeps the latest public score in local storage. The service worker caches the app shell and static assets. It skips API responses. The browser session token lives in local storage, making XSS prevention important.

Production hosting needs one always-on Node process, HTTPS and WebSocket upgrades on the same origin. Free Render can run that process, but its filesystem is ephemeral and the instance sleeps unless it keeps receiving inbound traffic. The browser sends a WebSocket ping every 20 seconds, and the server calls its own `/api/health` every 8 minutes. SQLite remains the store because a free persistent disk is unavailable. A restart begins a new simulated match from an empty database.

## Capacity and failure modes

The first bottleneck at 100,000 fans is likely outbound bandwidth or per-socket buffering. A 1.5 KB frame to 100,000 sockets costs roughly 150 MB per delivery before TLS. Measure actual payload sizes, event loop lag, queue depth and latency before sizing. Split compact deltas from snapshots, partition WebSocket gateways by match and move durable storage to Postgres for multiple hosts. Keep sequence replay as the repair mechanism. Redis Pub/Sub alone loses messages during outages.

Current Redis mode supports processes sharing a single local database on one host. A 500 ms sweep repairs missed ball events when Redis is enabled. Chat and leaderboard changes refresh on reconnect. For continuous operation monitor disk growth, model usage, connection health and certificate expiry. Full history reads and unrestricted replay from zero become expensive on a long-lived demo. Add streaming history exports, quotas and cold storage before a larger rollout.
