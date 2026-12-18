# P2-05a / P2-05 红队独立复核 — 工具调用 callId 精确配对 + 工具状态显式化（P2-05 切片）

- **时间**：2026-12-19 03:19 +08（Asia/Shanghai）；只读复核，不 build/install/重启 Host/设备写/新 Host 写，不改作者源码、tests、HAP、README、manifest、P2-05a 作者证据或其他 docs；只写 `artifacts/native/P2-05a/red-audit/` 8 文件 + `docs/native-acceptance.md` red notes。未提交 commit。
- **对象**：基线 `66a7b46b51028f0becae8c23c953d2ae582a05e6`（P2-04f final record，03:04:41 +08）→ feat `fa0fc0f7996f7f7ca71d1df0d50d827ec524e65c`（03:08:49 +08；5 files +204/−22）→ author docs/evidence `ebd1ef363c08d093348a15465ae8eb05019ea6a6`（03:09:55 +08；27 files +983/−0；24 个 P2-05a 新文件 + 3 docs；worktree 在 red 写入前 clean）。
- **最终 HAP（build1）**：`2e5e16c0c5ceb3beff4136a1be974c5066b33edb6099c2def70b411209f8777b` / 4,042,316 B / 03:06:39.898 +08；与作者证据一致；未再构建/安装。
- **只读设备复核**：`hdc list targets` = 127.0.0.1:5555；`bm dump` 的 `updateTime=1797620810579`（03:06:50.579 +08）、`firstInstallTime=1797501348643`（未变）；`aa dump -l` 显示 Mission **#225** `com.asmh1989.dshremote:entry:EntryAbility` FOREGROUND。未做 hdc 写入、未抓新图、未读凭据内容。
- **作者证据**：`artifacts/native/P2-05a/` 23 rows / 24 files（23 author + manifest；本 red 写入前）。
- **独立产物**：`checks.mjs` → `checks.txt`（**121/121 pass，0 fail，7 soft**；见 §06）；`leak-audit.cjs` → `leak-audit.json` / `leak-audit.txt`（pass=true）；`unit-tests-red.txt`（258/258，25 文件）；`tool-callid-focused-red.txt`（21/21）；`review.md`（本文件）。

## 01. 结论

**暂不通过（must-fix 1 项；仅 P2-05a 切片；不计 P2-05 / P2-04 完成；不默认 native）。**

- **核心已独立核实**：`HistoryEntry.toolCallId?` 的 call/result 写入（真实 B 14/14 工具 entry）；同名乱序按精确 callId 配对；显式未知 id 保留孤儿、绝不按同名 LIFO 误配且不消费 unrelated pending；旧/合成无 id 条目 name/LIFO 兜底保留；5 个状态推导与标签、tool row key 含 state、ForEach 用 key、`调用 ID` 展开显示、结果/错误标题/复制其余行为保持；B 既有历史 7 对全 success；4 捕获 + 1 build/1 install/1 coldstart 证据；HAP 未变、无新 Host 快照/pairing、home-stat 57/57 同。
- **must-fix：1 — MF-1（state 接线，核心功能）**：`running`（运行中）只由 `ConversationView.streaming` 派生，而该 prop 实际只表示 **assistant 文本流** `convStreamingPlain`；真实 Host 工具执行窗口（`tool/call` 之后、`tool/result` 之前）里它是 `false`，因此 pending 工具会推导为 **`unknown`（未知）而不是 `running`（运行中）**。`composerTurnRunning` / `isTurnRunningFromRecords(historyRecords)` 已存在且能在 `tool/call` 时返回 true，但没有传给 `ConversationView` / `buildConversation`。当前单测只直接传 `{streaming:true}` 给纯函数，不覆盖页面接线。详见 §03。
- **low（非阻塞）**：
  - **R-L1**：`ConversationRow` 的 `@State expanded` 是行内状态；状态变化必然改变 row key → ForEach 重建行，用户展开中的 pending/running 工具卡在变为 success/error 时会折叠（需再点开）。key 变化本身是状态刷新的必要机制；建议后续把展开态提升/按 callId 保留。
  - **R-L2**：pending 状态后处理不按 turn 作用域；旧轮未决调用可能被后续轮 `aborted`/`interrupted` notice 标为 canceled/unknown（作者 Q-L3 已披露），或在新轮 streaming 时被标 running；result 晚于 aborted notice 时 result 优先为 success/error。正常 Host 在 turn/end 前收齐结果，B 7 对均收齐；非阻断。
  - **R-L3**：边界/兼容性（均按作者 Q-L6/Q-L3 披露或纯 helper 限制）：`result` 早于 `call` 不会前向配对（成孤儿 + pending；B 顺序均 call→result）；无 id 的 legacy result 兜底会扫描所有 pending（含带显式 id 的调用，若真实 Host 偶发缺 id 仍可能同名误配）；重复 callId 取 LIFO；真实历史未知 id 的孤儿标题会显示为 `工具 · 工具结果`（cosmetic）；B 无这些情况。
  - **D-1**（doc/evidence count low）：`manifest.txt:13` 写作者 leak 扫描 **18** 文本文件，而 `leak-scan.txt:3` 与 acceptance §4Y.1 写 **19**；实际作者扫描范围 = 12 个 P2-05a 文本 + 7 个改动 docs/sources/tests = **19**。无安全/扫描结果差异，收口/终稿重算 manifest 时统一即可。
  - **D-2**（doc hygiene low）：新 `docs/native-capabilities.md` §26 末尾无 trailing LF（baseline 有 LF；`git diff --check` 类型警告）；纯换行卫生，可选 lead 收口清理并重算 manifest/leak。
