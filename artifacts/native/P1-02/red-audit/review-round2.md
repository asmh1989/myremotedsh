# P1-02 自适应壳 — 红队独立复核（第二轮 · 修复复核）

- **复核**：red-verifier（只读；仅写 `red-audit/` 与 `docs/native-acceptance.md`）；**2026-12-18 17:25–17:35 +08**。
- **对象**：HEAD `900723a464b5aec2d6b5cc8ae0cc5c23c245019b`；链 feat `26f1ac3` → docs `06b4b48` → **fix `3ce864e5a7224c707c82449a11d9fc7bed06dd83`**（72 files +3,625/−745，父 `06b4b48`）→ docs `900723a`（1 file +82/−3）；工作树复核时 clean。
- **最终 HAP（修复后）**：sha256 `596a7ace516727fbb0a4451f0822c798022a67e64f2153607a421c083e4054b9` / **2,725,156 B** / mtime **2026-12-18 17:20:18.222 +08**；`hap-facts.txt`、README、`build.txt`、独立构建一致。
- **二轮结论：部分通过（有保留）**。**OPEN-40 / P1-02-MUST-01（940×665 侧栏重叠）已修复并经独立复核关闭**：侧栏中段+底部统一 Scroll（品牌固定），独立解析 dump 7 Button/15 Text：按钮-按钮、文本-文本、按钮-非子文本**均 0 相交**；恢复按钮 1416–1548、设置 1594–1726（**gap 46px**）；设置按钮完整在初始视口内（Scroll 421–1752）；940 展开/460 折叠/再展开同 fetch **17:20 · 77ms**；宽折叠点击恢复入口成功进 P0-07、Back 回列表；05/06/07 重拍、09 新增；440×744 抽屉（02/08 截图）全部可见。**OPEN-44/45 的低证据/文档项已修**（720/1024/1280 断言、死分支移除、after-continue、combo、05 不同字节、8→7、48vp 等）。**lead 已决定**（已写入 README/capabilities/workspace）：OPEN-41（≥1200 三栏/右栏、600–839 overlay 未设备实测）接受为永久披露例外、P1-05 补；OPEN-42（底部只读占位/键盘避让属 P2-04）接受为披露例外；OPEN-43 接受「覆盖栏（抽屉）优先于历史详情」为有意模态优先（与规范字面相反），P1-05 再评估。**但 OPEN-41/42 的缺口是 P1-02 本编号字面要求的实质部分**：600–839/≥1200/右栏从未设备显示、输入区不是可编辑框且无键盘避让 → 即使 lead 接受为例外，**P1-02 仍只能部分通过（有保留）**，不能写“通过/完整通过”；`workspace` 保持 `[ ]`。无新增阻断 must-fix；残余 low 文档/证据项见 §5（OPEN-48）。
- **独立复算：P1-02 二轮 42 ok / 0 FAIL**（`consistency-checks-round2.cjs/.txt`、`independent-facts-round2.json`）；P1-01/P1-02 二轮联合：unit **71/71**、design **5/5**、主仓构建 exit0（2.98 s，15 executed/18 up-to-date，HAP 未变）；P1-02 manifest **28/28** 条匹配、无未列非-red 文件；泄漏复扫 0/0/0/0（最终计数见 §6）。red 未 commit。

## 1. 复核范围与方法（二轮）

