# P1-04c — 长按会话菜单 + `session/rename` 重命名并回读（单切片）

> **状态：lead 自测 → red 独立复核：通过（有保留，仅切片）；无未决 must-fix（2026-12-18 20:50 +08；对象 HEAD `4d8fab9` / feat `894fb52` / 基线 `fba640b`；HAP `86b647dc…`）。** 本切片仅覆盖 P1-04 的「长按菜单（本次仅重命名）」与「重命名 `session/rename` + `session/list` 回读」、cwd 本机降级列表；**P1-03/04/05 完整项仍未通过，三框保持 `[ ]`**；P2 六框仍 `[ ]`；P0/P1-01/P1-02/P2-01/02/03/P2-04a 与 P1-03a/04a/05a、P1-03b/04b 历史结论不变（P1-04b 新会话在本切片被重命名；其 20:08 快照为历史封存）。原生仍实验预览、未默认切 Web。低项 L1–L5 见 §7/§8（L1 措辞已在收口修正；L2–L5 已披露，不改代码/HAP）。

## 0. 结论

在真实 Host `http://2.0.1.2:3092` 与 P1-04c HAP（`86b647dc…`）的 HarmonyOS 模拟器 `dsh_remote_api26` 上，会话列表每行新增 **500 ms 长按**动作；长按打开底部菜单，当前只提供 **「重命名会话」/「取消」/关闭**，不提供归档/恢复/删除（尚未接 `workspace/follow` 与归档回读）。选择重命名后弹出输入对话框：空/纯空白标题不可提交；提交只发 **一次 `session/rename`** `{request:{sessionId,title}}`，不自动重试；只有响应 `{title,seq}` 有效且随后 `session/list` 回读中该会话标题与接受标题 **完全一致**才显示「会话已重命名」。

- **一次点击 = 一次 `session/rename`**（对 P1-04b 新建的空白会话 `session-0eedc011-2f71-421d-880d-a47817f1bb04`）；Host title `null` → **`P1-04c 重命名核对`**，`projectionsAsOfSeq` 2 → 3；会话 JSONL 从 2 帧/3 事件 → **3 帧 / 1 header + 4 事件**（新增 seq 3 `session/title`，`source.kind=user`、`messageSeqs=[]`）；`extractHistoryView` **4/0/0/0/4、entries 0**。
- **before→after（23 行 → 23 行）**：added 0 / **changed existing 1**（仅目标会话的 `title`、`projectionsAsOfSeq` 两字段）/ removed 0；`blank` 仍 true、`running` 仍 false、`updatedAt` 仍 `1797595725027`（重命名不改更新时间/空对话状态）；A 21 / 空对话 9 由 P1-04c UI dump 可见；B 2/1 与总 blank 10、running 0 由 Host before/after 快照确认（**P1-04c 12 图/dump 只覆盖 A 顶部可见视口，未滚到 B，不能把 B 2/1 归为 UI 实测**）。
- **P2-04a 主会话** `session-cd93f221-697e-4115-b83d-986506a8bf80` 仍 **162/18/15/0/123** 未变；**workspace.json 未写**（sha `ae59e6da…` 不变、成员仍 3/2、新会话仍非官方成员）；无 create/prompt/cancel/workspace/delete 写。
- 设备实测：长按空白新会话 → 菜单 → 重命名空标题禁用 → 输入 `P1-04c 重命名核对`（键盘弹起）→ 保存 → 回读成功横幅（seq 3 · 181 ms）→ 打开历史（4 隐藏事件，空态文案更新）→ 返回（横幅/标题保持）→ 关闭横幅 → 刷新 → 长按既有 P2-04a 行并取消（无写）→ 强停冷启动（标题保持、无横幅）。共 **12 图 + 12 dump**。
- 单测 **133/133**（旧 122 + 新 11）；仅 1 个候选 HAP；仅 3 个源码/测试文件改动；唯一新增写调用 `session/rename`（页面 `sdk.call` 共 4 处：既有 create / prompt / cancel + 本切片 rename）。

## 1. 行为与规则

