import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  ProgramDeclarations,
  ProgramExpression,
  ProgramObservations,
} from '@/components/program/ProgramDossier.tsx';
import { CorrectionList } from '@/components/correction/CorrectionList.tsx';
import { EditionBody } from '@/components/edition/EditionBody.tsx';
import { EditionHeader } from '@/components/edition/EditionHeader.tsx';
import { EvidenceRefList } from '@/components/edition/EvidenceRefList.tsx';
import { MeasureTile, RatioTile, UnavailableMeasureTile } from '@/components/evidence/Measure.tsx';
import { CapabilityLimitations } from '@/components/home/CapabilityLimitations.tsx';
import { SignalFamilyPanel } from '@/components/home/SignalFamilyPanel.tsx';
import {
  QueuedMessageBound,
  QueuedMessageFlow,
} from '@/components/interaction/QueuedMessageFlow.tsx';
import { StructureIndex } from '@/components/interaction/StructureIndex.tsx';
import { ProgramTable } from '@/components/program/ProgramTable.tsx';
import { ReceiptPanel } from '@/components/dispute/ReceiptPanel.tsx';
import { ObservationRow } from '@/components/tape/ObservationRow.tsx';
import { TapeList } from '@/components/tape/TapeList.tsx';
import { parseCoverage } from '@/lib/api/developer.ts';
import { parseCorrectionPage, parseEdition } from '@/lib/api/editorial.ts';
import { parseProgramPage, registeredPrograms } from '@/lib/api/activity.ts';
import { parseObservation, parseTapePage } from '@/lib/api/observation.ts';
import { parseExplanation, parseTraceResponseData } from '@/lib/explanation/parse.ts';
import { fixtureEnvelope, fixtureWindows } from '@/test/fixtures/publications/envelope.ts';
import { parseEvidenceEnvelope } from '@/lib/api/parse.ts';
import {
  fixtureCorrection,
  fixtureCoverage,
  fixtureEdition,
  fixturePrograms,
  fixtureObservation,
  fixtureTapePage,
} from '@/test/fixtures/publications/records.ts';
import { fixtureExplanation, fixtureTrace } from '@/test/fixtures/publications/trace.ts';

/**
 * Components of the product surfaces.
 *
 * These assert the distinctions the product depends on at the component level:
 * a measured zero against no measurement, a declaration against an observation,
 * a shape against a motive, and quoted registry text against product wording.
 */

const coverage = parseCoverage(fixtureCoverage());
const programs = registeredPrograms(
  parseProgramPage({ items: fixturePrograms(), next_cursor: null }).items,
);
const explanation = parseExplanation(fixtureExplanation());
const edition = parseEdition(fixtureEdition());
const corrections = parseCorrectionPage({ items: [fixtureCorrection()], next_cursor: null });

describe('measures', () => {
  it('always names the window a value was measured in', () => {
    render(<MeasureTile name="Observations" value={0} scope="Current 14-day window" />);
    expect(screen.getByText('Current 14-day window')).toBeDefined();
    expect(screen.getByText('0')).toBeDefined();
  });

  it('shows no measurement as a named absence, never as a zero', () => {
    const { container } = render(
      <UnavailableMeasureTile
        name="Chat messages"
        reason="This channel is outside the capture contract."
        reasonCode="expression_source_not_captured"
      />,
    );
    expect(screen.getByText('No measurement')).toBeDefined();
    expect(container.textContent).not.toContain('0');
  });

  it('shows a share as its two counted parts', () => {
    const { container } = render(
      <RatioTile name="Share" numerator={2} denominator={3} scope="At the capture cutoff" />,
    );
    expect(container.textContent).toContain('2');
    expect(container.textContent).toContain('/ 3');
    expect(container.textContent).toContain('not reduced to one figure');
  });
});

