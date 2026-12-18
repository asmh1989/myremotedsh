# P2-04c / P1-05e Composer 模型与推理等级选择切片 — red 独立复核

**日期**：2026-12-19 01:22 +08 首轮；**01:29 +08 终稿轻量重核**；**01:33 +08 lead closure 最终轻量只读检查**（Asia/Shanghai）。
**复核者**：red-verifier（只读作者源码/证据/设备 dump/JPEG/Host 快照与运行时；未 build/install/操作设备/写 Host/commit）。
**对象**：首轮 HEAD `3553b9fa2ca4eb2ae15b552ad4f29ba90b98b6ee`（作者 docs/evidence，01:05:13 +08）；fix/终稿对象 HEAD `5afa9dd85b06595b110c8af7548b9ae96daa0cdc`（01:28:15 +08；`docs(native): fix P2-04c review findings and downgrade failures diagnostics`；35 files +2812/−364；父 `3553b9f`）；**lead 收口 HEAD `97abb8b124c4ba447e1face36c07dad5f6eab41f`**（2026-12-19 01:31:59 +08；`docs(native): close P2-04c model and reasoning picker slice`；11 files +163/−89；父 `5afa9dd`；docs/evidence/manifest + red-audit post-fix include；app/HAP/images unchanged）；feat `7273ad116f701556eb863e30ee6d0744d0281494`（01:03:32 +08；3 files +1198/−1；父 `103eaf4`）；基线 `103eaf426c6763452defb5dd33b46403006dd138`。
**最终 HAP**：`bc15422abb36d2ce75fcbbc7d4baa15202ffc6db8ed5dbe3ffe82f37a9f0c4f7` / 3,870,127 B / mtime 2026-12-19 00:59:35.123 +08（build3；首轮、fix、lead 收口均未变）。
**写入范围**：仅 `artifacts/native/P2-04c/red-audit/` 与 `docs/native-acceptance.md` red notes（top/§4U.4/heading/P2 row/§0/§8）；未改作者证据/manifest/源码/tests/HAP/设备/Host；未读取任何 `.credentials.yaml` 内容（仅 stat / 作者 TEMP 清单元数据）。

## 结论（终稿轻量重核后）

**通过（有保留，仅切片）；未决 must-fix 0；MF-1/MF-2 已关闭；N-L10 `failures` 按 lead 决定 doc/test-only 降级并接受（docs/tests 已更新；无源码/HAP 变更）；N-L1–N-L11 低项/保留；非 P2-04 完整、非 P1-05 完整；P2 六框/P1-05 框 `[ ]`；不默认 native；Web 未改；不计完成；待 lead 收口/final record。**

- **首轮（3553b9f，01:22）**：条件性通过（有保留，仅切片）：代码/设备/Host/构建独立复核通过；**2 项 doc-only must-fix** — **MF-1** B 5 事件被写成「仅 model/selection」；**MF-2** `.credentials.yaml`「未读取/未复制/未哈希」声明与作者 TEMP 清单实际 read+sha256 不符；无源码/HAP/设备 must-fix；`failures` 按 lead 决定为 N-L10 doc/test-only 降级。
- **作者 fix commit `5afa9dd`（01:28:15；35 files +2812/−364）**：docs/evidence/tests/red-audit + `build2-mid-state.txt`；**app 源码/HAP/20 JPEG/20 XML 零变更**（`git diff 3553b9f..5afa9dd -- app` 空；HAP `bc15422a…`/3,870,127 B/00:59:35.123 未变）；MF-1/MF-2 全量修正；N-L10 docs+tests（真实 failure 对象数组忽略→0；旧 2.9/-3 移除；test-only）；N-L11 文档精度修正；`build2-mid-state.txt` 仅大小/时间（无凭据 hash）；unit/focused/host-diff/leak/manifest 重生成。
- **lead closure 最终轻量只读检查（01:33；`closure-check.mjs` 8/8 pass；对象 `97abb8b`，commit 01:31:59）**：closure manifest **74 rows / 75 files**（56 author + 18 red-audit + manifest）全部 sha+size 与 HEAD blob=worktree；55/55 非 JPEG LF/0 CR；red-audit **18 文件原样**；P2 anchor/六框/设计规则/closure docs/author leak 19-0-1 全绿；app/tests/HAP/20 捕获自 `5afa9dd` 零变更；**无源码/HAP/设备/red-audit must-fix**。唯一已知 **doc-only D-1（待 lead final record 修正）**：closure 文档时间写为 01:34 +08（10 处：acceptance 4/README 3/manifest 3），实际 `97abb8b` = **01:31:59 +08**，且 closure SHA/stat 待回填；修正后 final pass。
- **终稿轻量重核（01:29；`recheck.mjs` 9/9 pass）**：测试重跑 **224/224**（23 文件）与 focused **12/12**；MF-1/MF-2 **已关闭**；N-L10 **docs/tests 接受**；N-L11 低项文案已修正；fix commit manifest **73 rows / 74 files**（56 author + 17 red-audit）；red 修改 review/recheck 并新增 `recheck.txt` 后，closure manifest 由 lead 重算（预计 **74 rows / 75 files** = 56 author + 18 red-audit + manifest）。red 重核发现 P2 row anchor 的 `-013x` 与 heading `01:28` 不一致，已随 P2 row 的 red 收口更新修正为正确 GitHub-style slug（doc-only，无剩余 must-fix）。

