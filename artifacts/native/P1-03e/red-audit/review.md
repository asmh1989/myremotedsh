# P1-03e/04e 「最近会话」本机视图 — red-verifier 独立复核

**结论：通过（有保留，仅切片）；未决 must-fix 0 项；不计 P1-03 完成。**
对象：HEAD `a64ad309b5d24ce6d307e1d8dcde9d77edd14a58`（docs/evidence，22:52:26 +08）/ feat `0a80201bee3cb8d49e1bca6824ea5ef826feab28`（22:49:58 +08）/ 基线 `085aa8adcc11ac1e9a37fcf2c84094fd0013e3c0`（P1-03d final record）。复核：red-verifier，只读源码/证据/既有 Host 快照与 `%TEMP%` 运行时元数据；未操作模拟器/设备（未跑 hdc）、未发 Host RPC、未改作者证据/源码/manifest、未 commit。本复核写 `artifacts/native/P1-03e/red-audit/` 15 文件 + `docs/native-acceptance.md` red 回填。

## 0. 独立结论与边界

- **切片声明均已独立复核**：项目树/最近本机切换（默认 tree、内存态不持久化）；最近扁平视图 `updatedAt` 降序 + 同时间 `sessionId` 升序（tie 仅单测/合成，见 R-L3）+ Host `pinnedSessionIds` 去重前置；`origin` trim/lower 后排除 `subagent`/`side`（树与最近均过滤）；本机每页 10 条、显式 +10（24→10→20→24）与空对话 11 条 10/11→11/11；搜索/筛选/已归档/无匹配/空态；最近行共享 `openHistory` / 长按 `openSessionMenu(ownerGroup)`；无新 RPC、无写 Host。**没有发现已复现的阻断缺陷。**
- **0 app 写 RPC**：`host-after.json`（22:47:26.799 +08）与 P1-03d `host-before.json`（22:00:41.697 +08）的 `sessions` 与 `workspaceFollowBaseline` **逐字节 JSON 完全相同**（24 行、2 项目 B→A、3+3、18 未分组、archived/pinned `[]`）；运行时 `storages/workspace.json` mtime 22:03:31、全部 session JSONL 最新 mtime 21:32:42，均早于切片窗口 22:35–22:48；窗口内唯一变化是 `.credentials.yaml` 22:47:26（只读 helper 配对，作者已披露；非 session/workspace）。未发现未披露写。
- **保留（必须保留）**：本切片仍只是本机视图：**不是服务端分页/搜索**（不调 `session/search`、不搜消息正文、一次 `session/list` 全量后切片）；`origin` 过滤与 `pinned` 排序**仅单测/静态**（设备 24 行 origin 全空、pinned `[]`，设备 dump 均 `已排除 0` / `pinned 0`）；空对话 11 行全显示（非 Web current-blank-only）；最近副标题为 `shortSessionId`；`updatedAt` 非事件实时；cwd 降级/0 项目、非空已归档最近未设备；最近行点按打开历史未实点；搜索设备仅 ASCII；采集为 hdc CLI 可读 dump（原始 JSON 未入库，无原始 RPC/mux 帧）；3 构建/3 安装（build 1/2 为已披露 UI 迭代，证据只绑 build 3）。**P1-03d MF-1（0 Host 项目入口）仍未修、不称已修复**；P1-03/04/05 完整未做、P2-04 完整未做；P1 三框 `[ ]`、P2 六框 `[ ]`；原生实验预览、不默认 native；Web 未改。**可进入 lead 收口与 next final**（按 §6 低项处理 R-L2–R-L4/R-L6 文档口径；R-L1 建议以明示限制处置或下一片修复，见下）。

## 1. 提交 / 构建 / HAP 独立核对

