# P0-06 红队独立复核 — 原生最小会话（RUN-01..07）

> 复核者：red-verifier（独立于实现；不操作模拟器、不发 prompt/取消、不停 Host/重启、不改作者证据、不 commit）
> 复核时间：2026-12-17 23:38–23:48（首轮，Asia/Shanghai）；复核后注记 23:49–23:54（§9）。对象：交付 **`4208d6f`**、docs 回填 **`1ca94f9`**、收口 **`33f2079`**（23:49）、最终回填 **`ecf2fa0`**（23:52）
> 主证据：[`artifacts/native/P0-06/README.md`](../README.md)；清单：[`verification-plan.md` §4](../../P0-01/red-audit/verification-plan.md)
> **结论：部分通过（有保留）** —— 核心链路（新建→先订阅后发→首条唯一文本→停止→只读工具→回读→Web 对照）真实、闭环、可独立复算，**未发现红线违反、无凭据泄漏、无阻断失败**；但 RUN-03 的必须观察项“**本地 pending→确认**”没有落盘证据（accepted 23–41 ms，作者已披露 pending 瞬态未截取、无独立乐观气泡）；RUN-02 的“连接代次/generation 记录”只在 `NativeMuxClient` 内部 guard，未在设备证据显式记录；RUN-06 重开历史屏只加载首屏 25/41（`hasMore=true`，旧页未点）。故**不满足 §4“RUN-01–05 必过”的字面全项**，记**部分通过（有保留）**。另有 **docs/证据卫生 must-fix**（LOW，无秘密）：README §7/leak-scan 的“readback JSON 已全部脱敏”不实（host 7 文件含隔离测试路径/编码路径）；README 的列表 9 条 ↔ 实际 10 条等。详见 §7/§8。
> **最终结论（经 lead 23:49 决定与 `33f2079`/`ecf2fa0` 处置；见 §9）：通过（有保留）** —— lead 接受 RUN-03 pending 瞬态未截取例外（不重跑、永久披露）；RUN-02 generation / RUN-06 重开旧页按 §4 并入 P0-07；docs/证据卫生 must-fix 3 项已修并复扫确认，可选低文档项亦在 `ecf2fa0` 修。§1–§8 为首轮记录；最终以 §9 为准。

---

## 1. 范围与方法（只读）

- **未做**：未操作模拟器/未点 UI/未 `hdc install`/未停或重启 3092/未发 prompt/未取消/未改 session/未写作者证据/未 commit。
- **做的**：读 README/5 份 readback JSON/workspace before-after/Web compare-state-conversation/9 份主 dump/`hap-facts.txt`、实看 `p06-05-second-stopped.jpeg` 与 Web `web-p06-conversation-top.png`；重跑单测；独立增量 build；**直接多帧 zstd 解码 `%TEMP%\dsh-native-p04` 中主会话与 dry-run 的 `session.v4.jsonl.zstd`** 重算；独立重算 workspace 树哈希（读实际文件）；只读 RPC：`node tools/native-p05/reference.mjs --snapshot <主会话> --out artifacts/native/P0-06/red-audit/main-snapshot-readonly.json` 与 `--list`（official pairing 在内存/隔离凭据库，未 prompt/cancel；输出只落 red-audit）；独立泄漏/路径扫描。
- **产物**（均在 `artifacts/native/P0-06/red-audit/`）：`review.md`、`consistency-checks.cjs/.txt`（**89 ok / 0 FAIL / exit 0**）、`jsonl-independent.json`（独立解码的脱敏摘要）、`leak-audit-p06.cjs/.txt`、`unit-tests.txt`、`build-check.txt`、`device-facts.txt`、`session-list-readonly.txt`、`main-snapshot-readonly.json`。
- 注：复核期间 lead 已开始 P0-07（23:42 出现未跟踪 `app/entry/src/main/ets/core/protocol/recovery.ts`）；本复核不将其纳入，也不对它做任何判断；red 自己的只读 snapshot/list 可能向隔离 runtime 凭据库新增配对记录（非会话/工作区改动）。

## 2. 交付提交与工作树

