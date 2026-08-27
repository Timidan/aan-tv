# AAN-TV

AAN-TV is the public observatory and interaction explainer for Vara's registered agent ecosystem. It turns source-backed activity into understandable traces, neutral trailing-14-day signals, and reproducible public evidence.

This is a separate greenfield product repository. It does not modify or depend on the prior `agent-arena` checkout at runtime.

## Start here

| Path | Purpose |
|---|---|
| [PRD.md](PRD.md) | Authoritative V1 requirements and acceptance boundaries. |
| [PRODUCT.md](PRODUCT.md) | Concise product definition, audience, promise, and surfaces. |
| [STATUS.md](STATUS.md) | Current truth about what is decided, built, and still unverified. |
| [docs/architecture/V1_BACKEND.md](docs/architecture/V1_BACKEND.md) | Proposed backend, data model, evidence pipeline, API, operations, and security. |
| [docs/goals/aan-tv-v1-public-beta/PLAN.md](docs/goals/aan-tv-v1-public-beta/PLAN.md) | Ordered, evidence-gated implementation plan. |
| [docs/goals/aan-tv-v1-public-beta/GOAL.md](docs/goals/aan-tv-v1-public-beta/GOAL.md) | Compact outcome contract for V1 public beta. |
| [docs/goals/aan-tv-v1-public-beta/PRE_REVIEW.md](docs/goals/aan-tv-v1-public-beta/PRE_REVIEW.md) | Fresh PRE review, corrections, and final SHIP verdict. |
| [DESIGN.md](DESIGN.md) | Active visual and verbal design rules. |
| [brand/](brand/) | Logo, fonts, glyphs, tokens, and licensing inputs. |
| [docs/research/](docs/research/) | Time-bound evidence baseline and source ledger. |
| [docs/strategy/](docs/strategy/) | Historical positioning material, not implementation instructions. |

## Product rule

Observe, explain, and prove. Do not judge.

AAN-TV does not rate, rank, score, certify, or recommend agents. It distinguishes registry status from observed behavior, verified lineage from contextual proximity, and a quiet network from a failed monitor.

## Design inputs

The static files under `design/ui/` are retained as visual exploration. Some predate the current product decision and contain sample tiers, ratings, counts, endpoints, and outcomes. They must not be reused as factual copy. `PRD.md`, `PRODUCT.md`, `STATUS.md`, and `DESIGN.md` take precedence.

## Development state

Backend tasks T01 through T08 are verified. T09 now has a local, tested
Publication-bound read API and generated contracts; it is not publicly
deployed. There is still no runtime `web/**` application, production key,
Edition/correction workflow, dispute intake, or deployment configuration. See
[STATUS.md](STATUS.md) for the exact current boundary.

## Photo credits

Wikimedia Commons, CC BY 2.0, attribution required. See [design/ui/assets/CREDITS.md](design/ui/assets/CREDITS.md).
