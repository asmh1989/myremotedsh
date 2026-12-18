# P1-03h/04g/05d red 独立复核（task-36；2026-12-19 00:04 +08）

- 对象：**HEAD `c287e6afce9c8477f5f921e256a05693c2d31827`**（`docs(native): record P1-03h empty-project entry fix and device evidence`，2026-12-18 23:54:21 +08；29 files +2780；26 作者证据文件 + docs 三份）；feat **`7a7e7061e24ce0f0e572dcb3f0283a27019e8b5b`**（23:53:06 +08；3 files +131/−5）；基线 **`e56cf4521a51bf31283f4df6f75f0d7f96115b5d`**（P1-03g final）；HAP `bd393e05c7ece5d751eea3286c71cf79ec4a623a684b3c16f047de54cc90fe88` / 3,722,204 B / 23:49:33.354 +08。
- 角色/范围：red-verifier，独立只读作者证据与代码；只写 `docs/native-acceptance.md`（red 段/状态）与 `artifacts/native/P1-03h/red-audit/`；未改作者 README/manifest/leak-scan/证据、未改源码/tests、未 commit、未操作设备/Host。作者交付时 worktree clean；本 review 开始时 HEAD 即上述。
- **结论：通过（有保留，仅切片）；未决 must-fix 0；P1-03d MF-1（0 Host 项目无新项目入口）按本切片 0 项目入口范围修复并关闭；无新增 must-fix；可进入 lead 收口/终稿。** 低项/保留：**N-L1** 长项目名 header `Host 项目` 徽标被 `新建` 部分遮挡（视觉低项，未修、已有披露）；**N-L2** 原 Host 停/重启后 6/24 会话运行时派生字段变化（环境副作用，披露/保留，**不判 must-fix**，理由见下）；**N-L3** `authorReportedWriteRpcCalls` 为作者台账、非快照观测且无 raw RPC/mux 帧（口径已披露）；**N-L4（新 doc-only 低项）** `NativeWorkspacePage.ets:1020-1025` 的 P1-03c JSDoc 仍写 “ready with at least one project … otherwise keep the cwd local fallback”，与 P1-03h ready-only 行为及自称不一致；代码行为正确，仅注释陈旧，建议 lead 在收口/终稿记录（不改受审源码/HAP；留后续注释清理亦可）。

## 1. 独立结果汇总

| 检查 | 结果 | 产物 |
|---|---|---|
| 全量单测 | **204/204 pass**，0 fail/cancel/skip；**21 文件**（P1-03g 200/21 + 4 新） | `unit-tests-red.txt` |
| focused `workspace-admin.test.ts` | **21/21 pass** | `workspace-admin-focused-red.txt` |
| 逻辑（helper/空树/守卫/回读） | **12/12 checks pass** | `logic-check.mjs/.txt` |
| 静态/范围/docs | **18/18 checks pass**（另有 N-L4 DOC-OBS） | `static-check.mjs/.txt` |
| 证据（5 JPEG/5 dump/manifest 行） | **11/11 checks pass** | `evidence-check.mjs/.txt` |
| Host/数据目录独立复核 | **14/14 checks pass** | `host-check.mjs/.txt` |
| manifest/blob/历史/LF | **6/6 checks pass** | `hash-check.mjs/.txt` |
| 泄漏全仓 | **pass=true**；0 known-secret / 0 high-risk / 0 new path / 0 screenshot 命中 | `leak-audit.cjs/.json/.txt` |
| 5 JPEG 目视 | 5 张逐张目视 + dump 对照通过；1320×2232、5/5 sha 互异 | 见 §3 |

## 2. 代码与行为（独立复核）

