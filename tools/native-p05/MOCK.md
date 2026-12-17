# P0-05 同源 mock mux 服务器（RFC 6455）

为 P0-05（设备端 Network Kit WS 实时流）准备的**零第三方依赖** Node 24 mock 服务器，用来在停掉 3092 上的真实 DSH 后，临时占用同一个 origin `http://2.0.1.3:3092` 的 `/api/remote.mux`，做确定性的设备端测试：握手头（Cookie/Origin/扩展）、control 投影、follow 快照+事件+流式增量、error/end/binary/large/close、取消后迟到帧、心跳缺失等。

- 服务器：[`tools/native-p05/mock-mux-server.mjs`](./mock-mux-server.mjs)
- Node 自测：[`tools/native-p05/mock-selftest.mjs`](./mock-selftest.mjs)
- 自测摘要：[`artifacts/native/P0-05/mock/node-selftest.json`](../../artifacts/native/P0-05/mock/node-selftest.json)
- 自测后状态证据（reset 前）：[`artifacts/native/P0-05/mock/selftest-state-before-reset.json`](../../artifacts/native/P0-05/mock/selftest-state-before-reset.json)
- 自测服务器日志：[`artifacts/native/P0-05/mock/selftest-server.log`](../../artifacts/native/P0-05/mock/selftest-server.log)
- 自测各 server 状态镜像：`artifacts/native/P0-05/mock/selftest-main-state.json`、`selftest-state-after-final.json`、`selftest-{nopong,ping,edge}-state.json`

> **3092 安全规则**
> - 自测**从不**碰 3092：它只绑定 `127.0.0.1` 的 `--port 0`（OS 分配的临时端口），并在第一个检查里断言端口 ≠ 3092、hostname = `127.0.0.1`。自测也不会读取/停止真实 DSH。
> - 只有 lead 在**确认停掉 3092 的 DSH** 之后，才用默认 `--host 2.0.1.3 --port 3092` 启 mock。mock 遇到端口占用会打印明确错误并退出（exit 1），不会去杀任何进程。
> - **绝不记录 Cookie 值**：mock 只记录 `hasCookie` / 名称前缀 / 掩码名；不记录 `Cookie:` 原文、`Sec-WebSocket-Key`、任何 token/owner-url。日志同样不打印这些值（只打印 header 名列表、Origin、Host、存在性布尔）。

---

## 1. 启动 / 停止 / 状态文件

在仓库根目录（`D:\git\myremotedsh`）运行：

```powershell
# 1) 先确认 3092 已由 lead 停掉（不要由本工具停止 DSH）
Get-NetTCPConnection -LocalPort 3092 -State Listen -ErrorAction SilentlyContinue

# 2) 启动 mock（默认就是 --host 2.0.1.3 --port 3092；显式写出便于留证）
node tools/native-p05/mock-mux-server.mjs --host 2.0.1.3 --port 3092 --state artifacts/native/P0-05/mock/mock-state.json
```

启动成功后 stdout 会打印（可重定向到日志）：

```
[mock-mux] listening http://2.0.1.3:3092
[mock-mux] P0-05 mock mux ready | ws: GET /api/remote.mux | state: GET /__mock/state | reset: POST /__mock/reset
[mock-mux] state file: D:\git\myremotedsh\artifacts\native\P0-05\mock\mock-state.json
[mock-mux] heartbeat: replyPong=yes pingIntervalMs=0 lateAfterCancelMs=200 host=2.0.1.3 port=3092
```

- 默认值：`--host 2.0.1.3`、`--port 3092`、`--state <repo>/artifacts/native/P0-05/mock/mock-state.json`。`--state` 可省略（用默认路径）或传任意绝对/相对路径（自动建父目录）。
- 停止：`Ctrl-C`（SIGINT/SIGTERM）；正常退出前会 flush 状态文件。被强制结束时状态文件也已按 ≤20 ms 防抖保持最新。
- 端口占用：打印 `cannot bind 2.0.1.3:3092: address already in use` 并退出 1；不会 flush 覆盖旧状态，也不会影响已占用端口的进程。
- **state 镜像文件**（`--state`）与内存状态一致；每 ~20 ms 原子写（tmp + rename）；`GET /__mock/state` 永远读当前内存（最准）。设备测试结束后读文件或 HTTP 均可；建议以 `GET /__mock/state` 落盘留证。
- `--help` 打印全部选项。

### 常用选项

| 选项 | 默认 | 作用 |
|---|---|---|
| `--host <ip>` | `2.0.1.3` | 绑定地址；自测用 `127.0.0.1` |
| `--port <n>` | `3092` | TCP 端口；`0` = 临时端口（自测用） |
| `--state <file>` | `artifacts/native/P0-05/mock/mock-state.json` | 状态镜像 JSON 文件 |
| `--no-pong` | 关 | 收到客户端 WS Ping **不回 Pong**（供客户端 `pongTimeout` 测试） |
| `--no-late-after-cancel` | 关 | 取消流后不发 200 ms 迟到 `item` |
| `--ping-interval <ms>` | `0` | >0 时每个连接定时向客户端发 WS Ping（测客户端自动回 Pong） |
| `--quiet` | 关 | 抑制事件日志（启动行仍打印） |

---

## 2. HTTP 表面

| 请求 | 行为 |
|---|---|
| `GET /api/remote.mux` + `Upgrade: websocket` 等 | **101 Switching Protocols**；手写 RFC 6455 握手，`Sec-WebSocket-Accept = base64(sha1(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"))`；**不返回** `Sec-WebSocket-Protocol`、**不返回** `Sec-WebSocket-Extensions`（即使客户端 offer 了 `permessage-deflate`，也不协商；客户端 deflate 应视为未启用）。 |
| `GET /__mock/state` | 200 JSON：当前内存状态（见 §6）。无缓存。不需要 Cookie。 |
| `POST /__mock/reset` | 200 `{ok:true, resetAt, resetCount}`：清空全部证据数组、`streams{}`、计数、`closed`、计时器；**断开现有 WS 连接**（尽力发 Close 1000 `mock reset`，随后 end；旧连接事件因 generation 变化被忽略）；保留 `server` 配置（host/port/noPong/...）并继续监听。状态文件立即重写。 |
| `GET /__mock/health` | 200 `{ok:true, mock:"p05-mock-mux", pid, port}`。 |
| `GET /api/remote.mux`（非 Upgrade） | 426 `{ok:false, error:"upgrade-required", ...}`（不记录为 handshake）。 |
| 其他路径 / 方法 | 404 `{ok:false, error:"not-found", method, path}`。 |

