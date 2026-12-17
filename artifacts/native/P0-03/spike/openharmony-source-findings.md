# OpenHarmony 开源实现旁证（P0-03 / P0-05 平台侦察）

> **证据等级声明。** 本文件是 **OpenHarmony 开源仓 master 快照**的源码级旁证，用来解释
> HarmonyOS Network Kit 在 libcurl / libwebsockets 之上如何拼装请求、处理 Cookie、心跳与压缩。
> 它**不是** HarmonyOS 7 (API 26) 闭源镜像的最终事实：
> - `communication_netstack` 快照 commit `1e8886fb3ebc1c07af821315b805deb65a022ce7`（2025-09-11）
>   早于 API 26 新增项；`maxRedirects`、`reuseConnections`、`inactivityMs`、`supportOriginPort`、
>   `enableAutoCookie` 等 **只以本机 API 26 `.d.ts` 为准**，本快照中看不到对应实现。
> - 所有依赖运行时行为的结论（Origin 是否真的带端口、Cookie 头是否发出、是否自动 Pong、
>   是否真的不发 `Sec-WebSocket-Extensions`）均须 **lead 在 API 26 模拟器/真机握手实测**。
> - 所有行号来自下列 commit 的对应文件；仓库地址为 `https://gitee.com/openharmony/<repo>`。

## 1. 仓库与快照

| 仓库 | commit | 日期 | 用途 |
|---|---|---|---|
| `communication_netstack` | `1e8886fb3ebc1c07af821315b805deb65a022ce7` | 2025-09-11T03:16:20Z | HTTP / WebSocket NAPI 层、请求选项、libwebsockets 集成 |
| `third_party_libwebsockets` | `13093c093ce25f480309f54d34b048b4e3fd0f19` | 2025-07-21T06:29:23Z | WS 握手、Ping/Pong、扩展协商、连接重试 |

文件路径（相对各仓库根）：

- `communication_netstack`:
  - `frameworks/js/napi/websocket/websocket_exec/src/websocket_exec.cpp`
  - `frameworks/js/napi/http/http_exec/src/http_exec.cpp`
  - `frameworks/js/napi/http/options/src/http_response.cpp`
  - `frameworks/js/napi/http/options/src/http_request_options.cpp`
- `third_party_libwebsockets`:
  - `lib/roles/ws/client-parser-ws.c`
  - `lib/roles/ws/client-ws.c`
  - `lib/roles/ws/ops-ws.c`
  - `lib/roles/http/client/client-http.c`

## 2. WebSocket 关键结论（源码级，待设备确认）

### 2.1 握手头：自定义 header 是「追加」，Origin 由 lws 自己生成

`websocket_exec.cpp:209-237`（`LwsCallbackClientAppendHandshakeHeader`）在 lws 的握手回调里，
把 `context->header` 里的每个键值对用 `lws_add_http_header_by_name()` **追加**到握手缓冲：

```cpp
226: for (const auto &pair : userData->header) {
227:     std::string name = pair.first + NAME_END;       // NAME_END = ": "
228:     if (lws_add_http_header_by_name(wsi, ... name.c_str(), ... pair.second.c_str(), ...
230:                                     payload, payloadEnd)) { ... }
```

缺省头由 libwebsockets 自己生成（`lib/roles/http/client/client-http.c:1195-1227`）：

```cpp
1195: "%s %s HTTP/1.1\r\n"                  // GET /api/remote.mux HTTP/1.1
1198: "Pragma: no-cache\r\n"
1199: "Cache-Control: no-cache\r\n"
1202: "Host: %s\r\n"                         // _WSI_TOKEN_CLIENT_HOST
1206: if (lws_hdr_simple_ptr(wsi, _WSI_TOKEN_CLIENT_ORIGIN)) {
1214:     "Origin: %s://%s\r\n",              // scheme://<connectInfo.origin>（非 RAW_ORIGIN 模式）
1203: ...
```

以及 `lib/roles/ws/client-ws.c:167-176, 214-216`：

