import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  APPROVAL_ALLOWED_ONCE,
  APPROVAL_REJECTED,
  APPROVAL_REQUEST_EVENT,
  EMPTY_INTERACTION,
  INTERACTION_CANCELLED_TEXT,
  INTERACTION_DISCONNECTED_TEXT,
  INTERACTION_MISSING_TARGET_TEXT,
  INTERACTION_SUBMITTED_TEXT,
  INTERACTION_UNSUPPORTED_TEXT,
  REMOTE_EVENTS_ENDPOINT,
  REMOTE_EVENT_RESULT_ENDPOINT,
  USER_QUESTIONS_REQUEST_EVENT,
  USER_QUESTIONS_TIMED_OUT_CODE,
  USER_QUESTIONS_TIMED_OUT_ERROR_NAME,
  USER_QUESTIONS_TIMED_OUT_MESSAGE,
  applyInteractionCancel,
  approvalCommandOf,
  approvalDisplayText,
  approvalIntentLabels,
  approvalTargetFromRecords,
  approvalTitle,
  buildApprovalOutcome,
  buildApprovalResultArgs,
  buildQuestionResultArgs,
  buildQuestionTimeoutOutcome,
  buildRemoteEventResult,
  buildRemoteEventResultArgs,
  canSubmitInteraction,
  classifyRemoteEventResult,
  clearAllInteractionTimers,
  continuedQuestionToInteractionEntry,
  countOpenInteractions,
  countOtherOpenInteractions,
  describeRemoteEventsStreamError,
  dropClosedWaitInteractions,
  emptyQuestionDraft,
  encodeQuestionAnswer,
  engageInteractionDeadline,
  formatInteractionRemaining,
  findInteraction,
  findContinuedQuestion,
  interactionDeadlineFrom,
  interactionCardRenderKey,
  interactionCardTargetRenderKey,
  interactionRemainingMs,
  interactionTimeoutId,
  interactionWaitCallId,
  interactionsForSession,
  visibleInteractionsForSession,
  isApprovalIntentLabel,
  isApprovalIntentQuestion,
  isApprovalTargetConfirmed,
  isInteractionOpen,
  isQuestionAnswerValid,
  isQuestionComplete,
  isValidApprovalDecision,
  markInteractionError,
  markInteractionSending,
  markInteractionSubmitted,
  markInteractionsDisconnected,
  parseApprovalRequest,
  parseQuestionRequest,
  parseRemoteEventValue,
  parseRemainingMs,
  parseTimeoutFrame,
  parseUserQuestionsProjection,
  pickLocalizedText,
  readUserQuestionsProjectionValue,
  reconcileContinuedQuestions,
  setInteractionTimer,
  updateContinuedQuestion,
  upsertInteraction,
} from '../../app/entry/src/main/ets/core/protocol/interactions.ts';
import type {
  ContinuedQuestionEntry,
  RemoteEventWaterfall,
  RemoteInteractionEntry,
  RemoteQuestionItem,
  RemoteQuestionOption,
  RemoteQuestionRequest,
  UserQuestionsProjectionView,
} from '../../app/entry/src/main/ets/core/protocol/interactions.ts';
import type { SessionEventRecord } from '../../app/entry/src/main/ets/core/protocol/history.ts';
import { buildMuxOpen, parseMuxServerFrame } from '../../app/entry/src/main/ets/core/protocol/mux.ts';

const WORKSPACE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PAGE_PATH = join(WORKSPACE_ROOT, 'app', 'entry', 'src', 'main', 'ets', 'workspace', 'NativeWorkspacePage.ets');
const VIEW_PATH = join(WORKSPACE_ROOT, 'app', 'entry', 'src', 'main', 'ets', 'components', 'InteractionPromptView.ets');
const PAGE = readFileSync(PAGE_PATH, 'utf8');
const VIEW = readFileSync(VIEW_PATH, 'utf8');
const MODULE_TEXT = readFileSync(
  join(WORKSPACE_ROOT, 'app', 'entry', 'src', 'main', 'ets', 'core', 'protocol', 'interactions.ts'), 'utf8');

// ---------------------------------------------------------------------------
// Fixtures (synthetic, no real credentials or paths)
// ---------------------------------------------------------------------------

function readyFrame(clientId: string = 'client-1'): Object {
  return { type: 'ready', clientId, host: { home: 'C:\\Users\\example' } };
}

function approvalWaterfall(overrides: Record<string, Object> = {}): Record<string, Object> {
  const request: Record<string, Object> = {
    toolName: 'pwsh',
    callId: 'call_1',
    reason: 'escalate sandbox to workspace-write: write the test file',
    displayReason: {
      en: 'Allow this operation with workspace-write permissions: write the test file',
      zh: '允许本次操作使用 workspace-write 权限：write the test file',
    },
  };
  const frame: Record<string, Object> = {
    type: 'waterfall',
    event: APPROVAL_REQUEST_EVENT,
    eventId: 'evt-approval-1',
    agentId: 'session-1',
    request,
  };
  for (const key of Object.keys(overrides)) {
    if (key === 'request') {
      frame.request = overrides[key];
    } else {
      frame[key] = overrides[key];
    }
  }
  return frame;
}

function questionItem(overrides: Record<string, Object> = {}): Record<string, Object> {
  const item: Record<string, Object> = {
    id: 'q1',
    question: '是否继续？',
    options: [{ label: '继续' }, { label: '停止' }],
  };
  for (const key of Object.keys(overrides)) {
    item[key] = overrides[key];
  }
  return item;
}

function questionsWaterfall(
  questions: Object[],
  extra: Record<string, Object> = {},
  overrides: Record<string, Object> = {},
): Record<string, Object> {
  const request: Record<string, Object> = { questions };
  for (const key of Object.keys(extra)) {
    request[key] = extra[key];
  }
  const frame: Record<string, Object> = {
    type: 'waterfall',
    event: USER_QUESTIONS_REQUEST_EVENT,
    eventId: 'evt-question-1',
    agentId: 'session-1',
    request,
  };
  for (const key of Object.keys(overrides)) {
    frame[key] = overrides[key];
  }
  return frame;
}

function eventRecord(seq: number, type: string, data: Object | null): SessionEventRecord {
  return {
    type, seq, time: 1700000000000 + seq, ignorable: false,
    isAppendSurface: false, isReplacementSurface: false, data,
  };
}

function toolCallRecord(seq: number, callId: string, name: string, argsRaw: string): SessionEventRecord {
  return eventRecord(seq, 'tool/call', { callId, name, arguments: argsRaw });
}

function parsedWaterfall(frame: Object): RemoteEventWaterfall {
  const parsed = parseRemoteEventValue(frame);
  assert.equal(parsed.ok, true, parsed.problem);
  assert.equal(parsed.kind, 'waterfall');
  assert.ok(parsed.waterfall);
  return parsed.waterfall!;
}

function parsedRequest(questions: Object[], extra: Record<string, Object> = {}): RemoteQuestionRequest {
  const parsed = parseQuestionRequest({ questions, ...extra } as Object);
  assert.ok(parsed, 'question request should parse');
  return parsed!;
}

function questionOf(parsed: RemoteQuestionRequest, id: string): RemoteQuestionItem {
  return parsed.questions.find((q) => q.id === id)!;
}

function entryFor(frame: Object, clientId: string = 'client-1', now: number = 1000, order: number = 1): RemoteInteractionEntry {
  const waterfall = parsedWaterfall(frame);
  const list = upsertInteraction([], waterfall, clientId, now, order);
  assert.equal(list.length, 1);
  return list[0];
}

// ---------------------------------------------------------------------------
// Wire constants and mux open
// ---------------------------------------------------------------------------

test('$events constants and mux open frame use exact endpoint and empty payload.args', () => {
  assert.equal(REMOTE_EVENTS_ENDPOINT, '$events');
  assert.equal(REMOTE_EVENT_RESULT_ENDPOINT, '$events/result');
  assert.equal(APPROVAL_REQUEST_EVENT, 'approval/request');
  assert.equal(USER_QUESTIONS_REQUEST_EVENT, 'user-questions/request');

  const text = buildMuxOpen('ev-1', REMOTE_EVENTS_ENDPOINT, {});
  const decoded = JSON.parse(text) as Record<string, Object>;
  assert.deepEqual(Object.keys(decoded).sort(), ['endpoint', 'payload', 'streamId', 'type']);
  assert.equal(decoded.type, 'open');
  assert.equal(decoded.endpoint, '$events');
  assert.deepEqual(decoded.payload, { args: {} });
  assert.equal(text.includes('"args":{}'), true);
  assert.deepEqual(Object.keys((decoded.payload as Record<string, Object>).args as Object), []);
});

test('mux parser accepts the item frame wrapping a ready value', () => {
  const text = JSON.stringify({ type: 'item', streamId: 'ev-1', value: readyFrame() });
  const frame = parseMuxServerFrame(text);
  assert.equal(frame.ok, true);
  assert.equal(frame.frame!.type, 'item');
  const parsed = parseRemoteEventValue(frame.frame!.value);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.kind, 'ready');
  assert.equal(parsed.ready!.clientId, 'client-1');
});

// ---------------------------------------------------------------------------
// ready / emit / cancel strict parsing
// ---------------------------------------------------------------------------

test('parse ready: valid, host.home validated and never retained', () => {
  const parsed = parseRemoteEventValue(readyFrame('client-7'));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.kind, 'ready');
  assert.deepEqual(parsed.ready, { clientId: 'client-7' });
  assert.equal(JSON.stringify(parsed).includes('example'), false);
  assert.equal(JSON.stringify(parsed).includes('home'), false);
  assert.equal(Object.keys(parsed.ready as Object).join(','), 'clientId');
  assert.equal(parsed.emit, null);
  assert.equal(parsed.waterfall, null);
  assert.equal(parsed.cancel, null);
});

test('parse ready rejects bad shapes (missing/extra keys, bad host, empty clientId)', () => {
  assert.equal(parseRemoteEventValue({ type: 'ready', clientId: 'c', host: {} }).ok, false);
  assert.equal(parseRemoteEventValue({ type: 'ready', clientId: 'c' }).ok, false);
  assert.equal(parseRemoteEventValue({ type: 'ready', clientId: '', host: { home: 'x' } }).ok, false);
  assert.equal(parseRemoteEventValue({ type: 'ready', clientId: 'c', host: { home: 5 } }).ok, false);
  assert.equal(parseRemoteEventValue({ type: 'ready', clientId: 'c', host: { home: 'x', extra: 'y' } }).ok, false);
  assert.equal(parseRemoteEventValue({ type: 'ready', clientId: 'c', host: { home: 'x' }, extra: 1 }).ok, false);
  assert.equal(parseRemoteEventValue({ type: 'ready', clientId: 'c', host: { home: 'x' } }).ok, true);
});

test('parse emit: validates event name and JSON-safe args, never emits content to logs', () => {
  const parsed = parseRemoteEventValue({ type: 'emit', event: 'api-session/activity', args: [{ n: 1 }, 'x', null, true] });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.kind, 'emit');
  assert.equal(parsed.emit!.event, 'api-session/activity');
  assert.equal(parsed.emit!.argCount, 4);
  assert.equal(JSON.stringify(parsed).includes('activity'), true);

  assert.equal(parseRemoteEventValue({ type: 'emit', event: '', args: [] }).ok, false);
  assert.equal(parseRemoteEventValue({ type: 'emit', event: 'x', args: {} }).ok, false);
  assert.equal(parseRemoteEventValue({ type: 'emit', event: 'x', args: 'not-array' }).ok, false);
  assert.equal(parseRemoteEventValue({ type: 'emit', event: 'x', args: [], extra: 1 }).ok, false);
  assert.equal(parseRemoteEventValue({ type: 'emit', event: 'x', args: [undefined] }).ok, false);
  assert.equal(parseRemoteEventValue({ type: 'emit', event: 'x', args: [Number.NaN] }).ok, false);
  assert.equal(parseRemoteEventValue({ type: 'emit', event: 'x', args: [{ nested: [1, { ok: true }] }] }).ok, true);
});

test('parse cancel: exact {type,eventId}, no other keys', () => {
  const parsed = parseRemoteEventValue({ type: 'cancel', eventId: 'evt-9' });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.kind, 'cancel');
  assert.deepEqual(parsed.cancel, { eventId: 'evt-9' });
  assert.equal(parseRemoteEventValue({ type: 'cancel', eventId: '' }).ok, false);
  assert.equal(parseRemoteEventValue({ type: 'cancel', eventId: 'e', extra: 1 }).ok, false);
  assert.equal(parseRemoteEventValue({ type: 'cancel' }).ok, false);
});

test('parse frame rejects non-objects, missing/unknown type and unknown frame kinds', () => {
  assert.equal(parseRemoteEventValue(null).ok, false);
  assert.equal(parseRemoteEventValue(undefined).ok, false);
  assert.equal(parseRemoteEventValue([] as Object).ok, false);
  assert.equal(parseRemoteEventValue({} as Object).ok, false);
  assert.equal(parseRemoteEventValue({ type: 'unknown' } as Object).ok, false);
  assert.equal(parseRemoteEventValue({ type: 7 } as Object).ok, false);
  assert.equal(parseRemoteEventValue('ready' as Object).ok, false);
  // Problem text is payload-free.
  assert.equal(JSON.stringify(parseRemoteEventValue({ type: 'unknown', secret: 'leak' })).includes('leak'), false);
});

// ---------------------------------------------------------------------------
// waterfall + approval/request strict parsing
// ---------------------------------------------------------------------------

test('waterfall approval parses exact request; frame request must not carry agent/signal', () => {
  const frame = approvalWaterfall();
  const parsed = parseRemoteEventValue(frame);
  assert.equal(parsed.ok, true);
  const waterfall = parsed.waterfall!;
  assert.equal(waterfall.kind, 'approval');
  assert.equal(waterfall.event, 'approval/request');
  assert.equal(waterfall.eventId, 'evt-approval-1');
  assert.equal(waterfall.agentId, 'session-1');
  assert.equal(waterfall.approval!.toolName, 'pwsh');
  assert.equal(waterfall.approval!.callId, 'call_1');
  assert.equal(waterfall.approval!.reason.startsWith('escalate'), true);
  assert.equal(waterfall.approval!.displayReason!['zh'].startsWith('允许本次操作'), true);
  assert.equal(waterfall.questions, null);
  assert.equal(waterfall.unsupportedReason, '');

  const withAgent = approvalWaterfall({
    request: { toolName: 'pwsh', callId: 'call_1', agent: { id: 'a' } },
  });
  assert.equal(parseRemoteEventValue(withAgent).ok, false, 'request carrying agent must be rejected');
  const withSignal = approvalWaterfall({
    request: { toolName: 'pwsh', callId: 'call_1', signal: { aborted: false } },
  });
  assert.equal(parseRemoteEventValue(withSignal).ok, false, 'request carrying signal must be rejected');
});

test('waterfall frame exact keys and non-empty ids are enforced', () => {
  assert.equal(parseRemoteEventValue(approvalWaterfall({ eventId: '' })).ok, false);
  assert.equal(parseRemoteEventValue(approvalWaterfall({ agentId: '' })).ok, false);
  assert.equal(parseRemoteEventValue(approvalWaterfall({ event: '' })).ok, false);
  assert.equal(parseRemoteEventValue(approvalWaterfall({ extra: true })).ok, false);
  assert.equal(parseRemoteEventValue(approvalWaterfall({ request: [] as Object })).ok, false);
  assert.equal(parseRemoteEventValue(approvalWaterfall({ request: null as Object })).ok, false);
  // missing agentId/request
  assert.equal(parseRemoteEventValue({ type: 'waterfall', event: 'approval/request', eventId: 'e' }).ok, false);
});

