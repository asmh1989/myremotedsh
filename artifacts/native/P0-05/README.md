# P0-05 — 原生 WebSocket `/api/remote.mux` 实时流自检（交付证据）

> 目标：`docs/native-workspace.md` P0-05（实时流）／`artifacts/native/P0-01/red-audit/verification-plan.md` §3 `MUX-01..07`。
> 合同：`docs/native-contracts.md` §3（WS 握手/帧/生命周期/缓冲/心跳/关闭码）、§4.4 `session/follow`、§4.6 `observeState`、§4.7 `session/control`、§4.8/4.9 prompt/cancel、§5.1/5.6 事件与 `assistant-stream`。
> 平台：`docs/native-platform-spike.md` §2（Network Kit WebSocket、`supportOriginPort`、心跳、deflate、事件）。
> 状态：**待红队复核**；验收结论与是否勾选以 [docs/native-acceptance.md](../../../docs/native-acceptance.md) 为准（本文件不写验收结论）。交付提交 `e5e2629`（`feat(native): P0-05 native mux websocket stream probe`，2026-12-17 23:20）。
> 日期：2026-12-17（UTC+8）。环境：DSH **0.3.0-rc.3**；隔离 runtime `%TEMP%\dsh-native-p04`，origin `http://2.0.1.3:3092`；模拟器 `dsh_remote_api26`（HarmonyOS 7.0.0 / API 26，1320×2232，hdc `127.0.0.1:5555`）。**单实例/单模型（np/vigo-dsv41-flash）/模拟器，非真机**。

---

## 0. 结论摘要（实测事实）

1. **Network Kit 对同源 `/api/remote.mux` 建 WS 成功**：`ws://2.0.1.3:3092/api/remote.mux` → **HTTP 101**；响应头只有 `connection, sec-websocket-accept, upgrade`（`Sec-WebSocket-Accept` 存在；**无** `Sec-WebSocket-Extensions` / `Sec-WebSocket-Protocol` / `Set-Cookie`）。帧全为**未压缩文本 JSON**。101 后 2–30 ms 收到**可解码业务文本帧**（`session/control` baseline 和/或 `session/follow` snapshot）。
2. **设备实际发出的握手信息（只记存在性，mock 同源录得）**：`hasCookie=true, cookieCount=1, cookiePrefixDshRemote=true, cookieName="dsh-remote-*", hasOtherCookie=false`；`origin="http://2.0.1.3:3092"`、`host="2.0.1.3:3092"`、`originHasPort=true`、`originAuthorityEqualsHost=true`；`hasUpgrade/Connection/SecKey=true`、`secVersion=13`；请求头名（不含值）`cache-control, connection, cookie, host, origin, pragma, sec-websocket-key, sec-websocket-version, upgrade`。**客户端帧 masked=true**；mock state 不保存任何 Cookie 值/原文。
3. **逻辑流**：同一条 WS 上开 `session/control`（`{}`）+ `session/follow`（`{request:{address:{kind:'session',sessionId},activate:true,assistantStream:true}}`），**并发**再开第二条 `session/follow`。已实测：首快照（cursor/records/hasMore/title/header/assistantStream revision）、逐事件增量（去重/缺口计数 0）、`assistant-stream` 连续 revision（真实 Host 全局递增：1..14 / 29..35 / 1..7 等）、`turn/end completed` 的 assistant 文本与 prompt 结果一致。
4. **取消/隔离**：取消 follow B 后 A 继续收到下一轮（A cursor 77→85、events 11→19、assistant 7→14、文本 4→8 字；B 停在 cursor 77/events 11/assistant 7/文本 4 字，phase=`cancelled`）；mock 上取消 A 后 +200ms 的迟到 item 被**忽略**（`取消后迟到=1`，A 不再变），同 socket 的 control 与 follow B 继续。
5. **错误/结束/关闭码**：真实 Host `session/follow` 不存在会话 → `session/not-found`；未知 endpoint → `gateway/invocation-unavailable`；重复 `open` 同一 streamId → 整条 WS **1008** `invalid Remote stream request`；客户端 close → **1000** `p05-leave`；mock `mock/close` → **1001** `mock peer left`、**1008** `mock policy`；mock `mock/end` → `end` 帧正常结束；mock `mock/error` → `mock/error` 错误帧。
6. **边界**：mock `mock/binary` 发 opcode 2（175 B payload / 177 B 帧）→ 原生 `binaryFrames=1`，**不解析、标记协议异常**，同 socket 之后的大帧等继续可用；`mock/large` 64/256/1024 KB → 文本帧 **65,630 / 262,239 / 1,048,672 B** 全部 `JSON.parse` 成功（`maxTextBytes=1,048,672`），unknown/malformed=0。未见 1 MiB 上限问题（合同 ws 默认 100 MiB 未触及）。
7. **心跳**：真实 Host 连接存活 33 s / 145 s（跨多个 2 s server Ping 周期）期间持续收帧；mock 正常回 Pong 时连接长期存活；`--no-pong` 下客户端 5 s Ping 未被回 Pong → **约 8–9 s 时传输断开**（mock 在 t=5009 ms 收到 1 个 Ping、`pongsSent=0`，t=9039 ms 断；`activeConnections=0`）；原生收到 SDK `close code=0 reason="The link is down"` + error 200/data 0，文本帧停在 18，不崩。
8. **鉴权边界**：无 Cookie 连接 → `error code=200 data=401`；`supportOriginPort=false`（Origin 无端口）→ `error code=200 data=403`；两次均**未 101、未开业务流**，主 WS 仍为已连接且计数不变（`文本帧 74 / 已发 6`）；之后主 WS 仍可正常收流。
9. **恢复**：重复/1008 关闭后**同一页面视图**重新连接成功（新 WS → 新快照 cursor 85/records 86/revision 14，计数器归零）；停 DSH 3092 → mock 阶段 → 重启真实 DSH 3092 后，刷新列表恢复 7 条，重连 `session/follow` 拿到 cursor 85/records 86 快照，并观察到 Host restore `session/end-seed`（seq 86）后 cursor 86/records 87（Host 行为；`activate:true` 对冷会话的既有语义，见 P0-04）。
10. **纯逻辑**：`tests/unit/*.test.ts` **55 pass**（P0-04 的 47 + P0-05 8：`parseFollowValue`/reducer/`assistant-stream`/`control`/UTF-8 字节数）；用**真实 Host S_REF 捕获帧**回放 reducer **38/38** 通过（`reference/reducer-replay.json`，`tools/native-p05/replay-reference.mjs`）。

---

## 1. 交付物

