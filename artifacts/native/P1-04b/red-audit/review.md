# P1-03b/04b 按项目 cwd 新建会话并回读 — red 独立复核

> 复核人：red-verifier（只读红队；不参与实现、不操作模拟器 UI、不发写 RPC、不重装、不停/启 Host、不改作者代码/证据/HAP）
> 复核时间：2026-12-18 20:13–20:27 +08（Asia/Shanghai）
> 对象：HEAD **`5ad1e4dd58ad70745fd42653b3fe61d18d5bd714`**（docs：`record P1 new-session slice evidence`）→ 父 **`d895311d8af697e792ca17d4bb5677a14f34f5b7`**（feat：`add cwd project new-session and readback`）→ 基线 **`19581040785c3178fdfc295252cc7fa27ff71231`**（P1-03a/04a/05a 收口）
> 最终 HAP：**`21bd2af263ef9bdbab9cc87b4ba98f903232079d4344c0e842a693f7b3f435fd`** / **3,192,926 B** / mtime **2026-12-18 20:08:26.540 +08**；`build.txt` `BUILD SUCCESSFUL in 8 s 976 ms`
> 设备（只读）：`dsh_remote_api26` / `127.0.0.1:5555`；`updateTime=1797595708834` = **20:08:28.834 +08**；Mission **#129** `#FOREGROUND`；`installTime=1797582584917` 不变
> 保留证据：**7 张**最终 HAP 截图（`final-01..07`）+ **7 份** UI dump（`ui-01..07`）；无被废弃中间构建

## 1. 结论

**建议状态：通过（有保留，仅切片）**；**本切片无 must-fix（0 未决）**。

「按项目 cwd 新建会话 + 一次 `session/create` + 回读 `session/list` 核对 `sessionId` + `cwd` 后才报成功」这一 **cwd 本机降级子切片** 的成功路径，有独立证据链支撑：122/122 单测、最终 HAP/设备事实、7 图/7 dump 逐张逐项、只读 Host 回读（before 22 → after 23，added 1 / changed existing 0 / removed 0）、新会话字段与 JSONL（2 帧/4 行/3 个隐藏初始化事件、无 title）、P2-04a 主会话 runtime 仍 162/18/15/0/123、`workspace.json` 未写（官方成员仍 3/2，新会话不是官方成员）、全仓泄漏/路径扫描通过、P1-03a/P2-04a 历史封存未改。源码审阅确认只有一次 POST、无自动重试、无其他写 RPC、无新依赖/凭据/WebView，`projectRenderKey` 已含 create 状态、创建中/错误/不确定时新建按钮 `isCreateBlocked` + `.enabled(false)` 双防连点。

**范围红线全部保留：这不是 P1-03/04/05 完整交付；P1-03/P1-04/P1-05 三框仍 `[ ]`、P1 完整未通过；P2 六框仍 `[ ]`；P0、P1-01/P1-02、P2-01/02/03、P2-04a 与 P1-03a/04a/05a 历史结论未改。** 仅接 `cwd` 本机降级，不接 `workspace/follow` 官方项目树/成员；重命名/归档/恢复/删除/长按菜单、待处理/未读、项目搜索、稳定键 lazy/分页、多视口等未做；错误/异常/缺 id/cwd mismatch/missing/回读失败/无项目 guard/连点仅代码+部分单测，**未设备注入**；只测 440vp 深色单栏成功路径。

**复核期间未发现 must-fix；低项 3 项（均不阻断，见 §7）**：① `device-facts.txt` 对 final-03..06 的 `~20:08:49/52/54/56` 粗略时间与 `ui-03..06` 实际 `Generated 20:09:11/17/26/32` 相差 22–36 s（截图/README/其他数字均正确）；② 回读失败时 `createPhase=uncertain` 状态保留但横幅位于 `else if (this.listLoaded)` 分支，列表失败置 `listLoaded=false` 后横幅/「回读会话列表」不显示，实际由列表错误卡的「重试（重新读取 session/list）」恢复（仍只读重试、不重发 create），README 该分支文案不准确；③ `parseSessionCreateValue` 仅校验非空字符串，纯空白 id 会被接受（真实 Host 不会返回；回读会判 missing，不构成成功绕过）。

