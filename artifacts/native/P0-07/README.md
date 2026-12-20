# P0-07 — 恢复与故障注入（REC-01..09 / Host 重启 / 身份撤销）

> 状态：**红队终审：通过（有保留）**（2026-12-18 00:37 +08；首轮严格按 §5 字面为部分通过（有保留），保留为审计轨迹；见 §9）。**lead 00:31 接受 4 项例外并永久披露、不补测（§7.8）**：REC-01 非物理回执前断网、草稿文本输入/保留未实测、REC-07 合成再投递、P0-06 RUN-06 旧页未覆盖→重开；**MUST-1 / MUST-2 已修并关闭**；T3 仅 A/B、T4 部分、**P0-07 workspace 保持 `[ ]`，P0 未完成、不得把原生设为默认**。验收以 [docs/native-acceptance.md](../../../docs/native-acceptance.md) §4E 为准。
> 本 README 记录作者侧证据、自检与披露；独立复核与验收结论以红队写入的 [docs/native-acceptance.md](../../../docs/native-acceptance.md) §4E 与 [docs/native-workspace.md](../../../docs/native-workspace.md) 为准。当前 P0 未完成，**不得把原生设为默认**。
>
> 交付提交：`28472101e6b1ecb31acbdc539a5f835eee7f1ea9`（`feat(native): P0-07 recovery and fault injection probe`，2026-12-18 00:16:26 +08；见 §11）。本轮所有设备实测均来自同一最终 HAP：`entry-default-unsigned.hap` SHA-256 `85304A11CD0CF683E42491DF61C1B1A4D5330917D512BEA35792825735734B46`，2,603,472 B，mtime 2026-12-18 00:04:04.947（见 [`hap-facts.txt`](hap-facts.txt) 与 [`build-log.txt`](build-log.txt)）。

## 0. 结论摘要（作者侧）

- **结果**：REC-01..09 均有最终 HAP 的设备证据（完整索引 §3；逐场景时间线 §4）；Host truth 只读对账见 §5；**未发现重复执行、串会话、数据丢失或凭据泄漏**。
- 9 个场景实际跑通的覆盖：
  - REC-01 回执未知 → 不自动重发 → 最终恰 1 条；**方法为 20 ms 客户端回执窗口注入**，之后真实断网一次（详见 §4.1 与 §7 保留）。
  - REC-02 流中途**真实断网**（飞行模式，eth0 无 inet/无路由）→ 断线前已收 1047 个增量、+2574 字（最终 1077 字）；恢复后同一 `rpcId` 恰 1 次、最终 assistant 文本长度/哈希与 Host 一致、seq 对账 `lost 0 / duplicate 0`。
  - REC-03 退后台 35.4 s → 回前台强制 epoch next、重订阅、回读；35 ms 收到新快照，对账通过；**不计入 outage/recover 计数**。
  - REC-04 A 长回复生成中切到 B（1.15 s 内）→ B 快照 0 事件、未出现 A 内容；B 短提示完成后切回 A → A 快照 cursor 19 / 20 records、assistant 1133 字，回 A 视图只出现 A 自己的内容（`wrongSession 0`）。
  - REC-05 / REC-08 Host 停止 122.6 s，完整 7 次回退：`804 / 1609 / 3516 / 6533 / 13589 / 24837 / 28835 ms`，上限 `1/2/4/8/15/30/30 s`（均 ≤ 上限且落在 80–100% 区间）；Host 重启后自动恢复；**仅 Host 追加 1 条 `session/end-seed`**，用户/助手/回合计数不变，无重放。
  - REC-06 设备撤销：`deviceHub/requestLogout` → `{status:"completed", issuers:[{issuer:"client-remote-connection", state:"revoked"}]}`；设备列表 4→3；现有 WS 断开，重试 #1 收到 **WS 401** → `auth-expired`，停止重连（约 18 s 窗口内日志计数 50→50、重试冻结在 1）；Host truth 计数不变。
  - REC-07 用上一连接真实首快照（epoch 14）对当前 epoch 15 做合成投递 → generation gate 丢弃：`注入 1 · gate 丢弃 1 · 状态写入 0`，cursor 35 / records 36 不变；hilog 有 `REC-07 generation gate 丢弃旧帧`。
  - REC-09 断线期间写冻结：状态 `retrying`、写冻结文案；点击发送按钮被 `.enabled(false)` 拦住（无新 `send begin`）；恢复后不自动重放写。
- **保留/限制（必须先读 §7）**：REC-01 的回执未知来自客户端 20 ms 超时注入，不是物理回执前断网；草稿文本输入未能用模拟器注入触发 `onChange`，**按会话草稿保留仅代码审查/UI 字段呈现，未形成实测证据**；REC-07 为合成再投递（非网络迟到帧）；**P0-06 并入的 RUN-06 旧页在 P0-07 未覆盖（§7.7）**；auth-expired 后多个非发送按钮视觉上仍为可点、恢复文案仍为「断线中」；设备实测中途作者调试留下了额外的测试会话与 Edge 设备（§7.4）。
- **红队首轮（2026-12-18 00:17–00:31）**：**部分通过（有保留）**（严格按 verification-plan §5 字面）。独立复核：66/66 单测、独立增量构建 HAP 不变、独立解码 JSONL、268 条断言 0 FAIL、6 个 compare 独立重算全等；无重复执行/丢数据/串会话/凭据泄漏、无红线违反。列 3 项 §5 保留（REC-01 非物理回执前断网、草稿未实测、REC-07 合成）+ RUN-06 旧页重开 + MUST-1/MUST-2（LOW，已在本版修复）；详见 §9.1 与 [red-audit/review.md](red-audit/review.md)。
- **lead 决定（2026-12-18 00:31）**：接受上述 3 项 §5 保留与 RUN-06 旧页未覆盖为例外（永久披露、不补测；设备当前 auth-expired 且目标设备已撤销，补测需重新配对/恢复，且会改变已审计的设备末态）；理由与范围见 §7.8。最终状态仍以红队终审回填为准。
- **红队终审（2026-12-18 00:33–00:37）**：**通过（有保留）**（lead 00:31 决定 + `657aaff` MUST 修复 + red 终审复扫；首轮严格部分通过（有保留）保留为审计轨迹）。终审 `consistency-checks` **273 ok / 0 FAIL**、`docFindings=0`；MUST-1/MUST-2 关闭；4 项例外永久披露（不标已实测/已通过）；T3 仅 A/B、T4 部分；P0-07 workspace 仍 `[ ]`。详见 §9.3 与 acceptance §4E / [review.md](red-audit/review.md) §10。

## 1. 交付范围

应用代码（本 feat 提交包含）：

