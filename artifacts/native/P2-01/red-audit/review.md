# P2-01/02/03 只读前置切片 — 红队独立复核（red-verifier）

- 复核时间：2026-12-18 18:10–18:30 +08（Asia/Shanghai）
- 对象：HEAD `4b067eee9b930dc807d220fece4c42d1aba1172a`（docs 提交）；feat `7c5cb82e629fd11152ad6b50b678094f8d742051`（父 `5ed9357`，9 files +2826/−101）；docs `4b067ee`（26 files +1326/−0）；HAP `434669b8…`/3,016,703 B/18:00:13.526 +08
- 审计者：`red-verifier`（subagent；独立于作者；只写本目录与 `docs/native-acceptance.md`；未 commit）
- **结论：部分通过（有保留，仅只读切片）**。核心只读阅读器 / Markdown / 实时流可演示成立，设备/截图/JSONL/单测事实一致；但发现 **3 项 must-fix**（2 项未披露功能缺陷 + 1 项文档失实）与若干低项/证据保留，需 lead 修/改口径后复核。**P2-01/02/03 完整仍不通过；`docs/native-workspace.md` 六个 P2 框保持 `[ ]`；P2-04 仍只读占位；P0/P1 结论未改；原生仍实验预览、不得默认。**

> 审计边界：未操作手机 UI、未安装 HAP、未发 prompt、未停/启 Host、未触 5557；设备事实来自只读 `hdc` 与作者留存截图/dump；纯函数探针仅覆盖 markdown/conversation；未执行 ArkUI 组件/滚动/剪贴板/网络；未独立注入重连、断线、长会话、FPS、TalkBack；运行时 JSONL 为 18:21:48 只读快照；未做 clean build（仅主仓增量）。

---

## 1. 结论摘要

### 1.1 核心成立（可演示）

- 13 张最终 HAP 截图全部 1320×2232、13 个 sha256 互不相同、逐张人工审阅：列表→阅读器、用户右气泡、助手 Markdown（h2/h3、粗/斜/行内代码/删除线/引用、有序/任务列表、3×3 表格、ts 代码高亮、长用户气泡完整换行）、推理折叠卡（3288/525/220 字等）、`工具 · read 完成`、`已复制代码` toast、思考阶段（`思考过程 生成中 · 449 字` + spinner）、正文阶段（h2/加粗列表/光标）、完成态（CAP 代码块高亮、无生成态/无新内容按钮）。
- 2 份 UI dump 头部 **79 事件 / 用户 8 / 助手 8 / 工具 0 / 隐藏 63**；只读解码隔离 Host JSONL 独立实算 79 events（seq **0..78** 连续）、`extractHistoryView` 79/8/8/hidden 63/entries 22，与 dump 和最终截图一致；3 份 prompt JSON 的 origin/session/seq/SHA 全部自洽（最终 71 baseline + 8 = 79）。
- 独立单测 **91/91**（0 fail/0 skip；design 5/5）；主仓增量 build exit 0（1 s 356 ms、33 tasks、15 executed/18 up-to-date），**build 前后 HAP 字节/mtime 完全一致**；只读设备 `440×744vp/density 3`、目标 `EntryAbility #FOREGROUND`、`updateTime` 18:00:21.956（HAP mtime +8.43 s）、debug 0.1.0。
- 只读/原生边界：阅读器页无 `TextInput`/`session/prompt`/`sendPrompt`，无 WebView/远程 Image；链接仅 `context.openLink(http/https)`（解析器拒绝危险协议）；底部仍只读占位；未引入 dsh-Go Flutter/Dart。
- 独立泄漏扫描：全仓加载 375 个去重已知秘密值 → **0 命中**；P2 scope 新增高风险 0、新增完整用户路径 0；13 截图已知秘密/完整用户路径字节 0 + 逐张人工审阅 0 可见凭据/本机路径；13 截图 byte-distinct 且与 P1 无同字节。作者扫描的 1 个 baseline 命中独立复现为 `docs/native-capabilities.md:230` 的既有 P0-06 脱敏用户根占位（baseline x1/new x0）。

### 1.2 Must-fix（必须修，未关闭）

| ID | 严重级 | 问题 | 证据 |
|---|---|---|---|
| **P2-MUST-01** | 中（功能） | 流式修补 `repairStreamingMarkdown` 对字面 `*`/`**`/反引号做全局奇偶补全且不排除已完成围栏代码：普通 prose `2 * 3` 会让后半段斜体并尾加 `*`；星号 bullet 尾加 `*`；已完成代码块含 `2 * 3`/`SELECT *`/`INT *p`/`2 ** 3`/`**kwargs`/单反引号时，后续正文被追加 `*`/`**`/`***`/反引号。最终非流式解析正确，所选截图 prompt 无字面星号故未触发；11 项 markdown 测试无此用例。 | `behavior-probes.txt` PROBE 1–3；`consistency-checks.txt` `[finding-repro]`；`markdown.ts:407–433` |
| **P2-MUST-02** | 中（功能+证据/声明） | `session/follow` 快照在 `flushConversationNow` 把 79 事件（seq 0..78）全并入 `historyRecords`，却不重算 `historyHasMore/historyPages/footer`：18:05:27 dump **79 事件/第 1 页** 同时显示「加载更早消息」+「还有更早的消息未加载…」；点击后 `planOlderPage` 因 `records[0].seq=0` 返回 null，`loadOlderHistory` 仅置 `hasMore=false` 并 return（**无请求/无新事件/无 tick**），18:05:59 dump 仍 79/第 1 页，按钮消失、无 error。README:69 却把「不被旧页加载拉走/旧页加载不抢锚点」列在最终 HAP 实测；README:94–95 已说无更早页/真正前插未设备测，**内部矛盾**。另 hidden-only 旧页或 hidden live 事件会经 `onTick` `appended` 误置 `hasNew=true`（无新可见内容也出现新内容按钮）。 | `ui/final-heading-quote.txt`、`ui/older-click.txt`；`runtime-session-facts.txt`；`NativeWorkspacePage.ets:805–816,1024–1029`；`ConversationView.ets:71–88`；`README:69/94/95` |
| **P2-MUST-03** | 低-中（文档失实；已知近似） | README:8/32/48、`docs/native-capabilities.md:315`、`docs/native-workspace.md:117` 宣称工具调用/结果按**名称和 callId 配对**；实际 `conversation.ts:153–177` 只按 speaker 名称从待配对列表末尾 LIFO 取最近同名，`HistoryEntry` 的 tool-result 无 callId（`history.ts:521–550` 仅用 callId 反查 speaker 名）。PROBE 6：同名结果按**调用顺序**到达 → A 拿到 B 的结果、B 拿到 A 的结果；反序才与 LIFO 近似一致。README:52/capabilities:321 已披露同名近似、单测名 `pair by name` → 文档自相矛盾。 | `behavior-probes.txt` PROBE 6；`conversation.ts:142–177`；`tests/unit/conversation.test.ts:63`；五处文案见 §1.3 |

