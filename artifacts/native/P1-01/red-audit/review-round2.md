# P1-01 主题和框架 — 红队独立复核（第二轮 · 修复复核）

- **复核**：red-verifier（只读；仅写 `red-audit/` 与 `docs/native-acceptance.md`）；**2026-12-18 17:25–17:35 +08**。
- **对象**：HEAD `900723a464b5aec2d6b5cc8ae0cc5c23c245019b`；提交链 feat `26f1ac30266e5b6404de2470f10176124f65ce51` → docs `06b4b48bbba1bc790156bc2b30f11e6d83f5ab4d` → **fix `3ce864e5a7224c707c82449a11d9fc7bed06dd83`**（72 files +3,625/−745，父 `06b4b48`）→ docs `900723a`（1 file +82/−3，父 `3ce864e`）；工作树复核时 clean（无 tracked 修改）。
- **最终 HAP（修复后）**：`app/entry/build/default/outputs/default/entry-default-unsigned.hap` = sha256 `596a7ace516727fbb0a4451f0822c798022a67e64f2153607a421c083e4054b9` / **2,725,156 B** / mtime **2026-12-18 17:20:18.222 +08**；`hap-facts.txt`、README、`build.txt` 一致。
- **二轮结论：通过（有保留）**。首轮 OPEN-45 的 4 项证据/文档/初值 must-fix 已逐项复核修复；无遗留阻断 must-fix。**保留**（永久披露、不标已测）：TalkBack 朗读未实测、系统级深色未交叉验证、减少动效仅新壳抽屉且未仪器测时长/帧率、P0 旧自检页未逐项重审；**已披露的初值偏差**：减少动效 Toggle 平台视觉 36×20vp、设置行非整行 48vp 点击区（仅 Toggle 可点）、P0 历史正文 14fp/加载更早 44vp 未重排。另见 **低文档残余（非阻断，OPEN-48）**：P1-01 README §4 #7 说“设置与关于”在初始视口之下，与 P1-02 dump（settings bottom 1726 ≤ viewport bottom 1752）及 README 相反；README/capabilities/workspace 仍写“待二轮复核/待回填”、P1-01 README 仍称宽折叠已停止（实际 17:20 后已重启运行）；由 lead 在二轮 docs 提交同步。
- **独立复算：P1-01 二轮 38 ok / 0 FAIL**（`consistency-checks-round2.cjs/.txt`、`independent-facts-round2.json`）；单测 **71/71**、design **5/5**（`unit-tests-round2.txt`、`design-tests-round2.txt`）；**主仓**独立增量构建 **exit 0 / 2.98 s / 33 tasks：15 executed + 18 up-to-date / HAP 前后完全相同**（`build-check-round2.txt`；按 lead 明确指示在主仓运行，未用临时 worktree）；P1-01 manifest **18/18** 条 SHA256+size 匹配、无未列非-red 文件；泄漏复扫 **0 已知值 / 0 高风险 / 0 P1 全路径 / 0 截图密钥字节**（`../P1-01/red-audit/leak-audit-p1-round2.*`，最终计数见 §6）。
- **workspace 建议**：P1-01 保持 `[ ]`（P0 前置未收口；P1 仅实验预览、不默认 native）；red 未 commit。

## 1. 复核范围与方法（二轮）

