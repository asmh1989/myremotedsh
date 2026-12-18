# P2-04a Composer 切片：原生文本发送 / 停止 / 每会话草稿 / 离线保留 / rpcId 对账

> 日期：2026-12-18（UTC+8）；lead 自测证据窗口 **19:16–19:19**；最终 HAP **`2421d8b5…`**（19:16:20.850 构建、19:16:27.402 安装）。
> **状态：lead 自测完成 → red 独立复核：通过（有保留，仅切片）；无 must-fix（2026-12-18 19:31）。P2-04 完整仍未通过、workspace 六个 P2 框仍 `[ ]`。** 本切片只把原生 Composer 从只读占位推进到**文本发送 / 停止 / 进程内每会话草稿**，不改变 P0/P1/P2-01 历史结论，也不把 P2 标为完成。红队结论与回填见 `docs/native-acceptance.md` §4I.6 与 [`red-audit/review.md`](red-audit/review.md)；低项 L1–L4 已在收口处理/披露（见 §6 低项处置）。

> **后续设备状态（P1-03a 起 → P1-04b 起 → P1-04c 起，2026-12-18 20:33 +08；只补充当前状态，不改本切片结论/证据）**：19:49:16.064 +08 设备曾换装 P1-03a HAP **`c3f2a3c4…`**（3,149,022 B；22 会话时点）。**当前（20:08:28.834 +08 起）设备与本机 HAP 均已换为 P1-04b 新建会话切片 `21bd2af2…`**（3,192,926 B，mtime 20:08:26.540，updateTime `1797595708834`，Mission #129）；P1-03a 此前三个中间候选（7e78d8b9…、d71661ea…、4b2f451c…）均已废弃、其截图/dump 已删。P1-04b 通过设备一次 `session/create` 在 A 组 cwd 新建并保留一个空白会话（`session-0eedc011-2f71-421d-880d-a47817f1bb04`，Host title null，仅 3 个隐藏初始化事件），**当前 Host 为 23 会话 / 2 项目（A 21 · 空对话 9；B 2 · 空对话 1；0 running）**；P2-04a 主会话运行时仍为 **162/18/15/0/123**（P1-04b 只读回读确认），本切片 10 张最终 HAP 截图、17 份 `ui-final-*.txt`、`runtime-session-facts.txt`、red 独立审计与受审结论保持封存不改；P2-04a 受审证据为 22 会话时点。本次仅因设备/宿主状态说明重算 `manifest.txt` 与 `leak-scan.txt`（README 哈希变化）；设备当前安装切片见 [`../P1-04b/README.md`](../P1-04b/README.md)，P1-03a 历史 22 会话证据见 [`../P1-03a/README.md`](../P1-03a/README.md)。 **后续（P1-04c 起，2026-12-18 20:33 +08；仅补充当前状态，不改本切片结论/证据与 red 结论）**：设备与本机 HAP 已换为 P1-04c **`86b647dc…`**（3,281,324 B；mtime 20:30:40.544；updateTime 20:30:59.052；Mission #130）；P1-04b 新建的会话已被真实重命名为 `P1-04c 重命名核对`（4 个隐藏事件、title 非 null；JSONL 3 帧/4 事件）。Host 仍 23 会话 / 2 项目（A 21/9、B 2/1（Host）、blank 10、0 running）；P2-04a 主会话仍 **162/18/15/0/123** 未变。本目录 10 图 / 17 dump / runtime / red-audit 与受审结论保持封存不改；本次仅追加本说明并重算 manifest/leak-scan（仍 **48/48**）。P1-04c 仅长按重命名 + 回读切片；**P1-03/04/05 完整仍未通过、三框仍 `[ ]`；P2 六框仍 `[ ]`**；当前安装切片见 [`../P1-04c/README.md`](../P1-04c/README.md)。

## 1. 结论（lead 口径，非红队结论）