- **ready-only**：`workspaceTreeIsOfficial(wsFollowState)` 仅 `'ready'` 为 true，不接收项目数；`officialTreeActive()` 改为 `return workspaceTreeIsOfficial(this.wsFollowState);`，删除了 `wsItems.length > 0`。检查所有 5 个使用点：`treeBrowser()`（`buildOfficialProjectBrowser(pool,…, this.wsItems, …, includeEmptyProjects)`）、`groupingModeLabel()`、`browserSummaryText()`、`filterDetailText()` 的 modeSuffix、`noMatchMessage()`/projectNote；无遗漏 call site。`recentViewActive()` 早返回保持最近视图原有导出口径。
- **0 项目空树**：独立把 `host-empty-before` 的 24 个会话映射后调用真实 `buildOfficialProjectBrowser`：0 items → 仅 1 个 `未分组` 组、matched 24、host 组 0、label `项目树：Host 项目 0 个 + 未分组会话 24 个（workspace/follow）`；无 cwd 降级；0 项目 + 0 会话 → 0 组/emptyAll true、不崩溃；0 项目 + 搜索无匹配 → 0 组/hasNoMatch true；0 项目 + 归档视图/过滤走既有 includeEmpty=false，未分组仍按匹配显示。0→1 后 1 个**空成员**项目：`includeEmptyProjects=true` 时项目组在前（0 matched）+ 未分组 24（标签 1+24），`false`（搜索/过滤/归档）时隐藏空项目组、未分组 24（既有 P1-03d 规则，未被本切片改变）。
- **入口守卫等价性**：`WorkspaceCreateEntryState` 恰好 12 字段；`canOpenWorkspaceCreate` = ready + `!disposed` + `!showArchived` + 9 个忙/弹层/菜单守卫（createBusy、renameBusy、renameOpen、sessionMenuOpen、archiveBusy、archiveOpen、projectMenuOpen、projectAdminBusy、projectAdminOpen）。对 >0 项目/非 ready 的抽样状态矩阵，新守卫与旧 `canOpenProjectCreate` 公式逐项相等；ready+0 项目只在无其它守卫时由 false 改 true，即 MF-1 预期修复；任一守卫/归档/disposed/非 ready 仍关闭。`openProjectCreateDialog()`、按钮 `.enabled/.opacity` 仍走同一 `canOpenProjectCreate()`。
- **0→1 回读**：`submitProjectAdmin` 既有路径：一次 `workspace/create {request:{path}}` → `workspace/follow` 新基线 → `finishProjectAdminReadback` 以响应 workspaceId/title/path/created 为 target；`classifyWorkspaceReadback([created], target)` 为 verified/index 0/count 1；`[other, created]` 为 order mismatch；title/path mismatch/missing 分支正确；`buildWorkspaceCreateArgs` 精确为 `{request:{path}}` 且空路径在 RPC 前拒绝。阶段 `projectAdminPhase='readback'` 与基线 `workspace/follow` 成功次序未改。
- **feat diff 范围**：`workspace-admin.ts +44`、`NativeWorkspacePage.ets +19/−5`、`tests/unit/workspace-admin.test.ts +68`；新增代码无新 endpoint、无新 `sdk.call`/自动重试/定时器；`workspace/create` 为既有路径。页面注释 N-L4 见上。

## 3. 设备证据 / 5 JPEG / 5 dump（独立核 + 目视）

- 5 JPEG 全部 **1320×2232**、5/5 SHA-256 互异、JPEG SOI/EOI 有效、无 PNG；我逐张目视：
  - `final-01`：0 项目官方树，Host 0 / 未分组 24，`新项目` enabled/clickable，仍为「原生/本机列表」新 HAP；无 cwd 降级。
  - `final-02`：弹层「新建 Host 项目」打开，输入框显示，`确认注册` 禁用，`新项目` 背后禁用。
  - `final-03`：输入 `D:\dsh-native-p103h-fixture`，键盘弹起，`确认注册` 变为 enabled。
  - `final-04`：提示 `已注册 Host 项目并回读：dsh-native-p103h-fixture（created:true · Host 项目 1 个 · 298 ms）`，Host 1 / 未分组 24，新项目空组 `共 0 个会话`/空提示；**目视确认 N-L1**：长标题 header 的 `Host 项目` 徽标被 `新建` 部分遮挡（标题/路径/计数仍完整）。
  - `final-05`：恢复原 Host 后 Host 2 / 未分组 18 / 24 会话，刷新 23:51 · 36 ms，无 fixture 项目。