握手接受条件（`accepted` 记录）：`GET` + `Upgrade: websocket` + `Connection: Upgrade` + 有 `Sec-WebSocket-Key` + `Sec-WebSocket-Version: 13`。**Cookie 与 Origin 完全不校验**：有/无 Cookie、任何 Cookie 名值、同源/异源 Origin、`Origin: null` 都会接受；记录实际收到的值/存在性供设备测试判定（mock 不是鉴权边界）。不满足上述条件则 400（仍写入 `handshakes[]`，`accepted:false`、`rejection` 列原因）。

### 握手记录字段（`handshakes[]`，**绝不含 Cookie 值**）

```jsonc
{
  "id": "hs-1", "ts": 1797519..., "t": 25, "connectionId": "conn-1",
  "remoteAddress": "127.0.0.1", "method": "GET", "path": "/api/remote.mux",
  "accepted": true, "rejection": null, "responseStatus": 101,
  "hasCookie": true, "cookieCount": 1,
  "cookiePrefixDshRemote": true,          // 任一 cookie **名**以 dsh-remote- 开头
  "cookieName": "dsh-remote-*",           // 掩码：dsh-remote-* | other-* | null（不记真名/值）
  "dshRemoteCookieCount": 1, "hasOtherCookie": false,
  "origin": "http://2.0.1.3:3092",        // 原文（非秘密）；无则 null
  "host": "2.0.1.3:3092",
  "originScheme": "http", "originAuthority": "2.0.1.3:3092", "originPort": "3092",
  "originHasPort": true,                  // origin authority 文本里显式带 :port
  "originAuthorityEqualsHost": true,      // origin authority 与 Host 头（忽略大小写）相等
  "originHostName": "2.0.1.3",
  "hasUpgrade": true, "hasConnection": true, "hasSecKey": true, "secKeyLooksValid": true,
  "secVersion": "13",
  "hasSecWebSocketProtocol": false,       // 客户端是否发了 Sec-WebSocket-Protocol
  "hasSecWebSocketExtensions": false,     // 客户端是否发了 Sec-WebSocket-Extensions
  "secWebSocketExtensions": null,         // 原文 offer（或 null）；mock 的响应绝不带扩展
  "headerNames": ["connection","cookie","host","origin","sec-websocket-key","sec-websocket-version","upgrade"], // 排序后的名字，绝不含值
  "responseHeaders": ["connection","sec-websocket-accept","upgrade"],
  "responseHasSecWebSocketProtocol": false, "responseHasSecWebSocketExtensions": false,
  "responseSecWebSocketAccept": "..."     // 派生自客户端 key 的 accept；不含 key 本身
}
```

`cookiePrefixDshRemote` 是对 Cookie 头中每个 `name=value` 的 **name** 前缀判断（DSH 真 Cookie 名形如 `dsh-remote-<hash>`）。**任何字段都不含 Cookie 值或 `Cookie:` 原文**；`headerNames` 只有名字。自测会用合成 Cookie 值做全量扫描断言其从不出现在 state 文件、HTTP state 和服务器日志中（见 `node-selftest.json` → `safety`）。

---

## 3. 场景表（`open` → 行为）

`open` 帧形状：`{"type":"open","streamId":"<客户端自定>","endpoint":"<endpoint>","payload":{"args":{...}}}`。`streamId` 全程用客户端给的值，原样回显。
`payload.args` 是标准位置；对 `mock/*` 为方便手写探针，也兼容把 args 直接放在 `payload` 里（`{"payload":{"kb":256}}`）。`session/follow` 严格要求 `payload.args.request`。

### 3.1 一览

| endpoint | args（payload.args） | 行为（服务端 → 该 streamId） |
|---|---|---|
| `session/control` | `{}`（忽略内容） | 立即 1× `item` `{type:'baseline',value:{projections:{}}}`；之后**每 2000 ms** 1× `item` `{type:'projection',sessionId:'mock-session',seq:n,changes:[{key:'title',val:'Mock 标题 n'}]}`（n=1,2,3…，按流独立从 1 递增）。无限流，直到 `cancel`/socket 关闭/服务端 reset。 |
| `session/follow` | `{request:{address:{kind:'session',sessionId:'<id>'},activate?:true,assistantStream?:true}}` | 正常：立即 `snapshot`，之后每 1500 ms 一条 `event`（seq 从 5 起递增，user/assistant 交替）；`request.assistantStream===true` 时在每个 assistant 事件之前再发 `assistant-stream` 帧。无限流。 |
| `session/follow`（`sessionId:'mock-missing'`） | `{request:{address:{kind:'session',sessionId:'mock-missing'},...}}` | **仅** `error` 帧 `{code:'session/not-found',message:'mock session not found',details:{sessionId:'mock-missing'}}`；无 snapshot、无 end；流终止。 |
| `session/follow`（缺/非法 request） | `{}` / `{request:null}` / 无 `address.sessionId` 等 | **仅** `error` 帧 `{code:'gateway/arguments-invalid', message:'… missing "request"', details:{endpoint:'session/follow'}}`（缺 request 时 message 含 `missing "request"`）；无 snapshot、无 end。 |
| `mock/end` | 任意/省略 | 1× `item` `value:{type:'mock/hello',message:'P0-05 mock hello',streamId,time:1766000000000}`，随后 1× `end` `{type:'end',streamId}`；流状态 `ended`。测试端正常结束。 |
| `mock/error` | 任意/省略 | 1× `error` `{code:'mock/error',message:'mock error frame',details:{}}`；**无 end**；流状态 `errored`。 |
| `mock/binary` | 任意/省略 | 发 **1 个二进制 WS 帧（opcode 2）**，payload 是合法 JSON 文本：`{"type":"item","streamId":"<id>","value":{"type":"mock/binary","marker":"P0-05 mock binary WS frame (opcode 2, valid JSON bytes)","streamId":"<id>"}}`。之后**保持连接且该流 active**（可继续收/开其它流）。流状态 `active`、`binarySent:true`。 |
| `mock/large` | `{kb:16|64|256|1024}`，或 `{kbs:[16,64,...]}`（多次发在同一流），缺省 `kb:16`；`1 ≤ kb ≤ 16384` | 每个 kb 发 1× 文本 `item`：`value:{type:'mock/large',kb,text:'x'.repeat(Math.floor(kb*1024))}`。整帧 payload 必 **> kb*1024 字节**（文本本身即 kb KiB，加 JSON 信封）；`sent[]` 记录 `kb/textLength/bytes/payloadBytes`。流保持 active。非法 kb → `error` `gateway/arguments-invalid`。 |
| `mock/close` | `{code?:1008, reason?:'mock policy'}` | **100 ms 后**服务端发送 WS **Close 帧**（opcode 8，code/reason 指定值，默认 1008/`mock policy`；非法 code 回退 1008）。约 800 ms 宽限后 end TCP（客户端回 Close 则立即收尾）。流状态 `closed-by-server`；`closes[]`/`closed` 记 `by:'server'`；客户端回的 Close 另记 `by:'client-echo'`。会关闭该物理 socket（同 socket 其它流变 `socket-closed`）。若在 100 ms 内被 `cancel` 则不发送。 |
| 其它任何 endpoint | 任意 | `error` `{code:'gateway/invocation-unavailable',message:'mock unknown endpoint',details:{endpoint:'<endpoint>'}}`；无 end。例：`session/doesNotExist`。 |
| `cancel`（客户端帧） | — | 该流 `state:'cancelled'`、`cancelled:true`、`active:false`、清定时器、从活跃集移除；若开过 `lateAfterCancel`，**+200 ms** 发一条 `item`（见 §3.5）。同 socket 其它流继续。 |
| 上行 `item` / `end`（客户端帧） | — | 只记录（`clientFrames[]` + `stream.uplinkItems/uplinkEnds`），不产生响应，不终止流（mock 没有 uplink 消费者）。 |
| 其它 endpoint 的 `payload` 格式 | — | `session/control` 不校验 args；`session/follow` 校验 `args.request.address.sessionId`；`mock/*` 最宽容。 |

