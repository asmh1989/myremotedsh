# P2-04c — Composer 模型与推理等级选择切片（实验预览；不勾 P2/P1-05）

> **状态：作者交付（2026-12-19 01:03–01:10 +08）；待 red 独立复核；不计 P2-04 完整、不计 P1-05 完整；P2 六框 / P1-05 框保持 `[ ]`；原生实验预览、不默认 native；Web 未改。**
>
> 基线 HEAD `103eaf426c6763452defb5dd33b46403006dd138`（P2-04b final record，00:53:35 +08）；feat `7273ad116f701556eb863e30ee6d0744d0281494`（`feat(native): add Host-capability model and reasoning picker`，2026-12-19 01:03:32 +08；**3 files +1198/−1**；父 `103eaf4`）；作者证据/文档回填见提交链 §8；最终 HAP `bc15422abb36d2ce75fcbbc7d4baa15202ffc6db8ed5dbe3ffe82f37a9f0c4f7` / 3,870,127 B / 00:59:35.123 +08；最终 HAP 已安装（00:59:38.192–00:59:38.714，bm updateTime 00:59:37.877），冷启动 00:59:39.335，Mission #194 FOREGROUND；单测 **224/224**（23 文件；新增 `composer-model.test.ts` 12 项，focused 12/12）；20 JPEG + 20 dump（`final-01..20`）；manifest 见 `manifest.txt`。

## 1. 范围与结论口径

本切片在 P2-04a（文本发送/停止/进程内草稿）与 P2-04b（显式 opt-in 跨进程草稿）之上，**按 Host 能力增加模型与推理等级选择**（P2-04 的「按能力增加模型、Preset、推理参数和排队」中的 **model + reasoningEffort** 部分；**Preset、排队、附件/图片/语音、`@`、`/`、编辑/再生成/分叉/引用均未做**）。**不是 P2-04 完整交付；P2-04 仍是 `[ ]`；不是 P1-05 完整；不默认切 native；Web 未改。**

已实现/已设备验证（最终 HAP build 3，见 §3/§4）：
- Composer 输入框上方显示 `模型 <model> · <effort>` 行（`#composer-model-chip`）；点整行或「更改」打开底部弹层「模型与推理等级」。
- 模型目录来自只读 `models/catalog`（provider group / model id+name / reasoning efforts；本 Host 实测：group `np`、模型 `vigo-dsv41-flash`、5 档 efforts `low/medium/high/xhigh/max`，默认 `low`，`failures: []`）。
- 当前值来自只读 `session/projections` → `values.modelSelection` 视图 `{ lastUsed, next }`：**`next`（pending）> `lastUsed` > catalog.default**。无记录时显示 catalog 默认并标注「默认/未记录」；有记录时标注「会话记录」。
- 可选项 = 每个模型一行「默认」（**省略 `reasoningEffort`**，适配器默认）+ 每个 effort 一行；真实目录共 6 行（默认、Low、Medium、High、Xhigh、Max）。点选只发**一次** `session/selectModel`（精确 `{ request: { sessionId, provider, model, reasoningEffort? } }`；默认行不带 effort 字段）；**不自动重试**。
- 选中以 Host 回执 `{ selected }` 为准：成功后更新为会话记录、关闭弹层、显示「已切换：…（Host 已确认；会话级）」；回执缺 `selected` / 业务拒绝 / 传输不确定 / 异常均不伪报成功，自动**重读** `session/projections` 并保留错误说明；不做乐观切换、不自动重试。
- 每次打开会话重新读取 `models/catalog`（否则别的会话切模型后 Host 默认已变，未记录会话会显示过期默认——build 2 中间版实测发现的缺陷，见 §3/N-L6）与 `session/projections`。
- 会话级选择与全局默认分离：A 记录 High 后 B 选 Low（Host 默认 High→Low 还原）；A 仍显示/使用 High；B 显示 Low；两次冷启动后均保持（见 §4、§5）。
- 真实闭环：A（High）发送 `请只回复：P2-04C 模型选择通过。` → 用户气泡 + 思考过程折叠（105 字）+ 助手回复 `P2-04C 模型选择通过。`；Host `request/header` 的 `config.reasoningEffort = "high"`（seq 15），`model/selection` seq 4 = high，`turn/end` completed；列表标题变为 `P2-04C 模型选择通过`，空对话 2→1；冷启动后消息与 chip High 保留。
- 兼容/降级：catalog 读取失败或空目录 → 弹层显示错误/空状态 + 重试（若有）或保持现状；`session/projections` 读失败 → chip 显示「模型状态读取失败 · 点此重读」，仍可打开弹层尝试选择（Host 校验）；非历史页/无会话不显示模型行；返回/点遮罩/系统返回关闭弹层；弹层打开时底页不可操作（遮罩）。

