# P2-05a — 工具调用 callId 精确配对 + 工具状态显式化（P2-05 切片；实验预览；不勾 P2-05）

> **状态（final record 本提交；red closure-check `closure checked, PASS`；已收口；仅切片）**：仅 P2-05a 切片，**不计 P2-05 / P2-04 完成**；P2/P1-05 复选框保持 `[ ]`；不默认 native。red 首轮 03:19 暂不通过（MF-1 running 接线）→ 作者修复 feat `b1c2320`（03:20:46）→ build2 最终 `00ae79da…`/4,043,722 B/03:20:18.445、4 捕获 03:20:30–38 重采、259/259+22/22 → red 定向复核 03:27 **`MF-1 closed; recheck PASS`（0 must-fix；79/79，3 soft）** → lead closure `3b06a8405f5d9b55417d41aab08a195a85df7dee`（03:30:18；14 files +695/−42；manifest 34/35）→ red closure-check 03:34 **`closure checked, PASS`（5/5，0 fail；no must-fix；D-6 doc-only low）** → **final record（本提交；D-6/D-2 EOF LF 修复；纳入 closure-check 2；final manifest 36 rows/37 files = 23 author + 13 red + manifest；HAP 未变）**。

## 1. 切片范围与动机
P2-01 工具卡此前按 speaker 工具名 **LIFO 近似配对**（`toolCallId` 未参与），无结果卡只显示「已调用」，没有运行/成功/失败/取消/未知区分。本切片补 P2-05 的配对与状态骨架：
- 历史与实时 `HistoryEntry` 携带 `toolCallId`；`buildConversation` 结果优先按 **精确 callId** 配对；只有结果没有 callId 的旧/合成条目才退回名称 LIFO。
- 工具卡显式状态：完成 / 失败 / 运行中 / 已取消 / 未知；状态变化时 row key 变化，ForEach 重建；**运行中由真实 turn-running 输入驱动**（red MF-1 修复），不再只依赖 assistant 文本流。
- 展开卡显示 `调用 ID`。
- **不做**：问题单选/多选/文字/跳过、Agent 审批、同类工具摘要合并、耗时/重试/取消工具动作。P2-05 完整仍未完成。

## 2. 实现
feat `fa0fc0f7996f7f7ca71d1df0d50d827ec524e65c`（03:08:49；5 files +204/−22）：
- `history.ts`：`HistoryEntry` 增 `toolCallId?: string`；`tool/call` 写 `data.callId`；`tool/result` 写 `data.message.toolCallId`；`detail`/speaker/text/counts/hidden 不变。历史与实时都经 `extractHistoryView`。
- `conversation.ts`：`ConversationTool.state: 'success'|'error'|'running'|'canceled'|'unknown'`；`toolStateLabel()`（完成/失败/运行中/已取消/未知）。call `callId = toolCallId || detail`；result `toolCallId` 非空→仅与 pending `tool.callId` 精确匹配，显式未知 id→孤儿结果（保留 callId、`args=''`、`hasResult=true`），不按同名误配/不消费无关 pending；无 `toolCallId` 才保留 name/LIFO 兜底。有结果+isError→error，有结果非错→success；pending：后续 notice `aborted`（seq>call.seq）→canceled，否则 `interrupted`→unknown，否则 running/unknown（见 MF-1）；tool row key=base+':'+state。
- `ConversationView.ets`：徽标始终按 state+toolStateLabel（移除「已调用」/二态写法）；展开区 `调用 ID`（monospace，callId 非空时）置于参数前；其余不变。
- 详见 `tool-callid-contract.txt`。

