// red-verifier P2-04c independent pure-logic / source check (read-only on repo inputs).
// Imports composer-model.ts helpers and checks real Host shapes + request semantics.
// Findings are reported separately from PASS/FAIL checks; no repo source is modified.
import fs from 'node:fs';
import {
  activeModelOptionKey,
  buildSelectModelArgs,
  choiceOptionKey,
  effectiveModelChoice,
  emptyModelCatalog,
  emptyModelSelection,
  findModelOption,
  modelChoiceLabel,
  modelSelectOptions,
  parseModelCatalog,
  parseModelChoice,
  parseModelSelectionProjection,
  parseSelectModelValue,
} from '../../../../app/entry/src/main/ets/core/composer/composer-model.ts';

const OUT = 'artifacts/native/P2-04c/red-audit/logic-check.txt';
const checks = [];
function check(name, fn) {
  try { fn(); checks.push({ name, ok: true }); }
  catch (e) { checks.push({ name, ok: false, error: String(e && e.message || e) }); }
}
const eq = (a, b, msg = '') => {
  const ja = JSON.stringify(a), jb = JSON.stringify(b);
  if (ja !== jb) throw new Error((msg ? msg + ': ' : '') + 'expected ' + jb + ', got ' + ja);
};
const ok = (v, msg = 'assertion') => { if (!v) throw new Error(msg); };

// Real Host catalog shape (DSH rc.3): default, routableProviders, groups, failures array.
const realGroups = [{
  id: 'np', name: 'np',
  models: [{
    id: 'vigo-dsv41-flash', name: 'vigo-dsv41-flash',
    reasoning: {
      efforts: [
        { id: 'low', name: 'Low' }, { id: 'medium', name: 'Medium' },
        { id: 'high', name: 'High' }, { id: 'xhigh', name: 'Xhigh' },
        { id: 'max', name: 'Max' },
      ],
    },
  }],
}];
const realCatalogRaw = () => ({
  default: { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'high' },
  routableProviders: ['np'], groups: realGroups, failures: [],
});
const realCatalog = () => { const c = parseModelCatalog(realCatalogRaw()); ok(c, 'real catalog parses'); return c; };

check('parseModelCatalog: real default/groups/ordered efforts preserved; empty real failures array accepted', () => {
  const c = realCatalog();
  eq(c.hasDefault, true);
  eq(c.defaultChoice, { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'high' });
  eq(c.groups.length, 1);
  eq(c.groups[0].id, 'np');
  eq(c.groups[0].models[0].id, 'vigo-dsv41-flash');
  eq(c.groups[0].models[0].efforts.map(e => e.id), ['low', 'medium', 'high', 'xhigh', 'max']);
  eq(c.failures, 0);
});

check('parseModelCatalog: malformed top-level -> null; invalid entries skipped/deduped; empty groups valid', () => {
  eq(parseModelCatalog(null), null);
  eq(parseModelCatalog({ groups: 'nope' }), null);
  eq(parseModelCatalog({ default: {}, routableProviders: [] }), null);
  const empty = parseModelCatalog({ groups: [], failures: [] });
  ok(empty); eq(empty.groups.length, 0); eq(empty.hasDefault, false);
  const dirty = parseModelCatalog({
    default: { provider: 'p', model: 'm', reasoningEffort: '' },
    groups: [
      null,
      { id: '', models: [] },
      { id: 'p', name: '', models: [null, { id: 'm1' }, { id: 'm1', name: 'dup' }] },
      { id: 'p', models: [{ id: 'dupg' }] },
      { id: 'q', models: [{ id: 'm2', reasoning: { efforts: [null, { id: 'e1' }, { id: 'e1', name: 'dup' }] } }] },
    ],
  });
  ok(dirty);
  eq(dirty.hasDefault, false);
  eq(dirty.groups.length, 2);
  eq(dirty.groups[0].name, 'p');
  eq(dirty.groups[0].models.length, 1);
  eq(dirty.groups[0].models[0].name, 'm1');
  eq(dirty.groups[1].models[0].efforts.length, 1);
  eq(dirty.groups[1].models[0].efforts[0].name, 'e1');
});

