# P2-01/02/03 只读对话阅读器切片 — 第二轮独立复核（red-verifier）

- **复核时间**：2026-12-18 18:42–18:5x +08（二轮；仅只读切片）
- **复核对象**：HEAD `a44f12168fe1d5fc246c93545bbf262091f4c0d7`（提交链 `4b067ee` → `2c52849` → `aedda11` → `a44f121`）
  - 首轮红队与回填：`2c52849`（17 files +1918/−1）
  - 修复：`aedda11`（7 files +181/−62，18:41:19；`ConversationView.ets` / `MarkdownView.ets` / `markdown.ts` / `conversation.ts` / `NativeWorkspacePage.ets` / 2 个单测）
  - 修复证据与 docs：`a44f121`（35 files +2036/−410，18:42:07）
- **修复 HAP**：`bd46c52e32d17a2e2854092c648e9e2aca75dae9e5af3ff4c3e0f1ae15a094af` / **3,019,911 B** / mtime **18:33:35.716 +08**；设备 `updateTime` **18:33:42.933 +08**（HAP mtime 后 7.217 s）。首轮 HAP `434669b8…` 已被取代，仅历史。
- **审计边界**：red 只读复核；不改作者代码/README/证据/manifest，不操作模拟器 UI、不发 prompt、不安装 HAP、不启停 Host；只读 hdc 允许。本轮写域仅 `docs/native-acceptance.md` 与 `artifacts/native/P2-01/red-audit/**`；未 commit。首轮所有 red-audit 文件未改。
- **首轮结论**（历史）：部分通过（有保留，仅只读切片）— 3 个 must-fix（P2-MUST-01/02/03）与低项 OPEN-52。
- **二轮结论**：**通过（有保留，仅只读切片）** — **P2-MUST-01 / 02 / 03 全部关闭**；无未关闭 must-fix；残余低项与保留缺口见 §5（OPEN-54/55）。**P2-01/02/03 完整项仍未通过；workspace 六个 P2 框保持 `[ ]`；P2-04 仍只读；P0/P1 结论未变。**

> 结论含义：仅指本只读对话阅读器切片（P2-01/02/03 的部分）达到“可演示、证据自洽、已知限制明确披露”的收口条件，不等于 P2 完成，也不把旧页成功前插、hidden-only 旧页设备造例、>14 行折叠、链接打开等未测项算作通过。

---

## 1. 结论摘要

| 项 | 首轮 | 二轮复核 | 判定 |
|---|---|---|---|
| P2-MUST-01 流式修补误伤字面 `*`/围栏代码/反引号 | 部分通过时未关闭 | 修复代码 + 测试 + PROBE 1–5c/10 + 真流 fix-live-05 / fix-stream-03/04；`repair` 只补半截链接与未闭合反引号，围栏/行内代码先屏蔽；未闭合强调不再投机样式 | **已关闭**；残余混合歧义见 OPEN-54 |
| P2-MUST-02 follow 快照后旧页/footer 陈旧 + hidden-only 误报 | 未关闭 | `flushConversationNow` 合并后重算 `hasMore`（单页 79/27/104 → footer「已到最早」且无旧页按钮）；`onTick` 改由可见行变化/流式正文/思考长度或状态驱动；new-content 两 dump 证实上翻与回底 | **已关闭**；真多页前插/锚点与 hidden-only 旧页设备造例仍未验证，已诚实披露 |
| P2-MUST-03 callId 配对文案失实 | 未关闭 | README/§9/workspace 五处用户可见口径统一为“按 speaker 工具名 LIFO 近似；callId 不参与 result 配对”；代码仍为名称 LIFO（已知限制）；`conversation.ts:7` 旧注释残留见 OPEN-55 | **已关闭**（用户面口径）；残余注释见 OPEN-55 |
| OPEN-52 低项 | 10 项 OPEN | L01/L02/L04/L05(部分)/L08/L09/L10 已修；L06 新内容 dump 已留（工具展开仍不可独立复核）；L07 manifest 已补；详见 §4 | **部分关闭**；残余并入 OPEN-54/55 |
| 二轮结论 | 部分通过（有保留） | **通过（有保留，仅只读切片）** | 待 lead 同步 docs/README/manifest 并提交收口 |

