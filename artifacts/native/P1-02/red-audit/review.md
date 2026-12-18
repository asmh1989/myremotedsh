# P1-02 自适应壳 — 红队独立复核（首轮）

- **复核**：red-verifier（只读；仅写 `red-audit/` 与 `docs/native-acceptance.md`）；**2026-12-18 16:59–17:16 +08**。
- **对象**：feat `26f1ac30266e5b6404de2470f10176124f65ce51`（与 P1-01 同提交；父 `4fde509`；10 files +1,393/−89）；docs/证据 `06b4b48bbba1bc790156bc2b30f11e6d83f5ab4d`（41 files +2,645）；HEAD=`06b4b48`。
- **最终 HAP**：`app/entry/build/default/outputs/default/entry-default-unsigned.hap` = sha256 `710e4edaca630201a023c2cbaf0431f26e78e105ff0879b929bc1174d7d219e8` / 2,726,234 B / mtime 2026-12-18 16:52:33.846 +08；与 `hap-facts.txt`、README 一致。
- **首轮结论：部分通过（有保留）**——`<600` 单栏抽屉（440×744、460×672）与 `840–1199` 固定左栏（940×665）已实测且有 dump/截图；列表/历史只读、Back 四个单路径、窗口折叠↔展开同 fetch（16:52·22ms）与不重建 SDK 有据；但**规范要求的 `600–839` overlay、`≥1200` 三栏与右栏从未设备实测/从未显示**，**底部输入区仅只读占位、键盘避让未实现（P2-04）**，且**实测 940×665vp 的固定侧栏底部与 P0「恢复与注入自检」发生实际重叠（MUST-01，见 §4）**——不存在“全部通过”的条件。**MUST-FIX（阻断本编号终稿）**：P1-02-MUST-01 侧栏重叠 + README「665vp 全部可见」不实；另 P1-02-SPEC-01（返回顺序与规范字面不符/组合路径未测）需 lead 决定。workspace 保持 `[ ]`。
- **独立复算：77 ok / 0 FAIL**（`consistency-checks.cjs/.txt`）；单测 **71/71**、design **5/5**；独立增量构建 **exit 0 / 2.7 s / 33 tasks（15 executed/18 up-to-date）/ HAP 未变**；泄漏独立扫描 **0 已知值命中 / 0 高风险 / 0 P1 全路径 / 0 截图密钥字节命中**。
- **不 commit**（red 只回填）。

## 1. 复核范围与方法

- 读：`artifacts/native/P1-02/README.md`、`ui/*.txt`（9 个）、`screenshots/`（7 张）、`manifest.txt`、`hap-facts.txt`、`build.txt`、`unit-tests.txt`；`docs/native-workspace.md` §5 与 P1 注记、`docs/native-capabilities.md` §8；`shell-layout.ts`、`NativeBackController.ets`、`NativeWorkspacePage.ets`（shell/lifecycle/back/build/sidebar/main/rail/composer）、`Index.ets`（onBackPress/传参）、`NativeWorkspacePage` 的 feat diff、`design.test.ts`。
- 只读设备事实：`hdc -t 127.0.0.1:5555 shell "hidumper -s DisplayManagerService -a -a"` → Virtual 440×744、Density 3、物理 1320×2232（`device-facts.txt`）；`dsh_p1_widefold` 已停止，**未启动/重启、未操作模拟器 UI/Host/配对**。宽折叠 2.75× density 来自 README/环境记录，未能再查询（已如实注记）。
- 运行：`node --test tests/unit/*.test.ts`（71/71）、`design.test.ts`（5/5）、`Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned`（exit0，HAP 未变）；输出在 P1-01 `red-audit/`（同一 HAP，P1-02 author unit-tests 与 P1-01 字节相同）。
- 自写独立脚本：`consistency-checks.cjs`（77 断言；解析 dump 坐标、重算断点/像素→vp、比对 README 声明）；联合 `../P1-01/red-audit/leak-audit-p1.cjs`。
- 目视：P1-02 全部 7 张（01 浅色、02 抽屉、03 历史+占位、04 深色、05 940 固定栏、06 460 单栏、07=05）；同时目视 P1-01 的 01/03/04/06/07/08 及 02。
- 未做的操作：未点击任何界面、未触发"继续使用"、未启动宽折叠、未读取/打印 owner URL/配对码/Cookie；未修改 app/证据/README/workspace/capabilities。

