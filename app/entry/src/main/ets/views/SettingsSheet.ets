import { nextThemeMode, themeModeLabel } from '../core/design/theme';

@Component
export struct SettingsSheet {
  @Prop inWorkspace: boolean = false;
  @Prop currentAuthority: string = '';
  @Prop autoReconnect: boolean = true;
  @Prop recentCount: number = 0;
  @Prop safeBottom: number = 0;
  @Prop workspaceMode: string = 'web';
  @Prop themeMode: string = 'system';
  @Prop reduceMotion: boolean = false;

  onClose: () => void = () => {};
  onToggleAutoReconnect: (value: boolean) => void = (value: boolean) => {};
  onClearRecent: () => void = () => {};
  onLogout: () => void = () => {};
  onChangeWorkspaceMode: (mode: string) => void = (mode: string) => {};
  onChangeThemeMode: (mode: string) => void = (mode: string) => {};
  onToggleReduceMotion: (value: boolean) => void = (value: boolean) => {};

  @Builder
  CloseButton() {
    Button({ type: ButtonType.Circle, stateEffect: true }) {
      Image($r('app.media.ic_close'))
        .width(22)
        .height(22)
    }
    .width(44)
    .height(44)
    .padding(0)
    .backgroundColor(Color.Transparent)
    .accessibilityText('关闭设置')
    .onClick(() => {
      this.onClose();
    })
  }

  @Builder
  SectionTitle(title: string) {
    Text(title)
      .fontSize(13)
      .fontWeight(FontWeight.Medium)
      .fontColor($r('app.color.text_tertiary'))
      .letterSpacing(0.5)
      .width('100%')
      .padding({ left: 4, bottom: 8 })
  }

