# P0-02 线上实测结论（wire-prober）— DSH Remote 0.3.0-rc.3

> 直接可被 `docs/native-contracts.md`（contract-scout）引用。每条给出**状态**（已实测 / 已核源码 / 未实测 / 未查）、**证据文件与关键字段**、以及**静态预期 vs 实际差异**。
>
> 运行：2026-12-17 21:56:29–21:57:07（UTC+8）；官方 DSH 0.3.0-rc.3；Node v24.15.0；主实例 `2.0.1.3:3083`，隔离实例 `2.0.1.3:3084`；独立 `DSH_HOME`；测试会话 `session-cde63e03-a6f6-4377-8dd7-b58aba7284d8`；固定测试文本 `DSH-NATIVE-PROBE-P0-02 fixed test message (isolated runtime)`。
> 结果：`run-summary.json` → `status:"passed"`, `exitCode:0`, **82 checks = 76 pass / 0 fail / 6 info**。所有证据在 `artifacts/native/P0-02/wire/`；check id 均在 `run-summary.json.checks[]` 中逐字存在。

**一句话结论**：官方配对 → 真实 `dsh-remote-*` Cookie → HTTP RPC（envelope / 状态码 / 错误码 / Session 读写）与单 WS `/api/remote.mux` 多路复用（`session/control` + 双 `session/follow` 并发、静默 cancel、snapshot/event/assistant-stream/projection、错误与 `end` 帧、心跳、262144 上行上限、deflate 协商）**均已实测打通**。未打通/未测项集中列在 §7。

---

## 1. 官方配对与 Cookie（任务 A）

| # | 状态 | 实测结论 | 证据 |
|---|---|---|---|
| A-01 | 已实测 | 本端生成 `id`=UUIDv4 + `secret`=43 字符 base64url；`POST /pairing/request`（Origin 同源、`content-type: application/json`、`sec-fetch-site: same-origin`，body `{id,secret}`）→ HTTP 200；响应 ticket 键 = `authority, code, expiresInMs, id, pollIntervalMs, secret, sourceIp`（回显 id/secret），`codeLength=8`、`expiresInMs=300000`、`pollIntervalMs=2000`、`authority="http://2.0.1.3:3083"`、`sourceIp="2.0.1.3"`、`ticketId == credential.id`。 | `01-pairing.json.request`；`checks: pairing-request` |
| A-02 | 已实测 | `GET /?token=<launch token>`（`sec-fetch-site: none`，`accept: text/html`，不跟随重定向）→ **303**，`location: "./"`，`Set-Cookie: dsh-auth-<base64url sha256(bare host:port)>`，值 `v1.<payload>.<hmac>`，属性 `HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000; Expires`（HTTP 下**无 Secure**）。 | `01-pairing.json.ownerLogin` |
| A-03 | 已实测 | owner RPC：`POST /api/remoteConnection/pairingRequests`，args `{}` → HTTP 200 `ok:true`，value `{requests:[{id,code,authority,sourceIp,expiresInMs}], pollIntervalMs:2000}`，待批 1 条；`POST /api/remoteConnection/decidePairing`，args `{id, decision:"allow"}` → 200 `ok:true`, value `"approved"`。 | `01-pairing.json.ownerRpc`；`checks: pairing-owner-listed-and-approved` |
| A-04 | 已实测 | 等待 `pollIntervalMs + 250ms` 后 `POST /pairing/status`（body `{id,secret}`）→ HTTP 200 `{status:"completed"}` + **恰好一条** `Set-Cookie: dsh-remote-*`，`v2.<base64url payload>.<base64url hmac>`（值长 275，sig 长 43），属性 `HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000; Expires`（无 Secure）。 | `01-pairing.json.statusPoll`；`checks: pairing-completed-set-cookie` |
| A-05 | 已实测 | Cookie 名 = `dsh-remote-` + base64url(sha256(**authority**))；实测名 `dsh-remote-3ksi48Z_69cN8mOgjXNAB-VDlcV5F5nSgoO6GgW4LPk` 与按 `http://2.0.1.3:3083` 计算值相等。解码 payload（不验签）键：`authority, deviceId, deviceKind, expiresAt, issuedAt, version`；`version:2`、`authority:"http://2.0.1.3:3083"`、`deviceKind:"unknown"`，`expiresAt-issuedAt = 2592000000 ms`（30 天）。 | `01-pairing.json.remoteCookie`；`checks: pairing-cookie-name-binds-authority` |

> 值/秘密不落盘：ticket 的 `id/secret/code` 与 cookie 值均只在内存；证据中为占位/字段形状。

## 2. HTTP RPC 边界与 envelope（任务 B）

### 2.1 根路径与鉴权

