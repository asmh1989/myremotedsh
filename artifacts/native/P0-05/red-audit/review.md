# P0-05 红队独立复核 — 实时流 `/api/remote.mux`（MUX-01..07）

> 复核者：red-verifier（独立于实现；不操作模拟器、不发 prompt、不停 Host、不 commit）
> 复核时间：2026-12-17 23:21–23:27（Asia/Shanghai）；对象：交付提交 `e5e2629`（P0-05 实现/证据）+ docs 回填 `c76cc30`
> 证据主入口：[`artifacts/native/P0-05/README.md`](../README.md)；清单：[`verification-plan.md` §3](../../P0-01/red-audit/verification-plan.md)
> **结论：通过（有保留）** —— verification-plan §3 的通过条件（MUX-01–04 已实测；MUX-05/06 至少按合同验证到的部分；MUX-07 做 401 与错误 Origin）逐项达到；无阻断缺陷；保留项见 §5，**MUX-06 为 `受限`**，不得写成“压缩已验证”。**P0-03/P0-04 仍部分通过（有保留），不因本条复核升级；§0.3“前一项未通过不做后一项的通过声明”的依赖说明见 §7。**

---

## 1. 复核范围与方法（只读）

- **未做**：未操作模拟器/未点 UI/未 `hdc install`/未重启或停止 3092/未发 prompt/未写 session/未改任何 P0-05 作者证据/未 commit。只读设备事实用 `hdc bm dump`；只读 Host 用 `node tools/native-p05/reference.mjs --snapshot <S_STREAM> --out artifacts/native/P0-05/red-audit/s-stream-snapshot-readonly.json`（owner RPC 仅 `session/list`+`session/events`+`session/state` 读取，输出只落 red-audit；未 follow、未 prompt）。
- **做的**：读 README、24 份 `device/final/*.txt`（关键状态逐条断言）、7 张截图（实看 `F03`、`F09`）、`hilog-excerpt.txt`、mock final state 01–07、`reference/*`；重跑单测；独立增量 build；独立泄漏扫描（含 runtime 只读取值，不打印）；独立 JSON/计数/seq 复算；代码只读审计（`stream.ts`/`NativeMuxClient.ets`/`StreamProbeView.ets`）。
- 产物（均在 `artifacts/native/P0-05/red-audit/`）：`consistency-checks.cjs/.txt`（97 行、**93 ok / 0 FAIL / exit 0**）、`leak-audit-p05.cjs/.txt`、`unit-tests.txt`、`build-check.txt`、`device-facts.txt`、`s-stream-snapshot-readonly.json`、本文件。

## 2. 交付提交与工作树

| 项 | 复核结果 |
|---|---|
| 交付提交 `e5e2629` | 完整 `e5e2629fc91db73147483d3047c3b01040dca968`，`feat(native): P0-05 native mux websocket stream probe`，2026-12-17 23:20:24 +0800，父 `c037b67`；`git show --stat`：**151 files changed, 100,336 insertions(+), 84 deletions(-)**（`stream.ts` 904 行、`NativeMuxClient.ets` 396 行、`StreamProbeView.ets` 1275 行、`stream.test.ts` 278 行、`tools/native-p05/`、`artifacts/native/P0-05/` 等；`docs/native-acceptance.md` 不在本提交） |
| docs 回填 `c76cc30` | 完整 `c76cc30f3677b0f567c0edc776ce86ae1d1ca7bb`，`docs(native): record P0-05 delivery and capabilities`，23:20:49 +0800，父 `e5e2629`；**3 files changed, 31 insertions(+), 7 deletions(-)**：`artifacts/native/P0-05/README.md`、`docs/native-capabilities.md`、`docs/native-workspace.md`（P0-05 仍 `[ ]` + 待红队复核注记） |
| 工作树 | red **23:21:18** 复核：`HEAD=c76cc30`，`git status --short` **0 行** / `-uall` **0 项**（clean）。此后 lead 已开工 P0-06（`?? app/entry/src/main/ets/core/protocol/run.ts`、`?? tests/unit/run.test.ts`）且 red 写了 `red-audit/`；这些是复核后的 P0-06/红队产物，不属 P0-05 交付状态，也不是 P0-05 的未提交实现 |

