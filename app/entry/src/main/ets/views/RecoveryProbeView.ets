import { util } from '@kit.ArkTS';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { AmbientBackground } from '../components/AmbientBackground';
import {
  MuxCallbacks,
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
  SessionEventsPage,
  SessionEventsQuery,
  parseSessionEventsPage,
} from '../core/protocol/history';
import { RunSummary, summarizeRun } from '../core/protocol/run';
import {
  GenerationGate,
  RetryTick,
  backoffBaseMs,
  backoffCapLabel,
  backoffDelayMs,
  belongsToSession,
  checkRetryTicks,
  diffSequences,
} from '../core/protocol/recovery';

const DOMAIN: number = 0xD5A0;
const TAG: string = 'DshRemoteRecovery';
const LOG_KEEP: number = 60;
const LOG_SHOW: number = 20;
const REC01_DELAY_MS: number = 1500;
const REC01_DELAYED_TIMEOUT_MS: number = 8000;
const REC01_SHORT_TIMEOUT_MS: number = 20;
const PROMPT_A_SHORT: string = 'P0-07-A-91c4e2：请只回复「A-OK-91c4e2」，不要调用工具。';
const PROMPT_B_SHORT: string = 'P0-07-B-4a7d90：请只回复「B-OK-4a7d90」，不要调用工具。';
const PROMPT_A_LONG: string =
  'P0-07-A-LONG-91c4e2：请用约 900 字分点解释线性一致性（linearizability）的定义、直观解释、与顺序一致性的区别，并给出一个满足和一个不满足的例子。直接输出正文，不要调用工具。';
const PROMPT_REC01: string = 'P0-07-REC01-5c8f31：请只回复「REC01-OK-5c8f31」，不要调用工具。';
const PROMPT_STREAM: string =
  'P0-07-STREAM-7e29b0：请用约 900 字分点解释 Raft 的 leader election 与日志复制，并说明安全性约束。直接输出正文，不要调用工具。';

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
 * P0-07 recovery and fault-injection self-check (pure ArkUI, no WebView).
 *
 * Exercises: automatic single-task reconnect with 1/2/4/8/15/30 s capped
 * backoff + downward jitter; generation gate for stale frames; A/B session
 * attribution while switching; draft preservation per session; write freeze
 * while not live; explicit re-read/reconcile after recovery; foreground forced
 * re-subscribe; 401 auth-expiry stop; REC-07 synthetic delivery of a real old
 * snapshot; REC-01 unconfirmed-ack reconciliation by rpcId.
 *
 * Credentials come only from the protected same-origin store; this page never
 * reads or prints them. Sends mint one rpcId and are never auto-replayed.
 */
@Component
export struct RecoveryProbeView {
  @Prop authority: string = '';
  @Prop origin: string = '';
  @Prop cwd: string = '';
  @Prop safeTop: number = 0;
  @Prop safeBottom: number = 0;
  onBack: () => void = () => {};

  @State connState: string = 'idle';
  @State generation: number = 0;
  @State sessionAText: string = 'A：尚未创建';
  @State sessionBText: string = 'B：尚未创建';
  @State activeKey: string = '';
  @State activeText: string = '尚未选择/连接会话。';
  @State creating: boolean = false;
  @State creatingText: string = '先准备两个真实测试会话（A/B），再连接其一。';
  @State snapshotText: string = '';
  @State followText: string = '';
  @State eventsText: string = '';
  @State preText: string = '';
  @State retryText: string = '';
  @State nextRetryText: string = '';
  @State recoveryText: string = '';
  @State foregroundText: string = '尚未触发回前台强制核对。';
  @State staleText: string = '';
  @State authText: string = '';
  @State authExpired: boolean = false;
  @State reconcileText: string = '尚未回读对账。';
  @State sendText: string = '尚未发送。';
  @State sendReconciledText: string = '';
  @State writeFreezeText: string = '';
  @State draftText: string = '';
  @State draftSummary: string = '草稿：A「」 · B「」';
  @State logText: string = '';
  @State sending: boolean = false;
  @State reconciling: boolean = false;
  @State staleInjected: number = 0;
  @State staleDroppedView: number = 0;
  @State stateLabel: string = '空闲';
  @State sessionAReady: boolean = false;
  @State sessionBReady: boolean = false;
  @State sendReady: boolean = false;
  @State reconcileReady: boolean = false;
  @State staleReady: boolean = false;

  private sdk: NativeSessionSdk | null = null;
  private mux: NativeMuxClient | null = null;
  private gate: GenerationGate = new GenerationGate();
  private currentEpoch: number = 0;
  private follow: FollowStreamState = createFollowState();
  private followId: string = '';
  private streamSeq: number = 0;
  private logs: string[] = [];
  private sessionA: string = '';
  private sessionB: string = '';
  private draftA: string = '';
  private draftB: string = '';
  private snapshotAt: number = 0;
  private snapshotCursor: number = -1;
  private snapshotRecords: number = 0;
  private textFrames: number = 0;
  private binaryFrames: number = 0;
  private malformedFrames: number = 0;
  private unknownFrames: number = 0;
  private wrongSessionFrames: number = 0;
  private preCursor: number = -1;
  private preSeqs: number[] = [];
  private preDisconnectAt: number = 0;
  private preReason: string = '';
  private reconnectSeriesActive: boolean = false;
  private fgCheckAt: number = 0;
  private lastRecoveryLabel: string = '';
  private retryTimer: number = -1;
  private retryAttempt: number = 0;
  private retryTicks: RetryTick[] = [];
  private retryTicksThisSeries: number = 0;
  private connectInFlight: boolean = false;
  private connectingSocket: boolean = false;
  private socketOpenedAt: number = 0;
  private lastConnectReason: string = '';
  private lastRecoveryMs: number = 0;
  private currentSnapshotRaw: string = '';
  private currentSnapshotEpoch: number = 0;
  private staleCandidateRaw: string = '';
  private staleCandidateEpoch: number = 0;
  private staleNote: string = '';
  private disposed: boolean = false;
  private fgTimer: number = -1;
  private fgTick: number = 0;
  private fgInit: boolean = false;
  private fgBackgroundAt: number = 0;
  private lastSendRpcId: string = '';
  private lastSendText: string = '';
  private lastSendLabel: string = '';
  private lastSendSessionId: string = '';
  private lastSendUnknown: boolean = false;
  private lastSendElapsed: number = 0;
  private rec01Timer: number = -1;
  private outageCount: number = 0;
  private recoverCount: number = 0;
  private lastReconcileOk: boolean = false;

  aboutToAppear(): void {
    this.sdk = new NativeSessionSdk(this.origin);
    this.fgTick = AppStorage.get<number>('appForegroundTick') ?? 0;
    this.fgInit = true;
    this.fgTimer = setInterval(() => {
      this.pollForeground();
    }, 500);
    this.pushLog('P0-07 页面就绪 · cwd=' + this.displayPath(this.cwd));
    this.refreshDerived();
  }