| # | 状态 | 实测 | 证据 |
|---|---|---|---|
| H-01 | 已实测 | `HEAD /` 带真实 remote Cookie + 同源 Origin → **200**；无 Cookie → **401**。`GET /` 无 Cookie → **401**，HTML 登录页（`<title>Connect to this Host</title>`，约 12.9 KB）。 | `02-http-boundary.json.exchanges`：`head-root-with-cookie` / `head-root-no-cookie` / `get-root-no-cookie` |
| H-02 | 已实测 | `POST /api/session/list` 带 Cookie、同源 Origin、`sec-fetch-site: same-origin`、`content-type: application/json` → **200**；完整成功 envelope：`{"type":"server-response","rpcId":"<uuid>","result":{"ok":true,"value":{"items":[]}}}`；`rpcId` 精确回显。 | `02-http-boundary.json.exchanges[id=session-list-valid]`；`checks: session-list-valid-args` |
| H-03 | 已实测 | 无 Cookie → **401**，body 纯文本 `unauthorized`（`cache-control: no-store`、`connection: close`、`transfer-encoding: chunked`，**未观察到 Content-Type 头**）。异源 Origin `http://2.0.1.3:9999` → **403** `forbidden`；`Origin: null` → 403；`Sec-Fetch-Site: cross-site` + 同源 Origin → 403。 | `02-http-boundary.json`：`rpc-no-cookie` / `rpc-foreign-origin` / `rpc-origin-null` / `rpc-sec-fetch-site-cross-site`；`checks: http-rpc-*` |
| H-04 | 已实测 | 无 Cookie + `content-type: text/plain` → **401**（鉴权先于媒体类型）；带 Cookie + `text/plain` → **415** `content type must be application/json`；带 Cookie + 坏 JSON → **400** `body is not JSON`；`application/json; charset=utf-8` → 200 接受。 | `rpc-no-cookie-text-plain` / `rpc-text-plain` / `rpc-bad-json` / `rpc-json-charset-param`；`checks: http-auth-before-content-type`, `http-rpc-text-plain-415`, `http-rpc-bad-json-400`, `http-rpc-json-charset-accepted` |
| H-05 | 已实测 | 未知 endpoint（`session/nope`）与未知 namespace（`nope/nope`）→ **404** `not found`（`text/plain;charset=UTF-8`）；`GET` 或 `OPTIONS` 到 `/api/session/list` → **404**（无 OPTIONS/CORS 处理）。 | `rpc-unknown-endpoint` / `rpc-unknown-namespace` / `rpc-get-on-api-endpoint` / `rpc-options-on-api-endpoint`；`checks: http-rpc-*-404` |
| H-06 | 未实测 | HTTP 请求**完全省略 Origin**（带 Cookie）的接受行为（WS 的省略 Origin 已测，见 W-02；HTTP 仅测了同源/异源/null）。源码 `api-request-trust.ts` 显示有 Origin 才校验 Origin。 | — |

### 2.2 `session/list` 的 args 形状（wire key `_request`）

| 调用 args | 实测结果（均 HTTP 200） | 证据 / check id |
|---|---|---|
| `{"_request":{}}` | `result.ok=true`, `value:{items:[]}` | `session-list-valid`；`session-list-valid-args` |
| `{}` | `result.ok=false`, `error.code="gateway/arguments-invalid"`, `message="typert gateway: session/list: args fields do not match the descriptor: missing \"_request\""`, `details:{endpoint:"session/list"}` | `session-list-missing-args`；`session-list-missing-args-business-error` |
| `{"request":{}}` | 同 code；message `... missing "_request"; unexpected "request"` | `session-list-wrong-args-key`；`session-list-wrong-args-key-business-error` |
| `{"_request":{"cursor":"native-probe-cursor"}}` | `ok=true`, `value:{items:[]}`（cursor 被接受）；创建会话后带 `cursor:"native-probe-ignored-cursor"` 返回与不带 cursor **相同的 1 个 item id**；响应只有 `items`，**无 `nextCursor`** | `session-list-cursor-accepted-before-create`；`03-session-http.json.cursorIgnored`；`session-list-cursor-ignored` |

> 与静态预期一致：`session/list` 的 wire 键是 `_request`（生成 descriptor 参数名），不是 `request`。`cursor` 字段被 schema 接受但 Host `list()` 不读；**更大列表的分页边界未实测**。

### 2.3 业务失败（HTTP 200 + `result.ok=false`）与 envelope 细节

| 场景 | 实测错误码 / message / details | 证据 check id |
|---|---|---|
| body `method` 与 endpoint 不一致（`session/create` 打 `/api/session/list`） | 200 `gateway/bad-request`；`message:"method \"session/create\" does not match endpoint \"session/list\""`；`details:{issues:[]}`；rpcId 回显 | `http-rpc-method-mismatch-business-error` |
| envelope 缺 `type`（body 有 rpcId `probe-bad-envelope`） | 200 `gateway/bad-request`；`message:"invalid client-request message"`；`details.issues=[{code:"invalid_value", values:["client-request"], path:["type"], ...}]`；**rpcId 回显 body 的 `probe-bad-envelope`** | `http-rpc-bad-envelope-business-error` |
| envelope 缺 `rpcId` | 200 `gateway/bad-request`；响应 `rpcId:"invalid-request"`；`details.issues=[{...path:["rpcId"]}]` | `http-rpc-bad-envelope-no-rpcid-invalid-request` |
| `payload:{}`（无 `args`） | 200 **`gateway/internal`**；`message:"Remote payload must contain exactly one plain-object args field"`；`details:{}` | `http-rpc-payload-missing-args-internal` |
| 缺必填字段：`session/events` args `{request:{}}` | 200 **`gateway/input-invalid`**；`message:"typert gateway: session/events: wire field \"request\" failed boundary validation"`；`details:{endpoint:"session/events", field:"request", ...}` | `http-rpc-missing-required-field-business-error` |
| 流方法 `session/follow` 走 HTTP POST | 200 **`gateway/signature-invalid`**；`message:"typert gateway: session/follow: stream Remote methods must be opened through the stream carrier"`；`details:{endpoint:"session/follow"}` | `http-stream-method-business-error`；`02-http-boundary.json.exchanges[id=http-stream-method-via-post]` |

> 与静态预期（contract-scout）逐条一致：`payload:{}` → `gateway/internal`（不是 arguments-invalid）；缺字段 → `gateway/input-invalid`；method 不一致/坏 envelope → `gateway/bad-request` + rpcId 规则。

## 3. Session 业务实测（任务 B 写路径；仅隔离 home + 隔离 workspace）

