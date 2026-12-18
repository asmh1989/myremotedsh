# P1-03c — Host 官方项目树 + 未分组会话 + 按项目 `workspaceId` 新建归属（单切片）

> **状态：lead 自测完成 → red 独立复核通过（有保留，仅切片；未决 must-fix 0 项）→ lead 收口（2026-12-18 21:51 +08；收口提交 `fcdeca9c363ac8fb0f0b9fd5932bbd78b0f15477`）→ red 终稿轻量复核维持通过（task-27）。** 本切片只覆盖 P1-03 的「官方项目树/成员顺序/未分组会话/同名项目/展开折叠与本机置顶/按项目新建归属」子集；**不是 P1-03 完整交付，P1-03/04/05 完整仍未通过，P1 三框 `[ ]`、P2 六框 `[ ]`；原生仍实验预览、不默认切 native；Web 未改。** 基线 HEAD `bd513723750623063ed6cc16f0b5087fe8f5a085`（P1-04d 终稿；worktree clean）；最终 HAP `737c3006…` / 3,439,366 B / 21:29:28.857 +08；设备/证据见 §2/§4；red 结果见 §7，收口见 §8。

## 0. 结论

在真实 Host `http://2.0.1.2:3092` 与 P1-03c 最终 HAP（`737c3006ff1adc7f809a24f8b71b0486a687e77b42314bbdc0baf0d75f6621c9`，3,439,366 B）的 HarmonyOS 模拟器 `dsh_remote_api26` 上，完成了 **`workspace/follow` 官方项目树** 的首个可用切片 + **按项目 `workspaceId` 新建归属**：

- **官方项目树（设备，只读）**：`workspace/follow` baseline ready 且 `items.length > 0` 时，默认列表从 cwd 降级切换为 Host 项目树。Host baseline：`items` 顺序 **B → A**（两个项目都叫 `same-name`，按路径区分），B `workspaceId 0dc16202-…`，A `74bf1a10-…`；成员顺序严格取 `item.sessionIds`：B `[a296…, 9046…]`、A `[95f8…, 26d5…, f7ef…]`；其余 **18** 个会话进入 `未分组会话`（按最近更新，pin 优先），目标 `P1-04c 重命名核对` 在未分组首位。实测截图/dump：`共 23 个会话 · Host 项目 2 个 · 未分组 18`；同名项目带 `同名 · 按路径区分` 与本机可见的 `%TEMP%` 路径；Host 项目带 `Host 项目` 角标；未分组带 `未分组` 角标且**没有「新建」**。
- **未分组/顺序/同名/本地偏好（设备）**：向下滚动可见 A 组（3 行）与 `未分组会话`（18 个 · 空对话 8）；本机 `置顶` A → A 先于 B 且显示 `已置顶`；再次点按取消 → Host 顺序 B→A 恢复；本机 `收起` B → 仅组头（`展开`）且 B 行隐藏，展开恢复（dump-only）；`空对话` 筛选 → `匹配 11 / 24 · Host 项目 2 个 · 未分组 8`（B 2/2、A 2/1、未分组 8）。以上均不写 Host。
- **搜索（设备）**：输入 `重命名核对`（本地过滤，不调用 `session/search`）→ `Host 项目 0 个 + 未分组会话 1 个`、`匹配 1 / 23 · Host 项目 0 个 · 未分组 1`；清除后恢复 23/2/18。清空后无项目匹配的项目组不显示，因此摘要里的「Host 项目 N 个」是**当前有匹配行的可见项目组数**（见 §6 L7）。
- **归档/恢复在官方树下回归（设备，各一次写）**：长按未分组行 → `归档会话` → 确认 → 新 baseline `archivedSessionIds:[target]`；`已归档 1`、`共 22 个活跃会话 · 已归档 1 · Host 项目 2 个 · 未分组 17`；`查看已归档` → `已归档 1 个会话 · Host 项目 0 个 · 未分组 1`（仅未分组组、1 行、无 `新建`）；长按仅 `恢复会话` → 确认 → 新 baseline `archivedSessionIds:[]`；`已恢复并回读：P1-04c 重命名核对（archived 0 项 · 38 ms）`，自动回默认列表 23/2/18。归档不删除会话/消息（`session/list` 行数与既有行在 Host 快照最终仍为 23→24 只多新建行，见 §2）。
- **按项目新建归属（设备，一次写，关键新增）**：在 B 组（`same-name`，路径 `b`）点 `新建` → **一次** `session/create` 请求 `{request:{workspaceId:'0dc16202-9c2b-4968-8b92-f829ab296e62'}}`（仅 `workspaceId`，无 `cwd`、无幂等键、无自动重试）。横幅：`已新建并回读：新会话 · 项目 same-name · cwd %TEMP%\dsh-p0-test\native-p04\b\same-name · Host 项目成员已回读（103 ms）`；`共 24 个会话 · Host 项目 2 个 · 未分组 18`；B `共 3 个会话 · 空对话 2`，新 `新会话`（`session-814ba92c-3295-46fd-9962-ac26d6ae1fa3`，title null、blank true、running false、updatedAt 1797600761919 / 13:32:41.919Z）出现在 B 的 **第一行**。Host after 快照确认：新增 1 行、无删除、既有行 byte-identical；B `sessionIds` 由 `[a296, 9046]` → `[814b, a296, 9046]`（新会话前插，旧成员顺序保持）；A 不变；未分组 18 个 id 集合不变；archived/pinned 仍 `[]`。
- **冷启动持久性（设备）**：`aa force-stop` + `aa start` 后（Mission #137 FOREGROUND）无横幅，`共 24 个会话 · Host 项目 2 个 · 未分组 18`，B 3 行（新会话第一、旧 `新会话` 第二、`P0-04 同名目录 B` 第三），`workspace/follow 已连通`。新成员关系来自真实 Host 持久数据，不是本机缓存。
- **red 独立复核（2026-12-18 21:48 +08）**：**通过（有保留，仅切片）；未决 must-fix 0 项**；独立 156/156、fresh Host 24、before/after added 1/removed 0/changed existing 0、18 图逐张目视 + 19 dump 核对、独立泄漏扫 pass；低项 R-L1–R-L12 均不阻断（§7）。
- **单测/构建**：`node --test tests/unit/*.test.ts` → **156 pass / 0 fail**（旧 143 + 新 `session-project-tree.test.ts` 12 测 + `session-create.test.ts` 新增 1 测）；最终 HAP **只构建 1 次**（`BUILD SUCCESSFUL in 10 s 50 ms`；无失败构建/无被拒 HAP），安装 1 次（updateTime `1797600584546` = 21:29:44.546；installTime 不变）。
- **写调用**：设备端共 **3 次写** = **一次 `workspace/archiveSession` + 一次 `workspace/unarchiveSession` + 一次 `session/create {workspaceId}`**（每次都由单次显式确认/点按触发、无自动重试）；无设备前预检写、无其他 `workspace/*` 写、无 `pinSession/unpinSession`。`session/create` 不可回滚（rc.3 无 `session/delete`），当前 Host 已从 23 会话变为 **24 会话**；P1-04d 的 23 会话快照是历史事实。

