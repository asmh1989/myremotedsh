import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ETS_ROOT = new URL('../../app/entry/src/main/ets/', import.meta.url);

function readEts(relative: string): string {
  return readFileSync(new URL(relative, ETS_ROOT), 'utf8');
}

function sliceBetween(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  assert.notEqual(from, -1, `missing start marker: ${start}`);
  const to = source.indexOf(end, from + start.length);
  assert.notEqual(to, -1, `missing end marker: ${end}`);
  return source.slice(from, to);
}

test('tapping a recent connection reuses the stored login and never starts pairing itself', () => {
  const index = readEts('pages/Index.ets');
  const tap = sliceBetween(index,
    'private onRecentTap(item: RecentConnection): void {',
    'private openRecentWorkspace(item: RecentConnection): void {');
  assert.match(tap, /this\.serverInput = item\.authority;/);
  assert.match(tap, /credentialStore\.load\(item\.origin\)/);
  assert.match(tap, /this\.recentRestoreToken \+= 1;/);
  assert.match(tap, /if \(stored === null\)/);
  assert.match(tap, /this\.openRecentWorkspace\(item\);/);
  assert.equal(tap.includes('this.pairing?.start'), false);
  assert.equal(tap.includes('this.pairing.start'), false);
  assert.equal(tap.includes("this.stage = 'pairing'"), false);
  assert.equal(tap.includes('this.submitConnect'), false);
  // A missing credential keeps the address and points at the explicit pairing
  // button; a stale async result cannot override newer input/stage.
  assert.match(tap, /没有可用的登录凭据/);
  assert.match(tap, /申请配对/);
  assert.match(tap, /this\.stage !== 'connect'/);
  assert.match(tap, /this\.serverInput !== item\.authority/);
  assert.match(tap, /token !== this\.recentRestoreToken/);

  const restore = sliceBetween(index,
    'private openRecentWorkspace(item: RecentConnection): void {',
    'private onClearRecent(): void {');
  assert.match(restore, /this\.lastSessionOrigin = item\.origin;/);
  assert.match(restore, /this\.lastSessionAuthority = item\.authority;/);
  assert.match(restore, /this\.recentServers = addRecentConnection\(/);
  assert.match(restore, /this\.persist\(\);/);
  assert.match(restore, /this\.openWorkspace\(item\.origin, item\.authority\);/);
  assert.equal(restore.includes('this.pairing'), false);
});

test('manual pairing stays available and pending recent restores are invalidated', () => {
  const index = readEts('pages/Index.ets');
  const submit = sliceBetween(index,
    'private submitConnect(): void {', 'private onPairingApproved(');
  assert.match(submit, /this\.recentRestoreToken \+= 1;/);
  assert.match(submit, /this\.pairing\.start\(endpoint\)/);

  const input = sliceBetween(index,
    'private onServerInputChange(value: string): void {', 'private submitConnect(): void {');
  assert.match(input, /this\.recentRestoreToken \+= 1;/);

  const open = sliceBetween(index,
    'private openWorkspace(origin: string, authority: string): void {',
    'private continueLastSession(): void {');
  assert.match(open, /this\.recentRestoreToken \+= 1;/);

  const connect = readEts('views/ConnectView.ets');
  assert.equal(connect.includes('轻触填入地址'), false);
  assert.match(connect, /SectionLabel\('最近连接', '轻触连接'\)/);
  assert.match(connect, /已保存登录的设备轻触直接进入工作台/);
  assert.match(connect, /登录失效时会提示重新配对/);
});
