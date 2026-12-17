# P0-02 wire evidence — DSH Remote 0.3.0-rc.3 实测证据包

本目录是 [`tools/native-probe/probe.mjs`](../../../../tools/native-probe/probe.mjs) 对**隔离官方 DSH 0.3.0-rc.3** 实例做真实线上探针后的脱敏证据。用于 P0-02 业务合同实证（HTTP RPC + 官方配对 Cookie + Session 读写）与 P0-05 提前验证（`/api/remote.mux` 多路复用流）。

> 结论与静态/实测差异见 [`FINDINGS.md`](FINDINGS.md)；探针用法见 [`tools/native-probe/README.md`](../../../../tools/native-probe/README.md)。

## 本次运行（最终版）

| 项 | 值 |
|---|---|
| 运行起止（UTC） | `2026-12-17T13:56:29.910Z` → `2026-12-17T13:57:07.170Z`（UTC+8 21:56:29 → 21:57:07） |
| DSH | 0.3.0-rc.3（官方 Windows Desktop 安装，`--profile web`） |
| Node / OS | v24.15.0 / win32 10.0.26300 x64 |
| 主实例 | `http://2.0.1.3:3083`（请求 3082 被他人实例占用，自动回退；pid 37520，ready 2647 ms） |
| 隔离实例（跨端口测试） | `http://2.0.1.3:3084`（pid 27864，ready 2891 ms） |
| 隔离 runtime | `%TEMP%\dsh-native-probe` → 证据占位 `<RUNTIME>`；两个独立 `DSH_HOME`：`<RUNTIME>\home`、`<RUNTIME>\home-isolation`；测试 cwd `<RUNTIME>\workspace` |
| 鉴权 | 仅官方配对流程得到的真实 `dsh-remote-*` Cookie（仅内存）；无伪造、无绕过 |
| 测试会话 | `session-cde63e03-a6f6-4377-8dd7-b58aba7284d8`（`session/create` cwd=`<WORKSPACE>`） |
| 固定测试文本 | `DSH-NATIVE-PROBE-P0-02 fixed test message (isolated runtime)` |
| 结果 | **`status: "passed"`, `exitCode: 0`; 82 checks = 76 pass / 0 fail / 6 info** |
| 清理 | 两个实例已停；3083/3084 无监听；`owner-url-*.txt` 已删（`run-summary.checks` 的 `stop-main`/`stop-isolation`） |

> 说明：本次 fresh 隔离 home 没有模型提供方凭据。`session/prompt` 被 Host 接受并运行了 turn，但 provider 调用以 `turn/end` error 结束（`llm-deepseek: no API key for provider route "deepseek-official" ...`），**没有发生真实外部模型调用**。这是隔离环境的预期结果，也是为什么没有 active-running cancel 的实测样本。

## 文件索引

