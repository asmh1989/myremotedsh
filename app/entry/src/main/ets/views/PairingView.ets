import { AmbientBackground } from '../components/AmbientBackground';
import { formatCountdown, formatPairingCode } from '../core/pairing';
import { GLASS, RADIUS } from '../core/design/theme';
import { PairingPhase, PairingSnapshot, initialPairingSnapshot } from '../services/PairingCoordinator';

@Component
export struct PairingView {
  @Prop snapshot: PairingSnapshot = initialPairingSnapshot();
  @Prop authority: string = '';
  @Prop safeTop: number = 0;
  @Prop safeBottom: number = 0;

  onBack: () => void = () => {};
  onCancel: () => void = () => {};
  onCheckNow: () => void = () => {};
  onRetryAfterError: () => void = () => {};
  onRestart: () => void = () => {};
  onHelp: () => void = () => {};
  onCopyCode: (code: string) => void = (code: string) => {};

  private isApproved(): boolean {
    return this.snapshot.phase === 'approved';
  }

  private isActive(): boolean {
    return this.snapshot.phase === 'requesting' || this.snapshot.phase === 'waiting'
      || this.snapshot.phase === 'polling-error';
  }

  private isWaiting(): boolean {
    return this.snapshot.phase === 'waiting';
  }

  private isRequesting(): boolean {
    return this.snapshot.phase === 'requesting';
  }

  private isPollingError(): boolean {
    return this.snapshot.phase === 'polling-error';
  }

  private ticketCode(): string {
    if (this.snapshot.ticket === null) {
      return '';
    }
    return this.snapshot.ticket.code;
  }

  private codeDisplay(): string {
    if (this.snapshot.phase === 'requesting' || this.snapshot.ticket === null) {
      return '•••• ••••';
    }
    return formatPairingCode(this.snapshot.ticket.code);
  }

  private pillLabel(): string {
    if (this.snapshot.phase === 'requesting') {
      return '生成中';
    }
    return '等待批准';
  }

  private sourceIp(): string {
    if (this.snapshot.ticket === null || this.snapshot.ticket.sourceIp === null) {
      return '';
    }
    return this.snapshot.ticket.sourceIp;
  }

  private progressPercent(): string {
    if (this.snapshot.ttlMs <= 0) {
      return '0%';
    }
    const ratio: number = Math.max(0, Math.min(1, this.snapshot.remainingMs / this.snapshot.ttlMs));
    return `${(ratio * 100).toFixed(1)}%`;
  }

  private progressColor(): ResourceColor {
    return this.snapshot.remainingMs <= 30000 ? $r('app.color.warning') : $r('app.color.brand');
  }

  private titleText(): string {
    if (this.snapshot.phase === 'requesting') {
      return '正在发起配对请求';
    }
    return '等待你在电脑上批准';
  }

  private subtitleText(): string {
    if (this.snapshot.phase === 'requesting') {
      return '正在向电脑端 DSH 请求一次性配对码，请稍候。';
    }
    return '打开电脑上的 DSH Web，进入「远程连接」，在配对申请中核对下方代码后点击「批准」。';
  }

  private eyebrowText(): string {
    if (this.snapshot.phase === 'requesting') {
      return '正在联系 DSH';
    }
    return '配对申请已发送';
  }

  private waitingHeadline(): string {
    if (this.snapshot.hint.length > 0) {
      return this.snapshot.hint;
    }
    if (this.snapshot.phase === 'requesting') {
      return '正在联系 DSH…';
    }
    return '等待 DSH 端批准';
  }

  private waitingSubline(): string {
    if (this.snapshot.phase === 'requesting') {
      if (this.snapshot.hint.length > 0) {
        return '正在安全地重试，不会重复生成配对码';
      }
      return '请求已发出，配对码返回后会自动显示';
    }
    return '正在自动确认，批准后会自动进入';
  }

  private terminalTitle(): string {
    if (this.snapshot.phase === 'denied') {
      return '配对申请未获批准';
    }
    if (this.snapshot.phase === 'expired') {
      return '配对申请已失效';
    }
    if (this.snapshot.phase === 'cancelled') {
      return '配对申请已取消';
    }
    return '配对未完成';
  }

