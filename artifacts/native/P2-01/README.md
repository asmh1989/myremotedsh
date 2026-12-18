# P2-01 / P2-02 / P2-03 前置只读切片：原生对话阅读器（实时流 + Markdown）

> 日期：2026-12-18（UTC+8），lead 自测；HAP 定格 **18:00:13 +08**，设备证据截至 **18:05**。
> 用户新优先事项：参考 `https://github.com/ccch1mneyyy/dsh-Go` 的对话 UI，以**原生 ArkUI** 做成与 DSH Web 对齐的对话体验（实时流、Markdown 预览等）。本目录是这一指示下优先插入的 **P2-01/02/03 只读阅读器切片**；**不是 P2 完整交付，不改写原 P2 验收条件**。`docs/native-workspace.md` 的 P2-01..06 仍保持 `[ ]`，等红队独立复核后由验收文档决定。

## 1. 结论（lead 口径，非红队结论）

- **已做成并设备实测（最终 HAP）**：在 P1-02 自适应壳的历史详情里，用原生 `session/events` 历史 + `session/follow`（`assistantStream:true`）实时流替换了 P0-04 的朴素文本卡片。用户右对齐气泡；助手无气泡 Markdown；标题/段落/粗体/斜体/删除线/行内代码/引用/有序与无序列表/任务列表/表格/围栏代码/链接/分隔线；围栏代码语言标签 + 轻量高亮 + 独立横滚 + 复制 + >14 行折叠；表格独立横滚；推理折叠卡与思考流分离；工具调用/结果按名称/callId 折叠配对；错误/提示/未知块显式；消息/代码复制；流式尾部修补与光标；45ms 合批；自动跟随；用户上翻后不抢锚点并出现「有新内容 · 回到底部」；多轮同一连接；旧页「加载更早消息」按钮。
- **仍属缺口（不宣称通过）**：见 §6。最关键的是：**没有做完整 P2-01 Block AST/全部块类型**；**没有做 P2-03 尾块局部失效、帧率/长会话压测、Emoji/长 Diff 压力用例**；**没有做断线重连的设备注入验证**；**Composer 仍是只读占位，发送/停止/键盘避让属 P2-04**。因此本切片只能标「只读预览、待红队复核」，P2-01/02/03 全部保持 `[ ]`。
- **原生性**：新增 UI 全为 ArkTS/ArkUI 声明式组件（`Text/Span/Scroll/Row/Column/ForEach` 等），**没有 WebView、没有加载 Web 页面、没有 JS 引擎执行模型输出、没有照搬/引入 dsh-Go 的 Flutter/Dart 代码**。dsh-Go（AGPL-3.0）只作交互/功能参考；DSH Web 只作视觉与信息结构参考（用户右气泡、助手裸 Markdown、步骤/推理折叠、底部圆角输入区位置）。

## 2. 最终 HAP 与构建/测试事实

见 [hap-facts.txt](hap-facts.txt)、[build.txt](build.txt)、[unit-tests.txt](unit-tests.txt)。

| 项 | 值 |
|---|---|
| HAP | `app/entry/build/default/outputs/default/entry-default-unsigned.hap` |
| sha256 | `434669b8545336db6b0f919acaa0c6e6fb7f45c1fa1e5f5e496d3b0eae7d1792` |
| size | 3,016,703 B |
| mtime | 2026-12-18 18:00:13.526 +08:00 |
| 形态 | HarmonyOS 7 (API 26) debug unsigned（`enableSignTask=false`）；已 `hdc install -r` 到 `dsh_remote_api26` 并 `aa force-stop` 冷启动 |
| 单测 | `node --test tests/unit/*.test.ts`：**91 pass / 0 fail**（P1 基线 71 + 本轮新增 20）；`design.test.ts` 5/5 仍过 |
| 构建 | `scripts/env/Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned` exit 0；`BUILD SUCCESSFUL in 7 s 635 ms`（18:00 最终构建；docs-only 提交后 HAP 不应变化） |
| 新增构建警告 | `MarkdownView.ets` `getContext` deprecated + "Function may throw"（`try/catch` 已包）、`ConversationView.ets` "Function may throw"（`getContext().getPromptAction().showToast` 在既有代码同款用法）；既有 `animateTo` deprecated 警告未变。无新增错误 |