## 2. 方法、只读边界与独立性

- **只读**：git / 哈希 / 源码与测试 / README 与 docs / 7 图逐张目视 / 7 dump 程序化逐项 / 独立纯逻辑驱动 / 独立只读 JSONL 解码 / 只读 `hdc list targets`、`bm dump -n`、`aa dump -l`、`date` / 只读 `tools/native-p05/reference.mjs --list` / 只读 `workspace.json` 与 JSONL 文件。
- **未做**：未操作 UI、未发 `session/create`/prompt/cancel 或任何写 RPC、未重装 HAP、未停/启 Host、未删除/清理新会话、未改作者代码/README/manifest/leak-scan/其它证据；**未重跑 build**（声明见 §8）；未 commit。
- **写域**：仅 `docs/native-acceptance.md` 与 `artifacts/native/P1-04b/red-audit/`。全部脚本/输出在本目录（§9）。
- `host-list-before.json`/`host-list-after.json` 是脱敏副本（cwd → `%TEMP%`）；red 只读 fresh `session/list` 的原始输出只留在 `%TEMP%` 做计数/字段比对，未入库、未打印 cwd；`workspace.json` 只读统计成员数与 sha，不打印 cwd。

## 3. 关键独立数字（全部现场复算）

| 项 | red 独立结果 | 证据 |
|---|---|---|
| 单测 | **122 pass / 0 fail**（旧 115 + 新 `session-create.test.ts` 7）；`session-create.ts` 89 行、test 87 行；`NativeWorkspacePage.ets` 3354 行（+272/−2） | `unit-tests-red.txt`、`hash-check.txt` |
| 最终 HAP | sha256 **`21bd2af2…3f435fd`**（全值见 hash-check）、**3,192,926 B**、mtime **20:08:26.540 +08**；build `8 s 976 ms`、33 tasks（17 executed / 16 up-to-date）；仅 1 个候选构建 | `hash-check.txt`、`hap-facts.txt`、`build.txt` |
| 设备（只读） | 仅 5555；`bm dump updateTime` **1797595708834 = 20:08:28.834 +08**；installTime 不变；`aa dump -l` Mission **#129** `#FOREGROUND`、AbilityRecord ID #215；`date` 20:17:54 CST | `host-device-check.txt`、`device-facts.txt` |
| 只读 Host `session/list`（fresh） | **23** 会话 / **2** cwd 组（按数量 **21 / 2**）/ **blank 10** / **running 0**；新会话存在：`title=null`、`blank=true`、`running=false`、`agentAvailable=true`、`updatedAt=1797595725027`；新 cwd == A 组 cwd；归一化 raw cwd 为 `%TEMP%` 后 **23/23 行与作者 after 完全相同** | `host-device-check.txt` |
| Host before/after | before 22（A 20 / B 2；blank 9；running 0）→ after 23（A 21 / B 2；blank 10；running 0）；**added 1 / changed existing 0 / removed 0**；added id `session-0eedc011-2f71-421d-880d-a47817f1bb04` | `evidence-check.txt`、`host-create-readback.json` |
| 新会话 JSONL（独立解码） | **2** zstd 帧 / **4** 行（1 header + **3 events**）/ seq **0..2** 连续；类型 `permission/preset`、`sandbox/mode`、`approval/policy` 各 1；`extractHistoryView` **events 3 / user 0 / assistant 0 / toolCalls 0 / toolResults 0 / hiddenEvents 3 / entries 0**；无 title 事件；header id 匹配、header cwd == fresh list 新会话 cwd（比较不打印）；file mtime 20:08:45.244 | `runtime-check.txt` |
| P2-04a 主会话（只读解码） | 59 frames / 163 行 / 162 events / seq 0..161 连续；**162/18/15/0/123**；human users 18、rpcIds 18 全 distinct/count=1；末两 human seq149（19 字）→152 completed、seq157（89 字）→161 aborted；离线草稿 humanHits=0/全文 no | `runtime-check.txt` |
| `workspace.json`（只读） | 1243 B；sha256 **`ae59e6da257da903ed61b6bf064c0ecadb626b7759807dfa8f0a3ed31dfb7517`**；mtime 2026-12-17T15:34:16.226Z（作者 .225 为舍入）；`global.workspaceIds` 2、`archivedSessionIds=[]`、`pinnedSessionIds=[]`；workspaces `same-name` 成员 **3 / 2**；**新会话不在官方成员中**（主会话也不在；官方成员仍仅 5 个） | `runtime-check.txt` |
| 7 图 / 7 dump | 7 JPEG 全部 **1320×2232**、sha/size 与 manifest 一致；7 dump 全 LF（0 CRLF）；`Generated` 精确为 20:08:36 / 20:08:48 / 20:09:11 / 20:09:17 / 20:09:26 / 20:09:32 / 20:09:40；逐张目视与逐行核对一致（§4） | `evidence-check.txt`、`hash-check.txt` |
| 清单/封存 | P1-04b 作者-only **28/28**（interim，未含 red-audit；28 exact HEAD blob、0 bad；`generatedAt 20:13:27`、commit 20:13:33）；P1-03a **52/52**（36 作者+16 red，52 exact、0 bad）；P2-04 **48/48**（43 exact+5 LF-normalized、0 bad）；P2-01 **66/66**（50+16、0 bad） | `hash-check.txt` |
| 历史封存 | 1958104..HEAD：P1-03a/P2-04 仅 README、leak-scan.txt、manifest 3 文件变化（README 只追加状态说明，manifest 仅 README/leak-scan 条目变化，其它 50/46 条 sha 不变）；P2-01 0 文件变化；§4I 与 9eb92e4 字节一致、§4J 与 1958104 字节一致；P2-04a/P1-03a 状态行不变；三框/P2 六框未勾 | `hash-check.txt` |
| 泄漏/路径（终扫） | 全仓 **1,261** 文本（P1-04b 36 / scope 55）/ **419** 已知运行时值 → **0 命中**；high-risk **0**（baseline 0/new 0）；**新增 user-path 0**；7 图字节 secret/path **0/0**；`pass:true`；详见 §6 | `leak-audit.txt/.json` |

