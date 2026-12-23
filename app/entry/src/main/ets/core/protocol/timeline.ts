/**
 * Read-only DSH timeline session projection (`session/projections` ->
 * `values.timeline`): task trees, task edit history and interval reports.
 *
 * The normalised model mirrors the Host payload so the right-sidebar "任务"
 * panel can show the current conversation's plan and 时间脉络 without any
 * write or task-management controls. Unknown optional fields are ignored;
 * malformed top-level values fail closed so the UI never invents a plan.
 */

export interface TimelineTaskRevision {
  readonly at: number;
  readonly progress: number;
  readonly previousProgress: number | null;
  readonly weight: number;
  readonly status: string;
  readonly title: string;
  readonly note: string;
}

export interface TimelineTask {
  readonly id: string;
  readonly parent: string | null;
  readonly title: string;
  readonly description: string;
  readonly status: string;
  readonly doneDone: number;
  readonly doneTotal: number;
  readonly timeShare: number;
  readonly remainingMs: number | null;
  readonly mode: string;
  readonly note: string;
  readonly details: string;
  readonly priority: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly history: TimelineTaskRevision[];
}

export interface TimelineTree {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly tasks: TimelineTask[];
  readonly createdAt: number;
  readonly lastTaskUpdate: number;
}

export interface TimelineReport {
  readonly id: string;
  readonly level: number;
  readonly start: number;
  readonly end: number;
  readonly createdAt: number;
  readonly source: string;
  readonly progress: string[];
  readonly uncertainties: string[];
  readonly userActions: string[];
}

export interface TimelineView {
  readonly trees: TimelineTree[];
  readonly activeTreeId: string;
  readonly reports: TimelineReport[];
  readonly annotationCount: number;
  readonly error: string;
}

export interface TimelineProjectionRead {
  /** ok | absent | invalid */
  readonly kind: string;
  readonly view: TimelineView | null;
}

export interface TimelineMeasure {
  readonly progress: number;
  readonly status: string;
  readonly remainingMs: number | null;
}

interface RawTimelineSummaryDto {
  progress?: string[];
  uncertainties?: string[];
  userActions?: string[];
}

interface RawTimelineReportDto {
  id?: string;
  level?: number;
  start?: number;
  end?: number;
  createdAt?: number;
  source?: string;
  summary?: RawTimelineSummaryDto | null;
}

interface RawTimelineRevisionDto {
  at?: number;
  progress?: number;
  previousProgress?: number | null;
  weight?: number;
  status?: string;
  title?: string;
  note?: string;
}

interface RawTimelineTaskDto {
  id?: string;
  parent?: string | null;
  title?: string;
  description?: string;
  status?: string;
  done?: number[];
  timeShare?: number;
  remaining?: number | null;
  mode?: string;
  note?: string;
  details?: string;
  priority?: string | null;
  createdAt?: number;
  updatedAt?: number;
  history?: RawTimelineRevisionDto[];
}

interface RawTimelineTreeDto {
  id?: string;
  title?: string;
  description?: string;
  tasks?: RawTimelineTaskDto[];
  createdAt?: number;
  lastTaskUpdate?: number;
}

interface RawTimelineViewDto {
  trees?: RawTimelineTreeDto[];
  annotations?: Object[];
  activeTreeId?: string | null;
  reports?: RawTimelineReportDto[];
  error?: string | null;
}

interface RawTimelineValues {
  timeline?: RawTimelineViewDto | null;
}

interface RawTimelineCarrier {
  kind?: string;
  values?: RawTimelineValues | null;
  trees?: RawTimelineTreeDto[];
}

function isObject(value: Object | null | undefined): boolean {
  return value !== null && value !== undefined && typeof value === 'object' && !Array.isArray(value);
}