| 文件 | 作用 |
|---|---|
| `app/entry/src/main/ets/core/protocol/recovery.ts` | 纯逻辑：退避序列 `backoffDelayMs`（上限 1/2/4/8/15/30 s，**只向下抖动 20%**，永不超上限）、`checkRetryTicks`、`GenerationGate`、`belongsToSession`、`diffSequences`（added/missing/duplicate/lost/contiguous/cursor 校验）、`duplicateValues`。 |
| `app/entry/src/main/ets/views/RecoveryProbeView.ets` | P0-07 纯 ArkUI 自检页：状态机（idle/connecting/open-wait/live/retrying/auth-expired）、每次连接新 `NativeMuxClient` + `gate.next()` epoch、断线单任务回退、`session/follow` 先于快照、快照/事件/流式增量应用、`session/events` 回读对账、REC-07 旧代次合成投递、REC-01 两种发送（20 ms 超时 / 1500 ms 延时）、前台回查、写冻结。 |
| `app/entry/src/main/ets/entryability/EntryAbility.ets` | `AppStorage` 的 `appForeground` / `appForegroundTick`；`onForeground/onBackground` 递增 tick 并 hilog `Ability onForeground/onBackground tick=…`。 |
| `app/entry/src/main/ets/workspace/NativeWorkspacePage.ets` | 入口：`恢复与故障注入自检（P0-07）` 按钮、顶栏 `P0-07 恢复`；`RecoveryProbeView` 挂载。 |
| `tests/unit/recovery.test.ts` | 6 个单测：退避边界/抖动/上限、tick 校验、generation gate、session 归属、seq diff 正常与异常（missing/duplicate/lost/cursor）。 |

工具与脚本：`tools/native-p07/truth.mjs`（只读 Host truth：正式配对只读 RPC + 直接解码隔离 JSONL zstd 多帧）、`compare-truth.mjs`（前后 truth 计数/rpcId/seq 差）、`revoke-device.mjs`（一次性 headless Edge 打开 owner URL，同源 fetch `deviceHub/list` / `requestLogout`；输出脱敏 owner URL/token 与完整 deviceId）。

证据目录：`artifacts/native/P0-07/device/`（27 个 UI/文本 dump + 2 截图 + 3 段 hilog）、`host/`（7 个 truth JSON、6 个 compare JSON、revoke 与设备列表）、根目录的 `unit-tests.txt` / `build-log.txt` / `hap-facts.txt` / `sessions.txt` / `leak-scan.*`。

实现中修过的问题（如实记录，供复核）：① `Button.enabled(表达式)` 依赖普通字段时不会随状态刷新 → 改为 `@State` 就绪标志 + inline Button（配合 `@Builder` 按值参数不刷新的规避）；② 重连后旧 follow reducer 的 `socket-lost` phase 不随新快照回 live → 每次 `onMuxOpen` 重置 follow 状态；③ 回前台强制核对曾误计为一次 outage/recover 并覆盖断线基线 → 改为独立的 `fgCheckAt` 与「回前台基线」；④ 切会话时清空上一会话的 `sendText`/`lastSend*` 与对账文案，避免 B 的发送摘要残留在 A 视图。

## 2. 构建、单测与环境

- 构建：`powershell -File scripts/env/Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned` → `BUILD SUCCESSFUL in 7 s 856 ms`（仅 3 个既有 ArkTS warnings，无新错误）；HAP 见文首。`build-log.txt` 保存了构建输出。
- 单测：`node --test tests/unit/*.test.ts` → **66 tests / 66 pass / 0 fail**（`unit-tests.txt`；其中 `recovery.test.ts` 6 项；这是全量 unit 套件，不只是 P0-07）。
- 设备：HarmonyOS 模拟器 `dsh_remote_api26`（API 26，1320×2232，hdc `127.0.0.1:5555`），root 不可用（uid 2000）。
- Host：隔离 runtime `%TEMP%\dsh-native-p04`（`http://2.0.1.3:3092`；owner-url/token 只在 runtime 与临时内存，不入库）。P0-07 期间 Host 由 `tools/e2e/start-dsh-web.mjs` / `stop-dsh-web.mjs` 启停；最后一次重启后 `ready` 用时 2524 ms（`start-host.txt` 在临时目录，关键信息已写入 §4.5）。
- 最终会话：A `session-3357c086-fe03-492c-8405-0a4e006a4ee4`、B `session-bd3e1665-a45f-4645-b8da-e58b54a688d3`（`sessions.txt`）。`session/list` 在最终 A/B 创建后共 **22** 条（P0-06 结束时为 10 条；P0-07 调试/重装期间另建 10 条调试会话，未删除；见 §7.4）。
- 断网方法（可复现）：`ifconfig eth0 down` 在 uid 2000 下 **ioctl Permission denied**（实测无效）；`svc wifi disable` 对 eth0 路由无影响；最终用 **下拉控制中心 → 点击「飞行模式」**（`Emulator -slide "1150 5 1150 1600"` 可快速打开，`Emulator -click "528 1884"` 切换）。飞行模式开启后设备 `eth0` 无 `inet addr`、`/proc/net/route` 无默认路由；关闭后恢复 `10.0.2.15` 并自动重连。自动化时 `uitest uiInput swipe/click` 很慢（一次组合约 18–20 s），后续改用 Emulator CLI 手势（一次约 0.5–0.8 s）做 REC-02/REC-05 的断网；REC-01 首次使用 `uitest` 因此断网生效较晚（§4.1 如实记录）。

## 3. 场景与证据索引

| 场景 | 设备证据（`device/`） | Host truth（`host/`） | 结果 |
|---|---|---|---|
| 基线 / 准备 | `01-list.txt` `02-page-idle.txt` `03-created.txt` `04-live-A-base.txt` | `truth-before-rec04.json` | `01-list.txt` 为 **A/B 创建前 20 条**；`03-created.txt` 后 22 条（+2）；各 1 次 `session/create`；A epoch1 快照 cursor2/3 |
| **REC-04** 切会话 | `06-switch-B.txt` `07-B-short.txt` `08-back-A.txt`（前置 `05-pre-rec04.txt`） | `compare-rec04-A.json` `compare-rec04-B.json` | A 长回复进行中切 B：B 快照 cursor2/3、0 事件、无 A 内容；B 短回复 11 字；回 A：epoch3 快照 cursor19/20、assistant 17 = 1133 字、turn/end19 completed；B 的「B-OK」与「B 短提示」在回 A dump 中命中 0（全局事件日志仅有 rev 计数行、无 B 文本；见 §4.4） |
| **REC-01** 回执未知 + 发送后断网 | `09-rec01-airplane-on.txt` `10-rec01-recovered.txt` | `truth-before-rec01.json` `truth-before-rec02.json`（= REC-01 后、REC-02 前） `compare-rec01-A.json` | 20 ms 发送 → `send 未确认`（rpcId `90b7b9f0…`）；立即回读 0 条；21 ms 后 follow 收到 user seq24；Host 最终该 rpcId **恰 1 条**；飞行模式断网 55.005 s、6 次重试（6/6）；恢复后 `已对账：Host 收到该 rpcId 的 user/message 恰 1 条 → 只执行一次；客户端未自动重发` |
| **REC-02** 流中断网 | `13-rec02-cut-streaming.txt` `14-rec02-outage.txt` `15-rec02-recovered.txt` | `truth-before-rec02.json` `truth-after-rec02.json` `compare-rec02-A.json` | 长流过程中飞行模式断网：已收 rev1047 / +2574 字（最终 1077 字）；断线 13.366 s、4 次重试（984/1886/3522/6893 ms，4/4）；恢复快照 cursor35/36；assistant seq33 1077 字、尾与 Host 一致；对账 readback35/36 = follow35/36，`lost 0 dup 0` |
| **REC-03** 退后台 | `16-rec03-foreground.txt` | —（truth 同 `truth-after-rec02` 及 `truth-before-host-restart`） | Home 35.4 s：`Ability onBackground tick=2` → app 退后台 00:08:13.217；回前台 00:08:48.578 → 强制 epoch15、35 ms 快照 cursor35/36、回读 ok；outage/recover 计数保持 3/3 不增加；`回前台基线` 正确显示 |
| **REC-07** 旧代次帧 | `17-pre-rec07.txt` `18-pre-rec07-ready.txt` `19-post-rec07.txt` | — | epoch14 真实旧快照 → 当前 epoch15：注入 1 · gate 丢弃 1 · 状态写入 0；cursor35/records36 不变；`REC-07 generation gate 丢弃旧帧` |
| **REC-05 / REC-08** Host 重启 / 回退 | `20-host-outage-start.txt` `21-host-outage-writefreeze.txt` `22-host-outage-full.txt` `23-host-recovered.txt` `shot-outage-writefreeze.jpeg` | `truth-before-host-restart.json` `truth-after-host-restart.json` `compare-host-restart-A.json` | Host 停 122.569 s；7 次回退各 804/1609/3516/6533/13589/24837/28835 ms（上限 1/2/4/8/15/30/30，7/7 tick 通过）；重启后自动恢复 epoch22、快照 cursor35/36、follow 收到 `session/end-seed` seq36、回读 36/37 ok；用户/助手/回合 delta 0、rpc 无重复；B 完全未变 |
| **REC-09** 写冻结 | `21-host-outage-writefreeze.txt`（+ `22…`；`shot-outage-writefreeze.jpeg`） | — | retrying 下写冻结文案；点击禁用发送按钮（id40）未产生新发送（`21/22` 中最近发送仍为 REC-02 的 accepted 44 ms @ 00:07:40.717；truth Δ0）；`sendReady=false`；恢复后未自动重放写 |
| **REC-06** 身份撤销 | `24-auth-expired-1.txt` `25-auth-expired-after11s.txt` `shot-auth-expired.jpeg` `hilog-full.txt` | `devices-before-revoke.json` `device-revoke.json` `truth-after-revoke.json` `compare-revoke-A.json` | Edge owner 会话：撤销前 listBefore 4 台 → listAfter 3 台；`requestLogout` status completed、issuer revoked；现有 WS 断开→重试#1 → `WS error data=401` → `auth-expired`；约 18 s 后（24→25 dump）日志计数 50→50，重试冻结 1；truth 前后 delta 0 |
| **REC-01 之间**（额外短断网，非计划） | `12-pre-rec02.txt` | — | 为校准飞行模式开关，短断网 1.4 s 触发 `outage#2/recover#2`、896 ms 恢复（epoch9→10，cursor27/28）；这是真实断网恢复的补充样本，体现在计数里 |

