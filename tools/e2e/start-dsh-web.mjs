#!/usr/bin/env node
/**
 * Start an isolated, unmodified official `dsh web` instance for device E2E.
 *
 * Uses a dedicated temporary DSH_HOME and writes the launch URL (a bearer
 * secret) only to <runtime>/owner-url.txt, never to stdout or the repo.
 *
 * Usage:
 *   node tools/e2e/start-dsh-web.mjs [--host 2.0.1.3] [--port 3082] [--runtime <dir>]
 */
import { spawn } from 'node:child_process';
import { mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function arg(name, fallback) {
  const index = process.argv.indexOf(name);
  if (index === -1) return fallback;
  if (index + 1 >= process.argv.length) throw new Error(`${name} needs a value`);
  return process.argv[index + 1];
}

const host = arg('--host', '2.0.1.3');
const port = arg('--port', '3082');
const runtime = arg('--runtime', join(tmpdir(), 'dsh-remote-e2e'));
const home = join(runtime, 'home');
mkdirSync(runtime, { recursive: true });
mkdirSync(home, { recursive: true });

// Never truncate an existing instance's owner-url.txt (a bearer secret) just
// because the port is busy. Probe first, then start.
const portBusy = await new Promise((resolve) => {
  const socket = createConnection({ host, port: Number(port) });
  socket.setTimeout(600);
  socket.once('connect', () => { socket.destroy(); resolve(true); });
  socket.once('timeout', () => { socket.destroy(); resolve(false); });
  socket.once('error', () => resolve(false));
});
if (portBusy) {
  console.error(`refusing to start: ${host}:${port} is already in use (existing owner-url.txt left untouched)`);
  process.exit(1);
}

const install = 'C:\\Users\\sun\\AppData\\Local\\Programs\\DeepSeek Harness';
const exe = join(install, 'DeepSeek Harness.exe');
const cli = join(install, 'resources', 'app.asar', 'dsh', 'node_modules',
  '@deepseek-ai', 'dsh-desktop-host', 'lib', 'cli.js');
const outFile = join(runtime, 'server.out.log');
const errFile = join(runtime, 'server.err.log');
const ownerFile = join(runtime, 'owner-url.txt');
for (const name of ['server.out.log', 'server.err.log', 'owner-url.txt', 'server.pid']) {
  writeFileSync(join(runtime, name), '');
}

const outFd = openSync(outFile, 'w');
const errFd = openSync(errFile, 'w');
const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', DSH_HOME: home };
for (const key of ['DSH_PROFILE', 'DSH_SESSION_ID', 'DSH_PROFILE_DIR', 'DSH_INSTALL_DIR',
  'DSH_NODE_EXECUTABLE', 'DSH_WEB_URL']) {
  delete env[key];
}

const child = spawn(exe, ['--expose-internals', cli, '--profile', 'web', '--host', host,
  '--port', port, '--no-open'], {
  env,
  detached: true,
  stdio: ['ignore', outFd, errFd],
});
child.unref();
writeFileSync(join(runtime, 'server.pid'), String(child.pid));
console.log(JSON.stringify({ launcherPid: child.pid, host, port, runtime }));

const started = Date.now();
while (Date.now() - started < 60_000) {
  await new Promise((resolve) => setTimeout(resolve, 500));
  const out = readFileSync(outFile, 'utf8');
  const match = out.match(/^dsh web: (http:\/\/\S+)$/m);
  if (match) {
    writeFileSync(ownerFile, match[1]);
    console.log(JSON.stringify({ ready: true, elapsedMs: Date.now() - started, ownerUrlFile: ownerFile }));
    process.exit(0);
  }
  if (Date.now() - started > 5000) {
    const err = readFileSync(errFile, 'utf8');
    if (/EADDRINUSE|startup failed/.test(out + err)) {
      console.error('dsh web failed to start (port busy or startup error). See runtime logs.');
      process.exit(1);
    }
  }
}
console.error('timed out waiting for dsh web; inspect runtime logs');
process.exit(1);