- 基线→feat→docs 链：`085aa8a` → `0a80201` → `a64ad30`；feat **3 files +813/−4**（`session-recent.ts` 199 行、`session-recent.test.ts` 250 行、`NativeWorkspacePage.ets` **+364/−4**，5898→6258 行）；docs/evidence **45 files +3029/−3**（42 个 P1-03e 文件含 manifest + docs 3 份）。`git status` 复核开始时 clean（现仅 red-audit 未跟踪 + acceptance red 回填）；`git diff --check` exit 0。
- 自基线后仅 P1-03e、docs 三份、3 个 feat 源码/测试文件变化；**P1-03d 证据/red-audit 17、历史 P1-03a/P1-03c/P1-04b/P1-04c/P1-04d/P2-04/P2-01、Web、其它 app 源/资源均未改**（无历史清单失效）。
- 最终 HAP 现读：`3caa97a863100c11cd592b9cf408135c3369ddb66a503e16f58a648d3993d443` / **3,666,636 B** / mtime **22:43:24.316 +08**（与 device-facts/hap-facts/build/README 一致）；HAP mtime→updateTime 3.260 s；updateTime `1797605007576`=**22:43:27.576 +08**、installTime/firstInstall 不变、Mission **#165** FOREGROUND（后四项为作者 device/hap facts，red 未操作设备）。
- **独立验证边界（非 must-fix）**：build 1/2 的 hash/size/mtime（`182efd7e…`/3,668,351 B、`3ad1590f…`/3,666,405 B）与 3 次安装/device facts 只有作者 build.txt/device-facts（原始 hvigor 日志未入库、旧 HAP 未保留）；red 只读不操作设备，**只独立重核最终 HAP 的 sha/size/mtime 与快照**。作者已以 L11/build.txt 明示 3 构建/3 安装与迭代；按已披露保留接受，不当作独立设备验证。

## 2. 单测与纯逻辑（独立复跑）

- `node --test tests/unit/*.test.ts` → **188 pass / 0 fail / 0 skipped**，**20 测试文件**（旧 175 + 新 `session-recent.test.ts` **13 测**）；输出 [`unit-tests-red.txt`](unit-tests-red.txt)。
- 新测试 13 项确实覆盖：排序与 tie、pinned 顺序/去重/匹配集、origin 大小写/trim/other origin/全隐藏、查询（title/cwd/id）与状态/计数、24 行 10→20→24 稳定前缀、clamp/非法参数、无匹配、空快照、空白行、确定性与输入顺序无关；未见弱断言或将实现复制为断言的明显问题。
- [`logic-check.mjs`](logic-check.mjs) 独立复算 **51/51 PASS**（`logic-check.txt`）：
  - 用 `host-after.json` 24 行独立排序 = `updatedAt` desc / `sessionId` asc；首屏 10（`已显示 10/24`、剩余 14）→ 20 → 24，前缀严格一致、第 3 次 hasMore=false；`visibleLimit` 视图夹取 24（状态可到 30，README 已述“+10/不清空上限”）。
  - 搜索 `P0-04` → **4/24**，4 个 sessionId 与独立 `sessionMatchesQuery` 集合、顺序一致（`9046…`、`95f8…`、`26d5…`、`f7ef…`）；`空对话` → **11/24**，10→11；`no-such-xyz` → 0/24，hasNoMatch true；`running` → 0/24；空快照 emptyAll。
  - 合成 pinned（含重复/缺失/隐藏 id）、origin ` SUBAGENT ` / `Side` / `fork`、过滤后 pinned 集合、clamp 网格、输入不可变、确定性均 PASS。
  - 页面静态不变量：默认 tree/limit 10、无持久化；`resetRecentPaging` 在 `setSessionViewMode`/`onSessionQueryChange`/`setSessionFilter`/`toggleArchivedView`/`clearSessionFilters` 5 处调用；`loadMoreRecent` 仅当 hasMore 且 +10、无 RPC；`ForEach` key=`item.sessionId`；`.id('recent-row-'+sessionId)`、`recent-paging`、`recent-load-more` 存在；feat 新增行无 `sdk.call`/网络/持久化；`session-recent.ts` 纯函数（仅 import session-browser 类型/helper，无 RPC/fs）。
  - 项目树也先 `filterSidebarSessions`：24 行结果 total/matched 24；合成 hidden-only 过滤后 tree total 0；最近行在 all/running/blank 池均能在 tree groups 找到 owner（host 数据 missing=0，首行 owner = Host 项目 same-name）；cwd 降级 builder total 24。**origin/pinned 仅单测/静态，设备未触发**。