```cpp
167: "Upgrade: websocket\r\nConnection: %sUpgrade\r\nSec-WebSocket-Key: ..."
173: if (... _WSI_TOKEN_CLIENT_SENT_PROTOCOLS) "Sec-WebSocket-Protocol: %s\r\n"
214: if (wsi->ws->ietf_spec_revision) "Sec-WebSocket-Version: %d\r\n"   // 13
```

`communication_netstack` 的 master 里：

```cpp
// websocket_exec.cpp:155-164
void WebSocketExec::ParseHost(protocol, address, port, std::string &host) {
    // 非默认端口 host = address + ":" + port
    std::string origin = protocol + "://" + host;   // 只用于日志
}
// :592-593
connectInfo.host = tempHost.c_str();       // Host: IP:port ✅
connectInfo.origin = address.c_str();      // 只有 address，没有端口 ❌（master 版本）
```

→ 源码解释了 API 26 为何新增 `supportOriginPort`：lws 会按
`Origin: http://<connectInfo.origin>` 生成头；master 的 `connectInfo.origin` 只有 host、
没有端口，于是 `Origin: http://192.168.x.x`，与 DSH `Host: 192.168.x.x:3080` 的
authority 不相等 → **DSH 源栅栏 403**。`.d.ts:178-185` 的 API 26 文档明确：默认 `false`
不带端口，`true` 时 ws 非 80 端口才带端口。

**可操作结论**
1. 连接 `/api/remote.mux` 必须设 `supportOriginPort: true`（API 26）；这是 P0-05 一级阻塞项。
2. **不要**在 `options.header` 里再传 `Origin`、`Host`、`Upgrade`、`Connection` 等
   lws 已经生成的头：`LwsCallbackClientAppendHandshakeHeader` 是追加，不会去重，
   会得到两条 `Origin`/`Host`（DSH 的 Node 侧会把重复头合并或用第一个，结果不可控）。
   要修改 Origin 的端口，只用 `supportOriginPort`。
3. `options.header` 传 `Cookie: <name>=<value>` 是追加到标准头之后（不走 lws 的 cookie
   管理），源码层没有过滤；**但要用设备抓握手确认**。
4. lws 不发送 `Sec-Fetch-*` 头。DSH 只拒绝 `Sec-Fetch-Site: cross-site`，缺失允许
   （见 `docs/protocol.md` §4）；因此不要画蛇添足自己塞 `Sec-Fetch-Site`。
5. 默认 `Pragma: no-cache`、`Cache-Control: no-cache` 已被 lws 带上，与 DSH 无冲突。

### 2.2 自动回 Pong ✅（libwebsockets 核心），客户端主动 Ping 由 `retry_policy` 驱动

**服务端 Ping → 客户端 Pong：** 由 libwebsockets 的 WS 解析器自动处理，不经过 JS：

`lib/roles/ws/client-parser-ws.c:439-475`（客户端解析到 `LWSWSOPC_PING`）：

```c
439: case LWSWSOPC_PING:
440:     lwsl_wsi_info(wsi, "received %d byte ping, sending pong", ...);
...
462:     /* stash the pong payload */
467:     wsi->ws->pong_payload_len = (uint8_t)wsi->ws->rx_ubuf_head;
468:     wsi->ws->pong_pending_flag = 1;
470:     /* get it sent as soon as possible */
471:     lws_callback_on_writable(wsi);
```

`lib/roles/ws/ops-ws.c:1297-1319` 在可写时真正写出 Pong 帧。
`communication_netstack/websocket_exec.cpp:464-486` 的回调分发器里**没有**处理
PING/PONG 的条目，最终走 `lws_callback_http_dummy`；即 PING 不回 JS，由 lws 自动 Pong。
`client-parser-ws.c:477-485` 收到 Pong 时调用 `lws_validity_confirmed(wsi)`，用于重置
lws 自己的有效性计时。

**客户端主动 Ping：** `websocket_exec.cpp:535-558`（`SetRetry`）：

```cpp
556: retry->secs_since_valid_ping = context->pingInterval_;
557: retry->secs_since_valid_hangup = context->pingInterval_ + context->pongTimeout_;
```

