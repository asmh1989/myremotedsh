# design/assets/tools — 素材生成脚本

所有视觉素材都由本目录脚本生成（Node.js ESM + 本机 Edge headless），可复现、可 diff。
素材用法与交付清单见 [`../README.md`](../README.md)；设计规范见 [`../../../docs/design.md`](../../../docs/design.md)。

```powershell
# 在仓库根目录
cd design/assets/tools
npm install                                  # 仅 outline-icons 需要 svg-path-properties
node outline-icons.mjs                       # lib.mjs 图标几何变更后才需要
node build-brand.mjs                         # 品牌/应用图标/图标集/splash
node build-mockups.mjs                       # 11 屏 SVG + 2 张背景 SVG
node build-overview.mjs                      # 3 张总览 HTML
node ../tools/render-png.mjs                 # 全部 → PNG
node check-contrast.mjs                      # WCAG 对比度校验（44 组）
```

> 以下命令假设工作目录是 `design/assets/tools`；从仓库根执行时把 `node xxx.mjs` 换成 `node design/assets/tools/xxx.mjs`，`../tools/render-png.mjs` 改成 `design/assets/tools/render-png.mjs`。

## 脚本一览

| 脚本 | 作用 | 输入 → 输出 |
|---|---|---|
| `lib.mjs` | 唯一 token/几何源：`LIGHT` / `DARK` 色表、`FONT`、描边图标定义（30 个）、`brandMarkSvg`、`medallionSvg`、`twinArcs`、`emberDot`、`writeAsset` | 供其他脚本 import |
| `outline-icons.mjs` | 把 `lib.mjs` 的 1.8 描边图标转成**纯填充**轮廓（沿描边采样 + 圆弧链条），保证 `Image.fillColor()` 可重着色 | `lib.mjs` → `icons-filled.generated.mjs` |
| `icons-filled.generated.mjs` | 生成的 30 个填充路径（每图标占位 `__C__`，由 `build-brand.mjs` 替换成各套颜色） | 生成物，不手改 |
| `build-brand.mjs` | 生成：品牌标记（浅/深/ink）、wordmark、应用图标（分层 SVG/PNG、合成 1024、start-window 图标）、3 套图标 SVG、浅/深 icon sheet、splash 浅/深 SVG | → `brand/`、`app-icon/`、`icons/`、`splash/` |
| `mockup-kit.mjs` | 视觉稿绘制工具：mesh、状态栏、顶栏、圆钮、卡片、按钮、输入框、进度条、图标、`T()` 文本 helper 等 | 供 `build-mockups.mjs` 使用 |
| `build-mockups.mjs` | 11 张界面 SVG + 2 张背景 SVG；内含每个屏幕的坐标与文案 | → `mockups/*.svg`、`backgrounds/*.svg` |
| `build-overview.mjs` | 3 张总览板 HTML（浅色三屏 / 深色三屏 / 其余四屏），引用 `../mockups/*.png` | → `overview/*.html` |
| `render-png.mjs` | 用 Edge headless 把 SVG/HTML 列表渲染成 PNG（按 `JOBS` 清单；可传正则只渲染子集） | → 各目录 PNG |
| `check-contrast.mjs` | 读 `lib.mjs` 的 `LIGHT`/`DARK`，计算 WCAG 2.x 对比度；正文组合 <4.5:1 退出非 0 | 只读，打印表格 |
| `package.json` / `package-lock.json` | 唯一依赖 `svg-path-properties`（轮廓采样用） | — |

## 渲染（Edge headless）

`render-png.mjs` 的 `JOBS` 数组是全部输出清单，字段：

```js
{ svg: 'mockups/home-light.svg', png: 'mockups/home-light.png', width: 390, height: 844, scale: 2 }
{ html: 'overview/key-screens-light.html', png: 'overview/key-screens-light.png', width: 1330, height: 1220, scale: 1.5 }
// 可选: transparent: true  → --default-background-color=00000000（前景/图标用）
```

