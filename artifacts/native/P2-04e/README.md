# P2-04e — Composer 运行中排队切片（`session/prompt` queue + `session/state` + `session/updateQueue` remove；实验预览；不勾 P2/P1-05）

> **状态：作者证据提交（author docs/evidence；待 red 独立复核；不是通过/终稿）。** 本提交仅 docs/evidence/manifest 与工作区说明；无 app 源码/tests/HAP/设备/Host 变更。feat `a63004da1171bcd3b79a4706958327c8b52ba399`（2026-12-19 02:11:22 +08；3 files +770/−9；`composer-queue.ts`、`NativeWorkspacePage.ets`、`composer-queue.test.ts`；父 `38b1c21e3a1b2b284f91a8edfdc56fbfcc50cfff`）。HAP `6bc6cf49674cfd8380d14ddb91ed08e5a470fd737fb5ce00e5a6e8d352ebd171` / 4,022,268 B / 2026-12-19 02:05:34.492 +08（build 1，唯一构建）。red 复核、lead 收口、final record：PENDING。
>
> **口径**：本切片只做 P2-04「按能力增加模型、Preset、推理参数和排队」中的 **运行中排队（queue）** 子能力：运行时可把下一条消息加入 Host 队列、展示待处理队列、可移除排队项；**不做 steer/edit/附件/P1-05**；P2 六框与 P1-05 框保持 `[ ]`；不默认 native；Web/Host/dsh-Go 未改。

## 1. 范围与结论口径

在 P2-04a（文本发送/停止/进程内草稿）、P2-04b（opt-in 跨进程草稿）、P2-04c（模型/推理等级）、P2-04d（Agent Preset）之上，本切片新增 **Composer 运行中排队**：

- **运行中可排队**：`composerTurnRunning` 时不再禁止发送。输入框有非空草稿时，输入行保留 **停止** 按钮并新增 **排队** 按钮（`#composer-queue-send`）；点排队调用既有 `session/prompt`，`mode:"queue"`（`buildPromptArgs` 原本已是 queue；本切片只改页面守卫与队列路径）。空白草稿时仍只显示停止。
- **受理口径**：只有 Host 返回 `{accepted:true}` 才清草稿、提示「已加入排队（Host 已受理；待当前轮结束后按序发送）。」并读 `session/state`；失败/不确定保留草稿、不自动重试（沿用既有 `classifyPromptOutcome` / `composerPhase` 失败与不确定处理，仅文案按「排队」前缀区分）。排队请求使用新的 requestId，不使用 steer。
- **队列展示**：`session/state` 只读回读；显示底部队列条（`#composer-queue-strip`）：`待处理队列 · N 条`（`#composer-queue-title`）、每项 placement 标签（`queued`→「排队中」；`steering`→「注入当前轮」）、单行预览、右侧 **移除**。`context` 项与 malformed 项不显示、只计数（`otherCount`）；非文本内容显示占位符；malformed 顶层状态视为未知（绝不冒充空队列）。队列条在条目为零且无错误时隐藏。
- **移除**：点「移除」发送精确 `session/updateQueue {request:{sessionId,itemId,action:{kind:"remove"}}}`；单飞（同一时间只允许一个移除在途）；**不做乐观删除**；只有回执严格 `{accepted:true}` 才提示「已移除排队项（Host 已确认）。」，随后立即（并延迟 600 ms 再）重读 `session/state`；失败/不确定/回执异常显示错误并重读队列，不自动重试。
- **设备真实闭环（最终 HAP）**：
  1. B 空白会话发送长 prompt #1（《排队》，1000 字）；运行中（停止可见）输入 prompt #2「请只回复：P2-04E 排队成功。」→ 点 **排队**；UI 出现队列条「待处理队列 · 1 条」+ 预览 + 移除（捕获 05，02:06:59.964）；Host 在 turn 1 结束后自动以 turn 2 执行该排队消息一次（seq29 入队 → seq32 turn 1 end → seq33 turn 2 start → seq34 inbox removed → seq36 user/message → seq37 assistant「P2-04E 排队成功。」→ seq39 turn 2 end）；最终 2 用户/2 助手（捕获 06）。
  2. 再发长 prompt #3（《窗口》，1800 字）；运行中排队 prompt #4「请只回复：这条消息应被移除。」→ 捕获 07（队列 1 条；Host `host-remove-queued` 02:07:32.651: running=true，queue=[该项]）→ 点移除 → Host seq53 02:07:33.201 `removedCount:1, outcome:"canceled"`；捕获 08 队列条消失、显示已移除、当前轮继续；Host `host-remove-after` 02:07:37.961: running=true、queue=[]；turn 3 继续至 seq63 02:07:48.890 completed；最终 3 用户/3 助手（捕获 10），被移除文本从未成为 user/message、没有 turn 4。
