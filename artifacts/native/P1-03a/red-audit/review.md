# P1-03a/04a/05a 会话列表工作台切片 — red 独立复核

> 复核人：red-verifier（只读红队；不参与实现、不操作 UI、不发 prompt/写 RPC、不停/启 Host、不安装 HAP）
> 复核时间：2026-12-18 19:46–20:05 +08（Asia/Shanghai）
> 最终对象：HEAD **`2ac08973be56f013401cfcf992d646bbcd75ec24`**（fix：`sanitize P1 host snapshot and correct workbench docs`）
> 历史链：feat `7e271b5b01199b4037a5463664472f6cb672a273` → docs `5b54634ca1d6d161b0074fc60ee63bd40ddbcaef` → fix `8d0896eeeff5b73690b3a8fb8f42a1378d40ecc6` → docs `84f53be2344e3e8626300213ad0a54272195882b` → fix `2ac08973be56f013401cfcf992d646bbcd75ec24`；父 `9eb92e43f430d4552678f237475ce01b814cb6a0`（P2-04a 收口）
> 最终 HAP：**`c3f2a3c4ea29e9823082ea486764daef2ca5f1b6fad92c287928dc57372e0d56`** / **3,149,022 B** / mtime **2026-12-18 19:49:11.701 +08**；build `6 s 086 ms`
> 设备（只读）：`dsh_remote_api26` / `127.0.0.1:5555`，`updateTime=1797594556064` = **19:49:16.064 +08**，Mission **#124** `FOREGROUND`、Focus window 124；停在默认分组列表（A 展开、无置顶、键盘收起）
> 保留证据：**13 张**最终 HAP 截图（`final-01..11`，含 `02b`、`02c`）+ **12 份** UI dump（含 `ui-02c`）

## 1. 结论

**建议状态：通过（有保留，仅切片）** — `P1-03a/04a/05a 会话列表工作台`只读子切片的核心声明（本机 cwd 项目分组降级、同名按路径区分、本机搜索含兜底标题、运行中/空对话筛选、无匹配/清除、展开/置顶本机偏好、刷新/打开返回保持、`ForEach` 组刷新修复、无 Host 写入）有源码、115 单测、最终 HAP 13 图/12 dump、只读 runtime JSONL、只读 `session/list` 与只读设备事实交叉支撑。**最终 HEAD 无 must-fix。**

**范围红线全部保留：这不是 P1-03/04/05 完整交付；P1-03/P1-04/P1-05 三框仍 `[ ]`、P1 完整未通过；P2 六框仍 `[ ]`；P0、P1-01/P1-02、P2-01/02/03、P2-04a 历史结论未改。** `workspace/follow` 官方项目树未接；`session/create`/重命名/归档/删除/长按菜单未做；待处理/未读未做；无分页/懒加载；`cwd` 分组是本机降级，不是官方项目语义；偏好仅页面 `@State`、本次运行内；只测 440×744vp 深色手机单窗口。

**复核期间发现并已关闭的 must-fix（最终 HEAD 全部关闭；当前无未决 must-fix）：**
1. **同名计数按 session 条数而非 distinct cwd 项目组**：`nameCounts` 原在 session 循环递增，单一项目多会话会被误标「同名 · 按路径区分」；原 11 测未覆盖。lead 自审与 red 独立发现一致；`8d0896e` 改为按 `rawGroups`（distinct cwd）计数并补测；现单项目 3 会话 → `duplicateName=false`，两个同名 cwd 组 → 均 true（red `logic-check.txt` 独立驱动确认）。当前 Host A/B 两同名项目显示只是碰巧正确，旧 HAP `d71661ea…` 已废弃。
2. **测试 fixture 真实用户目录路径**：新单测 CWD 常量曾硬编码本机用户 Temp 目录（3 行）；red 全仓扫描会记为新增 user-path。`8d0896e`/`4b2f451c…` 后改为合成 `C:\fixtures\AppData\Local\Temp\...`，仍验证 `%TEMP%` 缩写；最终扫描 0。
3. **`host-list-snapshot.json` 22 个 cwd 含真实用户目录前缀**：red 在 `84f53be` 上全仓扫描得 `path files: 3 / new path matches: 22 / pass:false`（`json-escaped-user-path`，22 个 session 的 raw `cwd`），与“无本机用户目录”声明冲突；`2ac0897` 已将所有 cwd 前缀脱敏为 `%TEMP%\dsh-p0-test\native-p04\{a,b}\same-name`，原始 `--list` 输出不保留、未入库；red 重扫 **new path matches: 0**、`pass:true`；README/acceptance/capabilities/workspace/device-facts 已写明“脱敏副本”。
4. **低项（已修）**：`sessionMatchesQuery` 原先只搜原始 `title`，不搜界面兜底标题（空白行显示「新会话」/「（无标题）」却搜不到）；最终用 `sessionTitleOf(item)`，新增 `final-02c`/`ui-02c` 设备证据（搜「新会话」→ 8/22，A 7 / B 1；`（无标题）` 仅单测）。另 README 中间构建时序、重复 bullet、§3 “未提交”措辞、workspace 归因均已在 `2ac0897` 修正。

