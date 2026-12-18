# P1-04c 长按会话菜单 + `session/rename` 重命名切片 — red 独立复核

- 复核：red-verifier（只读独立复核；不参与实现、不操作模拟器、不发写 RPC）
- 时间：2026-12-18 20:40–20:50 +08（Asia/Shanghai）
- 对象：HEAD `4d8fab9420ac3e542b8b6e73c62e681c2269e77d`（`docs(native): record P1 rename slice evidence`，20:39:49 +08）
  - 父 feat `894fb52e8910e765b45afde1047215fedc6fda48`（`feat(native): add long-press session menu and rename readback`，20:39:37 +08）
  - 基线 `fba640bc8838b8ba75bc2e19cac38ab918f0b638`（P1-04b 终稿）
  - 最终 HAP `86b647dc4cb71d75004dd0ac6a6cdca4a70a190b3c2276b7cab3b17643893369` / 3,281,324 B / mtime 20:30:40.544 +08；设备 `bm updateTime 1797597059052` = 20:30:59.052 +08；Mission #130 FOREGROUND
- 范围：**仅** P1-04 的「长按会话菜单（当前只有重命名）」+ `session/rename` + `session/list` 标题严格回读 cwd 本机降级切片；不涉及完整 P1-04，更不涉及 P1-03/04/05 收官。

## 1. 结论

**通过（有保留，仅切片）；未决 must-fix：0 项。**

核心可演示与可验证项成立：

1. 长按（500ms）会话行弹出应用内菜单；空白新会话 `session-0eedc011-…` 经一次显式保存发送**一次** `session/rename`，返回并回读 `session/list` 后显示成功横幅 `已重命名并回读：P1-04c 重命名核对（seq 3 · 181 ms）`；标题、`projectionsAsOfSeq` 与 `session/title` 事件三处独立吻合。
2. 全页仅 4 处 `sdk.call`：既有 `session/create`/`session/prompt`/`session/cancel` + 唯一 `session/rename`；`submitRename` 内一个 `.then`/一个 `.catch`，无循环或自动重试；菜单、取消、回读、打开会话、返回、关闭横幅、刷新、冷启动均无写 RPC。
3. 空/纯空白输入禁用保存（`final-03` 设备实测 + 单测）；仅接受有效 `{title,seq}`；仅 `classifyRenameReadback === verified`（列表存在且标题**精确相等**）才显示成功；`title-mismatch`/`missing` 不成功；传输/协议异常/业务拒绝不自动重试。失败/不确定/回读失败路径仅代码+单测，未设备注入（作者已披露，red 确认为限制而非过称）。
4. Host before 23 → after 23：added 0 / changed existing 1 / removed 0；唯一变化是新会话 `title null→P1-04c 重命名核对` 与 `projectionsAsOfSeq 2→3`；`updatedAt 1797595725027`、`blank true`、`running false`、`agentAvailable true`、`formatStatus current` 均不变；`workspace.json` 未写；P2-04a 主会话仍 162/18/15/0/123。
5. 独立只读 fresh `session/list` 23 行与作者 `host-list-after.json` 脱敏后 23/23 逐字段相等；独立解码新会话 JSONL 为 3 zstd 帧 / 5 行 / 4 事件（seq 0..3），seq 3 为 `session/title` `{title:"P1-04c 重命名核对",messageSeqs:[],source:{kind:"user"}}`；history view 4/0/0/0/4、entries 0。
6. 独立单测 **133/133**、0 fail；本地 HAP sha/大小/mtime 与 `hap-facts.txt` 一致；HAP mtime→updateTime→UI/JSONL 时间线自洽；历史 P1-03a 52/52、P2-04 48/48、P1-04b 44/44、P2-01 66/66 与 P1-04b 20:08 快照字节未被本切片改动。

**低项（均不阻断，交 lead 决定收口时措辞/披露处理）：**