**无新增 must-fix。** 二轮发现 2 个保留低项（OPEN-54：parser/repair 边界；OPEN-55：文档/证据卫生与既有未测缺口）；均不阻断本只读切片的有保留通过，但 README:69 的宽泛措辞应在下一次 docs 提交中限定，或按 OPEN-54 方案修正后重测。

---

## 2. 独立事实（全部复核过）

### 2.1 提交/工作区/构建/测试

| 事实 | 值 | 复核 |
|---|---|---|
| 审计开始时 HEAD / 工作树 | `a44f121` / clean | 是 |
| 当前工作树（结束时） | tracked 仅 `M docs/native-acceptance.md`；untracked 仅本目录二轮新文件（首轮文件已 tracked） | 是 |
| 修复 HAP | `bd46c52e…` / 3,019,911 B / 18:33:35.716 | 独立重算 sha/size/mtime，与 `hap-facts.txt`/README 一致 |
| 独立增量构建 | `BUILD SUCCESSFUL in 1 s 390 ms`；33 tasks / 15 executed / 18 up-to-date；HAP **before=after** 完全不变 | `build-check-round2.txt` / `build-check-summary-round2.txt` |
| 作者构建记录 | 8 s 94 ms；33 tasks / 17 executed / 16 up-to-date；warnings 仅 getContext / may-throw / animateTo，无 error | `build.txt` |
| 独立单测 | **93 tests / 93 pass / 0 fail / 0 skipped**（markdown 12、conversation 10、stream 8） | `unit-tests-round2.txt` |
| 独立 design tests | 5/5 pass | `design-tests-round2.txt` |
| 作者单测 | 93/93/0 | `unit-tests.txt` |

### 2.2 设备只读事实（未触碰 UI）

- `hdc list targets`：仅 `127.0.0.1:5555`，无第二目标/5557。
- RenderService：render/physical **1320x2232**，active 1320x2232@60，power ON；WMS `dshremote0` 窗口 `[0 0 1320 2232]`。
- `aa dump -l`：Mission #55 `com.asmh1989.dshremote:entry:EntryAbility` `#FOREGROUND`，app `#FOREGROUND`。
- `bm dump`：versionName 0.1.0 / versionCode 1000000 / debug true / appSignType none；updateTime **2026-12-18 18:33:42.933 +08**（= HAP mtime + 7.217 s；首轮 18:00:21.956 已被取代）；firstInstall/install 字段只用于安装链核对，不写成当前修复安装时间。
- 440×744vp / density 3 沿用首轮 `device-facts.txt` + 本轮 1320x2232 交叉确认；本轮 hidumper 服务参数未再吐出 VirtualWidth/Density，**不写成 fresh DisplayManager 读取**。
- 手机当前停在修复 HAP 的富 Markdown 区域；本轮只读命令未发 UI 输入、未触发点击/滚动。

### 2.3 运行时会话（只读解码隔离 Host JSONL，`%TEMP%` 隔离目录）

- `38` zstd frames / `105` 行 = 1 header + **104 events，seq 0..103 连续**。
- event types：turn/start 11、step/start 11、user/message 17、assistant/message 11、turn/end 11 等。
- `extractHistoryView`：events **104** / user **11** / assistant **11** / reasoning **8** / hidden **82**；entries **30**（user 11、assistant 11、reasoning 8）；first visible seq **9**，last visible **101**。
- `planOlderPage(103, records, true, 6)` → **null**（records[0].seq=0）→ 单页夹具“已到最早”有数据依据。
- 与 `final-heading-quote` / `final-table-task` 头部 104/11/11/0/82 一致；无 cwd/路径/凭据打印。

### 2.4 截图 / manifest / UI dumps / prompt JSON

