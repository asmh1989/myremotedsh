# P1-03h / P1-04g / P1-05d 空项目清单切片：0 Host 项目时官方项目树 + 首个新项目入口（修复 P1-03d MF-1）

> **状态：red 独立复核（2026-12-19 00:04 +08，red-verifier task-36，只读作者证据/代码）通过（有保留，仅切片）；未决 must-fix 0；P1-03d MF-1（0 Host 项目无新项目入口）按本切片 0 项目入口范围修复并关闭；无新增 must-fix；N-L1 低项未修、N-L2 原 Host 停/重启副作用披露/保留（非 must-fix）、N-L3 台账口径、N-L4 注释 doc-only（未改源码/HAP，后续清理）→ lead 收口完成（`a437dc8e0b9d0f9918d83dda74f67808d750c0e2`；2026-12-19 00:12:00 +08；§4S.5；22 files +1166/−37；manifest 41=25 作者+16 red；无源码/HAP/设备/Host 变更）→ red task-37 终稿轻量只读复核（2026-12-19 00:15 +08；只读、未写文件；对象 HEAD a437dc8）维持通过（有保留，仅切片；未决 must-fix 0；P1-03d MF-1（0 项目入口）按本切片关闭；无新增 must-fix；N-L5 doc-only 已修）→ final record 2026-12-19 00:17 +08；不计 P1-03/04/05 或 P1-05 完整；原生实验预览、不默认 native；Web 未改；P1 三框/P2 六框 `[ ]`；其余限制见 §6。** 基线 HEAD `e56cf4521a51bf31283f4df6f75f0d7f96115b5d`（P1-03g final record）；feat `7a7e7061e24ce0f0e572dcb3f0283a27019e8b5b`（2026-12-18 23:53:06 +08；3 files +131/−5）；最终 HAP `bd393e05c7ece5d751eea3286c71cf79ec4a623a684b3c16f047de54cc90fe88` / **3,722,204 B** / mtime **2026-12-18 23:49:33.354 +08**。

## 1. 背景与切片范围

- P1-03d 曾把 MF-1 按明示限制关闭：`新项目` 只在 `officialTreeActive()`（当时要求 `wsFollowState === 'ready' && wsItems.length > 0`）时可用；Host **0 个项目**时按钮禁用且无其他 create 入口，用户只能先在外部/其他客户端注册 ≥1 个项目。P1-03g 终稿仍保留此 MF-1 未修。
- 本切片只修这条 0→1 恢复路径：
  1. `workspace/follow` 一旦 `ready`，官方项目树即权威——**包括 0 个项目**；全部会话显示为 `未分组会话`，不再退回 cwd 本机分组；`新项目` 始终可达（除既有归档/对话框/写忙/菜单/disposed 守卫）。
  2. 在 0 项目状态点 `新项目` → 输入 Host 已存在目录的绝对路径 → 一次显式 `workspace/create` → 重新打开 `workspace/follow` 新基线回读：新项目在顺序首位、title/path 匹配 → 显示 `Host 项目 1 个 + 未分组会话 24 个`，新项目组含 0 会话空提示。
- 不改：P0/P1/P2-01 既有结论；其它 P1-03/04/05 限制（主机标识、最近已做、手动排序、项目搜索/分页、旋转/浅色/大字体完整回归、待处理/未读、删除确认等仍未做/未通过）；P2-04/P2-05/P2-06；不默认 native；Web 未改；不修长标题 header 重叠（见 §6 N-L1）。

## 2. 实现（纯逻辑 + 页面接线；3 files +131/−5）

- `app/entry/src/main/ets/core/workspaces/workspace-admin.ts`（+44）：
  - `workspaceTreeIsOfficial(wsFollowState: string): boolean` —— 仅当状态为 `ready` 返回 true；**不接收/不检查项目数**，0 项目也是官方基线。
  - `WorkspaceCreateEntryState`（disposed、wsFollowState、showArchived、createBusy、renameBusy、renameOpen、sessionMenuOpen、archiveBusy、archiveOpen、projectMenuOpen、projectAdminBusy、projectAdminOpen）与 `canOpenWorkspaceCreate(state)` —— 官方基线 ready 且无其它忙/弹层/归档时允许打开新建项目；不把项目数作为门槛。
