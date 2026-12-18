# P2-04f / P1-05e 红队独立复核 — Composer 待排队项提前注入当前轮（`session/updateQueue {kind:"steer"}`）

- **时间**：2026-12-19 02:54 +08（Asia/Shanghai）；只读复核，不 build/install/重启 Host/设备写/新 Host 写，不改作者源码、tests、HAP、README、manifest、P2-04f 作者证据或其他 docs；只写本目录 8 文件 + `docs/native-acceptance.md` red notes。
- **对象**：基线 `71baeeb422e0d1719b0aa31c365876728a51b609`（P2-04e final record）→ feat `3cbd67c6863fa518e049d0a30412dc74b5f4f853`（2026-12-19 02:44:57 +08；3 files +188/-6）→ author docs/evidence `d79231d487c63ccc317e438367efeb43fed7cf46`（02:44:59 +08；43 files +63431/-0；worktree clean）。
- **最终 HAP（build2）**：`ff12eb36cf68e6ee9da4f22199536b3db36e4d7e5a7af315276665701239f4fc` / 4,035,235 B / 02:40:08.282 +08；与作者证据一致，未再构建/安装；只读设备查得 bundle `updateTime=1797619210629`（02:40:10.629）、`firstInstallTime` 未变、Mission #220 FOREGROUND。
- **作者证据**：`artifacts/native/P2-04f/` 39 rows / 40 files（39 author + manifest；本 red 写入前）。
- **独立产物**：`checks.mjs` → `checks.txt`（108/108 pass，0 fail，6 soft）；`leak-audit.cjs` → `leak-audit.json` / `leak-audit.txt`（pass=true）；`unit-tests-red.txt`（255/255，25 文件）；`composer-queue-focused-red.txt`（17/17）。

## 01. 结论

**通过（有保留，仅切片）；未决 must-fix 0 项；仅 P2-04f 子切片，不计 P2-04 / P1-05 完成。**

- 核心可演示成立：build2 的「提前注入」把同一 id/rpc 的 queued 项从 `next-turn` 移到 `next-step`，在当前 turn 下一模型步骤被消费；同 turn、仅一条 `user/message`、无 turn 6、无重复。ForEach key 修复有 build1 反例 + build2 capture 04/05 正例。build1 作废但 turn 4 的 2 prompt + 1 steer 保留写入已披露并在 Host 快照/capture 02 可核。build2 证据/manifest/测试/leak 均自洽。
- **must-fix：0**（无核心功能、HAP、设备证据、Host 事件或测试 must-fix）。
- **low（非阻塞，详见 §05）**：R-L1 host-capture 辅助脚本的官方配对写入/凭据归因披露（建议 lead 收口前 doc-only 补充）；R-L2 steer 错误文案被紧接着的成功 `session/state` 重读清空（未注入，继承 remove 模式）；R-L3 `canSteerQueueItem` 对空 id 返回 true（仅 helper/单测，无页面路由）；D-1 0.45 s 等待与 capture mtime 的措辞差；D-2 3 个脚本 EOF 空行与 caps 无末尾换行（纯 newline 卫生）。
- 保留项 Q-L1–Q-L8 全部按作者披露接受；P2 六框 / P1-05 框保持 `[ ]`；原生实验预览；不声明默认 native。

## 02. 已独立核验

### 2.1 链 / 范围 / 工作树

- `git log`：`d79231d` → `3cbd67c` → `71baeeb` → `96eeaa1`；feat `--shortstat` = `3 files changed, 188 insertions(+), 6 deletions(-)`；author `--shortstat` = `43 files changed, 63431 insertions(+)`；总 `46 files`。
- feat 仅 `composer-queue.ts` / `NativeWorkspacePage.ets` / `tests/unit/composer-queue.test.ts`；author 仅新增 40 个 P2-04f 文件 + docs 3 个文件（acceptance/capabilities/workspace）；无 P2-04e/更早证据、HAP、build 产物、其他 docs 改动。author worktree 在 red 写入前 clean；`git diff --check` 仅 3 条 new blank line at EOF 警告（D-2）。
- 作者文档为纯追加：`git diff --numstat 71baeeb..d79231d -- docs` = acceptance +22、caps +11、workspace +2，删除 0 行；历史章节逐字节保留（仅 check 基准行改动）。