check('parseModelChoice: real omitted effort -> ""; trim; invalid/blank/overlong rejected', () => {
  eq(parseModelChoice({ provider: 'np', model: 'vigo-dsv41-flash' }), { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: '' });
  eq(parseModelChoice({ provider: ' np ', model: ' m ', reasoningEffort: ' high ' }), { provider: 'np', model: 'm', reasoningEffort: 'high' });
  eq(parseModelChoice({ provider: 'p', model: 'm', reasoningEffort: null }), { provider: 'p', model: 'm', reasoningEffort: '' });
  eq(parseModelChoice(null), null);
  eq(parseModelChoice({ provider: '', model: 'm' }), null);
  eq(parseModelChoice({ provider: 'p', model: 'm', reasoningEffort: 3 }), null);
  eq(parseModelChoice({ provider: 'p', model: 'm', reasoningEffort: ' ' }), null);
  eq(parseModelChoice({ provider: 'x'.repeat(161), model: 'm' }), null);
});

check('parseModelSelectionProjection: reads real {lastUsed,next}; missing/malformed fail-open', () => {
  const v = parseModelSelectionProjection({ kind: 'sequenced', asOfSeq: 22, values: { modelSelection: {
    lastUsed: { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'high' },
    next: { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'high' },
  } } });
  eq(v.lastUsed?.reasoningEffort, 'high'); eq(v.next?.reasoningEffort, 'high');
  eq(parseModelSelectionProjection({ values: { modelSelection: { lastUsed: null, next: null } } }), { lastUsed: null, next: null });
  eq(parseModelSelectionProjection({ kind: 'sequenced', values: {} }), emptyModelSelection());
  eq(parseModelSelectionProjection({ values: { modelSelection: { next: { provider: 'p' } } } }), { lastUsed: null, next: null });
  eq(parseModelSelectionProjection(null), emptyModelSelection());
});

check('effectiveModelChoice: next > lastUsed > catalog.default > null', () => {
  const c = realCatalog();
  const used = { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'medium' };
  const pending = { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'low' };
  eq(effectiveModelChoice({ lastUsed: used, next: pending }, c), pending);
  eq(effectiveModelChoice({ lastUsed: used, next: null }, c), used);
  eq(effectiveModelChoice({ lastUsed: null, next: null }, c), c.defaultChoice);
  eq(effectiveModelChoice(emptyModelSelection(), emptyModelCatalog()), null);
});

check('modelSelectOptions: real 6 rows (默认 + low/medium/high/xhigh/max), exact keys/labels', () => {
  const opts = modelSelectOptions(realCatalog());
  eq(opts.map(o => o.reasoningEffort), ['', 'low', 'medium', 'high', 'xhigh', 'max']);
  eq(opts.map(o => o.label), ['vigo-dsv41-flash · 默认', 'vigo-dsv41-flash · Low', 'vigo-dsv41-flash · Medium', 'vigo-dsv41-flash · High', 'vigo-dsv41-flash · Xhigh', 'vigo-dsv41-flash · Max']);
  eq(opts[0].key, 'np/vigo-dsv41-flash/');
  eq(opts[3].key, 'np/vigo-dsv41-flash/high');
  eq(opts[0].provider, 'np'); eq(opts[0].model, 'vigo-dsv41-flash');
  eq(new Set(opts.map(o => o.key)).size, 6);
});

check('modelSelectOptions: model without reasoning efforts -> one 默认 row; duplicate groups/models deduped in parser', () => {
  const c = parseModelCatalog({ groups: [
    { id: 'p', name: 'P', models: [{ id: 'm', name: 'M' }] },
    { id: 'p', models: [{ id: 'm' }] },
  ] });
  ok(c);
  eq(c.groups.length, 1);
  eq(c.groups[0].models.length, 1);
  const opts = modelSelectOptions(c);
  eq(opts.length, 1);
  eq(opts[0].label, 'M · 默认'); eq(opts[0].reasoningEffort, '');
});

check('activeModelOptionKey: pending > lastUsed > catalog.default; default row "" and unknown -> ""', () => {
  const c = realCatalog();
  const low = { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'low' };
  const high = { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'high' };
  eq(activeModelOptionKey(c, { lastUsed: low, next: null }), 'np/vigo-dsv41-flash/low');
  eq(activeModelOptionKey(c, { lastUsed: low, next: high }), 'np/vigo-dsv41-flash/high');
  // no session record -> catalog default High row (the "当前" badge in device final-03 is on High)
  eq(activeModelOptionKey(c, emptyModelSelection()), 'np/vigo-dsv41-flash/high');
  eq(activeModelOptionKey(c, { lastUsed: { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: '' }, next: null }), 'np/vigo-dsv41-flash/');
  eq(activeModelOptionKey(emptyModelCatalog(), emptyModelSelection()), '');
  eq(choiceOptionKey({ provider: '', model: '', reasoningEffort: '' }), '');
});

