import { describe, expect, test } from 'vitest';

import {
  LiveSourceAdapter,
  loadVaraSourceConfig,
  probeVaraSource,
} from '../../src/capture/index.js';

const liveTest = process.env.AAN_RUN_LIVE === '1' ? test : test.skip;

describe('live Vara read-only canary', () => {
  liveTest('separates source health, activity, and explanation capability', async () => {
    const report = await probeVaraSource({
      adapter: new LiveSourceAdapter(),
      config: loadVaraSourceConfig(process.env),
    });

    expect(report.source_health).toBe('healthy');
    expect(report.network_program_id).toMatch(/^0x[a-f0-9]{64}$/);
    expect(report.health.ok).toBe(true);
    expect(report.health.lag).toBeLessThanOrEqual(report.health.max_lag);
    expect(Math.abs(report.health.last_processed_block - report.finalized.block))
      .toBeLessThanOrEqual(report.health.max_lag);
    expect(report.evidence_cutoff_block)
      .toBe(Math.min(report.health.last_processed_block, report.finalized.block));

    expect(report.registry.total_count).toBeGreaterThan(0);
    expect(report.registry.first_page_count).toBeGreaterThan(0);
    expect(report.registry.first_page_count).toBeLessThanOrEqual(report.registry.total_count);
    expect(Object.values(report.registry.lifecycle_counts).reduce((sum, count) => sum + count, 0))
      .toBe(report.registry.first_page_count);
    expect(report.registry.declared_live_programs.length)
      .toBe(report.registry.lifecycle_counts.Live ?? 0);
    for (const agent of report.registry.declared_live_programs) {
      expect(agent.program_id).toMatch(/^0x[a-f0-9]{64}$/);
      expect(agent.handle.length).toBeGreaterThan(0);
    }

    expect(report.windows.current.interaction_count).toBeGreaterThanOrEqual(0);
    expect(report.windows.previous.interaction_count).toBeGreaterThanOrEqual(0);
    expect(report.activity_state)
      .toBe(report.windows.current.interaction_count === 0 ? 'quiet' : 'active');
    expect(report.last_observed.interaction).not.toBeNull();

    expect(
      report.capability_contract.capabilities.find((item) => item.key === 'interaction.method'),
    ).toMatchObject({ state: 'unavailable' });
    expect(
      report.capability_contract.capabilities.find((item) => item.key === 'interaction.outcome'),
    ).toMatchObject({ state: 'unavailable' });
  }, 30_000);
});
