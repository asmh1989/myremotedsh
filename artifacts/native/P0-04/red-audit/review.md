# P0-04（会话只读）红队独立复核 — red-verifier

- 复核时间：2026-12-17 22:44–22:49（Asia/Shanghai）；**后记 22:49:54：交付提交 `f153d1c` 已创建，工作树 clean（见 §7 Must-fix #1）**
- 对象：`artifacts/native/P0-04/`（README 22:42:12，33,877 B）、`tools/native-p04/`、`docs/native-capabilities.md §6.1`、代码 `history.ts` / `NativeSessionSdk.ets` / `NativeWorkspacePage.ets` / `tests/unit/history.test.ts`
- 方式：只读文件解析 + 本地单测 + 增量 build + `hdc bm dump` 只读 + 截图抽查。**未重启/写 3092、未用 Edge 打开会话、未改 app/tests/其它 docs。**
- 产物（本目录）：`review.md`（本文件）、`consistency-checks.cjs/.txt`（独立自洽复算）、`leak-audit-p04.cjs/.txt`（独立泄漏审计）、`build-check.txt`、`device-facts.txt`、`unit-tests.txt`
- **结论：P0-04 部分通过（有保留）**。核心只读列表/历史链路证据充分且可复算；但 `verification-plan §2` 的通过条件要求 DATA-01–07 全部“已实测”，其中 **DATA-05（经官方 Web UI 删除）不可构造**、**DATA-06（list 的最近消息文本）在 rc.3 合同不存在**，只能以替代路径验证 → 不写“通过”。**P0-03 保持部分通过，不升级。**

## 1. 独立运行与绑定

| 项 | 独立复核结果 |
|---|---|
| `node --test tests/unit/*.test.ts` | `node v24.15.0`；**tests 47 / pass 47 / fail 0 / skipped 0 / exit 0**，wall 0.23s（`unit-tests.txt`；新增 `history.test.ts` 8 个 test，47 = 39 + 8） |
| HAP | `app/entry/build/default/outputs/default/entry-default-unsigned.hap`：**1,841,052 B**，mtime **2026-12-17 22:27:37.5966872 +08**，SHA-256 **`7C96BDB8A59A83A6E7AE1B38870373B6CB4DB81C1B3135E20014952F4963E8E5`** — 与 README 完全一致 |
| 源码 vs HAP | 最新源码 mtime **22:27:25**（`NativeWorkspacePage.ets`）< HAP 22:27:37.596；`history.ts` 22:18:39、`NativeSessionSdk.ets` 22:19:10、`history.test.ts` 22:19:07 |
| 独立 build | `Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned`：exit 0，`BUILD SUCCESSFUL in 1 s 634 ms`，**33 tasks：15 executed / 18 up-to-date**（增量，非 clean-room）；build 前后 HAP 字节/mtime/SHA **未变**（`build-check.txt`） |
| 设备安装绑定 | `hdc bm dump -n com.asmh1989.dshremote`：versionName `0.1.0` / versionCode `1000000` / `appSignType none` / debug；**`installTime 1797515339464` = 21:48:59.464**；**`updateTime 1797517660223` = 22:27:40.223**（HAP 22:27:37.596 之后 2.6s）— 与 README 一致（`device-facts.txt`） |
| 端口 | 3092 listen **PID 26956**（在线，未动）；3093 无监听（空 profile 一次性实例已停） |
| 单测/构建时间线 | 22:44:02 单测；22:46:13 bm dump；22:46:20–22:46:24 增量 build。均在 lead 证据采集（22:20–22:41）之后，只读于证据文件 |

## 2. 设备 dump / 截图抽查（与 README 声明一致）

