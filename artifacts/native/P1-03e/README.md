# P1-03e/04e — 「最近会话」本机视图：最近更新排序 + origin 过滤 + 稳定键本机分页（单切片）

> **状态：red 独立复核（2026-12-18 23:03 +08，red-verifier，只读）通过（有保留，仅切片；未决 must-fix 0；R-L1–R-L6 低项/保留项）→ lead 收口完成（2026-12-18 23:06 +08；§4P.6；收口提交 `fae260ce…`）→ red task-31 终稿轻量只读复核（23:08 +08）维持通过（有保留，仅切片；未决 must-fix 0；无新增 must-fix；N-L1/N-L2 doc-only 已在本终稿记录修正）→ final record 2026-12-18 23:09 +08；不计完成。**

## 0. 结论（lead 自测 + red 独立复核 + lead 收口；通过（有保留，仅切片））

- **本切片做了什么**：在原生会话列表页加入「项目树 / 最近」本机视图切换。`最近` 视图把当前已加载的普通会话按 `updatedAt` 降序平铺（同一时间按 `sessionId` 升序；Host `pinnedSessionIds` 优先），按 Web 侧栏规则排除 `origin=subagent/side`，并以**每页 10 条**做本机分页：首屏 10 条，显式点「加载更多」每次 +10 条（24 → 10 → 20 → 24），行使用稳定 `sessionId` key；搜索/状态筛选/已归档视图与项目树共用同一套本机规则并在变化时把分页重置到第一页。**不调用 `session/search`、不做服务端分页、不写 Host、不新增任何 RPC。**
- **red 独立复核（23:03 +08，只读；对象 HEAD `a64ad30` / feat `0a80201` / 基线 `085aa8a`；red-audit 15 文件）**：**通过（有保留，仅切片）；未决 must-fix 0 项**。独立 188/188 单测（20 文件）、逻辑 51/51、静态 25/25、证据 56/56、Host 11/11、15 JPEG 逐张目视 + 15 dump；host-after == P1-03d host-before、0 app 写 RPC；red leak pass；R-L1–R-L6 低项（见 §6 L14–L16 与 §7）；接受 L1–L13 并保留 P1-03d MF-1 等限制。**lead 收口**：R-L2–R-L4/R-L6 文档更正、R-L1/R-L5 明示为 L14/L15（不修代码/HAP）；red-audit 15 原样纳入，**收口 manifest 56 = 41 作者 + 15 red**。
- **设备实测（build-3 HAP，440vp 深色单栏，24 会话 / Host 2 项目 / 未分组 18）**：项目树 → 最近（`已显示 10/24 · 还有 14`）→ 加载更多（`20/24 · 还有 4`）→ 再加载（`24/24 · 已全部显示`，按钮消失）→ 搜索 `P0-04`（`匹配 4/24` · 已显示 4/4；ui-07 视口仅捕获前 2 行，后 2 行身份由 host-after 数据 + 本机规则确定，见 §6 L16）→ 清空搜索 + `空对话` 筛选（`匹配 11/24`，10/11 → 加载 1 条 → 11/11）→ 搜索不存在文本（无匹配文案）→ 已归档 0（空态）→ 长按最近行（共享会话操作菜单，显示所属项目；关闭未选择，无写）→ 回项目树（24/2/18 恢复）→ 再进最近（分页重置 10/24）。共 **15 张 1320×2232 JPEG + 15 份可读 dump**。
- **测试**：`node --test tests/unit/*.test.ts` → **188 pass / 0 fail / 20 测试文件**（旧 175 + 新 `session-recent.test.ts` 13 测）。纯模块 `core/sessions/session-recent.ts` 199 行；页面 `NativeWorkspacePage.ets` +364/−4（5898→6258 行）。
- **构建/安装**：**3 次成功构建、0 失败、3 次安装**（每次构建各安装一次；build 1/2 为已披露的 UI 迭代，**全部保留证据仅绑定 build 3**）：build 1 `182efd7e…`（3,668,351 B / 22:35:59.306），build 2 `3ad1590f…`（3,666,405 B / 22:38:51.217），build 3 最终 `3caa97a863100c11cd592b9cf408135c3369ddb66a503e16f58a648d3993d443` / **3,666,636 B** / mtime **22:43:24.316 +08**；build 3 安装 updateTime 1797605007576 = **22:43:27.576 +08**；installTime/firstInstallTime 不变；Mission **#165** FOREGROUND。
- **Host 只读核对**：`host-after.json` 22:47:26.799 +08 vs `P1-03d/host-before.json` 22:00:41.697 +08：24 行 JSON 完全相同、2 项目 B→A、成员 3+3、标题 same-name、未分组 18、archived/pinned `[]` 全部保持；`host-readonly-check.txt` **13/13 PASS**。**本切片 app 写账 = 0 次 workspace/session 写 RPC**；设备操作全部本机（切换/滚动/本机加载/本机搜索筛选/空归档视图/长按菜单打开后关闭）。
- **证据**：15 JPEG + 15 dump + `host-after.json` + `host-readonly-check.cjs/.txt` + `device-facts.txt` + `hap-facts.txt` + `build.txt` + `ui-evidence-summary.txt` + `unit-tests.txt` + `README.md` + `leak-scan.cjs/.txt` + `manifest.txt`（**收口 manifest 56 = 41 作者 + 15 red-audit**；清单数见 §8/§9）。
- **切片边界（不称完整项通过）**：P1-03 剩余（主机标识/连接详情/设置/远端项目置顶/手动排序等）、P1-04 剩余（待处理/未读/删除确认/服务端分页/搜索等）、P1-05 完整回归、P2-04 完整 Composer 仍未做；P1 三框 `[ ]`、P2 六框 `[ ]`；原生仍实验预览、不默认 native；Web 未改。**P1-03d 的 MF-1（0 Host 项目时 app 内无法注册首个项目）仍是未修限制，本切片未触碰、不称已修复。**