### 1.3 失实声明位置（P2-MUST-03）

| 文件 | 行 | 文案要点 | 实际 |
|---|---|---|---|
| [P2-01 README](../README.md) | 8 | 「工具调用/结果按名称/callId 折叠配对」 | 仅名称 LIFO |
| 同上 | 32 | 「工具名/callId 配对」 | 仅名称 LIFO |
| 同上 | 48 | 「优先用 speaker 名称与 tool/call 的 callId」 | 仅 speaker 名称；result 无 callId |
| [native-capabilities.md](../../../../docs/native-capabilities.md) | 315 | 「按名称/callId 配对」 | 仅名称 LIFO |
| [native-workspace.md](../../../../docs/native-workspace.md) | 117 | 「工具按名称/callId 配对」 | 仅名称 LIFO |

同行已披露：README:52、capabilities:321（「同名并发仅最近未配对同名近似」）；所以这是**口径统一 + 已知限制**问题，不是要求本切片现在实现完整 callId 配对；若实现，应先传 result 的 `toolCallId` 再按 callId 精确匹配、LIFO 作 fallback，并加调用序/反序/缺 callId/孤儿/跨轮测试。

### 1.4 低项/保留（不阻断核心演示；OPEN-52）

1. **L01 代码折叠**：`MarkdownView.ets:96–105,227–235` — 流式时所有 >14 行代码块 `displayedCode` 恒全显且标签为「收起」，点击只改 `codeExpanded`、视觉不变；非流式完后才真正折叠。`>14 行` 设备未测（README 已披露），但流式态「收起」为未披露逻辑缺陷。
2. **L02 表头链接**：`MarkdownView.ets:341–357` 表格 header 的 Span 无 `onClick`；数据行（:365–382）有。表头链接不可点。
3. **L03 hidden-only 有新内容**：归入 P2-MUST-02；旧页只含 hidden 事件（P0-04 S_TOOL 第 2 页即此形态）或 live hidden 事件可使 `onTick` `appended=true` 并在上翻时亮「有新内容 · 回到底部」。
4. **L04 尾去重仅末项**：`conversation.ts:224–266`；PROBE 8：entries 为 assistant(final)→notice 时，相同 `streamingText` 会再追加一行 assistant；页面在 assistant/message、turn/end 时清尾（`NativeWorkspacePage:869–875`）遮蔽 live 流程，但纯模型声明/测试未覆盖。
5. **L05 spanKey 复用风险（未设备证）**：`MarkdownView.ets:18–21` 的 `spanKey` 不含 href/image/文本；流式链接 label 先到、href 后变时 key 可不变（ForEach 复用是否刷新 onClick 未仪器验证）。建议把 href/image/文本哈希纳入 key 并设备测一次链接；`codeTokens` key 亦仅 `${index}-${text.length}`。
6. **L06 无留存证据的声明**：README:92 引用的「当次 dump（新消息 top 7178、按钮 id:264 top 1835）」及「点击后回底」不在 `ui/`（仅 2 份 dump）；README:87「工具展开参数/结果」的 `16-tool-expanded.jpeg` 已删，final-07 仅折叠态——最终 HAP 展开渲染只能采信作者文字/P0-04 旧观察。删除 16/17/18 无法审阅（作者称因本机路径删除，卫生方向正确）。建议恢复脱敏 dump/截图或改口径为「未留存、作者文字」。
7. **L07 证据完整性**：P2-01 **无 `manifest.txt`**；README 未逐一列出 `final-04-conversation-up2.jpeg`、`ui/final-heading-quote.txt`（仅通配 `final-01..08`/`ui/*`）；无截图 sha 清单；8 次 prompt 仅保留 3 个 JSON（README 已声明），其余 5 次仅截图/计数级。
8. **L08 旧注释**：`MarkdownView.ets:57–60` 仍说「taps copy the URL (opening an external browser is deferred)」，实际 `tapLink` 调 `context.openLink`（失败才复制，:142–153）。
9. **L09 绝对措辞**：capabilities:317 / README:110「自动跟随全程未误报」只有 final3-02/03/06 等快照点、无连续 scroll 事件日志；源码修复（onWillScroll 区分 SCROLLER、onScrollStop/isAtEnd）已审，建议写「所保留快照未见误报，未全程仪器采样」。
10. **L10 字数措辞**：README:79/§1 称 CAP/BASE「700 字回答」，实际保留答案 1388 字符（prompt 要求约 700 字，Markdown+代码扩展）；宜写「响应约 1,388 字符（prompt 约 700 字）」。

---

## 2. 独立事实与核验方法

### 2.1 提交 / diff

