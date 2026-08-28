/**
 * View models for the T09 read interface.
 *
 * These are narrower than the generated contract types on purpose. Components
 * take the shape they render; they are not coupled to the full sealed schema,
 * which is large because it describes every Trace, claim and signal variant.
 */

export type WindowKind = 'current' | 'previous';

/** One half-open evidence window, exactly as the Publication sealed it. */
export type EvidenceWindow = {
  readonly windowKind: WindowKind;
  readonly start: string;
  readonly end: string;
  readonly durationMs: number;
  /** Always `half_open` in V1; carried so the boundary is stated, not assumed. */
  readonly intervalSemantics: string;
};

/**
 * The evidence clock. It is sealed inside the Publication core, so it cannot
 * move without producing a different Publication.
 */
export type EvidenceClock = {
  readonly clock: 'publication';
  readonly sourceId: string;
  readonly attemptId: string;
  readonly observedAt: string;
  readonly cutoffBlock: number;
  readonly windows: {
    readonly current: EvidenceWindow;
    readonly previous: EvidenceWindow;
  };
};

export type SourceSummary = {
  readonly captureState: string;
  readonly capabilityContractSha256: string;
  readonly coverageContractSha256: string;
};

export type ArtifactRef = {
  readonly name: string;
  readonly sha256: string;
};

/** What a reader needs to recompute this Publication independently. */
export type Provenance = {
  readonly manifestUrl: string;
  readonly artifacts: readonly ArtifactRef[];
  readonly inputPackSha256: string;
  readonly methodReleaseSha256: string;
};

/** The envelope every evidence response carries. */
export type EvidenceEnvelope<T> = {
  readonly publicationId: string;
  readonly evidence: EvidenceClock;
  readonly source: SourceSummary;
  readonly provenance: Provenance;
  readonly data: T;
};

/**
 * The Live Monitor clock. It is a separate atomic operational document. It
 * carries no derived activity, and a newer value here never means newer
 * evidence.
 */
export type MonitorState = 'healthy' | 'quiet' | 'degraded' | 'unavailable';

export type LiveMonitorClock = {
  readonly clock: 'live_monitor';
  readonly observedAt: string;
  readonly attemptId: string;
  readonly state: MonitorState;
  readonly reasonCodes: readonly string[];
  readonly indexerHead: number | null;
  readonly finalizedHead: number | null;
  /** The Publication the monitor last projected as current. */
  readonly currentPublicationId: string | null;
  readonly publicationEvidenceCutoffBlock: number | null;
};

/**
 * The Publication a view is bound to. It is resolved once, before any evidence
 * is read, and every subsequent read is pinned to it.
 */
export type PublicationSelection = {
  readonly publicationId: string;
  /** True when a caller pinned this Publication explicitly. */
  readonly pinned: boolean;
  /**
   * True only for a selection resolved through the signed current index. The
   * read interface reports the verification verdict; this client does not
   * verify signatures in the browser and does not claim to.
   */
  readonly currentIndexSignatureVerified: boolean;
  readonly previousPublicationId: string | null;
  readonly promotedAt: string | null;
};