- **Q-L1–Q-L9**：均按作者披露范围接受（见 §04）；**Q-L1/Q-L3 的“running 仅单测”不足以覆盖 MF-1 的真实页面接线缺陷**，不能在修 MF-1 前把五态视为完整交付。
- 仅 P2-05a 切片；**不计 P2-05 / P2-04 完成**；P2/P1-05 框仍 `[ ]`；不默认 native；问题/审批/同类工具摘要合并/耗时/重试/取消工具均未做（作者已披露）。

## 02. 已独立核验

### 2.1 链 / 范围 / 工作树 / HAP / 构建

- `git log`：`ebd1ef3` → `fa0fc0f` → `66a7b46` → 更早 P2-04f 记录；feat `--shortstat` = **5 files +204/−22**（`conversation.ts`、`history.ts`、`ConversationView.ets`、`conversation.test.ts`、`history.test.ts`）；author `--shortstat` = **27 files +983/−0**（24 个 P2-05a 新文件 A + 3 docs M）；无其它 P2-04f/HAP/设备/Host 变更；author 24 A + 3 M、0 D/R。
- author docs 为纯追加：acceptance +20/−0、caps +9/−0、workspace +2/−0；`docs/native-acceptance.md` 的 §4Y.1 作者原文、旧 §4X/P2-04f 记录逐字节保留（red 只追加 §4Y.2/top/P2 行追加/ledger 行）。
- **HAP 独立复算**：sha256/size/mtime 与 `hap-facts.txt`/README 一致；PK zip magic；HAP 含 `调用 ID`、`运行中`、`已取消`、`失败`、`未知`、`完成`、`toolStateLabel`、`ConversationToolState`、`toolCallId`；旧 `已调用` 字节不存在；HAP mtime 早于首张 capture（03:07:00.083）。基线 P2-04f HAP `ff12eb36…`/4,035,235 B 在 `P2-04f/hap-facts.txt` 中保留且未变。
- **单 build / 单 install / 单冷启动**：`%TEMP%` 只存在 1 个 `p205-build1.log`（65 行；`BUILD SUCCESSFUL in 13 s 237 ms`；`33 tasks in total: 17 executed, 16 up-to-date`；`CompileArkTS... after 9 s 847 ms`；9 条 `ArkTS:WARN File:`、`No signingConfig found`、无 ERROR 行）；`p205-install.log` = install bundle successfully；`p205-cold.log`/`p205-cold2.log` = force stop / start ability successfully；`p205-bm.txt` updateTime 1797620810579 / firstInstallTime 1797501348643；`p205-aa.txt` Mission #225 dshremote EntryAbility FOREGROUND。与只读 HDC 当前值一致；无第二次构建/安装日志。
- **HAP 与证据同一最终构建**：4 组 XML/JPEG mtime 03:07:00.083/.590、29.436/.877、33.705/34.181、40.238/.693（±≤1.5 ms，FS 精度舍入；XML 先/JPEG 后，按 01→04 时间递增）；HAP mtime 03:06:39.898 早于所有捕获；无 build 后重装证据；无 `P2-05a` 目录外新图。

### 2.2 精确配对 / 孤儿 / legacy 回归（独立计算）

