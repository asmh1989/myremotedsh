# P2-05c / P2-05 — 工具卡结果预览与复制（P2-05 切片；实验预览；不勾 P2-05）

> **状态（FINAL RECORD；本提交；仅切片；不计完成；作者证据 2026-12-20 08:19–08:21:34 +08）**：**链：feat `8655a05` → author v1 `1833d76576b4825f9754229639bc4d7fd625ce23`（2026-12-20 08:21:34 +08；manifest 27 rows/28 files）→ red 复核窗口 08:27–08:38（`checks.txt` generatedAt `2026-12-20T00:37:57.763Z`）`reviewed, PASS`（有保留，仅切片；must-fix 0；R-L1/R-L2/R-L3 接受为 low；D-1–D-4 由 closure 修）→ lead closure `7944f6ebf7ccf0cbe5298024e97792f01474f7cd`（2026-12-20 08:48:12 +08；18 files +1597/−50；D-1–D-4 已修；red-audit 9 原样；manifest 36 rows/37 files = 27 author + 9 red + manifest）→ red closure-check（generatedAt `2026-12-20T00:53:07.913Z`）`closure checked, PASS`（9/9 pass，0 fail；must-fix 0；C-1 doc-only 已修）→ final record（本提交；red-audit 11 原样；manifest 38 rows/39 files = 27 author + 11 red + manifest）**。仅 P2-05 切片；**不计 P2-05 完整 / P2-04 完成**；P2/P1-05 复选框保持 `[ ]`；不默认 native；**P0 已于 2026-12-20 §4AB 重评收口，但 P0 完成不等于可默认 native**。在 P2-05a/05b 之上新增**工具结果可读性**：折叠子卡显示单行结果预览（`结果：…` / `错误：…`，空白压平、正文≤96 字（实为 UTF-16 码元；R-L1 接受）、超长加 `…`；空结果显式 `（空结果）`；未完成/无结果什么都不显示、不伪造完成），预览行右侧 `复制结果`（点击复制并 toast `已复制结果`）；展开卡 `参数`/`结果` 标题行新增 `复制参数`/`复制结果`，保留原 `调用 ID`、参数、结果全文与展开行为。**view/pure helper only**：不改模型/配对/五态/流式/自动跟随/Composer/Group 规则。**1 build / 1 install / 1 cold start**：HAP `af70419d…` / 4,075,363 B / 08:19:08.518；6 捕获 08:19:22–08:19:54 全 build1（6 JPEG+6 XML 1320×2232/6 唯一）；单测 **261/261（25 文件）**、focused **24/24**；Host 环境中断约 15h 后重启（同 runtime `%TEMP%\dsh-native-p04`/2.0.1.2:3092），打开 B 触发隐藏 restore 元事件（B events 119→120、hidden 86→87；user 7/assistant 5/tool 14 不变），home 相对昨日基线 52 同/5 变（非零写入，已披露）；leak-scan closure 重跑 20 文本 / 0 新高危 / 既有基线 13 行（caps 1 + acceptance 12，均 verbatim 于 baseline `3d6cb5b`；D-1/D-3）。**未改源码/tests/HAP/6 捕获/red-audit；D-1–D-4 已修；R-L1–R-L3 接受为 low；不计完成。**

## 1. 实现
- `conversation.ts` 新增 export `toolResultPreview(tool: ConversationTool | null, maxChars = 96): string`：`tool===null || !hasResult` → `''`（未完成不显示，不发明结果）；`result` 经 `replace(/\s+/g, ' ').trim()` 压平；错误结果前缀 `错误：`，成功 `结果：`；`flat.length===0` → `结果：（空结果）`/`错误：（空结果）`；超过 `maxChars` → `label + substring(0,limit).trim() + '…'`；`maxChars<=0` 回退 96。纯函数，无 RPC/状态。
- `ConversationView.ets` 工具分支：
  - 折叠态（`!expanded && tool!==null && toolResultPreview(tool).length>0`）：头部折叠行之下新增单行预览 `Row`：`Text(preview)`（11fp、单行 ellipsis、错误用 error 色）+ `复制结果` 可点文本；点击走已有 `copyText(tool.result, '已复制结果')`（`pasteboard` + toast），**不与头部展开点击嵌套**（预览行在头部 Row 之外）。无结果/运行中不渲染预览行。
  - 展开态：`参数` 标题行右侧加 `this.CopyAction('复制参数', this.item.tool.args)`；`结果`/`错误结果` 标题行右侧加 `this.CopyAction('复制结果', this.item.tool.result)`（既有 CopyAction → `copyText(..., '已复制')`）；参数/结果全文、`调用 ID`、顺序（callId→参数→结果）不变。
  - 未改：ConversationRow 其它分支、ToolGroupRow、模型/配对/五态、流式/自动跟随、Composer、Markdown、Composer、状态。无新文件/依赖/RPC/Host 写。
