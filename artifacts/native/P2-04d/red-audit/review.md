# P2-04d/P1-05e red 独立复核 — Composer Agent Preset 选择切片

- 复核时间：**2026-12-19 01:50–01:51 +08（Asia/Shanghai）**；red-verifier；**只读作者代码/证据/21 dump/21 JPEG/Host 快照/home stat 清单/文档**；未 commit、未 build/install、未操作模拟器/设备、未写 Host；仅写 `artifacts/native/P2-04d/red-audit/` 与本 acceptance red notes。
- 对象：**HEAD `437a89de17eba3b346b9b93c80de19fb56aaf516`**（author docs/evidence；2026-12-19 01:46:26 +08；70 files +4391；父 feat **`e4cff2c799e7b6c33c642deeb3f30a2660606338`** 01:45:31 +08，3 files +1176/−1；基线 **`5091f3a1dc41763dcbaf3c207adf802343cfdc73`** = P2-04c final record）；最终 HAP **`350adccb518e409e44d3dc85c96e130b7358872f40d84fba8c2931b7dd847950`** / **3,969,243 B** / **01:40:30.811 +08**（唯一 build 1；1 次安装；2 次冷启动；red 未重建）。
- **结论：must-fix 1 项（MF-1，仅证据/文档清理；无源码/HAP/设备/Host must-fix）→ 当前不通过；作者修正 MF-1（并建议处理 F-2/F-3 low）后重核可 `通过（有保留，仅切片）`。** 切片功能/设备/Host 事实本身的独立复核通过：238/238 单测、focused 14/14、helper/契约逻辑 4/4、证据/哈希/静态 8/8（含已知 findings）。**不是 P2-04 完整、不是 P1-05 完整；P2 六框/P1-05 框 `[ ]`；不默认 native；Web 未改；不计完成。**

## 1. must-fix（1 项，阻塞收口；仅证据/文档，无需重建 HAP）

### MF-1 — 新增完整 dash-encoded Windows 用户目录/cwd 路径披露（3 个 home-stat 文件，49 处；隐私/证据卫生）

- 新增作者证据 `artifacts/native/P2-04d/` 中：
  - `home-stat-before.json`：**24** 处 `dash-encoded-user-path`（session 路径 key：`sessions/--C-Users-<user>-AppData-...--/...`）；
  - `home-stat-after.json`：**24** 处；
  - `home-stat-diff.txt`：**1** 处（CHANGED 行同样打印该路径）。
  - 合计 **49** 处，均为相对本切片基线 `5091f3a` 的**新增**路径（red 全仓 scan：baseline 0 / new 49；baseline 21 处 acceptance + 1 处 caps 属于历史既有，不计）。
- 这些是**完整 Windows 用户名 + 临时 cwd 路径**（dash 编码变体，不是 `%TEMP%` 占位符）；`home-stat-*.json` 虽只含 `size`/`mtimeMs`、未读内容/未哈希，但 key 本身暴露用户目录信息。按本系列 red 证据卫生口径（此前 P2-04c 基线即含 1 处既有 dash path，red 要求 new path = 0），这是**新披露**。
- **作者 leak-scan 漏报原因**：`leak-scan.cjs` 只 mask `C:\\Users\\...`、JSON 转义 `C:\\\\Users\\\\...`、`C:/Users/...`；未覆盖 dash 编码 `C-Users-<user>-...`。因此 `leak-scan.txt` 的 `high-risk literal hits: 0` / `pre-existing baseline: 1` 在作者扫描口径下成立，但**全仓 red scan 判定 pass=false**（`pathFiles=5, newPathMatches=49`）。
- **修复（仅作者证据/扫描器/文档；不重建 HAP、不重跑设备、不改源码/测试/Host）**：
  1. 将 `home-stat-before.json`、`home-stat-after.json` 的 key 中路径前缀替换为占位符（如 `%TEMP%-<cwd-token>` 或 `sessions/--<dash-cwd-placeholder>--/...`），保留 session 目录/文件名、size、mtime；同步修正 `home-stat-diff.txt` 中相同路径。
  2. 在 `leak-scan.cjs` 增加 dash-encoded user path 规则（如 `C-Users-[^-]+-` / `--C-Users-...--`；仅报 rule/file/line，不打印实际路径）；重跑并更新 `leak-scan.txt`。
  3. 更新 `manifest.txt` 的对应 sha/size/generatedAt 与相关文档中 leak 计数/口径（README/caps/workspace/acceptance/manifest；若仍称“0 high-risk/1 baseline”需注明该口径不含 dash path，或改为修正后的真实计数）。
  4. 重核 red leak：新增 path 应为 **0**；49 处清零；无 secret 命中；然后 red 重核本 MF 关闭。**修复不涉及代码/测试/HAP/20 捕获，不需要新构建/安装/设备。**