| 路径 | 内容 |
|---|---|
| `app/entry/src/main/ets/core/protocol/stream.ts` | 纯 TS：`parseFollowValue`（snapshot/event/assistant-stream/未知 value 严格校验）、`FollowStreamState` + `applyFollowValue`（snapshot 整体替换窗口、event 按 seq 追加/去重/缺口、assistant-stream revision 连续/缺口、文本增量、outcome）、`ControlStreamState` + `applyControlValue`（baseline/projection）、`mark*` 终态（error/ended/cancelled/socket-lost）、`utf8ByteLength` |
| `app/entry/src/main/ets/core/protocol/history.ts` | 小重构：导出 `validateSessionEventRecord` 供复用；`parseSessionEventsPage` 行为不变（47 个既有单测仍过） |
| `app/entry/src/main/ets/services/NativeMuxClient.ets` | Network Kit WS 封装：同源 URL（http→ws + `/api/remote.mux`）、`credentialStore.load(origin)` 取该 origin 的 `credential.cookie.pair`（只放 `header.Cookie`；不手写 Origin/Host/Upgrade/Connection/Sec-WebSocket-*）、`proxy:'no-proxy'`、`supportOriginPort` 可选（用于 403 注入）、`pingInterval:5 / pongTimeout:3`、`headerReceive` 只输出头名存在性报告 `MuxHeaderReport`、open 8 s / first-data 10 s 看门狗、文本/二进制/close/error 回调、`send`/`close`/`dispose` |
| `app/entry/src/main/ets/views/StreamProbeView.ets` | P0-05 实时流自检页：连接/关闭、control + follow 自动打开、follow B 并发、取消按钮、鉴权/故障场景（真实 Host error、mock end/binary/large/close/dup）、握手/计数/两条流状态/事件日志（只含 kind/streamId/seq/字节数，不含帧值与凭据） |
| `app/entry/src/main/ets/workspace/NativeWorkspacePage.ets` | 入口：会话列表右上「实时流自检」、链路自检页「实时流自检（P0-05）」；选中标题含「实时流会话」的会话（否则首个非空）。其它 P0-03/P0-04 行为不变 |
| `tests/unit/stream.test.ts` | 8 个 stream reducer 单测 |
| `tools/native-p05/mock-mux-server.mjs` / `mock-selftest.mjs` / `MOCK.md` | p05-mock：零依赖 Node 24 手写 RFC6455 同源 mock（3092 可替换 DSH 使用）、场景、27/27 Node 自测；同源 mock 仅用于确定性边界帧，不鉴权、不代替真实 Host |
| `tools/native-p05/prompt.mjs` / `reference.mjs` / `REFERENCE.md` | p05-wire：主机侧发 prompt 助手（只发一次、不自动重发）、S_REF 真实 Host 帧参考与 76/76 对账、`--snapshot` 只读回读 |
| `tools/native-p05/replay-reference.mjs` | 将 `reference/s-ref-frames.json` 的真实 follow/control value 回放 `stream.ts`，断言 38 项（无网络/无设备） |
| `artifacts/native/P0-05/reference/` | `s-stream.json`（S_STREAM 初始 cursor=3/4 events/blank）、`s-stream-snapshot.json`、`s-ref*.json`（S_REF 2 轮完整帧+对账 76/76）、`device-s-stream-round-{1..9}.json`（设备实测 9 轮 prompt 结果）、`reducer-replay.json` |
| `artifacts/native/P0-05/mock/` | `node-selftest.json`（27/27）+ 自测 state/日志；**最终 HAP 阶段** `final-*state*.json` / `final-*-server-log.txt`（原始 `.log` 被 .gitignore，已复制为 `*-log.txt` 入库）；`device-*` 为较早构建的阶段记录 |
| `artifacts/native/P0-05/device/final/` | **最终 HAP 全量证据**（`01..24-*.txt`、7 张截图、`hilog-excerpt.txt`）；`device/` 根目录为早期构建迭代（`ui-00..ui-42` 等，见 §4） |
| `artifacts/native/P0-05/README.md` | 本文件 |

**未改**：`tools/native-probe/`、`tools/native-p04/`、`tools/e2e/`、P0-01..P0-04 的验收/文档（除 `docs/native-capabilities.md`/`docs/native-workspace.md` 的 P0-05 回填）、`docs/native-acceptance.md`（红队独占）。

---

## 2. 最终 HAP 绑定（证据时间线一致）

| 项 | 值 |
|---|---|
| HAP | `app/entry/build/default/outputs/default/entry-default-unsigned.hap`，**2,126,368 B**，mtime `2026-12-17 23:12:25.776 +08` |
| SHA-256 | `F73017A2E1E4D6A9E0E13C80C2231AD8C7DAA9EAE3F6DA5EAD2FA1975C5140EE` |
| 安装 | `hdc -t 127.0.0.1:5555 install -r <hap>` → `AppMod finish`；`bm dump -n com.asmh1989.dshremote`：`versionName 0.1.0`、`versionCode 1000000`、`updateTime 1797520345539`（= `2026-12-17T15:12:25.539Z` = 23:12:25.539 +08）、`installTime 1797515339464` |
| 设备 | 模拟器 `dsh_remote_api26`，HarmonyOS 7.0.0(26.0.0)，1320×2232，hdc `127.0.0.1:5555` |
| 源码 | 交付提交 `e5e2629`（`feat(native): P0-05 native mux websocket stream probe`）即构建此 HAP 的工作树；`node --test tests/unit/*.test.ts` 55 pass；`replay-reference.mjs` 38/38 |
| 红队低观察（不阻断） | 设备 `updateTime 23:12:25.539` 比 HAP 文件 mtime `23:12:25.776` 早 **0.237 s**（设备安装/时钟时点差异；HAP 大小/版本/签名/debug 与 `bm dump` 一致，最终 HAP 证据自 23:12:48 起）。见 `docs/native-acceptance.md` §4C.3；本 README 不改写该事实 |

**4 次 HAP 迭代（诚实记录）**：

| # | 构建时间 | 大小 / SHA-256 前 12 | 用途 / 证据 |
|---|---|---|---|
| 1 | 22:56:00 | 2,121,128 / `F633614D9FCB` | 首个可跑 P0-05（WebSocket 打通）；S_B 冒烟（101、首帧 3 ms、快照 S_B cursor 20/records 21、25 s 心跳存活、close 1000）。`device/ui-01..03`、`ui-00` 列表。**误选 S_B 触发 Host restore `end-seed` seq 21（S_B 21→22 events）** |
| 2 | 23:00:43 | 2,121,514 / `05982FF847C6` | 修 ageText 清空/同视图重连；S_STREAM 4 轮真实 prompt + follow B 并发 + 取消 B（`ui-10..16`、`ui-13a/13b/14a/14b`） |
| 3 | 23:04:45 | 2,126,312 / `B4242B892367` | 修 @Builder 值参数导致场景按钮 enabled 不刷新（条件渲染）；跑 5–7 轮 + 错误/鉴权/dup + 全部 mock/心跳/重启恢复（`ui-17..42`、`device/mock/device-state-*`、`mock/device-*`） |
| 4 | **23:12:25** | **2,126,368 / `F73017A2E1E4`** | 再修「follow B 打开后『再开 follow B』按钮仍显示」（条件改用 `@State follow2Text`）；**最终 HAP**：`device/final/01..24`、`mock/final-state-*`、`mock/final-nopong-state.json`、`device/final/hilog-excerpt.txt` |