| # | 状态 | 实测结论 | 证据 |
|---|---|---|---|
| S-01 | 已实测 | `session/list`（空 home）→ `value:{items:[]}`。`session/create` args `{request:{cwd:"<WORKSPACE>"}}` → `value:{"sessionId":"session-cde63e03-…","agentPreset":"standard"}`。**sessionId 带 `session-` 前缀、总长 44**（不是裸 UUID）。 | `03-session-http.json.create`；`checks: session-create` |
| S-02 | 已实测 | 创建后 `session/list` items=1；item 键 = `agentAvailable, blank, cwd, formatStatus, projections, running, sessionId, updatedAt`；实测值：`agentAvailable:true, blank:true, formatStatus:"current", running:false, cwd:"<WORKSPACE>", updatedAt:<ms>`；`projections` 形状 `{kind:"sequenced", asOfSeq:2, values:{…17 键…}}`，`values.title:null`（prompt 前）。 | `03-session-http.json.listAfterCreate`、`.listAfter.ordering`；`session-list-after-create` |
| S-03 | 已实测 | 创建后、prompt 前 `session/events` args `{request:{address:{kind:"session",sessionId}}}` → `value:{cursor:2, records:[3], hasMore:false}`；3 条 record 包裹均为 `{type:"event", event:{type,seq,time,data}}`，事件依次 `permission/preset`(seq0)、`sandbox/mode`(seq1)、`approval/policy`(seq2)。**“空对话”不是空事件页**。`session/page` 同请求返回**完全相同**的 value（深比较相等）。 | `03-session-http.json.eventsBefore/pageBefore`；`session-events-empty-page-shape`、`session-page-alias-equals-events` |
| S-04 | 已实测 | `session/state` args `{request:{sessionId}}` → `{cursor:2, active:true, running:false, queue:[], pendingInput:[]}`（**创建后即 `active:true`**）。 | `03-session-http.json.stateBefore`；`session-state-shape` |
| S-05 | 已实测 | `session/prompt` args `{request:{requestId:<uuid>, sessionId, mode:"queue", content:[{type:"text",text:<固定串>}], clientTimeZone:"Asia/Shanghai"}}` → HTTP 200 `result.ok:true`, `value:{"accepted":true}`；rpcId 回显匹配。 | `03-session-http.json.prompt`；`session-prompt-accepted` |
| S-06 | 已实测 | 发 prompt 后 `session/events` → `cursor:18, hasMore:false, records:19`；event 类型顺序：`permission/preset, sandbox/mode, approval/policy, agent/inbox/spliced, turn/start, agent/inbox/spliced, step/start, system/message, user/message ×4, request/header, request/context, session/title, session/title-llm-request, assistant/attempt, step/end, turn/end`。**4 条 `user/message` 里只有 1 条（seq 8）是固定 prompt 文本**；seq 9–11 是注入的 `<system-reminder>` 消息（含 cwd/技能/时间）。`user/message.data` 形状 `{content:[{type:"text",text}], source:{kind:"user",rpcId:<prompt requestId>,clientTimeZone}, role:"user", id:<uuid>}`；`source.rpcId` 回显 prompt 的 `requestId`；部分 event 带可选 `surfaceOp:"append"`。 | `03-session-http.json.eventsAfter.value`、`.userMessageRecord`；`frame-session-follow-user-message.json`；`session-events-contains-prompt` |
| S-07 | 已实测 | 隔离 fresh home 无模型凭据：`turn/end` 的 `data.reason.kind="error"`，`reason.error.message="llm-deepseek: no API key for provider route \"deepseek-official\"; store DEEPSEEK_API_KEY ..."`；`assistant/attempt` 流里含 `finish` error；`stateAfter`：`{cursor:18, active:true, running:false, queue:[], pendingInput:[]}`。**未发生真实外部模型调用**。 | `03-session-http.json.turnOutcome`、`.stateAfter`；`session-state-after-prompt` |
| S-08 | 已实测 | prompt 后 `session/list`：`blank:false`、`values.title="DSH-NATIVE-PROBE-P0-02 fixed test messag"`（fallback 标题，截 40 字符）、`updatedAt` 更新。`session/page` 与 `session/events` 再比较仍完全相等。 | `03-session-http.json.listAfter.ordering`、`.eventsAfter.pageEqualsEvents`；`session-page-after-equals-events` |
| S-09 | 已实测 | `session/wait` args `{request:{sessionId, timeoutMs:1200}}`（idle 时）→ `value:{reason:"idle", state:{cursor:18,active:true,running:false,queue:[],pendingInput:[]}, output:{records:[],truncated:false}}`。 | `03-session-http.json.wait.value`；`session-wait-shape` |
| S-10 | 已实测 | idle 时 `session/cancel` args `{request:{sessionId}}` → 200 `ok:true`, `value:{"accepted":true}`；随后 `session/state` 回读 **不变**：`cursor:18, active:true, running:false, queue:[],pendingInput:[]`。 | `03-session-http.json.idleCancel`、`.stateAfterIdleCancel`；`session-cancel-when-not-running`、`session-state-after-idle-cancel-readback` |
| S-11 | 已实测 | **同一 `requestId` 重发**（同文本、新 RPC rpcId）：响应仍 `{"accepted":true}`；1.5 s 后 `session/events` 仍 `cursor:18 / 19 records`，携带 prompt 文本的 `user/message` 仍只有 1 条（seq 8），`turn/start` 仍 1 次，`session/state` 仍 cursor 18。**Host 按持久化 receipt（`source.rpcId`）去重，历史未重复**。 | `03-session-http.json.duplicateRequestId`；`session-prompt-duplicate-request-id-idempotent` |
| S-12 | 未实测 | **turn 正在 running 时的 `session/cancel`** 及 running→false 回读（fresh home 无模型 key，turn 立即以 error 结束，未观察到 running:true 的窗口）。 | `03-session-http.json.cancelWhileRunning.tested=false` |
| S-13 | 未实测 | 多会话时 `session/list` 的排序（本 run 仅 1 个会话，`updatedAtDescending` 只对单元素成立）；`hasMore` 分页边界；删除/归档会话。 | `run-summary.highlights.notTested` |
| S-14 | 未实测 | `session/follow` 对不存在 session 的错误码、未知 session 的 `session/state` 等（本轮没有构造）。 | — |