- 5 dump 时间 **23:50:27 / 23:50:36 / 23:50:47 / 23:50:54 / 23:51:25**；关键文本/坐标与 README/§4S.2/device-facts/ui-summary 一致：final-01 `project-create-open` enabled [1085,324][1272,444]；final-02 submit disabled；final-03 submit enabled [51,940][981,1084] 且输入值匹配；final-04 notice 298 ms / Host 1 / 未分组 24 / 共 0 个会话 / 空提示 / 新项目恢复 enabled；final-05 2/18/24、36 ms、无 fixture。时间线自洽：原 before 23:49:58.958 < 空 before 23:50:13.940 < install 23:50:16.585 < final-01 23:50:27 < final-04 23:50:54 < 空 after 23:50:59.017 < 原 after 23:51:17.532 < final-05 23:51:25。
- HAP 当前磁盘实测 = `bd393e05…` / 3,722,204 B / mtime 23:49:33.354 +08；build.txt：1 build（10 s 822 ms，33 tasks 17/16，warning 619/628 为旧 617/626 +2，仅既有集）、1 install（updateTime 1797609016585 = 23:50:16.585 +08，installTime/firstInstallTime 未变）、冷启动 23:50:18、Mission #184；旧 P1-03g HAP `86060794…` 被替换且未保留，**非 A/B**（已披露；修复前 0 项目状态未在旧 HAP 重拍）。

## 4. Host 快照 / 数据目录 / 重启副作用