- 限制：预览只显示单行（正文≤96 字、空白压平）；完整结果仍在展开卡参数之后（长参数仍把结果推到视口下方，Capture 05 未入结果区）；剪贴板内容未独立粘贴/读取验证（toast `已复制结果` 证明 handler 执行）；错误/空结果预览、超长截断仅单测；无 live pending 预览；不改 P2-05 问题/审批等未做项。

## 2. 测试
`tests/unit/conversation.test.ts` +1 P2-05c 用例（总 **261/261（25 文件）**、focused **24/24**）：多行/空白归一 → `结果：first line second line`；error → `错误：boom`；空结果 → `结果：（空结果）`；null → ''；长结果按 maxChars=20 截断 `结果：AAAA…` 并保证默认 ≤96+label+…；pending 无结果 → ''；静态接线断言预览条件、`复制结果`、`CopyAction('复制参数')`、`CopyAction('复制结果')`、`copyText(... '已复制结果')`。既有 260 测试全过；日志 `unit-tests.txt`、`tool-result-focused.txt`。

## 3. 构建 / 安装 / 设备
- **1 build / 1 install / 1 cold start**：build1 全程唯一构建；`BUILD SUCCESSFUL in 11 s 320 ms`；`CompileArkTS 7 s 812 ms`；33 tasks（17 executed/16 up-to-date）；9 既有 ArkTS warning（`ConversationView.ets:318:43`，P2-05b 317→318 因 +1 import；PairingApi 34:36/35:25、MarkdownView 128:43/148:23、NativeWorkspacePage 858:5/867:5、Index 95:23/187:23）+ No signingConfig；无 ERROR；**HAP `af70419df0e8a5368f15d0b228ae52f1cebedfa411a52cc1e20a1d587473d002` / 4,075,363 B / 2026-12-20 08:19:08.518**。
- install 08:19:14.198–08:19:14.990；updateTime `1797725954312` = **08:19:14.312**；firstInstallTime `1797501348643` 不变；coldstart 08:19:15.347–08:19:16.036；Mission **#35**（模拟器重启后 mission 编号重置，不可与昨日 #228 比较）；build1 后未再构建/安装/冷启动。
- **环境重启披露**：距上次约 15h 后，模拟器 `dsh_remote_api26` 重新启动（existing instance，hdc `127.0.0.1:5555`）；Host 2.0.1.2:3092 原未监听，lead 用 `tools/e2e/start-dsh-web.mjs --host 2.0.1.2 --port 3092 --runtime %TEMP%\dsh-native-p04` 重启同一隔离 runtime（约 08:17:52；owner-url 未读/未打印；app 已保存配对沿用；列表 24/2/18）。**这是 Host 重启，不再声称“Host 未启/未重启”**；重启后仅打开/查看 B，无 prompt/Toggle/草稿/模型/Preset/rename/archive 写。
- 设备动作：冷启动、打开 B (645,1953)、展开分组摘要 (250,966)、点首卡 `复制结果` (1116,1191)、展开首子卡头部 (250,1105)、返回 (189,359)。A 未点；无 prompt/steer/stop/remove/edit/rename/model/preset/workspace/Toggle/draft/Asset Store。
- **closure / final 记录**：lead closure `7944f6e`（2026-12-20 08:48:12；18 files +1597/−50；manifest 36 rows/37 files）与 final record（本提交；纳入 red closure-check 2 文件；manifest 38 rows/39 files）均只改 docs/evidence/manifest；未再 build/install/设备/Host，HAP/6 捕获/设备证据不变。red closure-check（generatedAt `2026-12-20T00:53:07.913Z` = 08:53:07 +08）**`closure checked, PASS`，9/9 pass，0 fail，must-fix 0**；C-1 doc-only 已在本 final 修。

