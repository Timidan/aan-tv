'use client';

import { useActionState, useEffect } from 'react';

import { ReceiptPanel } from '@/components/dispute/ReceiptPanel.tsx';
import { StateBlock } from '@/components/states/StateBlock.tsx';
import {
  INITIAL_DISPUTE_FORM_STATE,
  type DisputeFormState,
} from '@/components/dispute/state.ts';
import { domId } from '@/lib/accessibility/ids.ts';
import {
  DISPUTE_LIMITS,
  DISPUTE_REASONS,
  DISPUTE_REASON_TEXT,
  DISPUTE_TARGET_KINDS,
} from '@/lib/api/dispute.ts';
import { UNAVAILABLE_TEXT } from '@/lib/api/result.ts';

/**
 * The dispute form.
 *
 * It is a plain form with a server action, so it submits and re-renders with no
 * client script at all. `useActionState` upgrades that with a live region when
 * script is available; it does not create the behaviour.
 *
 * The form never returns what was typed. On rejection it shows which field to
 * fix and why, and the browser keeps whatever the person entered. Nothing the
 * server sends back contains the description, the links or the contact detail.
 *
 * The honeypot is the only anti-automation measure, and it is part of the
 * intake contract. There is no CAPTCHA, no third-party challenge and no
 * behavioural profiling, because each of those would send a visitor's activity
 * to a service this deployment does not control, on a page whose entire purpose
 * is a private submission.
 */
