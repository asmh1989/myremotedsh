# P0-06 — 原生最小会话自检（RUN-01..07）

> 状态：**作者交付完成 → 红队复核：通过（有保留）**（2026-12-17 23:36 交付；23:54 最终结论）。本 README 记录作者侧证据、自检与 lead 的 docs 修正；独立复核、验收结论以红队写入的 [docs/native-acceptance.md](../../../docs/native-acceptance.md) 与 [docs/native-workspace.md](../../../docs/native-workspace.md) 回填为准。
>
> 交付提交：**`4208d6f`**（`feat(native): P0-06 native minimal session run`，完整 `4208d6fac9e468292bd7428e7461afbdb620ec14`；含本 README、代码、工具与证据）。docs 回填见 `docs/native-capabilities.md` §6.3 与 `docs/native-workspace.md` P0-06 注记（本 feat 之后的 docs 提交）。构建 HAP 的工作树 == 该 feat 提交树（见 §2 重构建校验）。

## 0. 结论

在**真实 DSH 2.x Host**（`2.0.1.3:3092`，隔离 runtime `%TEMP%\dsh-native-p04`）上，由 HarmonyOS 模拟器 `dsh_remote_api26` 的**纯 ArkUI** 页面 `SessionRunView`（无 WebView、无浏览器内核）完成 P0-06 最小会话闭环：

- **新建** → `session/create` 得到主会话 `session-9d7826bc-1d21-4ae6-81bf-b7bc9c2ce625`（cwd 为测试 workspace `a\same-name`）。
- **先订阅后发送**：WS 101 + `session/follow` 首快照 `23:29:46.318`（cursor 2 / records 3）**早于**首次 `session/prompt`（`23:29:56.696`）10378 ms；初始窗口 0 条对话消息。
- **首条唯一文本** `P0-06-a7c31f`：`user/message` seq 8 恰 1 条、`rpcId` 匹配、无重复；assistant/message seq 16（89 字）；`turn/end` seq 18 `completed`；WS `assistant-stream` 37 帧、revision 37、缺口 0。
- **第二条长文本 + 停止**：`user/message` seq 24；`turn/end` seq 27 **`aborted/user`**；停止后 1.5 s `cursor 27 / records 28 / assistant 2` 冻结未变；**无自动重发**；随后可再次发送。
- **只读工具**：专用提示 → `tool/call` seq 34 `name=read`（`p06-note.txt`）→ `tool/result` seq 35 `isError=false` 含 nonce → assistant/message seq 38（619 字，含 nonce）→ `turn/end` seq 40 `completed`。全主会话**唯一工具名 `read`**（无 pwsh/写工具）；workspace 前后树哈希**完全一致**。
- **回读**：设备内 `session/events`（cursor 40 / records 41）与 follow 窗口 seq 逐项相等；`extractHistoryView` 得到 user 3 / assistant 2 / toolCalls 1 / toolResults 1；离开回列表再点开会话历史，内容仍在。
- **电脑端对照**：Node 只读 `session/list`+`session/events`+`session/state` 与 Host JSONL（zstd 多帧）逐项对账；官方 Web UI（headless Edge，只读）打开**同一会话**：3 条 user 气泡与 Host 完全一致、无重复、turn 2 显示「已停止」、turn 1/3「已完成」、nonce 与 read 工具行可见；**Web 访问未新增任何 Host 事件**（cursor 40/JSONL sha 不变）。

| 自检 | 结果 |
|---|---|
| 单元测试 `node --test tests/unit/*.test.ts` | **60 pass / 0 fail**（含 P0-06 新增 5 项） |
| Host readback（`after-first` / `after-stop` / `after-tool` / `final` / `after-web`） | **24/24, 29/29, 36/36, 38/38, 32/32** 全 PASS（[`host/`](host/)） |
| Web 同会话对照 | **13/13 PASS**（[`web/web-compare.json`](web/web-compare.json)） |
| workspace 只读守卫（before 23:26:52 → after 23:32:18，覆盖 dry-run + 主跑） | **6/6 PASS**，树哈希 `6e94eadc…` 不变，2 文件 0 增删改 |
| 脱敏扫描（修订版：**946 文本 / 283 已知隔离凭据值**；含 red-audit 与当时 P0-07 在写文件） | **0 已知秘密命中；P0-06 高风险模式 0**；16 个文件含隔离测试路径（4 dump + 7 host JSON + README/扫描器/red-audit），已披露见 §7 |

作者未发现阻断缺陷；保留项见 §9。**红队复核（red-verifier，23:38–23:48）已回填至 [native-acceptance.md](../../../docs/native-acceptance.md) §4D 与 [`red-audit/`](red-audit/)：首轮部分通过（有保留）→ lead 接受 RUN-03 pending 瞬态例外并修正 docs 后，最终结论 通过（有保留）；无阻断失败、无红线违反、无凭据泄漏；must-fix 3 项为 docs/证据口径（LOW），已在本轮修正（§7/§9/§10）。最终结论/提交字段以 acceptance §4D 为准。**

## 1. 交付物

