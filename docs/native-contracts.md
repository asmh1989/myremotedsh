# DSH Remote 原生业务合同（P0-02）

> 目标安装包：**DeepSeek Harness 0.3.0-rc.3**（官方 Windows Desktop 安装；`<安装目录>\resources\app.asar` 内 `dsh/node_modules/@deepseek-ai/*`）。
> 静态证据来自该 app.asar 的 `@deepseek-ai` 包源码快照（只读，不改快照/安装目录）。行号是快照内 `src/` 文件行号；文中写 `<包>/src/<文件>:<行>`，等价于安装包内 `dsh/node_modules/@deepseek-ai/<包>/src/<文件>`。
> 动态证据来自 wire-prober 的两次实测（隔离 runtime；主实例 `http://2.0.1.3:3083`，请求 3082 被占回退；第二实例 3084；隔离 `DSH_HOME`；仅通过官方配对获得 owner 凭据；Cookie/token 仅内存、证据已脱敏）：**第一批** 2026-12-17 21:53:46–21:54:17（79 checks：72 pass / 6 info / 1 fail = 探针 deflate 解压失败）；**第二批（本文定稿依据）** 2026-12-17 21:56:29–21:57:07（**82 checks：76 pass / 6 info / 0 fail**；deflate 探针修复后通过）。证据在 `artifacts/native/P0-02/wire/`；**“已实测”仅指能指到该目录落盘文件/JSON path/`run-summary.json` `checks[id=…]` 的结论（§11.1）**；其余为「已核源码」或「未实测/未查/不支持/受限」。
> 生成/核对时间：2026-12-17（UTC+8）；对齐 wire 第二批（21:57:07）。

## 0. 证据状态约定与复核路径

| 标签 | 含义 | 复核方式 |
|---|---|---|
| **已核源码** | 在 rc3 快照 `src/`（或生成物 `lib/typert.remote-client.js` / `lib/typert.host.js`）中直接读到实现/类型，带 `包/src/文件:行` | 打开快照同路径同文件同上下文 |
| **已实测** | wire-prober 在隔离环境发出的真实请求/响应/WS 帧/状态码（脱敏，落盘于 `artifacts/native/P0-02/wire/`）；每条都能定位到文件 + JSON path，或 `run-summary.json` 的 `checks[id=…]` | 见 §11.1 对账表与 §11.3 样本索引 |
| **未实测** | 源码可推出行为，但本轮没有线上样本（可能是环境差异/配置差异） | 待 wire-prober 或 P0-03/04/05 补 |
| **未查** | 本轮未追（多为 P2+ 能力） | 不调用；需要时另立编号 |
| **不支持** | 源码明确拒绝或无此能力 | 不实现该功能 |
| **受限** | 能力存在但有配置/权限/平台前提 | 写清前提再使用 |

全文三条铁律：
1. **HTTP 业务失败 ≠ HTTP 非 2xx**。业务失败一律 HTTP 200 + `result.ok=false`；只有栅栏/认证/媒体类型/JSON 语法/路由层失败才是 4xx（§2.4）。
2. **`args` 的键名必须照抄生成 descriptor 的 wire 名**（`gateway/src/index.ts:1607-1633` 严格校验，extra 与 missing 都报 `gateway/arguments-invalid`）。`session/list` 的键是 **`_request`**，其余 session 方法多为 `request`，`session/control`、`workspace/follow` 没有参数。
3. **远程登录 = owner**。QR/配对/Token 换到的浏览器会话在 Host 侧创建 `principal:{kind:"owner"}` 的 Peer（`dsh-client-remote-connection/src/remote-sessions.ts:137`），owner 默认绕过 `remoteAccess` 全部检查。不要用“普通用户/受限角色”的心智模型写 P0。

### 0.1 证据文件（本任务落盘，位于 `artifacts/native/P0-02/static/`）

| 文件 | 内容 |
|---|---|
| `endpoints-summary.json` | 从 52 个包 `lib/typert.remote-client.js` 生成的 **328 个远程端点**紧凑清单（**149,541 B**）：`endpoint/pkg/service/mode/cancellation/priority/args[{wire,required,type,shape}]/result{type,brief,schemaError}/source`。P0=12、P1=70、other=246。**不含凭据、不含完整 schema**。 |
| `extract-endpoints.cjs` | 上述清单的生成脚本；`--full <path>` 可复现 1.6 MB 完整 JSON Schema（不入库）。默认快照目录 `%TEMP%\dsh-src-rc3`，可用 `DSH_SRC_SNAPSHOT` 覆盖。 |
| `error-codes-summary.json` | 129 个 `RemoteErrorDetailsMap` code 及其声明 `包/src/文件:行`（由 `extract-error-codes.cjs` 扫描生成；18,436 B）。 |
| `extract-error-codes.cjs` | 错误码扫描脚本。 |

**wire 证据**（`artifacts/native/P0-02/wire/`，wire-prober；第二批 2026-12-17 21:56:29–21:57:07 +08:00，82 checks / 76 pass / 6 info / 0 fail）：

| 文件 | 内容 |
|---|---|
| `run-summary.json` | 检查汇总：`meta`（rc.3、`mainPort:3083`、`secondPort:3084`、隔离 home 占位）、`checks[82]`（id/area/status/detail）、`counts`、`written`（各证据 sha256）。**每条 check id 可用于定位“已实测”**。 |
| `01-pairing.json` | 官方配对流程：`POST /pairing/request`、owner `remoteConnection/pairingRequests`/`decidePairing`、`POST /pairing/status`、`Set-Cookie dsh-remote-*` 形状（值省略）。 |
| `02-http-boundary.json` | 25 条 HTTP 边界交换（HEAD/GET/OPTIONS/POST、缺 Cookie/错 Origin/null Origin/cross-site/415/400/404/坏 envelope/参数错/stream 走 POST）。 |
| `03-session-http.json` | `session/create`→`list`→`events/page`→`state`→`prompt`→`events`→`wait`→`cancel` 的 14 条 HTTP 交换与解析结果（含 `user/message` 实例、`turn/end error`）。 |
| `04-mux.json` | WS mux：`handshake`、`transport`、`limits`、`main`（control baseline/14 projection/follow snapshot/两并发流/cancel 静默/心跳/close）、`protocol`（rejections、binary 1003、invalid 1008、duplicate open 1008、unknown endpoint、follow payload errors、nonstream/unary 载体错、uplink overflow、item-after-end、natural end、noPong、deflate）。 |
| `05-isolation.json` | 同主机不同端口隔离：Cookie 名（基于 authority）、同名跨端口 401、篡改 401、Host/Origin 失配 403/401。 |
| `frame-session-control-baseline.json`、`frame-session-control-projection.json`、`frame-session-control-baseline-deflate-negotiated.json` | 真实 control 帧（含 deflate 协商后的 baseline）。 |
| `frame-session-follow-snapshot.json`、`frame-session-follow-event.json`、`frame-session-follow-user-message.json`、`frame-session-follow-assistant-stream.json` | 真实 follow 帧（snapshot/event/user-message/assistant-stream start）。 |
| `frame-error-*.json`（6 个） | 真实 error 帧：unknown-endpoint、open-payload-empty、follow-missing-request、nonstream-via-mux、uplink-overflow、item-after-end。 |
| `frame-stream-end.json` | 自然 `end` 帧。 |

另有 **`README.md`**（文件索引、复跑命令、`checks ↔ 合同章节 ↔ 证据定位` 表、脱敏说明、未实测列表）、**`FINDINGS.md`**（S-01..S-14 / W-01..W-26 / I-01..I-10 结论、§6 静态差异、§7 未实测、§9 引用速查）和 `tools/native-probe/README.md`（探针用法/复跑）。

> 本文件不包含任何 Cookie/token/配对码；示例里的 `rpcId`/`requestId`/`sessionId` 均为占位符。

---

## 1. 信道与鉴权总览

```
原生客户端（ArkTS / Network Kit）
  │  1) 不加载 Web：直接走 HTTP/WS 业务 API（§7）
  ├─ POST http(s)://<origin>/api/<namespace>/<method>      ← 一元 RPC（§2）
  │     body: {type:"client-request", rpcId, method, payload:{args:{...}}}
  │     resp: {type:"server-response", rpcId, result:{ok:true,value}|{ok:false,error}}
  ├─ GET  ws(s)://<origin>/api/remote.mux                   ← 单条物理 WS，多路复用流（§3）
  │     C→H: open/item/end/cancel（文本 JSON 帧）
  │     H→C: item/error/end（文本 JSON 帧）
  └─ 连接前必须带 `Cookie: dsh-remote-<hash>=<opaque>`（由已批准的 Remote 登录签发，§2.8）
```

- **同源约束**：所有请求的 `Origin`（若有）必须与 `Host` 的 http(s) authority 完全相同；`Host` 必须是 loopback、监听 bind 地址或 `trustedHosts` 声明；`Sec-Fetch-Site: cross-site` 必拒。**原生客户端即使不发送 `Origin`，`Host` 栅栏仍生效**（`api-request-trust.ts:121-151`）。
- **路由端点**：HTTP RPC 前缀 `/api`（`auth: required`，`dsh-client-connection/src/index.ts:124-134`）；WS 路径 `/api/remote.mux`（`auth: required`，`dsh-api-gateway/src/index.ts:279-286`）；Web 页面 `/`、`/index.html` 也是 `required`，静态资源文件 `anonymous`（`dsh-host-frontend-static/src/index.ts:133-137`）。
- **无页面注入依赖**：原生 SDK 所需数据全部有非 DOM 的 HTTP/WS 路径（§7）。Web 的 `window.__DSH_BOOT__` / `window.__DSH_REMOTE_ACCESS__` 等 index 注入只是 Web 客户端插件图的启动数据，原生不读取。
- **默认无方法级最小权限**：默认 `PrincipalMap` 只有 `owner`（`dsh-typert-protocol/src/types.ts:455-462`）；`remoteAccess` 只约束非 owner（`dsh-api-gateway/src/index.ts:781-803`）。本机 rc3 中唯一注册的非 owner 策略是 `dsh-experimental-liveshare` 的 `share-viewer`（`dsh-experimental-liveshare/src/host/share-host.ts:344`），不属于 P0。
- **没有 CORS 响应头/预检**：`/api` 是 prefix handler route，无 OPTIONS 处理（非 POST → 404）。浏览器以外的原生栈不需要 CORS；**不要发 OPTIONS 预检**。

---

## 2. HTTP RPC 合同

### 2.1 请求行与头（已核源码）

| 项 | 要求 | 证据 |
|---|---|---|
| Method | **POST**；其他 method（GET/HEAD/OPTIONS/PUT…）到 `/api/<endpoint>` → **404** 纯文本 `not found` | `dsh-client-connection/src/rpc-host.ts:244-247` |
| Path | `/api/<namespace>/<method>`，恰好两段；段字符 `^[A-Za-z0-9_$.-]+$`，空段/`.`/`..`/非法字符 → 404 | `rpc-host.ts:294-303`；`client/rpc.ts:173-180` |
| Content-Type | 基础媒体类型（`;` 前、trim、小写）必须等于 `application/json`，否则 **415** `content type must be application/json` | `rpc-host.ts:249-252` |
| Body | 合法 JSON；语法错 → **400** `body is not JSON` | `rpc-host.ts:254-259` |
| Cookie | 必须通过认证（`/api` 路由 `auth: required`）。缺失/无效 → **401** `unauthorized` | `dsh-client-connection/src/index.ts:125-134`；`dsh-host-webserver/src/index.ts:635-641` |
| Host/Origin | 见 §2.8；失败 → **403** `forbidden` | `rpc-host.ts:87-95`；`api-request-trust.ts:121-151` |
| Body 上限 | 默认 `300 * 1024 * 1024` B（`DEFAULT_MAX_REQUEST_BODY_BYTES`）；超限 → **413**，`connection: close`，空 body | `http-bridge.ts:11-15,63-82`；`index.ts:98` |
| 其他头 | 不需要任何自定义头；不检查 `Referer`；不检查 `Content-Length` 与 body 是否一致（node 自带） | `rpc-host.ts:243-281` |

wire 实测（第二批）：`OPTIONS /api/session/list`（带 Cookie）→ **404** `not found`；`HEAD /` 带 Cookie → 200、无 Cookie → 401（`wire/02-http-boundary.json` → `exchanges[id=rpc-get-on-api-endpoint|rpc-options-on-api-endpoint|head-root-with-cookie|head-root-no-cookie]`；`run-summary.json` `http-rpc-get-404`、`http-rpc-options-404`、`http-head-root-with-cookie`、`http-head-root-no-cookie` pass）。

### 2.2 请求 envelope（已核源码）

`dsh-client-connection/src/rpc.ts:80-85`（类型）、`rpc-schema.ts:35-40`（Zod 校验）、`client/rpc.ts:34-54`（浏览器构造）、`rpc-host.ts:261-272`（Host 校验）：

```json
{
  "type": "client-request",
  "rpcId": "6f0c1a2e-8f3b-4e0a-9a51-7b4c2d9e1a10",
  "method": "session/list",
  "payload": { "args": { "_request": {} } }
}
```

- `type` 必须字面量 `"client-request"`；`rpcId` 任意字符串（浏览器用 `crypto.randomUUID()`）；`method` 必须等于 URL 的 `<namespace>/<method>`，否则 HTTP 200 + `gateway/bad-request`（`rpc-host.ts:266-272`）；`payload` 任意 JSON。
- **`payload` 必须恰好是 `{"args": <plain object>}`**（恰好一个键 `args`，且 `args` 是普通对象）：`dsh-api-gateway/src/index.ts:1238-1260`。否则 gateway 抛普通 Error → 被 `rpcFailure` 归为 **`gateway/internal`**（不是 `arguments-invalid`！）`index.ts:1493-1506`。
- `args` 的键与生成 descriptor 完全一致：**不允许多余键、不允许缺失必填键**（`acceptsUndefined===true` 的 16 个参数除外，P0 全部必填）。缺失/多余 → `gateway/arguments-invalid`，`details:{endpoint}`（`assertExactArguments`：`index.ts:1607-1633`；`TypertGatewayError` 构造：`index.ts:184-213`；`wire` 名来源：`dsh-typert-protocol/src/remote-info.ts:50`，`wire = parameter.wire ?? parameter.name`）。
- 参数值本身不合 schema → `gateway/input-invalid`，`details:{endpoint, field}`（`validateArguments`/`decode`：`index.ts:1642-1679`）。
- **所有 328 个生成 descriptor 的 `invocation.kind` 都是 `direct`**（`endpoints-summary.json` meta）；不存在 context/lookup 之类的参数源需要原生处理。P1 里少数参数 `source:"lookup"`（如 `agentId`），wire 仍是普通字符串。

### 2.3 响应 envelope（已核源码）

`dsh-client-connection/src/rpc.ts:87-92`、`rpc-schema.ts:42-47`、`rpc-host.ts:309-326`：

```json
{ "type": "server-response", "rpcId": "<回显请求的 rpcId>", "result": { "ok": true, "value": { "items": [] } } }
```

业务失败（HTTP 仍是 200，`content-type: application/json`）：

```json
{
  "type": "server-response",
  "rpcId": "<回显>",
  "result": {
    "ok": false,
    "error": {
      "code": "gateway/arguments-invalid",
      "message": "typert gateway: session/list: args fields do not match the descriptor: missing \"_request\"",
      "details": { "endpoint": "session/list" }
    }
  }
}
```

- `ok:true` 且业务返回 `undefined/void` 时，JSON 序列化会省略 `value`（`index.ts:760-763` + `Response.json`）；客户端按 `value === undefined` 处理。
- `ok:false.error` 恒定三字段 `code: string`、`message: string`、`details: object`（`rpc-schema.ts:10-14`）。
- 支持二进制附件（`attachments` + `multipart/form-data`，`rpc-host.ts:309-326`、`client/rpc.ts:80-...`）——只有带图片字节的少数结果会走；P0 文本合同用不到；若收到 `multipart/form-data` 响应需要 `parseBinaryResponse`（`client/rpc.ts:58-61`）。P0 不需要实现（仅在 `session/attachment` 等 P1 方法出现，**未实测**）。

### 2.4 HTTP 状态与 `ok=false` 错误码矩阵（已核源码）

判定顺序：路由匹配（pathname → 404）→ 栅栏+认证（403/401/503）→ 方法（非 POST → 404）→ Content-Type（415）→ JSON（400）→ envelope（200 ok=false）→ method 匹配（200 ok=false）→ gateway dispatch（200 ok=false）。**认证先于一切 `/api` 检查**。

| 触发 | HTTP | Body / envelope 错误码 | 源码 |
|---|---|---|---|
| Host 不匹配（非 loopback/非 bind/非 trusted）、Origin 异 authority、Origin `null`、`Sec-Fetch-Site: cross-site` | **403** | `forbidden`（text） | `api-request-trust.ts:121-151`；`webserver:637-640`；`rpc-host.ts:87-95` |
| 无 Cookie / Cookie 无效/过期/已注销 / 重复同名 Cookie | **401** | `unauthorized` | `authentication.ts:41-56`；`remote-auth.ts:256-294`；`webserver:637-640` |
| 认证 provider 抛错 → `failed=true` | **503** | `authentication unavailable` | `authentication.ts:43-55` |
| 没有 `webserver/authorize` 监听者或 required 但无 peer | **503** | `authentication unavailable` | `webserver:784-793` |
| 路径/方法不匹配（非 POST、未知段、`/api` 外） | **404** | `not found`（text） | `rpc-host.ts:244-247`；`webserver:614-617` |
| 端点存在但当前没有活跃 Service/Remote 导出（未 claimed） | **404** | `not found` | `rpc-host.ts:160-165`；`gateway/index.ts:357-364`（`claimsEndpoint` 只认已注册/曾见的 descriptor 与 SRC 声明） |
| Content-Type 非 `application/json` | **415** | `content type must be application/json` | `rpc-host.ts:249-252` |
| Body 非合法 JSON | **400** | `body is not JSON` | `rpc-host.ts:254-259` |
| Body 超 300 MiB | **413** | 空 body，`connection: close` | `http-bridge.ts:63-82` |
| envelope 不合法（缺 `type/rpcId/method/payload`、`type` 错等） | **200** | `gateway/bad-request`，message `invalid client-request message`，`details.issues`；`rpcId` 回显 body 里的字符串，否则 `"invalid-request"` | `rpc-host.ts:261-264,284-292`；`rpc-schema.ts:35-40` |
| `method` ≠ URL endpoint | **200** | `gateway/bad-request`，`details:{issues:[]}` | `rpc-host.ts:266-272` |
| `payload` 不是 `{args:{...}}` | **200** | `gateway/internal`，message `Remote payload must contain exactly one plain-object args field`，`details:{}` | `gateway/index.ts:1238-1260` → `1493-1506` |
| `args` 缺/多键 | **200** | `gateway/arguments-invalid`，`details:{endpoint}` | `gateway/index.ts:1607-1633` |
| `args` 某字段值不合 schema | **200** | `gateway/input-invalid`，`details:{endpoint, field}` | `gateway/index.ts:1642-1679` |
| 端点不存在但被 claimed？不会；claimed 但无实现 → | **200** | `gateway/invocation-unavailable` **或** 404（取决于 endpoint 是否在 claims 集合：`resolveSrcDescriptor` 的 `invocation-unavailable` 只在 `claimsEndpoint` 已认领时可达） | `gateway/index.ts:357-364,855-894` |
| 对 **stream** 方法走 HTTP（如 `POST /api/session/follow`） | **200** | `gateway/signature-invalid`，`stream Remote methods must be opened through the stream carrier` | `gateway/index.ts:405-412` |
| 对 **unary** 方法走 WS `open`（如 `session/list`） | WS error 帧 | `gateway/signature-invalid`，`unary Remote methods cannot be opened through the stream carrier` | `gateway/index.ts:438-447` |
| 业务校验失败（如 `gateway/bad-request`、`session/not-found`） | **200** | `result.ok=false` + 对应 code（§10） | 各业务 owner |
| 未捕获异常逃出 gateway（正常不会；gateway 全部 catch） | **500** | `handler failure: Error: ...`（text） | `rpc-host.ts:274-279` |
| 非 owner 访问 exact Fetch 路由（如某些上传路由） | **403** | `forbidden` | `rpc-host.ts:154-158` |
| 非 owner 被 `remoteAccess.decide` 拒绝 | **200** | `remote-access/denied`，`details:{action,reason}` | `gateway/index.ts:781-803` |

**已实测（第二批；证据 `wire/02-http-boundary.json` 25 exchanges + `run-summary.json` 对应 check id）**：
- `session/list` + `{"args":{"_request":{}}}` → 200 `ok:true, value:{items:[]}`（空 home；`exchanges[id=session-list-valid]`；check `session-list-valid-args`）。
- `session/list` + `{"args":{}}` → 200 `ok:false, gateway/arguments-invalid`，message 含 `missing "_request"`，`details:{endpoint:"session/list"}`（`session-list-missing-args`；check `session-list-missing-args-business-error`）。
- `session/list` + `{"args":{"request":{}}}` → 同 code，message 含 `missing "_request"; unexpected "request"`（`session-list-wrong-args-key`；check `session-list-wrong-args-key-business-error`）。
- 全部 HTTP 边界均有 pass：无 Cookie → 401（`rpc-no-cookie`）；异 authority Origin / `Origin: null` / `Sec-Fetch-Site: cross-site` → 403（`rpc-foreign-origin`、`rpc-origin-null`、`rpc-sec-fetch-site-cross-site`）；`text/plain` → 415（`rpc-text-plain`）；坏 JSON → 400（`rpc-bad-json`）；无 Cookie+`text/plain` → **401**（`rpc-no-cookie-text-plain`；认证先于 415）；`application/json; charset=utf-8` → 200（`rpc-json-charset-param`）；未知 endpoint / namespace → 404 `not found`（`rpc-unknown-endpoint`、`rpc-unknown-namespace`）；GET/OPTIONS `/api/...` → 404；method 不匹配 / 缺 type / 缺 rpcId → 200 `gateway/bad-request`（`rpc-envelope-method-mismatch`、`rpc-bad-envelope-missing-type`、`rpc-bad-envelope-no-rpcid`，后者 echo `rpcId:"invalid-request"`）；`payload` 无 `args` → 200 `gateway/internal`（`rpc-payload-missing-args`）；`session/events` 缺 `request` → 200 `gateway/input-invalid` `details:{endpoint:"session/events",field:"request"}`（`rpc-missing-required-field`）；`session/follow` 走 POST → 200 `gateway/signature-invalid`（`http-stream-method-via-post`）。`HEAD /` 带 Cookie 200、无 401、GET / 无 401（`head-root-*`、`get-root-no-cookie`）。

> 备注：`rpc-host.ts:245` 把「端点是否被 claimed」交给 `interceptor.matches(endpoint)`；`claimsEndpoint` 对已注册到 `typert.local` 的 descriptor 返回 true。**一个合法存在的端点如果所属插件未加载/已禁用 → 404 `not found`**（不是 200 错误码）。原生应按插件是否存在区分「404=路由/端点不存在」与「200 ok=false=业务拒绝」。

### 2.5 `rpcId` 语义：仅关联，无幂等（已核源码）

- 客户端每次调用新生成 UUID，放进 `client-request.rpcId`；Host 原样回显（`rpc-host.ts:309-316`，`fullResponse`）；客户端校验 `full.rpcId === rpcId`，不等则抛普通 Error（被 `carrierFailure` 折成 `gateway/internal`，`client/rpc.ts:63-65`、`gateway/client/index.ts:468-475,834-838`）。
- **服务端不记录、不查重、不缓存响应**；`rpcId` 不参与幂等、不参与重试去重、不用于会话日志。重发同一 `rpcId` 会再执行一次方法（如 `session/prompt` 的幂等靠 `requestId`，与 `rpcId` 无关，§4.8）。
- `rpcId` 可以任意字符串（schema 只 `z.string()`），可以是空串；建议 UUID 以兼容浏览器实现并避免日志关联歧义。
- **读方法天然幂等**；写方法幂等性见各方法小节。

### 2.6 超时与重定向（已核源码 + 未实测）

- **HTTP RPC 客户端无内建超时/重试**：`createWebConnectionRpc` 的 `send` 就是 `globalThis.fetch(input, {method:'POST', headers, body, signal})`，只挂调用方的 `AbortSignal`（`dsh-client-connection/src/client/rpc.ts:31-66`）。`session/prompt` 明确可能“停留”在 Host 接纳阶段（Web 侧注释 `session.ts:261-264`），不要给 prompt 设过短硬超时。
- **服务端一元调用无显式超时**（`gateway/index.ts:748-767` 无计时器）；`session/wait` 的 `timeoutMs` 是业务等待上限（默认 30 000 ms，§4.10）。
- 连接恢复参数（仅用于 `$events` 连接代次/重连节奏，不是 RPC 超时）：`backoffBaseMs=500`、`backoffFactor=2`、`backoffMaxMs=10000`、`generationReadyWarnMs=3000`、`generationReadyTimeoutMs=15000`（`dsh-client-connection/src/recovery-config.ts:10-36`）。
- **重定向**：服务端 `/api` 与 `/api/remote.mux` 代码里没有任何 3xx 重定向（已核源码；`dsh-client-connection/src/rpc-host.ts`、`dsh-api-gateway/src/index.ts`、`dsh-host-webserver/src/index.ts` 全文无 redirect）。浏览器 `fetch` 默认跟随重定向；原生 SDK 应按 P0-03 要求**禁止跟随跨源重定向/禁止把 Cookie 带到新 origin**：建议 `redirect: 'manual'`/`redirection: false`，把 3xx 当传输失败（**未实测**；调试代理时可能遇到）。
- WebSocket **无客户端心跳**：浏览器只被动回 Pong；服务端 Ping 间隔 2000 ms、连续 2 次无活动即 `terminate()`（§3.6）。不要自己发明应用层 ping。

### 2.7 请求/响应样本（⚠️ 未实测样例：由类型+源码构造，仅作字段形状参考）

```jsonc
// → POST /api/session/state  (Cookie, Origin 同源; content-type: application/json)
{"type":"client-request","rpcId":"<uuid>","method":"session/state","payload":{"args":{"request":{"sessionId":"<sessionId>"}}}}

// ← 200
{"type":"server-response","rpcId":"<uuid>","result":{"ok":true,"value":{
  "cursor":42,"active":true,"running":false,"queue":null,"pendingInput":[]
}}}

// → POST /api/session/list  (注意 _request)
{"type":"client-request","rpcId":"<uuid>","method":"session/list","payload":{"args":{"_request":{}}}}

// ← 200
{"type":"server-response","rpcId":"<uuid>","result":{"ok":true,"value":{"items":[
  {"sessionId":"<id>","updatedAt":1766000000000,"agentAvailable":false,"formatStatus":"current",
   "running":false,"blank":false,"cwd":"D:\\work\\proj",
   "projections":{"kind":"cached","asOfSeq":12,
     "values":{"title":"修复登录问题","sessionListMetadata":{"blank":false,"lastPromptAt":1766000000000}}}}
]}}}
```

以上为**按类型构造的字段形状示意（未实测）**；**真实脱敏样本已落盘**于 `artifacts/native/P0-02/wire/`（见 §11.3 样本索引与摘录；`list`/`events`/`state`/`prompt`/`wait`/`follow`/`control` 等真实样本均在其中）。

### 2.8 认证、Cookie 与 Host/Origin 栅栏（已核源码）

**Cookie**
- 名字：`dsh-remote-<base64url(sha256(authority))>`，其中 `authority = new URL(<scheme>//<Host>).origin`（`http:`/`https:` 由监听器决定）（`dsh-client-remote-connection/src/remote-auth.ts:146-158`；`base64.ts:8-10` 无填充 base64url）。例：`http://127.0.0.1:55064` 的 Cookie 名是 `dsh-remote-`+sha256("http://127.0.0.1:55064") 的 base64url。**端口不同 → 名字不同 → 不能复用**（同主机不同端口隔离）。
- 设置头（`remote-auth.ts:245-251`）：`<name>=<opaque>; Max-Age=<cookieMaxAgeDays*86400>; Path=/; Expires=<UTC>; HttpOnly; SameSite=Strict`，HTTPS 监听器再加 `; Secure`。值是不透明签名串，不要解析/拼接；只按原样从配对/登录结果或安全存储取出 `name=value`。
- 同一 Cookie 头里可出现多个 `dsh-remote-*`（不同端口）；按上面的名字精确取，**重复同名 → 认证返回 undefined（401）**（`remote-auth.ts:160-169`）。
- 认证提供者：`RemoteBrowserAuth.authenticate` 验证签名、authority、`issuedAt/expiresAt`（`remote-auth.ts:256-294`）；`remote-sessions.ts:152-183` 还查登录台账（注销/撤销即失效），并复用同一个 Peer；`remote-sessions.ts:137` 创建 **`principal:{kind:'owner'}`**。`remote-sessions.ts:184-196` 在 WS upgrade 时再次校验登录 fingerprint；登录被注销时已建立 WS 会被 `socket.destroy()`（`remote-sessions.ts:84-85,187-189`）。
- 认证失败一律 401（或无 Cookie）；吊销后旧 Cookie 立即不再通过（**已核源码**，冷启动/退出再进的具体行为归 P0-03 实测）。

**栅栏顺序与规则**（`isTrustedApiRequest`：`dsh-client-connection/src/api-request-trust.ts:121-151`；`HostConnectionService` 注册 `webserver/authorize`：`rpc-host.ts:87-95`；webserver 调用 `authorize`：`dsh-host-webserver/src/index.ts:784-793`）：
1. `Host` 必须存在且可解析；`hostname` 属于以下之一：loopback（`localhost`、`[::1]`、`127.0.0.0/8`，`loopback-hostname.ts:12-18`）、监听 bind IP 字面量（`api-request-trust.ts:105-111`，忽略端口）、或 `trustedHosts`（`host` 或 `host:port`；无端口项匹配任意端口，有端口项精确匹配，`api-request-trust.ts:77-85`）。默认 `trustedHosts=[]`（`index.ts:97`）。
2. `sec-fetch-site` 严格等于 `cross-site` → 拒（即使 Origin 同源）。
3. 若带 `Origin`：必须是 `http:`/`https:`，且 `origin.host === new URL(scheme+'//'+Host).host`；`Origin: null`/`file:`/其他 scheme → 拒。**没有 Origin 可以通过**（curl/原生）。
4. 以上任一不通过 → webserver 返回 `403 forbidden`（Cache-Control: no-store，`webserver:637-640`）。
5. 栅栏通过后才认证：`policy==='anonymous'` 直接放行；否则 `connection.authentication.authenticate` → 第一个可用 provider；无 → 401；provider 抛错 → 503。`Connection` 的 `webserver/authorize` 监听器在 `policy==='anonymous'` 时直接 allow、不做认证（`rpc-host.ts:87-95`）——所以静态资源匿名可读，`/` 与 `/api` 不可。
6. `webserver/authorize` 在 HTTP 与 WS upgrade 共用（`webserver:719-722, 784-793`）。