`.d.ts:149-168`：`pingInterval` 默认 30s、`pongTimeout` 默认 30s（单位秒）；0 关闭；
`pongTimeout <= pingInterval`（源码 `:547-553` 还会强制修正）。`on('ping')/on('pong')`
在客户端接口中**不存在**。

**可操作结论**
- DSH Host 每 2s 发 Ping，约 2 个周期无活动（≈4–6s）`terminate()`；如果 lws 自动回 Pong
  成立（源码级成立），原生 WS 可以稳定存活。**设备实测：≥10s 连接不被 Host 断开。**
- 原生客户端主动心跳用于更早发现“链路黑洞”：建议 `pingInterval: 5, pongTimeout: 3`
  （若单位实测为 ms 则改为 5000/3000；**先实测单位**）。默认 30s 对 T4 断线太慢。
- 不需要、也无法在 ArkTS 层监听/发送 Ping/Pong；不要尝试用 `send()` 发 JSON 心跳冒充 Pong
  （DSH 的 heartbeat 关心 Pong 或任意收到帧，但应用层心跳会污染 mux 帧并可能触发 1008）。

### 2.3 permessage-deflate：OpenHarmony master 默认不 offer（利好，待实测）

- `websocket_exec.cpp:488-521`（`FillContextInfo`）只设置
  `info.options/port/protocols/fd_limit_per_thread` 与代理地址，**没有设置
  `info.extensions`**。
- lws `lib/roles/ws/ops-ws.c:1959-2004`（`rops_init_vhost_ws`）：无插件时
  `vh->ws.extensions = info->extensions;` → 为 `NULL`。
- lws `lib/roles/ws/client-ws.c:180-212`：遍历 `wsi->a.vhost->ws.extensions` 生成
  `Sec-WebSocket-Extensions`；列表为 `NULL` → **不发送该头**。
- `communication_netstack` 的 `BUILD.gn` 确实编入了 compression/deflate 目录并链接 zlib，
  但扩展列表由 `info.extensions` 决定；netstack 未传该字段。
- 结论：标准 `ws` 服务端只有在客户端 offer 时才协商 `permessage-deflate`，所以
  DSH 对原生客户端应回未压缩文本帧。**以 lead 抓到的握手
  `Sec-WebSocket-Extensions` 请求头 + 首帧能否解析为准。**

### 2.4 消息重组、文本/二进制、错误对象

- `websocket_exec.cpp:962-995`（`HandleRcvMessage`）：文本/二进制分别累积，按
  `lws_is_final_fragment(wsi)` 等到 FIN 才 emit 一条 `message`；`CreateMessagePara`
  文本→UTF-8 string，二进制→ArrayBuffer（`:846-870`）。**即 message 回调是完整消息，
  不是 WS 分片**（与 DSH 小帧 JSON 兼容）。
- 发送：`ExecSend` (`:727-755`) 把数据入队；libwebsockets 侧按 `userData->Push` 协议发送。
  上限见 `.d.ts:448-452`：单条 5,242,864 字节（5 MiB−16），超过报 401。
- 升级被拒：`LwsCallbackClientConnectionError` → `OnConnectError(COMMON_ERROR_CODE,
  GetHttpResponseFromWsi(wsi))` (`:329-336`)；`CreateError` (`:804-816`) 构造的 JS 错误对象为
  `{ code: 200 (COMMON_ERROR_CODE), data: "<HTTP status 字符串>" }`；`OnError` (`:872-887`)
  通过 `error` 事件发出。**`open` 不会触发**。
  → 在 ArkTS 里可尝试 `(err as { code: number; data?: string }).data` 读取 401/403；
  但 **`data` 不在 `BusinessError` 类型声明中，需设备实测**。更稳做法是先 `HEAD /` 探活。
- `open` 回调的 value 在 master 是 `{status, message}`（`:818-830`），API 26 另提供
  `openInfo`（`.d.ts:290-322, 576-585`：`{status,message,protocol?}`）。只有 101 成功
  才进 `LwsCallbackClientEstablished` (`:398-411`)。