- HEAD `4b067ee`；feat `7c5cb82` 父 `5ed9357`，docs `4b067ee` 父 feat。
- feat numstat：9 files +2826/−101 — `ConversationView.ets` 544、`MarkdownView.ets` 428、`markdown.ts` 815、`conversation.ts` 327、`stream.ts` +24/−4、`NativeWorkspacePage.ets` +343/−97、`conversation.test.ts` 184、`markdown.test.ts` 153、`stream.test.ts` +8；未改 `history.ts`（P0-04 既有）与 P0/P1 测试结论；docs 26 files +1326（13 张 jpeg + README + build/hap/unit/leak/ui/prompts + 2 docs）。
- 复核时工作树仅 `M docs/native-acceptance.md` + `?? artifacts/native/P2-01/red-audit/`；未改作者代码/README/证据；`docs/native-workspace.md` P2-01..06 六框仍 `[ ]`、无 `[x]`；`docs/native-acceptance.md` 在 feat/docs 提交中无 diff（red 回填前）。
- P0/P1 历史结论未改（P0-05 通过（有保留）、P1-02 部分通过（有保留）等仍在）；P2 未标通过。

### 2.2 HAP / 构建 / 测试 / 设备

- HAP：`app/entry/build/default/outputs/default/entry-default-unsigned.hap`；重算 sha `434669b8545336db6b0f919acaa0c6e6fb7f45c1fa1e5f5e496d3b0eae7d1792`、3,016,703 B、mtime 2026-12-18 18:00:13.526 +08；与 hap-facts/README/build.txt 一致。
- 独立 build：`Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned` exit 0；`BUILD SUCCESSFUL in 1 s 356 ms`；33 tasks / 15 executed / 18 up-to-date；before=after（字节/mtime）；作者 final 构建为 `7 s 635 ms`（18:00）。
- 独立单测 `node --test tests/unit/*.test.ts` → tests 91 / pass 91 / fail 0 / skipped 0（0.25 s wall，Node 内部 duration 185 ms）；design → 5/5。作者 `unit-tests.txt` 为 91/91/0。新增 20 测 = markdown 11 + conversation 9；stream 仅 +2 断言/+1 场景；无 UI/ArkUI 自动测试。
- 作者 `build.txt:35–54` 警告与 README:25 基本一致：MarkdownView:126 may-throw（toast）、:146 getContext deprecated、ConversationView:284 may-throw、既有 animateTo、Index getContext deprecated；无错误。red 增量 build 未重编译故未重发警告（build-check.txt 仅 no signingConfig 警告）。
- 只读设备（`red-audit/device-facts.txt`，18:12）：`hdc list targets` 仅 `127.0.0.1:5555`；DisplayManager `VirtualWidth 440 / VirtualHeight 744 / Density 3`；`aa dump -l` 目标 `EntryAbility` `#FOREGROUND`；`bm dump` versionName 0.1.0、debug true、appProvisionType debug、appSignType none；`updateTime=1797588021956` → 2026-12-18 18:00:21.956 +08（HAP mtime 后 8.43 s）；firstInstallTime 12-17 17:55:48.643、installTime 16:29:44.917；设备时钟 18:12:11 +0800。未执行 `uiautomator dump`/点击/输入/安装/Host 操作。
- 只读运行时 JSONL（`runtime-session-facts.txt`，18:21:48）：只读解码 `%TEMP%` 隔离 Host（未打印 cwd 键/路径/凭据）：29 zstd frames、80 lines（1 header+79 events，seq 0..78 contiguous）；类型计数 `user/message 13 / assistant/message 8 / reasoning 6（块）` 等；`extractHistoryView` → events 79 / user 8 / assistant 8 / reasoning 6 / toolCalls 0 / toolResults 0 / hiddenEvents 63，entries 22（first visible seq 9、last 76）；`planOlderPage(78, records, true, 6)` → null（`records[0].seq=0`，`history.ts:313–315`）。此快照只读；若 Host 会话后续变化会过时。

### 2.3 提示词、截图、dump

- 3 个 prompt JSON（`prompts/`）全部复算：origin `http://2.0.1.2:3092`、目标 session、completed、error null、timedOut false、textLength/textSha256、assistantTextJoinedSha256、assistantMessages 1 条、newEventCount 与 seq range 连续/数量一致、baselineCursor+1=range[0]、baselineEventCount=baselineCursor+1、最终 cursor=range[1]。
  - rich：text 205、answer **725** 字符（SHA 自洽），user seq 26/assistant 27，baseline 22→新 22..29；README 称 725 字 ✅。
  - scroll：text 16、answer **11** 字符 `滚动位置保持自检通过。`，user 58/assistant 59，baseline 54→新 54..61 → 62 事件（对 final-05 的 62/6/6）✅。
  - stream3：text 94、answer **1388** 字符（不是「700 字」；prompt 要 ~700 字；L10），user 75/assistant 76，baseline 71→新 71..78 → **79**（final3-02/03 时 76/8/7，final-06 时 79/8/8）✅。
  - 8 次真实 prompt 仅保留 3 个 JSON（README 已声明）；其余 5 次只有截图/计数，不能逐轮复算。