- `app/entry/src/main/ets/workspace/NativeWorkspacePage.ets`（+19/−5）：
  - `officialTreeActive()` 改为 `return workspaceTreeIsOfficial(this.wsFollowState);`（删除 `wsItems.length > 0` 条件）；现有 `treeBrowser()` 已把 `wsItems`（可为空）交给 `buildOfficialProjectBrowser`，空项目数组 + `includeEmptyProjects` 在既有 `session-project-tree.test.ts` 已覆盖（no items -> all ungrouped）；`groupingModeLabel()` 显示 `Host 项目 0 个 + 未分组会话 24 个（workspace/follow）`。
  - `canOpenProjectCreate()` 改为调用纯 helper `canOpenWorkspaceCreate({...全部既有守卫...})`，不再依赖项目数；`新项目` 按钮/现有 `openProjectCreateDialog` 无需改。
  - 新建项目回读沿用既有 `submitProjectAdmin` / `finishProjectAdminReadback` / `classifyWorkspaceReadback`：create 响应 title/path/created 作为 pending target，要求新基线 index 0、title/path 匹配；0→1 项目时 index 0 即唯一项目，已加单测。
- `tests/unit/workspace-admin.test.ts`（+68）：新增 **4 项**（见 §3）。既有 create/rename/delete/move/readback 测试不变。
- **无新端点、无新写 RPC、无自动重试**：仍只调用既有 `workspace/create` 一次 + `workspace/follow` 回读；不修改 `session/*`、消息、归档/置顶、`workspace/delete` 等。

## 3. 本地单测

- `node --test tests/unit/*.test.ts` → **204/204 pass**，0 fail/cancel/skip；**21 个测试文件**（P1-03g 200/21 + 4 新）。
- 新增 P1-03h 用例：
  1. ready 的 `workspace/follow` 基线在 0 项目时仍是官方树：`workspaceTreeIsOfficial('ready')=true`；`off/connecting/error/disconnected/''=false`；默认 ready 状态 `canOpenWorkspaceCreate=true`（无项目数门槛）。
  2. 未 ready 时入口关闭：off/connecting/error false；`disposed=true` false；`showArchived=true` false。
  3. 任一弹层/写忙/菜单（createBusy、renameBusy、renameOpen、sessionMenuOpen、archiveBusy、archiveOpen、projectMenuOpen、projectAdminBusy、projectAdminOpen）仍阻止入口。
  4. 首次 create 回读：`classifyWorkspaceReadback([created], create target created:true)` → verified / index 0 / count 1；`[other, created]` → mismatch order（防误报）。
- 原始完整单测日志在 `%TEMP%\p103h-unit.log`（未入库）；摘要见 `unit-tests.txt`。

## 4. 设备 / 构建 / HAP

- 设备：`dsh_remote_api26`（127.0.0.1:5555），HarmonyOS 7.0.0 / API 26，1320×2232 px / **440×744 vp**，深色单栏；CUA 不可用，用 hdc `uitest`/`snapshot_display`；无旋转/浅色/大字体/TalkBack 回归。
- **1 次构建**（build 1）：`BUILD SUCCESSFUL in 10 s 822 ms`；33 tasks：17 executed / 16 up-to-date；warning 仅既有集（PairingApi 34/35、MarkdownView 128/148、ConversationView 301、NativeWorkspacePage **619/628**（旧 617/626，平移 +2）、Index 94/184、No signingConfig）；无 ERROR/FAILED。
- 新 HAP：`bd393e05c7ece5d751eea3286c71cf79ec4a623a684b3c16f047de54cc90fe88` / **3,722,204 B** / mtime **2026-12-18 23:49:33.354 +08**；**1 次安装** `hdc install -r` 成功；`bm dump` updateTime **1797609016585 = 23:50:16.585 +08**；installTime `1797582584917` 与 firstInstallTime `1797501348643` 未变；旧 P1-03g HAP `86060794…`/3,720,163 B 被替换（未保留旧包，未做旧/新 HAP A/B）。
- 冷启动 23:50:18；**Mission #184 FOREGROUND**；最终设备停在**新 HAP + 原始 Host 恢复后的项目树**（24/2/18，`刷新于 12-18 23:51 · 36 ms`）。

