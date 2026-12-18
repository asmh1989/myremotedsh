import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildSelectPresetArgs,
  defaultPresetId,
  effectivePresetId,
  emptyPresetRoster,
  emptyPresetState,
  findPresetOption,
  findPresetRow,
  parsePresetRoster,
  parsePresetStateProjection,
  parseSelectPresetValue,
  presetLabel,
  presetLockText,
  presetOptionDisabled,
  presetRowDetail,
  presetSelectOptions,
  presetStateValueText,
} from '../../app/entry/src/main/ets/core/composer/composer-preset.ts';
import type {
  PresetRoster,
  PresetSelectOption,
  PresetStateView,
} from '../../app/entry/src/main/ets/core/composer/composer-preset.ts';

// Real agentPresets/list shape observed on the target Host (2026-12-19):
// rows carry id/order/isDefault only; no name/description/broken.
const rawRoster = {
  presets: [
    { id: 'standard', order: 1, isDefault: true },
    { id: 'chat', order: 2, isDefault: false },
    { id: 'ptc', order: 3, isDefault: false },
    { id: 'minimal', order: 4, isDefault: false },
    { id: 'cordis', order: 5, isDefault: false },
  ],
};

function rosterOf(): PresetRoster {
  const parsed = parsePresetRoster(rawRoster);
  assert.ok(parsed);
  return parsed;
}

function state(recorded: string, selectable: boolean): PresetStateView {
  return { recorded: recorded, selectable: selectable, known: true };
}

test('parsePresetRoster: real roster keeps five Host presets in order with standard default', () => {
  const roster = rosterOf();
  assert.deepEqual(roster.presets.map((row) => row.id), ['standard', 'chat', 'ptc', 'minimal', 'cordis']);
  assert.deepEqual(roster.presets.map((row) => row.order), [1, 2, 3, 4, 5]);
  assert.deepEqual(roster.presets.map((row) => row.isDefault), [true, false, false, false, false]);
  assert.deepEqual(roster.presets.map((row) => row.name), ['', '', '', '', '']);
  assert.equal(defaultPresetId(roster), 'standard');
});

test('parsePresetRoster: malformed top-level is rejected, empty valid roster is accepted', () => {
  assert.equal(parsePresetRoster(null), null);
  assert.equal(parsePresetRoster('nope'), null);
  assert.equal(parsePresetRoster({}), null);
  assert.equal(parsePresetRoster({ presets: 'standard' }), null);
  assert.deepEqual(parsePresetRoster({ presets: [] }), { presets: [] });
  assert.equal(defaultPresetId(emptyPresetRoster()), '');
});

test('parsePresetRoster: orders stably, skips invalid/duplicate rows, keeps optional text and broken', () => {
  const parsed = parsePresetRoster({
    presets: [
      { id: 'no-order', name: 'No Order' },
      { id: 'late', order: 9, name: 'Late', description: 'last' },
      { id: '   ' },
      null,
      'bad',
      { id: 'early', order: 2 },
      { id: 'early', order: 0, name: 'duplicate must be skipped' },
      { id: 'mid', order: 3, isDefault: true, broken: 'activation failed', name: '  Mid  ' },
      { id: 'tie', order: 3, name: 'Tie' },
    ],
  });
  assert.ok(parsed);
  assert.deepEqual(parsed.presets.map((row) => row.id), ['no-order', 'early', 'mid', 'tie', 'late']);
  const mid = findPresetRow(parsed, 'mid');
  assert.ok(mid);
  assert.equal(mid.name, 'Mid');
  assert.equal(mid.broken, 'activation failed');
  assert.equal(mid.isDefault, true);
  assert.equal(presetRowDetail(mid), 'mid · 默认 · 不可用：activation failed');
  const early = findPresetRow(parsed, 'early');
  assert.ok(early);
  assert.equal(early.order, 2);
  const noOrder = findPresetRow(parsed, 'no-order');
  assert.ok(noOrder);
  assert.equal(noOrder.order, 1);
  assert.equal(early.isDefault, false);
  assert.equal(presetRowDetail(early), 'early');
});

