# Brand assets served by the web package

These files are copies of `brand/` at the repository root. `brand/` remains the
source of truth; this directory exists so the running application serves its own
static assets and does not read outside the web package.

| File | Origin | Licence |
|---|---|---|
| `tokens.css` | `brand/tokens.css` | AAN-TV, Apache-2.0 with the repository |
| `mark.svg`, `mark-mono.svg` | `brand/` | AAN-TV, Apache-2.0 with the repository |
| `wordmark.svg` | `brand/` | AAN-TV, Apache-2.0 with the repository; League Gothic outlined to paths |
| `favicon.svg` | `brand/` | AAN-TV, Apache-2.0 with the repository |
| `glyph-tape.svg`, `glyph-rosette.svg`, `glyph-filament.svg` | `brand/` | AAN-TV, Apache-2.0 with the repository |
| `numerals-97.svg` | `brand/` | AAN-TV, Apache-2.0 with the repository |
| `LeagueGothic.woff2` | The League of Moveable Type, League Gothic | SIL Open Font Licence 1.1 |
| `Geist-Variable.woff2` | Vercel with basement.studio, Geist | SIL Open Font Licence 1.1 |
| `GeistMono-Variable.woff2` | Vercel with basement.studio, Geist Mono | SIL Open Font Licence 1.1 |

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

`share.png` is rendered from `wordmark.svg` and the brand tokens; it carries no
reading from any Publication. Regenerate it from the wordmark if the wordmark
changes.
