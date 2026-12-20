# P2-01 / P2-02 / P2-03 只读前置切片：原生对话阅读器（实时流 + Markdown）

> 日期：2026-12-18（UTC+8）；首轮交付构建 **18:00:13**（受 red 首轮复核：**部分通过（有保留，仅只读切片）**）；must-fix 修复后构建 **18:33:35**，设备证据截至 **18:39**。
> 用户新优先事项：参考 `https://github.com/ccch1mneyyy/dsh-Go` 的对话 UI，以**原生 ArkUI** 做成与 DSH Web 对齐的对话体验（实时流、Markdown 预览等）。本目录是优先插入的 **P2-01/02/03 只读阅读器切片**；**不是 P2 完整交付，不改写原 P2 验收条件**。`docs/native-workspace.md` 的 P2-01..06 仍保持 `[ ]`；`docs/native-acceptance.md` §4H（含 §4H.8 二轮、§4H.9 二轮收口）与 [red-audit/](red-audit/) 记录首轮/二轮独立复核与 OPEN-49..55：首轮部分通过 → **二轮通过（有保留，仅只读切片）**，MUST-01/02/03 关闭，OPEN-53/55 文档项收口，OPEN-54 保留为后续 parser 项。
>
> **红队首轮（构建 `434669b8…`，HEAD `4b067ee`）**：部分通过（有保留，仅只读切片）。发现 3 项 must-fix：**P2-MUST-01** 流式修补对字面 `*`/`**`/反引号误补（未披露）、**P2-MUST-02** follow 快照合并后旧页状态/footer 陈旧 + 旧页 no-op + hidden-only 误报（未披露）、**P2-MUST-03** 工具配对按 callId 的文案失实（实际只按名称 LIFO）；另有 OPEN-52 低项。**本 README 与受审修复 HAP `bd46c52e…` 是修复后的版本；首轮缺陷与修复见 §5.1。红队二轮（HEAD `a44f121`，2026-12-18 18:55）结论：通过（有保留，仅只读切片）；MUST-01/02/03 全部关闭，保留 OPEN-54/55（见 §7 与 `red-audit/review-round2.md`）；P2-01/02/03 完整仍未通过、workspace 六个 P2 框 `[ ]`、P2-04 仍只读。**

## 1. 结论（lead 口径，非红队结论）

- **已做成并设备实测（修复后最终 HAP）**：在 P1-02 自适应壳的历史详情里，用原生 `session/events` 历史 + `session/follow`（`assistantStream:true`）实时流替换了 P0-04 的朴素文本卡片。用户右对齐气泡；助手无气泡 Markdown；标题/段落/粗体/斜体/删除线/行内代码/引用/有序与无序列表/任务列表/表格/围栏代码/链接/分隔线；围栏代码语言标签 + 轻量高亮 + 独立横滚 + 复制 + >14 行折叠（流式态不显示无效「收起」）；表格独立横滚；推理折叠卡与思考流分离；工具调用/结果折叠卡（按 speaker 工具名 **LIFO 近似配对**，**callId 不参与 result 配对**）；错误/提示/未知块显式；消息/代码复制；流式尾部修补（半截链接/行内反引号；**未闭合强调保持字面，不猜测补全**）；45ms 合批；自动跟随；用户上翻后不抢锚点并出现「有新内容 · 回到底部」；多轮同一连接；follow 快照合并后重算旧页状态（单页夹具显示「已到最早」，无误导按钮）。
- **仍属缺口（不宣称通过）**：见 §6。最关键的是：**没有做完整 P2-01 Block AST/全部块类型**；**没有做 P2-03 尾块局部失效、帧率/长会话压测、Emoji/长 Diff 压力用例**；**没有做断线重连的设备注入验证**；**旧页成功前插/锚点未设备验证**；**Composer 仍是只读占位，发送/停止/键盘避让属 P2-04**。因此本切片只能标「只读预览、red 二轮通过（有保留，仅只读切片）」，P2-01/02/03 全部保持 `[ ]`。
- **原生性**：新增 UI 全为 ArkTS/ArkUI 声明式组件（`Text/Span/Scroll/Row/Column/ForEach` 等），**没有 WebView、没有加载 Web 页面、没有 JS 引擎执行模型输出、没有照搬/引入 dsh-Go 的 Flutter/Dart 代码**。dsh-Go（AGPL-3.0）只作交互/功能参考；DSH Web 只作视觉与信息结构参考（用户右气泡、助手裸 Markdown、步骤/推理折叠、底部圆角输入区位置）。

## 2. 最终修复 HAP 与构建/测试事实

见 [hap-facts.txt](hap-facts.txt)、[build.txt](build.txt)、[unit-tests.txt](unit-tests.txt)、[manifest.txt](manifest.txt)。

