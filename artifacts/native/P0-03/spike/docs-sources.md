# P0-03 平台侦察：外部文档与资料来源

抓取/核对日期：2026-12-17（Asia/Shanghai）。本文件只记录来源与原文要点，不包含任何真实凭据。

## 1. 本机 SDK（最高优先级，唯一对 API 26 生效的声明）

根目录：`D:\HarmonyOS\command-line-tools\sdk\default\openharmony\ets`
`oh-uni-package.json`：`apiVersion=26`、`platformVersion=26.0.0`、`version=26.0.0.105`、`releaseType=Release`。

| 文件 | 大小 | SHA-256 |
|---|---|---|
| `api/@ohos.net.http.d.ts` | 131334 | `0B0336E7ACE65D785F56AB1A923255BA285F3C50290506C4C1A10FD5FC913310` |
| `api/@ohos.net.webSocket.d.ts` | 56318 | `3DC1632623EB833FCB1990F09844AD5B0E4040BF5A249C372DBF972229157B86` |
| `api/@ohos.security.asset.d.ts` | 52376 | `64BCD492D4C03E8507AFD6DA87C14B4CC0F88F4C8FEACFEBA04649244ED68D32` |
| `api/@ohos.web.webview.d.ts` | 349683 | `50A9F20ED47DE94E27DBB4D09603764CFDC543098F06955FF962ACDA4BC5825C` |
| `kits/@kit.NetworkKit.d.ts` | — | re-export `http`, `webSocket`（L34） |
| `kits/@kit.AssetStoreKit.d.ts` | — | re-export `asset`（L19-20） |
| `kits/@kit.ArkWeb.d.ts` | — | re-export `webview`（L24-26） |
| `kits/@kit.ArkData.d.ts` | — | re-export `preferences`, `relationalStore` 等（L39） |
| `kits/@kit.UniversalKeystoreKit.d.ts` | — | re-export `huks`（L19-22） |

完整行号证据见 `sdk-excerpts.md` / `sdk-facts.json`（由 `extract-sdk-facts.cjs` 断言生成，110 条全部命中）。
权限定义：`D:\HarmonyOS\command-line-tools\sdk\default\openharmony\toolchains\lib\PermissionDefinitions.json`
→ `ohos.permission.STORE_PERSISTENT_DATA`：`grantMode=system_grant`、`availableLevel=normal`、`since=11`。

## 2. OpenHarmony 官方指南/API 文档（Gitee 镜像，`openharmony/docs` master）

快照 commit：`b84779874332bd7c2afee0ca3875494fa4793f1f`（2026-04-27）。原始 URL 形如
`https://gitee.com/openharmony/docs/raw/master/zh-cn/application-dev/<path>`。