- 13 张 jpeg：全部 1320×2232；13 个 sha256 互不相同；与 P1-01/P1-02 截图也无同字节（duplicate groups 0）；逐张目视记录见 §1.1 / `consistency-checks.txt`；时间栏 06:00–06:05 与 18:00–18:05 采集一致；无可见 owner URL/cookie/真实用户路径；可见 `%TEMP%\dsh-p0-test\native-p04\a\same-name`、session UUID、Host `2.0.1.2:3092`、P0 夹具 nonce `alpha-nonce-7f3a`、P0 工具会话 session-95f8…（与 P0-04 工具会话一致）。
- Dump：`ui/final-heading-quote.txt` Generated **2026-12-18 18:05:27**，79/8/8/0/63、第 1 页、`加载更早消息` + `还有更早的消息未加载（已加载 79 条事件；第 1 页）。`；`ui/older-click.txt` Generated **2026-12-18 18:05:59**，同 79/8/8/0/63、第 1 页、无 `加载更早消息` 文本、无 error/空页/重叠错误、footer `已到最早：共 1 页、79 条事件（隐藏 63 条控制/上下文事件）。`。两份 dump 均含 h2/h3/思考过程/复制 Markdown 等节点；old-click 无第 2 页。
- 其他作者证据：`hap-facts.txt`、`build.txt`、`unit-tests.txt`、`leak-scan.cjs/.txt` 与 README 表一致；`ui/final-heading-quote.txt` 与 `ui/older-click.txt` 之外**没有**留存滚动点击 dump（README:92 坐标无法复核）。

### 2.4 源码审计要点（详见 §3–§4 的 finding）

- 只读：`NativeWorkspacePage.ets` 无 `TextInput`/`session/prompt`/`sendPrompt`；`session/follow` 请求 `{address:{kind:'session',sessionId}, activate:true, assistantStream:true}`（无 maxMessages）；`aboutToDisappear`/`showScreen`/`backToList`/鉴权失败均 stopConversationFollow（清 timer+dispose）；`45ms` 常量与 snapshot/error/end/close 立即 flush；无自动重连（仅 lost/error 重连按钮，未注入）。
- `conversation.ts`：行模型/同 seq 合并/孤儿/错误/未知/未来 kind→notice；`toolCount` 为卡片数；工具配对按名称 LIFO（MUST-03）；流式 reasoning 独立；live merge 按 seq（live copy wins，稳定排序）；尾去重只查末项（L04）。
- `markdown.ts`：块解析（heading/paragraph/hr/fence/quote/list/table）；GFM 简化（delimiter 至少 `--`、表格行含 `|`、列表分组按 ordered 类型断组、引用/列表嵌套简化）；行内安全（http/https only，≤2048，HTML 文本、图片占位 `图片：alt`）；`repairStreamingMarkdown` 缺陷见 MUST-01；`highlightCode` 轻量 lexer；代码块/表格/列表的 key 与 ForEach。
- `MarkdownView.ets`：原生 Text/Span/Scroll；无 WebView/Image 远端加载；链接 `context.openLink`（catch→复制）；复制 toast；代码/表格横滚；>14 折叠逻辑在流式态失效（L01）；表头链接无 onClick（L02）；spanKey 风险（L05）；注释过时（L08）。
- `ConversationView.ets`：用户 86% max width 长气泡；助手 Markdown；reasoning/tool 折叠；复制按钮；`onWillScroll` 区分 SCROLLER/用户；`onScrollStop`/isAtEnd；`jumpToBottom`；`onTick` olderPrepended/appended（hidden-only 边界 L03）；旧页按钮 44vp、小文字按钮约 25–40vp（README 已披露）。
- `stream.ts`：新增 `streamedReasoning`；`start` 清 streamedText/streamedReasoning/assistantOutcome；snapshot 清两尾；reasoning-delta 分离；P0 旧单测 8/8 仍过；**对 P0 视角**：`SessionRunView`/`StreamProbeView` 仍显示 `streamedText` 的尾部诊断；streamedText 不再含 reasoning，属有意修正，旧测通过；P0 既有结论未改。
- 没有新增网络/凭据代码；`openLink` 只在链接点击；`prompt.mjs` 仅复现说明，未由 red 执行。

---

## 3. Must-fix 详述

### P2-MUST-01 — 流式修补对字面星号/围栏代码误加尾标记（中，功能，未披露）

**代码**（[`markdown.ts:407–433`](../../../../app/entry/src/main/ets/core/markdown/markdown.ts#L407-L433)）：

```ts
export function repairStreamingMarkdown(text: string): string {
  if (text.length === 0 || hasUnclosedFence(text)) return text;
  let out = text;
  if (/\[[^\]\n]*\]\([^\s)]*$/.test(out) && ...) out += ')';
  const withoutCode: string = out.replace(/`+[^`\n]*`+/g, '');  // only inline code
  if (countOccurrences(out, '`') % 2 === 1) out += '`';
  for (const marker of ['**', '__', '~~']) {
    if (countOccurrences(withoutCode, marker) % 2 === 1 && ...) out += marker;
  }
  const singleStar = withoutCode.replace(/\*\*/g, '');
  if (countOccurrences(singleStar, '*') % 2 === 1) out += '*';
  return out;
}
```

- `withoutCode` 只移除单行行内反引号 span，**不移除已完成围栏代码**；`hasUnclosedFence` 只在围栏未闭合时早退，不能保护「已完成代码块 + 后续流式正文」。
- 任何奇数个字面 `*`（或 `**`、`~~`、单反引号）都会让函数在全文末尾追加闭合标记；解析器随后把追加的 `*` 当强调起始/闭合 → 错误斜体或原始尾标记。

**可重跑证据**（[`behavior-probes.txt`](behavior-probes.txt) PROBE 1–3，`node --experimental-strip-types red-audit/behavior-probes.mjs`）：

| 输入（streaming=true） | 实际输出（节选） |
|---|---|
| `计算 2 * 3 的结果。` | 文本尾追加 `*`；span `" 3 的结果。"` italic=true，前半 `计算 2 ` 正常 |
| `价格是 $5 * 2 = $10，继续说明` | 后半 `" 2 = $10，继续说明"` italic=true，尾 `*` |
| `* 第一项\n` | 列表项文本 `第一项\n*`（尾 `*` 原始显示） |
| ```` ```js\nconst x = 2 * 3;\n```\n\n接下来说明 ```` | 代码块正确；后段 `接下来说明*` 原始显示 |
| ```` ```sql\nSELECT * FROM t;\n```\n\n继续 ```` | 后段 `继续*` |
| ```` ```py\ndef f(*args, **kwargs):\n  pass\n```\n\n继续 ```` | 后段 `继续***` |
| ```` ```js\nconst x = 2 ** 3;\n```\n\n已完成段落 ```` | 后段 `已完成段落**` |
| ```` ```md\nUse **bold\n```\n\n继续 ```` | 后段 `继续**` |
| ```` ```js\nconst s = "a`b";\n```\n\n继续 ```` | 后段 ``继续` `` |
| 对照：未闭合围栏 ```` ```js\n... ```` | 早退不改写，正确保持代码到 EOF（PROBE 4） |
| 对照：非流式最终解析 | `接下来说明` 无尾 `*`（PROBE 10） |
| 对照：成对强调 `**粗体** 和 *斜体*` | 不改变（PROBE 5） |

**为什么截图未暴露**：保留 3 个答案只使用成对强调（rich 6 个 `*`、stream3 24 个 `*` 均为成对 `**…**`/`*…*`），没有字面不配对星号/围栏内单 `*`；rich 60 个前缀、stream3 106 个前缀触发 repair 都是正常的「闭合当前未闭合强调」；所以 final-16/14/06 等完成态与现有截图不受影响。单元测试只有 `**粗体`、`*斜体`、`~~`、`` ` ``、半截 link 等，无字面星号/已完成围栏后正文用例。

