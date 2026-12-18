# P2-04e red 独立复核（首轮）— Composer 运行中 queue / session/state / updateQueue remove

- 复核人：red-verifier；时间：2026-12-19 02:19 +08（Asia/Shanghai）；只读作者代码/证据/设备快照/HAP；未 commit、未 build/install、未操作设备/Host；只写 `artifacts/native/P2-04e/red-audit/` 与 `docs/native-acceptance.md` red notes。
- 对象：HEAD `32d0312143f114c27d1e1a60a53f24745e13e780`（author docs/evidence；2026-12-19 02:13:08 +08；52 files +34795）；feat `a63004da1171bcd3b79a4706958327c8b52ba399`（02:11:22 +08；3 files +770/−9）；基线 `38b1c21e3a1b2b284f91a8edfdc56fbfcc50cfff`（P2-04d final）；HAP `6bc6cf49674cfd8380d14ddb91ed08e5a470fd737fb5ce00e5a6e8d352ebd171` / 4,022,268 B / 02:05:34.492 +08（未变）。

## 1. 结论

**首轮：暂不通过（must-fix 2 项，待作者修正后 red 定向重核）；核心 queue 实现、Host/设备证据主体通过；无源码/HAP 功能 must-fix。**

- **MF-1（must-fix；证据/文档 + 未披露的设备本地副作用；无需重建 HAP）**：02:06:38.406 的「过时坐标点击未发送」并非「did nothing」——该点击落在键盘收起后移到屏幕底部的 `本机保存` Toggle 上（capture 04 Toggle bounds `[1122,2038][1242,2110]`，点击 `(1182,2053)` 在内），把 P2-04b 的**默认 OFF opt-in 跨进程草稿保存**意外打开。证据：capture 03 footer `未开启本机保存`；capture 04 明确出现 `已开启：草稿将加密保存到本机` 且 Toggle 视觉为 ON；capture 05–10 footer 均为 `本机保存已开启 · 草稿将按会话加密保存`；capture 10（最终证据）仍 ON，`清除` 未点。`device-facts.txt:15` 却写「did nothing」，README §3/§4/§6（Q-L7 仅说「既有可见元素…草稿『本机保存已开启』在捕获中出现」，README:90）与 acceptance/caps/workspace 均未披露 opt-in 被开启、可能发生的加密草稿本地写入、以及最终仍 ON 的残留状态。必须更正并披露；建议同时清除设备残留（或明确作为已披露残留接受）。详见 §4.1。
- **MF-2（must-fix；守卫声明与代码不符；可 doc-only 修正保留 HAP，若修代码需重建/重装）**：`removeQueuedItem` 的 `.then`/`.catch` 只检查 `this.disposed || this.historySessionId !== sessionId`（`NativeWorkspacePage.ets:4207-4210`、`4233-4235`），**没有** `screen === 'history'`、没有 removal token、没有 `composerQueueRemovingId === item.id` 检查；而 `backToList()` 不清 `historySessionId`（仅 `screen='list'`），`resetComposerQueue()` 清 `removingId` 并递增 token 但回调不检查 token。回到列表/重开同一会话（旧 remove 仍在途）时，迟到的 accepted/failed/catch 仍会写入旧页面状态，可清掉新一次 remove 的 `composerQueueRemovingId`、覆盖 note/error 并破坏单飞。README §2（README:32）「会话/页面变更后迟到回执丢弃（disposed/session 守卫；reset 清 removing 与 token）」、workspace（`docs/native-workspace.md:141`）与 caps §24 的「token/session/screen/disposed 守卫」表述对 remove 不成立。最小建议见 §4.2。**若采用 doc-only 修正，代码竞态本身保留为低项 R-L2（未注入）；本 must-fix 是失实的守卫声明/未披露的边界。**
- **D-1（doc-only low，非阻塞）**：capture 01/11 的时间在 README §3（README:42）、device-facts:12、hap-facts:20/24 写成 `02:06:07.409` / `02:08:14.701`，并称 hap-facts 为「mtime」；实际文件 mtime 为 `02:06:07.319` / `02:08:14.632`（README §4:46、ui-evidence-summary、实际 stat 一致；`.409/.701` 是 capture log 约晚 0.07–0.09 s 的时间）。其余 `.590/.964/.622/.340` 相对 mtime 是 ≤1 ms 的舍入，不报。无功能影响；建议统一为 mtime 或明确标 log 时间。
- **低项/保留**：R-L1（context/malformed-only 的 otherCount 队列不渲染队列条，`queueCountText` 分支 UI 不可达；Q-L5 只披露文案未设备出现）；R-L2（remove 回列表/重开同会话迟到回执竞态，见 MF-2；doc-only 修正后作为未注入低项保留）；R-L3（remove 的 unauthorized/forbidden 分支不回读 state，与 README:32「失败/回执异常/异常 → 立即重读」略有不符）；R-L4（queue send 迟到回执在回列表/重开同会话时仅 disposed/sameSession；可能清掉新发送的 posting 状态；沿用既有 P2-04a 模式，未注入）。均非阻塞，但 Q-L2/Q-L5 表述应一并校正。
- **Q-L1–Q-L10**：Q-L1、Q-L3、Q-L4、Q-L6、Q-L8 接受；Q-L2、Q-L7、Q-L9、Q-L10 需随 MF-1/MF-2/R-L2 修正（Q-L5 建议补 R-L1 注）。其余保留限制接受（见 §5）。
- **独立核验通过（除上述发现）**：252/252 单测（25 文件）、focused 14/14；`checks.mjs` 4/4；`logic-check.mjs` 9/9（含 findings）；manifest **48 rows / 49 files = 48 author + manifest**，48/48 sha+size、HEAD blob==worktree、38 text LF/0 CR、11 JPEG+11 XML 全唯一且 1320×2232；HAP 未变；Host 五快照/6 页数据点/Home stat 核心声明全部对上；red 全仓 leak（含 acceptance）pass=true/newPath=0/known-secret=0/high-risk 0/0/screenshot 0-0；作者 leak 28/0/1、host 快照脱敏确认。详见 §2–§3 与 `checks.txt`、`logic-check.txt`、`leak-audit.txt`。

