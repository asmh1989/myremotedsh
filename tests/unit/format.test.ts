import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relativeTimeLabel } from '../../app/entry/src/main/ets/core/format.ts';

test('formats recent connection timestamps in concise Chinese', () => {
  const now = 1_800_000_000_000;
  assert.equal(relativeTimeLabel(now - 15_000, now), '刚刚');
  assert.equal(relativeTimeLabel(now - 5 * 60_000, now), '5 分钟前');
  assert.equal(relativeTimeLabel(now - 3 * 3_600_000, now), '3 小时前');
  assert.equal(relativeTimeLabel(now - 30 * 3_600_000, now), '昨天');
  assert.equal(relativeTimeLabel(now - 3 * 86_400_000, now), '3 天前');
  assert.equal(relativeTimeLabel(0, now), '');
  assert.equal(relativeTimeLabel(Number.NaN, now), '');
});