## 1. 行为与规则

1. **官方树启用条件**（`officialTreeActive()`）：`wsFollowState === 'ready' && wsItems.length > 0`。`workspace/follow` 未连接/connecting/error 或 items 为空时，`sessionBrowser()` 回退到既有 `buildSessionBrowser(pool, query, filter, collapsedProjects, pinnedProjects)`（cwd 本机降级），行为不变。连接建立时 `startWorkspaceFollow()` 会清空 `wsFollow/wsItems/wsPinnedIds` 并 `wsTreeRev++`，ready 后填充；因此重连期间会短暂显示 cwd 降级，随后切回官方树（设备未截取瞬态；见 §6 L8）。
2. **官方分组**（`buildOfficialProjectBrowser`，新纯模块 `core/sessions/session-project-tree.ts`）：
   - 项目组 key = `ws:<workspaceId>`；name = `item.title`（helper 在空标题时回退 `projectNameOf(path)`，再回退 `未命名项目`；该回退仅直接单测可达——页面路径的既有 `session-archive` `workspaceFromDto` 要求 `title` 非空，空标题 item 会使 baseline invalid 并回退 cwd，见 §6 L7 / red R-L5）；cwd = `item.path`；displayPath = `sessionDisplayPath(item.path)`；`workspaceId = item.workspaceId`。
   - 成员 = `item.sessionIds` 中存在于当前已加载 `session/list` 池（active 或 archived 视图对应池）的行；顺序严格按 `item.sessionIds`，**不按 updatedAt 重排**。不在任何 `sessionIds` 的行进入 `未分组会话`（key `__host_ungrouped__`，`isNoProject:true`，`workspaceId:''`）；未分组先按 Host `pinnedSessionIds` 顺序，再按 `updatedAt` 降序、`sessionId` 升序 tie-break。
   - `pinnedSessionIds` 非空时：**每个组内**（以及未分组）pin 的会话先按 `pinnedSessionIds` 顺序显示，其余保持成员/最近顺序；pin 列表中的未知/非本组/不在池中的 id 忽略；重复 pin 去重。
   - 同名检测：按 **items 标题（大小写不敏感）** 统计项目数量，>1 即 `duplicateName:true`；不受当前筛选/匹配行数影响，也不按会话数或 cwd 判断。全组当前只有一个项目时 `duplicateName:false`。
   - 组顺序：本机 `pinnedProjects` 组优先（本机偏好）→ Host `items` 注册顺序（B→A，**不按 updatedAt 重排**）→ 未分组最后；全是本机 pin 时保持稳定顺序。`collapsedProjects`/`pinnedProjects` 以组 key 存储，仅本次运行内存。
   - 过滤/搜索：先按当前池（active/archived）与 query/status 过滤行，只有有匹配行的组才输出；`matched/running/blank/groupCount` 由输出组求和；`total = 当前池长度`；`emptyAll = total===0`；`hasNoMatch = matched===0 && total>0`；搜索/筛选仍只作用于当前已加载列表（`session/search` 未调用；不搜索消息正文；不单独搜索项目标题——标题通常也出现在 cwd，但它是通过 session 行的 title/cwd/sessionId 匹配的既有语义）。
   - 重复/异常成员数据：同一 `sessionId` 出现在多个项目的 `sessionIds` 时，**按 items 顺序归入第一个项目**（后续项目跳过已分配行，避免 UI 重复行）；未知 id 被忽略；这些分支仅单测覆盖，设备基线无此情况（§6 L11）。
   - 归档视图：仍使用官方 helper（池 = `archivedIds` 对应的行）；已归档的非成员目标显示在 `未分组会话`；没有归档成员的项目不显示。归档集合/排序只来自 `archivedSessionIds`；本机 `置顶` 仍是本机偏好，**不会写 Host `pinnedSessionIds`**。
