import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { WEB_ROOT } from '../../scripts/lib/paths.ts';

/**
 * Accessibility foundations that live in the stylesheet.
 *
 * jsdom does not compute colour or media queries, so these are asserted from
 * the tokens and rules directly: contrast is computed from the brand hex
 * values, and focus and reduced-motion are asserted as rules that exist.
 *
 * Paths resolve from `WEB_ROOT` rather than from `import.meta.url`. Under the
 * jsdom environment the module URL is not a `file:` URL, so `fileURLToPath`
 * throws before a single assertion runs.
 */

const css = readFileSync(join(WEB_ROOT, 'app', 'globals.css'), 'utf8');
const tokens = readFileSync(join(WEB_ROOT, 'public', 'brand', 'tokens.css'), 'utf8');

function hexToRgb(hex: string): readonly [number, number, number] {
  const value = hex.replace('#', '');
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const channels = hexToRgb(hex).map((channel) => {
    const ratio = channel / 255;
    return ratio <= 0.03928 ? ratio / 12.92 : ((ratio + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (channels[0] as number)
    + 0.7152 * (channels[1] as number)
    + 0.0722 * (channels[2] as number);
}

function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

function token(name: string): string {
  const match = new RegExp('--' + name + ':\\s*(#[0-9A-Fa-f]{6})').exec(tokens);
  if (match === null) throw new Error('Token not found: ' + name);
  return match[1] as string;
}

describe('brand token contrast on the page ground', () => {
  const black = '#0A0A0A';
  const ground2 = '#111111';

  it('keeps primary ink well above AA', () => {
    expect(contrastRatio(token('aan-bone'), black)).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps secondary ink above AA for body text', () => {
    expect(contrastRatio(token('aan-bone-2'), black)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token('aan-bone-2'), ground2)).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps every evidence-state colour above AA on both grounds', () => {
    for (const name of ['aan-context', 'aan-unknown', 'aan-proof', 'aan-correction']) {
      expect(contrastRatio(token(name), black)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(token(name), ground2)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps the vermilion signal above the AA large-text threshold', () => {
    // Vermilion is the live-channel accent on mono state text and rules, never
    // body copy, so it is held to the 3:1 large-text and non-text threshold.
    expect(contrastRatio(token('aan-vermilion'), black)).toBeGreaterThanOrEqual(3);
  });
});

describe('interaction foundations', () => {
  it('defines one visible focus treatment', () => {
    expect(css).toMatch(/:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--aan-vermilion\)/);
  });

  it('never removes an outline without replacing it', () => {
    expect(css).not.toMatch(/outline:\s*(?:none|0)\s*;/);
  });

  it('resolves motion immediately under prefers-reduced-motion', () => {
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toMatch(/animation:\s*none\s*!important/);
    expect(css).toMatch(/transition:\s*none\s*!important/);
  });

  it('gives touch targets a 44px minimum on coarse pointers', () => {
    expect(css).toContain('@media (pointer: coarse)');
    expect(css).toMatch(/min-height:\s*44px/);
  });

  it('carries every evidence-state colour on a class that also carries a label', () => {
    for (const name of ['tag-proof', 'tag-unknown', 'tag-context', 'tag-correction']) {
      expect(css).toContain('.' + name);
    }
  });

  it('marks relationship classes by line style as well as colour', () => {
    expect(css).toMatch(/\.stroke-sample\[data-edge-class='context'\][^}]*border-top-style:\s*dashed/);
    expect(css).toMatch(/svg\.graph \.edge\[data-edge-class='context'\][^}]*stroke-dasharray/);
  });

  it('collapses to one column on narrow viewports', () => {
    expect(css).toContain('@media (width <= 719px)');
  });

  it('lets a measure tile shrink and wrap instead of overflowing its grid', () => {
    // The three-column .measures grid overflowed at 768px because a grid item
    // defaults to min-width: auto, so an unbroken reason code in .cap or .scope
    // set a min-content floor. The tile must be shrinkable, and its unbroken
    // text must wrap rather than be clipped or hidden.
    expect(css).toMatch(/\.measure \{[^}]*min-width:\s*0/);
    expect(css).toMatch(
      /\.measure \.scope,\s*\.measure \.why,\s*\.measure \.cap \{[^}]*overflow-wrap:\s*anywhere/,
    );
    expect(css).not.toMatch(/\.measure[^{]*\{[^}]*text-overflow:\s*ellipsis/);
  });

  it('keeps the trace diagram inside its column at 390px without clipping', () => {
    // The diagram overflowed the document at 390px: the shell and the svg took
    // their intrinsic min-content width, and the auto-layout table sized itself
    // to its longest unbroken cell despite overflow-wrap: anywhere. Each must be
    // allowed to shrink, and the fix must wrap rather than hide the text.
    expect(css).toMatch(/\.graph-shell \{[^}]*min-width:\s*0/);
    expect(css).toMatch(/\.graph-shell \{[^}]*max-width:\s*100%/);
    expect(css).toMatch(/svg\.graph \{[^}]*min-width:\s*0/);
    expect(css).toMatch(/svg\.graph \{[^}]*max-width:\s*100%/);
    expect(css).toMatch(/\.graph-table \{[^}]*table-layout:\s*fixed/);
    expect(css).toMatch(
      /\.graph-table th,\s*\.graph-table td \{[^}]*overflow-wrap:\s*anywhere/,
    );
    expect(css).not.toMatch(/\.graph[^{]*\{[^}]*overflow:\s*hidden/);
    expect(css).not.toMatch(/svg\.graph[^{]*\{[^}]*overflow:\s*hidden/);
    expect(css).not.toMatch(/\.graph[^{]*\{[^}]*text-overflow:\s*ellipsis/);
  });

  it('keeps claim text inside its column at 390px without clipping', () => {
    // With the diagram contained, the claim list still overflowed at 390px:
    // full observation ids in .claim > p set the grid's min-content width, so
    // the list items measured wider than the viewport. The grid content must be
    // allowed to shrink and the ids must wrap rather than be hidden.
    expect(css).toMatch(/\.claims \{[^}]*min-width:\s*0/);
    expect(css).toMatch(/\.claim \{[^}]*min-width:\s*0/);
    expect(css).toMatch(
      /\.claim > p,\s*\.disclosure-body \{[^}]*min-width:\s*0/,
    );
    expect(css).toMatch(
      /\.claim > p,\s*\.disclosure-body \{[^}]*overflow-wrap:\s*anywhere/,
    );
    expect(css).not.toMatch(/\.claim[^{]*\{[^}]*overflow:\s*hidden/);
    expect(css).not.toMatch(/\.claim[^{]*\{[^}]*text-overflow:\s*ellipsis/);
    expect(css).not.toMatch(/\.disclosure-body[^{]*\{[^}]*overflow:\s*hidden/);
  });

  it('keeps the control room inside the viewport at 390, 768 and 1440', () => {
    // The dashboard is the widest thing this package draws: a display numeral,
    // a field of cells and three charts in one view. Every track it uses has to
    // be allowed to shrink, and its unbroken text has to wrap rather than push
    // the document wider than the screen.
    expect(css).toMatch(/\.cr-hero \{[^}]*grid-template-columns:\s*minmax\(0, 7fr\) minmax\(0, 5fr\)/);
    for (const rule of ['.cr-hero', '.cr-field', '.cell-field', '.panel', '.bar-row', '.chart']) {
      expect(css).toMatch(new RegExp('\\' + rule + ' \\{[^}]*min-width:\\s*0'));
    }
    expect(css).toMatch(/\.panel-rail \{[^}]*grid-template-columns:\s*repeat\(4, minmax\(0, 1fr\)\)/);
    expect(css).toMatch(/\.dashboard-grid \{[^}]*grid-template-columns:\s*repeat\(3, minmax\(0, 1fr\)\)/);
    // 768px: the hero stops being two columns and the rail and charts halve.
    expect(css).toMatch(/@media \(width <= 1099px\) \{[^@]*\.cr-hero \{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
    // 390px: one column, and the field keeps a legible cell by wrapping.
    expect(css).toMatch(/@media \(width <= 719px\) \{[^@]*\.panel-rail,\s*\.dashboard-grid \{[^}]*grid-template-columns:\s*1fr/);
    expect(css).toMatch(/\.cell-field \{[^}]*grid-template-columns:\s*repeat\(auto-fill, minmax\(1[46]px, 1fr\)\)/);
    // The instrument's cell grid and an intake form field must never share a
    // class: the form inherited the 16px column track and every label broke
    // one word per line on a deployment with intake configured.
    expect(css).not.toMatch(/\n\.field \{/);
    expect(css).not.toMatch(/\.(?:cr-hero|panel|chart|bar-row)[^{]*\{[^}]*text-overflow:\s*ellipsis/);
  });

  it('keeps the register table inside the viewport at 390px', () => {
    // /network measured 576px wide at 390px. The table already scrolled
    // sideways on its own, but it was not positioned, so the absolutely
    // positioned .sr-only text in its cells resolved against the page rather
    // than against the scroller, escaped its clip and widened the document.
    // The scroller and the position have to be declared together.
    expect(css).toMatch(
      /@media \(width <= 719px\) \{[^@]*\.aan-table \{[^}]*position:\s*relative;[^}]*overflow-x:\s*auto/,
    );
  });

  it('marks every field cell state by shape as well as by colour', () => {
    // A cell no Observation names is drawn as a dashed outline rather than as a
    // paler fill, so the three states are told apart with no colour at all. The
    // count of each state is printed beside its key entry either way.
    expect(css).toMatch(/\.cell\[data-observed='none'\] \{[^}]*border-style:\s*dashed/);
    expect(css).toMatch(/\.field-key li\[data-observed='none'\] \.key-cell \{[^}]*border-style:\s*dashed/);
  });
});