**MF-1 修复**（feat `b1c2320fde261116efa4bbe8c0e412def395b705`；03:20:46；4 files +47/−1）：
- red 发现：`running` 仅由 `ConversationView.streaming` 派生，而它是 assistant 文本流 `convStreamingPlain`；真实 B 中 tool/call 紧跟 `assistant/message`，pending 窗口 `streaming=false` → 显示 unknown，只有纯函数传 `{streaming:true}` 才 running（页面路径不可达）。
- 修复：`ConversationBuildOptions.turnRunning?: boolean`；pending 状态在 aborted/interrupted 检查后，`options.turnRunning === true || options.streaming === true` → running（legacy streaming 保留给文本尾/指示），否则 unknown。`ConversationView` 新增 `@Prop turnRunning` 并传入 `buildConversation`；`NativeWorkspacePage` 传 `turnRunning: this.composerTurnRunning`（`convStreamingPlain || isTurnRunningFromRecords(historyRecords)`；open turn 在 tool/call 返回 true；每 flush 刷新）。
- 测试：+1 MF-1 用 test（`turnRunning:true, streaming:false`→running；false→unknown；legacy streaming→running；真实 open-turn records `isTurnRunningFromRecords`=true；静态接线断言 page/view）。总计 **259/259（25 文件）**、focused **22/22**。

## 3. 单测
- 全量：**259/259（25 文件）**，0 fail（原 255 + 4 P2-05a 用例；`unit-tests.txt` 为 build2 后重跑原始输出）。
- focused（conversation + history）：**22/22**（`tool-callid-focused.txt`）。覆盖：历史 toolCallId；同名 out-of-order 精确配对；显式未知 id 孤儿不误配；五态与标签；key 变化；旧无 id name/LIFO 兜底；MF-1 turnRunning 纯函数+真实 open-turn helper+页面静态接线。
- red 首轮独立复跑（build1 时代）：258/258、21/21；MF-1 修复后待 red 复跑新测试。

## 4. 构建/安装/冷启动（2 次构建；build1 被 MF-1 取代；build2 最终）
- **build1（已取代，不在最终证据）**：03:06:26.052–03:06:40.018；BUILD SUCCESSFUL 13 s 237 ms；CompileArkTS 9 s 847 ms；33 tasks（17 executed/16 up-to-date）；9 既有 warning+No signingConfig；无 ERROR；HAP `2e5e16c0c5ceb3beff4136a1be974c5066b33edb6099c2def70b411209f8777b`/4,042,316 B/03:06:39.898；install 03:06:50.849–51.491（updateTime 03:06:50.579）；coldstart 03:06:51.803–52.284（Mission #225）；4 捕获 03:07。red 首轮审 build1 发现 MF-1；build1 4 捕获不保留为最终证据（旧文件已被 build2 重采覆盖）。
- **build2（最终）**：03:20:05.723–03:20:18.574；**BUILD SUCCESSFUL in 12 s 156 ms**；33 tasks（17 executed/16 up-to-date）；CompileArkTS 8 s 854 ms；9 既有 ArkTS warning（同 build1：PairingApi 34/35、MarkdownView 128/148、ConversationView 304:43、NativeWorkspacePage 858/867、Index 95/187）+ No signingConfig；无 ERROR。
- **最终 HAP**：`00ae79daf5fa4c43f597ed843cfee55ffabafcb37e53c6b2557d1159c71d480c` / **4,043,722 B** / 03:20:18.445 +08。基线（P2-04f final）`ff12eb36…`/4,035,235 B/02:40:08.282。
- install2：03:20:21.258–03:20:21.836；updateTime `1797621620985` = 03:20:20.985；firstInstallTime 不变。coldstart2：03:20:22.201–03:20:22.662；Mission **#226**；com.asmh1989.dshremote EntryAbility。build2 后未再构建/安装/冷启动。
- 详见 `build.txt` / `hap-facts.txt`。