- red 在本报告中**不复制**实际用户名/完整路径；`leak-audit.txt/.json` 仅以 rule/文件/行号/计数呈现。

## 2. low / 保留项（非 must-fix；建议随修正一并处理）

- **F-2（low，doc precision）**：README §4 与 device-facts 的缩写「24 / 项目组 3 / 空对话 1」易读成 3 个项目组；`ui-final-21` dump 实际显示 `共 24 个会话 · Host 项目 2 个 · 未分组 18` 与 `共 3 个会话 · 空对话 1`（项目组内 3 会话、空对话 1）。Host 快照 `workspaceFollowBaseline.items` 仍 2→2；建议改为「Host 项目 2 + 未分组 18；项目组 3 会话 / 空 1」，避免与 host `2→2` 混淆。非阻塞。
- **F-3（low，doc numeric typo）**：`README.md` 与 `host-facts.txt` 将 B 的 seq6 事件 epoch ms 写为 `1797615732150`；`host-after.json` 实际为 **`1797615712150`**（`2026-12-18T17:41:52.150Z` = `01:41:52.150 +08`，ISO 时间/顺序/载荷均正确）。两者相差 20,000 ms，仅整数 typo；请两处改为 `1797615712150`（`host-diff.txt` 未打印错误整数）。非阻塞。
- **D-L1–D-L10 全部接受为保留限制/非阻塞**（与作者口径一致）：D-L1 仅实际选 `chat`/回 `standard`，`ptc`/`minimal`/`cordis` 仅显示；D-L2 真实 `agent-preset/locked` 写拒绝/竞态未注入；D-L3 失败/空目录/malformed/超时未设备注入；D-L4 无 `agentPreset=null`/首轮实时锁定转换设备验证；D-L5 页面级并发仅代码审查，无页面级单测/多击/快速切换压力；D-L6 无 TalkBack/大字体/浅色/旋转/外键/IME/多行；D-L7 queue/attachments/@//edit 等未做；D-L8 快照非原始 RPC 转录/A briefs/stat-only 局限性；D-L9 P2-04c 仅模型 chip 可见/值保持，未重跑 selectModel/模型弹层；D-L10 1 构建/1 安装/2 冷启动/单模拟器/深色单栏。
- **R-L1（red low，代码审查；不阻塞）**：`selectPresetOption` 成功只把 `presetView.recorded` 更新为 committed 并沿用**选前**的 `selectable`/`known`，不立即重读 projections；若选择期间/之后首轮恰好开始使 Host 锁定，chip 可能短暂仍显示可切换，直到下次 open/重开弹层重读。当前设备路径 B 保持空白、A 早已锁定，未触发；已涵盖在 D-L4/D-L5 未注入范围，建议后续 slice 加强（无需本切片修）。
- **stat-only 局限裁定**：接受作者只 stat 的声明并独立核对 `home-stat-*.json` 仅 `size`/`mtimeMs`；**stat-only 无法证明同大小同 mtime 的内容未变**，不称“数据完全未变/零写入”。`.credentials.yaml` 59857→60661 B、mtime 01:41:10.552→01:43:06.103 **仅 stat、未读/未哈希、不归因 P2-04d**；red 本身也未读取/哈希任何 credential store（`credentialStoresSkipped: true`）；app 无凭据读取代码（静态 + diff 复核）；接受披露，不作为 must-fix。B 日志/缓存变化、两笔 `agentPresets/select` 是已披露的预期写入；README/caps/acceptance 未称零写入。
- 重复捕获 4 对（09=12、10=11、14=16、18=20）已明确标注为预期的无变化前后对照，**未冒充不同视觉状态**；21 JPEG 中 17 唯一，与本报告独立 sha 复算一致。