- **L1（证据归属/措辞）**：P1-04c 的 12 图与 12 dump 只覆盖可见视口（`ui-dump.cjs` 过滤 `visible` 节点），没有任何 P1-04c dump 含 B 组 `共 2 个会话 · 空对话 1`，也没有任何一张截图滚动到 B 组；但 P1-04c README §4 的 final-01/09/12（§6 第 5 条亦同）、`device-facts.txt` 与 `ui-evidence-summary.txt`（及 acceptance §4L.2）把 **B 2/1** 写在 UI 实测行里。B 2/1 本身仍被 Host before/after 独立证明（cwd 组 21+2，总 blank 10、A blank 9 ⇒ B 2/blank 1）。建议把 B 2/1 的归属改为 Host 快照，或补一张滚动到 B 的截图；非核心阻断。
- **L2（设备覆盖）**：既有**非空标题**的预填（`renameInput = sessionMenuRawTitle`）仅代码审阅；设备只对 title null 的空白新会话改名，对既有 P2-04a 行只做到打开菜单→取消；验收 §4L.4/README §6 的限制未显式列出这一子情形。建议披露为未设备验证子项。
- **L3（代码边缘，未设备注入）**：`openSessionMenu` 仅被 `createBusy/renameBusy/renameOpen/sessionMenuOpen` 挡住，未挡 `createPhase === 'error'/'uncertain'`；该状态下仍可长按打开菜单/重命名，既有 create pending 保留并在后续 list 成功时再分类。无新增写路径/重复写，低。
- **L4（代码边缘，未设备注入）**：`openRenamedSession` 的 missing 分支会把 `renameNoticeMessage` 改成错误提示，但 `renamePhase` 仍为 `success`，横幅标题仍是 `会话已重命名`；仍可关闭，低。
- **L5（纯逻辑边缘）**：`parseSessionRenameValue` 只校验 `title.trim()` 非空，返回 `dto.title` 原串（不改写）；回读是精确等值，因此若 Host 返回带首尾空白的标题会 `title-mismatch`（偏保守、不会误报成功），低。

另有非阻断说明：`ui-02/03/04/10` 中底层 `新建 [enabled:false]` 是 `isCreateBlocked` 对菜单/对话框/renameBusy 的预期效果（`final-03` 的 `保存标题 [enabled:false]` 才是空输入禁用）；`ui-06` 的 `enabled:false` 是发送按钮。`ui-04` 的 dump 仍含被键盘/对话框遮住的底层节点，本复核对 `ui-04` 只采用截图中实际可见的对话框、输入值、键盘与保存可用状态。

**保留（不阻断，也不声称已做）：** 仅 cwd 本机降级、仅 440vp 深色单栏、仅长按重命名；归档/恢复、删除确认、其他长按动作、项目重命名/删除/排序、待处理/未读、懒加载、`session/search`、`workspace/follow` 等未做；错误/异常/缺字段/`title-mismatch`/`missing`/回读失败/重试/连点仅代码+单测，未设备注入；超长标题、输入法组合、多视口/旋转/折叠/浅色/大字体/TalkBack 未测。唯一写 = 设备上的一次 `session/rename` 是由「静态只有一个 rename 调用 + 一次 UI 成功 + Host 单行 diff + JSONL 新增一个 title 事件」共同证明，未做网络抓包；未重跑 build、未读取已安装包字节（不声称安装包字节一致），未操作 UI、未发写 RPC、未停启 Host、未重装/删会话、未改作者代码/证据/HAP。

## 2. 只读边界与方法

- 只读：`git` 元数据与 blob、作者证据、源码、当前本地 HAP 文件（只读 sha/stat）、hdc 只读 `list targets` / `bm dump` / `aa dump -l` / `date`、`%TEMP%\dsh-native-p04` 的只读 Host `session/list`（`node tools/native-p05/reference.mjs --list`）、只读解码 Host JSONL、只读 workspace.json。
- **未做**：任何 UI 操作/按键、任何写 RPC（create/rename/prompt/cancel/workspace/delete/archive/pin）、重装/卸载/清数据、Host 启动/停止、修改作者 README/manifest/leak/代码/HAP、commit。未重跑 P1-04b 的 `runtime-readback.mjs` 去否定其历史（它读 live JSONL，现为 4 事件；见 §6）。
- 写域仅：`docs/native-acceptance.md` 与 `artifacts/native/P1-04c/red-audit/`。
- 独立复跑：单测只读执行；其余均为复核脚本的只读检查。脚本输出不打印 cwd/完整 deviceId/凭据；fresh raw list 只留 `%TEMP%`。

