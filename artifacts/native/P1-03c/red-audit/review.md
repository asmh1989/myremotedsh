# P1-03c 红队独立复核（Host 官方项目树 + 未分组 + 按项目 workspaceId 新建归属）

## 1. 结论

**通过（有保留，仅切片）；未决 must-fix 0 项。** 本结论只覆盖 P1-03 的官方项目树/成员顺序/未分组/同名/本机展开折叠与置顶/按项目 `workspaceId` 新建归属（并回归归档/恢复显示）；**不是 P1-03/04/05 完整通过**，`docs/native-workspace.md` 的 P1 三框与 P2 六框仍为 `[ ]`，原生仍实验预览、不默认 native、Web 未改。

对象：交付 HEAD `668cd66523a5a65a6bb45ae3e24c9c55832479f7`（`docs(native): record P1 project tree slice evidence`，68 files +3846/−24，21:38:32 +08），feat `3f5fdbdd08c5dd12b353b9620b9bd8ee8108f47d`（6 files +736/−17，21:38:28），基线 `bd513723750623063ed6cc16f0b5087fe8f5a085`（P1-04d 终稿）；最终 HAP `737c3006ff1adc7f809a24f8b71b0486a687e77b42314bbdc0baf0d75f6621c9` / 3,439,366 B / mtime 2026-12-18 21:29:28.857 +08。复核全程只读；未操作 UI/设备/Host、未发写 RPC、未改作者代码/证据/HAP/manifest、未 commit；仅写 `artifacts/native/P1-03c/red-audit/` 与 `docs/native-acceptance.md` 的 red 回填。

## 2. 独立核验

### 2.1 提交 / 环境 / 设备 / 单元
- HEAD 链正确：`bd51372`（P1-04d 终稿）→ `3f5fdbd`（feat，6 files +736/−17：`session-project-tree.ts` 新 333 行、测试 232 行/12 测、`session-browser.ts` +3、`session-create.ts` +12/−2、`session-create.test.ts` +11、`NativeWorkspacePage.ets` +145/−15 → 4778 行）→ `668cd66`（docs 68 files）。
- `3f5fdbd..668cd66` 对 `app/`、`tests/` 0 改动；`668cd66` 仅 docs/证据/manifest/leak-scan 与历史 README/leak-scan/manifest 同步；P1-03c 无 `red-audit/`（作者交付态）。
- 本地 HAP 独立 sha256/大小/mtime 与 task/README/hap-facts 完全一致（`737c3006…` / 3,439,366 B / 21:29:28.857 +08）。
- 只读 hdc：`bm dump` 得 `updateTime 1797600584546`（21:29:44.546 +08）、`installTime 1797582584917`（与 P1-04d 一致）、`firstInstallTime 1797501348643`；`aa dump -l` 得 Mission **#137** `com.asmh1989.dshremote` `state #FOREGROUND` / `app state #FOREGROUND`；`date` 为 CST。均与作者记录一致。
- 独立 `node --test tests/unit/*.test.ts`（全部 18 个测试文件）：**156 tests / 156 pass / 0 fail / 0 skipped**（见 `unit-tests-red.txt`）；旧 143 + 新 `session-project-tree` 12 + `session-create` 1。