## 3. 独立核验数字与结果

### 3.1 单测 / 逻辑 / 契约

- **238/238 单测通过**（24 文件；exit 0；`unit-tests-red.txt`）；**focused `composer-preset.test.ts` 14/14**（exit 0；`composer-preset-focused-red.txt`）。red 独立复跑 Node 24 built-in test runner，无 skip/fail。
- **helper/契约/static 逻辑 `logic-check.mjs`：4/4 pass**（`logic-check.txt`）：
  - 真实 `host-before` roster 5 行（standard/chat/ptc/minimal/cordis，order 1..5，仅 standard default；无 name/description/broken，可选字段归一为空串）；`defaultPresetId` 与 `presetLabel` fallback 正确；
  - 真实 A/B 投影（按 Host `session/projections` 的 `{asOfSeq, values:{agentPreset, agentPresetSelectable}}` 形状）→ A `standard/selectable=false`，B `standard/selectable=true`；A 5 行全禁用，B 仅当前 standard 禁用、chat/ptc/minimal/cordis 可点；未知状态（缺 boolean selectable）→ `known=false` 全只读；`agentPreset:null` → 默认 standard；
  - `buildSelectPresetArgs(B, chat)` = `{agentId: <B sessionId>, agentPreset: "chat"}`；`parseSelectPresetValue` 仅接受非空字符串；**`typert.host.js` 源确认** scope `{context:'agent', wire:'agentId'}`，Agent lookup parameter `wire:'agentId'`，`agentPreset` `source:'json'`，result strict string（contract 文件 §2 与 red 源审一致）；
  - 页面静态：`agentPresets/select` 仅 1 个调用点、`agentPresets/list` 仅 1 个；单飞（`presetSelectingId.length>0`）、`presetSelectionToken`/`presetStateToken`/`presetRosterToken`、`sessionId !== historySessionId` 守卫均存在；feat diff **无** `session/selectModel`/`models/catalog`/`session/prompt` 新增调用、无凭据读取/存储代码（唯一 "credentials" 文字是纯逻辑模块注释说明“不触碰”，非可执行读取）；`composer-preset.ts` 无传输/存储/凭据引用。
- 未做设备注入/页面级自动测试（D-L2–D-L5）；red 未操作设备，设备事实基于作者 21 捕获 + Host 快照交叉核对。

### 3.2 Manifest / 哈希 / 链 / HAP / 文档静态（`checks.mjs` 8/8 pass）