- **已做成并设备实测（最终 HAP `2421d8b5…`）**：
  - 对话页底部是真实 Composer（`TextArea` + 发送/停止按钮 + 状态/字数行）；空输入或仅空白时发送禁用；显示「实时流 · 可发送」；列表/侧栏/历史的旧「只读」措辞已改为可发送语义（P0 自检页的「只读」字样保留）。
  - **真实发送闭环**：手机端在真实 Host（`http://2.0.1.2:3092`）的测试会话输入中文短句并点「发送」，消息进入用户气泡、助手回复出现、实时流正常、事件计数增加、草稿清空且输入条恢复禁用发送；随后**不离开不重开**再次输入长 prompt 并发送成功（证明 accepted 守卫释放后可连续发送）。
  - **真实停止**：长回复生成中点「停止」→ Host `session/cancel` 受理 → `turn/end` 到达 → UI 显示「本轮已停止（Host turn/end: aborted）。」与 Host 的「本轮已停止 / 这一轮已被停止，上面的内容保留为已生成的部分。」；停止按钮消失、回到发送；不自动重发、不新增第二个用户消息。
  - **每会话草稿（进程内）**：会话 A 输入两行草稿 → 返回列表 → 打开会话 B（`线性一致性定义与示例`）输入 B 草稿 → 返回 A 草稿原文/换行恢复；B 输入框初始为空。草稿不持久化（force-stop 重启后清空），已在 UI 注明「草稿按会话保留（本次运行内）」。
  - **多行增高**：输入两行草稿（29 字，含一次 `Enter` 换行）后 Composer 明显增高（`final-03`）；高度估算 48vp 起、每行 +20vp、封顶 132vp 及宽字符/换行规则有纯逻辑单测；**最终 HAP 只对两行草稿做了设备目视验证，封顶/超长多行仅单测**。
  - **键盘避让**：`EntryAbility` 将 UIContext 键盘避让设为 `KeyboardAvoidMode.RESIZE`；点输入框弹起系统键盘时，页面缩到键盘上方，Composer 完整可见且顶栏/会话头保留（`final-02`、`final-03`、`final-09`）。
  - **失败保留原文**：飞行模式真实断网后点发送 → 发送失败但不伪报成功，输入原文 21 字保留、错误红字说明「发送结果未知…原文已保留，不会自动重发…」、发送按钮禁用、实时连接断开；恢复网络并点「重连」后实时流恢复、**原文仍在且错误仍提示、事件计数不变**（Host 中没有该草稿文本）。这是传输失败/`uncertain` 分支；见 §5 的确认失败与 rpcId 自动对账的未注入披露。
  - **rpcId**：每次发送用 `util.generateRandomUUID(false)` 作为 `requestId`；请求为 `session/prompt`，`{request:{requestId,sessionId,mode:'queue',content:[{type:'text',text}],clientTimeZone:'Asia/Shanghai'}}`；仅一次 POST、不自动重试、只有严格 `accepted:true` 才清草稿；失败/不确定用 `user/message.data.source.rpcId` 回读对账；`turn/end` 是停止成功的唯一确认。
- **未做成 / 未验证 / 不宣称**：见 §5；尤其是 **完整 P2-04 的模型/Preset/推理参数/排队、附件/图片/语音、`@` 引用、`/` 命令、草稿跨进程持久化、外接键盘与真实中文组合输入、发送中/停止中瞬态、确认失败（4xx/业务错）故障注入、rpcId 自动对账的正向注入、多行消息发送渲染、浅色/旋转/TalkBack/其它页面键盘回归** 均未设备验证或未实现。

## 2. 构建 / 单测 / 设备事实

| 项 | 事实 |
|---|---|
| 最终 HAP | `2421d8b5064b3a4a99668622f1b93bdb929f55cdb9ea29878036fc172949c666` / **3,081,200 B** / **2026-12-18 19:16:20.850 +08**（`artifacts/native/P2-04/hap-facts.txt`） |
| 构建 | `scripts/env/Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned`，exit 0，`BUILD SUCCESSFUL in 7 s 520 ms`；日志 `build.txt`；无新增 ArkTS 错误；警告均为既有（`PairingApi`/`MarkdownView`/`ConversationView` 的既有告警、`NativeWorkspacePage` 旧 `animateTo`、`Index` 旧告警） |
| 单测 | `node --test tests/unit/*.test.ts` → **102 pass / 0 fail**（旧 93 + 新 `tests/unit/composer.test.ts` 9）；完整输出 `unit-tests.txt` |
| 设备 | `dsh_remote_api26`（`127.0.0.1:5555`，HarmonyOS 7.0.0(26.0.0)/API 26）；`bm dump` updateTime `1797592587402` = **19:16:27.402 +08**（HAP mtime 后 6.552 s）；见 `device-facts.txt` |
| 设备覆盖说明 | 最终 HAP 安装后，设备当前不再是 P2-01 受审 HAP `bd46c52e…`；P2-01 的 12 图/6 prompt JSON/UI dump/受审事实保持不变（历史封存），其 README 加了一条后续设备状态说明 |
| 证据窗口 | 最终截图 `final-01..final-10` 与 `ui-final-*.txt` 全部来自本 HAP（19:16–19:18）；运行时只读 JSONL 快照 `runtime-session-facts.txt` 于 19:19 抓取（之后未再发设备请求） |

