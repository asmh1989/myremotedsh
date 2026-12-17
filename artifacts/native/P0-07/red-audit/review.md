# P0-07 红队独立复核 — 恢复与故障注入（REC-01..09）

> 复核者：red-verifier（独立于实现；只读复核，**未操作模拟器/未发 prompt/未取消/未停或重启 Host/未重新配对/未撤销**；未改作者证据/app；未 commit）
> 复核时间：2026-12-18 00:17–00:31（Asia/Shanghai）
> 对象：feat **`28472101e6b1ecb31acbdc539a5f835eee7f1ea9`**（`feat(native): P0-07 recovery and fault injection probe`，00:16:26 +0800，父 `0f8215f1bce632a1f2bdec3ac8d429ecf73da550`，63 files，+9,669/−3）；README 回填 **`d99af6259603bb84a62dade10f11b7ad791b2bf8`**（`docs(native): backfill P0-07 delivery commit reference`，00:16:44 +0800，父 `2847210`，1 file +3/−3）；HEAD=`d99af62`，开工时工作树 clean
> 主证据：[`artifacts/native/P0-07/README.md`](../README.md)；检查表：[`verification-plan.md` §5](../../P0-01/red-audit/verification-plan.md)；红队产物在本目录（`review.md`、`unit-tests.txt`、`build-check.txt`、`consistency-checks.cjs/.txt`、`independent-truth.json`、`leak-audit-p07.cjs/.json/.txt`）
>
> **结论：部分通过（有保留）**（按 verification-plan §5 字面）。**恢复/退避/gate/不重放的核心机制真实、可独立复算，未发现红线违反、无重复执行/串会话/丢数据、无凭据泄漏**；但 3 项 §5 必过/必须观察项未按其字面完成：① **REC-01 不是物理“回执前断网”**（20 ms 客户端回执窗口注入；真实飞行模式断网发生在本轮完成之后）；② **草稿保留未实测**（REC-04/REC-09/T3；仅代码与空字段）；③ **REC-07 为合成再投递**（非网络迟到帧）。**另（P0-06 并入项重开）**：P0-06 4D.3 决定 RUN-02 generation / RUN-06 重开旧页并入 P0-07，并明确“若 P0-07 未覆盖并入项，应在 P0-07 验收时重开”；red 核对 RUN-02 的 epoch/generation gate + 旧帧拒收 + 恢复对账已覆盖，但 **RUN-06 旧页（P0-06 历史屏首屏 25/41、hasMore=true、未点“加载更早”）未覆盖**（P0-07 的 23 个 readback 全部 `hasMore=false`、无“加载更早”/旧页；`RecoveryProbeView` 单页 `beforeSeq:null/maxMessages:200`）→ **P0-06 的 RUN-06 旧页并入项未关闭，按 4D.3 应重开**；不得宣称 P0-06 并入项已全部完成。另有 docs/证据卫生 must-fix（LOW，非秘密）：6 个 host truth JSON 的 `summary.injectedUserMessages[].text` 以 4 反斜杠嵌套编码含**完整用户目录路径**（夹具路径 + DSH checkout 路径，共 24 处），作者 1x/2x 扫描规则漏检，README §7/§8“truth 已脱敏/仅 leak-scan.cjs 自命中”不实；以及 README §4.6 的 `devices-before-revoke.json` 数量写错。详见 §6.1/§7/§8。**红队不替 lead 接受例外**：若 lead 决定接受上述保留并永久披露、且修完 docs must-fix（以及决定 RUN-06 旧页重开/补测/例外），可另起本轮回填升级为“通过（有保留）”；当前严格判定为部分通过。

---

## 1. 范围与只读边界

- 本次只做静态/只读复核：`git show`、读文件、独立 `node --test`、独立增量构建（只改 build 输出，HAP 字节/SHA/mtime 不变）、直接解码 runtime JSONL、读 Host truth/compare、读 device dump/hilog、目视 2 张截图、读代码、独立 leak-scan。
- 未运行 `truth.mjs`/`revoke-device.mjs`（避免新增 Node/Edge 设备）；未调用任何写 RPC；未重跑/补测；未动 `%TEMP%` 下凭据（仅作为已存在 secret 源读取，未打印/写入）。
- 未操作模拟器/Host；仅只读查看 `server.pid` 对应进程与 3092 监听，确认 Host 自 00:11:02.845 启动（与 Host 重启段相符）；**auth-expired 之后设备/宿主保持原状**。
- 写域：`docs/native-acceptance.md`、`artifacts/native/P0-07/red-audit/`；写了本目录 8 个文件（见 §9），未改任何作者证据/README/app/tools/workspace。

## 2. 提交/工作树/构建/单测（独立）

- 已核 `2847210`：完整 SHA 如首，父 `0f8215f1bce632a1f2bdec3ac8d429ecf73da550`，63 files +9,669/−3；含 `recovery.ts`、`RecoveryProbeView.ets`、`EntryAbility.ets`、`NativeWorkspacePage.ets`、`tests/unit/recovery.test.ts`、`tools/native-p07/*`、`artifacts/native/P0-07/*` 55 文件。
- 已核 `d99af62`：完整 `d99af6259603bb84a62dade10f11b7ad791b2bf8`，父 `2847210`，仅 `artifacts/native/P0-07/README.md` 3+/3−；**HEAD=d99af62，开工时 `git status --short` 空（clean）**。
- **HAP**：`app/entry/build/default/outputs/default/entry-default-unsigned.hap` 独立读到 SHA-256 **`85304A11CD0CF683E42491DF61C1B1A4D5330917D512BEA35792825735734B46`**、**2,603,472 B**、mtime **2026-12-18 00:04:04.9472114 +08**；与 `hap-facts.txt`（`85304A11… 2603472 2026-12-18 00:04:04.947`）逐字一致。
- **单测**：`node --test tests/unit/*.test.ts` → **tests 66 / pass 66 / fail 0 / cancelled 0 / skipped 0**，exit 0，wall 0.25 s（`unit-tests.txt`；recovery.test.ts 6 项在内）。
- **独立增量构建**：`.\scripts\env\Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned` → **exit 0、`BUILD SUCCESSFUL in 1 s 385 ms`、33 tasks（15 executed / 18 up-to-date）**；构建前后 HAP 的 SHA/size/mtime **完全不变**（`build-check.txt`；作者 build-log 7 s 856 ms 为较早一次构建，非本轮）。
- 备注：作者 README 首行写“待红队独立复核（2026-12-18 00:20 +08）”，已在交付后看到复核；待 lead/作者回填状态（低，非 must-fix）。

