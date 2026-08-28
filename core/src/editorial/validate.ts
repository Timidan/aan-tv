import type { NormalizationArtifact } from '../evidence/normalize.js';
import type { ExplanationArtifact } from '../explanations/types.js';
import type { ObservationArtifact } from '../observations/types.js';
import type { TraceArtifact } from '../traces/types.js';
import type { EditorialEvidenceRef, EditorialInput } from './types.js';

export type EditorialEvidenceKind = EditorialEvidenceRef['kind'];
export type EditorialEvidenceIndex = Record<EditorialEvidenceKind, ReadonlySet<string>>;

export function buildEditorialEvidenceIndex(input: {
  normalization: NormalizationArtifact;
  traces: TraceArtifact;
  observations: ObservationArtifact;
  explanations: ExplanationArtifact;
}): EditorialEvidenceIndex {
  return {
    agent: new Set(input.observations.network_snapshot.agents.map((item) => item.program_id)),
    observation: new Set(input.normalization.observations.map((item) => item.observation_id)),
    trace: new Set(input.traces.traces
      .filter((item) => item.trace_id.startsWith('trace_'))
      .map((item) => item.trace_id)),
    context_cluster: new Set(input.traces.traces
      .filter((item) => item.trace_id.startsWith('cluster_'))
      .map((item) => item.trace_id)),
    signal: new Set(input.observations.signals.signals
      .map((item) => item.signal_observation_id)),
    explanation: new Set(input.explanations.explanations.map((item) => item.explanation_id)),
  };
}

export function assertEditorialEvidenceExists(
  inputs: readonly EditorialInput[],
  publicationId: string,
  index: EditorialEvidenceIndex,
): void {
  for (const input of inputs) {
    const expectedPublicationId = input.input_kind === 'edition'
      ? input.evidence_publication_id
      : input.target_publication_id;
    if (expectedPublicationId !== publicationId) {
      throw new Error('Editorial input selected a different evidence Publication');
    }
    for (const reference of input.evidence_refs) {
      const available = index[reference.kind];
      if (!available?.has(reference.id)) {
        throw new Error(
          `Editorial evidence reference was absent: ${reference.kind}:${reference.id}`,
        );
      }
    }
  }
}
