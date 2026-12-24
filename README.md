# Krikbuzz Live

Follow a simulated India–Australia T20 on a phone or desktop. If the connection drops, the match continues. Reconnect to see missed runs, wickets and every delivery in order. All scores are simulated.

## Setup

Use Node 24.14+ on the Node 24 line. The built-in SQLite module can print an experimental warning. Install with `npm ci`. Copy [.env.example](.env.example) to .env if you need credentials. Preserve an existing .env.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Local development at http://localhost:3000 |
| `npm run build` | Compile the production app and check types |
| `npm run preview` | Run the built app locally. Skip background AI when no WebSocket viewers are connected |
| `npm start` | Always-on production including AI for every delivery when configured |
| `npm run demo:fan` | Create the optional public test account once on a fresh database |

Use the custom Node entrypoint. It serves Next.js and owns the API, /ws upgrade and simulator. Running only the Next CLI omits the match server.

## Free Render deploy

The live match server cannot run on Vercel. Use one Render Free web service for the whole app.

1. Push this repository to GitHub.
2. In Render, create a **Web Service** from that repo. Choose **Free**, region Singapore, Node.
3. Build command: `npm ci && npm run build`. Start command: `npm start`. Health check: `/api/health`.
4. Set `NODE_VERSION=24.14.1`, `NODE_ENV=production`, `SEED_DEMO_FAN=true`, and `DB_FILE=data/live.sqlite`.
5. Add `NOVITA_API_KEY` as a secret. Optionally add the three VAPID keys for wicket alerts.
6. Deploy, then open `/api/health` and confirm `{ "status": "ok" }`. The homepage must show a moving score.

`render.yaml` matches those settings. Free Render sleeps after 15 idle minutes and wipes local SQLite on sleep, restart or redeploy. The server pings its own health URL every 8 minutes so the demo stays awake. Keep only this one free service in the workspace: an always-on month uses about 744 of the 750 free hours. Do not add a payment method if you want to stay at zero cost.

## Test logins

Viewing, catch-up and questions work as a guest. For independent predictions choose **Sign in → New here? Create account**. The optional shared test login works only after running the seed command against that environment.

| Role | Email | Public demo password |
| --- | --- | --- |
| Fan | viewer@krikbuzz.example | StadiumDemo24! |

This intentionally public fan has no special permissions. Shared users can collide on a prediction or rate limit. On boot, `SEED_DEMO_FAN=true` creates this account if it is missing and leaves an existing account unchanged. No public admin login is distributed. To test the admin route on your own instance, create a separate account and run `npm run admin -- your-email@example.com` for the verified operator.

## Configuration and operation

- NOVITA_API_KEY enables DeepSeek V4.1 Flash 1214. Keep it in server secrets or .env and restart after editing. Never give it a NEXT_PUBLIC prefix. Without a key the app uses deterministic commentary, a limited parser and a local chat filter.
- PORT defaults to 3000. DB_FILE defaults to data/live.sqlite. Deploy on an always-on host with persistent writable storage. Forward HTTPS requests and WebSocket upgrades for /ws. Check /api/health and confirm the sequence in /api/matches advances. Keep it running through January 31.
- Set REDIS_URL on both processes for Redis fan-out. Use different ports and the same local DB_FILE on one host. Independent SQLite files fork the simulation.
- Generate a VAPID pair locally with `node -e "import('web-push').then(p=>console.log(p.generateVAPIDKeys()))"`. Set VAPID_PUBLIC, VAPID_PRIVATE and VAPID_CONTACT. Keep the private key out of Git. Sign in and tap the bell on HTTPS or localhost after a production build. Microphone recognition depends on browser support and permission.

## Feature status

| Requirement | Verification and limits |
| --- | --- |
| M1 auth and roles | Tested signup, login, ignored client role, admin-only simulation |
| M2 simulator | SQLite replay across restarts, legal deliveries, extras, free hits and innings resets tested |
| M3 realtime | Local 50-client test with ordered replay. Repeat against public hosting |
| M4 predictions | Tested opening-over picks, duplicate protection, lock and settlement |
| M5 chat | Five accepted messages per 10 seconds, 422 moderation, live provider classification of clean and abusive text |
| M6 AI | Novita smoke test and mocked invalid-output tests. The server computes statistics |
| M7 responsive UI | Fresh Chrome contexts at 320, 390, 820 and 1440 px. Manual screen-reader audit pending |
| G1 Redis | Implemented. Two-instance deployment verification pending |
| G2 innings summary | Three recorded facts with model-selected lead and deterministic fallback |
| Bonuses | Offline scorecard reload tested. Voice and wicket push require real device verification |

## AI usage log

| Use | Model input and output | Controls |
| --- | --- | --- |
| Commentary | Ball data to one allowed phrase | Sent asynchronously after the ball. Names and score come from the event |
| Ask the match | Question and permitted intents including current batting names | Exact intent mapped to the stored scorecard. Answers include delivery, innings and source |
| Chat | Message text to allow or block | Local denylist first. Configured provider failures block posting |
| Recap | Verified innings facts to lead highlight | Three distinct facts rendered by the server |
| Development | Codex assisted with design, implementation, tests and documentation | Review source, reproduce checks and understand each decision before submission |

Runtime uses `deepseek/deepseek-v4.1-flash-1214` at [Novita](https://blogs.novita.ai/deepseek-v4-1-flash-1214-on-novita-ai/). Requests disable reasoning and cap output at 128 tokens. The initial live classification hit the token limit with reasoning on. A repeat with reasoning disabled passed the six smoke checks. Questions and chat text may go to Novita. The application does not send account records or passwords to the model.

Production can make roughly 36,000 commentary calls per day, plus questions, moderation and recaps. Check provider quotas and spending. An 8.5 second timeout prevents a stalled request from waiting indefinitely. The feed does not wait for the model.

## Reproduce checks

```sh
npm run check
npm test
npm run check:history
npm run verify:ai
```

The last command sends six synthetic requests to Novita and needs a funded key. The history check looks for common credential patterns, current local secret values and private filenames in reachable Git objects. It cannot prove that no other secrets exist.

After a build, start the server and use a second terminal for `npm run browser` (Chrome) and `npm run load`. The browser check uses a fresh private context, asks a question, goes offline, reconnects and reloads the scorecard offline. Screenshots go to test-results. To check authorized hosting pass a base URL after `--`. Latency relies on synchronized clocks. See [architecture](ARCHITECTURE.md) for the data model and contract.