## 3. 独立复算（JSONL / truth / compare / retry）

脚本：`consistency-checks.cjs` → `consistency-checks.txt`、`independent-truth.json`；**268 条 ok、0 FAIL、exit 0**（含 4 条 P0-06 并入项核对）。关键结果：

### 3.1 runtime JSONL 直接解码（不依赖作者 readback）

- **A** `session-3357c086-fe03-492c-8405-0a4e006a4ee4`：43,025 B / **14 帧 / 38 行 / 37 events**，SHA-256 `3374e71b934b106905e950877db1784f392c62dd10f8ee8c7984303cfd6d21b8`；seq 0..36 连续；**seq36 唯一 `session/end-seed`**。
  - user/message：**3 条 user**（seq 8/24/32；rpcId `28d52f8e…` / `90b7b9f0…` / `727d4bc9…`；textLen 105/48/86）+ **3 条 injected**；每个 rpcId 恰 1 次，总数 3 → **无自动重发重复**。
  - assistant/message 3：seq17 turn1 **1133 字** `5d6104e9…`；seq25 turn2 **15 字** `8922628b…`；seq33 turn3 **1077 字** `f2b9395d95a6452082430cc23929c798cdf3a84aa3a2a5bcd55d934edf52e857`。
  - turn/end：seq19 / 27 / 35，均 `completed`（P0-07 无 stop/abort）；无 tool/call、无 tool/result。
- **B** `session-bd3e1665-a45f-4645-b8da-e58b54a688d3`：26,137 B / **7 帧 / 21 行 / 20 events**，SHA `641a04ec9142961d06cdf2909365b836b56b965d1b00d910e31534aa3b8d19ef`；seq 0..19；user seq8（40 字，rpc `d925fe45…`），assistant seq16（11 字，`f88fecdbe…`），turn/end seq18 completed；无 end-seed。
- **最终 truth == runtime**：`truth-after-revoke.targets.A/B` 的 events 序列/类型、summary（user/assistant/turnEnds 的 seq/长度/sha）、jsonl 字节/frames/lines/sha/eventCount 与直接解码逐项相等。
- `truth-after-rec02` 与 `truth-before-host-restart` 的 A/B targets + list 完全相同（REC-02 后到停 Host 前无漂移）；`truth-after-host-restart` 与 `truth-after-revoke` 的 A/B targets + list 完全相同（撤销后 truth 0 变化）；B 的 events/summary/jsonl 自 `before-rec01` 起始终相同（`state.active` 为易变状态，单列不参与相等）。
- 全部 7 个 truth：`list.ok=true,count=22`（P0-06 结束 10 + 10 调试 + 最终 A/B 2；`01-list.txt` 是创建 A/B **前**的“共 20 个会话”，与 truth 22 一致，README §3 “列表 22” 应理解为创建后）；`readOnly.rpcs=['session/list','session/state','session/events']`，note 声明无 prompt/cancel/create/rename/delete。

### 3.2 6 个 compare 独立重算

`compare-rec04-A/B`、`compare-rec01-A`、`compare-rec02-A`、`compare-host-restart-A`、`compare-revoke-A` 的 `counts.before/after/delta`、`sequences.newSeqs/goneSeqs/newEventTypes`、`rpcMultiplicity`、`newUsers`、`newAssistants`、`newTurnEnds`、`checks` 全部与 truth 快照独立重算相等（0 FAIL）。要点：

| 转变 | 新 seq | 类型要点 | users/assistants/turns Δ | rpc 重复 |
|---|---|---|---|---:|
| before-rec04 → before-rec01 A | 3..19（17） | REC-04 A 长答 | +1/+1/+1 | 0 |
| before-rec04 → before-rec01 B | 3..19（17；末条 session/title） | REC-04 B 短答 | +1/+1/+1 | 0 |
| before-rec01 → before-rec02 A | 20..27 | REC-01 | +1/+1/+1 | 0 |
| before-rec02 → after-rec02 A | 28..35 | REC-02 流中断补齐 | +1/+1/+1 | 0 |
| before-host-restart → after-host-restart A | **仅 36** | **`session/end-seed`** | 0/0/0 | 0 |
| after-host-restart → after-revoke A | 无 | 无 | 0/0/0 | 0 |

- Host 重启：A cursor 35/36 → 36/37，users/assistants/turns 3/3/3 不变；B 不变；新增仅 Host 的 `session/end-seed`（不是 App 写入）。
- 撤销后：A/B targets 与 Host 重启后相同；list 仍 22。
- compare JSON 的 4 个 checks 全 true（`noShrinkingEventSet`、`noDuplicateRpcIdsAfter`、`jsonlSeqEqual`、`jsonlTypesEqual`）。

### 3.3 退避计时独立解析（hilog）

- **REC-02**（00:07:47.049 起 4 次）：delay **984 / 1886 / 3522 / 6893 ms**，caps **1/2/4/8 s**；都落在上限 80–100% 内；4 次 schedule → 4 次 fire，按序单链。
- **Host stop（REC-05/08）**（00:09:22.310 起 7 次）：delay **804 / 1609 / 3516 / 6533 / 13589 / 24837 / 28835 ms**，caps **1/2/4/8/15/30/30 s**，attempt 0..6；均 ≤ cap 且 ≥80% cap（80.4%–96.1%）；实际等待 811/1616/3519/6532/13591/24845/28838 ms（相对 delay −1..+8 ms 计时粒度）；**严格 `s1,f1,s2,f2,…,s7,f7` 单任务顺序，无并发重叠**；7/7 fire；恢复 `live epoch=22 snapshot cursor=35 records=36 · 断线→新快照 122569 ms`（我按 00:09:22.310→00:11:24.878 算得 122,568 ms，与 UI 122,569 ms 相符）。
- **REC-01**：UI 汇总 `本轮重试 6 次 · tick 校验 6/6`、`断线→新快照 55005 ms`；dump 保留 #1（00:06:00.074，delay 833 cap1s）、#4（7850 cap8s）、#5（12041 cap15s）、#6（28375 cap30s）及恢复时刻；**#2/#3 明细因 hilog buffer 00:07:42 起、UI 仅近 20 条而不可独立重算**（6/6 由页面校验，未逐条独立复核；低，不影响核心）。
- **REC-03**：hilog `Ability onBackground tick=2` 00:08:12.898 → `onForeground tick=3` 00:08:48.445 = **35.547 s**（UI 35.4 s）；`connect start epoch=15 reason=foreground`，`live epoch=15 snapshot cursor=35 records=36 · 回前台→新快照 35 ms`；outage/recover 保持 3/3。