### 2.2 源码与 ForEach key 修复

- `composer-queue.ts` 导出一致：3 常量 / 4 interface 未变，helpers 9→12（总 export 16→19）。新 helper 直接 `import()` 探测：`buildQueueSteerArgs(' session-abc ', ' msg-1 ')` 精确为 `{request:{sessionId:'session-abc',itemId:'msg-1',action:{kind:'steer'}}}`；空/空白/超长 id 拒绝；`parseQueueSteerAccepted` 仅 `{accepted:true}` 为真（`'true'`/1/`{}`/null/`[]` 均 false）；`canSteerQueueItem` 仅 `running && placement==='queued'`。
- `NativeWorkspacePage.ets:4250-4260` 共享 busy 同时含 `composerQueueRemovingId` + `composerQueueSteeringId`；`steerQueuedItem`（`:4262-4326`）入口守卫 `sdk/disposed/session/screen==='history'/busy`；`canSteerQueueItem` 失败 -> 报错并重读；`buildQueueSteerArgs` 失败 -> 仅报错；仅一次 `sdk.call('session/updateQueue', args, 15000)`；无 `session/prompt`、无取消、无 edit、无自动重试（无 retry/setTimeout loop）。
- **steer 迟到回执守卫**：开始 `composerQueueSteerToken += 1` 并捕获 `steerToken`；`.then` 与 `.catch` 两处均为 `disposed || historySessionId !== sessionId || screen !== 'history' || steerToken !== composerQueueSteerToken` 丢弃；`resetComposerQueue`（`:4117-4129`）清 `composerQueueSteeringId` 并递增 token（`aboutToDisappear` / `openHistory` / `backToList` 均调用）。不会把旧 steer 回执写回新会话/新 steer。
- **成功路径**：只认 `outcome.ok && parseQueueSteerAccepted(outcome.value)`，清 steeringId、置「已提前注入当前轮（Host 已确认）；将在当前轮下一模型步骤生效。」note，立即 `refreshComposerQueue` + 500 ms 后重读；无乐观更新。**错误路径**：`session/steer-unavailable` / `session/queue-item-not-found` 分文案，其他错误/异常/回执异常有不确定文案并重读；未自动重试（R-L2 见 §05）。
- **ForEach key**：`:6242` 为 `item.id + ':' + item.placement + ':' + item.rpcId + ':' + item.text`。旧 key 仅 `item.id` 在 queued→steering 同 id 时不会更新 item 参数；新 key 在 placement 变化时换 key 重建行。`item.id` 唯一，变化维度都纳入；不依赖未变的状态；相邻文本/ rpcId 改变同样换 key。
- **UI 语义**：`:6213` 仅 `placement==='queued' && composerTurnRunning` 渲染「提前注入」；in-flight 文本 `注入中…`（id 仍 `composer-queue-steer-...`）；`steering` 行走 `queuePlacementLabel` =「注入当前轮」且不进入该 if；「移除」保留但颜色/入口受共享 busy 约束；note 在 `composerStatusText()` 中优先于队列 note（`composerQueueSteeringId` → 正在提前注入…；成功后 note）。
- build1 旧行为外部佐证（只读 `%TEMP%`、非证据、未复制）：`p204f-05-steer-accepted.xml` 同时出现「排队中」+ `composer-queue-steer-31191803-...`「提前注入」+「已提前注入…」note；与作者 Q-L1 build1 症状一致。build1 HAP 已被 build2 替换，build1 字节/大小仅作者记录（见保留项）。

### 2.3 Host 合同与事件（独立重算）