- **不是 P2-04 完整、不是 P1-05 完整**；**不勾 P2 六框 / P1-05 框（仍 `[ ]`）**；steer、编辑队列项、附件/图片/语音、`@`/`/`、多行/IME/外键、编辑/再生成/分叉/引用未做。stop-with-pending-queue 未实测（未点停止）；详见 §6。

## 2. 设计与数据流

新纯逻辑 `app/entry/src/main/ets/core/composer/composer-queue.ts`（272 行；3 常量、4 接口、9 helper；无传输/存储/凭据代码）：
- `parseComposerQueueState(raw)`：仅当 `running` 为 boolean 且 `queue` 为 null 或数组时返回 `ComposerQueueStateView`；否则 null（未知）。`queue:null`（冷会话合法形状）→ `{known:true, running, items:[], otherCount:0}`，仅单测覆盖（设备上未见 null）。`queued`/`steering` 且 id 非空、content 为数组并含文本的项进入 items；`context`、缺 id/超长 id/content 非数组/空内容/纯空白文本进入 `otherCount`；文本来自 `type==='text'` 的片段，以换行连接并截到 300 字符；纯非文本项→`（非文本内容）`；`rpcId` 可选、清洗至 160 字符。**malformed 顶层不返回空队列**。
- `queueItemPreview`（压空白为单行，44 字符截断加 `…`；空文本→`（无文本）`）、`queuePlacementLabel`、`queueItemAccessibilityText`、`queueCountText`、`emptyComposerQueueState`。
- `buildQueueStateArgs(sessionId)` → `{request:{sessionId}}`；`buildQueueRemoveArgs(sessionId,itemId)` → `{request:{sessionId,itemId,action:{kind:'remove'}}}`；空/超长 id 返回 null（不发）。
- `parseQueueRemoveAccepted(raw)`：仅 `accepted === true` 为真（`'true'`、1、缺字段、null、数组→false）。

