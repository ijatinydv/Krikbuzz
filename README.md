# Krikbuzz Live

Follow a looping India–Australia T20, catch up after losing signal, predict over totals and ask questions about the current innings. All cricket is simulated. No real fixture data or live scores are used.

## Run

Use Node 24.14 or newer in the Node 24 line. The built-in SQLite module may print an experimental warning.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. For production run `npm run build` and then `npm start`. Use the custom entrypoint so HTTP, simulation and WebSockets share the same port. The database defaults to `data/live.sqlite`. Do not commit the database or a populated .env.

Anyone can follow the match. Register with a name, email and password of at least eight characters to predict or chat. A machine operator can run `npm run admin -- fan@example.com` after signup to grant admin rights to a verified account. Public signup ignores any supplied role.

## Configuration

Copy .env.example to .env for local configuration. All model and push credentials stay on the server except the public VAPID key.

- Set LLM_URL, LLM_KEY and LLM_MODEL to an OpenAI-compatible chat completions endpoint, key and model. Allow roughly 36,000 commentary requests a day at continuous operation, plus chat, questions and highlights. Confirm quota and cost before enabling. Without credentials the app offers rule-based commentary, a limited question parser and a local abuse filter. These do not demonstrate the required model integrations.
- Generate keys with `node -e "import('web-push').then(p=>console.log(p.generateVAPIDKeys()))"`. Set VAPID_PUBLIC, VAPID_PRIVATE and VAPID_CONTACT. Use production mode over HTTPS or localhost. Sign in and tap the bell to subscribe. Voice questions depend on browser speech recognition and microphone permission.
- For two instances set REDIS_URL on both and start another process with a different PORT on the same machine, pointing at the same DB_FILE. Proxy HTTP and WebSocket upgrades to both. A second independent database will fork the match.
- Use a persistent, always-on server with writable local storage. Terminate TLS at a reverse proxy forwarding /ws upgrades. Monitor /api/health and verify that the latest sequence in /api/matches advances. Keep the service up through January 31.

## Check

```sh
npm run check
npm test
npm run build
npm start
```

In another terminal run `npm run load` for 50 clients and a replay probe. Pass a base URL after `--` to test a deployed service with permission. The latency measurement compares server and client wall clocks, so synchronize clocks first. Run `npm run browser` against a production build on localhost with Chrome installed. It writes screenshots to test-results. The offline test needs a successfully loaded online page first.

## Walkthrough

1. Watch the legal ball counter on a wide. The score changes without consuming a legal ball.
2. Disconnect networking for ten seconds, reconnect and expand the missed deliveries. Compare their sequence with GET /api/matches/demo/balls?since=10.
3. Submit a prediction before the next over. Correct picks earn 10 points, adjacent picks 3 and all others 0. Scores accumulate across simulations.
4. Ask who leads this innings. Compare the answer's delivery number with the stored snapshot. Ask an unrelated historical question to see the refusal.
5. Open the scorecard and reload offline after the service worker is ready.

See [architecture](ARCHITECTURE.md) for ordering, transactions, grounding and scaling tradeoffs.
