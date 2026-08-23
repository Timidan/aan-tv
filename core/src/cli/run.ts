import { readFile } from 'node:fs/promises';

import {
  LiveSourceAdapter,
  loadVaraSourceConfig,
  probeVaraSource,
} from '../capture/index.js';

export interface CliIO {
  args: string[];
  stdout: (line: string) => void;
  stderr: (line: string) => void;
}

export interface CliDependencies {
  sourceProbe: () => Promise<unknown>;
}

async function defaultSourceProbe(): Promise<unknown> {
  return probeVaraSource({
    adapter: new LiveSourceAdapter(),
    config: loadVaraSourceConfig(process.env),
  });
}

export async function runCli(
  _io: CliIO,
  dependencies: CliDependencies = { sourceProbe: defaultSourceProbe },
): Promise<number> {
  const args = _io.args[0] === '--' ? _io.args.slice(1) : _io.args;

  if (args.includes('--version') || args.includes('-V')) {
    const manifest = JSON.parse(
      await readFile(new URL('../../package.json', import.meta.url), 'utf8'),
    ) as { name: string; version: string };
    _io.stdout(manifest.name + ' ' + manifest.version);
    return 0;
  }

  if (args.includes('--help') || args.includes('-h')) {
    _io.stdout([
      'AAN-TV evidence backend',
      '',
      'Commands:',
      '  source probe    Inspect source capabilities without writing',
      '  source capture  Capture a bounded evidence snapshot',
      '  source replay   Replay a frozen capture through the same seam',
    ].join('\n'));
    return 0;
  }

  if (args[0] === 'source' && args[1] === 'probe' && args.length === 2) {
    try {
      _io.stdout(JSON.stringify(await dependencies.sourceProbe(), null, 2));
      return 0;
    } catch (error) {
      _io.stderr(error instanceof Error ? error.message : String(error));
      return 1;
    }
  }

  _io.stderr('Run with --help to see available commands.');
  return 2;
}
