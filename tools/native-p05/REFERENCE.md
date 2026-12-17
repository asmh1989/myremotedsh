# P0-05 真实 Host 参考（S_STREAM / S_REF + Node follow 帧参考 + prompt 助手）

> 为 P0-05「设备端 Network Kit WS 实时流」准备的真实 3092 Host 基线。
> 实例：`http://2.0.1.3:3092`（`%TEMP%\dsh-native-p04`，**保持在线、未重启**；未用 Edge/Web；未触碰 P0-04 夹具；未 commit）。
> 采集时间：2026-12-17 14:56:34–14:56:47 UTC（22:56 Asia/Shanghai）。

## TL;DR — lead 设备测试该用哪个

| 用途 | 会话 | sessionId | 状态 |
|---|---|---|---|
| **设备实时流测试（唯一用这个）** | `S_STREAM`「P0-05 实时流会话」 | `session-2a9b76a5-0e27-41dd-a5b9-1ca715a8e469` | 空会话，**从未发过 prompt**；初始 `cursor=3`、`eventCount=4`、`blank=true` |
| 主机侧参考帧（只对照，不要再发 prompt） | `S_REF`「P0-05 参考流会话」 | `session-299fd9cf-f13b-4149-b7c3-d76772bcce68` | 2 轮真实模型 turn；snapshot cursor 3 → final cursor 25（26 事件） |

设备测试流程：**先让设备订阅 `S_STREAM` 的 `session/follow`**，再在主机运行 `tools/native-p05/prompt.mjs`（见 §3）发 prompt；`prompt.mjs` 每次只 POST 一次，绝不自动重发。

## 文件清单（`artifacts/native/P0-05/reference/`）

| 文件 | 大小 | 内容 |
|---|---|---|
| `s-stream.json` | 5.1 KB | S_STREAM 创建/rename 结果、初始 cursor/eventCount/title、**`before` = session/events 全量**（device 首快照对照基准）、8 项自检（8/8） |
| `s-stream-snapshot.json` | 3.6 KB | `reference.mjs --snapshot S_STREAM` 只读复核（cursor 仍 3、4 事件、无 append 消息 → 未发 prompt） |
| `s-ref-frames.json` | 267 KB | **主参考**：snapshot、两轮 prompts、全部 timeline（逐帧 ts/t/streamId/type/value.type/seq/bytes/摘要）、`followFrames`（完整值）、`controlFrames`（完整值）、`reconciliation`（76 项断言 + details）、`readback` |
| `s-ref-events.json` | 119 KB | 关闭 WS 后 `session/events`（maxMessages=1000）全量回读（26 记录，seq 0..25），用于对账 |
| `s-ref-snapshot.json` | 4.2 KB | follow 首帧 snapshot 的完整 value（scrub 路径后） |
| `s-ref.json` | 9.4 KB | S_REF 会话元数据、两轮摘要、final 统计、对账 summary、文件索引 |
| `s-ref-prompt-round-1.json` | 3.2 KB | `prompt.mjs --wait-complete` 第 1 轮原始输出（requestId/rpcId/seq/sha/耗时…） |
| `s-ref-prompt-round-2.json` | 3.2 KB | `prompt.mjs --wait-complete` 第 2 轮原始输出 |

所有证据里的本机路径已占位为 `<TEST_ROOT>` / `<RUNTIME>` / `<TEMP>` / `<HOME>` / `<REPO>`；无 cookie/token/owner-url/pairing secret（写盘前 `assertNoSecrets` + 路径残留检查）。事件文本为测试文本 + Host 注入的 system-reminder（见 §5）。

## 1. S_STREAM（设备测试会话）

来源：`node tools/native-p05/reference.mjs --create-stream`；仅 `session/create` + `session/rename` + 只读 RPC，**没有 POST 过 `session/prompt`**。

- `sessionId`: `session-2a9b76a5-0e27-41dd-a5b9-1ca715a8e469`
- `title`: `P0-05 实时流会话`（`session/rename` 写入）
- `cwd`: `%TEMP%\dsh-p0-test\native-p04\a\same-name`（证据占位 `<TEST_ROOT>\a\same-name`）
- **初始 cursor = 3，eventCount = 4，hasMore = false，blank = true，running = false**；`projectionsKind=sequenced`、`projectionsAsOfSeq=3`；`state = {cursor:3, active:true, running:false, queue:[], pendingInput:[]}`。
- 初始事件（`s-stream.json.before.records` / `s-stream-snapshot.json.events.records`）：

