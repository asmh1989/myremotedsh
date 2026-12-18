# P1-03f/04f（P1-05 回归）「最近行同键刷新修复（R-L1）+ 同键重命名设备回归」证据

> **状态：作者交付完成（2026-12-18 23:15 +08）；red 独立复核待做；不计 P1-03/04/05 完成；不默认 native；P1 三框/P2 六框 `[ ]`。**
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
- **P1-03d MF-1（0 Host 项目不能注册首个项目）仍未修**；P1-03 主机标识/连接详情/设置/项目置顶与会话手动排序、P1-04 待处理/未读/删除确认/服务端分页/搜索、P1-05 完整、P2-04 完整仍未做；P1 三框/P2 六框 `[ ]`；原生实验预览、不默认 native；Web 未改。

## 7. red 独立复核

**待做**（task-32，对象 = 本作者交付 docs/evidence 提交 HEAD；red 只读；结果回填 §4Q.5/§4Q.6 与本节）。

## 8. 提交链

- 基线：`9d0fcff2696c6a434879593de71145323883e956`（P1-03e final record；worktree clean）。
- feat（修复 + 单测）：`826105d05759383d6d32d662acb7a20a0205eaee`（23:14:51 +08；3 files +116/−1：session-recent.ts +36、NativeWorkspacePage.ets +20/−1、session-recent.test.ts +61）。
- docs/evidence：本作者交付提交（`docs(native): record P1-03f recent-row refresh fix and regression evidence`；见 git log）；后续 red 复核 → lead 收口 → final record 追加在链尾；最终 HEAD 以 git log 为准。

## 9. 复现 / 验证命令

```powershell
node --test tests/unit/*.test.ts
node artifacts/native/P1-03f/host-diff.cjs
node artifacts/native/P1-03f/leak-scan.cjs
node <temp manifest verifier>
```

证据清单 `manifest.txt`：作者 41 项 + red-audit（收口时纳入；以最终清单为准；manifest 自身不计）。`docs/native-acceptance.md` 不纳入作者泄漏扫描（含既有 P0 baseline），由 red 全仓复核。