## 2. 设计与数据流

| 项 | 实现 / 证据 |
|---|---|
| 新纯逻辑 | `app/entry/src/main/ets/core/composer/composer-model.ts`（484 行；无 transport/storage/credential 依赖）。导出：`parseModelCatalog` / `parseModelChoice` / `parseModelSelectionProjection` / `effectiveModelChoice` / `modelSelectOptions` / `activeModelOptionKey` / `modelChoiceLabel` / `buildSelectModelArgs` / `parseSelectModelValue` / `findModelOption` / `emptyModelCatalog` / `emptyModelSelection` / `SessionProjectionsArgs` 等。 |
| 目录解析 | `models/catalog` 顶层必须为对象且 `groups` 为数组，否则 null；非法 group/model/effort 跳过并去重；缺失 name 回退 id；effort 名与顺序保留；`failures` 计数归一化；`default` 不存在时 `hasDefault=false`。只读 Host 返回的元数据，**不读取/不展示任何 API key 或凭据**（catalog 实测仅 `default/routableProviders/groups/failures`，无凭据字段）。 |
| 当前值解析 | `parseModelSelectionProjection` 读取 `session/projections` 的 `values.modelSelection.lastUsed/next`；缺失/畸形 fail-open 为 `{null,null}`（不崩、不伪造记录）。`effectiveModelChoice` 顺序 `next > lastUsed > catalog.default`。注意 Host 视图的 `next` 是 `pending ?? lastUsed`，因此使用后 `next=lastUsed=High` 属正常。 |
| 选项与高亮 | `modelSelectOptions` 扁平为「默认」行（`reasoningEffort=''`，提交时省略字段）+ 各 effort 行；key=`provider/model/effort`；`activeModelOptionKey` 高亮当前值（无记录时高亮默认行）。`modelChoiceLabel` 用目录中的 model/effort 名称，未知 id 回退原 id；空选择返回「选择模型」。 |
| 请求形状 | `buildSelectModelArgs(sessionId, option)` 精确构造 `{ request: { sessionId, provider, model, reasoningEffort? } }`；空 session/provider/model 返回 null（不发请求）。`parseSelectModelValue` 只认 `{ selected: { provider, model, reasoningEffort? } }`。单测覆盖精确形状、默认行省略 effort、非法参数、畸形回执。 |
| 页面集成 | `NativeWorkspacePage.ets`：`@State` 模型/目录/弹层/错误状态；`ComposerBar` 模型行 + 成功注记；`ModelPickerOverlay` 底部弹层（标题/说明/当前行/选项/错误/重试/关闭/遮罩/底注）；`openHistory` 强制刷新 catalog + 读投影；`backToList`/`aboutToDisappear` 关闭弹层并使在途读失效；`handleNativeBack` 先关弹层；抽屉底注更新为「文本发送/停止、模型与推理等级已接入；附件、Preset、排队等待后续」。 |
| 并发/竞态守卫 | 弹层打开/重读幂等：`modelCatalogToken`、`modelSelectionToken`、`historySessionId`/`disposed` 检查丢弃过期回执；选择开始即递增 `modelSelectionToken`（使在途投影读失效，避免旧读覆盖新选择）；`modelSelectingKey` 单飞（新点击直接忽略、选项不可重复提交）；切会话/离页后旧回执不更新当前会话；关闭弹层不取消在途选择，回执按当前会话归属决定是否更新。 |
| 失败语义 | 业务错误：显示 Host code，保留错误说明并重读投影；传输/协议/异常：显示「结果未知…未自动重试」并重读投影，以 Host 实际投影为准；回执缺有效 `selected`：不确认成功，重读投影并提示未确认。仅 `outcome.ok && selected 有效` 才显示「Host 已确认」并乐观更新 chip/note；更新来自 Host 回执而非本地猜测。 |
| 隐私/安全 | 不改凭据、AppPreferences、Asset Store、草稿逻辑；不读取 Host `settings/describe`、`.credentials.yaml` 或 `credentials/*`；不展示/记录 token/cookie/owner-url；catalog 仅模型/推理元数据。模型选择不写本机存储；选择由 Host 持久化到会话日志（Host 可能同时保存默认——弹层副标题与 README 明示）。 |

