# P2-05b Red 独立复核（最终，v2）

- 复核人：red-verifier（独立红队；不参与实现；不操作模拟器 UI）
- 复核时间：2026-12-19 17:12–17:2x +08（Asia/Shanghai）；生成时点见同目录 `checks-v2.txt` 的 `generatedAt`（UTC）
- 对象：**author v2 `f03f4194516c6adab3caad7e584fadc09ca19075`**（2026-12-19T17:08:45+08:00；`docs(native): P2-05b evidence corrections after red checks`；7 files +24/−23，仅 docs/evidence）← author v1 `d58427c6a969847a9b51de07c676bee68da22bcf`（03:44:38；29 files +950）← feat `3b95e74d20032b30be72336244fc7971f2268ed2`（03:42:20；3 files +282/−3）← 基线 P2-05a final `f39bef3e00f4fe335d1c7b4fe676705c57c016ab`（03:39:46）
- 受审最终 HAP：`f34676a660c06fdee50993481f5ddcdf81757c0bcb974cc9351d401cbb0f0386` / 4,067,229 B / 03:41:47.280 +08（build2）；5 捕获（5 JPEG+5 XML，1320×2232，5/5 唯一，全 build2/Mission #228）
- 范围/性质：**仅 P2-05b 切片**（连续同名工具摘要合并；可展开）；**不计 P2-05 完整/P2-04 完成/P1-05/P2-06**；P2/P1-05 框保持 `[ ]`；不默认 native。
- 本轮为只读复核：未 commit、未 build/install/设备写/Host 写/pairing、未改源码/tests/HAP/author 证据/既有 red 文件；写仅 `artifacts/native/P2-05b/red-audit/` 新文件（checks-v2、review、leak-audit）与 `docs/native-acceptance.md` red notes；未读取 `.credentials.yaml` 内容（含 home stat 仅 size/mtimeMs）。

## 0. 结论（一句话）

**`reviewed, PASS`（有保留，仅切片；未决 must-fix 0）。**

- **D-1 已关闭**（author v2 manifest 文本数 19，与 leak-scan/README/实际范围 19 一致）。
- **D-3 已关闭**（02/03/04 XML 实际 `第 1 页 · 63 ms`；author v2 README/device-facts/ui-evidence-summary/acceptance/workspace 均改为 63 ms，无残留 67；manifest 仅保留一句历史 `replaces stale 67 ms`）。
- **D-2 内容已补并核验正确**：B 完整模型（normalized `surfaceOp`）确有 **3 组同名 run ×2**：[tool47, reasoning54, tool55]、[tool72, reasoning80, tool81]、[tool99, reasoning107, tool108]，另有单 tool23；5 捕获仅覆盖底部 [99,107,108] 一组。README/device-facts/ui-evidence-summary/acceptance/manifest 已披露；与独立重建一致。D-2 的**格式与全仓一致性**仍受 D-4/D-6 影响（见下）。
- **author v2 引入/遗留的 v2 文档/证据 low（非代码、非 HAP、非设备）**：
  - **D-4（v2 回归，closure/final 必改）**：D-2 插入在 4 个文件用了字面 `` `n- `` 而非换行，吞并下一条必需 bullet：README.md:41（吞「未做（P2-05 完整）」）、device-facts.txt:19（吞「设备动作仅…」）、ui-evidence-summary.txt:29（吞「No credentials…」）、acceptance §4Z.1:2245（吞「已知低项/限制」）。manifest v2 如实哈希了这些坏文件。
  - **D-5（元数据/stale 标签 low，closure/final 必改）**：author v2 仍有旧 v1 标签/时间：README §7 写「author v1 证据（本提交…」；caps §27.1 状态（L636）与 workspace note 末尾仍写 `author v1 待 red 独立复核`；acceptance §4Z.1 标题（L2237）仍 `author v1；待 red`；README L3/caps L630 写 `2026-12-19 03:54 +08`（实际 v2 commit 17:08:45）；manifest L1 仍 `author v1 evidence manifest`；manifest L17 重复 `no closure/final; no closure/final`。
  - **D-6（一致性 low，closure 必核）**：author v2 的 caps §27.1 与 workspace note 尚未带 D-2（仍只写「设备仅 B 底部 2 张 pwsh」）；caps/workspace 属能力/工作区记录，应与其他 5 份一致。
- **lead 在 worktree 已准备的 pending closure 修复（未 commit，截至 checks-v2 运行）**：6 个 docs/evidence 文件（README/device-facts/ui-evidence-summary/acceptance/caps/workspace）已出现未提交修改；快照显示 `` `n- ``/`\\n-` 已清零、caps/workspace 已带 D-2、README/caps/workspace/§4Z.1 标签/时间大多修正；**acceptance ledger 行尾仍残留 `author v1 待 red`（L2394）**；manifest 尚未重算。pending 修复不纳入对 `f03f419` 的发现判定，须由 **closure commit** 核验。**author v2 HEAD 不可原样收口**；closure/final 必须完成 D-4/D-5/D-6 并重算 manifest/leak（无需重建 HAP/设备/代码/测试）。
- **R-L（低项/保留）**：R-L1–R-L7 + mixed-state-layout + build1 证据限制，均接受/披露（详见 §4）；**未决 must-fix 0**。
- **红队产物**：首轮 4 文件原样保留；新增 `checks-v2.mjs/.txt`、`review.md`、`leak-audit.cjs/.json/.txt` = red-audit 共 **10 文件**。closure manifest 预期 **35 rows / 36 files = 25 author evidence rows + 10 red files（+ manifest 自身）**；若之后再加 red closure-check 2 文件，final 为 **37 rows / 38 files**（按实际重算）。注意旧 `checks.txt` 是首轮中断快照（10 checks: 9 pass, 1 fail），非最终结论；最终以 `checks-v2.txt` 为准。