### 2.2 源码审阅（独立）
- `session-project-tree.ts`：`buildOfficialProjectBrowser` 以 Host `items` 顺序建项目组；成员严格取 `item.sessionIds` 顺序；`orderPinnedFirst` 先按 `pinnedSessionIds` Host 顺序、再按 `sessionIds`（仅已匹配行）；未分组 = 不在任何项目 `sessionIds` 的加载行，按 `updatedAt` 降序（同值 sessionId 升序），本机置顶/Host pin 优先；同名统计按所有 Host items 的 title（空 title 回退 path basename、再回退 `未命名项目`），按小写比较并全组标记 `duplicateName`；跨项目重复成员由 `assigned` 归首项目，未知成员忽略；本地 pin/collapse 以 key 存于 `collapsedProjects`/`pinnedProjects`（`ws:<workspaceId>` 与 `__host_ungrouped__`）；query/status 在成员归属前过滤，`total` 为当前池（活跃或已归档）行数、`matched` 为可见行数，`Host 项目 N`/`未分组` 为可见匹配口径。输入不被原地修改；纯函数无 I/O/RPC。
- `session-browser.ts`：仅给 `SessionBrowserGroup` 加 `workspaceId: string`，旧 `buildSessionBrowser` 全部置 `''`，cwd 行为/排序/计数未改；旧测试与 156 全过。
- `session-create.ts`：`SessionCreateArgs.request` 的 `cwd?`/`workspaceId?` 互斥可选；`buildWorkspaceSessionCreateArgs(id)` 精确返回 `{request:{workspaceId:id}}`（新单测断言无 cwd、无幂等键、顶层唯一键）；旧 `buildSessionCreateArgs(cwd)` 仍精确 `{request:{cwd}}`。
- `NativeWorkspacePage.ets`：`officialTreeActive() = wsFollowState==='ready' && wsItems.length>0`；否则 cwd 降级；`sessionBrowser()` 仅把活跃/已归档池、本地偏好和 `wsItems`/`wsPinnedIds` 传给 helper；`newSessionInGroup` 仅对官方组 `workspaceId.length>0` 调 `buildWorkspaceSessionCreateArgs`，cwd 回退仍 `buildSessionCreateArgs(group.cwd)`；`isNoProject`/空 cwd guard；仅一次 `sdk.call('session/create', …, 15000)`，无自动重试；成功后 `finishCreateReadback` 核对 cwd 并检查 `wsFollow.items` 成员；`handleWorkspaceFollowFrame` 更新 `wsItems/wsPinnedIds/wsTreeRev` 并在 `createPhase==='success'` 且未验证时补记成员（含迟到分支）；`startWorkspaceFollow` 重置 items/pins/rev（重连瞬态回退 cwd，L8）；`projectRenderKey` 含 `wsTreeRev/wsPinnedIds/wsItems.length` 及既有列表/偏好/状态；归档/恢复函数、`workspace/follow` parser、cwd 组键/排序均未被本切片改动。
- 全页 `sdk.call` 仅 create/rename/archive-or-unarchive/prompt/cancel；无新增写 RPC、无自动重试/定时写；新增 import 仅本地 helper/类型；无新依赖/凭据/网络端点；无新 `pinSession`/`unpinSession`/`session/search` 调用。`pinnedSessionIds` 仅本地排序消费，未触发 Host 写。
- 独立逻辑反例/边界检查（`logic-check.mjs`）覆盖：项目与成员顺序、同名跨项目、pinned 优先/顺序/重复/未知、未分组 recency+pin、跨项目重复首项目、未知成员、query/status 前过滤与 total/matched、空 items/无匹配/空池、本地 pin/collapse、归档成员与非成员、输入不可变；并核对 `buildWorkspaceSessionCreateArgs` 精确 JSON。全部通过；结果见 `logic-check.txt`。

