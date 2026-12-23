import { RecentConnection } from '../services/AppPreferences';
import { AmbientBackground } from '../components/AmbientBackground';
import { relativeTimeLabel } from '../core/format';
import { GLASS, RADIUS } from '../core/design/theme';

@Component
export struct ConnectView {
  @Prop serverInput: string = '';
  @Prop busy: boolean = false;
  @Prop errorMessage: string = '';
  @Prop recent: RecentConnection[] = [];
  @Prop lastAuthority: string = '';
  @Prop safeTop: number = 0;
  @Prop safeBottom: number = 0;
  @State focused: boolean = false;

  onInputChange: (value: string) => void = (value: string) => {};
  onSubmit: () => void = () => {};
  onRecentTap: (item: RecentConnection) => void = (item: RecentConnection) => {};
  onContinue: () => void = () => {};
  onOpenSettings: () => void = () => {};
  onOpenHelp: () => void = () => {};

  private hasHttpPrefix(): boolean {
    return this.serverInput.trim().toLowerCase().startsWith('http://');
  }

  private canSubmit(): boolean {
    return this.serverInput.trim().length > 0 && !this.busy;
  }

  private recentSubtitle(item: RecentConnection): string {
    return `上次连接 · ${relativeTimeLabel(item.lastUsedAt)}`;
  }

  @Builder
  IconButton(icon: Resource, label: string, action: () => void) {
    Button({ type: ButtonType.Circle, stateEffect: true }) {
      Image(icon)
        .width(22)
        .height(22)
        .objectFit(ImageFit.Contain)
    }
    .width(44)
    .height(44)
    .padding(0)
    .backgroundColor($r('app.color.glass_fill'))
    .border({ width: 1, color: $r('app.color.glass_stroke') })
    .accessibilityText(label)
    .onClick(action)
  }

  @Builder
  SectionLabel(title: string, trailing: string) {
    Row() {
      Text(title)
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.text_primary'))
      Blank()
      Text(trailing)
        .fontSize(12)
        .fontColor($r('app.color.text_tertiary'))
    }
    .width('100%')
    .alignItems(VerticalAlign.Center)
  }

  @Builder
  StepRow(step: string, text: string) {
    Row({ space: 10 }) {
      Stack() {
        Circle()
          .width(24)
          .height(24)
          .fill($r('app.color.brand_tint'))
        Text(step)
          .fontSize(12)
          .fontWeight(FontWeight.Bold)
          .fontColor($r('app.color.brand_text'))
      }
      .width(24)
      .height(24)
      Text(text)
        .fontSize(13)
        .fontColor($r('app.color.text_secondary'))
        .lineHeight(20)
        .layoutWeight(1)
    }
    .width('100%')
    .alignItems(VerticalAlign.Top)
    .margin({ top: 12 })
  }

  @Builder
  RecentRow(item: RecentConnection, showDivider: boolean) {
    Column() {
      Row({ space: 12 }) {
        Stack() {
          Circle()
            .width(36)
            .height(36)
            .fill($r('app.color.brand_tint'))
          Image($r('app.media.ic_desktop_brand'))
            .width(18)
            .height(18)
        }
        .width(36)
        .height(36)
        Column({ space: 2 }) {
          Text(item.authority)
            .fontSize(15)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_primary'))
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          Text(this.recentSubtitle(item))
            .fontSize(12)
            .fontColor($r('app.color.text_tertiary'))
        }
        .alignItems(HorizontalAlign.Start)
        .layoutWeight(1)
        Image($r('app.media.ic_chevron_right'))
          .width(18)
          .height(18)
          .opacity(0.6)
      }
      .width('100%')
      .height(60)
      .alignItems(VerticalAlign.Center)
      .onClick(() => {
        this.onRecentTap(item);
      })
      if (showDivider) {
        Divider()
          .color($r('app.color.divider'))
          .strokeWidth(1)
          .margin({ left: 48 })
      }
    }
    .width('100%')
  }

  @Builder
  TopBar() {
    Row() {
      Row({ space: 10 }) {
        Image($r('app.media.brand_mark'))
          .width(30)
          .height(30)
        Text('DSH Remote')
          .fontSize(17)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_primary'))
      }
      .alignItems(VerticalAlign.Center)
      Blank()
      this.IconButton($r('app.media.ic_settings'), '设置与关于', () => {
        this.onOpenSettings();
      })
    }
    .width('100%')
    .height(56)
    .padding({ left: 20, right: 12 })
    .alignItems(VerticalAlign.Center)
  }

