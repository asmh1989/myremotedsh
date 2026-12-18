# P1-01 主题和框架 — 红队独立复核（首轮）

- **复核**：red-verifier（只读；仅写 `red-audit/` 与 `docs/native-acceptance.md`）；**2026-12-18 16:59–17:16 +08**。
- **对象**：feat `26f1ac30266e5b6404de2470f10176124f65ce51`（与 P1-02 同一提交，父 `4fde509`，10 files +1,393/−89）；docs/证据 `06b4b48bbba1bc790156bc2b30f11e6d83f5ab4d`（41 files +2,645）；HEAD=`06b4b48`。
- **最终 HAP**：`app/entry/build/default/outputs/default/entry-default-unsigned.hap` = sha256 `710e4edaca630201a023c2cbaf0431f26e78e105ff0879b929bc1174d7d219e8` / 2,726,234 B / mtime 2026-12-18 16:52:33.846 +08；与 `hap-facts.txt`、P1-01/P1-02 README 一致。
- **首轮结论：通过（有保留）**（只覆盖 P1-01 主题框架；不代替 P1-02 的自适应壳结论）。核心 token/深浅主题/减少动效/持久化/读屏标签/键盘焦点有源码、单测与设备证据；**保留**：TalkBack 未实测、系统级深色未交叉验证、减少动效只覆盖新壳抽屉且未仪器测、P0 旧页未逐项重审；**另须 lead 修正 4 项证据/文档 must-fix（OPEN-45）**：05 冷启动截图与 03 字节相同、侧栏“8 项”实为 7、触区/字号初值部分未达、P1-02 文件与测试口径混入 P1-01 表。上述不改变“核心主题框架可成立”的判断，但**修前不得把 05 称为独立冷启动截图、不得把 36×20vp Toggle 写成 48vp 行**。
- **独立复算：93 ok / 0 FAIL**（`consistency-checks.cjs/.txt`）；单测 **71/71 pass、0 fail**、design **5/5 pass、0 fail**；独立增量构建 **exit 0（2.7 s，33 tasks：15 executed/18 up-to-date），HAP 字节/SHA/mtime 未变**；泄漏独立扫描 **0 已知值命中 / 0 高风险 / 0 P1 全路径 / 0 截图密钥字节命中**。
- **workspace 建议**：P1-01 保持 `[ ]`（P0 前置未收口；P1 仅实验预览、不默认 native）；**不 commit**（red 只回填）。

## 1. 复核范围与方法

- 读：`artifacts/native/P1-01/README.md`、`ui/*.txt`、`manifest.txt`、`hap-facts.txt`、`build.txt`、`unit-tests.txt`、`design-tests.txt`；`docs/native-workspace.md` §5 注记、`docs/native-capabilities.md` §8；`theme.ts`、`AppPreferences.ets`、`Index.ets`（主题/偏好相关）、`SettingsSheet.ets`、`NativeWorkspacePage.ets`（新壳主题/动效/标签/焦点相关）、`design.test.ts`、`brand_mark.svg`。
- 只读设备事实：`hdc -t 127.0.0.1:5555 shell "hidumper -s DisplayManagerService -a -a"` → Virtual 440×744、Density 3、物理 1320×2232；**未操作模拟器 UI、Host、配对或凭据**；宽折叠实例已停止，未启动/重启。
- 运行：`node --test tests/unit/*.test.ts`、`node --test tests/unit/design.test.ts`、`.\scripts\env\Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned`；输出在 `red-audit/{unit-tests,design-tests,build-check,device-facts}.txt`。
- 自写独立脚本：`consistency-checks.cjs`（93 断言）、`leak-audit-p1.cjs`（P1-01+P1-02 联合）；`design.test.ts` 与作者脚本未作为判据，仅作为对照。
- 目视截图：P1-01 全部 8 张（01 浅色列表、02 浅色设置、03 深色设置、04 深色列表、05 冷启动声称、06–08 焦点/Enter，其中 01/04 与 P1-02 同字节、03/05 同字节）；P1-02 的 02 抽屉、03 历史、05 宽折叠、06 折叠、07 同 05 也一并目视。