**HAP 迭代说明（诚实披露）**：开发中先后有两个更早的中间构建（19:05:14 的 `4ed93fa8…`、19:10:32 的 `730a1f0d…`，分别用于首轮功能验证与标点修正）。其后加入了「RPC 回调按会话归属守卫」和「accepted 后等待 Host user/message 才释放发送」两项修复，重新构建为最终 `2421d8b5…`；**保留的 `final-*.jpeg`/`ui-final-*.txt` 全部在最终 HAP 上重新采集，早先中间构建的截图/UI dump 已删除、不再作为证据**。中间构建在真实会话里追加的 5 条提示（seq108/117/125/133/141）仍留在 Host 测试会话中，见 §4。

## 3. 源码改动（相对 HEAD `e405b7165a5375e09e83a9267a929da644704270`）

| 文件 | 改动 |
|---|---|
| `app/entry/src/main/ets/core/composer/composer.ts`（新增，302 行） | 纯 TS：`SessionDraft`/`getSessionDraft`/`setSessionDraft`（不可变、空文本移除）、`isBlankDraft`、`composerHeightVp`（48–132vp）、`buildPromptArgs`/`buildCancelArgs`、`isAcceptedValue`、`classifyPromptOutcome`（accepted / failed / uncertain 保守分类）、`canSendDraft`（空白、posting、accepted 待回读、未改动 uncertain 均禁发）、`isTurnRunningFromRecords`、`latestTurnEndKind`、`userMessageHasRpcId`。无网络/UI/凭据依赖。 |
| `tests/unit/composer.test.ts`（新增，9 测） | 草稿隔离/清空/不 mutation；高度增长/换行/宽字符/封顶；prompt/cancel 请求形状；accepted 严格性；所有 outcome 分类；发送守卫；运行态检测（含 injected user 跳过）；rpcId 仅 human 对账；最新 turn/end kind |
| `app/entry/src/main/ets/workspace/NativeWorkspacePage.ets` | Composer 状态/方法区（约 1011–1280 行）：draft map、发送/停止、错误/提示、`refreshComposerAfterRecords`/`settleComposerStopIfTurnEnded`/`reconcileComposerFromRecords`；`applyHistoryView`/`flushConversationNow` 末尾刷新；`openHistory`/`backToList` 草稿保存/恢复；回调按 `historySessionId === sessionId` 守卫、accepted 分支只清原会话草稿；`ComposerBar` 整体替换（约 2262 行起）：TextArea（`.height(composerInputHeight())`、`.constraintSize({minHeight:48,maxHeight:132})`、posting 时 `enabled(false)`）+ 发送/停止按钮 + 状态行/字数行；列表/侧栏/历史文案「只读」→ 可发送语义（P0 自检页不变） |
| `app/entry/src/main/ets/entryability/EntryAbility.ets` | `import { KeyboardAvoidMode, window }`；`onWindowStageCreate` 的 loadContent 回调里 try/catch 调 `mainWindow.getUIContext().setKeyboardAvoidMode(KeyboardAvoidMode.RESIZE)` 并记 hilog（失败仅告警）；**全局窗口设置**，仅对话页键盘弹起实测 |
| `app/entry/src/main/ets/components/ConversationView.ets` | 仅顶部注释更新（说明 P2-04a Composer 在页面内，本组件仍只渲染对话窗口）；无行为改动 |

`git show --numstat 16b69ab`（源码）：`composer.ts` **+302**（302 行）、`composer.test.ts` **+210**、`NativeWorkspacePage.ets` **+428/−27**、`EntryAbility.ets` **+9/−1**、`ConversationView.ets` **+2/−2**；合计 **+951/−30**。未修改 Host/dsh-Go 源码；未新增依赖；未复制 dsh-Go Flutter/Dart 代码。

### 3.1 关键行为与守卫（供复核定位）