> 最终 HAP 覆盖 MUX-01..07 全部主项。构建 1–3 的证据保留为迭代/多轮补充（例如首快照从空会话 cursor 3/records 4 开始、4 轮长对话、32 帧并发等），README 引用时标明所在构建。

---

## 3. MUX-01..07 对照（最终 HAP 证据在 `device/final/`）

### MUX-01 握手（101；Cookie/Origin/扩展/子协议/响应头；Cookie 只记存在性）

| 断言 | 结果 | 证据 |
|---|---|---|
| 101 Switching Protocols | ✅ `WS open（HTTP 101）· 23:12:44.039` | `final/01-real-connect-snapshot.txt`；`final/p05-F01-real-connect.jpeg`；hilog `mux ws open: http=101` |
| 响应头 `Sec-WebSocket-Accept` 存在、`Upgrade`/`Connection` 存在 | ✅ `握手响应头 3 个：Sec-WebSocket-Accept 存在`；头名 `connection, sec-websocket-accept, upgrade` | `final/01`；mock state `responseStatus:101`、`responseSecWebSocketAccept`（mock 生成）、`hasUpgrade/hasConnection` |
| 无 `Sec-WebSocket-Extensions` / `Sec-WebSocket-Protocol` / `Set-Cookie` | ✅ 三者均“不存在（无压缩协商）”；mock 同样 `responseHasSecWebSocketProtocol:false,responseHasSecWebSocketExtensions:false` | `final/01`、`final/13-mock-connect.txt`、`mock/final-state-01-after-connect.json` |
| 设备实际发出 Cookie（名称前缀 `dsh-remote-*`，数量 1，无其他 Cookie） | ✅（mock 握手记录，只存存在性） | `mock/final-state-01-after-connect.json` → `handshakes[0]`：`hasCookie:true,cookieCount:1,cookiePrefixDshRemote:true,cookieName:"dsh-remote-*",hasOtherCookie:false` |
| 设备实际发出 Origin = 规范 origin（含端口），与 Host authority 相等 | ✅ `origin:"http://2.0.1.3:3092"`, `host:"2.0.1.3:3092"`, `originHasPort:true`, `originAuthorityEqualsHost:true` | 同上；`docs/native-platform-spike.md` §2.2（`supportOriginPort:true` 必需） |
| 标准握手头、版本 13、masked 客户端帧 | ✅ `hasSecKey:true,secVersion:"13",hasUpgrade:true,hasConnection:true`；`clientFrames[0].masked=true` | 同上；`final-state-01` `clientFrames[]` |
| Cookie 未泄漏到证据/日志 | ✅ mock state 仅 `cookieName`/布尔；hilog 无 cookie 值（61 行；扫描见 §6） | `mock/final-state-01`、`device/final/hilog-excerpt.txt`、`mock/final-mock-server-log.txt`（原始 `.log` 不入库） |

**证据链说明**：mock 与真实 Host 的 **URL/Origin/Cookie/握手头** 同源（都是 `2.0.1.3:3092`）；mock 不鉴权，因此“实际发出的 Cookie/Origin”用 mock 握手记录（存在性）证明；真实 Host 侧由“带 Cookie+`supportOriginPort:true` → 101”及 **无 Cookie→401、无端口 Origin→403**（§MUX-07）反证。**只记录存在性，不记录值**。

### MUX-02 101 后必须收到可解码业务数据（首快照与 Host 参考一致）

| 断言 | 结果 | 证据 |
|---|---|---|
| 101 后立即有可解码文本帧 | ✅ `101 后 2 ms 收到首个可解码业务文本帧（2231 B）`（control baseline），`101 后 3 ms`（重启后）；mock 23 ms | `final/01`、`final/24`、`final/13` |
| `session/follow` 首快照形状/字段 | ✅ `snapshot 1 次：cursor 66 · records 67 · hasMore false · header session-2a9b76a5-… · title「P0-05 实时流会话」`；revision 0（重启后 Host 进程重置）；全部 67 条记录通过严格 `validateSessionEventRecord` | `final/01`；`final/24`（重启后 85/86） |
| 与 Host 参考一致（初始空会话） | ✅ 构建 2 首快照 `cursor 3 · records 4 · hasMore false · title「P0-05 实时流会话」`，与 `reference/s-stream.json` 的 `before`（cursor 3 / eventCount 4 / seq 0..3）一致；与 S_REF 首快照同形（cursor 3/records 4） | `device/ui-10-real-snapshot.txt`（构建 2）；`reference/s-stream.json`、`s-ref-snapshot.json` |
| 与 Host 参考一致（实时增量/assistant-stream） | ✅ 最终 HAP 第 8 轮：设备 A/B 同时 `cursor 66→77, records 67→78, event 帧 11, assistant 7 帧（start1/chunk5/end1）, revision 7, 文本 4 字「实时流八」, outcome committed@75`；prompt 输出 `newEventSeqRange [67,77]`、user seq 71、assistant seq 75、turnEnd completed、stateAfter.cursor 77 → **逐项一致**。第 9 轮：`cursor 77→85, records 78→86, event 8, assistant 14 帧（start2/chunk10/end2）, revision 14, 文本 8「实时流八实时流九」, outcome committed@83`（prompt：range [78,85]） | `final/03-real-concurrent-round8.txt`、`final/05-real-after-cancel-round9.txt`；`reference/device-s-stream-round-8.json`、`-9.json`；`final/p05-F03-concurrent-round8.jpeg` |
| 构建 2/3 补充（空会话→4 轮） | 第 1 轮：cursor 3→17、records 4→18、event 14、assistant 7（start1/chunk5/end1）、rev 7、文本「实时流一」、committed@15；第 2 轮：→25/26、event 22、assistant 14（2/10/2）、rev 14、文本 8「实时流一实时流二」、committed@23；**与 S_REF 参考（同结构 2 轮）完全一致** | `device/ui-10..ui-12`；`reference/s-ref-frames.json`、`prompt.mjs` 输出 round1/2；`reference/device-s-stream-round-1/2.json` |
| reducer 对真实参考帧 | ✅ `replay-reference.mjs` 38/38：S_REF follow snapshot 3/4、cursor 25/records 26、appended 22、event 22、assistant 14（2/10/2）、revision 14/gaps 0、文本「流参考一流参考二」、committed@23；control baseline 1（6 projections）、22 projections、45 changes、last seq 25 | `reference/reducer-replay.json`、`tools/native-p05/replay-reference.mjs` |
| 首快照后窗口语义 | ✅ snapshot 整体替换；event 按 seq 去重/缺口；取消后不再应用（见 MUX-04）；`unknownValues/malformedValues=0` | `final/03`、`final/05`、`tests/unit/stream.test.ts` |