## 3. 独立数字（与作者对照）

| 项 | 独立结果 | 证据 |
|---|---|---|
| HEAD / feat / 基线 | `4d8fab9` / `894fb52` / `fba640b`；feat 仅 3 源文件（`session-rename.ts` 新增、test 新增、`NativeWorkspacePage.ets` +597/−5） | `hash-check.txt` |
| HAP / build / 单测 | sha `86b647dc…`、3,281,324 B、mtime 20:30:40.544；`BUILD SUCCESSFUL in 9 s 229 ms`（33 tasks，17 executed/16 up-to-date）；**133/133 pass / 0 fail**（旧 122+新 11） | `hash-check.txt`、`unit-tests-red.txt` |
| 源码规模 | `session-rename.ts` 122 行；`session-rename.test.ts` 132 行/11 测；`NativeWorkspacePage.ets` 3946 行；全页 `sdk.call` 4 处（create/rename/prompt/cancel），唯一 rename 1 处 | `static-check.txt`、`logic-check.txt` |
| 设备 | `installTime 1797582584917` 不变；`updateTime 1797597059052` = 20:30:59.052；Mission #130 FOREGROUND / AbilityRecord #222；hdc date 20:41:37 CST | `host-device-check.txt` |
| Host fresh list | 23 会话/2 项目；cwd 组 21+2；blank 10；running 0；新会话 title `P1-04c 重命名核对`、`blank true`、`running false`、`agentAvailable true`、`updatedAt 1797595725027`、`projectionsKind sequenced`、`projectionsAsOfSeq 3`、`formatStatus current`；与作者 after 23/23 深等 | `host-device-check.txt`、`evidence-check.txt` |
| before→after | 23→23；added 0 / changed existing 1 / removed 0；仅 title 与 asOfSeq 变化；其它字段不变 | `evidence-check.txt`、`runtime-check.txt` |
| 新会话 JSONL | 3 帧 / 5 行 / 4 事件 / seq 0..3 连续；types 3 init + `session/title`；seq3 title/source user/messageSeqs []；view 4/0/0/0/4、entries 0；文件 490 B、mtime 20:33:06.128 | `runtime-check.txt` |
| P2-04a 主会话 | 59 帧/163 行/162 事件 seq 0..161；view 162/18/15/0/123；entries 49；18 human rpcId distinct 且 count=1；离线草稿 0；`updatedAt` 等行字段不变 | `runtime-check.txt`、`evidence-check.txt` |
| workspace.json | 1,243 B；sha `ae59e6da…` 未变；mtime 2026-12-17T15:34:16.226Z；2 workspaces、成员 3/2；archived/pinned []；新会话非官方成员；未写 | `runtime-check.txt` |
| manifest/历史 | P1-04c 作者-only **39/39**（0 bad/uncovered/missing；blob exact 37 + LF 归一 2）；P1-03a **52/52**、P2-04 **48/48**、P1-04b **44/44**、P2-01 **66/66**；基线→HEAD 只改 P1-04c 作者文件 + 3 源文件 + 3 docs；四个历史目录字节未变 | `hash-check.txt` |
| 全仓泄漏（最终） | repo 文本 1307 / P1-04c 文本 42 / P2 scope 60 / known values 431 / 命中 0 / 高-risk 0 / 新 user-path 0 / 截图字节 0/0 / pass true（最终数值以 `leak-audit.txt/.json` 为准） | `leak-audit.txt/.json` |

## 4. 逐图 / 逐 dump（12 张均已目视；12 dump 均已程序化核对）

时间均为 dump `Generated`：20:31:19、20:32:23、20:32:31、20:32:44、20:33:09、20:33:19、20:33:29、20:33:40、20:33:47、20:33:55、20:34:02、20:34:12；截图均 1320×2232 JPEG、sha/size 与作者 manifest 逐一匹配；12 dump 全 LF。