- Host rc3 源码（只读）复核：`dsh-api-session-controller/src/commands.ts:469-547` `updateQueue`；`:511-522` 先查 `next-turn`/`next-step`，`steer` 要求 target next-turn 且 `agent.status==='running'`，否则抛 `session/steer-unavailable`；找不到抛 `session/queue-item-not-found`；`:538-541` `agent.inbox.remove(itemId)` + `agent.steer(message)`，返回 `{accepted:true}`。`dsh-agent-loop/src/agent.ts:168-187`：`steer` → `send(message,'next-step',true)`，同一 UserMessage 插入 next-step，不新建 prompt RPC。
- `session/state` 队列投影（`dsh-api-session-controller/src/state/controller.ts:210-221`）：nextTurn→`queued`；nextStep 中 user source→`steering`；其他→`context`。与 `canSteerQueueItem` / UI 条件一致。
- **四快照独立校验**：`host-before.json` 与 `P2-04e/host-after.json` 字节相同（sha256 一致）；24 sessions 全四；A row、A detail（briefs 23，cursor 22）四快照全等；workspace/follow、presetRoster、catalogDefault 全四相等；catalogFailures 空。
- **B 行/投影**：仅 `projectionsAsOfSeq 63→118`、`updatedAt 1797617238566→1797619266007`（02:07:18.566→02:41:06.007）变化；title `撰写《排队》中文文章`、cwd、blank false、running false、agentAvailable true、formatStatus、projectionsKind 不变；projection 仅 asOfSeq 与 `sessionListMetadata.lastPromptAt` 变，agentPreset standard、agentPresetSelectable false、modelSelection vigo-dsv41-flash/low 不变。
- **事件计数**：B events `64→92→101→119`；cursor `63→91→100→118`；projectionsAsOfSeq `63→91→100→118`；B log 94,129→174,503 B；projcache 30,252→30,916 B；home-stat 57→57、恰 3 changed（B log、B projcache、`.credentials.yaml`），A log/projcache 及其他 54 不变。
- **最终 HAP turn 5（seq 92..118）**：seq92/96 prompt #1 《窗》 rpc `e8f2b8b2…`；seq97 queued prompt #2 `7f17b3a7-7535-4a77-8a36-1198d6f16ca0` / rpc `22200dc6-4cc4-4280-991c-9eab7b7a2bd6`，02:40:45.242；seq105 02:40:59.268 `next-turn` `removedCount:1, inserted:[], outcome:"canceled"`；seq106 02:40:59.269 `next-step` inserted 同 id/rpc；seq113 02:41:05.995 `next-step` 消费 removedCount 1；seq114 `step/start {turn:5,step:3}`；seq115 02:41:06.007 `user/message` 同 id/rpc **仅一次**；seq116 assistant `P2-04F 最终注入成功。`；seq117 step/end；seq118 turn/end `{turn:5,completed}`。
- **同 id/rpc 计数**：rpc `22200dc6…` 仅在 seq97 splice、seq106 splice、seq115 user/message 三次事件出现；无重复 user/message；无新 next-turn prompt，无 turn 6；所有 turn/start = [1..5]、turn/end = [1..5] 全 completed。
- **build1 turn 4（seq 64..91）**：seq64 prompt #1 《灯》 `fa577c3e…`；seq70 queued prompt #2 `31191803…`/rpc `c0fe66d6…`；seq78 next-turn canceled；seq79 next-step 同 id/rpc；seq86 消费；seq87 step 3；seq88 user/message 同 rpc 仅一次；seq89 reply；seq91 turn/end turn4 completed。rpc `c0fe66d6…` 只在 seq70/79/88。
- **整切片（事件推导，无原始 RPC transcript = Q-L8）**：4 个新增人类 prompt（seq64/68、70/88、92/96、97/115；全 next-turn insert）；仅 2 次 next-step insert（seq79/106，均为 steer 同 id/rpc）；仅 2 次 `outcome:"canceled"`（seq78/105）；无额外 next-turn insert；无独立 remove 事件（无「remove 后不 reinsert」）；无 prompt mode=steer（否则会新增 next-step 新 rpc insertion）；4 prompt + 2 steer 与作者账本一致。
- **build1 HAP 身份** 仅作者记录（`cd3c834f…`/4,035,017 B；build1 log 存在，`BUILD SUCCESSFUL in 12 s 65 ms`，`33 tasks: 17 executed, 16 up-to-date`）；build2 log `11 s 968 ms`、9 个既有 warning（NativeWorkspacePage 858/867 等）+ No signingConfig、无 ERROR；HAP 含 P2-04f 字符串与两个错误 code。
- **只读设备复核**：`hdc list targets` = 127.0.0.1:5555；`bm dump -n com.asmh1989.dshremote` 的 `updateTime=1797619210629`（02:40:10.629）、`firstInstallTime=1797501348643`（未变）；`aa dump -l` 显示 Mission #220 `com.asmh1989.dshremote:entry:EntryAbility` FOREGROUND。未做 hdc 写入、未抓新图、未读凭据内容。