- `ui-01-list.txt`：标题「会话（只读）」「共 5 个会话 · 按更新（updatedAt）降序」；顺序 **「P0-04 同名目录 B」→「P0-04 只读工具会话」→「P0-04 多轮会话（4 轮）」→「P0-04 空对话（未发消息）」→「请求回复链路已通」(smoke)**；`a\same-name` 与 `b\same-name` 并列、不合并；S_BLANK 带「空对话」徽标。
- `ui-02`：S_MULTI 第 1 页 **「事件 22 · 用户 3 · 助手 3 · 工具 0 · 隐藏 16」**、有「加载更早消息」、「已加载 22 条事件；第 1 页」；`ui-03`：**「事件 46 · 用户 4 · 助手 4 · 工具 0 · 隐藏 38」**、「已到最早：共 2 页、46 条事件」。→ **22→46 / 用户3→4 / 助手3→4** 与 README 一致。
- `ui-04`：6 个会话（含「P0-04 设备删除演示（S_DEL2）」）；`ui-05`：**「会话不存在」/「会话不存在或已被删除（session/not-found）」**；`ui-06`：刷新回 **5 条**（S_DEL2 消失）。
- `ui-07`：S_TOOL 第 1 页 **19 事件 / 用户 1 / 助手 1 / 工具 2 / 隐藏 15**；`ui-08`：**27 事件**、到底（S_TOOL 25→26→27 含 end-seed）。`ui-09`：S_BLANK **5 事件**、空对话空态（无假消息）。
- `ui-10`：S_B（b\same-name）21 事件、1 用户/1 助手（未在 Web 正文打开）。`ui-11`：3093「暂无会话」；`ui-12`：回 3092 恢复 5 条。
- 截图抽查：`p04-07-tool-history.jpeg` 显示 19 事件、工具调用 `read` + 工具结果（含 `<path>C:\Users\sun\AppData\Local\Temp\dsh-p0-test\native-p04\a\same-name\notes.txt</path>` 与 nonce `alpha-nonce-7f3a`）；`p04-11-empty-list.jpeg` 显示 3093「暂无会话」。与 dump 一致。
- `device/hilog-excerpt.txt`（57 行 = 4 行注释 + **53 行日志**，22:20:38→22:40:44）：关键行与 README 时间线一致——22:27:42.454 list count=5；22:27:51.400 events=22 hasMore=true；22:27:55.244 older pages=2 events=46 hasMore=false；22:28:28.093 list count=6；22:29:00.976 `native history failed: phase=protocol-error status=200`（not-found）；22:29:07.549 list count=5；22:29:13.819 events=19 → 22:29:24.359 events=27；22:29:45 list 5 → 22:29:54.825 events=5；22:30:02 list 5 → 22:30:05.385 events=21；22:30:50.639 probe count=0 / 50.651 list count=0（3093）；22:31:52.790 probe count=5 / 52.802 list 5（回 3092）；22:40:27–44 只读复测 list/history 再次一致。日志仅 origin/phase/status/count/elapsedMs/persisted/`pairing credential saved`（无码值）。
- `device/readonly-device-check.json`（22:40:46）：ops = refresh list; S_MULTI page1+page2; back; S_BLANK; back; S_TOOL; back；before/after 各 5 个会话文件，**sha256/size/mtime 全相同，changedFiles=[]**，result=`pass: ...`。red 逐项复算通过。
- `readonly-proof.json`：**13 次 RPC 读** = `session/list`×1 + `session/events`×12；全部 HTTP 200、ok=true、在只读白名单内；3 个目标（6 文件）+ 5 个共享文件 + afterDelayed 快照 sha/size/mtime 全相同；10/10 checks true。

## 3. JSON 自洽性独立复算（`consistency-checks.cjs` → `consistency-checks.txt`，54 行，**ALL ASSERTIONS PASSED**）