  @Builder
  SettingLead(icon: Resource, iconBg: ResourceColor, title: string, subtitle: string) {
    Row({ space: 12 }) {
      Stack() {
        Circle()
          .width(36)
          .height(36)
          .fill(iconBg)
        Image(icon)
          .width(18)
          .height(18)
      }
      .width(36)
      .height(36)
      Column({ space: 2 }) {
        Text(title)
          .fontSize(15)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_primary'))
        Text(subtitle)
          .fontSize(12)
          .fontColor($r('app.color.text_tertiary'))
          .lineHeight(18)
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
    }
    .layoutWeight(1)
    .alignItems(VerticalAlign.Center)
  }

  @Builder
  AppearanceTrailing() {
    Button({ type: ButtonType.Capsule, stateEffect: true }) {
      Row({ space: 4 }) {
        Image(this.themeMode === 'dark'
          ? $r('app.media.ic_moon')
          : (this.themeMode === 'light' ? $r('app.media.ic_sun') : $r('app.media.ic_auto')))
          .width(15)
          .height(15)
          .opacity(0.65)
        Text(themeModeLabel(this.themeMode))
          .fontSize(13)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.brand_text'))
      }
      .alignItems(VerticalAlign.Center)
    }
    .height(48)
    .padding({ left: 10, right: 10 })
    .backgroundColor($r('app.color.input_bg'))
    .accessibilityText(`外观：${themeModeLabel(this.themeMode)}，点按切换`)
    .onClick(() => {
      this.onChangeThemeMode(nextThemeMode(this.themeMode));
    })
  }

  @Builder
  ReduceMotionTrailing() {
    Toggle({ type: ToggleType.Switch, isOn: this.reduceMotion })
      .selectedColor($r('app.color.brand'))
      .accessibilityText('减少动效')
      .onChange((isOn: boolean) => {
        this.onToggleReduceMotion(isOn);
      })
  }

  @Builder
  AutoReconnectTrailing() {
    Toggle({ type: ToggleType.Switch, isOn: this.autoReconnect })
      .selectedColor($r('app.color.brand'))
      .onChange((isOn: boolean) => {
        this.onToggleAutoReconnect(isOn);
      })
  }

  @Builder
  WorkspaceModeTrailing() {
    Toggle({ type: ToggleType.Switch, isOn: this.workspaceMode === 'native' })
      .selectedColor($r('app.color.brand'))
      .onChange((isOn: boolean) => {
        this.onChangeWorkspaceMode(isOn ? 'native' : 'web');
      })
  }

  @Builder
  ClearTrailing() {
    Text('清除')
      .fontSize(13)
      .fontWeight(FontWeight.Medium)
      .fontColor(this.recentCount > 0 ? $r('app.color.brand_text') : $r('app.color.text_disabled'))
  }

  @Builder
  ChevronTrailing() {
    Image($r('app.media.ic_chevron_right'))
      .width(18)
      .height(18)
      .opacity(0.55)
  }

  @Builder
  SecurityCard() {
    Column() {
      this.SectionTitle('安全与隐私')
      Column({ space: 12 }) {
        Row({ space: 10 }) {
          Image($r('app.media.ic_shield_brand'))
            .width(18)
            .height(18)
            .margin({ top: 1 })
          Text('配对始终由 DSH Web 端批准。应用不会读取你的 DSH 密码或登录令牌。')
            .fontSize(13)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(20)
            .layoutWeight(1)
        }
        .alignItems(VerticalAlign.Top)

        Row({ space: 10 }) {
          Image($r('app.media.ic_lock_brand'))
            .width(18)
            .height(18)
            .margin({ top: 1 })
          Text('配对成功后，官方 Remote Cookie 保存在系统受保护的凭据存储中（不支持时仅本次内存），仅用于访问当前服务器，不写入明文偏好。')
            .fontSize(13)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(20)
            .layoutWeight(1)
        }
        .alignItems(VerticalAlign.Top)

        Row({ space: 10 }) {
          Image($r('app.media.ic_warning_warning'))
            .width(18)
            .height(18)
            .margin({ top: 1 })
          Text('第一版仅支持可信局域网内的 HTTP 连接，传输未加密。请勿将 DSH 端口暴露到公网。')
            .fontSize(13)
            .fontColor($r('app.color.warning'))
            .lineHeight(20)
            .layoutWeight(1)
        }
        .alignItems(VerticalAlign.Top)
      }
      .width('100%')
      .padding(16)
      .backgroundColor($r('app.color.card'))
      .borderRadius(16)
      .border({ width: 1, color: $r('app.color.border') })
    }
    .width('100%')
    .margin({ top: 18 })
  }

  @Builder
  AboutCard() {
    Column() {
      this.SectionTitle('关于')
      Column() {
        Row({ space: 12 }) {
          Image($r('app.media.brand_mark'))
            .width(44)
            .height(44)
          Column({ space: 2 }) {
            Text('DSH Remote')
              .fontSize(16)
              .fontWeight(FontWeight.Bold)
              .fontColor($r('app.color.text_primary'))
            Text('版本 0.1.0 · HarmonyOS 7 (API 26)')
              .fontSize(12)
              .fontColor($r('app.color.text_tertiary'))
          }
          .alignItems(HorizontalAlign.Start)
          .layoutWeight(1)
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)

        Divider()
          .color($r('app.color.divider'))
          .strokeWidth(1)
          .margin({ top: 16, bottom: 14 })

        Text('DSH Remote 是独立的第三方客户端，与 DeepSeek 官方无隶属或合作关系。DeepSeek Harness 的名称与界面归其权利人所有。')
          .fontSize(12)
          .fontColor($r('app.color.text_secondary'))
          .lineHeight(19)
          .width('100%')

        Text('配对采用 DeepSeek Harness 官方远程连接协议；默认由 ArkWeb 原样加载官方 DSH Web，可在设置中手动切换到实验性原生工作台（当前仅用于数据链路自检）。')
          .fontSize(12)
          .fontColor($r('app.color.text_secondary'))
          .lineHeight(19)
          .width('100%')
          .margin({ top: 10 })

        Divider()
          .color($r('app.color.divider'))
          .strokeWidth(1)
          .margin({ top: 14, bottom: 12 })

        Row({ space: 8 }) {
          Image($r('app.media.ic_globe'))
            .width(16)
            .height(16)
            .opacity(0.65)
          Text('github.com/asmh1989/myremotedsh')
            .fontSize(13)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.brand_text'))
            .copyOption(CopyOptions.LocalDevice)
            .layoutWeight(1)
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)
      }
      .width('100%')
      .padding(16)
      .backgroundColor($r('app.color.card'))
      .borderRadius(16)
      .border({ width: 1, color: $r('app.color.border') })
    }
    .width('100%')
    .margin({ top: 18 })
  }

  build() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor($r('app.color.scrim'))
        .onClick(() => {
          this.onClose();
        })

      Column() {
        Row()
          .width(36)
          .height(4)
          .backgroundColor($r('app.color.border'))
          .borderRadius(2)
          .margin({ top: 10 })

        Row() {
          Text('设置与关于')
            .fontSize(20)
            .fontWeight(FontWeight.Bold)
            .fontColor($r('app.color.text_primary'))
          Blank()
          this.CloseButton()
        }
        .width('100%')
        .height(52)
        .padding({ left: 4, right: 0 })
        .alignItems(VerticalAlign.Center)

        Scroll() {
          Column() {
            this.SectionTitle('连接')
            Column() {
              Row({ space: 12 }) {
                this.SettingLead($r('app.media.ic_desktop_brand'), $r('app.color.brand_tint'), '工作台模式',
                  this.workspaceMode === 'native'
                    ? '原生工作台（实验预览 · 数据链路自检）'
                    : '官方 DSH Web 工作台（默认）')
                this.WorkspaceModeTrailing()
              }
              .width('100%')
              .padding({ top: 12, bottom: 12 })
              .alignItems(VerticalAlign.Center)
              Divider()
                .color($r('app.color.divider'))
                .strokeWidth(1)
                .margin({ left: 48 })
              Row({ space: 12 }) {
                this.SettingLead($r('app.media.ic_sun'), $r('app.color.brand_tint'), '外观', '跟随系统、浅色或深色（点按右侧切换）')
                this.AppearanceTrailing()
              }
              .width('100%')
              .padding({ top: 12, bottom: 12 })
              .alignItems(VerticalAlign.Center)
              Divider()
                .color($r('app.color.divider'))
                .strokeWidth(1)
                .margin({ left: 48 })
              Row({ space: 12 }) {
                this.SettingLead($r('app.media.ic_clock_brand'), $r('app.color.brand_tint'), '减少动效', '关闭界面过渡与动效，状态变化保持即时')
                this.ReduceMotionTrailing()
              }
              .width('100%')
              .padding({ top: 12, bottom: 12 })
              .alignItems(VerticalAlign.Center)
              Divider()
                .color($r('app.color.divider'))
                .strokeWidth(1)
                .margin({ left: 48 })
              Row({ space: 12 }) {
                this.SettingLead($r('app.media.ic_refresh_brand'), $r('app.color.brand_tint'), '自动恢复会话', '启动时自动进入上次已配对的工作台')
                this.AutoReconnectTrailing()
              }
              .width('100%')
              .padding({ top: 12, bottom: 12 })
              .alignItems(VerticalAlign.Center)
              Divider()
                .color($r('app.color.divider'))
                .strokeWidth(1)
                .margin({ left: 48 })
              Row({ space: 12 }) {
                this.SettingLead($r('app.media.ic_trash'), $r('app.color.input_bg'), '清除最近连接', '仅清除地址记录，不会退出当前会话')
                this.ClearTrailing()
              }
              .width('100%')
              .padding({ top: 12, bottom: 12 })
              .alignItems(VerticalAlign.Center)
              .onClick(() => {
                this.onClearRecent();
              })
            }
            .width('100%')
            .padding({ left: 16, right: 12, top: 4, bottom: 4 })
            .backgroundColor($r('app.color.card'))
            .borderRadius(16)
            .border({ width: 1, color: $r('app.color.border') })

            this.SecurityCard()
            this.AboutCard()

            if (this.inWorkspace) {
              Column() {
                this.SectionTitle('当前设备')
                Row({ space: 12 }) {
                  Stack() {
                    Circle()
                      .width(36)
                      .height(36)
                      .fill($r('app.color.error_bg'))
                    Image($r('app.media.ic_logout'))
                      .width(18)
                      .height(18)
                  }
                  .width(36)
                  .height(36)
                  Column({ space: 2 }) {
                    Text('退出此设备的登录')
                      .fontSize(15)
                      .fontWeight(FontWeight.Medium)
                      .fontColor($r('app.color.error'))
                    Text('清除本机 Cookie 并返回连接页，不撤销电脑端记录')
                      .fontSize(12)
                      .fontColor($r('app.color.text_tertiary'))
                      .lineHeight(18)
                  }
                  .alignItems(HorizontalAlign.Start)
                  .layoutWeight(1)
                  this.ChevronTrailing()
                }
                .width('100%')
                .padding(16)
                .backgroundColor($r('app.color.card'))
                .borderRadius(16)
                .border({ width: 1, color: $r('app.color.border') })
                .alignItems(VerticalAlign.Center)
                .onClick(() => {
                  this.onLogout();
                })
              }
              .width('100%')
              .margin({ top: 18 })
            }

            Row().height(12)
          }
          .width('100%')
        }
        .width('100%')
        .layoutWeight(1)
        .scrollBar(BarState.Off)
        .edgeEffect(EdgeEffect.Spring)
      }
      .width('100%')
      .height('86%')
      .padding({ left: 20, right: 20, bottom: this.safeBottom + 12 })
      .backgroundColor($r('app.color.bg_base'))
      .borderRadius({ topLeft: 32, topRight: 32 })
      .clip(true)
    }
    .width('100%')
    .height('100%')
  }
}
