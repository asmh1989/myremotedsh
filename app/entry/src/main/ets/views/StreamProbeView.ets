import { hilog } from '@kit.PerformanceAnalysisKit';
import { AmbientBackground } from '../components/AmbientBackground';
import {
  MuxCallbacks,
  MuxConnectOptions,
  MuxHeaderReport,
  NativeMuxClient,
  MUX_PING_INTERVAL_SEC,
  MUX_PONG_TIMEOUT_SEC,
} from '../services/NativeMuxClient';
import {
  MuxServerFrame,
  buildMuxCancel,
  buildMuxOpen,
  parseMuxServerFrame,
} from '../core/protocol/mux';
import {
  ControlStreamState,
  FollowStreamState,
  applyControlValue,
  applyFollowValue,
  createControlState,
  createFollowState,
  markControlCancelled,
  markControlEnded,
  markControlError,
  markControlSocketLost,
  markFollowCancelled,
  markFollowEnded,
  markFollowError,
  markFollowSocketLost,
  utf8ByteLength,
} from '../core/protocol/stream';

const DOMAIN: number = 0xD5A0;
const TAG: string = 'DshRemoteMuxUi';
const LOG_KEEP: number = 24;
const LOG_SHOW: number = 14;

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

interface LargeArgs {
  kb: number;
}

interface CloseArgs {
  code: number;
  reason: string;
}

interface EmptyArgs {
  readonly noop?: boolean;
}

interface ExtraRow {
  id: string;
  kind: string;
  label: string;
  status: string;
  items: number;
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

function excerpt(text: string, max: number): string {
  if (text.length <= max) {
    return text;
  }
  return text.substring(text.length - max);
}

/**
 * P0-05 self-check screen: one native WebSocket to same-origin
 * `/api/remote.mux`, with logical streams opened over it (session/control +
 * session/follow), live frame reduction, cancel/close/error fault scenarios and
 * a boundary suite for the same-origin mock (large frames, binary, close codes).
 *
 * Credentials: NativeMuxClient reads the protected same-origin cookie; this
 * page never sees it and logs only frame kinds/lengths/counts.
 */
@Component
export struct StreamProbeView {
  @Prop authority: string = '';
  @Prop origin: string = '';
  @Prop sessionId: string = '';
  @Prop safeTop: number = 0;
  @Prop safeBottom: number = 0;
  onBack: () => void = () => {};

  @State wsState: string = 'idle';
  @State wsDetail: string = '还没有建立 WebSocket。';
  @State socketErrorText: string = '';
  @State handshakeText: string = '尚未收到握手响应头（headerReceive）。';
  @State statsText: string = '文本帧 0 · 二进制 0 · 未知流 0 · 畸形 0 · 已发 0';
  @State firstDataText: string = '尚未收到业务数据（101 后看门狗 10 s）。';
  @State ageText: string = '';
  @State sessionText: string = '';
  @State controlText: string = '';
  @State followText: string = '';
  @State follow2Text: string = '';
  @State extraText: string = '';
  @State logText: string = '';
  @State faultText: string = '';
  @State isConnected: boolean = false;
  @State isConnecting: boolean = false;
  @State controlCancelled: boolean = false;
  @State followCancelled: boolean = false;
  @State follow2Cancelled: boolean = false;

  private mux: NativeMuxClient | null = null;
  private faultMux: NativeMuxClient | null = null;
  private faultTimer: number = -1;
  private ageTimer: number = -1;
  private control: ControlStreamState = createControlState();
  private follow: FollowStreamState = createFollowState();
  private follow2: FollowStreamState = createFollowState();
  private controlId: string = '';
  private followId: string = '';
  private follow2Id: string = '';
  private streamSeq: number = 0;
  private cancelledIds: string[] = [];
  private extraRows: ExtraRow[] = [];
  private logs: string[] = [];
  private connectedAt: number = 0;
  private firstBusinessAt: number = 0;
  private textFrames: number = 0;
  private binaryFrames: number = 0;
  private maxTextBytes: number = 0;
  private unknownStreamFrames: number = 0;
  private malformedFrames: number = 0;
  private lateCancelledFrames: number = 0;
  private sentFrames: number = 0;
  private ageSec: number = 0;

  aboutToAppear(): void {
    this.sessionText = this.sessionId.length > 0
      ? '跟随会话：' + this.sessionId
      : '未选择会话：请先返回会话列表（follow 将不会被打开）。';
  }

