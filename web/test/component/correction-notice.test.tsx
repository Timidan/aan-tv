import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CorrectionNotice } from '@/components/correction/CorrectionNotice.tsx';
import { parseCorrectionPage } from '@/lib/api/editorial.ts';
import {
  FIXTURE_PREDECESSOR_PUBLICATION_ID,
  FIXTURE_PUBLICATION_ID,
} from '@/test/fixtures/publications/envelope.ts';
import { fixtureCorrection } from '@/test/fixtures/publications/records.ts';

/**
 * What a carried correction actually says.
 *
 * A Publication that carries corrections targets its own predecessor: the
 * interface refuses to build one any other way. So the notice is about earlier
 * evidence, not about the Publication a reader is looking at, and it has to say
 * which Publication was corrected and that the corrected bytes never changed.
 */

const corrections = parseCorrectionPage({
  items: [fixtureCorrection()],
  next_cursor: null,
});

const targetHref = (publicationId: string) => '/?publication=' + publicationId;

describe('a carried correction', () => {
  it('renders nothing when the Publication carries no correction', () => {
    const { container } = render(
      <CorrectionNotice corrections={[]} correctionsHref="/corrections" targetHref={targetHref} />,
    );
    expect(container.textContent).toBe('');
  });

  it('says this Publication carries a correction for earlier evidence', () => {
    const { container } = render(
      <CorrectionNotice
        corrections={corrections.items}
        correctionsHref="/corrections"
        targetHref={targetHref}
      />,
    );
    expect(container.textContent).toContain('carries a correction for earlier evidence');
    expect(container.textContent).not.toContain('This Publication has been corrected');
  });

  it('names and links the Publication that was corrected', () => {
    const { container } = render(
      <CorrectionNotice
        corrections={corrections.items}
        correctionsHref="/corrections"
        targetHref={targetHref}
      />,
    );
    const link = container.querySelector(
      'a[href="/?publication=' + FIXTURE_PREDECESSOR_PUBLICATION_ID + '"]',
    );
    expect(link).not.toBeNull();
    expect(FIXTURE_PREDECESSOR_PUBLICATION_ID).not.toBe(FIXTURE_PUBLICATION_ID);
  });

  it('says the corrected Publication is unedited and still verifies', () => {
    const { container } = render(
      <CorrectionNotice
        corrections={corrections.items}
        correctionsHref="/corrections"
        targetHref={targetHref}
      />,
    );
    expect(container.textContent).toContain('bytes have not changed');
    expect(container.textContent).toContain('still verifies against the same hash');
  });

  it('labels a correction raised as a dispute apart from one that was not', () => {
    const plain = render(
      <CorrectionNotice
        corrections={corrections.items}
        correctionsHref="/corrections"
        targetHref={targetHref}
      />,
    );
    expect(plain.container.textContent).not.toContain('raised as a dispute');

    const disputed = corrections.items.map((correction) => ({
      ...correction,
      disputeCaseId: 'case_' + 'a'.repeat(32),
    }));
    const withCase = render(
      <CorrectionNotice
        corrections={disputed}
        correctionsHref="/corrections"
        targetHref={targetHref}
      />,
    );
    expect(withCase.container.textContent).toContain('raised as a dispute');
    expect(withCase.container.textContent).toContain('case_' + 'a'.repeat(32));
  });
});
