import {
  asArray,
  asEvidenceTimestamp,
  asInteger,
  asLiteral,
  asObject,
  asSha256,
  asString,
  asStringArray,
  field,
} from './narrow.ts';
import { CAPABILITY_STATES, type CapabilityState } from './observation.ts';
import { parseSignals, type Signal } from './signals.ts';

/**
 * The machine-consumer surfaces: the Method, the capability contract, the
 * public input pack, and the schema inventory.
 *
 * Everything here exists so a reader can reproduce a Publication without
 * trusting this page: the exact rules, the exact inputs, and the digests that
 * bind them together.
 */

export type MethodConfig = {
  readonly methodVersion: string;
  readonly identityVersion: string;
  readonly normalizationVersion: string;
  readonly observationVersion: string;
  readonly traceVersion: string;
  readonly explanationVersion: string;
  readonly trailingWindowDays: number;
  readonly cutoffAt: string;
};

export type MethodRelease = {
  readonly methodReleaseVersion: string;
  readonly sourceCommit: string;
  readonly sourceTree: string;
  readonly buildSha256: string;
  readonly runtime: {
    readonly node: string;
    readonly platform: string;
    readonly architecture: string;
  };
  readonly lockfiles: readonly { readonly path: string; readonly sha256: string }[];
  readonly sourceRelease: {
    readonly kind: string;
    readonly path: string;
    readonly sha256: string;
  };
};

export type MethodDocument = {
  readonly config: MethodConfig;
  readonly release: MethodRelease;
};

/** `data` of `GET /v1/method`. */
export function parseMethod(value: unknown, path = 'response.data'): MethodDocument {
  const source = asObject(value, path);
  const config = asObject(field(source, 'config', path), path + '.config');
  const release = asObject(field(source, 'release', path), path + '.release');
  const runtime = asObject(field(release, 'runtime', path + '.release'), path + '.release.runtime');
  const sourceRelease = asObject(
    field(release, 'source_release', path + '.release'),
    path + '.release.source_release',
  );
  const configPath = path + '.config';
  const releasePath = path + '.release';
  return {
    config: {
      methodVersion: asString(field(config, 'method_version', configPath), configPath + '.method_version'),
      identityVersion: asString(
        field(config, 'identity_version', configPath),
        configPath + '.identity_version',
      ),
      normalizationVersion: asString(
        field(config, 'normalization_version', configPath),
        configPath + '.normalization_version',
      ),
      observationVersion: asString(
        field(config, 'observation_version', configPath),
        configPath + '.observation_version',
      ),
      traceVersion: asString(field(config, 'trace_version', configPath), configPath + '.trace_version'),
      explanationVersion: asString(
        field(config, 'explanation_version', configPath),
        configPath + '.explanation_version',
      ),
      trailingWindowDays: asInteger(
        field(config, 'trailing_window_days', configPath),
        configPath + '.trailing_window_days',
      ),
      cutoffAt: asEvidenceTimestamp(field(config, 'cutoff_at', configPath), configPath + '.cutoff_at'),
    },
    release: {
      methodReleaseVersion: asString(
        field(release, 'method_release_version', releasePath),
        releasePath + '.method_release_version',
      ),
      sourceCommit: asString(
        field(release, 'source_commit', releasePath),
        releasePath + '.source_commit',
      ),
      sourceTree: asString(field(release, 'source_tree', releasePath), releasePath + '.source_tree'),
      buildSha256: asSha256(field(release, 'build_sha256', releasePath), releasePath + '.build_sha256'),
      runtime: {
        node: asString(field(runtime, 'node', releasePath + '.runtime'), releasePath + '.runtime.node'),
        platform: asString(
          field(runtime, 'platform', releasePath + '.runtime'),
          releasePath + '.runtime.platform',
        ),
        architecture: asString(
          field(runtime, 'architecture', releasePath + '.runtime'),
          releasePath + '.runtime.architecture',
        ),
      },
      lockfiles: asArray(
        field(release, 'lockfiles', releasePath),
        releasePath + '.lockfiles',
      ).map((entry, index) => {
        const entryPath = releasePath + '.lockfiles[' + String(index) + ']';
        const record = asObject(entry, entryPath);
        return {
          path: asString(field(record, 'path', entryPath), entryPath + '.path'),
          sha256: asSha256(field(record, 'sha256', entryPath), entryPath + '.sha256'),
        };
      }),
      sourceRelease: {
        kind: asString(
          field(sourceRelease, 'kind', releasePath + '.source_release'),
          releasePath + '.source_release.kind',
        ),
        path: asString(
          field(sourceRelease, 'path', releasePath + '.source_release'),
          releasePath + '.source_release.path',
        ),
        sha256: asSha256(
          field(sourceRelease, 'sha256', releasePath + '.source_release'),
          releasePath + '.source_release.sha256',
        ),
      },
    },
  };
}