## 4. 设备 dump / hilog / 截图抽查

- **27 个 UI/text dump + 2 jpeg + 3 hilog 文件**均在位（`device/` 共 30 个 .txt，其中 3 个 hilog）；`01-list` “共 20 个会话”；`06-switch-B` 显示切 B 前 A 流已到 `assistant-stream rev 42`（00:05:06.349），切换日志 `00:05:06.606`（A 生成中切换成立；README 称 A accepted 00:05:05.460 只能由 README/当轮日志得知，06 已清空 send 摘要且仅保留近 20 条日志，dump 未直接留该 accepted 行）。
- **REC-04**：`06` B 快照 cursor2/records3、0 event、`wrongSession 0`；`07` B assistant seq16 11 字、follow cursor19/20；`08` 回 A epoch3 snapshot cursor19/20、assistant seq17 1133 字、`wrongSession 0`；**08 中 `B-OK`/`B 短提示`/`P0-07-B-4a7d90` 命中 0**、`A-LONG` 1。**观察（低）**：08 的全局“事件与恢复日志”仍保留前一连接 B 的 `assistant-stream rev 9..18` 计数行（10 行，无 B 文本）；这不是内容串/泄漏，但“仅全局状态已清空”的说法不够准确，建议改写为“仅 B 文本 0 命中；全局日志保留 rev 计数行”。
- **REC-01**：`09` → `send 未确认`（00:05:41.718，rpcId `90b7b9f0…`）、回读 cursor22/23 + `Host 中该 rpcId 的 user/message 0 条`；21 ms 后 `follow event seq 24 · user/message`；`00:05:42.036` seq27 turn/end；信号中断后 `outage#1 / recover#0`、6/6。`10` → `Host 收到该 rpcId 的 user/message 恰 1 条`、`55005 ms`、`本轮重试 6 次 · tick 校验 6/6`、回读 cursor27/28、host user 1 条/同文本 1 条。
- **REC-02**：`13` accepted 44 ms rpc `727d4bc9…`，cut 时 `rev 1047，文本 +2574 字`；`14` retrying/write-freeze、重试 984/1886/3522；`15` 13,366 ms、回读 cursor35/36、assistant seq33 1077 字、`lost 0`/`duplicate 0`/`ok true`、4/4 tick；`truth` 的 seq33 hash 与独立解码一致。
- **REC-03**：`16` 回前台强制核对→快照 35 ms、后台 35.4 s、outage/recover 3/3、回读 cursor35/36；详见 §3.3。
- **REC-05/08/09**：`20` outage#4 起点 00:09:22.309/310（#1 804/cap1s）；`21` retrying、epoch17、写冻结、2/2 tick；**21/22 无 `send begin`/无新 send**，最新已显示 accepted 仍为 00:07:40.717（REC-02）；`22` epoch21、7/7 tick；`23` 122,569 ms、epoch22、cursor35/36 + `follow event seq 36 · session/end-seed`、回读 36/37、1077 字、4/4 次恢复、7/7。**观察**：README §4.8/§4.5 写“hilog 最新 send begin 仍是 00:07:40.673”，但现存 `hilog-full.txt` 首行 00:07:42.855、`hilog-before-host-restart.txt` 首行 00:07:47.049，均不含 00:07:40.673；dumps 21/22 也无 `send begin`。**“无新 send”**由 21/22 状态、无新 send 文本、truth delta 0 支持；**该具体时间戳在仓内不可复核**（低 docs，建议改述或补原始日志）。
- **REC-07**：`18` 候选 epoch14 / 当前 epoch15；`19` 注入 1 / gate 丢弃 1 / 状态写入 0，cursor35/records36 不变；hilog 00:09:09.051 有 gate 丢弃旧帧日志；页面按钮/提示明示“合成投递”。**非网络迟到帧**。
- **REC-06**：`24` → auth-expired、WS 401 @00:12:15.790、重试冻结 1、已停止自动重连；保留旧快照（epoch22/35/36、follow cursor36/37）与旧 user/assistant 计数；`25` 与 `24` 除时间外逐字相同；`hilog-full` 共 185 行，匹配 `WS error|retry schedule|retry fire|connect start` 共 **50 行**，末行 **00:12:15.790**，其后无行（`hilog-full.txt` mtime 00:12:56）。
  - **观察（低 UI）**：24/25 中 `连接/重连 A`、`切到/连接 B`、`创建 A/B 测试会话`、`session/events 回读对账（手动）` 仍为可点外观；代码 `openFresh` 有 `authExpired` guard（点连接/切会话不会重连），但 `prepareSessions`/`runReconcile` 没有 `authExpired` guard；发送按钮由 `sendReady=false` 禁用。作者披露了“连接/切会话按钮绿色可点”；**未披露**“创建 A/B”“回读对账”也仍 enabled；若点击可能再发 401。未点击，未观察到实际循环。
  - 24/25 仍显示“**尚未恢复到新快照：断线中 · epoch 23 · outage#5 / recover#4**”，auth-expired 后该 recovery 文案未切到“已停止”；`follow socket-lost`、旧 snapshot epoch22 也仍显示。属低 UI 一致性（不改变“重连已停/truth 不变”）。
  - 保留旧快照：作者已披露；**“旧数据不可再取”只能按“不能再经 RPC 读取”理解**（本地已显示内容仍在屏）；不据此判泄漏/越权，但建议在最终文案/保留项中保留此限定。
- **截图目视**：`shot-outage-writefreeze.jpeg`（1320×2232，248,189 B）确认 `retrying · 回退重连中`、epoch17、红色写冻结文案、`草稿 A「」 B「」`（空）、禁用发送说明；`shot-auth-expired.jpeg`（264,774 B）确认 `auth-expired · 登录已失效`、epoch23、WS 401 说明、旧快照区域仍在、绿色连接/切会话按钮仍在。未见 cookie/token/配对码；cwd 显示 `%TEMP%\...` 形式。
- **Host 重启旁证**：`server.pid`=33900，进程 `DeepSeek Harness` 启动 2026-12-18 00:11:02.845，3092 监听 PID 33900；与 122.569 s 断线/00:11:24 恢复时间线不矛盾（未读/未打印 owner URL/token；`server.out.log` 仅作为运行状态检查，未入库）。
- **设备/host 时钟**：Host JSONL seq24 time 00:05:42.734 vs 设备收到 seq24 00:05:41.739 → **+995 ms**；seq8 Host 00:05:06.486 vs 设备 accepted 00:05:05.460 → **+1.026 s**。README §7.1 “相差 <1 s（约 0.6 s）”偏低；对账按 seq/rpcId，不依赖跨钟毫秒，结论不受影响（低 docs）。