test('approval request is strictly {toolName, callId?, reason?, displayReason?}', () => {
  assert.deepEqual(parseApprovalRequest({ toolName: 'pwsh' }), {
    toolName: 'pwsh', callId: '', reason: '', displayReason: null,
  });
  assert.equal(parseApprovalRequest({ toolName: '' }), null);
  assert.equal(parseApprovalRequest({ toolName: 'pwsh', extra: 'x' }), null);
  assert.equal(parseApprovalRequest({ toolName: 'pwsh', command: 'rm -rf' }), null);
  assert.equal(parseApprovalRequest({ toolName: 'pwsh', callId: '' }), null);
  assert.equal(parseApprovalRequest({ toolName: 'pwsh', callId: 4 }), null);
  assert.equal(parseApprovalRequest({ toolName: 'pwsh', reason: 4 }), null);
  assert.equal(parseApprovalRequest({ toolName: 'pwsh', displayReason: { zh: '没有 en' } }), null);
  assert.equal(parseApprovalRequest({ toolName: 'pwsh', displayReason: { en: 'x', zh: 5 } }), null);
  assert.equal(parseApprovalRequest({ toolName: 'pwsh', displayReason: [] }), null);
  assert.equal(parseApprovalRequest(null), null);
  assert.equal(parseApprovalRequest({ toolName: 'pwsh', displayReason: { en: 'Allow?' } }).displayReason!['en'], 'Allow?');
});

test('malformed known approval request becomes unsupported (never guessed, no default decision)', () => {
  const parsed = parseRemoteEventValue(approvalWaterfall({ request: { toolName: 'pwsh', permissions: ['all'] } }));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.kind, 'waterfall');
  assert.equal(parsed.waterfall!.kind, 'unsupported');
  assert.equal(parsed.waterfall!.approval, null);
  assert.ok(parsed.waterfall!.unsupportedReason.length > 0);
  assert.equal(JSON.stringify(parsed).includes('allowed-once'), false);
});

test('unknown waterfall event names are preserved as unsupported and never answered', () => {
  const parsed = parseRemoteEventValue({
    type: 'waterfall', event: 'custom/foo', eventId: 'e-9', agentId: 's-1', request: { anything: 1 },
  });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.waterfall!.kind, 'unsupported');
  assert.equal(parsed.waterfall!.event, 'custom/foo');
  assert.ok(parsed.waterfall!.unsupportedReason.includes('custom/foo'));
});

// ---------------------------------------------------------------------------
// user-questions/request parsing
// ---------------------------------------------------------------------------

test('question request parses single/multi options+description, optionless and free-text fields', () => {
  const parsed = parseQuestionRequest({
    questions: [
      { id: 'q1', question: '单选？', header: '标题', detail: '说明', options: [{ label: 'A', description: '甲' }, { label: 'B' }] },
      { id: 'q2', question: '多选？', multiSelect: true, options: [{ label: 'X' }, { label: 'Y' }] },
      { id: 'q3', question: '自由文字？' },
    ],
  } as Object)!;
  assert.ok(parsed);
  assert.equal(parsed.questions.length, 3);
  assert.equal(parsed.questions[0].header, '标题');
  assert.equal(parsed.questions[0].detail, '说明');
  assert.equal(parsed.questions[0].multiSelect, false);
  assert.equal(parsed.questions[0].options[0].description, '甲');
  assert.equal(parsed.questions[0].options[1].description, '');
  assert.equal(parsed.questions[1].multiSelect, true);
  assert.equal(parsed.questions[2].hasOptions, false);
  assert.equal(parsed.questions[2].options.length, 0);
  assert.equal(parsed.wait, null);
  assert.equal(parsed.timeout, null);
});

test('question request rejects malformed items, duplicate ids and empty question lists', () => {
  assert.equal(parseQuestionRequest({ questions: [] }), null);
  assert.equal(parseQuestionRequest({ questions: 'x' } as Object), null);
  assert.equal(parseQuestionRequest({ questions: [questionItem({ id: '' })] }), null);
  assert.equal(parseQuestionRequest({ questions: [questionItem({ question: '' })] }), null);
  assert.equal(parseQuestionRequest({ questions: [questionItem(), questionItem()] }), null);
  assert.equal(parseQuestionRequest({ questions: [questionItem({ extra: 1 })] }), null);
  assert.equal(parseQuestionRequest({ questions: [questionItem({ multiSelect: 'yes' })] }), null);
  assert.equal(parseQuestionRequest({ questions: [questionItem({ options: [{ label: '' }] })] }), null);
  assert.equal(parseQuestionRequest({ questions: [questionItem({ options: [{ label: 'A', extra: 1 }] })] }), null);
  assert.equal(parseQuestionRequest({ questions: [questionItem({ options: [{ label: 'A', description: 3 }] })] }), null);
  assert.equal(parseQuestionRequest({ questions: [questionItem({ detail: 4 })] }), null);
  assert.equal(parseQuestionRequest({ questions: [questionItem()], extra: 1 }), null);
});

test('question wait/timeout are mutually exclusive strict shapes', () => {
  const wait = parseQuestionRequest({
    questions: [questionItem()], wait: { callId: 'call_2', timed: true },
  } as Object)!;
  assert.deepEqual(wait.wait, { callId: 'call_2', timed: true });
  assert.equal(wait.timeout, null);
  const timedDefault = parseQuestionRequest({ questions: [questionItem()], wait: { callId: 'call_2' } } as Object)!;
  assert.equal(timedDefault.wait!.timed, false);
  const timeout = parseQuestionRequest({
    questions: [questionItem()], timeout: { id: 'timeout-1' },
  } as Object)!;
  assert.deepEqual(timeout.timeout, { id: 'timeout-1' });
  assert.equal(timeout.wait, null);

  assert.equal(parseQuestionRequest({
    questions: [questionItem()], wait: { callId: 'call_2' }, timeout: { id: 't' },
  } as Object), null);
  assert.equal(parseQuestionRequest({ questions: [questionItem()], wait: {} } as Object), null);
  assert.equal(parseQuestionRequest({ questions: [questionItem()], wait: { callId: 'c', timed: 'yes' } } as Object), null);
  assert.equal(parseQuestionRequest({ questions: [questionItem()], wait: { callId: 'c', extra: 1 } } as Object), null);
  assert.equal(parseQuestionRequest({ questions: [questionItem()], timeout: {} } as Object), null);
  assert.equal(parseQuestionRequest({ questions: [questionItem()], timeout: { id: 't', extra: 1 } } as Object), null);
});

test('approval intent parses action labels/subject/display and validates Host invariants', () => {
  const approvalItem = questionItem({
    id: 'cua-app-access',
    question: 'Allow access?',
    detail: 'scope detail',
    options: [{ label: 'Allow for this session' }, { label: 'Deny' }, { label: 'Always allow' }, { label: 'Always deny' }],
    intent: {
      kind: 'approval',
      approve: 'Allow for this session',
      reject: 'Deny',
      remember: { approve: 'Always allow', reject: 'Always deny' },
      subject: { name: 'DesktopApp', icon: 'https://example.invalid/icon.png' },
      display: {
        question: { en: 'Allow access?', zh: '允许访问？' },
        detail: { en: 'scope detail', zh: '范围说明' },
        approve: { en: 'Allow', zh: '允许' },
      },
    },
  });
  const parsed = parsedRequest([approvalItem]);
  const q = parsed.questions[0];
  assert.equal(isApprovalIntentQuestion(q), true);
  assert.equal(q.intent!.approve, 'Allow for this session');
  assert.equal(q.intent!.reject, 'Deny');
  assert.equal(q.intent!.rememberApprove, 'Always allow');
  assert.equal(q.intent!.rememberReject, 'Always deny');
  assert.equal(q.intent!.hasRemember, true);
  assert.equal(q.intent!.subjectName, 'DesktopApp');
  assert.equal(q.intent!.subjectIcon, 'https://example.invalid/icon.png');
  assert.equal(pickLocalizedText(q.intent!.displayQuestion, 'zh'), '允许访问？');
  assert.equal(pickLocalizedText(q.intent!.displayQuestion, 'fr'), 'Allow access?');
  assert.deepEqual(approvalIntentLabels(q), ['Allow for this session', 'Deny', 'Always allow', 'Always deny']);
  assert.equal(isApprovalIntentLabel(q, 'Deny'), true);
  assert.equal(isApprovalIntentLabel(q, 'deny'), false);

  // Host invariants are enforced: single question, not multiSelect, no wait, detail required, options match labels.
  assert.equal(parseQuestionRequest({ questions: [approvalItem, questionItem({ id: 'q2' })] } as Object), null);
  assert.equal(parseQuestionRequest({ questions: [approvalItem], wait: { callId: 'c' } } as Object), null);
  assert.equal(parseQuestionRequest({
    questions: [{ ...approvalItem, multiSelect: true }],
  } as Object), null);
  assert.equal(parseQuestionRequest({
    questions: [{ ...approvalItem, detail: undefined }],
  } as Object), null);
  assert.equal(parseQuestionRequest({
    questions: [{ ...approvalItem, options: [{ label: 'Allow for this session' }, { label: 'Deny' }] }],
  } as Object), null);
  assert.equal(parseQuestionRequest({
    questions: [{ ...approvalItem, options: [{ label: 'Allow for this session' }, { label: 'Deny' }, { label: 'Always allow' }, { label: 'Other' }] }],
  } as Object), null);
});

test('plan-review and unknown intent kinds keep label-based generic flow; no preselection state exists', () => {
  const planItem = questionItem({
    id: 'plan',
    detail: '# Plan\n- step',
    options: [{ label: 'Approve plan' }, { label: 'Revise' }],
    intent: { kind: 'plan-review', approve: 'Approve plan', callId: 'call_plan' },
  });
  const parsed = parsedRequest([planItem]);
  assert.equal(parsed.questions[0].intent!.kind, 'plan-review');
  assert.equal(parsed.questions[0].intent!.approve, 'Approve plan');
  assert.equal(isApprovalIntentQuestion(parsed.questions[0]), false);
  // detail is required by Host and enforced.
  assert.equal(parseQuestionRequest({
    questions: [{ ...planItem, detail: undefined }],
  } as Object), null);
  assert.equal(parseQuestionRequest({
    questions: [{ ...planItem, options: [{ label: 'Revise' }] }],
  } as Object), null);

  const unknown = parsedRequest([questionItem({
    id: 'u1', intent: { kind: 'future-intent', anything: { nested: true } },
  })]);
  assert.equal(unknown.questions[0].intent!.kind, 'future-intent');
  assert.equal(unknown.questions[0].intent!.known, false);
  assert.equal(isApprovalIntentQuestion(unknown.questions[0]), false);
  assert.equal(unknown.questions[0].intent!.approve, '');

  // intent shapes are still type-checked for the known kinds
  assert.equal(parseQuestionRequest({
    questions: [questionItem({ detail: 'd', options: [{ label: 'A' }], intent: { kind: 'approval', approve: 'A' } })],
  } as Object), null);
  assert.equal(parseQuestionRequest({
    questions: [questionItem({ intent: { kind: 'plan-review', approve: 'A' } })],
  } as Object), null);
});

// ---------------------------------------------------------------------------
// Answer encoding
// ---------------------------------------------------------------------------

test('encodeQuestionAnswer: single option, multi, custom text, skip, multi+custom', () => {
  const req = parsedRequest([
    questionItem({ id: 'single' }),
    questionItem({ id: 'multi', multiSelect: true, options: [{ label: 'A' }, { label: 'B' }, { label: 'C' }] }),
    questionItem({ id: 'text' }),
    questionItem({ id: 'skipped' }),
  ]);
  const qs = req.questions;
  const drafts = [
    { id: 'single', selected: ['继续'], custom: '', skipped: false },
    { id: 'multi', selected: ['A', 'C'], custom: '  再加 B  ', skipped: false },
    { id: 'text', selected: [], custom: '  自定义回答  ', skipped: false },
    { id: 'skipped', selected: ['继续'], custom: 'ignored', skipped: true },
  ];
  const encoded = encodeQuestionAnswer(qs, drafts)!;
  assert.deepEqual(encoded, {
    answers: [
      { id: 'single', selected: ['继续'] },
      { id: 'multi', selected: ['A', 'C'], custom: '再加 B' },
      { id: 'text', selected: [], custom: '自定义回答' },
      { id: 'skipped', selected: [] },
    ],
  });
  assert.equal(Object.prototype.hasOwnProperty.call(encoded.answers[3], 'custom'), false);
  assert.equal(isQuestionAnswerValid(qs, encoded), true);
});

test('encodeQuestionAnswer: answers follow Host question order and each question exactly once', () => {
  const req = parsedRequest([questionItem({ id: 'q1' }), questionItem({ id: 'q2' }), questionItem({ id: 'q3' })]);
  const drafts = [
    { id: 'q3', selected: [], custom: '', skipped: true },
    { id: 'q1', selected: ['继续'], custom: '', skipped: false },
    { id: 'q2', selected: ['停止'], custom: '', skipped: false },
  ];
  const encoded = encodeQuestionAnswer(req.questions, drafts)!;
  assert.deepEqual(encoded.answers.map((a) => a.id), ['q1', 'q2', 'q3']);
  // duplicate draft for the same id is refused rather than guessed
  assert.equal(encodeQuestionAnswer(req.questions, [
    ...drafts, { id: 'q1', selected: ['停止'], custom: '', skipped: false },
  ]), null);
  // extra drafts for unknown ids are ignored (each Host question still once)
  assert.equal(encodeQuestionAnswer(req.questions, [
    ...drafts, { id: 'not-a-host-question', selected: ['x'], custom: '', skipped: false },
  ])!.answers.length, 3);
});

test('encodeQuestionAnswer returns null unless every question is explicitly decided', () => {
  const req = parsedRequest([questionItem({ id: 'q1' }), questionItem({ id: 'q2' })]);
  const complete = { id: 'q1', selected: ['继续'], custom: '', skipped: false };
  assert.equal(encodeQuestionAnswer(req.questions, []), null);
  assert.equal(encodeQuestionAnswer(req.questions, [complete]), null);
  assert.equal(encodeQuestionAnswer(req.questions, [
    complete, { id: 'q2', selected: [], custom: '  ', skipped: false },
  ]), null);
  // unselected single option is not a "skip" by itself
  assert.equal(isQuestionComplete(req.questions[0], emptyQuestionDraft('q1')), false);
  // unknown option labels are never sent
  assert.equal(encodeQuestionAnswer(req.questions, [
    complete, { id: 'q2', selected: ['不存在'], custom: '', skipped: false },
  ]), null);
  // single-select never sends two labels
  assert.equal(encodeQuestionAnswer(req.questions, [
    { id: 'q1', selected: ['继续', '停止'], custom: '', skipped: false },
    { id: 'q2', selected: ['继续'], custom: '', skipped: false },
  ]), null);
  // wrong id does not satisfy the question
  assert.equal(isQuestionComplete(req.questions[1], complete), false);
  assert.equal(encodeQuestionAnswer([], []), null);
});