## 1. 链条 / 范围 / 清单（author v2）

- HEAD `f03f4194516c6adab3caad7e584fadc09ca19075`（17:08:45 +08）；parent `d58427c6a969847a9b51de07c676bee68da22bcf`（author v1，03:44:38 +08；29 files +950）；再父 `3b95e74d20032b30be72336244fc7971f2268ed2`（feat，03:42:20 +08；3 files +282/−3：`conversation.ts` +109，`ConversationView.ets` +73/−3，`conversation.test.ts` +100）；再父 `f39bef3e00f4fe335d1c7b4fe676705c57c016ab`（P2-05a final，03:39:46 +08）。
- author v2 仅 7 个 docs/evidence 文件：`artifacts/native/P2-05b/{README.md, device-facts.txt, manifest.txt, ui-evidence-summary.txt}`、`docs/{native-acceptance.md, native-capabilities.md, native-workspace.md}`（M×7；+24/−23）。无 app 源码/tests/HAP/捕获/构建日志/Host/home 变更；P2-05a 目录零变更；feat 未变。
- **author v2 manifest**：25 rows / 26 files（rows 不含 manifest；files 含 manifest）；25/25 sha256+size 且 == HEAD blob；16 文本 LF/0 CR、EOF LF；5 JPEG+5 XML 均 1320×2232、5/5 唯一；v2 重算 README（7e3674…）、device-facts（da7516…）、ui-evidence-summary（644f5e…）哈希；manifest 自身 4deb6a…（前 16 位）；不含 red-audit。
- **首轮 red 4 文件原样**（未改；非 author manifest 项；v2 未动）：`checks.mjs` 56,264 B / sha `8174c0b8…`、`checks.txt` 8,362 B / `36472081…`、`unit-tests-red.txt` 23,622 B / `c9ddf58b…`、`tool-group-focused-red.txt` 2,746 B / `5d70fa12…`。
- **首轮 checks 历史说明**：对象 author v1 `d58427c`；`checks.mjs` 首轮跑出 **10 checks: 9 pass, 1 fail（4 soft）**，唯一 fail 是脚本在 `docs/state acceptance pending/slice` 处的过时断言（脚本提前中止，后续 R-L 探针未执行完），不是产品/证据失败；4 条 soft 为 D-1/D-2/D-3/build1。lead 已据此修 v2；**最终判定以 `checks-v2.txt`（6/6 pass，0 fail，16 soft）为准**；旧 checks 作为历史保留、不重跑、不覆盖。