页面 `NativeWorkspacePage.ets`（+288/−9）：
- 新状态：`composerQueueItems`、`composerQueueOtherCount`、`composerQueueError`、`composerQueueNote`、`composerQueueRemovingId`、`composerQueuePosting`；私有 `composerQueueToken`、`composerQueueRefreshTimer`、`composerLastRunningForQueue`。
- `sendComposer()`：`queueMode = composerTurnRunning`；不再因 running 直接 return；`composerQueuePosting = queueMode`；`session/prompt`（`buildPromptArgs` mode=queue）accepted 且同会话时：queue 路径清草稿、`composerPhase='idle'`、清 requestId/sentText、写排队 note、立即 + 700 ms 后读 `session/state`；idle 路径保持既有 accepted/reconcile 行为。失败/不确定路径保持原文、`composerQueuePosting=false`；请求跨会话返回只清原会话草稿，不写当前页面。
- `refreshComposerQueue(sessionId)`：token + `historySessionId` + `screen==='history'` + disposed 守卫；`session/state` 12000 ms 超时；未知/malformed → 错误提示、保留旧显示；失败/超时 → 错误提示（不伪报空队列）；unauthorized/forbidden 走既有 `handleAuthOutcome`；成功更新 items/otherCount；当 items 空且（不再 running，或 note 以「已加入排队」开头）清排队 note。
- `removeQueuedItem(item)`：`composerQueueRemovingId` 单飞；`session/updateQueue` 15000 ms；`accepted:true` → note「已移除排队项（Host 已确认）。」、立即 + 600 ms 后重读；失败/回执异常/异常 → 清 removing、写错误、立即重读；不自动重试；会话/页面变更后迟到回执丢弃（disposed/session 守卫；reset 清 removing 与 token）。
- 启动/收尾：`openHistory` 重置队列并读一次 `session/state`；`refreshComposerAfterRecords` 在 `running` 变化时读一次；`backToList`、`aboutToDisappear` 重置（token 递增、清 timer、清 items/error/note/removing/posting/lastRunning）；不在流式 tick 持续轮询。
- UI：ComposerBar 在 Preset/模型行下方、输入行上方渲染队列条；运行中草稿非空时显示 停止 + 排队（`#composer-queue-send`；`排队中…` 时禁用）；队列条每项显示 placement、预览、移除（移除中显示「移除中…」）；错误红字 `#composer-queue-error`；状态文案：运行中带 `· 已排队 N 条`，排队 posting/note 优先于通用 posting/accepted/running；排队失败/未知复用错误区（前缀「排队」）；抽屉 footer 与草稿 footer 更新为运行中可排队（不再声称排队未做）。

## 3. 构建 / 安装（1 次构建、1 次安装、1 次冷启动；仅 build 1 且为最终）

- 环境：`scripts/env/activate.ps1`（HarmonyOS 7 / API 26）；工作目录 `app`；命令 `hvigorw assembleHap --mode module -p product=default -p buildMode=debug --no-daemon -p properties.enableSignTask=false`。
- **build 1（唯一构建，最终）**：2026-12-19 02:05:21.615–02:05:34.623 +08；exit 0；`BUILD SUCCESSFUL in 12 s 180 ms`；33 tasks：17 executed / 16 up-to-date；`CompileArkTS` 8 s 881 ms。**没有失败构建、中间 HAP、废弃构建或第二次构建/安装。**
- HAP：`app/entry/build/default/outputs/default/entry-default-unsigned.hap`；**4,022,268 B**；mtime **2026-12-19 02:05:34.492 +08**；sha256 **`6bc6cf49674cfd8380d14ddb91ed08e5a470fd737fb5ce00e5a6e8d352ebd171`**；自构建后未重建/重装，02:09 +08 复查 sha/大小/mtime 不变。
- 告警：与 P2-04d 相同的 9 条既有 ArkTS 警告（PairingApi 34/35；MarkdownView 128/148；ConversationView 301；NativeWorkspacePage 853/862 — 与 P2-04d 的 829/838 同两处、行号漂移；Index 95/187）+ 既有 `No signingConfig found for product default`；无新警告/ERROR/FAILED。详见 `build.txt`、`hap-facts.txt`。
- 安装 1 次：02:05:56.139–02:05:56.803 +08；exit 0；bm `updateTime 1797617155836` = 02:05:55.836 +08。冷启动 1 次：02:05:56.805 +08 请求；Mission #210 / FOREGROUND；首捕获 01 在 02:06:07.409。上一 P2-04d HAP `350adccb…`/3,969,243 B 被本次 HAP 替换；P2-04d 历史证据未变。

## 4. 设备证据（11 JPEG + 11 XML dump；11/11 为 1320×2232；11/11 JPEG 与 11/11 XML 唯一；无重复）

