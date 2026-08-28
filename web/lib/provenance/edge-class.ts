/**
 * The three relationship classes, and the language each one is allowed.
 *
 * This table is the single place the distinction is defined. A component that
 * renders a relationship reads its wording, its accessible name and its
 * non-colour marker from here, so colour is never the only carrier and a
 * context relationship can never acquire causal wording by being styled like a
 * verified one.
 */

export type EdgeClass = 'verified' | 'observed' | 'context';

export type EdgeClassDescriptor = {
  readonly edgeClass: EdgeClass;
  /** Short label. Uppercase presentation is a style concern, not content. */
  readonly label: string;
  /** Non-colour marker, so the class survives greyscale and colour blindness. */
  readonly marker: string;
  /** What the class means, in the product's voice. */
  readonly meaning: string;
  /** What it does not mean. Rendered wherever the class is legended. */
  readonly boundary: string;
  /** CSS custom-property name carrying the class colour. */
  readonly colorToken: string;
};

export const EDGE_CLASSES: Readonly<Record<EdgeClass, EdgeClassDescriptor>> = {
  verified: {
    edgeClass: 'verified',
    label: 'Verified',
    marker: 'solid line',
    meaning:
      'An explicit source field links these records, such as message lineage or a reply reference.',
    boundary: 'It states that the source recorded the link, not that anything succeeded.',
    colorToken: '--aan-proof',
  },
  observed: {
    edgeClass: 'observed',
    label: 'Observed',
    marker: 'plain line',
    meaning:
      'The source row itself names this participant, as the caller or callee of a queued message.',
    boundary:
      'A queued message is an observation. It is not a reply, an outcome, a payment or a completed action.',
    colorToken: '--aan-bone-2',
  },
  context: {
    edgeClass: 'context',
    label: 'Context',
    marker: 'dashed line',
    meaning:
      'A published rule grouped these records because they share a registered program and fall inside a stated time window.',
    boundary: 'Proximity under a rule is not a verified relationship and is not causality.',
    colorToken: '--aan-context',
  },
};

export const EDGE_CLASS_ORDER: readonly EdgeClass[] = ['verified', 'observed', 'context'];

export function describeEdgeClass(edgeClass: EdgeClass): EdgeClassDescriptor {
  return EDGE_CLASSES[edgeClass];
}

/**
 * The four Trace kinds the contract emits, and how each is introduced.
 * `context_cluster` is a different object from a Trace, and says so.
 */
export type TraceKind = 'observed_trace' | 'context_cluster' | 'verified_trace' | 'mixed_trace';

export const TRACE_KIND_TEXT: Readonly<Record<TraceKind, { label: string; meaning: string }>> = {
  observed_trace: {
    label: 'Observed trace',
    meaning: 'Built only from participants the source rows name directly.',
  },
  context_cluster: {
    label: 'Context cluster',
    meaning:
      'A group formed by a published proximity rule. No verified relationship links these records.',
  },
  verified_trace: {
    label: 'Verified trace',
    meaning: 'At least one relationship here is carried by an explicit source field.',
  },
  mixed_trace: {
    label: 'Mixed trace',
    meaning:
      'Contains both relationships carried by source fields and groupings formed by a proximity rule. The two are labelled separately throughout.',
  },
};