## 4. WebSocket `/api/remote.mux` 实测（任务 C / P0-05 预验）

### 4.1 握手与鉴权

| # | 状态 | 实测 | 证据 |
|---|---|---|---|
| W-01 | 已实测 | 客户端（自写 RFC6455，`node:http` upgrade）发：`GET /api/remote.mux` + `Host`、`Connection: Upgrade`、`Upgrade: websocket`、`Sec-WebSocket-Version: 13`、`Sec-WebSocket-Key`、`Origin: <同源>`、`Cookie: <真实 remote>`，**不发 `Sec-WebSocket-Extensions`** → **101**；响应头仅 `upgrade:websocket`、`connection:Upgrade`、`sec-websocket-accept:<base64>`（按 RFC 校验通过）；**无 `sec-websocket-extensions`**。 | `04-mux.json.handshake`；`ws-mux-101` |
| W-02 | 已实测 | 无 Cookie → **401** `unauthorized`（`content-type:text/plain; charset=utf-8`、`content-length:12`、`cache-control:no-store`、`connection:close`）；Cookie + 异端口 Origin（`http://2.0.1.3:3084`）→ **403** `forbidden`（len 9）；`Origin: null` → 403；同源 Origin + `Sec-Fetch-Site: cross-site` → 403；错误 Cookie 值 → 401。**带有效 Cookie 但完全省略 Origin → 101**（服务端栅栏允许；浏览器总会带 Origin；原生客户端仍应发同源 Origin）。 | `04-mux.json.protocol.rejections[]`、`.originOmitted`；`ws-no-cookie-401`、`ws-wrong-origin-403`、`ws-origin-omitted-behavior`(info) |
| W-03 | 已实测 | 所有入站/出站**应用数据均为文本帧 JSON**（主连接 36 条 in:text、2 ping、2 pong、1 close；无 binary）。 | `04-mux.json.main.close.eventCounts`；`protocol.binaryFrame` |
| W-04 | 已实测 | 扩展协商（offer `Sec-WebSocket-Extensions: permessage-deflate; client_max_window_bits`）→ 101 响应 `sec-websocket-extensions: permessage-deflate`；随后 `session/control` baseline 以 **RSV1 压缩帧**到达（`compressedFrames:1`，inflate 后 1662 字节文本），探针用 `node:zlib inflateRawSync(..., {finishFlush: Z_SYNC_FLUSH})` 解开并 JSON 解码成功（`inflatedFrames:1`, `baselineDecoded:true`）。**不 offer 时服务端不协商、不压缩**（主连接全部文本帧 RSV=0，未出现 `compressed-frame`/协议错误）。 | `04-mux.json.protocol.deflateNegotiation`；`frame-session-control-baseline-deflate-negotiated.json`；`ws-deflate-negotiation` |

> 重要：deflate 协商后服务端对 ≥1024 字符的文本帧压缩（源码 `index.ts:381` 的 `text.length >= 1024`）；本次 baseline 含 projections，inflate 后 1662 字符，确实被压缩。**不请求扩展最省事**（本次主流程全部未压缩）；若原生网络栈自动 offer 扩展，必须能解 RSV1。跨多条消息的 context takeover 未验证（探针只 inflate 首条）。

### 4.2 首帧 / 帧类型 / 顺序（主连接，`t` = 连接后毫秒）