> **Host restore 说明**：`session/follow` 用 `activate:true`（与合同/Web 一致）。对**冷**会话会触发 Host 既有 restore：追加 `session/end-seed {}` 事件。实测：S_B（构建 1 冒烟）cursor 20→21；S_STREAM 在 Host 重启后再 follow：snapshot 66/67 → +1 event（seq 66）→ cursor 66/records 67（`final/24`），以及 85/86 → +1（seq 85）→ 86/87。**这是 Host 行为/既有 P0-04 已知点，不是原生写消息**；重新 follow 后快照与增量仍按 seq 严格连续。

### MUX-03 生命周期：打开 → 首快照 → 增量 → 错误 → 取消 → 服务端结束；streamId 唯一；错误形状；取消后无帧

| 断言 | 结果 | 证据 |
|---|---|---|
| 打开/标识/首快照/增量 | ✅ open 后 streamId `control-N-…`/`follow-N-…`；快照 → 事件/assistant-stream 多轮；见 MUX-02 | `final/01..05`、`final/13..15` |
| 错误：不存在会话 | ✅ 真实 Host `error` 帧 → `error session/not-found ✓`；`session/details` 被解析（details 截断显示）；stream 未继续 | `final/06-real-error-missing-session.txt`（`open follow missing-4…` → `收到 error session/not-found`） |
| 错误：未知 endpoint | ✅ `error gateway/invocation-unavailable ✓` | `final/07-real-error-unknown-endpoint.txt` |
| 错误：mock 不存在会话 / 未知 endpoint / mock error | ✅ `session/not-found`、`mock/error`（`mock/error` 场景本身）；`mock/error` 未知 endpoint 也走 `gateway/invocation-unavailable`（真实 `/07`） | `final/17-mock-scenarios.txt` |
| 客户端取消 | ✅ 取消 follow A/B、control：发送 `cancel {type:'cancel',streamId}`（已发帧+1）→ 本地 phase=`cancelled`，此后不应用任何帧；真实 Host 取消后**无 error/end**（合同 §3.4，符合）；A 继续、B 不动 | `final/04-real-cancelB.txt`、`final/05`、`final/16-mock-cancelA-isolation.txt` |
| 取消后迟到帧 | ✅ mock 在取消后 +200 ms 发 `mock/late-after-cancel` → 原生 `取消后迟到=1`、被忽略、A 的 cursor/records/assistant 计数不变 | `final/16`；`mock/final-state-02-after-cancelA.json` → `lateAfterCancel[{sent:true,delayMs:200,streamId:'follow-9-…'}]`、`activeStreams` 仅 control+followB |
| 服务端正常结束 | ✅ mock/end：`item`(mock/hello) → `end` 帧 → `end 帧 ✓（服务端正常结束）`；control/follow 其它流不受影响 | `final/17`；`final-state-03-after-scenarios.json`（`sent` 中 end=1） |
| streamId 唯一 | ✅ 每条流独立 id；重连/再开使用新 id；同 socket 上并发控制/跟随 A/跟随 B 三个 streamId 互不串流；未知 streamId 帧计数=0 | `final/03`、`final/05`、`final/15`；`final-state-01` `clientFrames[].streamId` |
| 重复 streamId → 1008 | ✅ 注入重复 `open` 同 control streamId → 整条 WS 关闭 `1008 · reason「invalid Remote stream request」`；所有流 `socket-lost` | `final/10-real-duplicate-stream-1008.txt`（真实 Host）、`final/20-mock-dup1008.txt`（mock + `protocolErrors[duplicate-open]`） |
| 关闭码 | ✅ 客户端 close：`code 1000 · reason「p05-leave」`；mock peer close：`1001 · mock peer left`；mock policy：`1008 · mock policy`；pong 超时：SDK `close code=0 · The link is down`（传输层，无协议 close） | `final/12`、`final/19-mock-close1001.txt`、`final/18-mock-close1008.txt`、`final/22-mock-nopong-after.txt` + hilog |
| 错误码/形状 | ✅ `error:{code,message,details}` 解析并显示 code（`session/not-found` / `gateway/invocation-unavailable` / `mock/error`）；details 截断显示 ≤160 字符；非法帧计数（malformed）为 0 | `final/06/07/17`；`stream.ts` FILTERS / `mux.ts`（P0-02 已有） |
| 同视图重连 | ✅ 1008 关闭后不离开页面 → 点「连接 WS」→ 新 WS 101 → 新快照 `cursor 85 · records 86 · revision 14`；计数器/流状态归零（`文本帧 2 · 已发 2`） | `final/11-real-reconnect-same-view.txt` |

### MUX-04 并发两流：A/B 同开，取消 A 后 B 继续、不串流

**最终 HAP（真实 Host）**：
- `final/02-real-followB-opened.txt`：follow B 在 A 已 live 时打开 → 自带快照 `cursor 66 · records 67 · revision 0`；A 不变。
- `final/03-real-concurrent-round8.txt`：同一轮 prompt 并发到达两流：
  - follow A：`cursor 77 · records 78（追加 11）· event 帧 11 · assistant-stream 7（start1/chunk5/end1）· revision 7 · 文本 4 字 · committed@75`
  - follow B：**完全相同**（各自独立计数器；B 从自己快照 66/67 起 11 事件）
  - control：baseline 1（投影 1）→ projection 10 帧（变更 44 项）；文本帧 49；已发 3
- `final/04-real-cancelB.txt`：取消 B → B phase `cancelled`；`已发 4`。
- `final/05-real-after-cancel-round9.txt`：第 9 轮（8 事件）：
  - follow A：`cursor 85 · records 86（追加 19）· event 19 · assistant 14（2/10/2）· revision 14 · 文本 8 字 · committed@83`
  - follow B：**冻结在** `cursor 77 · records 78（追加 11）· event 11 · assistant 7（1/5/1）· revision 7 · 文本 4 字 · committed@75`，`cancelled`；`取消后迟到 0`
  - control 继续：projection 18（60 变更）；文本帧 72
- 构建 2 补充：第 3 轮两流同时收（A：cursor 33/records 34/追加 30/assistant 21/文本 12；B：快照 25/26 → cursor 33/34/追加 8/assistant 7/文本 4「实时流三」）；取消 B 后第 4 轮 A→cursor 41/records 42/追加 38/assistant 28/文本 16，B 冻结 33/34/8/7/文本 4（`device/ui-13a/13b/14a/14b`）。

**mock（最终 HAP）**：
- `final/14-mock-followB-opened.txt`：B 打开后 `再开 follow B` 按钮消失（最终 HAP 修复）；A/B 同时 live；B 快照常量 cursor 4/records 5（mock 固定快照）→ 逐事件追赶。
- `final/15-mock-both-advancing.txt`：A cursor 18/records 19/event 14/assistant 28/文本 119；B cursor 11/records 12/event 7/assistant 12/文本 51；control 持续 projection。
- `final/16-mock-cancelA-isolation.txt`：取消 A（late 帧 +200 ms）→ `取消后迟到 1`；A 冻结 18/19/14/28/119；B 继续到 cursor 14/records 15/event 10/assistant 20/文本 85；control 仍 live；mock `activeStreams=[control-8…, followB-10…]`。
- **不串流**：两流的快照窗口/计数器/流式文本各自独立（A 的 snapshot cursor 3 → B 的 snapshot cursor 25 等）；各 streamId 的帧只进入对应 reducer；取消一个 streamId 不影响其它 streamId。