补充文件：`device/hilog-full.txt`（设备 hilog 中 Recovery/Ability 行；buffer 只保留到 00:07:42 之后，更早场景以 UI dump 内嵌日志 + truth 为准）、`device/hilog-before-host-restart.txt`、`device/hilog-before-revoke.txt`、根目录的 `sessions.txt`、`hap-facts.txt` 等。

## 4. 逐场景记录（设备时钟 +08）

### 4.1 REC-01 回执未知 → 不自动重发 → 最终恰 1 条

1. 基线：A 为 `session-3357c086…`，cursor 19 / 20 records；1 条 user（A-LONG）、1 条 assistant（1133 字）、1 个 turn/end。
2. 点击 `REC-01：短超时 20 ms 发送（回执窗口注入）`（`rpcId 90b7b9f0-921b-4bc4-8056-a645cd23557d`）。
   - 设备日志：`00:05:41.718 send 未确认 … network-error · status 0 · 连接 DSH 超时… · 不自动重发`；立即 `session/events 回读对账（回执未知后）` → `readback 22/23 · follow 22/23 · ok=true`，该时刻 Host 尚读不到该 user（界面：`Host 中该 rpcId 的 user/message 0 条 → 未送达/结果未知`）。
   - **Host 实际已收到**：同一毫秒窗口 follow 收到 seq23 step/start、seq24 user/message（`00:05:41.739`，rpc 同 `90b7b9f0…`）、seq25 assistant（15 字 `REC01-OK-5c8f31`）、seq27 turn/end completed（`00:05:42.036`）。Host truth `truth-before-rec02.json` 显示 A 的 `90b7b9f0…` 恰 1 条、用户消息总数 2、assistant 2、turn/end 2。
3. 随后飞行模式断网（`uitest` 注入较慢，断网生效约在 00:05:59.5）：`00:06:00.074 WS error epoch=3 code=200` → 回退；`retry schedule` 6 次，恢复于 `00:06:55.079 epoch=9 snapshot cursor=27 records=28`（断线→新快照 **55.005 s**；tick 6/6；outage#1/recover#1）。
4. 恢复自动回读：`readback 27/28 = follow 27/28，ok=true`；界面 `未确认 accepted` 保留，并显示 `已对账：Host 收到该 rpcId 的 user/message 恰 1 条 → 只执行一次；客户端未自动重发`。Host truth 中所有 rpcId 计数均 1（`compare-rec01-A.json` 的 `duplicateRpcsAfter=[]`）。
5. 说明：这是一次**客户端 20 ms 回执窗口注入**（Host 收到并执行，客户端未在窗口内收到 ack），之后才发生真实断网；断网时该轮已完成。因此它验证了「回执未知不伪报成功/不自动重发/按 rpcId 对账恰 1 条」，但**不是物理上的「发送回执前断网」**（见 §7.2）。

### 4.2 REC-02 流中途真实断网

1. `00:07:40.717` 发送 `A Raft 长回复`（`rpcId 727d4bc9-747a-4396-8ceb-4f760dcbd3ca`，accepted 44 ms，20 s 超时）；`00:07:40.76` 起流式增量。
2. `00:07:43.3` 时已收到 `assistant-stream rev 1047 · +2574 字`、follow cursor 32 / 33 records、user 3 / assistant 2 / turn/end 2（`13-rec02-cut-streaming.txt`）——**流尚未结束**（最终 assistant 1077 字）。
3. 约 `00:07:43.7` 飞行模式 ON（`Emulator -slide` 打开控制中心 → 点击 → Back），`00:07:47.048` `WS error epoch=10`（`断线前基线 error-200 @ 00:07:47.049：epoch10 · cursor32 · records33`）；`14-rec02-outage.txt`：retrying、写冻结、`follow socket-lost`、`尚未恢复到新快照：断线中 · epoch 12 · outage#3 / recover#2`。
4. 回退 4 次：`984 / 1886 / 3522 / 6893 ms`（cap 1/2/4/8 s，4/4）。`00:08:00.392` 网络已恢复后的第 4 次尝试成功：`00:08:00.415 live epoch=14 snapshot cursor=35 records=36 · 断线→新快照 13366 ms`；`00:08:00.441 reconcile 恢复后：readback 35/36 · follow 35/36 · ok=true`。
5. 最终（`15-rec02-recovered.txt`）：assistant seq33、**1077 字**、尾「…己的日志条目，只能追加。这样所有副本最终收敛到同一顺序的状态机历史。」；turn/end35 completed；user/message 3 / assistant 3 / turn/end 3；follow live（修复后）。Host truth `truth-after-rec02.json`：seq33 textLen 1077、sha256 `f2b9395d…52e857`、尾一致；用户/助手/回合 2→3；`727d4bc9…` 恰 1 条；B 未变；`compare-rec02-A.json` 全部 ok。

### 4.3 REC-03 退后台 35.4 s → 回前台强制核对