## 3. HAP / 设备 / 构建绑定（独立核对）

- **HAP**：`app/entry/build/default/outputs/default/entry-default-unsigned.hap` = **2,126,368 B**、mtime **2026-12-17T23:12:25.7762490+08:00**、SHA-256 **`F73017A2E1E4D6A9E0E13C80C2231AD8C7DAA9EAE3F6DA5EAD2FA1975C5140EE`** → 与 README/任务描述一致（`device-facts.txt`）。
- **设备（只读 `bm dump -n com.asmh1989.dshremote`，23:21:27）**：`versionName 0.1.0` / `versionCode 1000000` / `appSignType none` / `debug true`；`installTime 1797515339464 = 21:48:59.464`；**`updateTime 1797520345539 = 23:12:25.539 +08`**；hdc target `127.0.0.1:5555`；`3092=listen(PID 24392)`、`3093=none`（与 README “约 24392 / 3093 无监听”一致）。
- **时间绑定观察（低，不阻断）**：设备 `updateTime`（23:12:25.539）比 HAP mtime（23:12:25.776）**早 0.237 s**（P0-04 是 updateTime 晚 2.6 s）；按主机/模拟器时钟偏移或安装开始时点解释。最终证据最早为 23:12:48（`final/01` 生成时间）/ 23:12:44.039 WS open（hilog/open 行），全部 24 份 dump 在 23:12:48–23:18:02；HAP 与设备包名/版本/签名一致，**不构成替代 HAP 疑点**，建议 lead 在 README §2 附一句说明即可。
- **源码/构建**：`app/entry/src/main/ets` 最新 mtime **23:12:14.280**（`StreamProbeView.ets`）< HAP 23:12:25.776；`tools/native-p05/replay-reference.mjs` 23:18:28 晚于 HAP，但它是证据/回放工具（不在 App 运行路径，交付提交含）。red 独立跑 `Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned`：**exit 0、`BUILD SUCCESSFUL in 1 s 750 ms`、33 tasks（15 executed / 18 up-to-date）、build 前后 HAP 字节不变**（`build-check.txt`；**非 clean-room**）。
- **早期构建隔离**：`device/` 根是 4 次构建迭代的早期证据（README §2 有哈希/差异；`ui-17-*` 为构建 2 按钮 disabled 的失败尝试）；red 确认 `device/final/` 恰为 24 个文本 + 7 jpeg + hilog，**不含 ui-17**；MUX-01–07 主项全部绑定 `device/final/` 最终 HAP 证据。`hilog-excerpt.txt` 共 66 行 = 5 行注释 + **61 行日志**（final-HAP PID 24254 自 23:12:27 起；与 README/任务一致）。

## 4. 独立复算与抽样

