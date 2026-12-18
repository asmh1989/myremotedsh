# P2-04a Composer 切片 — red 独立复核

> 复核人：red-verifier（独立红队；不参与实现、不操作模拟器 UI）
> 复核时间：2026-12-18 19:24–19:33 +08（Asia/Shanghai）
> 对象：HEAD `93dcae51c35efeb72bd865a6d77a7a604dc5c6a6`（docs；feat `16b69ab3638bf85917f955d877283aad90e3ca35`，parent `e405b7165a5375e09e83a9267a929da644704270`）
> 最终 HAP：`2421d8b5064b3a4a99668622f1b93bdb929f55cdb9ea29878036fc172949c666` / 3,081,200 B / mtime 2026-12-18 19:16:20.850 +08
> 设备（只读）：`dsh_remote_api26` / `127.0.0.1:5555`，`updateTime=1797592587402` = 19:16:27.402 +08，前台 Mission #98 `com.asmh1989.dshremote:entry:EntryAbility`

## 1. 结论

**建议状态：通过（有保留，仅切片）** — `P2-04a Composer 切片`（原生文本发送 / 停止 / 进程内每会话草稿 / 离线保留原文 / rpcId 对账守卫 / 多行增高 / 键盘 RESIZE）的核心声明有源码、单测、最终 HAP 截图/UI dump、只读 runtime JSONL 与只读设备事实交叉支撑；**无 must-fix**。**P2-04 完整仍未通过**，workspace 六个 P2 框保持 `[ ]`，P0/P1/P2-01 历史结论未改。

保留项分三类且不改变结论：
- **must-fix：无。**
- **低项（非阻断，建议收口时修/补披露）**：见 §7 的 L1–L4（文档行数、manifest `generatedAt`、停止受理后刷新/重连的未测边界、README/capabilities/workspace 仍写「待 red」的收口待办）。
- **保留披露（接受为仅切片限制）**：README §5 / acceptance §4I.4 的未做与未注入项；本次未重跑 build、设备安装包 hash 未直接回读（见 §2/§8）。

## 2. 方法、只读边界与独立性

- **只读**：git / 文件哈希 / 源码 / 截图 / UI dump / README 与 docs；`node --test` 复跑；独立解码 `%TEMP%\dsh-native-p04` Host JSONL（不打印 cwd / 凭据 / owner URL / cookie / pairing code / 完整 deviceId）；只读 `hdc list targets`、`bm dump`、`aa dump -l`、`date`。
- **未做**：未操作 UI、未发送 prompt、未停/启 Host、未安装/重装/force-stop HAP；**未重跑 build**（声明见 §8），仅核对本地 HAP sha256/size/mtime 与 `build.txt`/`hap-facts.txt`/`device-facts.txt`。
- **写域**：仅 `docs/native-acceptance.md` 与 `artifacts/native/P2-04/red-audit/`；未改 README/manifest/leak-scan/app/tests/任何作者证据；未 commit。
- 复核脚本与原始输出均在本目录（见 §9）；hash/扫描在收口前可重跑（文档写入后再复扫，见 §6）。

## 3. 关键独立数字（全部现场复算）

