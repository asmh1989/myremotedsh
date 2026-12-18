# P1-03f/04f（P1-05 回归）「最近行同键刷新修复（R-L1）+ 同键重命名设备回归」证据

> **状态：red 独立复核（2026-12-18 23:21 +08，red-verifier，只读）通过（有保留，仅切片）；未决 must-fix 0；R-L1 关闭；N-L1–N-L4 低项 → lead 收口完成（2026-12-18 23:23:24 +08；§4Q.6；收口提交 `ff6faf50f0958d6b37c1f7a22bd27687ef1c4490`）→ red task-33 终稿轻量只读复核（23:25 +08）维持通过（有保留，仅切片；未决 must-fix 0；R-L1 关闭；无新增 must-fix；N-L4 doc-only 已在本终稿记录修正）→ final record 2026-12-18 23:26 +08；不计 P1-03/04/05 完成；不默认 native；P1 三框/P2 六框 `[ ]`。**
> 对象：基线 HEAD `9d0fcff2696c6a434879593de71145323883e956`（P1-03e final record）；feat `826105d05759383d6d32d662acb7a20a0205eaee`（23:14:51 +08）；最终 HAP `ce05d6e7…` / 3,669,608 B / 23:13:28.451 +08；设备 `dsh_remote_api26`（127.0.0.1:5555；HarmonyOS 7 / API 26；1320×2232 px、440×744 vp、深色单栏）；Host 现有 profile `http://2.0.1.2:3092`（24 会话 / 2 Host 项目 / 18 未分组；未停/未重启/未重装）。

## 0. 一句话结论（作者）

P1-03e/04e red 复核的 **R-L1**（最近扁平列表 `ForEach` 仅以 `sessionId` 为 key，无 revision 盐；同键内容变化可能显示旧行）已在本切片**修代码**：新增纯函数 `recentRowRenderKey(item, listVersion, wsTreeRev, ownerLabel, archived, pinned)`，把**视图 revision（listVersion/wsTreeRev）+ 每项渲染输入（title/cwd/updatedAt/lastPromptAt/origin/parent/running/blank/agentAvailable/archived/pinned/owner label）**并入 key；最近行 `ForEach` 改用 `this.recentRowKey(item)`。**设备在旧 HAP 复现了 stale 行，换新 HAP 后同一路径立即刷新为回读标题**。仅修复 R-L1 与同键刷新回归，**不是 P1-05 完整交付**；P1 三框/P2 六框仍 `[ ]`。

## 1. 范围 / 实现

- **只覆盖**：`app/entry/src/main/ets/core/sessions/session-recent.ts` 新增导出 `recentRowRenderKey`（+36 行）；`NativeWorkspacePage.ets` 引入 helper、新增 `recentRowKey(item)`（owner 来自 `recentOwnerGroup`，archived/pinned 取自当前视图状态），最近可见行 `ForEach` key 由 `item.sessionId` 改为 `this.recentRowKey(item)`（+20/−1 行）；`tests/unit/session-recent.test.ts` +4 测（+61 行）；共 **3 files +116/−1**。
- **为什么是这些字段**：渲染依赖 title、updatedAt、blank/running/agentAvailable、archived 标签、owner 项目名/路径；列表刷新走 `listVersion`，项目/置顶 baseline 走 `wsTreeRev`；key 同时包含 sessionId 与所有输入，避免同键子项不刷新，也避免不同行碰撞（分隔符 `\u001f`）。树分组已有 `projectRenderKey` revision 盐（P1-03a 既有），本轮只补最近扁平行。
- 相关流程未改：`session/rename` 仍只发一次、成功后 `loadSessions()` 回读（`listVersion += 1`）再 `finishRenameReadback` 只读核对；不新增 RPC、无乐观写、无自动重试、无持久化。
- **不做**：P1-03 主机标识/连接详情/设置/远端项目置顶/会话手动排序；P1-04 待处理/未读/删除确认/服务端分页/搜索；P1-05 完整回归（旋转/折叠/A-B 快切 20 次/大字体/草稿与锚点等）；P2-04 完整；**P1-03d MF-1 0 项目入口仍未修**；不勾 P1/P2 框；原生实验预览、不默认 native；Web 未改。

## 2. 设备证据：旧 HAP 复现 → 新 HAP 修复

