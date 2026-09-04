import { mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { Value } from '@sinclair/typebox/value';

import { sha256Bytes, syncDirectory, writeDurableFile } from '../capture/files.js';
import { CaptureStore } from '../capture/store.js';
import { CaptureAttemptSchema, type CaptureAttempt } from '../contracts/index.js';
import { canonicalJson } from '../evidence/canonical.js';
import { deriveAndPersistActivity, type ActivityArtifact } from '../activity/index.js';
import {
  type CorrectionArtifactCollection,
  type EditionArtifactCollection,
} from '../editorial/types.js';
import { buildEditorialArtifacts } from '../editorial/build.js';
import type { NormalizationArtifact } from '../evidence/normalize.js';
import {
  deriveAndPersistExplanations,
  type ExplanationDerivationResult,
} from '../explanations/persist.js';
import type { ObservationArtifact } from '../observations/types.js';
import { deriveAndPersistObservations } from '../observations/derive.js';
import { deriveAndPersistTraces, type TraceArtifact } from '../traces/index.js';
import { verifyInputPack } from './input-pack.js';
import type { ArtifactPointer } from './types.js';

export interface PublicationArtifacts {
  activity: ActivityArtifact;
  normalization: NormalizationArtifact;
  traces: TraceArtifact;
  observations: ObservationArtifact;
  explanations: ExplanationDerivationResult['artifact'];
  editions: EditionArtifactCollection;
  corrections: CorrectionArtifactCollection;
}

export interface DerivedPublicationArtifacts {
  artifacts: PublicationArtifacts;
  checksums: Record<keyof PublicationArtifacts, ArtifactPointer>;
  output_path: string;
  database_path: string;
  input_pack_sha256: string;
}

async function seedPortableCapture(input: {
  raw_path: string;
  database_path: string;
  staging_path: string;
}): Promise<CaptureAttempt> {
  const attempt = JSON.parse(
    await readFile(join(input.raw_path, 'attempt.json'), 'utf8'),
  ) as unknown;
  if (!Value.Check(CaptureAttemptSchema, attempt)) {
    throw new Error('Portable capture attempt failed its public contract');
  }
  const captureAttempt = attempt as CaptureAttempt;
  if (captureAttempt.disposition !== 'captured' || captureAttempt.completed_at === null) {
    throw new Error('Clean-room derivation requires a completed captured attempt');
  }
  const store = await CaptureStore.open(input.database_path);
  try {
    store.start({
      attempt_id: captureAttempt.attempt_id,
      idempotency_key: 'publication-recompute:' + captureAttempt.attempt_id,
      source_id: captureAttempt.source_id,
      started_at: captureAttempt.started_at,
      raw_path: input.raw_path,
      staging_path: input.staging_path,
    });
    store.complete(
      captureAttempt,
      sha256Bytes(await readFile(join(input.raw_path, 'probe-report.json'))),
      sha256Bytes(await readFile(join(input.raw_path, 'checksums.json'))),
    );
    store.integrityCheck();
  } finally {
    store.close();
  }
  return captureAttempt;
}

async function writeArtifact(
  outputPath: string,
  name: keyof PublicationArtifacts,
  value: unknown,
): Promise<ArtifactPointer> {
  const path = name + '.json';
  const bytes = Buffer.from(canonicalJson(value));
  await writeDurableFile(join(outputPath, path), bytes);
  return { path, sha256: sha256Bytes(bytes) };
}

export async function derivePublicationArtifacts(input: {
  input_pack_path: string;
  clean_path: string;
}): Promise<DerivedPublicationArtifacts> {
  const pack = await verifyInputPack(input.input_pack_path);
  await mkdir(dirname(input.clean_path), { recursive: true });
  await mkdir(input.clean_path);
  const databasePath = join(input.clean_path, 'recompute.sqlite');
  await seedPortableCapture({
    raw_path: pack.raw_path,
    database_path: databasePath,
    staging_path: join(input.clean_path, '.capture-staging'),
  });

  const activityResult = await deriveAndPersistActivity({
    database_path: databasePath,
    attempt_id: pack.attempt_id,
  });
  const traceResult = await deriveAndPersistTraces({
    database_path: databasePath,
    attempt_id: pack.attempt_id,
  });
  const observationResult = await deriveAndPersistObservations({
    database_path: databasePath,
    attempt_id: pack.attempt_id,
    cutoff_at: pack.method_config.cutoff_at,
  });
  const explanationResult = await deriveAndPersistExplanations({
    database_path: databasePath,
    attempt_id: pack.attempt_id,
  });
  const artifacts: PublicationArtifacts = {
    activity: activityResult.artifact,
    normalization: traceResult.normalization,
    traces: traceResult.trace_artifact,
    observations: observationResult.artifact,
    explanations: explanationResult.artifact,
    ...buildEditorialArtifacts(pack.editorial_inputs),
  };
  const outputPath = join(input.clean_path, 'artifacts');
  await mkdir(outputPath);
  const checksums = {} as Record<keyof PublicationArtifacts, ArtifactPointer>;
  for (const name of Object.keys(artifacts).sort() as Array<keyof PublicationArtifacts>) {
    checksums[name] = await writeArtifact(outputPath, name, artifacts[name]);
  }
  await syncDirectory(outputPath);
  return {
    artifacts,
    checksums,
    output_path: outputPath,
    database_path: databasePath,
    input_pack_sha256: pack.input_pack_sha256,
  };
}