3. **`SessionBrowserGroup.workspaceId: string`**（`session-browser.ts`）：官方项目组为真实 `workspaceId`；cwd 降级组与未分组为 `''`。旧 `buildSessionBrowser` 仅新增该空字段，其他行为/排序/计数不变（旧单测全过）。页面 `groupingModeLabel()` 在官方 ready 时显示 `项目树：Host 项目 M 个 + 未分组会话 U 个（workspace/follow）`，否则沿用 `按目录分组（cwd 本机降级）`；页头仍标 `搜索/筛选仅作用于当前已加载列表`。
4. **列表头部/组头/页脚文案**：官方组显示 `Host 项目` 角标 + 既有 `同名 · 按路径区分`；未分组显示 `未分组` 角标（原 `无项目` 文案改为 `未分组`，cwd 降级下无目录组也会显示 `未分组`，属文案变化，见 §6 L12）；未分组摘要 `未加入任何 Host 项目 · 按最近更新`；**只有非未分组组显示 `新建`**；`置顶`/`收起`/`展开` 对所有组仍可点（本机）。页脚已更新说明：项目树来源、Host 项目新建走 workspaceId、cwd fallback 仍走 cwd、归档/恢复语义、未分组/置顶优先、以及未做的项目 CRUD/排序/远端置顶/待处理未读/懒加载/删除确认。
5. **摘要口径**：官方模式摘要 = `共 N 个会话 · Host 项目 M 个 · 未分组 U`（默认无归档/无筛选）；有归档时 `共 N 个活跃会话 · 已归档 A · Host 项目 M 个 · 未分组 U`；已归档视图 `已归档 A 个会话 · Host 项目 M 个 · 未分组 U`；有搜索/筛选时 `匹配 X / N · Host 项目 M 个 · 未分组 U`。**M 是当前有匹配行的 Host 项目组数**（不是全部 items 数；见 §6 L7）；U 是未分组的匹配行数。`已归档 N` chip 与归档状态仍用 `archivedIds.length`（既有 P1-04d 口径，未改）。`filterDetailText()` 官方模式追加 `· 分组：Host 项目 + 未分组`，`noMatchMessage()` 追加说明项目归属来自 workspace/follow 的 items/sessionIds。
6. **按项目新建**（`newSessionInGroup(group)`）：
   - 官方项目组（`group.workspaceId.length > 0`）：`buildWorkspaceSessionCreateArgs(workspaceId)` → **精确** `{request:{workspaceId}}`（trim 后唯一键；无 `cwd`/无额外字段/无幂等键）。cwd 降级组沿用 `buildSessionCreateArgs(group.cwd)` → `{request:{cwd}}`（旧形状不变，旧测试保留）。`workspaceId` 与 `cwd` 互斥来自 controller 契约；本切片不在页面同时发送。
   - 未分组组无 `新建` 按钮；`newSessionInGroup` 仍保留 `isNoProject || cwd === ''` 拒绝防御。
   - 点按后进入既有 `createBusy/createPhase` 流程：只发一次 `sdk.call('session/create', args, 15000)`；无自动重试；guard 阻止并发/重复；`pendingCreateWorkspaceId` 记录本次 Host 项目。受理后 `loadSessions()` 走既有 `finishCreateReadback` 验证 `session/list` 中新增 `sessionId` 且 `cwd === expectedCwd`（仍只以 fresh `session/list` 为 cwd 回读判据；`expectedCwd = group.cwd` 即 item.path）。
   - **成员回读**：成功横幅在 `pendingCreateWorkspaceId` 非空时检查当前 `workspace/follow` 状态的 `items` 是否在目标 `workspaceId` 的 `sessionIds` 中包含该新 id；若已包含 → 追加 ` · Host 项目成员已回读`；若尚未到达 → ` · 等待 workspace/follow 项目成员更新`（不谎称成员已读）。`handleWorkspaceFollowFrame` 每次应用帧后更新 `wsItems/wsPinnedIds/wsTreeRev`，并在 `createPhase==='success'` 且未验证时，如果新帧包含该成员则补记为 ` · Host 项目成员已回读`。设备实测 103 ms 横幅即为 `Host 项目成员已回读`；不记录原始 mux 帧日志，见 §6 L3。
   - 新会话出现依赖真实 `workspace/follow` 状态（创建后 Host `attachSession` 把新 id 前插到该项目 `sessionIds`，connection 的 upsert/重连 baseline 驱动）；`startWorkspaceFollow()` 在 create 流程中**不会**主动重开（避免打断已有订阅/归档回读）；若增量丢失，需刷新/冷启动取 baseline 才能看到成员（错误分支仅单测/代码，未设备注入）。
   - 不改 `session/create` 的响应解析/失败分类/cwd 校验/`openCreatedSession` 既有逻辑；错误、拒绝、不确定分支未设备注入（§6 L9）。
7. **archive/restore 与官方树**：沿用 P1-04d 的状态机与文案，未改写入语义/确认对话框/回读判定；唯一变化是 `sessionBrowser()` 在官方模式下用官方 helper 处理 active/archived 池，仍然要求 fresh baseline 才报告成功。设备按 `归档→已归档视图→恢复→新建` 顺序走通（§4）。
8. **`workspace/follow` 状态更新**：`handleWorkspaceFollowFrame()` 在既有 `wsFollow=applied.state; archivedIds=…; wsFollowState='ready'` 之外，同步 `wsItems=items.slice()`、`wsPinnedIds=pinnedSessionIds.slice()`、`wsTreeRev++`；`projectRenderKey` 纳入 `wsTreeRev/wsPinnedIds/wsItems.length` 以触发重算。`onWorkspaceFollowFailure` 未改：状态 error、保留最后已知 archivedIds，官方树因非 ready 自动回退 cwd（未自动重连）。
9. **范围不变**：未实现/未调用 `workspace/create|rename|delete|insertBefore|initializeDefault`、`pinSession|unpinSession`、`archiveAllSessions`、`workspace/insertSessionBefore` 等；无项目 CRUD、无项目/会话拖拽排序、无最近列表/设置/底部连接详情、无 `session/search`、无分页懒加载/稳定键、无待处理/未读、无删除确认（rc.3 无 `session/delete`）；未默认切 native；Web 未改。

## 2. 提交 / 构建 / 设备绑定

| 项 | 值 |
|---|---|
| 基线 HEAD（切片前） | `bd513723750623063ed6cc16f0b5087fe8f5a085`（P1-04d 终稿；worktree clean） |
| 本切片提交 | 见 §8 收口回填（feat + docs/red 收口后） |
| **最终 HAP** | `app/entry/build/default/outputs/default/entry-default-unsigned.hap` · **3,439,366 B** · mtime **2026-12-18 21:29:28.857 +08** · SHA-256 **`737c3006ff1adc7f809a24f8b71b0486a687e77b42314bbdc0baf0d75f6621c9`** |
| 构建历史 | **1 次**：`BUILD SUCCESSFUL in 10 s 50 ms`（33 tasks，17 executed/16 up-to-date）；`build.txt`；无失败/被弃构建；告警为既有已知集合，无新增模块告警。 |
| 设备安装 | `hdc -t 127.0.0.1:5555 install -r <HAP>` 成功；`bm dump` `updateTime 1797600584546` = **2026-12-18 21:29:44.546 +08**；`installTime 1797582584917` 不变；`firstInstallTime 1797501348643`；此后只 force-stop/start（`~21:33:03` 冷启动，Mission #137 FOREGROUND），无重装。 |
| 设备 | `dsh_remote_api26` / `127.0.0.1:5555` / HarmonyOS 7.0.0 / API 26 / 1320×2232 物理像素 / VirtualWidth 440, VirtualHeight 744 / 深色单栏手机布局。 |
| Host / runtime | `http://2.0.1.2:3092`；runtime `%TEMP%\dsh-native-p04`；Host 未停/未启/未重装；当前 **24 会话 / 2 项目**（B 3、A 3、未分组 18）、archived `[]`、pinned `[]`。 |
| 单测 | `node --test tests/unit/*.test.ts` → **156 pass / 0 fail**（旧 143 + `session-project-tree.test.ts` 12 + `session-create.test.ts` 新增 1；`unit-tests.txt`）。 |

