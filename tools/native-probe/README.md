# tools/native-probe — DSH Remote P0-02 wire probe

零第三方依赖的 Node 24 探针，针对**隔离的官方 DeepSeek Harness 0.3.0-rc.3**（`dsh --profile web`）实测 P0-02 的通知/HTTP 合同与 P0-05 的 `/api/remote.mux` 多路复用流，并把脱敏后的真实线上样本写入 [`artifacts/native/P0-02/wire/`](../../artifacts/native/P0-02/wire/)。

只使用 Node 内置模块（`node:http`、`node:https`、`node:net`、`node:crypto`、`node:zlib`、`node:child_process` 等）。**没有 npm install，没有第三方 `ws` 包**。HTTP 与 WebSocket 都是手写的最小客户端，以便完全控制 Cookie / Origin / 扩展协商头。

最后一次验证（本仓库落盘证据）：

| 项 | 值 |
|---|---|
| 运行时间 (UTC+8) | 2026-12-17 21:56:29.910 → 21:57:07.170（`2026-12-17T13:56:29.910Z` → `13:57:07.170Z`） |
| 实例 | 主实例 `2.0.1.3:3083`（请求 3082 被占，自动回退）；隔离实例 `2.0.1.3:3084` |
| 结果 | `status: "passed"`, `exitCode: 0`, **82 checks: 76 pass / 0 fail / 6 info** |
| 退出后 | 两个实例均已停止，3083/3084 不再监听；`owner-url-*.txt` 已删除 |
| 证据 | [`artifacts/native/P0-02/wire/run-summary.json`](../../artifacts/native/P0-02/wire/run-summary.json) 记录 checks、sha256、运行元数据 |

> 2026-12-17 21:54 的中间运行曾有一项 `ws-deflate-negotiation` 失败（`Z_BUF_ERROR`，探针自己的 inflate 姿势不对，不是服务端问题）。修复见 `lib/ws.mjs`：Node 的 `inflateRawSync` 需要 `{ finishFlush: zlib.constants.Z_SYNC_FLUSH }`（只有 appended tail 不够）。21:56 的最终运行已全绿。**不要把中间失败版本当作最终结论。**

## 快速开始（复现）

在仓库根目录 PowerShell：

```powershell
# 默认：host 2.0.1.3，请求端口 3082（被占则自动找下一个空闲端口，实测落到 3083），
# 隔离实例自动取下一个空闲端口（3084）；独立 runtime %TEMP%\dsh-native-probe；
# 证据写入 artifacts/native/P0-02/wire/。
node tools/native-probe/probe.mjs

# 显式参数（等价）：
node tools/native-probe/probe.mjs --host 2.0.1.3 --port 3082 `
  --runtime "$env:TEMP\dsh-native-probe" --out artifacts/native/P0-02/wire