用当前 `history.ts` + `conversation.ts` 对只读 `P2-04f/host-after.json` 的 B 事件做**规范化** `parseSessionEventsPage`（119 events，cursor 118）后重建；页面 live 合并（`NativeWorkspacePage.ets:3148`）与分页加载（`:4421`）都经 `extractHistoryView`，历史/实时两路均带 `toolCallId`：

- `extractHistoryView`：`events 119 / user 7 / assistant 5 / reasoning 9 / toolCalls 7 / toolResults 7 / errors 0 / notices 0 / unknownBlocks 0 / hiddenEvents 86`，与 capture 02/03 的 UI 计数完全一致；35 entries 中 14/14 工具 entry 带非空 `toolCallId`。
- B 调用 seq = 23/47/55/72/81/99/108；结果 seq = 26/50/58/75/84/102/111；7 个 callId 唯一且结果 1:1 精确匹配；全部 `resultIsError=false`、`detail=''`、speaker=`工具结果 · pwsh`。seq99 callId = seq102 `message.toolCallId` = **`call_324881207fca483c9d8081e4`**，对应 capture 03 展开卡（首张卡）`完成` + `调用 ID`；对的 result 文本 `P1: 200…` 存在，但 capture 03 因参数长不可见（见 §2.4）。
- `buildConversation(B)`：28 items / user 7 / assistant 5 / tool 7 / toolCount 7；7 张卡全 `hasResult=true`、`state=success`、name=pwsh、result 非空；无孤儿、无 pending；全部 tool key 以 `:success` 结尾且 28 keys 唯一；重复 build 深相等；非工具 key 未变。
- **基线 `66a7b46` vs 当前**（scratch 复制仅用于只读比较，未入 repo）：对 B 的 counts、全 28 item 的旧字段（kind/seq/title/text/detail/tone、tool 的 name/callId/args/result/resultDetail/resultIsError/hasResult）逐项一致；tool key 仅多 `:state`、非工具 key 全等；无既有 B 行为回归。旧无 id legacy corpus 上，当前与基线的旧字段、LIFO 配对、孤儿行为也一致（仅新增 state/key 后缀）。
- **精确配对动态探测**：同名 out-of-order（call A/B 后 result B/A）→ 各回各自 args/result/state；显式 id 与 pending 的**不同 tool 名**仍按 id 配；显式未知 id → 孤儿保留 callId/result、`args=''`、`hasResult=true`、`state=success`，同名 pending 仍是 `hasResult=false, state=unknown`；**重复显式结果**（同 id 第二次）→ 第二个成孤儿，不覆盖已配对卡；结果先于 call → 当前不前向配对（孤儿 + pending；Host 顺序为 call→result，B 7 对均如此）。
- **legacy fallback**：无 `toolCallId` 的同名 call A/B + 两个无 id result → LIFO（第 2 个 call 先拿第 1 个 result，随后 call A 拿第 2 个），后随无名孤儿保持显式；空字符串/missing id 也走 legacy 兜底；旧测试 `conversation: tool call and result are paired into one card` / `multiple tools pair by name...` 原样保留并通过。`history.ts` 的 `detail`（isError 文本）、speaker、text、counts、hiddenEvents 与基线一致；`toolCallId` 为可选/额外字段。
- **错误态**：显式匹配的 `isError · E1` result → `state=error`、`resultIsError=true`、`resultDetail` 保留、label `失败`、key `:error`。

### 2.3 状态 / key / ForEach / UI 与 MF-1

