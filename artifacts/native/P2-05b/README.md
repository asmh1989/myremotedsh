# P2-05b / P2-05 — 连续同类工具调用摘要合并（可展开）作者证据（P2-05 切片；实验预览；不勾 P2-05）

> **状态（final record 本提交；red 终稿 `reviewed, PASS`；lead closure `4777b65`；red closure-check 17:18 `closure checked, PASS`（6/6；C-1/C-2/C-3 已 final 处理）；red-audit 12；final manifest 37 rows/38 files；仅切片；不计完成）**：仅 P2-05 切片；**不计 P2-05 完整 / P2-04 完成**；P2/P1-05 复选框保持 `[ ]`；不默认 native。在 P2-05a（callId 精确配对 + 五态 + turnRunning 接线）之上新增**连续同类工具摘要合并（可展开）**：B 底部两张 `工具 · pwsh` 卡（中间夹 1 条 `思考过程`）折叠为 `工具 · pwsh ×2` + `完成 2`；点摘要展开恢复原顺序（工具、思考、工具）；点首个子卡仍显示 `调用 ID call_324881207fca483c9d8081e4` + 参数。**view-only grouping**：`buildConversation`/模型 items/keys/toolCount 不变；不新增 RPC/Host 写。2 builds / 2 installs / 2 cold starts；build1（仅严格相邻分组）在 B 上不触发→作者改为折叠中间 reasoning 行后 build2 最终；build1 不保留为最终证据。最终 HAP `f34676a6…` / 4,067,229 B / 03:41:47.280；5 捕获 03:41:54–03:42:10 全 build2；单测 **260/260（25 文件）**、focused **23/23**；leak 0/1（19 文本；5 JPEG+5 XML 1320×2232/5 唯一）；无 Host 写/新快照/pairing；home stat-only 57/57 同。**red 终稿 17:13 `reviewed, PASS`；lead closure `4777b65`；red closure-check 17:18 `closure checked, PASS`（6/6；C-1/C-2/C-3 final 处理）；final record 本提交；仅切片，不计完成**。

## 1. 实现
- `app/entry/src/main/ets/core/protocol/conversation.ts`：新增 export `ConversationToolGroup { key; name; count; summary; items }` 与 `groupConversationItems(items)`（view-only）。规则：从 tool 开始收集同名 tool run；**允许中间 `reasoning` 行**（折叠进 group，展开按原顺序渲染）；其他 kind 或不同工具名中断；**尾部 reasoning 不吞**（trim 回最后一个 tool）。run 内 tool 数≥2 → group；否则单行。`count` = tool 数（不含 reasoning）；`items` = 原 item 顺序（tool + 折叠的 reasoning）；`name` = 工具名；`key = toolgroup-<name>-<firstSeq>-<toolCount>-<runLength>-<running,error,canceled,unknown,success counts>`（状态变化→key 变→摘要行重建）。`summary` = 运行中/失败/已取消/未知/完成 的非零计数（固定顺序；如 `完成 2`、`失败 1 · 完成 1`），基于 `ConversationTool.state` 五态，不发明状态。非 group 行（单 tool/非 tool）key = 原 `item.key` 完全一致，count=1，items=[item]。
- `app/entry/src/main/ets/components/ConversationView.ets`：import 上述；`groups()` = `groupConversationItems(this.model().items)`；主 ForEach 迭代 groups（key=group.key）；`group.count>1` → 新 `ToolGroupRow({ group })`，否则 `ConversationRow({ item: group.items[0] })`（单行/非 tool 原 key/原渲染不变）。新 `@Component struct ToolGroupRow`：默认折叠 `@State expanded=false`；头部 `▸/▾` + `工具 · <name> ×<count>` + 状态计数徽标 + `展开/收起`，整行点击切换；展开时 `Column` 内 ForEach `group.items` 渲染原 `ConversationRow`（各自参数/结果/状态/callId 展开行为不变；子 ForEach key=item.key）。不新增文件、不新增依赖；不修改 `ConversationRow`、Markdown/流式/自动跟随/Composer/配对与五态逻辑。
- 行为/限制：折叠时隐藏被折叠的 reasoning（展开恢复）；展开子卡仍用各自局部 `@State expanded`；**group 展开态是 `ToolGroupRow` 局部状态**，group key 含状态计数，group 状态变化（如 running→success）会重建并折叠 group（与 P2-05a R-L1 同族，已披露）；不跨导航/重启持久化；仅连续顺序 run，不做全 turn/跨名合并；无耗时/重试/取消/组级复制；单工具不显示摘要。

