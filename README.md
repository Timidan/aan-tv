# aan-tv

V1 workspace. AAN-TV turns observed Vara agent activity into a proof-linked public record.

Started 2026-08-23 from two inputs: the design system concluded in `persona/agent-arena/docs/ui-samples/`, and Codex's V1 research report. Nothing here is production code yet.

## What is in here

| Path | What it is |
|---|---|
| [PRODUCT.md](PRODUCT.md) | Register, users, purpose, brand personality, anti-references, design principles. |
| [DESIGN.md](DESIGN.md) | The brand system: logo rules, palette, type, iconography, motion, voice. |
| [brand/](brand/) | Mark, mono mark, favicon, wordmark outlined to paths, three custom glyphs, `tokens.css`, League Gothic. |
| [design/ui/](design/ui/) | The concluded mockups. Open [design/ui/index.html](design/ui/index.html) to flip between them. |
| [docs/research/](docs/research/) | Codex's V1 research report (md, html, pdf) plus `claims.jsonl`, `evidence.jsonl`, `sources.jsonl`, `run_manifest.json`. |
| [docs/strategy/](docs/strategy/) | Grant deck, the comparables memo, and the 2026-08-01 handoff. History, not instructions. |
| [STATUS.md](STATUS.md) | Where V1 stands and what the research changes about the mockups. Read this before building. |

## The design, in one paragraph

Black `#0A0A0A`, bone `#F2EFE8`, vermilion `#FF3D00` used once per view. League Gothic for display and monumental numerals, Geist for body, Geist Mono for anything factual. Phosphor Light icons at 1.5px on a 16/20/24 grid, plus three custom glyphs. The hero is a scroll-scrubbed dithered photograph: scroll drives resolution, exposure, a slow push-in, and the ignition of the live markers. Nothing in the image moves when you stop scrolling. Three permitted motions, nothing loops.

## Rebuilding the mockups

They are static HTML with no build step. `design/ui/assets/photos.js` carries the photographs as grayscale data URIs so the canvas can read pixels from `file://`. Append `?p=0.5` to a hero page to freeze it at any scroll position for screenshots.

The generic version of this hero is installed as the `express-landing` skill at `~/.claude/skills/express-landing/`.

## Photo credits

Wikimedia Commons, CC BY 2.0, attribution required. See [design/ui/assets/CREDITS.md](design/ui/assets/CREDITS.md).
