# P0-04 / DATA-01…09 — 夹具与 Host 真相（fixtures findings）

采集：**2026-12-17 22:23:49 – 22:33:21（+08:00）**（证据 JSON 内是 UTC；本文换算为 UTC+8）
实例：**DSH 0.3.0-rc.3 · `http://2.0.1.3:3092`** · runtime `%TEMP%\dsh-native-p04` · DSH_HOME `%TEMP%\dsh-native-p04\home`
模型：`np` / `vigo-dsv41-flash`，reasoningEffort `low`，permission preset `read-only`（sandbox=read-only，approval=ask）。**真实模型可用**；`profiles/web/cordis.patch.yml` 只保存 apiKeyEnv 引用，无 key 落盘。
证据：`artifacts/native/P0-04/fixtures/`（本文件同目录，JSON 全部可机核）· 脚本：`tools/native-p04/`（用法见 `tools/native-p04/README.md`）
配套：Web 逐字段对照由 p04-web 负责（`artifacts/native/P0-04/web/`）；原生设备树/截图由 lead 负责（`artifacts/native/P0-04/device/`）。

> **状态提醒（重要）**：`host-truth.json` / `readonly-proof.json` 是 **22:25:50** 的快照（官方 Web UI 打开冷会话**之前**）。之后 p04-web 用 Web 打开/恢复 `S_MULTI` / `S_TOOL` / `S_BLANK`，Host 各追加 1 条 `session/end-seed {}`（cursor 44→45、25→26、3→4，见 §5）。**当前** cursor 以 `session-list-current.json`、manifest 的 `eventCursor`（并保留 `cursorAt2250Snapshot`）与 `post-web-state.json` 为准。

## 0. 检查汇总

| 证据 | 覆盖 | 结果 |
|---|---|---|
| `session-list.json` | session/list 快照、排序、blank、同名目录、无分页 | **20/20** |
| `pagination-checks.json` | S_MULTI 全量翻页 14 档 + 20 个边界 + 4 个 turnWindow + 空页穷举 | **39/39** |
| `host-truth.json` | zstd 多帧 JSONL ↔ RPC（cursor/事件序列/消息/lastMessage sha） | **7/7** |
| `readonly-proof.json` | 13 次纯读前后：6 个目标文件 + 5 个共享文件（含延迟复测） | **pass=true** |
| `delete-check.json` | S_DEL：停→删 2 文件→重启→list/events/workspace | **16/16** |
| `delete-check-del2.json` | S_DEL2 设备端删除演示（与 S_DEL 分开） | **12/12** |
| `post-web-state.json` | `session/end-seed` 调查 + 当前态复核 | **18/18** |
| `empty-profile-check.json` | DATA-01：全新空 DSH_HOME → `{items: []}` | **6/6** |
| `leak-scan.json` | 证据/脚本秘密与路径扫描 | **pass**（见 §12） |

关键数字：`S_MULTI` cursor 44→**45**（46 events），append-surface 消息 **N=11**（不是 8）；`maxMessages` 1..9,10,11,12,22,50 全量翻页 39/39；S_DEL 与 S_DEL2 删除重启后 `session/list` 均为 **5 条**（不含被删者）、`session/events` 返回 **`session/not-found`**（HTTP 200，`result.ok=false`）。

## 1. 环境、隔离与时间线

- **隔离范围**：只使用 3092 runtime 与 `%TEMP%\dsh-p0-test\native-p04`；**未触碰 3080/3082**。3093 是 lead 的 DATA-01 空 profile 设备演示实例（`artifacts/native/P0-04/device/ui-11-empty-list.txt`），本任务未动它；我另起 3193 的一次性实例做 Node 侧空列表验证（结束即停、删 runtime，见 §3）。
- **测试目录**：`<TEST_ROOT>\a\same-name`、`<TEST_ROOT>\b\same-name`（`<TEST_ROOT>` = `%TEMP%\dsh-p0-test\native-p04`，真实存在、同名不同路径）。
- **工作区**（`workspace/create`，title 都是 `same-name`）：
  - a：`74bf1a10-0c11-4a26-9ed1-4f6b95305bac` → `cwd <TEST_ROOT>\a\same-name` → 当前 sessionIds `[S_TOOL, S_MULTI, S_BLANK]`
  - b：`0dc16202-9c2b-4968-8b92-f829ab296e62` → `cwd <TEST_ROOT>\b\same-name` → 当前 sessionIds `[S_B]`（S_DEL 删除前为 `[S_DEL, S_B]`，删除后回读 `[S_B]`）
- **工具**：`tools/native-p04/fixtures.mjs`（`--stage create|paginate|delete|truth|manifest|all`）、`device-delete-demo.mjs`（S_DEL2）、`post-web-state.mjs`、`empty-profile-check.mjs`、`leak-scan.mjs`；**零第三方依赖**（Node 24 内置 + `tools/native-probe/lib/{http,pairing,evidence}.mjs`）。
- **配对**：每次运行读 runtime `owner-url.txt` 的 launch token 走官方 `pairAndApprove`；token/cookie 只在内存与请求头，未写入证据、未打印。每次配对会在隔离 `.credentials.yaml` 的 remote-login ledger 追加一条并异步重写（见 §7/§8）。
- **时间线（UTC+8，括号内是 JSON 中的 UTC）**：

| 时间 (+08) | 事件 |
|---|---|
| 22:23:49.9 – 22:24:09.5 | **create**：S_BLANK / S_MULTI / S_TOOL / S_B / S_DEL 建好，7 个 prompt 全部 turn/end=completed，各自 rename；`session/list` 6 条（含 smoke） |
| 22:24:09.5 | `session-list.json` 快照（pre-delete，6 条） |
| 22:25:10.6 – 22:25:11.3 | **paginate**（S_MULTI，39/39） |
| 22:25:16.2 – 22:25:23.6 | **delete S_DEL**：停 3092 → 删 2 文件 → 同 runtime 重启；`session-list-after-restart.json`（5 条） |
| 22:25:50.7 – 22:25:53.7 | **truth**：`host-truth.json`（7/7）+ `readonly-proof.json`（pass） |
| 22:27:42.824 / 22:28:08.714 / 22:28:13.442 | p04-web 的官方 Web UI 打开/恢复 S_MULTI / S_TOOL / S_BLANK → Host 各 +1 条 `session/end-seed {}`（§5） |
| 22:28:10.0 – 22:28:15.9 | **S_DEL2** 设备删除演示：创建（cwd=b）+ 1 轮 prompt「请只回复：删除演示」+ rename（list 6 条，**position 0**） |
| 22:28:45 重启 / 22:28:50.5 验证完 | **S_DEL2 删除**：停 3092 → 只删其 2 文件 → 同 runtime 重启 → list 5 条、events `session/not-found` |
| 22:30:25 | **post-web-state** 复核（18/18）+ `session-list-current.json` |
| 22:32:31 – 22:32:38 | **DATA-01 空 profile 检查**（一次性 3193 实例，6/6）；已停、runtime 已删 |
| 22:33:21 | 清理 S_DEL/S_DEL2 删除后遗留的 0 文件空 session 目录并记录（§7 注） |

