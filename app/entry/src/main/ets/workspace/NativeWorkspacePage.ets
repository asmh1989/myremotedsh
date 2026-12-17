import { hilog } from '@kit.PerformanceAnalysisKit';
import { AmbientBackground } from '../components/AmbientBackground';
import { ConnectionPhase, canRetryPhase, describeConnectionPhase } from '../core/connection/session-context';
import { NativeProbeReport, NativeSessionSdk, ProbeFaultMode } from '../services/NativeSessionSdk';

const DOMAIN: number = 0xD5A0;
const TAG: string = 'DshRemoteNative';
const AUTO_REPAIR_DELAY_MS: number = 1400;

/**
 * P0-03 native workspace preview: proves the native data path end to end
 * (protected credential → HEAD / → read-only session/list) without loading
 * any Web page. P0-04+ replaces the body with the real session list.
 *
 * The page receives only credential-free props and callbacks. The credential
 * is read by NativeSessionSdk from the protected store keyed by exact origin.
 */
@Component
export struct NativeWorkspacePage {
  @Prop authority: string = '';
  @Prop origin: string = '';
  @Prop loginTag: string = '';
  @Prop generation: number = 0;
  @Prop safeTop: number = 0;
  @Prop safeBottom: number = 0;

  onBack: () => void = () => {};
  onOpenSettings: () => void = () => {};
  onNeedPair: () => void = () => {};
  onSwitchToWeb: () => void = () => {};

  @State phase: string = 'idle';
  @State message: string = '';
  @State probing: boolean = false;
  @State credentialFound: boolean = false;
  @State credentialPersisted: boolean = false;
  @State headStatus: number = 0;
  @State rpcStatus: number = 0;
  @State rpcOk: boolean = false;
  @State sessionCount: number = 0;
  @State sessionIds: string[] = [];
  @State errorCode: string = '';
  @State elapsedMs: number = 0;
  @State faultMode: string = 'none';
  @State showDevTools: boolean = false;

  private sdk: NativeSessionSdk | null = null;
  private attempt: number = 0;
  private disposed: boolean = false;
  private repairTimer: number = -1;

  aboutToAppear(): void {
    this.sdk = new NativeSessionSdk(this.origin);
    this.runProbe('none');
  }

  aboutToDisappear(): void {
    this.disposed = true;
    this.attempt += 1;
    this.clearRepairTimer();
  }

  private clearRepairTimer(): void {
    if (this.repairTimer !== -1) {
      clearTimeout(this.repairTimer);
      this.repairTimer = -1;
    }
  }

  private phaseLabel(): string {
    if (this.phase === 'ready') {
      return '原生链路已连通';
    }
    if (this.phase === 'probing') {
      return '正在自检…';
    }
    if (this.phase === 'unauthorized') {
      return '需要重新配对';
    }
    if (this.phase === 'forbidden') {
      return '访问被拒绝';
    }
    return '链路异常';
  }

  private phaseColor(): ResourceColor {
    if (this.phase === 'ready') {
      return $r('app.color.brand');
    }
    if (this.phase === 'probing' || this.phase === 'idle') {
      return $r('app.color.text_tertiary');
    }
    if (this.phase === 'unauthorized') {
      return $r('app.color.warning');
    }
    return $r('app.color.error');
  }

  private phaseTint(): ResourceColor {
    if (this.phase === 'ready') {
      return $r('app.color.brand_tint');
    }
    if (this.phase === 'unauthorized') {
      return $r('app.color.warning_bg');
    }
    return $r('app.color.error_bg');
  }