## 2. 提交 / 构建 / 单测 / 清单

- HEAD、feat/docs SHA/父/时间/统计均与 README 一致；feat 恰为 10 个 P1 文件；P0 应用源码与 P0 历史提交未动（`color.json`、`brand_mark.svg` 在 P1 未改）。
- 独立单测：**71 tests / 71 pass / 0 fail**（wall 0.22 s，exit 0）；design：**5 pass / 0 fail**（wall 0.13 s，exit 0）；测试名集合与作者 `unit-tests.txt` 逐项一致。
- 独立增量构建：`BUILD SUCCESSFUL in 1 s 304 ms`，exit 0，wall 2.7 s，33 tasks = 15 executed + 18 up-to-date；HAP 构建前后同为 2,726,234 B / 16:52:33.846 / sha `710e4eda…`（作者 7.323 s 为较早完整构建，见作者 `build.txt`）。
- P1-01 `manifest.txt` **17 条** + manifest 自身 = 18 文件（含 8 截图、4 dump、README/build/design-tests/hap-facts/unit-tests）；逐条 SHA256/size 重算全部匹配，无未列证据（`red-audit/` 除外）。
- P1-01 与 P1-02 共享证据（字节相同）：`build.txt`、`hap-facts.txt`、`unit-tests.txt`、`keyboard-enter-activates-check.txt == keyboard-enter-check.txt`；截图 `01`、`04` 跨目录同字节；`03 == 05`（见 §4）。这些是复用/共享，不是伪造，但 README 不应把它们描述成独立捕获。

## 3. 独立复算要点（93 ok / 0 FAIL）

- **语义色 / 资源**：`theme.ts` 的 13 个语义角色 × light/dark = **26 值**与 `resources/base|dark/element/color.json` 逐字一致（大小写不敏感比较）；P1 提交未改这两个 color.json（既有基线资源，P1 新增镜像 token 与测试）。
- **对比度**：按 WCAG 相对亮度独立重算 8 对 × 2 = 16 对（primary/secondary/tertiary/brandText/onBrand·brand/error/warning/onBrandTint·brandTint）；全部 ≥4.5；README 列出的 10 个两位小数逐项一致（light 14.80/5.73/4.93/4.99/4.88；dark 17.92/10.15/6.85/12.94/7.88）。另测 **10 个** textPrimary/Secondary/Tertiary 对 card/inputBg 的追加对也全部 ≥4.5（最低 light textTertiary/bg 4.93）。实际 UI 的对比度还受透明度/背景渐变影响，本检查只覆盖纯色资源与 token；P0 旧页未重审。
- **token**：TOUCH.primary 48/min 44/topBar 56/iconButton 48；SPACE 4..48；RADIUS l=20；SHELL 280/340/360/20/24/56/16/20；TYPE_BODY 16、TYPE_CODE 14；MOTION.fastMs=180；`motionMs(180,true)=0`、`motionMs(180,false)=180`、负 base=0；`shouldAnimate` 反转；`nextThemeMode` 三态循环；非法输入 parse/next 回落 system；label 三态；`paletteFor('system')===LIGHT`。
- **偏好**：`StoredState` 键序列 = `recent,lastOrigin,lastAuthority,autoReconnect,workspaceMode,loginTag,themeMode,reduceMotion`（新增两键，无 cookie/token/secret/deviceId 字段）；默认 `themeMode:'system'`/`reduceMotion:false`；读取经 `parseThemeMode` + boolean 校验；`Index` 有 `onChangeThemeMode`（parse→state→`setColorMode`→persist）与 `onToggleReduceMotion`（state→persist）；`SettingsSheet` 使用 `nextThemeMode`，`Index` 传入 `onChangeThemeMode`/`onToggleReduceMotion` 及 `reduceMotion` 到 `NativeWorkspacePage`。
- **主题应用/深浅截图/dump**：`settings-light.txt` 16:54:42 显示 `浅色`；`settings-dark.txt` 16:55:01 显示 `深色`；`settings-after-cold-restart.txt` 16:55:23（晚 22 s）仍显示 `深色`，且列表刷新时间从 **16:53·23ms → 16:55·24ms**（冷启动后新的 list 请求）→ 冷启动后深色已生效有据。light/dark 设置截图与列表截图色泽目视一致；深色状态栏/文字同步。
- **键盘**：`keyboard-enter-activates-check.txt` 16:55:45 处于 `链路自检`（`原生数据链路自检` + `原生链路已连通`，无 22 会话列表），与 P1-02 `check-back-to-list.txt` 16:56:00 的返回序列自洽；截图 06（焦点环在顶栏菜单）、07（焦点环在抽屉「会话」）、08（Enter 后抽屉开、焦点留在菜单）目视可见；Tab/Enter 为 `uitest uiInput keyEvent 2049/2054` 设备实测（作者 README）。
- **品牌**：`brand_mark.svg` 为两条 A 弧路径 + 暖色径向渐变点（#FFE9C4/#FFC46B/#F2A33A）+ `aria-label="DSH Remote 双弧信标"`；被 `ShellSidebar`（1461）、`ShellTopBar`（固定模式，1595）和 `SettingsSheet` 品牌头复用；P1 未改该 SVG。抽屉/设置截图目视可见双弧+暖点。其它既有视图（Connect/Pairing/Workspace）也复用同一品牌标，属品牌区；未发现拿它做无关装饰或新状态图标。
- **读屏标签源码**：`SettingsSheet` 有 `关闭设置`/`外观：…，点按切换`/`减少动效`；新壳有 `打开或关闭导航`/`刷新`/`设置与关于`/`关闭导航`、7 个 NavRow 的 a11y 标签、会话卡片动态 label、scrim `关闭导航` + `focusable(false)`；`ShellMain` 外层 `.enabled(!drawerOpen)`。
- **状态不只靠颜色**：连接状态为圆点+`原生链路已连通`+`只读`，会话卡用文字徽标（冷会话/空对话/运行中），自检项以图标+文字；截图/dump 可见。
- **P1 提交不新增写 RPC**：feat 仅 10 文件；`NativeWorkspacePage` diff 新增行无 `session/prompt|session/cancel|session/create`；P0 既有自检页未改。71/71 既有 66 测仍通过。