- **旧 P1-03e build3 HAP**（`3caa97a8…` / 3,666,636 B / 22:43:24.316）：23:11:13 最近基线 10/24；长按行 2（`P1-04c 重命名核对`，session-0eedc011…）→ 重命名对话框预填 → 清空 → 输入 `R-L1-check` → 23:12:13 单次点「保存标题」→ banner「已重命名并回读：R-L1-check（seq 4 · 74 ms）」；滚回该行（23:12:23）**仍显示旧标题 `P1-04c 重命名核对`**（Host 标题已为 R-L1-check）。→ **R-L1 设备复现**（`pre-fix-01..06`）。
- **新 P1-03f build1 HAP**（`ce05d6e7…` / 3,669,608 B / 23:13:28.451）：冷启动 23:13:43 → 项目树；23:13:47 进最近，行 2 显示 `R-L1-check`（fresh load 读到 Host 标题）；长按 → 重命名（预填 R-L1-check）→ 清空 → 输入原题 `P1-04c 重命名核对`（23:14:11 dump 可读）→ 23:14:16 单次点「保存标题」→ banner「已重命名并回读：P1-04c 重命名核对（seq 5 · 72 ms）」；23:14:23 滚回**该行立即显示 `P1-04c 重命名核对`**，`R-L1-check` 不再出现；23:14:36 关闭 banner；23:14:46 滚顶最终 10/24、行 1 新会话、行 2 原题。→ **修复后同键刷新设备验证**（`final-01..09`）。
- **证据对照**：`pre-fix-06`（旧 HAP，banner R-L1-check、行仍旧题）vs `final-07`（新 HAP，banner 回读原题、行立即原题）是同一 session、同一 UI 路径、同一 `updatedAt 20:08` 的直接对照。旧 HAP 预填/输入中文字符串曾用 ASCII（`R-L1-check`）；新 HAP 回读输入中文使用设备 shell 单引号注入（`uiInput text 'P1-04c 重命名核对'`），23:14:11 dump 确认输入值完整；非产品行为差异。
- 15 张 JPEG 全 1320×2232、互异（sha256 15/15 unique）；15 份可读 dump 来自 raw `uitest dumpLayout`（raw 未入库）；CUA Emulator 本轮不可用，设备操作经 hdc `uitest`/`snapshot_display`。

## 3. Host 写台账 / 前后差异

- **仅 2 次显式用户点按写**：`session/rename` W1（旧 HAP：P1-04c 重命名核对 → R-L1-check；accepted seq 4；23:12:13）与 W2（新 HAP：R-L1-check → P1-04c 重命名核对；accepted seq 5；23:14:16）。均一次点「保存标题」只发一次；无自动重试/循环/脚本写。**无其他写 RPC**（无 session/create、archive/unarchive、pin/unpin、insertSessionBefore、updateQueue、workspace 写等）；无 Host 停/重启/重装。
- `host-before.json`（capturedAt 2026-12-18T15:11:15.965Z = 23:11:15.965 +08）vs `host-after.json`（2026-12-18T15:14:28.879Z = 23:14:28.879 +08）：24→24 行、added 0/removed 0、**changed 1 行**（仅目标 session-0eedc011… 的 `projectionsAsOfSeq` 3→5）；目标 `title` 已恢复为 `P1-04c 重命名核对`、`updatedAt` 1797595725027 不变、`blank:true` 不变；`workspaceFollowBaseline` 完全相等（2 项目、18 未分组、archived/pinned `[]`）。`host-diff.cjs/.json/.txt` 可复算。
- 持久变化：目标行的 `projectionsAsOfSeq` 由 3 推进到 5（两次真实重命名的不可逆 seq 标记）；其他 23 行、workspace baseline、archived/pinned 全等。**这是本切片唯一持久 Host 差异**，已在 `host-diff.*` / 限制披露。
- 只读捕获 helper 两次（before/after）只拉 `session/list` + `workspace/follow` baseline + 只读状态；其配对流程可能刷新 `.credentials.yaml`（非 session/workspace；既有披露）。无其他写。

## 4. 验证 / 构建

