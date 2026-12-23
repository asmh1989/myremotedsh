import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  readTimelineProjection,
  timelineBulletText,
  timelineElapsedMs,
  timelineEstimateRemainingMs,
  timelineFormatEstimate,
  timelineFormatMinutes,
  timelineLeafTasks,
  timelineMeasure,
  timelineProgressPercent,
  timelineReportCount,
  timelineReportLevelLabel,
  timelineStatusLabel,
  timelineVisibleReports,
} from '../../app/entry/src/main/ets/core/protocol/timeline.ts';
import type { TimelineTask, TimelineTree, TimelineView } from '../../app/entry/src/main/ets/core/protocol/timeline.ts';

function task(partial: Partial<TimelineTask> & { id: string; title: string }): TimelineTask {
  return {
    id: partial.id,
    parent: partial.parent ?? null,
    title: partial.title,
    description: partial.description ?? '',
    status: partial.status ?? 'pending',
    doneDone: partial.doneDone ?? 0,
    doneTotal: partial.doneTotal ?? 1,
    timeShare: partial.timeShare ?? 1,
    remainingMs: partial.remainingMs ?? null,
    mode: partial.mode ?? 'serial',
    note: partial.note ?? '',
    details: partial.details ?? '',
    priority: partial.priority ?? '',
    createdAt: partial.createdAt ?? 0,
    updatedAt: partial.updatedAt ?? 0,
    history: partial.history ?? [],
  };
}

function tree(createdAt: number, tasks: TimelineTask[]): TimelineTree {
  return { id: 'tree-a', title: 'T', description: '', tasks: tasks, createdAt: createdAt, lastTaskUpdate: createdAt };
}

test('timeline projection parses session/projections payload and fails closed', () => {
  const raw: Object = {
    kind: 'sequenced',
    asOfSeq: 42,
    values: {
      timeline: {
        trees: [{
          id: 'tree-a',
          title: '测试任务树',
          description: 'desc',
          createdAt: 1_000_000,
          tasks: [
            {
              id: 'group',
              parent: null,
              title: '准备',
              status: 'active',
              done: [1, 2],
              timeShare: 2,
              mode: 'serial',
              remaining: null,
              history: [{ at: 1_100_000, progress: 0.5, previousProgress: null, weight: 2, status: 'active', title: '准备', note: 'n' }],
            },
            { id: 'leaf-a', parent: 'group', title: 'A', status: 'done', done: [1, 1], timeShare: 1, updatedAt: 1_200_000 },
            { id: 'leaf-b', parent: 'group', title: 'B', status: 'pending', done: [0, 2], timeShare: 3, remaining: 60_000, updatedAt: 1_250_000 },
            { id: 'gone', parent: null, title: '已移出', status: 'retired', done: [0, 1] },
          ],
        }],
        annotations: [{ id: 'note-1' }, { id: 'note-2' }],
        activeTreeId: 'tree-a',
        reports: [
          { id: 'new', level: 0, start: 400, end: 500, source: 'model', summary: { progress: ['p1'], uncertainties: ['u'], userActions: ['a'] } },
          { id: 'quiet', level: 1, start: 600, end: 700, source: 'no-activity', summary: { progress: [] } },
          { id: 'old', level: 0, start: 100, end: 200, source: 'model', summary: { progress: ['old'] } },
        ],
        error: null,
      },
    },
  };
  const read = readTimelineProjection(raw);
  assert.equal(read.kind, 'ok');
  if (read.view === null) {
    throw new Error('expected timeline view');
  }
  const view: TimelineView = read.view;
  assert.equal(view.activeTreeId, 'tree-a');
  assert.equal(view.annotationCount, 2);
  assert.equal(view.trees.length, 1);
  assert.equal(view.trees[0].tasks.length, 4);
  assert.equal(view.trees[0].tasks[0].doneDone, 1);
  assert.equal(view.trees[0].tasks[0].doneTotal, 2);
  assert.equal(view.trees[0].tasks[0].remainingMs, null);
  assert.equal(view.trees[0].tasks[0].history.length, 1);
  assert.equal(view.trees[0].tasks[0].history[0].previousProgress, null);
  assert.equal(view.reports.length, 3);
  assert.deepEqual(view.reports[0].uncertainties, ['u']);
  assert.deepEqual(view.reports[0].userActions, ['a']);
  assert.deepEqual(view.reports[1].progress, []);
  assert.equal(view.error, '');

  assert.equal(readTimelineProjection({ kind: 'sequenced', values: {} }).kind, 'absent');
  assert.equal(readTimelineProjection({ kind: 'migration-required' }).kind, 'absent');
  assert.equal(readTimelineProjection(null).kind, 'absent');
  assert.equal(readTimelineProjection({ kind: 'sequenced', values: { timeline: { trees: 'bad' } } }).kind, 'invalid');
  assert.equal(readTimelineProjection({ kind: 'unexpected' }).kind, 'invalid');
  assert.equal(readTimelineProjection({}).kind, 'invalid');
  const empty = readTimelineProjection({ kind: 'sequenced', values: { timeline: { trees: [], reports: [], annotations: [], activeTreeId: null } } });
  assert.equal(empty.kind, 'ok');
  assert.equal(empty.view === null ? -1 : empty.view.trees.length, 0);
});