- **12 张截图，全部逐张人工审阅**（1320×2232；12 个字节哈希互异；无 P1 同字节图）：
  - `final-01-list.jpeg`：22 会话、顶部「对话阅读器就绪」、refresh 18:33·30ms。
  - `final-02-conversation-bottom.jpeg`：79 事件/8 用户/8 助手/0 工具/63 隐藏；footer「已到最早：共 1 页、79 条事件…」；无旧页按钮。
  - `final-05-new-content-button.jpeg`：104/11/11/0/82；上翻时「有新内容 · 回到底部」。
  - `final-07-tool-session.jpeg`：27/1/1/2/23；工具 read 完成；footer 27；无旧页按钮。
  - `final-08-copy-toast.jpeg`：同 07 + toast「已复制代码」。
  - `final-14-static-up.jpeg`：104 事件；列表、任务 ☑/☐、3×3 表格、ts 代码头。
  - `final-16-heading-quote.jpeg`：104 事件；h2/h3、粗/斜/行内代码/删除线/引用；**此图未显示 footer**。
  - `fix-02-after-jump.jpeg`：104；点击回底后底部；新用户 prompt 与回复；footer 104、无按钮。
  - `fix-live-03.jpeg`：85/9/8/0/68；`DSH 正在生成` + `思考过程 生成中 · 497 字`。
  - `fix-live-05.jpeg`：88/9/9/0/70；SQL 围栏 + 含字面 `2 * 3 = 6` 的 prose 答案；footer 88。
  - `fix-stream-03.jpeg`：93/10/9/0/74；streaming 中 `DSH 实时流 · 生成中`、`sql 生成中...`；footer 93。
  - `fix-stream-04.jpeg`：96/10/10/0/76；5 条有序列表、行内代码 `*`、`2 * 3 = 6`、`2 ** 3 = 8`、粗体总结；无旧页按钮。
- **旧构建图删除实况**：`git diff --name-status 2c52849 a44f121 -- 'artifacts/native/P2-01/*.jpeg'` = 删除 6 张（`final-03/04/06/15`、`final3-02/03`），修改 7 张，新增 5 张 → 保留 12 张。旧 6 张与 16/17/18 均不在工作树/提交树。**README:78 的“5 张”为笔误（实际 6），README:101 自己列了 6 个**（OPEN-55）。
- **manifest**：47 entries；**47/47 sha256+size 与磁盘全部匹配**；覆盖作者证据 + 首轮 red-audit（manifest 自身不列）；不含二轮 red 文件（待 lead addendum/更新）。preamble 称“所有 author screenshots/prompts/ui dumps 来自修复 HAP”，但含旧 `ui/older-click.txt`（18:05:59，首轮 79 事件历史；README 已标历史，文件内部无历史标记）→ OPEN-55。
- **UI dumps（7 份）**：
  - `ui/final-heading-quote.txt`（18:38:43）：104/11/11/0/82、第 1 页·32ms、footer 104 已到最早；无旧页按钮。`ui/final-table-task.txt`（18:39:00）：104；任务/表格/ts；footer 104。
  - `ui/footer-after-snapshot.txt`（18:33:55）：79/8/8/0/63、footer 79 已到最早、无旧页按钮。
  - `ui/tool-session.txt`（18:36:14）：27/1/1/2/23、`工具 · read 完成`、footer 27、无旧页按钮。
  - `ui/new-content.txt`（18:35:36）：104；新用户 `请只回复：修复后滚动锚点自检通过。` top **9631**、新助手 top **9931**、footer top **10126**；按钮 `id:468` top **1835**；上翻状态。
  - `ui/new-content-after-click.txt`（18:35:45）：104；新用户 top **1286**、助手 top **1586**、footer top **1781**；按钮消失 → 回底恢复跟随。
  - `ui/older-click.txt`：**18:05:59 首轮旧构建历史对照**（79→79、按钮消失、无 error）；**不能当修复 HAP 的“旧页成功”证据**；README 已标历史，manifest preamble 未例外。
- **prompt JSON（6 个 / 11 次真实 prompt；首轮 8 + 修复 3）**：全部 sessionId/origin/completed/error/timedOut/textSha256/textLength/prefix 字段自洽；answer 长度 `725 / 11 / 1388 / 108 / 12 / 562`；seq/range/baseline/stateAfter/elapsed 全部复核：
  - 首轮保留：`prompt-rich`（725，22..29）、`prompt-final-scroll`（11，54..61）、`prompt-final-stream3`（1388，71..78）。
  - 修复：`prompt-fix-literal-stars`（108，79..87→88；user83/asst85；4722ms）、`prompt-fix-stream-markdown`（562，88..95→96；user92/asst93；5231ms）、`prompt-fix-scroll`（12，96..103→104；user100/asst101；578ms）。
  - 早期 5 个 prompt 未保留 JSON；**README:76 称“仅在首轮 red-audit runtime 事实中有哈希/长度”不实**——首轮 `runtime-session-facts.txt` 只有事件类型/计数，没有 prompt hash/length（OPEN-55）。应按“未保留原文，仅截图/计数级证据”表述。