## 3. 设备证据 / Host / 证据卫生

- **15 张 JPEG 已由 red 逐张打开目视**（全 1320×2232、15/15 字节互异；sha/size 见 `evidence-check.txt`）：01 项目树 24/2/18 + 新项目；02 最近首屏 10/24 还有 14 + 置顶 0/排除 0；03 10/24 底部 + 加载更多（剩余 14）；04 20/24 + （剩余 4）；05 24/24 已全部显示、无按钮、P0-04 4 行 + 请求回复链路已通；06 顶部 24/24；07 搜索 P0-04 4/24 4/4、空对话 1；08 空对话 11/24 10/11 还有 1；09 10/11 底部 + 加载更多（剩余 1）；10 11/11 已全部显示、无按钮、最后 P0-04 空对话；11 no-such-xyz 无匹配 + 清除；12 已归档 0 空态 + 新项目禁用 + 最近（已归档）标题；13 长按首行菜单 owner same-name / `%TEMP%` cwd / short Session ID / 重命名·归档·取消·关闭 + 已更正脚注（本机每页 10 条分页）；14 回项目树 24/2/18；15 再进最近 10/24 还有 14（分页复位）。截图与 README/device-facts/ui-evidence-summary 一致，未见 jank/过时“分页懒加载”文案（树脚注、最近脚注、会话菜单脚注均已改）。
- **15 份可读 dump** `ui-01..15` 独立校验 **56/56 PASS**（`evidence-check.txt`）：Generated 22:43:35→22:47:14 单调且与 ui-summary 一致；关键文案/id/禁用态（ui-12 新项目 `enabled:false`）匹配；非原始 JSON、无凭据字段；15 图文件名集合精确、无多余/缺失。**细项**：ui-07 截图/dump 只显示前 2 行（4/4 的其余 2 行未在视口/证据出现，身份由 host-after 数据 + 本机规则确定；R-L6）。
- **Host 独立比较** [`host-check.mjs`](host-check.mjs) **11/11 PASS**（`host-device-check.txt`）：24 行 JSON 相同、24 unique、11 blank、0 running、2 项目 B→A、3+3、18 ungrouped、archived/pinned []、标题 same-name、快照无真实 profile 路径/凭据字段；runtime 元数据见 §0；只读 helper 配对改 `.credentials.yaml`（22:47:26）已披露。
- **作者清单**：`manifest.txt` 41 条（不含自身），worktree 41/41 sha/size 通过、42 个作者文件 HEAD blob 与 worktree 逐字节一致；`manifest.txt` 自身 1 + 41 = 42 个 P1-03e 文件；历史 **52/65/44/55/59/48** 与 P2-01 **66** 全绿（`hash-check.txt`）。
- **独立 leak 扫描**（`leak-audit.cjs/.txt/.json`，基线 `085aa8a` 分类）：**pass=true**；known-secret 命中 0、high-risk 0（baseline 0/new 0）、new user-path 0（既有 baseline 仅 acceptance/capabilities 的 2 处，未新增）、截图密钥/路径字节 0、15 JPEG expected 匹配；作者 leak-scan 0 高风险 + 1 既有 P0-06 baseline 一致；无真实用户 profile 路径/owner URL/token/cookie/配对码/完整 deviceId。最终计数见 `leak-audit.txt`（`generatedAt` 为终扫时间）。

## 4. 低项（R-L，均不阻断；无已复现 must-fix）