## 2. 代码语义 / 独立探针（源码与 feat 完全一致）

实现未变（v1→v2 源码/tests 同 blob）：`groupConversationItems(items)` 为 view-only 纯函数；`ConversationModel/buildConversation/ConversationItem key/toolCount/配对/五态/流式/自动跟随/Composer` 未改；`ConversationView` 仅加入口 imports、`groups()`、主 ForEach 改 groups、新 `ToolGroupRow`（默认折叠、`@State expanded=false`、整行 onClick 切换、展开按 `item.key` 渲染原 `ConversationRow`）；`ConversationRow` 主体未改（feat 仅替换主 ForEach 的 3 行）。

独立探针（`checks-v2.mjs`；与 author 单测分开）均通过：

- 首个工具前的 leading reasoning 不吞（保持独立行）；工具间 1 条/连续 2 条 reasoning 折叠进 group（`count`=tool 数，items 保留原顺序）；单工具后/组后尾部 reasoning 不吞（单行保留原 item.key）；组+尾部 reasoning+不同名工具 → group + reasoning + 单工具；assistant 分隔后的同名 run 再成组（key 不同）；不同名相邻 run 分组成不同 group；空数组 → `[]`；非 group 行 `key===item.key`、`items=[item]`。
- 全部五态摘要固定顺序：`运行中 1 · 失败 1 · 已取消 1 · 未知 1 · 完成 2`；`turnRunning` pending → `运行中 2`；idle pending → `未知 2`；一条完成/一条仍运行 → `运行中 1 · 完成 1`，且 group key 随状态计数变化（状态变化重建）；非工具/单工具名/不同名正确。
- 纯函数性：反复调用不改变输入 items/model；`conversationPlainText` 不变；group.items 为原 item 引用、原顺序/参数/结果/callId 保留。
- **B 完整模型（关键独立重建）**：将 `P2-04f/host-after.json` 的 B 事件按生产 `surfaceOp==='append'` 归一化为 `isAppendSurface` 后 `extractHistoryView` → counts `events119/user7/assistant5/reasoning9/toolCalls7/toolResults7/hidden86`、entries 35；`buildConversation` → items 28（user7/assistant5/reasoning9/tool7）；`groupConversationItems` → **22 groups**：3 个 ×2 group（[tool47,reasoning54,tool55]、[tool72,reasoning80,tool81]、[tool99,reasoning107,tool108]，均 `完成 2`，keys 形如 `toolgroup-pwsh-47-2-3-0,0,0,0,2`）+ 单 tool23 + 其余非工具行；22 keys 唯一；28 items 全覆盖且原顺序保留；非 group keys 全等于原 item.key。episode 99/102 的 callId = `call_324881207fca483c9d8081e4`，与捕获 04 一致。
- `ConversationView.ets` 静态核对：`@State expanded=false`、头部 `工具 · name ×count` + `summary` + `展开/收起`、onClick 切换、expanded `ForEach(this.group.items, ..., item.key)`；feat diff 无 RPC/网络/Host 写/新依赖；`ConversationRow` 未改。
- 独立重跑：**全部 260/260（25 文件，0 fail）**；focused `conversation.test.ts + history.test.ts` **23/23（0 fail）**；author 日志 `unit-tests.txt`/`tool-group-focused.txt` 与 v1 一致（源/测试未变）。+1 P2-05b 用例覆盖成功+失败计数顺序、全 success、不同名/assistant 分隔、reasoning 折叠、尾部 reasoning、空、非 group key、group key 前缀。
- 测试缺口（R-L7，low）：全五态顺序、running/canceled 组合、leading/多条 reasoning、assistant 分隔的同名多段、单工具尾部 reasoning、duplicate-seq key、非法 state fallback 未入 author 单测；独立探针已覆盖，除 R-L5/R-L6（见 §4）外均通过；建议后续补测，不阻塞。

## 3. 构建 / 设备 / Host / 测试事实（v2 未变；首轮独立核验保持）