## 5. 设备证据（只读；复用既有 B 历史；全部来自 build2 最终 HAP）
4 组捕获（JPEG+XML 各 4；全 1320×2232；4/4 唯一；无 PNG）：
- `01-coldstart-list`（XML 03:20:30.018 / JPEG 30.489）：24 会话；B 行 `撰写《排队》中文文章` @645,1953；刷新于 12-19 03:20 · 75 ms。
- `02-b-open`（XML 03:20:32.953 / JPEG 33.472）：底部 `事件 119 · 用户 7 · 助手 5 · 工具 14 · 隐藏 86`；`实时连接`；两张 `工具 · pwsh` 均 `完成`（无旧「已调用」）；下方 `请只回复：P2-04F 最终注入成功。` 与回复 `P2-04F 最终注入成功。`。
- `03-tool-expanded`（XML 03:20:35.535 / JPEG 36.041）：点第一张卡(250,670)展开：`工具 · pwsh`、`完成`、`收起`、`调用 ID call_324881207fca483c9d8081e4`、`参数`；Preset standard · 已锁定、模型 vigo-dsv41-flash · Low、空输入框、发送 disabled。该 id 对应 P2-04f/host-after.json `tool/call seq99` 与 `tool/result seq102` 同 `message.toolCallId`、isError=false。参数长，结果区在视口下方（未入 capture 03）。
- `04-final-list`（XML 03:20:38.259 / JPEG 38.746）：返回列表：24 会话，B 标题不变，`刷新于 12-19 03:20 · 14 ms`。
- 设备动作仅：冷启动、打开 B、展开第一张工具卡、返回；**无 prompt/steer/stop/remove/rename/model/preset/workspace 写、无 Toggle、无草稿/Asset Store**；A 未动；无队列/草稿新建。
- **Host 基线**：未做新 Host 快照（避免 `host-capture.mjs` 的 `pairRemote` 写路径）；复用 `P2-04f/host-after.json`（B events 119、idle、queue []）。B 基线 7 个 pwsh 调用（seq23/47/55/72/81/99/108）+ 7 结果（seq26/50/58/75/84/102/111）全 isError=false；14 工具 entry 与 UI「工具 14」一致。
- **home 仅 stat**：build2 流程后 `home-stat-after.json` 相对 P2-04f/home-stat-after.json **57/57 相同（size+mtimeMs；0 changed）**，含 `.credentials.yaml` size/mtime 未变；未读/未哈希内容；无新 pairing；`home-stat-diff.txt`。
- **设备覆盖限制（不变）**：B 无 pending 工具；设备只观察 `完成`+callId；running/error/canceled/unknown 仅单测+接线测试；build2 使 running 在真实路径可达（MF-1 修复），但未做 live pending 工具捕获（未用 Host 写/失败注入伪造）。
- 详见 `device-facts.txt` / `ui-evidence-summary.txt`。

## 6. 保留与限制（Q-L 待 red 判定/复核）
- **Q-L1（设备覆盖）**：设备只观察到既有卡片 `完成` + 展开 callId；running/error/canceled/unknown、乱序同名、显式孤儿仅单测/接线证据；无 live pending 工具捕获；未用 Host 写/失败注入/离线伪造。
- **Q-L2（配对范围）**：B 7 个 pwsh 调用顺序同名；callId 精确配对顺序场景与旧 LIFO 一致、无可见回归；乱序收益由合成单测证明；设备显示 callId 可与 Host 对照。
- **Q-L3（状态推导）**：canceled 依赖 `notice detail='aborted'`、unknown 依赖 `interrupted`/idle 或无真实 turnRunning；状态后处理不按 turn 作用域（旧 pending 可能被后续轮 notice 标记；B 无旧 pending）；无取消/重试工具动作。
- **Q-L4（结果可见性）**：capture 03 参数长，未滚到结果区；结果配对由 Host seq102 + 单测证明；未对结果区新增截图。
- **Q-L5（Host/home 证据）**：无新 Host 快照；仅 UI events 119 + stat-only home 57/57 + 本切片无写 RPC 路径；不声称绝无后台写入。
- **Q-L6（legacy fallback）**：无 `toolCallId` 的旧/合成条目保留 name/LIFO；无 id 的 result 会扫所有 pending（含显式 id），真实 Host 均带 id。
- **Q-L7（P2-05 未完成）**：无问题单选/多选/文字/跳过、无审批 UI、无同类工具摘要合并、无耗时/分组；不勾 P2-05；P2-04 完整仍缺多行/IME/外接键盘/失败保留等。
- **Q-L8（构建/设备副作用）**：2 builds / 2 installs / 2 cold starts（build1 因 MF-1 取代；已披露）；无 build 作废掩盖；无 Host 写；无 Toggle/设置；无凭据内容读取；无密钥入证据；build2 后无重装。
- **Q-L9（实现语义）**：`ConversationTool.state` 单一来源；`toolStateLabel` 映射；`toolCallId` 可选兼容；`turnRunning` 可选，legacy streaming 保留；MF-1 已修；无 red 未决 must-fix（待定向复核）。
- **red low 处置（已由 lead closure/red v2 确认）**：R-L1 状态变化重建行→展开中的 pending 卡折叠（接受；后续可提升展开态；静态 capture 03 不受影响）；R-L2 状态后处理不按 turn 作用域（接受；Q-L3 已披露）；R-L3 无前向配对/legacy 无 id 扫所有 pending/重复 id LIFO/孤儿标题 cosmetic（接受）；**D-1 已统一为实际 19 文本（closed）；D-2 caps 末尾 LF 已修并于 final 再次确认（D-6 regression 修复：caps EOF LF=10；closed）；D-3 v2 重采刷新标签更正为 03:20 · 75 ms / 03:20 · 14 ms；D-4 build2 warning 更正为 ConversationView.ets:304:43（均 lead closure 修）；D-5 部分修（README §8 首轮 red 已纳入 v2 commit；contract §3 加注；源码注释不改；D-2 文案由 closure 更新）**。

