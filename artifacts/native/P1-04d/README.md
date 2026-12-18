# P1-04d — 会话归档/恢复 + `workspace/follow` 归档状态回读（单切片）

> **状态：lead 自测完成 → red 独立复核通过（有保留，仅切片；未决 must-fix 0 项）→ lead 收口（2026-12-18 21:22 +08；基线 HEAD `2834024`；最终 HAP `98d7a7ba…`；收口提交见 §8）。** 本切片仅覆盖 P1-04 的「归档/恢复」：长按菜单增加一次 `workspace/archiveSession` 归档，`workspace/follow` 基线回读 `archivedSessionIds` 后默认列表隐藏已归档行，提供 `已归档` 视图，并在其中用一次 `workspace/unarchiveSession` 恢复；**不删除会话/消息**（rc.3 无 `session/delete`）。仍为 cwd 本机降级列表；官方项目成员语义/项目树、置顶/手动排序、待处理/未读、分页懒加载和删除确认仍为后续 P1-03/04 完整项。P1-03/04/05 完整未通过、P1 三框与 P2 六框仍未勾选。

## 0. 结论

在真实 Host `http://2.0.1.2:3092` 与 P1-04d 最终 HAP（`98d7a7ba…`，3,398,419 B）的 HarmonyOS 模拟器 `dsh_remote_api26` 上，完成了 **`workspace/follow` 首次 wire 接入** 与 **归档 → 已归档视图 → 恢复** 的完整设备闭环：

- **`workspace/follow` 真实基线**：`/api/remote.mux` 打开 `workspace/follow`（`payload.args = {}`），首帧 `item.value = {type:'baseline', value:{items:2, archivedSessionIds:[], pinnedSessionIds:[]}}`；2 个项目（B 2 个成员、A 3 个成员，均为 `same-name`，顺序 B→A）。归档集合独立于 `session/list`：目标会话 `session-0eedc011-2f71-421d-880d-a47817f1bb04`（P1-04c 命名的空白会话）**不在任何官方 workspace 的 `sessionIds` 中**，但 `workspace/archiveSession {request:{sessionId}}` 接受它，回读 `archivedSessionIds:[target]`。
- **归档（设备，一次）**：长按 `P1-04c 重命名核对` → 菜单 `归档会话` → 确认对话框 → 点 `确认归档`（一次 `workspace/archiveSession` + 重开 `workspace/follow` 新基线）。结果横幅：`已归档并回读：P1-04c 重命名核对（archived 1 项 · 146 ms）`；`已归档 1`；`共 22 个活跃会话 · 已归档 1 · 2 个项目`；A `共 20 个会话 · 空对话 8`；目标行从默认列表消失。`workspace.json`：1243 B → **1301 B** / sha `98a500b5…` / archived `[target]`（mtime 21:02:23.165）。`session/list` 23 行**逐字段完全不变**。
- **已归档视图（设备）**：点横幅 `查看已归档`（或 `已归档 N` chip）→ `已归档 1` 选中；`已归档 1 个会话 · 1 个项目`；A `共 1 个会话 · 空对话 1`；只显示目标行；长按该行菜单**仅 `恢复会话` + 取消**（无重命名/归档），说明文案切换为恢复语义。
- **恢复（设备，一次）**：`恢复会话` → 确认对话框 → 点 `确认恢复`（一次 `workspace/unarchiveSession` + 新基线）。结果横幅：`已恢复并回读：P1-04c 重命名核对（archived 0 项 · 41 ms）`；`已归档 0`；`共 23 个会话 · 2 个项目`；A `共 21 个会话 · 空对话 9`；目标行回到 A 首；`已归档` 视图自动返回默认列表。`workspace.json`：回到 **1243 B / sha `ae59e6da…`（与 before 内容相同）** / archived `[]`（mtime 21:02:59.939）。
- **Host 回读**：before → archived → after：`session/list` 均 23 行且 **byte-identical**；workspace items 均相同（成员 3/2、顺序 B→A）；pinned `[]` 全程；`archivedSessionIds` `[] → [target] → []`；`workspace.json` 的 1243 B 内容 sha before==after（`ae59e6da…`）。P2-04a 主会话仍 `162/18/15/0/123`；目标会话 JSONL **未被触碰**（3 zstd 帧 / 1 header + 4 事件 / mtime 20:33:06.128 / sha `4997bb46…` 不变）；P2-04a 主 JSONL mtime 19:18:03.828 不变。
- **设备实测**：`final-01..13` JPEG + `ui-01..13` dump（13 图 / 13 dump）；覆盖基线 → 菜单 → 归档确认 → 归档成功 → 已归档视图 → 恢复菜单 → 恢复确认 → 恢复成功 → 关闭提示 → 空已归档视图 → 清除回全部 → 刷新（新 `workspace/follow` 基线）→ 强停冷启动。共 **13 图 13 dump**；B 组在视口下方，仅 Host 快照（2/1）。
- **测试/构建**：单测 **143/143**（旧 133 + 新 10）；最终 HAP 只构建 1 次生效（另 1 次首构建因 `workspace/follow` args 双重包装在首次启动暴露、未发任何写 RPC、无证据保留；修后重建，见 §2/§6）。仅 3 个源码/测试文件改动：新 `session-archive.ts` 333 行 + 新 `session-archive.test.ts` 212 行/10 测 + `NativeWorkspacePage.ets` +734/−32（3946→4648 行）。
- **写调用**：设备端唯一写 = **一次 `workspace/archiveSession` + 一次 `workspace/unarchiveSession`**（均一次确认触发、无自动重试；另有若干 `session/list` 读与 `workspace/follow` 订阅/重连）。**透明披露**：设备前有一次 Node 合约预检（同目标 archive→unarchive 各一次，用于确认请求/响应形状与「非官方成员可归档」），详见 §2/§6 L1。

