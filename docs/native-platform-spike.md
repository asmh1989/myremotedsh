# DSH Remote 2.x｜P0-03 / P0-05 平台能力侦察（HarmonyOS 7 · API 26）

修订 1.1 · 2026-12-17 · 任务 `task-4` · 作者：platform-spike
SDK：`D:\HarmonyOS\command-line-tools\sdk\default\openharmony\ets`，`apiVersion=26`、`platformVersion=26.0.0`、`version=26.0.0.105`（`oh-uni-package.json`）。
范围：只读 SDK `.d.ts`、本机 SDK 内权限定义、OpenHarmony 官方指南/开源实现与目标 DSH 0.3.0-rc.3 源码快照；**未改 `app/`、未用模拟器（设备验证由 lead 执行，结果回填于 §7.3）、未 git commit**。本文件不含任何真实凭据。

**修订 1.1（21:57）**：回填 lead 在 API 26 模拟器上的 P0-03 实测结果（§7.3）：ASSET 保存 + 冷启动读回 `persisted=true`、`HEAD /` 200、`session/list` 200、403 注入 → `forbidden`（不循环）；相关条目由「待实测」升级为「已实测」。**P0-05（WebSocket）仍全部待实测**，见 §7.2。`artifact` 参照 `device-verification-matrix.md`。

**证据状态用词**（沿用 `docs/native-workspace.md` 口径）：

| 标记 | 含义 |
|---|---|
| **已核源码** | 本机 API 26 `.d.ts` 原文逐行核对（`artifacts/native/P0-03/spike/sdk-excerpts.md`，110 条断言全部命中） |
| **官方指南** | OpenHarmony 文档/Gitee master 原文（来源见 `docs-sources.md`） |
| **源码旁证** | OpenHarmony 开源实现 master 快照（早于 API 26，仅解释机制，**不等价于 HarmonyOS 7 闭源行为**） |
| **已实测** | lead 在 API 26 模拟器上的观察 + 已落盘脱敏证据（§7.3）；本 spike 作者未运行模拟器 |
| **待实测** | 必须由 lead 在 API 26 模拟器/真机（含握手抓包）确认；本文不把推断写成实测 |
| **不支持 / 受限** | SDK 明确没有该能力，或只能降级 |

截至 2026-12-17 21:53，lead 在 API 26 模拟器上完成 P0-03 设备实测（§7.3）：ASSET 写入 + 杀进程冷启动读回、`HEAD /` 200、`session/list` 200、403 注入 → `forbidden`。**本文相应条目已标为「已实测」；P0-05（WS）及未列出的边界项仍为「待实测」**。建议实测结果同步回填 `docs/native-acceptance.md`（由 lead/red-verifier 维护）。

**证据文件索引**（`artifacts/native/P0-03/spike/`）：

| 文件 | 内容 |
|---|---|
| `sdk-facts.json` | 110 条 SDK 事实：claim、文件、行号、断言引文、文件 SHA-256、SDK 版本 |
| `sdk-excerpts.md` | 关键声明的逐行原文（带行号） |
| `extract-sdk-facts.cjs` | 只读提取器；对每个行号区间断言期望子串，SDK 变动即失败，可复现 |
| `sdk-sha256.txt` | 9 个 d.ts/kit 文件 SHA-256 |
| `openharmony-source-findings.md` | netstack / libwebsockets 源码旁证（Ping/Pong、Origin、压缩、Set-Cookie 形态） |
| `docs-sources.md` | 官方文档 URL、快照 commit、原文要点、华为问答来源 |
| `device-verification-matrix.md` | 设备验证清单 + **已回填的实测结果**（含逐条证据路径、待测清单、单测复跑记录） |

---

## 0. 结论速查

| # | 问题 | 结论 | 证据状态 |
|---|---|---|---|
| H1 | `http` 能否 HEAD / POST？ | 能。`RequestMethod.HEAD="HEAD"`（d.ts:1955）、`POST="POST"`（:1964），均 @since 6 | 已核源码；**已实测**：设备 `HEAD /` → 200（§7.3） |
| H2 | 能否禁用重定向？ | 能。`HttpRequestOptions.maxRedirects=0`（d.ts:389-400，@since 23，默认 30；超限 2300047） | 已核源码；禁用后 3xx 是正常响应还是抛错 **待实测** |
| H3 | 能否自定义 `Cookie`/`Origin`/`Referer`/`Sec-Fetch-Site`？ | 声明层：`header?: Object`（:171）任意自定义头；文档明确「cookies 自行加到 options」（:1322/:1384/:1450）；OpenHarmony 实现无过滤（直接 `CURLOPT_HTTPHEADER`）。`PairingApi.ets:90-100` 已在模拟器走过 Origin/Referer/Sec-Fetch-Site | 已核源码＋源码旁证；**已实测**：正常 HEAD 带 Cookie+Origin+Referer+Sec-Fetch-Site → 200；不带 Cookie + cross-site → 403（§7.3）。逐头抓包待补（可选） |
| H4 | `http` 是否共享 ArkWeb Cookie？ | **不共享**。`http` 无全局 jar；`enableAutoCookie`（:1898-1917，@since 26，默认 false）只在同一个 `HttpRequest` 实例内复用，而实例「一次请求一个，不可复用」（:51-57）。Web 模式做事后注入并手动传 Cookie | 已核源码＋官方问答 |
| H5 | 响应 `responseCode/header/cookies` 是什么形态？ | `responseCode: ResponseCode \| number`（**429 不在枚举里**，看数字）；`result: string\|Object\|ArrayBuffer`；`header: Object` 运行时是小写键对象；`cookies: string` 是 libcurl cookie-list（制表符格式），**原始 Set-Cookie 在 `header['set-cookie']`（string[]）** | d.ts 已核；header 形态为源码旁证，**打印一次待实测** |
| H6 | 连接复用、destroy、并发？ | 每个请求 `createHttp()`→`request()`→`finally destroy()`；API 26 默认 `reuseConnections:true`、`inactivityMs` 默认 118s（≤0 仍用 118s；指南示例写 0=不限制与 d.ts 冲突）。无「并发上限」API；官方 FAQ 称不限制；历史上有「同时存在 100 个 HttpRequest」的报错。应用层自限并发 4–6 | 已核源码＋官方指南/社区；destroy 是否清池化连接 **待实测** |
| H7 | 403（来源/信任栅栏）如何表现？ | 故障注入：不带 Cookie、`Sec-Fetch-Site: cross-site` → `HEAD /` 返回 `HTTP 403` → `phase=forbidden`；UI 文案「访问被拒绝」；未自动重试/配对循环 | **已实测**（§7.3）；403 不清凭据的恢复后读回待补证 |
| W1 | WS 能否 `connect` 并自定义 `Cookie`？ | `connect(url, options?)`（:444）；`options.header`（:104）任意自定义握手头（官方指南：「参数内容自定义」）；实现层追加进握手。**Cookie 是否被接受待实测** | 已核源码；待实测 |
| W2 | **WS 的 Origin 能过 DSH 源栅栏吗？** | **必须设 `supportOriginPort: true`**（d.ts:178-185，API 26）。默认 false 时自动 Origin **不带自定义端口** → `Origin: http://IP` 对 `Host: IP:3080` → DSH 403。**不要在 `header` 手写 Origin**（会与 lws 自动 Origin 重复） | 已核源码＋官方文档摘要＋源码旁证；**待实测（P0-05 一级阻塞）** |
| W3 | WS 消息类型/长度？ | `on('message', (err, value: string \| ArrayBuffer))`（:575）：文本→string、二进制→ArrayBuffer；DSH mux 是文本 JSON，二进制帧会被服务端 1003 关闭。`send(string)` 单条上限 5,242,864 B（:448-452）；回调/返回的 boolean 只表示「发送请求创建成功」 | 已核源码＋官方指南 |
| W4 | 服务端每 2s Ping，客户端会自动 Pong 吗？ | SDK 无 `on('ping'/'pong')`；客户端主动心跳走 `pingInterval`/`pongTimeout`（:149-168，默认 30s/30s，单位秒）。OpenHarmony 用 libwebsockets：其客户端解析器**自动回 Pong**（`client-parser-ws.c:439-475`），且 netstack 把 pingInterval/pongTimeout 映射到 lws `retry_policy` | 源码旁证；**待实测（连接能否活过 ~10s）** |
| W5 | 是否协商 permessage-deflate？ | SDK 无任何压缩选项/说明。OpenHarmony netstack 未设 `info.extensions` → lws 不发 `Sec-WebSocket-Extensions` → 标准 ws 服务端不会压缩（DSH 仅对 offer 的客户端协商）。**若实测被压，原生 WS 不可用** | 源码旁证；**待实测（看握手 `Sec-WebSocket-Extensions`）** |
| W6 | 能否并发多条 WS？ | 每个 `createWebSocket()` 独立连接；无文档上限。P0-05 是 **单条 WS 多逻辑流**，不要一逻辑流一 WS | 已核源码 |
| A1 | API 26 是否有 Asset Store Kit？ | **有**。`@kit.AssetStoreKit` 再导出 `asset`（kit L19-20）；`@ohos.security.asset.d.ts` `@since 11`，add/query/update/remove 与 Sync 版本、批量接口（26）齐全 | 已核源码；**已实测**：设备 ASSET add/load 成功、`persisted=true`（§7.3） |
| A2 | 能安全存 `dsh-remote-* name=value` 吗？ | 能，推荐 **ALIAS=固定短 hash、SECRET=value（≤1024B）、DATA_LABEL_NORMAL_LOCAL_1=非敏感元数据**；`CONFLICT_RESOLUTION=OVERWRITE` upsert；查询 `RETURN_TYPE=ALL`。**无记录抛 24000002，不返回 []** | 已核源码＋官方指南；**已实测**：保存 21:50:52 → 冷启动 21:51:17 读回 `persisted=true`（§7.3） |
| A3 | 卸载是否清除？ | 默认 `IS_PERSISTENT=false` → 卸载清除（API 21+ 清非群组数据）；设 true 要 `ohos.permission.STORE_PERSISTENT_DATA`（system_grant/normal，声明即可）。本项目**保持 false** | 已核源码＋官方指南＋SDK 权限定义；卸载未测 |
| A4 | 按端口隔离？ | ASSET 只认「应用身份+alias」，alias 由我们定：`dsh.remote.v1\|<hash(origin)>`，origin 含端口 → 同 IP 不同端口天然不同记录；元数据存完整 origin 并在 load 时精确比对 | 设计事实；纯逻辑单测通过（`:3090`≠`:3091` alias）；设备双端口实测待补 |
| C1 | 原生 http/WS 与 ArkWeb cookie 共享？ | **不共享**。两套存储；原生始终显式带 `Cookie: <pair>`（每 origin 只带该 origin 的一条）。 | 已核源码＋官方问答 |
| C2 | 能否按主机/端口清 Web Cookie？ | **不能**。`WebCookieManager` 只有 `clearAllCookiesSync`（全局）与 `clearSessionCookieSync`（全局会话 cookie）；`WebHttpCookie` 无 port 字段。唯一「按主机」手段是用 `configCookieSync(url, 'name=; Path=/; Max-Age=0', false, true)` 让该 cookie 过期（RFC6265，host+path+name 维度，**仍不分端口**） | 已核源码 |
| C3 | 现有注入时机可复用吗？ | 可。`WorkspaceView` about:blank → `onPageEnd` → `beginNavigation`：`fetchCookieSync(origin+'/')` 无则 `credentialStore.load(origin)` → `configCookieSync(origin+'/', cookieValueForWeb(cookie,true), false, true)` → `saveCookieSync()` → `loadUrl`。**pair 批准时先 `credentialStore.save`，不依赖先进旧 Web 页** | 已核当前工作树（`WorkspaceView.ets:118-165`）；**已实测**：pair 批准立即 save → 原生冷启动 load 成功（不经过旧 Web 页）；Web 注入路径本轮未重测 |

**一句话（修订 1.1）**：API 26 模拟器实测已证明 P0-03 主链路：**ASSET 按 origin 保存/冷启动读回 → 原生 `http` 带显式 Cookie+Origin `HEAD /` 200 → `session/list` 200**；403 注入得到 `forbidden` 且不循环。P0-05 用 `webSocket` 单连接在 SDK 面上可行，但**仍取决于两个必须设备实测的握手点**：`supportOriginPort:true` 的 Origin 端口、`options.header.Cookie` 是否发出；自动 Pong 与不压缩有较强源码旁证但未实测。绝不能假设 ArkWeb 的登录态对原生网络栈可见。

---

## 1. `@kit.NetworkKit` — `http`

导入：`import { http } from '@kit.NetworkKit';`（`kits/@kit.NetworkKit.d.ts:20,34`）。
声明文件：`.../ets/api/@ohos.net.http.d.ts`（下称 `http.d.ts`）。大小 131334 B，SHA-256 见 `docs-sources.md`。

### 1.1 创建、方法与 HEAD/POST

- `createHttp(): HttpRequest`（`http.d.ts:66`，@since 6）。文档原文（:51-57）：
  「To initiate multiple HTTP requests, you must create an **HttpRequest** object for each HTTP request. An **HttpRequest** object corresponds to an HTTP request. … When the request is no longer needed, call destroy() to release resources. Otherwise, memory leaks may occur.」
  → **每个 HTTP 调用新建一个 `HttpRequest`，`finally { request.destroy(); }`；不要复用同一实例发第二次。**
- `RequestMethod`（`http.d.ts:1927-2012`）：`OPTIONS/GET/HEAD/POST/PUT/DELETE/TRACE/CONNECT`（@since 6），`PATCH`（@since 26）。**HEAD 在 :1955，POST 在 :1964**。
- 现有 `PairingApi.ets:88-140` 已按「新实例 + finally destroy」写，且在配对 POST 上传了 `Origin/Referer/Sec-Fetch-Site/Content-Type/Accept/Cache-Control`；这是自定义头可用的正面先验。

### 1.2 `HttpRequestOptions` 全字段（`http.d.ts:75-509`）

| 字段 | 行 | 说明 / 默认 |
|---|---|---|
| `method?: RequestMethod` | 84 | 默认 GET |
| `extraData?: string \| Object \| ArrayBuffer` | 124 | 旧请求体/查询载体；API 26 建议改用 `body`/`queryParams`。不要传 `""`，没有就省略或 undefined/null |
| `expectDataType?: HttpDataType` | 135 | `STRING=0`（:2418）、`OBJECT=1`（:2427）、`ARRAY_BUFFER=2`（:2436）。RPC 用 STRING |
| `usingCache?: boolean` | 146 | 默认 **true**（竞品/指南 L34），对 API/首页/认证响应必须 `false` |
| `priority?: number` | 156 | [1,1000]，默认 1（当前代码用 100） |
| `header?: Object` | 171 | 支持 JSON 对象或 `Record<string,string>`；**不支持 Map**（官方指南示例注释）；自定义头无白名单（见 §1.3） |
| `readTimeout?: number` | 182 | ms，默认 60000；0=不限。指南：**从请求开始到结束的总时长**（含 DNS/连接/传输，http-request.md:29） |
| `connectTimeout?: number` | 191 | ms，默认 60000 |
| `usingProtocol?: HttpProtocol` | 200 | 可选，默认自动；LAN 明文 HTTP 用默认即可（HTTP/2 通常要 TLS） |
| `usingProxy?: boolean \| HttpProxy` | 216 | 默认系统代理；**传 `false`** 直连局域网（现有代码已设） |
| `caPath?: string` | 230 | 自定义 CA（沙箱 PEM 路径） |
| `caData?: string` | 246 | 自定义 CA 内容 |
| `sslType?: SslType` | 255 | `'TLS' \| 'TLCP'`（:654） |
| `clientEncCert?: ClientCert` | 263 | TLS 双向认证加密证书 |
| `resumeFrom? / resumeTo?` | 276/289 | 断点续传 |
| `clientCert?: ClientCert` | 297 | TLS 双向认证 |
| `dnsOverHttps?: string` | 307 | DoH |
| `dnsServers?: Array<string>` | 319 | 自定义 DNS |
| `maxLimit?: number` | 329 | 响应字节上限；默认 5×1024×1024，最大 100×1024×1024（:320-329） |
| `multiFormDataList?` | 337 | multipart；P0 不用 |
| `certificatePinning?` | 344 | 证书锁定 |
| `remoteValidation?` | 353 | 服务端身份校验（默认 system，**不要 skip**） |
| `tlsOptions?` | 361 | TLS 配置（证书版本/套件） |
| `serverAuthentication?` | 369 | 服务端凭证（@since 18） |
| `addressFamily?: AddressFamily` | 376 | @since 15：`DEFAULT/ONLY_V4/ONLY_V6`（:1214-1236）。IP 字面量无需；主机名可按需 `ONLY_V4` |
| `sniHostName?: string` | 388 | @since 23；最长 255 |
| **`maxRedirects?: number`** | **400** | **@since 23；默认 30；0=禁用；超限 2300047**（:389-400） |
| `customMethod?: string` | 416 | 覆盖 method（WebDAV 等）；不用 |
| `pathPreference?: PathPreference` | 423 | `'auto'\|'primaryCellular'\|'secondaryCellular'`（:672） |
| **`reuseConnections?: boolean`** | **439** | **@since 26；默认 true**；同一目标地址复用连接池 TCP（:424-439） |
| **`inactivityMs?: number`** | **454** | **@since 26；默认 118s**；(0, 2147483647]；**≤0 回退默认 118s**（:441-446）。文档示例注释「0=不限制」与 d.ts 冲突，以 d.ts 为准 |
| `usingSocks5Proxy?: Socks5Proxy` | 463 | @since 26；优先于 usingProxy；不用 |
| `enablePartialChain?: boolean` | 475 | @since 26；证书链校验 |
| `queryParams?: string \| QueryParamObject` | 492 | @since 26；自动 URL 编码（:686-709） |
| **`body?: string \| Object \| ArrayBuffer`** | **508** | **@since 26；与 extraData 同设时 body 优先**；可配合任意 method；string 原样发送、Object JSON、ArrayBuffer 二进制（:493-508） |

