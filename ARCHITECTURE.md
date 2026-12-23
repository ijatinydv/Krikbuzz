# Krikbuzz Live

## One simulated match

The public match ID is always `demo`. India bats first. Each T20 gets a game number, two innings and one-based over numbers. Display labels use completed overs and the next legal ball position. Wides and no-balls add one run without moving the legal counter. The next legal delivery after a no-ball is protected. The simulator models simple dismissals and excludes run-outs, byes and runs off no-balls.

## Delivery lifecycle

1. Every 200 ms the simulator attempts a SQLite immediate transaction. It reads the last persisted delivery and exits if less than 2300 ms elapsed. The writer lock serializes automatic ticks across local processes. An admin can request an extra tick.
2. The pure reducer advances strike, wickets, runs and target. A new row receives a sequence that never resets across innings, games or process restarts. The same transaction settles completed overs. Each pick is unique by user, game, innings and over. A pick and the first delivery race for the same writer lock.
3. After commit the server broadcasts a ball to the local WebSocket hub and optionally publishes it over Redis. Each socket holds the last sent sequence. A gap triggers ordered reads in batches of 128. Both live dispatch and replay advance the same cursor in synchronous sections. Slow readers pause during replay and disconnect at the buffer limit. The browser only advances its cursor after receiving an ordered message.
4. Background work requests a commentary choice from the configured model. The initial delivery includes factual text immediately. An update replaces it by sequence if the selection differs. Wicket pushes and end-of-innings highlights run outside scoring.

## Grounding

The model sees a bounded list of options. It can classify a question, choose commentary or prioritize a highlight. The server constructs every statistic from the corresponding persisted snapshot and returns its sequence as evidence. Unsupported questions receive a refusal. A wrong intent classification can still answer the wrong question. Chat uses a local denylist followed by model classification when configured. A model outage blocks moderated posts and leaves deterministic commentary and limited Q&A available.

## Process and data boundaries

Next.js serves the App Router UI. The Node entrypoint owns HTTP API routes, upgrades and simulation. Sessions use opaque bearer tokens, hashed in SQLite with seven-day expiry. Passwords use salted scrypt. Account creation always assigns fan. Admin promotion requires local operator access. The PWA keeps the latest public score in local storage. The service worker caches the app shell and static assets. It skips API responses. The browser session token lives in local storage, making XSS prevention important.

## Capacity and failure modes

The first bottleneck at 100,000 fans is likely outbound bandwidth or per-socket buffering. A 1.5 KB frame to 100,000 sockets costs roughly 150 MB per delivery before TLS. Measure actual payload sizes, event loop lag, queue depth and latency before sizing. Split compact deltas from snapshots, partition WebSocket gateways by match and move durable storage to Postgres for multiple hosts. Keep sequence replay as the repair mechanism. Redis Pub/Sub alone loses messages during outages.

Current Redis mode supports processes sharing a single local database on one host. A 500 ms sweep repairs missed ball events when Redis is enabled. Chat and leaderboard changes refresh on reconnect. For continuous operation monitor disk growth, model usage, connection health and certificate expiry. Full history reads and unrestricted replay from zero become expensive on a long-lived demo. Add streaming history exports, quotas and cold storage before a larger rollout.