- `00:08:12.898 Ability onBackground tick=2`；`00:08:13.217 app 退后台（foreground tick=2）· 保留草稿与当前视图`。
- 35.4 s 后 `aa start -a EntryAbility -b com.asmh1989.dshremote`：`00:08:48.578 回前台 @ … → 强制核对（epoch next、重订阅、session/events 回读）`；`00:08:48.613 live epoch=15 snapshot cursor=35 records=36 · 回前台→新快照 35 ms`；`00:08:48.634 reconcile 恢复后：readback 35/36 · follow 35/36 · ok=true`。
- 计数保持 `断线次数 3 · 恢复次数 3`（前台核对不计 outage/recover）；`回前台基线（00:08:48.578）：epoch 14 · cursor 35 · records 36`；`foregroundText`：`回前台 @ 00:08:48.578（后台 35.4s）→ 强制重订阅 + 回读…`。`Ability onForeground tick=3` 在 hilog 中可见（`hilog-full.txt`）。

### 4.4 REC-04 切换会话与前缀污染

- 基线 A cursor2/3。`00:05:05.460` A 长回复 accepted（26 ms，`rpcId 28d52f8e…`；`A-LONG-91c4e2` 提示），生成中 `00:05:06.606` 点击 `切到/连接 B`（约 1.15 s 后）→ `epoch 2`，B `快照 @ 00:05:06.615 · epoch 2 · cursor 2 · records 3`，`user/message 0 · assistant 0 · turn/end 0`，`follow live`（`06-switch-B.txt`）；B 视图中无 A 事件。
- `00:05:16.739` B 短回复 accepted（20 ms，`d925fe45…`）→ `assistant seq16 · 11 字 · 尾 B-OK-4a7d90`，`turn/end18 completed`（`07-B-short.txt`）。
- `00:05:27.038` 切回 A → `epoch 3`，`快照 @ 00:05:27.038 · epoch 3 · cursor 19 · records 20 · 会话 A`；`user/message 1（注入 3）· assistant 1 · turn/end 1`；`user seq8 · rpc 28d52f8e…`；`assistant seq17 · 1133 字`、`turn/end19 completed`；回 A dump 中 `B-OK-4a7d90` / `B 短提示` 命中 **0**（仅全局事件日志仍有 rev 计数行，不含 B 文本）；`sendText` 已被清空为 `尚未发送（本会话）。`（`08-back-A.txt`）。
- Host truth：A 的 `28d52f8e…` 与 B 的 `d925fe45…` 各 1 条；`compare-rec04-A.json`（+1 user/assistant/turn）、`compare-rec04-B.json` 对应；`wrongSession 0`。**草稿输入实测缺口见 §7.3。**

### 4.5 REC-05 / REC-08 Host 停止 → 完整退避 → 重启恢复

- `truth-before-host-restart.json`：A cursor35/36，users 3 / assistants 3 / turns 3；B cursor19/20。
- `stop-dsh-web` 停 Host（PID 31920）；设备 `WS error` 于 `00:09:22.309`（`断线前基线 error-200 @ 00:09:22.309：epoch15 · cursor35 · records36`），进入 retry。`20-host-outage-start.txt` 显示 `connecting`/写冻结；`21-host-outage-writefreeze.txt` 显示 `retrying`、点击禁用发送 id40 后无新发送（`21/22` 中最近发送/最近 accepted 仍为 REC-02 的 `00:07:40.717`、44 ms；无新 send/unconfirmed；truth Δ0）。
- 完整序列（`22-host-outage-full.txt`：`#1..#7`，7/7 tick）：
  `#1 804 ms (cap 1000) fired 00:09:23.120` → `#2 1609 (2000) 00:09:31.877` → `#3 3516 (4000) 00:09:42.484` → `#4 6533 (8000) 00:09:56.127` → `#5 13589 (15000) 00:10:16.813` → `#6 24837 (30000) 00:10:48.808` → `#7 28835 (30000) fired 00:11:24.809`。每次失败等待约 7.1 s（WS open 超时 `MUX_OPEN_TIMEOUT_MS=8000`），所以总时长为 122.569 s。抖动均落在 `[0.8×cap, cap]`。
- `start-dsh-web --host 2.0.1.3 --port 3092 --runtime %TEMP%\dsh-native-p04` → `ready`（2524 ms）；`#7` 重试成功：`00:11:24.809 connect start epoch=22` → `00:11:24.826 WS 101 open` → `00:11:24.878 live epoch=22 snapshot cursor=35 records=36` → `00:11:24.880 follow event seq36 · session/end-seed` → `00:11:24.907 reconcile 恢复后：readback 36/37 · follow 36/37 · ok=true`。
- Host truth `truth-after-host-restart.json`：A cursor36 / 37 records；`delta = {users:0, assistants:0, turns:0}`；唯一新 seq 36 类型 `session/end-seed`（Host 重启启动事件，不是 App 写入）；B 完全不变；`compare-host-restart-A.json` 中 `noShrinkingEventSet=true, duplicateRpcsAfter=[], jsonlSeqEqual=true`。界面恢复为 `最近恢复：断线→新快照 122569 ms · reason=retry · epoch 22 · 累计 outage#4 / recover#4`，`断线次数 4 · 恢复次数 4 · 本轮重试 7 次 · tick 校验 7/7`（`23-host-recovered.txt`）。
- REC-08 结论：**完整 1/2/4/8/15/30 s 上限序列 + 向下抖动 + 单任务回退**实测成立；随后的 30 s 档也 fire（#7）。另外校准期间出现一次 896 ms 的短断网恢复（§3 表末行）。

### 4.6 REC-06 身份撤销 → WS 401 → auth-expired 停止

- 工具：`revoke-device.mjs`（headless Edge 一次性 profile 打开 owner URL；同源 fetch `deviceHub/list`、`deviceHub/requestLogout`）。**先前的 `--list-only` 快照 `devices-before-revoke.json` 为 3 台**（目标 `1a702418…` + 2 台既有 Edge `128a1dd1…`/`b1c38fb9…`）；**`device-revoke.json` 的 `listBefore` 为 4 台**（脚本再登录一台临时 Edge `cabcf0bb…`：目标 + 3 Edge）→ `requestLogout` → `listAfter` 为 3 台 Edge（4→3）；`revoke.ok=true`，`value={deviceId:"<TARGET_DEVICE_ID>", issuers:[{issuer:"client-remote-connection", state:"revoked"}], status:"completed"}`；完整 deviceId 仅以 `<TARGET_DEVICE_ID>` 占位，输出只留 8 位前缀；owner URL/token 不入证据。
- 设备侧：`00:12:14.833 WS error epoch=22 code=200 data=0` → retry #1；`00:12:15.778 retry fire #1`；`00:12:15.789 WS error epoch=23 code=200 data=401`；`00:12:15.790 auth-expired（WS 401）→ 停止重连，不循环配对（epoch=23）`。`24-auth-expired-1.txt`：`auth-expired · 登录已失效`、写冻结（登录失效）、`已停止自动重连…重试计数冻结在 1`、`断线次数 5 · 恢复次数 4 · 本轮重试 1 次 · tick 校验 1/1`。
- 约 18 s 后复查（脚本在 `24` 后等待 11 s 再生成 `25`；两 dump 的 `Generated` 为 `00:12:21` → `00:12:39`，含两次 uiLayout 耗时）：`25-auth-expired-after11s.txt` 与 `24` 同状态；hilog 计数（`WS error|retry schedule|retry fire|connect start`）**50 → 50**（无新重试）；`nextRetryText`：`已停止自动重连（auth-expired）；不会循环配对。`
- `truth-after-revoke.json`：A/B 与 `truth-after-host-restart.json` 完全一致（cursor 36/37 与 19/20；users 3/1；assistants 3/1；turns 3/1）；`compare-revoke-A.json` delta 全 0。撤销后设备 creds 失效，未再发起任何写或读取请求（Node truth 使用独立 Node 配对，不在撤销范围）。