- 读：fix diff 的 `NativeWorkspacePage.ets`（`ShellSidebar` Scroll、`handleNativeBack`、`onShellAreaChange`）、`shell-layout.ts`、`design.test.ts`、`SettingsSheet.ets`、`theme.ts`；P1-02 README 全文与 P1-01 README；`docs/native-capabilities.md` §8、`docs/native-workspace.md` P1 注记；`sidebar-overlap-check.cjs` 及输出；全部 14 份 `ui/` dump、9 张截图、manifest 28 条、`build.txt`、`hap-facts.txt`、`unit-tests.txt`。
- 只读设备事实（未操作 UI/配对/凭据）：`hdc list targets` → `127.0.0.1:5555`、`127.0.0.1:5557` 均在线；`hidumper` 5557：density **2.75**、PhysicalFoldStatus **EXPAND**、Width 2584×Height 1828（rotation 270；PhysicalFoldStatus 历史含 17:20:30 rotation 0/1264×1848 → 17:20:35 rotation 270/2584×1828）；`bm dump`：宽折叠 firstInstall 17:19:06.688、updateTime 17:20:14.740；手机 updateTime 17:20:15.662；两实例 0.1.0/debug/unsigned。DisplayManager 的 `VirtualWidth 664 / VirtualHeight 939` 为旋转后的虚拟值，与物理 2584×1828/2.75≈939.6×664.7 不矛盾；原值存 `device-facts-round2.txt`。
- 运行（仅主仓，未用临时 worktree）：unit 71/71、design 5/5、主仓 build exit0（HAP 前后 `596a7ace…`/2,725,156 B/17:20:18.222858 一致）；独立脚本 `consistency-checks-round2.cjs`（42 断言）与 `../P1-01/red-audit/leak-audit-p1-round2.cjs`。
- 目视二轮变更图：P1-02 `05`/`07`（940 固定侧栏，已无叠字，设置与关于完整可见、离开与脚注在首屏下）、`09`（P0-07「恢复与故障注入自检」页）、`02`（手机 440 深色抽屉，7 项+设置+离开+脚注全可见）、`08`（手机抽屉焦点环在「实时流自检」）、`06`（460 折叠单栏，22 会话、17:20·77ms）；另 P1-01 `03`/`05`/`05b`/`06`/`07` 同轮查看。
- 未做：未点击任何 UI、未发起 P0-07 写入/测试动作、未改配对/凭据/Host、未旋转/重启模拟器；未重测 TalkBack/大字体/真实横屏；未 commit；未改源码/README/证据/docs 其它。

## 2. OPEN-40 / P1-02-MUST-01 修复复核（阻断项 → 关闭）

**修复事实（独立解析作者 dump，不使用其 checker 结论作唯一依据）**：

| 项目 | 二轮值（`widefold-open-940vp.txt` = 17:20:24；`widefold-unfolded-940vp.txt` = 17:20:41） |
|---|---|
| 侧栏容器 | `Scroll [id:28] [top 421, left 0, width 770, height 1331]` → 视口 421..1752；品牌区在 Scroll 外固定（dump top 295/353 的 DSH Remote/预览）；7 Button + 15 Text + Scroll |
| 7 个 Button | 会话 727–859；链路自检 876–1008；实时流自检 1119–1251；会话运行自检 1267–1399；**恢复与注入自检 1416–1548**（id56，left33,w704）；**设置与关于 1594–1726**（id61，left33,w704）；**离开工作台 1743–1875**（id65，left33,w704） |
| 重叠类检查 | **按钮-按钮 0 对；文本-文本 0 对；按钮-非子文本 0 对**（独立全量两两矩形测试，open + unfolded 均 0）；作者 `sidebar-overlap-check.cjs` 重跑 exit0、输出 0 overlaps、gap 46px |
| 关键 gap | `设置.top 1594 − 恢复.bottom 1548 = 46px`；旧几何（恢复 1416/设置 1398，重叠 114px；文本 1459/1441 重叠 30px）**消失**；恢复→设置间无叠印（截图 05/07 目视确认） |
| 初始视口 | 设置 1594..1726 完整在 421..1752 内；离开 1743..1875 仅顶部越过视口（下半在首屏下）；脚注 top 1891 在首屏下 → 与 README「初始可见到设置与关于；离开/脚注需滚动/Tab」一致；手机 440×744 抽屉（02/08）目视全部可见（7 项+设置+离开+脚注） |
| 展开↔折叠↔再展开 | open/unfolded 除 Generated 外**逐行相同**（同布局、同 fetch）；三份 dump 均 `共 22 个会话` + `刷新于 12-18 17:20 · 77 ms`；folded 460 dump `Scroll [id:23] top264 h1507 width1264`，布局显著不同但 fetch 同值；`onShellAreaChange` 仅改 shellWidth/清 drawer；`new NativeSessionSdk` 全文件 1 处（aboutToAppear） |
| 恢复入口可达 | `widefold-recovery-click.txt` 17:20:44 显示「恢复与故障注入自检（P0-07）」页（含 P0-07 页就绪时间 17:20:41.441、idle 未连接）；`screenshots/09` 目视为 P0-07 页面；`widefold-back-list.txt` 17:21:03 为 22 会话列表，refresh 仍 17:20·77ms → 点击与 Back 流程有据；未重复点击/未触发送（仅读侧已足够） |
| 05/07 同字节 | 05=`07` sha `9eb49f2883c3…`（244,496 B / 2584×1828）；README 已披露「同状态重截」，独立再展开证据为 `widefold-unfolded-940vp.txt`（晚 17s，且与 open 仅 Generated 不同）；无未披露独立捕获声索 |
| 源码 | `ShellSidebar`：品牌 Row（含 DSH Remote/预览）固定在 Scroll 前；`Scroll()` 包住状态卡/工作台/7 NavRow/设置/离开/脚注；`.scrollBar(BarState.Off).edgeEffect(Spring).align(TopStart)` + `.layoutWeight(1)`；`NavRow`=7；不再有中段 `.layoutWeight(1)` 与底部固定组重叠的旧结构 |