- 读：修复提交 3ce864e 中 P1-01 相关 diff（`SettingsSheet.ets`、`theme.ts`、`NativeWorkspacePage.ets`、`shell-layout.ts`、`design.test.ts`）、P1-01 / P1-02 二轮 README 全文、`docs/native-capabilities.md` §8、`docs/native-workspace.md` 注记、二轮全部新 dump/截图/manifest；上轮 review 与 facts 保留为审计轨迹（`review.md`、`consistency-checks.*`）。
- 只读设备事实（未操作 UI/配对/凭据）：`hdc list targets` → 127.0.0.1:5555（手机）与 127.0.0.1:5557（宽折叠已重启）；`hidumper -s DisplayManagerService -a -a` → 手机 Virtual 440×744/Density 3/Physical 1320×2232；宽折叠 density **2.75**、PhysicalFoldStatus **EXPAND**、Width 2584×Height 1828（rotation 270）→ 2584/2.75≈939.6、1828/2.75≈664.7（≈940×665vp；DisplayManager 的 VirtualWidth 664/VirtualHeight 939 是旋转后的虚拟值，原样记录）；`bm dump -n com.asmh1989.dshremote` 只读：两实例 versionName 0.1.0 / versionCode 1000000 / debug:true / appSignType none（详见 `device-facts-round2.txt`）。
- 运行（按 lead 指示仅在主仓，未用临时 worktree）：`node --test tests/unit/*.test.ts`（71/71）、`node --test tests/unit/design.test.ts`（5/5）、`.\scripts\env\Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned`（exit0；HAP before/after sha/size/mtime 相同）；自写 `consistency-checks-round2.cjs`（38 断言）；`leak-audit-p1-round2.cjs`（联合 P1-01/P1-02 复扫）。
- 目视（二轮新增/变更图）：P1-01 `03`（深色设置，会话列表背景）、`05`（冷启动后链路自检背景 + 深色 + 减少动效 Toggle on）、`05b`（冷启动后深色列表，刷新 17:21·22ms）、`06`（焦点环顶栏菜单）、`07`（抽屉「链路自检」焦点环）；另 P1-02 `05`/`09`/`02`/`08`/`06` 同轮查看（见 P1-02 二轮 review）。全部 18 张 P1 截图的 SHA/尺寸与 manifest 已重算；泄漏扫描对全部截图做了已知密钥字节字面量测试 + 人工目视抽查；无 owner URL/Cookie/配对码/真实用户目录。
- 未做：未点击任何 UI、未改配对/凭据/Host、未启动或旋转模拟器、未复测 TalkBack/系统深色/旋屏（保留）；未 commit；未改 README/证据/workspace/capabilities。

## 2. 逐项复核首轮 OPEN-45 修复

| 首轮问题 | 二轮独立核对 | 结果 |
|---|---|---|
| 05 与 03 字节相同；dump 无 Toggle checked → 冷启动后 reduceMotion 未独立证 | `03` sha `7f5680e3…`（168,204 B），`05` sha `2e56e585…`（169,276 B）**不同字节**；`05` 目视：背景顶栏「链路自检 / 2.0.1.2:3092」，设置内「深色」+「减少动效」Toggle 处于开（青绿滑块在右）；新增 `05b`（sha `706dc070…`）冷启动后深色列表、刷新 17:21·22ms；`settings-after-cold-restart.txt` 生成 17:21:54、含「原生数据链路自检」「原生链路已连通」「Text 深色」「Text 减少动效」；`keyboard-enter-activates-check.txt` 17:21:50 为链路自检（早 4 s），`settings-dark` 17:21:06、`settings-light` 17:21:18 → 取证顺序自洽 | **已修复**（信息性注记：dump 仍无 checked/isOn 机器字段；Toggle 开由 05 截图的视觉状态 + 新背景/时间链证明，非 dump 字段证明） |
| README 侧栏 8 个导航项，实际 7 | 源码 `NavRow` = **7**；P1-01 README 写 7、无「8 个导航项」；P1-02 README 写「共 7 个导航项」；宽折叠 dump 7 Button（会话/链路自检/实时流自检/会话运行自检/恢复与注入自检/设置与关于/离开工作台） | **已修复** |
| 外观 44vp、Toggle 36×20vp 且行不可点、历史 14fp/44vp；README「48vp 行」、TOUCH 注释自相矛盾 | dump：外观 Button id251/id117 = **196×144 px = 65.3×48vp**（三份设置 dump 一致）；减少动效 Toggle = 108×60 px = **36×20vp**（未变）；`SettingsSheet` AppearanceTrailing `.height(48)`、ReduceMotionTrailing 无 Row onClick、仅 Toggle 可点有 accessibilityText；`theme.ts:50` 注释改为 48vp 主控件 / 44vp 紧凑次控件 / Toggle 约 36×20vp / 非整行命中；README §2.4/§4 如实披露 36×20vp、仅 Toggle 可点、历史 14fp/44vp（旧 P0 组件） | **修复并披露**：外观 48vp 达标；Toggle/旧历史/行命中作为**保留偏差**永久披露（lead 接受；不称 48vp 行/不称全量达标） |
| P1-01 表把 P1-02 shell-layout 列入并称回退单测覆盖 | P1-01 README 表已把 `shell-layout.ts`/`design.test.ts` 标为 **P1-02 归属**；P1-02 README 补齐 720/1024/1280 断言、删除 w≥1200 内不可达分支（见 P1-02 二轮 review） | **已修复**（归属与测试口径拆分） |

