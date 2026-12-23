import { util } from '@kit.ArkTS';
import { AmbientBackground } from '../components/AmbientBackground';
import {
  MuxCallbacks,
  MuxConnectOptions,
  MuxHeaderReport,
  NativeMuxClient,
} from '../services/NativeMuxClient';
import { MuxServerFrame, buildMuxOpen, parseMuxServerFrame } from '../core/protocol/mux';
import {
  FollowStreamState,
  applyFollowValue,
  createFollowState,
  markFollowEnded,
  markFollowError,
  markFollowSocketLost,
} from '../core/protocol/stream';
import { NativeSessionSdk, RpcCallOutcome } from '../services/NativeSessionSdk';
import {
  HistoryEntry,
  HistoryView,
  SessionEventsPage,
  SessionEventsQuery,
  extractHistoryView,
  parseSessionEventsPage,
} from '../core/protocol/history';
import {
  RunRoundSelector,
  RunRoundView,
  RunSummary,
  RunTurnEnd,
  buildRoundViews,
  describeTurnEnd,
  summarizeRun,
} from '../core/protocol/run';

const LOG_KEEP: number = 40;
const LOG_SHOW: number = 18;
const DEFAULT_FIRST_TEXT: string = 'P0-06-a7c31f';
const LONG_SECOND_TEXT: string =
  'P0-06 长文本（RUN-04）：请用大约 500 字，分点说明分布式系统中的线性一致性（linearizability）：定义、直观解释、一个满足的例子、一个不满足的例子，并比较它与顺序一致性的区别。请直接输出正文，不要调用工具，不要只写一句话。';
const TOOL_TEXT: string =
  '请用只读工具读取当前目录的 p06-note.txt，并原样告诉我其中的 nonce；不要修改任何文件。';

interface FollowAddressArg {
  kind: string;
  sessionId: string;
}

interface FollowRequestArg {
  address: FollowAddressArg;
  activate: boolean;
  assistantStream: boolean;
}

interface FollowArgs {
  request: FollowRequestArg;
}

interface CreateRequestArg {
  cwd: string;
}

interface CreateArgs {
  request: CreateRequestArg;
}

interface CreateValue {
  sessionId?: string;
  agentPreset?: string;
}

interface PromptTextPart {
  type: string;
  text: string;
}

interface PromptRequestArg {
  requestId: string;
  sessionId: string;
  mode: string;
  content: PromptTextPart[];
  clientTimeZone: string;
}

interface PromptArgs {
  request: PromptRequestArg;
}

interface AcceptedValue {
  accepted?: boolean;
}

interface CancelRequestArg {
  sessionId: string;
}

interface CancelArgs {
  request: CancelRequestArg;
}

interface RunRecord {
  kind: string;
  label: string;
  requestId: string;
  text: string;
  startCursor: number;
  observedAt: number;
  accepted: boolean;
  acceptedAt: number;
  rpcNote: string;
}

function two(value: number): string {
  return value < 10 ? '0' + value : '' + value;
}

function three(value: number): string {
  if (value < 10) {
    return '00' + value;
  }
  if (value < 100) {
    return '0' + value;
  }
  return '' + value;
}

function clockText(ms: number): string {
  const d: Date = new Date(ms);
  return two(d.getHours()) + ':' + two(d.getMinutes()) + ':' + two(d.getSeconds()) + '.' + three(d.getMilliseconds());
}

function clipText(text: string, max: number): string {
  if (text.length <= max) {
    return text;
  }
  return text.substring(0, max) + '…';
}

function clipTail(text: string, max: number): string {
  if (text.length <= max) {
    return text;
  }
  return '…' + text.substring(text.length - max);
}

function errorSummary(outcome: RpcCallOutcome): string {
  if (outcome.businessError !== null) {
    return outcome.businessError.code + ' · ' + outcome.businessError.message;
  }
  return outcome.phase + ' · status ' + outcome.status + ' · ' + outcome.message;
}

/**
 * P0-06 native minimal-session self-check screen (pure ArkUI, no WebView, no
 * full Web page): create a real test session via session/create, subscribe
 * before sending (session/follow with assistantStream), send a unique prompt
 * via session/prompt, watch persistent events + assistant-stream until
 * turn/end, send a second long prompt and stop it via session/cancel, trigger
 * a read-only tool (read), then read the final history back with
 * session/events and compare it with the followed window.
 *
 * Credentials: NativeSessionSdk/NativeMuxClient read the same-origin cookie
 * from the protected store; this page never sees or logs it. No automatic
 * retry of any write RPC: each send mints its own requestId and waits for the
 * user to act again.
 */
@Component
export struct SessionRunView {
  @Prop authority: string = '';
  @Prop origin: string = '';
  @Prop cwd: string = '';
  @Prop safeTop: number = 0;
  @Prop safeBottom: number = 0;
  onBack: () => void = () => {};

  @State wsState: string = 'idle';
  @State wsDetail: string = '尚未连接；先新建会话，再订阅。';
  @State handshakeText: string = '';
  @State socketErrorText: string = '';
  @State cwdText: string = '';
  @State createText: string = '尚未创建测试会话。';
  @State sessionId: string = '';
  @State snapshotText: string = '尚未订阅；订阅必须先于发送建立。';
  @State followText: string = '';
  @State statsText: string = '';
  @State progressText: string = '';
  @State streamText: string = '';
  @State turnText: string = '';
  @State cancelText: string = '';
  @State historyText: string = '';
  @State logText: string = '';
  @State promptInput: string = DEFAULT_FIRST_TEXT;

  @State isConnected: boolean = false;
  @State isConnecting: boolean = false;
  @State hasSession: boolean = false;
  @State hasSnapshot: boolean = false;
  @State snapUserCount: number = 0;
  @State snapInjectedUserCount: number = 0;
  @State snapAssistantCount: number = 0;
  @State snapTurnEndCount: number = 0;
  @State snapToolCallCount: number = 0;
  @State creating: boolean = false;
  @State sending: boolean = false;
  @State cancelling: boolean = false;
  @State readingHistory: boolean = false;
  @State firstSent: boolean = false;
  @State secondSent: boolean = false;
  @State toolSent: boolean = false;
  @State firstDone: boolean = false;
  @State secondActive: boolean = false;
  @State secondStopped: boolean = false;
  @State toolDone: boolean = false;
  @State prompted: boolean = false;

  private sdk: NativeSessionSdk | null = null;
  private mux: NativeMuxClient | null = null;
  private follow: FollowStreamState = createFollowState();
  private followId: string = '';
  private streamSeq: number = 0;
  private logs: string[] = [];
  private records: RunRecord[] = [];
  private openAt: number = 0;
  private snapshotAt: number = 0;
  private firstSendAt: number = 0;
  private textFrames: number = 0;
  private binaryFrames: number = 0;
  private malformedFrames: number = 0;
  private unknownFrames: number = 0;
  private sentFrames: number = 0;
  private cancelNote: string = '';
  private cancelAcceptedAt: number = 0;
  private stopSeenAt: number = 0;
  private stopWatchStarted: boolean = false;
  private stopWatchTimer: number = -1;
  private stopCursor: number = -1;
  private stopRecords: number = -1;
  private stopAssistants: number = -1;
  private stopStableText: string = '';

