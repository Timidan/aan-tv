import { lookUpReceiptAction, submitDisputeAction } from '@/app/dispute/actions.ts';
import { DisputeForm } from '@/components/dispute/DisputeForm.tsx';
import { ReceiptLookup } from '@/components/dispute/ReceiptLookup.tsx';
import { IntakeFlow } from '@/components/dispute/IntakeFlow.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { SurfaceHeader } from '@/components/shell/SurfaceHeader.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { StateBlock } from '@/components/states/StateBlock.tsx';
import { resolveIntakeInterfaceConfig } from '@/lib/api/config.ts';
import {
  DISPUTE_LIMITS,
  PUBLIC_CASE_STATE_TEXT,
  PUBLIC_CASE_STATES,
  isPublicCaseId,
} from '@/lib/api/dispute.ts';
import { readPublicCase } from '@/lib/api/intake.ts';
import { href, param, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { surfaceMetadata } from '@/lib/seo/metadata.ts';

/**
 * Dispute intake.
 *
 * Everything on this page follows one boundary: what a person submits is
 * private, and what the operator publishes is public. The two never meet.
 *
 *   - the submission goes to an isolated intake service on its own base URL. It
 *     is not part of the read interface, and no public read can reach it;
 *   - a submitted link is stored as text for a person to read. This deployment
 *     never opens one. Fetching a submitted URL would make this form a way to
 *     aim requests from this server at anything the submitter chooses;
 *   - the receipt token is a capability. It is shown once, in the body of the
 *     response that created it, and never placed in a URL;
 *   - a public case, if triage opens one, carries no submitted text, no contact
 *     detail, no address hash and no operator note.
 */

export const dynamic = 'force-dynamic';

export const metadata = surfaceMetadata({
  title: 'Dispute',
  path: '/dispute',
  description:
    'Raise a dispute against an exact record. The submission stays private; only a case status is ever published.',
});

export default async function DisputePage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const context = await resolvePageContext(params);
  const intake = resolveIntakeInterfaceConfig();

  const caseId = param(params, 'case');
  const publicCase = caseId !== undefined && isPublicCaseId(caseId)
    ? await readPublicCase(caseId)
    : null;

  return (
    <PageShell
      context={context}
      path="/dispute"
      masthead={
        <SurfaceHeader
          context={context}
          route="/dispute"
          eyebrow="Dispute"
          headline={<>Something here<br />is wrong</>}
          deck="Tell us which record and why. Your submission stays private."
          instrumentLabel="Where a submission goes, and where the private lane ends"
          instrument={<IntakeFlow />}
          panels={[
            {
              key: 'intake',
              name: 'Intake',
              reading: 'operational',
              value: intake.configured ? 'Open' : 'Closed',
              scope: 'On this deployment',
              note: intake.configured
                ? 'its own address, separate from reads'
                : 'no submission is accepted on this deployment',
            },
            {
              key: 'text',
              name: 'Supporting text',
              reading: 'operational',
              value: 'Up to ' + String(DISPUTE_LIMITS.supportingTextMax) + ' characters',
              scope: 'Per submission',
              note: 'over the bound, nothing is stored',
            },
            {
              key: 'links',
              name: 'Supporting links',
              reading: 'operational',
              value: 'Up to ' + String(DISPUTE_LIMITS.supportingUrlMax),
              scope: 'Per submission',
              note: 'stored as text, never fetched',
            },
          ]}
          panelsLabel="What this deployment accepts"
          controls={
            <AudienceSwitch
              audience={context.audience}
              basePath="/dispute"
              pin={context.pin}
              keep={{
                case: caseId,
                kind: param(params, 'kind'),
                target: param(params, 'target'),
              }}
            />
          }
        />
      }
    >
      <section className="region" aria-labelledby="aan-dispute-boundary">
        <div className="region-head">
          <h2 id="aan-dispute-boundary">What happens to what you send</h2>
        </div>
        <details className="disclosure">
          <summary>Every bound this deployment holds a submission to</summary>
          <div className="disclosure-body">
            <ul className="limits">
          <li>
            <span className="cap">It goes to a separate service</span>
            <span>
              {'Intake runs on its own address, separate from the public read interface. Nothing '
                + 'submitted here enters a Publication, an input pack, a feed or a fixture.'}
            </span>
          </li>
          <li>
            <span className="cap">Links are read, not fetched</span>
            <span>
              {'Supporting links are stored as text for a person to read. This deployment does '
                + 'not open them, follow redirects, or request anything from them.'}
            </span>
          </li>
          <li>
            <span className="cap">Contact details are optional and private</span>
            <span>
              {'Leave the contact field empty to submit anonymously. If you give one, it is held '
                + 'privately and deleted 90 days after the case closes.'}
            </span>
          </li>
          <li>
            <span className="cap">The receipt is yours alone</span>
            <span>
              {'You get a token once. It is the only way to check the submission, and it is not '
                + 'recoverable if it is lost.'}
            </span>
          </li>
          <li>
            <span className="cap">Bounds</span>
            <span>
              {'Up to ' + String(DISPUTE_LIMITS.supportingTextMax) + ' characters, at most '
                + String(DISPUTE_LIMITS.supportingUrlMax) + ' links, and a limited number of '
                + 'submissions per address each hour. Over a bound, nothing is stored and public '
                + 'evidence is untouched.'}
            </span>
          </li>
        </ul>
          </div>
        </details>
      </section>

      <section className="region" aria-labelledby="aan-dispute-form">
        <div className="region-head">
          <h2 id="aan-dispute-form">Raise a dispute</h2>
        </div>

        {intake.configured ? (
          <DisputeForm
            action={submitDisputeAction}
            targetKind={param(params, 'kind')}
            targetId={param(params, 'target')}
          />
        ) : (
          <StateBlock
            heading="Intake is closed on this deployment"
            tone="unknown"
            marker={<p className="mono sec-ink">No submission is accepted</p>}
          >
            <p>{intake.readerDetail}</p>
            <p>No form is shown. Published evidence and corrections are unaffected.</p>
          </StateBlock>
        )}
      </section>

      <section className="region" aria-labelledby="aan-receipt">
        <div className="region-head">
          <h2 id="aan-receipt">Check a submission you already made</h2>
          <p className="sec-ink prose">
            A lookup returns the state and timestamps only, never what you wrote.
          </p>
        </div>
        {intake.configured
          ? <ReceiptLookup action={lookUpReceiptAction} />
          : (
            <p className="sec-ink prose">Intake is not configured, so there is nothing to look up.</p>
          )}
      </section>

      <section className="region" aria-labelledby="aan-public-cases">
        <div className="region-head">
          <h2 id="aan-public-cases">Public cases</h2>
          <p className="sec-ink prose">
            A public case names what it is about and its state. It never carries the submission behind it.
          </p>
        </div>

        <details className="disclosure">
          <summary>What each public case state means</summary>
          <div className="disclosure-body">
            <ul className="limits">
              {PUBLIC_CASE_STATES.map((state) => (
                <li key={state}>
                  <span className="cap">{state.split('_').join(' ')}</span>
                  <span>{PUBLIC_CASE_STATE_TEXT[state]}</span>
                </li>
              ))}
            </ul>
          </div>
        </details>

        <form method="get" action="/dispute" className="intake-form">
          <div className="field">
            <label className="cap" htmlFor="aan-case-id">Public case identifier</label>
            <input id="aan-case-id" name="case" type="text" autoComplete="off" spellCheck={false} />
            <p className="cap">Public, so it travels in the address bar. A receipt token never does.</p>
          </div>
          <p>
            <button className="btn" type="submit">Open this case</button>
          </p>
        </form>

        {caseId === undefined ? null : publicCase === null ? (
          <StateBlock heading="Not a case identifier" tone="unknown">
            <p>
              {'A public case identifier is case_ followed by 32 hexadecimal characters. Nothing '
                + 'was looked up.'}
            </p>
          </StateBlock>
        ) : publicCase.state === 'ok' ? (
          <StateBlock heading="Public case" marker={<p className="mono">{publicCase.value.publicCaseId}</p>}>
            <dl>
              <div className="kv">
                <dt>State</dt>
                <dd>{publicCase.value.state.split('_').join(' ')}</dd>
              </div>
              <div className="kv">
                <dt>About</dt>
                <dd>{publicCase.value.targetKind + ' ' + publicCase.value.targetId}</dd>
              </div>
              <div className="kv">
                <dt>Reason</dt>
                <dd>{publicCase.value.reason.split('_').join(' ')}</dd>
              </div>
              <div className="kv">
                <dt>Opened</dt>
                <dd>
                  <time dateTime={publicCase.value.openedAt}>{publicCase.value.openedAt}</time>
                </dd>
              </div>
              <div className="kv">
                <dt>Last updated</dt>
                <dd>
                  <time dateTime={publicCase.value.updatedAt}>{publicCase.value.updatedAt}</time>
                </dd>
              </div>
              <div className="kv">
                <dt>Closed</dt>
                <dd>
                  {publicCase.value.closedAt === null
                    ? 'Not closed'
                    : (
                      <time dateTime={publicCase.value.closedAt}>
                        {publicCase.value.closedAt}
                      </time>
                    )}
                </dd>
              </div>
              <div className="kv">
                <dt>Correction</dt>
                <dd>
                  {publicCase.value.correctionPublicationId === null
                    ? 'This case has produced no correction.'
                    : (
                      <a
                        href={href('/corrections', {
                          ...context,
                          pin: publicCase.value.correctionPublicationId,
                        })}
                      >
                        {publicCase.value.correctionPublicationId}
                      </a>
                    )}
                </dd>
              </div>
            </dl>
            <p>{PUBLIC_CASE_STATE_TEXT[publicCase.value.state]}</p>
          </StateBlock>
        ) : (
          <StateBlock heading="No public case" tone="unknown">
            <p>{publicCase.detail}</p>
          </StateBlock>
        )}
      </section>

      <section className="region" aria-label="Related surfaces">
        <p className="cap">
          <a href={href('/corrections', context)}>Corrections already published</a>
          {' · '}
          <a href={href('/method', context)}>How the evidence is produced</a>
        </p>
      </section>
    </PageShell>
  );
}