> `usingCache:false` + `usingProxy:false` + `expectDataType:STRING` + `maxRedirects:0` 是 P0-03 每个 RPC/HEAD 的必设项；`body` 是 API 26 推荐请求体字段（`NativeHttp.ets` 已用）。

### 1.3 自定义请求头（Cookie / Origin / Referer / Sec-Fetch-Site）

- **声明**：`header?: Object`（:171）。文档只说「自定义 header 字段」「支持 JSON 格式（如 `Record<string,string>`）」；`Map` 不支持。没有「禁止 Cookie/Origin」的条文。
- **官方注释**（三处重复）：`http.d.ts:1322`、`:1384`、`:1450` —「If you need to pass in cookies, add them to the **options** parameter.」→ 平台设计就是「cookie 自己放进 header」。
- **源码旁证**：`communication_netstack` 的 `http_exec.cpp:396-405` 把 options.header 逐项拼成 `K: V` 字符串，`:1560` 直接 `CURLOPT_HTTPHEADER`；全程没有白名单/黑名单/丢弃逻辑。libcurl 允许 `Cookie`、`Origin`、`Referer`、`Sec-Fetch-Site`、`User-Agent` 等。
- **注意**：
  - `header` 是 `Object`，ArkTS 里显式声明 `const headers: Record<string, string> = {...}`；带连字符的键用引号。不要传 `Map`。
  - 不要手动写 `Host`（libcurl 会按 URL 生成；除非确需覆盖，P0 不需要）。
  - `Cookie` 只放**当前 origin 的那一条** `name=value`（不要带属性、不要拼多条）。`RemoteCookie.pair` 已经是 `name=value`。
  - `Origin` 用 `endpoint.origin`；`Referer` 用 `origin + '/'`；`Sec-Fetch-Site` 用 `same-origin`（现有 `NativeHttp.ets` 与 `PairingApi.ets` 一致）。DSH Host/Origin 栅栏对缺 `Origin` 也放行，但不要依赖。
  - 不要记录 `headers`、`response.header` 中的 `set-cookie`、`response.cookies` 到 hilog。
- **待实测**：本地 echo server 或 DSH 侧确认 `Cookie` 真的到达；`Origin`/`Referer`/`Sec-Fetch-Site` 已在旧配对链路可用（模拟器先前验证），但 `Cookie` 是新增项。

### 1.4 重定向

- `maxRedirects`（:400，@since 23）：默认 30；**设 `0` 关闭**；服务器跳转次数超过设定值 → 错误码 `2300047`（d.ts:1346；errorcode-net-http.md）。
- 禁用重定向是「不跨源携带凭据」的根上保险：我们每个请求都手动带 Cookie，一旦自动跟随，libcurl 会把 `Cookie` 头继续发给 `Location` 目标。
- **未文档化**：当 `maxRedirects=0` 且服务器回 302 时，是返回正常 `HttpResponse`（`responseCode=302`，`Location` 在 `header['location']`）还是抛异常。OpenHarmony 的 libcurl 实现里 `FOLLOWLOCATION=0` 是返回 3xx 响应；**以设备实测为准**。`NativeHttp.ets` 目前按「返回 3xx 状态 → 上层拒绝」设计；若实测抛错，在 `failureKindOf` 里补映射即可（不要重试）。
- 任何 3xx 都按 **protocol-error / 需显式重新配对或回 Web** 处理，**不自动跟随**，也不把 `Location` 拼进请求。DSH 正常 `/`、`/api/*` 不应出现 3xx（`/?token=` 流程不走）。
- 可选：HTTP 拦截器（@since 22）有 `REDIRECTION` 拦截点可改目标；P0 不用，`maxRedirects:0` 更简单、更可证。

### 1.5 响应形态、超时与错误码

**`HttpResponse`**（`http.d.ts:2446-2531`）：

| 字段 | 行 | 说明 |
|---|---|---|
| `result: string \| Object \| ArrayBuffer` | 2464 | 由 `expectDataType` 决定；STRING 时 RPC JSON 是 string |
| `resultType: HttpDataType` | 2473 | 实际返回类型 |
| `responseCode: ResponseCode \| number` | 2484 | **`ResponseCode` 枚举（:2021-2355）不含 429**；一律 `Number(response.responseCode)` 后按数字分类（200/401/403/404/405/415/429/5xx/3xx） |
| `header: Object` | 2499 | d.ts 注释说「JSON 字符串」；**OpenHarmony 实现返回 JS 对象且键统一小写**（`http_response.cpp:39-59`）；`header['set-cookie']` 为 `string[]`（`http_exec.cpp:1611-1637`）。代码要同时兼容 string 与 object（现有 `NativeHttp.headerTextOf` 已兼容） |
| `cookies: string` | 2508 | 原始 cookie 数据；**OpenHarmony 是 `CURLINFO_COOKIELIST` 的制表符 cookie-list**（`http_exec.cpp:447-461`），不是原始 `Set-Cookie`。**不要把 `dsh-remote-...=...` 正则只跑在它上面** |
| `performanceTiming: PerformanceTiming` | 2516 | 含 `redirectCount`（:2622）等 |
| `connectionExtraInfo?: ConnectionExtraInfo` | 2523 | @since 24；`networkProtocolName`（HTTP/1.1、HTTP/2…）、TLS 版本等；可辅助判断是否复用连接（待实测） |

证据形态（源码旁证，待打印确认）：`response.header['set-cookie']` 是数组，元素形如 `dsh-remote-<hash>=v3....; Max-Age=2592000; Path=/; Expires=...; HttpOnly; SameSite=Strict`；`response.cookies` 行形如 `#HttpOnly_<host>\tFALSE\t/\tFALSE\t<expiry>\tdsh-remote-<hash>\tv3....`（Netscape cookie list，**`name`/`value` 是 tab 分隔**）。

**超时**：
- `connectTimeout`/`readTimeout` 默认均 60000ms，0 不限；官方指南：`readTimeout` 是**总时长**（含 DNS、排队、连接、传输），不是空闲超时。
- 建议：HEAD 探活 6000ms；只读 RPC 15000ms（现有 `NativeHttp.ets` 常量一致）；不要 0（挂死）；不做无限重试。
- 这两项在 `http_exec.cpp:1566-1567` 映射到 libcurl `CURLOPT_TIMEOUT_MS` / `CURLOPT_CONNECTTIMEOUT_MS`。

**错误码（`BusinessError.code`，`@kit.BasicServicesKit`）**：

| code | 含义 | 归类 | 处理 |
|---|---|---|---|
| 2300028 | Operation timeout | timeout / network | 仅安全读可重试（预算 1–2 次、指数退避）；写不确定，禁止自动重发 |
| 2300006 | 域名解析失败 | network | 提示检查网络/地址；不重试风暴 |
| 2300007 | 无法连接到服务器 | network | 同上（电脑 DSH 没开/端口错/不同网） |
| 2300008 | 服务器返回非法数据 | protocol/network | 不重试；提示版本/地址 |
| 2300009 | 拒绝对远程资源访问 | network/forbidden | 检查网络策略 |
| 2300055 / 2300056 | 发送/接收网络数据失败 | network | 断网/中途断开；读可重试，写不可 |
| 2300018 | 传输不完整 | network | 同上 |
| 2300047 | 重定向次数达到最大值 | protocol | `maxRedirects:0` 下不应出现；不跟随 |
| 2300027 | OOM | app | 提示释放内存 |
| 2300997 | 明文 HTTP 被拦截 | config | 检查 `network_config.json`；**本项目默认允许明文** |
| 2300998 | 不允许访问域名 | config | 元服务域名配置；本项目非元服务 |
| 2300999 | 内部错误 | network/unknown | 提示重试/切 Web |
| 201 | 权限拒绝 | config | 缺 `ohos.permission.INTERNET` |
| 401 | 参数错误（注意：这是**抛错**码） | bug | 代码参数错 |

> HTTP 业务状态（`responseCode`）与抛出的 `BusinessError.code` 是两套；401/403/404/415/429/5xx 通常是**正常返回的 responseCode**，不要等 catch。`result.ok=false` 的 DSH 业务错误是 HTTP 200 的响应体（由 `core/protocol/rpc.ts` 解析），属第三套。

**明文 HTTP**：`network_config.json` 的 `base-config.cleartextTrafficPermitted` 默认 true、`component-config.Network Kit` 默认 true（http-request.md:883-892）；本项目当前没有 `network_config.json`，Pairing 明文 HTTP 已能通。只有显式配成 false 才会 2300997。若将来加配置文件，**必须显式保持明文允许或给出 HTTPS 方案**。

### 1.6 连接复用、destroy 与并发

- **对象生命周期**：`HttpRequest` 一次一个、不可复用（:51-57）。每个调用 `http.createHttp()` → `await request.request(url, options)` → `finally { request.destroy(); }`。
- **`destroy()`**（:1722）：停止请求任务并释放系统资源；不要把它当成「一定会关闭 TCP」。API 26 的连接池行为：
  - `reuseConnections` 默认 **true**（:425-439）：「after an HTTP request is completed, the underlying TCP connection is not immediately closed. Instead, it remains in the connection pool. If subsequent HTTP requests have the same target address, the connection can be reused」。
  - `inactivityMs` 默认 **118s**（:441-446）；≤0 用默认 118s；`reuseConnections:false` 时不生效。
  - **`destroy()` 与连接池的交互（是否把连接踢出池/是否仍复用）d.ts 未说明 → 待实测**（观察 `performanceTiming`、服务端连接日志或 `connectionExtraInfo.networkProtocolName`）。
  - 建议：保留默认复用（LAN RPC 频繁，省 TCP 握手）；`usingCache:false` 不缓存响应；不要开 `enableAutoCookie`（凭据手动带，避免实例内隐式 cookie 状态）。
- **并发**：
  - d.ts 无并发上限字段、无队列 API。
  - 官方 FAQ〈http 请求并发的最大数量限制是多少〉（2026-10-26）：「http 请求并发数量目前没有限制」；论坛技术支持答（API 12+）：「无法设置，没有限制；网络资源都是信道资源，不会根据域名分配」。
  - 历史坑：2023 年旧文档/多个问答出现 `The request has been canceled or the number of requests exceeds 100`（旧文档曾写每个应用最多同时创建 100 个 `HttpRequest`）。当前 API 26 文档没有该限制描述，但**不要同时保留上百个未 destroy 的 HttpRequest**。
  - 建议：应用层串行/限流（同时 ≤4–6 个只读 RPC；写操作串行队列；1 条 WS 长驻），每个请求都 `destroy`；**不要用 `Promise.all` 几十个请求**（排队时间计入 readTimeout，易集体 2300028）。P0-03 的 HEAD+RPC 顺序执行，不构成并发压力。
- 不要复用 `HttpRequest` 来做 keep-alive；复用是底层的，不是对象级。

### 1.7 推荐 HTTP 调用骨架（可抄）

```ts
import { http } from '@kit.NetworkKit';
import { BusinessError } from '@kit.BasicServicesKit';

export interface HttpCallSpec {
  readonly method: http.RequestMethod;
  readonly path: string;              // 必须以 '/' 开头，禁止 '//' 或绝对 URL
  readonly cookiePair: string;        // 只传当前 origin 的 name=value；来自 CredentialProvider，不进页面状态
  readonly origin: string;            // normalizeEndpoint 的 origin，含端口
  readonly body?: string;
  readonly timeoutMs: number;
}

export async function callOnce(spec: HttpCallSpec): Promise<http.HttpResponse> {
  const request: http.HttpRequest = http.createHttp();   // 每请求新建
  const headers: Record<string, string> = {
    'Origin': spec.origin,
    'Referer': spec.origin + '/',
    'Sec-Fetch-Site': 'same-origin',
    'Accept': spec.body !== undefined ? 'application/json' : 'text/html',
    'Cache-Control': 'no-cache',
  };
  if (spec.cookiePair.length > 0) {
    headers['Cookie'] = spec.cookiePair;
  }
  if (spec.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const options: http.HttpRequestOptions = {
    method: spec.method,
    header: headers,
    body: spec.body,                  // 仅 POST 时给 string；HEAD 不设
    expectDataType: http.HttpDataType.STRING,
    usingCache: false,
    usingProxy: false,
    connectTimeout: Math.min(spec.timeoutMs, 5000),
    readTimeout: spec.timeoutMs,
    maxRedirects: 0,                  // API 23+；禁用自动跳转
    priority: 100,
    // addressFamily: http.AddressFamily.ONLY_V4,  // 主机名如遇 v6 首选可设；IP 字面量不用
  };
  try {
    return await request.request(spec.origin + spec.path, options);
  } catch (error) {
    const err: BusinessError = error as BusinessError;
    // err.code: 2300028 超时 / 2300006 DNS / 2300007 连接 / 2300997 明文被禁 ...
    throw err;
  } finally {
    request.destroy();
  }
}
```

**Set-Cookie 提取建议**（结构化，替代 regex 兜底）：

```ts
function setCookieLinesOf(header: Object | string): string[] {
  const out: string[] = [];
  if (typeof header === 'string') {
    // 某些版本可能给 JSON 字符串；尽量解析后再取 set-cookie
    try {
      return setCookieLinesOf(JSON.parse(header) as Object);
    } catch (e) {
      return out;
    }
  }
  const rec = header as Record<string, Object>;
  const raw: Object | undefined = rec['set-cookie'];
  if (typeof raw === 'string') {
    out.push(raw);
  } else if (Array.isArray(raw)) {
    for (const item of raw as Object[]) {
      if (typeof item === 'string') {
        out.push(item);
      }
    }
  }
  return out;
}
```

> ArkTS 对 `Array.isArray` + `as Object[]` 的写法可用；实际类型以设备打印为准（当前 `PairingApi` 用「`cookies` + `JSON.stringify(header)` 整体正则」也工作，但容易把别的 cookie 混进来——DSH 响应只有一条 `dsh-remote-*`，仍需只接受 `dsh-remote-` 前缀并校验 shape）。

**分类函数建议**（与现有 `core/connection/session-context.ts` 的 phase 对齐）：

| HTTP 结果 | phase | 后续 |
|---|---|---|
| 200 + envelope 合法 ok=true | ready/继续 | 正常 |
| 200 + `result.ok=false` | 业务错误（`core/protocol/rpc.ts`） | 不重试（除非业务码定义幂等） |
| 401 | `unauthorized` | **清除当前 origin 凭据**、loginTag 失效，显式重新配对；不自动循环；切 Web 前也需重新配对 |
| 403 | `forbidden` | **不清凭据**；不自动重试；说明 Host/Origin/信任设置；提供显式「回 Web」；不自动回配对循环 |
| 404/405 | `not-found` | 版本/路径不符；不重试；可回 Web |
| 415 | `bad-media` | 请求/响应格式不合；不重试；检查 Content-Type |
| 429 | `rate-limited` | 尊重节奏（有 `Retry-After` 则参考）；只读可延迟重试 1 次；不自动循环 |
| 5xx | `server-error` | 只读可退避重试（有限次）；写不自动重发 |
| 3xx | `protocol-error` | 不跟随、不重发；提示版本/地址异常 |
| network/timeout | `network-error` | 只读可重试（有限次）；写不自动重发；断网恢复走显式重试/重连策略 |
| 2300997/2300998 | `network-error`（配置） | 提示应用配置问题，不重试 |

---

## 2. `@kit.NetworkKit` — `webSocket`

导入：`import { webSocket } from '@kit.NetworkKit';`（`kits/@kit.NetworkKit.d.ts:22,34`）。
声明文件：`.../ets/api/@ohos.net.webSocket.d.ts`（下称 `ws.d.ts`，56318 B，SHA-256 见 `docs-sources.md`）。

### 2.1 创建、连接与 options

- `createWebSocket(): WebSocket`（`ws.d.ts:85`，@since 6）。**一条连接一个对象**。
- `connect(url: string, options?: WebSocketRequestOptions): Promise<boolean>`（:444；callback 重载 :375/:410）。文档明确：**返回的 boolean 只表示「连接请求创建成功」；是否 101 成功要监听 `on('open')`**（官方指南 L122/L206）。必须**先 `on('open'/'error'/'close'/'message')` 再 `connect`**，否则可能漏事件。
- `WebSocketRequestOptions`（`ws.d.ts:94-186`）：