## 2. 方法、只读边界与独立性

- **只读**：git / 哈希 / 源码与测试 / README 与 docs / 13 图逐张目视 / 12 份 dump 程序化逐项核对 / 独立纯逻辑驱动 / 独立只读 JSONL 解码 / 只读 `hdc list targets`、`bm dump -n`、`aa dump -l`、`date` / 只读 `tools/native-p05/reference.mjs --list`。
- **未做**：未操作 UI、未发 prompt/cancel/create/rename/archive/pin 或任何写 RPC、未停/启 Host、未安装/重装/force-stop HAP；**未重跑 build**（声明见 §8）；未改作者 README/manifest/leak-scan/app/tests/其它证据；未 commit。
- **写域**：仅 `docs/native-acceptance.md` 与 `artifacts/native/P1-03a/red-audit/`。全部脚本/输出在本目录（§9）。
- `host-list-snapshot.json` 当前是脱敏副本（22 个 cwd → `%TEMP%`）；red 只读 fresh `session/list` 的原始输出只用于计数比对、未写入证据、未打印 cwd。

## 3. 关键独立数字（全部现场复算）

| 项 | red 独立结果 | 证据 |
|---|---|---|
| 单测 | **115 pass / 0 fail**（旧 102 + `session-browser.test.ts` **13**；`session-browser.ts` 346 行、test 347 行） | `unit-tests-red.txt`、`hash-check.txt` |
| 最终 HAP | sha256 **`c3f2a3c4…e0d56`**（全值见 hash-check）、**3,149,022 B**、mtime **19:49:11.701 +08**；`build.txt` `BUILD SUCCESSFUL in 6 s 086 ms` | `hash-check.txt`、`hap-facts.txt`、`build.txt` |
| 设备 | 仅 5555；`bm dump` updateTime **1797594556064 = 19:49:16.064 +08**；`aa dump -l` Mission **#124** FOREGROUND；`date` 19:53:48 CST | `host-device-check.txt`、`device-facts.txt` |
| Host session/list（fresh 只读） | count/sessions **22**；2 个 cwd 组（**20 / 2**）；**blank 9**；**running 0**；origin present；与作者脱敏 snapshot 的 22/2/20+2/9/0 一致 | `host-device-check.txt`、`logic-check.txt` |
| P1-03a manifest | **36 entries / 36 文件（excl manifest, red-audit）/ 36/36 sha+size / 0 bad / 0 uncovered**；36/36 与 `HEAD` blob 字节一致；`generatedAt 19:57:09`、mtime 19:57:09、commit 19:57:13（时序合理） | `hash-check.txt` |
| P2-04 seal | manifest **48/48**、0 uncovered；**43 与 HEAD blob 字节一致 + 5 个 red-audit 文本仅工作树 CRLF / blob LF 等价**（内容未改）；`9eb92e4..HEAD` 仅 README/leak-scan/manifest 变；10 图/17 dump/runtime/red-audit 变更集为空 | `hash-check.txt` |
| P2-01 seal | manifest **66/66**、0 bad；**50 字节一致 + 16 历史 CRLF 工作树/LF blob 等价**；`9eb92e4..HEAD` 改动为空 | `hash-check.txt` |
| 历史台账 | `docs/native-acceptance.md` §4I 与 `9eb92e4` **字节一致**；P2-04a 状态行一致；`9eb92e4..HEAD` 仅新增 45 行（P1 行+§4J） | `hash-check.txt` |
| Runtime JSONL（19:54:05 只读解码） | 59 frames / 163 行（1 header + 162 events）/ seq 0..161 连续；**162/18/15/0/123**；18 human rpcId 全 distinct/count=1；离线草稿 humanHits=0、全文 no；末两 human seq149（19 字）→152 completed、seq157（89 字）→161 aborted/user | `runtime-check.txt` |
| 证据文档 | 13 图目视 + 12 dump 核对；全部 dump `Generated` 在 **19:49:23–19:50:34**（最终 HAP 窗口）；无 19:39–19:46 旧时间戳；13 图 SHA 与 manifest 36/36 一致 | `evidence-check.txt`、`hash-check.txt` |
| 泄漏/路径（最终复扫，含 review.md 与 16 个 red 文件） | 全仓正文 **1,221** 文本 / **407** 已知运行时值 → **0 命中**；high-risk **0**（baseline 0/new 0）；**新增 user-path 0**（既有 baseline 为 acceptance 21 + capabilities 1）；13 图字节 secret/path 0；`pass:true`；最终计数以 `leak-audit.txt` 为准 | `leak-audit.txt/.json` |
| 逻辑独立驱动 | `logic-check.txt`：初始 22/2、A 20/8、B 2/1、blank9/running0；`P0-05`→2/1、A仅2行、同名保留；`新会话`→8/2、A7/B1、8 行全为「新会话」；`空对话`→9/2（8+1）；`运行中`/`zzz`→no-match；折叠/置顶/组合；单项目多会话非同名、双同名组 true、无项目最后 | `logic-check.txt` |