| 项 | red 独立结果 | 证据 |
|---|---|---|
| 单测 | **102 pass / 0 fail**（`composer` 9 测；旧 93 + 9） | `unit-tests-red.txt` |
| 本地 HAP | sha256 `2421d8b5…16c3f`（全值见 hash-check）、**3,081,200 B**、mtime **19:16:20.850 +08** | `hash-check.txt`、`hap-facts.txt` |
| 设备安装 | 仅 5555；`updateTime 1797592587402 = 19:16:27.402 +08`；`dsh_remote_api26` **FOREGROUND**（Mission #98） | `device-check.txt` |
| P2-04 manifest | **36 entries / 36 文件 / 36/36 sha+size / 0 bad / 0 uncovered**；36 个文件内容与 `HEAD` blob 全部一致（LF 规范化后） | `hash-check.txt` |
| P2-01 seal | manifest **66 entries / 66 文件 / 66/66 / 0 bad**；`e405b71..HEAD` 仅 `README.md`、`leak-scan.txt`、`manifest.txt` 改动；12 图、6 prompt JSON、`red-audit/` 未改 | `hash-check.txt` |
| Host JSONL（19:26:57 只读快照） | 59 zstd frames；decoded **163 = 1 header + 162 events**；seq 0..161 连续；`extractHistoryView` **162/18/15/0/123**（entries 49、reasoning 13、notices 3） | `runtime-check.txt` |
| human / rpcId | `user/message` 26 = **18 human + 8 injected**；**18 个 human rpcId 全部 distinct、count=1**；全部位于 `data.source.rpcId` | `runtime-check.txt` |
| 最后两轮 | human seq149 `01d1d9b8-8262-4f95-84af-549dde5b3dcb` count=1, 19 字 → turn/end **seq152 completed**；seq157 `7d56723d-f084-445d-80df-714a6d6e3a4b` count=1, 89 字 → turn/end **seq161 aborted/user**；最后事件 seq161，之后 0 events；两条均单行、tz `Asia/Shanghai` | `runtime-check.txt` |
| 离线草稿 | 21 字 `断网发送失败草稿：原文应保留 P2-04C`：human 命中 **0**，解码 JSONL 全文命中 **no** | `runtime-check.txt` |
| 计数时间线 | 104→ `104/11/11/0/82`；145→ `145/16/14/0/111`；153→ `153/17/15/0/117`；162→ `162/18/15/0/123`；中间 5 条 human 在 seq108/117/125/133/141 | `runtime-check.txt` |
| 全仓泄漏扫 | **1,179** 文本文件 / **387** 个已知运行时值（owner-token/cookie/deviceId/pairing 等，值不打印）→ **0 命中**；P2 scope 高风险 0；全用户路径 old baseline 22、**新增 0**；10 张截图字节 secret/path 命中 0；`pass=true` | `leak-audit.txt/.json` |

> 与作者 `runtime-session-facts.txt` 的 162/18/15/0/123、163 行、59 帧、entries 49、reasoning 13、notices 3 全部一致；作者 leak-scan 32 文本/0 新高/既有 baseline 1 与全仓扫描结论相容（既有 baseline 为 capabilities 的 P0-06 既有行；red 全仓扫描另计 acceptance 的既有路径行，均 baseline）。

## 4. 重点契约审计（源码 + 单测 + 证据交叉）

