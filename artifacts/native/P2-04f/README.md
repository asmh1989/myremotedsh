# P2-04f — Composer 待排队项提前注入当前轮切片（`session/updateQueue` steer；实验预览；不勾 P2/P1-05）

## 1. 范围与结论口径

- 切片：在 P2-04e 的运行中排队基础上，为**当前轮仍在运行且 `placement === "queued"`** 的待处理项提供「提前注入」动作，调用 `session/updateQueue {request:{sessionId,itemId,action:{kind:"steer"}}}`，把该项从 `next-turn` 移入 `next-step`（`注入当前轮`），在当前轮的下一个模型步骤内生效；**不** 新发 `session/prompt`，**不** 使用 prompt `mode:"steer"`，**不** 做 edit/批量/停止交互。
- 这是 P2-04 的子切片，不是 P2-04 完整验收；P2-04 / P1-05 / P2-05 / P2-06 复选框保持 `[ ]`，不声明 native。P2-04e 的完整/其他子切片结论不变。
- 状态：red 独立复核 02:54 通过（有保留，仅切片；未决 must-fix 0；R-L1–R-L3/D-1/D-2 low；Q-L1–Q-L8 接受）；lead 收口 `ec102e10e60c3f5b43c92e14d9ba384e3912604e`（02:57:40 +08；closure；R-L1/R-L2/D-1/D-2 doc-only 修正；R-L3 接受；red-audit 8 + closure manifest 47 rows/48 files）；red closure check 03:03 **`closure checked, PASS`**（4/4，0 fail；no must-fix；D-3 doc-only low optional）；**final record（本提交）**：D-3 已同步，纳入 closure-check 2 文件，final manifest 49 rows/50 files = 39 author + 10 red + manifest；HAP 未变；**仅切片、不计完成**。

## 2. 设计与数据流

- 纯模块 `app/entry/src/main/ets/core/composer/composer-queue.ts`（P2-04e 9 helpers → P2-04f 12 helpers；3 常量 / 4 接口不变）新增：
  - `buildQueueSteerArgs(sessionId, itemId)`：精确生成 `{request:{sessionId,itemId,action:{kind:'steer'}}}`；trim id、限制长度、空/超长返回 null；
  - `canSteerQueueItem(item, running)`：仅 `running === true && item.placement === 'queued'` 为真；
  - `parseQueueSteerAccepted(raw)`：严格仅 `{accepted:true}`；其余（字符串 true、1、空、数组、null）均 false。
- 页面 `app/entry/src/main/ets/workspace/NativeWorkspacePage.ets`：
  - 新增 `@State composerQueueSteeringId` 与私有 `composerQueueSteerToken`；`resetComposerQueue()` 清 steering id 并递增 steer token；`composerQueueBusy()`（removingId 或 steeringId 非空）让 remove / steer 互斥单飞，按钮颜色同时受 busy 约束。
  - `steerQueuedItem(item)`：screen/historySessionId/disposed/busy 前置守卫；`canSteerQueueItem` 失败（例如轮已结束）报错并重读队列；`buildQueueSteerArgs` 失败直接报错；成功后设 steeringId、清 error、发起一次 `session/updateQueue`（15000 ms timeout，不重试、不乐观更新）；响应/异常以 `disposed || historySessionId !== sessionId || screen !== 'history' || steerToken !== composerQueueSteerToken` 丢弃迟到回执；仅 `outcome.ok && parseQueueSteerAccepted` 才清 steeringId、置 note `已提前注入当前轮（Host 已确认）；将在当前轮下一模型步骤生效。` 并立即 `refreshComposerQueue` + 500 ms 后再读；`unauthorized/forbidden` 走 `handleAuthOutcome` 并 return；`session/steer-unavailable`、`session/queue-item-not-found` 分别给出明确文案，其他错误/异常/回执异常给出不确定文案并重读队列（不自动重试）。
  - UI：`placement === 'queued' && composerTurnRunning` 的行显示「提前注入」（in-flight 显示「注入中…」）；`steering` 行显示「注入当前轮」且**不**渲染「提前注入」；「移除」仍保留但受共享 busy 约束。状态文本在 `composerQueuePosting` 前显示 `正在提前注入当前轮…（只提交一次，不会自动重发）`。
  - 关键修复：队列 `ForEach` key 从仅 `item.id` 改为 `item.id + ':' + item.placement + ':' + item.rpcId + ':' + item.text`。build1 实测发现同一 id 从 `queued` 变为 `steering` 时旧 key 导致行不重渲染（仍显示「排队中」+「提前注入」）；build2 修复后 capture 05 正确显示「注入当前轮」+ 仅「移除」（见 §3、§4、§6 Q-L1）。
