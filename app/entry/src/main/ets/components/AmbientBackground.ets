/**
 * Static "morning mist" light field shared by the native screens.
 * Three soft radial glows sit on the canvas; no realtime blur is used.
 */
@Component
export struct AmbientBackground {
  build() {
    Stack() {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor($r('app.color.bg_base'))

      Column()
        .width(380)
        .height(380)
        .radialGradient({
          center: [190, 190],
          radius: 190,
          colors: [
            [$r('app.color.ambient_teal'), 0.0],
            [$r('app.color.ambient_transparent'), 1.0],
          ],
        })
        .position({ x: '46%', y: -168 })

      Column()
        .width(340)
        .height(340)
        .radialGradient({
          center: [170, 170],
          radius: 170,
          colors: [
            [$r('app.color.ambient_blue'), 0.0],
            [$r('app.color.ambient_transparent'), 1.0],
          ],
        })
        .position({ x: -168, y: '34%' })

      Column()
        .width(400)
        .height(400)
        .radialGradient({
          center: [200, 200],
          radius: 200,
          colors: [
            [$r('app.color.ambient_warm'), 0.0],
            [$r('app.color.ambient_transparent'), 1.0],
          ],
        })
        .position({ x: '24%', y: '86%' })
    }
    .width('100%')
    .height('100%')
    .backgroundColor($r('app.color.bg_base'))
    .clip(true)
    .hitTestBehavior(HitTestMode.None)
  }
}
