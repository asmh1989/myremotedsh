# P1-03a/04a/05a 会话列表工作台切片：cwd 项目分组 / 本机搜索 / 状态与偏好

> 日期：2026-12-18（UTC+8）；lead 自测证据窗口 **19:49–19:50**；最终 HAP **`c3f2a3c4…`**（19:49:11.701 构建、19:49:16.064 安装）。
> **状态：lead 自测完成 → red 独立复核：通过（有保留，仅切片）；无未决 must-fix（2026-12-18 20:02；对象 HEAD `2ac0897` / HAP `c3f2a3c4…`）。** 这是 P1-03/04/05 的子切片（列表工作台），不是完整交付；P1-03/P1-04/P1-05 框仍 `[ ]`；P2 六框仍 `[ ]`；不改 P0、P1-01/P1-02、P2-01/02/03、P2-04a 的历史结论；原生仍实验预览。

> **后续状态（P1-04b 新建会话切片起，2026-12-18 20:08 +08；只补充当前状态，不改本切片 22 会话时点的证据与 red 结论）**：设备与 HAP 已换为 P1-04b **`21bd2af2…`**（3,192,926 B；updateTime 20:08:28.834；Mission #129）；P1-04b 通过真实 `session/create` 在 A 的 cwd 新建并保留一个空白会话（`session-0eedc011-2f71-421d-880d-a47817f1bb04`，Host title null，3 个隐藏初始化事件），**当前 Host 为 23 会话 / 2 项目（A 21 / 空对话 9；B 2 / 1；0 running）**。本目录 13 图 / 12 dump / `host-list-snapshot.json`（22 行）/ `runtime-readback.txt` / `red-audit/` 仍为原 `c3f2a3c4…`、22 会话时点的封存证据；red 的独立结论（通过，有保留，仅切片）不变。本次仅追加本说明并重算 `manifest.txt` 与 `leak-scan.txt`（README 哈希变化）；P1-03a 的 22 会话计数不再代表当前 Host。当前安装切片见 [`../P1-04b/README.md`](../P1-04b/README.md)。 **后续状态（P1-04c 起，2026-12-18 20:33 +08；仅补充当前状态，不改本目录 22 会话封存证据与 red 结论）**：设备与本机 HAP 已换为 P1-04c **`86b647dc…`**（3,281,324 B；mtime 20:30:40.544；updateTime 20:30:59.052；Mission #130）。P1-04c 对 P1-04b 新建的会话 `session-0eedc011…` 做了一次真实 `session/rename` → 当前 Host title **`P1-04c 重命名核对`**（非 null）；JSONL 为 **3 帧 / 1 header + 4 事件**（3 init + seq 3 `session/title`；history view 4/0/0/0/4、entries 0）；`updatedAt 1797595725027`、blank true、running false 不变；Host 仍 23 会话 / 2 项目（A 21/9、B 2/1（Host）、blank 10、0 running）。本目录 13 图 / 12 dump / `host-list-snapshot.json`（22 行）/ runtime / red-audit 与 red 结论仍为 22 会话时点封存、不改；本次仅追加本说明并重算 manifest/leak-scan（仍 **52/52**）。P1-04c 仅长按重命名 + 回读切片；**P1-03/04/05 完整仍未通过、三框仍 `[ ]`；P2 六框仍 `[ ]`**。当前安装切片见 [`../P1-04c/README.md`](../P1-04c/README.md)。

## 1. 结论（lead 口径）

在 P2-04a Composer 之后，为 **P1-03 项目树 / P1-04 会话列表 / P1-05 状态** 先交付一个可独立验收的**只读列表工作台子切片**（会话列表仍来自真实 `session/list`，22 个 P0-04/05/P2-04 夹具会话）：