## 独立验证计数（均为 red 自跑/自读，不依赖作者结论）

| 项 | 结果 | 说明 |
|---|---|---|
| 单测（全量） | **224/224，23 文件** | red 独立运行 `node --test tests/unit/*.test.ts`；`unit-tests-red.txt` |
| focused | **12/12** | `composer-model.test.ts`；`composer-model-focused-red.txt` |
| 逻辑/源码 | **17/17 checks + 1 finding** | 真实 catalog/投影/请求/选项/高亮/标签/失败回执；页面写点/单飞/重试/凭据不读；finding F-1 = `failures` 真实形状（N-L10 降级）；`logic-check.txt` |
| 设备证据 | **14/14** | 20 JPEG（全逐张目视）+20 dump 一一对应；1320×2232、20/20 sha 互异；列表/芯片/弹层/筛选/当前标记/裁切/发送/回复/冷启动事实；`evidence-check.txt` |
| Host | **13/13** | 快照 diff、A/B zstd 事件、投影缓存、build2/build3 归因、57 文件清单、TEMP 清单元数据、当前 stat、DSH rc.3 源契约；`host-check.txt` |
| manifest/blob/LF/历史/HAP | **9/9** | 55 rows / 56 files；55/55 sha+size；56/56 HEAD blob=worktree；36/36 文本 LF/0 CRLF；15 个历史 manifest 全绿；HAP 未变；`hash-check.txt` |
| docs/scope | **10/10 checks + 8 doc findings** | 只新增章节+唯一 §0 行替换；设计规则原行未改；P2 六/P1 五框 `[ ]`；锚点/链接/范围/归因/N-L；`static-check.txt` |
| red leak（终稿重跑） | **pass=true** | 1702 repo text files；52 P2-04c text（含红队与 20 XML）；78 P2 scope；20 图；0 known-secret hit；0 high-risk（baseline/new 皆 0）；0 new user path（baseline path 2 文件 22 处，均 pre-existing）；截图 secret/path 0/0；20/20 unique；未读取 `.credentials.yaml`；`leak-audit.txt/.json` |
| 20 JPEG 目视 | **20/20** | final-01..20 逐张 viewed；与 dump/README 一致（Max 裁切、当前 High、Low 注记、回复/思考、空对话 2→1 等） |
| lead closure 检查（`97abb8b`） | **8/8 + 1 doc-only D-1** | closure manifest 74 rows/75 files；18 red-audit intact；anchor/boxes/design/docs/leak 全绿；app/HAP/images 零变更；D-1 = closure 时间 01:34→实际 01:31:59（10 处）+ SHA/stat 待 final record；`closure-check.txt` |

## MF-1 — B 事件措辞（doc-only；fix `5afa9dd` 已关闭）