- **HAP**：`f34676a660c06fdee50993481f5ddcdf81757c0bcb974cc9351d401cbb0f0386` / 4,067,229 B / mtime 03:41:47.280 +08；zip 头 `504b0304`；包含 `groupConversationItems`/`ToolGroupRow`/`toolgroup-` 等字符串；无旧 `已调用` badge 字符串；与 P2-05a HAP `00ae79da…`、build1 `821ac2cc…` 不同。
- **2 builds / 2 installs / 2 cold starts**：build1 log 11 s 819 ms / CompileArkTS 8 s 664 ms / 9 warnings / 无 ERROR / HAP1 `821ac2cc…`/4,066,683 B/03:41:08.509（被取代、不保留；TEMP build1 log/install1/bm1/Mission #227 在；作者披露 build1 仅严格相邻、在 B 的 reasoning 间隔上不触发；01/02 不保留）；build2 log 9 s 712 ms / CompileArkTS 6 s 475 ms / 33 tasks 17 executed/16 up-to-date / 9 既有 warnings（`ConversationView.ets:317:43` = 既有 `showToast` 行，P2-05a 304→317；`No signingConfig`）/ 无 ERROR。TEMP `p205b-build1/2.log`、`p205b-install/install2.log`、`p205b-bm.txt`（updateTime 1797622871835）/`p205b-bm2.txt`（1797622910497；firstInstallTime 1797501348643）、`p205b-cold*.log`、`p205b-aa.txt`（#227）/`p205b-aa2.txt`（#228）均只读核过。首轮只读 HDC 查得 updateTime 1797622910497、Mission #228（本轮无设备 I/O、无设备写；不重述当前设备动态）。
- **5 捕获**：全部 `hostWindowId 228`（build2/Mission #228 绑定）；哈希/尺寸/mtime/唯一性匹配 author manifest 与 README 表；02 与 04 含完整事实（02：events119/用户7/助手5/工具14/隐藏86、`第 1 页 · 63 ms`、思考过程@809、`工具 · pwsh ×2`@966、`完成 2`@438,966、`展开`@1209,966、user+reply、footer；无第二张独立 pwsh/无已调用；03：摘要`收起`、原顺序 pwsh@1105→思考@1238→pwsh@1371、父思考@809、`· 4401 字`；04：`调用 ID`、callId@108,1212、`参数`@108,1275、首子卡@1105、group 仍展开；01：03:41·124 ms/24 会话；05：03:42·53 ms/24 会话）。
- **Host/home/只读**：复用 `P2-04f/host-after.json` 只读基线；B 119 events；7 pwsh calls seq23/47/55/72/81/99/108 + 7 results seq26/50/58/75/84/102/111，全部 `isError=false`；callId 逐对匹配；seq99/102 同 id；无新 Host 快照/host-capture/pairing；home 与 P2-04f 值 57/57 相同（仅 size/mtimeMs；含 `.credentials.yaml` stat 仅大小/mtime，未读/未哈希内容；diff 0 changed）；本轮无 Host 写。
- 注：full B 3 组由独立归一化重建得到（author 首轮临时脚本用 raw events 未含 surface 映射，仅 7 工具连续，不能作为模型证据；本复核未采信其输出）。5 捕获只包含底部一组（可见节点）。

## 4. R-L 低项 / 保留清单（均接受，不阻塞）

