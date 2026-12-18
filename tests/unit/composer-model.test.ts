import test from 'node:test';
import assert from 'node:assert/strict';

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
} from '../../app/entry/src/main/ets/core/composer/composer-model.ts';
import type {
  ModelCatalog,
  ModelChoice,
  ModelSelectOption,
} from '../../app/entry/src/main/ets/core/composer/composer-model.ts';

const rawCatalog = {
  default: { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'low' },
  routableProviders: ['np'],
  groups: [{
    id: 'np',
    name: 'np',
    models: [{
      id: 'vigo-dsv41-flash',
      name: 'vigo-dsv41-flash',
      reasoning: {
        efforts: [
          { id: 'low', name: 'Low' },
          { id: 'medium', name: 'Medium' },
          { id: 'high', name: 'High' },
          { id: 'xhigh', name: 'Xhigh' },
          { id: 'max', name: 'Max' },
        ],
      },
    }],
  }],
  failures: [],
};

function catalogOf(): ModelCatalog {
  const parsed = parseModelCatalog(rawCatalog);
  assert.ok(parsed);
  return parsed;
}

function option(catalog: ModelCatalog, key: string): ModelSelectOption {
  const found = findModelOption(modelSelectOptions(catalog), key);
  assert.ok(found, 'option ' + key);
  return found;
}

test('parseModelCatalog: preserves the real catalog default, groups, model and ordered efforts', () => {
  const c = catalogOf();
  assert.equal(c.hasDefault, true);
  assert.deepEqual(c.defaultChoice, { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'low' });
  assert.equal(c.groups.length, 1);
  assert.equal(c.groups[0].id, 'np');
  assert.equal(c.groups[0].models.length, 1);
  assert.deepEqual(c.groups[0].models[0].efforts.map(e => e.id), ['low', 'medium', 'high', 'xhigh', 'max']);
  assert.equal(c.failures, 0);
});

test('parseModelCatalog: malformed top level yields null, invalid entries skipped, empty groups valid, real failures array ignored (N-L10)', () => {
  assert.equal(parseModelCatalog(null), null);
  assert.equal(parseModelCatalog({ groups: 'nope' }), null);
  assert.equal(parseModelCatalog({ default: {}, routableProviders: [] }), null);
  // N-L10: real Host models/catalog.failures is ModelCatalogFailure[] ({id,name,message}).
  // This slice's legacy numeric field ignores the real array (always 0; no UI/failure display).
  const valid = parseModelCatalog({ groups: [], failures: [] });
  assert.ok(valid);
  assert.equal(valid.groups.length, 0);
  assert.equal(valid.hasDefault, false);
  assert.equal(valid.failures, 0);
  const withFailures = parseModelCatalog({
    groups: [],
    failures: [{ id: 'np', name: 'np', message: 'catalog unavailable' }],
  });
  assert.ok(withFailures);
  assert.equal(withFailures.failures, 0);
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
  assert.ok(dirty);
  assert.equal(dirty.hasDefault, false);
  assert.equal(dirty.groups.length, 2);
  assert.equal(dirty.groups[0].name, 'p');
  assert.equal(dirty.groups[0].models.length, 1);
  assert.equal(dirty.groups[0].models[0].name, 'm1');
  assert.equal(dirty.groups[1].models[0].efforts.length, 1);
  assert.equal(dirty.groups[1].models[0].efforts[0].name, 'e1');
});

test('parseModelChoice: requires non-empty provider/model; absent effort is "", invalid effort is rejected', () => {
  assert.deepEqual(parseModelChoice({ provider: ' np ', model: ' m ', reasoningEffort: ' high ' }), { provider: 'np', model: 'm', reasoningEffort: 'high' });
  assert.deepEqual(parseModelChoice({ provider: 'np', model: 'm' }), { provider: 'np', model: 'm', reasoningEffort: '' });
  assert.deepEqual(parseModelChoice({ provider: 'np', model: 'm', reasoningEffort: null }), { provider: 'np', model: 'm', reasoningEffort: '' });
  assert.equal(parseModelChoice(null), null);
  assert.equal(parseModelChoice({ provider: '', model: 'm' }), null);
  assert.equal(parseModelChoice({ provider: 'np', model: 'm', reasoningEffort: 3 }), null);
  assert.equal(parseModelChoice({ provider: 'np', model: 'm', reasoningEffort: ' ' }), null);
  assert.equal(parseModelChoice({ provider: 'x'.repeat(161), model: 'm' }), null);
});

test('parseModelSelectionProjection: reads {lastUsed,next}; missing/invalid projection is empty', () => {
  const view = parseModelSelectionProjection({
    kind: 'sequenced', asOfSeq: 3,
    values: { modelSelection: { lastUsed: { provider: 'np', model: 'm', reasoningEffort: 'low' }, next: { provider: 'np', model: 'm', reasoningEffort: 'high' } } },
  });
  assert.equal(view.lastUsed?.reasoningEffort, 'low');
  assert.equal(view.next?.reasoningEffort, 'high');
  assert.deepEqual(parseModelSelectionProjection({ values: { modelSelection: { lastUsed: null, next: null } } }), { lastUsed: null, next: null });
  assert.deepEqual(parseModelSelectionProjection({ kind: 'sequenced', values: {} }), emptyModelSelection());
  assert.deepEqual(parseModelSelectionProjection({ values: { modelSelection: { next: { provider: 'p' } } } }), { lastUsed: null, next: null });
  assert.deepEqual(parseModelSelectionProjection(null), emptyModelSelection());
});