- `headerReceive`：`LwsCallbackClientFilterPreEstablish` (`:347-396`) 会读响应头并 emit
  响应头 map；但**是否对非 101 的拒绝响应触发，需实测**。若触发，可看到
  `sec-websocket-extensions`（验证压缩是否被协商）与 `set-cookie`。
- `close` 事件：`LwsCallbackClientClosed` (`:413-432`) 同时可能再发 `error`（无状态码时）。
  上层必须对 `error`/`close` 做幂等，避免重复回调。

## 3. HTTP 关键结论（源码级，待设备确认）

### 3.1 自定义头：无过滤，直接进 libcurl `CURLOPT_HTTPHEADER`

`http_exec.cpp:396-405`：把 `options.header` 的每个键值对拼成 `"K: V"` 列表：

```cpp
397: std::for_each(context->options.GetHeader().begin(), context->options.GetHeader().end(),
400:     vec.emplace_back(p.first + ": " + p.second));
405: context->SetCurlHeaderList(MakeHeaders(vec));
...
1560: NETSTACK_CURL_EASY_SET_OPTION(curl, CURLOPT_HTTPHEADER, requestHeader, context);
```

全流程没有 header 白名单/黑名单。libcurl 允许 `Cookie`、`Origin`、`Referer`、
`Sec-Fetch-Site` 等自定义头。`http_request_options.cpp:68-70` 的 `SetHeader` 只是
`header_[key] = val`。
→ **自定义 Cookie/Origin/Referer/Sec-Fetch-Site 在实现层可行**；现有 `PairingApi.ets:90-100`
已传 Origin/Referer/Sec-Fetch-Site。仍需设备抓一次确认 `Cookie` 没有在 libcurl/更上层被
当作受限头丢掉（libcurl 默认不会）。

### 3.2 重定向

- 开源 master 的 `http_exec.cpp:1561` 仍然是无条件 `CURLOPT_FOLLOWLOCATION, 1L`；
  API 26 的 `maxRedirects` 字段**不在这个 master 快照里**（2025-09 快照早于 API 26）。
- 以本机 `.d.ts:389-400` 为准：`maxRedirects?: number`（since 23），默认 30，`0` 禁用，
  超过上限抛 `2300047`。
- 实现层 `CURLOPT_FOLLOWLOCATION=0` 时 libcurl 会把 3xx 当普通响应返回
  （`responseCode=3xx`，`Location` 在 `header['location']`）。**禁用后是返回 3xx 还是抛错，
  需设备确认**——`NativeHttp` 已按“返回 3xx 状态”处理，若实测抛错则补错误映射。
- 不开跟随重定向，是从根上避免“跨源重定向携带 Cookie”（我们每个请求都手动放 Cookie，
  一旦自动跟随就会把 Cookie 发给 Location 目标）。

### 3.3 Cookie 引擎与响应中的 Set-Cookie

- `http_exec.cpp:1564`：`CURLOPT_COOKIEFILE, ""` 启用 libcurl 内存 cookie 引擎（每个
  `HttpRequest`/curl handle 独立）。结合 `enableAutoCookie`（`.d.ts:1898-1917`，
  API 26，默认 false，仅同一实例内复用）说明：**没有跨 HttpRequest 的共享 jar**；
  与 ArkWeb 的 `WebCookieManager` 更是两套存储（华为开发者问答亦如此答复，见
  `docs-sources.md`）。
- `http_exec.cpp:447-461`：`response.cookies` 来自 `CURLINFO_COOKIELIST`，按
  `HttpConstant::HTTP_LINE_SEPARATOR` 拼接。**这是 libcurl cookie-list 行
  （`#HttpOnly_host\tFALSE\t/path\tFALSE\texpiry\tname\tvalue` 制表符格式），不是原始
  `Set-Cookie` 字符串**（Netscape cookie list）。
- `http_exec.cpp:1611-1637, 1663-1677`：响应头对象中 `set-cookie` 被替换成
  `string[]`（按 `\r\n` 拆分每条 `set-cookie_`）；`http_response.cpp:39-59` 的
  `ParseHeaders` 把**头名统一转小写**（`ToLower`），并把同名头放进 `header_` map（后者覆盖前者），
  但 `set-cookie_` 向量保留全部。