### 2.4 设备捕获 / Toggle / 坐标 / 取数

- 14 文件 mtime 逐一核对与 README/device-facts 表完全一致（XML 先、JPEG 后）：01 `.177/.666`、02 `.462/.995`、03 `.194/.684`、04 `.166/.637`、05 `.778/1.269`、06 `.283/.725`、07 `.961/.417`（同日 02:40/02:41）；7 JPEG + 7 XML 全 1320×2232、各自 7/7 sha 唯一、无跨集重复。
- 逐 capture 解析实际节点并核数：02 `事件 92 · 用户 5 · 助手 4 · 工具 10 · 隐藏 68`（build1 结果 `P2-04F 提前注入成功。` 可见），03 `97/6/4/10/72`，04 `98/6/4/10/73`，05 `107/6/4/12/79`，06 `119/7/5/14/86`；均与作者表一致。
- **04**：`排队中` + preview + `待处理队列 · 1 条` + note 已加入排队；`#composer-queue-steer-7f17b3a7…` bounds `[945,1760][1125,1835]` center `(1035,1797.5)`；`移除` bounds `[1143,1760][1257,1835]` center `(1200,1797.5)`；行 id `composer-queue-item-7f17…`。
- **05**：`注入当前轮` + preview + note `已提前注入当前轮（Host 已确认）；将在当前轮下一模型步骤生效。` + **仅 `移除`**；**无** `composer-queue-steer-*` 节点、**无**独立 `提前注入` 文本（note 内「已提前注入」不算控件）；行 id 仍同一 `composer-queue-item-7f17…`。视觉人工审阅 04/05 亦确认。
- **Toggle**：03/04/05 各恰 1 个 Toggle，bounds `[1122,2038][1242,2110]`，`checked=false`，`本机保存` 行存在；02/06 无 Toggle、无 `本机保存` 行（OFF、草稿空、idle）；07 列表无。未点 Toggle，无 Asset Store/草稿内容读取路径。
- **坐标纪律**：临时 dump 佐证：q4 `发送` bounds `[1136,1908][1227,1961]` → center `(1181.5,1934.5)` = tap `(1182,1935)`；q5 `排队` bounds `[1142,966][1233,1019]`、queue button `[1103,920][1272,1064]` → center `(1187.5,992)` = tap `(1188,992)`；04→05 `提前注入` center `(1035,1798)`；所有 tap 坐标均不在 Toggle 区间；未沿用旧 tap（与 P2-04e MF-1 不同）。返回 Back 后 07 在列表，标题不变。
- **05 时点**：Host seq105/106 02:40:59.268/269（tap log 02:40:59.313），capture 05 XML 02:41:00.778 已含 events 107；bridge 成立。无 steering 窗口内 Host `session/state` 快照（Q-L3 接受）；未把 capture 05 说成 Host state 快照。
- 06 显示 prompt #2 气泡 + 回复 `P2-04F 最终注入成功。`，无队列条/note/Toggle，idle 发送；01/07 显示 24 会话、B 标题；07 刷新于 02:41。