## 1. 行为与规则

### 1.1 视图切换（本机偏好）
- 页面头部新增两个 chip：`session-view-tree`（项目树）与 `session-view-recent`（最近），位于搜索框上方；默认 `sessionViewMode='tree'`，**不持久化**、不写 Host。切换时 `setSessionViewMode` 只改本机状态并调用 `resetRecentPaging()`（回到 10）。
- 两视图共享同一搜索框、状态筛选 chip（全部/运行中/空对话）、已归档视图、文件列表快照与刷新（`session/list`）；已归档视图打开时两视图都只看归档池。
- 最近视图头部摘要为 `最近 · 共 24 个会话 · 已显示 10/24 · 还有 14`（搜索时 `匹配 M / 24`）；`group-mode-label` 改为 `最近视图：最近更新倒序（本机）· 置顶优先 · 已排除 subagent/side · 每页 10 条 · 搜索/筛选仅作用于当前已加载列表`；`filterDetailText` 增加 `视图：最近` 与排除计数。
- 设备实测：01 项目树基线 → 02 切最近 → 14 回项目树 → 15 再进最近（重置 10/24）。

### 1.2 最近排序（纯逻辑 `session-recent.ts`）
- `buildRecentBrowser(sessions, query, filter, pinnedSessionIds, pageSize, visibleLimit)`：
  1. 排除 `isSidebarHiddenOrigin(origin)`（trim → 小写后 `subagent` / `side`；其他 origin 保留）；`excludedOriginCount` 记录排除数；`total` 为排除后池大小。
  2. 应用 `sessionMatchesStatus`（all/running/blank）与 `sessionMatchesQuery`（标题/目录/会话 ID，沿用 `session-browser` 本机搜索；不搜索消息正文）。
  3. 置顶：按 `pinnedSessionIds` 顺序前置匹配行（去重、忽略不匹配/不存在 id），其余按 `updatedAt` 降序、同时间 `sessionId` 升序；`pinnedCount` 记录。
  4. 输入只读、返回新数组；重复调用/输入顺序无关（单测覆盖）。
- 与 Web rc.3 对齐：`WorkspaceBrowser` 的「最近更新」=`orderByRecency`（`updatedAt` 降序、id 升序），「单列表」`deriveFlat` 置顶优先、排除 `origin=subagent/side`（`sessionVisible`）。**已知口径差**：① Web 仅显示 current blank，本 app 现有列表显示全部 blank 行（11 条），最近视图沿用 app 行为（见 §6 L4）；② 本切片不服务端排序/分页，`updatedAt` 是 `session/list` 的值（`max(createdAt,lastPromptAt)`，不是事件实时时间）；③ 置顶仅按 Host `pinnedSessionIds`，无 `pinSession` 写。
- 设备：24 行 `updatedAt` 全唯一（24/24），顺序由 `updatedAt` 决定；`P0-04` 4 行顺序 22:24:00.266 / 22:23:58.245 / 22:23:56.201 / 22:23:49.960；`sessionId` 升序 tie-break 仅由单测/合成验证（设备未触发）；设备 pinned 为空、origin 全空（见 §6 L2/L3）。