| # | 状态 | 实测值 | 证据 |
|---|---|---|---|
| W-05 | 已实测 | `session/control` 开流 args `{}`：`{type:"open",streamId:"control-1",endpoint:"session/control",payload:{args:{}}}` → 首 item `{"type":"item","streamId":"control-1","value":{"type":"baseline","value":{"projections":{"<sessionId>":{"asOfSeq":2,"values":{…}}}}}}`（**只有一个 baseline item，没有前置空帧**）。 | `frame-session-control-baseline.json`；`04-mux.json.main.control`；`ws-control-baseline-item` |
| W-06 | 已实测 | `session/follow` args `{request:{address:{kind:"session",sessionId}, activate:true, assistantStream:true}}` → 首 item 的 `value` 为 snapshot，**键 = `assistantStream, cursor, hasMore, header, projections, records, type`**；`cursor:2`、`records:3`、`hasMore:false`、`header:{version:4,id:<sessionId>,createdAt,cwd:"<WORKSPACE>",isSeeded:false,agentPreset:"standard"}`、`projections:{asOfSeq:2, values:{…}}`、`assistantStream:{revision:0}`。`follow-1`/`follow-2` 两个流都在 ~29–31 ms 收到这个 snapshot。 | `frame-session-follow-snapshot.json`；`04-mux.json.main.follow`；`ws-follow-snapshot-item`、`ws-follow-two-streams-snapshot` |
| W-07 | 已实测 | snapshot 之后的增量 item 类型（本 run 实测）：`{type:"event", event:{type,seq,time,data,…,surfaceOp?}}`、`{type:"assistant-stream", frame:{type:"start"|"chunk"|"end", …}}`、`{type:"projection", sessionId, seq, changes:[{key,val}]}`。`follow-2` 在 prompt 后收到 **16 event + 3 assistant-stream**（start@483 / chunk@491 / end@493）；`control-1` 收到 **14 条 projection**（seq 3,4,5,6,7,8,9,10,11,12,13,14,17,18；changes 覆盖 inbox、turnOutline、sessionListMetadata、sessionStats、contextPressure、contextBreakdown、modelSelection、title 等）。 | `frame-session-follow-event.json`、`frame-session-follow-user-message.json`、`frame-session-follow-assistant-stream.json`、`frame-session-control-projection.json`；`04-mux.json.main.timeline`、`.controlProjections` |
| W-08 | 已实测 | 主连接顺序（timeline）：t=1 `open control-1` → t=4 control baseline → t=27 open follow-1/follow-2 → t=29/31 snapshot → t=43 `cancel follow-1` → (marker t=403 HTTP prompt) → t=415 首条 follow-2 event (`agent/inbox/spliced`) + control projection → t=483 `user/message`(seq8) 等 → t=493 `turn/end`；t=2014 / 4026 两次 ping；t=4044 服务端回 close(1000)。 | `04-mux.json.main.timeline` |
| W-09 | 已实测 | **并发与取消**：cancel `follow-1` 后，`follow-1` 在任何时刻（cancel 发送后）**收到 0 帧**（无 item、无 error、无 end —— 静默取消）；`follow-2` 在 cancel 之后仍收到 16 条 event item（事件时间 415–493 ms 均晚于 cancel 43 ms），`control-1` 仍收到 14 条 projection。两个流/控制流互不影响。 | `04-mux.json.main.follow1AfterCancel`、`.follow2AfterCancel`、`.concurrentStreams`；`ws-cancel-one-stream-silent`、`ws-concurrent-other-stream-continues` |
| W-10 | 已实测 | 客户端 `close(1000,"probe main done")` → 服务端回 close 帧 **code 1000, 同一 reason**；TCP 正常关闭（`closedAtMs=4044`）。 | `04-mux.json.main.close` |
| W-11 | 已实测 | 自然 `end`：`open` `userQuestions/watchTimeout`，args `{agentId:<sessionId>, id:"native-probe-no-such-timeout"}` → 该 async generator 无 yield 直接完成 → 服务端发 **`{"type":"end","streamId":"end-ue-1"}`**（无 item）。 | `04-mux.json.protocol.naturalEnd`；`frame-stream-end.json`；`ws-server-end-frame` |
| W-12 | 未实测 | `assistantStream` 字段在**不传** `assistantStream:true` 时是否缺席（只测了 true 时存在 `{revision:0}`；源码显示按 flag 绑定）。 | — |
| W-13 | 未实测 | `session/follow` 对不存在 session 的错误帧；`observeEvent`/`observeState`；`$events` 转发事件流；服务端主动关闭 `1001 "peer left"`（peer 释放）；重连/无重放。 | — |

### 4.3 协议边界与错误帧

| # | 状态 | 实测 | 证据 |
|---|---|---|---|
| W-14 | 已实测 | **二进制帧**（把合法 open JSON 放进 opcode=2）→ 服务端 close **1003** `text messages required`；未发任何 item。 | `04-mux.json.protocol.binaryFrame`；`ws-binary-frame-close-1003` |
| W-15 | 已实测 | **非法 JSON 文本** → close **1008** `invalid Remote stream request`。 | `.protocol.invalidJsonText`；`ws-invalid-json-close-1008` |
| W-16 | 已实测 | **重复 open 同一 streamId**（连续发两个 `dup-1`）→ close **1008** `invalid Remote stream request`（未发 baseline）。 | `.protocol.duplicateOpen`；`ws-duplicate-open-close-1008` |
| W-17 | 已实测 | **未知 endpoint**（`open session/doesNotExist`）→ 该流收 error 帧 `code:"gateway/invocation-unavailable"`，`message:"typert gateway: session/doesNotExist: no active Remote method exports this endpoint"`, `details:{endpoint:"session/doesNotExist"}`；**连接仍可用**，随后 `open session/control` 正常收 baseline。 | `.protocol.unknownEndpoint`；`frame-error-unknown-endpoint.json`；`ws-unknown-endpoint-error-frame`、`ws-connection-survives-stream-error` |
| W-18 | 已实测 | open 的 payload 形状错误：`payload:{}` → error **`gateway/internal`** `"Remote payload must contain exactly one plain-object args field"`；`payload:{"args":{}}`（`session/follow` 缺 `request`）→ error **`gateway/arguments-invalid`** `missing "request"`；`payload:{"args":{} }` 与 `args:{request:{}}` 缺失情形同码。 | `.protocol.followPayloadErrors`；`frame-error-open-payload-empty.json`、`frame-error-follow-missing-request.json`；`ws-open-payload-empty-error`、`ws-open-payload-noargs-error` |
| W-19 | 已实测 | **非流方法走 mux**（`open session/list`）→ error **`gateway/signature-invalid`** `"typert gateway: session/list: unary Remote methods cannot be opened through the stream carrier"`；**流方法走 HTTP**（`POST session/follow`）→ 200 ok=false 同 code `"stream Remote methods must be opened through the stream carrier"`。 | `.protocol.nonStreamViaMux`、`.protocol.streamMethodViaHttp`；`frame-error-nonstream-via-mux.json`；`ws-nonstream-method-error-frame`、`http-stream-method-business-error` |
| W-20 | 已实测 | **上行 inbox 262144 字节上限**：对不消费 uplink 的 `session/control` 流连续发 `item`，每帧 value pad 50000 → JSON 文本每帧 **50062 B**；前 5 帧共 250310 B 未报错；第 6 帧累计 **300372 B** 后收 error **`gateway/uplink-overflow`** `"api gateway: Remote stream uplink exceeded 262144 buffered bytes"`, `details:{endpoint:"session/control"}`；物理连接仍开。 | `.protocol.uplinkOverflow`；`frame-error-uplink-overflow.json`；`ws-uplink-overflow-error` |
| W-21 | 已实测 | 已 `end` 的流再发 `item` → error **`gateway/protocol`** `"api gateway: Remote stream uplink item after end"`。 | `.protocol.itemAfterEnd`；`frame-error-item-after-end.json`；`ws-item-after-end-error` |
| W-22 | 未实测 | `streamOutboxBytes=1048576` 慢消费者背压；`ws` 的 `maxPayload`/单帧超大帧；HTTP body 上限 300MB 的 413。 | `run-summary.highlights.limits.notExercised` |

