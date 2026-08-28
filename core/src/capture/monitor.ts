import { join } from 'node:path';

import { Value } from '@sinclair/typebox/value';

import {
  OperationalStatusSchema,
  type OperationalStatus,
} from '../contracts/index.js';
import {
  classifySourceFailure,
  readOperationalStatus,
  writeGlobalStatus,
} from './capture.js';
import {
  probeVaraHealth,
  type VaraSourceConfig,
} from './probe.js';
import type { SourceAdapter } from './source.js';

export interface OperationalMonitorInput {
  adapter: SourceAdapter;
  config: VaraSourceConfig;
  state_root: string;
  now?: () => Date;
}

function isEnoent(error: unknown): boolean {
  return error !== null
    && typeof error === 'object'
    && 'code' in error
    && error.code === 'ENOENT';
}

/**
 * Advance only the mutable source-health clock.
 *
 * The health probe reads no registry or interaction pages. The atomic status
 * writer re-reads and preserves the current Publication fields, so a monitor
 * that overlaps a Publication promotion cannot restore an older pointer.
 */
export async function refreshOperationalStatus(
  input: OperationalMonitorInput,
): Promise<OperationalStatus> {
  const observedAt = (input.now ?? (() => new Date()))();
  const statusPath = join(input.state_root, 'operations', 'status.json');
  try {
    await readOperationalStatus(statusPath);
  } catch (error) {
    if (!isEnoent(error)) throw error;
  }
  let status: OperationalStatus;
  try {
    const report = await probeVaraHealth({
      adapter: input.adapter,
      config: input.config,
      now: () => observedAt,
    });
    status = {
      schema_version: 1,
      observed_at: report.observed_at,
      attempt_id: 'monitor-' + report.observed_at.replace(/[^0-9]/g, ''),
      state: report.source_health,
      reason_codes: [
        report.source_health === 'healthy' ? 'source_health_complete' : 'source_health_degraded',
      ],
      indexer_head: report.health.last_processed_block,
      finalized_head: report.finalized.block,
      current_publication_id: null,
      publication_evidence_cutoff_block: null,
    };
  } catch (error) {
    const classified = classifySourceFailure(error, 'source_monitor_failed');
    status = {
      schema_version: 1,
      observed_at: observedAt.toISOString(),
      attempt_id: 'monitor-' + observedAt.toISOString().replace(/[^0-9]/g, ''),
      state: classified.state,
      reason_codes: [classified.reasonCode],
      indexer_head: null,
      finalized_head: null,
      current_publication_id: null,
      publication_evidence_cutoff_block: null,
    };
  }

  if (!Value.Check(OperationalStatusSchema, status)) {
    throw new Error('Generated monitor status failed its public contract');
  }
  await writeGlobalStatus(input.state_root, status, true);
  return readOperationalStatus(statusPath);
}
