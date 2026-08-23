#!/usr/bin/env node

import { runCli } from './run.js';

const exitCode = await runCli({
  args: process.argv.slice(2),
  stdout: (line) => process.stdout.write(`${line}\n`),
  stderr: (line) => process.stderr.write(`${line}\n`),
});

process.exitCode = exitCode;