### 4.4 心跳 / 空闲 / 关闭

| # | 状态 | 实测 | 证据 |
|---|---|---|---|
| W-23 | 已实测 | 健康主连接（autoPong）：服务端 Ping 帧（opcode 0x9，payload 0 字节）在 **t=2014、4026 ms** 到达，间隔 **2012 ms**；客户端自动回 Pong（同 payload），`pongsSent=2`；两次 ping 后连接仍 open。 | `04-mux.json.main.heartbeat`；`ws-heartbeat-ping-pong` |
| W-24 | 已实测 | **>10 秒空闲存活**：连接后客户端**不发任何应用文本帧**（只自动 Pong），持续 **10010 ms**：收到 5 次 Ping（t=277, 2281, 4286, 6296, 8308；间隔 2004–2012 ms）、回 5 次 Pong、连接仍 open、无 close 帧。 | `.protocol.idleSurvival`；`ws-idle-survival-10s-auto-pong` |
| W-25 | 已实测 | **不回 Pong 的终止**：autoPong=false 且无任何入站/出站应用帧：t=265、2268 收到两次 Ping（不回），**t=4271 ms TCP 直接被断开**（无 RFC6455 close 帧；closeFrame=null，无 transportError 记录）；此前一版 run 为 5807/5819 ms → **取决于全局 2s 心跳定时器相位：连续 2 次未活跃后在下一个 tick terminate，约 4–6 s**。 | `.protocol.noPong`；`ws-no-pong-heartbeat-termination` |
| W-26 | 未实测 | 服务端主动 close 1001 `"peer left"`（停实例时未见 live socket）；close 1000 之外的其它关闭码（如 1009 等）。 | — |

## 5. 同主机不同端口 / Origin / Host 隔离（任务 D）

`05-isolation.json`（主实例 3083，隔离实例 3084，各自独立 `DSH_HOME`；`05-isolation.json.calls[]` 为 9 条结果）：

| # | 请求（目标 / Host / Origin / Cookie） | 实测 | check id |
|---|---|---|---|
| I-01 | 基线：主 3083 / 3083 / 主 Origin / 主 Cookie，POST session/list | **200** | `isolation-baseline-main-200` |
| I-02 | **主 Cookie → 隔离 3084**，HEAD `/`（Host/Origin=3084） | **401** | `isolation-same-cookie-other-port-head-401` |
| I-03 | **主 Cookie → 隔离 3084**，POST `/api/session/list`（Origin=3084） | **401** | `isolation-same-cookie-other-port-api-401` |
| I-04 | 把**同值**改名成 3084 的 authority hash（`dsh-remote-m7-cK…`）→ 3084 HEAD `/` | **401** | `isolation-renamed-cookie-other-port-401` |
| I-05 | 主 3083，给主 Cookie 末尾追加 1 字节（篡改） | **401** | `isolation-tampered-cookie-401` |
| I-06 | 主 3083（Cookie 主），但 `Origin: http://2.0.1.3:3084` | **403** | `isolation-same-ip-other-origin-http-403` |
| I-07 | 主 3083，`Host: 2.0.1.3:3084`、**无 Origin**、主 Cookie | **401** | `isolation-host-override-authority-cookie-rejected` |
| I-08 | 主 3083，`Host: 2.0.1.3:3084`、`Origin: http://2.0.1.3:3083`、主 Cookie | **403** | `isolation-host-origin-mismatch-403` |
| I-09 | 主 3083，`Host` 与 `Origin` 都是 `2.0.1.3:3084`、主 Cookie | **401**（Host/Origin 自洽，但 Cookie 绑定 3083 authority） | `isolation-host-and-origin-other-with-main-cookie`（info） |
| I-10 | 隔离 3084，无 Cookie，HEAD `/` | **401** | `isolation-second-instance-no-cookie-401` |

- Cookie 名由 authority 的 sha256 决定（`05-isolation.json.summary`：主名 `dsh-remote-3ksi48Z_…`，3084 期望名 `dsh-remote-m7-cK…`，`cookieNameDependsOnAuthority:true`）。
- I-02/I-04 同时受“隔离实例独立 DSH_HOME/签名 key”影响；但 **I-07/I-09 在同一主实例（同一 key）上只改 Host authority，主 Cookie 已被 401**，与源码「cookie name + payload.authority 双绑定」一致。
- WS 异端口 Origin → 403 见 W-02（`ws-wrong-origin-other-port`）。

## 6. 静态预期 vs 实际差异 / 需在合同中写清的细节