设备 `127.0.0.1:5555`（emulator；HarmonyOS 7.0.0.107；1320×2232 = 440×744 vp；深色单栏）；捕获 02:06:07.319–02:08:14.632 +08（文件 mtime；截图内容时间不晚于 mtime）。捕获文件 `final-NN-<slug>.jpeg` + `ui-final-NN-<slug>.xml`；逐项时间/大小/哈希/观察见 `ui-evidence-summary.txt`，逐步操作/点击/Host 时间戳见 `device-facts.txt`：

1. `01-coldstart-list`（02:06:07.319）：冷启动列表；24 会话（Host 项目 2 + 未分组 18；项目组 3 会话/空 1）；A `P2-04C 模型选择通过`；B `新会话`；刷新 02:05 · 76 ms。
2. `02-b-open`（02:06:14.509）：打开 B；事件 7 · 用户 0 · 助手 0 · 工具 0 · 隐藏 7；「此会话还没有消息」；Preset `standard`；模型 `vigo-dsv41-flash · Low`；发送。
3. `03-first-typed-keyboard`（02:06:30.728）：输入 prompt #1（80 字，《排队》1000 字）；TextArea 聚焦含全文；`80 字 · 草稿仅本次运行（未开启本机保存）`；键盘显示；发送。
4. `04-first-running`（02:06:48.590）：真实点发送（02:06:44.886）后；事件 22 · 用户 1 · 助手 0 · 工具 0 · 隐藏 21；`生成中 · 469 字`；状态 `DSH 正在回复 · 可停止`；**停止**可见、草稿已清、无排队按钮（空白草稿）。
5. `05-queue-pending`（02:06:59.964）：turn 1 仍在生成（`485 字`；事件 30 · 用户 1 · 助手 0 · 工具 2 · 隐藏 26）；note `已加入排队（Host 已受理；待当前轮结束后按序发送）。`；`#composer-queue-strip`；`待处理队列 · 1 条`；项 `排队中` + 预览 `请只回复：P2-04E 排队成功。` + **移除**；停止。Host seq29 入队 02:06:57.787（item `b79028f7-…`，rpc `04a43e74-…`）。
6. `06-auto-queue-done`（02:07:06.622）：自动执行完成；事件 40 · 用户 2 · 助手 2 · 工具 2 · 隐藏 33；两条用户气泡（prompt #1 与排队 prompt #2）及两条助手回复（含 `P2-04E 排队成功。`）；发送可见、无停止、无队列条。Host turn 1 end 02:07:00.341 → turn 2 start 02:07:00.341 → seq34 inbox removed 02:07:00.342 → seq36 user 02:07:00.372 → seq37 assistant 02:07:00.566 → seq39 turn 2 end 02:07:00.567；排队 prompt 的 user/message 仅一次。
7. `07-remove-queued`（02:07:27.340）：turn 3 生成《窗口》1800 字中（`482 字`；事件 46 · 用户 3 · 助手 2 · 工具 2 · 隐藏 38）；note 已加入排队…；`待处理队列 · 1 条`；项 `排队中` + 预览 `请只回复：这条消息应被移除。` + 移除；停止。Host seq45 入队 02:07:25.209（item `5c723f9d-…`，rpc `c71adb47-…`）；`host-remove-queued` 02:07:32.651：running=true、queue=[该项]、cursor 52、events 53。
8. `08-remove-confirmed`（02:07:35.356）：02:07:32.896 点移除后；队列条消失；note `已移除排队项（Host 已确认）。`；turn 3 继续（`4713 字` + `330 字`；事件 54 · 用户 3 · 助手 2 · 工具 4 · 隐藏 43）；停止。Host seq53 02:07:33.201 `removedCount:1, outcome:"canceled"`；`host-remove-after` 02:07:37.961：running=true、queue=[]、cursor 53、events 54（仅新增 seq53）。
9. `09-remove-running`（02:07:46.241）：turn 3 仍在生成（事件 61 · 用户 3 · 助手 2 · 工具 6 · 隐藏 47）；已移除 note 保留；队列条不存在；停止；被移除文本不在对话中。
10. `10-after-removal-done`（02:08:08.607）：turn 3 于 Host seq63 02:07:48.890 completed 后；事件 64 · 用户 3 · 助手 3 · 工具 6 · 隐藏 49；发送可见、无停止、无队列条；无被移除消息。Host `host-after` 02:08:11.239：running=false、queue=[]、cursor 63、events 64；user/message 共 3 条人类消息（prompt #1、自动 #2、prompt #3），无「这条消息应被移除」的 user/message。
11. `11-final-list`（02:08:14.632）：返回列表；24 会话（Host 项目 2 + 未分组 18；3 会话/空 1）；A 标题不变；B 行变为 `撰写《排队》中文文章`（Host 自动标题；非 app 重命名）。