### 起始 Host 状态（before；`host-list-before.json`，21:29:42.641 +08 抓取，脱敏）
23 会话；workspace `items` 2（B：`0dc16202-9c2b-4968-8b92-f829ab296e62`，`same-name`，`sessionIds [session-a2962f22-…, session-9046f7db-…]`；A：`74bf1a10-0c11-4a26-9ed1-4f6b95305bac`，`same-name`，`sessionIds [session-95f8fb94-…, session-26d59014-…, session-f7ef31a0-…]`；顺序 B→A）；`archivedSessionIds: []`、`pinnedSessionIds: []`；未分组 18；目标 `P1-04c 重命名核对`（`session-0eedc011-2f71-421d-880d-a47817f1bb04`）不在任何 `sessionIds`；23 行 `origin` 均为空。B 显示第一行 `新会话`（session-a296…，title null）然后 `P0-04 同名目录 B`（9046…）。

### Host 回读 after（`host-list-after.json`，21:32:53.637 +08 抓取）
24 会话；B 3 成员 `[814ba92c…, a296…, 9046…]`，A 3 成员不变；未分组 18（id 集合与 before 相同，含目标）；archived `[]`、pinned `[]`；新增行仅 `session-814ba92c-3295-46fd-9962-ac26d6ae1fa3`（title null/blank true/running false/cwd `%TEMP%\dsh-p0-test\native-p04\b\same-name`/updatedAt 1797600761919）；`changedExistingSessionIds: []`（既有 23 行 JSON 完全一致）；无 deleted。详见 `host-create-readback.json`。
**注意**：归档中间态没有抓原始 Host 快照（`host-list-archived.json` 不存在）；中间态由 `ui-10`/`ui-11` dump + `hilog-key-lines.txt` + 最终 `host-list-after.json` 的 archived `[]` 证明（§6 L1）。

### 设备写与回读（撮要）
- **W1 归档**（`~21:31:40`；hilog `21:31:40.238 workspace follow ready: items=2 archived=1` / `archive verified: desired=true archivedCount=1`）：`确认归档`（516,1954）→ 一次 `workspace/archiveSession {request:{sessionId:session-0eedc011…}}` + 重开 `workspace/follow` 新基线；`ui-10` `已归档并回读：P1-04c 重命名核对（archived 1 项 · 159 ms）`，`已归档 1`；`共 22 个活跃会话 · 已归档 1 · Host 项目 2 个 · 未分组 17`。
- **W2 恢复**（`~21:32:29`；hilog `21:32:29.906 archived=0` / `archive verified: desired=false archivedCount=0`）：`确认恢复` → 一次 `workspace/unarchiveSession {request:{sessionId:session-0eedc011…}}` + 新基线；`ui-14` `（archived 0 项 · 38 ms）`，`共 23 个会话 · Host 项目 2 个 · 未分组 18`。
- **W3 新建**（`~21:32:41`；hilog `21:32:41.353 create verified: cwd matched; list count=24`）：B 组 `新建` → 一次 `session/create {request:{workspaceId:0dc16202-9c2b-4968-8b92-f829ab296e62}}`；`ui-15` 横幅 `Host 项目成员已回读（103 ms）`；`共 24`，B `共 3 个会话 · 空对话 2`；Host after 确认新会话前插 B。
- **只读/本地动作**：`session/list`/`workspace/follow` 初始基线、归档/恢复 fresh baseline 与冷启动基线读取；本机搜索、`全部/空对话` 过滤、项目本机 `置顶`/取消、`收起`/`展开`。**本切片未点顶栏刷新**（刷新复用既有代码路径，未单独设备验证；见 §5/§6 L8）。**无预检写、无自动重试、无 pinSession/unpinSession、无 rename/delete**。
- 完整时间线/命令/边界见 `device-facts.txt`、`ui-evidence-summary.txt`、`hilog-key-lines.txt`、`host-create-readback.json`。

## 3. 变更文件

| 文件 | 变更 |
|---|---|
| `app/entry/src/main/ets/core/sessions/session-project-tree.ts`（新，**333 行**纯 TS） | 导出 `HOST_PROJECT_KEY_PREFIX/HOST_UNGROUPED_KEY/HOST_UNGROUPED_NAME/HOST_UNGROUPED_PATH/HOST_PROJECT_NAME_FALLBACK/officialProjectKey/isHostProjectGroupKey/buildOfficialProjectBrowser`；实现 Host items 顺序、`sessionIds` 成员顺序、全局首项目去重、pinned-session 优先、未分组 recency/pin、同名按 items 标题、搜索/状态筛选、本机组 pin/collapse、组计数与 total/matched/hasNoMatch；纯函数无 I/O/RPC。 |
| `app/entry/src/main/ets/core/sessions/session-browser.ts`（**+3/−0**，349 行） | `SessionBrowserGroup` 新增 `readonly workspaceId: string`；旧 `buildSessionBrowser` 组创建时置 `workspaceId:''`；cwd 行为/排序/计数不变。 |
| `app/entry/src/main/ets/core/sessions/session-create.ts`（**+12/−2**，99 行） | `SessionCreateArgs.request` 的 `cwd`/`workspaceId` 改为互斥可选键；保留 `buildSessionCreateArgs(cwd)` 旧形状；新增 `buildWorkspaceSessionCreateArgs(workspaceId)` → `{request:{workspaceId}}`。 |
| `app/entry/src/main/ets/workspace/NativeWorkspacePage.ets`（**+145/−15**，4648→4778 行） | 导入官方树 helper + workspace create args/类型；新增 `@State wsItems/wsPinnedIds/wsTreeRev/createdMembershipVerified` 与 `private pendingCreateWorkspaceId`；`sessionBrowser()` 官方/回退分支 + `officialTreeActive/groupingModeLabel/hostProjectGroupCount/ungroupedMatchedCount`；`listSummaryText/filterDetailText/noMatchMessage/projectRenderKey` 适配；组头 `Host 项目`/`未分组` 角标、新建按钮 accessibility/页脚；`newSessionInGroup` 按 `workspaceId` 或 `cwd` 选请求并记录 pending；`finishCreateReadback` 成员回读后缀；`handleWorkspaceFollowFrame` 同步 items/pins/rev 与 create 成员补记；`startWorkspaceFollow` 重置 items/pins/rev。 |
| `tests/unit/session-project-tree.test.ts`（新，**232 行 / 12 测**） | key helpers；Host 顺序 + 同名；sessionIds 成员 vs cwd + 未分组 recency；本机 pin/collapse；pinned-session 优先/顺序/重复/未知；搜索/无匹配；status 筛选计数；空输入/无 items/无匹配；未知成员与跨项目重复首项目归属；归档池未分组；空标题回退；输入不可变/返回新数组。 |
| `tests/unit/session-create.test.ts`（**+11**，98 行） | 新增 `buildWorkspaceSessionCreateArgs` 精确形状测试（唯一键 workspaceId、无 cwd）；旧 cwd 精确形状测试保持通过。 |
| **未改** | `EntryAbility.ets`、`ConversationView.ets`、`composer.ts`、`session-archive.ts`、`session-rename.ts`、`stream.ts`、`NativeMuxClient.ets`、`mux.ts`、依赖/凭据/Web 产物；旧 `buildSessionBrowser` 语义不变（只加空字段）。 |
| 证据 | `artifacts/native/P1-03c/`：18 JPEG + 19 dump（ui-19 dump-only）、`host-list-before.json`、`host-list-after.json`、`host-create-readback.json`、`build.txt`、`unit-tests.txt`、`hilog-key-lines.txt`、`hap-facts.txt`、`device-facts.txt`、`ui-evidence-summary.txt`、`leak-scan.cjs/.txt`、`manifest.txt`，以及 red-audit（待 red 复核后原样纳入）。 |