  aboutToDisappear(): void {
    this.disposed = true;
    this.clearRetryTimer();
    if (this.rec01Timer !== -1) {
      clearTimeout(this.rec01Timer);
      this.rec01Timer = -1;
    }
    if (this.fgTimer !== -1) {
      clearInterval(this.fgTimer);
      this.fgTimer = -1;
    }
    const mux: NativeMuxClient | null = this.mux;
    this.mux = null;
    if (mux !== null) {
      mux.dispose('p07-leave').catch(() => {});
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

  private activeId(): string {
    if (this.activeKey === 'A') {
      return this.sessionA;
    }
    if (this.activeKey === 'B') {
      return this.sessionB;
    }
    return '';
  }

  private trace(line: string): void {
    try {
      hilog.info(DOMAIN, TAG, '%{public}s', line);
    } catch (error) {
      // hilog is best-effort evidence only.
    }
  }

  private pushLog(line: string): void {
    const now: number = Date.now();
    const entry: string = clockText(now) + '  ' + line;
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
    this.trace('ms=' + now + ' ' + line);
  }

  private nextStreamId(prefix: string): string {
    this.streamSeq += 1;
    return prefix + '-' + this.streamSeq + '-' + Date.now().toString(36);
  }

  private stateTitle(): string {
    if (this.connState === 'live') {
      return 'live · 已恢复/在线';
    }
    if (this.connState === 'open-wait') {
      return 'open-wait · 101 已开，等待快照';
    }
    if (this.connState === 'connecting') {
      return 'connecting · 正在建连';
    }
    if (this.connState === 'retrying') {
      return 'retrying · 回退重连中';
    }
    if (this.connState === 'auth-expired') {
      return 'auth-expired · 登录已失效';
    }
    return 'idle · 未连接';
  }

  private connColor(): ResourceColor {
    if (this.connState === 'live') {
      return $r('app.color.brand');
    }
    if (this.connState === 'auth-expired') {
      return $r('app.color.error');
    }
    if (this.connState === 'retrying' || this.connState === 'open-wait' || this.connState === 'connecting') {
      return $r('app.color.text_secondary');
    }
    return $r('app.color.text_tertiary');
  }

  private canSend(): boolean {
    return !this.sending && !this.authExpired && this.connState === 'live'
      && this.snapshotAt > 0 && this.activeId().length > 0;
  }

  private canSendFor(key: string): boolean {
    return this.canSend() && this.activeKey === key;
  }

  private btnBg(enabled: boolean): ResourceColor {
    return enabled ? $r('app.color.brand') : $r('app.color.input_bg');
  }

  private btnFg(enabled: boolean): ResourceColor {
    return enabled ? $r('app.color.on_brand') : $r('app.color.text_tertiary');
  }

  private saveDraft(): void {
    if (this.activeKey === 'A') {
      this.draftA = this.draftText;
    } else if (this.activeKey === 'B') {
      this.draftB = this.draftText;
    }
  }

  private loadDraft(): void {
    this.draftText = this.activeKey === 'A' ? this.draftA : (this.activeKey === 'B' ? this.draftB : '');
  }

  private pollForeground(): void {
    if (!this.fgInit || this.disposed) {
      return;
    }
    const tick: number = AppStorage.get<number>('appForegroundTick') ?? this.fgTick;
    if (tick === this.fgTick) {
      return;
    }
    this.fgTick = tick;
    const fg: boolean = AppStorage.get<boolean>('appForeground') ?? true;
    if (fg) {
      this.onForegroundCheck();
    } else {
      this.fgBackgroundAt = Date.now();
      this.pushLog('app 退后台（foreground tick=' + tick + '）· 保留草稿与当前视图');
      this.foregroundText = '退后台 @ ' + clockText(this.fgBackgroundAt) + '（tick=' + tick + '）；回前台将强制重订阅并回读。';
      this.refreshDerived();
    }
  }

  private onForegroundCheck(): void {
    const now: number = Date.now();
    const bgFor: number = this.fgBackgroundAt > 0 ? now - this.fgBackgroundAt : 0;
    this.pushLog('回前台 @ ' + clockText(now) + ' → 强制核对（epoch next、重订阅、session/events 回读）');
    this.foregroundText = '回前台 @ ' + clockText(now) + '（后台 ' + Math.round(bgFor / 100) / 10
      + 's）→ 强制重订阅 + 回读；旧连接 epoch 的迟到帧被 gate 丢弃。';
    if (this.authExpired) {
      this.pushLog('回前台：auth-expired，保持停止，不重连');
      this.refreshDerived();
      return;
    }
    if (this.activeId().length === 0) {
      this.pushLog('回前台：尚无活动会话，跳过重订阅');
      this.refreshDerived();
      return;
    }
    if (!this.reconnectSeriesActive) {
      // A foreground recheck is not a disconnect: keep outage/recover counters
      // untouched and save a separate "before recheck" baseline for the diff.
      this.fgCheckAt = now;
      this.preCursor = this.follow.cursor;
      this.preSeqs = [];
      for (let i = 0; i < this.follow.records.length; i++) {
        this.preSeqs.push(this.follow.records[i].seq);
      }
      this.preReason = 'foreground';
      this.preText = '回前台基线（' + clockText(now) + '）：epoch ' + this.currentEpoch
        + ' · cursor ' + this.preCursor + ' · records ' + this.preSeqs.length;
    }
    this.retryAttempt = 0;
    this.clearRetryTimer();
    this.openFresh('foreground', 0);
    this.refreshDerived();
  }

  private capturePreDisconnect(reason: string): void {
    this.preCursor = this.follow.cursor;
    this.preSeqs = [];
    for (let i = 0; i < this.follow.records.length; i++) {
      this.preSeqs.push(this.follow.records[i].seq);
    }
    this.preDisconnectAt = Date.now();
    this.preReason = reason;
    this.preText = '断线前基线（' + reason + ' @ ' + clockText(this.preDisconnectAt) + '）：epoch ' + this.currentEpoch
      + ' · cursor ' + this.preCursor + ' · records ' + this.preSeqs.length;
  }

  private clearRetryTimer(): void {
    if (this.retryTimer !== -1) {
      clearTimeout(this.retryTimer);
      this.retryTimer = -1;
    }
  }

  private scheduleRetry(): void {
    if (this.disposed || this.authExpired) {
      return;
    }
    if (this.retryTimer !== -1) {
      this.pushLog('重连定时器已存在 → 保持单任务（忽略重复调度）');
      return;
    }
    const attempt: number = this.retryAttempt;
    const delay: number = backoffDelayMs(attempt, Math.random());
    const scheduledAt: number = Date.now();
    const tick: RetryTick = {
      attempt: attempt, delayMs: delay, scheduledAt: scheduledAt, firedAt: 0,
    };
    this.retryTicks.push(tick);
    if (this.retryTicks.length > 14) {
      this.retryTicks.shift();
    }
    this.retryTicksThisSeries += 1;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = -1;
      tick.firedAt = Date.now();
      this.runReconnectAttempt(attempt);
    }, delay);
    this.pushLog('retry schedule #' + (attempt + 1) + ' attempt=' + attempt + ' delayMs=' + delay
      + ' cap=' + backoffCapLabel(attempt) + ' at=' + clockText(scheduledAt));
    this.refreshDerived();
  }

  private runReconnectAttempt(attempt: number): void {
    if (this.disposed || this.authExpired) {
      return;
    }
    if (this.connectInFlight || this.connectingSocket) {
      this.pushLog('retry attempt=' + (attempt + 1) + ' 被单任务守卫跳过（已有连接任务）');
      this.retryAttempt = attempt + 1;
      this.scheduleRetry();
      return;
    }
    this.retryAttempt = attempt + 1;
    this.pushLog('retry fire #' + (attempt + 1) + ' attempt=' + attempt + ' → 发起连接');
    this.openFresh('retry', attempt);
  }

  private openFresh(reason: string, attempt: number): void {
    if (this.disposed || this.authExpired) {
      return;
    }
    this.clearRetryTimer();
    const old: NativeMuxClient | null = this.mux;
    this.mux = null;
    const epoch: number = this.gate.next();
    this.currentEpoch = epoch;
    this.generation = epoch;
    if (old !== null) {
      old.dispose('p07-' + reason).catch(() => {});
    }
    this.connectingSocket = false;
    this.connectInFlight = false;
    this.connectAndFollow(epoch, reason, attempt);
  }