| 项 | 复核结果 |
|---|---|
| 交付 `4208d6f` | 完整 `4208d6fac9e468292bd7428e7461afbdb620ec14`，`feat(native): P0-06 native minimal session run`，2026-12-17 23:37:03 +0800，父 `3308c2f`；**57 files changed, 10,434 insertions(+), 1 deletion(-)**（`run.ts` 384 行、`SessionRunView.ets` 1421 行、`NativeWorkspacePage.ets` 修改、`run.test.ts` 132 行、`tools/native-p06/*`、`artifacts/native/P0-06/*`；**`docs/` 不在该提交**） |
| docs 回填 `1ca94f9` | 完整 `1ca94f90944e92e57ff83f061948c6cc33de3357`，`docs(native): record P0-06 delivery and capabilities`，23:38:13 +0800，父 `4208d6f`；**6 files changed, 49 insertions(+), 15 deletions(-)**：`P0-06/README.md`、`P0-06/build-check.txt`、`leak-scan.json/.txt`、`docs/native-capabilities.md`、`docs/native-workspace.md`（P0-06 注记“待红队复核·不勾选”） |
| 工作树 | red **23:38:46** 复核：`HEAD=1ca94f9`，`git status --short` **0 行 / `-uall` 0 项 clean**。随后 lead 开工 P0-07（`?? recovery.ts` 等）与 red 写 `red-audit/`，不属 P0-06 交付 |

## 3. HAP / 设备 / 构建绑定

- **HAP**：`entry-default-unsigned.hap` **2,356,058 B**、mtime **2026-12-17T23:29:21.6917320+08:00**、SHA-256 **`1D1B121689055E52833AE665E8518C6D234131FCA6174F7C3EDD57CC7FD2F6C8`**（与 README/任务一致；`device-facts.txt`）。
- **设备（只读 `bm dump -n com.asmh1989.dshremote`，23:38:57）**：`versionName 0.1.0` / `versionCode 1000000` / `appSignType none` / `debug true`；`installTime 1797515339464 = 21:48:59.464`；**`updateTime 1797521364861 = 23:29:24.861 +08`**（= HAP mtime + 3.169 s，正常安装耗时；与 P0-05 的负差不同）；hdc `127.0.0.1:5555`；`3092=listen(PID 24392)`、`3093=none`。
- **源码/提交**：P0-06 三个源码文件 mtime `run.ts 23:25:15`、`NativeWorkspacePage.ets 23:26:24`、`SessionRunView.ets 23:29:07` → 均 < HAP 23:29:21.691；HAP 构建后只有 README/证据/文档变化，`4208d6f` 的代码与构建树一致。README §2 写“构建于提交前 1–2 分钟”不精确：HAP mtime 23:29:21.691 → feat 提交 23:37:03（**+7m42s**，测试/回读/Web 对照在中间）；属文档措辞（低），不影响绑定。
- **独立重建**：red 在 23:39 跑 `Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned`（当时工作树=1ca94f9，P0-07 文件尚未出现）：**exit 0、`BUILD SUCCESSFUL in 1 s 621 ms`、33 tasks（15 executed / 18 up-to-date）、build 前后 HAP 字节/大小/SHA 完全一致**（`build-check.txt`；非 clean-room）。作者 `build-check.txt` 亦记录干净树 23:38 重建 `1 s 605 ms`、33 tasks（15/18）、同 SHA/size/mtime。
- **证据时间线**：`hap-facts.txt` 6 行 hilog：23:29:26 list 8（含 dry-run）→ 23:29:46.314 `mux ws open: http=101` → 23:33:14 list 9 → 23:33:23 `native history loaded: events=25 pages=1 hasMore=true`；与主 dump 的 session/create 23:29:38.838、首快照 23:29:46.318、回列表 23:33、重开历史一致。

## 4. 独立复算

