# P2-05a — 工具调用 callId 精确配对 + 工具状态显式化（P2-05 切片；实验预览；不勾 P2-05）

> **状态（作者自测完成；待 red 独立复核）**：仅 P2-05a 切片，**不计 P2-05 / P2-04 完成**；P2/P1-05 复选框保持 `[ ]`；不默认 native。作者证据 03:07 +08；feat `fa0fc0f`（03:08:49；5 files +204/−22）；构建/安装/冷启动各 1 次；4 组设备证据来自唯一最终 HAP；无 Host 写 RPC、无新 prompt、无 Host 快照/helper pairing。

## 1. 切片范围与动机
P2-01 的工具卡此前按 speaker 工具名 **LIFO 近似配对**（`toolCallId` 未参与），且无结果卡只显示「已调用」，没有运行/成功/失败/取消/未知区分。本切片先补 P2-05 的配对与状态骨架：
- 历史与实时 `HistoryEntry` 携带 `toolCallId`；`buildConversation` 结果优先按 **精确 callId** 配对；只有结果没有 callId 的旧/合成条目才退回名称 LIFO。
- 工具卡显式状态：完成 / 失败 / 运行中 / 已取消 / 未知；状态变化时 row key 变化，ForEach 会重建该行。
- 展开卡显示 `调用 ID`，便于设备与 Host 基线对照。
- **不做**：问题单选/多选/文字/跳过、Agent 审批、同类工具摘要合并、耗时/重试/取消工具、仅凭猜测的取消/失败判断。P2-05 完整仍未完成。

## 2. 实现（feat `fa0fc0f`）
- `app/entry/src/main/ets/core/protocol/history.ts`：`HistoryEntry` 增可选 `toolCallId?: string`；`tool/call` 写入 `toolCallId = data.callId`；`tool/result` 写入 `toolCallId = data.message.toolCallId`。`detail`（callId / `isError` / `isError · code`）、speaker、text、counts、hiddenEvents 不变。历史与实时 follow 记录都经 `extractHistoryView`，故两路均带该字段。
- `app/entry/src/main/ets/core/protocol/conversation.ts`：
  - `ConversationTool.state: 'success' | 'error' | 'running' | 'canceled' | 'unknown'`；新增 `toolStateLabel()`（完成/失败/运行中/已取消/未知）。
  - callId 规则：call 的 `tool.callId = entry.toolCallId || entry.detail`；result 的 `toolCallId` 非空时，仅按该 id 对 pending tool 精确匹配；显式 id 未命中 → 保留为孤儿结果卡（`callId` 保留结果 id、`args=''`、`hasResult=true`），**绝不**按同名误配；result 无 `toolCallId` 时才保留旧 name/LIFO 兜底。
  - 状态规则：有结果 + `isError` → `error`；有结果且非错 → `success`；无结果：后续 `notice` 且 `detail==='aborted' && seq>call.seq` → `canceled`；否则后续 `detail==='interrupted'` → `unknown`；否则 `options.streaming===true` → `running`；否则 → `unknown`。未完成调用永不显示为成功。
  - tool 行最终 key = 基础 key + `':' + state`；状态变化（如 pending→success）使 ForEach 重建该卡；非工具行 key 不变；重复 build key 仍确定。
- `app/entry/src/main/ets/components/ConversationView.ets`：工具徽标始终由 `tool.state` + `toolStateLabel` 驱动（移除「已调用」及仅 hasResult 才显示徽标）；展开区在「参数」前新增 `调用 ID`（`tool.callId` 非空时，等宽字体）；结果区、错误标题、复制/折叠等其余行为不变。
- 详见 `tool-callid-contract.txt`。

## 3. 单测
- 全量：**258/258（25 文件）**，0 fail（新增 3 个 P2-05a 用例；`unit-tests.txt` 原始输出）。
- focused（conversation + history）：**21/21**，0 fail；含新增断言：`toolCallId` 历史映射；同名 out-of-order 按 callId 精确配对；显式未知 id 不误配；running/canceled/unknown/error/success 与标签；状态变化 key 变化；旧无 id 兜底仍由原用例覆盖（`tool-callid-focused.txt`）。
- 未重跑设备以外的行为测试；无 Host 写。

