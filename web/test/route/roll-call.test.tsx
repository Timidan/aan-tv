import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import HomePage from '@/app/page.tsx';
import {
  fixtureCorrection,
  fixtureEvent,
  fixtureNetworkCounts,
  fixtureProgram,
} from '@/test/fixtures/publications/records.ts';
import { fixtureEnvelope } from '@/test/fixtures/publications/envelope.ts';
import { stubReadInterface } from '@/test/fixtures/publications/server.ts';
import { readableInstant } from '@/lib/format/time.ts';

/**
 * Home is the roll call, and it is the prototype.
 *
 * `design/ui/roll-call-a2-control-room.html` is the landing page's
 * specification. This file holds the identity of that page on `/`: the one
 * display line it opens with, the arena it draws it over, the folds under it,
 * and the fact that every figure on it is read rather than carried across from
 * the prototype's sample data.
 *
 * It also holds the two things the port must never become. It must not go back
 * to a text masthead, and it must not go back to the dashboard reinterpretation
 * that replaced the prototype the first time: no register grid, no rail of
 * panels, no wall of tiles above the fold.
 */

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function search(params: Readonly<Record<string, string>> = {}) {
  return Promise.resolve(params as Record<string, string | string[] | undefined>);
}

/**
 * The register the signed Publication actually carries: ninety-seven declared
 * applications and no Observation inside the current window naming any of them.
 *
 * The default fixture is a three-row miniature, which cannot show the thing
 * that matters most about this page — that a full register and a completely
 * quiet window are drawn together, at full scale, without either one being
 * softened into the other.
 */
const QUIET_REGISTER_SIZE = 97;

function quietRegisterPrograms(): unknown {
  const programs = Array.from({ length: QUIET_REGISTER_SIZE }, (_unused, index) => {
    const programId = '0x' + String(index + 1).padStart(64, '0');
    return fixtureProgram(programId, 'register-' + String(index + 1).padStart(2, '0'), 0);
  });
  return fixtureEnvelope({ items: programs, next_cursor: null });
}

function quietRegisterCounts(): unknown {
  return fixtureEnvelope({
    ...fixtureNetworkCounts(),
    registered_program_count: QUIET_REGISTER_SIZE,
  });
}

async function renderHome(overrides: Record<string, unknown> = {}) {
  stubReadInterface(overrides as Parameters<typeof stubReadInterface>[0]);
  return render(await HomePage({ searchParams: search() }));
}

async function renderQuietRegister(extra: Record<string, unknown> = {}) {
  return renderHome({
    '/v1/network': quietRegisterCounts(),
    '/v1/programs': quietRegisterPrograms(),
    '/v1/events': fixtureEnvelope({ items: [], next_cursor: null }),
    ...extra,
  });
}