| 路径 | 说明 |
|---|---|
| `app/entry/src/main/ets/core/protocol/run.ts` | 新：纯 TS 会话摘要（`summarizeRun`、`userMessageByRpc`、`countUserMessagesByRpc`、`describeTurnEnd`、`buildRoundViews` 与类型）；`import type` 引用 history 类型，Node 可直接测 |
| `app/entry/src/main/ets/views/SessionRunView.ets` | 新：纯 ArkUI 最小会话自检页（新建/订阅/发送/停止/只读工具/回读/事件日志）；**无 WebView/Web 组件**；`aboutToDisappear` dispose WS |
| `app/entry/src/main/ets/workspace/NativeWorkspacePage.ets` | 入口：列表标题栏「P0-06 会话」；「原生最小会话自检（P0-06）」按钮；从列表选 cwd；顶层切换到 SessionRunView |
| `tests/unit/run.test.ts` | 新：5 项（S_REF 2 轮、P0-04 S_TOOL 工具、rpcId 对账、aborted/error 标签、buildRoundViews） |
| `tools/native-p06/workspace-guard.mjs` | 准备 `p06-note.txt` 夹具、记录 before/after 文件清单与树哈希 |
| `tools/native-p06/readback.mjs` | 只读 Host 对账：official pairing（内存）→ list/events/state → JSONL zstd 多帧 → RUN 断言 → workspace 复核；不发送/不停止 |
| `tools/native-p06/web-compare.mjs` | 官方 Web UI 只读对照（throwaway Edge + CDP，owner URL 仅在内存；不输入/不发送/不删改） |
| `artifacts/native/P0-06/host/` | 5 份 readback JSON + workspace before/after JSON |
| `artifacts/native/P0-06/device/` | 9 份 UI layout dump + 9 张截图 + `hap-facts.txt`（含 hilog 摘录）；`dryrun-build1/` 为 build1 试跑归档 |
| `artifacts/native/P0-06/web/` | `web-compare.json`、`web-state.json`、`web-conversation.txt`、3 张 Web 截图 |
| `artifacts/native/P0-06/` 根 | `leak-scan.cjs/.json/.txt`、`unit-tests.txt`、`build-log.txt`、`build-check.txt`（提交后从干净树重构建的确定性校验） |
| docs（docs 回填 commit） | `docs/native-capabilities.md` §6.3 + §7；`docs/native-workspace.md` P0-06 行注记（**不自行勾选**）；红队负责 `docs/native-acceptance.md` |

## 2. HAP 绑定与构建迭代

| 项 | 值 |
|---|---|
| **最终 HAP** | `app/entry/build/default/outputs/default/entry-default-unsigned.hap` |
| 大小 / mtime | **2,356,058 B** / `2026-12-17 23:29:21.691 +08` |
| **SHA-256** | **`1D1B121689055E52833AE665E8518C6D234131FCA6174F7C3EDD57CC7FD2F6C8`** |
| 构建 | `Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned` → BUILD SUCCESSFUL 23:29:21，8 s 112 ms，33 tasks（17 executed / 16 up-to-date）；仅既有 ArkTS warnings；`build-log.txt` |
| 设备安装 | `hdc -t 127.0.0.1:5555 install -r <HAP>` 成功；force-stop + start 后列表 8 条（含 dry-run）→ 主跑后 9 条（23:33）；`after-web` 时点 10 条，多出的 Web 侧空白会话见 §4/§9.10 |
| `bm dump -n com.asmh1989.dshremote` | `versionName 0.1.0` / `versionCode 1000000` / `appSignType none` / `debug true`；`installTime 1797515339464` = 21:48:59.464 +08；**`updateTime 1797521364861` = 23:29:24.861 +08**；`device/hap-facts.txt` |
| 源码绑定 | 最终 HAP 由本 feat 提交的同一工作树构建（HAP mtime 23:29:21.691 → feat `4208d6f` 23:37:03，**7 m 42 s**；期间做测试/回读/Web 对照；提交只新增 README/不改源码；`run.ts`/`SessionRunView.ets` 未再改动）；红队已独立重构建验证 HAP 未变 |
| 提交后重构建校验（23:38） | 从 `4208d6f` 干净树再次 `Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned`：BUILD SUCCESSFUL 1 s 605 ms，33 tasks（15 executed / 18 up-to-date）；HAP **SHA/size/mtime 完全不变**（`1D1B…F6C8` / 2,356,058 B / 23:29:21.691）→ `build-check.txt`；仅作者校验，红队应独立重构建 |
| 设备 | 模拟器 `dsh_remote_api26`，HarmonyOS 7.0.0(26.0.0)，1320×2232，hdc `127.0.0.1:5555` |

**构建迭代（如实披露）**：

| 构建 | 时间 | HAP | 用途 |
|---|---|---|---|
| build1 | 23:26:35.510 | 2,349,859 B，`F158E28D5C5E128C8524E2F9C2737E0B98E02B3B1CEC64CF05E3AB4D39C25102` | dry-run：新建 `session-3e1967…`、订阅快照、发 1 条唯一文本（模型自动触发 1 次 `pwsh` 只读列目录 + 2 次 `read`）；**非主证据**；dump/截图归档在 `device/dryrun-build1/`（含被键盘挡住首次点击、`-fill` 追加等试跑记录） |
| **build2（最终）** | **23:29:21.691** | **2,356,058 B，`1D1B1216…F6C8`** | 修复 3 处再构建：① 首快照初始窗口计数冻结为快照时值（build1 为当前窗口误标「初始窗口」）；② 明确「同 rpcId 条数=1（重复 0）」；③ 长文本提示加「不要调用工具」。主跑全部证据（`device/01..09`、`host/readback-01..05`、`web/`）均来自本 HAP |

