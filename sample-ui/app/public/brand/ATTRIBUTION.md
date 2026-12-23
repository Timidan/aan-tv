# Brand assets served by the web package

These files are copies of `brand/` at the repository root. `brand/` remains the
source of truth; this directory exists so the running application serves its own
static assets and does not read outside the web package.

| File | Origin | Licence |
|---|---|---|
| `tokens.css` | the look in `sample-ui/app/src/index.css` | AAN-TV, Apache-2.0 with the repository |
| `mark.svg`, `mark-mono.svg`, `favicon.svg` | drawn for the Patch look | AAN-TV, Apache-2.0 with the repository |
| `wordmark.svg` | the mark beside the name as live text in B612 | AAN-TV, Apache-2.0 with the repository |

| `glyph-tape.svg`, `glyph-rosette.svg`, `glyph-filament.svg`, `numerals-97.svg` | `brand/`, from the earlier look, no longer drawn | AAN-TV, Apache-2.0 with the repository |
| `LeagueGothic.woff2` | The League of Moveable Type, League Gothic; no longer loaded | SIL Open Font Licence 1.1 |
| `Geist-Variable.woff2`, `GeistMono-Variable.woff2` | Vercel with basement.studio; no longer loaded | SIL Open Font Licence 1.1 |

The typeface is B612 (Airbus, Intactile Design and PolarSys; SIL Open Font Licence 1.1). It is linked from Google
Fonts in `index.html` until its files are added here.

## Photograph

`sample-ui/app/public/room/control-room.jpg` is served by the landing page as decoration
behind the register, and the page prints its credit beside the tape line and in
the foot. It is "Goddard TV Control Room", NASA Goddard, CC BY 2.0, recorded in
`sample-ui/app/public/room/CREDITS.md`. Attribution travels with every public page that
draws it. Nothing is read from the image.

## Icons

Icons the runtime needs are drawn inline from the 1.5px-stroke, 24px-grid
vocabulary recorded in `DESIGN.md`, so the package ships no icon dependency and
no unattributed third-party file.

## Share card

`share.png` is a photograph of this site's own landing page, with the name in B612 and the messages of
21 and 22 December 2026 as its cords.

## Logos of others

`logos/` holds the marks of tokens and services that a page names. Each belongs to its owner and is shown only to name
it. A token's mark is chosen by its address, never by the name or symbol it gives itself.

| File | Mark of | Copied from |
|---|---|---|
| `ethereum.svg` | Ethereum Foundation | the six faces of the diamond, without the pale disc some icon sets put behind it |
| `usdc.svg` | Circle | Circle's round USDC mark |
| `coinbase.png` | Coinbase | the exchange's mark, 96 px |
| `gate.svg` | Gate | the ring and square from the Gate icon in RainbowKit (MIT) |

The VARA coin in `src/components/vara.tsx` is Vara Network's own mark, from this repository's design files.