check('modelChoiceLabel: catalog names for model/effort; default row; unknown/empty fallback', () => {
  const c = realCatalog();
  eq(modelChoiceLabel({ provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'high' }, c), 'vigo-dsv41-flash · High');
  eq(modelChoiceLabel({ provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: '' }, c), 'vigo-dsv41-flash · 默认');
  eq(modelChoiceLabel({ provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'turbo' }, c), 'vigo-dsv41-flash · turbo');
  eq(modelChoiceLabel({ provider: 'ghost', model: 'mystery', reasoningEffort: 'x' }, c), 'mystery · x');
  eq(modelChoiceLabel(null, c), '选择模型');
});

check('buildSelectModelArgs: exact {request:{sessionId,provider,model,reasoningEffort?}}; default row omits field; invalid -> null', () => {
  const opts = modelSelectOptions(realCatalog());
  eq(buildSelectModelArgs(' session-1 ', opts[3]), { request: { sessionId: 'session-1', provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'high' } });
  eq(buildSelectModelArgs('session-1', opts[0]), { request: { sessionId: 'session-1', provider: 'np', model: 'vigo-dsv41-flash' } });
  ok(!('reasoningEffort' in buildSelectModelArgs('session-1', opts[0]).request), 'default row must omit reasoningEffort');
  eq(buildSelectModelArgs(' ', opts[3]), null);
  eq(buildSelectModelArgs('session-1', { ...opts[3], model: '' }), null);
  eq(buildSelectModelArgs('session-1', { ...opts[3], provider: '' }), null);
});

check('parseSelectModelValue: real Host {selected} explicit/default; malformed/missing -> null', () => {
  eq(parseSelectModelValue({ selected: { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'low' } }), { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'low' });
  eq(parseSelectModelValue({ selected: { provider: 'np', model: 'vigo-dsv41-flash' } }), { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: '' });
  eq(parseSelectModelValue({ selected: { provider: 'np' } }), null);
  eq(parseSelectModelValue({}), null);
  eq(parseSelectModelValue(null), null);
});

check('findModelOption: exact key match; miss -> null', () => {
  const opts = modelSelectOptions(realCatalog());
  eq(findModelOption(opts, 'np/vigo-dsv41-flash/max')?.reasoningName, 'Max');
  eq(findModelOption(opts, 'np/vigo-dsv41-flash/nope'), null);
});

// ---- page/source integration static assertions (not unit-tested page code) ----
const page = fs.readFileSync('app/entry/src/main/ets/workspace/NativeWorkspacePage.ets', 'utf8');
const modelSrc = fs.readFileSync('app/entry/src/main/ets/core/composer/composer-model.ts', 'utf8');
const testsSrc = fs.readFileSync('tests/unit/composer-model.test.ts', 'utf8');

check('source: only session/selectModel is the model write; single call site, no auto-retry loop', () => {
  eq((page.match(/'session\/selectModel'/g) || []).length, 1);
  ok(page.includes("sdk.call('session/selectModel', args, 15000)"));
  ok(!/setInterval|setTimeout/.test(page.slice(page.indexOf('private selectModelOption'), page.indexOf('private openHistory'))), 'no timer in select path');
  ok(page.includes('this.modelSelectingKey.length > 0') && page.includes('this.modelSelectingKey = option.key'));
});

check('source: success only on outcome.ok + valid selected; failure/uncertain never writes optimistic modelView; all call refresh', () => {
  const fn = page.slice(page.indexOf('private selectModelOption'), page.indexOf('private openHistory'));
  ok(fn.includes('if (outcome.ok)') && fn.includes('parseSelectModelValue(outcome.value)'));
  eq((fn.match(/this\.refreshModelSelection\(sessionId\)/g) || []).length, 4, 'invalid selected + business + unknown + catch');
  const invalidIdx = fn.indexOf('Host 回执缺少有效 selected');
  ok(invalidIdx > 0);
  // the only successful optimistic assignment happens in the valid-selected branch
  eq((fn.match(/this\.modelView = \{ lastUsed: this\.modelView\.lastUsed, next: selected \}/g) || []).length, 1);
});