## 2. 测试
`tests/unit/conversation.test.ts` +1 P2-05b 用例（总 **260/260（25 文件）**；focused conversation+history **23/23**）：
- 连续同名 success+error → count 2、summary `失败 1 · 完成 1`、items 顺序/args/results/callIds 保留、group key 前缀、非 tool/单行 key === item.key；全 success → `完成 2`；不同工具名、assistant 分隔 → 不合并；同名工具间 reasoning → 折叠（count 2、items 3、中间 kind reasoning、summary `未知 2`）；尾部 reasoning 不吞（counts [2,1]、尾单 key = item.key）；空输入 → []。
- 既有 259 测试全部保持通过；独立复跑见 `unit-tests.txt`、`tool-group-focused.txt`。

## 3. 构建 / 安装 / 设备（2 builds / 2 installs / 2 cold starts）
- build1（作者设计迭代，**非最终**）：03:40:56.048–03:41:08.652；BUILD SUCCESSFUL 11 s 819 ms；CompileArkTS 8 s 664 ms；9 既有 warning + No signingConfig；无 ERROR；HAP `821ac2cc…`/4,066,683 B/03:41:08.509；install1 03:41:12.082–12.716（updateTime 03:41:11.835）；coldstart1 03:41:13.010–13.542 Mission **#227**；01/02 捕获 03:41:17/21 不保留。原因：build1 只合并严格相邻同名工具，B 两张 pwsh 卡间有 `思考过程` 行，设备上无分组出现；作者把中间 reasoning 折叠进 run 后 build2。build1 流程无 Host 写（只读打开）。
- **build2 最终**：03:41:36.807–03:41:47.434；**BUILD SUCCESSFUL 9 s 712 ms**；CompileArkTS 6 s 475 ms；33 tasks（17 executed/16 up-to-date）；9 既有 ArkTS warning + No signingConfig；无 ERROR；warning `ConversationView.ets:317:43`（P2-05a 304→317，+grouping imports/helpers）+ PairingApi 34/35、MarkdownView 128/148、NativeWorkspacePage 858/867、Index 95/187；**HAP `f34676a660c06fdee50993481f5ddcdf81757c0bcb974cc9351d401cbb0f0386` / 4,067,229 B / 03:41:47.280**。
- install2 03:41:50.816–03:41:51.364；updateTime `1797622910497` = 03:41:50.497；firstInstallTime `1797501348643` 不变；coldstart2 03:41:51.590–03:41:52.049；Mission **#228**；build2 后未再构建/安装/冷启动；HAP 未变。
- 设备动作（只读 UI）：冷启动、打开 B、点摘要展开、点首个子卡展开、返回。**无 prompt/steer/stop/remove/edit/rename/model/preset/workspace 写、无 Toggle、无草稿/Asset Store、A 未动；无 Host 写/新 Host 快照/pairing**（复用 P2-04f/host-after.json 只读基线；不调用 host-capture/pairRemote，避免 P2-04f R-L1 helper 写路径）。