- **修复答案与实际流**：`prefix-sweep-round2` 扫 3 个修复答案的全部 682 个流式前缀：`repairStreamingMarkdown` 变化 124 次，全部为 `+ '`'` 或 `+ ')'`（`literal-stars` 1 次、`stream-markdown` 123 次、`scroll` 0 次）；0 异常、0 非预期改写。真实答案中字面星号位于行内代码，或独立 prose 段，**未覆盖** PROBE 5d 的混合情形。

### 2.5 二轮独立检查与泄漏

- 一致性/声明检查：`88` 项，`88` pass / **0 fail**；其中 residual-finding 断言（证明确有残余，不算验收通过）见 §5。
- 泄漏扫描（最终见 `leak-audit-round2.txt`）：全仓文本 **1138** 个、已知秘密值 **387** 个（仅作字面命中测试，不打印值）、`known-secret hits = 0`；P2 范围文本 **76** 个；high-risk **0**（baseline 0/new 0）；用户路径新出现 **0**（基线 `docs/native-capabilities.md:230` x1 + `docs/native-acceptance.md` x21 均为 pre-round2 既有；P2-01 目录 0）；截图 12 个，secret/path 字节命中 0、语义人工审阅 0 新泄漏；无旧/不安全截图残留；无 P1 同字节图。
- 人工逐张审阅未发现凭据或新真实本机路径；可见 P0 nonce / session UUID / Host `2.0.1.2:3092` / P0 工具会话为既有受控测试信息。`%TEMP%` 仅作占位。

---

## 3. MUST-fix 关闭依据

### 3.1 P2-MUST-01（流式修补误伤字面 `*`、围栏代码）→ 已关闭

**修复代码（`aedda11`）**：
- `repairStreamingMarkdown`：先 `stripInlineCode(stripFencedBlocks(out))` 得到 prose；仅在未闭合围栏时早退；只做两件事——补半截 `[label](url` 的 `)`、prose 中奇数反引号补一个反引号。**不再对 `*`/`**`/`_`/`~~` 做全文奇偶补全**（`markdown.ts:397–415`）。
- `parseInlineDepth`：删除流式未闭合强调的投机样式；未配对 marker 以字面 `buf += marker` 保留，闭合后成对渲染（`markdown.ts:261–283` 一带）。成对强调仍正常。
- 新增 markdown 测试：markdown 11→12，覆盖 `2 * 3`、`a * b + c`、`int *p`、`SELECT *`、`2 ** 3`、`**kwargs`、星号列表项、已完成围栏含 `*`/`**`/反引号、未闭合围栏、成对强调、半截/完整链接。
- 独立结果：`unit-tests-round2` 93/93；旧 PROBE 1–5 重跑均转正确（`behavior-probes-round2.txt`）：字面 prose 无 styled、无尾 `*`；`* 第一项` 为干净列表项；8 个围栏用例 `repair changed: false`、代码归 code、尾段 clean；未闭合围栏保持 code 到 EOF；`**粗体** 和 *斜体*` 正常。

**真实流/设备证据**：
- `fix-live-05`（88/9/9/0/70）：SQL 围栏 + prose 含字面 `2 * 3 = 6`，footer 88；无尾随标记/误强调。
- `fix-stream-03`（93/10/9/0/74）：streaming 中 `sql 生成中...`；`fix-stream-04`（96/10/10/0/76）：5 条有序列表 + 行内代码 `*` + `2 * 3`/`2 ** 3` + 粗体总结；均无旧页按钮。
- 修复答案全前缀 sweep：124 次 repair 变化全部只是补反引号/`)`，0 非预期（`prefix-sweep-round2.txt`）。