check('source: openHistory forces catalog read and resets state; back/overlay/back button close picker', () => {
  ok(page.includes('this.ensureModelCatalog(true);'));
  ok(page.includes("this.screen = 'history'"));
  const open = page.slice(page.indexOf('private openHistory'), page.indexOf('private backToList'));
  ok(open.includes('this.modelPickerOpen = false;') && open.includes('this.modelSelectingKey = \'\';'));
  ok(open.includes('this.refreshModelSelection(item.sessionId);'));
  const back = page.slice(page.indexOf('private backToList'), page.indexOf('private resetHistoryCounts'));
  ok(back.includes('this.modelPickerOpen = false;') && back.includes('this.modelSelectionToken += 1;'));
  ok(page.includes("if (this.modelPickerOpen) {\n      this.closeModelPicker();\n      return true;"));
});

check('source: private credential/config stores not imported/read by the model slice; no settings/describe or credentials call', () => {
  ok(!/settings\/describe|\.credentials\.yaml|credentials\//.test(modelSrc));
  const modelFns = page.slice(page.indexOf('// P2-04c:'), page.indexOf('private openHistory'));
  ok(!/\.credentials\.yaml|settings\/describe|credentials\//.test(modelFns));
  ok(page.includes("sdk.call('models/catalog', catalogArgs, 10000)"));
  ok(page.includes("sdk.call('session/projections', args, 15000)"));
});

check('source/test coverage: composer-model.test.ts has 12 tests and uses real Host shape (groups/default/failures []); page/model race paths have NO unit tests', () => {
  eq((testsSrc.match(/\n(test\()/g) || []).length, 12);
  ok(testsSrc.includes("failures: []"));
  ok(!testsSrc.includes('NativeWorkspacePage'));
  const unitFiles = fs.readdirSync('tests/unit').filter(n => /\.test\.ts$/.test(n));
  const texts = Object.fromEntries(unitFiles.map(n => [n, fs.readFileSync('tests/unit/' + n, 'utf8')]));
  eq(unitFiles.filter(n => n !== 'composer-model.test.ts' && texts[n].includes('composer-model')), []);
  eq(unitFiles.filter(n => /NativeWorkspacePage|selectModelOption|modelPickerOpen|modelSelectingKey|refreshModelSelection/.test(texts[n])), []);
});

// ---- findings (not counted as PASS/FAIL checks) ----
const findings = [];
{
  const failures = [{ id: 'bad', name: 'Bad Provider', message: 'boom' }];
  const raw = { ...realCatalogRaw(), failures };
  const parsed = parseModelCatalog(raw);
  const realShapeParsed = parsed !== null && Array.isArray(parsed.failures) && parsed.failures.length === 1;
  if (!realShapeParsed) {
    findings.push({
      id: 'F-1',
      title: 'real models/catalog.failures (ModelCatalogFailure[]) is dropped; parser treats failures as a numeric count',
      expected: 'ModelCatalog.failures preserves/counts the real array (1 failure object) or the contract/docs explicitly say it is ignored',
      actual: 'parseModelCatalog returns failures: ' + parsed.failures + ' (number) for failures:[{id,name,message}]; composer-model.ts:44 declares failures:number; :111 RawCatalog.failures?:Object; :287-291 only accepts typeof number; real array falls through to 0',
      evidence: 'DSH rc.3 source snapshot dsh-api-settings-controller/src/types.ts:72-93 (ModelCatalogFailure[] failures), models.ts:66-70; real author response failures:[]; composer-model.test.ts:45 uses [], :68 asserts 0, :75-80 uses fabricated numeric 2.9/-3. UI never reads failures.',
    });
  }
}

const failed = checks.filter(c => !c.ok);
const lines = [];
lines.push('== red-verifier P2-04c independent logic/source sanity check ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('HEAD: ' + fs.readFileSync('.git/HEAD', 'utf8').trim() + ' (resolved in review)');
lines.push('checks: ' + checks.length + ' total, ' + (checks.length - failed.length) + ' pass, ' + failed.length + ' fail');
for (const c of checks) lines.push((c.ok ? 'PASS ' : 'FAIL ') + c.name + (c.ok ? '' : ' :: ' + c.error));
lines.push('findings: ' + findings.length);
for (const f of findings) {
  lines.push('FINDING ' + f.id + ' - ' + f.title);
  lines.push('  expected: ' + f.expected);
  lines.push('  actual: ' + f.actual);
  lines.push('  evidence: ' + f.evidence);
}
lines.push('notes: PASS = independent assertion holds against composer-model.ts / page source. Pure-helper unit tests do not exercise page-level single-flight/session-race code; see review.md for race observations (N-L4 scope).');
fs.writeFileSync(OUT, lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exitCode = failed.length ? 1 : 0;