- **单测**：`node --test tests/unit/*.test.ts` → **192/192 pass**（20 文件；旧 188 + 新 4）；`session-recent.test.ts` 17/17（旧 13 + 新 4）。新测覆盖：key 确定性/含 sessionId；同 session 下 `listVersion`/`wsTreeRev` 变化 key 必变；title/updatedAt/lastPromptAt/cwd/blank/running/agentAvailable/origin/parent/owner/archived/pinned 每个渲染输入变化 key 必变；同键重命名与项目改名 owner label 场景。
- **构建**：1 次构建（**Build 1 = FINAL**）：`hvigorw assembleHap --mode module -p product=default -p buildMode=debug --no-daemon -p properties.enableSignTask=false`；exit 0；`BUILD SUCCESSFUL in 11 s 180 ms`；33 tasks（17 executed / 16 up-to-date）。warning 仅既有集（PairingApi 34/35、MarkdownView 128/148、ConversationView 301、NativeWorkspacePage 612/621（相对 P1-03e 的 611/620 因 +1 import 行平移；同一既有 warning）、Index 94/184、No signingConfig）；无新 warning/ERROR。
- **安装/绑定**：仅安装一次 `hdc -t 127.0.0.1:5555 install -r <HAP>` 成功；`bm dump` updateTime `1797606813851` = **23:13:33.851 +08**；installTime `1797582584917`（16:29:44.917 +08，原始字段未变）、firstInstallTime `1797501348643`（2026-12-17 17:55:48.643 +08）；冷启动后 Mission **#178** FOREGROUND。**全部 final 证据绑定 build1 的 `ce05d6e7…` HAP**；pre-fix-01..06 绑定旧 P1-03e build3 `3caa97a8…`（修复前复现，非最终 HAP）。
- **HAP**：`app/entry/build/default/outputs/default/entry-default-unsigned.hap`；3,669,608 B；mtime 2026-12-18 23:13:28.451 +08；sha256 `ce05d6e70f89cdcb36933ac8bba27d49c63f0d7ccbf17e882eb8af16221cf641`。原始构建日志/测试日志在 `%TEMP%`（未入库），事实见 `build.txt`、`unit-tests.txt`。
- **证据卫生**：作者 leak-scan（见 `leak-scan.txt`）0 高风险 + 1 既有 P0-06 baseline；15 JPEG 逐张目视，无 token/cookie/pairing code/真实用户路径/full deviceId；host 快照已脱敏（`%TEMP%`、公开 origin）。

## 5. 证据文件（15 JPEG + 15 dump + 文本）

| 文件 | 说明 |
|---|---|
| `pre-fix-01-baseline-recent.jpeg` / `ui-pre-fix-01-baseline-recent.txt` | 旧 HAP 23:11:13 最近基线 10/24；行 1 新会话、行 2 P1-04c 重命名核对 |
| `pre-fix-02-longpress-menu.jpeg` / `ui-pre-fix-02-longpress-menu.txt` | 旧 HAP 长按行 2 → 会话操作菜单（只读打开） |
| `pre-fix-03-rename-dialog-prefill.jpeg` / `ui-pre-fix-03-rename-dialog-prefill.txt` | 旧 HAP 重命名对话框预填 P1-04c 重命名核对 |
| `pre-fix-04-rename-filled.jpeg` / `ui-pre-fix-04-rename-filled.txt` | 旧 HAP 清空后输入 R-L1-check；保存标题 enabled |
| `pre-fix-05-rename-accepted-banner.jpeg` / `ui-pre-fix-05-rename-accepted-banner.txt` | 旧 HAP 单次提交 → banner 已重命名并回读 R-L1-check（seq 4 · 74 ms） |
| `pre-fix-06-stale-row-after-rename.jpeg` / `ui-pre-fix-06-stale-row-after-rename.txt` | **旧 HAP stale 行**：banner R-L1-check，行仍 P1-04c 重命名核对（R-L1 复现） |
| `final-01-fixed-coldstart-tree.jpeg` / `ui-final-01-fixed-coldstart-tree.txt` | 新 HAP 冷启动项目树 24/2/18；刷新 23:13 · 38 ms |
| `final-02-recent-after-restart.jpeg` / `ui-final-02-recent-after-restart.txt` | 新 HAP 进最近：行 2 R-L1-check（读回 Host 标题） |
| `final-03-rename-dialog-prefill.jpeg` / `ui-final-03-rename-dialog-prefill.txt` | 新 HAP 重命名对话框预填 R-L1-check |
| `final-04-rename-cleared.jpeg` / `ui-final-04-rename-cleared.txt` | 新 HAP 清空输入；保存标题 disabled |
| `final-05-rename-filled-restored-title.jpeg` / `ui-final-05-rename-filled-restored-title.txt` | 新 HAP 输入原题 P1-04c 重命名核对；保存标题 enabled |
| `final-06-rename-accepted-banner.jpeg` / `ui-final-06-rename-accepted-banner.txt` | 新 HAP 单次提交 → banner 已重命名并回读原题（seq 5 · 72 ms） |
| `final-07-row-refreshed-restored-title.jpeg` / `ui-final-07-row-refreshed-restored-title.txt` | **新 HAP 同键刷新**：滚回行 2 立即显示原题；R-L1-check 不再出现 |
| `final-08-banner-dismissed.jpeg` / `ui-final-08-banner-dismissed.txt` | 新 HAP 关闭 banner 后行 2 原题稳定 |
| `final-09-recent-top-final.jpeg` / `ui-final-09-recent-top-final.txt` | 新 HAP 滚顶最终 10/24；行 1 新会话、行 2 原题；无 banner/菜单/对话框 |