## 2. 独立核验结果（通过部分）

### 2.1 提交/边界/HAP
- 链：`38b1c21`（02:01:50 +08）→ feat `a63004d`（02:11:22 +08；3 files +770/−9：`composer-queue.ts` 新 272 行、`NativeWorkspacePage.ets` +288/−9、`composer-queue.test.ts` 新 210 行）→ author `32d0312`（02:13:08 +08；**52 files +34795**；total **55 files +35565/−9**）。author 提交未改 app/tests；P2-04d/P2-04c/P2-04b 历史未改；历史 HAP 替换关系与披露一致。
- HAP 现文件实际：sha `6bc6cf49…`、**4,022,268 B**、mtime **02:05:34.492 +08**；未被 red 重建/安装；`app`/HAP 在 author 提交未变；red 未做 build/install/device/Host 操作。build 1 记录与 9 条既有警告/`No signingConfig` 与 `build.txt`/`hap-facts.txt` 一致（未独立重跑构建，按只读证据核验）。
- author 证据提交：48 个作者文件 + `manifest.txt` = 49；manifest 48 rows / 49 files，48/48 工作区 sha+size 与 HEAD blob 全部相等；无缺/多/重复；38 text LF/0 CR（含 JSON/XML/MJS）；11 JPEG+11 XML 唯一、全部 1320×2232；`manifest.generatedAt` 18:13:05.908Z（02:13:05.908 +08）与 author commit 02:13:08 相符。
- 作者与 red 边界：red 未改作者 README/manifest/证据/source/tests/HAP；red-audit 独立（本文件 + checks/logic/leak/unit logs，共 **10 文件**）。