| 图 | red 核对结果 |
|---|---|
| 01 baseline | 列表 23/2、A 21/9（B 不在视口，见 L1）；首行 `新会话`/空对话/更新 20:08；刷新 20:31·23ms；无横幅/菜单/输入框；`新建` 可用。截图与 dump 一致。 |
| 02 长按菜单 | 菜单 `会话操作`、`新会话`、`same-name · %TEMP%\…\a\same-name`、`Session ID：session-0eedc011-2…`、`重命名会话`、`取消`、note（仅重命名/归档恢复删除未接入）；new row 长按点 (660,1390) 在行 bounds 1307–1480 内；无横幅/无 dialog；`新建 [enabled:false]`（isCreateBlocked）。 |
| 03 空重命名 | dialog `重命名会话`、`当前：新会话 · %TEMP%\…`、空 `rename-input`（无 value）、空标题提示、`保存标题 [enabled:false]`、`取消`、完整 Session ID、note；无横幅；`新建 [enabled:false]`。 |
| 04 填值+键盘 | `rename-input value="P1-04c 重命名核对"`；`保存标题` enabled；80 字节/归一化说明；软键盘节点可见；`取消`；无横幅；`新建 [enabled:false]`（底层）；未保存。截图只采可见对话框/键盘，dump 底层节点不算 UI 明文证据。 |
| 05 成功 | 横幅 `会话已重命名` + `已重命名并回读：P1-04c 重命名核对（seq 3 · 181 ms）` + `打开会话`/`关闭`；23/2、A 21/9；首行改名、`空对话`、更新 20:08、session-0eed…；刷新 20:33·54ms；无菜单/dialog。 |
| 06 历史 | 标题 `P1-04c 重命名核对`、路径 `%TEMP%\…`、`实时流 · 可发送`、`事件 4 · 用户 0 · 助手 0 · 工具 0 · 隐藏 4`、`第 1 页 · 22 ms`、完整 Session ID、空态 `此会话还没有消息` + `只包含会话初始化与标题等元事件（4 条），没有可显示的对话内容。`、Composer `发送` 可见但未发送/停止；无菜单/横幅。 |
| 07 返回 | 刷新 20:33·23ms；23/2、A 21/9；成功横幅仍在且仍是原 `seq 3 · 181 ms`；标题居首；无菜单/dialog。 |
| 08 关横幅 | 横幅消失；刷新仍 20:33·23ms；23/2、A 21/9；标题居首；无菜单；`新建` 可用。 |
| 09 刷新 | 刷新 20:33·48ms；23/2、A 21/9；标题保持；无横幅/菜单；`新建` 可用。 |
| 10 既有行菜单 | 长按 `对话阅读器就绪` (660,1588) → 菜单显示该标题、`Session ID：session-cd93f221-6…`、`重命名会话`/`取消`/note；刷新 48ms；无横幅/dialog；`新建 [enabled:false]`；未进入重命名、未写。 |
| 11 取消后 | 点取消 (660,1893) → 菜单关闭；23/2、A 21/9；`P1-04c 重命名核对` 与 `对话阅读器就绪` 均在；刷新 20:33·48ms；无横幅；`新建` 可用。 |
| 12 冷启动 | `aa force-stop`+`aa start` 后 20:34·31ms；23/2、A 21/9；`P1-04c 重命名核对` 居首；无横幅/菜单/dialog；`新建` 可用；Mission #130 FOREGROUND；B 组不在视口（L1）。 |

补充：`ui-01/02/03` 的 `新会话` 行显示 `更新 12-18 20:08`、空对话标签；`ui-05/07/08/09/10/11/12` 同位置为 `P1-04c 重命名核对`。`ui-03` 的 `新建` 与 `保存标题` 均 disabled；`ui-04` 的 `保存标题` 无 disabled；`ui-06` 的 `发送` 按钮 disabled（空 Composer）。`ui-02/03/04/10` 的 `新建 [enabled:false]` 属 `isCreateBlocked` 设计预期，不是新建功能回归。B 2/1 的归属问题见 L1。