### MUX-05 帧形态/限制/心跳/关闭码（合同部分 + 实测边界）

| 断言 | 结果 | 证据 |
|---|---|---|
| 业务帧仅文本 JSON；`item/error/end` 形状 | ✅ 所有真实/mock 文本帧均由 `parseMuxServerFrame` 解析成功（malformed=0）；item 的 value 由 stream reducer 严校验（unknown/malformed=0）；error 形状见 MUX-03 | `final/*` 顶部统计；`tests/unit/stream.test.ts` |
| 二进制帧 | ✅ mock opcode 2（JSON 字节 175 B）→ 原生 `二进制 1`，显示「收到二进制帧 177 B（原生标记协议异常，不解析）」；**不崩、不误解析、socket 继续**（随后 end/large/close 等场景仍成功）；真实 Host 未发二进制（协议：Host 收到客户端二进制才 1003；原生从不发二进制） | `final/17-mock-scenarios.txt`；`mock/final-state-03-after-scenarios.json` → `binary:json` 1 条 |
| 文本大帧 | ✅ `mock/large` 64/256/1024 KB → 文本帧 65,630 / 262,239 / 1,048,672 B 全解析成功；`maxTextBytes=1,048,672`、`malformed 0`、`unknown 0`；UI 不冻结/崩溃；≥1 MB 单帧可收。合同 ws `maxPayload` 100 MiB 未触及（未测 >1 MiB） | `final/17`、`mock/final-state-03` → `large[{kb:64,bytes:65640,payloadBytes:65630,textLength:65536},{kb:256,…262249/262239/262144},{kb:1024,…1048682/1048672/1048576}]` |
| 心跳（真实 Host） | ✅ 连接存活 33 s（`ui-03`）/ 145 s（23:01:08→23:03:25，`ui-15`）/ 75 s（23:05:02→23:06:19? 实际更久，`final` 证据）期间持续收帧；工具发送 `pingInterval:5, pongTimeout:3` 秒；Host 每 2 s Ping，自动 Pong 维持 | `device/ui-01..03`、`ui-15`；`docs/native-platform-spike.md` §2.5 |
| 心跳缺失（--no-pong） | ✅ 5.2 s 时仍「已连接 6 s」；mock 在 t=5009 ms 收到 1 个客户端 Ping、`pongsSent=0`；t=9039 ms 传输断开（`closed{by:'transport',code:null}`，activeConnections 0）；设备收到 `WS closed code=0 reason=The link is down` + `socket error：code 200 · data 0`；文本帧冻结 18；不崩、无假重连 | `final/21-mock-nopong-at5s.txt`、`final/22-mock-nopong-after.txt`、`mock/final-state-07-nopong.json` |
| 关闭码 | ✅ 见 MUX-03：1000（客户端）、1001（peer left）、1008（dup/mock policy）、0（传输层 pong 超时）；未触发 1003/1011/4000/4002/1009（合同/未测） | `final/12/18/19/20/22`、hilog |
| 帧上限/背压 | ⚠️ 只验证了接收 1 MiB 文本帧；`streamOutboxBytes`/`maxPayload` 等上限仅合同（P0-02/wire），设备未压测；`streamInboxBytes` 只影响客户端发 `item`（P0 不发） | `docs/native-contracts.md` §3.5；`final/17` |
| 客户端畸形/未知帧 | ⚠️ 仅单测（`stream.test.ts` 对非法 snapshot/event/assistant-stream/value 的拒绝）；**未在设备上注入服务端畸形 JSON/未知 value 类型**（mock 无此场景）；真实 Host 不会发畸形帧 | `tests/unit/stream.test.ts`、`reducer-replay.json` |

### MUX-06 压缩协商（不 offer → 无压缩可工作；协商失败有降级/受限）

| 断言 | 结果 | 证据 |
|---|---|---|
| 原生未 offer permessage-deflate | ✅ 响应头无 `Sec-WebSocket-Extensions`；mock 握手记录 `hasSecWebSocketExtensions:false`、`secWebSocketExtensions:null`、`responseHasSecWebSocketExtensions:false` | `final/01`、`final/13`、`mock/final-state-01-after-connect.json` |
| 无压缩下全流程可工作 | ✅ 全部真实/mock 帧（含 1 MiB 大帧）均为未压缩文本 JSON，全部解析成功 | 全部 `final/*`；`final/17` |
| 协商失败/降级路径 | ⚠️ **未在设备触发**：ArkTS `NetworkKit` WebSocket 不暴露 `permessage-deflate` 请求开关，设备不会 offer，因此不会进入协商成功（压缩帧）或协商失败分支；无压缩即工作路径已实测。参考：mock 自测覆盖“客户端 offer deflate → mock 不回应扩展 → 未压缩仍工作”；真实 Host 的 deflate 协商/解压仅由 P0-02 Node wire（`04-mux.json` `deflate-control`）验证 | `mock/node-selftest.json`（27/27，`other Cookie+异源+deflate offer` handshake）、`docs/native-contracts.md` §3.1、P0-02 `wire/04-mux.json` |

### MUX-07 鉴权边界（无 Cookie→401；错 Origin→403；不建业务流；不跨源带凭据）

| 断言 | 结果 | 证据 |
|---|---|---|
| 无 Cookie → 401，101 前拒绝 | ✅ 独立探测连接（`cookie:false`）→ 未 open、未发业务帧、无 `headerReceive` 101：`无 Cookie 连接 → error code=200 · data=401 · ws error`；`已发 6` 不变（主 WS 自己的 2 open + 4 取消/场景帧，无新增）；hilog `mux ws error: code=200 data=401` | `final/08-real-auth-nocookie.txt`；`device/final/hilog-excerpt.txt`（23:13:49? 行：`data=401`） |
| 错 Origin（缺端口）→ 403，不建业务流 | ✅ `supportOriginPort:false` 探测连接 → `Origin 无端口连接（supportOriginPort=false） → error code=200 · data=403 · ws error`；主 WS 仍「已连接」、`文本帧 74` 不变、`已发 6` 不变；hilog `data=403` | `final/09-real-auth-origin.txt`、`final/p05-F09-auth-boundary.jpeg` |
| 失败不污染主 WS / 可继续 | ✅ 两次故障注入各自动 dispose（7 s timer），期间主 WS 持续 live；之后主 WS 仍能继续打开错误场景/重复 streamId 等 | `final/08/09`、`final/10` |
| 不跨源带凭据 | ✅ 代码约束：WS URL 仅由配对 origin（`http://`→`ws://`）+ `/api/remote.mux` 派生，无调用方 URL；Cookie 只来自 `credentialStore.load(this.origin)`（与 P0-03 相同按 origin 隔离存储），只写入该次 `connect()` 的 `header.Cookie`；不重定向（`proxy:'no-proxy'`，ws 无重定向）；未手写 Origin/Host（Network Kit 生成）；`supportOriginPort` 仅影响 Origin 是否带端口、不改变目标主机 | `NativeMuxClient.ets`、`CredentialStore.ets`（P0-03）；`docs/native-platform-spike.md`；401/403 实测 |