**保留（OPEN-54）**：
- **PROBE 5d**：同一段中字面 `*`/`**` 出现在成对强调之前时，naive `findClosing` 仍会错配：`计算 2 * 3 的结果，*重点* 说明` → 斜体 ` 3 的结果，`、尾 `重点*` 字面；`2 ** 3 = 8 和 **粗体**` → 粗体 ` 3 = 8 和 `、尾 `粗体**`；`**kwargs 和 **粗体**` 同理。**这是首轮既有 parser 简化（无 delimiter flanking），不是 `aedda11` 新引入的 repair 回归**；但 README:69 的“未闭合 `*` 等不再错误斜体/加粗”在混合上下文中过宽，需限定或后续加 flanking 规则 + 测试。
- **PROBE 5e**：prose 中单个转义反引号（`\``）会被奇数反引号修补补出额外尾反引号（`反引号 \` 示例` → 多一个 `` ` ``）；低概率边角，完整最终解析不受影响；建议 `stripInlineCode` 忽略转义反引号。

### 3.2 P2-MUST-02（旧页/footer 陈旧 + hidden-only 误报）→ 已关闭（单页与代码层）；旧页成功路径保留披露

- `NativeWorkspacePage.flushConversationNow`（`aedda11` 后 `:805–832`）：合并 follow 记录后，若 `historyHasMore && historyRecords.length > 0`，以 `planOlderPage(historyThroughSeq, historyRecords, true, HISTORY_PAGE_SIZE)` 重算；`null` → `historyHasMore = false`。`loadOlderHistory` 在 plan null 时也早退置 false（`:1035–1040`）；older merge 后仍重算（`:1089–1095`）。`convTick` 仍只 flush + older 合并两处（`:832`、`:1097`）。
- `ConversationView.onTick`（`aedda11` 后 `:71–106`）：`hasPrev = lastCount>0`；`olderPrepended = hasPrev && count↑ && first < lastFirstSeq`；`visibleChanged = !hasPrev || count 变 || first/last seq 变`；`streamChanged = streaming 状态/正文长度/思考长度变`；先更新缓存；olderPrepended → `autoFollow=false` 并 return；`!visibleChanged && !streamChanged` → no-op；autoFollow → 50ms scrollEdge Bottom；否则 `hasNew=true`。不再用 `entries.length >= lastCount` 推断“追加”。
- 独立单页证据（全部修复 HAP）：
  - 79 事件（`footer-after-snapshot` 18:33:55 + `final-02`）：footer 79「已到最早」、无旧页按钮、无残留「还有更早…」/error。
  - 27 事件工具会话（`tool-session` 18:36:14 + `final-07`/`08`）：footer 27、`工具 · read 完成`、无按钮。
  - 104 事件（`final-heading-quote`/`final-table-task`/`new-content`）：footer 104、无按钮。
  - 上翻 + 新内容（`new-content`）：新用户 top 9631、助手 9931、按钮 id:468 top 1835；点击后（`new-content-after-click`）回底 1286/1586/1781、按钮消失；`fix-02-after-jump` 同状态。
  - `PROBE 11`（源码镜像、非执行 ArkUI）：初始 visible load → scroll-bottom；hidden-only same entries → no-op 且不置 hasNew；visible older prepend → `olderPrepended`、autoFollow=false、无 hasNew；上翻后 visible append / 流式正文长度变 / 推理长度变 → hasNew；到底后 visible append → scroll-bottom。
- 未回归：Grep 确认无 `entries.length >= lastCount` 旧判断；`onTick` 只在可见行变化或流式变化时动；`convTick` 不因 hidden-only 增加。
- **保留**：真多页成功前插、旧页首可见键/锚点恢复、hidden-only 旧页/隐藏 live 事件的**真设备造例**仍未验证（follow 快照一次给全量；README/§9/workspace 已如实披露，不再声称实测）；L03 仅代码层/PROBE 11 支撑。旧 `ui/older-click.txt` 是首轮历史，不是修复 HAP 的成功旧页证据（已披露）。
- **低风险备注（OPEN-55）**：`visibleChanged` 只看 count/first/last；若同 keyset 的既有记录内容在无流式长度/状态变化下被替换，不会触发 scroll。当前 live 流中未观察到该形态（流式变化走 `streamChanged`，新增走 seq），但无 ArkUI 层自动化测试；后续可加真实组件测试。

### 3.3 P2-MUST-03（callId 配对文案失实）→ 已关闭（口径）；代码注释残留 → OPEN-55

- 用户可见口径统一：README:8/32/48/49、`docs/native-capabilities.md` §9、`docs/native-workspace.md:117` 均为 **“按 speaker 工具名 LIFO 近似配对；callId 不参与 tool-result 配对；同名并发结果按调用序到达会互换（已知限制）”**；旧“按名称/callId 精确配对”表述已从这三份删改。
- 代码仍按 speaker 名称 LIFO（`conversation.ts:156–162`），未比较 callId；`PROBE 6` 仍复现同结果按调用序互换、逆序正确；`PROBE 7` 孤儿结果仍独立卡。**这是已披露的已知限制**，不要求本切片实现精确配对；README:49/53、capabilities:321 列 P2-01 完整项。
- **残余（OPEN-55）**：`conversation.ts:7` 顶部注释仍写 “tool calls and their results are paired by name/callId”，与 README:118 / capabilities:333 宣称“代码注释已统一”矛盾；另 README:118 的 `final-04` 纳入索引亦不实（见 §5）。均不影响用户面口径关闭。

---

## 4. 低项 L01–L10 逐项复核

| 项 | 修复情况 | 二轮判断 |
|---|---|---|
| L01 流式代码块显示无效果「收起」 | `MarkdownView` 只在 `codeLines() > 14 && !streaming` 渲染标签；`codeExpanded ? '收起' : '展开 N 行'`；流式 `displayedCode` 仍全显 | **已关闭**（静态/构建）；>14 行真实折叠未设备测，保留 |
| L02 表头链接不可点 | 表头 span 加 code/href 颜色、下划线、`.onClick(() => this.tapLink(span.href))`；数据行仍可点 | **已关闭**（静态）；链接打开未设备实测，保留 |
| L03 hidden-only 误报「有新内容」 | `onTick` 改 visibleChanged/streamChanged 驱动；hidden-only 不再置 hasNew | **代码层关闭**；无真设备 hidden-only 旧页造例，保留披露（OPEN-55） |
| L04 流式尾部重复（跨 notice） | `conversation.ts` 去重改为从尾部向前扫描至 user，找当轮已提交 assistant 的 `finalText` 包含/等于 trimmed；conversation 9→10 测；PROBE 8 duplicate=false | **已关闭** |
| L05 `spanKey` 缺 href/image | `spanKey` 已纳入 `-h<href>` / `-img`；**仍未纳入文本哈希/文本** | **部分关闭**；同长度文本替换的理论复用风险保留（OPEN-55） |
| L06 新内容交互不可复核 | `ui/new-content.txt` / `ui/new-content-after-click.txt` 已留（9631/9931/1835 → 1286/1586/1781、按钮消失）；工具展开仍不可独立复核 | **已补证据**；工具展开仍保留披露，未计入通过 |
| L07 缺 manifest | `manifest.txt` 47 entries，本轮 47/47 哈希/大小匹配；12 图/6 JSON/7 dump/首轮 red-audit 均在列 | **已关闭**；manifest 未含二轮 red 文件、preamble older-click 例外见 OPEN-55 |
| L08 MarkdownView 旧注释 | 已改为 `UIAbilityContext.openLink` + 失败复制；无旧 “taps copy” | **已关闭** |
| L09 「全程无误报」绝对措辞 | README/§9 改为「所保留流式快照未见误报」等 | **已关闭** |
| L10 字数表述 | README 改为「prompt 约 700 字，实际回答 1388 字符」 | **已关闭** |

---

## 5. 二轮残余（OPEN-54 / OPEN-55，均为保留项，不新增 must-fix）

### OPEN-54（低–中；后续 P2-02/03，保留）：parser/repair 边界

1. **同段字面星号 + 后文成对强调**（PROBE 5d）：`parseInline` 的 `findClosing` 是朴素最近匹配，无 delimiter flanking/左右边界规则。字面 `*`/`**` 出现在成对强调之前时会误配并留下尾随星号（示例见 §3.1）。首轮 parser 同样如此，不是 `aedda11` 回归；但 README:69 的“未闭合 `*` 等不再错误斜体/加粗”只在**孤立出现**或**在行内代码/围栏中**成立；实测用词应限定，或后续给 `parseInlineDepth` 加简单 flanking（开/闭 marker 的空白/标点边界）并补测试。**建议至少同步 README:69/§6 已知限制。**
2. **转义反引号**（PROBE 5e）：prose 中 `\`` 被 `stripInlineCode` 当作普通未配对反引号，流式修补多补一个尾反引号；建议反引号奇偶/屏蔽逻辑忽略转义，或最后再把转义排除。低概率边角，不影响最终解析。
3. 上述均不影响已保留修复答案的实际证据（全部前缀 sweep 无非预期改写）；不阻断本切片通过，但应在 P2-02/03 完整项前修或明确声明。

