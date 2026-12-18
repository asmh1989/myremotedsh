// red-verifier P2-04b independent logic/static sanity check (read-only on repo inputs).
// Imports the pure draft helpers and asserts boundary/round-trip properties; then
// inspects final source for the design-contract and async/cleanup touchpoints.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {
  COMPOSER_DRAFT_BUDGET_BYTES,
  COMPOSER_DRAFT_MAX_ITEMS,
  COMPOSER_DRAFT_KEY_PREFIX,
  composerDraftStorageKey,
  parseComposerDrafts,
  serializeComposerDrafts,
  utf8ByteLength,
} from '../../../../app/entry/src/main/ets/core/composer/composer-drafts.ts';

const checks = [];
function check(name, fn) {
  try { fn(); checks.push({ name, ok: true }); }
  catch (e) { checks.push({ name, ok: false, error: String(e && e.message || e) }); }
}
const d = (sessionId, text) => ({ sessionId, text });
const raw = (...items) => serializeComposerDrafts(items);

check('utf8ByteLength: ASCII/CJK/emoji/surrogates', () => {
  assert.equal(utf8ByteLength(''), 0);
  assert.equal(utf8ByteLength('abc'), 3);
  assert.equal(utf8ByteLength('草稿'), 6);
  assert.equal(utf8ByteLength('a😀草'), 8);
  assert.equal(utf8ByteLength('\uD800'), 3);
  assert.equal(utf8ByteLength('\uDC00'), 3);
});

check('alias: login scope, sanitization, fallback, <80 B, max alias', () => {
  assert.equal(composerDraftStorageKey(''), COMPOSER_DRAFT_KEY_PREFIX + 'default');
  assert.equal(composerDraftStorageKey('login-ABC_123'), COMPOSER_DRAFT_KEY_PREFIX + 'login-ABC_123');
  assert.equal(composerDraftStorageKey('a/b c\n'), COMPOSER_DRAFT_KEY_PREFIX + 'abc');
  assert.notEqual(composerDraftStorageKey('login-a'), composerDraftStorageKey('login-b'));
  assert.ok(utf8ByteLength(composerDraftStorageKey('x'.repeat(1000))) < 80);
  assert.equal(composerDraftStorageKey('x'.repeat(1000)).length, 67);
});

check('round-trip: order oldest->newest, newlines/tabs/spaces preserved', () => {
  const input = [d('a', 'line1\nline2  '), d('b', 'tab\tend'), d('c', 'emoji 😀')];
  const r = raw(...input);
  assert.ok(utf8ByteLength(r) <= COMPOSER_DRAFT_BUDGET_BYTES);
  assert.deepEqual(parseComposerDrafts(r), input);
  assert.deepEqual(JSON.parse(r).items, input);
  assert.equal(JSON.parse(r).v, 1);
});

check('800 B inclusive boundary; 801-byte single draft stays memory-only', () => {
  const at800 = raw(d('s', 'x'.repeat(755)));
  assert.equal(utf8ByteLength(at800), 800);
  assert.equal(parseComposerDrafts(at800).length, 1);
  assert.equal(parseComposerDrafts(at800)[0].text.length, 755);
  const over = raw(d('s', 'x'.repeat(756)));
  assert.equal(parseComposerDrafts(over).length, 0);
  assert.ok(utf8ByteLength(over) <= COMPOSER_DRAFT_BUDGET_BYTES);
  assert.equal(utf8ByteLength(raw(d('s', 'x'.repeat(755)))), 800);
});

check('raw >800 B input is trimmed oldest-first; overlong raw >24000 chars fails closed', () => {
  const over = JSON.stringify({ v: 1, items: [d('old', 'x'.repeat(500)), d('new', 'y'.repeat(500))] });
  assert.deepEqual(parseComposerDrafts(over), [d('new', 'y'.repeat(500))]);
  assert.deepEqual(parseComposerDrafts('x'.repeat(24001)), []);
});

check('newest wins for duplicates; blank/empty/oversized skipped', () => {
  const got = parseComposerDrafts(raw(
    d('a', 'old'), d('b', '   \n'), d('c', ''), d('huge', 'x'.repeat(801)),
    d('a', 'new'), d('z', 'kept'),
  ));
  assert.deepEqual(got, [d('a', 'new'), d('z', 'kept')]);
});