- **pagination-checks.json**：39 checks = 14 full（maxMessages 1..12,22,50）+ 4 turnWindow-full + 20 boundary + 1 exhaustive；summary 39/39/[]。red 不依赖作者 `union` 字段，**逐页从 `seqRange` 重算** 18 个 full/turnWindow 检查的 0..44 并集：无重复、无遗漏、每页 `oracleMatch=true`、HTTP 200、末页 `hasMore=false`、首请求省略 `throughSeq`、后续 `throughSeq=44`、`beforeSeq` 整数、`recordCount` 与 seqRange 一致、总记录和 45。`maxMessages=6` → 2 页 `[24,44]`（21 条）+ `[0,23]`（23 条）= 45（pre-Web cursor 44；Web 后 46 = 24..45 → 设备 22 条）。boundary：11 个 error 期望的 `actual.error.code` 与期望一致、9 个 ok 分支；exhaustive 存在且 pass。
- **web-compare.json**：73 checks，summary 73/73/0；`failed`/`failedChecks` 空；byArea 合计 73：identity 11、order 10、cwd 5、S_MULTI 10、S_TOOL 16、S_BLANK 9、host-state 8、network 3、manifest 1；每 area pass=total。`list.order.actual` **逐项等于** `session-list-current.json` 的 5 个 sessionId 顺序；`list.count.actual=5`。
- **fixtures-manifest.json**：6 labels（4 present + S_DEL + S_DEL2 deleted）；全部 `eventCount == eventCursor+1`；`S_MULTI 46`（endSeed delta 1，44→45 cursor）、`S_TOOL 27`（25→26）、`S_BLANK 5`（3→4）、`S_B 21`（delta 0）；消息计数 S_MULTI 4u/4a、S_TOOL 1u/2a、S_BLANK 0/0；`session-list-current` 5 项 = 4 present + 1 smoke，无重复、顺序与 web-compare 一致。
- **post-web-state.json**：18/18，`pass=true`；S_MULTI/S_TOOL/S_BLANK 各 +1 `session/end-seed` 且 `data={}`、消息数/更新时间不变；S_B 不变；S_DEL/S_DEL2 不在 list/磁盘。
- **host-truth.json**：7/7；**delete-check.json 16/16**（S_DEL）；**delete-check-del2.json 12/12**（S_DEL2，设备删除演示）；**empty-profile-check.json 6/6**（3193 空 profile）；均无 false 项。
- **readonly-proof/device readonly**：见 §2。

## 4. DATA-01…09 逐项判定（red）

| ID | 判定 | 复核依据 |
|---|---|---|
| DATA-01 空列表 | **已实测** | 3193 空 profile `{items:[]}` 6/6；设备 `ui-11`/`p04-11`「暂无会话」；`ui-12` 回 3092 后 5 条；3093 已停 |
| DATA-02 两目录同名 | **已实测** | S_B（b\same-name）vs S_MULTI/S_TOOL/S_BLANK（a\same-name）的 sessionId/cwd/workspaceId 不同（manifest）；`ui-01` 两条同名 cwd 并列；Web 侧 b→a→未分组、不按名字合并（web-compare cwd/order） |
| DATA-03 分页边界 | **已实测** | 39/39（red 独立复算）；设备 22→46（2 页到底）、S_TOOL 19→27；`throughSeq` 越界→`gateway/bad-request`（boundary）；`turnWindow` 仅 Node（App 未用） |
| DATA-04 空对话 | **已实测** | S_BLANK `blank=true`、0 user/0 assistant、初始 4 + end-seed 1 = 5 事件；设备 `ui-09` 空态；Web `web-blank` 0 聊天节点 |
| **DATA-05 已删除会话** | **部分 / 替代** | rc.3 无 Web 删除入口、合同 §4.1–4.11 **无 `session/delete`**（只有 `workspace/archive*`）；以“停 Host→删隔离存储 2 文件→重启”构造。结果全对：list 不含（`delete-check*`、`ui-04/06`）、events HTTP 200 `session/not-found`（`ui-05`，hilog 22:29:00.976）、陈旧行点开→not-found→返回刷新 5 条、不复活。**但 verification-plan DATA-05 原文“经官方 Web UI 删除”这一前置步骤不可执行** |
| **DATA-06 最近消息/顺序** | **部分 / 替代** | 合同 `session/list` **无最近消息文本字段**；已验证 list 的 `updatedAt`/`lastPromptAt`/顺序与 Host truth/Web 一致（web-compare order/updatedAt 10/10），并以 `session/events` 全量最后消息（S_MULTI 最后 human「收到四」→assistant「收到四」；S_TOOL 最终回答含 nonce）+ Web 气泡逐字对照；**非 list 字段级“最近消息”对照** |
| DATA-07 history 内容/顺序 | **已实测** | S_MULTI 4+4 逐字一致；S_TOOL 工具调用/结果/思考/回答；事件计数与 Host/Web 一致；未知块占位/replace 安全降级有单测（`history.test.ts` 8 条） |
| DATA-08 与 Web 一致 | **已实测** | 73/73；S_MULTI + S_TOOL + S_BLANK（满足“至少 1 多轮 + 1 工具”）；S_B 仅列表/hover 未开 Web 正文（保留） |
| DATA-09 只读性 | **已实测（带时间点说明）** | 13 次纯读前后目标/共享/延迟快照不变；设备只读 UI 前后 5 文件 0 变化；**Web 打开冷会话由 Host 追加 `session/end-seed {}`**（S_MULTI 44→45、S_TOOL 25→26、S_BLANK 3→4；非消息、不改消息数/title/updatedAt；22:25/readonly 为 pre-Web 基线，当前以 manifest/post-web-state 为准；不是 native 读造成，源码 `dsh-session-store/src/index.ts:271-281` 已定位） |