test('effectiveModelChoice: pending next wins over lastUsed, then catalog default, else null', () => {
  const c = catalogOf();
  const used: ModelChoice = { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'low' };
  const pending: ModelChoice = { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'high' };
  assert.deepEqual(effectiveModelChoice({ lastUsed: used, next: pending }, c), pending);
  assert.deepEqual(effectiveModelChoice({ lastUsed: used, next: null }, c), used);
  assert.deepEqual(effectiveModelChoice({ lastUsed: null, next: null }, c), c.defaultChoice);
  assert.equal(effectiveModelChoice(emptyModelSelection(), emptyModelCatalog()), null);
});

test('modelSelectOptions: default row + one row per effort, labels and keys unique', () => {
  const c = catalogOf();
  const options = modelSelectOptions(c);
  assert.equal(options.length, 6);
  assert.deepEqual(options.map(o => o.reasoningEffort), ['', 'low', 'medium', 'high', 'xhigh', 'max']);
  assert.equal(options[0].label, 'vigo-dsv41-flash · 默认');
  assert.equal(options[3].label, 'vigo-dsv41-flash · High');
  assert.equal(options[0].key, 'np/vigo-dsv41-flash/');
  assert.equal(options[3].key, 'np/vigo-dsv41-flash/high');
  assert.equal(new Set(options.map(o => o.key)).size, options.length);
});

test('modelSelectOptions: a model without reasoning efforts yields only its default row', () => {
  const c = parseModelCatalog({ groups: [{ id: 'p', name: 'P', models: [{ id: 'm', name: 'M' }] }] });
  assert.ok(c);
  const options = modelSelectOptions(c);
  assert.equal(options.length, 1);
  assert.equal(options[0].label, 'M · 默认');
  assert.equal(options[0].reasoningEffort, '');
});

test('activeModelOptionKey: pending > used > default; explicit effort and default rows both resolve', () => {
  const c = catalogOf();
  const used: ModelChoice = { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'low' };
  assert.equal(activeModelOptionKey(c, { lastUsed: used, next: null }), 'np/vigo-dsv41-flash/low');
  assert.equal(activeModelOptionKey(c, { lastUsed: used, next: { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'high' } }), 'np/vigo-dsv41-flash/high');
  assert.equal(activeModelOptionKey(c, emptyModelSelection()), 'np/vigo-dsv41-flash/low');
  assert.equal(activeModelOptionKey(c, { lastUsed: { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: '' }, next: null }), 'np/vigo-dsv41-flash/');
  assert.equal(activeModelOptionKey(emptyModelCatalog(), emptyModelSelection()), '');
  assert.equal(choiceOptionKey({ provider: '', model: '', reasoningEffort: '' }), '');
});

test('modelChoiceLabel: catalog names for model/effort, default row, unknown ids fall back', () => {
  const c = catalogOf();
  assert.equal(modelChoiceLabel({ provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'high' }, c), 'vigo-dsv41-flash · High');
  assert.equal(modelChoiceLabel({ provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: '' }, c), 'vigo-dsv41-flash · 默认');
  assert.equal(modelChoiceLabel({ provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'turbo' }, c), 'vigo-dsv41-flash · turbo');
  assert.equal(modelChoiceLabel({ provider: 'ghost', model: 'mystery', reasoningEffort: 'x' }, c), 'mystery · x');
  assert.equal(modelChoiceLabel(null, c), '选择模型');
});

test('buildSelectModelArgs: exact request shape; default row omits reasoningEffort; invalid ids yield null', () => {
  const c = catalogOf();
  assert.deepEqual(buildSelectModelArgs(' session-1 ', option(c, 'np/vigo-dsv41-flash/high')), {
    request: { sessionId: 'session-1', provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'high' },
  });
  assert.deepEqual(buildSelectModelArgs('session-1', option(c, 'np/vigo-dsv41-flash/')), {
    request: { sessionId: 'session-1', provider: 'np', model: 'vigo-dsv41-flash' },
  });
  assert.equal(buildSelectModelArgs(' ', option(c, 'np/vigo-dsv41-flash/high')), null);
  const bad = { ...option(c, 'np/vigo-dsv41-flash/high'), model: '' };
  assert.equal(buildSelectModelArgs('session-1', bad), null);
});

test('parseSelectModelValue: reads Host-confirmed selected; malformed replies yield null', () => {
  assert.deepEqual(parseSelectModelValue({ selected: { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'xhigh' } }), {
    provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'xhigh',
  });
  assert.deepEqual(parseSelectModelValue({ selected: { provider: 'np', model: 'm' } }), { provider: 'np', model: 'm', reasoningEffort: '' });
  assert.equal(parseSelectModelValue({ selected: { provider: 'np' } }), null);
  assert.equal(parseSelectModelValue({}), null);
  assert.equal(parseSelectModelValue(null), null);
});

test('findModelOption: matches exact key and misses return null', () => {
  const c = catalogOf();
  assert.equal(findModelOption(modelSelectOptions(c), 'np/vigo-dsv41-flash/max')?.reasoningName, 'Max');
  assert.equal(findModelOption(modelSelectOptions(c), 'np/vigo-dsv41-flash/nope'), null);
});