- **只发一次**：`sendComposer()` 先 `canSendComposer()` + `composerTurnRunning` 守卫，生成 requestId 后立即 `composerPhase='posting'`（按钮禁用），`sdk.call('session/prompt', args, 20000)` 只调用一次；没有任何自动重试。
- **成功清草稿**：仅当 `outcome.ok` 且 `isAcceptedValue(outcome.value)` 严格 `accepted===true`；清 `composerDraft` 与 `composerDrafts` 中**原会话**的对应草稿（若与发送文本相同）；切换会话后到达的 accepted 不会清另一会话的草稿。
- **失败/不确定保留原文**：`composerPhase` 进入 `failed`/`uncertain`；`composerDraft` 与草稿 map 保留；不改文字（`value !== sentText`）不得重发同一 uncertain 文本；失败原因来自 `businessError.code` / message / HTTP status / phase，末尾重复句号已去重。
- **回读对账**：`reconcileComposerFromRecords()` 只在 `historyRecords` 中出现 `human user/message` 且 `source.kind==='user'` 且 `source.rpcId===composerRequestId` 时确认；在失败/不确定态确认后清错误/草稿并写「已回读确认：消息已受理（未重复发送）。」；accepted 守卫在看见该 user/message 后释放为 idle（之后由 `turnRunning` 接管停止按钮）。**Host JSONL 实际字段为 `data.source.rpcId`（已实测核对）**。
- **停止**：`stopComposerTurn()` 仅在 `composerTurnRunning && !composerStopping && !composerCancelAccepted` 时可触发；`session/cancel` 一次；`accepted:true` 只表示受理，仍保持「停止中/等待本轮结束」并禁用；`turn/end` 到达后（`composerTurnRunning` 变 false）才写 `本轮已停止（Host turn/end: aborted）。` 或 `本轮已结束（Host turn/end: <kind>）。`；取消失败/异常给出可见错误并允许稍后重试。
- **会话归属**：发送/停止 RPC 回调先检查 `historySessionId === 发起时 sessionId`；迟到的 A 会话失败/停止回执不会污染 B 会话的 Composer 状态（A 草稿仍在 `composerDrafts`，重开 A 可恢复）。**限制**：若在发送 RPC 在途时切换会话，A 的失败横幅不会回显（草稿保留）；该边界未设备造例，见 §5。
- **切换会话与草稿**：`onComposerChange` 每次编辑写入不可变 array；`backToList` 保存；`openHistory` 只读回本会话草稿并清发送/停止瞬态；`TextArea` 的清空/设置回显用 `value === composerDraft` 防误清。

## 4. 设备实测证据（全部来自最终 HAP `2421d8b5…`）

测试会话：`session-cd93f221-697e-4115-b83d-986506a8bf80`「对话阅读器就绪」（真实 Host；seed cwd `%TEMP%\dsh-p0-test\native-p04\a\same-name`）；对照会话：`线性一致性定义与示例`（37 事件）。所有操作均为手机模拟器 UI + 真实 Host（无 mock、无 Host 重启/源码改动）；`final-*.jpeg` 为 1320×2232 的 `snapshot_display` 原始截图。

