import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { WEB_ROOT } from '../../scripts/lib/paths.ts';

/**
 * Responsive containment for the landing page.
 *
 * At 390px the landing overflowed the viewport horizontally. The cause was a
 * CSS grid one: a track written as `1fr` is `minmax(auto, 1fr)`, so the track
 * can never be narrower than its content's min-content width. The editorial
 * plate and the evidence sample both carry unbreakable runs — identifiers and
 * a long JSON key — so their tracks pushed the row wider than the screen.
 *
 * jsdom computes no layout and no media queries, so this is asserted from the
 * stylesheet: every flexible track in the roll-call sheet is written as
 * `minmax(0, 1fr)`, and the evidence sample wraps rather than earning a
 * sideways scroller that would hide part of the record.
 */

const css = readFileSync(join(WEB_ROOT, 'app', 'roll-call.css'), 'utf8');

function tracksIn(declaration: string): readonly string[] {
  return declaration
    .replace(/minmax\([^)]*\)/g, 'minmax')
    .replace(/repeat\(\s*\d+\s*,\s*/g, '')
    .replace(/[()]/g, ' ')
    .split(/\s+/)
    .filter((track) => track.length > 0);
}

describe('roll-call responsive containment', () => {
  it('writes every flexible grid track so it may shrink below its content', () => {
    const declarations = [...css.matchAll(/grid-template-columns:([^;]+);/g)]
      .map((match) => (match[1] as string).trim());

    expect(declarations.length).toBeGreaterThan(0);
    for (const declaration of declarations) {
      for (const track of tracksIn(declaration)) {
        expect(track, declaration).not.toBe('1fr');
      }
    }
  });

  it('wraps the evidence sample instead of scrolling it sideways', () => {
    const rule = /\.roll-call pre \{([^}]+)\}/.exec(css)?.[1] ?? '';

    expect(rule).toContain('white-space: pre-wrap');
    expect(rule).toContain('overflow-wrap: anywhere');
    expect(rule).not.toContain('overflow-x');
  });

  it('shortens the masthead state at the narrowest width without clipping it', () => {
    const narrow = /@media \(width <= 560px\) \{([\s\S]+?)\n\}/.exec(css)?.[1] ?? '';

    // The state line may shrink and wrap rather than run past the viewport.
    const end = /\.rc-nav-end \{([^}]+)\}/.exec(narrow)?.[1] ?? '';
    expect(end).toContain('min-width: 0');
    expect(end).toContain('white-space: normal');

    // The long wording leaves the picture but stays in the accessibility tree.
    const long = /\.rc-nav-long \{([^}]+)\}/.exec(narrow)?.[1] ?? '';
    expect(long).toContain('clip-path: inset(50%)');
    expect(long).not.toContain('display: none');

    // The abbreviation is shown only here, and hidden everywhere else.
    expect(narrow).toContain('.rc-nav-short {\n    display: inline;');
    expect(/\.rc-nav-short \{\n {2}display: none;\n\}/.test(css)).toBe(true);
  });

  it('resolves the arena to a readable page when the scrubber never runs', () => {
    // With no script, under reduced motion, or when the photograph does not
    // load, nothing advances the pin and nothing hides a layer. The scrub places
    // all five layers by hand into one screen, so left as they are they would be
    // drawn over each other and held there for the whole 420vh the scrub
    // travels. Returning them to the flow is the only thing that resolves both.
    const off = "\\.rc-stage:not\\(\\[data-scrub='on'\\]\\)";
    const rule = (selector: string) =>
      new RegExp(off + selector + ' \\{([^}]+)\\}').exec(css)?.[1] ?? '';

    expect(rule('')).toContain('height: auto');
    expect(rule(' \\.rc-pin')).toContain('height: auto');
    expect(rule(' \\.rc-layer')).toContain('position: relative');
    expect(rule(' \\.rc-layer')).toContain('grid-template-columns: minmax(0, 1fr)');
    expect(rule(' \\.rc-layer')).toContain('min-width: 0');
    expect(rule(' \\.rc-layer > \\*')).toContain('position: static');
    expect(rule(' \\.rc-layer > \\*')).toContain('min-width: 0');
    expect(rule(' \\.rc-tag \\.rc-ev')).toContain('white-space: normal');
    expect(rule(' \\.rc-tag \\.rc-ev')).toContain('overflow-wrap: anywhere');
  });

  it('stacks the editorial and correction desks at the narrowest width', () => {
    const narrow = /@media \(width <= 560px\) \{([\s\S]+?)\n\}/.exec(css)?.[1] ?? '';

    expect(narrow).toContain('.rc-ed {');
    expect(narrow).toContain('.rc-desk .rc-in {');
  });
});