- 五态标签独立探测：`success→完成`、`error→失败`、`running→运行中`、`canceled→已取消`、`unknown→未知`，未知入参→`未知`。状态规则（当前代码）：result+isError→error；result 非错→success；pending 后随 `aborted` notice（`seq > call.seq`）→canceled；否则后随 `interrupted`→unknown；否则 `options.streaming===true`→running；否则 unknown；pending 从不 success（上述单测/探测通过）。aborted 覆盖 streaming；早于 call 的 aborted 不生效；晚于 aborted 的 result 以 result 优先 success/error（规则同时被文档所述）。
- key：tool 行最终 `base + ':' + state`；非工具行 key 不变；base 由 `BuildState.next` 产生、重复 build 确定；`idle → error`、`unknown → running` 等状态变化均改 key。`ConversationView` ForEach 使用 `(item) => item.key`；徽标始终 `toolStateLabel(tool.state)`；`调用 ID` 在 `参数` 之前、仅 callId 非空显示；结果/错误标题/其余布局未改；旧 `已调用` 已移除。单测 `P2-05a: ... five states...` 断言 key 变化与全部标签。
- **MF-1 独立证据（must-fix，详见 §03）**：`ConversationView.ets:64-69` 将 `streaming: this.streaming` 传给 `buildConversation`；`NativeWorkspacePage.ets:7583-7588` 给 `ConversationView` 传 `streaming: this.convStreaming`；`:3164` 将 `convStreaming = convStreamingPlain`；`:3227/:3229` 仅 assistant-stream start/chunk 置 true，`:3214-3220` 在 assistant/message 或 turn/end 时置 false，`:3181-3184`/`:3231` 在 end 时置 false；`:3828-3829` 的 `composerTurnRunning = convStreamingPlain || isTurnRunningFromRecords(historyRecords)` 未传给 `ConversationView`（`ConversationView` 调用块无 `composerTurnRunning`/`isTurnRunningFromRecords`）。B 全部 7 个 `tool/call` 紧邻前一条事件都是 `assistant/message`（seq98→99 等）且后随 `job/registered`；因此 pending 窗口 `streaming=false` → `buildConversation` 给 `unknown`（独立探测：`{streaming:false}`→unknown，`{streaming:true}`→running）。`isTurnRunningFromRecords(hostPage.records.slice(0,100))` 在 `tool/call` 处为 true，说明正确的 running 信号存在但未接线。作者单测只直接传 `{streaming:true}`，未测页面 prop 接线。
- **低项（代码层）**：`ConversationRow` `@State expanded=false` 为局部状态；状态变化换 key → 行重建 → 展开折叠（R-L1，未设备测试）；状态后处理不看 turn（R-L2）；旧/显式混合、顺序前向、重复 id 限制（R-L3）。

### 2.4 设备证据 / Host 基线 / 只读账本

- 4 JPEG + 4 XML，全 **1320×2232**、4/4 唯一、无 PNG、无跨证据复用；XML 均有效且非空文本；mtime 见 §2.1。已人工查看 `02-b-open.jpeg` 与 `03-tool-expanded.jpeg`，并解析全部 4 XML。
- **01**：`共 24 个会话 · Host 项目 2 个 · 未分组 18`、B 标题 `撰写《排队》中文文章`、`刷新于 12-19 03:06 · 61 ms`；无工具卡/无旧徽标。
- **02**：B 历史 `事件 119 · 用户 7 · 助手 5 · 工具 14 · 隐藏 86`、`实时连接`、两张 `工具 · pwsh` 均 `完成`（各带 `展开`）、用户 `请只回复：P2-04F 最终注入成功。` + 回复 `P2-04F 最终注入成功。`、`已到最早：共 1 页、119 条事件（隐藏 86 条控制/上下文事件）。`；无 `已调用`；无 `调用 ID`（尚未展开）。
- **03**：点第一卡 `(250,670)`（首卡文本 bounds `[110,649][307,691]`，点落在 card 内）后：`工具 · pwsh`、`完成`、`收起`、`调用 ID`、`call_324881207fca483c9d8081e4`、`参数`、Preset `standard · 已锁定`、模型 `vigo-dsv41-flash · Low`；composer hint `发送消息给 DSH…`，父按钮 `enabled=false`、`clickable=false`；**无 `结果`/`错误结果`**（长参数使结果区在视口下方），无 `已调用`。callId 与 Host seq99/102 同值；result 文本不在此 capture，配对由 Host 基线 + 精确 id + 单测证明（作者 Q-L4 已披露）。
- **04**：返回后 24 会话、B 标题不变、`刷新于 12-19 03:07 · 38 ms`；无 prompt/新会话/Toggle 状态。
- **Host 只读基线**：未做新 Host 快照（`P2-05a` 无 `host-*.json`、无 `host-capture.mjs`）；复用 `P2-04f/host-after.json`（B events 119、queueState `running:false/queue:[]`、7 calls/7 results 全 isError=false）；无新 pairing/helper 文件。只读 HDC 当前 `updateTime=1797620810579`（03:06:50.579 +08）、firstInstallTime 未变、Mission #225 FOREGROUND，与作者安装/冷启动记录一致。
- **home-stat**：`home-stat-after.json` 57 keys，全部仅 `{size,mtimeMs}`；与 P2-04f/home-stat-after.json **逐项相同**（含 `.credentials.yaml` 的 size/mtime）；`home-stat-diff.txt` = `baseline files 57 now 57 same 57 changed 0`；未读/未哈希任何 home 文件内容（red 同样未读 `.credentials.yaml`）；不宣称“绝无后台写入”，与作者 Q-L5 一致。
- 设备动作只读：无 prompt/steer/stop/remove/edit/rename/model/preset/workspace 写、无 Toggle、无草稿/Asset Store、A 未动；作者披露与证据相符；red 未做任何设备写（仅只读 `hdc list targets`/`bm dump`/`aa dump -l`）。

