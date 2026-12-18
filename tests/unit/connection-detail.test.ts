import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildConnectionDetail,
  formatConnectionClock,
  sanitizeOriginForDisplay,
} from '../../app/entry/src/main/ets/core/connection/connection-detail.ts';
import type {
  ConnectionDetailInput,
  ConnectionDetailView,
} from '../../app/entry/src/main/ets/core/connection/connection-detail.ts';

function input(overrides: Partial<ConnectionDetailInput> = {}): ConnectionDetailInput {
  return {
    origin: 'http://2.0.1.2:3092',
    authority: '2.0.1.2:3092',
    phase: 'ready',
    generation: 3,
    listLoaded: true,
    listLoading: false,
    listError: '',
    sessionCount: 24,
    listFetchedAt: new Date(2026, 11, 18, 23, 13, 0).getTime(),
    listElapsedMs: 38,
    listVersion: 9,
    wsFollowState: 'ready',
    projectCount: 2,
    archivedCount: 0,
    pinnedCount: 0,
    wsTreeRev: 4,
    ...overrides,
  };
}

test('connection detail: sanitizes userinfo/query/fragment and keeps scheme+host+path', () => {
  assert.equal(sanitizeOriginForDisplay('http://user:pass@2.0.1.2:3092/a?token=abc#frag'), 'http://2.0.1.2:3092/a');
  assert.equal(sanitizeOriginForDisplay('http://2.0.1.2:3092'), 'http://2.0.1.2:3092');
  assert.equal(sanitizeOriginForDisplay('2.0.1.2:3092?code=secret#x'), '2.0.1.2:3092');
  assert.equal(sanitizeOriginForDisplay('   '), '');
  assert.equal(sanitizeOriginForDisplay(''), '');
});

test('connection detail: ready/loaded state exposes status, counts, freshness and can refresh', () => {
  const view: ConnectionDetailView = buildConnectionDetail(input());
  assert.equal(view.originText, 'http://2.0.1.2:3092');
  assert.equal(view.authorityText, '2.0.1.2:3092');
  assert.equal(view.statusLabel, '已连通');
  assert.ok(view.statusDetail.includes('连接代次 #3'));
  assert.equal(view.listLabel, '会话：已加载 24 条');
  assert.ok(view.listDetail.includes('12-18 23:13'));
  assert.ok(view.listDetail.includes('38 ms'));
  assert.ok(view.listDetail.includes('列表版本 #9'));
  assert.equal(view.projectLabel, 'Host 项目基线已就绪');
  assert.ok(view.projectDetail.includes('Host 项目 2 个'));
  assert.ok(view.projectDetail.includes('Host 置顶 0 个'));
  assert.ok(view.projectDetail.includes('已归档 0 个'));
  assert.ok(view.projectDetail.includes('树版本 #4'));
  assert.equal(view.canRefresh, true);
  assert.equal(view.hasListError, false);
  assert.equal(view.projectNote, '');
  assert.equal(view.refreshLabel, '刷新会话列表（只读）');
  assert.ok(view.footNote.includes('只读视图'));
  assert.ok(view.footNote.includes('Cookie'));
});

test('connection detail: loading disables refresh, error is flagged, and refresh is re-enabled after loading', () => {
  const loading = buildConnectionDetail(input({ listLoading: true, listFetchedAt: 0 }));
  assert.equal(loading.listLabel, '会话：正在刷新…');
  assert.ok(loading.listDetail.includes('正在刷新'));
  assert.equal(loading.canRefresh, false);
  const failed = buildConnectionDetail(input({ listLoading: false, listError: 'network', listLoaded: false }));
  assert.equal(failed.listLabel, '会话：上次刷新失败');
  assert.equal(failed.hasListError, true);
  assert.equal(failed.canRefresh, true);
  const retry = buildConnectionDetail(input({ listLoading: true, listError: 'network' }));
  assert.equal(retry.listLabel, '会话：正在刷新…');
  assert.equal(retry.hasListError, true);
  assert.equal(retry.canRefresh, false);
});

test('connection detail: non-ready phases map to clear labels and keep refresh disabled', () => {
  const expected: Record<string, string> = {
    probing: '正在校验…',
    unauthorized: '需要重新配对',
    forbidden: '访问被拒绝',
    'network-error': '网络不可达',
    'server-error': '服务暂时不可用',
    'protocol-error': '协议异常',
    idle: '尚未校验',
    'bad-media': '链路异常',
  };
  for (const [phase, label] of Object.entries(expected)) {
    const view = buildConnectionDetail(input({ phase, listLoading: false }));
    assert.equal(view.statusLabel, label, phase);
    assert.equal(view.canRefresh, false, phase);
    assert.ok(view.statusDetail.includes('链路未就绪'), phase);
  }
});

test('connection detail: workspace follow states and zero-project note are explicit', () => {
  const connecting = buildConnectionDetail(input({ wsFollowState: 'connecting', projectCount: 0 }));
  assert.equal(connecting.projectLabel, '正在读取 Host 项目基线…');
  assert.equal(connecting.projectNote, '');
  const failed = buildConnectionDetail(input({ wsFollowState: 'error', projectCount: 0 }));
  assert.equal(failed.projectLabel, 'Host 项目基线读取失败（本机降级显示）');
  assert.equal(failed.projectNote, '');
  const off = buildConnectionDetail(input({ wsFollowState: 'off', projectCount: 0 }));
  assert.equal(off.projectLabel, 'Host 项目基线未启用');
  assert.equal(off.projectNote, '');
  const readyZero = buildConnectionDetail(input({ wsFollowState: 'ready', projectCount: 0 }));
  assert.equal(readyZero.projectLabel, 'Host 项目基线已就绪');
  assert.ok(readyZero.projectNote.includes('当前没有 Host 项目'));
  assert.ok(readyZero.projectNote.includes('本机 cwd 降级'));
});

test('connection detail: not-yet-loaded list and zero timestamp are explicit', () => {
  const view = buildConnectionDetail(input({ listLoaded: false, listFetchedAt: 0, sessionCount: 0 }));
  assert.equal(view.listLabel, '会话：尚未加载');
  assert.equal(view.listDetail, '尚未刷新 · 列表版本 #9');
  assert.equal(formatConnectionClock(0), '—');
  assert.equal(formatConnectionClock(new Date(2026, 0, 2, 3, 4, 5).getTime()), '01-02 03:04');
});

test('connection detail: origin sanitization prevents password/token/code echo into the view', () => {
  const view = buildConnectionDetail(input({
    origin: 'http://alice:topsecret@2.0.1.2:3092/?q=SECRET_MARKER#frag',
    authority: 'alice:topsecret@2.0.1.2:3092?pairing=CODE',
  }));
  const serialized: string = JSON.stringify(view);
  assert.equal(view.originText, 'http://2.0.1.2:3092/');
  assert.equal(view.authorityText, '2.0.1.2:3092');
  assert.equal(serialized.includes('SECRET_MARKER'), false);
  assert.equal(serialized.includes('topsecret'), false);
  assert.equal(serialized.includes('pairing=CODE'), false);
});

test('connection detail: does not mutate input and returns stable plain data', () => {
  const source = input({ projectCount: 3, archivedCount: 1, pinnedCount: 2 });
  const snapshot = JSON.stringify(source);
  const a = buildConnectionDetail(source);
  const b = buildConnectionDetail(source);
  assert.deepEqual(a, b);
  assert.equal(JSON.stringify(source), snapshot);
  assert.equal(Object.isFrozen(a), false);
});