- **对比度 / 配色未回退**：26 个 palette↔`resources/base|dark/element/color.json` 值仍一致；16 个 README 对 + 10 个 card/inputBg 追加对独立重算全部 ≥4.5；README 10 个两位小数一致；TOUCH/SPACE/RADIUS/SHELL/MOTION/TYPE 值、三态循环/非法回落、`motionMs(180,true)=0` 均复算通过（38/38 包含）。
- **键盘与冷启动**：`06` 目视焦点环在顶栏菜单；`07` 目视焦点环在抽屉「链路自检」（焦点项文本 `链路自检`，不是旧 07 的会话项）；`08`（P1-02）为 Scroll 后焦点在「实时流自检」，属另一时点；`keyboard-enter-activates-check.txt` 17:21:50 为链路自检。`keyboard-enter-check.txt` 与 P1-01 文件仍字节相同（同一次捕获，两目录共享；不是独立两次）。
- **无 source/行为回退**：feat 文件集/父/统计不变；fix 只修改 4 个 P1-01 相关源（SettingsSheet/theme/Page/shell-layout+test）且无 P0 代码修改；P0 历史文件未动；71/71 旧测全过；HAP 与 `build.txt`/`hap-facts.txt` 一致。

## 3. 二轮构建、测试、清单与重复组

- **独立运行**：unit 71/71、design 5/5（全部 pass、0 fail；作者 `unit-tests.txt` 同口径，字节与 P1-02 作者文件相同）；主仓 build exit0、wall 2.98 s、33 tasks 15 executed/18 up-to-date；HAP 前后 = `596a7ace…` / 2,725,156 B / 17:20:18.222858 +08；**未改 HAP**（`build-check-round2.txt`）。上一轮误触构建的 17:20:18 结果即本轮最终 HAP（lead 说明同源；本轮再次构建 HAP 未变）。
- **P1-01 manifest 18 条** + manifest 自身 = 19 非-red 文件；逐条 SHA256/size 全部匹配、无 extras；9 张截图均 1320×2232；4 份 UI dump；`05b` 新入 manifest；`red-audit/` 不列入作者 manifest（本轮新增 red-audit 文件在 evidence 清单外，属复核产物）。
- **重复组（全 P1 目录，二轮重算 7 组）**：`build.txt`、`hap-facts.txt`、`unit-tests.txt` 跨 P1-01/P1-02；`keyboard-enter-activates-check.txt == keyboard-enter-check.txt`；截图 `P1-01/01 == P1-02/01`、`P1-01/04 == P1-02/04`、`P1-02/05 == P1-02/07`。上轮 `03==05` 已消除；`01/04`/`keyboard`/`build/unit/hap-facts` 仍是两目录共享，不作为独立两次捕获；`05==07` 同状态重截，README 已披露，再展开独立证据为 `widefold-unfolded-940vp.txt`（与 open 仅 Generated 不同）。**无新增未披露的截图复用**。

## 4. 首轮保留项与二轮剩余（不以通过掩盖）

- **保留（P1-01 通过（有保留）不标已实测）**：TalkBack 实际朗读/焦点顺序未测；系统级深色未交叉验证（跟随即时只验证默认浅色回落）；减少动效仅新壳抽屉 `animateTo`、无帧/时长仪器测；P0 旧自检页未逐项重审对比度/焦点；单 Host/单模型/单模拟器/未签名；大字体/真实横屏未测。以上与 README §4/lead 披露一致。
- **初值偏差已披露保留**：减少动效 Toggle 36×20vp、行非整行点击区；P0 历史正文 14fp、加载更早 44vp；非全应用视觉重写。lead 接受为披露保留，P1-05 再统一。
- **Low docs/evidence 残余（非阻断，OPEN-48）**：见 §5。
- **无遗留阻断 must-fix**：首轮 OPEN-45 的 4 项均已落实；首轮 OPEN-40（P1-02）已修但 P1-02 另因 GAP-01/02 仍部分通过（见 P1-02 review）。

## 5. 二轮低文档/证据观察（OPEN-48；交 lead 在二轮 docs 提交修）