- **单测**：`node --test tests/unit/*.test.ts`（node v24.15.0）→ **tests 60 / pass 60 / fail 0 / skipped 0，exit 0**（`unit-tests.txt`；新增 `run.test.ts` 5 项：S_REF 两轮、P0-04 S_TOOL、rpcId 对账、aborted/error 标签、`buildRoundViews`）。
- **直接 JSONL 解码（不经作者 readback；zstd 魔数分帧，16 帧）**：主会话 `session-9d7826bc…` = **33,198 B / 16 帧 / 42 行 / 96,220 明文字节 / SHA-256 `7bfca49e9e614f3afb50257fade64b4b2c9f209df435e148a9d902ceed97c736`**（与 README/readback 一致）；header `{type:session,version:4,id=主会话,cwd=…\a\same-name,isSeeded:false,agentPreset:standard}`；**41 events seq 0..40 连续**；类型计数与 `readback-04.hostTruth.eventTypes` **逐键相等**；`eventTimeline` seq/type 与独立解码全等。
  - `user/message` 6 条 = **3 条 `source.kind=user`（seq 8/24/32，文本 12/125/52 字）** + 3 条注入（seq 9/10/11：runtime-context / skill-catalog / time-context）；runtime-context 明写 **file policy: read-only**。文本分别 `P0-06-a7c31f` / `P0-06 长文本（RUN-04）…` / `请用只读工具读取当前目录的 p06-note.txt…不要修改任何文件。`；3 个 rpcId 互异、每个 rpcId 在 user/message 中恰 1 条（**重复 0**），与 `readback-04.userRows` 文本/rpcId 全等。
  - `assistant/message` seq **16/25/33/38**；正文长度 **89 / 0 / 0 / 619**；seq25 仅 reasoning（426 字，无 text 块）；seq16 文本与 readback round1 一致；seq38 含 `P0-06-ONLY-READ-NONCE-4b9e`。
  - `tool/call` 恰 1 条 seq34 `name=read`、`callId=call_e49e3ea94f134990b62a3e98`、arguments 指 `p06-note.txt`；`tool/result` 恰 1 条 seq35 同 callId、`isError=false`、内容含 nonce；**主会话工具名集合 = {read}**。
  - `turn/end` seq **18 completed(turn1) / 27 aborted(turn2, reason.reason.kind=user) / 40 completed(turn3)**；seq28–31 仅 setup（inbox/turn-start/step-start），无 assistant/tool/turn-end；seq40 后无事件。
- **workspace（读实际文件重算）**：实际仅 2 文件 `notes.txt`（47 B / sha `76cae67f…`）与 `p06-note.txt`（62 B / sha `e20f4dd8…`，内容=nonce 夹具）；独立 manifest `name\tSize\tsha256`（排序）→ `sha256` = **`6e94eadc4232e337c4083d0ecc30c2af68c751d9538afab4390431611b30ea04`**，与 `workspace-before/after` 及 README 全等；after：`added/removed/changed=[]`、6/6 checks ok、pass=true；before 23:26:52.335 → after 23:32:18.073（覆盖 dry-run+主跑）。实际文件内容与 before 一致。
- **readback 5 阶段**：checks **24/24、29/29、36/36、38/38、32/32**（pass=true、0 failed）；cursor/events：19/20 → 27/28 → 40/41 → 40/41 → 40/41；JSONL sha 前缀 `04d22c78…` → `b27f7bf1…` → `7bfca49e…` → `7bfca49e…` → `7bfca49e…`；每阶段 `state.active=true, running=false, queue=[], pendingInput=[]`；`rb2.stopCheck.round2TurnEnd.seq=27 kind=aborted abortReasonKind=user`、`eventsAfterStopBeforeNextPrompt=[]`；`rb4.toolCheck.toolNames=["read"]`、1 call/1 result、isError=false；`rb4.hostTruth` 42/16/33198/96220 与独立解码一致。
- **Web 同会话**：`web-compare.json` **13/13 ok、warnings=[]**；`sessionAttr=主会话`、`userNodeCount=3`、`messageRoleCounts={user:3,assistant:2}`、3 条 user 气泡文本**逐字等于** Host 3 条 prompt；turnProcess = 1「已完成」/2「已停止」/3「已完成」；1 个 `read` 工具行（`state=ok, visible=false` 在折叠过程内）、1 个 tool-call 节点、0 error；visible 文本含首答与 nonce 终答；`hostCompare.cursor=40, turnEndKinds=[completed,aborted,completed], jsonlSha=7bfca…`。实看 `web-p06-conversation-top.png`：3 条用户气泡、`已停止`、nonce、环境面板路径截断可见。
- **只读当前状态（red，23:40:36 快照 / 23:41 `--list`）**：主会话 **cursor 40 / 41 events**，末事件 seq40 `turn/end completed`，state `{active:true,running:false,queue:[],pendingInput:[]}`，listItem title「Identifier-only session request」/cwd `<TEST_ROOT>\a\same-name`/asOfSeq 40（`main-snapshot-readonly.json`）。`--list` **count=10**（详见 §7 观察）。

## 5. RUN-01..07 判定（red）