| 项 | 值 |
|---|---|
| HAP | `app/entry/build/default/outputs/default/entry-default-unsigned.hap` |
| sha256 | `bd46c52e32d17a2e2854092c648e9e2aca75dae9e5af3ff4c3e0f1ae15a094af` |
| size | 3,019,911 B |
| mtime | 2026-12-18 18:33:35.716 +08:00 |
| 形态 | HarmonyOS 7 (API 26) debug unsigned（`enableSignTask=false`）；已 `hdc install -r` 到 `dsh_remote_api26` 并 `aa force-stop` 冷启动 |
| 单测 | `node --test tests/unit/*.test.ts`：**93 pass / 0 fail**（首轮 91 + 修复新增 2）；`markdown` 12、`conversation` 10、`stream` 8、其余既有 63；`design.test.ts` 5/5 仍过 |
| 构建 | `scripts/env/Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned` exit 0；`BUILD SUCCESSFUL in 8 s 94 ms`（18:33 修复构建；docs-only 提交后 HAP 不应变化） |
| 首轮构建 | `434669b8545336db6b0f919acaa0c6e6fb7f45c1fa1e5f5e496d3b0eae7d1792` / 3,016,703 B / 18:00:13.526（red 首轮已独立核对；被修复构建取代，仅作历史） |
| 构建警告 | `MarkdownView.ets` `getContext` deprecated + "Function may throw"（`try/catch` 已包）、`ConversationView.ets` "Function may throw"（toast 在既有用法内）；既有 `animateTo` deprecated 未变；无新增错误 |

**本机构建产物与受审 HAP 的说明（OPEN-55 收口；务必读）**：red 二轮审计、设备安装与 12 张截图对应 **18:33:35 的 `bd46c52e…`**（截至 18:55 收口时设备未重装；round2 updateTime 18:33:42.933；后续 P2-04a 已于 19:16 重装，见下段）。收口时为 OPEN-55 尝试改 `conversation.ts` 顶部注释并 build，HAP 变为 `392c225e…`（3,019,912 B）；回退注释后再次 build 得 **`b4b13a03daf1e64fe1c4125c07b5041211a5cd92b5efc27ddfa7fe0bebea3e34`**（3,019,911 B，18:55:00）——与受审源码完全相同、同大小，但 HAP 非字节可复现，未能恢复 `bd46c52e…`。因此**截至 P2-01 收口时本机 `entry-default-unsigned.hap` 的文件 hash 是 `b4b13a03…` 而非 `bd46c52e…`**；`build.txt` 保留 18:33 受审构建输出，`hap-facts.txt`/本 README 的受审结论、设备事实与截图仍以 `bd46c52e…` 为准；P2-01 收口时设备未重装、未换证据。若重新安装/重测，请从当前源码（代码等于受审 HEAD `a44f121`；其后仅 docs/证据与 P2-04a 新增变化）重建并接受非字节一致。该注释旧词因此保留为 OPEN-55 残余（不影响行为）。

> **后续设备状态（P2-04a 起，2026-12-18 19:16 +08；只补充当前状态，不改本切片结论/证据）**：P2-04a Composer 切片构建 `2421d8b5064b3a4a99668622f1b93bdb929f55cdb9ea29878036fc172949c666`（3,081,200 B，19:16:20.850）并于 **19:16:27.402** 安装到 `dsh_remote_api26`；设备当前不再安装 P2-01 受审 `bd46c52e…`，本机 `entry-default-unsigned.hap` 也已是 P2-04a 的 `2421d8b5…`。P2-01 的 12 张截图、6 个 prompt JSON、UI dump、`hap-facts.txt`、`build.txt`、`red-audit/` 与二轮结论均为 18:33–19:00 的历史封存事实，**未修改、未被替换**；`manifest.txt` 仅因本说明段更新而重算。见 [../P2-04/README.md](../P2-04/README.md)。

**源码（首轮 feat `7c5cb82` + 修复提交，均在 HEAD 链上）**：

| 文件 | 作用 |
|---|---|
| `app/entry/src/main/ets/core/markdown/markdown.ts` | 纯 TS Markdown 块/行内解析、保守流式尾修补（仅半截链接/行内反引号；屏蔽围栏与行内代码；不猜测未闭合强调）、安全链接过滤、轻量代码高亮 lexer、表格/列表/引用/代码块 |
| `app/entry/src/main/ets/core/protocol/conversation.ts` | 纯 TS 渲染模型：user/assistant/reasoning/tool/notice/error/unknown；同 seq 文本合并；工具按 speaker 工具名 LIFO 配对、孤儿结果；流式正文/思考行；流尾按当轮已提交 assistant 去重（可跨 notice）；live 与历史记录按 seq 合并 |
| `app/entry/src/main/ets/components/MarkdownView.ets` | 原生 Markdown 渲染：Text/Span、代码块横滚/高亮/复制/折叠（流式不显示无效折叠）、表格横滚（表头链接可点）、安全 `openLink`、图片占位、引用、列表、任务、分隔线 |
| `app/entry/src/main/ets/components/ConversationView.ets` | 原生对话行：用户气泡、助手 Markdown、推理/工具折叠卡、错误/提示卡、复制、流式光标/状态、自动跟随（只认真实可见/流式变化；hidden-only 不误报）、新内容按钮、旧页加载入口 |
| `app/entry/src/main/ets/workspace/NativeWorkspacePage.ets` | 接入阅读器；只读 `session/follow` 生命周期；45ms 合批；live 记录与历史合并并**重算 `historyHasMore`/footer**（避免跟随快照加载全量后仍显示「还有更早」）；紧凑会话头 |
| `app/entry/src/main/ets/core/protocol/stream.ts` | 共享修复：多轮同一 follow 连接 `start` 清旧尾；新增 `streamedReasoning` 与正文分离；`start`/snapshot 清两个尾（P0-05/06 旧单测仍全过） |
| `tests/unit/markdown.test.ts`（12） | 块/行内/流式修补（含字面 `*`/`**`/反引号/围栏/列表/成对强调回归）/表格/高亮/安全链接/HTML 当文本 |
| `tests/unit/conversation.test.ts`（10） | 行模型、工具名配对、未知、流式正文与思考、跨 notice 的尾去重、live 合并 |
| `tests/unit/stream.test.ts`（8） | 推理 delta 不进正文；新 attempt `start` 清旧尾 |