## 4. 设备实测（18 图 + 19 dump；详见 `ui-evidence-summary.txt`）

> 时间 = `ui-*.txt` `Generated`/作者控制台采集时间（+08，秒级）；JPEG 为抓屏后转码，目录中 JPEG mtime 是转码/复制时间，不是采集时间。全部 1320×2232。图为 `final-NN-描述.jpeg`，dump 为 `ui-NN-描述.txt`。

| 图 / dump | 实测（关键） |
|---|---|
| `final-01-official-tree-baseline` (21:29:53) | 官方树基线：`Host 项目 2 个 + 未分组会话 18 个`；`共 23 个会话 · Host 项目 2 个 · 未分组 18`；B 2/1、A 3/1；`已归档 0`；`workspace/follow 已连通`；B 行 `新会话`、`P0-04 同名目录 B`；同名+`Host 项目` 角标。 |
| `final-02-project-a-and-ungrouped` (21:30:15) | 滚动：A 3 行 `P0-04 只读工具会话`/`多轮会话（4 轮）`/`空对话（未发消息）`；`未分组会话` 18/8、`未加入任何 Host 项目 · 按最近更新`；目标 `P1-04c 重命名核对` 首行；无 `新建`。 |
| `final-03-search-query-keyboard` (21:30:48) | 输入 `重命名核对`；`Host 项目 0 个 + 未分组会话 1 个`；`匹配 1 / 23`（键盘遮挡列表）。 |
| `final-04-search-ungrouped-result` (21:30:56) | 收键盘：仅 `未分组会话` 1 行；`分组：Host 项目 + 未分组`；无项目组/无 `新建`。 |
| `final-05-project-a-pinned-local` (21:31:04) | 清除后本机 `置顶` A：A 第一且 `已置顶`；B 第二；23/2/18 不变（本机偏好，无 Host 写）。 |
| `final-06-project-order-restored` (21:31:10) | 取消 A 本机置顶：B 第一、A 第二（Host items 顺序恢复）；23/2/18。 |
| `final-07-menu-ungrouped-row` (21:31:30) | 长按未分组目标：`会话操作`；来源 `未分组会话 · %TEMP%…\a\same-name`；`重命名会话`/`归档会话`/`取消`。 |
| `final-08-archive-confirm` (21:31:36) | 归档确认弹窗；只改 archivedSessionIds、不删会话/消息；一次写+fresh baseline、不自动重试；`确认归档`/`取消`；未发 RPC。 |
| `final-09-post-archive-midscroll` (21:31:45) | 归档后列表处于中段滚动（B 2/1、A 3/1、未分组头露出一部分）；横幅/摘要在此帧之上不可读；仅作序列帧。 |
| `final-10-archive-success-counts` (21:32:06) | 滚回顶部：`已归档 1`；`已归档并回读 …（archived 1 项 · 159 ms）`；`查看已归档`；`共 22 个活跃会话 · 已归档 1 · Host 项目 2 个 · 未分组 17`；目标不在活跃列表。 |
| `final-11-archived-view-ungrouped` (21:32:12) | 点 `查看已归档`：`已归档 1 个会话 · Host 项目 0 个 · 未分组 1`；仅 `未分组会话` 1 行目标；`视图：已归档 … · 分组：Host 项目 + 未分组`。 |
| `final-12-archived-restore-menu` (21:32:20) | 长按已归档行：仅 `恢复会话` + `取消`（无重命名/归档）；来源未分组。 |
| `final-13-restore-confirm` (21:32:25) | 恢复确认弹窗；只从归档集移除、不删会话/消息；一次写+新基线；`确认恢复`/`取消`；未发 RPC。 |
| `final-14-restore-success` (21:32:35) | `已恢复并回读 …（archived 0 项 · 38 ms）`；`已归档 0`；`共 23 个会话 · Host 项目 2 个 · 未分组 18`；自动回默认列表。 |
| `final-15-create-in-host-project-b` (21:32:46) | `会话已新建`；`已新建并回读：新会话 · 项目 same-name · cwd %TEMP%…\b\same-name · Host 项目成员已回读（103 ms）`；`共 24`；B `共 3 个会话 · 空对话 2`；新 `新会话` 在 B 首行。 |
| `final-16-cold-restart-persisted` (21:33:09) | 强停冷启动：24/2/18；B 3 行（新会话首、旧 新会话 次、P0-04 同名目录 B 第三）；无横幅；刷新 21:33 · 34 ms；`workspace/follow 已连通`。 |
| `final-17-blank-filter-counts` (21:34:22) | `空对话`：`匹配 11 / 24 · Host 项目 2 个 · 未分组 8`；B 2/2；状态筛选文案带 `分组：Host 项目 + 未分组`。 |
| `final-18-project-b-collapsed-local` (21:34:29) | `全部` 后本机 `收起` B：B 仅组头（`展开`，共 3/空对话 2），A 紧随（3/1）；24/2/18。 |
| `ui-19-expanded-restored.txt`（dump-only，21:34:36） | 本机 `展开` B 后：24/2/18；B 3/空对话 2；新 `新会话` 首行；按钮回 `收起`。无对应 JPEG。 |

## 5. 边界 / 未做（不得误读为 P1-03/04/05 完整通过）