### 2.5 单测 / manifest / leak / 卫生

- **独立复跑**：`node --test` 全量 **258 tests / 258 pass / 0 fail**（25 个 `tests/unit/*.test.ts` 文件）；focused（conversation + history）**21/21**；原始日志 `unit-tests-red.txt`、`tool-callid-focused-red.txt`；与作者日志计数一致。+3 个 P2-05a conversation 用例（out-of-order、explicit orphan、five states/labels/key）+ history `toolCallId` 断言；旧 255 用例未回退。
- **manifest**：23 rows / 24 files = 23 author + manifest；**23/23 sha256+size** 匹配 worktree、**23/23 sha256 == AUTHOR blob**、**24/24 worktree == AUTHOR**（含 manifest）；无缺重/无 red-audit/无 build/temp/PNG；文本 16 文件全 LF/0 CR/trailing LF；4 JPEG + 4 XML 唯一；`generatedAt 19:09:53.549Z`=03:09:53 +08，作者 state 03:09；red PENDING；未把 red-audit 纳入。
- **作者 leak**：`leak-scan.txt` 19 文本、high-risk **0**、既有 baseline **1**（P0-06 如实标注；作者 scanner 明示不含 acceptance）；实际范围计算一致；**D-1** manifest 写 18 为计数不一致（见 §01/§05）。
- **red 全仓 leak**（`leak-audit.cjs/.json/.txt`；不读 `.credentials.yaml` 内容；known-secret 仅来自 TEMP cookie/owner-url/token 候选与 env；`.credentials.yaml` 全部 store 跳过）：`pass=true`，known-secret hits **0**，high-risk baseline **0** / NEW **0**，new full-user-path **0**（仅 2 个 baseline 文件：acceptance 21 / caps 1，均为 baseline x21/x1），screenshot secret **0** / path **0**，4/4 unique，无跨证据重复；含 acceptance red notes、red-audit 文本与 4 XML。作者证据中未见凭据/密钥值；`home-stat` 仅 stat。
- **docs 状态**：author `docs/native-workspace.md` 的 P1-05/P2-04/P2-05 复选框仍 `[ ]`；README/manifest 明确 P2-05 slice、不计完成；`docs/native-capabilities.md` 新增 §26；`docs/native-workspace.md` 新增 P2-05a note；未默认 native。**D-2** caps §26 EOF 无 LF。
- **red 写集**：red-audit 8 文件 + acceptance red notes（§4Y.2/top/P2 行追加/ledger 行）；acceptance diff 仅新增（0 删除）；worktree 其余无改动；未 commit。

## 03. MF-1（must-fix，核心功能/状态接线）：`运行中` 未接到真实 turn/tool 运行状态

**事实链（代码 + Host + 动态探测）**

