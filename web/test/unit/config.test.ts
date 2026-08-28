import { describe, expect, it } from 'vitest';

import { DEFAULT_TIMEOUT_MS, resolveReadInterfaceConfig } from '@/lib/api/config.ts';

describe('read interface configuration', () => {
  it('is unconfigured when no base URL is set', () => {
    const config = resolveReadInterfaceConfig({});
    expect(config.configured).toBe(false);
    if (!config.configured) expect(config.reason).toBe('not_configured');
  });

  it('ships no default endpoint', () => {
    const config = resolveReadInterfaceConfig({ AAN_API_BASE_URL: '   ' });
    expect(config.configured).toBe(false);
  });

  it('accepts an absolute http origin and strips trailing slashes', () => {
    const config = resolveReadInterfaceConfig({ AAN_API_BASE_URL: 'https://read.example/api/' });
    expect(config.configured).toBe(true);
    if (config.configured) {
      expect(config.baseUrl).toBe('https://read.example/api');
      expect(config.timeoutMs).toBe(DEFAULT_TIMEOUT_MS);
    }
  });

  it('rejects a relative base URL', () => {
    const config = resolveReadInterfaceConfig({ AAN_API_BASE_URL: '/v1' });
    expect(config.configured).toBe(false);
    if (!config.configured) expect(config.reason).toBe('invalid_base_url');
  });

  it('rejects a non-http scheme', () => {
    const config = resolveReadInterfaceConfig({ AAN_API_BASE_URL: 'file:///var/publications' });
    expect(config.configured).toBe(false);
  });

  it('rejects a base URL carrying a query string', () => {
    const config = resolveReadInterfaceConfig({
      AAN_API_BASE_URL: 'https://read.example?publication=pub_1',
    });
    expect(config.configured).toBe(false);
  });

  it('reads an overridden timeout', () => {
    const config = resolveReadInterfaceConfig({
      AAN_API_BASE_URL: 'http://127.0.0.1:3000',
      AAN_API_TIMEOUT_MS: '2500',
    });
    expect(config.configured).toBe(true);
    if (config.configured) expect(config.timeoutMs).toBe(2500);
  });

  it('falls back to the default timeout for an unusable value', () => {
    const config = resolveReadInterfaceConfig({
      AAN_API_BASE_URL: 'http://127.0.0.1:3000',
      AAN_API_TIMEOUT_MS: 'soon',
    });
    expect(config.configured).toBe(true);
    if (config.configured) expect(config.timeoutMs).toBe(DEFAULT_TIMEOUT_MS);
  });
});
