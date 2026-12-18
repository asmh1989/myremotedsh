# P1-04d 会话归档/恢复 + `workspace/follow` 归档状态回读切片 — red 独立复核

- 复核：red-verifier（只读独立复核；不参与实现、不操作模拟器、不发写 RPC）
- 时间：2026-12-18 21:12–21:21 +08（Asia/Shanghai）
- 对象：HEAD `0534c82df9fe8788c0f915e906e91cb65d852985`（`docs(native): record P1 archive slice evidence`，21:09:54 +08）
  - 父 feat `bfe3300e6a4c80bf9b8b36910ead6b5e68f29962`（`feat(native): add session archive and restore with workspace follow readback`，21:09:50 +08）
  - 基线 `2834024e1ab97209fb9e2158e3fe54eaf39300cd`（P1-04c 终稿；feat 的父）
  - 最终 HAP `98d7a7baaffc54b0fa78d9ba45b74573d36b15c8d1e396049fd6fee2943b05ce` / 3,398,419 B / mtime 21:01:37.329 +08；设备 `bm updateTime 1797598899320` = 21:01:39.320 +08；Mission #136 FOREGROUND
- 范围：**仅** P1-04「归档、恢复」的 cwd 本机降级子切片 + `workspace/follow` 首次 wire 接入（仅消费 `archivedSessionIds`）。不是 P1-04 完整；P1-03/04/05 完整未通过；P1 三框 `[ ]`、P2 六框 `[ ]`。

## 1. 结论

**通过（有保留，仅切片）；未决 must-fix：0 项。**

核心可演示与可验证项成立：

1. `workspace/follow` 首次真实 wire：新开 `/api/remote.mux`，`buildMuxOpen(wsFollowId,'workspace/follow',{})` → `payload.args={}`；首帧 baseline 校验 `items + archivedSessionIds + pinnedSessionIds`；真实 baseline 2 个项目（B 2 成员先、A 3 成员后，均 `same-name`），archived/pinned `[]`；`archived/pinned/upsert/remove/order` 增量仅代码+单测，真实设备每次写后重开连接取 fresh baseline（作者已披露）。
2. 一次显式 `确认归档` 只发一次 `workspace/archiveSession {request:{sessionId:target}}`；fresh baseline `archivedSessionIds=[target]` 且目标仍在 `session/list` 才 `verified`：横幅 `会话已归档` / `已归档并回读：P1-04c 重命名核对（archived 1 项 · 146 ms）`；已归档 1、22 活跃、A 20/8、目标行隐藏；未乐观隐藏、未刷新 `session/list`。
3. 已归档视图仅目标行（1 会话/1 项目、A 1/1）；已归档行长按菜单仅 `恢复会话`+`取消`，无重命名/归档；`确认恢复` 只发一次 `workspace/unarchiveSession`；fresh baseline archived 0 + 行仍在 → 横幅 `会话已恢复` / `已恢复并回读：…（archived 0 项 · 41 ms）`、23/2、A 21/9、目标回 A 首、清空最后一条自动回默认视图。
4. 关闭提示、手动 `已归档 0` 空视图（L3 无专门空态卡片）、清除回全部、顶栏刷新（`21:03 · 51 ms`，新 `session/list` + 新 follow baseline）、强停冷启动（`21:03 · 37 ms`，Mission #136）逐张/逐 dump 核对一致。
5. 源码：全页仅 5 处 `sdk.call`（既有 create/rename/prompt/cancel + **唯一**通用 archive 写点 `sdk.call(endpoint, buildArchiveSessionArgs(targetId), 15000)`，`endpoint=archiveEndpointFor(desired)`）；`submitArchive` 一个 `.then`/一个 `.catch`，无循环/定时器/自动重试；`rejected` 仅用户再次显式点按才重发；`uncertain/mismatch/missing` 只重开 follow 不重发；未 verified 不显示成功/不清空目标。
6. 独立只读 Host：fresh `session/list` 23 行（A 21/9、B 2/1、blank 10、running 0）与作者 `host-list-after.json` 归一化后 **23/23 逐字段相等**；author before/archived/after 三份 **23 行 byte-identical**；items 相同（成员 3/2、B→A）；archived `[]→[target]→[]`；pinned `[]` 全程；目标不在任何官方成员 `sessionIds` 中。
7. `workspace.json` live 1243 B / sha `ae59e6da…` / mtime 21:02:59.939 / archived `[]`；**内存中**按 archived `[target]` 重构（2 空格 JSON+LF）恰为 1301 B / sha `98a500b5…`，与作者 archived 事实完全吻合（未落盘）；before/after 内容同 sha。
8. 目标 JSONL 未动：490 B / sha `4997bb46…` / mtime 20:33:06.128、3 帧/5 行/4 事件（seq 0..3；3 init + `session/title` seq3 `P1-04c 重命名核对` source user、messageSeqs []）、view 4/0/0/0/4、entries 0；P2-04a 主会话 92673 B / sha `e7356a75…` / mtime 19:18:03.828、59 帧/163 行/162 事件、view 162/18/15/0/123、entries 49，均未变。
9. 独立单测 **143/143**、0 fail；独立静态/纯逻辑/证据/Host/泄漏检查全部 0 FAIL；历史 manifest P1-03a 52/52、P2-04 48/48、P1-04b 44/44、P2-01 66/66、P1-04c 55/55 全部 bad=0/blobBad=0/uncovered=0/missing=0；P1-04d 作者 43/43（不含 red）；历史变更仅各目录 README/leak-scan/manifest 三件，P2-01 0 改动。