1. `ConversationView.model()`（`app/entry/src/main/ets/components/ConversationView.ets:64-69`）把 `streaming: this.streaming` 作为 `buildConversation` 选项；`buildConversation` 对 pending call 的唯一 running 条件是 `options.streaming === true`（`conversation.ts:246`）。
2. 页面唯一调用 `ConversationView(...)`（`NativeWorkspacePage.ets:7583-7588`）传 `streaming: this.convStreaming`；该值在 `:3164` 来自 `private convStreamingPlain`。
3. `convStreamingPlain = true` 仅出现在 `:3227`（assistant-stream `start`）和 `:3229`（`chunk`）；`:3231` 在 `end` 置 false；`:3214-3220` 在最后事件为 `assistant/message` 或 `turn/end` 时置 false；`:3181-3184` 等 transport end 亦 false。它不是 turn-running 信号。
4. 真实 Host B 的 7 个 `tool/call`（seq23/47/55/72/81/99/108）**紧邻前一条事件均为 `assistant/message`**（如 seq98 `assistant/message` → seq99 `tool/call` → seq100 `job/registered` → seq101 `job/settled` → seq102 `tool/result`）。收到 `assistant/message` 时 `convStreamingPlain=false`；随后 `tool/call` 分支不置 true。因此在 pending 窗口 `streaming=false`（`options.streamingText` 也通常为空；且 pending 状态判断只看 `options.streaming`，连 `streamingText` 都不看）。
5. 独立动态探测：同一 pending call，`buildConversation([call], {streaming:false})` → `state='unknown'`（UI 徽标 `未知`）；只有单元测试直接传 `{streaming:true}` 才 → `running`（`运行中`）。真实页面在该窗口没有传 true 的路径（除“assistant 文本流尚未结束”这一非正常工具执行时点）。
6. 正确的 turn/tool-running 信号其实存在：`NativeWorkspacePage.ets:3828-3829` 已计算 `const running = this.convStreamingPlain || isTurnRunningFromRecords(this.historyRecords); this.composerTurnRunning = running;`；`isTurnRunningFromRecords`（`core/composer/composer.ts:248-268`）遇到 `tool/call`/`tool/result`/assistant/message/open turn 返回 true，遇到 turn/end 返回 false；只读探测在 B 的 seq99 处返回 true。但 `ConversationView` 调用块未传 `composerTurnRunning` 或 `isTurnRunningFromRecords`，`ConversationView` 也没有对应 prop/选项。
7. 作者单测（`tests/unit/conversation.test.ts:260` 起）只调用纯函数 `buildConversation([call], {streaming:true})` 断言 running；未验证 `NativeWorkspacePage` → `ConversationView` → `buildConversation` 的真实 prop 接线；Q-L1 的“仅单测”披露了设备覆盖，但没有披露这一接线缺口。

**影响**：在正常 Host 事件顺序下，用户观察一个正在执行的工具时（`tool/call` 后、`tool/result` 前），工具卡显示 **`未知`** 而不是 **`运行中`**。P2-05 要求“运行/成功/失败/取消/未知分别显示”；P2-05a 范围也把“运行中”作为五态之一。这不是证据不足，而是真实路径上该态实际不可达/误导，属于核心功能缺陷，不是 doc-only。

**修复要求（建议；以作者/lead 实际实现为准）**

- 给 `ConversationView` / `buildConversation` 增加独立的 **真实 turn/tool-running** 输入（例如 `turnRunning` prop/选项），由 `composerTurnRunning` 或 `isTurnRunningFromRecords(this.historyRecords)` 驱动；pending call 的 `running` 应使用该信号，而不是只复用 assistant 文本流 `streaming`。保留 `streaming` 给流式文本尾/加载指示，避免把文本流与工具运行混为一谈。
- 加至少一个接线级验证：纯 `buildConversation(..., {turnRunning:true})` → running（并覆盖旧轮 pending/turn-scoping 行为）；并检查 `NativeWorkspacePage` 实际传参（或页面级测试）；如能用只读/现有设备路径捕获 pending 工具窗口则更佳（可用长耗时工具，避免 Host 写；若时序无法捕获，明确记录设备未覆盖但代码接线已证）。
- 修后需重新构建/安装（新 HAP）、重跑单测与 leak、更新证据/manifest 并重新走 red 复核。**在 MF-1 关闭前，P2-05a 不应判通过/不应收口为此切片通过；也不能计入 P2-05 完成。**

**可接受替代（仅当 lead/用户明确同意缩小交付口径）**：若明确不交付“工具执行中 running”，必须从 P2-05a 范围/UI 文案/README/acceptance 中移除“运行中/五态完整”的声明，并把“未知”写成当前唯一 pending 态；这不能算 P2-05“运行/成功/失败/取消/未知分别显示”的完成，仍需用户确认。按当前任务要求，首选代码修复。

## 04. Q-L 逐项接受

