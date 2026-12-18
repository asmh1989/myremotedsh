# P1-01 主题和框架 — 交付记录（lead 自测 + 首轮 must-fix 修复；二轮红队复核：通过（有保留））

- **编号**：P1-01（`docs/native-workspace.md` §5，主题和框架）
- **首轮实现/证据提交**：feat `26f1ac30266e5b6404de2470f10176124f65ce51`（P1-01 与 P1-02 同一 HAP 交付）；docs/evidence `06b4b48bbba1bc790156bc2b30f11e6d83f5ab4d`。
- **修复提交**：`3ce864e5a7224c707c82449a11d9fc7bed06dd83`（`fix(native): resolve P1-01 evidence and P1-02 sidebar overlap must-fix`；改 `SettingsSheet` 外观胶囊 44→48vp、`theme.ts` TOUCH 注释、`shell-layout.ts` 死分支/注释、`design.test.ts` 720/1024/1280 断言、`NativeWorkspacePage` 侧栏滚动）；其后的 docs/审计提交见 `git log`。
- **最终 HAP（修复后）**：`sha256 596a7ace516727fbb0a4451f0822c798022a67e64f2153607a421c083e4054b9`；**2,725,156 B**；`2026-12-18 17:20:18.222 +08:00`；HarmonyOS 7 (API 26) **未签名 debug**（`enableSignTask=false`）。见 `hap-facts.txt`、`build.txt`。
- **红队结论**：首轮 **通过（有保留）**，OPEN-45 证据/文档 must-fix 已在修复提交逐项修；**二轮通过（有保留）**（`docs/native-acceptance.md` §4F.2；独立复算 38/38、unit 71/71、design 5/5、build HAP 未变、泄漏 0 命中）；无阻断 must-fix，OPEN-45 已关闭；OPEN-46 保留（TalkBack/系统深色/减少动效仪器测/P0 旧页）继续永久披露。P1-01 在 `docs/native-workspace.md` 保持 `[ ]`（P0 前置未收口；P1 仅实验预览，原生不设为默认）。
- **回退**：`git revert` 首轮 feat + 修复提交；P0 历史提交与 P0 验收口径未触碰。

## 1. 环境与连接

- Host：隔离实例 `http://2.0.1.2:3092`，runtime `%TEMP%\dsh-native-p04`（本机 Host IP 在 16:29 左右由 2.0.1.3 变为 2.0.1.2；旧 IP 不再可用，已用新 IP 重新配对）。owner URL / 配对码 / Cookie 不写入任何证据或日志。
- 手机模拟器：`dsh_remote_api26`（Pura X View，1320×2232 px，density 480 → **440×744 vp**，`<600` 单栏抽屉）。最终 HAP 为深色 + 减少动效开，处于会话列表（用户可见）。
- 额外宽屏模拟器（P1-02 用）：`dsh_p1_widefold`（Pura X Max；展开 2584×1828 px / density 440 → **940×665 vp**；折叠 1264×1848 px → **460×672 vp**）。本轮修复后重启、重装、重拍；**二轮复核期间运行中**（red 已只读确认 density 2.75 / EXPAND），收尾后停止，实例保留供后续 P1-05。
- 设备已配对（origin `2.0.1.2:3092`），`workspaceMode=native`，`autoReconnect` 开；卸载/重装测试期间未泄露凭据。
- **时序 INFO（red 二轮指出）**：设备 `updateTime`（手机 17:20:15.662 / 宽折叠 17:20:14.740）早于最终 HAP mtime（17:20:18.222）约 2.5s——17:20:11 与 17:20:18 的 HAP 为同源增量重建且字节未变（sha `596a7ace…` / 2,725,156 B），装上的就是同字节产物；不是“先安装后改代码”或“装旧 HAP”。

## 2. 实现内容（最终代码以 `git show` 为准）