**HEAD `/`（登录探针）**：`/`、`/index.html` 的 fallback `auth` = `required`（其它静态文件 anonymous）；带有效 Cookie → 200（HEAD 无 body），无/坏 Cookie → 401 `unauthorized`，坏 Host/Origin → 403。已实测（wire-prober：带 Cookie 200、无 Cookie 401）。**注意**：`HEAD /` 只证明 Web 页面路由可访问与 Cookie 被接受，不证明 RPC/WS 业务成功（手册 §1）。

**非同源限制的补充**：
- 反向代理/非 loopback 部署要求 `trustedHosts` 声明对外 authority；`https` 监听时 Cookie 名 hash 用 `https://<host>`。原生侧只按配对结果给出的 origin 发请求，不做任何 host 猜测。
- 桌面壳的 `streamBaseUrl`（`__DSH_TRANSPORT__`）只影响 Web 端 URL 解析；原生不需要。

### 2.9 Gateway 内部转发事件端点（P1，非 P0；已核源码）

除了业务 namespace，Gateway 自己 intercept 了两个特殊端点（不属于任何 `typert.remote-client.js`）：

| 端点 | 用途 | 形状 |
|---|---|---|
| WS `open` `$events` | 打开“转发 Remote 事件”流（审批/提问 waterfall + 广播） | `open` payload 必须 `{"args":{}}`（`gateway/index.ts:529-541`）；首 item `{type:"ready",clientId,host:{home}}`（`stream-protocol.ts:35-40`）；随后 `{type:"emit",event,args}`、`{type:"waterfall",event,eventId,agentId,request}`、`{type:"cancel",eventId}`（`stream-protocol.ts:46-65`）。仅 owner 且 `peer.interactions==='answer'` 可开（`gateway/index.ts:1228-1226, 479-481` 等）。 |
| HTTP POST `/api/$events/result` | Client 回复一个 waterfall | `payload.args` 恰 `{clientId,eventId,outcome}`；`outcome` ∈ `{kind:"next"}` / `{kind:"result",value?}` / `{kind:"rejected",error:{name,message,code?,details?}}`（`stream-protocol.ts:88-139`；`gateway/index.ts:474-497`）；结果 `ok:true, value:undefined`。 |

- 该流每个 WS 连接代次分配新 `clientId`；`emit` 广播**不重放**，但未决的 `pendingRemoteEvents`（需要 owner 回答的 waterfall）会在新的 owner 代次重发（`gateway/index.ts:563-566`）——这是 P0 之后“审批/提问”要用的；P0 只读/最小会话不需要，若开了 `$events` 流则必须及时回 `$events/result`，否则审批会挂起。
- 这些端点不出现在 `endpoints-summary.json`（该清单只含 52 个包的生成 descriptor；`$events*` 是 gateway 手写 intercept）。

---

## 3. WebSocket `/api/remote.mux` 合同

实现：`dsh-api-gateway/src/stream-server.ts`（服务端，532 行）、`src/stream-protocol.ts`（帧类型与解析，380 行）、`src/client/stream-client.ts`（浏览器客户端，548 行）、`src/client/remote-stream.ts`/`snapshot-stream.ts`/`journal-stream.ts`（重连/快照/日志包装）。

### 3.1 握手（已核源码 + 部分已实测）

| 项 | 事实 | 证据 |
|---|---|---|
| 路径 | `GET /api/remote.mux`（HTTP/1.1 Upgrade；`ws` noServer） | `stream-protocol.ts:8`；`gateway/index.ts:279-286`；`stream-server.ts:81-86,98-118` |
| 认证/栅栏 | 与 HTTP 相同的 `webserver/authorize`（Host/Origin/Sec-Fetch-Site + Cookie），`auth:'required'`；失败在 101 之前返回**原始 HTTP 文本** | `gateway/index.ts:279-286`；`webserver:719-728` |
| 失败响应 | `HTTP/1.1 <401|403|503> <Reason>\r\nConnection: close\r\nCache-Control: no-store\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: N\r\n\r\n<小写 body>`（`unauthorized`/`forbidden`/`service unavailable`） | `webserver:724-728` |
| 未注册 upgrade 路径 | 直接 `socket.destroy()`（无 HTTP 响应） | `webserver:711-714` |
| 登录复核 | `webserver/upgrade` waterfall 里 Remote 登录再校验 fingerprint，失败 `socket.destroy()`；注销登录时已建 socket 也会被 destroy | `remote-sessions.ts:84-85,184-196` |
| 成功响应 | `101 Switching Protocols` + `Upgrade: websocket` + `Connection: Upgrade` + `Sec-WebSocket-Accept: base64(sha1(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"))`（`ws` 8.21.3 标准实现） | `ws` 库；wire 实测 101 + Accept 校验通过（`04-mux.json` → `handshake.response.acceptValid:true`；`run-summary.json` `ws-mux-101` pass） |
| 子协议 | **无**：客户端不传 `Sec-WebSocket-Protocol`，服务端 `WebSocketServer` 未设 `handleProtocols`，不回该头。原生**不要要求**子协议 | `stream-server.ts:81-86`；`client/stream-client.ts:108,540-548`（`new WebSocket(url)` 无 protocols） |
| 扩展/压缩 | 服务端 `perMessageDeflate` 默认开启（`websocketCompression:'deflate'`，zlib level 1）；**仅当客户端在握手请求 `permessage-deflate` 时 `ws` 才回 `Sec-WebSocket-Extensions`**；不回扩展也能正常收未压缩文本帧。**wire 实测（第二批）：不请求扩展 → 101 无该响应头（`04-mux.json` → `handshake.response.secWebSocketExtensions:null`、`transport.deflateNegotiated:false`），全程文本帧解析成功；请求 `permessage-deflate; client_max_window_bits` → 101 回 `permessage-deflate`、1 个 1662B RSV1 压缩帧（`deflate-control`）、解压后 `baselineDecoded:true`（`04-mux.json` → `protocol.deflateNegotiation`；`run-summary.json` `ws-deflate-negotiation` pass）。首轮 21:54 探针 inflate 报 Z_BUF_ERROR 失败；修复后 21:57 通过（历史见 §11） | `stream-server.ts:81-86`；`gateway/index.ts:148-150,227`；`04-mux.json`；`frame-session-control-baseline-deflate-negotiated.json` |
| 发送压缩阈值 | 服务端逐帧 `socket.send(text,{compress: compression && text.length >= 1024})`：**只有 JSON 文本长度 ≥1024 才压缩**（UTF-16 长度判断） | `stream-server.ts:380-382` |
| 浏览器实际请求头 | `Cookie`、`Origin`、`Host`、`Upgrade: websocket`、`Connection: Upgrade`、`Sec-WebSocket-Key`、`Sec-WebSocket-Version: 13`、`Sec-WebSocket-Extensions: permessage-deflate; client_max_window_bits`（Chromium/WebView 自动） | 浏览器行为 + `client/stream-client.ts:540-548`；**原生实际行为待 P0-05 实测** |
| 客户端默认 URL | 同源 `/api/remote.mux` 转 `ws:`/`wss:`（`new URL('api/remote.mux', document.baseURI)`） | `stream-client.ts:540-548` |
| 物理连接数 | 整个客户端 Runtime 一条（共享 mux），所有逻辑流复用 | `stream-client.ts:90-111` |

**原生握手建议**（P0-05 待实测）：只发标准 RFC6455 头；`Origin: <origin>`（同源）与 `Cookie: <name=value>` 显式带；**可不请求 `permessage-deflate`**（wire 实测：不请求扩展时服务端只发未压缩文本帧，全流程可解码）；若 HarmonyOS Network Kit 自动/手动协商压缩，注意服务端只对 ≥1024 字节帧压缩，客户端必须按协商结果解压（**wire 第二批已用带扩展握手 + inflate 验证该路径可通过**：`04-mux.json` → `protocol.deflateNegotiation`，`ws-deflate-negotiation` pass）。`Host` 必须为 authority（含端口）。**不要**发空 `Origin` 或 `null`。

### 3.2 帧类型（已核源码；仅文本帧）

物理层：**只有 WebSocket 文本帧**（UTF-8 JSON）。服务端 `message` 回调收到 `isBinary=true` → `socket.close(1003, 'text messages required')`（`stream-server.ts:200-205`）。二进制帧**不支持**。

C→H（`parseRemoteStreamClientMessage`：`stream-protocol.ts:236-245,265-287`；`exactKeys`：`339-342`；`validId`：`344-346`）：

| `type` | 允许键（恰好） | 约束 |
|---|---|---|
| `open` | `type, streamId, endpoint, payload` | `streamId` 非空字符串；`endpoint` 非空字符串（不要求两段，未知由 gateway 报错）；`payload` 任意值 → 进入 gateway 校验 `{args:{...}}` |
| `item` | `type, streamId` 或 `type, streamId, value` | `value` 可省（等同 `undefined`）；若存在必须 `isRemoteJsonValue`（无损 JSON）；上行只有 `control` 等声明 uplink 的流会读 |
| `end` | `type, streamId` | 上行半关闭；幂等；对一个流可多次发（ignore after end） |
| `cancel` | `type, streamId` | 立即停止该逻辑流（见 §3.4） |

H→C（`stream-protocol.ts:254-258,294-316`；`send`：`stream-server.ts:358-399`）：

| `type` | 键 | 说明 |
|---|---|---|
| `item` | `type, streamId, value?` | 正常数据；`value` 为该流业务帧（`session/follow` 的 snapshot/event/assistant-stream、`session/control` 的 baseline/projection 等） |
| `error` | `type, streamId, error:{code,message,details}` | **终止**该逻辑流（之后没有 `end`）；`details` 是对象 |
| `end` | `type, streamId` | 业务流正常结束（如 `session/control` 的 Generator 返回/取消、有限流结束） |

- **未知 `streamId` 的 `item/end/cancel` 被静默丢弃**（`stream-server.ts:222-247`；已结束流的迟到帧不报错）。
- **重复 `open` 同一个 `streamId`** → 抛错 → 关闭整个物理连接 `1008 'invalid Remote stream request'`（`stream-server.ts:255-258,206-210`）——这是唯一会因单流协议错误连坐整条 socket 的客户端错误。
- 任意不合法的 JSON/帧结构 → 关闭整个物理连接 `1008 'invalid Remote stream request'`（`stream-server.ts:206-210`）。
- 帧编码错误（`JSON.stringify` 抛）→ 该流 error `gateway/internal`；若 error 帧本身发不出去 → `socket.close(1011, 'Remote stream failure could not be delivered')`（`stream-server.ts:328-337`）。

### 3.3 `open` 的 `payload` 与参数校验（已核源码；与 HTTP 同规则）

`open.payload` **必须**是 `{"args":{...}}`（`gateway/index.ts:1238-1260`）：
- 缺 `args`/多键 → 该流收到 `error` 帧 `gateway/internal`（message `Remote payload must contain exactly one plain-object args field`）。**不是**关闭连接。
- `args` 缺/多键 → 该流 `error`：`gateway/arguments-invalid`（如 `session/follow` 的 `request`；`session/list` 走 WS 会先报 `gateway/signature-invalid`，因为它是 unary；见 §2.4）。
- `args` 值不合 schema → `gateway/input-invalid`，`details:{endpoint,field}`。
- 未知 endpoint（未被任何活跃 Remote 认领）→ 该流 `error`：`gateway/invocation-unavailable`（`resolveSrcDescriptor`，`gateway/index.ts:855-894`）。
- unary 方法走 `open` → `gateway/signature-invalid`；stream 方法走 HTTP → `gateway/signature-invalid`（§2.4）。
- `session/follow` 的 `payload` 形状：`{"args":{"request":{"address":{"kind":"session","sessionId":"..."}, "activate":true, "assistantStream":true}}}`。
- `session/control`、`workspace/follow`：`{"args":{}}`。

### 3.4 流生命周期、并发与取消（已核源码）

- **并发**：一条 WS 上任意数量逻辑流，`Map<streamId, ActiveStream>`，无每连接流数上限、无每流空闲超时（`stream-server.ts:170-277`）。每流独立 `AbortController`；`cancel` 一个流不影响同 socket 其它流（`stream-server.ts:259-276`）。两个同 endpoint 流也互不影响。
- **顺序**：一条逻辑流内严格保序（pump 顺序 `for await` → `send`）。跨流按“产生时刻”进入连接写队列，保持全局生产顺序；一条流的 `send` 不等待上一条流写完（`stream-server.ts:165-169,373-398`）。
- **正常结束**：Host generator 自然结束且未被取消 → 发送 `end` 帧（`stream-server.ts:321-325`）。对 `session/control`/`workspace/follow` 这类无限流，正常结束只在服务端 shutdown 等场景。
- **错误**：Host 抛错/被恢复为 `RemoteError` → `error` 帧，**不**再发 `end`（`stream-server.ts:317-320`）。
- **取消 `cancel`**：`active.stop(new Error('Remote stream cancelled'))` → `abort.abort(reason)`，`inbox.fail`；pump 的 abort reason 不是 `RemoteError` → **不发送 error，也不发送 end**（`stream-server.ts:243-246,308-315`；`remoteErrorOf` 判定）。客户端 `RemoteStreamMuxClient.open` 在消费端提前退出/abort 时 `finally` 发送 `cancel`（`client/stream-client.ts:189-198`）。
  - 结论：**原生取消一个流后，不要再等该 streamId 的 error/end 帧**；直接丢弃该流本地状态即可。
- **`session/follow` 的取消**：客户端 `cancel` 或断连 → AbortSignal → generator finally 清理 listener/observation；不触发 `session/cancel`（那是业务方法，需单独调用）。
- **`end` 之后再发 `item`** → inbox `gateway/protocol`（`stream-server.ts:432-438`）；该错误会通过 `control.abort(error)` 终止流并发送 `error` 帧（`stream-server.ts:262,308-315`）。
- **上行（uplink）**：只有带 `uplink` 的流（如 `session/control` 没有；P0 `session/follow` 不读 uplink，服务端在 `openStream` 里消费/释放？——`follow` 不声明 uplink，descriptor 无 uplink 字段，Gateway `GatewayInvocation` 的 source 仍能读但方法不读；`releaseUplink` 仅在 `$events`）。对 P0 的 `session/follow`/`session/control`/`workspace/follow`：**不要发送 `item`/`end`**；发了通常被忽略（inbox 未读、超限才会报错）。`session/control` 的注释提到“`control` fails the logical stream when an uplink item is rejected”（`gateway/index.ts:769`），原生不发上行即可。
- **客户端一侧**：`RemoteStreamMuxClient.open()` 生成随机 `streamId=randomUUID()`；一个逻辑流的 handle 只允许一个消费者（`ClientStreamHandle[Symbol.asyncIterator]` 第二次抛 `stream has one consumer`，`client/index.ts:599-601`）；`send()` 在流终止后抛错。这些是 Web 客户端约束，原生可简化实现，但语义建议一致。

### 3.5 缓冲上限与背压（已核源码）

| 限制 | 默认值 | 触发/语义 | 证据 |
|---|---|---|---|
| 上游 inbox（每逻辑流） | `streamInboxBytes=262144` B（256 KiB） | `item` 帧入队时累计**整帧文本 UTF-8 字节数**（`Buffer.byteLength(text)`，含 JSON 信封）；`bytes + frameBytes > 262144` → inbox 失败并 `abort(new RemoteError('gateway/uplink-overflow', ..., details:{endpoint}))` → 该流收到 **`error` 帧 `gateway/uplink-overflow`** | `gateway/index.ts:149`；`stream-server.ts:236,262,424-451,499-502` |
| `end` 后来的 `item` | — | `gateway/protocol` error 帧（同上路径） | `stream-server.ts:432-438` |
| 下游 outbox（每物理连接） | `streamOutboxBytes=1048576` B（1 MiB） | 已编码待写字节 `queuedBytes > 1 MiB` 时，该连接上所有流的 pump 在 `backlogDrained` 等待，**暂停读取源**；降回 ≤1 MiB 后恢复。**不报错、不丢帧**；取消的流不等待 backlog | `gateway/index.ts:150`；`stream-server.ts:343-352,365-398`；`stream-server.ts:165-169` |
| WS 单消息上限 | `ws` 库默认 `maxPayload = 100 * 1024 * 1024`（100 MiB）；gateway 未覆盖该选项 | 超限由 `ws` 库按默认策略关闭连接（库默认 1009，**未实测**） | `ws@8.21.3` `websocket-server.js:74`（安装包内）+ `gateway/index.ts:81-86`（未传 maxPayload） |
| 帧压缩阈值 | 1024 字符 | 见 §3.1 | `stream-server.ts:380-382` |
| 心跳 | 2000 ms（`websocketHeartbeatIntervalMs`，1..2147483647 可配） | 见 §3.6 | `gateway/index.ts:148,159-160,223-224` |
| 逻辑流数/空闲 | 无上限/无超时 | 源码无相应检查 | `stream-server.ts:170-277` |

> 注意：`streamInboxBytes` 只影响**客户端发来的 `item` 帧**（P0 基本不用）；`streamOutboxBytes` 是**服务端待写字节**，是背压不是客户端限制。普通 `session/follow` 的 `snapshot` 若很大（比如 500 条上下的历史），是**单个 `item` 帧**，上限只看 ws 的 100 MiB，不看 outbox（outbox 只是排队阈值）。真正下游内存由原生端自己控制。

### 3.6 心跳、活动判定与关闭码（已核源码）

- **服务端 Ping**：全局定时器每 `websocketHeartbeatIntervalMs`（默认 2000 ms）遍历所有 OPEN socket：若 `missed >= 2` → `setImmediate(terminate)`；否则 `missed++` 并 `socket.ping()`（`stream-server.ts:42,134-154`）。`missed` 初始 0，定时器是**全局**的（socket 接入相对 tick 有任意相位），因此完全无活动时在约 2–3 个 tick 后被 `terminate()`（TCP 直接断，**无 close 帧**）。**wire 实测**：正常自动 Pong 两次 ping 间隔 2012ms（`04-mux.json` → `main.heartbeat`：t=2014/4026）；不自动 Pong：两批分别 closedAfterMs `5819`（pings 1813/3813）与 `4271`（pings 265/2268），均 `serverCloseFrame:null`（`protocol.noPong`；`run-summary.json` `ws-no-pong-heartbeat-termination` pass）。原生不能依赖 close code 判断断开原因。
- **活动重置 `alive()`**：收到 `pong`；收到任何 `message`（不管内容）；一次 `send` 回调时 `socket.bufferedAmount > 0`（写出未立即完成，含 deflate 队列）也会调用（`stream-server.ts:195-211,388-395`）。也就是：**任何入站帧、Pong、或被阻塞的下行写出都算活着**。
- 客户端浏览器自动回 Pong，所以 Web 无需应用层心跳。
- **关闭码汇总**：

| 码 | 方向/触发 | 文本 | 证据 |
|---|---|---|---|
| 1000 | 客户端 `dispose()` 关闭 socket | `disposed` | `client/stream-client.ts:265-276` |
| 1001 | 服务端：Peer scope 被释放（登出/撤销/服务卸载） | `peer left` | `stream-server.ts:516-526` |
| 1003 | 服务端：收到二进制帧 | `text messages required` | `stream-server.ts:202-205` |
| 1008 | 服务端：非法 JSON/客户端帧结构/重复 `open` | `invalid Remote stream request` | `stream-server.ts:206-210` |
| 1011 | 服务端：error 帧无法送达 | `Remote stream failure could not be delivered` | `stream-server.ts:330-336` |
| 4000 | 客户端 `reconnect()` 主动重连关闭旧 socket | `reconnect requested` | `client/stream-client.ts:123-139` |
| 4002 | 客户端收到无法解析的 Host 帧后关闭 socket | `invalid Remote stream frame` | `client/stream-client.ts:369-379` |
| （ws 1009） | 单消息 >100 MiB 时 `ws` 默认处理 | — | 库默认，**未实测** |

> 原生实现不必发送 4000/4002（那是 Web 客户端内部策略）；服务端不检查客户端的关闭码。服务端 `terminate()` 不发 close 帧——原生必须把“socket 突然断开”当正常断开事件并走重连+重开流。

### 3.7 重连、无重放与快照流（已核源码）

- **服务端不保存任何逻辑流状态用于续传**：流表是连接内内存；socket 关闭即 `stream.stop('Remote stream socket closed')` 清理全部（`stream-server.ts:213-219`）。**没有 `resume`/`cursor`/`lastEventId` 参数**；重连后必须重新 `open`。
- **Web 的自动重连**（供参考，不是协议要求）：
  - `RemoteStreamMuxClient` 单 socket 断连 → 所有逻辑流收到 carrier failure（`gateway/carrier-lost`）；`RemoteStream` 在 `ConnectionController` 的重连代次上重开同一 `open`（`remote-stream.ts:46-...`）。
  - `RemoteSnapshotStream` 要求每个生成代次**恰好一个**开头快照，然后才允许增量；新代次快照到达并成功应用后才替换旧快照（`snapshot-stream.ts:67-93`）。`session/control`、`workspace/follow` 用它。
  - `RemoteJournalStream`（`journal-stream.ts`）用于 `session/follow`：每个代次首个 `snapshot` 即 `opened`（含 `cursor/records/hasMore/projections/assistantStream`），后续 `event` 按 seq 去重/补齐、`assistant-stream` 按 revision 连续性检查（`transport.ts:213-245`）。**重连后快照重叠的历史由 seq 去重，不会重复显示**。
  - 原生 P0 SDK 建议：一次性的“重连=重新 open + 用 snapshot 全量替换视图 + 从 snapshot.cursor 之后续接 event”；不要依赖本地旧事件流。
- **无重放**的精确范围：会话历史事件流（`session/follow`）、`observeEvent`、`session/control`、`workspace/follow` 都不重放错过的帧（快照给出当时状态）。**例外**：`$events` 在新 owner 代次会把“未决的 waterfall 请求”重发（§2.9），广播 `emit` 不重放。
- Web 端还有“缓冲期间补页”的 `tailPageStart`/`buffered-pages` 逻辑（`transport.ts:250-288`），那是客户端优化，不是协议；原生可先简化。

### 3.8 WS 样本（⚠️ 未实测样例，按类型构造；wire-prober 已实测部分见 §11）

```jsonc
// C→H open session/control
{"type":"open","streamId":"control-1","endpoint":"session/control","payload":{"args":{}}}
// H→C（wire-prober 已实测首帧）
{"type":"item","streamId":"control-1","value":{"type":"baseline","value":{"projections":{}}}}

// C→H open session/follow
{"type":"open","streamId":"follow-1","endpoint":"session/follow","payload":{"args":{"request":{
  "address":{"kind":"session","sessionId":"<sessionId>"},"activate":true,"assistantStream":true}}}}
// H→C 首帧（形状来自 types.ts:489-500；未实测样例）
{"type":"item","streamId":"follow-1","value":{"type":"snapshot",
  "header":{"version":3,"id":"<sessionId>","createdAt":1766000000000,"cwd":"D:\\work\\proj","isSeeded":false,"agentPreset":"standard"},
  "cursor":12,"records":[{"type":"event","event":{"type":"user/message","seq":0,"time":1766000000000,"data":{...},"surfaceOp":"append"}}],
  "hasMore":false,"projections":{"asOfSeq":12,"values":{"title":"测试会话"}},
  "assistantStream":{"revision":0}}}
// 后续
{"type":"item","streamId":"follow-1","value":{"type":"event","event":{"type":"assistant/message","seq":13,...}}}
{"type":"item","streamId":"follow-1","value":{"type":"assistant-stream","frame":{"type":"chunk","attemptId":"...","revision":2,"index":0,"time":1766000001000,"chunk":{"type":"text-delta","index":0,"text":"你"}}}}
```

> `header.version` 的当前值未在源码中硬编码（`SessionWireHeader.version: number`，由 Session 构造决定）；**实测（rc.3）= 4**（`wire/frame-session-follow-snapshot.json:7`；`wire/04-mux.json` → `main.follow.headerKeys` 含 `version`）。原生原样保存，不要硬编码。

---

## 4. Session 业务合同（P0 核心）

Host 实现：`dsh-api-session-controller/src/index.ts`（Remote 导出，465 行）+ `commands.ts`（写命令）、`history/controller.ts` / `history.ts` / `web/controller.ts`（读/流）、`state/controller.ts`（状态/等待）、`control.ts`（控制流）、`list.ts`（列表）、`types.ts`（全部类型）。Client 生成描述符：`dsh-api-session-controller/lib/typert.remote-client.js`；Web 调用封装：`src/client/transport.ts`、`src/client/sessions/manager.ts`、`src/client/sessions/session.ts`。

### 4.0 通用规则与准确 `args` 键名

- Session 地址 `SessionAddress`（`types.ts:336-344`）：
  - 普通会话（P0 唯一使用）：`{"kind":"session","sessionId":"<id>"}`
  - 直接子代理：`{"kind":"subagent","parentSessionId":"<id>","childSessionId":"<id>","mode":"unknown"|"one-shot"|"continuable"}` —— P0 不支持/不需要（`validateAddress` 会拒绝把 subagent 会话当普通会话：`history.ts:66-105`）。
- 所有读都要求会话“可见”：`header.cwd !== undefined`；缺失 cwd 的会话即使存在也按 `session/not-found` 处理（`history/controller.ts:205-208`、`state/controller.ts:138,151`）。列表里冷会话仅当 `header.cwd !== undefined` 才出现（`list.ts:122-124`）。
- **准确 `args` 键（务必逐字核对；已实测 `_request` 坑）**：

| 端点 | payload.args 的键（wire） | 必填 | 值形状（严格 codec） | 实现位置 |
|---|---|---|---|---|
| `session/list` | **`_request`** | 是 | `{cursor?: string}`（对象；`cursor` 可省） | `index.ts:213-217` |
| `session/create` | `request` | 是 | `{workspaceId?: string, cwd?: string, sessionId?: string, agentPreset?: string}` | `index.ts:238-241` |
| `session/events` | `request` | 是 | `{address: SessionAddress, throughSeq?: number, beforeSeq?: number, maxMessages?: number, turnWindow?: {minMessages:number, minTurns:number}}` | `index.ts:356-359` |
| `session/page` | `request` | 是 | 同 `session/events`（**同实现、deprecated 别名**） | `index.ts:345-348` |
| `session/follow` | `request` | 是 | `{address: SessionAddress, activate?: boolean, assistantStream?: true, maxMessages?: number, turnWindow?: {minMessages:number,minTurns:number}}` | `index.ts:423-426` |
| `session/state` | `request` | 是 | `{sessionId: string}` | `index.ts:389-392` |
| `session/observeState` | `request` | 是 | `{sessionId: string}` | `index.ts:400-403` |
| `session/control` | **无参数** | — | `args` 必须为 `{}` | `index.ts:444-462` |
| `session/prompt` | `request` | 是 | `{requestId: string, sessionId: string, mode: "queue"\|"steer", content: PromptContentPart[], clientTimeZone?: string}` | `index.ts:281-306` |
| `session/cancel` | `request` | 是 | `{sessionId: string}` | `index.ts:333-336` |
| `session/wait` | `request` | 是 | `{sessionId: string, timeoutMs?: number, afterSeq?: number, maxMessages?: number}` | `index.ts:411-414` |

> 说明：`endpoints-summary.json` 的 `args[].wire` 是机器可读的同一事实。**`session/list` 是唯一用 `_request` 的 session 端点**；其余 8 个带参的 P0 session 方法都是 `request`。`session/control`、`workspace/follow` 的 `args` 是空对象 `{}`（不是 `{request:{}}`，也不是省略 `args`）。
> 实测证据：`wire/02-http-boundary.json` → `exchanges[id=session-list-valid|session-list-missing-args|session-list-wrong-args-key]`；`wire/04-mux.json` → `protocol.followPayloadErrors`（`{"args":{}}` → `gateway/arguments-invalid missing "request"`；空 payload `{}` → `gateway/internal`）。
> 另实测：`session/follow` 用 `{"args":{"request":{"address":...,"activate":true,"assistantStream":true}}}` 成功（`wire/04-mux.json` → `main.follow.requestArgs`）；`session/control` 用 `{"args":{}}` 成功（`wire/04-mux.json` → `main.control.openFrame` / `firstFrame`）。

**方法分类**：unary（HTTP POST） vs stream（WS `open`）。`session/follow`、`session/control`、`session/observeState`（连同 P1 的 `observeEvent`/`observeProjections`）是 stream；其余是 unary。对 stream 方法发 HTTP、对 unary 方法开 WS 都会 `gateway/signature-invalid`（§2.4；实测：`wire/04-mux.json` → `protocol.streamMethodViaHttp`、`protocol.nonStreamViaMux`）。

**激活/副作用总则**：
- `session/list`、`session/events`、`session/page`、`session/state`、`session/observeState`、`session/control`、`session/wait`：**被动**读取，不 resume/不激活 Agent。
- `session/follow`：默认被动；`activate:true` 时对“prepared”来源的普通会话在快照前发起后台激活（`web/controller.ts:59-74`），不等待激活完成。
- `session/create`：创建/复用会话（可能创建 Agent）；`session/prompt`、`session/cancel`、`session/rename`、`session/selectModel`、`session/updateQueue`、`session/fork`：走 `resolveAgent` → 冷会话会被 resume/attach（`commands.ts:346-348` 等；`agent.ts:152-...`），可能产生会话日志事件。
- **实测提示**：`session/create` 后 `session/list` 立即出现该会话且 `agentAvailable:true`、`formatStatus:"current"`（`wire/03-session-http.json` → `listAfterCreate`）；`session/create` 传 `{"cwd":"<WORKSPACE>"}` 返回 `{"sessionId":"session-...44 chars...","agentPreset":"standard"}`（同文件 `create`）。

---

### 4.1 `session/list`

**调用**：HTTP `POST /api/session/list`，`payload = {"args":{"_request":{}}}`。

