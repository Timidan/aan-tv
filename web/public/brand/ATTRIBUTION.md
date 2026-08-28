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

## Not copied

The photographs under `design/ui/assets/` (`control-room.jpg`, `theatre.jpg`) are
CC BY 2.0 Wikimedia Commons images recorded in `design/ui/assets/CREDITS.md` as
mockup use only until a final image is chosen. They are not part of the runtime
package, so no attribution obligation is created by this deployment. Any future
use must carry its attribution on the public page.

The Phosphor Light icon files under `design/ui/assets/ph/` are not copied.
Icons that the runtime needs are drawn inline from the same 1.5px-stroke,
24px-grid vocabulary recorded in `DESIGN.md`, so the package ships no icon
dependency and no unattributed third-party file.