### 1.3 origin 过滤（项目树与最近共用）
- 页面 `rawSessionPool()` 取当前 active/archived 池；`treeBrowser()` 用 `filterSidebarSessions(pool)` 后再喂官方树 / cwd 降级构建器；`recentBrowser()` 把原始池交给 `buildRecentBrowser`（内部过滤并统计排除数）。因此 **项目树（官方树与 cwd 降级）与最近视图都排除 `origin=subagent/side`**，对齐 Web 侧栏 `sessionVisible`。
- `sessionBrowser()` 在最近模式下返回 tree groups（供最近行解析 owner group）但 total/matched/running/blank/hasNoMatch/emptyAll 取最近视图；树模式完全不变。
- 单位测试覆盖：`subagent`、`side`、大小写/空白、其他 origin（`fork`）保留、全部 hidden 时 `emptyAll=true` 且 `hasNoMatch=false`、pinned hidden id 被忽略、计数/筛选/搜索在排除后计算。**设备无 hidden-origin 行**（24 行 origin 均为空串），所以仅单测+静态，不声称设备验证（§6 L2）。

### 1.4 本机分页（稳定键；每页 10）
- `RECENT_PAGE_SIZE = 10`；`@State recentVisibleLimit` 默认 10；`buildRecentBrowser` 返回 `rows`（全部匹配的有序行）与 `visibleRows = rows.slice(0, clamp(visibleLimit, matched, pageSize))`、`visibleLimit/pageSize/hasMore/remaining/hasNoMatch/emptyAll`（`clampRecentVisibleLimit`：下限一页、上限 matched/ceiling；非法 pageSize/limit 回退 10，单测覆盖）。
- 页面：`loadMoreRecent()` 仅在 `hasMore` 时 `recentVisibleLimit = visibleLimit + 10`；渲染 `ForEach(visibleRows, …, key = item.sessionId)`（稳定键），行 `.id('recent-row-' + item.sessionId)`，分页状态文本 `.id('recent-paging')`，加载按钮 `.id('recent-load-more')`。
- 重置：搜索输入变化（`onSessionQueryChange`）、状态筛选 `setSessionFilter`、已归档切换 `toggleArchivedView`、清除筛选 `clearSessionFilters`、视图切换 `setSessionViewMode` 均 `recentVisibleLimit=10`；加载列表刷新不清空分页上限（若数据减少按 matched 自然收紧；`hasMore` 重算）。**分页只在本机内存，不持久化、不写 Host。**
- 设备：10 → 点一次 → 20 → 再点 → 24/24 且按钮消失；空对话筛选 10/11 → 加载 1 → 11/11；搜索/清除/归档/切视图均复位 10（设备 07/08/12/15 证据）；每次加载只点一次按钮，无自动/循环加载。
- **不是服务端分页**：仍是一次 `session/list` 全量加载 24 行后本机切片；不调用 `session/search`；`加载更多` 只展开已加载快照，不触发新 RPC（§6 L1）。

### 1.5 搜索 / 筛选 / 已归档 / 无匹配
- 搜索仍只作用于已加载列表的标题/目录/会话 ID（不搜正文）；最近视图沿用 `sessionMatchesQuery`（大小写不敏感、trim）；空 blank 行的标题不参与标题匹配但 cwd/id 可匹配（沿用现有 helper，单测覆盖）。
- 筛选：`全部 / 运行中 / 空对话`；`空对话 11` 在设备上实测：11 行全部带空对话标记（跨 same-name 与未分组）；`运行中` 设备 0 行（匹配为 0 时走无匹配文案；本切片设备未单独截 `运行中` 空态，单测覆盖 filter）。
- 已归档 `0`：最近 + 已归档 → `没有匹配的会话` + `当前没有可显示的已归档会话（已排除 subagent/side 0 个）；归档状态来自 workspace/follow 基线，归档不会删除会话或消息。`（设备 12）；`新项目` 在已归档视图禁用（沿用既有规则）。
- 无匹配搜索 `no-such-xyz`：`没有匹配的会话` + `最近视图中没有符合…；搜索/筛选仅作用于当前已加载的 24 个会话，已排除 subagent/side 0 个。` + 清除按钮（设备 11）。
- `sessionBrowser()` 的 recent 包装令 `hasNoMatch = recent.hasNoMatch || (recent.emptyAll && sessions.length > 0)`，`emptyAll = recent.emptyAll`；全部为 hidden-origin 时走「没有匹配的会话」卡片 + origin 解释文案 + 「清除搜索与筛选」按钮（无筛选可清、点了无效；仅静态/单测，无设备行；见 §6 L15）。树的既有空/无匹配逻辑不变（只是池先过滤 origin；设备无 hidden 行，无可见差异）。