| seq | type | 备注 |
|---|---|---|
| 0 | `permission/preset` | bootstrap |
| 1 | `sandbox/mode` | bootstrap |
| 2 | `approval/policy` | bootstrap |
| 3 | `session/title` | `data.title="P0-05 实时流会话"`, `messageSeqs:[]`, `source:{kind:"user"}` |

**设备首快照应满足**（与 `s-ref` 的首快照同形；`s-ref-snapshot.json` 可作结构样例）：
`value.type="snapshot"`，`cursor=3`，`records.length=4`（`records[i].type="event"`，`event.seq` 为 0..3），`hasMore=false`，`assistantStream={revision:0}`，`header.id=S_STREAM`，`header.cwd` 对应上面 cwd，`projections.asOfSeq=3`，`projections.values.title="P0-05 实时流会话"`，`projections.values.sessionListMetadata.blank=true`。
`snapshot.records[*].event` 应与 `s-stream.json.before.records[*].event` 逐字段一致（`header.createdAt` 不在 before 中，来自 Host 头）。

> ⚠️ `before` 基线只在第一次 prompt 之前有效。lead 发过 prompt 后 cursor 会前进到 17+ 左右（参照 S_REF 第 1 轮 14 条新事件），此时重新 `--snapshot` 是正常的新状态。

## 2. S_REF 帧级参考（Node 官方 WS 客户端采集）

来源：`node tools/native-p05/reference.mjs --run-ref`
连接 `/api/remote.mux`（`tools/native-probe/lib/ws.mjs` 的 `connectMux`，未协商任何扩展）；先 `open control-1 (session/control {args:{}})` 再 `open follow-1 (session/follow {args:{request:{address:{kind:'session',sessionId},activate:true,assistantStream:true}}})`；两轮 prompt 由**子进程** `node tools/native-p05/prompt.mjs --wait-complete` 经官方配对 + HTTP `session/prompt` 发出，WS 侧持续记录；每轮等到 `turn/end` + `state.running=false` + 600ms 静默后再发下一轮。

### 2.1 首快照 & 最终回读

- snapshot（`follow-1` 首个 item，t=3ms）：`cursor=3`、`records=4`（seq 0..3，types `permission/preset, sandbox/mode, approval/policy, session/title`）、`hasMore=false`、`assistantStream={revision:0}`、`projections.asOfSeq=3`、`projections.values.title="P0-05 参考流会话"`、`header={version:4, id:sessionId, createdAt:1797519400371, cwd, isSeeded:false, agentPreset:"standard"}`。
- 最终 `session/events` 回读：**cursor=25，records=26（seq 0..25 连续），hasMore=false**；事件类型计数：`agent/inbox/spliced×4, approval/policy×1, assistant/message×2, permission/preset×1, request/context×1, request/header×1, sandbox/mode×1, session/title×1, step/end×2, step/start×2, system/message×1, turn/end×2, turn/start×2, user/message×5`。
- S_REF `session/list` item：title `P0-05 参考流会话`、`blank=false`、`running=false`、`projectionsAsOfSeq=25`、`updatedAt=2026-12-17T14:56:46.456Z`。

### 2.2 关键数字

| 项 | 值 |
|---|---|
| follow 帧总数（`streamId="follow-1"`） | **37** = 1 snapshot + **22 event** + **14 assistant-stream** |
| control 帧总数（`streamId="control-1"`） | **23** = 1 baseline + **22 projection**（seq 4..25 每个新事件都发布；见 §2.5） |
| 其他 / error / end 帧 | 0 |
| 上行应用帧 | 2 × `open`（control-1 89B payload / follow-1 225B payload）+ 1 × WS close(1000) |
| WS 心跳 | 3 × server Ping（t=1952/3953/5954ms）→ 客户端 3 × Pong（自动） |
| 关闭 | 客户端 close(1000,"p0-05 reference done") t=7203ms → 服务端回 close(1000, 同 reason) t=7203ms；closed t=7204ms；无 transport error |
| WS 连接时长 | 7204 ms（`ws.close.wsDurationMs`；run 总计 7276 ms） |
| 对账 | **76/76 通过**（0 失败）；见 §2.6 |

### 2.3 两轮对照