- **捕获排除披露**：02:06:38.406 一次过时坐标点击（键盘收起后布局已移动）未触发发送；02:06:42.079 的临时捕获（temp 名 `p204e-04-running`）仍是未发送的草稿态，**不属于 11 张证据**，也不被当作运行态；修正坐标后在 02:06:44.886 点发送，证据 04 是真实运行态。临时快速 layout dump 仅用于定位按钮，未计入证据。证据 11 张互不重复，无「预期重复」；不冒充不同状态。
- 设备输入全部 `hdc shell uitest uiInput`；捕获为 `uitest dumpLayout` + `snapshot_display`。截图只含 B 的三条测试 prompt、排队/移除预览、Host 自动标题、模型/Preset 标签；无凭据/令牌；不包含 A 新内容（A 只出现在列表行）。`ui-reader.mjs`、`capture.ps1` 随证据保留。

## 5. Host 事实与副作用（必须完整披露；详见 `host-facts.txt`、`host-diff.txt`、`home-stat-diff.txt`）

- 快照（+08）：`host-before.json` 02:05:49.358（安装/测试前）；`host-mid.json` 02:07:02.573（**自动排队测试完成之后、移除测试之前**；B running=false、queue=[]、events 40；不是 pending 态）；`host-remove-queued.json` 02:07:32.651（turn 3 运行中、queue 1 项）；`host-remove-after.json` 02:07:37.961（turn 3 仍运行、queue 空）；`host-after.json` 02:08:11.239（最终 idle）。均为只读 helper 快照；不是完整 RPC/WS 转录；已脱敏（用户路径→`%TEMP%`/`%USERPROFILE%`），origin `http://2.0.1.2:3092`，无 cookie/token/owner URL。
- 会话：24→24；workspace/follow items 2→2 且 `workspaceFollowBaseline` 前后相同；preset roster 5 行不变；catalog default（Low）不变、failures []；**仅 B 一行变化**（其余 23 行逐字节相同）。
- A（`session-814ba92c…`）：五份快照的 A 行、events 23、asOfSeq 22、cursor 22、running=false、queue=[]、briefs、projections **全部相同**；本切片未打开/写入 A。
- B（`session-a2962f22…`）：
  - before：title null、blank=true、`agentPreset="standard"`、`agentPresetSelectable=true`、modelSelection `{lastUsed:null,next:Low}`、asOfSeq 6、cursor 6、events 7（seq0–6）、running=false、queue=[]。
  - after：title **`撰写《排队》中文文章`**、blank=false、`agentPreset="standard"`、`agentPresetSelectable=false`（Host 在首轮开始后锁定 Preset）、modelSelection `{lastUsed:Low,next:Low}`、`sessionListMetadata.lastPromptAt=1797617238566`（02:07:18.566）、updatedAt `1797617238566`、asOfSeq 63、cursor 63、events 64（seq0–63）、running=false、queue=[]、pendingInput=[]。
  - 归因：title 来自 Host 自动标题事件 seq19（fallback 02:06:45.219）+ seq21（provider "撰写《排队》中文文章" 02:06:46.088）；`agentPresetSelectable` 变 false 是 Host 首轮启动后的锁定；`modelSelection.lastUsed` 变 Low 是 Host 对已选 Low 的落盘；`blank`/`lastPromptAt`/`updatedAt` 来自首轮。**这些不是 app 的 rename/model/preset 写 RPC，但确实是本切片 prompt 造成的 Host 副作用；不声称 B 只有队列变化。**
  - 事件 7→64：新增会话标题事件、3 个 turn（turn 1/2/3，均 completed 于 seq32/39/63）、turn 2 为排队 prompt 自动执行；3 条可见人类 user/message（prompt #1 seq12、自动 #2 seq36、prompt #3 seq44）+ 自动标题/系统上下文/tool 事件。B `agent/inbox/spliced` 新增：seq29（排队 #2 入队，02:06:57.787）、seq34（自动消费，02:07:00.342）、seq40（#3 入队，02:07:18.535）、seq45（#4 入队，02:07:25.209）、seq53（#4 移除 `outcome:"canceled"`，02:07:33.201）。
  - 被移除 prompt #4：仅在 seq45 concat 中（item `5c723f9d-…`，rpc `c71adb47-…`）；**没有任何 user/message 包含其文本**，没有 turn 4，也没有 assistant 回复；Host 以 `removedCount:1, inserted:[], outcome:"canceled"` 记录移除。
  - 自动排队 prompt #2：seq29 入队 rpcId `04a43e74-8935-44a9-aacc-ba8d2863a782`，seq36 user/message 同 rpcId、id `b79028f7-…`，仅一次；seq37 assistant 文本 `P2-04E 排队成功。`；turn 2 complete。无重复发送/重复 user/message。