function stringValue(value: string | undefined | null, fallback: string = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function finiteNumber(value: number | undefined | null, fallback: number = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function parseTimelineRevision(raw: RawTimelineRevisionDto): TimelineTaskRevision | null {
  if (raw === null || typeof raw !== 'object') {
    return null;
  }
  return {
    at: finiteNumber(raw.at),
    progress: finiteNumber(raw.progress),
    previousProgress: typeof raw.previousProgress === 'number' && Number.isFinite(raw.previousProgress)
      ? raw.previousProgress : null,
    weight: finiteNumber(raw.weight, 1),
    status: stringValue(raw.status, 'pending'),
    title: stringValue(raw.title),
    note: stringValue(raw.note),
  };
}

function parseTimelineTask(raw: RawTimelineTaskDto): TimelineTask | null {
  if (raw === null || typeof raw !== 'object') {
    return null;
  }
  const id: string = stringValue(raw.id);
  const title: string = stringValue(raw.title);
  if (id.length === 0 || title.length === 0) {
    return null;
  }
  let doneDone: number = 0;
  let doneTotal: number = 1;
  if (Array.isArray(raw.done) && raw.done.length >= 2) {
    doneDone = Math.max(0, finiteNumber(raw.done[0]));
    doneTotal = Math.max(1, finiteNumber(raw.done[1], 1));
  }
  const history: TimelineTaskRevision[] = [];
  if (Array.isArray(raw.history)) {
    for (let index = 0; index < raw.history.length; index++) {
      const parsed: TimelineTaskRevision | null = parseTimelineRevision(raw.history[index]);
      if (parsed !== null) {
        history.push(parsed);
      }
    }
  }
  return {
    id: id,
    parent: typeof raw.parent === 'string' && raw.parent.length > 0 ? raw.parent : null,
    title: title,
    description: stringValue(raw.description),
    status: stringValue(raw.status, 'pending'),
    doneDone: doneDone,
    doneTotal: doneTotal,
    timeShare: Math.max(0.0001, finiteNumber(raw.timeShare, 1)),
    remainingMs: typeof raw.remaining === 'number' && Number.isFinite(raw.remaining) ? raw.remaining : null,
    mode: stringValue(raw.mode, 'serial'),
    note: stringValue(raw.note),
    details: stringValue(raw.details),
    priority: typeof raw.priority === 'string' ? raw.priority : '',
    createdAt: finiteNumber(raw.createdAt),
    updatedAt: finiteNumber(raw.updatedAt),
    history: history,
  };
}

function parseTimelineTree(raw: RawTimelineTreeDto): TimelineTree | null {
  if (raw === null || typeof raw !== 'object') {
    return null;
  }
  const id: string = stringValue(raw.id);
  const title: string = stringValue(raw.title);
  if (id.length === 0 || title.length === 0 || !Array.isArray(raw.tasks)) {
    return null;
  }
  const tasks: TimelineTask[] = [];
  for (let index = 0; index < raw.tasks.length; index++) {
    const parsed: TimelineTask | null = parseTimelineTask(raw.tasks[index]);
    if (parsed !== null) {
      tasks.push(parsed);
    }
  }
  return {
    id: id,
    title: title,
    description: stringValue(raw.description),
    tasks: tasks,
    createdAt: finiteNumber(raw.createdAt),
    lastTaskUpdate: finiteNumber(raw.lastTaskUpdate, finiteNumber(raw.createdAt)),
  };
}

function stringArray(raw: string[] | undefined): string[] {
  const out: string[] = [];
  if (!Array.isArray(raw)) {
    return out;
  }
  for (let index = 0; index < raw.length; index++) {
    if (typeof raw[index] === 'string' && raw[index].length > 0) {
      out.push(raw[index]);
    }
  }
  return out;
}

function parseTimelineReport(raw: RawTimelineReportDto): TimelineReport | null {
  if (raw === null || typeof raw !== 'object') {
    return null;
  }
  const id: string = stringValue(raw.id);
  const start: number = finiteNumber(raw.start);
  const end: number = finiteNumber(raw.end);
  if (id.length === 0 || end <= 0) {
    return null;
  }
  const summary: RawTimelineSummaryDto | null = raw.summary === undefined ? null : raw.summary;
  return {
    id: id,
    level: finiteNumber(raw.level),
    start: start,
    end: end,
    createdAt: finiteNumber(raw.createdAt, end),
    source: stringValue(raw.source, 'model'),
    progress: summary === null ? [] : stringArray(summary.progress),
    uncertainties: summary === null ? [] : stringArray(summary.uncertainties),
    userActions: summary === null ? [] : stringArray(summary.userActions),
  };
}

function parseTimelineView(raw: RawTimelineViewDto): TimelineView | null {
  if (raw === null || typeof raw !== 'object' || !Array.isArray(raw.trees)) {
    return null;
  }
  const trees: TimelineTree[] = [];
  for (let index = 0; index < raw.trees.length; index++) {
    const parsed: TimelineTree | null = parseTimelineTree(raw.trees[index]);
    if (parsed === null) {
      return null;
    }
    trees.push(parsed);
  }
  const reports: TimelineReport[] = [];
  if (Array.isArray(raw.reports)) {
    for (let index = 0; index < raw.reports.length; index++) {
      const parsed: TimelineReport | null = parseTimelineReport(raw.reports[index]);
      if (parsed !== null) {
        reports.push(parsed);
      }
    }
  }
  return {
    trees: trees,
    activeTreeId: typeof raw.activeTreeId === 'string' ? raw.activeTreeId : '',
    reports: reports,
    annotationCount: Array.isArray(raw.annotations) ? raw.annotations.length : 0,
    error: typeof raw.error === 'string' ? raw.error : '',
  };
}

/**
 * Read `values.timeline` from one whole `session/projections` result. A missing
 * projection is "absent" (this Host/session has no task timeline); malformed
 * values are "invalid" and never clear a still-authoritative older view.
 */
export function readTimelineProjection(raw: Object | null | undefined): TimelineProjectionRead {
  if (raw === null || raw === undefined || !isObject(raw)) {
    return { kind: 'absent', view: null };
  }
  const carrier: RawTimelineCarrier = raw as RawTimelineCarrier;
  let dto: RawTimelineViewDto | null = null;
  if (typeof carrier.kind === 'string') {
    if (carrier.kind === 'migration-required') {
      return { kind: 'absent', view: null };
    }
    if (carrier.kind !== 'sequenced') {
      return { kind: 'invalid', view: null };
    }
    if (carrier.values === undefined || carrier.values === null || !isObject(carrier.values)) {
      return { kind: 'invalid', view: null };
    }
    const values: RawTimelineValues = carrier.values as RawTimelineValues;
    if (values.timeline === undefined || values.timeline === null) {
      return { kind: 'absent', view: null };
    }
    dto = values.timeline;
  } else if (carrier.trees !== undefined) {
    // Defensive: accept a raw TimelineView for older/alternate transports.
    dto = raw as RawTimelineViewDto;
  } else {
    return { kind: 'invalid', view: null };
  }
  const view: TimelineView | null = parseTimelineView(dto);
  if (view === null) {
    return { kind: 'invalid', view: null };
  }
  return { kind: 'ok', view: view };
}

/** Non-retired leaf tasks in plan order (the "子任务" shown by the panel). */
export function timelineLeafTasks(tasks: readonly TimelineTask[]): TimelineTask[] {
  const parents: Set<string> = new Set<string>();
  for (let index = 0; index < tasks.length; index++) {
    if (tasks[index].status !== 'retired' && tasks[index].parent !== null) {
      parents.add(tasks[index].parent as string);
    }
  }
  const leaves: TimelineTask[] = [];
  for (let index = 0; index < tasks.length; index++) {
    const task: TimelineTask = tasks[index];
    if (task.status !== 'retired' && !parents.has(task.id)) {
      leaves.push(task);
    }
  }
  return leaves;
}

function visitTimelineMeasure(
  children: Map<string, TimelineTask[]>,
  parentKey: string,
  mode: string,
  depth: number,
): TimelineMeasure | null {
  if (depth > 32) {
    return null;
  }
  const rows: TimelineTask[] | undefined = children.get(parentKey);
  if (rows === undefined || rows.length === 0) {
    return null;
  }
  let largest: number = 0;
  for (let index = 0; index < rows.length; index++) {
    if (rows[index].timeShare > largest) {
      largest = rows[index].timeShare;
    }
  }
  if (largest <= 0) {
    largest = 1;
  }
  let total: number = 0;
  let weighted: number = 0;
  let allDone: boolean = true;
  let anyActive: boolean = false;
  let anyBlocked: boolean = false;
  let anyPaused: boolean = false;
  let anyUnknownRemaining: boolean = false;
  let serialRemaining: number = 0;
  let parallelRemaining: number = 0;
  for (let index = 0; index < rows.length; index++) {
    const task: TimelineTask = rows[index];
    const nested: TimelineMeasure | null = visitTimelineMeasure(children, task.id, task.mode, depth + 1);
    let progress: number = 0;
    let status: string = task.status;
    let remaining: number | null = null;
    if (nested !== null) {
      progress = nested.progress;
      status = nested.status;
      remaining = nested.remainingMs;
    } else {
      progress = task.status === 'done' ? 1 : Math.max(0, Math.min(1, task.doneDone / task.doneTotal));
      remaining = task.status === 'done' ? 0 : task.remainingMs;
    }
    const relative: number = task.timeShare / largest;
    total += relative;
    weighted += relative * progress;
    if (status !== 'done') {
      allDone = false;
    }
    if (status === 'active') {
      anyActive = true;
    }
    if (status === 'blocked') {
      anyBlocked = true;
    }
    if (status === 'paused') {
      anyPaused = true;
    }
    if (remaining === null) {
      anyUnknownRemaining = true;
    } else {
      serialRemaining += remaining;
      if (remaining > parallelRemaining) {
        parallelRemaining = remaining;
      }
    }
  }
  const status: string = allDone ? 'done' : anyActive ? 'active' : anyBlocked ? 'blocked' : anyPaused ? 'paused' : 'pending';
  const progress: number = status === 'done'
    ? 1
    : Math.min(0.9999, total <= 0 ? 0 : weighted / total);
  return {
    progress: progress,
    status: status,
    remainingMs: anyUnknownRemaining ? null : (mode === 'parallel' ? parallelRemaining : serialRemaining),
  };
}

/** Weighted overall progress/status for the virtual root (matches DSH timeline). */
export function timelineMeasure(tasks: readonly TimelineTask[]): TimelineMeasure {
  const children: Map<string, TimelineTask[]> = new Map<string, TimelineTask[]>();
  const ids: Set<string> = new Set<string>();
  for (let index = 0; index < tasks.length; index++) {
    if (tasks[index].status !== 'retired') {
      ids.add(tasks[index].id);
    }
  }
  for (let index = 0; index < tasks.length; index++) {
    const task: TimelineTask = tasks[index];
    if (task.status === 'retired') {
      continue;
    }
    // A task whose parent is missing or retired behaves as a root task.
    const key: string = task.parent !== null && ids.has(task.parent) ? task.parent : '';
    const rows: TimelineTask[] | undefined = children.get(key);
    if (rows === undefined) {
      children.set(key, [task]);
    } else {
      rows.push(task);
    }
  }
  const root: TimelineMeasure | null = visitTimelineMeasure(children, '', 'serial', 0);
  if (root === null) {
    return { progress: 0, status: 'pending', remainingMs: null };
  }
  return root;
}

/** Elapsed time since the tree was created; frozen at last task edit when idle. */
export function timelineElapsedMs(
  tree: TimelineTree, tasks: readonly TimelineTask[], now: number, working: boolean,
): number {
  let observedAt: number = now;
  if (!working) {
    observedAt = tree.createdAt;
    for (let index = 0; index < tasks.length; index++) {
      if (tasks[index].updatedAt > observedAt) {
        observedAt = tasks[index].updatedAt;
      }
    }
  }
  return Math.max(0, observedAt - tree.createdAt);
}

/** Formula estimate used by the timeline panel (null when progress is 0). */
export function timelineEstimateRemainingMs(elapsedMs: number, progress: number): number | null {
  if (progress <= 0) {
    return null;
  }
  if (progress >= 1) {
    return 0;
  }
  return Math.max(0, elapsedMs * (1 - progress) / progress);
}

export function timelineFormatMinutes(ms: number): string {
  const minutes: number = Math.max(0, Math.floor(ms / 60000));
  if (minutes < 1) {
    return '<1m';
  }
  if (minutes < 60) {
    return String(minutes) + 'm';
  }
  const hours: number = Math.floor(minutes / 60);
  const rest: number = minutes % 60;
  return rest === 0 ? String(hours) + 'h' : String(hours) + 'h ' + String(rest) + 'm';
}

/** Estimate label: at least 1m, rounded to the nearest minute while active. */
export function timelineFormatEstimate(ms: number): string {
  const minutes: number = Math.max(1, Math.round(ms / 60000));
  return minutes < 60 ? String(minutes) + 'm' : timelineFormatMinutes(minutes * 60000);
}

export function timelineProgressPercent(progress: number): string {
  const clamped: number = Math.max(0, Math.min(1, progress));
  const percent: number = clamped >= 1 ? 100 : Math.min(clamped * 100, 99.99);
  return percent.toFixed(2);
}

export function timelineStatusLabel(status: string): string {
  if (status === 'active') {
    return '进行中';
  }
  if (status === 'done') {
    return '已完成';
  }
  if (status === 'blocked') {
    return '已阻塞';
  }
  if (status === 'paused') {
    return '已暂停';
  }
  if (status === 'retired') {
    return '已移出';
  }
  return '待开始';
}

/** Number of real (non-no-activity) progress reports for the 时间脉络 count. */
export function timelineReportCount(reports: readonly TimelineReport[]): number {
  let count: number = 0;
  for (let index = 0; index < reports.length; index++) {
    if (reports[index].source !== 'no-activity') {
      count += 1;
    }
  }
  return count;
}

/** Newest-first real reports (no-activity intervals are hidden). */
export function timelineVisibleReports(reports: readonly TimelineReport[], cap: number): TimelineReport[] {
  const visible: TimelineReport[] = [];
  for (let index = 0; index < reports.length; index++) {
    if (reports[index].source !== 'no-activity') {
      visible.push(reports[index]);
    }
  }
  visible.sort((left: TimelineReport, right: TimelineReport) => right.end - left.end);
  return cap > 0 && visible.length > cap ? visible.slice(0, cap) : visible;
}

export function timelineReportLevelLabel(level: number): string {
  if (level <= 0) {
    return '阶段报告';
  }
  if (level === 1) {
    return '汇总';
  }
  return 'L' + String(level) + ' 汇总';
}

function pad2(value: number): string {
  return value < 10 ? '0' + String(value) : String(value);
}

/** Compact local-time range label for one report card. */
export function timelineReportRangeLabel(start: number, end: number): string {
  if (start <= 0 || end <= 0) {
    return '时间未知';
  }
  const startDate: Date = new Date(start);
  const endDate: Date = new Date(end);
  const startText: string = pad2(startDate.getMonth() + 1) + '-' + pad2(startDate.getDate())
    + ' ' + pad2(startDate.getHours()) + ':' + pad2(startDate.getMinutes());
  const endClock: string = pad2(endDate.getHours()) + ':' + pad2(endDate.getMinutes());
  const sameDay: boolean = startDate.getFullYear() === endDate.getFullYear()
    && startDate.getMonth() === endDate.getMonth() && startDate.getDate() === endDate.getDate();
  return sameDay ? startText + ' – ' + endClock
    : startText + ' – ' + pad2(endDate.getMonth() + 1) + '-' + pad2(endDate.getDate()) + ' ' + endClock;
}

export function timelineBulletText(lines: readonly string[]): string {
  let text: string = '';
  for (let index = 0; index < lines.length; index++) {
    text += (index === 0 ? '' : '\n') + '• ' + lines[index];
  }
  return text;
}
