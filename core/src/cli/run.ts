import { readFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';

import {
  CaptureRejectedError,
  LiveSourceAdapter,
  captureEvidence,
  loadVaraSourceConfig,
  migrateCaptureDatabase,
  probeVaraSource,
  refreshOperationalStatus,
  recoverCaptures,
  replayEvidence,
} from '../capture/index.js';
import { openIdentityIndex } from '../identity/index.js';
import { deriveAndPersistTraces } from '../traces/index.js';
import { deriveAndPersistObservations } from '../observations/derive.js';
import {
  deriveAndPersistExplanations,
  type ExplanationDerivationResult,
} from '../explanations/persist.js';
import {
  publishFromLocalCheckout,
  type CliPublicationBuildInput,
} from './commands/publish.js';
import { recomputePublicationFromCli } from './commands/recompute.js';
import {
  verifyPublicationFromCli,
  type CliPublicationVerifyInput,
} from './commands/verify-publication.js';
import { serveReadApi, type CliReadServerInput } from './commands/serve.js';
import {
  closeDispute,
  retainDisputes,
  serveDisputeIntake,
  triageDispute,
  type CliDisputeCloseInput,
  type CliDisputeTriageInput,
  type CliIntakeServerInput,
} from './commands/dispute.js';
import {
  validateEditionFromCli,
  type CliEditionValidateInput,
} from './commands/edition.js';
import {
  validateCorrectionFromCli,
  type CliCorrectionValidateInput,
} from './commands/correction.js';
import { ingestDisputeSpool } from '../disputes/ingest.js';

export interface CliIO {
  args: string[];
  stdout: (line: string) => void;
  stderr: (line: string) => void;
}

interface CliCaptureInput {
  state_root: string;
  database_path: string;
  raw_root: string;
  idempotency_key: string;
  attempt_id?: string;
}

interface CliRecoveryInput {
  state_root: string;
  database_path: string;
}

interface CliMonitorInput {
  state_root: string;
}

export interface CliDependencies {
  sourceProbe?: () => Promise<unknown>;
  sourceMonitor?: (input: CliMonitorInput) => Promise<unknown>;
  sourceCapture?: (input: CliCaptureInput) => Promise<unknown>;
  sourceRecover?: (input: CliRecoveryInput) => Promise<unknown>;
  sourceReplay?: (rawPath: string) => Promise<unknown>;
  databaseMigrate?: (databasePath: string) => Promise<unknown>;
  identityBuild?: (input: {
    database_path: string;
    attempt_id: string;
  }) => Promise<unknown>;
  traceBuild?: (input: {
    database_path: string;
    attempt_id: string;
  }) => Promise<unknown>;
  observationBuild?: (input: {
    database_path: string;
    attempt_id: string;
    cutoff_at: string;
  }) => Promise<unknown>;
  explanationBuild?: (input: {
    database_path: string;
    attempt_id: string;
  }) => Promise<ExplanationDerivationResult>;
  publicationBuild?: (input: CliPublicationBuildInput) => Promise<unknown>;
  publicationVerify?: (input: CliPublicationVerifyInput) => Promise<unknown>;
  publicationRecompute?: (input: {
    publication_path: string;
    clean_root: string;
    public_key_path: string;
  }) => Promise<unknown>;
  readServerServe?: (input: CliReadServerInput) => Promise<unknown>;
  intakeServerServe?: (input: CliIntakeServerInput) => Promise<unknown>;
  disputeTriage?: (input: CliDisputeTriageInput) => Promise<unknown>;
  disputeClose?: (input: CliDisputeCloseInput) => Promise<unknown>;
  disputeRetain?: (input: { spool_root: string }) => Promise<unknown>;
  editionValidate?: (input: CliEditionValidateInput) => Promise<unknown>;
  correctionValidate?: (input: CliCorrectionValidateInput) => Promise<unknown>;
  disputeIngest?: (input: { spool_root: string; database_path: string }) => Promise<unknown>;
}

async function defaultSourceProbe(): Promise<unknown> {
  return probeVaraSource({
    adapter: new LiveSourceAdapter(),
    config: loadVaraSourceConfig(process.env),
  });
}

async function defaultSourceCapture(input: CliCaptureInput): Promise<unknown> {
  return captureEvidence({
    adapter: new LiveSourceAdapter(),
    config: loadVaraSourceConfig(process.env),
    state_root: input.state_root,
    database_path: input.database_path,
    raw_root: input.raw_root,
    idempotency_key: input.idempotency_key,
    ...(input.attempt_id ? { attempt_id: () => input.attempt_id! } : {}),
  });
}

async function defaultSourceMonitor(input: CliMonitorInput): Promise<unknown> {
  return refreshOperationalStatus({
    adapter: new LiveSourceAdapter(),
    config: loadVaraSourceConfig(process.env),
    state_root: input.state_root,
  });
}

const DefaultDependencies: Required<CliDependencies> = {
  sourceProbe: defaultSourceProbe,
  sourceMonitor: defaultSourceMonitor,
  sourceCapture: defaultSourceCapture,
  sourceRecover: recoverCaptures,
  sourceReplay: async (rawPath) => replayEvidence({ raw_path: rawPath }),
  databaseMigrate: migrateCaptureDatabase,
  identityBuild: async (input) => (await openIdentityIndex(input)).snapshot,
  traceBuild: deriveAndPersistTraces,
  observationBuild: deriveAndPersistObservations,
  explanationBuild: deriveAndPersistExplanations,
  publicationBuild: publishFromLocalCheckout,
  publicationVerify: verifyPublicationFromCli,
  publicationRecompute: recomputePublicationFromCli,
  readServerServe: serveReadApi,
  intakeServerServe: serveDisputeIntake,
  disputeTriage: triageDispute,
  disputeClose: closeDispute,
  disputeRetain: retainDisputes,
  editionValidate: validateEditionFromCli,
  correctionValidate: validateCorrectionFromCli,
  disputeIngest: ingestDisputeSpool,
};

function parseFlags(args: string[], allowed: ReadonlySet<string>): Map<string, string> {
  const values = new Map<string, string>();
  for (let offset = 0; offset < args.length; offset += 2) {
    const flag = args[offset];
    const value = args[offset + 1];
    if (!flag || !allowed.has(flag)) throw new Error('Unknown option: ' + (flag ?? ''));
    if (!value || value.startsWith('--')) throw new Error('Missing value for ' + flag);
    if (values.has(flag)) throw new Error('Duplicate option: ' + flag);
    values.set(flag, value);
  }
  return values;
}

function requireFlag(flags: Map<string, string>, name: string): string {
  const value = flags.get(name);
  if (!value) throw new Error('Missing required option: ' + name);
  return value;
}

function parsePort(value: string): number {
  if (!/^[1-9][0-9]*$/.test(value)) throw new Error('Port must be an integer');
  const port = Number(value);
  if (port > 65_535) throw new Error('Port must be between 1 and 65535');
  return port;
}

function resolveEditorialPath(value: string): string {
  return value.startsWith('editorial/') && basename(process.cwd()) === 'core'
    ? resolve(process.cwd(), '..', value)
    : resolve(value);
}

function captureInput(args: string[]): CliCaptureInput {
  const flags = parseFlags(args, new Set([
    '--state-root',
    '--database',
    '--raw',
    '--idempotency-key',
    '--attempt-id',
  ]));
  const explicitStateRoot = flags.get('--state-root');
  const databasePath = flags.get('--database')
    ?? (explicitStateRoot ? join(explicitStateRoot, 'aan-tv.sqlite') : undefined);
  if (!databasePath) throw new Error('Provide --state-root or --database');
  const stateRoot = resolve(explicitStateRoot ?? dirname(databasePath));
  const now = new Date();
  return {
    state_root: stateRoot,
    database_path: resolve(databasePath),
    raw_root: resolve(flags.get('--raw') ?? join(stateRoot, 'raw')),
    idempotency_key: flags.get('--idempotency-key')
      ?? 'capture-' + now.toISOString().slice(0, 16),
    ...(flags.get('--attempt-id') ? { attempt_id: flags.get('--attempt-id')! } : {}),
  };
}

function replayPath(args: string[]): string {
  const flags = parseFlags(args, new Set(['--raw', '--attempt', '--raw-root', '--database']));
  const direct = flags.get('--raw');
  if (direct) return resolve(direct);
  const attempt = requireFlag(flags, '--attempt');
  const rawRoot = flags.get('--raw-root')
    ?? (flags.get('--database') ? join(dirname(flags.get('--database')!), 'raw') : undefined);
  if (!rawRoot) throw new Error('Replay by attempt requires --raw-root or --database');
  return resolve(rawRoot, attempt);
}

function recoveryInput(args: string[]): CliRecoveryInput {
  const flags = parseFlags(args, new Set(['--state-root', '--database']));
  const explicitStateRoot = flags.get('--state-root');
  const databasePath = flags.get('--database')
    ?? (explicitStateRoot ? join(explicitStateRoot, 'aan-tv.sqlite') : undefined);
  if (!databasePath) throw new Error('Provide --state-root or --database');
  return {
    state_root: resolve(explicitStateRoot ?? dirname(databasePath)),
    database_path: resolve(databasePath),
  };
}

async function emitCommand(
  io: CliIO,
  operation: () => Promise<unknown>,
): Promise<number> {
  try {
    io.stdout(JSON.stringify(await operation(), null, 2));
    return 0;
  } catch (error) {
    if (error instanceof CaptureRejectedError) {
      io.stderr(JSON.stringify(error.result, null, 2));
      return 3;
    } else {
      io.stderr(error instanceof Error ? error.message : String(error));
    }
    return 1;
  }
}

async function emitMonitorCommand(
  io: CliIO,
  operation: () => Promise<unknown>,
): Promise<number> {
  try {
    const result = await operation();
    io.stdout(JSON.stringify(result, null, 2));
    if (
      result !== null
      && typeof result === 'object'
      && 'state' in result
      && (result.state === 'degraded' || result.state === 'unavailable')
    ) return 3;
    return 0;
  } catch (error) {
    io.stderr(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

export async function runCli(
  io: CliIO,
  dependencies: CliDependencies = {},
): Promise<number> {
  const args = io.args[0] === '--' ? io.args.slice(1) : io.args;
  const resolvedDependencies = { ...DefaultDependencies, ...dependencies };

  if (args.length === 1 && (args[0] === '--version' || args[0] === '-V')) {
    const manifest = JSON.parse(
      await readFile(new URL('../../package.json', import.meta.url), 'utf8'),
    ) as { name: string; version: string };
    io.stdout(manifest.name + ' ' + manifest.version);
    return 0;
  }

  if (args.length === 1 && (args[0] === '--help' || args[0] === '-h')) {
    io.stdout([
      'AAN-TV evidence backend',
      '',
      'Commands:',
      '  source probe    Inspect source capabilities without writing',
      '  source monitor  Refresh only the mutable source-health clock',
      '  source capture  Capture a bounded evidence snapshot',
      '  source replay   Replay a frozen capture without network access',
      '  source recover  Reconcile interrupted captures without source access',
      '  db migrate      Prepare and verify the SQLite evidence database',
      '  identity build  Resolve captured registry declarations and coverage',
      '  trace build     Normalize, construct, and persist evidence-bounded traces',
      '  observe         Derive and persist neutral signals at a frozen cutoff',
      '  explain         Render one persisted trace or exact-window explanation',
      '  publish build   Build, sign, validate, and atomically promote a publication',
      '  publish verify  Verify an immutable publication entirely from disk',
      '  recompute       Reproduce a publication core from its public input pack',
      '  serve           Serve the verified publication-bound v1 read interface',
      '  intake serve    Serve the isolated bounded dispute intake interface',
      '  dispute triage  Open or reject a private dispute receipt',
      '  dispute close   Close a public dispute case, optionally with a correction',
      '  dispute retain  Delete private dispute material at policy cutoffs',
      '  dispute ingest  Project sanitized receipt and public-case state into SQLite',
      '  edition validate  Validate approval and evidence for one Edition source',
      '  correction validate  Validate one immutable correction source',
    ].join('\n'));
    return 0;
  }

  if (args[0] === 'source' && args[1] === 'probe' && args.length === 2) {
    return emitCommand(io, resolvedDependencies.sourceProbe);
  }

  if (args[0] === 'source' && args[1] === 'monitor') {
    try {
      const flags = parseFlags(args.slice(2), new Set(['--state-root']));
      const stateRoot = resolve(requireFlag(flags, '--state-root'));
      return emitMonitorCommand(
        io,
        () => resolvedDependencies.sourceMonitor({ state_root: stateRoot }),
      );
    } catch (error) {
      io.stderr(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }

  if (args[0] === 'source' && args[1] === 'capture') {
    try {
      const input = captureInput(args.slice(2));
      return emitCommand(io, () => resolvedDependencies.sourceCapture(input));
    } catch (error) {
      io.stderr(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }

  if (args[0] === 'source' && args[1] === 'replay') {
    try {
      const rawPath = replayPath(args.slice(2));
      return emitCommand(io, () => resolvedDependencies.sourceReplay(rawPath));
    } catch (error) {
      io.stderr(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }

  if (args[0] === 'source' && args[1] === 'recover') {
    try {
      const input = recoveryInput(args.slice(2));
      return emitCommand(io, () => resolvedDependencies.sourceRecover(input));
    } catch (error) {
      io.stderr(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }

  if (args[0] === 'db' && args[1] === 'migrate') {
    try {
      const flags = parseFlags(args.slice(2), new Set(['--database']));
      const databasePath = resolve(requireFlag(flags, '--database'));
      return emitCommand(io, () => resolvedDependencies.databaseMigrate(databasePath));
    } catch (error) {
      io.stderr(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }

  if (args[0] === 'identity' && args[1] === 'build') {
    try {
      const flags = parseFlags(args.slice(2), new Set(['--database', '--attempt']));
      const databasePath = resolve(requireFlag(flags, '--database'));
      const attemptId = requireFlag(flags, '--attempt');
      return emitCommand(io, () => resolvedDependencies.identityBuild({
        database_path: databasePath,
        attempt_id: attemptId,
      }));
    } catch (error) {
      io.stderr(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }

  if (args[0] === 'trace' && args[1] === 'build') {
    try {
      const flags = parseFlags(args.slice(2), new Set(['--database', '--attempt']));
      const databasePath = resolve(requireFlag(flags, '--database'));
      const attemptId = requireFlag(flags, '--attempt');
      return emitCommand(io, () => resolvedDependencies.traceBuild({
        database_path: databasePath,
        attempt_id: attemptId,
      }));
    } catch (error) {
      io.stderr(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }

  if (args[0] === 'observe') {
    try {
      const flags = parseFlags(args.slice(1), new Set(['--database', '--attempt', '--at']));
      const databasePath = resolve(requireFlag(flags, '--database'));
      const attemptId = requireFlag(flags, '--attempt');
      const cutoffAt = requireFlag(flags, '--at');
      return emitCommand(io, () => resolvedDependencies.observationBuild({
        database_path: databasePath,
        attempt_id: attemptId,
        cutoff_at: cutoffAt,
      }));
    } catch (error) {
      io.stderr(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }

  if (args[0] === 'explain') {
    try {
      const flags = parseFlags(
        args.slice(1),
        new Set(['--database', '--attempt', '--trace', '--window', '--format']),
      );
      const databasePath = resolve(requireFlag(flags, '--database'));
      const attemptId = requireFlag(flags, '--attempt');
      const format = requireFlag(flags, '--format');
      if (format !== 'json') throw new Error('Unsupported explanation format: ' + format);
      const traceId = flags.get('--trace');
      const windowKind = flags.get('--window');
      if ((traceId === undefined) === (windowKind === undefined)) {
        throw new Error('Provide exactly one of --trace or --window');
      }
      if (traceId !== undefined && !/^(?:trace|cluster)_[a-f0-9]{64}$/.test(traceId)) {
        throw new Error('Invalid explanation trace ID');
      }
      if (windowKind !== undefined && windowKind !== 'current' && windowKind !== 'previous') {
        throw new Error('Explanation window must be current or previous');
      }
      return emitCommand(io, async () => {
        const result = await resolvedDependencies.explanationBuild({
          database_path: databasePath,
          attempt_id: attemptId,
        });
        const explanation = result.artifact.explanations.find((item) => (
          traceId !== undefined
            ? item.subject.kind === 'trace' && item.subject.trace_id === traceId
            : item.subject.kind === 'network_window'
              && item.subject.window_kind === windowKind
        ));
        if (!explanation) throw new Error('Requested explanation subject was not found');
        const artifactAnchors = {
          schema_version: result.artifact.schema_version,
          explanation_method_version: result.artifact.explanation_method_version,
          method_config_sha256: result.artifact.method_config_sha256,
          attempt_id: result.artifact.attempt_id,
          normalization_input_sha256: result.artifact.normalization_input_sha256,
          trace_semantic_sha256: result.artifact.trace_semantic_sha256,
          observation_semantic_sha256: result.artifact.observation_semantic_sha256,
          capability_contract_sha256: result.artifact.capability_contract_sha256,
          coverage_contract_sha256: result.artifact.coverage_contract_sha256,
          explanation_input_sha256: result.artifact.explanation_input_sha256,
          semantic_sha256: result.artifact.semantic_sha256,
        };
        return {
          ...artifactAnchors,
          explanation,
          persistence: result.persistence,
        };
      });
    } catch (error) {
      io.stderr(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }

  if (args[0] === 'publish' && args[1] === 'build') {
    try {
      const flags = parseFlags(args.slice(2), new Set([
        '--database', '--status', '--attempt', '--out', '--key', '--key-id', '--publisher',
        '--editorial-root', '--predecessor', '--correction-of', '--promotion',
        '--trusted-public-keys',
      ]));
      const promotion = flags.get('--promotion') ?? 'current';
      if (promotion !== 'current' && promotion !== 'candidate') {
        throw new Error('Publication promotion must be current or candidate');
      }
      const input: CliPublicationBuildInput = {
        database_path: resolve(requireFlag(flags, '--database')),
        ...(flags.get('--status')
          ? { operational_status_path: resolve(flags.get('--status')!) }
          : {}),
        attempt_id: requireFlag(flags, '--attempt'),
        publication_root: resolve(requireFlag(flags, '--out')),
        private_key_path: resolve(requireFlag(flags, '--key')),
        key_id: requireFlag(flags, '--key-id'),
        publisher_id: requireFlag(flags, '--publisher'),
        promote: promotion === 'current',
        ...(flags.get('--trusted-public-keys')
          ? { trusted_public_keys_path: resolve(flags.get('--trusted-public-keys')!) }
          : {}),
        ...(flags.get('--editorial-root')
          ? { editorial_root: resolveEditorialPath(flags.get('--editorial-root')!) }
          : {}),
        ...(flags.get('--predecessor')
          ? { predecessor_publication_id: flags.get('--predecessor')! }
          : {}),
        ...(flags.get('--correction-of')
          ? { correction_of_publication_id: flags.get('--correction-of')! }
          : {}),
      };
      if (input.predecessor_publication_id
        && !/^pub_[a-f0-9]{64}$/.test(input.predecessor_publication_id)) {
        throw new Error('Predecessor Publication ID was invalid');
      }
      if (input.correction_of_publication_id
        && !/^pub_[a-f0-9]{64}$/.test(input.correction_of_publication_id)) {
        throw new Error('Correction target Publication ID was invalid');
      }
      return emitCommand(io, () => resolvedDependencies.publicationBuild(input));
    } catch (error) {
      io.stderr(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }

  if (args[0] === 'publish' && args[1] === 'verify') {
    try {
      const flags = parseFlags(args.slice(2), new Set([
        '--publication', '--root', '--public-key',
      ]));
      const publication = requireFlag(flags, '--publication');
      const publicationPath = /^pub_[a-f0-9]{64}$/.test(publication)
        ? resolve(requireFlag(flags, '--root'), publication)
        : resolve(publication);
      const input: CliPublicationVerifyInput = {
        publication_path: publicationPath,
        public_key_path: resolve(requireFlag(flags, '--public-key')),
      };
      return emitCommand(io, () => resolvedDependencies.publicationVerify(input));
    } catch (error) {
      io.stderr(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }

  if (args[0] === 'recompute') {
    try {
      const flags = parseFlags(args.slice(1), new Set(['--bundle', '--clean', '--public-key']));
      const input = {
        publication_path: resolve(requireFlag(flags, '--bundle')),
        clean_root: resolve(requireFlag(flags, '--clean')),
        public_key_path: resolve(requireFlag(flags, '--public-key')),
      };
      return emitCommand(io, () => resolvedDependencies.publicationRecompute(input));
    } catch (error) {
      io.stderr(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }

  if (args[0] === 'edition' && args[1] === 'validate') {
    try {
      const editionPath = args[2];
      if (!editionPath || editionPath.startsWith('--')) {
        throw new Error('Edition validate requires a Markdown path');
      }
      const flags = parseFlags(
        args.slice(3),
        new Set(['--publication-root', '--public-key']),
      );
      const input: CliEditionValidateInput = {
        edition_path: resolveEditorialPath(editionPath),
        publication_root: resolve(requireFlag(flags, '--publication-root')),
        public_key_path: resolve(requireFlag(flags, '--public-key')),
      };
      return emitCommand(io, () => resolvedDependencies.editionValidate(input));
    } catch (error) {
      io.stderr(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }

  if (args[0] === 'correction' && args[1] === 'validate') {
    try {
      const correctionPath = args[2];
      if (!correctionPath || correctionPath.startsWith('--')) {
        throw new Error('Correction validate requires a JSON path');
      }
      const flags = parseFlags(
        args.slice(3),
        new Set(['--publication-root', '--public-key']),
      );
      const input: CliCorrectionValidateInput = {
        correction_path: resolveEditorialPath(correctionPath),
        publication_root: resolve(requireFlag(flags, '--publication-root')),
        public_key_path: resolve(requireFlag(flags, '--public-key')),
      };
      return emitCommand(io, () => resolvedDependencies.correctionValidate(input));
    } catch (error) {
      io.stderr(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }

  if (args[0] === 'intake' && args[1] === 'serve') {
    try {
      const flags = parseFlags(args.slice(2), new Set([
        '--spool', '--rate-limit-secret-file', '--host', '--port', '--cors-origin',
      ]));
      const input: CliIntakeServerInput = {
        spool_root: resolve(requireFlag(flags, '--spool')),
        rate_limit_secret_path: resolve(requireFlag(flags, '--rate-limit-secret-file')),
        host: flags.get('--host') ?? '127.0.0.1',
        port: parsePort(flags.get('--port') ?? '3001'),
        cors_origin: requireFlag(flags, '--cors-origin'),
      };
      return emitCommand(io, () => resolvedDependencies.intakeServerServe(input));
    } catch (error) {
      io.stderr(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }

  if (args[0] === 'dispute' && args[1] === 'triage') {
    try {
      const receiptToken = args[2];
      if (!receiptToken || !/^receipt_[A-Za-z0-9_-]{43}$/.test(receiptToken)) {
        throw new Error('Dispute receipt token was invalid');
      }
      const flags = parseFlags(
        args.slice(3),
        new Set(['--spool', '--decision', '--operator']),
      );
      const decision = requireFlag(flags, '--decision');
      if (decision !== 'open' && decision !== 'reject') {
        throw new Error('Dispute decision must be open or reject');
      }
      const input: CliDisputeTriageInput = {
        spool_root: resolve(requireFlag(flags, '--spool')),
        receipt_token: receiptToken,
        decision,
        operator_id: requireFlag(flags, '--operator'),
      };
      return emitCommand(io, () => resolvedDependencies.disputeTriage(input));
    } catch (error) {
      io.stderr(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }

  if (args[0] === 'dispute' && args[1] === 'close') {
    try {
      const publicCaseId = args[2];
      if (!publicCaseId || !/^case_[a-f0-9]{32}$/.test(publicCaseId)) {
        throw new Error('Public dispute case ID was invalid');
      }
      const flags = parseFlags(
        args.slice(3),
        new Set(['--spool', '--operator', '--correction-publication']),
      );
      const correctionPublicationId = flags.get('--correction-publication') ?? null;
      if (
        correctionPublicationId !== null
        && !/^pub_[a-f0-9]{64}$/.test(correctionPublicationId)
      ) {
        throw new Error('Correction publication ID was invalid');
      }
      const input: CliDisputeCloseInput = {
        spool_root: resolve(requireFlag(flags, '--spool')),
        public_case_id: publicCaseId,
        operator_id: requireFlag(flags, '--operator'),
        correction_publication_id: correctionPublicationId,
      };
      return emitCommand(io, () => resolvedDependencies.disputeClose(input));
    } catch (error) {
      io.stderr(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }

  if (args[0] === 'dispute' && args[1] === 'retain') {
    try {
      const flags = parseFlags(args.slice(2), new Set(['--spool']));
      const input = { spool_root: resolve(requireFlag(flags, '--spool')) };
      return emitCommand(io, () => resolvedDependencies.disputeRetain(input));
    } catch (error) {
      io.stderr(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }

  if (args[0] === 'dispute' && args[1] === 'ingest') {
    try {
      const flags = parseFlags(args.slice(2), new Set(['--spool', '--database']));
      const input = {
        spool_root: resolve(requireFlag(flags, '--spool')),
        database_path: resolve(requireFlag(flags, '--database')),
      };
      return emitCommand(io, () => resolvedDependencies.disputeIngest(input));
    } catch (error) {
      io.stderr(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }

  if (args[0] === 'serve') {
    try {
      const flags = parseFlags(args.slice(1), new Set([
        '--publication-root', '--status', '--public-key', '--host', '--port', '--cors-origin',
        '--public-base-url',
      ]));
      const input: CliReadServerInput = {
        publication_root: resolve(requireFlag(flags, '--publication-root')),
        operational_status_path: resolve(requireFlag(flags, '--status')),
        public_key_path: resolve(requireFlag(flags, '--public-key')),
        host: flags.get('--host') ?? '127.0.0.1',
        port: parsePort(flags.get('--port') ?? '3000'),
        cors_origin: requireFlag(flags, '--cors-origin'),
        public_base_url: requireFlag(flags, '--public-base-url'),
      };
      return emitCommand(io, () => resolvedDependencies.readServerServe(input));
    } catch (error) {
      io.stderr(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }

  io.stderr('Run with --help to see available commands.');
  return 2;
}
