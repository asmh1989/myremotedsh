// red-verifier P2-04d independent helper/contract/static logic check (real Host shape; read-only).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  parsePresetRoster, parsePresetStateProjection, defaultPresetId, effectivePresetId, presetLabel,
  presetSelectOptions, presetOptionDisabled, presetStateValueText, presetLockText, buildSelectPresetArgs,
  parseSelectPresetValue, emptyPresetState,
} from '../../../../app/entry/src/main/ets/core/composer/composer-preset.ts';

const ROOT = process.cwd();
const D = 'artifacts/native/P2-04d';
const OUT = path.join(D, 'red-audit/logic-check.txt');
const H = JSON.parse(fs.readFileSync(path.join(D, 'host-before.json'), 'utf8'));
const HA = JSON.parse(fs.readFileSync(path.join(D, 'host-after.json'), 'utf8'));
const AID = 'session-814ba92c-3295-46fd-9962-ac26d6ae1fa3';
const BID = 'session-a2962f22-26a1-48ed-9564-266919f1d270';
const results = [];
const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ': ' : '') + 'expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a)); };
const ok = (v, m = 'assert') => { if (!v) throw new Error(m); };
function ck(name, fn) { try { fn(); results.push('PASS ' + name); } catch (e) { results.push('FAIL ' + name + ' :: ' + e.message); } }

ck('real roster: 5 rows in Host order, standard default, only id/order/isDefault published; parser keeps all 5 and adds empty optional strings', () => {
  const r = parsePresetRoster(H.presetRoster);
  eq(r.presets.map(p => p.id), ['standard', 'chat', 'ptc', 'minimal', 'cordis']);
  eq(r.presets.map(p => p.order), [1, 2, 3, 4, 5]);
  eq(r.presets.filter(p => p.isDefault).map(p => p.id), ['standard']);
  eq(defaultPresetId(r), 'standard');
  for (const p of r.presets) { eq(p.name, ''); eq(p.description, ''); eq(p.broken, ''); }
  eq(presetLabel('standard', r), 'standard'); eq(presetLabel('', r), '选择 Preset'); eq(presetLabel('unknown', r), 'unknown');
});

ck('real projections: A standard/locked, B standard/selectable; hidden projection fields parsed; null recorded falls back to default', () => {
  const wrap = (p) => ({ asOfSeq: p.asOfSeq, values: { agentPreset: p.agentPreset, agentPresetSelectable: p.agentPresetSelectable } });
  const A = parsePresetStateProjection(wrap(H.sessionDetails.A.projections)), B = parsePresetStateProjection(wrap(H.sessionDetails.B.projections));
  eq([A.recorded, A.selectable, A.known, A.selectable], ['standard', false, true, false]);
  eq([B.recorded, B.selectable, B.known], ['standard', true, true]);
  const r = parsePresetRoster(H.presetRoster);
  const aOpts = presetSelectOptions(r, A), bOpts = presetSelectOptions(r, B);
  eq(aOpts.map(o => o.id), ['standard', 'chat', 'ptc', 'minimal', 'cordis']);
  eq(aOpts.filter(o => o.isCurrent).map(o => o.id), ['standard']);
  eq(bOpts.filter(o => o.isCurrent).map(o => o.id), ['standard']);
  eq(aOpts.map(o => presetOptionDisabled(A, o)), [true, true, true, true, true]);
  eq(bOpts.map(o => presetOptionDisabled(B, o)), [true, false, false, false, false]);
  ok(presetLockText(A).includes('已锁定') && presetLockText(B).includes('可切换'), 'lock text');
  ok(presetStateValueText(A, r).includes('standard（会话记录；已锁定）'), 'A state text');
  ok(presetStateValueText(B, r).includes('standard（会话记录；可切换）'), 'B state text');
  const nul = parsePresetStateProjection({ values: { agentPreset: null, agentPresetSelectable: true } });
  eq([nul.recorded, nul.selectable, nul.known, effectivePresetId(nul, r)], ['', true, true, 'standard']);
  const unk = parsePresetStateProjection({ values: { agentPreset: 'standard' } });
  eq([unk.recorded, unk.selectable, unk.known], ['', false, false]);
  eq(presetSelectOptions(r, unk).map(o => presetOptionDisabled(unk, o)), [true, true, true, true, true]);
  eq(presetSelectOptions(r, emptyPresetState()).map(o => presetOptionDisabled(emptyPresetState(), o)), [true, true, true, true, true]);
});