## 1. 行为与规则

1. **`workspace/follow` 订阅**（`startWorkspaceFollow`）：`NativeMuxClient` 新开 `/api/remote.mux`；`onOpen` 后发送 `buildMuxOpen(wsFollowId, 'workspace/follow', {})`（即 `payload.args = {}`，不是 `{request:{}}`、也不再被 `{args:{}}` 双层包装）。首帧/新连接首帧必须是 `baseline`（或 `replace`）；`archived`/`pinned` 增量按合同解析，未知未来帧类型安全忽略。`applyWorkspaceFollowFrame` 校验 items：`workspaceId`/`path`/`title` 非空、`sessionIds` 字符串数组必填；`createdAt`/`updatedAt` 可缺省或非字符串时归空串（仅校验、不渲染/不参与归档判断；red R-L3），并校验 `archivedSessionIds`/`pinnedSessionIds` 字符串数组；畸形帧 → `onWorkspaceFollowFailure`。本切片只消费 `archivedSessionIds`（pinned 仅解析保存在私有 state，不用于 UI；项目 items 只校验、不渲染项目树）。
2. **何时连接/重连**：`aboutToAppear` → 自检 `ready` 时 `startWorkspaceFollow()`；顶栏刷新（`refreshCurrent` 列表分支）、`backToList` 后（非 archiveBusy）也会 `startWorkspaceFollow()`；归档/恢复被接受后**重开连接取 fresh baseline** 作为回读（不依赖增量事件到达）。`aboutToDisappear` 调 `stopWorkspaceFollow()` 停连；旧代次 callbacks 以 `wsToken` 忽略。
3. **状态显示**：`归档状态：workspace/follow 已连通 · 已归档 N`；连接中显示 `workspace/follow 连接中…`；失败显示 `workspace/follow 回读失败（刷新可重试）`（保留最后已知 `archivedIds`；不自动重连/重试）。失败只影响归档集合展示的可信度，不阻塞普通列表；归档写后的回读失败按 §1.8 处理。
4. **默认列表与已归档视图**：`partitionSessionsByArchived(sessions, archivedIds)` 把当前 `session/list` 快照分成 active/archived；默认 `showArchived=false` → `buildSessionBrowser(active, query, sessionFilter, ...)`，已归档行**不出现也不计入默认组/匹配数**；第四个小 chip `已归档 N`（`session-filter-archived`）切换 `showArchived=true` → `buildSessionBrowser(archived, query, 'all', ...)`（仅已归档、状态筛选强制 all；搜索仍生效）。`运行中`/`空对话`/`全部` 只作用 active；切换状态 chip 或清除会退出已归档视图。摘要：默认无归档时保持原 `共 23 个会话 · 2 个项目`；有归档时 `共 22 个活跃会话 · 已归档 1 · 2 个项目`；已归档视图 `已归档 1 个会话 · 1 个项目`；筛选/搜索时 `匹配 X / Y …`。组计数、组 key、`projectRenderKey` 均包含 `showArchived`/`archivedIds`/archive phase，确保 ArkUI 子树重绘（旧版曾因同 key 内容变化出现陈旧子节点）。
5. **菜单动作**：`openSessionMenu` 记录 `sessionMenuArchived = archivedIds.includes(item.sessionId)`，并增加 `archiveBusy || archiveOpen` 守卫。非归档行菜单：`重命名会话`（原样） + **`归档会话`** + `取消` + 说明（重命名/归档语义、不自动重试、删除确认未接入、待处理/未读/分页懒加载仍后续）；已归档行菜单：**仅 `恢复会话` + `取消`**（不再提供重命名/归档），说明切换为恢复语义。`closeSessionMenu` 在 archive busy/open 时不关闭。行点按在 `archiveOpen/archiveBusy` 时直接返回；长按沿用 500 ms。
6. **确认对话框**（`ArchiveDialogOverlay`，应用内底部 sheet）：标题 `归档会话` / `恢复会话`；目标（显示标题 + 缩略 cwd）；说明 archive 只改 `archivedSessionIds`、不删会话/消息、默认隐藏、可在已归档视图恢复；restore 从集合移除、回默认列表；固定写明「只发一次 …；成功后重新打开 workspace/follow 读取新基线核对归档集合。拒绝/不确定不会自动重试。」；主按钮 `确认归档` / `确认恢复`、`取消`（busy 时禁用）；`Session ID` 全量（与重命名对话框一致）。scrim 点击在非 busy 时关闭。没有乐观隐藏：写被接受后仍等 fresh baseline。
7. **精确请求**：`buildArchiveSessionArgs(sessionId)` → `{request:{sessionId}}`（trim；唯一键，无额外字段）；`archiveEndpointFor(true)` = `workspace/archiveSession`，`false` = `workspace/unarchiveSession`。点主按钮才 `sdk.call(endpoint, args, 15000)`；`archiveBusy` 防重入；无自动重试。
8. **响应与状态机**：
   - `parseArchiveValue(value)` 严格要求 `{archivedSessionIds: string[]}`（非空字符串；忽略额外字段）；畸形/缺失 → `uncertain`（不把响应当状态）。
   - `outcome.ok === false` 且 `businessError != null` → `rejected`；`describeArchiveFailure` 映射 `session/not-found`/`workspace/session-not-found`、`gateway/bad-request`/`arguments-invalid`、`gateway/internal` 及通用 code；文案含「未自动重试」。primary 变 `重新归档/恢复`（**仅用户再次点按**才重发；不自动）。
   - `outcome.ok === false` 无 businessError、Promise reject、响应畸形 → `uncertain`；primary `重新读取归档状态`（只重开 `workspace/follow` 取基线，不重发写）。
   - `outcome.ok === true` 且响应有效 → 进入 `readback`，显示 `服务端已接受归档/恢复（archivedSessionIds N 项）；正在用 workspace/follow 新基线回读核对…`，然后 `startWorkspaceFollow()`；新 baseline 很慢/失败 → `failArchiveReadback` → `uncertain`（不回写、不自动重试）。
   - 回读 baseline 到达 → `finishArchiveReadback`：`classifyArchiveReadback(wsFollow, targetId, desired, present)`，`present = !listLoaded || sessions.some(id)`；**只有** `actual === desired` 且 present 才 `verified`；否则 `mismatch`（`still-archived` / `not-archived`）或 `missing`，primary `重新读取归档状态`（只读回读），错误文案含「未自动重试」。
   - `archiveBusy` 时按钮/取消禁用、scrim 不关闭；成功时自动关对话框。