**影响**：流式期间短暂显示原始标记/错误斜体/加粗；完成后解析正确；不丢数据/不涉及安全。但属于本切片「流式尾修补」核心声明里的真实缺陷，且 README §5 未披露。

**最小修法**：
1. 在计数/修补前剥离围栏代码块（含 `~~~`、未闭合对照）与行内代码；或仅对尾部短窗口做未闭合检测，不对全文做奇偶补全。
2. 裸 `*` 不应因出现一次就被补全；至少要求标记位于行首/空白前且尾部未闭合的强调起点；`2 * 3`、`* 列表项`、`SELECT *` 等应保持字面。
3. 增加测试：上述对照至少 6 例（prose `2 * 3`、星号 bullet、`2 ** 3`、`SELECT *`、`**kwargs`、围栏内反引号）+ 未闭合围栏 + 成对强调 + 半截 link 回归。
4. 在最终 HAP 上用一条「已完成代码块（含 `2 * 3` 或 `SELECT *`）+ 后续正文」的真实流复测，或明确披露未验证。

**验收**：流式态不再添加多余尾标记/错误斜体；91 测仍过并新增用例；完成态解析保持正确。

### P2-MUST-02 — follow 快照合并后旧页状态陈旧 + 旧页 no-op + 声明失实（中，功能+证据，未披露）

**事实链**：

1. `HISTORY_PAGE_SIZE = 6`（`NativeWorkspacePage.ets:68`）；首屏 `session/events` 请求 `maxMessages: 6`（:977）；加载成功后 `startConversationFollow(sessionId)`（:1006）。
2. follow 请求 `session/follow` 只有 `address/activate/assistantStream`，**无 `maxMessages`**（:700）；snapshot 的 `records` 经 reducer 成为 `convFollow.records`。
3. `flushConversationNow()`（:797–822）：
   ```ts
   this.convMerged* = ...
   const merged = mergeConversationRecords(this.historyRecords, records);
   this.historyRecords = merged;
   this.applyHistoryView(extractHistoryView(merged));
   ```
   **不更新** `historyHasMore`、`historyPages`、`historyElapsedMs`；`historyEventCount` 只从 view counts 重算（=79）。
4. 运行时 JSONL 独立证明会话共 79 事件 seq **0..78**（所以合并后 `historyRecords` 已包含全部历史；首屏 6 条消息的 cut 不会再构成更早页）。
5. 18:05:27 dump：79 事件、第 1 页，**仍显示「加载更早消息」+「还有更早的消息未加载（已加载 79 条事件；第 1 页）」**。
6. 18:05:59 点击后：`planOlderPage(historyThroughSeq, historyRecords, true, 6)` 在 `minSeq<=0` 时返回 null（`history.ts:313–315`）；`loadOlderHistory` 的 `if (request === null) { this.historyHasMore = false; return; }`（:1024–1029）**不发请求/不新增/不 `convTick++`**（`convTick` 仅 flush :821 与 older merge :1086 两处）；dump：同 79/8/8/63、第 1 页、无按钮、footer「已到最早：共 1 页、79 条事件…」，无 error/空页/重叠错误、无第 2 页。
7. 所以：`ui/older-click.txt` 不是旧页成功前插证据，也不是「旧页加载不抢锚点」证据——根本没有发生前插/decrease/`convTick`；`README:69` 将「不被旧页加载拉走/旧页加载不抢锚点」列入「自动跟随（最终 HAP 实测）」与 `README:94–95` 「无更早页/真正 older 页前插未设备实测」矛盾；`capabilities:317`「在单页夹具上安全到最早」未说明全部已载入、按钮是陈旧状态、点击静默 no-op。
8. 次生边界：`onTick`（`ConversationView:71–88`）仅从 entries 数量/首 seq 推导原因；若旧页只含 hidden 事件（P0-04 S_TOOL 第 2 页即「只有被隐藏的早期控制/上下文事件 → 可见气泡不变」），`loadOlderHistory` 仍 `convTick++`（:1086），`entries.length` 不变、`first` 不变 → `olderPrepended=false`、`appended=true`、`wasAtBottom` 通常 false → `hasNew=true`（无新可见内容却出现「有新内容 · 回到底部」）；live 的 hidden 事件（step/start 等）同路径也可提前置 hasNew。