## 4. README 超出证据 / 不准确 / 需修（MUST-FIX-证据与文档，OPEN-45）

1. **P1-01-EVID-01（低；必须改口径或重拍）**：`screenshots/05-cold-restart-dark-motion-on.jpeg` 与 `03-settings-dark-motion-on.jpeg` **字节完全相同**（sha256 `857433d80750…`），即 05 不是独立冷启动截图；`settings-after-cold-restart.txt` 的 `Toggle [id:264]` **不携带 checked/isOn** 字段。故：**冷启动后深色生效**有独立 dump（时间晚 22 s、刷新时间从 16:53·23→16:55·24）可证；**“减少动效开”在冷启动后仍开**没有独立证据（只靠 03/05 同一张图 + 源码/Preferences 逻辑 + 重启前截图）。修法：冷启动后重拍一张不同字节的设置截图，或改为“05 复用 03；toggle 状态仅冷启动前截图可见，持久化由代码/偏好+重启后深色推断”，不得称 05 独立证明 toggle 开；若重拍需同步更新 manifest/README。**未修前不得在结论中写“冷启动后减少动效开已独立实测”。**
2. **P1-01-DOC-01（低）**：README §2.3 写“侧栏 **8 个**导航项”，源码 `NavRow` 仅 **7 个**（会话、链路自检、实时流自检、会话运行自检、恢复与注入自检、设置与关于、离开工作台）；P1-02 宽折叠 dump 也是 7 个；改为 7（或把“抽屉关闭”另列但不叫导航项）。
3. **P1-01-LOW-01（低；初值达成度/文案）**：初值“触区 48vp、正文 16–17fp”仅部分落实——`外观` 胶囊 Button dump 196×132 px = **65×44 vp**（44<48）；`减少动效` Toggle 节点 108×60 px = **36×20 vp**，且其 Row 无 onClick（仅 Toggle 可点，实际命中区未扩大）；历史正文 `item.text` 14fp、`加载更早消息` 按钮 44vp（P0 HistoryScreen 原样放入新壳）；`theme.ts:50` 注释“Every tappable control is at least 48vp; absolute minimum is 44vp”自相矛盾；README 表写“减少动效 Toggle（48vp 行）”，dump 不支持行/命中区 48vp（行本身不可点）。修法：扩大外观/开关命中区（整行可点或加大控件）或如实写明实际尺寸与接受理由；同步 TOUCH 注释。P0 旧页沿用旧尺寸另见 §5。
4. **P1-01-LOW-02（信息/文档）**：P1-01 的 §2.1 文件表把 P1-02 的 `shell-layout.ts` 列入并写“右栏收起/回退策略；单测覆盖”；实际 `design.test.ts` 解析的宽度为 360/440/599/600/839/840/1199/1200/1600 + 0/-1/NaN（**无 720**）；`resolveShellLayout` 在 `w>=1200` 内的 `showRightRail=false`/回退 overlay 分支对 1200..4000 全部不可达（右栏实际是在 840–1199 的 `sidebar` 分支被收掉，1199 已断言）。建议把该项从 P1-01 验收归属中移出/改述，P1-02 README 的 720 例子与“窄化回退”措辞同步（见 P1-02 复核）。
5. **未发现**其它 README 数值/结论超出证据：16 组对比度/10 个示例、71/5、HAP、token、深浅截图、键盘 dump 均与独立复算一致；P0 旧页未重审、TalkBack 未测、系统深色未交叉等已由 README 披露。

