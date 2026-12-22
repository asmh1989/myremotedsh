/**
 * Read-only view model for DSH's `schedule/catalog` RPC (自动化任务).
 *
 * The Host owns all task state. This module only validates the catalog value
 * and renders compact labels; it never creates, edits, pauses, runs or deletes
 * a task. Unknown extra fields are ignored, and malformed rows are skipped
 * rather than invented.
 */

export interface ScheduleTaskView {
  readonly id: string;
  readonly title: string;
  readonly prompt: string;
  readonly kind: string;
  readonly status: string;
  readonly statusLabel: string;
  readonly timingLabel: string;
  readonly nextAtLabel: string;
  readonly targetLabel: string;
  readonly targetSessionId: string;
  readonly involvedSessionIds: string[];
  readonly createdAtLabel: string;
  readonly lastDeliveryLabel: string;
  readonly executionActive: boolean;
}

/** `schedule/catalog` takes no business arguments; typed for ArkTS literals. */
export interface ScheduleCatalogArgs {
  readonly _request?: string;
}

interface ScheduleTargetDto {
  kind?: string;
  sessionId?: string;
  create?: {
    cwd?: string;
    agentPreset?: string;
  };
}

interface ScheduleLastDeliveryDto {
  scheduledAt?: string;
  deliveredAt?: string;
  targetSessionId?: string;
}

interface ScheduleEntryDto {
  id?: string;
  kind?: string;
  title?: string;
  prompt?: string;
  status?: string;
  scheduledAt?: string;
  afterSeconds?: number;
  everySeconds?: number;
  time?: string;
  timeZone?: string;
  weekdays?: number[];
  cron?: string;
  rrule?: string;
  target?: ScheduleTargetDto;
  involvedSessionIds?: string[];
  createdAt?: string;
  updatedAt?: string;
  executionActive?: boolean;
  lastDelivery?: ScheduleLastDeliveryDto;
}

function pad2(value: number): string {
  return value < 10 ? '0' + value : String(value);
}

/** Convert a Host RFC3339 instant to compact local clock text. */
export function scheduleClockText(iso: string): string {
  if (iso.length === 0) {
    return '';
  }
  const ms: number = Date.parse(iso);
  if (!Number.isFinite(ms)) {
    return '';
  }
  const date: Date = new Date(ms);
  return pad2(date.getMonth() + 1) + '-' + pad2(date.getDate()) + ' '
    + pad2(date.getHours()) + ':' + pad2(date.getMinutes());
}

function durationText(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return '';
  }
  if (seconds % 86400 === 0) {
    return String(seconds / 86400) + ' 天';
  }
  if (seconds % 3600 === 0) {
    return String(seconds / 3600) + ' 小时';
  }
  if (seconds % 60 === 0) {
    return String(seconds / 60) + ' 分钟';
  }
  return String(seconds) + ' 秒';
}

function clockOf(value: string): string {
  const match: RegExpExecArray | null = /^(\d{2}):(\d{2})/.exec(value);
  return match === null ? value : match[1] + ':' + match[2];
}

function weekdayText(days: number[]): string {
  const names: string[] = ['', '一', '二', '三', '四', '五', '六', '日'];
  const out: string[] = [];
  for (let index = 0; index < days.length; index++) {
    const day: number = days[index];
    if (day >= 1 && day <= 7) {
      out.push('周' + names[day]);
    }
  }
  return out.join('、');
}

function timingLabelOf(dto: ScheduleEntryDto): string {
  const kind: string = typeof dto.kind === 'string' ? dto.kind : '';
  if (kind === 'after') {
    const wait: string = durationText(typeof dto.afterSeconds === 'number' ? dto.afterSeconds : 0);
    return wait.length > 0 ? wait + '后' : '仅一次';
  }
  if (kind === 'at') {
    return '仅一次';
  }
  if (kind === 'every') {
    const every: string = durationText(typeof dto.everySeconds === 'number' ? dto.everySeconds : 0);
    return every.length > 0 ? '每 ' + every : '固定间隔';
  }
  if (kind === 'daily') {
    const time: string = typeof dto.time === 'string' ? clockOf(dto.time) : '';
    return time.length > 0 ? '每天 ' + time : '每天';
  }
  if (kind === 'weekly') {
    const time: string = typeof dto.time === 'string' ? clockOf(dto.time) : '';
    const days: string = weekdayText(Array.isArray(dto.weekdays) ? dto.weekdays : []);
    return (days.length > 0 ? '每' + days : '每周') + (time.length > 0 ? ' ' + time : '');
  }
  if (kind === 'cron') {
    return 'Cron ' + (typeof dto.cron === 'string' ? dto.cron : '');
  }
  if (kind === 'rrule') {
    return '自定义重复';
  }
  return kind.length > 0 ? kind : '计划任务';
}