## 5. REC-01..09 逐项判定（red）

| ID | red 判定 | 最终快照 / 耗时 / 重复 / 遗失 | 关键依据 / 缺口 |
|---|---|---|---|
| REC-01 回执前中断 | **部分（有保留）** — 回执未知用 20 ms 超时注入；真实飞行模式断网在本轮完成后，**非物理回执前断网** | 恢复后 cursor27/records28；真实断网 55,005 ms；该 rpc `90b7b9f0…` 恰 1 条；readback 27/28 added0/missing0/dup0/lost0；无自动重发 | `09/10`、truth（user seq24 唯一）、hilog；注入窗口内 Host 已收到并 21 ms 后 follow seq24；**未做“发送后、回执前切断网络/停 Host”** → §5 必过字面未达；无红线违反 |
| REC-02 流中断网 | **已实测** | 恢复快照 cursor35/records36；13,366 ms；4 retries（984/1886/3522/6893，caps 1/2/4/8）；dup0 lost0；seq33 1077 字 hash 与 Host 一致 | `13/14/15`、truth、hilog；cut 时 rev1047/+2574 字、最终 1077 字；重连后新快照/新 follow，旧流无再写入 |
| REC-03 退后台/回前台 | **已实测** | 35.4 s 后台 → 强制 epoch15；35 ms 新快照 cursor35/36；回读 35/36 ok；outage/recover 保持 3/3；无新事件 → 无重复 | `16`、hilog；回前台基线单独保存；无 pending 交互（本页无审批/待答 UI）可重读 |
| REC-04 会话切换 | **部分（有保留）** — A/B 归属、回 A 快照、B 文本 0 命中已实测；**草稿保留/滚动未实测**；T3 仅 A/B | 回 A 快照 cursor19/records20；A assistant seq17 1133 字；B assistant seq16 11 字；wrongSession 0；B 文本在 08 命中 0；readback 19/20 ok；dup0 lost0 | `06/06b/07/08`、truth、hilog；切 B 时 A 仍在流（rev42@00:05:06.349→switch .606）；08 全局日志仍留 B 的 rev 计数行（非文本）；**草稿空字段、代码有 draftA/B/onChange/saveDraft/loadDraft，未触发 onChange** |
| REC-05 Host 重启 | **已实测** | Host stop 122,569 ms；7 retries 804/1609/3516/6533/13589/24837/28835（caps 1/2/4/8/15/30/30）；重启后 epoch22 快照 cursor35/36 + seq36 `session/end-seed`；回读36/37；users/assistants/turns Δ0、B 不变；dup0 lost0 | `20–23`、truth、hilog、compare-host-restart；Host 进程 00:11:02.845 启动；无自动重放写；`end-seed` 为 Host 行为 |
| REC-06 身份撤销 | **核心已实测（有保留）** — 401→auth-expired→停重连/不循环/ truth 0 变化；auth-expired 后本地旧快照与若干按钮态未清理（披露） | 状态 auth-expired epoch23；旧快照停在 epoch22 cursor35/records36；follow cursor36/37（socket-lost）；WS 401；重试冻结 1；hilog 50→50（其后无行）；truth Δ0；dup0 lost0 | `24/25`、`device-revoke.json`、`devices-before-revoke.json`、truth；撤销 completed/revoked、设备 4→3；旧数据 RPC 不可再取；剩余见 §4/§8 低项 |
| REC-07 晚到旧帧 | **部分（有保留）** — 合成再投递真实旧快照到新 epoch，gate 丢弃已实测；**非网络迟到帧** | 注入1 / gate丢弃1 / 状态写入0；cursor35/records36 不变；hilog gate 日志；无新状态事件 | `18/19`、hilog 00:09:09.051；合成投递是同一 handler 的手动再喂；真实迟到帧未观测、无新旧交错时间线 |
| REC-08 退避/单任务 | **已实测** | 完整 1/2/4/8/15/30s 上限 + 向下抖动（≥80%）；7/7；严格单任务链；401 即停；恢复后停止重试 | §3.3、`20–23`、`24`、hilog、recovery.ts 代码（`retryTimer` 单定时器 + `handleLoss` 重入 guard + `openFresh` 清定时器）；见 §6 代码审查 |
| REC-09 写冻结 | **已实测（写冻结/禁点/无重放）**；**草稿保留未实测 → 该观察项部分** | retrying 时 `sendReady=false`、id40 点击无新 send；恢复后无自动重放（truth Δ0、rpc 仍 3 条各 1）；旧快照/冻结文案；截图可见；草稿仅空字段 | `21/22/23`、截图、代码 `canSend`；`sendReady` 由 `@State` + inline Button；**草稿文本未成功输入**，`草稿保留` 不能写已实测 |

## 6. 代码审查（关键点）