test('timeline leaves and weighted measure match the timeline task semantics', () => {
  const tasks: TimelineTask[] = [
    task({ id: 'group', title: '准备', status: 'active', doneDone: 1, doneTotal: 2, timeShare: 2 }),
    task({ id: 'leaf-a', parent: 'group', title: 'A', status: 'done', doneDone: 1, doneTotal: 1, timeShare: 1, remainingMs: 0 }),
    task({ id: 'leaf-b', parent: 'group', title: 'B', status: 'pending', doneDone: 0, doneTotal: 2, timeShare: 3, remainingMs: 60_000 }),
    task({ id: 'gone', title: '已移出', status: 'retired', doneDone: 0, doneTotal: 1 }),
  ];
  assert.deepEqual(timelineLeafTasks(tasks).map((item: TimelineTask) => item.id), ['leaf-a', 'leaf-b']);

  const measure = timelineMeasure(tasks);
  assert.equal(measure.progress, 0.25);
  assert.equal(measure.status, 'pending');
  assert.equal(measure.remainingMs, 60_000);

  // An active leaf derives active status; unknown remaining propagates upward.
  const active: TimelineTask[] = [
    task({ id: 'group', title: 'G', status: 'active', timeShare: 1 }),
    task({ id: 'a', parent: 'group', title: 'A', status: 'done', doneDone: 1, doneTotal: 1, timeShare: 1, remainingMs: 0 }),
    task({ id: 'b', parent: 'group', title: 'B', status: 'active', doneDone: 1, doneTotal: 4, timeShare: 1 }),
  ];
  const activeMeasure = timelineMeasure(active);
  assert.equal(activeMeasure.status, 'active');
  assert.equal(activeMeasure.progress, 0.625);
  assert.equal(activeMeasure.remainingMs, null);

  // Orphans (missing parent) still contribute as root tasks; retired branches do not.
  const orphan = task({ id: 'orphan', parent: 'missing', title: 'Orphan', status: 'done', doneDone: 1, doneTotal: 1 });
  assert.deepEqual(timelineLeafTasks([orphan]).map((item: TimelineTask) => item.id), ['orphan']);
  assert.equal(timelineMeasure([orphan]).progress, 1);
  assert.equal(timelineMeasure([tasks[3]]).progress, 0);
});

test('timeline elapsed time, estimate and labels follow the reference formulas', () => {
  const tasks: TimelineTask[] = [
    task({ id: 'a', title: 'A', updatedAt: 1_200_000 }),
    task({ id: 'b', title: 'B', updatedAt: 1_250_000 }),
  ];
  const plan = tree(1_000_000, tasks);
  assert.equal(timelineElapsedMs(plan, tasks, 1_600_000, false), 250_000);
  assert.equal(timelineElapsedMs(plan, tasks, 1_600_000, true), 600_000);
  assert.equal(timelineElapsedMs(plan, tasks, 900_000, false), 250_000);

  assert.equal(timelineEstimateRemainingMs(600_000, 0), null);
  assert.equal(timelineEstimateRemainingMs(600_000, 0.25), 1_800_000);
  assert.equal(timelineEstimateRemainingMs(600_000, 1), 0);
  assert.equal(timelineEstimateRemainingMs(0, 0.5), 0);

  assert.equal(timelineFormatMinutes(0), '<1m');
  assert.equal(timelineFormatMinutes(59_999), '<1m');
  assert.equal(timelineFormatMinutes(60_000), '1m');
  assert.equal(timelineFormatMinutes(2_460_000), '41m');
  assert.equal(timelineFormatMinutes(3_600_000), '1h');
  assert.equal(timelineFormatMinutes(4_500_000), '1h 15m');
  assert.equal(timelineFormatEstimate(1), '1m');
  assert.equal(timelineFormatEstimate(89_000), '1m');
  assert.equal(timelineFormatEstimate(90_000), '2m');
  assert.equal(timelineFormatEstimate(3_570_000), '1h');

  assert.equal(timelineProgressPercent(0), '0.00');
  assert.equal(timelineProgressPercent(0.25), '25.00');
  assert.equal(timelineProgressPercent(0.99999), '99.99');
  assert.equal(timelineProgressPercent(1), '100.00');
  assert.equal(timelineProgressPercent(2), '100.00');
  assert.equal(timelineStatusLabel('pending'), '待开始');
  assert.equal(timelineStatusLabel('active'), '进行中');
  assert.equal(timelineStatusLabel('done'), '已完成');
  assert.equal(timelineStatusLabel('blocked'), '已阻塞');
  assert.equal(timelineStatusLabel('paused'), '已暂停');
});

test('timeline reports count only real activity, newest first and capped', () => {
  const raw: Object = {
    kind: 'sequenced',
    values: {
      timeline: {
        trees: [],
        activeTreeId: null,
        reports: [
          { id: 'old', level: 0, start: 100, end: 200, source: 'model', summary: { progress: ['旧'] } },
          { id: 'quiet', level: 1, start: 400, end: 500, source: 'no-activity', summary: { progress: [] } },
          { id: 'new', level: 0, start: 300, end: 350, source: 'model', summary: { progress: ['新', '第二条'] } },
        ],
      },
    },
  };
  const read = readTimelineProjection(raw);
  if (read.view === null) {
    throw new Error('expected timeline view');
  }
  const reports = read.view.reports;
  assert.equal(timelineReportCount(reports), 2);
  assert.deepEqual(timelineVisibleReports(reports, 10).map((item) => item.id), ['new', 'old']);
  assert.deepEqual(timelineVisibleReports(reports, 1).map((item) => item.id), ['new']);
  assert.equal(timelineReportLevelLabel(0), '阶段报告');
  assert.equal(timelineReportLevelLabel(1), '汇总');
  assert.equal(timelineBulletText(['一', '二']), '• 一\n• 二');
  assert.equal(timelineBulletText([]), '');
});