## 2. 夹具（完整 sessionId）

| label | sessionId（完整） | cwd | workspaceId | title（rename 后） | blank | human user / assistant / append | turns | tool | 状态 · cursor（当前 / 22:25） |
|---|---|---|---|---|---|---|---|---|---|
| **S_BLANK** | `session-f7ef31a0-fd60-4921-a804-143f96f95688` | a\same-name | `74bf…bac` | P0-04 空对话（未发消息） | **true** | 0 / 0 / **0** | 0 | 0 | present · **4** / 3 |
| **S_MULTI** | `session-26d59014-0e2b-4762-b20a-7cff453f774e` | a\same-name | `74bf…bac` | P0-04 多轮会话（4 轮） | false | 4 / 4 / **11** | 4（全 completed） | 0 | present · **45** / 44 |
| **S_TOOL** | `session-95f8fb94-6cb6-4481-9474-9761e75eac2e` | a\same-name | `74bf…bac` | P0-04 只读工具会话 | false | 1 / 2 / **6** | 1（completed） | 1 call + 1 result（成功） | present · **26** / 25 |
| **S_B** | `session-9046f7db-bea7-4964-b8bd-5ef75e0a55e6` | b\same-name | `0dc…e62` | P0-04 同名目录 B | false | 1 / 1 / **5** | 1（completed） | 0 | present · **20** / 20 |
| **S_DEL** | `session-7727840d-1d03-4e4b-b451-838f71ef6462` | b\same-name | `0dc…e62` | P0-04 待删除会话 | false | 1 / 1 / 5 | 1（completed） | 0 | **deleted-after-restart**（删除前 cursor 20） |
| **S_DEL2** | `session-7675665c-6d80-411d-aa99-f3a1fbeb72a5` | b\same-name（未挂 workspace） | — | P0-04 设备删除演示（S_DEL2） | false | 1 / 1 / 5 | 1（completed） | 0 | **deleted-after-restart**（设备演示；cursor 20） |

另有 **lead smoke**（非夹具，`otherSessions`）：`session-3083e742-13d0-4ba9-bf19-3dae1e2500b9`，cwd a\same-name、未挂 workspace、title「请求回复链路已通」、cursor 19 / 20 events（Web 未打开它，未变；`session-list-current.json` / manifest `otherSessions`）。workspaceId 简写：`74bf…bac`=`74bf1a10-0c11-4a26-9ed1-4f6b95305bac`，`0dc…e62`=`0dc16202-9c2b-4968-8b92-f829ab296e62`。

**计数口径**（`pagination-checks.reference` / manifest `messages`）：
- `human user` = `user/message` 且 `data.source.kind="user"`（真人 prompt）；`assistant` = `assistant/message`；`append` = `surfaceOp="append"` 的 user/assistant message（`maxMessages` 的计数对象）。
- S_MULTI 首轮 Host 注入 3 条 `user/message`（runtime-context / skill-catalog / time-context，seq **9/10/11**）→ append 总数 = 4 human + 4 assistant + 3 injected = **11**（`user/message` 事件总数 7）。消息 seq：`[8,9,10,11,16,24,25,32,33,40,41]`；human prompt seq 8/24/32/40，assistant seq 16/25/33/41；4 轮 turn/end completed（seq 18/27/35/43）；rename `session/title` seq 44（首次标题 seq 19）。
- S_BLANK：0 消息、0 turn；events 仅 4 条 setup（seq 0..3：permission/preset、sandbox/mode、approval/policy、session/title）；cursor 3（Web 恢复后 +end-seed seq4）。**rename 不清除 blank**；`blank=true` 且 `sessionListMetadata.lastPromptAt=null`。
- **S_TOOL 工具成功**（`tool-session-events.json` 有 26 条事件原样、脱敏）：prompt「请用只读工具查看当前目录的 notes.txt，原样告诉我其中的 nonce，不要修改任何文件。」→ `tool/call` **seq 17**，`callId=call_800cfc8f842745ed93dcb6bf`，`name="read"`，`arguments={"file_path":"notes.txt"}` → `tool/result` **seq 18**，`isError=false`，内容含 `<path><TEST_ROOT>\a\same-name\notes.txt</path>` 与 `alpha-nonce-7f3a`；assistant/message ×2（一则空 text 的中间态 + 正文）；turn/end completed；**没有任何 approval 事件**；文件未被修改（`readonly-proof.json` 覆盖该会话文件）。
- **S_DEL2**：`session/create {request:{cwd: <TEST_ROOT>\b\same-name}}`（**未挂 workspace b**，Web 侧栏应在「未分组」）→ prompt「请只回复：删除演示」→ assistant「删除演示」（human seq 8、assistant seq 16、turn/end completed seq 18）→ rename seq 20（自动标题曾是「仅回复删除演示」）。cursor 20 / 21 events；`updatedAt=1797517692040`（22:28:12.040，prompt `lastPromptAt`）。删除前 `session/list` 6 条、**position 0**（见 §7.2）。
- 夹具的 `session/rename` 只加 `session/title` 事件；**不改变 `updatedAt`**（`updatedAt = max(header.createdAt, sessionListMetadata.lastPromptAt)`；人 prompt 更新 lastPromptAt；S_BLANK 无 prompt 故=createdAt）。
- 全量 prompt/工具文本、requestId、toolCall/toolResult 在 `fixture-sessions.json`（路径脱敏、长注入文本截断）；`manifest.labels` 是逐夹具索引。

## 3. `session/list`（DATA-02 / DATA-04 基础 / DATA-06 时间/顺序）