- **R-L1（接受）**：`ToolGroupRow` 展开态为局部 `@State`；group key 含状态计数，group 状态变化（running→success 等）会重建行、折叠 group；子卡展开态局部 + 状态换 key 重建（P2-05a R-L1 同族）。静态 02/03/04 不受影响；后续可提升持久展开态。
- **R-L2（接受，设计披露）**：折叠时中间 reasoning 不可见，展开按原顺序恢复（03 证明工具/思考/工具顺序；父思考@809 不被吞）；README/contract 已披露。
- **R-L3（接受，切片范围）**：仅连续/near-consecutive 同名 run（可含中间 reasoning）；不同名或任何非 reasoning 行（assistant/user/notice/error/unknown 等）中断；尾部 reasoning 不吞；不做跨名/全 turn 分组、耗时、重试、取消、组级复制/重跑；P2-05 完整未做。
- **R-L4（接受，设备覆盖限制）**：5 捕获只覆盖底部全 success 组 `完成 2`；混合 error/canceled/unknown/running、不同名/分隔/尾部 reasoning、实时 pending group、失败注入均只单测/探针；无 Host 写；切片覆盖限制接受。B 较早两组未捕获已由 D-2 披露。
- **R-L5（新低项，接受；非应用路径可达）**：group key 用 `first.seq` 而非 `first.key`；应用路径 `extractHistoryView`/`mergeConversationRecords` 保证 tool item 每 record seq 唯一（B 28 items/22 keys 唯一），但直接 `buildConversation` 传入两个共享重复 seq 的同名 tool run（对抗探针：seq 700 起）会产生两个相同 group key `toolgroup-pwsh-700-2-2-0,0,0,2,0`；`HistoryEntry[]` 接口未强制唯一。建议以 `first.key` 组 key 并补 duplicate-seq 单测；无 B/设备影响。
- **R-L6（新低项，接受；防御边界）**：`toolGroupStateCounts` 的 `else` 把任何非 running/error/canceled/unknown 状态计入**完成**，而 `toolStateLabel` 默认回退**未知**；五态联合内全部正确（独立全五态测试），`buildConversation` 无越界状态路径；仅 JS/对抗输入 `'weird'` 得 summary `完成 2` vs label `未知`。可选显式 success/unknown 分支。
- **R-L7（测试缺口，接受）**：见 §2 测试缺口；独立探针覆盖，作者单测可后续补强。
- **mixed-state-layout（保留 UI 未测）**：全五态摘要字符串较长；设备只捕获 `完成 2` 布局；混合状态头部宽度/换行未设备验证；未发现缺陷。
- **build1（接受为证据限制）**：build1 HAP 已被取代且未保留，其 hash/size/03:41:08.509 仅作者报告；TEMP build1 log/install1/bm1/Mission #227 支持 build1/安装/只读打开；build1 01/02 不保留；作者披露充分，不构成 must-fix。

## 5. 发现/处置（含 v2 复核）