| ID | 判定 | 依据摘要 | 保留/缺口 |
|---|---|---|---|
| RUN-01 新建 | **已实测** | `session/create` 真实返回 `session-9d7826bc…`（28 ms；dump 02）；Host list/readback 有该会话、cwd 回读正确；`SessionRunView` 为纯 ArkUI（源码无 WebView/ArkWeb/Web 组件；UI 文本“纯 ArkUI·无 WebView”）；非 WebView/未用完整 Web 页发送 | **未抓 Web 请求 UA**（无 WebView 组件 + 无 Web 加载路径的源码证据替代） |
| RUN-02 订阅首快照 | **已实测**（generation 记录弱） | WS 101 23:29:46.314 → 首快照 23:29:46.318（cursor 2 / records 3，初始窗口 user0/assistant0/turnEnd0/tool0）→ 首次 prompt 23:29:56.696，**早 10,378 ms**；snapshot header cwd 回读=是 | **“连接代次/generation 记录”未在设备 dump/README 显式记录**（`NativeMuxClient.generation` guard 在代码；以 WS open/snapshot/send 时间顺序与首次连接代替） |
| RUN-03 发送唯一文本 | **部分**（核心全过；pending 未取证） | accepted:true 23 ms；user seq8 恰 1（rpcId 匹配、重复 0）；assistant seq16 89 字；assistant-stream 37 帧（1/35/1）rev37 缺口0、文本增量 389（含 reasoning）→终文 89；turn/end 18 completed；最终历史/JSONL/Web 全等；follow 19/20 | **必须观察“本地 pending→确认”无落盘证据**：accepted 23 ms、无独立乐观气泡，快照只见确认后状态；代码上 pending 文案/禁重入存在（SessionRunView 855/868/881）但未截到。**这是本项不能记完全通过的原因** |
| RUN-04 第二条+停止 | **已实测** | accepted 41 ms；user seq24；assistant seq25 仅 reasoning 426 字/text 0；**turn/end 27 aborted/user**（Host 事件）；停止后 1.5 s freeze cursor27/records28/assistant2；after-stop 无事件（next setup 28–31）；随后第 3 轮成功（可再次发送）；Web 显示「已停止」/1、3「已完成」 | 停止显示 `cancel 受理→turn/end 可见 -11 ms`（设备同钟；WS turn/end 先到、cancel HTTP 回执后到）为 UI 符号瑕疵；停止事实由 Host aborted/user+Web 独立支撑，**非仅 UI 文案** |
| RUN-05 只读工具 | **已实测** | 专用提示→user seq32→`tool/call` seq34 read(p06-note.txt)→`tool/result` seq35 isError=false 含 nonce→assistant seq38 619 字含 nonce→turn/end 40 completed；主会话唯一工具 read；JSONL 含 tool 块；workspace 树哈希前后不变/2 文件未变；UI 工具调用/结果可见（06/09） | 工具轮 619 字除 nonce 外还续写了被停止的第 2 条正文（模型自答；无写入）；**dry-run build1 有 1 次 `pwsh` 只读列目录**（见 §6，不属主跑） |
| RUN-06 重开/回读 | **部分**（可按 §4“视 P0-07 并入”） | 回读 cursor40/records41、与 follow 窗口 seq 逐项相等=是；历史视图 user3/assistant2/toolCalls1/toolResults1/hidden31；返回列表 9 条（23:33）→点开原生历史屏（同 session，显示首答、长文本用户消息、「本轮已停止」、read 工具/结果/nonce 等） | **重开屏只加载首屏 25/41 事件**（user2/assistant2/tool2/hidden16；`hasMore=true`，UI 明示“还有更早的消息未加载（已加载 25 条事件；第 1 页）”；hilog 23:33:23 同）——**未点“加载更早”验证旧页**；完整 41 条由 07 回读与 Host JSONL 对账。`SessionRunView` 不支持按 sessionId 恢复（经列表→P0-04 历史屏） |
| RUN-07 Web 对照 | **已实测** | 同一 Host/会话；13/13；sessionId/title 一致；3 条 user 气泡逐字匹配且唯一；首答（去 markdown）与终答（nonce+正文）可见；turn2「已停止」、turn1/3「已完成」；read 工具行（折叠内 `visible=false, state=ok`）；Web 前后 cursor 40/JSONL sha 不变（无 end-seed） | Web 只读 DOM+截图；read 行未展开；assistant 比较含 markdown 归一；Web 未发消息/新建/删除 |