- 位置（作者 HEAD）：`README.md` §5 第 75 行「B 5 events、0 user/0 assistant（仅 model/selection）」；`host-facts.txt` 第 25 行「B has 5 events ... (model/selection only, hidden)」。
- red 独立解码 `%TEMP%\dsh-native-p04/home/sessions/.../session-a296.../session.v4.jsonl.zstd`（556 B，header + 6 records = 5 events）：seq0 `permission/preset`、seq1 `sandbox/mode`、seq2 `approval/policy`、seq3 `session/end-seed`、seq4 `model/selection {provider np, model vigo-dsv41-flash, reasoningEffort low}`；0 user / 0 assistant。A 23 events 独立解码亦吻合（seq4 high；seq10 human prompt；seq15 request/header high；seq19 reasoning 105 字 + reply；seq21 completed；seq22 title）。
- fix `5afa9dd`：README §5/host-facts 改为「5 events = 3 setup + session/end-seed + model/selection；0 user/0 assistant」，逐项列出 seq0 `permission/preset`、seq1 `sandbox/mode`、seq2 `approval/policy`、seq3 `session/end-seed`、seq4 `model/selection` low；manifest/acceptance/caps 同步。无 source/HAP 变更。red `recheck.mjs` 重核无未否定的旧措辞 → **MF-1 已关闭**。

## MF-2 — `.credentials.yaml` 读取/哈希声明与作者 TEMP 清单不符（doc-only；fix `5afa9dd` 已关闭）

- 作者声明（需全部修正）：README 73/77/87（「未读取/未复制/未哈希」等）；host-facts 12/31（not read/copied/hashed；never read, copied or hashed）；host-diff.json note + host-diff.cjs 注释/note；manifest 第 12 行；leak-scan.txt 第 29 行 + leak-scan.cjs 注释/输出；acceptance 第 78（top）、1850、1852、1986（ledger）及 §4U N-L7（第 1862「内容未读取」）；caps §22 第 550 行；README 第 76 行「内容未读取」也需限定。
- 证据（red 只读元数据，未读凭据内容）：
  - `%TEMP%\p204c-hometree.cjs`：`fs.readFileSync(p)` 读取 home 下每个文件，并 `createHash('sha256').update(b)` 写入 `{sha256,size}`；`p204c-homediff.cjs` 比较 sha256。
  - `p204c-home-before.json`（57 entries，16:58:09.510Z）、`p204c-home-now.json`（57，16:58:44.664Z，build2 中态）、`p204c-home-after.json`（57，17:01:50.680Z）都含 `.credentials.yaml` 的 64-hex sha256 + size（56641 → 57043 → 58249；值不打印、不进本 review）。
  - `p204c-home-mid-build2-sanitized.json`（17:08:29Z，56 entries）才省略 `.credentials.yaml`。
  - 结论：作者 TEMP 清单确实在进程内读取字节并哈希 `.credentials.yaml`（未打印/未解析/未复制内容，未把 hash 提交进 repo，hash 只在 `%TEMP%` 清单）。app 本身不读该文件（source 独立核对）。
- 修正口径：改为「app 不读取 `.credentials.yaml`；作者 TEMP home inventory 为变更检测在进程内读取并哈希（sha256+size，含 `.credentials.yaml`，仅 `%TEMP%`，未提交、未保留于 repo）；内容未打印/复制/解析；无凭据 hash 提交」。不要删除/保留旧「未读取/未哈希」绝对句。无 source/HAP 变更。修正后 red 重核关闭。
- red 自己全程只 stat 大小/mtime 与读作者 TEMP 清单元数据；**未读取任何 `.credentials.yaml` 内容**；未将 hash 值写入 red 文件。

## N-L10（原 logic-check F-1；doc/test-only 降级，保留低项，非 must-fix；fix `5afa9dd` 已落实）— `failures` 真实形状

