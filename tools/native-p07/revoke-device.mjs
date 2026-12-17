#!/usr/bin/env node
/**
 * P0-07 REC-06: list Device Hub devices and (optionally) revoke one device
 * from a throwaway headless Edge profile logged in with the isolated owner URL.
 *
 * Why Edge: deviceHub/requestLogout requires a *recognized* calling device.
 * A Node pairing cookie has currentDeviceId=null and the Host rejects the call
 * with device-hub/device-required. The official Web owner login creates a
 * recognized browser device; the page's same-origin fetch then calls the RPC.
 *
 * Usage:
 *   node tools/native-p07/revoke-device.mjs --list-only --out <tmp>/devices.json
 *   node tools/native-p07/revoke-device.mjs --device-id-file <tmp>/target.txt --out artifacts/.../revoke.json
 *
 * Secrets: owner URL/token and the full device id never go to stdout or --out.
 * Full target id is read from a TEMP-only file and replaced with
 * <TARGET_DEVICE_ID> in all output.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchPage, sleep } from '../inventory/lib/cdp.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..');
const argv = process.argv.slice(2);
function arg(name, fallback) {
  const i = argv.indexOf(name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
}
const runtimeDir = resolve(arg('--runtime', join(tmpdir(), 'dsh-native-p04')));
const listOnly = argv.includes('--list-only');
const deviceIdFile = arg('--device-id-file', '');
const targetPrefix = arg('--target-prefix', '');
let targetDeviceId = deviceIdFile && existsSync(deviceIdFile) ? readFileSync(deviceIdFile, 'utf8').trim() : '';
const out = resolve(arg('--out', join(REPO, 'artifacts', 'native', 'P0-07', 'host', 'device-revoke.json')));
const debugPort = Number(arg('--debug-port', '9377'));
const profileDir = resolve(arg('--profile-dir', join(tmpdir(), 'dsh-p07-revoke-edge')));
if (!listOnly && !targetDeviceId && !targetPrefix) throw new Error('--target-prefix or --device-id-file (TEMP-only) is required unless --list-only');

const ownerUrl = readFileSync(join(runtimeDir, 'owner-url.txt'), 'utf8').trim();
let ownerToken = '';
try { ownerToken = new URL(ownerUrl).searchParams.get('token') ?? ''; } catch { /* ignore */ }
if (!/^https?:\/\//.test(ownerUrl) || !ownerToken) throw new Error('owner-url unreadable');
const origin = new URL(ownerUrl).origin;

function redact(value) {
  let s = String(value ?? '');
  if (targetDeviceId) s = s.split(targetDeviceId).join('<TARGET_DEVICE_ID>');
  s = s.split(ownerUrl).join('<OWNER_URL>').split(ownerToken).join('<OWNER_TOKEN>');
  s = s.split(runtimeDir).join('<RUNTIME>').split(tmpdir()).join('<TEMP>');
  return s;
}
function redactDeep(v) {
  if (Array.isArray(v)) return v.map(redactDeep);
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, val] of Object.entries(v)) o[k] = k === 'id' && typeof val === 'string' ? val.slice(0, 8) + '…' : redactDeep(val);
    return o;
  }
  return redact(v);
}
function killProfileEdge() {
  if (process.platform !== 'win32') return;
  try {
    const cmd = `Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like '*${profileDir.replace(/'/g, "''")}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;
    spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { stdio: 'ignore', timeout: 8_000 });
  } catch { /* ignore */ }
}
function summarizeDevices(value) {
  const items = Array.isArray(value?.devices) ? value.devices : [];
  return items.map((d) => ({
    idPrefix: typeof d.id === 'string' ? d.id.slice(0, 8) : null,
    kind: d.kind ?? null,
    browserName: d.browser?.name ?? null,
    lastLoginAt: d.lastLoginAt ?? null,
    createdAt: d.createdAt ?? null,
    revokedAt: d.revokedAt ?? null,
    states: Array.isArray(d.states) ? d.states.map((s) => ({ issuer: s.issuer ?? s.source ?? null, state: s.state ?? null })) : [],
  }));
}

const result = {
  schema: 'dsh-native-p07/device-revoke@1',
  generatedAt: new Date().toISOString(),
  mode: listOnly ? 'list-only' : 'revoke',
  method: 'headless Edge (throwaway profile) -> official owner URL login -> same-origin fetch /api/deviceHub/list + /api/deviceHub/requestLogout',
  secretsRedacted: ['owner URL/token', 'target device id (prefix only)', 'isolated runtime path'],
  steps: [],
  listBefore: null,
  revoke: null,
  listAfter: null,
};
let browser = null;
let exitCode = 0;
try {
  killProfileEdge();
  try { rmSync(profileDir, { recursive: true, force: true }); } catch { /* ignore */ }
  mkdirSync(profileDir, { recursive: true });
  browser = await launchPage({ debugPort, profileDir, width: 1280, height: 900, keepProfile: true });
  const page = browser;
  await page.navigate(ownerUrl);
  await page.waitFor(`location.origin === ${JSON.stringify(origin)} && document.body.innerText.length > 20`, 30_000, 'owner page boot');
  await sleep(2200);
  result.steps.push({ name: 'owner URL login (throwaway Edge profile)', ok: true, at: new Date().toISOString() });

  const callRpc = async (method, args) => {
    const raw = await page.evaluate(`(async () => {
      const res = await fetch('/api/${method}', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'client-request', rpcId: 'p07-revoke-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10), method: ${JSON.stringify(method)}, payload: { args: ${JSON.stringify(args)} } }),
      });
      let body = null;
      try { body = await res.json(); } catch (e) { body = { parseError: String(e) }; }
      return JSON.stringify({ httpStatus: res.status, body });
    })()`);
    const parsed = JSON.parse(raw);
    return { httpStatus: parsed.httpStatus, result: parsed.body?.result ?? null, bodyKeys: parsed.body ? Object.keys(parsed.body) : [] };
  };

  const before = await callRpc('deviceHub/list', {});
  result.listBefore = {
    httpStatus: before.httpStatus,
    ok: before.result?.ok ?? null,
    devices: summarizeDevices(before.result?.value),
    currentDeviceIdPrefix: typeof before.result?.value?.currentDeviceId === 'string' ? before.result.value.currentDeviceId.slice(0, 8) : null,
    error: before.result?.ok === false ? redactDeep(before.result.error) : null,
  };
  result.steps.push({ name: 'deviceHub/list before', ok: before.result?.ok === true, count: result.listBefore.devices.length });

  if (!listOnly) {
    if (!targetDeviceId && targetPrefix) {
      const items = Array.isArray(before.result?.value?.devices) ? before.result.value.devices : [];
      const match = items.find((d) => typeof d.id === 'string' && d.id.startsWith(targetPrefix));
      if (!match) throw new Error('target-prefix did not match any device');
      targetDeviceId = match.id;
    }
    result.targetDeviceIdPrefix = targetDeviceId.slice(0, 8);
    const revoke = await callRpc('deviceHub/requestLogout', { deviceId: targetDeviceId });
    result.revoke = {
      httpStatus: revoke.httpStatus,
      ok: revoke.result?.ok ?? null,
      value: revoke.result?.ok === true ? redactDeep(revoke.result.value) : null,
      error: revoke.result?.ok === false ? redactDeep(revoke.result.error) : null,
    };
    result.steps.push({ name: 'deviceHub/requestLogout target', ok: revoke.result?.ok === true });
    await sleep(1500);
    const after = await callRpc('deviceHub/list', {});
    result.listAfter = {
      httpStatus: after.httpStatus,
      ok: after.result?.ok ?? null,
      devices: summarizeDevices(after.result?.value),
      error: after.result?.ok === false ? redactDeep(after.result.error) : null,
    };
    result.steps.push({ name: 'deviceHub/list after', ok: after.result?.ok === true, count: result.listAfter.devices.length });
  }
} catch (error) {
  result.error = redact(String(error?.stack ?? error)).slice(0, 1200);
  exitCode = 1;
} finally {
  try { if (browser) await browser.close(); } catch { /* ignore */ }
  try { killProfileEdge(); } catch { /* ignore */ }
  try { rmSync(profileDir, { recursive: true, force: true }); } catch { /* ignore */ }
}
result.finishedAt = new Date().toISOString();
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({
  out, mode: result.mode, ok: !result.error && (listOnly ? true : result.revoke?.ok === true),
  listBefore: result.listBefore ? result.listBefore.devices.map((d) => ({ id: d.idPrefix, kind: d.kind, browser: d.browserName, last: d.lastLoginAt, states: d.states.map((s) => s.issuer + ':' + s.state) })) : null,
  currentDeviceIdPrefix: result.listBefore?.currentDeviceIdPrefix ?? null,
  revoke: result.revoke,
  listAfterCount: result.listAfter?.devices?.length ?? null,
  error: result.error ?? null,
}, null, 2));
process.exitCode = exitCode;