### 2.2 源码/逻辑/守卫（去除 MF-2 后的通过项）
- `composer-queue.ts` 272 行；3 常量（160/300/44）/4 接口/9 helper；无 import、无 transport/storage/credential 代码。`parseComposerQueueState`：running 必须 boolean、queue 必须 null/数组，否则 null（未知，不冒充空）；queued/steering 文本项保留、context/malformed 计 otherCount、纯非文本占位、多 text 换行合并、300 字/44 预览上限；queue:null 合法空；输入不变异；独立动态 probes 通过。`buildQueueStateArgs`/`buildQueueRemoveArgs` 精确；空/超长 id→null；`parseQueueRemoveAccepted` 仅严格 `accepted===true`（`'true'`/1/missing/null/array 均 false）。
- 页面：运行中不再提前 return；`queueMode=composerTurnRunning`；`#composer-queue-send` 仅运行中且草稿非空（空白只显示停止）；`session/prompt` 每次单发、`queueMode` 下 accepted 且同会话才清草稿/note/`composerPhase='idle'`，立即 + 700 ms 读 `session/state`；失败/不确定保留草稿并提示不自动重试；`buildPromptArgs` 原本即 `mode:'queue'`（`composer.ts:158-173` 复核）。
- `refreshComposerQueue`：**token + historySessionId + screen==='history' + disposed** 四守卫；`session/state` 单次 12000 ms；malformed/failure 保留旧 display 并报错；success 才更新 items/otherCount；token 丢弃迟到 state 回执。计时器仅一次性 setTimeout（open、running 变化、accepted 700 ms、remove 600 ms）；全页无 `setInterval`，无持续轮询；trigger 与文档一致（R-L1 除外）。
- `removeQueuedItem`：入口单飞 `composerQueueRemovingId.length>0`；精确 args；无乐观删除（成功/失败分支均未改 items）；仅 `accepted:true` 才 success；`session/updateQueue` 仅 1 次调用、无自动重试；成功 note + 立即 + 600 ms 重读；失败/回执异常/catch 清 removing 并重读。**除了 §4.2 的页面/token 守卫缺口。**
- 纯模块与 14 项 focused 测试单测覆盖；作者 `unit-tests.txt`/`composer-queue-focused.txt` 已独立复跑比对（见 §2.3）。

### 2.3 单测独立复跑
- `node --test tests/unit/*.test.ts`：**252/252 pass，0 fail**（25 文件；日志 `unit-tests-red.txt`）。
- `node --test tests/unit/composer-queue.test.ts`：**14/14 pass，0 fail**（`composer-queue-focused-red.txt`）。
- 独立 `logic-check.mjs` 9/9（动态 helper probes + 静态页面/源码断言；findings 见 §4）。

### 2.4 Host 五快照 / 事件（独立重算，全部对上）
- `host-before` 18:05:49.358Z / `host-mid` 18:07:02.573Z / `host-remove-queued` 18:07:32.651Z / `host-remove-after` 18:07:37.961Z / `host-after` 18:08:11.239Z（均 +08 = 02:05:49.358 / 02:07:02.573 / 02:07:32.651 / 02:07:37.961 / 02:08:11.239）。
- 24 sessions 五份相同；**A 行与 A detail 五份逐字节相同**（events 23、cursor 22、running=false、queue=[]、briefs 同）；workspaceFollowBaseline 五份相同（items 2、archivedSessionIds/pinnedSessionIds 同）；presetRoster（5 行，standard 默认）、catalogDefault（Low）、catalogFailures [] 五份相同。仅 B 行变：title null→`撰写《排队》中文文章`；blank true→false；`agentPresetSelectable` true→false；`modelSelection.lastUsed` null→Low（next 保持 Low）；`sessionListMetadata.blank` true→false、`lastPromptAt` null→1797617238566；row updatedAt 1797521656169→1797617238566（02:07:18.566）；asOfSeq 6→39→52→53→63；events 7→40→53→54→64；cursor 6→39→52→53→63。
- B queueState：before/mid `running=false,queue=[]`；remove-queued `running=true,queue=[{id 5c723f9d-a153-42c5-9713-1d9c09123956, placement queued, rpcId c71adb47-5819-4e59-b38b-b22b2b55fea4, content 请只回复：这条消息应被移除。}]`；remove-after `running=true,queue=[]`；after `running=false,queue=[]`；pendingInput 全部 []。`host-mid` 确为自动排队测试完成后、移除前，**不是 pending**。
- 事件 64 个 seq 0..63；turn/start 3 次（turn1 seq8 02:06:45.167；turn2 seq33 02:07:00.341；turn3 seq41 02:07:18.536）；turn/end 3 次均 `{kind:'completed'}`（seq32 02:07:00.341；seq39 02:07:00.567；seq63 02:07:48.890）；无 turn 4。
- 自动排队 #2：seq29 02:06:57.787 入队（item b79028f7-6b15-46ff-8d45-1a2dbcf0776d；rpc 04a43e74-8935-44a9-aacc-ba8d2863a782；文本「请只回复：P2-04E 排队成功。」）；seq34 02:07:00.342 消费（removedCount 1/inserted []/target next-turn）；seq36 02:07:00.372 user/message **仅一次**、同 item id 与 rpc；seq37 02:07:00.566 assistant 文本「P2-04E 排队成功。」；seq39 completed。精确 `P2-04E 排队成功` 只出现在 29/36/37。
- 移除 #4：seq45 02:07:25.209 入队（item 5c723f9d-…，rpc c71adb47-…，文本「请只回复：这条消息应被移除。」）；seq53 02:07:33.201 `{target:'next-turn',start:0,removedCount:1,inserted:[],outcome:'canceled'}`；该文本在全部事件中**只出现在 seq45**，从未成为 user/message 或 assistant/message，且无 turn4；3 个可见用户消息 seq12（#1 rpc df0c4daf-…）、36（#2）、44（#3 rpc a3496f5d-…）；6 个 assistant 事件（含 seq37）。title seq19 fallback 02:06:45.219 + seq21 provider 02:06:46.088（非 app rename）。
- 台账：3 次 `session/prompt`（均 mode queue：buildPromptArgs 源码固定 queue；点击 02:06:44.886 / 02:06:57.476 / 02:07:18.220）与 1 次 `session/updateQueue` remove（02:07:32.896）；无 session/cancel（3 轮均自然 completed，无 stop 点击）、无 steer/edit/selectModel/agentPresets/select/create/rename/archive/pin/workspace 写；Host 自动标题/自动 turn2 不是额外 app RPC。taps 与 Host 时间差均在证据披露范围内（点击—入队约 0.28–0.31 s；remove 点击—seq53 约 0.305 s）。