## 4. 最终 6 捕获（全 build1；6 JPEG+6 XML；全 1320×2232；6/6 唯一；无 PNG）
| # | 文件 | XML / JPEG mtime (+08) | JPEG / XML B | JPEG sha prefix / XML sha prefix | 实见 |
|---|---|---|---|---|---|
| 01 | `01-coldstart-list` | 08:19:22.342 / 23.108 | 202,407 / 84,811 | `9ce28059e57b9760` / `f88d6588e0bede00` | 冷启动列表：共 24 会话 · Host 项目 2 个 · 未分组 18；`刷新于 12-20 08:19 · 39 ms`；B 行存在 |
| 02 | `02-b-open` | 08:19:25.962 / 26.777 | 146,393 / 84,716 | `c750ff57bdf024b8` / `6c9deecda35bec5e` | 打开 B：`事件 120 · 用户 7 · 助手 5 · 工具 14 · 隐藏 87`；`第 1 页 · 48 ms`；`思考过程` @809；`工具 · pwsh ×2` @966 + `完成 2` + `展开`；下方 user bubble + 回复 |
| 03 | `03-group-expanded` | 08:19:33.419 / 34.251 | 157,558 / 97,035 | `d14a13e809871403` / `f6a4cd610699a7b4` | 点摘要 (250,966) → `收起`；首子卡 `工具 · pwsh` @1105 + 完成 + 展开；首条 **XML 辅助全文（100 UTF-16 码元）**：`结果：P1: 200 P2: 193 P3: 200 P4: 202 P5: 212 P6: 221 P7: 204 P8: 193 Total: 1625 [stderr] InvalidOper…` @594,1191；**JPEG 目视可见前缀**：`结果：P1: 200 P2: 193 P3: 200 P4: 202 P5: 212 P6: 221…`（`maxLines(1)` + ellipsis 在屏宽处提前裁切）；`复制结果`(clickable) @1116,1191；`思考过程` @1325；第二子卡 @1458 + 完成 + 展开；次条 **XML 辅助全文**：`结果：P1: 223 P2: 225 P3: 225 P4: 226 P5: 224 P6: 221 P7: 229 P8: 227 Total: 1800 [stderr] InvalidOper…` @594,1544；**JPEG 目视可见前缀**：`结果：P1: 223 P2: 225 P3: 225 P4: 226 P5: 224 P6: 221…`；`复制结果` @1116,1544；user bubble @1685 |
| 04 | `04-copy-result-toast` | 08:19:38.928 / 39.738 | 161,557 / 98,338 | `e942d6ea789ab900` / `599afcca7fe2af7e` | 点首卡 `复制结果` (1116,1191)：**toast `已复制结果` @660,1854**（a11y 树两处）；预览/复制按钮仍在；未独立读剪贴板内容 |
| 05 | `05-card-expanded` | 08:19:44.334 / 45.105 | 197,574 / 96,275 | `a8e4eb52e031e896` / `926e52dee5d51a27` | 点首子卡头部 (250,1105) → 子卡 `收起`；`调用 ID` @1177、`call_324881207fca483c9d8081e4` @1235、`参数` @1307、**`复制参数`(clickable) @1134,1307**；结果/`复制结果` 在长参数下方视口外（04 已证预览行复制） |
| 06 | `06-final-list` | 08:19:54.292 / 54.984 | 202,004 / 84,265 | `e28d4086227b4cbc` / `7ae37c0d4b0e1762` | 返回列表：24 会话/2 项目/18 未分组；`刷新于 12-20 08:19 · 38 ms`；B 标题不变；无 prompt/队列/草稿/Toggle |

注（D-4 更正）：本表「实见」以 JPEG 像素可见为准；03 的 XML `text` 辅助节点保存 100 UTF-16 码元完整预览，但屏幕单行 ellipsis 在 `P6: 221…` 处提前裁切（两条均同）；不可把 XML 全文当作屏幕可见全文。复制按钮传 `tool.result` 原文，XML 只证明预览文本，不能证明剪贴板内容。

## 5. Host / home / 写入披露（不再声称零写入）
- 重启 Host 后 app 配对沿用，B 可读；列表 24 会话、2 Host 项目、18 未分组。**B 打开后显示事件 120 / 用户 7 / 助手 5 / 工具 14 / 隐藏 87**（昨日 P2-05b 基线 119/86）：隐藏事件 +1，普通消息/工具计数不变；与 Host 重启后打开会话触发隐藏 restore 元事件（如 `session/end-seed`）一致；未逐条解码确认类型（red 已作只读核对）。
- `home-stat-after.json`（stat-only，57 文件；不读/不哈希内容）相对 P2-05b 基线：**52 同 / 5 变**（`home-stat-diff.txt`）：`profiles/web/cordis.yml` size 同 223、mtime 08:17:52（Host 重启）；A `session-814ba92c…` log 26,435→26,516 B（+81 B，mtime 08:18:32）与 projcache mtime；B `session-a2962f22…` log 174,503→174,585 B（+82 B，mtime 08:19:23）与 projcache mtime。**A 在本次点按中未打开（08:18:32 首次 app 重启时变；不是 P2-05c 点按造成）**；`.credentials.yaml` stat 未变、内容从不读取/不哈希；不声称零 Host 写/零 home 变化；无 prompt/内容写入 RPC、无新 Host 快照/无 helper pairing。