> `parseSessionCreateValue` 原始列表 `title:null` 由既有 `parseSessionListValue` 转成 `''`，列表按 `sessionTitleOf` 显示「新会话」；Host title 保持 `null`。新会话的 3 个初始化事件被 `extractHistoryView` 全部归为 hidden（3 hidden / 0 user / 0 assistant / 0 entries），与 `ui-03` 和 README 一致。

## 4. 逐图 / 逐 dump 核对（最终 HAP 7 图 + 7 dump）

- **`final-01`/`ui-01`（创建前，Generated 20:08:36）**：22 行、`共 22 个会话 · 2 个项目`、A `共 20 · 空对话 8`、B `共 2 · 空对话 1`；A/B 均展开、无置顶；A 组头可见 **新建 / 置顶 / 收起**（新建 top 1110,left 699,162×132）；无新会话行、无成功横幅；`刷新于 12-18 20:08 · 47 ms`。**目视与 dump 一致。**
- **`final-02`/`ui-02`（点新建 → 回读成功，Generated 20:08:48）**：23 行、`共 23 个会话 · 2 个项目`、A `共 21 · 空对话 9`、B `共 2 · 空对话 1`；`刷新于 12-18 20:08 · 28 ms`；A 首行 `新会话` + `空对话`（无 `冷会话`）+ `更新 12-18 20:08` + `…session-0eedc011-2f71-421d-880d-a47817f1bb04`，第二行才是 `对话阅读器就绪`；成功横幅 `会话已新建` / `已新建并回读：新会话 · 项目 same-name · cwd %TEMP%\dsh-p0-test\native-p04\a\same-name（107 ms）`；按钮 `打开新会话`（top 1261,left 87,271×132）与 `关闭`（top 1261,left 382,163×132）；A 的新建按钮移到 top 1543；2 个新建按钮可见。**与 README/device-facts 的数字一致。**
- **`final-03`/`ui-03`（打开新会话历史，Generated 20:09:11）**：标题 `新会话`、cwd `%TEMP%\…\a\same-name`；`实时流 · 可发送`；`事件 3 · 用户 0 · 助手 0 · 工具 0 · 隐藏 3`、`第 1 页 · 35 ms`、`Session ID：session-0eedc011-2f71-421d-880d-a47817f1bb04`；`此会话还没有消息` + `只包含会话初始化事件（3 条），没有可显示的对话内容。`；Composer `TextArea [id:38]` + `发送` 可见；无消息、无发送/停止动作、无用户内容。**目视一致。**
- **`final-04`/`ui-04`（返回列表，Generated 20:09:17）**：23 行、23/2、A 21/9、B 2/1；新行仍 A 首；成功横幅仍是**原 107 ms 文本**；`刷新于 12-18 20:09 · 39 ms`；`打开新会话`/`关闭` 位置同 final-02。**与 ui-02 的差异仅 `Generated` 与 refresh 28→39ms（4 行）**，未改行数据。
- **`final-05`/`ui-05`（关闭横幅，Generated 20:09:26）**：23 行、23/2、A 21/9、B 2/1；新行仍 A 首；成功/错误/不确定横幅全部消失，`打开新会话`/`关闭` 不再出现；`新建`/`置顶`/`收起` 恢复；`刷新于 12-18 20:09 · 39 ms`。**目视一致。**
- **`final-06`/`ui-06`（顶栏刷新，Generated 20:09:32）**：23/2、A 21/9、B 2/1；新行仍 A 首；无横幅、无查询/筛选/置顶；`刷新于 12-18 20:09 · 32 ms`。**目视一致。**
- **`final-07`/`ui-07`（强停冷启动，Generated 20:09:40）**：23/2、A 21/9、B 2/1；新行仍 A 首；无横幅；`刷新于 12-18 20:09 · 27 ms`；设备停在默认列表（两组合并展开、无查询/筛选/置顶、键盘收起）；只读 hdc 确认 Mission #129 FOREGROUND。**目视一致。**
- 7 张图全部为 1320×2232 JPEG，无凭据、无本机用户目录（仅 `%TEMP%` 路径/夹具标题/截断 session UUID/`2.0.1.2:3092`）；`ui-03` 显示完整 session UUID（夹具、非凭据，README 已披露）；无旧中间构建/被删截图。