# 如果探针被强杀 / 需要手动收尾：只杀本探针记录的 PID（先校验命令行含 dsh-desktop-host 与 --port）
node tools/native-probe/stop.mjs
node tools/native-probe/stop.mjs --runtime "$env:TEMP\dsh-native-probe" --port 3083
```

- 需要：Node ≥ 24（实测 v24.15.0）；官方 Windows Desktop 安装 0.3.0-rc.3，默认位于
  `C:\Users\sun\AppData\Local\Programs\DeepSeek Harness`（`DeepSeek Harness.exe` + `resources\app.asar`；
  启动入口是 asar 内的 `dsh-desktop-host/lib/cli.js`）。
- 全量运行约 37 秒（含 >10 秒空闲心跳存活测试）。
- 默认 `--fresh`：启动前清空**本探针专用**的 `--runtime` 目录（仅当其中记录的实例都不再存活；否则拒绝清空并退出）。
  传 `--no-fresh` 保留上次 runtime（仍会按端口新写日志/实例记录）。
- `--out` 默认是仓库内 `artifacts/native/P0-02/wire`；路径固定，不写别的目录。

### 退出码

| 退出码 | 含义 |
|---|---|
| `0` | 所有 `pass` 检查通过（`info` 不计失败），且所有证据文件写入成功、无泄漏拦截 |
| `1` | 任一 `pass` 检查失败，或探针异常中止，或证据写入/泄漏检查失败（原因在 `run-summary.json.failure` 与 `checks`） |

`run-summary.json` 里的 `checks` 是唯一权威结果表；`summary.highlights` 把 lead 关心的五个问题直接汇总。

### 参数

| 参数 | 默认 | 说明 |
|---|---|---|
| `--host` | `2.0.1.3` | 监听/访问用的 LAN IP（Host 栅栏绑定地址） |
| `--port` | `3082` | 主实例请求端口；被占用/被排除时自动向后找空闲端口（记录 `meta.requestedPort/mainPort/portFallback`） |
| `--runtime` | `%TEMP%\dsh-native-probe` | 隔离 runtime 根；其中 `home/`、`home-isolation/` 是两个独立 `DSH_HOME`，`workspace/` 是唯一测试 cwd |
| `--out` | `<repo>/artifacts/native/P0-02/wire` | 脱敏证据输出目录 |
| `--no-fresh` | 不设置（默认 fresh） | 保留已有 runtime；fresh 时会先检查没有存活的 `instance-*.json` 记录 |

## 文件布局

| 文件 | 作用 |
|---|---|
| [`probe.mjs`](probe.mjs) | 主流程：配对 → HTTP → session → mux 并发/取消 → 协议边界 → 隔离 → 写证据 |
| [`stop.mjs`](stop.mjs) | 只按 runtime 中 `instance-<port>.json` 记录的 PID 停止实例；校验命令行（`dsh-desktop-host` + `--port <port>`）后才 `kill`；清理 owner-url |
| [`lib/http.mjs`](lib/http.mjs) | `node:http/https` 原始请求（显式 `Host`/`Origin`/`Cookie`/`Content-Type`，不跟随重定向） |
| [`lib/ws.mjs`](lib/ws.mjs) | 手写 RFC6455 客户端：`http.request` 的 `upgrade` 事件 + 掩码帧 + ping/pong/close + 分片；可选 permessage-deflate `inflateRawSync`（仅用于协商测试） |
| [`lib/server.mjs`](lib/server.mjs) | 启动两个隔离 `dsh --profile web`（独立 `DSH_HOME`）；token 只进内存与临时 owner-url；日志脱敏；按 PID/命令行停止 |
| [`lib/pairing.mjs`](lib/pairing.mjs) | 官方配对全流程：本端生成 UUID+43 字符 secret → `/pairing/request` → owner 登录（launch token 换 `dsh-auth-*`）→ `remoteConnection/pairingRequests` → `decidePairing allow` → 按 `pollIntervalMs` 轮询 `/pairing/status` 得 `dsh-remote-*` |
| [`lib/evidence.mjs`](lib/evidence.mjs) | 脱敏工具：header/Set-Cookie 元数据、cookie name/解码形状、路径占位替换、**字面量秘密扫描**（`assertNoSecrets`） |

## 实测内容（与 `run-summary.json.checks` 对应）

1. **配对（`pairing-*`）**：POST `/pairing/request` → owner `GET /?token=` 303 + `dsh-auth-*` → owner RPC list/allow → `/pairing/status` 200 `{status:"completed"}` + `Set-Cookie: dsh-remote-*`；校验 cookie name = `dsh-remote-` + base64url(sha256(authority))，payload 含 authority 且为 v2。**全程官方流程，不伪造 Cookie**。
2. **HTTP 边界（`http-*`、`session-list-*`）**：HEAD/GET 鉴权 200/401；无 Cookie 401、异源/null Origin 403、`Sec-Fetch-Site: cross-site` 403、`text/plain` 415、坏 JSON 400、未知 endpoint/namespace/GET/OPTIONS 404、`application/json; charset=utf-8` 接受、`method` 与 endpoint 不一致 200+`gateway/bad-request`、坏 envelope 的 rpcId 回显/`invalid-request`、`payload:{}` → `gateway/internal`、缺字段 → `gateway/input-invalid`；`session/list` 的 `_request` 键、`{}`/`{request:{}}` 的 `gateway/arguments-invalid`。
3. **Session（`session-*`）**：`session/list` 空→`session/create`（cwd=隔离 workspace）→ 再 list；`session/events` 与 `session/page`（含空对话前 3 条 bootstrap 事件）；`session/prompt` 固定测试串（仅隔离会话、隔离 home）；`session/state`、`session/wait`、`session/cancel`（idle）、同一 requestId 重发；`session/list` cursor 被忽略（同 item ids）。
4. **Mux（`ws-*`）**：`/api/remote.mux` 101（校验 `Sec-WebSocket-Accept`；不 offer 扩展时响应无 `sec-websocket-extensions`）；`session/control` baseline；两个 `session/follow` 并发；cancel 一条（静默、无 end/error）后 `session/prompt` 让另一条继续收 event/assistant-stream，`control` 同步收 projection；心跳 ping/pong、>10 秒空闲存活、无 pong 终止；二进制/坏 JSON/重复 open/未知 endpoint/payload 错误/非流方法/流方法走 HTTP/上行超限/`end` 后发 item/自然 `end` 帧；offer `permessage-deflate` 时服务端压缩并成功 inflate。
5. **隔离（`isolation-*`）**：主实例 Cookie 打隔离实例 3084（HEAD `/` 与 `session/list`）→ 401；把同值改成 3084 的 authority hash 名 → 401；篡改值 → 401；主实例上 `Origin: http://2.0.1.3:3084` → 403；`Host: 2.0.1.3:3084` 无 Origin + 主 Cookie → 401；Host 与 Origin 都是 3084 但 Cookie 是主实例的 → 401。
6. **清理（`stop-*` info）**：本进程启动的两个实例被 `instance.stop()` 停止，端口释放，owner-url 文件已删。

