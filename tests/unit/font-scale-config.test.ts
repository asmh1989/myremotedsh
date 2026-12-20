import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url);

function readJson(relative: string): Record<string, unknown> {
  return JSON.parse(readFileSync(new URL(relative, ROOT), 'utf8')) as Record<string, unknown>;
}

test('P1-05: app.json5 references the AppScope configuration profile', () => {
  const app = readJson('app/AppScope/app.json5') as {
    app: Record<string, unknown>;
  };
  assert.equal(app.app.configuration, '$profile:configuration');
});

test('P1-05: configuration.json follows system font scale with a schema-valid max', () => {
  const doc = readJson('app/AppScope/resources/base/profile/configuration.json') as {
    configuration: Record<string, unknown>;
  };
  assert.equal(doc.configuration.fontSizeScale, 'followSystem');

  // API 26 modulecheck/configuration.json permits exactly these values.
  const allowed = ['1', '1.15', '1.3', '1.45', '1.75', '2', '3.2'];
  const max = doc.configuration.fontSizeMaxScale;
  assert.equal(typeof max, 'string');
  assert.ok(allowed.includes(max as string), 'fontSizeMaxScale must be one of the schema enum values');
  assert.ok(parseFloat(max as string) >= 1.5, 'fontSizeMaxScale must at least cover the 1.5 system step');
});