- **本机项目分组（cwd 降级）**：按会话 `cwd` 分组，项目名取末段目录；**同名项目明确标「同名 · 按路径区分」并同时显示各自完整 `%TEMP%` 路径**。实测 22 会话分 2 组：`…\native-p04\a\same-name`（20 会话 / 8 空对话）与 `…\native-p04\b\same-name`（2 会话 / 1 空对话）；按组内最近更新排序、无项目组最后（无项目组仅单测，当前 Host 无空 cwd）。**这是本机 cwd 降级，不是 `workspace/follow` 官方项目语义**（未开 WS、未读 pinned/archived 项目状态）。
- **本机搜索与范围披露**：`TextInput` 实时本地搜索标题 / 完整 cwd / 缩写路径 / 会话 ID，大小写不敏感、trim；搜索框下固定说明「仅本机当前已加载列表；不调用 session/search、不搜索消息正文」。实测输入 `P0-05` → **匹配 2 / 22 · 1 个项目**，A 组仅显示 `P0-05 实时流会话`、`P0-05 参考流会话` 两行（中间构建曾出现分组子项不刷新，已定位并修复，见 §2）。本地搜索为同步派生，不存在旧异步搜索响应覆盖新查询的路径（未调用远端搜索）。 标题匹配纳入界面兜底标签（`新会话` / `（无标题）`）：实测搜 `新会话` → **8 / 22 · 2 个项目**（A 7 个空对话、B 1 个；另一个 blank 夹具标题为 `P0-04 空对话（未发消息）`，不计入 `新会话`；`final-02c`/`ui-02c`），`（无标题）` 仅单测。
- **状态筛选**：`全部 / 运行中 / 空对话` 三个 44vp chip。实测 `空对话` → **9 / 22 · 2 个项目**（A 8、B 1，只有空对话行）；`运行中` → 当前 Host `running=0`，显示无匹配空态并说明「当前状态筛选“运行中”下没有会话；筛选仅作用于当前已加载的 22 个会话」。**待处理/未读未做**：`session/list` 的 SessionSummary 无对应字段，本切片未接 `session/control`/投影，不能伪称已支持。
- **状态与恢复动作**：保留加载中、列表失败（重试按钮）、空列表（刷新按钮）；新增**搜索/筛选无匹配**卡片（显示当前查询/状态与「仅当前已加载 N 个会话」、明确不清空输入或错误地显示空列表、提供「清除搜索与筛选」）；`清除` 出现在搜索框右侧（query 或 filter 生效时）。已实测无匹配（`zzz-no-such`）、筛选无匹配（运行中）、清除恢复。**未设备注入**：真实空列表、列表 RPC 失败/断网、401/403 拒绝访问（复用既有 `listError`/`handleAuthOutcome` 路径，未改）；不把这些写成已实测。
- **项目展开/收起、置顶（本机偏好）**：每项目 44vp「收起/展开」与「置顶/已置顶」按钮；收起只折叠该组、不改匹配计数。置顶把项目移到未置顶项目之前（同级仍按最近更新；置顶状态优先于无项目组最后规则）。两项只存在页面 `@State`（**仅本次运行、不写远端**，未调用 `workspace/pinSession` 或任何 workspace 写接口）；README/界面明确「本机偏好」。实测：收起 A → B 可见；置顶 B → B 带 `已置顶` 排第一、A 收起；点顶部刷新后 `刷新于 19:50 · 23 ms` 且置顶/收起保持；从分组打开会话再返回（`刷新于 19:50 · 11 ms`）仍保持；取消置顶并展开 A 恢复默认。
- **会话打开回归**：从分组行点开 `P0-04 同名目录 B` → 历史页显示事件 **22/1/1/0/20**、实时连接、P2-04a Composer 可见（未发送、未更改会话）；返回列表仍保留 B 已置顶 / A 收起。用于确认分组列表未破坏 P2-04a 的打开/返回链路；不替代 P2 回归。

**未做 / 不宣称（P1-03/04/05 完整仍未通过；P1 框仍 `[ ]`）**：`workspace/follow` 官方项目树、项目/工作区创建、项目搜索、项目重命名/删除/排序、最近/归档项目、底部连接详情和设置入口（P1-03 其余）；`session/create` 新建与回读 cwd、重命名、归档/恢复、删除确认、仅按真实能力启用菜单、长按菜单、待处理/未读、稳定键懒加载与分页、远端搜索/旧响应令牌（P1-04 其余；本轮全量加载 22 行，未分页/懒加载）；A/B 快切 20 次、360/720/1024/1280vp、旋转/折叠/深色/大字体、草稿/阅读锚点、后台任务保持（P1-05 其余；本轮仅 440×744 深色手机窗口、单次打开/返回与刷新，未做压力/多窗口/大字体）。**不要将本 README 当作 P1-03/04/05 通过。**

## 2. 构建、设备与三次被废弃的中间构建（诚实披露）