| 文档 | 用于核实 | 关键原文/表格 |
|---|---|---|
| `network/websocket-connection.md` | WS 心跳机制 | L23：「从连接建立或者客户端收到 Pong 帧开始计时，每间隔 pingInterval 秒客户端会发送 Ping 帧给服务器。服务器若支持 websocket 协议则会在收到 Ping 帧后自动回复 Pong 帧……若 Ping 帧发出去后 pongTimeout 秒内没有收到 Pong 帧，则会主动断开连接。」 |
| 同上 | 握手失败语义 | L17：「WebSocket 的本质是 HTTP 协议升级……若服务器拒绝升级……返回 200，表示服务器只是将请求当作普通的 HTTP 请求来处理。」 |
| `reference/apis-network-kit/js-apis-webSocket.md` | options 表 | L1491 `header`「参数内容自定义」；L1492 `caPath`；L1494 `proxy`（默认系统代理）；L1495 `protocol`（`Sec-WebSocket-Protocol`，默认 ""）；L1497 `pingInterval` 默认 30s、0 关闭、最大 30000s；L1498 `pongTimeout` 默认 30s、须 ≤ pingInterval；L1499 `minSupportTlsProtocol`（26+） |
| 同上 | send 上限 | L276、L339、L1011：「最大支持发送 5242864 字节数据(即 5*1024*1024-16)，超过该大小会返回 401 错误码」 |
| 同上 | URL 上限 | L132/L216：API 26 起 URL 最大 8196 字符（此前 2048） |
| 同上 | 事件 | `open`、`message`、`close`、`error`、`dataEnd`(11+)、`headerReceive`(12+)、`openInfo`(26)；**无 ping/pong 事件** |
| 同上 | close 选项 | L1536-1537：code 取值 [1000,1015]，默认 1000；reason 默认 `CLOSE_NORMAL` |
| 同上 | 连接失败错误码 | L14-32（errorcode 文档）：`200 Websocket connect failed`（服务器拒绝、握手失败、证书失败、无状态码断开）→ 即拒绝升级没有独立的 401/403 错误码 |
| `reference/apis-network-kit/errorcode-net-webSocket.md` | WS 错误码 | `200` 连接失败；`2302001` URL 错误；`2302002` 证书不存在；`2302003` 连接已存在；`2302998` 不允许访问域名；`2302999` 内部错误 |
| `network/http-request.md` | 超时含义 | L29：readTimeout「从请求开始到请求结束的总时间，包括 DNS 解析、连接建立、传输等」默认 60000ms；L30 connectTimeout 默认 60000ms |
| 同上 | 默认请求头 | L31：POST/PUT/DELETE/"" 默认 `{'content-Type': 'application/json'}`，否则 `application/x-www-form-urlencoded` |
| 同上 | 并发优先级/缓存/代理/大小 | L33 priority [1,1000] 默认 1；L34 usingCache 默认 true；L36 usingProxy 默认 false；L43 maxLimit 默认 5MB 最大 100MB |
| 同上 | 明文 HTTP 配置 | L841-892：`base-config.cleartextTrafficPermitted` 默认 **true**；`component-config.Network Kit` 默认 true；`2300997` 只在应用把 network_config.json 配成禁止明文时出现 |
| `reference/apis-network-kit/js-apis-http.md` | options 表 | L1293 `maxRedirects`（23+，默认 30，0=关闭，超限 2300047，超出范围不生效用默认 30）；L1296 `reuseConnections`（26+，默认 true）；L1297 `inactivityMs`（26+，默认 118s，≤0 用默认 118s，**示例 L114 的 “0 表示不限制” 与表/d.ts 冲突，以 d.ts L441-446 为准**） |
| 同上 | header | 示例与说明：`header` 不支持传入 map 对象；自定义字段写在 header |
| `reference/apis-network-kit/errorcode-net-http.md` | HTTP 错误码 | `2300006` 域名解析失败；`2300007` 无法连接；`2300008` 服务器返回非法数据；`2300009` 拒绝访问；`2300028` 操作超时；`2300047` 重定向次数达到最大值；`2300055/2300056` 收发网络数据失败；`2300997` 明文 HTTP 被拦截；`2300998` 不允许访问域名；`2300999` 内部错误 |
| `security/AssetStoreKit/asset-store-kit-overview.md` | ASSET 概览与约束 | L14 AES256-GCM + TEE；L28-39 四类访问控制（默认首次解锁后可访问）；L49 别名唯一索引；L53 查询建议每次 ≤40 条；L57 12 个 DATA_LABEL；L69-73 卸载：IS_PERSISTENT=true 保留，API21+ 仅清非群组数据；恢复出厂/删子用户清空；L79 仅适合 ≤1KB 短敏感数据 |
| `security/AssetStoreKit/asset-js-add.md` | 字段长度/默认值 | L22 SECRET Uint8Array 1–1024B；L23 ALIAS 1–256B；L24 ACCESSIBILITY 默认 `DEVICE_FIRST_UNLOCKED`；L25 REQUIRE_PASSWORD_SET 默认 false；L26 AUTH_TYPE 默认 NONE；L27 SYNC_TYPE 默认 NEVER；L28 IS_PERSISTENT 默认 false，设 true 要 `ohos.permission.STORE_PERSISTENT_DATA`；L29-40 DATA_LABEL 1–2048B 且**不加密**；L41 CONFLICT_RESOLUTION 默认 THROW_ERROR |
| `security/AssetStoreKit/asset-js-query.md` | 查询 | L18 取明文必须 `ReturnType.ALL`；仅属性用 `ATTRIBUTES`；L22-40 查询条件；无记录抛 24000002（d.ts L336-348） |
| `security/AssetStoreKit/asset-js-remove.md` | 删除 | L51 没有对应资产会抛 NOT_FOUND 24000002；L74 可只按 ALIAS 删 |
| `reference/apis-asset-store-kit/js-apis-asset.md` | API 细节 | `add/query/update/remove` 及 Sync 版本；`Tag` 表；`Accessibility`/`AuthType`/`SyncType`/`ConflictResolution`/`ReturnType`；错误码表（24000001…24000019） |
| `faqs/faqs-network-management.md` | — | 已下载；未找到并发/100 上限条文（当前官方 FAQ 见下条） |

## 3. 华为开发者文档 / 社区答复（非契约，仅辅助）

- 官方 FAQ「http 请求并发的最大数量限制是多少」：<https://developer.huawei.com/consumer/cn/doc/doccenter-dev-faq/faqs-network-28>
  原文：「http 请求并发数量目前没有限制。」（2026-10-26 页面）
- 华为开发者论坛技术支持答复（API 12+）：<https://developer.huawei.com/consumer/cn/forum/topic/0204192989339024325>
  「1、无法设置，没有限制；2、没有限制；3、网络资源都是信道资源，不会根据域名分配。」