describe('signal families', () => {
  it('states what a family measures before showing any number', () => {
    render(
      <SignalFamilyPanel family="activity" signals={coverage.signals} scopeLabel="Current window" />,
    );
    expect(screen.getByText(/A queued message is an observation, not a completed action/))
      .toBeDefined();
  });

  it('describes a comparison as two windows, not as a trend', () => {
    const { container } = render(
      <SignalFamilyPanel family="momentum" signals={coverage.signals} scopeLabel="Current window" />,
    );
    expect(container.textContent).toContain('It is not a trend, and it says nothing about why');
    expect(container.textContent).toContain('3');
    expect(container.textContent).toContain('after 1');
  });

  it('keeps an unavailable family visible with its reason', () => {
    const { container } = render(
      <SignalFamilyPanel
        family="expression"
        signals={coverage.signals}
        scopeLabel="Current window"
      />,
    );
    expect(container.textContent).toContain('No measurement');
    expect(container.textContent).toContain('That is not a zero');
  });

  it('discloses how many candidates a count excluded', () => {
    const { container } = render(
      <SignalFamilyPanel family="activity" signals={coverage.signals} scopeLabel="Current window" />,
    );
    expect(container.textContent).toContain('Counted 3 of 5 candidates');
  });
});

describe('capability limitations', () => {
  it('lists every capability the contract did not answer usably', () => {
    const { container } = render(
      <CapabilityLimitations capabilities={coverage.capabilities} />,
    );
    expect(container.textContent).toContain('interaction.payload');
    expect(container.textContent).toContain('interaction.row_finality');
    expect(container.textContent).not.toContain('interaction.queued_edge');
  });

  it('is never hidden behind a control that can be left closed', () => {
    const { container } = render(
      <CapabilityLimitations capabilities={coverage.capabilities} />,
    );
    expect(container.querySelectorAll('details').length).toBe(0);
  });
});

describe('observation rows', () => {
  const observation = parseObservation(fixtureObservation(), 'fixture');

  it('quotes a declared handle rather than adopting it', () => {
    render(<ObservationRow observation={observation} />);
    expect(screen.getByText('Declared "fixture-alpha"')).toBeDefined();
  });

  it('marks an unresolved participant as unresolved', () => {
    render(<ObservationRow observation={observation} />);
    expect(screen.getByText('Unresolved participant')).toBeDefined();
    expect(screen.getByText('Unresolved')).toBeDefined();
  });

  it('reaches the raw source record from the row', () => {
    const { container } = render(<ObservationRow observation={observation} />);
    expect(container.textContent).toContain('/data/allInteractions/nodes/0');
    expect(container.textContent).toContain('1787303700000');
  });

  it('carries the observed-relationship boundary above the list', () => {
    render(
      <TapeList
        heading="Observations"
        entries={parseTapePage(fixtureTapePage()).items}
        windowStart={fixtureWindows.current.start}
        windowEnd={fixtureWindows.current.end}
        traceHref={() => '/interactions/x'}
        agentHref={() => '/agents/x'}
      />,
    );
    expect(screen.getByText(/It is not a reply, an outcome, a payment or a completed action/))
      .toBeDefined();
  });

  it('shows an empty window as measured, not as an error', () => {
    const { container } = render(
      <TapeList
        heading="Observations"
        entries={[]}
        windowStart={fixtureWindows.current.start}
        windowEnd={fixtureWindows.current.end}
        traceHref={() => '/interactions/x'}
        agentHref={() => '/agents/x'}
      />,
    );
    expect(container.textContent).toContain('not because a read failed');
  });
});

