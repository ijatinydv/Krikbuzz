# AI usage log

This log records how models are used in Krikbuzz Live. It is not a billing invoice.

## Runtime models

| Model | Where it runs | When it is called | Paid |
| --- | --- | --- | --- |
| `krikbuzz-commentary-ranker-v2` | In-process, `models/commentary-ranker.json` | Every simulated delivery, before the ball is stored | No |
| `krikbuzz-highlight-ranker-v2` | In-process, `models/highlight-ranker.json` | When an innings ends | No |
| `gpt-6-luna` | OpenAI Chat Completions | Only after a person submits Ask the Match or a chat message | Yes, on demand |

## Zero automatic OpenAI traffic

The simulator, commentary, innings recaps, WebSocket fan-out, reconnect replay, Smart Catch-Up, health checks, Render keep-alive, restarts, hidden tabs, idle matches, model training and local inference do not call OpenAI.

If local inference fails, the server stores a factual fallback line. It does not fall back to a paid model.

Ask the Match and chat moderation still call OpenAI when a user submits a question or message and `OPENAI_API_KEY` is set. Those routes are rate-limited.

## What each model may see

- Commentary ranker: current delivery facts, post-ball score, persisted partnership state, and a bounded recent-delivery buffer from the same innings.
- Highlight ranker: verified innings aggregates persisted on the match state, including score, batting figures, bowling figures, powerplay, extras, dots and best partnership.
- Ask the Match: the question text. The server computes every number from the stored snapshot.
- Chat moderation: the message text.

Passwords, session tokens and database credentials are not sent to any model.

## Development tools

Cursor, Codex and Grok were used to implement, test and document the project. Those tools are not part of the live request path.