**结论**：MUST-01 的视觉/几何/可达性问题均已消除；截图 05/06/07 重拍、dumps 重取、09 新增、点击恢复与 Back 证据齐；**OPEN-40 关闭**。P1-02 剩余不通过项不是 MUST-01。

## 3. OPEN-44 / OPEN-45 与 lead 决定的复核

- **720/1024/1280 断言**：`design.test.ts` 现含 `resolveShellLayout(720)`、`1024`、`1280`（另 460/1600 等原测）；实际解析宽度 440/360/599/600/839/**720**/840/1199/**1024**/1200/**1280**/1600 + bad 循环（0/-1/NaN）；5 tests 全 pass。独立执行 `resolveShellLayout`：720→overlay/sidebarWidth 280/content 720；1024→sidebar/content744/no rail；1200→three-pane/content580/rail true；1280→660/rail true；1600→980；对 1200..4000 每 50vp 采样 `showRightRail=true` 且 content≥580（57/57）。**720 例子与“单测覆盖”口径已对齐**。
- **死分支**：`shell-layout.ts` 的 w≥1200 内部 `showRightRail=false`/overlay-fallback 已删除；注释改为「≥1200 双栏总能容纳（1200−280−340=580≥360）；无动态收右栏」；`mode` 直接 `three-pane`。无残留死代码。
- **after-continue**：`back-from-list-leave-dialog.txt` 17:21:59 含「离开 DSH？」+「继续使用」；`after-continue-list.txt` 17:22:02 为列表、无弹窗、refresh 仍 17:21·22ms；两份 dump 除 Generated + 弹窗 6 行外无差异 → 点击「继续使用」后留在列表的**最终态**有据（无点击前截图/点击事件 trace；作为 post-state 证据，见 §5）。
- **组合 Back**：`combo-history-drawer-back.txt` 17:22:16 含「‹ 返回会话列表」、历史标题/正文/事件数、无抽屉/无离开弹窗；`handleNativeBack` 源码顺序 = P0 overlays（showRecovery→showRun→showStream）→ drawerOpen → history → check → false；`docs/native-workspace.md` 字面仍为「详情→覆盖栏」；`docs/native-capabilities.md` §8、workspace P1 注记、P1-02 README 均写明 lead 接受「覆盖栏优先于历史详情」的有意模态优先、不改代码、P1-05 再评估。**该组合路径只有 Back 之后的最终态 dump**；没有同时捕获打开抽屉的历史页 before dump；最终态与预期一致 + 源码顺序支持，但“抽屉确实曾打开于历史页”依赖 lead 操作记录（低证据形式，见 §5）。lead 决定已按 §5 记录为永久披露；不将规范字面写成已按原顺序实现。
- **其他 Back 路径**：`phone-list` 17:23:30 与 `back-from-drawer-list` 17:23:55 仅 Generated 不同（都 17:23·24ms）→ 抽屉关闭不重拉；`back-from-history-list` 17:24:00 refresh 17:23·23ms（比 drawer 的 ·24ms 早 1ms）→ 历史 Back 重拉（`backToList()` 调 loadSessions）；`check-back-to-list` 17:21:57 列表；`keyboard-enter-check` 17:21:50 链路自检且与 P1-01 同字节；全部无离开弹窗（除 dialog dump）；`widefold-back-list` refresh 保持 17:20·77ms。**P1-02 Back 顺序与 lead 决定一致**；三个 P0 overlay 的系统 Back 仍只代码（未单独测；披露）。
- **冷启动/证据复用（P1-01 OPEN-45）**：同 P1-01 二轮 review §2/§3；P1-02 README 已同步（05/07 同字节披露、05b/05 不同字节、历史 14fp 等保留偏差披露、7 项、P1-02 归属）。
- **固定侧栏的副作用**：940 展开时侧栏整栏滚动（含设置/离开/脚注），「设置与关于」初始可见，离开/脚注需滚动/Tab；手机 744 抽屉仍全部可见；因此 README/注记不再称“全部可见/无滚动”。`Scroll` 的滚动行为本身只通过 dump 视口与截图/点击恢复证明（未录滚动动画/惯性；Tab 可达与焦点环 08 可见）。不要求侧栏整栏滚动之外的额外虚拟化/性能测量（P1-05）。