## 安全与脱敏边界

- **只启动自己的实例**：只操作本人 `launchDsh()` 启动的两个子进程；运行在 `%TEMP%\dsh-native-probe` 的 `DSH_HOME`，不读写 `%TEMP%\dsh-remote-e2e`、不碰 55064/5555、不碰用户真实 DSH home。
- **不绕过配对**：申请人 secret 由本端生成，owner 通过 launch token 的官方 303 登录，再走 `remoteConnection/pairingRequests` + `decidePairing allow`；`/pairing/status` 拿到真实 `Set-Cookie`。
- **stdout 不打印任何秘密**：只打印 `PASS/FAIL/INFO` 与结构化摘要（端口、状态码、帧类型、大小、错误码）。`token`/cookie/secret/pairing code 只在局部变量与内存中。
- **证据不含秘密**：cookie 只出现 `<present>` / `<absent>` / `<main remote cookie>` / `dsh-remote-<hash>`（名字，非值）；owner-url / `?token=` 不写；配对码不写。`<RUNTIME>`、`<WORKSPACE>`、`<HOME>`、`<HOME_ISOLATION>` 替换本机 temp 路径。
- **写入前自动扫描**：每个证据文件序列化后由 `assertNoSecrets` 检查当前运行的全部秘密字面量与 `?token=` 形状；命中则拒绝写入并把 `run-summary.status` 置 `failed`。
- **临时文件**：`instance-<port>.json`（PID/端口/home，不含秘密）与 `owner-url-<port>.txt`（含 bearer token）只存在于 runtime；正常停止或 `stop.mjs` 后两者都删。脱敏后的 `server-<port>.out/err.log` 会保留（`token=[REDACTED]`）。
- **测试写操作**：只在隔离 home + `%TEMP%\dsh-native-probe\workspace` 的一个测试会话里做 `session/create`、`session/prompt`（固定文本 `DSH-NATIVE-PROBE-P0-02 fixed test message (isolated runtime)`）、同一 requestId 重发、idle `session/cancel`。隔离 fresh home 没有模型凭据，所以 turn 以 `llm-deepseek: no API key ...` 的 `turn/end` error 结束（**没有真实外部模型调用成功**）。
- **探针自身的最小 WebSocket 客户端**不是通用库：只为这个协议测试；permessage-deflate 只 inflate 第一条消息（见限制）。
- 如果 `--runtime` 目录已有存活的 `instance-*.json`：fresh 启动会拒绝清空并退出 1，避免误删他人/上一次仍在跑的实例。`stop.mjs` 也只在命令行校验通过后才杀。

## 限制 / 未实测（详见 `FINDINGS.md`）

- **未实测**：运行中 turn 的 `session/cancel`（本隔离 home 无模型 key，turn 立即以 error 结束）；`streamOutboxBytes=1048576` 慢消费者背压；`ws` 的 `maxPayload`/单帧超大帧；HTTPS/Secure cookie/反向代理 `publicUrl`；多会话时 `session/list` 的排序（本 run 只有 1 个会话，仅单元素）；删除会话/分页边界；`$events` 转发事件流；`session/observeState`/`observeEvent`；token 续期/过期；配对 deny/cancel/expiry。
- permessage-deflate：offer 时服务端返回 `permessage-deflate` 并对 ≥1024 字符的文本帧置 RSV1；探针用 `node:zlib inflateRawSync(..., {finishFlush: Z_SYNC_FLUSH})` 解开了首条 baseline。**跨多消息的 context takeover、更多消息、分片压缩未验证**。原生端若不请求该扩展，服务端发未压缩文本帧（本次所有主流程连接均如此）。
- `session/list` 的 `cursor` 无效：实测「带 cursor」与「不带」返回相同 item ids（该 run 仅 1 个会话），且返回只有 `items`、无 `nextCursor`；更大列表的分页边界未查。

## 相关文档

- 证据包索引与复核：[`artifacts/native/P0-02/wire/README.md`](../../artifacts/native/P0-02/wire/README.md)
- 线上实测结论 / 静态差异 / 未决项：[`artifacts/native/P0-02/wire/FINDINGS.md`](../../artifacts/native/P0-02/wire/FINDINGS.md)
- 静态合同：[`docs/native-contracts.md`](../../docs/native-contracts.md)
- 手册：[`docs/native-workspace.md`](../../docs/native-workspace.md) §3 P0-02/P0-05