## 2. 提交 / 构建 / 单测 / 清单

- HEAD `06b4b48`；feat `26f1ac3` 父 `4fde509`（P0-07 最终）；统计 10 files +1,393/−89 与 README 一致；改动文件恰为 10 个 P1 文件，**无 P0 应用文件修改**；docs 41 files +2,645。
- HAP 独立读取 = sha `710e4eda…` / 2,726,234 B / 16:52:33.846；独立构建 exit0，`BUILD SUCCESSFUL in 1 s 304 ms`，33 tasks 15 executed/18 up-to-date，HAP 前后不变；与作者 `build.txt`（7.323 s 完整构建，17/16）不矛盾（独立为增量）。
- 单测：71/71（含 design 5/5）；作者 P1-02 `unit-tests.txt` 与 P1-01 同字节，P1-02 无独立 design-tests 文件（README 指向 `../P1-01/design-tests.txt`，一致）。
- P1-02 `manifest.txt` **20 条**（build、hap-facts、README、7 截图、9 dump、unit-tests）+ manifest 自身 = 21（red-audit 除外）；逐条 SHA256/size 重算全部匹配，无未列文件。
- 跨目录字节相同：`build.txt`/`hap-facts.txt`/`unit-tests.txt`、`keyboard-enter-check.txt == keyboard-enter-activates-check.txt`；截图 `01`/`04` 与 P1-01 同字节，`05 == 07`（后者见 §5）；共 8 个重复组（4 共享 + 4 截图）。

## 3. 断点与独立复算（77 ok / 0 FAIL）

- `SHELL_BREAKPOINTS = {overlay:600, sidebar:840, threePane:1200}`；逐宽度调用 `resolveShellLayout`（TS 源码直接执行）：
  - `<600`：single/drawer，gutter16，contentWidth=w，无右栏、非 fixed、可开抽屉；360→抽屉 295、440→320、460→320、599→320；
  - 600/720/839：overlay/overlay，gutter20，contentWidth=w，sidebarWidth=280，无右栏、非 fixed、可开抽屉；
  - 840/940/980/1000/1199：sidebar/fixed，sidebar 280，gutter20，contentWidth=w−280，无右栏、不可开抽屉；940→660、1199→919；
  - 1200/1400/1600/2560：three-pane/fixed，sidebar 280，rightRail 340，contentWidth=w−620（≥360），gutter20、不可开抽屉；1200→580、1600→980；
  - 0/-1/NaN：single/drawer、contentWidth 0、无右栏、不可开抽屉；599/600、839/840、1199/1200 边界切换正确。