- **P1-03/04/05 完整仍未通过；P1 三框 `[ ]`；P2 六框 `[ ]`；原生仍实验预览、不默认切 native；Web 未改。** 本切片仅 P1-03 的官方项目树/未分组子集 + 按项目新建归属 + 回归归档/恢复。
- **不是 P1-03 完整**：项目创建/重命名/删除/insertBefore、最近会话列表、设置、底部连接详情、项目/会话拖拽手动排序、远端项目置顶/会话 `pinSession`/`unpinSession`、归档项目、`session/search`、分页懒加载/稳定键、待处理/未读、删除确认均未做。P1-04 完整（删除确认等）与 P1-05 完整（设置/主题等）仍未做/未通过。
- **`pinnedSessionIds` 非空排序仅单测**：设备全程 `pinnedSessionIds: []`；helper 的 pin 优先/顺序/去重/未知忽略有单测；**设备未观察非空 pin 排序**，未接入 `pinSession`/`unpinSession` 动作。设备上的 `置顶` 是**本机项目置顶偏好**（内存，仅本次运行），不是 Host pin；06/16 冷启动后恢复 B 第一。
- **`origin` 未过滤**：helper 不排除 `origin` 为 `subagent`/`side` 的会话；设备当前 23/24 行 `origin` 全为空/undefined（无此 fixture），因此未触发；未来如有 subagent/side 行会按普通会话显示/进入未分组，待后续切片。
- **空标题回退仅 helper 直接单测可达（red R-L5）**：页面路径既有 `workspaceFromDto` 要求 `title` 非空，空标题 item 使 `workspace/follow` baseline invalid → 回退 cwd；因此「未命名项目」组在页面路径不可达；当前 Host 无此 fixture，不改受审 HAP；后续可澄清或放宽 parser。
- **无官方 Host 归档中间快照**：仅在 before/after 抓了 Host 原始只读快照；归档中间态由设备 dump 10/11、hilog、最终 archived `[]` 证明（§6 L1）。
- **错误/边界未设备注入**：ws follow 失败/断开/空 items/重连瞬态、`items` 未知成员/重复成员、项目无成员、项目标题空、非空 pinned、搜索无匹配（只单元/代码）、状态 running 筛选（只单测）、归档失败/不确定、新建拒绝/超时/成员迟到、重复点按，均未在设备触发；设备实际走成功路径。`session/create` 失败/拒绝/不确定分支沿用既有页面逻辑，未改/未注入。
- **未做浅色/大字体/横屏/宽屏/TalkBack/外接键盘/多窗口回归**；仅 440vp 深色单栏模拟器。未做真机/签名。
- **设备只 1 个 Host/1 组 fixture**；同名项目只 A/B 两个，均为 `same-name`；无同名超过 2 个、无空项目/无成员项目/无重复路径项目。
- **项目成员关系以 `workspace.sessionIds` 为准，不是仅按 cwd 字符串分组**；但 `session/list` 行仍是全量快照，搜索/筛选只作用于已加载列表，不做 `session/search`。
- **新建后成员回读**：横幅的 `Host 项目成员已回读` 只在当前 `workspace/follow` 状态（含 upsert）已含目标项目新 id 时显示；设备 103 ms 到达并显示。**未保存原始 mux upsert 帧日志**，成员关系最终由 Host after 快照的 B `sessionIds` 前插与冷启动 baseline 证实；迟到分支仅代码/单测（未设备注入）。
- **`session/create` 不可回滚**：新增第 24 个会话留在 Host；不删会话/消息。历史 P1-04d 23 会话/归档前后快照仍为历史证据，不追改；后续切片基线需按 24 会话（B3/A3/未分组18）理解。
- **同名前缀/文案变化**：未分组 `未分组` 角标（替代旧 `无项目`）也出现在 cwd 降级无目录组；官方 helper 在 items 为空时不会被页面调用（页面回退 cwd）。`Host 项目 N` 是可见匹配组数而非总 items 数（§6 L7）。
- 未做后端/数据写入修复（归档不改 JSONL、不 session/delete）；Host 未停/未重启；未读真实用户数据；所有证据脱敏为 `%TEMP%`。

## 6. 低项 / 披露（lead 自测阶段识别，待 red 复核追加）