test('single-select custom text replaces option selection (selected:[] + custom)', () => {
  const req = parsedRequest([questionItem({ id: 'q1' })]);
  const q = req.questions[0];
  // For single-select, explicit custom text outranks any stale selection.
  const encoded = encodeQuestionAnswer([q], [{ id: 'q1', selected: ['继续'], custom: ' 其他 ', skipped: false }])!;
  assert.deepEqual(encoded.answers[0], { id: 'q1', selected: [], custom: '其他' });
  assert.equal(isQuestionAnswerValid([q], { answers: [{ id: 'q1', selected: ['继续'], custom: '其他' }] }), false);
});

test('approval-intent answers only use Host action labels and never custom/skip', () => {
  const item = questionItem({
    id: 'cua-app-access',
    detail: 'scope detail',
    options: [
      { label: 'Allow for this session' }, { label: 'Deny' },
      { label: 'Always allow' }, { label: 'Always deny' },
    ],
    intent: {
      kind: 'approval', approve: 'Allow for this session', reject: 'Deny',
      remember: { approve: 'Always allow', reject: 'Always deny' },
    },
  });
  const req = parsedRequest([item]);
  const q = req.questions[0];
  assert.equal(isQuestionComplete(q, { id: 'cua-app-access', selected: ['Deny'], custom: '', skipped: false }), true);
  const allow = encodeQuestionAnswer([q], [{ id: 'cua-app-access', selected: ['Allow for this session'], custom: '', skipped: false }])!;
  assert.deepEqual(allow.answers[0], { id: 'cua-app-access', selected: ['Allow for this session'] });
  const remember = encodeQuestionAnswer([q], [{ id: 'cua-app-access', selected: ['Always deny'], custom: '', skipped: false }])!;
  assert.deepEqual(remember.answers[0], { id: 'cua-app-access', selected: ['Always deny'] });
  // no preselection / no default: empty is incomplete
  assert.equal(isQuestionComplete(q, emptyQuestionDraft('cua-app-access')), false);
  // custom text is refused for permission intents
  assert.equal(isQuestionComplete(q, { id: 'cua-app-access', selected: ['Deny'], custom: 'x', skipped: false }), false);
  assert.equal(encodeQuestionAnswer([q], [{ id: 'cua-app-access', selected: ['Deny'], custom: 'x', skipped: false }]), null);
  // skip is refused for permission intents
  assert.equal(isQuestionComplete(q, { id: 'cua-app-access', selected: [], custom: '', skipped: true }), false);
  assert.equal(encodeQuestionAnswer([q], [{ id: 'cua-app-access', selected: [], custom: '', skipped: true }]), null);
  // arbitrary label outside Host action labels is refused even though it is an offered option
  assert.equal(isQuestionComplete(q, { id: 'cua-app-access', selected: ['Other'], custom: '', skipped: false }), false);
  // custom is never emitted
  assert.equal(isQuestionAnswerValid([q], { answers: [{ id: 'cua-app-access', selected: ['Deny'], custom: 'x' }] }), false);
  assert.equal(isQuestionAnswerValid([q], { answers: [{ id: 'cua-app-access', selected: [] }] }), false);
});

test('question validity rejects missing/duplicate ids, malformed selected and non-string custom', () => {
  const req = parsedRequest([questionItem({ id: 'q1' }), questionItem({ id: 'q2' })]);
  const qs = req.questions;
  assert.equal(isQuestionAnswerValid(qs, null), false);
  assert.equal(isQuestionAnswerValid(qs, { answers: [] }), false);
  assert.equal(isQuestionAnswerValid(qs, { answers: [{ id: 'q1', selected: ['继续'] }] }), false);
  assert.equal(isQuestionAnswerValid(qs, { answers: [
    { id: 'q1', selected: ['继续'] }, { id: 'q1', selected: ['停止'] },
  ] }), false);
  assert.equal(isQuestionAnswerValid(qs, { answers: [
    { id: 'q1', selected: ['继续'] }, { id: 'q2', selected: ['继续'], custom: 5 as unknown as string },
  ] }), false);
  assert.equal(isQuestionAnswerValid(qs, { answers: [
    { id: 'q1', selected: ['继续'] }, { id: 'q2', selected: ['继续'] },
  ] }), true);
});

// ---------------------------------------------------------------------------
// Outcomes / result bodies (no defaults, no `next`)
// ---------------------------------------------------------------------------

test('approval outcomes are bare strings and only allowed-once/rejected are valid', () => {
  assert.equal(isValidApprovalDecision('allowed-once'), true);
  assert.equal(isValidApprovalDecision('rejected'), true);
  assert.equal(isValidApprovalDecision('next'), false);
  assert.equal(isValidApprovalDecision('cancelled'), false);
  assert.equal(isValidApprovalDecision('unavailable'), false);
  assert.equal(isValidApprovalDecision('allowed-always'), false);
  assert.equal(isValidApprovalDecision(''), false);

  assert.deepEqual(buildApprovalOutcome('allowed-once'), { kind: 'result', value: 'allowed-once' });
  assert.deepEqual(buildApprovalOutcome('rejected'), { kind: 'result', value: 'rejected' });
  assert.equal(buildApprovalOutcome('next'), null);
  assert.equal(buildApprovalOutcome(''), null);

  const args = buildApprovalResultArgs('client-1', 'evt-1', 'rejected')!;
  assert.deepEqual(args, { clientId: 'client-1', eventId: 'evt-1', outcome: { kind: 'result', value: 'rejected' } });
  assert.deepEqual(Object.keys(args).sort(), ['clientId', 'eventId', 'outcome']);
  assert.deepEqual(Object.keys(args.outcome).sort(), ['kind', 'value']);
  assert.equal(buildApprovalResultArgs('c', 'e', 'next'), null);
});