test('parsePresetStateProjection: A locked standard and B selectable standard', () => {
  const a = parsePresetStateProjection({
    asOfSeq: 22,
    values: { agentPreset: 'standard', agentPresetSelectable: false },
  });
  assert.deepEqual(a, { recorded: 'standard', selectable: false, known: true });
  assert.equal(presetLockText(a), '已锁定：会话已开始首轮（Host agent-preset/locked）');

  const b = parsePresetStateProjection({
    asOfSeq: 4,
    values: { agentPreset: 'standard', agentPresetSelectable: true },
  });
  assert.deepEqual(b, { recorded: 'standard', selectable: true, known: true });
  assert.equal(presetLockText(b), '可切换：会话尚未开始首轮');
});

test('parsePresetStateProjection: unrecorded null preset falls back to the roster default', () => {
  const view = parsePresetStateProjection({
    values: { agentPreset: null, agentPresetSelectable: true },
  });
  assert.deepEqual(view, { recorded: '', selectable: true, known: true });
  assert.equal(effectivePresetId(view, rosterOf()), 'standard');
  assert.equal(presetStateValueText(view, rosterOf()), 'standard（目录默认；可切换）');
});

test('parsePresetStateProjection: missing/invalid selectable or preset keeps state unknown and read-only', () => {
  const cases: Object[] = [
    null,
    {},
    { values: null },
    { values: { agentPreset: 'chat' } },
    { values: { agentPreset: 'chat', agentPresetSelectable: 'yes' } },
    { values: { agentPreset: 42, agentPresetSelectable: true } },
    { values: { agentPreset: '  ', agentPresetSelectable: true } },
  ];
  for (const raw of cases) {
    const view = parsePresetStateProjection(raw);
    assert.equal(view.known, false);
    assert.equal(view.selectable, false);
    assert.equal(view.recorded, '');
    assert.equal(presetLockText(view), 'Preset 状态未知：仅可查看，不可切换');
  }
  assert.deepEqual(emptyPresetState(), { recorded: '', selectable: false, known: false });
});

test('effectivePresetId and presetLabel: recorded wins; unknown id and empty id fall back safely', () => {
  const roster = rosterOf();
  assert.equal(effectivePresetId(state('chat', true), roster), 'chat');
  assert.equal(effectivePresetId(state('', true), roster), 'standard');
  assert.equal(presetLabel('', roster), '选择 Preset');
  assert.equal(presetLabel('standard', roster), 'standard');
  assert.equal(presetLabel('custom-preset', roster), 'custom-preset');
  const named = parsePresetRoster({ presets: [{ id: 'x', name: 'X Mode', isDefault: true }] });
  assert.ok(named);
  assert.equal(presetLabel('x', named), 'X Mode');
});

test('presetSelectOptions: marks current/default rows and preserves Host broken state', () => {
  const roster = parsePresetRoster({
    presets: [
      { id: 'standard', order: 1, isDefault: true },
      { id: 'chat', order: 2 },
      { id: 'broken-one', order: 3, broken: 'boom' },
    ],
  });
  assert.ok(roster);
  const options = presetSelectOptions(roster, state('chat', true));
  assert.deepEqual(options, [
    { id: 'standard', label: 'standard', isDefault: true, isCurrent: false, broken: '' },
    { id: 'chat', label: 'chat', isDefault: false, isCurrent: true, broken: '' },
    { id: 'broken-one', label: 'broken-one', isDefault: false, isCurrent: false, broken: 'boom' },
  ]);
  assert.equal(findPresetOption(options, 'chat')?.isCurrent, true);
  assert.equal(findPresetOption(options, 'missing'), null);
});

test('presetSelectOptions: unrecorded state highlights the default row', () => {
  const options = presetSelectOptions(rosterOf(), state('', true));
  const current = options.filter((option) => option.isCurrent);
  assert.deepEqual(current.map((option) => option.id), ['standard']);
});