## 7. red 独立复核
- **首轮（2026-12-19 03:19 +08；task-50；对象 author `ebd1ef3` / feat `fa0fc0f` / build1 HAP `2e5e16c0…`）**：**暂不通过（must-fix 1：MF-1）**；仅 P2-05a 切片。独立核验通过：B 7 calls/7 results 全 id 非空唯一 1:1、seq99/102 对应 capture 03；精确配对/显式孤儿/legacy 一致/旧字段零回归；五态/标签/key/ForEach/`调用 ID`；4 捕获/HAP/安装/冷启动/home/pairing 声明；独立单测 258/258、focused 21/21；author manifest 23 rows/24 files；全仓 leak pass=true；`checks.mjs` **121/121 pass，0 fail，7 soft**。
- **MF-1**：`running` 只由 `ConversationView.streaming`（assistant 文本流）派生；真实 pending 工具窗口 `streaming=false` → unknown，页面路径不可达 running；要求独立真实 turn-running 输入+纯函数/接线测试+重建/重装/重测/证据更新+red 定向复核。**已修**（见 §2；feat `b1c2320`；build2 最终；4 捕获 03:20 重采；259/259、22/22）。
- **low（首轮）**：R-L1 状态换 key 重建行→展开卡折叠；R-L2 状态后处理不按 turn 作用域；R-L3 无前向配对/legacy 扫全部 pending/重复 id LIFO/孤儿标题 cosmetic；D-1 文本数 18 vs 19；D-2 caps §26 末尾 LF。D-1/D-2 与 R-L1/R-L2/R-L3 的处置由 closure/final 记录（无源码改动或仅 doc）；待 red 判定。
- **red 定向复核 v2（2026-12-19 03:27 +08；task-51；只读；对象 v2 HEAD `5fd6b7c` / feat2 `b1c2320` / build2 `00ae79da…`）**：**`MF-1 closed; recheck PASS`（有保留，仅切片；未决 must-fix 0）**；`recheck.mjs` 79/79 pass、0 fail、3 soft；真实 Host B 7 个 tool/call × 3 pending 切片 21/21 running（旧参数 21/21 unknown）；独立 259/259 + focused 22/22；独立复核 build2 HAP/2+2+2/4 重采/Host seq99-102/home 57/57/无 Host 写；D-1/D-2 closed；R-L1–R-L3 接受；Q-L1 设备覆盖限制接受；D-3/D-4 doc-only 由 lead closure 修（本提交已改）；red 新 3 文件 `recheck.mjs/.txt`、`review-v2.md` + acceptance red v2 notes；首轮 8 文件原样保留。**待 red closure check（PENDING）**。 → 见下条 closure-check。

