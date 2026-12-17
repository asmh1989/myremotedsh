# DSH Remote 浏览器配对协议（0.3.0-rc.3）

本文记录 **DeepSeek Harness 0.3.0-rc.3** 官方安装包中 Remote 浏览器配对（Device pairing）的完整协议：申请、状态轮询、取消、owner 批准、Cookie 签发与续用、根页面/HTTP RPC/WebSocket 接入，以及 Host/Origin/Fetch Metadata 栅栏。结论先来自安装包源码，再经官方 `dsh web` 实例 + 官方 owner RPC 的端到端实测验证。

- 可复用探针与可重复命令：[`tools/probe/README.md`](../tools/probe/README.md)
- 脱敏实测报告：[`tools/probe/evidence/last-run.json`](../tools/probe/evidence/last-run.json)
- 真实浏览器 UI 冒烟报告：[`tools/probe/evidence/browser-ui-smoke.json`](../tools/probe/evidence/browser-ui-smoke.json)
- 探针入口：[`tools/probe/probe.mjs`](../tools/probe/probe.mjs)

## 0. 速查

| 操作 | 方法与路径 | 认证 | 成功响应 |
|---|---|---|---|
| 申请配对 | `POST /pairing/request` | 匿名 + Host/Origin 栅栏 | `200` 工单（含 `id`、`secret`、`code`、`authority`、`sourceIp`、`expiresInMs`、`pollIntervalMs`） |
| 轮询状态 / 取 Cookie | `POST /pairing/status` | 匿名 + 栅栏 + `{id, secret}` | `200 {"status":"pending|denied|cancelled|expired"}`；`200 {"status":"completed"}` + `Set-Cookie`；过早轮询 `429 {"status":"slow-down"}` |
| 取消 | `POST /pairing/cancel` | 匿名 + 栅栏 + `{id, secret}` | `200 {"status":"cancelled"}`（已拒绝保持 `denied`，已完成保持 `completed` 并重发同一 Cookie） |
| owner 看申请 | `POST /api/remoteConnection/pairingRequests` | owner 会话（`dsh-auth-*` 或 `dsh-remote-*` Cookie） | `result.ok=true, value={requests:[...],pollIntervalMs:2000}` |
| owner 批准/拒绝 | `POST /api/remoteConnection/decidePairing` | owner 会话 | `result.value = "approved" \| "denied" \| "unavailable"` |
| 进入应用 | `GET /`（干净根地址） | `dsh-remote-*` 或 `dsh-auth-*` Cookie | `200` 应用 index；未认证 `401` 匿名登录页 |
| 应用 WebSocket | `GET Upgrade /api/remote.mux` | 同上 Cookie，浏览器自动带同源 `Origin` | `101 Switching Protocols` |

核心时序（实测）：

```
申请端（手机 / 匿名）                                 Host / 官方 dsh web                         owner 浏览器（已登录）
  │ POST /pairing/request {id,secret}                    │                                          │
  ├─────────────────────────────────────────────────────►│ 生成 8 位 code，绑定 Host 原点              │
  │◄─────────────────────────────────────────────────────┤ {id,secret,code,authority,sourceIp,...}    │
  │ 每 2 s POST /pairing/status {id,secret}               │                                          │
  │◄── 429 slow-down（早于窗口）/ 200 pending             │                                          │
  │                                                      │◄── POST /api/remoteConnection/pairingRequests
  │                                                      │─── {requests:[{id,code,authority,sourceIp,expiresInMs}], pollIntervalMs:2000} ─►
  │                                                      │◄── POST /api/remoteConnection/decidePairing {id,decision:"allow"}
  │                                                      │─── result.value:"approved" ─────────────►│
  │ POST /pairing/status（≥ pollInterval 后）              │                                          │
  │◄── 200 {"status":"completed"} + Set-Cookie: dsh-remote-… ──────────────────────────────────────┤
  │ 导航到 http://<LAN-IP>:<port>/（干净根地址）             │                                          │
  ├── GET / + Cookie ───────────────────────────────────►│ 200 index.html                           │
  ├── Upgrade /api/remote.mux + Cookie + Origin ────────►│ 101                                      │
```

> **批准 = 完整 owner 权限。** owner 设置页原文警告：批准后该浏览器拥有此应用的完整访问权限，包括批准其他设备。配对码只是核对用的展示码，**不能**用于查询、取消、批准或换取 Cookie。

## 1. 验证基线与范围

### 1.1 来源