## 4. lead 决定与 GAP-01/02（为何仍是部分通过）

- **OPEN-41 决定（lead，接受为永久披露例外；P1-05 补）**：≥1200vp 三栏与 ShellRightRail、600–839vp overlay 仅单测；无 tablet/2-in-1 镜像；`ShellRightRail` 从未在实际窗口显示（14 份 dump 无工具入口/右栏内容；设备仅 440/460/940 三种宽）。P1-05 补测（或长期保留）。**这是 P1-02 规范字面要求的核心布局档，仍不能称“自适应壳已完整验收”。**
- **OPEN-42 决定（lead，接受为披露例外；P2-04）**：底部是只读占位（锁图标+「只读预览：原生发送与停止将在 P2 接入」；无 TextInput/TextArea/Input；无软键盘避让）；规范 §5 的「底部输入区避让键盘」未实现。README 明确「不将 P1-02 宣称完整通过」。
- **OPEN-43 决定（lead，接受为永久披露）**：覆盖栏（抽屉）优先于历史详情，与规范字面相反；有意模态优先、不改代码以迁就字面、P1-05 评估对齐。组合路径最终态已补测；写入 README/capabilities/workspace 与本 acceptance。
- **保留/未测（披露）**：TalkBack、系统/应用大字体、真实旋转/横屏（`-rotation` 未改变窗口；hidumper 当前 rotation 270）、P0 三个 overlay 系统 Back（仅代码）、P0 旧自检页逐项回归、窄屏键盘未测；单模拟器（手机+宽折叠）+单 Host/单模型/未签名 debug。
- **为何不能升级为通过（有保留）**：即使 lead 接受 OPEN-41/42 例外，P1-02 的两个必需交付面（600–839 overlay / ≥1200 三栏/右栏；可编辑输入+键盘避让）未实现/未设备验收；高阶自适应与输入体验未形成可验收闭环。按用户要求如实写 **部分通过（有保留）**；lead 接受例外仅意味着**不再作为 must-fix 阻塞本轮结论**，不改变“部分通过”的编号判定。P1-01 通过（有保留）不代替 P1-02。

## 5. 二轮低文档/证据观察（非阻断；OPEN-48）

1. **P1-02 README §3 截图索引错位（低）**：第 76 行键盘焦点/Enter 行引用 `screenshots/06/07/08`，但 P1-02 自己的 06/07 是 460/940 侧栏图、08 是焦点在「实时流自检」（08 的描述在第 102 行正确）；「链路自检」焦点环在 `../P1-01/screenshots/07-keyboard-focus-drawer-check-item.jpeg`。建议改为 `../P1-01/screenshots/06/07` + `08`（实时流焦点）或补一张自身 07 等价图。**非功能问题**。
2. **两处 widefold「已停止」/「待二轮复核」旧文案**：P1-02 README §1 写宽折叠「已停止」、P1-01 README §1「截取证据后停止」；lead 17:24 后已重启（5557 在线、EXPAND）；P1-01/P1-02 README 标题仍「待二轮复核」，capabilities §8/workspace 仍「二轮复核待回填」；二轮 docs 提交时同步。
3. **P1-01 README §4 #7 与 P1-02 侧栏可见范围矛盾**：写「设置与关于」「离开工作台」及脚注均在初始视口下；实际设置 1594..1726 完整在视口 421..1752 内。P1-02 README/本 review 的金标准为「设置初始可见；离开/脚注首屏下」；由 lead 在 P1-01 README 修正（见 P1-01 二轮 review §5）。
4. **组合 Back/继续使用只有 post-state dump**：作为设备实测证据可接受（有上文 dialog dump、时间戳、源码顺序、lead 操作记录），但无 before 截图/dump 或点击 trace；二轮 docs 可如实写“最终态 dump + 操作记录”，不称“独立视频/双 dump 前后对照”。不阻断。
5. **设备 updateTime 早于 HAP mtime 2.5s**：手机 17:20:15.662 / 宽折叠 17:20:14.740 vs HAP 17:20:18.222；同源增量重建刷新 mtime 可解释；本轮复建 HAP sha/size/mtime 未变。建议 docs 说明，不作“先安装后构建”的时序解读。
6. **`05==07` 同字节已披露**；`01/04` 与 P1-01 同字节、`keyboard-enter-*`/`build/unit/hap-facts` 共享（非独立两次）继续保留；无新增未披露截图复用。