- **代码/测试口径的低观察**：`design.test.ts` 实际调用的宽度 = 360/440/599/600/839/840/1199/1200/1600 + bad 循环（0/-1/NaN），**没有 720**，与 README §2.2「如 600/720/839」不符（720 逻辑上走同一 overlay 分支，但“已断言”不实）。`resolveShellLayout` 在 `w>=1200` 块内的 `showRightRail=false`/回退 overlay 分支对 1200..4000 全部不可达（280+340+360=980<1200）；“右栏收起”实际由 840–1199 的 `sidebar` 分支承担（1199 有断言），README「窄化回退」措辞需按此澄清；不是功能错误，属低代码/文档项。
- **像素→vp / 截图尺寸**：手机 01–04 = 1320×2232 px ÷3 = 440×744 vp（`hidumper` 独立确认 Virtual 440×744、Density 3）；宽折叠 05/07 = 2584×1828 ÷2.75 ≈ 939.64×664.73（README 940×665）；折叠 06 = 1264×1848 ÷2.75 ≈ 459.64×672（README 460×672）。宽折叠 density 2.75 未能在本轮重新查询（实例停止）；dump 坐标与 2.75× 一致。
- **940 固定栏几何**：sidebar 按钮 left=33 width=704（右界 737px）；主 Scroll left=773px width=1811px；770px÷2.75=280vp；773÷2.75≈281.09；1811÷2.75≈658.55；与 README「侧栏 280、正文约 658vp、item 左 773px≈281vp」一致；折叠 460：header 文本 left=44px=16vp gutter、topbar 菜单按钮 left=11px width=132px=48vp。
- **同 fetch**：open（16:56:08）/ folded（16:56:14）/ unfolded（16:56:19）三份 dump 均含 `共 22 个会话` 与完全相同的 `刷新于 12-18 16:52 · 22 ms`；open 与 unfolded 除 `Generated` 行外**逐行完全一致**（同一布局与内容）；第一屏 4 个会话标题均相同 → 折叠↔展开仅布局切换，无重连/重拉有据。源码 `onAreaChange → onShellAreaChange` 只改 `shellWidth`/清 stale drawer，不含 `loadSessions/runProbe/new NativeSessionSdk`；`NativeSessionSdk` 全文件仅 `aboutToAppear` 一处创建；`onAreaChange` 挂在根 Stack。
- **Back 单路径**：`back-from-drawer-list`（16:57:07）为 22 会话列表、无「离开 DSH？」/无侧栏，刷新仍 16:55·28ms；`check-back-to-list`（16:56:00）与它**除 Generated 外逐行相同**（→关闭抽屉/自检返回不重拉）；`back-from-history-list`（16:57:12）为列表、无离开弹窗，刷新 16:57·25ms（`backToList()` 会 `loadSessions()`，属预期重拉，`check`/抽屉关闭不重拉）；`back-from-list-leave-dialog`（16:57:14）有 `离开 DSH？` + `继续使用` + 22 会话背景。`keyboard-enter-check`（16:55:45）为 `链路自检`（含 `原生数据链路自检`/`原生链路已连通`，无列表），早于 `check-back-to-list`，与 Enter→check→Back→list 序列自洽。
- **源码分页/只读/不写**：`NativeWorkspacePage` 无 `TextInput/TextArea/Input`；`ComposerBar` 是锁图标+`只读预览：原生发送与停止将在 P2 接入`的只读占位（`constraintSize minHeight TOUCH.primary`，gutter/背景/safeBottom 处理）；feat diff 新增行无 `session/prompt|session/cancel|session/create`；旧 P0 自检入口（`openStreamProbe/openSessionRun/openRecoveryProbe`、`showStream/showRun/showRecovery`）仍在；7 个 NavRow、顶栏 3 图标（固定时 brand 替代菜单）、顶栏无新建/工具按钮（源码 + dump 3/2 个 Button 证据）。

## 4. MUST-FIX：940×665vp 固定侧栏重叠（P1-02-MUST-01，阻断）

- **事实（来自作者自己的 dump，非 red 推断）**：`ui/widefold-open-940vp.txt` 与 `ui/widefold-unfolded-940vp.txt` 中：
  - P0「恢复与注入自检」按钮 `Button id:55`：[top **1416**, left 33, width 704, height **132**] → 1416..1548；
  - 「设置与关于」按钮 `Button id:61`：[top **1398**, left 33, width 704, height **132**] → 1398..1530；
  - 同一 x 区间、**高度重叠 114 px（≈41.5vp，占 132px 按钮的 86%）**；按钮 id:61 在 dump 绘制序中位于 id:55 之后（视觉上覆盖其后）；
  - 文本：`恢复与注入自检` id:58 [top 1459, h 48] 与 `设置与关于` id:64 [top 1441, h 48] 同一 x 区间，**重叠 30 px（≈10.9vp）**，画面即“恢复与注入自检/设置与关于”叠印乱码；
  - `widefold-unfolded`（再展开）同一几何复现（114px/30px）→ 非偶发帧。