| 字段 | 行 | 说明 |
|---|---|---|
| `header?: Object` | 104 | 自定义握手 HTTP 头（官方指南：「参数内容自定义」）；见 §2.3 |
| `caPath?: string` | 115 | 自定义 CA（沙箱 PEM） |
| `skipServerCertVerification?: boolean` | 124 | 默认 false；**永远不要 true** |
| `clientCert?: ClientCert` | 132 | 双向 TLS |
| `proxy?: 'system' \| 'no-proxy' \| HttpProxy` | 140 | **默认 `'system'`**；局域网直连建议显式 `'no-proxy'`（与 `usingProxy:false` 对齐，避免系统代理劫持局域网 WS） |
| `protocol?: string` | 148 | 设置 `Sec-WebSocket-Protocol`；默认 ""（不发）。DSH mux 不使用子协议，不设 |
| `pingInterval?: number` | 158 | @since 21；**默认 30s**；0 关闭；[0, 30000] 秒（d.ts 写 s；源码赋值到 lws `secs_since_valid_ping`，确为秒） |
| `pongTimeout?: number` | 168 | @since 21；**默认 30s**；须 ≤ pingInterval；[0, 30000] 秒 |
| `minSupportTlsProtocol?: TlsProtocol` | 177 | @since 26；`TLS_V_1_0..1_3`（:1132-1164）；明文 ws 不用 |
| **`supportOriginPort?: boolean`** | **185** | **@since 26；默认 false；见 §2.2（P0-05 关键）** |

- URL 长度限制 8196 字符（@since 26，`ws.d.ts:354-357`）；我们的 URL 是 `ws://<authority>/api/remote.mux`，远小于限制。
- 连接错误码（`ws.d.ts:359-369`；errorcode-net-webSocket.md）：`2302001` URL 错误；`2302002` 证书不存在；`2302003` 已存在连接（重复 connect）；`2302998` 不允许域名；`2302999` 内部错误。**升级被 401/403 拒绝没有独立错误码**，只有 `error` 事件（错误码 200，见 §2.7）。

### 2.2 ⚠ Origin 与 `supportOriginPort`（P0-05 一级阻塞项）

**事实链**：

1. `supportOriginPort?: boolean`（`ws.d.ts:178-185`，@since 26）：官方页面描述（见 `docs-sources.md` §3）：
   「控制 Origin 字段是否携带自定义端口号。**默认值为 false**。设置为 true 时：调用 connect 后，若 url 协议为 ws 且显式指定的端口不是 80，则 Origin 携带对应端口；wss 非 443 同理。设置为 false 时，Origin 字段不会携带端口号。」
2. OpenHarmony 源码旁证：netstack `websocket_exec.cpp:592-593` 设 `connectInfo.host=host:port`，但 `connectInfo.origin=address`（无端口）；libwebsockets `client-http.c:1206-1220` 据此生成 `Origin: http://<connectInfo.origin>` → 默认就是 **`Origin: http://192.168.x.x`**（丢了 :3080）。API 26 的 `supportOriginPort:true` 应会改为 `http://host:port`（源码旁证快照早于 API 26，未见其实现）。
3. DSH 的 Host/Origin 栅栏（`docs/protocol.md` §4/§7）：`Origin` 的 authority 必须等于 `Host`；`ws://IP:3080` 的 `Host: IP:3080`，若 `Origin: http://IP` → **403**，WS 升级失败。缺 Origin 允许、`Origin: null` 拒绝、`cross-site` 拒绝；但 Network Kit 无法关闭自动 Origin。
4. `options.header` 里手写 `Origin` **不可取**：netstack 的 `LwsCallbackClientAppendHandshakeHeader`（`websocket_exec.cpp:209-237`）把用户 header **追加**，lws 已经生成一条 Origin → 两条 `Origin`，Node 侧会合并/取第一个，结果不可控。**不要手写 Origin/Host/Upgrade/Connection/Sec-WebSocket-Key/Version**。

**结论/做法**：
- 连接 `/api/remote.mux` 时**必须** `supportOriginPort: true`（以及 `proxy: 'no-proxy'`）。
- 若设备实测 `supportOriginPort:true` 后握手仍 403，首先抓 Origin 值：如果是 `http://IP`（无端口）→ 该 API 在模拟器/ROM 上未生效；此时**原生 WS 路线被阻塞**。替代：① 仅用 Web 工作台承担 mux（原生只做 HTTP 只读）；② 不传 `Origin`？做不到（自动生成）；③ 自带 raw socket + TLS/WS 帧实现（`@ohos.net.socket` 存在，但工作量和风险高，不建议 P0）。**不要**改走 `https`/噪声绕过栅栏，也不要伪造 `Sec-Fetch-Site`。
- 先 `HEAD /` 探活再开 WS：HEAD 200 只证明 HTTP 凭据/栅栏 OK，不证明 WS 升级 OK；两者都成功才算 P0-05 打通。

### 2.3 自定义握手头与默认握手头

- `options.header`（:104）：「Header carrying optional parameters in the request for establishing a WebSocket connection. You can customize the parameter or leave it unspecified.」；官方指南：`options.header = { name1: "value1", ... }`；`on('headerReceive')` 可读响应头。
- **Cookie**：手写 `'Cookie': '<name>=<value>'` 放 `header`。OpenHarmony 实现用 `lws_add_http_header_by_name` 追加，无过滤（`websocket_exec.cpp:209-237`）；lws 自己不带 Cookie（无 cookie 引擎），所以不会重复。**是否真的发出必须设备实测**（若被剥，Native WS 不可用 → 回退 Web）。
- **lws 默认会发的握手头**（源码旁证 `client-http.c:1195-1227` + `client-ws.c:167-176, 214-216`）：
  `GET /api/remote.mux HTTP/1.1`、`Pragma: no-cache`、`Cache-Control: no-cache`、`Host: <IP:port>`、`Origin: http://<IP>[:port]`（见 §2.2）、`Upgrade: websocket`、`Connection: Upgrade`、`Sec-WebSocket-Key: <随机>`、`Sec-WebSocket-Version: 13`；若设了 `protocol` 还有 `Sec-WebSocket-Protocol`；**不发 `Sec-Fetch-*`、不发 `User-Agent`**（OpenHarmony 版本）。
- DSH 只要求 Host/Origin 栅栏与 Cookie；`Sec-Fetch-Site` 缺失 OK。**不要**把 `Sec-Fetch-Site` / `Origin` / `Host` / `Sec-WebSocket-*` 放进 `header`。
- 可额外放的只有 `Cookie`（以及无意义的 `Cache-Control: no-cache`）。建议：

```ts
const headers: Record<string, string> = { 'Cookie': credential.cookie.pair };
const options: webSocket.WebSocketRequestOptions = {
  header: headers,
  proxy: 'no-proxy',          // 局域网直连，避免系统代理
  supportOriginPort: true,    // API 26 必设：Origin 带 :3080
  pingInterval: 5,            // 秒；默认 30s 太慢（单位以实测为准）
  pongTimeout: 3,             // 秒；须 ≤ pingInterval
};
```

- **握手响应头**：`on('headerReceive', (headers: ResponseHeaders) => ...)`（@since 12，`ws.d.ts:722`），`ResponseHeaders = { [k:string]: string | string[] | undefined }`（:330）。可看 `sec-websocket-extensions`、`set-cookie`、`sec-websocket-protocol`。**是否对非 101 拒绝也触发，待实测**。

### 2.4 消息类型、长度、分片

- `on('message', (err: BusinessError, value: string | ArrayBuffer) => void)`（`ws.d.ts:575`）：文本帧→`string`；二进制帧→`ArrayBuffer`。DSH mux 只发文本 JSON；**收到 ArrayBuffer 即协议异常**（DSH 服务端对二进制客户端帧回 1003 关闭；服务端也不会发二进制）。
- `send(data: string | ArrayBuffer): Promise<boolean>`（:480）：**只发文本** `JSON.stringify(...)`。返回 true =「发送请求创建成功」（官方指南 L345），**不是**服务端确认；服务端业务错误走 `error` 事件帧（mux 的 `type:"error"`），不是 send 的失败。
- 发送上限 **5,242,864 B（5×1024×1024−16）**（:448-452、:467-470），超过返回 401 参数错误。DSH 侧流控更小（`stream-protocol.ts`：stream inbox 256 KiB / outbox 1 MiB，具体以 contract-scout 文档为准）；P0 的 `open/item/end/cancel` 帧只有几 KB。
- **分片重组**：OpenHarmony `websocket_exec.cpp:962-995` 对文本/二进制分片累计到 FIN 才 emit 一条 message（`lws_is_final_fragment`）；即 JS 收到的是**完整消息**，不是 WS 帧片段。仍需实测大帧（16 KB / 64 KB / 256 KB）是否完整。
- `dataEnd`（:695）事件在实现中每次 `message` 后也会发（`websocket_exec.cpp:124-127`）；对 mux 无意义，可不订阅。
- **不要**用 `send(ArrayBuffer)` 或接受二进制；mux 帧必须 UTF-8 文本 JSON。

### 2.5 心跳与超时（DSH Host 每 2s Ping）

**DSH 侧事实**（`docs/transport-plan.md` §0；`docs/protocol.md` 相关章节；wire-prober 可复核）：Host 每 2s 发 WebSocket Ping（控制帧）；约两个周期（4–6s）无 Pong/活动就终止连接；浏览器自动回 Pong，所以 Web 正常。

**HarmonyOS 侧**：

- 客户端 API **没有** `on('ping')/on('pong')`，也没有「是否自动回 Pong」的开关/文档。
- 官方指南（websocket-connection.md:23）只描述**客户端主动 Ping** 机制：从连接建立或上次收到 Pong 起，每 `pingInterval` 秒客户端发 Ping；服务端（支持 ws）收到后**自动回 Pong**；发 Ping 后 `pongTimeout` 秒内没收到 Pong 就主动断开。默认 `pingInterval=30s`、`pongTimeout=30s`（d.ts:149-168，单位秒）；`pongTimeout <= pingInterval`。
- **源码旁证（强）**：OpenHarmony 用 libwebsockets。`client-parser-ws.c:439-475` 收到 `LWSWSOPC_PING` 时注释「received … ping, sending pong」，设置 `pong_pending_flag=1` 并 `lws_callback_on_writable`；`ops-ws.c:1297-1319` 写出 Pong。收到 Pong 时 `lws_validity_confirmed(wsi)`（`client-parser-ws.c:477-485`）。netstack 的 `SetRetry`（`websocket_exec.cpp:535-558`）把 `pingInterval`/`pongTimeout` 映射到 `retry->secs_since_valid_ping` 和 `secs_since_valid_hangup`（= pingInterval+pongTimeout）。netstack 的回调表里没有 PING/PONG 分支（它们不进 JS，由 lws 核心处理）。
- **判断**：客户端**应会自动回 Pong**，所以 DSH 的 2s Ping 不会误杀；但这是 OpenHarmony master 源码旁证，**必须在 HarmonyOS 7 设备上实测**：连上 mux 后保持 ≥10s（最好 20s），看 `close` 是否因「无 Pong/活动」被 Host 断开；同时观察服务端日志/抓包是否有 Pong 帧（或至少连接存活）。
- **客户端主动心跳建议**：设 `pingInterval: 5, pongTimeout: 3`（秒；先用设备验证单位/是否接受）；默认 30s/30s 对 P0-07 断网检测太慢。lws 主动 Ping 会得到 ws 服务端自动 Pong（DSH 的 `ws` 库自动回 Pong）。
- **不要**在应用层用 `send()` 发 JSON 心跳：会进入 mux 解析，未知 type/streamId 可能触发 1008 关闭；DSH 只认 WebSocket 控制帧 Pong / 任意收到帧，但应用帧会破坏协议。也不要依赖 `dataEnd` 当心跳。
- **读超时**：WS `connect` 没有 timeout 参数（只有 TLS/心跳）；**自己加 `open` 看门狗**（如 8s 未 open → 关闭 + 报 timeout），以及「首次业务数据」看门狗（101 不代表业务可用，P0-05 要求 101 后必须收到可解码业务数据）。
- DSH Host 的 2s Ping 与我们的 5s 客户端 Ping 互不冲突；如果实测客户端主动 Ping 导致服务端异常（不大可能），可把 `pingInterval` 设为 0 关闭（但断网检测会更慢），或调大。

### 2.6 permessage-deflate / 压缩协商

- `ws.d.ts` 与官方指南**没有任何**压缩/permessage-deflate/`Sec-WebSocket-Extensions` 选项；也没有 `compress` 开关。因此「SDK 不提供显式控制」。
- 源码旁证（见 `openharmony-source-findings.md` §2.3）：`websocket_exec.cpp:488-521` 未设置 `info.extensions`；lws `ops-ws.c:2000` 令 `vh->ws.extensions = info->extensions`（NULL）；`client-ws.c:180-212` 遍历该列表生成 `Sec-WebSocket-Extensions` → **不发送该头**。虽然 BUILD.gn 编了 deflate/zlib，但未传入扩展列表。
- DSH 用 `ws` 服务端：客户端不 offer，服务端不会协商 `permessage-deflate`，因此下行文本帧不压缩、上行也不压缩。**有利**。
- **待实测**：`on('headerReceive')` 看响应里 `sec-websocket-extensions`；或抓包看请求 `Sec-WebSocket-Extensions`。若 native 端意外 offer 并协商成功，只要 lws 解压正常，业务文本仍应能收到；若协商后收到乱码/解压失败，则把该情况记为阻塞。**若 DSH 服务端被配置为强制压缩（当前源码非强制），原生 WS 不可用 → 回退 Web；不要自己实现 deflate。**
- `ws://` 明文下没有 TLS 层压缩；HTTP 的 gzip 只影响 HTTP 响应（libcurl 自动解压 gzip；`2300061` 说目前只支持 gzip 编码）。

### 2.7 事件、错误、关闭、并发与重连

**客户端事件**（均在 `ws.d.ts`）：

| 事件 | 行 | 回调 | 说明 |
|---|---|---|---|
| `open` | 541 | `AsyncCallback<Object>` | 收到 101 才触发；对象 `{status,message}`（源码）；**不代表业务帧可解** |
| `openInfo` | 585 | `AsyncCallback<WebSocketOpenInfo>` | @since 26；`{status,message,protocol?}`（:297-322） |
| `message` | 575 | `AsyncCallback<string \| ArrayBuffer>` | 见 §2.4 |
| `close` | 629 | `AsyncCallback<CloseResult>` | `{code:number, reason:string}`（:270-289） |
| `error` | 666 | `ErrorCallback` | 升级失败/连接错误/无状态断开都走这里（错误对象形态见下） |
| `dataEnd` | 695 | `Callback<void>` | 每次 message 后（源码）；不用于 mux |
| `headerReceive` | 722 | `Callback<ResponseHeaders>` | @since 12；读握手响应头 |

`off(...)` 均存在（:558/595/615/648/683/712/737）；关闭/销毁前 `off` 掉所有回调、置 disposed/generation 守卫。

**关闭**：`close(options?: WebSocketCloseOptions): Promise<boolean>`（:527）。`WebSocketCloseOptions { code?: number; reason?: string }`（:239-261）：`code` 必须正整数、[1000,1015]，缺省/越界会被设为 **1000**；`reason` 缺省 `"CLOSE_NORMAL"`。主动关闭用 `close({code:1000, reason:'client-leave'})`；`close()` 在已关闭/出错后可能 reject，用 try/catch 并幂等。**注意 1000–1015 范围外的自定义 code 不被接受**（DSH 服务端不会因我们自定义 4xxx 关闭而改变语义）。

**拒绝升级（401/403 等）**：
- 只有 `error` 事件，没有 HTTP 状态码字段（errorcode 200「服务器拒绝连接、握手失败」）。
- 源码旁证：`CreateError`（`websocket_exec.cpp:804-816`）生成 `{ code: 200, data: "<HTTP 状态码字符串>" }`；`OnError`（:872-887）经 `error` 回调发出。**`data` 不在 `BusinessError` 类型声明里**；可 `const detail = (err as WebSocketErrorLike).data ?? ''`（自定义 interface）；是否可用待实测。`open` 不触发；`openInfo` 不触发。
- 稳妥顺序：**先 `HEAD /` 探活**（200→继续；401→清凭据重配；403→禁回 Web）→ 再开 WS。若 WS `error.code===200` 且 `data` 为 `'403'`/`'401'`，按对应分类；若 `data` 读不到，就报通用 `mux-unavailable` 并提供回 Web。**未成功 open 前不要重试超过 1 次**。
- `headerReceive` 对拒绝响应是否触发待实测；如触发，可从 `ResponseHeaders` 看 `set-cookie`/扩展头，但不保证有 HTTP 状态行。

**并发多连接**：`webSocket.createWebSocket()` 每次独立；SDK 无客户端上限文档。P0-05 必须 **一条 WS 承载所有逻辑流**（`/api/remote.mux` 是有状态复用协议）；不要一个逻辑流一条 WS（会破坏「关闭一条流不影响另一条」并可能触发 DSH 的 Peer/连接约束）。**只有重连（整条 WS 断开）才重建 socket 并重新 open 所有逻辑流（新快照，无重放）。**