- 测试 `tests/unit/composer-queue.test.ts`：+3 测试（共 17 focused）；全量 255/255（25 文件）；14 个旧测试不变。证据：`composer-queue-focused.txt`、`unit-tests.txt`。
- Host 合同与实测行为：`composer-steer-contract.txt`、`host-facts.txt`、`host-diff.txt`。

## 3. 构建 / 安装（2 次构建；build1 作废；build2 为最终；共 2 次安装、2 次冷启动）

- **build1（作废，非最终）**：02:37:47.703–02:38:00.521 +08；BUILD SUCCESSFUL 12 s 65 ms；HAP `cd3c834f9c3747207065931f8b95f4f04a42f2829e4ae95ba22afdd6089acff3` / 4,035,017 B / 02:38:00.396；9 个既有 warning + No signingConfig。安装 1 次（02:38:03.408–02:38:03.981）、冷启动 1 次（02:38:06.353–02:38:06.735）。用于一次 steer 实测，发现 §2 所述 ForEach key 行不刷新的 UI bug；随即修源码，build1 作废。
- **build2（最终）**：02:39:55.721–02:40:08.412 +08；BUILD SUCCESSFUL 11 s 968 ms；HAP `ff12eb36cf68e6ee9da4f22199536b3db36e4d7e5a7af315276665701239f4fc` / 4,035,235 B / 02:40:08.282；9 个既有 warning（NativeWorkspacePage 858/867；类别与 P2-04e 相同）+ No signingConfig；无 ERROR。安装 1 次（02:40:10.946–02:40:11.529；updateTime 02:40:10.629）、冷启动 1 次（02:40:11.909–02:40:12.456；Mission #220）。**全部 7 张证据截图/XML 均来自 build2**；build2 后未再构建/安装。
- **build1 的 Host 写入未作废**：build1 测试真实写入了 session B 的 turn 4（2 条 prompt + 1 次 steer；Host B events 64→92），并保留在历史中；它在 capture 02-b-open 可见（events 92，提前注入成功）。已完整披露并保留 `host-build1-after.json`；build1 的临时截图不在证据内。整切片合计：4 次 `session/prompt`（均 mode=queue）+ 2 次 `updateQueue steer`。
- 详见 `build.txt`、`hap-facts.txt`。

## 4. 设备证据（最终 HAP build2；7 JPEG + 7 XML；全部 1320×2232；7/7 JPEG 与 7/7 XML 唯一；无重复）

| 文件 | 时间（+08，XML/JPEG） | 内容 |
|---|---|---|
| `final-01-coldstart-list.jpeg` / `ui-final-01-coldstart-list.xml` | 02:40:18.177 / 02:40:18.666 | 冷启动列表：24 会话；B 行 `撰写《排队》中文文章` @(645,1953)；无草稿/Toggle/队列条 |
| `final-02-b-open.jpeg` / `ui-final-02-b-open.xml` | 02:40:21.462 / 02:40:21.995 | 打开 B：events 92 · 用户 5 · 助手 4 · 工具 10 · 隐藏 68（含 build1 test 结果）；idle；发送 @(1182,2053)；preset standard 已锁定、模型 vigo-dsv41-flash·Low；无本机保存行/Toggle（OFF、草稿空、idle）；无队列条 |
| `final-03-first-running.jpeg` / `ui-final-03-first-running.xml` | 02:40:36.194 / 02:40:36.684 | 发送《窗》1800 字 prompt #1 后：events 97；DSH 正在生成 322 字；停止；`可用输入法换行；运行中可“排队”或停止本轮`；Toggle OFF（checked=false） |
| `final-04-queue-pending.jpeg` / `ui-final-04-queue-pending.xml` | 02:40:47.166 / 02:40:47.637 | 排队后：events 98；`已加入排队…`；`待处理队列 · 1 条`；行 `排队中` + `请只回复：P2-04F 最终注入成功。` + `提前注入` @(1035,1798) + `移除` @(1200,1798)；Toggle OFF |
| `final-05-steer-pending.jpeg` / `ui-final-05-steer-pending.xml` | 02:41:00.778 / 02:41:01.269 | 点提前注入后：events 107；`已提前注入当前轮（Host 已确认）…`；行 `注入当前轮` + preview + 仅 `移除`；**无** `提前注入` 控件；Toggle OFF；Host 已 seq105/106 next-turn remove(canceled)+next-step insert 同 id/rpc |
| `final-06-after-steer-done.jpeg` / `ui-final-06-after-steer-done.xml` | 02:41:19.283 / 02:41:19.725 | turn 5 完成：events 119 · 用户 7 · 助手 5 · 工具 14 · 隐藏 86；prompt #2 气泡 + 回复 `P2-04F 最终注入成功。`；idle 发送；无队列条/note/Toggle；Host host-after 02:41:22.298 running=false queue=[] |
| `final-07-final-list.jpeg` / `ui-final-07-final-list.xml` | 02:41:24.961 / 02:41:25.417 | 返回列表：24 会话；B 标题不变；02:41 刷新 15 ms |