| 文件 | 变更 |
|---|---|
| `app/entry/src/main/ets/core/design/theme.ts`（新） | `ThemeMode = system/light/dark` 与循环/标签；`TOUCH`（主触区 48vp、紧凑次控件 44vp、顶栏 56vp、图标 24vp 等，注释已改为如实描述）、`SPACE 4..48`、`RADIUS`、`SHELL`（左 280、右 340、正文最小 360、面板 20、输入框 24）、`TYPE_*` 字号/行高/字重、`MOTION` + `motionMs(base, reduceMotion)`；`LIGHT_PALETTE` / `DARK_PALETTE` 与 `contrastRatio`。 |
| `app/entry/src/main/ets/services/AppPreferences.ets` | 持久化非敏感偏好 `themeMode`、`reduceMotion`；默认 `system` / `false`；读取时 sanitize（非法值回落 `system`）。 |
| `app/entry/src/main/ets/pages/Index.ets` | 读取主题与减少动效；`applyThemeMode` 调用 `ApplicationContext.setColorMode(COLOR_MODE_NOT_SET/LIGHT/DARK)`；保存偏好；向设置与原生页传值。 |
| `app/entry/src/main/ets/views/SettingsSheet.ets` | 「外观」胶囊（跟随系统/浅色/深色 + 图标 + 文字）**修复为 48vp 高**（dump 196×144px = 65×48vp）；新增「减少动效」Toggle；原「自动恢复会话」等保持不变。 |
| `app/entry/src/main/ets/workspace/NativeWorkspacePage.ets` | 新壳用设计 token；主题设置即时应用；抽屉 `animateTo(duration = motionMs(180, reduceMotion))`，减少动效时 duration=0。侧栏滚动为 P1-02 修复，见 `../P1-02/README.md`。 |
| `app/entry/src/main/ets/views/*`、`components/*`（既有 P0 自检页） | 未重写；保留原行为与文案。P1-01 新控件用 `accessibilityText`，既有按钮沿用原 `IconButton` 标签。 |
| `app/entry/src/main/ets/core/design/shell-layout.ts`、`tests/unit/design.test.ts` | **P1-02 归属**（见 P1-02 README）；P1-01 仅在 test 运行中共享 71 测结果。 |

### 2.1 配色与对比度

`theme.ts` 语义色与 `resources/base|dark/element/color.json` 对齐。`tests/unit/design.test.ts` 用 WCAG 相对亮度公式验证 light/dark 共 16 组主文本/品牌角色对比度 **均 ≥ 4.5:1**（如 light：primary 14.80、secondary 5.73、tertiary 4.93、brandText 4.99、onBrand/brand 4.88；dark：17.92 / 10.15 / 6.85 / 12.94 / 7.88）。状态不只靠颜色：状态区用圆点 + 文案（如「原生链路已连通」「只读」），自检项用图标 + 文案；主按钮文字对比达到 AA。

### 2.2 主题与减少动效

- 外观循环：跟随系统 → 浅色 → 深色 → 跟随系统（`nextThemeMode`）；每次切换即时 `setColorMode` 并 `persist()`。
- 设置页实测（最终 HAP）：浅色（`screenshots/02-settings-light-motion-on.jpeg`）与深色（`screenshots/03-settings-dark-motion-on.jpeg`），外观胶囊均已为 48vp 高；`screenshots/01-shell-list-light.jpeg`、`04-shell-list-dark.jpeg` 为对应主题下的新壳会话列表。
- **冷启动持久化（修复后重新取证）**：深色 +「减少动效」开 → `aa force-stop` → `aa start` → 冷启动后先截列表（`05b-cold-restart-list-dark.jpeg`），再用键盘进入「链路自检」并打开设置，得到**与 03 不同字节**的 `05-cold-restart-dark-motion-on.jpeg`（背景可见「原生数据链路自检」，设置内显示「深色」+「减少动效」开）；`ui/settings-after-cold-restart.txt` 含 `原生数据链路自检`、`Text 深色`、`Text 减少动效`。`themeMode`/`reduceMotion` 写入 Preferences，不含 Cookie/设备 ID/owner 信息。
- **减少动效**：`motionMs(180, true) === 0`（单测）；抽屉开/关 `animateTo` 时长取 `motionMs(MOTION.fastMs, reduceMotion)`；开=0（即时），关=180ms。未用仪器测帧/时长，仅代码路径 + 目测 + 持久化验证。
- 跟随系统：设置显示「跟随系统」时在本机默认系统外观下回到浅色；**未切换系统级深色**做交叉验证。

