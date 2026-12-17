# design/assets — 素材与复现说明

本目录是 **DSH Remote · 同频 / In Tune** 视觉设计的全部交付素材：视觉稿、图标、应用图标分层、背景、启动页、总览板与生成脚本。
完整设计规范见 [`docs/design.md`](../../docs/design.md)。

> 视觉稿为**视觉指导**，最终以 ArkUI 实现为准；稿中时间、配对码（`K7M2 9Q4X`）、地址（`192.168.3.52:3080` / `192.168.3.36`）、倒计时（`04:32`）、版本（`1.0.0`）均为**占位示例**，不得硬编码或展示为真实数据。
> 所有图形（双弧信标、图标、背景、应用图标）均为本项目自绘，无第三方图标库、无字体图标、无 DeepSeek / 华为商标素材。品牌标题与字标使用本机 `Noto Sans SC` 回退渲染；真实设备使用 HarmonyOS Sans。

## 1. 先看哪里

| 想了解 | 打开 |
|---|---|
| 浅色三关键屏总览 | [`overview/key-screens-light.png`](overview/key-screens-light.png) |
| 深色三关键屏总览 | [`overview/key-screens-dark.png`](overview/key-screens-dark.png) |
| 其余界面（最近连接 / 会话壳层 / 设置 / 已失效） | [`overview/secondary-screens-light.png`](overview/secondary-screens-light.png) |
| 单屏源图 | [`mockups/`](mockups/)（`.svg` 矢量 + `.png` 2×） |
| 图标总览 | [`icons/icon-sheet-light.png`](icons/icon-sheet-light.png)、[`icons/icon-sheet-dark.png`](icons/icon-sheet-dark.png) |
| 设计规范全文 | [`../../docs/design.md`](../../docs/design.md) |

## 2. 目录

```
design/assets/
├─ overview/          总览板（PNG + HTML 源）；key-screens-light/dark、secondary-screens-light
├─ mockups/           11 张界面：home-{light,dark}、waiting-{light,dark}、approved-{light,dark}、
│                     home-recent-light、session-light、settings-{light,dark}、expired-light（SVG + PNG）
├─ backgrounds/       bg-mesh-{light,dark}.{svg,png}（晨雾光场；PNG 1170×2532）
├─ brand/             brand-mark-{light,dark}.{svg,png}、brand-mark-ink.svg、wordmark-{light,dark}.svg
├─ app-icon/          app-icon-{background,foreground,1024}.png、start-window-icon.png、对应 SVG
├─ icons/             light/ dark/ ink/ 各 30 个 ic_*.svg（24×24，单色填充）；icon-sheet-{light,dark}.png
├─ splash/            splash-{light,dark}.{svg,png}（可选品牌启动页，1170×2532）
├─ tools/             生成与校验脚本（见 tools/README.md）
└─ README.md
```

## 3. 给 ArkUI 开发的用法

### 3.1 应用图标（分层）

1. 把 `app-icon/app-icon-background.png`、`app-icon/app-icon-foreground.png` 复制为 `AppScope/resources/base/media/app_icon_background.png`、`app_icon_foreground.png`（文件名可按工程约定，但要与 JSON 一致）。
2. 新增 `AppScope/resources/base/media/layered_image.json`：

   ```json
   { "layered-image": { "background": "$media:app_icon_background", "foreground": "$media:app_icon_foreground" } }
   ```

3. `AppScope/app.json5`：`"icon": "$media:layered_image"`。`module.json5` 的 `abilities[].icon` 同引用（或按模板省略）。
4. 前景是 1024×1024 透明 PNG（元素 alpha bbox ≈ 158–874），背景 1024×1024 不透明 RGB，**均不要预裁圆角**；由系统应用遮罩。`app-icon-1024.png` 仅作预览/兜底，不要拿它当分层前景。
5. `app-icon/start-window-icon.png`（256×256，圆角 64、透明角）用于 `startWindowIcon`；`startWindowBackground` 用颜色资源：浅 `#F2F4F7`、深 `#07111C`（放 `resources/base/element/color.json` 与 `resources/dark/element/color.json` 同名）。**不要**把整屏图当 `startWindowIcon`。
6. 可选：`splash/splash-*.png` 作为应用内品牌 Splash（1170×2532，390×844 vp）；只在首帧就绪前展示，≤800 ms，不做假进度，热启动不显示。v1 建议只用系统 StartWindow，Splash 备用。

### 3.2 品牌标记

- 浅底用 `brand/brand-mark-light.svg`（或 `.png` 480×480），深底/深色码板用 `brand-mark-dark.svg` / `brand-mark-ink.svg`。
- 首页品牌栏 28 vp；关于/启动页 120–200 vp；首页 hero 徽章为视觉稿内置的 92 vp 圆底双弧（可直接用 `mockups` 里的组合写法，或按 `tools/lib.mjs` 的 `medallionSvg` 生成资源）。
- **不要**对多色品牌标记用 `fillColor`（会破坏双色渐变，应浅/深各取对应文件）。

### 3.3 图标（30 个，`icons/light|dark|ink/ic_*.svg`）

- 24×24 viewBox，**纯填充、单色**（无 `stroke`）——这样 ArkUI `Image.fillColor()` 才能整体重着色（`fillColor` 只替换 `fill`，不替换 `stroke`；官方文档与社区实测一致）。
- 浅色直接用 `icons/light`（`#16212C`）；深色用 `icons/dark`（`#F2F5F8`）或放 `resources/dark/media` 同名资源；码板/深色底用 `icons/ink`（`#F2FAFF`）。
- 动态着色示例：

  ```ts
  Image($r('app.media.ic_refresh'))
    .width(24).height(24)
    .fillColor($r('app.color.brand_text'))
  ```

  可选 `.supportSvg2(true)`（API 21+；尊重 `fill='none'`，本套图标不含 `fill='none'`）。若使用 PNG 兜底则 `fillColor` 不生效，需双套资源或 `colorFilter`。
