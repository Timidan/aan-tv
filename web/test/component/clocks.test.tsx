import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ClockPair } from '@/components/status/ClockPair.tsx';
import { MonitorStateBadge } from '@/components/status/MonitorStateBadge.tsx';
import { parseEvidenceEnvelope, parseLiveMonitorClock } from '@/lib/api/parse.ts';
import { fixtureEnvelope, fixtureLiveMonitor } from '@/test/fixtures/publications/envelope.ts';

const evidence = parseEvidenceEnvelope(fixtureEnvelope(), () => null).evidence;
const monitor = parseLiveMonitorClock(fixtureLiveMonitor());

describe('two clocks', () => {
  it('labels each clock separately', () => {
    render(
      <ClockPair
        evidence={evidence}
        monitor={monitor}
        monitorMaxAgeMs={900_000}
        now={new Date('2026-08-27T11:05:00.000Z')}
      />,
    );
    // The two labels are product contract, not decoration: a reader must be
    // able to name which clock they are looking at without reading the body.
    expect(screen.getByText('Evidence published through')).toBeDefined();
    expect(screen.getByText('Monitor checked at')).toBeDefined();
  });

  it('states that the two clocks mean different things', () => {
    render(
      <ClockPair
        evidence={evidence}
        monitor={monitor}
        monitorMaxAgeMs={900_000}
        now={new Date('2026-08-27T11:05:00.000Z')}
      />,
    );
    expect(screen.getByText(/A newer monitor time does not mean newer evidence/)).toBeDefined();
  });

  it('renders each instant as an exact machine-readable time', () => {
    const { container } = render(
      <ClockPair
        evidence={evidence}
        monitor={monitor}
        monitorMaxAgeMs={900_000}
        now={new Date('2026-08-27T11:05:00.000Z')}
      />,
    );
    const times = [...container.querySelectorAll('time')].map((node) =>
      node.getAttribute('datetime'));
    expect(times).toContain(evidence.observedAt);
    expect(times).toContain(monitor.observedAt);
  });

  it('shows the monitor as stale without touching the evidence clock', () => {
    render(
      <ClockPair
        evidence={evidence}
        monitor={monitor}
        monitorMaxAgeMs={900_000}
        now={new Date('2026-08-27T23:00:00.000Z')}
      />,
    );
    expect(screen.getByText(/has not written a status document/)).toBeDefined();
    expect(screen.getByText(/does not become less true with age/)).toBeDefined();
    expect(screen.getByText(evidence.observedAt)).toBeDefined();
  });

  it('says a clock was not read rather than substituting the other one', () => {
    render(
      <ClockPair
        evidence={null}
        monitor={monitor}
        monitorMaxAgeMs={900_000}
        now={new Date('2026-08-27T11:05:00.000Z')}
      />,
    );
    expect(screen.getByText('Not read')).toBeDefined();
  });
});

describe('monitor state', () => {
  it('carries the state in words, not only in colour', () => {
    render(<MonitorStateBadge state="quiet" />);
    expect(screen.getByText('Healthy, quiet')).toBeDefined();
  });

  it('distinguishes unavailable from quiet', () => {
    const quiet = render(<MonitorStateBadge state="quiet" />);
    const unavailable = render(<MonitorStateBadge state="unavailable" />);
    expect(quiet.container.textContent).not.toBe(unavailable.container.textContent);
  });

  it('exposes reason codes to assistive technology', () => {
    render(<MonitorStateBadge state="degraded" reasonCodes={['partial_page']} />);
    expect(screen.getByText(/Reason codes: partial_page/)).toBeDefined();
  });
});