### 2.3 读屏标签与键盘焦点（修复后复测）

- 新壳 TopBar 的三个图标按钮（菜单/刷新/设置）、抽屉关闭、侧栏 **7 个导航项**（会话、链路自检、实时流自检、会话运行自检、恢复与注入自检、设置与关于、离开工作台）、外观按钮、减少动效 Toggle 均有 `accessibilityText`；设置页有分组标题与说明。
- `uitest uiInput keyEvent 2049` = Tab；`2054` = Enter（最终 HAP，`Scroll` 恢复后）：
  - 冷启动后 Tab 落到顶栏菜单，系统蓝色焦点环可见（`screenshots/06-keyboard-focus-topbar.jpeg`）；
  - Enter 打开抽屉（`08-keyboard-enter-opens-drawer.jpeg`）；
  - 抽屉内再 Tab 5 次，焦点环落在「链路自检」（`07-keyboard-focus-drawer-check-item.jpeg`；第 4 次在「会话」），此时按 Enter：抽屉关闭并进入链路自检（`ui/keyboard-enter-activates-check.txt` 出现「原生数据链路自检」）。
  - 抽屉为模态：页面内容 `.enabled(false)`；Tab 不落到遮罩后的会话卡片。**注意**：模态是内容区隔离，不是整页焦点陷阱；顶栏菜单/刷新/设置仍可聚焦（实测次序如此）。
  - 焦点样式为平台默认蓝色焦点环，不自定义 `focusable/border` 覆盖（避免 ArkUI 跳过节点）；侧栏项 48vp 高、整行可点。
- **未验证**：未运行 TalkBack/读屏朗读实测（仅源码 `accessibilityText` + 键盘焦点）；P0 旧自检页的每个控件未逐一做键盘遍历。

### 2.4 初值达成度（据实披露；首轮 OPEN-45 修复）

- 已落实 48vp：顶栏菜单/刷新/设置（48）、抽屉关闭（48）、7 个 NavRow（48 高整行）、外观胶囊（本轮 44→**48**）、图标按钮等。
- 未达/保留：**「减少动效」的 Toggle 为平台默认视觉 36×20vp（dump 108×60px），且设置 Row 无 onClick（仅 Toggle 自身可点，未做整行 48vp 命中区；原生 hit slop 未测）**；P0 既有历史页正文仍为 14fp、「加载更早消息」按钮 44vp（P0 HistoryScreen 原样放入新壳，未在 P1-01 重排）。接受理由：本轮不改 P0 旧组件以免扩大回归面；P1-05 可用设计 token 统一重排/补整行点击；已在 `theme.ts` 注释、README 与 capabilities 如实披露，不把 Toggle 行称作 48vp 行。
- `animateTo` 在 API 26 有 deprecated 警告（仍工作）；`getContext` 警告为既有模式；无新增功能性警告。

## 3. 测试与验证（最终修复后）

| 项 | 命令 / 操作 | 结果 |
|---|---|---|
| 全量单测 | `node --test tests/unit/*.test.ts` | **71 pass / 0 fail**；`unit-tests.txt` |
| 设计单测 | `node --test tests/unit/design.test.ts` | **5 pass / 0 fail**；新增 720/1024/1280 断言（共 360/440/599/600/720/839/840/1024/1199/1200/1280/1600 + 非法值）；`design-tests.txt` |
| 构建 | `Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned` | BUILD SUCCESSFUL；HAP 2,725,156 B / 17:20:18.222；`build.txt`、`hap-facts.txt` |
| 安装与冷启动 | `hdc install -r` → force-stop → start（两模拟器） | 安装成功；原生工作台自动恢复；配对/凭据保留 |
| 主题 | 设置循环 + 重拍 | 浅/深切换生效；外观胶囊 48vp；screenshots 01–04 |
| 持久化 | 深色 + 减少动效开 → force-stop → start → 列表/链路自检/设置 | 深色仍生效；**不同字节**的 05 设置截图 + 05b 列表 + dump 证明冷启动后减少动效仍开 |
| 键盘 | Tab / Enter（最终 HAP，Scroll 恢复后） | 见 §2.3；抽屉→链路自检触发成功 |