## 5. 保留与未测（不改变核心判断；由 lead 接受或 P1-05 补）

- **TalkBack 朗读未实测**：仅源码 `accessibilityText` + 键盘焦点；不能声称读屏可用/朗读顺序已验证。
- **系统级深色未交叉验证**：`跟随系统` 只在默认浅色系统下回落浅色；未切系统深色验证 `COLOR_MODE_NOT_SET` 跟随行为。
- **减少动效**：仅新壳抽屉 `animateTo` 的 `motionMs`；未仪器测时长/帧率；P0 既有页面无动效；设置副标题“关闭界面过渡与动效”是功能意图，不表示全应用所有过渡都受控（README 已披露只作用于新壳抽屉）。
- **P0 旧自检页**：未逐项重审对比度/焦点；旧样式/旧颜色引用保留；设置页“工作台模式”旧 P0 文案未改；`SettingsSheet` 仍用旧 44vp 关闭按钮等。
- **系统大字体/横屏/TalkBack 下布局**未测；仅 Pura X View 手机模拟器 + 已停止宽折叠（P1-02 用）；单 Host/单模型/单用户夹具；未签名 debug HAP。
- **P1-01 覆盖范围**：主要新壳+设置+偏好；视觉颜色实际消费既有 `color.json`（P1 未改），token 测试/镜像一致由 red 复算补强；不是全应用视觉重写。

## 6. 泄漏 / 证据卫生

- `leak-audit-p1.cjs`（17:16 复扫）：全仓 **1,057 文本 / 338 已知值 / 0 命中**；P1 文本 **39**（含本 red-audit）；P1 高风险模式 **0**；P1 用户主目录全路径（1x/2x/4x 反斜杠、C-Users 编码、/Users、/home）**0**；P1 截图已知密钥字节字面量命中 **0**；P1 40+ hex 仅 HAP/文件 SHA-256（manifest/facts）与会话 UUID（已披露夹具）；无 owner URL/Cookie/配对码/真实凭据。
- 目视全部 8 张 P1-01 截图：无 owner URL/配对码/Cookie；仅局域网 Host `2.0.1.2:3092`（非凭据）与 `%TEMP%` 夹具路径/session UUID（已披露，同 P0 先例）。
- 重复截图组（字节相同，需在 README/索引如实标注）：P1-01 03==05；P1-01 01==P1-02 01；P1-01 04==P1-02 04；P1-02 05==07（另见 P1-02 review）；共享 `keyboard-enter-*`、`build`、`hap-facts`、`unit-tests` 4 组。P1-01 的 02/06/07/08 与 P1-02 的 02/03/06 为独立字节。
- red-audit 新文件不含用户主目录全路径/秘密；`p07-cookie.txt` 仅作为已知值源加载，未打印。