### OPEN-55（低；文档/证据卫生 + 既有未测缺口，保留）

**文档/证据小错（由 lead 在收口 docs 提交修；red 不改作者 README/manifest）**：
- `conversation.ts:7` 顶部注释仍是 “paired by name/callId”；README:118 / capabilities:333 “代码注释已统一”不实。
- `README.md:152` 末尾有字面 `*** End Patch` 补丁残留。
- `README.md:78` 说“5 张旧构建截图已删除”，实际 6 张（README:101 自己列 6）；`README.md:119` 称 `final-04` 已在清理/重拍后纳入索引，但 `final-04` 已删除、仅 `final-16`/`ui/final-heading-quote` 存在。
- `README.md:84` 称 `final-16` “104 事件头部也显示已到最早（当时底部）”，该图未显示 footer（dump 显示 footer 在下方）；措辞应改。
- `README.md:76` 早期 5 个未保留 prompt “仅在首轮 red-audit runtime 事实中有哈希/长度”不实（首轮 runtime 事实无 prompt hash/length）；改为“未保留 JSON，仅截图/计数级证据”。
- `manifest.txt` preamble 说所有 ui dumps 来自修复 HAP，但包含 18:05:59 首轮历史 `ui/older-click.txt`（文件内部无历史标记；README 已标）；建议在 manifest 加 exception 或在文件首行加历史标；同时 manifest 47 entries 未含二轮 red-audit 新文件（lead 可 append `red-audit/*-round2*` 或注记）。
- README/§7/§8、`docs/native-capabilities.md` §9 标题/§9.1 末尾“待二轮”、`docs/native-workspace.md:117` 的“待二轮”仍是旧状态；lead 收口时同步为二轮结论并更新 manifest。
- `spanKey` 仍未含文本哈希（L05 部分）；若 Text 长度相同、href/image/flags 相同而内容变化，ForEach 复用风险理论存在；当前未证，建议 P2-02 后续补 text hash。
- `onTick` 同 keyset 内容替换不触发 scroll（§3.2 备注）；无 ArkUI 自动化测试。