- 真实 Host/DSH rc.3：`ModelCatalog.failures: readonly ModelCatalogFailure[]`，元素 `{id,name,message}`（源：`dsh-api-settings-controller/src/types.ts:72-93`；`models.ts:66-71` 返回 `failures: catalog.flatMap(...)`）；作者自己的实测响应也是 `failures: []`（数组）。
- 当前 `composer-model.ts`：`ModelCatalog.failures: number`（:44）；`RawCatalog.failures?: Object`（:111）；`parseModelCatalog` 仅接受 `typeof failures === 'number'`（:287-291）。真实非空数组 → 返回 `failures: 0`，失败对象丢弃；真实空数组恰好也是 0，所以设备无感。UI（`NativeWorkspacePage.ets`）从不读取 `failures`。
- 单测 `composer-model.test.ts:45` 用真实 `[]` 却只断言 0；:75-80 用**非真实**的数值 `2.9` / `-3` 验证「归一化」——fixture 掩盖了形状错误。
- 处置（lead 已确认，red 接受为 doc/test-only、不改源码/HAP）：(a) 文档删除「严格解析真实 failures」「failures 计数归一化」「failures 非空仅单测/代码」「只显示 ... failures」等表述；改为真实形状为对象数组、本切片忽略非空数组（`failures` 恒 0，不展示、无失败 UI），列为 **N-L10**；同步 N-L1–N-L10 计数到 README/§4U/caps/manifest/top。(b) 测试改为用真实 failure 对象数组显式断言返回 0 并注释 N-L10（仅 test 变更，不入 HAP；224 总数不变）。(c) 保留 build3 HAP/source 血统（不改 parser、不重建）。修正后 red 重核。
- 备注：真实空数组合法；`reasoningEffort:''` 会被 `parseModelChoice` 拒绝，但 Host rc.3 在缺省时省略字段（`commands.ts:173-175`），实测与请求路径无影响；不另列项。

## 低项 / 保留（N-L1–N-L9 作者披露；red 复核补充）

- **N-L1（确认 + 文案补正）**：失败/不确定错误文案说「请用『重读模型状态』确认…」；实际弹层控件为「重读」（`#model-state-retry`；a11y「重读当前会话模型状态」），且只在 `modelReadState==='failed'` 渲染（`NativeWorkspacePage.ets:6991-6999`；错误文案 :3348/:3355）。自动重读成功→`'ok'`，按钮隐藏；错误路径未设备注入。建议 N-L1 补一句实际按钮标签为「重读」。
- **N-L2（确认 + 失败路径补充）**：成功后本会话 `catalog.default` 缓存直到下次 `openHistory` 强制刷新；已选会话不受影响。补充：若此前 catalog 已 loaded，后续强制刷新失败会保留旧 `modelCatalogLoaded=true`、旧 options 与旧默认；overlay 同时显示错误+重试+旧选项，chip 在 `modelChoiceLabel !== '选择模型'` 时不提示目录错误（失败路径未注入；低项保留）。
- **N-L3（确认）**：440vp 下 Max 行（`model-option-5`）bounds 底被裁：高 100 px vs 其余 160 px（dump 03/07/09/12/14 一致；JPEG 目视可见 Max 次行被切）；未设备滚动/点选 Max；仅 1 provider/1 model，多组/多模型/空目录未实测。
- **N-L4（确认但收窄口径 + 新竞态窗口）**：作者称「单飞重复点击、在途切会话、迟到投影回读——仅单测/代码审查」不准确：**只有纯 helper（`composer-model.test.ts` 12 项）有单测；页面级单飞/token/会话切换/竞态无单测、未设备注入**。代码只读复核发现保留窗口（低项；需故障/延迟/快速操作，未设备复现）：
  - (a) `backToList` 不重置 `historySessionId` 与 `modelSelectingKey`；在途 A 成功回执仍满足 `sessionId === historySessionId`，可应用状态/注记（列表上不可见），若期间重开同一 A 可覆盖新状态/关闭新弹层。
  - (b) `selectModelOption` 在 sessionId guard **之前**执行 `modelSelectingKey=''`；A 旧回执可清掉 B 正在进行的 selectingKey，从而允许 B 再发一次 `session/selectModel`（双发/双写风险，窗口很小）。
  - (c) `openHistory` 清 `modelSelectingKey` 且无 per-selection 操作 token；同会话回退/重开并快速再次点选时，旧回执可后到覆盖新选择（`modelSelectionToken` 只保护投影读，不保护 select 回执）。
  - 建议 N-L4 改为「失败/竞态仅代码审查（纯 helper 单测；页面级单飞/在途/迟到回读无单测/未设备注入）」；README line 32 的「单飞/切会话/离页后旧回执不更新当前会话」应限定正常路径。修复需 HAP 重建；本切片按保留低项记录，不要求改码（lead 已接受）。