**语义（已核源码）**：
- 返回所有“可见”会话：**已附着的 live 会话** + **持久化且 `header.cwd !== undefined` 的冷会话**（`list.ts:110-143`）；每次实时扫描，无缓存保证。
- **没有分页**：`cursor` 字段虽在 schema 里，但 `SessionController.list(_request, signal)` 不读取它（`index.ts:213-217`）→ `listState.list(signal)` 返回全量（`list.ts:110-143`）。响应 `SessionListValue` **只有 `items`，没有 `nextCursor`/`hasMore`**（`types.ts:194-197`）。**终止条件：一次调用即全部**；客户端不要按 cursor 循环。**实测**：带 `cursor:"probe-cursor"` 与不带返回同一 item（`wire/03-session-http.json` → `cursorIgnored.sameItems=true`、`http/12` `session-list-cursor-after-create`）。
- **排序**：`items.sort((l,r) => r.updatedAt - l.updatedAt)`，即 **`updatedAt` 降序**（`list.ts:141`）；`updatedAt = Math.max(header.createdAt, metadata.lastPromptAt ?? 0)`（`list.ts:339-341`）——不是“最后事件时间”，是“创建时间与最近人类 prompt 时间的较大者”（`lastPromptAt` 来自 `sessionListMetadata` 投影；见下）。**实测**：创建后 `updatedAt=1797515797866`（=createdAt），prompt 后变 `1797515798384`，`updatedAtDescending:true`（`wire/03-session-http.json` → `listAfter.ordering`、`listAfterCreate`）。
- **可见性**：返回前按 `remoteAccess.allows({kind:'session', id})` 过滤（`index.ts:216`）；owner 全通过（`remote-access`：owner 直接 allow，见 §6.4）。
- **无副作用**：不激活不 resume。
- **错误**：`gateway/cancelled`（请求被取消）；底层存储错误 → 可能 `gateway/internal`（`list` 没有统一包错，异常会走 `rpcFailure` 折成 `gateway/internal`）。不存在的会话不会报错（只是不出现）。`_request` 键错 → `gateway/arguments-invalid`（已实测）。

**`SessionSummary` 字段**（Zod 生成于 `lib/typert.remote-client.js:881-...`；手写类型 `types.ts:99-112`；构造处 `list.ts:90-103,145-159`；**实测键集**：`wire/03-session-http.json` → `listAfter.ordering.itemKeys` = `agentAvailable,blank,cwd,formatStatus,projections,running,sessionId,updatedAt`）：

| 字段 | 类型 | 何时有/含义 | 证据 |
|---|---|---|---|
| `sessionId` | string | 会话 ID（稳定主键） | `types.ts:104` |
| `updatedAt` | number | epoch ms；`max(createdAt, lastPromptAt)`；排序键 | `list.ts:339-341,141` |
| `agentAvailable` | boolean | 当前是否已附着 live Agent（`agents.get(id)?.session === session`）；实测 live 会话=true | `list.ts:96` |
| `running` | boolean | Agent 是否 running（`agents.get(id)?.status === 'running'`）；冷会话恒 false | `list.ts:98,153` |
| `blank` | boolean | 是否还没有 Turn（元数据缺失时冷会话 `?? false`，“未知也可见”） | `list.ts:99,155` |
| `formatStatus` | `'current'\|'migration-required'`? | live 恒 `'current'`；冷会话来自存储状态（可缺）；实测 `"current"` | `list.ts:97,152` |
| `cwd` | string? | 会话记录的目录；冷会话必须有才列出；实测存在 | `list.ts:122-124,343-353` |
| `parentSessionId` | string? | 父会话（subagent/side 等）；实测的普通会话**不出现**此键 | `list.ts:343-353` |
| `origin` | `'subagent'\|'side'\|'rewind'`? | 来源分类；实测的普通会话**不出现** | `types.ts:109`；Zod union 同 |
| `projections` | `SessionProjectionHints`? | 摘要投影块（见下）；实测存在 | `list.ts:101,157`；`types.ts:35-52` |

**`projections`（`SessionProjectionHints`，`types.ts:35-52`；Zod 生成 `...:881+`；实测键 `kind,asOfSeq,values`）**：
```ts
{
  kind: 'cached' | 'sequenced',   // sequenced=live registry；cached=持久化缓存（asOfSeq 不可与 live 比较）
  asOfSeq: number,                 // 该块的水位
  values: Partial<SessionProjectionSummaryValues>  // 只见部分键；缺席=未知，不清空
}
```
**实测 `listAfterCreate` 的 `projections`**：`kind:"sequenced", asOfSeq:2, values:{userQuestions:{active:[],settled:[]}, sessionListMetadata:{blank:true,lastPromptAt:null}, tokenUsage:{uncachedInputTokens:0,outputTokens:0,cacheReadTokens:0,cacheWriteTokens:0}, title:null, agentPreset:"standard", goal:null, workingDirectory:"<WORKSPACE>", modelSelection:{lastUsed:null,next:null}, permissions:{currentValue:"workspace-write"}, agentPresetSelectable:true, inbox:{"next-turn":[],"next-step":[]}, subagentCatalog:[], subagentTiming:{settledMs:0}, subagent:null, agentTeam:{enabled:false,tasks:[]}, plan:{active:false,pending:false}, conversationContinuation:null}`（`wire/03-session-http.json` → `listAfterCreate.value.items[0].projections`；**注意 title 初始为 `null`，不是缺省**）。prompt 之后 `title` 有值（`listAfter.value.items[0]`）。
**P0-04 关键**：标题取 `projections.values.title`（`string|null|undefined`）；`blank` 与 `sessionListMetadata.blank` 双处出现；`projections.kind:'cached'` 时 `asOfSeq` 不可与 live 比较（`types.ts:41-45`）。`values` **可能只含部分键**（`Partial`）；读不到的键按未知处理，不要清空本地已知值。**实测**：创建后 `title:null`，prompt 后标题由 `session/title` 事件生成（`title` 投影为 `"DSH-NATIVE-PROBE-P0-02 fixed test messag"`，截断到 40 字符；`wire/04-mux.json` → `protocol.unknownEndpoint.validStreamAfterError.value.value.projections...title`）。**未实测**：冷会话 `kind:'cached'` 的具体行为。
> 完整 `values` 投影键空间（实测 follow snapshot）：`actionCards, agentPreset, agentPresetSelectable, agentTeam, contextBreakdown, contextPressure, conversationContinuation, goal, imageLimits, inbox, modelSelection, permissions, plan, sessionListMetadata, sessionStats, subagent, subagentCatalog, subagentTiming, title, todos, tokenUsage, turnOutline, userQuestions, workingDirectory, workingDirectoryHost`（`wire/04-mux.json` → `main.follow.projectionsValuesKeys`）。其中 `inbox` 的实测形状是 `{"next-turn":[...],"next-step":[...]}`（连字符 key，**不是** `nextTurn/nextStep`——Web 的类型名与 wire 不同，原生按 wire 原样）。**重要更正**：`SessionState.queue` 用 camelCase placement，但 **projection `inbox` 的 key 是 `next-turn`/`next-step`**（`wire/04-mux.json` → `controlProjections.frames[0].changes[0].val`）。

**实测（wire）**：
- 空 home：`{"args":{"_request":{}}}` → 200 ok=true `value:{"items":[]}`（`02-http-boundary.json` → `exchanges[id=session-list-valid]`）。
- `{"args":{}}` → 200 ok=false `gateway/arguments-invalid`，message `... missing "_request"`，`details:{endpoint:"session/list"}`（同文件 `session-list-missing-args`）。
- `{"args":{"request":{}}}` → 同码 + `unexpected "request"`（同文件 `session-list-wrong-args-key`）。
- 创建后：1 item，live 字段、标题 null、projections sequenced；prompt 后 updatedAt 变、title 出现；带 cursor 不改变结果（`03-session-http.json`）。
**未实测**：非空 items 的并列排序稳定性、冷会话条目、归档/置顶与 cwd 的对应（后者靠 workspace baseline，非 list）。

---

### 4.2 `session/create`

**调用**：`payload = {"args":{"request":{"workspaceId"?:..., "cwd"?:..., "sessionId"?:..., "agentPreset"?:...}}}`（`SessionCreateRequest`，`types.ts:210-220`）。

**语义（已核源码，`commands.ts:113-158`；`agent.ts:210-260`）**：
- `workspaceId` 与 `cwd` **互斥**：同时给 → `gateway/bad-request`（`commands.ts:119-122`）。
- 给定 `workspaceId`：`workspaceRegistry.get(id)` 不存在 → `workspace/not-found`，`details:{workspaceId}`（`127-130`）；存在则 `cwd = workspace.path`（`132`），创建成功后 `workspace.attachSession(sessionId)`；attach 失败 → `session/workspace-attach-failed`，`details:{sessionId,workspaceId}`（`146-155`）。
- 未给 `workspaceId`：`cwd = request.cwd ?? this.defaultCwd`（`132`）。`cwd` 是否必须存在/规范化的校验由 agent/session 持久化层负责（错误归 `gateway/internal` 或 `session/conflict`；**未逐条核**）。
- 不给 `sessionId`：新 mint 一个会话 ID；给 `sessionId`：若该 ID 是可复用的**空白**会话（未归档；若指定 workspace 还须是 workspace 成员），则**复用**它，否则新建并返回（可能不同于请求的 id——`SessionCreateValue.sessionId` 是权威结果）。显式 id 若已属于别的 cwd → `session/conflict`，`details:{sessionId, requestedCwd, existingCwd?}`（`commands.ts:584-590`）。
- 返回值：`{sessionId: string, agentPreset?: string}`（`types.ts:222-228`）。`agentPreset` 只在部署有 preset roster 时出现；**实测返回 `{"sessionId":"session-<uuid>","agentPreset":"standard"}`**（`wire/03-session-http.json` → `create.value`；**实测 `sessionId` 形如 `session-<uuid>`、总长 44 字符（带 `session-` 前缀，不是裸 UUID）**）。**实测请求** `{"request":{"cwd":"<WORKSPACE>"}}`（同文件 `create.requestArgs`）。
- **幂等**：仅“无 `sessionId` 时每次新建”；带 `sessionId` 时幂等复用空白会话（不保证返回同一 `agentPreset`，会按请求切 preset）。没有 `requestId`。原生 P0-06 建议：新建时**不带 `sessionId`**，用返回值；**P0 不得自动重试**（无幂等键，重试会新建第二个会话）；用户显式重试前先 `session/list` 识别是否已创建。
- **错误**：`gateway/bad-request`、`workspace/not-found`、`session/workspace-attach-failed`、`session/conflict`、`agent-preset/conflict`、`agent-preset/*`、`session/agent-busy`、`session/writer-held`、`gateway/internal`（`commands.ts:119-157,570-595`）。
- **未实测**：`workspaceId` 分支、`sessionId` 复用、冲突/attach 失败分支；`session/create` 掉线重试语义。

---

### 4.3 `session/events`（推荐）与 `session/page`（deprecated 别名）

**调用**：HTTP unary，`payload = {"args":{"request":{
  "address":{"kind":"session","sessionId":"<id>"},
  "throughSeq"?: number, "beforeSeq"?: number, "maxMessages"?: number,
  "turnWindow"?: {"minMessages": number, "minTurns": number}
}}}`（`SessionPageRequest`，`types.ts:402-419`）。

**推荐 `session/events`**：`session/page` 与它是同一实现（`index.ts:345-359` 都调 `historyController.events(request, signal)`）；`page` 的 JSDoc 标 `@deprecated Use events`。**新代码只用 `session/events`**。**实测**：`session/page` 与 `session/events` 在 prompt 前后返回逐字段相等（`wire/03-session-http.json` → `pageEqualsEvents`、`eventsAfter.pageEqualsEvents=true`、`pageAfter.sameAsEventsAfter=true`）。

**参数校验**（`resolveHistoryRequest`，`history/controller.ts:249-260`；`validateHistoryWindow`，`history.ts:33-48`）：
- `throughSeq`：整数 ≥ -1；`-1` 表示空历史切面；`> 当前日志末尾` → `gateway/bad-request`（`history/controller.ts:219-221`）；省略 = 观察时的日志末尾。
- `beforeSeq`：非负整数（独占上界）；省略 = 无上界。
- `maxMessages`：正安全整数；省略 = **`DEFAULT_MAX_MESSAGES = 50`**（`history.ts:26`）。
- `turnWindow.minMessages`：正安全整数且 ≤ `maxMessages`（默认 50）；`minTurns`：正安全整数；否则 `gateway/bad-request`。
- `address` 必须与观察到的会话匹配；普通地址遇到 subagent 会话 → `session/agent-busy`（`history.ts:72-78`）；普通地址会话不存在/缺 cwd → `session/not-found`。
- **实测缺参**：`session/events` 缺 `request` → 200 ok=false `gateway/input-invalid`，`details:{endpoint:"session/events",field:"request"}`（`wire/02-http-boundary.json` → `rpc-missing-required-field`）。

**返回**（`SessionEventsPage`，`types.ts:588-590`；`history()`，`history/controller.ts:216-231`）：
```ts
{ cursor: number, records: SessionEventEntry[], hasMore: boolean }
// SessionEventEntry = { type: 'event', event: SessionWireEvent }  (types.ts:358-361)
```
- `cursor` = 本次读取的**含端点**切面：给了 `throughSeq` 就是它；否则为观察到的日志末尾 seq。
- `records` 按 **seq 升序**（时间顺序）排列；每个 `event.seq` 连续递增（日志无空洞）。
- `hasMore` = `cut > 0`（`history.ts:166`）——**只说明“可能还有更早的”**，并不保证下一页非空。
- **实测**：空会话（刚创建）→ `{cursor:2, records:3, hasMore:false}`，records 是 `permission/preset(seq0), sandbox/mode(1), approval/policy(2)`（`wire/03-session-http.json` → `eventsBefore.value`；`wire/frame-session-follow-snapshot.json:100-135` 同）。prompt 后 → `{cursor:18, records:19, hasMore:false}`，`eventTypes` 见 §11.3；`user/message` 有 4 条（含注入），其中 1 条的 `source.kind:"user", rpcId=<prompt.requestId>, clientTimeZone:"Asia/Shanghai"`（`eventsAfter.userMessageRecord`）。**注意**：prompt 一轮就会产生 19 条事件（含 `permission/preset`、`sandbox/mode`、`approval/policy`、`agent/inbox/spliced`×2、`system/message`、多条 `user/message`、`request/header`、`request/context`、`session/title`、`session/title-llm-request`、`assistant/attempt`、`step/end`、`turn/end`）——**不要把“事件数”当“对话消息数”**；P0 渲染只认 `user/message`/`assistant/message`/`tool/*` 等。
- **实测** `turn/end`（无模型凭据的隔离 home）：`reason.kind:"error"`，`reason.error.message` 含 `llm-deepseek: no API key ...`（`wire/03-session-http.json` → `turnOutcome`；即 `error` 是 `{kind:'error', error:{message, code?, ...}}`）。**未实测** `completed` / `aborted` turn/end。

**分页算法（已核源码，`paginate`：`history.ts:132-167`）**——原生翻页应精确复刻：
1. `end = min(throughSeq + 1, beforeSeq ?? throughSeq + 1)`（`throughSeq` 含端）。
2. 从 `index = end - 1` 往前扫到 0：
   - 若 `turnWindow` 存在且 `event.type === 'turn/start'`：`turns++`；若此时 `count >= minMessages && turns >= minTurns` → `cut = index`，**break**（该 Turn 不进入本页）。
   - 只统计 **`user/message` 与 `assistant/message`** 且 `isAppendSurfaceEvent(event)`（即 `surfaceOp === 'append'`）的消息；`count++`；`groupStart = event.seq` 若 `event.sourceEventSeqs` 有更小值则取最小；当 `count >= maxMessages` → `cut = groupStart`，**break**。
   - 其它事件（turn/step/tool/approval/…）不计数但会随区间一起包含在页里。
3. 返回 `events.slice(cut, end)`；`hasMore = cut > 0`。

**翻页/终止条件（原生）**：
- 首屏：`session/events {address}`（不传 seq）→ 得到 `{cursor, records, hasMore}`。
- 加载更早：`session/events {address, throughSeq: cursor（固定不变）, beforeSeq: <当前最早已加载的 event.seq>, maxMessages, turnWindow}` → 新页 `records` 的 seq 全部 `< beforeSeq`；把新页前插。
- **终止**：`hasMore === false`；或 `records.length === 0`（仍 hasMore=true 时也要停，防止空页死循环：Web 有 no-progress guard，`session.ts:460,554`）；或新页第一条 `event.seq >= beforeSeq`（没有进展 → 停止/报错）；或已到 `seq === 0`。
- **`throughSeq` 固定**：翻页期间新事件可能追加，用首次得到的 `cursor` 固定同一时间切面，避免旧页与新页之间出现“移动窗口”。（Web 的 `loadOlder` 也是固定 `throughSeq`：`transport.ts:260-273` + `session.ts:444-455`。）
- **页大小选择（Web 实际）**：Web 打开 follow 用 `HISTORY_PAGE_OPTIONS = {maxMessages:500, turnWindow:{minMessages:50, minTurns:2}}`（`client/sessions/session.ts:55`）作为后续 `loadOlder` 参数；follow 的 opening 请求也带 `maxMessages/turnWindow`（`transport.ts:213-218` + `repairRequest`：`284-286`）。
- **未实测**：多页边界（`hasMore:true` 的真实翻页）；上文算法只有源码依据。P0-04 必须用真实多轮会话实测 `beforeSeq/throughSeq/turnWindow` 边界。

**错误**：`session/not-found`、`session/agent-busy`、`gateway/bad-request`、`gateway/cancelled`、`gateway/internal`、`session/projections-unavailable`（仅 projections 读取用；此处不走）。**未实测**：`session/not-found`、`throughSeq` 越界等错误分支。

---

### 4.4 `session/follow`（stream）

**调用**：WS `open`，`payload = {"args":{"request":{
  "address":{"kind":"session","sessionId":"<id>"},
  "activate"?: true, "assistantStream"?: true,
  "maxMessages"?: number, "turnWindow"?: {"minMessages":number,"minTurns":number}
}}}`（`SessionFollowRequest`，`types.ts:421-428`）。

**语义（已核源码，`web/controller.ts:26-77`；`history/listener.ts`；`history/assistant-stream.ts`）**：
- 打开时先建立事件监听（`EventListener`）与（可选）assistant 流监听；再观察会话（`usingObservation({projection:true})`）→ 组装 opening snapshot。**订阅先于快照**，保证快照 `cursor` 之后的事件不丢（缓冲在 `ListenerBuffer`，按 seq 续接：`listener.ts:64-79`）。
- `request.activate === true` 且会话不是 `subagent` 且 `observation.source === 'prepared'` 时：在 yield 快照**之前**发起后台激活 `promote(promotion)`（`web/controller.ts:59-74`）；快照不等激活完成。
- `request.assistantStream === true` 时：opening 额外带 `assistantStream: SessionAssistantStreamBaseline`（`web/controller.ts:38-40,54-58`）；Web 实际总是传 `activate:true, assistantStream:true`（`transport.ts:211-221`）。**如果不传 `assistantStream:true`，后续不会收到 `assistant-stream` 帧，opening 也没有该字段**——原生不用流式增量时可不传；要流式文本就传。**实测**：带 `assistantStream:true` 的 snapshot 含 `assistantStream:{revision:0}`（`wire/04-mux.json` → `main.follow.assistantStream`；`wire/frame-session-follow-snapshot.json:136-138`），后续收到 `assistant-stream` start 帧（`wire/frame-session-follow-assistant-stream.json`）。
- 快照之后，按到达顺序 yield：
  - `{type:'event', event: SessionWireEvent}`（`SessionEventEntry`；持久日志事件，seq 严格递增，`setCursor(cursor)` 后从 `cursor+1` 开始无重叠续接）
  - `{type:'assistant-stream', frame: SessionAssistantStreamFrame}`（仅在 `assistantStream:true` 且有 live Agent 时；**无 seq、不持久**，是进程内流式文本/推理/tool-call 的增量；revision 严格 +1）
- **首帧**（`SessionFollowFrame` 的 snapshot 分支，`types.ts:489-500`；构造 `web/controller.ts:47-58`）：
```ts
{
  type: 'snapshot',
  header: SessionWireHeader,      // types.ts:363-375: version,id,createdAt,cwd?,parentSession?,isSeeded,origin?,delegationDepth?,agentPreset?
  cursor: number,                  // 快照含端点
  records: SessionEventEntry[],    // 与 session/events 同一分页算法、同一排序（升序）
  hasMore: boolean,
  projections: SessionProjectionBaseline, // {asOfSeq:number, values: SessionProjectionValues}
  assistantStream?: SessionAssistantStreamBaseline // 仅 assistantStream:true
}
```
- **实测首帧键集合**（`wire/04-mux.json` → `main.follow.firstFrameKeys`）：`assistantStream, cursor, hasMore, header, projections, records, type`；`headerKeys`（实测）= `agentPreset, createdAt, cwd, id, isSeeded, version`（`version:4`，`id:"session-..."`，`createdAt:number`，`cwd:"<WORKSPACE>"`，`isSeeded:false`，`agentPreset:"standard"`；`wire/frame-session-follow-snapshot.json:6-13`）；`projections:{asOfSeq:2, values:{…}}`（完整值见上/样本文件）；`cursor:2, records:3（3 条初始 setup 事件）, hasMore:false`；`assistantStream:{revision:0}`。**optional 字段（`parentSession`, `origin`, `delegationDepth`）在此普通会话未出现，不代表不存在**。
- `assistantStream` baseline：`{revision: number, activeAttempt?: {attemptId, startedAfterSeq, turn, step, nextIndex, stream: AssistantStreamRecord[]}}`（`types.ts:430-447`）。
- 后续 `assistant-stream` frame（`types.ts:449-480`）：
  - `{type:'start', attemptId, revision, startedAfterSeq, turn, step}` —— **实测**：`{attemptId:"session-...:1", revision:1, turn:1, step:1, startedAfterSeq:13}`（`wire/frame-session-follow-assistant-stream.json:6-13`；attemptId 是 `<sessionId>:<turn>`）
  - `{type:'chunk', attemptId, revision, index, time, chunk: StreamChunk}`（`index` 从 0 连续；`chunk` 见 §5.2）
  - `{type:'end', attemptId, revision, index, outcome: {kind:'committed', eventType:'assistant/message'|'assistant/attempt', seq} | {kind:'abandoned'}}`
  - Web 会校验 `revision` 连续（`transport.ts:233-241`）；**跨重连新快照重置**。
- **历史补页**：follow 请求**没有** `beforeSeq`/`throughSeq`（descriptor 没有这些字段）；首屏总取日志尾部。更早历史必须另发 `session/events`，固定 `throughSeq = snapshot.cursor`、`beforeSeq = 已加载最小 seq`（§4.3）。
- **中途事件帧**：实测 16 条 event item（seq 3..18 等）与 3 条 assistant-stream 帧（`wire/04-mux.json` → `main.follow2AfterCancel`；`wire/frame-session-follow-event.json`、`frame-session-follow-user-message.json`）。无 `assistant/message`（模型因无 API key 失败）→ `assistant/attempt` + `turn/end error`。
- **取消/关闭**：客户端对 stream 发 `cancel` → Host AbortSignal → 清理监听/租约（不产生 error/end 帧；§3.4）；断开物理 WS 同理。不会取消 Agent。**实测**：`cancel follow-1` 后该流 0 帧、另一条 follow-2 继续收 16 条 event + 3 条 assistant-stream（`wire/04-mux.json` → `main.concurrentStreams`）。
- **错误**：`session/not-found`（缺 cwd 或不存在的普通会话；`web/controller.ts:41-46` 把观察 `session/not-found` 转 `rejectNotFound(address)`）、`subagent/*`（子代理地址）、`session/projections-unavailable`、`gateway/cancelled`、`gateway/internal`，以及 `gateway/arguments-invalid`/`gateway/input-invalid`。错误以 `error` 帧终止该流（先于 snapshot 的错则在首 item 前）。**实测**：`{"args":{}}` 或缺 request → `gateway/arguments-invalid`；`payload:{}` → `gateway/internal`（`wire/04-mux.json` → `protocol.followPayloadErrors`；`wire/frame-error-follow-missing-request.json`）。
- **未实测**：`activate:true` 对冷会话的激活效果、`session/not-found` 错误帧、然后 snapshot 的 assistant-stream baseline 含 activeAttempt 的情形。

---

### 4.5 `session/state`

**调用**：`{"args":{"request":{"sessionId":"<id>"}}}` → `SessionState`：
```ts
{ cursor: number, active: boolean, running: boolean,
  queue: null | {id: MessageId, placement:'queued'|'steering'|'context', rpcId?: string, content: JsonValue[]}[],
  pendingInput: ('approval'|'question'|'other')[] }
```
（`types.ts:532-559`；`state/controller.ts:134-162`；`state/controller.ts:210-220`）
- live agent：`cursor = agent.session.seq - 1`（空会话为 -1）、`active:true`、`running = agent.status==='running'`、`queue` 为 inbox 实际队列（`nextTurn`→`queued`；`nextStep` 中 user→`steering`，否则 `context`；`rpcId` 仅 user 来源且带 rpcId 时出现）、`pendingInput` 来自 Gateway 未决 Remote 事件（`approval/request`→`approval`；`user-questions/request`→`question`；其余→`other`，`state/controller.ts:164-171`）。
- 冷会话（无 live agent）：`cursor = observation.cursor`（日志末尾 seq；空为 -1）、`active:false`、`running:false`、`queue:null`、`pendingInput` 仍按 Gateway 未决事件采样。
- 缺 cwd/不存在 → `session/not-found`；不激活。
- `pendingInput` 只是**采样**：单靠变化不会推 `observeState`（JSDoc，`types.ts:550-553`）；`wait` 每 1 s 自刷新。
- **实测**：刚创建：`{"cursor":2,"active":true,"running":false,"queue":[],"pendingInput":[]}`（`wire/03-session-http.json` → `stateBefore.value`）；prompt 一轮失败后：`{"cursor":18,"active":true,"running":false,"queue":[],"pendingInput":[]}`（`stateAfter.value`）。**注意 live 空闲会话的 `queue` 是 `[]` 不是 `null`**；`null` 只在冷会话（源码）。`cursor` 与 events `cursor` 一致（18）。
- **未实测**：冷会话（`queue:null`）、running=true、pendingInput 非空、队列项含 `rpcId`。

---

### 4.6 `session/observeState`（stream）

**调用**：WS open `{"args":{"request":{"sessionId":"<id>"}}}`。Host `observeState`：每次 yield **完整** `SessionState`（不是 delta），**首帧就是当前状态**（立即 yield，`state/listener.ts:68-97`）。触发源：`session/event`、`session/created`、`session/disposed`、`agent/status`、`agent/created`、`agent/disposed`（按目标 id 过滤；`listener.ts:42-47`）；合并同一 revision 的多次失效（coalesce）。**没有周期刷新**（`observeState` 不传 refreshMs）；`pendingInput` 变化不触发（见上）。取消 = `cancel`/断连。错误：`session/not-found`、`gateway/cancelled`。无终态（除错误/断连）。
- **未实测**（wire 未单独覆盖 `observeState`；行为仅源码）。原生若用 `observeState`，需 P0-05 实测首帧/触发/取消。

---

### 4.7 `session/control`（stream）

**调用**：WS open，`args` 为 `{}`（`payload={"args":{}}`）。**Host 级全局控制流**（不属于某个会话）。

**帧**（`types.ts:502-530`；`control.ts`；`index.ts:444-462`）：
```ts
// 首帧（每个代次恰好一个；实测：空 home 为 {"type":"baseline","value":{"projections":{}}}）
{ type: 'baseline', value: { projections: Record<SessionId, {asOfSeq: number, values: SessionProjectionValues}> } }
// 后续：每次驱动的会话事件发布至少一个可见投影变化时一帧
{ type: 'projection', sessionId, seq, changes: [{key: string, val: JsonValue}] }
```
- **实测**：空 home 首帧 `{"type":"item","streamId":"control-1","value":{"type":"baseline","value":{"projections":{}}}}`（`wire/frame-session-control-baseline.json` 的早期空 home 版本见 `02-http-boundary.json` 旁证；**注意** `wire/frame-session-control-baseline.json` 落盘版本是创建会话后的非空 baseline——见下）。
- **实测（非空 baseline）**：`wire/frame-session-control-baseline.json` = `{type:"baseline", value:{projections:{"session-...":{asOfSeq:2, values:{sessionStats, turnOutline, userQuestions, sessionListMetadata:{blank:true,lastPromptAt:null}, tokenUsage, title:null, agentPreset:"standard", ...}}}}}`。**首帧 `asOfSeq:2` 与 `session/state.cursor`/events `cursor` 相等**。
- **实测增量**：`wire/frame-session-control-projection.json` = `{type:"projection", sessionId:"session-...", seq:3, changes:[{key:"inbox", val:{"next-turn":[{content:[{type:"text",text:"DSH-NATIVE-PROBE-P0-02 fixed test message (isolated runtime)"}], source:{kind:"user", rpcId:"<requestId>", clientTimeZone:"Asia/Shanghai"}, role:"user", id:"<msgId>"}], "next-step":[]}}]}`。实测一轮 prompt 共 14 个 projection 帧（`wire/04-mux.json` → `main.controlProjections.count=14`），`changes[].key` 实测出现过 `inbox, turnOutline, sessionListMetadata, agentPresetSelectable, subagentTiming, title, ...`；`val` 是**投影的完整新值**（不是 patch）。
- baseline 包含**所有 live（已附着）会话**的完整投影基线（`control.ts:55-77`）；冷会话不在 baseline（未附着→无 live 投影）。
- `projection` 的 `seq` 是该变化反映的最后一个事件 seq；`changes` 中未出现的 key 表示未变（不是缺失能力）；`val` 已由投影定义校验。**change 只针对当前 `key` 的新值，按注册顺序去重**（`types.ts:507-525`）。
- 授权过滤：baseline 只保留 `remoteAccess.allows` 的会话；`projection` 帧同样过滤（`index.ts:448-456`）→ owner 全量。
- 取消/重连：`cancel` 停止；新代次重新给 baseline（Web `RemoteSnapshotStream` 强制“先快照后增量”，`snapshot-stream.ts:67-93`）。无重放。
- 错误：`gateway/arguments-invalid`（args 非空）、`gateway/cancelled`。
- **上行**：`session/control` 不读 `invocation.uplink()`（`dsh-api-session-controller` 全文无 uplink 引用）；但 Carrier 仍为每条流建立 inbox：**实测向其发送 6 个 50,062 字节的 `item` 帧（共 300,372 字节 JSON 文本）→ 该流收到 `error:gateway/uplink-overflow`（`details.endpoint:"session/control"`），物理连接保持打开；对已 `end` 的流发 item → `error:gateway/protocol`**（`wire/04-mux.json` → `protocol.uplinkOverflow`、`protocol.itemAfterEnd`；`wire/frame-error-uplink-overflow.json`、`frame-error-item-after-end.json`）。**结论：P0 流一律不发送 `item`/`end` 上行帧**。
- **用途（原生）**：全局未读/运行状态、标题更新（`title` 投影）、列表行不需要每次全量 `session/list` 刷新时用。P0 可选：可只用 `session/list` + `session/follow` + `session/state`，不接 `session/control`；但 P0 清单里包含它，因为 Web 首屏与列表实时状态依赖它。