**关闭语义与重连**：
- 服务端关闭码：`1003`（收到二进制帧）、`1008`（非法帧/重复 streamId 等策略违规）、`1000/1001`（正常/离开）。客户端收到 `close` 时：`1003/1008` 是**协议/代码 bug**，不要立即自动重连重放；记录 code/reason（不含 payload），暴露 protocol-error，给用户显式「返回 Web」/「重试」；`1000` 属正常结束按策略决定是否重连；`1006`/无状态断开按网络错误走退避。
- 重连：只由**整条 WS 的 close/error** 触发；逻辑流层自动重新 `open`（DSH 快照流每次重连重发快照，无重放）；退避 1s→2s→4s→8s→15s→30s + 抖动（上限），仅在页面所在 generation 内；离开/切模式/登出立即 `close(1000)` 并递增 generation，旧回调丢弃。**写操作不自动重发**（P0 只读阶段不涉及）。
- **待实测**：101 后多久收到第一条可解码业务帧；`close` 的 code/reason 值；401 拒绝时 `error` 的 `code/data`；`openInfo` 是否存在/触发。

### 2.8 与 Node 手写 WS 经验对比

| 维度 | Node `ws`（wire-prober 的探针） | HarmonyOS `webSocket` | 影响 |
|---|---|---|---|
| 握手头 | 可任意改 `headers`（Origin/Cookie/Sec-Fetch-*） | `options.header` 自定义（实现为**追加**）；Origin 由 lws 自动生成，只能 `supportOriginPort` 调端口 | **最大差异**：不能自由改 Origin；`supportOriginPort` 是开关 |
| 压缩 | 默认可能 offer permessage-deflate；可 `perMessageDeflate:false` | 无选项；OpenHarmony 默认不 offer（待实测） | 若原生不 offer，服务端不压，简单 |
| Ping/Pong | 可 `ws.ping()`、`on('pong')`、`on('ping')` | 无 ping/pong 事件；内建 pingInterval/pongTimeout（自动 Ping + 自动 Pong 源码旁证） | 不能应用层观测心跳；靠连接存活/close 与 `pingInterval` 超时 |
| 消息 | `message(data, isBinary)`；string 或 Buffer | `message(err, string\|ArrayBuffer)`；ArrayBuffer 表示二进制 | 非文本帧对 mux 都是协议错误 |
| 升级状态 | `unexpected-response` 给 status/headers | 只有 `error`（可能带 data=status）；`headerReceive` 未知是否对拒绝触发 | 先 HEAD 探活；错误分类粗 |
| 超时/重连 | 自己用 timer | 自己加 open 看门狗；内建 ping 超时；重连自己写 | 同 |
| 帧大小 | 默认 maxPayload 100 MiB | 发送上限 5,242,864B；接收无明确上限（DSH 帧小） | 无问题 |
| 多流 | 单 WS 多路复用（同 DSH） | 同 | 协议层一致 |

**可直接照抄的 WS 连接骨架**：

```ts
import { webSocket } from '@kit.NetworkKit';
import { BusinessError } from '@kit.BasicServicesKit';

interface WebSocketErrorLike { code: number; message: string; data?: string; }

export async function openMux(
  origin: string, cookiePair: string,
  onText: (text: string) => void,
  onClosed: (code: number, reason: string) => void,
  onFailed: (kind: 'unauthorized' | 'forbidden' | 'network' | 'timeout' | 'other', detail: string) => void,
): Promise<webSocket.WebSocket> {
  const wsUrl: string = origin.replace(/^http:\/\//, 'ws://') + '/api/remote.mux';
  const ws: webSocket.WebSocket = webSocket.createWebSocket();
  let opened: boolean = false;
  let settled: boolean = false;
  const watchdog: number = setTimeout(() => {
    if (!opened && !settled) {
      settled = true;
      try { ws.close({ code: 1000, reason: 'open-timeout' }); } catch (e) {}
      onFailed('timeout', 'ws open timeout');
    }
  }, 8000);

  ws.on('open', (err: BusinessError) => {
    if (err) { return; }
    opened = true;
    settled = true;
    clearTimeout(watchdog);
  });
  ws.on('message', (err: BusinessError, value: string | ArrayBuffer) => {
    if (err) { return; }
    if (typeof value === 'string') { onText(value); }
    else { onFailed('other', 'unexpected binary mux frame'); }
  });
  ws.on('close', (err: BusinessError, value: webSocket.CloseResult) => {
    clearTimeout(watchdog);
    onClosed(value?.code ?? 0, value?.reason ?? '');
  });
  ws.on('error', (err: BusinessError) => {
    clearTimeout(watchdog);
    if (opened || settled) { return; }
    settled = true;
    const detail: string = (err as WebSocketErrorLike).data ?? '';
    if (detail === '401') { onFailed('unauthorized', detail); }
    else if (detail === '403') { onFailed('forbidden', detail); }
    else { onFailed('network', detail.length > 0 ? detail : 'ws error'); }
  });

  const headers: Record<string, string> = { 'Cookie': cookiePair };
  const options: webSocket.WebSocketRequestOptions = {
    header: headers,
    proxy: 'no-proxy',
    supportOriginPort: true,   // ⚠ 必须；否则 Origin 不带端口 → 403
    pingInterval: 5,           // 秒；待实测单位
    pongTimeout: 3,
  };
  await ws.connect(wsUrl, options);   // boolean 只代表请求创建成功
  return ws;
}
```

> 说明：`ws.close` 可能在尚未 open 时 reject，用 try/catch；`onClosed` 需要调用方做幂等（`error` 后可能紧跟 `close`）。上线前请按设备实测结果修正 `pingInterval` 单位、`error.data` 是否可读、`supportOriginPort` 行为。

---

## 3. 安全凭据持久化 — `@kit.AssetStoreKit`

导入：`import { asset } from '@kit.AssetStoreKit';`（`kits/@kit.AssetStoreKit.d.ts:19-20` → `@ohos.security.asset`）。
声明：`.../ets/api/@ohos.security.asset.d.ts`（下称 `asset.d.ts`，52376 B，@since 11；API 26 存在并可用）。

### 3.1 选型对比

| 方案 | 安全等级 | 适用性 | 结论 |
|---|---|---|---|
| **Asset Store Kit (ASSET)** | 系统安全环境（如 TEE）内 AES256-GCM 加解密；属主访问控制；锁屏/Auth 控制；别名唯一；**≤1KB 短敏感数据** | 直接按 alias 存 `dsh-remote-*` cookie value；API 11+，API 26 齐全；卸载默认清除 | **首选** |
| HUKS（`@kit.UniversalKeystoreKit`） | 密钥只在安全环境；导入/导出/加解密能力 | **不是 KV**：要自己生成/导入密钥、加解密、存密文（Preferences/文件）、管理 IV/auth；复杂度高且容易错用 | 备选；仅当还有 >1KB 机密需要自己封装时考虑，不建议 P0 |
| Preferences（`@kit.ArkData`） | **明文**（应用沙箱）；root/备份/调试可读 | 只存地址/时间戳/模式/非敏感 loginTag（现有 `AppPreferences` 正确） | **禁止存 cookie** |
| relationalStore | 明文 SQLite（除非自行加密） | 结构化大数据；不必要 | 不用于凭据 |
| 文件/缓存 | 明文 | — | 禁止 |

**ASSET 关键事实**（`asset.d.ts` + 官方指南）：

- **API**：`add(attributes: AssetMap): Promise<void>`（:58）、`addSync`（:116，@since 12）、`remove(query)`（:140）、`removeSync`（:188）、`update(query, attrs)`（:216）、`updateSync`（:269）、`query(query): Promise<Array<AssetMap>>`（:363）、`querySync`（:397）、`preQuery/preQuerySync/postQuery/postQuerySync`（:299/:329/:420/:442，用于大数据/二次查询）、`querySyncResult`（:460）、`batchAdd/batchRemove/batchUpdate`（@since 26，:86/:165/:242）。
- **`AssetMap = Map<Tag, Value>`**（:468）；`Value = boolean | number | Uint8Array`（:480）。**不是普通对象**，要 `new Map()` 并 `set(asset.Tag.X, ...)`。
- **Tag**：`SECRET`（:825，明文，Uint8Array **1–1024 B**，必填）；`ALIAS`（:833，Uint8Array **1–256 B**，必填，唯一索引，**不加密**）；`ACCESSIBILITY`（:841）；`REQUIRE_PASSWORD_SET`（:849，默认 false）；`AUTH_TYPE`（:857，默认 NONE）；`AUTH_VALIDITY_PERIOD`（:865）；`AUTH_CHALLENGE`（:873）；`AUTH_TOKEN`（:881）；`SYNC_TYPE`（:889，默认 NEVER）；`IS_PERSISTENT`（:896，默认 false）；`DATA_LABEL_CRITICAL_1..4`（:904-928）、`DATA_LABEL_NORMAL_1..4`（:936-960）、`DATA_LABEL_NORMAL_LOCAL_1..4`（:969-996）——均 Uint8Array，**不加密**，**不要放敏感信息**；`RETURN_TYPE`（:1004）；`RETURN_LIMIT`（:1012）；`RETURN_OFFSET`（:1022）；`RETURN_ORDERED_BY`（:1032）；`CONFLICT_RESOLUTION`（:1040）；`UPDATE_TIME`（:1048）；`REQUIRE_ATTR_ENCRYPTED`（:1063）；`GROUP_ID`（:1070，18+）；`WRAP_TYPE`（:1077，18+）。
- **枚举**：
  - `Accessibility`（:488-517）：`DEVICE_POWERED_ON=0`（开机后可访问）、`DEVICE_FIRST_UNLOCKED=1`（**默认**，首次解锁后）、`DEVICE_UNLOCKED=2`（屏幕解锁时可访问）。选 `DEVICE_FIRST_UNLOCKED`（现有实现）或 `DEVICE_POWERED_ON`；**写入、查询、删除要用同一个值**（查询/删除的该 tag 是条件）。
  - `AuthType`（:518-543）：`NONE=0x00`（默认）/`ANY=0xFF`（指纹/人脸/PIN 任一）；P0 用 NONE（不要每次读凭据拉生物认证，冷启动不可用）。
  - `SyncType`（:544-611）：`NEVER=0`（默认，不参与同步）→ 选它，不要把 cookie 同步到别的设备；其余为预留/受控。
  - `ConflictResolution`（:612-636）：`OVERWRITE=0`（覆盖原资产）/`THROW_ERROR=1`（默认，重复 alias 抛 24000003）。**save 用 OVERWRITE 做幂等 upsert**，或者在 update 中处理。
  - `ReturnType`（:637-665）：`ALL=0`（属性+明文；取 SECRET 必须）/`ATTRIBUTES=1`（仅属性，快）。
- **长度/默认**（官方 `asset-js-add.md:22-44`）：`SECRET` 1–1024 B；`ALIAS` 1–256 B；`DATA_LABEL_*` 1–2048 B（不加密）；`ACCESSIBILITY` 默认 `DEVICE_FIRST_UNLOCKED`；`AUTH_TYPE` 默认 NONE；`SYNC_TYPE` 默认 NEVER；`IS_PERSISTENT` 默认 false；`CONFLICT_RESOLUTION` 默认 THROW_ERROR；`GROUP_ID` 7–127 B。
- **错误码**（`asset.d.ts:1086-1262`，`BusinessError.code`）：
  - `24000001` ASSET 服务不可用；`24000002` **NOT_FOUND**（query/remove/update 找不到时**抛异常**，不是空结果）；`24000003` 已存在（重复 alias，非 OVERWRITE）；`24000004` ACCESS_DENIED；`24000005` 锁屏状态不匹配；`24000006` 内存不足；`24000007` 数据损坏；`24000008` 数据库失败；`24000009` 加解密失败；`24000010` IPC 失败；`24000011/12/13` Bundle/OS Account/Access Token 服务失败；`24000014` 文件失败；`24000015` 系统时间失败；`24000016` LIMIT_EXCEEDED；`24000017` UNSUPPORTED；`24000018` 参数校验失败（20+）；`24000019` INCONSISTENT_ATTRIBUTE（26）。
  - 公共：`201` 无权限、`401` 参数错误。
- **卸载**：`IS_PERSISTENT=false`（默认）→ 应用卸载时清除（API 21+：清非群组数据；API≤20：连群组也清）；`IS_PERSISTENT=true` → 卸载保留，需 `ohos.permission.STORE_PERSISTENT_DATA`（SDK `PermissionDefinitions.json`：system_grant / normal / since 11；`module.json5` 声明即可，无需运行时授权）。**DSH 登录凭据不应跨卸载保留**（用户卸载即登出）；保持 false，**不要**加该权限。
  - 设备恢复出厂 / 删除系统子用户 → 清空；设备迁移/克隆的 `SYNC_TYPE=NEVER` 不带走。
- **卸载以外**：`asset` 属主访问控制由系统取应用身份；同开发者其他应用/伪造身份不能读。`ALIAS`、`DATA_LABEL*` 不加密，**绝不能放 cookie value / 登录 token**（只放 origin、cookieName、path、savedAt 等）。
- **查询条数**：建议超过 40 条分批；我们按 alias 单条查询，不触发。
- **同步/异步**：`addSync`/`querySync` 可同步返回（可能在 UI 线程做加解密，耗时）；UI 启动路径优先 `await` 异步（与现有 `CredentialStore.ets` 一致）。`add`/`query` 抛 `BusinessError`，要 try/catch；`add` 后面接 `then` 的，也要 catch。
- **API 26 可用性**：d.ts、kit、权限定义都在；**模拟器是否具备 ASSET 服务待实测**（`24000001` 时降级）。现有 `CredentialStore.ets` 已用同上 API，并可 `persisted=false` 降级。

### 3.2 按 origin 保存 `dsh-remote-*` 的推荐设计（当前实现已基本采用）

**key 设计**：

- `ALIAS = "dsh.remote.v1|" + hash32(origin)`（当前实现：两个 32 位 hash 拼接为 16 hex；固定长度 ~30 B；**不要把完整 origin 放 alias**，因为 `ALIAS` 上限 256 字节且长主机名会超）。
- `DATA_LABEL_NORMAL_LOCAL_1 = JSON({ origin, cookieName, path, maxAgeSeconds, savedAt })`：
  - `origin` 完整 origin（`http://host:port`，不含路径）；load 时**精确比较 `meta.origin === origin`**，防 hash 碰撞/串源。
  - `cookieName`：`dsh-remote-<hash>`；`path`：`/`；`maxAgeSeconds`：来自 Set-Cookie 的 `Max-Age`（2600000 等）；`savedAt`：`Date.now()`。
  - 均非敏感，允许不加密；不写 cookie value。
- `SECRET = utf8(cookie.value)`（只存 value，不存 `name=`；name 在元数据）。value 字符集 `[A-Za-z0-9._~-]`，长度 8–1024（当前验证）；**保存前用 UTF-8 字节数校验 ≤1024**。
  - 也可整条 `name=value` 进 SECRET（仍 <1024），但当前拆开更省；两种都可；**不要把属性（`; Path=/; HttpOnly` 等）存进 SECRET**（不需要，属性由元数据表达）。
- `ACCESSIBILITY = DEVICE_FIRST_UNLOCKED`（或 `DEVICE_POWERED_ON`）；写入/查询/删除三处一致。
- `CONFLICT_RESOLUTION = OVERWRITE`；`SYNC_TYPE` 默认 NEVER；`IS_PERSISTENT` 不设（false）。
- **不使用 `GROUP_ID`、`WRAP_TYPE`、`REQUIRE_PASSWORD_SET`、`AUTH_TYPE`**（默认 NONE 即可；否则冷启动要解锁/生物认证，读取失败）。
- `ALIAS`/`DATA_LABEL` 不装敏感数据；日志不打印 `SECRET`。

**冷启动读取**：

1. `AppPreferences.init()` 读 `lastOrigin`、`autoReconnect`、`loginTag`、`workspaceMode`（默认 `web`）。
2. 若要直接进工作台：`credentialStore.load(lastOrigin)`（先内存缓存，未命中 `asset.query({ALIAS, ACCESSIBILITY, RETURN_TYPE: ALL})`）。
3. 无记录（`24000002`）→ 不假定 Web cookie 可共享；**显式去配对页**（或 web 模式才用 ArkWeb 自有 jar）。
4. 有记录 → `HEAD /`（带 `Cookie: name=value`）→ 200 进入；401 → `clear(lastOrigin)` + 重新配对；403 → 保留凭据、提示、可回 Web；网络错误 → 有限重试。
5. `load` 结果只放 transport/credential 内部私有字段，不写 `@State`/`@Prop`/global AppStorage；页面只拿 `credentialFound`/`credentialPersisted` 布尔和 phase。

**退出清除**：

- 显式「退出此设备的登录」：`credentialStore.clear(origin)`（内存 + ASSET remove；24000002 视为已无）+ 清当前 `loginTag`/lastOrigin；Web 模式再清 ArkWeb cookie（见 §4）。
- 401：只清**当前 origin** 凭据 + `loginTag` 失效 + 回配对；不自动循环。
- 403：**不清**凭据（可能是信任/来源/版本），不自动回配对。
- 「清除最近连接」：只清地址列表，不清凭据（现有 Index 文案正确）。
- 切换工作台模式 / 离开工作台：保留凭据，只递增 generation、取消订阅/定时器/连接。

**同 IP 不同端口隔离**：