### 2.5 证据完整性 / 测试 / leak

- **manifest**：39 rows / 40 files；行名 == 39 author 文件（无缺重、无 build1/temp/PNG/下划线文件）；39/39 sha256+size、39/39 HEAD blob==manifest；40/40 worktree==HEAD（含 manifest）；33 文本全 LF/0 CR；manifest 头 `files: 39 rows / 40 files = 39 author + 0 red-audit + manifest.txt`；`generatedAt 18:44:54.233Z` = 02:44:54 +08（state 02:44）；作者原样、无 red-audit。
- **独立复跑测试**：`node --test tests/unit/*.test.ts` → **255 tests / 255 pass / 0 fail**（25 文件）；`node --test tests/unit/composer-queue.test.ts` → **17/17**（3 个 P2-04f 用例）；日志见 `unit-tests-red.txt` / `composer-queue-focused-red.txt`；与作者 `unit-tests.txt` / `composer-queue-focused.txt` 计数一致。旧 14 测试未变；新增 3 测试断言 exact steer 请求、严格回执、running+queued gating。
- **作者 leak**：27 text / 0 high-risk / 1 pre-existing baseline（caps P0-06 行；作者 scanner 明示不含 acceptance）；未越界。
- **red 全仓扫描**（含 acceptance/caps/workspace、P2-04f 所有文本含 7 XML、red-audit、全部 repo 文本；不读 `.credentials.yaml` 内容）：known-secret literal hits **0**（已知值 10 个来自 TEMP owner-url/cookie/anonymous 与 env；`.credentials.yaml` 不加载）；high-risk pattern baseline 0 / new 0；full user-path 仅 2 个 baseline 文件（acceptance 21、caps 1，均 baseline x21/x1，**new 0**）；screenshots 7/7 unique，screenshot secret/path hits 0；duplicate cross-evidence 0；`pass=true`。详见 `leak-audit.json` / `leak-audit.txt`。
- **作者证据边界**：所有 JPEG/XML/JSON 均来自 build2（capture 02 含 build1 turn 4 的**历史结果**，不是 build1 截图）；build1 临时截图不在 P2-04f 目录（只存在 TEMP 供本 red 只读佐证，不入证据）；无 raw RPC/mux transcript（Q-L8）；Home inventory 为 stat-only，`sessions/--%ENC_CWD%--/`、24 个占位、0 raw dash-key。

## 03. Build1 作废 / 写入披露复核

- **作废充分**：build1 在设备上发现「同 id queued→steering 行不刷新」后，改 key → 重建 build2 → 2 安装/2 冷启动；全部 7 JPEG + 7 XML 来自 build2（capture 02 仅含 build1 的历史 turn 4 结果，非 build1 画面）；build2 后无再构建/安装；HAP hash/size/mtime 未变；无 build3。
- **写入披露充分**：build1 的 Host turn 4（2 prompt + 1 steer；events 64→92）保留在 B 历史，`host-build1-after.json`（02:39:08.926）独立保存，capture 02（events 92、用户5、助手4、工具10）可见；最终 turn 5 的 seq92..118 续接，整切片事件账本 = 4 prompt（全 queue）+ 2 steer，无 remove/cancel/edit/selectModel/preset/workspace；A/workspace/roster/catalog 不变；`.credentials.yaml` stat 变化已披露、不称零写入。
- **build1 残留边界**：build1 HAP（`cd3c834f…`/4,035,017 B/02:38:00.396）/build1 临时截图未入库、不可独立复算哈希；build1 log 与临时 capture 仅 TEMP 佐证（build1 SUCCESS 12 s 65 ms、stale row 确实发生）；从 build2 无法「回到 build1」验证旧 key 缺陷，但 capture 04→05 与 build2 HAP 字符串/构建记录足以证明修复。归 Q-L1/保留项，不阻断。