### 4.1 Host 临时切换与恢复（必须披露）
- 原始 runtime：`%TEMP%\dsh-native-p04`，origin `http://2.0.1.2:3092`，原状态 **24 会话 / 2 Host 项目 / 18 未分组 / archived [] / pinned []**；23:49:58.958 before 快照；停前完整备份 `%TEMP%\dsh-native-p04-backup-p103h`（61 文件）。
- 临时 0 项目副本：`%TEMP%\dsh-native-p04-empty`（原 runtime 拷贝；仅把 `home/storages/workspace.json` 改为合法空 store：`unit {name:'workspace',version:2}`, `global {initialized:true, workspaceIds:[], archivedSessionIds:[], pinnedSessionIds:[]}`, `tables {workspaces:{}}`，226 B；会话/凭据文件为拷贝）。先在 `127.0.0.1:3093` 只读探测确认 **24 会话 / 0 项目**，再停原 Host、在同一 origin `2.0.1.2:3092` 启动副本（ready 2524 ms）；App 既有配对直接认证成功（**未重新配对**）。
- 测试结束：停副本 → 重启原 runtime（ready 2526 ms；`workspace.json` sha256 `e0a8fc9e5f618136fb6c585272685497703aebf18cda605da459434cd0807bad`，与备份一致）→ 23:51:17.532 after 快照 **24 会话 / 2 项目** → 冷启动 App 回到原始树（final-05）。
- **原 Host 被停/重启各一次**；原 runtime 的 `home/sessions`、`home/storages`、`home/profiles` sha256 文件树与备份一致；`.credentials.yaml`、`owner-url.txt`、`server.*` 属运行时凭据/日志/pid 文件，重启/helper 后哈希可能不同（未入库、未打印内容）。
- **重启副作用（已知并披露，非本切片写操作引起）**：原 Host 重启后 6/24 会话摘要仅在运行时派生字段变化：`agentAvailable: true→false`、`projectionsKind: "sequenced"→"cached"`；`sessionsEqual=false`（sessionDiff changed=6）；忽略这两个运行时投影字段后 `stableSessionsEqualIgnoringRuntimeProjections=true`；workspace 基线/归档/置顶/持久化数据文件全等。重启后未回归发送/停止/会话 follow；UI 项目树显示 24 会话 / 2 项目 / 18 未分组正常。该副作用如实记录在 `host-diff.json/.txt` 与 §6 N-L2。

### 4.2 0→1 设备流程（5 JPEG + 5 dump，23:50:27–23:51:25 +08）
1. `final-01`（23:50:27）：空项目副本冷启动 → 官方项目树 **0 项目**：`项目树：Host 项目 0 个 + 未分组会话 24 个（workspace/follow）`；`共 24 个会话 · Host 项目 0 个 · 未分组 24`；`刷新于 12-18 23:50 · 43 ms`；`新项目` id `project-create-open` 位于 `[1085,324][1272,444]`，raw `enabled=true clickable=true`；全部 24 会话在 `未分组会话 24（空对话 11）`；无 cwd 降级标签。（修复前此状态 `新项目` 不可用/退回 cwd 分组。）
2. `final-02`（23:50:36）：点 `新项目`（1178,384）→ `新建 Host 项目` 弹层打开：`project-create-input`（id 860）；`确认注册`（`project-admin-submit`）disabled；`取消` enabled；背后 `新项目` disabled。
3. `final-03`（23:50:47）：点输入框（660,1570）→ 键盘弹起、弹层上移 → hdc `uitest uiInput text 'D:\dsh-native-p103h-fixture'` → TextInput 值 `D:\dsh-native-p103h-fixture`；`确认注册` enabled=true clickable=true 位于 `[51,940][981,1084]`。
4. `final-04`（23:50:54）：点 `确认注册`（516,1012）→ 2500 ms 后：`已注册 Host 项目并回读：dsh-native-p103h-fixture（created:true · Host 项目 1 个 · 298 ms）`；`项目树：Host 项目 1 个 + 未分组会话 24 个`；`共 24 个会话 · Host 项目 1 个 · 未分组 24`；新项目组 `dsh-native-p103h-fixture` / `Host 项目` / `D:\dsh-native-p103h-fixture` / `共 0 个会话` / 空提示；未分组 24；`刷新于 12-18 23:50 · 43 ms`；`新项目` 恢复 enabled。
5. `final-05`（23:51:25）：恢复原 runtime 后冷启动 → `项目树：Host 项目 2 个 + 未分组会话 18 个`；`共 24 个会话 · Host 项目 2 个 · 未分组 18`；`刷新于 12-18 23:51 · 36 ms`；无 fixture 项目。
- 5 JPEG 全 1320×2232、5/5 sha256 互异；作者逐张目视；无 PNG；raw XML/原图留在 `%TEMP%`（`p103h-r0*`），不入库。