> dry-run 的 `pwsh` 是**模型在收到裸 nonce 后自行选择**的；命令仅为 `Get-Location; Get-ChildItem -Force | Select-Object Mode,Length,Name`（只读列目录），sandbox 为只读，workspace 树哈希从 23:26:52 到 23:32:18 未变（§7），主跑**只出现 `read`**、无 `pwsh`、无任何写工具。dry-run 会话留在隔离 Host 中（标题「Cryptic Identifier String」），未删除；红队可独立检查其 JSONL。

## 3. RUN-01..07 对照

| 编号 | 要求 | 实际（设备 + Host 真相 + Web 对照） | 证据 |
|---|---|---|---|
| **RUN-01** | 开发入口新建测试会话；cwd 测试 workspace；纯 ArkUI 无 WebView | 列表点「P0-06 会话」→ 页面显示 cwd `%TEMP%\dsh-p0-test\native-p04\a\same-name`；点「新建测试会话（session/create）」→ `created session-9d7826… · 28 ms`（23:29:38.838）；Host list 出现、cwd `<TEST_ROOT>\a\same-name`；`SessionRunView.ets` 无 WebView/Web 组件（页面副标题「纯 ArkUI · 无 WebView」） | `device/01-open-view.txt`、`02-created.txt`、`p06-01/02*.jpeg`；`host/readback-01-*` list 项；源码 |
| **RUN-02** | 订阅并等初始快照，**先于发送** | WS 101 `23:29:46.314` → 首快照 `23:29:46.318`（4 ms），cursor 2 / records 3 / hasMore false / header cwd 回读=是 / title「（空）」；**初始窗口（快照时）** user 0（注入 0）/ assistant 0 / turn-end 0 / tool-call 0；首次发送 `23:29:56.696`（**晚于快照 10378 ms；订阅先于发送=是**） | `device/03-subscribed.txt`、`p06-03*.jpeg`；follow 日志 |
| **RUN-03** | 发唯一 `P0-06-<nonce>`；观察增量/完成/最终历史；服务端恰 1 条无重复 | 发送 `P0-06-a7c31f`（默认输入值；未用 `-fill`）。`requestId 571d454b-a32c-4d7b-8ca6-12020ca21a33`；`session/prompt` accepted `23:29:56.719`（23 ms，仅入 inbox 非完成）。`user/message` seq 8 `source.kind=user`、rpcId 匹配、同 rpcId 条数 1（重复 0）、同文本恰 1；assistant/message seq 16（89 字：「I don't have a task…」）；`turn/end` seq 18 `completed`；assistant-stream 37 帧（start 1/chunk 35/end 1）· revision 37 · 缺口 0 · 文本增量 389；follow cursor 19 / records 20、追加 17、event 帧 17；readback **24/24**；JSONL 21 行 / 7 帧 / 26,089 B / sha `04d22c78…`；state `running=false` | `device/04-first-round.txt`、`p06-04*.jpeg`；`host/readback-01-after-first.json` |
| **RUN-04** | 第二条 + 停止：停止判据、1.5 s 冻结、不自动重发、可再次发送 | 点「发送第二条」→ 420 ms 后点「停止本轮」。`requestId d7be21f3-f7c3-4cf7-88c0-dde3b0cdca33`；accepted `23:31:05.680`（41 ms）；`user/message` seq 24；assistant/message seq 25 仅 reasoning（426 字，text 0 字，无工具块）；**`turn/end` seq 27 `aborted/user`（turn 2）**；`cancel` POST `23:31:06.769` → accepted `23:31:06.800`。停止后 1.5 s：**cursor 27 / records 28 / assistant 2 → 冻结未变**；`after-stop` readback **29/29**：停止后至下一提示前事件为空；随后只读工具轮 accepted（§RUN-05）→ **可再次发送**；全程无自动重发 | `device/05-second-stopped.txt`、`p06-05*.jpeg`；`host/readback-02-after-stop.json` |
| **RUN-05** | 触发只读工具；验证无写副作用 | 专用提示「请用只读工具读取当前目录的 p06-note.txt…不要修改任何文件。」→ `requestId a5b26a3a-676c-47e2-84ab-b97aedf0e49c`；accepted `23:31:35.412`（40 ms）；`user/message` seq 32；assistant/message seq 33（tool-call 块 1）→ **`tool/call` seq 34 `name=read`**，callId `call_e49e3ea94f134990b62a3e98`，arguments `file_path=…\a\same-name\p06-note.txt` → **`tool/result` seq 35** 同 callId、`isError=false`、文本含 `P0-06-ONLY-READ-NONCE-4b9e` → assistant/message seq 38（619 字，含 nonce）→ `turn/end` seq 40 `completed`。主会话**唯一工具名 `read`**；readback **36/36**；workspace before/after 树哈希不变（2 文件 0 变化） | `device/06-tool-round.txt`、`p06-06*.jpeg`；`host/readback-03-after-tool.json`、`workspace-before/after.json` |
| **RUN-06** | 离开再回到该会话（或重启后重开） | 点「‹ 返回」→ 列表刷新（9 条、23:33）；主会话行标题自动生成「Identifier-only session request」、updated 23:31、sessionId `…9d7826…`；点开 → 原生「会话历史」屏显示同 session：`P0-06-a7c31f`、首条 assistant 89 字、长文本用户消息、「本轮已停止 · 这一轮已被停止…」、只读工具提示、read 结果含 nonce、最终 nonce 答复；`session/events` 回读 `cursor 40 / records 41 / hasMore false / 与 follow 窗口 seq 逐项相等=是`，历史视图 user 3 / assistant 2 / toolCalls 1 / toolResults 1 / hidden 31；Web 访问前后 Host 无新增事件（cursor 40、JSONL sha 不变） | `device/07-history-readback.txt`、`08-after-back-list.txt`、`09-reopen-history.txt`、`p06-07/08/09*.jpeg`；`host/readback-04-final.json`、`05-after-web.json` |
| **RUN-07** | 电脑端核对：同会话、无重复、停止一致 | 官方 Web UI（headless Edge，只读；仅点侧栏展开与打开会话行）打开同 `sessionId`：标题一致、3 条 user 气泡与 Host 文本逐字一致且唯一、首条 assistant 正常（去 markdown 差异后比对）、**turn 2 过程条显示「已停止」**、turn 1/3「已完成」、nonce 与 `read` 工具行在 DOM、最终答复含 nonce；**13/13 PASS**；未新增 Host 事件（`after-web` readback **32/32**、cursor 40、JSONL 同为 `7bfca49e…`） | `web/web-compare.json`、`web-state.json`、`web-conversation.txt`、`web-p06-*.png`；`host/readback-05-after-web.json` |