- `recovery.ts`：`backoffBaseMs` 1/2/4/8/15/30 s；`backoffDelayMs = round(cap*(1-0.2*r))`（r∈[0,1]，向下抖动，永不超 cap；≥80%）；`checkRetryTicks` 检查 cap/80–100% 带/等待；`GenerationGate.next/accept` 单调 epoch，旧帧在 reducer 前 reject；`diffSequences` 计算 added/missing/duplicate/lost/contiguous/cursorMatchesLast；`belongsToSession` 同时检查 sessionId + epoch。
- `RecoveryProbeView.ets`：每次连接 `gate.next()` 并新建 `NativeMuxClient`/follow reducer；`handleRawFrame` 先 `gate.accept(epoch)`，旧代次直接丢弃并计数（不写状态）；`follow` open 先于发送/快照（日志 `WS 101 open epoch=… · follow open …（先于发送/快照）`）；`handleLoss` 仅在当前 epoch/非 auth-expired 时；`connState==='retrying' && retryTimer!==-1` 丢弃重复 loss，`openFresh` 清定时器，单任务；`handleAuthExpired` 清 retry/rec01 timer 并冻结；恢复/退避路径无 `sendPrompt` 调用，无自动写重放；发送仅由按钮/rec01 定时器触发（`sendPrompt` 首行 `canSend()`）；`canSend` = `!sending && !authExpired && live && snapshotAt>0 && activeId`；`onForegroundCheck` 单独 `fgCheckAt`/基线，不动 outage/recover，`openFresh('foreground')`；`startFollowSwitch` dispose 旧连接、递增 epoch、清 `sendText`/`lastSend*`、加载对应 draft；草稿 `draftA/draftB` + `TextInput.onChange` 写回；**未触发模拟器 onChange**。
- **发现的低风险代码/UI 点**：`连接/重连 A`、`切到/连接 B`、`创建 A/B`、`回读对账` 的 `.enabled(...)` 未含 `!authExpired`（`sendReady` 含）；`prepareSessions()`/`runReconcile()` 无 `authExpired` 首页 guard；`refreshDerived` 在 authExpired 且 `reconnectSeriesActive` 时仍给 `recoveryText='尚未恢复到新快照：断线中…'`；`onForegroundCheck` 有 authExpired guard；`onMuxError` 对 401/403 走 `handleAuthExpired`。这些不改变 401 后“已停自动重连”和 truth 不变，但属于 UI/控制面一致性保留项（低，不阻断，建议后续统一禁用/改文案）。
- 另有 `RecoveryProbeView` 内 `currentSnapshotRaw`/`staleCandidateRaw` 在每次新连接保存上一连接快照；`injectOldSnapshot` 手动调用 `handleRawFrame` 属自测代码，不参与网络路径/自动行为。`staleInjected` 计数与 `gate.dropped` 同步；`gate.accept` 对当前帧/所有文本帧计数（不区分事件），页面展示的 `gate 丢弃` 是旧代次拒绝数。

## 6.1 P0-06 并入项核对（RUN-02 / RUN-06 旧页；对应 4D.3 决定②）

P0-06 §4D.3（lead 23:49）明确：“**RUN-02 generation 与 RUN-06 重开旧页按 §4 并入 P0-07**（P0-07 将显式记录 epoch/generation gate、旧帧拒收与恢复对账；P0-06 不补跑）……**若 P0-07 未覆盖并入项，应在 P0-07 验收时重开**”，并注明“P0-07 交付时重开并入项”。red 在 P0-07 中核对：

- **RUN-02 generation — 已覆盖（按并入定义）**：P0-07 每连接 `gate.next()` 递增值（`epoch`），每次 connect/快照日志带 epoch（如 `live epoch=15/22/23`），`GenerationGate` 对旧 epoch 帧先 reject（REC-07：epoch14→current15，注入1/drop1/writes0），恢复时做 `session/events` 回读对账（readback vs follow cursor/records 逐项）。**未单独取证 `NativeMuxClient.generation` 字段**——P0-07 以页面 `epoch` 作为 generation；按 lead 并入的语义（epoch/generation gate、旧帧拒收、恢复对账）可接受；若要求原 `NativeMuxClient.generation` 字段本身，则仍缺（低）。
- **RUN-06 旧页 — 未覆盖 / 未关闭（须重开）**：P0-06 未点“加载更早”的是 **P0-06 `SessionRunView` 历史屏首屏 25/41（`hasMore=true`，旧 16 条未加载）**。P0-07 的 `RecoveryProbeView` 回读固定单页 `beforeSeq:null, throughSeq:null, maxMessages:200`；**23 处设备 readback 全部 `hasMore=false`、0 处 `hasMore=true`**；P0-07 的会话最多 37 events，一页即可全量；所有 dump/日志/README **无“加载更早/还有更早/旧页/RUN-06”**（`consistency-checks.txt` 4 条 carry-over 检查均通过，并记录在 `independent-truth.json.p06Carryover`）。**“恢复对账”已覆盖，但“旧页/加载更早”未覆盖**；不能用 P0-07 的 readback 冒充 P0-06 旧页已测。
- **结论与处置**：按 4D.3，**P0-06 的 RUN-06 旧页并入项应重开**（中，验收缺口；见 acceptance OPEN-38）。lead 需决定：补测旧页（需能重现 P0-06 41-event 会话的 `SessionRunView` 或等价旧页加载；设备当前 auth-expired，补测需重新配对/恢复）或接受例外并永久披露；**在决定前不得写“P0-06 并入项已关闭”/“P0-06 条件已全部满足”**。此项不改变 P0-07 自身 REC-01..09 的独立复算，但影响 P0-06 通过条件与整体收口。

## 7. 泄漏与证据卫生（独立扫描；must-fix）

脚本 `leak-audit-p07.cjs` → `leak-audit-p07.txt/.json`（只读；已知值仅比对、不打印/不写）：