## 04. 逐项 Q-L 接受

| 项 | 内容 | red 判定 |
|---|---|---|
| Q-L1 | build1 因 key 仅 id 行不刷新；build2 key id+placement+rpcId+text；全部最终证据 build2；build1 Host 写入保留披露 | **接受**；源码 key、build1 TEMP 反例、capture 04→05 正例、capture 02 Host 写入均独立复核 |
| Q-L2 | 仅一个最终-HAP steer（另一次 build1）；未做多次/多个/并发/批量/编辑/steering 移除/停止交互；无故障注入 | 接受为覆盖限制；不据此宣称全面 |
| Q-L3 | steering pending 窗口未拍 Host state（host-queued 在前、host-after 在后、capture 05 + seq105/106/113/115 桥接）；steer-unavailable / queue-item-not-found 仅代码审查未设备触发 | 接受；bridge 成立；错误路径未注入（R-L2 补充） |
| Q-L4 | 按钮仅 queued && composerTurnRunning；渲染→点击间轮结束竞态未设备实测；`canSteerQueueItem` 拒绝并报错重读 | 接受；代码 gating 正确；未注入 |
| Q-L5 | steering 行仍显示移除（Host remove 支持 next-step）；未设备实测移除 steering；P2-04e remove 迟到回执 R-L2 未修；steer 路径用 token + session/screen/disposed + 共享 busy | 接受；P2-04e R-L1–R-L5 继承保留 |
| Q-L6 | `注入中…` 瞬态未入证据；`注入当前轮` 已证 | 接受；in-flight 仅代码/单测，capture 05 为已确认后 steering 行 |
| Q-L7 | P2-04e R-L1/R-L3/R-L4/R-L5 仍按 final 保留；P2-04e 历史 HAP 不受影响 | 接受；本切片未改 P2-04e 证据/行为边界 |
| Q-L8 | 无原始 RPC/mux transcript；写入账本由 Host 事件/快照/UI 推导；无页面单测；build1 一次只读探针错 envelope（非 app、未改写 Host、不入证据） | 接受；事件独立重算一致；见 R-L1 凭据披露补充 |

## 05. 低项 / 保留（非阻塞；未决 must-fix 0）

### R-L1（low，证据/披露完善；继承 P2-04e 同类 host-capture 模式；建议 lead 收口前 doc-only 补）