  private terminalBody(): string {
    if (this.snapshot.phase === 'denied') {
      return '你在 DSH Web 端拒绝了这次申请。请确认是本人在操作，然后重新申请配对。';
    }
    if (this.snapshot.phase === 'expired') {
      return '配对码已失效或不存在。为安全起见，请重新申请一个新的配对码。';
    }
    if (this.snapshot.phase === 'cancelled') {
      return '这次配对已结束。你可以返回修改地址，或重新发起配对。';
    }
    if (this.snapshot.errorMessage.length > 0) {
      return this.snapshot.errorMessage;
    }
    return '请检查电脑端 DSH 是否仍在运行，并确认手机与电脑在同一局域网，然后重新申请。';
  }

  private terminalIcon(): Resource {
    if (this.snapshot.phase === 'expired') {
      return $r('app.media.ic_clock_warning');
    }
    if (this.snapshot.phase === 'denied') {
      return $r('app.media.ic_error_error');
    }
    if (this.snapshot.phase === 'cancelled') {
      return $r('app.media.ic_info_brand');
    }
    return $r('app.media.ic_wifi_off_error');
  }

  private terminalIconBg(): ResourceColor {
    if (this.snapshot.phase === 'expired') {
      return $r('app.color.warning_bg');
    }
    if (this.snapshot.phase === 'denied') {
      return $r('app.color.error_bg');
    }
    if (this.snapshot.phase === 'cancelled') {
      return $r('app.color.brand_tint');
    }
    return $r('app.color.error_bg');
  }

  @Builder
  TopBar() {
    Row() {
      if (this.isApproved()) {
        Row().width(52).height(44)
      } else {
        Button({ type: ButtonType.Circle, stateEffect: true }) {
          Image($r('app.media.ic_back'))
            .width(24)
            .height(24)
        }
        .width(44)
        .height(44)
        .padding(0)
        .backgroundColor(Color.Transparent)
        .accessibilityText('返回')
        .onClick(() => {
          this.onBack();
        })
      }

      Text(this.isApproved() ? '配对成功' : (this.isActive() ? '等待批准' : '配对申请'))
        .fontSize(17)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.text_primary'))
        .textAlign(TextAlign.Center)
        .layoutWeight(1)

      if (this.isActive()) {
        Row() {
          Text('帮助')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.brand_text'))
        }
        .width(52)
        .height(44)
        .justifyContent(FlexAlign.Center)
        .alignItems(VerticalAlign.Center)
        .onClick(() => {
          this.onHelp();
        })
      } else {
        Row().width(52).height(44)
      }
    }
    .width('100%')
    .height(56)
    .padding({ left: 8, right: 8 })
    .alignItems(VerticalAlign.Center)
  }

  @Builder
  CodeBoard() {
    Stack() {
      Column()
        .width('100%')
        .height('100%')
        .linearGradient({
          angle: 135,
          colors: [
            [$r('app.color.code_start'), 0.0],
            [$r('app.color.code_end'), 1.0],
          ],
        })

      Image($r('app.media.ic_radar_on_code_muted'))
        .width(196)
        .height(196)
        .opacity(0.11)
        .position({ x: '62%', y: -34 })

      Column() {
        Row() {
          Text('配对码')
            .fontSize(12)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.code_muted'))
            .letterSpacing(1.4)
          Blank()
          Row({ space: 6 }) {
            Circle()
              .width(6)
              .height(6)
              .fill($r('app.color.code_ember'))
            Text(this.pillLabel())
              .fontSize(11)
              .fontWeight(FontWeight.Medium)
              .fontColor($r('app.color.code_ember'))
          }
          .padding({ left: 10, right: 10, top: 5, bottom: 5 })
          .backgroundColor($r('app.color.code_pill_bg'))
          .borderRadius(999)
          .alignItems(VerticalAlign.Center)
        }
        .width('100%')
        .height(28)
        .alignItems(VerticalAlign.Center)

        Text(this.codeDisplay())
          .fontSize(40)
          .fontWeight(FontWeight.Bold)
          .fontColor(this.isRequesting() ? $r('app.color.code_muted') : $r('app.color.on_code'))
          .letterSpacing(3)
          .lineHeight(54)
          .width('100%')
          .textAlign(TextAlign.Center)
          .maxLines(1)
          .minFontSize(28)
          .maxFontSize(40)
          .margin({ top: 14 })

        Row() {
          Text(this.isRequesting() ? '一次性配对码生成中…' : '请与电脑端显示的配对码逐位核对')
            .fontSize(12)
            .fontColor($r('app.color.code_muted'))
            .lineHeight(18)
            .layoutWeight(1)
          if (!this.isRequesting() && this.ticketCode().length === 8) {
            Row({ space: 5 }) {
              Image($r('app.media.ic_copy_on_code'))
                .width(14)
                .height(14)
              Text('复制')
                .fontSize(12)
                .fontWeight(FontWeight.Medium)
                .fontColor($r('app.color.on_code'))
            }
            .height(36)
            .padding({ left: 8, right: 2 })
            .alignItems(VerticalAlign.Center)
            .onClick(() => {
              this.onCopyCode(this.ticketCode());
            })
          }
        }
        .width('100%')
        .height(36)
        .alignItems(VerticalAlign.Center)
        .margin({ top: 6 })
      }
      .width('100%')
      .height('100%')
      .padding({ left: 20, right: 16, top: 18, bottom: 14 })
      .alignItems(HorizontalAlign.Start)
    }
    .width('100%')
    .height(214)
    .borderRadius(RADIUS.xl)
    .clip(true)
    .border({ width: 1, color: $r('app.color.code_card_border') })
    .shadow({ radius: 28, color: $r('app.color.shadow'), offsetX: 0, offsetY: 14 })
    .margin({ top: 20 })
  }