- **截图**：`screenshots/05-widefold-940vp-fixed-sidebar.jpeg` 与 `07-...unfolded...`（字节相同）目视在侧栏底部显示 `恢复与注入自检` 被 `设置与关于` 叠印；这是 P1 自己选定的 `840–1199` 实测窗口（940×665vp），不是“更矮窗口/大字体未测”的边缘假设。手机 440×744 抽屉截图 02/07 目视正常（无该重叠；无抽屉打开态 dump，未作像素几何断言）。
- **与 README 直接矛盾**：README §4 #4 写“侧栏为**非滚动 Column**（P1 高度下 **744/665vp 全部可见**）”；665vp 实际不可见/重叠。README §2.2 也把 940×665 列为已实测正常；`docs/native-workspace.md`/`docs/native-capabilities.md` 的 P1 注记只写“侧栏无滚动、矮窗口/大字体未测”，未披露这个已发生的缺陷。
- **根因（源码定位）**：`ShellSidebar`（`NativeWorkspacePage.ets` 1457–1588）中段 Column 用 `.layoutWeight(1)` 包住状态卡 + 工作台 + P0 入口，但**不是可滚动容器**；底部 Column（设置/离开/只读脚注，1565–1582）固定在侧栏尾部；665vp 高时中段内容高度超过剩余空间（P0 恢复行到 1548px），被底部组从 1398px 起覆盖。手机 744vp 抽屉时恰好能放下，940 展开高度仅 665vp，故暴露。
- **修法（建议，任选并复证）**：把中段改为 `Scroll`/`List` + `.layoutWeight(1)`（或 `Scroll` 包住中段并在溢出时裁切/滚动），底部组保持固定并至少 48vp 触区；调整 940×665 的间距/分组；修复后**重新截 940×665 展开/折叠/再展开与 dump**（`widefold-open/unfolded` 必须显示无相交的按钮/文本盒），更新 README §4 #4、§2.2、manifest、必要时的截图；若选择不在本编号修复，则必须把 README/注记改为如实披露“940×665 侧栏 P0 恢复入口被设置按钮重叠”，P1-02 不能写通过。
- **未验证项**：未在模拟器点击重叠区，故不断言点击命中落到哪个按钮；仅从 dump 矩形与截图确认视觉/布局重叠与命中区几何重叠；修复后需点击/键盘各验证一次“恢复与注入自检”可达。**此 MUST 未关闭前不得给 P1-02 终稿通过。**

## 5. 其他 README 不实 / 证据与规范问题（须修/须 lead 决定）