## 3. 实现口径（对上 DSH Web / dsh-Go 参考点）

### P2-01 消息模型（部分）

- 输入仍是 P0-04 已验证的 `extractHistoryView()` 输出的 `HistoryEntry[]`（按 `session/events` / follow snapshot/event 的 `seq` 排序）；本模块不发明消息内容。
- 行类型：`user`、`assistant`（Markdown 文本）、`reasoning`、`tool`（call+result 配对）、`notice`、`error`、`unknown`；未知/未来 entry kind 显式保留为 notice 行（不输出原始 JSON）。工具调用与结果**按 speaker 工具名近似配对（LIFO 取最近未配对同名）**；`HistoryEntry.detail` 在 `tool-call` 里虽存 callId，但 `tool-result` 的 detail 是错误信息，**callId 不参与 result 配对**；同名并发结果按调用顺序到达会互换（已知限制，见 red PROBE 6）。无匹配 result 作为独立卡显示；错误工具结果标 `失败`。
- 同一 `assistant` / `reasoning` 记录的多段文本按原顺序用空行合并；工具卡保留参数与结果原文（显示时限长：参数 8,000 字、结果 12,000 字、推理 12,000 字，超出注明截断）。
- 流式尾：`streamedText` 作为临时 assistant 行（key `streaming`）；`streamedReasoning` 作为临时 reasoning 行（key `streaming-reasoning`）；按**当轮已提交 assistant**（最后一个 user 之后）去重，即使中间夹 notice 也不重复；`turn/end`/`assistant/message` 后清空尾。
- live 记录与已加载窗口用 `mergeConversationRecords()` 按 seq 去重（同 seq 以 live 为准）再排序；**合并后按 `planOlderPage(historyThroughSeq, historyRecords, true, 6)` 重算 `historyHasMore`**：follow 快照通常带全会话窗口（本夹具 seq 0..N），因此单页夹具立即显示「已到最早」且不显示旧页按钮。`historyPages` 仍记 HTTP 已取页数（本夹具 1）；未做真多页前插/锚点恢复。
- **未覆盖**：完整 turn 分层/首可见键锚点恢复；文件变更卡、审批/提问交互卡、Todo/Plan/Goal/Jobs/子 Agent 等独立结构（目前多为 notice 或未识别）；附件图片/文件内容；工具运行中间态（只有 `已调用`/`完成`/`失败`，没有实时 running 状态）；主机会话摘要块；精确 callId 配对。

### P2-02 阅读器（部分）