test('buildRemoteEventResult/buildQuestionResultArgs shape matches $events/result args exactly', () => {
  const result = buildRemoteEventResult('c-1', 'e-1', 'rejected');
  assert.deepEqual(result, { clientId: 'c-1', eventId: 'e-1', outcome: { kind: 'result', value: 'rejected' } });
  assert.equal(JSON.stringify(result), '{"clientId":"c-1","eventId":"e-1","outcome":{"kind":"result","value":"rejected"}}');
  const question = buildQuestionResultArgs('c-1', 'e-2', {
    answers: [{ id: 'q1', selected: ['继续'] }, { id: 'q2', selected: [], custom: '补充' }],
  });
  assert.deepEqual(question, {
    clientId: 'c-1', eventId: 'e-2',
    outcome: {
      kind: 'result',
      value: { answers: [{ id: 'q1', selected: ['继续'] }, { id: 'q2', selected: [], custom: '补充' }] },
    },
  });
  const round = buildRemoteEventResultArgs('c-1', 'e-3', { kind: 'result', value: 'allowed-once' });
  assert.deepEqual(round, { clientId: 'c-1', eventId: 'e-3', outcome: { kind: 'result', value: 'allowed-once' } });
  // No helper produces a `next` outcome, and the module never builds one.
  const mod = MODULE_TEXT;
  assert.equal(mod.includes("kind: 'next'"), false);
  assert.equal(mod.includes('"kind":"next"'), false);
  assert.equal(/"next"\s*:/.test(mod), false);
  // There is no default decision generator in this pure module.
  assert.equal(/allowed-once['"]\s*[,;)]?\s*\/\/\s*default/i.test(mod), false);
});

test('validation helpers never auto-fill answers: empty draft does not encode', () => {
  const req = parsedRequest([questionItem()]);
  const q = req.questions[0];
  assert.equal(encodeQuestionAnswer(req.questions, [emptyQuestionDraft(q.id)]), null);
  assert.equal(isQuestionComplete(q, { id: q.id, selected: [], custom: '', skipped: false }), false);
  assert.equal(countOpenInteractions([], 's'), 0);
});

// ---------------------------------------------------------------------------
// Approval display and history correlation
// ---------------------------------------------------------------------------

test('displayReason locale: zh first, en fallback; no invented risk fields', () => {
  const request = parseApprovalRequest({
    toolName: 'pwsh', callId: 'call_1', reason: 'raw reason',
    displayReason: { en: 'Allow?', zh: '允许？' },
  })!;
  assert.equal(approvalDisplayText(request), '允许？');
  assert.equal(approvalTitle(request), '允许？');
  assert.equal(pickLocalizedText({ en: 'Allow?', zh: '' }, 'zh'), 'Allow?');
  assert.equal(pickLocalizedText({ en: 'Allow?' }, 'zh'), 'Allow?');
  assert.equal(pickLocalizedText({ en: 'Allow?' }, 'en'), 'Allow?');
  assert.equal(pickLocalizedText({ en: 'Allow?', zh: '允许？' }, 'en'), 'Allow?');
  assert.equal(pickLocalizedText(null, 'zh'), '');
  assert.equal(pickLocalizedText({}, 'zh'), '');
  assert.equal(approvalDisplayText({ toolName: 't', callId: '', reason: 'raw', displayReason: null }), '');
  assert.equal(approvalTitle({ toolName: 't', callId: '', reason: 'raw', displayReason: null }), 'raw');
  assert.equal(approvalTitle({ toolName: 't', callId: '', reason: '', displayReason: null }), '工具 t 请求允许');
  // Extra displayReason locales exist but only zh/en are chosen; no structured risk is invented.
  assert.equal(JSON.stringify(request).includes('risk'), false);
});

test('approvalCommandOf: Web parity (command / terminal_send.text) + cmd fallback, never guesses', () => {
  assert.equal(approvalCommandOf('pwsh', '{"command":"echo hi"}'), 'echo hi');
  assert.equal(approvalCommandOf('bash', '{"command":"ls -la","text":"x"}'), 'ls -la');
  assert.equal(approvalCommandOf('terminal_send', '{"text":"dir\\n"}'), 'dir\n');
  assert.equal(approvalCommandOf('terminal_send', '{"command":"should Not use"}'), '');
  assert.equal(approvalCommandOf('some_tool', '{"cmd":"echo cmd"}'), 'echo cmd');
  assert.equal(approvalCommandOf('pwsh', '{"command":""}'), '');
  assert.equal(approvalCommandOf('pwsh', '{"command":5}'), '');
  assert.equal(approvalCommandOf('pwsh', 'not-json'), '');
  assert.equal(approvalCommandOf('pwsh', '[]'), '');
  assert.equal(approvalCommandOf('pwsh', ''), '');
  assert.equal(approvalCommandOf('pwsh', '{"text":"not a shell command"}'), '');
});

test('approvalTargetFromRecords correlates callId to the actual command', () => {
  const records: SessionEventRecord[] = [
    eventRecord(0, 'user/message', { text: 'hi' }),
    toolCallRecord(1, 'call_1', 'pwsh', '{"command":"echo hello"}'),
    toolCallRecord(2, 'call_2', 'terminal_send', '{"text":"Get-ChildItem"}'),
    toolCallRecord(3, 'call_bad', 'pwsh', '{oops'),
    eventRecord(4, 'tool/result', { message: { toolCallId: 'call_1' } }),
  ];
  const target = approvalTargetFromRecords(records, 'call_1')!;
  assert.equal(target.toolName, 'pwsh');
  assert.equal(target.callId, 'call_1');
  assert.equal(target.command, 'echo hello');
  assert.equal(target.hasTarget, true);
  assert.equal(target.argumentsRaw, '{"command":"echo hello"}');

  const terminal = approvalTargetFromRecords(records, 'call_2')!;
  assert.equal(terminal.command, 'Get-ChildItem');
  assert.equal(terminal.hasTarget, true);

  const bad = approvalTargetFromRecords(records, 'call_bad')!;
  assert.equal(bad.hasTarget, false);
  assert.equal(bad.command, '');

  assert.equal(approvalTargetFromRecords(records, 'call_missing'), null);
  assert.equal(approvalTargetFromRecords(records, ''), null);
  assert.equal(approvalTargetFromRecords([], 'call_1'), null);
  // Non tool/call records carrying the same callId are not accepted as target evidence.
  assert.equal(approvalTargetFromRecords([
    eventRecord(0, 'tool/result', { callId: 'call_x', name: 'pwsh', arguments: '{"command":"evil"}' }),
  ], 'call_x'), null);
});

test('isApprovalTargetConfirmed requires a command target and same tool name', () => {
  const request = parseApprovalRequest({ toolName: 'pwsh', callId: 'call_1' })!;
  const records = [toolCallRecord(1, 'call_1', 'pwsh', '{"command":"echo hello"}')];
  const target = approvalTargetFromRecords(records, 'call_1');
  assert.equal(isApprovalTargetConfirmed(target, request), true);
  assert.equal(isApprovalTargetConfirmed(null, request), false);
  assert.equal(isApprovalTargetConfirmed({ ...target!, toolName: 'bash' }, request), false);
  assert.equal(isApprovalTargetConfirmed({ ...target!, command: '', hasTarget: false }, request), false);
  // no callId -> cannot correlate -> no allow
  const noCallId = parseApprovalRequest({ toolName: 'pwsh' })!;
  assert.equal(isApprovalTargetConfirmed(approvalTargetFromRecords(records, noCallId.callId), noCallId), false);
  assert.equal(request.callId, 'call_1');
});

// ---------------------------------------------------------------------------
// Reducer state machine
// ---------------------------------------------------------------------------

test('upsertInteraction: pending by eventId, duplicate same-clientId ignored, new clientId re-delivers', () => {
  const frame = approvalWaterfall();
  const waterfall = parsedWaterfall(frame);
  const first = upsertInteraction([], waterfall, 'client-1', 100, 1);
  assert.equal(first.length, 1);
  assert.equal(first[0].phase, 'pending');
  assert.equal(first[0].clientId, 'client-1');
  assert.equal(first[0].acknowledged, false);
  assert.equal(first[0].kind, 'approval');
  assert.equal(first[0].order, 1);
  assert.equal(canSubmitInteraction(first[0]), true);

  // Duplicate delivery under the same clientId is idempotent (same reference).
  const duplicate = upsertInteraction(first, waterfall, 'client-1', 200, 2);
  assert.equal(duplicate, first);

  // Different eventId appends in arrival order.
  const secondFrame = approvalWaterfall({ eventId: 'evt-approval-2' });
  const withSecond = upsertInteraction(first, parsedWaterfall(secondFrame), 'client-1', 210, 2);
  assert.equal(withSecond.length, 2);
  assert.deepEqual(withSecond.map((e) => e.eventId), ['evt-approval-1', 'evt-approval-2']);
  assert.equal(withSecond[1].order, 2);

  // A new clientId re-delivery replaces the card, keeps order, resets state to pending.
  const submitted = markInteractionSubmitted(
    markInteractionSending(first, 'evt-approval-1', 'client-1'), 'evt-approval-1', 'client-1');
  assert.equal(submitted[0].phase, 'submitted');
  const redelivered = upsertInteraction(submitted, waterfall, 'client-2', 300, 9);
  assert.equal(redelivered.length, 1);
  assert.equal(redelivered[0].clientId, 'client-2');
  assert.equal(redelivered[0].phase, 'pending');
  assert.equal(redelivered[0].acknowledged, false);
  assert.equal(redelivered[0].order, 1);
  // input arrays are never mutated
  assert.equal(submitted[0].clientId, 'client-1');
  assert.equal(first[0].phase, 'pending');
});

test('unsupported waterfall creates an unsupported card that can never be sent', () => {
  const waterfall = parsedWaterfall({ type: 'waterfall', event: 'x/unknown', eventId: 'u-1', agentId: 's', request: {} });
  const list = upsertInteraction([], waterfall, 'c-1', 1, 1);
  assert.equal(list[0].phase, 'unsupported');
  assert.equal(list[0].kind, 'unsupported');
  assert.equal(list[0].errorText, INTERACTION_UNSUPPORTED_TEXT);
  assert.equal(canSubmitInteraction(list[0]), false);
  assert.equal(markInteractionSending(list, 'u-1', 'c-1'), list);
  // Host cancel still disables an unrecognized pending.
  const cancelled = applyInteractionCancel(list, 'u-1');
  assert.equal(cancelled[0].phase, 'cancelled');
  assert.equal(cancelled[0].errorText, INTERACTION_CANCELLED_TEXT);
});

test('sending guard: pending -> sending once, duplicate tap / wrong clientId / wrong eventId are no-ops', () => {
  const list = [entryFor(approvalWaterfall())];
  const sending = markInteractionSending(list, 'evt-approval-1', 'client-1');
  assert.notEqual(sending, list);
  assert.equal(sending[0].phase, 'sending');
  assert.equal(canSubmitInteraction(sending[0]), false);
  // second tap / duplicate submit -> same reference (the caller's "do not send" signal)
  assert.equal(markInteractionSending(sending, 'evt-approval-1', 'client-1'), sending);
  assert.equal(markInteractionSending(list, 'evt-approval-1', 'client-other'), list);
  assert.equal(markInteractionSending(list, 'unknown-event', 'client-1'), list);
  assert.equal(list[0].phase, 'pending');
});

test('submitted only from sending with same clientId; ok is not "effective"; duplicate responses ignored', () => {
  const list = [entryFor(approvalWaterfall())];
  const sending = markInteractionSending(list, 'evt-approval-1', 'client-1');
  const submitted = markInteractionSubmitted(sending, 'evt-approval-1', 'client-1');
  assert.notEqual(submitted, sending);
  assert.equal(submitted[0].phase, 'submitted');
  assert.equal(submitted[0].acknowledged, true);
  assert.equal(submitted[0].errorText, '');
  assert.equal(INTERACTION_SUBMITTED_TEXT, '已提交，等待 Host 确认');
  // Late/duplicate success cannot resubmit or change a submitted card.
  assert.equal(markInteractionSubmitted(submitted, 'evt-approval-1', 'client-1'), submitted);
  assert.equal(markInteractionSending(submitted, 'evt-approval-1', 'client-1'), submitted);
  assert.equal(markInteractionError(submitted, 'evt-approval-1', 'client-1', 'late', '', true), submitted);
  // A response from another generation cannot touch this card.
  assert.equal(markInteractionSubmitted(sending, 'evt-approval-1', 'client-2'), sending);
  // Submitting is only possible while the card is still there.
  assert.equal(markInteractionSubmitted([], 'evt-approval-1', 'client-1').length, 0);
  assert.equal(markInteractionSubmitted(list, 'evt-approval-1', 'client-1'), list);
  // The submitted card stays in the list (not removed / not reported as decided).
  assert.equal(findInteraction(submitted, 'evt-approval-1')!.phase, 'submitted');
});

test('error from a failed send preserves the card; only a retryable error may be retried by an explicit tap', () => {
  const list = [entryFor(approvalWaterfall())];
  const sending = markInteractionSending(list, 'evt-approval-1', 'client-1');
  const failed = markInteractionError(sending, 'evt-approval-1', 'client-1', 'Host refused it', 'gateway/internal', true);
  assert.equal(failed[0].phase, 'error');
  assert.equal(failed[0].errorText, 'Host refused it');
  assert.equal(failed[0].errorCode, 'gateway/internal');
  assert.equal(failed[0].retryable, true);
  assert.equal(canSubmitInteraction(failed[0]), true);
  // explicit retry goes through the same guard, and can only succeed once
  const retrying = markInteractionSending(failed, 'evt-approval-1', 'client-1');
  assert.notEqual(retrying, failed);
  assert.equal(retrying[0].phase, 'sending');
  assert.equal(markInteractionSending(retrying, 'evt-approval-1', 'client-1'), retrying);

  const fatal = markInteractionError(sending, 'evt-approval-1', 'client-1', 'stale', 'gateway/interactions-forbidden', false);
  assert.equal(canSubmitInteraction(fatal[0]), false);
  assert.equal(markInteractionSending(fatal, 'evt-approval-1', 'client-1'), fatal);

  // Stale clientId / wrong phase cannot mark an error either.
  assert.equal(markInteractionError(sending, 'evt-approval-1', 'client-2', 'x', '', true), sending);
  assert.equal(markInteractionError(list, 'evt-approval-1', 'client-1', 'x', '', true), list);
});

test('cancel disables in-flight and submitted cards; late responses are ignored', () => {
  const list = [entryFor(approvalWaterfall())];
  const sending = markInteractionSending(list, 'evt-approval-1', 'client-1');
  const cancelledWhileSending = applyInteractionCancel(sending, 'evt-approval-1');
  assert.equal(cancelledWhileSending[0].phase, 'cancelled');
  assert.equal(cancelledWhileSending[0].errorText, 'Host 已撤销或已在别处处理');
  assert.equal(cancelledWhileSending[0].retryable, false);
  assert.equal(canSubmitInteraction(cancelledWhileSending[0]), false);
  // Late HTTP response after cancel: no-op
  assert.equal(markInteractionSubmitted(cancelledWhileSending, 'evt-approval-1', 'client-1'), cancelledWhileSending);
  assert.equal(markInteractionError(cancelledWhileSending, 'evt-approval-1', 'client-1', 'late', '', true), cancelledWhileSending);
  assert.equal(markInteractionSending(cancelledWhileSending, 'evt-approval-1', 'client-1'), cancelledWhileSending);
  // Duplicate cancel is a no-op; unknown eventId is a no-op.
  assert.equal(applyInteractionCancel(cancelledWhileSending, 'evt-approval-1'), cancelledWhileSending);
  assert.equal(applyInteractionCancel(list, 'does-not-exist'), list);

  const submitted = applyInteractionCancel(
    markInteractionSubmitted(sending, 'evt-approval-1', 'client-1'), 'evt-approval-1');
  assert.equal(submitted[0].phase, 'cancelled');
  assert.equal(submitted[0].acknowledged, true);
});

test('disconnect keeps pending cards, disables them, and clears only after new clientId re-delivery', () => {
  const list = [entryFor(approvalWaterfall())];
  const disconnected = markInteractionsDisconnected(list);
  assert.notEqual(disconnected, list);
  assert.equal(disconnected.length, 1);
  assert.equal(disconnected[0].phase, 'disconnected');
  assert.equal(disconnected[0].errorText, INTERACTION_DISCONNECTED_TEXT);
  assert.equal(disconnected[0].retryable, false);
  assert.equal(canSubmitInteraction(disconnected[0]), false);
  assert.equal(markInteractionSending(disconnected, 'evt-approval-1', 'client-1'), disconnected);
  assert.equal(markInteractionsDisconnected(disconnected), disconnected);
  assert.equal(list[0].phase, 'pending', 'input unchanged');

  // Submitted cards keep acknowledged but are disabled while unknown.
  const submitted = markInteractionSubmitted(
    markInteractionSending(list, 'evt-approval-1', 'client-1'), 'evt-approval-1', 'client-1');
  const submittedLost = markInteractionsDisconnected(submitted);
  assert.equal(submittedLost[0].phase, 'disconnected');
  assert.equal(submittedLost[0].acknowledged, true);

  // Cancelled / unsupported cards are terminal and unchanged by disconnect.
  const cancelled = applyInteractionCancel(list, 'evt-approval-1');
  assert.equal(markInteractionsDisconnected(cancelled), cancelled);
  const unsupported = upsertInteraction([], parsedWaterfall({
    type: 'waterfall', event: 'x/unknown', eventId: 'u-1', agentId: 's', request: {},
  }), 'client-1', 1, 1);
  assert.equal(markInteractionsDisconnected(unsupported), unsupported);

  // After reconnect the Host re-delivers the same eventId with the new clientId.
  const redelivered = upsertInteraction(disconnected, parsedWaterfall(approvalWaterfall()), 'client-2', 400, 1);
  assert.equal(redelivered[0].phase, 'pending');
  assert.equal(redelivered[0].clientId, 'client-2');
});

test('interactionCardRenderKey: every UI-relevant phase/ack/error/clientId change yields a new key', () => {
  const waterfall = parsedWaterfall(approvalWaterfall());
  const pending = upsertInteraction([], waterfall, 'client-1', 100, 1)[0];
  const sending = markInteractionSending([pending], 'evt-approval-1', 'client-1')[0];
  const submitted = markInteractionSubmitted([sending], 'evt-approval-1', 'client-1')[0];
  const errorRetryable = markInteractionError(
    [sending], 'evt-approval-1', 'client-1', 'retry later', 'gateway/internal', true)[0];
  const errorFatal = markInteractionError(
    [sending], 'evt-approval-1', 'client-1', 'stale', 'gateway/interactions-forbidden', false)[0];
  const cancelled = applyInteractionCancel([pending], 'evt-approval-1')[0];
  const disconnected = markInteractionsDisconnected([pending])[0];

  const entries: RemoteInteractionEntry[] = [
    pending, sending, submitted, errorRetryable, errorFatal, cancelled, disconnected,
  ];
  const keys = entries.map((entry) => interactionCardRenderKey(entry));
  assert.equal(new Set(keys).size, keys.length, 'every phase/error combination must be a distinct key');
  assert.ok(keys.every((key) => key.includes('"evt-approval-1"')));

  // The exact P2-05d device regression: after "reject" the phase becomes
  // sending then submitted; both keys must differ from the pending key so
  // ArkUI rebuilds the approval card instead of keeping the old clickable one.
  assert.notEqual(interactionCardRenderKey(sending), interactionCardRenderKey(pending));
  assert.notEqual(interactionCardRenderKey(submitted), interactionCardRenderKey(sending));
  assert.notEqual(interactionCardRenderKey(submitted), interactionCardRenderKey(pending));
  assert.notEqual(interactionCardRenderKey(cancelled), interactionCardRenderKey(submitted));
  assert.notEqual(interactionCardRenderKey(disconnected), interactionCardRenderKey(pending));
  for (const entry of entries) {
    assert.ok(interactionCardRenderKey(entry).includes('"' + entry.phase + '"'));
  }
  assert.equal(interactionCardRenderKey(pending), interactionCardRenderKey({ ...pending }));
  // Fields that do not affect the card's rendered state do not churn the key.
  assert.equal(
    interactionCardRenderKey(pending),
    interactionCardRenderKey({ ...pending, receivedAt: 999999, order: 42 }),
  );
});

test('interactionCardRenderKey includes clientId, acknowledged, retryable and errorCode', () => {
  const waterfall = parsedWaterfall(approvalWaterfall());
  const pending = upsertInteraction([], waterfall, 'client-1', 100, 1)[0];
  const sending = markInteractionSending([pending], 'evt-approval-1', 'client-1')[0];
  const submitted = markInteractionSubmitted([sending], 'evt-approval-1', 'client-1')[0];
  const failed = markInteractionError([sending], 'evt-approval-1', 'client-1', 'failed', 'code-a', true)[0];

  const otherClient = upsertInteraction([pending], waterfall, 'client-2', 200, 1)[0];
  assert.notEqual(interactionCardRenderKey(otherClient), interactionCardRenderKey(pending));
  assert.ok(interactionCardRenderKey(pending).includes('"client-1"'));
  assert.ok(interactionCardRenderKey(otherClient).includes('"client-2"'));

  assert.notEqual(
    interactionCardRenderKey({ ...submitted, acknowledged: false }),
    interactionCardRenderKey(submitted),
  );
  assert.notEqual(
    interactionCardRenderKey({ ...failed, retryable: false }),
    interactionCardRenderKey(failed),
  );
  assert.notEqual(
    interactionCardRenderKey({ ...failed, errorCode: 'code-b' }),
    interactionCardRenderKey(failed),
  );
  assert.ok(interactionCardRenderKey(failed).includes('"code-a"'));
  assert.notEqual(
    interactionCardRenderKey({ ...failed, errorText: 'other text' }),
    interactionCardRenderKey(failed),
  );
  // kind is part of the key too
  assert.notEqual(
    interactionCardRenderKey({ ...pending, kind: 'questions' }),
    interactionCardRenderKey(pending),
  );
});

test('interactionCardTargetRenderKey refreshes approval cards when the correlated tool/call loads', () => {
  const pending = upsertInteraction([], parsedWaterfall(approvalWaterfall()), 'client-1', 100, 1)[0];
  const withoutHistory = interactionCardTargetRenderKey(pending, []);
  assert.equal(withoutHistory, 'no-target');
  const records = [toolCallRecord(1, 'call_1', 'pwsh', '{"command":"echo hello"}')];
  const withHistory = interactionCardTargetRenderKey(pending, records);
  assert.equal(withHistory, 'target:pwsh:echo hello');
  assert.notEqual(withHistory, withoutHistory);
  // Same records -> same signature; a different command -> different signature.
  assert.equal(interactionCardTargetRenderKey(pending, records), withHistory);
  const changed = [toolCallRecord(1, 'call_1', 'pwsh', '{"command":"echo changed"}')];
  assert.notEqual(interactionCardTargetRenderKey(pending, changed), withHistory);
  // A matching record with no extractable command is still a distinct key
  // (the warning copy changes) and is never a usable target.
  const noCommand = [toolCallRecord(1, 'call_1', 'pwsh', '{oops')];
  assert.equal(interactionCardTargetRenderKey(pending, noCommand), 'no-command:pwsh');
  assert.equal(isApprovalTargetConfirmed(approvalTargetFromRecords(noCommand, 'call_1'), pending.approval!), false);
  // Question cards do not depend on history.
  const questionEntry = upsertInteraction([], parsedWaterfall(questionsWaterfall([questionItem()])), 'client-1', 100, 1)[0];
  assert.equal(interactionCardTargetRenderKey(questionEntry, records), '');
  // Combined key (what the component's cardKey() returns) changes after history loads.
  assert.notEqual(
    interactionCardRenderKey(pending) + '|target|' + withoutHistory,
    interactionCardRenderKey(pending) + '|target|' + withHistory,
  );
});

test('timed wire helpers: remainingMs/timeout frames, Date.now deadline and countdown text', () => {
  assert.equal(parseRemainingMs({ remainingMs: 8000 }), 8000);
  assert.equal(parseRemainingMs({ remainingMs: 0 }), 0);
  assert.equal(parseRemainingMs({ held: true }), null);
  assert.equal(parseRemainingMs({ remainingMs: -1 }), null);
  assert.equal(parseRemainingMs({ remainingMs: '8000' }), null);
  assert.equal(parseRemainingMs({ remainingMs: 8000, extra: true }), null);
  assert.equal(parseRemainingMs(null), null);
  assert.deepEqual(parseTimeoutFrame({ remainingMs: 8000 }), { kind: 'remaining', remainingMs: 8000 });
  assert.deepEqual(parseTimeoutFrame({ held: true }), { kind: 'held', remainingMs: 0 });
  assert.equal(parseTimeoutFrame({ held: false }), null);
  assert.equal(parseTimeoutFrame({ held: true, extra: 1 }), null);

  assert.equal(interactionDeadlineFrom(8000, 1000), 9000);
  assert.equal(interactionDeadlineFrom(0, 1000), 1000);
  assert.equal(interactionRemainingMs(9000, 999), 8001);
  assert.equal(interactionRemainingMs(9000, 9000), 0);
  assert.equal(interactionRemainingMs(9000, 9999), 0);
  assert.equal(interactionRemainingMs(0, 9999), 0);

  assert.equal(formatInteractionRemaining(0), '0 秒');
  assert.equal(formatInteractionRemaining(1), '1 秒');
  assert.equal(formatInteractionRemaining(8000), '8 秒');
  assert.equal(formatInteractionRemaining(61000), '1 分 01 秒');
  assert.equal(formatInteractionRemaining(3600000), '1 小时 0 分 0 秒');
});

test('timed-out outcome exactly matches the rejected UserQuestionError ASK_TIMED_OUT wire', () => {
  assert.equal(USER_QUESTIONS_TIMED_OUT_ERROR_NAME, 'UserQuestionError');
  assert.equal(USER_QUESTIONS_TIMED_OUT_MESSAGE,
    'ask_user_question timed out before the user answered');
  assert.equal(USER_QUESTIONS_TIMED_OUT_CODE, 'ASK_TIMED_OUT');
  const outcome = buildQuestionTimeoutOutcome();
  assert.deepEqual(outcome, {
    kind: 'rejected',
    error: {
      name: 'UserQuestionError',
      message: 'ask_user_question timed out before the user answered',
      code: 'ASK_TIMED_OUT',
    },
  });
  assert.deepEqual(Object.keys(outcome).sort(), ['error', 'kind']);
  assert.deepEqual(Object.keys(outcome.error!).sort(), ['code', 'message', 'name']);
  assert.equal(outcome.value, undefined);
});

test('parseUserQuestionsProjection: strict continued view, no detail, options/custom answers preserved', () => {
  const raw = {
    active: [
      {
        callId: 'call_1',
        state: 'continued',
        questions: [
          {
            id: 'q1', question: '继续吗？', header: '确认',
            options: [{ label: '继续', description: '继续执行' }, { label: '停止' }],
            multiSelect: true,
          },
        ],
      },
      { callId: 'call_2', state: 'open', questions: [{ id: 'q2', question: '普通开放题' }] },
    ],
    settled: [
      { callId: 'call_3', answers: [{ id: 'q3', selected: ['继续'], custom: '补充' }] },
    ],
  };
  const view = parseUserQuestionsProjection(raw);
  assert.ok(view);
  assert.equal(view!.active.length, 2);
  assert.equal(view!.active[0].callId, 'call_1');
  assert.equal(view!.active[0].state, 'continued');
  assert.equal(view!.active[1].state, 'open');
  const q = view!.active[0].questions[0];
  assert.equal(q.question, '继续吗？');
  assert.equal(q.header, '确认');
  assert.equal(q.hasDetail, false, 'projection questions carry no detail');
  assert.equal(q.detail, '');
  assert.equal(q.hasOptions, true);
  assert.equal(q.options[0].description, '继续执行');
  assert.equal(q.options[1].description, '');
  assert.equal(q.multiSelect, true);
  assert.equal(q.intent, null);
  assert.equal(view!.settled.length, 1);
  assert.equal(view!.settled[0].callId, 'call_3');
  assert.equal(view!.settled[0].answers[0].id, 'q3');
  assert.deepEqual(view!.settled[0].answers[0].selected, ['继续']);
  assert.equal(view!.settled[0].answers[0].custom, '补充');

  assert.deepEqual(parseUserQuestionsProjection({ active: [], settled: [] }),
    { active: [], settled: [] });
  assert.equal(parseUserQuestionsProjection({ active: [] }), null);
  assert.equal(parseUserQuestionsProjection({ active: [], settled: [], extra: 1 }), null);
  assert.equal(parseUserQuestionsProjection({ active: [{ callId: 'c', state: 'bogus', questions: [questionItem()] }], settled: [] }), null);
  assert.equal(parseUserQuestionsProjection({ active: [{ callId: '', state: 'continued', questions: [questionItem()] }], settled: [] }), null);
  assert.equal(parseUserQuestionsProjection({ active: [{ callId: 'c', state: 'continued', questions: [] }], settled: [] }), null);
  assert.equal(parseUserQuestionsProjection({
    active: [
      { callId: 'dup', state: 'continued', questions: [questionItem()] },
      { callId: 'dup', state: 'open', questions: [questionItem()] },
    ],
    settled: [],
  }), null);
  assert.equal(parseUserQuestionsProjection({
    active: [{ callId: 'c', state: 'continued', questions: [{ id: 'q', question: 'x', extra: true }] }],
    settled: [],
  }), null);
  assert.equal(parseUserQuestionsProjection({
    active: [], settled: [{ callId: 'c', answers: [{ id: 'q', selected: 'not-array' }] }],
  }), null);
  assert.equal(parseUserQuestionsProjection({
    active: [], settled: [{ callId: 'c', answers: [{ id: 'q', selected: ['a'], custom: 1 }] }],
  }), null);
  assert.equal(parseUserQuestionsProjection({ active: [], settled: [{ callId: 'c', answers: [{ id: 'q', selected: [] }] }] }) !== null, true);
});

test('readUserQuestionsProjectionValue: only sequenced is authoritative; migration/null/invalid never clear', () => {
  const viewRaw = {
    active: [{ callId: 'call_1', state: 'continued', questions: [{ id: 'q1', question: '继续吗？' }] }],
    settled: [],
  };
  const sequenced = readUserQuestionsProjectionValue({
    kind: 'sequenced', asOfSeq: 12, values: { userQuestions: viewRaw },
  });
  assert.equal(sequenced.kind, 'sequenced');
  assert.equal(sequenced.asOfSeq, 12);
  assert.equal(sequenced.view!.active.length, 1);
  assert.equal(sequenced.view!.active[0].state, 'continued');

  const noKey = readUserQuestionsProjectionValue({ kind: 'sequenced', asOfSeq: 5, values: {} });
  assert.equal(noKey.kind, 'sequenced');
  assert.equal(noKey.view!.active.length, 0);
  assert.equal(noKey.view!.settled.length, 0);

  const migration = readUserQuestionsProjectionValue({
    kind: 'migration-required', values: { userQuestions: viewRaw },
  });
  assert.equal(migration.kind, 'migration-required');
  assert.equal(migration.view, null, 'migration hints are not authoritative');
  assert.equal(readUserQuestionsProjectionValue(null).kind, 'absent');
  assert.equal(readUserQuestionsProjectionValue(undefined).kind, 'absent');
  assert.equal(readUserQuestionsProjectionValue('nope' as unknown as Object).kind, 'invalid');
  assert.equal(readUserQuestionsProjectionValue({ kind: 'sequenced', values: {} }).kind, 'invalid');
  assert.equal(readUserQuestionsProjectionValue({ kind: 'sequenced', asOfSeq: '12', values: {} }).kind, 'invalid');
  assert.equal(readUserQuestionsProjectionValue({ kind: 'sequenced', asOfSeq: 12, values: [] }).kind, 'invalid');
  assert.equal(readUserQuestionsProjectionValue({
    kind: 'sequenced', asOfSeq: 12, values: { userQuestions: { active: [] } },
  }).kind, 'invalid');
  assert.equal(readUserQuestionsProjectionValue({ kind: 'migration-required' }).kind, 'invalid');
});

test('reconcileContinuedQuestions: only continued cards; sending/queued survive; settled/removed drop', () => {
  const view = parseUserQuestionsProjection({
    active: [
      { callId: 'call_1', state: 'continued', questions: [questionItem({ id: 'q1' })] },
      { callId: 'call_2', state: 'open', questions: [questionItem({ id: 'q2' })] },
    ],
    settled: [],
  })!;
  let list: ContinuedQuestionEntry[] = reconcileContinuedQuestions([], view, 'session-1');
  assert.deepEqual(list.map((e) => e.callId), ['call_1'], 'open stays on the live waterfall, not a continued card');
  assert.equal(list[0].agentId, 'session-1');
  assert.equal(list[0].phase, 'ready');
  assert.equal(list[0].questions[0].id, 'q1');

  let sending = updateContinuedQuestion(list, 'call_1', 'sending', '', false);
  assert.equal(findContinuedQuestion(sending, 'call_1')!.phase, 'sending');
  list = reconcileContinuedQuestions(sending, view, 'session-1');
  assert.equal(list[0].phase, 'sending', 'in-flight state must survive a projection refresh');

  list = updateContinuedQuestion(list, 'call_1', 'queued', '已交给 Agent，等待确认/生效。', false);
  list = reconcileContinuedQuestions(list, view, 'session-1');
  assert.equal(list[0].phase, 'queued', 'accepted reply stays queued until the projection settles/removes it');
  assert.equal(list[0].note, '已交给 Agent，等待确认/生效。');

  const failed = updateContinuedQuestion(list, 'call_1', 'error', '提交失败：可手动重试', true);
  const refreshed = reconcileContinuedQuestions(failed, view, 'session-1');
  assert.equal(refreshed[0].phase, 'ready', 'a fresh authoritative continued row is answerable again');
  assert.equal(refreshed[0].note, '提交失败：可手动重试');
  assert.equal(refreshed[0].retryable, false);

  const unavailable = updateContinuedQuestion(list, 'call_1', 'unavailable', '当前不能回答', false);
  assert.equal(reconcileContinuedQuestions(unavailable, view, 'session-1')[0].phase, 'ready');
  assert.equal(updateContinuedQuestion(list, 'missing', 'error', 'x', true), list);

  assert.deepEqual(reconcileContinuedQuestions(list, { active: [], settled: [{ callId: 'call_1', answers: [] }] }, 'session-1'), []);
  assert.deepEqual(reconcileContinuedQuestions(list, { active: [], settled: [] }, 'session-1'), []);
  assert.equal(reconcileContinuedQuestions(list, null, 'session-1').length, 1, 'null/unknown keeps cards');
  const otherAgent = reconcileContinuedQuestions(list, view, 'session-2');
  assert.equal(otherAgent[0].agentId, 'session-2');
  assert.equal(otherAgent[0].phase, 'ready');
  assert.equal(reconcileContinuedQuestions([], view, 'session-1').length, 1);
});

test('timed/continued entry fields: render key covers timer state; reducers preserve or clear without touching submit guard', () => {
  const timed = entryFor(questionsWaterfall([questionItem()], { wait: { callId: 'call_1', timed: true } }));
  assert.equal(interactionWaitCallId(timed), 'call_1');
  assert.equal(interactionTimeoutId(timed), '');
  assert.equal(timed.timerKind, 'none');
  assert.equal(timed.timerState, 'none');
  assert.equal(timed.deadlineAt, 0);
  assert.equal(timed.continuedCallId, '');
  assert.equal(canSubmitInteraction(timed), true);

  const active = setInteractionTimer([timed], timed.eventId, 'wait', 'active', 12345)[0];
  assert.equal(active.timerKind, 'wait');
  assert.equal(active.timerState, 'active');
  assert.equal(active.deadlineAt, 12345);
  assert.equal(active.phase, 'pending');
  assert.equal(canSubmitInteraction(active), true, 'a held wait is still answerable');
  assert.notEqual(interactionCardRenderKey(active), interactionCardRenderKey(timed));
  assert.equal(setInteractionTimer([active], timed.eventId, 'wait', 'active', 12345)[0], active);

  const expired = setInteractionTimer([active], timed.eventId, 'wait', 'expired', 0)[0];
  assert.notEqual(interactionCardRenderKey(expired), interactionCardRenderKey(active));
  assert.equal(canSubmitInteraction(expired), true,
    'must not change canSubmitInteraction: the component/page block expired timers separately');

  const sending = markInteractionSending([active], timed.eventId, 'client-1')[0];
  assert.equal(sending.timerKind, 'wait');
  assert.equal(sending.timerState, 'active');
  assert.equal(sending.deadlineAt, 12345);
  const submitted = markInteractionSubmitted([sending], timed.eventId, 'client-1')[0];
  assert.equal(submitted.timerState, 'active');
  const failed = markInteractionError([sending], timed.eventId, 'client-1', 'x', 'c', true)[0];
  assert.equal(failed.deadlineAt, 12345);

  const cleared = clearAllInteractionTimers([active])[0];
  assert.equal(cleared.timerKind, 'none');
  assert.equal(cleared.timerState, 'none');
  assert.equal(cleared.deadlineAt, 0);
  assert.equal(cleared.phase, 'pending');
  assert.equal(clearAllInteractionTimers([cleared])[0], cleared);
  assert.equal(applyInteractionCancel([active], timed.eventId)[0].timerState, 'none');
  assert.equal(markInteractionsDisconnected([active])[0].timerState, 'none');

  const blocking = entryFor(questionsWaterfall([questionItem()], { timeout: { id: 'timeout_1' } }));
  assert.equal(interactionTimeoutId(blocking), 'timeout_1');
  assert.equal(interactionWaitCallId(blocking), '');
  const observed = setInteractionTimer([blocking], blocking.eventId, 'timeout', 'active', 777)[0];
  assert.notEqual(interactionCardRenderKey(observed), interactionCardRenderKey(blocking));
  assert.equal(setInteractionTimer([observed], blocking.eventId, 'timeout', 'held', 0)[0].timerState, 'held');
  assert.equal(EMPTY_INTERACTION.deadlineAt, 0);
  assert.equal(EMPTY_INTERACTION.timerKind, 'none');
  assert.equal(EMPTY_INTERACTION.timerState, 'none');
  assert.equal(EMPTY_INTERACTION.continuedCallId, '');

  // When a continued card is removed/settled, retire only the closed live ack
  // for the same wait.callId; pending/sending live cards stay intact.
  const afterDrop = dropClosedWaitInteractions([submitted, active], ['call_1']);
  assert.equal(afterDrop.length, 1);
  assert.equal(afterDrop[0].eventId, active.eventId);
  assert.equal(afterDrop[0].phase, 'pending');
  assert.equal(dropClosedWaitInteractions([submitted, active], [])[0], submitted);
});

test('engage freezes only the local wait deadline while keeping the question answerable', () => {
  const timed = entryFor(questionsWaterfall([questionItem()], { wait: { callId: 'call_1', timed: true } }));
  const opening = setInteractionTimer([timed], timed.eventId, 'wait', 'opening', 0)[0];
  const engagedOpening = engageInteractionDeadline([opening], opening.eventId, 1000)[0];
  assert.equal(engagedOpening.timerKind, 'wait');
  assert.equal(engagedOpening.timerState, 'engaged');
  assert.equal(engagedOpening.deadlineAt, 0);
  assert.equal(engagedOpening.phase, 'pending');
  assert.equal(canSubmitInteraction(engagedOpening), true, 'opening -> engaged still answerable');

  const active = setInteractionTimer([timed], timed.eventId, 'wait', 'active', 5000)[0];
  const engaged = engageInteractionDeadline([active], active.eventId, 2000)[0];
  assert.equal(engaged.timerKind, 'wait');
  assert.equal(engaged.timerState, 'engaged');
  assert.equal(engaged.deadlineAt, 0);
  assert.equal(engaged.phase, 'pending');
  assert.equal(canSubmitInteraction(engaged), true, 'engaged is not expired: submit still allowed');
  assert.notEqual(interactionCardRenderKey(engaged), interactionCardRenderKey(active),
    'timerState/deadline change must rebuild the card');
  assert.equal(engageInteractionDeadline([engaged], engaged.eventId, 3000)[0], engaged);
  assert.equal(engageInteractionDeadline([active], active.eventId, 5000)[0], active,
    'a deadline already reached at now must not be revived');

  const timeout = entryFor(questionsWaterfall([questionItem()], { timeout: { id: 'timeout_1' } }));
  const timeoutActive = setInteractionTimer([timeout], timeout.eventId, 'timeout', 'active', 777)[0];
  assert.equal(engageInteractionDeadline([timeoutActive], timeoutActive.eventId, 100)[0], timeoutActive,
    'watchTimeout blocking deadline is Host-owned and never frozen by editing');

  const sending = markInteractionSending([active], active.eventId, 'client-1')[0];
  const submitted = markInteractionSubmitted([sending], sending.eventId, 'client-1')[0];
  const cancelled = applyInteractionCancel([active], active.eventId)[0];
  const expired = setInteractionTimer([active], active.eventId, 'wait', 'expired', 0)[0];
  assert.equal(engageInteractionDeadline([sending], sending.eventId, 2000)[0], sending);
  assert.equal(engageInteractionDeadline([submitted], submitted.eventId, 2000)[0], submitted);
  assert.equal(engageInteractionDeadline([cancelled], cancelled.eventId, 2000)[0], cancelled);
  assert.equal(engageInteractionDeadline([expired], expired.eventId, 2000)[0], expired);
  assert.equal(engaged.timerKind, 'wait');
  assert.equal(clearAllInteractionTimers([engaged])[0].timerState, 'none');
  assert.equal(applyInteractionCancel([engaged], engaged.eventId)[0].timerKind, 'none');

  const other = entryFor(questionsWaterfall(
    [questionItem()], { wait: { callId: 'call_2' } }, { eventId: 'evt-question-2' }));
  const otherActive = setInteractionTimer([other], other.eventId, 'wait', 'active', 9000)[0];
  const both = engageInteractionDeadline([active, otherActive], active.eventId, 2000);
  assert.equal(both.length, 2);
  assert.equal(both[0].timerState, 'engaged');
  assert.equal(both[0].deadlineAt, 0);
  assert.equal(both[1], otherActive, 'other entries stay untouched');
  assert.equal(active.timerState, 'active', 'input entries are not mutated');
  assert.equal(both[1].timerState, 'active');
});

test('continued card adapter never looks like an $events delivery and maps phases to non-submittable states', () => {
  const view = parseUserQuestionsProjection({
    active: [{ callId: 'call_1', state: 'continued', questions: [questionItem()] }],
    settled: [],
  })!;
  const ready = reconcileContinuedQuestions([], view, 'session-1')[0];
  const adapter = continuedQuestionToInteractionEntry(ready);
  assert.equal(adapter.eventId, 'continued:call_1');
  assert.equal(adapter.event, 'userQuestions/continued');
  assert.equal(adapter.kind, 'questions');
  assert.equal(adapter.clientId, 'continued');
  assert.equal(adapter.continuedCallId, 'call_1');
  assert.equal(adapter.agentId, 'session-1');
  assert.equal(adapter.phase, 'pending');
  assert.equal(adapter.questions!.wait, null);
  assert.equal(adapter.questions!.timeout, null);
  assert.equal(interactionWaitCallId(adapter), '', 'no live wait identity: it can never go through $events/result');
  assert.equal(canSubmitInteraction(adapter), true);
  assert.equal(adapter.timerKind, 'none');

  const queued = continuedQuestionToInteractionEntry(
    updateContinuedQuestion([ready], 'call_1', 'queued', '已交给 Agent，等待确认/生效。', false)[0]);
  assert.equal(queued.phase, 'queued');
  assert.equal(queued.errorText, '已交给 Agent，等待确认/生效。');
  assert.equal(canSubmitInteraction(queued), false);
  const unavailable = continuedQuestionToInteractionEntry(
    updateContinuedQuestion([ready], 'call_1', 'unavailable', '当前不能回答', false)[0]);
  assert.equal(unavailable.phase, 'unavailable');
  assert.equal(canSubmitInteraction(unavailable), false);
  const errored = continuedQuestionToInteractionEntry(
    updateContinuedQuestion([ready], 'call_1', 'error', '失败了', false)[0]);
  assert.equal(errored.phase, 'error');
  assert.equal(canSubmitInteraction(errored), false);
  assert.equal(errored.retryable, false);
  assert.notEqual(interactionCardRenderKey(adapter),
    interactionCardRenderKey(entryFor(questionsWaterfall([questionItem()], { wait: { callId: 'call_1', timed: true } }))));
});

test('multi-session bookkeeping: current-session filter and other-session count only', () => {
  const a = parsedWaterfall(approvalWaterfall({ eventId: 'evt-a', agentId: 'session-a' }));
  const b1 = parsedWaterfall(approvalWaterfall({ eventId: 'evt-b1', agentId: 'session-b' }));
  const b2 = parsedWaterfall(approvalWaterfall({ eventId: 'evt-b2', agentId: 'session-b' }));
  let list = upsertInteraction([], a, 'c-1', 1, 1);
  list = upsertInteraction(list, b1, 'c-1', 2, 2);
  list = upsertInteraction(list, b2, 'c-1', 3, 3);
  assert.equal(list.length, 3);

  assert.deepEqual(interactionsForSession(list, 'session-a').map((e) => e.eventId), ['evt-a']);
  assert.deepEqual(interactionsForSession(list, 'session-b').map((e) => e.eventId), ['evt-b1', 'evt-b2']);
  assert.equal(interactionsForSession(list, 'session-other').length, 0);
  assert.equal(interactionsForSession(list, '').length, 0);
  assert.equal(countOpenInteractions(list, 'session-b'), 2);
  assert.equal(countOtherOpenInteractions(list, 'session-a'), 2);
  assert.equal(countOtherOpenInteractions(list, ''), 3);
  assert.equal(countOtherOpenInteractions(list, 'session-b'), 1);

  list = applyInteractionCancel(list, 'evt-b1');
  assert.equal(isInteractionOpen(findInteraction(list, 'evt-b1')!), false);
  assert.equal(countOtherOpenInteractions(list, 'session-a'), 1);
  assert.equal(countOtherOpenInteractions(list, ''), 2);
  assert.equal(interactionsForSession(list, 'session-b').length, 2, 'cancelled card can still be shown in its own session');
  // A disconnected card is still an open Host pending for counting purposes.
  list = markInteractionsDisconnected(list);
  assert.equal(countOpenInteractions(list, 'session-b'), 1);
  assert.equal(countOtherOpenInteractions(list, 'session-a'), 1);
});

test('visibleInteractionsForSession hides only terminal cancelled/submitted cards; counts and no-resend stay intact', () => {
  const a = parsedWaterfall(approvalWaterfall({ eventId: 'evt-a', agentId: 'session-a' }));
  const b = parsedWaterfall(approvalWaterfall({ eventId: 'evt-b', agentId: 'session-b' }));
  let list = upsertInteraction([], a, 'c-1', 1, 1);
  list = upsertInteraction(list, b, 'c-1', 2, 2);
  list = applyInteractionCancel(list, 'evt-b');

  assert.equal(interactionsForSession(list, 'session-b').length, 1,
    'all-phase session view is kept for diagnostics/tests');
  assert.equal(visibleInteractionsForSession(list, 'session-b').length, 0,
    'cancelled card no longer allocates the prompt panel');
  assert.deepEqual(visibleInteractionsForSession(list, 'session-a').map((entry) => entry.eventId), ['evt-a']);
  assert.equal(visibleInteractionsForSession(list, 'session-other').length, 0);
  assert.equal(visibleInteractionsForSession(list, '').length, 0);
  assert.equal(countOpenInteractions(list, 'session-b'), 0);
  assert.equal(countOtherOpenInteractions(list, 'session-a'), 0);

  let sent = markInteractionSending(list, 'evt-a', 'c-1');
  assert.deepEqual(visibleInteractionsForSession(sent, 'session-a').map((entry) => entry.phase), ['sending'],
    'in-flight sending card remains visible');
  sent = markInteractionSubmitted(sent, 'evt-a', 'c-1');
  assert.equal(visibleInteractionsForSession(sent, 'session-a').length, 0,
    'acknowledged submitted terminal card is also hidden from the panel');
  assert.equal(interactionsForSession(sent, 'session-a').length, 1,
    'all-phase session view still contains the submitted ack');
  assert.equal(canSubmitInteraction(findInteraction(sent, 'evt-a')!), false);
  assert.equal(markInteractionSending(sent, 'evt-a', 'c-1'), sent,
    'presentation filtering must not re-enable a settled card');

  const c = parsedWaterfall(approvalWaterfall({ eventId: 'evt-c', agentId: 'session-a' }));
  let disconnected = upsertInteraction([], c, 'c-1', 3, 3);
  disconnected = markInteractionsDisconnected(disconnected);
  assert.equal(visibleInteractionsForSession(disconnected, 'session-a').length, 1,
    'disconnected pending cards remain visible for the reconnect path');
  assert.equal(isInteractionOpen(disconnected[0]), true);
});

test('pending counts exclude acknowledged submitted cards; canSubmit guard is unchanged', () => {
  const a = parsedWaterfall(approvalWaterfall({ eventId: 'evt-a', agentId: 'session-a' }));
  const b = parsedWaterfall(approvalWaterfall({ eventId: 'evt-b', agentId: 'session-b' }));
  let list = upsertInteraction([], a, 'c-1', 1, 1);
  list = upsertInteraction(list, b, 'c-1', 2, 2);
  assert.equal(countOpenInteractions(list, 'session-b'), 1);
  assert.equal(countOtherOpenInteractions(list, 'session-a'), 1);
  assert.equal(countOtherOpenInteractions(list, ''), 2);

  // While sending, the card is still briefly counted.
  list = markInteractionSending(list, 'evt-b', 'c-1');
  assert.equal(isInteractionOpen(findInteraction(list, 'evt-b')!), true);
  assert.equal(countOpenInteractions(list, 'session-b'), 1);
  assert.equal(countOtherOpenInteractions(list, 'session-a'), 1);

  // Device bug: Host ok:true (submitted + acknowledged) was still counted as
  // "another session has 1 pending interaction" forever. It must not be.
  list = markInteractionSubmitted(list, 'evt-b', 'c-1');
  const submitted = findInteraction(list, 'evt-b')!;
  assert.equal(submitted.phase, 'submitted');
  assert.equal(submitted.acknowledged, true);
  assert.equal(isInteractionOpen(submitted), false);
  assert.equal(countOpenInteractions(list, 'session-b'), 0);
  assert.equal(countOtherOpenInteractions(list, 'session-a'), 0);
  assert.equal(countOtherOpenInteractions(list, ''), 1, 'session-a is still pending');
  assert.equal(interactionsForSession(list, 'session-b').length, 1, 'the submitted card is still shown in its session');

  // Only the counts changed. The no-resend guard is untouched.
  assert.equal(canSubmitInteraction(submitted), false);
  assert.equal(markInteractionSending(list, 'evt-b', 'c-1'), list);
  assert.equal(markInteractionSubmitted(list, 'evt-b', 'c-1'), list);
  assert.equal(markInteractionError(list, 'evt-b', 'c-1', 'late', '', true), list);

  // A submitted card that later disconnects keeps acknowledged=true and must
  // not resurrect the stale pending count. An unacknowledged pending card
  // (session-a) still counts after the same disconnect.
  const lost = markInteractionsDisconnected(list);
  const lostB = findInteraction(lost, 'evt-b')!;
  assert.equal(lostB.phase, 'disconnected');
  assert.equal(lostB.acknowledged, true);
  assert.equal(isInteractionOpen(lostB), false);
  assert.equal(countOpenInteractions(lost, 'session-b'), 0);
  assert.equal(countOtherOpenInteractions(lost, 'session-a'), 0);
  assert.equal(countOtherOpenInteractions(lost, ''), 1);
  assert.equal(isInteractionOpen(findInteraction(lost, 'evt-a')!), true);
});

test('open-count semantics: only cancelled and acknowledged entries are excluded', () => {
  const questionEntry = upsertInteraction([], parsedWaterfall(questionsWaterfall([questionItem()])), 'c-1', 3, 3)[0];
  const questionList = [questionEntry];
  assert.equal(isInteractionOpen(questionEntry), true); // pending
  const qSending = markInteractionSending(questionList, 'evt-question-1', 'c-1');
  assert.equal(isInteractionOpen(qSending[0]), true); // sending
  assert.equal(countOpenInteractions(qSending, 'session-1'), 1);
  const qRetry = markInteractionError(qSending, 'evt-question-1', 'c-1', 'retry', 'gateway/internal', true);
  assert.equal(isInteractionOpen(qRetry[0]), true); // retryable error
  assert.equal(countOpenInteractions(qRetry, 'session-1'), 1);
  const qFatal = markInteractionError(
    qSending, 'evt-question-1', 'c-1', 'go to computer', 'gateway/interactions-forbidden', false);
  assert.equal(isInteractionOpen(qFatal[0]), true); // fatal error still points at the computer
  const qUnsupported = upsertInteraction([], parsedWaterfall({
    type: 'waterfall', event: 'unknown/x', eventId: 'evt-u', agentId: 'session-1', request: {},
  }), 'c-1', 4, 4);
  assert.equal(isInteractionOpen(qUnsupported[0]), true); // unsupported
  const qDisc = markInteractionsDisconnected(qRetry);
  assert.equal(isInteractionOpen(qDisc[0]), true); // unacknowledged disconnected still needs attention
  assert.equal(countOpenInteractions(qDisc, 'session-1'), 1);
  const qCancel = applyInteractionCancel(qRetry, 'evt-question-1');
  assert.equal(isInteractionOpen(qCancel[0]), false);
  assert.equal(countOpenInteractions(qCancel, 'session-1'), 0);

  // acknowledged is excluded regardless of phase; cancelled is always excluded.
  const pending = questionEntry;
  assert.equal(isInteractionOpen({ ...pending, acknowledged: true }), false);
  assert.equal(isInteractionOpen({ ...pending, phase: 'cancelled', acknowledged: false }), false);
  assert.equal(isInteractionOpen({ ...pending, phase: 'cancelled', acknowledged: true }), false);
  // A submitted-but-not-acknowledged entry (not produced by the reducer) is
  // still counted; only the Host ok:true acknowledgement finishes it.
  assert.equal(isInteractionOpen({ ...pending, phase: 'submitted', acknowledged: false }), true);
});

// ---------------------------------------------------------------------------
// Result / stream error mapping
// ---------------------------------------------------------------------------

test('classifyRemoteEventResult: ok only means submitted; business errors stay retryable; transport is unknown', () => {
  const submitted = classifyRemoteEventResult({
    ok: true, hasBusinessError: false, code: '', message: '', phase: 'ready', status: 200,
  });
  assert.equal(submitted.state, 'submitted');
  assert.equal(submitted.retryable, false);
  assert.equal(submitted.text.includes('等待 Host 确认'), true);
  assert.equal(submitted.text.includes('已同意'), false);

  const forbidden = classifyRemoteEventResult({
    ok: false, hasBusinessError: true, code: 'gateway/interactions-forbidden', message: 'no', phase: 'protocol-error', status: 200,
  });
  assert.equal(forbidden.state, 'failed');
  assert.equal(forbidden.retryable, false);
  assert.equal(forbidden.text.includes('电脑端'), true);

  const unavailable = classifyRemoteEventResult({
    ok: false, hasBusinessError: true, code: 'gateway/invocation-unavailable', message: 'no', phase: 'protocol-error', status: 200,
  });
  assert.equal(unavailable.retryable, false);

  const stale = classifyRemoteEventResult({
    ok: false, hasBusinessError: true, code: 'gateway/internal',
    message: 'typert gateway: Remote event result identifies no active event stream',
    phase: 'protocol-error', status: 200,
  });
  assert.equal(stale.state, 'failed');
  assert.equal(stale.retryable, false);
  assert.equal(stale.text.includes('重连'), true);

  const generic = classifyRemoteEventResult({
    ok: false, hasBusinessError: true, code: 'gateway/internal', message: 'something else', phase: 'protocol-error', status: 200,
  });
  assert.equal(generic.state, 'failed');
  assert.equal(generic.retryable, true);
  assert.equal(generic.text.includes('something else'), true);

  const network = classifyRemoteEventResult({
    ok: false, hasBusinessError: false, code: '', message: '无法连接到 DSH', phase: 'network-error', status: 0,
  });
  assert.equal(network.state, 'uncertain');
  assert.equal(network.retryable, false);
  assert.equal(network.text.includes('不会自动重发'), true);
  assert.equal(network.text.includes('结果未知'), true);

  const protocol = classifyRemoteEventResult({
    ok: false, hasBusinessError: false, code: '', message: 'bad response', phase: 'protocol-error', status: 200,
  });
  assert.equal(protocol.state, 'uncertain');

  const unauthorized = classifyRemoteEventResult({
    ok: false, hasBusinessError: false, code: '', message: '', phase: 'unauthorized', status: 401,
  });
  assert.equal(unauthorized.state, 'failed');
  assert.equal(unauthorized.retryable, false);
  const forbiddenPhase = classifyRemoteEventResult({
    ok: false, hasBusinessError: false, code: '', message: '', phase: 'forbidden', status: 403,
  });
  assert.equal(forbiddenPhase.state, 'failed');
});

test('describeRemoteEventsStreamError maps known gateway errors to computer handoff or reconnect copy', () => {
  assert.equal(describeRemoteEventsStreamError('gateway/interactions-forbidden', 'x').includes('电脑端'), true);
  assert.equal(describeRemoteEventsStreamError('gateway/service-unavailable', 'x').includes('电脑端'), true);
  assert.equal(describeRemoteEventsStreamError('gateway/arguments-invalid', 'x').includes('arguments-invalid'), true);
  assert.equal(describeRemoteEventsStreamError('gateway/peer-disposed', 'x').includes('重连'), true);
  const generic = describeRemoteEventsStreamError('gateway/internal', 'boom');
  assert.equal(generic.includes('gateway/internal'), true);
  assert.equal(generic.includes('boom'), true);
  assert.equal(generic.includes('未处理项仍保留'), true);
});

// ---------------------------------------------------------------------------
// Static wiring assertions for the ArkUI page/component
// ---------------------------------------------------------------------------

test('page wiring: page-level $events open with empty args, single result call, token/clientId guards, stop points', () => {
  assert.ok(PAGE.includes("import { InteractionPromptView } from '../components/InteractionPromptView';"));
  assert.ok(PAGE.includes("REMOTE_EVENTS_ENDPOINT"));
  assert.equal(PAGE.includes("buildMuxOpen(this.eventsStreamId, REMOTE_EVENTS_ENDPOINT, {})"), true);
  assert.equal(PAGE.includes("sdk.call(REMOTE_EVENT_RESULT_ENDPOINT, args, 15000)"), true);
  // The result args builder is imported/used, never a hand-built request wrapper.
  assert.equal(PAGE.includes('buildRemoteEventResultArgs(clientId, eventId, outcome)'), true);
  assert.equal(PAGE.includes('parseRemoteEventValue(frame.value)'), true);
  assert.equal(PAGE.includes('eventsClientId'), true);
  assert.equal(PAGE.includes('this.eventsToken'), true);
  // only ONE call site for $events/result in the whole page
  assert.equal(PAGE.split('sdk.call(REMOTE_EVENT_RESULT_ENDPOINT').length - 1, 1);
  // lifecycle stops: aboutToDisappear + handleAuthOutcome + non-ready report
  assert.ok(PAGE.includes('this.stopRemoteEvents();\n    this.disposed = true;'));
  assert.ok(PAGE.includes('this.stopConversationFollow();\n      this.stopRemoteEvents();\n      this.phase = outcome.phase;'));
  assert.ok(PAGE.includes('} else if (report.phase !== \'ready\') {\n      this.stopRemoteEvents();'));
  // started from the ready path
  assert.ok(PAGE.includes('this.startWorkspaceFollow();\n      this.startRemoteEvents();'));
  // ready gate: clientId empty until ready; duplicate ready rejected
  assert.ok(PAGE.includes("if (this.eventsClientId.length > 0) {\n        this.failRemoteEvents(token, '交互通道协议错误：重复的 ready。');"));
  assert.ok(PAGE.includes("if (this.eventsClientId.length === 0) {\n      this.failRemoteEvents(token, '交互通道协议错误：ready 之前收到交互帧。');"));
  // switching sessions/backToList must not restart/stop the events stream
  const backToList = PAGE.slice(PAGE.indexOf('private backToList(): void {'), PAGE.indexOf('private resetHistoryCounts(): void {'));
  assert.equal(backToList.includes('RemoteEvents'), false);
  // reconnect is only user/Host-ready triggered, no timer retry
  assert.equal(PAGE.includes('setTimeout(() => {\n      this.startRemoteEvents();'), false);
  // no `next` outcome / delegation anywhere in the page
  assert.equal(/\bnextOutcome\b/.test(PAGE), false);
  assert.equal(PAGE.includes("kind: 'next'"), false);
  assert.equal(PAGE.includes('"kind":"next"'), false);
  // explicit approval decisions only
  assert.ok(PAGE.includes('buildApprovalOutcome(APPROVAL_ALLOWED_ONCE)'));
  assert.ok(PAGE.includes('buildApprovalOutcome(APPROVAL_REJECTED)'));
  assert.ok(PAGE.includes('isApprovalTargetConfirmed(target, entry.approval)'));
  assert.ok(PAGE.includes('isQuestionAnswerValid(entry.questions.questions, answer)'));
  // there is no automatic result submission on switch-to-web: callback only
  assert.ok(PAGE.includes('onSwitchToWeb: () => {\n        this.onSwitchToWeb();\n      },'));
  // the prompt is mounted before the composer in the history branch
  const shell = PAGE.slice(PAGE.indexOf('ShellMain() {'));
  const promptIndex = shell.indexOf('this.InteractionPromptPanel()');
  const composerIndex = shell.indexOf('this.ComposerBar()');
  assert.ok(promptIndex > 0 && composerIndex > promptIndex);
  // list screen hint is mounted too
  assert.ok(shell.includes('this.InteractionListHint()'));
  // other-session content is never rendered: component filters by session and count helper is used
  assert.ok(PAGE.includes('countOtherOpenInteractions(this.remoteInteractions, this.historySessionId)'));
  assert.ok(PAGE.includes('countOtherOpenInteractions(this.remoteInteractions, \'\')'));
  // conversation reconnect also manually reconnects the interaction channel
  assert.ok(PAGE.includes('this.startConversationFollow(this.historySessionId);\n              this.startRemoteEvents();'));
});

test('component wiring: explicit buttons/ids, disabled states, no auto submit, count-only other sessions', () => {
  assert.ok(VIEW.includes('interaction-approve-'));
  assert.ok(VIEW.includes('interaction-reject-'));
  assert.ok(VIEW.includes('interaction-submit-'));
  assert.ok(VIEW.includes('interaction-skip-'));
  assert.ok(VIEW.includes('interaction-custom-'));
  assert.ok(VIEW.includes('interaction-option-'));
  assert.ok(VIEW.includes('interaction-reconnect'));
  assert.ok(VIEW.includes('interaction-other-count'));
  assert.ok(VIEW.includes('visibleInteractionsForSession(this.interactions, this.sessionId)'));
  assert.ok(VIEW.includes('isApprovalTargetConfirmed(this.target(), request)'));
  assert.ok(VIEW.includes('encodeQuestionAnswer(questions, drafts)'));
  assert.ok(VIEW.includes('canSubmitInteraction(this.entry)'));
  assert.ok(VIEW.includes('INTERACTION_MISSING_TARGET_TEXT'));
  assert.ok(VIEW.includes('INTERACTION_UNSUPPORTED_TEXT'));
  assert.ok(VIEW.includes('等待 Host 确认'));
  assert.ok(VIEW.includes('INTERACTION_CANCELLED_TEXT'));
  assert.ok(VIEW.includes('去电脑端处理'));
  assert.ok(VIEW.includes('手动重连交互通道'));
  // no automatic submission hooks: the submit path is only the explicit button onClick
  assert.equal(VIEW.split('this.submit();').length - 1, 1);
  assert.equal(VIEW.split('this.onAnswer(this.entry.eventId, answer);').length - 1, 1);
  // no timers / no auto reconnect in the component
  assert.equal(VIEW.includes('setTimeout'), false);
  assert.equal(VIEW.includes("kind: 'next'"), false);
  // other sessions' content is never rendered inside the outer ForEach: cards() is session-filtered
  assert.ok(VIEW.includes('ForEach(this.cards()'));
});

test('render-key wiring: ForEach key includes phase/ack/error + target; disabled and phaseNote states are wired', () => {
  // The actual ForEach key must be the versioned helper, not the bare eventId
  // (ArkUI reuses same-key children and does not refresh their @Prop entry).
  assert.ok(VIEW.includes('interactionCardRenderKey(entry)'));
  assert.ok(VIEW.includes('interactionCardTargetRenderKey(entry, this.records)'));
  assert.ok(VIEW.includes('private cardKey(entry: RemoteInteractionEntry): string {'));
  assert.ok(VIEW.includes('}, (entry: RemoteInteractionEntry) => this.cardKey(entry))'));
  assert.equal(VIEW.includes('(entry: RemoteInteractionEntry) => entry.eventId)'), false);
  // one key rule for every card type (approval/questions/unsupported share it)
  assert.equal(VIEW.split('=> this.cardKey(entry)').length - 1, 1);

  // disabled states for the explicit actions
  assert.ok(VIEW.includes('.enabled(this.canAct())'));
  assert.ok(VIEW.includes('.enabled(this.canAllow())'));
  assert.ok(VIEW.includes('.enabled(this.canSubmit())'));
  assert.ok(VIEW.split('.enabled(this.canAct())').length - 1 >= 3);
  assert.equal(VIEW.split('.enabled(this.canAllow())').length - 1, 1);
  assert.equal(VIEW.split('.enabled(this.canSubmit())').length - 1, 1);

  // phaseNote renders submitted / cancelled / sending / error copy for both
  // approval and question cards.
  assert.equal(
    VIEW.split("return '已提交，等待 Host 确认。是否生效以 Host 取消帧或会话记录为准。';").length - 1, 2);
  assert.equal(VIEW.split('return INTERACTION_CANCELLED_TEXT;').length - 1, 2);
  assert.equal(VIEW.includes("if (this.entry.phase === 'sending') {"), true);
  assert.equal(VIEW.split('Text(this.phaseNote())').length - 1, 2);

  // question drafts survive the phase-driven card rebuild via the parent mirror
  assert.ok(VIEW.includes('initialDrafts: this.cachedDrafts(entry.eventId)'));
  assert.ok(VIEW.includes('onDraftChanged: (draft: QuestionDraftState) => {'));
  assert.ok(VIEW.includes('private rememberDraft(eventId: string, draft: QuestionDraftState): void'));
  assert.ok(VIEW.includes('aboutToAppear(): void {'));
});

test('timed/continued wiring: wait-claim lifecycle, one-shot timeout result, projection-only continued answers', () => {
  // exact wire endpoints (rc.4 Host, identical shape in rc.3)
  assert.ok(MODULE_TEXT.includes("USER_QUESTIONS_ATTACH_WAIT_ENDPOINT: string = 'userQuestions/attachWait'"));
  assert.ok(MODULE_TEXT.includes("USER_QUESTIONS_WATCH_TIMEOUT_ENDPOINT: string = 'userQuestions/watchTimeout'"));
  assert.ok(MODULE_TEXT.includes("USER_QUESTIONS_HOLD_TIMEOUT_ENDPOINT: string = 'userQuestions/holdTimeout'"));
  assert.ok(MODULE_TEXT.includes("USER_QUESTIONS_ANSWER_ENDPOINT: string = 'userQuestions/answer'"));
  assert.ok(MODULE_TEXT.includes("SESSION_PROJECTIONS_ENDPOINT: string = 'session/projections'"));
  assert.ok(PAGE.includes('USER_QUESTIONS_ATTACH_WAIT_ENDPOINT'));
  assert.ok(PAGE.includes('USER_QUESTIONS_WATCH_TIMEOUT_ENDPOINT'));
  assert.ok(PAGE.includes('USER_QUESTIONS_HOLD_TIMEOUT_ENDPOINT'));

  // Auxiliary mux streams on the SAME events socket are routed by streamId.
  assert.ok(PAGE.includes('const streamId: string = \'p205-\' + kind'));
  assert.ok(PAGE.includes('buildMuxOpen(streamId, endpoint, args)'));
  assert.ok(PAGE.includes('buildMuxCancel'));
  assert.ok(PAGE.includes('this.handleInteractionAuxFrame(frame, token);'));

  // Only wait.timed claims attachWait; only timeout:{} watches watchTimeout.
  const maybeOpen = PAGE.slice(
    PAGE.indexOf('private maybeOpenInteractionTimerForEntry('),
    PAGE.indexOf('private resumeInteractionTimersForHistory('));
  assert.ok(maybeOpen.includes('if (request.wait.timed) {'));
  assert.ok(maybeOpen.includes("this.openInteractionAux('wait', entry, request.wait.callId);"));
  assert.ok(maybeOpen.includes("this.openInteractionAux('timeout', entry, request.timeout.id);"));
  assert.ok(maybeOpen.includes("entry.phase !== 'pending'"));
  assert.ok(maybeOpen.includes("entry.timerKind !== 'none'"));
  const openAux = PAGE.slice(
    PAGE.indexOf('private openInteractionAux('),
    PAGE.indexOf('private maybeOpenInteractionTimerForEntry('));
  assert.ok(openAux.includes("this.screen !== 'history'"));
  assert.ok(openAux.includes("this.remoteEventState !== 'ready'"));
  assert.ok(openAux.includes('entry.agentId !== this.historySessionId'));
  assert.ok(openAux.includes('entry.clientId !== this.eventsClientId'));
  // Claim must be released on every scope exit: stop/fail/leave/session switch.
  const stopBlock = PAGE.slice(
    PAGE.indexOf('private stopRemoteEvents(): void {'),
    PAGE.indexOf('private handleRemoteEventsFrame('));
  assert.ok(stopBlock.includes('this.releaseAllInteractionAuxAndTimers(true);'));
  assert.ok(stopBlock.includes('this.releaseAllInteractionAuxAndTimers(false);'));
  const releaseBlock = PAGE.slice(
    PAGE.indexOf('private releaseAllInteractionAuxAndTimers('),
    PAGE.indexOf('private abandonInteractionAux('));
  assert.ok(releaseBlock.includes('this.stopInteractionTick();'));
  assert.ok(releaseBlock.includes('this.remoteInteractions = clearAllInteractionTimers(this.remoteInteractions);'));
  assert.ok(PAGE.includes('this.releaseAllInteractionAuxAndTimers(true);\n    this.clearContinuedQuestionsState();\n    this.historyToken += 1;'));
  assert.ok(PAGE.includes('this.releaseAllInteractionAuxAndTimers(true);\n    this.clearContinuedQuestionsState();\n    this.modelPickerOpen = false;'));
  assert.ok(PAGE.includes('this.releaseAllInteractionAuxAndTimers(true);\n      this.clearContinuedQuestionsState();\n    }\n    this.screen = next;'));

  // 1s page tick reads Date.now; every exit clears the interval (no leak).
  assert.ok(PAGE.includes('this.interactionTickTimer = setInterval(() => {\n        this.onInteractionTick();\n      }, 1000);'));
  assert.ok(PAGE.includes('clearInterval(this.interactionTickTimer);'));
  assert.ok(PAGE.includes('this.ensureInteractionTick();'));
  assert.ok(PAGE.includes('const now: number = Date.now();'));
  assert.ok(PAGE.includes('this.fireInteractionTimeout(dueWait[index]);'));
  // Wait deadline sends exactly one rejected ASK_TIMED_OUT via the existing
  // $events/result path; a blocking timeout deadline only marks expired.
  assert.equal(PAGE.split('buildQuestionTimeoutOutcome()').length - 1, 1);
  assert.ok(PAGE.includes('this.submitInteractionOutcome(eventId, buildQuestionTimeoutOutcome(), true);'));
  assert.ok(PAGE.includes("entry.timerState === 'expired' && !allowExpired"));
  assert.ok(PAGE.includes('entry.deadlineAt <= Date.now()'));
  assert.ok(PAGE.includes('this.onInteractionTick();\n      return;'));
  assert.ok(PAGE.includes('this.finishInteractionSend(eventId, timeoutExpired);'));
  const tick = PAGE.slice(
    PAGE.indexOf('private onInteractionTick(): void {'),
    PAGE.indexOf('private fireInteractionTimeout('));
  const timeoutStart = tick.indexOf("if (entry.timerKind === 'timeout') {");
  const waitStart = tick.indexOf("} else if (entry.timerKind === 'wait') {");
  assert.ok(timeoutStart >= 0 && waitStart > timeoutStart);
  const timeoutBranch = tick.slice(timeoutStart, waitStart);
  assert.ok(timeoutBranch.includes("'timeout', 'expired', 0"));
  assert.equal(timeoutBranch.includes('fireInteractionTimeout'), false);
  assert.equal(timeoutBranch.includes('submitInteractionOutcome'), false);

  // Continued projection is read fresh; migration/null/invalid keep cards.
  assert.ok(PAGE.includes('sdk.call(SESSION_PROJECTIONS_ENDPOINT, args, 15000)'));
  assert.ok(PAGE.includes('readUserQuestionsProjectionValue(outcome.value)'));
  assert.ok(PAGE.includes('reconcileContinuedQuestions(previousContinued, read.view, sessionId)'));
  assert.ok(PAGE.includes('dropClosedWaitInteractions(this.remoteInteractions, vanished)'));
  assert.ok(PAGE.includes('this.remoteInteractions = dropClosedWaitInteractions(this.remoteInteractions, callIds);'));
  assert.ok(PAGE.includes("if (read.kind === 'migration-required') {"));
  assert.ok(PAGE.includes('this.scheduleUserQuestionsProjectionRefresh();'));

  // userQuestions/answer path is isolated from $events/result.
  const continuedAnswer = PAGE.slice(
    PAGE.indexOf('private onContinuedAnswer('),
    PAGE.indexOf('private submitInteractionOutcome('));
  assert.ok(continuedAnswer.includes('sdk.call(USER_QUESTIONS_ANSWER_ENDPOINT, args, 15000)'));
  assert.equal(continuedAnswer.includes('REMOTE_EVENT_RESULT_ENDPOINT'), false);
  assert.equal(continuedAnswer.includes('submitInteractionOutcome('), false);
  assert.equal(continuedAnswer.includes('buildQuestionResultArgs'), false);
  assert.ok(continuedAnswer.includes("callId, 'queued'"));
  assert.ok(continuedAnswer.includes("callId, 'unavailable'"));
  assert.ok(continuedAnswer.includes('已交给 Agent，等待确认/生效'));
  assert.ok(continuedAnswer.includes('当前不能回答'));
  assert.ok(continuedAnswer.includes('不会自动重试'));
  assert.ok(continuedAnswer.includes('this.scheduleUserQuestionsProjectionRefresh();'));
  assert.ok(PAGE.includes('this.onContinuedAnswer(callId, answer);'));
  assert.ok(PAGE.includes('this.onInteractionHoldTimeout(eventId);'));

  // View: timer countdown is local @State (not part of the ForEach key), has
  // cleanup, expires block actions, and continued submit only calls its own path.
  assert.ok(VIEW.includes('@State nowMs: number = 0;'));
  assert.ok(VIEW.includes('this.countdownTimer = setInterval(() => {'));
  assert.ok(VIEW.includes('clearInterval(this.countdownTimer);'));
  assert.ok(VIEW.includes('aboutToDisappear(): void {'));
  assert.ok(VIEW.includes('this.nowMs = Date.now();'));
  assert.ok(VIEW.includes("private canAct(): boolean {\n    if (this.entry.timerState === 'expired') {"));
  assert.ok(VIEW.includes("if (this.entry.continuedCallId.length > 0) {"));
  assert.ok(VIEW.includes('this.onContinuedAnswer(this.entry.continuedCallId, answer);'));
  assert.ok(VIEW.includes('this.onHoldTimeout(this.entry.eventId);'));
  assert.ok(VIEW.includes('interaction-hold-'));
  assert.ok(VIEW.includes('interaction-continued-notice'));
  assert.ok(VIEW.includes('已交给 Agent，等待确认/生效'));
  assert.ok(VIEW.includes('当前不能回答'));
  assert.ok(VIEW.includes("this.entry.timerKind === 'wait' && this.entry.timerState === 'expired'"));
  assert.ok(VIEW.includes('attachWait'));
  assert.ok(VIEW.includes('watchTimeout'));
  assert.ok(VIEW.includes('session/projections'));
});

test('timed engage wiring: first edit freezes only the local wait deadline and keeps the claim', () => {
  assert.ok(MODULE_TEXT.includes('export function engageInteractionDeadline('));
  assert.ok(PAGE.includes('engageInteractionDeadline(this.remoteInteractions, eventId, now)'));
  const engage = PAGE.slice(
    PAGE.indexOf('private onInteractionEngage('),
    PAGE.indexOf('private fireInteractionTimeout('));
  assert.ok(engage.includes("if (entry.timerKind !== 'wait') {"),
    'only wait.timed may freeze; timeout/watchTimeout must keep the Host deadline');
  assert.ok(engage.includes('entry.agentId !== this.historySessionId'));
  assert.ok(engage.includes('entry.clientId !== this.eventsClientId'));
  assert.ok(engage.includes('this.ensureInteractionTick();'));
  assert.equal(engage.includes('releaseInteractionAux'), false, 'engaging must not release the claim');
  assert.equal(engage.includes('releaseAllInteractionAux'), false);
  assert.equal(engage.includes('buildMuxCancel'), false);
  assert.equal(engage.includes('REMOTE_EVENT_RESULT_ENDPOINT'), false);
  assert.ok(engage.includes("entry.timerState === 'active' && entry.deadlineAt > 0 && entry.deadlineAt <= now"));
  assert.ok(engage.includes('this.onInteractionTick();'),
    'an edit racing the deadline must run normal expiry rather than revive a late deadline');

  // Only still-active entries participate in the 1s tick / active-deadline scan.
  const tickOnly = PAGE.slice(
    PAGE.indexOf('private onInteractionTick(): void {'),
    PAGE.indexOf('private onInteractionEngage('));
  assert.ok(tickOnly.includes("entry.timerState !== 'active'"));
  assert.equal(tickOnly.includes("'engaged'"), false);
  const hasActive = PAGE.slice(
    PAGE.indexOf('private hasActiveInteractionDeadline(): boolean {'),
    PAGE.indexOf('private ensureInteractionTick(): void {'));
  assert.ok(hasActive.includes("entry.timerState === 'active'"));
  assert.equal(hasActive.includes("'engaged'"), false);
  assert.ok(PAGE.includes("entry.timerState === 'expired' && !allowExpired"));

  // First attachWait frame only ever turns opening -> active. An engaged entry
  // (opening -> engaged while the frame was in flight) must stay engaged.
  const waitFrameStart = PAGE.indexOf("if (aux.kind === 'wait') {");
  const waitFrameEnd = PAGE.indexOf('const timeoutFrame = parseTimeoutFrame(frame.value);', waitFrameStart);
  assert.ok(waitFrameStart >= 0 && waitFrameEnd > waitFrameStart);
  const waitFrame = PAGE.slice(waitFrameStart, waitFrameEnd);
  assert.ok(waitFrame.includes("if (entry.timerState !== 'opening') {\n        return;\n      }"));
  assert.ok(waitFrame.includes("'wait', 'active', deadline"));

  // An engaged stream that ends must become honestly 'lost' (no local timer).
  assert.ok(PAGE.includes("entry.timerState !== 'opening' && entry.timerState !== 'active'\n      && entry.timerState !== 'engaged'"));
  assert.ok(VIEW.includes('切走会释放 claim'));
  assert.ok(VIEW.includes('交互通道已断开：不再由本机计时；attachWait claim 已释放'));
  // A late claimed stream must not reactivate the countdown; the UI copy says
  // the local countdown stopped while attachWait still keeps Host paused.
  assert.ok(VIEW.includes('已开始作答：本机倒计时已停止；attachWait 仍保持，Host 计时暂停，仍可正常提交。'));

  // First edit path: QuestionPromptCard applyDraft -> root onDraftChanged ->
  // root onEngage -> page onInteractionEngage on the same eventId.
  const draftCallbackStart = VIEW.indexOf('onDraftChanged: (draft: QuestionDraftState) => {');
  const draftCallbackEnd = VIEW.indexOf('onAnswer: (eventId: string, answer: RemoteQuestionAnswerValue) => {', draftCallbackStart);
  assert.ok(draftCallbackStart >= 0 && draftCallbackEnd > draftCallbackStart);
  const draftCallback = VIEW.slice(draftCallbackStart, draftCallbackEnd);
  assert.ok(draftCallback.includes('this.rememberDraft(entry.eventId, draft);'));
  assert.ok(draftCallback.includes('this.onEngage(entry.eventId);'));
  assert.ok(VIEW.includes('onEngage: (eventId: string) => void = (eventId: string) => {};'));
  assert.ok(PAGE.includes('onEngage: (eventId: string) => {\n        this.onInteractionEngage(eventId);\n      },'));
  assert.ok(PAGE.includes('this.onInteractionEngage(eventId);'));
});

test('interaction panel lifecycle: cancelled/submitted terminal cards no longer allocate panel space', () => {
  assert.ok(MODULE_TEXT.includes('export function visibleInteractionsForSession('));
  assert.ok(MODULE_TEXT.includes("if (entry.phase === 'cancelled' || entry.phase === 'submitted')"));
  assert.ok(VIEW.includes('visibleInteractionsForSession(this.interactions, this.sessionId)'));
  assert.equal(VIEW.includes('interactionsForSession(this.interactions, this.sessionId)'), false);

  const panelStart = PAGE.indexOf('private interactionPanelVisible(): boolean {');
  const panelEnd = PAGE.indexOf('ReadReconnectBanner()', panelStart);
  assert.ok(panelStart >= 0 && panelEnd > panelStart);
  const panelVisible = PAGE.slice(panelStart, panelEnd);
  assert.ok(panelVisible.includes('visibleInteractionsForSession(this.remoteInteractions, sessionId).length > 0'));
  assert.equal(panelVisible.includes('this.remoteInteractions[index].agentId === sessionId'), false,
    'terminal entries must not keep the panel visible through the old any-entry loop');
  assert.ok(panelVisible.includes("if (this.remoteEventState === 'error')"));
  assert.ok(panelVisible.includes('for (let index = 0; index < this.continuedQuestions.length; index++)'));

  const cardsStart = VIEW.indexOf('private cards(): RemoteInteractionEntry[] {');
  const cardsEnd = VIEW.indexOf('private cardKey(entry: RemoteInteractionEntry): string {', cardsStart);
  assert.ok(cardsStart >= 0 && cardsEnd > cardsStart);
  const cardsFn = VIEW.slice(cardsStart, cardsEnd);
  assert.ok(cardsFn.includes('visibleInteractionsForSession(this.interactions, this.sessionId)'));
  assert.ok(cardsFn.includes('const continued: RemoteInteractionEntry[] = this.continuedCardsForSession();'));
  assert.ok(VIEW.includes('ForEach(this.cards()'));
});

test('layout smoke: component uses only theme color tokens and keeps explicit 44/48vp controls', () => {
  // $r('app.color.X') tokens only
  const tokens = [...VIEW.matchAll(/\$r\('app\.color\.([a-z_]+)'\)/g)].map((m) => m[1]);
  assert.ok(tokens.length > 0);
  const allowed = new Set([
    'bg_base', 'card', 'input_bg', 'border', 'divider', 'text_primary', 'text_secondary',
    'text_tertiary', 'text_disabled', 'brand', 'brand_text', 'brand_pressed', 'brand_tint',
    'on_brand_tint', 'on_brand', 'brand_border', 'input_focus_ring', 'warning', 'warning_bg',
    'warning_border', 'error', 'error_bg', 'error_border', 'scrim', 'shadow',
  ]);
  for (const token of tokens) {
    assert.equal(allowed.has(token), true, `unexpected color token: ${token}`);
  }
  assert.ok(VIEW.includes('TOUCH.buttonSecondary'));
  assert.ok(VIEW.includes('TOUCH.min'));
  assert.equal(VIEW.includes('enum '), false);
  assert.equal(/\bany\b/.test(MODULE_TEXT.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')), false);
  assert.equal(MODULE_TEXT.includes(' as any'), false);
});

test('EMPTY_INTERACTION placeholder is inert and never submittable', () => {
  assert.equal(EMPTY_INTERACTION.phase, 'unsupported');
  assert.equal(EMPTY_INTERACTION.approval, null);
  assert.equal(EMPTY_INTERACTION.questions, null);
  assert.equal(canSubmitInteraction(EMPTY_INTERACTION), false);
  assert.equal(canSubmitInteraction(null), false);
  assert.equal(canSubmitInteraction(undefined), false);
});