- 最终 HAP：`app/entry/build/default/outputs/default/entry-default-unsigned.hap`，sha256 **`c3f2a3c4ea29e9823082ea486764daef2ca5f1b6fad92c287928dc57372e0d56`**，**3,149,022 B**，mtime **2026-12-18 19:49:11.701 +08**；`build.txt` = `BUILD SUCCESSFUL in 6 s 086 ms`；ArkTS 告警均为既有（PairingApi、MarkdownView、ConversationView、旧 NativeWorkspacePage animateTo 行、Index），无本切片新增告警。本机 HAP 即此文件，之后未再构建。
- 设备：`dsh_remote_api26`（`127.0.0.1:5555`）`bm dump` updateTime **`1797594556064` = 19:49:16.064 +08**（HAP mtime 后 4.363 s）；`aa dump -l` Mission #124 `com.asmh1989.dshremote…EntryAbility` state `#FOREGROUND`；焦点窗口 124。`hap-facts.txt` / `device-facts.txt` 可复核。
- 单测：`node --test tests/unit/*.test.ts` → **115 pass / 0 fail**（旧 102 + 新 `session-browser.test.ts` **13**；`unit-tests.txt`）。未重跑 build 于 red 阶段前的说明见 §7。
- **中间构建披露（三个被废弃的候选 HAP；保留证据全部来自最终 `c3f2a3c4…`）**：
  1. **`7e78d8b9…`** / 3,147,592 B / 19:39:31.072 / build 8 s 419，安装 updateTime 19:39:38.395。设备实测搜索 `P0-05`：顶部 `匹配 2 / 22` 正确，但项目组仍显示旧 `匹配 20 个会话` 与全部 20 行——**ArkUI `ForEach` 只按 key 比较，cwd 组 key 不变时子项未刷新**。修复为 `projectRenderKey(group)`（见 §3），中间构建截图/dump 删除。
  2. **`d71661ea…`** / 3,148,809 B / 19:40:35.651 / build 8 s 403，安装 updateTime 19:40:38.026。lead 自审（red 独立复核亦同时发现）**同名判定 bug**：`nameCounts` 按会话条数而非 distinct cwd 项目组计数，单一项目多会话会被误标「同名」；当前 Host 为 A/B 两个同名项目（20+2 会话）所以界面显示碰巧正确，但逻辑错误、原 11 测未覆盖。修复：按 distinct cwd group 计数，新增「单项目多会话不标同名 / 同名按 distinct cwd 组计数」测试（共 12 测）；随后由候选 `4b2f451c…` 替换（12 测；该候选曾重采 12 图/11 dump）；该中间构建证据删除、不保留。
  3. **`4b2f451c…`** / 3,148,987 B / 19:46:38.875 / build 5 s 998，安装 updateTime 19:46:43.373。red 独立复核发现两项：测试 fixture 硬编码真实用户目录路径（hygiene，建议修）与 `sessionMatchesQuery` 只匹配原始 `title`、不匹配界面兜底标题（低项）。lead 一并修复：测试 fixture 改合成 `C:\fixtures\...`；搜索改用 `sessionTitleOf(item)`（`新会话` / `（无标题）` 可搜），新增 1 测（共 13）；重建最终 `c3f2a3c4…`，全部 13 图 + 12 dump 重采；该中间构建证据删除、不保留。
  - 三次候选构建期间均未向 Host 发送 prompt/cancel/create/rename/archive/pin RPC；Host 会话历史未变。最终 HAP 的 `final-*`、`ui-*` 均在 19:49–19:50 重采。

## 3. 源码改动（已提交：feat `7e271b5` + fix `8d0896e`；相对 `9eb92e4`）

