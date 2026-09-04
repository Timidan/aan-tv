import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Value } from '@sinclair/typebox/value';
import { Ajv } from 'ajv';
import { afterEach, describe, expect, test } from 'vitest';

import { contentSha256 } from '../../src/evidence/canonical.js';
import { buildExplanationArtifact } from '../../src/explanations/derive.js';
import { ExplanationArtifactSchema } from '../../src/explanations/types.js';
import { validateExplanationArtifact } from '../../src/explanations/validator.js';
import { deriveAndPersistObservations } from '../../src/observations/derive.js';
import { deriveAndPersistTraces } from '../../src/traces/index.js';
import { renderPublicSchemas } from '../../scripts/generate-schemas.js';
import {
  createDerivationCapture,
  programA,
  programB,
  programC,
  distinctOwner,
  sharedOwner,
  walletA,
  type FixtureInteraction,
} from '../helpers/derivation-fixture.js';

const roots: string[] = [];
const cutoffAt = '2026-08-23T18:05:14.000Z';
const currentStart = Date.parse('2026-08-09T18:05:14.000Z');
const integrationTimeoutMs = 15_000;

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

function interaction(input: {
  id: string;
  offset_ms: number;
  caller: string;
  callee: string;
}): FixtureInteraction {
  const label = (address: string): string | null => address === programA
    ? 'alpha'
    : address === programB
      ? 'beta'
      : address === programC
        ? 'gamma'
        : null;
  return {
    id: input.id,
    caller: input.caller,
    callerHandle: label(input.caller),
    callerKind: label(input.caller) === null ? 'Participant' : 'Application',
    callee: input.callee,
    calleeHandle: label(input.callee),
    origin: label(input.caller) === null ? 'wallet_initiated' : 'program_initiated',
    substrateBlockNumber: 100,
    substrateBlockTs: String(currentStart + input.offset_ms),
  };
}