其他：`device-facts.txt`、`hap-facts.txt`、`build.txt`、`unit-tests.txt`、`ui-evidence-summary.txt`、`host-before.json`、`host-after.json`、`host-diff.cjs/.json/.txt`、`leak-scan.cjs/.txt`、`manifest.txt`。

## 6. 保留限制（明示；不称已验证）

- **只设备验证了「重命名成功 → 最近行标题同键刷新」**。刷新改变 updatedAt/blank/running、项目改名影响 owner 标签、archived/pinned 翻转、快速连续重命名等由纯函数 key 组合单测/静态覆盖，**未设备注入**。树分组行既有 `projectRenderKey`（P1-03a）未在本轮重测改行为；本轮仅 flat recent rows。
- **非 P1-05 完整**：仅 440vp 深色单栏；未做旋转/折叠/浅色/大字体/A-B 快切 20 次/草稿与锚点保持/后台任务不取消；无 360/720/1024/1280vp 窗口；无断线/拒绝访问注入。
- **只 1 个会话、1 次成功重命名路径**；错误/拒绝/回读失败/重试/连点未设备注入（沿用既有 P1-04c 代码/单测披露，本轮未重测）。
- **真实 Host 写 2 次**：W1 在旧 HAP、W2 在新 HAP；最终 title/updatedAt/blank/workspace 全恢复，但目标行 `projectionsAsOfSeq` 3→5 为不可逆持久标记；其余 23 行不变。非空 archived/pinned/origin 数据未变。
- 旧 HAP 复现证据与最终 HAP 证据是**两次安装的顺序对照**，非同一进程内 A/B；旧 HAP 预填清空/ASCII 输入与新 HAP 中文注入路径不同（仅输入方式，不影响 key 逻辑）。
- **披露补充（N-L2，red 低项；继承限制）**：无 raw RPC/mux 帧、无 raw uitest JSON 入库、旧 P1-03e build3 HAP 已不在盘/未保留（旧 HAP 的 hash/size/时间/updateTime 为作者既有记录/证据）；写台账由 host-before/after 快照 + 两次 banner seq4/5 + `projectionsAsOfSeq` 3→5 + 代码 diff 共同支撑，**无 raw 帧不能排除被拒/不可见写**（但无其它行/workspace 变化；2 次显式用户点按为作者观察）；1 build/1 install 与时间线为作者记录（build.txt/unit-tests.txt/dump 与 host capturedAt 对照）。
- **R-L1 关闭（按原缺陷定义）**：P1-03e README §6 L14/§7 的 R-L1 文本是当时未修历史；本切片已修并设备验证「重命名成功→最近行标题同键刷新」；其余 key 输入仅单测/静态，保留限制见上文与 §4Q.4。
- **line endings 边界（收口自检）**：`red-audit/hash-check.txt` 为 red 交付的 CRLF 文本（worktree 1,615 B，与 red 快照一致），Git `text/eol=lf` 将其规范化为 LF blob（1,597 B）；其余 15 个 red 文件与 44 个作者文件（含 manifest）blob=worktree。未修改 red 工作树字节；fresh checkout 上按该文件 blob 重算会与 manifest 不同，核验以 worktree/red 快照为准。
- **N-L3（低；健壮性/性能观察；不阻断，后续加固）**：`recentRowRenderKey` 以裸 `\u001f` 拼接、owner 内嵌 `\u0002` 未转义（实际 host 无控制字符、24 行 key 全唯一；title/owner/cwd 含 U+001F 时理论可碰撞）；`recentRowKey` 每行调用 `recentOwnerGroup`→`treeBrowser()`，全局 revision 刷新重建全部可见行（24 行小切片未观察问题、未测性能）；后续可改长度前缀/JSON tuple + owner 缓存，不构成本切片 must-fix。
- **P1-03d MF-1（0 Host 项目不能注册首个项目）仍未修**；P1-03 主机标识/连接详情/设置/项目置顶与会话手动排序、P1-04 待处理/未读/删除确认/服务端分页/搜索、P1-05 完整、P2-04 完整仍未做；P1 三框/P2 六框 `[ ]`；原生实验预览、不默认 native；Web 未改。