## 5. 源码 / 契约复核

- `session-rename.ts`（122 行）纯函数、仅 `import type SessionSummary`，无 RPC/网络/凭据/存储/定时器：
  - `buildSessionRenameArgs` → `{request:{sessionId,title:title.trim()}}`，仅 2 字段、保留内部空白给 Host 归一；不发明字段。
  - `validateRenameDraft`/`canSubmitRename`：空、纯空白、制表/换行、全角空格（U+3000）均拒绝；非空允许；`canSubmitRename` 与 UI `.enabled` 同源。
  - `parseSessionRenameValue`：仅非空字符串 title（trim 非空）+ 非负整数 seq；拒绝 null/undefined/数组/缺字段/空或空白 title/非字符串/负/小数/字符串 seq/NaN/Infinity，忽略额外字段；不发明 title（L5 保留原串）。11 个单测 + red 独立逻辑检查（含重复 id 首匹配、大小写/空白不等价、失败文案 bounded 120 字符且都含「未自动重试」）。
  - `classifyRenameReadback`：按 sessionId 首个匹配；`missing` / `title-mismatch`（必须**精确**等于 accepted title） / `verified`；重复 id 时首个旧标题 → mismatch，不扫描后项误判成功。
- `NativeWorkspacePage.ets` 关键路径（独立静态断言全部通过）：
  - 长按：`LongPressGesture({repeat:false,duration:500})` → `openSessionMenu(item,group)`；行 `onClick` 首行 `if (sessionMenuOpen || renameOpen) return;`；符合最终-02 菜单行为（未误进历史）。
  - `openSessionMenu` 记录 raw title/fallback 显示标题/cwd/group；`beginRenameFromMenu` 用 `sessionMenuRawTitle` 预填、清 error/message/pending、关闭菜单打开对话框；菜单/取消/打开对话框函数无 `sdk.call`/`loadSessions`。
  - `submitRename`：先 `if (renameBusy || !canSubmitRename(renameInput)) return;` → 目标缺失在 POST 前返回 → `renameBusy=true`/`submitting` → **唯一** `sdk.call('session/rename', buildSessionRenameArgs(...))` → `.then` 中业务错误 → `rejected`（清 pending，可手动重试）；`ok=false` 无 businessError → `uncertain`（不保留 pending）；`ok=true` 解析失败 → `uncertain`；解析成功 → 保存 `pendingRenameId/pendingRenameTitle/renamedSeq` → `phase='readback'` → `loadSessions()`；`.catch` → `uncertain`，清 pending；无 `setTimeout`/重发/循环。
  - `loadSessions` 成功 → `finishRenameReadback(items)`；协议无效/网络失败/异常三路 → `failRenameReadback`（保留 pending、`renameBusy=false`、`renamePhase='uncertain'`）；回读失败时对话框挂在**根 Stack**（`if (this.renameOpen) this.RenameDialogOverlay()`），不依赖 `listLoaded`，因此列表失败仍可见并保留 pending。
  - `finishRenameReadback`：`classifyRenameReadback(items, pendingRenameId, pendingRenameTitle)`；仅 `verified && item` 时关对话框、`phase='success'`、设置 `已重命名并回读：<Host title>（seq <renamedSeq> · <elapsed> ms）`；`title-mismatch`/`missing` 不成功、保留对话框报错并清 pending；不调用 create/rename/loadSessions。
  - `retryRenameReadback`：有 pending 时只置 `readback` 并 `loadSessions()`（回读，不重发 rename）；无 pending 时关对话框并刷新列表；`failRenameReadback` 不自动触发。
  - 防连点/互斥：`renameBusy` guard；输入/主按钮/取消在 busy 时禁用或 `renamePrimaryEnabled` 返回 false；`isCreateBlocked = createBusy/error/uncertain || renameBusy || renameOpen || sessionMenuOpen`；`newSessionInGroup` 在 `renamePhase==='success'` 时清 rename 成功通知；`projectRenderKey` 纳入 `renameBusy/renameOpen/sessionMenuOpen/renamePhase`。
  - 成功横幅仅在 `renamePhase === 'success'` 渲染；打开会话/返回/刷新不在成功态清它；关闭按钮只清成功态；下一次新建或开始重命名清通知；成功横幅在根列表内容前、位于 ForEach 外（进入历史/返回后仍能显示；设备 05/07 证实）。
  - 历史空态：仅当 `historyEntries.length===0` 时显示 `此会话还没有消息` + `只包含会话初始化与标题等元事件（${historyEventCount} 条），没有可显示的对话内容。`；title 事件不计入 user/assistant/tool 计数（view 隐藏 4）；`final-06` 证实。
  - 未改 `composer.ts`/`EntryAbility.ets`/`ConversationView.ets`/`composer.test.ts`/依赖文件；feat diff 仅 3 个既定源/test 文件；页面 hunk 旧行号集合与作者声明一致（17 个 hunk 均在菜单/rename/横幅/底部说明/历史空态区域）。