9. **成功横幅**：`会话已归档` / `会话已恢复`；`已归档并回读：<标题>（archived N 项 · X ms）` / `已恢复并回读：…`；按钮 `查看已归档`（归档成功 → `showArchived=true`，清成功态）或 `查看全部会话`（恢复成功 → `showArchived=false`，清成功态） + `关闭`。成功后不自动跳视图（归档成功保持当前默认列表并隐藏行；恢复成功若处于已归档视图且 `archivedIds` 清空则自动回默认列表，以免成功横幅被空态分支遮住）。横幅不随 `loadSessions` 刷新清除；下一次创建/重命名/归档开始时清除；冷启动页面重建不保留。
10. **恢复/归档对象与边界**：目标 P1-04c 新会话是空白会话（4 隐藏元事件），归档只改 workspace 归档集合；不删除 JSONL、不删 `session/list` 行、不改标题/updatedAt/projections、不触碰 P2-04a 主会话。无删除确认、无 `archiveAllSessions`、无 pin/unpin/insertSessionBefore 调用；既有「置顶」仍是本机偏好，与 `pinnedSessionIds` 无关。
11. **范围**：仍 `cwd` 本机降级分组（`按目录分组（cwd 本机降级）`）；不是 P1-03 项目树、不使用 `workspace.items/sessionIds` 组树；B 组不在本切片截图视口内（Host 快照 2/1）。`session/search`、待处理/未读、`LazyForEach`/分页懒加载、删除确认均未做；P1-04 完整仍未通过。

## 2. 提交 / 构建 / 设备绑定

| 项 | 值 |
|---|---|
| 基线 HEAD（切片前） | `2834024`（P1-04c 收口终稿；worktree clean） |
| 本切片提交 | 见 §8 收口回填（feat + docs/red 收口后） |
| **最终 HAP** | `app/entry/build/default/outputs/default/entry-default-unsigned.hap` · **3,398,419 B** · mtime **2026-12-18 21:01:37.329 +08** · SHA-256 **`98d7a7baaffc54b0fa78d9ba45b74573d36b15c8d1e396049fd6fee2943b05ce`** |
| 构建历史 | **2 次**：① 21:00:47 首构建 `d3ee0b07…`（3,397,717 B）安装后首次启动显示 `workspace/follow 回读失败`——`buildMuxOpen` 多包了一层 `{args:{}}`，gateway 拒绝；**未发任何写 RPC、未保留任何截图/dump**；修 `buildMuxOpen(id,'workspace/follow',{})` 后重建。② 最终构建 `BUILD SUCCESSFUL in 9 s 255 ms`（33 tasks，17 executed / 16 up-to-date；`build.txt`；首构建失败记录 `build-first-rejected.txt`）。仅既有 ArkTS 告警（PairingApi x2、MarkdownView x2、ConversationView x1、NativeWorkspacePage animateTo x2、Index x2），**无 P1-04d 新增告警**。 |
| 设备安装 | `hdc -t 127.0.0.1:5555 install -r <HAP>` 成功；`bm dump` `updateTime 1797598899320` = **21:01:39.320 +08**；`installTime 1797582584917` 不变；`firstInstallTime 1797501348643`；此后只做 force-stop/start（无重装）。 |
| 设备 | `dsh_remote_api26` / `127.0.0.1:5555` / HarmonyOS 7.0.0 / API 26 / 1320×2232 物理像素 / VirtualWidth 440, VirtualHeight 744 / 深色单栏手机布局。 |
| Host / runtime | `http://2.0.1.2:3092`；runtime `%TEMP%\dsh-native-p04`；Host 未停/未启/未重装；Host 快照 23 会话 / 2 项目（A 21/9 与 UI 一致；B 2/1 仅 Host 快照）；设备写 = 一次 archive + 一次 unarchive（+ 读）。 |
| 单测 | `node --test tests/unit/*.test.ts` → **143 pass / 0 fail**（旧 133 + `session-archive.test.ts` 10；`unit-tests.txt`）。 |

### 起始 Host 状态（before；`host-list-before.json`，21:02:05.072 +08 抓取，脱敏）
23 会话、2 cwd 组（a/same-name 21、b/same-name 2）、blank 10、running 0；目标 `P1-04c 重命名核对`（`session-0eedc011-2f71-421d-880d-a47817f1bb04`）blank true、running false、updatedAt 1797595725027、projectionsAsOfSeq 3、cwd `%TEMP%\dsh-p0-test\native-p04\a\same-name`。
`workspace/follow` baseline：`items` 2（B：`same-name` 2 成员；A：`same-name` 3 成员）、`archivedSessionIds: []`、`pinnedSessionIds: []`；目标不在任何 `sessionIds` 中。
`workspace.json`：1243 B / sha `ae59e6da257da903ed61b6bf064c0ecadb626b7759807dfa8f0a3ed31dfb7517` / mtime 20:57:44.943（内容与 P1-04c 相同；mtime 因预检恢复写而更新）。