- 写 RPC 台账（由设备点击 + Host 效果交叉；非网关审计日志）：`session/prompt` **3 次**（均 `mode:"queue"`；prompt #1 rpc `df0c4daf-…`，02:06:44.886 点击；prompt #2 rpc `04a43e74-…`，02:06:57.476 点击；prompt #3 rpc `a3496f5d-…`，02:07:18.220 点击；turn 2 的自动执行是 Host 消费 #2，不是第 4 次 prompt）；`session/updateQueue` **1 次**（remove `5c723f9d-…`，02:07:32.896 点击）。**0 次** `session/cancel`（未点停止，三个 turn 均自然 completed）、0 steer/edit、0 `session/selectModel`、0 `agentPresets/select`、0 create/rename/archive/pin/workspace 写；无自动重试。只读调用：`session/state`（队列条）、既有流/事件/投影/列表/workspace follow、agentPresets/list、models/catalog（既有页面路径）。
- 家目录 **仅 stat 清单**（57 文件→57；不含内容读取、不算内容哈希；`home-stat.cjs` / `home-stat-*.json` / `home-stat-diff.txt`；dash-encoded cwd 已用 `%ENC_CWD%` 占位）。恰好 3 个文件变化，54 个不变（含 A 日志/缓存）：
  1. B 会话日志 `session.v4.jsonl.zstd`：**749→94,129 B**；mtime 2026-12-17T17:41:52.352Z → 2026-12-18T18:07:48.894Z（02:07:48.894 +08；与 turn 3 end 02:07:48.890 对应）。
  2. B `session_projcache` 会话 JSON：**3,614→30,252 B**；mtime 17:41:57.159Z → 18:07:48.898Z（02:07:48.898 +08）。
  3. `.credentials.yaml`：**61,063→62,671 B**；mtime 18:05:49.305Z → 18:08:11.186Z（02:05:49.305 → 02:08:11.186 +08）。**仅 stat；未读取/打印/解析/哈希/复制内容**；app 从不读取该存储（P2-04c 的代码事实不变，本切片未加凭据代码）。其变化发生在窗口内，**不归因于 P2-04e**；before 61,063 B 已高于 P2-04d after stat 的 60,661 B（Host 在切片间隙写入）；无任何凭据内容或 hash 入库。不得称为「零写入」：B 的日志/缓存确实增长。