- **20/20 检查**（`session-list.json.checks`）：`listOk`、`listReturnedOnlyItemsKey`（value 只有 `items`）、`cursorFieldIgnoredSameItems`、`updatedAtDescending`、`allFixtureSessionsListed`、`twoSameNameDirsDifferentCwd`、`sMultiCwdIsA`、`sBCwdIsB`、`sBlankBlankTrue`、`sBlankBlankFlagMatchesProjection`、`nonBlankFixturesBlankFalse`、`sBlankHasZeroMessages`、`sMultiHasFourAssistantMessages`、`sMultiHasFourHumanUserMessages`、`sMultiAllTurnsCompleted`、`titlesDeterministic`、`allAgentAvailableLiveBeforeRestart`、`leadSmokeStillPresent`、`noNextCursorField`、`cursorIgnoredByHost`。
- **无分页**：`session/list` 带 `_request:{cursor:"p0-04-cursor-probe"}` 与不带 items **完全相同**；value 只有 `items`（无 `nextCursor` / `hasMore`），响应无 cursor 回显（`cursorProbe` 字段有对照）。**不要在 Web/原生里按 cursor 翻页**。
- **排序**：`updatedAt` 降序。实测顺序：
  - 22:24:09（6 条）：`S_DEL > S_B > S_TOOL > S_MULTI > S_BLANK > smoke`
  - 22:25:23 重启后（5 条）：`S_B > S_TOOL > S_MULTI > S_BLANK > smoke`
  - 22:28:15 S_DEL2 建好后（6 条）：**`S_DEL2 > S_B > S_TOOL > S_MULTI > S_BLANK > smoke`**（S_DEL2 position 0）
  - 22:28:50 S_DEL2 删除并重启后（5 条）：`S_B > S_TOOL > S_MULTI > S_BLANK > smoke`（当前，`session-list-current.json`）
- **字段**（每个 item）：`sessionId / cwd / projections.values.title / projections.values.sessionListMetadata {blank,lastPromptAt} / updatedAt / running / blank / agentAvailable / formatStatus / projections.kind / projections.asOfSeq / modelSelection / permissions.currentValue="read-only" / workingDirectory / hasParentSessionId=false / hasOrigin=false`。**`session/list` 不含“最近一条消息文本”**（DATA-06 的“最近消息”只能靠 Web 自己的列表摘要或 events 对照；本包给 title、updatedAt、lastPromptAt、workingDirectory 与消息真相）。
- **重启后**：4 夹具均 `agentAvailable=false`、`running=false`、`formatStatus="current"`、`projectionsKind="cached"`；title/blank/updatedAt 保持；S_BLANK 仍 `blank=true`。S_DEL2 建好时是 live（`agentAvailable=true`、`projectionsKind="sequenced"`）。
- **同名目录**：S_MULTI/S_TOOL/S_BLANK 的 `cwd=<TEST_ROOT>\a\same-name` 且 workspace=a；S_B（及 S_DEL/S_DEL2）`cwd=<TEST_ROOT>\b\same-name`；a、b workspace 的 `path` 不同、`workspaceId` 不同；列表按 `sessionId` 区分、**没有按目录名合并**。
- **DATA-01 空列表**（`empty-profile-check.json`，6/6）：一次性实例 `http://2.0.1.3:3193`，全新 `DSH_HOME=%TEMP%\dsh-native-p04-empty2`（无模型、无 sessions）→ `session/list` HTTP 200 `result.ok=true`、**`items=[]`**、`valueKeys=["items"]`；带 cursor 探针同样空；`sessions/` 目录都没被创建；配对后停实例并删掉整个一次性 runtime（`throwawayRuntimeRemoved=true`）。**设备端空态**是 lead 在 3093 的 `artifacts/native/P0-04/device/ui-11-empty-list.txt`（「暂无会话」）。3080/3082 未用。
- 快照文件：`session-list.json`（22:24:09，6 条，含 live 状态）、`session-list-after-restart.json`（22:25:23，5 条 cold）、`session-list-current.json`（22:30:25，5 条；`projectionsAsOfSeq` 为 Web 打开后的 45/26/4/20/19）。

## 4. 分页（DATA-03 / DATA-07）— 对象 S_MULTI

**参考真相**：`session/events {address:{kind:'session',sessionId:S_MULTI},maxMessages:1000}` → cursor **44**、**45** events（seq 0..44 连续）、append 消息 **N=11**（7 user + 4 assistant；其中 4 human）。不传参数的首屏（默认 maxMessages=50）：cursor 44、45 records、`hasMore=false`（覆盖全日志）。`page-1`/`page-2` 文件见下。

**算法 / oracle**：固定 `throughSeq=首屏 cursor(44)`；向后翻页用 `throughSeq=44, beforeSeq=上一页首 seq`（同 `maxMessages`/`turnWindow`）；`hasMore=false` 或空页/无进展即停。Oracle 是对 rc.3 源码 `history.ts:132-167`（`paginate()`）与 `history/controller.ts:216-260` 的逐行 JS 复刻，对每页的 `seq 集合 + hasMore + cursor` 做逐项比对（`allPagesOracleMatch`）。`pagination-checks.json.algorithm`、`checks[]` 有每页明细。

**全量 14 档**（`maxMessages` = 1..9 + N-1=10、N=11、N+1=12、2N=22、50；每档翻到底，union 0..44 无重无漏，末页 `hasMore=false`，全部 oracle 一致）：

| maxMessages | 页数 | 每页 seq 区间（消息数） |
|---|---|---|
| 1 | 12 | 41–44(1) \| 40–40(1) \| 33–39(1) \| 32–32(1) \| 25–31(1) \| 24–24(1) \| 16–23(1) \| 11–15(1) \| 10–10(1) \| 9–9(1) \| 8–8(1) \| 0–7(**0**, hasMore=false) |
| 2 | 6 | 40–44(2) \| 32–39(2) \| 24–31(2) \| 11–23(2) \| 9–10(2) \| 0–8(1) |
| 3 | 4 | 33–44(3) \| 24–32(3) \| 10–23(3) \| 0–9(2) |
| 4 | 3 | **32–44(4) \| 11–31(4) \| 0–10(3)** |
| 5 | 3 | 25–44(5) \| 9–24(5) \| 0–8(1) |
| 6 | 2 | 24–44(6) \| 0–23(5) |
| 7 | 2 | 16–44(7) \| 0–15(4) |
| 8 | 2 | 11–44(8) \| 0–10(3) |
| 9 | 2 | 10–44(9) \| 0–9(2) |
| 10 | 2 | 9–44(10) \| 0–8(1) |
| 11 | 2 | **8–44(11) \| 0–7(0, hasMore=false)** |
| 12 / 22 / 50 | 1 | 0–44(11) |

