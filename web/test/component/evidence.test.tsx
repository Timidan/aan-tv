import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Identifier } from '@/components/evidence/Identifier.tsx';
import { IntegrityStatement } from '@/components/evidence/IntegrityStatement.tsx';
import { ProvenanceRail } from '@/components/evidence/ProvenanceRail.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { parseEvidenceEnvelope } from '@/lib/api/parse.ts';
import {
  fixtureEnvelope,
  FIXTURE_PUBLICATION_ID,
} from '@/test/fixtures/publications/envelope.ts';

const envelope = parseEvidenceEnvelope(fixtureEnvelope(), () => null);

const selection = {
  publicationId: FIXTURE_PUBLICATION_ID,
  pinned: false,
  currentIndexSignatureVerified: true,
  previousPublicationId: null,
  promotedAt: '2026-08-27T09:00:00.000Z',
} as const;

describe('identifier presentation', () => {
  it('keeps the full value in the accessible name when shortened', () => {
    const value = 'pub_' + 'a'.repeat(64);
    render(<Identifier value={value} label="Publication ID" />);
    expect(screen.getByText('Publication ID: ' + value)).toBeDefined();
  });

  it('keeps the full value in the title attribute', () => {
    const value = 'pub_' + 'a'.repeat(64);
    const { container } = render(<Identifier value={value} label="Publication ID" />);
    expect(container.querySelector('code')?.getAttribute('title')).toBe(value);
  });

  it('does not shorten a short value', () => {
    render(<Identifier value="attempt-1" label="Attempt" />);
    expect(screen.getByText('attempt-1')).toBeDefined();
  });
});

describe('publication boundary', () => {
  it('states the boundary before any claim', () => {
    render(<PublicationBoundary selection={selection} evidence={envelope.evidence} />);
    expect(screen.getByText('One immutable Publication')).toBeDefined();
    expect(screen.getByText(/written once, signed, and never edited/)).toBeDefined();
  });

  it('shows both half-open windows', () => {
    render(<PublicationBoundary selection={selection} evidence={envelope.evidence} />);
    expect(screen.getByText('Evidence window (half-open)')).toBeDefined();
    expect(screen.getByText('Comparison window (half-open)')).toBeDefined();
  });

  it('says how the publication was selected', () => {
    render(<PublicationBoundary selection={selection} evidence={envelope.evidence} />);
    // The verdict the read interface reported travels with the selection line.
    // This page does not verify a signature and says so in the spoken text.
    expect(screen.getByText(/Selected from the signed current index/)).toBeDefined();
  });

  it('marks an explicit pin as pinned', () => {
    render(
      <PublicationBoundary
        selection={{ ...selection, pinned: true }}
        evidence={envelope.evidence}
      />,
    );
    expect(screen.getByText('Pinned by this request')).toBeDefined();
  });
});

describe('integrity statement', () => {
  it('never claims integrity without denying endorsement', () => {
    render(<IntegrityStatement verified />);
    expect(screen.getByText(/bytes are intact under that configured public key/)).toBeDefined();
    expect(screen.getByText(/not an endorsement by Vara/)).toBeDefined();
  });

  it('names the external trust anchor', () => {
    render(<IntegrityStatement verified />);
    expect(screen.getByText(/obtained outside the Publication/)).toBeDefined();
  });

  it('disclaims in-browser verification', () => {
    render(<IntegrityStatement verified />);
    expect(screen.getByText(/verifies nothing in the browser/)).toBeDefined();
  });

  it('offers offline commands that do not trust this page', () => {
    render(<IntegrityStatement verified />);
    expect(screen.getByText(/aan publish verify/)).toBeDefined();
    expect(screen.getByText(/aan recompute/)).toBeDefined();
    expect(screen.getByText(/proves nothing about whether the Method is right/)).toBeDefined();
  });
});

describe('provenance rail', () => {
  it('exposes the input pack and Method release digests', () => {
    render(<ProvenanceRail provenance={envelope.provenance} source={envelope.source} />);
    expect(screen.getByText('Public input pack · SHA-256')).toBeDefined();
    expect(screen.getByText('Method release · SHA-256')).toBeDefined();
  });

  it('lists every sealed derived artifact', () => {
    render(<ProvenanceRail provenance={envelope.provenance} source={envelope.source} />);
    for (const name of ['normalization', 'traces', 'observations', 'explanations']) {
      expect(screen.getByText(name)).toBeDefined();
    }
  });
});