## 3. 构建 / 安装（3 次构建、2 次安装；仅 build 3 为最终）

- 环境/命令：`scripts/env/activate.ps1`；`app/` 下 `hvigorw assembleHap --mode module -p product=default -p buildMode=debug --no-daemon -p properties.enableSignTask=false`。build1（00:57:38）**失败**：ArkTS `arkts-no-untyped-obj-literals` 3 处（`models/catalog` 空 `{}`、`session/projections` 的 `{request:{sessionId}}`）→ 改为 `new Object()` 与 `SessionProjectionsArgs` 接口；无 HAP。
- **build 2（中间版，已废弃）**：00:57:56 成功 11 s 723 ms；HAP `ad11931b8c9947876f4672b4c360b97f59891041e54a0d9db33dc26c2e7a9d7f` / 3,870,088 B / 00:57:56.607；00:58:09.524–00:58:10.172 安装（updateTime 00:58:09.254）；冷启动 00:58:10.862。**仅用于首次在 A 选 High**（00:58:38；A `model/selection` seq4；Host 默认 High）和 7 张测试捕获（00:58:19–00:59:08，**全部丢弃、未提交**）。期间发现缺陷：页面缓存了旧 `catalog.default=Low`，A 选 High 后打开未记录的 B 会显示过期默认 Low（实际 Host 默认已是 High）→ 修复为 `openHistory` 时强制重新读取 `models/catalog`。
- **build 3（最终）**：00:59:35 成功 **11 s 522 ms**；33 tasks（17 executed / 16 up-to-date）；**HAP `bc15422abb36d2ce75fcbbc7d4baa15202ffc6db8ed5dbe3ffe82f37a9f0c4f7` / 3,870,127 B / 00:59:35.123**；9 条既有 ArkTS 警告（PairingApi 34/35、MarkdownView 128/148、ConversationView 301、NativeWorkspacePage 787/796、Index 95/187）+ 既有 No signingConfig 警告；无新警告/无 ERROR。**安装一次** 00:59:38.192–00:59:38.714（0.52 s）；`bm dump updateTime 1797613177877` = 00:59:37.877；**冷启动 00:59:39.335**；Mission #194 FOREGROUND。所有 `final-01..20` 均来自 build 3。
- 前序 HAP（P2-04b final `b861d587…`/3,767,421 B/00:26:37.729）被替换，未保留 A/B。build2 HAP/截图未保留。详见 `build.txt`、`hap-facts.txt`。

## 4. 设备证据（20 JPEG + 20 XML dump；20/20 1320×2232、20/20 sha256 互异；全是最终 HAP build 3）

设备 `dsh_remote_api26`（127.0.0.1:5555），HarmonyOS 7.0.0 / API 26，1320×2232 px / 440×744 vp，深色单栏。原文逐张时间线见 `ui-evidence-summary.txt` 与 `device-facts.txt`；可用 `node ui-reader.mjs ui-final-XX.xml` 复读 dump 文本。摘要：

