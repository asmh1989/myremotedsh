/**
 * Liquid Glass ambient light field shared by the native screens.
 *
 * A soft aurora of four static light pools sits behind all glass chrome.
 * Frosted surfaces sample this field through backgroundEffect, so the light
 * visibly bleeds through the top bar, drawer, side panel and composer.
 * No realtime blur, animation or per-frame work is done here.
 */
@Component
export struct AmbientBackground {
  build() {
    Stack() {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor($r('app.color.bg_base'))

      // A diagonal veil gives the canvas a soft "lit from top-right" reading
      // before the colored pools arrive.
      Column()
        .width('100%')
        .height('100%')
        .linearGradient({
          angle: 148,
          colors: [
            [$r('app.color.glass_fill_soft'), 0.0],
            [$r('app.color.ambient_transparent'), 0.68],
          ],
        })

      Column()
        .width(520)
        .height(520)
        .radialGradient({
          center: [260, 260],
          radius: 260,
          colors: [
            [$r('app.color.ambient_teal'), 0.0],
            [$r('app.color.ambient_teal'), 0.34],
            [$r('app.color.ambient_transparent'), 1.0],
          ],
        })
        .position({ x: '42%', y: -210 })

      Column()
        .width(460)
        .height(460)
        .radialGradient({
          center: [230, 230],
          radius: 230,
          colors: [
            [$r('app.color.ambient_blue'), 0.0],
            [$r('app.color.ambient_blue'), 0.3],
            [$r('app.color.ambient_transparent'), 1.0],
          ],
        })
        .position({ x: -214, y: '20%' })

      Column()
        .width(500)
        .height(500)
        .radialGradient({
          center: [250, 250],
          radius: 250,
          colors: [
            [$r('app.color.ambient_iris'), 0.0],
            [$r('app.color.ambient_iris'), 0.3],
            [$r('app.color.ambient_transparent'), 1.0],
          ],
        })
        .position({ x: '34%', y: '55%' })

      Column()
        .width(400)
        .height(400)
        .radialGradient({
          center: [200, 200],
          radius: 200,
          colors: [
            [$r('app.color.ambient_warm'), 0.0],
            [$r('app.color.ambient_warm'), 0.34],
            [$r('app.color.ambient_transparent'), 1.0],
          ],
        })
        .position({ x: -120, y: '78%' })

      // One wide, very soft specular sweep. This is the only "highlight"
      // painted on the canvas itself; every other highlight belongs to glass.
      Row()
        .width('140%')
        .height(46)
        .linearGradient({
          angle: 90,
          colors: [
            [$r('app.color.ambient_transparent'), 0.0],
            [$r('app.color.glass_sheen'), 0.5],
            [$r('app.color.ambient_transparent'), 1.0],
          ],
        })
        .rotate({ angle: -24 })
        .opacity(0.5)
        .position({ x: '-24%', y: '22%' })
    }
    .width('100%')
    .height('100%')
    .backgroundColor($r('app.color.bg_base'))
    .clip(true)
    .hitTestBehavior(HitTestMode.None)
  }
}