### 2.3 证据 / UI / 独立 Host 回读
- **18 张 JPEG 逐张目视 + 19 份 dump 程序化核对**（见 `evidence-check.txt` 与下文）与 `ui-evidence-summary.txt`/README §4 一致；19 步状态链完整，未发现图-文不符或越界声明。
  - 01 官方树基线 23/2/18（B 2/1 先、A 3/1、同名·按路径区分、Host 项目角标、`%TEMP%` 路径、无横幅）；02 A 3 行 + 未分组 18/8、目标 `P1-04c 重命名核对` 首行、无新建；03 搜索 `重命名核对` 键盘态 Host 0 + 未分组 1、`匹配 1 / 23`；04 收键盘后仅未分组 1 行、`分组：Host 项目 + 未分组`。
  - 05 本机置顶 A → A 先且 `已置顶`；06 取消后 B→A；07 未分组目标长按菜单仅 重命名/归档/取消、来源未分组；08 归档确认（一次写+新基线、不删会话）；09 归档后中段滚动（只作序列帧，不单独证明横幅）；10 已归档 1、22 活跃、未分组 17、`已归档并回读 … archived 1 项 · 159 ms`；11 已归档视图 Host 0 + 未分组 1，仅目标行；12 已归档行菜单仅 恢复/取消；13 恢复确认；14 已恢复 `archived 0 项 · 38 ms`、23/2/18、自动回默认；15 B 新建 `已新建并回读… Host 项目成员已回读（103 ms）`、24/2/18、B 3/空对话 2、新会话首行；16 冷重启 24/2/18、B 3 行；17 空对话 `匹配 11 / 24 · Host 项目 2 个 · 未分组 8`（Host 快照独立算得 B 空 2/2、A 2/1、未分组 8/8、总 11；截图可见 B 2/2 与摘要，A 计数在视口下方）；18 本机收起 B（仅组头、`展开`）、A 紧随；`ui-19` dump-only 展开 B 后 24/2/18、B 3/2、新会话首行、按钮回 `收起`。
- 独立读 Host 快照：before 23（B2/A3/未分组18、blank 10、running 0、archived []、pinned []，21:29:42.641）→ after 24（B3/A3/未分组18、blank 11、running 0、archived []、pinned []，21:32:53.637）；`added=[session-814ba92c-3295-46fd-9962-ac26d6ae1fa3]`、`removed=[]`、`changed existing=0`（既有 23 行 JSON 字节一致）；新会话 title null、blank true、running false、agentAvailable true、updatedAt 1797600761919、cwd 为 B 的 `%TEMP%` 夹具路径；B sessionIds 前插 `[814b…, a296…, 9046…]`（旧成员顺序保留），A `[95f8…, 26d5…, f7ef…]` 不变，未分组 18 id 集合不变且不含新会话；archived/pinned 前后均 `[]`。
- 只读 fresh Host：`reference.mjs --list` 24 行、running 0、blank 11；`workspace.json` `global.workspaceIds=[0dc16202…, 74bf1a10…]`（B→A）、`archivedSessionIds=[]`、`pinnedSessionIds=[]`；`tables.workspaces` 中 B 3 成员 `[814b…, a296…, 9046…]`、A 3 成员不变；与 `host-list-after.json` 的 baseline 及 `host-create-readback.json` 一致。**red 只读补齐了作者 L13 未直接读 runtime 的一个观察点（仅只读，不改作者证据/声明）。**
- 只读 JSONL：目标 `session-0eedc011…` 仍 490 B / sha `4997bb46…` / mtime 20:33:06.128（未变；独立解 3 帧 / 5 行 / 4 事件 = header + 3 初始化 + `session/title`）；新会话 `session-814ba92c…` JSONL 351 B / sha `87de3b6b…` / mtime 21:32:42.138（新文件；独立解 2 帧 / 4 行 / 3 个隐藏初始化事件 = header + permission/preset + sandbox/mode + approval/policy，无 user/assistant/title）；P2-04a 主会话历史 92673 B/`e7356a75…` 未变（未重写）。
- 写入披露：设备写 = W1 `workspace/archiveSession`（21:31:40.238 archived=1）+ W2 `workspace/unarchiveSession`（21:32:29.906 archived=0）+ W3 `session/create {request:{workspaceId:0dc16202-…}}`（21:32:41.353 list count=24）；均一次、无预检写、无自动重试；新建不可回滚使 Host 23→24（B 3/A 3/未分组 18），历史 P1-04d 23 会话快照仍为历史；`pinnedSessionIds` 全程 `[]`、本地置顶不是 Host 写；未发现未披露写。`workspace/follow` 仅只读 baseline/upsert；无 `pinSession`、无项目 CRUD、无 `session/search`、无重命名/删除调用。