> Runtime 作者 `runtime-readback.txt`（19:51:26）与 red 独立解码一致（162/18/15/0/123、seq0..161、59 frames/163 行、18 rpcId distinct/count=1、离线草稿不在 JSONL），证明本切片期间无 Host 写入。Raw snapshot 的 8 个 empty-title null 由现有 `parseSessionListValue` 归一为 `''`，`sessionTitleOf` 显示「新会话」；red 按解析后形状复算 `新会话` 恰为 8（A7/B1，另一 blank 标题为 `P0-04 空对话（未发消息）` 不计入），与 `ui-02c` 一致。

## 4. 逐图 / 逐 dump 核对（最终 HAP 13 图 + 12 dump）

- **初始与分组**（`final-01`、`ui-01`）：`共 22 个会话 · 2 个项目`；A `%TEMP%\dsh-p0-test\native-p04\a\same-name` 20 会话/8 空对话；B `…\b\same-name` 2 会话/1 空对话；两组均「同名 · 按路径区分」；A 在前；刷新 `12-18 19:49 · 70 ms`；22 行；无完整用户路径。**截图与 dump 一致。**
- **搜索 P0-05**（`final-02` 键盘态、`final-02b` 收起态、`ui-02`）：输入 `P0-05`，`匹配 2 / 22 · 1 个项目`；A 组 `匹配 2 个会话`；**仅两行** `P0-05 实时流会话`、`P0-05 参考流会话`；同名标记仍在（按全部 distinct cwd 组算）；键盘态顶部计数可见（`final-02`），收起键盘完整结果（`final-02b`）。**确认中间构建 ForEach stale bug 已修，final-02b 不是 20 行旧内容。**
- **兜底标题搜索**（`final-02c`、`ui-02c`）：输入 `新会话`，`匹配 8 / 22 · 2 个项目`；A 7 个会话/空对话 7，B 1 个会话/空对话 1；8 行标题均为「新会话」+「空对话」，不含另一个带标题的 blank 夹具 `P0-04 空对话（未发消息）`；键盘已收起；`（无标题）` 仅单测（logic-check 独立验证）。
- **无匹配**（`final-03`、`ui-03`）：`zzz-no-such` 输入保留；「没有匹配的会话」+ 仅作用当前 22 会话 + 不请求远端/不搜索正文说明 + 「清除搜索与筛选」；0 行。**筛选无匹配**（`final-05`、`ui-05`）：`运行中` chip 选中（绿色）；Host running=0 → 同卡片、文案 `当前状态筛选“运行中”下没有会话；筛选仅作用于当前已加载的 22 个会话。`；0 行。
- **空对话筛选**（`final-04`、`ui-04`）：`匹配 9 / 22 · 2 个项目`；A 8 / B 1，9 行；状态行 `空对话 · 匹配中运行中 0 · 空对话 9`；行带 `空对话` 标签。
- **收起 A**（`final-06`、`ui-06`）：A 只剩项目头（`展开`，共 20 / 空对话 8），B 展开 2 行；总计数仍 22/2；无 A 行；2 行。
- **置顶 B**（`final-07`、`ui-07`）：B 升至第一（`已置顶`、`共 2 个会话 · 空对话 1 · 已置顶`），A 仍收起在第二；总计数 22/2；2 行。**刷新保持**（`final-08`、`ui-08`）：`刷新于 12-18 19:50 · 23 ms`，B 仍第一且置顶、A 仍收起。
- **打开历史**（`final-09`、`ui-09`）：从 B 点 `P0-04 同名目录 B` → 历史页标题 B、cwd `%TEMP%\…\b\same-name`、`事件 22 · 用户 1 · 助手 1 · 工具 0 · 隐藏 20`、`实时连接`、`实时流 · 可发送`、Composer `TextArea [id:64]` + `发送` 按钮可见（未发送、未改会话）。**返回**（`final-10`、`ui-10`）：`刷新于 12-18 19:50 · 11 ms`；B 仍置顶第一展开、A 收起。
- **恢复默认**（`final-11`、`ui-11`）：取消置顶并展开 A → 22 行、A 第一展开、B 在后展开；无 `已置顶`/`展开` 残留、总计数 22/2；设备最终停在此。
- 所有 13 张截图目视核对布局/状态：无凭据、无本机用户目录（只 `%TEMP%` 夹具路径/标题/截断 session UUID/`2.0.1.2:3092`）；`final-09` 显示完整 session UUID（夹具，README 已披露）；`final-02c` 用 `uitest uiInput text` 直接注入中文（README 明示非输入法候选）。所有 dump 由最终 HAP 于 19:49–19:50 生成。

