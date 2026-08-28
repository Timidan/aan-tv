import { fireEvent, render, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DisputeForm } from '@/components/dispute/DisputeForm.tsx';
import type { DisputeFormState } from '@/components/dispute/state.ts';
import type { SubmissionProblem } from '@/lib/api/dispute.ts';

/**
 * A rejected field has to say what is wrong to the person on the field.
 *
 * `aria-invalid` alone announces that something is wrong and not what. The
 * message therefore carries a stable id and the field points at it, alongside
 * the help text it already pointed at, so a screen reader reads the rule and
 * the failure together instead of one without the other.
 *
 * The supporting links are one contract field checked across two inputs. Both
 * are marked, and both describe the same message, because a reader cannot be
 * left to guess which of the two was rejected.
 */

function rejectedWith(problems: readonly SubmissionProblem[]) {
  const state: DisputeFormState = { status: 'rejected', problems };
  return async () => state;
}

/**
 * Render the form and submit it, so the rejected state is reached the way a
 * person reaches it rather than injected past the component's own logic.
 */
async function renderRejected(problems: readonly SubmissionProblem[]) {
  const view = render(<DisputeForm action={rejectedWith(problems)} />);
  const form = view.container.querySelector('form');
  if (form === null) throw new Error('the dispute form did not render');
  fireEvent.submit(form);
  await waitFor(() => {
    expect(view.container.textContent).toContain('Not submitted');
  });
  return view;
}

describe('a rejected dispute field', () => {
  it('describes the field with its own problem and keeps the help text', async () => {
    const { container } = await renderRejected([
      { field: 'targetId', message: 'That identifier is not a shape this product publishes.' },
    ]);
    const input = container.querySelector('input[name="targetId"]');
    expect(input?.getAttribute('aria-invalid')).toBe('true');
    const described = (input?.getAttribute('aria-describedby') ?? '').split(/\s+/);
    expect(described.length).toBe(2);
    for (const id of described) {
      expect(container.querySelector('#' + id)).not.toBeNull();
    }
    const problemId = described.find((id) => id.includes('problem'));
    expect(problemId).toBeDefined();
    expect(container.querySelector('#' + problemId)?.textContent)
      .toContain('That identifier is not a shape this product publishes.');
  });

  it('marks and describes both supporting-link inputs from one problem', async () => {
    const { container } = await renderRejected([
      { field: 'supportingUrls', message: 'Links must be absolute https addresses.' },
    ]);
    const inputs = [...container.querySelectorAll('input[name^="supportingUrl"]')];
    expect(inputs.length).toBe(2);
    for (const input of inputs) {
      expect(input.getAttribute('aria-invalid')).toBe('true');
      const described = (input.getAttribute('aria-describedby') ?? '').split(/\s+/);
      expect(described.some((id) => id.includes('problem'))).toBe(true);
      for (const id of described) {
        expect(container.querySelector('#' + id)).not.toBeNull();
      }
    }
  });

  it('leaves an accepted field with only its help text', async () => {
    const { container } = await renderRejected([
      { field: 'targetId', message: 'That identifier is not a shape this product publishes.' },
    ]);
    const textarea = container.querySelector('textarea[name="supportingText"]');
    expect(textarea?.getAttribute('aria-invalid')).toBeNull();
    expect((textarea?.getAttribute('aria-describedby') ?? '').split(/\s+/).length).toBe(1);
  });

  it('gives every problem id exactly one element', async () => {
    const { container } = await renderRejected([
      { field: 'targetId', message: 'Bad identifier.' },
      { field: 'supportingText', message: 'Too short.' },
      { field: 'supportingUrls', message: 'Not https.' },
      { field: 'privateContact', message: 'Too long.' },
    ]);
    const ids = [...container.querySelectorAll('[id]')].map((node) => node.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