要点：**maxMessages=11 也分 2 页**（第 2 页 0 消息只是 `hasMore=false` 的终止页，正常）；`maxMessages=4` 是 3 页（`events-page-1.json` = 第 1 页 32–44，`events-page-2.json` = 第 2 页 11–31；长字符串截到 200 字符并标 `<truncated; originalChars=N>`，user/assistant 测试文本完整保留）。
`events-page-1.json`：13865 B，seq 32..44，4 消息（seq 32/33/40/41），hasMore=true；`events-page-2.json`：约 70 KB，seq 11..31，4 消息（seq 11/16/24/25：注入 time-context、assistant「收到一」、human「请只回复：收到二」、assistant「收到二」），hasMore=true；页面结构含 `response.records[]`（每项 `event:{type,seq,time,data}`）与 summary、脱敏统计。

**20 个边界**（`pagination-checks.boundaryChecks`，全部 pass；均 HTTP 200，失败是 `result.ok=false` + `gateway/bad-request`）：
- `throughSeq=45` / `144` → `gateway/bad-request`，`message="session history cut 45 exceeds 44"`（144 同类），`details={}`。
- `throughSeq=-1` → ok，`cursor=-1, recordCount=0, hasMore=false`；`throughSeq=0` → ok `[0]`；`throughSeq=-2` / `1.5` → bad-request `"throughSeq must be an integer greater than or equal to -1"`。
- `maxMessages=0 / -1 / 1.5` → bad-request `"maxMessages must be a positive safe integer"`。
- `beforeSeq=0` → ok cursor44、0 条、hasMore=false；`beforeSeq=1` → `[0]`；`beforeSeq=3` → `[0,1,2]`；`beforeSeq=-1` → bad-request `"beforeSeq must be a non-negative safe integer"`。
- `beforeSeq=44`+max4 → 32..43（12 条，hasMore=true）；`beforeSeq=94`（越界，按 cut 截）→ 32..44（13 条，hasMore=true）；`beforeSeq=41`+max2 → 33..40（8 条，hasMore=true）；`beforeSeq=8`+max3 → 0..7（8 条，hasMore=false）。
- `turnWindow`: `minMessages>maxMessages` → bad-request（message 含 minMessages）；`minTurns=0` → bad-request（含 minTurns）；`minMessages=0` → bad-request（含 minMessages）。

**turnWindow {minMessages:2, minTurns:2}**（4 档全量翻页，全部 oracle 一致）：

| maxMessages | 页数 | 页面（消息数；cut 原因/位置） |
|---|---|---|
| 4 | 4（**cut 被 window 改变**） | 32–44(4；maxMessages@32) \| **21–31(2；turnWindow@21, turns=2,count=2)** \| 9–20(4；maxMessages@9) \| 0–8(1；start@0) |
| 3 | 4（window 未改变 cut） | 33–44(3) \| 24–32(3) \| 10–23(3) \| 0–9(2) |
| 5 | 3（**改变**） | **29–44(4；turnWindow@29, turns=2,count=4)** \| 10–28(5；maxMessages@10) \| 0–9(2) |
| 8 | 3（**改变**） | **29–44(4；turnWindow@29, turns=2,count=4)** \| **4–28(7；turnWindow@4, turns=2,count=7)** \| 0–3(**0**；start@0) |

解读：`turnWindow` 让切点向更早处扩，直到满足「至少 minMessages 条 counted message 且至少覆盖 minTurns 个 `turn/start`」或到日志起点；若扩之前 `maxMessages` 已把一页填满（count==maxMessages）则按 maxMessages 切。因此 max=3 不变，max=4/5/8 的切点被前移（`windowChangedAnyCut=true`），末页可能 0 消息且 hasMore=false（max=8 的 0–3）。`turnWindowExplanation.observed[].perPage[].oracleCut {seq,reason,turns,count}` 保留了每页细节。

**空页 + hasMore=true 穷举**（`emptyButHasMoreSearch`）：`throughSeq=44`，`beforeSeq=1..46`，`maxMessages∈{1,4,50}` → **0 命中**。读法：对连续 seq==index 的日志，`hasMore = cut > 0` 且返回切片为 `events[cut..end)`，`cut>0 ⇒ cut<end`，故空页必 `hasMore=false`。**Web 侧 no-progress guard 仍建议保留**（防御非 0 起点/异常日志）。

## 5. 22:25 之后的 `session/end-seed`（Web 打开冷会话的 Host 写入）

p04-web 用官方 Web UI 打开/恢复冷会话后，3 个夹具各多 1 条事件（`post-web-state.json`，18/18）：

| label | 22:25 cursor | 当前 cursor | 新增 seq | 事件 | time (+08) | 证据 |
|---|---|---|---|---|---|---|
| S_MULTI | 44 | **45** | 45 | `session/end-seed {data:{}}` | 22:27:42.824 | 文件 sha `e85a8cba…`（旧 `537cc0fa…`）、mtime 22:27:42.826 |
| S_TOOL | 25 | **26** | 26 | 同上 | 22:28:08.714 | sha `821dd577…`（旧 `ef6d461f…`） |
| S_BLANK | 3 | **4** | 4 | 同上 | 22:28:13.442 | sha `fbbfb4d4…`（旧 `58d94cbc…`） |
| S_B | 20 | 20 | — | 无 | — | sha 未变 `13a077ed…` |
| smoke | 19 | 19 | — | 无 | — | — |

- **机制**（rc.3 源码）：`dsh-session-store/src/index.ts:271-281`。`Session.fromData(data,{mode:'restore'})` 在 `mode === 'restore'` 且 `log.at(-1)?.type !== 'session/end-seed'` 时 `append('session/end-seed', {})`；`{inherited:true}` 只由 `dsh-session/src/fork.ts` 的 `buildForkSeed` 产生（fork 子会话用）。观测到的 `data={}` 与 restore 分支一致。**再次打开不会再多增**（末条已是 end-seed）——p04-web 最终一轮（约 22:32）之后，我本地解码复核仍为 45/26/4/20（无新增）。
- **归因**：是**官方 Web UI 打开/恢复冷会话**时 Host restore 的写入，不是夹具 create/prompt/rename（那些 22:24:07 就结束了）、不是 S_DEL/S_DEL2 的删除、也不是 lead 的设备 list 刷新（S_B 与 smoke 同样被 list、无变化）。佐证：p04-web 自己的 host-events 快照在 22:27:45 已看到 S_MULTI=45 而 S_TOOL=25/S_BLANK=3，22:28:16 看到 S_TOOL=26/S_BLANK=4；`web-tool.*` mtime 22:28:11、`web-blank.*` 22:28:16 对齐。S_BLANK 是 p04-web 把浏览器 current 设为 S_BLANK 后刷新走 official restoreBlank（`session/create` 复用，不新建）触发的；p04-web 也独立确认了同一组 cursor。p04-web 的采集是 `artifacts/native/P0-04/web/`（其终轮另存）。
- **影响**：`session/end-seed` 无 `surfaceOp`，**不是 message/tool/turn**；append 消息数（11/6/5/…）、lastMessage（sha 不变：`d93c3932…` / `67ba6625…`）、title、`updatedAt`、`blank`、`sessionListMetadata` 全部不变；仅 events 计数 +1、`projections.asOfSeq` +1、session 文件/投影缓存 sha+mtime 变化。`maxMessages` 仍按 counted message 分页，事件切片多 1 条。
- **对 DATA-09 的意义**：**“Web 打开冷会话”不是零写入**——Host restore 会写 end-seed。22:25 的 `readonly-proof.json` 只对当时的「纯 RPC 读轮」负责（见 §8）；之后文件 hash 不同是因为这些 Web restore。**不能**用 `host-truth.json` 的旧 sha 声称 Web 之后仍零写入；当前 `manifest.labels` 的 `eventCursor/eventCount` 已更新为 45/26/4/20，并保留 `cursorAt2250Snapshot`/`endSeed`。