### 2.4 清单 / 历史封存 / 泄漏
- P1-03c 作者 manifest **49/49** 全项 worktree bytes 匹配（bad=0、uncovered=0、missing=0；red=0，符合交付态）；历史 **P1-03a 52/52、P1-04b 44/44、P1-04c 55/55、P1-04d 59/59、P2-04 48/48、P2-01 66/66** 仍全部 bad=0；`668cd66` 仅同步 P1-03a/P1-04b/P1-04c/P1-04d/P2-04 的 README/leak-scan/manifest（各 3 文件），P2-01 未动，历史 13/12/10/7 图、dump、快照、red-audit、结论未改。P1-03c 18 JPEG + 19 dump 齐全，JPEG 1320×2232。
- 作者 leak-scan：0 high-risk、1 既有 P0-06 baseline；red 独立全仓扫描（含 acceptance/red-audit/18 JPEG 字节/路径，已知值来自当前 runtime 只读，不输出值）见 `leak-audit.txt`；结果 **pass=true**（0 已知值命中、0 新增高风险、0 新增 user-path、18 JPEG 字节 0 命中）。
- P1 三框 `[ ]`、P2 六框 `[ ]` 未动；README §5/§6、acceptance §4N.3/§4N.4 未把切片写成完整；原生仍实验预览、不默认 native、Web 未改。

## 3. 必须修（must-fix）

**无。** 未发现错误验收结论、错误计数/清单、未披露写、证据/图-文矛盾或需重做设备验证的阻断项。

## 4. 低项 / 保留（均不阻断；lead 已披露 L1–L13 经独立复核接受/部分加注）