**RUN-04 的 `-11 ms` 说明（如实保留，不修饰）**：设备 dump 的「cancel 受理→turn/end 可见 -11 ms」是**显示时点**：Host 的 `turn/end`（aborted/user）经 WS 先到并刷新了 UI，随后 `session/cancel` 的 HTTP 回执才到（`23:31:06.800`），UI 在 RPC 回调里记录 `cancelAcceptedAt`，故差值为负。停止本身已生效：Host 事件 seq 27 `aborted/user`、停止后 1.5 s 冻结、`after-stop` readback 29/29；Web 对照也显示 turn 2「已停止」。**不是取消失败**；仅为时间显示符号瑕疵（保留项，见 §9）。

**RUN-03 的 pending 说明**：`session/prompt` 在 23–41 ms 即回 accepted；本页没有单独的乐观 user 气泡，pending 仅由 rpcNote 的「已 POST…等待回执」状态表示，未能截取 pending 瞬时画面。服务端确认以 `user/message.source.rpcId` 对账（恰 1 条、无重复）。见 §9。

## 4. Host 真相与对账（readback）

`host/readback-*.json` 均在 `--stage` 下 PASS；`session/list`、`session/state`、`session/events` 为只读 RPC；脚本从不发送/取消/停止；pairing cookie 只在内存，不入盘。

| 阶段 | 生成时刻 (+08) | 断言 | cursor / events | turn/end 汇总 | JSONL sha256 / 行 / 帧 / 字节 |
|---|---|---|---|---|---|
| `after-first` | 23:30:56 | 24/24 | 19 / 20 | completed | `04d22c7826e3e98f…` / 21 / 7 / 26,089 |
| `after-stop` | 23:31:23 | 29/29 | 27 / 28 | completed, aborted | `b27f7bf1f7c160ab…` / 29 / 10 / 28,255 |
| `after-tool` | 23:31:56 | 36/36 | 40 / 41 | completed, aborted, completed | `7bfca49e9e614f3a…` / 42 / 16 / 33,198 |
| `final` | 23:32:20 | 38/38 | 40 / 41 | completed, aborted, completed | `7bfca49e9e614f3a…` / 42 / 16 / 33,198 |
| `after-web` | 23:34:39 | 32/32 | 40 / 41 | completed, aborted, completed | `7bfca49e9e614f3a…` / 42 / 16 / 33,198 |