1. **长按入口**：会话行挂 `LongPressGesture({ repeat: false, duration: 500 })`；触发 `openSessionMenu(item, group)`。行点按仍是打开历史；长按后菜单打开时行 `onClick` 直接返回（不会同时进历史）。原生菜单是应用内底部 sheet（scrim + card），不依赖系统菜单/新权限。
2. **菜单内容**：标题（`sessionTitleOf`，空标题兜底「新会话」）、`项目 · 缩略 cwd`、短 Session ID、**「重命名会话」**、**「取消」**、关闭与 scrim 点击；说明固定写明「当前仅提供重命名（session/rename + 回读）。归档/恢复/删除确认尚未接入 workspace/follow 与归档回读，本菜单不提供。」菜单本身与取消 **不发任何 RPC**（`final-10`/`final-11` 后 Host 无变化）。
3. **打开重命名对话框**：`beginRenameFromMenu` 记录目标 id/显示标题/cwd，输入框预填 **原始 Host title**（空标题即空串，不用兜底标签冒充标题）；显示「当前：<显示标题> · <cwd>」。空/纯空白时 `validateRenameDraft` 提示且 `保存标题` `.enabled(false)`（`final-03` dump `[enabled:false]`）；非空时按钮启用。
4. **服务端归一化**：客户端只 trim + 非空校验，不伪造接受标题；Host 会清理控制字符/折叠空白并按部署 `maxTitleBytes=80` 截断，返回 `{title, seq}`。对话框提示以回读到的标题为准；`parseSessionRenameValue` 严格要求非空 `title` 字符串、`seq` 为非负整数，否则视为协议异常（不成功）。
5. **只发一次**：`submitRename` 仅在用户点「保存标题」时执行；`renameBusy` 期间按钮/取消/输入禁用并忽略重复提交；只有显式成功/失败回调会结束 busy。无自动重试路径。业务拒绝（`businessError` 非空，如 `session/title-invalid`/`session/not-found`/`gateway/bad-request`/`gateway/internal`）→ 对话框保留输入并显示映射文案 `renamePhase='rejected'`，用户可显式改后重试；传输/协议异常 → `uncertain`，不自动重试，提供「回读会话列表」（仅刷新列表，不重发 rename）。
6. **回读验证**：收到 `{title,seq}` 后置 `pendingRenameId/pendingRenameTitle` 并调用 `loadSessions()`；列表成功回调 `finishRenameReadback` 用 `classifyRenameReadback(items, sessionId, acceptedTitle)`：仅 `item.title === acceptedTitle` → `verified`，关闭对话框并显示成功横幅；`title-mismatch`（标题不一致/仍旧标题）→ 对话框报错并仅可「回读会话列表」；`missing` → 同样报错；均不自动重试。列表回读失败（`listLoaded=false`）→ 保留 pending、`renamePhase='uncertain'`、`failRenameReadback` 提示并允许「回读会话列表」；重试成功后再分类（只重读列表，不重发 rename）。若在 `listLoaded=false` 时，对话框在根 `Stack` 之上仍可见（与 create 横幅不同），错误文案明确指向「回读会话列表」。
7. **成功提示**：横幅「会话已重命名」+ `已重命名并回读：<标题>（seq N · X ms）`，提供「打开会话」/「关闭」；不自动打开历史。返回列表/其他 `loadSessions` 成功不清除成功态（实测返回后横幅仍在，`final-07`）；手动「关闭」或下一次新建/重命名开始时清除。冷启动页面重建不保留（`final-12` 无横幅）。
8. **历史空态文案**：因为重命名后会话为 4 个隐藏元事件（3 初始化 + 1 title），空态改为「此会话还没有消息」/「只包含会话初始化与标题等元事件（4 条），没有可显示的对话内容。」（`final-06`）；不把 title 事件当成对话消息。
9. **范围边界**：仍为 cwd 本机降级列表；不接 `workspace/follow`、不读官方项目/成员/归档；不调用 `session/search`；本切片不提供归档/恢复/删除/其他长按动作，不改 `EntryAbility.ets`、`ConversationView.ets`、`composer.ts`。

## 2. 提交 / 构建 / 设备绑定