- **单测**：`node --test tests/unit/*.test.ts`（node v24.15.0）→ **tests 55 / pass 55 / fail 0 / skipped 0，exit 0，wall 0.24s**（47 既有 + `stream.test.ts` 8 test；`unit-tests.txt`）。8 个 test 覆盖 `parseFollowValue` 合法/畸形/event/assistant-stream/unknown、follow reducer 快照/去重/缺口/修订/文本/终止态、control reducer、UTF-8 字节数。
- **最终设备证据（24 dump，逐条断言见 `consistency-checks.txt`）**：`01` 101（23:12:44.039）+3 响应头+首帧 2 ms/2231 B+快照 66/67；`03` 第 8 轮 A/B 均 **77/78/11 events/assistant 7(start1/chunk5/end1)/rev7/文本 4「实时流八」/committed@75**；`05` 第 9 轮 A **85/86/19/14(2/10/2)/rev14/文本 8「实时流八实时流九」/committed@83**，B 冻结 **77/78/11/7/4/@75**、`cancelled`；`06` `session/not-found`；`07` `gateway/invocation-unavailable`；`08` 401、`09` 403（主 WS `文本帧 74`/`已发 6` 不变）；`10` 重复 streamId → WS **1008 `invalid Remote stream request`**；`11` 同视图重连 → 新快照 85/86、revision 14、计数归零；`12` 客户端 **1000 `p05-leave`**；`13` mock 首帧 23 ms/102 B、快照 4/5；`16` 取消 A 后 `取消后迟到 1`、A 冻结 18/19/+14、B live **14/15/+10、assistant 20(5/10/5)/rev20/文本 85/@14**、control projection 13 帧；`17` **文本帧 202（max 1,048,672 B）· 二进制 1**，`mock/end` end 帧 ✓、`mock/error` ✓、binary 177 B 标记协议异常不解析、大帧 65,630 / 262,239 / 1,048,672 B；`18` 1008 `mock policy`、`19` 1001 `mock peer left`、`20` 1008；`21/22` `--no-pong`：已连接 6 s、`WS closed code=0 reason=The link is down`、UI 标题 `连接失败`、文本帧冻结 18；`23` 重启后列表 7 条；`24` 重连快照 85/86 → 追加 1 → **86/87**。**93 条断言 0 失败。**
- **Mock state 复算**：`final-state-01`：101；`hasCookie=true,cookieCount=1,cookiePrefixDshRemote=true,cookieName="dsh-remote-*",dshRemoteCookieCount=1,hasOtherCookie=false`；`origin=http://2.0.1.3:3092`、`host=2.0.1.3:3092`、`originHasPort=true`、`originAuthorityEqualsHost=true`；`hasUpgrade/Connection/SecKey=true`、`secVersion=13`；无 extension/protocol；响应头恰 `connection,sec-websocket-accept,upgrade`；**客户端帧全 `masked=true`**；**无 Cookie 原值/`Cookie:` 头值**。`02`：clientCancels=1、lateAfterCancelSent=1；`03`：sent 类型 `item 200 / pong 14 / error 2 / end 1 / binary 1`、clientUplinkItems/Ends/Binary=0（流只发 open/cancel 控制帧）；`04` 1008 `mock policy`；`05` 1001 `mock peer left`；`06` protocolErrors≥1 + 1008；`07` pingsReceived=1（t=5009 ms、replied=false、noPong=true）/pongsSent=0 / closes[0] t=9039 ms `by:transport` / activeConnections=0。
- **真实参考与回放**：`reducer-replay.json` **38/38 pass**（follow 37 帧全部 applied、control 23 帧全部 applied）；`s-ref-frames.json` reconciliation **76/76 allPassed**，frameCounts `totalInbound=60 = follow 37 + control 23`、otherInbound=0、outbound 2 text + 1 close；`mock/node-selftest.json` **27/27**。
- **第 8/9 轮 Host 输出对照**（`reference/device-s-stream-round-8/9.json`）：round8 `请只回复：实时流八`、user 71、assistant 75（文本同）、`newEventSeqRange [67,77]`、cursor77；round9 `请只回复：实时流九`、user 82、assistant 83（文本同）、`[78,85]`、cursor85 → 与设备 A/B 的 11/19 event、assistant 7/14、`committed@75/83`、文本 4/8 逐项一致。`reference/s-stream.json` before = cursor 3 / 4 records（初始构建 2 快照 3/4 与之一致）。
- **只读当前快照（red 自查，非设备证据）**：S_STREAM `cursor 86 / eventCount 87`，最后事件 **`session/end-seed` seq 86**，`eventTypes["session/end-seed"]=2`（seq 66、86），state `running=false` → 佐证 README“重连快照 85/86 → end-seed → 86/87”的类型判断（`final/24` 只记了 `event seq 86`，未含 type）。**未发 prompt / 未 follow。**
- **代码只读审计**：`NativeMuxClient.ets`：URL 仅由 paired origin 派生 + `/api/remote.mux`；Cookie 仅从 exact-origin 凭据取 `pair` 并仅在 `options.cookie` 为真时设置；`proxy:'no-proxy'`、`supportOriginPort: options.originPort`、`pingInterval/pongTimeout`；`headerReceive` 只上报 `count/accept/extensions/protocol` 布尔，`hilog` 仅 code/count/duration，**不打印 Cookie/header 值/帧文本**。`StreamProbeView.ets` 只发 mux `open/cancel/close` 与 `mock/*` 只读场景帧（UI 明示“不发 prompt”）；`git grep` 提交 `e5e2629` 的 `app/entry/src/main/ets` 对 `session/prompt|session/cancel|session/create|session/delete|workspace/archive|/api/session/prompt` 仅命中 `stream.ts:6` 一行注释（无调用；当前工作树随后已含 P0-06 新文件，不在本结论内）。`stream.ts`：严格校验，畸形→`malformed` 不猜；event `seq<=cursor` 计重复、缺口计数但保留以便快照修复；assistant revision 连续/缺口显式；终止态（error/ended/cancelled/socket-lost）显式。观察（低）：`markFollowCancelled` 可覆盖已 error/ended 状态（仅 UI 本地取消路径）——非阻断。