## 5. 源码 / 契约审计（最终 HEAD）

- **纯逻辑 `session-create.ts`（89 行）**：仅 `import type { SessionSummary }`；无 RPC/网络/凭据/存储/定时器。
  - `buildSessionCreateArgs(cwd)` 精确返回 `{request:{cwd}}`（无 workspaceId、无 sessionId、无幂等键、无 agentPreset），每次新对象；red `logic-check` 独立验证形状/键集/可变更隔离。
  - `parseSessionCreateValue` 严格拒绝 null/undefined/数组/空串/缺 id/非字符串，不发明 id；接受额外字段、可选 `agentPreset` 非字符串归一 `''`；仅非空长度检查（空白 id 边缘，见 §7 L3，不构成成功绕过）。
  - `findSessionById` 首个匹配；`classifyCreateReadback` **仅 `sessionId` 存在且 `item.cwd === expectedCwd` 才 `verified`**，否则 `cwd-mismatch`/`missing`；大小写/尾斜杠不同也保守判 mismatch（不会假成功）；重复 id 时首行优先（不会跳行错误验证）。
  - `shortSessionId` 仅提示截断（18 字符 + `…`），不作稳定键；red 边界测过。
- **页面新增流程（`NativeWorkspacePage.ets`，+272/−2，3354 行）**：
  - `newSessionInGroup`：入口 `isCreateBlocked()` 返回；`group.isNoProject || cwd.length===0` 直接 `error` 并 return（**不 POST**）；设 `creating` + `createBusy=true` + target/sid 清空 → **唯一一次** `sdk.call('session/create', buildSessionCreateArgs(group.cwd), 15000).then(...)`；`outcome.ok=false` → `error`、不重试；`parseSessionCreateValue` null → `uncertain`、不重试；有效响应才写 `pendingCreateId/Cwd/Name/Key`，清空本机 query/filter、展开目标组、`loadSessions()`；`.catch` → `uncertain`、不重试。**页面完整 `sdk.call` 集合 = `session/create` + 既有 `session/prompt`/`session/cancel`（3 个）；无其他写 RPC/workspace 写/rename/archive/delete/search 调用。**
  - `loadSessions`：成功时 `this.sessions = parsed.items` → `listLoaded=true` → `listVersion+=1` → `finishCreateReadback(parsed.items)`；失败/非法响应/异常三路均调用 `failCreateReadback`（pending 保留）；`listToken` 丢弃过期列表响应。
  - `finishCreateReadback`：有 pending 时用 `classifyCreateReadback(items, sid, cwd)`（cwd=请求时保存的原始 `group.cwd`，非归一/非 `%TEMP%`）；**仅 `verified && item!==null` 置 `success`/`createdSessionId`/`createdTitle`/`createdCwd`**；`cwd-mismatch` → `error` + 请求/实际路径（均 `sessionDisplayPath` 缩写）；`missing` → `error`；无 pending 时，仅把 `error`/`uncertain` 清回 `idle` 并清消息；**任何分支都不调用 create**。
  - `retryCreateReadback`：仅设提示后 `loadSessions()`；`dismissCreateNotice`：仅 `success` 清 `idle/message`；`openCreatedSession`：`findSessionById(this.sessions, createdSessionId)` 找不到则提示，找到才 `openHistory(item)`。均无写 RPC。
  - **防连点**：`isCreateBlocked = createBusy || error || uncertain`；方法入口 guard；新建按钮 `.enabled(!isCreateBlocked())` + `.opacity(0.45)`；`createBusy` 从 POST 前到回读结束一直 true（error/uncertain 时 false 但 phase 仍 block）；成功后可开始下一次（旧 pending 已清、无并发）；无自动重试/无 setTimeout 循环。
  - **`projectRenderKey`**：在 P1-03a 键基础上追加 `${createBusy ? 'b' : 'i'}|${createTargetKey}|${createPhase}`；外层 `ForEach` 用该键 → 点击新建后目标组按钮文案 `新建中`、所有组按钮 disabled/透明度、状态变化都会重建组子树；`ui-02` 新行与 A 组计数 20→21、B 不变、`ui-04..07` 刷新/返回/冷启动后新行仍在首，证明列表内容与组键同步正确。横幅在 `ForEach` 之外由 `@State` 直接驱动；`ui-02/04` 横幅、`ui-05..07` 消失与 `createPhase` 一致。
  - **成功横幅/按钮**：`会话已新建` + `已新建并回读：${createdTitle} · 项目 ${name} · cwd ${sessionDisplayPath(createdCwd)}（${Date.now()-createStartedAt} ms）`；`打开新会话`/`关闭`/`回读会话列表` 均 `height(44)` + `accessibilityText`；`新建` `height(44).width(54)` + disabled opacity + `新建中` + `accessibilityText`；无项目组不渲染新建按钮；底部说明更新为 cwd 新建 + 不自动重试 + 其余未做。
  - **不碰既有功能**：feat 仅 3 个源码/测试文件（`session-create.ts` 新、`session-create.test.ts` 新、`NativeWorkspacePage.ets`）；composer/EntryAbility/ConversationView/composer.test 自 1958104 零改动；页面 diff hunk 只在 imports、状态、loadSessions 回调、workbench 方法、create 横幅、新建按钮、底部说明（旧行 85/89/185/668/677/684/693/747/2134/2180/2295），未碰 Composer/发送/停止/草稿/历史/键盘主体。无新依赖、无 WebView、无凭据、无 AppStorage/File/持久化（create 状态仅 `@State`/private 字段）。
  - 设置依赖：`pendingCreateKey`、`createTargetName` 等字段有赋值但未参与渲染/逻辑（无害死字段），不构成缺陷。