- **四个快照独立重算**（全部 `sanitized=true`、origin `http://2.0.1.2:3092`、24 会话/24 唯一、archived/pinned `[]`；无真实用户路径/凭据字段）：
  - 原 runtime before 15:49:58.958Z → after 15:51:17.532Z：24→24，added 0/removed 0/**changed 6**；6 个变化会话逐字段比较，**仅有** `agentAvailable: true→false`（6）与 `projectionsKind: "sequenced"→"cached"`（6）两字段，无其它字段差异；删除这两字段后 24/24 全等；**workspaceEqual=true、2→2 项目、archived/pinned `[]`**。与 `host-diff.json` 的 changed ids/计数/稳定字段 true 一致。
  - 空副本 before 15:50:13.940Z → after 15:50:59.017Z：24→24 会话**逐字节相等**；项目 **0→1**；added 唯一 `98f7441b-f488-4655-a5c7-2c4de77d265e / dsh-native-p103h-fixture / D:\dsh-native-p103h-fixture / 0 members`；removed/changed 0；archived/pinned `[]`；与 `host-diff.json` 一致。
- **数据目录/备份独立只读哈希**（未打印任何文件内容）：`%TEMP%\dsh-native-p04\home\{sessions,storages,profiles}` 与 `%TEMP%\dsh-native-p04-backup-p103h` 三棵文件树逐文件 sha256 **全等**（24/24、26/26、4/4；备份树实际 **61 文件**，与 README/device-facts 一致）；原 `workspace.json` sha = 备份 = `e0a8fc9e5f618136fb6c585272685497703aebf18cda605da459434cd0807bad`，原 after 快照不含 fixture 项目。空副本当前 `workspace.json` 为 **create 后 554 B**、sha `1c0e9d96ea03dcd7a5633804fea415e65633bee5213b9a30ccf79b6555b5ae4c`（与 host-diff 一致）；文档所称 **226 B** 是 create 前初始空 store，**不是当前文件**（当前 554 B 属预期，不是文档错误）；fixture 目录 `D:\dsh-native-p103h-fixture` 存在且为空。
- **台账口径**：`host-diff.json/.txt` 明确 `authorReportedWriteRpcCalls` 为作者台账（原 runtime 0 / 空副本 1）、非快照观测；无 raw RPC/mux 帧；快照仅证可见状态，不证被拒/不可见请求为零；`authorReportedWriteRpcCalls=1` 由一次显式点击 `确认注册` + UI `created:true` 回读 + 0→1 项目差异支撑。未发现把该字段冒充观测证据的表述。
- **N-L2 判定：不列为 must-fix，按已披露的环境副作用/保留限制接受。** 理由：① 变化仅 6/24 会话的两个**运行时派生**摘要字段（Host 停/重启生命周期副作用），全部稳定字段、workspace/归档/置顶、`home/sessions`、`home/storages`、`home/profiles` 与 pre-swap 备份一致；② 原 runtime 的 app 写台账为 0、持久化数据无变化，本切片唯一显式 `workspace/create` 只发生在一次性空副本，且空副本 24 会话全等；③ 0→1 修复的目标行为（0 项目官方树、新项目可达、created:true、Host 1/未分组 24、恢复原树 24/2/18）全部有 UI/快照支撑，未被重启副作用推翻；④ README §4.1/§6、§4S.2/§4S.3、host-diff、manifest 多处显著披露，未宣称 `sessionsEqual=true` 或原 runtime 完全无变化。**最小可接受处置（已在文档中）**：保留 N-L2 披露，明确「原 runtime 仅按持久化数据/workspace 恢复，6 个运行时派生字段不同；重启后未回归发送/停止/follow」；在后续非破坏性切片再补发送/停止/follow 回归并重新基线化运行时摘要即可，**不要求本切片改代码或为此回滚修复**。若 lead 后续希望更强闭环，可在收口注记：不得把这两字段当作稳定断言，且不得声称重启后已做发送/停止/follow 回归。**未发现其它 must-fix**。

## 5. manifest / blob / 历史 / 泄漏 / 文档

- **manifest**：作者 `manifest.txt` **25 rows / 文件 26 个（含 manifest）**；25/25 worktree sha256+size 匹配、无重复/缺失，rows 覆盖全部 25 个非 manifest 作者文件；HEAD 26/26 blob == worktree；作者文本 21/21（除 5 JPEG）全 LF、**0 CRLF**；manifest header 的 HAP/204/21/10 s 822 ms/226 B/数据目录与备份一致/重启披露/作者台账口径均与实测/文档一致。
- **范围/历史**：feat 3 files +131/−5；docs commit 29 files +2780 = 26 证据 + docs 3；baseline..HEAD 32 paths 均预期；docs commit 无源码/tests/Web/HAP/历史/P1-03g 等改动（feat 之外）。历史 manifest 全绿：P1-03a 52/53、P1-03c 65/66、P1-03d 81/82、P1-03e 56/57、P1-03f 59/60、P1-03g 43/44、P1-04b 44/45、P1-04c 55/56、P1-04d 59/60、P2-01 66/67、P2-04 48/49（rows/文件含 manifest）；**P1-03g 44/44 HEAD blob == worktree，先前收口未被触碰**。
- **red leak**：`leak-audit.cjs` 全仓与 scope 重扫（包含 `docs/native-acceptance.md`、`red-audit/`、5 JPEG 字节）：**1632 文本文件 / 46 scope / 5 JPEG**；**0 known-secret 命中、0 high-risk、0 new path、0 截图 secret/path 命中、pass=true**；既有用户路径披露仅 P0 基线（acceptance 21 + capabilities 1；new x0）。作者 leak 自身：text 23、high-risk 0、既有 baseline 1（P0-06 `docs/native-capabilities.md`），与作者声明一致；作者扫描不含 acceptance/red-audit，已由 red 覆盖。
- **文档一致性**：P1 三框 `[ ]`、P2 六框 `[ ]`（0 `[x]`）；仅切片/不计完成、不默认 native、Web 未改、P1-03d MF-1 仅在本切片 0 项目入口范围修复、其余限制明示；P1-03d 历史限制原文未改（历史记录）；作者占位（README §7/§8、§4S.4/§4S.5、P1 行 pending、manifest PENDING）为 red 前预期，red 回填后由 lead 收口回填。
- **N-L4**：`docs/native-acceptance.md` red §4S.4 新增段 + 本 review 记录；建议 final record 记为低项/文档跟进（陈旧 JSDoc 注释），不改受审源码/HAP；或 lead 后续仅注释清理并说明不影响 HAP。

## 6. 保留限制（不称已验证）

仅 440vp 深色单栏、单 Host、一个一次性 0 项目空副本；未做 0 会话或 0 项目且 0 会话的设备实测；未做 0→1 后 rename/delete/排序、项目搜索/分页/拖拽；未做旋转/折叠/浅色/大字体/TalkBack/A-B 快切/宽屏；**原 Host 重启后未回归发送/停止/follow**（N-L2）；旧 P1-03g HAP 被替换、非 A/B；无 raw RPC/mux 帧、写台账为作者自报（N-L3）；长标题 header 徽标遮挡未修（N-L1）；P1-03/04/05 完整未通过，P2-04/05/06 未变；P1/P2 框保持 `[ ]`；原生仍是实验预览、不默认 native、Web 未改。

## 7. 本轮写入范围

仅：`docs/native-acceptance.md`（顶部 P1-03h red 注记、§0 标题尾部、P1-03h 行状态、§4S 标题/状态、§4S.4 red 段、§8 ledger red 行；未覆盖作者原文/§4S.5 占位）；`artifacts/native/P1-03h/red-audit/` 16 个新文件（本 review、单测/focused 日志、logic/static/evidence/host/hash 脚本与输出、leak-audit.cjs/.json/.txt）。未改作者 README/manifest/leak-scan/证据、未改源码/tests、未 commit、未操作设备/Host。