1. **单次 `session/prompt`、不自动重试**：页面只有一处 `sdk.call('session/prompt', args, 20000)`（`NativeWorkspacePage.ets:1155`），`sendComposer` 内无循环/重试/定时器；`NativeSessionSdk.call` 只调用一次 `NativeHttp.postRpc`；`NativeHttp.send` 一次 `http.createHttp()` / 一次 `request()`，`maxRedirects:0`、无重试循环。运行时最后两次 human 各 count=1，离线失败 0 个 Host 事件、重连后计数不变。**成立。**
2. **严格 `accepted:true` 清草稿**：`import` 的 `isAcceptedValue` 仅 `shape.accepted === true`；`classifyPromptOutcome` 对 `ok` 但非严格 accepted 判 `uncertain`；页面只在 `decision.phase==='accepted'` 清**原会话**草稿（`getSessionDraft(...)===text` 才清 map；sameSession 才清当前 TextArea）；`failed/uncertain` 不清。另有 rpcId 回读成功后的显式清理（README §1/§3.1 已说明，与严格 accepted 主路径不矛盾）。**成立。**
3. **失败/不确定保留原文、不自动重发**：`failed`/`uncertain` 分支只改阶段/错误，不动 `composerDraft`/map；`canSendDraft` 对 `posting`/`accepted` 禁用、对未改动 `uncertain` 文本禁用；失败提示文案来自 `composerFailureDetail`，去尾句号；离线飞行模式设备证据（`final-09/10`、dump 162/18/15/123、原文 21 字、发送灰、重连后错误与原文仍在）与代码一致。**成立（限已注入的传输 uncertain）。**
4. **停止以 `turn/end` 为唯一确认**：`stopComposerTurn` 仅在 `composerTurnRunning && !composerStopping && !composerCancelAccepted` 发一次 `session/cancel`；受理只置 `composerCancelAccepted=true`/等待文案并保持禁用；`settleComposerStopIfTurnEnded` 只在 `composerCancelAccepted && !composerTurnRunning` 时用 `latestTurnEndKind(historyRecords)` 写“本轮已停止（Host turn/end: aborted）”或“本轮已结束（Host turn/end: <kind>）”；`turn/end` 事件驱动 follow 更新 running。`final-07`（159/停止按钮/602 字生成中）→`final-08`（162/停止按钮消失/“本轮已停止（Host turn/end: aborted）”）与 runtime seq161 `aborted/user` 一致。**成立（测试路径；边界见 L3/§8 保留）。**
5. **rpcId 只对账 human `data.source.rpcId`**：`userMessageHasRpcId` 仅 `record.type==='user/message'` 且 `source.kind==='user'` 且 `source.rpcId===rpcId`；单测覆盖 injected/non-human/top-level 缺失；独立 runtime 核对 18 个 human 全部 `data.source.rpcId`；最后两 rpcId 与 seq149/157 对应、count=1；离线草稿 0 命中。**成立。**
6. **accepted 守卫**：accepted 后 `composerPhase='accepted'`、`composerRequestId` 保留，`canSendDraft` 禁发；`reconcileComposerFromRecords` 看到同 rpcId 的 human user/message 才置 idle 并清 requestId；`refreshComposerAfterRecords` 先按 `convStreamingPlain || isTurnRunningFromRecords` 更新 running，再 settle/reconcile；`final-06` 后不离开不重开再次发送成功（`final-07`，159/18/15/122）为设备证据。**成立（测试路径；同会话在途重开边界见 L3/§8）。**
7. **会话归属守卫**：send 的 accepted 分支只清发起会话的 map，不触碰其它会话；`sameSession = historySessionId === sessionId` 才改当前页面状态；迟到失败/停止回调与 catch 均以 `historySessionId !== sessionId` 提前 return；单测覆盖草稿隔离；`final-04/05` A/B 隔离与恢复。**成立（未造例的在途切会话/重开边界保留披露，见 §8）。**
8. **多行增高**：`composerHeightVp` 48–132vp；独立用设备 dump 的 px/3 交叉：空 144px=48vp、两行 A 204px=68vp、长 prompt 324px=108vp，与函数计算一致；`ui-final-draftA.txt` 29 字两行、`ui-final-stop-typed.txt` 89 字；封顶/宽字符/tab/代理对仅单测，README 明示。**成立。**
9. **键盘 RESIZE**：`EntryAbility.ets:50` 在 loadContent 回调 try/catch 设置 `KeyboardAvoidMode.RESIZE`；`final-02/03/09` 可见键盘弹起、Composer 在键盘上方、顶栏/会话头保留；全局只测对话页，其它页面/IME composition/外接键盘未测，已披露。**成立（范围受限）。**
10. **隐私/依赖**：未改 Host/dsh-Go、未加依赖（`git diff` 仅 5 个源码/测试文件）；日志只写 sessionId、text.length、requestId，不写正文/凭据；无 WebView/JS；`ConversationView.ets` 仅注释；全仓扫描 0 secret；截图/dump 仅测试文案、seed `%TEMP%` cwd、session UUID、origin；无 owner URL/token/cookie/pairing code/完整 deviceId/本机用户目录。**成立。**

## 5. 截图 / UI dump / 文档一致性