| 证据 | 场景与关键事实（截图/UI dump/运行时交叉） |
|---|---|
| `final-01-composer.jpeg`、`ui-final-initial.txt` | 初始：事件 **145 / 用户 16 / 助手 14 / 工具 0 / 隐藏 111**；标题「实时流 · 可发送」；TextArea 空（`id 564`, top 1980, height 144px=48vp）；「发送」为灰色禁用（placeholder「发送消息给 DSH…」）；无错误/停止提示。 |
| `final-02-keyboard.jpeg` | 点空 TextArea 后系统键盘弹起；页面缩到键盘上方，Composer 与占位提示完整可见、顶栏/会话头仍在（RESIZE）；无键盘遮挡。 |
| `final-03-draftA-grow.jpeg`、`ui-final-draftA.txt` | 在 A 输入 `Draft-A final HAP` + Enter 换行 + `Second line`：TextArea 两行显示、Composer 高度较 `final-01` 增高；**29 字 · 草稿按会话保留（本次运行内）**；发送按钮为品牌色可用；键盘仍可见。 |
| `final-04-draftB.jpeg`、`ui-final-draftB.txt` | 返回列表→打开「线性一致性定义与示例」（事件 **37 / 3 / 3 / 31**）；输入框初始为空，与 A 隔离；输入 `Draft-B final second` → **20 字**、草稿提示；未发送。 |
| `final-05-draftA-restored.jpeg`、`ui-final-draftA-restored.txt` | 返回列表→重新打开「对话阅读器就绪」：事件仍 145/16/14/111；TextArea 恢复 `Draft-A final HAP` + 第二行 `Second line`、**29 字**；草稿跨会话切换不丢、不串。 |
| `final-06-send-complete.jpeg`、`ui-final-send-complete.txt` | 重启清空草稿后，输入 `请只回复：原生发送闭环 P2-04C。`（19 字）→ 点发送；助手回复 `原生发送闭环 P2-04C。`；用户气泡右对齐；事件 **153 / 用户 17 / 助手 15 / 工具 0 / 隐藏 117**；输入框清空、发送禁用；底部「已到最早：共 1 页、153 条事件」。运行时：seq149 为该 human user/message（rpcId `01d1d9b8-8262-4f95-84af-549dde5b3dcb`，count=1），next turn/end seq152 = completed（turn 17）。 |
| `final-07-stop-streaming.jpeg`、`ui-final-stop-run-1.txt` | **不离开/不重开**，再次输入长 prompt（`请用至少 3500 字…`，89 字）→ 点发送成功；流式态：`实时连接 · DSH 正在生成`、思考过程 602 字「生成中」、`DSH 正在回复 · 可停止`、右侧红色「停止」按钮；事件 **159 / 用户 18 / 助手 15 / 隐藏 122**；输入框留空。send 点击 19:18:01.625，Stop 点击 19:18:03.984。 |
| `final-08-stop-confirmed.jpeg`、`ui-final-stop-confirmed.txt` | Stop 后：Host 通知「本轮已停止 / 这一轮已被停止，上面的内容保留为已生成的部分。」；Composer 状态行「本轮已停止（Host turn/end: aborted）。」；停止按钮消失、回到灰色「发送」；事件 **162 / 用户 18 / 助手 15 / 工具 0 / 隐藏 123**。运行时：seq157 为该 human user/message（rpcId `7d56723d-f084-445d-80df-714a6d6e3a4b`，count=1），next turn/end seq161 = `{"turn":18,"reason":{"kind":"aborted","reason":{"kind":"user"}}}`；之后无新用户消息、无自动重发。 |
| `final-09-offline-error.jpeg`、`ui-final-offline-error.txt` | 输入 `断网发送失败草稿：原文应保留 P2-04C`（21 字）；控制中心开飞行模式（`ifconfig eth0` 无 inet、`/proc/net/route` 无默认路由）后点发送 → 红字「发送结果未知：无法连接到 DSH，请检查网络与电脑端状态。原文已保留，不会自动重发；可查看实时流确认，确认前请勿重复发送同一内容。」；`实时连接已断开` +「重连」；原文 21 字与字数提示仍在、发送按钮灰色禁用；事件仍 **162 / 18 / 15 / 123**（Host 未收到）。 |
| `final-10-offline-after-restore.jpeg`、`ui-final-offline-restored.txt`、`ui-final-offline-restored-pre.txt` | 关飞行模式（eth0 恢复 inet 10.0.2.15 与默认路由）→ 点「重连」→ `实时连接` 恢复；错误提示仍在、原文 21 字仍在、发送仍禁用；事件仍 **162 / 18 / 15 / 123**，无自动重发；运行时 JSONL 无该离线草稿文本（human 或任意位置均 0）。 |
| `runtime-session-facts.txt`、`runtime-session-facts.mjs` | 19:19 只读解码 Host JSONL（不打印 cwd/凭据、无 Host RPC）：zstd frames 59、decoded lines 163（1 header + 162 events）、seq 0..161 连续；`extractHistoryView` counts **162/18/15/0/123**（entries 49、reasoning 13、notices 3）；26 条 user/message 中 human=18、注入=8；18 个 human rpcId 全部 distinct 且 count=1；latest two = 最终 HAP 的两次真实发送（rpcId 见上）；turn/end 18 条，最后两条 seq152 completed（turn17）、seq161 aborted/user（turn18）；离线草稿不存在。 |

**会话计数时间线（解释 104→162 与证据里的 145 基线）**：
- P2-01 收口时常驻测试会话：**104 / 11 / 11 / 0 / 82**（P2-01 12 张图/受审事实，未改）。
- P2-04a 开发期两个中间 HAP 的 5 次真实发送（seq108/117/125/133/141；其中 2 次是停止测试）把会话推到 **145 / 16 / 14 / 0 / 111**；这些发送不被保留为最终证据，但保留在 Host 会话历史里。
- 最终 HAP 的 2 次真实发送（seq149 短句 completed、seq157 长句 aborted；rpcId 均 count=1）把会话推到 **162 / 18 / 15 / 0 / 123**。
- 离线草稿发送失败没有触发 Host 事件；恢复/重连后计数不变。

## 5. 明确未做 / 未验证 / 限制（P2-04 完整未通过）