## 6. Host 真相（磁盘 JSONL ↔ RPC）

`host-truth.json`（7/7）：每会话的 2 个持久文件（`sessions/<cwdKey>/<sessionId>/session.v4.jsonl.zstd`、`storages/session_projcache/sessions/<sessionId>.json`）→ 按 `zstd.ts scanZstdFrames` 复刻扫多帧、逐帧 `zstdDecompressSync`、解析 header + event 行 → 与 `session/events` 全量回读逐项对照（cursor、seq 连续性、事件类型序列、append 消息数、lastMessage 文本 sha256）。

| label | 22:25: 行数/events/frames/cursor | append | 消息 | lastMessage sha256（前 12） | RPC 一致 | 当前（Web 后）行数/events/cursor |
|---|---|---|---|---|---|---|
| S_BLANK | 5 / 4 / 3 / 3 | 0 | 0 | — | ✅ | 6 / 5 / **4** |
| S_MULTI | 46 / 45 / 16 / 44 | 11 | 4 human + 4 asst（+3 注入） | `d93c3932bc5b`（收到四） | ✅ | 47 / 46 / **45** |
| S_TOOL | 27 / 26 / 11 / 25 | 6 | 1 human + 2 asst（+3 注入） | `67ba6625aead` | ✅ | 28 / 27 / **26** |
| S_B | 22 / 21 / 8 / 20 | 5 | 1 human + 1 asst（+3 注入） | `69f9f6c53059`（乙目录） | ✅ | 22 / 21 / **20**（未变） |
| S_DEL | 不存在（`present=false`，0 文件） | — | — | — | ✅（events not-found） | 不存在 |
| smoke | —（不在 host-truth fixture 域） | — | — | — | — | 21 / 20 / 19（未变） |

- 行数 = 1 header + N events；S_MULTI 46 行 = 1+45；`zstd` 多帧容器共 16 帧。`host-truth` 的 `sessions.*.rpcAgreement` 为逐会话对照结果。
- `noUnexpectedCursorGrowthSinceCreate=true`：create 结束时 cursor（3/44/25/20）与 22:25 truth 完全一致（在 Web 打开之前，没有任何额外事件）。
- **S_TOOL 全量事件细节**在 `tool-session-events.json`（26 条、seq 0..25，含 seq 17 `tool/call`、seq 18 `tool/result`，长文本截断 52 处）；`fixture-sessions.json` 有 7 个 prompt 的 requestId/turnEnd/assistantTexts/toolCalls/toolResults。
- 当前文件 sha/mtime/字节数（Web 后）在 `post-web-state.json.current.*.hostFile` / `projCache`；`session-list-current.json` 是当前 list。

## 7. 删除（DATA-05）

> **合同差异（必须由 lead 裁定）**：验收表 DATA-05 原文是「经**官方 Web UI** 删除一个测试会话」。实测 **rc.3 Web 没有删除会话入口**（只有归档）；无法从 Web 触发删除。因此本包做了两条 **Host 文件删除** 路径：① S_DEL（fixtures `--stage delete`）② lead 指定的**设备端删除演示 S_DEL2**（设备刷新看到它 → 停→删→重启 → 设备刷新看到它消失）。是否按「Host 删除 + 原生/设备端验证」接受 DATA-05，由 lead/red 裁定；Web 侧只能如实记「无删除入口」。删除记录 S_DEL 与 S_DEL2 **分开**。

### 7.1 S_DEL（fixtures `--stage delete`，16/16）

- 机制：**停 DSH → 只删该会话 2 个持久文件 → 同 runtime 重启**（非 Web 按钮）。删除前 `session/list` 6 条含 S_DEL；`session/events(S_DEL)` 可读（cursor 20）。停止：`tools/e2e/stop-dsh-web.mjs` exit 0、端口关闭。`onlySDel2FilesChanged` 之外，S_DEL 的 `othersUnchanged=true`。
- 删掉的文件（停进程后）：
  - `sessions/<cwdKey:c73ddb7f8707>/session-7727840d-1d03-4e4b-b451-838f71ef6462/session.v4.jsonl.zstd`（25942 B，sha `b5a13d72…`）
  - `storages/session_projcache/sessions/session-7727840d-1d03-4e4b-b451-838f71ef6462.json`（28649 B，sha `821ff500…`）
- 重启后（22:25:23）：`session/list` **5 条**（`S_B > S_TOOL > S_MULTI > S_BLANK > smoke`），`containsSDel=false`；其余 4 夹具+smoke 全在、全 cold、`S_BLANK` 仍 blank、`remainingUpdatedAtUnchanged=true`；`workspace b` 回读 `sessionIds=[S_B]`（不含 S_DEL）。
- `session/events(S_DEL)`：HTTP **200**，`result.ok=false`，`error.code="session/not-found"`，`message="session \"session-7727840d-…\" not found"`，`details={"sessionId":"session-7727840d-…"}`；**从未存在**的 `session-00000000-0000-4000-8000-000000000000` 形状相同（只差 id）→ 说明不是“删过才特别报错”。
- 副作用/观察（如实记录）：
  - `profiles/web/cordis.yml`：每次重启 **mtime-only 重写**，内容相同（223 B，sha `c300dcf2…` 前后一致；mtime → 22:25:18.397）。
  - `.credentials.yaml`：是隔离 HOME 的 credential + **remote-login ledger**（`dsh-remote-logins`）；本阶段两次官方配对（停前、重启后）逐次追加条目、异步重写：**4583 → 4985 B**（sha `7a7a1973…` → `9cc7fa78…`，mtime 22:25:16.238→22:25:23.558）。**不是** session state，也不是读产生的。session state（`sessions/**`、`storages/session_projcache/**`、`storages/workspace.json`）在重启前后不变（`sessionStateUnchangedByRestart=true`）且重启后的 list/events 调用不改它（`postRestartCallsDidNotChangeSessionState=true`）。纯读轮（§8）里 `.credentials.yaml` 前后完全相同。
  - 删除脚本最初把 `rmdir` 的路径深度写错（3 应为 4），所以 S_DEL/S_DEL2 删完文件后留下 **0 文件的空 session 目录**；已于 **22:33:21.117** 验证 0 文件后 `rmdir`，记录在 `delete-check*.json.steps.deleted.emptyDirCleanup`（脚本已修）。空目录不是会话；删文件后 list/events 已经显示会话不存在。