- 可用名称（`ic_<name>.svg`）：`logo, settings, arrow_right, back, chevron_right, chevron_down, shield, refresh, copy, check, check_circle, close, info, warning, error, clock, link, globe, desktop, wifi, wifi_off, help, lock, more, trash, logout, sun, moon, auto, radar`。
- 建议资源名：`ic_settings.svg` 等（无连字符，避免资源名限制）；`ic_logo` 是单色小标记，不是彩色品牌标记。

### 3.4 背景

- `backgrounds/bg-mesh-light.png` / `bg-mesh-dark.png`（1170×2532，3×；约 0.6–0.7 MB）可作 `Image` 背景：`.width('100%').height('100%').objectFit(ImageFit.Cover).expandSafeArea([SafeAreaType.SYSTEM], [SafeAreaEdge.TOP, SafeAreaEdge.BOTTOM])`，浅/深同名放 `resources/{base,dark}/media`。
- 或按 `docs/design.md` §4.2 用原生径向渐变重画（零大图）。**不要**加实时 blur / 动画；内容层不要盖半透明白。
- `docs/design.md` 里有完整的光池中心/半径/颜色/透明度配方。

### 3.5 视觉稿

- `mockups/*.png` 为 780×1688（390×844 @2×）；SVG 为同尺寸 vp 源。用于对照布局、字阶、色彩与状态文案，不是可直接切图的 UI 切片（请用 ArkUI 原生组件实现）。
- `mockups/session-light.*` 的虚线区是**壳层占位示意**，不是官方 DSH 界面；真实界面由 ArkWeb 原样加载。
- 视觉稿里的状态栏、手势条仅作示意，应用不绘制（由系统绘制）；实现按系统安全区自适应。
- 其余失败态（denied / 取消未知 / 无法确认 / recovering / authLost / 离线等）的版式与完整文案见 `docs/design.md` §6；未单独出图。

## 4. 复现（工具链）

```powershell
# 在仓库根目录执行
node design/assets/tools/outline-icons.mjs      # 仅在 lib.mjs 图标几何变化后需要；输出 icons-filled.generated.mjs
node design/assets/tools/build-brand.mjs        # 品牌标记、应用图标、图标集、图标总览、splash
node design/assets/tools/build-mockups.mjs      # 11 张界面 SVG + 背景 SVG
node design/assets/tools/build-overview.mjs     # 3 张总览 HTML
node design/assets/tools/render-png.mjs         # 全部资源 → PNG（Edge headless；约 1–2 分钟）
node design/assets/tools/render-png.mjs 'overview/'   # 只重渲染匹配输出路径的项（正则）
node design/assets/tools/check-contrast.mjs     # 44 组 token 对比度校验（全部 ≥4.5:1 才退出 0）
```

- 依赖：`tools/package.json`（`svg-path-properties`，仅 `outline-icons.mjs` 用）；首次 `cd design/assets/tools; npm install`。`node_modules/` 已在 `.gitignore`。
- `render-png.mjs` 默认调用本机 Edge：`C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`；不存在时需改脚本里的 `EDGE` 常量（或把路径做成环境变量覆盖）。不需要 Playwright/Puppeteer。
- `render-png.mjs` 列表包含：图标图层/应用图标/品牌/图标集/splash/背景/mockups/overview；HTML 总览也由同一脚本渲染（`{ html, png, width, height, scale }`）。
- 字体：脚本用 `Noto Sans SC` + `Segoe UI` 回退（本机无 HarmonyOS Sans）；真机以系统 HarmonyOS Sans 为准，字宽会略有差异，布局请用弹性约束（`layoutWeight` / `constraintSize` / `Scroll`）。
- 视觉稿实际是 **手写 SVG（工具生成）**，不是 Figma 导出；因此可 diff、可重建。

## 5. 校验与现状

- `check-contrast.mjs`：44/44 组文字对比度 ≥4.5:1（WCAG AA）；`docs/design.md` §4.1.3 为对照表。
- 资产：`app-icon` 8、`backgrounds` 4、`brand` 7、`icons` 4（含 3 套 × 30 个 SVG 与 2 张 sheet）、`mockups` 22、`overview` 6、`splash` 4。
- 视觉稿已人工检查：390×844、360–430 内容约束、深浅色、输入光标/清理钮不重叠、设置行右侧值不与箭头重叠、总览板图注不与页脚重叠。
- 图标为填充化轮廓（`outline-icons.mjs` 采样原 1.8 描边几何生成）；`tools/lib.mjs` 中的描边定义只作生成源，**交付的 `icons/*/ic_*.svg` 已全部为填充版**。

## 6. 已知边界 / 未出图的状态

- 只出了关键 + 次要 11 屏（浅色为主，关键屏 + 设置给了深色）；其余状态（拒绝、取消确认、取消未知、无法确认状态、重试中、请求中、401、离线、加载错误、帮助/隐私/关于、确认层、外观 P1）在 `docs/design.md` §6 有版式、组件、文案与交互规格 → 实现时按规范落地。
- 稿中的「设置」是整页版式；主线实现为 `bindSheet` 半模态（同样可接受；内容/分组/文案一致，sheet 使用系统 32 r 与材质即可）。
- 稿中的「外观」为只读「跟随系统」；手动浅/深切换是 P1（资源色两套已备好）。
- 未包含真实 DSH Web 截图；会话页为壳层示意（避免把官方界面误当作本项目资产）。
- 未在真机上验证制作结果；`docs/design.md` §11 验收清单给出了真机/模拟器走查项。