- `http_response.cpp:29-33` 把原始响应头拼进 `rawHeader_`；`OnWritingMemoryHeader` 每次
  完整头块结束时 emit `headersReceive`。
- **可操作结论**
  - 新增的 Cookie 抓取逻辑应优先读 `header['set-cookie']`（`string | string[]`），
    不要仅对 `response.cookies` 跑 `dsh-remote-...=...` 正则（curl cookie-list 的 name/value
    是制表符分隔，不是 `=`）。现有 `PairingApi.collectCookieRaw()` 把 `cookies` 与
    `JSON.stringify(header)` 拼在一起，实际命中的是 header，可继续用但建议改为结构化解析。
  - `header` 在运行时是 **Object（小写键）**，而 `.d.ts:2485-2499` 写“JSON format string”。
    现有代码 `typeof header === 'string' ? ... : JSON.stringify(header)` 两边都兼容，是对的。
  - 取 `content-type` 用 `header['content-type']`（小写）。
  - `HttpRequestOptions.header` 里的自定义头键名保持原样（libcurl 不区分大小写）。
- `http_exec.cpp:1523-1581` 其他关键选项：
  - `HTTP_METHOD_HEAD` → `CURLOPT_NOBODY=1`（`:1531-1533`）✅ HEAD 可用。
  - `CURLOPT_TIMEOUT_MS = readTimeout`、`CURLOPT_CONNECTTIMEOUT_MS = connectTimeout`
    （`:1566-1567`）→ `readTimeout` 是总时长（含连接/传输）。
  - `CURLOPT_USERAGENT` 默认值为 `HttpConstant::HTTP_DEFAULT_USER_AGENT`（`:1497`）；
    如需固定 UA 可在 header 里覆盖。
  - `CURLOPT_CUSTOMREQUEST` 直接取 `options.method`（`:1542`）。
- **连接复用**：master 没有 API 26 的 `reuseConnections/inactivityMs`；以 `.d.ts:424-454`
  为准（默认 true / 118s，按目标地址复用）。每请求 `createHttp()` + `destroy()` 是否
  清掉池化连接**需实测**；但文档说 `destroy()` 是停止任务/释放资源，并没有说清连接池。
- **并发**：源码层没有全局并发上限/队列；每个 HttpRequest 独立 curl handle。
  华为开发者论坛技术支持答复“不限制、不可设置、不按域名分配”（见 `docs-sources.md`）。
  这不是契约，应用层仍应自限并发。

## 4. 没有源码级证据、必须设备确认的点

| # | 待验证点 | 建议观察 |
|---|---|---|
| 1 | `supportOriginPort: true` 是否真的让 Origin 带 `:port` | 握手抓包 / DSH 日志 101 vs 403 |
| 2 | `options.header.Cookie` 是否真出现在 WS 握手 | wire / 中间 echo / DSH 是否 401 |
| 3 | 是否发送 `Sec-WebSocket-Extensions` | `on('headerReceive')` 的响应头 + 服务端日志 |
| 4 | 客户端是否自动回 Pong | 连接存活 ≥10s（Host 2s ping，4–6s 无活动就断） |
| 5 | 401/403 拒绝升级时的 `error` 对象 `data` 与 `openInfo`/`headerReceive` | 用错 Cookie / 错 Origin 各打一次 |
| 6 | `pingInterval/pongTimeout` 的单位与生效 | 设 5/3 或 5000/3000 看多久断开 |
| 7 | `maxRedirects: 0` 时 3xx 是响应还是异常 | 本地 302 端点，或 DSH 不存在该行为时自建临时 HTTP |
| 8 | `response.header['set-cookie']` 是 `string[]` 还是 string | 配对完成响应打印键类型（不打印值） |
| 9 | 大帧（>16KB / >64KB / 256KB）一次性 message 与完整性 | 用测试会话长响应；只记长度/hash |
| 10 | `destroy()` 后 TCP 是否复用 | `performanceTiming` / 服务端连接日志；或 `connectionExtraInfo.networkProtocolName` |