- **N-L5–N-L9（确认）**：范围缺口/未做（Preset、排队、附件/图片/语音、@、/、编辑/再生成/分叉/引用、多行发送、停止/流式态、外接键盘/IME/旋转/浅色/大字体/TalkBack/A-B 快切）；build2 中间版/7 捕获废弃、最终捕获皆 build3；Host 默认副作用（默认曾 High→Low 还原；无独立不改默认开关）；未截流式/停止（High 5–7 s 内 completed）；a11y 仅代码层、未 TalkBack。
- **N-L11（文档精度，低；fix `5afa9dd` 已修正）**：
  - A High / B Low 的「tap 00:58:38 / 00:59:59」是截图捕获时间；Host 事件时间为 **A seq4 00:58:35.276 +08 / B seq4 00:59:55.679 +08**（A prompt tap 01:01:08.748 → seq10 01:01:09.095 合理）。归因不变（A High 事件 00:58:35.276 早于 build3 安装 00:59:38.192；B Low 00:59:55.679 与 prompt 在其后）。请把 host-facts/README/hap-facts/build/manifest 的「tap」改为「capture」或 event 时间（作者已接受）。
  - README line 29「无记录时高亮默认行」应改为「高亮 catalog.default 对应行」；真实默认 High → 高亮 High 行（final-03 的 `当前` 在 option-3，不在 option-0「默认」）。逻辑 `activeModelOptionKey(empty(), realCatalog)=np/vigo-dsv41-flash/high`；仅默认不带 effort 时才是「默认」行。
  - `其余 57 文件清单中无变化` → 「57 文件清单中其余文件无变化」；host-facts line 38 的「B stays 空对话 1 of 2?」问号措辞清理（最终列表空对话 1 = B 单独；A 非空）。
  - N-L1 文案补正见上。
  - `final-04` 捕获 16:59:58.999Z 后，B projcache mtime 17:00:00.687Z（约 1.7 s 后落盘）；chip/note 来自 selectModel 回执，随后 final-06/07 显示会话记录 Low；非矛盾，仅记录。
- **当前运行时观察（非本切片缺陷）**：red 只读 stat（约 01:17 +08）显示 `.credentials.yaml` 已从作者 after-snapshot 的 58249 B 变为 58651 B / mtime 17:08:00.578Z（晚于作者证据窗口 17:01:50Z）；home 仍 57 文件；A/B log 26435/556、profile patch 1462、workspace hash 与 after 一致；**未读内容**，不归因 P2-04c、不据此改判作者 01:01:50 的 58249 B 事实。

## Host / 归因独立复核

- 快照：before `16:58:09.319Z`、after `17:01:50.511Z`；24→24、2→2；workspace/follow baseline 逐字节相等；archived/pinned `[]→[]`；sessions 仅 2/24 行变化：A `title null→"P2-04C 模型选择通过"`、`blank true→false`、`projectionsAsOfSeq 3→22`、`updatedAt 1797600761919→1797613269095`；B 仅 `projectionsAsOfSeq 3→4`；其余 22 行全等。
- A log：26435 B，24 records（header+23 events seq0..22）；mtime 17:01:11.387Z。seq4 `model/selection` high；seq10 human `user/message` 19 字 prompt（rpcId UUID、Asia/Shanghai）；seq11-14 runtime-context/ptc-mode/skill-catalog/time-context；seq15 `request/header.config {np,vigo-dsv41-flash,high}` + `adapterDefaults {maxTokens:true}`；seq19 `assistant/message`（reasoning 105 字 + text `P2-04C 模型选择通过。`）；seq21 `turn/end {kind:completed}`；seq22 title；无工具事件。
- B log：556 B，6 records（header+5 events）：3 setup + `session/end-seed` + `model/selection` low；0 user/assistant。**非「仅 model/selection」→ MF-1**。
- 投影缓存：A 28798 B/modelSelection `{lastUsed:high,pending:null}`（asOfSeq 22；view next=high）；B 3614 B/`{lastUsed:null,pending:low}`（asOfSeq 4；view next=low）；文件 mtime 17:01:16.185Z / 17:00:00.687Z。与 DSH rc.3 `next = pending ?? lastUsed` 源契约一致。
- 归因：A High 事件 00:58:35.276 落于 build2 安装（00:58:09.524）与 build3 安装（00:59:38.192）之间 → **build2 中间版**（含 default High、profile patch +1 B、凭据存储 56641→57043 B）；B Low（00:59:55.679）与 A prompt（01:01:09.095）在 build3 安装后 → **build3 最终版**（default 回 Low、patch 回 1462 B）。不得把 A High/default High 归给 final；不得写零 Host 写入/数据不变（实际 2 selectModel + 1 prompt；A/B logs/projcache、A title/blank/updatedAt、config store 变化；B 无消息；默认最终还原 Low）。
- 作者 TEMP home 清单（元数据）：before/after 各 57 entries，仅 5 项不同（A/B logs、A/B projcache、`.credentials.yaml`）；profile patch 与 workspace 最终 hash 相等；build2 中态（sanitized 56 entries）A 557 B / proj 3615 / patch 1463 B 支持归因。
- 存储/隐私：app 源码只调用 `models/catalog`、`session/projections`、`session/selectModel`；无 `settings/describe`/`credentials/*`/`.credentials.yaml` 引用；picker 不显示 token/cookie/owner-url；不写本机存储/Preferences/Asset Store/草稿与其他 composer 逻辑未改。**作者 TEMP 清单哈希问题见 MF-2**。