/* ---------- coverage ---------- */

export type Capability = {
  readonly key: string;
  readonly state: CapabilityState;
  readonly reasonCode: string;
  readonly evidenceRefs: readonly string[];
};

export type CoverageDocument = {
  readonly sourceId: string;
  readonly observedAt: string;
  readonly schemaSha256: string;
  readonly querySetSha256: string;
  readonly coverageContractSha256: string;
  readonly capabilities: readonly Capability[];
  readonly signals: readonly Signal[];
};

/** `data` of `GET /v1/coverage`. */
export function parseCoverage(value: unknown, path = 'response.data'): CoverageDocument {
  const source = asObject(value, path);
  const contract = asObject(field(source, 'capabilities', path), path + '.capabilities');
  const contractPath = path + '.capabilities';
  return {
    sourceId: asString(field(contract, 'source_id', contractPath), contractPath + '.source_id'),
    observedAt: asEvidenceTimestamp(
      field(contract, 'observed_at', contractPath),
      contractPath + '.observed_at',
    ),
    schemaSha256: asSha256(
      field(contract, 'schema_sha256', contractPath),
      contractPath + '.schema_sha256',
    ),
    querySetSha256: asSha256(
      field(contract, 'query_set_sha256', contractPath),
      contractPath + '.query_set_sha256',
    ),
    coverageContractSha256: asSha256(
      field(source, 'coverage_contract_sha256', path),
      path + '.coverage_contract_sha256',
    ),
    capabilities: asArray(
      field(contract, 'capabilities', contractPath),
      contractPath + '.capabilities',
    ).map((entry, index) => {
      const entryPath = contractPath + '.capabilities[' + String(index) + ']';
      const record = asObject(entry, entryPath);
      return {
        key: asString(field(record, 'key', entryPath), entryPath + '.key'),
        state: asLiteral(
          field(record, 'state', entryPath),
          CAPABILITY_STATES,
          entryPath + '.state',
        ),
        reasonCode: asString(field(record, 'reason_code', entryPath), entryPath + '.reason_code'),
        evidenceRefs: asStringArray(
          field(record, 'evidence_refs', entryPath),
          entryPath + '.evidence_refs',
        ),
      };
    }),
    signals: parseSignals(
      field(source, 'coverage_signals', path),
      path + '.coverage_signals',
    ),
  };
}

/* ---------- input pack ---------- */

export type InputPackFile = {
  readonly path: string;
  readonly sha256: string;
  readonly bytes: number;
  readonly url: string;
};

export type InputPackDocument = {
  readonly inputPackVersion: string;
  readonly algorithm: string;
  readonly attemptId: string;
  readonly rawRoot: string;
  readonly files: readonly InputPackFile[];
  readonly entryCount: number;
  readonly totalBytes: number;
};