### 2.5 Home stat / `.credentials.yaml` / UI 捕获
- home-stat 57 keys 各、24 个 `sessions/--%ENC_CWD%--/`、0 raw dash path；changed 恰 3：B log `session.v4.jsonl.zstd` 749→94,129 B（mtime 18:07:48.894Z）、B projcache 3,614→30,252 B（mtime 18:07:48.898Z）、`.credentials.yaml` 61,063→62,671 B（mtime 18:05:49.305Z→18:08:11.186Z = 02:08:11.186 +08）；其余 54 不变（含 A log/projcache）。仅 stat；red 未读取 `.credentials.yaml` 内容；不归因、不称零写入。无其他 session 数据文件变化。
- 11 JPEG + 11 XML 全读取/关键字段断言；captures：01 列表（24/2项目+18未分组/组3空1；A 标题；B 新会话）；02 打开 B（events 7）；03 输入 #1（80 字，未开启本机保存）；04 running（events 22/用户1/隐藏21/469字/停止/无排队按钮；**却显示「已开启：草稿将加密保存到本机」——见 MF-1**）；05 pending（events 30/485字/note/待处理队列·1条/排队中/预览/移除/停止）；06 done（events 40/用户2/助手2/工具2/隐藏33/「P2-04E 排队成功。」/发送/无 queue strip）；07 remove queued（events 46/用户3/助手2/工具2/隐藏38/482字/队列1条/移除预览）；08 confirmed（events 54/用户3/助手2/工具4/隐藏43/已移除 note/停止/无 strip）；09 running（events 61/…/已移除 note 仍在）；10 final（events 64/用户3/助手3/工具6/隐藏49/发送/无 strip/无 removed 文本）；11 list（B 标题改为《排队》文章；A 不变）。
- 捕获排除披露：02:06:42.079 临时 capture 为未发送草稿态、不属 11 张、不冒充 running；真实发送 02:06:44.886；该部分成立（但 02:06:38.406 实际 toggle 副作用未披露，MF-1）。无重复预期；11/11 唯一。
- Host 快照脱敏：host-before/mid/remove-queued/remove-after/after 无完整用户名路径、无 dash 编码用户名路径、无 `/Users/`/`/home/`；`C:` 仅通用工具文案；`AppData` 只在 `%USERPROFILE%` 占位下；system-reminder 的原始用户路径已替换为 `%TEMP%`/`%USERPROFILE%`（red 全仓 leak 亦确认 newPath=0）。