### 预检写（设备前；透明披露 L1）
Node 合约预检（`pairRemote` + `createRpcClient`，凭据只存内存）对同一目标执行了一次 `workspace/archiveSession` → `{ok:true,value:{archivedSessionIds:[target]}}`（17 ms），再一次 `workspace/unarchiveSession` → `{ok:true,value:{archivedSessionIds:[]}}`（11 ms）；`workspace/follow` baseline 相应 `[]→[target]→[]`；`workspace.json` 回到 1243 B / sha `ae59e6da…`（mtime 20:57:44.943）。之后才抓 before 快照、装最终 HAP、开始设备证据；**预检不是设备证据的一部分**，设备证据的 before 已回到 `archived=[]`。预检目的：确认请求/响应形状及「归档接受非官方成员的新会话」；原始响应仅留 `%TEMP%`（`p104d-archive-preflight-raw.json`）。

### 设备写与回读（撮要）
- **归档**：`确认归档` → 一次 `workspace/archiveSession {request:{sessionId:target}}`；新 `workspace/follow` baseline `archivedSessionIds:[target]`；app hilog 21:02:22.644 `workspace follow ready: items=2 archived=1` + `archive verified: desired=true archivedCount=1`；UI `archived 1 项 · 146 ms`；Host 快照 archived 21:02:32.000；`workspace.json` 1301 B / sha `98a500b5d2f9f18dd88b3b56370c8d5de4abba04601bc89e8be1da86a88e66df` / mtime 21:02:23.165 / archived `[target]`。
- **恢复**：`确认恢复` → 一次 `workspace/unarchiveSession {request:{sessionId:target}}`；新 baseline `archivedSessionIds:[]`；app hilog 21:02:59.308 `items=2 archived=0` + `archive verified: desired=false archivedCount=0`；UI `archived 0 项 · 41 ms`；Host 快照 after 21:03:11.113；`workspace.json` 1243 B / sha `ae59e6da…` / mtime 21:02:59.939 / archived `[]`。
- 刷新（21:03:38.780）与冷启动（21:03:47.163）各新开一次 `workspace/follow`，baseline 均 `items=2 archived=0`。
- 完整数据见 `host-list-before/archived/after.json`、`host-archive-readback.json`、`host-readback.txt`、`runtime-readback.txt`。

## 3. 变更文件

| 文件 | 变更 |
|---|---|
| `app/entry/src/main/ets/core/sessions/session-archive.ts`（新，**333 行**纯 TS） | `ArchiveSessionArgs`/`buildArchiveSessionArgs`/`archiveEndpointFor`；`WorkspaceFollowState`/`applyWorkspaceFollowFrame`（baseline/replace/upsert/remove/order/archived/pinned/未知忽略，校验关键字段与集合（时间戳宽松，见 §1.1））；`parseArchiveValue`；`classifyArchiveReadback`（verified/still-archived/not-archived/missing）；`describeArchiveFailure`；`partitionSessionsByArchived`；`emptyWorkspaceFollowState`。无网络、无凭据、无时钟依赖。 |
| `tests/unit/session-archive.test.ts`（新，**212 行 / 10 测**） | args 精确形状/trim/endpoints；accepted value 严格性（非数组/空 id/数字/嵌套 value 拒绝）；baseline 校验+输入不可变；畸形 baseline/archived 拒绝并保留原 state；replace/upsert/remove/order；incremental archived/pinned（direct 与 nested value）；未知帧忽略；回读 verified/still-archived/not-archived/missing；失败文案（含未自动重试、detail 截断）；partition 默认/已归档池。 |
| `app/entry/src/main/ets/workspace/NativeWorkspacePage.ets`（**+734/−32，3946→4648 行**） | 导入 archive 纯模块；新增 archive/ws 状态与私有字段（`archivedIds/showArchived/wsFollowState/sessionMenuArchived/archiveOpen/Busy/Phase/Error/Message/Target*/Desired/Notice*/wsMux/wsFollowId/wsToken/wsFollow/archiveStartedAt`）；`sessionBrowser` 按 archive 池与 `showArchived` 取池；第四 chip `已归档 N`；`toggleArchivedView`/`setSessionFilter`/`clearSessionFilters`/`listSummaryText`/`filterDetailText`/`noMatchMessage`/`archiveStatusLabel`/`projectRenderKey`；`openSessionMenu` 记录 archived、菜单归档/恢复动作与说明；`beginArchiveFromMenu`/`closeArchiveDialog`/`submitArchive`/`failArchiveReadback`/`finishArchiveReadback`/`retryArchiveReadback`/`dismissArchiveNotice`/`openArchiveNoticeView`；`stopWorkspaceFollow`/`onWorkspaceFollowFailure`/`handleWorkspaceFollowFrame`/`startWorkspaceFollow`；成功横幅、`ArchiveDialogOverlay`、根 Stack 挂载；`isCreateBlocked`/行点击/`aboutToDisappear`/`applyReport`/`refreshCurrent`/`backToList`/`newSessionInGroup` 接线；页脚与无障碍文案更新。 |
| **未改** | `EntryAbility.ets`、`ConversationView.ets`、`composer.ts`、`session-rename.ts`、`session-browser.ts`、`stream.ts`、`NativeMuxClient.ets`、`mux.ts`、任何依赖/凭据/Web 产物。 |

## 4. 设备实测（13 图 + 13 dump；`final-01..13` / `ui-01..13`）