### 7.2 S_DEL2（设备端 DATA-05 删除演示；lead 要求；12/12）

1. **创建**（22:28:10–15）：`session/create {request:{cwd:<TEST_ROOT>\b\same-name}}` → prompt「请只回复：删除演示」→ assistant「删除演示」→ `session/rename`「P0-04 设备删除演示（S_DEL2）」。cursor **20**、21 events；human 1 / assistant 1 / append 5（含 3 注入）；turn/end completed。`session/list` **6 条、S_DEL2 position 0**（`S_DEL2 > S_B > S_TOOL > S_MULTI > S_BLANK > smoke`）。**未挂 workspace b**（用 cwd 创建）。
2. **lead 设备刷新**：设备端看到 6 条、S_DEL2 在 position 0（lead 的 `artifacts/native/P0-04/device/ui-04-list-with-del2.txt` 已存；lead 确认「设备已刷新」后才让我删）。
3. **删除**（22:28:43–50）：停 3092（exit 0、端口关）→ 只删 S_DEL2 的 2 文件 → 同 runtime 重启（**22:28:45** server.pid 写入；`finishedAt=22:28:50.518`）→ 新 owner-url 重新配对。删除文件：
   - `sessions/<cwdKey:c73ddb7f8707>/session-7675665c-6d80-411d-aa99-f3a1fbeb72a5/session.v4.jsonl.zstd`
   - `storages/session_projcache/sessions/session-7675665c-6d80-411d-aa99-f3a1fbeb72a5.json`
   `onlySDel2FilesChanged=true`；其它 home 文件零改动（仅 `profiles/web/cordis.yml` mtime-only 重写）；`sessionStateUnchangedByRestart=true`；`sDel2FilesRemoved=true`。
4. **重启后**：`session/list` **5 条**：`S_B > S_TOOL > S_MULTI > S_BLANK > smoke`（不含 S_DEL2、也不含 S_DEL）；`allFivePreviousSessionsStillPresent=true`；all cold；`S_BLANK` blank=true；`sDelStillAbsent=true`。
   `session/events(S_DEL2)`：HTTP **200**，envelope `server-response`，`result.ok=false`，`error.code="session/not-found"`，`message="session \"session-7675665c-…\" not found"`，`details={"sessionId":"session-7675665c-…"}`（`sDel2EventsDetailsShape=true`）。设备端对应：`artifacts/native/P0-04/device/ui-05-del2-not-found.txt`、`ui-06-list-after-del2.txt`（lead 产出）。
5. S_DEL2 状态回填：`device-delete-demo.json`（state=`deleted-after-restart`，创建记录+cursor/list 快照）、`delete-check-del2.json`（删除记录，12/12）、`fixtures-manifest.json.labels.S_DEL2` / `deviceDeletionDemo`（`state="deleted-after-restart (device deletion demo)"`，含 `removedPaths`、`deletionChecks`、`eventsAfterRestart`、`listAfterRestart`）。**与 `delete-check.json`（S_DEL）互不混用。**

## 8. 只读证明（DATA-09）

`readonly-proof.json`（`pass=true`；9 项实质检查全 true）：针对 S_MULTI / S_TOOL / S_BLANK，各自 2 个文件（session log + 该会话 projcache），共 6 个目标文件；外加 5 个共享文件 `storages/workspace.json`、`.credentials.yaml`、`.anonymous-user-id`、`profiles/web/cordis.yml`、`profiles/web/cordis.patch.yml`。

- **纯读轮**：**13 次调用**均 HTTP 200 `ok`：`session/list` ×1 + `session/events` ×12（3 个目标各 4 次：全量 + 不同 `maxMessages`/`beforeSeq`/`throughSeq` 读；`readRound.endpointCounts={"session/events":12,"session/list":1}`，白名单只有这两个端点；没有任何 prompt/rename/create/cancel 等写调用）。
- 读前快照 → 13 次读 → 等 1200 ms → 快照 → 等 1500 ms → 延迟快照。6 个目标文件 **sha256 + size + mtimeMs 全部相同**（`targetFilesUnchanged=true`、`delayedSnapshotUnchanged=true`）；5 个共享文件也相同（`sharedFilesUnchanged=true`，含 `.credentials.yaml`）。
- **整段 truth stage**：`wholeTruthStageSessionStateUnchanged=true`（`sessions/`、`storages/session_projcache/`、`storages/workspace.json` 无变化）。`wholeTruthStageHomeChanges` 记录唯一例外：`.credentials.yaml` **5186 → 5387 B**（sha `f492ed7a…` → `f352509e…`，mtime 22:25:48.469→22:25:50.771）——这是 **truth 阶段开始前的官方配对**新增的 remote-login 条目（ledger 异步重写），**不是读**；纯读轮的前快照（22:25:50.771，sha `f352…`）起，该文件前后/延迟均一致。`notes` 已写明并加 `postWebNote`。
- **POST-WEB NOTE**：此证明只覆盖 22:25:50–53 的纯读轮。之后 Web 打开冷会话导致的 3 条 `session/end-seed`（§5）是 **Host restore 写入**；当前文件 sha 与 22:25 不同是它们造成的。S_B 从未被 Web 打开，其文件仍与 22:25 字节相同（`post-web-state.json`：`s_B.hostFile.shaChangedSince2250=false`）。**不要把“Web 打开冷会话”当零写入**。
- 结论：**纯 RPC 只读**（list/events）在这一轮内不改会话文件/投影/共享文件；**Web UI 打开/恢复冷会话**会写 `session/end-seed`（仅此 1 条/会话，且不重复）；`session/rename`、prompt、create、delete 属夹具/演示写操作，不在只读断言内。

## 9. DATA-01…09 对照