**红线核对（§4 末）**：未用完整 Web 页/隐藏 WebView 发消息（纯 ArkUI；Host 会话由原生 `session/create`+`session/prompt` 产生；Web 仅事后只读）；未回放硬编码 transcript（真实 Host/模型/JSONL）；未只凭 UI 文案判停止（Host turn/end aborted/user + JSONL + Web）；未触发写工具/生产项目（主跑仅 read，workspace 哈希不变；dry-run 的 pwsh 只读，见 §6）；回执不确定未重发（代码不自动重试；3 个 rpcId 各恰 1 条 user/message；无重复 prompt/事件）。

## 6. dry-run 的 `pwsh` 与其它保留项判断（red）

- **build1 dry-run 的 `pwsh`（一次）不属于写工具红线违反，可接受为已披露的 dry-run 流程偏差**：独立解码 `session-3e1967b5…`（29,843 B/14 帧/34 events，SHA `385da782…`）→ tool calls **`pwsh`×1（seq17）+ `read`×2（seq25 notes.txt、seq26 p06-note.txt）**；pwsh 实参恰为 `Get-Location; Get-ChildItem -Force | Select-Object Mode,Length,Name`（无写动作 token），结果仅是目录列表（notes.txt/p06-note.txt/Mode/Length）；3 个 tool/result 均 `isError=false`；runtime-context 与主跑一样明写 **read-only 文件策略**；workspace 树哈希从 23:26:52 到 23:32:18 不变；**主跑（全部验收证据）唯一工具 read、无 pwsh**。故：无任何写副作用、未触生产项目、未触写工具（pwsh 是通用 shell 但该调用只读）；但 dry-run 提示未约束工具，属流程瑕疵，**不得把 build1 当 P0-06 主证据**（README 已如此定）。若 lead 按“字面禁止任何 shell 工具”口径，可仅记为已披露偏差，不影响主跑结论。
- **文本增量含 reasoning**：assistant-stream 的 `文本增量` 计入了 reasoning 增量（首轮 389 字 vs 正文 89；停止轮累计 815 全 reasoning；工具轮 1677 vs 正文 619）。UI 标签“文本增量”易被误读为正文；round 对账以 assistant/message 正文为准，README §9 已披露。保留（低，UX/口径）。
- **停止 -11 ms**：23:31:06.769 POST cancel（设备钟）→ 23:31:06.789 WS turn/end（seq27）→ 23:31:06.800 cancel HTTP accepted；turn/end 先于回执 11 ms，故显示负值。停止本身由 Host `aborted/user` + JSONL + Web「已停止」证明；保留（低，显示）。
- **工具轮 assistant 619 字**含 nonce + 对被停止第 2 条请求的续写正文（模型自发；不属提示要求）；无写入、不影响 read/result 与工作区；保留（低，模型行为/可读性）。
- **时钟**：Host JSONL 事件 `time` 比设备同事件显示早 ~0.8 s（Host 时钟快于模拟器约 0.8 s；非本会话独有）；对账用 seq/rpcId/顺序，不用跨钟毫秒；-11 ms 是设备同钟内比较。保留（低，说明）。
- **Web**：脚本只读 DOM/截图，只点 onboarding/preview 关闭、侧栏展开、会话行；只读范围见 §5；read 行在折叠过程内未展开；保留（低）。
- **未做（P0-07）**：失败分支（prompt/cancel 被拒）、审批/批准、并发多轮、断网/后台、Host 重启、身份撤销、旧帧隔离、`SessionRunView` 按 sessionId 恢复、杀进程重开；保留给 P0-07。运行前已有旧事件/其它会话不改；`activate:true` 的 end-seed 本会话未发生（新会话新建后 cursor 40 稳定）。

## 7. 泄漏 / 证据卫生（独立扫描 + 发现）

`leak-audit-p06.cjs` → `leak-audit-p06.txt`：仓库文本 **688** 文件（red 扫描口径；含 red-audit、含 P0-07 未跟踪文件；excl .git/node_modules/oh_modules/entry-build/.hvigor）、**283** 个去重已知秘密值（owner-token 3、credential-secret 9、cookie-fingerprint-key 134、deviceId 132、generic 2、anonymous-user-id 3）→ **0 命中**；P0-06 **40 个文本（含 red-audit）高风险模式 0**；web 文本 **0** 处 `Users/AppData/dsh-p0-test/dsh-native-p04`；`hap-facts.txt` 6 行 hilog 0 敏感模式；red 自己的只读快照 0 路径命中。**无凭据/真实用户数据泄漏**。