### 4.7 REC-07 旧代次帧（合成投递）

- 重连/回前台后页保存上一连接真实首快照：`旧代次候选：epoch 14 的真实旧快照（当前 epoch 15）`（`18-pre-rec07-ready.txt`）。
- 点击 `注入上一连接的旧代次快照（合成投递）`：`旧代次候选：epoch 14 … 注入 1 次 · gate 丢弃 1 次 · 状态写入 0`；`合成投递（真实旧帧内容，人工再次投递）epoch=14 迟到 → 当前 epoch 15：generation gate 丢弃；状态未写入（cursor 35 / records 36 保持不变）`；hilog `00:09:09.051 REC-07 generation gate 丢弃旧帧 epoch=14 current=15 · 状态未写入 cursor=35 records=36`（`19-post-rec07.txt`）。**合成投递，不是网络迟到帧**（真实迟到帧难以稳定复现）。

### 4.8 REC-09 断线写冻结

- `21-host-outage-writefreeze.txt`：`retrying`、`写冻结：当前未就绪（retrying）。发送按钮禁用；草稿保留；恢复后不自动重放写，需显式重读与再次发送。`、`就绪：可显式发送…` 已变为冻结文案；`sendReady=false` 由 `canSend()`（live && snapshotAt>0 && !sending && !authExpired && active）计算。
- 实际点击禁用发送按钮 id40：点击后未产生新发送（`21/22` 中最近发送/最近 accepted 仍是 REC-02 的 `00:07:40.717`、44 ms；无新 send/unconfirmed；truth Δ0）；`22` 仍显示冻结状态。`shot-outage-writefreeze.jpeg`（设备截图）显示 `retrying · 回退重连中`、epoch17、红色写冻结条与禁用的发送区域上方状态。早期临时 hilog 中曾见 `send begin 00:07:40.673`，但该行已随设备 buffer 回绕不在留存 hilog（首行 00:07:42.855）中；故最终证据以 dump/truth 为准。
- 恢复后（`23-host-recovered.txt`）没有自动重放任何写：Host truth 对账 delta=0、无新 rpcId。**草稿文本未成功输入（§7.3）**。

## 5. Host truth 对账（只读）

`truth.mjs` 只调用 `session/list`、`session/state`、`session/events(maxMessages=1000)`，并直接解码隔离 DSH_HOME 的 `session.v4.jsonl.zstd`（zstd 多帧）核对 seq/type 与 RPC 一致；不发送 prompt/cancel/create/rename/delete。每次运行用正式配对生成内存 cookie（不落盘）。`compare-truth.mjs` 的前后差值：

| 转变（before → after） | session | users Δ | assistants Δ | turns Δ | 新 seq / 类型 | rpc 重复 | JSONL=RPC |
|---|---|---:|---:|---:|---|---|---|
| before-rec04 → before-rec01 | A | +1 | +1 | +1 | 3..19（REC-04 长回复） | 0 | true |
| before-rec04 → before-rec01 | B | +1 | +1 | +1 | 3..19（B 短回复） | 0 | true |
| before-rec01 → before-rec02 | A | +1 | +1 | +1 | 20..27（REC-01） | 0 | true |
| before-rec02 → after-rec02 | A | +1 | +1 | +1 | 28..35（REC-02 流中断/补齐） | 0 | true |
| before-host-restart → after-host-restart | A | 0 | 0 | 0 | 36 `session/end-seed` | 0 | true |
| after-host-restart → after-revoke | A | 0 | 0 | 0 | 无 | 0 | true |

关键助手文本哈希（final Host truth）：REC-04 A `5d6104e9…` 1133 字；REC-04 B `f88fecdbe…` 11 字；REC-01 `8922628bd…` 15 字；REC-02 `f2b9395d95a6452082430cc23929c798cdf3a84aa3a2a5bcd55d934edf52e857` 1077 字（界面尾与 `15-rec02-recovered.txt` 一致）。完整数据在 `host/compare-*.json`。

## 6. 第 9 节 T1–T4 覆盖（P0-07 视角）

| 用例 | P0-07 实测 | 说明 / 未覆盖 |
|---|---|---|
| T1 认证 | REC-06：设备撤销 → WS 401 → `auth-expired`、停止重连；无循环配对 | 新配对/冷启动/同 IP 换端口/403/退出见 P0-03（**部分通过·有保留**）；P0-07 未重跑 P0-03 全套 |
| T2 基本对话 | REC-04 发/流/切会话/回 A 快照恢复；REC-02 流中断补齐；Host truth 与最终文本一致；纯 ArkUI 无 WebView | 工具调用/停止见 P0-05/P0-06（P0-06 通过有保留）；P0-07 未新跑工具与停止 |
| T3 并发 | A 生成中切 B→B 发短提示→切回 A：A/B 无串、`wrongSession 0`、B 不显示 A 增量；草稿字段按 A/B 独立（代码） | **部分覆盖**：只有 A/B 两会话，无 C 待答/工具/审批；草稿输入未实测（§7.3）；无 20 次快切/旋转/深色 |
| T4 断线 | REC-01（回执未知，20 ms 注入）、REC-02（真实流中断网）、REC-03（后台→前台强制核对）、REC-05（Host 重启）、REC-07（旧帧合成 gate）、REC-08（完整退避）、REC-09（写冻结）；最终读回与 Host 一致、无重复执行、不伪报成功 | REC-01 非物理回执前断网；REC-07 为合成；详见 §7 |

## 7. 保留、限制与披露

### 7.1 断网方法与自动化（如实披露）
- `ifconfig eth0 down` 在模拟器 uid 2000 下失败（`ioctl 8914: Permission denied`，界面 `$?` 曾误读为成功；事后检查 `ifconfig` 确认未生效）；`svc wifi disable` 后 eth0 路由仍在。最终使用**系统控制中心的飞行模式**（真实关闭 eth0 的 inet 与默认路由），并以 `ifconfig eth0` / `/proc/net/route` 验证；恢复后 `inet addr:10.0.2.15` 恢复。
- `uitest uiInput swipe/click` 一次组合耗时约 18–20 s；因此 REC-01 首次断网生效比预定晚（该轮已在断网前完成并收到 follow 事件）。REC-02/REC-05 改用 `Emulator -slide/-click`（~0.5–0.8 s）在流中途/A段末切断。设备与 Host 时钟实测差约 **1.0 s**（red 复算：Host seq24 时间 − 设备接收时间 = 995 ms；seq8 = 1.026 s；此前写约 0.6 s 为不准确）。