check('20-item cap keeps newest 20, oldest->newest', () => {
  const all = Array.from({ length: 26 }, (_, i) => d('s' + i, 'v' + i));
  const got = parseComposerDrafts(raw(...all));
  assert.equal(got.length, COMPOSER_DRAFT_MAX_ITEMS);
  assert.deepEqual(got, all.slice(6));
});

check('malformed/old-version/wrong-shape payloads fail closed; duplicate raw keeps later', () => {
  for (const r of ['', 'nope', 'null', '[]', '{}', '{"v":2,"items":[]}', '{"v":1,"items":"x"}']) {
    assert.deepEqual(parseComposerDrafts(r), []);
  }
  const rawDup = JSON.stringify({ v: 1, items: [d('s', 'old'), d('s', 'new'), d('t', 'x')] });
  assert.deepEqual(parseComposerDrafts(rawDup), [d('s', 'new'), d('t', 'x')]);
});

check('escaped/quoted draft bytes are counted on the serialized JSON', () => {
  const text = '"\\\n\t' + 'x'.repeat(700);
  const r = raw(d('s', text));
  assert.ok(utf8ByteLength(r) <= COMPOSER_DRAFT_BUDGET_BYTES);
  assert.equal(utf8ByteLength(r), Buffer.byteLength(r, 'utf8'));
  assert.deepEqual(parseComposerDrafts(r), [d('s', text)]);
});

const read = (p) => fs.readFileSync(p, 'utf8');
const code = read('app/entry/src/main/ets/core/composer/composer-drafts.ts');
const store = read('app/entry/src/main/ets/services/ComposerDraftStore.ets');
const prefs = read('app/entry/src/main/ets/services/AppPreferences.ets');
const index = read('app/entry/src/main/ets/pages/Index.ets');
const page = read('app/entry/src/main/ets/workspace/NativeWorkspacePage.ets');

check('design: default OFF is false at both state sources; only boolean opt-in in Preferences', () => {
  assert.ok(/readonly saveDraftsLocal: boolean;/.test(prefs));
  assert.ok(/saveDraftsLocal: false,/.test(prefs));
  assert.ok(/saveDraftsLocal: typeof parsed\.saveDraftsLocal === 'boolean' \? parsed\.saveDraftsLocal : false,/.test(prefs));
  assert.ok(/@State saveDraftsLocal: boolean = false;/.test(index));
  assert.ok(/@Prop draftsSaveLocal: boolean = false;/.test(page));
  assert.ok(!/saveDraftsLocal[^\n]*text|text[^\n]*saveDraftsLocal/i.test(prefs));
});

