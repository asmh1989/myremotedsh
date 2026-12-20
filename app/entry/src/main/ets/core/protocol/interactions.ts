/**
 * P2-05d: live Remote interactions over the Gateway `$events` stream.
 *
 * Wire source of truth (DSH 0.3.0-rc.3):
 *  - dsh-api-gateway/src/stream-protocol.ts: ready / emit / waterfall / cancel
 *    frames and the `$events/result` outcome union.
 *  - dsh-api-gateway/src/client/remote-events.ts: strict exact-key parsing and
 *    "ready must be the first item" generation semantics.
 *  - dsh-user-approval/src/types.ts: approval/request has ONLY
 *    { toolName, callId?, reason?, displayReason? }.
 *  - dsh-user-questions/src/types.ts: AskUserQuestionItem/Answer/intent shapes.
 *
 * This module is pure TypeScript (no @kit imports) so it runs both in the
 * ArkTS app and under `node --test`. It never decides anything for the user:
 * no function here emits a default outcome, never uses `next` to mean
 * "hand off to the computer", and `ok:true` from `$events/result` is only
 * "Host received the answer" - it is NOT proof that the decision took effect.
 *
 * ArkTS constraints honoured: no `any`, no `enum`, no index signatures.
 */

import type { SessionEventRecord } from './history';

export const REMOTE_EVENTS_ENDPOINT: string = '$events';
export const REMOTE_EVENT_RESULT_ENDPOINT: string = '$events/result';
export const APPROVAL_REQUEST_EVENT: string = 'approval/request';
export const USER_QUESTIONS_REQUEST_EVENT: string = 'user-questions/request';
export const APPROVAL_ALLOWED_ONCE: string = 'allowed-once';
export const APPROVAL_REJECTED: string = 'rejected';

/** UI copy shared by the pure model and the ArkUI prompt component. */
export const INTERACTION_SUBMITTED_TEXT: string = '已提交，等待 Host 确认';
export const INTERACTION_CANCELLED_TEXT: string = 'Host 已撤销或已在别处处理';
export const INTERACTION_UNSUPPORTED_TEXT: string = '无法识别此交互，尚未处理，请到电脑端';
export const INTERACTION_DISCONNECTED_TEXT: string =
  '交互通道已断开，未处理项暂时不能作答；重连后 Host 会重投未决项。';
export const INTERACTION_MISSING_TARGET_TEXT: string =
  '无法在手机上确认实际目标，请到电脑端处理。';
export const INTERACTION_MISSING_TARGET_REASON: string =
  '只有当前已加载历史中的 tool/call 参数能证明实际命令/目标；未找到时不会提供允许按钮。';
export const INTERACTION_CHANNEL_OFF_TEXT: string = '交互通道未连接';

// P2-05 timed / continued user-questions wire (rc.4 Host; identical shape rc.3).
export const USER_QUESTIONS_ATTACH_WAIT_ENDPOINT: string = 'userQuestions/attachWait';
export const USER_QUESTIONS_WATCH_TIMEOUT_ENDPOINT: string = 'userQuestions/watchTimeout';
export const USER_QUESTIONS_HOLD_TIMEOUT_ENDPOINT: string = 'userQuestions/holdTimeout';
export const USER_QUESTIONS_ANSWER_ENDPOINT: string = 'userQuestions/answer';
export const SESSION_PROJECTIONS_ENDPOINT: string = 'session/projections';
export const USER_QUESTIONS_TIMED_OUT_ERROR_NAME: string = 'UserQuestionError';
export const USER_QUESTIONS_TIMED_OUT_CODE: string = 'ASK_TIMED_OUT';
export const USER_QUESTIONS_TIMED_OUT_MESSAGE: string =
  'ask_user_question timed out before the user answered';
export const CONTINUED_QUESTIONS_TEXT: string =
  '这些问题已转为 continued：回答只会交给 Agent，不会再走 $events/result。';

// ---------------------------------------------------------------------------
// Strict key / JSON helpers
// ---------------------------------------------------------------------------