describe('T07 explanation derivation', () => {
  test('explains complex traces and both exact windows from one evidence boundary', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-explanation-build-'));
    roots.push(root);
    const fixture = await createDerivationCapture({
      state_root: root,
      registry: [
        {
          id: programA,
          handle: '<script>Trust Score Agent</script>',
          owner: sharedOwner,
        },
        { id: programB, handle: 'beta', owner: sharedOwner },
        { id: programC, handle: 'gamma', owner: distinctOwner },
      ],
      current: [
        interaction({ id: 'current:1', offset_ms: 1_000, caller: programA, callee: programB }),
        interaction({ id: 'current:2', offset_ms: 2_000, caller: programA, callee: programC }),
        interaction({ id: 'current:3', offset_ms: 3_000, caller: programC, callee: programB }),
        interaction({ id: 'current:4', offset_ms: 4_000, caller: programB, callee: programA }),
        interaction({ id: 'current:5', offset_ms: 5_000, caller: programA, callee: programB }),
        interaction({ id: 'current:6', offset_ms: 500, caller: walletA, callee: programA }),
      ],
    });
    const traceResult = await deriveAndPersistTraces({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
    });
    const observationResult = await deriveAndPersistObservations({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
      cutoff_at: cutoffAt,
    });

    const artifact = buildExplanationArtifact({
      normalization: traceResult.normalization,
      trace_artifact: traceResult.trace_artifact,
      observation_artifact: observationResult.artifact,
    });

    expect(Value.Check(ExplanationArtifactSchema, artifact)).toBe(true);
    const renderedSchema = renderPublicSchemas().get('explanation.schema.json');
    if (renderedSchema === undefined) throw new Error('Missing generated explanation schema');
    const validateGeneratedSchema = new Ajv({ allErrors: true, strict: true })
      .compile(JSON.parse(renderedSchema) as object);
    expect(validateGeneratedSchema(artifact)).toBe(true);
    expect(artifact.attempt_id).toBe(fixture.attempt_id);
    expect(artifact.trace_semantic_sha256).toBe(traceResult.trace_artifact.semantic_sha256);
    expect(artifact.observation_semantic_sha256).toBe(observationResult.artifact.semantic_sha256);
    expect(artifact.explanations.filter((item) => item.subject.kind === 'trace'))
      .toHaveLength(traceResult.trace_artifact.traces.length);
    expect(artifact.explanations.filter((item) => item.subject.kind === 'network_window'))
      .toHaveLength(2);

    const traceExplanation = artifact.explanations.find((item) => item.subject.kind === 'trace');
    expect(traceExplanation).toBeDefined();
    expect(new Set(traceExplanation!.claims.map((claim) => claim.kind))).toEqual(new Set([
      'trace_overview',
      'queued_observation',
      'fan_out',
      'fan_in',
      'directed_cycle_witness',
      'repeated_directed_pair',
      'unknown_participant',
      'context_grouping',
      'same_declared_owner',
    ]));
    expect(JSON.stringify(traceExplanation)).not.toContain('looks successful');
    const normalTexts = Object.values(traceExplanation!.views.normal_user.sections)
      .flatMap((sentences) => sentences.map((sentence) => sentence.text));
    expect(normalTexts.some((text) => text.includes('\\u003cscript\\u003eTrust Score Agent')))
      .toBe(true);
    expect(normalTexts.every((text) => !text.includes('<script>'))).toBe(true);
    const fabricatedIntent = structuredClone(artifact) as unknown as {
      explanations: Array<{ claims: Array<{ facts: Record<string, unknown> }> }>;
    };
    fabricatedIntent.explanations[0]!.claims[0]!.facts.intent = 'collaboration';
    expect(validateGeneratedSchema(fabricatedIntent)).toBe(false);

    const previous = artifact.explanations.find((item) => (
      item.subject.kind === 'network_window' && item.subject.window_kind === 'previous'
    ));
    expect(previous?.claims.some((claim) => claim.kind === 'quiet_window')).toBe(true);
    expect(previous?.claims.filter((claim) => claim.kind === 'expression_unavailable'))
      .toHaveLength(6);

    expect(artifact.explanations.map((explanation) => ({
      subject: explanation.subject.kind === 'trace'
        ? explanation.subject.trace_kind + ':' + explanation.subject.window_kind
        : explanation.subject.kind + ':' + explanation.subject.window_kind,
      normal_user: Object.fromEntries(Object.entries(
        explanation.views.normal_user.sections,
      ).map(([section, sentences]) => [section, sentences.map((sentence) => sentence.text)])),
      developer: Object.fromEntries(Object.entries(
        explanation.views.developer.sections,
      ).map(([section, sentences]) => [section, sentences.map((sentence) => sentence.text)])),
    }))).toMatchSnapshot();

    expect(validateExplanationArtifact(artifact)).toEqual(artifact);

    const tampered = structuredClone(artifact);
    const changed = tampered.explanations[0]!;
    changed.views.normal_user.sections.summary[0]!.text = 'This probably succeeded.';
    const { explanation_sha256: oldExplanationHash, ...explanationBody } = changed;
    expect(oldExplanationHash).toMatch(/^[a-f0-9]{64}$/);
    changed.explanation_sha256 = contentSha256(explanationBody);
    const { semantic_sha256: oldArtifactHash, ...artifactBody } = tampered;
    expect(oldArtifactHash).toMatch(/^[a-f0-9]{64}$/);
    tampered.semantic_sha256 = contentSha256(artifactBody);
    expect(Value.Check(ExplanationArtifactSchema, tampered)).toBe(true);
    expect(() => validateExplanationArtifact(tampered)).toThrow(
      'rendered views did not match canonical templates',
    );
  }, integrationTimeoutMs);

  test('explains one self-directed queued observation as a one-pair cycle witness', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-explanation-self-loop-'));
    roots.push(root);
    const fixture = await createDerivationCapture({
      state_root: root,
      registry: [{ id: programA, handle: 'alpha', owner: sharedOwner }],
      current: [
        interaction({ id: 'current:1', offset_ms: 1_000, caller: programA, callee: programA }),
      ],
    });
    const traceResult = await deriveAndPersistTraces({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
    });
    const observationResult = await deriveAndPersistObservations({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
      cutoff_at: cutoffAt,
    });

    const artifact = buildExplanationArtifact({
      normalization: traceResult.normalization,
      trace_artifact: traceResult.trace_artifact,
      observation_artifact: observationResult.artifact,
    });
    const traceExplanation = artifact.explanations.find(
      (explanation) => explanation.subject.kind === 'trace',
    );
    const cycle = traceExplanation?.claims.find(
      (claim) => claim.kind === 'directed_cycle_witness',
    );

    expect(cycle?.facts).toMatchObject({
      application_ids: [programA, programA],
      directed_pairs: [{
        source_application_id: programA,
        target_application_id: programA,
      }],
    });
    expect(cycle?.facts.observation_ids).toHaveLength(1);
    expect(validateExplanationArtifact(artifact)).toEqual(artifact);
  });
});
