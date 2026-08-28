import { Identifier } from '@/components/evidence/Identifier.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import type { Provenance, SourceSummary } from '@/lib/api/model.ts';

/**
 * The hashes a reader needs to reproduce this Publication without trusting this
 * page: the public input pack, the pinned Method release, the source contract
 * digests, and each sealed derived artifact.
 *
 * Proof blue always travels with the word `hash` or the artifact name, so the
 * colour is never the only thing marking a value as a digest.
 */
export function ProvenanceRail({
  provenance,
  source,
  headingId = domId('provenance'),
}: {
  readonly provenance: Provenance;
  readonly source: SourceSummary;
  readonly headingId?: string;
}) {
  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>Provenance</h2>
        <p className="cap">Content-addressed inputs and sealed outputs</p>
      </div>

      <div className="proof-block">
        <span className="cap">Public input pack · SHA-256</span>
        <Identifier value={provenance.inputPackSha256} label="Input pack hash" kind="proof" />
        <p className="sec-ink" style={{ fontSize: '13px' }}>
          The digest of the exact checksum inventory naming every input byte this Publication was
          built from.
        </p>
      </div>

      <div className="proof-block">
        <span className="cap">Method release · SHA-256</span>
        <Identifier
          value={provenance.methodReleaseSha256}
          label="Method release hash"
          kind="proof"
        />
        <p className="sec-ink" style={{ fontSize: '13px' }}>
          Pins the source commit, lockfile digests, runtime and build that produced these artifacts.
        </p>
      </div>

      <div className="proof-block">
        <span className="cap">Source contract · capture state</span>
        <p className="mono">{source.captureState}</p>
        <span className="cap dev-only">Capability contract · SHA-256</span>
        <span className="dev-only">
          <Identifier
            value={source.capabilityContractSha256}
            label="Capability contract hash"
            kind="proof"
          />
        </span>
        <span className="cap dev-only">Coverage contract · SHA-256</span>
        <span className="dev-only">
          <Identifier
            value={source.coverageContractSha256}
            label="Coverage contract hash"
            kind="proof"
          />
        </span>
      </div>

      <div className="proof-block dev-only">
        <span className="cap">Derived artifacts sealed in the core</span>
        <dl>
          {provenance.artifacts.map((artifact) => (
            <div className="kv" key={artifact.name}>
              <dt>{artifact.name}</dt>
              <dd>
                <Identifier
                  value={artifact.sha256}
                  label={artifact.name + ' artifact hash'}
                  kind="proof"
                />
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="proof-block dev-only">
        <span className="cap">Manifest</span>
        <p className="mono">{provenance.manifestUrl}</p>
      </div>
    </section>
  );
}