- **文档一致性**：README §0–§4、§6 与 §4K.1–§4K.4、capabilities §12、workspace note 与独立数字一致（122/122、89/87 行、+272/−2/3354 行、22→23、A 20→21/9、B 2/1、blank 9→10、107ms、28/39/32/27ms、历史 3/0/0/0/3、runtime 162/18/15/0/123、workspace 3/2 未变、1 个候选构建）；P1-03a/P2-04 的历史 README 只追加后续状态、未改其结论；未发现过度宣称或把未测写成已测。**低项见 §7。**

## 6. 证据卫生 / 泄漏 / 历史封存

- **最终全仓泄漏/路径扫描**（见 `leak-audit.txt/.json`；含 `docs/native-acceptance.md` 与 red-audit、P1-04b 全部证据、7 图字节）：全仓 **1,261** 文本（P1-04b 36 / scope 55），已知运行时值加载（本次 419 个 owner-token/credential/cookie-fingerprint/deviceId/匿名 id/临时 cookie 等，值不打印）→ **0 命中**；high-risk **0**（baseline 0/new 0）；**新增 user-path 0**（既有 baseline 仅 acceptance 21 + capabilities 1 处旧披露）；7 张截图字节 secret/path **0/0**；全仓文本与 P1-04b scope 扫描通过；`pass:true`。`host-list-before/after.json` 22/23 行均 `sanitized:true`、cwd 全部 `%TEMP%`、无本机用户路径；raw `--list` 只在 `%TEMP%`、未入库；`host-readback.txt`/`runtime-readback.txt` 不打印 cwd/凭据；red 输出亦未引入用户路径。
- **作者泄漏扫描**：`artifacts/native/P1-04b/leak-scan.txt` 作者范围（排除 red-audit）**26 文本 / 0 新高 / 既有 P0-06 baseline 1**（作者扫描不含真实运行时凭据，red 按全仓口径独立复扫）；red 全仓结果为准。作者扫描范围为作者证据+改动 docs/sources，**不包含 red-audit**（与 P1-03a 同口径）。
- **清单/封存**：P1-04b 当前为 **interim 作者-only 28/28**（README 明示 `red-audit files: 0 (pending)`；manifest 不含 manifest 自身、未含 red-audit）；red 完成后本目录 **16 个 red 文件**，收口应重生成 **28+16=44 entries**（以实际为准）并更新 preamble/README/§4K.7。P1-03a **52/52** 与 P2-04 **48/48** 均成立；P1-03a 16 red 文件、P2-04 12 red 文件原样（52/52 全部 exact HEAD blob；P2-04 43 exact+5 CRLF→LF 等价）；P2-01 **66/66**（50 exact+16 等价）未动。
- **历史封存**：1958104..HEAD 中 P1-03a/P2-04 仅 `README.md`、`leak-scan.txt`、`manifest.txt` 变化；P1-03a 除 README/leak-scan 外其余 50 条 manifest 条目 sha 不变、P2-04 其余 46 条不变；10 图/17 dump/13 图/12 dump/runtime/red-audit 全未改；P1-03a red 独立结论仍「通过（有保留，仅切片）」；P2-04a 受审 HAP 2421d8b5…、22 会话时点证据与 162/18/15/0/123 结论不变；§4I/§4J 块与历史状态行字节一致；P2-01 无改动。
- **框/历史**：P1-03/P1-04/P1-05 三框仍 `[ ]`，P2 六框仍 `[ ]`；P0/P1-01/P1-02/P2-01/02/03/P2-04a/P1-03a 历史结论未改；P1 完整仍未通过。新会话保留导致 Host 当前 23 会话/blank 10（A 21/9、B 2/1）；无删除接口未清理；P1-03a/P2-04a 的 22 会话快照是历史封存、不重写。
- **声明**：red **未重跑 build**；本地 HAP sha/size/mtime 与 build.txt/hap-facts/最终证据一致；未直接回读设备安装包字节（仅只读 `bm dump` updateTime + Mission + 本地 HAP + 时序）；未操作 UI/Host/安装/写 RPC；未改作者证据。