### 3.2 `session/follow` 正常快照（`item.value` 精确形状）

```jsonc
{
  "type": "snapshot",
  "header": {
    "version": 4,
    "id": "mock-stream",                         // 固定，不随请求 sessionId 改变
    "createdAt": 1766000000000,                   // 固定常量（确定性）
    "cwd": "<TEST_ROOT>\\a\\same-name",           // JSON 中为 "<TEST_ROOT>\a\same-name"
    "isSeeded": false,
    "agentPreset": "standard"
  },
  "cursor": 4,
  "records": [ /* 5 条，见下表，seq 0..4 严格递增 */ ],
  "hasMore": false,
  "projections": { "asOfSeq": 4, "values": { "title": "P0-05 Mock 流" } },
  "assistantStream": { "revision": 0 }            // 总是包含（即使请求没带 assistantStream:true）
}
```

**`records[0..4]`（`{type:'event', event:{type,seq,time,data,...}}`，全部能被原生 `history.ts` 严格解析）：**

| seq | event.type | time | surfaceOp | data 摘要 |
|---|---|---|---|---|
| 0 | `permission/preset` | `1766000000000` | 无 | `{preset:'workspace-write'}` |
| 1 | `sandbox/mode` | `1766000001000` | 无 | `{mode:'workspace-write'}` |
| 2 | `approval/policy` | `1766000002000` | 无 | `{policy:'ask'}` |
| 3 | `user/message` | `1766000003000` | `'append'` | `{id:'mock-user-3', role:'user', content:[{type:'text',text:'P0-05 mock 快照问题'}], source:{kind:'user', rpcId:'mock-rpc-3', clientTimeZone:'Asia/Shanghai'}}` |
| 4 | `assistant/message` | `1766000004000` | `'append'` | `{turn:1, step:1, message:{id:'mock-assistant-4', role:'assistant', content:[{type:'text',text:'P0-05 mock 快照回答'}], source:{kind:'model', provider:'mock', model:'mock-model'}}, stream:[], usage:{inputTokens:0, outputTokens:0, totalTokens:0}}` |

- 原生 `parseSessionEventsPage(snapshot)` 通过（`cursor:4`、`records` 5 条升序）；`extractHistoryView` → 2 条可见：user `P0-05 mock 快照问题`、assistant `P0-05 mock 快照回答`；`hiddenEvents:3`（3 条 setup）。
- 所有事件都带 `type/seq/time/data`；`user/message`、`assistant/message` 带 `surfaceOp:'append'`（原生 reducer 只渲染 append-surface 的 message）；setup 事件不带 `surfaceOp`。`data` 形状对齐 `docs/native-contracts.md` §5.3 与 P0-02/P0-04 真实样本；没有未知可选字段。

### 3.3 `session/follow` 后续 `event`（每 1500 ms 一条，seq 5,6,7,…）

`item.value = {type:'event', event:{type, seq, time, data, surfaceOp:'append'}}`，`time = 1766000000000 + seq*1000`。奇数 seq 为 user，偶数 seq 为 assistant：

| seq | event.type | 文本 | 关键 data |
|---|---|---|---|
| 5 | `user/message` | `P0-05 mock 实时问题 1` | `id:'mock-user-5'`, `role:'user'`, `content:[{type:'text',text}]`, `source:{kind:'user',rpcId:'mock-rpc-5',clientTimeZone:'Asia/Shanghai'}`, `surfaceOp:'append'` |
| 6 | `assistant/message` | `P0-05 mock 实时回答 1` | `turn:2, step:1, message:{id:'mock-assistant-6', role:'assistant', content:[{type:'text',text}], source:{kind:'model',provider:'mock',model:'mock-model'}}, stream:[], usage:{...0}`；`surfaceOp:'append'` |
| 7 | `user/message` | `P0-05 mock 实时问题 2` | 同 seq5，id/rpcId 用 seq 7 |
| 8 | `assistant/message` | `P0-05 mock 实时回答 2` | `turn:3, step:1`，id 用 seq 8 |
| … | … | 问题号 `(seq-3)/2`；回答号 `(seq-4)/2` | assistant `turn = floor((seq-3)/2)+1`；`step:1` |

seq 严格 `cursor+1` 连续（5,6,7…），无重复、无跳号。`event` 的 `data` 与快照同构、可拼接进原生 `applyFollowValue` reducer（`app/entry/src/main/ets/core/protocol/stream.ts`），`duplicateEvents/gapEvents/malformedValues` 均为 0（自测已验证）。

### 3.4 `assistant-stream`（仅当 `request.assistantStream === true`）

对每个 **assistant 事件（seq 6, 8, 10…）**，在其持久 `event` 帧**之前**依序发送 4 个 `assistant-stream` `item`；`item.value = {type:'assistant-stream', frame:{...}}`，revision 全流严格 +1（从 1 开始）：

| 顺序 | frame.type | 字段 |
|---|---|---|
| 1 | `start` | `{type:'start', attemptId:'mock-stream:<turn>', revision:<r>, startedAfterSeq:<seq-1>, turn:<turn>, step:1}` |
| 2 | `chunk`（index 0） | `{type:'chunk', attemptId, revision:<r+1>, index:0, time:1766000000000+seq*1000+1, chunk:{type:'text-delta', index:0, text:'P0-05 mock 实时回答 <N-1 个字符>'}}`（即整句去掉最后一个字符） |
| 3 | `chunk`（index 1） | `{type:'chunk', attemptId, revision:<r+2>, index:1, time:…+2, chunk:{type:'text-delta', index:1, text:'<最后一个字符>'}}` |
| 4 | `end` | `{type:'end', attemptId, revision:<r+3>, index:2, outcome:{kind:'committed', eventType:'assistant/message', seq:<assistant seq>}}` |

