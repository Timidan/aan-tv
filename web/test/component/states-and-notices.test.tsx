import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DecodingState } from '@/components/interaction/DecodingState.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { parseCoverage } from '@/lib/api/developer.ts';
import { unavailable } from '@/lib/api/result.ts';
import { fixtureCoverage } from '@/test/fixtures/publications/records.ts';

/**
 * The states a surface must be able to be in, beyond loading and error.
 *
 * Withheld, decoded and undecoded are each a different fact, and each one has
 * to survive being rendered next to the others without blurring into them. The
 * correction notice has its own file, because what it says depends on which
 * Publication a correction targets.
 */

const coverage = parseCoverage(fixtureCoverage());

describe('withheld against unavailable', () => {
  it('says nothing is rendered when evidence did not verify', () => {
    const { container } = render(
      <EvidenceUnavailable
        result={unavailable('evidence_withheld', 'The publication did not verify.')}
        heading="Evidence not read"
        what="Nothing is shown."
      />,
    );
    expect(container.textContent).toContain('Evidence could not be verified');
    expect(container.textContent).toContain('no identifier, no window, no count, no claim');
  });

  /**
   * The read interface withholds under one problem type for a signature, a
   * checksum, an inventory, verified bytes it could not serve and a missing
   * trace entry point. The state may not name any one of those as the cause.
   */
  it('does not name cryptography as the cause of a withheld read', () => {
    const { container } = render(
      <EvidenceUnavailable
        result={unavailable('evidence_withheld', 'The publication did not verify.')}
        heading="Evidence not read"
        what="Nothing is shown."
      />,
    );
    const withoutDetail = (container.textContent ?? '')
      .replace('The publication did not verify.', '');
    expect(withoutDetail).not.toMatch(/signature|cryptograph|public key/i);
  });

  it('does not claim an integrity problem when the read simply did not complete', () => {
    const { container } = render(
      <EvidenceUnavailable
        result={unavailable('unreachable', 'No answer in time.')}
        heading="Evidence not read"
        what="Nothing is shown."
      />,
    );
    expect(container.textContent).not.toContain('Evidence could not be verified');
    expect(container.textContent).toContain('did not answer');
  });

  it('treats a mixed publication boundary as withholding, not as an error page', () => {
    const { container } = render(
      <EvidenceUnavailable
        result={unavailable('publication_boundary_mismatch', 'Two publications.')}
        heading="Evidence not read"
        what="Nothing is shown."
      />,
    );
    expect(container.textContent).toContain('Evidence withheld');
    expect(container.textContent)
      .toContain('A response named a different Publication than the one selected');
  });
});

describe('decoded and undecoded', () => {
  it('reports an undecoded payload as a state with a reason', () => {
    const { container } = render(<DecodingState capabilities={coverage.capabilities} />);
    expect(screen.getByText('Undecoded')).toBeDefined();
    expect(container.textContent).toContain('did not expose the message bytes');
    expect(container.textContent).toContain('interaction.payload');
  });

  it('says an undecoded record is complete evidence, not a degraded one', () => {
    const { container } = render(<DecodingState capabilities={coverage.capabilities} />);
    expect(container.textContent)
      .toContain('nothing here is a partial or degraded version of something fuller');
  });

  it('reports a decoded payload when the capability is available', () => {
    const decoded = coverage.capabilities.map((capability) =>
      capability.key === 'interaction.payload'
        ? { ...capability, state: 'available' as const }
        : capability);
    render(<DecodingState capabilities={decoded} />);
    expect(screen.getByText('Decoded')).toBeDefined();
  });

  it('claims nothing either way when the contract carries no payload entry', () => {
    const { container } = render(<DecodingState capabilities={[]} />);
    expect(container.textContent).toContain('nothing is claimed about them either way');
  });
});