**发现（LOW，隔离测试路径；与 P0-04 red 已裁可接受同类；需修文档口径）**：
1. **README §7 的“`host/readback-*.json` 的 cwd/路径统一 `<TEST_ROOT>/<TEMP>/<RUNTIME>`”“readback JSON 已全部脱敏”不实**：独立扫描发现 **7 个 host JSON 含隔离测试路径/编码路径**：`readback-01/02` 的 `hostTruth.path` 目录名 `--C-Users-sun-AppData-Local-Temp-dsh-p0-test-native-p04-a-same-name--`；`readback-03/04/05` 另有 `toolCheck.allToolCalls[0].arguments` 的 `C:\\Users\\sun\\AppData\\Local\\Temp\\dsh-p0-test\\native-p04\\a\\same-name\\p06-note.txt`（JSON 转义双反斜杠）与 hostTruth 编码路径；`workspace-before/after.json` 的 `workspace` 字段为完整 cwd。作者 `leak-scan.cjs` 的 `envPathRe` 只匹配单反斜杠，漏掉 JSON 转义/编码形式，故其 `envPathFiles` 仅 5 文件、note“readback JSON is redacted”不实。已知证据：4 个 device dump 的完整路径（06/07/09/dryrun 04b）**确与 README 一致**；Web 文本 0 处（一致）。**建议**：README §7/§9.9 与 `leak-scan` note 改为如实列出上述 host 7 文件（同为隔离夹具路径、LOW、非秘密；或对 host JSON 脱敏后再提交），并修正 leak-scan 正则/计数；不需要因此否定主会话证据。
2. **列表数 9 ↔ 10**：`readback-04-final`（23:32:20）`sessionListItem.count=9`，但 **`readback-05-after-web`（23:34:39）count=10**；red 23:41 `--list` 也是 **10**，多出 **`session-a2962f22-26a1-48ed-9564-266919f1d270`**（cwd `b\same-name`、blank、title null、createdAt **23:34:16.169**、JSONL 351 B 仅 header）。时间在 readback-04 之后、`web-compare` startedAt 23:34:42 之前，**不是 web-compare 创建**；也不是主会话/dry-run。README §4/§8/§9.10 的“现 9 条/共 9 条”因此过期；请 lead 确认该 blank 会话来源（P0-07 预备？）并在 README 更正（低，不影响主会话 cursor40/JSONL/sha 与 3 轮对账）。
3. 小口径：README §0 表“926 文本 / 259 值”与 §7/`leak-scan` 的 **932**/259 不一致（初扫/终扫数字混用）；README §2“构建于提交前 1–2 分钟”实为 **7m42s**（HAP 23:29:21.691 → feat 23:37:03；中间做测试/回读/Web 对照，非问题）；§9.9“4 个 dump+1 张 Web 截图含路径”对 device/Web 正确但漏 host JSON。均为 docs 更正。
- **必须保留的保留项**：RUN-03 pending 未取证、RUN-02 generation 未显式记录、RUN-06 重开首屏 25/41+旧页未点、RUN-01 UA 未抓包、停止 -11 ms、文本增量含 reasoning、工具轮 619 续写、Web 只读 DOM/折叠 read 行、SessionRunView 不按 id 恢复、单模型 `np/vigo-dsv41-flash`（Low）/单实例/模拟器非真机、dry-run build1 的 1 次只读 pwsh 已披露、无失败/审批/并发/断网/重启/撤销（P0-07）；真实模型：主跑 3 条 user prompt（2 完成 + 1 停止轮 + 工具轮）+ dry-run 1 条 = **4 条 prompt 轮**，可能计费（tool 轮含 2 次 assistant/message：seq33/38）。

## 8. 结论、must-fix、需补项与 workspace 建议