| 项 | 作者披露 | red 判定 |
|---|---|---|
| Q-L1 | 设备只观察既有卡 `完成` + 展开 callId；running/error/canceled/unknown、乱序同名、显式孤儿仅单测；无 Host 写/失败注入 | **接受为覆盖限制**；设备/捕获确如所述；但 running 的纯函数单测未覆盖页面接线，见 MF-1（因此不能把本次“单测通过”当作 running 已交付） |
| Q-L2 | B 7 个 pwsh 是顺序同名，callId 精确配对在 B 上与旧 LIFO 结果一致；乱序收益由合成单测证明；callId 可对照 Host | **接受**；独立基线对比 B 旧字段零差异；7 对精确 id 1:1；out-of-order 合成探测通过 |
| Q-L3 | canceled 依赖既有 `aborted` notice；unknown 依赖 `interrupted`/idle；pending call 早于后续某轮 aborted 会被标 canceled；正常 Host 在 turn/end 前收齐结果；无取消工具动作/重试 | **接受**，同时记 R-L2（不按 turn 作用域；result 晚于 aborted 时 result 优先；新轮 streaming 下旧 pending 可 running）；B 无旧 pending；不据此宣称异常轮全覆盖 |
| Q-L4 | capture 03 参数长，结果区在视口下方未入 capture；未另拍结果区；配对由 Host seq102 + 单测证明 | **接受**；独立 XML/图确认无 `结果`/`错误结果`，但有 `调用 ID`/callId/参数；Host seq99/102 同 id、isError=false；result 文本/映射由独立重建验证 |
| Q-L5 | 无新 Host 快照；复用 P2-04f/host-after.json；无 host-capture.mjs/pairRemote；home 仅 stat 57/57 同；不宣称绝无后台写入 | **接受**；独立核对无新 host-*.json/无 pairing 文件、home-stat 57/57 全等（含 `.credentials.yaml` size/mtime）、无 Host 写路径；只读 HDC 值一致；不声称零写入 |
| Q-L6 | 无 `toolCallId` 的旧/合成条目保留 name/LIFO 兜底；真实 Host 均带 id | **接受**；旧测试/legacy corpus 与基线一致；记 R-L3 边界（无 id 结果会扫所有 pending、无前向配对） |
| Q-L7 | 不做问题单选/多选/文字/跳过、Agent 审批、同类工具摘要合并、耗时/重试/取消工具；P2-05 完整未完成 | **接受**；未把这些写成已完成；P2/P1-05 boxes `[ ]`；不计 P2-05/P2-04 |
| Q-L8 | 1 build/1 install/1 coldstart；1 次 updateTime 变化；无 build 作废/重装；无 Host 写；无 Toggle/凭据内容；无新 pairing | **接受**；HAP、TEMP 日志、只读 bm/aa、home-stat 与 manifest 独立验证；`p205-build1.log` 唯一；捕获均在 HAP 后 |
| Q-L9 | state 单一来源、`toolStateLabel` 映射、`toolCallId?` 兼容、无 red 未决 must-fix（待复核） | `toolStateLabel`/字段/UI 静态与动态验证通过；**但不能接受“无 must-fix”**：MF-1 为未决 must-fix；其余五态规则/键/兼容性成立 |

## 05. low / 保留（非阻塞）

### R-L1（low UX）：状态变化导致展开中的工具卡折叠

- `ConversationRow` 有 `@State expanded: boolean = false`（`ConversationView.ets:299` 附近）；ForEach key 为 `item.key`；tool 行的 key 在 `conversation.ts:263` 追加 `':' + state`，因此 pending→success/error 时 Row 会被重建，展开态重置。用户在 `运行中`/`未知` 展开查看 callId/参数时，结果到达后卡片会收起，callId/结果需再次展开。静态 `完成` 卡 capture 03 不受影响；未设备测试实时折叠。状态 key 变化是刷新必要机制；后续可把展开状态提升到父级（按 callId/base key 记忆）或保持行内子状态不因 state key 重建。非阻断。

### R-L2（low，边界/继承 Q-L3）：状态后处理不按 turn 作用域

- `conversation.ts:241-259` 对每个 pending tool 扫描其后的全部 notice；不绑定当前 turn。旧轮未决 call 遇到后续轮 `aborted` → canceled（作者 Q-L3 明示）；后续 `interrupted` → unknown；若后续轮 `streaming=true` 且旧 pending 无 notice，可能 running。result 晚于 aborted notice 时 result 优先为 success/error（规则按 result 优先，`buildConversation` 未保留 notice 覆盖）。正常 Host 在 turn/end 前收齐结果，B 7 对均收齐；无此边界设备/单测；接受为保留。若修 MF-1 引入 turn-running，建议同时按 turn 限定，避免旧 pending 被新轮标 running。

### R-L3（low/保留）：配对边界与混合 fallback

- 结果早于 call 不前向配对：先 result 成孤儿、后 call 保持 pending/unknown；Host B 所有 7 对均为 assistant/message→tool/call→...→tool/result，无前向；不声称支持乱序 result-first。
- 无 `toolCallId` 的结果仍走旧 name/LIFO，并扫描**全部** pending（包括带显式 id 的现代 call）；如果真实 Host 偶发缺失 message.toolCallId，可能同名误配；这是保留 legacy 的固有权衡（Q-L6）；B 全带 id。
- 重复 callId 的 pending 取 reverse LIFO；Host callId 预期唯一，B 7 个唯一；未单元覆盖重复 id。
- 真实历史中未知 id 的 result speaker 无工具名（`工具结果`），孤儿卡片标题会是 `工具 · 工具结果`；callId/结果/args 空保留，安全，但 UX 可改进为 `未知工具`/显示 callId。
- 这些均不改变 B/既有 legacy 回归与安全边界（不误配 unrelated pending 的核心要求已验证）；如后续扩展 P2-05 可补 Turn/id 边界测试。