### 2.6 Leak / 文档 / 结论一致性
- 作者 `leak-scan.txt`：28 text / 0 high-risk / 1 pre-existing baseline（caps P0-06 既有行）；作者扫描不含 `docs/native-acceptance.md`（其声明如实）。red **全仓扫描**（含 acceptance、caps、workspace、source/tests、P2-04e、red-audit、11 XML、11 screenshots；`leak-audit.cjs`）：**pass=true；known-secret hits 0；high-risk baseline 0 / new 0；newPath 0；screenshot-secret 0 / screenshot-path 0；P2-04e 图 11/11 unique；path files 2 = acceptance 21 处（均 baseline）+ caps 1 处（baseline）**。未读取 `.credentials.yaml`；known-secret 仅用 TEMP/owner-url/env 候选（值不打印），覆盖限制已在 leak-audit 说明。
- 文档：§4W 存在（1982 行起）；author 状态 PENDING（top 99、P2 row 132、§4W.4 2013、§4W.5 2017）；P2/P1-05 框保持 `[ ]`（red 未勾选、作者未勾选）；设计规则行未动；P2-04d 及更早历史未改；README/caps §24/workspace P2-04e 注记与证据比例一致（除 MF-1/MF-2/D-1 所列）。P2 row 无 markdown 锚点（`](#…)`）可核对，heading 正常，按原文保留。
- 未发现「通过/完成」过度宣称：作者均标 PENDING/仅切片/不计完成；red 结论为**首轮暂不通过（must-fix 2）**，不升级 P2 或 P1-05。

## 3. 计数与交付

- 作者文件：48 + manifest = 49（manifest 48 rows）；当前 red-audit **10 文件**：`review.md`、`checks.mjs/.txt`、`logic-check.mjs/.txt`、`leak-audit.cjs/.json/.txt`、`unit-tests-red.txt`、`composer-queue-focused-red.txt`。
- **若作者修正仅改既有 README/device-facts/ui-evidence-summary/hap-facts/leak-scan/manifest 等（不增删作者文件），红色产物不增文件：closure/final 预期 manifest 58 rows / 59 files = 48 author + 10 red + manifest**；若作者/lead 修正新增文件或 recheck 增 red 文件，按实际重算（lead closure 会重算）。本首轮不改作者 manifest；`checks.txt`/`leak-audit.*` 是 author HEAD 时点快照（red notes 前）；red 追加 acceptance notes 后需由 lead 在 closure/final 重算全部 sha/size/generatedAt。
- red 仅写 `artifacts/native/P2-04e/red-audit/**` 与 `docs/native-acceptance.md` red notes；不修改作者代码/测试/证据/HAP/manifest；未 commit；未 build/install/设备/Host。结论待作者修正后 red 定向重核。

## 4. Findings（精确位置与最小修正）

### 4.1 MF-1（must-fix）：过时坐标点击触发 P2-04b opt-in，且未披露/仍残留 ON
- 事实链：
  1. `device-facts.txt:15` 写：stale coordinate `(1182,2053)` at `02:06:38.406` "did nothing (layout had moved 发送 to y=1935)"；它确实**没有发送**（02:06:42.079 仍草稿态、无 prompt RPC），但并非无操作。
  2. capture 03（键盘显示）Toggle 在 `[1122,1096][1242,1168]`，footer `未开启本机保存`；键盘 Back 收起后布局移动，capture 04（02:06:48.590）Toggle origBounds `[1122,2038][1242,2110]`，stale 点击 `(1182,2053)` 正落在其中。
  3. capture 04 **同时**出现 footer `已开启：草稿将加密保存到本机`（该文案只由 `onToggleDraftSave(true)` 设置，`NativeWorkspacePage.ets:596-604`）且图片 Toggle ON；capture 05–10 XML 均有 `本机保存已开启 · 草稿将按会话加密保存`（`清除` 出现）；capture 10（最终）仍 ON。capture 03 是 OFF。
  4. 代码路径：`onToggleDraftSave(true)` → `draftSaveEnabled=true`、`onSetDraftsSaveLocal(true)`（Index.ets:708-711 写 `this.saveDraftsLocal = value; this.persist();`，AppPreferences 默认 false）→ `loadPersistedComposerDrafts()` 合并当前 `composerDrafts` 并 `schedulePersistedDrafts()`；`onComposerChange`（`:3915-3924`）在 ON 时 250 ms 防抖调用 `flushPersistedDrafts()` → `draftStore.save(...)`（P2-04b 加密 Asset Store）。#1 的 80 字草稿在开启时已在 `composerDrafts`，#2/#3/#4 在 ON 期间输入；accepted 清草稿并 flush。red **未**读取设备 Asset Store，不能证明最终内容/空 envelope；但 opt-in 状态 OFF→ON、潜在加密本地写入、最终仍 ON 是确定的设备本地副作用。
  5. 文档缺口：`README.md:60`（捕获排除披露）仅说未发送/草稿态；`README.md:90` Q-L7 只说「既有可见元素（…草稿『本机保存已开启』）在捕获中出现」；`device-facts.txt:16`/`ui-evidence-summary.txt:18-21`/caps §24/workspace/acceptance §4W.2/§4W.3 均未披露由 stale tap 开启、opt-in 状态改变、可能加密草稿写入、`清除` 未点、最终仍 ON。`device-facts.txt:15` 的 "did nothing" 与 capture 04 直接矛盾。