1. **P1-02-SPEC-01（中；需 lead 决定/对齐）**：`handleNativeBack()` 顺序 = `showRecovery → showRun → showStream → drawerOpen(close) → screen==='history'(backToList) → screen==='check'(showScreen list) → false(Index 离开确认)`；`docs/native-workspace.md` §5 字面写「返回顺序：系统输入法/弹层 → **详情** → **覆盖栏** → 离开确认」。代码把覆盖栏置于详情之前；README §2.1 只分别实测“列表上抽屉打开→关闭”“历史→列表”“自检→列表”“列表→离开”，**未测“历史页上打开抽屉再 Back”组合**，也未披露与字面的这一偏差。顶层模态优先是常见设计、可辩护，但要么改代码/规范一致，要么 lead 明确接受并永久披露；不能声称返回顺序已完全按规范验证。
2. **P1-02-DOC-01（低）**：README §2.2/§3 以 `600/720/839` 为例称断点断言覆盖 720；`design.test.ts` 无 720（见 §3）。改为实际集合或补 720 断言。
3. **P1-02-CODE-01（信息/低）**：`resolveShellLayout` 的 `w>=1200` 内部收右栏/回退 overlay 为不可达分支（1200..4000 实测 0 次）；实际收右栏由 840–1199 `sidebar` 分支承担（1199 已断言）。README「窄化回退」需澄清，非功能错误。
4. **P1-02-EVID-01（低）**：`screenshots/05` 与 `07` **字节完全相同**（sha256 `9307c320…`）；07 不是再展开后的独立截图；`ui/widefold-unfolded-940vp.txt`（Generated 16:56:19，晚 11 s，除 Generated 外与 open 逐行相同）才是再展开状态的独立证据。README §5 应注明 07 复用 05（或重拍）；manifest 同 hash 已如实（两行同 sha），但索引把它当第 7 张独立图。
5. **P1-02-EVID-02（低）**：README §2.1 写“（随后点「继续使用」留在工作台）”，但 `ui/` 只有 `back-from-list-leave-dialog.txt`（弹窗出现），**无点击后的 dump/截图**；该点击结果未独立取证。补一张/一份 dump 或删去该断言。
6. **P1-02-GAP-01（中；已披露）**：`600–839` overlay、`≥1200` 三栏只在 `design.test.ts` 断言；`ShellRightRail` 从未在任何实际窗口显示（940 dump 无右栏内容，确认未渲染）；README §4 #1 已披露，但规范要求的布局档仍未设备验收 → 本编号只能“部分通过（有保留）”；lead 需补测（tablet/2-in-1/可调窗口）或以例外永久披露。
7. **P1-02-GAP-02（中；已披露）**：底部只读占位、无输入框/键盘避让（README 归 P2-04）；`docs/native-workspace.md` §5 的“底部输入区避让键盘”未实现。README 已披露，不作为隐瞒；但 P1-02 字面要求未达，lead 需决定接受范围或安排 P2-04/更小编号。
8. **P1-02-GAP-03（低；已披露）**：TalkBack/读屏、系统/应用大字体、真实旋转/横屏（`-rotation` 未改变窗口）、三个 P0 overlay 的系统 Back（仅代码）、P0 旧自检页逐项回归均未测；P0 旧页仍旧样式。README §4 #5–#7 披露。
9. **信息观察（非 bug）**：从历史返回会重拉 list（16:55·28ms→16:57·25ms，`backToList()` 调用 `loadSessions()`）；check→list、抽屉关闭不重拉；窗口折叠/展开保持 16:52·22ms。不要把“历史返回时间变了”误读成“切换窗口重建连接”。抽屉打开时只有 `ShellMain` 被 `.enabled(false)`，顶栏菜单/刷新/设置仍可聚焦（README 已写 Tab 次序刷新→设置→关闭→侧栏项）；“模态”是内容区隔离而非整页焦点陷阱。

## 6. 保留与未测（不改变 MUST-01 与部分通过结论）

- `≥1200` 三栏、`ShellRightRail` 视觉/内容、`600–839` overlay、真实浅/深/大字体/横屏下的壳；TalkBack 朗读；系统级深色；减少动效的帧/时长仪器测量；P0 旧页对比度/焦点；P0 overlay 系统 Back；P0 旧样式/旧文案保留。
- 环境：手机模拟器 + 已停止宽折叠（无 tablet/2-in-1/真实横屏/真机）；单 Host/单模型/单用户夹具；未签名 debug HAP；两个模拟器凭据独立；`dsh_remote_api26` 当前显示最终 HAP 深色列表（未操作）。
- 本轮未重启宽折叠重新取数；宽折叠 density 2.75 依赖 README/环境记录（截图像素、dump 坐标与其自洽）；独立手机显示事实由 `hidumper` 只读确认。

## 7. 泄漏 / 证据卫生

- 同一联合扫描 `../P1-01/red-audit/leak-audit-p1.cjs`（17:16 复扫）：全仓 **1,057 文本 / 338 已知值 / 0 命中**；P1 文本 **39**（含 red-audit）；P1 高风险 **0**；P1 用户主目录全路径规则 **0**；P1 截图已知密钥字节命中 **0**；P1 40+ hex 仅 HAP/文件 SHA-256 与会话 UUID。
- 目视全部 P1-02 截图：无 owner URL/配对码/Cookie；显示 `2.0.1.2:3092`（LAN Host，非凭据）、`%TEMP%\dsh-p0-test\...` 夹具 cwd、session UUID（已披露，同 P0 先例）；无真实项目/账号/凭据。
- 截图复用：05==07、01/04 与 P1-01 同字节；共享 `keyboard-enter-*`、`build`、`hap-facts`、`unit-tests`；见 `independent-facts.json.duplicateGroups` 与 leak-audit 的 DUP；README/manifest 需如实标注/重拍（见 §5 #4）。
- `p07-cookie.txt` 仅作已知值源加载，未打印；red-audit 新文件不含用户主目录全路径/秘密。

