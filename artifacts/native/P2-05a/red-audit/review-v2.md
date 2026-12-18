# P2-05a/P2-05 red 定向复核 v2（MF-1 running 接线修复）

- 时间：2026-12-19 03:27 +08（Asia/Shanghai）
- 复核人：red-verifier（只读；仅写 `artifacts/native/P2-05a/red-audit/recheck.mjs`、`recheck.txt`、`review-v2.md` + acceptance red v2 notes；未 commit/build/install/设备写/Host 写；只读 HDC 查询；不读 `.credentials.yaml` 内容）
- 对象：v2 HEAD `5fd6b7c314cd0c0d913f86232f8ed48b61c9401f`（author v2 docs/evidence，2026-12-19T03:22:11+08:00）；feat2 `b1c2320fde261116efa4bbe8c0e412def395b705`（MF-1 fix，03:20:46）；v1 `ebd1ef363c08d093348a15465ae8eb05019ea6a6` / feat1 `fa0fc0f7996f7f7ca71d1df0d50d827ec524e65c` / 基线 `66a7b46b51028f0becae8c23c953d2ae582a05e6`
- 最终 HAP：build2 `00ae79daf5fa4c43f597ed843cfee55ffabafcb37e53c6b2557d1159c71d480c` / 4,043,722 B / 2026-12-19 03:20:18.445 +08
- 产物：`recheck.mjs`（79 checks；独立、可复跑）、`recheck.txt`（原始输出）、本文件；首轮 8 文件保持原样未改。结论：**`MF-1 closed; recheck PASS`（有保留，仅 P2-05a 切片；未决 must-fix 0；D-3/D-4 doc-only 须 closure/final 修正；D-5 可选；R-L1–R-L3 接受；Q-L1 设备覆盖限制接受；D-1/D-2 关闭；P2/P1-05 框 `[ ]`；不默认 native；不计 P2-05/P2-04 完成）**。

## 01. 结论摘要

**MF-1 关闭。** 首轮 MF-1（`running` 仅由 `ConversationView.streaming` = assistant 文本流 `convStreamingPlain` 派生，真实 pending 工具窗口 streaming=false → unknown，页面不可达 running）已由 feat2 修复并经独立验证：

1. **代码接线完整**：`ConversationBuildOptions.turnRunning?: boolean`；pending 状态在 aborted/interrupted notice 检查之后取 `turnRunning === true || streaming === true`；`ConversationView @Prop turnRunning: boolean = false` → `model()` 转发 `turnRunning: this.turnRunning`；唯一调用点 `NativeWorkspacePage` 传 `turnRunning: this.composerTurnRunning`；`composerTurnRunning = convStreamingPlain || isTurnRunningFromRecords(historyRecords)`，每 flush 在 `convTick += 1` 后由 `refreshComposerAfterRecords()` 刷新。`streaming` 仍只用于 assistant 文本尾/加载指示，未被 `turnRunning` 替换或污染。
2. **真实 Host 数据动态可达**：对 B 的 7 个 `tool/call`（seq23/47/55/72/81/99/108），各取 `tool/call`、`job/registered`、`job/settled` 三个 pending 切片（在对应 `tool/result` 之前）共 **21/21**：`isTurnRunningFromRecords(slice) === true`；以 `{streaming:false, turnRunning:helper}` 构建时目标 pending 卡为 **running**；同一批切片以旧 `{streaming:false, turnRunning:false}` 构建时 **21/21 为 unknown**（准确复现旧缺陷）；完整 B 的 `isTurnRunningFromRecords=false`，7 对全部 success；各 result 切片已配对为 success（不是 running）。
3. **测试充分并通过**：新增 +1 用例覆盖 `streaming:false+turnRunning:true→running`、`turnRunning:false→unknown`、legacy `streaming:true→running`、真实 open-turn records `isTurnRunningFromRecords=true`、以及 page/view 静态接线断言。独立复跑 **259/259（25 文件），0 fail；focused 22/22**；首轮 258/21 日志保留历史。
4. **重建/重装/重采完成**：2 builds / 2 installs / 2 cold starts；build2 最终 HAP、install2 updateTime 1797621620985（03:20:20.985）、coldstart2 Mission **#226**；4 组 capture 全部 03:20:30–38 重采（4 JPEG+4 XML，1320×2232，4/4 唯一，与 v1 字节均不同；HAP 先于 capture）；build1 已取代并披露（Q-L8），无 build3/重装/新 Host 写入。
5. **无回归**：v1→v2 完整 B 28 项全部旧字段/keys/states 相同（7 卡全 success）；legacy 无 id 语料旧 fields/keys/states 相同；`streaming` 文本尾行为不变。