| 文件 | 改动 |
|---|---|
| `app/entry/src/main/ets/core/sessions/session-browser.ts`（新增，346 行） | 纯 TS：`SessionStatusFilter`/`SessionBrowserGroup`/`SessionBrowserView`；`projectKeyOf`（cwd 归一/空→`__no_project__`）、`projectNameOf`（末段目录）、`sessionDisplayPath`（`%TEMP%` 缩写）、`sessionTitleOf`（标题/新会话/无标题）；`normalizeSessionQuery`、`sessionMatchesQuery`（title / cwd / 缩写路径 / sessionId）、`sessionMatchesStatus`、`buildSessionBrowser`（按 cwd 分组、全部会话计算同名、过滤/搜索、组内/组间排序、置顶优先、无项目最后、collapsed/pinned 标记、matched/running/blank 计数、no-match/empty 语义）、`toggleKey`（不可变切换）、`normalizeStatusFilter`/`sessionStatusFilterLabel`。无 RPC/凭据/持久化。 |
| `app/entry/src/main/ets/workspace/NativeWorkspacePage.ets`（+332/−61） | 导入新模块；`@State sessionQuery/sessionFilter/collapsedProjects/pinnedProjects`；`sessionBrowser/onSessionQueryChange/setSessionFilter/clearSessionFilters/toggleProjectCollapsed/toggleProjectPinned/activeFilterLabel/projectRenderKey`；重写 `SessionsScreen`（搜索框+清除、3 个 44vp 筛选 chip、范围说明、加载/失败/空/无匹配状态、项目分组卡、同名+路径、44vp 置顶/收起按钮、会话卡、底部范围/缺口说明）并新增 `SessionFilterChip` builder。未改发送/停止/草稿/历史/键盘行为；未改 `EntryAbility.ets`、`ConversationView.ets`、`composer.ts`。 |
| `tests/unit/session-browser.test.ts`（新增，347 行 / 13 测） | 分组/排序/同名与路径、标题/cwd/缩写路径/sessionId 搜索、running/blank/all 与组计数、组合 query+filter、no-match 与 empty 区别、collapsed 不隐藏计数、置顶排序、不可变输入/稳定 key/确定性、标题兜底、无项目组合并；**同名按 distinct cwd 组计数（非 session 条数）**：单项目多会话不标同名、两同名项目无论会话数都标同名。；本地搜索纳入 `sessionTitleOf` 兜底标题（`新会话` / `（无标题）`）；测试 fixture 用合成 `C:\fixtures\...`（无真实用户目录）。 |

未新增依赖、未改 Host/dsh-Go 源码、未引入 WebView/新凭据；未调用 `session/search`、`session/create`、`workspace/*` 或任何写 RPC。`ForEach` 修复见 §2；`ForEach` key 含视图修订，不是可直接复用的纯稳定项目键（后续 P1-04 懒加载需改用 `LazyForEach`/`@Observed` 数据源）。`session-browser.ts` 中 `projectKeyOf('C:\\') → 'c:'` 等边缘行为由单测固定；POSIX `/` 项目名保留 `/`。

## 4. 设备证据（最终 HAP `c3f2a3c4…`；模拟器 440×744vp，深色；真实 Host `http://2.0.1.2:3092`、22 个夹具会话）

