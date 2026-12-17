#!/usr/bin/env node
/**
 * Stop the isolated `dsh web` instance started by start-dsh-web.mjs.
 * Only kills the PID recorded in <runtime>/server.pid after verifying its
 * command line still belongs to the DSH desktop-host CLI.
 *
 * Usage:
 *   node tools/e2e/stop-dsh-web.mjs [--runtime <dir>]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function arg(name, fallback) {
  const index = process.argv.indexOf(name);
  if (index === -1) return fallback;
  if (index + 1 >= process.argv.length) throw new Error(`${name} needs a value`);
  return process.argv[index + 1];
}

const runtime = arg('--runtime', join(tmpdir(), 'dsh-remote-e2e'));
const pidFile = join(runtime, 'server.pid');
if (!existsSync(pidFile)) {
  console.log('no server.pid; nothing to stop');
  process.exit(0);
}
const pid = Number(readFileSync(pidFile, 'utf8').trim());
if (!Number.isInteger(pid) || pid <= 0) {
  console.error('server.pid is not a valid PID');
  process.exit(1);
}
try {
  const command = execFileSync('powershell.exe', [
    '-NoProfile', '-Command',
    `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`,
  ], { encoding: 'utf8' }).trim();
  if (!command || !command.includes('dsh-desktop-host') || !command.includes('--profile')) {
    console.error(`PID ${pid} does not look like the isolated DSH web host; refusing to kill`);
    process.exit(1);
  }
  process.kill(pid);
  console.log(`stopped isolated DSH web host PID ${pid}`);
} catch (error) {
  console.error(`could not stop PID ${pid}: process may already be gone`);
  process.exit(1);
}