  @Builder
  Hero() {
    Row() {
      Column({ space: 10 }) {
        Row({ space: 6 }) {
          Circle()
            .width(6)
            .height(6)
            .fill($r('app.color.brand'))
          Text('局域网连接')
            .fontSize(12)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.brand_text'))
            .letterSpacing(0.8)
        }
        .padding({ left: 10, right: 10, top: 5, bottom: 5 })
        .backgroundColor($r('app.color.brand_tint'))
        .borderRadius(999)

        Text('连接到你的 DSH')
          .fontSize(30)
          .fontWeight(FontWeight.Bold)
          .fontColor($r('app.color.text_primary'))
          .lineHeight(38)
        Text('在同一 Wi-Fi 下，输入电脑上的局域网地址；首次连接通过官方远程配对，已保存登录的设备可直接重连。')
          .fontSize(14)
          .fontColor($r('app.color.text_secondary'))
          .lineHeight(22)
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)

      Stack() {
        Circle()
          .width(104)
          .height(104)
          .fill($r('app.color.brand_tint'))
          .opacity(0.72)
        Image($r('app.media.brand_mark'))
          .width(82)
          .height(82)
      }
      .width(104)
      .height(104)
      .margin({ left: 6 })
    }
    .width('100%')
    .alignItems(VerticalAlign.Top)
    .margin({ top: 10 })
  }

  @Builder
  ConnectCard() {
    Column() {
      Row() {
        Text('电脑地址')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_primary'))
        Blank()
        Row({ space: 4 }) {
          Image($r('app.media.ic_help'))
            .width(14)
            .height(14)
            .opacity(0.7)
          Text('如何查看？')
            .fontSize(13)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.brand_text'))
        }
        .height(44)
        .padding({ left: 8, right: 2 })
        .alignItems(VerticalAlign.Center)
        .onClick(() => {
          this.onOpenHelp();
        })
      }
      .width('100%')
      .height(44)
      .alignItems(VerticalAlign.Center)

      Row({ space: 6 }) {
        if (!this.hasHttpPrefix()) {
          Text('http://')
            .fontSize(15)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_tertiary'))
        }
        TextInput({ text: this.serverInput, placeholder: '192.168.1.8:3080' })
          .layoutWeight(1)
          .height(56)
          .padding(0)
          .backgroundColor(Color.Transparent)
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_primary'))
          .placeholderColor($r('app.color.text_disabled'))
          .placeholderFont({ size: 15, weight: FontWeight.Regular })
          .caretColor($r('app.color.brand'))
          .enterKeyType(EnterKeyType.Go)
          .onChange((value: string) => {
            this.onInputChange(value);
          })
          .onSubmit(() => {
            if (this.canSubmit()) {
              this.onSubmit();
            }
          })
          .onFocus(() => {
            this.focused = true;
          })
          .onBlur(() => {
            this.focused = false;
          })
        if (this.serverInput.length > 0) {
          Button({ type: ButtonType.Circle, stateEffect: true }) {
            Image($r('app.media.ic_close'))
              .width(16)
              .height(16)
          }
          .width(36)
          .height(36)
          .padding(0)
          .backgroundColor($r('app.color.border'))
          .accessibilityText('清空地址')
          .onClick(() => {
            this.onInputChange('');
          })
        }
      }
      .width('100%')
      .height(56)
      .padding({ left: 14, right: 10 })
      .alignItems(VerticalAlign.Center)
      .backgroundColor($r('app.color.glass_input'))
      .borderRadius(RADIUS.l)
      .borderWidth(this.errorMessage.length > 0 ? 1.5 : (this.focused ? 1.5 : 1))
      .borderColor(this.errorMessage.length > 0 ? $r('app.color.error')
        : (this.focused ? $r('app.color.brand') : $r('app.color.glass_hairline')))
      .margin({ top: 4 })

      if (this.errorMessage.length > 0) {
        Row({ space: 6 }) {
          Image($r('app.media.ic_warning_error'))
            .width(14)
            .height(14)
            .margin({ top: 2 })
          Text(this.errorMessage)
            .fontSize(12)
            .fontColor($r('app.color.error'))
            .lineHeight(18)
            .layoutWeight(1)
        }
        .width('100%')
        .alignItems(VerticalAlign.Top)
        .margin({ top: 8 })
      } else {
        Text('在电脑端 DSH Web 的「远程连接」中查看访问地址')
          .fontSize(12)
          .fontColor($r('app.color.text_tertiary'))
          .lineHeight(18)
          .width('100%')
          .margin({ top: 8 })
      }

      Button({ type: ButtonType.Capsule, stateEffect: true }) {
        Row({ space: 8 }) {
          if (this.busy) {
            LoadingProgress()
              .width(18)
              .height(18)
              .color($r('app.color.on_brand'))
            Text('正在连接…')
              .fontSize(16)
              .fontWeight(FontWeight.Medium)
              .fontColor($r('app.color.on_brand'))
          } else {
            Text('申请配对')
              .fontSize(16)
              .fontWeight(FontWeight.Medium)
              .fontColor($r('app.color.on_brand'))
            Image($r('app.media.ic_arrow_right_on_brand'))
              .width(18)
              .height(18)
          }
        }
        .justifyContent(FlexAlign.Center)
        .alignItems(VerticalAlign.Center)
      }
      .width('100%')
      .height(52)
      .margin({ top: 16 })
      .padding(0)
      .backgroundColor($r('app.color.brand'))
      .enabled(!this.busy)
      .opacity(this.busy || this.serverInput.trim().length === 0 ? 0.55 : 1.0)
      .onClick(() => {
        if (!this.busy) {
          this.onSubmit();
        }
      })

      Row({ space: 8 }) {
        Image($r('app.media.ic_shield_brand'))
          .width(16)
          .height(16)
          .margin({ top: 1 })
        Text('配对码由电脑端 DSH 生成；核对后请在电脑上批准。')
          .fontSize(12)
          .fontColor($r('app.color.text_secondary'))
          .lineHeight(18)
          .layoutWeight(1)
      }
      .width('100%')
      .alignItems(VerticalAlign.Top)
      .margin({ top: 14 })
    }
    .width('100%')
    .padding(20)
    .margin({ top: 24 })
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
  }

