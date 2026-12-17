# DSH Remote 传输架构与技术路线（未来 2–3 个版本）

> 状态：设计提案 v1.0（2026-12-17）
> 适用基线：DeepSeek Harness **0.3.0-rc.3**（安装包内 `@deepseek-ai/*` 各包版本一致）
> 目标读者：DSH Remote 客户端 / ArkTS 开发者、需要向 DSH 官方提出协议需求的人
> 范围：HarmonyOS 7 原生应用经官方局域网远程配对访问 DSH；第一版之后的传输优化路线

**阅读约定**

- 本文协议事实来自安装包内源码与随包 README 的静态核对；`@ai/` 是阅读位置缩写，指
  `…\resources\app.asar\dsh\node_modules\@deepseek-ai\`。行号以 0.3.0-rc.3 为准。
- 文中“**实测**”仅指第 2.4 节的本机静态尺寸统计与第 2.5 节的 Node 默认值探测；**没有**做真机、弱网或网络 RTT 实测。
- 第 6.5 节的“目标值”是待基线校准的 SLO 假设，不是实测结果。所有性能结论必须先由第 6 节的 benchmark 验证。
- 本文件是路线设计，不包含代码改动；`tools/bench` 仅设计，未实现。

---

## 0. 结论（TL;DR）

1. **官方浏览器路径已经做了不少优化，不要在客户端另起一套传输。** 同一条 `permessage-deflate` WebSocket 复用所有 Remote stream；HTTP 响应 gzip（等级 1）；插件 bundle 与资源带 `immutable` 强缓存；Host 每 2s 发 Ping，约两个周期无活动即终止；重连是指数退避 + 50%–100% 抖动；`offline`/`online` 事件已接入；`$stream()` / `$events` 有代际（generation）与重连监督。客户端另造平行通道会破坏鉴权、Host/Origin 信任栅栏和版本兼容，收益低、风险高。
2. **当前真正值得打的三处体验缺口**：
   - **首屏与冷启动**：Web 组合静态引用了 92 个 `dsh.client` 包，其中 91 个已有构建产物，`lib/client.js` 合计约 **10.66 MB**（未压缩，gzip-1 逐文件估算约 **2.88 MB**）；壳 `index-*.js` 459 KB（gzip-1 约 133 KB）。另有 WebView 引擎冷启动、index 动态渲染与 boot graph、首次按需 chunk。
   - **移动网络的“静默断链”**：Host 侧 2s 心跳只在约 4–6s 后清理死连接；**客户端没有主动心跳，也没有 Pong 超时**，浏览器 `online`/`offline` 在 Wi-Fi↔蜂窝切换时并不可靠。断链可能很久才被页面感知。
   - **重连后的重建成本**：每次重连都会重新打开全部逻辑流，`pluginEvents/follow` 重发完整图 baseline，快照流重发 opening snapshot；`$events` 的单向通知不重放；`connection/reset` 让 wired cache 重新拉取。
3. **第一版推荐架构：ArkTS 原生“壳与会话” + ArkWeb 承载官方 DSH UI。**
   - 原生负责：端点校验、官方配对请求状态机、Cookie 会话与安全存储、进入 ArkWeb 的 Cookie 注入、鉴权探活、前后台/网络切换、ArkWeb 预热、离线壳、观测。
   - ArkWeb + Host 下发的官方页面负责：HTML/boot graph、全部静态资源、`/api/*` unary RPC、`/api/remote.mux`、`$events`、所有流与重连。
   - 第一版**不用** `/connect` 的 API Cookie（单 socket 策略，关闭 socket 会同步吊销凭据），**不自建**配对/代理/HTTP 栈，**不缓存** index 与 `/api`。
4. **第一版就能独立做、且最值钱的事**（按优先级）：
   - 官方配对状态机 + 凭据管理（`app/entry/src/main/ets/core/pairing.ts` 已有纯函数基础，继续补齐状态与服务层，见 3.2/3.3）；
   - **配对等待期间预热 ArkWeb**：提前创建 WebView，用匿名资源（如 `/favicon.svg`）预热引擎与 TCP/TLS/HTTP 连接池，批准后秒切官方根页面；
   - **不重载的恢复**：保留 WebView 状态；网络切换/回前台时原生短路探活，必要时用官方 `online`/`offline` 事件路径强制一次快速重连；仍失败才回退 reload；
   - 首屏骨架、离线壳、清晰的二阶段状态反馈；
   - v1.1 再上 immutable 资源拦截缓存（必须被 benchmark 证明有收益）。
5. **需要 DSH 官方配合、优先级最高的一组**（P0/P1，详见第 4 节）：
   - 低成本的 P0 默认项：Node HTTP `keepAliveTimeout` 可配且推荐 30–65s（现在 5s）；已登录 index 显式 `no-store`、带 hash 壳资源配置 immutable；
   - 可观测的连接状态 + 嵌入方 `reconnect()` 桥（给 ArkWeb/原生壳一个稳定入口，替代合成 DOM 事件）；
   - **客户端活性检测**（客户端 Ping/应用层心跳 + Pong 超时）与更快的断链判定；
   - 配对状态推送或长轮询（现在是 2s 轮询，最多白等一个周期，还受 429 `slow-down` 限制）；
   - `$events`/通知的序号 + 有界重放（event cursor / 小 resume token），以及小帧合并、压缩阈值调优；
   - 把 `window.__DSH_TRANSPORT__` 明确成可用的嵌入传输契约（之后再谈原生 WS、二进制帧、zstd、HTTP/2/3、QUIC 迁移）。
6. **安全底线**：只用官方 pairing / QR / token 凭据；Cookie 是 authority-bound 的 owner bearer，原样保存、`HttpOnly` 不可读回；禁止 localhost 反向代理、禁止“接受所有证书”、禁止缓存 index 与 API；明文 HTTP 只适合受信局域网，界面必须明示；未来 HTTPS 走官方 `--tls-cert/--tls-key` 或 TLS 终止反向代理，换 scheme 意味着重新配对。
7. **“比浏览器更快更稳”要先定义基线**：B0＝同一手机、同一网络、同一 Host 上用系统浏览器打开官方 DSH；B1＝DSH Remote v1。LAN 上 RTT 只有几毫秒，v1 的增量主要来自“免登录摩擦、免重载恢复、预热、准确断链恢复”，不是重新发明 TCP/WS。先用第 6 节的 harness 测出 B0，再决定是否值得投入原生传输；目标建议见 6.5。

---

## 1. 协议事实基线

### 1.1 端点清单（官方 0.3.0-rc.3）

| 方法与路径 | 准入 | 作用与关键事实 |
|---|---|---|
| `POST /pairing/request` | `anonymous`（仍过 Host/Origin 源检查） | 申请配对。`Content-Type: application/json`，body `{ "id": "<uuid>", "secret": "<43 位 base64url>" }`，`id`/`secret` 为浏览器生成、`.strict()` 校验，body ≤ 1024 B；成功 200 返回 ticket；限流/池满 429 `{status:"busy"}`；插件停用/不存在 404 或 503。`pairing-routes.ts:13-15,33-42,65-110` |
| `POST /pairing/status` | 同上 | 轮询同一 `{id,secret}`。200 的 `status` 为 `pending`、`denied`、`cancelled`、`expired` 之一；**获批后 200 `{status:"completed"}` 且 `Set-Cookie` 只在响应头**；过频 429 `{status:"slow-down"}`；不可用 503。`pairing-routes.ts:111-125`、`pairing-requests.ts:143-159` |
| `POST /pairing/cancel` | 同上 | 同一 body；撤回未收集的申请；已交付/已拒绝不撤回；已 `completed` 时仍可能返回 `completed`。`pairing-requests.ts:150-159` |
| `POST /?login=qr` | `anonymous` + 源检查 | 官方二维码登录兑换：`Content-Type: text/plain`，body 是 URL fragment 里的 43 位一次性凭据；要求 `Host` 等于 advertised URL 的 host；成功 **204 + Set-Cookie**；重复/过期 410；body >43 B → 413。`host-route.ts:39-119`、`src/index.ts:129-165` |
| `GET /?token=…` | Token provider | 官方 launch token 浏览器登录：成功 303 + Cookie；无效 401。token 是进程启动凭据，重启失效。`dsh-host-authentication-token/README.md:40` |
| `GET /connect?token=…&interactions=answer\|none` | `anonymous` + 源检查 | **API 调用方**的 token 换取：302 到 mux 并签发独立 API Cookie。**每个 API Peer 只允许一条 `/api/remote.mux`，关闭 Socket 会同步吊销该 Cookie**；页面/WS 并发或 reload 会踩坑。**DSH Remote 的 ArkWeb UI 不要用它。** `dsh-host-authentication-token/README.md:48`、`:61` |
| `GET` / `HEAD` `/` | 根路由 `anonymous`，内部再验 Cookie | 无 Cookie/无效：**401** 登录页（QR 模式 `?login=qr` 才 200）；有有效 Cookie：**200 index**（动态渲染 `__DSH_BOOT__`、`__DSH_REMOTE_ACCESS__` 快照），HEAD 无 body。`dsh-client-remote-connection/src/index.ts:168-219`、`dsh-api-gateway/...` 访问快照见 `dsh-api-remote-access/README.md:48` |
| `POST /api/<endpoint>` | `required`（Cookie + 源检查） | 所有 **unary Remote RPC**：`Content-Type: application/json`，body `{"type":"client-request","rpcId":"<uuid>","method":"<namespace/method>","payload":{...}}`；响应 `server-response` JSON，或带字节附件时 `multipart/form-data`（`metadata` + `bytes-N` parts）。无 batching。`dsh-client-connection/src/client/rpc.ts:34-67`、`rpc-host.ts:237-326` |
| `/api/remote.mux`（WebSocket Upgrade） | `required`（Cookie + 源检查） | **唯一**的 Remote stream 物理通道，所有逻辑流复用；文本 JSON 帧；binary 帧会被 1003 关闭；重复 `open` 同一 `streamId` 或非法帧会 1008 关闭连接。`dsh-api-gateway/src/stream-protocol.ts:8,235-258,265-316`、`stream-server.ts:200-211,255-277` |
| 其它 `/api/...` 精确路由 | `required`，且只允许 owner Peer | 文件上传（流式）、session log 下载、原始字节等；路径与行为由各插件注册。非 owner 一律 403。`dsh-client-connection/src/rpc-host.ts:151-166` |
| `/plugins/??…&rev=…`、`/plugins/<pkg>/client.<name>.js?rev=…` | `anonymous` + 源检查 | 启动 combo / 按需 chunk；`cache-control: public, max-age=31536000, immutable`。组合 URL 超过 3 KiB 会切分。`dsh-client-modules/README.md:39,123,129`、`src/index.ts:210,1300-1338` |
| `/plugins/<pkg>/assets/<带 hash 文件名>` | `anonymous` + 源检查 | 图片/字体等，immutable + 内容 revision；SVG 响应还带 CSP。同上 |
| `/assets/index-*.js`、`*.css`、字体、图标（dist） | `anonymous` + 源检查 | 壳资源；**除 index 外**都带 `cache-control: no-cache` + 弱 ETag，可 304。`dsh-host-frontend-static/src/index.ts:91-123`、`README.md:48` |
| `pluginEvents/follow`（逻辑流，不是 HTTP 路由） | 同 mux | 通过 Remote mux WS 的长流，先 `baseline` 全图（含同步配置）再 `graph`/`rebuilt`；**不是 SSE**。每次重连都重发 baseline。`dsh-client-hmr/README.md:62`、`dsh-client-modules/README.md:129` |
| `/pairing/client.js` | `anonymous` + 源检查 | 匿名登录页的配对脚本，非 App 必需。 |

> 注意：DSH 官方 Web 组合**没有**常驻 SSE；`dsh-client-hmr` 也是 Remote mux WS 上的一个逻辑流。唯一“常驻轮询”是配对的 `pairing/status`（默认 2s）与 owner 设置页的配对列表刷新。

### 1.2 认证、Host/Origin 信任栅栏与 Cookie

- **Host fence**：所有 HTTP 与 upgrade 先过 `isTrustedApiRequest`。`Host` 必须是 loopback、监听器 bind 的 IP 字面量（任意端口），或 `trustedHosts`（精确 `host:port` 或省略端口匹配任意端口）。`Sec-Fetch-Site: cross-site` 直接拒绝；带 `Origin` 时必须与 Host 同 authority（`null` 拒绝）；**没有 Origin 是允许的**（非浏览器/原生客户端友好）。`dsh-client-connection/src/api-request-trust.ts:121-151`。
- **upgrade 拒绝**以原始 HTTP 401/403/503 写回并 `Connection: close`、`Cache-Control: no-store`；路由未注册（如 Host 启动尚未 ready 时）直接 destroy socket。`dsh-host-webserver/src/index.ts:690-743`。
- **Remote 浏览器 Cookie**（pairing/QR 签发）：
  - 名称 `dsh-remote-<base64url(sha256(authority))>`，值 `v{1,2,3}.<base64url(JSON)>.<base64url(HMAC-SHA256)>`；authority 绑定监听协议 + Host（含端口）；HTTP 与 HTTPS 凭据隔离。
  - 属性：`Max-Age`（按 `cookieMaxAgeDays` 计算，默认 30 天）、`Path=/`、`Expires=…`、`HttpOnly`、`SameSite=Strict`；仅 HTTPS 时加 `Secure`。
  - `dsh-client-remote-connection/src/remote-auth.ts:156-158,245-252`；默认 `cookieMaxAgeDays=30` 见 `src/index.ts:74`。
  - 同一 login 的请求与 WebSocket 共享同一个 live Peer（owner）；Cookie 续期保留 login 身份；**配对审批即 owner 全权**（文件/终端/会话）。
  - 过期是绝对期限；不自动续期。设备管理里“退出登录”可撤销该 login（`browserLogout` 默认 `revoke`），之后受保护路由 401、已建立 WS 会被关闭（README:51-53,159）。
- **Token Cookie** 是另一套 provider；`/connect` API Cookie 与页面 Cookie 同名机制（authority-specific）但 Peer 生命周期不同（单 socket、关即吊销）。
- **Cookie 大小**：v2 值含 JSON payload + HMAC，量级为数百字节（未精确测量）；随每个 HTTP 请求与 WS upgrade 发送。

### 1.3 Remote mux 帧与事件流

`/api/remote.mux` 全部是文本 JSON，`streamId` 是客户端为每个逻辑流生成的随机 UUID（`stream-client.ts:160`）。

客户端 → Host：

```json
{"type":"open","streamId":"<uuid>","endpoint":"<namespace/method|$events>","payload":{"args":{}}}
{"type":"item","streamId":"<uuid>","value":{...}}
{"type":"end","streamId":"<uuid>"}
{"type":"cancel","streamId":"<uuid>"}
```

Host → 客户端：

```json
{"type":"item","streamId":"<uuid>","value":{...}}
{"type":"error","streamId":"<uuid>","error":{"code":"gateway/...","message":"...","details":{}}}
{"type":"end","streamId":"<uuid>"}
```

- 校验是 **exact keys**：`item` 可省略 `value`（顶层 `undefined`），但多出未声明字段即非法；非法帧/重复 `open` 关闭 socket（1008），binary 帧关闭（1003）。已完成流的迟到 `item`/`end`/`cancel` 被丢弃；未知 `streamId` 被忽略。`stream-protocol.ts:265-316`、`stream-server.ts:200-277`。
- `$events` 内部流：客户端 `open` payload `{args:{}}`；首项必为
  `{"type":"ready","clientId":"…","host":{"home":"…"}}`，然后 `emit` / `waterfall` / `cancel`。`waterfall` 的回复走 **HTTP unary** `$events/result`（`{args:{clientId,eventId,outcome}}`），不走 WS。`remote-events.ts:124-229`、`stream-protocol.ts:34-96`。
- 只有 `$events` 的 `ready` 会发布 Connection generation 并触发 `onConnected`；没有 `$on` 监听器也会开 `$events`（answering Client）。
- 单向 `emit` 通知**不重放**；重连时“仍 pending 的 waterfall 会按原 `eventId` 重投给新 answering generation”，并在 `ready` 之前投递（README:92、`api-gateway/src/index.ts:563-568`）。需要可靠恢复的状态由各域自己提供 baseline/query/cursor（journal、snapshot 等）。
- 下行写队列是**连接级 FIFO**：所有流的 `item` 按源产生顺序进入同一队列；未写字节超过 `streamOutboxBytes=1,048,576` 时，**整条连接所有流一起暂停读取源**；单流上行队列上限 `streamInboxBytes=262,144`，超出令该流以 `gateway/uplink-overflow` 失败。`stream-server.ts:165-175,343-399,415-455`。
- 心跳：Host 每 `websocketHeartbeatIntervalMs=2000` 发 Ping；Pong、任意收到帧、或一次未立刻完成的 downlink 写都会重置“有活动”；连续两个周期无活动则在下一个 tick `terminate()`（默认最迟约 6s 边界）。**客户端不会因“服务端不回 Pong”而主动断开，因为浏览器 WebSocket API 既不能发 Ping，也不能观测 Ping/Pong。**

### 1.4 关键默认参数速查

| 类别 | 参数 | 默认 | 证据 |
|---|---|---|---|
| 配对 | `cookieMaxAgeDays` | 30 天 | `dsh-client-remote-connection/src/index.ts:74` |
| 配对 | `ticketLifetimeMs`（QR） | 120,000 ms | 同上 `:78` |
| 配对 | QR `pollIntervalMs`（设置页状态） | 1,000 ms | 同上 `:79` |
| 配对 | `pairing.requestTtlMs` / `maxRequests` / `requestIntervalMs` | 300,000 ms / 32 / 1,000 ms | 同上 `:81-83` |
| 配对 | `pairing.pollIntervalMs` / `requestTimeoutMs` / `maxRetries` / `retryMaxDelayMs` | 2,000 / 10,000 / 3 / 10,000 ms | 同上 `:84-87` |
| 连接恢复 | `backoffBaseMs` / `backoffFactor` / `backoffMaxMs` | 500 / 2 / 10,000 ms | `dsh-client-connection/src/recovery-config.ts:31-38` |
| 连接恢复 | `generationReadyWarnMs` / `generationReadyTimeoutMs` | 3,000 / 15,000 ms | 同上 |
| 连接恢复 | `followBrowserNetwork` | true | 同上 |
| 实际退避 | attempt n 的 cap = min(10000, 500×2^(n-1))，实际 delay = cap×[0.5,1) | 250–500 / 500–1,000 / 1,000–2,000 / 2,000–4,000 / 4,000–8,000 / 5,000–10,000 ms | `client/connection.ts:144-152` |
| Gateway | `websocketHeartbeatIntervalMs` / `streamInboxBytes` / `streamOutboxBytes` / `websocketCompression` | 2,000 / 262,144 / 1,048,576 / `'deflate'` | `dsh-api-gateway/src/index.ts:148-150,222-228` |
| WS 压缩 | `permessage-deflate`，zlib level 1，context takeover（默认）；仅 Host 下行帧 JSON 文本长度 **≥ 1,024 字符**才压缩；上行由对端决定 | — | `stream-server.ts:81-86,380-382`；`README.md:41,97` |
| HTTP 压缩 | `compression: 'gzip'`，level 1，threshold 1024（仅已知 Content-Length 时生效；chunked/流式响应直接有资格）；不压 SSE、Range；multipart 可压 | 随 Web 组合默认开启 | `dsh-web-app/cordis.patch.yml:209-211`、`dsh-host-webserver/src/index.ts:313-341` |
| HTTP body | `maxRequestBodyBytes` | 300 MiB（默认图片上限 200 MiB 的 base64 余量） | `dsh-client-connection/src/http-bridge.ts:15`、`src/index.ts:73-99` |
| Host 监听 | 拒绝 wildcard；默认 `host: 127.0.0.1`、`port: 3080`，`compression` 随 web 组合为 gzip | — | `dsh-host-webserver/src/index.ts:434-440`、`dsh-web-app/cordis.patch.yml:202-211` |
| Node HTTP 默认 | `keepAliveTimeout` 5,000 / `headersTimeout` 60,000 / `requestTimeout` 300,000 ms；WebServer **未覆盖** | 本机随包 Node **v24.22.3** 实测 | 对 `dsh-host-webserver` 搜索无 `keepAlive*`；`http.createServer()` 默认值打印 |

### 1.5 与嵌入/原生相关的官方导出面

- `dsh-api-gateway` 的 `./stream-protocol` 明确写着“supplies the shared Remote stream framing and parser to **native Desktop callers**. These callers use the same authenticated WebSocket endpoint as the browser client.”（README:112）——这是官方存在原生 WS 调用方的先例，也是未来做原生传输时最值得对齐的协议层。
- 客户端 `installConnection` 读取 `globalThis.__DSH_TRANSPORT__`（`ClientTransportHooks`）：`fetch`、`createWebSocket`、`streamBaseUrl`、`rpc`、`openStream`、`loadBundle`、`resolveAsset`、`ownsHost`（`dsh-client-connection/src/client/index.ts:86-127,229-356`；`stream-client.ts:540-547`）。Desktop 与 Worker 预览在用，但**不是面向第三方嵌入方承诺的稳定 API**；v1 不应依赖它。
- `dsh-client-file-upload` 另有 pre-Cordis 的 `__DSH_FILE_UPLOAD__` hook（README:45）——说明“全页面网络”还有绕过 `__DSH_TRANSPORT__` 的路径，若官方要支持原生传输，必须把这些洞补齐。
- 页面级数据：`__DSH_BOOT__`（全量插件图，含 synced config）由 `client-modules` 注入；访问快照 `__DSH_REMOTE_ACCESS__` 由 remote-access 注入 index（owner 页面为 `{type:'baseline',owner:true}`），所以 **index 是按 Peer 定制的，不能跨 Peer/跨登录缓存**（`dsh-api-remote-access/README.md:48`、`client-modules/README.md:129`）。

---

## 2. 现状链路时序、资源与瓶颈假设

### 2.1 首次配对与冷启动（B0 浏览器 / B1 ArkWeb 相同的主路径）

```mermaid
sequenceDiagram
    autonumber
    participant App as ArkTS 原生
    participant Host as DSH Host :3080
    participant WV as ArkWeb / 官方 DSH Client
    App->>Host: HEAD /favicon.svg（匿名探活，无 Cookie）
    Host-->>App: 200；若 Host 不被信任则 403
    App->>Host: POST /pairing/request id + secret
    Host-->>App: 200 ticket：code、authority、expiresInMs、pollIntervalMs 等
    Note over App: 展示 8 位配对码 + 倒计时<br/>同时预热 ArkWeb（匿名资源）
    loop 每 pollIntervalMs（默认 2s）
        App->>Host: POST /pairing/status id + secret
        Host-->>App: 200 pending 或 429 slow-down
    end
    Note over Host: 电脑端已登录浏览器<br/>Settings → Remote connection → 允许
    App->>Host: POST /pairing/status
    Host-->>App: 200 completed + Set-Cookie（仅响应头）
    App->>Host: HEAD /（带 Cookie，原生验证）
    Host-->>App: 200
    App->>WV: 注入 WebCookieManager 后 loadUrl(origin + "/")
    WV->>Host: GET /（Cookie）
    Host-->>WV: 200 index + __DSH_BOOT__ + __DSH_REMOTE_ACCESS__（gzip）
    WV->>Host: GET /assets/index-*.js / *.css（no-cache + ETag）
    WV->>Host: GET /plugins/??…&rev=…（bootstrap + 应用 combo，immutable，gzip）
    WV->>Host: 按需 client.<name>.js?rev=…、字体、assets（immutable）
    WV->>Host: GET /api/remote.mux（Upgrade，Cookie + Origin）
    Host-->>WV: 101 + permessage-deflate
    WV->>Host: open $events（args 为空对象）
    Host-->>WV: item ready（clientId、host.home）
    Note over WV: Connection generation 发布 → connected
    WV->>Host: open pluginEvents/follow、session/workspace/journal/…（各自 open）
    Host-->>WV: baseline / 快照 → 增量
    WV->>Host: 周期 unary POST /api/<endpoint>（操作、设置、列表）
```

要点：

- 配对申请与审批的往返粒度由 `pollIntervalMs=2000` 决定：审批提交后，App 侧最坏还要等接近一个轮询周期才拿到 Cookie。轮询太快会 429 `slow-down`，反而更慢。
- **浏览器在 GET `/` 前没有“已验证 Cookie”的一步**；无 Cookie 会先收到 401 登录页（HTML，`no-store`），Token 登录再 303 → Cookie → 根页面。原生 App 可跳过这一步：先原生验证再直载根页面，避免登录页闪烁。
- 静态资源顺序：index 内注入的 `client-modules` 会放 `window.__ModuleLoader__` facade、advisory preload、**parser-blocking 的 bootstrap combo**、以及 `__DSH_BOOT__`；然后壳 `index-*.js` 启动，应用 combo 下载并注册所有插件工厂（工厂 body 懒执行，首次使用才 materialize），动态 chunk 首次用到才下载（`client-modules/README.md:39,43,123,129`）。
- 首次交互（可输入/可点）通常早于 `$events` ready；但“数据可用”要等 baseline RPC / 流。因此 benchmark 必须把“首帧 / 壳可用 / WS ready / 首份数据”分开定义（见第 6 节）。

### 2.2 断线与重连时序（官方现有行为）

```mermaid
sequenceDiagram
    autonumber
    participant WV as DSH Client (页面内)
    participant Mux as RemoteStreamMuxClient
    participant CC as ConnectionController
    participant Host as DSH Host
    Note over Host: 无 Pong/无活动约 2 个周期（默认≈4–6s）后 terminate 旧 socket
    Host-->>WV: TCP FIN/RST → ws close/error（链路黑洞时可能迟到很久）
    WV->>Mux: socket lost
    Mux->>Mux: failAll(RemoteStreamSocketLostError, code=gateway/carrier-lost)；各 $stream 收到 carrier failure
    Mux->>CC: $events generation source 结束
    CC->>CC: 撤回 generation；attempt++；等待 cap 的 50%–100%
    CC->>Mux: onReconnectRequested → streams.reconnect()（关旧 socket 4000，仅发起 1 次新连接）
    Mux->>Host: 新 WS /api/remote.mux
    Host-->>Mux: 101
    Mux->>Host: open $events
    Host-->>Mux: ready → 新 generation 发布；connection/reset 触发 wire 缓存重拉
    Mux->>Host: 此前所有 $stream 在新 generation 后重新 open（快照/游标）
    Host-->>Mux: opening snapshot / journal catch-up → 增量
```

- `ConnectionController`：`start()` 后循环；generation source 结束/报错 → 等 `backoffDelay(attempt)` → `onReconnectRequested` → 新 attempt。`ready` 到达才 `attempt=0`、`connected`；`ready` 之前先等物理 socket；`generationReadyTimeoutMs=15s` 未 ready 即取消该 generation（`client/connection.ts:252-273,293-327`）。
- `reconnect()`（手动）：`attempt=0`、立即 abort 当前源或重试等待、进入 `connecting`，不等待 backoff（`:117-126`）。
- `setNetworkAvailable(false)`：abort 当前 generation/retry 等待并 `disconnected`；`true`：`attempt=0`、`immediateRetry=false`，从 500ms cap 档重新开始（实际 250–500ms 首次重试）。只有 `followBrowserNetwork=true` 时绑定 `window` 的 `online/offline`（`client/index.ts:209-222`）。（若 Host 在 `connection.recovery` 中关了它，合成事件不生效；见 3.5 的回退。）
- `RemoteStreamMuxClient.reconnect()` 每次只发起一条新 socket；旧 socket 上全部逻辑流立即失败（不重试）；`$stream()` 会等 `connection.generation` 变成“新的非旧 generation”再 reopen，避免 opening item 抢在 `$events` ready 前面（`remote-stream.ts:175-218`）。
- 重连成功的判定是 `$events` ready，不是 socket open。`pluginEvents/follow`、各 journal/snapshot 流在 ready 后重新基线；**重连的“数据恢复”时延可能远大于“WS ready”**，benchmark 要分别记录。

### 2.3 其它登录路径（为什么第一版不选）

| 路径 | 机制 | 对 App 的评价 |
|---|---|---|
| **配对申请 + owner 批准**（推荐） | 应用生成 id+secret → `pairing/request` → 8 位码 → 电脑端设置页允许 → `pairing/status` 返回 Set-Cookie | 不需要摄像头/令牌；不依赖 `publicUrl`；电脑端必须在线且有已登录会话；默认 5 分钟 TTL、2s 轮询。**v1 主路径** |
| **官方登录二维码**（后续可选） | 电脑设置页生成 QR：`{advertisedUrl}/?login=qr#<token>`；扫码后对 `/?login=qr` POST `text/plain` 43 字节 → 204 + Cookie | UX 最顺，但要求 advertised URL 是非 loopback 且可达、QR 默认 120s；扫码器要处理 fragment；一次性、可能被其他扫码器抢先兑换。**v1.1 可选** |
| Token 登录链接 | 粘贴 launch token 或整条登录链接；`GET /?token=…` → 303 + Cookie | token 是进程级、可重用、权限最高；重启失效；不应由 App 记录或展示。**只在用户主动粘贴时作为官方回退** |
| `/connect` API 凭据 | curl/脚本用 launch token 换 API Cookie + 302 到 mux | **不要用于 ArkWeb UI**：每个 API Peer 只允许一条 mux，关闭即吊销 Cookie；与页面刷新/多标签/网络切换天然冲突。 |
| 自建配对 / 伪造 Cookie / 本地代理 | — | **禁止**（第 5 节）。 |

### 2.4 首屏资源静态统计（本机脚本实测：解包文件大小与逐文件 gzip-1，非网络实测）

| 项目 | 未压缩 | gzip-1（逐文件） | 说明 |
|---|---:|---:|---|
| Web 组合 `cordis.patch.yml` 引用的 `@deepseek-ai/*` | 120 个包名 | — | 其中 92 个 `package.json` 声明 `dsh.client`；91 个有已构建 `lib/client.js` |
| 这 91 个 `lib/client.js` 合计 | **10,661,635 B**（≈10.17 MiB） | **2,884,486 B**（≈2.75 MiB，ratio 0.27） | 应用 combo 的启动条目；**并非所有行都一定启用**；动态 chunk 另计；逐文件 gzip 与 combo 整体 gzip 有偏差 |
| 壳 `assets/index-DhwETCdw.js` | 459,556 B | 133,221 B | Vite 构建；`no-cache` + 弱 ETag |
| 壳 `assets/index-B-Ft6Qw2.css` | 4,242 B | — | 小 |
| `dist` 总计 | 857,964 B | — | 含 3 个 Montserrat woff2（各约 61–62 KB）与图标/字体等；字体按需 |
| `window.__DSH_BOOT__` / 注入 index | **未测** | — | 由 100+ Loader 行、同步配置、资源行组成；必须用 HAR/响应长度实测 |
| index（已登录根页面） | **未测** | — | 每次动态渲染；**无显式缓存头**（对比：登录页 `no-store`；文件 `no-cache`） |

来源：对 `dsh-web-app/cordis.patch.yml`、各 `package.json` 的 `dsh.client`、`lib/client.js` 与 `dsh-web-frontend/dist/` 的统计脚本；版本 0.3.0-rc.3。**结论只能作为“首屏负担假设”**：无论启用子集如何，启动 combo 是数 MB 级 JS，需要重点实测。

### 2.5 瓶颈假设（待 benchmark 验证；按预期影响排序）

| # | 假设 | 已有证据 | 验证方法（第 6 节） |
|---|---|---|---|
| H1 | **冷启动 JS 体积与解析执行**主导首次可交互时间 | 上表 10.66 MB 应用条目、459 KB 壳、boot graph | Resource Timing：请求数/字节/压缩后字节；`performance`/FCP；CPU profile；对比 B0/B1 |
| H2 | WebView 引擎冷启动 + 登录页往返可被原生预热隐藏 | 当前浏览器先 401 登录页/输入 token；无原生嵌入 | 测 `app 启动→onPageBegin→FCP`，以及预热前后差值 |
| H3 | **配对轮询粒度**带来最多约一个 `pollIntervalMs`（默认 2s）的额外等待 | `pairing/status` 无长轮询；过快 429 | 记录 `approve 时刻→收到 completed`；统计 429 次数 |
| H4 | **客户端无主动心跳**：切网/黑洞时页面可能长时间不知道已断 | 服务器 Ping/Pong 只在 Host 侧；浏览器 WS API 无 ping；`connection` 只监听 close/online/offline | 黑洞/切网场景：断链发生→`ws close`→原生探活→reconnect 完成的时间；对比有无合成事件 |
| H5 | **重连重建放大**：所有流重开 + baseline + `connection/reset` 重拉，可能有突发流量与慢恢复 | stream-client 行为、hmr baseline、`connection/reset` 注释、journal/snapshot 语义 | reconnect 后 0–10s 的 WS 帧数/字节、RPC 数、首份数据时间；`pluginEvents` baseline 大小 |
| H6 | HTTP/1.1 逐调用 POST、无请求压缩/批处理；Node 默认 5s keep-alive 让间隔 >5s 的 RPC 重新握 TCP | RPC 一次一 POST；Node 默认；无 batching 入口 | pcap + Resource Timing：连接复用率、TCP/TLS 次数、请求/响应字节；并发 RPC 数（Chromium 每源 6 连接上限） |
| H7 | **小帧开销 + 压缩阈值**：每个 `item` 都带 UUID `streamId` 与 JSON 包装；<1024 字符的 token 增量不压缩 | `stream-server.ts:358-399`、`stream-client.ts:239,429` | 拦截 WS 计数：每 1k token 的帧数、平均帧长、压缩后字节；同一回复在 B0/B1 一致 |
| H8 | 连接级 outbox 导致**慢流 HoL**：一条长输出把 1 MiB 队列顶满时所有流暂停；无优先级 | `backlogDrained`/`streamOutboxBytes` | 弱网（1 Mbps/2% loss）下并发“长输出 + 打开会话/加载列表”，看其它流延迟与错误率 |
| H9 | **缓存命中不稳定**：壳资源每次 `no-cache` 304；index 动态；WebView 缓存被清/首次装/升级后回源；combo 在 Host 重启后 revision 稳定可命中 | frontend-static、client-modules | 冷/热启动请求计数与 304 数、cache hit bytes；清缓存对照 |
| H10 | **明文 HTTP 的安全缺口**（不是性能项）：Cookie/内容可被同 LAN 嗅探/ARP 欺骗；Cookie 无法 `Secure` | `remote-auth.ts:250-251`；README:83 | 安全评审 + 抓包确认；不使用公网；未来 TLS |

---

## 3. 第一版：原生可独立完成、应预留的架构边界

### 3.1 职责划分（推荐）

| 层 | 负责 | 不负责 |
|---|---|---|
| **ArkTS 原生 · 会话/配对** | 端点规范化与最近主机；官方 `pairing/request`、`status`、`cancel` 状态机；`id/secret` CSPRNG 生成与内存生命周期；`Set-Cookie` 捕获；安全存储；`HEAD /` 鉴权验证；401/吊销后清凭据与重配对；倒计时/重试/取消 | 不签发/不伪造 Cookie；不调用 `/connect`；不做 QR（v1）；不解析 Cookie 内部 payload 做授权判断 |
| **ArkTS 原生 · 生命周期/网络** | 网络能力监听（`connection`）；前后台；探活（短超时、single-flight）；ArkWeb 预热；离线壳；在必要时通过官方 DOM `online/offline` 路径或 reload 触发恢复；debug 观测 | 不写第二套重连循环；不直接操作页面内部 store；不在后台强行保活/重连风暴 |
| **ArkWeb + Host 下发页面** | ArkWeb 引擎（HTTP keep-alive、permessage-deflate、Cookie 自动携带、WS Ping/Pong 自动响应）；index/boot；全部官方 UI；`/api` RPC；`/api/remote.mux` 与逻辑流；官方重连；HMR 图同步；文件上传/下载 | 不注入自定义传输；不拦截 `/api`；不信任不可信页面 |
| **宿主部署（用户）** | 以 `--host <LAN IP>` 启动（必要时 `--trusted-host`、`--port`）；可选 `--tls-cert/--tls-key` 或 TLS 反向代理；Guest Wi-Fi 隔离 | wildcard 被明确禁止（`host-webserver/src/index.ts:434-440`） |

**为什么把配对/会话/生命周期放原生**：这三块是最稳定的协议面（`pairing/*`、Cookie、`HEAD /` 语义变化慢），且需要系统能力（安全存储、网络监听、生命周期、探活）；后续如果换成原生 UI 或原生传输，它们完全可复用。**为什么 UI/数据协议继续由 Host 下发**：它们变化快（`exact keys` 帧、typert、100+ 插件、synced config、HMR 重建），ArkWeb 直接跑 Host 发布的页面天然与 Host 同版本；原生重写会把版本兼容负担全揽过来。**这也回答了“哪些逻辑放原生利于未来演进”**：稳定、安全、系统相关 → 原生；协议/UI 易变 → Host 页面。

### 3.2 配对状态机（v1）

当前 `core/pairing.ts` 已有纯函数：凭据生成（48 随机字节 → UUIDv4 + 43 位 base64url）、ticket/status 校验、8 位码校验、重试延迟、Cookie 提取、`cookieValueForWeb`。建议的完整状态机（服务层，不放在 ArkUI 组件里）：

```
Idle
 └─(输入/恢复 origin)─▶ Probing ──200 / 401──▶ Unpaired ──▶ Requesting
                         │  403 Host 不信任 → UntrustedHost
                         │  连接失败/超时 → Offline（可重试）
                         ▼
                    Requesting ──200 ticket──▶ AwaitingApproval
                         ├─429 busy → Busy（用户重试；遵守 requestIntervalMs）
                         ├─404 → UnsupportedHost（版本/插件不匹配）
                         └─5xx/超时 → 按官方重试预算 backoff 后重试
                    AwaitingApproval ──poll──▶ {pending}
                         ├─pending → 等 pollIntervalMs 再 poll（单飞）
                         ├─429 slow-down → 等 pollIntervalMs（不立即打）
                         ├─completed + Set-Cookie → Verifying
                         ├─denied/cancelled/expired → 终态 → 清理 secret
                         └─本地倒计时到期 → 最后一次 status/cancel 确认 → 终态
                    Verifying ──HEAD / 200──▶ Verified ──写安全存储→注入 WebView→Bootstrapping
                         ├─401/403 → PairingExchangeFailed（保留 ticket 至服务端终态再重试，不重复申请）
                         └─网络/5xx → 按预算重试 HEAD/status
                    Bootstrapping ──页面/WS 就绪──▶ Online
                    Online ──断链/网络变化/回前台──▶ Recovering
                    Recovering ──探活成功且页面恢复──▶ Online
                         ├─仍失败 → 走官方重连；超过宽限 → reload 回退
                         └─探活失败 → Offline（指数退避探活，前台限定）
                    Online/… ──HEAD / 401──▶ AuthRequired（清 cookie → Unpaired）
```

关键规则（与官方实现对齐，细节均有源码依据）：

1. **凭据生成**：`id` 为 UUIDv4，`secret` 为 43 字符 base64url（32 随机字节），使用系统 CSPRNG（`cryptoFramework` / `@ohos.security.cryptoFramework` 的随机接口；源码已有 `credentialFromRandomBytes`，需由安全随机源供 48 字节）。**配对码不是凭据**，只用于人眼对照；`secret` 永不显示/日志/持久化。
2. **只保留一个活动 ticket**；每次创建前先 `prune` 语义：新 id 会生成新申请，旧申请直到 5 分钟 TTL 才从 Host 消失（电脑端可能残留旧行）；App 退出时若可行应 best-effort cancel；进程被杀后**不要恢复旧 ticket**（v1 简化），重新申请即可；`maxRequests=32` 与 `requestIntervalMs=1000` 由 Host 限流。
3. **创建幂等**：用同一 `id/secret` 重发 `request`，Host 返回保留的 ticket，不延长 expiry、不改变状态；因此创建请求超时/响应丢失时可以安全重试；但如果响应已经指示了终态，不得用同一 id 重启。
4. **校验 ticket**：`id/secret` 回显一致；`code` 满足 `[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}`；`authority` 与本地 origin 一致（小写比较；HTTPS 时注意 scheme）；`sourceIp` 为 string 或 null；`expiresInMs`、`pollIntervalMs` 为正整数。不一致 → 协议错误，不显示配对码、不进入等待。
5. **轮询**：单飞；每次收到响应后再 `setTimeout(pollIntervalMs)`，不用 `setInterval`；`ticket.pollIntervalMs` 来自创建响应（status 响应不带）。`429 slow-down` 视为“等一个间隔”，不是网络失败；`503/网络/响应不可解析` 才进入重试预算：每次 attempt 超时 10s，最多额外重试 3 次，延迟 `min(10_000, pollIntervalMs × 2^failures)`，成功一次重置；其它 4xx 立即停止（`anonymous/pairing.ts` 是官方行为参照，`core/pairing.ts` 已实现公式）。
6. **未知结果**：`status` 超时但审批可能已完成 → **用同一 id/secret 继续 status**（官方会返回同一个已签发的 Cookie 且不延长期限）；不要新申请；`cancel` 超时同理，必须确认取消终态后才允许新申请（官方页面在“未知取消”时保留凭据、不允许再申请）。
7. **本地倒计时**：以创建响应到达时刻 + `expiresInMs` 估算；到期时不要立刻当成服务端过期：先做一次最终 `status`（可能恰好被批准），再按结果进入 `completed` 或 `cancel` 确认；显示“已过期”以 Host 的 `expired`/`cancelled` 为准。官方页面也会在本地到期时用 `HEAD /` 确认登录态，再取消旧请求，然后才允许重新申请。
8. **取消**：用户点取消 → `pairing/cancel`；若 pending 则变 `cancelled`；若已 `completed` 则可能仍拿到 Cookie（视为批准后已交付）；UI 要处理这一竞态。
9. **审批**：App 显示 8 位码（建议 4+4 分组）、倒计时、目标 IP:端口、提示“在电脑上 DSH → Settings → Remote connection → Pairing requests 中找到相同配对码并 Allow”。**配对码相同才允许**；这是安全关键人因步骤，不可跳过。首版不自动批准、不自动填码到电脑端。
10. **创建失败 429 `busy`**：不是 ticket 状态，来自创建限流（1 秒一次、池满 32）。提示稍后重试；不要立刻循环。
11. **响应解析**：`Set-Cookie` 只能来自 `pairing/status` 的成功响应头；`completed` 但缺少合法 `dsh-remote-*` Cookie → 协议错误，不能当作成功。不要接受 body 里的 cookie。Header 名大小写不敏感（`set-cookie` / `Set-Cookie`），可能被 HTTP 栈合并为逗号分隔（注意 Cookie 值内 `Expires` 逗号，需用官方结构/单值；配对只有一个 Set-Cookie）。
12. **协议版本探测**：`pairing/request` 404 → 可能不是 DSH 或版本过老/插件未装；`403` → Host/Origin 源检查（Host 不被信任）；`401` 不应该出现在匿名 pairing 路由上（说明路径/网关异常）；`503` → 插件暂不可用/未就绪。按状态给可操作文案（“请用局域网 IP，或确认已加 --trusted-host”；“将电脑端 DSH 更新到 0.3.0-rc.3 或兼容版本”）。

### 3.3 会话 / Cookie 管理（安全关键）

- **捕获**：从 `pairing/status` 响应头提取 `Set-Cookie`。`pairing.ts` 已按 `dsh-remote-<base64url>…=<value>` 提取并保留 `Max-Age/Path`。建议额外保留完整属性（`Expires`、`Secure`），并记录 `authority`、`issuedAt`、`expiresAt`、`lastVerifiedAt`。
- **不解析 Cookie payload 做权限判断**：Cookie 是 opaque bearer；授权永远是 Host 说了算。只在诊断中显示名称/过期时间。
- **原生保存**：存 **HarmonyOS Asset Store（`@ohos.security.asset`）** 或等效加密凭据库，键为 `origin + schemaVersion`；不要明文 Preferences、不要日志、不要备份到云。Toast/错误文案绝不带 `secret`/Cookie/`token`。
- **验证**：捕获后立刻原生 `HEAD /` 带 `Cookie: name=value`：
  - `200` → 有效；
  - `401` → 未认证/过期/被撤销 → 不能注入页面；清凭据、回配对；
  - `403` → Host/Origin 源检查或 Host 不匹配典型；提示用 IP 或 `--trusted-host`；
  - `503` → 认证暂不可用（如凭据记录损坏）→ 重试；
  - 网络错误/超时 → 进入探活重试，不误删凭据。
- **注入 ArkWeb**：先绑定 controller，再调用 `WebCookieManager` 的异步/同步 config 接口，并传 **`includeHttpOnly`** 版本（[HarmonyOS 社区问答](https://developer.huawei.com/consumer/cn/forum/topic/0207230818232196401?fid=0109140870620153026) 称 API 14+ 有四参版本；非官方文档，API 26 需核对签名），传 `name=value; Path=/; Max-Age=…; HttpOnly; SameSite=Strict`（HTTPS 才加 `Secure`），**不要用 `document.cookie`**（写不了 HttpOnly，且赶不上首次请求）。配置完成后再 `loadUrl`。注入后可用一次 WebView 导航验证；**不要依赖 `fetchCookieSync` 读回 HttpOnly**（标准语义下它不返回 HttpOnly；API 23+ 的 `fetchAllCookies` 另说、也未必需要）。
- **冷启动恢复**：从安全存储读出 `SessionRecord` → 先 `HEAD /` 原生验证（若网络可用）→ 注入 → 直接 `loadUrl(origin + '/')`。若 `HEAD` 失败但网络不稳，可仍注入并加载，由页面 401 登录页暴露；更好的体验是原生先显示可重试状态。
- **Cookie 生命周期**：默认 30 天绝对期，不自动续期；过期/撤销 → 401 → 清记录并引导重新配对。**auth 失效只允许一次自动判断，不能循环重试同一 Cookie**。
- **退出/清除**：仅清本机凭据（服务端 Cookie 在到期/被 owner 设备管理移除前仍有效）；文案要说明“清除本机登录不等于远端撤销”。v2 可请求官方加 self-revoke 接口。
- **多 origin**：`http://ip:port`、`http://hostname:port`、`https://…` 是不同 authority，Cookie 不同。v1 建议只支持一个最近主机；数据结构按 `origin` 建 map，避免之后重做。**配对后不要改 origin 写法**。
- **QR（v1.1）**：若做扫码，`?login=qr#<43位>` 的 fragment 只在设备内处理：POST `text/plain` 到 advertised origin 的 `/?login=qr`（Host 必须等于 advertised Host），204 后取 `Set-Cookie`；二维码默认 120s 一次性；失败不要自动重试一次性凭据。不要记录令牌/URL。

### 3.4 连接预热与首屏（v1 可做，不改任何协议）

1. **尽早创建 ArkWeb**：进入配对等待时就把 WebView 创建/绑定（可藏在原生配对界面之下或离屏；注意不要创建多个加载根页面的 WebView，避免多条 `/api/remote.mux`）。引擎启动与配对等待并行。
2. **匿名资源预热**：等待审批时让 ArkWeb 加载一个匿名且稳定的资源，例如 `GET /favicon.svg` 或 `/manifest.webmanifest`（`frontend-static` 的 fallback 对非 index 资源是 `anonymous`，但仍会过源检查）。
   - 作用：提前验证 Host/Origin 可达；启动 ArkWeb 引擎；建立到 Host 的 TCP 连接（若 ArkWeb 同 profile 复用连接池）。**同一个 WebView 随后导航到 `/`，Chromium 有较大机会复用已建连接**——但必须用 benchmark 验证（H2/H9）。
   - **不要**无 Cookie 加载 `/`（会拿到 401 登录页 `no-store`，甚至显示登录 UI）。也注意不要反复加载 incognito。
   - 若探活返回 403，这时就能提前告诉用户“Host 未被信任”，不必等到配对。
3. **免登录页直达**：注入 Cookie + 验证后直接 `loadUrl(origin + '/')`；冷启动不经过 401 登录页。
4. **首屏骨架**：原生启动/连接/配对/等待批准/进入页面各阶段都有明确的骨架与文案；“正在连接 DSH”“等待电脑端批准（配对码 1234 5678）”“正在进入…”；不要伪造 DSH 数据；离线/失败有独立状态与“重试/修改地址”。ArkWeb 首次 `onPageBegin` 后再显示页面容器，避免白屏闪。
5. **首屏判定**：`onPageEnd` 只代表文档加载，不代表 React 已可用。v1 用原生 + 注入的只读观察器记录：DOM 首帧、`$events` ready、首个 baseline 完成；UI 若需“加载中”遮罩，用观测结果而非固定延时。
6. **保持 WebView 存活**：应用退后台/切页面时不要销毁 WebView 或清缓存；返回时优先复用（能省掉引擎、JS 解析、WS 重连）。系统内存回收后再走 3.3 的冷恢复。
7. **不要**在 v1 用隐藏 WebView 同时跑第二个 DSH 页面来“预热 WS”——会多开 peer/连接/资源，反而增加 Host 负担；预热只加载匿名小资源。

### 3.5 网络切换、探活与“不重载的快速恢复”（v1 的关键稳定性增量）

**现状缺口**（见 2.2/H4）：页面只在 WS `close/error` 或 `online/offline` 时动；Wi-Fi→蜂窝切换时 `online` 常常一直为 true，切换后的旧 TCP 连接可能半死；Host 心跳只能清理 Host 侧，客户端要等 TCP 超时或 RST。`followBrowserNetwork` 默认为 true，但可以被 Host 配置关掉。

**建议实现（ArkTS）**：

- **网络监听**：用 `@ohos.net.connection` 的 `createNetConnection()` + `register()`；先注册 `netCapabilitiesChange`（[社区经验](https://developer.huawei.com/consumer/cn/forum/topic/0203221183807731109?fid=0109140870620153026)：Wi-Fi↔蜂窝切换它能触发，`netAvailable/netLost` 单独用可能漏；`register` 应在订阅前/页面可见时建立；另见 [Network Kit 连接管理指南](https://device.harmonyos.com/cn/docs/apiref/harmonyos-guides/network-information-query-connection-management)）；同时订阅 `netAvailable`、`netLost`、`netConnectionPropertiesChange`（按 API 26 文档核对）。**合并 300–800ms 内的多次事件**，避免一次切换触发多轮恢复。另可关注 `netQuality` 弱网场景（可选）。
- **探活原语**：
  - `HEAD /favicon.svg`（匿名；2s 超时，单飞）→ 判定“Host 是否可达 + 源检查是否通过”；
  - `HEAD /`（带 Cookie；3s 超时）→ 判定“登录态是否有效”；仅在需要区分 401/网络时使用（注意它会让 Host 渲染 index，成本比 favicon 高，不要高频）；
  - 探活结果缓存 2–5s，single-flight；应用后台期间**停止**所有主动探活。
- **恢复决策**：
  - 仅在“有已保存会话 + 页面处于已加载状态”时执行；首次启动不触发。
  - OS 网络变化 / 回到前台 / 探活显示上次失败 → 先发一次轻探活。
  - 探活**失败**：显示非阻塞的原生顶部条“网络不可用，正在重连…”（不遮挡页面，不把页面替换成离线壳）；前台按 1s → 2s → 5s（上限，加抖动）探活；等下一次网络事件或用户点重试。**不 reload 页面**。
  - 探活**成功**但官方页面可能已断（网络切换过/回前台/上次探活失败）：通过 `runJavaScript` 派发官方已监听的 DOM 事件：
    ```js
    window.dispatchEvent(new Event('offline'));
    window.dispatchEvent(new Event('online'));
    ```
    这是 `ConnectionController.setNetworkAvailable(false→true)` 的公开路径，等价“短按一次手动重连”，**不绕过协议**：它会 abort 当前 generation、重新 `$events`、重新所有流，且由官方逻辑管理退避。依赖 `followBrowserNetwork=true`（默认）。
  - 之后用**只读观察器**判断是否恢复：在 document start 注入的小脚本记录 `WebSocket` 的 open/close 与 `$events` ready 时间、当前状态到 `window.__DSH_REMOTE_OBS__`（不修改页面行为；若注入失败/版本变了，observer 为 `undefined`，走保守策略）。若 `≤3–5s` 内 ready → 恢复成功，移除顶部条。若仍不恢复：
    - 若观察到 `followBrowserNetwork=false` 特征（合成事件完全无反应）或 observer 不可用 → 等官方自身重试（`generationReadyTimeoutMs=15s` + 退避）或在更宽限（如 8–10s）后 **重载 WebView 一次**（会丢页面内草稿，需提示“正在重新载入”；先确认原生探活成功）。
    - 若 `HEAD /` 返回 401 → 清 Cookie、进 `AuthRequired` 原生重配对界面，**不要 reload 登录页反复循环**。
  - `connection.reconnect` 是立即的，但页面没有公开全局句柄；合成 offline/online 的首次重试会有 250–500ms 退避（可接受）。若官方后续提供 embedder 桥，优先用它（见 4 节）。
- **防重连风暴**：官方 `ConnectionController` 是唯一重连循环；原生只做“一次触发”。约束：强制循环冷却 ≥3s；60s 内最多 3 次；页面正在加载/首次 boot 时不触发；`onForeground` 连续事件去抖；同一时刻只允许一个探活；探活失败期间不重复触发。HarmonyOS [社区讨论](https://developer.huawei.com/consumer/cn/forum/topic/0207231434785636105?fid=0104164651529951067) 已指出退后台 1006 后多定时器重连可能打满服务端连接池——**不要并发多套重连**。
- **Host 重启**：旧 Cookie 若签名记录持久，重启后仍有效；WS 会关闭，官方退避重试，`appReady` 之前 upgrade 不被接受。原生探活成功后可提前强制一次；不要因为在 15s 内失败就清 Cookie。
- **Host 的 LAN IP 变了**：探活持续失败；超过例如 8–10s 给出“电脑 IP 可能已变化，请检查/修改地址”；v1 不做端口扫描、不做自动发现（见 4 节 mDNS）。
- **前台恢复**：见 3.6。
- **代理/VPN**：手机系统代理/VPN 可能截走 LAN 流量或阻断私有网段；App 无法绕过（也不应绕过）。错误文案与帮助里提示关闭 VPN/核对 Wi-Fi；不要自行改系统代理。原生 HTTP 与 ArkWeb 共享系统网络策略，若系统代理连 127.0.0.1/局域网不通，则优先建议直连 Wi-Fi。
- **DNS**：优先让用户输入 IPv4 字面量（无 DNS 依赖；Host fence 直接接受 bind IP）。主机名依赖系统 DNS/mDNS，且必须 `--trusted-host` 匹配；`.local` 能否解析取决于 HarmonyOS 与路由器。不要在 App 里自建 DoH/覆盖系统 DNS；ArkWeb 与原生 HTTP 的解析结果可能不同，故障时提示改用 IP。Host 的 LAN IP 变化只能由用户修改地址（v1 不做自动发现）。

### 3.6 前后台生命周期

- **v1 不申请后台连续任务保活 WS**：HarmonyOS 对后台网络严格；社区常见退后台即 1006；为“保持 WS”做持续后台任务会耗电且可能被系统回收/审核关注；第一版产品定位是“前台交互 + Host 侧继续执行”。
- 退后台：停止原生探活/定时器；**不**主动断 WS（交给系统冻结）；不销毁 WebView（除非内存压力）；不清理缓存。
- 回前台：立即单次探活（2s 超时）；observer 若显示 ready 且距上次帧/成功 < 几秒 → 什么都不做；否则按 3.5 触发一次恢复；若 observer 显示 close → 官方可能已经在重连，观察 1–2s 再决定是否强制，避免与官方首次重试叠加。
- 若后台很久（>2–5 分钟）导致系统杀进程：冷恢复（安全存储 Cookie → HEAD → 注入 → loadUrl）；有离线壳/骨架。
- 不在后台运行配对轮询/倒计时通知；用户离开配对页即取消；回到前台若 ticket 未过期可继续（若保留内存）或重新申请。
- **通知/推送**：v1 无后台消息推送；Host 侧任务完成需用户回 App 才看到。P2 才评估 HarmonyOS Push Kit + 官方云端推送（LAN 场景价值有限）。
- 释放资源顺序：取消探活/定时器 → 断开 observer（只是页面内对象，随 WebView 释放）→ 不删 Cookie/存储；仅在“清除此主机”时删凭据。

### 3.7 缓存、离线壳、离线队列与节流

- **v1 依赖 ArkWeb 自带 HTTP 缓存**：
  - `/plugins/**`（带 `rev`/内容 hash）是 `immutable`，首次后从缓存取；`/assets/*` 是 `no-cache`+ETag，每次冷启动约 4–6 个 304 往返；index 每次网络。
  - 不要清 WebView 的 HTTP cache、DOM storage、IndexedDB；不要以 `removeCache(true)` 作为常规恢复手段（仅在“缓存损坏”诊断时由用户显式操作）。ArkWeb 的 cookie 与缓存存储要持久化。
  - index 不缓存：它按 Peer 定制（含 `__DSH_REMOTE_ACCESS__`、`__DSH_BOOT__`）；不同登录/不同 owner/非 owner 不能复用；也不应把 index 存盘当离线壳。
- **v1.1 可选：原生 immutable 资源缓存（`onInterceptRequest`）**——只在 benchmark 证明“回源/304 往返或弱网下的静态资源”是瓶颈时做：
  - 只缓存**可证明不可变**的 URL：`/plugins/??…&rev=<hash>`、`/plugins/<pkg>/client.<name>.js?rev=<hash>`、`/plugins/<pkg>/assets/<contenthash>…`、`/assets/index-<hash>.js`、`/assets/index-<hash>.css`、`/assets/fonts/<name>-<hash>.woff2`。**按完整 URL 做 key**；rev/hash 变 → URL 变 → 自然失效。初始回填可通过原生 GET（带/不带 Cookie，按资源是否匿名）+ 校验 `etag`/`content-length`，或只做“命中才拦、未命中放行并记 URL，下次原生预热”。
  - **绝不拦截**：`/`、index、`/api/**`、`/pairing/**`、`/connect`、`?token`/`?login=qr`、`/pairing/client.js`、`/favicon.svg`（探活）、HMR 重载后的新 URL（即使带 rev 也应先回源或校验存在）。
  - 禁止“把旧的 HTML/JS 拼新版本”：入口 index 永远在线；资源只按 URL 内容 hash/rev 命中；本地缓存条目与 URL 一对一。[HarmonyOS 社区资料](https://developer.huawei.com.cn/consumer/cn/forum/topic/0201220552207968185?fid=0109140870620153026) 指出 `onInterceptRequest` 在 IO 线程、大批量回调可能拖慢首屏；先测收益；离线包新旧资源混用的社区案例见 [另一帖](https://developer.huawei.com/consumer/cn/forum/topic/0208225492841834298?fid=0109140870620153026)。设置磁盘上限（如 50–100 MiB，LRU），并仅在诊断/释放空间时清理。
  - 权威缓存头仍由 Host 决定；原生缓存只是对 `immutable` 语义的本地复制，不发明新语义。
- **离线壳**：本地 rawfile/静态 HTML（非 DSH UI），显示“无法连接 DSH”、最后地址、错误分类、重试、修改地址、诊断入口；持久的本地草稿不展示为已发送。离线壳可以始终可用，但只在无缓存/无法加载时替代 ArkWeb。不要把缓存的 DSH 页面当离线应用跑（没有 WS 的 UI 会误导用户）。
- **HTTP keep-alive、并发与合并（v1 的边界）**：
  - ArkWeb/Chromium 自带连接池、keep-alive 与每源 6 条 HTTP/1.1 连接上限；原生不接管页面网络，也无法为页面调大连接池。能做的：复用同一 WebView/profile、预热匿名资源、不重复创建 WebView、不无故 reload；原生配对与探活复用系统 HTTP 栈的连接池，不每次新建裸 TCP。
  - Host 的 Node 默认 `keepAliveTimeout=5s` 意味着间隔 >5s 的下一波 RPC 可能要重新握手；客户端改不了，作为官方 O8 提出（建议 30–65s）。
  - 不在 v1 合并页面 RPC：unary 每次一个 POST + 新 `rpcId`，无法安全合并有副作用的调用；并发 unary 超过每源 6 连接会在浏览器内排队。benchmark 记录 `rpc.concurrent.max` 与排队时延；若确认首屏并发是瓶颈，推动官方 O14（batch/h2），或在未来原生传输中仅对幂等 GET 做 single-flight、对写操作保持独立请求与顺序。
  - `rpcId` 不是幂等键；不要重放/合并写操作。资源缓存拦截只作用于 immutable GET，对 `/api` 一律直通。
- **离线队列与乐观更新**：第一版**不做**自动重放。
  - 原因：unary RPC 的 `rpcId` 是每次调用新生成的 UUID，只是关联用，不是幂等键；无服务端去重窗口/序列号。HTTP 超时后重发“发送消息/工具调用/审批”可能重复执行有副作用的操作（`rpc.ts:34-67`）。
  - v1：保留 WebView 内存与 DOM 状态以减少丢失；网络断时原生顶部条提示“连接已断开，正在重连”，**不 reload**；若最终 reload，原生可提示“页面内未发送内容可能丢失”（如果官方 UI 自己有草稿持久化，热状态可保留）。不要在原生侧缓存用户输入再注入（会与官方 UI 状态冲突）。
  - 官方若日后提供 `clientRequestId`/幂等键 + 去重窗口，再评估 outbox：仅对幂等只读/带 key 的写操作做有界重试；审批/消息发送默认仍人工确认。
- **节流**：
  - 配对轮询严格按 `pollIntervalMs`；失败走官方预算；429 不抢跑；
  - 原生探活只在事件/前台/恢复中触发，single-flight + 结果缓存；后台停；
  - 不新增 HTTP 保活轮询（WS Ping 已足够；HTTP keep-alive 由 ArkWeb 管）；
  - observer 只计数/计时，不解析大 payload 内容；
  - 事件风暴/连接恢复期间不要并发 reload；`online/offline` 合成事件有冷却与上限；
  - 若页面内有重复刷新/重建需求，属于 UI/业务层优化，v1 不改官方页面。

### 3.8 原生侧观测与诊断（为 benchmark 与线上归因）

- Debug/bench 构建注入**只读观察器**（在 document start、页面脚本之前）：包装 `window.WebSocket` 与 `window.fetch`，记录：
  - `ws.open` / `ws.close(code)` / `ws.error` 时间；每条消息的方向、字节数、帧数（只在 debug 解析 `$events` 的 `open` 与 `ready` 以定位流，不落盘业务内容）；
  - `$events` ready 时间（新 generation）、每个 WS 上 `open` 的 endpoint、重连次数、当前是否活跃；
  - `fetch` 的完整 path（不带 query 中敏感值）、method、开始/结束时间、status、`content-length`/`transferSize`；
  - 派生：Page load/FCP/LCP（PerformanceObserver）、`navigation` timing、`performance.getEntriesByType('resource')` 汇总。
  - 通过 `javaScriptProxy` 或调试通道导出到原生日志；**生产默认关闭或只保留状态机级匿名计数**；绝不能打印 Cookie/token/配对 secret/消息正文。
- 原生事件：配对阶段与耗时、HTTP 状态码（不含响应体）、探活结果/迟延、网络事件序列、前后台、observer 状态、App 版本/DSH release、上次成功恢复路径。
- 识别 Host release：页面 boot 后从 `__DSH_BOOT__`/模块系统读取 release version/commit（字段以实际为准），在“关于/诊断”显示“App 测试基线 0.3.0-rc.3 / 当前 Host release …”。若不同，提示“未在该版本验证”，但仍尽量工作（ArkWeb 承担 UI 兼容）。
- 线上指标应**隐私最小化**：不采集会话内容/文件路径/模型输出；只计数、时延、状态码类别；采集开关与隐私说明在设置中可见。

### 3.9 为未来原生传输/原生 UI 预留的接口（v1 就定义，但不启用）

建议在 `app/entry/src/main/ets/core/` 建立纯逻辑 + 接口（保持可在 Node 单测）：

```ts
// 均为设计示意，不是已存在文件
export interface SessionRecord {
  schemaVersion: 1;
  origin: string;              // 含 scheme；v1 只写 http，字段先留
  cookieName: string;
  cookieValue: string;
  maxAgeSeconds: number | null;
  expiresAtEpochMs: number | null;
  savedAtEpochMs: number;
  lastVerifiedAtEpochMs: number | null;
  hostLabel?: string;          // 仅展示用
}

export interface SessionStore {
  load(origin: string): Promise<SessionRecord | null>;
  save(record: SessionRecord): Promise<void>;
  clear(origin: string): Promise<void>;
}

export interface TransportAdapter {         // v1 不实现、不接线；仅占位
  fetch(input: string, init: FetchInitLike): Promise<FetchResponseLike>;
  openWebSocket(path: string): WebSocketLike;
}

export interface ConnectionProbe {
  probeHost(origin: string): Promise<ProbeResult>;      // HEAD /favicon.svg
  probeAuth(origin: string, cookieHeader: string): Promise<ProbeResult>;
}

export interface ConnectionObserverSnapshot {
  phase: 'unknown' | 'booting' | 'ready' | 'lost' | 'recovering';
  wsOpenAt?: number;
  eventsReadyAt?: number;
  lastCloseAt?: number;
  lastCloseCode?: number;
}
```

- `Endpoint` 解析器预留 `scheme` 字段与 HTTPS 分支（v1 仅 `http`）；`SessionRecord.schemaVersion` 做迁移。
- `PairingClient`/`PairingService` 与网络、ArkWeb 解耦：便于改为 QR/Token 或单元测试；当前 `core/pairing.ts` 的方向正确，继续把 HTTP 调用、定时器放在 service，纯函数留 core。
- `WebShellHost` 抽象：`prewarmAnonymous(origin)`、`bindCookie(origin, cookie)`、`navigate(origin)`、`evalObserver()`、`dispatchBrowserOnlineCycle()`、`reload()`、生命周期回调；未来换原生 UI 时复用上层状态机。
- `TransportAdapter` 只定义、不接线（feature flag `nativeTransport=false`）；等官方稳定 `__DSH_TRANSPORT__` 或协议版本化后再实现；实现时直接参考 `dsh-api-gateway/stream-protocol`（native Desktop 已在用）并做协议兼容测试。
- `TESTED_DSH_VERSION = '0.3.0-rc.3'`；feature flags 与诊断字段稳定命名；埋点事件版本化。
- 不要依赖内部实现细节做核心判定：例如不靠 Cookie 名 hash 推导权限（只用它注入/匹配），不靠 `__DSH_BOOT__` 结构做关键业务，不靠“固定 500ms 退避”（Host 可配 recovery）。

### 3.10 第一版明确不做（防止范围膨胀）

- 不做原生 HTTP/WS 传输栈、不做 `__DSH_TRANSPORT__` 注入、不做本地 localhost 代理。
- 不做 QR 扫码、Token 登录、多主机发现/端口扫描、mDNS（列为 v1.1/v2）。
- 不做 HTTPS/自签证书信任（v1 仅 LAN HTTP；强提示；v1.1 支持官方 TLS/反代）。
- 不做后台保活、推送通知、离线 outbox/自动重放。
- 不改 DSH 安装包（不 patch asar、不修改官方 Host 代码/插件）。
- 不缓存 index/API；不拦截 `/api`、`/pairing`。

---

## 4. 需 DSH 官方配合的能力（优先级、复杂度、收益）

> 优先级定义：**P0** = 低成本、v1 同期就可提交 issue/PR 的默认项或契约澄清（不阻塞 v1 上线）；**P1** = 未来 1–2 个版本主攻；**P2** = 更长期或仅特定网络形态有收益。
> 复杂度：S（小，数天）/ M（中，1–2 周）/ L（大，数周）/ XL（研究/跨端）。

### 4.1 总表

| # | 能力 | 现状（0.3.0-rc.3） | 官方侧建议 | 对 DSH Remote 的价值 | 复杂度 | 优先级 |
|---|---|---|---|---|---|---|
| O1 | **嵌入方连接桥**（状态 + reconnect） | 连接状态只在页面 JS 内部（`ctx.connection.state`）；页面全局没有稳定句柄；原生只能合成 DOM 事件 | 提供 `window.__DSH_EMBED__`（只读 `state/generation/reconnect()`）或 postMessage；文档化 | 原生准确显示状态、无需合成事件；快速恢复、避免 reload | S–M | **P0** |
| O2 | **客户端活性/心跳** | Host→Client Ping 2s；浏览器自动 Pong；**Client 无 Ping、无 Pong 超时**；JS WebSocket API 无 Ping | 加应用层 `system/ping` unary（返回 Host 时间）或可观测心跳；客户端连续 N 次无响应即主动重连；或给 native WS 用的协议 Ping | 切网/黑洞时客户端秒级自判；不依赖 TCP 超时；可视 OFFLINE | S–M | **P1**（若做原生 WS 则必须） |
| O3 | **配对状态推送/长轮询** | 2s 轮询；过频 429 `slow-down`；审批后最多多等一个周期 | `pairing/status` 支持 `waitMs` 长轮询，或 SSE；审批/拒绝/过期即时唤醒；保留现有轮询兼容 | 审批→进入页面更快；少轮询、少 429、省电 | S–M | **P0** |
| O4 | **`$events` 序号 + 有界重放** | `ready/emit/waterfall/cancel`；单向 emit 不重放；pending waterfall 会按 eventId 重投 | 每帧带单调 `seq`/`generation`；`ready` 带游标；客户端 `open` 可带 `since`；服务端保留有界环（如 1–5 分钟）；越界回退到 full baseline | 重连不丢通知（会话状态/列表失效事件）；减少全量重拉 | M | **P1** |
| O5 | **小帧合并 / 压缩阈值** | 每个流 produce 一项就一个 `item`；`streamId` UUID 每帧重复；Host 仅 ≥1,024 字符才压缩；默认 context takeover | Host 侧 8–16ms 微批 `items` 帧（或一个 `batch` 数组）；阈值可配/按流类型；保留逐 item 语义与背压；端点可关 | 长 token 流：少帧、少包装、命中压缩；省电/流量、减轻 JS 解析 | M | **P1**（先测 H7） |
| O6 | **HTTP 压缩升级** | 响应 gzip level 1；无 br/zstd；请求体不压缩；小响应也进 gzip | 支持 `br`/`zstd` 协商（静态资源优先）；接受 `Content-Encoding: gzip/zstd/br` 请求体（对大 JSON/base64）；按大小阈值/CPU 调级 | RPC 大响应/上传、弱网上行；降低 gzip CPU 或流量 | M | P1–P2 |
| O7 | **版本化原生协议 + 传输契约** | `./stream-protocol` 已给 native Desktop 用，但无版本协商；`__DSH_TRANSPORT__` 未承诺第三方稳定；文件上传还有独立 hook | 发布协议版本号/兼容策略；明确 `__DSH_TRANSPORT__` + `__DSH_FILE_UPLOAD__` 的公开契约；提供 native 侧一致性测试向量 | 之后做原生 WS/代理/二进制才不会每次 Host 升级就碎 | M | **P1**（前置） |
| O8 | **Keep-alive / 超时可配** | Node 默认 `keepAliveTimeout=5s`、`headersTimeout=60s`；WebServer 未暴露；空闲 >5s 的下一波 RPC 重新 TCP | 暴露配置（如 `keepAliveTimeoutMs` 30–65s、`headersTimeoutMs`），默认或 LAN 推荐调大；文档化 | 间隙性操作少一次握手；远程/弱网收益更明显 | S | **P0** |
| O9 | **缓存头完善** | 已登录 index 无显式 `Cache-Control`（按 Peer 定制）；Vite 带 hash 的壳 JS/CSS 是 `no-cache` 而非 immutable | index：`Cache-Control: no-store`/`private, no-cache`（并 `Vary: Cookie`）；`assets/index-<hash>.*` 标 immutable（按 hash 分类） | 防误缓存/串 Peer；冷启动少 4–6 个 304 往返 | S | **P0** |
| O10 | **HTTP/2 / HTTP/3（QUIC）** | 仅 `node:http`/`node:https`（HTTP/1.1）；WS 也是 h1；官方支持 TLS 终止反代 + `publicUrl`/`trustedHost` | 官方内置或提供“推荐反代”配置：TLS+h2/h3、RFC 8441 WS over h2；QUIC 需新传输栈 | 远程/LTE 高 RTT 下的多路复用与握手；**LAN 收益很小**；浏览器也能用 h2/h3，不是 App 独占优势 | L | P2 |
| O11 | **多路径/连接迁移（QUIC）** | 无；TCP 切网即断，必须重连 | QUIC connection ID、迁移、可选 multipath；服务端需 QUIC 栈与 TLS | Wi-Fi↔5G 真正无缝（不重连、不断流）；仅移动端高价值 | XL | P2 研究 |
| O12 | **Binary 帧 / 二进制 RPC** | WS 仅文本 JSON，binary → 1003；unary 仅 JSON 入参，响应可 multipart 字节附件；流式字节/二进制入参不支持 | 带能力协商的二进制编码（CBOR/MessagePack 或“JSON+字节 sidecar”）；WS binary frame；流式字节 | 图片/文件/终端/长日志的字节效率与 CPU（免 base64/JSON 转义） | M–L | P2 |
| O13 | **幂等键/离线 outbox** | `rpcId` 仅关联，非幂等；无去重 | `clientRequestId` + 服务端有界去重（同 key 返回首次结果）；客户端序列号 | 允许安全重试/离线队列/乐观更新 | M | P2 |
| O14 | **unary 批处理/优先级** | 一次调用一个 POST；WS 是连接级 FIFO，无优先级；慢流会顶满 outbox 暂停全部 | 批量 RPC 端点或 HTTP/2 multiplex；流优先级/QoS（控制流优先）；outbox 按流配额 | 首屏多个并发 RPC 少握手；重流不拖累控制/列表 | M–L | P2 |
| O15 | **LAN 发现 / 广告** | 无 mDNS；`host` 必须写明；QR 需 `publicUrl` 非 loopback；无 `--lan` 便捷开关 | mDNS `_dsh._tcp.local` 广告（origin、端口、TLS 指纹、版本）；`--host` 自动列出 LAN IPv4/IPv6 供用户选择；可选二维码显示 host | App 不用手输 IP；IP 变化可重新发现 | S–M | P2 |
| O16 | **TLS 自动化与信任引导** | 仅手工 `--tls-cert/--tls-key`；无 ACME/自签/轮换；无 HSTS/redirect；证书只读一次 | `dsh` 生成/轮换本地 CA 或自签（SAN 含各 LAN IP）；配对流程携带证书指纹供 App pin；证书到期提醒 | 让局域网默认 HTTPS 可行，才是根治明文风险 | M–L | P2（安全价值高） |
| O17 | **配对/登录自服务与审计** | owner 设备管理可撤销；App 无法自己撤销当前登录；无“仅查看”角色通过配对 | 设备列表标识“DSH Remote App”；App 发起 self-revoke；可选受限 scope（只读/审批） | 安全可控、用户敢用；但 owner 全权是当前模型（不能私造权限） | S–M | P2 |
| O18 | **后台推送** | 无 | HarmonyOS Push / 官方中继；或本地持久会话通知 | 后台/锁屏提醒；LAN 第一版不需要 | L | P2 |

### 4.2 重点条目展开

**O1 嵌入方连接桥（最小官方改动、最高确定性）**：现在 `installConnection` 已把 `connection` 服务暴露在 Client Cordis 树上，但没有页面全局句柄。建议官方在页面加载完成后挂一个只读、无凭据的 `window.__DSH_EMBED__`：`{ state: 'connecting'|'connected'|'disconnected', generation, reconnect(), onStateChange(cb) }`，或通过 `postMessage` 向宿主发状态。它不改变鉴权（仍由 Cookie+源检查）；只是让内嵌 WebView 不必靠合成事件或 DOM 猜测。**复杂度低、风险低、对 ArkWeb 方案立即有用**；不涉及 UI/业务状态。

**O2 客户端活性检测**：现状的不对称是：Host 知道客户端死 ≈4–6s 后清理；客户端只有 TCP/FIN 或 `online/offline` 才知道——移动网络静默丢包/切网时可能十几秒甚至更长。ArkWeb 里 JS WebSocket 不能发 Ping，所以 **v1 用原生探活 + 合成 online/offline 兜底**；真正的客户端活性需要官方：新增极轻的 unary（如 `system/ping`，返回 host 时间，不触碰业务、不做资源解析）或让 `$events` ready/心跳帧可被页面计时；或官方在 `Connection` 层用超时看门狗判定“无任何下行帧/ready 响应超过 N 秒 → 主动 `reconnect()`”。后者对 Web 浏览器同样有益。**注意**：Host 已有每 2s Ping 与 Pong；客户端侧只缺“检测并主动重连”的策略；不要改变 Host 侧判活阈值（2 个周期，避免误杀拥塞链路）。

**O3 配对推送/长轮询**：`pairing/status` 目前每次都要回一个状态；官方页面用 `setTimeout(pollIntervalMs)` 串行轮询，并受 `nextPollAt` 限速（更快会 429）。可加 `{waitMs: ≤10000}`：无变更时挂起并在状态变化/超时后返回同样响应；或 SSE 通道。必须保留 `slow-down` 与既有轮询客户端的兼容。收益：审批→Cookie 时延从“最坏 ≈2s+RTT”降到“≈RTT”；App 可少发请求/省电。属于纯增量、低风险。

**关于“server push”**：DSH 的会话/状态更新本身**不是轮询**——`$events` 与各 journal/snapshot 流都由 Host 主动推；真正靠轮询的是配对状态与 owner 设置页的配对列表。因此优化重点是“让推送可恢复”（O4）、“让配对也推送”（O3）、“后台通知”（O18，需要系统 Push 服务），而不是把现有推送改成轮询或再加一层 WebSocket。

**O4 `$events` 序号 + 重放**：现在 domain 级有 journal/snapshot 的游标与修复，但 **连接级 `$events` 的单向通知无重放**，重连时靠各域重拉 baseline/或由 UI 失效（`connection/reset`）。最小可行：`ready` 携带 `seq`（或 `generation+seq`）；每个 `emit` 带递增 `seq`；客户端 `open` 携带 `since`；服务端每 Peer 保留有界环形缓冲（如最近 5 分钟/1000 条），越界则让客户端接受 full baseline（现有行为）。waterfall 已有 pending 重投，可继续保留。**不建议**一开始做“全连接 resume token 跳过所有 baseline”：快照/游标是各域语义，通用恢复很难正确；先做 `$events`，再评估 `pluginEvents` baseline 增量压缩。

**O5 小帧合并**：这是最可能被低估的移动端开销。`stream-server.ts:293-300` 每 produce 一个值就 `send({type:'item',streamId,value})`；每个帧至少包含 `{"type":"item","streamId":"<36 字符 UUID>","value":...}`；小 token 增量通常 <1024 字符因此**不压缩**，也不合并。一个长回复若有数千个 delta，就是数千帧 + 重复 UUID + 每帧 WS/TCP 头。可让 Host 对同一 stream 的连续 `item` 做 8–16ms 微批（新帧 `{type:'items',streamId,values:[...]}` 或数组），同时保留旧 `item` 帧兼容；或调低压缩阈值/对文本流始终压缩；并在 benchmark 里量 “每 1k token 的帧数/字节/中断延迟”。代价：+8–16ms 首 token 显示延迟（可仅在非首项微批）；需评估对 UI 流式平滑度的影响。**先在 benchmark 验证 H7，再决定优先级**。

**O6 压缩**：现状 HTTP gzip level1、无 br/zstd；`compression` 是针对已知 Content-Length 的 1KB 阈值；流式响应一律可压；SSE 被排除（目前也无 SSE）。WS `permessage-deflate` 用 context takeover、level1；很好地覆盖大帧，但小帧不压且 Header 开销。建议：静态资源优先 `br`（手机 Chromium 支持）；RPC 大响应 `br`/`zstd`；请求体支持压缩（大 JSON/图片 base64 上传的**上行**现在完全未压缩）；`Content-Encoding` 协商保持正确 `Vary: Accept-Encoding`；WS 的 zstd 扩展目前浏览器不支持，只有原生 WS 才可能用（先别做）。在 LAN 上节省 CPU 可能比省流量更重要：大响应 gzip 的 CPU 成本与压缩级需实测。**压缩不是"开没开"的问题，而是 threshold/level/流类型策略与移动端 CPU/电量权衡。**

**O7 版本化协议/传输契约**：ArkWeb 方案把兼容压力留在 Host 页面，是 v1 的护城河；一旦客户端自己解析/发送 Remote 帧（原生 WS、二进制、代理），就需要：协议版本（握手字段或 endpoint/path 版本）、能力协商（可选项 opt-in）、兼容窗口（至少 N 个 Host 版本）、错误码/语义稳定性。`./stream-protocol` 已有共享解析器（给 native Desktop），建议补：版本常量、golden frames 测试向量、变更策略。`__DSH_TRANSPORT__` 目前只读在 `installConnection` 与 `remoteStreamUrl`；若要把“全页面网络”交给原生壳，需要正式覆盖 `fetch`、WS、`dsh-resource` 相关资源、file-upload（`__DSH_FILE_UPLOAD__`）、下载/导出、CSP/Origin 语义；不建议第三方在未承诺前依赖。**先要官方承诺，再写原生传输。**

**O8 Keep-alive 细节**：本机随包 Node v24.22.3 实测 `http.createServer()` 默认 `keepAliveTimeout=5000`、`headersTimeout=60000`、`requestTimeout=300000`；`host-webserver` 未覆盖。后果：聊天/RPC 是突发式，间隔 >5s 后下个 unary POST 常要重新 TCP 握手（LAN 上小；远程/TLS 上明显），且可能撞上浏览器复用空闲连接的竞态（Node keep-alive 默认只比浏览器长一点才稳，5s 通常偏短）。建议暴露配置并推荐 30–65s（`headersTimeout` 需 ≥ keepAlive 或相应调整）。WebSocket 不受 `keepAliveTimeout` 影响（upgrade 后由 WS 心跳管理），所以这只影响 unary/静态 HTTP。**低风险高性价比**。

**O9 缓存头**：已登录 index 目前只有 `content-type`（`frontend-static/src/index.ts:103-114`），无 `Cache-Control`；它是按 Peer 渲染（`__DSH_REMOTE_ACCESS__` 等），建议 `Cache-Control: no-store`（或 `private, no-cache` + `Vary: Cookie`），防止中间缓存/回退缓存串 Peer；登录页已是 `no-store`。另外，Vite 产物 `assets/index-<hash>.js` 是内容 hash 命名，现在是 `no-cache`+ETag，可安全升为 `public, max-age=31536000, immutable`（对象文件名含 hash；fonts 同样），减少每次冷启动 4–6 个 304 往返。对 LAN 是几十毫秒级；弱网/远程是 1 RTT 级收益。

**O10/O11 HTTP/2、HTTP/3、QUIC、多路径**：
- 官方 `dsh-host-webserver` 是 `node:http`/`node:https`，仅 HTTP/1.1；`dsh-web-app` 支持 `--public-url` + `--trusted-host` + TLS 终止反向代理（HTTPS cookie 正确 `Secure`；Host/Origin 被正确转发即可）。**近期最现实的 h2/h3 路线是官方文档化/提供推荐反代配置，而不是改 Host**。
- h2 对 unary 并发有帮助（无 6 连接上限、头压缩 HPACK），但 **WebSocket over h2 需 RFC 8441 扩展 CONNECT**；Node `ws` 与多数常见反代的上游 WS 仍是 h1，部署与浏览器支持需逐项确认。h3/QUIC 需要新 server 与 TLS 1.3/ALPN；Node 无成熟稳定的内置 QUIC 生产栈，需要独立栈（如 quiche/msquic/Cloudflare 反代）。
- 在 LAN 上 RTT 1–5ms，h2/h3 收益主要是握手与并发，不是带宽；**手机浏览器访问反代时同样吃 h2/h3**，所以它不会让“原生 App 比浏览器快”。真正的移动端独占价值在 **QUIC 连接迁移/多路径**（Wi-Fi↔5G 不重连、无 TCP HOL），以及原生 WS 的客户端心跳与传输控制；这些都需要官方协议演进（O7）后才值得投入。**结论：P2，先别在 v1/v1.1 把它当卖点；如果官方要投入，优先把 TLS+反代+h2 做成“一条命令/文档”，QUIC/迁移单独立项研究。**

**O12 二进制帧**：`ws` 服务器遇到 binary 直接 `close(1003,'text messages required')`；unary 入参只接受 JSON；响应可有 multipart 字节附件（`dsh-client-connection` 支持将 byte 附件放 multipart）。对 DSH UI（大量文本/结构化）二进制收益主要在图片、文件、日志、终端等。建议先做“可协商二进制 sidecar”而不是全面 CBOR；需要改 codecs/gateway/客户端；**P2**。注意这要求 native transport 或官方页面也支持（页面是 Host 下发的，跟 Host 同版本，无兼容问题；第三方原生传输会因 exact-key 解析而考虑版本）。

**O13/O14/O18**：幂等键、批处理/优先级、后台推送都是成熟的后续项，不阻塞第一版；在 6.x benchmark 证明对应瓶颈后，再立项。

### 4.3 对官方协议演进的原则建议

1. **能力协商 + opt-in**：新帧类型/压缩/二进制/心跳都通过握手参数或 `ready` 能力位协商；旧客户端（包括旧 native Desktop）不崩。当前 `exactKeys` 校验决定了“加字段等于破坏”，不能直接夹带。
2. **先 `$events` 后通用 resume**：domain baselines 是正确抽象，不要用通用 resume 破坏正确性；`$events` 的 seq/replay 边界清晰、收益明确。
3. **协议版本号 & golden frames**：把 `stream-protocol` 升级为带版本号的公开契约（native Desktop 已在用），并发布测试向量；说明 exact key 规则。
4. **安全默认不放宽**：任何传输优化（压缩、代理、h2/h3、QUIC、二进制）都不能绕过 Host/Origin fence、Cookie 鉴权、Peer/RemoteAccess 权限模型；不能把 cookie 放进 URL/日志；保持 HTTPS 下 `Secure` 与 authority 绑定。
5. **优先做低成本默认值**：O8（keep-alive）、O9（cache header）、O3（pairing long-poll）、O1（embed bridge）风险小、收益直接；可先在 0.3.x 小版本落地。
6. **不要把 LAN 优化做成“云依赖”**：第一版价值是本地可控；mDNS/TLS 自签可以本地完成，推送/中继应是可选 P2。

---

## 5. 安全、认证与兼容边界

### 5.1 不可破坏的约束

- **身份与授权只能来自官方**：只走 `pairing/request|status|cancel`、可选 `/?login=qr`、可选 Token 登录；不自建配对服务、不签发/伪造/篡改 Cookie、不重放他人 Cookie、不绕过 owner 审批、不修改 DSH 安装包。
- **配对 = owner 全权**：当前官方模型里，获批 Remote Cookie 的 Peer 是 owner（`dsh-api-remote-access/README.md:27` 等）。App 在批准页必须清楚告知：“批准后此手机拥有与电脑端相同的访问权限（含文件、终端、会话）”。不要暗示“只读/受限”。
- **不实现平行通道**：不装本地 localhost 反向代理来转发 DSH 页面；不自定义协议端点；不以 `file://`/`data:` 页面承载 UI（origin 变 opaque，Cookie/Origin/WS 全不对，且会绕开浏览器信任栅栏）。
- **保留 Host/Origin 语义**：原生 HTTP 让系统设置 `Host`（URL authority）；不手改 Host；**不发送 `Origin`**（缺失允许）或若发送必须是同 authority；不发 `Sec-Fetch-Site: cross-site`。ArkWeb 同源访问自动满足。若使用官方推荐的反向代理：必须保留外部 Host、按官方要求剥离路径前缀、保护上游端口；App 用 `--trusted-host` 声明的 host。
- **不缓存敏感内容**：index、`/api/**`、pairing 响应、`/connect`、登录页（`no-store`）都不进原生缓存；只有明确的 immutable 资源按 URL 缓存。不把 `Set-Cookie`、配对 secret、token 写日志/崩溃报告/剪贴板。
- **不自动重放有副作用的 RPC**：见 3.7。重连由官方 `ConnectionController` 负责；不在原生层自行重发 `/api` POST。
- **不削弱 TLS**：未来 HTTPS 时必须校验系统信任/证书名；自签场景用显式指纹确认或用户安装的 CA，不用“全部接受”的回调；不对 HTTP 自动降级/不对 HTTPS 自动降级。

### 5.2 明文 HTTP 局域网风险与建议

- **风险**：当前 Remote Cookie 在 HTTP 下无 `Secure`；Cookie 是 bearer，且 = owner 全权。同一 LAN 的攻击者（ARP 欺骗、恶意 Wi-Fi、热点、抓包）可窃取 Cookie 并直接接管 Host（读写文件、终端、发消息），也可篡改页面/注入脚本；`HttpOnly`/`SameSite=Strict` 防的是页面脚本/CORS，不是网络窃听。reference: `dsh-client-connection/README.md:83`、`authentication-token/README.md:101-103`。
- **v1 的定位**：只支持**受信局域网**（家庭/个人热点/可信办公室 Wi-Fi），输入页明确提示“当前为局域网 HTTP，未加密；请勿在公共 Wi-Fi 使用”，并在已连接页/设置里显示“未加密（LAN）”徽标。`core/endpoint.ts` 已拒绝 loopback/wildcard（合理）；不要为了“也能连”把公网 IP/端口转发当默认路径。
- **部署建议**（文档/引导给用户）：电脑端 `dsh --profile web --no-open --host <局域网 IP> --port 3080`（默认 loopback 手机连不上；wildcard 被拒绝）；如用主机名，`--trusted-host <host:port>`；用防火墙只允许 LAN 网段访问 3080；不要在路由器上做公网端口转发；不要用 `--public-url` 指向公网但后端仍 HTTP。
- **未来 HTTPS**：
  - 官方路径：`--tls-cert`/`--tls-key`（PEM 链 + 未加密私钥；证书 SAN 必须覆盖 IP/域名；无 ACME/自签/热更新，`host-webserver/README.md:45-57`）；或 TLS 终止反向代理 + `--public-url https://…` + `--trusted-host`，由代理强制 HTTPS；官方 Cookie 在 HTTPS/公网 URL 下加 `Secure`，**HTTP 与 HTTPS 的 Cookie 不互通**（`remote-auth.ts:245-264`）。
  - 迁移：从 `http://` 换到 `https://` 是换 authority，旧 Cookie 无效 → 需要**重新配对**（或 QR/Token）；App 按 `origin` 存会话，UI 要提示。不要试图把 HTTP Cookie 带到 HTTPS（`Secure` 与 audience 均不匹配）。
  - 证书信任：优先系统信任链（内网 CA 或公网反代证书）；自签/本地 CA 需要 App 侧显式信任（用户安装 CA 或带外指纹 pin）；ArkWeb 的 SSL 错误处理 API 不能“全部接受”，仅允许“已由用户确认指纹”的证书继续。建议 v1.1 仅支持系统信任的 HTTPS（反代/内网 CA），自签 pin 留到官方 O16。
  - 不开启 `Secure` 的 cookie 在 HTTPS 下也不会被发送，HTTP-only 站点不受影响；不要为了调试关 `Secure`。

### 5.3 推荐的反向代理/HTTPS 形态（不改 DSH 代码即可用）

- Caddy/Nginx 终止 TLS（真实证书或内网 CA 签发、SAN 含主机名/IP），反代到 `http://<bind-IP>:3080`；要求：保留外部 `Host`（`proxy_set_header Host $host`）、转发 `Upgrade`/`Connection`（WebSocket）、关闭对 /api 的 buffering 或加大超时、按官方要求处理路径前缀（`--public-url` 是前缀根；`dsh-host-webserver` 有 `<base href="./">`，带前缀的反代需剥离前缀）。
- `trustedHosts` 必须包含外部 host:port（`--trusted-host`），否则 403；`--public-url https://…` 只用于广告/QR/Cookie `Secure` 判断，不授予信任。
- 该形态下原生 App 只认 `https://host[:port]`，复用系统信任；cookie 变为 `Secure`。这是最小成本的 HTTPS 路线（无需等官方 O16）。注意 WS 上游仍是 h1，HTTP/2 到代理只对普通 HTTP 生效。

### 5.4 明确的“禁止项”（安全红线）

| 禁止 | 原因 |
|---|---|
| 自建配对服务/自定义令牌/伪造 `dsh-remote-*` Cookie | 平行认证；破坏官方身份/审计/撤销模型；审批 = owner 全权，绝不能被客户端自授 |
| 在 App 内起 localhost HTTP/WS 反向代理并把 ArkWeb 指向它 | 代理持有 owner bearer；会把页面 origin 变成 127.0.0.1 并重写 Host/Origin，等于绕过 Host/Origin 信任栅栏；本机其他进程/恶意页面可能直连代理；还需自造 TLS/证书语义。除非官方设计并背书本地桥（届时也需独立鉴权） |
| 用 `onSslErrorEventReceive` 无条件放行证书错误 | MITM 可窃取 owner Cookie；等同于关闭 TLS |
| 通过 `file://`、`data:`、本地 HTML 注入运行 DSH UI | opaque origin；fetch/Cookie/WS 全失效；易被本地文件/XSS 污染 |
| 缓存/复用已登录 index、API 响应、SSE/WS 数据到磁盘或原生层 | index 按 Peer 渲染（含访问快照）；跨 Peer/旧版本复用可泄露/错乱；API 含 owner 数据 |
| 改写 Host/Origin 绕过 `trustedHosts`/源检查 | 破坏 DNS rebinding / 跨站防线；应让用户用 `--trusted-host` 或 IP |
| 在 HTTP 下宣称“加密/安全”或自动接受自签证书 | 虚假安全；明文 LAN 仅限受信网络并明示 |
| 自动重发未确认的配对/消息/审批/工具调用 | 无幂等键，会重复副作用 |
| 把 launch token、配对 secret、Cookie 写入日志/剪贴板/云备份 | 凭据泄露；owner 级风险 |
| 从电脑端剪贴板/日志抓 token / 改写电脑端设置 | 用户未授权的凭据获取；破坏官方登录路径 |

### 5.5 兼容与故障归因

- **版本绑定**：v1 针对 0.3.0-rc.3 验证。配对端点/Cookie 语义相对稳定；但官方改字段（严格校验）时，App 需保持“ArkWeb 路径仍可用 + 原生仅做少量稳定端点”的隔离。诊断里显示 Host release；不做“未知版本禁止连接”，但提示未验证。
- **exact-key 风险**：任何未来的原生 WS 解析都要固定带版本协议；不要基于当前 `stream-protocol` 假定永久不变。
- **恢复配置是 Host 可改的**：`connection.recovery`（退避参数、`followBrowserNetwork`、15s 超时）会随同步配置下发，页面按它重连；原生不要硬编码“500ms/15s”作为判定依据（仅作默认参考）。若 Host 关了 `followBrowserNetwork`，3.5 的合成事件无效 → observer 不可用/无反应时走宽限 reload 回退。
- **错误分类映射**（用于 UI 与诊断）：连接被拒/超时 → Host 未启动/防火墙/错误 IP/仅 loopback；`403` → Host 未被信任（用 IP 或 `--trusted-host`）；`401` → 需配对/凭据过期/撤销；`429` → 轮询过快/创建过频；`404` → 非 DSH/版本不兼容/路径错；`503` → 认证暂不可用/插件未就绪；`413/400` → 请求非法；WS `1008` → 协议帧错误（客户端 bug/版本不匹配）；`1006` 且无 close → 链路问题（切网/后台/网络节点）；`gateway/carrier-lost` 是页面内可重试信号，不应显示为业务错误；`remote-access/denied` 是权限拒绝（owner 路径通常不会遇到）；`gateway/uplink-overflow` 是上行超限（非网络断开）。
- **多端并发**：同一 login 的多标签/多 WS 共享 Peer 是允许的（Remote）；不要用 `/connect` API 的单 socket 模型去初始化 UI。v1 App 只保留一个 DSH WebView。
- **设备管理**：配对登录出现在 owner 的 Remote 设备列表；`sourceIp` 是创建连接时 Host 看到的 IP（反代后是代理 IP，非设备身份）；App 可显示自身信息（可选）。被其他设备“退出登录”后：已建立 WS 会被网关关闭；App 最终约 4–6s 或更久发现，原生探活 `HEAD /` 401 → 清 cookie 重配对。

---

## 6. 可度量基准（先测 B0，再谈“更快”）

### 6.1 基线与对比组

| 代号 | 对象 | 登录状态 | 目的 |
|---|---|---|---|
| **B0-cold** | 系统浏览器 / Chromium 类浏览器，冷启动打开 `origin/`（已有 Cookie，走登录页直达） | 已登录 | 浏览器路径的冷启动基线 |
| **B0-warm** | 浏览器已打开页面、切走再回来/刷新 | 已登录 | 浏览器热恢复基线（若浏览器不保活则用刷新） |
| **B0-first** | 新浏览器从登录页（配对/Token）到可交互 | 未登录 | 首次接入基线（包含官方登录流程） |
| **B1-cold / B1-warm / B1-first** | DSH Remote v1（ArkWeb + 原生配对） | 对应状态 | 验收对象 |
| **B2**（未来） | 原生传输 PoC / 官方优化后版本 | — | 评估是否值得替换 ArkWeb |

配对审批的“人思考时间”不可控：B0-first / B1-first 拆成两段——`t_create→显示配对码`、`t_审批提交→收到 Cookie/进入页面`；测试自动化用已配对浏览器在固定时刻调用官方 `remoteConnection/decidePairing`（或 UI 自动点击）来提供 t0，避免把人的犹豫算进传输。所有对比必须**同一手机、同一 AP、同一 Host、同一测试会话**；两台手机/两个 AP 的结论只作定性。

### 6.2 指标、定义与采样

| 类别 | 指标 | 定义 | 采样/埋点 |
|---|---|---|---|
| 配对 | `pair.request→ticket.ms`、`pair.ticket→approve.ms`、`pair.approve→completed.ms`、`pair.complete→root-200.ms`、`pair.success.rate`、`pair.429.count`、`pair.cancel.confirm.ms` | 各阶段时间戳；approve 由测试夹具提供 | 原生状态机事件 + 测试端 decidePairing 时间戳（同一测试机/时钟域） |
| 冷启动 | `cold.navStart→onPageBegin.ms`、`cold.onPageBegin→FCP.ms`、`cold.navStart→shellReady.ms`、`cold.navStart→wsReady.ms`（$events ready）、`cold.navStart→firstData.ms`、`cold.bytes.total`、`cold.bytes.gzip`、`cold.requests.count`、`cold.304.count`、`cold.js.bytes` | 起点=原生触发 loadUrl；FCP/LCP 用 PerformanceObserver；wsReady=observer 看到的 `$events` ready；firstData=首个 baseline RPC/流完成（用观察器+选定 DOM 标记，统一口径） | observer + Resource Timing + 原生时间戳；可选 pcap |
| 热启动 | `warm.resume→interactive.ms`、`warm.probe.ms`、`warm.forceCycle.count`、`warm.reload.count`、`warm.draftPreserved` | 起点=回前台/点通知；interactive=统一 UI 标记（如输入框可用 + 当前会话内容可见） | 原生生命周期事件 + observer + 自动化 UI 断言 |
| 连接 | `ws.handshake.ms`、`ws.eventsReady.ms`、`reconnect.linkRestored→wsReady.ms`、`reconnect.linkRestored→firstData.ms`、`reconnect.attempt.count`、`reconnect.streamReopens`、`reconnect.bytes`、`ws.close.code` | linkRestored=测试夹具标记（如恢复 Wi-Fi/移除 netem 的时刻）；attempt 由 observer 的 WS close/open 计数；streamReopens 由 observer 解析 client→server `open` 帧（只读、仅 debug） | observer + 原生网络状态 + pcap |
| 操作往返 | `rpc.<endpoint>.p50/p95/p99`（wall：发送→响应 body 完读）；`rpc.bytes.req/resp`；`rpc.error.rate`；`rpc.concurrent.max`；选 3–5 个非 LLM 的只读端点（列表、设置、工作区）避免模型时延污染 | 注入 fetch wrapper 按 path 汇总；排除首次连接/缓存未热轮次；同一端点对比 B0 | observer + Resource Timing |
| 流式体验 | `stream.firstItem.ms`、`stream.interItem.p50/p95`（同一 turn 的 delta 间隔）、`stream.framesPer1kTokens`、`stream.bytesPer1kTokens`、`stream.frameSize.p50/p95`、`stream.longTask.count` | 固定提示词/固定会话；token 数由 Host 日志或响应文本估算；仅对比同一模型与回复长度窗口 | observer（只计数/大小、不落正文）+ 可选 Host 侧指标 |
| 重连后恢复 | `reconnect→pluginEvents.baseline.ms`、`reconnect→firstSnapshot.ms`、`missedEvents`（无法直接测；用 UI 状态/服务端审计验证）、`ui.stuckLoading`（超时未恢复次数） | 重连事件到各 baseline 完成；用观察器解析 `$events`/流序列，或 DOM 加载态；避免只看 WS ready | observer + UI 自动化 |
| 稳定性 | 断连次数/小时、恢复成功率（5s/10s/15s 内）、`reconnect.attempts` 分布、`whiteScreen`、`crash/ANR`、`401 loops`、`reconnectStorm`（60s 内 >3 次强制循环） | 定义窗口与阈值；自动化/日志 + hdc 崩溃日志 | 原生日志 + DevEco/hdc + 服务器日志（如可） |
| 流量/电量 | `idle.ws.bytes/min`、`idle.total.bytes/min`、`bytesPer1kTokens`、`battery.mAh/30min`、`radioWakes`（若可） | 空闲=页面 ready 后无操作 60s；电量用系统 Battery/DevEco Profiler；同亮度/同网络 | observer 计数 + `hdc`/电池统计；至少 3×30min |
| 缓存 | `cache.hitBytes`、`cache.requests`、`cache.revalidate304`、`cache.miss` | 冷/热、清缓存对照；拦截缓存前后对比 | Resource Timing（transferSize=0 可判缓存）+ 原生缓存统计 |

**采样方法**：

- 每次运行带 `runId`、设备、网络档、App 版本、Host release、基线代号；原始事件写 JSONL（`t` 用 `performance.now()` 的相对 ms；跨端事件用同一测试机 NTP/单调时钟，或只做差值近似并注明）。
- 冷启动/弱网场景每档 n≥20，RPC 每档 n≥100，切换/重连每档 n≥30；报告中位数与 p50/p95/p99 + bootstrap 95% CI；剔除/单独标注首次安装（系统页缓存、包安装、字体）；每轮之间固定冷却（如 10s）避免热缓存串档。
- 用 `hdc`/UI 自动化统一起点终点（如点击“连接”、回前台）；人工计时不可用于验收。测试夹具与 App 分开，避免自我报告偏差。
- 观察器仅 debug/bench 构建启用；生产不解析 payload；所有日志脱敏。

### 6.3 最小 benchmark 设计（仅设计，尚未实现）

建议目录（后续实现时）：

```
tools/bench/
  README.md                 # 如何跑，口径与 SOP
  scenarios.json            # 场景矩阵（见 6.4），每条=网络档+动作+测量项
  observer/observer.js      # 页面 document-start 只读观察器：包装 WS/fetch，计数/计时，不落正文
  host/netem.sh             # Linux 测试 Host 的 tc netem 配置/清除
  driver/run.mjs            # 编排：hdc 启停 App/浏览器、抓日志、触发切换、聚合 JSONL
  report.mjs                # 统计 p50/p95/p99、CI、与 B0 对比
  fixtures/                 # 固定提示词/会话、自动化审批辅助脚本（不修改 DSH）
```

**观察器事件格式（示意）**：

```json
{"t": 1234.5, "ev": "nav.start", "run": "cold-04"}
{"t": 1390.2, "ev": "ws.open", "path": "/api/remote.mux"}
{"t": 1601.8, "ev": "ws.msg.in", "bytes": 812, "kind": "item", "stream": "$events", "ready": true}
{"t": 1603.1, "ev": "rpc.end", "path": "/api/session/list", "status": 200, "ms": 88.4, "bytes": 4120}
{"t": 1705.0, "ev": "ws.close", "code": 1006}
```

**最小闭环**（先跑这 6 个 scenario，足够支撑 v1 验收）：

1. **SC-01 首次配对**：未登录 App；自动化电脑端在 t0 调 `decidePairing`；记录各阶段；n≥20。同时跑 B0-first（浏览器配对或 Token 登录）。
2. **SC-02 已配对冷启动**：杀 App → 启动 → 到 interactive；同机 B0-cold。测总字节/请求/304/JS 大小。
3. **SC-03 热恢复**：App 加载完成后回桌面 10s → 回前台 → 到 interactive；同时对比切后台 60s（Host 已 terminate WS）。n≥20。
4. **SC-04 Wi-Fi→蜂窝→Wi-Fi**：真实手机切换 + 固定 Host；记录 linkRestored→wsReady→firstData、强制循环次数、reload 次数、数据完整性；B0-warm 对照。n≥20。
5. **SC-05 静默黑洞**：Host 防火墙丢包/断 Wi-Fi（不发 FIN）15s 再恢复；测“多久显示断线/重连成功”。分别测前台（依靠 Host 2s 心跳 + 原生探活）与后台 60s 回来。
6. **SC-06 长输出 + 弱网**：netem 1 Mbps / 2% loss / 40ms；运行一段固定长回复；测帧数/字节数/每 1k token、RPC p95 是否被拖慢、重连后恢复时间。另选做 SC-07 Host 重启、SC-08 Cookie 撤销/401、SC-09 弱网大上传、SC-10 低端机内存回收。

**关键实现注意**：`onInterceptRequest` 的缓存命中与“observer 自身开销”分开测（observer 关闭 vs 开启，确认 <5% 偏差）；`$events` ready 的识别要基于 `open` 帧 endpoint 与首条 item 的 `type`（不解析业务内容）；对 pcap 只做带宽/包时序，不存内容。

### 6.4 测试矩阵（建议）

| 场景 | 网络 | 动作 | 重点指标 |
|---|---|---|---|
| S0 控制 | 同机 loopback / 仿真器 | 功能回归 | 配对/恢复逻辑正确性（不代表真实网络性能） |
| S1 LAN 理想 | Wi-Fi 6，5GHz；RTT≈1–5ms；0 丢包 | 冷/热/切换/长输出 | 全部主指标；B0 对照 |
| S2 2.4GHz/信号弱 | 2.4GHz，RTT≈10–30ms，少量丢包 | 冷启动、RPC、长流 | 与 S1 差值；是否触发误判 |
| S3 高 RTT | netem 60–80ms，0% loss | 冷/热/配对 | 握手、配对轮询、重连退避 |
| S4 丢包 | netem 2% loss（+20ms） | RPC、流、重连 | p95、重传等待、恢复时长 |
| S5 低带宽 | netem 1–5 Mbps | 冷启动、长输出、上传 | 字节数/时长/是否 OOM/超时 |
| S6 Wi-Fi↔5G 真实切换 | 关 Wi-Fi / 开 Wi-Fi | 切换瞬间 + 正在流式输出 | linkRestored→ready→firstData、重连次数、数据缺口 |
| S7 静默黑洞 | 丢包/断 AP 15s、60s 后恢复 | 前台/后台 | 断链发现时间、恢复、是否 reload |
| S8 后台生命周期 | 退后台 10s/60s/5min | 回前台 | warm.resume、是否崩溃/白屏、WebView 是否被回收 |
| S9 Host 重启 | 重启 DSH，窗口 1–30s | 观察自动恢复 | WS ready、是否需重新配对、Cookie 是否保留 |
| S10 凭据撤销/过期 | 另一设备 logout / 改系统时间不可取 | 前台/回前台 | 401 识别、清凭据、不循环、重配对成功率 |
| S11 长流 + 并发 | 长回复 + 打开会话/列表/审批 | 弱网 | 其它 RPC/流延迟、`streamOutboxBytes` 影响、UI 卡顿 |
| S12 大上传/下载 | 10/50 MB 文件或图片 | 弱网/切换 | 是否可完成、进度、取消、内存 |
| S13 低端机/内存压力 | 多个 App/清后台 | 冷启/恢复 | 是否被回收、OOM、骨架/恢复 |
| S14 安全回归 | 抓包/错误 Host/Origin/证书 | 负向 | 403/401 行为、无凭据泄露、无绕过 |
| S15 HTTPS（v1.1） | 官方 TLS / 反代 | 配对+冷/热 | 证书信任、Cookie Secure、重配对迁移 |

网络损伤建议：在 **Linux 测试 Host** 上用 `tc qdisc ... netem`（delay/loss/rate）最接近真实；或 Linux 路由器/AP 上做。Windows 主机可加一台 Linux VM 作 DSH Host。真实手机切换用 Wi-Fi 开关/飞行模式（不要只看模拟器）。

### 6.5 建议目标值（SLO 假设，待 B0 实测校准；不是实测结果）

**相对目标优先**（同机 B0 对照，最有说服力）：

| 指标 | 建议初始目标 | 备注 |
|---|---|---|
| 已配对冷启动到 interactive（LAN Wi-Fi） | B1-cold **≤ B0-cold**（不劣化）；目标 ≤0.85× | 首次安装不计入；若 WebView 冷启动慢于浏览器，用预热/骨架改善感知 |
| 热恢复（后台 ≤60s，回前台）到 interactive | **≤0.5× B0-warm**；初始参考 p50 ≤1.2s、p95 ≤2.5s | 正常路径 0 次 reload、0 次重配对 |
| 首次配对：审批提交→进入页面 | **≤ B0-first**；初始参考 p50 ≤1.5s、p95 ≤3.0s（不改官方 2s 轮询前提下） | 若官方 O3 上线，目标 ≤0.8s p50 |
| 网络切换：linkRestored→`$events` ready | 初始参考 p50 ≤1.5s、p95 ≤4s；**≥95% 在 10s 内**，≥99% 在 15s 内 | 不含用户还没恢复网络的时间；与 B0 同场景对比 |
| 静默黑洞前台：从断网到 UI 显示“重连中/离线” | ≤6s（Host 2s 心跳的最迟边界）+ 原生探活；目标 p95 ≤5s（回前台/切网场景） | 后台不承诺；回前台后 ≤2s 内给出状态 |
| 同一只读 RPC 的 p95 | **≤1.1× B0 同端点**；LAN 守护值 ≤250ms（若无 B0 数据） | 排除模型/长任务端点；按端点分别统计 |
| 重连后首份业务数据 | 目标 ≤2× 同场景 B0；不出现 >10s 的 `stuck loading` | 记录 pluginEvents baseline 与各流快照完成时间 |
| 空闲 WS 流量 | ≤2 KB/min/连接（实测 Ping/Pong 理论值远低于此） | 用 observer/pcap；若显著超出，定位额外心跳/轮询 |
| 数据正确性 | 固定场景下：无静默丢失且 UI 无长期 loading；pending waterfall 恢复后可回答；401 后不出现 >1 次自动重试循环 | 人工/自动脚本验收 |
| 稳定性 | 30 分钟反复切换/前后台：App 无崩溃/ANR；强制 reload 次数 ≤1；连接重连不引发持续 429/连接风暴 | hdc 日志 + Host 日志 |
| 电量 | 前台 idle 30min 相对 B0 劣化 ≤10%；后台不产生网络流量/定时唤醒 | 同亮度/同网络；低端机否则校准 |

**验收门**：B1 在 S1 上达到相对目标，且 S4/S6/S7 的恢复不劣于 B0；S11 无明显 HoL 级联；S14 安全负向全部通过；才能在发布说明里宣称“更快更稳”。“更快”应报告具体场景与置信区间，不做笼统承诺。

### 6.6 避免误测

- 不把“模型首 token 时延”当成传输指标（LLM 时延 > 网络）；用只读 RPC 与固定模型/固定输出长度的流式场景。
- 不把 loopback/仿真器数据当手机 LAN 结论；不把 Wi-Fi 6 5GHz 的数据当“移网稳定”。
- 不把 B0 没登录的冷启动和 B1 已登录的冷启动对比（不公平）；按 B0-first vs B1-first、B0-cold vs B1-cold 分开。
- 观察器、开发者模式、USB 调试、充电、屏幕常亮、省电模式都要固定并记录；USB 网络共享/VPN 改变路径要单独标注。
- 首次安装/首次打开字体/系统预加载等一次性成本单独跑；n 足够、轮次冷却；p95 至少几十个样本才有意义。
- 注意系统时钟跨越；用单调时钟；跨端用同一测试机时间源或只做差值。
- 不把“网页本身渲染/React 性能”误归为传输；用 Performance 分段（网络/脚本/渲染）或 DevEco Profiler 区分。
- 不把 `onPageEnd` 当 interactive；不把 WS open 当 ready；不把 `$events` ready 当数据就绪。

---

## 7. 分阶段路线图

### 7.1 R1 — v1.0（现在，客户端独立）

**范围**（与任务定义一致）：

- ArkTS 原生：端点解析（IPv4/主机名 + 端口，拒绝 loopback/wildcard；预留 scheme）；官方 pairing 状态机（request/status/cancel、码+倒计时、重试/429/未知结果、取消后再申请）；`id/secret` 安全随机；`Set-Cookie` 捕获；`HEAD /` 验证；安全存储；`WebCookieManager` 注入（含 HttpOnly）；401/403/503/429 错误分类与文案。
- ArkWeb：预热（隐藏/早期创建 + 匿名资源）、直载官方根页面、保留缓存/DOM storage、不退后台销毁；observer（debug）；前台/网络监听；探活 + 合成 online/offline 快速循环；离线壳/骨架；原生状态条。
- 不包含：HTTPS、QR、缓存拦截、原生传输、后台保活、离线队列。

**出口标准**：SC-01/02/03/04/05 达到 6.5 相对目标；真实配对端到端成功；Cookie/secret 不出现在日志；401/403 无循环；Host 重启自动恢复；安全负向测试通过；基线报告（B0/B1）归档。

### 7.2 R2 — v1.1–v1.2（客户端为主 + 跟进官方 P1）

- **HTTPS**：支持 `https://`（系统信任；官方 TLS 或反代）；`Secure` Cookie；换 scheme 重新配对引导；证书错误不绕过；文档化推荐反代配置。
- **配对 UX**：QR 扫码（官方 `?login=qr`）作为第二入口；最近主机/多 origin 会话；可选 Token 粘贴回退（明确警告，不保存）。
- **热恢复增强**：`ConnectionObserver` 生产可用（只读状态、不解析业务）；根据 observer 精准决定是否合成事件；`followBrowserNetwork=false`/observer 缺失的回退；`onForeground` 快速探活；网络切换 0 reload 率提升。
- **资源缓存**（benchmark gated）：immutable 资源本地缓存 + `onInterceptRequest`；冷启动 304 减少；按 URL/hash 隔离；上限/LRU。
- **首屏**：骨架/预渲染壳优化；配对等待时引擎预热的 A/B 实测；首屏字节与请求数优化结论（可能需要官方 O9）。
- **可观测性**：隐私合规的线上指标；诊断页（连接时间线、release、缓存命中、恢复路径）；用户可导出日志（脱敏）。
- **契合官方**：跟进 O1（嵌入桥）、O2（客户端心跳）、O3（配对长轮询）、O8（keep-alive）、O9（cache header）、O5/O6（若已验证）。

**出口标准**：B1 cold 仍 ≤B0；warm 明显优；切换恢复 p95 下降（记录证据）；HTTPS 路径通过 S15；缓存命中率/收益被证明；无新安全回归。

### 7.3 R3 — v2（官方协议配合后才做“原生传输”）

**前置条件（硬门）**：官方 O7 给出可版本化/协商的嵌入传输契约；O2 客户端活性可用；实测证明 ArkWeb 传输是剩余瓶颈（如 RPC p95、重连恢复、弱网吞吐不达标）。

**候选工作**（两者都需官方配合，按 O7 门）：

1. **原生 WS/unary 传输 PoC**（经 `__DSH_TRANSPORT__` 或官方 embed bridge）：实现 `fetch`/`createWebSocket` → `@ohos.net.webSocket`/HTTP；复用 `stream-protocol` 帧；客户端心跳/Pong 超时、快速重连、网络切换迁移（同 login/generation 重新挂接）、请求优先级、探活/取消；仍需保留 ArkWeb 回退。
2. **官方传输优化**：O4 `$events` 序号+重放、O5 小帧合并、O6 br/zstd/请求压缩、O12 二进制 sidecar（先图片/文件/日志）、O13 幂等键（为离线 outbox）、O14 优先级；
3. **h2/h3**：官方文档化 TLS 反代 + h2；QUIC 仅做研究/实验（若要，需 O7 协议版本化与原生传输配合）；
4. **原生 UI/原生流式渲染**：只有在 UI 渲染/React 性能成为瓶颈、且协议稳定后才考虑；不与传输混为一谈。

**注意**：R3 不是“必然替换 ArkWeb”。若 R2 已达到目标、ArkWeb 方案持续受益于 Host 同版本 UI，**保持 ArkWeb + 原生传输仅用于预热/探活/生命周期** 可能是更优性价比；每步都以 benchmark 决策门为准（见 7.5）。

### 7.4 R4 — 研究与 P2（不承诺时间）

QUIC 多路径/连接迁移；官方 mDNS/LAN 发现（O15）；TLS 自动配置与指纹 pin（O16）；推送通知（O18）；自服务撤销/受限角色（O17）；二进制全链路（O12）；端到端加密的 remote relay（非 LAN）。

### 7.5 决策门与“先别做”

| 决策 | 所需证据 | 若不足 |
|---|---|---|
| 做原生 `onInterceptRequest` 资源缓存？ | 冷启动 304/回源占比、弱网收益 > 复杂度；observer 显示显著时间 | 不做，保留 ArkWeb 缓存 |
| 做原生 WS/传输替换？ | O7 契约就绪 + 实测 ArkWeb 传输为剩余瓶颈（p95/恢复/吞吐）+ 原生 PoC 有明确收益 + 回退方案 | 不做；继续生命周期/预热/官方小优化 |
| 上 HTTP/2/3？ | 真实远程/高 RTT 场景收益；反代部署可行；先 TLS+h2；QUIC 单独研究 | 不做；LAN 不是瓶颈 |
| 做离线队列？ | 官方幂等键/去重 + 明确可重放操作集 + 审计 | 不做；只保草稿/状态 |
| 做自签 pin？ | 官方指纹引导（O16）或用户装 CA；明确 UX 与轮换策略 | 暂只支持系统信任/反代 |

### 7.6 待真机/探针验证清单（与 toolchain/protocol 任务交接）

- [ ] `WebCookieManager` 在 API 26 上写入 HttpOnly Cookie 的签名/时序（`includeHttpOnly` 四参；`configCookie` 异步完成→再 loadUrl；HttpOnly 是否被保存并按 `Cookie` 发出）。
- [ ] ArkWeb WebSocket 是否自动响应 Host 的 Ping；是否自动协商 `permessage-deflate`、上行是否压缩（抓包/DevTools 看 Sec-WebSocket-Extensions 与 RSV1）。
- [ ] ArkWeb 的 TCP/TLS 连接池是否会在“预热匿名资源→导航 `/`”之间复用（pcap 看 SYN 次数）。
- [ ] 合成 `window.dispatchEvent(new Event('offline')); ...('online')` 是否触发 `ConnectionController` 重连；`followBrowserNetwork=false` 时确认无效并走回退。
- [ ] 在 `document-start` 注入 observer 的 API（ArkWeb `javaScriptOnDocumentStart` / `registerJavaScriptProxy` 能力；以 API 26 文档为准）、同源与 CSP 影响；确认不影响页面 CSP（登录页 CSP 禁 eval；DSH 根页无 CSP）。
- [ ] `@ohos.net.http` 返回 `Set-Cookie` 的 header 形态（多值/大小写/逗号）；`HEAD` 是否支持；是否自动跟随重定向（Token 路径需禁跟随）。
- [ ] `@ohos.net.connection` 的 `netCapabilitiesChange` / `netAvailable` 回调在 Wi-Fi↔5G 下的实际顺序与延迟；注册时机；`getDefaultNet`/`getNetCapabilities` 如何判断当前是否 Wi-Fi/蜂窝/VPN。
- [ ] 应用退后台 / 回前台时 ArkWeb 的 WS 实际 close 码/时间；Host 端 terminate 日志；observer 是否及时收到 close；是否出现 1006 后重复重连。
- [ ] `HEAD /favicon.svg` 在 bind IP/trusted host 下确实 200；`HEAD /` 带 Cookie 200 / 无 Cookie 401；对 Host 渲染 index 的耗时影响。
- [ ] 无 Cookie 时 `GET /` 的 401 登录页大小/是否被 ArkWeb 缓存；我们的流程不会走到它。
- [ ] API 26 网络明文策略（是否允许 cleartext HTTP；能否限定仅私有网段）；自签/本地 CA 在 ArkWeb 的信任处理 API。
- [ ] `__DSH_BOOT__` 的 release 字段实际形状与读取方式（只读诊断用）。
- [ ] 实测 DSH Web 组合实际启用的 client 行数/首屏传输字节；index HTML 大小；304 数；`pluginEvents/follow` baseline 大小。
- [ ] 实测启动/冷/热/切换/黑洞数据（第 6 节），填掉 6.5 的目标值。

---

## 附录 A：证据索引（0.3.0-rc.3 安装包）

| 主题 | 文件（相对 `@ai/`） | 关键位置 |
|---|---|---|
| Connection 退避/超时/影响 | `dsh-client-connection/src/client/connection.ts` | 117-126, 144-152, 184-203, 252-273, 293-327 |
| 恢复默认值 | `dsh-client-connection/src/recovery-config.ts` | 31-38 |
| 网络事件绑定 | `dsh-client-connection/src/client/index.ts` | 209-222, 229-340 |
| unary RPC 帧/路径/响应 | `dsh-client-connection/src/client/rpc.ts` | 34-67, 80-136 |
| Host RPC 路由/状态码/附件 | `dsh-client-connection/src/rpc-host.ts` | 151-166, 189-210, 237-326 |
| HTTP bridge/超时/背压/300MiB | `dsh-client-connection/src/http-bridge.ts` | 15, 37-135 |
| Host/Origin 信任栅栏 | `dsh-client-connection/src/api-request-trust.ts` | 121-151 |
| `/connect` API 单 socket/吊销 | `dsh-host-authentication-token/README.md` | 48, 50, 61, 101-103 |
| Remote Cookie 格式/属性/验证 | `dsh-client-remote-connection/src/remote-auth.ts` | 156-158, 245-252, 260-294 |
| 配对路由/帧/限额 | `dsh-client-remote-connection/src/pairing-routes.ts`、`pairing-requests.ts`、`pairing-types.ts` | routes 13-15/33-42/65-125/134-138；requests 77-103/121-130/143-177；types 27-44 |
| Remote 配置默认值 | `dsh-client-remote-connection/src/index.ts` | 74-87 |
| 根路由 401/200、QR 交换入口 | `dsh-client-remote-connection/src/index.ts`、`host-route.ts` | index 129-219；host-route 39-119 |
| QR 登录页流程/限制 | `dsh-client-remote-connection/README.md` | 39-45, 59-77, 155-160 |
| 流协议帧/常量/解析 | `dsh-api-gateway/src/stream-protocol.ts` | 8, 34-96, 235-316 |
| mux 心跳/压缩/队列/发送 | `dsh-api-gateway/src/stream-server.ts` | 42, 81-86, 135-154, 195-220, 255-326, 343-399, 415-455 |
| Gateway 默认配置/事件注册 | `dsh-api-gateway/src/index.ts` | 148-150, 222-228, 262-287, 550-568 |
| Gateway 语义/限制 | `dsh-api-gateway/README.md` | 41, 45, 66, 92-99 |
| 客户端重连监督 | `dsh-api-gateway/src/client/stream-client.ts`、`remote-stream.ts`、`remote-events.ts` | stream-client 123-139, 281-420；remote-stream 102-218；remote-events 124-229 |
| 快照/journal 恢复语义 | `dsh-api-gateway/src/client/snapshot-stream.ts`、`journal-stream.ts` | snapshot 31-94；journal 83-130 |
| `$events` 不重放/待处理 waterfall | `dsh-api-remotes/README.md`、`dsh-api-gateway/README.md` | api-remotes 47-51, 79；gateway 92 |
| HMR baseline/流 | `dsh-client-hmr/README.md`、`dsh-client-modules/README.md` | hmr 62；modules 129 |
| WebServer gzip/upgrade/TLS | `dsh-host-webserver/src/index.ts` | 193-203, 313-341, 432-440, 608-768 |
| 静态文件缓存/ETag/index 无缓存头 | `dsh-host-frontend-static/src/index.ts`、`README.md` | src 91-123, 133-151；README 48 |
| 模块 combo/版本/immutable | `dsh-client-modules/src/index.ts`、`README.md` | src 210, 1300-1338；README 39, 43, 123, 129, 185-196 |
| Web 组合配置（gzip/host/roster） | `dsh-web-app/cordis.patch.yml` | 202-211, 241-243, 265-272 |
| Web 启动/TLS/公网部署 | `dsh-web-app/README.md` | 41-45, 59-66, 75-77, 129, 227-233 |
| Token 登录/Cookie | `dsh-host-authentication-token/README.md` | 12, 40-50, 69-73 |
| Access 快照/index 注入 | `dsh-api-remote-access/README.md` | 27, 48, 84-90 |
| 协议版本/原生导出说明 | `dsh-api-gateway/README.md` | 112 |

## 附录 B：快速参考（给实现者）

- **本地地址**：`http://<LAN-IP>:<port>`（默认端口 3080；默认只监听 `127.0.0.1`，必须 `--host` 指定局域网 IP；wildcard 不允许）。主机名需 `--trusted-host host[:port]`。若长时间显示“连不上”，先确认 Host 启动命令和电脑防火墙。
- **配对 body**：`{"id":"<uuid-v4>","secret":"<43 位 base64url>"}`，`Content-Type: application/json`，POST 到 `/pairing/request|status|cancel`；body 上限 1 KiB；不要带多余字段。
- **配对码**：8 位 `[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]`，仅给人眼看；`pollIntervalMs` 默认 2000；TTL 300000；过频 429 `slow-down`；`maxRetries=3`、`retryMaxDelayMs=10000`、`requestTimeoutMs=10000`。
- **Cookie**：`Set-Cookie` 仅在 `pairing/status` 200 `completed` 响应头（或 QR 204）；`dsh-remote-<base64url sha256(authority)>`；`HttpOnly; SameSite=Strict; Path=/; Max-Age=…`（HTTPS 才 `Secure`）；authority = `http(s)://Host[:port]`。存 Asset Store；`HEAD /` 验证 200；401 → 重配对。
- **不要**：`/connect` 用于 UI；无 Cookie 载 `/`；用 `document.cookie` 写 Cookie；缓存 index/API；`onSslErrorEventReceive` acceptAll；localhost 代理。
- **页面健康探针**：匿名 `HEAD /favicon.svg`；鉴权 `HEAD /`（200/401/403/503）。
- **恢复开关**：Host `connection.recovery.followBrowserNetwork` 可覆盖默认 true；退避实际 = cap×[0.5,1)；15s readiness timeout；`$events` ready 才算连上。
- **WS 帧**：文本 JSON；`open/item/end/cancel` ↔ `item/error/end`；`$events` 的 `ready/emit/waterfall/cancel`；`$events/result` 走 HTTP；binary 1003；exact-key 校验；重复 open 1008。
- **观测**：`__DSH_BOOT__`、boot release；`connection/reset`；`$events` ready；pluginEvents baseline；journal/snapshot catch-up；`gateway/carrier-lost` 是页面内重试信号。
- **测试口径**：B0 同机浏览器；冷/热/首次分开；FCP、shellReady、wsReady、firstData 分开；n 足够、p95 才有意义；目标值待校准。