### 4.3 Host 差异 / 写入台账（`host-diff.json`、`host-diff.txt`）
- **原 runtime（原状态）**：24→24 会话；2→2 项目；workspaceEqual=true；项目 added/removed/changed=0/0/0；archived []→[]；pinned []→[]；**authorReportedWriteRpcCalls=0**（作者台账，非快照字段）；原 `workspace.json` 与备份同 sha；数据目录文件树同备份。重启副作用见 §4.1。
- **空副本（0 项目临时 Host）**：24→24 会话，sessionsEqual=true，added/removed/changed=0/0/0；项目 **0→1**；workspaceDiff added=`[dsh-native-p103h-fixture / workspaceId 98f7441b-f488-4655-a5c7-2c4de77d265e / path D:\dsh-native-p103h-fixture / 0 members]`；removed/changed=0；archived []→[]；pinned []→[]；**authorReportedWriteRpcCalls=1**（一次显式 `workspace/create`；作者台账，非快照字段；由 UI `created:true` 回读 + 0→1 项目差异支撑）。
- 无 raw RPC/mux 帧/传输日志；快照只证可见 Host 状态与 0→1 项目差异，**不证明**被拒/不可见请求为零。`authorReportedWriteRpcCalls` 是作者台账（非快照观测），已在 json 显式命名与 note 说明。
- fixture 目录 `D:\dsh-native-p103h-fixture`（空目录，repo 外）仅为本临时副本测试创建；创建的项目只存在于空副本 runtime，不在原 runtime；fixture 目录与空副本保留在临时位置（均未入库）。

## 5. 证据清单（作者 + red 收口）

- 5 JPEG + 5 可读 dump（`final-01..05` / `ui-final-01..05`）+ 4 个脱敏 Host 快照（`host-original-before/after.json`、`host-empty-before/after.json`）+ `host-diff.cjs/.json/.txt` + `build.txt`/`hap-facts.txt`/`device-facts.txt`/`unit-tests.txt`/`ui-evidence-summary.txt` + `README.md` + `leak-scan.cjs/.txt`。
- **收口 manifest**：**41 rows = 25 作者 + 16 red-audit**；磁盘 **42 文件**（41 rows + manifest）；worktree 41/41 sha256/size 通过；42/42 HEAD blob=worktree；全部文本 LF、**0 CRLF**；red 16 与 `%TEMP%\p103h-red-snapshot.json` 逐字节一致（16/16、0 CRLF）；历史 manifest 52/65/44/55/59/48/66 + P1-03e 56 + P1-03f 59 + P1-03g 43 全绿。
- red-audit 16：`review.md`、`unit-tests-red.txt`、`workspace-admin-focused-red.txt`、`logic-check.mjs/.txt`、`static-check.mjs/.txt`、`evidence-check.mjs/.txt`、`host-check.mjs/.txt`、`hash-check.mjs/.txt`、`leak-audit.cjs/.json/.txt`；原样纳入、未改字节。
- 作者 leak（`leak-scan.cjs` 范围：P1-03h 文本证据 + 改动 docs/sources/tests，不含 red-audit/acceptance/manifest）：**0 高风险 + 1 既有 P0-06 baseline**（`docs/native-capabilities.md` 旧披露行，非本切片引入）；5 JPEG 未做文本扫描、作者逐张目视；host 快照脱敏（fixture cwd 前缀 `%TEMP%`；origin `http://2.0.1.2:3092`；fixture 路径 `D:\dsh-native-p103h-fixture` 为无用户信息的短测试路径）。red 全仓 leak 终扫 **pass=true**（对象 HEAD `c287e6a`；repo 1632 文本 / P1 范围 46 / 5 JPEG；0 known-secret、0 NEW high-risk、0 NEW user-path、0 screenshot secret/path byte 命中）；收口后作者 leak 复扫见当前 `leak-scan.txt`。
- `docs/native-acceptance.md` 不在作者 leak 范围（含既有 P0 baseline 文本）；red 全仓终扫已覆盖（pass=true，见上）。
- **最终校验（2026-12-19 00:17 +08 终稿记录）**：worktree 41/41 rows sha256/size 通过；42 文件（41 rows + manifest）HEAD blob=worktree；red 16 与 `%TEMP%\p103h-red-snapshot.json` 逐字节一致（16/16）；全部文本 LF/0 CRLF；历史 52/65/44/55/59/48/66 + P1-03e 56 + P1-03f 59 + P1-03g 43 全绿；作者 leak 0+1 baseline；P1/P2 框 `[ ]`。