| | Round 1 | Round 2 |
|---|---|---|
| prompt 文本 / 长度 | `请只回复：流参考一` / 9 | `请只回复：流参考二` / 9 |
| requestId（`user/message.data.source.rpcId`） | `1985ad56-ae5a-473f-a4e0-67582c97bbbe` | `5cea478c-23d3-470e-a751-baf620da544f` |
| prompt RPC envelope rpcId | `cc2385c3-01db-495e-83d6-fb06ccfb6be5` | `6ef3027a-6468-452f-9a32-2839838f7801` |
| `session/prompt` POST（WS t0 起） | t=2404ms（HTTP 200, accepted=true, 20ms） | t=5999ms（HTTP 200, accepted=true, 23ms） |
| 基线 cursor | 3 | 17 |
| 本轮新事件 | **seq 4..17（14 条）** | **seq 18..25（8 条）** |
| 人类 `user/message` | seq 9（chars 9，source.kind=user，rpcId=requestId） | seq 22（chars 9，source.kind=user，rpcId=requestId） |
| 注入 `user/message` | seq 10 `runtime-context`、11 `skill-catalog`、12 `time-context`（`source.kind` 非 user，无 rpcId） | 无 |
| `assistant/message` | seq 15，文本 `流参考一`（4 chars），sha256 `64226b3dc7cee47dd36ee2b7ab050aea9a991c5aa3493f5c175b422e17fa8b8e` | seq 23，文本 `流参考二`（4 chars），sha256 `f15d15919681ce90db61fb659a5ad31d30f1494b83691f400e9f625e2497d23e` |
| `turn/end` | seq 17，turn=1，`reason.kind="completed"` | seq 25，turn=2，`reason.kind="completed"` |
| prompt.mjs `observedAfterMs` / `elapsedMs` | 548 / 555 ms | 552 / 561 ms |
| prompt.mjs 子进程总耗时（含配对） | 2932 ms | 2956 ms |
| 轮后 `session/state` | `{cursor:17, active:true, running:false, queue:[], pendingInput:[]}` | `{cursor:25, active:true, running:false, queue:[], pendingInput:[]}` |
| 本轮 follow 帧 | 21 = 14 event + 7 assistant-stream（t=2417..2819ms） | 15 = 8 event + 7 assistant-stream（t=6010..6368ms） |
| assistant attempt | `session-…:1`，start rev 1 @t=2502 → end rev 7 @t=2819（317ms），`startedAfterSeq=14` | `session-…:2`，start rev 8 @t=6055 → end rev 14 @t=6368（313ms），`startedAfterSeq=22` |

### 2.4 帧序列（follow-1，省略与 control 的交错；精确顺序见 `s-ref-frames.json.timeline`）

**Round 1**（t=2404ms POST 后）：

1. `event` seq 4 `agent/inbox/spliced` → 5 `turn/start (turn=1)` → 6 `agent/inbox/spliced` → 7 `step/start (1,1)` → 8 `system/message` → 9 `user/message`（prompt；source.kind=user，source.rpcId=requestId）→ 10/11/12 `user/message`（注入的 runtime-context / skill-catalog / time-context）→ 13 `request/header` → 14 `request/context`
2. `assistant-stream` **start** rev 1（attemptId `…:1`, turn 1, step 1, startedAfterSeq 14）
3. `assistant-stream` 5 × **chunk**（index 0..4，revision 2..6）：
   - idx0 rev2 `{type:"block-start", index:0, blockType:"text"}`
   - idx1 rev3 `{type:"text-delta", index:0, text:"流参考一"}`
   - idx2 rev4 `{type:"block-end", index:0, block:{type:"text", text:"流参考一"}}`
   - idx3 rev5 `{type:"usage", usage:{inputTokens:1089, outputTokens:5, totalTokens:15046, cacheReadTokens:13952}}`
   - idx4 rev6 `{type:"finish", reason:{kind:"stop"}, replayState:{…}}`
4. `event` seq 15 `assistant/message`（`surfaceOp:"append"`，message id `e761c9e9-4847-484b-a5e1-8a4eed042ee6`）→ `assistant-stream` **end** rev 7 index 5 `outcome={kind:"committed", eventType:"assistant/message", seq:15}` → 16 `step/end` → **17 `turn/end` completed**

**Round 2**（t=5999ms POST 后）：