  aboutToAppear(): void {
    this.sdk = new NativeSessionSdk(this.origin);
    this.cwdText = this.cwd.length > 0
      ? '测试目录 cwd：' + this.displayPath(this.cwd) + '（来自会话列表的真实 cwd）'
      : '测试目录 cwd 为空：请先从会话列表选中一个测试会话，再进入本页。';
    this.promptInput = DEFAULT_FIRST_TEXT;
  }

  aboutToDisappear(): void {
    if (this.stopWatchTimer !== -1) {
      clearTimeout(this.stopWatchTimer);
      this.stopWatchTimer = -1;
    }
    const mux: NativeMuxClient | null = this.mux;
    this.mux = null;
    if (mux !== null) {
      mux.dispose('p06-leave').catch(() => {});
    }
  }

  private displayPath(path: string): string {
    const marker: string = '\\AppData\\Local\\Temp\\';
    const at: number = path.indexOf(marker);
    if (at >= 0) {
      return '%TEMP%\\' + path.substring(at + marker.length);
    }
    return path;
  }

  private pushLog(line: string): void {
    const entry: string = clockText(Date.now()) + '  ' + line;
    this.logs.push(entry);
    while (this.logs.length > LOG_KEEP) {
      this.logs.shift();
    }
    let text: string = '';
    const start: number = this.logs.length > LOG_SHOW ? this.logs.length - LOG_SHOW : 0;
    for (let index = start; index < this.logs.length; index++) {
      text += this.logs[index] + '\n';
    }
    this.logText = text;
  }

  private nextStreamId(prefix: string): string {
    this.streamSeq += 1;
    return prefix + '-' + this.streamSeq + '-' + Date.now().toString(36);
  }

  private wsTitle(): string {
    if (this.wsState === 'open') {
      return 'WebSocket 已连接（HTTP 101）';
    }
    if (this.wsState === 'connecting') {
      return '正在连接 WebSocket…';
    }
    if (this.wsState === 'closed') {
      return 'WebSocket 已关闭';
    }
    if (this.wsState === 'error') {
      return 'WebSocket 连接失败';
    }
    if (this.wsState === 'timeout') {
      return 'WebSocket 连接超时';
    }
    return 'WebSocket 未连接';
  }

  private wsColor(): ResourceColor {
    if (this.wsState === 'open') {
      return $r('app.color.brand');
    }
    if (this.wsState === 'connecting' || this.wsState === 'idle') {
      return $r('app.color.text_tertiary');
    }
    return $r('app.color.error');
  }

  private updateStats(): void {
    this.statsText = 'WS 文本帧 ' + this.textFrames + ' · 二进制 ' + this.binaryFrames + ' · 畸形 '
      + this.malformedFrames + ' · 未知 stream ' + this.unknownFrames + ' · 已发帧 ' + this.sentFrames;
  }

  private followArgsFor(sessionId: string): FollowArgs {
    const address: FollowAddressArg = { kind: 'session', sessionId: sessionId };
    const request: FollowRequestArg = { address: address, activate: true, assistantStream: true };
    return { request: request };
  }

  private sendRawFrame(text: string): void {
    const mux: NativeMuxClient | null = this.mux;
    if (mux === null) {
      this.pushLog('发送失败：WS 对象不存在');
      return;
    }
    this.sentFrames += 1;
    this.updateStats();
    mux.send(text).then((ok: boolean) => {
      if (!ok) {
        this.pushLog('发送失败（WS 未连接）');
      }
    }).catch(() => {
      this.pushLog('发送异常');
    });
  }

  private sendOpenFrame(streamId: string, endpoint: string, args: Object): void {
    const text: string = buildMuxOpen(streamId, endpoint, args);
    this.pushLog('open ' + endpoint + ' · ' + streamId);
    this.sendRawFrame(text);
  }

  private resetForSubscribe(): void {
    this.follow = createFollowState();
    this.followId = '';
    this.textFrames = 0;
    this.binaryFrames = 0;
    this.malformedFrames = 0;
    this.unknownFrames = 0;
    this.sentFrames = 0;
    this.openAt = 0;
    this.snapshotAt = 0;
    this.hasSnapshot = false;
    this.snapUserCount = 0;
    this.snapInjectedUserCount = 0;
    this.snapAssistantCount = 0;
    this.snapTurnEndCount = 0;
    this.snapToolCallCount = 0;
    this.snapshotText = '尚未收到 follow snapshot（订阅进行中…）。';
    this.handshakeText = '';
    this.socketErrorText = '';
    this.followText = '';
    this.streamText = '';
    this.turnText = '';
    this.cancelText = '';
    this.cancelNote = '';
    this.cancelAcceptedAt = 0;
    this.stopSeenAt = 0;
    this.stopWatchStarted = false;
    this.stopWatchCompleted = false;
    if (this.stopWatchTimer !== -1) {
      clearTimeout(this.stopWatchTimer);
      this.stopWatchTimer = -1;
    }
    this.stopCursor = -1;
    this.stopRecords = -1;
    this.stopAssistants = -1;
    this.stopStableText = '';
    this.updateStats();
  }