## 6. 未验证 / 限制 / 披露

- **不是 P1-03/04/05 完整**：仅 440vp 深色单栏、单 Host、空副本仅一例；未做旋转/折叠/浅色/大字体/TalkBack/A-B 快切/宽屏；未做 0 会话或 0 项目且 0 会话；未做删除/重命名/排序在 0→1 后回归；未做项目搜索/分页/拖拽；未做发送/停止在重启后的回归；P2-04/P2-05/P2-06 未变；P1 三框/P2 六框仍 `[ ]`；原生仍为实验预览、不默认 native。
- **N-L1（低；视觉；本切片不修）**：`final-04` 中长项目名 `dsh-native-p103h-fixture`（27 字符）使项目卡头拥挤，`Host 项目` 徽标被 `新建` 按钮部分遮挡；标题/路径/计数在 dump 中完整；属既有 P1-03d 项目组头样式，本 MF-1 切片未改布局。
- **N-L2（环境副作用；如实披露；非产品写操作）**：原 Host 为 0 项目测试被停/重启一次；重启后 6/24 会话摘要运行时字段 `agentAvailable:true→false`、`projectionsKind:sequenced→cached`；其余稳定字段、workspace、归档/置顶、持久化数据文件与备份一致；重启后未回归发送/停止/follow；后续切片可重测。原 runtime 的凭据/owner-url/server 日志/pid 文件哈希可能变化（非证据数据，未打印）。口径：原 runtime **workspace/归档/置顶/持久化数据与备份全等；6/24 会话运行时派生字段变化已披露**；不得称为“原 Host 完全恢复/24 会话全等”，且重启后未回归发送/停止/follow（后续非破坏性测试补测并重新基线化运行时摘要）。
- **N-L3（doc/证据口径；本切片已显式标注）**：`authorReportedWriteRpcCalls` 是作者台账而非快照观测；无 raw RPC/mux 帧；快照不能证明被拒/不可见请求为零；1 次 `workspace/create` 仅发生在一次性空副本，原 runtime 0 写。
- **旧/新 HAP 非 A/B**：旧 P1-03g HAP 已被替换；修复前 0 项目行为来自既有 P1-03d 明示限制与代码（`officialTreeActive` 要求 `wsItems.length>0`），未在旧 HAP 上重拍 0 项目状态（旧 HAP 上 0 项目状态亦未设备构造过）；本切片设备证据全在新 HAP 上，0→1 流程为直接实测。
- **临时环境残留**：`%TEMP%\dsh-native-p04-empty`（已停）、`%TEMP%\dsh-native-p04-backup-p103h`、`D:\dsh-native-p103h-fixture` 空目录保留为临时取证；不在 repo。原 runtime 已重启并运行于 2.0.1.2:3092（持久化数据/workspace 与备份全等；6/24 运行时派生字段变化已披露）；App 已在新 HAP 上冷启动到原树 24/2/18（UI 显示正常）。
- **N-L4（doc-only 新低项；本收口只记录、不改受审源码/HAP；后续纯注释清理）**：`NativeWorkspacePage.ets:1020-1025` 的 P1-03c JSDoc 仍写“ready with at least one project…otherwise keep cwd local fallback”，与 P1-03h ready-only 行为不符；实际代码/设备行为正确（204/204 与 0→1 设备实测），不在本收口改源码/HAP；留后续注释清理。
- **历史文本口径**：P1-03g/P1-03d 历史 README 与验收文本中“P1-03d MF-1 仍未修”是其当时状态；本切片 P1-03h 已修 0 项目入口（其余限制不变）；P1-03g 历史证据/manifest 未改。
- 未重启 Host 的其它进程/系统状态；未读取/打印任何密钥、owner token、cookie、pairing code、deviceId。