## 8. P1-01 / P1-02 关系与综合判断

- P1-02 使用 P1-01 的 token/主题/减少动效，并承担了 P1-01 的读屏标签/键盘焦点设备证据（同一提交 26f1ac3、同一 HAP）；两者一起交付是 README 已声明的。
- **P1-01 通过（有保留）不代替 P1-02**：P1-01 的浅/深设置、对比度/token、偏好持久化可独立；P1-02 的 `600–839`/`≥1200`/右栏/键盘避让与 940×665 侧栏重叠是 P1-02 自身缺口/MUST，不因 P1-01 主题成立而通过。
- P1-02 的 940×665 重叠也说明 P1-01 的“通过（有保留）”不能延伸为“新壳整体视觉已验收”；P1-01 的 05/03 与 8→7 等需单独修正。

## 9. 结论与 lead 待办

- **首轮结论：P1-02 部分通过（有保留）**——核心单栏/固定栏/列表/只读历史/Back 单路径/同 fetch 有据；但 MUST-01 侧栏重叠（实测 940×665）为阻断性 UI 缺陷 + README 不实；`600–839`/`≥1200`/右栏未设备验收、输入区占位/键盘避让未实现、返回顺序口径需决定、若干证据文案需修。**workspace 保持 `[ ]`；P0 未完成、不默认 native。**
- lead 待办：① **修 MUST-01**（中段可滚动/间距自适应 + 重拍 940 开/折/再展开 + dump 无重叠 + README/注记更正；或明确接受并披露，但不得写通过）；② 决定 SPEC-01（改代码或改规范/接受并披露）与 GAP-01/02（补测 vs 例外；分别为 OPEN-41/42）；③ 修 DOC-01/EVID-01/EVID-02/CODE-01（低，OPEN-43）；④ 同步 capabilities/workspace/README 中“665vp 全部可见/侧栏无滚动/未披露重叠”等表述；⑤ 修完后请 red 复核并提交，**不 commit**。
- **OPEN 对应**：MUST-01 → OPEN-40；断点/右栏/其他未测 → OPEN-41；输入占位/键盘避让 → OPEN-42；返回顺序口径 → OPEN-43；P1-02 低证据/文档 → OPEN-44；P1-01 证据/文档/初值 → OPEN-45；P1-01 保留 → OPEN-46；收口/workspace → OPEN-47（见 acceptance §7）。

## 10. 产物索引

- **首轮 audit 快照恢复注记（17:22）**：lead 在 17:17 起进行修复时重编了 HAP；本 `consistency-checks.txt` / `independent-facts.json` 已在 detached `06b4b48` 快照中以 `P1_RED_RECORDED_HAP=1` 重新生成（首轮 live 运行原为 77/0）。该模式只让 3 项 HAP 检查读取 06b4b48 已提交的 `hap-facts.txt`（不重读已被修复构建覆盖的二进制）；其余检查读取 06b4b48 源码与首轮证据。**默认不带该环境变量仍读 live HAP**，供第二轮使用；`independent-facts.json` 的 `hap.source` 已标明 recorded。本注记不影响首轮结论。
- `consistency-checks.cjs` / `consistency-checks.txt`（77 断言，0 FAIL）/ `independent-facts.json`（含 `layoutTable`、`sidebarOverlap`、`duplicateGroups`、`docFindings`）
- 联合泄漏：`../P1-01/red-audit/leak-audit-p1.{cjs,txt,json}`；独立构建/单测/设备事实：`../P1-01/red-audit/{build-check,unit-tests,design-tests,device-facts}.txt`
- 证据：`../README.md`、`../screenshots/`（7 张，注意 05==07）、`../ui/`（9 dump）、`../manifest.txt`、`../hap-facts.txt`、`../build.txt`
- 台账：`docs/native-acceptance.md` §4G（P1-02）、§7 OPEN-40..47、§8