## 7. Must-fix / 低项 / 保留（最终状态）

### Must-fix
**最终 HEAD：无（0 未决）。** 本切片未发现需要阻断的 must-fix；复核期间未对作者代码/证据提出必须修复项。

### 低项 / 观察（非阻断；建议收口时修或明示）
- **L1（证据时序文字）**：`artifacts/native/P1-04b/device-facts.txt` 的 Timeline 把 `final-03..06` 标为 `~20:08:49/52/54/56`，实际 `ui-03..06` 的 `Generated` 为 `20:09:11/17/26/32`（相差 22–36 s；截图顶部为 08:09，README 的 refresh 值 28/39/32/27 ms 与 dump 一致）；`final-01/02` 与 `final-07` 仅约 1–3 s 差。`~` 表示近似，但建议在收口时改成实际 dump 时间（或明确写“约/非精确”）；只改 `device-facts.txt` 会影响 P1-04b manifest/leak-scan，不影响 HAP/代码/受审结论。
- **L2（回读失败 UI/文案）**：`failCreateReadback` 在列表回读失败时保留 `pendingCreateId` 并置 `uncertain`，但 create 横幅（含 `回读会话列表` 按钮）位于 `else if (this.listLoaded)` 分支；失败时 `listLoaded=false`，横幅不显示，实际显示列表错误卡 `重试（重新读取 session/list）`（调用 `loadSessions`，pending 保留，成功回读后正确分类，**不会自动重发 create**）。README §1 规则 4/§6 与 §4K.4 的「uncertain 横幅 + 回读会话列表」对该子情形措辞不准确；建议改文案（说明列表失败时用列表错误卡重试）或把横幅移到列表错误卡之外。仅代码/未设备注入，不影响成功路径与安全边界。
- **L3（纯函数边缘）**：`parseSessionCreateValue` 只检查 `sessionId` 为非空字符串；纯空白 id 会被接受（真实 Host 不会返回；`classifyCreateReadback` 会判 missing，不能变成成功）。可在后续收紧 trim；不阻断。
- **L4（收口待办，非缺陷）**：README §7/§8、capabilities §12、workspace note、§4K.5/§4K.7 仍为「待 red」；P1-04b manifest 为 interim 作者-only 28/28、未含 red-audit。lead 收口时同步状态/标题/anchor，重生成 manifest 纳入 16 个 red 文件（期望 44 entries）、终版 leak-scan 与 README §7/§8；保留 P1-03a 52/52、P2-04 48/48、P2-01 66/66 与历史状态行。 
- **L5（已知未测，保留）**：见 §8 与 §4K.4；不得把本切片当完整 P1-03/04/05。 