  @Builder
  ProgressBlock() {
    Row() {
      Text('有效期还剩')
        .fontSize(12)
        .fontColor($r('app.color.text_secondary'))
      Text(formatCountdown(this.snapshot.remainingMs))
        .fontSize(14)
        .fontWeight(FontWeight.Bold)
        .fontColor(this.snapshot.remainingMs <= 30000 ? $r('app.color.warning') : $r('app.color.text_primary'))
        .margin({ left: 5 })
      Blank()
      if (this.sourceIp().length > 0) {
        Text(`来源 IP ${this.sourceIp()}`)
          .fontSize(12)
          .fontColor($r('app.color.text_tertiary'))
      }
    }
    .width('100%')
    .height(22)
    .alignItems(VerticalAlign.Center)
    .margin({ top: 16 })

    Stack({ alignContent: Alignment.Start }) {
      Row()
        .width('100%')
        .height(3)
        .backgroundColor($r('app.color.divider'))
        .borderRadius(2)
      Row()
        .width(this.progressPercent())
        .height(3)
        .backgroundColor(this.progressColor())
        .borderRadius(2)
        .animation({ duration: 250, curve: Curve.Linear })
    }
    .width('100%')
    .height(3)
    .margin({ top: 8 })
  }

  @Builder
  WaitingStatus() {
    Row() {
      LoadingProgress()
        .width(20)
        .height(20)
        .color($r('app.color.brand'))
        .margin({ top: 2 })
      Column({ space: 2 }) {
        Text(this.waitingHeadline())
          .fontSize(15)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_primary'))
        Text(this.waitingSubline())
          .fontSize(12)
          .fontColor($r('app.color.text_tertiary'))
          .lineHeight(18)
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
      .margin({ left: 10 })
      if (this.isWaiting()) {
        Text('立即检查')
          .fontSize(13)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.brand_text'))
          .height(44)
          .padding({ left: 10, right: 2 })
          .textAlign(TextAlign.Center)
          .onClick(() => {
            this.onCheckNow();
          })
      }
    }
    .width('100%')
    .alignItems(VerticalAlign.Center)
    .margin({ top: 18 })
  }

  @Builder
  PollingErrorCard() {
    Column() {
      Row({ space: 10 }) {
        Stack() {
          Circle()
            .width(36)
            .height(36)
            .fill($r('app.color.warning_bg'))
          Image($r('app.media.ic_warning_warning'))
            .width(18)
            .height(18)
        }
        .width(36)
        .height(36)
        Column({ space: 3 }) {
          Text('无法确认配对状态')
            .fontSize(15)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.warning'))
          Text(this.snapshot.errorMessage)
            .fontSize(13)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(20)
        }
        .alignItems(HorizontalAlign.Start)
        .layoutWeight(1)
      }
      .width('100%')
      .alignItems(VerticalAlign.Top)

      Text('配对码在有效期内可能仍然有效。恢复网络后重试查询，无需向电脑重复申请。')
        .fontSize(12)
        .fontColor($r('app.color.text_tertiary'))
        .lineHeight(18)
        .width('100%')
        .margin({ top: 10 })

      Button({ type: ButtonType.Capsule, stateEffect: true }) {
        Row({ space: 6 }) {
          Image($r('app.media.ic_refresh_on_code'))
            .width(16)
            .height(16)
          Text('重试查询')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.on_code'))
        }
        .justifyContent(FlexAlign.Center)
        .alignItems(VerticalAlign.Center)
      }
      .width('100%')
      .height(44)
      .padding(0)
      .margin({ top: 14 })
      .backgroundColor($r('app.color.code_start'))
      .onClick(() => {
        this.onRetryAfterError();
      })
    }
    .width('100%')
    .padding(16)
    .margin({ top: 16 })
    .backgroundColor($r('app.color.warning_bg'))
    .borderRadius(20)
    .border({ width: 1, color: $r('app.color.warning_border') })
    .alignItems(HorizontalAlign.Start)
  }

  @Builder
  HelpRow() {
    Row({ space: 6 }) {
      Image($r('app.media.ic_help_brand'))
        .width(15)
        .height(15)
      Text('找不到申请？查看步骤')
        .fontSize(13)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.brand_text'))
    }
    .width('100%')
    .height(44)
    .justifyContent(FlexAlign.Center)
    .alignItems(VerticalAlign.Center)
    .margin({ top: 4 })
    .onClick(() => {
      this.onHelp();
    })
  }

  @Builder
  SecondaryAction(label: string, icon: Resource, action: () => void) {
    Button({ type: ButtonType.Capsule, stateEffect: true }) {
      Row({ space: 8 }) {
        Image(icon)
          .width(18)
          .height(18)
        Text(label)
          .fontSize(15)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_primary'))
      }
      .justifyContent(FlexAlign.Center)
      .alignItems(VerticalAlign.Center)
    }
    .width('100%')
    .height(48)
    .padding(0)
    .backgroundColor($r('app.color.glass_fill'))
    .border({ width: 1, color: $r('app.color.glass_stroke') })
    .onClick(action)
  }

  @Builder
  PrimaryAction(label: string, action: () => void) {
    Button({ type: ButtonType.Capsule, stateEffect: true }) {
      Row({ space: 8 }) {
        Text(label)
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.on_brand'))
        Image($r('app.media.ic_arrow_right_on_brand'))
          .width(18)
          .height(18)
      }
      .justifyContent(FlexAlign.Center)
      .alignItems(VerticalAlign.Center)
    }
    .width('100%')
    .height(52)
    .padding(0)
    .backgroundColor($r('app.color.brand'))
    .onClick(action)
  }

  @Builder
  TextAction(label: string, action: () => void) {
    Row() {
      Text(label)
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.brand_text'))
    }
    .width('100%')
    .height(44)
    .justifyContent(FlexAlign.Center)
    .alignItems(VerticalAlign.Center)
    .onClick(action)
  }

  @Builder
  WaitingContent() {
    Column() {
      Row({ space: 6 }) {
        Circle()
          .width(6)
          .height(6)
          .fill($r('app.color.brand'))
        Text(this.eyebrowText())
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.brand_text'))
          .letterSpacing(0.8)
      }
      .padding({ left: 10, right: 10, top: 5, bottom: 5 })
      .backgroundColor($r('app.color.brand_tint'))
      .borderRadius(999)
      .alignItems(VerticalAlign.Center)

      Text(this.titleText())
        .fontSize(24)
        .fontWeight(FontWeight.Bold)
        .fontColor($r('app.color.text_primary'))
        .lineHeight(32)
        .width('100%')
        .margin({ top: 14 })

      Text(this.subtitleText())
        .fontSize(14)
        .fontColor($r('app.color.text_secondary'))
        .lineHeight(22)
        .width('100%')
        .margin({ top: 8 })

      this.CodeBoard()

      if (this.snapshot.ticket !== null) {
        this.ProgressBlock()
      }

      if (this.isPollingError()) {
        this.PollingErrorCard()
      } else {
        this.WaitingStatus()
      }

      this.HelpRow()

      Column() {
        this.SecondaryAction('取消申请', $r('app.media.ic_close'), () => {
          this.onCancel();
        })
        this.TextAction('重新申请配对码', () => {
          this.onRestart();
        })
      }
      .width('100%')
      .margin({ top: 10 })
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
    .padding({ top: 14 })
  }

  @Builder
  ApprovedContent() {
    Column() {
      Stack() {
        Image($r('app.media.brand_mark'))
          .width(132)
          .height(132)
        Row() {
          Image($r('app.media.ic_check_on_ember'))
            .width(24)
            .height(24)
        }
        .width(46)
        .height(46)
        .borderRadius(23)
        .backgroundColor($r('app.color.code_ember'))
        .justifyContent(FlexAlign.Center)
        .alignItems(VerticalAlign.Center)
        .border({ width: 3, color: $r('app.color.bg_base') })
        .shadow({ radius: 8, color: $r('app.color.shadow'), offsetX: 0, offsetY: 3 })
        .position({ x: 90, y: 90 })
      }
      .width(140)
      .height(140)

      Text('已获批准')
        .fontSize(24)
        .fontWeight(FontWeight.Bold)
        .fontColor($r('app.color.text_primary'))
        .margin({ top: 28 })

      Text('正在进入 DSH…')
        .fontSize(14)
        .fontColor($r('app.color.text_secondary'))
        .margin({ top: 8 })

      Row({ space: 7 }) {
        Circle()
          .width(6)
          .height(6)
          .fill($r('app.color.brand'))
        Text(this.authority)
          .fontSize(13)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_primary'))
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
      }
      .padding({ left: 14, right: 14, top: 8, bottom: 8 })
      .backgroundColor($r('app.color.glass_fill'))
      .borderRadius(999)
      .border({ width: 1, color: $r('app.color.glass_stroke') })
      .alignItems(VerticalAlign.Center)
      .margin({ top: 22 })

      Row({ space: 8 }) {
        LoadingProgress()
          .width(16)
          .height(16)
          .color($r('app.color.brand'))
        Text('正在建立会话并打开工作台')
          .fontSize(12)
          .fontColor($r('app.color.text_tertiary'))
      }
      .alignItems(VerticalAlign.Center)
      .margin({ top: 26 })
    }
    .width('100%')
    .alignItems(HorizontalAlign.Center)
    .padding({ top: 68 })
  }

  @Builder
  TerminalContent() {
    Column() {
      Column() {
        Stack() {
          Circle()
            .width(68)
            .height(68)
            .fill(this.terminalIconBg())
          Image(this.terminalIcon())
            .width(30)
            .height(30)
        }
        .width(68)
        .height(68)

        Text(this.terminalTitle())
          .fontSize(24)
          .fontWeight(FontWeight.Bold)
          .fontColor($r('app.color.text_primary'))
          .margin({ top: 20 })
          .textAlign(TextAlign.Center)

        Text(this.terminalBody())
          .fontSize(14)
          .fontColor($r('app.color.text_secondary'))
          .lineHeight(22)
          .textAlign(TextAlign.Center)
          .margin({ top: 10 })

        Row({ space: 6 }) {
          Image($r('app.media.ic_desktop'))
            .width(14)
            .height(14)
            .opacity(0.65)
          Text(this.authority)
            .fontSize(13)
            .fontColor($r('app.color.text_tertiary'))
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
        }
        .margin({ top: 18 })
        .alignItems(VerticalAlign.Center)
        .padding({ left: 12, right: 12, top: 7, bottom: 7 })
        .backgroundColor($r('app.color.input_bg'))
        .borderRadius(999)
      }
      .width('100%')
      .padding({ left: 22, right: 22, top: 26, bottom: 24 })
      .backgroundEffect({
        radius: GLASS.radius,
        saturation: GLASS.saturation,
        brightness: GLASS.brightness,
        color: $r('app.color.glass_fill'),
      })
      .borderRadius(RADIUS.xl)
      .borderWidth(1)
      .borderColor($r('app.color.glass_stroke'))
      .shadow({ radius: 30, color: $r('app.color.glass_shadow'), offsetX: 0, offsetY: 10 })
      .alignItems(HorizontalAlign.Center)
      .margin({ top: 28 })

      Column() {
        this.PrimaryAction('重新申请', () => {
          this.onRestart();
        })
        Row().height(10)
        this.SecondaryAction('返回修改地址', $r('app.media.ic_back'), () => {
          this.onBack();
        })
      }
      .width('100%')
      .margin({ top: 24 })
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }

  build() {
    Stack() {
      AmbientBackground()

      Column() {
        this.TopBar()

        Scroll() {
          Column() {
            if (this.isApproved()) {
              this.ApprovedContent()
            } else if (this.isActive()) {
              this.WaitingContent()
            } else {
              this.TerminalContent()
            }
          }
          .width('100%')
          .padding({ left: 20, right: 20, bottom: 24 })
        }
        .width('100%')
        .layoutWeight(1)
        .scrollBar(BarState.Off)
        .edgeEffect(EdgeEffect.Spring)
      }
      .width('100%')
      .height('100%')
      .padding({ top: this.safeTop, bottom: this.safeBottom })
    }
    .width('100%')
    .height('100%')
  }
}