1. **P1-01 README §4 #7 与 P1-02 README/dump 矛盾**：P1-01 写「设置与关于」「离开工作台」及脚注在初始视口之下；实际 `widefold-open`：Scroll 视口 421..1752，设置按钮 1594..1726 **完全在初始视口内**；P1-02 README 也写「初始可见到设置与关于」。建议 P1-01 改为「设置与关于初始可见；离开工作台/脚注在首屏下需滚动/Tab」。
2. **待二轮回填字样**：P1-01/P1-02 README 标题「待二轮复核」、`docs/native-capabilities.md` §8「二轮复核待回填」、`docs/native-workspace.md`「二轮复核待…」仍存在；本 acceptance 回填后由 lead 提交时一并更新。
3. **宽折叠运行状态**：P1-01 README §1 仍写「截取证据后停止」、P1-02 README §1 写「已停止」；lead 17:24 后已重启 `dsh_p1_widefold`（hdc 5557 在线、EXPAND、density 2.75 已只读确认）。若为第二轮只读事实核对而启动，README 应在 docs 提交说明；不影响已记录的 17:20–17:24 证据事实。
4. **设备 updateTime 与 HAP mtime 的 2.5 s 差**：`bm dump` updateTime 手机 17:20:15.662、宽折叠 17:20:14.740，早于最终 HAP mtime 17:20:18.222；与「同源增量重建刷新 HAP mtime」一致（本轮 17:26 同树构建 HAP sha/size/mtime 未变）。记录为 INFO；不把它写成“先安装后构建”的时序，建议二轮 docs 提一句来源。
5. **冷启动 Toggle 状态为视觉证据**：`settings-after-cold-restart.txt` 仍无 checked/isOn；05 图目视 Toggle on；二轮 docs 已明确写“截图 05 视觉 + 05b + dump 时间链”，不称 dump 字段。

## 6. 泄漏 / 证据卫生（二轮复扫）

- `leak-audit-p1-round2.cjs` → `leak-audit-p1-round2.txt/.json`：全仓 **1,078** 文本 / 338 已知值 / **0 命中**；P1 文本 **60**（含二轮 red-audit）；P1 截图 **18**（已知密钥字节字面量 0）；P1 高风险 **0**；P1 用户主目录全路径 **0**；`p07-cookie.txt` 仍仅作已知值源加载、未打印；无 owner URL/Cookie/配对码/真实用户数据。
- 目视二轮关键图（见 §1）：无凭据；显示 `2.0.1.2:3092` LAN Host、`%TEMP%\dsh-p0-test\...` 夹具 cwd、session UUID（同 P0 先例）。
- 二轮 red-audit 文件均不含真实用户主目录字面量/密钥；`consistency-checks-round2.cjs`/`leak-audit-p1-round2.cjs` 仅输出脱敏事实。

## 7. 结论与 lead 待办

- **二轮结论：P1-01 通过（有保留）**。OPEN-45 证据/文档/初值修复均已核（`P1-01-EVID-01`、`DOC-01`、`LOW-01`、`LOW-02` 关闭）；保留项与偏差继续披露；**无阻断 must-fix**。
- lead 待办（docs/收口，不改结论）：① 修 §5 的 4 项低文档/时序说明（OPEN-48）；② 同步 `docs/native-capabilities.md` §8、`docs/native-workspace.md` P1 注记与两份 README（二轮结论/已录/宽折叠当前状态）；③ 与 P1-02 的 OPEN-40 关闭、OPEN-41/42/43 决定、OPEN-44/45 关闭及 P1-02 仍部分通过一并回填；④ 提交二轮 docs 并回 SHA；P1-01 workspace 保持 `[ ]`，P0 历史不变，P1 不默认 native。**red 未 commit**。
- **OPEN 对应**：P1-01 二轮证据修复（首轮 OPEN-45）→ 关闭；P1-01 保留/偏差 → OPEN-46（保留，披露）；P1-01 低文档/时序 → OPEN-48；二轮收口/提交 → OPEN-47。

## 8. 产物索引

- 二轮：`consistency-checks-round2.cjs/.txt`（38/38，0 FAIL）、`independent-facts-round2.json`、`unit-tests-round2.txt`（71/71）、`design-tests-round2.txt`（5/5）、`build-check-round2.txt`（主仓 exit0/HAP 不变）、`device-facts-round2.txt`（只读手机+宽折叠+bm dump）。
- 联合泄漏：`leak-audit-p1-round2.cjs/.txt/.json`（见 §6 最终计数）。
- 首轮留痕：`review.md`、`consistency-checks.cjs/.txt`、`independent-facts.json`、`leak-audit-p1.cjs/.txt/.json`（首轮快照恢复注记保留；HAP 检查用首轮记录事实）。
- 证据：`../README.md`、`../screenshots/`（9 张）、`../ui/`（4 dump）、`../manifest.txt`、`../hap-facts.txt`、`../build.txt`、`../sidebar-overlap-check.cjs`（P1-02）。
- 台账：`docs/native-acceptance.md` §4F.2 / §4G.2 / §7 OPEN 更新 / §8。