## 5. 源码 / 契约审计（最终 HEAD）

- **纯逻辑模块** `core/sessions/session-browser.ts`（346 行）：只 `import type { SessionSummary }`；无 RPC/网络/凭据/持久化/定时器；cwd 归一 `projectKeyOf`、末段名 `projectNameOf`、`%TEMP%` 缩写 `sessionDisplayPath`、标题兜底 `sessionTitleOf`、本地搜索、running/blank 过滤、不可变 `toggleKey`、`buildSessionBrowser` 纯派生。未搜消息正文/内容字段（文案明确仅标题/目录/会话 ID）。
- **同名/分组/排序**：按 `projectKeyOf` 分组；`nameCounts` 仅遍历 `rawGroups`（**distinct cwd**，`session-browser.ts:248–254`）；搜索/筛选不改变同名判断（全部 rawGroups）；无匹配组剔除；组内按 `updatedAt` 降序、`sessionId` 稳定 tie-break；组间 `pinned` 优先 → 无项目最后 → `updatedAt` 降序 → key；匹配计数/运行中/空对话仅统计匹配行；`collapsed` 不改变计数；空 cwd/空白 cwd 归 `__no_project__` 最后；`hasNoMatch = matched===0 && total>0`，`emptyAll = total===0` 区分空列表/无匹配。**全部有单测 + red logic-check 独立复算。**
- **搜索纳入兜底标题**：`sessionMatchesQuery` 用 `sessionTitleOf(item)`（覆盖「新会话」/「（无标题）」）+ 完整 cwd + 缩写路径 + sessionId；大小写不敏感、trim；`新会话` 设备 8/22 与逻辑一致（A7/B1）。**无远端搜索、无旧异步响应覆盖路径。**
- **`projectRenderKey` 真能覆盖查询/筛选/折叠/置顶/刷新**：页面 744–748 键为 `listVersion | browser.query | sessionFilter | group.key | collapsed(c/e) | pinned(p/n) | matchedCount | sessions.length`；外层 `ForEach` 用该键（2293），内层会话行仍用稳定 `sessionId`（2284）。覆盖分析：
  - **查询/筛选**：`browser.query`（归一化）与 `sessionFilter` 均在键中 → 变查询/筛选必改组键 → 子树重建；`ui-02` 从 20 行变 2 行、`ui-02c` 8 行、`ui-04` 9 行、`ui-03/05` 无匹配移除列表，均与证据一致。
  - **折叠/置顶**：`collapsed`/`pinned` 位均在键中；`final-06/07` 状态变化后仅剩正确行；`final-07` 中 A 的键未变而 B 置顶后重排也正确（A 被移到第二），说明 ForEach 重排正常；`final-11` 恢复默认。
  - **刷新**：`loadSessions` 成功时先 `this.sessions = parsed.items` 再 `this.listVersion += 1`（页面 681/684）；`sessions` 全页仅此一处赋值、`listVersion` 仅此一处自增（独立静态断言）；刷新后所有组键变化 → 重建；`final-08`（23 ms）/`final-10`（11 ms）后 B 置顶/A 收起保持且内容正确。
  - **组头其他字段**：`runningCount`/`blankCount`/`name`/`displayPath`/`duplicateName`/行内 `title`/`running`/`blank`/`agentAvailable`/`updatedAt` 未逐项放进键，但当前代码中它们只随 `session/list` 重载变化，而每次成功重载都 `listVersion+=1`；无就地改 `sessions` 或实时更新 running 的路径；`listLoading`/`listError`/无匹配卡片在 ForEach 外条件分支。**当前实现无覆盖缺口；这是“单次成功重载 + 视图修订键”的不变量，不是纯稳定项目键（README 已披露，后续懒加载需 LazyForEach/@Observed）。**