> 说明：401/403 探测连接与主连接使用同一 `NativeMuxClient` 类但**独立实例**；失败连接不会 open 任何业务流（`已发` 未增加）。

---

## 4. 设备测试时间线（最终 HAP 为粗体）

环境：DSH 0.3.0-rc.3，`2.0.1.3:3092`，runtime `%TEMP%\dsh-native-p04`；模型 `np/vigo-dsv41-flash`（`NP_API_KEY` ref 只在隔离 runtime 的凭据文件，未打印/未入库）。主机侧 prompt 通过 `tools/native-p05/prompt.mjs`（官方配对，读 `%TEMP%\dsh-native-p04\owner-url.txt` 仅内存）发出。

| 时间 | 事件 | 证据 |
|---|---|---|
| 22:56:00 | 构建 1 安装；进入「实时流自检」；误用默认首个非空会话 S_B 连接（101、首帧 3 ms、快照 20/21、event21 end-seed、25 s 心跳）；close 1000 | `device/ui-01..03`、`p05-01/02` |
| 23:00:43 | 构建 2 安装；列表 7 条（S_REF、S_STREAM、P0-04×5）；进入自检选中 **S_STREAM**（`session-2a9b76a5-0e27-41dd-a5b9-1ca715a8e469`） | `device/ui-00`、`ui-10` |
| 23:01:08–23:03:25 | 真实 Host：首快照 3/4 → 第 1 轮（→17/18、14 event、assistant 7/rev7、文本「实时流一」）→ 第 2 轮（→25/26、22 event、assistant 14/rev14、文本 8）→ 开 follow B（25/26 快照）→ 第 3 轮（两流同时收）→ 取消 B → 第 4 轮（A→41/42，B 冻结 33/34）→ 客户端 close 1000 | `device/ui-10..ui-16`、`ui-13a/13b/14a/14b`、round 1–4 JSON |
| 23:04:45 | 构建 3 安装（场景按钮 enabled 修复）；重连 → 快照 41/42 → 第 5 轮（→49/50）→ 开 B（49/50）→ 第 6 轮（两流→57/58）→ 取消 B → 第 7 轮（A→65/66，B 冻结 57/58） | `device/ui-18..ui-23`；round 5–7 JSON |
| 23:06:32–23:07:18 | 真实 Host 错误（not-found、invocation-unavailable）；鉴权（401/403，主 WS 不受影响）；重复 streamId → 1008 | `device/ui-24..ui-28` |
| 23:07:44–23:09:49 | **mock 阶段（构建 3）**：connect→快照 4/5 + events/assistant-stream；开 B；取消 A（late 1，B 继续）；error/end/binary/64/256/1024 KB；close 1008；重连 close 1001 | `device/ui-30..ui-38`；`mock/device-state-01..07` |
| 23:10:11–23:10:40 | mock 重复 streamId → 1008；`--no-pong` → t=5.009 s Ping、t=8.027 s 传输断开； | `device/ui-39..ui-40b`；`mock/device-state-08-nopong.json` |
| 23:10:49–23:11:49 | 重启真实 DSH 3092（`start-dsh-web.mjs`）；列表刷新 7 条（23:11）；重连快照 65/66 → end-seed 后 66/67 | `device/ui-41`、`ui-42` |
| **23:12:25** | **构建 4（最终 HAP）安装**；列表 7 条（刷新于 23:12） | 进入自检前无单独 dump；`device/ui-41/42` 为构建 3 |
| **23:12:44–23:14:36** | **最终 HAP 真实 Host**：连接 → 101 + 首帧 2 ms + 快照 66/67 → 开 B（66/67）→ 第 8 轮（11 events：67..77；A/B 均 77/78、assistant 7/rev7、文本「实时流八」、@75）→ 取消 B → 第 9 轮（8 events：78..85；A 85/86、assistant 14/rev14、文本 8、@83；B 冻结 77/78）→ not-found → invocation-unavailable → 401 → 403 → 重复 streamId 1008 → 同视图重连（快照 85/86、rev14）→ close 1000 | `final/01..12`、`p05-F01/F03/F05/F09/F12`、round 8–9 JSON |
| **23:14:50–23:16:50** | **最终 HAP mock**：connect（快照 4/5）→ 开 B → 两流推进 → 取消 A（late 1；B 继続）→ error/end/binary/64/256/1024 KB → close 1008 → 重连 close 1001 → 重连 duplicate → 1008 | `final/13..20`；`mock/final-state-01..06` |
| **23:17:11–23:17:19** | **最终 HAP `--no-pong`**：6 s 已连接；t=5009 ms Ping 无 Pong；t=9039 ms 传输断开；close 0 link down + error 200/0；计数冻结 | `final/21/22`；`mock/final-state-07-nopong.json` |
| **23:17:50–23:18:01** | 停止 mock → 重启真实 DSH 3092；列表刷新（23:17，7 条）；重连快照 85/86 + end-seed → 86/87；收尾 | `final/23/24`、`p05-F23/F24` |
| 23:18 | 采集 hilog（`hilog.063..069*.gz`，61 行 `DshRemoteMux`/`DshRemoteNative`） | `final/hilog-excerpt.txt` |

**样本/计数核对（最终 HAP）**：
- 第 8 轮 prompt 输出：`userMessageSeq=71, assistantMessages=[seq 75, "实时流八", len 4, sha 65af96…], turnEndKind=completed, stateAfter.cursor=77, newEventSeqRange=[67,77]`。
- 第 9 轮 prompt 输出：`userMessageSeq=82, assistant seq 83 "实时流九", range [78,85], stateAfter.cursor=85, completed`（设备 A：cursor 85/records 86）。
- 设备端 `已发`：connect=2（open control+follow）→ open B=3 → cancel B=4 → error 场景=5/6 → dup=7；mock 场景：2 + openB + cancelA + 7 场景 + close = 11（`final/17` 显示 已发 11）等。
- 重连/停止不会把旧事件带进新连接：新 WS 后 `resetForNewConnection()` 清计数器/流状态；`final/11` 显示 `文本帧 2 · 已发 2 · 快照 85/86 · 追加 0`；`final/24` 显示 `文本帧 3 · 已发 2 · 快照 85/86 · 追加 1（end-seed）`。

### 早期构建证据（`device/` 根目录，迭代参考）