  private connectAndFollow(epoch: number, reason: string, attempt: number): void {
    if (this.disposed || this.authExpired) {
      return;
    }
    const sid: string = this.activeId();
    if (sid.length === 0) {
      this.pushLog('连接被拒绝：没有活动 sessionId');
      return;
    }
    if (this.connectInFlight) {
      this.pushLog('连接被拒绝：已有连接任务在进行（单任务）');
      return;
    }
    this.connectInFlight = true;
    this.connectingSocket = true;
    this.lastConnectReason = reason;
    this.connState = attempt > 0 ? 'retrying' : 'connecting';
    const mux: NativeMuxClient = new NativeMuxClient(this.origin);
    this.mux = mux;
    const callbacks: MuxCallbacks = {
      onOpen: () => {
        this.onMuxOpen(epoch, mux, sid);
      },
      onHeaders: (report: MuxHeaderReport) => {
        this.trace('WS headers epoch=' + epoch + ' names=' + report.headerNames.join(','));
      },
      onText: (text: string) => {
        this.handleRawFrame(text, epoch, sid);
      },
      onBinary: (byteLength: number) => {
        this.binaryFrames += 1;
        this.pushLog('收到二进制帧 ' + byteLength + ' B（已忽略）');
      },
      onClosed: (code: number, closeReason: string) => {
        this.onMuxClosed(epoch, mux, code, closeReason);
      },
      onError: (code: number, data: string, message: string) => {
        this.onMuxError(epoch, mux, code, data, message);
      },
      onTimeout: (phase: string) => {
        this.onMuxTimeout(epoch, mux, phase);
      },
    };
    this.pushLog('connect start epoch=' + epoch + ' reason=' + reason + ' attempt=' + attempt
      + ' session=' + sid);
    mux.connect(callbacks, { cookie: true, originPort: true }).then((ok: boolean) => {
      this.trace('connect() resolved ok=' + ok + ' epoch=' + epoch + ' reason=' + reason);
      if (this.mux !== mux) {
        return;
      }
      this.connectInFlight = false;
      if (!ok && !this.authExpired && this.currentEpoch === epoch) {
        this.connectingSocket = false;
        this.handleLoss(epoch, 'connect-false', 0, '');
      }
    }).catch(() => {
      this.trace('connect() rejected epoch=' + epoch);
      if (this.mux !== mux) {
        return;
      }
      this.connectInFlight = false;
      this.connectingSocket = false;
      this.handleLoss(epoch, 'connect-throw', 0, '');
    });
    this.refreshDerived();
  }

  private onMuxOpen(epoch: number, mux: NativeMuxClient, sid: string): void {
    if (this.mux !== mux || epoch !== this.currentEpoch || this.authExpired) {
      this.pushLog('忽略旧连接 onOpen（epoch=' + epoch + ' current=' + this.currentEpoch + '）');
      return;
    }
    this.connectingSocket = false;
    this.socketOpenedAt = Date.now();
    this.connState = 'open-wait';
    // Every socket gets a fresh follow reducer: a retry/foreground recheck
    // opens a brand-new follow stream, so the old "socket-lost" phase must not
    // stick after the new snapshot arrives (the snapshot would otherwise keep
    // the stale socket-lost label while events are actually being applied).
    this.follow = createFollowState();
    this.followId = this.nextStreamId('follow');
    const address: FollowAddressArg = { kind: 'session', sessionId: sid };
    const request: FollowRequestArg = { address: address, activate: true, assistantStream: true };
    const args: FollowArgs = { request: request };
    const text: string = buildMuxOpen(this.followId, 'session/follow', args);
    this.pushLog('WS 101 open epoch=' + epoch + ' · follow open ' + this.followId + '（先于发送/快照）');
    mux.send(text).then((sent: boolean) => {
      if (!sent) {
        this.pushLog('follow open 发送失败（WS 未连接）');
      }
    }).catch(() => {
      this.pushLog('follow open 发送异常');
    });
    this.refreshDerived();
  }

  private onMuxClosed(epoch: number, mux: NativeMuxClient, code: number, reason: string): void {
    if (this.mux !== mux || epoch !== this.currentEpoch) {
      this.pushLog('忽略旧连接 onClosed epoch=' + epoch + ' current=' + this.currentEpoch + ' code=' + code);
      return;
    }
    this.mux = null;
    this.connectInFlight = false;
    this.connectingSocket = false;
    this.pushLog('WS closed epoch=' + epoch + ' code=' + code + ' reason「' + clipText(reason, 40) + '」');
    this.follow = markFollowSocketLost(this.follow, Date.now());
    this.handleLoss(epoch, 'closed', code, reason);
  }

  private onMuxError(epoch: number, mux: NativeMuxClient, code: number, data: string, message: string): void {
    if (this.mux !== mux || epoch !== this.currentEpoch) {
      this.pushLog('忽略旧连接 onError epoch=' + epoch + ' current=' + this.currentEpoch);
      return;
    }
    this.pushLog('WS error epoch=' + epoch + ' code=' + code + ' data=' + (data.length > 0 ? data : '（空）')
      + ' message=' + clipText(message, 60));
    if (data === '401' || data === '403' || code === 401 || code === 403) {
      this.handleAuthExpired(epoch, 'WS ' + (data.length > 0 ? data : '' + code));
      return;
    }
    this.mux = null;
    this.connectInFlight = false;
    this.connectingSocket = false;
    const dead: NativeMuxClient = mux;
    dead.dispose('p07-wserror').catch(() => {});
    this.follow = markFollowSocketLost(this.follow, Date.now());
    this.handleLoss(epoch, 'error-' + code, code, message);
  }

  private onMuxTimeout(epoch: number, mux: NativeMuxClient, phase: string): void {
    if (this.mux !== mux || epoch !== this.currentEpoch || this.authExpired) {
      this.pushLog('忽略旧连接 onTimeout epoch=' + epoch + ' phase=' + phase);
      return;
    }
    this.pushLog('WS timeout epoch=' + epoch + ' phase=' + phase);
    this.mux = null;
    this.connectInFlight = false;
    this.connectingSocket = false;
    const dead: NativeMuxClient = mux;
    dead.dispose('p07-timeout').catch(() => {});
    this.follow = markFollowSocketLost(this.follow, Date.now());
    this.handleLoss(epoch, 'timeout-' + phase, 0, '');
  }

  private handleLoss(epoch: number, kind: string, code: number, reason: string): void {
    if (epoch !== this.currentEpoch || this.disposed) {
      this.pushLog('忽略旧 generation 的连接丢失 epoch=' + epoch + ' current=' + this.currentEpoch);
      return;
    }
    if (this.authExpired) {
      return;
    }
    if (this.connState === 'retrying' && this.retryTimer !== -1) {
      this.pushLog('重复 loss（' + kind + '）被忽略：回退定时器已存在（单任务）');
      return;
    }
    this.clearRetryTimer();
    this.connectingSocket = false;
    this.connectInFlight = false;
    if (!this.reconnectSeriesActive) {
      this.reconnectSeriesActive = true;
      this.outageCount += 1;
      this.capturePreDisconnect(kind + (code !== 0 ? ' code=' + code : ''));
      this.retryAttempt = 0;
      this.retryTicks = [];
      this.retryTicksThisSeries = 0;
    }
    this.connState = 'retrying';
    this.pushLog('进入断线态 kind=' + kind + ' → 单任务回退重连（不自动重放写）');
    this.refreshDerived();
    this.scheduleRetry();
  }

  private handleAuthExpired(epoch: number, source: string): void {
    if (this.authExpired) {
      return;
    }
    this.authExpired = true;
    this.clearRetryTimer();
    if (this.rec01Timer !== -1) {
      clearTimeout(this.rec01Timer);
      this.rec01Timer = -1;
    }
    const dead: NativeMuxClient | null = this.mux;
    this.mux = null;
    this.connectingSocket = false;
    this.connectInFlight = false;
    this.connState = 'auth-expired';
    if (dead !== null) {
      dead.dispose('p07-auth-expired').catch(() => {});
    }
    this.authText = '登录已失效（' + source + '，401/403）@ ' + clockText(Date.now())
      + '：Host 已撤销本设备登录。已停止自动重连（重试计数冻结在 ' + this.retryTicksThisSeries
      + '）；旧数据不可再取；未清除其它来源凭据；需返回重新配对才能恢复。';
    this.pushLog('auth-expired（' + source + '）→ 停止重连，不循环配对（epoch=' + epoch + '）');
    this.refreshDerived();
  }