check('design: final draft store uses Asset Store secret, never Preferences; exact tags/limits', () => {
  assert.ok(!/from\s+['"]@kit\.ArkData['"]|@ohos\.data\.preferences|preferences\.getPreferences|preferences\.Preferences/.test(store));
  assert.ok(/asset\.Tag\.SECRET/.test(store) && /asset\.Tag\.ALIAS/.test(store));
  assert.ok(/asset\.Tag\.ACCESSIBILITY/.test(store) && /asset\.Accessibility\.DEVICE_FIRST_UNLOCKED/.test(store));
  assert.ok(/asset\.Tag\.CONFLICT_RESOLUTION/.test(store) && /asset\.ConflictResolution\.OVERWRITE/.test(store));
  assert.ok(/asset\.add\(/.test(store) && /asset\.query\(/.test(store) && /asset\.remove\(/.test(store));
  assert.ok(/asset\.ReturnType\.ALL/.test(store) && /COMPOSER_DRAFT_BUDGET_BYTES/.test(store));
  assert.ok(/ALIAS_MAX_BYTES: number = 256/.test(store));
  assert.ok(!/dsh_remote_composer_drafts/.test(store + code + prefs + index + page));
});

check('design: page wiring has opt-in load, token, 250ms debounce, flush points, clear/toggle', () => {
  assert.ok(/this\.draftSaveEnabled = this\.draftsSaveLocal;/.test(page));
  assert.ok(/if \(this\.draftSaveEnabled\) \{\s*this\.loadPersistedComposerDrafts\(\);/.test(page));
  assert.ok(/private draftLoadToken: number = 0;/.test(page));
  assert.ok(/draftSaveTimer = setTimeout\([\s\S]{0,120}\}, 250\);/.test(page));
  assert.ok(/private clearSavedDrafts\(\): void/.test(page));
  assert.ok(/private onToggleDraftSave\(isOn: boolean\): void/.test(page));
  assert.ok(/this\.draftStore\.clear\(this\.loginTag\)/.test(page));
  assert.ok(/this\.flushPersistedDrafts\(\);/.test(page.slice(page.indexOf('private backToList'))));
  assert.ok(/aboutToDisappear\(\): void \{\s*this\.flushPersistedDrafts\(\);/.test(page));
  assert.ok(/onSetDraftsSaveLocal: \(value: boolean\) => \{\s*this\.saveDraftsLocal = value;\s*this\.persist\(\);/.test(index));
  assert.ok(/draftsSaveLocal: this\.saveDraftsLocal,/.test(index));
});

check('finding: clear() then later backToList/aboutToDisappear flush writes empty envelope', () => {
  // Static trace only: clear() removes asset and empties map, but subsequent
  // backToList() always calls flushPersistedDrafts() while saving is still ON.
  const back = page.slice(page.indexOf('private backToList'), page.indexOf('private resetHistoryCounts'));
  assert.ok(/this\.flushPersistedDrafts\(\);/.test(back));
  assert.ok(/this\.composerDrafts = \[\];/.test(page.slice(page.indexOf('private clearSavedDrafts'), page.indexOf('private draftFooterText'))));
  assert.equal(JSON.stringify({ v: 1, items: [] }).length, 18);
});

check('finding: clear/load error paths are not surfaced (optimistic clear note; load->[] then save)', () => {
  const clearBody = store.slice(store.indexOf('async clear('));
  assert.ok(/catch \(error\)/.test(clearBody) && /return;/.test(clearBody));
  assert.ok(!/Promise<boolean>/.test(clearBody));
  const afterClear = page.slice(page.indexOf('private clearSavedDrafts'), page.indexOf('private draftFooterText'));
  assert.ok(/this\.draftSaveNote = '已清除本机保存的草稿';/.test(afterClear));
  const loadCatch = store.slice(store.indexOf('async load('), store.indexOf('async clear('));
  assert.ok(/return \[\];/.test(loadCatch));
  assert.ok(/this\.schedulePersistedDrafts\(\);/.test(page.slice(page.indexOf('.then((loaded: SessionDraft[])'), page.indexOf('private clearDraftSaveTimer'))));
});

check('finding: footer/Toggle only rendered when draft exists / turn running / saving already ON', () => {
  assert.ok(/if \(this\.composerDraft\.length > 0 \|\| this\.composerTurnRunning \|\| this\.draftSaveEnabled\) \{/.test(page));
  // OFF + empty => no footer, hence no way to turn saving on before typing.
  assert.ok(/@State draftSaveEnabled: boolean = false;/.test(page));
});

check('stale doc-only wording: final code comments still mention Preferences for draft storage/key', () => {
  assert.ok(/app-local preferences store keeps per login isolation tag/.test(code));
  assert.ok(/Preferences key scoped by the local login isolation tag/.test(code));
  assert.ok(/Preferences 80-byte key limit/.test(code));
  assert.ok(/saved to app-local preferences \(login-scoped, bounded\)/.test(page));
});

const failed = checks.filter((c) => !c.ok);
const lines = [];
lines.push('== red-verifier P2-04b independent logic/static sanity check ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('node: ' + process.version + '; helper import: app/entry/src/main/ets/core/composer/composer-drafts.ts');
lines.push('checks: ' + checks.length + ' total, ' + (checks.length - failed.length) + ' pass, ' + failed.length + ' fail');
for (const c of checks) lines.push((c.ok ? 'PASS ' : 'FAIL ') + c.name + (c.ok ? '' : ' :: ' + c.error));
lines.push('notes: PASS = assertion holds (design checks assert the inspected code behaves/marks as stated; findings named "finding:" are true-by-design observations for review, not failures).');
lines.push('observed findings: (1) clear removes asset, but next backToList/aboutToDisappear while saving ON flushes an empty 18-byte envelope; no draft text returns. (2) clear() swallows Asset errors and UI still says cleared; load() error -> [] then schedule save can overwrite. (3) OFF+empty hides footer/Toggle. (4) stale Preferences comments in helper/page.');
fs.writeFileSync('artifacts/native/P2-04b/red-audit/logic-check.txt', lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exitCode = failed.length ? 1 : 0;