| DATA | 本包证据 / 状态 |
|---|---|
| **DATA-01 空列表** | `empty-profile-check.json` 6/6（3193 一次性空 HOME → `items: []`，`valueKeys=["items"]`，cursor 探针同空，读后无 `sessions/` 文件，实例已停+runtime 已删）；设备端空态 lead 的 `device/ui-11-empty-list.txt`（3093，「暂无会话」）。**Node+设备已有**。 |
| **DATA-02 两目录同名** | `session-list.json`（20/20）：a=`S_BLANK/S_MULTI/S_TOOL`，b=`S_B`（+已删 S_DEL/S_DEL2）；`cwd`/`workspaceId` 不同、`title` 独立、无按目录名合并；`workspace a/b` 的真实 `path` 与 `sessionIds`。**Node 已实测**；设备截图 lead 的 ui-01/02/03/07/08/10。 |
| **DATA-03 分页边界** | `pagination-checks.json` 39/39（14 档全量、20 边界、4 turnWindow、空页穷举）；oracle 逐页一致；`events-page-1/2.json`。**已实测**。 |
| **DATA-04 空对话** | `S_BLANK`：cursor 3/4 events（22:25 时 4 events，Web 后 5），0 消息、0 turn、blank=true（rename 后仍 true）、`lastPromptAt:null`；`host-truth` 5 行（1 header+4）。设备历史 `device/ui-09-blank-history.txt`；Web 侧由 p04-web。**Node 已实测**。 |
| **DATA-05 已删除会话** | S_DEL（`delete-check.json` 16/16）+ S_DEL2（`delete-check-del2.json` 12/12）：list 不含、events `session/not-found`、重启后不复活、其它会话不变。**缺陷/受限**：rc.3 **Web 无删除入口**（仅归档），验收原文的「经官方 Web UI 删除」无法满足；已用 Host 文件删除 + 设备端刷新演示替代，**需 lead/red 裁定**。设备端：`device/ui-04/05/06`。 |
| **DATA-06 最近消息/顺序** | 本包给 `session/list` 的真实字段（`title`、`updatedAt`、`sessionListMetadata.lastPromptAt`、`workingDirectory`、`modelSelection`、`permissions` 等）与严格 `updatedAt` 降序顺序（4 次快照）、消息真相（events 全量 + lastMessage sha）。**注意 rc.3 `session/list` 不含“最近消息文本”**——Web 行若有摘要需由 p04-web 对照；不能从 list 核对最近消息文本。 |
| **DATA-07 history 内容/顺序** | `S_MULTI` 全量（45→46 events；11 append msgs；4 轮）与 `S_TOOL`（tool/call seq17 → tool/result seq18 → assistant；1 轮；无 approval）；`tool-session-events.json`、`events-page-1/2.json`（maxMessages=4 前两页，长注入截 200 字，测试文本完整）；`host-truth` 逐消息/lastMessage sha 对照；`post-web-state` 证明 end-seed 不改变消息计数/内容。Web 侧 ID 序列 diff 由 p04-web。 |
| **DATA-08 与 Web 一致** | **不在本包范围**（p04-web 的 `artifacts/native/P0-04/web/`）。本包提供同一 Host 的 sessionId/cwd/顺序/消息/工具/端到端真值供逐字段对照；注意 22:25 快照 vs 当前 45/26/4 的 end-seed 差（§5）以及 S_DEL2 临时出现。 |
| **DATA-09 只读性** | `readonly-proof.json`（13 次纯读、6 目标文件+5 共享文件 sha/size/mtime 相同、延迟复测）；`delete-check*.json` 的 sessionStateUnchangedByRestart；`post-web-state.json` 的 end-seed 归因（Web restore 写入）。**注意**：Web 打开冷会话会追加 end-seed，纯 RPC 读不会。 |

## 10. 未决 / 受限（如实）

1. **DATA-05 合同偏差**：rc.3 Web 无删除会话入口 → 「经官方 Web UI 删除」不可测；已用 Host 删除 + 设备端刷新（S_DEL2）替代。需 lead/red 裁定；**不要**把本包说成“Web UI 删除了会话”。
2. **DATA-08 / 端口**：验收表写 3081 Web；实际隔离实例是 **3092**（p04-web 在 3092 上采 Web，lead 同意）。Web 逐字段一致由 p04-web 负责，本文件不代替。
3. **DATA-06 的“最近消息”**：rc.3 `session/list` 不返回最近消息文本；只能核 title/updatedAt/lastPromptAt 等与 events 真相。Web 行若有摘要，以 p04-web 结果为准。
4. **end-seed 归因**：由源码分支（restore 模式）+ 事件时间 + p04-web 自己的 host-events 快照/其确认 + 实测 mtime 链推出，**没有请求级日志**证明“哪一次请求”触发；结论写成「官方 Web UI 打开/恢复冷会话（p04-web 采集期间）触发」。S_BLANK 由 p04-web 的 restoreBlank 触发（其确认）。
5. **`.credentials.yaml` ledger**：按结构（`dsh-remote-logins`）与时机（各次配对后增长）判定为 pairing 副作用；**未**逐条把新增条目录到具体配对请求。真值：该文件在纯读轮前后一致；在含配对的阶段窗口内增长；不是会话文件。
6. **`session/end-seed` 后是否影响 Web 展示**：p04-web 已记录；本包只证明消息/标题/updatedAt/blank 不变，事件数 +1。
7. **覆盖参数有限**：分页只对 S_MULTI 与指定 maxMessages 集；turnWindow 只 {minMessages:2,minTurns:2}；`session/list` cursor 只 1 次探针；未测 `throughSeq` 固定切面在日志后续追加后的表现（22:25 后日志确实追加了 end-seed，详见 §5；分页证据是 22:25 固定切面）。空页穷举只对连续 seq==index 日志。
8. **仅 1 个真实模型/1 个隔离实例**（np / vigo-dsv41-flash，reasoningEffort low）。标题生成由模型给出（随后 rename 固定）；S_DEL2 的自动标题是「仅回复删除演示」。
9. **删除的 error 形状**只验证了 `session/events`（S_DEL/S_DEL2/从未存在三者同 `session/not-found` 形状）；未逐一验证其它读端点。
10. **空目录清理（更正）**：22:28 对 lead 的口头描述说“空 session 目录一并移除”当时**尚未**发生；删完文件后空目录仍在，22:33:21 才验证 0 文件并 `rmdir`，证据已记录（`delete-check*.json.steps.deleted.emptyDirCleanup`；脚本路径深度 guard 已修）。不影响 list/events 结论。
11. **重启的副作用**：`profiles/web/cordis.yml` 每次重启 mtime-only 重写（内容同）；`.credentials.yaml` 每次配对增长；`.anonymous-user-id`、`cordis.patch.yml` 不变。回复初始消息里“homeUnchangedByRestart”类旧检查名已被替换为 session-state 范围（`stage-status.json` 已修正旧 failedChecks）。
12. **S_DEL2 未挂 workspace**（用 cwd 创建）：Web 侧栏属「未分组」，b 工作区组仍仅 `[S_B]`。设备列表按 `session/list` 显示 6→5。