## 5. MUX-01..07 判定（red）

| ID | 判定 | 依据摘要 | 保留 |
|---|---|---|---|
| MUX-01 握手 | **已实测** | 设备→真实 Host：101、响应头 3 个（accept=true、无 extensions/protocol/set-cookie）；mock 同源握手录得实际请求头存在性：Cookie 恰 1 个 `dsh-remote-*`、无其他 cookie；Origin `http://2.0.1.3:3092` 含端口且 authority==Host；无 ext/protocol offer；客户端 masked | 请求头值只记存在性（符合红线）；401/403 失败握手未抓 HTTP 状态行（见 MUX-07） |
| MUX-02 101 后业务数据 | **已实测** | 101 后 2–30 ms 首业务帧；首帧可解码（control baseline 2231 B / 快照）；快照 66/67 与参考一致；第 8/9 轮 prompt 输出 range/seq/cursor/文本逐项一致；真实 S_REF 帧回放 38/38（**仅纯 reducer 逻辑验证，非设备证据**） | 无 |
| MUX-03 生命周期 | **已实测**（真实 Host 的 `end` 除外） | 打开→首帧→快照→增量（去重 0/缺口 0）→not-found/未知 endpoint 错误→客户端取消→（mock）`end`→关闭码 1000/1001/1008；streamId 唯一并与首帧对应；重复 streamId 整条 WS 1008；取消后 A 无帧、mock 迟到 item 忽略=1；无未处理异常 | **真实 Host `end` 未观察**（仅 mock）；1003/1009/1011 未触发；服务端取消后的资源释放未直接观测（仅“无帧”+mock activeStreams/连接计数） |
| MUX-04 并发两流 | **已实测** | 真实 Host A/B 同开都走完第 8 轮（77/78/11/7/rev7/4字）；取消 B 后第 9 轮 A 85/86/19/14/rev14/8字，B 冻结 77/78/11/7/4；mock 取消 A 后 `late-after-cancel` 忽略、A 冻结、B 继续 14/15/+10、control projection 13 帧；无串流 | 真实 Host 无“取消 ack/资源释放”字段（同上） |
| MUX-05 帧形态/限制/心跳 | **已实测（边界按合同部分）** | 文本 JSON 全可解码；mock binary 175 B payload/177 B 帧→`二进制 1`、标协议异常、不解析、后续仍可用；64/256/1024 KB 大帧 65,630/262,239/1,048,672 B 全 `JSON.parse` 成功（unknown/malformed=0）；mock 正常 Pong 长活；`--no-pong` 5 s Ping 未回→t=9039 ms transport 断；close 1000/1001/1008；hilog/设备一致 | **>1 MiB / 100 MiB 未压测**；服务端畸形帧/未知 streamId 仅单测、未设备注入；1003/1009/1011 未触发；`--no-pong` 时先 close(0,'The link is down') 再 error(200,0)，UI 标题被 error 覆盖为「连接失败」（日志保留 close，语义为传输断开） |
| MUX-06 压缩协商 | **受限（合同允许的“部分”）** | 设备不 offer `permessage-deflate`（mock 握手 `hasSecWebSocketExtensions=false`；响应无 `Sec-WebSocket-Extensions`）；**无压缩文本 JSON 全程可工作（含 1 MiB 帧）**；mock 自测：客户端 offer deflate → 服务端不扩展；P0-02 Node deflate 仅作参考。**未关闭 Host 安全策略** | **受限**：设备端压缩协商成功（压缩帧）与失败降级路径未触发；不得写“压缩已验证”；最小下一步：若后续 Network Kit 暴露/另一客户端可 offer deflate，再在设备复测；否则保持受限记录 |
| MUX-07 鉴权边界 | **已实测（按合同/设备错误形状）** | 无 Cookie 探测 → `error code=200 data=401`；`supportOriginPort=false`（Origin 无端口）→ `error code=200 data=403`；主 WS 仍已连接、**文本帧 74 / 已发 6 不变**，之后仍可收流/重连；`hilog` 在 23:13:53.174/23:14:05.377 只有 `mux ws error`、无 `mux ws open`/`mux headers`；探测连接自动 dispose；无跨源凭据（URL/Cookie exact-origin） | 失败握手未直接抓 HTTP 状态行/Host 侧拒绝日志；“未 101、未建业务流”由无 open 日志+主 WS 计数不变+错误 code/data 支撑（README/设备 UI 一致） |