## 6. 泄漏 / 证据卫生（二轮复扫）

- `../P1-01/red-audit/leak-audit-p1-round2.cjs` → `.txt/.json`：全仓 **1,078** 文本 / 338 已知值 / **0 命中**；P1 文本 **60**（含二轮 red-audit）；P1 截图 **18**（已知密钥字节字面量 0）；P1 高风险 **0**；P1 用户主目录全路径 **0**；`p07-cookie.txt` 仅作已知值源加载、未打印；`pass:true`。
- 目视全部二轮新增/变更截图（§1）：无 owner URL/Cookie/配对码/真实用户主目录；仅有 `2.0.1.2:3092` LAN Host、`%TEMP%\dsh-p0-test\...` 夹具 cwd、session UUID（已披露夹具）与 P0-07 页面（无凭据）。
- 二轮 red-audit 文件不含真实用户主目录/密钥；所有检查输出脱敏；无 commit。

## 7. 结论与 lead 待办

- **二轮结论：P1-02 部分通过（有保留）**。**OPEN-40 / MUST-01 已修复并关闭**；**OPEN-41/42/43 已由 lead 决定为披露例外/有意口径并写入文档**（red 核实）；**OPEN-44/45 低项已修并复核**（残余低文档见 §5/OPEN-48）。**无遗留阻断 must-fix**；但 P1-02 仍因 GAP-01/02 保持部分通过（不宣称通过/完整验收）；`workspace` 保持 `[ ]`；P1 仍实验预览、不默认 native。
- lead 待办：① 在二轮 docs 提交中修 §5 的低文档（P1-02 README 截图索引、widefold 运行状态/待二轮字样、P1-01 §4 #7、capabilities/workspace 二轮结论/决定回填、updateTime 说明）；② 记录 OPEN-40 关闭、OPEN-41/42/43 决定、OPEN-44/45 关闭与 OPEN-46 保留、OPEN-47/48 状态；③ 提交二轮 docs 并回 SHA；**不再需要为通过而放宽 P1-02 判定**；④ P1-05 按决定补 ≥1200/600–839/右栏、大字体/横屏/读屏、SPEC-01 评估与 Toggle 整行点击；P1-03/04 未开始。
- **OPEN 对应**：MUST-01 OPEN-40 → 关闭；OPEN-41/42/43 → 已决定（永久披露例外/有意口径）；OPEN-44/45 → 关闭（残余低项入 OPEN-48）；OPEN-46 保留（披露）；OPEN-47 收口；OPEN-48 低文档/时序（lead 二轮 docs 修）。

## 8. 产物索引

- 二轮：`consistency-checks-round2.cjs/.txt`（42/42，0 FAIL）、`independent-facts-round2.json`（含 `layoutTable`、`sidebar`、`overlaps`、`geometry`、`generated`、`gaps`、`findings`）。
- 共用二轮：`../P1-01/red-audit/{unit-tests-round2.txt,design-tests-round2.txt,build-check-round2.txt,device-facts-round2.txt,leak-audit-p1-round2.cjs/.txt/.json}`。
- 首轮留痕：`review.md`、`consistency-checks.cjs/.txt`、`independent-facts.json`（首轮快照恢复注记保留）。
- 证据：`../README.md`、`../screenshots/`（9 张；05==07 已披露）、`../ui/`（14 份 dump）、`../manifest.txt`、`../hap-facts.txt`、`../build.txt`、`../sidebar-overlap-check.cjs`。
- 台账：`docs/native-acceptance.md` §4G.2 / §7 OPEN 更新 / §8。