## 6. 已知限制（red 已复核；R-L1–R-L3 接受为 low）
- 结果预览单行 96 字、空白压平；完整结果仍排在参数之后（长参数视口外）；`复制结果` 剪贴板内容未独立粘贴/读取（toast 仅证明 handler）；错误/空结果/超长预览、无结果不显示仅单测（设备 B 两条均成功且有输出）；无 live pending/失败注入；不改分组摘要（摘要不显示预览）；无 preview 独立展开态/持久化；`toolResultPreview` 每次 build 调用（纯计算）。
- Host 重启/模拟器重启/15h 间隔/Home 5 变/隐藏事件 +1 必须计入披露；不能沿用“Host 未启/未重启”措辞；Mission #35 为新 emulator 编号。
- P2-05 完整（问题单选/多选/文字/跳过、Agent 审批转电脑提示、跨名/全局分组、耗时/重试/取消等）仍未做；P2-04 完整、P1-05、P2-06 未完成；P2/P1-05 框 `[ ]`；不默认 native；仅切片。
- **red 接受为 low、不改代码/HAP（留待后续统一重建）**：**R-L1** `toolResultPreview` 按 UTF-16 码元 `length`/`substring(0, limit)` 截断（96 是码元不是 Unicode 码点），非 BMP 文本在边界可能拆代理对；非整数/`Infinity` `maxChars` API 边界未校验（UI 默认路径不受影响）。**R-L2** 新复制控件约 156×63 px ≈ 52×21vp 小触区、无独立可访问描述，沿用 `CopyAction` 既有小字模式；TalkBack/大字体未设备验证。**R-L3** 折叠成功 toast `已复制结果`，展开 `CopyAction` 成功 toast `已复制`（均为成功文案）；展开卡两个新复制按钮只有静态接线/单测，未设备点按。
- **D-1/D-2/D-3 closure**：leak-scan 改为 6 张 build1 JPEG、相对 P2-05b 基线 52 同/5 变；状态时间改 author v1 08:21:34 并移除 `leak 待跑`；scanner 纳入 `docs/native-acceptance.md`（20 文本、0 新高危、既有基线 13 行，其中 acceptance 12 行是 baseline `3d6cb5b` 逐行一致的既披露路径；秘密检测规则不变、不加载秘密值）。
- **red closure-check（generatedAt `2026-12-20T00:53:07.913Z`）**：对象 closure `7944f6e`；**`closure checked, PASS`，checks 9/9 pass，0 fail，must-fix 0**；新增 `red-audit/closure-check.mjs`、`closure-check.txt` 原样；唯一 C-1 doc-only low（closure 摘要把 red 时间写成 08:34–08:35，实际复核窗口 **08:27–08:38**、`checks.txt` generatedAt `2026-12-20T00:37:57.763Z`；本 final 已统一修正，未改 red 原文）；其余 D-1–D-4 已关闭，R-L1–R-L3 低项接受，无代码/HAP 变更。