- **事实（代码 + 数据独立复核）**：`artifacts/native/P2-04f/host-capture.mjs:3,7` 导入并 `await pairRemote({runtime: ...})`；`tools/native-p05/prompt.mjs:133-158` 的 `pairRemote` 调 `pairAndApprove`；`tools/native-probe/lib/pairing.mjs:70-149` 依次 `pairing/request`、owner login、`remoteConnection/pairingRequests`、`remoteConnection/decidePairing`、`pairing/status`，返回**新的** `dsh-remote-*` cookie。Host rc3 源码：`dsh-client-remote-connection/src/pairing-routes.ts:111-123` 完成时发 cookie；`remote-sessions.ts:220-230` 首次认证走 cookie；`remote-credentials.ts:137-159,160-177,235` 的 admit/save 通过 `credentials.modifyRecord` 写 remote cookie journal；Host 的凭据文件即 `$DSH_HOME/.credentials.yaml`（`dsh-credentials-local`）。
- **数据佐证**：本切片 3 个新快照（`host-build1-after.json` / `host-queued.json` / `host-after.json`）各跑一次 host-capture → 3 次新 pairing；`host-before.json` 为 P2-04e after 副本（字节相同，0 次新 pairing）。home-stat `.credentials.yaml` 62,671→64,279 B，**+1608 B = 3 × 536 B**；mtime 02:41:22.232 恰在 host-after capturedAt 02:41:22.298 前 66 ms。数值本身不是内容读取，不证明每条记录内容，但与「3 次 pairing 写入凭据 journal」高度一致。
- **披露差**：作者文档多处称 Host 快照为「read-only GET snapshots」（`host-facts.txt:1`），`README.md:52` / `host-facts.txt:43` / `device-facts.txt:31` / `leak-scan.txt:9` 对 `.credentials.yaml` 只写「仅 stat / not read / hashed / parsed / not attributed」，**未披露** host-capture 自身进行官方配对、每次新快照新增一条 remote credential journal（很可能就是 +1608 B 的来源）。`README.md:50` 的 app 写入账本不含 helper 管理写入；这是证据采集辅助脚本的 Host 凭据写入，不是 app/设备业务写。
- **影响/定级**：`.credentials.yaml` 大小/mtime 变化本身已披露且「不宣称零写入」；A/B/queue/事件/7+7 证据均不受影响，无源码/HAP 需改；故列为 low 证据披露项，不阻断切片通过。但「read-only snapshots」与「不归因」在已知 helper pairing 机制下不够准确；**建议 lead 在收口/final record 做 doc-only 补充**：说明 host-capture 使用官方 `pairRemote`、3 个新快照产生 3 次 pairing、很可能向 `.credentials.yaml` 写入 3 条 journal（+1608 B；不读取/不哈希内容），将「read-only」限定为「不写 session/inbox/workspace 业务数据」，并从「不归因」改为「app/设备未写；helper 配对为已观察到的可能来源」。若 lead 采用最严格的披露标准，此项可作为 **doc-only must-fix** 处理（不动 HAP/源码，red 可轻量重核）；按与 P2-04e 已接受口径的一致性，本 red 将其列为 low。

### R-L2（low，新增 steer 错误路径 UX；未设备注入；继承 remove 模式）

- `NativeWorkspacePage.ets:4295-4304`（`steer-unavailable` / `queue-item-not-found` / generic）及 `:4307-4311`（回执异常）、`:4317-4325`（catch）先设 `composerQueueError`，随即 `refreshComposerQueue(sessionId)`；而 `refreshComposerQueue` 成功路径 `:4172` 立即 `this.composerQueueError = ''`。因此「当前轮不再接受提前注入…」等明确文案只在重读返回前的瞬间存在，`session/state` 成功后即被清空（若 state 失败则被「队列状态读取失败」覆盖）。错误条仅在 `composerQueueItems.length>0 || composerQueueError.length>0` 且未清空时可显示。
- 影响：错误提示（尤其是新映射的两条）实际不可稳定观察；不改变 Host 状态/不重试/不重复 steer；作者 Q-L3 已声明错误路径仅代码审查未设备触发，未在设备证据中宣称看到该错误条。建议后续（非本切片 HAP 改动）：error 保留至下次用户动作或 state 读失败不覆盖已确认的 steer 错误文案，或在 Q-L3/README 把「明确文案」限定为「即时设置、重读成功后被清除」。

### R-L3（low，helper/单测级；无页面可达路径）

- `composer-queue.ts:288-290` `canSteerQueueItem` 只判 `running && placement==='queued'`；`tests/unit/composer-queue.test.ts:250` 明确断言 `id:''` 仍 `true`。实际 `parseComposerQueueState` 在 `:178` 拒绝空 id 入 `otherCount`，页面 `buildQueueSteerArgs` 在 `:4274-4278` 对空 id 返回 null 并报「排队项无效」，不会发请求。仅 helper 合同不检验 id；建议未来 helper 加 id 非空或改测试断言；不影响本切片。

### D-1（doc-only low）：0.45 s 等待与 capture 05 mtime 的措辞