- 最终 JSONL SHA-256：**`7bfca49e9e614f3afb50257fade64b4b2c9f209df435e148a9d902ceed97c736`**；位于 `<RUNTIME>\home\sessions\--C-Users-sun-AppData-Local-Temp-dsh-p0-test-native-p04-a-same-name--\session-9d7826bc-…\session.v4.jsonl.zstd`（readback 内已脱敏为 `<RUNTIME>`）。
- **RPC `session/events` 与 JSONL 的 seq 列表、type 列表逐项全等**（各阶段均检查）；JSONL 头 id == sessionId、header cwd == 测试 workspace（`isSeeded=false, agentPreset=standard`）。
- `session/state` 在各阶段均 `active=true, running=false, queue=[], pendingInput=[]`，cursor 与 events 一致。
- 事件总数 41（seq 0..40）：权限基线 3（`permission/preset`, `sandbox/mode`, `approval/policy`）→ turn 1（seq 3..18）→ 标题事件 seq 19 → turn 2（20..27）→ turn 3（28..40）。`user/message` 共 6 条 = **3 条 user 发起**（seq 8/24/32）+ 3 条注入（seq 9/10/11，`source.kind` 非 user，未计入 user prompt 对账）；每轮 user 发起消息 `rpcId` 唯一、同 rpcId 条数=1、重复 0。
- **停止一致性**：`after-stop` 时 seq 27 之后无任何事件；之后工具轮在 seq 32 的 user/message 前只有下一轮的 setup 事件（28 `agent/inbox/spliced`, 29 `turn/start`, 30 `agent/inbox/spliced`, 31 `step/start`），无任何来自停止轮的 assistant/tool/turn-end；最终 seq 40 之后无事件。
- **只读工具**：`tool/call` seq 34 `name=read`、arguments 指向 `p06-note.txt`；`tool/result` seq 35 同 callId、`isError=false`、文本含 nonce；assistant/message seq 38 619 字含 nonce；全主会话工具名集合 = `{read}`；无写类工具、无 `pwsh`。
- **workspace 守卫**（`workspace-before.json` 23:26:52 / `workspace-after.json` 23:32:18，覆盖 dry-run 与主跑）：2 文件：
  - `notes.txt` 47 B `76cae67f0f797ec36df8684bf7cce2d3acb3b7a11e1f770d9eeddda500308e3b`（P0-04 夹具，未变）
  - `p06-note.txt` 62 B `e20f4dd865a37094a051e82da946bbfb0391b4b42e8f4a5c095148b7a2f64911`，内容 `P0-06 read-only tool fixture note: P0-06-ONLY-READ-NONCE-4b9e\n`
  - 树清单哈希 **`6e94eadc4232e337c4083d0ecc30c2af68c751d9538afab4390431611b30ea04`** 前后一致；6/6 检查通过（无增/删/改/内容变）。
- `session/list` 时点（修订，红队 must-fix）：`readback-04-final`（23:32:20）**9 条** = P0-04 的 7 条 + dry-run `3e1967…` + 主会话 `9d7826…`；`readback-05-after-web`（23:34:39）与红队 23:41 `--list` 为 **10 条**，多出空白 `session-a2962f22-26a1-48ed-9564-266919f1d270`（title null、cwd `b\same-name`、createdAt **23:34:16.169**、JSONL 351 B 仅 header、cursor 2）。主会话标题「Identifier-only session request」（Host 自动生成），`running=false`，`projectionsAsOfSeq=40`。
- **空白 `a2962f22…` 来源（lead 交代，非确证）**：它不属于 P0-06 主跑/dry-run，也**不是**最终 web-compare（`startedAt 23:34:42`）创建。Host 设备目录显示 23:34:14.9 有一次早于正式 web-compare 的临时 Edge owner 登录（设备 `f58376cd…`），1.3 s 后官方 Web 在最近工作区 `b\same-name` 自动建了这一空白会话；该次早先 Edge 尝试未留下独立产物，故只能判为 **Web 侧副作用的推断**。保留未删，不计入 P0-06 结果；红队独立报告已按 `origin TBD` 记录。

## 5. 时间线（+08）

| 时刻 | 事件 |
|---|---|
| 23:26:35.510 | build1 HAP（dry-run 用） |
| 23:26:52 | workspace before 基线（含新 `p06-note.txt`；此时 dry-run 尚未开始） |
| 23:27:07.362 | dry-run 新建 `session-3e1967b5…`（47 ms） |
| 23:27:13.859 → .864 | dry-run WS open → 首快照（cursor 2 / records 3） |
| 23:28:38.078 / .113 | dry-run 唯一文本（`P0-06-a7c31fP0-06-f3a9c`）发送 / accepted（34 ms）；seq 8 → seq 33 completed；模型自动 1×pwsh 列目录 + 2×read |
| 23:29:21.691 | **build2 最终 HAP** 构建完成 |
| 23:29:24.861 | 设备 `updateTime`（安装完成；23:29:26.353 hilog native probe ready count=8） |
| 23:29:38.838 | 主跑新建 `session-9d7826bc…`（28 ms） |
| 23:29:46.314 → .318 | WS 101 → 首快照（cursor 2 / records 3；初始窗口 0） |
| 23:29:56.696 / .719 | 首条 `P0-06-a7c31f` 发送 / accepted（23 ms）；seq 8, 16, 18；cursor 19 |
| 23:31:05.680 | 第二条长文本 accepted（41 ms）；seq 24, 25 |
| 23:31:06.769 / .800 | `session/cancel` POST / accepted；`turn/end` seq 27 aborted/user（WS 先到 11 ms）；1.5 s 冻结检查通过 |
| 23:31:35.412 | 只读工具提示 accepted（40 ms）；seq 32, 33, 34, 35, 38, 40 → cursor 40 |
| 23:32:10.231 | 设备内「回读最终历史」：cursor 40/records 41，seq 逐项相等=是；历史视图 3/2/1/1 |
| 23:32:18 / 23:32:20 | workspace after（树哈希不变）/ final readback 38/38 |
| 23:33 前后 | 返回列表（刷新 26 ms，9 条）→ 点开主会话历史（23:33:14 list loaded / 23:33:23 history loaded） |
| 23:34:14.9 → .16 | 一次早于正式 web-compare 的临时 Edge owner 登录（设备 `f58376cd…`）；官方 Web 在 `b\same-name` 自动新建空白 `a2962f22…`（未计入 P0-06 结果；见 §4/§9.10） |
| 23:34:39 | after-web readback 32/32（cursor 40 未变，无新增事件） |
| 23:34:42 → .50 | 正式 Web 对照 PASS 13/13（throwaway Edge；`startedAt` 23:34:42、boot 步骤 23:34:46；不写） |