- 危险坐标纪律：每次输入/关键点击前用临时 `uitest dumpLayout` 确认中心与 bounds；Toggle 始终 OFF、未被点击（03/04/05 XML checked=false）；发送/排队/提前注入/移除坐标均来当前 dump；无旧坐标沿用。未开启本机保存；未读 Asset Store/草稿内容。
- 逐步操作、坐标、时间与 Host 事件详见 `device-facts.txt`；UI 摘要见 `ui-evidence-summary.txt`。

## 5. Host 事实与副作用（必须完整披露；详见 `host-facts.txt`、`host-diff.txt`、`home-stat-diff.txt`）

- 快照：`host-before.json` = P2-04e/host-after.json 的逐字节副本（02:08:11.239 +08；B events 64，users 3，assistants 3，tools 6，idle）；`host-build1-after.json`（02:39:08.926；build1 test 后 B events 92，turn 4 完成）；`host-queued.json`（02:40:52.383；B events 101，running=true，queue=[7f17b3a7-… placement=queued rpc=22200dc6-…]）；`host-after.json`（02:41:22.298；B events 119，idle，queue=[]）。**配对写入披露（R-L1；doc-only 收口修正）**：`host-capture.mjs` 每次运行调用 `pairRemote` 做官方配对；3 个新快照（host-build1-after / host-queued / host-after）→ 3 次 pairing；`host-before` 是副本 → 0 次。`.credentials.yaml` +1608 B = 3×536 B、mtime 02:41:22.232（紧邻 host-after capturedAt 02:41:22.298）与 3 条 remote-credential journal 写入一致。**"read-only" 仅指 session/inbox/workspace 业务读取；helper 配对是写入路径，不是 app UI 操作**；app/设备写入账本不变（4 prompt + 2 steer）；未读/未哈希/未解析凭据内容，3 条 journal 未逐字节归因。
- **最终 HAP turn 5**：prompt #1 《窗》 rpc `e8f2b8b2-…`（seq92/96，02:40:33.902/930）；prompt #2 rpc `22200dc6-…` 入 next-turn（seq97，02:40:45.242）；steer 使 next-turn `removedCount:1, inserted:[], outcome:"canceled"`（seq105，02:40:59.268）+ next-step insert 同 id/rpc（seq106，02:40:59.269）；step 3：next-step 消费 `removedCount:1`（seq113，02:41:05.995）→ step/start（seq114）→ user/message 同 rpc 仅一次（seq115，02:41:06.007）→ assistant `P2-04F 最终注入成功。`（seq116，02:41:06.328）→ step/end → turn/end `{turn:5, completed}`（seq118，02:41:06.329）。**同一 turn 内、同 rpc 仅一次 user/message、无 turn 6、无重复。**
- **build1 test turn 4**（已披露）：prompt #1 《灯》 rpc `fa577c3e-…`（seq64/68，02:38:42）；prompt #2 rpc `c0fe66d6-…` 入 next-turn（seq70，02:38:54.524）；steer seq78 remove canceled + seq79 next-step insert（02:39:00.383/384）；step 3 seq88 user/message 同 rpc 一次（02:39:07.384）+ seq89 reply；turn/end `{turn:4, completed}` seq91 02:39:07.626。
- 写入账本（整切片，事件推断；无原始 RPC transcript）：4 × `session/prompt`（全 mode=queue：build1 `fa577c3e…`、`c0fe66d6…`；最终 `e8f2b8b2…`、`22200dc6…`）；2 × `session/updateQueue {kind:"steer"}`（build1 item `31191803-…`、最终 item `7f17b3a7-…`）；**0 × updateQueue remove**；0 × session/cancel；0 × prompt mode=steer；0 × edit；0 × selectModel / agentPresets/select / session/create/rename/archive/pin/workspace；无自动重试。每次 steer 都不是新 prompt：不产生新 turn，steered prompt 在同 turn 后一步成为唯一一条 user/message。
- A 未打开/未写入：A row + A detail（briefs 23，cursor 22）四快照全等。B 标题保持 `撰写《排队》中文文章`；`agentPreset standard`、`agentPresetSelectable false`、`modelSelection vigo-dsv41-flash/low` 不变；`projectionsAsOfSeq 63→118`；`updatedAt 02:07:18.566→02:41:06.007`。workspaceFollowBaseline、presetRoster、catalogDefault 前后全等；24 会话不变。B events 64→92→101→119。
- 副作用：B log 94,129→174,503 B（mtime 02:41:06.332）；B projcache 30,252→30,916 B（mtime 02:41:06.335）；`.credentials.yaml` 62,671→64,279 B（mtime 02:08:11.186→02:41:22.232）**仅 stat，未读/未哈希/未解析**；其中 +1608 B = 3×536 B 与 host-capture helper 的 3 次官方配对写入 3 条 remote-credential journal 一致（见上；非 app/设备操作；不作逐字节归因）；home-stat 57→57 文件，changed 3，其余 54 不变（含 A）。不宣称零写入。
- 最终 UI 状态：B 已 idle，queue 空，Toggle OFF；app 停在会话列表（capture 07）。Host 3092 未重启；未新拍 Host 之外的写入。