describe('the page the prototype specifies', () => {
  it('opens with the one display line, and with nothing above it', async () => {
    const { container } = await renderHome();
    const headings = container.querySelectorAll('h1');
    expect(headings).toHaveLength(1);
    expect(headings[0]?.className).toContain('rc-h1');
    expect((headings[0]?.textContent ?? '').replace(/\s+/g, ' ').trim())
      .toBe('Someone has to call the room.');
  });

  it('draws the arena the line is set over', async () => {
    const { container } = await renderHome();
    const stage = container.querySelector('section.rc-stage');
    expect(stage).not.toBeNull();
    // The pinned panorama, its canvas, its veil and the layers set over it.
    expect(stage?.querySelector('.rc-pin canvas.rc-photo')).not.toBeNull();
    expect(stage?.querySelector('.rc-pin .rc-veil')).not.toBeNull();
    expect(stage?.querySelector('.rc-layer')).not.toBeNull();
    // The photograph is decoration and never reaches assistive technology.
    expect(stage?.querySelector('canvas')?.getAttribute('aria-hidden')).toBe('true');
    expect(container.textContent).toContain('NASA Goddard, CC BY 2.0');
  });

  it('carries every scrubbed layer the prototype names', async () => {
    const { container } = await renderHome();
    const layers = [...container.querySelectorAll('[data-layer]')]
      .map((node) => node.getAttribute('data-layer'));
    expect(layers).toEqual(['headline', 'deck', 'register', 'named', 'cue', 'tape']);
  });

  it('keeps the top bar minimal and puts the surfaces in the foot', async () => {
    const { container } = await renderHome();
    const bar = container.querySelector('nav.rc-nav');
    expect(bar).not.toBeNull();
    // The wordmark is Home; beside it stand the four primary sections and
    // nothing else. They address the record rather than scrolling this page,
    // and no evidence or method surface is named up here.
    expect([...bar!.querySelectorAll('a')].map((a) => a.getAttribute('href')))
      .toEqual(['/', '/agents', '/interactions', '/programs', '/network']);
    // The complete list of surfaces is in the foot, not in the opening screen.
    expect(container.querySelector('header.masthead')).toBeNull();
    expect(container.querySelector('footer.rc-foot .site-nav')).not.toBeNull();
  });

  it('renders the folds below the arena, in the prototype’s order', async () => {
    const { container } = await renderHome();
    const folds = [...container.querySelectorAll('main#main > section')]
      .map((node) => node.className.replace('rc-fold ', ''));
    // The prototype's six folds, in its order, and one appendix after the last
    // of them: the record the whole page was read from, which is the quietest
    // fold on it and can only ever be the final one.
    expect(folds).toEqual([
      'rc-stage',
      'rc-strip',
      'rc-metrics',
      'rc-states',
      'rc-latest',
      'rc-four',
      'rc-band',
      'rc-desk',
      'rc-ledger',
    ]);
    expect(folds.at(-1)).toBe('rc-ledger');
    // Nothing in the appendix is a display line or a headline reading.
    const ledger = container.querySelector('section.rc-ledger');
    expect(ledger?.querySelector('h1, .rc-h1, .rc-register-n, .rc-zero')).toBeNull();
    // The prototype's in-page navigation targets exist and are reachable.
    for (const id of ['standard', 'edition', 'feed']) {
      expect(container.querySelector('#' + id)).not.toBeNull();
    }
  });
});