1. **P2-04 完整远未完成**：模型选择、Preset、推理参数、排队 UI（本轮 `mode:'queue'` 仅按 Host 合同字段发送；运行中不提供再发送/排队展示）、附件上传/图片/语音、`@` 文件引用（P3）、`/` 命令（P6）、编辑重发/再生成/分叉/版本/引用、消息级重试等均未做；workspace P2-04 框保持 `[ ]`。
2. **草稿仅进程内**：无持久化；force-stop/重启清空（在最终 HAP 上重启后输入框为空、随后才输入 P2-04C 短句；未保留单独空态截图）；无跨设备/跨安装保留；按会话草稿只在当前页面实例内，未做无限会话内存上限。
3. **未做真实 IME composition / 外接键盘**：中文与换行是通过聚焦 TextArea 后 `uitest uiInput text` 注入字面文本、Enter 键码 2054 换行验证的；没有验证系统输入法候选/composition 事件、外接键盘焦点/Tab、TalkBack、横竖屏、浅色主题；**多行发送**未测（多行草稿与增高已测；实际发出的两条 prompt 均为单行）。
4. **键盘避让是全局 RESIZE**：仅在对话页实测弹起键盘（`final-02`、`final-03`、`final-09`）；未回归配对/连接页/设置等其它页面输入框、未测宽折叠/横屏/物理键盘；`EntryAbility` 中设置失败只记告警不阻断。
5. **多行增高仅两行设备目视**：`composerHeightVp` 为按 42 units/行、宽字符 2 units 的估算，精确布局仍由 ArkUI 负责；封顶 132vp、超长/宽字符/tab/代理对仅单测；未做超大粘贴/滚动内部/光标定位测试。
6. **失败分支**：设备只注入了**飞行模式下的传输失败（uncertain）**；确定失败（业务错误、401/403/404/rate-limited、HTTP 4xx/5xx 等）与协议异常导致的 failed/uncertain 仅由纯逻辑单测覆盖，未做设备故障注入；`发送中`/`停止中…`/`已受理，等待 Host 开始本轮…` 等瞬态未截图（短句在首次轮询前已完成；停止受理后 `turn/end` 很快到达，未截得中间态）；停止失败/拒绝/回执非 accepted 仅代码路径与单测 guard 覆盖，未设备注入。
7. **rpcId 自动对账的正向链路未设备注入**：已实测的是「每次发送 requestId 唯一、Host JSONL 中 human user/message 的 `source.rpcId` 与请求一一对应、每条 count=1」以及离线未执行时无事件；「ack 丢失但 Host 已执行 → 稍后 follow/回读发现 source.rpcId → 自动清草稿/转已受理」没有设备故障注入（没有 20ms/丢 ack 注入开关）；纯函数 `userMessageHasRpcId`/`classifyPromptOutcome` 与页面调用有单测/代码审查。
8. **发送在途切会话**：源码已加会话归属守卫（不串错误/不误清另一会话草稿），但未设备造例；若发送 RPC 在途时离开原会话，迟到的失败横幅不会回显到原会话（草稿保留），需重开 A 再手动决定是否发送；不确定态下此边界的重复发送风险未验证、未宣称安全闭环。
9. **防连点/双击**：`posting` 时禁用且守卫，未见重复；未做人为高频连点/双指压测；运行时 rpcId count=1 只证明实际两次点击各一条。
10. **停止边界**：只在「已开始流式生成后」点停止；未测「刚发出、`turn/start` 尚未到」「cancel RPC 超时/拒绝」「turn/end 非 aborted（error/completed 竞争）」；停止后部分思考内容保留由 Host UI 负责（已有 P2-01 渲染），本切片未改阅读器解析。
11. **其它**：未做发送失败重试退避（明确不自动重试、只允许用户编辑后手动再试）；未做未保存离开确认（草稿随页面实例销毁丢失——只是进程内草稿）；未做长提示/超大响应下 Composer 性能；未做 `TextArea` 复制粘贴菜单/字数上限；未验证多用户/多标签同时写同一会话（Host `mode:'queue'` 语义仅按现有合同）。
12. **旧 P2-01 文档中的「P2-04 仍为只读占位」描述**是 P2-01 切片当时（18:33–19:00）的事实；本 P2-04a 之后 UI 已可发送文本，但 **P2-04 完整仍未通过**，P2-01 的 12 张图/受审 HAP 事实保持历史不变。
13. **停止受理后的时间窗（red L3，低/未测边界；已披露、未修）**：`stopConversationFollow()` 会重置 `composerCancelAccepted`/`composerStopping`（由刷新→`loadHistory`、重连→`startConversationFollow`、`backToList` 调用）。若在「停止已受理」之后、Host `turn/end` 之前刷新/重连/离开，后续到达的 `turn/end` 不再写停止确认，旧「停止已受理，等待本轮结束…」提示可能滞留（离开重开会清瞬态）；已实测的 `final-07→08` 路径不受影响。**发送在途/刚 accepted 时返回列表或重开原会话**：`openHistory` 重置在途 `composerPhase/requestId`；若 accepted 回执先到再返回/重开，accepted 守卫会被清（草稿已清，但存在可立即再次发送的竞态窗口）。两者均未设备造例、未宣称安全闭环，列入后续 P2-04 完整项。