**本轮新增/修改源码**（全部 tracked）：

| 文件 | 作用 |
|---|---|
| `app/entry/src/main/ets/core/markdown/markdown.ts` | 纯 TS Markdown 块/行内解析、流式尾修补、安全链接过滤、轻量代码高亮 lexer、表格/列表/引用/代码块 |
| `app/entry/src/main/ets/core/protocol/conversation.ts` | 纯 TS 渲染模型：user/assistant/reasoning/tool/notice/error/unknown；同 seq 文本合并；工具名/callId 配对、孤儿结果；流式正文/思考行；live 与历史记录按 seq 合并 |
| `app/entry/src/main/ets/components/MarkdownView.ets` | 原生 Markdown 渲染：Text/Span、代码块横滚/高亮/复制/折叠、表格横滚、链接打开、图片占位、引用、列表、任务、分隔线 |
| `app/entry/src/main/ets/components/ConversationView.ets` | 原生对话行：用户气泡、助手 Markdown、推理/工具折叠卡、错误/提示卡、复制、流式光标/状态、自动跟随、新内容按钮、旧页加载入口 |
| `app/entry/src/main/ets/workspace/NativeWorkspacePage.ets` | 接入阅读器；只读 `session/follow` 生命周期（连接/快照/事件/流帧/关闭/超时/离开释放）；45ms 合批；live 记录与历史合并；紧凑会话头（去掉重复大标题/cwd，保留标题栏、Session ID、事件计数） |
| `app/entry/src/main/ets/core/protocol/stream.ts` | 修复多轮同一 follow 连接 `start` 不清空旧尾（会串轮）；新增 `streamedReasoning` 与正文分离；`start`/snapshot 清空两个尾 |
| `tests/unit/markdown.test.ts`（11） | 块/行内/流式修补/表格/高亮/安全链接/HTML 当文本 |
| `tests/unit/conversation.test.ts`（9） | 行模型、工具配对、未知、流式正文与思考、live 合并 |
| `tests/unit/stream.test.ts`（+2 断言、+1 场景） | 推理 delta 不进正文；新 attempt `start` 清旧尾 |

单测计数：新增 20（11 + 9），基线 71 → **91**；测试名与原始输出见 [unit-tests.txt](unit-tests.txt)。`tests/unit` 不是设备测试的替代；设备结论见 §4。

## 3. 实现口径（对上 DSH Web / dsh-Go 参考点）

### P2-01 消息模型（部分）

- 输入仍是 P0-04 已验证的 `extractHistoryView()` 输出的 `HistoryEntry[]`（按 `session/events` / follow snapshot/event 的 `seq` 排序）；本模块不发明消息内容。
- 行类型：`user`、`assistant`（Markdown 文本）、`reasoning`、`tool`（call+result 配对）、`notice`、`error`、`unknown`；未知/未来 entry kind 显式保留为 notice 行（不输出原始 JSON）。工具调用与结果配对优先用 `speaker` 名称与 `tool/call` 的 `callId`；无匹配 result 作为带结果卡显示；错误工具结果标 `失败`。
- 同一 `assistant` / `reasoning` 记录的多段文本按原顺序用空行合并；工具卡保留参数与结果原文（显示时限长：参数 8,000 字、结果 12,000 字、推理 12,000 字，超出注明截断）。
- 流式尾：`streamedText` 作为临时 assistant 行（key `streaming`）；`streamedReasoning` 作为临时 reasoning 行（key `streaming-reasoning`）；当最终 `assistant/message` 已到达且包含当前流尾时去重，不重复显示；`turn/end`/`assistant/message` 后清空尾。
- live 记录与已加载窗口用 `mergeConversationRecords()` 按 seq 去重（同 seq 以 live 为准）再排序，保留 P0-04 的 `throughSeq` 旧页语义。
- **未覆盖**：完整 turn 分层/首可见键锚点恢复；文件变更卡、审批/提问交互卡、Todo/Plan/Goal/Jobs/子 Agent 等独立结构（目前多为 notice 或未识别）；附件图片/文件内容；工具运行中间态（我们只有 `已调用`/`完成`/`失败`，没有实时 running 状态）；主机会话摘要块；不同 callId 同名并发工具的精确配对（当前按最近未配对同名）。