## 代码/语义复核要点（通过项）

- `parseModelCatalog` 真实 default/groups/efforts/name/id 归一化/去重/空 groups/畸形顶层 null 均正确（除 N-L10 failures）。
- `parseModelSelectionProjection` 读真实 `values.modelSelection {lastUsed,next}`、缺失/畸形 fail-open；`effectiveModelChoice` 顺序 `next > lastUsed > catalog.default` 与 Host view 契约一致（A/B 证据）。
- 选项 6 行（默认 + low/medium/high/xhigh/max）；默认行 `reasoningEffort=''` 且 **请求省略字段**；显式 effort 保留；`{request:{sessionId,provider,model,reasoningEffort?}}` 精确；空/超长 session/provider/model 拒绝；`parseSelectModelValue` 只认 `{selected}`（默认回执无 effort → ''）；`{selected}` 语义与 Host `commands.ts` 源契约一致。
- 写：唯一 call site `session/selectModel`；一次点击一次调用；无自动重试/定时器；`outcome.ok && parseSelectModelValue != null` 才乐观更新并显示 Host 已确认；业务拒绝/未知/异常/缺 selected 分别提示并 `refreshModelSelection`（4 处）；不伪报成功；实际设备 2 次 selectModel 与 1 次 prompt 吻合，无重复写。
- 读：`openHistory` 每次 `ensureModelCatalog(true)` + `refreshModelSelection`，修复 build2 缓存默认过期（B 打开 High 验证）；投影读失败/畸形 fail-open；`openModelPicker` 重读当前投影；`retryModelPickerReads`；`backToList`/`aboutToDisappear`/`handleNativeBack`/遮罩/关闭按钮关闭或失效；`aboutToDisappear` 递增 token/disposed。
- 设备/UX：真实 B unrecorded High → 选 Low → 成功注记/事件 5；重开 B Low（会话记录）；A High 在默认 Low 时独立；两次冷启动保持；A 19 字发送、思考 105 字折叠、回复/标题/空对话 2→1；最终列表 24/2/18、空对话 1、无草稿/发送；chip/模型行在键盘弹起下可见、Toggle OFF；与 20 dump/20 JPEG 一致。
- 范围/文档：docs 仅新增 P2-04c 章节与唯一 §0 行替换；设计规则原行未改；P2 六/P1 五框 `[ ]`；非 P2-04/P1-05 完整、不默认 native、Web 未改；15 个历史 manifest 目录全绿；作者 manifest 55 rows/56 files 独立 sha/size/blob 全等；HAP 未变。

## red-audit 文件（lead closure 后）

**20 files** in `artifacts/native/P2-04c/red-audit/`：`unit-tests-red.txt`、`composer-model-focused-red.txt`、`logic-check.mjs/.txt`、`evidence-check.mjs/.txt`、`host-check.mjs/.txt`、`hash-check.mjs/.txt`、`static-check.mjs/.txt`、`leak-audit.cjs/.json/.txt`、`review.md`、`recheck.mjs/.txt`、`closure-check.mjs/.txt`。lead closure `97abb8b` 纳入当时 **18** 文件（含 `recheck.txt`；`recheck.mjs`/`review.md`/`leak-audit.*` 为 red 终稿）；red closure 检查后新增 `closure-check.mjs/.txt` 并更新 `review.md`/acceptance red notes → **20** 文件，lead final record 需重算。