## 6. red 独立复核结果与收口

**结论（red-verifier，2026-12-18 19:31 +08；只读）**：**通过（有保留，仅切片）；must-fix：无。** 复核对象 HEAD `93dcae51c35efeb72bd865a6d77a7a604dc5c6a6` / feat `16b69ab3638bf85917f955d877283aad90e3ca35` / HAP `2421d8b5…`/3,081,200 B/19:16:20.850。完整报告 [`red-audit/review.md`](red-audit/review.md)；独立产物 `unit-tests-red.txt`、`runtime-check.*`、`hash-check.*`、`static-check.*`、`device-check.txt`、`leak-audit.*`。**red 未重跑 build、未操作 UI/发 prompt/停启 Host/安装 HAP；设备安装包字节未直接回读（只读 updateTime/前台 + 本地 HAP + 证据窗口一致），不冒充实测设备安装包 hash。**

**独立关键数字**：单测 **102/102**（composer 9）；P2-04 manifest **36/36**（red 复核时）与 HEAD blob 一致；P2-01 **66/66**；runtime JSONL 59 frames / 163 行 / seq0..161 连续、**162/18/15/0/123**（entries 49、reasoning 13、notices 3、human 18、injected 8）；18 个 human rpcId 全 distinct/count=1，全部 `data.source.rpcId`；seq149 `01d1d9b8…`→seq152 completed、seq157 `7d56723d…`→seq161 aborted/user；离线 21 字草稿 human 0/全文 no；中间 5 条 human seq108/117/125/133/141 核实；10 图 + 17 份 `ui-final-*.txt` 一致；A 两行 204px=68vp、89 字长草稿 324px=108vp 与 `composerHeightVp` 一致；全仓泄漏终扫 **1,179 文本 / 387 已知值 / 0 命中**、高风险 0、新增用户路径 0、10 图字节命中 0（`pass=true`）；作者 leak-scan 32/0/1 相容。

**低项处置（收口）**：
- **L1 文档数字 → 已修**：`composer.ts` 302 行、`composer.test.ts` +210、`NativeWorkspacePage.ets` +428/−27、`EntryAbility.ets` +9/−1、`ConversationView.ets` +2/−2（合计 +951/−30）；README §3/§3.1 与 §4I.1 已改。
- **L2 manifest 时间 → 已修**：收口重生成 `manifest.txt`（真实 generatedAt 取实际收口时刻，见 manifest 前言；**48 entries/48 文件/48 哈希匹配 = 作者 36 + red-audit 12**，red 复核时作者 36/36）；见 `manifest.txt` 前言与 `unit-tests.txt`/`leak-scan.txt` 重跑。
- **L3 未测边界 → 已披露**：见 §5.13 与 §4I.6；保留为后续 P2-04 完整项，未修代码、不宣称安全闭环。
- **L4 收口状态 → 已处理**：README/§6、capabilities §10、workspace 插入进展与 `docs/native-acceptance.md` §4I 标题/§4I.5 已同步为 red 已复核；`red-audit/` 已生成并纳入收口 manifest；P2-01 历史封存未重算（仅其 README 设备状态说明/leak-scan/manifest 已在 lead 提交中同步）。

**red 复核时的建议清单（保留为复核轨迹）**：

- 复跑 `node --test tests/unit/*.test.ts`（期望 102/102）；审 `core/composer/composer.ts` 与 `NativeWorkspacePage.ets` 的发送/停止/对账/守卫；检查是否确实单次 POST、失败不自动重试、accepted 严格、停止以 turn/end 为准、rpcId 只对账 human user/message、无新凭据/owner 值泄漏。
- 复核 `final-01..10` 截图与 `ui-final-*.txt` 的数值/哈希/时间一致性；核对 `runtime-session-facts.txt` 只读 JSONL 的 162/18/15/0/123 与最早 human rpcIds、最后两个 turn/end。
- 复核 `manifest.txt` / `leak-scan.txt` / `build.txt` / `hap-facts.txt` / `device-facts.txt`；检查已删除的中间构建证据未被引用；检查 `docs/native-capabilities.md` §10、`docs/native-workspace.md`、`docs/native-acceptance.md` §4I 与 P2-01 README 的上位说明。
- **请 red 只读复核**：不要操作模拟器 UI、不要发 prompt、不要停/启 Host、不要重装 HAP；当前设备安装的是最终 HAP `2421d8b5…`（updateTime 19:16:27.402），Host 测试会话当前为 162 events 只读快照（若 red 只读操作不会改变）。