| 捕获 | 事实 |
|---|---|
| `final-01` 00:59:44 | 最终 HAP 冷启动列表：24 会话 / Host 项目 2 / 未分组 18；same-name 项目 3 会话 / 空对话 2；刷新于 00:59 · 47 ms。 |
| `final-02` 00:59:50 | 打开 B（`session-a2962f22…`）：事件 4；chip `vigo-dsv41-flash · High`（打开时重读 catalog，显示真实默认 High）。 |
| `final-03` 00:59:53 | B 弹层：`当前：vigo-dsv41-flash · High（默认/未记录）`；6 行选项（默认/Low/Medium/High 当前/Xhigh/Max）；副标题明示 Host 可能同时保存为默认；底注明示仅显示 Host 目录、不读写 API Key/凭据、不自动重试。 |
| `final-04` 00:59:59 | B 点 Low（option-1）→ 单次 `session/selectModel` 受理；弹层关闭；事件 5；chip Low；注记「已切换：vigo-dsv41-flash · Low（Host 已确认；会话级）」。Host：B next=Low；默认 High→Low 还原。 |
| `final-05` 01:00:07 | 返回列表：24 / 2 / 18；空对话 2；刷新于 01:00 · 30 ms。 |
| `final-06`/`final-07` 01:00:11/14 | 重开 B：事件 5；chip Low；弹层 `当前：Low（会话记录）`，Low 行「当前」。 |
| `final-08`/`final-09` 01:00:23/26 | 打开 A（默认此时 Low）：事件 5；chip **High**；弹层 `当前：High（会话记录）`，High 行「当前」→ 会话记录独立于全局默认。 |
| `final-10` 01:00:33 | force-stop 01:00:28.865 + 冷启动；列表 24 / 2 / 18；刷新于 01:00 · 52 ms；空对话 2。 |
| `final-11`–`final-14` 01:00:37–51 | 冷启动后 B=Low（弹层会话记录）、A=High（弹层会话记录）→ 会话级选择跨重启保持。 |
| `final-15` 01:01:04 | A（High）输入 `请只回复：P2-04C 模型选择通过。`（19 字，TextArea focused）；**系统键盘弹起、页面 RESIZE**：chip High 仍在输入框上方可见，输入框/发送/底部草稿注记与 Toggle 均可见；Toggle 本机保存 **OFF**；`发送` 可用。 |
| `final-16` 01:01:15 | 01:01:08.748 点发送一次；5–7 s 内已完成：事件 **23 / 用户 1 / 助手 1 / 隐藏 21**；用户气泡；`思考过程 · 105 字` 折叠；助手回复 `P2-04C 模型选择通过。`；chip High；输入清空、发送禁用。未截到流式/停止态（回复很快完成）。 |
| `final-17`/`final-18` 01:01:29/34 | 列表：24 / 2 / 18；A 标题 `P2-04C 模型选择通过`；空对话 1；刷新于 01:01；第二次 force-stop 01:01:29.945 + 冷启动后同。 |
| `final-19`/`final-20` 01:01:41/44 | 冷启动后重开 A：标题/事件 23/1/1/0/21/思考 105 字/回复均恢复；chip High；输入空、发送禁用；最终停在列表（24 / 2 / 18；空对话 1；无草稿、无发送）。 |

补充设备事实：
- 模型行在键盘弹起时仍可见（`final-15`）；深色单栏 440vp 下弹层与选项渲染正常（`final-03`/`07`/`09`/`12`/`14`）；**Max 行在 440vp 弹层底部被部分裁切**（maxHeight 330vp 的 Scroll 内，需滚动）；未设备滚动验证 Max/Xhigh 选择（Xhigh 完整可见）。仅一个 provider/model，无多组/多模型布局测试。
- 未做：Preset/排队/附件/图片/语音/`@`/`/`/编辑重发/再生成/分叉/引用；外接键盘、真实 IME composition、旋转/浅色/大字体/TalkBack、A/B 快切；多行**发送**（切片的发送是单行 19 字，输入/键盘避让仅此场景）；停止/流式态/发送中瞬态未捕获；失败分支未设备注入（见 §6）。
- 本切片未改草稿保存逻辑；`final-15` 显示 Toggle OFF；未输入草稿持久化、未点清除；发送后未触发本机保存；最终无草稿残留。

## 5. Host 事实与副作用（必须完整披露；详见 `host-facts.txt`、`host-diff.json`）