- seq6（turn 2）→ revision 1,2,3,4；seq8（turn 3）→ revision 5,6,7,8；依此类推。两次 chunk 文本拼接 = 随后持久 `assistant/message` 的文本（`P0-05 mock 实时回答 1` 等）；`end.index` = chunk 数 = 2。
- 原生 `parseFollowValue`/`applyFollowValue` 自测：`assistantRevision` 严格 4（answer 1 结束）、`revisionGaps:0`、`assistantOutcome:'committed@6'`、`streamedText` 与持久文本一致。
- **只有请求里 `request.assistantStream === true` 才发这些帧**（与真实 Host 一致）；`request` 省略该字段时只发 snapshot+events。快照中的 `assistantStream:{revision:0}` 仍固定存在（按任务要求）。
- 不请求流式时，不会出现任何 `value.type:'assistant-stream'` 帧（自测 follow-2 已验证）。

### 3.5 `cancel` 与取消后迟到帧

收到 `{"type":"cancel","streamId":"<id>"}`：

1. `streams[id]`：`state:'cancelled'`, `cancelled:true`, `active:false`, `cancelledAt`；清掉该流所有定时器；从 `activeStreams` 移除；`clientFrames[]` 记一条 `type:'cancel'`。
2. **+200 ms**，若 socket 仍开，向同一个（客户端已取消的）streamId 发一条：
   ```jsonc
   {"type":"item","streamId":"<id>","value":{"type":"mock/late-after-cancel","streamId":"<id>","note":"client must ignore an item for a cancelled/unknown streamId","afterCancelMs":200}}
   ```
   证据：`streams[id].lateAfterCancel = {scheduled:true, sent:true, ts, bytes, delayMs:200, valueType:'mock/late-after-cancel'}`；`lateAfterCancel[]` 追加一条；`sent[]` 的该条带 `kind:'item:mock/late-after-cancel'`、`lateAfterCancel:true`。**客户端应忽略未知/已取消 streamId 的帧，不新增消息/计数**。
   - socket 在 200 ms 内关闭：不发送，记 `sent:false, reason:'connection-closed'`（`lateAfterCancel[]` 也有）。
   - `--no-late-after-cancel`：不排定时器，记 `stream.lateAfterCancel = {scheduled:false, sent:false, reason:'disabled-by-flag'}`。
   - 若 `mock/close` 的 100 ms 定时器还没触发就 `cancel`：取消会清掉它，**不会**再发 Close。
3. 迟到帧**只**针对该被取消的流；同 socket 的 `session/control` 继续按 2 s 出 `projection`，其它 follow 继续 1.5 s 出事件（自测已验证取消 `follow-1` 后，`control-1` 仍收到下一 projection，`follow-2` 正常拿到 snapshot+seq5）。
4. 对已终止流（ended/errored/cancelled/closed）再发 `cancel`：不报错，记 `cancelAfterTerminal:true`；未知 streamId 的 `cancel` 被忽略。已取消/结束流不会再发事件（除了上面那一条 200 ms 迟到 item）。

### 3.6 上行与协议错误（附加行为，对齐真实 Host 的主要语义）

- `item` / `end` 上行：只记录（`clientFrames[]`；`streams[id].uplinkItems/uplinkEnds`）；不报错、不结束流（真实 Host 对 `follow`/`control` 也不消费 uplink）。
- 非 JSON 文本 / 缺少 `type` / 未知 `type` / 缺少 `streamId` / open 缺 `endpoint`：整条 socket 收 **Close 1008 `invalid Remote stream request`**，`protocolErrors[]` 记录 detail；`closed.by:'server'`。
- 对**仍在活跃**的同一 `streamId` 重复 `open`：Close 1008（同真实 Host）。
- 客户端发二进制帧：记录 `clientBinaryFrames[]`，回 Close **1003 `text messages required`**（同真实 Host）。
- 客户端发未掩码帧：宽容接受（记录 `masked:false`）；分片文本/二进制消息可重组；Ping/Pong 与分片可交错。
- 单条客户端消息 > 16 MiB：Close 1009。

### 3.7 心跳 / Close

| 方向 | 行为 |
|---|---|
| 客户端 WS **Ping**（opcode 9） | 默认：回 **Pong**（opcode 10，payload 字节完全相同）；`pingsReceived++`、`pongsSent++`；`pings[]` 记录 `{payloadText, bytes, replied:true, replyBytes}`；`sent[]` 记 `type:'pong', kind:'pong', streamId:null`。`--no-pong`：**不回 Pong**，`pings[].replied:false, noPong:true`、`pongsSent` 不增、`sent[]` 无 pong；socket 保持打开（由客户端 `pongTimeout` 自行处理）。 |
| 客户端 WS **Pong**（opcode 10） | 记录 `pongs[]`、`pongsReceived++`（用于 `--ping-interval` 时客户端自动回 Pong 的证据）。 |
| 服务端 WS **Ping**（仅 `--ping-interval >0`） | 每连接每 N ms 发 `opcode 9`，payload `p05-mock-ping-<n>`；`serverPingsSent++`；`sent[]` 记 `type:'ping', kind:'ping'`。默认关闭（0）。 |
| 客户端 WS **Close**（opcode 8，如 code 1000） | 若服务端尚未发 Close：回 Close（同 code/reason），记 `closes[]` 与 `closed = {code, reason, by:'client', connectionId, ts, ...}`，然后 end TCP。自测看到 code 1000、`by:'client'`。若服务端已发 Close（mock/close）：客户端 Close 视为回执，记 `by:'client-echo', echo:true`，**不覆盖** `closed`。 |
| TCP 直接断开（无 Close 帧） | `closed = {code:null, reason:'', by:'transport'}`；该连接上活跃流标 `socket-closed`。 |
| 连接关闭 | 该连接所有活跃流：`state:'socket-closed'`, `active:false`, `closedAt`；清定时器；`activeStreams` 移除。`mock/close` 的流保持 `closed-by-server`。 |

> 真实 DSH 是服务端每 2 s Ping + 客户端自动 Pong；mock 默认**不主动 Ping**（`--ping-interval` 可选开启）。客户端库自带 `pingInterval` 会主动发 Ping，mock 默认回 Pong。要复现「客户端不自动回 Pong（或服务端不回 Pong）导致超时」用 `--no-pong`；要验证设备自动回 Pong 用 `--ping-interval 2000`（或沿用真实 DSH）。