## 4. 构建/安装/冷启动（各 1 次）
- build1（唯一、最终）：03:06:26.052–03:06:40.018 +08；**BUILD SUCCESSFUL in 13 s 237 ms**；33 tasks（17 executed / 16 up-to-date）；CompileArkTS 9 s 847 ms；9 个既有 ArkTS warning（ConversationView 301→302，因新增 1 行 import；其余 8 个同前）+ No signingConfig；无 ERROR。
- 最终 HAP：`2e5e16c0c5ceb3beff4136a1be974c5066b33edb6099c2def70b411209f8777b` / **4,042,316 B** / 03:06:39.898 +08。基线（P2-04f final）`ff12eb36…` / 4,035,235 B / 02:40:08.282；本切片只构建 1 次，无作废 build，无 build 后重装。
- install：03:06:50.849–03:06:51.491；updateTime `1797620810579` = 03:06:50.579 +08；firstInstallTime 不变。
- cold start：03:06:51.803–03:06:52.284；Mission ID **#225**；com.asmh1989.dshremote EntryAbility。
- 详见 `build.txt` / `hap-facts.txt`。

## 5. 设备证据（只读；复用既有 B 历史）
4 组捕获（JPEG+XML 各 4；全 1320×2232；4/4 唯一；全来自最终 HAP；无 PNG）：
- `01-coldstart-list`：冷启动列表：24 会话，B 行 `撰写《排队》中文文章` @645,1953。
- `02-b-open`：点 B 行后底部：`事件 119 · 用户 7 · 助手 5 · 工具 14 · 隐藏 86`；`实时连接`；两张 `工具 · pwsh` 卡均 `完成`（无「已调用」旧徽标）；下方 `请只回复：P2-04F 最终注入成功。` 与回复 `P2-04F 最终注入成功。`。
- `03-tool-expanded`：点第一张卡（250,670）展开：`工具 · pwsh`、`完成`、`收起`、`调用 ID call_324881207fca483c9d8081e4`、`参数`；与 P2-04f/host-after.json 的 `tool/call seq99 callId call_324881207fca483c9d8081e4` 及 `tool/result seq102 message.toolCallId 同值, isError=false` 对应；底部 Preset standard · 已锁定、模型 vigo-dsv41-flash · Low、输入框空、发送 disabled。参数较长，结果区在视口下方（未入 capture 03）。
- `04-final-list`：返回列表：24 会话，B 标题不变，`刷新于 12-19 03:07 · 38 ms`。
- 设备动作仅：冷启动、打开 B、展开第一张工具卡、返回；**无 prompt/steer/stop/remove/rename/model/preset/workspace 写、无 Toggle、无草稿/Asset Store**；A 未动；无队列/草稿新建。
- **Host 基线**：未做新 Host 快照（避免 `host-capture.mjs` 的 `pairRemote` 写路径）；复用 `artifacts/native/P2-04f/host-after.json`（B events 119、idle、queue []）。B 基线 7 个 pwsh 调用（seq 23/47/55/72/81/99/108）+ 7 个结果（seq 26/50/58/75/84/102/111），全 isError=false；14 条工具 entry 与 UI「工具 14」一致。
- **home 仅 stat**：`home-stat-after.json` 相对 P2-04f/home-stat-after.json **57/57 相同（size+mtimeMs；0 changed）**，含 `.credentials.yaml` size/mtime 未变；未读/未哈希内容；无新 pairing；见 `home-stat-diff.txt`。
- 详见 `device-facts.txt` / `ui-evidence-summary.txt`。