## 7. red 独立复核

- **red task-36（2026-12-19 00:04 +08；只读作者证据/代码，未 commit；对象 HEAD `c287e6afce9c8477f5f921e256a05693c2d31827` / feat `7a7e706` / 基线 `e56cf45`）**：**通过（有保留，仅切片）；未决 must-fix 0；P1-03d MF-1（0 项目入口）按本切片关闭；无新增 must-fix；可进入 lead 收口/终稿**。独立全量 **204/204**（21 文件；focused 21/21）、逻辑 **12/12**、静态/范围/docs **18/18**、证据 **11/11**、host/数据目录 **14/14**、manifest/blob/历史/LF **6/6**；5 JPEG 逐张目视 + 5 dump；作者 manifest 25 rows/26 文件、26/26 blob=worktree、21 文本全 LF/0 CRLF；历史全绿；作者 leak 0+1 baseline、red 全仓 leak **pass=true**（repo 1632 文本 / 范围 46 / 5 JPEG；0 known-secret、0 NEW high-risk、0 NEW user-path、0 screenshot secret/path byte）；P1/P2 框 `[ ]`。red-audit 16 文件（`red-audit/review.md` 与 §4S.4）。
- **N-L1–N-L4 处置（lead 收口）**：**N-L1** 长项目名 `dsh-native-p103h-fixture` 使项目卡头 `Host 项目` 徽标被 `新建` 部分遮挡（既有 P1-03d 组头样式）→ 低项、本切片不修、已披露；**N-L2** 原 Host 停/重启后 6/24 会话仅运行时派生字段 `agentAvailable:true→false`、`projectionsKind:sequenced→cached` 变化 → 环境副作用，**red 明确不判 must-fix**，按保留限制接受（原 runtime workspace/归档/置顶/持久化数据与备份全等；6/24 变化已披露；不得称“24 会话全等”；重启后未回归发送/停止/follow，后续补测）；**N-L3** 台账口径（`authorReportedWriteRpcCalls` 为作者台账；无 raw RPC/mux 帧）→ 已披露；**N-L4** 陈旧 P1-03c JSDoc 注释（`NativeWorkspacePage.ets:1020-1025`）→ doc-only 新低项，**本收口不改受审源码/HAP**，只记录、后续纯注释清理。均无新 must-fix；不改源码/HAP/设备/Host。
- **red task-37 终稿轻量只读复核（2026-12-19 00:15 +08；只读、未写任何文件；对象 HEAD `a437dc8e0b9d0f9918d83dda74f67808d750c0e2`）**：**维持通过（有保留，仅切片）；未决 must-fix 0；P1-03d MF-1（0 项目入口）按本切片关闭；无新增 must-fix；可进入 final record**。核 closure 22 files +1166/−37、manifest 41=25+16、42 文件 blob=worktree、red 16=快照、全部文本 LF/0 CRLF、历史全绿；作者 leak 0+1 baseline、red 全仓 pass=true（对象 HEAD c287e6a 复核态；repo 1632 文本 / P1 范围 46 / 5 JPEG；0 known-secret、0 NEW high-risk、0 NEW user-path、0 screenshot secret/path byte）；N-L1 低项未修、N-L2 口径正确（不称原 Host 完全恢复/24 会话全等）、N-L3 已披露、N-L4 记录；仅 N-L5 doc-only。
- **N-L5（doc-only 新 low，已在本终稿记录修正）**：README §8 原写“final record 见 §9 / git log”，但 §9 实为复现/验证命令、无 final record 节 → 已改为“final record 见 docs/native-acceptance.md §4S.5 / §8 ledger / git log”；无事实影响。