- **L1（无 Host 归档中间原始快照）**：只抓 `host-list-before.json`（21:29:42.641）与 `host-list-after.json`（21:32:53.637）；归档中间态没有 `host-list-archived.json`。中间态证据 = `ui-10` `已归档 1 / 22 活跃 / 未分组 17` + `已归档并回读 archived 1 项 · 159 ms`、`ui-11` 已归档视图 `Host 项目 0 + 未分组 1`、hilog `archived=1` + `archive verified desired=true`，以及恢复后 `archived=0`、最终 Host 快照 `archivedSessionIds: []`。原始 Host 归档集合未在中间时刻用 Node 只读抓取；不得声称有 `host-list-archived.json`。
- **L2（设备写 3 次 & 不可回滚新建）**：本切片设备写 = W1 archive + W2 unarchive + W3 create，共 3 次；无预检写。W3 新增会话不可回滚（rc.3 无 session/delete）；最终 Host 24 会话（B3/A3/未分组18）。新建目标 B 的 `workspaceId 0dc16202-…`，非 A；只在 B 做一次。归档/恢复目标仍是 P1-04c 非成员空白会话 `session-0eedc011…`，不是新建会话、不是 P2-04a 主会话；未对官方成员/有消息会话执行归档。
- **L3（upsert 无原始帧日志）**：W3 后页面 `Host 项目成员已回读（103 ms）` 来自 `workspace/follow` 状态已包含新成员（并由 `finishCreateReadback` 或 `handleWorkspaceFollowFrame` 补记）；未保存原始 mux 帧；`hilog-key-lines.txt` 亦无 `membership verified` 行，无法区分来源是 `finishCreateReadback` 还是 `handleWorkspaceFollowFrame`。`workspace/follow` 成员增量行为由设备结果、Host after 快照与纯单测间接证明，未逐帧抓包。
- **L4（pinnedSessionIds 未设备观察非空）**：设备 `pinnedSessionIds` 始终 `[]`；非空 pin 顺序只在 `session-project-tree.test.ts` 单测；`pinSession`/`unpinSession` 未接入、未调用；本机 `置顶` 为项目偏好（非 Host 写）。
- **L5（origin 未过滤）**：如 §5；当前所有行 origin 空/undefined，无 subagent/side fixture；helper 未做过滤，未来需补。
- **L6（`Host 项目` 计数口径 / 搜索/筛选）**：官方摘要 `Host 项目 N 个` 只统计**当前有匹配行的项目组**；`ui-03/04`（搜索 `重命名核对` → Host 项目 0）、`ui-11/12/13`（已归档仅未分组 → Host 项目 0）如此显示，未把空项目算入；页头 `项目树：Host 项目 M 个 + 未分组会话 U 个` 同口径。`未分组 U` 为匹配行数。`已归档 N` chip 仍是 `archivedIds.length`（P1-04d 既有口径，和 `session/list` 交集可能不同；当前无删除/无缺失）。搜索不搜索项目标题本身（只按 session 行 title/cwd/sessionId），不调用 `session/search`。
- **L7（排序/去重边缘仅单测）**：重复成员同一 id 跨项目 → 首项目归属，后续跳过（`unknown member ids ignored; session in two projects only first` 单测）；未知 id 忽略；helper 空标题回退路径 basename、再回退 `未命名项目`（页面路径因既有 parser 要求 title 非空而不可达，见 §5/§6 及 red R-L5）；`items` 为空时页面回退 cwd；无成员项目不显示/不计数。设备基线无重复/未知/空标题/空项目 fixture，未触发。
- **L8（重连瞬态 / 错误回退）**：`startWorkspaceFollow()` 重置 `wsItems/wsPinnedIds` → connecting 期间页面短暂回退 cwd；归档/恢复 fresh baseline 重连期间同样可能短暂回退，设备未抓取该瞬态（截图均为 ready 后）。ws follow 失败/断开/空 items 时回退 cwd 是代码路径；未设备注入失败，未验证降级 UI 细节；`onWorkspaceFollowFailure` 保留 archivedIds 的既有行为未改。
- **L9（新建/归档/恢复异常分支未设备注入；成员等待无超时）**：`session/create` 业务拒绝/超时/不确定/响应畸形/回读 cwd mismatch/missing/成员迟迟不到达，仅既有代码/部分新分支（成员等待后缀）未注入；设备成功路径。新建成员等待文案为 ` · 等待 workspace/follow 项目成员更新`；**代码无超时定时器**，会一直显示等待直到收到新帧/刷新；未验证超时/失败后的最终状态与重试（不自动重试）。
- **L10（证据观感/时间）**：`final-09` 是归档后中段滚动帧，不能单凭它证明横幅/摘要，需看 `final-10/11`；`ui-19` 是 dump-only（展开 B 后无 JPEG），最终展开布局与 `final-16` 相同（仅冷启动后/实验前）；截图/转码时间差见 `device-facts.txt`。`ui-02` 首行只露部分 B 行属滚动正常。`final-17` 视口只直接显示 B 2/2 与摘要；A 2/1 与未分组 8/8 由 Host 快照和 helper 计算独立吻合（red `logic-check` 重放），非截图像素直接可见。
- **L11（仅 440vp 深色单栏模拟器 / 单 Host）**：无浅色/大字体/横屏/宽屏/平板/TalkBack/外接键盘/多窗口/真机；无性能/懒加载数据。未做 `LazyForEach`；24 行全量渲染。
- **L12（未分组文案/无新建）**：`无项目` → `未分组` 文案在 cwd 降级无目录组也生效；未分组不显示 `新建`（`isNoProject || cwd===''` 防御仍保留）；未分组行菜单来源显示 `未分组会话`，可重命名/归档/恢复（归档视图仅恢复）。已归档视图项目组仍复用既有组头 `新建/置顶/收起`（P1-04d 既有 L4；本切片未改；本次归档视图只有未分组组，无 `新建`）。
- **L13（`session/list` 仍全量 24 行）**：新建后 `session/list` 24 行、未分组集合 18 个 id 不变；未按 origin 过滤、未分页；`workspace.json`/JSONL 原始文件未在本切片直接哈希读取（Host 快照 + UI 足够；不声称 runtime/JSONL 未变细节；既有 P1-04d 已证归档不改 JSONL）——本切片未直接读 `workspace.json` 字节，仅用 Host baseline `workspaceFollowBaseline` 证明成员/集合。
- **red 低项 R-L1–R-L12（均不阻断；处置/加注）**：R-L1↔L1（无归档中间 Host 快照）；R-L2↔L3（并补 hilog 无 `membership verified` 行）；R-L3↔L4（pinned 非空仅单测）；R-L4↔L5（origin 未过滤）；**R-L5→本切片 L7/§5/§1.2 澄清**（空标题 helper 回退仅直接单测，页面 parser 要求 title 非空→cwd 降级；不改受审 HAP）；R-L6↔L6（计数口径）；R-L7↔L10（ui-09 序列帧/ui-19 dump-only/时间口径/`ui-17` 视口说明）；R-L8↔L9（并补成员等待无超时）；R-L9↔L12（旧组头/未分组文案）；R-L10 1 构建/1 安装（作者记录+单 HAP 时间线）；R-L11 原路径仅只读未入库/未打印；R-L12 文档微项（`ui-17` 视口已加注）。均为文档澄清/既有披露，已接受，无代码/HAP 改动。

## 7. red 独立复核结果

**red-verifier 只读独立复核（2026-12-18 21:39–21:48 +08；对象 HEAD `668cd66523a5a65a6bb45ae3e24c9c55832479f7` / feat `3f5fdbdd08c5dd12b353b9620b9bd8ee8108f47d` / 基线 `bd51372` / HAP `737c3006…`）：通过（有保留，仅切片）；未决 must-fix 0 项。** 详 [`red-audit/review.md`](red-audit/review.md)（16 文件；结论 §1/低项 §4）与 [`docs/native-acceptance.md`](../../../docs/native-acceptance.md) §4N.5。