---

## 4. `--no-pong` 用法（设备 `pongTimeout` 测试）

```powershell
node tools/native-p05/mock-mux-server.mjs --host 2.0.1.3 --port 3092 --state artifacts/native/P0-05/mock/nopong-state.json --no-pong
```

- 客户端（HarmonyOS `webSocket` 的 `pingInterval=5, pongTimeout=3` 之类）连上后会自动发 WS Ping；mock **只记录、不回 Pong**：
  - `state.pingsReceived` 递增（客户端 PID 心跳到达）；
  - `pings[].replied:false`, `pings[].noPong:true`；
  - `pongsSent === 0`，`sent[]` 没有 `type:'pong'`；
  - **socket 不会被 mock 主动断开**——是否超时/重连由客户端（lws/netstack）的 `pongTimeout` 决定；观察设备日志/UI 是否在 ~pongTimeout 后进入断开。
- 与正常模式对比：正常启动时 `pings[].replied:true`、`pongsSent` 与 `sent[] type:'pong'` 递增、客户端保持存活。
- 客户端正常 `close(1000)` 仍会回 Close 并记 `closed {code:1000, by:'client'}`。
- 自测已覆盖 `--no-pong`（独立的 ephemeral 端口 server）：2 次 Ping 均无 Pong、`pongsSent:0`、socket 未断、正常 Close 可完成。
- 反向：`--ping-interval 250` 的独立 server 自测中，`serverPingsSent≥2`、`pongsReceived≥2`、客户端自动回 Pong（`pongs[]` 回显 ping payload）。
- 不要在同一轮里把 `--no-pong` 与「期待 pong 到达」混用；二者是互斥预期。

---

## 5. 状态 JSON（`GET /__mock/state` 与 `--state` 文件）

顶层（★ = 任务要求的证据字段）：

```jsonc
{
  "mock":"p05-mock-mux", "version":1, "startedAt":..., "resetAt":null, "now":...,
  "server": { "host":"2.0.1.3", "port":3092, "requestedPort":3092, "stateFile":"...", "noPong":false,
              "lateAfterCancelMs":200, "pingIntervalMs":0, "pid":..., "node":"v24...", "resetCount":0 },
  "handshakes": [ /* 见 §2 */ ],                         // ★
  "clientFrames": [                                       // ★ 客户端文本 JSON 帧（不含 WS 控制帧）
    { "seq":1, "ts":..., "t":12, "connectionId":"conn-1", "type":"open", "streamId":"follow-1",
      "endpoint":"session/follow", "bytes":182, "frameBytes":188, "masked":true,
      "argsSummary": { "hasRequest":true, "sessionId":"mock-session", "addressKind":"session",
                       "activate":true, "assistantStream":true } }
  ],
  "sent": [                                               // ★ 服务端发出的每一帧（文本/二进制/控制）
    { "seq":9, "ts":..., "t":5857, "connectionId":"conn-1", "streamId":"follow-1",
      "type":"item", "kind":"item:assistant-stream", "bytes":279, "payloadBytes":273,
      "valueType":"assistant-stream", "assistantRevision":1, "assistantFrameType":"start", "attemptId":"mock-stream:2" }
  ],
  "streams": { "follow-1": { /* 每流状态，见下 */ } },     // ★
  "pingsReceived": 0, "pongsSent": 0,                     // ★ 数字
  "closed": null,                                          // ★ 最近一次「非回执」Close：{seq,ts,t,connectionId,code,reason,by,streamId,echo:false}
  // 辅助：
  "streamHistory": [], "connections": [], "activeStreams": [],
  "pings": [], "pongs": [], "closes": [], "lateAfterCancel": [],
  "clientBinaryFrames": [], "protocolErrors": [],
  "serverPingsSent": 0, "pongsReceived": 0,
  "counts": { "handshakes":1, "acceptedHandshakes":1, "connections":1, "activeConnections":0,
              "activeStreams":0, "clientFrames":2, "clientOpens":2, "clientCancels":1,
              "clientUplinkItems":0, "clientUplinkEnds":0, "sent":10, "itemsSent":8,
              "errorsSent":0, "endsSent":1, "binarySent":0, "closeFramesSent":1,
              "pingsSent":0, "pongsSent":0, "pingsReceived":0, "serverPingsSent":0,
              "pongsReceived":0, "lateAfterCancelSent":0, "protocolErrors":0, "closes":1 }
}
```

- **`sent[]`**：每帧一条。`type` = `item|error|end|binary|close|ping|pong`；`kind` 细分：`item:<value.type>`（如 `item:snapshot`、`item:event`、`item:assistant-stream`、`item:projection`、`item:baseline`、`item:mock/hello`、`item:mock/large`、`item:mock/late-after-cancel`）、`error:<code>`、`end`、`binary:json`、`close`、`ping`、`pong`。`bytes` = 完整 WS 帧字节（含帧头）；`payloadBytes` = WS payload 字节；`jsonBytes` = JSON 文本字节（文本帧）。`t` = 距该连接建立毫秒；`ts` = epoch ms。
- **`clientFrames[]`**：每个客户端文本 JSON 帧一条：`type`、`streamId`、`endpoint`（open 的 endpoint；其它帧为所属流的 endpoint）、`bytes`（WS payload = JSON 文本 UTF-8 字节）、`frameBytes`（含帧头/mask）、`masked`、`argsSummary`/`valueType`（可选）、`ts`、`t`。**绝不包含 Cookie**。客户端 Ping/Pong/Close 不进 `clientFrames`（分别进 `pings[]`/`pongs[]`/`closes[]`；二进制进 `clientBinaryFrames[]`）。
- **`streams[streamId]`** 关键字段：`streamId, endpoint, connectionId, openedAt, t, state, active, cancelled, cancelledAt, endedAt, erroredAt, closedAt, argsSummary, itemsSent, errorsSent, endsSent, sentBytes, snapshot:{cursor,records,recordSeqs,hasMore,headerVersion,title,assistantStream,bytes}, eventsSent, lastEventSeq, assistantStreamEnabled, assistantStreamFrames, assistantRevision, baselineSent, projectionsSent, lastProjectionSeq, largeSent:[{kb,textLength,payloadBytes,frameBytes,ts,jsonBytes}], binarySent, binaryBytes, binaryPayloadBytes, closeRequested:{code,reason,delayMs,requestedAt}, closeSent:{code,reason,ts,bytes,delayMs}, lateAfterCancel:{scheduled,sent,ts,bytes,delayMs,valueType}?, uplinkItems, uplinkEnds, error:{code,message,details}?, cancelAfterTerminal`。
  - `state` 取值：`active` | `cancelled` | `ended` | `errored` | `closed-by-server` | `socket-closed`。