| 证据（本目录） | 关键事实 |
|---|---|
| `final-01-grouped-initial.jpeg`、`ui-01-initial.txt` | 初始列表：`共 22 个会话 · 2 个项目`；A 组 `%TEMP%\dsh-p0-test\native-p04\a\same-name` 共 20 / 空对话 8；B 组 `…\b\same-name` 共 2 / 空对话 1；两组均显示 `同名 · 按路径区分`；刷新 `12-18 19:49 · 70 ms`；无 `running`（0）。 |
| `final-02-search-keyboard.jpeg`、`final-02b-search-p0-05.jpeg`、`ui-02-search-p0-05.txt` | 搜索 `P0-05`（`TextInput` 值在 dump 中）；键盘弹起时输入/计数可见（`final-02`）；收起键盘后 `final-02b`：`匹配 2 / 22 · 1 个项目`，A 组 `匹配 2 个会话`，只显示 `P0-05 实时流会话`、`P0-05 参考流会话`；同名标记仍保留（因为同名从全部会话计算）；状态行 `状态筛选：全部 · 匹配中运行中 0 · 空对话 0 · 仅当前列表`。 |
| `final-02c-search-fallback-label.jpeg`、`ui-02c-search-fallback-label.txt` | 搜索界面兜底标题 `新会话`（`uitest` 注入中文）：`匹配 8 / 22 · 2 个项目`；A `匹配 7 个会话 · 空对话 7`，B `匹配 1 个会话 · 空对话 1`；可见行为 `新会话` + `空对话`（另一个 blank 夹具标题为 `P0-04 空对话（未发消息）`，不属于 `新会话`）；`（无标题）` 仅单测。 |
| `final-03-no-match.jpeg`、`ui-03-no-match.txt` | `zzz-no-such`：`没有匹配的会话`；正文说明没有符合查询的会话、仅作用于当前已加载的 22 个会话；说明不会请求远端搜索/不搜消息正文；按钮 `清除搜索与筛选`；输入框保留查询。 |
| `final-04-filter-blank.jpeg`、`ui-04-filter-blank.txt` | `空对话` chip 选中：`匹配 9 / 22 · 2 个项目`；`状态筛选：空对话 · 匹配中运行中 0 · 空对话 9 · 仅当前列表`；A `匹配 8 个会话 · 空对话 8`，B `匹配 1 个会话 · 空对话 1`；可见行均带 `空对话` 标签且标题为 `新会话`。 |
| `final-05-filter-running-empty.jpeg`、`ui-05-filter-running.txt` | `运行中` chip 选中（Host 22 会话 running=0）：`没有匹配的会话`；正文 `当前状态筛选“运行中”下没有会话；筛选仅作用于当前已加载的 22 个会话。`；提供清除按钮。**未验证 running>0 行/标签**。 |
| `final-06-collapsed-a.jpeg`、`ui-06-collapsed-a.txt` | 清除筛选后收起 A：A 只剩项目头（`展开`，共 20 / 空对话 8），B 展开并显示 2 行（`新会话`、`P0-04 同名目录 B`）；总计数仍 `共 22 个会话 · 2 个项目`；路径 a/b 区分可见。 |
| `final-07-pinned-b.jpeg`、`ui-07-pinned-b.txt` | 置顶 B：B 升至第一位，按钮 `已置顶`、项目头 `共 2 个会话 · 空对话 1 · 已置顶`；A 仍在第二位且保持收起（`展开`）；总计数 22/2 不变。 |
| `final-08-refresh-keeps-prefs.jpeg`、`ui-08-refresh-keeps-prefs.txt` | 点顶部刷新后：`刷新于 12-18 19:50 · 23 ms`；B 仍第一且 `已置顶`，A 仍收起（`展开`）；证明本机偏好跨 `session/list` 重载保留。 |
| `final-09-open-history-from-group.jpeg`、`ui-09-open-history.txt` | 从置顶 B 组点 `P0-04 同名目录 B` 行 → 历史页：标题 `P0-04 同名目录 B`、cwd `%TEMP%\…\b\same-name`、`事件 22 · 用户 1 · 助手 1 · 工具 0 · 隐藏 20`、`实时连接`、`实时流 · 可发送`、Composer 输入条与发送按钮可见。**未发送任何消息**。 |
| `final-10-back-list-keeps-state.jpeg`、`ui-10-back-list.txt` | 点 `‹ 返回会话列表` → 列表 `刷新于 12-18 19:50 · 11 ms`；B 仍 `已置顶` 第一且展开，A 仍收起；状态保持。 |
| `final-11-restored-default.jpeg`、`ui-11-restored-default.txt` | 取消置顶并展开 A 后恢复默认：`共 22 个会话 · 2 个项目`；A（a 路径）第一展开，B（b 路径）在后展开；无 `已置顶`/折叠残留。设备最终停在该默认分组列表。 |
| `host-list-snapshot.json`（`tools/native-p05/reference.mjs --list` 只读输出） | 22 个会话、2 个不同 cwd、blank=9、running=0；两 cwd 分别为 `…\native-p04\a\same-name`（20）与 `…\native-p04\b\same-name`（2）；全部为 P0-04/P0-05/P2-04 夹具，无新建会话。**snapshot 为脱敏副本：22 个 `cwd` 前缀已替换为 `%TEMP%`（不含本机用户名/用户目录）；带本机路径的原始 `--list` 输出不保留、未入库。** |
| `runtime-readback.txt`（`runtime-readback.mjs`，只读解码同一 Host JSONL） | 仍 **162 events / 18 human / 15 assistant / hidden 123**，seq 0..161 连续，59 frames/163 行；`human user/message` 与 `turn/end` 与 P2-04a 收口一致；离线草稿不在 JSONL。与 P2-04a 快照一致，证明本切片只有 list 读/UI 操作，无 Host 写入。 |

`ui-evidence-summary.txt` 是 12 份 UI dump 的关键行摘录（完整 dump 同目录 `ui-*.txt`）；`final-02` 含系统软键盘（`uitest` 注入 ASCII `P0-05`），`final-02b`/`final-02c` 与其余图为收起键盘后；`final-02c` 的 `新会话` 为 `uitest uiInput text` 直接注入中文（非输入法候选）。截图均为 1320×2232 JPEG（hdc `snapshot_display`），窗口 440×744vp @3x。

## 5. 限制 / 未测（必须保留；P1-03/04/05 完整未通过）