| 项 | 值 |
|---|---|
| 基线 HEAD（切片前） | `fba640bc8838b8ba75bc2e19cac38ab918f0b638`（P1-04b 收口后 worktree clean） |
| 本切片提交 | 见 §8 收口回填（feat + docs/red 收口后） |
| **最终 HAP** | `app/entry/build/default/outputs/default/entry-default-unsigned.hap` · **3,281,324 B** · mtime **2026-12-18 20:30:40.544 +08** · SHA-256 **`86b647dc4cb71d75004dd0ac6a6cdca4a70a190b3c2276b7cab3b17643893369`** |
| 构建历史 | 仅 1 个候选；无被废弃中间构建/截屏/dump。`build.txt`：`BUILD SUCCESSFUL in 9 s 229 ms`（33 tasks，17 executed / 16 up-to-date）；仅既有 ArkTS 告警（MarkdownView getContext、ConversationView may throw、NativeWorkspacePage animateTo×2、Index getContext×2）；无新增 P1-04c 告警。 |
| 设备安装 | `hdc -t 127.0.0.1:5555 install -r <HAP>` 成功；`bm dump` `updateTime 1797597059052` = **20:30:59.052 +08**；`installTime 1797582584917` 不变；`firstInstallTime 1797501348643`；之后 `aa force-stop/start` → **Mission #130 FOREGROUND**（`aa dump -l`；与 P1-04b 的 #129 不同，mission 编号随冷启动变化）。 |
| 设备 | `dsh_remote_api26` / `127.0.0.1:5555` / HarmonyOS 7.0.0 / API 26 / 1320×2232 物理像素 / VirtualWidth 440, VirtualHeight 744 / 深色单栏手机布局。 |
| Host / runtime | `http://2.0.1.2:3092`；runtime `%TEMP%\dsh-native-p04`；Host 未停/未启/未重装；Host 快照 23 会话 / 2 项目（A 21/9 与 UI 一致；B 2/1 仅 Host 快照可见，UI 12 图/dump 未滚到 B）；唯一设备写 = 一次 `session/rename`。 |
| 单测 | `node --test tests/unit/*.test.ts` → **133 pass / 0 fail**（旧 122 + `session-rename.test.ts` 11；`unit-tests.txt`）。 |

### 起始 Host 状态（before）
`host-list-before.json`（20:30:56.319 +08 抓取，脱敏）：23 会话、2 cwd 组（a/same-name 21、b/same-name 2）、blank 10、running 0。目标新会话（P1-04b 创建）title `null`、blank true、running false、agentAvailable true、`updatedAt 1797595725027`（20:08:45.027）、projectionsKind `sequenced`、asOfSeq 2、formatStatus `current`。

## 3. 变更文件

| 文件 | 变更 |
|---|---|
| `app/entry/src/main/ets/core/sessions/session-rename.ts`（新，**122 行**纯 TS） | `buildSessionRenameArgs`（精确 `{request:{sessionId,title}}`，trim）；`validateRenameDraft`/`canSubmitRename`（空/纯空白拒绝）；`parseSessionRenameValue`（严格 `{title,seq}`，seq 非负整数）；`classifyRenameReadback`（`verified`/`title-mismatch`/`missing`）；`describeRenameFailure`（title-invalid/not-found/bad-request/internal/通用，带未自动重试说明、截断 detail）；只 `import type SessionSummary`，无 RPC/网络/凭据/存储/定时器。 |
| `tests/unit/session-rename.test.ts`（新，**132 行 / 11 测**） | args 精确形状/trim/保留内部空白不加字段；空/纯空白/全角空格拒绝；value 接受 seq 0/额外字段忽略、拒绝空/非字符串/缺 seq/负/小数/字符串 seq；回读 verified/mismatch（空标题旧值、不同标题）/missing；title-invalid 文案含可见字符提示且不称成功；not-found/bad-request/internal/generic 均含未自动重试；generic detail 截断 bounded。 |
| `app/entry/src/main/ets/workspace/NativeWorkspacePage.ets`（**+597/−5，现 3946 行**） | 导入 rename 纯模块；新增状态（`sessionMenuOpen/id/title/rawTitle/group/cwd`、`renameOpen/Input/Busy/Phase/Error/Message/Target...`、`renamedSeq`、notice、pending private）；`openSessionMenu/closeSessionMenu/beginRenameFromMenu/closeRenameDialog/submitRename/failRenameReadback/finishRenameReadback/retryRenameReadback/dismissRenameNotice/openRenamedSession` 与 `renamePrimaryLabel/Enabled/ReadbackOnly`；`loadSessions` 失败/异常/无效调用 `failRenameReadback`，成功调用 `finishRenameReadback`；`projectRenderKey` 纳入 rename/menu 状态；`isCreateBlocked` 在菜单/对话框/renameBusy 时禁用新建；`newSessionInGroup` 开始清 rename 成功横幅；会话行 `LongPressGesture` + `onClick` 守卫 + accessibilityText；`SessionActionOverlay`/`RenameDialogOverlay` 根 Stack 挂载；成功横幅；底部说明更新；历史空态文案更新。**无 EntryAbility/ConversationView/composer.ts 改动；无新依赖/凭据/WebView；`sdk.call` 全页 4 处：既有 create/prompt/cancel + 本切片唯一 `session/rename`（行 1075）。** |