- **red closure-check（2026-12-19 03:34 +08；task-52；只读；closure `3b06a84`）：`closure checked, PASS`（`closure-check.mjs` 5/5，0 fail；no must-fix）**；closure 链/范围 14 files +695/−42 无源码/tests/HAP/设备/Host/4 捕获/首轮 8 改；manifest 34/35 verified；D-3/D-4 已修；D-5 部分接受；D-1 closed；**D-6 doc-only low（closure 追加 §26.2 丢失 caps EOF LF；D-2 regression）→ final 已修（caps EOF LF=10；D-2/D-6 closed）**；R-L1–R-L3 接受；Q-L1 设备覆盖限制接受；closure-check 2 文件（`closure-check.mjs`/`closure-check.txt`）由 final 纳入；red-audit 13；final manifest 36 rows/37 files = 23 author + 13 red + manifest。

## 8. 提交链与证据清单（final record state）
- 基线 `66a7b46b51028f0becae8c23c953d2ae582a05e6`（P2-04f final，03:04:41）→ feat1 `fa0fc0f7996f7f7ca71d1df0d50d827ec524e65c`（03:08:49；5 files +204/−22）→ author v1 `ebd1ef363c08d093348a15465ae8eb05019ea6a6`（03:09:55；27 files +983）→ **feat2/MF-1 fix `b1c2320fde261116efa4bbe8c0e412def395b705`**（03:20:46；4 files +47/−1）→ **author v2 证据 `5fd6b7c314cd0c0d913f86232f8ed48b61c9401f`**（03:22:11；30 files +1869/−437；含 author v2 证据 + red 首轮 8 文件 + docs v2）→ red v2 recheck 03:27（新增 `recheck.mjs/.txt`、`review-v2.md` + acceptance red v2 notes）→ **lead closure（本提交；SHA/stat 见 git log；纳入 red-audit 11 文件 + D-3/D-4/D-5 doc-only + closure manifest 34 rows/35 files = 23 author + 11 red + manifest）** → red closure check（PENDING）→ final record（待做）。
- red-audit **13 文件**（red 独立；均不由作者修改）：首轮 8（`review.md`、`checks.mjs/.txt`、`leak-audit.cjs/.json/.txt`、`unit-tests-red.txt`、`tool-callid-focused-red.txt`；已由 v2 commit 原样纳入；首轮 v1 历史，不对 v2 重跑/覆盖）+ v2 3（`recheck.mjs`、`recheck.txt`、`review-v2.md`）+ closure-check 2（`closure-check.mjs`、`closure-check.txt`；03:34 `closure checked, PASS` 5/5，0 fail，no must-fix；D-3/D-4 已修；D-5 部分接受；D-1 closed；R-L1–R-L3 接受；Q-L1 接受为切片覆盖限制；D-6 由 final 修复）。author manifest 23 rows/24 files 不含 red-audit；closure manifest 34 rows/35 files；**final manifest 36 rows/37 files = 23 author + 13 red + manifest**。
- 本目录：README、manifest、build、hap-facts、tool-callid-contract、device-facts、ui-evidence-summary、unit-tests、tool-callid-focused、leak-scan(.cjs/.txt)、home-stat-after.json、home-stat-diff.txt、4 JPEG + 4 XML、capture.ps1、ui-reader.mjs、home-stat.cjs；v2 已重写 build/hap/device/ui/contract/README 并重跑单测/home/leak。

## 9. 复现
- 单测：`node --test tests/unit/conversation.test.ts tests/unit/history.test.ts`；全量 `node --test tests/unit/*.test.ts`。
- 构建：`. .\scripts\env\activate.ps1`；在 `app/` 运行 `hvigorw assembleHap --mode module -p product=default -p buildMode=debug --no-daemon -p properties.enableSignTask=false`。
- leak：`node artifacts\native\P2-05a\leak-scan.cjs`。
- 只读：`node artifacts\native\P2-05a\ui-reader.mjs "$env:TEMP\p205-03-tool-expanded.xml" list`；capture 见 `capture.ps1`。