1. **范围**：本切片只做列表工作台（cwd 分组降级 + 本机搜索/筛选 + 展开/置顶本机偏好 + 列表状态）；**不是** P1-03/04/05 完整项。`workspace/follow` 未接（无官方项目列表/选中/归档/项目置顶）；不会识别“同一 Host workspace 含多个 cwd”或“同 cwd 不同 workspace”；归档/置顶会话（workspace/follow 的 pinnedSessionIds/archivedSessionIds）不可见/未应用；cwd 为空才归无项目组，未验证 cwd 缺失/异常路径。
2. **写操作缺口**：无 `session/create`（新建/按项目创建后回读 cwd 未做）、重命名、归档/恢复、删除确认、长按菜单；无“仅据真实能力启用”菜单逻辑；所有列表卡片点击仍为打开历史。
3. **搜索/状态缺口**：只搜已加载的 `session/list` 结果（22 条全量一次读入），不搜消息正文/全库；未调用 `session/search`；**无分页/懒加载**（未实现稳定键懒加载、游标翻页）；**无待处理/未读**（SessionSummary 无字段）；`运行中` 筛选仅有 0 条空态实测，未抓 running>0 行；`空对话` 基于 `blank` 字段，未验证“有空标题但 blank=true”等组合；无远端搜索异步响应，`listToken` 仍只保护 `session/list` 重载（既有逻辑）；未测并发刷新与快速输入竞态。 搜索标题当前匹配 `sessionTitleOf`（含 `新会话`/`（无标题）` 兜底）；`新会话` 已设备实测（8/22），`（无标题）` 仅单测。
4. **状态覆盖**：加载/列表失败/空列表/无匹配/清除/刷新有实现，其中设备只实证无匹配（文本与筛选各一）、清除、刷新；真实空列表、RPC 失败/断网、401/403/拒绝访问、超时未在本切片设备注入（复用既有 listError/auth 路径，未改）；`暂无会话` 卡片保留但未重测；无 `session/list` 返回形状异常的新造例。
5. **偏好与保留**：展开/置顶/查询/筛选都在页面 `@State`，仅本次运行；**未持久化到磁盘、重启清空未单独截图**；实测刷新与“打开历史再返回”保留置顶+收起；未单独实测“带搜索/筛选时刷新或打开返回仍保留”（代码未重置，但未截图，不写成已测）。搜索框在键盘弹起时列表只露出顶部（`final-02`），可收起键盘查看结果；未做输入法中文候选/composition（搜索用 `uitest uiInput text` 直接注入 `P0-05`、`新会话`、`zzz-no-such`，不走中文输入法候选）、未测超长查询/粘贴、无防抖（本地同步）。
6. **视图/可访问性**：仅 440×744vp 深色手机窗口；未测 360/460/600–839/940/1024/1200/1280vp、宽折叠、三栏、旋转、系统/应用大字体、浅色、TalkBack/焦点顺序；44vp 按钮/48vp 输入/清除为设计值，dump 可见但未仪器测触区/对比度；项目组 key 采用视图修订签名（为正确刷新），不是纯稳定键；长列表滚动位置/回顶未测。
7. **数据与隐私**：`host-list-snapshot.json` 为**脱敏副本**（22 个 `cwd` 均以 `%TEMP%\dsh-p0-test\native-p04\{a,b}\same-name` 展示；原始 `--list` 输出不保留），与截图保留夹具标题、完整/截断 session UUID、`%TEMP%` 缩写路径、`http://2.0.1.2:3092` origin；无 owner URL/token/cookie/pairing code/完整 deviceId/本机用户目录（缩写只对位于用户 Temp 目录的 cwd 生效；其他 cwd 会原样显示，未造例）。证据未运行真实凭据扫描以外的新 secret 源；red 请按全仓口径独立复扫。 单测 fixture 使用合成 `C:\fixtures\...` 路径（不含真实用户名/用户目录）；red 全仓扫描确认旧真实路径字样已移除。

## 6. 证据卫生与清单