- **最小修正（不需重建 HAP）**：更正/补充 `README.md`（§3/§4/§6 Q-L7/Q-L10 或新增本地副作用段）、`device-facts.txt:15-16` 与 limits、`ui-evidence-summary.txt`（03/04/05/10 与 limits）、`hap-facts.txt`/`host-facts.txt` 不涉 Host 但应注明「本地 AppPreferences/Asset Store 副作用，不在 Host 快照/Home stat」；`docs/native-acceptance.md` §4W.2/§4W.3（Q-L2/Q-L7/Q-L9/Q-L10）与 top/P2 注记；caps §24、workspace P2-04e 注记同步。必须写明：stale tap **未发送**但命中 `本机保存` Toggle；P2-04b opt-in OFF→ON（`saveDraftsLocal=true` 持久化）；#1/#2/#3/#4 草稿在 ON 期间经 250 ms 防抖/合并路径有加密本地保存资格（red 未读 Asset Store）；accepted 清草稿并 flush；`清除` 未点；最终 capture 10 仍 ON；不得称「only Host side effects」或「did nothing」。建议作者/lead 决定是否在证据后**清理残留**（关 Toggle + 点 `清除`，记录清理时间与结果；不需要重拍 11 张证据），若清理则同样写入 docs；若保留，必须标注为已披露残留（建议不作为默认 OFF 状态通过）。
- 影响：不改变 queue 功能/3 prompt+1 remove/HAP；但关系到 P2-04b 的显式 opt-in 隐私口径与证据真实性，属 must-fix。