- **R-L1（高关注；静态风险，未设备复现）— 稳定键 `ForEach` 未带修订盐**：`RecentSessionList()` 直接 `ForEach(this.recentBrowser().visibleRows, …, key=item.sessionId)`，无 `listVersion`/`wsTreeRev` 等修订盐。P1-03a 已在本页实测并记录 **ArkUI `ForEach` 只按 key 比较，key 不变时子项不刷新**（因此树组用 `projectRenderKey(group)`，且当时明确提示后续稳定键分页需 `LazyForEach`/`@Observed`）。本切片设备只验证菜单打开→关闭与重进/切换，未验证**同 sessionId 内容变化**路径：从最近行执行**重命名成功**（标题改变）、刷新后 title/updatedAt/blank 改变、workspace 项目改名影响 owner 标签——按既有观察可能显示旧行内容。**未设备复现，故未计未决 must-fix**；建议 lead：要么在下一片把 revision 纳入 key（或换 `@Observed`/`LazyForEach`）并设备复验，要么在 README §6/acceptance §4P.6 **明确披露“最近行重命名/刷新后的同键内容更新未设备验证，稳定键 ForEach 可能复用旧子项，下一片修复”**；若 lead 判为必须修复，应升为 MF-1，不得在未披露情况下称“共享菜单/刷新已完整验证”。不要为此修改 red-audit 原样字节；由 lead 收口追加披露。
- **R-L2（doc-only 数字）**：`README.md` §8（“+368/−4”）与 `docs/native-acceptance.md` §4P.3（“+368/−4”）有误；实际 numstat `NativeWorkspacePage.ets` **+364/−4**（5898→6258，总 +813/−4）；README §0/§2 与 acceptance §4P.1 已写 +364/−4。lead 应改这两处。
- **R-L3（doc/证据口径）**：`README.md` §1.2 称 P0-04 的 22:24/22:23/22:23/22:23 行“**同分钟内部按 sessionId 升序**”不实：`host-after.json` 24 行 `updatedAt` 全部唯一（4 行实际为 22:24:00.266 / 22:23:58.245 / 22:23:56.201 / 22:23:49.960），观测顺序由 `updatedAt` 决定，不是 sessionId；`sessionId` 升序 tie-break 仅由单测/合成验证（设备无同 `updatedAt`）。应改正文字并明示 tie-break 未设备触发（capabilities 的“+ sessionId”稍含糊）。
- **R-L4（doc-only 长度）**：README §1.6/§6 L5 与 acceptance §4P.2 称 `shortSessionId` 为“**前 8 位**”；实际 `session-create.ts:97–98` 是 `length<=18 ? id : id.slice(0,18)+'…'`，即**前 18 个字符**（设备显示 `session-814ba92c-3…`，也非前 8 位）。应改文字；不改 helper（既有切片已用 18）。
- **R-L5（静态 UX/文档，未设备）**：纯 builder 全 hidden 时 `emptyAll=true, hasNoMatch=false`（单测），但页面 `sessionBrowser()` 包装为 `hasNoMatch = recent.hasNoMatch || (recent.emptyAll && sessions.length>0)` → 全 hidden 时走“没有匹配的会话”卡片 + `noMatchMessage()` 的 origin 解释 + “清除搜索与筛选”按钮（无筛选可清、点了无效）。解释文字正确且 README §1.5 已披露该路径；仅静态、无设备 hidden 行；建议后续把“全 hidden”单列空态标题（低）。
- **R-L6（证据粒度，低）**：ui-07（P0-04）截图/dump 只捕获前 2 个匹配行；README/acceptance 列出的 4 行中后 2 行（多轮会话/空对话）身份来自 `host-after` + 本机匹配规则，非设备视口直接可见（4/4 计数本身在设备可见）。可接受，建议未来对匹配集补一次滚动到底或明示“后 2 行由数据推断”。

## 5. 作者 L1–L13 披露裁定