- 作者文本/脚本/证据（README、build、device/hap facts、host snapshot、runtime 脚本/输出、unit-tests、ui-evidence-summary、leak-scan 等）+ 12 份 `ui-*.txt` dump + 13 张 `final-*.jpeg` 截图 + **`red-audit/` 16 个独立复核文件** → 见 `manifest.txt`（收口 **52 entries = 36 作者 + 16 red-audit**；不含自身；red 产物原样纳入未改）。
- **host-list-snapshot.json 为脱敏副本**：`reference.mjs --list` 原始输出里 22 个 `cwd` 带本机用户目录；已把 22 个 `cwd` 前缀全部替换为 `%TEMP%`（无用户名/用户目录），**带本机路径的原始 `--list` 输出不保留、未入库**；本目录文本经作者扫描 0 新高。作者 `leak-scan.cjs` 已增设 JSON 转义 user-path 掩码（`C:\\Users\\...` 形式），red 仍按全仓口径独立复扫。
- 作者 `leak-scan.cjs`（不加载真实凭据；全仓 red 请另行加载）：扫描本目录文本 + 本次改动 docs/sources（`docs/native-capabilities.md`、`docs/native-workspace.md`、`artifacts/native/P2-04/README.md`、`session-browser.ts`、`NativeWorkspacePage.ets`、`session-browser.test.ts`）；`docs/native-acceptance.md` 有既有 P0 baseline 行不在作者扫描范围。结果见 `leak-scan.txt`；期望 0 新高风险，既有 P0-06 基线 1。 作者终版：27 文本 / 0 新高风险 / 既有 P0-06 基线 1（作者 scope 排除 red-audit）。**red 全仓终扫**：1,221 文本 / 407 已知运行时值 / 0 命中、high-risk 0（baseline 0/new 0）、新增 user-path 0、13 图字节 secret/path 0/0、`pass:true`（以 `red-audit/leak-audit.txt` 为准）。
- 13 张最终 HAP 截图逐张人工审阅：仅夹具标题/路径、截断 session UUID、测试查询串、种子 `%TEMP%` cwd、`2.0.1.2:3092`；无凭据/完整 deviceId/本机用户路径。三次中间构建 `7e78d8b9…`、`d71661ea…`、`4b2f451c…` 的截图/dump 已删除、不保留（见 §2）。
- P2-04a 的 README 顶部已追加「P1-03a 起设备已换装 `c3f2a3c4…`」说明；P2-04a 的 10 图/17 dump/runtime/red-audit 未改，`manifest.txt`/`leak-scan.txt` 仅因该说明重算。P2-01 封存与 manifest 不变。 收口复核：P2-04 manifest 48/48、P2-01 manifest 66/66 仍成立。

## 7. red 独立复核与收口

- **red-verifier（2026-12-18 20:02，只读）结论：通过（有保留，仅切片）；无未决 must-fix。** 对象 HEAD `2ac0897`（feat `7e271b5` + fix `8d0896e` + docs `5b54634`/`84f53be`/`2ac0897`）、最终 HAP `c3f2a3c4…`/3,149,022 B/19:49:11.701、设备 updateTime `1797594556064`=19:49:16.064、Mission #124 FOREGROUND。独立产物 [`red-audit/review.md`](red-audit/review.md) + 同目录 15 个脚本/输出（共 16 文件）；验收回填 [`docs/native-acceptance.md` §4J.6/§4J.7](../../docs/native-acceptance.md)。
- **复核期 must-fix 全部关闭**：① 同名计数按 session 条数→`rawGroups` distinct cwd 组（`8d0896e`；单项目多会话 false、两同名 cwd 组 true；当前 A/B 同名显示此前只是碰巧正确）；② 测试 fixture 真实用户目录→合成 `C:\fixtures\...`（`8d0896e`）；③ `host-list-snapshot.json` 22 个 raw cwd 含用户路径→前缀脱敏为 `%TEMP%`（`2ac0897`；red 全仓重扫 **new user-path 22 → 0 / pass:true**；原始 `--list` 不保留）。
- **低项/保留**：兜底标题搜索已改用 `sessionTitleOf`，新增 `final-02c`/`ui-02c`（`新会话` → 8/22，A7/B1；`（无标题）` 仅单测）；README 中间构建时序/重复 bullet/§3/§7 已修；workspace 归因已修；red 低项 L1–L4 与保留披露见 §4J.6（`projectRenderKey` 是当前“单次整体重载 + listVersion++”不变量下的视图修订键，非纯稳定键；未来实时/懒加载需扩键/换数据源；未测项见 §5/§4J.4）。
- **red 独立关键数字**：单测 115/115（旧 102 + 新 13）；`session-browser.ts` 346 行 / test 347 行；13 图逐张 + 12 dump 逐项一致（全部 19:49–19:50 最终 HAP）；runtime 19:54:05 只读仍 **162/18/15/0/123**、seq0..161、18 rpcId distinct/count=1、离线草稿 0；fresh `session/list` 22 会话/2 cwd/9 blank/0 running；P1 manifest 复核时 interim 36/36 → 收口 52/52；P2-04 48/48；P2-01 66/66；red 全仓泄漏 1,221/407/0 命中、新 user-path 0；未重跑 build、未直接回读设备安装包字节（仅声明，见 §4J.6）。
- **收口**：仅作者 docs/README/leak-scan/manifest 同步（无代码/HAP/设备变更）；`red-audit/` 16 文件原样纳入收口 manifest（`manifest.txt` 52 entries；red 文件按工作树字节，CRLF/LF 口径同 P2-04a）；P1 三框 `[ ]`、P2 六框 `[ ]`、**P1-03/04/05 完整仍未通过**、P0/P1-01/P1-02/P2-01/02/03/P2-04a 历史未改。
## 8. 复现与索引