- `ui-00-list-7-sessions.txt`/`p05-00…jpeg`：7 条列表（S_REF/S_STREAM/P0-04×5）。
- `ui-01..03`、`p05-01/02`：构建 1 冒烟（S_B）。
- `ui-10..ui-16`、`ui-13a/13b/14a/14b`、`p05-10..14`：构建 2（第 1–4 轮、并发、取消 B、close 1000、重连快照 41/42）。
- `ui-18..ui-28`、`p05-18..p05-27`：构建 3（第 5–7 轮、错误、鉴权、dup、close）。**文件名带 `final-hap` 的是构建 3 的候选，不是最终 HAP**。
- `ui-30..ui-40b`、`p05-35`：构建 3 mock（含 `--no-pong`）。
- `ui-41/42`、`p05-41/42`：构建 3 重启 DSH 后恢复。
- 注意：`ui-17-real-error-missing.txt`（23:03:58）是**构建 2** 上场景按钮 `enabled` 不刷新导致点击无效的失败记录（当时场景按钮 disabled，`已发` 仍 2）；同日 23:04:45 构建 3 修复。构建 3 的成功记录为 `ui-24/25`；最终 HAP 对应 `final/06/07`。构建 3 仍有“follow B 打开后『再开 follow B』按钮仍显示”的小问题，最终 HAP 修复（`final/14` 已不再出现）。

---

## 5. 复跑方式

```powershell
# 1) 单测 + 用真实 S_REF 帧回放纯 reducer
node --test tests/unit/*.test.ts          # 55 pass
node tools/native-p05/replay-reference.mjs # 38/38 -> artifacts/native/P0-05/reference/reducer-replay.json

# 2) 构建/安装（环境激活）
. .\scripts\env\activate.ps1
.\scripts\env\Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned
hdc -t 127.0.0.1:5555 install -r app\entry\build\default\outputs\default\entry-default-unsigned.hap

# 3) 真实 Host 阶段（runtime 已配对、真实模型）
node tools/e2e/start-dsh-web.mjs --host 2.0.1.3 --port 3092 --runtime "$env:TEMP\dsh-native-p04"
# 设备：列表「实时流自检」→ 连接 → 按 README 时间线点按钮；主机侧发 prompt（只发一次）：
node tools/native-p05/prompt.mjs --session session-2a9b76a5-0e27-41dd-a5b9-1ca715a8e469 --text "请只回复：实时流十" --wait-complete --out artifacts/native/P0-05/reference/device-s-stream-round-10.json

# 4) 同源 mock（先停 DSH；mock 与 DSH 不能同占 3092）
node tools/e2e/stop-dsh-web.mjs --runtime "$env:TEMP\dsh-native-p04"
node tools/native-p05/mock-mux-server.mjs --host 2.0.1.3 --port 3092 --state artifacts/native/P0-05/mock/final-mock-state.json
# 设备：连接 → 开 B → 取消 A → 场景按钮（error/end/binary/大帧/close/dup）
# --no-pong 心跳缺失：
node tools/native-p05/mock-mux-server.mjs --host 2.0.1.3 --port 3092 --state artifacts/native/P0-05/mock/final-nopong-state.json --no-pong

# 5) 恢复真实 Host；mock 自测；Mock 文档
node tools/e2e/start-dsh-web.mjs --host 2.0.1.3 --port 3092 --runtime "$env:TEMP\dsh-native-p04"
node tools/native-p05/mock-selftest.mjs      # 27/27（用临时端口，不碰 3092）
```

设备操作（见 `scripts/env/evidence/emulator-help.txt`）：`Emulator -instance dsh_remote_api26 -uiLayout -i` 取 id；`-click <id>` 或 `-click "<x> <y>"`；`-slide "15 660 500"`（Scroll 控件内拖拽，控制滚动）；`hdc … snapshot_display -f /data/local/tmp/p05-frame.jpeg` + `file recv` 截图。**id 点击前先确认控件在 Scroll 视口内（top 300..2100）；`-click` 对滚动外元素会“成功”但无效果**（本会话曾踩坑）。

**hilog 采集**：`hdc -t 127.0.0.1:5555 shell "for f in /data/log/hilog/hilog.06[3-9]*.gz; do zcat $f; done"` → 过滤（大小写敏感）`DshRemoteMux|DshRemoteNative` → `device/final/hilog-excerpt.txt`（61 行；窗口 22:56:06–23:17:58；仅 code/count/布尔/毫秒；无 cookie/token/帧值）。

---

## 6. 安全/脱敏复核

- **Cookie/令牌/owner-url/配对码/API key 未入库**：`prompt.mjs`/`reference.mjs`/mock 只从 `%TEMP%\dsh-native-p04\owner-url.txt` 读入内存；`grep` 扫 `artifacts/native/P0-05` + `tools/native-p05`：命中仅为代码/文档中 `owner-url` 字样与 `prompt.mjs` 的变量名，**无值**（无 `v2.…`、`dsh-remote=<value>`、Bearer 值、`NP_API_KEY` 值）。
- mock state：`handshakes[].cookieName` 只有 `dsh-remote-*`（掩码）；无 Cookie 值/Sec-WebSocket-Key 值；`headerNames` 只有名字。`selftest` 的 8 个合成 cookie 值扫描 0 命中（`mock/node-selftest.json`）。
- 设备截图/dump：只含 `session-2a9b76a5-…` 等测试会话 id、测试 cwd（`%TEMP%\dsh-p0-test\native-p04\…`，仅列表截图中出现；与 P0-04 同口径，红队当时判 LOW/可接受）；实时流自检页无 cwd 路径、无凭据。
- hilog：61 行仅 `mux headers: count=3 accept=true extensions=false protocol=false` / `mux ws open: http=101` / `mux ws closed: code=…` / `mux ws error: code=… data=401|403|0` / `native list loaded` 等。
- 测试数据为隔离 runtime；模型 prompt 均为短测试句；`NP_API_KEY` 引用只在 `%TEMP%` 隔离 home。测试会话/临时文件收尾见 §7。

---

## 7. 清理与保留

- 保留运行中：真实 DSH 3092（`start-dsh-web.mjs` 重启后 PID 约 24392 的 launcher/子进程；`%TEMP%\dsh-native-p04` runtime）。**未停**，供后续 P0-06/P0-07；如需关闭：`node tools/e2e/stop-dsh-web.mjs --runtime "$env:TEMP\dsh-native-p04"`。
- 已停：mock 进程（`--no-pong` 及普通 mock）已 kill；端口 3092 现为真实 DSH。`tools/native-p05` 的测试 session（S_STREAM/S_REF）留在隔离 runtime（列表 7 条）。**不要**给 S_REF 发 prompt（参考已封存）；S_STREAM 可继续用。
- 未触碰：3080/3082 既有实例、真实用户 `DSH_HOME`、`%TEMP%\dsh-remote-e2e`、P0-04 夹具（S_B 等仅被 S_B 冒烟/restore 影响，见 §2/§3；P0-04 验收记录已锁定快照，不回写）。
- 临时文件：`%TEMP%\p05-ui.txt`、`p05-hilog-raw.txt`、`p05-build.log` 等仅本机临时（不入库）；`artifacts/native/P0-05` 全部入库。**`*.log` 被 `.gitignore`**：mock 的 server 日志已复制为 `*-log.txt` 入库（`final-mock-server-log.txt`、`final-nopong-server-log.txt`、`device-mock-server-log.txt`、`device-nopong-server-log.txt`、`selftest-server-log.txt`、`selftest-console-log.txt`），原始 `.log` 仅本地；证据以 JSON/txt 为准。
- **未动** `docs/native-acceptance.md`（红队写入）；`docs/native-workspace.md` 的 P0-05 行仅加注记（不勾选，待红队复核）。