接受 L1–L13：**L1** 本机分页/搜索非服务端（不调 `session/search`）；**L2** origin 过滤仅单测/静态（设备 excluded 0）；**L3** pinned 仅单测（设备 pinned 0）；**L4** 空白 11 全显示（app 现有行为，非 Web current-blank-only）；**L5** shortSessionId 展示（长度文字见 R-L4）；**L6** updatedAt 非实时；**L7** cwd 降级/0 项目路径未设备（P1-03d MF-1 未修）；**L8** 非空 archived 最近未设备（仅 archived-empty；pinned fronting on archived 未触发）；**L9** 仅 ASCII 搜索；**L10** 最近行点按打开历史未实点（仅菜单开→关）；**L11** 3 构建/3 安装与 build 1/2 迭代已披露（无原始日志/旧 HAP，见 §1 边界）；**L12** P1-03d MF-1/R-L13–R-L17 与其余完整项未做；**L13** hdc CLI 采集/可读 dump/无原始帧。**总体披露充分**，但请补 R-L1（ForEach 同键更新未测）与 R-L2–R-L4 文字更正；这些属于文档/保留项，不需改代码/HAP 才能收口。

## 6. 建议 lead 收口动作（不写 §4P.6/final）

1. 修正 R-L2（README §8/acceptance §4P.3 的 +368→+364）、R-L3（tie 口径）、R-L4（shortSessionId 18 字符）；可把 R-L1 作为保留限制写入 README §6 新 L14/acceptance §4P.6，说明“最近行重命名/刷新同键更新未设备验证，下一片修 key/换数据源并复验”；R-L5/R-L6 可加注或保留。
2. P1/P2 框保持 `[ ]`、不称完整、不默认 native、Web 未改；P1-03d MF-1 与 R-L13–R-L17 保持未修/保留。
3. 收口原样纳入 red-audit **15 文件**（清单见 §7），重算 manifest：**41 作者 + 15 red = 56 entries**（`manifest.txt` 自身不计入 rows，与作者口径同）；作者 leak-scan 可重跑；收口提交后仅回填 SHA/§4P.6/final，不改 red-audit 字节。
4. 若选择修 R-L1 代码：需重建 HAP、重采设备证据并重新 red 复核；本轮证据/结论即失效，不应复用 build-3 证据声称修复。

## 7. red-audit 文件清单（15，全部新写；原样交 lead 纳入）

`review.md`（本文件）、`unit-tests-red.txt`（188/188 20 文件）、`logic-check.mjs` / `logic-check.txt`（51/51）、`static-check.mjs` / `static-check.txt`（25/25；含 5 条 DOC-FINDING）、`evidence-check.mjs` / `evidence-check.txt`（56/56；JPEG/dump/host snapshot）、`host-check.mjs` / `host-device-check.txt`（11/11；含运行时元数据）、`hash-check.mjs` / `hash-check.txt`（manifest/blob/历史；red 写入时点）、`leak-audit.cjs` / `leak-audit.txt` / `leak-audit.json`（独立 leak 终扫）。共 **15** 文件。

**独立关键数字**：188/188（20 文件，13 新测）；feat 3 files +813/−4（core 199、test 250、page +364/−4，6258 行）；HAP `3caa97a8…`/3,666,636 B/22:43:24.316 +08；15 JPEG 全 1320×2232 互异并与 15 dump 对齐；host-after == P1-03d host-before（24 行、2 项目 B→A、3+3、18 未分组、archived/pinned []）；runtime session JSONL 最新 21:32:42、workspace.json 22:03:31（均早于 22:35 切片窗口），仅 `.credentials.yaml` 22:47:26 被只读 helper 配对更新；0 app 写 RPC；作者 manifest 41/41、历史 52/65/44/55/59/48/P2-01 66 全绿；red leak pass（0 known-secret/high-risk/new path/screenshot）；P1 三框 `[ ]`、P2 六框 `[ ]`；P1-03/04/05 未通过、不计完成；原生不默认 native、Web 未改。