**既有未测/不可复核（README/§9 已披露，不因通过而消失）**：
- 真多页旧页成功前插、首可见键/偏移锚点恢复；hidden-only 旧页/隐藏 live 设备造例。
- 工具调用/推理**展开**参数与结果目前不可独立复核（只有 lead 首轮终端摘录；README:102 自述）。
- >14 行真实折叠、链接打开、剪贴板回读、自动重连/断线注入、>1 页翻页、FPS/帧耗时/长会话/Emoji/长 Diff、浅色/宽折叠/字号缩放/TalkBack/48vp 触区。
- P2-01/02/03 完整范围（Block AST、文件变更/审批/提问/Todo 等卡、附件、图片渲染、Composer/P2-04 等）未做；**P2 六框 `[ ]`**。
- 全部既有证据以单页 79/27/104 夹具为主；follow 快照一次给全量，不能把单页“已到最早”当多页前插已验证。

---

## 6. 证据与泄漏复核

- **泄漏**：最终 `leak-audit-round2.txt`：全仓文本 1138 个，已知秘密值 387 个，命中 **0**；P2 范围 **76** 文本，high-risk 0（base 0/new 0），用户路径新出现 0；截图 12 个，secret/path 字节 0、人工逐张审阅 0 新泄漏；无旧 6 图、无 16/17/18 图、无 P1 同字节图；`duplicateP2ScreenshotGroups = []`。
- **基线路径**：`docs/native-capabilities.md:230` x1、`docs/native-acceptance.md` x21（均 pre-round2 既有，new 0；`docs/native-acceptance` 的既有路径是首轮/历史披露；本轮新增文本没有新的真实本机路径字面）。P2-01 目录 0。
- **证据卫生**：47/47 manifest hash/size 匹配；12 jpeg 1320×2232；6 prompt JSON 自洽；7 dumps 时间/计数/footer/坐标核对；旧图删除实况 6 删/7 改/5 增；首轮 16 个 red-audit 文件未改。二轮新增文件未在 manifest（待 lead 收口）。
- **独立边界**：本轮未调用 Host RPC、未发 prompt、未安装 HAP、未操作模拟器 UI、未启停 Host；只读 hdc；未改作者代码/README/manifest。`build`, `unit`, `design`, `hdc`, JSONL decode, manifest hashing 均本地只读/独立重跑。