## 6. 限制 / 未验证 / 保留项（author Q-L + red R-L；red 02:54 接受 Q-L1–Q-L8、R-L1–R-L3 为 low/保留）

- **Q-L1**：build1 因 ForEach key 仅 item.id，在 steer 后同一 id 从 queued→steering 时行不重渲染（仍 `排队中`+`提前注入`）；build2 将 key 改为含 placement/rpcId/text 后修复，capture 05 证明 `注入当前轮`+仅 `移除`。build1 的 Host 写入（turn 4）真实存在并保留披露；build1 HAP 与临时截图不作为证据；最终证据全部来自 build2。
- **Q-L2**：只验证了一个最终-HAP steer（另有一次 build1 同类）；未做多次/多个排队项/并发点击/批量/编辑/steering 项移除/停止交互；无故障注入或超时/异常路径设备实测。
- **Q-L3**：未在 steering pending 的约 6 s 窗口内拍到 Host `session/state` 快照（`host-queued` 在前、`host-after` 在后，中间由 seq105/106/113/115 事件与 capture 05 证明）；`session/steer-unavailable` 与 `session/queue-item-not-found` 的 UI 文案映射仅代码审查，未设备触发。**R-L2 修正措辞**：错误文案设置后立即 `refreshComposerQueue`，成功路径会清空 `composerQueueError`，故明确文案仅瞬时存在、可能被读失败文案覆盖；不改变 Host 状态、不重试；设备未观察到错误条；后续可改为保留至下次用户动作。
- **Q-L4**：按钮仅在 `placement==='queued' && composerTurnRunning` 时显示；若在渲染与点击之间本轮结束，`canSteerQueueItem` 拒绝并报错重读，但此竞态未设备实测。
- **Q-L5**：steering 行仍显示 `移除`（Host remove 同样支持 next-step）；未设备实测移除 steering 项。P2-04e 的 remove 迟到回执守卫（仅 disposed/session，R-L2 low）**未在本切片修复**；本切片新增的 steer 回调使用 steerToken + session/screen/disposed 守卫，并共享 busy 单飞。
- **Q-L6**：`注入中…` 瞬时态未入证据（RPC 很快）；`注入当前轮` 行已验证。
- **Q-L7**：P2-04e 的其他保留项 R-L1（空 items/otherCount 行不可达）、R-L3（remove auth 分支不回读）、R-L4（sendComposer queue 回执仅 disposed/同会话）、R-L5（P2-04e 清理为作者自述）仍按 P2-04e final 记录保留，本切片未改其行为；P2-04f 新 HAP 包含 P2-04e 已有功能，但 P2-04e 历史证据仍对应其受审 HAP `6bc6cf49…`。
- **Q-L8**：无原始 RPC/mux transcript；写入账本由 Host 事件/快照与 UI 操作推导。测试仅覆盖纯 helper（17 focused / 255 total），无页面单测；无设备自动化回归脚本入库。`.credentials.yaml` 仅 stat；其 +1608 B 已按 R-L1 补充为与 host-capture 3 次官方配对 journal 一致（非 app/设备操作；未读内容）；build1 一次只读探针用错 HTTP envelope 返回 gateway/bad-request（非 app 代码、未改动 Host、不入证据）。
- **Q-L9（red R-L3 low，接受不改）**：`canSteerQueueItem` 对 queued+空 id 返回 true（单测断言 true）；但 `parseComposerQueueState` 把空 id 行排除到 otherCount，页面 `buildQueueSteerArgs` 拒绝空 id 并报 `排队项无效`，无页面可达路径；改它需新 HAP，故保留为 helper 合同限制。