**设备覆盖**：build2 设备证据仍只有既有 `完成` + callId，无 live pending 工具捕获；`running/error/canceled/unknown` 仍为单测+接线/真实 open-turn 切片证据。此乃首轮 Q-L1 的**切片覆盖保留项**：MF-1 是接线缺陷，已由代码+真实 records 动态切片+单测+静态接线证明 running 在真实路径可达，**不需要**为关闭 MF-1 制造 live pending 设备捕获；不作为 must-fix。若未来要声称设备实测 running，需要另切 live pending/失败注入并有新证据。

**无未决 must-fix。** 但发现两处 v2 **doc/evidence low**（D-3/D-4），必须在 closure/final 修正文档（不涉及源码/HAP/测试，不需要重新 red 复核）；D-5 为可选 doc/comment 清理。D-1/D-2 已修复关闭；R-L1/R-L2/R-L3 维持接受（见 §04）。

## 02. MF-1 独立核验（静态 + 动态 + 测试）

### 2.1 提交范围/接线
- feat2 精确 **4 files +47/−1**：`conversation.ts`、`ConversationView.ets`、`NativeWorkspacePage.ets`、`conversation.test.ts`；未改 `history.ts`、配对逻辑、配对测试、HAP 或 docs/evidence。
- `conversation.ts:48` 增加 `readonly turnRunning?: boolean`；`:252` pending 初值 `(options.turnRunning === true || options.streaming === true) ? 'running' : 'unknown'`，随后 aborted→canceled、interrupted→unknown 覆盖（后者优先，与首轮一致）；`:254-264` 顺序检查未变。
- `ConversationView.ets:38` `@Prop turnRunning: boolean = false;`；`:70` 转发；`turnRunning` 在 view 仅 3 处出现；`streaming: this.streaming`、文本尾 `streaming` 与加载指示保持；`turnRunning` 未进入文本尾/指示逻辑。
- `NativeWorkspacePage.ets:7588` 传 `turnRunning: this.composerTurnRunning`；全仓仅 1 个 `ConversationView({` 调用点；`composerTurnRunning` 公式为 `convStreamingPlain || isTurnRunningFromRecords(this.historyRecords)`；`flushConversationNow` 末尾 `convStreaming = convStreamingPlain; convTick += 1; refreshComposerAfterRecords()`；`applyHistoryView(extractHistoryView(merged))` 先更新 `historyRecords`/entries。`@Prop @Watch('onTick') updateTick` 保留；`composerTurnRunning` 作为 `@Prop turnRunning` 驱动父/子重渲染与 key 变化。
- 仅 4 个预期文件出现 `turnRunning`；无遗漏调用点（其他实例若有也会用默认 false）。

### 2.2 状态机/优先级/分离（独立动态）
- `{streaming:false, turnRunning:true}` → running；`{streaming:false, turnRunning:false}` → unknown；`{streaming:true, turnRunning:false}` → running（legacy）；缺省/无 option → unknown。
- `turnRunning:true` 同时：后续 aborted → canceled；后续 interrupted → unknown；error result → error；success result → success；pending 永不 success；error/success 的 hasResult 正确。
- key 随状态变化（如 `tool-60-1:running` / `:unknown` / `:canceled` / `:error`），标签映射不变。
- streaming 分离：`{streaming:true, turnRunning:false, streamingText:'partial'}` 产生 streaming=true 的 assistant 尾；`{streaming:false, turnRunning:true, streamingText:'partial'}` 产生的尾 `streaming=false`；`turnRunning:true` 单独不产生尾、`model.streaming` 不变。