---

### 4.8 `session/prompt`

**调用**：`payload = {"args":{"request":{
  "requestId": "<client-minted id>",
  "sessionId": "<id>",
  "mode": "queue" | "steer",
  "content": PromptContentPart[],
  "clientTimeZone"?: "Asia/Shanghai" | "UTC" | ...
}}}`。

**`PromptContentPart`（HTTP 入参）**（`types.ts:66-79`；prompt 处的校验 `index.ts:282-306`；`hasPromptContent` 在 `commands.ts`）：
| `type` | 字段 | 说明 |
|---|---|---|
| `text` | `text: string` | 纯文本；`content` 非空时必须有非空白文本或附件 → 否则 `gateway/bad-request`（`index.ts:284-286`） |
| `image` | `mediaType:"image/png"\|"image/jpeg"\|"image/webp"\|"image/gif"`, `data: string`(base64), `name?: string` | 浏览器直接内联图片；Host 转成 durable image attachment（`types.ts:73-78`） |
| `file` | `receiptId: string` | 需先在前端完成上传、得到同 Session 的 receipt（`dsh-client-file-upload`，P1）；P0 不发 file 分片 |

**语义（已核源码，`commands.ts:339-445`；`index.ts:281-306`）**：
- **`requestId` 是真正的幂等键**：首次接纳时写入 `user/message.source.rpcId`（source.kind `'user'`；空 content 续跑时 `'retry'`）；`hasPromptRequest(session, requestId)` 在入队前/校验后/异常后再查，**同 requestId 再来直接 `{accepted:true}`，不重复入队**（`commands.ts:348,374,389,403`；`hasPromptRequest` 约 `417-440`，会查 `agent/inbox/spliced` 等持久 source）。→ **幂等只作安全网，P0 不得自动重发**：回执不确定（超时/断线）时先回读 `session/events` 找 `user/message.source.rpcId===requestId` / `session/state`；无法确认时显示“结果未知”；只有**用户显式再次提交**（或回读确认未接纳后经用户确认重试）才可用同一 `requestId` 重发——该重发已实测不重复入队（`session-prompt-duplicate-request-id-idempotent`，见下）。
- 幂等键作用域：**该 Session 的持久日志**（重启后仍能识别已接纳的 requestId）。不会跨会话去重；不同 requestId 必然各自入队。
- `requestId` 由客户端生成（Web 用 `randomUUID()`，`client/sessions/session.ts:244-257,285-291`）；**原生必须为每次用户提交生成并持久化一个 requestId**（用户显式重试时复用它，才不会重复入队）；**P0 不得自动重发**：回执丢失先回读 events/state，无法确认显示“结果未知”（手册 §4/§9）。
- `mode`：`queue` = 追加到当前 turn 之后（`agent.followup`）；`steer` = 打断/注入当前 turn（`agent.steer`）（`commands.ts:399-400`）。必填，无默认。
- `clientTimeZone`：可选；必须是 `UTC` 或合法 IANA `Area/Location`（`canonicalClientTimeZone`，`index.ts:287-296`），否则 `session/invalid-time-zone`，`details:{value}`。Web 自动传浏览器时区（`resolvedClientTimeZone`，`session.ts:284`）。
- `content: []`（空数组）：只允许“失败 idle 会话的续跑”（`kind:'retry'`，`commands.ts:349-365`）；不满足 -> `session/agent-busy` `{reason:'NO_CONTINUABLE_FAILURE_OR_PENDING_INPUT'}`。P0 不做空续跑。
- 回执：`{accepted: true}`（`SessionPromptValue`，`types.ts:279-282`）。**只表示“已进入 Agent inbox”**，不是模型回复完成；后续结果看 `session/follow` 事件/`assistant-stream` 或 `session/wait`。
- 副作用：`resolveAgent(sessionId)` → 冷会话会被 resume（可产生事件）；接受时用户消息事件随后进日志（异步）；`hasPromptRequest` 与 `agent.followup/steer` 在 `runMaintenance`/序列化下执行；`fileUploads.bindPrompt(agent, receiptIds, requestId)` 绑定文件收据。
- **错误**：`session/not-found`（不存在/缺 cwd/解析失败）、`session/agent-busy`（无法接纳/续跑不可用）、`session/invalid-time-zone`、`session/attachment-invalid`（图片、文件 receipt 等；`details.reason` 如 `MODEL_DOES_NOT_SUPPORT_IMAGES`）、`gateway/bad-request`（内容全空白）、`gateway/cancelled`、`gateway/internal`、子代理错误（`subagent/*` 仅 subagent 地址）。
- **取消**：`signal` 是请求/接纳阶段取消（`signal.throwIfAborted()`）；取消不撤销已接纳的消息（看是否已收到 accepted/事件）。
- **实测**：`{"request":{"requestId":"22db1a5a-...","sessionId":"session-...","mode":"queue","content":[{"type":"text","text":"DSH-NATIVE-PROBE-P0-02 fixed test message (isolated runtime)"}],"clientTimeZone":"Asia/Shanghai"}}` → 200 ok `{"accepted":true}`（`wire/03-session-http.json` → `prompt`；`wire/03-session-http.json.exchanges[id=session-prompt]`）；随后 events 出现 `user/message`（seq 8）带同 `rpcId` 和 `clientTimeZone`（`eventsAfter.userMessageRecord`）。**同 requestId 重发幂等已实测**：同 requestId、同文本、新 RPC rpcId 再 POST → `{"accepted":true}`；1.5s 后 events 仍 `cursor:18 / 19 records`、携带 prompt 文本的 user/message 仍 1 条（seq 8）、`turn/start` 仍 1 次、state cursor 仍 18（`wire/03-session-http.json` → `duplicateRequestId`；`run-summary.json` `session-prompt-duplicate-request-id-idempotent` pass）。**注意**：幂等实测不等于“自动重发许可”——P0 仍不得自动重发（回执丢失先回读，见上）。**`mode:'steer'`、`invalid-time-zone`、空 content 续跑未实测**。

**Web 调用点**：composer → `dsh-client-ui-conversation/src/client/service.ts:214-217`（`send(text)` → `session.prompt([{type:'text',text}],'queue')`）与 `sendSession`（`:239-320`，`beginSubmission` 分配 requestId 后 `Promise.race([session.prompt(content, mode, signal, submission.requestId), acceptance.promise])`）→ `dsh-api-session-controller/src/client/sessions/session.ts:271-313` → `this.remote.session.prompt({requestId, sessionId, mode, content, clientTimeZone}, signal)`。

---

### 4.9 `session/cancel`

**调用**：`{"args":{"request":{"sessionId":"<id>"}}}` → `{accepted:true}`（`SessionCancelValue`，`types.ts:310-318`）。

**语义**（`index.ts:328-336`；`commands.ts` 的 `cancel` 段，约 545-568；`agent.cancel`）：
- `resolveAgent(sessionId)`（冷会话会被 resume/attach；不存在→`session/not-found`）→ `cancel`：只对**已附着 live Agent** 生效；请求当前 active turn 取消，**不丢弃 pending inbox**（JSDoc：“Cancel one active Agent turn without dropping its pending inbox”）。实现读 `agent.session` 及状态，调用 `agent.cancel({kind:'user'}, {keepInbox:true})` 类语义；无 running turn 时**仍返回 `{accepted:true}`**（不保证“确实停掉了什么”）。**非严格幂等**：重复调用都 accepted；是否真的停由后续 `session/state`/`turn/end(aborted)` 事件验证。
- 若会话处于 subagent 归属 → `apiSessionSubagentOwnershipError`（`subagent/*`）；其它。
- **不取消** stream / 不删 queue / 不结束 turn 以外的东西。
- **错误**：`session/not-found`、`session/agent-busy`(resume 冲突)、`session/writer-held`、`subagent/*`、`gateway/internal`。
- **实测**：空闲（`running:false, active:true`）会话上 `session/cancel` → 200 ok `{"accepted":true}`，state 保持 `cursor:18, active:true, running:false, queue:[], pendingInput:[]`（`wire/03-session-http.json` → `idleCancel.value` / `idleCancel.record`；`run-summary.json` → `session-cancel-when-not-running`）。**running 会话上取消、是否产生 `turn/end(aborted)`、冷会话取消：未实测**。

---

### 4.10 `session/wait`

**调用**：`{"args":{"request":{"sessionId":"<id>", "timeoutMs"?: number, "afterSeq"?: number, "maxMessages"?: number}}}` → `SessionWaitValue`：
```ts
{ reason: 'idle' | 'input-required' | 'timeout',
  state: SessionState,
  output: { records: SessionEventEntry[], truncated: boolean } }
```
（`types.ts:561-582`；`state/controller.ts:50-122`；`history/controller.ts:119-146`）

**语义（已核源码）**：
- 默认：`timeoutMs = 30_000`；`afterSeq = -1`；`maxMessages = DEFAULT_MAX_MESSAGES (50)`（`state/controller.ts:18,57-59`）。
- 校验：`afterSeq` 整数 ≥ -1；`maxMessages` 正安全整数；`timeoutMs` 正数且 ≤ `MAX_TIMER_DELAY_MS`；否则 `gateway/bad-request`（`60-68`）。
- 监听（事件 + 每 1 s 刷新 `observeStates(1000)`）直到：
  - `pendingInput.length > 0` → `reason:'input-required'`
  - `running === false && active === false`（冷/空闲）或 `whenIdle` 成立 → `reason:'idle'`
  - 超时 → `reason:'timeout'`（`computeWaitAction`：`192-197`；`waitForIdleOrStateChange`：`200-208`）
- 若到 deadline 仍**没有任何 state 到达** → `session/wait-timeout`（错误，不是返回值；`117`）。“`timeout` reason”是已有 state 后到期才返回。
- `output.records`：在 `(afterSeq, state.cursor]` 区间内的 **`assistant/message` 且 append surface** 事件，**最新在前（seq 降序）**；最多 `maxMessages` 条；`truncated` 表示还有更多（`history/controller.ts:128-146`）。**只含 assistant/message，不含 user/tool**。
- **不取消执行**（等待器取消只影响等待）——JSDoc `state/controller.ts:50-55`。
- `state.cursor`：和 `session/state` 同规则（live = seq-1；冷 = 观察末尾）。
- 错误：`session/not-found`、`gateway/bad-request`、`session/wait-timeout`、`session/observation-ended`（监听结束而无停止态）、`gateway/cancelled`。
- **实测**：`{"request":{"sessionId":"...","timeoutMs":1200}}`（在 prompt 已导致 `turn/end error` 之后）→ 200 ok：`{"reason":"idle","state":{"cursor":18,"active":true,"running":false,"queue":[],"pendingInput":[]},"output":{...}}`（`wire/03-session-http.json` → `wait.value`；`run-summary.json` → `session-wait-shape reason=idle`）。**`output.records` 在本次实测为仅 assistant/message（本次无 assistant/message，只有 `assistant/attempt`）→ 应为空**（读全见 `03-session-http.json` `wait.value`）；**`timeout` / `input-required` / `session/wait-timeout` 未实测**。

---

### 4.11 P1 session 方法（摘要；原生 P1 再细读）

| 端点 | args wire | 用途/要点（已核源码；实现行） |
|---|---|---|
| `session/search` | `request:{query}` | 搜索可见会话消息（`user/message`+`assistant/message`、current surface），最多 20 条，query ≤500 UTF-16、不含 NUL；返回 `{items:[{sessionId,snippet}],hasMore}`。`index.ts:227-231`；`list.ts:167+`。 |
| `session/rename` | `request:{sessionId,title}` | 归一化标题并追加 `session/title` 事件；返回 `{title,seq}`；`session/title-invalid`。`commands.ts:196-220`。 |
| `session/fork` | `request:{sessionId,atSeq?,allowMigration?,origin?:"side"}` | 从精确前缀 fork；`session/not-found`/`session/migration-required`/`gateway/bad-request` 等；返回 `{sessionId}`。`commands.ts:222-...`。 |
| `session/selectModel` | `request:{sessionId,provider,model,reasoningEffort?}` | 校验模型并记录会话级选择、后台保存默认；返回 `{selected}`；`session/model-unavailable` 等。`commands.ts:160-194`。 |
| `session/updateQueue` | `request:{sessionId,itemId,action:{kind:"edit",content:[{type:"text",text}]}\|{kind:"remove"}\|{kind:"steer"}}` | 修改/移除/steer 待处理队列项；先 resume 冷 Agent；`session/queue-item-not-found`/`session/steer-unavailable`。 |
| `session/attachment` | `request:{sessionId,attachment: ImageAttachmentRef}` | 读图片字节（base64）；**不校验 session 存在**（仅权限 scope）；返回 `{attachment,data}`。`index.ts:308-316`。 |
| `session/projections` | `request:{sessionId}` | 精确投影：`{kind:'sequenced',asOfSeq,values}` 或迁移时 `{kind:'migration-required',values}` 或 `null`。`history/controller.ts:62-105`。 |
| `session/observeEvent` | `request:{address}` stream | 首帧 `{type:'ready'}`，之后 `{type:'event',event}`；无快照、无历史、无重放。`history/controller.ts:51-61`；`types.ts:593-600`。 |
| `session/observeProjections` | `request:{sessionId}` stream | 首帧 `{type:'ready'}`，之后 `{type:'projection',seq,changes}`。`history/controller.ts:107-117`。 |

上述参数 wire 名与形状均可在 `endpoints-summary.json` 查到（P1）。

---

### 4.12 Session 错误码（`dsh-api-session-controller/src/types.ts:126-158`；`dsh-session/src/types.ts:564`）

| code | details | 触发（源码） |
|---|---|---|
| `session/not-found` | `{sessionId}` | 会话不存在/无 cwd/拒绝读取（`history.ts:113-121`；`state/controller.ts:138,151`） |
| `session/agent-busy` | `{reason?}` | 不能续跑/Agent 忙/子代理地址误用（`commands.ts:349-365`；`history.ts:72-78`） |
| `session/conflict` | `{sessionId, requestedCwd, existingCwd?}` | 显式 id 属于别的 cwd（`commands.ts:584-590`） |
| `session/writer-held` | — | 另一 owner 持有写入（`types.ts:139`，由 agent 层返回） |
| `session/workspace-attach-failed` | `{sessionId,workspaceId}` | create 后 attach workspace 失败（`commands.ts:150-155`） |
| `session/projections-unavailable` | — | 该部署/会话不支持 projections（`history/controller.ts:240`） |
| `session/invalid-time-zone` | `{value}` | `clientTimeZone` 非法（`index.ts:290-296`） |
| `session/attachment-invalid` | `{reason?}` | 图片/文件不合法、模型不支持图片（`commands.ts:380-384,405-...`） |
| `session/queue-item-not-found` | — | updateQueue 的 itemId 不在 pending 队列 |
| `session/steer-unavailable` | — | 当前不能 steer |
| `session/title-invalid` | `{sessionId}` | rename 标题非法（`commands.ts:211-213`） |
| `session/fork-unavailable` | — | fork 条件不满足 |
| `session/migration-required` | `{sessionId}` | 旧格式需迁移后 fork（`commands.ts:242-247`） |
| `session/model-unavailable` | `{provider,model}` | selectModel 无法解析/校验（`commands.ts:185-192`） |
| `session/observation-ended` | `{}` | wait 的观察在停止态前结束（`state/controller.ts:81`） |
| `session/wait-timeout` | `{}` | wait 到期仍无任何 state（`state/controller.ts:117`） |
| `subagent/not-found`、`subagent/unauthorized`、`subagent/catalog-diagnostic` 等 | 见 `error-codes-summary.json` | subagent 地址相关（P0 不用） |

（`error-codes-summary.json` 共 129 个 code，含 `gateway/*` 24 个、`workspace/*` 6 个、`workspace-file/*` 10 个、`subagent/*` 10 个、`remote-access/denied`、`remote-connection/*` 5 个等；完整清单及声明行见该文件。）

---

### 4.13 P0 合同登记表（按手册 §3 要求；可直接抄入 `docs/native-capabilities.md`）

> 版本：DSH `0.3.0-rc.3`（Windows Desktop 官方安装，profile web）；wire 实测两批：**第一批** 2026-12-17 21:53:46–21:54:17（79 checks：72 pass / 6 info / 1 fail，fail = 探针 deflate inflate 自身失败）→ 探针修复后**第二批** 21:56:29–21:57:07（**82 checks：76 pass / 6 info / 0 fail**，deflate 协商+解压 pass；本文以第二批为准）。主实例 `http://2.0.1.3:3083`（请求 3082 被占回退；第二实例 3084），隔离 home，仅通过官方配对获得 owner 凭据。`样例文件` 均相对 `artifacts/native/P0-02/wire/`。
> 状态用能力状态词汇：`supported`（已实测整条链路）/ `unknown`（仅源码）。**除特别标注外，本表 P0 端点均只做了部分实测；状态按“整条能力是否已实测”给 `unknown`，逐项实测证据见 §11.3。**

| 功能 | 端点（模式） | 版本/源码位置 | 真实方法 | 样例文件（wire） | 字段可空性 | 权限 | 超时/取消 | 重试规则 | 匹配测试 | 原生入口 | 降级方式 | 状态 | 验证日期 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 会话列表 | `session/list`（unary） | rc.3；`dsh-api-session-controller/src/index.ts:213-217`；`list.ts:110-143` | `SessionController.list` → `ApiSessionList.list` | `02-http-boundary.json`（valid/missing/wrong-key）；`03-session-http.json`（listBeforeCreate/listAfterCreate/after/cursorIgnored） | 见 §4.1：`formatStatus`/`cwd`/`parentSessionId`/`origin`/`projections` 可缺；`title` 可 `null`；`items` 恒数组 | owner；`remoteAccess.allows({kind:'session',id})` | 无服务端超时；AbortSignal 取消 → `gateway/cancelled` | 读，可安全重试；`cursor` 被忽略；无分页 | `session-list-valid`（200 ok items=[]）、`session-list-missing-args`（200 arguments-invalid）、`session-list-after-create`（items=1）、`cursorIgnored.sameItems=true` | `sdk.sessions.list()`（P0-04） | 失败显示重试 + 上次缓存；**不能**按 cursor/分页假设；无缓存时显示空态但标错误 | unknown（空/单条/字段/排序/忽略 cursor 已实测；多会话/冷/错误未全测） | 2026-12-17 |
| 新建会话 | `session/create`（unary） | rc.3；`index.ts:238-241`；`commands.ts:113-158` | `SessionController.create` → `ApiSessionCommands.create` | `03-session-http.json` → `create`、`exchanges[id=session-create]` | 返回 `agentPreset?`；`sessionId` 恒有；请求 4 字段全可选 | owner | 无服务端超时；AbortSignal | **P0 不自动重试**（无 `sessionId` 时无幂等键，会重复建）；带 `sessionId` 只复用空白；用户显式重试前先 `session/list` 确认 | `session-create`（200 ok，`sessionId`+`agentPreset:"standard"`）；`session-list-after-create` | `sdk.sessions.create({cwd|workspaceId})`（P0-06） | 失败保留输入并提示；不自动重复创建 | unknown（cwd 单次成功已实测；workspaceId/复用/冲突未测） | 2026-12-17 |
| 历史分页 | `session/events`（unary，推荐）；`session/page`（deprecated 同实现） | rc.3；`index.ts:356-359,345-348`；`history/controller.ts:216-231`；`history.ts:132-167` | `SessionController.events/page` → `HistoryController.events` | `03-session-http.json` → `eventsBefore/pageBefore/eventsAfter/pageAfter/pageEqualsEvents` | `cursor` number；`records[]`；`hasMore` bool；`event` 必填字段见 §5.1；`surfaceOp/sourceEventSeqs/ignorable` 可缺 | owner + session 可见（`cwd!==undefined`） | 无服务端超时；AbortSignal | 读，安全重试；翻页固定 `throughSeq=cursor`，`beforeSeq=最早 seq`；`hasMore=false` 或空页终止 | `session-events-empty-page-shape`（cursor2,3 条,hasMore false）、`session-events-after-prompt`（cursor18,19 条）、`session-page-alias-equals-events`（true） | `sdk.conversation.history(...)`（P0-04） | 失败保留已加载页并显示重试；无分页时只显示首屏 | unknown（单页无翻页的边界未实测） | 2026-12-17 |
| 会话跟随 | `session/follow`（stream） | rc.3；`index.ts:423-426`；`web/controller.ts:26-77` | `SessionController.follow` → `WebController.follow` | `04-mux.json` → `main.follow.*`、`main.timeline`、`protocol.followPayloadErrors`；`frame-session-follow-snapshot.json`、`-event.json`、`-user-message.json`、`-assistant-stream.json` | snapshot 必有 `type,header,cursor,records,hasMore,projections`；`assistantStream` 仅 `assistantStream:true`；header 可选 `parentSession/origin/delegationDepth`（实测普通会话未出现）；`event` 信封可选 `ignorable/surfaceOp/sourceEventSeqs` | owner + session 可见 | `cancel` 静默；WS 断开=流终止；无服务端超时 | 重连必须重新 `open`（无续传）；同流内不重发；`activate:true` 只发一次 | `ws-follow-snapshot-item`（snapshot cursor2,3 条）、`ws-follow-event-user-message`、`ws-follow-two-streams-snapshot`、`ws-cancel-one-stream-silent`、`ws-concurrent-other-stream-continues` | `sdk.conversation.follow(...)`（P0-05） | WS 不通时：只能 `session/events` 一次性读（无实时）；显示“实时不可用”并允许手动刷新；不伪造增量 | unknown（首帧/事件/stream 帧已实测；补页/冷启动/错误帧/重连全链未实测） | 2026-12-17 |
| 会话状态 | `session/state`（unary） | rc.3；`index.ts:389-392`；`state/controller.ts:134-162` | `SessionController.state` → `StateController.state` | `03-session-http.json` → `stateBefore`、`stateAfter` | `queue` 可 `null`（冷）或数组（live）；`pendingInput` 数组；`cursor` 可 -1 | owner + session 可见 | 无服务端超时；AbortSignal | 读，安全重试 | `session-state-shape`（running=false active=true）、`session-state-after-prompt`（cursor18） | `sdk.sessions.state(id)`（P0-04/06） | 失败显示未知状态；不凭猜测显示“运行中” | unknown（live 空闲已实测；running/冷/pending 未测） | 2026-12-17 |
| 状态订阅 | `session/observeState`（stream） | rc.3；`index.ts:400-403`；`state/listener.ts:68-101` | `SessionController.observeState` → `StateListener.observeStates` | 无独立 wire 样例（**未实测**） | 每帧完整 `SessionState`；首帧=当前值 | owner + session 可见 | cancel 静默；无终态 | 断线重开；旧帧丢弃 | 无（待 P0-05 补 `observeState`） | `sdk.sessions.observeState(id)`（可选） | 可用 `session/state` 轮询或 `session/wait` 降级；`pendingInput` 变化需 `wait`/轮询 | unknown（仅源码） | 2026-12-17（静态） |
| 全局控制流 | `session/control`（stream） | rc.3；`index.ts:444-462`；`control.ts:42-77` | `SessionController.control` → `ControlState.control` | `frame-session-control-baseline.json`、`frame-session-control-projection.json`、`04-mux.json` → `main.control`/`controlProjections` | baseline 仅含 live 会话；`changes[].val` 完整新值；`val` 可空；未知 key 忽略 | owner（按 session 过滤 baseline/changes） | cancel 静默；WS 断开终止 | 新代次重新 baseline；无重放；不重试单个 frame | `ws-control-baseline-item`（firstValueType=baseline）、`controlProjections.count=14`、`ws-uplink-overflow-error`、`ws-item-after-end-error` | `sdk.control.open()`（可选，P0-05） | 不接 control 时：列表/标题靠 `session/list` 重拉 + follow 的 projections | unknown（baseline/14 projection 帧已实测；空 home 由首轮回报；取消重连未测） | 2026-12-17 |
| 发送消息 | `session/prompt`（unary） | rc.3；`index.ts:281-306`；`commands.ts:339-445` | `SessionController.prompt` → `ApiSessionCommands.prompt` | `03-session-http.json` → `prompt`（request+record+accepted）、`eventsAfter.userMessageRecord`、`duplicateRequestId` | 请求 `requestId/sessionId/mode/content` 必填；`clientTimeZone?`；`content` 至少 1 个非空白文本或附件；回执 `{accepted:true}` | owner；session 可见；`resolveAgent` | 接纳阶段可能长时间挂起（Web 不设超时）；取消 signal 只影响请求阶段 | **P0 不得自动重发**；回执不确定先回读 events（找 `source.rpcId`）/state，无法确认显示“结果未知”；`requestId` 幂等只用于**用户显式重试或回读确认后的再次提交**（同 id 重发不重复入队，已实测）；不要换 requestId 重试 | `session-prompt-accepted`（`{accepted:true}`）、`ws-follow-event-user-message`（user/message 带 rpcId）、`session-events-contains-prompt`、`session-prompt-duplicate-request-id-idempotent` | `sdk.sessions.prompt(sessionId, text, {mode})`（P0-06） | 失败：保留输入/草稿；回执丢失 → **先读 events 查 rpcId / state**；无法确认显示“结果未知”；用户显式重试时复用同 requestId；**不自动重发** | unknown（单次 queue 成功 + 同 requestId 重发幂等已实测；steer/错误/冷会话未测） | 2026-12-17 |
| 停止 | `session/cancel`（unary） | rc.3；`index.ts:333-336`；`commands.ts` cancel 约 545-568 | `SessionController.cancel` → `ApiSessionCommands.cancel` | `03-session-http.json` → `idleCancel`、`idleCancel.record`、`stateAfterIdleCancel` | 返回恒 `{accepted:true}`；`details` 见 §4.12 | owner；session 可见；`resolveAgent` | 无服务端超时；AbortSignal | **P0 不自动重发**；非严格幂等（重复都 accepted，不证明已停）；用户显式重试后以 `session/state`+`turn/end` 回读为准 | `session-cancel-when-not-running`（200 ok accepted true）、`session-state-after-idle-cancel-readback`（state 不变）；running 取消未实测 | `sdk.sessions.cancel(id)`（P0-06） | 失败时以 state 回读显示实际运行态，不直接显示“已停止”；回执不确定先回读 | unknown（空闲调用+回读已实测；running 停止链未实测） | 2026-12-17 |
| 等待完成 | `session/wait`（unary） | rc.3；`index.ts:411-414`；`state/controller.ts:56-122` | `SessionController.wait` → `StateController.wait` | `03-session-http.json` → `wait`（timeoutMs 1200，reason idle） | `reason` 三值；`state` 同前；`output.records` 降序仅 assistant/message；`truncated` bool | owner；session 可见 | 自带 `timeoutMs`（默认 30s）；调用方 AbortSignal | 读，可重试（业务等待）；但每轮结果不一致时用回执 state 对账 | `session-wait-shape`（reason=idle） | `sdk.sessions.wait(...)`（P0-04/06 可选） | 用 follow 事件判定 turn 结束；wait 失败不阻塞事件流 | unknown（idle 已实测；timeout/input-required/wait-timeout 未测） | 2026-12-17 |
| 项目列表 | `workspace/follow`（stream） | rc.3；`dsh-api-workspace-controller/src/index.ts:222-277`；`feed.ts:89+` | `WorkspaceController.follow` → `WorkspaceFeed.follow` | **未实测**（wire 未覆盖 workspace；仅源码） | baseline：`items[{workspaceId,path,title,sessionIds,createdAt,updatedAt}]`+`archivedSessionIds`+`pinnedSessionIds`；增量 6 种 frame | owner；`remoteAccess.allows({kind:'workspace',id})` | cancel 静默；无重放 | 断线重开取 baseline；增量幂等按 workspaceId 应用；**不要**用 session/list 推项目 | 无（待 P1 或 P0-05 补） | `sdk.workspaces.follow()`（P0-04/05 可选） | WS 不可用：仅按 `cwd` 字符串分组（标注非官方）；无 baseline 时项目树空 | unknown（仅源码） | 2026-12-17（静态） |

---

## 5. 历史事件 / 对话数据模型

类型源：`dsh-session/src/types.ts`（SessionEventMap 282-428；信封 445-525）、`dsh-llm/src/message.ts`（Message/内容/来源 160-215）、`dsh-llm/src/types.ts`（ContentBlock 68-157、StreamChunk 488-508）、`dsh-user-approval/src/types.ts`、`dsh-workspace-changes/src/types.ts`、`dsh-api-session-controller/src/types.ts:357-400,430-500`。Web 渲染映射：`dsh-client-ui-chat/src/client/conversation-nodes/{message,assistant,tool,turn-error,fallback}.ts`、`register.ts`；`dsh-client-ui-conversation/src/client/conversation/*`。
**wire 实测佐证**：`wire/03-session-http.json` → `eventsAfter`（19 条事件的实际类型与 1 条 user/message）；`wire/frame-session-follow-snapshot.json`（3 条初始事件）；`wire/frame-session-follow-event.json`；`wire/frame-session-follow-user-message.json`；`wire/04-mux.json` → `main.follow2AfterCancel.events`（eventKeys 实测为 `data,seq,time,type`；并无 `surfaceOp` 的初始 setup 事件）。

### 5.1 事件信封（`SessionWireEvent`，`types.ts:390-400`；`assertSessionWireEvent`，`client/session-wire-event.ts:14-46`）

```ts
{
  type: string,          // 事件名，如 'user/message'
  seq: number,           // 0 起、会话内单调且连续的整数；稳定主键/排序键
  time: number,          // epoch ms 的整数（isSafeInteger）
  data: JsonValue,       // 事件专属 JSON；必填（可为 null/array/object/...）
  ignorable?: true,      // 仅未知/可忽略事件可能带；出现时必须恰好是 true
  surfaceOp?: 'append' | {op:'replace', startSeq:number, endSeq:number},  // 仅 surface 事件
  sourceEventSeqs?: number[]  // 仅 surface 事件；替换/合并依赖的早期 seq
}
```
Web 客户端对事件信封的硬校验（原生应同样宽容未知事件但严格校验信封）：只允许这 7 个键；`type` string；`seq` 非负安全整数；`time` 安全整数；`data` 存在且非 `undefined`；`ignorable` 若存在必须 `true`；然后调用 `validateSurfaceMetadata` + `validateSessionEventData`（`session-wire-event.ts:14-46`）。**未知事件类型的 `data` 不做深校验**（“Event names and payloads are merge-extensible”）。持久读路径对未知且非 `ignorable` 的事件会拒绝解释整个日志（`dsh-session/src/known-event-types.ts:11-21`）——这一层在 Host 读/写时已保证；原生收到的事件列表只会有本 build 认识的类型，外加带 `ignorable:true` 的未知类型。
**实测键**：初始 setup 事件（`permission/preset`,`sandbox/mode`,`approval/policy`）键为 `data,seq,time,type`（无 surfaceOp）；`user/message` 实测键 `data,seq,time,type,surfaceOp`（`wire/frame-session-follow-user-message.json`；`wire/03-session-http.json` → `eventsAfter.userMessageRecord`）。