## 8. 提交链（收口回填；final record 见 docs/native-acceptance.md §4S.5 / §8 ledger / git log）

- 基线：`e56cf4521a51bf31283f4df6f75f0d7f96115b5d`（P1-03g final record；worktree clean）。
- feat：`7a7e7061e24ce0f0e572dcb3f0283a27019e8b5b`（`feat(native): allow first Host project creation from an empty official tree`，2026-12-18 23:53:06 +08；3 files +131/−5）。
- 证据/文档：`c287e6afce9c8477f5f921e256a05693c2d31827`（`docs(native): record P1-03h empty-project entry fix and device evidence`，2026-12-18 23:54:21 +08；**29 files +2780** = 26 证据文件 + docs 三份；父 `7a7e706`）。
- red 独立复核（task-36，2026-12-19 00:04 +08；只读；对象 HEAD `c287e6a`）：通过（有保留，仅切片）；未决 must-fix 0；P1-03d MF-1（0 项目入口）按本切片关闭；无新增 must-fix；N-L1–N-L4；red-audit 16 文件（25+16=41）。
- lead 收口：`a437dc8e0b9d0f9918d83dda74f67808d750c0e2`（`docs(native): close P1-03h empty-project entry review and sync evidence`，2026-12-19 00:12:00 +08；**22 files +1166/−37**；父 `c287e6a`）：README/§4S.5/§4S 标题/§0/P1 行/top、caps §20、workspace 注、leak-scan、manifest；red-audit 16 原样纳入；manifest **41=25+16**；无源码/HAP/设备/Host 变更；N-L2 保留口径、N-L4 doc-only 记录/后续。
- red task-37 终稿轻量只读复核（2026-12-19 00:15 +08；只读、未写文件；对象 HEAD `a437dc8`）：维持通过（有保留，仅切片）；未决 must-fix 0；P1-03d MF-1（0 项目入口）按本切片关闭；无新增 must-fix；N-L5 doc-only 已在本终稿记录修正。
- 终稿记录（2026-12-19 00:17 +08；本提交）：回填收口提交 `a437dc8e0b9d0f9918d83dda74f67808d750c0e2` / 00:12:00 +08 / 22 files +1166/−37、task-37 结果与 N-L5 doc-only 修正（README §8 引用 §9 → docs/native-acceptance.md §4S.5 / §8 ledger / git log）；manifest 重算仍 41=25+16（red 16 未改；作者文本哈希更新）；无源码/测试/HAP/设备/Host 变更；P1 三框/P2 六框 `[ ]`；最终 HEAD 以 git log 为准（其后仅记录本行，SHA 见 git log）。

## 9. 复现 / 验证命令（摘）

```powershell
node --test tests/unit/*.test.ts
node artifacts/native/P1-03h/host-diff.cjs
node artifacts/native/P1-03h/leak-scan.cjs
# 0 项目设备复现（仅临时 runtime；先备份原 runtime）：
#   copy %TEMP%\dsh-native-p04 -> %TEMP%\dsh-native-p04-empty
#   将副本 home\storages\workspace.json 改为空 store；停原 Host；在 2.0.1.2:3092 启动副本
#   hdc install -r app\entry\build\default\outputs\default\entry-default-unsigned.hap
#   hdc shell "aa force-stop com.asmh1989.dshremote"; hdc shell "aa start -a EntryAbility -b com.asmh1989.dshremote"
#   uitest uiInput click 1178 384 -> 输入 D:\dsh-native-p103h-fixture -> 点击 确认注册
#   停副本，重启原 runtime；冷启动 App 验证原树 24/2/18
```