1. `event` seq 18 `agent/inbox/spliced` → 19 `turn/start (turn=2)` → 20 `agent/inbox/spliced` → 21 `step/start (2,1)` → 22 `user/message`（prompt；本轮仅 1 条 user/message，无注入 system-reminder，也无 system/message / request/header / request/context）
2. `assistant-stream` **start** rev 8（attemptId `…:2`, turn 2, step 1, startedAfterSeq 22）→ 5 × chunk（index 0..4，rev 9..13，chunk 类型同上、text-delta 文本 `流参考二`）→ `event` seq 23 `assistant/message`（message id `9b2acc55-c1d7-4bcd-bb36-82d877026b59`）→ **end** rev 14 index 5 `outcome={kind:"committed", eventType:"assistant/message", seq:23}` → 24 `step/end` → **25 `turn/end` completed**

**时序要点（设备端应容许）**：同一事件触发的 follow event 与 control projection 在 Host 侧同批写出（同毫秒到达），两个流的交错顺序不保证；不要按“projection 必须先于/后于 event”断言。follow 流在 turn/end 之后继续保持打开（不自动 end），直到客户端 close。事件 seq 跨轮连续、严格 +1；follow 不重放已发送事件（snapshot 已含 0..3）。

### 2.5 assistant-stream 语义（重要实测发现）

- **revision 是同一 Agent 生命周期内的全局连续计数，不是每 attempt/turn 从 1 重新开始**：本参考全流 `revision = 1,2,…,14` 连续（无缺、无重）；attempt 1 = 1..7，attempt 2 **从 8 开始** 到 14。
- **attempt 边界靠 `frame.type === "start"` + `attemptId`（`<sessionId>:1`、`:2`）区分**，不是靠 revision 归 1。
- 源码依据：`dsh-agent-loop/src/agent.ts:465` `new AssistantStreamAttempt(..., () => ++this.assistantStreamRevision, ...)`（Agent 级计数器）；`dsh-api-session-controller/src/assistant-stream.ts` 的 `SessionAssistantStreamAccumulator.accept` 仅当收到 `revision===1` 的 `start` 才把 revision 重置为 0（accumulator 重建/新 Agent 场景）。因此设备端建议：以 **revision 严格 +1** 检缺帧；遇到新 `start` 且 revision 不连续（典型为回到 1）时按“新基线/重连”处理，而不是判错。
- 每个 attempt 的帧形：`start {attemptId, revision, startedAfterSeq, turn, step}` → `chunk {attemptId, revision, index, time, chunk}`（index 从 0 连续）→ `end {attemptId, revision, index(=chunk 数=5), outcome}`。
- `end.outcome.kind="committed"`，`eventType="assistant/message"`，`seq` = 对应 `assistant/message` 事件 seq（15 / 23）；`outcome` 与 `session/events` 回读一致。
- `start.startedAfterSeq` = attempt 开始时最后已提交 seq：Round 1 = 14（`request/context`），Round 2 = 22（`user/message`）；均在回读事件中存在且 `< outcome.seq`。
- 本轮两 attempt 的 `startedAfterSeq` 语义/位置不同（14 是 request/context；22 是 user/message）——不要假设它总是 user/message。
- 5 种 chunk：`block-start`、`text-delta`（承载文本：4 chars）、`block-end`、`usage`、`finish`。设备若只渲染文本，取 `chunk.type==="text-delta"` 的 `chunk.text` 拼接即可得到与 `assistant/message` 相同的文本（`流参考一` / `流参考二`）。

### 2.6 对账结果（`s-ref-frames.json.reconciliation`）

**76/76 通过**（`summary={total:76,passed:76,failed:0,allPassed:true}`；分类：snapshot 12、events/readback 12、ws 6、round1 10、round2 10、round ranges 2、assistant-stream 12、state 3、control 9）。

关键断言（全 pass）：