### 保留披露（仅切片，非 must-fix）
- **仅 cwd 本机降级新建**：未接 `workspace/follow` 官方项目树/成员/pinned/archived、项目创建/重命名/删除/排序/最近/搜索/连接详情；新会话不加入官方 workspace（成员仍 3/2）。
- **P1-04 其余未做**：`session/rename`、归档/恢复、删除确认（协议无 delete，仅归档）、长按菜单、待处理/未读、`session/search`/范围扩展、`LazyForEach`/分页；`agentPreset` 未指定（使用 Host 默认，响应已解析但未展示）。
- **未设备注入**：`session/create` HTTP/RPC 错误、异常、响应缺 id、cwd-mismatch、missing、回读失败、无项目 guard、连点/并发；失败横幅的 `回读会话列表` 未在设备实际点过；只有成功路径设备实测。
- **未做 P1-05 回归**：A/B 快切 20 次、360/720/1024/1280vp、旋转/折叠/深浅色/大字体/TalkBack、草稿/阅读锚点/后台保持、断线/401/403 等；仅 440vp 深色单栏。
- **夹具状态**：Host 现 23 会话/blank 10（A 21/9、B 2/1）；新会话保留、未清理（无 delete）；P1-03a/P2-04a 22 会话快照是历史封存；P1 三框/P2 六框仍 `[ ]`；原生实验预览、未默认切 Web。
- **数据**：截图/JSONL/README 保留夹具标题、session UUID（`ui-03` 完整新会话 id；`host-readback.txt` 完整主会话 id—夹具、非凭据）、`%TEMP%` 路径、测试查询/提示文本、`2.0.1.2:3092`；无 owner URL/token/cookie/pairing code/完整 deviceId/本机用户目录；raw `--list` 未保留。