## 2. 两项透明披露 — 独立判断

**① 设备前 Node 预检同目标 archive+unarchive 各一次：披露充分，不是 must-fix。**
README §0/§2/§6 L1、`host-readback.txt` L7–14、`host-archive-readback.json` `preflightProbe`、acceptance §4M.2/§4M.3 均明示：仅设备前、同目标、各一次、返回 `[target]`/`[]`、已恢复 `[]`、before 快照在恢复后、`workspace.json` 内容已回 `ae59e6da…` 且 mtime 因预检为 **20:57:44.943**，原始响应只在 `%TEMP%`。红队核到：该 mtime 早于首构建 21:00:47 与首证据 21:01:45；三份 Host 快照 + fresh list + workspace 内容/sha + JSONL + mtime 时间线自洽；**未发现未披露写**。限制：预检原始响应不在仓库、红队未重放写。

**② 2 次构建 / 首构建 `d3ee0b07…` 被拒：披露充分，不是 must-fix。**
README §0/§2/§6 L2、`hap-facts.txt`（candidate count 2）、`build-first-rejected.txt`、`device-facts.txt` L9、acceptance §4M.1/§4M.3 明示：首构建 `d3ee0b07979f3bee6a8bc37c4add9ae480e374b787d1d4d6a3645bbc55cf3c7c` / 3,397,717 B / 21:00:47.361，因 `buildMuxOpen` 传 `{args:{}}` 造成双重包装、首启显示 `workspace/follow 回读失败`；**未发写 RPC、无截图/dump保留**；修成 `{}` 后重建最终 HAP；全部 13 图/13 dump 只来自最终 HAP。红队核到首构建记录与修复说明存在，最终 HAP sha/大小/mtime 与 updateTime/首证据时间自洽，首构建哈希未混入最终证据；**不能字节验证已被覆盖的首构建 HAP**，但披露与时间线一致。

## 3. 证据核对（red 逐张目视 13 JPEG + 程序化 13 dump）