---

## 7. 二轮产物索引（均在 `artifacts/native/P2-01/red-audit/`）

| 文件 | 内容 |
|---|---|
| `review-round2.md` | 本报告 |
| `consistency-checks-round2.cjs` / `.txt` / `independent-facts-round2.json` | 独立一致性/声明断言（88 项，88 pass/0 fail；含 residual-finding 证明） + 事实 JSON |
| `behavior-probes-round2.mjs` / `.txt` | MUST-01 修复后 PROBE 1–5c/5d/5e/6/7/8/9/10/11/12；5d/5e 残余复现 |
| `prefix-sweep-round2.mjs` / `.txt` | 3 个修复答案全部 682 个流式前缀：124 次仅补 `` ` ``/`)`，0 非预期、0 异常 |
| `unit-tests-round2.txt` | 93/93/0（markdown 12、conversation 10、stream 8） |
| `design-tests-round2.txt` | 5/5/0 |
| `build-check-round2.txt` / `build-check-summary-round2.txt` | 独立增量 build 1 s 390 ms；HAP before=after 未变 |
| `device-facts-round2.txt` | 只读 hdc 事实（5555 / 1320x2232 / 前台 / updateTime 18:33:42.933 / +7.217 s） |
| `runtime-session-facts-round2.mjs` / `.txt` | 只读 JSONL 解码：38 frames / 104 events / 11+11 / hidden 82 / entries 30 / plan null |
| `leak-audit-round2.cjs` / `.txt` / `.json` | 二轮泄漏/证据卫生扫描（1138 文本、387 已知值、0 命中、12 图、0 新路径/高风险） |
| `round2-artifacts.sha256` | 本轮 red-audit 产物哈希清单（不含本清单自身；供 lead 收口/追加 manifest 参考） |

首轮产物（`review.md`、`behavior-probes.*`、`leak-audit-p2.*`、`runtime-session-facts.*`、`unit-tests.txt`、`design-tests.txt`、`build-check.txt`、`build-check-summary.txt`、`device-facts.txt`、`independent-facts.json` 等 16 个）均未改，保留历史。

---

## 8. 给 lead 的收口建议

1. **按“通过（有保留，仅只读切片）”二轮结论收口**；不勾 P2-01..P2-06 任何框，不改 P2-04 只读、P0/P1 结论。
2. 同步 docs/README（red 写域外，需 lead 做）：README §7/§8 二轮结果与 manifest 例外/二轮产物、`docs/native-capabilities.md` §9 标题/§9.1 状态、`docs/native-workspace.md:117` 的“待二轮”；优先修 OPEN-55 小错（`*** End Patch`、5→6、`final-04`、final-16 措辞、early-5 hash 说法、`conversation.ts:7` 注释），并至少在 README:69 加“混合同段字面星号+成对强调”限定（或按 OPEN-54 加 flanking 修复重测）。
3. manifest 加入本轮 red-audit 新文件（或注记 47 entries 仅到 a44f121），并将 `ui/older-click.txt` 标成首轮历史 exception；不覆盖首轮 16 个 red-audit 文件。
4. 本 red 二轮回填 `docs/native-acceptance.md`（§0/§4H.8/§5/§6C/§7/§8）**未 commit**；请 lead 审阅后与 docs 修正一起提交。提交前请确认 `git status` 只有 `M docs/native-acceptance.md` + 本目录新文件；不要把本轮 red 文件误标为作者证据。
5. 后续 P2 完整项再开：OPEN-54 parser/repair 边界、OPEN-55 文档/证据卫生与未测缺口（旧页成功前插/锚点、hidden-only 旧页、工具展开、折叠/链接/触区/重连/性能等）。

---

**最终判定（red，二轮，仅只读切片）：通过（有保留）**。P2-MUST-01/02/03 已关闭；OPEN-54/55 保留；P2-01/02/03 完整仍未通过。**未 commit，待 lead 收口。**