- 未重启 Host（3092 既有实例）；未改 Host/Web/dsh-Go 源码或数据文件；未改 P2-04a–d 历史证据。

## 6. 限制 / 未验证 / 保留项（Q-L1–Q-L10；全部非 must-fix，待 red 复核）

- **Q-L1 范围**：仅运行中 `queue` + 队列展示 + remove；**不做 steer/edit**；steering 标签/`context` 过滤/非文本占位仅在单测；设备只观察到 placement `queued` 与文本内容；附件/图片/语音/`@`/`/`/多行/IME/外键、编辑/再生成/分叉/引用未做；不是 P2-04 完整、不是 P1-05。
- **Q-L2 失败/竞态未注入**：`session/state` 读失败/超时/malformed、`session/updateQueue` 失败/`session/queue-item-not-found`/回执异常/异常、auth、切会话在途、双击/多击、移除中条目自动执行等均未在设备注入；错误条 `#composer-queue-error` 未出现在证据捕获；相关守卫为代码审查 + 纯 helper 单测，不是设备证明；不自动重试。
- **Q-L3 刷新时机**：不持续轮询 `session/state`；只在 openHistory、running 变化、排队 accepted（立即 + 700 ms）、移除（立即 + 600 ms）时读；其他客户端/外部改队列不会即时反映，直到下一次触发；`queued` 条在快速 turn 结束时可能短暂/不经显示（本切片捕获 05 确认 pending 可见；无 Host pending 快照对应自动排队项：`host-mid` 是完成后）。`session/state` `queue:null` 冷会话未设备实测。
- **Q-L4 停止与队列**：未点停止；stop 与 pending queue 的交互未设备验证；Host 源码 JSDoc 称 cancel 保留 pending inbox（docs §4.9），故不声称「停止会清队列」或「停止保留队列」；停止按钮保持既有 `session/cancel` 行为/文案。`steer` 仅 next-turn + running 的语义未实现/未测试。
- **Q-L5 展示边界**：队列项文本上限 300、预览 44 字符、单行省略；同项多 text 片段换行合并、纯非文本占位、缺 id/超长 id/空 content 归入 otherCount 仅单测；`queueCountText` 的 otherCount 文案未在设备出现（真实只有 1 个 queued 项，otherCount=0）；无附件/图片预览。
- **Q-L6 可访问性/布局**：有 id / a11y 文案（`composer-queue-send`、`移除` + 队列项 a11y），但未做 TalkBack/对比度/大字体/浅色/横竖屏/折叠/外接键盘/IME；键盘弹出时 停止+排队+TextArea 三控件并排仅经快速 layout dump 确认（未作为证据截图），证据 05/07 为键盘收起后的布局；440vp 深色单栏单设备。
- **Q-L7 回归/环境**：仅 1 次构建/安装/冷启动、1 台模拟器；未重跑 P2-04a–d 全捕获；既有可见元素（模型/Preset 行、发送/停止、草稿「本机保存已开启」）在捕获中出现；空闲发送（prompt #1/#3）与运行中排队（#2/#4）均走同一 `sendComposer`，P2-04a 停止未点、未验证；队列是 Host inbox 状态，未验证 App 重启后队列显示（Host 侧队列持久性不属本切片）。
- **Q-L8 证据边界**：Host 快照为 helper 只读快照，非完整 RPC/WS 原始转录；B events 完整含生成文章/系统上下文（已脱敏）；A events 仅 briefs；`host-mid` 命名是「自动排队测试后、移除测试前」，**不是 pending**；自动排队 pending 的 Host 证据来自 seq29/34/36–39 与 UI 捕获 05；家目录 stat-only 不能证明内容未变；`.credentials.yaml` stat 变化不归因；捕获 mtime 不等于点击时间；点击/Host 时间以 device-facts/host-facts 为准。
- **Q-L9 Host 副作用**：B 非「仅队列变化」：自动标题 `撰写《排队》中文文章`、blank true→false、agentPresetSelectable true→false、modelSelection lastUsed Low、log 749→94,129 B、projcache 3,614→30,252 B、asOfSeq 6→63、events 7→64；A 与 workspace/roster/catalog default 不变；`.credentials.yaml` stat-only 不归因。这些是本切片 prompt 的真实副作用，已在 §5 完整披露。
- **Q-L10 操作/捕获时序**：02:06:38.406 过时坐标点击未发送（临时 02:06:42.079 捕获未纳入，已披露）；02:06:44.886 才发送 prompt #1；截图 04 时间晚于 Host turn 1 start 3.4 s；02:06:57.476 点排队，seq29 在 02:06:57.787；02:07:32.896 点移除，seq53 在 02:07:33.201；捕获 05 早于 turn 1 end 02:07:00.341 而 `host-mid` 晚于 turn 2 end；`host-after` 在捕获 10 之后、捕获 11 之前；`host-remove-queued` 在移除点击前 0.245 s、`host-remove-after` 在点击后 5.06 s（同一 turn 仍 running）。