  private handleRawFrame(text: string, epoch: number, sid: string): void {
    if (!this.gate.accept(epoch)) {
      this.staleDroppedView = this.gate.dropped();
      this.staleNote = '合成投递（真实旧帧内容，人工再次投递）epoch=' + epoch + ' 迟到 → 当前 epoch '
        + this.currentEpoch + '：generation gate 丢弃；状态未写入（cursor ' + this.follow.cursor
        + ' / records ' + this.follow.records.length + ' 保持不变）';
      this.pushLog('REC-07 generation gate 丢弃旧帧 epoch=' + epoch + ' current=' + this.currentEpoch
        + ' · 状态未写入 cursor=' + this.follow.cursor + ' records=' + this.follow.records.length);
      this.refreshDerived();
      return;
    }
    if (!belongsToSession(sid, this.activeId(), epoch, this.currentEpoch)) {
      this.wrongSessionFrames += 1;
      this.pushLog('session gate 丢弃非当前会话帧（session 归属检查，已忽略）');
      this.refreshDerived();
      return;
    }
    this.handleText(text, epoch);
  }

  private handleText(text: string, epoch: number): void {
    this.textFrames += 1;
    const outcome = parseMuxServerFrame(text);
    if (!outcome.ok || outcome.frame === null) {
      this.malformedFrames += 1;
      this.pushLog('畸形 server 帧：' + outcome.problem);
      this.refreshDerived();
      return;
    }
    const frame: MuxServerFrame = outcome.frame;
    if (frame.streamId === this.followId && this.followId.length > 0) {
      this.handleFollowFrame(frame, text, epoch);
    } else {
      this.unknownFrames += 1;
      this.pushLog('未知 streamId 的 ' + frame.type + ' 帧（已忽略）');
    }
    this.refreshDerived();
  }