## 4. 最终 5 捕获（全 build2；5 JPEG+5 XML；全 1320×2232；5/5 唯一；无 PNG）
| # | 文件 | XML mtime / JPEG mtime (+08) | JPEG / XML size | JPEG sha256 prefix / XML sha256 prefix | 实见 |
|---|---|---|---|---|---|
| 01 | `01-coldstart-list.jpeg/.xml` | 03:41:54.584 / 55.042 | 202,001 / 84,411 | `1e915770a4e8cd58` / `9371e207cc9c954f` | 冷启动列表：共 24 个会话 · Host 项目 2 个 · 未分组 18；`刷新于 12-19 03:41 · 124 ms`；B 行 `撰写《排队》中文文章`；P2-04C 模型行存在 |
| 02 | `02-b-open.jpeg/.xml` | 03:41:57.548 / 58.002 | 146,351 / 84,992 | `76f4e88e856cc324` / `1fc78a253b2cb8aa` | 打开 B：事件 119 · 用户 7 · 助手 5 · 工具 14 · 隐藏 86；`第 1 页 · 63 ms`；底部 `思考过程` @809，然后 **`工具 · pwsh ×2` @966 + `完成 2` + `展开`**；下方 user bubble `请只回复：P2-04F 最终注入成功。` + 回复；无第二张独立 pwsh 卡 |
| 03 | `03-group-expanded.jpeg/.xml` | 03:42:02.294 / 02.750 | 145,322 / 96,205 | `35b4130deb7c39a1` / `c165e39f7e801f75` | 点摘要 (250,966)：摘要 `收起`；原顺序子项：`工具 · pwsh` @1105 完成 展开；`思考过程` @1238 展开；`工具 · pwsh` @1371 完成 展开；父 `思考过程` @809 仍在；events 119 |
| 04 | `04-card-expanded.jpeg/.xml` | 03:42:07.275 / 07.760 | 202,432 / 94,535 | `2249e3c7e5188a72` / `635ab2a1e2214e92` | 点首个子卡 (250,1105)：子卡 `收起`；`调用 ID call_324881207fca483c9d8081e4` + `参数`；group 仍展开；callId 对应 Host seq99/102 同 id；长参数使结果区在视口下方 |
| 05 | `05-final-list.jpeg/.xml` | 03:42:10.177 / 10.652 | 201,934 / 84,535 | `5efbf8bc2b69bb9b` / `de272134c87f5ccf` | 返回列表：24 会话；`刷新于 12-19 03:42 · 53 ms`；B 标题不变；无 prompt/队列/草稿/Toggle |

完整坐标/文本见 `ui-evidence-summary.txt`、`device-facts.txt`；XML/JPEG 为原始 dump/截图。

## 5. Host / home / leak（只读，无新 Host 快照）
- Host 基线复用 `artifacts/native/P2-04f/host-after.json`（只读；不重跑 host-capture/pairRemote）：B events 119、7 个 pwsh calls（seq23/47/55/72/81/99/108）+7 results（seq26/50/58/75/84/102/111）全 isError=false；seq99/102 同 `call_324881207fca483c9d8081e4` 对应 04。P2-05b 无 Host 写、无新快照、无 helper pairing。
- `home-stat-after.json`：stat-only（name/size/mtimeMs；不读内容/不哈希），相对 P2-04f 基线 **57/57 相同，0 changed**（含 `.credentials.yaml` size+mtime 未变；内容未读）；见 `home-stat-diff.txt`。不声称无后台写入，只声称无 app 写 RPC/无 pairing/stat 未变。
- leak：author 扫描 **19 文本**、高危 0、既有基线 1（P0-06 行）；5 JPEG/5 XML 全 1320×2232、5/5 唯一、无 PNG；`leak-scan.txt`。无凭据/密钥值入库。