## 7. P1-01 是否独立成立

- **主题框架/偏好/设置/对比度可以独立成立**：`theme.ts` + `AppPreferences` + `SettingsSheet` + `Index` 主题应用 + `design.test.ts` 可在不依赖 P1-02 未测档位的情况下成立；其浅/深设置、冷启动深色、偏好持久化有独立证据。
- **读屏标签/键盘焦点的设备证据来自同提交的新壳**（P1-02 的 `NativeWorkspacePage` 440/940 路径与 `keyboard-enter-*` dump/Screens 06–08）：属于同一 HAP 的同交付，不能把“键盘焦点已实测”写成 P1-01 单独于 P1-02 的实现；但该证据覆盖 440vp 单栏/抽屉路径，**不依赖** P1-02 中未设备实测的 600–839/≥1200 档。因此 P1-01 可判“通过（有保留）”，**P1-02 的部分通过不反向否定 P1-01 核心**；反之 P1-01 的 05/03、8→7 等问题也不能由 P1-02 复核代替。
- 若 lead 不接受 §4 的 MUST-FIX 或 §5 的保留，则应把 P1-01 维持“部分通过（有保留）”直至修/补测；“通过（有保留）”不等于把未测项写成已实测。

## 8. 结论与 lead 待办

- **首轮结论：P1-01 通过（有保留）**（核心有据；4 项证据/文档必须修或改口径；TalkBack/系统深色/动效仪器测/P0 旧页保留；workspace `[ ]`）。
- 待 lead：① 修 `P1-01-EVID-01`（重拍/改口径+manifest）、`DOC-01`（8→7）、`LOW-01`（扩触区/如实披露+注释）、`LOW-02`（归属/措辞）；② 决定 §5 保留是接受（永久披露）还是 P1-05 补测；③ 同步 `docs/native-capabilities.md` §8、`docs/native-workspace.md` 注记（若其“48vp/读屏已实测”修辞过强）；④ 与 P1-02 的 MUST-01/OPEN-40..43 一并决定后，再让 red 复核并提交；**不 commit**。
- **OPEN 对应**：P1-01 证据/文档/初值 → OPEN-45；P1-01 保留/未测 → OPEN-46；P1-01/P1-02 收口/workspace → OPEN-47（见 acceptance §7）。

## 9. 产物索引

- **首轮 audit 快照恢复注记（17:22）**：lead 在 17:17 起进行修复时重编了 HAP；本 `consistency-checks.txt` / `independent-facts.json` 已在 detached `06b4b48` 快照中以 `P1_RED_RECORDED_HAP=1` 重新生成（首轮 live 运行原为 93/0）。该模式只让 HAP 检查读取 06b4b48 已提交的 `hap-facts.txt`（不重读已被修复构建覆盖的二进制）；其余检查读取 06b4b48 源码与首轮证据。**默认不带该环境变量仍读 live HAP**，供第二轮使用；`independent-facts.json` 的 `hap.source` 已标明 recorded。本注记不影响首轮结论。
- `consistency-checks.cjs` / `consistency-checks.txt`（93 断言，0 FAIL）/ `independent-facts.json`
- `leak-audit-p1.cjs`（联合 P1-01+P1-02）/ `leak-audit-p1.txt` / `leak-audit-p1.json`
- `unit-tests.txt`（71/71）、`design-tests.txt`（5/5）、`build-check.txt`（exit0 / HAP 未变 / 15+18）、`device-facts.txt`（只读手机显示）
- 证据：`../README.md`、`../screenshots/`（8）、`../ui/`（4）、`../manifest.txt`、`../hap-facts.txt`、`../build.txt`
- 台账：`docs/native-acceptance.md` §4F（P1-01）、§7 OPEN-40..47、§8