## 4. 设备实测（12 图 + 12 dump；`final-01..12` / `ui-01..12`）

> 时间 = 截图采集时间（原始 screenCap 文件 mtime）；每个 `ui-*.txt` 的 `Generated` 与之一致。全部 1320×2232 JPEG；`ui-dump.cjs` 为 dump 文本转换器（可见 Text/TextInput/Button/Image/Row/Scroll + 有文本/id 节点；`[id]` 为 raw accessibilityId；TextInput 值入 dump；`[enabled:false]` 标注）。全部 12 张已目视；详细摘录见 `ui-evidence-summary.txt`。

| 图 / dump | 实测 |
|---|---|
| `final-01-baseline.jpeg` / `ui-01-baseline.txt` | 新 HAP 冷启动基线：23/2；A 21/9；`新会话`（空对话）居 A 首；更新 20:08；刷新 20:31 · 23 ms；无横幅/菜单；键盘收起。B 组在视口下方（仅 Host 快照 2/1，UI 未显示）。 |
| `final-02-longpress-menu.jpeg` / `ui-02-longpress-menu.txt` | 长按新会话行（660,1390）→ 菜单：会话操作 / 新会话 / same-name · %TEMP%…\a\same-name / Session ID 短 / 重命名会话 / 取消 / 范围说明；未进入历史；无写。 |
| `final-03-rename-empty-disabled.jpeg` / `ui-03-rename-empty-disabled.txt` | 点重命名会话（660,1725）→ 输入为空；占位「输入新标题（留空不提交）」；空标题提示；`保存标题 [enabled:false]`；取消；未发 RPC。 |
| `final-04-rename-filled-keyboard.jpeg` / `ui-04-rename-filled-keyboard.txt` | `uitest uiInput inputText` 输入 `P1-04c 重命名核对`；TextInput 值入 dump；键盘弹起；保存标题启用；归一化/80 字节说明；尚未保存。 |
| `final-05-renamed-success.jpeg` / `ui-05-renamed-success.txt` | 点保存（516,1012）→ 一次 rename；横幅 `会话已重命名` + `已重命名并回读：P1-04c 重命名核对（seq 3 · 181 ms）`；打开会话/关闭；刷新 20:33 · 54 ms；23/2；A 21/9；标题行更新仍 20:08（updatedAt 不变）、空对话标签仍在。 |
| `final-06-history-4events.jpeg` / `ui-06-history-4events.txt` | 点打开会话（204,1273）→ 历史标题 `P1-04c 重命名核对`；实时流 · 可发送；事件 4 · 用户 0 · 助手 0 · 工具 0 · 隐藏 4；第 1 页 · 22 ms；空态「只包含会话初始化与标题等元事件（4 条）…」；Composer 可见；未发送/停止。 |
| `final-07-back-list-banner-persisted.jpeg` / `ui-07-back-list-banner-persisted.txt` | 返回（189,359）→ 刷新 20:33 · 23 ms；23/2；A 21/9；成功横幅仍在（原 seq 3 · 181 ms）；标题行仍首；无写。 |
| `final-08-banner-dismissed.jpeg` / `ui-08-banner-dismissed.txt` | 点关闭横幅（427,1273）→ 横幅消失；23/2；A 21/9；标题仍在首；刷新仍 20:33 · 23 ms（无新列表请求）。 |
| `final-09-refreshed.jpeg` / `ui-09-refreshed.txt` | 点顶栏刷新（1094,205）→ 刷新 20:33 · 48 ms；23/2；A 21/9；`P1-04c 重命名核对` 保持；无横幅。B 组不可见（仅 Host 快照 2/1）。 |
| `final-10-menu-existing-session.jpeg` / `ui-10-menu-existing-session.txt` | 长按既有 P2-04a 行 `对话阅读器就绪`（660,1588）→ 菜单显示该标题与 `session-cd93f221-6…`；同一重命名/取消/范围说明；未发 RPC。 |
| `final-11-menu-cancelled.jpeg` / `ui-11-menu-cancelled.txt` | 点取消（660,1893）→ 菜单关闭；列表不变 23/2、A 21/9；两行标题不变；刷新 20:33 · 48 ms；无横幅；无写。 |
| `final-12-after-restart.jpeg` / `ui-12-after-restart.txt` | `aa force-stop` + `aa start` 冷启动 → 刷新 20:34 · 31 ms；23/2；A 21/9；`P1-04c 重命名核对` 居 A 首；无横幅；Mission #130 FOREGROUND；设备停留此默认分组列表（无覆盖层/查询/筛选；A 展开，B 在视口下方；键盘收起）。B 2/1 仅 Host 快照确认。 |