### 1.6 最近行行为与无障碍
- 最近行沿用树的标题/运行中/空对话/冷会话徽标与状态；副标题为 `更新 HH:mm · 所属项目或未分组会话 · shortSessionId`（`shortSessionId` 为前 18 字符 + `…`，见 §6 L5）；`›` 指向。
- 行点按走 `openHistory(item)`（与树相同守卫：有弹层/忙态时不响应）；长按 500 ms 走 `openSessionMenu(item, this.recentOwnerGroup(item))`——owner group 从 `treeBrowser().groups` 按 sessionId 查找（官方树：Host 项目组或未分组；cwd 降级：cwd 组；兜底 `__recent_fallback__`「最近会话」）。设备 13 长按首行 `新会话`，菜单显示 `same-name · %TEMP%\dsh-p0-test\native-p04\b\same-name`、`Session ID：session-814ba92c-3…`、重命名/归档/取消，关闭后无变化。
- 行的 `accessibilityText` 包含完整 sessionId、项目名、更新时间、状态与「点按查看对话…长按打开…」；`recent-load-more` 有 `加载更多最近会话，已显示 … 条，剩余 … 条`；切换 chip 有选中态与无障碍说明。**最近行点按打开历史未在设备上点击**（只做了长按菜单打开/关闭）；同一 handler 在树视图已由前序切片验证（§6 L10）。
- 会话操作菜单底部文案已随本机分页更正：`…待处理/未读、服务端分页/搜索仍为后续 P1-04 完整项（最近视图已提供本机每页 10 条分页）。`（build 2 遗留的「分页懒加载仍为后续」已修正，故重建 build 3；见 build.txt）。

## 2. 改动（仅 3 个源码/测试文件；docs/证据随后单独提交）

| 文件 | 变化 |
|---|---|
| `app/entry/src/main/ets/core/sessions/session-recent.ts` | 新增 199 行：`RECENT_PAGE_SIZE`、`isSidebarHiddenOrigin`、`filterSidebarSessions`、`RecentBrowserView`、`normalizeRecentPageSize`、`clampRecentVisibleLimit`、`buildRecentBrowser`（排序/置顶/排除/搜索/筛选/本机分页/计数/空态） |
| `tests/unit/session-recent.test.ts` | 新增 250 行 / 13 测：排序 tie-break、置顶顺序/去重/匹配集、origin 大小写/全部隐藏、查询/筛选/计数、24 行 10→20→24 稳定前缀、分页夹取/非法参数、无匹配、空快照、空白行、确定性与输入顺序无关 |
| `app/entry/src/main/ets/workspace/NativeWorkspacePage.ets` | +364/−4（5898→6258）：import、`sessionViewMode`/`recentVisibleLimit` 状态、`rawSessionPool`/`treeBrowser`/`recentBrowser`/`recentOwnerGroup`/`recentPagingText`/`recentLoadMoreLabel`/`sessionBrowser` 包装、`setSessionViewMode`/`loadMoreRecent`/`resetRecentPaging`、摘要/筛选/无匹配文案、视图 chip、`RecentSessionList` builder、树/最近包裹与脚注、origin 过滤与菜单脚注修正 |
| `docs/native-acceptance.md`、`docs/native-capabilities.md`、`docs/native-workspace.md` | docs/证据提交回填（尚未提交；届时另计） |

未改：`session-browser.ts`、`session-project-tree.ts`、`session-create.ts`、`workspace-admin.ts`、其他既有测试、HAP 以外的任何 app 资源、Web、Host 配置/运行时、P1-03d 历史证据目录（只读其 `host-before.json` 作对照）。

## 3. 测试 / 构建 / 设备

- 单测：`node --test tests/unit/*.test.ts` → **188 pass / 0 fail**（20 文件；旧 175 + 13）；输出见 `unit-tests.txt`。
- 构建：3 次成功、0 失败；build 1/2 迭代原因与事实见 `build.txt`；最终 build 3 `BUILD SUCCESSFUL in 10 s 945 ms`、33 tasks（17 executed / 16 up-to-date）、warning 仅既有集（无新重复 id）；HAP facts 见 `hap-facts.txt`。
- 安装：3 次（每 build 一次，公开披露）；最终 updateTime **1797605007576 = 22:43:27.576 +08**；installTime/firstInstallTime 不变；HAP mtime→updateTime Δ **3.260 s**；Mission #165 FOREGROUND；设备 HarmonyOS 7.0.0 / API 26、1320×2232、440×744vp、深色单栏。
- 设备截图 15 张、dump 15 份；全部来自 build 3；`ui-evidence-summary.txt` 逐张说明；`final-*.jpeg` 与 `ui-*.txt` 对应关系见 §5。
- 时序/来源限制：`刷新于 … · 19 ms / 60 ms` 是 UI `Date.now` 列表读取耗时，不是 RPC 时延；`ui-*.txt` 的 Generated 为采集日志秒级时间；JPEG mtime 为复制时间；dump 转换隐藏了 `[0,0][0,0]` 的不可见节点（滚动时 App 把离屏 header 节点置零），不是数据丢失。

## 4. Host 只读核对与本切片写账