  @Builder
  ContinueCard() {
    Button({ type: ButtonType.Capsule, stateEffect: true }) {
      Row({ space: 8 }) {
        Image($r('app.media.ic_clock_brand'))
          .width(18)
          .height(18)
        Text('继续上次会话')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_primary'))
        Text(this.lastAuthority)
          .fontSize(13)
          .fontColor($r('app.color.text_tertiary'))
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .layoutWeight(1)
        Image($r('app.media.ic_chevron_right'))
          .width(18)
          .height(18)
          .opacity(0.65)
      }
      .width('100%')
      .padding({ left: 16, right: 12 })
      .alignItems(VerticalAlign.Center)
    }
    .width('100%')
    .height(48)
    .padding(0)
    .margin({ top: 12 })
    .backgroundColor($r('app.color.glass_fill'))
    .border({ width: 1, color: $r('app.color.glass_stroke') })
    .onClick(() => {
      this.onContinue();
    })
  }

  @Builder
  RecentCard() {
    Column() {
      this.SectionLabel('最近连接', '轻触连接')
      Column() {
        ForEach(this.recent.slice(0, 3), (item: RecentConnection, index: number) => {
          this.RecentRow(item, index < Math.min(this.recent.length, 3) - 1)
        }, (item: RecentConnection) => `${item.origin}-${item.lastUsedAt}`)
      }
      .width('100%')
      .margin({ top: 4 })
      Text('本机已保存登录的设备轻触直接进入工作台；登录失效时会提示重新配对。')
        .fontSize(11)
        .fontColor($r('app.color.text_tertiary'))
        .lineHeight(16)
        .width('100%')
        .margin({ top: 4 })
    }
    .width('100%')
    .padding({ left: 16, right: 12, top: 14, bottom: 10 })
    .margin({ top: 14 })
    .backgroundEffect({
      radius: GLASS.radius,
      saturation: GLASS.saturation,
      brightness: GLASS.brightness,
      color: $r('app.color.glass_fill'),
    })
    .borderRadius(RADIUS.l)
    .borderWidth(1)
    .borderColor($r('app.color.glass_stroke'))
  }

  @Builder
  FirstRunCard() {
    Column() {
      this.SectionLabel('开始之前', '3 步完成')
      this.StepRow('1', '在电脑启动 DSH Web，并确认使用局域网 IP 与端口')
      this.StepRow('2', '手机与电脑连接同一个 Wi-Fi，保持 DSH 运行')
      this.StepRow('3', '提交第 1 步的 IP:端口；在电脑 DSH「远程连接」中批准')
    }
    .width('100%')
    .padding({ left: 20, right: 20, top: 16, bottom: 18 })
    .margin({ top: 14 })
    .backgroundEffect({
      radius: GLASS.radius,
      saturation: GLASS.saturation,
      brightness: GLASS.brightness,
      color: $r('app.color.glass_fill'),
    })
    .borderRadius(RADIUS.l)
    .borderWidth(1)
    .borderColor($r('app.color.glass_stroke'))
  }

  @Builder
  Footer() {
    Row() {
      Text('仅在同一局域网内连接')
        .fontSize(12)
        .fontColor($r('app.color.text_tertiary'))
      Text(' · ')
        .fontSize(12)
        .fontColor($r('app.color.text_tertiary'))
      Text('隐私与安全')
        .fontSize(12)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.brand_text'))
        .height(32)
        .padding({ left: 2, right: 2 })
        .onClick(() => {
          this.onOpenSettings();
        })
    }
    .width('100%')
    .justifyContent(FlexAlign.Center)
    .alignItems(VerticalAlign.Center)
    .margin({ top: 14 })
  }

  build() {
    Stack() {
      AmbientBackground()

      Column() {
        this.TopBar()

        Scroll() {
          Column() {
            this.Hero()
            this.ConnectCard()
            if (this.lastAuthority.length > 0) {
              this.ContinueCard()
            }
            if (this.recent.length > 0) {
              this.RecentCard()
            } else {
              this.FirstRunCard()
            }
            this.Footer()
          }
          .width('100%')
          .padding({ left: 20, right: 20, bottom: 20 })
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