| 编号 | 状态 | 说明 |
|---|---|---|
| D-1 | **closed（v2）** | v1 manifest 写 author scan 18；实际范围 19（12 P2 文本 excl scanner outputs/manifest + 7 docs/sources/tests）；v2 manifest 已改 19，且 leak-scan/README 均 19。 |
| D-3 | **closed（v2）** | 实际 build2 XML 02/03/04 全部 `第 1 页 · 63 ms`；v1 六文档写的 67 为 stale；v2 已改 README/device/ui/acceptance/workspace 为 63，caps 无 67；manifest 仅历史句 `replaces stale 67 ms`；刷新 124 ms/53 ms 正确。 |
| D-2 | **content verified；format/consistency 由 D-4/D-6 承接** | full B 3 组 + 单 23、仅底部一组捕获；v2 README/device/ui/acceptance/manifest 已披露；caps/workspace 在 author v2 未带（pending closure 已准备）。 |
| **D-4** | **author-v2 doc/evidence regression（closure/final 必改；文档/证据 low，不构成未决 must-fix）** | 4 文件字面 `` `n- ``：README:41、device-facts:19、ui-evidence-summary:29、acceptance:2245；吞并下一条必需 bullet（未做/设备动作/No credentials/已知低项）。修法：真实换行；重跑 author leak + 重算 manifest；无需 build/HAP/设备/重跑测试。pending worktree 快照已见 4 文件 + caps 修正（当前无 `n-`/`\n-`），待 closure commit。 |
| **D-5** | **author-v2 doc metadata/stale-label low（closure/final 必改）** | README §7 L47 `author v1 证据（本提交）`；caps L636 与 workspace note 末尾 `author v1 待 red`；acceptance §4Z.1 L2237 `author v1；待 red`；README L3/caps L630 `03:54 +08` vs v2 17:08:45；manifest L1 `author v1 evidence manifest`；L17 重复 `no closure/final`。pending worktree 已修多数；**acceptance ledger L2394 尾部仍残留 `author v1 待 red`（截至 checks-v2 run）**，closure 须处理。 |
| **D-6** | **author-v2 consistency low（closure 必核）** | author v2 caps §27.1（L635）与 workspace note 未带 D-2（仅“设备仅 B 底部 2 张 pwsh”）；pending worktree 已补 D-2（caps/workspace），closure 须核真实换行/一致后关闭。 |
| 需关注 | 记录 | 首轮未保留 `checks.txt` 9 pass/1 fail 是脚本过时断言（中止），不是产品失败；最终以 checks-v2 为准。manifest v2 L2/L3/L17 引用该首轮快照（历史准确）并在 L17 出现重复 `no closure/final; no closure/final`（D-5）；closure 重算 manifest 时自然消失。 |

**关于“PASS”与 D-4/D-5/D-6**：代码、测试、HAP、设备证据、Host/home 与 B 模型结论均无 must-fix；D-4/D-5/D-6 仅文档/证据编辑回归，故 **未决 must-fix 0**、结论维持 `reviewed, PASS`（有保留，仅切片）。但 **author v2 HEAD 不能原样收口**：closure/final 必须在 closure 提交修完 D-4/D-5/D-6 并重算 manifest/leak（lead 已准备 pending 修复；见 §6）。

## 6. 给 lead closure/final 的建议（按顺序）

1. **落盘/纳入 red 产物**：保留首轮 4 文件原样；纳入 `checks-v2.mjs/.txt`、`review.md`、`leak-audit.cjs/.json/.txt`（共 10 red 文件；见 §7）。`leak-audit.cjs` 在 red notes 后对当前 worktree 运行（含 pending closure docs + acceptance red notes）；closure 前再以最终 docs 重跑/核对。
2. **修 D-4**：确保 4 文件真实换行（README:41→42、device:19→20、ui:29→30、acceptance §4Z.1:2245→2246 两条 bullet），caps D-2/限制亦真实换行；全局搜 `` `n- ``/`\\n-` 应为 0；保留「未做 P2-05 完整」「设备动作仅…」「No credentials…」「已知低项/限制」独立 bullet。
3. **修 D-5**：统一 author v2/17:08 标签；README §7 成 v1 `d58427c` + v2 `f03f419`（本提交）、acceptance §4Z.1 标题 author v2、caps/workspace 状态 author v2、acceptance P2 行与 **ledger L2394 尾部**、manifest 标题/重复删除；不要改历史 P2-05a/作者原文（只改 P2-05b 当前状态文案与必需 D-2/D-4 修正）。
4. **补/核 D-6**：caps §27.1 与 workspace P2-05b 注各加 D-2 一句（3 组 + 单 23、仅底部捕获），与 README/device/ui/acceptance/manifest 一致；closure 重算 manifest 前验证无 `` `n- ``/`\\n-`/stale 标签。
5. **重算/重跑（不重建 HAP）**：author leak-scan（19/0/1；如果 docs 文本不变仍 19 文本，P2-05b author 25 rows/26 files；重算 manifest 的 README/device/ui/acceptance/workspace 哈希）；纳入 red-audit 全部 10 文件后的 **closure manifest = 35 rows / 36 files = 25 author evidence rows + 10 red files + manifest**（按实际重算；若 closure 之后再加 red closure-check 2 文件，final = **37 rows / 38 files**）。closure 范围应仅 docs/evidence/manifest + 纳入 red files；无 app/tests/HAP/捕获/构建/Host/home 变更。
6. **closure-check/final**（如时间允许）：轻量 red closure-check 核 D-4/D-5/D-6 清零、manifest 行数/哈希/LF、P2/P1-05 框 `[ ]`、pending worktree 修复已入 commit、无 stale `author v1 待 red`/`03:54`、所有 10 red 原样；final record 回填 closure SHA/stat、manifest 计数与 red 文件数。**P2-05a 已收口 f39bef3，不要回改 P2-05a 历史**；P2-05/P2-04/P1-05/P2-06 仍未完成，P2/P1-05 框保持 `[ ]`，不默认 native，仅切片、不计完成。

## 7. 红队产物与预期清单

首轮保留 4 文件：`checks.mjs`、`checks.txt`、`unit-tests-red.txt`、`tool-group-focused-red.txt`（未改；历史）。
本轮新增 6 文件：`checks-v2.mjs`（独立 v2 复核脚本，只读；HEAD docs 读自 blob）、`checks-v2.txt`（6/6 pass，0 fail，16 soft；D-4/D-5/D-6/D-1/D-3/D-2/R-L1–R-L7/closure-pending 全列）、`review.md`（本文件）、`leak-audit.cjs`、`leak-audit.json`、`leak-audit.txt`（独立全仓/增量 leak 审计；结果见 §9/JSON）。
- red-audit 共 **10 文件**；author v2 manifest 仍 25 rows/26 files（不含 red-audit）；closure 重算后 35/36（若再加 closure-check 2 → 37/38）。
- 旧 `checks.mjs/.txt` 作为作者 v1/首轮历史保留，不对 v2 重跑；最终以 `checks-v2` 为准。

## 8. 范围/限制/未做

- 未重建、未安装、未操作模拟器 UI、未发 prompt、未停/启/写 Host、未做 pairing；未修改 app 源码/tests/HAP/author 证据/既有 red 文件/构建日志/捕获。
- 设备证据来自作者 build2 5 捕获与 TEMP 日志/aa/bm；本轮只读核验，不再重采。首轮只读 HDC 显示 Mission #228/updateTime 1797622910497（本轮无设备 I/O，不声明当前设备实时状态）。
- 仅覆盖 B 底部全 success group 的设备渲染；其余 2 组未入捕获（D-2），其分组逻辑由同一纯函数/单测/独立 B 模型重建覆盖；混合态/分隔/尾部 reasoning/失败注入/实时 pending group 仅单测/探针。
- 未读 `.credentials.yaml` 内容；home 仅 stat（size/mtimeMs）；已知密钥集合来自 TEMP runtime/owner-url/cookie/环境变量候选，未加载 credential stores（见 leak-audit 限制行）；高危险 regex 扫描独立于已知密钥集合。
- build1 HAP 已不保留，其 hash/size 为作者报告（TEMP 日志/安装/aa 为旁证）；5 捕获全 build2/Mission #228。
- 独立复核只读；D-4/D-5/D-6 属 docs/evidence 编辑项，不改变代码/HAP/设备结论；closure commit 需由 lead 完成并（如时间允许）轻量 closure-check 复核。
- 结论始终为**仅 P2-05b 切片**，不是 P2-05/P2-04/P1-05/P2-06 完成；不默认 native。

## 9. 独立 leak / 证据卫生扫描（red notes 后运行）

- 脚本/输出：`leak-audit.cjs` → `leak-audit.json` / `leak-audit.txt`（结果字段在 notes 落盘后运行生成；本文件末尾按最终 JSON 回填）。
- 范围：全仓文本 known-secret 字面量；P2-05b 文本（含 red-audit、XML、capture.ps1）与自 `f39bef3` 起的变更文件（含 docs/pending closure/acceptance red notes）高危险模式与用户路径规则；P2-05b 5 JPEG 的 known-secret/路径字节；5 图唯一性/跨证据重复。`.credentials.yaml` 内容未读/未哈希；仅 TEMP cookie/owner-url/runtime 候选与 env 来源。
- 结果：见文末回填行与 `leak-audit.json` / `leak-audit.txt`。

- **结果（notes 落盘后运行；`generatedAt` 2026-12-19T09:13:30.135Z；exit 0）**：`pass=true`；repo text files 1885；P2-05b p2Files 28（含 XML 与 red-audit 文本；不含 leak-audit 自身 3 输出）；scope 39；**known-secret 0**（known-secret 源：5 runtime dirs、p07Cookie loaded=true、TEMP 候选 4、去重值 10；`credentialStoresSkipped=true`，`.credentials.yaml` 未读/未哈希）；**high-risk baseline 0 / new 0**；**用户路径文件 2**（acceptance x21、caps x1；均 baseline x21/x1；**newPath 0**；规则总数 generic 12/literal 9/dash-encoded 1）；**screenshots 5**；**screenshot-secret 0 / screenshot-path 0**；**unique 5/5**；duplicateP2Groups 0。
- 说明：leak scope 覆盖当前 worktree（含 lead pending closure 文档、acceptance red notes、checks-v2/review/leak 脚本自身之外的 red 文本）；`.credentials.yaml` 仅 stat、不读内容/不哈希；author leak 19 文本/0 高危/1 既有基线（P0-06）与独立结果一致；新增 red notes/文档未增加任何 known-secret、high-risk 或新用户完整路径。

