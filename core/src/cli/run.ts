import { readFile } from 'node:fs/promises';

export interface CliIO {
  args: string[];
  stdout: (line: string) => void;
  stderr: (line: string) => void;
}

export async function runCli(_io: CliIO): Promise<number> {
  if (_io.args.includes('--version') || _io.args.includes('-V')) {
    const manifest = JSON.parse(
      await readFile(new URL('../../package.json', import.meta.url), 'utf8'),
    ) as { name: string; version: string };
    _io.stdout(manifest.name + ' ' + manifest.version);
    return 0;
  }

  if (_io.args.includes('--help') || _io.args.includes('-h')) {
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

  _io.stderr('Run with --help to see available commands.');
  return 2;
}