  aboutToDisappear(): void {
    this.stopAgeTimer();
    if (this.faultTimer !== -1) {
      clearTimeout(this.faultTimer);
      this.faultTimer = -1;
    }
    const mux: NativeMuxClient | null = this.mux;
    this.mux = null;
    if (mux !== null) {
      mux.dispose('page-leave').catch(() => {});
    }
    const fault: NativeMuxClient | null = this.faultMux;
    this.faultMux = null;
    if (fault !== null) {
      fault.dispose('page-leave').catch(() => {});
    }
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

  private stopAgeTimer(): void {
    if (this.ageTimer !== -1) {
      clearInterval(this.ageTimer);
      this.ageTimer = -1;
    }
  }

  private updateAgeText(): void {
    if (!this.isConnected) {
      this.ageText = '';
      return;
    }
    this.ageText = '已连接 ' + this.ageSec + ' s（客户端心跳 ping ' + MUX_PING_INTERVAL_SEC
      + ' s / pongTimeout ' + MUX_PONG_TIMEOUT_SEC + ' s；Host 每 2 s Ping）';
  }

  private startAgeTimer(): void {
    this.stopAgeTimer();
    this.ageSec = 0;
    this.updateAgeText();
    this.ageTimer = setInterval(() => {
      if (!this.isConnected || this.connectedAt === 0) {
        return;
      }
      this.ageSec = Math.floor((Date.now() - this.connectedAt) / 1000);
      this.updateAgeText();
    }, 1000);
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
    this.statsText = '文本帧 ' + this.textFrames + '（最大 ' + this.maxTextBytes + ' B）· 二进制 '
      + this.binaryFrames + ' · 未知流 ' + this.unknownStreamFrames + ' · 畸形 ' + this.malformedFrames
      + ' · 取消后迟到 ' + this.lateCancelledFrames + ' · 已发 ' + this.sentFrames;
  }

  private updateExtraText(): void {
    let text: string = '';
    for (let index = 0; index < this.extraRows.length; index++) {
      const row: ExtraRow = this.extraRows[index];
      text += row.label + ' · ' + row.status + '\n';
    }
    this.extraText = text;
  }

  private isCancelled(streamId: string): boolean {
    for (let index = 0; index < this.cancelledIds.length; index++) {
      if (this.cancelledIds[index] === streamId) {
        return true;
      }
    }
    return false;
  }

  private formatControl(): string {
    const state: ControlStreamState = this.control;
    let text: string = '控制流 session/control · ' + state.phase;
    text += '\nbaseline ' + state.baselineFrames + ' 帧（投影 ' + state.baselineProjects + ' 个）· projection '
      + state.projectionFrames + ' 帧（变更 ' + state.projectionChanges + ' 项）';
    if (state.projectionFrames > 0) {
      text += '\n最近 projection：session ' + state.lastSessionId + ' · seq ' + state.lastSeq + ' · keys ['
        + state.lastKeys + ']';
    }
    text += '\nunknown ' + state.unknownValues + ' · malformed ' + state.malformedValues;
    if (state.errorCode.length > 0) {
      text += '\nerror：' + state.errorCode + ' · ' + state.errorMessage;
    }
    if (state.endedBy.length > 0) {
      text += '\n结束方式：' + state.endedBy;
    }
    return text;
  }

  private formatFollow(label: string, state: FollowStreamState, streamId: string): string {
    let text: string = label + ' · ' + state.phase;
    text += '\nsnapshot ' + state.snapshotCount + ' 次：cursor ' + state.snapshotCursor + ' · records '
      + state.snapshotRecords + ' · hasMore ' + String(state.hasMore) + ' · header ' + state.headerId
      + ' · title「' + state.title + '」';
    text += '\n当前窗口 cursor ' + state.cursor + ' · records ' + state.records.length + '（追加 '
      + state.appendedEvents + '）· event 帧 ' + state.eventFrames + '（重复 ' + state.duplicateEvents
      + '，缺口 ' + state.gapEvents + '）';
    text += '\nassistant-stream ' + state.assistantFrames + ' 帧（start ' + state.assistantStartFrames
      + ' / chunk ' + state.assistantChunkFrames + ' / end ' + state.assistantEndFrames + '）· revision '
      + state.assistantRevision + '（缺口 ' + state.assistantRevisionGaps + '）· 文本增量 '
      + state.textDeltaChars + ' 字';
    if (state.assistantOutcome.length > 0) {
      text += ' · outcome ' + state.assistantOutcome;
    }
    if (state.streamedText.length > 0) {
      text += '\n流式文本（尾部）：' + excerpt(state.streamedText, 120);
    }
    text += '\nunknown ' + state.unknownValues + ' · malformed ' + state.malformedValues
      + ' · last ' + state.lastValueKind + ' seq ' + state.lastSeq;
    if (state.errorCode.length > 0) {
      text += '\nerror：' + state.errorCode + ' · ' + state.errorMessage;
      if (state.errorDetails.length > 0) {
        text += '\ndetails：' + excerpt(state.errorDetails, 160);
      }
    }
    if (state.endedBy.length > 0) {
      text += '\n结束方式：' + state.endedBy;
    }
    return text;
  }

  private updateStreamTexts(): void {
    if (this.controlId.length > 0) {
      this.controlText = this.formatControl();
    } else {
      this.controlText = '';
    }
    if (this.followId.length > 0) {
      this.followText = this.formatFollow('跟随流 A（session/follow）', this.follow, this.followId);
    } else {
      this.followText = '';
    }
    if (this.follow2Id.length > 0) {
      this.follow2Text = this.formatFollow('跟随流 B（session/follow）', this.follow2, this.follow2Id);
    } else {
      this.follow2Text = '';
    }
    this.updateExtraText();
    this.updateStats();
  }

  private resetForNewConnection(): void {
    this.control = createControlState();
    this.follow = createFollowState();
    this.follow2 = createFollowState();
    this.controlId = '';
    this.followId = '';
    this.follow2Id = '';
    this.cancelledIds = [];
    this.extraRows = [];
    this.controlCancelled = false;
    this.followCancelled = false;
    this.follow2Cancelled = false;
    this.textFrames = 0;
    this.binaryFrames = 0;
    this.maxTextBytes = 0;
    this.unknownStreamFrames = 0;
    this.malformedFrames = 0;
    this.lateCancelledFrames = 0;
    this.sentFrames = 0;
    this.connectedAt = 0;
    this.firstBusinessAt = 0;
    this.firstDataText = '尚未收到业务数据（101 后看门狗 10 s）。';
    this.socketErrorText = '';
    this.handshakeText = '尚未收到握手响应头（headerReceive）。';
    this.controlText = '';
    this.followText = '';
    this.follow2Text = '';
    this.extraText = '';
    this.updateStats();
  }

  private followArgsFor(sessionId: string): FollowArgs {
    const address: FollowAddressArg = { kind: 'session', sessionId: sessionId };
    const request: FollowRequestArg = { address: address, activate: true, assistantStream: true };
    return { request: request };
  }

  private emptyArgs(): EmptyArgs {
    const args: EmptyArgs = {};
    return args;
  }

  private sendRawFrame(text: string): void {
    const mux: NativeMuxClient | null = this.mux;
    if (mux === null) {
      this.pushLog('发送失败：WS 对象不存在');
      return;
    }
    this.sentFrames += 1;
    mux.send(text).then((ok: boolean) => {
      if (!ok) {
        this.pushLog('发送失败（WS 未连接）');
      }
      this.updateStats();
    }).catch(() => {
      this.pushLog('发送异常');
    });
  }

  private sendOpenFrame(streamId: string, endpoint: string, args: Object): void {
    const text: string = buildMuxOpen(streamId, endpoint, args);
    this.pushLog('open ' + endpoint + ' · ' + streamId);
    this.sendRawFrame(text);
  }

  private startMain(): void {
    if (this.isConnecting || this.isConnected) {
      return;
    }
    if (this.mux !== null) {
      if (this.mux.isBusy()) {
        return;
      }
      this.mux = null;
    }
    this.resetForNewConnection();
    this.wsState = 'connecting';
    this.isConnecting = true;
    this.wsDetail = '正在连接 ws://' + this.authority + '/api/remote.mux（Cookie 来自受保护存储；Origin 由 Network Kit 生成）…';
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
        this.handleBinary(byteLength);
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
    this.pushLog('connect WS（cookie=yes · supportOriginPort=true · ping ' + MUX_PING_INTERVAL_SEC + 's/' + MUX_PONG_TIMEOUT_SEC + 's）');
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

  private handleOpen(): void {
    this.isConnecting = false;
    this.isConnected = true;
    this.wsState = 'open';
    this.connectedAt = Date.now();
    this.ageSec = 0;
    this.wsDetail = 'WS open（HTTP 101）· ' + clockText(this.connectedAt) + '；已发第一条 open 前等待 101 后的业务帧。';
    this.pushLog('WS open（101）');
    this.startAgeTimer();
    if (this.sessionId.length === 0) {
      this.pushLog('警告：sessionId 为空，只开 control 流');
    }
    this.controlId = this.nextStreamId('control');
    this.control = createControlState();
    this.controlCancelled = false;
    this.sendOpenFrame(this.controlId, 'session/control', this.emptyArgs());
    if (this.sessionId.length > 0) {
      this.followId = this.nextStreamId('follow');
      this.follow = createFollowState();
      this.followCancelled = false;
      this.sendOpenFrame(this.followId, 'session/follow', this.followArgsFor(this.sessionId));
    }
    this.updateStreamTexts();
  }

  private handleHeaders(report: MuxHeaderReport): void {
    this.handshakeText = '握手响应头 ' + report.headerCount + ' 个：Sec-WebSocket-Accept ' + (report.hasAccept ? '存在' : '缺失')
      + ' · Sec-WebSocket-Extensions ' + (report.hasExtensions ? '存在（已协商压缩）' : '不存在（无压缩协商）')
      + ' · Sec-WebSocket-Protocol ' + (report.hasProtocol ? '存在' : '不存在')
      + ' · Set-Cookie ' + (report.hasSetCookie ? '存在' : '不存在')
      + '\n头名：' + report.headerNames.join(', ');
    this.pushLog('headers：' + report.headerCount + ' 个 · accept=' + String(report.hasAccept)
      + ' extensions=' + String(report.hasExtensions) + ' protocol=' + String(report.hasProtocol));
  }

  private handleText(text: string): void {
    const bytes: number = utf8ByteLength(text);
    this.textFrames += 1;
    if (bytes > this.maxTextBytes) {
      this.maxTextBytes = bytes;
    }
    const outcome = parseMuxServerFrame(text);
    if (!outcome.ok || outcome.frame === null) {
      this.malformedFrames += 1;
      this.pushLog('畸形 server 帧（' + bytes + ' B）：' + outcome.problem);
      this.updateStats();
      return;
    }
    if (this.firstBusinessAt === 0) {
      this.firstBusinessAt = Date.now();
      const after: number = this.firstBusinessAt - this.connectedAt;
      this.firstDataText = '101 后 ' + after + ' ms 收到首个可解码业务文本帧（' + bytes + ' B）';
      this.pushLog('首个业务文本帧 ' + bytes + ' B（101 后 ' + after + ' ms）');
    }
    const frame: MuxServerFrame = outcome.frame;
    if (frame.streamId === this.controlId && this.controlId.length > 0) {
      this.handleControlFrame(frame);
    } else if (frame.streamId === this.followId && this.followId.length > 0) {
      this.handleFollowFrame(frame, this.follow, false);
    } else if (frame.streamId === this.follow2Id && this.follow2Id.length > 0) {
      this.handleFollowFrame(frame, this.follow2, true);
    } else {
      this.handleExtraFrame(frame, bytes);
    }
    this.updateStreamTexts();
  }

  private errorDetailsText(frame: MuxServerFrame): string {
    if (frame.error === null) {
      return '';
    }
    let details: string = '';
    try {
      details = JSON.stringify(frame.error.details);
    } catch (error) {
      details = '';
    }
    return details.length > 0 ? details : '';
  }

  private handleControlFrame(frame: MuxServerFrame): void {
    const now: number = Date.now();
    if (this.isCancelled(frame.streamId)) {
      this.lateCancelledFrames += 1;
      this.pushLog('取消后迟到帧已忽略（control ' + frame.type + '）');
      return;
    }
    if (frame.type === 'error' && frame.error !== null) {
      this.control = markControlError(this.control, frame.error.code, frame.error.message, now);
      this.pushLog('control error：' + frame.error.code);
      return;
    }
    if (frame.type === 'end') {
      this.control = markControlEnded(this.control, now);
      this.pushLog('control end 帧');
      return;
    }
    if (frame.type === 'item') {
      const applied = applyControlValue(this.control, frame.value, now);
      this.control = applied.state;
      if (!applied.ok) {
        this.pushLog('control item 非法：' + applied.problem);
      }
    }
  }

  private handleFollowFrame(frame: MuxServerFrame, state: FollowStreamState, isB: boolean): void {
    const now: number = Date.now();
    if (this.isCancelled(frame.streamId)) {
      this.lateCancelledFrames += 1;
      this.pushLog('取消后迟到帧已忽略（' + (isB ? 'follow B' : 'follow A') + ' ' + frame.type + '）');
      return;
    }
    if (frame.type === 'error' && frame.error !== null) {
      const errored: FollowStreamState = markFollowError(state, frame.error.code, frame.error.message,
        this.errorDetailsText(frame), now);
      if (isB) {
        this.follow2 = errored;
      } else {
        this.follow = errored;
      }
      this.pushLog((isB ? 'follow B' : 'follow A') + ' error：' + frame.error.code);
      return;
    }
    if (frame.type === 'end') {
      if (isB) {
        this.follow2 = markFollowEnded(state, now);
      } else {
        this.follow = markFollowEnded(state, now);
      }
      this.pushLog((isB ? 'follow B' : 'follow A') + ' end 帧');
      return;
    }
    if (frame.type === 'item') {
      const applied = applyFollowValue(state, frame.value, now);
      if (isB) {
        this.follow2 = applied.state;
      } else {
        this.follow = applied.state;
      }
      if (!applied.ok) {
        this.pushLog((isB ? 'follow B' : 'follow A') + ' item 非法：' + applied.problem);
      } else if (applied.state.lastValueKind === 'assistant-stream') {
        const info: string = 'assistant-stream rev ' + applied.state.assistantRevision + ' chunk '
          + applied.state.assistantChunkFrames + ' · 文本 ' + applied.state.textDeltaChars + ' 字';
        this.pushLog((isB ? 'follow B' : 'follow A') + ' ' + info);
      } else if (applied.state.lastValueKind === 'event') {
        this.pushLog((isB ? 'follow B' : 'follow A') + ' event seq ' + applied.state.lastSeq);
      } else if (applied.state.lastValueKind === 'snapshot') {
        this.pushLog((isB ? 'follow B' : 'follow A') + ' snapshot cursor ' + applied.state.snapshotCursor
          + ' records ' + applied.state.snapshotRecords);
      }
    }
  }

  private handleExtraFrame(frame: MuxServerFrame, bytes: number): void {
    let rowIndex: number = -1;
    for (let index = 0; index < this.extraRows.length; index++) {
      if (this.extraRows[index].id === frame.streamId) {
        rowIndex = index;
        break;
      }
    }
    if (rowIndex < 0) {
      this.unknownStreamFrames += 1;
      this.pushLog('未知 streamId 的 ' + frame.type + ' 帧（已忽略）');
      return;
    }
    if (this.isCancelled(frame.streamId)) {
      this.lateCancelledFrames += 1;
      this.pushLog('取消后迟到帧已忽略（extra ' + frame.type + '）');
      return;
    }
    const row: ExtraRow = this.extraRows[rowIndex];
    if (frame.type === 'item') {
      row.items += 1;
      if (row.kind === 'large') {
        row.status = 'item×' + row.items + ' · 文本帧 ' + bytes + ' B';
        this.pushLog('大帧 ' + row.label + ' 收到 ' + bytes + ' B');
      } else {
        row.status = 'item×' + row.items + ' · ' + bytes + ' B';
      }
    } else if (frame.type === 'end') {
      row.status = 'end 帧 ✓（服务端正常结束）';
      this.pushLog(row.label + ' 收到 end 帧');
    } else if (frame.type === 'error' && frame.error !== null) {
      row.status = 'error ' + frame.error.code + ' ✓';
      this.pushLog(row.label + ' 收到 error ' + frame.error.code);
    }
    this.updateExtraText();
  }

  private handleBinary(byteLength: number): void {
    this.binaryFrames += 1;
    this.pushLog('收到二进制帧 ' + byteLength + ' B（mux 仅文本；不解析，标记协议异常）');
    for (let index = 0; index < this.extraRows.length; index++) {
      if (this.extraRows[index].kind === 'binary' && this.extraRows[index].status.indexOf('二进制') < 0) {
        this.extraRows[index].status = '收到二进制帧 ' + byteLength + ' B（原生标记协议异常，不解析）';
      }
    }
    this.updateExtraText();
    this.updateStats();
  }

  private markStreamsSocketLost(): void {
    this.control = markControlSocketLost(this.control, Date.now());
    this.follow = markFollowSocketLost(this.follow, Date.now());
    this.follow2 = markFollowSocketLost(this.follow2, Date.now());
    for (let index = 0; index < this.extraRows.length; index++) {
      const status: string = this.extraRows[index].status;
      if (status.indexOf('✓') < 0 && status.indexOf('断开') < 0) {
        this.extraRows[index].status = status + ' · socket 断开';
      }
    }
    this.updateExtraText();
  }

  private handleClosed(code: number, reason: string): void {
    this.isConnected = false;
    this.isConnecting = false;
    this.stopAgeTimer();
    this.ageText = '';
    if (this.wsState !== 'timeout') {
      this.wsState = 'closed';
    }
    this.wsDetail = 'WS 已关闭：code ' + code + ' · reason「' + reason + '」· ' + clockText(Date.now());
    this.pushLog('WS closed code=' + code + ' reason=' + reason);
    this.markStreamsSocketLost();
    this.updateStreamTexts();
  }

  private handleSocketError(code: number, data: string, message: string): void {
    this.socketErrorText = 'socket error：code ' + code + ' · data ' + (data.length > 0 ? data : '（空）')
      + ' · message ' + message;
    this.pushLog('WS error code=' + code + ' data=' + data);
    if (!this.isConnected) {
      this.isConnecting = false;
      this.wsState = 'error';
      this.wsDetail = this.socketErrorText;
      this.ageText = '';
    }
  }

  private handleTimeout(phase: string): void {
    this.pushLog('超时：' + phase);
    if (phase === 'open') {
      this.isConnecting = false;
      this.isConnected = false;
      this.wsState = 'timeout';
      this.wsDetail = '8 s 内未收到 101（open 看门狗超时）。';
      this.ageText = '';
    } else if (phase === 'first-data') {
      this.firstDataText = '101 后 10 s 未收到首个可解码业务文本帧（first-data 看门狗超时）';
    }
  }

  private closeMain(): void {
    const mux: NativeMuxClient | null = this.mux;
    if (mux === null) {
      return;
    }
    this.pushLog('客户端请求 close（1000 · p05-leave）');
    mux.close('p05-leave').catch(() => {});
  }

  private cancelControl(): void {
    if (this.controlId.length === 0 || !this.isConnected || this.controlCancelled) {
      return;
    }
    this.cancelledIds.push(this.controlId);
    this.controlCancelled = true;
    this.control = markControlCancelled(this.control, Date.now());
    this.pushLog('cancel control · ' + this.controlId);
    this.sendRawFrame(buildMuxCancel(this.controlId));
    this.updateStreamTexts();
  }

  private cancelFollow(isB: boolean): void {
    const streamId: string = isB ? this.follow2Id : this.followId;
    if (streamId.length === 0 || !this.isConnected) {
      return;
    }
    if ((isB && this.follow2Cancelled) || (!isB && this.followCancelled)) {
      return;
    }
    this.cancelledIds.push(streamId);
    if (isB) {
      this.follow2Cancelled = true;
      this.follow2 = markFollowCancelled(this.follow2, Date.now());
      this.pushLog('cancel follow B · ' + streamId);
    } else {
      this.followCancelled = true;
      this.follow = markFollowCancelled(this.follow, Date.now());
      this.pushLog('cancel follow A · ' + streamId);
    }
    this.sendRawFrame(buildMuxCancel(streamId));
    this.updateStreamTexts();
  }

  private openFollowB(): void {
    if (!this.isConnected || this.follow2Id.length > 0 || this.sessionId.length === 0) {
      return;
    }
    this.follow2Id = this.nextStreamId('followB');
    this.follow2 = createFollowState();
    this.follow2Cancelled = false;
    this.sendOpenFrame(this.follow2Id, 'session/follow', this.followArgsFor(this.sessionId));
    this.updateStreamTexts();
  }

  private addExtra(kind: string, label: string, endpoint: string, args: Object): void {
    if (!this.isConnected) {
      this.pushLog('未连接：无法打开场景 ' + label);
      return;
    }
    const streamId: string = this.nextStreamId(kind);
    const row: ExtraRow = { id: streamId, kind: kind, label: label, status: '已发 open，等待帧…', items: 0 };
    this.extraRows.push(row);
    this.updateExtraText();
    this.sendOpenFrame(streamId, endpoint, args);
    this.updateStreamTexts();
  }

  private openScenario(kind: string): void {
    if (kind === 'missing') {
      this.addExtra('missing', 'error：不存在的会话 follow', 'session/follow', this.followArgsFor('mock-missing'));
    } else if (kind === 'error') {
      this.addExtra('error', 'error：未知 endpoint mock/error', 'mock/error', this.emptyArgs());
    } else if (kind === 'end') {
      this.addExtra('end', 'end：mock/end', 'mock/end', this.emptyArgs());
    } else if (kind === 'binary') {
      this.addExtra('binary', 'binary：mock/binary（二进制帧）', 'mock/binary', this.emptyArgs());
    } else if (kind === 'large64') {
      const args: LargeArgs = { kb: 64 };
      this.addExtra('large', '大帧：mock/large 64 KB', 'mock/large', args);
    } else if (kind === 'large256') {
      const args: LargeArgs = { kb: 256 };
      this.addExtra('large', '大帧：mock/large 256 KB', 'mock/large', args);
    } else if (kind === 'large1024') {
      const args: LargeArgs = { kb: 1024 };
      this.addExtra('large', '大帧：mock/large 1024 KB', 'mock/large', args);
    } else if (kind === 'close1008') {
      const args: CloseArgs = { code: 1008, reason: 'mock policy' };
      this.addExtra('close', 'close：mock/close 1008', 'mock/close', args);
    } else if (kind === 'close1001') {
      const args: CloseArgs = { code: 1001, reason: 'mock peer left' };
      this.addExtra('close', 'close：mock/close 1001', 'mock/close', args);
    }
  }

  private injectDuplicateOpen(): void {
    if (!this.isConnected || this.controlId.length === 0) {
      return;
    }
    this.pushLog('故障注入：重复 open streamId ' + this.controlId + '（预期服务端 1008 关闭整条 WS）');
    this.sendRawFrame(buildMuxOpen(this.controlId, 'session/control', this.emptyArgs()));
  }

  private runFaultConnect(kind: string): void {
    if (this.faultMux !== null) {
      return;
    }
    const label: string = kind === 'nocookie' ? '无 Cookie 连接' : 'Origin 无端口连接（supportOriginPort=false）';
    this.faultText = label + '：发起中…';
    this.pushLog('故障连接：' + label);
    const mux: NativeMuxClient = new NativeMuxClient(this.origin);
    this.faultMux = mux;
    let firstLine: string = label;
    const callbacks: MuxCallbacks = {
      onOpen: () => {
        this.faultText = firstLine + ' → ⚠ 竟然收到 101（不符合预期）';
        this.pushLog(label + ' 意外 open');
      },
      onHeaders: (report: MuxHeaderReport) => {
        this.pushLog(label + ' 响应头 ' + report.headerCount + ' 个');
      },
      onText: (text: string) => {
        this.pushLog(label + ' 收到文本帧 ' + utf8ByteLength(text) + ' B（不应建立业务流）');
      },
      onBinary: (byteLength: number) => {
        this.pushLog(label + ' 收到二进制帧 ' + byteLength + ' B');
      },
      onClosed: (code: number, reason: string) => {
        this.faultText = this.faultText + ' · close ' + code + ' ' + reason;
        this.pushLog(label + ' closed ' + code + ' ' + reason);
      },
      onError: (code: number, data: string, message: string) => {
        this.faultText = label + ' → error code=' + code + ' · data=' + (data.length > 0 ? data : '（空）')
          + ' · ' + message;
        this.pushLog(label + ' error code=' + code + ' data=' + data);
      },
      onTimeout: (phase: string) => {
        this.faultText = this.faultText + ' · timeout ' + phase;
        this.pushLog(label + ' timeout ' + phase);
      },
    };
    const options: MuxConnectOptions = { cookie: kind !== 'nocookie', originPort: kind !== 'noorigin' };
    mux.connect(callbacks, options).then((requested: boolean) => {
      if (!requested && this.faultText.indexOf('error') < 0) {
        this.faultText = label + ' → connect() 未发出请求';
      }
    }).catch(() => {
      this.faultText = label + ' → connect() 抛出异常';
    });
    this.faultTimer = setTimeout(() => {
      this.faultTimer = -1;
      if (this.faultMux === mux) {
        this.faultMux = null;
      }
      mux.dispose('fault-done').catch(() => {});
    }, 7000);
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
        Text('实时流自检（P0-05）')
          .fontSize(15)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_primary'))
        Text(this.authority + ' · /api/remote.mux')
          .fontSize(11)
          .fontColor($r('app.color.text_tertiary'))
      }
      .layoutWeight(1)
      .alignItems(HorizontalAlign.Center)

      Text('重置')
        .fontSize(13)
        .fontColor($r('app.color.brand_text'))
        .padding({ left: 12, right: 12, top: 14, bottom: 14 })
        .onClick(() => {
          this.closeMain();
        })
    }
    .width('100%')
    .height(58)
    .alignItems(VerticalAlign.Center)
    .backgroundColor($r('app.color.card'))
  }