- ASSET alias 基于完整 `origin`（`http://IP:3080` vs `http://IP:3081` 不同 hash）→ 两条独立记录；`load(origin)` 只按当前 origin 精确取，**永不回退到同 host 其他端口/上一条**。`meta.origin` 二次核对。
- 旧 cookie 不会被带到新 origin 的请求里（显式 `Cookie` 只来自当前 origin 的 load）。
- Web 模式例外：ArkWeb jar 按 RFC6265 **不按端口隔离**（见 §4.4）。

**写入失败的降级**：

- `save` 结果 `persisted: boolean`；失败时把凭据放**进程内存** `Map<origin, StoredCredential>`（`persisted=false`）——当前会话、当前进程仍可用；**不落 Preferences、不写文件、不进日志/URL**。
- 用户可见提示：「本次登录仅保存在内存中，重启应用后需要重新配对」；当前原生自检页显示 `仅本次内存（未持久化）`。另可在进入工作台时给 toast/横幅；`Index.onPairingApproved` 只 hilog 了 `persisted` 布尔，**建议加一次用户提示**（非阻塞）。
- 失败常见原因：`24000001`（服务不可用/模拟器无 ASSET）、`24000017`（不支持）、`24000005`（锁屏状态不匹配）、`24000006`/`24000009` 等；**任何异常都不能让配对流程卡住**（`.catch` 也进入工作台）。
- 若 `24000001`/`24000017`：本次进程后续 `load` 直接跳过 ASSET（避免重复失败）；其他错误不永久禁用（可能是暂时的锁屏/内存）。
- **不把 `SECRET` 超过 1024 字节的凭据截断**：要么拆（value 放 SECRET、name 在元数据；当前是这种），要么内存降级。当前 value 长度实测前，用 `TextEncoder` 字节长度校验并拒绝超限（保留内存副本）。
- 过期：`meta.maxAgeSeconds` + `savedAt` 可判断本地过期；可选在 load 时返回 null 并 remove（**非必须**：服务端 401 会清）。不要用过期的本地记录去循环重试。
- **`loginTag`**：本地非敏感隔离标识（每次成功配对重新生成随机 UUID/短串），存 `AppPreferences`（≤64 字符）；用于本地缓存/页面重建隔离，**不是**服务端登录 ID（DSH 的 login 身份在 cookie v3 `loginKey` 里，不要解析/依赖）。换 origin 或重配对 → 新 `loginTag`；冷启动复用 `lastOrigin` 对应持久化 `loginTag`。

### 3.3 最小可用调用样例（已与当前 `CredentialStore.ets` 对齐）

```ts
import { asset } from '@kit.AssetStoreKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { util } from '@kit.ArkTS';

const enc = (s: string): Uint8Array => util.TextEncoder.create('utf-8').encodeInto(s);
const dec = (b: Uint8Array): string =>
  util.TextDecoder.create('utf-8', { ignoreBOM: true }).decodeToString(b, { stream: false });

const ALIAS_PREFIX: string = 'dsh.remote.v1|';
const ACCESSIBILITY: asset.Accessibility = asset.Accessibility.DEVICE_FIRST_UNLOCKED;
const NOT_FOUND: number = 24000002;

function aliasOf(origin: string): Uint8Array {
  // 双 FNV-1a 32 位拼接，固定 16 hex；完整 origin 在元数据里精确比对。
  let a: number = 0x811c9dc5;
  let b: number = 0x9e3779b9;
  for (let i = 0; i < origin.length; i++) {
    const c: number = origin.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x01000193) >>> 0;
  }
  return enc(`${ALIAS_PREFIX}${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(8, '0')}`);
}

async function saveCredential(origin: string, cookieName: string, cookieValue: string, maxAgeSeconds: number | null): Promise<boolean> {
  const valueBytes: Uint8Array = enc(cookieValue);
  const metaBytes: Uint8Array = enc(JSON.stringify({
    origin, cookieName, path: '/', maxAgeSeconds, savedAt: Date.now(),
  }));
  if (valueBytes.length < 1 || valueBytes.length > 1024 || metaBytes.length > 2048) {
    return false; // 只能内存降级，绝不截断
  }
  const m: asset.AssetMap = new Map();
  m.set(asset.Tag.SECRET, valueBytes);                                  // 1–1024B
  m.set(asset.Tag.ALIAS, aliasOf(origin));                              // 1–256B
  m.set(asset.Tag.ACCESSIBILITY, ACCESSIBILITY);
  m.set(asset.Tag.CONFLICT_RESOLUTION, asset.ConflictResolution.OVERWRITE); // upsert
  m.set(asset.Tag.DATA_LABEL_NORMAL_LOCAL_1, metaBytes);                // 不加密，非敏感
  try {
    await asset.add(m);                                                 // 失败抛 BusinessError
    return true;
  } catch (error) {
    const err: BusinessError = error as BusinessError;
    // 24000001 服务不可用 / 24000005 锁屏不匹配 / 24000009 加解密失败 ...
    return false;                                                       // 调用者写内存缓存 + 提示
  }
}

async function loadCredential(origin: string): Promise<string | null> {
  const q: asset.AssetMap = new Map();
  q.set(asset.Tag.ALIAS, aliasOf(origin));
  q.set(asset.Tag.ACCESSIBILITY, ACCESSIBILITY);
  q.set(asset.Tag.RETURN_TYPE, asset.ReturnType.ALL);                   // 取明文必须 ALL
  try {
    const rows: Array<asset.AssetMap> = await asset.query(q);           // 无记录会抛 24000002，不是 []
    if (rows.length === 0) { return null; }
    const row: asset.AssetMap = rows[0];
    const secret = row.get(asset.Tag.SECRET);
    const metaRaw = row.get(asset.Tag.DATA_LABEL_NORMAL_LOCAL_1);
    if (!(secret instanceof Uint8Array) || !(metaRaw instanceof Uint8Array)) { return null; }
    const meta = JSON.parse(dec(metaRaw as Uint8Array)) as Record<string, Object>;
    if (meta['origin'] !== origin) { return null; }                     // 防碰撞/串源
    return dec(secret as Uint8Array);
  } catch (error) {
    const err: BusinessError = error as BusinessError;
    if (err.code !== NOT_FOUND) { /* 24000001 等：降级提示 */ }
    return null;
  }
}

async function clearCredential(origin: string): Promise<void> {
  const q: asset.AssetMap = new Map();
  q.set(asset.Tag.ALIAS, aliasOf(origin));
  q.set(asset.Tag.ACCESSIBILITY, ACCESSIBILITY);
  try {
    await asset.remove(q);
  } catch (error) {
    const err: BusinessError = error as BusinessError;
    if (err.code !== NOT_FOUND) { /* 记录失败，不阻断登出 */ }
  }
}
```

> `util.TextEncoder.create('utf-8')` / `util.TextDecoder.create('utf-8', { ignoreBOM: true }).decodeToString(...)` 是当前代码已在用、Lead 已验证可编译的 ArkTS 写法（规则见 §6）。

### 3.4 ASSET 相关设备验证

**已实测（lead，2026-12-17 21:50–21:51，§7.3）**：pair 批准后 `save` 成功 `persisted=true`（非内存降级）；杀进程冷启动 `load` 成功 `persisted=true`；随后 HEAD 200、session/list 200。说明 API 26 模拟器上 ASSET add/query（`RETURN_TYPE=ALL`）可用，`ACCESSIBILITY=DEVICE_FIRST_UNLOCKED` 在无锁屏密码的模拟器上可读写。**尚未测**：重复 add/OVERWRITE、24000002 边界、锁屏/重启、卸载清除、同 IP 双端口设备隔离、`persisted=false` 故障路径（见 `device-verification-matrix.md` A-B/A-C/A-D/A-E/P-2）。

---

## 4. `WebCookieManager` 与原生 Cookie 隔离

声明：`.../ets/api/@ohos.web.webview.d.ts`（下称 `web.d.ts`）；导入 `import { webview } from '@kit.ArkWeb';`，`webview.WebCookieManager`（:1075）。

### 4.1 事实核对：两套 Cookie 存储，**不共享**

| | ArkWeb (`WebCookieManager`) | 原生 Network Kit (`http` / `webSocket`) |
|---|---|---|
| 存储 | Chromium/ArkWeb cookie jar，按 app 持久化（约 30s 周期 + `saveCookieSync`） | 无全局 jar；`http` 每个 `HttpRequest`/curl handle 独立（`CURLOPT_COOKIEFILE ""` 仅该 handle）；`webSocket` 无 cookie 引擎 |
| 写入 | 页面 `Set-Cookie` 自动；`configCookieSync` | 只读响应 `Set-Cookie`（`header['set-cookie']` / `cookies`）；要自己保存 |
| 发送 | WebView 自动按 URL 域/路径匹配 | **必须显式 `Cookie: name=value` 头**（d.ts:1322） |
| 跨栈共享 | **不共享**（华为开发者问答明确：Native `http.createHttp()` 不会自动共享 ArkWeb cookie 仓库） | 不共享 ArkWeb；`enableAutoCookie`（API26，默认 false）只在**同一个 HttpRequest 实例**内复用（:1898-1917），而实例不可复用 |
| 跨端口 | 按 RFC6265 **不隔离端口**（仅 domain/path） | 由我们的 CredentialProvider 按 origin（含端口）隔离 |

**结论**：P0-03 不能写「ArkWeb 有登录态 → 原生也能用」；必须 **pair 批准时把凭据存入 ASSET/内存**，原生请求显式带 Cookie。反过来，原生登录也不会自动写进 ArkWeb jar：Web 模式需要 `configCookieSync` 注入（现有 `WorkspaceView` 已从 `credentialStore.load` 注入）。

### 4.2 `WebCookieManager` API 行为与清除范围

| API | 行 | 行为 |
|---|---|---|
| `fetchCookieSync(url, incognito?, includePartitionedCookies?)` | 1110 / 1525（26 加重载） | 返回该 URL 匹配的**全部 cookie 值**，分号分隔；不能单独取某条；无匹配抛 `17100002`（URL error）。`includePartitionedCookies` @since 26 |
| `fetchCookie(url, ...)` | 1124/1138/1505 | Promise 版 |
| `fetchAllCookies(incognito)` | 1492（@since 23） | `Promise<Array<WebHttpCookie>>`：可枚举 name/path/domain/isHttpOnly/isSecure/expiresDate/isSessionCookie/samesitePolicy（:8093-8157），**无 port 字段** |
| `configCookieSync(url, value, incognito?, includeHttpOnly?)` | 1207 / 1247 | 写一条 Set-Cookie 格式的 cookie；**同 host+path+name 则替换**；过期的不存；多次调用逗号/分号分隔（注：多 cookie 建议逐条调用）；`Secure` 属性要求 https；**要覆盖 HttpOnly cookie 必须用 4 参重载且 `includeHttpOnly=true`**；建议在 Web 页面加载前调用；每 30s 也周期落盘 |
| `saveCookieSync()` | 1315 | 强制落盘；**PC/2-in-1/tablet 上 session cookie 不持久化**（DSH cookie 有 Max-Age=30d，不是 session cookie，正常可持久化） |
| `clearAllCookiesSync(incognito?)` | 1410 | **清除整个 jar 的全部 cookie（全局，不按 host/port）**；无按主机/端口清除 API |
| `clearSessionCookieSync()` | 1450 | 只清 session cookie（也全局） |
| `existCookie(incognito?)` | 1391 | 是否有 cookie |

**能否按主机/端口清？**
- **不能按端口**：cookie 作用域无端口概念，`WebHttpCookie` 没有 port；任何 cookie API 都只认 URL/host/path。
- **没有「按主机批量删」API**：`clearAllCookiesSync` 是全局。要只清某 origin 的 DSH cookie，只能：
  1. 已知 cookie 名（`dsh-remote-<hash>`，由 origin 的 authority 计算或从存储元数据取）→ `configCookieSync(origin + '/', '<name>=; Path=/; Max-Age=0', false, true)` 把它过期掉 → `saveCookieSync()`；只能改/清 name+path+domain 匹配的那条，**依然会作用于同 host 所有端口**（因为 jar 不分端口）。
  2. 不知道 cookie 名/要彻底清 → `clearAllCookiesSync(false)` + `saveCookieSync()`；**影响本应用所有主机**。
- 现有 `Index.performLogout`（`Index.ets:497-508`）调用的是 `clearAllCookiesSync(false)` → 全局清（用户明确点「退出此设备的登录」，可接受；多 origin 时会把其它主机 Web 登录态也清掉，需在文案/验收中注明，或改装为按当前 origin `configCookieSync` 过期 + 仅原生存储 clear）。**当前实现为全局清除，验收时按「全局」记录，不声称按主机清除。**
- `configCookieSync` 的 URL 作用域：传 `origin + '/'` 即可（domain 由其推导；传域名也可能被接受，见 :1174-1182 注释）；**cookie 不按端口隔离**。
- `fetchCookieSync(origin + '/')` 无匹配会抛 `17100002`，要 try/catch（现有 WorkspaceView 已 try/catch）。

### 4.3 现有注入时机与离线 pair→native 保存点

**现有 Web 注入**（`views/WorkspaceView.ets`，当前工作树）：
1. Web 初始 `about:blank`，等 `onPageEnd`（`beginNavigation` 由 `onPageEnd` 触发，`WorkspaceView.ets:110-165`）；避免 about:blank 导航覆盖 `loadUrl`。
2. `fetchCookieSync(this.origin + '/')`（:129）；已有 → 认为 jar 可用。
3. 无 → `credentialStore.load(this.origin)`（:141）→ `cookieValueForWeb(stored.cookie, true)`（:155，`name=value; Max-Age=...; Path=/; ...; HttpOnly; SameSite=Strict`）→ `configCookieSync(origin + '/', value, false, true)` → `saveCookieSync()` → `loadUrl`。
4. `onNeedPair` → Index `handleWebNeedPair`：清当前 origin 凭据 + `loginTag=''` + 回连接页（:431-454）。
- 这套时机**可用**；`saveCookieSync` 强制落盘避免重启后丢（DSH Cookie 是持久 cookie）。
- 注意：`WorkspaceView` 中「fetchCookieSync 非空就复用」的分支可能取到同 host 其他端口/旧登录的 cookie（jar 不分端口）；页面随后 401 会走 `onNeedPair`，可接受但会多一次 401 加载。若要做到严格 origin 隔离，**Web 模式也可总是按 `credentialStore.load(origin)` 注入当前 origin 的那条**（覆盖同名；不同名旧 cookie 仍会随 host 发出，但 DSH 只认 authority-bound 自己的 cookie 名）。P0 可记录限制，不必追求 ArkWeb 按端口隔离。

**pair→native 保存点**（当前工作树已实现；已实测）：
- `Index.onPairingApproved`（当前 `Index.ets:244-272`）：拿到 `cookie` 后立即 `credentialStore.save(endpoint.origin, cookie)`，**完成后**才 `scheduleEnterWorkspace`；无论 save 成功/失败/异常都进入工作台（失败=内存降级）。`workspaceCookie` 状态/`@Prop` 已移除，页面只拿 `origin`/`authority`/`loginTag`/`generation`。
- **设备实测（§7.3）**：21:50:52 批准保存 → 21:51:17 杀进程冷启动 `load` 返回 `persisted=true`；UI「已从受保护存储读取」→ HEAD 200 → `session/list` 200。证明「不进入旧 Web 页也能保存登录态」的路径成立。
- **冷启动**：`AppPreferences` 读 `lastOrigin` + `autoReconnect` → `openWorkspace` → 原生页 `credentialStore.load(origin)`；无记录 → `onNeedPair`（重新配对），不假设 ArkWeb 同步。
- **退出**：`performLogout` 清 ASSET 当前 origin + `loginTag=''` + lastOrigin + `clearAllCookiesSync(false)` + `saveCookieSync()`。
- **离开**（`leaveWorkspace`）：保留凭据；只递增 generation。
- **切模式**（`onChangeWorkspaceMode`→`applyWorkspaceMode`）：`connectionGeneration=epoch.next()`、`stage='switching'`、80ms 后重开；旧页 `aboutToDisappear` 需取消连接/定时器（待 WS 实现时核对）。`SettingsSheet` 已有开关，默认 `web`。

### 4.4 同 IP 不同端口隔离

| 层 | 行为 |
|---|---|
| 原生 `CredentialProvider` | **强隔离**：alias 由完整 origin hash；`load(origin)` 只取该 origin；cookie 不跨 origin 复用；`meta.origin` 精确校验 |
| 原生 HTTP/WS 请求 | 只带当前 origin 的 `Cookie`；不共享 jar；`maxRedirects:0` 不跟随 |
| ArkWeb cookie jar | **不隔离端口**：`http://IP:3080` 的 cookie 也会匹配 `http://IP:3081`（RFC6265，`WebHttpCookie` 无 port）。DSH cookie 名是 `dsh-remote-<sha256(authority)>`（authority 含端口），因此发往 3081 的那条 3080 cookie 不会被 3081 的 DSH 接受（名字不同），但**值确实被发送到了同 host 另一个端口**。P0 验收应记录「Web 模式存在同主机跨端口 cookie 暴露面（浏览器模型限制）；原生模式已按 origin 隔离」。**不要**声称 `WebCookieManager` 按端口隔离。 |
| 清除 | ArkWeb 只能全局清或按 name/path 过期（同 host 所有端口）；ASSET 可按 origin 精确清 |

---