### D-1（doc/evidence low）：作者 leak 文本计数 18 vs 19

- `artifacts/native/P2-05a/manifest.txt:13` 写 `author scan 18 text files`；`leak-scan.txt:3` 写 `19`；acceptance §4Y.1 也写 `19`。按作者 `leak-scan.cjs` 实际范围（P2-05a EXT 文本排除 manifest/leak-scan.cjs/leak-scan.txt = 12，加 docs/caps + docs/workspace + 5 feat 文件 = 7）共 **19**。作者 leak 结论 high-risk 0 / baseline 1 不受影响；属 doc-only count 陈旧，建议 lead/作者在收口/终稿重算 manifest 时统一（并重算 leak 19/0/1）。

### D-2（doc hygiene low）：caps §26 无末尾 LF

- `git show ebd1ef3:docs/native-capabilities.md` 末行（§26 最后一句）无 trailing LF；baseline 有 LF。`docs/native-acceptance.md`/`docs/native-workspace.md` 新文本均有 LF；作者 16 文本文件 LF/0 CR。纯换行卫生，可选 lead 收口清（若改 caps 需重算 manifest/leak 计数）。

### 保留项（非 low；均按作者 Q-L/Q-L8 范围）

- 仅一个最终 HAP/build/install/coldstart；不重复/不并发；无失败注入、无 Host 写、无新 Host 快照、无原始 RPC/mux transcript；只读设备 4 捕获仅展示成功态（running/error/canceled/unknown、乱序同名、显式孤儿仅合成单测；其中 running 还受 MF-1 影响）；capture 03 无结果区；capture 03 点按时间未单独记录；无问题/审批/摘要合并/耗时/重试/取消工具；P2-05 完整、P2-04/P1-05 仍 `[ ]`；不默认 native；`.credentials.yaml` 内容未读/未哈希（red 同）；P2-04f/更早证据未动；无 P2-05a 之外的 Host/设备写入。

## 06. 产物与收口提示

- **red-audit 8 文件**（`artifacts/native/P2-05a/red-audit/`）：`review.md`（本文件）、`checks.mjs` / `checks.txt`、`leak-audit.cjs` / `leak-audit.json` / `leak-audit.txt`、`unit-tests-red.txt`（258/258，25 文件）、`tool-callid-focused-red.txt`（21/21）。
- **独立复跑**：全量 258/258、focused 21/21（均 0 fail）；`node artifacts/native/P2-05a/red-audit/checks.mjs`（**121 total / 121 pass / 0 fail / 7 soft**；历史结果见 `checks.txt`）；`node artifacts/native/P2-05a/red-audit/leak-audit.cjs`（pass=true，known-secret 0，high-risk 0/0，newPath 0，截图 0/0，4/4 unique）。
- **当前结论**：**暂不通过（must-fix 1：MF-1 running 接线）**；low R-L1–R-L3/D-1/D-2；Q-L1–Q-L9 按上述接受但 MF-1 未决；仅 P2-05a 切片，不计 P2-05/P2-04 完成，不默认 native。
- **给 lead 的收口提示**：不要按“通过”收口；建议作者先修 MF-1（新 feat + 重建/安装/重测/证据更新），red 再定向复核。若 lead 决定仅 doc 缩小交付口径，必须明确不声称 running/五态完整，并与用户确认；不应由 red 自行改为通过。
- **预期 manifest（若后续仍按 23 author + 8 red 收口）**：作者 23 rows / 24 files + red 8 = **31 rows / 32 files = 23 author + 8 red + manifest**（按实际重算；closure/final 的 closure-check 另加）。当前作者 manifest 仍是 23 rows/24 files；red-audit 未纳入作者 manifest；red 未 commit。
- **本次 red 写集**：上述 8 red 文件 + `docs/native-acceptance.md` red notes（§4Y.2/top/P2 行追加/ledger 行；0 删除）；未改作者 README/manifest/源码/tests/HAP/作者证据/其他 docs；未 commit/build/install/设备写/Host 写。