- **R-L1（无归档中间 Host 原始快照）**：接受作者 L1。只有 before/after 原始 Host 快照；归档中间态由 `ui-10`（22 活跃/已归档1/未分组17/159 ms）、`ui-11`（已归档视图 Host 0+未分组1）、hilog `archived=1`/`archive verified desired=true` 与最终 archived `[]` 交叉证明，**不得声称存在 `host-list-archived.json`**；当前证据链足够但非直接 Host 快照，保留。
- **R-L2（无原始 mux upsert 帧日志 / 成员回读为间接证据）**：接受 L3。横幅 `Host 项目成员已回读（103 ms）` 只在 `wsFollow.items` 已含 B 新 id 时显示；`hilog-key-lines.txt` **无** `membership verified` 行，因此无法区分来自 `finishCreateReadback`（列表回读时状态已含）还是 `handleWorkspaceFollowFrame`（迟到补记）；最终由 Host after 的 B 前插、冷启动 baseline 与 UI 状态共同证明成员关系；未保存原始帧，保留。
- **R-L3（`pinnedSessionIds` 非空仅单测）**：接受 L4。设备全程 `[]`，非空 pin 顺序/去重/未知 id 仅 helper 单测；设备「置顶」是本地项目偏好，不是 Host pin；未接 `pinSession/unpinSession`。
- **R-L4（`origin` 未过滤）**：接受 L5。helper 不排除 subagent/side；当前 24 行 origin 均空/undefined，未触发；后续需补。
- **R-L5（空标题回退在页面路径不可达，措辞可澄清）**：helper 的空 title→path basename→`未命名项目` 有单测（L7），但既有 `session-archive.ts:workspaceFromDto` 要求 `title` 非空，`parseBaseline` 遇空 title item 返回 null → `workspace/follow` 失败并回退 cwd；**页面不会出现「未命名项目」组**。当前 Host 无空标题项目，不改受审 HAP；建议后续 README L7/§5 明确「helper 回退仅直接单测；页面 parser 拒绝空 title item → cwd 降级」，或后续切片放宽。
- **R-L6（计数口径）**：接受 L6/L7。`Host 项目 N` 为当前有匹配行的可见项目组数（搜索/已归档视图可为 0），`未分组` 为匹配行数；`已归档 N` chip 仍为 `archivedIds.length`（P1-04d 既有口径，和 `session/list` 交集可能不同，当前无删除/无缺失）。`ui-03/04/11` 显示 0 与口径一致；`ui-17` 11/24 可由 Host 独立算得（B 2/2、A 2/1、未分组 8/8）。
- **R-L7（证据观感/时间/滚动）**：接受 L10/L11。`ui-09` 为中段滚动序列帧，不能单独证明横幅/摘要；`ui-19` 为 dump-only（无 JPEG）；`ui-02` 首行部分 B 行属滚动；JPEG mtime 为抓屏后转码/复制时间，stage 时间用 dump `Generated`（秒级）与作者控制台记录；`ui-10/15` 毫秒为 UI `Date.now()` 差，不能由 JPEG mtime 复原。仅 440vp 深色单栏、单 Host、24 行全量渲染，无浅色/大字体/横屏/TalkBack/真机/懒加载。
- **R-L8（异常/边界未设备注入 + 成员等待无超时）**：接受 L8/L9。ws 失败/断开/空 items/重连瞬态、未知/重复成员、非空 pinned、running 筛选、归档/新建拒绝/超时/不确定/回读 mismatch/missing、重复点按等仅代码/单测；成员迟到分支仅在收到下一帧时补记，**代码无超时定时器**（一直显示「等待 workspace/follow 项目成员更新」直到新帧/刷新）；设备只走成功路径。未改受审代码，披露保留。
- **R-L9（已归档视图项目组复用旧组头；未分组文案变化）**：接受 L12。`无项目`→`未分组` 在 cwd 降级无目录组也生效；未分组不显示新建；已归档视图项目组仍复用既有组头 新建/置顶/收起（P1-04d 既有 L4，本次已归档视图仅未分组组，无新建，未触发）。
- **R-L10（1 构建 / 1 安装 / 无失败构建）**：接受 README/hap-facts。独立核 HAP mtime 21:29:28.857、设备 updateTime 21:29:44.546（+15.689 s）、installTime 未变、Mission #137 前台；未保留独立构建计数日志，1 次构建/1 次安装依作者记录 + 单 HAP 时间线；未见失败/丢弃 HAP 证据。
- **R-L11（项目标题/路径与运行时状态口径）**：项目路径原始值含本机 `%TEMP%` 真实前缀；UI 用 `sessionDisplayPath` 脱敏为 `%TEMP%`，Host 快照脱敏；red 只读查看 runtime 未写入仓库、未打印凭据/owner URL/完整 deviceId/cwd 原值。`Host 项目` 角标与 `同名 · 按路径区分` 视觉一致。
- **R-L12（文档/文案微项）**：`README §6 L7` 与 §5 对空标题行为需加注（见 R-L5）；`README §0` 写 A 组「3 行」与 UI/`ui-02` 相符；`ui-17` 截图视口仅见 B 2/2 与摘要，A 2/1 由 Host 快照与 helper 计算独立吻合（保留说明，非缺陷）。

## 5. 只读边界与声明

仅用 `git` 元数据/blob、作者证据、当前 HAP 只读 stat/sha、只读 hdc `bm dump`/`aa dump -l`/`date`、只读 fresh `reference.mjs --list`、只读 `workspace.json`/JSONL 哈希、只读快照解析 Host JSONL/workspace.json；未操作 UI，未发任何写 RPC（archive/unarchive/create/rename/prompt/cancel/pin/delete/workspace 写），未重装/删会话/停启 Host，未重跑 build，未 commit；只写 `artifacts/native/P1-03c/red-audit/` 与 `docs/native-acceptance.md` 的 P1-03c 回填。原始 mux upsert 帧、归档中间 Host 快照、原始 dump JSON/PNG 未保留，相关结论依赖作者已披露记录与现有 UI/Host 证据；未读取/输出真实凭据或用户目录。**结论：通过（有保留，仅切片）；未决 must-fix 0；交 lead 收口（§4N.6）并原样纳入 red-audit 文件。**