## 7. 红队独立复核

- **PENDING**：作者证据提交后由 red-verifier 独立复核（只读；写仅 `artifacts/native/P2-04e/red-audit/` 与本台账 §4W.4）；不得由作者宣称通过。复核重点：单测独立复跑（252/252，25 文件；focused 14/14）、源码/守卫审查、HAP 未重建、11 捕获与 5 Host 快照一致性、Host/Home 归因、B 的 title/blank/selectable/model lastUsed 副作用、移除 seq53 与「从未成为 user/message」、`host-mid` 语义、捕获排除披露、实际写入 3 prompt + 1 remove、无 stop/steer/edit、路径/泄漏扫描（含 host 快照内 system-reminder 路径脱敏）、Q-L1–Q-L10 是否接受。

## 8. 提交链与证据清单

- 基线：`38b1c21e3a1b2b284f91a8edfdc56fbfcc50cfff`（P2-04d final record，2026-12-19 02:01:50 +08；worktree clean）。
- feat：`a63004da1171bcd3b79a4706958327c8b52ba399`（2026-12-19 02:11:22 +08；3 files +770/−9；`composer-queue.ts` 272 行、`NativeWorkspacePage.ets` +288/−9、`composer-queue.test.ts` 210 行；父 `38b1c21`）。
- 作者 docs/evidence：**本提交**（SHA/stat 见 git log；仅 README/docs/caps/workspace/evidence/leak-scan/manifest；无 app 源码/tests/HAP/设备/Host 变更；red 首轮对象）。
- 作者修正 / red 复核 / 重核 / lead 收口 / final record：**PENDING**。
- 证据目录：作者文件（以最终 `manifest.txt` 为准）：`README.md`、`build.txt`、`hap-facts.txt`、`device-facts.txt`、`ui-evidence-summary.txt`、`host-facts.txt`、`host-diff.txt`、`home-stat-diff.txt`、`composer-queue-contract.txt`、`host-before.json`、`host-mid.json`、`host-remove-queued.json`、`host-remove-after.json`、`host-after.json`、`home-stat-before.json`、`home-stat-after.json`、`unit-tests.txt`、`composer-queue-focused.txt`、`leak-scan.txt`、`leak-scan.cjs`、`capture.ps1`、`ui-reader.mjs`、`host-capture.mjs`、`hostdiff.cjs`、`home-stat.cjs`、`home-stat-diff.cjs`、11×`final-*.jpeg`、11×`ui-final-*.xml`、`manifest.txt`；`red-audit/`（red 写；作者不修改）。
- 兼容性/范围提醒：P2 六框与 P1-05 框保持 `[ ]`；不默认 native；Web 未改；后续 slice 继续处理 steer/edit/附件/IME/外键/P1-05 等。