- **仓库文本 1,011 个（含 P0-06/P0-07 与 red-audit）/ 326 个已知值**（owner-token 3、credential-secret 9、cookie-fingerprint-key 155、deviceId 153、generic-credential-scalar 2、anonymous-user-id 3、p07-node-owner-cookie 1）→ **known-secret literal hits 0**；P0-07 **61 个文本**（含 red-audit）高风险模式 **0**；`p07-cookie.txt` 作为 secret 源加载（值不打印）。**无 cookie/token/owner-url/完整 deviceId/API key 入库**；`device-revoke.json` 的 `revoke.value` 用 `<TARGET_DEVICE_ID>`，设备列表只露 8 位前缀；truth 的 path/header 字段用 `<TEST_ROOT>`/`<RUNTIME>`。
- **MUST-FIX（LOW，证据卫生；非秘密、非阻断核心）**：**6 个 host truth JSON**（`before-rec01/02`、`after-rec02`、`before/after-host-restart`、`after-revoke`；不含 baseline `before-rec04`）在 `targets.A/B.summary.injectedUserMessages[0].text`（`runtime-context` 注入文本）内嵌**完整用户目录路径**，因该文本本身为 JSON 字符串、再嵌入 truth 后为 **4 反斜杠嵌套编码**：每个文件 **A/B 各 2 处 → 4 处**（`Current working directory` 的夹具全路径 + `Current DeepSeek Harness implementation checkout` 的完整 checkout 路径），**6 文件共 24 处**（夹具 12 + checkout 12）。作者 `leak-scan.cjs` 只有 1x/2x 反斜杠规则，**漏检**（作者结论 `1003 文本 / 326 值 / 0 命中 / 0 高风险 / 仅 leak-scan.cjs 自命中 x2`），README §8“truth.mjs 脱敏/仅隔离测试目录路径出现在设备 dump/README”、§7.5“隔离 runtime 只在 %TEMP%”/§7“无完整路径”口径不实。**red 复扫加 `json-escaped-x2-nested` 规则后：7 文件路径命中 = 6 truth + `leak-scan.cjs` 自身正则（3 处）**；设备 dump 全部为 `%TEMP%\...` 形式（无完整用户路径），截图目视无路径/凭据；truth/compare 其余字段 `C:` 全路径 0。**处置（lead/作者）**：README 如实披露 6 truth JSON 的注入上下文全路径（夹具 + checkout）；`leak-scan.cjs` 增加 4 反斜杠嵌套规则（建议同时加 `C:\\Users` 泛化规则）并重跑/更新计数；是否对 `truth` 的 `injectedUserMessages.text` 脱敏由 lead 定（脱敏后 red 需复核 hash/compare 是否仍自洽——当前 compare 不依赖 injected 文本）；重扫前请勿把 P0-07 标为清洁通过。
- 其余泄露面：`truth`/`compare` 无凭据/完整 deviceId；`device-revoke` 无完整 deviceId；`devices-before-revoke.json` 只 8 位前缀；2 张截图仅 `%TEMP%` cwd，无 cookie/token；`server.out.log`/owner-url 不入库（red 未写入任何值）。
- **MUST-FIX（LOW docs）**：README §4.6 称 `devices-before-revoke.json` 为“**4 台设备（目标 `1a702418…`、3 台 Edge）**”，但该 JSON 实测 `listBefore.devices.length=3`（`1a702418`+`128a1dd1`+`b1c38fb9`，2 台 Edge）；**4 台是随后 `device-revoke.json` 的 `listBefore`**（脚本再登录一台临时 Edge `cabcf0bb` 后 4 台 → 撤销目标 → `listAfter` 3 台 Edge）。README 需把两文件名/计数分开写（revoke 的 4→3 与 before-revoke 的 3 不矛盾）。
- **低 docs 差异（建议同修，非阻断）**：① README §4.6“**11 s 后**”：24/25 dump 的 `Generated` 为 `00:12:21`→`00:12:39`（**18 s**；`hilog-full` mtime 00:12:56，末行 00:12:15.790）；状态仍相同、50→50 期间无新日志成立，但时长口径应改（或说明仅约数）；② §4.8/§4.5 `send begin 00:07:40.673` 在现存 hilog（首行 00:07:42.855）/dumps 中不可见，建议改述为依据 21/22 无新 send + truth Δ0（或补原始 hilog）；③ §7.1 时钟差“<1 s/约 0.6 s”与实测约 1.0 s 不符（seq24 +995 ms，seq8 +1.026 s）；④ §3 基线“列表 22” vs `01-list`“共 20 个会话”（20 是创建 A/B 前，truth 22 是创建后；建议注明）；⑤ README 首行“待红队独立复核（00:20 +08）”待状态回填；⑥ §4.4 “B 文本命中 0（仅全局状态已清空）”建议改为“文本 0 命中；全局日志仍留 rev 计数行”。
- **must-fix 分级**：`MUST-1` truth 6 JSON 全路径 + leak-scan 规则/README §7/§8（LOW，非秘密/不阻断核心但 README 结论不实）；`MUST-2` README §4.6 devices-before-revoke 数量（LOW）；其余低 docs/UI 可作为同次修正或保留披露。**无凭据泄漏、无红线违反、无重复/丢失。**

## 8. 结论、must-fix 与 workspace 建议

- **red 严格结论：部分通过（有保留）**。核心能力（REC-02/03/05/06/08 及 REC-09 写冻结/禁点/无重放、REC-04 归属/回 A 快照、REC-01 回执未知后的不重发/恰 1 条）真实、独立可复算；**未发现红线违反、无重复执行、无丢数据、无凭据泄漏、无假成功**。
- **未达 §5 字面必过/必须观察的 3 项（须 lead 决策）**：
  1. **REC-01**：物理“点发送后、确认回执前切断网络/停 Host”未做；实际为 20 ms 回执窗口注入（Host 已收到、21 ms 后 follow 到 user）+ 本轮完成后的真实飞行模式断网（55 s）；无“未送达”分支的真实断网证据、无“回执前断网后 Host 未收到”路径。
  2. **草稿**：REC-04/REC-09 的“草稿保留”与 T3 的“草稿正确”未实测；仅 `TextInput` 空字段 + 代码（draftA/B、onChange、saveDraft/loadDraft）。`滚动锚点`/20 次快切/旋转/深色亦未测。
  3. **REC-07**：仅合成投递（上一连接真实旧快照 raw 再喂同一 handler），非网络迟到帧、无新旧交错时间线；gate 丢弃/计数/日志已实测，不能声称“网络晚到旧帧”已实测。
  4. **P0-06 并入项 — RUN-06 旧页未覆盖（须重开）**：P0-06 4D.3 约定 RUN-02 generation / RUN-06 重开旧页并入 P0-07，并明确“若 P0-07 未覆盖并入项，应在 P0-07 验收时重开”；RED 核对 RUN-02 的 epoch/gate+旧帧拒收+恢复对账已覆盖，但 **RUN-06 旧页未覆盖**（P0-07 23 个 readback 全 `hasMore=false`、无“加载更早”/旧页；`RecoveryProbeView` 单页 `beforeSeq:null/maxMessages:200`；P0-06 历史屏 25/41 `hasMore=true` 旧 16 条未重开）→ 见 §6.1/§8；不得写“P0-06 并入项已关闭”。lead 需决定补测旧页（需重新配对/恢复设备）或接受例外并永久披露。
  - **路径**：若 lead 认为上述 4 项可作为永久保留/例外接受（不重跑；设备当前 auth-expired 且目标设备已撤销，补测需重新配对/恢复设备），可在修完 MUST-1/2 并完成例外披露后另起回填把结论更新为 **通过（有保留）**（参照 P0-06 的 lead 决定 + 永久披露）；**红队不自行接受例外**。若要求严格补测（含 RUN-06 旧页重开），则维持部分通过并留待补测/重开。