  private doCreateSession(): void {
    if (this.creating || this.hasSession) {
      return;
    }
    if (this.cwd.length === 0) {
      this.createText = '创建被拒绝：没有测试目录 cwd（请从会话列表选中测试会话后重进）。';
      return;
    }
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null) {
      return;
    }
    this.creating = true;
    const startedAt: number = Date.now();
    this.createText = '正在调用 session/create（cwd 来自会话列表；不自动重试）…';
    this.pushLog('POST session/create · cwd=' + this.displayPath(this.cwd));
    const args: CreateArgs = { request: { cwd: this.cwd } };
    sdk.call('session/create', args, 15000).then((outcome: RpcCallOutcome) => {
      this.creating = false;
      if (!outcome.ok) {
        this.createText = 'session/create 失败（' + errorSummary(outcome) + '）· 未自动重试；可人工再点一次（无幂等键，重试前建议回读 session/list）。';
        this.pushLog('create 失败：' + errorSummary(outcome));
        return;
      }
      let value: CreateValue = {};
      if (outcome.value !== null) {
        value = outcome.value as CreateValue;
      }
      const sid: string = typeof value.sessionId === 'string' ? value.sessionId : '';
      if (sid.length === 0) {
        this.createText = 'session/create 响应缺少 sessionId（协议异常）；未重试。';
        this.pushLog('create 响应缺少 sessionId');
        return;
      }
      const preset: string = typeof value.agentPreset === 'string' ? value.agentPreset : '（未返回）';
      this.sessionId = sid;
      this.hasSession = true;
      const elapsed: number = Date.now() - startedAt;
      this.createText = '已创建测试会话：' + sid + '\n耗时 ' + elapsed + ' ms · agentPreset=' + preset
        + ' · 请求 cwd=' + this.displayPath(this.cwd) + ' · 未自动重试';
      this.pushLog('created ' + sid + ' · ' + elapsed + ' ms');
    }).catch(() => {
      this.creating = false;
      this.createText = 'session/create 异常（回执不确定）：不自动重发；请先回读 session/list 确认是否已创建。';
      this.pushLog('create 异常（不自动重发）');
    });
  }

  private startSubscribe(): void {
    if (this.isConnecting || this.isConnected || !this.hasSession || this.prompted) {
      return;
    }
    if (this.mux !== null && this.mux.isBusy()) {
      return;
    }
    this.mux = null;
    this.resetForSubscribe();
    this.wsState = 'connecting';
    this.isConnecting = true;
    this.wsDetail = '正在连接 ws://' + this.authority + '/api/remote.mux（同源 Cookie 来自受保护存储；Origin 由 Network Kit 生成）…';
    const mux: NativeMuxClient = new NativeMuxClient(this.origin);
    this.mux = mux;
    const callbacks: MuxCallbacks = {
      onOpen: () => {
        this.handleOpen();
      },
      onHeaders: (report: MuxHeaderReport) => {
        this.handleHeaders(report);
      },
      onText: (text: string) => {
        this.handleText(text);
      },
      onBinary: (byteLength: number) => {
        this.binaryFrames += 1;
        this.pushLog('收到二进制帧 ' + byteLength + ' B（mux 仅文本；不解析，标记协议异常）');
        this.updateStats();
      },
      onClosed: (code: number, reason: string) => {
        this.handleClosed(code, reason);
      },
      onError: (code: number, data: string, message: string) => {
        this.handleSocketError(code, data, message);
      },
      onTimeout: (phase: string) => {
        this.handleTimeout(phase);
      },
    };
    const options: MuxConnectOptions = { cookie: true, originPort: true };
    this.pushLog('connect WS（cookie=yes · supportOriginPort=true · ping 5s/pong 3s）');
    mux.connect(callbacks, options).then((requested: boolean) => {
      if (!requested && this.isConnecting) {
        this.isConnecting = false;
        this.wsState = 'error';
        this.wsDetail = 'connect() 未创建连接请求（见下方错误/日志）。';
      }
    }).catch(() => {
      if (this.isConnecting) {
        this.isConnecting = false;
        this.wsState = 'error';
        this.wsDetail = 'connect() 抛出异常。';
      }
    });
  }

  private handleHeaders(report: MuxHeaderReport): void {
    this.handshakeText = '握手响应头 ' + report.headerCount + ' 个：Sec-WebSocket-Accept ' + (report.hasAccept ? '存在' : '缺失')
      + ' · Sec-WebSocket-Extensions ' + (report.hasExtensions ? '存在' : '不存在（无压缩协商）')
      + ' · Sec-WebSocket-Protocol ' + (report.hasProtocol ? '存在' : '不存在')
      + ' · Set-Cookie ' + (report.hasSetCookie ? '存在' : '不存在');
    this.pushLog('headers：' + report.headerCount + ' 个 · accept=' + String(report.hasAccept)
      + ' extensions=' + String(report.hasExtensions));
  }

  private handleOpen(): void {
    this.isConnecting = false;
    this.isConnected = true;
    this.wsState = 'open';
    this.openAt = Date.now();
    this.followId = this.nextStreamId('follow');
    this.follow = createFollowState();
    this.wsDetail = 'WS open（HTTP 101）· ' + clockText(this.openAt) + ' · 已发送 follow open（等待首快照）';
    this.pushLog('WS open（101）· follow open ' + this.followId);
    this.sendOpenFrame(this.followId, 'session/follow', this.followArgsFor(this.sessionId));
    this.refreshAll();
  }

  private handleText(text: string): void {
    this.textFrames += 1;
    const outcome = parseMuxServerFrame(text);
    if (!outcome.ok || outcome.frame === null) {
      this.malformedFrames += 1;
      this.pushLog('畸形 server 帧：' + outcome.problem);
      this.updateStats();
      return;
    }
    const frame: MuxServerFrame = outcome.frame;
    if (frame.streamId === this.followId && this.followId.length > 0) {
      this.handleFollowFrame(frame);
    } else {
      this.unknownFrames += 1;
      this.pushLog('未知 streamId 的 ' + frame.type + ' 帧（已忽略）');
    }
    this.updateStats();
    this.refreshAll();
  }

  private handleFollowFrame(frame: MuxServerFrame): void {
    const now: number = Date.now();
    if (frame.type === 'error' && frame.error !== null) {
      this.follow = markFollowError(this.follow, frame.error.code, frame.error.message, '', now);
      this.pushLog('follow error：' + frame.error.code);
      return;
    }
    if (frame.type === 'end') {
      this.follow = markFollowEnded(this.follow, now);
      this.pushLog('follow end 帧');
      return;
    }
    if (frame.type !== 'item') {
      return;
    }
    const applied = applyFollowValue(this.follow, frame.value, now);
    this.follow = applied.state;
    if (!applied.ok) {
      this.pushLog('follow item 非法：' + applied.problem);
      return;
    }
    if (applied.state.lastValueKind === 'snapshot') {
      this.snapshotAt = Date.now();
      this.hasSnapshot = true;
      const initial: RunSummary = summarizeRun(applied.state.records);
      this.snapUserCount = initial.userMessages.length;
      this.snapInjectedUserCount = initial.injectedUserMessages;
      this.snapAssistantCount = initial.assistantMessages.length;
      this.snapTurnEndCount = initial.turnEnds.length;
      this.snapToolCallCount = initial.toolCalls.length;
      this.pushLog('follow snapshot cursor ' + applied.state.snapshotCursor + ' records ' + applied.state.snapshotRecords);
    } else if (applied.state.lastValueKind === 'event') {
      const record = this.follow.records.length > 0 ? this.follow.records[this.follow.records.length - 1] : null;
      const type: string = record === null ? 'event' : record.type;
      this.pushLog('follow event seq ' + applied.state.lastSeq + ' · ' + type);
    } else if (applied.state.lastValueKind === 'assistant-stream') {
      this.pushLog('assistant-stream rev ' + applied.state.assistantRevision + ' · 文本 ' + applied.state.textDeltaChars + ' 字');
    }
  }

  private handleClosed(code: number, reason: string): void {
    this.isConnected = false;
    this.isConnecting = false;
    if (this.wsState !== 'timeout') {
      this.wsState = 'closed';
    }
    this.wsDetail = 'WS 已关闭：code ' + code + ' · reason「' + reason + '」· ' + clockText(Date.now());
    this.follow = markFollowSocketLost(this.follow, Date.now());
    this.pushLog('WS closed code=' + code + ' reason=' + reason);
    this.refreshAll();
  }

  private handleSocketError(code: number, data: string, message: string): void {
    this.socketErrorText = 'socket error：code ' + code + ' · data ' + (data.length > 0 ? data : '（空）')
      + ' · message ' + message;
    this.pushLog('WS error code=' + code + ' data=' + data);
    if (!this.isConnected) {
      this.isConnecting = false;
      this.wsState = 'error';
      this.wsDetail = this.socketErrorText;
    }
  }

  private handleTimeout(phase: string): void {
    this.pushLog('超时：' + phase);
    if (phase === 'open') {
      this.isConnecting = false;
      this.isConnected = false;
      this.wsState = 'timeout';
      this.wsDetail = '8 s 内未收到 101（open 看门狗超时）。';
    } else if (phase === 'first-data') {
      this.pushLog('101 后 10 s 未收到首个可解码业务文本帧');
    }
  }

  private recordIndex(kind: string): number {
    for (let index = 0; index < this.records.length; index++) {
      if (this.records[index].kind === kind) {
        return index;
      }
    }
    return -1;
  }

  private buildSnapshotText(summary: RunSummary): string {
    if (this.follow.snapshotCount === 0) {
      return '尚未收到 follow snapshot（订阅进行中或失败）· 用户消息 ' + summary.userMessages.length
        + ' · turn/end ' + summary.turnEnds.length;
    }
    const cwdMatch: string = this.follow.headerCwd === this.cwd ? '是' : '否';
    let text: string = '首快照 ' + clockText(this.snapshotAt) + '：cursor ' + this.follow.snapshotCursor
      + ' · records ' + this.follow.snapshotRecords + ' · hasMore ' + String(this.follow.hasMore)
      + ' · header cwd 回读=' + cwdMatch + ' · title「' + (this.follow.title.length > 0 ? this.follow.title : '（空）') + '」\n';
    text += '初始窗口（快照时）：user/message ' + this.snapUserCount + '（注入另计 ' + this.snapInjectedUserCount
      + '）· assistant/message ' + this.snapAssistantCount + ' · turn/end ' + this.snapTurnEndCount
      + ' · tool/call ' + this.snapToolCallCount + '（新会话初始应无对话消息）\n';
    text += '当前窗口：user/message ' + summary.userMessages.length + ' · assistant/message '
      + summary.assistantMessages.length + ' · turn/end ' + summary.turnEnds.length
      + ' · tool/call ' + summary.toolCalls.length + '\n';
    if (this.firstSendAt > 0 && this.snapshotAt > 0) {
      text += '时间顺序：WS open ' + clockText(this.openAt) + ' → 首快照 ' + clockText(this.snapshotAt)
        + ' → 首次发送 ' + clockText(this.firstSendAt) + '（晚于快照 ' + (this.firstSendAt - this.snapshotAt)
        + ' ms；订阅先于发送=' + (this.snapshotAt < this.firstSendAt ? '是' : '否') + '）';
    } else if (this.firstSendAt === 0) {
      text += '时间顺序：WS open ' + (this.openAt > 0 ? clockText(this.openAt) : '—')
        + ' → 首快照 ' + (this.snapshotAt > 0 ? clockText(this.snapshotAt) : '—') + ' → 首次发送：尚未发送（待验证订阅先于发送）';
    }
    return text;
  }

  private updateDerivedFromRounds(views: RunRoundView[]): void {
    let firstDone: boolean = false;
    let secondActive: boolean = false;
    let secondStopped: boolean = false;
    let toolDone: boolean = false;
    let secondView: RunRoundView | null = null;
    for (let index = 0; index < this.records.length; index++) {
      const rec: RunRecord = this.records[index];
      const view: RunRoundView = views[index];
      if (rec.kind === 'first' && view.turnEnd !== null) {
        firstDone = true;
      }
      if (rec.kind === 'second') {
        secondView = view;
        if (view.turnEnd !== null) {
          secondStopped = true;
        } else if (rec.accepted) {
          secondActive = true;
        }
      }
      if (rec.kind === 'tool' && view.turnEnd !== null) {
        toolDone = true;
      }
    }
    this.firstDone = firstDone;
    this.secondActive = secondActive;
    this.secondStopped = secondStopped;
    this.toolDone = toolDone;

    if (secondView !== null && secondView.turnEnd !== null) {
      const end: RunTurnEnd = secondView.turnEnd as RunTurnEnd;
      if (this.stopSeenAt === 0) {
        this.stopSeenAt = Date.now();
      }
      if (!this.stopWatchStarted) {
        this.stopWatchStarted = true;
        this.stopCursor = this.follow.cursor;
        this.stopRecords = this.follow.records.length;
        this.stopAssistants = summarizeRun(this.follow.records).assistantMessages.length;
      }
      let text: string = '停止判据：turn/end seq ' + end.seq + ' · ' + describeTurnEnd(end) + '（Host 事件，不是仅 UI 文案）';
      if (end.kind === 'aborted') {
        text += ' · 取消已生效';
      } else {
        text += ' · 注意：非 aborted 结束';
      }
      if (this.cancelAcceptedAt > 0 && this.stopSeenAt > 0) {
        text += ' · cancel 受理→turn/end 可见 ' + (this.stopSeenAt - this.cancelAcceptedAt) + ' ms';
      }
      if (this.stopStableText.length > 0) {
        text += '\n' + this.stopStableText;
      }
      this.cancelText = text;
      if (this.stopWatchTimer === -1 && !this.stopWatchDone()) {
        this.stopWatchTimer = setTimeout(() => {
          this.stopWatchTimer = -1;
          const nowSummary: RunSummary = summarizeRun(this.follow.records);
          const same: boolean = this.follow.cursor === this.stopCursor
            && this.follow.records.length === this.stopRecords
            && nowSummary.assistantMessages.length === this.stopAssistants;
          this.stopStableText = '停止后 1.5 s：cursor ' + this.follow.cursor + ' / records ' + this.follow.records.length
            + ' / assistant ' + nowSummary.assistantMessages.length + ' → '
            + (same ? '冻结未变（不再继续增）' : '发生变化（请检查是否仍在运行）');
          this.stopWatchCompleted = true;
          this.refreshAll();
        }, 1500);
      }
    } else if (this.cancelNote.length > 0) {
      this.cancelText = this.cancelNote + ' · 等待 Host 的 turn/end（停止以 turn/end 为准）';
    } else if (secondActive) {
      this.cancelText = '第二条运行中：尽快点「停止本轮（session/cancel）」；停止以 Host turn/end reason.kind=aborted 为准。';
    } else {
      this.cancelText = '';
    }
  }

  private stopWatchCompleted: boolean = false;

  private stopWatchDone(): boolean {
    return this.stopWatchCompleted;
  }

  private refreshAll(): void {
    const summary: RunSummary = summarizeRun(this.follow.records);
    const selectors: RunRoundSelector[] = [];
    for (let index = 0; index < this.records.length; index++) {
      const rec: RunRecord = this.records[index];
      const selector: RunRoundSelector = { requestId: rec.requestId, startCursor: rec.startCursor };
      selectors.push(selector);
    }
    const views: RunRoundView[] = buildRoundViews(summary, selectors);
    this.updateDerivedFromRounds(views);

    let progress: string = '';
    for (let index = 0; index < this.records.length; index++) {
      const rec: RunRecord = this.records[index];
      const view: RunRoundView = views[index];
      progress += '【' + rec.label + '】\n';
      progress += 'requestId=' + rec.requestId + '\n';
      progress += (rec.rpcNote.length > 0 ? rec.rpcNote : '尚未发送') + '\n';
      if (view.userSeq >= 0) {
        progress += 'user/message seq ' + view.userSeq + ' · rpcId 匹配=是 · 同 rpcId 条数='
          + view.duplicateCount + '（重复 ' + (view.duplicateCount - 1) + '）· 文本「'
          + clipText(view.userText, 100) + '」\n';
      } else {
        progress += 'user/message：尚未见到 rpcId 匹配的事件（等待 Host 落日志）\n';
      }
      if (view.assistantMessages.length > 0) {
        for (let i = 0; i < view.assistantMessages.length; i++) {
          const msg = view.assistantMessages[i];
          progress += 'assistant/message seq ' + msg.seq + ' · 文本 ' + msg.text.length + ' 字「'
            + clipText(msg.text, 90) + '」' + (msg.toolCallBlocks > 0 ? ' · tool-call 块 ' + msg.toolCallBlocks : '') + '\n';
        }
      } else {
        progress += 'assistant/message：尚无\n';
      }
      for (let i = 0; i < view.toolCalls.length; i++) {
        const call = view.toolCalls[i];
        progress += 'tool/call seq ' + call.seq + ' · name=' + call.name + ' · callId=' + call.callId
          + ' · arguments=' + clipText(call.arguments, 120) + '\n';
      }
      for (let i = 0; i < view.toolResults.length; i++) {
        const result = view.toolResults[i];
        progress += 'tool/result seq ' + result.seq + ' · callId=' + result.callId + ' · isError=' + String(result.isError)
          + ' · 文本 ' + result.text.length + ' 字「' + clipText(result.text, 100) + '」\n';
      }
      if (view.turnEnd !== null) {
        progress += 'turn/end seq ' + view.turnEnd.seq + ' · ' + describeTurnEnd(view.turnEnd)
          + '（turn ' + view.turnEnd.turn + '）\n';
      } else {
        progress += 'turn/end：尚未到达\n';
      }
      if (rec.kind === 'second' && this.stopStableText.length > 0) {
        progress += this.stopStableText + '\n';
      }
    }
    this.progressText = progress;

    let stream: string = 'assistant-stream：帧 ' + this.follow.assistantFrames + '（start ' + this.follow.assistantStartFrames
      + ' / chunk ' + this.follow.assistantChunkFrames + ' / end ' + this.follow.assistantEndFrames + '）· revision '
      + this.follow.assistantRevision + ' · 缺口 ' + this.follow.assistantRevisionGaps + ' · 文本增量 '
      + this.follow.textDeltaChars + ' 字';
    if (this.follow.streamedText.length > 0) {
      stream += '\n流式文本（尾部）：' + clipTail(this.follow.streamedText, 90);
    }
    if (this.follow.assistantOutcome.length > 0) {
      stream += '\noutcome：' + this.follow.assistantOutcome;
    }
    this.streamText = stream;

    let turn: string = 'turn/end 记录：';
    if (summary.turnEnds.length === 0) {
      turn += '尚无';
    } else {
      for (let index = 0; index < summary.turnEnds.length; index++) {
        const end = summary.turnEnds[index];
        if (index > 0) {
          turn += '；';
        }
        turn += 'seq ' + end.seq + ' ' + describeTurnEnd(end) + '（turn ' + end.turn + '）';
      }
    }
    this.turnText = turn;

    let follow: string = 'follow · ' + this.follow.phase + ' · cursor ' + this.follow.cursor + ' · records '
      + this.follow.records.length + '（快照 ' + this.follow.snapshotRecords + '）· 追加 ' + this.follow.appendedEvents
      + ' · event 帧 ' + this.follow.eventFrames + ' · 重复 ' + this.follow.duplicateEvents + ' · 缺口 '
      + this.follow.gapEvents + ' · unknown ' + this.follow.unknownValues + ' · malformed '
      + this.follow.malformedValues;
    if (this.follow.errorCode.length > 0) {
      follow += '\nerror：' + this.follow.errorCode + ' · ' + this.follow.errorMessage;
    }
    this.followText = follow;
    this.snapshotText = this.buildSnapshotText(summary);
    this.updateStats();
  }

  private sendPrompt(kind: string, label: string, text: string): void {
    if (!this.isConnected || !this.hasSnapshot || this.sending) {
      return;
    }
    if (text.trim().length === 0) {
      this.pushLog('prompt 为空，未发送');
      return;
    }
    if (kind === 'second' && this.secondActive) {
      return;
    }
    if (kind === 'tool' && this.secondActive) {
      this.pushLog('第二条仍在运行；先停止并等 turn/end 后再发只读工具提示');
      return;
    }
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null) {
      return;
    }
    const requestId: string = util.generateRandomUUID(false);
    const startCursor: number = this.follow.cursor;
    const rec: RunRecord = {
      kind: kind,
      label: label,
      requestId: requestId,
      text: text,
      startCursor: startCursor,
      observedAt: Date.now(),
      accepted: false,
      acceptedAt: 0,
      rpcNote: '已 POST session/prompt（queue）· ' + clockText(Date.now()) + ' · 等待回执（不自动重发）…',
    };
    this.records.push(rec);
    if (kind === 'first') {
      this.firstSent = true;
      this.firstSendAt = Date.now();
    } else if (kind === 'second') {
      this.secondSent = true;
    } else if (kind === 'tool') {
      this.toolSent = true;
    }
    this.prompted = true;
    this.sending = true;
    this.pushLog('POST session/prompt · ' + kind + ' · requestId=' + requestId + ' · startCursor=' + startCursor);
    this.refreshAll();
    const part: PromptTextPart = { type: 'text', text: text };
    const args: PromptArgs = {
      request: {
        requestId: requestId,
        sessionId: this.sessionId,
        mode: 'queue',
        content: [part],
        clientTimeZone: 'Asia/Shanghai',
      },
    };
    const sentAt: number = Date.now();
    sdk.call('session/prompt', args, 20000).then((outcome: RpcCallOutcome) => {
      this.sending = false;
      const now: number = Date.now();
      if (!outcome.ok) {
        rec.rpcNote = 'session/prompt 失败：' + errorSummary(outcome) + ' · 不自动重发；若回执不确定，请回读 events 的 rpcId 后再由用户决定';
        this.pushLog('prompt ' + kind + ' 失败：' + errorSummary(outcome) + '（不自动重发）');
        this.refreshAll();
        return;
      }
      let value: AcceptedValue = {};
      if (outcome.value !== null) {
        value = outcome.value as AcceptedValue;
      }
      if (value.accepted !== true) {
        rec.rpcNote = 'session/prompt 回执缺少 accepted:true（协议异常）· 不自动重发';
        this.pushLog('prompt ' + kind + ' 回执异常');
        this.refreshAll();
        return;
      }
      rec.accepted = true;
      rec.acceptedAt = now;
      rec.rpcNote = 'session/prompt 回执 accepted:true @ ' + clockText(now) + '（' + (now - sentAt)
        + ' ms）· 仅表示已进入 Agent inbox，不是完成';
      this.pushLog('prompt ' + kind + ' accepted:true · ' + (now - sentAt) + ' ms');
      this.refreshAll();
    }).catch(() => {
      this.sending = false;
      rec.rpcNote = 'session/prompt 异常（回执不确定）：不自动重发；请回读 session/events 找本 requestId 的 user/message';
      this.pushLog('prompt ' + kind + ' 异常（不自动重发）');
      this.refreshAll();
    });
  }

  private doCancelSecond(): void {
    if (!this.isConnected || this.cancelling || this.cancelAcceptedAt > 0) {
      return;
    }
    if (!this.secondActive) {
      this.pushLog('未处于运行中的第二条，cancel 被忽略');
      return;
    }
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null) {
      return;
    }
    this.cancelling = true;
    const args: CancelArgs = { request: { sessionId: this.sessionId } };
    this.cancelNote = '正在 POST session/cancel…';
    this.pushLog('POST session/cancel · 第二条');
    this.refreshAll();
    sdk.call('session/cancel', args, 10000).then((outcome: RpcCallOutcome) => {
      this.cancelling = false;
      if (!outcome.ok) {
        this.cancelNote = 'session/cancel 失败：' + errorSummary(outcome) + ' · 停止未确认';
        this.pushLog('cancel 失败：' + errorSummary(outcome));
        this.refreshAll();
        return;
      }
      let value: AcceptedValue = {};
      if (outcome.value !== null) {
        value = outcome.value as AcceptedValue;
      }
      if (value.accepted !== true) {
        this.cancelNote = 'session/cancel 回执缺少 accepted:true（协议异常）';
        this.pushLog('cancel 回执异常');
        this.refreshAll();
        return;
      }
      this.cancelAcceptedAt = Date.now();
      this.cancelNote = 'session/cancel 回执 accepted:true @ ' + clockText(this.cancelAcceptedAt)
        + '（仅受理回执；停止以 turn/end 为准）';
      this.pushLog('cancel accepted:true（等待 turn/end）');
      this.refreshAll();
    }).catch(() => {
      this.cancelling = false;
      this.cancelNote = 'session/cancel 异常（回执不确定）：停止未确认；不自动重发';
      this.pushLog('cancel 异常（不自动重发）');
      this.refreshAll();
    });
  }

  private doReadHistory(): void {
    if (this.readingHistory || this.sessionId.length === 0) {
      return;
    }
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null) {
      return;
    }
    this.readingHistory = true;
    this.historyText = '正在只读回读 session/events（maxMessages=200）…';
    this.pushLog('POST session/events · 回读最终历史');
    const query: SessionEventsQuery = {
      sessionId: this.sessionId,
      beforeSeq: null,
      throughSeq: null,
      maxMessages: 200,
    };
    sdk.eventsPage(query).then((outcome: RpcCallOutcome) => {
      this.readingHistory = false;
      if (!outcome.ok) {
        this.historyText = '回读失败：' + errorSummary(outcome);
        this.pushLog('回读失败：' + errorSummary(outcome));
        return;
      }
      const page: SessionEventsPage | null = parseSessionEventsPage(outcome.value);
      if (page === null) {
        this.historyText = 'session/events 返回了不符合协议的数据。';
        this.pushLog('回读解析失败');
        return;
      }
      const view: HistoryView = extractHistoryView(page.records);
      let seqEqual: boolean = page.cursor === this.follow.cursor && page.records.length === this.follow.records.length;
      if (seqEqual) {
        for (let index = 0; index < page.records.length; index++) {
          if (page.records[index].seq !== this.follow.records[index].seq) {
            seqEqual = false;
            break;
          }
        }
      }
      let text: string = '回读 cursor ' + page.cursor + ' · records ' + page.records.length + ' · hasMore '
        + String(page.hasMore) + ' · 与 follow 窗口 seq 逐项相等=' + (seqEqual ? '是' : '否') + '\n';
      text += '历史视图（extractHistoryView）：user ' + view.counts.user + ' · assistant ' + view.counts.assistant
        + ' · toolCalls ' + view.counts.toolCalls + ' · toolResults ' + view.counts.toolResults
        + ' · errors ' + view.counts.errors + ' · unknownBlocks ' + view.counts.unknownBlocks
        + ' · hidden ' + view.counts.hiddenEvents + '\n';
      text += '条目（节选，共 ' + view.entries.length + ' 条）：\n';
      const limit: number = view.entries.length > 14 ? 14 : view.entries.length;
      for (let index = 0; index < limit; index++) {
        const entry: HistoryEntry = view.entries[index];
        text += '#' + entry.seq + ' ' + entry.speaker + (entry.detail.length > 0 ? ' · ' + entry.detail : '')
          + '：' + clipText(entry.text, 110) + '\n';
      }
      if (view.entries.length > limit) {
        text += '…（其余 ' + (view.entries.length - limit) + ' 条未显示）';
      }
      this.historyText = text;
      this.pushLog('回读 cursor ' + page.cursor + ' · records ' + page.records.length + ' · seqEqual=' + String(seqEqual));
    }).catch(() => {
      this.readingHistory = false;
      this.historyText = 'session/events 回读异常。';
      this.pushLog('回读异常');
    });
  }

  @Builder
  TopBar() {
    Row() {
      Text('‹ 返回')
        .fontSize(14)
        .fontColor($r('app.color.brand_text'))
        .padding({ left: 12, right: 12, top: 14, bottom: 14 })
        .onClick(() => {
          this.onBack();
        })

      Column({ space: 1 }) {
        Text('原生最小会话自检（P0-06）')
          .fontSize(15)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_primary'))
        Text(this.authority + ' · 纯 ArkUI · 无 WebView')
          .fontSize(11)
          .fontColor($r('app.color.text_tertiary'))
      }
      .layoutWeight(1)
      .alignItems(HorizontalAlign.Center)

      Text(' ')
        .fontSize(13)
        .padding({ left: 12, right: 12, top: 14, bottom: 14 })
    }
    .width('100%')
    .height(58)
    .alignItems(VerticalAlign.Center)
    .backgroundColor($r('app.color.card'))
  }

  @Builder
  CardHeader(title: string) {
    Text(title)
      .fontSize(12)
      .fontWeight(FontWeight.Medium)
      .fontColor($r('app.color.text_tertiary'))
      .width('100%')
  }

  build() {
    Stack() {
      AmbientBackground()
      Column() {
        this.TopBar()
        Divider().color($r('app.color.divider')).strokeWidth(1)
        Scroll() {
          Column({ space: 12 }) {
            // 1. create
            Column({ space: 8 }) {
              this.CardHeader('① 新建测试会话（session/create；不自动重试）')
              Text(this.cwdText)
                .fontSize(11)
                .fontColor($r('app.color.text_secondary'))
                .lineHeight(17)
                .width('100%')
              Text(this.sessionId.length > 0 ? 'sessionId：' + this.sessionId : 'sessionId：尚未创建')
                .fontSize(11)
                .fontColor($r('app.color.text_primary'))
                .lineHeight(17)
                .width('100%')
              Text(this.createText)
                .fontSize(12)
                .fontColor($r('app.color.text_secondary'))
                .lineHeight(19)
                .width('100%')
              Button(this.creating ? '正在创建…' : '新建测试会话（session/create）')
                .width('100%')
                .height(46)
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
                .backgroundColor(this.hasSession || this.creating || this.cwd.length === 0 ? $r('app.color.input_bg') : $r('app.color.brand'))
                .fontColor(this.hasSession || this.creating || this.cwd.length === 0 ? $r('app.color.text_tertiary') : $r('app.color.on_brand'))
                .enabled(!this.creating && !this.hasSession && this.cwd.length > 0)
                .onClick(() => {
                  this.doCreateSession();
                })
              Text('真实 Host 返回 sessionId；cwd 来自会话列表（测试 workspace）；本页为纯 ArkUI，无 WebView 挂载。')
                .fontSize(10)
                .fontColor($r('app.color.text_tertiary'))
                .lineHeight(16)
                .width('100%')
            }
            .width('100%')
            .padding(16)
            .backgroundColor($r('app.color.card'))
            .borderRadius(20)
            .border({ width: 1, color: $r('app.color.border') })
            .alignItems(HorizontalAlign.Start)

            // 2. subscribe
            Column({ space: 8 }) {
              this.CardHeader('② 订阅并等初始快照（session/follow · 先于发送）')
              Row() {
                Text(this.wsTitle())
                  .fontSize(17)
                  .fontWeight(FontWeight.Bold)
                  .fontColor(this.wsColor())
                Blank()
                if (this.isConnected) {
                  Text('已连接')
                    .fontSize(11)
                    .fontColor($r('app.color.brand_text'))
                    .padding({ left: 8, right: 8, top: 4, bottom: 4 })
                    .backgroundColor($r('app.color.brand_tint'))
                    .borderRadius(999)
                }
              }
              .width('100%')
              .alignItems(VerticalAlign.Center)
              Text(this.wsDetail)
                .fontSize(12)
                .fontColor($r('app.color.text_secondary'))
                .lineHeight(19)
                .width('100%')
              if (this.handshakeText.length > 0) {
                Text(this.handshakeText)
                  .fontSize(11)
                  .fontColor($r('app.color.text_secondary'))
                  .lineHeight(17)
                  .width('100%')
              }
              if (this.socketErrorText.length > 0) {
                Text(this.socketErrorText)
                  .fontSize(11)
                  .fontColor($r('app.color.error'))
                  .lineHeight(17)
                  .width('100%')
              }
              if (this.hasSession && !this.isConnected && !this.isConnecting) {
                Button('订阅并等待初始快照（follow activate+assistantStream）')
                  .width('100%')
                  .height(46)
                  .fontSize(14)
                  .fontWeight(FontWeight.Medium)
                  .backgroundColor(this.prompted ? $r('app.color.input_bg') : $r('app.color.brand'))
                  .fontColor(this.prompted ? $r('app.color.text_tertiary') : $r('app.color.on_brand'))
                  .enabled(!this.isConnecting && !this.prompted)
                  .onClick(() => {
                    this.startSubscribe();
                  })
              }
              if (this.isConnecting) {
                Text('正在连接并等待首快照…（open 看门狗 8 s；首帧看门狗 10 s）')
                  .fontSize(11)
                  .fontColor($r('app.color.text_tertiary'))
                  .width('100%')
              }
              Text(this.snapshotText)
                .fontSize(12)
                .fontColor($r('app.color.text_primary'))
                .lineHeight(19)
                .width('100%')
              Text(this.followText)
                .fontSize(11)
                .fontColor($r('app.color.text_secondary'))
                .lineHeight(17)
                .width('100%')
              Text(this.statsText)
                .fontSize(11)
                .fontColor($r('app.color.text_tertiary'))
                .lineHeight(17)
                .width('100%')
            }
            .width('100%')
            .padding(16)
            .backgroundColor($r('app.color.card'))
            .borderRadius(20)
            .border({ width: 1, color: $r('app.color.border') })
            .alignItems(HorizontalAlign.Start)

            // 3. first unique prompt
            Column({ space: 8 }) {
              this.CardHeader('③ 发送唯一文本并观察增量（session/prompt · queue → assistant-stream → turn/end）')
              TextInput({ text: this.promptInput, placeholder: 'P0-06-<nonce>' })
                .fontSize(14)
                .height(44)
                .width('100%')
                .backgroundColor($r('app.color.input_bg'))
                .fontColor($r('app.color.text_primary'))
                .enabled(this.isConnected && this.hasSnapshot && !this.sending && !this.firstSent)
                .onChange((value: string) => {
                  this.promptInput = value;
                })
              Button(this.firstSent ? '已发送首条（不可重复自动发送）' : '发送首条唯一文本（session/prompt · queue）')
                .width('100%')
                .height(46)
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
                .backgroundColor(this.isConnected && this.hasSnapshot && !this.sending && !this.firstSent ? $r('app.color.brand') : $r('app.color.input_bg'))
                .fontColor(this.isConnected && this.hasSnapshot && !this.sending && !this.firstSent ? $r('app.color.on_brand') : $r('app.color.text_tertiary'))
                .enabled(this.isConnected && this.hasSnapshot && !this.sending && !this.firstSent && this.promptInput.trim().length > 0)
                .onClick(() => {
                  this.sendPrompt('first', '首次唯一文本', this.promptInput);
                })
              Text('发送前先订阅（见②）；requestId 由本机生成，用 user/message.source.rpcId 对账；不自动重发。')
                .fontSize(10)
                .fontColor($r('app.color.text_tertiary'))
                .lineHeight(16)
                .width('100%')
                .margin({ top: 2 })
            }
            .width('100%')
            .padding(16)
            .backgroundColor($r('app.color.card'))
            .borderRadius(20)
            .border({ width: 1, color: $r('app.color.border') })
            .alignItems(HorizontalAlign.Start)

            // 4. second prompt + stop
            Column({ space: 8 }) {
              this.CardHeader('④ 第二条（长文本）+ 停止（session/cancel → Host turn/end）')
              Button(this.secondSent ? '第二条已发送' : '发送第二条（长文本，可停止）')
                .width('100%')
                .height(46)
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
                .backgroundColor(this.isConnected && this.hasSnapshot && this.firstDone && !this.secondSent && !this.secondActive && !this.sending ? $r('app.color.brand') : $r('app.color.input_bg'))
                .fontColor(this.isConnected && this.hasSnapshot && this.firstDone && !this.secondSent && !this.secondActive && !this.sending ? $r('app.color.on_brand') : $r('app.color.text_tertiary'))
                .enabled(this.isConnected && this.hasSnapshot && this.firstDone && !this.secondSent && !this.secondActive && !this.sending)
                .onClick(() => {
                  this.sendPrompt('second', '第二条长文本（RUN-04）', LONG_SECOND_TEXT);
                })
              Button(this.cancelling ? '正在停止…' : '停止本轮（session/cancel）')
                .width('100%')
                .height(46)
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
                .backgroundColor(this.secondActive && !this.cancelling && !this.secondStopped ? $r('app.color.error') : $r('app.color.input_bg'))
                .fontColor(this.secondActive && !this.cancelling && !this.secondStopped ? $r('app.color.on_brand') : $r('app.color.text_tertiary'))
                .enabled(this.secondActive && !this.cancelling && !this.secondStopped)
                .onClick(() => {
                  this.doCancelSecond();
                })
              if (this.cancelText.length > 0) {
                Text(this.cancelText)
                  .fontSize(12)
                  .fontColor($r('app.color.text_primary'))
                  .lineHeight(19)
                  .width('100%')
              }
              Text('第二条文本固定为约 500 字请求（便于及时停止）。停止成功只认 Host 的 turn/end reason.kind=aborted；停止后等 1.5 s 核对 cursor/records/assistant 冻结；随后可继续发只读工具提示（即“可再次发送”）。')
                .fontSize(10)
                .fontColor($r('app.color.text_tertiary'))
                .lineHeight(16)
                .width('100%')
            }
            .width('100%')
            .padding(16)
            .backgroundColor($r('app.color.card'))
            .borderRadius(20)
            .border({ width: 1, color: $r('app.color.border') })
            .alignItems(HorizontalAlign.Start)

            // 5. read-only tool
            Column({ space: 8 }) {
              this.CardHeader('⑤ 只读工具（read 测试文件；验证无写副作用）')
              Text('固定提示：' + TOOL_TEXT)
                .fontSize(11)
                .fontColor($r('app.color.text_secondary'))
                .lineHeight(18)
                .width('100%')
              Button(this.toolSent ? '只读工具提示已发送' : '发送只读工具提示（触发 read）')
                .width('100%')
                .height(46)
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
                .backgroundColor(this.isConnected && this.hasSnapshot && !this.toolSent && !this.sending && !this.secondActive && (this.secondStopped || !this.secondSent) ? $r('app.color.brand') : $r('app.color.input_bg'))
                .fontColor(this.isConnected && this.hasSnapshot && !this.toolSent && !this.sending && !this.secondActive && (this.secondStopped || !this.secondSent) ? $r('app.color.on_brand') : $r('app.color.text_tertiary'))
                .enabled(this.isConnected && this.hasSnapshot && !this.toolSent && !this.sending && !this.secondActive && (this.secondStopped || !this.secondSent))
                .onClick(() => {
                  this.sendPrompt('tool', '只读工具（RUN-05）', TOOL_TEXT);
                })
              if (this.toolSent) {
                Text(this.toolDone ? '只读工具已结束（见上一条 turn/end 与 tool/call、tool/result）' : '只读工具提示已发送，等待 tool/call → tool/result → turn/end…')
                  .fontSize(12)
                  .fontColor($r('app.color.text_secondary'))
                  .lineHeight(19)
                  .width('100%')
              }
            }
            .width('100%')
            .padding(16)
            .backgroundColor($r('app.color.card'))
            .borderRadius(20)
            .border({ width: 1, color: $r('app.color.border') })
            .alignItems(HorizontalAlign.Start)

            // 6. progress (all rounds)
            Column({ space: 8 }) {
              this.CardHeader('轮次对账（user/message · assistant/message · assistant-stream · tool · turn/end）')
              Text(this.progressText.length > 0 ? this.progressText : '（尚未发送 prompt）')
                .fontSize(11)
                .fontColor($r('app.color.text_primary'))
                .lineHeight(18)
                .width('100%')
              Text(this.streamText)
                .fontSize(11)
                .fontColor($r('app.color.text_secondary'))
                .lineHeight(18)
                .width('100%')
              Text(this.turnText)
                .fontSize(11)
                .fontColor($r('app.color.text_secondary'))
                .lineHeight(18)
                .width('100%')
            }
            .width('100%')
            .padding(16)
            .backgroundColor($r('app.color.card'))
            .borderRadius(20)
            .border({ width: 1, color: $r('app.color.border') })
            .alignItems(HorizontalAlign.Start)

            // 7. read final history
            Column({ space: 8 }) {
              this.CardHeader('⑥ 回读最终历史（session/events）与 follow 窗口对账')
              Button(this.readingHistory ? '正在回读…' : '回读最终历史（session/events · 只读）')
                .width('100%')
                .height(46)
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
                .backgroundColor(this.isConnected && this.hasSnapshot && !this.readingHistory ? $r('app.color.brand') : $r('app.color.input_bg'))
                .fontColor(this.isConnected && this.hasSnapshot && !this.readingHistory ? $r('app.color.on_brand') : $r('app.color.text_tertiary'))
                .enabled(this.isConnected && this.hasSnapshot && !this.readingHistory)
                .onClick(() => {
                  this.doReadHistory();
                })
              if (this.historyText.length > 0) {
                Text(this.historyText)
                  .fontSize(11)
                  .fontColor($r('app.color.text_primary'))
                  .lineHeight(18)
                  .width('100%')
              }
              Text('回读走 P0-04 已验证的只读 session/events；对账 page.cursor 与 follow.cursor、records 的 seq 序列；历史条目由 extractHistoryView 生成（只读）。')
                .fontSize(10)
                .fontColor($r('app.color.text_tertiary'))
                .lineHeight(16)
                .width('100%')
            }
            .width('100%')
            .padding(16)
            .backgroundColor($r('app.color.card'))
            .borderRadius(20)
            .border({ width: 1, color: $r('app.color.border') })
            .alignItems(HorizontalAlign.Start)

            // 8. event log
            Column({ space: 6 }) {
              this.CardHeader('事件日志（最近 ' + LOG_SHOW + ' 条；只含 kind/streamId/seq/长度，不含帧值与凭据）')
              Text(this.logText.length > 0 ? this.logText : '（暂无事件）')
                .fontSize(10)
                .fontColor($r('app.color.text_secondary'))
                .lineHeight(16)
                .width('100%')
                .fontFamily('monospace')
            }
            .width('100%')
            .padding(16)
            .backgroundColor($r('app.color.card'))
            .borderRadius(20)
            .border({ width: 1, color: $r('app.color.border') })
            .alignItems(HorizontalAlign.Start)

            Row().height(8)
          }
          .width('100%')
          .padding({ left: 16, right: 16, top: 14 })
        }
        .width('100%')
        .layoutWeight(1)
        .scrollBar(BarState.Off)
        .edgeEffect(EdgeEffect.Spring)
        .align(Alignment.TopStart)
      }
      .width('100%')
      .height('100%')
      .padding({ top: this.safeTop })
      .backgroundColor(Color.Transparent)

      Column()
        .width('100%')
        .height(this.safeBottom)
        .backgroundColor($r('app.color.bg_base'))
        .position({ x: 0, y: '100%' })
        .markAnchor({ x: 0, y: this.safeBottom })
    }
    .width('100%')
    .height('100%')
    .backgroundColor($r('app.color.bg_base'))
  }
}