### 4.2 MF-2（must-fix）：remove 迟到回执守卫声明不实；回列表/重开同会话可破坏单飞
- 代码：`NativeWorkspacePage.ets:4207-4210`（then）与 `:4233-4235`（catch）只有 `if (this.disposed || this.historySessionId !== sessionId) return;`；无 `screen === 'history'`、无 token、无 `composerQueueRemovingId === item.id`。
- 反例路径：A 会话点移除（removingId=itemX）→ `.then` 未回；点「返回会话列表」：`backToList()`（`:3747-3779`）`resetComposerQueue()` 清 removingId、递增 `composerQueueToken`，但**不清 `historySessionId`**，只设 `screen='list'`；立即重新打开**同一 A**：`openHistory()` 设 `historySessionId=A`、`screen='history'`、`resetComposerQueue()`（token 再增）。旧 remove 回执到达时 `disposed=false`、`historySessionId===A` → 通过；accepted/failed/catch 会写 `composerQueueNote`/`composerQueueError`、清空 `composerQueueRemovingId`。若此时用户已在新一次 remove（甚至同 itemId），旧回执提前清掉单飞状态，允许再次点击/重复 updateQueue；若旧回执 failed，会把新状态覆盖为旧错误。仅切到**不同**会话或 `aboutToDisappear`（`disposed=true`）才会被丢弃；README:32 所称「会话/页面变更后迟到回执丢弃（…reset 清 removing 与 token）」不成立。
- 文档声明：`README.md:32`；`docs/native-workspace.md:141`「token/session/screen/disposed 守卫…back/disappear 重置」；`docs/native-capabilities.md:573` 同类；`docs/native-acceptance.md:1989` 同类。`refreshComposerQueue` 的 token/screen 守卫本身确实存在（已核），但不能覆盖 remove 回调。
- **最小修正选项**：
  - **A（推荐保留 HAP，doc-only）**：把 README:32、caps/workspace/§4W 的 remove 守卫表述改为仅 `disposed` + 不同会话 `historySessionId` 守卫；明确回列表/重开同会话的迟到回执**未**丢弃（`reset` 清 removing/token 但回调不检查），并加入 Q-L2 未注入竞态与低项 R-L2；不改代码/不重建 HAP；red 重核按低项接受。
  - **B（代码修，需重建 HAP/更新证据）**：给 remove 增加独立的 visit token（如 `composerQueueVisitToken`，仅 `resetComposerQueue` 递增；不要用会被 refresh 递增的 `composerQueueToken`），在 `.then`/`.catch` 同时要求 `visit === this.composerQueueVisitToken && this.screen === 'history' && this.historySessionId === sessionId && this.composerQueueRemovingId === item.id`（`scheduleComposerQueueRefresh` 回调亦加 `screen==='history'`）；同步 README/caps/workspace/§4W 并重建/安装/更新 HAP 与证据。若选 B，Q-L2 的「切会话/竞态未注入」仍保留。
- 影响：MF-2 的代码竞态为未注入低项（R-L2），但文档失实/未披露为 must-fix；**queue 正常路径（不离开页面）单飞、非乐观、严格回执、不自动重试均通过**。

### 4.3 D-1（doc-only low）：capture 01/11 时间混用 log 与 mtime
- 实际 mtime：01 `02:06:07.319`、11 `02:08:14.632`（stat；README:46/48/58、ui-evidence-summary:9/39 与此一致；ui-summary 注释 log 约晚 0.09–0.45 s）。
- 混用位置：`README.md:42` 首捕获 01 `02:06:07.409`；`device-facts.txt:12` `02:06:07.409`；`hap-facts.txt:20` `02:06:07.409`、`:24` `02:06:07.409-02:08:14.701` 并写「mtime of each final file」；`.701` 是 capture 11 log 时间。建议统一为 `.319`/`.632`，或明确 `.409/.701` 为 capture-log 时间；其它 capture 的 `.590/.964/.622/.340` 相对 mtime 仅 ≤1 ms 舍入，可保留。另 `device-facts:15` 的 stale tap 时间内容见 MF-1（不是时间问题，是行为失实）。

### 4.4 低项 / 保留（R-L1–R-L4，均非阻塞）
- **R-L1（low）**：`queue strip` 渲染条件 `NativeWorkspacePage.ets:6105` 仅 `composerQueueItems.length>0 || composerQueueError.length>0`；若 Host 返回 `items=[]`, `otherCount>0`, error 空（如只有 context/malformed 项），整条队列条不显示，`queueCountText` 的 `无待处理消息（另有 N 项非消息上下文）` 分支在 UI 不可达（仅单测）；README:13/88「context/malformed 只计数」严格说只在有 ≥1 个可见项时成立。建议 amend Q-L5 或后续把 `composerQueueOtherCount>0` 纳入 strip 条件；Q-L5 已承认真实 otherCount=0/文案未设备出现，故按低项接受。
- **R-L2（low，MF-2 的代码竞态；doc-only 修正后保留）**：remove 回列表/重开同会话的迟到回执未由 screen/token/removingId 守卫，可能清掉新 remove 的单飞状态并覆盖 note/error；详见 §4.2 的反例与选项 A/B。
- **R-L3（low）**：remove 的 `unauthorized/forbidden` 分支（`NativeWorkspacePage.ets:4213-4216`）清 removing、设错误后 `handleAuthOutcome` 并 return，**没有**如 README:32 所说「失败/回执异常/异常 → 立即重读」；auth 未注入；建议文档措辞或补读。
- **R-L4（low）**：`sendComposer` queue 分支 `.then`/`.catch`（`:3977-3985`、`:4041-4047`）只查 `disposed` / 同会话（无 visit token/screen）；回列表再重开同一会话期间，旧 queue 回执可能清掉新发送的 `composerQueuePosting`/`composerPhase`/note（若 `composerDraft===text` 还会清草稿）；沿用既有 P2-04a 发送模式且未注入；建议纳入 Q-L2 披露。与 MF-2 一并说明即可。
- 其它：`queue:null` 仅单测；`steering`/context 仅单测；无 stop-with-queue 实测；无附件/IME/外键；单设备 440vp 深色；均按 Q-L1/Q-L4/Q-L6/Q-L7/Q-L8 接受。`.credentials.yaml` stat-only、不归因、不称零写入；不读内容。host 快照非完整 RPC 转录；`host-mid` 非 pending；capture mtime ≠ 点击时间；均接受。

