import type { ReactNode } from 'react';

import { Wordmark } from '@/components/brand/Wordmark.tsx';
import { PanelRail, type RailPanel } from '@/components/shell/PanelRail.tsx';
import { StatusStrip } from '@/components/shell/StatusStrip.tsx';
import type { PageContext } from '@/lib/api/page-context.ts';

/**
 * The Control Room shell every surface opens with.
 *
 * One frame, thirteen surfaces. A reader moving between them crosses no seam
 * between two different products: the brandline, the state strip, the audience
 * control and the rail of figures are in the same place on every route, and the
 * only thing that changes is the instrument — the surface's own visual reading
 * of what it is about.
 *
 * The instrument is the surface, not an ornament above it. It is drawn from the
 * same reads the rail states, so a picture and a figure on one screen can never
 * disagree, and an instrument that could not be read renders its reason in
 * place rather than a decorative blank.
 *
 * Copy here is deliberately short. A surface gets one display line and at most
 * one sentence of orientation; the methodology, the identifiers, the digests
 * and the caveats belong to the panels, the disclosures and the developer
 * projection underneath, which is where a reader goes after the picture rather
 * than before it.
 */
export function SurfaceHeader({
  context,
  route,
  eyebrow,
  headline,
  lede,
  deck,
  instrument,
  instrumentLabel,
  instrumentWidth = 'side',
  stageFoot,
  topRight,
  band,
  panels = [],
  panelsLabel = 'Readings on this surface',
  controls,
}: {
  /**
   * The page context this surface was read under. `null` only on surfaces that
   * read no evidence at all, which is why they show no state strip: there is no
   * Publication and no monitor reading to state.
   */
  readonly context: PageContext | null;
  /** Stable key for this surface's instrument, used by tests and by CSS. */
  readonly route: string;
  readonly eyebrow: string;
  readonly headline: ReactNode;
  /**
   * The figures or marks the surface opens with, drawn at display scale beside
   * the headline. Read values only; never a caption and never a decoration.
   */
  readonly lede?: ReactNode;
  /** One sentence of orientation. Never a methodology paragraph. */
  readonly deck?: ReactNode;
  /** The surface's visual reading. Rendered beside the headline, not below it. */
  readonly instrument: ReactNode;
  readonly instrumentLabel: string;
  /**
   * Where the instrument sits. `side` places it beside the headline, which is
   * the default composition. `full` gives it the whole width beneath the
   * headline, for instruments that are a drawing rather than a figure.
   */
  readonly instrumentWidth?: 'side' | 'full' | 'stage';
  /**
   * The reading that runs along the foot of a `stage` instrument: the key that
   * says what the drawing means. A stage may not be drawn without it, because a
   * field with no key is a texture rather than a reading.
   */
  readonly stageFoot?: ReactNode;
  /**
   * The links and the source state a stage carries in its top corner, opposite
   * the brandline. Navigation only: never a figure, because a figure in a
   * corner is read as a headline reading and nothing up here is one.
   */
  readonly topRight?: ReactNode;
  /**
   * A second reading drawn under the opening screen and above the rail. Used by
   * a stage, whose screen is the instrument and has no room beside it.
   */
  readonly band?: ReactNode;
  readonly panels?: readonly RailPanel[];
  readonly panelsLabel?: string;
  readonly controls?: ReactNode;
}) {
  return (
    <header className="masthead control-room" data-surface="control-room" data-route={route}>
      <div className="masthead-in">
        <div className="brandline">
          <Wordmark />
          <span className="cap">{eyebrow}</span>
          {topRight === undefined ? null : <div className="brandline-end">{topRight}</div>}
        </div>

        <div className="cr-hero" data-instrument-width={instrumentWidth}>
          {instrumentWidth === 'stage' ? (
            <div className="cr-field" data-instrument={route} aria-label={instrumentLabel}>
              {instrument}
              <span className="cr-veil" aria-hidden="true" />
            </div>
          ) : null}

          <div className="cr-hero-copy">
            <h1 className="display">{headline}</h1>
            {lede === undefined ? null : lede}
            {deck === undefined ? null : <p className="deck">{deck}</p>}
            {context === null ? null : <StatusStrip context={context} />}
            {controls === undefined ? null : <div className="controls">{controls}</div>}
          </div>

          {instrumentWidth === 'stage' ? null : (
            <div className="cr-field" data-instrument={route} aria-label={instrumentLabel}>
              {instrument}
            </div>
          )}

          {instrumentWidth === 'stage' ? (
            <span className="cr-cue" aria-hidden="true">
              Scroll
              <i />
            </span>
          ) : null}

          {stageFoot === undefined ? null : <div className="cr-foot">{stageFoot}</div>}
        </div>

        {band === undefined ? null : band}

        <PanelRail panels={panels} label={panelsLabel} />
      </div>
    </header>
  );
}