| 文件 | 内容 |
|---|---|
| `run-summary.json` | 运行元数据、82 条 `checks`（id/status/detail）、`highlights`（对 lead 五问的直接回答）、`written`（每个生成文件的 bytes+sha256）、脱敏清单、未实测清单 |
| `01-pairing.json` | 官方配对：credential 形状、`/pairing/request` ticket（脱敏）、owner login 303 + `Set-Cookie` 元数据、owner RPC list/allow、`/pairing/status` `completed`、`dsh-remote-*` name/payload/属性元数据 |
| `02-http-boundary.json` | HTTP 边界矩阵 24 个 exchange：HEAD/GET 根 200/401、鉴权/Origin/Fetch-Metadata、Content-Type/坏 JSON/404/405 类、envelope 与 args 错误、完整请求 envelope 与完整响应 envelope |
| `03-session-http.json` | `session/list`（空→创建后）、`session/create`、`session/events`/`session/page`（空对话前/后）、`session/state`、`session/prompt`（请求+回执）、`session/wait`、idle `session/cancel`、同 requestId 重发、`list` 排序/投影键 |
| `04-mux.json` | `/api/remote.mux` 101 握手与头、主连接（`control` + 两个 `follow` + cancel + prompt）帧时间线、并发/取消、心跳（main/idle/no-pong）、协议边界错误帧、上行溢出、自然 `end`、deflate 协商 |
| `05-isolation.json` | 同 IP 不同端口/不同 Origin/Host/篡改 Cookie 的 9 个调用矩阵 + 结论摘要（cookie name 绑定 authority） |
| `frame-session-control-baseline.json` | 真实 `session/control` 首个 item（`{type:"baseline", value:{projections:{...}}}`，含 1 个会话） |
| `frame-session-follow-snapshot.json` | 真实 `session/follow` 首 item：`{type:"snapshot", header, projections, cursor:2, records:[3], hasMore:false, assistantStream:{revision:0}}` |
| `frame-session-follow-event.json` | 真实 `session/follow` 后续 `{type:"event", event:{type:"agent/inbox/spliced",...}}` |
| `frame-session-follow-user-message.json` | 固定测试文本的 `user/message`（seq 8；`source.rpcId` 回显 prompt 的 `requestId`） |
| `frame-session-follow-assistant-stream.json` | `{type:"assistant-stream", frame:{type:"start", ...}}` |
| `frame-session-control-projection.json` | `{type:"projection", sessionId, seq:3, changes:[{key:"inbox",...}]}` |
| `frame-session-control-baseline-deflate-negotiated.json` | offer `permessage-deflate` 后，inflate 出来的 `session/control` baseline（证明 RSV1 压缩帧可解） |
| `frame-stream-end.json` | 服务端自然 `end` 帧：`{"type":"end","streamId":"end-ue-1"}` |
| `frame-error-unknown-endpoint.json` | `gateway/invocation-unavailable`（`session/doesNotExist`） |
| `frame-error-open-payload-empty.json` | `open` payload=`{}` → `gateway/internal` |
| `frame-error-follow-missing-request.json` | `session/follow` args=`{}` → `gateway/arguments-invalid`（missing `"request"`） |
| `frame-error-nonstream-via-mux.json` | `session/list` 走 mux → `gateway/signature-invalid`（unary…cannot be opened through the stream carrier） |
| `frame-error-uplink-overflow.json` | `gateway/uplink-overflow`（262144 B 上限；6 帧 / 300372 JSON 字节） |
| `frame-error-item-after-end.json` | `gateway/protocol`（`uplink item after end`） |
| `README.md`（本文件）、`FINDINGS.md` | 证据索引/复现/映射；结论、静态差异与未决项（人工撰写，不在 `written` sha256 清单内） |

脱敏约定：Cookie 值/launch token/配对 secret/配对码/owner-url 永不出现；只出现 `<present>`、`<absent>`、`<main remote cookie>`、`dsh-remote-<sha256 authority>`（name）等占位；测试路径用 `<RUNTIME>` / `<WORKSPACE>` / `<HOME>` / `<HOME_ISOLATION>`。配对 request id 也以 `<pairing request uuid, omitted>` 省略；配对码以 `<8-char pairing code, omitted>` 省略。

## 复跑

```powershell
# 在仓库根目录；约 37 秒；默认 --fresh 只清本探针专用 %TEMP%\dsh-native-probe
node tools/native-probe/probe.mjs

# 断言与上次同构：退出码 0；run-summary.json 的 status=passed、exitCode=0、counts.failed=0
# 若 3082 被占会自动回退并记录 mainPort/portFallback（本次 3083）；隔离实例取 3084
# 结束若需人工收尾：node tools/native-probe/stop.mjs --runtime "$env:TEMP\dsh-native-probe"
```

- 重新运行会生成**新的** Cookie、sessionId 和时间戳，`written` 里的 sha256 随之变化；本 README 数值是 21:56 最终运行那份。不要把旧 sha256 当永久值。
- 仅运行探针即可重建全部 `01`–`05`、`frame-*`、`run-summary.json`；本 README 和 `FINDINGS.md` 为人工说明，不是 `written` 的一部分。
- 校验生成文件是否被改动：

```powershell
node -e "const fs=require('fs'),c=require('crypto');const d='artifacts/native/P0-02/wire/';const s=JSON.parse(fs.readFileSync(d+'run-summary.json'));for(const [n,m] of Object.entries(s.written)){const h=c.createHash('sha256').update(fs.readFileSync(d+n)).digest('hex');console.log(h===m.sha256?'OK':'MISMATCH',n)}"
```

## checks ↔ 合同章节 ↔ 证据定位

`docs/native-contracts.md` 的 §11（contract-scout 对账表）可直接引用下列 check id。证据字段均可在 `run-summary.json.checks[].id` 与对应 JSON 中找到；`highlights` 汇总是同一数据的二次整理。