- 设备流程全部为 **本机只读**：切换视图、滚动、本机加载更多、本机搜索/筛选/已归档空视图、长按菜单打开→关闭；**没有**点重命名/归档，仅点 `session-menu-close` 关闭菜单；没有发送、没有打开会话、没有新建/删除项目、没有归档/置顶写。**app RPC 写 = 0**（无 `workspace/*`、`session/create`、`session/rename`、`session/prompt`、`session/archive*`、`pin*`）。
- `host-after.json`（22:47:26.799 +08）由只读 helper 通过 `session/list` + `workspace/follow` 获取；与 `artifacts/native/P1-03d/host-before.json`（22:00:41.697 +08）比较：24 行 JSON 完全相同（含 11 空对话、0 运行中、数组顺序）、2 项目 B→A/3+3/same-name、未分组 18、archived `[]`、pinned `[]`——13/13 PASS（`host-readonly-check.txt`）。
- 说明：readonly helper 的官方配对可能像 P1-03d 记录的那样向 credentials ledger 追加记录；这不属于 session/workspace 数据，也不是 app UI 发起的写。Host 进程未停/未重启/未重装；runtime `%TEMP%\dsh-native-p04` 未变。
- 本切片未执行 `workspace/*` 或 `session/*` 变更；P1-03d 的 6 次写账及其证据保持历史不变。

## 5. 证据文件与对应关系

- 15 张 JPEG（全 1320×2232、互异）：`final-01-baseline-tree.jpeg`、`final-02-recent-first-page.jpeg`、`final-03-recent-page10-bottom.jpeg`、`final-04-recent-page20-bottom.jpeg`、`final-05-recent-all24-bottom.jpeg`、`final-06-recent-all24-top.jpeg`、`final-07-recent-search-p0-04.jpeg`、`final-08-recent-blank-top.jpeg`、`final-09-recent-blank-bottom.jpeg`、`final-10-recent-blank-complete.jpeg`、`final-11-recent-no-match.jpeg`、`final-12-recent-archived-empty.jpeg`、`final-13-recent-row-menu.jpeg`、`final-14-tree-return.jpeg`、`final-15-recent-reentry.jpeg`。
- 15 份可读 dump：`ui-01-baseline-tree.txt` … `ui-15-recent-reentry.txt`（对应编号；详见 `ui-evidence-summary.txt`）。
- `host-after.json`、`host-readonly-check.cjs` / `.txt`、`device-facts.txt`、`hap-facts.txt`、`build.txt`、`unit-tests.txt`、`ui-evidence-summary.txt`、`README.md`、`leak-scan.cjs` / `.txt`、`manifest.txt`。
- red-audit：由 red-verifier 独立写入 `red-audit/` **15 文件**，原样纳入收口 manifest（不修改 red 字节）；结果见 §7/§8；**收口 manifest 56 = 41 作者 + 15 red**。

## 6. 限制与披露（L1–L13 作者初始；L14–L16 收口补充，对应 red R-L1/R-L5/R-L6；red R-L1–R-L6 详 §7）