- **`closed`** = 最近一次非回执的 Close（`by` 为 `'client'`（收到客户端 Close）、`'server'`（mock/close 或协议错误/1003）、`'transport'`（TCP 直接断））；**回执**（对服务端 Close 的客户端 echo）只进 `closes[]`（`by:'client-echo', echo:true`），不改 `closed`。`closes[]` 含全部记录（含 `client-echo`）。多个连接时 `closed` 是时间顺序最后一次，`closes[]` 保留完整历史。
- **`pings[]`**：`{seq, ts, t, connectionId, bytes, frameBytes, payloadText, replied, noPong, replyBytes}`；**`pongs[]`**：`{seq, ts, t, connectionId, bytes, payloadText}`（客户端回的 Pong）。`pingsReceived`/`pongsSent`/`serverPingsSent`/`pongsReceived` 为数字计数。
- **`lateAfterCancel[]`**：`{streamId, connectionId, sent, ts, bytes, delayMs:200, valueType:'mock/late-after-cancel'}`（socket 已关时 `sent:false, reason:'connection-closed'`）。
- **`clientBinaryFrames[]`**：`{seq, ts, t, connectionId, bytes, frameBytes, masked, payloadText}`。
- `reset` 后除 `server`（含 `resetCount` 递增）与 `startedAt/resetAt` 外全部归零/清空；`seq` 计数重新从 1 开始。

---

## 6. Node 自测

```powershell
node tools/native-p05/mock-selftest.mjs
```

- 只绑定 `127.0.0.1` + `--port 0`（OS 临时端口；自测断言 ≠ 3092）。启动 4 个临时 mock 进程：主 server、`--no-pong` server、`--ping-interval 250` server、边界（重复 open/close 1001）edge server；**不读取、不停、不占用 3092，也不访问 2.0.1.3**。
- 客户端用 `tools/native-probe/lib/ws.mjs` 的真实 `MuxConnection`/`connectMux`（Cookie/Origin/扩展可控）。
- 同时把捕获帧喂给当前仓库的原生 TS 解析器（Node 24 类型剥离直接 import）：`app/entry/src/main/ets/core/protocol/history.ts`（`parseSessionEventsPage`/`validateSessionEventRecord`/`extractHistoryView`）、`mux.ts`（`parseMuxServerFrame`/`isTerminalMuxFrame`）、`stream.ts`（`parseFollowValue`/`applyFollowValue`/`applyControlValue`），验证 mock 帧符合设备端严格合同。
- 覆盖并断言：
  1. 握手：带 `dsh-remote-*` Cookie + 同源 Origin → 101、accept 正确、响应头**只有** `connection/upgrade/sec-websocket-accept`（无 protocol/extensions）；记录 `hasCookie/cookiePrefixDshRemote/cookieName/origin/host/originAuthorityEqualsHost/originHasPort/hasUpgrade/hasConnection/hasSecKey/secVersion/hasSecWebSocketProtocol(false)/secWebSocketExtensions(null)/headerNames/accepted`；**Cookie 值/名称值不出现在 state/日志**。
  2. 无 Cookie/无 Origin 仍接受；其它 Cookie + 异源 Origin + `permessage-deflate` offer 仍接受、不协商扩展；`cookiePrefixDshRemote:false`、`cookieName:'other-*'`、`originAuthorityEqualsHost:false`、`originHasPort:true`、`secWebSocketExtensions` 记原文。
  3. control：baseline 立即到达（`{type:'baseline',value:{projections:{}}}`）；projection 1/2 分别 ~2 s、~4 s，`seq` 1→2，`title` 变化；原生 control reducer 全绿。
  4. follow：snapshot 全部字段 + 5 条 records 严格解析/渲染（`extractHistoryView`：user 1、assistant 1、hidden 3、unknown 0）；event seq 5（user）→6（assistant）交替且 ~1.5 s 间隔；assistant-stream 4 帧 `start/chunk/chunk/end`、revision 1..4、`end.outcome committed@6`、两 chunk 拼接=持久文本；原生 follow reducer 状态（cursor 6、records 7、assistantRevision 4、gaps 0、streamedText 一致）。
  5. `session/not-found`（`mock-missing`）、缺 request `gateway/arguments-invalid`、未知 endpoint `gateway/invocation-unavailable`；均无 snapshot/end 后续。
  6. `mock/end`（hello item 先于 end，end 后无帧）；`mock/error`（code/message/details 精确，无 end）。
  7. `mock/binary`：opcode 2 二进制 WS 帧、payload 是合法 JSON；之后同 socket 仍能开 `mock/end` 成功；`binarySent/binaryPayloadBytes`、`sent` 证据。
  8. `mock/large`：16/64/256/1024 KB 各一条，text 长度精确、payload 字节 > kb*1024；`kbs:[16,64]` 同流连续两条；`sent[]`/`largeSent` 的字节数记录。
  9. `cancel` follow-1：只收到 1 条迟到 item（200 ms 后，`mock/late-after-cancel`），取消后 0 条 event；control-1 继续 projection；同 socket 新开 follow-2 拿到 snapshot+seq5；`lateAfterCancel`/`closes`/`cancelled` 证据；未带 assistantStream 的 follow-2 无 assistant-stream 帧。
  10. `mock/close`（独立连接）：~100 ms 后收到 Close 1008 `mock policy`，客户端回执；`closed.by:'server'`、`closes[]` 同时有 `client-echo`；socket 关闭。
  11. 心跳：两次 Ping payload 原样 Pong；`pingsReceived/pongsSent` +2；`sent[]` pong 证据。客户端 Close(1000,'selftest done') → `closed {code:1000,by:'client'}`；control-1/follow-2 变 `socket-closed`、`activeConnections:0`。
  12. `--no-pong`：2 次 Ping 无 Pong、`pongsSent:0`、socket 未断、Close 1000 仍正常。
  13. `--ping-interval 250`：服务端至少 2 次 Ping，MuxConnection 自动回 Pong，`serverPingsSent/pongsReceived≥2`。
  14. state 镜像文件与 HTTP state 一致；`POST /__mock/reset` 清空全部并保留 server 配置；reset 后仍能连接并完成 `mock/end`；最终再次扫描 Cookie 合成值不存在于任何 state/日志。
  15. 设备页也会用到的边界：重复 `open` 活跃 streamId → 整条 WS Close 1008 `invalid Remote stream request`（`protocolErrors[].detail:'duplicate-open'`）；`mock/close {code:1001,reason:'mock peer left'}` → Close 1001 原文（独立 edge server 验证，不影响主 state）。