### 2.3 真实 Host records 切片
- 基线 `artifacts/native/P2-04f/host-after.json` 只读：B 119 events、user 7/assistant 5/tool calls 7/results 7/hidden 86；seq99/102 同一 `call_324881207fca483c9d8081e4`。
- **21/21 pending 切片**（7 calls × {tool/call, job/registered, job/settled}）在 `isTurnRunningFromRecords=true`、`streaming:false` 下得到目标卡 `running`；同一批旧参数得到 21/21 `unknown`。这证明修复后的真实路径（`composerTurnRunning` 真值来源 + view/page 接线）能覆盖真实 pending 窗口，而不只是合成纯函数输入。
- 完整 B 的 7 卡全 success；各 result 切片（turn 仍 open、helper 仍 true）已配对 success，不出现 running；`turn/end` 后 helper=false。
- v1→v2 回归：完整 B 与 legacy 无 id 语料的旧字段/keys/states 逐项一致；首轮所有旧测试随 259/259 通过。

### 2.4 测试
- 独立 `node --test` 25 个测试文件：**259/259 pass，0 fail**；conversation+history focused：**22/22 pass，0 fail**。作者 `unit-tests.txt` / `tool-callid-focused.txt` 相符。
- 新测试（`tests/unit/conversation.test.ts:300-332`）含真实 open-turn records（turn/start、user/message、step/start、assistant/message、tool/call 无 turn/end）→ helper=true；并断言 page/view 接线。测试质量足够作为 MF-1 关闭证据；真实 B 切片另有本复核独立验证。
- 首轮 red 日志仍为 258/258、21/21（未改写）；首轮 `checks.mjs`/`review.md` 记录的是 v1/build1，保持历史，不对 v2 重跑或改写。

## 03. build2 / 设备 / 捕获 / 只读证据

- HAP：`00ae79da…` / 4,043,722 B / 03:20:18.445；zip；与 build1 `2e5e16c0…`/4,042,316 B 不同；含 `turnRunning`/`composerTurnRunning`/五态标签/`toolStateLabel`/`toolCallId`，不含 `已调用`。
- TEMP 构建日志仅 `p205-build1.log` + `p205-build2.log`；build2：BUILD SUCCESSFUL 12 s 156 ms；33 tasks 17/16；CompileArkTS 8 s 854 ms；9 个 ArkTS WARN；No signingConfig；无 ERROR。**实际 build2 warning 行为 `ConversationView.ets:304:43`**（见 D-4）。build1 日志保留 13 s 237 ms / ConversationView 302 历史。
- install2 日志成功；coldstart2 force-stop/start 成功；TEMP bm2 updateTime `1797621620985` = 03:20:20.985，firstInstallTime `1797501348643` 不变；aa2/aa2l Mission **#226** FOREGROUND。本复核只读 HDC 当前值同样为 updateTime `1797621620985`、firstInstallTime `1797501348643`、Mission **#226** EntryAbility FOREGROUND（未作任何写入）。
- 4 JPEG + 4 XML 全部 v2 重采：1320×2232；4/4 唯一；mtime 表与 03:20:30–38 顺序相符（XML/JPEG：01 30.018/30.489、02 32.953/33.472、03 35.535/36.041、04 38.259/38.746，±1.5 ms）；8 个文件哈希均不同于 v1 blob；HAP mtime 早于 capture 01。
- XML 实际内容：01/04 均 24 会话、B 标题；02 事件 119/7/5/14/86、实时连接、两张 pwsh 均 `完成`、无 `已调用`、P2-04F 气泡与回复；03 展开首卡 `完成`/`收起`/`调用 ID`/`call_324881207fca483c9d8081e4`/参数，无 `结果`/`错误结果`/`已调用`，standard 已锁定、vigo-dsv41-flash Low、空输入框发送 disabled。**实际刷新文案：01 `刷新于 12-19 03:20 · 75 ms`；04 `刷新于 12-19 03:20 · 14 ms`**（见 D-3；不是 v1 的 03:06·61 ms / 03:07·38 ms）。
- build1 4 捕获已覆盖，不保留为最终证据；build2 后无 build3/重装；Q-L8 的 2 builds / 2 installs / 2 cold starts 已披露并验证。
- Host/home：无新 Host 快照、无 host-capture/host-*.json/pairing 文件；home-stat-after.json 57 键、仅 size+mtimeMs、与 P2-04f 57/57 全同（含 `.credentials.yaml` stat 未变；未读其内容）；home-stat-diff 57/57 same/0 changed。B 事件 119 与基线一致；无 prompt/steer/stop/rename/archive/remove/model/preset/workspace 写。
- author leak：19 text / high-risk 0 / baseline 1（P0-06）；4 JPEG/4 XML 4/4 唯一；`docs/native-acceptance.md` 不在作者扫描范围（由 closure/final 全仓复扫）。