> 时间 = 截图采集时间（原始 screenCap 文件 mtime，+08）；每个 `ui-*.txt` 的 `Generated` 与之一致。全部 1320×2232 JPEG；`ui-dump.cjs` 为 dump 文本转换器（与 P1-04c 相同；可见 Text/TextInput/Button/Image/Row/Scroll + 有文本/id 节点；`[id]` 为 raw accessibilityId）。B 组在全部截图视口下方——A 21 行时需滚动才可见 B，本切片未滚到 B；B 2/1 仅来自 Host 快照。

> **时间证据限制（red R-L2）**：表内毫秒级采集时间来自作者记录的原始 `screenCap` 输出 mtime、`device-facts` 与 dump 秒级时间；最终 JPEG 在本目录的 mtime 为 21:04:17–21:04:19（转码/复制时间），不能由当前文件 mtime 独立复原毫秒；`ui-*.txt` 的 `Generated` 只有秒级。秒级时间、截图状态栏（09:01/09:02/09:03）、HAP/updateTime 与阶段顺序互不矛盾。

| 图 / dump | 实测 |
|---|---|
| `final-01-baseline.jpeg` / `ui-01-baseline.txt` | 最终 HAP 冷启动基线（21:01:45.100）：23/2；A 21/9；`已归档 0`；`归档状态：workspace/follow 已连通 · 已归档 0`；A 首行 `P1-04c 重命名核对`（row bounds top 1433 height 173）；无横幅/菜单；键盘收起。 |
| `final-02-menu-archive-action.jpeg` / `ui-02-menu-archive-action.txt` | 长按 A 首行（660,1519）→ 菜单：`会话操作`/关闭、目标标题、`same-name · %TEMP%\\…\\a\\same-name`、短 Session ID、**`重命名会话` + `归档会话` + `取消`**、说明（重命名/归档一次 RPC + 回读、不自动重试、删除确认/待处理未读/分页懒加载未接入）。未进历史；无写。 |
| `final-03-archive-confirm.jpeg` / `ui-03-archive-confirm.txt` | 点 `归档会话`（660,1629）→ 确认对话框：`归档会话`、目标、归档只改 `archivedSessionIds` 不删会话/消息、只发一次 + 新基线回读、`确认归档`（516,1954 区域）、`取消`、全量 Session ID。**未发 RPC**。 |
| `final-04-archived-success.jpeg` / `ui-04-archived-success.txt` | 点 `确认归档`（516,1954）→ 一次 archive；2.2 s 后：`会话已归档` / `已归档并回读：P1-04c 重命名核对（archived 1 项 · 146 ms）`；`查看已归档`/`关闭`；`已归档 1`；`共 22 个活跃会话 · 已归档 1 · 2 个项目`；A `共 20 个会话 · 空对话 8`；目标行消失，A 首变 `对话阅读器就绪`。 |
| `final-05-archived-view.jpeg` / `ui-05-archived-view.txt` | 点 `查看已归档`（222,1399）→ `已归档 1` 选中、清除可见；`已归档 1 个会话 · 1 个项目`；`视图：已归档 · 匹配中运行中 0 · 空对话 1 · 仅当前列表`；A `共 1 个会话 · 空对话 1`；仅 `P1-04c 重命名核对` 一行（row bounds top 1511 height 173）；无横幅。 |
| `final-06-archived-menu-restore.jpeg` / `ui-06-archived-menu-restore.txt` | 长按已归档行（660,1597）→ 菜单**仅 `恢复会话` + `取消`**（无重命名/归档）；说明为恢复一次 `workspace/unarchiveSession` + 新基线回读、不自动重试、删除确认未接入。无写。 |
| `final-07-restore-confirm.jpeg` / `ui-07-restore-confirm.txt` | 点 `恢复会话`（660,1725）→ 确认对话框：`恢复会话`、目标、仅从已归档集合移除、不删会话/消息、只发一次 + 新基线回读、`确认恢复`（516,1954 区域）、`取消`、全量 Session ID。**未发 RPC**。 |
| `final-08-restored-success.jpeg` / `ui-08-restored-success.txt` | 点 `确认恢复`（516,1954）→ 一次 unarchive；2.2 s 后：`会话已恢复` / `已恢复并回读：P1-04c 重命名核对（archived 0 项 · 41 ms）`；`查看全部会话`/`关闭`；`已归档 0`；`共 23 个会话 · 2 个项目`；A `共 21 个会话 · 空对话 9`；目标行回到 A 首；已归档视图自动回默认视图。 |
| `final-09-notice-dismissed.jpeg` / `ui-09-notice-dismissed.txt` | 点 `关闭`（500,1399）→ 横幅消失；23/2；A 21/9；`已归档 0`；`workspace/follow 已连通 · 已归档 0`；刷新仍 `21:01 · 60 ms`（未触发新列表请求）。 |
| `final-10-archived-empty-view.jpeg` / `ui-10-archived-empty-view.txt` | 点 `已归档 0` chip（795,733）→ 空已归档视图：`已归档 0` 选中、清除可见；`已归档 0 个会话 · 0 个项目`；`视图：已归档 · 匹配中运行中 0 · 空对话 0`；无组、仅页脚；无专门空态卡片（L3）。刷新仍 `21:01 · 60 ms`。 |
| `final-11-cleared-all-view.jpeg` / `ui-11-cleared-all-view.txt` | 点 `清除`（1188,565）→ 回默认视图：23/2；A 21/9；`全部` 选中；`已归档 0`；目标行首；刷新仍 `21:01 · 60 ms`。 |
| `final-12-refreshed.jpeg` / `ui-12-refreshed.txt` | 点顶栏刷新（1094,205）→ 一次 `session/list` + 新 `workspace/follow` 连接：`刷新于 12-18 21:03 · 51 ms`；23/2；A 21/9；`已归档 0`；目标行首；无写；hilog 21:03:38.780 `workspace follow ready archived=0`。 |
| `final-13-after-cold-restart.jpeg` / `ui-13-after-cold-restart.txt` | `aa force-stop` + `aa start` 冷启动：Mission #136 FOREGROUND；`刷新于 12-18 21:03 · 37 ms`；23/2；A 21/9；`已归档 0`；`workspace/follow 已连通`；无横幅/菜单；目标行首；hilog 21:03:47.037 probe ready count=23、21:03:47.163 `workspace follow ready archived=0`。 |