---

## 8. 限制 / 未证（必须保留在验收）

1. **压缩（MUX-06）**：ArkTS Network Kit WebSocket 不暴露 `permessage-deflate` 请求开关 → 设备未 offer、无 `Sec-WebSocket-Extensions`、全程未压缩文本可工作；**压缩协商成功（压缩帧）/协商失败降级路径未在设备触发**。参考 mock 自测（offer→不回应扩展→未压缩可用）与 P0-02 Node wire deflate（非原生）。
2. **帧上限**：只测到 1,048,672 B 单文本帧可解析；Host `ws` 默认 `maxPayload=100 MiB`、服务端 outbox 1 MiB 背压等未在设备压测；原生未设自定义帧上限（若需防大帧内存，应后续加限/流式解析）。
3. **畸形帧/未知帧**：仅单测覆盖；未在设备注入服务端畸形 JSON、未知 value 类型、未知 streamId item（`unknownStreamFrames`/`malformedFrames` 在全部设备样本为 0；取消后迟到帧走 cancelled 丢弃路径而非未知 streamId 路径）。真实 Host 只在重复 open/非法客户端帧时回 1008；`1009`、`1011`、`1003` 未触发。
4. **真实 Host 的 `end` 帧**未观察到（`session/control`/`session/follow` 为无限流，正常结束只在 shutdown）；`end` 由同源 mock `mock/end` 验证，真实 Host 的 1008/1000/1001 与 error 已验证。
5. **control 投影**：Host 重启后 `session/control` baseline 的 projections 数量会变化（新进程缓存冷：0 或 1 个；随后 projection 如常；旧构建首连为 6 个）。本项只记录连接与 reducer（baseline/projection/变更项），**不**把 projections 值当会话真值；全量 control 基线值未逐项对账（P0-04 已用 `session/list` 对账）。
6. **UI 小瑕疵（最终 HAP）**：
   - `--no-pong` 时 SDK 先发 close(code=0,"The link is down") 再发 error(200,data=0)；`handleSocketError` 在 `isConnected=false` 时把状态标题改为「连接失败」并覆盖 close 文本；日志仍保留 `WS closed code=0 reason=The link is down`，`文本帧 18` 冻结（`final/22`）。语义是传输断开（无 close 帧），不是应用层 close 码。
   - 取消后按钮隐藏依赖 `@State`；`再开 follow B` 已修（最终 HAP `final/14` 不再出现）；取消 follow 后按钮隐藏（最终 HAP `final/04`/`final/05`）。`SmallButton(enabled)` 等值参数在部分已创建节点上可能不随状态更新，但 handler 内均有 guard（`isConnected`/`cancelled`/`follow2Id` 等），点击不会重复开流/重复取消。
   - `重置` 顶部按钮实际作用=关闭 WS（不是清状态）；重连时 `resetForNewConnection()` 清计数。
   - 取消后 `取消后迟到` 在真实 Host 为 0（未观察到迟到帧），mock 为 1（+200 ms late item 被忽略）。
7. **@Builder 值参数陷阱**：本轮踩坑并修复两次（场景按钮 `enabled`、`再开 follow B` 条件）；最终 HAP 的 UI 证据在 `device/final`。较早 `device/ui-17` 等为修复前尝试，不能当作最终 HAP 证据。
8. **范围**：仅 1 个 origin（`2.0.1.3:3092`）、1 个实例、1 个 provider；模拟器（非真机）；无弱网/丢包/代理/多网卡；未测 TLS/wss（隔离实例 http）；未测跨域（协议同源，401/403 栅栏已测）；`workspace/follow`、`observeState`、`session/observeEvent`、`$events` 未在设备测（P0-06 才用 prompt/stream 更大范围）。
9. **测试用量**：S_STREAM 设备 9 轮真实 prompt（round 1–9；其中构建 2:1–4、构建 3:5–7、最终 HAP:8–9）；S_REF 2 轮（p05-wire）；总计 11 轮真实模型（可能计费）；P0-04 已用 8 轮。测试会话/隔离 runtime 为临时资源。
10. **S_B 被改动**：构建 1 冒烟误选 S_B（当时列表无 S_STREAM），`follow(activate:true)` 使 Host 为其追加 `session/end-seed`（seq 21），S_B 从 21→22 events；其它 P0-04 夹具未动（S_REF/S_STREAM 为新建，5 条 P0-04 里仅 S_B 受影响）。P0-04 的既有证据是快照，不回改；若需复现用 `%TEMP%\dsh-native-p04` 数据。
11. **HAP 迭代**：最终 HAP 是第 4 次构建；P0-05 的 4 次构建都在本 README §2 有哈希/时间/差异；只有最终 HAP 的 `device/final/` 覆盖 MUX-01..07 主项；早期构建仅用作长对话/多轮补充（第 1–4 轮空会话、第 5–7 轮等）。
12. **S_STREAM 初始参考仅一次有效**：`reference/s-stream.json` 的 before（cursor 3 / 4 events）在首次 prompt 后不再成立；后续状态以设备清单 + `device-s-stream-round-*.json` 为准。`reference.mjs --snapshot` 只读回读可用于核对当时状态（本 README 的 round 8/9 对账来自 prompt.mjs 输出的 `newEventSeqRange`/`stateAfter`）。

---

*来源：lead 整合（P0-05）；mock：p05-mock（task-9，27/27 自测）；真实 Host 参考/prompt 助手：p05-wire（task-10，S_REF 76/76）；纯 reducer/设备测试/本 README：lead。红队复核与本验收记录见 `docs/native-acceptance.md`（red-verifier 写入）。*

---

## 2026-12-20 P0 前置重评 addendum（只追加；不改原文/raw）

- **重评结论：P0-05 → 通过（有保留）**（原结论不变；2026-12-20 前置 P0-03/P0-04 重评收口后按原结论勾选 `[x]`；依据 [docs/native-acceptance.md](../../../docs/native-acceptance.md) §4AB / §4C）。
- **保留项照旧**：MUX-06 `受限`（设备不 offer deflate；压缩成功/失败未设备触发，仅无压缩工作）、仅验证接收 1 MiB 文本帧（>1 MiB 未压测）、畸形帧仅单测、真实 Host `end` 未观察、control 投影值未逐项对账、模拟器/单实例/单模型；原 §7/§9 的限制全部保留。
- **边界**：101/WS/快照等证据来自 P0-05 的 StreamProbeView（及 mock），**不等于当前 P2 对话 follow 已验收**；P2-06 发布/集成验证仍未完成。本次只追加文档，无新测试/构建，不改 raw/HAP/时间。