**影响**：① 单页会话上出现虚假「还有更早」和可点按钮，点击静默消失（UX/状态一致性）；② 真正多页会话（若 follow 快照非全量/或旧页含 hidden）未验证：旧页请求、前插偏移、页数、footer、锚点均无证据；③ README/§9 关于旧页自动跟随的声明过度；④ hidden-only 旧页误报有新内容。

**最小修法**：
- `flushConversationNow` 合并后按合并的 `historyRecords` + 固定 `historyThroughSeq` 重算 `historyHasMore`（`planOlderPage(...) !== null`）；若 `minSeq<=0` 或窗口已覆盖到 0 → 设 false，footer 显示「共 1 页、79 条事件…」/「已到最早」，而不是「还有更早…」。
- 若不希望 follow 快照改变 P0 分页窗口语义，则不要直接把 snapshot 旧记录并入 `historyRecords` 受分页管理；单独维护 live overlay 并把 `historyHasMore` 保持首屏语义。两种方案选一并测试。
- 给 `loadOlderHistory`/`onTick` 传入明确 reason（`older-load`、`live-hidden`、`older-prepended`），或在页/组件间保留 oldest/visible 统计，避免用 entries.length 推断；确保 hidden-only 旧页不 `hasNew`、不滚动、不误报。
- 设备验证一个真正多页夹具（如 P0-04 S_MULTI 46 事件，或给目标会话另建含 hidden-only 页的夹具）：记录点击前后页数/事件数/首可见键/滚动偏移/是否出现新内容按钮；若本切片不做，README/§9 明确「旧页成功前插/旧页不抢锚点未验证，本夹具点击为 no-op」。
- 修 README:69/94–95 与 capabilities:317/321 的措辞；不要同时声称「最终 HAP 实测旧页不抢锚点」与「真正前插未设备实测」。

**验收**：单页 79 事件时头部/footer/按钮一致且无假可点入口；真多页（含 hidden-only）设备证据显示请求/前插/页数/锚点/无误报；README/§9 与证据相符。

### P2-MUST-03 — callId 配对声明失实 + 名称 LIFO 已知限制（低-中，文档；须统一口径）