## 7. 提交链（FINAL RECORD state）
- 基线 `3d6cb5b4ce868f956e8be28b5c3cde88490545d6`（P2-05b final record，2026-12-19 17:19:59；P2-05a/05b 历史不改）
- feat `8655a055f61e481c6e82aebc1837fa3cba7dfd57`（2026-12-20 08:20:11；3 files +105/−6：conversation.ts、ConversationView.ets、conversation.test.ts）
- author v1 证据 **`1833d76576b4825f9754229639bc4d7fd625ce23`**（2026-12-20 08:21:34 +08；docs/evidence + P2-05c 证据 + manifest；manifest 27 rows/28 files；parent `8655a05`）。
- red 独立复核（**复核窗口 08:27–08:38 +08**；`checks.txt` generatedAt `2026-12-20T00:37:57.763Z`）：**`reviewed, PASS`（有保留，仅切片；must-fix 0）**；D-1–D-4 为 doc/evidence low，由 closure 修；R-L1/R-L2/R-L3 接受为 low；首轮 `red-audit/` 9 文件原样。
- **lead closure `7944f6ebf7ccf0cbe5298024e97792f01474f7cd`**（2026-12-20 08:48:12 +08；18 files +1597/−50；9 M + 9 A）：仅 docs/evidence/manifest 收口；纳入 `red-audit/` 9 文件原样；修 D-1–D-4；重跑 leak-scan；manifest **36 rows/37 files = 27 author + 9 red + manifest**；未改源码/tests/HAP/6 捕获 raw 日志/既有 red-audit 内容。
- **red closure-check**（generatedAt `2026-12-20T00:53:07.913Z` = 08:53:07 +08；对象 closure `7944f6e`）：**`closure checked, PASS`，checks 9/9 pass，0 fail，must-fix 0**；唯一 C-1 doc-only low（closure 摘要误写 red 时间）；新增 `red-audit/closure-check.mjs` + `closure-check.txt` 原样；red-audit 11 文件。
- **final record（本提交）**：修 C-1（全 P2-05c active 摘要/ledger 统一为 red 复核窗口 08:27–08:38 与 `checks.txt` generatedAt `2026-12-20T00:37:57.763Z`；red 原文不改）；纳入 closure-check 2 原样；**FINAL manifest 38 rows/39 files = 27 author + 11 red + manifest**；HAP/6 捕获/source/tests/既有 red 9 未变；无未决 must-fix；仅 P2-05c 切片，不计完成。
- 说明：并行 P0 §4AB 重评（`0db6071`，2026-12-20）已收口 P0 前置，但 **P0 完成不等于可默认 native**；P2-05/P2-04 完整、P1-05、P2-06 仍未完成，P2/P1-05 框 `[ ]`。

## 8. 证据文件（FINAL RECORD manifest 38 rows / 39 files = 27 author + 11 red + manifest）
- **author evidence 27**：6 JPEG + 6 XML；`README.md`、`tool-result-contract.txt`、`build.txt`、`hap-facts.txt`、`device-facts.txt`、`ui-evidence-summary.txt`、`unit-tests.txt`、`tool-result-focused.txt`、`leak-scan.cjs`、`leak-scan.txt`、`home-stat.cjs`、`home-stat-after.json`、`home-stat-diff.txt`、`capture.ps1`、`ui-reader.mjs`。
- **red-audit 11（原样纳入，未改）**：首轮 9 = `red-audit/review.md`、`checks.mjs`、`checks.txt`、`unit-tests.txt`、`tool-result-focused.txt`、`home-stat-recheck.json`、`leak-audit.cjs`、`leak-audit.json`、`leak-audit.txt`；closure-check 2 = `red-audit/closure-check.mjs`、`closure-check.txt`。
- **manifest**：`manifest.txt`（FINAL RECORD header/status/chain；38 rows 的 sha256+size 覆盖 38 个非 manifest 文件；含 red-audit 11、排除自身；无 `_` 临时文件）。
- **行尾/原样**：final 编辑/新增文本 LF；red-audit 11 文件原样（`tool-result-focused.txt`、`unit-tests.txt` 为原 CRLF 32/269 CR，未改，manifest 用其工作树原字节 sha256+size；新增 `closure-check.mjs`/`closure-check.txt` 为原 LF；本地 `.git/info/attributes` 仅对两份 CRLF 路径 `-text`+`whitespace=cr-at-eol` 保留原字节并令 diff-check 干净）；两 `home-stat*.json` 原无尾 LF 保持。

---

## 9. 后续状态（2026-12-20 14:34 +08，覆盖本文早期“未完成/仅切片”状态）

**P2-05 已完整收口 → 通过（有保留），0 must-fix。** 本条是 P2-05c 历史切片之后的最终验收状态：独立只读收口审计基于 HEAD `8f1c35f` / r20 HAP `73668a94…58e3`（source `4264239`），逐条核 `docs/native-workspace.md:116` 并独立跑 488/488：R45–R48 补齐真实工具五态（含 Host-repaired 未知）、真实 loaded-tool allow-once 与 reject 等证据。验收记录见 `docs/native-acceptance.md` §4AC、`docs/native-capabilities.md` §29、`artifacts/native/P2-06/evidence/p2-05-closure-r20-verdict.txt`。**P2-05c 仅是当时的工具卡预览/复制切片，本文旧“P2-05 未完成/不计完成”表述保留为历史，不再代表当前状态。** 接受限制：Host rc.3 无结构化审批 scope/risk 字段（原文+明确声明）；乱序/孤儿、混合态摘要、更广取消码、实际 unsupported waterfall 点击等为单测或未逐一真机；未知态用 Host 合法 open-tail repair fixture，非真实 crash。**仅 P2-05 完成；P2-04、P1-05、P2-06 仍 NOT ACCEPTED，整体 README 状态仍 NOT ACCEPTED，默认 Web，手动回退保留。**