**如何表示未知事件**：`ignorable === true` 或当前 build 不认识的 `type` → 原生**保留但不渲染**（或显示“未知事件”占位，带 type/seq），**绝不丢弃/报错**。Web 的兜底：任何未被专属节点认领的 append-surface 事件都由 `unknownFallbackDefinition` 渲染为 `{kind:'unknown', seq, time, type, data}`（`conversation-nodes/fallback.ts:16-33`；`register.ts:37`），未知的非 surface 事件不显示。`surfaceOp` 非 append 的替换语义：`replace` 时可用 `startSeq..endSeq` 标记旧消息被替换（`SessionWireSurfaceOp`，`types.ts:377-381`；Web 的 `isAppendSurfaceEvent`/`isReplacementSurfaceEvent`）。P0 最小实现可只处理 `append` + 按 seq 排序显示；遇到 replace 标注的旧消息可先隐藏（**P1 细化**）。

### 5.2 顺序、稳定键与分页边界

- **稳定键 = `seq`**（每条日志恒定、会话内唯一、连续）。`records` 升序；`session/follow` 的 event 帧严格按 seq 递增续接（`setCursor(snapshot.cursor)` 后 `nextExpectedSeq = cursor+1`，`listener.ts:66-79`；补齐逻辑 `eventItem` 约 100-180）。**实测**：snapshot cursor=2 → 后续 event seq 3,4,5,…；`follow2AfterCancel.events` 的 seq 升序 3..18（`wire/04-mux.json` → `main.follow2AfterCancel.events`）。
- `time` 是事件发生时间，**不保证**与 seq 单调一致（不要按 time 排序/去重）。
- 消息级稳定键：`data.message.id`（`MessageId`，`user/message`、`assistant/message`、`tool/result` 的 `message.id` 都是持久消息 ID，跨表示稳定）；工具调用配对键：`tool/call.data.callId` ↔ `tool/result.data.message.toolCallId`（`types.ts:356-385`；`message.ts:198-204`）。
- `session/events` 分页：`throughSeq` 含端、`beforeSeq` 独占上界；`hasMore` 只说可能还有；终止条件见 §4.3。`session/wait` 的 `output.records` 是**降序**（最新在前）且只含 assistant/message——不要与 events 页的升序混淆。
- `sourceEventSeqs`：合并消息（`assistant/message` 含多步/压缩替换、`user/message` 引用源）在分页计数时用其最小 seq 作为组起点（`history.ts:152-163`），保证整组不被切半；原生分页若要完全复刻 Web 边界必须实现（否则可能一页多/少几条，但不丢事件；P0 若只做“加载更早直到 hasMore=false”也可更简单）。

### 5.3 最小字段表（P0 必须能渲染/处理）

**A. 用户文本** — `user/message`（`SessionEventMap['user/message'] = UserMessage`，`dsh-session/src/types.ts:303-310`；`dsh-llm/src/message.ts:160-190`）

| 路径 | 类型 | 说明 |
|---|---|---|
| `event.type` | `"user/message"` | |
| `event.seq` / `event.time` | number | 排序/稳定键 |
| `event.data.id` | string | 消息稳定 ID；**实测** `325c7fbc-...` |
| `event.data.role` | `"user"` | |
| `event.data.content[]` | ContentBlock[] | 见 5.4；通常 `[{type:'text',text}]`；也可能含 image/file |
| `event.data.source.kind` | `"user"`（人类直接 prompt/pending input）或 `"retry"`（空续跑）或注入类 | **判断“是否用户亲笔”**：`kind==='user'`；注入的上下文/文件变更/技能/cron 等也是 user/message 但 `source.kind` 非 `'user'`（`MessageSourceMap`，`message.ts:135-161`）。**实测**一轮 prompt 产生 4 条 `user/message`，仅 1 条带 `source.kind:"user"`+rpcId；其余是 Host 注入（`source` 形状未逐条记录，**未实测**其 kind） |
| `event.data.source.rpcId` | string? | 对应 `session/prompt.requestId`（`user-rpc` source；types.ts:323-333）；**实测** `source:{kind:"user", rpcId:<requestId>, clientTimeZone:"Asia/Shanghai"}`（`eventsAfter.userMessageRecord`） |
| `event.data.source.clientTimeZone` | string? | 实测 `"Asia/Shanghai"` |
| `event.data.source.principal` | object? | 仅非 owner 调用者有（`principalOf`）；owner 恒无 |

**B. 助手文本/增量**

B1. 持久最终消息 — `assistant/message`（`types.ts:331-349`）：
| 路径 | 类型 | 说明 |
|---|---|---|
| `event.type` | `"assistant/message"` | 一个 step 的完整模型输出（派生历史使用） |
| `event.data.turn` / `.step` | number | |
| `event.data.message` | AssistantMessage | `{id, role:'assistant', content: ContentBlock[], source: {kind:'model', provider, model, ...}}`（`message.ts:16-32,192-196`） |
| `event.data.message.content[]` | ContentBlock[] | 文本 `{type:'text',text}`、推理 `{type:'reasoning',text}`、`{type:'tool-call',id,name,arguments}`（arguments 是原始 JSON 字符串） |
| `event.data.stream` | `AssistantStreamRecord[]` | 紧凑原始流（delta 边界保留，用于回放/统计；渲染可不读） |
| `event.data.usage?` | TokenUsage | `{inputTokens,outputTokens,totalTokens?,cacheReadTokens?,cacheWriteTokens?,reasoningTokens?}`（`dsh-llm/src/types.ts:182-196`） |
| `event.data.interrupted?` | `true` | 取消时已流出的前缀；未派发的 tool call 不出现 |

B2. 未提交的尝试 — `assistant/attempt`（`types.ts:350-355`）：`{turn, step, stream: AssistantStreamRecord[]}`；**没有 surface/message**（失败/重试/取消且无可见内容的尝试）。用于错误/重试行展示，P0 可忽略。**实测**：一轮无凭据失败产生了 `assistant/attempt` 且无 `assistant/message`（`wire/03-session-http.json` → `eventsAfter.eventTypes`；`turnOutcome.turnEndReasonKind:"error"`）。

B3. 实时增量 — `assistant-stream` follow 帧（**不持久**，只在本 build 的 live Agent 流上；`types.ts:449-480`；`assistant-stream.ts`；`history/assistant-stream.ts`）：
| `frame.type` | 字段 |
|---|---|
| `start` | `attemptId, revision, startedAfterSeq, turn, step` |
| `chunk` | `attemptId, revision, index, time, chunk: StreamChunk` |
| `end` | `attemptId, revision, index, outcome: {kind:'committed', eventType:'assistant/message'|'assistant/attempt', seq} \| {kind:'abandoned'}` |

**实测**：`start` 帧 `{attemptId:"session-...:1",revision:1,turn:1,step:1,startedAfterSeq:13}`（`wire/frame-session-follow-assistant-stream.json`）；一次失败轮次共 3 条 assistant-stream 帧，`revision` 从 1 开始（`04-mux.json` → `main.follow2AfterCancel.assistantStreamFrameCount=3`；具体 chunk/end 内容见 `04-mux.json` → `main.follow2AfterCancel`；`run-summary.json` 记 `ws-follow-event-user-message`）。**chunk/end 实际样本**在 `frame-session-follow-assistant-stream.json` 只有 start，`main.follow2AfterCancel` 有事件摘要——**未逐字段核对 chunk/end**。

`StreamChunk`（`dsh-llm/src/types.ts:496-508`）：
`{type:'block-start',index,blockType}`、`{type:'text-delta',index,text}`、`{type:'reasoning-delta',index,text}`、`{type:'tool-call-delta',index,id,name?,argumentsDelta}`、`{type:'block-end',index,block}`、`{type:'usage',usage}`、`{type:'finish',reason,replayState?}`。
Web 的 `assistant.ts`（`conversation-nodes/assistant.ts:86-140`）正是按 `block-start`/`text-delta`/`reasoning-delta`/`tool-call-delta`/`block-end` 组装流式气泡；原生 P0 可先只处理 text/reasoning 增量，再以持久 `assistant/message` 收尾（用 `end.outcome.kind==='committed'` 的 seq 对账）。

**C. 工具调用及结果**

C1. `tool/call`（`types.ts:356-361`）：`{turn, step, callId, name, arguments}`——`arguments` 是**未解析的原始 JSON 字符串**（可能非合法 JSON/不完整仅出现在流式 delta；持久 `tool/call` 是模型产出的原样字符串）。
C2. `tool/result`（`types.ts:362-385`）：
| 路径 | 类型 | 说明 |
|---|---|---|
| `event.data.turn` / `.step` | number | |
| `event.data.message` | ToolResultMessage | `{id, role:'tool', content: ContentBlock[], source:{kind:'tool', ...}, toolCallId, isError?}`（`message.ts:198-204,313-...`） |
| `event.data.message.toolCallId` | string | **配对键** = `tool/call.data.callId` |
| `event.data.message.isError?` | boolean | 工具失败（模型可见错误） |
| `event.data.error?` | `{name, code, reason?}` | 仅 `isError:true`；给用户的失败原因（**不在** model content 里） |
| `event.data.meta?` | JsonValue | 工具私有展示数据（如文件 diff），可为任意 JSON；原生按“忽略未知/有需要再解析” |

Web 的 `tool.ts` 按 `callId` 把 call/result 合并成节点（`tool.ts:62,121,304-344`）；原生最小渲染：按 `callId` 关联，先显示“调用 name/参数”，结果到达后显示 content 文本/`isError`/`error.reason`。
**未实测**：wire 本轮未触发工具（无模型凭据，无法调用模型发起工具）。`tool/call`/`tool/result` 字段只有源码依据。

**D. 错误 / 未知**

- **Turn 级失败**在 `turn/end.data.reason`：`{kind:'error', error: LlmFailure}`（`LlmFailure = {message, code, status?, providerRetryAfterMs?, requestId?}`，`dsh-llm/src/types.ts:48-66`）；`{kind:'aborted', reason: {kind:'user'|'parent'|'hook'|'disposed'|'legacy', reason?}}`；`{kind:'interrupted'}`（Host 崩溃后补的关闭）；`{kind:'max-tokens'}`；`{kind:'completed'|'blocked'|'forked'}`；插件可扩展（`TurnEndReasonMap`，`dsh-session/src/types.ts:201-230`）。
  Web 的错误行判定：仅 `error`、`aborted.hook.reason==='deepseek-account/signed-out'`、`interrupted` 显示错误；`max-tokens` 另有节点（`turn-error.ts:36-51`）。原生按 `reason.kind` switch，未知 kind 当普通结束处理。
  **实测 error 形状**：一轮无 API key 的 prompt → `turn/end.data.reason.kind === "error"`（`wire/03-session-http.json` → `turnOutcome`；`eventsAfter.eventTypes` 含 `assistant/attempt`、`turn/end`、`step/end`）。完整 `reason.error` 字段见 `03-session-http.json` `eventsAfter.value.records` 的 turn/end 条；**未逐字段核对**。
- **模型重试**：`llm/retry`、`llm/retry-started` 事件（`dsh-llm-retry/src/types.ts:7+`；`dsh-client-ui-chat/.../retry.ts`）——P1 展示。
- **Remote 错误**（RPC 失败）不在会话日志里；尤其 **`session/prompt` 失败不会产生 turn/end**；`agent` 在 turn 外失败会发 `api-session/error`（Host→Web 通知，经 `$events`/events，不持久；P0 不需要）。
- **未知事件**：保留、按 `ignorable` 宽容、可显示 `{type, seq}` 占位；`unknown` 渲染见 `fallback.ts:16-33`。
- **`assistant/attempt`**（无可见输出的失败尝试）与 `turn/end(kind:'error')` 组合成“模型失败/错误链”的完整表示。

### 5.4 `ContentBlock`（`dsh-llm/src/types.ts:68-157`；`message.ts`）

| `block.type` | 字段 | 说明/来源 |
|---|---|---|
| `text` | `text: string` | 用户/助手可见文本；**实测** user/message `content:[{type:"text",text:"..."}]` |
| `reasoning` | `text: string` | 思考/推理，非最终答案；展示默认折叠（Web `ReasoningRow`） |
| `image` | `attachment: ImageAttachmentRef`, `offloaded?: true` | 持久化图片引用（不内联 bytes）；`ImageAttachmentRef = {attachmentId, mediaType:'image/png'\|'image/jpeg'\|'image/webp'\|'image/gif', bytes, width, height, name?, originalDimensions?:{width,height}}`（见 types.ts:74-78、list Zod `...:881+`）。读图：`session/attachment`（P1）。`offloaded:true` 表示仅占位文本。 |
| `file` | `attachment: FileAttachmentRef` | 用户文件引用（`FileAttachmentRef` 具体字段见 `dsh-attachment` 类型；P1 文件）。 |
| `tool-call` | `id: string`, `name: string`, `arguments: string` | 模型请求调用工具（`AssistantMessage.content` 内）；arguments 为原始 JSON 字符串 |
| `tool-addition` / `tool-removal` | `toolName: string` | 仅 `developer/message` 使用（工具动态增删，不展示给用户） |

`user/message` 的 `content` 可以是 text/image/file 混排；`assistant/message` 可含 text/reasoning/tool-call（image 理论上允许但当前适配器只输出文本，`types.ts:80-85` 注释）；`tool/result.message.content` 是 text（通常）或 image 等。

### 5.5 事件类型清单（P0 相关；`known-event-types.ts:22-84`；各定义见 `SessionEventMap`）

| 事件 | data 要点 | P0 处理 |
|---|---|---|
| `turn/start` | `{turn}` | 分组/边界；`turnWindow` 分页依赖；**实测**已见 |
| `turn/end` | `{turn, reason: TurnEndReason}` | 结束/错误/取消状态；**实测**已见（error） |
| `step/start` / `step/end` | `{turn, step}` | 过程/分组（Web `turn-process`）；P0 可忽略；**实测**已见 |
| `user/message` | `UserMessage` | 用户文本/上下文（§5.3 A）；**实测**已见 |
| `assistant/message` | `{turn, step, message, stream, usage?, interrupted?}` | 助手文本/工具调用块（§5.3 B1）；**本轮 wire 未出现**（无模型凭据） |
| `assistant/attempt` | `{turn, step, stream}` | 失败尝试（P1 或忽略）；**实测**已见 |
| `tool/call` | `{turn, step, callId, name, arguments}` | 工具调用（§5.3 C1）；**未实测** |
| `tool/result` | `{turn, step, message, error?, meta?}` | 工具结果（§5.3 C2）；**未实测** |
| `approval/asked` | `{id, toolName, callId?, reason?}` | 审批审计（log-only，无 surfaceOp）；P1 显示；**未实测** |
| `approval/decided` | `{id, outcome:'allowed-once'\|'rejected'\|'cancelled'\|'unavailable'}` | 审计；与 asked 配对；**未实测** |
| `session/title` | **实测 data** `{title, messageSeqs, source:{kind:"fallback"}}`（标题 40 字符截断；如 `"DSH-NATIVE-PROBE-P0-02 fixed test messag"`、`messageSeqs:[8]`）；同 turn 还有 `session/title-llm-request` | 标题投影来源；列表/control 的 `title` 投影即由它来；**实测**已见（prompt 后出现 `session/title`、`session/title-llm-request`；标题由 Host 计算，不是简单取前 N 字符） |
| `workspace/changes` | `{turn}` | 文件变更摘要**留在 Host**；用 `workspaceChanges.summary(sessionId,seq)`（P1，`dsh-workspace-changes`）按 seq 取；P0 可忽略/显示“有变更”；**未实测** |
| `todo/write` | 见 `dsh-tool-todo/src/types.ts:31+` | P1 待办卡；**未实测** |
| `subagent/*`、`team/*`、`job/*`、`schedule/*`、`compaction/*`、`command/*`、`hook/*`、`goal/*`、`plan/mode`、`permission/preset`、`sandbox/mode`、`approval/policy`、`agent/inbox/spliced`、`system/message`、`request/header`、`request/context` 等 | 见 `known-event-types.ts` 与 `SessionEventMap` | P1+；P0 一律宽容跳过。**实测**一轮 prompt 的 19 条事件类型：`permission/preset, sandbox/mode, approval/policy, agent/inbox/spliced×2, turn/start, step/start, system/message, user/message×4, request/header, request/context, session/title, session/title-llm-request, assistant/attempt, step/end, turn/end`（`wire/03-session-http.json` → `eventsAfter.eventTypes`） |

> 完整事件 union 是 merge-extensible 的（插件可加）；原生**不得**对未知 type 报错。P0 只实现上表标“P0”的 10 个左右类型即可覆盖最小对话。**实测重要提醒**：一轮最简单 prompt 就会夹带大量 Host 注入的 `user/message`（本轮 4 条中只有 1 条是用户亲笔）——**渲染用户气泡时要按 `source.kind==='user'`（或 rpcId）过滤**，其余（上下文/文件变更注入）按 Web 的行为折叠或不显示；否则会把系统注入当作用户消息显示。

### 5.6 消息与 RPC/流的对账键（原生 P0-06 关键）

1. `session/prompt` 带的 **`requestId`** → 用户消息事件的 `data.source.rpcId`（当 `source.kind==='user'|'retry'`）。**实测**：prompt `requestId=22db1a5a-...` 出现在 `user/message`（seq 8）的 `source.rpcId`（`wire/03-session-http.json` → `eventsAfter.userMessageRecord`）。用它在事件流中把乐观 UI 的消息替换为正式消息，并判定“是否已接纳”（收到 accepted 或事件带 rpcId 任一）。
2. `session/prompt` 返回 `accepted:true` 后，会先看到 `turn/start`（若新 turn）→ `user/message`（append；同 Step 还可能批量）→ `assistant-stream` 增量 → `assistant/message` → 可能 `tool/call`→`tool/result` → `step/end` … → `turn/end`。不要假定 `user/message` 一定紧跟 accepted 到位（异步落日志）。**实测**：prompt 接受后先出现 `agent/inbox/spliced`（seq 3）**在** `turn/start`（seq 4）之前，然后 `user/message`（seq 8）在 `system/message` 之后——**用户消息不是紧跟 turn/start**（`wire/04-mux.json` → `main.timeline`；`03-session-http.json` → `eventsAfter.eventTypes` 顺序）。
3. `assistant-stream` 的 `start/chunk/end` 与持久事件的对应：`end.outcome.kind==='committed'` 时 `{eventType, seq}` 指向随后/已落地的 `assistant/message` 或 `assistant/attempt` 事件 seq；`abandoned` 则无持久消息。Web 用 attemptId/revision 对齐（`assistant.ts`）；原生最小做法：增量只用于“正在生成”的临时气泡，收到 `assistant/message`（同 turn/step）后以持久事件替换。
4. 工具调用：持久 `assistant/message` 的 `content` 里含 `tool-call` block（可作“调用参数”来源）；`tool/call` 事件是同一调用的独立可排序节点（带 callId/name/arguments）。Web 以 `tool/call`+`tool/result` 合并详情；原生 P0 可直接从 `assistant/message` content 取 tool-call、从 `tool/result` 绑定结果（注意二者 seq 顺序）。

### 5.7 事件样例（**真实脱敏样本**）

真实样本见 `artifacts/native/P0-02/wire/`：
- 初始 setup 事件（3 条）：`frame-session-follow-snapshot.json:100-135`（`permission/preset`、`sandbox/mode`、`approval/policy`，均无 surfaceOp）。
- 真实用户消息（seq 8，`user/message`；带 `source.rpcId`、`clientTimeZone`、`surfaceOp:"append"`）：`wire/frame-session-follow-user-message.json`；另见 `wire/03-session-http.json` → `eventsAfter.userMessageRecord`。
- 真实 turn/end（error，无 API key）：`wire/03-session-http.json` → `eventsAfter.value.records` 的最后一条（`turnEndReasonKind:"error"`, `turnEndErrorMessage` 见 `turnOutcome`）。
- 真实 follow snapshot：`frame-session-follow-snapshot.json`（含 header version 4、projections 全量）。
- 真实 control baseline / projection：`frame-session-control-baseline.json`、`frame-session-control-projection.json`。
- 真实错误帧：`frame-error-*.json`（unknown-endpoint、open-payload-empty、follow-missing-request、nonstream-via-mux、uplink-overflow、item-after-end）。
- 真实 stream end：`frame-stream-end.json`。

**最小形状样例（类型构造、非实测；只示意）**：

```jsonc
{"type":"user/message","seq":8,"time":1797515798384,"surfaceOp":"append","data":{
  "id":"325c7fbc-ebd7-4be4-b62c-f7da47f37dbb","role":"user",
  "content":[{"type":"text","text":"<prompt text>"}],
  "source":{"kind":"user","rpcId":"22db1a5a-4659-4162-bd74-85f6dc2351b9","clientTimeZone":"Asia/Shanghai"}}}
{"type":"assistant/message","seq":2,"time":1797515902000,"surfaceOp":"append","data":{
  "turn":1,"step":1,
  "message":{"id":"<messageId>","role":"assistant","content":[
    {"type":"reasoning","text":"..."},
    {"type":"text","text":"..."},
    {"type":"tool-call","id":"call_1","name":"read_file","arguments":"{\"path\":\"a.txt\"}"}],
    "source":{"kind":"model","provider":"deepseek","model":"deepseek-chat"}},
  "stream":[],"usage":{"inputTokens":10,"outputTokens":20}}}
{"type":"tool/call","seq":3,"time":1797515902100,"data":{
  "turn":1,"step":1,"callId":"call_1","name":"read_file","arguments":"{\"path\":\"a.txt\"}"}}
{"type":"tool/result","seq":4,"time":1797515902500,"surfaceOp":"append","data":{
  "turn":1,"step":1,
  "message":{"id":"<toolMessageId>","role":"tool","toolCallId":"call_1","isError":false,
    "content":[{"type":"text","text":"..."}],"source":{"kind":"tool","name":"read_file"}}}}
{"type":"turn/end","seq":18,"time":1797515903000,"data":{"turn":1,"reason":{"kind":"error",
  "error":{"message":"...","code":"<code>"}}}}}
```
样例字段只列最小必要集，不能当 wire 样本引用；实际字段以源码类型与 `artifacts/native/P0-02/wire/` 为准。

---

## 6. 项目 / 工作区（Workspace）与会话归属

**来源**：Web 左栏项目实体来自 **`workspace` namespace**（`dsh-api-workspace-controller`），不是 session/list。Web 客户端由 `dsh-api-workspace-controller/src/client/index.ts` 挂 `ctx.workspaces`，`dsh-client-ui-workspace` 消费；数据从 `workspace/follow` stream 来。

**wire 覆盖状态**：本轮 wire-prober 的 01–05 证据**没有覆盖 workspace**（`run-summary.json` 的 checks 中无 workspace 项）。本章全部为 **已核源码、未实测**。P0-04/05 实施前必须补实测（或把项目树后移）。

### 6.1 端点（P0/P1）

| 端点 | mode | args wire | 说明 |
|---|---|---|---|
| `workspace/follow` | stream（**P0**） | 无（`{args:{}}`） | 每个连接代次首帧 baseline，随后增量（`index.ts:222-277`；`feed.ts:89-100`） |
| `workspace/create` | unary | `request:{path}` | 注册已有目录；幂等（已注册→返回 `created:false`）；`workspace/invalid-path`/`workspace/name-conflict`。`index.ts:92-...` |
| `workspace/rename` | unary | `request:{workspaceId,title}` | |
| `workspace/delete` | unary | `request:{workspaceId}` | 仅删注册，保留文件/会话 |
| `workspace/insertBefore` | unary | `request:{workspaceId,beforeWorkspaceId?}` | 调整项目顺序 |
| `workspace/initializeDefault` | unary | 无 | 首次启动初始化/复用默认 Workspace（Documents 下固定名）；返回 `WorkspaceView?` |
| `workspace/archiveSession` / `unarchiveSession` / `archiveAllSessions` / `pinSession` / `unpinSession` / `insertSessionBefore` | unary | `request:{...}` | 侧栏会话归档/置顶/手动排序（P1） |

### 6.2 `WorkspaceView` 与 follow 帧（已核源码；**未实测**）

`WorkspaceView`（`dsh-api-workspace-controller/src/types.ts:17-30`；`feed.ts:27-36`）：
```ts
{
  workspaceId: string,      // 稳定 id（WorkspaceId）
  path: string,             // 规范化的 Host 目录路径（不是字段名 cwd！）
  title: string,            // 用户可见名字（不是 name！）
  sessionIds: string[],     // 属于该项目的会话 ID，按手动顺序（新附着前插）
  createdAt: string,        // ISO-8601
  updatedAt: string         // ISO-8601
}
```
- **没有 `name`/`cwd` 字段**：项目名=`title`，目录=`path`；会话列表的目录字段才是 `cwd`。
- `WorkspaceBaseline`（`types.ts:170-176`；`feed.ts:76-82`）：
  ```ts
  { items: WorkspaceView[], archivedSessionIds: string[], pinnedSessionIds: string[] }
  ```
  首帧：`{type:'baseline', value: WorkspaceBaseline}`（`feed.ts:94`）。
- 增量（`types.ts:178-199`；`feed.ts` 广播；`index.ts:255-275`）：
  `{type:'replace', value: WorkspaceBaseline}`、`{type:'upsert', workspace: WorkspaceView}`、`{type:'remove', workspaceId}`、`{type:'order', workspaceIds: string[]}`、`{type:'archived', archivedSessionIds}`、`{type:'pinned', pinnedSessionIds}`。
- **顺序**：`items` 按持久注册顺序 `state.workspaceIds`（`dsh-workspace/src/index.ts:390-401`；新建项目**前插**到顺序最前，`index.ts:330`）；`order` 帧给出完整顺序（`workspaceIds`）。`sessionIds` 是工作区内部手动顺序（`entity.ts:110-112,123-163,165-186`）；新 attach 前插（`entity.ts:160-162`）。`archivedSessionIds` 是归档会话顺序；`pinnedSessionIds` 是“最近置顶在前”（`types.ts:172-176`）。
- `sessionIds` 每次读取会按“会话 header.cwd 规范化后是否等于 workspace.path”过滤（`entity.ts:110-112`；`dsh-workspace/src/index.ts:275` `candidateMatches`）——**成员关系以 cwd 为准**，注册表里的记录是缓存。

### 6.3 会话 cwd 与项目的关系

- `session/create` 给 `workspaceId` → `cwd = workspace.path`，成功后 `attachSession`（`commands.ts:124-156`）。给 `cwd` → 按原样；不传 → Host 默认目录（`defaultCwd`，部署配置）。
- 会话的 `cwd` 在 `session/list` 顶层、`session/follow` 的 `header.cwd`（`SessionWireHeader`）中；**项目列表的 `sessionIds` 与 session list 是两套数据**：原生组树时，项目内会话顺序用 `workspace.sessionIds`（归档/置顶过滤见 `archivedSessionIds`/`pinnedSessionIds`），不在任何项目 `sessionIds` 里的会话可放“未分组/最近”区；**不要只按 cwd 字符串相等来分组**（项目 path 是规范化/realpath 后的；未注册目录的会话不属于任何项目）。
- `session/list` **没有** `workspaceId`/`archived`/`pinned` 字段；归档与置顶状态只能从 `workspace/follow` 的 `archivedSessionIds`/`pinnedSessionIds` 得。Web 左栏正是用这两个集合 + session list + `sessionIds` 组装（`dsh-client-ui-workspace/src/client/tree.ts`、`navigation.ts:419-435`、`recent-views.ts:122-147`）。
- 子代理/侧聊会话不在侧栏：`session/list` 会包含它们（有 cwd 的 cold + live），Web 搜索/侧栏过滤 `origin:'subagent'|'side'`（`list.ts:181-184`）；原生“最近/项目树”应排除 `origin` 为 `subagent`/`side` 的行（P0-04 对比时可留意）。

### 6.4 权限：owner、remoteAccess 与 Remote 登录边界（已核源码）

- 默认 principal 只有 `owner`（`dsh-typert-protocol/src/types.ts:455-462`）；`PrincipalMap` 由各驱动包 merge 扩展。
- `remoteAccess` 服务（`dsh-api-remote-access/src/index.ts`）：`decide()` 对 `principal.kind==='owner'` 直接 allow（owner 恒 true）；**只有非 owner 才查 policy bindings/conditions**（同文件 `decide` 实现与 `gateway/index.ts:781-803`）。`allows()` 同样 owner 直接 true；列表类方法（`session/list`、`session/control` 等）用它过滤。
- **Remote 登录（QR/配对/Token）签发的是 `principal:{kind:'owner'}`**：`remote-sessions.ts:137` `createPeer({principal:{kind:'owner'}})`；JSDoc “allow or deny full owner access for the requesting browser”。所以：**经批准的远程设备 = 完全 owner 权限**（能调所有 Remote 方法、看所有会话/项目/设置），没有 per-device 方法级最小权限；设备级约束只有“是否批准/是否已注销”。P0 产品安全边界 = 电脑端批准 + 可注销，不是权限分级。
- **实测角色确认**：wire 证据 `run-summary.json` → `meta.role: "owner peer (credentials obtained through official pairing only)"`；`01-pairing.json` 显示：`POST /pairing/request` 创建申请（200；ticket 含 `id,secret,code,authority,sourceIp,expiresInMs,pollIntervalMs`，code 8 位，secret 43 字符 base64url）→ owner 端 `POST /api/remoteConnection/pairingRequests`（`args` 顶层 keys `id`,`decision`? 见下）查看/`POST /api/remoteConnection/decidePairing`（`args` 顶层 keys `["id","decision"]`，`value:"approved"`）→ 申请端 `POST /pairing/status`（200 `{status:"completed"}` + `Set-Cookie` 远程 Cookie）。**该配对流程本身是 P0-03 的范围**，这里仅作 wire 事实与 owner 角色证明。
- 默认安装中唯一的非 owner policy：`dsh-experimental-liveshare` 的 `share-viewer`（`share-host.ts:344`；`viewer-principal.ts:17` 扩展 PrincipalMap；不在默认 bundle）。P0/默认安装不启用。
- 少数方法显式拒绝非 owner（不依赖 policy）：`remoteConnection/*` 用 `requireOwner()` → `remote-connection/owner-required`（`dsh-client-remote-connection/src/index.ts:238-306`）；`$events` 结果/流要求 owner + `interactions==='answer'`（`gateway/index.ts:474-481,1228-1226`）；exact Fetch 路由非 owner → 403（`rpc-host.ts:154-158`）。
- `session/list`、`session/control`、`session/follow`、`session/events`、`session/fork`、`session/search` 等对非 owner 也会过 `remoteAccess`（资源 `{kind:'session', id}`；`callResources` 从 lookup/field 提取，`gateway/src/access.ts`），默认只有 owner 场景。