- `host-facts.txt:49` 写「0.45 s after steer tap capture 05 shows 注入当前轮」；`device-facts.txt:19` 写 tap log `02:40:59.313` 后「wait 0.45 s」。实际 capture 05 XML mtime `02:41:00.778`（+1,465.7 ms）、JPEG `02:41:01.269`（+1,956.0 ms）。0.45 s 看来是 wait 参数（随后 dump/recv 命令耗时约 1 s），不是 capture 时间；README 表的 XML/JPEG 时间本身准确。仅措辞；状态/顺序（Host 105/106 → capture 05 → 113/115）不受影响。建议改为「wait 0.45 s 后 dump/recv；capture mtime 00.778/01.269」。

### D-2（doc/evidence hygiene low）：EOF newline

- `git diff --check 71baeeb..d79231d` 退出 2：`artifacts/native/P2-04f/capture.ps1:9`、`host-capture.mjs:44`、`hostdiff.cjs:53` 各 `new blank line at EOF`（每个文件末尾 2 个 LF，脚本语法/执行不受影响；无 CR）。
- `docs/native-capabilities.md` §25 新末尾行无 trailing LF（`git show HEAD:...` 末尾为中文句号 UTF-8 `0x82`，baseline 有 LF）。
- 均为纯空白/换行；可选在 lead 收口/ final manifest 重算时清理（若改作者文件则需重算对应 manifest/leak；不改不影响结论）。

### 保留项（非 low，均在 Q-L 接受范围内）

- 仅 1 个最终 steer；无多次/多个/并发/批量；无 stop-with-steering/移除 steering 设备路径；无错误注入/超时/异常；无 steering 窗口 Host state；无原始 RPC transcript；`注入中…` 未截图；build1 HAP/临时截图未入库（仅作者记录/TEMP 佐证）；P2-04e R-L1–R-L5 继承未改；`.credentials.yaml` 内容未读/未哈希（red 同样不读；见 R-L1）。

## 06. 产物与复核命令

- `artifacts/native/P2-04f/red-audit/checks.mjs` / `checks.txt`：独立 108 checks，**108 pass / 0 fail / 6 soft**；覆盖链/范围、manifest、HAP、Host 事件、home-stat、UI 捕获、helper 动态探测、源码静态、docs/复选框、测试日志、helper 披露观察。
- `artifacts/native/P2-04f/red-audit/leak-audit.cjs` / `.json` / `.txt`：全仓 + P2-04f 含 red-audit/7 XML；pass=true，known-secret 0，high-risk 0/0，new full-path 0，screenshot 0/0，7/7 unique；不读取 `.credentials.yaml`。
- `artifacts/native/P2-04f/red-audit/unit-tests-red.txt`：255/255；`composer-queue-focused-red.txt`：17/17。
- `artifacts/native/P2-04f/red-audit/review.md`（本文件）。
- 复核命令：`node artifacts/native/P2-04f/red-audit/checks.mjs`；`node artifacts/native/P2-04f/red-audit/leak-audit.cjs`；`node --test tests/unit/*.test.ts`；`node --test tests/unit/composer-queue.test.ts`。只读设备：`hdc list targets`、`hdc shell bm dump -n com.asmh1989.dshremote`、`hdc shell aa dump -l`（未写设备）。
- 本次 red 写集：上述 red-audit **8 文件**（checks.mjs/.txt、leak-audit.cjs/.json/.txt、unit-tests-red.txt、composer-queue-focused-red.txt、review.md）+ `docs/native-acceptance.md` red notes；未改作者 README/manifest/P2-04f 证据/源码/tests/HAP/其他 docs；未 commit。
- **给 lead 的收口提示**：作者 manifest 现为 39 rows/40 files；纳入本 red-audit 8 文件后，closure/final manifest 预期 **47 rows / 48 files = 39 author + 8 red-audit + manifest**（按实际重算；若 lead 只纳入部分 red 文件或新增 closure-check，按实际）。最终记录前建议：回填 closure SHA/stat、处理 R-L1 的 doc-only 披露、按需处理 D-2 换行/ D-1 措辞；不改 HAP、不重跑设备。