function targetLabelOf(dto: ScheduleEntryDto, currentSessionId: string): string {
  const target: ScheduleTargetDto | undefined = dto.target;
  if (target === undefined || target === null || typeof target !== 'object') {
    return '未设置投递目标';
  }
  const kind: string = typeof target.kind === 'string' ? target.kind : '';
  if (kind === 'session') {
    const sessionId: string = typeof target.sessionId === 'string' ? target.sessionId : '';
    if (sessionId.length > 0 && sessionId === currentSessionId) {
      return '发送到当前会话';
    }
    return sessionId.length > 0 ? '发送到已有会话' : '发送到会话';
  }
  if (kind === 'new_once') {
    return '首次投递时新建会话';
  }
  if (kind === 'new') {
    return '每次投递新建会话';
  }
  return '新会话';
}

function statusLabelOf(status: string): string {
  if (status === 'active') {
    return '已开启';
  }
  if (status === 'paused') {
    return '已暂停';
  }
  if (status === 'ended') {
    return '已结束';
  }
  return status.length > 0 ? status : '未知状态';
}

function targetSessionIdOf(dto: ScheduleEntryDto): string {
  const target: ScheduleTargetDto | undefined = dto.target;
  if (target === undefined || target === null || typeof target !== 'object') {
    return '';
  }
  return typeof target.sessionId === 'string' ? target.sessionId : '';
}

function stringArrayOf(raw: string[] | undefined): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: string[] = [];
  for (let index = 0; index < raw.length; index++) {
    if (typeof raw[index] === 'string' && raw[index].length > 0) {
      out.push(raw[index]);
    }
  }
  return out;
}

/**
 * Validate and normalize one `schedule/catalog` value. Returns null when the
 * value is not an array; malformed rows inside a valid array are skipped.
 */
export function parseScheduleCatalog(
  raw: Object | null,
  currentSessionId: string = '',
): ScheduleTaskView[] | null {
  if (raw === null || !Array.isArray(raw)) {
    return null;
  }
  const rows: ScheduleEntryDto[] = raw as ScheduleEntryDto[];
  const out: ScheduleTaskView[] = [];
  for (let index = 0; index < rows.length; index++) {
    const row: ScheduleEntryDto = rows[index];
    if (row === null || typeof row !== 'object' || typeof row.id !== 'string' || row.id.length === 0) {
      continue;
    }
    const status: string = typeof row.status === 'string' ? row.status : '';
    const kind: string = typeof row.kind === 'string' ? row.kind : '';
    const scheduledAt: string = typeof row.scheduledAt === 'string' ? row.scheduledAt : '';
    const lastDelivery: ScheduleLastDeliveryDto | undefined = row.lastDelivery;
    let lastDeliveryLabel: string = '';
    if (lastDelivery !== undefined && lastDelivery !== null && typeof lastDelivery === 'object') {
      const deliveredAt: string = typeof lastDelivery.deliveredAt === 'string' ? lastDelivery.deliveredAt : '';
      lastDeliveryLabel = scheduleClockText(deliveredAt);
    }
    const createdLabel: string = scheduleClockText(typeof row.createdAt === 'string' ? row.createdAt : '');
    out.push({
      id: row.id,
      title: typeof row.title === 'string' && row.title.length > 0 ? row.title : '未命名任务',
      prompt: typeof row.prompt === 'string' ? row.prompt : '',
      kind: kind,
      status: status,
      statusLabel: statusLabelOf(status),
      timingLabel: timingLabelOf(row),
      nextAtLabel: status === 'active' ? scheduleClockText(scheduledAt) : '',
      targetLabel: targetLabelOf(row, currentSessionId),
      targetSessionId: targetSessionIdOf(row),
      involvedSessionIds: stringArrayOf(row.involvedSessionIds),
      createdAtLabel: createdLabel,
      lastDeliveryLabel: lastDeliveryLabel,
      executionActive: row.executionActive === true,
    });
  }
  return out;
}

/** Whether one task concerns the currently open Session (for the right pane). */
export function taskTouchesSession(task: ScheduleTaskView, sessionId: string): boolean {
  if (sessionId.length === 0) {
    return false;
  }
  if (task.targetSessionId === sessionId) {
    return true;
  }
  for (let index = 0; index < task.involvedSessionIds.length; index++) {
    if (task.involvedSessionIds[index] === sessionId) {
      return true;
    }
  }
  return false;
}