## 5. Q-L1–Q-L10 处置
- **Q-L1 范围**：接受（仅 queue/展示/remove；无 steer/edit/附件；P2/P1-05 未勾）。
- **Q-L2 失败/竞态**：未注入本身接受；但表述须补 MF-2/R-L2/R-L3/R-L4（remove 回列表/重开同会话未守卫；auth 分支不回读；send 同会话重开竞态），不得称 remove 已由 token/screen 守卫。
- **Q-L3 刷新**：接受（仅 open/running 变化/accepted 700 ms/remove 600 ms；无轮询；`queue:null` 仅单测；自动排队无 Host pending 快照，pending 证据=捕获 05 + seq29/34/36–39；host-mid 完成后）。已核源码无 setInterval、计时器仅一次性。
- **Q-L4 停止/队列**：接受（未点停止；不作 stop 保留队列承诺；stop 按钮行为未改）。
- **Q-L5 展示**：接受但有 R-L1（otherCount-only 不渲染；Q-L5 应补此边界）。
- **Q-L6 可访问性/布局**：接受（未做 TalkBack/对比度/大字体/浅色/旋转/IME；三控件并排仅快速 dump；05/07 键盘收起）。
- **Q-L7 回归/环境**：**需随 MF-1 修正**（草稿「本机保存已开启」不是单纯既有元素，而是 stale tap 意外开启的 P2-04b opt-in；且最终仍 ON/未清除；未重跑 P2-04a–d 全捕获接受）。
- **Q-L8 证据边界**：接受（快照非完整 RPC；host-mid 语义；home stat-only；`.credentials.yaml` 不归因；mtime ≠ 点击时间），但 Q-L10/D-1 时间口径修正。
- **Q-L9 Host 副作用**：Host 侧清单已核完整；**需补本地副作用**（P2-04b opt-in 状态与加密草稿写入资格；非 Host、不在五快照/Home stat；最好单列「本地副作用」避免与 Host 混淆）。
- **Q-L10 操作/捕获时序**：**需随 MF-1 修正**：02:06:38.406 stale tap 未发送但命中 Toggle；02:06:42.079 临时 capture 仍未发送草稿态（成立）；其余时间链与 mtime/log 修正见 D-1。

## 6. 产物 / 复现
- `red-audit/checks.mjs` → `checks.txt`（4/4 pass；manifest/HAP/host/UI/evidence；含 MF-1/D-1 摘要）
- `red-audit/logic-check.mjs` → `logic-check.txt`（9/9 pass；动态 helper + 静态页面/守卫；findings MF-2/R-L1/MF-1）
- `red-audit/leak-audit.cjs` → `leak-audit.json/.txt`（red 全仓含 acceptance；pass=true；不读 `.credentials.yaml`）
- `red-audit/unit-tests-red.txt`（252/252，25 文件）、`composer-queue-focused-red.txt`（14/14）
- 复跑：`node artifacts/native/P2-04e/red-audit/checks.mjs`、`node artifacts/native/P2-04e/red-audit/logic-check.mjs`、`node artifacts/native/P2-04e/red-audit/leak-audit.cjs`、`node --test tests/unit/*.test.ts`。
- red 不改作者代码/证据/HAP/manifest，不 commit/build/install/设备/Host。待作者修 MF-1/MF-2（及 D-1/R-L 文档）后 red 定向重核；`§4W.5`/closure/final 仍 PENDING。