## 4. 限制与未证（必须保留）

1. 仅模拟器（手机 Pura X View + 临时宽折叠），未真机；单 Host/单模型/单用户夹具；HAP 未签名。
2. 读屏（TalkBack）朗读未实测；仅 `accessibilityText` 源码与键盘焦点实测。P0 旧自检页未逐项重审对比度/焦点。
3. 系统级外观切换（系统深色）未交叉测试；`跟随系统` 只在默认浅色系统下看到回落浅色。
4. 减少动效只作用于新壳抽屉 `animateTo` 时长；未做动画时长/帧率仪器测量；P0 既有页面无动效。
5. `SettingsSheet` 与既有自检页仍使用旧样式/部分旧颜色引用；P1-01 主要覆盖设计 token、设置与原生壳；并非全应用视觉重写。历史正文 14fp / 加载更早 44vp 属 P0 遗留（见 §2.4）。
6. 设置页中「工作台模式」原说明仍写「数据链路自检」等 P0 文案（未在 P1-01 改写，以免动 P0 验收证据）；后续 P1-03/04 统一。
7. P1-02 修复后的侧栏在 940×665vp 为**整栏滚动**：品牌区固定；「设置与关于」初始完整可见，**「离开工作台」及脚注在初始视口之下**（需滚动/Tab 可达）；详见 `../P1-02/README.md`。≥1200vp 三栏、600–839vp overlay 仍未设备实测。

## 5. 证据索引（均来自最终修复 HAP，另有说明除外）

- `hap-facts.txt` — HAP sha256 `596a7ace…` / 2,725,156 B / 17:20:18.222 / 构建方式
- `build.txt`、`unit-tests.txt`、`design-tests.txt`
- `screenshots/01-shell-list-light.jpeg` — 新壳会话列表（浅色）
- `screenshots/02-settings-light-motion-on.jpeg` — 设置：浅色 + 减少动效开（外观 48vp）
- `screenshots/03-settings-dark-motion-on.jpeg` — 设置：深色 + 减少动效开
- `screenshots/04-shell-list-dark.jpeg` — 新壳会话列表（深色）
- `screenshots/05-cold-restart-dark-motion-on.jpeg` — **冷启动后**、链路自检背景上的设置：深色 + 减少动效开（与 03 不同字节；sha 见 manifest）
- `screenshots/05b-cold-restart-list-dark.jpeg` — 冷启动后会话列表（深色）
- `screenshots/06-keyboard-focus-topbar.jpeg` — Tab 焦点环在顶栏菜单
- `screenshots/07-keyboard-focus-drawer-check-item.jpeg` — 抽屉内 Tab 焦点环在「链路自检」
- `screenshots/08-keyboard-enter-opens-drawer.jpeg` — Enter 打开抽屉
- `ui/settings-light.txt`、`ui/settings-dark.txt`、`ui/settings-after-cold-restart.txt` — 设置页布局 dump（含主题标签、外观按钮 196×144px、减少动效节点）
- `ui/keyboard-enter-activates-check.txt` — 键盘激活链路自检后的 dump
- `manifest.txt` — 本目录文件 SHA256 清单

脱敏：未含 owner URL、Cookie、配对码、用户主目录完整路径；40+ hex 仅为 HAP/文件 sha256 与会话 UUID；截图中的 `2.0.1.2:3092` 为局域网 Host 地址（非凭据）。

## 6. 回退与下一编号

- 回退：`git revert` 首轮 feat `26f1ac3` + 本轮 fix；设置偏好可回默认 `system` / `false`。上一稳定 P0-07 基线为 `4fde509`（未改历史）。
- 下一编号：**P1-02 自适应壳**（见 `../P1-02/README.md`；二轮为部分通过（有保留），lead 已决定披露例外），之后 P1-03 项目树。