- 链：`5091f3a` → feat `e4cff2c`（**3 files +1176/−1**；仅 `composer-preset.ts` 新增、`NativeWorkspacePage.ets`、`composer-preset.test.ts` 新增）→ HEAD `437a89d`（**70 files +4391**）；基线..HEAD 仅这些 + docs 3 + P2-04d；**无 P2-04a/b/c 或历史目录变更**；P2-04c HAP/证据未动。
- HAP 实际文件：sha256 `350adccb…f950`、**3,969,243 B**、mtime **2026-12-19 01:40:30.811**（+08）；与证据/README/acceptance 一致。
- Manifest：**66 rows / 67 files = 66 author + manifest**；header `files: 66`；**66/66 sha+size** 与 worktree 一致；**67/67 HEAD blob == worktree**；无缺失/重复/多余；46 个文本文件 **0 CR/LF**；**21 JPEG + 21 XML**；JPEG/XML 各 **17 唯一**；4 对预期重复逐字节相等；全部 JPEG 解析 **1320×2232**；XML 均可解析。
- Dump 核对：`final-03` 弹层 `当前：standard（会话记录；可切换）`/`可切换：会话尚未开始首轮`/5 行/`standard · 默认`；`final-04` `已切换：chat（Host 已确认；会话级）`、事件 6、模型 Low；`final-06` `已切换：standard…`、事件 7；`final-09/10/18/19` A `standard · 已锁定`、事件 23/用户 1/助手 1/隐藏 21、模型 High、4 个非当前行「锁定」；`final-14` B 冷启动后 `standard`/Low/事件 7；`final-21` `共 24 个会话 · Host 项目 2 个 · 未分组 18`、`共 3 个会话 · 空对话 1`；无「已切换」误报在锁定路径（10/11 字节同一）。
- docs：基线..HEAD docs **纯插入 +53**（acceptance +42、caps +10、workspace +1），**0 删除**（未改历史/设计规则原行）；P2 六框/P1 五框均 `[ ]`、无勾选；P2-04d 行 anchor 与 §4V heading slug 一致；§4V.1–§4V.5、caps §23、workspace 行、leadger 行均存在；docs 与 README 称 238/24、14/14、21+21、17 唯一、1 build/1 install/2 cold starts、HAP 事实、D-L1–D-L10；仍为作者自测/PENDING，无“完成/已通过”越界声称；P2-04c/历史未动；检查逐项 PASS（`checks.txt`）。

### 3.3 Host 快照（独立解析 `host-before/mid-chat/after.json`）

- capturedAt：01:41:10.604 / 01:41:46.841 / 01:43:06.169 (+08)；sessions **24→24→24**；workspace `items` **2→2** 且 **before/after 逐字节相等**；`archivedSessionIds: []`、`pinnedSessionIds: []`；仅 B 行 `projectionsAsOfSeq` **4→6**；A 行完全不变；B title/blank/updatedAt/cwd/running/agentAvailable 不变；其余 22 行不变。
- A（`session-814ba92c…`）：before/mid/after `eventCount=23`、`cursor/asOfSeq=22`、`agentPreset=standard`、`agentPresetSelectable=false`、model High；`briefs` 22 项 before=mid=after（整块 sessionDetails A before=after 字节相等）；无 P2-04d 写入。
- B（`session-a2962f22…`）：`eventCount 5→6→7`、`asOfSeq 4→5→6`、`agentPreset standard→chat→standard`、`selectable` 均 true；seq5 `agent-preset/selected {"agentPreset":"chat"}`, `time=1797615698721` = **01:41:38.721 +08**；seq6 `agent-preset/selected {"agentPreset":"standard"}`, **`time=1797615712150`** = **01:41:52.150 +08**（**非 1797615732150；见 F-3**）；既有前 5 事件逐字节保持、B modelSelection `lastUsed:null,next low`、`sessionListMetadata {blank:true,lastPromptAt:null}`、projection value key 集不变。
- roster 5 行 before/after 相同；catalog default `np/vigo-dsv41-flash/low` 相同、failures `[]`；无 create/rename/archive/pin/delete/prompt/stop/selectModel/workspace write 证据（read-only helper 视角）。
- **独立验证该切片写账**：Host 仅 2 条 `agent-preset/selected`（B，seq5/6）；A 未变；UI 证据 10/11、09/12、14/16、18/20 字节一致支持锁定行/Back/遮罩零写入；未发现误归因或额外写入。`A locked row/Back/scrim` 零 Host 事件与 23 不变一致。
- `.credentials.yaml`（见 §2）：**只做 stat，未读内容/未哈希/未复制**；red 未读取凭证；仅接受披露与归因边界，不判定原因；不称“零写入/数据完全未变”。