### 6.5 默认 Workspace（首次启动）

`workspace/initializeDefault`（unary，无参数）在首次使用/无工作区时由 Web 调用，创建/复用系统 Documents 下默认目录的 Workspace（`index.ts` JSDoc `:...`；“The directory name is fixed”；`defaultWorkspaceDirectory`）；`workspace/create` 也可以幂等注册任意已有目录（返回 `{workspace, created}`）。原生首次启动是否调用 `initializeDefault`：**P0 可选**；若已有工作区，`workspace/follow` baseline 足够。**未实测**其实际行为/返回。

---

## 7. 启动数据依赖：是否必须加载 Web / DOM 注入？

**结论（已核源码）：原生启动不需要加载 Web 页面、不需要 WebView、不需要 DOM 注入或读取页面变量。** 所有 P0 首屏数据的非 DOM 读取路径都存在且独立于 index.html。下面是证据与“Web 需要但原生不需要”的边界。

### 7.1 Web 启动实际依赖的注入（只有浏览器路线需要）

Web 首页 `/` 或 `/index.html` 经 `dsh-host-frontend-static` 的 fallback resource：先 `webserver/authorize`（required，必须 Cookie），然后 `ctx.webServer.renderIndex(html, peer)`（`dsh-host-frontend-static/src/index.ts:133-151`；`dsh-host-webserver/src/index.ts:834-866`）→ 收集 `webserver/index-inject` 行：

| 注入 | 全局名 / 用途 | 生产方 |
|---|---|---|
| 客户端插件模块图 | `globalThis.__DSH_BOOT__`（WebBootGraph：包/插件入口、配置同步值；owner 与 non-owner 视图不同） | `dsh-client-modules/src/index.ts:620-653,736-738` |
| 远程访问首屏快照 | `globalThis.__DSH_REMOTE_ACCESS__`（owner baseline 或 grants） | `dsh-api-remote-access/src/index.ts:139+`；`snapshot.ts:9` |
| 主题/字体等样式行；联系表单配置；目录选择器 flag；账号/设置 UI 初值；inspector | `script/style/global` 行 | `dsh-client-ui-theme`、`dsh-client-ui-settings-account:48+`、`dsh-host-directory-picker-auto:73+`、`dsh-experimental-inspector:199+` |
| 就绪标志 | `globalThis.__DSH_BOOT_READY__`（Web 入口等注入表写完才跑） | `dsh-host-webserver/src/injections.ts:80-123` |

Web 入口 `dsh-web-frontend/src/main.ts` 正是读 `#root`、`__DSH_BOOT_READY__` 并 `AppWebEntry.run`；没有这些注入 Web UI 起不来。**但这些只是 Web 客户端插件 UI 的启动数据，不含会话/项目/设置业务数据**——Web 的业务数据（session list、workspace、settings）同样全部通过 HTTP/WS Remote 拿（§8）。

### 7.2 原生启动需要的非 DOM 数据与读取路径

| 原生首屏需要 | 非 DOM 路径 | 说明 |
|---|---|---|
| 登录凭据 | 配对/QR/Token 批准后得到的 `dsh-remote-<hash>` Cookie（由 P0-03 负责；`HEAD /` 可探活） | **实测**：官方配对 `POST /pairing/request` → owner 批准 `remoteConnection/decidePairing` → `POST /pairing/status` 200 + `Set-Cookie dsh-remote-<base64url(sha256(authority))>`（`wire/01-pairing.json`）；`HEAD /` 带 Cookie 200、不带 401（`wire/02-http-boundary.json` → `head-root-with-cookie`/`head-root-no-cookie`） |
| 项目列表（左栏项目） | **WS `workspace/follow`** 首帧 baseline（`items` + archived + pinned） | 原生不加载 Web 也能开 WS；无 unary `workspace/list`（只有 follow stream） |
| 会话列表（标题/目录/时间/运行态） | **HTTP `session/list`** `{"_request":{}}`（+ `session/control` 实时投影） | 标题在 `items[].projections.values.title`；目录 `cwd`；运行态 `running`/`agentAvailable` |
| 当前会话内容 | **WS `session/follow`**（snapshot + events + 可选 assistant-stream），补页 `session/events` | |
| 会话运行状态/审批提示 | `session/state` / `session/observeState` / `session/wait`（`pendingInput`） | |
| 设置（P1，非 P0 首屏必需） | HTTP `settings/describe`（无参）、`models/catalog`（无参） | 若原生只做 P0 会话，可暂不读 settings；Web 的 settings UI 数据也来自这些 RPC |
| 可选：agent 预置/命令/技能 | `agentPresets/list`、`commands/list`、`skills/list`（P1） | 新建会话默认 preset 由 Host 配置；实测 `session/create` 返回 `agentPreset:"standard"`（无须先读列表即可建会话） |
| （不需要）`__DSH_BOOT__`、`__DSH_REMOTE_ACCESS__`、主题注入、客户端插件 bundle `/plugins/*` | — | 仅 Web UI 插件系统用 |

**读取路径是独立于 Web 页面的**：`/api/*` 的 handler 只挂在 Connection/Gateway，不经过 frontend-static fallback；`/api/remote.mux` 是 webserver upgrade 路由，也与首页无关。**可以不 GET `/` 直接 POST `/api/session/list` 与开 WS**——wire 实测正是全程未渲染 Web 页面（`04-mux.json` 用 node:http upgrade + 手写 RFC6455，`transport.client: "tools/native-probe/lib/ws.mjs — node:http upgrade + hand-rolled RFC6455 frames"`），且 `POST /api/session/list`、`session/create`、`session/prompt`、WS control/follow 全部成功。`HEAD /` 只是可选探活（实测 200/401）。

**“启动还缺什么？”逐项核对**：

| Web 启动期概念 | 原生 P0 是否需要 | 说明/来源 |
|---|---|---|
| Remote Cookie（`dsh-remote-*`） | **需要**（唯一凭据） | 由 P0-03 配对/安全存储取得；绑定 authority（scheme+host+port），**不同端口不可复用**（实测 `05-isolation.json`：`same-cookie-other-port-*` → 401；`cookieNameDependsOnAuthority:true`；`isolation-host-override-authority-cookie-rejected` → 401） |
| `peer` / `principal`（owner） | **不需要原生提供** | Host 由 Cookie 建立 Peer（owner）；原生只带 Cookie。`remoteAccess` 过滤在 Host 做；owner 恒可 |
| `clientId` | 仅 `$events` 转发流需要（P0 不用） | `$events` 的 `ready` 帧给每 WS 代次的 clientId，回复 `$events/result` 用（`stream-protocol.ts:35-40,88-139`） |
| 连接代次 `generation` | **原生自己实现**（本地状态） | Web 的 `ConnectionController` 代次/重连是客户端设计（`recovery-config.ts`），不是服务端概念；服务端 `$events` 每 socket 一个代次 |
| `__DSH_REMOTE_ACCESS__` 快照 | **不需要**（owner） | Web 首屏用于在 `remoteAccess/follow` 到达前渲染禁止态；owner 下恒 `{type:'baseline',owner:true}`（`remote-access/src/types.ts:138-142`） |
| `__DSH_BOOT__` 插件/配置图 | **不需要** | 仅 Web 客户端插件系统需要；原生 SDK 直接调 Remote 方法 |
| `__DSH_BOOT_READY__` / `#root` / `__DSH_TRANSPORT__` | **不需要** | Web 入口 `dsh-web-frontend/src/main.ts` 用 |
| `remoteAccess/follow` 流 | **不需要**（owner 默认全允许） | 如需非 owner 才消费；P0 可跳过 |
| `$events` 转发流 | P0 **不需要**；P1 审批/提问需要 | 交互请求（approval question）经 `$events` waterfall；P0 只看 `state.pendingInput` 提示；P1 再实现（§2.9） |
| `settings/describe`、`models/catalog` | P0 不需要；P1 | 非 DOM HTTP 可获取；未在 wire 本轮实测 |
| 启动聚合接口 | **不存在** | 不存在“一个请求拿全首屏”的 Remote 方法（**已核源码 + 源码清单无此 endpoint**）；原生必须多路并行：`session/list`、`workspace/follow`、`session/control`、`session/follow`、`session/state`、`session/wait`（按需） |

### 7.3 缺口/限制

1. **没有“不加载 Web 的 session list/workspace 一次性 GET”之外的官方 SDK**：rc3 只发 Web 客户端 bundle 与生成 descriptor；原生客户端只能自己实现 HTTP/WS 合同（本文件就是为此）。**没有命令行的原生 remote API**——`dsh-headless` 是另一条 in-process/stdio 路径，不适用于远程原生（**未查**其细节，不属于 P0-02 范围）。
2. **`settings/describe` 等存在，但 native 的 P0 会话流不依赖它们**；如果原生要做设置/模型选择，直接照 `endpoints-summary.json` P1 调即可。
3. **`workspace/follow` 是唯一项目列表来源**（无 unary list）：原生必须能开 WS。仅做 HTTP 的降级方案不存在（**不支持** “只用 HTTP 拿项目”）；若 WS 不可用，只能展示 session/list 的 cwd 分组作为降级（需产品确认，非官方语义）。
4. **`session/list` 不含 workspace 映射与归档/置顶**：必须结合 `workspace/follow` 的 `sessionIds`/`archivedSessionIds`/`pinnedSessionIds`（§6.3）。
5. **Web 的 `__DSH_REMOTE_ACCESS__` 快照**对 owner 也是 `{type:'baseline',owner:true}`；原生 owner 无需读取；非 owner（liveshare）不适用于原生（**不支持**）。
6. **`remoteConnection/*`（创建登录邀请、决定配对）要求 owner**：新原生客户端若没有已批准 Cookie，需要先在电脑端 Web owner 上操作或走配对 HTTP 页面（`/pairing/request`、`/pairing/status`；不属于 P0-02 业务合同；P0-03 负责）。**实测**（`01-pairing.json`）：`POST /pairing/request` 200（ticket：`authority, code(8), expiresInMs:300000, id, pollIntervalMs:2000, secret(43), sourceIp`）；owner 侧 `POST /api/remoteConnection/pairingRequests`（200，`{requests:[...], pollIntervalMs:2000}`）与 `POST /api/remoteConnection/decidePairing`（args 顶层键 **`id`、`decision`**，不是 `request` 包装；返回 `"approved"`）；申请端 `POST /pairing/status` 200 `{status:"completed"}` + `Set-Cookie`。远程 Cookie 属性实测：`Max-Age=2592000, Path=/, Expires, HttpOnly, SameSite=Strict`（http 下无 Secure）；`valueShape: v2.<payload>.<hmac>`（长度 275，memory-only）。**这些 HTTP 路由/args 仅 wire 首测；P0-03 再细核。**
7. **Cookie 的 `deviceId`/`deviceKind:"unknown"`/`expiresAt`** 在签名 payload 内（`01-pairing.json` → `remoteCookie.payload`），原生**不要解析或信任**客户端解码值；只存原串。Cookie 有效期实测 `expiresAt - issuedAt ≈ 2,592,000,000 ms`（30 天）。
8. **`ws-origin-omitted` → 101**（实测 `04-mux.json`）：**Origin 可以省略**，但不带 Origin 不是建议；Host 栅栏仍然生效。带错 Origin/null → 403。原生若网络栈自动加 Origin，应保证与 authority 完全一致；若不能加，按 wire 实测可省略（需 P0-05 在设备上确认）。**`Sec-Fetch-Site`**：浏览器会带；原生不必带；带了 `cross-site` 会被 403。

### 7.4 启动顺序建议（P0-06）

1. 载入凭据（该 origin 的 `dsh-remote-*`）；可选 `HEAD /` 验证（200）。
2. 开一条 `/api/remote.mux`；`open workspace/follow`（`{args:{}}`）等 `baseline`；`open session/control`（`{args:{}}`）等 `baseline`（可选）。
3. `POST session/list`（`_request:{}`）拿 items；并行可 `session/state`/`session/follow` 打开当前会话。
4. 进入会话：`open session/follow`（`activate:true, assistantStream:true`，或被动不带 activate）→ 消费 `snapshot` → `event`/`assistant-stream`。
5. 发送：`session/prompt`（UUID requestId，`mode:'queue'|'steer'`，`content:[{type:'text',text}]`，`clientTimeZone`）；等待 `user/message(source.rpcId=requestId)` 与后续事件。
6. 停止：`session/cancel`；用 `session/state`/`turn/end` 验证。
7. 断线：重开 WS + 重开所有需要流的 `open` + 用新 `snapshot` 全量替换；不重放旧帧。

---

## 8. Web 调用点 → 生成 descriptor → Gateway → Host 实现（证据链）

> 所有行号均为 `dsh-api-session-controller/src/client/*` 或对应包 `src/`。`ctx.remote.*` 是由 `dsh-api-gateway/src/client/index.ts` 安装的命名空间（`ClientRemote`；`RemoteNamespaceService` 通过 `ctx.remote.session.xxx(...)` 转发到 `prepareInvocation` + `connection.rpc.call`/`streams.open`）。

### 8.1 `session/list`
1. Web UI 列表刷新：`dsh-api-session-controller/src/client/sessions/manager.ts:395-459` `refreshList()` → `this.remote.session.list({})`（`:405`）。空对象 `{}` 作为位置参数 → `prepareInvocation` 把它绑到 descriptor 唯一的参数 wire **`_request`**（`gateway/src/client/index.ts:501-547`，尤其 `540`）→ `args = {_request:{}}`。
2. `invoke()`：`connection.rpc.call('/api','session/list',{args:prepared.args},signal)`（`gateway/src/client/index.ts:446-476`，`460`）。
3. `createWebConnectionRpc.call`：构造 `{type:'client-request',rpcId:randomUUID(),method:'session/list',payload:{args:{_request:{}}}}` → `fetch('api/session/list',{method:'POST',headers:{'content-type':'application/json'},body,signal})`（`dsh-client-connection/src/client/rpc.ts:31-67`）。
4. Host：webserver `authorize`（Host/Origin → Cookie）→ prefix `/api` route（`dsh-client-connection/src/index.ts:124-134`）→ `bridge`（`http-bridge.ts:37-135`）→ `createSharedFetchHandler` 匹配 interceptor（`rpc-host.ts:151-166`）→ `rpcFetchHandler` 校验 envelope/method（`rpc-host.ts:237-281`）→ `gateway.dispatchRpc`（`gateway/src/index.ts:468-500`）→ `invokeRpc`→`prepareInvocation`（`770-853`）：`assertExactArguments`（`1607-1633`）→ `validateArguments`（`1642-1655`）→（非 owner 才 access）→ `resolveParameter` → 调 `SessionController.list`（`index.ts:213-217`）→ `ApiSessionList.list`（`list.ts:110-143`）→ `remoteAccess.allows` 过滤（`index.ts:216`）→ `encodeRpcResult`→`fullResponse`（`rpc-host.ts:309-326`）。

### 8.2 `session/follow`
1. Web 会话打开：`dsh-api-session-controller/src/client/transport.ts:205-289` `follow(request,signal)` → `for await (const frame of this.remote.session.follow({address, activate:true, assistantStream:true, ...repairRequest(request)}, signal))`（`:213-218`）。
2. `gateway/src/client/index.ts:479-499` `invokeStream` → `{args: prepared.args}`（`:492-497`）→ `openRemoteStream`（`:235-248`）→ `RemoteStreamMuxClient.open(endpoint,payload,signal,uplink)`（`stream-client.ts:153-198`）。
3. WS：`send(socket,{type:'open',streamId:randomUUID(),endpoint:'session/follow',payload:{args:{request:{...}}}})`（`stream-client.ts:160-173`）；响应 `item/error/end` 处理（`:176-188,360-385`）。
4. Host：WS upgrade（`webserver:719-743` → Gateway route `gateway/index.ts:279-286` → `stream-server.ts:98-118`）→ `RemoteStreamMuxConnection.receive`→`openStream`（`stream-server.ts:228-277`）→ `pump`（`279-326`）→ `openWireStream`（`gateway/index.ts:502-519`）→ `remoteRequest`（`1238-1260`）→ `openStream`（`438-466`）→ `prepareInvocation`（`770-853`）→ `SessionController.follow`（`index.ts:423-426`）→ `WebController.follow`（`web/controller.ts:32-77`）→ `HistoryController.usingObservation`（`history/controller.ts:169-197`）→ `SessionQuery.observeSession`（被动观察，`projection:true`）→ snapshot + `EventListener`/`AssistantStreamListener` 事件。

### 8.3 `session/control`
`transport.ts:124` `open: signal => remote.session.control(signal)` → `invokeStream`（descriptor 无参数 → `args={}`）→ WS `open {"args":{}}` → `gateway/index.ts:444-462` `SessionController.control(signal)` → `controlState.control`（`control.ts:42-53`）→ 首帧 baseline + 增量。

### 8.4 `session/prompt`（composer 发送）
1. UI 发送：`dsh-client-ui-conversation/src/client/service.ts:214-217` `send(text)` → `session.prompt([{type:'text',text}], 'queue')`；带附件/完整提交走 `sendSession`（`:239-320`）：`const submission = session.beginSubmission({...})`、`acceptance.promise`、`Promise.race([session.prompt(content, mode, signal, submission.requestId), acceptance.promise])`（`:288-314`）。
2. `dsh-api-session-controller/src/client/sessions/session.ts:271-313` `prompt(content, mode, signal, requestId)` → `this.remote.session.prompt({requestId: requestId ?? randomUUID(), sessionId, mode, content, clientTimeZone: resolvedClientTimeZone()}, signal)`（`:285-291`）→ 同一个 `invoke()` 路径 → `SessionController.prompt`（`index.ts:281-306`）→ `commands.prompt`（`commands.ts:346-...`）→ `hasPromptRequest`/`agent.followup`/`agent.steer` → `{accepted:true}`。

### 8.5 `session/events` / `session/page`
`transport.ts:270-276` `this.remote.session.page({address: this.address, throughSeq, ...request}, signal)`（Web 翻页仍用 `page` 别名；`transport.ts:255-276`）→ 同一 `historyController.events`；原生新代码用 `session/events`（`index.ts:356-359`）。

### 8.6 workspace/follow 与项目
`dsh-api-workspace-controller/src/client/index.ts:48-61` `apply` 创建 `ClientWorkspaceModel` 与 `createWorkspaceStateStream`；`:79-98` `remote.$stream<WorkspaceFollowFrame>({..., open: signal => remote.workspace.follow(signal), ...})` → WS open `{"args":{}}` → `WorkspaceController.follow`（`src/index.ts:222-277`）→ `WorkspaceFeed.follow`（`feed.ts:89-...`）→ baseline + increments。UI：`dsh-client-ui-workspace/src/client/index.ts:399-414`（`workspaces.create/rename/delete/insertBefore` 命令）→ `dsh-api-workspace-controller/src/client/service.ts:139-199`（各方法 → `this.remote.workspace.*`）。

### 8.7 其它
- `session/state`：`transport.ts:...`/`session.ts` 的使用；`session/observeState` 由 `transport.ts` 控制流之外的状态层使用（`api-session-controller/src/client` 里搜 `observeState`）——静态已核 Host 端；客户端调用点 P1 未逐一列。
- `session/create`：`manager.ts:500-510` `this.remote.session.create(payload)`。
- `session/search`：`manager.ts:470-480`。
- `session/selectModel`：`dsh-client-ui-model-selection/src/client/service.ts:80`。

---

## 9. 全量远程端点清单与摘要

**生成方式**：对安装包快照里全部 `*/lib/typert.remote-client.js` 做静态解析（不运行 z、不联网），得到 **328 个端点、52 个包、57 个 namespace、284 unary / 44 stream**（`artifacts/native/P0-02/static/endpoints-summary.json`，**149,541 B**，0 解析失败）。每条含：`endpoint, pkg, service, mode, cancellation?, priority, args[{wire, required, source?, type, lookup?, shape?}], result{type, brief?(P0/P1), schemaError?}, source`（`sourceLocation` 生成于 Host 源文件行）。

- 完整 schema：`node artifacts/native/P0-02/static/extract-endpoints.cjs --full <path>`（默认写 `%TEMP%\dsh-p0-02-endpoints-full.json`；1.6 MB，不入库）。
- 错误码：`error-codes-summary.json`（129 codes，18,436 B）。
- 优先级规则（写入 JSON `meta.priorityPolicy`）：
  - **P0（12）**：`session/list`、`session/events`、`session/page`（deprecated 别名）、`session/follow`、`session/state`、`session/observeState`、`session/control`、`session/create`、`session/prompt`、`session/cancel`、`session/wait`、`workspace/follow`。
  - **P1（70）**：§5 项目树/会话列表相邻能力与首屏数据（`workspace/*` 其余、`session/{search,rename,fork,selectModel,updateQueue,attachment,projections,observeProjections,observeEvent}`、`workspaceFiles/*`、`settings/describe`、`models/catalog`、`remoteAccess/follow`、`agentPresets/*`、`commands/*`、`skills/list`、`userQuestions/*`、`subagents/*`、`fileUploads/upload`、`directoryPicker/*`、`fileReferences/list`、`sessionStatus/*`、`sessionAutoResume/*`、`messageFeedback/*`、`permissionPresets/*`、`remoteConnection/*`、`sessionFeedback/record`、`sessionReferenceResolver/candidates` 等）。
  - **other（246）**：`forgePanel`(65)、`liveshareShares`(16)、`officePreview`(16)、`cuaAccess`(15)、`pluginManager`(15)、`account`(12)、`dynamicCordisRunner`(12)、`terminal`(10)、`schedule`(9)、`goals`(7)、`connectors`(6)、`speech`(6)、`readAloud`(5)、`deviceHub`(5)、`appCast`(3)、`connectorAccounts`(3)、`credentials`(3)、`desktopFiles`(3)、`job`(3)、`llm`(3)、`mcpManager`(3)… 等 P2+ / 插件 / 实验能力。**不调用未审计的 other 端点**。

### 9.1 P0 端点总表（args 键 + 模式 + 结果类型）

| 端点 | 模式 | args wire（必填全部） | 结果类型 | Host 源行 |
|---|---|---|---|---|
| `session/list` | unary | `_request: {cursor?: string}` | `SessionListValue` `{items}` | `session-controller/src/index.ts:214` |
| `session/events` | unary | `request: SessionPageRequest` | `SessionEventsPage` `{cursor,records,hasMore}` | `:357` |
| `session/page`（deprecated） | unary | `request: SessionPageRequest` | 同上 | `:346` |
| `session/follow` | stream | `request: SessionFollowRequest` | `SessionFollowFrame` | `:424` |
| `session/state` | unary | `request: {sessionId}` | `SessionState` | `:390` |
| `session/observeState` | stream | `request: {sessionId}` | `SessionState` | `:401` |
| `session/control` | stream | （无；`args:{}`） | `SessionControlFrame` | `:445` |
| `session/create` | unary | `request: SessionCreateRequest` | `SessionCreateValue` | `:239` |
| `session/prompt` | unary | `request: SessionPromptRequest` | `SessionPromptValue` | `:282` |
| `session/cancel` | unary | `request: {sessionId}` | `SessionCancelValue` | `:334` |
| `session/wait` | unary | `request: SessionWaitRequest` | `SessionWaitValue` | `:412` |
| `workspace/follow` | stream | （无；`args:{}`） | `WorkspaceFollowFrame` | `workspace-controller/src/index.ts:222` |

> 完整 `shape`（紧凑类型文本）见 `endpoints-summary.json` 的 `args[].shape`；`result.brief` 只对 P0/P1 保留。

### 9.2 常见 namespace 分布（来自 `byNamespace`）

`forgePanel:65 session:20 liveshareShares:16 officePreview:16 cuaAccess:15 pluginManager:15 account:12 dynamicCordisRunner:12 workspace:12 terminal:10 schedule:9 goals:7 connectors:6 remoteConnection:6 speech:6 workspaceFiles:6 deviceHub:5 readAloud:5 settings:5 agentPresets:4 execHostOption:4 pluginMarket:4 userQuestions:4 appCast:3 connectorAccounts:3 credentials:3 desktopFiles:3 directoryPicker:3 job:3 llm:3 mcpManager:3 messageFeedback:3 productAnalytics:3 subagents:3 commands:2 cotTranslation:2 frameForwarding:2 models:2 officeKit:2 permissionPresets:2 sessionAutoResume:2 sessionStatus:2 actionCards:1 agentTeams:1 deepseekChatImport:1 fileReferences:1 fileUploads:1 pluginEvents:1 pluginInventory:1 pluginRecommendations:1 pluginRegistryProbe:1 remoteAccess:1 sessionFeedback:1 sessionReferenceResolver:1 skills:1 toolResults:1 web:1`

### 9.3 P1 端点（70）按 namespace

`workspace`：create/rename/delete/insertBefore/initializeDefault/archiveSession/unarchiveSession/archiveAllSessions/pinSession/unpinSession/insertSessionBefore（`workspace/follow` 是 P0）。
`session`：search/rename/fork/selectModel/updateQueue/attachment/projections/observeProjections/observeEvent。
`workspaceFiles`：list/stat/read/readBytes/search/changes（args 是位置名 `workspaceFileScopeId,path,...`，**没有 `request` 包装**；`path` 相对会话工作区）。
`settings`：describe/mutate/replace/update/openSettingsDocument（args 是 `ns,patch/ops,expectedRevision?`；`describe` 无参）。
`models`：catalog、initializeDefaultModel（无参）。
`remoteAccess/follow`（stream，无参）；`remoteConnection/{status,create,loginUrl,pairingRequests,decidePairing,cancel}`（owner-only）；`userQuestions/{answer,attachWait,holdTimeout,watchTimeout}`；`subagents/{prompt,selectModelByUser,interruptByUser}`；`commands/{list,execute}`；`fileUploads/upload`；`sessionStatus/{follow,mark}`；`sessionAutoResume/{watch,decide}`；`messageFeedback/{list,put,delete}`；`permissionPresets/{catalog,set}`；`skills/list`；`directoryPicker/{list,pick,createDirectory}`；`agentPresets/{list,read,composed,select}`；`fileReferences/list`；`sessionReferenceResolver/candidates`；`sessionFeedback/record`。

---

## 10. 错误码分区速查

完整 129 个见 `artifacts/native/P0-02/static/error-codes-summary.json`（每条带声明位置）。P0 常用：

**Gateway（`dsh-api-gateway/src/remote-error-codes.ts:17-37` + `dsh-typert-protocol/src/types.ts:103-110`）**
`gateway/bad-request`（owner 业务校验；`details.issues?`）、`gateway/cancelled`（{}）、`gateway/internal`（{}）、`gateway/arguments-invalid`（`{endpoint, field?}`）、`gateway/input-invalid`（`{endpoint,field}`）、`gateway/invocation-unavailable`、`gateway/signature-invalid`、`gateway/definition-unavailable`、`gateway/ambiguous-endpoint`、`gateway/method-unavailable`、`gateway/service-unavailable`、`gateway/provider-mismatch`、`gateway/binding-invalid`、`gateway/result-invalid`、`gateway/peer-disposed`、`gateway/protocol`、`gateway/uplink-overflow`、`gateway/context-*`、`gateway/lookup-*`、`gateway/interactions-forbidden`。
**Session（§4.12）**：`session/not-found`、`session/agent-busy`、`session/conflict`、`session/writer-held`、`session/workspace-attach-failed`、`session/projections-unavailable`、`session/invalid-time-zone`、`session/attachment-invalid`、`session/queue-item-not-found`、`session/steer-unavailable`、`session/title-invalid`、`session/fork-unavailable`、`session/migration-required`、`session/model-unavailable`、`session/observation-ended`、`session/wait-timeout`。
**Workspace**：`workspace/not-found`、`workspace/invalid-path`、`workspace/name-conflict`、`workspace/session-active`、`workspace/sessions-active`、`workspace/move-invalid`；`workspace-file/*`（not-found/outside-workspace/too-large/…）。
**其它**：`remote-access/denied`（`{action,reason}`）、`remote-connection/owner-required`、`remote-connection/unavailable`、`remote-connection/disposed`、`remote-connection/token-unavailable`、`remote-connection/url-too-long`；`subagent/*`（10）；`directory-picker/*`；`settings/*`；`models/*`；`agent-preset/*`；`session-status/*`。

**客户端映射规则**：HTTP 非 2xx → 传输层错误（不能读 envelope；原生应区分 401/403/404/413/415/500 并给不同 UI/重试策略）；HTTP 200 且 `result.ok=false` → 用 `error.code` 做业务分支（不要只展示 message）；`error.details` 是对象（`{}` 可能为空）。

### 10.1 实测错误文案（wire 原样摘录；`message` 仅供调试/日志，不要做字符串匹配）