## 6. 保留与限制（Q-L 待 red 判定）
- **Q-L1（设备覆盖）**：设备只观察到既有卡片 `完成` + 展开 callId；running/error/canceled/unknown 以及同名 out-of-order、显式孤儿 result 均只有单测证据；未用 Host 写入/失败注入/离线伪造状态。
- **Q-L2（配对范围）**：设备 B 的 7 个 pwsh 调用是顺序同名；callId 精确配对在真实 Host 历史中「顺序同名」与旧 LIFO 结果一致，无可见回归；乱序收益由合成单测证明。显示 callId 可对照 Host。
- **Q-L3（状态推导）**：canceled 依赖已有 `notice detail='aborted'`、unknown 依赖 `interrupted`/idle；若 pending call 早于后续某轮的 aborted notice，会被标 canceled；正常 Host 在 turn/end 前收齐结果。无取消工具动作、无重试。
- **Q-L4（结果可见性）**：capture 03 参数长，未滚到结果区；结果配对由 Host seq102 + 单测证明；未对结果区做新截图。
- **Q-L5（Host/home 证据）**：无新 Host 快照；仅 UI events 119 + stat-only home 57/57 不变 + 本切片无写 RPC 的路径；不声称「绝无后台写入」，只声明本切片 app 无写、pairing 未调用、stat 无变化。
- **Q-L6（legacy fallback）**：无 `toolCallId` 的合成/旧条目仍按 name/LIFO 兜底（保留原测试语义）；真实 Host 均带 id。
- **Q-L7（P2-05 未完成）**：无问题单选/多选/文字/跳过、无审批 UI/风险/选项、无同类工具摘要合并（当前每个 call 一张卡）、无耗时/分组；不勾 P2-05。P2-04 完整仍缺多行/IME/外接键盘/失败保留等。
- **Q-L8（构建/设备副作用）**：1 次构建、1 次安装、1 次冷启动、1 次 updateTime 变化；无 build 作废；无 Host 写；无设备设置/Toggle 改动；未读凭据内容；无凭据/密钥值入证据。
- **Q-L9（实现语义）**：状态以 `ConversationTool.state` 为单一来源；UI 由 `toolStateLabel` 映射；`toolCallId` 为可选字段保持兼容；结果 `detail` 仍为 isError 文本，不改既有错误显示。无 red 未决 must-fix（待 red 复核）。

## 7. red 独立复核
- **待做（PENDING）**：尚未提交 red-audit；预计写入 `red-audit/review.md`、`checks.mjs/.txt`、`leak-audit.cjs/.json/.txt`、`unit-tests-red.txt`、`tool-callid-focused-red.txt`；red 只读，不改 author 证据/HAP/源码；结论与保留项由 red 写入本节（lead 收口时回填）。

## 8. 提交链与证据清单（author state）
- 基线 `66a7b46b51028f0becae8c23c953d2ae582a05e6`（P2-04f final record，03:04:41 +08）→ **feat `fa0fc0f7996f7f7ca71d1df0d50d827ec524e65c`**（03:08:49 +08；5 files +204/−22：conversation.ts、history.ts、ConversationView.ets、conversation.test.ts、history.test.ts）→ **author docs/evidence（本提交；待提交/待 red）** → red audit → lead closure → final record。
- author 产物（`artifacts/native/P2-05a/`）：本 README、manifest.txt、build.txt、hap-facts.txt、tool-callid-contract.txt、device-facts.txt、ui-evidence-summary.txt、unit-tests.txt、tool-callid-focused.txt、leak-scan.txt、home-stat-after.json、home-stat-diff.txt、4 JPEG + 4 XML、capture.ps1、ui-reader.mjs、home-stat.cjs、leak-scan.cjs；manifest 于作者提交时按实际重算（red-audit 未含）。
- 未改动：app 其它文件、P2-04f 及更早证据/文档历史；仅新增 P2-05a 文档节与状态行。

## 9. 复现
- 单测：`node --test tests/unit/conversation.test.ts tests/unit/history.test.ts`；全量 `node --test tests/unit/*.test.ts`。
- 构建：`. .\scripts\env\activate.ps1`；在 `app/` 运行 `hvigorw assembleHap --mode module -p product=default -p buildMode=debug --no-daemon -p properties.enableSignTask=false`。
- leak：`node artifacts\native\P2-05a\leak-scan.cjs`。
- 设备只读：`node artifacts\native\P2-05a\ui-reader.mjs "$env:TEMP\p205-03-tool-expanded.xml" list`；capture 见 `capture.ps1`（写 %TEMP% 与 /data/local/tmp 捕获文件，不改 app 数据）。