- **snapshot ↔ events**：`snapshot.cursor(3) == session/events 回读 cursor(3)`；`snapshot.records(4)` 与回读前缀（seq 0..3）**逐事件深度相等**（stable-stringify sha 对比）；`cursor == lastRecordSeq`；`assistantStream.revision==0`；`projections.asOfSeq==3`。
- **follow ↔ events 无重无漏**：follow 22 条 event seq = `4..25` 连续、唯一、严格递增；与 `session/events` 回读的新事件 **22/22 逐事件深度相等**；类型计数一致；readback 26 条 seq 0..25 连续；`final cursor 25 == follow max seq == readback last seq`。
- **按轮归属**：Round 1 新事件 `[4,17]`（14 条）从 baseline 3 起连续；Round 2 `[18,25]`（8 条）从 17 起连续；两轮分区无缝覆盖 4..25、无重叠。每轮 `user/message.source.rpcId == requestId`（seq 9 / 22），文本等于发送文本；`turn/end` seq 等于该轮范围末尾（17 / 25）、`reason.kind="completed"`（2/2）；`assistant/message` seq/文本/sha 与 prompt.mjs 输出一致（15 / 23）。
- **assistant-stream**：14 帧 revision 全局 `1..14` 连续；每 attempt 连续（1..7、8..14）且跨 attempt 衔接（8=7+1）；start 首/end 尾、单 attemptId；chunk index 0..4 连续；`end.index=5=chunk 数`；`outcome.kind="committed"` 且 `outcome.seq` 对应事件类型 `assistant/message`（15 / 23）；`startedAfterSeq` 在回读中。
- **state**：轮前 idle；每轮后 `{running:false, cursor:turnEndSeq}`；最终 `{running:false, cursor:25}`。
- **control**：baseline 首帧（t=2ms），含 6 个会话的 projection（含 S_REF 自己 `asOfSeq:3`；另 5 个为 S_STREAM + 4 个 P0-04 夹具，当时 list 里共 7 个会话，`3083e742…` smoke 不在 baseline projections 内）；22 条 projection seq = 4..25、唯一递增、均在回读事件中、首条 > snapshot cursor、末条 ≤ final cursor、sessionId 均为 S_REF。changed keys 计数：`contextBreakdown 9, contextPressure 9, sessionStats 6, turnOutline 6, inbox 4, subagentTiming 4, sessionListMetadata 3, tokenUsage 2, agentPresetSelectable 1, modelSelection 1`（无 title 变化——rename 后保持 `P0-05 参考流会话`）。
- **WS**：握手 101 + Sec-WebSocket-Accept 有效、未协商任何扩展（未回 `sec-websocket-extensions`）；无 error/end 帧（实时流期间）；3 ping ↔ 3 pong；客户端 close(1000) → 服务端回 close(1000) 且干净关闭。

**校验器修订记录（诚实披露）**：首次运行时 73/74 通过，唯一失败是 `assistant-stream-revisions-contiguous-1..N`——初版误以为 revision 每 attempt 从 1 开始。实测帧（1..7、8..14）与源码确认 revision 为 Agent 级全局计数后，已修正断言为“全局 1..N 连续 + 每 attempt 连续 + 跨 attempt 衔接”，并**对同一份已捕获帧只读重算**（未重发 prompt、未重新采集、未改任何帧数据）；最终 76/76（新增 2 项、重定义 1 项）。`s-ref-frames.json.reconciliation.notes` 有同样记录。

## 3. `tools/native-p05/prompt.mjs` — 主机侧发 prompt 助手

```powershell
# 查看当前会话（只读；每次运行会做一次官方配对，约 2–3 秒）
node tools/native-p05/prompt.mjs --list-sessions

# 设备已订阅 S_STREAM 后，从主机侧发一条 prompt 并等待本轮完成
node tools/native-p05/prompt.mjs --session session-2a9b76a5-0e27-41dd-a5b9-1ca715a8e469 `
  --text "请只回复：实时流一" --wait-complete `
  --timeout 60000 --poll-ms 500 `
  --out artifacts/native/P0-05/reference/device-s-stream-round-1.json
