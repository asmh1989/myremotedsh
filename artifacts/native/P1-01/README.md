# P1-01 主题和框架 — 交付记录（lead 自测；待红队复核）

- **编号**：P1-01（`docs/native-workspace.md` §5，主题和框架）
- **实现提交**：`26f1ac30266e5b6404de2470f10176124f65ce51`（`feat(native): P1-01 theme tokens and P1-02 adaptive shell`；P1-01 与 P1-02 同一 HAP 交付，见 `../P1-02/README.md`）
- **最终 HAP**：`sha256 710e4edaca630201a023c2cbaf0431f26e78e105ff0879b929bc1174d7d219e8`；2,726,234 B；`2026-12-18 16:52:33 +08:00`；HarmonyOS 7 (API 26) **未签名 debug** 构建（`enableSignTask=false`）。详见 `hap-facts.txt`、`build.txt`。
- **复核状态**：lead 自测完成；**红队复核结果见 `docs/native-acceptance.md`（由 red-verifier 回填）**。P1-01 在 `docs/native-workspace.md` 保持 `[ ]`（P0 前置未收口；P1 仅实验预览，原生不设为默认）。
- **回退**：`git revert 26f1ac3` 可单独回滚 P1-01/P1-02；P0 历史提交与 P0 验收口径未触碰。

## 1. 环境与连接

- Host：隔离实例 `http://2.0.1.2:3092`，runtime `%TEMP%\dsh-native-p04`（本机 Host IP 在 16:29 左右由 2.0.1.3 变为 2.0.1.2；旧 IP 不再可用，已用新 IP 重新配对）。owner URL / 配对码 / Cookie 不写入任何证据或日志。
- 手机模拟器：`dsh_remote_api26`（Pura X View，1320×2232 px，density 480 → **440×744 vp**，`<600` 单栏抽屉）。本次会话中保持可见并处于最终 HAP 的会话列表（深色）。
- 额外宽屏模拟器（P1-02 用）：`dsh_p1_widefold`（Pura X Max；展开 2584×1828 px，density 440 → **940×665 vp**；折叠 1264×1848 px → **460×672 vp**）。截取证据后已停止，实例保留供后续 P1-05。
- 设备已配对（origin `2.0.1.2:3092`），`workspaceMode=native`，`autoReconnect` 开；卸载/重装测试期间未泄露凭据。

## 2. 实现内容

| 文件 | 变更 |
|---|---|
| `app/entry/src/main/ets/core/design/theme.ts`（新） | `ThemeMode = system/light/dark` 与循环/标签；`TOUCH`（48vp 主触区、顶栏 56vp、24px 图标等）、`SPACE 4..48`、`RADIUS`、`SHELL`（左 280、右 340、正文最小 360、面板 20、输入框 24）、`TYPE_*` 字号/行高/字重、`MOTION` + `motionMs(base, reduceMotion)`；`LIGHT_PALETTE` / `DARK_PALETTE` 与 `contrastRatio`。 |
| `app/entry/src/main/ets/core/design/shell-layout.ts`（新，P1-02） | 断点 600/840/1200 与 `resolveShellLayout(widthVp)`；右栏收起/回退策略；单测覆盖。 |
| `app/entry/src/main/ets/services/AppPreferences.ets` | 持久化非敏感偏好 `themeMode`、`reduceMotion`；默认 `system` / `false`；读取时 sanitize（非法值回落 `system`）。 |
| `app/entry/src/main/ets/pages/Index.ets` | 读取主题与减少动效；`applyThemeMode` 调用 `ApplicationContext.setColorMode(COLOR_MODE_NOT_SET/LIGHT/DARK)`；保存偏好；向设置与原生页传值。 |
| `app/entry/src/main/ets/views/SettingsSheet.ets` | 「外观」改为可点按胶囊（跟随系统/浅色/深色 + 图标 + 文字，44vp 高）；新增「减少动效」Toggle（48vp 行、accessibilityText）；原「自动恢复会话」等保持不变。 |
| `app/entry/src/main/ets/workspace/NativeWorkspacePage.ets` | 新壳使用设计 token；设置切换即时应用；抽屉使用 `animateTo(duration = motionMs(180, reduceMotion))`，减少动效开启时 duration 为 0。 |
| `app/entry/src/main/ets/views/*`、`components/*`（既有 P0 自检页） | 未重写；保留原行为与文案。P1-01 新控件用 `accessibilityText`，既有按钮沿用原 `IconButton` 的标签。 |