- 结果写 `artifacts/native/P0-05/mock/node-selftest.json`（`status`, `summary`, 每个 `checks[]`, `evidence`, `nativeParsers`, `safety`）；另存 reset 前/最终 state 全文与服务器日志（见顶部文件列表）。**最近一次结果：见 `node-selftest.json` 的 `status`/`summary`（27/27 checks passed；`status:"passed"`）。** 自测退出码 0=全过，1=有失败（控制台打印 FAIL 明细）。

> 自测不会启动真实 DSH，不配对，不使用任何真实 Cookie/token；所有 Cookie 为合成值（仅用于证明不落盘/不入日志）。自测不修改 app/docs。

---

## 7. 给 lead 的设备测试建议流程（3092）

1. 停掉 3092 的真实 DSH（由 lead 执行）；确认端口空闲。**不要**在 DSH 还占用 3092 时启动 mock（会报 EADDRINUSE 退出）。
2. 启动 mock（建议把 stdout 重定向留日志）：
   ```powershell
   node tools/native-p05/mock-mux-server.mjs --host 2.0.1.3 --port 3092 --state artifacts/native/P0-05/mock/mock-state.json *> artifacts/native/P0-05/mock/device-server.log
   ```
3. 用 `POST http://2.0.1.3:3092/__mock/reset` 清空（或每次场景前 reset；reset 会断开旧 WS + 清定时器）。
4. 启动/操作设备端 P0-05 功能，连接 `http://2.0.1.3:3092/api/remote.mux`：
   - mock 接受任意 Cookie（含伪造 `dsh-remote-*`）与无 Cookie、任意 Origin。设备端要发什么由客户端决定，`handshakes[]` 会如实记录（`hasCookie`、`cookiePrefixDshRemote`、`origin`、`originAuthorityEqualsHost`、`originHasPort`、`extensions` 等）。
   - 若设备端只有真实配对凭据才能进入 mux，请用 lead 的配对/测试入口；mock 不校验 cookie 真伪，任何非空值都可被接受。
5. 设备端执行场景（endpoint/args 见 §3）；每一步后读 `GET http://2.0.1.3:3092/__mock/state` 或 `--state` 文件，落盘到 `artifacts/native/P0-05/mock/`。
   - 若设备端有「原始 mux 诊断」入口：直接按 §3 的 open 帧发送即可，例如
     `{"type":"open","streamId":"follow-1","endpoint":"session/follow","payload":{"args":{"request":{"address":{"kind":"session","sessionId":"mock-session"},"activate":true,"assistantStream":true}}}}`。
   - 若设备端只按固定流程打开 `session/control` / `session/follow`：直接复用；`follow` 请求任意 sessionId（除 `mock-missing`）都会得到 mock 快照。要测错误分支，可让设备端请求 `mock-missing`（可能需要诊断入口）。
   - 大帧/二进制/close/cancel 迟到等通过诊断入口选择对应 `mock/*` endpoint 或向同 socket 发 `cancel` 触发。
6. 场景完成：读全量 state 留证（在 reset 前）；然后 `POST /__mock/reset` 或直接 `Ctrl-C` mock。
7. 恢复：停 mock（Ctrl-C），再启动真实 DSH 于 3092。**mock 与 DSH 不要同时占 3092。**

设备测试判读要点：
- `handshakes[0]`：若 `hasCookie:false` → 原生 WS 没带 Cookie（握手被接受但凭据没发出）；若 `hasCookie:true && cookiePrefixDshRemote:true` → 发出了 dsh-remote-*；`origin`/`originAuthorityEqualsHost`/`originHasPort` 判定 Origin 端口；`hasSecWebSocketProtocol:false`、`secWebSocketExtensions:null` 判定未发扩展；响应头无扩展/子协议由 `responseHeaders` 证明。
- `session/control`：`sent[] kind:'item:projection'` 与分析 `streams['<id>'].projectionsSent` 判定 2 s 心跳；取消 follow 后 projection 继续即证明流级取消隔离。
- `session/follow`：`streams[id].snapshot/eventsSent/lastEventSeq/assistantStreamFrames/assistantRevision`；设备端应显示快照 2 条消息 + 周期新增；取消后不再增事件（迟到 item 一项）。
- `mock/large`：`sent[]` 中 `kb/bytes/payloadBytes`；`1024` 一条 `payloadBytes > 1048576`，确认设备能收完整大帧；`mock/binary` 后设备应不计消息/不崩溃且 socket 仍可用。
- `mock/close`：`closed {code:1008,reason:'mock policy',by:'server'}`；`mock/error`：`streams[id].error.code:'mock/error'`；`mock/end`：`streams[id].state:'ended'`。
- 心跳：`pingsReceived/pongsSent` 增长 = 客户端 Ping + 服务端 Pong；`--no-pong` 时 `pingsReceived` 增、`pongsSent:0`，观察设备超时断连；`--ping-interval` 时 `pongsReceived` 增 = 客户端自动回 Pong。

### 7.1 与设备端 `StreamProbeView.ets` 的逐项对应（2026-12-17 工作树版本）

设备自检页 `app/entry/src/main/ets/views/StreamProbeView.ets` 的调用与 mock 行为已对齐：