  private runProbe(fault: ProbeFaultMode): void {
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null || this.disposed) {
      return;
    }
    this.clearRepairTimer();
    this.attempt += 1;
    const token: number = this.attempt;
    this.probing = true;
    this.phase = 'probing';
    this.message = describeConnectionPhase('probing');
    this.faultMode = fault;
    sdk.probe(fault).then((report: NativeProbeReport) => {
      if (this.disposed || token !== this.attempt) {
        return;
      }
      this.applyReport(report);
    }).catch(() => {
      if (this.disposed || token !== this.attempt) {
        return;
      }
      this.probing = false;
      this.phase = 'protocol-error';
      this.message = '自检过程中出现未预期的异常，已停止。';
      hilog.warn(DOMAIN, TAG, 'native probe rejected');
    });
  }

  private applyReport(report: NativeProbeReport): void {
    this.probing = false;
    this.phase = report.phase;
    this.message = report.message;
    this.credentialFound = report.credentialFound;
    this.credentialPersisted = report.credentialPersisted;
    this.headStatus = report.headStatus;
    this.rpcStatus = report.rpcStatus;
    this.rpcOk = report.rpcOk;
    this.sessionCount = report.sessionCount;
    this.sessionIds = report.sessionIds;
    this.errorCode = report.errorCode;
    this.elapsedMs = report.elapsedMs;
    this.faultMode = report.faultMode;
    hilog.info(DOMAIN, TAG, 'native probe: phase=%{public}s head=%{public}d rpcOk=%{public}s count=%{public}d',
      report.phase, report.headStatus, String(report.rpcOk), report.sessionCount);
    if (report.phase === 'unauthorized' && report.faultMode === 'none') {
      // 401 stops here: one explicit hand-off to the re-pair entry, never a loop.
      this.clearRepairTimer();
      this.repairTimer = setTimeout(() => {
        this.repairTimer = -1;
        if (!this.disposed && this.phase === 'unauthorized') {
          this.onNeedPair();
        }
      }, AUTO_REPAIR_DELAY_MS);
    }
  }

  private retry(): void {
    this.runProbe('none');
  }

  private stepValue(step: number): string {
    if (step === 1) {
      if (this.probing && !this.credentialFound) {
        return '校验中…';
      }
      if (!this.credentialFound) {
        return '未找到该地址的凭据';
      }
      return this.credentialPersisted ? '已从受保护存储读取' : '仅本次内存（未持久化）';
    }
    if (step === 2) {
      if (this.headStatus === 0) {
        return this.probing ? '等待中…' : '未完成';
      }
      return `HTTP ${this.headStatus}`;
    }
    if (step === 3) {
      if (this.rpcOk) {
        return `HTTP ${this.rpcStatus} · ${this.sessionCount} 个会话`;
      }
      if (this.errorCode.length > 0) {
        return `业务错误 ${this.errorCode}`;
      }
      if (this.rpcStatus > 0) {
        return `HTTP ${this.rpcStatus}`;
      }
      return this.probing ? '等待中…' : '未完成';
    }
    return '';
  }

  private stepDone(step: number): boolean {
    if (step === 1) {
      return this.credentialFound;
    }
    if (step === 2) {
      return this.headStatus === 200;
    }
    if (step === 3) {
      return this.rpcOk;
    }
    return false;
  }

  @Builder
  IconButton(icon: Resource, label: string, action: () => void) {
    Button({ type: ButtonType.Circle, stateEffect: true }) {
      Image(icon)
        .width(24)
        .height(24)
    }
    .width(44)
    .height(44)
    .padding(0)
    .backgroundColor(Color.Transparent)
    .accessibilityText(label)
    .onClick(action)
  }

  @Builder
  TopBar() {
    Column() {
      Row() {
        this.IconButton($r('app.media.ic_back'), '返回连接页', () => {
          this.onBack();
        })

        Column({ space: 1 }) {
          Text('原生工作台')
            .fontSize(15)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_primary'))
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          Text(this.authority)
            .fontSize(11)
            .fontColor($r('app.color.text_tertiary'))
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
        }
        .layoutWeight(1)
        .alignItems(HorizontalAlign.Center)
        .padding({ left: 4, right: 4 })

        this.IconButton($r('app.media.ic_refresh'), '重新校验', () => {
          this.retry();
        })
        this.IconButton($r('app.media.ic_more'), '更多操作', () => {
          this.onOpenSettings();
        })
      }
      .width('100%')
      .height(56)
      .padding({ left: 4, right: 4 })
      .alignItems(VerticalAlign.Center)
      .backgroundColor($r('app.color.card'))

      Divider()
        .color($r('app.color.divider'))
        .strokeWidth(1)
    }
    .width('100%')
  }

  @Builder
  PhaseBadge() {
    Row({ space: 6 }) {
      Circle()
        .width(7)
        .height(7)
        .fill(this.phaseColor())
      Text(this.phaseLabel())
        .fontSize(12)
        .fontWeight(FontWeight.Medium)
        .fontColor(this.phaseColor())
    }
    .padding({ left: 12, right: 12, top: 7, bottom: 7 })
    .backgroundColor(this.phaseTint())
    .borderRadius(999)
    .alignItems(VerticalAlign.Center)
  }

  @Builder
  StepRow(step: number, title: string) {
    Row({ space: 12 }) {
      Stack() {
        Circle()
          .width(28)
          .height(28)
          .fill(this.stepDone(step) ? $r('app.color.brand') : $r('app.color.input_bg'))
        if (this.stepDone(step)) {
          Image($r('app.media.ic_check_on_brand'))
            .width(16)
            .height(16)
        } else {
          Text(`${step}`)
            .fontSize(13)
            .fontWeight(FontWeight.Bold)
            .fontColor($r('app.color.text_tertiary'))
        }
      }
      .width(28)
      .height(28)

      Column({ space: 2 }) {
        Text(title)
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_primary'))
        Text(this.stepValue(step))
          .fontSize(12)
          .fontColor($r('app.color.text_tertiary'))
          .lineHeight(18)
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
    }
    .width('100%')
    .padding({ top: 10, bottom: 10 })
    .alignItems(VerticalAlign.Center)
  }

  @Builder
  CheckCard() {
    Column() {
      Row() {
        Text('原生数据链路自检')
          .fontSize(18)
          .fontWeight(FontWeight.Bold)
          .fontColor($r('app.color.text_primary'))
        Blank()
        this.PhaseBadge()
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)

      Text(this.message)
        .fontSize(13)
        .fontColor($r('app.color.text_secondary'))
        .lineHeight(21)
        .width('100%')
        .margin({ top: 10 })

      Column() {
        this.StepRow(1, '受保护凭据')
        Divider().color($r('app.color.divider')).strokeWidth(1)
        this.StepRow(2, 'HEAD / 鉴权校验')
        Divider().color($r('app.color.divider')).strokeWidth(1)
        this.StepRow(3, 'session/list 只读 RPC')
      }
      .width('100%')
      .margin({ top: 8 })

      if (this.sessionIds.length > 0) {
        Text(`前 ${this.sessionIds.length} 个会话 ID：${this.sessionIds.join('、')}`)
          .fontSize(11)
          .fontColor($r('app.color.text_tertiary'))
          .lineHeight(17)
          .width('100%')
          .margin({ top: 4 })
      }

      Row({ space: 8 }) {
        Text(`origin ${this.origin}`)
          .fontSize(11)
          .fontColor($r('app.color.text_tertiary'))
          .layoutWeight(1)
        Text(`${this.elapsedMs} ms`)
          .fontSize(11)
          .fontColor($r('app.color.text_tertiary'))
      }
      .width('100%')
      .margin({ top: 12 })
      .alignItems(VerticalAlign.Center)
    }
    .width('100%')
    .padding(18)
    .backgroundColor($r('app.color.card'))
    .borderRadius(20)
    .border({ width: 1, color: $r('app.color.border') })
  }

  @Builder
  SecondaryButton(label: string, action: () => void) {
    Button({ type: ButtonType.Capsule, stateEffect: true }) {
      Text(label)
        .fontSize(15)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.text_primary'))
    }
    .width('100%')
    .height(48)
    .padding(0)
    .backgroundColor($r('app.color.card'))
    .border({ width: 1, color: $r('app.color.border') })
    .onClick(action)
  }

  @Builder
  ActionsCard() {
    Column({ space: 10 }) {
      if (this.phase === 'unauthorized') {
        Button({ type: ButtonType.Capsule, stateEffect: true }) {
          Text('重新配对')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.on_brand'))
        }
        .width('100%')
        .height(50)
        .padding(0)
        .backgroundColor($r('app.color.brand'))
        .onClick(() => {
          this.onNeedPair();
        })
      } else if (this.phase === 'protocol-error') {
        Button({ type: ButtonType.Capsule, stateEffect: true }) {
          Text('切回官方 Web 工作台')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.on_brand'))
        }
        .width('100%')
        .height(50)
        .padding(0)
        .backgroundColor($r('app.color.brand'))
        .onClick(() => {
          this.onSwitchToWeb();
        })
      } else {
        Button({ type: ButtonType.Capsule, stateEffect: true }) {
          Text(this.probing ? '正在校验…' : '重新校验（只读）')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.on_brand'))
        }
        .width('100%')
        .height(50)
        .padding(0)
        .backgroundColor($r('app.color.brand'))
        .onClick(() => {
          if (!this.probing) {
            this.retry();
          }
        })
      }

      if (this.phase === 'forbidden') {
        this.SecondaryButton('切回官方 Web 工作台', () => {
          this.onSwitchToWeb();
        })
        Text('403 表示 DSH 的信任/来源校验未通过。应用不会自动循环配对，也不会清除凭据；请核对地址与电脑端设置后重试。')
          .fontSize(12)
          .fontColor($r('app.color.text_tertiary'))
          .lineHeight(19)
          .width('100%')
      } else if (this.phase !== 'unauthorized' && this.phase !== 'protocol-error') {
        this.SecondaryButton('切回官方 Web 工作台', () => {
          this.onSwitchToWeb();
        })
      }

      if (this.phase === 'protocol-error') {
        this.SecondaryButton('重新校验（只读）', () => {
          if (!this.probing) {
            this.retry();
          }
        })
      }
    }
    .width('100%')
    .margin({ top: 14 })
  }

  @Builder
  ContextCard() {
    Column({ space: 6 }) {
      Row() {
        Text('连接身份（不含凭据）')
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_tertiary'))
        Blank()
        Text(this.probing ? '校验中' : (canRetryPhase(this.phase as ConnectionPhase) ? '可重试' : '已停止自动重试'))
          .fontSize(11)
          .fontColor($r('app.color.text_tertiary'))
      }
      .width('100%')
      Text(`authority：${this.authority}`)
        .fontSize(12)
        .fontColor($r('app.color.text_secondary'))
        .width('100%')
      Text(`登录隔离标识：${this.loginTag.length > 0 ? this.loginTag : '（本次未生成）'} · 代次 ${this.generation}`)
        .fontSize(12)
        .fontColor($r('app.color.text_secondary'))
        .width('100%')
      Text('Cookie 只在凭据提供器与传输层之间使用，不进入页面状态、URL 或日志。')
        .fontSize(11)
        .fontColor($r('app.color.text_tertiary'))
        .lineHeight(17)
        .width('100%')
        .margin({ top: 2 })
    }
    .width('100%')
    .padding(16)
    .margin({ top: 14 })
    .backgroundColor($r('app.color.card'))
    .borderRadius(16)
    .border({ width: 1, color: $r('app.color.border') })
    .alignItems(HorizontalAlign.Start)
  }

  @Builder
  DevToolsCard() {
    Column({ space: 8 }) {
      Row() {
        Text('开发者自检')
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_tertiary'))
        Blank()
        Text(this.showDevTools ? '收起' : '展开')
          .fontSize(12)
          .fontColor($r('app.color.brand_text'))
      }
      .width('100%')
      .onClick(() => {
        this.showDevTools = !this.showDevTools;
      })

      if (this.showDevTools) {
        Text('故障注入只发起一次不带凭据的跨站来源 HEAD 请求，用于验证 DSH 的 403 处理：不清凭据、不循环配对、不自动重发写操作。')
          .fontSize(11)
          .fontColor($r('app.color.text_tertiary'))
          .lineHeight(17)
          .width('100%')
        Row({ space: 8 }) {
          Button('注入错误来源（预期 403）')
            .fontSize(12)
            .height(38)
            .backgroundColor($r('app.color.input_bg'))
            .fontColor($r('app.color.text_primary'))
            .layoutWeight(1)
            .enabled(!this.probing && this.faultMode === 'none')
            .onClick(() => {
              this.runProbe('cross-site');
            })
          Button('恢复正常校验')
            .fontSize(12)
            .height(38)
            .backgroundColor($r('app.color.input_bg'))
            .fontColor($r('app.color.text_primary'))
            .layoutWeight(1)
            .enabled(!this.probing && this.faultMode !== 'none')
            .onClick(() => {
              this.runProbe('none');
            })
        }
        .width('100%')
        if (this.faultMode === 'cross-site' && !this.probing) {
          Text(`注入结果：HTTP ${this.headStatus} → phase ${this.phase}${this.phase === 'forbidden' ? '（符合预期）' : '（与预期不符）'}`)
            .fontSize(11)
            .fontColor($r('app.color.text_secondary'))
            .width('100%')
        }
      }
    }
    .width('100%')
    .padding(16)
    .margin({ top: 14 })
    .backgroundColor($r('app.color.card'))
    .borderRadius(16)
    .border({ width: 1, color: $r('app.color.border') })
    .alignItems(HorizontalAlign.Start)
  }

  build() {
    Stack() {
      AmbientBackground()
      Column() {
        this.TopBar()
        Scroll() {
          Column() {
            this.CheckCard()
            this.ActionsCard()
            this.ContextCard()
            this.DevToolsCard()
            Row().height(24)
          }
          .width('100%')
          .padding({ left: 16, right: 16, top: 16 })
        }
        .width('100%')
        .layoutWeight(1)
        .scrollBar(BarState.Off)
        .edgeEffect(EdgeEffect.Spring)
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