## 5. 设计草案（接口与接入点）

与当前工作树对齐（`core/connection/session-context.ts`、`services/CredentialStore.ets`、`services/NativeHttp.ets`、`services/NativeSessionSdk.ets`、`workspace/NativeWorkspacePage.ets` 已存在）。下面是**目标形态**与补全建议；不要求推翻现有命名。

### 5.1 `SessionContext`（凭据无关）

已有 `core/connection/session-context.ts`：`WorkspaceMode`、`ConnectionPhase`、`ConnectionEpoch`、`SessionIdentity{origin,authority,loginTag,generation}`、`makeSessionIdentity`、`phaseForHttpOutcome`、`canRetryPhase`。建议保持并在原生页/连接层使用：

```ts
export interface SessionContext {
  readonly origin: string;         // 规范化 http://host:port（来自 NormalizedEndpoint，唯一 URL 来源）
  readonly authority: string;      // host[:port]，仅显示/日志对照（不要拿它拼 URL）
  readonly loginTag: string;       // 本地非敏感隔离标识，每次成功配对重新生成（≤64 chars）
  readonly generation: number;     // ConnectionEpoch.next()；异步回调先校验 isCurrent
  readonly workspaceMode: WorkspaceMode; // 'web' | 'native'，缺省 'web'
  // 注意：没有任何 cookie/token/secret 字段；也不把完整 Cookie 作为 @State/@Prop。
}
```

- **login 隔离标识**：`loginTag` 由本地生成（`util.generateRandomUUID(false)` 或 `Date.now()+random`），**不是**服务端 ID；新配对→新 tag，冷启动沿用持久化 tag，登出/401→清空。用途：本地 cache key 前缀（如 `sessions:<origin>|<loginTag>|...`）与页面/订阅代次作用域；不要从 cookie 里解析/信任 `deviceId`。`AppPreferences` 已存 `loginTag`（≤64）。
- **generation**：挂载工作台、切模式、离开、重配、登出、重连时 `epoch.next()`；每次异步续体/回调先 `isCurrent(token)`；`NativeWorkspacePage` 已有 `generation` prop（`Index.ets:654`）。
- `ConnectionPhase` 已覆盖 `idle/probing/ready/unauthorized/forbidden/not-found/bad-media/rate-limited/server-error/network-error/protocol-error`；建议 Mux 新增的 phase 都落到这些，**不新增带凭据的字段**。

### 5.2 `CredentialProvider` 接口

当前 `CredentialStore` 已具备 `save/load/clear/isPersistentAvailable`。建议抽成接口（便于单测/替换；页面只拿 `StoredCredential` 给 transport，不拿字符串）：

```ts
export interface StoredCredential {
  readonly origin: string;
  readonly cookie: RemoteCookie;   // name/value/pair/path/maxAgeSeconds；只能在连接层内部使用
  readonly persisted: boolean;     // false = 仅内存
}

export interface CredentialProvider {
  load(origin: string): Promise<StoredCredential | null>;   // 精确 origin；missing/unavailable → null（不外抛）
  save(origin: string, cookie: RemoteCookie): Promise<boolean>; // true=已持久化；false=仅内存（调用方提示）
  clear(origin: string): Promise<void>;                      // 24000002 视为成功
  isPersistentAvailable(): boolean;
  // 可选：
  // has(origin: string): Promise<boolean>;
  // loadMeta(origin: string): Promise<CredentialMeta | null>; // 不返回 cookie
}
```

- **不变量**：`cookie.pair`/`value` 不进入任何 `@State`/`@Prop`/`AppStorage`/Preferences/URL/hilog；`StoredCredential` 只传 `NativeHttp`/`NativeMux`；`NativeSessionSdk` 持 `credential` 私有字段（现实现 `private credential`）。
- 页面只读 `credentialFound: boolean` / `credentialPersisted: boolean`（`NativeProbeReport` 已如此）。
- `save` 必须**先写 ASSET、再写内存缓存**或「两者都做，persisted 标记」；现实现是先 `asset.add` 再 `memory.set`，异常也 `memory.set`（正确：不阻断配对）。不建议先写内存导致 load 命中旧值而丢新值——当前 load 命中内存会直接返回；save 覆盖内存即可。
- 并发：同一 origin 的 save/clear 串行（单飞），避免快速切换/重复配对时乱序；`clear(origin)` 时同时删内存，避免已登出还能 load 到缓存。
- 返回 `null` 的语义区分：无记录 / 存储不可用 / 记录损坏 都返回 null + 原因日志（不含值）；调用方都走「重新配对」；`24000001` 时可以提示「本机安全存储不可用，可能需要每次重新配对」。

### 5.3 `HttpTransport` 接口

```ts
export type HttpFailureKind = 'none' | 'timeout' | 'network' | 'config' | 'other';

export interface HttpRequestSpec {
  readonly origin: string;          // 必须来自 SessionContext
  readonly method: 'HEAD' | 'POST' | 'GET'; // 用 http.RequestMethod 常量；P0 只 HEAD/POST
  readonly path: string;            // '/api/...' 或 '/'；由受信 SDK 构造，不接受页面输入
  readonly body?: string;           // 已序列化 JSON；undefined = 无 body
  readonly timeoutMs: number;
}

export interface HttpResult {
  readonly responded: boolean;      // 收到 HTTP 响应（任何状态码）
  readonly status: number;          // 0 = 无响应
  readonly body: string;            // STRING 结果；HEAD 为空串
  readonly contentType: string;     // 响应头 content-type（小写）
  readonly setCookie: string[];     // header['set-cookie'] 结构化提取；绝不入日志
  readonly failureKind: HttpFailureKind;
  readonly errorCode: number;       // BusinessError.code（0=无）
  readonly errorMessage: string;    // 已脱敏（无 URL query/cookie）；仅 UI 可显示
  readonly elapsedMs: number;
}

export interface HttpTransport {
  headRoot(ctx: SessionContext, timeoutMs?: number): Promise<HttpResult>;       // HEAD /
  postJson(ctx: SessionContext, path: string, json: string, timeoutMs?: number): Promise<HttpResult>;
  // 实现内部通过 CredentialProvider.load(ctx.origin) 取 cookiePair；不接受页面传 cookie。
}
```

- 职责：构造 URL（`origin+path`）、固定头（Origin/Referer/Sec-Fetch-Site/Cookie/Content-Type/Accept/Cache-Control）、`maxRedirects:0`、`usingCache:false`、`usingProxy:false`、超时、错误码→`failureKind`、`header` 解析；**不**解析 RPC envelope（归 `core/protocol/rpc.ts` / SDK）。
- 现 `NativeHttp.ets` + `NativeSessionSdk.ets` 基本已是此形态；`NativeHttp` 目前是静态类，`NativeSessionSdk` 持有 `credential` 并显式传 `cookiePair`，可接受。若要严格「页面只拿操作接口」，把 `NativeSessionSdk` 作为页面唯一依赖（它内部 load 凭据）。
- 每次请求 `destroy`（已做）；`cookiePair` 只出现在局部变量/请求头，不返回到 `NativeHttpResult`（已做）；错误日志只记 kind/code（已做）。
- **重定向**：`maxRedirects:0`（已做）+ 3xx 归 protocol-error（上层 `phaseForHttpOutcome` 对未知状态→protocol-error）；不自动跟随。
- `Content-Type` 检查：响应 200 但 `content-type` 不是 JSON 时，RPC 走 `parseRpcResponse` 失败→protocol-error；`415` 归 bad-media。
- 可选：`probe`/`headRoot` 与 `call` 共用超时预算；P0-03 自检顺序：load→HEAD→session/list。

### 5.4 `MuxTransport` 接口（待实现）

```ts
export type MuxFailureKind =
  | 'none' | 'unauthorized' | 'forbidden' | 'network' | 'timeout' | 'protocol' | 'closed';

export interface MuxCallbacks {
  onOpen(): void;                                   // 收到 101（open 事件）
  onText(frame: string): void;                      // 完整文本消息（一条 message 回调）
  onBinary(frame: ArrayBuffer): void;               // 正常不应出现；由上层判协议错误
  onClose(code: number, reason: string): void;      // 幂等；正常/异常关闭都走
  onError(kind: MuxFailureKind, detail: string): void; // 握手失败/底层错误；同样幂等
}

export interface MuxTransport {
  readonly origin: string;
  connect(ctx: SessionContext, cookiePair: string, callbacks: MuxCallbacks): Promise<void>;
  // connect 返回时已发出 connect 请求（Promise<boolean> 只代表创建成功）；成功与否看 onOpen/onError。
  sendText(text: string): Promise<boolean>;         // 仅 open 后可调用；串行化；上限 5,242,864B
  close(code?: number, reason?: string): Promise<void>; // 默认 1000；幂等；不再回调 onClose 也可接受，由上层统一
  isOpen(): boolean;
}
```

- 实现：`createWebSocket()`；先注册 `open/message/close/error/headerReceive(可选)/openInfo(可选)`；`connect(url, options)`，`options = {header:{Cookie: pair}, proxy:'no-proxy', supportOriginPort:true, pingInterval:5, pongTimeout:3}`；加 8s open 看门狗；`onText` 交给 `core/protocol/mux.ts` 解帧；`onClose` 区分 1003/1008/1000/其他；`onError` 读 `(err as {code:number; data?:string}).data` 做 401/403 分类（待实测），否则 network。
- **逻辑流不得直接碰 `WebSocket`**；`MuxTransport` 只做单条物理 WS 帧收发/生命周期。逻辑流注册表、`streamId`、重连后重开由 `core/protocol`/上层管理。单条 WS 上并发多个逻辑流（P0-05 验收：开两条，取消一条不影响另一条）。
- `sendText` 必须按连接状态与 generation 守卫：未 open 时拒绝（不要缓冲后乱发）；发送串行（`send` 本身无并发保证，但 JS 事件循环下调用简单；用 promise 链/队列避免交错不重要，WS 帧自带分界）。发送前检查 `text.length * utf8 字节 <= 5,242,864`（一般帧远小于）。
- `close()` 与 `aboutToDisappear`：先 `off` 事件、`close(1000)`、置 disposed；`onClose` 的异步回调在 generation 过期后丢弃（由页面/连接层守卫）。
- 重连由上层策略（退避表）调用 `connect` 重建；**重建即整条 WS**，所有逻辑流重开并等首快照（无重放）；`MuxTransport` 本身不自动重连，避免双连接/重放。
- 可选：把 `openInfo`/`headerReceive` 的结果（仅 status、是否有 `sec-websocket-extensions` 的布尔、是否 `set-cookie`）作为诊断字段返回；**不要记录 header 值**。

### 5.5 错误分类（统一）

| 类别 | HTTP | WS | UI 处理 |
|---|---|---|---|
| `unauthorized` (401) | responseCode 401 | error.data `'401'` 或 HEAD 401 | 清当前 origin 凭据 + loginTag；回配对；不自动循环；提示「登录失效，重新配对」 |
| `forbidden` (403) | responseCode 403 | error.data `'403'` 或 HEAD 403 | 不清凭据；不自动重试；提示检查地址/信任/Origin；提供「回官方 Web」；**不自动跳配对** |
| `not-found` (404/405) | responseCode | — | 版本/路径不符；提示；回 Web |
| `bad-media` (415) | responseCode | — | 提示格式/版本；不重试 |
| `rate-limited` (429) | 数字 429 | — | 退避（若 `Retry-After` 用其值，上限）；只读有限重试；不循环 |
| `server-error` (5xx) | 500–599 | — | 只读退避重试 1–2 次；写不重发；提示电脑端状态 |
| `network` | BusinessError 2300006/7/9/55/56 等 | error 非 401/403；close 1006/异常 | 只读有限重试；提示网络/电脑端 |
| `timeout` | 2300028、connect/read 超时 | open 看门狗 / pongTimeout | 同上；不无限重试 |
| `protocol` | 3xx（不跟随）、200 非法 envelope、content-type 不符、rpcId 不符 | 二进制帧、非法 JSON、1003/1008、未知 type | 停止/不重放；提示版本或回 Web；仅显式重试 |
| `config` | 2300997/2300998、201 | — | 提示应用配置/权限，不重试 |
| `auth` 业务 | HTTP 200、`result.ok=false` | mux `error` 帧 | 按 DSH 错误码分类；不当作传输重试；不自动重发写操作 |
| `closed` | — | close 1000 等 | 正常结束；按策略决定是否重连（读流可重开） |

- **只读 vs 写**：P0-03/P0-05 只读；自动重试只允许幂等读（HEAD/list/history/mux open 的重新订阅）。任何写（create/prompt/cancel）在超时/连接断开后**不得自动重发**（P0-06 之后）。
- 所有 phase 文案已在 `session-context.ts`；原生页据 phase 展示「重新配对 / 切回 Web / 重试」按钮（`canRetryPhase` 控制）。

### 5.6 与现有 `Index.ets` / `PairingCoordinator` 的接入点

**保留不动**：`services/PairingApi.ets`（官方 `/pairing/request|status|cancel`）、`services/PairingCoordinator.ets`、`core/pairing.ts`、`core/endpoint.ts`。配对流程仍只走官方协议；`PairingCoordinator.onApproved` 签名不变（`(endpoint, cookie, cookieValue)`；当前 `Index.onPairingApproved` 忽略 cookieValue，只用 `cookie` 存 ASSET——**cookieValue 不应再进页面状态**）。

**已接入（当前工作树快照，`Index.ets` 736 行版本）**：

| 接入点 | 现状 |
|---|---|
| `AppPreferences.StoredState` | 新增 `workspaceMode`（默认 `'web'`）与 `loginTag`（≤64），`sanitize` 读；**只存地址/模式/非敏感 tag**（`AppPreferences.ets:18-22, 33-38, 90-100`） |
| `SettingsSheet` | `workspaceMode` @Prop + `onChangeWorkspaceMode` 开关（`SettingsSheet.ets:8,14,100-104,286-290`）；默认 web |
| `Index.onPairingApproved` | 生成 `loginTag`、`epoch.next()`、`credentialStore.save(origin, cookie)` → 完成后 `scheduleEnterWorkspace`；失败也进（内存降级）；**无 `workspaceCookie` state/prop**（已移除） |
| `Index.openWorkspace/continueLastSession` | 读 `lastOrigin` 后直接进入；原生页 `credentialStore.load(origin)`；无凭据由原生页 `onNeedPair` 回配对 |
| `Index.handleWebNeedPair` | 清当前 origin 凭据 + `loginTag=''` + `epoch.next()` + 回连接页（401/失效）；**不要**在 403 时调用它 |
| `Index.performLogout` | `clearAllCookiesSync(false)` + `saveCookieSync()` + `credentialStore.clear(origin)` + 清 `loginTag`/lastOrigin + epoch；注意 ArkWeb 全局清（§4.2） |
| `Index.leaveWorkspace` | 保留凭据；只 `epoch.next()` + 回 connect |
| `Index.applyWorkspaceMode` | 切换前 `epoch.next()`、`stage='switching'`、卸载当前页、80ms 后 `openWorkspace`；需确保 WS 在 `aboutToDisappear` 真正 close/off |
| `Index` 工作台分支 | `stage==='workspace'` → `workspaceMode==='native' ? NativeWorkspacePage(...) : WorkspaceView(...)`；两者复用 `onBack/onOpenSettings/onNeedPair`；Native 多 `loginTag/generation/onSwitchToWeb`（`Index.ets:648-688`） |
| `WorkspaceView` | 不再接收 `cookieValue` @Prop；`beginNavigation` 从 `credentialStore.load` 取当前 origin 凭据并 `configCookieSync` + `saveCookieSync`（`WorkspaceView.ets:118-165`） |

**待补**：

1. **WS 连接层**（如 `services/NativeMux.ets`）——目前工作树无 WS 代码；按 §2/§5.4 实现，设 `supportOriginPort:true`、`proxy:'no-proxy'`、`Cookie` 头、`pingInterval/pongTimeout`。
2. `NativeWorkspacePage` 的 P0-05 自检：先 HEAD / → POST 只读 RPC → WS `/api/remote.mux` → 发 `open` 等可解码业务帧 → 两条逻辑流互不影响；错误分类/幂等/看门狗。
3. 失败提示：`credentialStore.save` 返回 false 时给用户明确提示（现有原生自检页显示「仅本次内存（未持久化）」；可在 pair 完成进入工作台时加一条 toast/横幅）。
4. 可选：`NativeHttp` 的 Cookie 提取改为读 `header['set-cookie']`（若 P0-03 需要从响应再取 cookie；当前配对仍走 `PairingApi` 的 `collectCookieRaw`，可暂不动）。
5. 可选：`CredentialStore.load` 对 `savedAt + maxAgeSeconds*1000 < now` 的过期记录返回 null 并清掉（服务端 401 已兜底，不阻塞 P0）。
6. 全局清除 vs 按 origin 清除：`performLogout` 的 `clearAllCookiesSync` 在多主机场景会清掉其他主机的 Web 登录态；验收须记录「全局」而非「按主机清除」；后续可改为按当前 origin cookie 名 `Max-Age=0`（仍需处理同 host 多端口）。

**状态机（建议）**：