**时点快照说明**：`hash-check.txt`/`static-check.txt` 是作者 HEAD `3553b9f` 的时点快照（55 rows/56 files；static findings 为作者稿状态），**不用于 closure manifest**。`recheck.txt` 为 fix `5afa9dd` 后 red 轻量重核记录（17:30:38.758Z；9/9 pass；224/224、focused 12/12；其「未纳入 manifest」注记为收口前历史，不改写）。closure manifest（`97abb8b`）：**74 rows / 75 files = 56 author + 18 red + manifest**；red 新增 `closure-check.mjs/.txt` 并更新 review/notes 后，final record 需重算至 **76 rows / 77 files = 56 author + 20 red + manifest**。


## 终稿轻量重核（fix `5afa9dd`）明细

- **对象/链**：`5afa9dd85b06595b110c8af7548b9ae96daa0cdc`（01:28:15 +08；35 files +2812/−364；父 `3553b9f`；feat `7273ad1`）；`git diff 3553b9f..5afa9dd -- app` 为空；`tests/` 仅 `tests/unit/composer-model.test.ts` 变更；`git diff 3553b9f..5afa9dd -- "*.jpeg" "*.xml"` 空；HAP `bc15422a…`/3,870,127 B/mtime 00:59:35.123 未变；20 JPEG/20 XML 未变。
- **`recheck.mjs` 9/9 pass**（`recheck.txt`）：(1) fix commit/immutability；(2) MF-1 closed；(3) MF-2 closed；(4) N-L10 docs/test-only；(5) N-L11 low wording；(6) tests rerun 224/224 + focused 12/12；(7) manifest/hash/LF；(8) historical manifests/HAP/source lineage；(9) acceptance scope/anchor/red notes. 测试重跑输出 `ℹ pass 224`、`ℹ fail 0`；focused `ℹ pass 12`、`ℹ fail 0`。
- **MF-1**：`README.md` §5/host-facts 及 manifest/acceptance/caps 的 B 事件均为 5 events = seq0 permission/preset、seq1 sandbox/mode、seq2 approval/policy、seq3 session/end-seed、seq4 model/selection low；0 user/0 assistant；无未否定的旧「仅 model/selection」措辞；**closed**。
- **MF-2**：全部旧绝对「未读取/未复制/未哈希 / never read, copied or hashed」claim 在 author scope 中消失（排除 red 历史引述）；README/host-facts/host-diff(.json/.cjs)/manifest/leak-scan(.txt/.cjs)/acceptance/caps/workspace/build2-mid-state 均有「app 不读；TEMP 清单进程内读取+sha256+size；内容未打印/复制/解析进 repo；无 hash 提交；仅 %TEMP%」口径；`build2-mid-state.txt` 仅大小/时间（无 hash）；TEMP 原始 inventory 未进 repo；**closed**。
- **N-L10**：`composer-model.test.ts` 不再有数值 `failures: 2.9/-3`；改用真实 failure 对象数组并断言忽略→0（附 N-L10 注释）；docs N-L1–N-L11、manifest/acceptance/caps 同步；重跑 224/224；parser/HAP 零变更；**doc/test-only 降级接受**（非 must-fix）。
- **低项/文档精度**：`recheck` 验证 capture vs Host event 时间（A seq4 00:58:35.276 / B seq4 00:59:55.679；capture 00:58:38/00:59:59；prompt tap 01:01:08.748→Host 01:01:09.095）、README default 行高亮改 catalog.default 对应 High 行、N-L1 实际按钮「重读」、N-L4 page-level 仅代码审查、57 文件措辞、host-facts 问号清理；无剩余必须修的文案（N-L11 history quotes allowed）。
- **Host/归因未变**：fix commit 无 app/Host/设备/20 捕获变更；A/B log、projcache、快照 diff、2 selectModel+1 prompt、build2/build3 归因与首轮一致；当前 `.credentials.yaml` stat 58651 B/17:08:00.578Z 为作者 after 快照后漂移（未读内容、不归因；见 N-L7）。
- **Author leak**：fix 后作者 leak-scan 覆盖 19 text files（+build2-mid-state），high-risk 0、baseline 1（P0-06 预存路径行）；red leak 终稿重跑 1702 repo text / 52 P2 text / 78 scope / 20 图 / 0 known-secret / 0 high-risk / 0 new path / 截图 0/0 / 20/20 unique，pass=true（未读取 `.credentials.yaml` 内容；known-secret 集 10 个仅 TEMP/owner-url/env 候选）。
- **Anchor 修正**：fix commit 的 P2 row link 为 `...01:28...` 的 slug 但误写为 `...013x...`；red 在 P2 row red 收口更新时改为与新 heading slug 一致；`recheck` anchor check 通过。仅 doc。

