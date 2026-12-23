import { GLASS, RADIUS } from '../core/design/theme';

@Component
export struct HelpSheet {
  @Prop safeBottom: number = 0;
  onClose: () => void = () => {};

  @Builder
  Step(number: string, title: string, body: string) {
    Row({ space: 12 }) {
      Stack() {
        Circle()
          .width(26)
          .height(26)
          .fill($r('app.color.brand_tint'))
        Text(number)
          .fontSize(12)
          .fontWeight(FontWeight.Bold)
          .fontColor($r('app.color.brand_text'))
      }
      .width(26)
      .height(26)
      .margin({ top: 1 })
      Column({ space: 3 }) {
        Text(title)
          .fontSize(15)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_primary'))
        Text(body)
          .fontSize(13)
          .fontColor($r('app.color.text_secondary'))
          .lineHeight(20)
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
    }
    .width('100%')
    .alignItems(VerticalAlign.Top)
  }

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
    .accessibilityText('关闭帮助')
    .onClick(() => {
      this.onClose();
    })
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
          Text('如何完成配对')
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
            Text('配对完全通过 DSH 官方的「远程连接」完成。手机只发起申请，批准动作始终在你的电脑上。')
              .fontSize(14)
              .fontColor($r('app.color.text_secondary'))
              .lineHeight(22)
              .width('100%')

            Column({ space: 18 }) {
              this.Step('1', '在电脑启动 DSH Web', '使用电脑的局域网 IP 作为 --host，而不是 0.0.0.0 或 127.0.0.1。')
              this.Step('2', '确认「远程连接」地址', '在电脑浏览器打开 DSH Web → 设置 → 远程连接，访问地址应为局域网 IP:端口。')
              this.Step('3', '在手机发起申请', '手机连接同一 Wi-Fi，在 DSH Remote 输入该 IP:端口，然后点击「申请配对」。')
              this.Step('4', '在电脑核对并批准', '在「远程连接 → 配对申请」中找到本次请求，逐位核对 8 位配对码后点击「批准」。')
              this.Step('5', '自动进入工作台', '手机获批准后会自动进入 DSH。若提示已失效，请回到连接页重新申请。')
            }
            .width('100%')
            .padding({ left: 4, right: 4, top: 6, bottom: 6 })
            .margin({ top: 18 })

            Column({ space: 8 }) {
              Row({ space: 8 }) {
                Image($r('app.media.ic_warning_warning'))
                  .width(18)
                  .height(18)
                  .margin({ top: 1 })
                Text('如果电脑端显示「当前地址无法用于跨设备登录」，请用电脑的局域网 IP 重新启动 DSH Web 后再试。')
                  .fontSize(13)
                  .fontColor($r('app.color.warning'))
                  .lineHeight(20)
                  .layoutWeight(1)
              }
              .alignItems(VerticalAlign.Top)

              Text('示例：dsh web --host 192.168.1.8 --port 3080 --no-open')
                .fontSize(12)
                .fontColor($r('app.color.text_secondary'))
                .lineHeight(19)
                .copyOption(CopyOptions.LocalDevice)
                .width('100%')
                .padding(12)
                .backgroundColor($r('app.color.input_bg'))
                .borderRadius(10)
                .margin({ top: 4 })
            }
            .width('100%')
            .padding(16)
            .backgroundColor($r('app.color.warning_bg'))
            .borderRadius(20)
            .border({ width: 1, color: $r('app.color.warning_border') })
            .margin({ top: 14 })
            .alignItems(HorizontalAlign.Start)
          }
          .width('100%')
        }
        .width('100%')
        .layoutWeight(1)
        .scrollBar(BarState.Off)
        .edgeEffect(EdgeEffect.Spring)

        Button({ type: ButtonType.Capsule, stateEffect: true }) {
          Row() {
            Text('我知道了')
              .fontSize(16)
              .fontWeight(FontWeight.Medium)
              .fontColor($r('app.color.on_brand'))
          }
          .justifyContent(FlexAlign.Center)
        }
        .width('100%')
        .height(52)
        .padding(0)
        .margin({ top: 14 })
        .backgroundColor($r('app.color.brand'))
        .onClick(() => {
          this.onClose();
        })
      }
      .width('100%')
      .height('84%')
      .padding({ left: 20, right: 20, bottom: this.safeBottom + 12 })
      .backgroundEffect({
        radius: GLASS.radiusStrong,
        saturation: GLASS.saturation,
        brightness: GLASS.brightness,
        color: $r('app.color.glass_fill_strong'),
      })
      .borderRadius({ topLeft: RADIUS.xl, topRight: RADIUS.xl })
      .borderWidth({ top: 1, left: 1, right: 1 })
      .borderColor($r('app.color.glass_stroke'))
      .shadow({
        radius: 30,
        color: $r('app.color.glass_shadow'),
        offsetX: 0,
        offsetY: -6,
      })
      .clip(true)
    }
    .width('100%')
    .height('100%')
  }
}