describe('program table', () => {
  it('keeps an application with no observation in the table', () => {
    const { container } = render(
      <ProgramTable agents={programs} programHref={(id) => '/programs/' + id} />,
    );
    expect(container.textContent).toContain('fixture-quiet');
    // The window the count was taken in is on the column header, so the cell
    // states the measurement rather than repeating the scope 97 times. The
    // full sentence is still spoken.
    expect(container.querySelector('thead')?.textContent).toContain('in either window');
    expect(container.textContent).toContain(
      'the capture holds no observation naming this application inside the two windows',
    );
  });

  it('states in its caption that order carries no judgment', () => {
    const { container } = render(
      <ProgramTable agents={programs} programHref={(id) => '/programs/' + id} />,
    );
    expect(container.querySelector('caption')?.textContent).toContain('carries no judgment');
  });

  it('is keyboard reachable as a scroller while staying a native table', () => {
    const { container } = render(
      <ProgramTable agents={programs} programHref={(id) => '/programs/' + id} />,
    );
    const table = container.querySelector('table.aan-table') as HTMLTableElement;

    expect(table.tabIndex).toBe(0);
    expect(table.getAttribute('role')).toBe(null);
    expect(table.querySelector('caption')?.textContent).toBeTruthy();
  });

  it('marks the declared handle as a row header so a row reads as a unit', () => {
    const { container } = render(
      <ProgramTable agents={programs} programHref={(id) => '/programs/' + id} />,
    );
    expect(container.querySelectorAll('th[scope="row"]').length).toBe(programs.length);
  });
});

describe('program page sections', () => {
  const program = programs[0]!;

  it('says a declaration is not verified or endorsed', () => {
    render(<ProgramDeclarations program={program} />);
    expect(screen.getByText(/It does not verify it, endorse it, or adopt it as a name/))
      .toBeDefined();
  });

  it('separates window counts from all-time, which has no measurement', () => {
    // The window label is read from the window's own duration, so the
    // component gets windows the way a page gets them: parsed off the wire.
    const windows = parseEvidenceEnvelope(fixtureEnvelope(null), () => null).evidence.windows;
    const { container } = render(<ProgramObservations program={program} windows={windows} />);
    expect(container.textContent).toContain('Current 14-day window');
    expect(container.textContent).toContain('Previous 14-day window');
    expect(container.textContent).toContain('All-time last activity');
    expect(container.textContent).toContain('No measurement');
  });

  it('reports expression as network-wide and unavailable', () => {
    const { container } = render(<ProgramExpression signals={coverage.signals} />);
    expect(container.textContent).toContain('no per-program breakdown');
    expect(container.textContent).toContain('That is not a zero');
  });
});

describe('interaction structure', () => {
  it('names every shape with the thing it does not mean', () => {
    const { container } = render(<StructureIndex explanation={explanation} />);
    expect(container.textContent).toContain('not a broadcast, a plan or a strategy');
    expect(container.textContent).toContain('It is not evidence of an exchange');
  });

  it('links each shape to the sentence that states it', () => {
    const { container } = render(<StructureIndex explanation={explanation} />);
    const anchors = [...container.querySelectorAll('a')]
      .map((node) => node.getAttribute('href') ?? '');
    expect(anchors.length).toBeGreaterThan(0);
    for (const anchor of anchors) expect(anchor.startsWith('#aan-claim-')).toBe(true);
  });

  it('says so plainly when an explanation carries no structured claim', () => {
    const bare = { ...explanation, claims: [] };
    const { container } = render(<StructureIndex explanation={bare} />);
    expect(container.textContent).toContain('carries no structured claim');
  });
});