> **L1 证据归属更正（red 复核低项，收口修措辞）**：P1-04c 12 图/dump 仅覆盖可见视口（A 顶部；A 共 21 行，未滚到 B 组），**无任何 P1-04c 图/dump 显示 B 组「共 2 个会话 · 空对话 1」**。因此上表及各摘要只把 `23/2、A 21/9、刷新耗时、标题行/横幅/菜单` 归为 UI 实测；**B 2/1、总 blank 10、running 0 均由 Host before/after 快照独立确认**（`host-list-before/after.json`、`host-rename-readback.json`；red 独立只读回读一致）。P1-04b 时的 B 排布或其 23 会话计数仍为历史；本切片没有新增 B 截图。

## 5. 证据清单（本目录；作者文件）

- 文档：`README.md`、`hap-facts.txt`、`device-facts.txt`、`ui-evidence-summary.txt`、`host-readback.txt`。
- UI：12 张 `final-*.jpeg` + 12 份 `ui-*.txt` + `ui-dump.cjs`（转换器；raw `uitest dumpLayout` JSON 仅留 `%TEMP%`）。
- Host：`host-list-before.json`（23 行，脱敏；`capturedAt` 20:30:56.319 +08）、`host-list-after.json`（23 行，脱敏；20:34:16.025 +08）、`host-rename-readback.json`（diff、字段级变化、目标前后、workspace 注册表哈希/成员、P2-04a main 相等标志）。
- 运行时：`runtime-readback.mjs`（只读解码 `%TEMP%\dsh-native-p04` JSONL；不打印 cwd 路径/不加载凭据）+ `runtime-readback.txt`。
- 构建/测试：`build.txt`、`unit-tests.txt`（133 pass）。
- 作者扫描：`leak-scan.cjs` / `leak-scan.txt`（范围：P1-04c 作者文本 + 改动 docs/sources + 前序 README 后续状态；排除 `red-audit/`、`manifest.txt` 自身；JSON 转义用户路径也扫描）。
- 收口时新增：`manifest.txt`（作者 + 原样纳入的 `red-audit/`）与 `red-audit/`（由 red 独立写入；见 §7/§8）。

### Host / 运行时 / 工作区关键数字
- before 23 → after 23；**added 0 / changed existing 1 / removed 0**；changed = `session-0eedc011-2f71-421d-880d-a47817f1bb04`，字段仅 `title`（null→`P1-04c 重命名核对`）与 `projectionsAsOfSeq`（2→3）；`updatedAt 1797595725027`、`blank true`、`running false`、`agentAvailable true`、`formatStatus current`、cwd 均不变。
- 新会话 JSONL：**3 zstd 帧 / 5 行（1 header + 4 events）**；seq 0..3 连续；类型 `permission/preset`、`sandbox/mode`、`approval/policy`、`session/title` 各 1；`session/title` seq 3 = `{title:"P1-04c 重命名核对", messageSeqs:[], source:{kind:"user"}}`；history view **4/0/0/0/4、entries 0**。
- P2-04a 主会话：**162/18/15/0/123** 不变；18 human rpcId 全 distinct/count=1；离线草稿不在 JSONL。
- workspace.json：**1,243 B / sha `ae59e6da257da903ed61b6bf064c0ecadb626b7759807dfa8f0a3ed31dfb7517` / mtime 2026-12-17 23:34:16 +08 未变**；2 workspaces、成员 3/2、archived 0、pinned 0；新会话与 P2-04a 主会话均非官方成员。
- 作者 leak-scan（交付时点）：**33 文本 / 0 high-risk / 既有 P0-06 基线 1**；12 图人工审阅；无新用户目录路径/凭据；无 red-audit 纳入前的 interim 数字（red 复核时其全仓扫描覆盖 acceptance/red-audit）。

## 6. 限制与诚实缺口