- **代码**（[`conversation.ts:142–177`](../../../../app/entry/src/main/ets/core/protocol/conversation.ts#L142-L177)）：`tool-call` 建卡并存 `callId: entry.detail`、`pendingTools.push(index)`；`tool-result` 解析 `name = stripPrefix(speaker, '工具结果 · ')`，从 `pendingTools` 末尾向前找 `candidate.tool.name === name` 的最近未配对项（`name.length===0` 还作任意回退，但 `history.ts` 的 speaker 为 `工具结果` 时 `name` 实际为 `工具结果` 而非空，故正常输入不触发）。**从未使用 `ConversationTool.callId` 配对**，也无其他 callId 字段在 result 上。
- **证据**：`behavior-probes.txt` PROBE 6：two `read` calls (call_A path a, call_B path b) + results arriving call-order A then B → items: `call_A → result-for-B`, `call_B → result-for-A`（互换）；reverse order B then A → 正确（LIFO 巧合匹配）。PROBE 7 正对照：speaker `工具结果`（无名称）在 pending read 后 → 独立孤儿卡、不误配（符合 README）。`tests/unit/conversation.test.ts:63` 测试名 `multiple tools pair by name`，且用不同名称 read/pwsh，本就不验证 callId。
- **文档失实五处**：见 §1.3；同时 README:52/capabilities:321 已披露同名近似、workspace:117 也说「按名称/callId 配对」。建议：
  1. 若实现：给 `HistoryEntry`/`ConversationTool` 加 `resultCallId`（从 `tool/result` 的 `message.toolCallId` 带下，或直接从 record 取），配对先按 callId 精确匹配，LIFO 仅 fallback；新增「调用序/反序/缺 callId/孤儿/跨轮」测试。
  2. 若本切片不改代码：README:8/32/48、capabilities:315、workspace:117 全部改为「按 speaker 工具名近似（LIFO），callId 不参与 result 配对；同名并发精确配对未实现」，与 README:52/§6、单测名一致。
- **验收**：五处口径统一；若实现，PROBE 6 两序结果均正确；若只改文档，列入 P2-01 完整项并由 lead 确认接受。

---

## 4. 其他核对/误报排除（审计轨迹）

- **工具计数 2**：`applyHistoryView` 用 `counts.toolCalls + counts.toolResults`（`NativeWorkspacePage.ets:927`）；final-07 头部「工具 2」= 1 call + 1 result；`ConversationModel.toolCount` 为合并后的卡片数 1（测试用），并不驱动头部。README:87 的说明成立；建议指明「头部工具数」以免与 model.toolCount 混淆。
- **流式开始清尾**：`stream.ts` `start` 清 `streamedText/streamedReasoning/assistantOutcome`；snapshot 清两尾；`handleConversationFrame` 在 assistant/message / turn/end 清尾并立即 flush；P0 旧 stream 8/8 测试通过；`SessionRunView/StreamProbeView` 的 `streamedText` 诊断不含 reasoning（有意分流），P0 结论不变。
- **snapshot/live**：`applyFollowValue` snapshot 替换 records；live event 追加；`mergeConversationRecords` 按 seq 去重 live copy wins、排序、输入不 mutate（单测）；页面仅当 follow session 与 history session 相同才合并（:805）。
- **安全**：`sanitizeHref` 仅 `^https?://[^\s]+$`、≤2048；`javascript/file/data` 被拒（单测）；HTML 永不执行（Span 文本，单测）；图片只显示 `图片：alt` 并可点 link（不加载远端）；`openLink` 失败 fallback 复制；无远程图片/JS/WebView。`spanKey` 复用风险见 L05（非已证实缺陷）。
- **只读边界**：页面无 `TextInput`/`session/prompt`；底部占位文案在 final-02/03/04/05/06/07/08/15/16 与 dump 可见；`prompt.mjs` 未由 red 执行；P2-04 未开始（README/§9/workspace 仍只读）。
- **P0/P1 回归**：91/91 包括 P0/P1 旧 71 + 新 20；feat 不改 history.ts/P0 测试用例；仅 `stream.ts` 共享修复（P1 先例）且 stream 8/8；未见 P0/P1 结论受影响。
- **不采信/不误报**：`fix` 之前 P2 无专项基线；LEDGER P2 轨道以本审计为准；README/§9 的「red 复验待做」均保持；未把作者自测写成 red 实测；截图只作快照证据，不等同于连续日志/FPS/点击动作证明（L06/L09）。
- **未复现为缺陷**：`planOlderPage` 的 null 归类（正常兜底，但触发陈旧 UI 是 MUST-02）；`stripPrefix` 空名回退未在真实 history.ts speaker 触发（PROBE 7 正对照）；`mergeConversationRecords` 无 mutation；`unknown/future` 映射 notice 与测试一致；工具孤儿卡测试/行为一致（前提是名称/无 pending）；HTML/链接安全单测通过；`start` 清尾单测通过。

---

## 5. 泄漏与证据卫生

扫描器：[`leak-audit-p2.cjs`](leak-audit-p2.cjs) → [`leak-audit-p2.txt`](leak-audit-p2.txt) / [`leak-audit-p2.json`](leak-audit-p2.json)（只写本目录；值从不打印/写入）。扫描时点：2026-12-18 18:29 +08；最终重跑数字见 `.txt`（本节数字为复扫终值；docs/review 写入后再跑一次）。

- 全仓文本：**1111** 文件（excl `.git`/node_modules/oh_modules/entry-build/.hvigor；含 P0/P1 与 red-audit）→ 加载 **375** 去重已知秘密值（owner-token 3、credential-secret 9、cookie-fingerprint-key 179、deviceId 177、generic 2、anonymous-user-id 3、p07 node cookie 1、temp token 候选 1）→ **0 命中**。来源含 `%TEMP%` 隔离 runtime 的 owner-url/凭据/指纹、用户 `.dsh/.credentials.yaml`、p07 cookie 文件、P1/P2 临时 query/cookie 候选、环境变量；只报告计数/类别，值不输出。
- P2 scope 文本：**50** 文件（P2-01 全部文本 + red-audit + `5ed9357` 基线以来变更文件）；**新高风险 0**（baseline high-risk 0）；**新完整用户路径 0**；唯一 generic Windows 用户根路径 baseline = `docs/native-capabilities.md:230` 的 P0-06 既有**脱敏**占位（x1，baseline x1/new x0，不含真实用户名）；P2-01 目录与新增行 0 处；既有 `docs/native-acceptance.md` baseline 的 P0/P1 历史路径行 x21 全部 baseline、new 0（本审计未复制其字面值，也不把它们计为 P2 新泄漏）。作者 `leak-scan.txt` 的 1 个 baseline 独立复现一致。
- 13 张 P2 截图：已知秘密 UTF-8/UTF-16LE 字节命中 **0**；完整用户路径字节命中 **0**；逐张人工审阅：无 owner URL/cookie/配对码/本机用户路径；可见 `%TEMP%\dsh-p0-test\native-p04\a\same-name`、session UUID、Host `2.0.1.2:3092`、P0 夹具 `alpha-nonce-7f3a`、P0 工具会话 session-95f8…（P0 既有）；无其他会话数据/项目源码。
- 去重：13 张 P2 截图 sha256 全互异；与 P1-01/P1-02 截图无同字节（duplicate groups 0）；已删 16/17/18 及 `final-17-older-click.jpeg`/`final-16-static-up.jpeg` 不在工作树/提交树。
- 未加载/未打印：red 扫描器不输出任何秘密值或路径字面量；`runtime-session-facts.txt` 未打印 cwd 键/路径/凭据；review/台账未新增真实用户路径/凭据。
- 证据保留：删除的 16/17/18 与早期迭代截图不可审（仅作者声明，方向符合卫生）；README:92 坐标/点击回底、README:87 展开工具无留存证据（L06）；无 manifest（L07）；3/8 prompt JSON（README 已声明）；浅色/宽折叠/字号/TalkBack、链接打开、剪贴板回读、>14 行折叠、表格横滚终点、断线重连注入未实测（README/§9 已披露；red 不写成已测）。
- 元审计：作者 `leak-scan.cjs` 20 文本、按设计不加载运行时秘密值（自己的输出已说明），不能替代实时凭据扫描；red 以 375 值全仓 + 截图字节 + 人工审阅补强，结论 `pass:true`。

---

## 6. 自测声明核对清单（逐项）

| # | 声明（README/§9） | red 核对 | 结论 |
|---|---|---|---|
| 1 | 最终 HAP sha/size/mtime | 重算一致；build 前后一致；设备 updateTime 8.43s 后 | ✅ |
| 2 | 91 pass/0 fail、design 5/5、20 新测 | 独立跑一致；11+9 新测；stream +2 断言/+1 场景 | ✅ |
| 3 | 构建成功、新增警告仅 getContext/may-throw/animateTo | author build.txt 核实；无错误；增量 build 不重发警告 | ✅（范围说明） |
| 4 | 440×744vp 深色、dsh_remote_api26、最终 HAP 18:00 安装 | 只读 440/744/density3、目标前台、updateTime 18:00:21.956；深色目视；`aa dump` 无法取 HAP 安装内容哈希，但 updateTime 与最终 HAP 时序一致 | ✅（未做设备 HAP 哈希比对） |
| 5 | 22 会话列表、首项「对话阅读器就绪」 | final-01 目视 22 会话/标题/更新 17:58/18:00 刷新；运行时 JSONL 标题=对话阅读器就绪（不打印全部） | ✅ |
| 6 | 用户右气泡、助手 Markdown、长用户气泡 86% 换行 | final-15 完整换行不出屏；final-14/16 等 Markdown；代码 `constraintSize({maxWidth:'86%'})` | ✅ |
| 7 | h2/h3、粗/斜/删除线/行内代码、引用、有序/任务、3×3 表格、ts 高亮、分隔线 | final-16（h2/h3/粗斜/行内/删除线/引用开头）；final-14（任务/3×3/ts）；final-03/06（代码高亮）；markdown 11 测；**分隔线/链接/引用完整块在留存截图未全见** | ✅（部分仅单测/非截图全项） |
| 8 | 工具卡 read 完成、配对为 1 卡、头部工具 2 = 1 call+1 result | final-07 目视；`applyHistoryView` 公式核；`conversation.toolCount=1` 是卡片数；**callId 声明失实**；展开参数/结果无留存证据 | ⚠️ 部分（MUST-03/L06） |
| 9 | 复制 toast「已复制代码」；消息复制未回读剪贴板 | final-08 目视 toast；`copyText` 成功后才 toast；未回读剪贴板/消息复制未截图 | ✅ toast；内容未验（已披露） |
| 10 | 思考阶段 449 字 + spinner；正文 h2/加粗列表/光标；完成高亮代码/无生成态 | final3-02/03/final-06 目视；prompt JSON len=1388、seq 76→79；stream 分流测试 | ✅ 流式快照 |
| 11 | 自动跟随全程未误报；上翻不被拉走；新内容按钮；点击回底 | final-04→05 位置保持+按钮；onWillScroll 代码；**坐标/点击回底无留存 dump**；**旧页声明矛盾**；「全程」无日志 | ⚠️ 部分（L06/L09/MUST-02） |
| 12 | 旧页按钮/安全到最早 | 前后 dump 证明 79→79、no-op；planOlderPage null；README:94–95 承认无更早页；无真正旧页前插证据 | ⚠️ 不成立为旧页功能（MUST-02） |
| 13 | 多轮同连接、不串尾 | stream 8/8；final3-02/03/06 连续；prompt seq/时间线；8/8 最终 | ✅ |
| 14 | 重连按钮 lost/error | UI/代码在；未注入；README 明言未测 | ✅ 仅代码（未实测已披露） |
| 15 | 用户上翻不被旧页拉走/不抢锚点 | 未发生前插/未 tick；无证据；README:95 自认未测 | ❌ 声明过度（MUST-02） |
| 16 | 工具/推理折叠、未知/错误显式、孤儿结果 | final-04 推理折叠 525、final-07 工具 220 推理；单测 error/notice/unknown/future、孤儿；失败/展开未设备 | ✅（部分仅单测） |
| 17 | >14 折叠/表格横滚终点/链接打开/图片占位 | 代码在；未设备；**流式收起标签 no-op**；表头链接无 onClick；图片占位单测；浅色/TalkBack 未测 | ⚠️ 披露缺口 + L01/L02 |
| 18 | 只读 Composer / P2 未勾 / P0/P1 不变 | 页面无 Input/send；底部占位可见；六框 `[ ]`；feat/docs 不动 P0/P1 结论 | ✅ |
| 19 | 13 张截图均为最终 HAP；无旧迭代 | 全部 1320×2232、全部互异、时间栏 06:00–06:05 与采集窗口一致、无旧命名；不能从 JPEG 验证构建哈希（无像素级 HAP 绑定） | ✅ 目视/时序一致；未像素比对 |
| 20 | 3 个 prompt JSON / 8 次真实 prompt | 3 JSON SHA/seq 自洽；8 次仅 3 JSON 留存（README 声明）；其余仅截图/计数 | ✅（3/8 provenance） |

---

## 7. 产物索引与复现

- 本文件：`review.md`
- 事实/声明断言：`consistency-checks.cjs` → `consistency-checks.txt` / 摘要进 `independent-facts.json`（运行：`node artifacts/native/P2-01/red-audit/consistency-checks.cjs`；`[finding-repro]` 断言为复现缺陷而 PASS，不是验收 PASS）
- 纯函数缺陷探针：`behavior-probes.mjs` → `behavior-probes.txt`（`node --experimental-strip-types ...`）
- 只读 runtime JSONL：`runtime-session-facts.mjs` → `runtime-session-facts.txt`（只读 `%TEMP%`；不打印路径/凭据）
- 泄漏/证据卫生：`leak-audit-p2.cjs` → `leak-audit-p2.txt` / `leak-audit-p2.json`
- 独立单测/design/build/设备：`unit-tests.txt`、`design-tests.txt`、`build-check.txt`、`build-check-summary.txt`、`device-facts.txt`
- 作者证据：`../README.md`、`../hap-facts.txt`、`../build.txt`、`../unit-tests.txt`、`../ui/*.txt`、`../prompts/*.json`、`../final-*.jpeg` 等
- 台账：`../../../../docs/native-acceptance.md` §4H/§0/§5/§6B/§7 OPEN-49..53/§8（本回填未 commit）

**给 lead 的处置建议**：① 先修 P2-MUST-01（`repairStreamingMarkdown` + 测试）与 P2-MUST-02（旧页状态/真多页证据/onTick reason），修正 P2-MUST-03 五处 callId 口径（或实现 callId 配对）；② 低项 OPEN-52 至少披露或列入 P2 后续；③ red 复核后决定是否把切片由「部分通过（有保留，仅只读切片）」改记「通过（有保留）」；在此之前不得把 P2-01/02/03 标完成/勾选或把原生默认；④ P2-04 仍只读占位；P0/P1 历史结论不变；⑤ 本次回填未 commit，待 lead 处置/复核后提交收口。