## 04. 发现与处置

### MF（must-fix）
- **无未决 must-fix。** 首轮 MF-1 关闭（§02）。

### D-3（doc/evidence low；**closure/final 必须修正**；不涉及代码/HAP/测试）
v2 重采 XML 的列表刷新文案已变为 03:20 的新值，但 v2 作者文档仍写 v1 时间：
- 实际：01 `刷新于 12-19 03:20 · 75 ms`；04 `刷新于 12-19 03:20 · 14 ms`。
- 文档仍写：`README.md:38`（01 03:06·61 ms）、`README.md:41`（04 03:07·38 ms，且称列表缓存时间）、`device-facts.txt:18`（01 03:06·61 ms）、`ui-evidence-summary.txt:7`（01 03:06 "list cache timestamp"）、`docs/native-acceptance.md` §4Y.3（AUT2 第 2173 行；red top 插入后 +2）（01 03:06·61 ms；04 03:07·38 ms）。
- 处置：closure/final 将上述文案改为实际 03:20 值（移除“列表缓存时间/03:06”旧解释；若保留说明，应写“两次均为 build2 重采时列表实际刷新 03:20·75 ms / 03:20·14 ms”）；重算 manifest/leak（若文本变动）。核心断言（24 会话、B 标题、119 events 等）不受影响；不改代码/HAP，无需重新 red 复核。

### D-4（doc-only low；closure/final 修正）
- 实际 build2 日志 warning：`ConversationView.ets:304:43`（feat2 在 view 新增两行，v1 为 302）。
- 文档 `README.md:31`、`build.txt:20`、`docs/native-acceptance.md` §4Y.3（AUT2 第 2172 行）仍写 `ConversationView 302`（build1 值）；build.txt 还称“ConversationView 301→302 because one import line”。应改为 build2 `304:43`（+2 行 turnRunning；build1 302 可另注历史）。纯文档；不影响构建/功能。

### D-5（可选 doc/comment 清理；非阻塞）
- `README.md` §8 仍称首轮 red 8 文件“未提交，由 closure/final 纳入”；实际 v2 commit `5fd6b7c` 已原样纳入它们（未改；仍不在 author manifest 23 rows 中，manifest 的“NOT in author manifest; closure/final will include”表述准确）。建议改述为“已由 v2 commit 原样纳入，仍未在 author manifest；closure 纳入 manifest”。
- `tool-callid-contract.txt` §3 仍保留旧行 “else while options.streaming === true -> running”；文末 addendum（51–55 行）已正确写 turnRunning 修复，建议旧行加“见 addendum/已由 turnRunning 扩展”避免断章歧义。
- `conversation.ts` 242–246 行注释仍说 “running only while the live stream is active”；代码已用 turnRunning，建议更新注释（纯注释）。
- README/caps/acceptance 仍把 D-2（caps §26 末尾 LF）写成“closure 清理”，但 v2 caps 已以 LF 结束（D-2 实际已修）；建议同步为已修。