test('presetOptionDisabled: B can switch to chat/standard; A is locked; broken/unknown/current are blocked', () => {
  const roster = rosterOf();
  const bOptions = presetSelectOptions(roster, state('standard', true));
  const standard = findPresetOption(bOptions, 'standard');
  const chat = findPresetOption(bOptions, 'chat');
  assert.ok(standard && chat);
  assert.equal(presetOptionDisabled(state('standard', true), standard), true); // current
  assert.equal(presetOptionDisabled(state('standard', true), chat), false);
  for (const option of presetSelectOptions(roster, state('standard', false))) {
    assert.equal(presetOptionDisabled(state('standard', false), option), true);
  }
  assert.equal(presetOptionDisabled(emptyPresetState(), chat), true);
  const brokenRoster = parsePresetRoster({ presets: [{ id: 'bad', broken: 'boom' }, { id: 'ok' }] });
  assert.ok(brokenRoster);
  const brokenOptions = presetSelectOptions(brokenRoster, state('ok', true));
  const broken = findPresetOption(brokenOptions, 'bad');
  assert.ok(broken);
  assert.equal(presetOptionDisabled(state('ok', true), broken), true);
});

test('presetStateValueText: reports recorded vs default source and lock state', () => {
  const roster = rosterOf();
  assert.equal(presetStateValueText(state('standard', false), roster), 'standard（会话记录；已锁定）');
  assert.equal(presetStateValueText(state('standard', true), roster), 'standard（会话记录；可切换）');
  assert.equal(presetStateValueText(emptyPresetState(), roster), '未读到 Preset 状态');
});

test('buildSelectPresetArgs: exact wire shape { agentId: sessionId, agentPreset }', () => {
  assert.deepEqual(buildSelectPresetArgs('session-b', 'chat'), {
    agentId: 'session-b',
    agentPreset: 'chat',
  });
  assert.deepEqual(buildSelectPresetArgs('  session-b  ', '  chat  '), {
    agentId: 'session-b',
    agentPreset: 'chat',
  });
  assert.equal(buildSelectPresetArgs('', 'chat'), null);
  assert.equal(buildSelectPresetArgs('session-b', '   '), null);
  assert.equal(buildSelectPresetArgs('session-b', 'x'.repeat(121)), null);
});

test('parseSelectPresetValue: only a non-empty committed string is accepted', () => {
  assert.equal(parseSelectPresetValue('chat'), 'chat');
  assert.equal(parseSelectPresetValue('  minimal  '), 'minimal');
  assert.equal(parseSelectPresetValue(''), null);
  assert.equal(parseSelectPresetValue('   '), null);
  assert.equal(parseSelectPresetValue(null), null);
  assert.equal(parseSelectPresetValue(undefined), null);
  assert.equal(parseSelectPresetValue({ agentPreset: 'chat' }), null);
  assert.equal(parseSelectPresetValue('x'.repeat(121)), null);
});

test('B flow: standard -> chat -> standard only offers Host-committed transitions', () => {
  const roster = rosterOf();
  let view = parsePresetStateProjection({
    values: { agentPreset: 'standard', agentPresetSelectable: true },
  });
  let options = presetSelectOptions(roster, view);
  let chat: PresetSelectOption | null = findPresetOption(options, 'chat');
  assert.ok(chat);
  assert.equal(presetOptionDisabled(view, chat), false);
  const args = buildSelectPresetArgs('session-b', chat.id);
  assert.deepEqual(args, { agentId: 'session-b', agentPreset: 'chat' });
  const committed = parseSelectPresetValue('chat');
  assert.equal(committed, 'chat');
  // Only a Host commit of the requested id is applied.
  view = state(committed as string, true);
  assert.equal(effectivePresetId(view, roster), 'chat');
  options = presetSelectOptions(roster, view);
  chat = findPresetOption(options, 'chat');
  const standard = findPresetOption(options, 'standard');
  assert.ok(chat && standard);
  assert.equal(chat.isCurrent, true);
  assert.equal(presetOptionDisabled(view, standard), false);
  const backArgs = buildSelectPresetArgs('session-b', 'standard');
  assert.deepEqual(backArgs, { agentId: 'session-b', agentPreset: 'standard' });
  view = state(parseSelectPresetValue('standard') as string, true);
  assert.equal(effectivePresetId(view, roster), 'standard');
  assert.equal(findPresetOption(presetSelectOptions(roster, view), 'standard')?.isCurrent, true);
});