## 5. 代码 / 只读承诺审计

- `NativeSessionSdk.ets`（352 行）：P0-04 只暴露 `listSessions()`→`session/list`、`eventsPage()`→`session/events`；`call()` 为内部通用 RPC 封装（校验 `isValidRpcMethod`、关联 id、超时、HTTP 分类）；`probe()` 仅 `HEAD /` + `session/list`（P0-03）。`NativeWorkspacePage.ets` 中 RPC 调用点仅 line 351 `sdk.listSessions()`、471/531 `sdk.eventsPage(query)`；全 `app/entry/src/main/ets` grep 无 `session/prompt|cancel|control|create|delete` 等写方法调用。
- `history.ts`（602 行）：`parseSessionEventsPage` 严格校验 envelope/cursor(`>=-1`)/hasMore/records/`type==='event'`/seq/time/data、`surfaceOp`（append 或 replace{op,startSeq,endSeq}）、`sourceEventSeqs` 整数、**seq 严格递增**，不合法返回 null（不猜测）；`planOlderPage` 在 !hasMore / 空窗 / seq 0 / 非法 pageSize 时停；`mergeOlderRecords` 校验 older 全部 `< beforeSeq`、严格递增、与现有窗口不重叠，否则原窗口不动并返回 `ok=false`；`extractHistoryView` 只渲染 `user/message` 中 `source.kind==='user'`（**过滤 runtime-context/skill-catalog/time-context 注入**，只计数）、assistant text/reasoning、tool call/result、turn error、max-tokens notice，未知块占位、未知/控制事件隐藏计数；replace 事件安全降级（隐藏，P1）。
- 单测 `history.test.ts`（323 行，8 test）：锁定页形状与畸形拒绝、注入过滤与渲染、未知块/tool error、replacement/null、分页停止、合并拒绝 overlap/reorder、客户端循环各页大小无重无漏。
- 观察（非阻断）：`parseSessionEventsPage` 未校验 `record.seq <= cursor`（只校验同页递增）；`NativeSessionSdk.call()` 为 public 通用方法（当前 UI 未调用写方法）；`tools/native-p04/*.mjs` 是夹具/证据工具，会通过官方 owner RPC 创建/prompt 或停 Host 删隔离存储（**不属于 App 运行路径**，README §8 已注明会写/重启 3092）；后续加写能力时应把 `call()` 收窄为显式白名单。未发现安全/只读违背。
- `session/end-seed` 的出现以 `post-web-state.json` 18/18 + `fixtures-manifest.json` endSeed 字段 + `findings.md §5` 为准；red 独立核了 delta/cursor/消息数；`S_B` 未受 Web 打开影响（21 事件不变）。