## 5. 边界 / 未做（不得误读为 P1-04 完整通过）

- **P1-03/04/05 完整仍未通过；P1 三框 `[ ]`；P2 六框 `[ ]`；原生仍实验预览、不默认切 native；Web 未改。** 本切片仅 P1-04 的归档/恢复子项通过（有保留，仅切片）。
- 仍为 **cwd 本机降级分组**：`workspace/follow` 的 `items`/`sessionIds` 仅校验，不用于官方项目树/成员顺序；B 组不在截图视口（Host 2/1）。
- `pinnedSessionIds` 已解析入 state 但**未用于 UI**；既有 `置顶` 仍仅本机本次运行偏好（不改 Host）；`unpinSession`/`pinSession`/`insertSessionBefore`/`archiveAllSessions` 未调用、未验证。
- `session/delete` 在 rc.3 不存在 → **删除确认未实现**；归档明确不删会话/消息。
- 待处理/未读、`session/search`、`LazyForEach` 稳定键/分页懒加载、项目创建/重命名/删除/排序/归档项目均未做。
- 错误/不确定/不一致/缺失分支只有纯函数单测；**设备未注入**业务拒绝、断网、畸形响应、回读不一致；设备实际走的是成功路径（archive/unarchive 各一次）。
- 未做浅色/大字体/窄屏/TalkBack/外接键盘/多窗口设备回归；本切片只 440vp 深色单栏模拟器。
- 未把归档状态用于「新会话创建默认 cwd/项目」；归档视图仍显示组头 `新建/置顶/收起` 控件（创建出的 active 会话在已归档视图不可见，未实测；L4）。
- 归档目标是非官方成员的空白 P1-04c 会话；未对官方成员/有消息会话/P2-04a 主会话执行归档（保护主会话），官方成员会同样被接受只是从 Host 全局 `archivedSessionIds` 推断（未写实测）。
- `workspace/follow` 增量帧（`archived`/`pinned`/`upsert` 等）未在真实 Host 上逐一 wire 观察（本切片每次写后重连取 baseline；增量解析仅单测）；`workspace/follow` 其他字段/流特性未全部验证。
- `session/list` 是 23 条全量，归档后仍 23 条（归档不改变 `session/list`）；默认列表由本机 archived 集合过滤。

## 6. 低项 / 披露（lead 自测阶段已识别 + red 复核追加）

- **L1（预检写）**：设备前 Node 预检对同一目标执行 archive + unarchive 各一次（§2）；不在设备证据内，before 快照在预检恢复后；`workspace.json` mtime 由预检更新为 20:57:44.943，内容 sha 仍 `ae59e6da…`。设备证据期间的写只有一次 archive + 一次 unarchive。
- **L2（首构建被拒）**：首构建 `d3ee0b07…` 因 `workspace/follow` args 被双重包装在首次启动即显示回读失败；未发写 RPC、无截图/dump 保留；修后重建最终 HAP `98d7a7ba…`；全部证据来自最终 HAP。`build-first-rejected.txt` 保留首构建记录；候选数实际为 2（非 1）。
- **L3（空已归档视图）**：`已归档 0` 空视图只显示 `已归档 0 个会话 · 0 个项目` + 视图行 + 页脚，无专门空态卡片/返回按钮；可点 `全部` 或 `清除` 返回。恢复成功且清空最后一条时自动回默认列表，正常路径不会停在此空视图；`final-10` 是手动点 `已归档 0` 得到。
- **L4（已归档视图中的组控件）**：已归档视图复用 cwd 组头，仍显示 `新建/置顶/收起`；本机 `置顶` 与 Host `pinnedSessionIds` 无关；若在已归档视图点 `新建`，新会话是 active、在当前已归档池不显示（应出现新建横幅；未设备实测）。未改此行为。
- **L5（回读 present 判定）**：`present = !listLoaded || sessions.some(id)`；归档不刷新 `session/list`（Host 证明行不变），若旧列表恰好缺目标则按 `missing` 处理（保守、不报成功）；设备目标行在 before 列表中，故 `verified`。
- **L6（错误/回读失败未设备注入）**：`rejected`/`uncertain`/`mismatch`/`missing` 仅单测/代码路径，未在设备触发；`retryArchiveReadback` 对 `rejected` 会**显式重发**同一写（需用户再点），对 `uncertain/mismatch/missing` 只重开 `workspace/follow` 读基线、不重发；`failArchiveReadback` 后 `uncertain`。归档/恢复非严格幂等未知：若 Host 对已归档会话再次 archive 返回业务错误，会出现 `rejected`，未实测。
- **L7（workspace/follow 失败）**：连接/解析失败只置 `wsFollowState='error'` 并保留最后已知 `archivedIds`；不会自动重连；需刷新/返回/冷启动或写后回读重开。非回读期失败时归档集合可能显示为旧值但状态行明示 `回读失败（刷新可重试）`；设备已实测初始成功与刷新/冷启动成功，未实测中途断连。
- **L8（B 组不在视口 / 未做滚动）**：13 图/dump 均只显示 A 组；B 2/1 仅 Host 快照与 `workspace/follow` items=2 确认；未滚到 B 截图。
- **L9（其他小项）**：`archiveNoticeCount` state 已赋值但横幅只显示文本/未单独展示；`workspace/follow` 的 `pinnedSessionIds` 解析但不展示；`startWorkspaceFollow` 在 `phase !== 'ready'` 时直接不启动（状态 off）；归档成功横幅的 `查看全部会话` 在恢复后默认视图点击仅清提示并设 `showArchived=false`；这些不影响设备主路径。
- **L10（red R-L1，证据观感）**：`final-09-notice-dismissed.jpeg` 与 `final-11-cleared-all-view.jpeg` **字节完全相同**（sha `1b9c761c3db39958…`，227,779 B；均为默认列表、无横幅）；`final-11` 不能凭像素独立证明“清除”发生了独立跳转，只能结合 `final-10 → final-11` 的序列、dump `Generated`/节点 id 差异与代码（`clearSessionFilters`）说明回到同一默认态。未改图（不改历史证据），在 `ui-evidence-summary.txt` 第 11 步（物理行 21）加注。
- **L11（red R-L5，计数口径边缘）**：`已归档 N` chip 用 `archivedIds.length`，已归档视图摘要 `archivedCount` 用与当前 `session/list` 可见行的交集；若归档集合含已不存在于列表的 ID，二者可能不同。rc.3 无删除、设备目标始终在列表，未触发；沿用“仅当前已加载列表”的搜索/摘要口径。
- **red R-L4（确认回执）**：`parseArchiveValue` 仅严格校验 `{archivedSessionIds:string[]}` 形状，未与 desired 逐项比较；成功完全由 fresh baseline 的 `classifyArchiveReadback === verified` 判定，即使回执数组与预期不一致也会继续回读并在 baseline 不符时 `mismatch`，无 false success。**R-L6**：作者 L1–L9 经 red 核与源码/证据一致，均接受为切片限制；**R-L7**：B 归属已正确为 Host-only，未做项未夸大。