## 6. 复跑命令（PowerShell，仓库根；先 `. .\scripts\env\activate.ps1`）

```powershell
# 1) 单测（纯 TS，Node 直接跑；60 pass）
node --test tests/unit/*.test.ts

# 2) workspace 夹具/基线（会写入唯一 p06-note.txt；重跑请换独立 cwd/session，避免覆盖既有证据）
node tools/native-p06/workspace-guard.mjs --mode before --out artifacts/native/P0-06/host/workspace-before.json

# 3) 构建/安装（仅需复现时；HAP 见 §2）
. .\scripts\env\activate.ps1
.\scripts\env\Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned
hdc -t 127.0.0.1:5555 install -r app\entry\build\default\outputs\default\entry-default-unsigned.hap
hdc -t 127.0.0.1:5555 shell "aa force-stop com.asmh1989.dshremote"
hdc -t 127.0.0.1:5555 shell "aa start -a EntryAbility -b com.asmh1989.dshremote"

# 4) 设备流程（模拟器 UI；dump/点击/截图沿用 P0-05 命令）
#    打开「P0-06 会话」→ 新建 → 订阅（等首快照）→ 发首条（默认 P0-06-a7c31f）
#    → 发第二条（长文本）→ 约 0.4 s 后点停止 → 等 1.5 s 冻结 → 发只读工具提示
#    → 回读最终历史 → ‹ 返回 → 刷新列表 → 点开主会话历史
#    （本目录 device/01..09 即逐步 dump；截图用 hdc snapshot_display + file recv）

# 5) 只读 Host 对账（替换为本次 sessionId）
node tools/native-p06/readback.mjs --session session-9d7826bc-1d21-4ae6-81bf-b7bc9c2ce625 --stage final --out artifacts/native/P0-06/host/readback-04-final.json

# 6) workspace 复核
node tools/native-p06/workspace-guard.mjs --mode after --before artifacts/native/P0-06/host/workspace-before.json --out artifacts/native/P0-06/host/workspace-after.json

# 7) Web 只读对照（headless Edge，9356 端口；用完关闭并删临时 profile）
node tools/native-p06/web-compare.mjs --session session-9d7826bc-1d21-4ae6-81bf-b7bc9c2ce625 --out-dir artifacts/native/P0-06/web

# 8) 脱敏扫描
node artifacts/native/P0-06/leak-scan.cjs
```

- 依赖：DSH 隔离实例 `2.0.1.3:3092` 在线（runtime `%TEMP%\dsh-native-p04`，含 owner-url/凭据，仓库外）；`readback` 通过 `%TEMP%\...\owner-url.txt` 官方配对（内存）后调用只读 RPC；**不打印/不写 cookie 或 owner URL**。
- 设备命令：dump `Emulator -instance dsh_remote_api26 -uiLayout -i`；点 `Emulator -instance dsh_remote_api26 -click <id>`；滑 `-slide "15 660 900"`；TEXTINPUT 最终主跑未使用（默认值即 `P0-06-a7c31f`）。`-fill` 在 dry-run 里验证过：会**追加**到已有文本且弹出 IME 挡住按钮，需 `hdc shell "uitest uiInput keyEvent Back"` 收起；主跑未再使用。
- `readback` 的 `--stage`：`after-first` / `after-stop` / `after-tool` / `final` / `after-web`（中间阶段允许后续 prompt 未发送）。

## 7. 脱敏 / 证据卫生