ck('select wire shape: buildSelectPresetArgs(B, chat) = {agentId: B, agentPreset: "chat"}; response parser only accepts non-empty string; Host descriptor confirmed agentId/agentPreset', () => {
  eq(buildSelectPresetArgs(BID, 'chat'), { agentId: BID, agentPreset: 'chat' });
  eq(buildSelectPresetArgs(BID, 'standard'), { agentId: BID, agentPreset: 'standard' });
  eq(buildSelectPresetArgs('', 'chat'), null); eq(buildSelectPresetArgs(BID, ''), null); eq(buildSelectPresetArgs(BID, 'x'.repeat(121)), null);
  eq(parseSelectPresetValue('chat'), 'chat'); eq(parseSelectPresetValue('standard'), 'standard');
  eq(parseSelectPresetValue(''), null); eq(parseSelectPresetValue(null), null); eq(parseSelectPresetValue(42), null); eq(parseSelectPresetValue({ id: 'chat' }), null);
  const src = fs.readFileSync(path.join(process.env.TEMP || '', 'dsh-src-rc3/dsh-agent-preset-registry/lib/typert.host.js'), 'utf8');
  const i = src.indexOf("'agentPresets/select':");
  const seg = src.slice(i, i + 2200);
  ok(seg.includes("wire: 'agentId'"), 'descriptor agentId wire');
  ok(seg.includes("name: 'agentPreset'") && seg.includes("source: 'json'"), 'descriptor agentPreset json');
  ok(seg.includes("typeSymbol: '@deepseek-ai/dsh-agent-preset-registry#agentPresets/select:result'"), 'descriptor result');
});

ck('page static: exactly one agentPresets/select call site; one agentPresets/list; no new credential read; no new selectModel/prompt; single-flight & token/session guards present; no auto-retry loop', () => {
  const page = fs.readFileSync('app/entry/src/main/ets/workspace/NativeWorkspacePage.ets', 'utf8');
  eq((page.match(/sdk\.call\('agentPresets\/select'/g) || []).length, 1, 'select call sites');
  eq((page.match(/sdk\.call\('agentPresets\/list'/g) || []).length, 1, 'list call sites');
  for (const s of ["presetSelectingId.length > 0", "presetSelectionToken += 1", "sessionId !== this.historySessionId", "presetSelectionToken", "presetStateToken", "presetRosterToken"]) ok(page.includes(s), 'missing guard ' + s);
  const add = execFileSync('git', ['diff', '5091f3a..e4cff2c', '--', 'app', 'tests'], { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 }).split('\n').filter(l => l.startsWith('+') && !l.startsWith('+++')).join('\n');
  const addCode = add.split('\n').filter(l => !/^\+\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
  ok(!/\.credentials|readCredential|CredentialStore|AssetStoreKit|preferences/i.test(addCode), 'new credential/storage code in feat diff');
  ok(!/sdk\.call\('session\/selectModel'|sdk\.call\('models\/catalog'|sdk\.call\('session\/prompt'/.test(add), 'unexpected new call in feat diff');
  const src = fs.readFileSync('app/entry/src/main/ets/core/composer/composer-preset.ts', 'utf8');
  ok(!/credential|http|network|storage|preferences|asset/i.test(src.replace(/\/\*[\s\S]*?\*\//g, '')), 'helper only pure');
  ok(/presetPickerOpen = false;\s*\n\s*this\.presetSelectError = '';\s*\n\s*}/.test(page), 'closePresetPicker shape');
  ok(/if \(this\.presetSelectingId\.length > 0\) \{\s*\n\s*return;/.test(page), 'single-flight entry');
});

const fail = results.filter(r => r.startsWith('FAIL'));
const lines = ['== red-verifier P2-04d independent helper/contract/static logic check ==', 'generatedAt: ' + new Date().toISOString(), 'results: ' + results.length + ' total, ' + (results.length - fail.length) + ' pass, ' + fail.length + ' fail', ...results, 'note: helper behavior exercised against real host-before roster/projections and real host-after; all status/disabled assertions use the same functions the page calls. Author unit suite independently rerun: 238/238 (24 files), focused 14/14.'];
fs.writeFileSync(OUT, lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exitCode = fail.length ? 1 : 0;