function hasOwn(value: Object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function isPlainRecord(value: Object | null | undefined): boolean {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: Object | null | undefined): boolean {
  return typeof value === 'string' && value.length > 0;
}

function exactKeys(value: Object, keys: string[]): boolean {
  const actual: string[] = Object.keys(value);
  if (actual.length !== keys.length) {
    return false;
  }
  for (let index = 0; index < keys.length; index++) {
    if (!hasOwn(value, keys[index])) {
      return false;
    }
  }
  return true;
}

function onlyKeys(value: Object, allowed: string[]): boolean {
  const actual: string[] = Object.keys(value);
  for (let index = 0; index < actual.length; index++) {
    let found: boolean = false;
    for (let other = 0; other < allowed.length; other++) {
      if (actual[index] === allowed[other]) {
        found = true;
      }
    }
    if (!found) {
      return false;
    }
  }
  return true;
}

/** Lossless JSON check (what `isRemoteJsonValue` enforces at the gateway). */
function isJsonSafe(value: Object | null | undefined, depth: number): boolean {
  if (value === null) {
    return true;
  }
  const kind: string = typeof value;
  if (kind === 'string' || kind === 'boolean') {
    return true;
  }
  if (kind === 'number') {
    return Number.isFinite(value as number);
  }
  if (kind !== 'object' || depth > 48) {
    return false;
  }
  if (Array.isArray(value)) {
    const items: Object[] = value;
    for (let index = 0; index < items.length; index++) {
      if (!isJsonSafe(items[index], depth + 1)) {
        return false;
      }
    }
    return true;
  }
  const record: Record<string, Object> = value as Record<string, Object>;
  const keys: string[] = Object.keys(value);
  for (let index = 0; index < keys.length; index++) {
    if (!isJsonSafe(record[keys[index]], depth + 1)) {
      return false;
    }
  }
  return true;
}

function copyLocalizedText(raw: Object | null | undefined): Record<string, string> | null {
  if (!isPlainRecord(raw)) {
    return null;
  }
  const record: Record<string, Object> = raw as Record<string, Object>;
  const keys: string[] = Object.keys(raw as Object);
  let hasEn: boolean = false;
  for (let index = 0; index < keys.length; index++) {
    if (keys[index] === '__proto__' || keys[index] === 'constructor' || keys[index] === 'prototype') {
      return null;
    }
    const value: Object = record[keys[index]];
    if (typeof value !== 'string') {
      return null;
    }
    if (keys[index] === 'en') {
      hasEn = true;
    }
  }
  if (!hasEn) {
    return null;
  }
  const copy: Record<string, string> = {};
  for (let index = 0; index < keys.length; index++) {
    copy[keys[index]] = record[keys[index]] as string;
  }
  return copy;
}

/**
 * Pick a Host-provided localized string. `locale` is tried first (when it has
 * a non-empty value), then `en`. Never substitutes or invents text.
 */
export function pickLocalizedText(map: Record<string, string> | null, locale: string): string {
  if (map === null) {
    return '';
  }
  if (locale.length > 0 && hasOwn(map as Object, locale)) {
    const preferred: string = map[locale];
    if (typeof preferred === 'string' && preferred.length > 0) {
      return preferred;
    }
  }
  if (locale !== 'en' && hasOwn(map as Object, 'en')) {
    const fallback: string = map['en'];
    if (typeof fallback === 'string') {
      return fallback;
    }
  }
  return '';
}

// ---------------------------------------------------------------------------
// Downlink frames ($events)
// ---------------------------------------------------------------------------

export interface RemoteEventReady {
  /** Opaque per-WS-generation identity used to bind `$events/result`. */
  readonly clientId: string;
  // `host.home` is validated but deliberately NOT retained: it is the Host
  // homedir and must never reach logs, state or the UI.
}

export interface RemoteEventEmit {
  readonly event: string;
  readonly argCount: number;
}

export interface RemoteEventCancel {
  readonly eventId: string;
}

export interface RemoteApprovalRequest {
  readonly toolName: string;
  /** Empty string when the Host request had no callId. */
  readonly callId: string;
  /** Empty string when the Host request had no reason. */
  readonly reason: string;
  readonly displayReason: Record<string, string> | null;
}

export interface RemoteQuestionOption {
  readonly label: string;
  readonly description: string;
}

export interface RemoteQuestionIntent {
  readonly kind: string;
  readonly approve: string;
  readonly reject: string;
  readonly rememberApprove: string;
  readonly rememberReject: string;
  readonly hasRemember: boolean;
  readonly subjectName: string;
  readonly subjectIcon: string;
  readonly displayQuestion: Record<string, string> | null;
  readonly displayDetail: Record<string, string> | null;
  readonly displayApprove: Record<string, string> | null;
  readonly planCallId: string;
  /** True for the two intents rc.3 defines; false keeps the generic option flow. */
  readonly known: boolean;
}

export interface RemoteQuestionItem {
  readonly id: string;
  readonly question: string;
  readonly detail: string;
  readonly hasDetail: boolean;
  readonly header: string;
  readonly options: RemoteQuestionOption[];
  readonly hasOptions: boolean;
  readonly multiSelect: boolean;
  readonly intent: RemoteQuestionIntent | null;
}

export interface RemoteQuestionWait {
  readonly callId: string;
  readonly timed: boolean;
}

export interface RemoteQuestionTimeout {
  readonly id: string;
}

export interface RemoteQuestionRequest {
  readonly questions: RemoteQuestionItem[];
  readonly wait: RemoteQuestionWait | null;
  readonly timeout: RemoteQuestionTimeout | null;
}

export interface RemoteEventWaterfall {
  readonly event: string;
  readonly eventId: string;
  readonly agentId: string;
  /** approval | questions | unsupported */
  readonly kind: string;
  readonly approval: RemoteApprovalRequest | null;
  readonly questions: RemoteQuestionRequest | null;
  readonly unsupportedReason: string;
}

export interface RemoteEventParse {
  readonly ok: boolean;
  /** ready | emit | waterfall | cancel | '' */
  readonly kind: string;
  /** Payload-free diagnostic for logs. */
  readonly problem: string;
  readonly ready: RemoteEventReady | null;
  readonly emit: RemoteEventEmit | null;
  readonly waterfall: RemoteEventWaterfall | null;
  readonly cancel: RemoteEventCancel | null;
}

interface ApprovalRequestDto {
  toolName?: string;
  callId?: string;
  reason?: string;
  displayReason?: Object | null;
}

interface QuestionOptionDto {
  label?: string;
  description?: string;
}

interface QuestionIntentDto {
  kind?: string;
  approve?: string;
  reject?: string;
  remember?: Object | null;
  subject?: Object | null;
  display?: Object | null;
  callId?: string;
}

interface QuestionIntentSubjectDto {
  name?: string;
  icon?: string;
}

interface QuestionItemDto {
  id?: string;
  question?: string;
  detail?: string;
  header?: string;
  options?: Object[];
  multiSelect?: boolean;
  intent?: Object | null;
}

interface QuestionRequestDto {
  questions?: Object[];
  wait?: Object | null;
  timeout?: Object | null;
}

interface QuestionWaitDto {
  callId?: string;
  timed?: boolean;
}

interface QuestionTimeoutDto {
  id?: string;
}

interface EventFrameDto {
  type?: string;
  clientId?: string;
  host?: Object | null;
  event?: string;
  eventId?: string;
  agentId?: string;
  request?: Object | null;
  args?: Object[] | null;
}

interface HostDto {
  home?: Object | null;
}

function parseFailure(problem: string): RemoteEventParse {
  return {
    ok: false, kind: '', problem: problem,
    ready: null, emit: null, waterfall: null, cancel: null,
  };
}

function parseSuccess(
  kind: string,
  ready: RemoteEventReady | null,
  emit: RemoteEventEmit | null,
  waterfall: RemoteEventWaterfall | null,
  cancel: RemoteEventCancel | null,
): RemoteEventParse {
  return {
    ok: true, kind: kind, problem: '', ready: ready, emit: emit, waterfall: waterfall, cancel: cancel,
  };
}

/**
 * Strictly parse one `approval/request` payload. Unknown keys are rejected:
 * the rc.3 wire type is exactly { toolName, callId?, reason?, displayReason? }.
 */
export function parseApprovalRequest(raw: Object | null | undefined): RemoteApprovalRequest | null {
  if (!isPlainRecord(raw)) {
    return null;
  }
  const value: Object = raw as Object;
  if (!onlyKeys(value, ['toolName', 'callId', 'reason', 'displayReason'])) {
    return null;
  }
  const dto: ApprovalRequestDto = raw as ApprovalRequestDto;
  if (!isNonEmptyString(dto.toolName)) {
    return null;
  }
  let callId: string = '';
  if (hasOwn(value, 'callId')) {
    if (!isNonEmptyString(dto.callId)) {
      return null;
    }
    callId = dto.callId as string;
  }
  let reason: string = '';
  if (hasOwn(value, 'reason')) {
    if (typeof dto.reason !== 'string') {
      return null;
    }
    reason = dto.reason as string;
  }
  let displayReason: Record<string, string> | null = null;
  if (hasOwn(value, 'displayReason')) {
    displayReason = copyLocalizedText(dto.displayReason);
    if (displayReason === null) {
      return null;
    }
  }
  return {
    toolName: dto.toolName as string,
    callId: callId,
    reason: reason,
    displayReason: displayReason,
  };
}

function parseQuestionIntent(raw: Object | null | undefined): RemoteQuestionIntent | null {
  if (!isPlainRecord(raw)) {
    return null;
  }
  const value: Object = raw as Object;
  const dto: QuestionIntentDto = raw as QuestionIntentDto;
  if (!isNonEmptyString(dto.kind) || !isJsonSafe(value, 0)) {
    return null;
  }
  const kind: string = dto.kind as string;
  if (kind === 'approval') {
    if (!onlyKeys(value, ['kind', 'approve', 'reject', 'remember', 'subject', 'display'])) {
      return null;
    }
    if (!isNonEmptyString(dto.approve) || !isNonEmptyString(dto.reject)) {
      return null;
    }
    let rememberApprove: string = '';
    let rememberReject: string = '';
    let hasRemember: boolean = false;
    if (hasOwn(value, 'remember')) {
      if (!isPlainRecord(dto.remember)) {
        return null;
      }
      const remember: Object = dto.remember as Object;
      if (!exactKeys(remember, ['approve', 'reject'])) {
        return null;
      }
      const rememberDto: QuestionIntentDto = remember as QuestionIntentDto;
      if (!isNonEmptyString(rememberDto.approve) || !isNonEmptyString(rememberDto.reject)) {
        return null;
      }
      rememberApprove = rememberDto.approve as string;
      rememberReject = rememberDto.reject as string;
      hasRemember = true;
    }
    let subjectName: string = '';
    let subjectIcon: string = '';
    if (hasOwn(value, 'subject')) {
      if (!isPlainRecord(dto.subject)) {
        return null;
      }
      const subject: Object = dto.subject as Object;
      if (!onlyKeys(subject, ['name', 'icon'])) {
        return null;
      }
      const subjectDto: QuestionIntentSubjectDto = subject as QuestionIntentSubjectDto;
      if (!isNonEmptyString(subjectDto.name)) {
        return null;
      }
      if (hasOwn(subject, 'icon') && typeof subjectDto.icon !== 'string') {
        return null;
      }
      subjectName = subjectDto.name as string;
      if (hasOwn(subject, 'icon')) {
        subjectIcon = subjectDto.icon as string;
      }
    }
    let displayQuestion: Record<string, string> | null = null;
    let displayDetail: Record<string, string> | null = null;
    let displayApprove: Record<string, string> | null = null;
    if (hasOwn(value, 'display')) {
      if (!isPlainRecord(dto.display)) {
        return null;
      }
      const display: Object = dto.display as Object;
      if (!onlyKeys(display, ['question', 'detail', 'approve']) || !hasOwn(display, 'question')) {
        return null;
      }
      const displayRecord: Record<string, Object> = display as Record<string, Object>;
      displayQuestion = copyLocalizedText(displayRecord['question']);
      if (displayQuestion === null) {
        return null;
      }
      if (hasOwn(display, 'detail')) {
        displayDetail = copyLocalizedText(displayRecord['detail']);
        if (displayDetail === null) {
          return null;
        }
      }
      if (hasOwn(display, 'approve')) {
        displayApprove = copyLocalizedText(displayRecord['approve']);
        if (displayApprove === null) {
          return null;
        }
      }
    }
    return {
      kind: kind,
      approve: dto.approve as string,
      reject: dto.reject as string,
      rememberApprove: rememberApprove,
      rememberReject: rememberReject,
      hasRemember: hasRemember,
      subjectName: subjectName,
      subjectIcon: subjectIcon,
      displayQuestion: displayQuestion,
      displayDetail: displayDetail,
      displayApprove: displayApprove,
      planCallId: '',
      known: true,
    };
  }
  if (kind === 'plan-review') {
    if (!onlyKeys(value, ['kind', 'approve', 'callId'])) {
      return null;
    }
    if (!isNonEmptyString(dto.approve)) {
      return null;
    }
    let planCallId: string = '';
    if (hasOwn(value, 'callId')) {
      if (!isNonEmptyString(dto.callId)) {
        return null;
      }
      planCallId = dto.callId as string;
    }
    return {
      kind: kind,
      approve: dto.approve as string,
      reject: '',
      rememberApprove: '',
      rememberReject: '',
      hasRemember: false,
      subjectName: '',
      subjectIcon: '',
      displayQuestion: null,
      displayDetail: null,
      displayApprove: null,
      planCallId: planCallId,
      known: true,
    };
  }
  // Unknown intent kind: presentation-only per the Host type comment, so the
  // generic option flow is kept. No approval semantics are inferred from it.
  return {
    kind: kind,
    approve: '',
    reject: '',
    rememberApprove: '',
    rememberReject: '',
    hasRemember: false,
    subjectName: '',
    subjectIcon: '',
    displayQuestion: null,
    displayDetail: null,
    displayApprove: null,
    planCallId: '',
    known: false,
  };
}

function parseQuestionItem(raw: Object | null | undefined): RemoteQuestionItem | null {
  if (!isPlainRecord(raw)) {
    return null;
  }
  const value: Object = raw as Object;
  if (!onlyKeys(value, ['id', 'question', 'detail', 'header', 'options', 'multiSelect', 'intent'])) {
    return null;
  }
  const dto: QuestionItemDto = raw as QuestionItemDto;
  if (!isNonEmptyString(dto.id) || !isNonEmptyString(dto.question)) {
    return null;
  }
  let detail: string = '';
  let hasDetail: boolean = false;
  if (hasOwn(value, 'detail')) {
    if (typeof dto.detail !== 'string') {
      return null;
    }
    detail = dto.detail as string;
    hasDetail = true;
  }
  let header: string = '';
  if (hasOwn(value, 'header')) {
    if (typeof dto.header !== 'string') {
      return null;
    }
    header = dto.header as string;
  }
  let multiSelect: boolean = false;
  if (hasOwn(value, 'multiSelect')) {
    if (typeof dto.multiSelect !== 'boolean') {
      return null;
    }
    multiSelect = dto.multiSelect as boolean;
  }
  const options: RemoteQuestionOption[] = [];
  let hasOptions: boolean = false;
  if (hasOwn(value, 'options')) {
    hasOptions = true;
    if (!Array.isArray(dto.options)) {
      return null;
    }
    const rows: Object[] = dto.options as Object[];
    for (let index = 0; index < rows.length; index++) {
      const row: Object | null = rows[index] as Object | null;
      if (!isPlainRecord(row)) {
        return null;
      }
      if (!onlyKeys(row as Object, ['label', 'description'])) {
        return null;
      }
      const option: QuestionOptionDto = row as QuestionOptionDto;
      if (!isNonEmptyString(option.label)) {
        return null;
      }
      let description: string = '';
      if (hasOwn(row as Object, 'description')) {
        if (typeof option.description !== 'string') {
          return null;
        }
        description = option.description as string;
      }
      options.push({ label: option.label as string, description: description });
    }
  }
  let intent: RemoteQuestionIntent | null = null;
  if (hasOwn(value, 'intent')) {
    intent = parseQuestionIntent(dto.intent);
    if (intent === null) {
      return null;
    }
  }
  return {
    id: dto.id as string,
    question: dto.question as string,
    detail: detail,
    hasDetail: hasDetail,
    header: header,
    options: options,
    hasOptions: hasOptions,
    multiSelect: multiSelect,
    intent: intent,
  };
}

function optionLabelsOf(question: RemoteQuestionItem): string[] {
  const labels: string[] = [];
  for (let index = 0; index < question.options.length; index++) {
    labels.push(question.options[index].label);
  }
  return labels;
}

function labelsContain(labels: string[], target: string): boolean {
  for (let index = 0; index < labels.length; index++) {
    if (labels[index] === target) {
      return true;
    }
  }
  return false;
}

/**
 * Strictly parse one `user-questions/request` payload. Cross-field invariants
 * that the Host itself enforces for intents (detail presence, action labels in
 * options, single-question approval) are validated too; a violation rejects
 * the request instead of guessing how to answer it.
 */
export function parseQuestionRequest(raw: Object | null | undefined): RemoteQuestionRequest | null {
  if (!isPlainRecord(raw)) {
    return null;
  }
  const value: Object = raw as Object;
  if (!onlyKeys(value, ['questions', 'wait', 'timeout'])) {
    return null;
  }
  const dto: QuestionRequestDto = raw as QuestionRequestDto;
  if (!Array.isArray(dto.questions) || dto.questions.length === 0) {
    return null;
  }
  const rows: Object[] = dto.questions as Object[];
  const questions: RemoteQuestionItem[] = [];
  const ids: string[] = [];
  for (let index = 0; index < rows.length; index++) {
    const question: RemoteQuestionItem | null = parseQuestionItem(rows[index]);
    if (question === null) {
      return null;
    }
    for (let other = 0; other < ids.length; other++) {
      if (ids[other] === question.id) {
        return null;
      }
    }
    ids.push(question.id);
    questions.push(question);
  }
  const hasWait: boolean = hasOwn(value, 'wait');
  const hasTimeout: boolean = hasOwn(value, 'timeout');
  if (hasWait && hasTimeout) {
    return null;
  }
  let wait: RemoteQuestionWait | null = null;
  if (hasWait) {
    if (!isPlainRecord(dto.wait)) {
      return null;
    }
    const waitValue: Object = dto.wait as Object;
    if (!onlyKeys(waitValue, ['callId', 'timed'])) {
      return null;
    }
    const waitDto: QuestionWaitDto = waitValue as QuestionWaitDto;
    if (!isNonEmptyString(waitDto.callId)) {
      return null;
    }
    let timed: boolean = false;
    if (hasOwn(waitValue, 'timed')) {
      if (typeof waitDto.timed !== 'boolean') {
        return null;
      }
      timed = waitDto.timed as boolean;
    }
    wait = { callId: waitDto.callId as string, timed: timed };
  }
  let timeout: RemoteQuestionTimeout | null = null;
  if (hasTimeout) {
    if (!isPlainRecord(dto.timeout)) {
      return null;
    }
    const timeoutValue: Object = dto.timeout as Object;
    if (!exactKeys(timeoutValue, ['id'])) {
      return null;
    }
    const timeoutDto: QuestionTimeoutDto = timeoutValue as QuestionTimeoutDto;
    if (!isNonEmptyString(timeoutDto.id)) {
      return null;
    }
    timeout = { id: timeoutDto.id as string };
  }
  for (let index = 0; index < questions.length; index++) {
    const question: RemoteQuestionItem = questions[index];
    const intent: RemoteQuestionIntent | null = question.intent;
    if (intent === null || !intent.known) {
      continue;
    }
    if (intent.kind === 'approval') {
      if (questions.length !== 1 || question.multiSelect || hasWait || !question.hasDetail) {
        return null;
      }
      const labels: string[] = approvalIntentLabels(question);
      if (labels.length === 0) {
        return null;
      }
      for (let first = 0; first < labels.length; first++) {
        for (let second = first + 1; second < labels.length; second++) {
          if (labels[first] === labels[second]) {
            return null;
          }
        }
      }
      if (question.options.length !== labels.length) {
        return null;
      }
      const offered: string[] = optionLabelsOf(question);
      for (let labelIndex = 0; labelIndex < labels.length; labelIndex++) {
        if (!labelsContain(offered, labels[labelIndex])) {
          return null;
        }
      }
    } else if (intent.kind === 'plan-review') {
      if (!question.hasDetail) {
        return null;
      }
      if (!labelsContain(optionLabelsOf(question), intent.approve)) {
        return null;
      }
    }
  }
  return { questions: questions, wait: wait, timeout: timeout };
}

/**
 * Strictly parse one Host -> Client `item.value` from the `$events` stream.
 * Unknown waterfall EVENT NAMES are preserved as `kind:'unsupported'` (never
 * answered); malformed frame envelopes or unknown frame types are failures.
 */
export function parseRemoteEventValue(raw: Object | null | undefined): RemoteEventParse {
  if (!isPlainRecord(raw)) {
    return parseFailure('event frame is not a JSON object');
  }
  const value: Object = raw as Object;
  const dto: EventFrameDto = raw as EventFrameDto;
  if (!isNonEmptyString(dto.type)) {
    return parseFailure('event frame lacks a type');
  }
  const type: string = dto.type as string;
  if (type === 'ready') {
    if (!exactKeys(value, ['type', 'clientId', 'host'])) {
      return parseFailure('ready frame keys mismatch');
    }
    if (!isNonEmptyString(dto.clientId)) {
      return parseFailure('ready frame lacks clientId');
    }
    if (!isPlainRecord(dto.host)) {
      return parseFailure('ready frame lacks host');
    }
    const host: Object = dto.host as Object;
    if (!exactKeys(host, ['home'])) {
      return parseFailure('ready host keys mismatch');
    }
    const hostDto: HostDto = host as HostDto;
    if (typeof hostDto.home !== 'string') {
      return parseFailure('ready host.home is not a string');
    }
    // Deliberately drop host.home here: it must not be logged or kept in state.
    return parseSuccess('ready', { clientId: dto.clientId as string }, null, null, null);
  }
  if (type === 'emit') {
    if (!exactKeys(value, ['type', 'event', 'args']) || !isNonEmptyString(dto.event)) {
      return parseFailure('emit frame is malformed');
    }
    if (!Array.isArray(dto.args) || !isJsonSafe(dto.args as Object, 0)) {
      return parseFailure('emit args is not lossless JSON');
    }
    return parseSuccess('emit', null, { event: dto.event as string, argCount: (dto.args as Object[]).length }, null, null);
  }
  if (type === 'cancel') {
    if (!exactKeys(value, ['type', 'eventId']) || !isNonEmptyString(dto.eventId)) {
      return parseFailure('cancel frame is malformed');
    }
    return parseSuccess('cancel', null, null, null, { eventId: dto.eventId as string });
  }
  if (type !== 'waterfall') {
    return parseFailure('unknown event frame type');
  }
  if (!exactKeys(value, ['type', 'event', 'eventId', 'agentId', 'request'])
    || !isNonEmptyString(dto.event) || !isNonEmptyString(dto.eventId) || !isNonEmptyString(dto.agentId)) {
    return parseFailure('waterfall frame is malformed');
  }
  if (!isPlainRecord(dto.request)) {
    return parseFailure('waterfall request is not an object');
  }
  const request: Object = dto.request as Object;
  if (hasOwn(request, 'agent') || hasOwn(request, 'signal')) {
    return parseFailure('waterfall request still carries agent/signal');
  }
  if (!isJsonSafe(request, 0)) {
    return parseFailure('waterfall request is not lossless JSON');
  }
  const event: string = dto.event as string;
  const eventId: string = dto.eventId as string;
  const agentId: string = dto.agentId as string;
  if (event === APPROVAL_REQUEST_EVENT) {
    const approval: RemoteApprovalRequest | null = parseApprovalRequest(request);
    if (approval === null) {
      return parseSuccess('waterfall', null, null, {
        event: event, eventId: eventId, agentId: agentId, kind: 'unsupported',
        approval: null, questions: null,
        unsupportedReason: 'approval/request 的形状不符合协议（不会自动允许或拒绝）',
      }, null);
    }
    return parseSuccess('waterfall', null, null, {
      event: event, eventId: eventId, agentId: agentId, kind: 'approval',
      approval: approval, questions: null, unsupportedReason: '',
    }, null);
  }
  if (event === USER_QUESTIONS_REQUEST_EVENT) {
    const questions: RemoteQuestionRequest | null = parseQuestionRequest(request);
    if (questions === null) {
      return parseSuccess('waterfall', null, null, {
        event: event, eventId: eventId, agentId: agentId, kind: 'unsupported',
        approval: null, questions: null,
        unsupportedReason: 'user-questions/request 的形状不符合协议（不会自动作答）',
      }, null);
    }
    return parseSuccess('waterfall', null, null, {
      event: event, eventId: eventId, agentId: agentId, kind: 'questions',
      approval: null, questions: questions, unsupportedReason: '',
    }, null);
  }
  return parseSuccess('waterfall', null, null, {
    event: event, eventId: eventId, agentId: agentId, kind: 'unsupported',
    approval: null, questions: null,
    unsupportedReason: '未知交互事件：' + event,
  }, null);
}

// ---------------------------------------------------------------------------
// Approval display + history correlation
// ---------------------------------------------------------------------------

/** Localized Host reason (zh first, then en); empty when Host gave none. */
export function approvalDisplayText(request: RemoteApprovalRequest): string {
  return pickLocalizedText(request.displayReason, 'zh');
}

/** displayReason (zh/en) -> reason -> `工具 X 请求允许`. */
export function approvalTitle(request: RemoteApprovalRequest): string {
  const localized: string = approvalDisplayText(request);
  if (localized.length > 0) {
    return localized;
  }
  if (request.reason.length > 0) {
    return request.reason;
  }
  return '工具 ' + request.toolName + ' 请求允许';
}

/**
 * Extract the actual command/target exactly like Web ApprovalCommand:
 * `terminal_send` uses args.text, everything else uses args.command. `cmd` is
 * accepted only as a fallback when no primary command exists. Returns '' for
 * absent/empty/malformed arguments (never guesses).
 */
export function approvalCommandOf(toolName: string, argumentsRaw: string): string {
  if (typeof argumentsRaw !== 'string' || argumentsRaw.length === 0) {
    return '';
  }
  let decoded: Object | null | undefined = undefined;
  try {
    decoded = JSON.parse(argumentsRaw) as Object | null;
  } catch (error) {
    return '';
  }
  if (!isPlainRecord(decoded)) {
    return '';
  }
  const args: Record<string, Object> = decoded as Record<string, Object>;
  if (toolName === 'terminal_send') {
    if (hasOwn(decoded as Object, 'text') && typeof args['text'] === 'string') {
      const text: string = args['text'] as string;
      return text.length > 0 ? text : '';
    }
    return '';
  }
  if (hasOwn(decoded as Object, 'command') && typeof args['command'] === 'string') {
    const command: string = args['command'] as string;
    if (command.length > 0) {
      return command;
    }
  }
  if (hasOwn(decoded as Object, 'cmd') && typeof args['cmd'] === 'string') {
    const cmd: string = args['cmd'] as string;
    if (cmd.length > 0) {
      return cmd;
    }
  }
  return '';
}

export interface ApprovalTarget {
  readonly callId: string;
  readonly toolName: string;
  readonly argumentsRaw: string;
  readonly command: string;
  readonly hasTarget: boolean;
}

interface ToolCallDataShape {
  name?: string;
  callId?: string;
  arguments?: string;
}

/** Look up the session history tool/call record correlated by callId. */
export function approvalTargetFromRecords(records: SessionEventRecord[], callId: string): ApprovalTarget | null {
  if (typeof callId !== 'string' || callId.length === 0) {
    return null;
  }
  for (let index = 0; index < records.length; index++) {
    const record: SessionEventRecord = records[index];
    if (record.type !== 'tool/call' || record.data === null) {
      continue;
    }
    const data: ToolCallDataShape = record.data as ToolCallDataShape;
    if (typeof data.callId !== 'string' || data.callId !== callId) {
      continue;
    }
    if (typeof data.name !== 'string' || data.name.length === 0) {
      return null;
    }
    const argumentsRaw: string = typeof data.arguments === 'string' ? data.arguments : '';
    const command: string = approvalCommandOf(data.name, argumentsRaw);
    return {
      callId: callId,
      toolName: data.name,
      argumentsRaw: argumentsRaw,
      command: command,
      hasTarget: command.length > 0,
    };
  }
  return null;
}

/**
 * Allow is only possible when a correlated tool/call exists, its actual target
 * was extracted, and the recorded tool name matches the approval request.
 */
export function isApprovalTargetConfirmed(
  target: ApprovalTarget | null,
  request: RemoteApprovalRequest,
): boolean {
  if (target === null || !target.hasTarget) {
    return false;
  }
  return target.toolName === request.toolName;
}

// ---------------------------------------------------------------------------
// Question model, drafts, answer encoding
// ---------------------------------------------------------------------------

export function isApprovalIntentQuestion(question: RemoteQuestionItem): boolean {
  return question.intent !== null && question.intent.known && question.intent.kind === 'approval';
}

export function isPlanReviewQuestion(question: RemoteQuestionItem): boolean {
  return question.intent !== null && question.intent.known && question.intent.kind === 'plan-review';
}

/** The Host action labels an approval-intent question may be answered with. */
export function approvalIntentLabels(question: RemoteQuestionItem): string[] {
  const intent: RemoteQuestionIntent | null = question.intent;
  if (intent === null || !intent.known || intent.kind !== 'approval') {
    return [];
  }
  const labels: string[] = [intent.approve, intent.reject];
  if (intent.hasRemember) {
    labels.push(intent.rememberApprove);
    labels.push(intent.rememberReject);
  }
  return labels;
}

export function isApprovalIntentLabel(question: RemoteQuestionItem, label: string): boolean {
  return labelsContain(approvalIntentLabels(question), label);
}

export interface QuestionAnswerDraft {
  readonly id: string;
  readonly selected: string[];
  readonly custom: string;
  readonly skipped: boolean;
}

export function emptyQuestionDraft(id: string): QuestionAnswerDraft {
  return { id: id, selected: [], custom: '', skipped: false };
}

export interface RemoteQuestionAnswerItem {
  readonly id: string;
  readonly selected: string[];
  readonly custom?: string;
}

export interface RemoteQuestionAnswerValue {
  readonly answers: RemoteQuestionAnswerItem[];
}

function selectedLabelsValid(question: RemoteQuestionItem, selected: string[]): boolean {
  const offered: string[] = optionLabelsOf(question);
  if (question.multiSelect !== true && selected.length > 1) {
    return false;
  }
  for (let index = 0; index < selected.length; index++) {
    if (!labelsContain(offered, selected[index])) {
      return false;
    }
    for (let other = 0; other < index; other++) {
      if (selected[other] === selected[index]) {
        return false;
      }
    }
  }
  return true;
}

/** Whether one question has a complete, explicit user decision. */
export function isQuestionComplete(
  question: RemoteQuestionItem,
  draft: QuestionAnswerDraft | null | undefined,
): boolean {
  if (draft === undefined || draft === null || draft.id !== question.id) {
    return false;
  }
  const customTrim: string = draft.custom.trim();
  if (isApprovalIntentQuestion(question)) {
    if (draft.skipped || customTrim.length > 0) {
      return false;
    }
    if (draft.selected.length !== 1) {
      return false;
    }
    return isApprovalIntentLabel(question, draft.selected[0]);
  }
  if (draft.skipped) {
    return true;
  }
  if (!selectedLabelsValid(question, draft.selected)) {
    return false;
  }
  if (question.multiSelect === true) {
    return draft.selected.length > 0 || customTrim.length > 0;
  }
  // Single-select: free text replaces the option selection (Web draftCustom).
  return draft.selected.length === 1 || customTrim.length > 0;
}

function normalizedSelectedFor(
  question: RemoteQuestionItem,
  draft: QuestionAnswerDraft,
  customTrim: string,
): string[] {
  if (draft.skipped) {
    return [];
  }
  if (isApprovalIntentQuestion(question)) {
    return [draft.selected[0]];
  }
  if (question.multiSelect === true) {
    const selected: string[] = [];
    for (let index = 0; index < draft.selected.length; index++) {
      if (!labelsContain(selected, draft.selected[index])) {
        selected.push(draft.selected[index]);
      }
    }
    return selected;
  }
  if (customTrim.length > 0) {
    return [];
  }
  return draft.selected.length === 1 ? [draft.selected[0]] : [];
}

/**
 * Encode the complete answer batch: one item per Host question, in Host order.
 * Returns null unless every question has an explicit decision. Skip is
 * `{id, selected:[]}` with no `custom`; free text is trimmed; multi-select
 * keeps selected labels plus custom text. Approval-intent answers are exactly
 * one Host action label and never carry custom text.
 */
export function encodeQuestionAnswer(
  questions: RemoteQuestionItem[],
  drafts: QuestionAnswerDraft[],
): RemoteQuestionAnswerValue | null {
  if (!Array.isArray(questions) || questions.length === 0) {
    return null;
  }
  const answers: RemoteQuestionAnswerItem[] = [];
  for (let index = 0; index < questions.length; index++) {
    const question: RemoteQuestionItem = questions[index];
    let found: QuestionAnswerDraft | null = null;
    for (let other = 0; other < drafts.length; other++) {
      if (drafts[other].id !== question.id) {
        continue;
      }
      if (found !== null) {
        return null;
      }
      found = drafts[other];
    }
    if (found === null || !isQuestionComplete(question, found)) {
      return null;
    }
    const draft: QuestionAnswerDraft = found;
    const customTrim: string = (isApprovalIntentQuestion(question) || draft.skipped)
      ? '' : draft.custom.trim();
    if (isApprovalIntentQuestion(question) && draft.custom.trim().length > 0) {
      return null;
    }
    const selected: string[] = normalizedSelectedFor(question, draft, customTrim);
    if (customTrim.length > 0) {
      answers.push({ id: question.id, selected: selected, custom: customTrim });
    } else {
      answers.push({ id: question.id, selected: selected });
    }
  }
  return { answers: answers };
}

/** Defensive validation before a question batch is sent over the wire. */
export function isQuestionAnswerValid(
  questions: RemoteQuestionItem[],
  answer: RemoteQuestionAnswerValue | null | undefined,
): boolean {
  if (answer === undefined || answer === null || !Array.isArray(answer.answers)) {
    return false;
  }
  if (answer.answers.length !== questions.length) {
    return false;
  }
  const seen: string[] = [];
  for (let index = 0; index < answer.answers.length; index++) {
    const item: RemoteQuestionAnswerItem = answer.answers[index];
    if (typeof item.id !== 'string' || item.id.length === 0 || !Array.isArray(item.selected)) {
      return false;
    }
    if (labelsContain(seen, item.id)) {
      return false;
    }
    seen.push(item.id);
    let question: RemoteQuestionItem | null = null;
    for (let other = 0; other < questions.length; other++) {
      if (questions[other].id === item.id) {
        question = questions[other];
      }
    }
    if (question === null) {
      return false;
    }
    if (!selectedLabelsValid(question, item.selected)) {
      return false;
    }
    let hasCustom: boolean = false;
    if (Object.prototype.hasOwnProperty.call(item, 'custom')) {
      if (typeof item.custom !== 'string') {
        return false;
      }
      hasCustom = (item.custom as string).length > 0;
    }
    if (isApprovalIntentQuestion(question)) {
      if (hasCustom || item.selected.length !== 1 || !isApprovalIntentLabel(question, item.selected[0])) {
        return false;
      }
      continue;
    }
    if (question.multiSelect !== true && item.selected.length > 0 && hasCustom) {
      // A single-select answer is either selected[label] or custom text.
      return false;
    }
  }
  return seen.length === questions.length;
}

// ---------------------------------------------------------------------------
// Outcomes and result bodies (never a default / never `next`)
// ---------------------------------------------------------------------------

export interface RemoteEventRejection {
  readonly name: string;
  readonly message: string;
  readonly code?: string;
}

export interface RemoteEventOutcome {
  readonly kind: string;
  readonly value?: Object;
  readonly error?: RemoteEventRejection;
}

export interface RemoteEventResultArgs {
  readonly clientId: string;
  readonly eventId: string;
  readonly outcome: RemoteEventOutcome;
}

export function isValidApprovalDecision(decision: string): boolean {
  return decision === APPROVAL_ALLOWED_ONCE || decision === APPROVAL_REJECTED;
}

/** Approval result value is the bare string `allowed-once` / `rejected`. */
export function buildApprovalOutcome(decision: string): RemoteEventOutcome | null {
  if (!isValidApprovalDecision(decision)) {
    return null;
  }
  return { kind: 'result', value: decision };
}

/** Generic result outcome builder: `{kind:'result', value}`. */
export function buildRemoteEventResult(
  clientId: string,
  eventId: string,
  value: Object,
): RemoteEventResultArgs {
  return { clientId: clientId, eventId: eventId, outcome: { kind: 'result', value: value } };
}

export function buildRemoteEventResultArgs(
  clientId: string,
  eventId: string,
  outcome: RemoteEventOutcome,
): RemoteEventResultArgs {
  return { clientId: clientId, eventId: eventId, outcome: outcome };
}

export function buildApprovalResultArgs(
  clientId: string,
  eventId: string,
  decision: string,
): RemoteEventResultArgs | null {
  const outcome: RemoteEventOutcome | null = buildApprovalOutcome(decision);
  if (outcome === null) {
    return null;
  }
  return buildRemoteEventResultArgs(clientId, eventId, outcome);
}

export function buildQuestionResultArgs(
  clientId: string,
  eventId: string,
  answer: RemoteQuestionAnswerValue,
): RemoteEventResultArgs {
  return buildRemoteEventResult(clientId, eventId, answer as Object);
}

/**
 * The exact rejected outcome the Host's timed wait expects at its deadline:
 * `{kind:'rejected', error:{name:'UserQuestionError', message, code}}`.
 * `askTimed` catches this `ASK_TIMED_OUT` and returns `{pending:true,callId}`.
 * Only a failed `attachWait` deadline may send this; ordinary question
 * answers keep using the `result` outcome above.
 */
export function buildQuestionTimeoutOutcome(): RemoteEventOutcome {
  return {
    kind: 'rejected',
    error: {
      name: USER_QUESTIONS_TIMED_OUT_ERROR_NAME,
      message: USER_QUESTIONS_TIMED_OUT_MESSAGE,
      code: USER_QUESTIONS_TIMED_OUT_CODE,
    },
  };
}

// ---------------------------------------------------------------------------
// Result / stream error text (no blind retry)
// ---------------------------------------------------------------------------

export interface RemoteEventResultFacts {
  readonly ok: boolean;
  readonly hasBusinessError: boolean;
  readonly code: string;
  readonly message: string;
  readonly phase: string;
  readonly status: number;
}

export interface RemoteEventResultDisposition {
  /** submitted | failed | uncertain */
  readonly state: string;
  readonly retryable: boolean;
  readonly code: string;
  readonly text: string;
}

/**
 * Map a `sdk.call('$events/result')` outcome to a safe UI state.
 *  - ok===true: submitted only ("Host received it"), never "decided".
 *  - business ok:false: a definite Host refusal; retry is only ever manual.
 *  - transport/protocol failures: result UNKNOWN; no automatic resend. The
 *    only recovery is Host re-delivery after a manual event-stream reconnect.
 */
export function classifyRemoteEventResult(facts: RemoteEventResultFacts): RemoteEventResultDisposition {
  if (facts.ok) {
    return {
      state: 'submitted', retryable: false, code: '',
      text: INTERACTION_SUBMITTED_TEXT + '（是否生效以 Host 取消帧或会话记录为准）',
    };
  }
  if (facts.hasBusinessError) {
    const code: string = facts.code;
    if (code === 'gateway/interactions-forbidden' || code === 'gateway/invocation-unavailable') {
      return {
        state: 'failed', retryable: false, code: code,
        text: '当前连接身份无法处理该交互，请到电脑端处理。',
      };
    }
    if (code === 'gateway/peer-disposed') {
      return {
        state: 'failed', retryable: false, code: code,
        text: '连接身份已释放：请重连交互通道并等待 Host 重投，或到电脑端处理。',
      };
    }
    if (code === 'gateway/internal' && facts.message.indexOf('no active event stream') >= 0) {
      return {
        state: 'failed', retryable: false, code: code,
        text: '此事件连接已失效：请重连交互通道并等待 Host 重投，或到电脑端处理。',
      };
    }
    const detail: string = facts.message.length > 0 ? facts.message : code;
    return {
      state: 'failed', retryable: true, code: code,
      text: 'Host 拒绝了此结果：' + detail + '。可稍后手动重试，或到电脑端处理。',
    };
  }
  if (facts.phase === 'unauthorized') {
    return {
      state: 'failed', retryable: false, code: 'unauthorized',
      text: '登录状态已失效，需要重新配对。',
    };
  }
  if (facts.phase === 'forbidden') {
    return {
      state: 'failed', retryable: false, code: 'forbidden',
      text: 'DSH 拒绝了这次提交（403）；请到电脑端处理或重新检查连接。',
    };
  }
  return {
    state: 'uncertain', retryable: false, code: facts.code,
    text: '结果未知：请等待 Host 取消帧或重连交互通道；不会自动重发。',
  };
}

/** Human text for `$events` mux error frames (kept payload-free). */
export function describeRemoteEventsStreamError(code: string, message: string): string {
  if (code === 'gateway/interactions-forbidden') {
    return '此登录身份无法处理交互（interactions-forbidden）。未处理项仍保留，请到电脑端处理。';
  }
  if (code === 'gateway/service-unavailable') {
    return '这台 Host 没有可用的交互转发源（service-unavailable）。请到电脑端处理。';
  }
  if (code === 'gateway/arguments-invalid') {
    return 'Host 拒绝了交互通道参数（arguments-invalid）。未处理项仍保留，可重试或到电脑端处理。';
  }
  if (code === 'gateway/peer-disposed') {
    return '连接身份已释放（peer-disposed）。请重连交互通道。';
  }
  const tail: string = message.length > 0 ? '：' + message : '';
  return '交互通道错误（' + code + '）' + tail + '。未处理项仍保留，可重连或到电脑端处理。';
}

// ---------------------------------------------------------------------------
// Pure pending-interaction reducer (unique by eventId, guarded by clientId)
// ---------------------------------------------------------------------------

export interface RemoteInteractionEntry {
  readonly eventId: string;
  readonly event: string;
  /** approval | questions | unsupported */
  readonly kind: string;
  readonly agentId: string;
  /** Event-stream generation that delivered this card. */
  readonly clientId: string;
  readonly approval: RemoteApprovalRequest | null;
  readonly questions: RemoteQuestionRequest | null;
  readonly unsupportedReason: string;
  /**
   * pending | sending | submitted | cancelled | unsupported | error | disconnected
   */
  readonly phase: string;
  readonly errorText: string;
  readonly errorCode: string;
  readonly retryable: boolean;
  /** True only after `$events/result` answered ok:true (Host received it). */
  readonly acknowledged: boolean;
  readonly receivedAt: number;
  /** Arrival order for stable card ordering. */
  readonly order: number;
  /**
   * Local absolute epoch ms deadline for a Host wait claim (`attachWait`) or
   * a blocking timeout observer (`watchTimeout`); 0 when no timer is held.
   */
  readonly deadlineAt: number;
  /** none | wait (attachWait claim) | timeout (watchTimeout observer) */
  readonly timerKind: string;
  /** none | opening | active | held | expired | lost */
  readonly timerState: string;
  /** Non-empty only for projection-derived `continued` question cards. */
  readonly continuedCallId: string;
}

function entryFromWaterfall(
  waterfall: RemoteEventWaterfall,
  clientId: string,
  now: number,
  order: number,
): RemoteInteractionEntry {
  const unsupported: boolean = waterfall.kind === 'unsupported';
  return {
    eventId: waterfall.eventId,
    event: waterfall.event,
    kind: waterfall.kind,
    agentId: waterfall.agentId,
    clientId: clientId,
    approval: waterfall.approval,
    questions: waterfall.questions,
    unsupportedReason: waterfall.unsupportedReason,
    phase: unsupported ? 'unsupported' : 'pending',
    errorText: unsupported ? INTERACTION_UNSUPPORTED_TEXT : '',
    errorCode: '',
    retryable: false,
    acknowledged: false,
    receivedAt: now,
    order: order,
    deadlineAt: 0,
    timerKind: 'none',
    timerState: 'none',
    continuedCallId: '',
  };
}

export function findInteraction(list: RemoteInteractionEntry[], eventId: string): RemoteInteractionEntry | null {
  for (let index = 0; index < list.length; index++) {
    if (list[index].eventId === eventId) {
      return list[index];
    }
  }
  return null;
}

/**
 * Insert/refresh one waterfall delivery. Duplicate eventId deliveries under
 * the SAME clientId are ignored (idempotent); a new clientId (Host re-delivery
 * after reconnect) replaces the card with a fresh pending entry. Never mutates
 * the input array.
 */
export function upsertInteraction(
  list: RemoteInteractionEntry[],
  waterfall: RemoteEventWaterfall,
  clientId: string,
  now: number,
  order: number,
): RemoteInteractionEntry[] {
  for (let index = 0; index < list.length; index++) {
    if (list[index].eventId !== waterfall.eventId) {
      continue;
    }
    if (list[index].clientId === clientId) {
      return list;
    }
    const copy: RemoteInteractionEntry[] = list.slice();
    copy[index] = entryFromWaterfall(waterfall, clientId, now, list[index].order);
    return copy;
  }
  const appended: RemoteInteractionEntry[] = list.slice();
  appended.push(entryFromWaterfall(waterfall, clientId, now, order));
  return appended;
}

/** Host `cancel` frame: always disables the card, never means "user skipped". */
export function applyInteractionCancel(list: RemoteInteractionEntry[], eventId: string): RemoteInteractionEntry[] {
  for (let index = 0; index < list.length; index++) {
    const entry: RemoteInteractionEntry = list[index];
    if (entry.eventId !== eventId) {
      continue;
    }
    if (entry.phase === 'cancelled') {
      return list;
    }
    const copy: RemoteInteractionEntry[] = list.slice();
    copy[index] = {
      eventId: entry.eventId,
      event: entry.event,
      kind: entry.kind,
      agentId: entry.agentId,
      clientId: entry.clientId,
      approval: entry.approval,
      questions: entry.questions,
      unsupportedReason: entry.unsupportedReason,
      phase: 'cancelled',
      errorText: INTERACTION_CANCELLED_TEXT,
      errorCode: '',
      retryable: false,
      acknowledged: entry.acknowledged,
      receivedAt: entry.receivedAt,
      order: entry.order,
      deadlineAt: 0,
      timerKind: 'none',
      timerState: 'none',
      continuedCallId: entry.continuedCallId,
    };
    return copy;
  }
  return list;
}

/** Whether the user can still submit this card (explicit action only). */
export function canSubmitInteraction(entry: RemoteInteractionEntry | null | undefined): boolean {
  if (entry === undefined || entry === null) {
    return false;
  }
  if (entry.phase === 'pending') {
    return true;
  }
  return entry.phase === 'error' && entry.retryable;
}

/**
 * Transition pending/retryable-error -> sending. Returns the SAME array
 * reference when the guard rejects the transition, so callers can use
 * `next === previous` as the "do not send" signal (duplicate taps, stale
 * clientId, cancelled/submitted cards).
 */
export function markInteractionSending(
  list: RemoteInteractionEntry[],
  eventId: string,
  clientId: string,
): RemoteInteractionEntry[] {
  for (let index = 0; index < list.length; index++) {
    const entry: RemoteInteractionEntry = list[index];
    if (entry.eventId !== eventId) {
      continue;
    }
    if (entry.clientId !== clientId || !canSubmitInteraction(entry)) {
      return list;
    }
    const copy: RemoteInteractionEntry[] = list.slice();
    copy[index] = {
      eventId: entry.eventId,
      event: entry.event,
      kind: entry.kind,
      agentId: entry.agentId,
      clientId: entry.clientId,
      approval: entry.approval,
      questions: entry.questions,
      unsupportedReason: entry.unsupportedReason,
      phase: 'sending',
      errorText: '',
      errorCode: '',
      retryable: false,
      acknowledged: false,
      receivedAt: entry.receivedAt,
      order: entry.order,
      deadlineAt: entry.deadlineAt,
      timerKind: entry.timerKind,
      timerState: entry.timerState,
      continuedCallId: entry.continuedCallId,
    };
    return copy;
  }
  return list;
}

/** Only an in-flight send under the same clientId may become submitted. */
export function markInteractionSubmitted(
  list: RemoteInteractionEntry[],
  eventId: string,
  clientId: string,
): RemoteInteractionEntry[] {
  for (let index = 0; index < list.length; index++) {
    const entry: RemoteInteractionEntry = list[index];
    if (entry.eventId !== eventId) {
      continue;
    }
    if (entry.clientId !== clientId || entry.phase !== 'sending') {
      return list;
    }
    const copy: RemoteInteractionEntry[] = list.slice();
    copy[index] = {
      eventId: entry.eventId,
      event: entry.event,
      kind: entry.kind,
      agentId: entry.agentId,
      clientId: entry.clientId,
      approval: entry.approval,
      questions: entry.questions,
      unsupportedReason: entry.unsupportedReason,
      phase: 'submitted',
      errorText: '',
      errorCode: '',
      retryable: false,
      acknowledged: true,
      receivedAt: entry.receivedAt,
      order: entry.order,
      deadlineAt: entry.deadlineAt,
      timerKind: entry.timerKind,
      timerState: entry.timerState,
      continuedCallId: entry.continuedCallId,
    };
    return copy;
  }
  return list;
}

/** Only an in-flight send under the same clientId may fail. */
export function markInteractionError(
  list: RemoteInteractionEntry[],
  eventId: string,
  clientId: string,
  message: string,
  code: string,
  retryable: boolean,
): RemoteInteractionEntry[] {
  for (let index = 0; index < list.length; index++) {
    const entry: RemoteInteractionEntry = list[index];
    if (entry.eventId !== eventId) {
      continue;
    }
    if (entry.clientId !== clientId || entry.phase !== 'sending') {
      return list;
    }
    const copy: RemoteInteractionEntry[] = list.slice();
    copy[index] = {
      eventId: entry.eventId,
      event: entry.event,
      kind: entry.kind,
      agentId: entry.agentId,
      clientId: entry.clientId,
      approval: entry.approval,
      questions: entry.questions,
      unsupportedReason: entry.unsupportedReason,
      phase: 'error',
      errorText: message,
      errorCode: code,
      retryable: retryable,
      acknowledged: false,
      receivedAt: entry.receivedAt,
      order: entry.order,
      deadlineAt: entry.deadlineAt,
      timerKind: entry.timerKind,
      timerState: entry.timerState,
      continuedCallId: entry.continuedCallId,
    };
    return copy;
  }
  return list;
}

/**
 * Event-stream loss: keep every pending card's content, but disable it and
 * say the Host will re-deliver after reconnect. Submitted cards keep their
 * `acknowledged` flag but are still disabled until Host confirms/cancels.
 */
export function markInteractionsDisconnected(list: RemoteInteractionEntry[]): RemoteInteractionEntry[] {
  let changed: boolean = false;
  const copy: RemoteInteractionEntry[] = list.slice();
  for (let index = 0; index < list.length; index++) {
    const entry: RemoteInteractionEntry = list[index];
    if (entry.phase !== 'pending' && entry.phase !== 'sending' && entry.phase !== 'submitted'
      && entry.phase !== 'error') {
      continue;
    }
    copy[index] = {
      eventId: entry.eventId,
      event: entry.event,
      kind: entry.kind,
      agentId: entry.agentId,
      clientId: entry.clientId,
      approval: entry.approval,
      questions: entry.questions,
      unsupportedReason: entry.unsupportedReason,
      phase: 'disconnected',
      errorText: INTERACTION_DISCONNECTED_TEXT,
      errorCode: '',
      retryable: false,
      acknowledged: entry.acknowledged,
      receivedAt: entry.receivedAt,
      order: entry.order,
      deadlineAt: 0,
      timerKind: 'none',
      timerState: 'none',
      continuedCallId: entry.continuedCallId,
    };
    changed = true;
  }
  return changed ? copy : list;
}

/**
 * Whether a card is still "open" for the pending-count hints.
 *
 * Cancelled cards are settled. Acknowledged cards (the Host answered ok:true
 * to this client's `$events/result`) are also done from this client's point
 * of view: the Host removes that answered delivery and will NOT send a cancel
 * frame back to this client, so counting them would leave a forever-stale
 * "other session still has N pending" hint. This still holds if the stream
 * later drops (acknowledged is preserved on disconnected entries).
 *
 * This is a display-count predicate only. It is NOT a submission guard:
 * `canSubmitInteraction` keeps the no-resend semantics independently.
 */
export function isInteractionOpen(entry: RemoteInteractionEntry): boolean {
  if (entry.phase === 'cancelled') {
    return false;
  }
  return !entry.acknowledged;
}

export function countOpenInteractions(list: RemoteInteractionEntry[], sessionId: string): number {
  let count: number = 0;
  for (let index = 0; index < list.length; index++) {
    if (list[index].agentId === sessionId && isInteractionOpen(list[index])) {
      count += 1;
    }
  }
  return count;
}

export function countOtherOpenInteractions(list: RemoteInteractionEntry[], sessionId: string): number {
  let count: number = 0;
  for (let index = 0; index < list.length; index++) {
    if (list[index].agentId !== sessionId && isInteractionOpen(list[index])) {
      count += 1;
    }
  }
  return count;
}

/** Current-session cards in arrival order (all phases; see visibleInteractionsForSession). */
export function interactionsForSession(
  list: RemoteInteractionEntry[],
  sessionId: string,
): RemoteInteractionEntry[] {
  const cards: RemoteInteractionEntry[] = [];
  if (sessionId.length === 0) {
    return cards;
  }
  for (let index = 0; index < list.length; index++) {
    if (list[index].agentId === sessionId) {
      cards.push(list[index]);
    }
  }
  return cards;
}

/**
 * Cards that should consume InteractionPromptPanel space. Terminal cancelled
 * (another owner/Host already settled it) and submitted (local ack only, never
 * answerable again) entries are omitted so a dead card cannot occupy the
 * panel forever and squeeze the history scroll. Pending/sending/error/
 * disconnected entries remain visible. This is presentation only: reducers,
 * isInteractionOpen and canSubmitInteraction remain the no-resend gate, and
 * interactionsForSession keeps the full all-phase view for diagnostics/tests.
 */
export function visibleInteractionsForSession(
  list: RemoteInteractionEntry[],
  sessionId: string,
): RemoteInteractionEntry[] {
  const all: RemoteInteractionEntry[] = interactionsForSession(list, sessionId);
  const cards: RemoteInteractionEntry[] = [];
  for (let index = 0; index < all.length; index++) {
    const entry: RemoteInteractionEntry = all[index];
    if (entry.phase === 'cancelled' || entry.phase === 'submitted') {
      continue;
    }
    cards.push(entry);
  }
  return cards;
}

/**
 * ArkUI ForEach skips regenerating an item whose key is unchanged, even when
 * the item's @Prop fields changed. Every field that can change an interaction
 * card's UI must therefore be part of its render key: eventId + clientId
 * (Host generation) + phase (pending/sending/submitted/error/cancelled/
 * disconnected/unsupported) + acknowledged + retryable + errorCode (plus kind
 * and diagnostic text for completeness).
 */
export function interactionCardRenderKey(entry: RemoteInteractionEntry): string {
  return JSON.stringify([
    entry.eventId,
    entry.clientId,
    entry.kind,
    entry.phase,
    entry.acknowledged,
    entry.retryable,
    entry.errorCode,
    entry.errorText,
    entry.deadlineAt,
    entry.timerKind,
    entry.timerState,
    entry.continuedCallId,
  ]);
}

/**
 * Records-dependent part of an approval card's render key. The approval
 * target is correlated lazily from the loaded session history, so loading a
 * matching tool/call (or the target changing) must rebuild the card too.
 * Question / unsupported cards are unaffected by history and return ''.
 */
export function interactionCardTargetRenderKey(
  entry: RemoteInteractionEntry,
  records: SessionEventRecord[],
): string {
  if (entry.kind !== 'approval' || entry.approval === null) {
    return '';
  }
  const request: RemoteApprovalRequest = entry.approval;
  if (request.callId.length === 0) {
    return 'no-call-id';
  }
  const target: ApprovalTarget | null = approvalTargetFromRecords(records, request.callId);
  if (target === null) {
    return 'no-target';
  }
  if (!target.hasTarget) {
    return 'no-command:' + target.toolName;
  }
  return 'target:' + target.toolName + ':' + target.command;
}

// ---------------------------------------------------------------------------
// P2-05 timed waits, blocking timeouts, and continued user questions
// ---------------------------------------------------------------------------

export interface InteractionTimerFrame {
  /** remaining | held */
  readonly kind: string;
  readonly remainingMs: number;
}

interface RemainingMsDto {
  remainingMs?: number;
}

interface HeldDto {
  held?: boolean;
}

/**
 * Parse one `userQuestions/attachWait` or `watchTimeout` item. `attachWait`
 * only yields `{remainingMs}`; `watchTimeout` also yields `{held:true}` after
 * someone permanently held the blocking deadline. Anything else is malformed.
 */
export function parseTimeoutFrame(raw: Object | null | undefined): InteractionTimerFrame | null {
  if (!isPlainRecord(raw)) {
    return null;
  }
  const value: Object = raw as Object;
  if (exactKeys(value, ['remainingMs'])) {
    const dto: RemainingMsDto = raw as RemainingMsDto;
    if (typeof dto.remainingMs !== 'number' || !Number.isFinite(dto.remainingMs)
      || dto.remainingMs < 0) {
      return null;
    }
    return { kind: 'remaining', remainingMs: dto.remainingMs as number };
  }
  if (exactKeys(value, ['held'])) {
    const dto: HeldDto = raw as HeldDto;
    if (dto.held === true) {
      return { kind: 'held', remainingMs: 0 };
    }
  }
  return null;
}

export function parseRemainingMs(raw: Object | null | undefined): number | null {
  const frame: InteractionTimerFrame | null = parseTimeoutFrame(raw);
  if (frame === null || frame.kind !== 'remaining') {
    return null;
  }
  return frame.remainingMs;
}

/** Convert the first Host `remainingMs` frame to a local Date.now() deadline. */
export function interactionDeadlineFrom(remainingMs: number, now: number): number {
  if (!Number.isFinite(remainingMs) || remainingMs < 0 || !Number.isFinite(now)) {
    return now;
  }
  return now + remainingMs;
}

export function interactionRemainingMs(deadlineAt: number, now: number): number {
  if (deadlineAt <= 0 || now >= deadlineAt) {
    return 0;
  }
  return deadlineAt - now;
}

export function formatInteractionRemaining(remainingMs: number): string {
  const totalSeconds: number = Math.max(0, Math.ceil(remainingMs / 1000));
  const hours: number = Math.floor(totalSeconds / 3600);
  const minutes: number = Math.floor((totalSeconds % 3600) / 60);
  const seconds: number = totalSeconds % 60;
  if (hours > 0) {
    return hours.toString() + ' 小时 ' + minutes.toString() + ' 分 ' + seconds.toString() + ' 秒';
  }
  if (minutes > 0) {
    const padded: string = seconds < 10 ? '0' + seconds.toString() : seconds.toString();
    return minutes.toString() + ' 分 ' + padded + ' 秒';
  }
  return totalSeconds.toString() + ' 秒';
}

export interface UserQuestionsProjectionActiveRow {
  readonly callId: string;
  /** open | continued */
  readonly state: string;
  readonly questions: RemoteQuestionItem[];
}

export interface UserQuestionsProjectionSettledRow {
  readonly callId: string;
  readonly answers: RemoteQuestionAnswerItem[];
}

export interface UserQuestionsProjectionView {
  readonly active: UserQuestionsProjectionActiveRow[];
  readonly settled: UserQuestionsProjectionSettledRow[];
}

interface UserQuestionsProjectionActiveDto {
  callId?: string;
  state?: string;
  questions?: Object[];
}

interface UserQuestionsProjectionSettledDto {
  callId?: string;
  answers?: Object[];
}

interface UserQuestionsProjectionDto {
  active?: Object[];
  settled?: Object[];
}

interface ProjectionAnswerDto {
  id?: string;
  selected?: Object[];
  custom?: string;
}

interface UserQuestionsProjectionValueDto {
  kind?: string;
  asOfSeq?: number;
  values?: Object;
}

interface ProjectionValuesDto {
  userQuestions?: Object;
}

function parseProjectionAnswerItem(raw: Object | null | undefined): RemoteQuestionAnswerItem | null {
  if (!isPlainRecord(raw)) {
    return null;
  }
  const value: Object = raw as Object;
  if (!onlyKeys(value, ['id', 'selected', 'custom'])) {
    return null;
  }
  const dto: ProjectionAnswerDto = raw as ProjectionAnswerDto;
  if (!isNonEmptyString(dto.id) || !Array.isArray(dto.selected)) {
    return null;
  }
  const selectedRows: Object[] = dto.selected as Object[];
  const selected: string[] = [];
  for (let index = 0; index < selectedRows.length; index++) {
    if (typeof selectedRows[index] !== 'string') {
      return null;
    }
    selected.push(selectedRows[index] as string);
  }
  if (hasOwn(value, 'custom')) {
    if (typeof dto.custom !== 'string') {
      return null;
    }
    return { id: dto.id as string, selected: selected, custom: dto.custom as string };
  }
  return { id: dto.id as string, selected: selected };
}

/**
 * Strictly parse the `values.userQuestions` projection view:
 * `{active:[{callId,questions,state}], settled:[{callId,answers}]}`.
 * Projection questions carry NO `detail` (and no intent): absent stays absent
 * (hasDetail=false, detail=''), options/header/multiSelect are preserved.
 */
export function parseUserQuestionsProjection(raw: Object | null | undefined): UserQuestionsProjectionView | null {
  if (!isPlainRecord(raw)) {
    return null;
  }
  const value: Object = raw as Object;
  if (!onlyKeys(value, ['active', 'settled'])) {
    return null;
  }
  const dto: UserQuestionsProjectionDto = raw as UserQuestionsProjectionDto;
  if (!Array.isArray(dto.active) || !Array.isArray(dto.settled)) {
    return null;
  }
  const activeRows: Object[] = dto.active as Object[];
  const active: UserQuestionsProjectionActiveRow[] = [];
  const activeCallIds: string[] = [];
  for (let index = 0; index < activeRows.length; index++) {
    const row: Object | null = activeRows[index] as Object | null;
    if (!isPlainRecord(row)) {
      return null;
    }
    if (!onlyKeys(row as Object, ['callId', 'questions', 'state'])) {
      return null;
    }
    const rowDto: UserQuestionsProjectionActiveDto = row as UserQuestionsProjectionActiveDto;
    if (!isNonEmptyString(rowDto.callId)
      || (rowDto.state !== 'open' && rowDto.state !== 'continued')
      || !Array.isArray(rowDto.questions) || rowDto.questions.length === 0) {
      return null;
    }
    for (let other = 0; other < activeCallIds.length; other++) {
      if (activeCallIds[other] === rowDto.callId) {
        return null;
      }
    }
    activeCallIds.push(rowDto.callId as string);
    const questionRows: Object[] = rowDto.questions as Object[];
    const questions: RemoteQuestionItem[] = [];
    const questionIds: string[] = [];
    for (let q = 0; q < questionRows.length; q++) {
      const question: RemoteQuestionItem | null = parseQuestionItem(questionRows[q]);
      if (question === null) {
        return null;
      }
      for (let other = 0; other < questionIds.length; other++) {
        if (questionIds[other] === question.id) {
          return null;
        }
      }
      questionIds.push(question.id);
      questions.push(question);
    }
    active.push({
      callId: rowDto.callId as string,
      state: rowDto.state as string,
      questions: questions,
    });
  }
  const settledRows: Object[] = dto.settled as Object[];
  const settled: UserQuestionsProjectionSettledRow[] = [];
  for (let index = 0; index < settledRows.length; index++) {
    const row: Object | null = settledRows[index] as Object | null;
    if (!isPlainRecord(row) || !onlyKeys(row as Object, ['callId', 'answers'])) {
      return null;
    }
    const rowDto: UserQuestionsProjectionSettledDto = row as UserQuestionsProjectionSettledDto;
    if (!isNonEmptyString(rowDto.callId) || !Array.isArray(rowDto.answers)) {
      return null;
    }
    const answerRows: Object[] = rowDto.answers as Object[];
    const answers: RemoteQuestionAnswerItem[] = [];
    for (let a = 0; a < answerRows.length; a++) {
      const answer: RemoteQuestionAnswerItem | null = parseProjectionAnswerItem(answerRows[a]);
      if (answer === null) {
        return null;
      }
      answers.push(answer);
    }
    settled.push({ callId: rowDto.callId as string, answers: answers });
  }
  return { active: active, settled: settled };
}

export interface UserQuestionsProjectionRead {
  /** sequenced | migration-required | absent | invalid */
  readonly kind: string;
  readonly view: UserQuestionsProjectionView | null;
  readonly asOfSeq: number;
}

/**
 * Parse one `session/projections` unary value. `sequenced` is the only
 * authoritative baseline: a missing `userQuestions` key means the capability
 * is absent at this cut (empty view). `migration-required`, null and malformed
 * values are NOT authoritative and must never clear existing continued cards.
 */
export function readUserQuestionsProjectionValue(raw: Object | null | undefined): UserQuestionsProjectionRead {
  if (raw === null || raw === undefined) {
    return { kind: 'absent', view: null, asOfSeq: -1 };
  }
  if (!isPlainRecord(raw)) {
    return { kind: 'invalid', view: null, asOfSeq: -1 };
  }
  const value: Object = raw as Object;
  const dto: UserQuestionsProjectionValueDto = raw as UserQuestionsProjectionValueDto;
  if (!isNonEmptyString(dto.kind)) {
    return { kind: 'invalid', view: null, asOfSeq: -1 };
  }
  if (dto.kind === 'migration-required') {
    if (!onlyKeys(value, ['kind', 'values']) || !isPlainRecord(dto.values)) {
      return { kind: 'invalid', view: null, asOfSeq: -1 };
    }
    return { kind: 'migration-required', view: null, asOfSeq: -1 };
  }
  if (dto.kind !== 'sequenced') {
    return { kind: 'absent', view: null, asOfSeq: -1 };
  }
  if (!onlyKeys(value, ['kind', 'asOfSeq', 'values'])
    || typeof dto.asOfSeq !== 'number' || !Number.isFinite(dto.asOfSeq)
    || !isPlainRecord(dto.values)) {
    return { kind: 'invalid', view: null, asOfSeq: -1 };
  }
  const values: Object = dto.values as Object;
  if (!hasOwn(values, 'userQuestions')) {
    return { kind: 'sequenced', view: { active: [], settled: [] }, asOfSeq: dto.asOfSeq as number };
  }
  const valuesDto: ProjectionValuesDto = dto.values as ProjectionValuesDto;
  const view: UserQuestionsProjectionView | null = parseUserQuestionsProjection(valuesDto.userQuestions);
  if (view === null) {
    return { kind: 'invalid', view: null, asOfSeq: -1 };
  }
  return { kind: 'sequenced', view: view, asOfSeq: dto.asOfSeq as number };
}

export interface ContinuedQuestionEntry {
  readonly callId: string;
  readonly agentId: string;
  readonly questions: RemoteQuestionItem[];
  /** ready | sending | queued | unavailable | error */
  readonly phase: string;
  readonly note: string;
  readonly retryable: boolean;
  readonly order: number;
}

export const EMPTY_CONTINUED_QUESTION: ContinuedQuestionEntry = {
  callId: '',
  agentId: '',
  questions: [],
  phase: 'ready',
  note: '',
  retryable: false,
  order: 0,
};

export function findContinuedQuestion(
  list: ContinuedQuestionEntry[],
  callId: string,
): ContinuedQuestionEntry | null {
  for (let index = 0; index < list.length; index++) {
    if (list[index].callId === callId) {
      return list[index];
    }
  }
  return null;
}

/**
 * Rebuild continued question cards from an authoritative projection view.
 * Only `active[].state === 'continued'` becomes a card (`open` is handled by
 * the live `$events` card). Cards whose callId disappears (settled or removed)
 * are dropped. `sending`/`queued` UI state survives while the projection still
 * lists the callId; after an error/unavailable state a fresh read makes the
 * card answerable again (with the prior note kept for context). A null view
 * means "unknown" and keeps the previous list unchanged.
 */
export function reconcileContinuedQuestions(
  prev: ContinuedQuestionEntry[],
  view: UserQuestionsProjectionView | null,
  agentId: string,
): ContinuedQuestionEntry[] {
  if (view === null) {
    return prev.slice();
  }
  const next: ContinuedQuestionEntry[] = [];
  let nextOrder: number = prev.length;
  for (let index = 0; index < view.active.length; index++) {
    const row: UserQuestionsProjectionActiveRow = view.active[index];
    if (row.state !== 'continued') {
      continue;
    }
    let kept: ContinuedQuestionEntry | null = null;
    for (let other = 0; other < prev.length; other++) {
      if (prev[other].agentId === agentId && prev[other].callId === row.callId) {
        kept = prev[other];
        break;
      }
    }
    if (kept === null) {
      next.push({
        callId: row.callId,
        agentId: agentId,
        questions: row.questions.slice(),
        phase: 'ready',
        note: '',
        retryable: false,
        order: nextOrder,
      });
      nextOrder += 1;
      continue;
    }
    let phase: string = 'ready';
    let note: string = '';
    let retryable: boolean = false;
    if (kept.phase === 'sending' || kept.phase === 'queued') {
      phase = kept.phase;
      note = kept.note;
      retryable = kept.retryable;
    } else if (kept.note.length > 0) {
      note = kept.note;
    }
    next.push({
      callId: row.callId,
      agentId: agentId,
      questions: row.questions.slice(),
      phase: phase,
      note: note,
      retryable: retryable,
      order: kept.order,
    });
  }
  return next;
}

/** Update one projected continued card's local UI state (manual actions only). */
export function updateContinuedQuestion(
  list: ContinuedQuestionEntry[],
  callId: string,
  phase: string,
  note: string,
  retryable: boolean,
): ContinuedQuestionEntry[] {
  for (let index = 0; index < list.length; index++) {
    const entry: ContinuedQuestionEntry = list[index];
    if (entry.callId !== callId) {
      continue;
    }
    if (entry.phase === phase && entry.note === note && entry.retryable === retryable) {
      return list;
    }
    const copy: ContinuedQuestionEntry[] = list.slice();
    copy[index] = {
      callId: entry.callId,
      agentId: entry.agentId,
      questions: entry.questions,
      phase: phase,
      note: note,
      retryable: retryable,
      order: entry.order,
    };
    return copy;
  }
  return list;
}

/**
 * View model adapter: render one projection-derived continued question through
 * the same QuestionPromptCard as live questions without ever pretending it is
 * an `$events` delivery (`continuedCallId` routes submit to
 * `userQuestions/answer`; `clientId` is the synthetic marker `continued`).
 */
export function continuedQuestionToInteractionEntry(entry: ContinuedQuestionEntry): RemoteInteractionEntry {
  let phase: string = 'pending';
  if (entry.phase === 'sending') {
    phase = 'sending';
  } else if (entry.phase === 'queued') {
    phase = 'queued';
  } else if (entry.phase === 'unavailable') {
    phase = 'unavailable';
  } else if (entry.phase === 'error') {
    phase = 'error';
  }
  return {
    eventId: 'continued:' + entry.callId,
    event: 'userQuestions/continued',
    kind: 'questions',
    agentId: entry.agentId,
    clientId: 'continued',
    approval: null,
    questions: { questions: entry.questions, wait: null, timeout: null },
    unsupportedReason: '',
    phase: phase,
    errorText: entry.note,
    errorCode: '',
    retryable: entry.retryable,
    acknowledged: false,
    receivedAt: 0,
    order: entry.order,
    deadlineAt: 0,
    timerKind: 'none',
    timerState: 'none',
    continuedCallId: entry.callId,
  };
}

/** The wait.callId of a live question entry ('' when it has no `wait`). */
export function interactionWaitCallId(entry: RemoteInteractionEntry): string {
  if (entry.kind !== 'questions' || entry.questions === null || entry.questions.wait === null) {
    return '';
  }
  return entry.questions.wait.callId;
}

export function interactionTimeoutId(entry: RemoteInteractionEntry): string {
  if (entry.kind !== 'questions' || entry.questions === null || entry.questions.timeout === null) {
    return '';
  }
  return entry.questions.timeout.id;
}

/** Write the local timer fields of one entry without touching its phase. */
export function setInteractionTimer(
  list: RemoteInteractionEntry[],
  eventId: string,
  timerKind: string,
  timerState: string,
  deadlineAt: number,
): RemoteInteractionEntry[] {
  for (let index = 0; index < list.length; index++) {
    const entry: RemoteInteractionEntry = list[index];
    if (entry.eventId !== eventId) {
      continue;
    }
    if (entry.timerKind === timerKind && entry.timerState === timerState
      && entry.deadlineAt === deadlineAt) {
      return list;
    }
    const copy: RemoteInteractionEntry[] = list.slice();
    copy[index] = {
      eventId: entry.eventId,
      event: entry.event,
      kind: entry.kind,
      agentId: entry.agentId,
      clientId: entry.clientId,
      approval: entry.approval,
      questions: entry.questions,
      unsupportedReason: entry.unsupportedReason,
      phase: entry.phase,
      errorText: entry.errorText,
      errorCode: entry.errorCode,
      retryable: entry.retryable,
      acknowledged: entry.acknowledged,
      receivedAt: entry.receivedAt,
      order: entry.order,
      deadlineAt: deadlineAt,
      timerKind: timerKind,
      timerState: timerState,
      continuedCallId: entry.continuedCallId,
    };
    return copy;
  }
  return list;
}

/** Clear every local timer (used when a channel/session scope ends). */
export function clearAllInteractionTimers(list: RemoteInteractionEntry[]): RemoteInteractionEntry[] {
  let next: RemoteInteractionEntry[] = list;
  for (let index = 0; index < list.length; index++) {
    const entry: RemoteInteractionEntry = list[index];
    if (entry.timerKind !== 'none' || entry.timerState !== 'none' || entry.deadlineAt !== 0) {
      next = setInteractionTimer(next, entry.eventId, 'none', 'none', 0);
    }
  }
  return next;
}

/**
 * The user began answering a timed (`wait.timed`) question: freeze only its
 * LOCAL deadline while keeping the live `attachWait` claim (and therefore the
 * Host-side pause) completely untouched. Only pending wait cards in the
 * opening/active phase may engage; sending/submitted/cancelled/expired and
 * every `timeout` observer are left exactly as they are. A deadline already
 * reached at `now` is not revived: return the same list so the caller can run
 * the normal expiry path instead.
 */
export function engageInteractionDeadline(
  list: RemoteInteractionEntry[],
  eventId: string,
  now: number,
): RemoteInteractionEntry[] {
  for (let index = 0; index < list.length; index++) {
    const entry: RemoteInteractionEntry = list[index];
    if (entry.eventId !== eventId) {
      continue;
    }
    if (entry.kind !== 'questions' || entry.phase !== 'pending' || entry.timerKind !== 'wait') {
      return list;
    }
    if (entry.timerState !== 'opening' && entry.timerState !== 'active') {
      return list;
    }
    if (entry.timerState === 'active' && entry.deadlineAt > 0 && entry.deadlineAt <= now) {
      return list;
    }
    return setInteractionTimer(list, eventId, 'wait', 'engaged', 0);
  }
  return list;
}

/**
 * A continued projection was settled/removed (or its history scope ended).
 * Drop the closed live card that represented the same wait callId so it
 * cannot reappear after the continued card is gone. Pending/sending live
 * cards stay answerable through the ordinary `$events/result` path.
 */
export function dropClosedWaitInteractions(
  list: RemoteInteractionEntry[],
  callIds: string[],
): RemoteInteractionEntry[] {
  if (callIds.length === 0) {
    return list;
  }
  let changed: boolean = false;
  const out: RemoteInteractionEntry[] = [];
  for (let index = 0; index < list.length; index++) {
    const entry: RemoteInteractionEntry = list[index];
    const callId: string = interactionWaitCallId(entry);
    if (callId.length > 0 && callIds.indexOf(callId) >= 0
      && entry.kind === 'questions' && entry.phase !== 'pending' && entry.phase !== 'sending') {
      changed = true;
      continue;
    }
    out.push(entry);
  }
  return changed ? out : list;
}

/** Empty placeholder entry for ArkUI @Prop initializers (never rendered). */
export const EMPTY_INTERACTION: RemoteInteractionEntry = {
  eventId: '',
  event: '',
  kind: 'unsupported',
  agentId: '',
  clientId: '',
  approval: null,
  questions: null,
  unsupportedReason: '',
  phase: 'unsupported',
  errorText: '',
  errorCode: '',
  retryable: false,
  acknowledged: false,
  receivedAt: 0,
  order: 0,
  deadlineAt: 0,
  timerKind: 'none',
  timerState: 'none',
  continuedCallId: '',
};