- `leak-scan.cjs` → `leak-scan.txt` / `leak-scan.json`（**红队复核后重跑（修订版）**，generatedAt：`leak-scan.txt` 2026-12-17T15:49:22.651Z / `leak-scan.json` 15:49:23.148Z；计数见 `leak-scan.txt`）：扫描仓库文本 **946** 文件、**283** 个去重已知隔离秘密值（owner-token 3、credential-secret 9、cookie-fingerprint-key 134、deviceId 132、generic-credential-scalar 2、anonymous-user-id 3；读取自隔离 runtime / 用户 profile / 环境变量，**值从不打印**）→ **仓库命中 0**；P0-06 文本高风险模式（sk-/Bearer/Cookie 值/query token/pairing code/api key/owner-url 字面量）→ **0**；隔离测试路径规则命中 16 文件（含 4 device dump、7 host JSON、README/扫描器/red-audit 文本本身）。扫描口径为 P0-06 收口时点（含 red-audit 与当时在写的 P0-07 文件），非后续状态。
- 未写任何 cookie、token、配对码、owner URL、真实用户数据、真实项目源码或未脱敏流量；`web/web-compare.json`、`web-state.json`、`web-conversation.txt` 经 redactor（owner URL/token、runtime、test root、TEMP）处理，文本中 0 处 `Users/AppData/dsh-p0-test`。**`host/readback-*.json` 与 `host/workspace-*.json` 并非全部脱敏（撤回旧表述）**：`<TEST_ROOT>/<TEMP>/<RUNTIME>` 占位符只覆盖 owner URL/runtime 引用；隔离测试路径仍在如下 7 个 host JSON 中，已如实披露（LOW，非秘密）。
- **如实披露的隔离测试路径（非秘密；同类 P0-04 红队已裁 LOW；含红队 must-fix 所指 host JSON）**：
  - 4 个 device dump + 1 张 Web 截图：`06-tool-round.txt`（read 参数）、`07-history-readback.txt`（工具调用/结果）、`09-reopen-history.txt`、`dryrun-build1/04b-first-round.txt` 含完整 `C:\Users\sun\AppData\Local\Temp\dsh-p0-test\native-p04\a\same-name`；`web-p06-conversation-top.png` 的「环境」面板截断显示同一路径。
  - **7 个 host JSON（红队独立发现）**：`host/readback-01/02.json` 的 `hostTruth.path` 含 dash 编码目录名 `--C-Users-sun-AppData-Local-Temp-dsh-p0-test-native-p04-a-same-name--`；`readback-03/04/05.json` 还含 `toolCheck.allToolCalls[0].arguments` 的 JSON 转义完整路径（`C:\\Users\\sun\\...\\p06-note.txt`）+ 该编码目录；`host/workspace-before.json` / `host/workspace-after.json` 的 `workspace` 为 JSON 转义完整 cwd。均为**隔离夹具 cwd**，不含真实项目/用户数据/凭据。
  - 扫描器修正：旧 `envPathRe` 只匹配单反斜杠字面量，漏 JSON 转义（双反斜杠）与 dash 编码目录名；修订版新增 `literal-backslash` / `json-escaped-backslash` / `dash-encoded-dir` / `posix-users-sun` 四类规则并逐文件列出（`envPathRuleTotals`/`envPathFiles` 见 `leak-scan.json`）。
- 本目录所有证据为 `.txt/.json/.md/.jpeg/.png/.cjs`（无 `*.log` 入库；构建日志保存为 `build-log.txt`、单测为 `unit-tests.txt`）；`device/hap-facts.txt` 含 6 行 hilog（`DshRemoteMux` 3 + `DshRemoteNative` 3，无凭据）。
- 隔离 runtime（含 owner-url/凭据）只在 `%TEMP%\dsh-native-p04`，未入库；供 P0-07 继续用，收尾再清理。

## 8. 清理

- throwaway Edge profile `%TEMP%\dsh-p06-web-edge` 与调试端口 9356 由 `web-compare.mjs` finally 关闭并删除；未改 registry/浏览器默认配置；未动真实 Edge profile。
- Host `3092` 保持运行、DSH runtime 保留供红队/P0-07；未停 Host、未删会话（dry-run + 主会话 + 既有 7 条 = 9 条；另 23:34:16 Web 侧出现 1 个空白会话 `a2962f22…`，现列表 10 条，未删，见 §4/§9.10）。
- 测试 cwd 保持 2 文件（`notes.txt` + `p06-note.txt`）；未清理（供复核）。
- 设备停在「会话历史」屏（主会话），HAP 为最终 build2（`1D1B…`）。

## 9. 限制与保留（作者自述；红队已复核）

1. **模拟器、单实例、单模型**（`vigo-dsv41-flash` Low）、隔离 Host、无弱网/TLS/真机；P0-06 仅 3 条主跑 prompt（2 完成 + 1 停止轮 + 工具轮），未做重复稳定性/长会话压测。
2. **dry-run 与迭代**：build1 试跑 1 次（会话 `3e1967…`，留在列表）；模型对裸 nonce 自动触发 **1 次 `pwsh` 只读列目录**（`Get-Location; Get-ChildItem -Force | Select-Object Mode,Length,Name`）+ 2 次 `read`；命令只读、sandbox 只读、workspace 树哈希自 23:26:52 至 23:32:18 未变；**主跑工具仅 `read`**。dry-run 还出现 `-fill` 追加/IME 遮挡与首快照标签旧版；build2 已修标签但**未重跑 dry-run 会话**。红队若认为 `pwsh` 属“写工具”范畴，请按事实裁决（非提示要求、无写操作、已披露）。
3. **pending 瞬间未截取**：accepted 23–41 ms；无独立乐观 user 气泡；pending 只有 rpcNote 状态，未留 pending 画面（RUN-03 部分按服务端 rpcId 对账证明恰 1 条/无重复）。
4. **调度/停止显示瑕疵**：`cancel 受理→turn/end 可见 -11 ms`（WS turn/end 先于 cancel HTTP 回执；见 RUN-04 说明）；停止轮 assistant/message seq 25 只有 426 字 reasoning，text 0 字（无部分正文）；Web 过程条显示「已停止」、无额外错误框。
5. **UI「文本增量 / 流式文本（尾部）」含 reasoning 增量**：首轮 389 字 vs 最终正文 89 字；停止轮 815 字全为 reasoning；工具轮后累计 1677 字 vs 最终 619 字。最终正文以 `assistant/message` text block / Host 回读为准，不把该计数当正文长度。
6. **工具轮 assistant 最终回答 619 字**除 nonce 外还附了一段线性一致性正文（模型自行续答被停止的第二条请求；不属于提示要求，也不影响 read/result 对账）；**没有**发生任何写入；`p06-note.txt`/`notes.txt` 与树哈希不变。
7. **Web 对照范围**：只读 DOM + 截图；read 工具行在折叠的 turn-process 内（`visible=false, state=ok`），未展开过程；未在 Web 发消息/新建/删除；Web 未触发 end-seed（cursor 40 不变，与 P0-04 S_B 不同）；Web 中 assistant 显示文本为 markdown 渲染后文本，比较时去反引号/星号并按空白归一（首答）；`web-state.json` 35 KB 原始 DOM 摘要。
8. **回读/重开路径**：RUN-06 通过返回列表 → 刷新 → 点开 **P0-04 历史屏** 验证持久化；`SessionRunView` 本身不提供输入已有 sessionId 恢复（每次重新建会话），未验证「杀进程后重开 P0-06 视图续跑」；重连/后台/断网归 P0-07。
9. **证据环境路径**：见 §7（4 个 device dump + 1 张 Web 截图 + **7 个 host JSON** 含隔离测试路径，非秘密）；旧 leak-scan 对 JSON 转义/编码路径识别有限（仅报出 4 dump + README），**修订版已扩为四类规则并重跑**；Web 文本 0 处 `Users/AppData`。
10. **列表/证据时点**：P0-06 新增 2 个会话后 `readback-04-final`（23:32:20）为 9 条；`readback-05-after-web` 与红队 `--list` 为 10 条（多出 23:34:16 Web 侧空白 `a2962f22…`，来源推断见 §4，未计入结果、未删）；P0-04 历史证据的 7 条为当时快照，未回改。主机时钟与 HAP mtime 差 ~3.17 s 属安装耗时，无 P0-05 的负差。
11. **未做**：审批/批准、多轮并发、失败注入、断网/退后台、Host 重启、身份撤销、旧帧隔离（P0-07）；没有 `session/prompt` 失败分支、`session/cancel` 被拒分支、畸形/未知流的界面表现（P0-05 已测 reducer 边界）。