- 历史限制：2023 年旧文档/多个问答出现
  `The request has been canceled or the number of requests exceeds 100`，原因指向每个应用同时存在的
  `HttpRequest` 对象上限约 100（旧文档曾写“最多创建 100 个 HttpRequest 对象”）。
  当前 API 26 `.d.ts` 无此限制描述；**不要同时保留/创建上百个 HttpRequest，用完即 destroy**。
  来源示例：<https://developer.huawei.com/consumer/cn/forum/topic/0204119271753328028>、
  <https://developer.huawei.com/consumer/cn/forum/topic/0208120993383854034>
- 华为开发者问答「ArkWeb 混合应用 Cookie 重启就丢？」：<https://developer.huawei.com/consumer/cn/forum/topic/0201217118271878547?fid=0109140870620153026>
  答复要点：「Native 的 http.createHttp() 不会自动共享 ArkWeb 的 Cookie 仓库。需要用
  WebCookieManager.fetchCookie()/fetchCookieSync() 取出对应 URL 的 Cookie，然后显式放到 Native
  请求头」；ArkWeb 写 Cookie 建议登录成功或页面加载结束后 `saveCookieAsync()/saveCookieSync()` 落盘。
- `supportOriginPort`（API 26）的官方页面描述（页面为 JS 渲染，正文来自搜索索引摘要，
  与 `@ohos.net.webSocket.d.ts:178-185` 相互印证）：
  <https://developer.huawei.com/consumer/cn/doc/HarmonyOS-references/js-apis-websocket>
  「控制 Origin 字段是否携带自定义端口号。默认值为 false。设置为 true 时：调用 connect 后，若
  url 协议为 ws 且显式指定端口不是 80，则 Origin 携带对应端口；wss 非 443 同理。设置为 false 时，
  Origin 字段不会携带端口号。」
- 官方 `@ohos.net.http` 参考页（同上站点 `.../js-apis-http`）：用于交叉核对 options 表。

## 4. 目标 DSH 0.3.0-rc.3 源码（用于 Cookie 长度估算）

快照：`C:\Users\sun\AppData\Local\Temp\dsh-src-rc3`（contract-scout 使用的只读快照）。

- `dsh-client-remote-connection/src/remote-auth.ts:216-252`：Cookie 值为
  `v2.<base64url(JSON payload)>.<base64url(HMAC-SHA256)>`（43 字符签名），
  v3 续期再带 `loginKey`(43) + `loginAt`(13 位毫秒)；`Max-Age=2592000; Path=/; HttpOnly; SameSite=Strict`（HTTP 不带 Secure）。
- `remote-auth.ts:156-158`：Cookie 名 `dsh-remote-<base64url(sha256(authority))>`（54 字符）。
- `dsh-device-hub/src/identity.ts:19-42`：payload 的 `platform` 来自 UA 推导（短字符串）。
- 按上述结构估算（Node 实算，见本文件 §5）：
  - v2，origin `http://192.168.100.200:3080`：JSON 179 B → value 286 字符；`name=value` 340 字符。
  - v3 + `platform: harmonyos`：JSON 283 B → value 425 字符；`name=value` 479 字符。
  - 结论：典型值 < 512，但 **`normalizeEndpoint` 允许最长 253 字符主机名**时 v3 可达 ~750 字符；
    因此 `CredentialStore.isCookieValue` 的 512 上限应放宽到 1024（与 ASSET SECRET 上限一致）。

## 5. 复算命令（无凭据）

```powershell
node -e "const b64u=b=>Buffer.from(b).toString('base64url'); const v3={version:3,authority:'http://192.168.100.200:3080',issuedAt:Date.now(),expiresAt:Date.now()+2592000000,loginKey:'x'.repeat(43),loginAt:Date.now(),deviceId:'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx',deviceKind:'unknown',platform:'harmonyos'}; const json=JSON.stringify(v3); console.log(json.length, ('v3.'+b64u(json)+'.'+'x'.repeat(43)).length);"
```

## 6. 未核实/仅搜索摘要的项

- 华为开发者文档站页面为 JS 渲染，`web_fetch` 只返回空壳；上表引用的华为页面正文来自搜索索引摘要，
  行号/整段原文无法在本地复核，已用本机 `.d.ts` 作为最终依据。
- `supportOriginPort` 在 OpenHarmony 开源 master 的 `communication_netstack` 中尚未实现
  （快照早于 API 26）；只能以 `.d.ts` + 官方页面描述 + 设备实测为准。
- HarmonyOS 7 模拟器/真机上的 Network Kit、ASSET 是闭源实现，与 OpenHarmony master 可能有差异。