describe('the readings on it are read', () => {
  it('states the register and the quiet window from the Publication', async () => {
    const { container } = await renderQuietRegister();
    const register = container.querySelector('[data-layer="register"]');
    expect(register?.querySelector('.rc-register-n')?.textContent)
      .toBe(String(QUIET_REGISTER_SIZE));
    // Nothing was observed inside the current window, and the page says the
    // zero at display scale rather than softening it or leaving it out.
    expect(container.querySelector('[data-layer="named"]')?.textContent)
      .toContain('/ 0 named');
  });

  it('draws one mark for every registered application, quiet ones included', async () => {
    const { container } = await renderQuietRegister();
    expect(container.querySelector('section.rc-states')?.textContent)
      .toContain('Named in neither');
    const counts = [...container.querySelectorAll('.rc-st .rc-n b')]
      .map((node) => node.textContent);
    // Named this window, named last window, named in neither, on the register.
    expect(counts).toEqual(['0', '0', String(QUIET_REGISTER_SIZE), String(QUIET_REGISTER_SIZE)]);
  });

  it('draws the quiet window as a measured zero rather than as four channels', async () => {
    const { container } = await renderQuietRegister();
    const quiet = container.querySelector('.rc-four .rc-quiet');
    expect(quiet).not.toBeNull();
    expect(quiet?.querySelector('.rc-zero')?.textContent).toBe('0');
    expect(quiet?.textContent).toContain('no Observation names a registered program');
    expect(container.querySelector('.rc-card')).toBeNull();
  });

  it('lists the register with the named applications first', async () => {
    const { container } = await renderHome();
    const rows = [...container.querySelectorAll('.rc-four tbody tr')];
    expect(rows.length).toBeGreaterThan(0);
    // The applications an Observation names come first, in Publication order;
    // the row header is the application, and its full identifier is read out.
    expect(rows[0]?.querySelector('th[scope="row"] .rc-app')?.textContent).toContain('fixture-alpha');
    expect(rows[0]?.getAttribute('data-observed')).toBe('current');
    expect(container.querySelector('.rc-four tbody .sr-only')?.textContent)
      .toContain('Program identifier');
    for (const table of container.querySelectorAll('.rc-latest .rc-table, .rc-four .rc-table')) {
      expect(table.getAttribute('tabindex')).toBe('0');
    }
    // Every row carries the declared status beside the observed counts, apart.
    for (const row of rows) expect(row.querySelectorAll('td').length).toBe(5);
  });

  it('reads the Edition, the correction and the sample from the Publication', async () => {
    const { container } = await renderHome();
    expect(container.querySelector('.rc-band')?.textContent).toContain('A fixture Edition');
    expect(container.querySelector('.rc-band')?.textContent).toContain('Fixture Approver');
    expect(container.querySelector('.rc-desk')?.textContent)
      .toContain('A fixture correction');
    // The interface sample is composed from values this Publication carries.
    expect(container.querySelector('.rc-band pre')?.textContent).toContain('fixture-alpha');
  });

  it('states one page of corrections as a floor rather than as a total', async () => {
    // The page reads corrections once, without a limit, and prints how many it
    // carries. A cursor means the interface holds at least one more page, so
    // what the read returned is a floor and printing it plain would be a count
    // of the whole record that nobody made.
    const { container } = await renderHome({
      '/v1/corrections': fixtureEnvelope({
        items: [fixtureCorrection()],
        next_cursor: 'the-next-page',
      }),
    });
    expect(container.querySelector('.rc-band .rc-fix')?.textContent)
      .toContain('1+ corrections carried');
    expect(container.querySelector('.rc-desk')?.textContent)
      .toContain('First shown · additional corrections carried');
  });

  it('states the monitor, not a counter that rises while a reader watches', async () => {
    const { container } = await renderHome();
    const end = container.querySelector('.rc-nav-end');
    expect(end?.getAttribute('data-state')).toBe('quiet');
    expect(end?.textContent).toContain('Monitor: Healthy, quiet');
    expect(end?.textContent).toContain('evidence through block');
  });

  it('carries a narrow-width abbreviation of the state without shortening it', async () => {
    const { container } = await renderHome();
    const end = container.querySelector('.rc-nav-end');

    // The wording a screen reader meets stays whole at every width.
    for (const long of end?.querySelectorAll('.rc-nav-long') ?? []) {
      expect(long.getAttribute('aria-hidden')).toBeNull();
    }
    expect([...(end?.querySelectorAll('.rc-nav-long') ?? [])].map((n) => n.textContent))
      .toEqual(['Monitor: ', ' · evidence through block ']);

    // The sighted-only stand-in is not spoken, and keeps the cutoff with it.
    const short = end?.querySelector('.rc-nav-short');
    expect(short?.getAttribute('aria-hidden')).toBe('true');
    expect(short?.textContent).toBe(' · block ');
    expect(end?.querySelector('.rc-mono')?.textContent).not.toBe('');
  });
});