1. **`session/list` 的 wire 键是 `_request`**：实测确认；`{}` / `{request:{}}` 均为 HTTP 200 + `gateway/arguments-invalid`（不是 400/415）。✅ 与 contract-scout 静态一致。
2. **`session/list` 返回只有 `items`，无 `nextCursor`**；`cursor` 字段可带但同结果（仅单会话规模），Host 不读。与静态一致。
3. **“空对话”≠ `records:[]`**：新建会话未 prompt 前 `session/events` 已有 3 条 bootstrap 记录（`permission/preset` seq0、`sandbox/mode` seq1、`approval/policy` seq2），`cursor=2, hasMore=false`。写 P0-04“空对话”断言时不要假设 0 条。
4. **`sessionId` 形如 `session-<uuid>`（44 字符）**，`session/create` 返回 `{sessionId, agentPreset:"standard"}`；`session/list` item 也带 `projections`（`kind:"sequenced"`）。
5. **`session/follow` snapshot 首帧键集合**（assistantStream:true）：`assistantStream, cursor, hasMore, header, projections, records, type`；`header` 键：`agentPreset, createdAt, cwd, id, isSeeded, version`（version=4）；`projections={asOfSeq,values}`；`assistantStream={revision:0}`；`records` 是 `{type:"event",event}` 的 3 条 bootstrap。**`assistantStream` 不传 flag 时是否缺席未实测**。
6. **后续帧 value 类型**：`event` / `assistant-stream`（`frame.type` 有 `start`/`chunk`/`end`）/ `projection`（`changes:[{key,val}]`）。event 可能带可选 `surfaceOp`（如 `"append"`）。
7. **`session/prompt` 后 `user/message` 不止 1 条**：本 run 共 4 条（第 1 条是固定 prompt 文本，另 3 条是注入的 `<system-reminder>`；均 `role:"user"`），不要按 `event.type=="user/message"` 计数做“一条消息”；用 `data.source.rpcId`/文本区分。`source.rpcId` 等于 prompt `requestId`。
8. **同 requestId 重发幂等**：Host 返回 `{accepted:true}` 且历史不新增 `user/message`/`turn/start`（cursor 仍 18）。这是 Host 的 durable receipt 去重（源码 `commands.ts:348,417-439`），不是 HTTP `rpcId` 幂等。
9. **错误码比静态表更细**：未知 endpoint 是 `gateway/invocation-unavailable`（不是 `definition-unavailable`）；`session/follow` 缺 `request` 是 `gateway/arguments-invalid`；`open` payload `{}` 是 `gateway/internal`；非流方法走 mux / 流方法走 HTTP 都是 `gateway/signature-invalid`（message 分别 "unary ... cannot be opened..." / "stream ... must be opened..."）。
10. **WS 鉴权的 401/403 响应带 `content-type: text/plain; charset=utf-8`**（body `unauthorized` 12B / `forbidden` 9B，`cache-control:no-store`）；而**HTTP RPC 的 401/403 实测没有 Content-Type 头**（仅 `cache-control:no-store`、`connection:close`、`transfer-encoding:chunked` + 短文本）。客户端不要假设 4xx 一定是 JSON。
11. **WS 栅栏允许省略 Origin**：带有效 Cookie、无 Origin → 101。浏览器必带 Origin，原生应照常带同源 Origin；但服务端不因缺 Origin 拒绝（Host 必须仍是绑定地址/trustedHost）。与合同 §2.8 的“无 Origin 可以”一致。
12. **心跳终止时间不是固定 6s**：服务端 Ping 间隔约 2s（实测 2004–2012ms），连续 2 次未活跃后在下一 tick（全局定时器，相位与连接无关）终止 → 实测 4271ms（最终 run）与 5807/5819ms（前两 run），约 4–6s；终止为 TCP 直接断，**无 close 帧**。健康连接下 >10s 无应用帧仍存活（5 ping/5 pong）。
13. **deflate**：不 offer → 无扩展、全部未压缩（主流程 36 条文本帧）；offer → 响应 `permessage-deflate`，≥1024 字符文本帧压缩（baseline 1662 字符被 RSV1 压缩），可 inflate 解码。**原生端若自动 offer 必须能解压缩**；不自动 offer 时按未压缩文本处理即可。
14. **上行超限**：262144 B 是**逻辑流未消费 uplink 的缓冲字节**（按 JSON 文本字节累计），不是单帧 WebSocket 上限；第 6 帧 300372 B 触发 `gateway/uplink-overflow` error 帧，连接保留。`streamOutboxBytes=1048576` 未达铭。
15. **自然 `end`**：`userQuestions/watchTimeout`（`agentId`=sessionId + 不存在的 timeout id）可产生无 item 的 `{type:"end",streamId}`；真实读历史的长流（control/follow）本 run 未自然结束。
16. **`session/state.active` 创建后即 true**（fresh empty 会话）；`running:false`；prompt 后 `cursor` 2→18，`running` 因无 key 立即 false。
17. **`session/wait` 在 idle 时立即返回** `{reason:"idle", state, output:{records:[],truncated:false}}`，不是 timeout 分支；timeout 分支未实测。
18. **标题**：`session/title` 事件 `{title:"DSH-NATIVE-PROBE-P0-02 fixed test messag"（40 字符截断）, messageSeqs:[8], source:{kind:"fallback"}}`；同 turn 还出现 `session/title-llm-request`（980 字节的标题 LLM 请求元数据）→ 标题不是简单取前 N 字符（由 Host 计算）。

## 7. 未实测 / 未决清单（明确标“未实测”）