**红线核对**：非 101 单独判过（业务帧/快照/增量/prompt 对照均实测）；非 Node 参考冒充设备（设备实测为主，Node 仅 Host 真相/纯 reducer 校验）；**回放录制帧仅用于 `stream.ts` 纯 reducer 验证，不冒充设备流**；未改 Host 信任/Origin 策略（401/403 是每连接参数 `cookie:false`/`originPort:false` 的探测，主 WS 不变）；压缩不静默通过，写 `受限` 给最小下一步。

## 6. 泄漏/证据卫生（独立扫描）

`leak-audit-p05.cjs` → `leak-audit-p05.txt`：仓库文本 **645** 文件（含 acceptance/red-audit；排除 .git/node_modules/oh_modules/entry-build/.hvigor）加载 **227 个去重已知秘密值**（owner-token 3、credential-secret 9、cookie-fingerprint 106、deviceId 104、anonymous-user-id 3、generic 2；来自 `%TEMP%\dsh-native-p04`、`dsh-remote-e2e*`、用户 `.dsh/.credentials.yaml` 的 `refs.NP_API_KEY`）→ 字面量命中 **0**。**P0-05 128 个文本文件**（含 red-audit）高风险模式（sk- / Bearer / dsh-remote-* 长值 / Cookie header / token= / pairing code / apiKey 赋值 / owner-url）**0 命中**；mock state 中 raw cookie/auth 值 **0**；P0-05 无 `C:\Users\sun` / `AppData\Local\Temp` 环境路径 **0**；`hilog` 61 行敏感模式 **0**；与作者扫描结论一致。值数量比 P0-04 的 139 增长，是 runtime 新增隔离凭据/设备指纹（P0-05 mock/多次配对），非仓库泄漏。**未发现任何秘密/真实用户数据进入仓库**；`%TEMP%\dsh-native-p04` 等 runtime 凭据仍在仓库外，留待最终清理。