- **本机偏好/状态**：查询、筛选、折叠、置顶四者仅页面 `@State`；toggle 用不可变 `toggleKey`；无 AppStorage/PersistentStorage/文件/远端写；`backToList`/`openHistory` 不清这些状态；`final-08/10` 刷新/返回保持；重启清空未单独截图（§5 已披露）。
- **无写操作/无新 RPC**：全页 `sdk.call` 仅既有 2 处（`session/prompt`、`session/cancel`，P2-04a）；workbench 方法/SessionsScreen 无 `sdk.*`/fetch/HTTP；无 `workspace/follow`、`session/create`、`session/search`、`session/rename|archive|delete`、`pinSession` 调用；会话行唯一 `onClick` 是既有 `openHistory(item)`；无新依赖/无 WebView；无凭据处理。feat+fix 源码仅 `session-browser.ts`、`NativeWorkspacePage.ets` (+332/−61)、`session-browser.test.ts` 三文件；`composer.ts`/`EntryAbility.ets`/`ConversationView.ets`/`composer.test.ts` 自 `9eb92e4` 未改；页面 diff 仅 import/4 个 State/workbench 方法/`SessionsScreen`/`SessionFilterChip`（hunk 独立核对），未碰发送/停止/草稿/历史/键盘主体。**P2-04a 行为无回归风险。**
- **UI/无障碍**：44vp 置顶/收起与筛选 chip、48vp 搜索框/清除为设计值（dump 可见；未仪器测触区/对比度）；清除、筛选、置顶/收起、会话行均有 `accessibilityText`；状态文案/范围说明/底部缺口说明持续显示「cwd 本机降级」「仅当前已加载」「不调用 session/search、不搜索消息正文」「不写远端」「未接 workspace/follow；新建/重命名/归档/删除、待处理/未读与分页懒加载为后续 P1-03/04 完整项」。TalkBack/焦点顺序/大字体/旋转未测（§5 已披露）。
- **文档一致性**：README §1/§4/§5、§4J.1–§4J.4、capabilities §11、workspace note 数字与证据一致：115/13、346/347、+332/−61、13 图/12 dump、22/2/8/1/9/0、2/22、8/22、9/22、23ms/11ms、22/1/1/0/20、162/18/15/0/123；三个中间 HAP（`7e78d8b9…`、`d71661ea…`、`4b2f451c…`）仅作披露、其截图/dump 无保留、保留 dump 无旧时间戳；最终 `c3f2a3c4…` 的证据链一致。README 低项（时序、重复 bullet、§3 未提交、§7 02b/02c）已在 `2ac0897` 修正。**未发现过度宣称或把未测写成已测。**

## 6. 证据卫生 / 泄漏 / 历史封存