- **must-fix（需 lead/作者改，不改核心证据）**：MUST-1（6 truth JSON 全路径 + leak-scan 4x 规则 + README §7/§8/§9 如实披露/重扫）；MUST-2（README §4.6 devices-before-revoke 3 vs 4 计数）；低 docs 差异见 §7 一并建议修。无阻断核心的 must-fix。**另有验收缺口（非 docs）**：P0-06 RUN-06 旧页并入项未覆盖 → 按 4D.3 重开（OPEN-38），需 lead 决定补测/例外。
- **T1–T4 映射**：T1 仅 REC-06 的 401/撤销/停重连子集（新配对/冷启动/端口/403/退出仍以 P0-03 部分通过为准）；T2 P0 子集（REC-04 发/流/切/回 A 快照、REC-02 补齐；工具/停止归 P0-05/P0-06）；**T3 仅部分覆盖**（A/B 两会话，无 C 待答/工具/审批/另端处理；草稿未实测；不得声称完整 T3）；**T4 部分**（REC-02/03/05/06/08/09 写冻结等；REC-01 非物理回执前断网、REC-07 合成；不得声称完整 T4 通过）。
- **workspace 建议**：**P0-07 保持 `[ ]`（不勾选）**。理由：本轮尚未收口（部分通过 + must-fix 待修 + 例外待 lead 决策 + P0-06 RUN-06 旧页重开）；且 §0.3 前置 P0-03/P0-04 仍部分通过（P0-06 也仍 `[ ]`）；不升级前置。注（建议）：「红队复核：部分通过（有保留；REC-01 非物理回执前断网、草稿未实测、REC-07 合成；P0-06 RUN-06 旧页并入未覆盖→重开；docs must-fix 待修）；按 §0.3 前置未收口、不勾选」。即使 lead 后续接受例外升“通过（有保留）”，前置未收口前仍不得写无保留 `[x]`。P0 未完成、不得把原生设为默认。
- **提交需求**：本次仅 red 的 `docs/native-acceptance.md` §4E/§0/§5/§6/§7/§8/顶部 + `artifacts/native/P0-07/red-audit/` 8 文件（未 commit）；lead 修 README/leak-scan 后可连同本回填一起 docs commit；请告知新 SHA/父/stats 以回填 §4E「提交」、§8、OPEN-33..38。`feat 2847210` + `README 回填 d99af62` 已核，本表暂记。

## 9. 复核产物与命令

- `unit-tests.txt`：独立全量 `node --test tests/unit/*.test.ts`（66/66）。
- `build-check.txt`：独立增量构建（exit0，1.385 s，33 tasks，HAP 未变）。
- `consistency-checks.cjs` / `consistency-checks.txt`：**268 ok / 0 FAIL**（含 4 条 P0-06 并入项 carry-over 检查）；`independent-truth.json`：摘要/retry 数列/发现（含 docFindings、host 进程启动时间旁证、`p06Carryover`）。
- `leak-audit-p07.cjs` / `.txt` / `.json`：独立泄漏扫描（1,012 文本、326 值、0 secret hits、0 high-risk、路径 7 文件 = 6 truth 24 处 + leak-scan.cjs 自身 x3；已知发现）。
- `review.md`（本文件）。
- 复现命令（red 环境，只读；不要运行会写作者证据的 `leak-scan.cjs` 原脚本）：
  - `node --test tests/unit/*.test.ts` → `unit-tests.txt`
  - `.\scripts\env\Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned` → `build-check.txt`
  - `node artifacts/native/P0-07/red-audit/consistency-checks.cjs` → `consistency-checks.txt`
  - `node artifacts/native/P0-07/red-audit/leak-audit-p07.cjs` → `leak-audit-p07.txt`
- 未运行 `truth.mjs`/`revoke-device.mjs`；未发 prompt/cancel；未停/重启 Host；未操作模拟器；未改作者证据；未 commit。

---

## 10. 复核后注记（终审回填，2026-12-18 00:33–00:37）

> 首轮（00:17–00:31）记录保持原样为审计轨迹：严格按 §5 字面 **部分通过（有保留）**。lead 于 **00:31** 决定接受 4 项例外并永久披露、不补测（写入 README §7.7/§7.8/§9.2、capabilities §6.4/§7、workspace 注记）；MUST 修复/首轮记录提交 **`657aaff`**。red 终审复扫/核对后，按 lead 决定把最终结论回填为 **通过（有保留）**（非无保留；保留项逐条保留，不写“已实测/已通过”；T3/T4 不完整；P0-06 仍通过（有保留），RUN-06 旧页不写“已覆盖/全部关闭”）。

### 10.1 lead 决定（00:31）与提交

- **接受 4 项例外 + 永久披露、不补测**：① REC-01 物理“回执前断网”未覆盖（仅 20 ms 回执窗口注入 + 本轮完成后真实 55.005 s 断网）；② 草稿文本输入/按会话保留未实测（T3 草稿/滚动/20 次快切/旋转/深色未测，T3 仅 A/B 部分）；③ REC-07 为合成再投递（非网络迟到帧；gate 机制已证）；④ **P0-06 RUN-06 旧页未覆盖 → 重开；lead 接受例外、永久披露、不补测；不写“P0-06 并入项已全部关闭”**；RUN-02 按并入定义（epoch/gate、旧帧拒收、恢复对账）覆盖，`NativeMuxClient.generation` 原字段未单独取证照旧披露。理由：核心恢复/退避/gate/无重放与无重复、无丢失、无串会话、无凭据泄漏已独立证实；设备 auth-expired 且目标设备已撤销，重配会改变已审计末态；与 P0-06 RUN-03 pending 例外同一路径。**上述均不标为已实测/已通过。**
- **`657aafffa77c80eb537209e57ad078c6428f647e`** — `docs(native): fix P0-07 must-fix and record first-round review`（2026-12-18 00:32:38 +08；父 `69449706e5c66b7c2ac36fd8b2b54892e5ec840a`；**16 files, +1,943/−61**）：README §7.6–§7.9/§8/§9、leak-scan 4 反斜杠规则+重扫、我们的首轮 acceptance + red-audit 9 文件、capabilities §6.3/§6.4/§7、workspace P0-06/P0-07 注记。其父 **`6944970`** — `docs(native): finalize P0-06 backfill and record P0-07 delivery`（00:17:48，父 `d99af62`，2 files +31/−11：capabilities/workspace）。提交后工作树 clean；red 终审改动未 commit，由 lead 紧随其后提交 `docs(native): finalize P0-07 ...`（最终 SHA 见 git log；不在 acceptance 预填）。
- 已核 `git diff --name-only d99af62..HEAD`：**只改 docs/README/leak-scan/red-audit**；`app/`、`device/`、`host/`（truth/compare）、`tools/`、最终 HAP 未变（HAP 仍 `85304A11…4B46`/2,603,472 B/00:04:04.947；独立 consistency 断言通过）。truth JSON 保留原始证据、未脱敏/未改动（lead 决定，与 P0-04/P0-06 同类 LOW 非秘密）。