```
pairing(approved) ──save ASSET──► workspace(mode)
                                     ├─ web    → WorkspaceView（注入 cookie）
                                     └─ native → NativeWorkspacePage
                                           load(origin) → HEAD / → POST /api/session/list → WS mux
load missing / HEAD 401 ──► clear(origin), loginTag='' ──► stage='connect' + 重新配对
HEAD 403 / WS 403 ──► forbidden：保留凭据，显示「回官方 Web / 重试」；不自动回配对
网络/超时 ──► 有限重试（只读）；写不重发
切换模式 ──► epoch.next(), unmount（close WS/off/timers）, 80ms, mount target
离开 ──► epoch.next(), unmount；凭据保留
退出 ──► clear(origin)，清 loginTag/lastOrigin；ArkWeb 全局清
```

---

## 6. ArkTS 语法与导入注意点

**导入名（必须 `@kit.*`，与项目一致）**：

```ts
import { http, webSocket } from '@kit.NetworkKit';
import { asset } from '@kit.AssetStoreKit';
import { webview } from '@kit.ArkWeb';
import { util } from '@kit.ArkTS';
import { preferences } from '@kit.ArkData';
import { BusinessError } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { common } from '@kit.AbilityKit';
```

- `@kit.NetworkKit` 再导出 `http`/`webSocket`（kit L20/L22）；`@kit.AssetStoreKit` 再导出 `asset`（kit L19）；不要写 `@ohos.net.http` 旧路径（项目统一 kit）。
- `util.TextEncoder.create('utf-8').encodeInto(str)` / `util.TextDecoder.create('utf-8', { ignoreBOM: true }).decodeToString(bytes, { stream: false })`：**不要用全局 `TextEncoder`/`TextDecoder`/`Buffer`/`atob`/`crypto`**（Node API 不进 HAP）。随机 UUID 用 `util.generateRandomUUID(false)`（`NativeSessionSdk` 已用）；随机字节用 `cryptoFramework.createRandom()`（`PairingApi` 已用）。
- **严格模式**：`any`/`unknown` 禁止（用具体类型/`Object`/`Record<string, Object>` 再校验）；对象字面量必须匹配声明类型（不要多余属性）；索引访问需类型（`Record<string, string>`、`Object` 断言）；`JSON.parse(text) as Dto` 后逐字段校验；避免 `for...in` 取动态键（用明确字段或 `Record` + `hasOwnProperty`）。`tsconfig` 的 `strictMode.caseSensitiveCheck` 要求 import 大小写与文件名一致。
- **`Record<string, string>`**：自定义头一律用它（`const headers: Record<string, string> = { 'Origin': origin, 'Cookie': pair }`）；**不要用 `Map` 传给 `header`**（官方指南明确不支持）。`asset.AssetMap` 则**必须** `new Map()`，并显式 `const m: asset.AssetMap = new Map()`、`m.set(asset.Tag.SECRET, bytes)`。
- **`Object` 取值**：`const rec = header as Record<string, Object>; rec['set-cookie']`；数组用 `Array.isArray(x)` 后 `as Object[]` 循环；`typeof x === 'string'` 收窄。ArkTS 的 `as` 只在有重叠类型时允许？项目现有代码大量 `as`（`error as BusinessError`、`JSON.parse(...) as StoredState`），照此写法即可。
- **`async/Promise`**：`await` 只能在 `async` 函数内；`aboutToAppear` 不是 async，用内部 `void this.start()`/`this.start().catch(...)` 或 `.then().catch()`；不要 floating promise（至少 `.catch`）；`Promise<boolean>` 要 `await`；`try/catch/finally` 释放 `destroy()`；`finally` 里 `request.destroy()` 应再包 try/catch 避免覆盖原异常（`destroy()` 同步、可能抛）。
- **类型对齐**：`http.RequestMethod.HEAD` 是枚举值不是字符串字面量；`http.HttpRequestOptions.method` 要该枚举；`webSocket.WebSocketRequestOptions` 的 `proxy` 是 `'system'|'no-proxy'|HttpProxy`，写 `'no-proxy'` 字面量可以；`asset.Tag`/`asset.ReturnType` 用枚举；`asset.Accessibility` 存成 enum 类型（`const ACCESSIBILITY: asset.Accessibility = ...`）再 `Map.set`。
- **`asset.Value`**：`boolean | number | Uint8Array`；`row.get(asset.Tag.SECRET)` 是 `asset.Value | undefined`；用 `instanceof Uint8Array` 收窄后再 `as Uint8Array`；`util` 编解码必须是 `Uint8Array`。
- **空值**：`RemoteCookie.maxAgeSeconds: number | null`；`options.body?: string` 不要传 `''`；`header` 空对象可省略；`cookiePair` 为空时不要设 `Cookie` 头（空 Cookie 头可能被 DSH 当作无效，或触发 401）。
- **定时器**：`setTimeout` 返回 `number`；用 `-1` 哨兵、`clearTimeout`；`aboutToDisappear` 清全部；WS open 看门狗、重连定时器、pairing 定时器都要在 `disposed`/generation 守卫。
- **日志**：`hilog.info(DOMAIN, TAG, 'fmt %{public}s', v)`（现有模式）；**绝不**打印 cookie/pair/token/完整响应 header/body/请求 header；错误信息里可能含 URL，确保不含 query/凭据；`JSON.stringify(error)` 仅用于无敏感字段的 catch（现有 Preferences 可以），凭据路径只打 `code` 与 `persisted` 布尔。
- **ArkUI 状态**：凭据不进 `@State`/`@Prop`/`@StorageLink`；只传布尔/phase/字符串 origin。`@Prop` 深拷贝只对简单类型；`SessionIdentity` 对象不要带 cookie。`private credential` 放在 service（非组件）里；组件 `aboutToDisappear` 只调用 service 的 `dispose()`。
- **`generation` 守卫**：`this.epoch.isCurrent(token)` 或 `generation !== this.connectionGeneration` 在每个 `then/catch/setTimeout/WS 回调` 入口检查；断链/切页后旧回调不得改状态。
- **`String.replace(/^http:\/\//, 'ws://')`**：用一个明确的 `toWsOrigin(origin)`；不要用 `new URL`（ArkTS 无 Node URL；有 `@ohos.url` 但无必要）；只从已校验的 `NormalizedEndpoint.origin` 派生。
- **不可用 API**：Node `net`/`tls`/`http`/`crypto`/`Buffer`/`process`/`fs` 一律没有；不能用 npm `ws`（HAP 不能直接带 Node 包）；`cryptoFramework` 不是 Web Crypto。
- **构建**：修改后按 §2 脚本 `Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned` 验证（不在此文档范围，由 lead 执行）。

---

## 7. 风险与设备验证

### 7.1 风险清单

| 风险 | 等级 | 说明 / 缓解 |
|---|---|---|
| WS `supportOriginPort` 在设备上无效 → Origin 无端口 → 403 | **高（P0-05 阻塞）** | 只能设备实测；回退：原生只做 HTTP 只读，mux 留给 Web；不要手写 Origin |
| WS `options.header.Cookie` 被剥/未发出 → 401 | **高（P0-05 阻塞）** | 设备抓握手；若不行回退 Web；不要把 Cookie 拼 URL/query |
| 自动 Pong 不成立（lws 行为与 HarmonyOS 闭源不同） | 中高 | 连接 10s 内被 Host 断；若如此：客户端内建 Ping 不能让服务端认为「收到 Pong」→ 需实测是否会被断；仍不行则原生 mux 不可用（不能从 ArkTS 发控制帧 Pong） |
| permessage-deflate 被意外协商且解压异常 | 中 | 抓 `Sec-WebSocket-Extensions`；若协商后能正常解文本则无事；若乱码/断连，记阻塞，回退 Web |
| 明文 HTTP 泄露 cookie/内容（LAN 嗅探） | 中（已知） | 只在受信局域网；UI 明示；不用公共 Wi-Fi；未来 HTTPS（`--tls-cert`/`--tls-key`）需重新配对；不实现「接受所有证书」；不把 cookie 写日志 |
| 全局 `clearAllCookiesSync` 清掉其他主机 Web 登录 | 低中 | 单 origin 场景可接受；验收注明；后续按 origin cookie 名 `Max-Age=0`；原生 ASSET 始终按 origin |
| Web cookie jar 不分端口 | 中（浏览器模型） | 原生路径按 origin 强隔离；Web 模式注明限制；DSH cookie 名 authority-bound 缓解服务端接受，但值仍会发到同 host 其他端口 |
| ASSET 不可用（模拟器/锁屏状态）→ 冷启动丢凭据 | 中 | 内存降级 + 用户提示「重启需重新配对」；不落 Preferences；`24000002` 当无记录；不阻断配对 |
| `credentialStore.save` 失败被忽略，用户无感 | 低中 | 现仅 hilog + 原生页显示；建议 pair 后 toast；`persisted=false` 要可观测 |
| 误把 cookie 放入页面 state / 日志 / URL | 高（安全） | 代码评审 + 红队审计；现有 `workspaceCookie` 已移除；`StoredCredential` 内部；只布尔上屏 |
| HTTP 失败重试放大（429/5xx 循环） | 中 | 只读有限次指数退避；写不自动重发；403/401 不自动循环 |
| 101 后无业务数据 / 非法帧 / 重复 streamId | 中 | P0-05 验收要求可解码业务帧；先解 `open` 后首快照；协议异常展示并停，不重放 |
| 模拟器与真机差异 | 中 | 模拟器可能：无 ASSET 服务、网络 NAT/端口映射、系统代理、锁屏状态、时钟；真机需复测 `supportOriginPort`、Cookie、心跳、ASSET；记录设备/ROM/构建 |
| 系统代理/代理配置干扰局域网 | 低 | HTTP `usingProxy:false`；WS `proxy:'no-proxy'`（已建议） |
| 明文 `Sec-Fetch-Site` 等头 | 低 | HTTP 显式带 `same-origin`；WS 不发，DSH 允许缺失；不要发 `cross-site` |
| 需要在 P0 阶段防重放/多标签 | 低 | 单 WS、generation、离开/登出 close；不自动重发写 |
| 依赖 `maxRedirects` 行为不明 | 低中 | 实测 302 行为；无论如何不跟随；3xx→protocol-error |
| 长主机名 / cookie 长度 | 低 | 已按 1024 值/300 origin/哈希 alias 调整；仍以真实值长度为准（估算 v2≈286、v3≈425；长主机名 v3≈750） |

### 7.2 设备验证矩阵（lead 在模拟器/真机执行；结果回填 `docs/native-acceptance.md`）

> 下列每个用例都只记「存在性/长度/状态码/布尔」，**不记录 cookie 值、配对码、token**。
> 可在调试构建里加一个只读自检页/临时日志（`%{public}` 仅非敏感字段）。

| ID | 验证项 | 输入 / 步骤 | 通过标准（观察） | 若失败 |
|---|---|---|---|---|
| H-A | 明文网络与 INTERNET 权限 | 新配对 → `PairingApi` 成功；`module.json5` 仅 INTERNET | 配对 HTTP 200；无 2300997/201 | 检查 module.json5 / network_config |
| H-B | HEAD 可用 | `HEAD /` 带当前 cookie vs 不带 | 带 → 200；不带 → 401（不抛错；`result` 空串）；`responseCode` 数字正确 | 记录实际 code；HEAD 不行则用 GET（但 P0-03 要求 HEAD） |
| H-C | 自定义头到达 | 本地 echo 或 DSH 观察：请求含 `Origin: http://IP:3080`、`Referer`、`Sec-Fetch-Site: same-origin`、`Cookie: dsh-remote-…=…` | 服务端/抓包能看到；无 403；不出现重复 Cookie/Origin | 若 Cookie 未到：查是否被 libcurl/上层剥；阻塞 P0-03 原生 RPC |
| H-D | `maxRedirects:0` | 临时本地 HTTP 302（或让 DSH 返回 3xx 的路径）→ 观察 result/catch | 不跟随；返回 3xx（若抛错记录 code/文案）；无自动第二请求 | 若抛错：映射 protocol-error，不重试 |
| H-E | 响应形态 | 配对完成响应（或任意带 Set-Cookie 的响应）→ 只打印 `typeof header`、`Object.keys(header)`、`Array.isArray(header['set-cookie'])`、`typeof response.cookies`、status | 记录实际形态；确认 `header['set-cookie']` 可取；键小写 | 调整解析（string vs object vs array） |
| H-F | 401/403 分类 | 过期/错 cookie 做 HEAD；`Sec-Fetch-Site: cross-site` 做 HEAD | 401→清/重配；403→不清/不循环/回 Web | 检查 `phaseForHttpOutcome` 映射 |
| H-G | 超时/断网错误码 | 停 DSH 或断 Wi-Fi 发 HEAD/RPC | 2300007/2300006/2300028 归类 network/timeout；UI 文案正确；不卡死 | 记录实际 code；补映射 |
| H-H | destroy/连接复用 | 连续 HEAD→RPC→RPC；服务端看 TCP 连接数/耗时；记录 `performanceTiming` | 不泄漏；是否复用按实际记录（不作为 P0 阻塞） | 记录；调整是否 `inactivityMs` |
| W-A | **supportOriginPort** | 开 WS 前打印/抓握手：`Origin` 是否 `http://IP:3080`；`supportOriginPort:true` vs 省略（对照） | true → 包含端口 → 101；省略 → 无端口 → 403（预期） | true 仍无端口 → 记录 ROM 差异；原生 WS 阻塞，回退 Web |
| W-B | **WS Cookie** | 错 cookie vs 对 cookie；`header:{Cookie: pair}` | 对 → 101；错/无 → error（data 401?） | Cookie 未发 → 原生 WS 阻塞，回退 Web |
| W-C | 默认握手头 | 抓包/服务端日志看 `Upgrade/Connection/Sec-WebSocket-Key/Version/Origin/Cookie/Sec-WebSocket-Extensions`；确认无重复头 | 标准头齐全；无重复 Origin；`Sec-WebSocket-Extensions` 有无记录 | 若有意外扩展导致失败，转「压缩」问题 |
| W-D | 自动 Pong / 存活 | 101 后不发业务帧，保持 ≥10–20s；观察 close/error 与时间 | 连接保持（DSH 2s Ping 未踢）；无 1006/异常断；记录 close code | 若 ~4–6s 被断：lws 自动 Pong 不成立 → 记阻塞；检查能否用其他 API |
| W-E | 客户端 Ping 参数 | `pingInterval:5, pongTimeout:3`（秒）→ 正常 20s；再断网观察多久 close/error | 正常期间不掉线；断网后 ≤ ~8s 感知（看实现）；单位/行为记录 | 若单位是 ms/不生效：调为 5000/3000 或 0 关闭并记录 |
| W-F | 消息类型与完整性 | 开 `session/follow`/`session/control` 等只读流；打印消息 `typeof`、长度、首条 `type`；覆盖 >16KB、>64KB、接近 256KB 的帧 | 均为 string；JSON 可解析；完整无截断；无 ArrayBuffer；无 1003 | 若二进制/乱码：压缩或分片问题，记录并停 |
| W-G | 101 后业务数据 | 未 open 前/后各计一次；记录 101→首条可解码帧耗时 | 101 后收到 `item`（首快照）可解码；P0-05 必过 | 只 101 无数据不算通过 |
| W-H | 两条逻辑流并发 | 同一 WS `open` stream A、B；取消/结束 A；观察 B | A 取消不影响 B；无重复 streamId；关 A 后 B 继续收帧 | 协议/登记表 bug |
| W-I | 关闭语义 | 服务端 close 1000；客户端 `close({code:1000, reason:'...'})`；重复 close | close 回调 code/reason 正确；无未处理 rejection；只触发一次/幂等 | 调幂等/off |
| W-J | 拒绝升级可辨识性 | 错 cookie → 看 `error.code/data`、`openInfo`、`headerReceive` 是否触发 | 记录实际字段；若 data 不可读，靠 HEAD 预检分类 | 调整为通用 network/forbidden 并回 Web |
| A-A | ASSET 全链路 | 配对 → 杀进程 → 冷启动 → 原生 `load`；`persisted` 布尔 | 杀进程后能读到；`persisted=true`；随后 HEAD 200 | 若 null/24000001：记录 code；内存降级提示 |
| A-B | ASSET 边界 | `asset.add` 重复（不带 OVERWRITE 预期 24000003）；带 OVERWRITE 二次写；`query` 不存在（24000002）；`remove` 不存在；查询 `RETURN_TYPE=ALL` vs ATTRIBUTES | 与 d.ts 一致；`24000002` 被当 missing；`OVERWRITE` 更新成功 | 调整 catch/默认值 |
| A-C | 锁屏状态 | 模拟器无锁屏密码；`DEVICE_FIRST_UNLOCKED` 读取；如有条件重启/锁屏再试 | 冷启动可读；记录 `24000005` 是否出现 | 改用 `DEVICE_POWERED_ON`（0）并重测 |
| A-D | 卸载清除 | 可选：记录 `IS_PERSISTENT` 未设；卸载重装后 query 应为 missing（可跳过） | 记录事实；无 `STORE_PERSISTENT_DATA` 权限 | — |
| A-E | 端口隔离 | 同一 IP 先后配 3080、3081；分别 `load`/HEAD；再回 3080 | 3080 与 3081 各读各的；3081 不拿 3080 的 cookie；清 3081 不影响 3080 | 检查 alias/meta.origin |
| C-A | Cookie 不共享 | 仅用 ArkWeb 配对登录（原生无 save）→ 原生 `load` | 返回 null（预期）；证明未共享 | 若竟能读到 → 记录平台行为变化 |
| C-B | Web 注入 | 冷启动 Web 模式（jar 空）→ `credentialStore.load` 注入 → 页面 200 | 页面正常；`saveCookieSync` 后杀进程仍可 | 检查 configCookieSync 参数/时机 |
| C-C | 清除范围 | 记录 `clearAllCookiesSync(false)` 后 `fetchCookieSync` 抛/空；多 origin 可选 | 全局清（文档/代码）；验收按「全局」记录 | 若需按 origin，改 `configCookieSync(...Max-Age=0...)` |
| M-A | 模式切换/离开/登出 generation | 工作台 native⇄web、离开、登出、重配；看旧 WS/定时器/回调 | 旧回调不改新状态；WS 关闭；无重复连接；无残留定时器；无旧凭据使用 | 加 epoch/disposed 守卫 |
| M-B | 401/403 流程 | 故意错/过期 cookie；cross-site；观察是否自动重配/循环 | 401 → 清当前 origin + 回配对；403 → 保留 + 不循环 + 提供回 Web | 调整状态机 |
| M-C | 日志/状态脱敏 | 扫描 hilog、截图、状态、Preferences、ASSET 元数据 | 无 cookie/pair/token/配对码；`@State` 无凭据；`ALIAS`/`DATA_LABEL` 非敏感 | 修复 |