## 6. 已知低项 / 限制（请 red 独立核）
- **R-L1 同族**：group 展开态为局部 `@State`；group key 含状态计数，状态变化会折叠 group；子卡展开态局部、状态变化重建折叠（P2-05a R-L1 已接受）。静态 02/03/04 不受影响；后续可提升展开态。
- **折叠 reasoning**：为在 B 上可演示，同名工具间仅 `reasoning` 行折叠进 group（展开按原顺序恢复）；assistant/user/notice/error/unknown 或不同工具名会中断。折叠时 reasoning 不可见（展开可见），已披露。
- **设备覆盖**：仅 B 底部 2 张 pwsh（中间 1 条思考），全成功 `完成 2`；混合 error/canceled/unknown/running 摘要、不同名/分隔/尾部 reasoning 仅单测；无失败注入/Host 写/实时 pending group 捕获。
- **D-2 捕获范围披露**：B 完整模型（normalized surfaceOp）有 3 组同名 run ×2：[47,54,55]（tool47,reasoning54,tool55）、[72,80,81]（tool72,reasoning80,tool81）、[99,107,108]（tool99,reasoning107,tool108），另有单 tool23；5 捕获只覆盖底部 [99,107,108] 一组，其余两组未入捕获；分组同一纯函数/单测覆盖，设备仅证实底部一组。
- **未做（P2-05 完整）**：问题单选/多选/文字/跳过、Agent 审批、跨名/全局同 turn 分组、耗时/重试/取消工具、组级复制/重跑；P2-05 不勾；P2-04 完整未完成。
- **D-4/D-5/D-6 已修（author v2 后 closure，doc/evidence-only）**：D-4 4 文件 D-2 插入字面 `` `n- `` → 真实换行（README.md:41、device-facts:19、ui-evidence-summary:29、acceptance §4Z.1）；D-5 stale author v1/03:54 标签、manifest L1/L17、ledger 原行尾统一 author v2/17:08/closure；D-6 caps §27.1 + workspace 补 D-2 捕获范围（3 组×2、仅底部 [99,107,108] 捕获）；D-1–D-6 全部关闭；无源码/tests/HAP/设备/捕获改动。
- build1 为作者设计迭代（非 red must-fix；无 Host 写）；不保留为最终证据；2 builds/2 installs/2 cold starts 已披露；build1 01/02 captures 不保留，最终 01–05 全 build2。

## 7. 提交链（final record state）
- 基线 `f39bef3e00f4fe335d1c7b4fe676705c57c016ab`（P2-05a final record，03:39:46；P2-05a 完整收口/红队两轮/closure/final 历史见 `../P2-05a/README.md`，不改）
- feat `3b95e74d20032b30be72336244fc7971f2268ed2`（03:42:20；3 files +282/−3：conversation.ts、ConversationView.ets、conversation.test.ts）
- author v1 证据 `d58427c`（03:44:38；29 files +950；red checks 03:53 对象；0 must-fix、3 doc low）
- author v2 证据 `f03f419`（17:08:45；7 files +24/−23；D-1/D-2/D-3 doc 修正）→ **red 终稿 17:13 `reviewed, PASS`（有保留，仅切片；未决 must-fix 0；checks-v2 6/6；R-L1–R-L7 接受；D-4/D-5/D-6 closure 修）** → **lead closure `4777b65516b17a5504b8aaa0620ec77d62a80655`**（17:14:23；18 files +1552/−34；D-4/D-5/D-6 已修；red-audit 10；closure manifest 35 rows/36 files = 25 author + 10 red + manifest）→ **red closure-check 17:18 `closure checked, PASS`（6/6，0 fail，4 findings；C-1/C-2/C-3 final 处理）** → **final record 本提交**（red-audit 12；final manifest 37 rows/38 files = 25 author + 12 red + manifest；C-3 3 个 red-owned 文件 EOF 空行 low 接受、不改 red 文件；无源码/tests/HAP/设备/Host/5 捕获变更）。

## 8. 证据文件（author 25 文件 + red-audit 12 文件 + manifest；final manifest 37 rows/38 files）
5 JPEG + 5 XML；`README.md`、`tool-group-contract.txt`、`build.txt`、`hap-facts.txt`、`device-facts.txt`、`ui-evidence-summary.txt`、`unit-tests.txt`、`tool-group-focused.txt`、`leak-scan.cjs`、`leak-scan.txt`、`home-stat.cjs`、`home-stat-after.json`、`home-stat-diff.txt`、`capture.ps1`、`ui-reader.mjs`、`manifest.txt`（manifest 列出除自身外全部文件）。
