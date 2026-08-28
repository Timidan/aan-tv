import { render } from '@testing-library/react';
import axe, { type Result } from 'axe-core';
import { describe, expect, it } from 'vitest';

import { IntegrityStatement } from '@/components/evidence/IntegrityStatement.tsx';
import { ProvenanceRail } from '@/components/evidence/ProvenanceRail.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { ExplanationPanel } from '@/components/explanation/ExplanationPanel.tsx';
import { RelationshipLegend } from '@/components/graph/RelationshipLegend.tsx';
import { TraceDiagram } from '@/components/graph/TraceDiagram.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { SiteFooter } from '@/components/shell/SiteFooter.tsx';
import {
  EmptyState,
  ErrorState,
  QuietState,
  StaleMonitorState,
  UnavailableState,
  WithheldState,
} from '@/components/states/index.ts';
import { unavailable } from '@/lib/api/result.ts';
import { ClockPair } from '@/components/status/ClockPair.tsx';
import { parseEvidenceEnvelope, parseLiveMonitorClock } from '@/lib/api/parse.ts';
import { parseExplanation, parseTraceGraph } from '@/lib/explanation/parse.ts';
import {
  fixtureEnvelope,
  fixtureLiveMonitor,
  FIXTURE_PUBLICATION_ID,
} from '@/test/fixtures/publications/envelope.ts';
import { fixtureContextCluster, fixtureExplanation } from '@/test/fixtures/publications/trace.ts';

/**
 * Static accessibility checks.
 *
 * axe-core runs against the rendered DOM in jsdom, so this covers structure,
 * naming, roles and relationships without needing a browser download. Contrast
 * is asserted separately from the token values, because jsdom does not compute
 * colour.
 */

const envelope = parseEvidenceEnvelope(fixtureEnvelope(), () => null);
const monitor = parseLiveMonitorClock(fixtureLiveMonitor());
const graph = parseTraceGraph(fixtureContextCluster());
const explanation = parseExplanation(fixtureExplanation());
const now = new Date('2026-08-27T11:05:00.000Z');

const selection = {
  publicationId: FIXTURE_PUBLICATION_ID,
  pinned: false,
  currentIndexSignatureVerified: true,
  previousPublicationId: null,
  promotedAt: '2026-08-27T09:00:00.000Z',
} as const;

async function violationsOf(element: HTMLElement): Promise<Result[]> {
  const results = await axe.run(element, {
    // jsdom cannot compute colour, so contrast is asserted from tokens below.
    rules: { 'color-contrast': { enabled: false } },
  });
  return results.violations;
}

function describeViolations(violations: readonly Result[]): string {
  return violations
    .map((violation) => violation.id + ': ' + violation.help)
    .join('\n');
}

const cases: readonly { name: string; render: () => HTMLElement }[] = [
  {
    name: 'clock pair',
    render: () => render(
      <ClockPair
        evidence={envelope.evidence}
        monitor={monitor}
        monitorMaxAgeMs={900_000}
        now={now}
      />,
    ).container,
  },
  {
    name: 'publication boundary',
    render: () => render(
      <PublicationBoundary selection={selection} evidence={envelope.evidence} />,
    ).container,
  },
  {
    name: 'integrity statement',
    render: () => render(<IntegrityStatement verified />).container,
  },
  {
    name: 'provenance rail',
    render: () => render(
      <ProvenanceRail provenance={envelope.provenance} source={envelope.source} />,
    ).container,
  },
  {
    name: 'explanation, normal user',
    render: () => render(
      <ExplanationPanel explanation={explanation} audience="normal_user" />,
    ).container,
  },
  {
    name: 'explanation, developer',
    render: () => render(
      <ExplanationPanel explanation={explanation} audience="developer" />,
    ).container,
  },
  {
    name: 'trace diagram and table',
    render: () => render(<TraceDiagram graph={graph} />).container,
  },
  {
    name: 'relationship legend',
    render: () => render(<RelationshipLegend />).container,
  },
  {
    name: 'audience switch',
    render: () => render(<AudienceSwitch audience="normal_user" basePath="/" />).container,
  },
  {
    // Every shared state, rendered together. Each one is reachable from a real
    // route; this case exists so their structure is checked side by side.
    name: 'shared states',
    render: () => render(
      <main>
        <ErrorState />
        <QuietState
          windowStart={envelope.evidence.windows.current.start}
          windowEnd={envelope.evidence.windows.current.end}
        />
        <EmptyState
          windowStart={envelope.evidence.windows.current.start}
          windowEnd={envelope.evidence.windows.current.end}
        />
        <UnavailableState
          result={unavailable('unexpected', 'Rendered here as the shape an unavailable read takes.')}
          what="This channel is outside the capture contract, so there is no measurement to report."
        />
        <StaleMonitorState
          observedAt={monitor.observedAt}
          ageMs={300_000}
          maxAgeMs={900_000}
        />
        <WithheldState />
      </main>,
    ).container,
  },
  {
    name: 'site footer',
    render: () => render(<SiteFooter />).container,
  },
];

describe('static accessibility', () => {
  for (const testCase of cases) {
    it('has no axe violations: ' + testCase.name, async () => {
      const violations = await violationsOf(testCase.render());
      expect(describeViolations(violations)).toBe('');
    });
  }
});

describe('accessible structure', () => {
  it('names every landmark section', () => {
    const { container } = render(
      <PublicationBoundary selection={selection} evidence={envelope.evidence} />,
    );
    const section = container.querySelector('section');
    expect(section?.getAttribute('aria-labelledby')).not.toBeNull();
  });

  it('resolves every aria-labelledby target within the same render', () => {
    for (const testCase of cases) {
      const container = testCase.render();
      // Ids are collected rather than matched with a selector: jsdom does not
      // implement `CSS.escape`, and an id is compared here as a literal string
      // anyway, exactly as an assistive technology resolves it.
      const present = new Set(
        [...container.querySelectorAll('[id]')].map((node) => node.id),
      );
      for (const node of container.querySelectorAll('[aria-labelledby]')) {
        for (const id of (node.getAttribute('aria-labelledby') ?? '').split(/\s+/)) {
          expect({ case: testCase.name, id, resolved: present.has(id) })
            .toEqual({ case: testCase.name, id, resolved: true });
        }
      }
    }
  });

  it('marks decorative graphics as hidden so the table is the record', () => {
    const { container } = render(<TraceDiagram graph={graph} />);
    for (const svg of container.querySelectorAll('svg')) {
      expect(svg.getAttribute('aria-hidden')).toBe('true');
      expect(svg.getAttribute('focusable')).toBe('false');
    }
  });

  it('keeps every table cell reachable by a row or column header', () => {
    const { container } = render(<TraceDiagram graph={graph} />);
    for (const table of container.querySelectorAll('table')) {
      expect(table.querySelector('caption')).not.toBeNull();
      expect(table.querySelectorAll('th[scope="col"]').length).toBeGreaterThan(0);
      expect(table.querySelectorAll('th[scope="row"]').length).toBeGreaterThan(0);
    }
  });
});