> **回填状态（2026-12-17 21:53）**：已通过（设备）：H-A（间接，配对成功）、**H-B（HEAD 200）**、**H-C（Cookie/Origin 被服务端接受）**、**H-F/H7（403 → forbidden，不循环）**、**A-A（ASSET 保存 + 冷启动读回）**；纯逻辑单测 U-1/U-2 通过（8/8）。
> 其余（H-D/H-E/H-G/H-H、**全部 W-***、A-B/A-C/A-E、C-*、M-*、401 流程）**仍待实测**。逐条证据与 nuance 见 §7.3 与 `device-verification-matrix.md`（已回填版）。
> 建议把同一结果回填 `docs/native-acceptance.md`（由 lead/red-verifier 维护）；本文只记录平台侦察口径。

---

### 7.3 设备实测回执（lead 在 API 26 模拟器执行，2026-12-17 21:50–21:53；platform-spike 复核落盘证据）

> 来源：lead 消息回执（21:53）+ `artifacts/native/P0-03/` 的 UI dump 与截图（本 spike 未重新跑模拟器；未接触任何凭据值）。
> 环境：模拟器 `dsh_remote_api26`（PHEMU-FD00，HarmonyOS 7.0.0(26.0.0)，1320×2232@480dpi，4 核/4GB；hdc `127.0.0.1:5555`）；包 `com.asmh1989.dshremote`；SDK 26.0.0.105 / API 26；测试 origin `http://2.0.1.3:3090`（非凭据）。
> 证据（均在 `artifacts/native/P0-03/`）：`p03-01-native-ready.jpeg` 21:50:59、`p03-02-coldstart.jpeg` 21:51:23、`p03-03-ready-fixed.jpeg` 21:51:41、`p03-04-fault-403.jpeg` 21:52:44；`ui-12-pairing-wait.txt` 21:50:52、`ui-13-native-ready.txt` 21:51:48、`ui-14-devtools.txt` 21:51:55、`ui-15-fault403.txt` 21:52:45、`ui-16-scrolled.txt` 21:52:27。

| 项 | 结果 | 实测观察（脱敏） | 状态 |
|---|---|---|---|
| ASSET 保存（pair 批准） | **PASS** | 21:50:52 配对批准 → `credentialStore.save(endpoint.origin, cookie)` 成功，`persisted=true`（**非内存降级**） | 已实测 |
| 杀进程冷启动读回 | **PASS** | 21:51:17 冷启动 `credentialStore.load(origin)` 返回 `persisted=true`；UI dump 21:51:48 显示「受保护凭据 / **已从受保护存储读取**」（不是「仅本次内存」） | 已实测 |
| `HEAD /`（带当前 origin 的 Cookie） | **PASS** | UI dump：`HEAD / 鉴权校验 → HTTP 200`；无 cookie 的故障注入 → 403（见下） | 已实测 |
| `POST /api/session/list` 只读 RPC | **PASS** | UI dump：`session/list 只读 RPC → HTTP 200 · 0 个会话`；总耗时单次观察 `104 ms`（不作性能结论）；`rpcId` 校验由代码/单测保证 | 已实测（本次只覆盖 0 会话） |
| 自定义头（Cookie/Origin/Referer/Sec-Fetch-Site） | **PASS（服务端接受）** | 正常 HEAD 带 `Origin: http://2.0.1.3:3090`、`Referer`、`Sec-Fetch-Site: same-origin`、`Cookie: dsh-remote-…=…` → HTTP 200；说明 Cookie 头确实到达并被接受（否则 401），同源 Origin/Sec-Fetch 未被 Host/Origin 栅栏拒绝。**未做逐头 echo/抓包**（H-C2 待补，可选） | 已实测（行为级） |
| 403 故障注入 | **PASS（分类/不循环）** | 自检页「注入错误来源（预期 403）」：不带 Cookie + `Sec-Fetch-Site: cross-site` 的 `HEAD /` → `HTTP 403` → UI「访问被拒绝 / DSH 拒绝了这次访问（信任或来源校验失败）」；开发者自检结果原文：**`注入结果：HTTP 403 → phase forbidden（符合预期）`**；未自动重试/未回配对 | 已实测 |
| 403 是否保留原凭据 | **待补证** | 故障注入分支本就不读取/不删除凭据（`NativeSessionSdk.headRoot(fault='cross-site')` → `NativeHttp.headRootCrossSite(origin, '', ...)`）；`ui-15-fault403.txt` 的「未找到该地址的凭据」只是故障分支未 load 凭据，**不能证明 403 清了凭据**。真实 403 分类路径在 `phaseForHttpOutcome`→`forbidden`，代码路径上不清凭据；请补一次「注入 403 → 恢复正常校验 → 仍『已从受保护存储读取』+ HEAD 200」的 dump | 待补证 |
| 凭据 key/形状纯逻辑 | **PASS（单测）** | `node --test tests/unit/connection.test.ts` → **8 tests / 8 pass / 0 fail**（platform-spike 21:56 复跑）；`credentialAliasFor(origin)`=`dsh.remote.v1\|`+16 hex 固定长度；`:3090` 与 `:3091` 不同；长主机名仍固定；不内嵌 IP；v3 长值（1024 内）接受、>1024 拒绝；origin 校验拒 path/query/@/https | 单测通过 |
| 403 之外的状态/重定向/超时 | — | 未测（H-D/H-E/H-G） | 待实测 |
| 401 流程 | — | 未测（M-B；本轮只有 403 注入） | 待实测 |
| 同 host 不同端口（设备） | — | 未测（仅单测 alias 不同；A-E 待补） | 待实测 |
| Web 注入/清除范围/两栈不共享 | — | 未测（C-A/C-B/C-C） | 待实测 |
| **P0-05: WS /api/remote.mux 全部** | — | **尚未实现/未测**（W-A…W-J：`supportOriginPort`、Cookie 头、自动 Pong、压缩、消息完整、101 后首帧、双流、关闭码） | **待实测（P0-05 阻塞）** |
| 模式切换/离开/登出 generation | — | 未测（M-A；等 WS 实现后一起测） | 待实测 |

**必须说清的限制**（写给验收/红队）：
1. 本轮只证明 **P0-03 的 HTTP 只读主链路 + ASSET 持久化 + 403 分类**；`session/list` 只出现「0 个会话」，未覆盖非空列表/分页/历史（P0-04）。**不得据此声称 P0-03 全部验收通过**（还缺 401、重定向、同 host 不同端口、退出再进等）。
2. `ui-15-fault403.txt` 中「未找到该地址的凭据」是故障注入路径不加载凭据的 UI 结果，**不是**凭据被清除；「403 不清凭据」还差一次恢复校验的截图/dump（见上）。
3. 模拟器环境无锁屏密码、单 origin、无系统代理；真机/锁屏/多 origin/系统代理场景未验证（A-C、A-E、C-*、M-*）。
4. 所有 WS 行为（Origin 端口、Cookie 头、自动 Pong、扩展、大小、并发流）**仍是待实测/源码旁证**，本文不把它写成已通过。
5. 证据文件由 lead 产出（`artifacts/native/P0-03/`）；若重命名/清理，以 `docs/native-acceptance.md` 的 P0-03 记录为准。详细回填版见 `artifacts/native/P0-03/spike/device-verification-matrix.md`。

---

## 8. 对照当前工作树快照的审查（只读；截至 2026-12-17 21:57）

以下为对 `app/entry/src/main/ets/` 当前快照的核对（**不作为修改依据强制要求**；以 lead 后续实现为准）：

**已对齐/已解决**：

- `Index.onPairingApproved`（`Index.ets:244-272`）已 `credentialStore.save(endpoint.origin, cookie)` 并在完成后再进工作台；失败/异常也进（内存降级）。
- `workspaceCookie` 已从 `Index.ets` 移除；`WorkspaceView` 不再有 `cookieValue` @Prop，改为 `credentialStore.load` + `configCookieSync(..., false, true)` + `saveCookieSync`（`WorkspaceView.ets:118-165`）。
- `CredentialStore`：`SECRET` 上限 1024、origin 上限 300、alias 改为双 hash 固定长度、`meta.origin` 精确校验、OVERWRITE upsert、24000002 当 missing、`persisted` 内存降级；`ACCESSIBILITY=DEVICE_FIRST_UNLOCKED`；`DATA_LABEL_NORMAL_LOCAL_1` 只放非敏感元数据；`ALIAS` 不含敏感值。
- **21:53 重构（新）**：纯逻辑抽到 `core/connection/credential.ts`（`CREDENTIAL_ALIAS_PREFIX`、`ORIGIN_MAX_CHARS=300`、`COOKIE_VALUE_MAX_CHARS=1024`、`credentialAliasFor`（双 FNV-1a 32→16 hex）、`isHttpOrigin`、`isRemoteCookieName`、`isRemoteCookieValue`）；`CredentialStore.ets` 改为调用该模块；`tests/unit/connection.test.ts` 8 项通过（platform-spike 21:56 复跑）。`Index.onPairingApproved` + `NativeSessionSdk` 已在设备上完成「保存 → 杀进程 → 冷启动读回 `persisted=true` → HEAD 200 → session/list 200」的实测（§7.3）。
- **已实测对齐**：`CredentialStore.save` 真机/模拟器 ASSET 成功（`persisted=true`，非内存降级）；冷启动 `load` 成功；`HEAD /` 200；`session/list` 200（0 会话）；403 注入 → forbidden 且不循环。**WS 仍未实现**。
- `NativeHttp.ets`：每请求 `createHttp`+`finally destroy`、`maxRedirects:0`、`usingCache:false`、`usingProxy:false`、显式 `Cookie`/`Origin`/`Referer`/`Sec-Fetch-Site`、`expectDataType:STRING`；错误码归 timeout/network；`header` 兼容 string/object。
- `NativeSessionSdk`：凭据仅来自 `credentialStore.load(origin)`；`HEAD /` → `POST /api/session/list`；`rpcId` 校验；401→清凭据、403 不清；只读。
- `AppPreferences`：`workspaceMode` 默认 `'web'`、`loginTag` 非敏感且 ≤64；`SettingsSheet` 有开关；`Index` 分支 + 切换前 epoch.next()；`WorkspaceView`/`NativeWorkspacePage` 共用 onBack/onOpenSettings/onNeedPair。
- `Index.performLogout` 同时 `credentialStore.clear(origin)` + ArkWeb `clearAllCookiesSync(false)` + `saveCookieSync`。

**仍需关注 / 待补**：

1. **WS 尚未实现**：工作树无 `webSocket` 调用/`NativeMux` 文件。按 §2.2/§5.4：必须 `supportOriginPort:true` + `Cookie` header + `proxy:'no-proxy'` + `pingInterval/pongTimeout`；先 HEAD 再 WS；ws 回调需 generation/disposed 守卫；`aboutToDisappear` 要 close/off。
2. **`persisted=false` 提示**：`Index.onPairingApproved` 只 hilog；原生自检页有「仅本次内存（未持久化）」文案，但配对后直接进工作台时用户未必看到。建议 pair 完成后若 persisted=false 给 toast/横幅（「本次登录仅保存在内存，重启需重新配对」）；不改协议。
3. **`CredentialStore.load` 缓存优先**：`save` 异常也会写 memory（`persisted:false`），load 返回 cached 正确；但如果 `clear(origin)` 的 `asset.remove` 失败（非 NOT_FOUND），memory 已删、ASSET 仍有旧值 → 下次冷启动可能读回旧 cookie（401 会清）。可接受；可选在 clear 失败时重试一次或记录。
4. **过期未在本地判定**：`savedAt + maxAgeSeconds*1000 < now` 的 ASSET 记录仍会被 load 返回（随后 HEAD 401 清）。可选优化，不阻塞。
5. **`performLogout` 的 `clearAllCookiesSync(false)` 是全局清除**：多 origin Web 模式会顺带清其他主机的 Web cookie；验收按「全局」记录。ArkWeb 无法按 host/port 清；如需最小化，改用 `configCookieSync(origin + '/', name + '=; Path=/; Max-Age=0', false, true)` + `saveCookieSync()`（但需 cookie 名；且同 host 其他端口仍受影响）。
6. **`WorkspaceView` 复用现有 jar 的分支**（`fetchCookieSync` 非空即用）可能拿到同 host 其他端口旧 cookie；若页面 401 会 `onNeedPair`；可选：始终按 `credentialStore.load(origin)` 的当前 origin 值 `configCookieSync`（覆盖同名），但不同名旧 cookie 仍随 host 发出（浏览器模型）。
7. **`NativeHttp.failureKindOf`**：2300047 现归 network、2300997/2300998 归 network；语义可接受；2300018/2300055/2300056 目前落 `other`（`NativeHttp.ets:47-58` 只含 2300006/7/9/47/997/998 + 2300028）——**建议把 2300018/2300055/2300056 也归 network**，否则断网中途会被标 `other`，上层 `phaseForTransportFailure` 仍会 `network-error`（它把非 ok 都归 network-error，影响不大），但诊断分类建议补齐。
8. **`NativeHttp` 未捕获 `header['set-cookie']`**：P0-03 的 HEAD/RPC 只读不需要从响应取 cookie（cookie 在配对时已拿到）；若后续要从响应轮换 cookie，按 §1.5 结构化解析（不要只依赖 `response.cookies`）。
9. **`Index` 打开工作台时的 `loginTag` 冷启动**：`AppPreferences` 持久化 `loginTag`；`openWorkspace` 未重新生成（正确：冷启动复用）；新配对才 `generateLoginTag()`；`handleWebNeedPair` 清空；登出清空。
10. **`WorkspaceView` 已删除 `cookieValue`**：确认没有其他文件仍引用（已 grep：无）。
11. **`PairingApi` 未设 `maxRedirects:0`**：配对 POST 走官方接口，正常无 3xx；如需统一，可补 `maxRedirects:0`（不影响协议）。当前不强制。

---

## 9. 复现与证据索引

```powershell
# 1) 重新断言 SDK 事实（只读 SDK；110 条应全部命中）
node artifacts\native\P0-03\spike\extract-sdk-facts.cjs
# 2) 看关键声明原文（带行号）
Get-Content artifacts\native\P0-03\spike\sdk-excerpts.md -TotalCount 80
# 3) 看源码旁证与官方来源
Get-Content artifacts\native\P0-03\spike\openharmony-source-findings.md
Get-Content artifacts\native\P0-03\spike\docs-sources.md
```

- **SDK 文件哈希**：`artifacts/native/P0-03/spike/sdk-sha256.txt`。
- **110 条事实**：`sdk-facts.json`（id/claim/source/lines/quote）。
- **开源旁证 commit**：`communication_netstack` `1e8886fb3ebc1c07af821315b805deb65a022ce7`（2025-09-11）；`third_party_libwebsockets` `13093c093ce25f480309f54d34b048b4e3fd0f19`（2025-07-21）；`openharmony/docs` `b84779874332bd7c2afee0ca3875494fa4793f1f`（2026-04-27）。
- **未做（更新 21:57）**：device 侧由 lead 完成了 P0-03 主链路实测（§7.3）；**本 spike 作者仍未在模拟器/真机运行任何 API、未抓包、未与 DSH 联调**。除 §7.3 明确标为「已实测」的条目外，其余均为待实测；**不要把源码旁证写成实测结论**。
- **复跑记录（本 spike，21:56）**：`node --test tests/unit/connection.test.ts` → 8 pass / 0 fail；`node artifacts/native/P0-03/spike/extract-sdk-facts.cjs` → facts=110 files=9。

**回填约定**：lead 设备验证后，建议在 `docs/native-acceptance.md` 的 P0-03/P0-05 记录中引用本文条目（如 W-A/W-B/W-D/H-C）并填写：
`PASS/FAIL + 设备/ROM/构建 + 观察值（不含凭据）+ 证据路径（脱敏）`。