describe('a read that produced nothing', () => {
  it('says which read it was rather than printing a zero', async () => {
    const { container } = await renderHome({ '/v1/network': null, '/v1/programs': null });
    expect(container.textContent).toContain('Network counts not read');
    expect(container.textContent).toContain('Programs not read');
    // A register that was not read says so where the count would stand. A
    // dash is not a reading, and it is not the same fact as a measured zero.
    expect(container.querySelector('.rc-register-n')?.textContent).toBe('not read');
    expect(container.querySelector('.rc-register-n')?.getAttribute('data-read')).toBe('no');
    expect(container.querySelector('.rc-st .rc-n b')?.textContent).toBe('Not read');
    expect(container.querySelector('.rc-four .rc-quiet')).toBeNull();
    expect(container.querySelector('.rc-four .rc-empty')?.textContent).toContain('not read');
    expect(container.querySelector('.rc-kpi')).not.toBeNull();
  });

  it('reads nothing at all when no Publication can be selected', async () => {
    const { container } = await renderHome({ '/v1/publications/current': null });
    expect(container.textContent).toContain('No Publication selected');
    expect(container.querySelector('a.rc-card')).toBeNull();
    expect(container.querySelector('.rc-band pre')).toBeNull();
  });

  it('states a quiet feed on the arena instead of an invented event', async () => {
    const { container } = await renderHome({
      '/v1/events': fixtureEnvelope({ items: [], next_cursor: null }),
    });
    expect(container.querySelector('[data-layer="tape"]')?.textContent)
      .toContain('No event inside this Publication');
    expect(container.querySelector('.rc-latest table')).toBeNull();
    expect(container.querySelector('.rc-latest')?.textContent)
      .toContain('No event in this Publication');
  });

  it('puts the newest real event on the arena with its own exact time', async () => {
    const event = fixtureEvent();
    const { container } = await renderHome({
      '/v1/events': fixtureEnvelope({ items: [event], next_cursor: null }),
    });
    const line = container.querySelector('[data-layer="tape"]')?.textContent ?? '';
    // The instant is set for reading, and it stays absolute: a Publication is
    // immutable, so a phrase that ages would drift away from the evidence.
    expect(line).toContain(readableInstant(String(event.occurred_at)));
    expect(line).toContain('Messaged');
    expect(line).not.toMatch(/ago|live|just now/i);
    expect(container.querySelector('.rc-latest table')).not.toBeNull();
  });

  it('names the newest event in the opening screen, before any scroll', async () => {
    const event = fixtureEvent();
    const { container } = await renderHome({
      '/v1/events': fixtureEnvelope({ items: [event], next_cursor: null }),
    });
    // The first moderated reader needed about three scrolls to reach an event.
    // The newest one is now a link in the layer that is drawn on arrival.
    const lead = container.querySelector('[data-layer="headline"] a.rc-newest');
    expect(lead).not.toBeNull();
    expect(lead?.getAttribute('href')).toBe('/interactions/' + String(event.event_id));
    expect(lead?.textContent).toContain(readableInstant(String(event.occurred_at)));
    // The exact ISO value stays in the machine-readable attribute.
    expect(lead?.querySelector('time')?.getAttribute('datetime'))
      .toBe(String(event.occurred_at));
  });
});

describe('what this landing must never become again', () => {
  it('does not open with the rejected register wall', async () => {
    const { container } = await renderHome();
    expect((container.textContent ?? '').toUpperCase())
      .not.toContain('THE WHOLE REGISTER ON ONE WALL');
  });

  it('does not reinstate the dashboard reinterpretation it replaced', async () => {
    const { container } = await renderHome();
    // The Control Room header, its two numerals, its cell field and its rail of
    // panels were the reinterpretation. None of them belongs on this page.
    expect(container.querySelector('header.masthead.control-room')).toBeNull();
    expect(container.querySelector('.numerals')).toBeNull();
    expect(container.querySelector('ul.field li.cell')).toBeNull();
    expect(container.querySelector('.panel-rail')).toBeNull();
    expect(container.querySelector('figure.chart')).toBeNull();
  });

  it('puts no prose between the top of the page and the display line', async () => {
    const { container } = await renderHome();
    expect(firstPrintingElement(container.querySelector('.rc-copy'))?.tagName).toBe('H1');
  });

  it('names its subject in the opening screen, under the display line', async () => {
    // A reader who never scrolls used to be shown a slogan and nothing else.
    // The sentence shares the headline's layer, so it is on screen at rest.
    const { container } = await renderHome();
    const lead = container.querySelector('.rc-copy [data-layer="headline"]');
    expect(lead?.querySelector('h1')).not.toBeNull();
    expect(lead?.textContent).toContain('An independent public record');
    expect(lead?.textContent).toContain('Not an official Vara product');
  });
});

/**
 * The first element in a subtree that prints text of its own.
 *
 * A layer wrapper contains its children's text but writes none itself, so the
 * rule "nothing is printed above the display line" is asked of the elements
 * that actually print rather than of the first child element.
 */
function firstPrintingElement(root: Element | null): Element | undefined {
  return Array.from(root?.querySelectorAll('*') ?? []).find((element) =>
    Array.from(element.childNodes).some((node) =>
      node.nodeType === 3 && (node.textContent ?? '').trim() !== ''));
}