1. **P1-03 / P1-04 / P1-05 仍全部未通过**：本切片仅 P1-04 的「长按菜单（只含重命名）」+ `session/rename` + `session/list` 标题回读。**远非 P1-04 完整**：归档/恢复、删除确认（rc.3 无 `session/delete`，仅归档）、长按菜单里的其他动作、项目重命名/删除/排序、待处理/未读、稳定键 `LazyForEach`/分页懒加载、`session/search`、`workspace/follow` 官方项目树/成员/归档回读、P1-05 回归（A/B 快切 20 次、旋转/折叠/多视口/浅色/大字体/TalkBack 等）均未做。
2. **错误/边界仅代码 + 单测，未设备注入**：`session/title-invalid`、not-found、bad-request、internal、传输/协议异常（uncertain）、响应缺有效 title/seq、`title-mismatch`、`missing`、`session/list` 回读失败、回读失败重试、业务拒绝后的手动重试、双击/重复提交均未在设备上实际触发；设备实测了成功路径、空输入禁用与菜单取消。**无自动重试**由代码/单测与一次实测响应共同支撑；不把未测分支写成已测。**L2（设备覆盖）**：既有**非空标题**的对话框预填（`renameInput=sessionMenuRawTitle`）仅代码审阅 + 单测；设备只对 title null 的空白新会话走完重命名，既有 P2-04a 行只做了菜单 → 取消，未在设备上打开其重命名对话框。
3. **只有 440vp 深色单栏成功路径**；未测多视口/横屏/折叠/浅色/大字体/TalkBack；重命名对话框在软键盘弹起时布局已截图（`final-04`），但未测旋转/超长标题输入/输入法中文组合（注入为 `uitest uiInput inputText` 直接文本）。
4. **P1-04b 历史快照不再代表当前 Host**：P1-04b 的 20:08 证据记录新会话 title null、3 个隐藏事件、旧空态文案；本切片用同一新会话做了一次真实重命名 → 当前 title `P1-04c 重命名核对`、4 个隐藏事件、空态文案更新。P1-04b 的图/dump/JSONL 快照/manifest 原样封存，收口时仅在其 README 追加后续状态说明并重算 manifest/leak；**不要用 P1-04b 的 `runtime-readback.mjs` 重跑结果否定其历史记录**（该脚本读 live JSONL，当前会看到 4 事件；P1-04c `runtime-readback.*` 是当前快照）。
5. **Host 夹具变化**：新会话保留并已改名（无 delete 接口，未清理）；Host 仍 23 会话 / 2 项目 / blank 10 / running 0（A 21/9、B 2/1）。P1-03a/P2-04 的 22 会话旧快照为历史封存；P2-04a 主会话未改。
6. **workspace 官方关系不覆盖**：新建未带 workspaceId（P1-04b）；重命名只追加 session/title，不改 workspace.json（本切片只读哈希验证成员仍 3/2；新会话仍非官方成员）；界面分组仍按 cwd 本机降级。
7. **仍非默认切换**：原生为实验预览，未红队复核不默认切 native；Web 模式未改。
8. **无秘密/新依赖**：无 owner URL/token/cookie/pairing code/完整 deviceId/本机用户目录进入证据（cwd 统一 `%TEMP%`；raw `--list` 与 raw dump JSON 仅留 `%TEMP%`；`host-list-*` 为脱敏副本）；`leak-scan` 不加载真实凭据，red 需用其全仓扫描（含 `docs/native-acceptance.md` 与 red-audit、12 图字节）复核。
9. **red 低项 L3–L5（代码边缘，均未设备注入；保留并披露，不改代码/HAP）**：**L3** `openSessionMenu` 未挡 `createPhase==='error'/'uncertain'`（只挡 `createBusy/renameBusy/renameOpen/sessionMenuOpen`）；create pending 保留，后续 list 成功会再分类；无新写路径。**L4** `openRenamedSession` 的 missing 分支把 `renameNoticeMessage` 改为错误但 `renamePhase` 仍 `success`，横幅标题仍「会话已重命名」；可关闭、未注入。**L5** `parseSessionRenameValue` 原样返回 `dto.title`（仅 trim 校验非空）；回读精确等值，若 Host 返回首尾带空白标题会 mismatch（保守、不误报成功）。以上均不阻断本切片通过（有保留）。

## 7. 独立复核（red-verifier）