| 合同章节（subject） | check ids | 主要证据字段 |
|---|---|---|
| §2.1 请求行/头 | `http-head-root-with-cookie`, `http-head-root-no-cookie`, `http-get-root-no-cookie`, `http-rpc-no-cookie-401`, `http-rpc-text-plain-415`, `http-rpc-bad-json-400`, `http-rpc-get-404`, `http-rpc-options-404`, `http-rpc-unknown-endpoint-404`, `http-rpc-unknown-namespace-404`, `http-rpc-json-charset-accepted`, `http-auth-before-content-type` | `02-http-boundary.json.exchanges[]`（request.headers/body + response.status/contentType/text/envelope） |
| §2.2–2.3 envelope / rpcId | `session-list-valid-args`, `session-list-missing-args-business-error`, `session-list-wrong-args-key-business-error`, `http-rpc-method-mismatch-business-error`, `http-rpc-bad-envelope-business-error`, `http-rpc-bad-envelope-no-rpcid-invalid-request`, `http-rpc-payload-missing-args-internal`, `http-rpc-missing-required-field-business-error`, `http-stream-method-business-error` | `02-http-boundary.json.exchanges[].correlation`（rpcId echo）与 `.response.envelope`；`03-session-http.json.exchanges` |
| §2.4 状态码/业务错误矩阵 | 同上 + `http-rpc-foreign-origin-403`, `http-rpc-origin-null-403`, `http-rpc-cross-site-403` | `02-http-boundary.json` |
| §2.8 Cookie/栅栏/隔离 | `pairing-cookie-name-binds-authority`, `http-rpc-foreign-origin-403`, `http-rpc-origin-null-403`, `http-rpc-cross-site-403`, `isolation-*`（9 条） | `01-pairing.json.remoteCookie`；`05-isolation.json.calls[]`；`04-mux.json.protocol.rejections[]`；`highlights.sameHostOtherPortIsolation` |
| §3.1 WS 握手 / 扩展 | `ws-mux-101`, `ws-deflate-negotiation`, `ws-no-cookie-401`, `ws-wrong-origin-403`, `ws-origin-omitted-behavior`（info） | `04-mux.json.handshake.response`（headers / acceptValid / secWebSocketExtensions）；`.protocol.deflateNegotiation`；`.protocol.rejections`；`.protocol.originOmitted` |
| §3.2 帧类型/关闭 | `ws-binary-frame-close-1003`, `ws-invalid-json-close-1008`, `ws-duplicate-open-close-1008`, `ws-uplink-overflow-error`, `ws-item-after-end-error`, `ws-server-end-frame` | `04-mux.json.protocol.{binaryFrame,invalidJsonText,duplicateOpen,uplinkOverflow,itemAfterEnd,naturalEnd}`；`frame-stream-end.json` 等 |
| §3.3 open payload/参数校验 | `ws-open-payload-empty-error`, `ws-open-payload-noargs-error`, `ws-nonstream-method-error-frame`, `http-stream-method-business-error`, `ws-unknown-endpoint-error-frame` | `04-mux.json.protocol.{followPayloadErrors,nonStreamViaMux,streamMethodViaHttp,unknownEndpoint}`；`frame-error-*.json` |
| §3.4 流生命周期/并发/取消 | `ws-control-baseline-item`, `ws-follow-snapshot-item`, `ws-follow-two-streams-snapshot`, `ws-cancel-one-stream-silent`, `ws-concurrent-other-stream-continues`, `ws-follow-event-user-message`, `ws-connection-survives-stream-error`, `ws-server-end-frame` | `04-mux.json.main.{control,follow,follow2AfterCancel,follow1AfterCancel,concurrentStreams,timeline}` |
| §3.5 缓冲上限 | `ws-uplink-overflow-error` | `04-mux.json.protocol.uplinkOverflow`（6 帧 × 50062 B JSON text = 300372 B，第 6 帧报 `gateway/uplink-overflow`，连接仍开） |
| §3.6 心跳/关闭码 | `ws-heartbeat-ping-pong`, `ws-idle-survival-10s-auto-pong`, `ws-no-pong-heartbeat-termination`；`04-mux.json.main.close` | `04-mux.json.main.heartbeat`（2014/4026 ms，Pong 2）；`.protocol.idleSurvival`（>10010 ms，5 ping/5 pong，仍 open）；`.protocol.noPong`（4271 ms 后 TCP 断、无 close 帧） |
| §4.1 `session/list` | `session-list-valid-args`, `session-list-after-create`, `session-list-cursor-accepted`, `session-list-cursor-ignored` | `03-session-http.json.listBefore/listAfterCreate/cursorIgnored/listAfter.ordering` |
| §4.2 `session/create` | `session-create` | `03-session-http.json.create`（value `{sessionId:"session-…", agentPreset:"standard"}`；cwd=`<WORKSPACE>`） |
| §4.3 `session/events` / `session/page` | `session-events-empty-page-shape`, `session-page-alias-equals-events`, `session-page-after-equals-events`, `session-events-contains-prompt` | `03-session-http.json.eventsBefore/pageBefore/eventsAfter/pageAfter` |
| §4.4 `session/follow` | `ws-follow-snapshot-item`, `ws-follow-event-user-message`, `ws-concurrent-other-stream-continues` | `frame-session-follow-*.json`；`04-mux.json.main.follow`（首帧 keys、cursor、records、hasMore、assistantStream） |
| §4.5 `session/state` | `session-state-shape`, `session-state-after-prompt`, `session-state-after-idle-cancel-readback` | `03-session-http.json.stateBefore/stateAfter/stateAfterIdleCancel` |
| §4.7 `session/control` | `ws-control-baseline-item` | `frame-session-control-baseline.json`；`04-mux.json.main.controlProjections`（14 条 projection） |
| §4.8 `session/prompt` | `session-prompt-accepted`, `session-prompt-duplicate-request-id-idempotent`, `session-events-contains-prompt` | `03-session-http.json.prompt/eventsAfter/duplicateRequestId/turnOutcome` |
| §4.9 `session/cancel` | `session-cancel-when-not-running`, `ws-cancel-one-stream-silent` | `03-session-http.json.idleCancel/stateAfterIdleCancel`；`04-mux.json.main.follow1AfterCancel` |
| §4.10 `session/wait` | `session-wait-shape` | `03-session-http.json.wait.value`（`{reason:"idle", state:{...}, output:{records:[],truncated:false}}`） |
| §3/§2 清理 | `stop-main`, `stop-isolation`（info） | `run-summary.checks[].detail`（pid/port/stopped/stillListening/ownerUrlFileRemoved） |