## 11. 复现与证据索引

**脚本**（默认指向 3092 / `%TEMP%\dsh-native-p04` / 本证据目录；参数见 README）：
```powershell
# 全流程（会建 5 夹具、停/启 3092 共 2 次[delete 阶段]并花 7 个模型 turn；不要对已完成的证据重跑！）
node tools/native-p04/fixtures.mjs --stage all
# 分阶段：create | paginate | delete | truth | manifest（create 需要空 runtime 或 --force）
node tools/native-p04/fixtures.mjs --stage manifest
# S_DEL2 设备删除演示（需 lead 设备确认后再 delete；delete 会停/启 3092 一次）
node tools/native-p04/device-delete-demo.mjs --stage create
node tools/native-p04/device-delete-demo.mjs --stage delete
# Web 打开后的只读复核（session/list+events+本地 JSONL；不写会话）
node tools/native-p04/post-web-state.mjs
# DATA-01 一次性空 profile（3193，独立 runtime，结束即删）
node tools/native-p04/empty-profile-check.mjs --port 3193 --runtime "$env:TEMP\dsh-native-p04-empty2"
# 泄漏扫描
node tools/native-p04/leak-scan.mjs --write-report
```
（首次 create 的“5 个夹具”含 S_DEL；“6 个 label”= +S_DEL2 设备演示。当前证据已冻结，复跑会改变时间戳/事件并可能新增 end-seed，**仅作复现参考**。）

**证据索引**（`artifacts/native/P0-04/fixtures/`）：

| 文件 | 内容 |
|---|---|
| `fixtures-manifest.json` | **总索引**：labels（完整 sessionId/cwd/workspace/title/blank/消息/turn/tool/当前 cursor+22:25 cursor/endSeed）、workspaces、otherSessions、deletion、deviceDeletionDemo、postWebState、emptyProfile、verification、notes |
| `fixture-sessions.json` | create 阶段全记录：7 prompt（requestId/时间/turnEnd/assistant 文本/tool call+result）、workspaces、baseline、checks |
| `session-list.json` / `session-list-after-restart.json` / `session-list-current.json` | list 快照：22:24（6 条）、22:25（5 条）、22:30（5 条，含新 asOfSeq） |
| `pagination-checks.json` | 14 档翻页、20 边界、4 turnWindow、空页穷举、oracle 明细 |
| `events-page-1.json` / `events-page-2.json` | maxMessages=4 前两页（seq 32–44 / 11–31）脱敏完整事件（长串截 200 字符） |
| `tool-session-events.json` | S_TOOL 26 条事件全量（seq 0..25）与 tool 摘要 |
| `host-truth.json` | 22:25 磁盘 JSONL↔RPC 对照（frames/lines/events/lastMessage sha）与删除会话 not-found 形状 |
| `readonly-proof.json` | 13 次纯读前后 6 目标 + 5 共享文件 sha/size/mtime（含延迟）、POST-WEB NOTE |
| `delete-check.json` | S_DEL 删除：删除前列 6、2 文件、重启后 5、events not-found、never-existed、workspace b、副作用、空目录清理 |
| `delete-check-del2.json` | S_DEL2 设备删除演示：前 6 后 5、2 文件、events not-found、checks 12/12、副作用 |
| `device-delete-demo.json` | S_DEL2 创建记录（prompt/rename/cursor 20/list 6 position 0），最终 state=deleted-after-restart |
| `post-web-state.json` | 22:25→当前 cursor 差（45/26/4/20/19）、end-seed 事件/time/data、源码位置、mtime 关联、18/18 检查 |
| `empty-profile-check.json` | DATA-01 一次性空 profile（3193）`items:[]`、6/6、已停并删 runtime |
| `rpc-log-*.json` | 各阶段 RPC 调用记录（参数/状态/耗时；无 cookie/token）：create、paginate、delete、delete-after-restart、truth、del2-create、del2-delete |
| `stage-status.json` | 各阶段状态/检查数（已修正旧 failedChecks 名；含 postweb、empty-profile、delete-demo） |
| `leak-scan.json` | 泄漏/路径扫描报告（pass） |
| `findings.md` | 本文件 |

**Git 范围**：仅新增 `tools/native-p04/**` 与 `artifacts/native/P0-04/fixtures/**`；未改 app/docs/tests，未提交。

## 12. 数据卫生 / 泄漏扫描

- 秘密只在运行期内存：`owner-url.txt` 的 token、remote cookie、配对 secret/code；`assertNoSecrets` 对每份证据做字面量比对（owner token、cookie 值、配对 secret 等，数量见 `leak-scan.json` 的 `literalsCompared`）与正则（token 查询参数、remote/auth cookie 对、Cookie 请求头、API key 赋值形态、Windows 用户目录绝对路径、仓库绝对路径、owner-url 带 token 的引用）。**0 命中**。
- 路径脱敏：真实 cwd/workspace 路径替换为 `<TEST_ROOT>`；runtime 替换为 `<RUNTIME>`/`%TEMP%`；repo 替换为 `<REPO>`；`<cwdKey:…>` 为 sha 前 12 位（不是路径）。证据中无用户主目录/仓库绝对路径、无 token/cookie（`leak-scan.json` 的 `patternHits=[]`、`literalHits=[]`）。
- 内容：全部为测试文本（「收到一/二/三/四」「乙目录」「删除演示」、`alpha-nonce-7f3a`）；长注入/请求 header 截到 200 字符并标 `<truncated; originalChars=N>`；user/assistant 测试文本保持完整（`events-page-1/2` 的 `appendMessageEvents` 可核）。
- `owner-url.txt` 与 `server.out.log` 只在 runtime 内、从未入证据；本文件不含任何 token/cookie。`leak-scan.mjs` 报告里列出的 skip 项是脚本自身含检测正则/路径/请求头构造字面量，仍参与字面量比对。
- **实查更正**：`stage-status.json` 的 `create.failedChecks`/`delete.failedChecks` 曾残留旧检查名（检查逻辑已修、证据已重生成）；22:33 手工校正为 `[]` 并写入 `totalChecks`/`note`，与 `session-list.json`（20/20）、`delete-check.json`（16/16）一致。