- 调用：`node render-png.mjs [filterRegex]`；`filterRegex` 对 `png`、`svg`、`html` 路径做匹配（如 `'mockups/'`、`'settings-|overview/'`、`'app-icon'`）。
- Edge 路径写在脚本的 `EDGE` 常量：`C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`；换机器时改这一处。
- 每次渲染用独立临时 `--user-data-dir`（避免占用用户配置）；Edge 的截图是异步落盘的，脚本会轮询等待文件稳定再继续；并行 3 个进程。
- 渲染参数：`--headless=new --disable-gpu --hide-scrollbars --no-sandbox --window-size=W,H --force-device-scale-factor=S --screenshot=out file:///...`；HTML 总览里的相对图片按 `overview/../mockups/` 解析，实际是从 `file://` 加载本地文件。
- 若输出缺失/0 字节，脚本会报错；可单独重跑对应 filter 排查（Edge 更新偶发慢/被安全软件拦）。
- 字体：SVG/HTML 用 `'HarmonyOS Sans SC','HarmonyOS Sans','Noto Sans SC','Microsoft YaHei',sans-serif`，本机回退到 Noto Sans SC / Segoe UI；**真机字形宽度会略有差异**，设计稿是视觉指导。

## 添加/修改一个界面

1. 在 `build-mockups.mjs` 里找对应 `buildXxx()`（如 `buildHome({dark})`、`buildWaiting({dark})`、`buildApproved({dark})`、`buildSession`、`buildSettings`、`buildExpired`……），用 `mockup-kit` 的 helper 画。颜色取 `LIGHT`/`DARK`，尺寸用 vp。
2. 在文件末尾的 screens 列表注册（浅/深两版如需要）。
3. 在 `render-png.mjs` 的 `JOBS` 里加对应 `{ svg, png, width: 390, height: 844, scale: 2 }`；总览板则加 `{ html, png, width, height, scale }` 并同步 `build-overview.mjs` 的列。
4. 运行 `node build-mockups.mjs`、`node build-overview.mjs`（如需要）、`node render-png.mjs 'mockups/<name>'`。
5. 检查：390×844 基准与 360/430 约束、深浅色、文字不重叠/不截断、码字组居中、总览板页脚不压图注。

## 修改图标 / 品牌

- 几何在 `lib.mjs` 的 `STROKES`/图标定义（1.8 描边、圆头圆角）；改后依次 `node outline-icons.mjs` → `node build-brand.mjs` →（如稿里用到）`node build-mockups.mjs` → `node render-png.mjs 'icons/|app-icon/|brand/|splash/'`。
- `outline-icons.mjs` 需要 `svg-path-properties`（`npm install`）；它用圆链按 0.1 步长沿每条描边中心线采样、生成填充轮廓（因此 `icons/light|dark|ink` 里没有 `stroke`）。
- 应用图标：`build-brand.mjs` 内 `buildAppIcon()` 定义 1024 画布、背景渐变、双弧与暖点；`app-icon-background.svg` 不含前景（透明前景另出）；`app-icon-1024.png` 由 Edge 对合成 `app-icon.svg` 渲染；`start-window-icon` 用圆角蒙版导出 256。
- 品牌标记/medallion 的弧参数在 `twinArcs`、`brandMarkSvg`、`medallionSvg`；设计规则见 `docs/design.md` §2.2（缺口方向、暖点、留白、禁用改法）。

## 设计 Token 的唯一真源

- 色值：`lib.mjs` → `LIGHT` / `DARK`（同时被 mockups、brand、contrast 校验引用）。改色后同步 `docs/design.md` §4.1 与 `../README.md`（如涉及）。
- 尺寸/字阶/圆角/间距：`docs/design.md` §4.4–4.5；`mockup-kit.mjs`/`build-mockups.mjs` 中为手写坐标与字号，无自动提取。
- 对比度：改色后跑 `node check-contrast.mjs`；浅色 mesh 最亮处需真机/模拟器取样复核（§4.1.3）。

## 注意

- `tools/node_modules/` 已忽略；`icons-filled.generated.mjs` 是生成物但**建议提交**（避免其他人未装依赖就能重建 brand/mockups）。
- 脚本会直接覆盖 `design/assets/` 下对应文件；不要手改生成出的 SVG/PNG（会被下一次 build 覆盖）。手改请改脚本。
- 不抓取/不内嵌任何第三方图片；除系统字体与 Edge 自身外无外部资源。
- 所有示例值（时间、IP、配对码、倒计时、版本号）为占位，设计稿/渲染输出不参与真实连接逻辑。