| code | 实测 message（截断） | details | 证据 |
|---|---|---|---|
| `gateway/arguments-invalid` | `typert gateway: session/list: args fields do not match the descriptor: missing "_request"` | `{"endpoint":"session/list"}` | `02-http-boundary.json` → `session-list-missing-args` |
| `gateway/arguments-invalid` | `... missing "_request"; unexpected "request"` | `{"endpoint":"session/list"}` | 同上 `session-list-wrong-args-key` |
| `gateway/arguments-invalid` | `typert gateway: session/follow: args fields do not match the descriptor: missing "request"` | `{"endpoint":"session/follow"}` | `04-mux.json` → `protocol.followPayloadErrors.payloadArgsEmpty`（error 帧） |
| `gateway/bad-request` | `method "session/create" does not match endpoint "session/list"` | `{"issues":[]}` | `02-http-boundary.json` → `rpc-envelope-method-mismatch` |
| `gateway/bad-request` | `invalid client-request message` | `{"issues":[{"code":"invalid_value","values":["client-request"],"path":["type"],"message":"..."}]}` | 同上 `rpc-bad-envelope-missing-type` |
| `gateway/input-invalid` | `typert gateway: session/events: wire field "request" failed boundary validation` | `{"endpoint":"session/events","field":"request"}` | 同上 `rpc-missing-required-field` |
| `gateway/internal` | `Remote payload must contain exactly one plain-object args field` | `{}` | 同上 `rpc-payload-missing-args`；`04-mux.json` → `protocol.followPayloadErrors.payloadEmpty` |
| `gateway/invocation-unavailable` | `typert gateway: session/doesNotExist: no active Remote method exports this endpoint` | `{"endpoint":"session/doesNotExist"}` | `04-mux.json` → `protocol.unknownEndpoint.errorFrame` |
| `gateway/signature-invalid` | `typert gateway: session/follow: stream Remote methods must be opened through the stream carrier` | `{"endpoint":"session/follow"}` | `02-http-boundary.json` → `http-stream-method-via-post`；`04-mux.json` → `protocol.streamMethodViaHttp` |
| `gateway/signature-invalid` | `typert gateway: session/list: unary Remote methods cannot be opened through the stream carrier` | `{"endpoint":"session/list"}` | `04-mux.json` → `protocol.nonStreamViaMux` |
| `gateway/uplink-overflow` | `api gateway: Remote stream uplink exceeded 262144 buffered bytes` | `{"endpoint":"session/control"}` | `04-mux.json` → `protocol.uplinkOverflow`；`frame-error-uplink-overflow.json` |
| `gateway/protocol` | `api gateway: Remote stream uplink item after end` | `{"endpoint":"session/control"}` | `04-mux.json` → `protocol.itemAfterEnd`；`frame-error-item-after-end.json` |
| HTTP 401 text | `unauthorized` | — | `02-http-boundary.json` → `rpc-no-cookie` |
| HTTP 403 text | `forbidden` | — | 同上 `rpc-foreign-origin`、`rpc-origin-null`、`rpc-sec-fetch-site-cross-site` |
| HTTP 415 text | `content type must be application/json` | — | 同上 `rpc-text-plain` |
| HTTP 400 text | `body is not JSON` | — | 同上 `rpc-bad-json` |
| HTTP 404 text | `not found` | — | 同上 `rpc-unknown-endpoint`、`rpc-unknown-namespace`、`rpc-get-on-api-endpoint`、`rpc-options-on-api-endpoint` |

> 实测格式观察：`rpc-no-cookie` 的 401 响应 `contentType: ""`（响应头未记录 content-type）但 body 文本 `unauthorized`；415/400/404 为 `text/plain;charset=UTF-8`；403 响应 body `forbidden`。`result.error.details` 对 `arguments-invalid` 是 `{endpoint}`（缺 `field` 时省略），对 `input-invalid` 是 `{endpoint, field}`。

---

## 11. 争议与裁决（静态预测 vs wire 实测）

> 裁决规则：**同一事实有线上样本时以实测为准**；若实测与源码看似矛盾，先核对实测请求是否满足源码前提（Cookie/Origin/envelope/args 键/端点是否 claimed/版本），把“环境差异”与“合同差异”分开记录；不把未复现的测例当结论。
> **实测批次（两批；第二批为最终定稿依据）**：wire-prober，2026-12-17（+08:00）。**第一批** 21:53:46–21:54:17（`startedAt 2026-12-17T13:53:46.369Z` / `finishedAt 13:54:16.999Z`）：79 checks、72 pass、6 info、**1 fail = `ws-deflate-negotiation`**（探针在协商 deflate 后自写的 zlib inflate 报 `Z_BUF_ERROR` / `inflatedFrames:0`，即**探针解压实现失败**，不是服务端拒服/合同失败；该次已证实服务端返回 `permessage-deflate` 并发 RSV1 压缩帧）。**第二批（本文定稿依据）** 21:56:29–21:57:07（`startedAt 2026-12-17T13:56:29.910Z` / `finishedAt 13:57:07.170Z`）：**82 checks、76 pass、6 info、0 fail**；`ws-deflate-negotiation` 修复后 **pass**（`responseExtensions=permessage-deflate compressedFrames=1 inflatedFrames=1 decoded=true`；`04-mux.json` → `protocol.deflateNegotiation`）。
> **两批公共环境**：官方 Windows Desktop 安装 0.3.0-rc.3，profile web；Node v24.15.0；主实例 **`http://2.0.1.3:3083`**（请求 3082 被占，`portFallback:true`；第二实例 3084）；隔离 `DSH_HOME`（`meta.isolatedHome:"<HOME>"`；`<HOME_ISOLATION>` 用于 3084）；工作区 `<WORKSPACE>`；prompt 文本 `DSH-NATIVE-PROBE-P0-02 fixed test message (isolated runtime)`；角色 owner（仅官方配对取得凭据）。**不含** 3081/3082 的初版 e2e 记录（那是另一条线；本文不引用）。
> **引用约定**：引用“实测通过”时以**第二批** `run-summary.json` 的 `checks[id=…].status:"pass"` 与落盘证据文件为准（§11.1 每行给出证据文件/JSON path 或 check id）；`ws-deflate-negotiation` 按“首批 fail（探针缺陷）→ 第二批 pass”保留历史；6 项 info 只作观察、不计 pass/fail。

### 11.1 对账表（全部逐条有证据）

| # | 静态预测（本文先前结论） | wire 实测（证据文件/键） | 裁决 |
|---|---|---|---|
| 1 | `session/list` 的 args 键是 `_request` 且必填 | `02-http-boundary.json` → `exchanges[id=session-list-valid]`：`{"args":{"_request":{}}}` → 200 ok=true `value:{items:[]}` | ✅ **已实测**（判为 pass：`session-list-valid-args`） |
| 2 | `{"args":{}}` → `gateway/arguments-invalid` 缺 `_request` | 同文件 `session-list-missing-args`：200 ok=false，code `gateway/arguments-invalid`，message `... missing "_request"`，`details:{endpoint:"session/list"}` | ✅ **已实测**（`session-list-missing-args-business-error`） |
| 3 | `{"args":{"request":{}}}` → 同码 + unexpected `request` | 同文件 `session-list-wrong-args-key`：message `... missing "_request"; unexpected "request"` | ✅ **已实测**（`session-list-wrong-args-key-business-error`） |
| 4 | `cursor` 被忽略；`_request:{cursor:"x"}` 仍 ok；响应无 nextCursor | `03-session-http.json` → `cursorIgnored.sameItems=true`；`http/12 session-list-cursor-after-create` ok；`listAfterCreate` keys 无 nextCursor/hasMore；`run-summary.json` `session-list-cursor-ignored` pass | ✅ **已实测**（空列表时 cursor 也 accepted：`02` → `session-list-cursor-accepted-before-create`） |
| 5 | `session/control` 无参数；首帧 `{type:'baseline',value:{projections:{...}}}` | `04-mux.json` → `main.control.openFrame/firstFrame`；`frame-session-control-baseline.json`（非空，asOfSeq 2）；空 home 首帧 `{projections:{}}` 来自最早手动探针回报（**未落盘于 run-summary；以落盘非空 baseline 为准**） | ✅ **已实测**（`ws-control-baseline-item` pass） |
| 6 | `session/control` 后续 `projection` 帧 `{sessionId,seq,changes:[{key,val}]}`；`val` 完整新值 | `frame-session-control-projection.json`（`inbox` 完整值含 `next-turn` 数组）；`04-mux.json` → `main.controlProjections.count=14`，timeline 每个 projection 带 `changedKeys` | ✅ **已实测**（`ws-control-projection` 13 帧 + baseline） |
| 7 | `session/follow` 首帧 `snapshot`，键 `header,cursor,records,hasMore,projections`(+`assistantStream`)；`header.version=4` | `04-mux.json` → `main.follow.firstFrameKeys` 实测 7 键（含 assistantStream）；`firstFrame`（`frame-session-follow-snapshot.json`）：header `{version:4,id,createdAt,cwd,isSeeded,agentPreset}`、`cursor:2`、`records:3`、`hasMore:false`、`projections:{asOfSeq:2,values:{...}}`、`assistantStream:{revision:0}`；`headerKeys` 实测 6 键 | ✅ **已实测**（`ws-follow-snapshot-item` pass） |
| 8 | follow 后续 event 帧 `{type:'event',event}`，seq 紧接快照 cursor；assistant-stream 帧 `start` | `04-mux.json` → `main.timeline`（snapshot cursor2 → event seq3,4,…）；`main.follow2AfterCancel.events`（16 条，seq 3..18；eventKeys=`data,seq,time,type`）；`frame-session-follow-event.json`、`frame-session-follow-user-message.json`；`frame-session-follow-assistant-stream.json`（start：`attemptId:"session-...:1", revision:1, turn:1, step:1, startedAfterSeq:13`）；**assistant-stream 实测 3 帧**：start@483ms(211B)、chunk@491ms(518B)、end@493ms(252B)（`04-mux.json` → `main.timeline`；`main.follow2AfterCancel.assistantStreamFrameCount=3`；仅 start 完整帧落盘 `frame-session-follow-assistant-stream.json`，chunk/end 的 value 未落盘）；`run-summary.json`: `ws-follow-event-user-message`、`ws-concurrent-other-stream-continues`（16）pass | ✅ **已实测**（event/user-message/assistant-stream start 全文；chunk/end 仅存在/类型/时间/字节数；payload 字段按源码） |
| 9 | 双 follow 并发；cancel 一个流：该流 0 帧（无 error/end）、另一流继续；物理连接不受影响 | `04-mux.json` → `main.concurrentStreams`：`follow1CancelledAtMs:43, follow1MessagesAfterCancel:0, follow2ItemsAfterCancelMs:[…16 items], otherStreamContinuesAfterCancel:true`；`run-summary.json` → `ws-cancel-one-stream-silent`、`ws-concurrent-other-stream-continues` pass | ✅ **已实测** |
| 10 | 同一 WS 上同时开 control + follow；快照在 29/31 ms 到达；首帧 baseline 先于 follow 快照 | `04-mux.json` → `main.timeline`（control baseline t=4ms；两个 follow open t=27ms；snapshots t=29/31ms；cancel t=43ms；HTTP prompt 发送于 t=403ms；prompt 后 event/control projection 交错）；`concurrentStreams.streams=[control-1,follow-1,follow-2]` | ✅ **已实测**（`ws-follow-two-streams-snapshot`） |
| 11 | 服务端 Ping 间隔 2000 ms；自动 Pong 正常；连续 2 次无活动 terminate；无 close 帧 | `04-mux.json` → `main.heartbeat`：pings t=2014/4026、间隔 2012ms、pongs=2；`protocol.noPong`（第二批）：pings t=265/2268、`closedAfterMs:4271`、`serverCloseFrame:null`（TCP 断开，无 close 帧；第一批为 pings 1813/3813、closedAfterMs 5819——全局心跳 tick 相位不同，均 2 tick 后 terminate）；`run-summary.json`：`ws-heartbeat-ping-pong` pass、`ws-no-pong-heartbeat-termination` pass；另 **健康连接 >10s 无应用帧仍存活**：5 ping（t=277,2281,4286,6296,8308）/5 pong、连接保持 open（`04-mux.json` → `protocol.idleSurvival`；`ws-idle-survival-10s-auto-pong` pass）。**关闭由服务端 terminate（无 close 帧）；约 4–6s 取决于相位** | ✅ **已实测** |
| 12 | 二进制帧 → close 1003 `text messages required`；非法 JSON / 重复 open streamId → close 1008 `invalid Remote stream request` | `04-mux.json` → `protocol.binaryFrame`（code 1003, reason 精确）、`protocol.invalidJsonText`（1008）、`protocol.duplicateOpen`（1008）；`run-summary.json` 对应 3 项 pass | ✅ **已实测** |
| 13 | 未知 endpoint → error 帧 `gateway/invocation-unavailable`；空 payload → `gateway/internal`；`{"args":{}}` → `gateway/arguments-invalid`；unary 走 mux → `gateway/signature-invalid`；stream 走 HTTP → `gateway/signature-invalid` | `04-mux.json` → `protocol.unknownEndpoint`、`followPayloadErrors`、`nonStreamViaMux`、`streamMethodViaHttp`；`frame-error-unknown-endpoint.json`、`frame-error-open-payload-empty.json`、`frame-error-follow-missing-request.json`、`frame-error-nonstream-via-mux.json`；`run-summary.json` 6 项相关 pass | ✅ **已实测** |
| 14 | 流错误后物理连接仍活 | `04-mux.json` → `protocol.unknownEndpoint.validStreamAfterError`（后续 `control` 流成功 baseline）；`run-summary.json` `ws-connection-survives-stream-error` pass | ✅ **已实测** |
| 15 | uplink 溢出 → error `gateway/uplink-overflow`；`end` 后 item → `gateway/protocol` | `04-mux.json` → `protocol.uplinkOverflow`（6×50062B=300372 > 262144；error 帧 message 含 262144；connectionStillOpen:true）；`protocol.itemAfterEnd`；`frame-error-uplink-overflow.json`、`frame-error-item-after-end.json`；`run-summary.json` 2 项 pass | ✅ **已实测**（且证明 `session/control` 的上行 inbox 会被计数） |
| 16 | 自然结束发 `{type:'end',streamId}`（无 value） | `04-mux.json` → `protocol.naturalEnd`：`userQuestions/watchTimeout` 流自然结束 → `end` 帧；`frame-stream-end.json`；`run-summary.json` `ws-server-end-frame` pass | ✅ **已实测** |
| 17 | WS 升级失败（无 Cookie 401 / 错 Origin 403）在 101 前返回原始 HTTP 文本 | `04-mux.json` → `protocol.rejections`：`ws-no-cookie` 401 body `unauthorized`（headers `connection:close, cache-control:no-store, content-type:text/plain; charset=utf-8, content-length:12`）；`ws-wrong-origin-other-port` 403 `forbidden`；`ws-origin-null` 403；`ws-cross-site-fetch-metadata` 403；`ws-wrong-cookie-value` 401；`run-summary.json` `ws-no-cookie-401`、`ws-wrong-origin-403` pass | ✅ **已实测** |
| 18 | 省略 Origin 仍可升级（Host 栅栏仍生效） | `04-mux.json` → `protocol.originOmitted`：`kind:"upgraded",status:101`；`run-summary.json` `ws-origin-omitted-behavior` info | ✅ **已实测**（info：协议事实，不建议省略） |
| 19 | 带 `permessage-deflate` 请求时服务端协商压缩；≥1024 字符文本才压缩；不请求则不协商、纯文本未压缩 | **第二批（最终）**：`04-mux.json` → `protocol.deflateNegotiation`：offered `permessage-deflate; client_max_window_bits` → 101 响应 `sec-websocket-extensions: permessage-deflate`、`negotiated:true`、`compressedFrames:1`（1662B RSV1 压缩帧 `deflate-control`）、`inflatedFrames:1`、`baselineDecoded:true`；`run-summary.json` `ws-deflate-negotiation` **pass**（detail `responseExtensions=permessage-deflate compressedFrames=1 inflatedFrames=1 decoded=true`）；`frame-session-control-baseline-deflate-negotiated.json` 为解压后的 baseline；未提供扩展的握手 → 101 无 extensions、`transport.deflateNegotiated:false`、所有帧未压缩且解析成功。**历史**：第一批（21:54）同一 check fail（探针 zlib inflate `Z_BUF_ERROR`、`inflatedFrames:0`），修复探针后 21:57 通过（非服务端变化） | ✅ **已实测**（deflate 协商+解压通过；不请求路径亦通过）。HarmonyOS 端是否自动提议/能否解压 → P0-05 必测 |
| 20 | `HEAD /` 带 Cookie 200、无 Cookie 401；GET / 无 Cookie 401 | `02-http-boundary.json` → `head-root-with-cookie`（200 text/html）、`head-root-no-cookie`（401 text/html，空 body）、`get-root-no-cookie`（401，返回 HTML 未授权页）；`run-summary.json` 对应 3 项 pass | ✅ **已实测** |
| 21 | HTTP 错误矩阵：401/403(x3)/415/400/404(x4)/200+ok=false 等 | `02-http-boundary.json` 25 exchanges 全部对应静态预测（见 §11.3）；`run-summary.json` 对应 checks pass：`http-rpc-no-cookie-401`、`http-rpc-foreign-origin-403`、`http-rpc-origin-null-403`、`http-rpc-cross-site-403`、`http-auth-before-content-type`（401 先于 415）、`http-rpc-text-plain-415`、`http-rpc-bad-json-400`、`http-rpc-json-charset-accepted`、`http-rpc-unknown-endpoint-404`、`http-rpc-unknown-namespace-404`、`http-rpc-get-404`、`http-rpc-options-404`、`http-rpc-method-mismatch-business-error`、`http-rpc-bad-envelope-business-error`、`http-rpc-bad-envelope-no-rpcid-invalid-request`、`http-rpc-payload-missing-args-internal`、`http-rpc-missing-required-field-business-error`；`http-stream-method-business-error` pass | ✅ **已实测**（全 25 条见 §11.3 简表） |
| 22 | `session/events` 与 `session/page` 同实现、结果相等；空会话首屏 `{cursor:2,records:3,hasMore:false}`（3 条 setup 事件）；prompt 后 cursor 18、19 条 | `03-session-http.json` → `eventsBefore`（cursor 2, records 3, hasMore false）、`pagesEqualsEvents`/`pageBefore`、`eventsAfter`（cursor 18, recordCount 19, hasMore false, eventTypes 19 项）；`run-summary.json`: `session-events-empty-page-shape`、`session-page-alias-equals-events`、`session-events-contains-prompt`、`session-page-after-equals-events` pass | ✅ **已实测** |
| 23 | `session/state`：live 空闲 `queue:[]`、`active:true`、`running:false`、`pendingInput:[]`；cursor=seq-1（18） | `03-session-http.json` → `stateBefore.value`（cursor2）、`stateAfter.value`（cursor18）、`idleCancel` 后仍同；`run-summary.json` `session-state-shape`、`session-state-after-prompt` pass | ✅ **已实测** |
| 24 | `session/create` 返回 `{sessionId, agentPreset?}`；之后列表有该项（`agentAvailable:true`,`formatStatus:"current"`,`blank:true`,`cwd`、`projections.kind:"sequenced"`, title null）；`updatedAt` 在 prompt 后变 | `03-session-http.json` → `create.value`、`listAfterCreate.value.items[0]`、`listAfter.ordering`；`run-summary.json` `session-create`、`session-list-after-create` pass | ✅ **已实测** |
| 25 | `session/prompt` 回执 `{accepted:true}`；随后 `user/message` 带 `source.rpcId==requestId` 与 `clientTimeZone`；一轮失败 turn 以 `assistant/attempt` + `turn/end(reason.kind:"error")` 结束（无 API key）；**注意 4 条 user/message 中仅 1 条是用户亲笔** | `03-session-http.json` → `prompt.value`、`eventsAfter.userMessageRecord`（seq 8）、`eventsAfter.eventTypes`、`turnOutcome`；`run-summary.json` `session-prompt-accepted`、`ws-follow-event-user-message` pass | ✅ **已实测**（`mode:'queue'` 单次；幂等重发/steer 未测） |
| 26 | 空闲会话 `session/cancel` 仍 `{accepted:true}`，state 不变 | `03-session-http.json` → `idleCancel.value` `{accepted:true}`、`stateAfterIdleCancel`（cursor 18 不变）；`run-summary.json` `session-cancel-when-not-running`、`session-state-after-idle-cancel-readback` pass | ✅ **已实测** |
| 27 | `session/wait`：timeoutMs=1200 在失败 turn 结束后返回 `reason:"idle"`（state cursor18, output `{records:…,truncated}`） | `03-session-http.json` → `wait.value`（`reason:"idle"`，`state` 同 stateAfter，`output`）；`run-summary.json` `session-wait-shape` pass | ✅ **已实测**（仅 idle；timeout/input-required 未测） |
| 28 | 同主机不同端口 Cookie 隔离（Cookie 名 = base64url(sha256(authority))，值也绑定 authority） | `05-isolation.json` → `summary`（`cookieNameDependsOnAuthority:true`，`mainAuthority http://2.0.1.3:3083` vs `secondAuthority http://2.0.1.3:3084`，两 name 各 54 字符）；`calls`: same-cookie-other-port-head-root/session-list → 401；renamed-cookie → 401；tampered → 401；same-ip-other-origin-http → 403；host-header-other-authority-no-origin-cookie-main → 401；host-header-other-origin mismatch → 403；second-instance-no-cookie → 401；`run-summary.json` 对应 7 项 pass | ✅ **已实测** |
| 29 | `session/invalid-time-zone` / `session/agent-busy` / `session/not-found` / `session/conflict` / `workspace/not-found` 等业务错误及 `gateway/cancelled`、`session/wait-timeout` | wire 未触发（本轮无对应请求） | ⏳ **未实测**（仅源码） |
| 30 | `session` 幂等：同 requestId 重发不重复入队 | **第二批已实测**：`03-session-http.json` → `duplicateRequestId`：同 requestId、同文本、新 RPC rpcId 重发 → `{accepted:true}`；1.5 s 后 events 仍 `cursor:18 / 19 records`、带 prompt 文本的 user/message 仍 1 条（seq 8）、`turn/start` 仍 1 次、state cursor 仍 18；`run-summary.json` `session-prompt-duplicate-request-id-idempotent` pass | ✅ **已实测**（同 id 幂等；**不表示允许自动重发**；不同 requestId 两条未测） |
| 31 | `workspace/follow` baseline 形状；workspace/create 幂等；sessionIds 与 cwd | wire 未覆盖 workspace | ⏳ **未实测**（仅源码） |
| 32 | `session/observeState` 首帧/触发/取消 | wire 未覆盖 | ⏳ **未实测**（仅源码） |
| 33 | `session/follow` 的 assistant-stream chunk/end 逐字段、`activate` 冷激活、`session/not-found` 错误帧、`assistantStream` 未传时不含该字段 | wire 只看了 start 与 baseline、不传 assistantStream 的对照未做 | ⏳ **部分未实测** |
| 34 | HTTP 超时/重定向、请求体 300MiB 413、WS 单消息 100MiB 1009、Origin 省略的 HTTP 行为、multipart 响应 | wire 未覆盖；413/1009 未触发 | ⏳ **未实测**（其中超时/重定向源码无内建） |
| 35 | `session/events` 多页翻页（`beforeSeq`、`throughSeq`、`turnWindow` 边界） | wire 只有单页（hasMore=false） | ⏳ **未实测** |
| 36 | `tool/call`、`tool/result`、`approval/*`、`workspace/changes`、`assistant/message` 真实样本 | wire 因无模型凭据未触发 | ⏳ **未实测** |

### 11.2 对照后的更正/风险升级

1. **`session/control` 的 baseline/投影实测值 vs 先前静态假设**：静态只写“`projections` 值完整”；实测投影值集合很大（25 键）且**键名有连字符**（`inbox` 的 `next-turn`/`next-step`）；`title` 初始为 `null`；`asOfSeq` 与 `state.cursor` 一致。文档已按实测更新（§4.1/§4.7）。
2. **事件流里的 `user/message` 数量 ≠ 用户输入数**：实测一轮 prompt 产生 4 条 `user/message`，只有 1 条 `source.kind:"user"`（rpcId 对得上）。**原生必须按 `source.kind` 过滤**，否则 UI 会重复/显示注入内容。**这条是实测后新增的 P0 风险**（先前未列）。
3. **deflate**：先前只写“未请求扩展不协商”；实测**请求了就会协商并压缩 ≥1024 字符帧**（第二批已用带扩展握手 + inflate 验证可解码）。因此 P0-05 里“Network Kit 是否会自动携带 `Sec-WebSocket-Extensions`”仍是**必查点**：若自动带，需确认客户端能解压压缩帧；否则应使用不提议扩展的实现/配置（未请求路径实测可用）。**第一批 `ws-deflate-negotiation` fail 是探针自身 inflate 缺陷（已在第二批修复并通过），不是服务端异常**。
4. **WS 心跳关闭无 close 帧**：无 Pong 时服务端 `terminate()`（TCP 直接断，无 1000/1001）；原生不能依赖 onClose code 判断原因，只能重连。
5. **`session/cancel` 空闲也 accepted**：不能把 accepted 当“已停止”；要读 state/turn-end。
6. **`session/list` 的 projections 在线时 `kind:"sequenced"`、title null 起步、`agentAvailable:true`**；`formatStatus:"current"` 是 live 的值。**不要把 `title:null` 当错误**。
7. **`turn/end` error 的实测 message**：隔离 home 无模型凭据时不是 `completed`，而是 `reason.kind:"error"`（`error.message` 指向 no API key）。这本身是正常业务失败；P0-06 在带 API key 的环境再验证 completed/aborted。
8. **Origin 省略**：实测 101（Host 栅栏仍生效）；原生若无法带 Origin 可依赖此举（但建议带同源 Origin）。
9. **`gateway/arguments-invalid` 的 message 是英文提示，`details.endpoint` 稳定**；`gateway/input-invalid` details 含 `field`；`gateway/internal` details `{}`——按 code+details 分支，不要 match message。
10. **批次状态**：**第一批** `run-summary.json` 为 `status:"failed"`、`exitCode:1`（79 checks：72 pass / 6 info / 1 fail，唯一 fail = deflate 探针 inflate 缺陷）；**第二批（最终）** 为 `status:"passed"`、`exitCode:0`、**82 checks：76 pass / 6 info / 0 fail**（`ws-deflate-negotiation` 已 pass）。本文凡称“已实测”均指第二批 `checks[id].status:"pass"` 或 6 项 info 的观察。
11. **4xx Content-Type 差异（实测）**：WS upgrade 的 401/403 响应带 `content-type: text/plain; charset=utf-8`（`unauthorized` 12B / `forbidden` 9B）、`cache-control:no-store`；HTTP RPC 的 401/403 **未观察到 Content-Type 头**（仅 `cache-control:no-store`、`connection:close`、`transfer-encoding:chunked` + 短文本）；404/400/415 为 `text/plain;charset=UTF-8`。客户端不能假设 4xx 一定是 JSON。HTTP 请求**完全省略 Origin**（带 Cookie）的接受行为**未实测**（`FINDINGS.md` H-06；WS 省略 Origin 已测 101）。

### 11.3 真实脱敏样本索引（`artifacts/native/P0-02/wire/`）

| 样本 | 文件/键 | 状态 |
|---|---|---|
| **证据索引/两批差异/未实测清单** | **`README.md`**（文件索引、复跑、`checks ↔ 合同章节 ↔ 证据定位` 表、脱敏说明、未实测列表）；**`FINDINGS.md`**（S-01..S-14、W-01..W-26、I-01..I-10 实测结论；§6 静态差异；§7 未实测；§9 引用速查）；`tools/native-probe/README.md`（探针用法） | 文档（wire-prober，21:58–22:00） |
| 配对与远程 Cookie 形状（无值） | `01-pairing.json`（`request`/`ownerLogin`/`ownerRpc`/`statusPoll`/`remoteCookie`；Cookie 值省略） | 实测 |
| 配对请求/票据/状态 | `01-pairing.json` → `request`（200）、`statusPoll`（200 `{status:"completed"}` + Set-Cookie） | 实测 |
| HTTP 边界 25 条（HEAD/GET/OPTIONS/POST 缺 Cookie/错 Origin/null Origin/cross-site/415/400/404/坏 envelope/方法不匹配/payload 无 args/缺 field/stream 走 POST/charset 参数） | `02-http-boundary.json` → `exchanges[]`（每条含 request headers 脱敏、response status/contentType/envelope、correlation rpcId 回显） | 实测 |
| `session/list` 成功/失败/错键/cursor | `02-http-boundary.json` → `exchanges[id=session-list-*]`；`03-session-http.json` → `listBefore/listAfterCreate/listAfter/cursorIgnored` | 实测 |
| `session/create`、列表字段 | `03-session-http.json` → `create`、`listAfterCreate`（item 全文见 `value.items[0]`）、`listAfter.ordering` | 实测 |
| `session/events` 空/含 prompt；`session/page` 同结果 | `03-session-http.json` → `eventsBefore`、`pageBefore`、`eventsAfter`、`pageAfter`、`pageEqualsEvents` | 实测 |
| `session/state`（前后）、`session/wait`、`session/cancel`（空闲）、cancel 后回读 | `03-session-http.json` → `stateBefore`、`stateAfter`、`wait`、`idleCancel`、`stateAfterIdleCancel`、`cancelWhileRunning.tested=false` | 实测 |
| `session/prompt` 请求+接受回执 | `03-session-http.json` → `prompt.record`（`exchanges[id=session-prompt]`）、`prompt.value={accepted:true}` | 实测 |
| **同 requestId 重发幂等** | `03-session-http.json` → `duplicateRequestId`（`responseValue:{accepted:true}`、`afterEvents:{cursor:18,recordCount:19,userMessagesWithPromptText:1,turnStartCount:1}`）；`run-summary.json` `session-prompt-duplicate-request-id-idempotent` pass | 实测 |
| `turn/end`（error）与事件类型 | `03-session-http.json` → `eventsAfter.eventTypes`、`turnOutcome`、`eventsAfter.value.records` | 实测 |
| `session/control` baseline/projection | `frame-session-control-baseline.json`、`frame-session-control-projection.json`、`04-mux.json` → `main.control`/`main.controlProjections` | 实测 |
| `session/follow` snapshot/event/user-message/assistant-stream | `frame-session-follow-snapshot.json`、`frame-session-follow-event.json`、`frame-session-follow-user-message.json`、`frame-session-follow-assistant-stream.json`（仅 start 全文）、`04-mux.json` → `main.follow`、`main.timeline`、`main.follow2AfterCancel`（3 条 assistant-stream：start@483/chunk@491/end@493） | 实测（chunk/end 未落全文） |
| 取消静默/并发隔离 | `04-mux.json` → `main.concurrentStreams`、`main.follow1AfterCancel`（`itemCount:0,terminalCount:0`） | 实测 |
| 心跳（正常/无 pong 终止/>10s 空闲存活） | `04-mux.json` → `main.heartbeat`、`protocol.noPong`、`protocol.idleSurvival`（5 ping/5 pong，连接 open）；`run-summary.json` `ws-heartbeat-ping-pong`、`ws-no-pong-heartbeat-termination`、`ws-idle-survival-10s-auto-pong` pass | 实测 |
| close 帧（客户端 1000） | `04-mux.json` → `main.close`（`clientSentClose:{code:1000,reason:"probe main done"}`；server echo） | 实测 |
| 二进制→1003 / 非法 JSON→1008 / 重复 open→1008 | `04-mux.json` → `protocol.binaryFrame`、`invalidJsonText`、`duplicateOpen` | 实测 |
| 错误帧（unknown endpoint / 空 payload / 缺 request / unary via mux / uplink overflow / item-after-end） | `frame-error-*.json`（6 个文件）、`04-mux.json` → `protocol.*` | 实测 |
| 自然 end 帧 | `frame-stream-end.json`、`04-mux.json` → `protocol.naturalEnd` | 实测 |
| deflate 协商（**第二批通过**） | `04-mux.json` → `protocol.deflateNegotiation`、`handshake`、`transport`、`limits`；`frame-session-control-baseline-deflate-negotiated.json` | 实测：**pass**（首批 21:54 探针 inflate 失败 → 修复后第二批 21:57 通过：`compressedFrames:1, inflatedFrames:1, baselineDecoded:true`；历史见 `README.md`/`FINDINGS.md` §8） |
| WS 拒绝（401/403 ×4） | `04-mux.json` → `protocol.rejections` | 实测 |
| 同主机不同端口隔离/篡改 Cookie/Host Origin 失配 | `05-isolation.json` → `summary`、`calls[]` | 实测 |
| 检查汇总（**第二批：82 checks: 76 pass / 6 info / 0 fail**，`status:"passed"`、`exitCode:0`） | `run-summary.json` → `checks[]`、`counts`、`meta`、`written`（sha256）。首批（21:54）79 checks / 72 pass / 6 info / 1 fail（deflate 探针）已被第二批取代 | 实测 |
| **未实测**：running 中取消、多页 `hasMore`/翻页、删除/归档会话、多会话 list 排序、`session/follow` 不存在会话错误、`observeState/observeEvent`、`$events`、1001 peer left、outbox/maxPayload、deflate context takeover、`assistant/message`/tool/approval、HTTPS/Secure Cookie、配对 deny/cancel/expiry/rate-limit、非 owner remoteAccess | `FINDINGS.md` §7；`run-summary.json` `highlights`；本文 §11.1 第 29、31–36 行 | **未实测** |