## 7. 红队独立复核 + lead 收口

- **red 独立复核（2026-12-19 02:54 +08；task-48；只读；对象 HEAD `d79231d` / feat `3cbd67c` / 基线 `71baeeb` / HAP `ff12eb36…`；red-audit 8 文件未 commit）**：**通过（有保留，仅切片）；未决 must-fix 0；R-L1–R-L3/D-1/D-2 low；Q-L1–Q-L8 接受；P2/P1-05 框 `[ ]`；不计完成；待 lead closure/final**。
  - 独立核验：`checks.mjs` 108/108 pass（0 fail，6 soft）；单测 255/255（25 文件）、focused 17/17；全仓 leak（含 acceptance+red-audit+7 XML）pass=true，known-secret 0、high-risk baseline/new 0、new full-path 0、截图 secret/path 0、7/7 unique；链/范围/manifest 39 rows/40 files、HAP 未变、只读设备 updateTime 02:40:10.629 / Mission #220；ForEach key、capture 04→05、build1 TEMP stale-row 反例、Host seq105/106→113→115→116→118、无 turn 6、build1 turn 4 保留披露、A 四快照全等/B 仅 asOfSeq+updatedAt 变、events 64→92→101→119、home-stat changed 3 均复核。
  - **R-L1（low，证据披露；lead 收口 doc-only 已补）**：host-capture helper 使用官方 `pairRemote`；3 新快照 → 3 次 pairing；`.credentials.yaml` +1608 B = 3×536 B、mtime 吻合；已在 README §5/Q-L8、host-facts、device-facts、home-stat-diff、leak-scan 补充披露；业务读取 read-only、helper 配对为写路径、app/设备账本不变；内容未读。
  - **R-L2（low，steer 错误文案；lead 收口 doc-only 措辞已补）**：设置 error 后立即重读，成功路径清 error，明确文案仅瞬时/可能被读失败覆盖；未设备注入、不改 Host、不重试；已在 host-facts/device-facts/README Q-L3 更正；后续可保留 error 至下次用户动作。
  - **R-L3（low，helper/单测级；接受不改）**：`canSteerQueueItem` 空 id 返回 true；parser/页面拒绝，无页面可达；记为 Q-L9；改需新 HAP，不阻断。
  - **D-1（doc-only low；lead 收口已修）**：capture 05 XML mtime 02:41:00.778 是 tap log 02:40:59.313 后 +1465.7 ms、JPEG 02:41:01.269 为 +1956.0 ms；0.45 s 是 sleep 参数；host-facts/device-facts 已按实测时间更正。
  - **D-2（doc/evidence hygiene low；lead 收口已修）**：清理 3 个脚本 EOF 空行 + `docs/native-capabilities.md` 末尾 LF（无源码/HAP/内容语义变化；manifest/leak 重算）。
- **red-audit 纳入卫生说明**：red-audit 8 文件内容原样纳入；其中 `unit-tests-red.txt`、`composer-queue-focused-red.txt` 原 worktree 为 CRLF（git 自动归一为 LF blob）；lead 收口时同步为 LF（仅换行，文本内容不变），使 47/47 manifest 行与 HEAD blob/worktree 一致、0 CR。
- **lead 收口（本提交；closure；仅 docs/evidence/manifest + 纳入 red-audit 8 文件 + R-L1/R-L2/D-1/D-2 doc-only 修正；无 app 源码/tests/HAP/设备/Host/7 捕获/red-audit 内容变更；SHA/stat 见 git log）**：red 结论保持通过（有保留，仅切片）；未决 must-fix 0；R-L1/R-L2/D-1/D-2 已按 red 建议 doc-only 处理，R-L3 接受；closure manifest 47 rows/48 files = 39 author + 8 red-audit + manifest；red closure check 待做（PENDING）；仅切片、不计完成。

