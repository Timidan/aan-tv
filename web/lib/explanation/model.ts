import type { EdgeClass, TraceKind } from '@/lib/provenance/edge-class.ts';
import type { WindowKind } from '@/lib/api/model.ts';

/**
 * View models for explanations and Traces.
 *
 * The backend renders every sentence deterministically and validates it against
 * the evidence it cites, so this layer transports text rather than composing
 * it. Nothing here builds a sentence, adds an adjective, or derives a number.
 */

export type AudienceKind = 'normal_user' | 'developer';

/**
 * Read the audience projection from a request search parameter.
 *
 * Projection changes density, never content: both audiences receive the same
 * claims in the same order. An unrecognised value is the normal-user
 * projection, so a mistyped link never produces a page with no projection at
 * all.
 */
export function audienceFromQuery(value: string | undefined): AudienceKind {
  return value === 'developer' ? 'developer' : 'normal_user';
}

/**
 * A segment of registry-authored text carried inside a rendered sentence.
 *
 * Quoted source data is untrusted. The backend already emits it in quoted form
 * inside `text`; this record exists so a surface can also list what was quoted,
 * from which field, and against which evidence reference.
 */
export type QuotedSourceSegment = {
  readonly sourceField: string;
  readonly value: string;
  readonly evidenceRefId: string;
};

export type ExplanationSentence = {
  readonly sentenceId: string;
  readonly claimId: string;
  readonly templateId: string;
  /** Exactly as rendered by the explanation method. Never edited here. */
  readonly text: string;
  readonly quotedSource: readonly QuotedSourceSegment[];
  readonly evidenceRefIds: readonly string[];
  readonly limitationIds: readonly string[];
};

export type ExplanationLimitation = {
  readonly limitationId: string;
  readonly code: string;
  readonly text: string;
  readonly evidenceRefIds: readonly string[];
};

export type ExplanationSection = {
  readonly name: string;
  /** Heading shown to a reader. */
  readonly heading: string;
  readonly sentences: readonly ExplanationSentence[];
};

export type ExplanationView = {
  readonly audience: AudienceKind;
  readonly sections: readonly ExplanationSection[];
};

export type ExplanationSubject =
  | {
    readonly kind: 'trace';
    readonly traceId: string;
    readonly traceSha256: string;
    readonly traceKind: TraceKind;
    readonly windowKind: WindowKind;
  }
  | {
    readonly kind: 'network_window';
    readonly windowId: string;
    readonly windowKind: WindowKind;
    readonly start: string;
    readonly end: string;
  };

/**
 * The structural shapes the explainer recognises.
 *
 * Each one is a shape in the observed record, not an interpretation of it: a
 * fan-out is several records naming the same source, and a repeated directed
 * pair is the same ordered pair appearing more than once. What each shape does
 * not mean is stated once, in `CLAIM_KIND_TEXT` below, and travels with the
 * label everywhere the shape is named.
 */
export type ClaimKind =
  | 'trace_overview'
  | 'queued_observation'
  | 'fan_out'
  | 'fan_in'
  | 'directed_cycle_witness'
  | 'repeated_directed_pair'
  | 'unknown_participant'
  | 'context_grouping'
  | 'window_summary'
  | 'quiet_window'
  | 'weak_components'
  | 'same_declared_owner'
  | 'expression_unavailable';

export const CLAIM_KINDS: readonly ClaimKind[] = [
  'trace_overview',
  'queued_observation',
  'fan_out',
  'fan_in',
  'directed_cycle_witness',
  'repeated_directed_pair',
  'unknown_participant',
  'context_grouping',
  'window_summary',
  'quiet_window',
  'weak_components',
  'same_declared_owner',
  'expression_unavailable',
];

/**
 * How each shape is named and bounded on a surface.
 *
 * `label` is what a reader is shown. `boundary` is what the shape does not
 * mean, and it travels with the label everywhere the shape is named, so a
 * structural pattern can never be read as a motive or an outcome.
 */
export const CLAIM_KIND_TEXT: Readonly<
  Record<ClaimKind, { readonly label: string; readonly boundary: string }>