> **独立结论：通过（有保留，仅切片）；未决 must-fix 0 项**（red-verifier，2026-12-18 20:50 +08，只读；对象 HEAD `4d8fab9420ac3e542b8b6e73c62e681c2269e77d` = feat `894fb52e8910e765b45afde1047215fedc6fda48` + docs `4d8fab9420ac3e542b8b6e73c62e681c2269e77d`；基线 `fba640bc8838b8ba75bc2e19cac38ab918f0b638`；HAP `86b647dc…`/3,281,324 B/20:30:40.544；未 commit）。独立复核报告：[`red-audit/review.md`](red-audit/review.md)、`docs/native-acceptance.md` §4L.6；red 产物 16 文件均在 [`red-audit/`](red-audit/)。

- 独立复跑/复算：**133/133** 单测；HAP sha/size/mtime、设备 `installTime 1797582584917`、`updateTime 1797597059052`（20:30:59.052）、Mission **#130 FOREGROUND**、AbilityRecord #222 一致；只读 fresh `session/list` **23/2（cwd 21+2）/ blank 10 / running 0**，新会话 title `P1-04c 重命名核对`/asOfSeq 3/updatedAt 1797595725027，与作者 after **23/23 深等**；before→after **added 0 / changed existing 1 / removed 0**（仅 title 与 asOfSeq 2→3）；独立解码新会话 **3 帧 / 5 行 / 4 事件 seq3 session/title**（source user、messageSeqs []）、view **4/0/0/0/4**；P2-04a **162/18/15/0/123** 未变、18 rpcId distinct/count=1、离线草稿 0；workspace **1243 B / sha `ae59e6da…` / 成员 3/2** 未变；`host-list-*` 脱敏/深等；12 图逐张目视 + 12 dump 程序化一致；全仓泄漏 **1,307 文本 / 42 P1-04c 文本 / 60 scope / 431 值 / 0 命中 / high-risk 0 / 新 user-path 0 / 12 图字节 0,0 / pass true**；`git diff --check` 0；历史 P1-03a **52/52**、P2-04 **48/48**、P1-04b **44/44**、P2-01 **66/66** 未改；P1-04c 作者-only manifest **39/39**；`§4I/§4J` 与 §4K.6/§4K.7 核对通过；P1 三框/P2 六框仍 `[ ]`。
- **低项（均不阻断，已由 red 记入 §4L.6）**：**L1** P1-04c UI 仅可见视口、无 B 2/1 截图/dump，却有多处把 B 2/1 归为 UI 实测 → **收口在本 README、`device-facts.txt`、`ui-evidence-summary.txt`、`docs/native-acceptance.md` §4L.2/§4L.4 更正为 Host 快照归属**；B 2/1 由 Host before/after 独立证实；未补截图。**L2** 非空标题预填仅代码审阅、设备只改名空白新会话 → 收口在 §6 第 2 条披露。**L3** `openSessionMenu` 未挡 create error/uncertain；**L4** `openRenamedSession` missing 分支消息报错而 `renamePhase` 仍 success；**L5** `parseSessionRenameValue` 原样返回 title、精确等值回读会 mismatch（保守不误报成功）→ 收口在 §6 第 9 条披露，不改代码/HAP。**无未决 must-fix。**
- red 明确保留/未做：仅 cwd 本机降级、仅 440vp 深色单栏；归档/恢复、删除确认、其他长按动作、项目重命名/删除/排序、待处理/未读、懒加载、`session/search`、`workspace/follow` 未做；错误/异常/缺 `{title,seq}`/mismatch/missing/回读失败/重试/连点仅代码 + 单测未设备注入；仅一次 `session/rename` 写（静态唯一调用 + 一次 UI 实测响应 + Host diff 单条变化）。

## 8. 收口（lead，2026-12-18 20:52 +08）