- 逻辑/Diff 复核方式：`static-check.mjs`（源码/契约）、`logic-check.mjs`（纯函数独立用例）、`hash-check.mjs`（行数/numstat/manifest/history）。

## 6. Host / 运行时 / workspace / 历史封存

- fresh 只读 list（red 独立执行，原始输出仅 `%TEMP%`）：count=23、sessions=23；cwd 组 `[2,21]`、blank 10、running 0；目标行字段见 §3；与作者 `host-list-after.json` 归一化后 23/23 完全相等；作者 before/after 23/23、diff 仅目标 1 行、字段仅 `title` 与 `projectionsAsOfSeq`；`host-rename-readback.json` 的 request 形状为 `{request:{sessionId,title}}`（仅 2 key），与 `host-readback.txt` 的唯一请求一致。
- 新会话独立 JSONL：3 zstd 帧/5 行/4 events，已见 §3；header `id` 匹配目标；`header.cwd === fresh target cwd`（不打印）；事件顺序 `permission/preset → sandbox/mode → approval/policy → session/title`；file mtime 20:33:06.128 与 20:33:09 成功横幅/seq3 时序一致。`runtime-readback.txt` 作者口径（3 帧/5 行/4 事件、主 162/18/15/0/123、workspace 未变）与 red 独立解码一致。
- 主会话独立解码：59 帧/163 行/162 事件 seq0..161；view 162/18/15/0/123、entries 49；18 human rpcId distinct 且 count=1；离线草稿 0/不存在；与 P1-04b 历史 162/18/15/0/123 一致，未被本切片触碰。
- workspace.json：sha/size/mtime 未变（§3）；成员 3/2、archived 0/pinned 0、新会话与主会话均非官方成员；Host 行 diff 与新会话 JSONL 均无 workspace 关系变化 → 重命名只改 title 投影/追加 title 事件，未写官方注册表。
- **P1-04b 历史封存（专门核对）**：
  - baseline `fba640b`→HEAD 仅 P1-04c 作者文件 + 3 源文件 + acceptance/capabilities/workspace；`artifacts/native/P1-03a`、`P2-04`、`P1-04b`、`P2-01` 四个目录 `fba640b..HEAD` 变更均为空；P1-04b 的 44/44 清单（含其 red 16）与 `runtime-readback.txt` 仍为 20:08 的 2 帧/4 行/3 init 事件、无 title；P1-04b README 尚未加「后续状态」（收口允许仅追加说明并重算 manifest/leak，历史证据/图/dump/runtime 文本不动）。
  - P1-04b 的 `runtime-readback.mjs` 是读 live JSONL 的脚本；同一新会话现在多了 seq 3 `session/title`（4 事件）。**red 未重跑该脚本，也不据此否定 P1-04b 20:08 的历史结论**；P1-04c 的 3 帧/4 事件是当前快照，两者时点不同不矛盾。P1-03a/P2-04/P2-01 及 §4I/§4J/§4K.6–4K.7 历史块字节/对照均未改（hash-check 证明 §4I/§4J 字节一致、§4K.6/4K.7 与 baseline trim 相等）。
  - P1 三框/P2 六框仍 `[ ]`；P1-03/04/05 完整未通过；P2 完整未通过；原生仍实验预览、不默认 native。