- 安装位置：`C:\Users\sun\AppData\Local\Programs\DeepSeek Harness`，官方 `dsh --version` 输出 **0.3.0-rc.3**。
- 源码根（安装包 ASAR 内，未解包）：
  `C:\Users\sun\AppData\Local\Programs\DeepSeek Harness\resources\app.asar\dsh\node_modules\@deepseek-ai\`
- 主要包：
  - `dsh-client-remote-connection`（Remote 配对、Cookie、设置页；版本 `0.3.0-rc.3`）
  - `dsh-client-connection`（Host/Origin 栅栏、`/api` RPC 传输）
  - `dsh-api-gateway`（`remoteConnection/*` RPC 分发、`/api/remote.mux` WebSocket 路由）
  - `dsh-host-authentication-token`（启动 token、`dsh-auth-*` Cookie）
  - `dsh-host-webserver`、`dsh-web-app`（监听、CLI flags、入口 URL 打印）
- 源码行号均按该安装版本；源码以 `read` 工具直接读取 ASAR 内文件核实，未从其他版本推断。

### 1.2 本次实测环境

| 项目 | 值 |
|---|---|
| 日期 | 2026-12-17（Asia/Shanghai） |
| Host | Windows，官方 Desktop 安装的 DSH 0.3.0-rc.3 |
| Node（仅探针） | v24.15.0（探针零第三方依赖） |
| 监听地址 | `--host 2.0.1.3 --port 3080`（本机以太网地址；3080 空闲，未回退端口） |
| 服务 origin | `http://2.0.1.3:3080` |
| 隔离 | 探针新建临时 `DSH_HOME`；不触碰桌面 DSH 会话（`http://127.0.0.1:55064`）与用户 `C:\Users\sun\.dsh` |
| 官方启动方式 | 同官方 `dsh.cmd` 包装器：`DeepSeek Harness.exe` + `ELECTRON_RUN_AS_NODE=1` + `dsh-desktop-host/lib/cli.js` + `--profile web --host 2.0.1.3 --port 3080 --no-open` |
| 批准方式 | 官方 owner Remote RPC（`remoteConnection/pairingRequests` / `decidePairing`），owner 会话由官方启动 token URL 换取；未操作 UI，不绕过任何校验 |
| 最终结果 | 协议/WebSocket 探针 **24/24 项通过**（含 300 s TTL 到期实测），见 [`evidence/last-run.json`](../tools/probe/evidence/last-run.json)；真实 Edge headless 页面冒烟 **7/7 项通过**（`127.0.0.1:3081`，见 §12.4 与 [`evidence/browser-ui-smoke.json`](../tools/probe/evidence/browser-ui-smoke.json)） |

### 1.3 实测覆盖 vs 仅源码核实

**实测覆盖**（官方服务 + 真实网络请求）：CLI 启动与入口 URL、匿名登录页、Host/Origin/Fetch Metadata 403 栅栏、启动 token 换 owner Cookie、owner RPC 列表/批准/拒绝/取消/参数校验、ticket 字段与生成校验、幂等与限流、状态码矩阵、完整状态机（pending/denied/cancelled/expired/completed）、`slow-down`/`busy`、Set-Cookie 属性与 v2/v3 格式、Cookie 续用、Cookie 授权根页/HEAD/RPC、`/api/remote.mux` 101 与 401/403、300 s TTL 到期、过期后同凭据重新申请。另以 **真实 Edge headless（CDP）** 打开官方匿名页、点击 Request pairing、读取页面显示的配对码、与 owner RPC 同一行核对后批准，并确认浏览器自己收到 Cookie、导航到干净根地址、加载应用（§12.4）。

**仅源码核实**（本次未实测）：HTTPS/TLS 与 `Secure` 属性、`--public-url` 反向代理路径前缀、`--trusted-host` 的外部 authority 场景、`maxRequests=32` 满池、`unavailable` 503（签名失败/停机竞态）、设备登出撤销、QR/`loginUrl` 流程、IPv6；owner 设置页本身未在真实浏览器中点击（其数据源 `pairingRequests` 已实测，卡片渲染逻辑由源码核实）；真实浏览器冒烟用的是 loopback origin（本机 Edge 访问 LAN IP 被主机代理返回 502），浏览器内流程与协议层 LAN 实测互补。文中会明确标注。

ArkWeb/Chromium WebView 的接入要点（§9.4）是“标准 WebView 行为 + 上述源码结论”的客户端建议，本次在 Windows 主机上未用 HarmonyOS 真机实测。

### 1.4 一句话结论

手机用**局域网 IP 字面量**访问 `http://<LAN-IP>:<port>/` 时，只要服务以 `--host <LAN-IP>`（或 `--trusted-host` / loopback）监听，Host 栅栏自动接受该绑定 IP 的任意端口；同源浏览器 POST 自动带 `Origin` 与 `Sec-Fetch-Site: same-origin`，通过栅栏。申请端生成 UUID + 256-bit secret，Host 返回 8 位配对码；owner 在设置页（或同等的 owner RPC）核对并批准；申请端下一次合法轮询拿到 `Set-Cookie: dsh-remote-<hash>=v2.<payload>.<HMAC>; Max-Age=2592000; Path=/; Expires=…; HttpOnly; SameSite=Strict`；带此 Cookie 访问 `/`、`/api/*`、`/api/remote.mux` 即为 owner 会话。

## 2. 角色、凭据与信任模型

| 凭据 | 谁持有 | 作用 | 备注 |
|---|---|---|---|
| 启动 token（43 位 base64url） | Host 进程内存；经启动时打印的 `dsh web: http://…/?token=…` 或 owner RPC `loginUrl()` 得到 | 换取 `dsh-auth-*` owner Cookie | 进程重启即失效；不可写入日志/仓库 |
| `dsh-auth-*` Cookie | 已用启动 token（或 /connect）登录的 owner 浏览器 | owner 会话（Token provider） | Token 的 HTTP Cookie 名 hash 的是裸 `url.host`（见 §8.4） |
| 配对 `id` | 申请端生成并发送 | 申请单标识 | UUIDv4；单独知道 `id` 不能操作 |
| 配对 `secret` | 仅申请端生成并保存 | `/pairing/status`、`/pairing/cancel` 的唯一 bearer 凭据 | 32 随机字节 → 43 位无填充 base64url；**不是**展示码 |
| 配对 `code` | Host 生成，返回给申请端；owner 列表可见 | 供 owner 与申请端**肉眼核对**的展示码 | 8 位，字符集 `23456789ABCDEFGHJKLMNPQRSTUVWXYZ`；不能用于任何接口认证 |
| `dsh-remote-*` Cookie | 获批的申请端浏览器 | owner 会话（Remote provider，配对或 QR 签发） | 配对成功唯一签发的凭据；v2（新）/v3（续期）/v1（旧） |

- 两类 Cookie 都是 **owner**：`remote-connection` 的 `requireOwner()` 只检查调用 Peer 的 `principal.kind === 'owner'`，不区分 Token 还是 Remote provider（`dsh-client-remote-connection/src/index.ts:304-309`）。因此配对成功的浏览器也能批准其他设备；Token 与 Remote 的 Cookie 可以同时存在于同一浏览器，互不替代。
- owner 设置页「远程连接」由 **Web bundle** 挂载，桌面窗口省略该 section（`dsh-client-remote-connection/README.md:27`）；配对接口和设置面板属于同一个 `dsh-client-remote-connection` 插件。
- 配对申请是**进程内**状态：重启 Host 或卸载插件会清空未完成的申请，但已签发的 Remote Cookie 不因此失效（签名密钥持久化，见 §8）。
- 公开匿名页不加载任何需认证的 Client 模块；只包含 `./pairing/client.js` 与匿名登录页面逻辑。

## 3. 启动 / 发现官方 Web 实例

### 3.1 CLI（`dsh --profile web --help`，实测输出要点）

| 参数 | 含义 |
|---|---|
| `--host <host>` | 绑定**一个**本机接口的具体 IPv4/IPv6 字面量；**拒绝通配地址**（`0.0.0.0`/`::` 报错退出：`--host … is an unspecified (wildcard) address`） |
| `--port <port>` | 默认 `3080`；`0` 让 OS 选端口 |
| `--no-open` | 不拉起默认浏览器（仍打印入口 URL） |
| `--public-url <url>` | 只影响广告/打印/打开/runtime-context/`DSH_WEB_URL` 的根 URL；**不授予信任**；可带路径前缀（反向代理） |
| `--trusted-host <authority...>` | 额外允许的 `/api` 浏览器信任栅栏 authority（`host` 或 `host:port`，可重复） |
| `--tls-cert` / `--tls-key` | 同时提供 PEM 证书链和未加密私钥以启用 HTTPS |
| `-h, --help` | 帮助 |

- `web` profile 的默认监听是 **`127.0.0.1:3080`**（`--dump-config` 中 `host: !!js ctx.webStartup.host ?? '127.0.0.1'`, `port: … ?? 3080`）。手机要访问，必须显式 `--host <LAN-IP>`（或用 `--public-url` + `--trusted-host` 的代理部署）。
- 启动成功后 stdout 打印（实测）：
  ```
  dsh web: http://2.0.1.3:3080/?token=<43 位启动 token>
  ```
  这一行来自 `webserver/entry-url`（`dsh-host-authentication-token/src/index.ts:200-202`，`dsh-web-app/src/index.ts:228-251`）。**它含 owner 登录凭据，必须当秘密处理。**
- stderr 会有明文 HTTP 警告：`dsh web: listening on 2.0.1.3 over plain HTTP; restrict this port to a trusted proxy or network`。
- `--no-open` 时仍打印 URL（`config.printUrl` 默认 true）。`--host` 是绑定与自动信任的关键；`--public-url` 不改变绑定。

### 3.2 探针的启动方式

[`tools/probe/lib/server.mjs`](../tools/probe/lib/server.mjs) 解析官方 Desktop 布局：

```
DeepSeek Harness.exe
resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js
```

以 `ELECTRON_RUN_AS_NODE=1` + `--expose-internals <cli.js> --profile web --host … --port … --no-open` 启动，等价于官方 `resources/runtime/cli/bin/dsh.cmd` 的内容。这样无需解包 ASAR；也不需要 `pnpm`/安装步骤。

- **隔离**：为每次运行创建临时 `DSH_HOME`；清空子进程 `DSH_*` 环境变量后只设 `DSH_HOME=<temp>/home`。不会读写用户的 `C:\Users\sun\.dsh`，不会碰当前桌面会话。运行结束时停止进程并删除临时目录（`--keep` 除外）。
- **端口**：默认首选 3080；若被占用，在绑定前探测并递增选择下一个空闲端口（`service.port` / `service.requestedPort` / `service.fallbackPort` 会记录在报告里）。
- **启动判定**：捕获 stdout 中 `^dsh web: https?://…` 且恰有一个 `token` 参数的行；在 90 s 内等待。stdout/stderr 写入临时日志前用正则把 `token=…` 替换为 `[REDACTED]`。
- **attach 模式**：`--attach http://<host>:<port> --owner-url-file <file>` 可复用已有实例；`owner-url-file` 可含整行 `dsh web: …` 或裸 URL。owner URL origin 必须与 `--attach` 完全一致（ticket authority 与 Cookie 名都按 Host 原点绑定）。

本机实测启动命令（最终证据）：

```powershell
cd tools\probe
node probe.mjs --host 2.0.1.3 --port 3080
# 含 300 s TTL 到期实测：
node probe.mjs --host 2.0.1.3 --port 3080 --with-expiry
```

自动选择 host 时，探针跳过 internal / 169.254 地址并优先非虚拟网卡名；本机 Node 的 `os.networkInterfaces()` 没列出 `2.0.1.3`（列出的首选是 `192.168.3.52`），所以多网卡机器务必显式 `--host`。

### 3.3 owner 会话的合法取得（自动化用）

用启动时打印的入口 URL 做一次顶层导航式 `GET`（探针即如此）：

```http
GET /?token=<43位启动 token> HTTP/1.1
Host: 2.0.1.3:3080
Accept: text/html
Sec-Fetch-Site: none
```

- 有效：`303 See Other`、`Location: ./`、`Set-Cookie: dsh-auth-<base64url(sha256(HTTP url.host))>=<value>; Max-Age=2592000; Path=/; Expires=…; HttpOnly; SameSite=Strict`。实测 `Set-Cookie` 一条，根页面随后 `200`。
- 无效 token：`401`（`text/plain`），不发 Cookie（实测）。
- 启动 token 只接受 `GET /` 且 query 只带一个 `token`；`dsh-host-authentication-token/src/browser-auth.ts:406-477`。进程存活期间可重复换取（每次换发新 cookie）；进程重启后 token 失效。`remoteConnection/loginUrl`（owner-only RPC）返回同一启动 token 链接（`dsh-client-remote-connection/src/index.ts:254-264`）。
- 也可用已登录 owner 浏览器的 `dsh-auth-*` Cookie，或已配对的 `dsh-remote-*` Cookie 调用 owner RPC——无需启动 token。
- **不是绕过**：这是官方 Token provider 的入口 URL 流程；探针只是不打开 GUI，用 HTTP 完成同一件事。

## 4. 请求来源栅栏：Host / Origin / Fetch Metadata

实现：`dsh-client-connection/src/api-request-trust.ts` 的 `isTrustedApiRequest`（121-151 行），由 `HostConnectionService` 在 `webserver/authorize` 瀑布中作用于**所有路由**（HTTP 与 WebSocket upgrade），先于路由自身认证/处理器（`dsh-client-connection/src/rpc-host.ts:87-95`；`dsh-host-webserver/src/index.ts:784-794`、`690-743`）。因此匿名 `/pairing/*`、`/`、`/pairing/client.js` 同样受栅栏约束。

判定顺序（源码精确）：

1. **必须存在 `Host` 且可解析**（`new URL('http(s)://' + Host)`）。随后 Host 的 hostname 必须满足三选一：
   - loopback：`localhost`、`[::1]`、任意 `127.0.0.0/8`；
   - `--trusted-host` 中声明的 authority（无端口条目匹配任意端口；带端口条目精确匹配；WHATWG 规范化后比较）；
   - 监听器的**绑定 IP 字面量**（`--host` 的 IP；忽略端口与 IPv6 zone）。→ 手机用 `http://2.0.1.3:3080` 访问、服务 `--host 2.0.1.3` 时自动通过，无需 `--trusted-host`。
   - 否则 `403 forbidden`（纯文本；由 WebServer 写 `forbidden`，`cache-control: no-store`）。
2. **`Sec-Fetch-Site: cross-site` 一律拒绝**（即使 Origin 正确）。其余值/缺失不拒绝：实测 `same-origin`、`same-site`、`none` 与缺失均通过。
3. **`Origin` 若存在**：必须是可解析的 `http:`/`https:` URL，且其 `originUrl.host` 与把 `Host` 按 Origin 的 scheme 解析后的 `host` 规范化相等（含端口/default-port 规则）。`Origin: null`、不同 host、不同端口、子域均 `403`。
   - 实现**不比较 Origin 与监听器协议是否相同**：`Origin: https://2.0.1.3:3080` + `Host: 2.0.1.3:3080` 实测通过（TLS 终止代理兼容；`isSameAuthorityOrigin` 160-176 行）。普通 HTTP 浏览器的同源 Origin 是 `http://…`。
   - Origin **缺失**时接受（非浏览器/curl 可以不带）——Host 栅栏仍是主防线；所以不是 CSRF token，不能当作独立身份依据。
4. 不检查 `Sec-Fetch-Mode` / `Sec-Fetch-Dest` / `Referer` / `X-Forwarded-For` / `Forwarded`。

其他实测结果：

| 请求 | 结果 |
|---|---|
| `GET /`，`Host: evil.example:3080` | `403 forbidden` |
| `POST /pairing/request`，`Origin: http://evil.example` | `403 forbidden`（栅栏先于 JSON 校验） |
| `POST /pairing/request`，`Origin: null` | `403 forbidden` |
| `POST /pairing/request`，`Origin` 端口与 Host 差 1 | `403 forbidden` |
| `POST /pairing/request`，同源 Origin + `Sec-Fetch-Site: cross-site` | `403 forbidden` |
| `POST /pairing/request`，无 Origin/无 Fetch-Metadata，Host 为绑定 IP | 接受（200 或 400 校验错误，取决于 body） |
| `POST /pairing/request`，无 Origin + `Sec-Fetch-Site: same-origin` | 接受 |
| `GET /`，`Host: 127.0.0.1:3080`、`Origin: http://2.0.1.3:3080`（Host 与 Origin 不一致） | `403 forbidden` |
| `GET /`，`Host: 127.0.0.1:3080` + 同源 Origin + 为 2.0.1.3 签发的 Cookie | `401`（Host 栅栏通过，但 Cookie 受众不匹配，见 §8） |
| `GET /`，无 Cookie，Host/Origin 为 127.0.0.1 | `401` 登录页 |
| `POST /pairing/request`，`Host: 2.0.1.3:9999`、同 Origin | 通过栅栏（绑定 IP 匹配任意端口），进入 body 校验 |

**ticket / Cookie 的 authority 绑定**：配对路由把 `host` 经 `new URL(`${protocol}//${host}`).origin` 规范化后作为 `authority` 写入 ticket（`pairing-routes.ts:65-68`）；`status`/`cancel` 时用当前请求的同一 derivation 与之比较，不匹配视为 `expired`（`pairing-requests.ts:149`）。所以：

- 用 `http://2.0.1.3:3080` 创建的 ticket，用 `Host: 127.0.0.1:3080` 轮询会得到 `200 {"status":"expired"}`（实测）。
- 反向代理必须保留外部 `Host`；`authority` 绑定的是 Host 原点，不是绑定 IP 或 socket 地址。
- `sourceIp` 取 `request.socket.remoteAddress`（规范化），**忽略 X-Forwarded-For / Forwarded**；实测伪造 `X-Forwarded-For: 203.0.113.7` 仍得到 `2.0.1.3`。代理后看到的是代理 IP。

## 5. 申请端凭据与工单

### 5.1 申请端生成 `{id, secret}`（`anonymous/pairing.ts:73-83`）

- `id`：16 随机字节 → 设 version 4 / variant RFC 4122 → 小写连字符 UUIDv4。服务端 `ticketInput` 校验 `z.uuid()`。
- `secret`：32 随机字节（256 bit）→ 无填充 base64url（43 字符，`A-Za-z0-9_-`）。服务端校验 `/^[A-Za-z0-9_-]{43}$/`。
- 浏览器用 `crypto.getRandomValues`（HTTP 匿名页也可用），**在首次 POST 之前**生成并保留；网络结果未知时用同一凭据重试。公开页只把 `{id, secret}` 作为 body，绝不包括展示码。
- 实测生成的 `id` 匹配 UUIDv4 正则、`secret` 长度 43 且匹配正则；服务端回显二者。

服务端严格 body（`pairing-routes.ts:14`）：

```ts
z.object({ id: z.uuid(), secret: z.string().regex(/^[A-Za-z0-9_-]{43}$/u) }).strict()
```

只有这两个字段；多一个键 → `400 {"status":"invalid"}`（实测）。

### 5.2 `POST /pairing/request` → ticket

实测响应（`200`，`content-type: application/json; charset=utf-8`，`cache-control: no-store`）：

```json
{
  "id": "<申请端生成的 UUIDv4>",
  "secret": "<申请端生成的 43 位 base64url>",
  "code": "<8 位大写配对码>",
  "authority": "http://2.0.1.3:3080",
  "sourceIp": "2.0.1.3",
  "expiresInMs": 299999,
  "pollIntervalMs": 2000
}
```

| 字段 | 说明 |
|---|---|
| `id`, `secret` | 原样回显申请端凭据（Host 只保留；`secret` 不会出现在 owner 列表等其它地方） |
| `code` | Host 生成的 8 位展示码；字符集 `23456789ABCDEFGHJKLMNPQRSTUVWXYZ`（32 字符，去掉 `0/O/1/I`）；`randomBytes(8)` 每字节 `& 31` 取字符（40 bit 随机），循环去重避免与当前池内 code 重复；前端展示为 `XXXX XXXX`。**不是**认证凭据。 |
| `authority` | 由请求 Host + 监听协议规范化的 origin，如 `http://2.0.1.3:3080`。ticket 与 Cookie 都绑定它。 |
| `sourceIp` | 创建连接的实际 socket 远程地址（IPv4/IPv6 规范化）；`null` 表示不可得。**忽略转发头**。可能为代理 IP。 |
| `expiresInMs` | 剩余 TTL（`expiresAt - Date.now()`，动态递减；默认 300000）。**重复申请不重置**。 |
| `pollIntervalMs` | 默认 2000；申请端与 owner 设置页共用的轮询/刷新间隔。 |

### 5.3 生成、幂等、冲突、限流

`PairingRequests.create`（`pairing-requests.ts:77-103`）：

1. 先 `prune()` 删除 `expiresAt <= now` 的记录（含终态记录）。
2. 若 `id` 已存在：
   - 同一 `authority` 且 `secret` 定时等长比较相同 → 返回保留的 ticket（同 code、同 id、剩余 `expiresInMs` 不延长、不改变决策/终态）。实测重复请求返回相同 code，`expiresInMs` 更小。
   - secret 不同或 authority 不同 → 返回 `undefined` → **`429 {"status":"busy"}`**（实测同 id 不同 secret）。注意 `id` 冲突按 `busy` 而非 `invalid` 报告。
3. 新 `id`：若 `now < nextCreationAt`（全局 1 s 创建间隔）或 `records.size >= maxRequests`（默认 32，包含未过期的终态记录）→ `429 {"status":"busy"}`。**实测：ticket 创建后立刻用新 id 申请 → 429 busy。**
4. 生成 code，写入记录：`expiresAt = now + requestTtlMs`、`nextPollAt = now + pollIntervalMs`、`outcome = pending`、`nextCreationAt = now + requestIntervalMs`。返回 ticket。

要点：

- 创建间隔是**进程级、跨申请人**的 1 s；同一 `id+secret` 重试/重复请求不受该间隔限制（existing 分支在限流之前）。
- 重复请求即便在取消/拒绝/完成后，仍返回保留 ticket（不恢复状态），直到 TTL 清理（README 65、75 行；实测取消/拒绝后重发同凭据仍返回同 code）。要重新开始，应使用**新凭据**（前端 `Request again` 会先确认旧请求已终止再生成新凭据）。
- `maxRequests` 满 → `429 busy`；需等旧记录过期或取消清理（终态记录在过期前仍占池，直到 `prune` 清除）。
- 申请端网络超时/未知结果：保留原凭据重复 `request` 即可找回同一 ticket，不会新建或扩大限流；取消结果未知时先重复 `request` 确认 ticket 再 `cancel`（README 73）。
- 请求体读取上限 **1024 字节**（`MAX_BODY_BYTES`）：已声明 `Content-Length > 1024` 或流式累计 >1024 → `413 {"status":"invalid"}` + `Connection: close` + 服务端 drain/destroy（实测收到 413 且 connection close）。

### 5.4 TTL 与到期

- 默认 `pairing.requestTtlMs = 300000`（5 分钟）；构造时校验 `requestTtlMs > pollIntervalMs`，否则插件配置错误。
- 到期是**惰性清理**：`create/list/decide/poll` 入口都会 `prune()`；无后台强制定时器（`deviceHub.pending` 的计时只用于目录通知）。到点后：
  - `status`/`cancel` 按未知凭据处理 → `200 {"status":"expired"}`（不泄露“曾经存在”）。实测 301.5 s 后。
  - owner 列表不再出现；`decidePairing` → `unavailable`（实测）。
  - 用同一 `{id,secret}` 再次 `request` 会按新记录创建（通常得到新的 code；实测 `codeChanged:true`），TTL 重新从 300000 开始。
- 已批准但申请端尚未取走 Cookie 的申请，在 TTL 内仍可被取走；过期后不能。已发出的 Cookie 不受 ticket 过期影响（见 §8）。
- 插件卸载/进程重启清空所有记录（`clear()`）；不会撤销已签发 Cookie。

## 6. 匿名配对端点

三个端点都由 `registerPairingRoutes` 注册为 `kind: 'exact'`、`auth: 'anonymous'`（`pairing-routes.ts:33-41`）。

### 6.0 共同规则

- 只接受 `POST`；其它方法 → `405 {"status":"invalid"}` + `Allow: POST`（实测 GET → 405/allow=POST）。
- 必须 `Content-Type: application/json`（按 `;` 截断、trim、小写比较；`application/json; charset=utf-8` 接受，实测）。否则 `400 {"status":"invalid"}`。
- Body 必须是合法 JSON 且严格 `{id, secret}`；否则 `400 {"status":"invalid"}`。JSON 解析错误不改变任何已有记录。
- Body ≤ 1024 字节；超出 → `413 {"status":"invalid"}` + `Connection: close`。
- 响应固定 `content-type: application/json; charset=utf-8`、`cache-control: no-store`；无 CORS 允许头（仅供同源页面使用）。
- 服务正在停止/生命周期终止时任一阶段 → `503 {"status":"unavailable"}`。
- 三个端点都受 §4 栅栏约束：未通过 → `403 forbidden`，不会进入处理器。
- 没有任何 cookie 要求；申请端本身是匿名的。请求中若已带有效 `dsh-remote-*` Cookie，`status` 交付时可能触发续期（见 §8.3）。
- URL 相对：匿名页用 `new URL('.', document.baseURI)` 解析 `pairing/<op>`，支持反代挂载路径前缀（源码；本探针只测根路径）。

### 6.1 `POST /pairing/request`

请求：`{"id":"<uuid>","secret":"<43>"}` → 见 §5.2/5.3。

失败速查：

| 情况 | HTTP | body |
|---|---|---|
| 成功 / 幂等重复 | 200 | ticket |
| 创建间隔未到 / 池满 / id 冲突（secret 或 authority 不同） | 429 | `{"status":"busy"}` |
| 方法非 POST | 405 | `{"status":"invalid"}`（`Allow: POST`） |
| 非 JSON content-type / 非法 JSON / 字段不合法 / >1024B | 400（>1024B 为 413） | `{"status":"invalid"}` |
| 栅栏拒绝 | 403 | `forbidden`（纯文本） |
| 停机 | 503 | `{"status":"unavailable"}` |

### 6.2 `POST /pairing/status`

请求：同一 `{id, secret}`。核心状态机（`pairing-requests.ts:143-177`）：

1. `prune()`；按 `id` 查记录；不存在 / `authority` 不同 / `secret` 不匹配（长度相等且 `timingSafeEqual`）→ **`200 {"status":"expired"}`**（不区分原因）。实测错误 secret 与跨 authority 都是 expired。
2. 若 `Date.now() < record.nextPollAt` → **`429 {"status":"slow-down"}`**（不更新 `nextPollAt`，不发 Cookie）。实测创建后立即轮询；`completed` 后立即再轮询也会是 slow-down。
3. 更新 `nextPollAt = Date.now() + pollIntervalMs`。
4. 若 `outcome.status !== 'approved'` → 直接返回该 outcome（`pending` / `denied` / `cancelled`；`expired` 来自第 1 步；`unavailable` 来自签名失败）。
5. `approved` → 调 `issueCookie(record.device)` 签发/复用 Cookie（每 ticket 只成功交付一次，`record.delivery` 防并发重复签发）：
   - 成功 → `outcome = {status:'completed', cookie}`、从 owner 待审批列表撤回 → 返回 **`200 {"status":"completed"}` + `Set-Cookie`**（body 只有 `status`；实测）。
   - `issueCookie` 返回 `undefined` → `503 {"status":"unavailable"}`，outcome 仍为 approved，可在 TTL 内重试。
   - `issueCookie` 抛错 → 路由 catch → `503 {"status":"unavailable"}`；批准态保留（源码注释“A failed signer leaves the approval intact”），TTL 内可重试。
6. 交付一旦成功，后续每 ≥ `pollIntervalMs` 的 `status` 返回 `completed` + **同一个 Cookie 字符串**（不重签、不延期）；`cancel` 可绕过轮询窗口。实测：完成后 cancel 立即重发同一 Cookie；等 2 s 后 status 再发同一 Cookie。

| `status` 值 | HTTP | 含义 | `Set-Cookie` |
|---|---|---|---|
| `pending` | 200 | 等待 owner 决定 | 无 |
| `denied` | 200 | owner 已拒绝（第一决定，终态） | 无 |
| `cancelled` | 200 | 申请端已取消（终态；且会撤回尚未取走的 approved） | 无 |
| `expired` | 200 | 不存在 / TTL 已过 / secret 错 / authority 不符（统一） | 无 |
| `completed` | 200 | 已批准且 Cookie 已签发/重发 | **有**（恰好 1 条） |
| `slow-down` | **429** | 轮询早于 `nextPollAt` | 无 |
| `unavailable` | **503** | 签名失败 / 停机等暂时不可用 | 无 |

补充：
- 正常 `pending` 轮询窗口由 `nextPollAt` 保证：初始为创建时刻 + 2000 ms；每次被接受的轮询（包括 cancel）推进 2000 ms。`slow-down` 不推进。
- `completed` 后立即再 `status` 仍是 429 slow-down（因为轮询窗口检查在 outcome 检查之前）——实测；等 2 s 后恢复 `completed`。`cancel` 不受该窗口限制。
- 取消/拒绝后不要在窗口内立即 status（会 slow-down）；等 ≥2 s 后得到终态。
- 申请端页面首次 status 定时在收到 ticket 后 `pollIntervalMs`；`pending` 时每次成功再等 `pollIntervalMs`；见 §10 重试规则。
- Cookie 仅在 `Set-Cookie`；body 永不包含 Cookie。仅 `completed` 的响应带 1 条 Set-Cookie。`unavailable` 是 `PairingStatus` union 成员，但路由映射到 503 而非 200（`pairing-routes.ts:125`）。

### 6.3 `POST /pairing/cancel`

请求：同一 `{id, secret}`；调用 `poll(id, secret, authority, cancel=true, ...)`。

源码规则（`pairing-requests.ts:149-158`）：

1. 记录不存在 / 凭据/authority 不匹配 → `200 {"status":"expired"}`。
2. 若 `outcome.status` **不是** `completed` 且**不是** `denied`，则强制设为 `cancelled` 并撤回 owner 列表项。即：
   - `pending` → `cancelled`；
   - `approved`（owner 已批但申请端尚未取走）→ **仍可被取消为 `cancelled`**（实测；随后 `decidePairing` → `unavailable`，status → `cancelled`、无 Cookie）；
   - `cancelled` → 保持 `cancelled`（幂等，实测连续两次）；
   - `denied` → 保持 `denied`（实测 `cancel` 返回 `denied`、无 Cookie）；
   - `completed` → 保持 `completed`，返回 `200 {"status":"completed"}` 并**重发该 ticket 已保留的同一 Cookie**（实测；不能撤回已签发的登录态）。
3. cancel 绕过 `slow-down` 检查并推进 `nextPollAt = now + pollIntervalMs`；所以取消后立刻 `status` 会 `429 slow-down`，等 ≥2 s 后得到 `cancelled`。
4. 取消**不撤销**已发出的任何 Cookie；它只影响未交付的 ticket。已完成的会话只能通过设备登出/撤销（§8.6）或等到期。
5. 取消后同 `id+secret` 再次 `request` 返回保留的旧 ticket（状态仍 cancelled，不复活）；如需重新申请，用**新** `id+secret`（受 1 s 创建间隔限制）。

### 6.4 状态机总览

```
                 owner allow
   pending ───────────────────► approved ──(status within TTL)──► completed + cookie
      │                            │                                   │
      │ owner deny                 │ cancel before pickup              │ cancel
      ▼                            ▼                                   ▼
    denied                      cancelled                           completed (same cookie)
      ▲                                                                 
      └── cancel stays denied                                            
   any non-completed/non-denied ──cancel──► cancelled
   TTL 到点 / 未知 / 错 secret / 错 authority ──► expired
```

## 7. Owner 侧：设置页与 RPC

### 7.1 设置页展示

- Web UI：**Settings → Remote connection → “Pairing requests” / 「配对申请」**。启用条件是当前调用有 owner Peer（`useApproval.available`）。
- pending 卡片显示：**同一个** 8 位配对码（`request.code.slice(0,4) + ' ' + request.code.slice(4)`）、`Source IP`（`sourceIp` 或 Unknown）、**Approve / Deny** 按钮，以及“批准即完整访问权限”的提示。源码：`client/PairingRequests.tsx:31-55`、`client/pairing-locales.ts:2-18`。
- 刷新：`requestsResource` 以 `pairingRequests` RPC 的 `pollIntervalMs`（默认 2000 ms）周期读取；批准后先从可见列表移除再提示结果（`client/pairing-resource.ts`、`client/pairing-approval.ts`）。
- 列表为空时卡片不显示任何行；读失败显示 Retry。**“只显示 pending”**：approved/denied/cancelled/expired 都不在列表里。
- 配对码并非“只在 owner 页显示”：申请端匿名页也显示它（上半/下半各 4 位），owner 设置页显示同一码用于核对。owner 不显示 `secret`。**仅凭 code 无法查询或操作任何接口**；只有 owner 会话才能批准。
- 桌面窗口不挂载该设置 section（Web profile 才有）；请用 `dsh web` 的 Web UI。
- 真实浏览器已核实“申请端页面显示的码”与 owner RPC 待审批行的 `code` 完全一致（§12.4）；owner 设置页的渲染由 `PairingRequests.tsx` 源码核实，未做浏览器点击。

### 7.2 从 owner RPC 自动化（探针采用）

**完全可以**。两个 `@Remote` 方法在 `dsh-client-remote-connection/src/index.ts:283-302`，经 Typert Gateway 注册为端点：

- `remoteConnection/pairingRequests`
- `remoteConnection/decidePairing`

**HTTP 传输**：`POST /api/<endpoint>`（Connection 的 `/api` prefix 路由，`auth: 'required'`；`dsh-client-connection/src/index.ts:120-135`）。请求：

```http
POST /api/remoteConnection/pairingRequests HTTP/1.1
Host: 2.0.1.3:3080
Cookie: dsh-auth-…=<owner value>        # 或 dsh-remote-…=<paired owner value>
Content-Type: application/json
Origin: http://2.0.1.3:3080             # 浏览器会自动带；非浏览器可省略
Sec-Fetch-Site: same-origin

{"type":"client-request","rpcId":"<任意字符串>","method":"remoteConnection/pairingRequests","payload":{"args":{}}}
```

响应（HTTP 200；`rpcId` 原样回显）：

```json
{
  "type": "server-response",
  "rpcId": "<同一字符串>",
  "result": {
    "ok": true,
    "value": {
      "requests": [
        {"id":"<uuid>","code":"<8位>","authority":"http://2.0.1.3:3080","sourceIp":"2.0.1.3","expiresInMs":299990}
      ],
      "pollIntervalMs": 2000
    }
  }
}
```

`decidePairing` 的 `args` 必须**恰好**是 `{"id":"<申请单 uuid>","decision":"allow"}` 或 `"deny"`（不能带 `signal`；`signal` 由调用框架内部追加）；返回：

```json
{"type":"server-response","rpcId":"…","result":{"ok":true,"value":"approved"}}
```

取值：`"approved"` / `"denied"` / `"unavailable"`（不存在、过期、已取消、已取走等）。

- `pairingRequests` 列出 `pending` 且未过期的记录，字段 `{id, code, authority, sourceIp, expiresInMs}`，**不含 secret**；`expiresInMs` 为读取时剩余值；`pollIntervalMs` 与申请端相同。实测 owner 行与申请端 ticket 的 `code`/`authority`/`sourceIp` 完全一致。
- `decidePairing` 是**第一决定生效**：pending → approved/denied；重复/竞争调用返回已提交的决定（allow 后传 deny 仍返回 `approved`，实测）；对 cancelled/expired/completed → `"unavailable"`（实测 cancel 后/过期后/未知 id）。`allow` 后申请端取走前，owner 列表立即变空（列表只显示 pending），但允许 `cancel` 撤回（见 §6.3）。
- `requireOwner` 在调用时检查 `ctx.invocation.peer.principal.kind === 'owner'`；API operator（`/connect` 得到的非 owner API Peer）即使有方法 grant 也不能调用（README 65；`index.ts:304-309`）。Token Cookie 与配对得到的 Remote Cookie 都是 owner，均可调用（实测 Remote Cookie 调 `pairingRequests` 200）。
- 未认证/错 Origin：`/api` 路由先走栅栏与认证 → **401**（无 Cookie/无效）或 **403**（栅栏），纯文本 `unauthorized`/`forbidden`（实测）。
- RPC 协议错误仍在 **HTTP 200** 的 `result.ok=false` 里（Typert Gateway 边界，`dsh-api-gateway/src/index.ts:770-853`、`1238-1260`）：
  - 非法枚举/类型 → `error.code = "gateway/input-invalid"`（实测 `decision:"maybe"`）；
  - 缺少/多余 args 字段 → `"gateway/arguments-invalid"`（实测缺 `decision`、额外 `signal`）；
  - envelope 不合法（如 rpcId 非 string）→ `rpcId:"invalid-request"`, `"gateway/bad-request"`；
  - `method` 与 path 端点不一致 → `"gateway/bad-request"`；
  - 未知端点点 → **404** `not found`；错误 Content-Type → **415** `content type must be application/json`。
- 请求体为普通 JSON，无需 form/multipart；`rpcId` 由调用方生成（探针用随机 UUID）。

**实测证据**：见 §12 与 [`evidence/last-run.json`](../tools/probe/evidence/last-run.json) 的 `owner list`、`approval`、`owner RPC validation` 等检查。

**现成命令行封装**：本文附带的 `tools/probe/owner-cli.mjs` 按上述 RPC 实现 `list` / `approve` / `deny`：`node owner-cli.mjs --owner-url-file <file> list`、`approve "ABCD 1234"`；launch token 与 cookie 只在进程内存交换，不打印、不落盘。`tools/probe/serve.mjs` 可让一个隔离的官方测试实例长期保持运行并安全管理 `owner-url.txt`（见 [`tools/probe/README.md`](../tools/probe/README.md)）。已用 3080 实例实测 `list → approve → 列表清空 → cancel` 全流程。

## 8. Remote Cookie：签发、属性、续用与校验

### 8.1 `Set-Cookie` 原文形态（实测，值已脱敏）

`POST /pairing/status` 第一次返回 `completed` 时：

```http
HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
cache-control: no-store

Set-Cookie: dsh-remote-<base64url(sha256(authority))>=v2.<base64url(payload)>.<base64url(HMAC-SHA256)>; Max-Age=2592000; Path=/; Expires=Sat, 16 Jan 2027 09:42:00 GMT; HttpOnly; SameSite=Strict

{"status":"completed"}
```

- **配对完成响应恰好一条 `Set-Cookie`**（源码传单个字符串；实测 `setCookies.length === 1`）；不会同时清其它 Cookie。没有 `Domain` 属性，只有 `Path=/`。
- 属性（`remote-auth.ts:245-252` 的 `signCookie`；HTTP 监听且 advertised URL 为 http 时）：
  - `Max-Age=2592000`（`cookieMaxAgeDays` 默认 30 天 × 86400）
  - `Path=/`
  - `Expires=<issuedAt + 30d 的 UTC 字符串>`（与签名 payload 的 `expiresAt` 一致，实测差 <2 s）
  - `HttpOnly`
  - `SameSite=Strict`
  - `Secure`：HTTPS 监听时在 `signCookie` 内追加；若 advertised URL 为 `https:` 而监听是 HTTP（TLS 终止代理），`pairing-routes.ts:111-116` 在返回前再补 `; Secure`。本次 HTTP 实测**无** `Secure`。
- **可能的多个 Set-Cookie**：完全不来自配对 status。Token 的 `/?token=` 交换在浏览器已有其它 authority 的 `dsh-auth-*` Cookie 时，会额外发过期清理 Cookie（`browser-auth.ts:449-457`，数组形式），所以那边可能多条；Remote 配对交付只有单条。

### 8.2 Cookie 名与值

- 名称：`dsh-remote-` + `base64url(sha256(authority))`（无填充）。`authority` 是 `http://<host>:<port>` 这样的完整 origin（HTTP 与 HTTPS 不同，端口不同则不同，host 小写/默认端口规范化）。实测与公式一致；`GET /` 用 127.0.0.1 Host 时该 cookie 名不匹配 → 401。
- 值：三段点分：
  ```
  v2.<base64url(JSON payload)>.<base64url(HMAC-SHA256(secret, "v2." + base64url(payload)))>
  ```
  - 签名密钥：32 随机字节，持久化在 Credential provider 的记录 `client-remote-connection/browser-session`（`grant`, `{version:1, secret:<base64url>}`）；随 profile 的 `DSH_HOME` 持久化，重启后保留。损坏的签名记录会阻止插件启动；丢密钥 → 旧 Cookie 全部失效。
  - 段两两长度：payload base64url 无填充；签名 43 字符（实测）。值本身不需要 URL 编码（base64url + `.`）。
  - 服务端验证（`remote-auth.ts:260-294`）：重新计算 HMAC、`timingSafeEqual`、三段；解析 payload；`version` 与 payload.version 一致；`payload.authority === 当前 Host 求出的 authority`；`issuedAt <= now`、`expiresAt > now`、`expiresAt > issuedAt`、`expiresAt - issuedAt <= lifetimeMs`；`loginAt <= issuedAt`；device 字段校验（zod strict）。
- payload 版本（`remote-auth.ts:57-65`、`216-243`）：

  | 版本 | 字段 | 何时签发 |
  |---|---|---|
  | `v1` | `version, authority, issuedAt, expiresAt` | 旧版兼容；deviceId 由签名派生；仍被接受 |
  | `v2` | 上述 + `deviceId`(UUID), `deviceKind`(`phone|desktop|browser|unknown`), 可选 `platform` | **新的配对批准 / QR 兑换**（`createSessionCookie`，实测 `deviceKind:"unknown"`（探针无浏览器 UA）） |
  | `v3` | `v2` + `loginKey`(43 位 base64url), `loginAt`(毫秒) | **续期**：交付/兑换时请求携带同 authority 的有效旧 Cookie → `renewSessionCookie`（实测） |

  实测 v2 payload 键：`version, authority, issuedAt, expiresAt, deviceId, deviceKind`；v3 键：再加 `loginKey, loginAt`；`expiresAt - issuedAt = 2592000000`（30 天）。`deviceId` 来自创建申请时 `newBrowserIdentity` 分配的 device id（`newDeviceId()` UUID）与 Client Hints/UA 读出的 `deviceKind/platform`；配对审批保留同一个 device 身份。

### 8.3 签发与“登录态续用”

- **新会话**：`issueCookie(request, device)`（`remote-sessions.ts:220-230`）先尝试 `auth.authenticate(request, secure)`；若请求携带同 authority 的有效旧 Remote Cookie，则 `renewSessionCookie(previous)` 并 `credentials.renew(previous.fingerprint, previous.device.id, previous.expiresAt, renewal.expiresAt, previous.renewed)`，返回 v3；否则 `createSessionCookie` 返回 v2。
- **实测续用**：先完成配对 A 拿到 v2；再创建并批准 B；对 B 的完成轮询带上 `Cookie: <A 的 v2>`：
  - 返回 v3：`version:3`，`loginKey` 43 位，`loginAt` 等于 A 的 `issuedAt`，`deviceId` 与 A 相同，`expiresAt` 比 A 延后（新的 30 天）；
  - 续期后旧 v2 仍 `GET /` 200；新 v3 也 200；v3 可调 owner RPC。
- **每次使用不会自动延长**：普通 `GET /`/RPC 只是校验，不会改 Cookie 或延期。只有**新的批准交付/QR 兑换**携带旧 Cookie 时才续期。`createdAt/issuedAt` 固定；`loginAt` 记录首次登录时刻。
- **指纹**：v2 的 fingerprint 是 `sha256('dsh-client-remote-connection/browser-login\0' + value)` 的 base64url；v3 用 payload.loginKey 作为 fingerprint，从而跨续期保持同一 login 身份（同一 `active` Peer map 键）。旧 cookie 的 fingerprint 仍能匹配到先前建立的 login；`credentials.renew` 记录绑定。
- **服务端会话**：第一次用有效 Cookie 访问受保护资源时，会创建/复用一个 `principal:{kind:'owner'}` 的 Peer（`active` map 按 fingerprint），挂在当前 login 上；每次认证调用 `retain()` 把 HTTP socket 或请求 signal 记作使用者；登录的 WebSocket 被记入 `login.upgrades`（`remote-sessions.ts:161-196`）。注销时关闭 Peer 与 WS。
- **重启**：`DSH_HOME` 下的 credential 记录保留签名密钥和 login 记录；只要同一 `DSH_HOME` + 同 authority/端口，旧 Cookie 重启后继续有效（README 45、47）。更换端口/协议/主机名 → Cookie 名和 payload.authority 都不匹配 → 401，需要重新配对/登录；`logoutRealm` 用于端口变化时保留登出绑定，但不会让旧 authority 的 Cookie 通过。
- **同源多标签页**共享同一 Cookie；浏览器自动发送。JS 无法读取（HttpOnly）。后端的 `active` login 让同一 fingerprint 的 HTTP 与 WS 共用一个 Peer。

### 8.4 与 `dsh-auth-*` 的区别（自动化容易踩的坑）

- Remote：`dsh-remote-` + `sha256(origin)`（`http://host:port`）。
- Token：`dsh-auth-` + `sha256(audience)`，其中 HTTP 的 audience 是**裸 `url.host`**（`2.0.1.3:3080`，无 scheme）；HTTPS 才是完整 origin（`browser-auth.ts:151-161`、`189-191`）。实测本机 owner Cookie 名与 `sha256("2.0.1.3:3080")` 一致，而 `sha256("http://2.0.1.3:3080")` 不一致。
- 所以不能把同一个 hash 公式套给两种 Cookie；探针里 `remoteCookieName(origin)` 与 `tokenCookieName(host)` 分开处理。
- 同一浏览器可同时持有两类 Cookie；任一个都能通过认证成为 owner（Token provider 与 Remote provider 的注册顺序决定先匹配到谁，但 principal 都是 owner）。配对签发的是 Remote，不是 Token。

### 8.5 Cookie → 能力（实测）

带 `dsh-remote-*` Cookie（无需任何其它头/ token）：

| 请求 | 结果 |
|---|---|
| `GET /` | 200 `text/html; charset=utf-8`，`<title>DeepSeek Harness</title>`（51442 字节实测） |
| `HEAD /` | 200 |
| `GET /` 无 Cookie | 401 登录页 HTML |
| `GET /` 同 Cookie 但 Host/Origin 换 127.0.0.1 | 401（Cookie 名/authority 不匹配） |
| `POST /api/remoteConnection/pairingRequests` + Cookie | 200，`result.ok=true`（Remote Cookie 是 owner，可继续审批） |
| `GET Upgrade /api/remote.mux` + Cookie + 同源 Origin | `101`，有 `Sec-WebSocket-Accept` |
| 同上无 Cookie | 401 `unauthorized` |
| 同上 Cookie + `Origin: http://evil.example` | 403 `forbidden` |

### 8.6 撤销/登出（源码，未实测）

- Device Hub 管理设备；Remote 注册 logout provider（`REMOTE_LOGIN_ISSUER='client-remote-connection'`），默认 `browserLogout='revoke'`。撤销后该设备的 Remote（及 Token）登录 Cookie 被记录撤销，受保护路由只带被撤销 Cookie → 401；已建立 WebSocket 被关闭、Peer 被释放（`remote-sessions.ts:82-103`；README 51-53）。
- 仅移除本地 Cookie 不等于服务端撤销；服务端签名密钥仍在，旧 Cookie 在绝对到期前仍有效。要真正踢掉设备，需 owner 在设备管理里登出。
- 已建立的 WebSocket 可继续到连接关闭、显式登出或 Remote 卸载（README 159）；Cookie 到期只阻止新的认证。
- 配对 ticket 的过期/取消不会撤销已经发出的 Cookie。

## 9. 获得 Cookie 之后：根页面、应用 API 与 WebSocket

### 9.1 根页面 `GET /`（含 `HEAD`）

`/` 注册为 `auth: 'anonymous'`，但 `readRoot` 内部再认证（`dsh-client-remote-connection/src/index.ts:168-219`）：

- 未认证：返回 **401** 的匿名登录文档（`text/html; charset=utf-8`、`cache-control: no-store`、`referrer-policy: no-referrer`、`x-content-type-options: nosniff`、`content-security-policy: default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; base-uri 'self'; frame-ancestors 'none'`、`accept-ch` 设备提示）。**不是 302 重定向**；手机看到的就是这个页面。
  - 页面里：`<dsh-device-pairing><noscript>…</noscript></dsh-device-pairing>`、`<script src="./pairing/client.js">`、Token 表单（若 Token 启用）。实测 HTML 12921 字节；`/pairing/client.js` 200，19390 字节。
  - 无任何需认证的 Client 注入/boot 数据；CSP 限制 connect-src self。
  - `HEAD /` 仍 401（无 body）。
- `?login=qr` 且无 `token`：返回同一登录文档但 **HTTP 200**（QR 流程用；`isQrLogin`，`host-route.ts:26-29`）；登录页在 `login=qr` 模式做 QR 交换；不是配对流程。实测未登录 `GET /?login=qr` → 200，含配对元素。
- 带启动 token 的 `GET /?token=…` 由 Token 的 `webserver/request` 拦截做交换（见 §3.3）：有效 → 303 `./` + `dsh-auth-*`；无效 → 401 plain；不落到 Remote 的匿名页。
- 有效 `dsh-remote-*`（或 `dsh-auth-*`）Cookie：`GET /` → **200** 应用 `index.html`（Web app 构建；`readRoot` 用认证得到的 Peer 调 `readResource(index.html)`，每页带该 Peer 的注入）。`HEAD /` → 200。实测。
- 起始页“握手”要求（匿名配对页逻辑，`anonymous/pairing.ts`）：
  1. 用户点 Request → 生成并保留凭据 → `POST pairing/request` → 显示 `code` 与倒计时，定时 `status`。
  2. 收到 `completed` → 立即 `browser.navigate(base.href)`（`base = new URL('.', document.baseURI)`），即导航到干净根地址；由浏览器自动携带 HttpOnly Cookie，无需 JS 读 Cookie。
  3. 本地倒计时到 `expiresInMs`：先 `HEAD <clean root>`（`operation:'check'`，credentials same-origin、cache no-store、redirect error）。`200` → 说明其实已登录 → navigate；`401` → 再确认取消旧请求 → 显示 expired/可重新申请；其它/失败按重试预算。**仅当 HEAD 200 才进入应用**（实测 HEAD `/` 有效 Cookie = 200，无效 = 401）。
  4. 页面不会把 Cookie 写进 JS/日志；跨标签页由浏览器 Cookie 共享。
- 反向代理/路径前缀：`base` 相对 `document.baseURI`，`./pairing/...` 随页面路径；根地址带前缀时导航也相对。探针仅测根路径。

### 9.2 应用 HTTP API

- `/api` prefix 路由为 `auth: 'required'`（`dsh-client-connection/src/index.ts:120-135`），由 Host/Origin 栅栏 + Connection 认证（Token 或 Remote provider）保护；无有效 Cookie → **401 plain `unauthorized`**；栅栏失败 → **403 plain `forbidden`**。
- `POST /api/<namespace>/<method>` 走 Typert Gateway 的 JSON RPC envelope（`client-request` / `server-response` 见 §7.2）；`Content-Type: application/json` 必需，否则 415；JSON 非对象/缺字段 → 200 `result.ok=false` 或 400（解析失败）。应用本身还挂了很多一般 RPC/Fetch 端点，协议细节不在本文范围；关键结论是：**配对 Cookie 是完整的 owner 会话**，与 Token 登录在应用 API 面前等价。
- `remoteConnection/pairingRequests`、`decidePairing` 只是在 `/api` 之上的两个登记端点，用于自动化验证。
- 应用静态资源/登录页之外的页面、boot 数据都只在认证后由 Web app 提供。

### 9.3 WebSocket `/api/remote.mux`

- 唯一 WebSocket 路由：`REMOTE_STREAM_MUX_PATH = '/api/remote.mux'`（`dsh-api-gateway/src/stream-protocol.ts:8`），通过 `webServer.registerUpgrade({path, auth:'required'})` 注册（`dsh-api-gateway/src/index.ts:262-301`）。
- 握手就是标准 HTTP Upgrade：`GET /api/remote.mux` + `Connection: Upgrade`、`Upgrade: websocket`、`Sec-WebSocket-Version: 13`、`Sec-WebSocket-Key`；浏览器同源页面自动带 `Origin: http://<host>:<port>` 和 `Cookie: dsh-remote-…`。
- WebServer 在 upgrade 前做与 HTTP 相同的 `authorize`：Host/Origin 栅栏 → 认证 → 无 Cookie 返回 `HTTP/1.1 401 Unauthorized … unauthorized`；栅栏失败 `403 Forbidden … forbidden`；认证通过进入 `webserver/upgrade` 瀑布。
- Remote 的 upgrade hook（`remote-sessions.ts:184-196`）确认该 peer 属于 Remote login，并重新 `verify(request)` 指纹一致，登记 socket；否则 destroy。Token 登录的 WS 由 Token 的 upgrade hook 处理。
- 实测：带配对 Cookie + 同源 Origin → **101 Switching Protocols**，`Upgrade: websocket`、`Connection: Upgrade`、`Sec-WebSocket-Accept` 存在；无 Cookie → 401 `unauthorized`；异源 Origin → 403 `forbidden`；无 Origin + 有效 Cookie → 101（非浏览器客户端可省 Origin，但 Host 栅栏仍生效）。
- WebSocket 上承载 Typert Gateway 的多路复用逻辑流（`ws` server、心跳 ping、`deflate` 等默认值：`websocketHeartbeatIntervalMs` 2000、`websocketCompression` deflate）。本探针只验证 HTTP Upgrade 认证与 101，不解析后续多路复用帧；应用页面加载后会自己利用该连接获取实时数据。
- 起始页本身不需要 WS；但登录后的应用建立 WS 必须同源带 Cookie。

### 9.4 ArkWeb / Chromium WebView 接入要点（客户端建议，非 DSH 源码结论）

DSH 配对只使用标准 HTTP、`HttpOnly` Cookie、同源 `fetch` 与 WebSocket Upgrade：没有原生 SDK、自定义 scheme 或 JS bridge 要求。对 ArkWeb（Chromium 内核）这类 WebView，建议：

1. **加载的 origin 必须与配对 authority 完全一致。** 直接加载 `http://<LAN-IP>:<port>/`。不要用 `localhost` / `127.0.0.1` / 主机名别名替代：Remote Cookie 名与 payload.authority 都绑定 origin，换 authority 就 401，需要重新配对。局域网 IP 的字面量是 Host 栅栏自动接受的（`--host` 为该 IP 时）。
2. **让官方匿名页面自己完成配对。** 未登录的 `GET /` 是 401 登录页；用户点「Request pairing」后页面用同源 `fetch` POST 到 `./pairing/request` / `./pairing/status`，`Set-Cookie` 由 WebView 的 Cookie 存储接受；`completed` 后页面导航到干净根地址，应用 SPA 加载。不要由原生层伪造 Cookie 或绕过配对接口。
3. **允许明文 HTTP 访问该 LAN origin。** 这是宿主 App 的平台网络策略（Android cleartext / HarmonyOS 网络安全配置），不是 DSH 协议要求；若宿主只允许 HTTPS，请用 `--tls-cert/--tls-key` 或可信 HTTPS 反代并相应配置 `--public-url` / `--trusted-host`。明文 HTTP 下的 Cookie 无 `Secure`，由 WebView 正常保存与发送。
4. **`HttpOnly` 不在 `document.cookie` 中。** 页面 JS 本来也无需读取；调试/原生层如需 cookie，应使用 WebView CookieManager，且不要把值写日志。同一 WebView 的页面共享 cookie store。
5. **若原生层自己发起 HTTP / WebSocket（不经过页面）：** 从 WebView CookieManager 取 `dsh-remote-<hash>` 的 `name=value`，请求加 `Cookie: name=value`；HTTP 请求的 `Host` 必须是该 origin（非浏览器可省略 `Origin`），发 POST 时带 `Content-Type: application/json`；WebSocket 握手需带 `Cookie` 与 `Origin: http://<LAN-IP>:<port>`。更稳妥的做法是让官方页面 JS 去建立 `/api/remote.mux`，WebView 会自动带 Cookie/Origin。
6. **不要重写/剥离 Host、Origin、Cookie 或 `Set-Cookie`。** 用 `shouldInterceptRequest`/代理中间层转发时务必保留这些头；否则 Host 栅栏、authority 绑定或会话保存会失败。若前端通过反代挂路径前缀，应使用 `--public-url` 与 `--trusted-host` 让外部 authority 被官方信任，并保持外部 Host 原样。
7. **UI 状态只依赖官方返回值。** 申请端页面显示 ticket 的 `code`（4+4 分组），到期倒计时来自 `expiresInMs`，轮询间隔来自 `pollIntervalMs`（默认 2000 ms）；owner 设置页显示同一 `code` 与 `sourceIp`，用 Approve/Deny 决策。自动化测试可调用 owner RPC（§7.2），或在 WebView 内使用官方元素 id（`#auth-pair-request`、`#auth-pair-code`、`#auth-pair-cancel` 等，随版本可能变动）。
8. **设备标签与 IP。** `sourceIp` 是 WebView 流量的出口 IP（同一 LAN 时即设备 LAN IP；经代理/NAT 时是出口），`deviceKind/platform` 从 UA/Client Hints 读取，仅用于设备目录展示，不影响认证。不要把 `sourceIp` 当作身份。

## 10. 默认值与时序 / 重试（`Config`）

`dsh-client-remote-connection/src/index.ts:73-89` 的 schema 默认值：

| 配置键 | 默认 | 含义 / 约束 |
|---|---:|---|
| `cookieMaxAgeDays` | 30 | Remote Cookie 绝对寿命（天），最小 1；影响 Max-Age/Expires/payload |
| `pairing.requestTtlMs` | 300000 | ticket 生命周期（ms），含未取走的已批准单；必须 > `pairing.pollIntervalMs` |
| `pairing.maxRequests` | 32 | 保留请求总数上限（pending + 未过期的终态） |
| `pairing.requestIntervalMs` | 1000 | 进程级最小创建间隔 |
| `pairing.pollIntervalMs` | 2000 | 申请端最小轮询间隔、初始 `nextPollAt`、owner 设置页刷新间隔、重试初始延迟 |
| `pairing.requestTimeoutMs` | 10000 | 匿名页单次 HTTP 尝试（含读完响应体）超时 |
| `pairing.maxRetries` | 3 | 网络/超时/429/5xx 的额外重试次数 |
| `pairing.retryMaxDelayMs` | 10000 | 指数退避封顶（≥ pollIntervalMs） |
| `ticketLifetimeMs` | 120000 | QR/登录邀请寿命（非配对） |
| `pollIntervalMs`（顶层） | 1000 | 设置面板 QR 状态读取间隔（非配对） |
| `browserLogout` | `revoke` | 设备登出模式 |
| `logoutCloseTimeoutMs` | 3000 | 登出等待 WS 关闭时间 |

**申请端重试策略**（`anonymous/pairing.ts:161-170`、`read`；README 75）：

- `GET?` 无；只有 `request`/`status`/`cancel` 的 POST 以及 `check` 的 HEAD。
- 单次尝试完整超时 10 s（含 body 读取）。网络失败、无响应/不可解析、429、5xx → 自动重试；`failures` 从 0 起，延迟 `min(10000, 2000 * 2^failures)` = 2 s、4 s、8 s，最多 3 次额外尝试；成功读 status 后预算重置。
- 其它 4xx（403/400/等）立即停止，不重试。
- 创建结果未知时用同一 `{id,secret}` 重发 `request`（幂等找回 ticket）；取消结果未知时先重发 `request` 再取消，不能直接开始新凭据（可能旧请求仍存活）；已确认取消/拒绝/过期后才生成新凭据。
- 429 可能是 `slow-down`（等 pollInterval 后重试即可）或 `busy`（创建限流，页面向用户提示稍后）；页面把 429 当作可重试的临时状态处理，重试耗尽时提示。
- 收到 `expired`：先 `HEAD /` 检查是否其实已登录（200→导航）；401→确认取消旧请求→过期状态→可重新申请。
- 本地倒计时：`expiresInMs` 为 Host 返回的剩余毫秒，页面用 `performance.now() + expiresInMs` 设 deadline；每秒倒计时 `M:SS`；到点触发 check。

**owner 设置页**：`pairingRequests` 的资源轮询用返回的 `pollIntervalMs`（2000）；状态卡片 QR 用 `ticketLifetimeMs`（120 s）与顶层 `pollIntervalMs`（1000），与配对互不影响。

## 11. 错误 / 状态码速查

### 11.1 HTTP 状态码

| 状态 | body | 触发 |
|---|---|---|
| `200` | ticket / `{status:...}` / `{status:"completed"}` + Set-Cookie / RPC envelope | 成功；pairing 的 pending/denied/cancelled/expired 也是 200 |
| `303` | 无 body，`Location: ./` | 启动 token 交换成功（仅 `GET /?token=…`） |
| `400` | `{"status":"invalid"}` | 非 JSON content-type、JSON 解析失败、字段不符/多字段/短 secret（配对端点）；`POST /?login=qr` 的坏 token 也是 400 |
| `401` | HTML 登录页 | `GET /` 未认证（`HEAD` 401 无 body） |
| `401` | `unauthorized` plain | 需要认证的 `/api` / WebSocket 无有效 Cookie（含被撤销/过期/authority 不符）。`GET /?token=` 无效时为 401 plain |
| `403` | `forbidden` plain | Host/Origin/Fetch-Metadata 栅栏拒绝（HTTP 与 WS）；`handleLogin` 的 QR token 交换 authority 不符等 |
| `404` | 空 / `not found` | 未知普通路由；未知 RPC 端点（plain `not found`） |
| `405` | `{"status":"invalid"}` + `Allow: POST` | 非 POST 的 pairing 端点 |
| `413` | `{"status":"invalid"}` + `Connection: close` | pairing body 超过 1024 字节（声明或实际） |
| `415` | `content type must be application/json` | `/api` RPC 非 JSON content-type（Connection 传输层） |
| `429` | `{"status":"busy"}` / `{"status":"slow-down"}` | 创建限流/池满/id 冲突；轮询早于 `nextPollAt`（completed 后立即轮询同样 slow-down） |
| `500` | `handler failure: …` | RPC handler 自身失败（非业务错误）；一般不会出现，Gateway 包 catch |
| `503` | `{"status":"unavailable"}` / `authentication unavailable` | 服务停止中/签名失败等；`webserver` 认证可用性失败时也有 plain 503 |

### 11.2 配对 `status` 值与 HTTP

见 §6.2 表。注意 `slow-down` 和 `unavailable` 虽在 `PairingStatus` union 中，但 HTTP 分别 **429/503**，不是 200；`PairingPoll` 类型不含 `unavailable` 之外差异。

### 11.3 owner RPC 的 `result.ok=false` 错误码（HTTP 仍 200）

| 错误码 | 触发实测 |
|---|---|
| `gateway/input-invalid` | `decision:"maybe"`（严格枚举/类型校验） |
| `gateway/arguments-invalid` | 缺 `decision`、多传 `signal`、args 键不匹配 |
| `gateway/bad-request` | envelope 的 `method` 与 URL 端点不一致；`rpcId` 非 string 等（非法 envelope 返回 `rpcId:"invalid-request"`） |
| `gateway/invocation-unavailable` / `gateway/service-unavailable` 等 | 端点未注册/服务未激活（源码） |

## 12. 实测记录

### 12.1 命令与结果

```powershell
cd tools\probe
node probe.mjs --host 2.0.1.3 --port 3080 --with-expiry
```

- 最终报告：[`tools/probe/evidence/last-run.json`](../tools/probe/evidence/last-run.json)
- 结果：**24/24 项通过**，总耗时 **318.1 秒**（含 300 s TTL 等待，实测 `waitedMs: 301527`；不计 expiry 的快速运行约 16.6 s，23/23）。
- 环境：Node v24.15.0 / win32 x64；服务 origin `http://2.0.1.3:3080`；`mode:"launched"`, `isolatedHome:true`, `fallbackPort:false`, launcher 由 `DSH_NODE_EXECUTABLE` 解析。
- 生成的日志与运行时 `DSH_HOME` 在退出时已删除；报告中没有 token/secret/code/cookie 值。
- 另：`node browser-smoke.mjs`（真实 Edge headless UI 冒烟，7/7，7.7 s，独立隔离实例 `127.0.0.1:3081`，见 §12.4）；`node serve.mjs start --host 2.0.1.3 --port 3080` + `node owner-cli.mjs --owner-url-file <file> list/approve`（长期测试实例 + owner 命令行，见 README）。

### 12.2 关键实测证据（脱敏）

| 观察 | 实测值 |
|---|---|
| 启动输出 | `dsh web: http://2.0.1.3:3080/?token=<redacted>` |
| 未认证 `GET /` | 401，HTML 12921 B，含 `<dsh-device-pairing>`、`./pairing/client.js`；`/pairing/client.js` 200（19390 B） |
| 未认证 `GET /?login=qr` | 200，同一登录文档 |
| `Host: evil.example:3080` → `/` | 403 `forbidden` |
| 异源/`null`/错端口 Origin、`Sec-Fetch-Site: cross-site` | 403 `forbidden` |
| 启动 token 交换 | 303 `./` + `dsh-auth-<hash>` Cookie（`Max-Age=2592000; Path=/; Expires=…; HttpOnly; SameSite=Strict`）；根 `200`；坏 token `401` 无 Cookie |
| owner `pairingRequests`（空） | 200 `{requests:[], pollIntervalMs:2000}`；无 Cookie 401，异源 403 |
| 输入校验 | GET→405 `Allow: POST`；坏 JSON/`text/plain`/多字段/短 secret→400；>1024 B→413 + `connection: close` |
| 未知凭据 status/cancel | 200 `{"status":"expired"}`，无 Set-Cookie |
| 申请 ticket | id=UUIDv4、secret=43 位；code 8 位匹配字母表；authority=`http://2.0.1.3:3080`；`pollIntervalMs=2000`；`expiresInMs≈300000`；`sourceIp=2.0.1.3`（伪 XFF 无效） |
| 立即 status | 429 `{"status":"slow-down"}`，无 Cookie |
| 新 id 1 s 内 | 429 `{"status":"busy"}`；同 id+secret 重复=200 同 code 不续期；同 id 不同 secret=429 busy |
| 错 secret / 换 127.0.0.1 Host 轮询 | 200 `{"status":"expired"}` |
| owner 列表（A） | 恰好 1 行；键 `authority,code,expiresInMs,id,sourceIp`；与 ticket 的 code/sourceIp/authority 相同；不含 secret |
| `decidePairing allow` | `result.value="approved"`；再 decide `deny` 仍 `"approved"`；列表清空 |
| 等 2 s 后 status | 200 `{"status":"completed"}`；**1 条** Set-Cookie；Cookie 名=`dsh-remote-`+b64url(sha256(origin))；属性 `Max-Age=2592000; Path=/; Expires=…; HttpOnly; SameSite=Strict`（无 Secure）；v2，payload `{version:2,authority,issuedAt,expiresAt,deviceId,deviceKind}`，寿命 30 天，签名段 43 字符 |
| 根页/HEAD/RPC | Cookie → `GET /` 200（`<title>DeepSeek Harness</title>`，51442 B）、`HEAD /` 200；无 Cookie 401；换 127.0.0.1 Host+Origin 401；Remote Cookie 调 pairingRequests 200 |
| WebSocket | Cookie+同源 Origin → 101 且有 `Sec-WebSocket-Accept`；无 Cookie → 401 `unauthorized`；异源 Origin → 403 `forbidden` |
| 完成后重发 | 立即 status→429 slow-down；`cancel`→200 completed + 同一 Cookie；再等 2 s status→200 completed + 同一 Cookie |
| RPC 参数校验 | 坏 decision→`gateway/input-invalid`；缺 decision/多传 signal→`gateway/arguments-invalid`；未知 id→`"unavailable"`；未知端点→404 |
| 拒绝 B | 列表可见→deny→`"denied"`；再 allow 仍 denied；列表清空；等 2 s status→`denied` 无 Cookie；cancel 后仍 denied 无 Cookie；错 authority 轮询 expired |
| 取消 C | cancel→`cancelled`；再次 cancel→`cancelled`；decide→`unavailable`；列表空；等 2 s status→`cancelled` 无 Cookie |
| 批准后撤回 D | allow→`approved`；未取走前 cancel→`cancelled`；decide→`unavailable`；status 后仍 cancelled 无 Cookie |
| 续期 E | 带 v2 Cookie 完成新配对 → v3；`loginKey` 43 位、`loginAt`=原 v2 `issuedAt`、`deviceId` 相同、`expiresAt` 延后 30 天；v2/v3 都能 `GET /` 200 |
| TTL 到期（--with-expiry） | 创建后 301.5 s：status→`expired` 无 Cookie；owner 列表无该行；decide→`unavailable`；cancel→`expired`；同凭据重新 request→200、code 改变、TTL≈300000 |
| 真实浏览器 UI（§12.4） | Edge 159.0.4402.55 headless：匿名页显示 Request pairing 按钮/隐藏 code/Token 表单；点击后显示唯一的 8 位 4+4 code，与 owner RPC pending 行 `code` 完全一致；owner RPC `allow` 后浏览器下一轮轮询（约 2 s）收到 `Set-Cookie`、干净根地址 200、标题 `DeepSeek Harness`、应用启动；浏览器 cookie jar 里 Remote Cookie `HttpOnly`、`SameSite=Strict`、非 `Secure`、约 30 天、`v2.`；`document.cookie` 读不到；页面内同源 `fetch` 调 owner RPC 返回 200 |

> 说明：以上所有 code/secret/cookie/token 均未写入报告；数字（如 HTML 字节数、时长）为单次运行观察，可能随版本/环境略变。最后的完整机器可读记录以 `last-run.json` 为准。

### 12.3 与预期一致但值得注意的细节

- `pairing/status` 的 `completed` 没有 `code`、`expiresInMs` 等额外字段，只有 `status`；Cookie 只在头里。
- `slow-down` 不推进窗口；取消/完成后要再正常轮询同样等 2 s；`cancel` 可绕过窗口但会把 nextPollAt 推到当前 +2 s。
- 取消可在申请端取走前撤回已批准的申请；但已 `completed` 后 cancel 只会重发同一 Cookie。
- 到期后同 `{id,secret}` 可以重新创建（旧记录被 prune），新 code 通常不同；不要以为同一凭据永久绑定同一 code。
- owner 设置页的列表只显示 pending；已批准但未取走的单也从列表消失，但仍可被取消。
- `failed` 的决策不会从列表移除（unknown outcome）；重试/刷新后看到实际状态。

### 12.4 真实浏览器 UI 冒烟（Edge headless / CDP，补充验证）

命令（独立隔离实例，不干扰 3080）：

```powershell
cd tools\probe
node browser-smoke.mjs
```

结果：**7/7 项通过**，7.7 秒；报告 [`evidence/browser-ui-smoke.json`](../tools/probe/evidence/browser-ui-smoke.json)。环境：Edge **159.0.4402.55** headless（CDP 1.3，`--remote-debugging-port=9222`），官方隔离实例 `http://127.0.0.1:3081`（host 默认 loopback；本机 Edge 网络路径访问 LAN IP 2.0.1.3 得到主机代理的 502，故 UI 用 loopback；页面逻辑是 authority 相对，与 LAN 实测互补）。批准仍由同一个官方 owner RPC 完成，浏览器页面对应的真实用户操作是点击 **Request pairing**。

以下为该次运行的实际观察（脱敏）：

1. **匿名登录页**：`GET /` 401 返回的文档在真实 Edge 渲染；标题（zh-CN locale）为「连接到此 Host」；DOM 存在 `#auth-pair-request`（Request pairing 按钮）、`#auth-pair-code`（初始 `hidden`）、`#auth-pair-cancel`、`#token-form`；`document.cookie` 为空。与源码/登录页 HTML 一致。
2. **点击 Request pairing**：页面 JS 生成 UUIDv4 + 43 位 secret，POST `./pairing/request`，随后显示**恰好一个** 8 位配对码，格式 `XXXX XXXX`（4+4），字符全部属于 `23456789ABCDEFGHJKLMNPQRSTUVWXYZ`。`#auth-pair-code` 变为可见。
3. **核对**：owner 启动 token 换 owner Cookie（内存）→ `remoteConnection/pairingRequests` 恰好返回 1 个 pending 行；其 `code` 与浏览器页面显示的 code **完全相同**（规范化空格后比较），`authority=http://127.0.0.1:3081`；row 不含 secret → `decidePairing {decision:"allow"}` 返回 `"approved"`。
4. **浏览器自己完成取 Cookie 与导航**：无需 JS 手动设置 Cookie；下一轮轮询（页面每 2 s）收到 `Set-Cookie`；页面 `location.href` 变为干净根地址 `http://127.0.0.1:3081/`（URL 无 token/参数），`document.title` 为 `DeepSeek Harness`，登录页控件消失、应用正文已渲染（327 字符）。`document.cookie` 仍为空（Remote Cookie 是 HttpOnly，JS 不可见）。
5. **浏览器 Cookie jar（CDP `Network.getAllCookies`）**：存在一个 `dsh-remote-*` Cookie；name 长度 54（`dsh-remote-` 11 + 43）；`domain=127.0.0.1`、`path=/`、`httpOnly=true`、`sameSite=Strict`、`secure=false`（明文 HTTP）、非 session、`expiresInDays≈30`、value 以 `v2.` 开头；浏览器内没有 `dsh-auth-*`（owner 会话由 Node 侧用启动 token 换取，未给浏览器）。与 §8 协议实测一致。
6. **页面内 owner RPC**：在页面上下文 `fetch('/api/remoteConnection/pairingRequests', {method:'POST', ...})`（不手动带 Cookie）返回 HTTP 200 且 `result.ok=true`；证明浏览器自动把 HttpOnly Cookie 带到 `/api`，页面已成为 owner。

未覆盖：owner 设置页本身（Settings → Remote connection 的 React 卡片）未在真实浏览器点击；其数据来源（`pairingRequests` 的行/`pollIntervalMs`）与批准路径（`decidePairing`）已由 RPC + 源码 + 本冒烟共同验证。ArkWeb 真机/模拟器网络未测试（见 §9.4 与 §1.3）。

## 13. 源码索引（安装版本 0.3.0-rc.3）

根：`C:\Users\sun\AppData\Local\Programs\DeepSeek Harness\resources\app.asar\dsh\node_modules\@deepseek-ai\`

| 主题 | 文件:行 |
|---|---|
| 配对路由注册、方法/ct/authority/body/响应/413/Set-Cookie 交接 | `dsh-client-remote-connection/src/pairing-routes.ts:13-170` |
| `PairingRequests`：create/list/decide/poll/deliver/prune、限流、code、secret 比较 | `dsh-client-remote-connection/src/pairing-requests.ts:9-217` |
| 工单/状态/决策类型 | `dsh-client-remote-connection/src/pairing-types.ts:9-44` |
| 默认配置、owner RPC、requireOwner、根页面 readRoot、deployment 判定 | `dsh-client-remote-connection/src/index.ts:35-89, 194-219, 238-336` |
| Cookie 签名/验证、v1/v2/v3 payload、`dsh-remote-*` 命名、authority | `dsh-client-remote-connection/src/remote-auth.ts:57-65, 146-158, 216-294` |
| `issueCookie`、会话 Peer、WS upgrade 登记、撤销关闭 | `dsh-client-remote-connection/src/remote-sessions.ts:60-231` |
| 匿名页面状态机、UUID/secret 生成、轮询/重试/过期检查/导航 | `dsh-client-remote-connection/src/anonymous/pairing.ts:44-333`；`anonymous/element.ts`；`anonymous-assets.ts` |
| 登录页 HTML/CSP/配对元素 | `dsh-client-remote-connection/src/login-page.ts`；`host-route.ts:1-119`（QR 流程） |
| 设置页配对列表/批准/刷新与文案 | `dsh-client-remote-connection/src/client/PairingRequests.tsx`、`pairing-approval.ts`、`pairing-resource.ts`、`client/pairing-locales.ts` |
| README 的配对/认证描述（官方） | `dsh-client-remote-connection/README.md:37-91` |
| Host/Origin/Fetch-Metadata 栅栏 | `dsh-client-connection/src/api-request-trust.ts:24-176` |
| `/api` 路由与认证策略；`webserver/authorize` 监听 | `dsh-client-connection/src/index.ts:108-140`；`rpc-host.ts:87-95` |
| RPC HTTP envelope、方法匹配、响应 | `dsh-client-connection/src/rpc-host.ts:237-326`；`rpc-schema.ts`；`api-path.ts` |
| WebServer 路由/upgrade 授权与 401/403/503 | `dsh-host-webserver/src/index.ts:608-794` |
| Typert Gateway 分发、args 校验、`remoteConnection/*` 端点 | `dsh-api-gateway/src/index.ts:262-301, 357-364, 770-853, 1238-1260`；`stream-protocol.ts:8` |
| 启动 token 交换、`dsh-auth-*`（HTTP 用 `url.host` hash）、`/connect` | `dsh-host-authentication-token/src/browser-auth.ts:151-161, 189-191, 247-260, 406-520`；`index.ts:96-202` |
| Web CLI flags、`--host` 拒绝通配、打印入口 URL | `dsh-web-app/src/startup.ts:59-124`；`dsh-web-app/src/index.ts:196-264` |
| 生成 Typert 代码：`remoteConnection/pairingRequests`、`decidePairing` 元数据 | `dsh-client-remote-connection/lib/typert.host.js:104-216` |

> 行号基于 0.3.0-rc.3 安装包；升级后请重新核对。ASAR 内源码用 `read` 工具直接读取（未解包），实时探针只通过官方 HTTP/WS 接口访问。

## 14. 安全模型与注意事项

- **批准 = 完整 owner**（等同本机登录）：不是只读/远程控制子权限；获批浏览器可调用所有 owner RPC（包括 `decidePairing`、设备登出等）。UI 明确提示这一点；本文的 `PairingRequests` 权限提示原文见 `pairing-locales.ts:5`。
- 展示码不是凭据：8 位 code 约 40 bit，只用于核对；真正的认证材料是 256-bit `secret` + 256-bit 启动 token + HMAC 签名的 Cookie。仅知道 code 不能查询/取消/批准；但 code 在申请端与 owner 列表中都可见（设计如此），不要把它当秘密。
- owner 批准前应核对两端 code 及 `sourceIp`；`sourceIp` 可能是代理/共享出口 IP，不能作为身份证明；`authority` 才是登录绑定。`sourceIp` 忽略转发头，不能由申请人伪造。
- 配对申请/状态/取消是匿名接口，但受 Host/Origin/Fetch-Metadata 栅栏；HTTP 明文时这些头不是加密保护。**局域网 HTTP 会明文传输启动 token、Cookie、配对 secret/code**；只应在可信网络或将端口限制给主机/可信代理，生产环境用 TLS（`--tls-cert/--tls-key`）或 HTTPS 反代 + `--public-url`/`--trusted-host`。
- `dsh web` 的 `--host 0.0.0.0` 被明确拒绝，避免把远程 RCE 面暴露到所有接口；绑定具体 LAN IP 也要限制防火墙范围。
- Cookie 是 bearer：`HttpOnly` 防 JS 读取但不防 XSS 发请求；`SameSite=Strict` 降低跨站携带；Host 栅栏防 DNS rebinding。不要日志/截图/提交 Cookie 或启动 token。探针/报告均不保存秘密。
- 启动 token 在进程重启前可反复换取 owner Cookie；不要把 `dsh web` 启动日志当普通日志分享（探针已自动脱敏）。`--no-open` 仍打印含 token URL，适合自动化；终端共享时注意。
- 配对码/状态/到期等是**进程本地**；重启会清空 pending，但已发 Cookie 仍在有效期内（签名密钥持久化）。伪造 Cookie 需签名密钥；探针不伪造、不逆向密钥。
- 没有速率限制按 IP 的维度：创建限流是全局 1 次/秒、池 32；轮询限流按 ticket；owner 决策无限流（owner 自担）。不要将其当成抗 DoS 机制。
- 设备撤销/登出依赖 Device Hub；仅清除浏览器 Cookie 不会撤销服务端记录。默认 `browserLogout=revoke` 可撤销并关闭已有连接；HS/HTTPS 隔离只是 authority 字符串不同，不共享 Cookie。
- 本次实测在 2026-12-17 完成，针对 0.3.0-rc.3；不同版本字段/默认值可能变化，复用前先看对应安装源码（`docs/protocol.md` 中的行号仅对应 rc.3）。

## 附录 A：用 curl 手工复现（占位符勿写进仓库）

```bash
BASE=http://2.0.1.3:3080
# 1) 生成 UUID 与 43 位 secret（Node 一行）
CRED=$(node -e "const {randomUUID,randomBytes}=require('node:crypto');console.log(JSON.stringify({id:randomUUID(),secret:randomBytes(32).toString('base64url')}))")
ID=$(node -e "console.log(JSON.parse(process.argv[1]).id)" "$CRED"); SEC=$(node -e "console.log(JSON.parse(process.argv[1]).secret)" "$CRED")

# 2) 申请（Host 头会由 URL 自动给出：2.0.1.3:3080；curl 不会带 Origin/Sec-Fetch-Site，仍通过 Host 栅栏）
curl -i -s -X POST "$BASE/pairing/request" -H 'content-type: application/json' --data "$CRED"
# 3) 轮询（<2s 会 429 slow-down；等 2s；批准前为 pending）
curl -i -s -X POST "$BASE/pairing/status" -H 'content-type: application/json' --data "$CRED"
# 4) owner 浏览器里打开 dsh web 启动日志中的 URL 并批准后，轮询拿到 Set-Cookie：
curl -i -s -X POST "$BASE/pairing/status" -H 'content-type: application/json' --data "$CRED" -c cookies.txt
# 5) 用 Cookie 访问根页（200 应用）：
curl -i -s -b cookies.txt "$BASE/"
# 6) 取消：
curl -i -s -X POST "$BASE/pairing/cancel" -H 'content-type: application/json' --data "$CRED"
```

owner RPC（用 owner Cookie；`OWNER_COOKIE` 从 `dsh-auth-*` 或 `dsh-remote-*` 的 `name=value` 部分取，勿记录）：

```bash
curl -i -s -X POST "$BASE/api/remoteConnection/pairingRequests" \
  -H 'content-type: application/json' -H 'origin: http://2.0.1.3:3080' \
  -H "cookie: $OWNER_COOKIE" \
  --data '{"type":"client-request","rpcId":"1","method":"remoteConnection/pairingRequests","payload":{"args":{}}}'
```

自动完成整个流程（含真实批准、Cookie、WebSocket、TTL）请直接用：

```powershell
node tools/probe/probe.mjs --host 2.0.1.3 --port 3080 --with-expiry
```

## 附录 B：配对码字母表

`23456789ABCDEFGHJKLMNPQRSTUVWXYZ`（32 字符；不含 `0 O 1 I`；共 8 位 ≈ 40 bit）。展示格式：前 4 位 + 空格 + 后 4 位（例如形如 `ABCD 2345`，实际由 Host 随机生成）。申请端与 owner 设置页显示同一个 `code`。

## 附录 C：本次交付文件

- 协议文档（本文件）：[`docs/protocol.md`](protocol.md)
- 探针说明：[`tools/probe/README.md`](../tools/probe/README.md)
- 探针：[`tools/probe/probe.mjs`](../tools/probe/probe.mjs)、[`lib/server.mjs`](../tools/probe/lib/server.mjs)、[`lib/http.mjs`](../tools/probe/lib/http.mjs)、[`lib/pairing.mjs`](../tools/probe/lib/pairing.mjs)
- 真实浏览器 UI 冒烟：[`tools/probe/browser-smoke.mjs`](../tools/probe/browser-smoke.mjs) + [`evidence/browser-ui-smoke.json`](../tools/probe/evidence/browser-ui-smoke.json)（7/7，Edge 159 headless）
- 长期测试实例助手：[`tools/probe/serve.mjs`](../tools/probe/serve.mjs)（`start/status/url/stop`，独立 runtime + `owner-url.txt` 安全管理）
- owner 命令行：[`tools/probe/owner-cli.mjs`](../tools/probe/owner-cli.mjs)（`list` / `approve` / `deny`，官方 RPC；不打印/不落盘 token/cookie）
- 脱敏实测报告：[`tools/probe/evidence/last-run.json`](../tools/probe/evidence/last-run.json)