```

参数：`--session <id>`、`--text <text>`、`--mode queue|steer`（默认 `queue`）、`--out <json>`（默认 `%TEMP%\dsh-native-p05\prompt-<requestId>.json`）、`--no-out`、`--wait-complete`、`--timeout <ms>`（默认 60000）、`--poll-ms <ms>`（默认 500）、`--list-sessions`、`--runtime <dir>`（默认 `%TEMP%\dsh-native-p04`，读其中的 `owner-url.txt`）、`--origin <url>`（可选，必须与 owner-url 的 origin 一致）。

行为与输出：

- 每次运行走一次官方配对（`pairAndApprove`）拿真实 `dsh-remote-*` cookie（只在内存）；**stdout 只有一行 JSON**（进度/错误在 stderr）：
  `{accepted, requestId, sessionId, textLength, promptRpcId, out, waitComplete, completed, turnEndKind, elapsedMs}`。
  其中 `requestId` = 自己 mint 的 UUID（回显在 `user/message.data.source.rpcId`）；`promptRpcId` = `session/prompt` RPC envelope 的 rpcId。
- **只 POST 一次 `session/prompt`，任何情况都不自动重发**；transport error 只在 `--wait-complete` 时做只读回读确认（`prompt.transportError/ambiguous:true, retried:false`）。基线 `session/events` 读失败时**不发 prompt**（fail closed，`error.stage="baseline"`），保证可按 requestId/turn/end 归属。
- `--wait-complete`：先读基线（`baselineCursor`）→ POST → 每 `--poll-ms` 轮询 `session/events(maxMessages=1000)` + `session/state`，直到本轮 `turn/end`（归属：新 `user/message` 的 `source.rpcId===requestId`，取其后的新 `turn/end`）且 `state.running !== true`，或超时。结果写 `--out`。
- 结果 JSON（`--out`）关键字段：`accepted`、`requestId`、`promptRpcId`、`baselineCursor`、`prompt{rpcId,httpStatus,ok,accepted,ms,sentAt,error}`、`userMessageSeq`/`userMessage{seq,text,textSha256,…}`、`assistantMessageSeq`/`assistantMessages[{seq,messageId,text,textSha256}]`/`assistantTextSha256`、`turnEndKind`/`turnEnd{seq,kind,timeIso}`、`observedAfterMs`/`elapsedMs`、`newEventSeqRange`/`newEventTypes`、`stateAfter`/`idle`、`eventReadback{cursor,recordCount}`、`attribution`、`notes` 等。
- 退出码：`0` = accepted（且 `--wait-complete` 时 completed）；`2` = 未 accepted / 基线失败；`3` = accepted 但等待超时；`1` = 参数/配对/传输错误。
- **配对耗时**：每次 CLI 启动先做官方配对，实测子进程启动 → `session/prompt` POST 约 **2400ms**（第 1 轮 2404ms、第 2 轮 2394ms；配对状态轮询节奏所致）。设备订阅后运行 `prompt.mjs`，请预留 ~2.5s 才看到 prompt 事件；期间 WS 可能收到 1 次 server Ping（客户端应回 Pong）。`prompt.sentAt` 精确记录 POST 时刻。
- 归属说明：`--wait-complete` 的 `observedAfterMs` 从读取基线前开始计到检测到 turn/end（不是仅 POST→turn/end）；本参考 POST→首事件约 11–13ms、POST→turn/end 约 0.37–0.42s。
- `--list-sessions` 输出 `{origin,count,sessions:[{sessionId,title,cwd,blank,running,agentAvailable,formatStatus,projectionsKind,projectionsAsOfSeq,updatedAt,updatedAtIso}]}`（title 取自 raw item 的 `projections.values.title`；`cwd` 为环境测试路径）。
- `user/message` 注入说明：真实 Host 在首轮会额外追加 3 条 `user/message`（`source.kind` 为 `runtime-context`/`skill-catalog`/`time-context`，无 rpcId）和一条 `system/message`；第二轮测例中未出现这些注入（仅 1 条人类 user/message）。设备端应只把 `source.kind==="user"` 且 `source.rpcId===requestId`（或自己的 requestId）的 user/message 当作 prompt。

## 4. `tools/native-p05/reference.mjs` — 复跑/复核

```powershell
# 只读（设备测试前后均可安全运行）
node tools/native-p05/reference.mjs --list
node tools/native-p05/reference.mjs --snapshot session-2a9b76a5-0e27-41dd-a5b9-1ca715a8e469 `
  --out artifacts/native/P0-05/reference/s-stream-snapshot.json

# 重建（会新建会话；--run-ref 会再跑 2 轮真实模型 turn、可能计费——设备测试期间别跑）
node tools/native-p05/reference.mjs --create-stream      # 新建空 S_STREAM + rename + 写 s-stream.json
node tools/native-p05/reference.mjs --run-ref            # 新建 S_REF + WS 采集 2 轮 + 对账 + 写 5 个文件
node tools/native-p05/reference.mjs --run-ref --prompt "请只回复：流参考一" --prompt "请只回复：流参考二" --out-dir <dir>
```