- 10 张最终 HAP 截图逐张目视：`final-01` 空输入+灰发送+“实时流 · 可发送”；`final-02` 键盘上弹后 Composer 完整、顶栏/会话头仍在；`final-03` 两行 A 草稿（29 字、204px、品牌色发送）；`final-04` B 会话（37/3/3/31）与 B 草稿 20 字；`final-05` 回 A 原文/两行/29 字恢复；`final-06` P2-04C 短句 + 助手回复、153/17/15/117、草稿清空；`final-07` 159/18/15/122、DSH 正在生成（602 字）、停止按钮；`final-08` 162/18/15/123、Host 停止通知+“本轮已停止（Host turn/end: aborted）”；`final-09` 162、红色不确定提示+`实时连接已断开`+21 字原文+灰发送+重连；`final-10` 重连后 `实时连接`、错误与原文仍在、162 保持。均与 UI dump 和 README 表相符。
- dump 专项：`ui-final-initial.txt` 145/16/14/0/111；`ui-final-draftA.txt` 29 字、TextArea 204px；`ui-final-draftB.txt` 37/3/3/31、20 字；`ui-final-send-complete.txt` 153/17/15/0/117；`ui-final-stop-run-1.txt` 159/18/15/0/122；`ui-final-stop-confirmed.txt` 162/18/15/0/123 + 停止文案；`ui-final-offline-error/restored` 162 + 21 字 + 相同错误串；`ui-final-stop-typed.txt` 89 字、324px。全部与 README/acceptance 数字一致。
- README §4 表、§5 限制、acceptance §4I.1–§4I.5、capabilities §10、workspace 插入进展与独立事实一致；未发现过度声明（未测项均明确标未测/仅单测/代码路径）。**文档数字的低项见 §7 L1–L2。**

## 6. 证据卫生 / manifest / 泄漏

- P2-04 manifest：36/36、与工作树和 `HEAD` blob 一致、0 uncovered；注意 manifest 本身不含红队 `red-audit/`（作者明示 red 复核后另行收口；red 未改作者 manifest）。
- P2-01：66/66 仍成立；本轮 docs 提交只改 README/leak-scan/manifest；`final-*.jpeg`、`prompt*.json`、`red-audit/` 未改；README 顶部 superseding 设备说明准确（旧 HAP 历史封存）。`git diff e405b71..HEAD -- docs/` 为纯新增（0 删除行），P0/P1 历史结论未动；workspace 6 个 P2 box 仍 `[ ]`。
- 全仓泄漏扫描（含 `docs/native-acceptance.md`、本轮 red-audit 文件；使用运行时已知 secret 387 值）：**0 命中**、0 新高风险、0 新增用户路径、截图 0 字节 secret/path；既有路径 baseline 为 acceptance 21 处 + capabilities 1 处（均 baseline，非本轮新增）。P2-04 截图/dump 的 `D:/HarmonyOS/emulator/...` 为既有 P2-01 同类工具路径（非用户目录），全仓扫未新增用户路径；无 credentials。
- **声明**：red **未重跑 build**；本地 HAP sha256/size/mtime 与 `hap-facts.txt`/`build.txt` 一致，单测 102/102 复跑通过。设备安装 HAP 字节未直接 `hdc file recv` 回读（只读 `bm dump` updateTime/foreground）；“设备已装最终 HAP”依据 19:16:27.402 的 updateTime、local HAP 哈希与最终证据窗口一致且不再装 P2-01 `bd46c52e…`，不冒充实测设备安装包哈希。

## 7. Must-fix / 低项 / 保留

### Must-fix
**无。**

### 低项（非阻断；建议收口时处理）
- **L1（文档数字，低）**：`16b69ab` 实际 numstat：`composer.ts +302`（文件 302 行）、`NativeWorkspacePage.ets +428/−27`、`composer.test.ts +210`、`EntryAbility.ets +9/−1`、`ConversationView.ets +2/−2`（总计 +951/−30）。README §3/§3.1 与 acceptance §4I.1 写 `composer.ts` “300 行”、`NativeWorkspacePage.ets` “+455/−30 左右”；建议收口 docs 修正为 302 行 / +428/−27（或注明“合计 +951/−30”），不影响功能结论。
- **L2（证据元数据，低）**：`artifacts/native/P2-04/manifest.txt` 的 `generatedAt: 2026-12-18T19:27:00+08:00` 晚于 `93dcae5` committer date **19:24:03 +08** 与 manifest mtime **19:23:59 +08**（且在 19:26 时仍指向未来）；文件内容/hash 未受影响。红队复核后会重生成 manifest，请同时改为真实生成时间并更新 preamble 的「before red independent review」/状态；不因该元数据错误否定 36/36 哈希结果。
- **L3（低，未测边界；补披露或后续修）**：`stopConversationFollow()`（`NativeWorkspacePage.ets:704–706`）会重置 `composerCancelAccepted=false`/`composerStopping=false`，而它被 `refreshCurrent`→`loadHistory`（1300）、「重连」`onReconnect`→`startConversationFollow`（2700–2701、716）、`backToList`（966）调用；若在停止已受理、`turn/end` 到达前刷新/重连/离开，后续 `turn/end` 不再触发停止确认，已有 `composerStopNote='停止已受理，等待本轮结束…'` 可能滞留。测试路径 `final-07→final-08` 不受影响，但该边界未设备注入、README §5.10 未单列；建议 README/§4I.4 补一句（或保留受理态跨 follow 重连、收口时按 turn/end 重算）。同类：`openHistory`（945–953）重置 `composerRequestId`/phase；若 accepted 回执先到、随后回列表/重开原会话（A→B→A），已置的 accepted 守卫会被清掉；若回执未到，重开后回调会再次设置。README §5.8 已披露发送在途切会话未造例/未宣称重复发送安全闭环，建议一并列明此具体时序（低，不重开 must-fix）。
- **L4（收口待办，非缺陷）**：README 顶部/§6/§7、capabilities §10、workspace 插入进展、acceptance §4I 仍写「待 red 独立复核」，README 第 4/104 行写 `red-audit/` 待生成；manifest 目前不含 red-audit。收口 docs 提交请同步 red 结论/状态，重生成 manifest（如收口惯例纳入 red-audit，需重算并冒烟）与 leak-scan；保留但不要改 P2-01 历史封存。