/** `data` of `GET /v1/publications/{publicationId}/input-pack`. */
export function parseInputPack(value: unknown, path = 'response.data'): InputPackDocument {
  const source = asObject(value, path);
  const inventory = asObject(field(source, 'inventory', path), path + '.inventory');
  const inventoryPath = path + '.inventory';
  const files = asArray(field(source, 'files', path), path + '.files').map((entry, index) => {
    const entryPath = path + '.files[' + String(index) + ']';
    const record = asObject(entry, entryPath);
    return {
      path: asString(field(record, 'path', entryPath), entryPath + '.path'),
      sha256: asSha256(field(record, 'sha256', entryPath), entryPath + '.sha256'),
      bytes: asInteger(field(record, 'bytes', entryPath), entryPath + '.bytes'),
      url: asString(field(record, 'url', entryPath), entryPath + '.url'),
    };
  });
  const entries = asArray(field(inventory, 'entries', inventoryPath), inventoryPath + '.entries');
  return {
    inputPackVersion: asString(
      field(inventory, 'input_pack_version', inventoryPath),
      inventoryPath + '.input_pack_version',
    ),
    algorithm: asString(field(inventory, 'algorithm', inventoryPath), inventoryPath + '.algorithm'),
    attemptId: asString(field(inventory, 'attempt_id', inventoryPath), inventoryPath + '.attempt_id'),
    rawRoot: asString(field(inventory, 'raw_root', inventoryPath), inventoryPath + '.raw_root'),
    files,
    entryCount: entries.length,
    totalBytes: files.reduce((total, file) => total + file.bytes, 0),
  };
}

/* ---------- schema inventory ---------- */

export type SchemaEntry = {
  readonly name: string;
  readonly version: number;
  readonly sha256: string;
  readonly bytes: number;
  readonly url: string;
  readonly source: 'publication' | 'runtime';
};

/** `data` of `GET /v1/schemas`. */
export function parseSchemaInventory(
  value: unknown,
  path = 'response.data',
): readonly SchemaEntry[] {
  const source = asObject(value, path);
  return asArray(field(source, 'schemas', path), path + '.schemas').map((entry, index) => {
    const entryPath = path + '.schemas[' + String(index) + ']';
    const record = asObject(entry, entryPath);
    return {
      name: asString(field(record, 'name', entryPath), entryPath + '.name'),
      version: asInteger(field(record, 'version', entryPath), entryPath + '.version'),
      sha256: asSha256(field(record, 'sha256', entryPath), entryPath + '.sha256'),
      bytes: asInteger(field(record, 'bytes', entryPath), entryPath + '.bytes'),
      url: asString(field(record, 'url', entryPath), entryPath + '.url'),
      source: asLiteral(
        field(record, 'source', entryPath),
        ['publication', 'runtime'] as const,
        entryPath + '.source',
      ),
    };
  });
}

/* ---------- discovery ---------- */

export type Discovery = {
  readonly name: string;
  readonly product: string;
  readonly apiVersion: string;
  readonly apiBase: string;
  readonly openapiUrl: string;
  readonly statusUrl: string;
  readonly currentPublicationUrl: string;
  readonly officialVaraProduct: boolean;
};

/** The whole body of `GET /.well-known/aan-tv.json`. It carries no envelope. */
export function parseDiscovery(value: unknown, path = 'response'): Discovery {
  const source = asObject(value, path);
  return {
    name: asString(field(source, 'name', path), path + '.name'),
    product: asString(field(source, 'product', path), path + '.product'),
    apiVersion: asString(field(source, 'api_version', path), path + '.api_version'),
    apiBase: asString(field(source, 'api_base', path), path + '.api_base'),
    openapiUrl: asString(field(source, 'openapi_url', path), path + '.openapi_url'),
    statusUrl: asString(field(source, 'status_url', path), path + '.status_url'),
    currentPublicationUrl: asString(
      field(source, 'current_publication_url', path),
      path + '.current_publication_url',
    ),
    officialVaraProduct: field(source, 'official_vara_product', path) === true,
  };
}