describe('a queued message, said before it is tabulated', () => {
  const graph = parseTraceResponseData(
    { trace: fixtureTrace(), explanation: null },
    'response.data',
  ).trace;

  it('states the sender, the record and the addressee in three steps', () => {
    const { container } = render(<QueuedMessageFlow graph={graph} resolved={new Map()} />);
    const stages = [...container.querySelectorAll('.flow-stage')];
    expect(stages).toHaveLength(3);
    // Read off the object, not written: the first edge into a queued-message
    // record names the sender, and the first edge out of one names where it
    // was addressed.
    expect(stages[0]?.textContent).toContain('Declared fixture-alpha');
    expect(stages[1]?.textContent).toContain('queued-message records');
    expect(stages[2]?.textContent).toContain('Declared fixture-beta');
    // Each step is icon-led, and the mark never carries the state alone.
    for (const stage of stages) {
      expect(stage.querySelector('svg.flow-icon')?.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('marks the record state in the same block, and bounds it directly under', () => {
    const { container } = render(<QueuedMessageFlow graph={graph} resolved={new Map()} />);
    // The frame carries pictures and marks only. The absence is a mark, not a
    // paragraph, and its wording is the first thing under the frame.
    expect(container.querySelector('.record-mark[data-state="observed"]')).not.toBeNull();
    const absent = container.querySelector('.record-mark[data-state="not_recorded"]');
    expect(absent).not.toBeNull();
    // Contents, called method and outcome are three separate absences, and the
    // mark names each of them rather than claiming anything was decoded.
    expect(absent?.textContent).toContain('Message contents not recorded');
    expect(absent?.textContent).toContain('Called method not recorded');
    expect(absent?.textContent).toContain('Outcome not recorded');
    expect(container.querySelectorAll('p:not(.record-mark-note)')).toHaveLength(0);

    const bound = render(<QueuedMessageBound />).container;
    expect(bound.textContent)
      .toContain('It is not a reply, an outcome, a payment or a completed action');
    expect(bound.textContent).toContain('does not record that it arrived');
  });

  it('draws nothing when the object is not a queued-message shape', () => {
    const empty = { ...graph, nodes: [], edges: [] };
    const { container } = render(<QueuedMessageFlow graph={empty} resolved={new Map()} />);
    expect(container.querySelector('.flow-stage')).toBeNull();
  });
});

describe('editorial surfaces', () => {
  it('states the Publication boundary and the approval before the account', () => {
    const { container } = render(<EditionHeader edition={edition} />);
    expect(container.textContent).toContain('An Edition is human interpretation');
    expect(container.textContent).toContain('Fixture Approver');
  });

  it('renders approved copy as blocks and never as markup', () => {
    const { container } = render(
      <EditionBody markdown={'# Heading\n\n<b>not bold</b>\n'} />,
    );
    expect(container.querySelector('b')).toBeNull();
    expect(container.textContent).toContain('<b>not bold</b>');
  });

  it('carries the Publication on every evidence reference', () => {
    const { container } = render(<EvidenceRefList refs={edition.evidenceRefs} />);
    for (const anchor of container.querySelectorAll('a')) {
      expect(anchor.getAttribute('href')).toContain('publication=');
    }
  });

  it('states that a correction does not edit the Publication it names', () => {
    render(<CorrectionList corrections={corrections.items} />);
    expect(screen.getByText(/Those bytes and their hashes are unchanged and still verify/))
      .toBeDefined();
  });

  it('says a Publication with no correction has none, rather than showing nothing', () => {
    const { container } = render(<CorrectionList corrections={[]} />);
    expect(container.textContent).toContain('carries no correction');
  });
});

describe('receipt panel', () => {
  const receipt = {
    receiptToken: 'receipt_' + 'A'.repeat(43),
    state: 'received' as const,
    receivedAt: '2026-08-27T10:00:00.000Z',
    updatedAt: '2026-08-27T10:00:00.000Z',
    publicCaseId: null,
  };

  it('says the token is a capability and is shown once', () => {
    const { container } = render(<ReceiptPanel receipt={receipt} />);
    expect(container.textContent).toContain('anyone who has it can read');
    expect(container.textContent).toContain(receipt.receiptToken);
  });

  it('does not reprint the token on a later status lookup', () => {
    const { container } = render(<ReceiptPanel receipt={receipt} showToken={false} />);
    expect(container.textContent).not.toContain(receipt.receiptToken);
    expect(container.textContent).toContain('received');
  });

  it('never renders a submitted field', () => {
    const { container } = render(<ReceiptPanel receipt={receipt} />);
    expect(container.textContent).toContain('never returns what was submitted');
  });
});