- **L1 不是服务端分页/搜索**：一次 `session/list` 全量（24）后本机切片；`加载更多` 只展开已加载快照，不发 RPC；不调用 `session/search`、不搜消息正文；服务端分页/搜索仍是 P1-04 后续。
- **L2 origin 过滤仅单测/静态**：24 行 origin 全为 `''`，设备上 `已排除 subagent/side 0 个`；`subagent`/`side` 行没有在设备实测；排除逻辑（含大小写/trim/other origin/all-hidden）仅单测 + red 逻辑复核。项目树也过滤，但设备无 hidden 行，树的行为差异未设备可见。
- **L3 置顶排序仅单测**：Host `pinnedSessionIds=[]`，设备提示 `置顶优先（Host pinnedSessionIds 0 个）`；非空置顶只由 2 个单测覆盖，未在设备验证；无 `pinSession` 写。
- **L4 空对话行全显示**：本 app 现有列表显示全部 11 个空对话行（不是 Web 的仅 current blank）；最近视图沿用并披露；搜索/筛选/分页计数按 11 计入；未改变既有行为。
- **L5 最近行显示短 ID**：副标题用 `shortSessionId`（前 18 字符 + `…`，`session-create.ts:97–98`），避免窄行只显示省略号；完整 ID 保留在行 `.id`、dump、`accessibilityText` 与操作菜单（菜单也显示 shortSessionId），搜索仍可匹配完整 ID；树视图仍显示完整 ID。
- **L6 最近 = `updatedAt`，不是事件实时活跃时间**：`session/list` 的 `updatedAt = max(createdAt,lastPromptAt)`（既有契约，回复不会改它）；本切片未消费 events/control 时间；排序语义按 Web `orderByRecency` 的 `updatedAt`。
- **L7 cwd 降级/0 项目路径未设备实测**：设备上 `workspace/follow` ready 且 2 项目，走官方树；`workspace/follow` 未 ready 时最近视图仍用 `session/list` 本机池 + `recentOwnerGroup` 的 cwd/兜底组，仅单测模块 + 静态；0 Host 项目（follow ready 但 items=[]）时最近视图工作，但**P1-03d 的 MF-1（`新项目` 禁用、不能注册首个项目）仍在，未修**。
- **L8 非空已归档 + 最近未设备实测**：Host 已归档 0；只实测了归档空态（设备 12）；非空已归档的最近排序/置顶/分页仅单测与静态；pinned fronting 对 archived 池未特殊排除（若 archived 且 pinned，会前置）——当前 Host pinned 为空，未触发。
- **L9 搜索/输入实测限 ASCII**：设备搜索 `P0-04`、`no-such-xyz`；中文/IME 组词输入未单独实测（复用 P1-03a 的搜索 helper 与输入框，单测覆盖 trim/大小写/中文标题由既有 helper 处理）；输入法键盘仅用于键入 ASCII 后 Back 收起。
- **L10 最近行点按打开历史未实际点**：仅长按菜单并关闭；`openHistory` 在最近行与树行使用同一方法与守卫，树路径由前序切片验证；若 red 要求，可下一切片补一个打开/返回观察（只读历史可能写 restore marker，需另评）。
- **L11 3 次构建/3 次安装**：build 1/2 是已披露的 UI 迭代（副标题省略问题；菜单脚注/脚注 origin 文案），均已安装测试但证据全部重采于 build 3；无旧 HAP 保留；不能只引用 1 次安装。
- **L12 其他某切片/全局限制未变**：P1-03d MF-1 0 项目入口限制、R-L13–R-L17、P1-03 其余、P1-04/P1-05/P2-04 完整未做；P1/P2 框均未勾；原生仍实验预览、不默认 native；Web 未改；未做 `session/search`、待处理/未读、删除确认、服务端分页。
- **L13 证据采集方式**：CUA Emulator 访问本轮未获批准/超时，改用 hdc `uitest`/`snapshot_display`/`dumpLayout` CLI（非 CUA）；dump 为可读转换（保留文本/ID/边界/可选 enabled/clickable），原始 JSON 未入库；截图由设备 `snapshot_display` 直接写 JPEG；没有原始 RPC/mux 帧日志。

- **L14（R-L1；稳定键 ForEach 未带修订盐；静态风险，未设备复现）**：`RecentSessionList` 直接 `ForEach(visibleRows, key=item.sessionId)`，无 `listVersion`/`wsTreeRev` 盐；P1-03a 已在本页实测 ArkUI `ForEach` 在 key 不变时子项不刷新（树组因此用 `projectRenderKey`）。本切片设备只验证菜单打开→关闭、切换/重进，未验证同 sessionId 内容变化：从最近行**重命名成功**（标题改变）、刷新后 title/updatedAt/blank 改变、workspace 项目改名影响 owner 标签——按既有观察可能显示旧行内容。**未设备复现，未计未决 must-fix；本切片不修代码/HAP；下一片应把 revision 纳入 key 或换 `@Observed`/`LazyForEach` 并设备复验**；在此之前不称“最近行重命名/刷新同键更新已验证”。
- **L15（R-L5；全 hidden-origin 的 UX 标题，仅静态/单测）**：纯 builder 全 hidden 时 `emptyAll=true/hasNoMatch=false`，页面包装 `hasNoMatch = recent.hasNoMatch || (recent.emptyAll && sessions.length>0)` → 全 hidden 走「没有匹配的会话」卡片 + origin 解释 + 「清除搜索与筛选」按钮（无筛选可清、点了无效）。解释文案正确、无设备 hidden 行；后续应把“全 hidden”单列空态标题；本切片不修。
- **L16（R-L6；ui-07 证据粒度）**：ui-07 截图/dump 仅捕获 P0-04 搜索的前 2 行（同名目录 B、只读工具会话）；后 2 行（多轮会话（4 轮）、空对话（未发消息））身份由 `host-after.json` 24 行 + 本机匹配/排序规则确定，4/4 计数设备可见（summary `匹配 4 / 24 · 已显示 4/4`）。未单独截滚动到底；未来可补一次滚动截图。

## 7. red 独立复核（red-verifier，只读；2026-12-18 23:03 +08）

**结论：通过（有保留，仅切片）；未决 must-fix 0 项；不计 P1-03 完成。** 对象 HEAD `a64ad309b5d24ce6d307e1d8dcde9d77edd14a58`（docs/evidence）/ feat `0a80201bee3cb8d49e1bca6824ea5ef826feab28` / 基线 `085aa8adcc11ac1e9a37fcf2c84094fd0013e3c0`；red-audit 15 文件见 `red-audit/review.md` 与验收 §4P.5。