**关键真实样本摘录**（完整原件见上表；Cookie/rpcId 等已由 wire-prober 脱敏）：

```jsonc
// 02-http-boundary.json → exchanges[id=session-list-valid].response.envelope
{"type":"server-response","rpcId":"<uuid>","result":{"ok":true,"value":{"items":[]}}}
// exchanges[id=session-list-missing-args].response.envelope.result.error
{"code":"gateway/arguments-invalid","message":"typert gateway: session/list: args fields do not match the descriptor: missing \"_request\"","details":{"endpoint":"session/list"}}
// exchanges[id=session-list-wrong-args-key] error.message
"typert gateway: session/list: args fields do not match the descriptor: missing \"_request\"; unexpected \"request\""
// 03-session-http.json → prompt.response.envelope.result
{"ok":true,"value":{"accepted":true}}
// 03-session-http.json → eventsAfter.value (截取首尾)
{"cursor":18,"hasMore":false,"records":[
  {"type":"event","event":{"type":"permission/preset","seq":0,"time":1797515797874,"data":{"preset":"workspace-write"}}},
  {"type":"event","event":{"type":"user/message","seq":8,"time":1797515798384,"surfaceOp":"append","data":{"content":[{"type":"text","text":"DSH-NATIVE-PROBE-P0-02 fixed test message (isolated runtime)"}],"source":{"kind":"user","rpcId":"22db1a5a-4659-4162-bd74-85f6dc2351b9","clientTimeZone":"Asia/Shanghai"},"role":"user","id":"325c7fbc-ebd7-4be4-b62c-f7da47f37dbb"}}},
  /* … 共 19 条：permission/preset, sandbox/mode, approval/policy, agent/inbox/spliced, turn/start, agent/inbox/spliced, step/start, system/message, user/message×4, request/header, request/context, session/title, session/title-llm-request, assistant/attempt, step/end, turn/end … */
]}
// 空 home 最早手动探针回报（未落盘于 run-summary；落盘的 control baseline 为创建会话后的非空版）
{"type":"baseline","value":{"projections":{}}}
// frame-session-follow-snapshot.json → value (头与尾; projections 全量见原件)
{"type":"snapshot","header":{"version":4,"id":"session-cde63e03-a6f6-4377-8dd7-b58aba7284d8","createdAt":1797515797866,"cwd":"<WORKSPACE>","isSeeded":false,"agentPreset":"standard"},
 "projections":{"asOfSeq":2,"values":{"title":null,"sessionListMetadata":{"blank":true,"lastPromptAt":null},"modelSelection":{"lastUsed":null,"next":null},"inbox":{"next-turn":[],"next-step":[]},"agentPreset":"standard" /* … 共 25 键 … */}},
 "cursor":2,"records":[/* 3 条 setup 事件 */],"hasMore":false,"assistantStream":{"revision":0}}
// frame-session-follow-assistant-stream.json → value.frame
{"type":"start","attemptId":"session-cde63e03-a6f6-4377-8dd7-b58aba7284d8:1","revision":1,"turn":1,"step":1,"startedAfterSeq":13}
// frame-error-nonstream-via-mux.json → value.error
{"code":"gateway/signature-invalid","message":"typert gateway: session/list: unary Remote methods cannot be opened through the stream carrier","details":{"endpoint":"session/list"}}
```

> 注：`frame-session-control-baseline.json` 是创建会话后的非空 baseline（`projections` 有 1 个 session）；空 home 的 `{"projections":{}}` 首帧来自 wire-prober 最早一次手动探针回报（未落盘于 run-summary；其 control 在创建会话之后）。引用“空 home control baseline”时请注明“最早手动回执、未落盘”。本文以落盘的 `frame-session-control-baseline.json` 为**已实测**基线。

---

## 12. 未决 / 风险 / 给 P0-03..06 的下一步

### 12.1 关键缺口与风险（按严重度）

1. **`session/list` 无分页**（已核源码 + 实测只有 1 条；多会话未测）：会话多时单次响应可能很大（全量 items + 每行 projections；无服务端截断/limit）。原生首屏需要自己处理大响应（超时/内存/渐进渲染），不能指望 cursor 分页。**风险：中**；P0-04 要实测 100+ 会话的响应大小/延迟（**未查**规模阈值）。
2. **`session/list` 冷会话与 `projections.kind:'cached'`**（未实测）：冷会话无 cwd 不出现、`formatStatus`/`projections` 可能缺失；`values` 是 `Partial`——`title` 可 `null`/缺失；原生必须容忍 `undefined`（如取不到标题退回“(未命名)”/cwd 尾名）。**已核源码；实测 live 会话 title 初始为 null**。
3. **`_request` 键坑**：已实测确认；任何手写 JSON 拼串都要逐端点核对（§4.0 表 + `endpoints-summary.json`）。
4. **WS 无重放、无续传**：断线后的增量会丢；必须以新 `snapshot` 重建视图（Web 同样）；`session/follow` 快照可能大（`maxMessages` 默认 50；Web 用 500 + turnWindow）。原生 P0 应保存 `lastSeq` 仅作 UI 提示，不做“断点续传”。**实测**：snapshot 之后 event seq 严格 +1 续接；`cancel` 后该流静默终止。
5. **心跳与移动网络休眠（实测强化）**：服务端 2 s ping（实测 2004–2012 ms）、连续 2 次无活动 → 下一 tick TCP `terminate()`（实测 4271 ms（最终批）与 5819 ms（首批），约 4–6 s，**无 close 帧**）；健康连接 >10 s 无应用帧仍存活（5 ping/5 pong，`ws-idle-survival-10s-auto-pong` pass）。HarmonyOS 后台挂起/弱网若不能及时回 Pong，连接会被服务端直接断 → 回前台必须重连+重开流+快照（**P0-07 必测**）。Network Kit 的 WS 是否自动回 Pong、能否处理 1003/1008/1001 close 全部**待实测**。
6. **`permessage-deflate`（实测通过，仍需看设备握手）**：若客户端请求扩展，服务端协商并压缩 ≥1024 字符的文本帧（follow snapshot、control baseline 都超过阈值；第二批实测 1662 字符 baseline 被 RSV1 压缩并成功 inflate）；不请求扩展时实测为未压缩纯文本且全流程成功。**P0-05 必须抓设备实际握手头**：若 Network Kit 自动提议 deflate，必须确认能正确解压（服务端返回 `permessage-deflate`）；否则要用不提议扩展的实现/配置。**首批 `ws-deflate-negotiation` fail 是探针自身 inflate 失败（已在第二批修复并通过），不是服务端异常**。
7. **客户端无 HTTP 超时/重试内建；P0 不得自动重发写操作（手册 §4/§9）**：原生需自定每类调用超时。**发送/停止/审批等写操作回执丢失时先回读 `session/events`/`session/state`，无法确认显示“结果未知”，不得自动重发**；`requestId` 幂等只用于**用户显式重试或回读确认后的再次提交**（同 requestId 重发已实测不重复入队）。安全读（list/events/state）可重试；`session/create` 无 sessionId 不可自动重试（会重复建会话）；`session/cancel` 空闲也 accepted（不能当停止成功）；`session/wait` 可重复调用（业务等待）。
8. **`session/prompt` 接纳可能长时间挂起**（Host 在 admission 阶段排队/序列化；见 `client/sessions/session.ts:261-264`）；不要因为它慢就判失败或换 requestId 重发。
9. **`session/follow` 的 `assistantStream` 增量是无 seq 的进程内数据**：只能用于“正在生成”的临时展示；以持久 `assistant/message` 为最终真相。重连后新快照的 `assistantStream` baseline 会重新给 `revision:0`/activeAttempt；不要拿旧 revision 续。实测 start revision 从 1 开始（baseline revision 0）。
10. **`session/control` baseline 只覆盖 live 会话**：冷会话没有投影；别把 baseline 当作全量列表。全量仍靠 `session/list`。落盘实测的 baseline 是创建会话后的非空版（`frame-session-control-baseline.json`）；“空 home `{projections:{}}`”来自最早的手动探针回报（未落盘于 run-summary）。
11. **事件 `surfaceOp:'replace'` / `sourceEventSeqs`**：P0 若只渲染 append 事件，遇到 replace（压缩/替换/重写）可能显示旧消息→重复或过时；最简安全做法：识别 `isAppendSurfaceEvent`（`surfaceOp==='append'`），对 replace 组按 `startSeq..endSeq` 隐藏/替换（需要保留事件表）。**P1 细化**；P0-04 对比 Web 时要覆盖空对话、多条消息、工具、错误。
12. **`session/list` 与 `workspace/follow` 是两条独立流**：初始化竞态（workspace baseline 未到、session items 已到）需要原生合并逻辑；归档/置顶要等 workspace baseline。**workspace/follow 未经 wire 实测**（P0 最高不确定性之一）。
13. **`session/state` 的 `pendingInput` 不推 `observeState`**：若原生只在 `observeState` 上等审批提示，会漏掉“仅 pending 变化”的窗口；要么用 `session/wait`（1 s 刷新）/轮询 `session/state`，要么 P1 接 `$events` + `userQuestions/*`。
14. **删除/归档/重命名/新建的列表实时性**：`session/list` 是一次性拉取；实时增量要么重拉 `session/list`，要么用 `session/control` + `api-session/*`（经 `$events` 广播；`$events` 需要 owner + interactions，且要处理 waterfall 回复）或轮询。P0 最小：进入/下拉/发送后重拉 list + workspace baseline。
15. **`workspace/follow` 没有 HTTP 版本**：原生必须有 WS 才能显示项目；纯 HTTP 降级只能按 cwd 分组（非官方语义）。**已核源码；未实测**。
16. **远程登录=owner 全权**；原生客户端不得假装有“只读权限”（默认安装没有非 owner remote 登录）。P0 的产品边界只能是“设备是否获批 + 可注销”。`remoteAccess/follow` 在 owner 下仅返回 `{type:'baseline',owner:true}`（`dsh-api-remote-access/src/types.ts:138-142`）。
17. **`settings/describe` 等 P1 数据**：若 P0 页面要展示模型名/默认模型，可用 `models/catalog`；settings 可能含敏感/配置数据（服务端会 redact，但**原生不展示/不缓存** `credentials/*`）。**未查** settings 结果是否含敏感值（凭据端点不调）。
18. **`session/attachment`/`fileUploads`**：P0 纯文本不需；P1 图片/文件需再核附件上传合同（`fileUploads/upload` args `agentId, request`）；P0 不调。
19. **`gateway/cancelled` 与客户端 abort 竞态**：客户端 abort 后连接关闭，HTTP 可能直接抛网络错误而收不到 `gateway/cancelled`；原生按“本地已取消”处理即可（不要当业务失败弹错）。
20. **`session/list` 的 `updatedAt` 不是实时事件时间**：仅 `max(createdAt, lastPromptAt)`；agent 回复不会改变它（**实测**：prompt 后 updatedAt 变为 lastPromptAt=1797515798384，随后 turn error/step/end 不再变）；列表排序不会随回复自动更新。显示“最近活跃”若要更准需用事件/control 数据（P1）。
21. **用户消息过滤**（实测新增）：一轮 prompt 会生成多条注入 `user/message`（本轮 4 条中仅 1 条 `source.kind==='user'`）；按 `source.kind`（或 `rpcId`）过滤后再作为用户气泡显示，注入内容按 Web 的处理折叠/隐藏。
22. **`gateway/bad-request` 的 `details.issues` 在 method mismatch 实测为 `[]`**；`gateway/arguments-invalid` 的 `details` 是 `{endpoint}`；按 code 分支，message 仅日志。
23. **WS 握手**：`Origin` 省略实测可 101（Host 栅栏仍生效）；带错/null Origin 403；`Sec-Fetch-Site: cross-site` 403；无 Cookie/坏 Cookie 401。**带同源 Origin 是推荐**。**不要发子协议**（服务端不选）；`sec-websocket-extensions` 是否由设备自动发见 #6。
24. **`ws` 1009/413/超时/重定向未实测**：源码推导存在但本轮无样本；P0-05/07 若要声称支持必须实测。
25. **`session/events` 多页翻页边界未实测**（`hasMore` 本轮恒 false）；`session/events` 页里 `records` 是 event 全量（含 setup 系统事件，19 条/轮），原生要用 `type` 白名单渲染。

### 12.2 给 P0-03（认证与 HTTP）
- 用配对结果/安全存储的 `dsh-remote-<hash(origin)>` 值，只发给同一 origin；`HEAD /` 先探活（200/401/403 判定）；再 `POST /api/session/list`（`_request:{}`）验证只读 RPC。
- 显式带 `Origin` 与 `Host`（由 Network Kit 管理）；不要发 `Sec-Fetch-Site: cross-site`；不需要 `OPTIONS`。`redirect: manual`。
- 401/403/404/415/200 ok=false 分支分别处理（§2.4 已全部实测）：401 `unauthorized`、403 `forbidden`、404 `not found`、415 `content type must be application/json`、400 `body is not JSON`；**401 优先于 415**（`http-auth-before-content-type` pass）。
- 冷启动恢复、注销后再进、同主机不同端口隔离 = 名字 hash 不同（实测 `05-isolation.json`）；`dsh-remote` Cookie 30 天（`01-pairing.json`）。
- 配对 HTTP 路线（P0-03 细核）：`POST /pairing/request`（200，ticket 含 code/secret/id/authority/expiresInMs 300000/pollIntervalMs 2000）→ owner 端 `remoteConnection/pairingRequests` + `remoteConnection/decidePairing`（args 顶层 `id`,`decision`）→ `POST /pairing/status`（200 completed + Set-Cookie）。**注意这是 01-pairing 实测的铜管，尚未细查错误路径/轮询周期/过期**。

### 12.3 给 P0-04（会话只读）
- 先用 `session/list`（`_request:{}`）拿 items；比较 Web 的 ID/cwd/title（`projections.values.title`，可为 `null`）/updatedAt 排序；注意空列表、同名会话、空对话（`blank`）、冷/活差异（`agentAvailable`/`running`/`formatStatus`）、已删除（ID 消失）。
- 读历史：先 `session/follow` 被动（`activate:false`/省略，`assistantStream` 可省）取 `snapshot`；或 `session/events` 分页（§4.3 算法）。对同一会话与 Web 对比 seq 集、顺序、hasMore、分页边界（throughSeq/beforeSeq/turnWindow）；**先做多轮真实会话实测多页**。
- 与 Web 对比“最近消息/顺序”时不要只比标题；用 `seq` + `message.id` + `content` 前 N 条；过滤 `source.kind!=='user'` 的注入 user/message。
- 空对话/不存在/已删除/`header.cwd` 缺失 的 404 语义都归 `session/not-found`（缺 cwd 也是）。
- **实测参考值（隔离 home）**：空/新会话 events `cursor:2, records:3, hasMore:false`；prompt 一轮后 `cursor:18, records:19`；`state.cursor` 同为 2→18；`session/wait reason:"idle"`；无 API key 时 `turn/end reason.kind:"error"`。

### 12.4 给 P0-05（实时流）
- 一条 WS `/api/remote.mux`；握手带 Cookie+Origin+Host；先验证 101；**抓包记录客户端是否自动带上 `Sec-WebSocket-Extensions`（deflate）及服务端响应**：带扩展则服务端回 `permessage-deflate` 并压缩 ≥1024 字符帧（第二批实测可 inflate；需客户端支持）；不带扩展则全部未压缩（主流程实测）。记录服务端 Ping 间隔（实测 2004–2012 ms）、客户端是否自动 Pong、断连 close code（无 Pong 时无 close 帧，约 4–6s 后 TCP 断）；健康连接 >10 s 无应用帧应存活（实测 5 ping/5 pong）。
- 并发两条：`session/control` + `session/follow`；`cancel` 一条验证另一条仍收；再测同 endpoint 两条 follow（实测双 follow 快照 29/31ms 到达）。
- 帧：必为 text；试 binary 期望 1003；非法 JSON 期望 1008；重复 open 期望 1008；`cancel` 后无 end/error；**不要向 P0 流发 item/end**（会累计占 inbox，超 262144 字节 → `gateway/uplink-overflow`；end 后 → `gateway/protocol`）。
- 断线重连：server 关闭 socket（或 terminate）→ 重开 → 新 snapshot 替换；不重放旧事件；检查无重复/遗失；`assistant-stream` revision 重置。
- 实测服务端行为清单（作为验收对照）：`session/control` 首帧 baseline（`projections` key 为 sessionId → `{asOfSeq,values}`）；`projection` 帧 `{sessionId,seq,changes:[{key,val}]}`；follow snapshot `header.version=4`；event 帧 4–5 键；assistant-stream start `revision:1`；`end` 帧 `{type:"end",streamId}`；`error` 帧 `{type:"error",streamId,error:{code,message,details}}`；未知 streamId 的帧被丢弃（wire 未专门报此项——**未实测**）。

### 12.5 给 P0-06（最小会话）
- 建测试会话：`session/create`（`request:{workspaceId}` 或 `{cwd}`；最好新建，不带 sessionId）；拿 `sessionId`。
- `session/follow`（`activate:true, assistantStream:true`）→ 等 snapshot → `session/prompt`（当前提交用新 requestId；**P0 禁止自动重发**；仅用户显式重试时复用同 requestId；`mode:'queue'`；`content:[{type:'text',text:'<唯一串>'}]`；`clientTimeZone:'Asia/Shanghai'`）→ 等 `{accepted:true}` → 消费 `agent/inbox/spliced`（**可能在 turn/start 之前**）、`turn/start`、`user/message`（rpcId 对账；**不是紧跟 turn/start**）、`assistant-stream` 增量 → `assistant/message` → `turn/end`。
- 第二条 + 停止：`session/prompt` 第二条 → `session/cancel {sessionId}` → 观察 `turn/end.reason.kind==='aborted'` 或 state；电脑端 Web 同一会话核对无重复/无丢失/状态一致（**running 取消未实测，P0-06 必测**）。
- 只读工具：触发一个只读工具（如读文件/列目录）→ 看 `tool/call`/`tool/result` 配对；确保不触发写/审批（除非 P1 已实现）。**本轮无模型凭据 → 工具/真实 assistant/message 时机未实测**。
- 禁止：不加载 Web；不用 DOM/注入；**不自动重发**（任何写操作；仅用户显式重试时复用同 requestId，且先回读确认）；不在失败时切换 requestId 重试；不把注入的 user/message 当用户消息。
- 本轮 wire 实测的异常路径可作为“模型失败”的预期参考：无 API key 的隔离 home 中 prompt 被接受 → `agent/inbox/spliced` → `turn/start` → `step/start` → `system/message` → 4× `user/message` → `request/header` → `request/context` → `session/title` → `session/title-llm-request` → `assistant/attempt` → `step/end` → `turn/end{kind:'error'}`（`03-session-http.json` → `eventsAfter`、`turnOutcome`；`04-mux.json` → `main.timeline`）。

### 12.6 未决问题（需 lead/其他队友）
1. **wire 两批状态（已解决）**：第一批（21:54）`run-summary.json` 为 `status:"failed"`、`exitCode:1`，仅因 `ws-deflate-negotiation` 探针 inflate 缺陷（`Z_BUF_ERROR`）；wire-prober 修复探针（`inflateRawSync` + `finishFlush: Z_SYNC_FLUSH`）后**第二批（21:57）全绿**：`status:"passed"`、`exitCode:0`、82 checks / 76 pass / 6 info / 0 fail，deflate 协商+解压已实测通过。**不需要再修探针**；两批差异见 `wire/README.md` 与 `wire/FINDINGS.md` §8。**不建议把首批 fail 当作产品/服务端失败。**
2. **`workspace/follow` 完全未实测**（项目树、归档、置顶、create 幂等）：P0 12 个端点中唯一完全没有 wire 样本的端点；建议尽快补测，或 P0-04 将项目树降级为 cwd 分组并标“待验证”。
3. **未实测项（wire-prober `FINDINGS.md` §7 + 本文 §11.1 第 29、31–36 行）**：`workspace/follow` 全链、`session/observeState`/`observeEvent`、`session/events` 多页翻页与 `hasMore`、`session/not-found`/`invalid-time-zone`/`session/agent-busy` 等业务错误、running 时的 `session/cancel`、`assistant/message`（模型无 key 未产出）、`tool/call`/`tool/result`、审批、`$events`、1001 peer left、outbox/maxPayload、deflate context takeover、多会话 `session/list` 排序、删除/归档会话、HTTPS/Secure Cookie、配对 deny/cancel/expiry/rate-limit、非 owner remoteAccess。**第二批补上实测**：同 requestId 重发幂等（`session-prompt-duplicate-request-id-idempotent`）、assistant-stream 3 帧存在（start@483/chunk@491/end@493；仅 start 全文落盘）、>10s 空闲存活（5 ping/5 pong；`ws-idle-survival-10s-auto-pong`）、idle cancel 后 state 不变（`session-state-after-idle-cancel-readback`）。
4. **HarmonyOS Network Kit 的 WS 能力细节**（是否自定义 Cookie/Origin 头、自动 Pong、permessage-deflate、close code 暴露、握手扩展控制）——归 platform-spike（`artifacts/native/P0-03/spike/`）/ P0-05。
5. 原生首屏是否需要 settings/models（取决于产品）；`settings/describe` 结构未在本文展开（P1）。
6. `session/list` 在大量会话下的性能/响应体积——**未查**，P0-04 可实测。
7. 冷会话 `projections.kind:'cached'` 与 `'sequenced'` 的合并规则（Web `manager.ts` 有 `applyListBlock`）——P1 列表实时性需要；P0 可只展示 `title/blank`。
8. **`header.version=4`** 是 rc.3 实测值；跨版本兼容策略需以版本协商/降级（原生可按字段存在性宽容解析，不做硬版本断言）。
9. `session/state.queue` 的每一项形状（实测空闲 `[]`；源码显示 `{id,placement,rpcId?,content}`）与 `pendingInput` 非空情形未实测；审批交互流程仍属 P1（`$events` + `userQuestions/*` + approval RPC）。
10. **`session/list` 的 `projections` 值里 `inbox` 用连字符 `next-turn`/`next-step`**——与 `SessionState.queue` 的 camelCase placement 不同；已实测并写入 §4.1。

---

## 附录 A. 证据重放命令

```powershell
# 1) 重新生成端点摘要（需要 rc3 快照；默认 %TEMP%\dsh-src-rc3）
node artifacts/native/P0-02/static/extract-endpoints.cjs
# 完整 JSON Schema（不入库）
node artifacts/native/P0-02/static/extract-endpoints.cjs --full "$env:TEMP\dsh-p0-02-endpoints-full.json"
# 2) 错误码清单
node artifacts/native/P0-02/static/extract-error-codes.cjs
# 3) 查看 wire 证据（示例）
node -e "const j=require('./artifacts/native/P0-02/wire/run-summary.json'); console.log(j.counts, j.checks.filter(c=>c.status==='fail'))"
node -e "const j=require('./artifacts/native/P0-02/wire/02-http-boundary.json'); console.log(j.exchanges.map(e=>[e.id,e.response.status]))"
node -e "const j=require('./artifacts/native/P0-02/wire/04-mux.json'); console.log(j.main.follow.firstFrameKeys, j.protocol.deflateNegotiation.negotiated)"
# 4) 在快照中核对任一行号（示例：session/list 的 _request）
#    Get-Content "$env:TEMP\dsh-src-rc3\dsh-api-session-controller\src\index.ts" |
#      Select-Object -Index (212..218)
```

## 附录 B. 主要文件索引（相对 rc3 快照根）

- 传输/认证：`dsh-client-connection/src/{rpc.ts,rpc-host.ts,rpc-schema.ts,http-bridge.ts,api-request-trust.ts,authentication.ts,index.ts,client/rpc.ts,client/connection.ts,recovery-config.ts}`
- 网关：`dsh-api-gateway/src/{index.ts,stream-protocol.ts,stream-server.ts,access.ts,remote-error-codes.ts,types.ts,client/index.ts,client/stream-client.ts,client/remote-stream.ts,client/snapshot-stream.ts,client/journal-stream.ts,client/remote-events.ts}`
- Session：`dsh-api-session-controller/src/{index.ts,commands.ts,list.ts,history.ts,history/controller.ts,history/listener.ts,history/assistant-stream.ts,web/controller.ts,state/controller.ts,state/listener.ts,control.ts,types.ts,client/transport.ts,client/sessions/manager.ts,client/sessions/session.ts}`
- 数据模型：`dsh-session/src/{types.ts,known-event-types.ts}`；`dsh-llm/src/{message.ts,types.ts,assistant-stream.ts}`；`dsh-user-approval/src/types.ts`；`dsh-workspace-changes/src/types.ts`
- 工作区：`dsh-api-workspace-controller/src/{index.ts,types.ts,feed.ts,client/index.ts,client/model.ts,client/service.ts}`；`dsh-workspace/src/{index.ts,entity.ts}`
- 认证/配对：`dsh-client-remote-connection/src/{remote-auth.ts,remote-sessions.ts,index.ts,host-route.ts,pairing-routes.ts,login-tickets.ts}`；`dsh-client-connection/src/authentication.ts`
- Web 启动：`dsh-host-webserver/src/{index.ts,injections.ts}`；`dsh-host-frontend-static/src/index.ts`；`dsh-client-modules/src/index.ts`；`dsh-web-frontend/src/main.ts`；`dsh-api-remote-access/src/{index.ts,snapshot.ts,types.ts}`
- Web 调用点：`dsh-api-session-controller/src/client/{transport.ts,sessions/manager.ts,sessions/session.ts}`；`dsh-client-ui-conversation/src/client/service.ts`；`dsh-api-workspace-controller/src/client/{index.ts,service.ts}`；`dsh-client-ui-workspace/src/client/index.ts`

## 附录 C. 证据状态自检（作者自查）

- **已实测** = 仅 §11.1 表中能指到 `artifacts/native/P0-02/wire/` 具体文件/键/check 的项，共 **29 行✅**（1–28、30；对应第二批 76 项 pass + 6 项 info）；全部逐条核对了落盘 JSON 内容。未落盘或未跑的项目一律标 **未实测**（§11.1 第 29、31–36 行、§11.2、`FINDINGS.md` §7）。
- 修正记录（相对初稿）：① 所有“已实测”改为可核对的证据引用（初稿只有 wire-prober 消息）；② `endpoints-summary.json` 大小 149,540→**149,541 B**；③ 初稿“上行 uplink”段问号结论改为确定句（实测 `session/control` 不读 uplink；发 item 会累计 inbox，超 262144 → error；end 后 item → `gateway/protocol`）；④ 初稿 `§1` 的非 DOM 依赖结论在 §7 逐项展开并加“启动还缺什么”表；⑤ 初稿“header.version 未查”更新为实测 4；⑥ 初稿 `session/list` projections 键 §4.1 以实测为准（`inbox` 连字符）；⑦ 补充 §4.13 合同登记表（手册 §3 列要求）；⑧ 新增 §11.3 真实样本索引与摘录；⑨ 新增 20 条风险与 6 类实施建议；**⑩ 对齐 wire 第二批（21:57）：82 checks / 76 pass / 6 info / 0 fail、`status:"passed"`；deflate 首批 fail（探针缺陷）→ 修复后 pass；新增同 requestId 重发幂等、assistant-stream 3 帧、idle 10s 存活、idle cancel 回读等实测（§11.1 #30/#11/#26、§11.3），并把 `README.md`/`FINDINGS.md` 纳入证据索引；⑪ C-10 返修：全文统一“P0 不自动重发写操作，回执不确定先回读 events/state、无法确认显示结果未知；`requestId` 幂等仅用于用户显式重试/回读确认后的再次提交”（§4.8、§4.13、§12.1、§12.5）**。
- 未对任何未审计的 `other` 端点、终端/文件写/插件管理/凭据端点做调用建议；`credentials/*` 只在端点清单出现（无值）。
- 不含 Cookie/token/配对码/真实会话内容；示例为占位符/类型构造并明确标注，真实样本见 wire 文件（已脱敏）。本机绝对路径未写进本文（除 `%TEMP%` 占位命令）；wire 证据内 `<WORKSPACE>`/`<HOME>` 为占位符。
- 静态证据目录清单：`artifacts/native/P0-02/static/` → `endpoints-summary.json`(149,541 B)、`extract-endpoints.cjs`、`error-codes-summary.json`(18,436 B)、`extract-error-codes.cjs`。
- 动态证据目录清单：`artifacts/native/P0-02/wire/` → README.md、FINDINGS.md、01-pairing、02-http-boundary、03-session-http、04-mux、05-isolation、run-summary、6 个 frame-error-*、9 个 frame-session-*/frame-stream-end、`frame-session-control-baseline-deflate-negotiated.json`。