## 8. 保留项 / 复核边界声明

- **未重跑 build**（仅核对 HAP sha256/size/mtime、build.txt、122 单测；不主张可复现构建）；**未直接读取设备安装包字节**（只读 `bm dump updateTime` 1797595708834 = 20:08:28.834、`aa dump -l` Mission #129 FOREGROUND、本地 HAP 21bd2af2… 与最终证据窗口一致；不冒充实测包哈希）。
- **未操作 UI/设备写入/写 RPC/Host 启停/安装/删除**；red 的 fresh `session/list` 与 JSONL/workspace 读取均为只读；读取时刻 20:13–20:18，之后若 Host 被继续使用数值可能变化。
- 复核范围内只写 `docs/native-acceptance.md`（本轮 P1-03b/04b 状态行/§4K.6/§8；不动 §4I/§4J 与历史行）与 `artifacts/native/P1-04b/red-audit/`；未改作者 README/manifest/leak-scan/app/tests/其它证据；未 commit。
- 最终 `leak-audit` 计数（含 review 与 acceptance 写入后重扫）以 `leak-audit.txt` 为准：**1,261** 文本 / **419** 值 / 0 命中 / high-risk 0 / 新增 user-path 0 / 7 图字节 0/0 / `pass:true`。

## 9. 产物索引（本目录，16 文件）

- `review.md` — 本报告
- `unit-tests-red.txt` — `node --test tests/unit/*.test.ts` 独立复跑（122 pass / 0 fail）
- `runtime-check.mjs` / `runtime-check.txt` — 独立只读 JSONL 解码（主会话 162/18/15/0/123 + 新会话 2 帧/3 事件/无 title）+ workspace.json 成员/哈希
- `hash-check.mjs` / `hash-check.txt` — HEAD/父子、HAP、build、122 测、行数、源码 diff、P1-04b 28/28、P1-03a 52/52、P2-04 48/48、P2-01 66/66、历史块/封存、框
- `logic-check.mjs` / `logic-check.txt` — session-create.ts 纯逻辑独立边界（args/parse/classify/find/shortId）
- `evidence-check.mjs` / `evidence-check.txt` — 7 图/7 dump 逐项、Host before/after、README/ui-summary/device 交叉、时间线低项
- `static-check.mjs` / `static-check.txt` — 单 POST/无自动重试/guard/renderKey/disabled/横幅/无其他写 RPC/无新依赖/历史 diff/低项（静默）
- `host-device-check.txt` — 只读 hdc bm/aa/date + fresh session/list + workspace + HAP/新会话时序
- `leak-audit.cjs` / `leak-audit.txt` / `leak-audit.json` — 全仓已知值/高风险/用户路径/7 图字节扫描（终版见 txt/json）