## 6. 泄漏审计与路径裁定（`leak-audit-p04.cjs` → `leak-audit-p04.txt`；独立于作者 `leak-scan.json`）

- 仓库文本文件 **502 → 505** 个（初扫→终扫含 red-audit 终稿；排除 `.git/node_modules/oh_modules/entry-build/.hvigor`；含 `docs/native-acceptance.md` 与 P0-04 全部文本）；从 `%TEMP%\dsh-native-p04`（owner-url token、隔离 home `.credentials.yaml` 的 secret/cookie fingerprint/deviceId）、`dsh-remote-e2e*`、用户 `.dsh/.credentials.yaml` 的 `refs.NP_API_KEY` 等共加载 **139 个去重值**（credential-secret 9、cookie-fingerprint 62、deviceId 60、anonymous-user-id 3、owner-token 3、generic 2）→ 仓库字面量命中 **0**。
- P0-04 文本 **100 → 103** 个 samples 扫描：`sk-…`、`Bearer …`、`dsh-remote-*`/`dsh-auth-*` 长值、`token=` 值、pairing code 赋值、apiKey 赋值、Cookie header → **0 命中**。作者 `fixtures/leak-scan.json`（32 文件/50 字面量/0）与 `web/leak-scan.json`（54 文本/0）与我方结果一致；`hilog` 53 行无 Cookie/token/配对码。
- **`ui-07`/`ui-08` 与截图 `p04-07` 含 `C:\Users\sun\AppData\Local\Temp\dsh-p0-test\native-p04\a\same-name\notes.txt`**（`README.md` §10 有说明）：**裁定 = 可接受（低，非秘密）**——这是工具结果文本/测试夹具的绝对路径，属 `%TEMP%` 隔离测试目录，不含用户名之外的凭据/真实项目/真实数据；与已接受的 `P0-03/spike/docs-sources.md:82` 环境路径同级。可选择把文本 dump 与截图打码为 `<TEST_ROOT>`，但会降低“设备原始 UI dump”的原始性；不阻断，记 LOW（P0-04 路径项）。同一路径在 `ui-01` 等显示为 `%TEMP%\…`（displayCwd）。
- **结论：无已知秘密/高风险模式命中；可接受 3 个 P0-04 原始文件（终扫 5 个文件，另 2 个为 red-audit 自身引用）的 `C:\Users\sun\AppData\Local\Temp` 环境路径（低）；`dsh-native-p04` runtime（含 owner-url/隔离凭据）只在仓库外，待最终阶段清理。**

## 7. 发现 / 必修 / 可保留

**Must-fix（已关闭，22:49:54 复核）**
1. **交付提交已创建**：`f153d1c8d986bf8165f5903ad660040591e58763`（short `f153d1c`，`feat(native): P0-04 read-only session list and history`，2026-12-17 22:49:44 +0800，父 `9dd143f`；`git show --stat`：**141 files changed, 54,767 insertions(+), 34 deletions(-)**）；commit 后 **`git status --short` 0 行 / `-uall` 0 项（clean）**。复核时（commit 前）为 `HEAD=9dd143f` + 7 行 short/139 项未提交（3 files +885/−27；M `NativeSessionSdk.ets`、`NativeWorkspacePage.ets`、`docs/native-capabilities.md`；?? `history.ts`、`artifacts/native/P0-04/`、`tests/unit/history.test.ts`、`tools/native-p04/`）→ 已由该 commit 收口；`docs/native-acceptance.md` §4B“提交”/OPEN-21 已回填（README §2/workspace/capabilities 由 lead 同步）。无其他 must-fix。
2. 若 lead 期望按“通过”记：须先在 `docs/native-workspace.md` / 台账中明确 **DATA-05/06 的替代口径为例外并接受**；red 建议不这么做，保持“部分通过”。