## lead closure 最终轻量只读检查（`97abb8b`）

- **对象/提交**：`97abb8b124c4ba447e1face36c07dad5f6eab41f`（2026-12-19T01:31:59+08:00；`docs(native): close P2-04c model and reasoning picker slice`；父 `5afa9dd`；**11 files +163/−89**）；仅 docs/evidence/manifest + red-audit post-fix includes；`git diff 5afa9dd..HEAD -- app tests` 空、`*.jpeg`/`*.xml` 空；HAP `bc15422a…`/3,870,127 B/00:59:35.123 未变。
- **`closure-check.mjs` 8/8 pass**（`closure-check.txt`；generatedAt `2026-12-18T17:34:01.909Z`）：(1) commit chain/01:31:59/subject/stats/11-file diff names/immutability；(2) worktree clean/no tracked diff；(3) **74 rows / 75 HEAD files = 56 author + 18 red + manifest**；header `files: 74`；无重/漏/多；74/74 sha+size、75/75 HEAD blob=worktree；(4) 20 JPEG+20 XML、**55/55 非 JPEG LF/0 CR**、20/20 unique、15 历史 manifest 全绿；(5) red-audit **18 文件原样**（`recheck.txt` 17:30:38.758Z/9/9/MF closed；`review.md` final；`leak-audit.txt` pass=true；manifest 全覆盖）；(6) **P2 anchor slug == §4U heading**、P2 六/P1 五框 `[ ]`、设计规则原行未变、docs baseline 仅 §0 替换；(7) closure docs 一致（README/acceptance top/§4U.5/caps §22/workspace/ledger/manifest 均 lead 收口、red-audit 18、74 rows/75 files、final record pending、不计完成、不默认 native、Web 未改）；(8) author leak **19 text / 0 high-risk / 1 pre-existing baseline**、red leak 终稿 pass=true。
- **已知 doc-only finding D-1（lead final record 修正）**：closure 文档把收口时间写为 **01:34 +08**，实际 commit `97abb8b` = **2026-12-19 01:31:59 +08**；共 **10 处**：`docs/native-acceptance.md` 78/82/1886/2004；`artifacts/native/P2-04c/README.md` 3/105/115；`artifacts/native/P2-04c/manifest.txt` 2/3/10（closure HEAD 行号）。closure SHA/stat 亦尚未写入 docs（当前「本提交/SHA/stat 见 git log」），同待 final record 回填。**无源码/HAP/设备/red-audit must-fix；D-1/backfill 修正后 final pass。**
- **red 收尾新增**：`closure-check.mjs`/`closure-check.txt` 与 `review.md`/acceptance red notes 更新 → red-audit **20 文件**（closure commit 时 18）；final record 需由 lead 重算 manifest 至 **76 rows / 77 files**（56 author + 20 red + manifest）；`recheck.txt` 保留收口前历史注记，不改写。

## 复核限制

- 未做网络故障注入/错误态设备截图/页面级竞态注入；N-L1/N-L2/N-L4/N-L11 竞态窗口为代码审查/逻辑推演，未设备复现。
- 未读取 `.credentials.yaml` 内容；red leak 的 known-secret 集仅 10 个（TEMP owner-url/cookie/token 候选 + env），非历史 credential scalar 全集；high-risk regex/路径/截图扫描独立覆盖；结论不宣称绝对零泄漏。
- 20 JPEG 全部逐张目视；自动 extract 仅作辅助。
- 未 build/install/操作 Host/设备；Host 当前凭据大小漂移只记录不归因。
- 作者 TEMP 文件（`p204c-*`）不属交付 repo；用于独立对照归因/哈希问题，未复制到 red-audit；其 hash 值未写入。