- 13 图全部 1320×2232 JPEG，sha/大小与 manifest 一致；13 dump 全 LF，`Generated` 秒级时间 21:01:45→21:03:51 与 `ui-evidence-summary` 表、`device-facts` 阶段一致；截图状态栏 09:01/09:02/09:03 与时间线一致。B 组在全部截图视口下方：13 dump 只含 A 组（`ui-10` 为空视图无任何组）；无 B 路径/B 2/1 组头；B 2/1 仅由 Host 快照与 baseline items 证明，文档归属正确（Host-only）。
- 状态表（与 dump 完全一致）：01 基线 23/2、A 21/9、archived 0、follow 连通、刷新 21:01·60ms、目标首行、无菜单/横幅；02 菜单 `重命名会话`+`归档会话`+`取消`；03 确认页 `确认归档`+取消+全量 ID、仅改 archivedSessionIds 文案、无横幅；04 `会话已归档`/`archived 1 项 · 146 ms`、已归档 1、22 活跃+1+2 项目、A 20/8、目标行消失、刷新仍 21:01·60ms；05 已归档视图 1 会话/1 项目、A 1/1、仅目标行、无横幅；06 菜单仅 `恢复会话`+`取消`（无重命名/归档/确认恢复）；07 `确认恢复`+取消+只移除归档文案、全量 ID；08 `会话已恢复`/`archived 0 项 · 41 ms`、23/2、A 21/9、目标回 A 首、无归档视图行（自动回默认）、刷新仍 21:01·60ms；09 横幅消失、23/2、A 21/9、目标首行；10 空视图仅 `已归档 0 个会话 · 0 个项目` + `视图：已归档 · 匹配中运行中 0 · 空对话 0 · 仅当前列表` + 页脚，无组/无空态卡/无 `没有匹配的会话`；11 清除回默认 23/2、A 21/9、目标首行；12 `刷新于 12-18 21:03 · 51 ms`、23/2、A 21/9；13 冷启动 `刷新于 12-18 21:03 · 37 ms`、23/2、A 21/9、无横幅/菜单。
- `enabled:false` 仅 `ui-02/03/06/07` 的底层 `新建`（菜单/对话框打开时 `isCreateBlocked` 预期）；默认/成功/刷新/冷启动状态无禁用控件。
- 声明限制：`ui-06` 的菜单/底层 `新建` 同时出现在 dump（层叠可见树），红队只采用截图可见的底部菜单与 `enabled:false`；dump 为 visible 过滤树，不是全量层。

## 4. 低项 / 保留（均不阻断；无 must-fix）

- **R-L1（证据观感）**：`final-09-notice-dismissed.jpeg` 与 `final-11-cleared-all-view.jpeg` **字节完全相同**（sha `1b9c761c3db39958…`，227,779 B）；两者都是默认列表且无横幅，dump 仅 `Generated` 与原始节点 id 不同。`final-11` 因此不能凭像素独立证明“清除”发生了独立跳转，只能结合序列/dump 时间与代码（`clearSessionFilters`）说明已回到同一默认态。非 must-fix；建议 lead 知悉即可。
- **R-L2（时间证据限制）**：最终 JPEG 的 mtime 为 21:04:17–21:04:19（复制/打包时间），dump `Generated` 只有秒级；`ui-evidence-summary`/`device-facts` 的毫秒捕获时间（如 21:01:45.100）为作者记录，不能由当前文件 mtime 独立复原；秒级时间、状态栏、HAP/updateTime/阶段顺序互不矛盾，故不作 must-fix。
- **R-L3（源码宽松点）**：`workspaceFromDto` 对 `createdAt/updatedAt` 非字符串/缺省容忍为 `''`（其余 workspaceId/path/title/sessionIds 严格）；README 措辞“严格校验 items”略强于实现。items 仅校验、不渲染/不参与归档判断，无假成功路径；低。
- **R-L4（确认回执仅形状）**：`parseArchiveValue` 仅严格校验 `{archivedSessionIds:string[]}`，未将其与 desired 集合逐项比较；成功完全由 fresh baseline 的 `classifyArchiveReadback === verified` 判定（author 已表明）。即使回执数组与预期不一致，也会继续回读并在 baseline 不符时 `mismatch`，无 false success；低。
- **R-L5（计数口径边缘）**：`已归档 N` chip 用 `archivedIds.length`，已归档视图摘要 `archivedCount` 用与当前 `session/list` 可见行的交集；“归档集合含已不存在于列表的 ID”时二者可能不同。当前 rc.3 无删除、设备目标始终在列表，未触发；低，已披露语义“仅当前已加载列表”。
- **R-L6（已披露低项处置）**：作者 L1 预检、L2 两次构建（含首构建被拒）、L3 空顶/无空态卡、L4 已归档视图仍显示组控件/本机置顶、L5 present=`!listLoaded||row present`、L6 错误/回读失败未设备注入且 rejected 显式点按重发、L7 workspace/follow 失败不自动重连保留旧 archivedIds、L8 B 无截图、L9 `archiveNoticeCount` 仅赋值不展示/pinned 仅解析等——红队确认披露与源码一致，**均可接受为切片限制**，不改代码/HAP。
- **R-L7（非本切片 must-fix）**：B 2/1 的 UI 归属在 P1-04c 曾为 L1；本切片已正确改为 Host-only，13 dump 也无 B，视为已消化；P1-03/04/05 完整、删除确认、待处理/未读、分页懒加载、官方项目树/成员、pinned UI、搜索等仍明确未做。