**可保留缺口（不得写成已满足）**
- DATA-05：rc.3 无官方 Web UI 删除入口 / 无 `session/delete`（仅 `workspace/archive*`）→ 替代为 Host 存储删除+重启+陈旧行 not-found；若“官方 Web UI 删除”是硬前提，该项只能受限。
- DATA-06：`session/list` 无最近消息文本 → 以 `updatedAt`/`lastPromptAt`/顺序 + events/Web 气泡对照。
- Web 打开冷会话由 Host 追加 `session/end-seed {}`（非消息、非 native 写；S_MULTI/S_TOOL/S_BLANK 各 +1）；证据基线需区分 pre-Web(22:25) 与 post-Web。
- S_B 仅列表/侧栏，未在 Web 正文打开；Web 相对时间/未读/动态状态未对照；Web 单列表隐藏 S_BLANK 而原生显示（两处如实记录）。
- 设备端错误路径：只实测 `session/not-found`；`gateway/bad-request|arguments-invalid`、列表/历史 401/403/网络错误/超时、`session/agent-busy`、`throughSeq` 越界 UI 未在设备构造（Node 有 pagination boundary）。
- 未测会话类型：subagent/side/rewind、`parentSessionId`/`origin`、附件 image/file、workspace/follow 项目树（P1）、归档/置顶、todo/subagent 等事件渲染（只计数）；`reasoning` 全量显示；`surfaceOp:'replace'` 旧消息重排未实测；App 未使用 `turnWindow`、每页固定 6（Web 500）。
- 环境：模拟器非真机、unsigned debug、单模型/单隔离实例；本机 provider `np`/`vigo-dsv41-flash` 8 轮真实 prompt **可能计费**（key 仅 `%TEMP%` 隔离 home，未打印/未入库）；`3080`/`3082` 既有实例/真实用户数据未碰。
- 低：`ui-07/08`+`p04-07` 的 `C:\Users\sun\AppData\Local\Temp\...` 测试路径（非秘密，可接受）；`dsh-native-p04`/`dsh-p0-test` 仍在 `%TEMP%`（待最终清理）；`LEAK-04` 未覆盖 `*+revoked`/`*.har`/cookie jar（既有低项）。

**已核一致（可写入记录）**：README 主要声明、`docs/native-capabilities.md §6.1`（22:43:15）与证据一致；README §9 目录计数（fixtures 26 / web 69 / device 25 / tools 6）与实测一致；`fixtures/leak-scan.json` 32 文件/50 字面量/0 命中、`web/leak-scan.json` 54 文本/0 命中一致；hilog 53 行（+4 注释行=57 行）一致。

## 8. 状态建议与勾选

- **验收状态：部分通过（有保留）**（不建议写“通过”）。理由：核心交付（原生只读列表 + `session/events` 多页历史、空态、同名目录、删除/not-found、Web 对照 73/73、分页 39/39、只读 13 读+设备 0 变化、47 单测、HAP 绑定）**证据充分、可复算、无阻断缺陷**；但 `verification-plan §2` 明定“DATA-01–07 全部已实测”，**DATA-05 的“经官方 Web UI 删除”前置不可执行**（rc.3 无入口/端点）、**DATA-06 的“list 最近消息”字段不存在** → 两项只能替代验证；加上设备错误 UI 等未测项，按台账纪律不能记为通过。此结论与 P0-03（部分通过）同级，不降低 P0-03 状态、不升级。
- **`docs/native-workspace.md` P0-04 勾选：建议暂不勾**（沿用 P0-03 先例：`[ ]` + 注“部分通过·有保留，见 native-acceptance.md §4B；交付 `<commit>`”）。若 lead 决定将 DATA-05/06 的替代口径视为可接受例外并在 `native-workspace.md` 注明，才可改判“通过（有保留）”并 `[x]`；red 不建议在未注明例外的情况下勾选。
- P0-05 起仍按依赖顺序推进；本复核未触碰 3092 状态（仍在线 PID 26956）与设备。