export function DisputeForm({
  action,
  targetKind,
  targetId,
}: {
  readonly action: (
    state: DisputeFormState,
    form: FormData,
  ) => Promise<DisputeFormState>;
  /** Prefilled when a reader arrived from the record they want to dispute. */
  readonly targetKind?: string | undefined;
  readonly targetId?: string | undefined;
}) {
  const [state, formAction, pending] = useActionState(action, INITIAL_DISPUTE_FORM_STATE);

  const problemFor = (field: string) =>
    state.status === 'rejected'
      ? state.problems.find((problem) => problem.field === field)
      : undefined;

  /**
   * The control each rejected field names.
   *
   * A summary that lists what is wrong without saying where leaves a reader at
   * the foot of a six-field form. Every entry is a link to its own control, so
   * the summary works with no script at all, and when script is available the
   * first failing control is focused as well.
   */
  const CONTROL_FOR_FIELD: Readonly<Record<string, string>> = {
    targetId: domId('dispute-target-id'),
    supportingText: domId('dispute-text'),
    supportingUrls: domId('dispute-url-1'),
    privateContact: domId('dispute-contact'),
  };
  const firstProblemControl = state.status === 'rejected'
    ? state.problems.map((problem) => CONTROL_FOR_FIELD[problem.field]).find((id) => id !== undefined)
    : undefined;

  useEffect(() => {
    if (firstProblemControl === undefined) return;
    document.getElementById(firstProblemControl)?.focus();
  }, [firstProblemControl, state]);

  /**
   * The id of the message a field's own problem is written into.
   *
   * `aria-invalid` says a field is wrong and stops there. The message needs a
   * stable id so the field can point at it, and it is stable because it is
   * derived from the field name rather than from a render counter.
   */
  const problemId = (field: string) => domId('dispute', field, 'problem');

  /**
   * A field describes its rule and, when it has one, what is wrong with it.
   *
   * The help text stays: a reader who has just been told what is wrong still
   * needs the rule it did not meet.
   */
  const describedBy = (field: string, helpId: string) =>
    problemFor(field) === undefined ? helpId : helpId + ' ' + problemId(field);

  if (state.status === 'accepted') {
    return (
      <div aria-live="polite">
        <ReceiptPanel receipt={state.receipt} />
      </div>
    );
  }

  return (
    <>
      <div aria-live="polite">
        {state.status === 'rejected' ? (
          <StateBlock
            heading="Not submitted"
            tone="unknown"
            marker={<p className="mono sec-ink">Nothing was sent</p>}
          >
            <p>
              {'This submission was not sent anywhere. Fix the fields named below and submit '
                + 'again.'}
            </p>
            <ul className="limits">
              {state.problems.map((problem) => {
                const control = CONTROL_FOR_FIELD[problem.field];
                return (
                  <li key={problem.field + problem.message}>
                    <span className="cap">{problem.field}</span>
                    <span>
                      {control === undefined
                        ? problem.message
                        : <a href={'#' + control}>{problem.message}</a>}
                    </span>
                  </li>
                );
              })}
            </ul>
          </StateBlock>
        ) : null}

        {state.status === 'unavailable' ? (
          <StateBlock
            heading="Not accepted"
            tone="unknown"
            marker={<p className="mono sec-ink">Intake did not accept this</p>}
          >
            <p>{UNAVAILABLE_TEXT[state.reason]}</p>
            <p>{state.detail}</p>
            <p>Nothing was published, and public evidence is unchanged.</p>
          </StateBlock>
        ) : null}
      </div>

      <form action={formAction} className="intake-form">
        <div className="field">
          <label className="cap" htmlFor={domId('dispute-target-kind')}>
            What kind of record
          </label>
          <select
            id={domId('dispute-target-kind')}
            name="targetKind"
            defaultValue={targetKind ?? 'publication'}
            required
          >
            {DISPUTE_TARGET_KINDS.map((kind) => (
              <option key={kind} value={kind}>{kind}</option>
            ))}
          </select>
        </div>

        <div className="field">
          <label className="cap" htmlFor={domId('dispute-target-id')}>
            Its identifier
          </label>
          <input
            id={domId('dispute-target-id')}
            name="targetId"
            type="text"
            defaultValue={targetId ?? ''}
            required
            aria-describedby={describedBy('targetId', domId('dispute-target-id-help'))}
            {...(problemFor('targetId') === undefined ? {} : { 'aria-invalid': true })}
          />
          <p className="cap" id={domId('dispute-target-id-help')}>
            {'Copy it from the record you are disputing. A Publication starts with pub_, an '
              + 'observation with obs_, an interaction with trace_ or cluster_, and an '
              + 'application is its 0x program address.'}
          </p>
          <FieldProblem id={problemId('targetId')} problem={problemFor('targetId')} />
        </div>

        <fieldset className="field">
          <legend className="cap">What is wrong</legend>
          {DISPUTE_REASONS.map((reason, index) => (
            <div className="choice" key={reason}>
              <input
                id={domId('dispute-reason', reason)}
                type="radio"
                name="reason"
                value={reason}
                defaultChecked={index === 0}
              />
              <label htmlFor={domId('dispute-reason', reason)}>
                <span>{reason.split('_').join(' ')}</span>
                <span className="cap">{DISPUTE_REASON_TEXT[reason]}</span>
              </label>
            </div>
          ))}
        </fieldset>

        <div className="field">
          <label className="cap" htmlFor={domId('dispute-text')}>
            Describe it
          </label>
          <textarea
            id={domId('dispute-text')}
            name="supportingText"
            rows={7}
            required
            minLength={DISPUTE_LIMITS.supportingTextMin}
            maxLength={DISPUTE_LIMITS.supportingTextMax}
            aria-describedby={describedBy('supportingText', domId('dispute-text-help'))}
            {...(problemFor('supportingText') === undefined ? {} : { 'aria-invalid': true })}
          />
          <p className="cap" id={domId('dispute-text-help')}>
            {'Between ' + String(DISPUTE_LIMITS.supportingTextMin) + ' and '
              + String(DISPUTE_LIMITS.supportingTextMax) + ' characters. '
              + 'This text is held privately by the operator. It is never published, and it is '
              + 'never returned by any status lookup.'}
          </p>
          <FieldProblem id={problemId('supportingText')} problem={problemFor('supportingText')} />
        </div>

        <div className="field">
          <span className="cap">Supporting links, optional</span>
          {/*
            * Both links are one contract field, checked together. A rejection
            * names `supportingUrls` and not which of the two, so both are marked
            * and both point at the same message: a reader is never left to guess
            * which input the message belongs to.
            */}
          <input
            id={domId('dispute-url-1')}
            name="supportingUrl1"
            type="url"
            inputMode="url"
            maxLength={DISPUTE_LIMITS.supportingUrlMaxLength}
            aria-label="First supporting link"
            aria-describedby={describedBy('supportingUrls', domId('dispute-links-help'))}
            {...(problemFor('supportingUrls') === undefined ? {} : { 'aria-invalid': true })}
          />
          <input
            name="supportingUrl2"
            type="url"
            inputMode="url"
            maxLength={DISPUTE_LIMITS.supportingUrlMaxLength}
            aria-label="Second supporting link"
            aria-describedby={describedBy('supportingUrls', domId('dispute-links-help'))}
            {...(problemFor('supportingUrls') === undefined ? {} : { 'aria-invalid': true })}
          />
          <p className="cap" id={domId('dispute-links-help')}>
            {'At most ' + String(DISPUTE_LIMITS.supportingUrlMax) + ' absolute https links. '
              + 'They are stored as text for a person to read. This deployment does not open '
              + 'them, follow them, or fetch anything from them.'}
          </p>
          <FieldProblem id={problemId('supportingUrls')} problem={problemFor('supportingUrls')} />
        </div>

        <div className="field">
          <label className="cap" htmlFor={domId('dispute-contact')}>
            How to reach you, optional
          </label>
          <input
            id={domId('dispute-contact')}
            name="privateContact"
            type="text"
            maxLength={DISPUTE_LIMITS.privateContactMax}
            autoComplete="off"
            aria-describedby={describedBy('privateContact', domId('dispute-contact-help'))}
            {...(problemFor('privateContact') === undefined ? {} : { 'aria-invalid': true })}
          />
          <p className="cap" id={domId('dispute-contact-help')}>
            {'Optional. Leave it empty to submit anonymously. If given, it is held privately, is '
              + 'never published, never appears in any status response, and is deleted 90 days '
              + 'after the case closes.'}
          </p>
          <FieldProblem
            id={problemId('privateContact')}
            problem={problemFor('privateContact')}
          />
        </div>

        {/* Part of the intake contract: a value here means an automated client filled the form. */}
        <div className="honeypot" aria-hidden="true">
          <label htmlFor={domId('dispute-honeypot')}>Leave this field empty</label>
          <input
            id={domId('dispute-honeypot')}
            name="honeypot"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            defaultValue=""
          />
        </div>

        <p>
          <button className="btn" type="submit" disabled={pending}>
            {pending ? 'Sending…' : 'Submit this dispute'}
          </button>
        </p>
      </form>
    </>
  );
}

function FieldProblem({
  id,
  problem,
}: {
  /** Stable, so the field it belongs to can name it in `aria-describedby`. */
  readonly id: string;
  readonly problem: { readonly message: string } | undefined;
}) {
  if (problem === undefined) return null;
  return <p className="field-problem" id={id}>{problem.message}</p>;
}