| 设备 UI 动作 | 设备实际发送 | mock 行为 / state 证据 |
|---|---|---|
| 连接 WS 并开启 control + follow | `open session/control {args:{}}`；`open session/follow {args:{request:{address:{kind:'session',sessionId:<选中会话>},activate:true,assistantStream:true}}}`（`streamId` 形如 `control-1-<ts36>` / `follow-2-<ts36>`） | control baseline + 2 s projection；follow snapshot（cursor 4 / 5 records）+ 1.5 s events + assistant-stream（revision 1..4…）。任意选中会话 ID（除 `mock-missing`）都返回 mock 快照。 |
| 取消 control / 取消 follow A / 取消 follow B | `{"type":"cancel","streamId":"<设备生成>"}` | 对应流 `state:'cancelled'`，清定时器；**+200 ms** 发 1 条 `mock/late-after-cancel` item → 设备 `lateCancelledFrames` +1（不增加事件）；其它流继续。 |
| 再开 follow B（并发） | 新 `streamId` 的 `session/follow` | 正常 snapshot + events；两 follow 独立 seq（都从 5 开始）；一份取消不影响另一份。 |
| `error：不存在会话` | `session/follow` → `sessionId:'mock-missing'` | `error {code:'session/not-found',message:'mock session not found',details:{sessionId:'mock-missing'}}`；无 snapshot/end；设备 `error：session/not-found`。 |
| `error：未知 endpoint` | `open mock/error {}` | `error {code:'mock/error',message:'mock error frame',details:{}}`；设备 extra 行显示 `error mock/error ✓`。 |
| `end：mock/end` | `open mock/end {}` | 先 `item {type:'mock/hello',...}`，再 `end {type:'end',streamId}`；设备 extra 行 `item×1` → `end 帧 ✓`。 |
| `binary：mock/binary` | `open mock/binary {}` | 1 个 opcode 2 二进制 WS 帧（合法 JSON 字节，`value.type:'mock/binary'`）；设备 `binaryFrames` +1、extra 行标记「收到二进制帧 N B」；**socket 保持**，设备统计 `文本帧` 不增。state：`sent[] type:'binary', kind:'binary:json'`、`streams[id].binarySent:true`。 |
| `大帧 64/256/1024 KB` | `open mock/large {kb:64|256|1024}` | 对应 1 条 `item {value:{type:'mock/large',kb,text:'x'×kb*1024}}`；设备 extra 行 `item×1 · 文本帧 N B`、`maxTextBytes` 更新。state：`streams[id].largeSent[0]` 的 `textLength/payloadBytes/frameBytes`；1024 的 `payloadBytes > 1048576`。 |
| `close 1008` | `open mock/close {code:1008,reason:'mock policy'}` | 100 ms 后 WS Close 1008 `mock policy`；设备 `onClosed(1008,'mock policy')`，整条 WS 关闭、所有流 socket-lost。state：`closes[]` + `closed {code:1008,by:'server'}`；流 `closed-by-server`。 |
| `close 1001` | `open mock/close {code:1001,reason:'mock peer left'}` | 100 ms 后 WS Close 1001 `mock peer left`（mock 允许 1001）。 |
| `重复 streamId（预期 1008）` | 再次 `open` 现有 control 流 id | mock 发 WS Close **1008 `invalid Remote stream request`** 并断整条 socket（同真实 Host）；`protocolErrors[]` 记 `detail:'duplicate-open'`；`closed {code:1008,by:'server'}`。 |
| `无 Cookie 连接（预期 401）` | 第二条 WS，不带 Cookie | **mock 按设计不鉴权 → 会 101**（设备页显示「竟然收到 101（不符合预期）」是预期现象，不是客户端 bug）；`handshakes[]` 中该连接 `hasCookie:false, accepted:true`；7 s 后设备 dispose → `closes[]` 多一条 `by:'client', code:1000`。**401 必须回真实 Host 测**。 |
| `Origin 无端口（预期 403）` | 第二条 WS，带 Cookie，`supportOriginPort=false`（Origin 无端口） | **mock 同样 101**（不鉴权）；`handshakes[]` 中该连接 `origin` 如 `http://2.0.1.3`、`originHasPort:false`、`originAuthorityEqualsHost:false`（Host 为 `2.0.1.3:3092`）；7 s 后 dispose → `closes[]` 多一条 `by:'client', code:1000`。**403 必须回真实 Host 测**。 |

- 设备 `NativeMuxClient` 当前 `MUX_PING_INTERVAL_SEC=5`、`MUX_PONG_TIMEOUT_SEC=3`，连接时 `pingInterval:5, pongTimeout:3`：默认 mock 正常回 Pong（`pongsSent` 增长、连接存活）。用 `--no-pong` 启动 mock：约 5–8 s 后客户端应因 pong 超时触发断开（同时 `pingsReceived≥1`、`pongsSent:0`、`pings[].replied:false`）；mock 自己不主动断。
- 设备页的「鉴权边界」两条（无 Cookie / Origin 无端口）是给**真实 Host** 的负向检查；在 mock 上它们必然 101，并额外占用一条 WS（7 s）。看 `handshakes[].connectionId` 与 `streams[...].connectionId` 区分主连接和 fault 连接；`closed` 是最近一条 Close，完整历史看 `closes[]`。测试主流程时若不点这两个按钮，`handshakes[]` 只有 1 条主连接。
- 设备页点击 `close 1008` / `close 1001` / `重复 streamId` 都会关掉整条主 WS（真实 Host 同样会关）；之后要重新点「连接 WS」。
- mock 的每次 `open` 均按设备生成的原始 `streamId` 回帧（不重命名、不截断）；`state.streams` 的 key 即设备 `streamId`。

---

## 8. 已知边界 / 非目标

- mock 不是真实 DSH：不做 Cookie/Origin 鉴权（无 401/403），不实现 uplink 业务、分页 `hasMore`、真实会话存储、deflate 压缩、TLS、`$events`、`workspace/follow` 等；除 `control`/`follow` 外其它 endpoint 都是 unknown → `gateway/invocation-unavailable`。
- 快照 `header.id` 固定 `mock-stream`、`projections.sessionId` 固定 `mock-session`，不随请求里的 `sessionId` 变化（按任务要求）；`cwd` 固定 `<TEST_ROOT>\a\same-name`；时间戳为固定常量（见 §3.2）。
- 快照总是包含 `assistantStream:{revision:0}`；**assistant-stream 帧**只在 `request.assistantStream === true` 时发送（与真实 Host 行为一致）。
- mock 不主动发送 WS Ping（除非 `--ping-interval`）；真实 DSH 默认 2 s Ping。设备端「自动回 Pong / 存活」若依赖服务端 Ping，请加 `--ping-interval 2000` 或回到真实 DSH 验证。
- `--no-pong` 只影响对客户端 Ping 的答复，不主动断 socket；超时行为由客户端决定。
- `mock/large` kb 上限 16384（16 MiB 文本）以防误用；真实 WS 单消息 100 MiB 上限不在此 mock 模拟范围。
- 未实现 permessage-deflate 压缩协商；若设备端强制要求扩展并失败，记录 `handshakes[].secWebSocketExtensions` 即可判定（真实 Host 可协商，但原生本应不发扩展——mock 的 101 响应无扩展可验证客户端是否正确处理）。
- `payload.args` 是约定位置；仅 `mock/*` 额外容忍 args 直接平铺在 `payload`。`session/follow` 若客户端把 `request` 直接放在 `payload` 而没包 `args`，会得到 `gateway/arguments-invalid`（与真实 Host 的 `payload must contain exactly one plain-object args field` 同类；mock 统一按 arguments-invalid 报）。
- 没有记录任何真实凭据；不要将带真实 Cookie 的请求头写入任何日志或人工编辑进 state（mock 本身也不记录）。

---

## 9. 最近一次自测结果

见 [`artifacts/native/P0-05/mock/node-selftest.json`](../../artifacts/native/P0-05/mock/node-selftest.json)。摘要字段：`status`、`summary {total, passed, failed}`、`ports {main, noPong, pingInterval, edge, port3092Bound:false}`、`checks[]`（27 项逐条 detail/error）、`evidence.beforeReset`、`nativeParsers`、`safety`。