- **独立验证**：188/188 单测（20 文件；旧 175 + 新 13）；逻辑 51/51（真实 host-after 24 行排序/分页 10→20→24、搜索 P0-04 4/24、空对话 11/24、无匹配 0/24；合成 pinned/origin/clamp/不变性；树/最近 origin 一致；页面 reset/无 RPC 静态不变量）；静态 25/25（提交链/范围/HAP/文档/P1-P2 框）；证据 56/56（15 JPEG 逐张目视 + 15 可读 dump + 关键文案/禁用态）；Host 11/11（host-after 与 P1-03d host-before 全等；runtime session JSONL 最新 21:32:42、workspace.json 22:03:31，切片窗口内仅 `.credentials.yaml` 22:47:26 被只读 helper 配对更新 → **0 app 写 RPC、无未披露写**）；作者 manifest 41/41、历史 52/65/44/55/59/48 + P2-01 66 全绿；**red leak 终扫 pass=true（1512 文本 / 已知值 547 / 0 命中、0 高风险、0 新 user-path、0 截图命中）**；P1 三框 `[ ]`、P2 六框 `[ ]`。
- **R-L1–R-L6 低项（均不阻断；无已复现 must-fix；处置见 §6 L14–L16 与验收 §4P.6）**：
  - **R-L1（高关注；静态风险，未设备复现）**：`RecentSessionList` 直接 `ForEach(visibleRows, key=item.sessionId)`，无 revision 盐；P1-03a 已实测 ArkUI `ForEach` key 不变时子项不刷新。设备只验证菜单开→关/切换/重进，未验证同 sessionId 内容变化（从最近行重命名成功改标题、刷新 title/updatedAt/blank、项目改名改 owner 标签）→ 可能显示旧行。**未计未决 must-fix；本切片不修代码/HAP，采纳 red 建议明示为 L14，下一片修 key/换数据源并设备复验**；不称该路径已验证。
  - **R-L2（doc-only）**：README §8 与验收 §4P.3 的 page `+368/−4` 应为 **+364/−4**（已改；red §4P.5 的 R-L2 原文保留为 red 记录）。
  - **R-L3（doc/证据口径）**：P0-04 4 行设备顺序由 `updatedAt` 决定（22:24:00.266 / 22:23:58.245 / 22:23:56.201 / 22:23:49.960，24 行 updatedAt 全唯一）；`sessionId` 升序 tie-break 仅单测/合成，设备未触发（已改 README §1.2/capabilities §17）。
  - **R-L4（doc-only）**：`shortSessionId` 为前 **18** 字符 + `…`（`session-create.ts:97–98`），非前 8 位（已改 README §1.6/L5、验收 §4P.2、capabilities §17）。
  - **R-L5（静态 UX，未设备）**：全 hidden-origin 时页面走「没有匹配的会话」卡片 + 正确 origin 解释 + 无效清除按钮；解释文案正确、无设备 hidden 行；采纳为 L15（收口明示，不修代码）。
  - **R-L6（证据粒度）**：ui-07 截图/dump 仅捕获 P0-04 搜索的前 2 行；后 2 行身份由 `host-after` + 本机规则确定，4/4 计数可见；采纳为 L16（已改 README §0/§6 L16、device-facts、ui-evidence-summary、验收 §4P.2）。
- **披露裁定**：作者 L1–L13 总体充分（含 3 构建/3 安装为作者记录、无原始 hvigor 日志/旧 HAP、red 未操作设备，按披露接受）；保留限制 = L1–L13 + L14–L16；P1-03d MF-1/R-L13–R-L17 未修；P1-03/04/05 与 P2-04 完整未做；仅切片、不计完成。
- **red-audit 15 文件（原样纳入收口）**：`review.md`、`unit-tests-red.txt`、`logic-check.mjs/.txt`、`static-check.mjs/.txt`、`evidence-check.mjs/.txt`、`host-check.mjs`/`host-device-check.txt`、`hash-check.mjs/.txt`、`leak-audit.cjs/.json/.txt`。
- **red task-31 终稿轻量只读复核（2026-12-18 23:08 +08；只读、未写任何文件；对象 HEAD `fae260cefe18497d68e9677af0071fd0da77af2b`）**：**维持通过（有保留，仅切片）；未决 must-fix 0；无新增 must-fix；可进 final record**。核收口提交 **23 files +1445/−48**，范围仅 P1-03e 文本/red-audit + docs 三份；无源码/tests/HAP/设备/Host/Web/历史证据改动；closure manifest **56=41+15**、worktree 56/56、41 作者 blob=worktree、red 15 与 red 交付快照逐字节一致（6 个 red 文本仅 CRLF→LF 规范化；与 README §9/§4P.6/manifest 披露吻合）；历史 52/65/44/55/59/48 + P2-01 66 全绿；R-L1–R-L6 处置/披露、作者 leak-scan（0 高风险 + 1 既有 baseline）、P1/P2 框 `[ ]` 均核通过；`git diff --check` clean。
- **N-L1/N-L2（doc-only 新 low，已在本终稿记录修正；red-audit/作者证据字节/代码未改）**：**N-L1**：README §7 R-L6 与 acceptance §4P.6 R-L6 原写“已改 README §0/§1.5”；实际 R-L6 说明在 README §0 与 §6 L16（§1.5 仅 L15 all-hidden）→ 两处引用已改为 `README §0/§6 L16`；**N-L2**：收口态占位（task-31 待做、收口 SHA/时间“附近/见 git log”）→ 本终稿回填 task-31 维持通过、收口提交 `fae260cefe18497d68e9677af0071fd0da77af2b` / 23:06:14 +08 / 23 files +1445/−48，manifest 状态更新为 final record；entries 仍 56。