- **red closure check（2026-12-19 03:03 +08；task-49；只读；closure `ec102e10e60c3f5b43c92e14d9ba384e3912604e`；写仅 closure-check 2 文件 + acceptance closure notes）**：**`closure checked, PASS`（`closure-check.mjs` 4/4，0 fail；no must-fix）**；chain/scope、manifest 47/48、HAP 未变、R-L1/R-L2/D-1/D-2 关闭、R-L3 接受 Q-L9、CRLF intake acceptable；唯一 residual doc-only low **D-3**（`hostdiff.cjs`/`host-diff.txt` 旧摘要与 caps §25 旧正文仍用「不归因」措辞，可选 final 同步）；closure-check.txt 是 red notes 追加前快照，仍显示 closure pending；final record PENDING；仅切片、不计完成。
- **final record（本提交；final record；仅 docs/evidence/manifest + 纳入 closure-check 2 文件 + D-3 doc-only 同步 + 重算 final manifest；无 app 源码/tests/HAP/设备/Host/7 捕获/既有 red-audit 内容变更；本提交 SHA/stat 见 git log）**：**D-3 已同步**（`hostdiff.cjs` 旧摘要补 R-L1 helper pairing 注并重生成 `host-diff.txt`；caps §25 旧正文 `.credentials.yaml` 句改为「未读/未哈希/未解析；+1608 B=3×536 B 与 helper 3 次官方配对写入 3 条 journal 一致，不逐字节归因；详见 R-L1」）；**red-audit 10 文件** = 原 8 内容未改（两份日志仅 CRLF→LF，已披露/接受）+ 新 `closure-check.mjs`、`closure-check.txt`；**final manifest 49 rows/50 files = 39 author + 10 red-audit + manifest.txt**（按实际生成；49/49 sha+size、50/50 HEAD blob==worktree、0 CR、7 JPEG+7 XML 唯一/1320×2232、diff-check clean）；HAP `ff12eb36…`/4,035,235 B/02:40:08.282 未变；leak 高危 0/基线 1；P2/P1-05 框 `[ ]`；不默认 native；仅切片、不计完成。

## 8. 提交链与证据清单（final record state）

- 基线：`71baeeb422e0d1719b0aa31c365876728a51b609`（P2-04e final record，02:36:02 +08）。
- 提交链：基线 `71baeeb`（P2-04e final）→ feat `3cbd67c6863fa518e049d0a30412dc74b5f4f853`（02:44:57 +08；3 files +188/−6）→ author docs/evidence `d79231d487c63ccc317e438367efeb43fed7cf46`（02:44:59 +08；43 files +63431）→ lead closure `ec102e10e60c3f5b43c92e14d9ba384e3912604e`（02:57:40 +08；22 files +1366/−56；docs/evidence/manifest + red-audit 8 + doc-only 修正）→ red closure check 03:03 `closure checked, PASS`（4/4；0 fail）→ **final record 本提交**（SHA/stat 见 git log；纳入 closure-check 2 + D-3 doc-only + final manifest 49/50）。
- 根目录证据：`README.md`、`manifest.txt`（最终生成，含 sha256/size 行）、`build.txt`、`hap-facts.txt`、`composer-steer-contract.txt`、`device-facts.txt`、`ui-evidence-summary.txt`、`host-facts.txt`、`host-diff.txt`、`home-stat-diff.txt`、`composer-queue-focused.txt`、`unit-tests.txt`、`leak-scan.txt`、`host-before.json`、`host-build1-after.json`、`host-queued.json`、`host-after.json`、`home-stat-before.json`、`home-stat-after.json`、7 JPEG + 7 XML、脚本（`capture.ps1`、`ui-reader.mjs`、`host-capture.mjs`、`hostdiff.cjs`、`home-stat.cjs`、`home-stat-diff.cjs`、`leak-scan.cjs`）。
- `red-audit/` **10 文件**由 red 独立写入并原样收入 final manifest：原 8（`review.md`、`checks.mjs/.txt`、`leak-audit.cjs/.json/.txt`、`unit-tests-red.txt`、`composer-queue-focused-red.txt`，其中两份日志仅 CRLF→LF 已披露/接受）+ `closure-check.mjs`、`closure-check.txt`（2 新；closure-check.txt 为 red notes 追加前快照）。