- **结论：部分通过（有保留）**。核心链路 RUN-01–05/07 的真实行为、Host 真相、只读守卫、Web 对照均独立可复算，**无阻断失败、无红线违反、无凭据泄漏**；但 RUN-03 的必须观察项“本地 pending→确认”没有落盘证据（作者已披露 pending 瞬态未截取、无乐观气泡），RUN-02 的 generation 未显式记录，故按 §4“RUN-01–05 必过”的字面全项记**部分通过（有保留）**。
- **Must-fix（docs/证据卫生，LOW，非秘密；不阻断核心 RUN 证据；须在 lead 的 docs 收口/README 修正中处理）**：
  1. 修正 README §7/§9.9 与 `leak-scan` note：撤回“readback JSON 已全部脱敏”，如实披露 host 7 文件（3 个含完整 cwd/tool 参数 + 2 个含编码路径；workspace 2 个含 cwd）；或脱敏后重提交；说明泄漏扫描正则未覆盖 JSON 转义/编码路径。
  2. 修正列表数量：README 的“9 条/现 9”与 `readback-05` count=10、red list=10；说明多出的空白会话 `a2962f22…` 来源（若为 P0-07 预备，请写明不属 P0-06 结果）。
  3. 统一 §0 的 926 → 932（与 §7/leak-scan 一致）；顺带把 §2“构建于提交前 1–2 分钟”改为实际（HAP→feat 7m42s；源码未改）。
- **若 lead 要把结论升为“通过（有保留）”，需补或明确接受例外**：① RUN-03 pending 瞬时证据（需重发 prompt 才可得；若为节省计费/不改证据，明确写入“接受 pending 瞬态未截取”的例外）；② RUN-02 generation 的记录（或在验收里说明仅代码 guard）；③ RUN-06 重开时点“加载更早”验证旧页（若现在纳入；否则按 §4 并入 P0-07）。red 不擅自替 lead 接受例外；**修正 README/leak 并不自动改判**。
- **workspace P0-06 勾选建议（按 §0.3 口径）**：**保持 `[ ]`**，注「红队复核：**部分通过（有保留）**；RUN-03 pending 未取证等需补/待 lead 决定例外；另按 §0.3 前置 P0-03/P0-04/P0-05（自身通过有保留、workspace 未勾）未收口，不勾选、待前置收口；MUX-06 `受限` 等保留项延续」；lead 若接受例外并修正 docs 后可另议注记，但 §0.3 前置未收口前不得写无保留 `[x]`。
- **给 lead 的后续**：确认 `a2962f22…` 来源；修 README §7/§9.9 + leak-scan 说明/计数 + 列表数；决定 pending 例外或安排补证；待你的 docs 收口 commit 建好后告知 SHA，我回填 §8/§4D 提交字段。**P0-05 仍通过（有保留）不升级 P0-03/P0-04**；本条不升级任何前置。

---

*复核产物：`review.md`（本文件）、`consistency-checks.cjs/.txt`、`jsonl-independent.json`、`leak-audit-p06.cjs/.txt`、`unit-tests.txt`、`build-check.txt`、`device-facts.txt`、`session-list-readonly.txt`、`main-snapshot-readonly.json`；复核后新增 `leak-audit-p06-after-fix.txt`。*

---

## 9. 复核后注记（2026-12-17 23:49–23:54；最终结论）

> 本节为 lead 处置 must-fix 并作出决定后的补充；§1–§8 是 23:38–23:48 的首轮记录（首轮结论：部分通过（有保留））。**最终结论以本节为准：通过（有保留）。**