- **实际写 RPC（全部来自 App UI；probe 脚本只读）**：`session/selectModel` **2 次**（A High：build 2 中间版 00:58:38；B Low：build 3 最终版 00:59:59）+ `session/prompt` **1 次**（A，build 3 最终版 01:01:08.748）；**没有** stop/cancel、create、rename、archive、pin、workspace 写、附件上传、删除。无自动重试。
- **归因（不要写成 final HAP 全部造成）**：
  - **build 2 中间版**：A 选 High（A `model/selection` seq4；A log 431→557 B、projcache 3550→3615；默认 High；Host 配置/凭据存储 56641→57043 B；`profiles/web/cordis.patch.yml` 1462→1463 B）。7 张 build2 截图全部丢弃。
  - **build 3 最终版**：B 选 Low（B log 431→556 B、projcache 3550→3614；默认 High→Low 还原、profile patch 回到 1462 B）；A 发送一次（A log 557→26435 B → 23 events / 1 user / 1 assistant；A projcache 3615→28798 B；A `request/header` config `{np, vigo-dsv41-flash, reasoningEffort:"high"}`、`adapterDefaults {maxTokens:true}`；`turn/end` completed；A 标题/blank/updatedAt 变化）；所有 `final-01..20` 捕获来自 build3。Host 配置/凭据存储最终 58249 B（内容未读取/未复制/未哈希）。
- **快照**（`host-before.json` 00:58:09.319 +08、`host-after.json` 01:01:50.511 +08；仅脱敏 `session/list` 行 + `workspace/follow` 基线，无凭据）：24→24 会话；2→2 项目；`workspaceEqual=true`（归档/置顶均 `[]`）；`sessionsEqual=false`，仅 A/B 两行变化：**A** title `null→P2-04C 模型选择通过`、blank `true→false`、projectionsAsOfSeq `3→22`、updatedAt `1797600761919→1797613269095`；**B** 仅 projectionsAsOfSeq `3→4`。其余 22 行完全一致。
- **目录/投影/事件**：目录初始 `{np, vigo-dsv41-flash, low}`；build2 后 High；build3 B Low 后回到 **Low**（与切片开始相同）。A asOfSeq 22：`lastUsed=High, next=High`；B asOfSeq 4：`lastUsed=null, next=Low`。A 23 records：seq4 `model/selection` high；seq10 `user/message` source.kind=user（rpcId UUID，clientTimeZone Asia/Shanghai）；seq15 `request/header` high；seq19 `assistant/message`；seq21 `turn/end completed`。B 5 events、0 user/0 assistant（仅 model/selection）。
- **home 变化（作者清单；不复制进证据）**：A session log 431→26435 B、A projcache 3550→28798 B、B session log 431→556 B、B projcache 3550→3614 B；Host 配置/凭据存储（`home/.credentials.yaml`；可能含 API key 与 Host 默认/模型状态；内容未读取）56641→58249 B；`profiles/web/cordis.patch.yml` 最终字节回到测试前；其余 57 文件清单中无变化。
- **口径**：不得写「零 Host 写入/数据完全未变」；准确口径为：2 次 selectModel + 1 次 prompt 由 App UI 写入；A/B 会话日志/投影缓存、A 标题与 blank/updatedAt、Host 配置存储变化；全局默认曾 High、最终还原 Low；无消息写入 B、无归档/置顶/workspace 变更、无 create/rename/stop；`.credentials.yaml` 内容未读取/未复制/未哈希，不声称其具体变化原因仅为默认模型。**不得把 build2 的 A High/默认 High 写成 final HAP 造成。**

## 6. 限制 / 未验证 / 保留低项（N-L，全部非 must-fix 口径；请在 red 复核后按实际调整）