### 3.4 家目录 stat-only 清单

- 57→57 文件 key 集相同；**恰 3 个变化**：B `session.v4.jsonl.zstd` **556→749 B**、mtime **01:41:52.352**；B `session_projcache` **3614→3614 B**、mtime **01:41:57.159**；`.credentials.yaml` **59857→60661 B**、mtime **01:41:10.552→01:43:06.103**；其余 **54 个** size+mtime 完全相同。
- 两份 JSON 值仅 `{size,mtimeMs}`，无内容/哈希（red 逐 key 校验）；**MF-1 的路径问题与 stat-only 局限分列**：路径是新增披露（可修）；stat-only 不能证明同 size+mtime 内容不变（保留限制，不称完全未变）。

### 3.5 Leak / 图片卫生（`leak-audit.cjs` 全仓 red scan；不改作者文件）

- 扫描范围：全仓 **1741** text；P2-04d **53** text；P2 scope 文本 **80**；图片 **21 JPEG / 17 唯一**；已知运行 secret 源 5 个 runtime dirs / 10 值（含 owner token 4、anonymous id 3、P07 cookie 等）加载后仅计数：**known-secret hits 0**；`credentialStoresSkipped=true`（未读 `.credentials.yaml` 内容）。
- 高敏感模式：**high-risk baseline 0 / new 0**；图片 secret/path 命中 **0/0**；DUP 4 对为预期重复。
- 路径：**pathFiles 5 / newPathMatches 49**（即 MF-1：3 个 P2-04d home-stat 文件 ×49；acceptance 21 + caps 1 为历史 baseline）；`pass=false` 的原因仅此路径项。作者 leak scan 26 text / 0 high-risk / 1 baseline 的声明本身与作者扫描器规则一致，但规则漏 dash path，需按 MF-1 修正；**非** secret 泄漏、非 screenshot 泄漏、非源码/HAP 泄漏。
- 另：作者 manifest/evidence 未发现 `.credentials.yaml` 内容/hash；红扫描器不打印任何 secret 值；`leak-audit.txt/json` 只给 rule 名/路径文件/行号/计数。

### 3.6 证据维度与限制

- 21/21 JPEG 全 1320×2232；21/21 XML dump 可解析；17 唯一 JPEG/XML；4 对预期无变化重复（09=12、10=11、14=16、18=20）；无 PNG、无废弃捕获证据（作者声明 1 build/1 install/2 cold start；red 只能验证入库最终 HAP/捕获与快照，不能独立验证“历史上没有其他构建”）。
- 设备为单模拟器 127.0.0.1:5555、深色 440vp 单栏；未做 TalkBack/大字体/浅色/旋转/外键/IME/多行（D-L6/D-L10）；未做 P2-04c 完整模型弹层回归（D-L9，仅 chip Low/High 可见且保留）；未做 queue/attachments/@//edit 等（D-L7）；未做失败注入（D-L2/L3）；未做页面级并发压力（D-L5）；未做真实锁写拒绝。均保留、不阻塞本 Preset 切片。
- P2-04c/HAP/20 捕获/历史 manifest 未变；P2-04d 之前基线 HAP `bc15422a…` 被本 HAP 替换（作者披露 1 install）；未重启 Host/未改 Host runtime/Web/dsh-Go（仅作者事实声明 + 基线无相关文件 diff + 快照无写证据，red 未操作 Host）。

## 4. 保留限制（D-L 摘要）与 red 观察