## 5. 历史封存 / 清单 / 泄漏

- 基线 `2834024..HEAD` 62 文件：P1-04d 44（43 作者 + manifest）+ 3 源/test（新 `session-archive.ts` 333 行、新 `session-archive.test.ts` 212 行/10 测、`NativeWorkspacePage.ets` +734/−32→4648 行）+ docs 3（acceptance/capabilities/workspace）+ P1-03a/P1-04b/P1-04c/P2-04 各仅 README/leak-scan/manifest 3 件；P2-01 0 改动。
- 历史清单与历史证据：P1-03a 52/52、P2-04 48/48、P1-04b 44/44、P2-01 66/66、P1-04c 55/55，全部 entries=files、bad=0、blobBad=0、uncovered=0、missing=0；历史目录无证据/red 条目被改。P1-04d 作者 manifest 43/43（不含 red-audit；红队未改）；98d7a7ba HAP sha/大小/mtime、9s255/33 tasks、updateTime 1797598899320、Mission #136 与作者证据一致。
- 泄漏扫描（`leak-audit.cjs/.json/.txt`，全仓文本 1350、P1-04d 文本 41、scope 72、13 张截图字节）：已知秘密值命中 0；scope 高风险 0（baseline 0/new 0）；新增用户路径 0（既有仅 acceptance 21 / capabilities 1 处基线免费）；截图秘密/path 字节命中 0；13 张截图集合完整、extra/missing 0；唯一重复组为 R-L1 的 09/11，已在输出中列明；pass=true。
- P1 三框 `[ ]`、P2 六框 `[ ]` 不变；§4M 仅新增在 §4L 之后，既有历史块未删改。

## 6. 产物索引（red-audit，共 16 文件）

`unit-tests-red.txt`（独立 143/143）；`logic-check.mjs/.txt`（15 组纯逻辑/边界，0 FAIL）；`static-check.mjs/.txt`（源码/状态机/守卫/调用点/历史 diff，0 FAIL）；`runtime-check.mjs/.txt`（fresh list + Host 快照 + workspace + JSONL，0 FAIL）；`evidence-check.mjs/.txt`（13 图/13 dump，0 FAIL）；`hash-check.mjs/.txt`（HAP/行数/manifest/历史，0 FAIL）；`leak-audit.cjs/.json/.txt`（pass=true）；`host-device-check.txt`（hdc 只读 + 披露判断）；`review.md`（本文件）。共 **16 = 15 证据/脚本 + review.md**。
作者 manifest 43 + red 16 = **59 entries**，由 lead 收口时原样纳入 red-audit 并重算；red 未改 README/源码/作者证据/HAP/manifest。

## 7. 只读边界与声明

只用 `git` 元数据/blob、作者证据、当前 HAP 只读 stat/sha、hdc 只读 `list targets`/`bm dump`/`aa dump -l`/`date`、fresh 只读 `reference.mjs --list`、只读快照解析 Host JSONL/workspace.json；未操作 UI，未发任何写 RPC（archive/unarchive/create/rename/prompt/cancel/delete/workspace 写），未重装/删会话/停启 Host，未重跑 build，未 commit；只写 `artifacts/native/P1-04d/red-audit/` 与 `docs/native-acceptance.md` 的 P1-04d 回填。旧首构建 HAP 已被覆盖、预检原始响应不在仓库，相应结论依赖作者已披露记录与时间线；未读取/输出真实凭据或用户目录。**结论：通过（有保留，仅切片）；无未决 must-fix；交 lead 收口（§4M.6）并纳入 red 16 文件。**