- **结论保持：通过（有保留，仅切片）；无未决 must-fix**（对象 HEAD `4d8fab9` / feat `894fb52` / 基线 `fba640b`；HAP `86b647dc…`/3,281,324 B/20:30:40.544；设备 updateTime 20:30:59.052、Mission #130；**收口不改代码/HAP/设备/Host/历史证据**）。收口提交与终稿见 `docs/native-acceptance.md` §4L.7/§8（lead 收口 + 微回填/recheck 记录）。
- 收口仅改作者文本：`README.md`（状态/§7/§8、L1 归属措辞、L2–L5 披露）、`device-facts.txt`/`ui-evidence-summary.txt`（L1 归属）；重跑 `leak-scan.cjs`（最终作者文本数见 `leak-scan.txt`）并重算 `manifest.txt`。`red-audit/` 16 文件**原样纳入**（未改）；P1-04c manifest 收口应为 **55 = 39 作者 + 16 red**（red 复核时作者-only interim 39/39；收口 README/leak-scan/manifest 文本更新哈希，文件数仍 39 作者 + 16 red = 55）。
- P1-03a（52）、P2-04（48）、P1-04b（44）仅更新 README 后续状态说明（P1-04c HAP 86b647dc…、Host 仍 23/2、A 21/9、B 2/1（Host）、P1-04b 新会话现为 `P1-04c 重命名核对` 4 隐藏事件），并重跑各自 leak-scan / 重算 manifest；**历史 13 图/12 dump/22 会话快照、10 图/17 dump、7 图/7 dump/3 事件 JSONL、red-audit 与 red 结论原样不改**。P2-01 66/66 不动。
- 保留：P1-03/04/05 完整未通过、三框 `[ ]`；P2 六框 `[ ]`；仅 cwd 本机降级、仅 440vp 深色单栏、长按菜单当前仅重命名；错误/异常等未设备注入；归档/恢复/删除确认/其他动作/待处理/未读/懒加载/搜索/workspace/follow 未做；P1-04b 20:08 空白 3 事件快照为历史（当前 4 事件）；原生仍实验预览、不默认切 Web。

> **后续状态（P1-04d，2026-12-18 21:08 +08；仅补充，不改本切片 20:31–20:34 的证据/结论）**：P1-04d 在此之后接入了归档/恢复与 `workspace/follow` baseline（见 [`artifacts/native/P1-04d/README.md`](../P1-04d/README.md)）；P1-04c 的 12 图/12 dump/red 结论/host 快照保持历史封存。当前设备/本地 HAP 为 P1-04d `98d7a7ba…`/3,398,419 B/21:01:37.329，host 仍 23 会话/2 项目，原空白新会话（现 `P1-04c 重命名核对`，4 隐藏事件）在 P1-04d 被归档后恢复，`archivedSessionIds=[]`、`workspace.json` sha 回到 `ae59e6da…`；P2-04a 主会话 162/18/15/0/123 未变。P1-04c 的「归档/恢复未做」已由 P1-04d 单切片补上；删除确认、待处理/未读、分页懒加载、官方项目树等仍未做，P1-03/04/05 完整仍未通过、三框/P2 六框仍 `[ ]`。

> **后续状态（P1-03c，2026-12-18 21:38 +08；仅补充，不改本切片 20:31–20:34 证据/结论）**：P1-04c 的 12 图/12 dump/red 结论/host 快照保持历史封存；P1-04d 后 P1-03c 接入官方项目树，目标会话 P1-04c 重命名核对（session-0eedc011…）在未分组中显示、被归档后恢复（仅 workspace 归档集合，未调用删除/重命名；本切片未直接读其 JSONL）；当前设备/本地 HAP 为 P1-03c 737c3006…/3,439,366 B/21:29:28.857；Host 24 会话/2 项目（B 3、A 3、未分组 18）、archived []、pinned []，新增第 24 个会话 session-814ba92c…（P1-03c 在 B 组按 workspaceId 新建，不可回滚）。历史 23 会话快照与 P1-04d 结论仍为历史。P1-03c 仍仅切片，P1-03/04/05 完整仍未通过、P1 三框/P2 六框仍 [ ]。

> **后续状态（P1-03d，2026-12-18 22:05 +08；仅补充，不改本切片 20:31–20:52 证据/结论）**：P1-03d 在此之后加入 Host 项目管理（`workspace/create`/`rename`/`insertBefore`/`delete` 注册 + 默认未筛选树空项目组），见 [artifacts/native/P1-03d/README.md](../P1-03d/README.md)；长按会话菜单/`session/rename` 行为未改，历史 55 条清单/red-audit 保持封存。当前设备/本地 HAP 为 P1-03d `cc36d5eef46cbcf509c2b0301302fc14e81ade429e078905f23c7bfafd2c3b18`/3,604,230 B/22:00:29.221；Host 仍 24 会话 / 2 项目（B 3、A 3、未分组 18），archived `[]`、pinned `[]`；P1-03d 只对新建空临时项目 alpha（`0e71a541…`）做了 create→rename→下移→上移→delete 注册（另一次 invalid-path create 被拒、状态不变），Host 24 行全程 byte-identical，最终恢复 B→A；历史证据/red-audit/历史结论与清单条目数保持封存（仅追加本注、重跑 leak-scan、刷新 manifest hash/生成时间，条目数不变）。