### 保留披露（接受为仅切片限制，非 must-fix）
- README §5 / §4I.4 全部未做/未注入项保留：完整 P2-04 的模型/Preset/推理参数/排队 UI、附件/图片/语音、`@`/`/`、编辑重发/再生成等；草稿仅进程内；IME composition/外接键盘/TalkBack/浅色/旋转/其它页面键盘回归；多行**发送**、高度封顶/超长/宽字符仅单测或目视；确定业务失败/401/403/404/5xx、取消失败/拒绝、非 aborted 竞争、rpcId 自动对账正向链路、发送在途切会话均未设备注入；`发送中`/`停止中…`/已受理等待瞬态未截图；force-stop 清空无单独空态截图（最终-01 为空态）；中间构建 5 条 prompt seq108/117/125/133/141 留 Host（已独立核对）；2 个中间 HAP 的旧截图/UI dump 已删除且无保留引用。
- 未把仅单测/代码路径的 rpcId 自动对账、失败分类、停止边界写成设备实测；本次不因切片通过而升级 P2-04 完整/P2 框/P0/P1/P2-01 任何历史结论。

## 8. 复核边界声明

- **未重跑 build**（仅核对已有最终 HAP、`build.txt`、`hap-facts.txt`；单测独立重跑 102/102）。这是有意避免改动最终 HAP/证据冻结；**不是**对编译可复现性的独立证明。
- **设备安装包 hash 未直接读取**：只读 `bm dump` 得到 updateTime/foreground；`dsh_remote_api26` 当前不再安装 P2-01 `bd46c52e…`；本地 HAP hash 与最终证据/HAP facts 一致。未安装/重装/force-stop/操作 UI。
- runtime 为只读单次快照（19:26:57 +08；作者 19:19 快照同值）；之后若 Host 会话被继续使用数值会变，本复核不控制未来写入。
- 结束后仅写 `docs/native-acceptance.md`（§4I / 状态行 / §8）与本目录；未修改作者 README/manifest/leak-scan/app/tests/其它证据。

## 9. 产物索引（本目录）

- `review.md`（本文件）
- `unit-tests-red.txt` — `node --test tests/unit/*.test.ts` 独立输出（102 pass / 0 fail）
- `runtime-check.mjs` / `runtime-check.txt` — 独立只读 JSONL 解码与计数/rpcId/离线草稿
- `hash-check.mjs` / `hash-check.txt` — manifest、git blob、HAP、P2-01 seal、numstat
- `static-check.mjs` / `static-check.txt` — 单次调用/守卫/纯函数/高度/无新依赖静态断言（23 项全 ok）
- `device-check.txt` — 只读 hdc（targets / bm dump selected / aa dump / date）
- `leak-audit.cjs` / `leak-audit.txt` / `leak-audit.json` — 全仓 + P2 scope + 截图泄漏/路径扫描