## 10. 红队复核 must-fix 处置与 lead 决定（2026-12-17 深夜）

- **红队独立复核**：见 [native-acceptance.md](../../../docs/native-acceptance.md) §4D 与 [`red-audit/review.md`](red-audit/review.md)（红队独占写入；本 README 不改 acceptance）。首轮结论为**部分通过（有保留）**：核心 RUN-01/02/04/05/07 已实测，无阻断失败、无红线违反、无凭据泄漏；60/60 测、独立 JSONL 解码 16 帧/42 行/41 events、89 断言 0 失败、readback 24/29/36/38/32、Web 13/13、workspace 不变均独立复算。
- **本轮 docs 修正（对应红队 must-fix 3 项，LOW）**：① 撤回“host readback JSON 已全部脱敏”，如实披露 7 个 host JSON 的隔离测试路径，并把 leak-scan 扩为四类路径规则后重跑（§7/§9.9）；② 列表数改为 `readback-04-final` 9 条 / `after-web` 及之后 10 条，交代 `a2962f22…` 为 23:34:14.9 早先临时 Edge owner 登录后官方 Web 自动建的空白会话（推断；不属 P0-06 结果），见 §4/§5/§9.10；③ §0 扫描计数统一为修订版数字，§2 源码绑定时间改为 HAP→feat 实际 7 m 42 s。
- **lead 决定（供红队回填 acceptance）**：
  1. **接受 RUN-03 “本地 pending→确认”瞬态未截取例外（不重跑）**：主跑 accepted 23–41 ms，无独立乐观气泡；代码具备 pending 文案/禁重入/回执确认后才计 accepted，但未留 pending 落盘画面。为不改已审计的 41 events 基线、不新增计费回合，接受该例外并永久披露为保留项（§9.3）。
  2. **RUN-02 generation 与 RUN-06 重开旧页**：按 §4 并入 **P0-07**（P0-07 将显式记录 epoch/generation gate、旧帧拒收与重开/恢复对账；P0-06 不补跑）。
  3. **workspace P0-06 勾选**：按 §0.3，前置 P0-03/P0-04 仍未收口，**保持 `[ ]` 不勾选**（即使结论为通过（有保留））；不因此升级任何前置。
- **收口提交**：本轮 docs 修正与 red-audit 入库见 `docs(native): close P0-06 ...`（SHA 由红队回填 acceptance §4D/§8；以 `git log` 为准）。

---

## 2026-12-20 P0 前置重评 addendum（只追加；不改原文/raw）

- **重评结论：P0-06 → 通过（有保留）**（原结论不变；2026-12-20 前置 P0-03/P0-04 重评收口后按原结论勾选 `[x]`；依据 [docs/native-acceptance.md](../../../docs/native-acceptance.md) §4AB / §4D）。
- **RUN-06 旧页例外保留**：原首屏 25/41、`hasMore=true`、未点“加载更早”；lead 2026-12-18 00:31 已接受为例外、永久披露、不补测。**当前 P2 仍无真实多页设备证据**（P2-01 README 明示缺真多页前插/旧页锚点；当前 follow 快照通常单页）——**不写“旧页已被后来实测关闭/推翻”**；可留待 P1-05 补。
- **其他保留照旧**：RUN-03 pending 瞬态例外、RUN-02 按 P0-07 epoch/gate 覆盖但 `NativeMuxClient.generation` 原字段未单独取证、模拟器/单模型等原披露不变。本次只追加文档，无新测试/构建，不改 raw/HAP/时间。