- 单测：`node --test tests/unit/*.test.ts`；构建：`. .\scripts\env\activate.ps1; .\scripts\env\Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned`。
- 设备：`hdc -t 127.0.0.1:5555 install -r app\entry\build\default\outputs\default\entry-default-unsigned.hap` → `aa start -a EntryAbility -b com.asmh1989.dshremote`；UI dump：`Emulator -instance dsh_remote_api26 -uiLayout -i`；截图：`hdc shell snapshot_display -f …` + `hdc file recv`；点击：`Emulator -instance dsh_remote_api26 -click "x y"`。
- 关联：`docs/native-workspace.md` 插入进展（P1-03a/04a/05a）、`docs/native-capabilities.md` §11、`docs/native-acceptance.md` §4J（red 结论 §4J.6、收口 §4J.7）、[`red-audit/review.md`](red-audit/review.md)、`artifacts/native/P2-04/README.md`（P2-04a 封存 + 后续设备状态）。

> **后续状态（P1-04d，2026-12-18 21:08 +08；仅补充，不改本切片结论/历史证据）**：P1-03a 之后的新建（P1-04b）、重命名（P1-04c）、归档/恢复与 `workspace/follow` baseline（P1-04d，见 ../P1-04d/README.md）已依次接入；当前设备/本地 HAP 为 P1-04d `98d7a7ba…`/3,398,419 B/21:01:37.329；Host 仍 23 会话 / 2 项目（A 21/9、B 2/1 仅 Host 快照），P2-04a 主会话 162/18/15/0/123 未变；本切片 22 会话快照/13 图等为历史。P1-03/04/05 完整仍未通过、三框/P2 六框仍 `[ ]`；官方项目树/成员、待处理/未读、分页懒加载、删除确认仍未做。

> **后续状态（P1-03c，2026-12-18 21:38 +08；仅补充，不改本切片 19:49–19:50 证据/结论）**：P1-03c 在此之后接入了 Host 官方项目树/未分组会话/按项目 workspaceId 新建归属（见 [rtifacts/native/P1-03c/README.md](../P1-03c/README.md)）；本切片 cwd 分组现在仅在 workspace/follow 未 ready 或 items 为空时作为降级路径，P1-03a 的历史 cwd 偏好/搜索/筛选证据保持封存。当前设备/本地 HAP 为 P1-03c 737c3006…/3,439,366 B/21:29:28.857；Host 24 会话/2 项目（B 3、A 3、未分组 18）、archived []、pinned []（P1-03c 一次新建新增 session-814ba92c…，不可回滚；P1-04d 历史 23 会话快照仍为历史）。P1-03c 仍仅切片，P1-03/04/05 完整仍未通过、P1 三框/P2 六框仍 [ ]；项目 CRUD/排序/远端 pin/待处理未读/删除确认等仍未做。

> **后续状态（P1-03d，2026-12-18 22:05 +08；仅补充，不改本切片 19:49–19:50 证据/结论）**：P1-03d 在此之后加入 Host 项目管理（新建项目=`workspace/create` 注册 Host 已存在目录；点 Host 项目标题/路径 → 重命名 `workspace/rename` / 上移下移 `workspace/insertBefore` / 删除注册 `workspace/delete`；默认未筛选活跃树显示 0 会话 Host 项目组；每个动作 1 次显式 RPC + fresh `workspace/follow` 回读，不自动重试），见 [artifacts/native/P1-03d/README.md](../P1-03d/README.md)。本切片 cwd 分组仍是 `workspace/follow` 未 ready 或 items 为空时的降级路径，历史 cwd 偏好/搜索/筛选证据保持封存。当前设备/本地 HAP 为 P1-03d `cc36d5eef46cbcf509c2b0301302fc14e81ade429e078905f23c7bfafd2c3b18`/3,604,230 B/22:00:29.221；Host 仍 24 会话 / 2 项目（B 3、A 3、未分组 18），archived `[]`、pinned `[]`；P1-03d 只对新建空临时项目 alpha（`0e71a541…`）做了 create→rename→下移→上移→delete 注册（另一次 invalid-path create 被拒、状态不变），Host 24 行全程 byte-identical，最终恢复 B→A；历史证据/red-audit/历史结论与清单条目数保持封存（仅追加本注、重跑 leak-scan、刷新 manifest hash/生成时间，条目数不变）。