## 7. red 独立复核

**结论：通过（有保留，仅切片）；未决 must-fix 0 项；R-L1 关闭；不计 P1-03/04/05 完成。**（red-verifier，task-32，只读；2026-12-18 23:21 +08；对象 HEAD `f267118f16ae814b81d2f7a82ec4c01000c259c5` / feat `826105d05759383d6d32d662acb7a20a0205eaee` / 基线 `9d0fcff…`；red-audit 16 文件。）独立 192/192 单测（20 文件；recent 17/17）、逻辑 30/30、静态 16/16、证据 26/26、Host 8/8；15 JPEG 逐张目视 + 15 dump；red leak 终扫 pass=true（1557 文本 / 0 命中 / 0 high-risk / 0 new path / 0 screenshot）；作者 manifest 43/43、44 作者文件 blob=worktree；历史 52/65/44/55/59/48/66 + P1-03e 56 全绿。**R-L1 关闭依据**：key 含两 revision + 全部渲染输入；`recentRowKey` owner/archived/pinned 取值正确；`loadSessions()` 成功仅一次 `listVersion += 1` 且在 `finishRenameReadback` 前；设备 pre-fix-06（旧 HAP banner R-L1-check、行仍旧题）vs final-07（新 HAP banner 回读原题、行立即原题）对照成立；final-02 fresh load R-L1-check、final-09 最终 10/24。**保留**：设备仅验证「重命名成功→标题同键刷新」（1 会话/成功路径）；updatedAt/blank/running、owner 改名、archived/pinned、快速连续重命名仅单测/静态，未设备注入；非 P1-05 完整；旧/新 HAP 顺序安装非 A/B；P1-03d MF-1 未修；P1 三框/P2 六框 `[ ]`。
- **N-L1（doc-only，已在本收口修正）**：§9 原写「作者 41 项」→ 实际 **43 authors + 16 red = 59 entries**（44 作者文件含 manifest）；§7 原写 red 回填 §4Q.5/§4Q.6 → 实际 red 只写 §4Q.5、lead 写 §4Q.6。
- **N-L2（doc-only，已在本收口补披露）**：无 raw RPC/mux 帧/raw uitest JSON/旧 HAP 不在盘；写台账由 host 前后快照 + banner seq4/5 + `projectionsAsOfSeq` 3→5 + 代码 diff 支撑；1 build/1 install 与旧 HAP 绑定为作者记录；详见 §6 披露补充。
- **N-L3（低；健壮性/性能观察；不阻断，后续加固）**：key 裸控制分隔符未转义（实际 24 行 key 唯一、host 无控制字符）、`recentRowKey` 每行重建 `treeBrowser()`、全局 revision 重建全部可见行（小切片无观察问题、未测性能）；不构成本切片 must-fix。
- **red task-33 终稿轻量只读复核（2026-12-18 23:25 +08；只读、未写任何文件；对象 HEAD `ff6faf50f0958d6b37c1f7a22bd27687ef1c4490`）**：**维持通过（有保留，仅切片）；未决 must-fix 0；R-L1 关闭；无新增 must-fix；可进 final record**。核 closure 实际 **23 files +1237/−27**（范围仅 P1-03f 文本/red-audit 16/docs 三份；无源码/tests/HAP/设备/Host/Web/历史证据改动）；manifest 59=43+16、worktree 59/59、44 作者文件 blob=worktree、red 16 worktree=red 交付快照、`hash-check.txt` 仅 CRLF→LF 披露吻合；N-L1/N-L2 已修、N-L3 记录；历史 52/65/44/55/59/48/66 + P1-03e 56 全绿；作者 leak 0 高风险 + 1 既有 baseline、red leak pass；P1/P2 框 `[ ]`；HAP 仍 `ce05d6e7…`/3,669,608 B/23:13:28.451；`git diff --check` clean。
- **N-L4（doc-only 新 low，已在本终稿记录修正）**：acceptance P1-03f 行 lead 自测段后残留旧句“**red 独立复核待做（task-32）**”，与同行 red 通过结论矛盾 → 已删除；其余 red 历史原文（作者 41 项/lead 收口待做/未 commit）与 P1-03d 等历史行保留不改。