- **D-L1**：只选 chat/回 standard；ptc/minimal/cordis 未选；无 name/description/broken 的真实行，仅单测/静态分支。
- **D-L2**：真实 locked 写拒绝/竞态未注入；A 锁定行/Back/遮罩零写入已设备；本地可切换但 Host 拒绝的竞态未注入。
- **D-L3**：roster/投影失败、空目录、malformed、业务错、超时/离线未设备注入；错误/重试 UI 分支未出现在最终捕获。
- **D-L4**：无 `agentPreset=null` 未记录会话/首轮实时锁定转换的设备验证；B 保持空白、A 早已锁定。
- **D-L5**：页面级并发（单飞/token/会话守卫/在途写不取消）为代码审查；无页面级单测/多击/快切/选择中返回压力。
- **D-L6**：无 TalkBack/对比度/大字体/浅色/旋转/折叠/外键/IME/多行；仅深色 440vp 单栏。
- **D-L7**：排队、附件/图片/语音、`@`、`/`、编辑/再生成/分叉/引用、多行、停止/流式态未做；仅 Preset 选择+锁定；无默认 Preset 设置/组成查看/本地化显示名/roster 热更新订阅。
- **D-L8**：快照为 helper 只读状态，不是原始 RPC/WS 转录；A briefs；B projcache 延迟约 5s；stat-only 非内容证明；`.credentials.yaml` stat 不归因。
- **D-L9**：P2-04c 仅模型 chip 可见/值保持（B Low/A High）；未重跑 selectModel/模型弹层完整流程/P2-04c 20 捕获。
- **D-L10**：仅 1 构建/1 安装/2 冷启动/1 模拟器/深色单栏；无多设备/多分辨率/横竖屏/外键/网络异常；roster 打开期间变化未测。
- **R-L1（red low）**：成功路径沿用选前 selectable，不立即重读 projections；并发首轮锁定可能短暂 stale 至下次重开（见 §2）；D-L4/L5 已披露未注入，非阻塞。

## 5. 文件与本轮 red 交付

- red-audit 当前 **10 文件**：`review.md`、`checks.mjs`/`checks.txt`（哈希/manifest/Host/证据/静态 8/8）、`logic-check.mjs`/`logic-check.txt`（4/4）、`leak-audit.cjs`/`leak-audit.json`/`leak-audit.txt`（全仓 leak；MF-1）、`unit-tests-red.txt`、`composer-preset-focused-red.txt`。
- red 仅写 `artifacts/native/P2-04d/red-audit/**` 与 `docs/native-acceptance.md` 的 red notes（top、§4V 标题/§4V.4、P2-04d 行、ledger；不修改作者正文/README/manifest/证据/HAP/tests/源码）；未 commit/build/install/操作设备/写 Host。
- **Final record 提醒**：当前作者 manifest 为 66 rows/67 files（不含 red）；加入本 red-audit 10 文件后，若 red 重核不新增文件，final manifest 预计 **76 rows / 77 files = 66 author + 10 red + manifest**（lead 需重算全部 sha/size/HEAD blob、更新 generatedAt/状态/计数；含 MF-1 修正后 home-stat 3 文件新 sha、F-3 的 README/host-facts 修改、以及 acceptance red notes 非 manifest 文件）。若作者修正新增文件或 red 重核新增文件，按实际重算。red 在 autor 修正 MF-1 后做定向重核：home-stat 路径清零、leak newPath=0、manifest 重算/历史不变、F-2/F-3、文档 pending 状态同步、无新越界；**MF-1 未修正前不得 final 通过**。

## 6. 复核限制

- red 未操作模拟器/设备，未重建 HAP，未重跑真实 Host 写路径或失败注入；设备/构建事实为对已入库 21 捕获/21 dump/最终 HAP/快照/日志的独立一致性核验 + 代码审查。
- 未独立读取 `.credentials.yaml` 内容或哈希（按任务隐私要求）；对其仅核对 stat 事实与披露口径，不断言原因/内容是否变化。
- 未独立验证“历史上仅 1 次构建/安装/2 次冷启动/无废弃捕获”，只验证当前入库 HAP 与最终证据一致性；未验证 Host 运行时内存/其他外部写入，仅验证快照与已披露 stat。
- 本报告 01:50–01:51 +08 生成；`checks.txt`/`logic-check.txt`/`leak-audit.*` 的 UTC generatedAt 见各文件；修正后若重核，以最新 red 输出为准。