- **最终全仓扫描**（HEAD `2ac0897` + 本轮 red-audit；详见 `leak-audit.txt`）：已知运行时值 **407**（owner-token/credential/cookie-fingerprint/deviceId/pairing 等，仅做字面量存在性检查，值不打印）→ **0 命中**；高风险 0（baseline 0/new 0）；全用户路径仅 2 个 baseline 文件（acceptance x21、capabilities x1，均 baseline，**新增 0**）；13 张截图字节 secret/path **0/0**；`pass:true`。修复前发现并已关闭的 `host-list-snapshot.json` 22 处用户路径不再出现；原始 raw `--list` 未入库；测试 fixture 无用户目录；red 自己的输出也不含用户路径字面量。
- **Manifest/历史封存**：P1-03a 当前为 **interim author-only 36/36**（排除 `red-audit/`；preamble 明示 red 在收口纳入）；red 复核后需 closure 重生成，纳入本目录全部 **16** 个 red 文件（预计 36+16=52 条）并更新 `generatedAt`/preamble。P2-04 48/48、P2-01 66/66 仍成立；`9eb92e4..HEAD` 对 P2-04 仅 README/leak-scan/manifest 三文件变化（README 仅增 2 行 P1 设备状态说明），其 10 图/17 dump/runtime/red-audit 未改；P2-01 无改动；P2-04a/P2-01 受审结论不变；§4I 与 P2-04a 状态行字节一致。
- **框/历史**：workspace P1-03/P1-04/P1-05 仍 `[ ]`（3 个），P2 六框仍 `[ ]`；P0/P1-01/P1-02/P2-01/02/03/P2-04a 历史结论未改；P1-03a/04a/05a 是实验预览切片，不因本复核升级 P1 完整。
- **声明**：red **未重跑 build**；本地 HAP sha/size/mtime 与 `build.txt`/`hap-facts.txt`/最终证据一致；未直接回读设备安装包字节（仅只读 `bm dump` updateTime + Mission + 本地 HAP + 设备/HAP 时序一致，不冒充实测包哈希）；未操作 UI/Host/安装。

## 7. Must-fix / 低项 / 保留（最终状态）

### Must-fix
**最终 HEAD：无（0 未决）。** 复核期间 3 项（同名计数、测试 fixture 用户路径、host snapshot 用户路径）全部在 `8d0896e`/`2ac0897` 关闭并经本轮复验；详见 §1。

### 低项 / 观察（非阻断；收口/后续）
- **L1（收口待办，非缺陷）**：P1-03a README 顶部/§6/§7、capabilities §11、workspace note、acceptance §4J 标题/§4J.5 仍为「待 red 独立复核 / red-audit pending」；interim manifest 未含 red-audit。lead 收口时请同步状态/标题/anchor，重生成 manifest（含 red-audit 文件）与作者 leak-scan 终版；保留 P2-04/P2-01 封存与 P2-04a 历史行。
- **L2（已核实的设计边界，非缺陷）**：`projectRenderKey` 是含视图修订的渲染 key，依赖“`sessions` 只在 `loadSessions` 成功时整体替换且 `listVersion++`”这一当前不变量；组内行状态（running/blank/title）未逐项进键，当前无就地更新/实时 running 更新路径，故查询/筛选/折叠/置顶/刷新均覆盖；后续若做实时更新或懒加载，需改 `LazyForEach`/`@Observed` 或把相应字段并入键（README/capabilities 已披露“不是纯稳定键”）。
- **L3（已知未测，保留披露）**：见 §8 与 README §5/§4J.4；未把 running>0、真实空列表、失败/断网/401/403/超时、无项目组、带查询/筛选的刷新/返回、中文输入法 composition、非 Temp cwd、多视口/旋转/大字体/TalkBack、长列表滚动位置、真实 `workspace/follow`/session/create/rename/archive/delete、待处理/未读、分页/懒加载写成已测。偏好仅本次运行、重启清空未单独截图；`final-02c` 为 `uitest uiInput text` 直接注入中文（非输入法候选）。空/带标题 blank 重复计数等边缘以单测/已披露为限。
- **L4（证据粒度，已披露）**：`final-02c`/`（无标题）` 中 `（无标题）` 仅单测；`ui-02`/`ui-05` 无匹配态与筛选选中态在截图上确认（dump 不表达 chip 选中色）；`final-09` 完整 session UUID 属夹具、README 已披露；`host-list-snapshot` 是脱敏副本（原始 raw 未保留），README/acceptance 已明确。均不阻断。