## 8. 提交链

- 基线：`9d0fcff2696c6a434879593de71145323883e956`（P1-03e final record；worktree clean）。
- feat（修复 + 单测）：`826105d05759383d6d32d662acb7a20a0205eaee`（23:14:51 +08；3 files +116/−1：session-recent.ts +36、NativeWorkspacePage.ets +20/−1、session-recent.test.ts +61）。
- docs/evidence：`f267118f16ae814b81d2f7a82ec4c01000c259c5`（`docs(native): record P1-03f recent-row refresh fix and regression evidence`，23:17:03 +08；47 files +3273/−1；43 作者 rows + manifest；docs 三份）。
- red 独立复核（task-32，23:21 +08；对象 HEAD `f267118`；只读）：通过（有保留，仅切片）；未决 must-fix 0；R-L1 关闭；N-L1–N-L3 低项；red-audit 16 文件（43+16=59）；不改作者证据/源码/manifest。
- lead 收口：`ff6faf50f0958d6b37c1f7a22bd27687ef1c4490`（`docs(native): close P1-03f recent-row refresh review and sync evidence`，23:23:24 +08；23 files +1237/−27；父 `f267118`）：README §6/§7/§8/§9、docs §4Q.6/§4Q 标题/§0/P1 行/§8、capabilities §18、workspace 注；red-audit 16 原样纳入；manifest 59=43+16；N-L1/N-L2 已修；N-L3 低项；无代码/HAP/设备/Host 变更。
- red task-33 终稿轻量只读复核（23:25 +08；只读、未写文件；对象 HEAD `ff6faf5`）：维持通过（有保留，仅切片）；未决 must-fix 0；R-L1 关闭；无新增 must-fix；N-L4 doc-only 已在本终稿记录修正。
- 终稿记录（2026-12-18 23:26 +08；本提交）：回填收口提交 `ff6faf50f0958d6b37c1f7a22bd27687ef1c4490` / 23:23:24 +08 / 23 files +1237/−27、task-33 结果与 N-L4 doc-only 修正；manifest 重算仍 59=43+16（red 16 未改；作者文本哈希更新）；无源码/测试/HAP/设备/Host 变更；P1 三框/P2 六框 `[ ]`；最终 HEAD 以 git log 为准（其后仅记录本行，SHA 见 git log）。

## 9. 复现 / 验证命令

```powershell
node --test tests/unit/*.test.ts
node artifacts/native/P1-03f/host-diff.cjs
node artifacts/native/P1-03f/leak-scan.cjs
node <temp manifest verifier>
```

证据清单 `manifest.txt`：**59 = 43 作者 + 16 red-audit**（manifest.txt 自身不计；44 个作者文件含 manifest）；已重算并校验 worktree 59/59 sha256/size；44 作者文件（43 rows + manifest）与 HEAD blob 逐字节一致；red-audit 16 文件 worktree 与 red 交付快照逐字节一致；其中 15 个 red 文件与 HEAD blob 一致，`red-audit/hash-check.txt` 由 red 以 CRLF 写入（worktree 1,615 B）、经仓库 `text/eol=lf` 规范化后 HEAD blob 为 LF（1,597 B；red 工作树未改、与 red 快照一致；该文件 blob 哈希与 manifest/red 快照不同，核验以 worktree/red 快照为准）；历史 manifest 52/65/44/55/59/48/66 + P1-03e 56 全绿；final record 仅文档/作者文本变化，条目数仍 59。`docs/native-acceptance.md` 不纳入作者泄漏扫描（含既有 P0 baseline），由 red 全仓复核。