### 首轮 low 处置（接受）
- **R-L1**：状态变化后 row key 变会重建行，展开中的 pending 卡折叠；本切片静态 capture 03 不受影响（success 展开）；后续可提升展开态。接受保留。
- **R-L2**：pending 状态后处理不按 turn 作用域；aborted/interrupted 优先于 running；作者 Q-L3 已披露；B 无旧 pending。接受披露。
- **R-L3**：无前向配对；legacy 无 id result 扫所有 pending；重复 callId LIFO；显式未知 id 孤儿标题「工具 · 工具结果」cosmetic；Q-L6/Q-L3/README 已披露。接受限制。
- **D-1**：已修（manifest/leak/README/acceptance 19 文本；author leak 19/0/1）；关闭。
- **D-2**：已修（caps 末尾 LF；其余 author 文本 LF/0 CR）；关闭。
- **Q-L1–Q-L9（含 v2 Q-L1 设备覆盖限制）**：按披露接受；无 live pending 设备捕获为覆盖限制/保留，不是 must-fix（见 §01）。

### 文档/清单/闭包预期
- 作者 v2 manifest：**23 rows / 24 files = 23 author + manifest**；23/23 sha+size 匹配工作树，23/23 == AUT2 blob；24/24 worktree == AUT2；16 文本 LF/0 CR；不含 red-audit，状态为待 red（历史作者态）。
- v2 commit 已含首轮 red 8 文件未改；red v2 新增 3（`recheck.mjs`、`recheck.txt`、`review-v2.md`）→ 当前 red-audit **11 文件**；首轮 8 与 AUT2 blob 字节一致。
- 当前事项：仅 `M docs/native-acceptance.md` + 3 个新 red 文件；无 app/tests/HAP/author evidence/Host 修改。
- **closure 预期**：author 23 rows/24 files + red 11 + manifest = **34 rows / 35 files**；若 closure 再纳入 red closure-check 2 文件 → **36 rows / 37 files**（final record 按实际重算）。closure 修正 D-3/D-4、重算 manifest/leak、把首轮 8（已提交）与 3 新文件全部纳入并标明历史；不修改首轮 8。final record 保留 D-5 可选清理记录。
- 首轮 8 文件/`checks.mjs`/`review.md` 是 v1/build1 历史证据，**不要**对 v2 重跑或覆盖；v2 定向复核以 `recheck.mjs`/`recheck.txt` 为准；首轮全仓 leak 不覆盖，closure/final 需对 v2 新文本 + acceptance 重新全仓 leak。

## 05. 复核命令/结果

- `node artifacts/native/P2-05a/red-audit/recheck.mjs` → **checks: 79 total, 79 pass, 0 fail, 3 soft**（D-3/D-4/D-5；其中 D-3/D-4 为 doc-only closure/final 必改，D-5 可选；无 must-fix）。
- 独立复跑：25 文件 **259/259**、focused **22/22**（0 fail）。
- 独立真实 B 切片：**21/21** pending 切片 running；旧参数 **21/21** unknown；完整 B 7 对 success。
- 只读 HDC：updateTime `1797621620985`、firstInstallTime `1797501348643`、Mission **#226** EntryAbility FOREGROUND；无设备输入/写入。
- 未做：build/install/device tap/Host write；未读 `.credentials.yaml` 内容；未重写首轮 8 文件/日志。

**Final verdict：`MF-1 closed; recheck PASS`（有保留，仅 P2-05a 切片；0 must-fix；D-3/D-4 doc-only 须 closure/final 修正；D-5 可选；R-L1–R-L3 接受；Q-L1 设备覆盖限制接受；D-1/D-2 关闭；P2/P1-05 框 `[ ]`；不默认 native；不计 P2-05/P2-04 完成）。**