- **N-L1（错误文案引用条件按钮）**：`selectModel` 失败/不确定分支显示「请用『重读模型状态』确认…」；自动重读成功时 `modelReadState='ok'`，该「重读」按钮只在 `failed` 状态出现；用户此时只能看到当前行或重新点选/重开弹层。自动重读已执行、以当前行/回执为准；仅错误路径文案不精确，**未设备注入**。
- **N-L2（目录默认缓存）**：成功选择后本会话的 `modelCatalog.defaultChoice` 仍是打开时读取的值，直到下次 openHistory 强制刷新；已选会话的 chip 用 Host 回执/记录值，不受影响；对未记录会话的显示依赖下次打开时的刷新（build3 已用 open 强制刷新修复实测缺陷）。并发/多客户端更改默认未测。
- **N-L3（选项布局/滚动）**：440vp 下「Max」行在弹层底部被部分裁切（Scroll maxHeight 330vp），未设备滚动/点选 Max；仅单 provider/单 model，多组/多模型/空目录/`failures` 非空仅单测或代码路径。
- **N-L4（失败分支未设备注入）**：业务拒绝（如 `session/model-unavailable`）、传输失败/超时/结果未知、缺 `selected`、目录读取失败/空、投影读取失败/畸形、单飞重复点击、在途切会话、迟到投影回读——仅单测/代码审查；未做网络故障注入、未截错误态。业务/传输错误后自动重读正确性未设备验证。
- **N-L5（范围缺口）**：Preset、排队/pending/steer、附件/图片/语音/文件、`@`、`/`、编辑/再生成/分叉/引用、多行发送、停止/流式态、外接键盘、真实中文 IME、旋转/浅色/大字体/TalkBack、A/B 快切均未做/未测；P2-04 完整与 P1-05 均未通过；P2/P1-05 框仍 `[ ]`；不默认 native。
- **N-L6（中间版/捕获）**：build2 中间 HAP（`ad11931b…`）曾安装并写 Host（A High/默认 High）、产生 7 张已丢弃捕获；其 stale-default 缺陷已在 build3 修复并由 `final-02/03` 验证（B 正确显示默认 High）。build2 HAP/截图未保留；所有最终捕获都是 build3。若复现/审计，只能按 build3 源码与 HAP 对账；build2 不应被引用为最终 HAP。
- **N-L7（Host 默认副作用/配置存储）**：`session/selectModel` 按 contract 除会话级记录外，Host 还会后台保存默认模型；本次默认曾 High、后由 B Low 还原 Low；`profiles/web/cordis.patch.yml` 一度 +1 B 后还原；Host 配置/凭据存储大小变化（含凭据材料，未读取/复制/哈希）。弹层副标题已明示「Host 可能同时保存为默认」；不声称影响仅限本会话。A/B 无「更改默认」独立开关；如未来需要只改会话不改默认，需 Host 能力/新切片。
- **N-L8（无流式/停止捕获）**：High 回复在 5–7 s 内完成，`final-16` 已是 completed；未捕获思考流式或停止按钮态。`思考过程 · 105 字` 由既有 P2-03 阅读器展示，非本切片新逻辑。
- **N-L9（无障碍）**：chip/选项设了 accessibilityText，但未做 TalkBack 实测；dump 中主要文本可见；不宣称无障碍验收。

## 7. 红队独立复核

- **待 red 独立复核**（作者交付时）：对象 HEAD/feat、证据与 HAP；结论、must-fix/低项与独立计数待回填。复核范围建议：`composer-model.ts` 纯逻辑与 12 单测；`NativeWorkspacePage.ets` 页面状态/竞态/错误路径；20 dump + 20 JPEG；`host-before/after.json` + `host-facts.txt` 归因（build2 vs build3）；`build.txt`/`hap-facts.txt`；`leak-scan.txt`；文档/范围/未勾 P2/P1-05。

## 8. 提交链与证据清单

- 基线：`103eaf426c6763452defb5dd33b46403006dd138`（P2-04b final record，2026-12-19 00:53:35 +08）。
- feat：`7273ad116f701556eb863e30ee6d0744d0281494`（2026-12-19 01:03:32 +08；**3 files +1198/−1**；`composer-model.ts` 484、`NativeWorkspacePage.ets` +511/−1、`composer-model.test.ts` 203）。
- 作者 docs/evidence：本提交（README/§4U/caps §22/workspace 行/ledger/manifest 重算）；SHA/stat 见 git log。
- **待 red 复核 → lead 收口 → final record**（按既定流程；当前不计完成）。
- 证据目录：`README.md`、`build.txt`、`hap-facts.txt`、`device-facts.txt`、`ui-evidence-summary.txt`、`host-facts.txt`、`host-diff.cjs/.json`、`host-before.json`、`host-after.json`、`unit-tests.txt`、`composer-model-focused.txt`、`ui-reader.mjs`、`leak-scan.cjs/.txt`、`final-01..20.jpeg`、`ui-final-01..20.xml`、`manifest.txt`；`red-audit/` 待 red 写入后原样纳入。