  private handleFollowFrame(frame: MuxServerFrame, rawText: string, epoch: number): void {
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
      this.onSnapshotApplied(rawText, epoch);
    } else if (applied.state.lastValueKind === 'event') {
      const record = this.follow.records.length > 0 ? this.follow.records[this.follow.records.length - 1] : null;
      const type: string = record === null ? 'event' : record.type;
      this.pushLog('follow event seq ' + applied.state.lastSeq + ' · ' + type);
    } else if (applied.state.lastValueKind === 'assistant-stream') {
      this.pushLog('assistant-stream rev ' + applied.state.assistantRevision + ' · +' + applied.state.textDeltaChars + ' 字');
    }
  }

  private onSnapshotApplied(rawText: string, epoch: number): void {
    const now: number = Date.now();
    if (this.currentSnapshotRaw.length > 0 && this.currentSnapshotEpoch !== 0
      && this.currentSnapshotEpoch !== epoch) {
      this.staleCandidateRaw = this.currentSnapshotRaw;
      this.staleCandidateEpoch = this.currentSnapshotEpoch;
      this.staleNote = '上一连接真实首快照已留作旧代次候选（epoch ' + this.staleCandidateEpoch + '）';
    }
    this.currentSnapshotRaw = rawText;
    this.currentSnapshotEpoch = epoch;
    this.snapshotAt = now;
    this.snapshotCursor = this.follow.snapshotCursor;
    this.snapshotRecords = this.follow.snapshotRecords;
    const wasOutageRecovery: boolean = this.reconnectSeriesActive && this.preDisconnectAt > 0;
    const wasForegroundCheck: boolean = !wasOutageRecovery && this.fgCheckAt > 0
      && this.lastConnectReason === 'foreground';
    if (wasOutageRecovery) {
      this.lastRecoveryMs = now - this.preDisconnectAt;
      this.recoverCount += 1;
      this.lastRecoveryLabel = '断线→新快照 ' + this.lastRecoveryMs + ' ms · reason=' + this.lastConnectReason;
    } else if (wasForegroundCheck) {
      this.lastRecoveryMs = now - this.fgCheckAt;
      this.lastRecoveryLabel = '回前台强制核对→新快照 ' + this.lastRecoveryMs + ' ms（epoch ' + epoch + '）';
    } else {
      this.lastRecoveryMs = 0;
    }
    this.fgCheckAt = 0;
    this.reconnectSeriesActive = false;
    this.retryAttempt = 0;
    this.clearRetryTimer();
    this.connectingSocket = false;
    this.connectInFlight = false;
    this.connState = 'live';
    let recNote: string = '';
    if (wasOutageRecovery) {
      recNote = ' · 断线→新快照 ' + this.lastRecoveryMs + ' ms · reason=' + this.lastConnectReason;
    } else if (wasForegroundCheck) {
      recNote = ' · 回前台→新快照 ' + this.lastRecoveryMs + ' ms';
    }
    this.pushLog('live epoch=' + epoch + ' snapshot cursor=' + this.follow.snapshotCursor + ' records '
      + this.follow.snapshotRecords + '（快照数 ' + this.follow.snapshotCount + '）' + recNote);
    this.refreshDerived();
    this.runReconcile('恢复后');
  }

  private startFollowSwitch(key: string): void {
    if (key !== 'A' && key !== 'B') {
      return;
    }
    if ((key === 'A' && this.sessionA.length === 0) || (key === 'B' && this.sessionB.length === 0)) {
      this.pushLog('连接被拒绝：会话 ' + key + ' 尚未创建');
      return;
    }
    if (this.creating) {
      this.pushLog('连接被拒绝：正在创建会话');
      return;
    }
    this.saveDraft();
    this.staleCandidateRaw = '';
    this.staleCandidateEpoch = 0;
    this.staleNote = '';
    this.currentSnapshotRaw = '';
    this.currentSnapshotEpoch = 0;
    this.follow = createFollowState();
    this.followId = '';
    this.snapshotAt = 0;
    this.snapshotCursor = -1;
    this.snapshotRecords = 0;
    this.textFrames = 0;
    this.binaryFrames = 0;
    this.malformedFrames = 0;
    this.unknownFrames = 0;
    this.wrongSessionFrames = 0;
    this.preCursor = -1;
    this.preSeqs = [];
    this.preDisconnectAt = 0;
    this.lastRecoveryMs = 0;
    this.lastRecoveryLabel = '';
    this.fgCheckAt = 0;
    this.preText = '';
    this.lastSendRpcId = '';
    this.lastSendText = '';
    this.lastSendLabel = '';
    this.lastSendSessionId = '';
    this.lastSendUnknown = false;
    this.lastSendElapsed = 0;
    this.sendText = '尚未发送（本会话）。';
    this.sendReconciledText = '';
    this.reconcileText = '尚未回读对账。';
    this.lastReconcileOk = false;
    this.retryAttempt = 0;
    this.retryTicks = [];
    this.retryTicksThisSeries = 0;
    this.reconnectSeriesActive = false;
    this.clearRetryTimer();
    this.activeKey = key;
    this.loadDraft();
    this.activeText = '当前会话 ' + key + ' · ' + this.activeId() + '（切会话会重建 epoch 与 follow 状态）';
    this.pushLog('切到会话 ' + key + ' · ' + this.activeId() + ' → dispose 旧连接、epoch next、重新订阅');
    this.openFresh('switch', 0);
    this.refreshDerived();
  }

  private prepareSessions(): void {
    if (this.creating) {
      return;
    }
    if (this.cwd.length === 0) {
      this.creatingText = '创建被拒绝：没有测试目录 cwd（请从会话列表选中测试会话后重进）。';
      return;
    }
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null) {
      return;
    }
    this.creating = true;
    this.creatingText = '正在创建 A 会话（session/create；不自动重试）…';
    const args: CreateArgs = { request: { cwd: this.cwd } };
    sdk.call('session/create', args, 15000).then((o1: RpcCallOutcome) => {
      if (!o1.ok) {
        this.creating = false;
        this.creatingText = '创建 A 失败：' + errorSummary(o1) + '（未自动重试）';
        this.pushLog('create A 失败：' + errorSummary(o1));
        if (o1.status === 401 || o1.phase === 'unauthorized') {
          this.handleAuthExpired(this.currentEpoch, 'create 401');
        }
        return;
      }
      let v1: CreateValue = {};
      if (o1.value !== null) {
        v1 = o1.value as CreateValue;
      }
      const sidA: string = typeof v1.sessionId === 'string' ? v1.sessionId : '';
      if (sidA.length === 0) {
        this.creating = false;
        this.creatingText = 'session/create A 响应缺少 sessionId（协议异常）；未重试。';
        return;
      }
      this.sessionA = sidA;
      this.sessionAReady = true;
      this.sessionAText = 'A：' + sidA;
      this.pushLog('created A ' + sidA);
      this.creatingText = '已创建 A：' + sidA + '；正在创建 B…';
      sdk.call('session/create', args, 15000).then((o2: RpcCallOutcome) => {
        this.creating = false;
        if (!o2.ok) {
          this.creatingText = 'A 已创建（' + sidA + '）；B 创建失败：' + errorSummary(o2) + '（未自动重试）';
          this.pushLog('create B 失败：' + errorSummary(o2));
          this.refreshDerived();
          return;
        }
        let v2: CreateValue = {};
        if (o2.value !== null) {
          v2 = o2.value as CreateValue;
        }
        const sidB: string = typeof v2.sessionId === 'string' ? v2.sessionId : '';
        if (sidB.length === 0) {
          this.creatingText = 'A 已创建；B 响应缺少 sessionId（协议异常）；未重试。';
          this.refreshDerived();
          return;
        }
        this.sessionB = sidB;
        this.sessionBReady = true;
        this.sessionBText = 'B：' + sidB;
        this.creatingText = '已创建 A/B 两个独立测试会话（各一次 session/create，不自动重试）。';
        this.pushLog('created B ' + sidB);
        this.refreshDerived();
      }).catch(() => {
        this.creating = false;
        this.creatingText = 'B 的 session/create 异常（回执不确定）：不自动重发；可回读 session/list 后再人工决定。';
        this.pushLog('create B 异常（不自动重发）');
        this.refreshDerived();
      });
    }).catch(() => {
      this.creating = false;
      this.creatingText = 'A 的 session/create 异常（回执不确定）：不自动重发；可回读 session/list 后再人工决定。';
      this.pushLog('create A 异常（不自动重发）');
      this.refreshDerived();
    });
    this.refreshDerived();
  }

  private sendPrompt(label: string, text: string, timeoutMs: number): void {
    if (!this.canSend()) {
      this.sendText = '发送被拒绝：当前写操作已冻结（' + this.writeFreezeText + '）';
      return;
    }
    const sdk: NativeSessionSdk | null = this.sdk;
    const sid: string = this.activeId();
    if (sdk === null || sid.length === 0) {
      return;
    }
    this.sending = true;
    this.lastSendLabel = label;
    this.lastSendText = text;
    this.lastSendRpcId = util.generateRandomUUID(false);
    this.lastSendSessionId = sid;
    this.lastSendUnknown = false;
    this.sendReconciledText = '';
    const startedAt: number = Date.now();
    this.sendText = '发送中「' + label + '」rpcId=' + this.lastSendRpcId + ' · timeoutMs=' + timeoutMs
      + ' · at ' + clockText(startedAt) + '（发送中禁用按钮）';
    this.pushLog('send begin「' + label + '」rpcId=' + this.lastSendRpcId + ' timeoutMs=' + timeoutMs + ' ms=' + startedAt);
    const part: PromptTextPart = { type: 'text', text: text };
    const request: PromptRequestArg = {
      requestId: this.lastSendRpcId, sessionId: sid, mode: 'queue', content: [part],
      clientTimeZone: 'Asia/Shanghai',
    };
    const args: PromptArgs = { request: request };
    this.refreshDerived();
    sdk.call('session/prompt', args, timeoutMs).then((outcome: RpcCallOutcome) => {
      this.sending = false;
      const elapsed: number = Date.now() - startedAt;
      this.lastSendElapsed = elapsed;
      if (outcome.ok) {
        this.lastSendUnknown = false;
        this.sendText = 'accepted（' + elapsed + ' ms）·「' + label + '」· rpcId ' + this.lastSendRpcId
          + ' · session ' + sid + ' · at ' + clockText(Date.now()) + '（不自动重发）';
        this.pushLog('send accepted「' + label + '」' + elapsed + ' ms rpcId=' + this.lastSendRpcId);
      } else {
        this.lastSendUnknown = true;
        this.sendText = '⚠ 未确认 accepted（' + errorSummary(outcome) + '）·「' + label + '」· rpcId '
          + this.lastSendRpcId + ' · 结果未知；不自动重发；恢复后按 rpcId 对账。';
        this.pushLog('send 未确认「' + label + '」' + errorSummary(outcome) + ' · 不自动重发');
        if (outcome.status === 401 || outcome.status === 403 || outcome.phase === 'unauthorized') {
          this.handleAuthExpired(this.currentEpoch, 'prompt ' + outcome.status);
        } else if (this.connState === 'live' && this.snapshotAt > 0) {
          this.runReconcile('回执未知后');
        }
      }
      this.refreshDerived();
    }).catch(() => {
      this.sending = false;
      this.lastSendUnknown = true;
      this.sendText = '⚠ session/prompt 异常（回执不确定）·「' + label + '」· rpcId ' + this.lastSendRpcId
        + ' · 结果未知；不自动重发；恢复后按 rpcId 对账。';
      this.pushLog('send 异常「' + label + '」· 不自动重发');
      this.refreshDerived();
    });
  }

  private sendRec01Delayed(): void {
    if (!this.canSend()) {
      this.sendText = 'REC-01 延时发送被拒绝：当前写操作已冻结。';
      return;
    }
    if (this.rec01Timer !== -1) {
      this.sendText = 'REC-01 延时发送已布置，等待发出中（不重复布置）。';
      return;
    }
    const now: number = Date.now();
    const sendAt: number = now + REC01_DELAY_MS;
    this.pushLog('rec01 armed ms=' + now + ' sendAt=' + sendAt + ' delayMs=' + REC01_DELAY_MS
      + ' → 宿主侧应在 ~sendAt+30ms 前切断 eth0');
    this.sendText = 'REC-01 延时发送已布置 @ ' + clockText(now) + '：' + clockText(sendAt)
      + '（' + REC01_DELAY_MS + ' ms 后）发出；请宿主侧在 sendAt 附近断网（详情看 hilog）。';
    this.rec01Timer = setTimeout(() => {
      this.rec01Timer = -1;
      this.sendPrompt('REC-01 延时（外部断网）', PROMPT_REC01, REC01_DELAYED_TIMEOUT_MS);
    }, REC01_DELAY_MS);
    this.refreshDerived();
  }

  private sendRec01ShortTimeout(): void {
    this.sendPrompt('REC-01 短超时 ' + REC01_SHORT_TIMEOUT_MS + 'ms（回执窗口注入）', PROMPT_REC01,
      REC01_SHORT_TIMEOUT_MS);
  }

  private injectOldSnapshot(): void {
    if (this.staleCandidateRaw.length === 0) {
      this.staleNote = '没有上一连接的真实快照可注入（需先完成一次重连/重订阅）。';
      this.refreshDerived();
      return;
    }
    if (this.staleCandidateEpoch === this.currentEpoch) {
      this.staleNote = '候选帧 epoch 与当前 epoch 相同，拒绝注入（不是旧代次）。';
      this.refreshDerived();
      return;
    }
    const beforeCursor: number = this.follow.cursor;
    const beforeRecords: number = this.follow.records.length;
    this.staleInjected += 1;
    this.pushLog('REC-07 开始合成投递旧帧（真实快照内容）：epoch=' + this.staleCandidateEpoch
      + ' → current=' + this.currentEpoch + ' · 注入前 cursor=' + beforeCursor + ' records=' + beforeRecords);
    this.handleRawFrame(this.staleCandidateRaw, this.staleCandidateEpoch, this.activeId());
    this.refreshDerived();
  }

  private runReconcile(label: string): void {
    const sdk: NativeSessionSdk | null = this.sdk;
    const sid: string = this.activeId();
    if (sdk === null || sid.length === 0) {
      this.reconcileText = label + '：没有活动会话，无法回读。';
      return;
    }
    if (this.reconciling) {
      this.pushLog('对账已在进行，忽略重复触发（' + label + '）');
      return;
    }
    this.reconciling = true;
    const at: number = Date.now();
    const query: SessionEventsQuery = { sessionId: sid, beforeSeq: null, throughSeq: null, maxMessages: 200 };
    this.pushLog('session/events 回读对账（' + label + '）');
    this.refreshDerived();
    sdk.eventsPage(query).then((outcome: RpcCallOutcome) => {
      this.reconciling = false;
      if (!outcome.ok) {
        if (outcome.status === 401 || outcome.status === 403 || outcome.phase === 'unauthorized') {
          this.handleAuthExpired(this.currentEpoch, 'events ' + outcome.status);
          return;
        }
        this.reconcileText = label + ' 回读失败：' + errorSummary(outcome) + '（不自动重试）';
        this.pushLog('reconcile 失败：' + errorSummary(outcome));
        this.refreshDerived();
        return;
      }
      const page: SessionEventsPage | null = parseSessionEventsPage(outcome.value);
      if (page === null) {
        this.reconcileText = label + '：session/events 返回不符合协议（解析失败）。';
        this.refreshDerived();
        return;
      }
      const followSeqs: number[] = [];
      for (let i = 0; i < this.follow.records.length; i++) {
        followSeqs.push(this.follow.records[i].seq);
      }
      const readSeqs: number[] = [];
      for (let i = 0; i < page.records.length; i++) {
        readSeqs.push(page.records[i].seq);
      }
      const d = diffSequences(followSeqs, readSeqs, this.follow.cursor, page.cursor);
      this.lastReconcileOk = d.ok;
      const sum: RunSummary = summarizeRun(page.records);
      let text: string = label + ' 回读 @ ' + clockText(at) + '：session ' + sid
        + '\nReadback cursor ' + page.cursor + ' · records ' + page.records.length + ' · hasMore ' + page.hasMore
        + ' · follow cursor ' + this.follow.cursor + ' · follow records ' + this.follow.records.length
        + '\nseq 对账：added ' + d.added + ' · missing ' + d.missing.length + ' · duplicate ' + d.duplicate.length
        + ' · lost ' + d.lost + ' · contiguous ' + d.contiguousFromZero + ' · cursorMatchesLast ' + d.cursorMatchesLast
        + ' · ok ' + d.ok;
      text += '\n用户消息 ' + sum.userMessages.length + '（注入 ' + sum.injectedUserMessages + '）· assistant '
        + sum.assistantMessages.length + ' · turn/end ' + sum.turnEnds.length;
      if (this.lastSendSessionId === sid && this.lastSendRpcId.length > 0) {
        let rpcHits: number = 0;
        let textHits: number = 0;
        for (let i = 0; i < sum.userMessages.length; i++) {
          if (sum.userMessages[i].rpcId === this.lastSendRpcId) {
            rpcHits += 1;
          }
          if (sum.userMessages[i].text === this.lastSendText) {
            textHits += 1;
          }
        }
        text += '\n最近发送「' + this.lastSendLabel + '」rpcId ' + this.lastSendRpcId + ' → Host user/message '
          + rpcHits + ' 条 · 同文本 ' + textHits + ' 条';
        if (this.lastSendUnknown) {
          if (rpcHits === 1) {
            this.sendReconciledText = '已对账：Host 收到该 rpcId 的 user/message 恰 1 条 → 只执行一次；客户端未自动重发。';
          } else if (rpcHits === 0) {
            this.sendReconciledText = '已对账：Host 中该 rpcId 的 user/message 0 条 → 未送达/结果未知；未自动重发。';
          } else {
            this.sendReconciledText = '⚠ 异常：该 rpcId 在 Host 有 ' + rpcHits + ' 条 user/message（重复）。';
          }
        }
      }
      if (sum.assistantMessages.length > 0) {
        const lastA = sum.assistantMessages[sum.assistantMessages.length - 1];
        text += '\n最后 assistant：seq ' + lastA.seq + ' · ' + lastA.text.length + ' 字 · 尾「'
          + clipTail(lastA.text, 36) + '」';
      }
      if (sum.turnEnds.length > 0) {
        const lastT = sum.turnEnds[sum.turnEnds.length - 1];
        text += '\nturn/end：seq ' + lastT.seq + ' · ' + lastT.kind + ' · abort=' + lastT.abortReason;
      }
      this.reconcileText = text;
      this.pushLog('reconcile ' + label + '：readback ' + page.cursor + '/' + page.records.length
        + ' · follow ' + this.follow.cursor + '/' + this.follow.records.length + ' · ok=' + d.ok);
      this.refreshDerived();
    }).catch(() => {
      this.reconciling = false;
      this.reconcileText = label + ' 回读异常（未捕获）；不自动重试。';
      this.refreshDerived();
    });
  }

  private refreshDerived(): void {
    this.stateLabel = this.stateTitle();
    this.staleDroppedView = this.gate.dropped();
    this.sessionAReady = this.sessionA.length > 0;
    this.sessionBReady = this.sessionB.length > 0;
    this.sendReady = this.canSend();
    this.reconcileReady = this.activeId().length > 0 && !this.reconciling;
    this.staleReady = this.staleCandidateRaw.length > 0 && this.staleCandidateEpoch !== this.currentEpoch;
    this.activeText = this.activeKey.length === 0
      ? '尚未选择/连接会话。'
      : '当前会话 ' + this.activeKey + ' · ' + this.activeId() + ' · epoch ' + this.currentEpoch;

    // snapshot / follow summary
    if (this.snapshotAt === 0) {
      this.snapshotText = '尚未收到当前会话的快照（须先连接并等 session/follow snapshot）。';
    } else {
      this.snapshotText = '快照 @ ' + clockText(this.snapshotAt) + ' · epoch ' + this.currentSnapshotEpoch
        + ' · cursor ' + this.snapshotCursor + ' · records ' + this.snapshotRecords
        + ' · 会话 ' + this.activeKey;
    }
    this.followText = 'follow ' + this.follow.phase + ' · cursor ' + this.follow.cursor + ' · records '
      + this.follow.records.length + ' · 快照数 ' + this.follow.snapshotCount + ' · event 帧 '
      + this.follow.eventFrames + ' · appended ' + this.follow.appendedEvents + ' · dup ' + this.follow.duplicateEvents
      + ' · gap ' + this.follow.gapEvents + ' · assistant-stream 帧 ' + this.follow.assistantFrames
      + '（rev ' + this.follow.assistantRevision + '，文本 +' + this.follow.textDeltaChars + ' 字）\n'
      + 'WS 文本帧 ' + this.textFrames + ' · binary ' + this.binaryFrames + ' · malformed ' + this.malformedFrames
      + ' · unknown ' + this.unknownFrames + ' · wrongSession ' + this.wrongSessionFrames;

    // events summary for the active session
    const sum: RunSummary = summarizeRun(this.follow.records);
    let ev: string = 'user/message ' + sum.userMessages.length + ' · 注入 user ' + sum.injectedUserMessages
      + ' · assistant/message ' + sum.assistantMessages.length + ' · tool ' + sum.toolCalls.length
      + ' · turn/end ' + sum.turnEnds.length + '\n';
    const uStart: number = sum.userMessages.length > 3 ? sum.userMessages.length - 3 : 0;
    for (let i = uStart; i < sum.userMessages.length; i++) {
      const u = sum.userMessages[i];
      ev += 'user seq ' + u.seq + ' · rpc ' + clipText(u.rpcId, 8) + ' · 「' + clipText(u.text, 46) + '」\n';
    }
    if (sum.assistantMessages.length > 0) {
      const lastA = sum.assistantMessages[sum.assistantMessages.length - 1];
      ev += 'assistant seq ' + lastA.seq + ' · ' + lastA.text.length + ' 字 · 尾「' + clipTail(lastA.text, 34) + '」\n';
    }
    if (sum.turnEnds.length > 0) {
      const lastT = sum.turnEnds[sum.turnEnds.length - 1];
      ev += 'turn/end seq ' + lastT.seq + ' · ' + lastT.kind + ' · abort=' + lastT.abortReason;
    } else {
      ev += '（尚无 turn/end）';
    }
    this.eventsText = ev;

    // retry ticks / recovery
    let rt: string = '';
    const tickStart: number = this.retryTicks.length > 8 ? this.retryTicks.length - 8 : 0;
    for (let i = tickStart; i < this.retryTicks.length; i++) {
      const t: RetryTick = this.retryTicks[i];
      rt += '#' + (t.attempt + 1) + ' delay ' + t.delayMs + ' ms（cap ' + backoffBaseMs(t.attempt)
        + '）· scheduled ' + clockText(t.scheduledAt) + ' · fired '
        + (t.firedAt > 0 ? clockText(t.firedAt) : '待发') + '\n';
    }
    const checks = checkRetryTicks(this.retryTicks);
    let okCount: number = 0;
    for (let i = 0; i < checks.length; i++) {
      if (checks[i].ok) {
        okCount += 1;
      }
    }
    this.retryText = '断线次数 ' + this.outageCount + ' · 恢复次数 ' + this.recoverCount + ' · 本轮重试 '
      + this.retryTicksThisSeries + ' 次 · tick 校验 ' + okCount + '/' + checks.length + ' 通过\n' + rt;
    if (this.connState === 'retrying' && this.retryTimer !== -1) {
      this.nextRetryText = '回退等待中：下一次 attempt=' + this.retryAttempt + '（上限 '
        + backoffCapLabel(this.retryAttempt) + ' + 向下抖动 0–20%）';
    } else if (this.authExpired) {
      this.nextRetryText = '已停止自动重连（auth-expired）；不会循环配对。';
    } else if (this.connState === 'live') {
      this.nextRetryText = '在线：无待发重连定时器。';
    } else {
      this.nextRetryText = '当前无待发重连定时器。';
    }
    if (this.outageCount > 0 && this.reconnectSeriesActive) {
      this.recoveryText = '尚未恢复到新快照：断线中 · epoch ' + this.currentEpoch + ' · outage#'
        + this.outageCount + ' / recover#' + this.recoverCount
        + (this.lastRecoveryLabel.length > 0 ? '\n上一次恢复：' + this.lastRecoveryLabel : '');
    } else if (this.lastRecoveryLabel.length > 0) {
      this.recoveryText = '最近恢复：' + this.lastRecoveryLabel + ' · epoch ' + this.currentEpoch
        + ' · 累计 outage#' + this.outageCount + ' / recover#' + this.recoverCount;
    } else if (this.outageCount > 0) {
      this.recoveryText = '累计断线 ' + this.outageCount + ' 次 · 恢复 ' + this.recoverCount
        + ' 次（当前会话尚无新恢复记录）。';
    } else {
      this.recoveryText = '尚未经历断线恢复。';
    }
    this.preText = this.preText.length > 0 ? this.preText : '尚无断线前基线（未经历过断线/强制重订阅）。';
    if (this.authExpired) {
      this.writeFreezeText = '登录失效（auth-expired）：已停止发送与重连；旧数据不可再取；请返回重新配对。';
    } else if (this.connState !== 'live' || this.snapshotAt === 0) {
      this.writeFreezeText = '写冻结：当前未就绪（' + this.connState + '）。发送按钮禁用；草稿保留；恢复后不自动重放写，需显式重读与再次发送。';
    } else {
      this.writeFreezeText = '就绪：可显式发送；断线期间发送按钮会被禁用，恢复后不会自动重放任何写请求。';
    }
    this.draftSummary = '草稿（按会话独立）：A「' + clipText(this.draftA, 28) + '」 · B「'
      + clipText(this.draftB, 28) + '」 · 当前=' + (this.activeKey.length > 0 ? this.activeKey : '（无）');
    let st: string = '旧代次候选：' + (this.staleCandidateRaw.length > 0
      ? 'epoch ' + this.staleCandidateEpoch + ' 的真实旧快照（当前 epoch ' + this.currentEpoch + '）'
      : '尚无（需一次重连/重订阅）')
      + ' · 注入 ' + this.staleInjected + ' 次 · gate 丢弃 ' + this.gate.dropped() + ' 次 · 状态写入 0';
    if (this.staleNote.length > 0) {
      st += '\n' + this.staleNote;
    }
    this.staleText = st;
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
        Text('恢复与故障注入自检（P0-07）')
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
            // 1. status
            Column({ space: 8 }) {
              this.CardHeader('① 恢复状态（REC-01/02/05/06/07/08/09）')
              Row() {
                Text(this.stateLabel)
                  .fontSize(17)
                  .fontWeight(FontWeight.Bold)
                  .fontColor(this.connColor())
                Blank()
                Text('epoch ' + this.generation)
                  .fontSize(11)
                  .fontColor($r('app.color.text_tertiary'))
              }
              .width('100%')
              Text('测试目录 cwd：' + (this.cwd.length > 0 ? this.displayPath(this.cwd) : '（空）'))
                .fontSize(11)
                .fontColor($r('app.color.text_secondary'))
                .lineHeight(17)
                .width('100%')
              Text(this.activeText)
                .fontSize(11)
                .fontColor($r('app.color.text_primary'))
                .lineHeight(17)
                .width('100%')
              Text(this.writeFreezeText)
                .fontSize(12)
                .fontWeight(FontWeight.Medium)
                .fontColor(this.connState === 'live' ? $r('app.color.brand_text') : $r('app.color.error'))
                .lineHeight(18)
                .width('100%')
              Text(this.activeKey.length > 0 ? this.draftSummary : '')
                .fontSize(11)
                .fontColor($r('app.color.text_secondary'))
                .lineHeight(17)
                .width('100%')
              Text(this.authText)
                .fontSize(11)
                .fontColor($r('app.color.error'))
                .lineHeight(17)
                .width('100%')
            }
            .width('100%')
            .padding(16)
            .backgroundColor($r('app.color.card'))
            .borderRadius(20)
            .border({ width: 1, color: $r('app.color.border') })
            .alignItems(HorizontalAlign.Start)

            // 2. sessions + connect
            Column({ space: 8 }) {
              this.CardHeader('② 准备 A/B 真实测试会话并连接（session/create · session/follow）')
              Text(this.creatingText)
                .fontSize(12)
                .fontColor($r('app.color.text_secondary'))
                .lineHeight(18)
                .width('100%')
              Text(this.sessionAText + '\n' + this.sessionBText)
                .fontSize(11)
                .fontColor($r('app.color.text_primary'))
                .lineHeight(17)
                .width('100%')
              Button(this.creating ? '正在创建…' : '创建 A/B 测试会话（各一次 session/create）')
                .width('100%')
                .height(44)
                .fontSize(13)
                .backgroundColor(this.btnBg(!this.creating && this.cwd.length > 0))
                .fontColor(this.btnFg(!this.creating && this.cwd.length > 0))
                .enabled(!this.creating && this.cwd.length > 0)
                .onClick(() => {
                  this.prepareSessions();
                })
              Row({ space: 8 }) {
                Button('连接/重连 A')
                  .layoutWeight(1)
                  .height(42)
                  .fontSize(13)
                  .backgroundColor(this.btnBg(this.sessionAReady && !this.creating))
                  .fontColor(this.btnFg(this.sessionAReady && !this.creating))
                  .enabled(this.sessionAReady && !this.creating)
                  .onClick(() => {
                    this.startFollowSwitch('A');
                  })
                Button('切到/连接 B')
                  .layoutWeight(1)
                  .height(42)
                  .fontSize(13)
                  .backgroundColor(this.btnBg(this.sessionBReady && !this.creating))
                  .fontColor(this.btnFg(this.sessionBReady && !this.creating))
                  .enabled(this.sessionBReady && !this.creating)
                  .onClick(() => {
                    this.startFollowSwitch('B');
                  })
              }
              .width('100%')
              Text('切会话会 dispose 旧连接并递增 epoch，重新订阅后只接受当前会话的帧；草稿按 A/B 独立保存。')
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

            // 3. send / write freeze
            Column({ space: 8 }) {
              this.CardHeader('③ 发送与草稿（REC-01 回执未知 · REC-02 流中断 · REC-04 切会话 · REC-09 写冻结）')
              Text('本页发送按钮仅在 live 且已有快照时可用；断线时禁用并保留草稿；不自动重放写。')
                .fontSize(11)
                .fontColor($r('app.color.text_secondary'))
                .lineHeight(17)
                .width('100%')
              TextInput({ text: this.draftText, placeholder: '草稿（按会话独立；切会话/断线保留）' })
                .width('100%')
                .height(42)
                .fontSize(13)
                .backgroundColor($r('app.color.input_bg'))
                .fontColor($r('app.color.text_primary'))
                .onChange((value: string) => {
                  this.draftText = value;
                  this.saveDraft();
                  this.refreshDerived();
                })
              Button('A：发送短提示（' + PROMPT_A_SHORT.substring(0, 9) + '…）')
                .width('100%')
                .height(42)
                .fontSize(13)
                .fontWeight(FontWeight.Medium)
                .backgroundColor(this.btnBg(this.sendReady && this.activeKey === 'A'))
                .fontColor(this.btnFg(this.sendReady && this.activeKey === 'A'))
                .enabled(this.sendReady && this.activeKey === 'A')
                .onClick(() => {
                  this.sendPrompt('A 短提示', PROMPT_A_SHORT, 20000);
                })
              Button('A：发送长回复（切会话 / 流中断用）')
                .width('100%')
                .height(42)
                .fontSize(13)
                .fontWeight(FontWeight.Medium)
                .backgroundColor(this.btnBg(this.sendReady && this.activeKey === 'A'))
                .fontColor(this.btnFg(this.sendReady && this.activeKey === 'A'))
                .enabled(this.sendReady && this.activeKey === 'A')
                .onClick(() => {
                  this.sendPrompt('A 长回复（切会话/流中断用）', PROMPT_A_LONG, 20000);
                })
              Button('A：发送 Raft 长回复（REC-02 流中断用）')
                .width('100%')
                .height(42)
                .fontSize(13)
                .fontWeight(FontWeight.Medium)
                .backgroundColor(this.btnBg(this.sendReady && this.activeKey === 'A'))
                .fontColor(this.btnFg(this.sendReady && this.activeKey === 'A'))
                .enabled(this.sendReady && this.activeKey === 'A')
                .onClick(() => {
                  this.sendPrompt('A Raft 长回复（REC-02 流中断用）', PROMPT_STREAM, 20000);
                })
              Button('B：发送短提示（' + PROMPT_B_SHORT.substring(0, 9) + '…）')
                .width('100%')
                .height(42)
                .fontSize(13)
                .fontWeight(FontWeight.Medium)
                .backgroundColor(this.btnBg(this.sendReady && this.activeKey === 'B'))
                .fontColor(this.btnFg(this.sendReady && this.activeKey === 'B'))
                .enabled(this.sendReady && this.activeKey === 'B')
                .onClick(() => {
                  this.sendPrompt('B 短提示', PROMPT_B_SHORT, 20000);
                })
              Button('REC-01：延时 ' + REC01_DELAY_MS + ' ms 发送（供外部断网）')
                .width('100%')
                .height(42)
                .fontSize(13)
                .fontWeight(FontWeight.Medium)
                .backgroundColor(this.btnBg(this.sendReady))
                .fontColor(this.btnFg(this.sendReady))
                .enabled(this.sendReady)
                .onClick(() => {
                  this.sendRec01Delayed();
                })
              Button('REC-01：短超时 ' + REC01_SHORT_TIMEOUT_MS + ' ms 发送（回执窗口注入）')
                .width('100%')
                .height(42)
                .fontSize(13)
                .fontWeight(FontWeight.Medium)
                .backgroundColor(this.btnBg(this.sendReady))
                .fontColor(this.btnFg(this.sendReady))
                .enabled(this.sendReady)
                .onClick(() => {
                  this.sendRec01ShortTimeout();
                })
              Text(this.sendText)
                .fontSize(12)
                .fontColor($r('app.color.text_primary'))
                .lineHeight(18)
                .width('100%')
              Text(this.sendReconciledText)
                .fontSize(12)
                .fontWeight(FontWeight.Medium)
                .fontColor($r('app.color.brand_text'))
                .lineHeight(18)
                .width('100%')
            }
            .width('100%')
            .padding(16)
            .backgroundColor($r('app.color.card'))
            .borderRadius(20)
            .border({ width: 1, color: $r('app.color.border') })
            .alignItems(HorizontalAlign.Start)

            // 4. snapshot / follow / events
            Column({ space: 8 }) {
              this.CardHeader('④ 当前会话快照、follow 与事件（REC-04 归属 / REC-02 补齐）')
              Text(this.snapshotText)
                .fontSize(11)
                .fontColor($r('app.color.text_primary'))
                .lineHeight(17)
                .width('100%')
              Text(this.followText)
                .fontSize(11)
                .fontColor($r('app.color.text_secondary'))
                .lineHeight(17)
                .width('100%')
              Text(this.eventsText)
                .fontSize(11)
                .fontColor($r('app.color.text_primary'))
                .lineHeight(17)
                .width('100%')
            }
            .width('100%')
            .padding(16)
            .backgroundColor($r('app.color.card'))
            .borderRadius(20)
            .border({ width: 1, color: $r('app.color.border') })
            .alignItems(HorizontalAlign.Start)

            // 5. recovery metrics + reconcile
            Column({ space: 8 }) {
              this.CardHeader('⑤ 恢复指标与回读对账（REC-02/05/08；显式重读，不把界面当最终一致）')
              Text(this.recoveryText)
                .fontSize(12)
                .fontWeight(FontWeight.Medium)
                .fontColor($r('app.color.text_primary'))
                .lineHeight(18)
                .width('100%')
              Text(this.preText)
                .fontSize(11)
                .fontColor($r('app.color.text_secondary'))
                .lineHeight(17)
                .width('100%')
              Text(this.nextRetryText)
                .fontSize(11)
                .fontColor($r('app.color.text_secondary'))
                .lineHeight(17)
                .width('100%')
              Text(this.retryText)
                .fontSize(10)
                .fontColor($r('app.color.text_secondary'))
                .lineHeight(16)
                .width('100%')
              Text(this.foregroundText)
                .fontSize(11)
                .fontColor($r('app.color.text_secondary'))
                .lineHeight(17)
                .width('100%')
              Button(this.reconciling ? '正在回读对账…' : 'session/events 回读对账（手动）')
                .width('100%')
                .height(44)
                .fontSize(13)
                .backgroundColor(this.btnBg(this.reconcileReady))
                .fontColor(this.btnFg(this.reconcileReady))
                .enabled(this.reconcileReady)
                .onClick(() => {
                  this.runReconcile('手动');
                })
              Text(this.reconcileText)
                .fontSize(11)
                .fontColor($r('app.color.text_primary'))
                .lineHeight(17)
                .width('100%')
            }
            .width('100%')
            .padding(16)
            .backgroundColor($r('app.color.card'))
            .borderRadius(20)
            .border({ width: 1, color: $r('app.color.border') })
            .alignItems(HorizontalAlign.Start)

            // 6. stale frame injection
            Column({ space: 8 }) {
              this.CardHeader('⑥ REC-07 旧代次帧（真实旧快照内容，合成再次投递；记录 generation 日志）')
              Text(this.staleText)
                .fontSize(11)
                .fontColor($r('app.color.text_primary'))
                .lineHeight(17)
                .width('100%')
              Button('注入上一连接的旧代次快照（合成投递）')
                .width('100%')
                .height(44)
                .fontSize(13)
                .backgroundColor(this.btnBg(this.staleReady))
                .fontColor(this.btnFg(this.staleReady))
                .enabled(this.staleReady)
                .onClick(() => {
                  this.injectOldSnapshot();
                })
              Text('说明：旧帧内容来自上一连接真实首快照；本按钮做一次合成投递以验证 gate。网络真实迟到帧难以稳定复现，未声称网络实测。')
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

            // 7. log
            Column({ space: 6 }) {
              this.CardHeader('事件与恢复日志（最近 ' + LOG_SHOW + ' 条；不含凭据/帧原文）')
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