### 7.2 REC-01 不是物理「回执前断网」
- 回执未知由 `NativeSessionSdk.call('session/prompt', timeoutMs=20)` 的超时窗口注入产生：Host 在 ~20–30 ms 内已收到并执行（rpcId 1 条），客户端在 20 ms 已报 `network-error · status 0 · 连接 DSH 超时`（文案是 SDK 的通用 transport 超时提示，不够针对性）。
- 立即回读在该毫秒窗口仍读不到该 user（显示 0 条），随后 follow 递送 seq24 并完成；最终自动回读显示恰 1 条。真正飞行模式断网（55 s）是在这轮完成之后；它验证的是「发送后断网不重放/不重复」。
- 因此：**T4 的「发送回执前断网」未以物理断网方式覆盖**，仅以回执窗口注入（失败 ack + Host 已执行）+ 后续真实断网近似；作者不把它标为「物理回执前断网通过」。若红队要求，需补一条在发送与 ack 之间真实断网的实验（或 Host 侧注入丢包/延迟），当前未做。

### 7.3 草稿文本输入未实测
- `TextInput` 与 `draftA/draftB`、`onChange`、`saveDraft/loadDraft` 及切换清理逻辑已实现并经代码审查/UI 字段呈现；但设备端 `Emulator -fill "39 …"`、`uitest uiInput inputText 660 866 …`、`uitest uiInput text …` 均未使 `draftSummary` 更新（`draft` 保持 `A「」 B「」`，截图为空占位），未能形成「切会话/断线保留草稿」的实测证据。
- 因此 **REC-04 的草稿保留与 T3 的「草稿正确」仅有代码与空字段展示，未实测通过**；滚动锚点、A/B 快速切换 20 次同样未测。

### 7.4 额外测试痕迹（隔离环境，已披露）
- P0-07 调试/重装期间，页面 `创建 A/B` 又被调用 5 次（共 10 个调试会话，均未删除；其中若干包含作者调试轮次，如 A 短提示/REC-01 调试发送）；**最终实测使用** A `session-3357c086…` / B `session-bd3e1665…`；`session/list` 总数 22（P0-06 收尾时为 10：+10 调试 +2 最终）。
- `revoke-device.mjs` 的 headless Edge 一次性 profile 会新建浏览器设备（列表最终剩 3 台 Edge 设备）；`truth.mjs` 的每次只读快照用正式配对生成新 Node 设备（`deviceHub/list` 可见）。目标模拟器设备 `1a702418…` 已撤销并从目录移除（4→3）。这些不是凭据泄漏；完整 deviceId 只在内存/TEMP；证据只显示前 8 位。设备与 Host 的隔离 runtime 留在 `%TEMP%`（非仓库）。

### 7.5 其他
- **auth-expired 后**：`连接/重连 A`、`切到/连接 B`、`创建 A/B`、`回读对账` 按钮仍为可点外观（`sendReady` 含 `!authExpired`，发送按钮已禁用）；`openFresh` 首行有 `authExpired` guard，但 `prepareSessions()`/`runReconcile()` 没有首页 guard；`refreshDerived` 在 `reconnectSeriesActive` 时 `recoveryText` 仍显示「尚未恢复到新快照：断线中 · epoch 23 · outage#5/recover#4」。撤销后未实际点击这些按钮，仅 `openFresh` guard 路径有代码保证；实际未发生任何新连接/请求/重试（日志计数 50→50、重试冻结 1、truth Δ0），`写冻结` 与状态卡显示已停止。属于可改进的 UI 一致性小项，最终 HAP 未再修改/重建。
- auth-expired 后页面**保留此前已显示的当前快照/事件文本**（不再刷新、不能重新读取）；没有清理本地内存缓存（P0-03 范围）。`旧数据不可再取` 在本文中只指不再能通过 RPC 读取；如需「登出即从屏幕/内存清空」请按 P0-03 的标准另行判断。
- REC-07 为**合成投递**（把上一连接真实首快照 raw 文本再次喂给同一 `handleRawFrame`）；未声称网络迟到帧实测。`generation gate` 的 epoch 校验在 P0-07 页每次连接递增并在帧归属/处理处检查。
- `session/end-seed` 是 Host 重启/加载时追加的事件，不计入 App 写入；Host 重启后没有重复 user/assistant/turn。
- `hilog` 设备 buffer 只保留到 00:07:42 之后；更早的会话（REC-04/REC-01 早期）以设备 UI dump 内嵌日志 + Host truth 为准；`hilog-before-host-restart.txt` / `hilog-before-revoke.txt` / `hilog-full.txt` 为追加捕获。
- 本轮只有一个最终 HAP 的证据；构建的 HAP 未签名（开发验证），未在真机/分布式网络下测试；未做 Web 官方对照（P0-07 无 Web 产物）。
- 无凭据/owner-url/配对码/真实用户数据入库；隔离测试路径与完整用户目录路径的出现范围见 §7.6 与 §8（非秘密，已披露）。

### 7.6 MUST-1 修订：host truth 的嵌套完整路径披露（非秘密，LOW）

