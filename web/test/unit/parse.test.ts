import { describe, expect, it } from 'vitest';

import {
  parseCurrentPublication,
  parseEvidenceEnvelope,
  parseLiveMonitorClock,
} from '@/lib/api/parse.ts';
import {
  fixtureCurrentPublication,
  fixtureEnvelope,
  fixtureLiveMonitor,
  FIXTURE_PUBLICATION_ID,
} from '@/test/fixtures/publications/envelope.ts';

describe('evidence envelope', () => {
  it('reads the publication boundary and both windows', () => {
    const envelope = parseEvidenceEnvelope(fixtureEnvelope(), () => null);
    expect(envelope.publicationId).toBe(FIXTURE_PUBLICATION_ID);
    expect(envelope.evidence.clock).toBe('publication');
    expect(envelope.evidence.windows.current.windowKind).toBe('current');
    expect(envelope.evidence.windows.previous.windowKind).toBe('previous');
    expect(envelope.evidence.windows.current.intervalSemantics).toBe('half_open');
  });

  it('carries provenance for independent recomputation', () => {
    const envelope = parseEvidenceEnvelope(fixtureEnvelope(), () => null);
    expect(envelope.provenance.artifacts.map((artifact) => artifact.name)).toEqual([
      'normalization',
      'traces',
      'observations',
      'explanations',
    ]);
    expect(envelope.provenance.inputPackSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(envelope.provenance.methodReleaseSha256).toMatch(/^[a-f0-9]{64}$/);
  });

  it('rejects a response missing the publication boundary', () => {
    const body = fixtureEnvelope();
    delete body.publication_id;
    expect(() => parseEvidenceEnvelope(body, () => null)).toThrow(/publication_id/);
  });

  it('rejects an evidence clock labelled as the live monitor', () => {
    const body = fixtureEnvelope();
    (body.evidence as Record<string, unknown>).clock = 'live_monitor';
    expect(() => parseEvidenceEnvelope(body, () => null)).toThrow(/clock/);
  });
});

describe('live monitor clock', () => {
  it('reads the operational document', () => {
    const monitor = parseLiveMonitorClock(fixtureLiveMonitor());
    expect(monitor.clock).toBe('live_monitor');
    expect(monitor.state).toBe('quiet');
    expect(monitor.currentPublicationId).toBe(FIXTURE_PUBLICATION_ID);
  });

  it('accepts a timestamp without milliseconds', () => {
    const monitor = parseLiveMonitorClock(
      fixtureLiveMonitor({ observed_at: '2026-08-27T11:04:38Z' }),
    );
    expect(monitor.observedAt).toBe('2026-08-27T11:04:38Z');
  });

  it('accepts a null head when the monitor could not read one', () => {
    const monitor = parseLiveMonitorClock(
      fixtureLiveMonitor({ indexer_head: null, finalized_head: null }),
    );
    expect(monitor.indexerHead).toBeNull();
    expect(monitor.finalizedHead).toBeNull();
  });

  it('rejects an unknown monitor state rather than guessing one', () => {
    expect(() => parseLiveMonitorClock(fixtureLiveMonitor({ state: 'busy' }))).toThrow(/state/);
  });
});

describe('current publication pointer', () => {
  it('reads a verified pointer', () => {
    const pointer = parseCurrentPublication(fixtureCurrentPublication());
    expect(pointer.currentPublicationId).toBe(FIXTURE_PUBLICATION_ID);
    expect(pointer.signatureVerified).toBe(true);
  });

  it('refuses a pointer that does not assert verification', () => {
    expect(() => parseCurrentPublication(fixtureCurrentPublication({ signature_verified: false })))
      .toThrow(/signature_verified/);
  });
});