### 2.1 配色与对比度

`theme.ts` 语义色与 `resources/base|dark/element/color.json` 对齐。`tests/unit/design.test.ts` 用 WCAG 相对亮度公式验证 light/dark 共 16 组主文本/品牌角色对比度 **均 ≥ 4.5:1**（如 light：primary 14.8、secondary 5.73、tertiary 4.93、brandText 4.99、onBrand/brand 4.88；dark：17.92 / 10.15 / 6.85 / 12.94 / 7.88）。状态不只靠颜色：状态区用圆点 + 文案（如「原生链路已连通」「只读」），自检项用勾选图标 + 文案；主按钮文字对比达到 AA。

### 2.2 主题与减少动效

- 外观循环：跟随系统 → 浅色 → 深色 → 跟随系统（`nextThemeMode`）；每次切换即时 `setColorMode` 并 `persist()`。
- 设置页实测：浅色（`screenshots/02-settings-light-motion-on.jpeg`）与深色（`screenshots/03-settings-dark-motion-on.jpeg`）；`screenshots/01-shell-list-light.jpeg`、`04-shell-list-dark.jpeg` 为对应主题下的新壳会话列表。
- **冷启动持久化**：切到深色并保持「减少动效」开 → `aa force-stop` → `aa start` → 设置页仍显示「深色」且「减少动效」开（`screenshots/05-cold-restart-dark-motion-on.jpeg`，`ui/settings-after-cold-restart.txt` 中 `Text 深色` + 存在减少动效 Toggle）。`themeMode`/`reduceMotion` 写入 Preferences；不含 Cookie/设备 ID/owner 信息。
- **减少动效**：`motionMs(180, true) === 0`（单测）；抽屉打开/关闭的 `animateTo` 时长取 `motionMs(MOTION.fastMs, reduceMotion)`。开=0（即时），关=180ms。未用仪器测帧/时长，仅代码路径 + 目测 + 持久化验证。
- 跟随系统：设置显示「跟随系统」时在本机默认系统外观下回到浅色（`ui/settings-light.txt` → 后续循环到深色再回系统）；**未切换系统级深色**做交叉验证。

### 2.3 读屏标签与键盘焦点

- 新壳 TopBar 的三个图标按钮（菜单/刷新/设置）、抽屉关闭、侧栏 8 个导航项、设置外观按钮、减少动效 Toggle 均有 `accessibilityText`（侧栏项还带「只读」等上下文）；设置页有分组标题与说明文字。
- **键盘实测**（模拟器 `uitest uiInput keyEvent 2049` = Tab；`2054` = Enter）：
  - 冷启动后 Tab 落到顶栏菜单按钮，蓝色系统焦点环可见（`screenshots/06-keyboard-focus-topbar.jpeg`）；
  - Enter 打开抽屉（`screenshots/08-keyboard-enter-opens-drawer.jpeg`）；
  - 在抽屉内 Tab 经 刷新 → 设置 → 关闭 → 侧栏项，焦点落在「会话」（`screenshots/07-keyboard-focus-drawer-nav.jpeg`，蓝色焦点环完整包围该行）；再 Tab 到「链路自检」按 Enter，抽屉关闭、进入链路自检（`ui/keyboard-enter-activates-check.txt` 出现「原生数据链路自检」）。
  - 抽屉为模态：页面内容容器在抽屉打开时 `.enabled(false)`；Tab 不再落到遮罩后的普通会话卡片（修正前曾落到卡片，已修复并回归）。
  - 焦点样式采用平台默认蓝色焦点环（不自定义 `focusable/border` 覆盖，避免 ArkUI 跳过该节点）；侧栏项为 48vp 高、整行可点。
- **未验证**：未运行 TalkBack/读屏朗读实测（仅核对 `accessibilityText` 源码与 UI 语义）；P0 旧自检页的每个控件未逐一做键盘遍历（只回归其入口/原有按钮可用）。
- 注意：`animateTo` 在 API 26 报 deprecated 警告（仍工作）；`getContext` 警告为既有模式；无新增功能性警告。

## 3. 测试与验证