### 保留披露（仅切片，非 must-fix）
- **P1-03 完整缺口**：`workspace/follow` 官方项目树/成员关系/归档与置顶状态；项目创建/重命名/删除/搜索、最近/归档项目、底部连接详情/设置；项目/工作区语义、同 workspace 多 cwd、同 cwd 多 workspace、归档会话。
- **P1-04 完整缺口**：`session/create`（含回读 cwd）、重命名、归档/恢复、删除确认、长按菜单/真实能力启用；待处理/未读；分页/稳定键懒加载（本轮 22 条全量）；远端 `session/search`/旧响应令牌；并发刷新/快速输入竞态。
- **P1-05 完整缺口**：360/460/600–839/940/1024/1200/1280vp、宽折叠/三栏、旋转、系统/应用大字体、浅色、TalkBack/焦点顺序、长列表滚动位置；A/B 快切 20 次、草稿/阅读锚点/后台任务保持；触摸区/对比度仪测；真实空列表/RPC 失败/掉线/401/403/超时、`session/list` 形状异常；running>0、无项目组、非 `%TEMP%` cwd 缩写仅单测/未造例。
- **数据**：截图/snapshot 保留夹具标题、session UUID（部分截断、`final-09` 完整）、`%TEMP%` 夹具路径、查询串、`2.0.1.2:3092`；无 owner URL/token/cookie/pairing code/完整 deviceId/本机用户名或用户目录；session UUID 非凭据。
- **历史**：P2-04a/P2-01/P0/P1-01/P1-02 历史结论未改；P2 六框仍 `[ ]`；P1 三框仍 `[ ]`；本切片通过不等于 P1-03/04/05 通过。

## 8. 保留项 / 复核边界声明（与 README §5 / §4J.4 对照）

- **未重跑 build**（只核对最终 HAP 哈希/大小/mtime、build 日志、115 单测；不主张可复现构建）；**未直接读取设备安装包字节**（只读 `bm dump` updateTime 1797594556064 = 19:49:16.064、`aa dump -l` Mission #124 FOREGROUND、本地 HAP c3f2… 与最终证据窗口一致；P2-04a 的 2421d8b5… 已被替换，历史封存不变）。
- **未操作 UI/设备写入/写 RPC/Host 启停/安装重装**；fresh `session/list` 仅只读计数；runtime 仅只读解码 19:54:05 快照；之后如果 Host 被继续使用数值可能变化，本复核不控制未来写入。
- 复核范围内只写 `docs/native-acceptance.md`（本轮 P1 状态行/§4J.6/§8；P2-04a 历史不动）与 `artifacts/native/P1-03a/red-audit/`；未改作者 README/manifest/leak-scan/app/tests/其它证据；未 commit。
- 最终 `leak-audit` 计数（含 review 与 acceptance 写入后重扫）以 `leak-audit.txt` 为准：1,221 文本 / 407 值 / 新增 user-path 0 / pass:true。修复前的 22 处 snapshot new path（pass:false）记录于本报告 §1 与 lead 复核过程；终版 `leak-audit.txt` 为修复后结果。

## 9. 产物索引（本目录）

- `review.md` — 本报告
- `unit-tests-red.txt` — `node --test tests/unit/*.test.ts` 独立复跑（115 pass / 0 fail）
- `runtime-check.mjs` / `runtime-check.txt` — 独立只读 JSONL 解码（162/18/15/0/123、rpcId、离线草稿、checkpoint）
- `hash-check.mjs` / `hash-check.txt` — 新 HEAD manifest/HEAD blob/HAP、P2-04/P2-01 seal、历史 §4I 一致性、CRLF/LF 等价、numstat/line/boxes
- `logic-check.mjs` / `logic-check.txt` — 22 行只读 snapshot 的纯逻辑边界驱动（含同名/兜底/筛选/置顶/折叠/no-project）
- `evidence-check.mjs` / `evidence-check.txt` — 13 图/12 dump/README 数字/脱敏 snapshot/时间戳/运行时摘要核对
- `static-check.mjs` / `static-check.txt` — 单 RPC/无写操作/无新依赖/守卫/key/无障碍/范围声明静态断言（全部 ok）
- `host-device-check.txt` — 只读 hdc bm/aa/date + fresh 只读 session/list 摘要 + HAP/设备时序
- `leak-audit.cjs` / `leak-audit.txt` / `leak-audit.json` — 全仓已知值/高风险/用户路径/13 截图字节扫描（终版见 txt/json）