- **独立复核**：单测 **156/156**（18 测试文件）；HAP sha/大小/mtime 与 hdc updateTime 21:29:44.546 / installTime 不变 / Mission #137 一致；static/logic/evidence/runtime/hash 检查全过（18 JPEG 逐张目视、19 dump 程序化核对、18 图 0 重复；真实 Host-after 重放 blank 11/24：B 2/2、A 2/1、未分组 8/8）；fresh Host 24（B3/A3/未分组18、blank 11、running 0）、archived/pinned `[]`；before 23→after 24 added 1 / removed 0 / changed existing 0；B 前插、A 不变、未分组 18 集合不变；目标 JSONL 490 B/`4997bb46…`/3 帧 5 行 4 事件未变，新会话 JSONL 351 B/`87de3b6b…`/2 帧 4 行/3 隐藏初始化事件，P2-04a 主会话 `e7356a75…` 未变。
- **披露充分性独立裁定：充分**：设备写 3 次（archive 21:31:40.238 / unarchive 21:32:29.906 / create 21:32:41.353），无预检写、无自动重试、无未披露写；新建不可回滚 23→24 已披露；无归档中间 Host 快照、无原始 upsert 帧、pinned 非空仅单测、origin 未过滤、成员等待无超时等均判披露充分/可接受。
- **低项（不阻断，详 `review.md` §4 / acceptance §4N.5）**：R-L1 无归档中间 Host 快照；R-L2 hilog 无 `membership verified` 行、无原始 upsert 帧；R-L3 pinned 非空仅单测；R-L4 origin 未过滤；**R-L5 空标题 helper 回退在页面路径不可达（已在本 README §1.2/§5/§6 L7 澄清）**；R-L6 计数口径；R-L7 ui-09/ui-19/时间/`ui-17` 视口；R-L8 成员等待无超时（已在 L9 补注）；R-L9 旧组头/未分组文案；R-L10 1 构建/1 安装；R-L11 原路径只读未入库；R-L12 文档微项。
- **产物**：`red-audit/` **16 文件** = review.md、unit-tests-red.txt、hash/static/logic/runtime/evidence 各 mjs+txt（10）、leak-audit.cjs/.json/.txt（3）、host-device-check.txt；已由 lead 收口原样纳入（未改 red 文件），P1-03c manifest 收口 **65 entries = 49 作者 + 16 red-audit**。red 未改源码/测试/README/manifest/作者证据/HAP。
- **终稿轻量只读复核（red task-27，2026-12-18 21:54 +08；对象 HEAD `fcdeca9c363ac8fb0f0b9fd5932bbd78b0f15477`；未写任何文件、worktree clean）**：**维持通过（有保留，仅切片）；无新增 must-fix。** 核 `fcdeca9` 24 files +1508/−30、manifest **65/65 = 49 作者 + 16 red-audit**、red 16 文件原样未改、历史目录/P2-01/18 图 19 dump/快照封存、低项加注（R-L5/L3/L9/ui-17/未点顶栏刷新）准确；只读 fresh Host 24、HAP 仍 `737c3006…`。低项 N-L1 收口时间 21:52→21:51:26 已在本 final record 统一；N-L2 收口 SHA/终稿结论已回填；N-L3 `red-audit/leak-audit.cjs:339` EOF 空行保留 red 原样（仅空白、不阻断）。

## 8. 收口记录

**2026-12-18 21:51 +08 收口（lead；仅 docs/README/证据文本/leak-scan/manifest/red-audit 原样纳入；无代码/HAP/设备/Host 变更）。** 结论保持 **通过（有保留，仅切片）；未决 must-fix 0 项**；P1-03/04/05 完整仍未通过，P1 三框 `[ ]`、P2 六框 `[ ]`。

- 提交链：基线 `bd51372`（P1-04d 终稿）→ feat `3f5fdbd`（6 files +736/−17）→ 交付 docs `668cd66`（68 files，含 P1-03c 作者 49 文件 + manifest、5 个历史目录 README/leak-scan/manifest 后续状态、docs 三份、P1-03c README 等）→ 收口提交 **`fcdeca9c363ac8fb0f0b9fd5932bbd78b0f15477`**（`docs(native): close P1 project tree review and sync evidence`，21:51:26 +08；24 files +1508/−30）→ final record（仅 docs/README/manifest/leak-scan 回填收口 SHA 与 task-27 结果；提交见 `git log`）。
- 收口改动：`README.md`（状态/§0 red 摘要/§1.2 空标题注/§2 去除未做刷新措辞/§5 R-L5 注/§6 L3/L7/L9/L10 + red 低项处置/§7/§8）；`device-facts.txt`（去除 refresh 措辞并注明未点顶栏刷新）；`ui-evidence-summary.txt`（步骤 17 视口注）；`red-audit/` **16 文件原样纳入**（不改 red 结论）；`leak-scan.cjs/.txt` 重跑（作者范围，red-audit 由 red 独立全仓覆盖）；`manifest.txt` 重算 **65 = 49 作者 + 16 red-audit**；`docs/native-acceptance.md` §4N.6/§4N 标题/top 收口/§8、`docs/native-capabilities.md` §15、`docs/native-workspace.md` P1-03c 注状态回填。
- 未改：源码/测试/HAP/设备/Host/18 图/19 dump/Host 快照/red-audit 文件内容/历史 P1-03a 52/52、P1-04b 44/44、P1-04c 55/55、P1-04d 59/59、P2-04 48/48、P2-01 66/66；历史目录自 `668cd66` 后未再改；red-audit 未改字节。
- 收口提交：`fcdeca9c363ac8fb0f0b9fd5932bbd78b0f15477`（`docs(native): close P1 project tree review and sync evidence`；21:51:26 +08）；其后 red task-27 只读终稿轻量复核维持通过、无新增 must-fix（N-L1/N-L2 已由 final record 回填，N-L3 的 red EOF 空行原样保留）；final record 提交见 `git log`。

> **后续状态（P1-03d，2026-12-18 22:05 +08；仅补充，不改本切片 21:29–21:51 证据/结论）**：P1-03d 在此之后基于本切片官方项目树加入 Host 项目管理（`workspace/create` 注册已存在目录；`workspace/rename`；`workspace/insertBefore` 项目上移/下移；`workspace/delete` 只删除注册）与默认未筛选树空项目组展示（搜索/状态筛选/已归档仍隐藏空组），见 [artifacts/native/P1-03d/README.md](../P1-03d/README.md)。本切片 18 图/19 dump/red-audit 16 文件/65 条清单（49 作者 + 16 red 原样）与历史结论保持封存。当前设备/本地 HAP 为 P1-03d `cc36d5eef46cbcf509c2b0301302fc14e81ade429e078905f23c7bfafd2c3b18`/3,604,230 B/22:00:29.221；Host 仍 24 会话 / 2 项目（B 3、A 3、未分组 18），archived `[]`、pinned `[]`；P1-03d 只对新建空临时项目 alpha（`0e71a541…`）做了 create→rename→下移→上移→delete 注册（另一次 invalid-path create 被拒、状态不变），Host 24 行全程 byte-identical，最终恢复 B→A；历史证据/red-audit/历史结论与清单条目数保持封存（仅追加本注、重跑 leak-scan、刷新 manifest hash/生成时间，条目数不变）。 当前 Host 仍为 P1-03c 交付后的 24 会话/2 项目（B 3、A 3、未分组 18、archived []、pinned []），未新增会话；P1-03d 的 alpha 空项目已删除注册、fixture 目录仍在。
