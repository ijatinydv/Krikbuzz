# Krikbuzz Live

## Components

```mermaid
flowchart LR
  UI[Next.js client and service worker] <-->|HTTP and WebSocket| Hub[Node server]
  Hub -->|libSQL| DB[(Turso in production, SQLite locally)]
  Sim[Simulator] -->|commit with local ML commentary| DB
  Sim -->|after commit| Hub
  Hub --> Local[Local commentary and highlight rankers]
  Hub <-->|optional| Redis[(Redis Pub/Sub)]
  Redis <--> Peer[Second Node process]
  Peer --> DB
  Hub --> Ask[On-demand Ask and chat moderation]
  Ask --> Model[OpenAI GPT-6 Luna]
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

The public match ID is always `demo`. India bats first. Each T20 gets a game number, two innings and one-based over numbers. Display labels and commentary use completed-over notation from `server/format.ts`: the first ball is `0.1`, the last legal ball of a T20 is `19.6`. Spoken phrases such as "the first over" stay separate from that notation. Wides and no-balls add one run without moving the legal counter. A free hit follows a no-ball and carries over a later wide or no-ball until a legal delivery. If the innings ends on an extra, no further free hit is promised. The simulator models simple dismissals and excludes run-outs, byes and runs off no-balls.

## Delivery lifecycle

1. The simulator attempts a write transaction about every 2.3 seconds. It reads the last persisted delivery and exits if too little time has elapsed. An admin can request an extra tick.
2. If an older stored snapshot lacks partnership or innings aggregates, the server rebuilds them once from that innings' stored deliveries. Incomplete reconstruction is marked unknown and is not treated as a milestone fact.
3. The pure reducer advances strike, wickets, runs, target, partnership, bowling figures, extras, dots, powerplay and death-over totals. Partnership runs include extras. A wicket closes the stand. A new row receives a sequence that never resets. Completed overs are scored from the persisted over total. Each pick is unique by user, game, innings and over.
4. Before the row is committed, a local candidate-level logistic ranker selects one eligible grounded commentary line. Recent deliveries come from a bounded in-memory buffer, refilled from the database after restart or a sequence gap. The stored delivery already contains AI commentary, `commentarySource: "local-ml"` and the model name. If inference fails, a factual fallback is stored with `commentarySource: "factual"`. Inference is in-process and does not call the network.
5. After commit the server broadcasts a ball to the local WebSocket hub and optionally publishes it over Redis. Each socket holds the last sent sequence. A gap triggers ordered reads in batches of 128. Slow readers pause during replay and disconnect at the buffer limit. The browser only advances its cursor after receiving an ordered message.
6. Wicket pushes run outside scoring and reuse the stored commentary. When an innings ends, a local binary logistic regression ranker scores verified innings facts from the persisted aggregates and stores exactly three highlights with non-overlapping fact identities and `summarySource: "local-ml"`. Recaps survive restarts because they are written into the delivery payload.

## Local models

`models/commentary-ranker.json` is a candidate-level logistic ranker. Each eligible template is scored from delivery context: result, free hit, scoreboard notation, legality, innings, phase, consecutive legal-ball streaks, partnership milestones, chase equation and whether the innings has ended. Words such as "another", "back-to-back" and "carries over" are eligible only when the stored sequence supports them. Runtime selection uses the learned weights, then a recent-template penalty. Candidates may mention only verified facts.

`models/highlight-ranker.json` scores candidate facts such as the final score, chase result, batting milestones, bowling figures, powerplay, death overs, extras, dots and partnerships. Selection keeps three facts whose overlap keys do not collide, so a 0/0 innings cannot fill the recap with three restatements of the same score. A failed chase is reported as a win by runs, which is one less than the target shortfall. Training labels come from an editorial ranking over those verified facts. Runtime inference uses only the learned weights.

`scripts/train-local-ai.mjs` trains both models with seeded gradient descent on simulated matches, holds out later matches, writes metrics to `models/evaluation.json`, and fails if held-out agreement or highlight diversity drops below the recorded thresholds. The labeling functions live beside the feature extractors so training is reproducible; they are not used at request time.

This is learned ranking over grounded templates, not free-form generation. The limitation is intentional: Render Free cannot host a local generative model, and M6 forbids invented ball details. Held-out commentary agreement is no longer expected to be 100%, because several eligible lines can be acceptable for the same ball.

## Grounding

Ask the Match still sends the question to GPT-6 Luna, which may only return a known intent or player name. The server constructs every statistic from the corresponding persisted snapshot and returns its sequence as evidence. Unsupported questions receive a refusal. Chat uses a local denylist followed by model classification when configured. A model outage leaves local commentary, local recaps and limited Q&A available. Chat posts that need model classification fail closed if the model does not return `allow`.

OpenAI is not called by the simulator, background timers, commentary, innings summaries, WebSocket traffic, hidden tabs, reconnect replay, health checks, restarts, Render keep-alive requests or push notifications. `assisted=true` now means local ML commentary was attached; it is not evidence of a paid OpenAI call.

## Process and data boundaries

Next.js serves the App Router UI. The Node entrypoint owns HTTP API routes, upgrades and simulation. Sessions use opaque bearer tokens, hashed in the database with seven-day expiry. Passwords use salted scrypt. Account creation always assigns fan. Admin promotion requires local operator access. The PWA keeps the latest public score in local storage. The service worker caches the app shell and static assets. It skips API responses. The browser session token lives in local storage, making XSS prevention important.

Production uses Turso so match history, users, predictions and chat survive Render Free restarts. Local development uses SQLite through the same libSQL client when Turso is not configured. Both Turso settings are required together.

Render Free can sleep. The browser sends a WebSocket ping every 20 seconds, and the server calls its own `/api/health` every 8 minutes. That is a convenience, not an uptime guarantee. Hosting must remain a long-running Node process with HTTPS and WebSocket upgrades on the same origin.

## Capacity and failure modes

The first bottleneck at 100,000 fans is likely outbound bandwidth or per-socket buffering. A 1.5 KB frame to 100,000 sockets costs roughly 150 MB per delivery before TLS. Measure actual payload sizes, event loop lag, queue depth and latency before sizing. Split compact deltas from snapshots, partition WebSocket gateways by match and keep durable storage reachable from every gateway. Sequence replay remains the repair mechanism. Redis Pub/Sub alone loses messages during outages.

Current Redis mode supports processes sharing the same database. A 500 ms sweep repairs missed ball events when Redis is enabled. Chat and leaderboard changes refresh on reconnect. The public demo currently runs one Render instance. A genuine two-instance production deployment is not verified.

`GET /api/matches/:id/balls?since=<seq>` streams every later ball so a long history is not assembled as one in-memory array on the server. The UI snapshot still loads only the latest 150 deliveries. Clients that reconnect from a very old cursor still receive the full gap.

The simulator keeps producing a ball about every 2.3 seconds even when nobody is watching, because the public demo must stay live. Local commentary and recaps run for every delivery. Paid OpenAI usage is reserved for a person asking a question or posting chat.