## 8. 提交链与收口

- 基线：`085aa8adcc11ac1e9a37fcf2c84094fd0013e3c0`（P1-03d final record；worktree clean）。
- feat：`0a80201bee3cb8d49e1bca6824ea5ef826feab28`（22:49:58 +08；3 files +813/−4：session-recent.ts 199、session-recent.test.ts 250、NativeWorkspacePage.ets +364/−4）。
- docs/evidence：`a64ad309b5d24ce6d307e1d8dcde9d77edd14a58`（22:52:26 +08；45 files +3029/−3：42 个 P1-03e 文件含 manifest 41 rows + docs 3）；author manifest **41/41**、历史清单全绿。
- red 独立复核（task-30，23:03 +08；对象 HEAD `a64ad30`；只读）：通过（有保留，仅切片）；未决 must-fix 0；red-audit 15 文件 + acceptance red 回填；未改作者证据/源码/manifest，未 commit。
- lead 收口：`fae260cefe18497d68e9677af0071fd0da77af2b`（`docs(native): close P1-03e recent view review and sync evidence`，23:06:14 +08；23 files +1445/−48；父 `a64ad30`）：README §0/§6/§7/§8、docs §4P.6/§0/P1 行/§8 收口；修正 R-L2–R-L4/R-L6 文档口径，新增 L14–L16（R-L1/R-L5/R-L6）；red-audit 15 文件原样纳入；重跑作者 leak-scan（0 高风险 + 1 既有 P0-06 baseline）与 manifest **56 = 41 作者 + 15 red-audit**；无源码/测试/HAP/设备/Host 变更。
- red task-31 终稿轻量只读复核（23:08 +08；只读、未写文件；对象 HEAD `fae260c`）：维持通过（有保留，仅切片）；未决 must-fix 0；无新增 must-fix；N-L1/N-L2 doc-only 已在本终稿记录修正。
- 终稿记录（2026-12-18 23:09 +08；本提交）：回填收口 SHA `fae260ce…`/23:06:14/23 files +1445/−48、task-31 结果与 N-L1/N-L2 文档修正；manifest 重算仍 56=41+15（red 15 未改；作者文本哈希更新）；无源码/测试/HAP/设备/Host 变更；P1 三框/P2 六框 `[ ]`；最终 HEAD 以 git log 为准（其后仅记录本行，SHA 见 git log）。

## 9. 复现与验证命令

```powershell
# unit
node --test tests/unit/*.test.ts
# host read-only comparison (needs existing P1-03d host-before.json + P1-03e host-after.json)
node artifacts/native/P1-03e/host-readonly-check.cjs
# author leak scan (after README/evidence finalized)
node artifacts/native/P1-03e/leak-scan.cjs
# manifest verification (after red-audit and closure; temp verifier)
node <temp manifest verifier>
```

- 证据清单 `manifest.txt`：**56 = 41 作者 + 15 red-audit**（manifest.txt 自身不计）；已重算并校验 **worktree 56/56 sha256/size**；41 作者文件与 HEAD blob 逐字节一致；red-audit 15 文件与 red 交付快照（worktree）逐字节一致；其中 6 个 red 文本输出（`evidence-check.txt`、`hash-check.txt`、`host-device-check.txt`、`logic-check.txt`、`static-check.txt`、`unit-tests-red.txt`）由 red 以 CRLF 生成，经仓库 `text/eol=lf` 规范化后 HEAD blob 为 LF（工作树 red 文件未被改动、与 red 快照一致）；fresh checkout 的 LF blob 重算这 6 个哈希会与 manifest/red 快照不同，核验以 worktree/red 快照为准；final record 仅文档/作者文本变化，条目数仍 56。
- red-audit 独立验证产物见 `red-audit/`（15 文件）；`docs/native-acceptance.md` §4P.5/§4P.6 记录 red 与 lead 结论。
- 设备/构建/测试事实见 `device-facts.txt`、`hap-facts.txt`、`build.txt`、`unit-tests.txt`。