- `--snapshot <sessionId>`：只读 `session/list` + `session/events(maxMessages=1000)` + `session/state`，写 `snapshot-<sessionId>.json`（默认 `<out-dir>`；`--out` 可指定）。当前已写 `s-stream-snapshot.json`：S_STREAM 仍为 cursor 3 / 4 事件 / blank=true → 证明未发过 prompt。
- `--create-stream`：`session/create {request:{cwd}}` → `session/rename` → 只读回读；cwd 默认 `%TEMP%\dsh-p0-test\native-p04\a\same-name`（`--cwd` 可改）；写 `s-stream.json`，并 stdout 一行 JSON 摘要。**若重跑会创建新的 sessionId，现有 S_STREAM 不会被覆盖（list 多一个新会话）；默认输出覆盖 `s-stream.json`，需要保留请加 `--out-dir`。**
- `--run-ref`：完整复现 §2（Node `connectMux` → control-1 + follow-1 → snapshot → 每轮子进程 `prompt.mjs --wait-complete` → 记录全部帧 → 每轮等 turn/end+idle+静默 → close → 回读 → 对账 76 项 → 写 `s-ref*.json`）。`--timeout`（默认 90000 每轮）、`--poll-ms`（500）、`--quiet-ms`（600）、`--prompt`（可重复）、`--title`。同样会新建 S_REF 并消耗真实模型调用。
- `--list`：只读打印 list 摘要（同 `prompt.mjs --list-sessions`）。
- 两个脚本零第三方依赖，只用 Node 24 内置模块 + `tools/native-probe/lib/{http,pairing,ws,evidence}.mjs`；不改 app/docs/tools/native-p04。

## 5. 限制与注意

- **仅**隔离实例 3092（`%TEMP%\dsh-native-p04`，真实 provider `np`/`vigo-dsv41-flash`，read-only 预设）；S_REF 的 2 轮为真实模型调用（**可能计费**，仅测试会话/文本，文本长度 9、输出 4 chars/4 chars）。S_STREAM 未调用过模型。
- 单次成功 attempt 的 live follow 参考：**未覆盖**重连/断线恢复（`assistantStream.activeAttempt` 恢复）、重试/多 attempt、`abandoned`、cancel 静默、压缩（客户端未 offer 扩展）、二进制/超大帧、error/end 帧、心跳缺失——这些由 p05-mock 的场景覆盖；真实 Host 侧的 cancel/重连等见 P0-02 FINDINGS。
- 事件文本含 Host 注入的 `<system-reminder>`（runtime-context/skill-catalog/time-context；见 S_REF seq 10–12）：这是隔离环境的运行上下文（含 cwd、时间、技能目录等），文件系统路径已占位，不含凭据；设备端 history 解析器应把它当普通 user/message（`source.kind` 非 user）或按自身规则处理。
- S_STREAM 的 `before` 仅在首次 prompt 前成立；`prompt.mjs` 发出后其事件/`blank` 会变化（S_REF 第 1 轮可作预期量级参考：14 条新事件、seq 4..17）。
- S_REF 的 `session/list` `updatedAt` 在两轮后为 14:56:46.456Z，因此当前 list 顺序为 `S_REF → S_STREAM → P0-04 夹具…`（7 条）。
- 当前产物中的 `digest`（事件 stable-stringify sha256）是初次采集时对**原始事件**（路径未 scrub）计算的；`--run-ref` 重跑会对新采集重新计算，不影响断言的深度比较。
- 未做 git commit；未改 P0-04 夹具文件；未停/重启 3092；未用 Edge/Web。

## 6. 凭据/数据卫生

- owner-url（含 launch token）只从 `%TEMP%\dsh-native-p04\owner-url.txt` 读入内存；remote cookie、owner cookie、pairing secret/code 仅在内存；不打印、不写盘。
- 写证据前：`assertNoSecrets`（逐个比对全部秘密字面量 + `?token=` 形状）+ 路径残留检查（`C:\Users\…`、`D:\git\…` 不得出现）；本目录已人工 grep `AppData`/`C:\Users`/`D:\git`/`token=`/`dsh-remote-`，仅命中已占位的 `<HOME>\AppData\…` 系统提示文本。
- 本目录与脚本不包含任何真实用户数据；测试目录仅 `%TEMP%\dsh-p0-test\native-p04\a\same-name`。