- 块：段落、h1–h6（h1 23fp、h2 20fp、h3 18fp、其余 16fp）、围栏代码（```/~~~，语言标签）、引用（单层，行内样式；引用内嵌套块未解析）、无序/有序/任务列表（按缩进 0–4 级偏移，任务用 ☑/☐ 只读标记）、管道表格（表头/对齐/行；单元格行内样式；独立横滚；表头与数据行链接均可点）、分隔线。
- 行内：`**粗**`、`*斜*`、`***粗斜***`、`~~删除~~`、行内代码、反斜杠转义、`[文本](https://…)`、裸 http(s) URL、`![alt](url)` 图片占位（显示 `图片：alt`，可复制/打开 URL；**不加载远程图片**、不附 Cookie）。链接只接受 `http(s)://`（≤2048 字符）；无 `javascript:`/`file:`/`data:`/任意协议执行。HTML 永不执行，按文本显示；`<script>` 是纯文本。
- 代码块：语言标签 + 等宽 + 轻量关键字/字符串/注释/数字着色（自写 lexer，声明语言支持有限；未知语言为纯文本；>24,000 字符不 highlight）；独立横向 `Scroll`；复制（实测 toast）；超过 14 行且**非流式**时可展开/收起（流式期间恒全显且不显示无效果的「收起」标签）；**>14 行真实折叠未设备实测**；无全屏、无换行/不换行切换、无行号、无 AST 级高亮。
- 表格：横向 `Scroll`；列宽按字符粗估（76–232vp），表头加粗；长表未虚拟化。链接点击用 `UIAbilityContext.openLink(http/https)`，无浏览器时复制；**该路径未设备实测**（本轮未点开链接；仅编译与代码审查）。
- 复制：代码块「复制」toast「已复制代码」实测（未回读剪贴板内容）；消息「复制 Markdown」/用户「复制」按钮存在（未回读校验）；工具卡与推理暂无复制入口。
- 主题：用 P1 tokens/颜色资源；本切片只在**深色**手机 440×744vp 实测；浅色、宽折叠、字号缩放、TalkBack 未测；新动作多为小号文字按钮（约 25–40vp 高，**未达 48vp 推荐触区**；属已知可访问性缺口）。
- 公式、Mermaid、HTML 预览、图片渲染、PDF/文件预览延后；未支持先按源码/占位显示。

### P2-03 流式（部分）

- 连接：`NativeMuxClient` + `buildMuxOpen(id, 'session/follow', {request:{address:{kind:'session',sessionId},activate:true,assistantStream:true}})`；收到 `snapshot` 标 `live`；`error`/`end`/close/error/timeout 显式状态；离开会话/列表/鉴权失败/页面销毁时 `dispose` 并清 timer；**未实现自动重连**，只在 `lost`/`error` 时显示「重连」按钮（未注入实测）。
- 合批：`onText` 更新私有 reducer；普通事件/流帧经 `setTimeout(45ms)` 合并；snapshot/error/end/close 立即 flush；完成后清尾，重新解析最终 Markdown。**未测 FPS/帧耗时**；当前每次 flush 重建整个可见行模型与 Markdown 解析（没有尾块局部失效/局部 AST 缓存），长会话性能未证明；45ms 只是起测值。
- 流式修补（修复后保守口径）：**只**补半截链接目标 `[label](https://…` 与奇偶未闭合的行内反引号；**先屏蔽已完成围栏代码块与行内代码**；未闭合围栏保持为代码块到 EOF；表格在 delimiter 行完整前不抢显示；**未闭合的 `*`/`**`/`_`/`~~` 不再猜测配对、不追加尾标记，按字面显示，闭合标记到达后成对渲染**。因此 `2 * 3`、`int *p`、`SELECT *`、`2 ** 3`、`**kwargs`、`* 第一项` 等**单独出现**的流式字面量不再错误斜体/加粗或出现尾随标记；代价是流式中未闭合强调会短暂显示原始 `**`/`~~`（已披露并以真实流验证）。完整结束后走最终解析（不修补坏语法）。**限定（red 二轮 OPEN-54，首轮既有 parser 边界、非本次回归）**：若同一段里字面 `*`/`**` 之后紧跟成对强调（如 `计算 2 * 3 的结果，*重点* 说明` 或 `2 ** 3 = 8 和 **粗体**`），naive `findClosing` 仍可能把前面的字面星号误当成强调起点，造成错斜体/加粗与尾部残标记；转义/字面反引号 prose 也可能多补一个尾 `` ` ``。本切片未加 flanking 规则，保留为 OPEN-54，列入后续 P2-02 完整项。
- 自动跟随（修复 HAP 实测）：初始滚动到底；`onWillScroll` 的 `ScrollSource` 区分程序化 `SCROLLER` 与用户输入；用户上翻停跟随且不被新内容拉走；有新内容（**只认真实可见行变化或流式正文/思考变化**；hidden-only 旧页/live 事件不会亮）时显示「有新内容 · 回到底部」，点击回底并恢复跟随；旧页加载前置（成功路径）仍仅不抢底的代码意图，**未设备实测**；工具/推理展开不自动抢锚点（未单独仪器验证）。
- 思考/正文分离（修复 HAP 实测）：`start` 清空旧尾；`reasoning-delta` 进 `streamedReasoning`，其余 delta 进 `streamedText`；UI 分别显示折叠「思考过程·生成中」与助手 Markdown 流；`thinking` 阶段仅显示「DSH 正在生成…」spinner。
- 流式性能边界：未覆盖重复文字、Emoji/代理对、长 Diff、30–60ms 合批帧率采样、100+ 行历史；留待 P2-03 完整项。

## 4. 修复 HAP 设备自测（手机 `dsh_remote_api26`，440×744vp，深色）

隔离 Host `http://2.0.1.2:3092`，默认 runtime `%TEMP%\dsh-native-p04`。测试会话 **`session-cd93f221-697e-4115-b83d-986506a8bf80`**，原为空对话「新会话」，经真实模型对话后标题「对话阅读器就绪」；**最终 11 用户 / 11 助手 / 104 事件（隐藏 82 条控制/上下文）/ 22 个会话（其余 21 个未改）**。共 **11 次真实 prompt**（首轮 8 次 + 修复验证 3 次：字面星号 SQL、500 字 SQL SELECT 长流、滚动锚点短句）；全部真实 Host/真实模型，**没有 mock**。保留 6 个 prompt JSON 于 [prompts/](prompts/)（`prompt-rich.json` 725 字富 Markdown 自检答案；`prompt-final-stream3.json` CAP/BASE 1388 字符回答；`prompt-fix-literal-stars.json`/`prompt-fix-stream-markdown.json` 修复验证；`prompt-fix-scroll.json`；`prompt-final-scroll.json`）。早期 5 个未保留原文（首轮 red runtime 事实只记事件计数/seq，未见其原文或哈希）。

**全部 12 张保留截图均来自修复 HAP `bd46c52e…`（18:33:35 构建）**；首轮 434669b8 的 6 张旧构建截图（`final-03/04/06/15`、`final3-02/03`）已删除（其 sha/审阅见 red-audit 首轮记录），另有重复的 `fix-01`（与 `final-02` 同字节）已去重；不再混用。`ui/older-click.txt` 是首轮旧构建的「点击旧页为 no-op」现象留存，仅作修复前对照，不代表当前行为（manifest 中显式标例外）。

| 场景 | 修复 HAP 操作与观察 | 证据 |
|---|---|---|
| 列表 → 会话 | 冷启动回列表（22 会话，刷新 18:33）；点开顶部「对话阅读器就绪」；实时连接建立；顶部事件数 104/用户 11/助手 11/隐藏 82 | `final-01-list.jpeg` |
| follow 全量合并后的 footer **（MUST-02 修复）** | 打开 79 事件会话（当时 8/8）等待 follow snapshot 合并后：事件 79、**「已到最早：共 1 页、79 条事件（隐藏 63 条控制/上下文事件）。」**，**无「加载更早消息」按钮/无「还有更早」**；之前陈旧「还有更早」+no-op 按钮已消失 | `final-02-conversation-bottom.jpeg`（footer 实际显示 79 事件/隐藏 63） |
| 富 Markdown 静态渲染 | h2/h3、粗/斜/行内代码/删除线、引用；未执行 HTML；104 事件头部（第 1 页/32 ms）；footer 不在本图（见 `final-02`/`final-14` 等） | `final-16-heading-quote.jpeg` |
| 有序列表/任务/表格/代码 | 3 条有序列表、任务 ☑/☐（只读）、3 列 3 行表格（表头+对齐）、ts 代码块头/复制入口；ui dump 见 `final-table-task.txt` | `final-14-static-up.jpeg` |
| 流式思考阶段（修复 HAP） | 真实 SQL 长流：`实时连接 · DSH 正在生成`，思考折叠卡「生成中 · 497 字」，spinner「DSH 正在生成…」；footer 85 事件；无旧页按钮 | `fix-live-03.jpeg` |
| 流式助手 Markdown（修复 HAP） | 同一轮稍后：思考「生成中 · 518 字」；助手徽标「实时流 · 生成中」；sql 代码块头「生成中…」+ `SELECT * FROM t;`；footer 93 事件；自动跟随底部；**未误报有新内容** | `fix-stream-03.jpeg` |
| **MUST-01 真流复测（一）** | 真实 prompt「SQL 代码块含 SELECT * FROM t; + 约 60 字说明含 2 * 3 = 6」：完成后代码块高亮，正文照常显示 **`SELECT *` 仍在代码块内、`2 * 3 = 6` 字面星号完整**，无尾随 `*`/错误斜体；footer「已到最早：共 1 页、88 条事件」 | `fix-live-05.jpeg`；prompt 在 `prompts/prompt-fix-literal-stars.json` |
| **MUST-01 真流复测（二）** | 真实 500 字 SQL SELECT 回答完成态：5 条有序列表包含字面 `*`、`2 * 3 = 6`、`2 ** 3 = 8`，加粗总结正常；无多余尾标记或错误强调；`final-14` 与 `fix-stream-04` 均同 HAP | `fix-stream-04.jpeg`；prompt 在 `prompts/prompt-fix-stream-markdown.json` |
| 上翻停跟随 + 新内容按钮（修复 HAP） | 上翻后发真实短 prompt：位置保持（新用户消息 top 9631、新助手 9931；可见区仍为旧内容）；右下「有新内容 · 回到底部」id:468 top 1835；点击后回底（新消息 top 1286/1586、footer 1781），按钮消失 | `final-05-new-content-button.jpeg`、`fix-02-after-jump.jpeg`；`ui/new-content.txt`、`ui/new-content-after-click.txt` |
| 工具卡 + footer（修复 HAP） | S_TOOL：`工具 · read` + `完成` 折叠卡；事件 27/用户1/助手1/工具2/隐藏23；顶部仅「实时连接」；**footer「已到最早：共 1 页、27 条事件（隐藏 23 条…）。」**，无旧页按钮 | `final-07-tool-session.jpeg`；`ui/tool-session.txt` |
| 代码复制（修复 HAP） | 点代码块「复制」→ Toast「已复制代码」（未回读剪贴板内容；链接打开未实测） | `final-08-copy-toast.jpeg` |
| 长用户气泡 / 思考折叠 | 长 prompt 在 86% max width 内完整换行并右侧不出屏；「思考过程 · 497/518 字」默认折叠；展开路径首轮已验（见下） | `fix-stream-03.jpeg`、`fix-live-05.jpeg`、`final-16-heading-quote.jpeg` |
| 旧页入口 | 修复后单页夹具（79 / 27 / 104 事件）follow 快照合并后 `planOlderPage` 为 null → `hasMore=false`，**不再显示旧页按钮/「还有更早」**；`ui/older-click.txt` 是首轮旧构建「79 事件仍有按钮、点击静默消失」的历史对照 | `final-02`、`final-07`、`ui/older-click.txt`（历史） |
| 多轮同连接 | 同一阅读页/同一 follow 连接连续收到 11 轮真实消息；每轮只显示当轮文本，旧推理不混入新正文；完成态不重复、不串轮 | 全部 `fix-*` 截图与 prompt JSON |
| 旧页成功前插 / 锚点 | 本轮夹具均被 follow 快照一次性加载全量（seq 0..N）；**真多页前插成功路径、旧页锚点恢复、旧页含 hidden-only 页未设备验证**（hidden-only 逻辑按可见/流式增量改正，静态审查；无设备造例） | —（缺口） |

**证据卫生**：

- 全部截图来自修复 HAP `bd46c52e…`（见上）；无旧 HAP 截图保留；`ui/older-click.txt` 明确标历史。`manifest.txt` 列出所有保留文件大小与完整 sha256（截图哈希允许出现在 manifest；正文只用短 hash）。`red-audit/` 含 red 首轮产物（18:11–18:28，针对 HEAD `4b067ee`/HAP `434669b8`）与二轮产物（`*-round2*`，针对 HEAD `a44f121`/HAP `bd46c52e`；`review-round2.md`、`consistency-checks-round2.txt`、`behavior-probes-round2.txt`、`leak-audit-round2.txt` 等）；`round2-artifacts.sha256` 为 red 二轮文件自校验。
- 已删：首轮迭代截图、首轮构建截图（`final-03/04/06/15`、`final3-02/03` 等旧哈希见 red-audit 首轮）、含本机用户目录路径工具结果的 `16-tool-expanded.jpeg` 等；`prompts/` 仅保留 6 个 JSON；`unit-tests.txt` 中的 "cookie"/"secret" 命中只是测试名称。作者扫描见 [leak-scan.cjs](leak-scan.cjs) → [leak-scan.txt](leak-scan.txt)（修复后重跑：0 高风险；1 个既有基线命中为 `docs/native-capabilities.md` 第 230 行 P0-06 既有披露，非本切片引入；未加载/打印运行时凭据；red 二轮需用其全仓+实时凭据扫描复验）。
- 首轮工具展开：当时终端 dump 观察到 `工具 · read` 展开参数 `{"file_path":"notes.txt"}` + 结果原文（含本机用户目录路径），**未保留截图/dump**（按卫生删除）；修复 HAP 仅重拍折叠态与复制 toast，**工具展开参数/结果目前不可独立复核**，视为 lead 观察而非硬证据。
- 手机模拟器当前停在「对话阅读器就绪」会话（修复 HAP，深色，滚动在富 Markdown/任务表区域）；Host 仍运行；未停止模拟器；未删除/修改其他会话。

## 5. 自测中发现并修复的问题

1. **长用户气泡溢出**：首版 `Column.constraintSize(maxWidth:'86%')` + `Text.width('100%')` 把长 prompt 推出右边界被裁；改为 `Text` 自身 `constraintSize({maxWidth:'86%'})` + padding/背景/radius；首轮截图验证，本轮 `fix-stream-03`/`fix-live-05` 复核。
2. **推理混入正文流**：首版 `streamedText` 把 reasoning-delta 拼入；改为 `streamedReasoning` 分流 + 独立折叠行；新增/更新单测；`fix-live-03`（仅思考+spinner）与 `fix-stream-03`（思考生成中 + 正文代码块）验证。
3. **自动跟随时误报「有新内容」**：首版 `onScroll` 仅看 `isAtEnd()`，流式增长中程序化 `scrollEdge` 瞬时帧把 autoFollow 关掉；改为 `onWillScroll` 的 `ScrollSource` 区分程序化/用户输入 + `onScrollStop`；修复 HAP 流式全程快照未见误报，`fix-02-after-jump` 验证回底。
4. **多轮串尾**：`stream.ts` 之前 `start` 不清空 `streamedText`，同一 follow 连接下一轮会把上轮拼进新尾；修复并加测试；P0-05/06 旧单测仍全过；11 轮同连接实测。
5. **界面去噪**：去掉助手 `#seq`、重复「复制」按钮；顶部去重复标题/cwd；live 状态条固定列表上方。
6. **HTML/协议安全**：链接在纯解析器里先按 http(s) 过滤；HTML 文本化；无 WebView/JS 执行/远程图片抓取。

### 5.1 red 首轮 must-fix 与修复（二轮已复核：MUST-01/02/03 全部关闭）

- **P2-MUST-01（中，流式修补误伤字面标记）→ 已修**：`repairStreamingMarkdown` 现在先屏蔽围栏代码块与行内代码，只补半截链接与未闭合反引号，**不再对 `*`/`**`/`_`/`~~` 做全文奇偶补全**；`parseInlineDepth` 去除未闭合强调的投机样式（成对强调照常渲染，未闭合按字面显示直到闭合成对）。新增 2 个测试组（`markdown` 11→12）：`2 * 3`、`a * b + c`、`int *p`、`SELECT *`、`2 ** 3`、`**kwargs`、星号列表项、6 种含 `*`/`**`/反引号的已完成围栏、未闭合围栏、成对强调、半截/完整链接。red 原 PROBE 1–5 重跑均已转正确（`2 * 3` 无尾标记/无误斜体；围栏后段落干净）。设备真流：`prompt-fix-literal-stars`（SQL 围栏 + `2 * 3`）与 `prompt-fix-stream-markdown`（500 字 SQL SELECT + 字面 `*`/`2 * 3`/`2 ** 3`）→ `fix-live-05`、`fix-stream-03`、`fix-stream-04`。
- **P2-MUST-02（中，旧页状态/footer 陈旧 + hidden-only 误报）→ 已修代码并重测单页**：`flushConversationNow` 合并 follow 记录后，若 `historyHasMore` 为真则用 `planOlderPage(historyThroughSeq, historyRecords, true, 6)` 重算，null → `historyHasMore=false`；单页 79 事件与 S_TOOL 27 事件在 snapshot 合并后 footer 变「已到最早：共 1 页、N 条事件…」且旧页按钮消失（`final-02`、`final-07`、`ui/footer-after-snapshot.txt`、`ui/tool-session.txt`）。`ConversationView.onTick` 改由**可见行变化（count/first/last）或流式正文/思考长度/状态变化**驱动；hidden-only 旧页/live 事件不会触发滚动或「有新内容」（不再用 `entries.length >= lastCount` 推断）；用户上翻停跟随与新内容/回底 dump 已留存（`ui/new-content*.txt`）。**仍保留的缺口**：真多页前插成功路径、旧页锚点恢复、hidden-only 旧页设备造例未验证（follow 快照一次给全量）；README/§9 不再声称「旧页加载不抢锚点实测」。
- **P2-MUST-03（低-中，callId 配对文案失实）→ 改口径（未实现 callId 配对）**：README、`docs/native-capabilities.md` §9、`docs/native-workspace.md` 统一为「**按 speaker 工具名 LIFO 近似配对；callId 不参与 tool-result 配对；同名并发精确配对未实现**」；与 §3 已知限制/单测一致，列入 P2-01 完整项。代码行为一致；`conversation.ts` 顶部仍留一句旧 `name/callId` 注释（OPEN-55 残余；尝试改注释会使 HAP 字节变化，故不为它重建/替换受审 HAP，见 §2 说明）。
- **OPEN-52 低项处置**：L01 流式 >14 行不再显示无效「收起」（流式恒全显、结束才折叠）；L02 表头链接可点（`MarkdownView` header span 加 href 样式/onClick）；L04 尾去重按当轮已提交 assistant 扫描（跨 notice；新增测试 `conversation` 9→10）；L05 `spanKey` 纳入 href/image（仍未含 text 哈希，保留）；L08 `MarkdownView` 旧注释更新；L09 绝对措辞改为「所保留流式快照未见误报」；L10 字数改为「prompt 约 700 字，实际回答 1388 字符」；L06 新内容 dump 已留存（工具展开仍不可复核，见上）；L07 新增 `manifest.txt`、明确列出全部文件与哈希；6/11 prompt JSON 保留并在 §4 说明；`ui/final-heading-quote.txt`/`ui/final-table-task.txt` 已重拍纳入索引；`final-04` 已随旧 HAP 清理删除。**未修/保留**：无 callId 精确配对；`>14 行`折叠、链接打开、真多页前插、重连、浅色/宽折叠/TalkBack/触区仍为缺口。

## 6. 诚实缺口与后续（不升级 P2 为通过）

**P2-01 缺口**：非完整 Block AST；未覆盖文件变更/交互审批/提问/摘要/附件/Todo/Plan 等专门卡；工具实时中间态、同名并发 callId 精确配对、未知块专门类型图标；分页前插锚点偏移恢复未做。

**P2-02 缺口**：无图片加载/全屏/换行切换/行号；公式、Mermaid、HTML 预览延后；高亮是轻量 lexer 非语法级；引用/列表嵌套语义简化；链接打开、代码折叠 >14 行、表格横滚终点、浅色/宽折叠/辅助功能/TalkBack/48vp 触区未设备验证或未达；复制仅 toast 未回读剪贴板；工具/推理无复制入口。

**P2-03 缺口**：无自动重连/断线注入实测；无 FPS/帧耗时与长会话/Emoji/长 Diff 压测；flush 全量重建可见模型而不是尾块局部失效；无 exact scroll anchor；旧页成功前插/hidden-only 旧页未设备实测；`45ms` 是起测窗口而非性能结论；流式中未闭合强调按字面显示（保守取舍）。

**OPEN-54（red 二轮保留，低–中；既有 parser 边界）**：同一段字面 `*`/`**` 后紧跟成对强调时，naive `findClosing` 仍可能错配（如 `计算 2 * 3 的结果，*重点* 说明`、`2 ** 3 = 8 和 **粗体**`）；转义/字面反引号 prose 也可能多补一个尾 `` ` ``（PROBE 5d/5e）。未在本次修复；需后续加左右 flanking 规则与测试，已在 §3 限定。

**OPEN-55（red 二轮保留，低；文档/证据收口）**：`conversation.ts` 顶部旧 `name/callId` 注释仍在（未改以保持受审 HAP 字节一致；见 §2）；`spanKey` 仍未含 text 哈希；`onTick` 在「同 keyset 内容替换、无流式长度变化」的理论情况下不会滚动（无 ArkUI 自动化验证）；本机构建产物在收口时被重建为同源但不同字节的 `b4b13a03…`（设备仍安装受审 `bd46c52e…`；已在 §2 披露，`build.txt` 仍为受审构建）；`manifest.txt` 的 `ui/older-click.txt` 标首轮历史，第二轮 red-audit 文件在本次收口后加入 manifest；工具展开不可独立复核、真多页/隐藏旧页、>14 行折叠、链接打开、剪贴板回读、重连、FPS、浅色/宽折叠/TalkBack/48vp 等既有未测保留披露。

**P2-04 仍只读占位**：发送/停止/多行 composer/草稿/键盘避让/模型/排队/图片语音等全部未开始；本轮所有真实 prompt 都是从 Host 用 P0-05 脚本发出，以验证「电脑端发消息 → 手机原生实时流」；手机端不能发送。dsh-Go 的再生成/分叉/版本切换/消息引用/编辑/语音/图片、审批提问交互卡等属于后续 P2-04/P2-05 或更后，不在本切片。

**建议**：red 二轮已按「只读切片」复核 MUST-01/02/03 修复与低项处置并给 **通过（有保留，仅只读切片）**；只记录阶段进展，不勾选 P2；后续先做 P2-01 Block AST + P2-04 Composer 闭环，再补 P2-02 图片/全屏/换行/无障碍触区与 OPEN-54 flanking，最后做 P2-03 性能测量、长会话与真多页。

## 7. 红队复核记录

- **首轮**（HEAD `4b067ee`，HAP `434669b8…`；提交 `2c52849` 留痕）：**部分通过（有保留，仅只读切片）**；3 must-fix（OPEN-49..51）+ 低项保留（OPEN-52，10 条）；独立单测 91/91、design 5/5、增量 build 退出 0、HAP 未变、13 截图逐张审、泄漏 0、consistency 107/107。产物 [red-audit/review.md](red-audit/review.md)、`consistency-checks.txt`、`behavior-probes.txt`、`leak-audit-p2.txt` 等；台账 `docs/native-acceptance.md` §4H（OPEN-49..53）。P2 完整未通过、workspace 六个 P2 框保持 `[ ]`、P0/P1 历史结论未改。
- **二轮**（HEAD `a44f121`，修复 HAP `bd46c52e…`，2026-12-18 18:55；产物 [red-audit/review-round2.md](red-audit/review-round2.md)、`consistency-checks-round2.txt`、`behavior-probes-round2.txt`、`leak-audit-round2.txt`；台账 `docs/native-acceptance.md` §4H.8）：**通过（有保留，仅只读切片）**；**P2-MUST-01/02/03 全部关闭，无未关闭 must-fix**；保留 **OPEN-54**（字面 `*`/`**` 后接成对强调的 parser 边界、转义反引号）与 **OPEN-55**（旧注释、证据/文档小疵；本轮已尽量收口并在 §2/§6 披露）。独立事实：单测 93/93、design 5/5、增量 build exit0 1s390（HAP before=after `bd46c52e…`）、设备 updateTime 18:33:42.933、运行时 104 events/11+11/hidden82/30 entries、12 图逐张审、6 prompt JSON 自洽、manifest 47/47 哈希匹配、泄漏 1138 文本/387 已知值/0 命中、P2 scope 76 文本新路径/高风险/12 图 secret+path 0、consistency **88/88**、3 修复答案 682 流式前缀 124 次 repair 变化全部仅补反引号/`)`。**P2 完整仍未通过、workspace 六个 P2 框保持 `[ ]`、P2-04 仍只读、P0/P1 历史结论未改。**

## 8. 复现要点与时间线

```powershell
. .\scripts\env\activate.ps1
node --test tests/unit/*.test.ts                         # 93 pass
.\scripts\env\Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned
hdc -t 127.0.0.1:5555 install -r app\entry\build\default\outputs\default\entry-default-unsigned.hap
hdc -t 127.0.0.1:5555 shell "aa force-stop com.asmh1989.dshremote"
hdc -t 127.0.0.1:5555 shell "aa start -a EntryAbility -b com.asmh1989.dshremote"
# 打开列表第一项「对话阅读器就绪」；再触发电脑端真实消息（仅测试；不要提交 owner-url/cookie）：
node tools/native-p05/prompt.mjs --session session-cd93f221-697e-4115-b83d-986506a8bf80 --text "请用约 300 字…" --wait-complete
```

时间线：17:50 首版构建 → 17:51–17:56 富 Markdown/推理/气泡/滚动修复 → 18:00:13 首轮 HAP → 18:00–18:08 首轮证据/提交 `7c5cb82`+`4b067ee` → 18:11–18:28 red 首轮（部分通过，MUST-01..03；提交 `2c52849`）→ 18:33:35 修复 HAP `bd46c52e`（MUST-01/02、低项；93 测；代码提交 `aedda11`）→ 18:34–18:39 修复 HAP 重拍与复测（`final-*`、`fix-*`、`ui/*`、6 prompt JSON；证据提交 `a44f121`）→ 18:43–18:55 red 二轮（通过（有保留，仅只读切片）；MUST-01/02/03 关闭；OPEN-54/55 保留）→ 18:56–19:00 lead 收口：修 README/§9/workspace、manifest、提交二轮产物；收口时注释实验使本机 HAP 重建为 `b4b13a03…`（同一受审源码、非字节一致；设备仍为受审 `bd46c52e…`，已在 §2 披露）。

## 2026-12-20 OPEN-54 解析器修复候选（并行实现，未经 HAP 或独立验收）

前文披露的 OPEN-54（同段字面 `*`/`**` 误开、转义反引号流式多补尾 `` ` ``）在工作树
修复：`core/markdown/markdown.ts` 与 `tests/unit/markdown.test.ts` 的 3 条新增回归；
delimiter-run/flanking-like 扫描不是完整 CommonMark，仍保留空白邻接/下划线等简化。
复现、差分、前缀扫描与性能记录见 [`open-54/REPORT.md`](open-54/REPORT.md)。

2026-12-20 当日 Node 证据：markdown 文件 16 tests / 16 pass；全量
`node --test tests/unit/*.test.ts` 533 pass / 0 fail。独立复审曾发现 v1 性能 O(n²)，
v2 改为单次 delimiter-run 收集 + O(log n) 查询并加 80k 字回归；80k 字基准约 8 ms。
这是纯解析器切片，**不改变 P2-01/P2-02 仍 `[ ]`、不重写已有 HAP/设备证据、不宣称
P2-01 整体验收**。没有为它构建/安装 HAP，也没有设备截图。