## 7. red 独立复核结果

**red-verifier 只读独立复核（2026-12-18 21:12–21:21 +08；对象 HEAD `0534c82` / feat `bfe3300` / 基线 `2834024`；HAP `98d7a7ba…`）：通过（有保留，仅切片）；未决 must-fix 0 项。** 详 [`red-audit/review.md`](red-audit/review.md)（16 文件：[清单](red-audit/review.md) 见其 §6）与 [`docs/native-acceptance.md` §4M.5](../../../docs/native-acceptance.md)。

- **独立复核**：单测 **143/143**；静态/纯逻辑/证据/Host/runtime/hash 全部 0 FAIL；fresh Host 23 行（A 21/9、B 2/1 仅 Host）与 after 23/23；before/archived/after 23 行 byte-identical；archived `[]→[target]→[]`、pinned `[]`；workspace live 1243 B/`ae59e6da…`，按 archived `[target]` **内存重构**恰为 1301 B/`98a500b5…`（未落盘）；目标 JSONL 490 B/`4997bb46…`/3 帧/5 行/4 事件、主会话 162/18/15/0/123 未动；13 图逐张目视 + 13 dump 程序化一致；全仓泄漏扫描 pass（0 已知秘密命中、0 新增高风险、0 新增用户路径、13 图字节 0 命中；既有基线 acceptance 21/capabilities 1 处不算新增）。历史清单 P1-04c 55/55、P1-03a 52/52、P2-04 48/48、P1-04b 44/44、P2-01 66/66 均一致；作者 manifest 43/43。
- **透明披露判断**：① 设备前 Node 预检 archive+unarchive 各一次 → **披露充分**（before 在恢复后，mtime 20:57:44.943 早于首构建/首证据，未发现未披露写）；② 2 次构建/首构建 `d3ee0b07…` 被拒 → **披露充分**（无写/无证据、旧 HAP 已被覆盖不可字节复核、最终证据全来自最终 HAP）。
- **red 低项（不阻断）**：R-L1 09/11 同图（L10）；R-L2 毫秒为作者记录（§4 注）；R-L3 createdAt/updatedAt 宽松容忍（§1.1 已澄清）；R-L4 回执仅形状校验（L11/R-L4）；R-L5 chip 与可见交集口径边缘（L11）；R-L6 作者 L1–L9 均已核接受；R-L7 B 归属已正确 Host-only、未做项未夸大。
- **产物**：red-audit **16 文件**（unit-tests-red、logic/static/runtime/evidence/hash 各 mjs+txt、leak-audit cjs/json/txt、host-device-check.txt、review.md），已原样纳入收口 manifest；red 未改本 README/源码/作者证据/HAP/manifest。
- **终稿轻量只读复核（red task-25；对象 HEAD `44d5109`；未写任何文件、worktree clean）**：**维持通过（有保留，仅切片）；无新增 must-fix。** 核 `44d5109` 仅 6 files +13/−12、`231f7ba` 24 files +1244/−29（red-audit 16 原样纳入 + 收口文本/manifest）、P1-04d manifest **59/59（43 作者 + 16 red-audit）**、历史 52/48/44/66/55、13 图/13 dump/三份 Host 快照/runtime 等封存、只读 live Host/workspace/JSONL 与终稿一致、R-L1–R-L7 处置准确；并指出 doc-only low NL-1–NL-3（README §8 作者 43 项变更清单漏 `README.md`/`leak-scan.txt`、§3 中 items“严格校验”措辞、反引号/第 11 步行号/`§4M。；`/空行/微回填时间 21:23 vs commit 21:22）→ 已在 final record 前 doc-only 微回填（不改结论/计数/哈希/证据）。