- **运行中 turn 的 `session/cancel`** 与 running→false 状态变化（fresh 隔离 home 无模型 key，turn 立即以 provider error 结束；只测了 idle cancel：`accepted:true`，state 回读 cursor 18 / running false 不变）。
- `streamOutboxBytes=1048576` 慢消费者背压；`ws` 的 `maxPayload` / 单帧超大帧；HTTP body 300MB 413。
- permessage-deflate 的**跨消息 context takeover**、连续多帧压缩、分片压缩（只验证了首条 baseline 的单帧 inflate）；服务端响应扩展无参数（`permessage-deflate`）。
- 多会话 `session/list` 排序（`updatedAt` 降序）与 `hasMore` 分页边界、删除/归档会话；`session/follow` 不存在 session 的错误；`session/observeEvent`/`observeState`；`$events` 转发事件流。
- 服务端主动 close `1001 "peer left"`（停实例时未观察 live socket）；重连/无重放/快照重开。
- HTTPS listener / `Secure` cookie / 反向代理 `publicUrl`；Cookie 过期、续期、撤销；配对 deny/cancel/expiry、`pairing/status` 立即 429 slow-down、`pairing/request` busy/rate limit（这些见既有 `docs/protocol.md` 的旧实测，本轮未重复）。
- 非 owner 角色的 `remoteAccess` 限制（本探针只用 owner）。
- `session/list` 的 `_request` 内额外字段（除 cursor）的严格性；`session/follow`/`session/events` 的 `maxMessages`/`turnWindow`/`beforeSeq`/`throughSeq` 边界。

## 8. 探针迭代记录（供审计）

- 21:54 中间 run：`ws-deflate-negotiation` 唯一失败（`Z_BUF_ERROR`；Node `inflateRawSync` 对 sync-flush 流需 `finishFlush: Z_SYNC_FLUSH`，仅追加 `00 00 ff ff` 不够）；同版 `run-summary` 的 `failure:null` 是探针 `let failure` 未初始化为 `null` 的 bug（导致 status failed 但 failure null）——均已修复。
- 21:55 run：修了 failure 初始化；deflate 仍失败（当时只加了 tail，未设 finishFlush）；随后改用 `finishFlush: Z_SYNC_FLUSH`。
- 21:56 run（最终）：**82 checks / 76 pass / 0 fail / 6 info / exit 0**；`failure:null` 且 `status:"passed"`。
- 证据 `03-session-http.json` 已去重（同一 77KB event page 只保留一份 `eventsAfter.value`；`pageAfter` 仅保留比较结果/摘要；`02` 保留完整 envelope 样本）。运行前 `run-summary.written` 的 sha256 可校验所有生成文件。

## 9. 给 contract-scout 的引用速查

| 想引用的结论 | check id / 文件 |
|---|---|
| `session/list` 的 `_request` 键与两种错误 | `session-list-valid-args`、`session-list-missing-args-business-error`、`session-list-wrong-args-key-business-error`；`02-http-boundary.json` |
| 成功/失败 envelope 与 rpcId | `session-list-valid-args`、`http-rpc-bad-envelope-business-error`、`http-rpc-bad-envelope-no-rpcid-invalid-request`、`http-rpc-method-mismatch-business-error`、`http-rpc-payload-missing-args-internal`、`http-rpc-missing-required-field-business-error` |
| 状态码矩阵 | `02-http-boundary.json`（`checks: http-*`） |
| `session/control` 首帧 | `frame-session-control-baseline.json`、`ws-control-baseline-item`、`04-mux.json.main.control` |
| `session/follow` 首帧完整 keys | `frame-session-follow-snapshot.json`、`ws-follow-snapshot-item`、`04-mux.json.main.follow` |
| follow 后续 event / assistant-stream / projection | `frame-session-follow-event.json`、`frame-session-follow-user-message.json`、`frame-session-follow-assistant-stream.json`、`frame-session-control-projection.json`、`04-mux.json.main.timeline` |
| 并发 cancel 静默 | `ws-cancel-one-stream-silent`、`ws-concurrent-other-stream-continues`、`04-mux.json.main.{follow1AfterCancel,follow2AfterCancel,concurrentStreams}` |
| 帧错误 / 关闭码 | `ws-binary-frame-close-1003`、`ws-invalid-json-close-1008`、`ws-duplicate-open-close-1008`、`frame-error-*.json` |
| 上行上限 | `ws-uplink-overflow-error`、`frame-error-uplink-overflow.json`、`04-mux.json.protocol.uplinkOverflow` |
| 自然 end | `ws-server-end-frame`、`frame-stream-end.json`、`04-mux.json.protocol.naturalEnd` |
| 心跳/空闲/无pong | `ws-heartbeat-ping-pong`、`ws-idle-survival-10s-auto-pong`、`ws-no-pong-heartbeat-termination`、`04-mux.json.main.heartbeat`、`.protocol.idleSurvival`、`.protocol.noPong` |
| deflate | `ws-deflate-negotiation`、`04-mux.json.protocol.deflateNegotiation`、`frame-session-control-baseline-deflate-negotiated.json` |
| 跨端口/Origin/Host 隔离 | `05-isolation.json.calls[]`；`isolation-*`；`highlights.sameHostOtherPortIsolation` |
| 空对话 bootstrap / page==events | `session-events-empty-page-shape`、`session-page-alias-equals-events`、`03-session-http.json.eventsBefore` |
| 同 requestId 幂等 | `session-prompt-duplicate-request-id-idempotent`、`03-session-http.json.duplicateRequestId` |
| idle cancel + state 回读 | `session-cancel-when-not-running`、`session-state-after-idle-cancel-readback`、`03-session-http.json.idleCancel/stateAfterIdleCancel` |
| `session/wait` idle | `session-wait-shape`、`03-session-http.json.wait.value` |
| 配对完整流程 / Cookie | `01-pairing.json`；`pairing-request`、`pairing-owner-listed-and-approved`、`pairing-completed-set-cookie`、`pairing-cookie-name-binds-authority` |