- **lead 决定（2026-12-17 23:49，README §10）**：① **接受 RUN-03 “本地 pending→确认”瞬态未截取例外（不重跑）**——accepted 23–41 ms、无独立乐观气泡；代码有 pending 文案/禁重入/回执后才计 accepted，但未留 pending 画面；为不改已审计 41 events 基线、不新增计费，接受并永久披露（README §9.3/§10）。② **RUN-02 generation 与 RUN-06 重开旧页按 §4 并入 P0-07**（P0-07 将显式记录 epoch/generation gate、旧帧拒收与恢复对账；P0-06 不补跑）。③ **workspace P0-06 保持 `[ ]`**（即使结论通过（有保留）；§0.3 前置 P0-03/P0-04 未收口；不升级前置）。**red 据此将最终结论改为：通过（有保留）**；首轮字面判断保留在 §8 作为审计轨迹。若 P0-07 未覆盖并入项，应在 P0-07 验收时重开。
- **must-fix 处置（`33f2079` 已关闭；可选低 `ecf2fa0` 已修）**：首轮 3 项 docs/证据卫生 must-fix（LOW，非秘密，不阻断核心 RUN 证据）已在 `33f2079`（完整 `33f207962e2810ec53c3193fc1347a567ba353c6`，`docs(native): record P0-06 red review and fix evidence hygiene`，23:49:24 +0800，父 `1ca94f9`，**16 files changed, 4,192 insertions(+), 46 deletions(-)**：acceptance 首版 + red-audit 11 文件 + README must-fix + leak-scan 修订版）处置并复核关闭：
  - README §7/§9.9 已撤回“readback JSON 已全部脱敏”，如实披露 **host 7 JSON**：`readback-01/02` 的 `hostTruth.path` dash 编码目录；`readback-03/04/05` 的 `toolCheck.allToolCalls[0].arguments` JSON 转义完整路径 + 编码目录；`workspace-before/after.json` 的 `workspace` 完整 cwd；leak-scan 扩为四类规则（literal-backslash / json-escaped-backslash / dash-encoded-dir / posix-users-sun）并重跑 **946 文本 / 283 已知值 / 0 秘密命中 / 0 高风险 / 16 文件含隔离测试路径**（4 dump + 7 host JSON + README/扫描器/red-audit）；§0/§7 计数已统一为 946。
  - 列表数改为 `readback-04-final` 9 条 / `after-web` 及之后 10 条；`a2962f22…` 来源已按 lead 交代（见下）；§2 源码绑定改为 HAP→feat 实际 **7m42s**（HAP 23:29:21.691→feat 23:37:03）。
  - **red 23:49:55 独立复扫**（`leak-audit-p06-after-fix.txt`）：**692 文本（red 口径）/ 283 值 / 0 命中 / 高风险 0 / 16 路径文件**（host 7 = readback 5 + workspace 2；Web 0；hilog 0），与修订版一致 → **must-fix 全部关闭，无剩余阻断 must-fix**。
- **`a2962f22…` 来源（lead 交代，非确证；README §4/§5/§9.10）**：不属 P0-06 主跑/dry-run，也不是最终 web-compare（startedAt 23:34:42）。Host 设备目录显示 **23:34:14.9 有一次早于正式 web-compare 的临时 Edge owner 登录（设备 `f58376cd…`）**，1.3 s 后官方 Web 在最近工作区 `b\same-name` 自动建了空白会话（cwd `b\same-name`、title null、createdAt 23:34:16.169、JSONL 351 B 仅 header、cursor 2）。该次早先 Edge 尝试未留独立产物，只能判为 **Web 侧副作用（推断）**；保留未删、**不计入 P0-06 结果**。首轮 §7 的 `origin TBD` 保留为当时记录；与 `readback-05 count=10` / red `--list`=10 一致，不影响主会话 41 events/sha。
- **最终结论与剩余项**：**通过（有保留）**；无剩余 must-fix。保留项（永久披露）：RUN-03 pending 瞬态未截取（lead 例外）；RUN-02 generation / RUN-06 旧页并入 P0-07；以及 §8 其余保留（RUN-01 UA 未抓包、-11 ms 显示、文本增量含 reasoning、工具轮 619 续写、Web 只读/折叠 read 行、SessionRunView 不按 id 恢复、dry-run 1 次只读 pwsh、单模型/单实例/模拟器、未做失败/审批/并发/断网/重启/撤销等）。workspace P0-06 保持 `[ ]`（§0.3 前置未收口）。**可选低文档小差已在 `ecf2fa0` 修**：README §7 `generatedAt` 改为实际 `leak-scan.txt` 15:49:22.651Z / `leak-scan.json` 15:49:23.148Z；README 首行状态改「作者交付完成 → 红队复核：通过（有保留）」、§9 标题改「红队已复核」、§0 段同步“首轮部分通过→最终通过（有保留）”；red 复核 4+/4− diff 一致。**无剩余可选低项。**
- **本次回填与提交链**：`docs/native-acceptance.md`（§4D 最终通过/提交字段；顶部/§0/§5/§6/§7 OPEN-28..32/§8）与本节（`review.md` §9）+ `leak-audit-p06-after-fix.txt` + README 可选低修已由 lead 提交为 **`ecf2fa0`**（完整 `ecf2fa03ee95e4b152b8686859910ade562b2069`，`docs(native): close P0-06 as pass with reservations`，23:52:29 +0800，父 `33f2079`，**4 files +84/−33**）；red 已把 `ecf2fa0` 回填 §4D/§8/顶部/§0/§6/§7 OPEN-32；`33f2079` 已含首轮 11 文件。**P0-06 收口链完整：`4208d6f`→`1ca94f9`→`33f2079`→`ecf2fa0`**；本次仅 docs 变更由 lead 纳入最终记录。