> 说明：`docs/native-contracts.md` 的 §11 尚在 contract-scout 手中生成时，此表按现行 §2.1–§4.10 排列；`check ids` 与 `run-summary.json.checks[].id` **逐字一致**，可直接按 id 对账。

## 脱敏与独立复核

- 探针在写每个文件前调用 `assertNoSecrets(text, secrets)`：对本次运行的 `dsh-remote` cookie 全值/值、`dsh-auth` owner cookie 值、配对 43 字符 secret、8 字符配对码、两个 launch token、两个 owner URL（含 `?token=` 形状）做字面量扫描；命中即拒绝写入。`run-summary.redaction.secretLiteralsChecked` 记录本次检查的秘密字面量个数。
- `red-verifier` 曾在 21:54 版本上做独立反查：6 个隔离 runtime（含 3083/3084 的 owner-url 与 `.credentials.yaml`）共 70 个去重秘密值对仓库 511 个文本文件字面量搜索，0 命中。**21:56 最终版**换发了新 cookie/session，重生成；请以本轮 `assertNoSecrets` 结果为准，欢迎 red-verifier 再扫一次最终版。
- 证据中的 `owner-url-*.txt`、`instance-*.json` 已按清理步骤删除；`server-*.out.log` 只保留 `token=[REDACTED]`。

## 未实测（与 FINDINGS 一致）

- 运行中 turn 的 `session/cancel` 与 running→false 状态回读（fresh home 无模型 key，turn 立即 error 结束；只测了 idle cancel + state 回读）。
- `streamOutboxBytes=1048576` 慢消费者背压；`ws` 的 `maxPayload` / 单帧超大帧；压缩 context takeover 跨多条消息。
- HTTPS/Secure Cookie/反向代理 `publicUrl`；多会话 `session/list` 排序（本次仅 1 个会话）；删除会话、hasMore 分页边界；`$events` 转发事件流；`session/observeState`/`observeEvent`；token 续期/过期；配对 deny/cancel/expiry。