### 10.2 终审复扫/核对结果（独立；`consistency-checks.txt` 273 ok / 0 FAIL）

- **MUST-1 关闭**：终审重跑 `leak-audit-p07.cjs` → **1,012 文本 / 326 已知值 / known-secret 0 / high-risk 0 / P0-07 62 文本 / 路径 7 文件 = 6 truth（每文件 x4）+ leak-scan.cjs 自身 x3**；规则 totals `json-escaped-x2-nested 25 / json-escaped-backslash 1 / dash-encoded-dir 1`。**作者 post-fix leak-scan 与 red 独立复扫逐项一致**（`leak-audit-p07.json.authorScanConsistency`）。README §7.6 已如实披露 6 truth JSON 注入上下文（A/B `summary.injectedUserMessages[].text`）4 反斜杠嵌套完整用户路径 24 处（夹具 12 + 安装目录 12）；撤回旧“truth 已脱敏/仅 scanner 自命中”口径；leak-scan 已加规则并重跑；truth 未改（保留原始证据，LOW 非秘密）。
- **MUST-2/低 docs 关闭（主项）**：README §4.6 已分文件：`devices-before-revoke.json`=3 台（目标 `1a702418` + Edge `128a1dd1`/`b1c38fb9`）；`device-revoke.json.listBefore`=4 台（多临时 Edge `cabcf0bb`）→ listAfter 3 台；4→3 不变。18 s 窗口（24→25 dump Generated 00:12:21→00:12:39）、时钟差约 1.0 s（995 ms/1.026 s）、`01-list` 20（创建前）/22（创建后）、`send begin 00:07:40.673` 改述为“21/22 无新发送 + 最近 accepted 00:07:40.717 + truth Δ0（原临时 hilog 行随 buffer 回绕）”、§4.4 B 无文本/仅 rev 计数行、§7.5 四个非发送按钮可点外观+guard+recovery 文案+旧快照低项——均已核并 0 docFindings。
- **P0-06 并入项/决定核对**：README §7.7 已披露 RUN-06 旧页未覆盖 + lead 例外；consistency 的 4 条 carry-over 检查（23 readback 全 `hasMore=false`、0 处 true、无旧页 token、单页 `beforeSeq:null/maxMessages:200`）仍成立；`p06Carryover.evidence.readmeMentionsRun0602=true/readmeDisclosesException=true`。**OPEN-38 保持“已决定（例外；非覆盖/非全部关闭）”；P0-06 仍通过（有保留），不升级前置。**
- **终审残留 LOW（不阻断；请 lead 最终 commit 一并修）**：① README §7.6 与 `leak-scan.cjs` 注释/输出把每会话路径数写成“2 夹具 + 2 安装”，实测 **每个 target（A 或 B）1 夹具 + 1 安装 = 2 处；每文件 A/B 各 2 处 = 4 处；6 文件 24 处 = 夹具 12 + 安装 12**（README §7.6 首句与 leak-scan note 需改；数字 24/12+12 仍正确）；② README §3 REC-04 行仍写“（仅全局状态已清空）”，与 §4.4 “全局日志仅 rev 计数行、无 B 文本”不一致，建议同步；③ README 首行/§9.3/§11、capabilities §6.4/§7、workspace P0-07 注记仍为“首轮部分通过/待终审”，待 lead 最终 commit 更新为“红队终审：通过（有保留）+ 4 项例外、永久披露、workspace `[ ]`”。上述为最终文档同步/措辞，不影响核心结论与 MUST-1/2 关闭。
- **复扫产物**：`leak-audit-p07.txt/.json`、`consistency-checks.txt`、`independent-truth.json` 已更新为终审版（首轮版在 `657aaff` 中保留）；`review.md` 本 §10 为终审注记。

### 10.3 终审结论

- **P0-07 最终：通过（有保留）**（lead 00:31 接受 4 项例外 + 永久披露；MUST-1/MUST-2 已修并经 red 终审复扫关闭；核心恢复/退避/gate/无重放/无重复/无丢失/无串会话/无凭据泄漏独立证实；无红线违反）。
- **必须逐条保留（不得写成无保留/已实测）**：REC-01 非物理“回执前断网”（仅 20 ms 回执窗口注入+本轮后 55.005 s 真实断网）；草稿文本输入/按会话保留、滚动/20 次快切/旋转/深色未实测；REC-07 合成再投递（非网络迟到帧）；T3 仅 A/B、T4 部分；`NativeMuxClient.generation` 原字段未单独取证；**P0-06 RUN-06 旧页未覆盖（重开→lead 例外；不写“P0-06 并入项已全部关闭”）**；auth-expired 低 UI 项；调试 10 会话/3 台 Edge、单 HAP/模拟器、ifconfig 无效、hilog 仅 00:07:42 后等；6 truth JSON 的原样完整路径（LOW 非秘密，已披露）。
- **P0-06 仍通过（有保留）**（不升级/不改其 4D 收口记录；新增 RUN-06 旧页重开→例外注记）；**P0-07 workspace 保持 `[ ]`**（§0.3 前置 P0-03/P0-04 仍部分通过、P0 未完成）；**P0 未完成、不得把原生设为默认**；T1–T4 仅 P0 子集部分覆盖，不声称完整。
- **收口（2026-12-18 00:38–00:39）**：终审回填已随 **`851cd42`**（完整 `851cd42ffc3057f799d133e3c30cf1224c01c9cc`，`docs(native): finalize P0-07 acceptance and close review`，00:38:36，父 `657aaff`，14 files +177/−78）提交；lead 在 `851cd42` 修正 OPEN-39（README §7.6/leak-scan note 每 target 1+1=2、A+B=4/文件、24=12+12；§3 REC-04；README/capabilities/workspace 终审同步；leak 重扫仍 1,012/326/0/0/62/7、totals 25/1/1）；**OPEN-37/OPEN-39 已关闭、P0-07 收口**；本 §10 由 red 在 00:39 补记 `851cd42`，随后 lead 仅提交本行版本 `docs(native): record P0-07 final commit references`（SHA 见 git log）；结论保持**通过（有保留）**，首轮部分通过留痕，4 项例外不标已实测/已通过，workspace `[ ]`、P0 未完成、不得原生默认。