## 7. 结论、保留项与建议

- **结论：通过（有保留）**。verification-plan §3 通过条件逐项满足；MUX-01–04、07 已实测；MUX-05 合同部分充分；**MUX-06 按计划允许写 `受限`**（不静默通过）；无 must-fix。
- **必须保留的保留项（不得在验收/宣传中写成无保留通过）**：① **MUX-06 受限**（设备不 offer deflate；压缩帧/协商失败路径未实测；仅无压缩可用 + mock/Node 参考）；② MUX-05：>1 MiB/100 MiB 未压测、服务端畸形帧/未知 streamId 仅单测、1003/1009/1011 未触发、真实 Host `end` 未观察（mock）、`--no-pong` close(0)+error(200,0) 语义/UI 标题覆盖；③ control projections 值未逐项对账、基线数量随 Host 缓存变（0/1 vs 旧构建 6），`workspace/follow`/`observeState`/`$events` 未设备测；④ 401/403 失败握手未抓 HTTP 状态行/Host 拒绝日志（按设备错误 code/data+无 open+主 WS 不变）；⑤ 模拟器非真机、单 origin/单实例/单 provider、无弱网/TLS/跨域；⑥ 真实 Host 取消后服务端资源释放未直接观测；⑦ Host restore `activate:true` 追加 `session/end-seed`（S_STREAM 85/86→86/87；S_B 构建 1 21→22 已披露；P0-04 快照证据不回改）；⑧ 4 次 HAP 迭代（只有最终 `F730…` 的 `device/final/` 作主证据）；11 轮真实模型（设备 9 + S_REF 2，可能计费）；⑨ `updateTime` 比 HAP mtime 早 0.237 s（时钟/安装时点，低）。
- **依赖/顺序声明（重要）**：verification-plan §0.3 写“前一项未通过不做后一项的‘通过’声明”。当前 **P0-03、P0-04 均为部分通过（有保留）**（见 §4A/§4B）；本条只对 **P0-05 自身 MUX-01..07 的 §3 条件** 给“通过（有保留）”，**不升级 P0-03/P0-04，也不代表前置保留项已收口**。lead 在 workspace/总表处理时二选一并写明：**(a)** 把 §0.3 当建议性顺序 → 可 `[x]` P0-05 并注「通过（有保留）；前置 P0-03/P0-04 仍部分通过」；**(b)** 严格按 §0.3 门禁 → 暂保持 `[ ]`，注「P0-05 自身条件通过（有保留），待前置 P0-03/P0-04 收口」。**red 建议 (b) 或 (a) 均须带注；不写成无保留 `[x]`。** 本次不改 `docs/native-workspace.md`（由 lead 写）。
- **给 lead 的可选 low 文档补充（不阻断）**：README §2 可加一句 `updateTime` 0.237 s 早于 HAP mtime 的说明；`final/24` 的 `event seq 86` 类型 `session/end-seed` 已由 red 只读快照佐证（`red-audit/s-stream-snapshot-readonly.json`）；401/403 的“未 101”依据可写明是 hilog 无 open + 主 WS 计数不变量（非抓包状态行）。
- **给 lead 的需补项**：无阻断补证。后续：保留 P0-03/P0-04 状态；如需把 MUX-06 从 `受限` 升为“已验证”，按 §5 最小下一步补设备端 deflate 协商/压缩帧；若后续进入 P0-06，请继续保留本条的保留项；交付/回填 commit 已核对（`e5e2629`/`c76cc30`），等 lead 的 docs 回填 commit 后再回填 SHA。

---

*复核产物：`review.md`（本文件）、`consistency-checks.cjs/.txt`、`leak-audit-p05.cjs/.txt`、`unit-tests.txt`、`build-check.txt`、`device-facts.txt`、`s-stream-snapshot-readonly.json`。*