## 8. 收口记录

**2026-12-18 21:22 +08 收口（lead；仅 docs/README/证据文本/leak-scan/manifest/red-audit 原样纳入；无代码/HAP/设备/Host 变更）。** 结论保持 **通过（有保留，仅切片）；未决 must-fix 0 项**；P1-03/04/05 完整仍未通过，P1 三框 `[ ]`、P2 六框 `[ ]`。

- 提交链：基线 `2834024`（P1-04c 终稿）→ feat `bfe3300`（3 files +1279/−32）→ 交付 docs `0534c82`（59 files，含 P1-04d 作者 44 文件与 manifest、P1-04c/P1-03a/P2-04/P1-04b README 后续状态/leak-scan/manifest 同步）→ 收口提交 `231f7ba`（见下项）。
- 收口改动：`README.md` 状态/§1.1/§4 时间证据注/§6 L10–L11/§7/§8；`device-facts.txt` 时间证据注（R-L2）；`ui-evidence-summary.txt` 第 11 步（物理行 21）（R-L1）与 09/11 同图注；`red-audit/` 16 文件**原样**纳入（不修改红队结论）；`leak-scan.cjs/.txt` 重跑；`manifest.txt` 重算 **59 entries = 43 作者 + 16 red-audit**（按工作树字节；red 文件原样）；`docs/native-acceptance.md` §4M.6/§8；`docs/native-capabilities.md` §14 red/收口结论；`docs/native-workspace.md` P1-04d 注 red/收口结论。
- 未改：源码/测试/HAP/设备/Host/13 图/13 dump/JSONL/Host 快照/red-audit 文件内容；历史 P1-03a 52/52、P2-04 48/48、P1-04b 44/44、P2-01 66/66、P1-04c 55/55 清单与历史证据封存（本切片交付 commit 仅同步 README 后续状态/leak-scan/manifest；收口未再改历史目录）；P1-04d 作者 43 项中除 `README.md`、`device-facts.txt`、`ui-evidence-summary.txt`、`leak-scan.txt` 收口增补（重算哈希/重跑）外均不变。
- 收口提交：`231f7ba`（docs(native): close P1 archive review and sync evidence，21:22 +08；微回填 `44d5109`；最终记录见后续记录提交与 `git log`）。
- **终稿轻量复核后的 doc-only 微回填（2026-12-18 21:25 +08）**：按 red task-25 的 NL-1–NL-3 修 README §8 改动清单（补 `README.md`/`leak-scan.txt`）、§3 items 措辞改为“校验关键字段与集合（时间戳宽松，见 §1.1）”、L141 反引号、`第 11 步（物理行 21）`；acceptance P1-04d 行 `§4M。；`→`§4M；`、§4M.6 与 §5 空行、§8 微回填行时间 21:23→21:22；重跑 `leak-scan.cjs`、重算 manifest 仍 **59 = 43 作者 + 16 red-audit**；未改源码/测试/HAP/设备/Host/13 图/13 dump/JSONL/Host 快照/red-audit 文件。最终记录提交见 git log。

> **后续状态（P1-03c，2026-12-18 21:38 +08；仅补充，不改本切片 21:01–21:25 证据/结论）**：P1-03c 在此之后接入 Host 官方项目树/未分组/按项目 workspaceId 新建归属（见 [rtifacts/native/P1-03c/README.md](../P1-03c/README.md)），并在官方树下回归了归档→已归档视图→恢复（目标仍为 session-0eedc011…，一次 archive + 一次 unarchive，均 fresh baseline 回读）。本切片 13 图/13 dump/red-audit 16 文件/59 条清单/23 会话 Host 快照与历史结论保持封存。当前设备/本地 HAP 为 P1-03c 737c3006…/3,439,366 B/21:29:28.857；Host 已变为 24 会话/2 项目（B 3、A 3、未分组 18），archived []、pinned []；新增第 24 个会话 session-814ba92c… 为 P1-03c 在 B 组一次 session/create {workspaceId} 所建（title null/blank true，不可回滚），B sessionIds 前插 [814b…, a296…, 9046…]；P1-04d 的 23 会话 before/archived/after 快照只是历史事实。P1-03c 仍仅切片，P1-03/04/05 完整仍未通过、P1 三框/P2 六框仍 [ ]。

> **后续状态（P1-03d，2026-12-18 22:05 +08；仅补充，不改本切片 21:01–21:25 证据/结论）**：P1-03d 在此之后加入 Host 项目管理（`workspace/create`/`rename`/`insertBefore`/`delete` 注册 + 默认未筛选树空项目组），见 [artifacts/native/P1-03d/README.md](../P1-03d/README.md)；归档/恢复与 `workspace/follow` 归档回读未改，本切片 13 图/13 dump/red-audit 16 文件/59 条清单保持封存。当前 Host 仍为 24 会话/2 项目（B 3、A 3、未分组 18），archived []、pinned []；当前设备/本地 HAP 为 P1-03d `cc36d5eef46cbcf509c2b0301302fc14e81ade429e078905f23c7bfafd2c3b18`/3,604,230 B/22:00:29.221；Host 仍 24 会话 / 2 项目（B 3、A 3、未分组 18），archived `[]`、pinned `[]`；P1-03d 只对新建空临时项目 alpha（`0e71a541…`）做了 create→rename→下移→上移→delete 注册（另一次 invalid-path create 被拒、状态不变），Host 24 行全程 byte-identical，最终恢复 B→A；历史证据/red-audit/历史结论与清单条目数保持封存（仅追加本注、重跑 leak-scan、刷新 manifest hash/生成时间，条目数不变）。