### P2-02 阅读器（部分）

- 块：段落、h1–h6（h1 23fp、h2 20fp、h3 18fp、其余 16fp）、围栏代码（```/~~~，语言标签）、引用（单层，行内样式；引用内嵌套块未解析）、无序/有序/任务列表（按缩进 0–4 级偏移，任务用 ☑/☐ 只读标记）、管道表格（表头/对齐/行；单元格行内样式；独立横滚）、分隔线。
- 行内：`**粗**`、`*斜*`、`***粗斜***`、`~~删除~~`、行内代码、反斜杠转义、`[文本](https://…)`、裸 http(s) URL、`![alt](url)` 图片占位（显示 `图片：alt`，可复制/打开 URL；**不加载远程图片**、不附 Cookie）。链接只接受 `http(s)://`（≤2048 字符）；无 `javascript:`/`file:`/`data:`/任意协议执行。HTML 永不执行，按文本显示；`<script>` 是纯文本。
- 代码块：语言标签 + 等宽 + 轻量关键字/字符串/注释/数字着色（自写 lexer，声明语言支持有限；未知语言为纯文本；>24,000 字符不 highlight）；独立横向 `Scroll`；复制（实测 toast）；超过 14 行可展开/收起（**代码路径已写，未拿到 >14 行真实回复做设备证据**）；无全屏、无换行/不换行切换、无行号、无 AST 级高亮。
- 表格：横向 `Scroll`；列宽按字符粗估（76–232vp），表头加粗；长表未虚拟化。链接点击用 `UIAbilityContext.openLink(http/https)`，无浏览器时复制；**该路径未设备实测**（本轮未点开链接；仅编译与代码审查）。
- 复制：代码块「复制」toast「已复制代码」实测；消息「复制 Markdown」/用户「复制」按钮存在（未回读剪贴板校验内容）；工具卡与推理暂无复制入口。
- 主题：用 P1 tokens/颜色资源；本切片只在**深色**手机 440×744vp 实测；浅色、宽折叠、字号缩放、TalkBack 未测；新动作多为小号文字按钮（约 25–40vp 高，**未达 48vp 推荐触区**；属已知可访问性缺口）。
- 公式、Mermaid、HTML 预览、图片渲染、PDF/文件预览延后；未支持先按源码/占位显示。

### P2-03 流式（部分）

- 连接：`NativeMuxClient` + `buildMuxOpen(id, 'session/follow', {request:{address:{kind:'session',sessionId},activate:true,assistantStream:true}})`；收到 `snapshot` 标 `live`；`error`/`end`/close/error/timeout 显式状态；**离开会话/列表/鉴权失败/页面销毁时 `dispose` 并清 timer**；**未实现自动重连**，只在 `lost`/`error` 时显示「重连」按钮（用户点击后重建连接）；本轮未做断线注入实测。
- 合批：`onText` 每帧只更新私有 reducer 状态；普通事件/流帧经 `setTimeout(45ms)` 合并；snapshot/error/end/close 立即 flush；完成后清尾，重新解析最终 Markdown。**未测 FPS/帧耗时**；当前每次 flush 会重建整个可见行模型与 Markdown 解析（没有尾块局部失效/局部 AST 缓存），长会话性能未证明；45ms 只是起测值。
- 流式修补：未闭合的 `**`/`__`/`*`/`_`/`~~`、行内反引号、`[label](https://…` 半截链接；未闭合围栏保持为代码块到 EOF；表格在 delimiter 行完整前不抢显示；完整结束后走最终解析（不修补坏语法）。嵌套强调、HTML、复杂表格等边界未全覆盖。
- 自动跟随（最终 HAP 实测）：初始滚动到底；`onWillScroll` 的 `ScrollSource` 区分程序化 `SCROLLER` 与用户输入，程序化滚动不会把 autoFollow 误关；用户上翻停跟随且不被新内容/旧页加载拉走；有新内容时显示「有新内容 · 回到底部」，点击回底；到底后恢复跟随；旧页加载不抢锚点（仅靠不滚到底，**未恢复精确像素/首个可见键**）；工具/推理展开不自动抢锚点（未单独仪器验证）。
- 思考/正文分离（最终 HAP 实测）：`start` 清空旧尾；`reasoning-delta` 进 `streamedReasoning`，其余 delta 进 `streamedText`；UI 分别显示折叠「思考过程·生成中」与助手 Markdown 流；`thinking` 阶段仅显示「DSH 正在生成…」spinner。
- 流式性能边界：未覆盖重复文字、Emoji/代理对、长 Diff、30–60ms 合批帧率采样、100+ 行历史；留待 P2-03 完整项。

## 4. 最终 HAP 设备自测（手机 `dsh_remote_api26`，440×744vp，深色）

隔离 Host `http://2.0.1.2:3092`，默认 runtime `%TEMP%\dsh-native-p04`。测试会话 **`session-cd93f221-697e-4115-b83d-986506a8bf80`**，原为列表里的空对话「新会话」，经 `tools/native-p05/prompt.mjs` 真实模型对话后标题变为「对话阅读器就绪」，最终 8 用户 / 8 助手 / 79 事件（其余 21 个会话未改）。共 8 次真实 prompt（种子 1、富 Markdown 1、滚动自检 1、事件循环 1、TCP 1、滚动保持 1、HTTPS 1、CAP/BASE 1）；均为真实 Host/真实模型，**没有 mock**。选用 prompt 原文与最终回答在 [prompts/](prompts/)：

- `prompt-rich.json`：725 字富 Markdown 回答（h2/h3、粗/斜/行内代码/删除线、引用、有序列表、任务列表、3×3 表格、ts 代码块、https 链接、分隔线）——`final-16/14/03` 等截图来源。
- `prompt-final-scroll.json`：用户上翻时的新消息（滚动锚点/新内容按钮）。
- `prompt-final-stream3.json`：CAP/BASE 700 字回答（最终 HAP 长流式；`final3-02/03`、`final-06` 来源）。

| 场景 | 操作与观察（最终 HAP） | 证据 |
|---|---|---|
| 列表 → 会话 | 冷启动回列表，22 会话，顶部「对话阅读器就绪」；点开进入阅读器；返回键回列表；再次进入内容持久、不重复 | `final-01-list.jpeg`、`final-02-conversation-bottom.jpeg` |
| 实时连接状态 | 打开即 `● 实时连接`，无头栏技术堆叠；`liveState` lost/error 时显示重连（此分支未设备注入） | `final-03`/`final-14` 等头部 |
| 富 Markdown 静态渲染 | h2/h3、粗/斜/行内代码/删除线、引用、有序列表、任务 ☑/☐、3 列 3 行表格、ts 高亮代码块、分隔线；链接青绿下划线；未执行 HTML | `final-16-heading-quote.jpeg`、`final-14-static-up.jpeg`、`final-03-conversation-up1.jpeg` |
| 长用户消息 | 440vp 下长 prompt 气泡在 86% max width 内完整换行、右侧不出屏；此前 HAP 曾溢出被截，**已修复并重拍** | `final-15-static-up.jpeg`（含前一条 3288 字折叠推理 + 长 prompt） |
| 推理/工具折叠 | 「思考过程 · N 字」默认折叠；点开显示等宽/正文；P0-04 只读工具会话：`工具 · read` + `完成` + 展开参数 `{"file_path":"notes.txt"}` + 结果原文；配对为一个卡（工具计数 2 = 1 调用 + 1 结果）。**展开截图因结果含本机用户目录路径，按证据卫生不落盘**（`16-tool-expanded.jpeg` 已删；仅文字记录本行） | `final-07-tool-session.jpeg` |
| 代码复制 | 点代码块「复制」→ Toast「已复制代码」（未回读剪贴板内容；链接打开未实测） | `final-08-copy-toast.jpeg` |
| 流式思考阶段 | CAP/BASE 请求：`实时连接 · DSH 正在生成`，折叠卡「思考过程 生成中 · 449 字」，spinner「DSH 正在生成…」；无正文假装输出 | `final3-02.jpeg` |
| 流式 Markdown | 同一轮稍后：h2「分布式系统中的 CAP 定理与 BASE 理论」+ 加粗列表项 + 末尾青色光标；`DSH 实时流 · 生成中`；自动跟随在底部 | `final3-03.jpeg` |
| 流式完成 | 完成后实时状态回「实时连接」；完整 CAP/BASE 代码块高亮（async/await/const/注释/字符串）；**未出现误报的「有新内容」** | `final-06-after-stream-complete.jpeg` |
| 上翻停跟随 | 滚动到上方后再发一真实 prompt：位置保持、不被拉到底；右下出现「有新内容 · 回到底部」；点击后回底并恢复跟随（当次 dump：新消息在 top 7178，按钮 id:264 top 1835；点击后回底） | `final-05-new-content-button.jpeg` |
| 多轮同连接 | 同一阅读页/同一 follow 连接连续接收 7–8 轮；每轮只显示当轮文本，旧推理不混入新正文；完成后不重复、不串轮 | `prompts/prompt-final-stream3.json` 等；`final-03/06` |
| 旧页入口 | 点「加载更早消息」：P0-04 `planOlderPage` 无更早页时安全停止，按钮消失，footer 变「已到最早：共 1 页、79 条事件（隐藏 63 条…）」；未出现重复/报错 | `ui/older-click.txt` |
| 旧页加载成功路径 | 本轮该夹具只有 1 页；**未在设备上验证真正 older 页前插**（P0-04 旧页逻辑单测仍在；P2 新阅读器未实测） | —（缺口） |
| 复制/表格/代码横滚 | 表格和代码块是独立横向 Scroll；设备上验证了可见画面（长代码行右端被裁可横向手势）；未做精确终点滚动截图 | `final-14`、`final-06` |

**证据卫生**：

- 截图全部来自最终 HAP（18:00:13 构建）或明确标注的上一个迭代（**无**：本目录只留最终 HAP 截图）。18:05 截图为最终 HAP 在会话内的滚动；`final-01` 是 18:00 安装后。`final3-02/03` 为最终 HAP 的 CAP/BASE 流；`final-06` 为完成后。
- 已删：早期迭代截图（旧 HAP）、`final-16-static-up.jpeg`（重复）、`final-17-older-click.jpeg`、以及含本机用户目录路径工具结果的 `16/17/18` 等截图；`prompts/` 里仅保留选用的 3 个 JSON，均已扫描无本机用户目录路径、无 owner URL/Cookie/配对码。`unit-tests.txt` 中的 "cookie"/"secret" 命中只是测试名称。
- HAP 的 sha256 是唯一完整 64 hex；截图/JSON 引用仅用前 16 位短 hash。
- 手机模拟器当前停在「对话阅读器就绪」会话（最终 HAP，深色）；Host 仍运行；未停止模拟器；未删除/修改其他会话。
- 作者扫描：[leak-scan.cjs](leak-scan.cjs) → [leak-scan.txt](leak-scan.txt)（20 个文本文件，0 个高风险命中；1 个既有基线命中是 `docs/native-capabilities.md` 里 P0-06 已有披露行，非本切片引入；未加载/打印运行时凭据，红队需用其全仓+实时凭据扫描复验）。

## 5. 自测中发现并修复的问题（如实记录）

1. **长用户气泡溢出**：首版 `Column.constraintSize(maxWidth:'86%')` + `Text.width('100%')` 在长 prompt 时把气泡文字推出右边界被裁；改为 `Text` 自身 `constraintSize({maxWidth:'86%'})` + padding/背景/radius，重拍 `final-15` 验证完整换行。
2. **推理混入正文流**：首版直接使用 `streamedText`（stream.ts 把 reasoning-delta 也拼入），思考内容以正文大段英文闪现；修复：`FollowStreamState.streamedReasoning` 分流，`buildConversation` 生成单独 `streaming-reasoning` 折叠行；最终 HAP 的 `final3-02`（仅思考 + spinner）与 `final3-03`（正文 Markdown + 光标）验证；新增/更新单测 3 处。
3. **自动跟随时误报「有新内容」**：首版 `onScroll` 仅看 `isAtEnd()`，流式增长中程序化 `scrollEdge` 的瞬时帧会把 autoFollow 关掉，完成时右侧出现本不该出现的按钮（旧 HAP `final-live-14` 现象）。修复：`onWillScroll` 的 `ScrollSource` 区分 `SCROLLER/SCROLLER_ANIMATION`；用户输入才更新 autoFollow；`onScrollStop` 清理；最终 HAP 的 CAP/BASE 全程（含完成后）**未再出现**（`final3-02/03`、`final-06`）。
4. **多轮串尾**：`stream.ts` 之前 `start` 不清空 `streamedText`，同一 follow 连接第二轮会把上轮文本拼进新尾（潜在大 bug；本轮多轮同连接实测已触发场景，故修）；新增 `start` 清 `streamedText`/`streamedReasoning`/`assistantOutcome` 与测试；P0-05/06 旧单测仍全过。
5. **界面去噪**：去掉助手 `#seq` 标签、重复的「复制」与「复制 Markdown」（保留单一复制 Markdown）；顶部去掉重复标题/cwd 大块，保留 TopBar 标题 + 紧凑事件/Session ID；live 状态条固定在列表上方，避免滚到底时看不到。
6. **HTML/协议安全**：所有链接先在纯解析器里按 http(s) 过滤，非法协议不生成 href；HTML 标签只作文本；未引入 WebView/JS 执行/远程图片抓取。

## 6. 诚实缺口与后续（不升级 P2 为通过）

**P2-01 缺口**：非完整 Block AST；未覆盖文件变更/交互审批/提问/摘要/附件/Todo/Plan 等专门卡；工具实时中间态、同名并发精确配对、未知块专门类型图标；分页前插锚点偏移恢复未做。

**P2-02 缺口**：无图片加载/全屏/换行切换/行号；公式、Mermaid、HTML 预览延后；高亮是轻量 lexer 非语法级；引用/列表嵌套语义简化；链接打开、代码折叠 >14 行、表格横滚终点、浅色/宽折叠/辅助功能/TalkBack/48vp 触区未设备验证或未达；复制仅 toast 未回读剪贴板；工具/推理无复制入口。

**P2-03 缺口**：无自动重连/断线注入实测；无 FPS/帧耗时与长会话/Emoji/长 Diff 压测；flush 全量重建可见模型而不是尾块局部失效；无 exact scroll anchor；旧页成功前插路径未在阅读器设备实测；`45ms` 是起测窗口而非性能结论。

**P2-04 仍只读占位**：发送/停止/多行 composer/草稿/键盘避让/模型/排队/图片语音等全部未开始；本轮所有真实 prompt 都是从 Host 用 P0-05 脚本发出，以验证「电脑端发消息 → 手机原生实时流」；手机端不能发送。dsh-Go 的再生成/分叉/版本切换/消息引用/编辑/语音/图片、审批提问交互卡等属于后续 P2-04/P2-05 或更后，不在本切片。

**建议**：红队按「只读切片」独立复核；若接受作为阶段展示，仅记录进展，不勾选 P2；后续先做 P2-01 Block AST + P2-04 Composer 闭环，再补 P2-02 图片/全屏/换行与无障碍触区，最后做 P2-03 性能测量与长会话。

## 7. 复现要点

```powershell
. .\scripts\env\activate.ps1
node --test tests/unit/*.test.ts                         # 91 pass
.\scripts\env\Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned
hdc -t 127.0.0.1:5555 install -r app\entry\build\default\outputs\default\entry-default-unsigned.hap
hdc -t 127.0.0.1:5555 shell "aa force-stop com.asmh1989.dshremote"
hdc -t 127.0.0.1:5555 shell "aa start -a EntryAbility -b com.asmh1989.dshremote"
# 打开列表第一项「对话阅读器就绪」；如需再触发电脑端真实消息（仅测试用，不要提交 owner-url/cookie）：
node tools/native-p05/prompt.mjs --session session-cd93f221-697e-4115-b83d-986506a8bf80 --text "请用约 300 字…" --wait-complete
```

证据时间线：17:50 首次构建并安装（旧迭代）→ 17:51–17:54 富 Markdown/气泡修复迭代 → 17:56 复制/链接/去噪迭代 → **18:00:13 最终 HAP 构建** → 18:00 安装并采集 `final-01..08`、`final3-02/03`、`final-14/15/16`、`ui/*`。`build.txt` 与 `unit-tests.txt` 为最终 HAP 对应的 18:00 构建/91 测试输出。