## 7. 复现与文件索引

- 构建/单测：`node --test tests/unit/*.test.ts`；`. .\scripts\env\activate.ps1; .\scripts\env\Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned`。
- 证据文件（本目录）：`final-01-composer.jpeg`、`final-02-keyboard.jpeg`、`final-03-draftA-grow.jpeg`、`final-04-draftB.jpeg`、`final-05-draftA-restored.jpeg`、`final-06-send-complete.jpeg`、`final-07-stop-streaming.jpeg`、`final-08-stop-confirmed.jpeg`、`final-09-offline-error.jpeg`、`final-10-offline-after-restore.jpeg`；`ui-final-*.txt`（对应 UI dump，17 份）；`runtime-session-facts.mjs`/`.txt`；`build.txt`；`hap-facts.txt`；`device-facts.txt`；`unit-tests.txt`；`leak-scan.cjs`/`.txt`；`manifest.txt`；`red-audit/`（red 独立复核：`review.md`、`unit-tests-red.txt`、`runtime-check.*`、`hash-check.*`、`static-check.*`、`device-check.txt`、`leak-audit.*`）。
- 相关说明：`docs/native-capabilities.md` §10、`docs/native-workspace.md` 插入进展（P2-04a）、`docs/native-acceptance.md` §4I（lead 自测 + §4I.6 red 独立复核）、`artifacts/native/P2-01/README.md` 顶部后续设备状态说明。

> **后续状态（P1-04d，2026-12-18 21:08 +08；仅补充，不改本切片 P2-04a 结论/历史证据）**：P2-04a 之后设备/local HAP 先后为 P1-03a/P1-04b/P1-04c，现为 P1-04d `98d7a7ba…`/3,398,419 B/21:01:37.329；P2-04a 主会话 `session-cd93f221…` 仍 162/18/15/0/123，JSONL mtime 19:18:03.828 未变；Host 23 会话/2 项目（A 21/9、B 2/1 仅 Host），P1-04c 新会话被归档后恢复（archived `[]`、workspace.json sha `ae59e6da…`）。P2 六框仍 `[ ]`、P2-04 完整未通过；引用见 ../P1-04d/README.md。

> **后续状态（P1-03c，2026-12-18 21:38 +08；仅补充，不改本切片 P2-04a 结论/历史证据）**：P2-04a 之后设备/local HAP 现为 P1-03c 737c3006…/3,439,366 B/21:29:28.857；Host 24 会话/2 项目（B 3、A 3、未分组 18）、archived []、pinned []（P1-03c 一次 session/create {workspaceId} 新增 session-814ba92c…，不可回滚；P1-04d 历史 23 会话快照仍为历史）。P1-03c 未对 P2-04a 主会话 session-cd93f221… 执行任何写，也未在本次直接重读其 JSONL；P2-04a 原文 162/18/15/0/123、mtime 19:18:03.828 等为历史记录。P1-03c 仍仅切片，P1-03/04/05 完整仍未通过、P1 三框/P2 六框仍 [ ]。

> **后续状态（P1-03d，2026-12-18 22:05 +08；仅补充，不改本切片 19:16–19:33 证据/结论）**：P1-03d 在此之后加入 Host 项目管理（`workspace/create`/`rename`/`insertBefore`/`delete` 注册 + 默认未筛选树空项目组），见 [artifacts/native/P1-03d/README.md](../P1-03d/README.md)；本切片 Composer 文本发送/停止/草稿行为未改，历史 48 条清单/red-audit 保持封存。当前设备/本地 HAP 为 P1-03d `cc36d5eef46cbcf509c2b0301302fc14e81ade429e078905f23c7bfafd2c3b18`/3,604,230 B/22:00:29.221；Host 仍 24 会话 / 2 项目（B 3、A 3、未分组 18），archived `[]`、pinned `[]`；P1-03d 只对新建空临时项目 alpha（`0e71a541…`）做了 create→rename→下移→上移→delete 注册（另一次 invalid-path create 被拒、状态不变），Host 24 行全程 byte-identical，最终恢复 B→A；历史证据/red-audit/历史结论与清单条目数保持封存（仅追加本注、重跑 leak-scan、刷新 manifest hash/生成时间，条目数不变）。