  @Builder
  PrimaryButton(label: string, action: () => void) {
    Button(label)
      .width('100%')
      .height(46)
      .fontSize(14)
      .fontWeight(FontWeight.Medium)
      .backgroundColor($r('app.color.brand'))
      .fontColor($r('app.color.on_brand'))
      .onClick(action)
  }

  @Builder
  SmallButton(label: string, action: () => void, enabled: boolean) {
    Button(label)
      .fontSize(11)
      .fontColor($r('app.color.text_primary'))
      .backgroundColor($r('app.color.input_bg'))
      .height(38)
      .padding({ left: 4, right: 4 })
      .layoutWeight(1)
      .enabled(enabled)
      .onClick(action)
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
            // 1. transport status
            Column({ space: 6 }) {
              Row() {
                Text(this.wsTitle())
                  .fontSize(18)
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
              if (this.ageText.length > 0) {
                Text(this.ageText)
                  .fontSize(12)
                  .fontColor($r('app.color.text_secondary'))
                  .width('100%')
              }
              Text(this.sessionText)
                .fontSize(11)
                .fontColor($r('app.color.text_tertiary'))
                .width('100%')
              Text(this.firstDataText)
                .fontSize(12)
                .fontColor($r('app.color.text_primary'))
                .width('100%')
              Text(this.handshakeText)
                .fontSize(11)
                .fontColor($r('app.color.text_secondary'))
                .lineHeight(17)
                .width('100%')
              Text(this.statsText)
                .fontSize(11)
                .fontColor($r('app.color.text_tertiary'))
                .lineHeight(17)
                .width('100%')
              if (this.socketErrorText.length > 0) {
                Text(this.socketErrorText)
                  .fontSize(11)
                  .fontColor($r('app.color.error'))
                  .lineHeight(17)
                  .width('100%')
              }
              if (this.isConnecting) {
                Text('正在连接…（open 看门狗 8 s；101 后 first-data 看门狗 10 s）')
                  .fontSize(11)
                  .fontColor($r('app.color.text_tertiary'))
                  .width('100%')
              }
              if (!this.isConnected && !this.isConnecting) {
                this.PrimaryButton('连接 WS 并开启 control + follow（只读）', () => {
                  this.startMain();
                })
              }
              if (this.isConnected) {
                this.PrimaryButton('关闭 WS（客户端 close 1000）', () => {
                  this.closeMain();
                })
              }
            }
            .width('100%')
            .padding(16)
            .backgroundColor($r('app.color.card'))
            .borderRadius(20)
            .border({ width: 1, color: $r('app.color.border') })
            .alignItems(HorizontalAlign.Start)

            // 2. logical streams
            if (this.controlText.length > 0 || this.followText.length > 0 || this.follow2Text.length > 0) {
              Column({ space: 10 }) {
                this.CardHeader('逻辑流（同一 WS 上并发；独立 streamId / cancel）')
                if (this.controlText.length > 0) {
                  Text(this.controlText)
                    .fontSize(12)
                    .fontColor($r('app.color.text_primary'))
                    .lineHeight(19)
                    .width('100%')
                  if (this.isConnected && !this.controlCancelled) {
                    Row({ space: 6 }) {
                      this.SmallButton('取消 control 流', () => {
                        this.cancelControl();
                      }, true)
                    }
                    .width('100%')
                  }
                }
                if (this.followText.length > 0) {
                  Text(this.followText)
                    .fontSize(12)
                    .fontColor($r('app.color.text_primary'))
                    .lineHeight(19)
                    .width('100%')
                  if (this.isConnected && !this.followCancelled) {
                    Row({ space: 6 }) {
                      this.SmallButton('取消 follow A', () => {
                        this.cancelFollow(false);
                      }, true)
                    }
                    .width('100%')
                  }
                  // Use the @State-backed follow2Text (not the private id) so
                  // ArkUI re-evaluates this branch once follow B appears.
                  if (this.isConnected && this.follow2Text.length === 0 && this.sessionId.length > 0) {
                    Row({ space: 6 }) {
                      this.SmallButton('再开 follow B（并发）', () => {
                        this.openFollowB();
                      }, true)
                    }
                    .width('100%')
                  }
                }
                if (this.follow2Text.length > 0) {
                  Text(this.follow2Text)
                    .fontSize(12)
                    .fontColor($r('app.color.text_primary'))
                    .lineHeight(19)
                    .width('100%')
                  if (this.isConnected && !this.follow2Cancelled) {
                    Row({ space: 6 }) {
                      this.SmallButton('取消 follow B', () => {
                        this.cancelFollow(true);
                      }, true)
                    }
                    .width('100%')
                  }
                }
              }
              .width('100%')
              .padding(16)
              .backgroundColor($r('app.color.card'))
              .borderRadius(20)
              .border({ width: 1, color: $r('app.color.border') })
              .alignItems(HorizontalAlign.Start)
            }

            // 3. auth boundary fault injection (real Host: 401/403 before 101)
            Column({ space: 8 }) {
              this.CardHeader('鉴权边界（真实 Host：应在 101 前拒绝；不建立业务流）')
              Row({ space: 6 }) {
                this.SmallButton('无 Cookie 连接（预期 401）', () => {
                  this.runFaultConnect('nocookie');
                }, !this.isConnecting)
                this.SmallButton('Origin 无端口（预期 403）', () => {
                  this.runFaultConnect('noorigin');
                }, !this.isConnecting)
              }
              .width('100%')
              if (this.faultText.length > 0) {
                Text(this.faultText)
                  .fontSize(12)
                  .fontColor($r('app.color.warning'))
                  .lineHeight(19)
                  .width('100%')
              }
              Text('只记错误分类/存在性，不记录 Cookie 值；失败后自动 dispose 该条探测连接，不影响主 WS。')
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

            // 4. scenario suite (real Host errors + same-origin mock deterministic frames)
            Column({ space: 8 }) {
              this.CardHeader('边界 / 故障场景（真实 Host 得 error；同源 mock 得 end/binary/大帧/close）')
              // @Builder value params do not re-render: only instantiate these
              // buttons while connected so their enabled state is fresh.
              if (this.isConnected) {
                Row({ space: 6 }) {
                  this.SmallButton('error：不存在会话', () => {
                    this.openScenario('missing');
                  }, true)
                  this.SmallButton('error：未知 endpoint', () => {
                    this.openScenario('error');
                  }, true)
                }
                .width('100%')
                Row({ space: 6 }) {
                  this.SmallButton('end：mock/end', () => {
                    this.openScenario('end');
                  }, true)
                  this.SmallButton('binary：mock/binary', () => {
                    this.openScenario('binary');
                  }, true)
                }
                .width('100%')
                Row({ space: 6 }) {
                  this.SmallButton('大帧 64 KB', () => {
                    this.openScenario('large64');
                  }, true)
                  this.SmallButton('大帧 256 KB', () => {
                    this.openScenario('large256');
                  }, true)
                }
                .width('100%')
                Row({ space: 6 }) {
                  this.SmallButton('大帧 1024 KB', () => {
                    this.openScenario('large1024');
                  }, true)
                  this.SmallButton('close 1008', () => {
                    this.openScenario('close1008');
                  }, true)
                }
                .width('100%')
                Row({ space: 6 }) {
                  this.SmallButton('close 1001', () => {
                    this.openScenario('close1001');
                  }, true)
                  this.SmallButton('重复 streamId（预期 1008）', () => {
                    this.injectDuplicateOpen();
                  }, true)
                }
                .width('100%')
              } else {
                Text('连接 WS 后可用（当前未连接或已断开）。')
                  .fontSize(11)
                  .fontColor($r('app.color.text_tertiary'))
                  .width('100%')
              }
              if (this.extraText.length > 0) {
                Text(this.extraText)
                  .fontSize(12)
                  .fontColor($r('app.color.text_primary'))
                  .lineHeight(19)
                  .width('100%')
              }
              Text('场景只发送 open/cancel 等只读控制帧，不发 prompt；大帧/二进制/close 只在同源 mock 上出现。')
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

            // 5. event log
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
