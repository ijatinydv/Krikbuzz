# Local model evaluation

Date: 26 December 2026.

These numbers come from `npm run train:local-ai` and `npm run eval:local-ai` on this machine. They are not a claim that commentary is indistinguishable from a human broadcast.

## What the models are

Commentary is candidate-level logistic regression. For each delivery the server builds a verified context, keeps only eligible grounded templates, scores those templates with learned weights, then applies a recent-template penalty and a milestone constraint.

Highlights are binary logistic regression over verified innings facts. Runtime selection keeps the three highest-scoring facts whose overlap keys do not collide.

Training is seeded (`20261226`). Held-out matches use seed `20261227`. Unseen matches use seed `20261301`. Labels come from editorial ranking functions that are not used at request time.

## Held-out agreement

| Model | Split | Metric | Value |
| --- | --- | --- | --- |
| Commentary ranker v2 | Train, 9,548 deliveries | Editorial agreement | 0.634 |
| Commentary ranker v2 | Held-out matches, 2,837 deliveries | Editorial agreement | 0.626 |
| Commentary ranker v2 | Unseen seed, 1,806 deliveries | Editorial agreement | 0.632 |
| Highlight ranker v2 | Held-out, 24 innings | Mean overlap / semantic diversity | 0.958 / 1.00 |
| Highlight ranker v2 | Unseen, 16 innings | Mean overlap / semantic diversity | 0.979 / 1.00 |

Commentary agreement is intentionally below 1.0. Several eligible lines can be acceptable for the same ball, and the previous 100% score only measured recovery of a deterministic phase label.

## 100-match quality run

`npm run eval:local-ai` simulated 100 complete matches, 25,234 deliveries and 200 innings. `Math.random` was seeded so the run is reproducible.

| Measure | Result |
| --- | --- |
| Deliveries with commentary | 100% |
| Deliveries with `local-ml` output | 100% |
| Factual errors detected by the script | 0 |
| Partnership milestone errors | 0 / 222 checks |
| Incorrect streak statements | 0 |
| Incorrect delivery notation detected | 0 |
| Consecutive identical template rate | 0.36% |
| Semantic highlight duplicates | 0 |
| Median / p95 / max inference latency | 0.049 ms / 0.107 ms / 6.97 ms |
| Heap used after the run | 14.0 MB |

Template diversity by result in that run: dots 12, singles 15, twos 18, fours 20, sixes 17, wickets 9, wides 6, no-balls 5.

No-ball diversity is low because the legal lines are now the free-hit statements required by the laws used in this simulator.

## Limits of the evaluation

- Labels are editorial, not a human panel score.
- The simulator does not record shot direction, dismissal type or bowling speed, so commentary cannot mention those facts.
- The 100-match script does not call OpenAI and does not measure paid traffic. Mocked OpenAI counts are in `test/idle-ai.test.ts`.
- Production Render latency is recorded in `docs/VERIFICATION.md`. The two live 50-client runs measured maxUpperMs 317 and 487.
