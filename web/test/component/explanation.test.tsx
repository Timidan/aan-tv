import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ExplanationPanel } from '@/components/explanation/ExplanationPanel.tsx';
import { RelationshipLegend } from '@/components/graph/RelationshipLegend.tsx';
import { TraceDiagram } from '@/components/graph/TraceDiagram.tsx';
import { TraceTable } from '@/components/graph/TraceTable.tsx';
import { StructureIndex } from '@/components/interaction/StructureIndex.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import { parseExplanation, parseTraceGraph } from '@/lib/explanation/parse.ts';
import {
  fixtureClusterExplanation,
  fixtureContextCluster,
  fixtureExplanation,
  fixtureSummarySentence,
} from '@/test/fixtures/publications/trace.ts';

const graph = parseTraceGraph(fixtureContextCluster());
const explanation = parseExplanation(fixtureExplanation());
const clusterExplanation = parseExplanation(fixtureClusterExplanation());

describe('explanation projections', () => {
  it('gives both audiences the same summary claim', () => {
    const normal = render(
      <ExplanationPanel explanation={explanation} audience="normal_user" />,
    );
    const developer = render(
      <ExplanationPanel explanation={explanation} audience="developer" />,
    );
    const claim = fixtureSummarySentence('fan_out');
    expect(normal.container.textContent).toContain(claim);
    expect(developer.container.textContent).toContain(claim);
  });

  it('gives the developer projection more sections, not different claims', () => {
    const normalSections = explanation.views.normal_user.sections.map((s) => s.name);
    const developerSections = explanation.views.developer.sections.map((s) => s.name);
    expect(developerSections.length).toBeGreaterThan(normalSections.length);
    for (const name of normalSections) expect(developerSections).toContain(name);
  });

  it('shows limitations without requiring a disclosure to be opened', () => {
    render(<ExplanationPanel explanation={clusterExplanation} audience="normal_user" />);
    expect(screen.getByText('Limits of this account')).toBeDefined();
    expect(
      screen.getAllByText(/records proximity under the reviewed rule, not verified lineage/).length,
    ).toBeGreaterThan(0);
  });

  it('reaches evidence through one disclosure per sentence', () => {
    const { container } = render(
      <ExplanationPanel explanation={explanation} audience="normal_user" />,
    );
    const disclosures = container.querySelectorAll('details.disclosure');
    expect(disclosures.length).toBeGreaterThan(0);
    expect(container.querySelectorAll('details.disclosure summary').length)
      .toBe(disclosures.length);
  });

  /**
   * One claim, one anchor.
   *
   * A projection restates a claim: the fixture's first claim appears in the
   * summary and again under unknowns, and the developer projection restates it
   * a third time under technical. Every restatement is a real sentence and is
   * rendered, but only one of them may carry the claim's anchor, because that
   * anchor is what the structure index above sends a reader to.
   */
  for (const audience of ['normal_user', 'developer'] as const) {
    it('gives every rendered sentence its own id: ' + audience, () => {
      const { container } = render(
        <ExplanationPanel explanation={explanation} audience={audience} />,
      );
      const ids = [...container.querySelectorAll('li.claim')].map((node) => node.id);
      expect(ids.length).toBeGreaterThan(explanation.claims.length);
      expect(ids.filter((id) => id === '')).toEqual([]);
      expect([...new Set(ids)].length).toBe(ids.length);
    });

    it('anchors each claim to the first place it is stated: ' + audience, () => {
      const { container } = render(
        <ExplanationPanel explanation={explanation} audience={audience} />,
      );
      const view = explanation.views[audience];
      const rendered = [...container.querySelectorAll('li.claim')];
      const stated = view.sections.flatMap((section) => section.sentences);
      expect(rendered.length).toBe(stated.length);

      const firstStatementOf = new Map<string, number>();
      stated.forEach((sentence, index) => {
        if (!firstStatementOf.has(sentence.claimId)) {
          firstStatementOf.set(sentence.claimId, index);
        }
      });

      for (const [claimId, index] of firstStatementOf) {
        const anchored = rendered.filter((node) => node.id === domId('claim', claimId));
        expect({ claimId, count: anchored.length })
          .toEqual({ claimId, count: 1 });
        expect(anchored[0]).toBe(rendered[index]);
        expect(anchored[0]?.textContent).toContain(stated[index]?.text);
      }
    });
  }

  it('sends every structure-index link to a sentence that exists exactly once', () => {
    const { container } = render(
      <>
        <StructureIndex explanation={explanation} />
        <ExplanationPanel explanation={explanation} audience="normal_user" />
      </>,
    );
    const links = [...container.querySelectorAll('a[href^="#aan-claim-"]')];
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      const target = (link.getAttribute('href') ?? '').slice(1);
      const matches = [...container.querySelectorAll('[id]')].filter((n) => n.id === target);
      expect({ target, matches: matches.length }).toEqual({ target, matches: 1 });
      expect(matches[0]?.className).toContain('claim');
    }
  });

  it('marks registry text as quoted source data rather than product wording', () => {
    render(<ExplanationPanel explanation={explanation} audience="normal_user" />);
    expect(screen.getAllByText(/Written by the registrant, not by AAN-TV/).length)
      .toBeGreaterThan(0);
  });

  it('introduces a context cluster as a grouping, not a trace', () => {
    render(<ExplanationPanel explanation={clusterExplanation} audience="normal_user" />);
    expect(screen.getByText(/No verified relationship links these records/)).toBeDefined();
  });

  it('introduces an observed trace as built from what the source rows name', () => {
    render(<ExplanationPanel explanation={explanation} audience="normal_user" />);
    expect(screen.getByText(/Built only from participants the source rows name directly/))
      .toBeDefined();
  });
});

describe('relationship classes', () => {
  it('marks each class with a word and a line style, not only colour', () => {
    render(<RelationshipLegend />);
    for (const marker of ['solid line', 'plain line', 'dashed line']) {
      expect(screen.getByText(marker)).toBeDefined();
    }
  });

  it('states that context is not causality', () => {
    render(<RelationshipLegend />);
    expect(screen.getByText(/is not a verified relationship and is not causality/)).toBeDefined();
  });

  it('states that a queued message is not an outcome', () => {
    render(<RelationshipLegend />);
    expect(screen.getByText(/not a reply, an outcome, a payment or a completed action/))
      .toBeDefined();
  });
});

describe('trace presentation', () => {
  it('carries the whole graph in tables', () => {
    render(<TraceTable graph={graph} />);
    expect(screen.getByText('Participants')).toBeDefined();
    expect(screen.getByText('Relationships')).toBeDefined();
    expect(screen.getAllByText('Unresolved participant').length).toBeGreaterThan(0);
  });

  it('hides the diagram from assistive technology because the table carries it', () => {
    const { container } = render(<TraceDiagram graph={graph} />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelectorAll('table').length).toBe(2);
  });

  it('marks each drawn relationship with its class', () => {
    const { container } = render(<TraceDiagram graph={graph} />);
    const classes = [...container.querySelectorAll('path.edge')].map((node) =>
      node.getAttribute('data-edge-class'));
    expect(classes).toContain('context');
    expect(classes).toContain('observed');
  });

  it('states the grouping rule that formed the cluster', () => {
    render(<TraceDiagram graph={graph} />);
    expect(screen.getByText(/shared-registered-program-time-v1/)).toBeDefined();
    expect(screen.getByText(/proximity, not a verified relationship and not causality/))
      .toBeDefined();
  });
});