> = {
  trace_overview: {
    label: 'Overview',
    boundary: 'Counts the records and relationships in this object and nothing else.',
  },
  queued_observation: {
    label: 'Queued message',
    boundary: 'One record the source exposed. It is not a completed action.',
  },
  fan_out: {
    label: 'Fan-out',
    boundary:
      'Several records name the same source. That is a shape in the records, not a broadcast, a plan or a strategy.',
  },
  fan_in: {
    label: 'Fan-in',
    boundary:
      'Several records name the same target. That is a shape in the records, and it says nothing about demand or popularity.',
  },
  directed_cycle_witness: {
    label: 'Cycle',
    boundary:
      'The observed directions return to where they started. It is not evidence of an exchange, a negotiation or a loop of cause and effect.',
  },
  repeated_directed_pair: {
    label: 'Repeated pair',
    boundary:
      'The same ordered pair appears more than once. The source exposes no outcome, so nothing here calls a repeat a retry or a correction of an earlier attempt.',
  },
  unknown_participant: {
    label: 'Unresolved participant',
    boundary:
      'The capture holds no registry declaration for this address. It is unresolved, which is different from absent and different from hidden.',
  },
  context_grouping: {
    label: 'Context grouping',
    boundary:
      'A published proximity rule grouped these records. Proximity under a rule is not a verified relationship and is not causality.',
  },
  window_summary: {
    label: 'Window summary',
    boundary: 'Describes one counted window and nothing outside it.',
  },
  quiet_window: {
    label: 'Quiet window',
    boundary: 'A measured zero over one window. It is not a claim of all-time inactivity.',
  },
  weak_components: {
    label: 'Connected groups',
    boundary:
      'Groups joined by observed records, ignoring direction. It is not coordination, and it is not quality.',
  },
  same_declared_owner: {
    label: 'Same declared owner',
    boundary:
      'Two self-authored declarations carry the same owner value. That is two declarations agreeing, not proof of a common operator.',
  },
  expression_unavailable: {
    label: 'Expression unavailable',
    boundary: 'The channel is outside the capture contract, so there is no measurement.',
  },
};

/**
 * One structured claim behind the rendered sentences.
 *
 * The sentences are what a reader reads; the claim is what the explainer
 * validated against evidence. Carrying both lets a surface index the shapes in
 * an object and link each one to the sentences that state it.
 */
export type ExplanationClaim = {
  readonly claimId: string;
  readonly claimSha256: string;
  readonly kind: ClaimKind;
  readonly evidenceRefIds: readonly string[];
  readonly limitationIds: readonly string[];
};

/**
 * One entry in the explanation's evidence catalog.
 *
 * `description` is how the entry reads in a list of references. `target` is the
 * identifier a surface can link to when it has a route for that kind, and
 * `locator` is where the value sits in the captured bytes.
 */
export type EvidenceCatalogEntry = {
  readonly evidenceRefId: string;
  readonly kind: string;
  readonly description: string;
  readonly target: { readonly kind: string; readonly id: string } | null;
  readonly locator: string | null;
  readonly digest: string | null;
};

export type Explanation = {
  readonly explanationId: string;
  readonly explanationSha256: string;
  readonly subject: ExplanationSubject;
  readonly limitations: readonly ExplanationLimitation[];
  readonly views: Readonly<Record<AudienceKind, ExplanationView>>;
  readonly claims: readonly ExplanationClaim[];
  /** Evidence reference identifiers, in the order the artifact lists them. */
  readonly evidenceRefIds: readonly string[];
  readonly evidenceCatalog: readonly EvidenceCatalogEntry[];
};

/* ---------- Traces ---------- */

export type IdentityState = 'registry_application' | 'canonical_network_program' | 'unknown';

export type TraceActorNode = {
  readonly nodeId: string;
  readonly nodeKind: 'actor';
  readonly address: string;
  readonly identityState: IdentityState;
  /** Self-authored registry text. Displayed as quoted data, never as a name. */
  readonly declaredLabel: string | null;
};

export type TraceMessageNode = {
  readonly nodeId: string;
  readonly nodeKind: 'message_observation';
  readonly observationId: string;
  readonly observationFactSha256: string;
  readonly windowKind: WindowKind;
};

export type TraceNode = TraceActorNode | TraceMessageNode;

export type TraceEdge = {
  readonly edgeId: string;
  readonly edgeClass: EdgeClass;
  /** Contract relationship name, such as `projected_source`. */
  readonly relationship: string;
  readonly fromNodeId: string;
  readonly toNodeId: string;
};

export type ContextRule = {
  readonly ruleId: string;
  readonly methodVersion: string;
  readonly maxAdjacentGapMs: number;
  readonly maxClusterSpanMs: number;
  readonly maxObservations: number;
  readonly orderingRule: string;
  readonly walletOnlyJoin: boolean;
};

export type TraceGraph = {
  readonly traceId: string;
  readonly kind: TraceKind;
  readonly traceSha256: string;
  readonly windowKind: WindowKind;
  readonly observationCount: number;
  readonly nodes: readonly TraceNode[];
  readonly edges: readonly TraceEdge[];
  /** Present only when a proximity rule formed part of this object. */
  readonly contextRule: ContextRule | null;
};

/** Human label for a node, without adopting registry text as a name. */
export function nodeLabel(node: TraceNode): string {
  if (node.nodeKind === 'message_observation') return 'Queued message observation';
  if (node.identityState === 'unknown') return 'Unresolved participant';
  return node.declaredLabel === null ? 'Registered application' : 'Declared ' + node.declaredLabel;
}