## 7. 泄漏 / 证据卫生

- 全仓扫描（red 最终，见 `leak-audit.txt/.json`）：repo 文本 **1307**、P1-04c 文本 **42**、P2 scope **60**、runtime dirs 3、已知值 **431** 个来源（owner-token/credential-secret/cookie-fingerprint/deviceId/generic/anonymous/p07/temp cookie）；repo text 命中 **0**，high-risk 0（baseline 0/new 0），新 user-path 0；截图 12 张字节 secret 0 / path 0；`pass: true`。
- 既有 user-path 基线仅 2 个文件：`docs/native-acceptance.md` ×21（baseline ×21）与 `docs/native-capabilities.md` ×1（baseline ×1）；P1-04c 文本、red-audit、review、acceptance 新增内容 **0 新路径**（acceptance 的 21 个为历史 P0 既有行；不把真实用户目录写入 review/输出）。P1-04c 的 12 图与 dump 无本机用户目录（cwd 均 `%TEMP%` 或在 fixture 文字中）；作者 `host-list-*` 已脱敏（无 Users/AppData）；raw list/raw dump 仅留 `%TEMP%`。
- 泄漏/日志卫生观察：`runtime-check`/`host-device-check` 输出均不打印 cwd/凭据/完整 deviceId；`evidence-check` 的 fresh 比较在内存做归一化，未打印 raw cwd；red 未加载真实凭据（leak 扫描沿用作者 cookie-file 作为已知值来源，仅用于字面量反查，未打印值）。
- `docs/native-acceptance.md` 与 `docs/native-capabilities.md` 的既有 baseline 路径为历史内容，不在本切片清除；本切片新增文本未新增路径/秘密。

## 8. 产物索引（`artifacts/native/P1-04c/red-audit/`，16 文件）

1. `review.md`（本文件）
2. `unit-tests-red.txt` — 独立 `node --test tests/unit/*.test.ts`：133 tests / 133 pass / 0 fail
3. `runtime-check.mjs` / `runtime-check.txt` — 只读 JSONL + workspace 独立解码
4. `logic-check.mjs` / `logic-check.txt` — `session-rename` 纯函数 11 组断言（0 FAIL）
5. `static-check.mjs` / `static-check.txt` — 源码/契约/行数/调用面/守卫/hunk（0 FAIL）
6. `evidence-check.mjs` / `evidence-check.txt` — 12 图+12 dump+Host 快照+fresh list+作者交叉（0 FAIL；L1 以 low note 记录）
7. `host-device-check.txt` — 只读 HAP/hdc/fresh list/workspace/runtime 事实与时间线
8. `hash-check.mjs` / `hash-check.txt` — HEAD/父链、HAP/build/单测、manifest、历史封存、acceptance 历史块（0 FAIL）
9. `leak-audit.cjs` / `leak-audit.txt` / `leak-audit.json` — 全仓泄漏/证据卫生扫描（pass true）

计数说明：当前 `artifacts/native/P1-04c/` 作者-only manifest **39 entries**（不含 manifest 自身，未纳入本目录 16 个 red 文件）；收口时 lead 纳入 `red-audit/` 16 文件后，期望 **39 + 16 = 55 entries**。red 本轮未改作者 `manifest.txt`/README/leak-scan/code/HAP；未 commit；仅改 `docs/native-acceptance.md` 必要处并新增本目录 16 文件。P1-04c 历史/前序清单：P1-03a 52/52、P2-04 48/48、P1-04b 44/44、P2-01 66/66 当前一致；P1-04b 后续状态说明与 manifest/leak 重算留 lead 收口。收口后最终结论仍为「通过（有保留，仅切片）；无未决 must-fix」，低项 L1–L5 建议在 §4L.7/README 记录处理或披露。