| 项 | 命令 / 操作 | 结果 |
|---|---|---|
| 全量单测 | `node --test tests/unit/*.test.ts` | **71 pass / 0 fail**（66 既有 + 5 新）；`unit-tests.txt` |
| 设计单测 | `node --test tests/unit/design.test.ts` | **5 pass / 0 fail**；theme 解析/循环/标签、tokens 合同、减少动效、16 组对比度、断点边界（360/440/599/600/839/840/1199/1200/1600/0/-1/NaN 等）；`design-tests.txt` |
| 构建 | `Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned` | BUILD SUCCESSFUL；HAP 2,726,234 B / 16:52:33；`build.txt`、`hap-facts.txt` |
| 安装与冷启动 | `hdc install -r` → force-stop → start | 安装成功；原生工作台自动恢复；配对/凭据保留 |
| 主题 | 设置循环 + 截图 | 浅色/深色切换生效，系统栏/文字同步；见 screenshots 01–04 |
| 持久化 | 深色 + 减少动效开 → force-stop → start → 设置 | 深色仍生效，减少动效 Toggle 仍开；screenshots 05 |
| 键盘 | Tab / Enter | 见 §2.3；抽屉→链路自检触发成功 |

## 4. 限制与未证（必须保留）

1. 仅模拟器（手机 Pura X View + 临时宽折叠），未真机；单 Host/单模型/单用户夹具；HAP 未签名。
2. 读屏（TalkBack）朗读未实测；仅 `accessibilityText` 源码与键盘焦点实测。P0 旧自检页未逐项重审对比度/焦点。
3. 系统级外观切换（系统深色）未交叉测试；`跟随系统` 只在默认浅色系统下看到回落浅色。
4. 减少动效只作用于新壳抽屉 `animateTo` 时长；未做动画时长/帧率仪器测量；P0 既有页面无动效。
5. `SettingsSheet` 与既有自检页仍使用旧样式/部分旧颜色引用；P1-01 主要覆盖设计 token、设置与原生壳；并非全应用视觉重写。
6. 设置页中「工作台模式」原说明仍写「数据链路自检」等 P0 文案（未在 P1-01 改写，以免动 P0 验收证据）；后续 P1-03/04 统一。
7. 深化限制见 `../P1-02/README.md`（自适应壳，特别标注 ≥1200vp 三栏与 600–839 overlay 未设备实测）。

## 5. 证据索引

- `hap-facts.txt` — HAP sha256/大小/mtime/构建方式
- `build.txt`、`unit-tests.txt`、`design-tests.txt`
- `screenshots/01-shell-list-light.jpeg` — 新壳会话列表（浅色）
- `screenshots/02-settings-light-motion-on.jpeg` — 设置：浅色 + 减少动效开
- `screenshots/03-settings-dark-motion-on.jpeg` — 设置：深色 + 减少动效开
- `screenshots/04-shell-list-dark.jpeg` — 新壳会话列表（深色）
- `screenshots/05-cold-restart-dark-motion-on.jpeg` — 冷启动后设置：深色 + 减少动效开
- `screenshots/06-keyboard-focus-topbar.jpeg` — Tab 焦点环在顶栏菜单
- `screenshots/07-keyboard-focus-drawer-nav.jpeg` — Tab 焦点环在抽屉「会话」
- `screenshots/08-keyboard-enter-opens-drawer.jpeg` — Enter 打开抽屉
- `ui/settings-light.txt`、`ui/settings-dark.txt`、`ui/settings-after-cold-restart.txt` — 设置页布局 dump（含主题/减少动效标签与 Toggle 节点）
- `ui/keyboard-enter-activates-check.txt` — 键盘激活链路自检后的 dump
- `manifest.txt` — 本目录文件 SHA256 清单

均来自 `%TEMP%` 的脱敏截图/布局 dump 复制；未包含 owner URL、Cookie、配对码或用户主目录的完整路径（已做模式扫描；唯一 40+ hex 命中为 HAP/文件 sha256）。

## 6. 回退与下一编号

- 回退：`git revert 26f1ac3`；设置偏好可回默认 `system` / `false`。上一稳定 P0-07 基线为 `4fde509`（未改历史）。
- 下一编号：**P1-02 自适应壳**（同提交已实现，见 `../P1-02/README.md`；红队复核后按结论回填），之后 P1-03 项目树。