- **发现（red 首轮审计，00:24；MUST-1）**：6 个含注入上下文的 host truth JSON（`truth-before-rec01/02`、`truth-after-rec02`、`truth-before/after-host-restart`、`truth-after-revoke`；baseline `truth-before-rec04` 无注入上下文）在 `targets.{A,B}.summary.injectedUserMessages[].text` 保存了原始 `runtime-context` 注入文本；该文本本身是 JSON 字符串，再写入 truth 后为 **4 反斜杠嵌套编码**，含完整用户目录路径：每个 target（A 或 B）各 **1 处**夹具 cwd `C:\Users\<user>\AppData\Local\Temp\dsh-p0-test\native-p04\a\same-name` + **1 处** DSH 安装目录 `C:\Users\<user>\AppData\Local\Programs\DeepSeek Harness\resources\app.asar\dsh\` = 2 处；每文件 A+B = **4 处**，6 文件共 **24 处**（夹具 12 + 安装目录 12）。
- **作者原扫描为何漏检**：第一版 `leak-scan.cjs` 只有 1x/2x 反斜杠规则（`literal-backslash` / `json-escaped-backslash`）和 dash 编码规则，未覆盖 4 反斜杠嵌套形式；且 README 曾写「truth 文件经 truth.mjs 脱敏」「仅 leak-scan.cjs 自命中」——**对注入文本而言不准确**：`truth.mjs` 只对顶层 `runtime` 等使用 `<RUNTIME>`/`<TEST_ROOT>` 占位，`injectedUserMessages[].text` 原样保留。
- **修订**：`leak-scan.cjs` 新增 `json-escaped-x2-nested` 规则并重跑；现在路径命中 **7 文件** = 6 truth（每文件 x4）+ `leak-scan.cjs` 自身正则字面量 x3；`known-secret` 仍 **0**、高风险仍 **0**（红队独立复扫同口径）。**truth JSON 文件未改动**（保留原始证据；与 P0-04/P0-06 的隔离/本机路径同类，red 旧口径 LOW，非秘密；red 明示「MUST-1 LOW，不阻断核心」）。compare JSON 无完整路径；设备 dump 只有 `%TEMP%` 形式；截图仅 `%TEMP%` cwd。

### 7.7 P0-06 并入项：RUN-06 旧页未覆盖 → 重开并 lead 接受例外

- P0-06 收口时 `RUN-06`：历史屏首屏 25/41、`hasMore=true`，旧 16 条未点「加载更早」，按 4D.3 将「旧页」并入 P0-07。red 首轮核对：P0-07 的 23 处 readback **全部 `hasMore=false`**，`RecoveryProbeView` 固定单页（`beforeSeq:null, throughSeq:null, maxMessages:200`），最终会话最多 37 events 一页全量；dump/README 无「加载更早/旧页/RUN-06」→ **「恢复对账」覆盖，但「旧页」未覆盖**。`RUN-02 generation` 按并入定义（epoch/generation gate、旧帧拒收、恢复对账）已覆盖（未单独取证 `NativeMuxClient.generation` 原字段；P0-07 以页面 epoch 作 generation）。
- **lead 决定（00:31）**：接受 **RUN-06 旧页未覆盖** 为例外并永久披露，不补测（设备 auth-expired/目标设备已撤销；重配会改变已审计末态）；**不写「P0-06 并入项已全部关闭」**；P0-06 原记录不改（仍为「通过（有保留）」+ 该 carry-over 重开）；acceptance 由 red 在 §4E/OPEN-38 回填。P0 未完成、workspace 保持 `[ ]`。

### 7.8 lead 对 3 项 §5 保留的决定（接受例外、永久披露、不补测）

- 决策时间 2026-12-18 00:31；依据：核心恢复/退避/gate/无重放机制与无重复、无丢失、无串会话、无凭据泄漏已独立证实；设备当前 auth-expired 且目标设备已撤销，补测需重新配对/恢复设备，会改变已审计的设备末态；与 P0-06 lead 接受 RUN-03 pending 瞬态例外同一路径。
- 接受并永久披露（**不标为已实测/已通过**）：
  1. **REC-01 物理「回执前断网」**：最终证据只有 20 ms 回执窗口注入（Host 已收到）+ 本轮完成后的真实飞行模式断网（55.005 s）；未覆盖「发送与 ack 之间物理断网 / Host 未收到」分支；不声称物理回执前断网通过。
  2. **草稿文本输入/按会话保留**：`onChange` 未能由模拟器注入触发，`draftSummary` 保持空字段；REC-04 草稿保留与 T3 草稿正确项只有代码/空 UI 字段，未实测；滚动/20 次快切/旋转/深色亦未测。
  3. **REC-07 网络迟到旧帧**：为合成再投递（上一连接真实旧快照 raw 再喂同一 handler）；gate 丢弃/计数/日志已实测；不声称网络晚到旧帧/新旧交错时间线已实测。
  4. **P0-06 RUN-06 旧页**：见 §7.7；不声称旧页已覆盖。
- 结果：上述保留不改变「无重复执行/无丢数据/无串会话/无凭据泄漏/核心恢复机制成立」；**最终验收结论由 red 终审回填；即便升级为「通过（有保留）」，仍非无保留通过，T3/T4 不写成完整通过；P0-07 workspace 保持 `[ ]`**（§0.3 前置 P0-03/P0-04 仍部分通过、P0 未完成）。

### 7.9 其他低项修订（red 首轮指出）

- MUST-2：§4.6 已改为 `devices-before-revoke.json` 3 台（list-only）/ `device-revoke.json.listBefore` 4 台（含当前 Edge）/`listAfter` 3 台；4→3 撤销结论不变。
- `11 s 后` → 约 18 s（README §0/§3/§4.6 已改；dump Generated 00:12:21→00:12:39）。
- `send begin 00:07:40.673` 不在留存 hilog/dump → 改以「21/22 无新发送/最近 accepted 00:07:40.717 + truth Δ0」为证（§4.5/§4.8 已改）。
- 时钟差 `~0.6 s` → `~1.0 s`（995 ms / 1.026 s；§7.1 已改）。
- `01-list` 为创建前 20 条；创建后 22（§3 已注明）。
- auth-expired 低 UI：已扩写为 4 个非发送按钮可点外观 + `prepareSessions`/`runReconcile` 无 guard + `recoveryText` 仍「断线中」+ 旧快照保留（§7.5）；实际无新连接/重试/请求。
- §4.4 回 A dump 仅全局事件日志保留 rev 计数行（无 B 文本）已注明。

## 8. 泄漏与证据卫生

- `artifacts/native/P0-07/leak-scan.cjs`（P0-06 规则集 + P0-07 `p07-cookie.txt` 等已知值 + **MUST-1 新增 4 反斜杠嵌套规则**）→ 最新 `leak-scan.txt` / `leak-scan.json`（**2026-12-18 00:38 +08**）：**1012 个仓库文本文件 / 326 个已知隔离秘密值 / known-secret literal hits 0 / P0-07 高风险模式 0（62 个 P0-07 文本文件）**；P0-07 完整/嵌套用户路径 **7 文件** = 6 truth JSON（每文件 x4）+ `leak-scan.cjs` 自身规则字面量 x3；规则 totals `json-escaped-x2-nested: 25`、`json-escaped-backslash: 1`、`dash-encoded-dir: 1`。已知秘密值含 owner-token、credential-secret、cookie fingerprint keys、deviceId、anonymous-user-id、NP_API_KEY、p07-cookie 等。
- `red-audit/leak-audit-p07.cjs` 独立复扫（`leak-audit-p07.txt/.json`）：**1,012 文本（含 red-audit）/ 326 已知值 / 0 secret hits / 0 high-risk / P0-07 62 文本 / 路径 7 文件 = 6 truth x4 + scanner x3**；red 首轮独立发现 MUST-1（6 truth 24 处 4 反斜杠嵌套完整路径；作者旧规则漏检）→ 本版改规则/披露（§7.6）后 **red 终审复扫与作者逐项一致，MUST-1 已关闭**（`red-audit/leak-audit-p07.json.authorScanConsistency`）。`p07-cookie.txt` 仅作秘密源、从未打印；`device-revoke.json` 无完整 deviceId（仅 `<TARGET_DEVICE_ID>`/8 位前缀）；截图已检查无凭据；设备 dump 仅 `%TEMP%` cwd；truth 注入文本保留完整用户路径（§7.6）。
- 临时目录（`%TEMP%\p07-final`、`%TEMP%\p07-cookie.txt`、Edge profile 等）不入库；`p07-cookie.txt` 仅作扫描器秘密源，从未打印/复制。

## 9. 红队复核与 lead 处置

### 9.1 红队首轮（2026-12-18 00:17–00:31；只读）

- 结论：**部分通过（有保留）**（严格按 verification-plan §5 字面；red 不替 lead 接受例外）；详见 [docs/native-acceptance.md](../../../docs/native-acceptance.md) §4E 与 [red-audit/review.md](red-audit/review.md)。
- 独立复核：66/66 单测；独立增量 build exit0 1.385 s / 33 tasks / HAP 未变；独立解码 runtime JSONL A 43,025 B/14 帧/38 行/37 events sha `3374e71b…`、B 26,137 B/7/21/20 sha `641a04ec…`；6 compare 独立重算全等；**268 ok / 0 FAIL**；退避序列/时长/只增 `session/end-seed`/truth Δ0 均独立复算；独立泄漏扫描 1,011 文本/326 值/0 命中/0 高风险。
- 发现：3 项 §5 保留（§7.8）；P0-06 RUN-06 旧页未覆盖 → 重开（§7.7）；MUST-1（§7.6）与 MUST-2（§7.9）；低 docs（18 s、`send begin` 时间戳、时钟差、`01-list` 20、B 日志计数行）；低 UI（auth-expired 非发送按钮/恢复文案/旧快照）。无核心阻断缺陷；无凭据泄漏/红线违反/重复执行/丢失/串会话。

### 9.2 MUST-1 / MUST-2 修复与 lead 决定（2026-12-18 00:31）

- 本版修复：§7.6（truth 嵌套路径披露 + leak-scan 4 反斜杠规则 + 重扫）、§7.9（低项）；lead 接受 3 项 §5 保留与 RUN-06 旧页例外（§7.8）。**truth JSON 未改动**（保留原始证据）；**未改 app/未重建 HAP**（设备侧证据绑定仍为 `85304A11…`）。
- 修复/回填提交见 §11；red 复扫/终审回填后另有 final docs commit。

### 9.3 红队终审（2026-12-18 00:33–00:37；通过（有保留））

- **结论**：**通过（有保留）**（lead 00:31 决定 + `657aaff` 修复/MUST 关闭 + red 复扫；首轮严格部分通过（有保留）保留为审计轨迹）。详见 [docs/native-acceptance.md](../../../docs/native-acceptance.md) §4E / [red-audit/review.md](red-audit/review.md) §10。
- **终审核对**：`657aaff`（16 files +1,943/−61，父 `6944970`）已核；`d99af62..657aaff` 仅 docs/README/leak-scan/red-audit，app/device/host/truth/compare/tools/HAP 未变（HAP 仍 `85304A11…`/2,603,472 B/00:04:04.947）。终审 `consistency-checks` **273 ok / 0 FAIL**、`docFindings=0`、4 条 P0-06 carry-over 检查仍成立；MUST-1 关闭（作者/red leak **1,012 文本 / 326 值 / 0 secret / 0 high-risk / 62 P0-07 文本 / 路径 7 文件 = 6 truth x4 + scanner x3；totals 25/1/1**）；MUST-2 关闭；低 docs/§7.5 UI 低项核实。终审新增残留 LOW OPEN-39（§7.6 每 target 1+1 措辞、§3 REC-04 措辞、终审状态同步）已在本版修订，随最终 docs commit 处理。
- **边界**：4 项例外永久披露、不补测（不标已实测/已通过）；P0-06 仍通过（有保留）+ RUN-06 旧页重开例外（OPEN-38，不写并入项全部关闭）；T3 仅 A/B、T4 部分；**P0-07 workspace 保持 `[ ]`、P0 未完成、不得原生默认**。
- **收口**：本终审回填（acceptance + red-audit 终审版 + OPEN-39 修订）已提交 **`851cd42`**（`docs(native): finalize P0-07 acceptance and close review`，14 files +177/−78，父 `657aaff`，00:38:36）；随后 red 00:39 一行回填 OPEN-37/39 关闭与 `851cd42` 引用，由 lead 提交 `docs(native): record P0-07 final commit references`（见 §11 与 git log）。

## 10. 复现命令（摘要）

```powershell
# 构建（隔离环境，无签名）
. .\scripts\env\Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned
# 单测
node --test tests/unit/*.test.ts
# 设备安装（先 . .\scripts\env\activate.ps1）
hdc -t 127.0.0.1:5555 install -r app\entry\build\default\outputs\default\entry-default-unsigned.hap
hdc -t 127.0.0.1:5555 shell "aa force-stop com.asmh1989.dshremote"
hdc -t 127.0.0.1:5555 shell "aa start -a EntryAbility -b com.asmh1989.dshremote"
# 列表 -> 顶栏 "P0-07 恢复" -> 创建 A/B -> 连接 A；随后按页面卡片操作
# Host 只读真值 / 差异（runtime 默认 %TEMP%\dsh-native-p04）
node tools\native-p07\truth.mjs --label before-rec04 --sessionA <A> --sessionB <B> --out <tmp>\truth-before-rec04.json
node tools\native-p07\compare-truth.mjs --before <a.json> --after <b.json> --session A --out <cmp.json>
# Host 停/启（隔离 runtime）
node tools\e2e\stop-dsh-web.mjs --runtime "$env:TEMP\dsh-native-p04"
node tools\e2e\start-dsh-web.mjs --host 2.0.1.3 --port 3092 --runtime "$env:TEMP\dsh-native-p04"
# 撤销（headless Edge owner 会话；输出脱敏）
node tools\native-p07\revoke-device.mjs --target-prefix <8位前缀> --out <tmp>\device-revoke.json
# 泄漏扫描（读仓库文本与隔离 runtime 中的已知秘密值；不打印秘密）
node artifacts\native\P0-07\leak-scan.cjs
```

## 11. 交付提交

- **feat 提交**：`28472101e6b1ecb31acbdc539a5f835eee7f1ea9` — `feat(native): P0-07 recovery and fault injection probe`（2026-12-18 00:16:26 +08；63 files changed, 9669 insertions(+), 3 deletions(-)；父提交 `0f8215f1bce632a1f2bdec3ac8d429ecf73da550`）。P0-06 收口链：`4208d6f → 1ca94f9 → 33f2079 → ecf2fa0 → 0f8215f`。
- **P0-07 回填/收口链**：`2847210`（feat）→ `d99af62`（README 回填 feat SHA）→ `6944970`（P0-06 回填 + P0-07 交付/pending 记录）→ `657aaff`（MUST fix + lead 决定 + red 首轮回填）→ **`851cd42`**（`docs(native): finalize P0-07 acceptance and close review`；终审回填 + OPEN-39 修订；14 files +177/−78，父 `657aaff`，00:38:36）→ `docs(native): record P0-07 final commit references`（red 00:39 一行回填 OPEN-37/39 关闭与 `851cd42` 引用；本 README 所属 commit，SHA 见 git log）。
- 本 feat 含：`app/…/core/protocol/recovery.ts`、`app/…/views/RecoveryProbeView.ets`、`EntryAbility.ets`、`NativeWorkspacePage.ets`、`tests/unit/recovery.test.ts`、`tools/native-p07/*`、`artifacts/native/P0-07/*`（含本 README）。
- 终审后 `docs/native-acceptance.md` §4E、`docs/native-capabilities.md` §6.4/§7、`docs/native-workspace.md` P0-07 注记已同步为终审口径；**仅注记、不勾选**。

---

## 2026-12-20 P0 前置重评 addendum（只追加；不改原文/raw）

- **重评结论：P0-07 → 通过（有保留）**（原结论不变；2026-12-20 前置 P0-03/P0-04 重评收口后按原结论勾选 `[x]`；依据 [docs/native-acceptance.md](../../../docs/native-acceptance.md) §4AB / §4E）。
- **4 项已接受例外全保留（不写例外全关/T3 完整）**：① REC-01 物理“回执前断网”未覆盖（仅 20 ms 回执窗口注入 + 本轮完成后真实 55.005 s 断网）；② 草稿/T3 部分；③ REC-07 合成再投递；④ P0-06 RUN-06 旧页。
- **草稿后证不追认原 T3**：P2-04a 真实 TextArea 输入 A 草稿→B→回 A 保留；P2-04b opt-in Asset 跨进程恢复/清除；这些是后续能力证据，**不追认 P0-07 原 T3 已实测**；滚动/阅读锚点、A/B 20 次快切、旋转、大字体/浅色/TalkBack 仍无 P1-05 实测（P1-05 仍 `[ ]`，`P1-05e` 只是 Composer 切片）。
- **REC-06 路径边界**：Host 撤销→设备 4→3→WS 401→`auth-expired` 停止重连仅 **RecoveryProbeView 探针**已证；当前 `NativeWorkspacePage` 对话/workspace follow 的 `onError` 未接成探针状态机，**不声称默认阅读器已集成撤销**（P2-06 仍需集成验证）；T3 仅 A/B、T4 部分。本次只追加文档，无新测试/构建，不改 raw/HAP/时间。
