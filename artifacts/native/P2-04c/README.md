# P2-04c — Composer 模型与推理等级选择切片（实验预览；不勾 P2/P1-05）

> **状态：终稿记录（本提交；final record；docs/evidence/manifest-only；无源码/tests/HAP/设备/Host/20 捕获/red-audit 内容变更；本提交 SHA/stat 见 git log）；lead 收口 `97abb8b124c4ba447e1face36c07dad5f6eab41f`（2026-12-19 01:31:59 +08；11 files +163/−89）的 D-1 已修（closure 时间与 SHA/stat 回填）；red 终稿轻量重核 01:29 通过（有保留，仅切片；未决 must-fix 0；MF-1/MF-2 已关闭；N-L10 doc/test-only 接受；N-L1–N-L11 低项/保留）+ red lead-closure 检查 01:33 通过（`closure-check.mjs` 8/8）；red-audit **20 文件**原样纳入；**final manifest 76 rows / 77 files**（56 author + 20 red + manifest 自身；closure HEAD 为 74/75 历史）；不计 P2-04 完整、不计 P1-05 完整；P2 六框 / P1-05 框保持 `[ ]`；原生实验预览、不默认 native；Web 未改。**
>
> 基线 HEAD `103eaf426c6763452defb5dd33b46403006dd138`（P2-04b final record，00:53:35 +08）；feat `7273ad116f701556eb863e30ee6d0744d0281494`（`feat(native): add Host-capability model and reasoning picker`，2026-12-19 01:03:32 +08；**3 files +1198/−1**；父 `103eaf4`）；作者 docs/evidence `3553b9fa2ca4eb2ae15b552ad4f29ba90b98b6ee`（01:05:13 +08；59 files +1637/−1）；red 首轮复核 01:22；**本修正提交**见 §8；最终 HAP `bc15422abb36d2ce75fcbbc7d4baa15202ffc6db8ed5dbe3ffe82f37a9f0c4f7` / 3,870,127 B / 00:59:35.123 +08（build3；修正提交未改源码/HAP）；最终 HAP 已安装（00:59:38.192–00:59:38.714，bm updateTime 00:59:37.877），冷启动 00:59:39.335，Mission #194 FOREGROUND；单测 **224/224**（23 文件；新增 `composer-model.test.ts` 12 项，focused 12/12；修正提交仅改 failures 测试断言，源码/HAP 未改）；20 JPEG + 20 dump（`final-01..20`）；manifest 见 `manifest.txt`。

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
- 兼容/降级：catalog 读取失败或空目录 → 弹层显示错误/空状态 + 重试（若有）或保持现状；`session/projections` 读失败 → chip 显示「模型状态读取失败 · 点此重读」，仍可打开弹层尝试选择（Host 校验）；非历史页/无会话不显示模型行；返回/点遮罩/系统返回关闭弹层（代码实现；未逐项设备验证）；弹层打开时底页不可操作（遮罩）。

## 2. 设计与数据流

| 项 | 实现 / 证据 |
|---|---|
| 新纯逻辑 | `app/entry/src/main/ets/core/composer/composer-model.ts`（484 行；无 transport/storage/credential 依赖）。导出：`parseModelCatalog` / `parseModelChoice` / `parseModelSelectionProjection` / `effectiveModelChoice` / `modelSelectOptions` / `activeModelOptionKey` / `modelChoiceLabel` / `buildSelectModelArgs` / `parseSelectModelValue` / `findModelOption` / `emptyModelCatalog` / `emptyModelSelection` / `SessionProjectionsArgs` 等。 |
| 目录解析 | `models/catalog` 顶层必须为对象且 `groups` 为数组，否则 null；非法 group/model/effort 跳过并去重；缺失 name 回退 id；effort 名与顺序保留；`default` 不存在时 `hasDefault=false`。**`failures` 诊断本切片未实现（N-L10）**：真实 Host/DSH rc.3 为 `{id,name,message}[]`（本次实测 `[]`）；源码遗留 `failures:number` 只接受 number，真实非空数组被忽略（恒 0、对象丢弃、UI 不读/不展示、无失败 UI）。只读 Host 返回的模型/effort 元数据（catalog 含 `default/routableProviders/groups/failures`，无凭据字段；本切片不展示 failures），**不读取/不展示任何 API key 或凭据**。 |
| 当前值解析 | `parseModelSelectionProjection` 读取 `session/projections` 的 `values.modelSelection.lastUsed/next`；缺失/畸形 fail-open 为 `{null,null}`（不崩、不伪造记录）。`effectiveModelChoice` 顺序 `next > lastUsed > catalog.default`。注意 Host 视图的 `next` 是 `pending ?? lastUsed`，因此使用后 `next=lastUsed=High` 属正常。 |
| 选项与高亮 | `modelSelectOptions` 扁平为「默认」行（`reasoningEffort=''`，提交时省略字段）+ 各 effort 行；key=`provider/model/effort`；`activeModelOptionKey` 高亮当前值（无记录时高亮 **catalog.default 对应行**：例如真实默认 High → 高亮 High 行，见 `final-03`；不是省略 effort 的「默认」行）。`modelChoiceLabel` 用目录中的 model/effort 名称，未知 id 回退原 id；空选择返回「选择模型」。 |
| 请求形状 | `buildSelectModelArgs(sessionId, option)` 精确构造 `{ request: { sessionId, provider, model, reasoningEffort? } }`；空 session/provider/model 返回 null（不发请求）。`parseSelectModelValue` 只认 `{ selected: { provider, model, reasoningEffort? } }`。单测覆盖精确形状、默认行省略 effort、非法参数、畸形回执。 |
| 页面集成 | `NativeWorkspacePage.ets`：`@State` 模型/目录/弹层/错误状态；`ComposerBar` 模型行 + 成功注记；`ModelPickerOverlay` 底部弹层（标题/说明/当前行/选项/错误/重试/关闭/遮罩/底注）；`openHistory` 强制刷新 catalog + 读投影；`backToList`/`aboutToDisappear` 关闭弹层并使在途读失效；`handleNativeBack` 先关弹层；抽屉底注更新为「文本发送/停止、模型与推理等级已接入；附件、Preset、排队等待后续」。 |
| 并发/竞态守卫 | 弹层打开/重读幂等：`modelCatalogToken`、`modelSelectionToken`、`historySessionId`/`disposed` 检查丢弃过期回执；选择开始即递增 `modelSelectionToken`（使在途投影读失效，避免旧读覆盖新选择）；`modelSelectingKey` 单飞（新点击直接忽略、选项不可重复提交）；**正常路径下**切会话/离页后旧回执不更新当前会话的 chip；关闭弹层不取消在途选择，回执按当前会话归属决定是否更新。**异常/快速切换窗口仅代码审查，未页面级单测/未设备注入，见 N-L4（含 backToList 保留 historySessionId+selectingKey、select 回执无 per-selection token、旧回执清 selectingKey 等保留窗口）；本切片不改码（保 build3 血统）。** |
| 失败语义 | 业务错误：显示 Host code，保留错误说明并重读投影；传输/协议/异常：显示「结果未知…未自动重试」并重读投影，以 Host 实际投影为准；回执缺有效 `selected`：不确认成功，重读投影并提示未确认。仅 `outcome.ok && selected 有效` 才显示「Host 已确认」并乐观更新 chip/note；更新来自 Host 回执而非本地猜测。 |
| 隐私/安全 | 不改凭据、AppPreferences、Asset Store、草稿逻辑；**app 不读取** Host `settings/describe`、`.credentials.yaml` 或 `credentials/*`（源码独立核对：无 `.credentials.yaml` 引用）；**作者 TEMP home 清单脚本**为变更检测在进程内读取并哈希 `.credentials.yaml`（sha256+size；仅 `%TEMP%`、未提交/未保留 repo；内容未打印/复制/解析进仓库、无 hash 提交——MF-2 修正）；不展示/记录 token/cookie/owner-url；catalog 仅模型/推理元数据（failures 不使用，N-L10）。模型选择不写本机存储；选择由 Host 持久化到会话日志（Host 可能同时保存默认——弹层副标题与 README 明示）。 |

## 3. 构建 / 安装（3 次构建、2 次安装；仅 build 3 为最终；修正提交无构建/HAP/设备变更）

- 环境/命令：`scripts/env/activate.ps1`；`app/` 下 `hvigorw assembleHap --mode module -p product=default -p buildMode=debug --no-daemon -p properties.enableSignTask=false`。build1（00:57:38）**失败**：ArkTS `arkts-no-untyped-obj-literals` 3 处（`models/catalog` 空 `{}`、`session/projections` 的 `{request:{sessionId}}`）→ 改为 `new Object()` 与 `SessionProjectionsArgs` 接口；无 HAP。
- **build 2（中间版，已废弃）**：00:57:56 成功 11 s 723 ms；HAP `ad11931b8c9947876f4672b4c360b97f59891041e54a0d9db33dc26c2e7a9d7f` / 3,870,088 B / 00:57:56.607；00:58:09.524–00:58:10.172 安装（updateTime 00:58:09.254）；冷启动 00:58:10.862。**仅用于首次在 A 选 High**（捕获 final-04 00:58:38；Host `model/selection` seq4 事件时间 **00:58:35.276 +08**；Host 默认 High）和 7 张测试捕获（00:58:19–00:59:08，**全部丢弃、未提交**）。期间发现缺陷：页面缓存了旧 `catalog.default=Low`，A 选 High 后打开未记录的 B 会显示过期默认 Low（实际 Host 默认已是 High）→ 修复为 `openHistory` 时强制重新读取 `models/catalog`。
- **build 3（最终）**：00:59:35 成功 **11 s 522 ms**；33 tasks（17 executed / 16 up-to-date）；**HAP `bc15422abb36d2ce75fcbbc7d4baa15202ffc6db8ed5dbe3ffe82f37a9f0c4f7` / 3,870,127 B / 00:59:35.123**；9 条既有 ArkTS 警告（PairingApi 34/35、MarkdownView 128/148、ConversationView 301、NativeWorkspacePage 787/796、Index 95/187）+ 既有 No signingConfig 警告；无新警告/无 ERROR。**安装一次** 00:59:38.192–00:59:38.714（0.52 s）；`bm dump updateTime 1797613177877` = 00:59:37.877；**冷启动 00:59:39.335**；Mission #194 FOREGROUND。所有 `final-01..20` 均来自 build 3。
- 前序 HAP（P2-04b final `b861d587…`/3,767,421 B/00:26:37.729）被替换，未保留 A/B。build2 HAP/截图未保留。详见 `build.txt`、`hap-facts.txt`。
- **修正提交（01:28 +08）**：仅 docs/README/evidence 措辞 + `tests/unit/composer-model.test.ts` 的 `failures` 测试断言 + 新增 `build2-mid-state.txt` + 原样纳入 red-audit（16 文件）；**未改 app 源码、未重建/重装 HAP、未操作设备/Host**；最终 HAP/sha/mtime 未变。`composer-model.ts` 与 `NativeWorkspacePage.ets` 在 feat `7273ad1` 后未动。

## 4. 设备证据（20 JPEG + 20 XML dump；20/20 1320×2232、20/20 sha256 互异；全是最终 HAP build 3）

设备 `dsh_remote_api26`（127.0.0.1:5555），HarmonyOS 7.0.0 / API 26，1320×2232 px / 440×744 vp，深色单栏。原文逐张时间线见 `ui-evidence-summary.txt` 与 `device-facts.txt`；可用 `node ui-reader.mjs ui-final-XX.xml` 复读 dump 文本。**表中 `final-XX` 时间是截图/捕获时间（不是点击时间）；Host `model/selection` 事件时间：A High 00:58:35.276 +08（build2；对应捕获 final-04 00:58:38）、B Low 00:59:55.679 +08（build3；对应捕获 final-04 00:59:59）；A prompt 点击 01:01:08.748 → Host `user/message` seq10 01:01:09.095（N-L11）。** 摘要：

| 捕获 | 事实 |
|---|---|
| `final-01` 00:59:44 | 最终 HAP 冷启动列表：24 会话 / Host 项目 2 / 未分组 18；same-name 项目 3 会话 / 空对话 2；刷新于 00:59 · 47 ms。 |
| `final-02` 00:59:50 | 打开 B（`session-a2962f22…`）：事件 4；chip `vigo-dsv41-flash · High`（打开时重读 catalog，显示真实默认 High）。 |
| `final-03` 00:59:53 | B 弹层：`当前：vigo-dsv41-flash · High（默认/未记录）`；6 行选项（默认/Low/Medium/High 当前/Xhigh/Max）；**当前高亮在 High 行（catalog.default 对应行）**；副标题明示 Host 可能同时保存为默认；底注明示仅显示 Host 目录、不读写 API Key/凭据、不自动重试。 |
| `final-04` 00:59:59 | B 点 Low（option-1）→ 单次 `session/selectModel` 受理；弹层关闭；事件 5；chip Low；注记「已切换：vigo-dsv41-flash · Low（Host 已确认；会话级）」。Host：B next=Low（`model/selection` seq4 事件 00:59:55.679 +08）；默认 High→Low 还原。B projcache 落盘 mtime 01:00:00.687 +08（捕获 final-04 约 00:59:59 后约 1.7 s；随后 final-06/07 显示会话记录 Low）。 |
| `final-05` 01:00:07 | 返回列表：24 / 2 / 18；空对话 2；刷新于 01:00 · 30 ms。 |
| `final-06`/`final-07` 01:00:11/14 | 重开 B：事件 5；chip Low；弹层 `当前：Low（会话记录）`，Low 行「当前」。 |
| `final-08`/`final-09` 01:00:23/26 | 打开 A（默认此时 Low）：事件 5；chip **High**；弹层 `当前：High（会话记录）`，High 行「当前」→ 会话记录独立于全局默认。 |
| `final-10` 01:00:33 | force-stop 01:00:28.865 + 冷启动；列表 24 / 2 / 18；刷新于 01:00 · 52 ms；空对话 2。 |
| `final-11`–`final-14` 01:00:37–51 | 冷启动后 B=Low（弹层会话记录）、A=High（弹层会话记录）→ 会话级选择跨重启保持。 |
| `final-15` 01:01:04 | A（High）输入 `请只回复：P2-04C 模型选择通过。`（19 字，TextArea focused）；**系统键盘弹起、页面 RESIZE**：chip High 仍在输入框上方可见，输入框/发送/底部草稿注记与 Toggle 均可见；Toggle 本机保存 **OFF**（dump `checked=false`）；`发送` 可用。 |
| `final-16` 01:01:15 | 01:01:08.748 点发送一次；5–7 s 内已完成：事件 **23 / 用户 1 / 助手 1 / 隐藏 21**；用户气泡；`思考过程 · 105 字` 折叠；助手回复 `P2-04C 模型选择通过。`；chip High；输入清空、发送禁用。未截到流式/停止态（回复很快完成）。 |
| `final-17`/`final-18` 01:01:29/34 | 列表：24 / 2 / 18；A 标题 `P2-04C 模型选择通过`；空对话 1；刷新于 01:01；第二次 force-stop 01:01:29.945 + 冷启动后同。 |
| `final-19`/`final-20` 01:01:41/44 | 冷启动后重开 A：标题/事件 23/1/1/0/21/思考 105 字/回复均恢复；chip High；输入空、发送禁用；最终停在列表（24 / 2 / 18；空对话 1；无草稿、无发送）。 |

补充设备事实：
- 模型行在键盘弹起时仍可见（`final-15`）；深色单栏 440vp 下弹层与选项渲染正常（`final-03`/`07`/`09`/`12`/`14`）；**Max 行在 440vp 弹层底部被部分裁切**（dump：`model-option-5` 高 100 px vs 其余 160 px；maxHeight 330vp 的 Scroll 内，需滚动）；未设备滚动验证 Max/Xhigh 选择（Xhigh 完整可见）。仅一个 provider/model，无多组/多模型布局测试。
- 未做：Preset/排队/附件/图片/语音/`@`/`/`/编辑重发/再生成/分叉/引用；外接键盘、真实 IME composition、旋转/浅色/大字体/TalkBack、A/B 快切；多行**发送**（切片的发送是单行 19 字，输入/键盘避让仅此场景）；停止/流式态/发送中瞬态未捕获；失败分支未设备注入（见 §6）。
- 本切片未改草稿保存逻辑；`final-15` 显示 Toggle OFF；未输入草稿持久化、未点清除；发送后未触发本机保存；最终无草稿残留。

## 5. Host 事实与副作用（必须完整披露；详见 `host-facts.txt`、`host-diff.json`）

- **实际写 RPC（全部来自 App UI；probe 脚本只读）**：`session/selectModel` **2 次**（A High：build 2 中间版，Host 事件 00:58:35.276 +08 / 捕获 final-04 00:58:38；B Low：build 3 最终版，Host 事件 00:59:55.679 +08 / 捕获 final-04 00:59:59）+ `session/prompt` **1 次**（A，build 3 最终版 01:01:08.748 tap；Host user/message seq10 01:01:09.095）；**没有** stop/cancel、create、rename、archive、pin、workspace 写、附件上传、删除。无自动重试。
- **归因（不要写成 final HAP 全部造成）**：
  - **build 2 中间版**：A 选 High（A `model/selection` seq4 事件 00:58:35.276 +08；A log 431→557 B、projcache 3550→3615；默认 High；Host 配置/凭据存储 56641→57043 B；`profiles/web/cordis.patch.yml` 1462→1463 B）。7 张 build2 截图全部丢弃。`build2-mid-state.txt` 记录作者 TEMP 清单在 00:58:44.664 +08 的中态（仅大小，无凭据 hash）。
  - **build 3 最终版**：B 选 Low（B `model/selection` seq4 事件 00:59:55.679 +08；B log 431→556 B、projcache 3550→3614；默认 High→Low 还原、profile patch 回到 1462 B）；A 发送一次（A log 557→26435 B → 23 events / 1 user / 1 assistant；A projcache 3615→28798 B；A `request/header` config `{np, vigo-dsv41-flash, reasoningEffort:"high"}`、`adapterDefaults {maxTokens:true}`；`turn/end` completed；A 标题/blank/updatedAt 变化）；所有 `final-01..20` 捕获来自 build3。Host 配置/凭据存储最终 58249 B（app 不读取；作者 TEMP home 清单在进程内读取并哈希 sha256+size 用于变更检测，含 `.credentials.yaml`；内容未打印/复制/解析进仓库、hash 未提交；仅 %TEMP%，未保留于 repo）。
- **快照**（`host-before.json` 00:58:09.319 +08、`host-after.json` 01:01:50.511 +08；仅脱敏 `session/list` 行 + `workspace/follow` 基线，无凭据）：24→24 会话；2→2 项目；`workspaceEqual=true`（归档/置顶均 `[]`）；`sessionsEqual=false`，仅 A/B 两行变化：**A** title `null→P2-04C 模型选择通过`、blank `true→false`、projectionsAsOfSeq `3→22`、updatedAt `1797600761919→1797613269095`；**B** 仅 projectionsAsOfSeq `3→4`。其余 22 行完全一致。
- **目录/投影/事件**：目录初始 `{np, vigo-dsv41-flash, low}`；build2 后 High；build3 B Low 后回到 **Low**（与切片开始相同）。A asOfSeq 22：`lastUsed=High, next=High`；B asOfSeq 4：`lastUsed=null, next=Low`。A 23 records：seq4 `model/selection` high；seq10 `user/message` source.kind=user（rpcId UUID，clientTimeZone Asia/Shanghai）；seq15 `request/header` high；seq19 `assistant/message`；seq21 `turn/end completed`；seq22 title。B 5 events、0 user/0 assistant：seq0 `permission/preset`、seq1 `sandbox/mode`、seq2 `approval/policy`、seq3 `session/end-seed`、seq4 `model/selection` low（**不是「仅 model/selection」**；MF-1 修正）。
- **home 变化（作者 TEMP 清单；清单 JSON 不复制进证据）**：A session log 431→26435 B、A projcache 3550→28798 B、B session log 431→556 B、B projcache 3550→3614 B；Host 配置/凭据存储（`home/.credentials.yaml`；可能含 API key 与 Host 默认/模型状态；app 不读取；作者 TEMP home 清单为变更检测在进程内读取并哈希 sha256+size，未打印/复制/解析内容，hash 未提交、仅存 %TEMP%）56641→58249 B；`profiles/web/cordis.patch.yml` 最终字节回到测试前；57 文件清单中其余文件无变化。
- **口径**：不得写「零 Host 写入/数据完全未变」；准确口径为：2 次 selectModel + 1 次 prompt 由 App UI 写入；A/B 会话日志/投影缓存、A 标题与 blank/updatedAt、Host 配置存储变化；全局默认曾 High、最终还原 Low；无消息写入 B、无归档/置顶/workspace 变更、无 create/rename/stop；`.credentials.yaml` **app 不读取**；作者 TEMP 清单在进程内读取并哈希（sha256+size，含 `.credentials.yaml`，仅 %TEMP%、未提交/未保留 repo；内容未打印/复制/解析进仓库），不声称其具体变化原因仅为默认模型。**不得把 build2 的 A High/默认 High 写成 final HAP 造成。**
- **复核时运行时观察（非本切片缺陷；不归因 P2-04c）**：red 于约 01:17 +08 只读 stat 见 `.credentials.yaml` 已从作者 after 的 58249 B 变为 **58651 B / mtime 17:08:00.578Z**（晚于作者证据窗口 17:01:50Z）；未读内容；A/B log 仍 26435/556 B、profile patch 1462 B、workspace hash 与 after 一致、home 仍 57 文件；不据此改判作者 01:01:50 的 58249 B 事实（见 `host-facts.txt` / red `host-check.txt` F-3）。

## 6. 限制 / 未验证 / 保留低项（N-L1–N-L11，全部非 must-fix 低项/保留；MF-1/MF-2 已修，N-L10 doc/test-only 降级）

- **N-L1（错误文案引用条件按钮）**：`selectModel` 失败/不确定分支显示「请用『重读模型状态』确认…」；实际按钮标签为 **「重读」**（`#model-state-retry`；a11y「重读当前会话模型状态」），且只在 `modelReadState==='failed'` 渲染；自动重读成功→`ok`，按钮隐藏。自动重读已执行、以当前行/回执为准；仅错误路径文案不精确，**未设备注入**。
- **N-L2（目录默认缓存）**：成功选择后本会话的 `modelCatalog.defaultChoice` 仍是打开时读取的值，直到下次 openHistory 强制刷新；已选会话的 chip 用 Host 回执/记录值，不受影响；对未记录会话的显示依赖下次打开时的刷新（build3 已用 open 强制刷新修复实测缺陷）。**失败路径补充**：若 catalog 已 loaded，后续强制刷新失败会保留旧 loaded/options/默认；overlay 同时显示错误+重试+旧选项；chip 在已有 label 时不提示目录错误（未设备注入；低项）。并发/多客户端更改默认未测。
- **N-L3（选项布局/滚动）**：440vp 下「Max」行在弹层底部被部分裁切（`model-option-5` 高 100 px vs 其余 160 px；Scroll maxHeight 330vp），未设备滚动/点选 Max/Xhigh；仅单 provider/单 model，多组/多模型/空目录未设备实测；`failures` 真实形状见 N-L10（忽略）。
- **N-L4（失败分支与页面竞态；仅代码审查）**：业务拒绝（如 `session/model-unavailable`）、传输失败/超时/结果未知、缺 `selected`、目录读取失败/空、投影读取失败/畸形 **未设备注入、未截错误态**；**只有纯 helper（`composer-model.test.ts` 12 项）有单测；页面级单飞/token/会话切换/迟到回读无页面级单测、未设备注入，仅代码审查**。保留窗口（低项；需故障/延迟/快速操作，未设备复现）：(a) `backToList` 不重置 `historySessionId` 与 `modelSelectingKey`，在途 A 成功回执仍满足 `sessionId === historySessionId`，可应用状态/注记（列表上不可见），若期间重开同一 A 可覆盖新状态/关闭新弹层；(b) `selectModelOption` 在 sessionId guard **之前**执行 `modelSelectingKey=''`，A 旧回执可清掉 B 正在进行的 selectingKey，允许 B 再发一次 selectModel；(c) `openHistory` 清 `modelSelectingKey` 且无 per-selection 操作 token，同会话回退/重开并快速再次点选时旧回执可后到覆盖新选择。修复需 HAP 重建；本切片保留低项，不改码。
- **N-L5（范围缺口）**：Preset、排队/pending/steer、附件/图片/语音/文件、`@`、`/`、编辑/再生成/分叉/引用、多行发送、停止/流式态、外接键盘、真实中文 IME、旋转/浅色/大字体/TalkBack、A/B 快切、返回/遮罩/系统返回关闭弹层逐项设备验证均未做/未测；P2-04 完整与 P1-05 均未通过；P2/P1-05 框仍 `[ ]`；不默认 native。
- **N-L6（中间版/捕获）**：build2 中间 HAP（`ad11931b…`）曾安装并写 Host（A High/默认 High）、产生 7 张已丢弃捕获；其 stale-default 缺陷已在 build3 修复并由 `final-02/03` 验证（B 正确显示默认 High）。build2 HAP/截图未保留；所有最终捕获都是 build3。若复现/审计，只能按 build3 源码与 HAP 对账；build2 不应被引用为最终 HAP。
- **N-L7（Host 默认副作用/配置存储）**：`session/selectModel` 按 contract 除会话级记录外，Host 还会后台保存默认模型；本次默认曾 High、后由 B Low 还原 Low；`profiles/web/cordis.patch.yml` 一度 +1 B 后还原；Host 配置/凭据存储大小变化（含凭据材料；app 不读取；作者 TEMP 清单在进程内哈希 sha256+size 用于变更检测，内容未打印/复制/解析；hash 未提交）。弹层副标题已明示「Host 可能同时保存为默认」；不声称影响仅限本会话。A/B 无「更改默认」独立开关；如未来需要只改会话不改默认，需 Host 能力/新切片。复核时 red 只读 stat 见 `.credentials.yaml` 58651 B / mtime 17:08:00.578Z（晚于作者窗口；未读内容；不归因 P2-04c；见 §5）。
- **N-L8（无流式/停止捕获）**：High 回复在 5–7 s 内完成，`final-16` 已是 completed；未捕获思考流式或停止按钮态。`思考过程 · 105 字` 由既有 P2-03 阅读器展示，非本切片新逻辑。
- **N-L9（无障碍）**：chip/选项设了 accessibilityText，但未做 TalkBack 实测；dump 中主要文本可见；不宣称无障碍验收。
- **N-L10（`failures` 真实形状未实现；doc/test-only 降级，非 must-fix）**：真实 Host/DSH rc.3 `models/catalog.failures` 为 `{id,name,message}[]`（本次实测 `[]`）；本切片 `composer-model.ts` 的遗留 `failures:number` 只接受 number，真实非空数组被忽略（恒 0、失败对象丢弃、UI 不读/不展示、无失败 UI）。单测已改为用真实 failure 对象数组断言返回 0 并注明 N-L10；**不改源码/HAP（保 build3 血统）**；真实非空 failures 诊断留待后续。
- **N-L11（文档精度；已在本修正提交修正）**：A High/B Low 的「tap 00:58:38 / 00:59:59」实为捕获时间，Host 事件时间为 **A seq4 00:58:35.276 +08 / B seq4 00:59:55.679 +08**；README「无记录时高亮默认行」改为 catalog.default 对应行；N-L1 实际按钮标签「重读」；「其余 57 文件清单中无变化」→「57 文件清单中其余文件无变化」；host-facts「B stays 空对话 1 of 2?」清理；final-04 捕获后 B projcache 约 1.7 s 后落盘（非矛盾）。归因不变。

## 7. 红队独立复核

- **red 首轮（2026-12-19 01:22 +08；red-verifier；只读；对象 HEAD `3553b9f` / feat `7273ad1` / HAP `bc15422a…`；未 commit）**：**条件性通过（有保留，仅切片）：代码/设备/Host/构建证据独立复核通过；2 项 doc-only must-fix 待作者修正（MF-1 B 5 条事件措辞；MF-2 `.credentials.yaml` 读取/哈希声明）；无源码/HAP/设备 must-fix；MF 修正并重核后关闭。**
  - 独立计数：224/224 单测（23 文件；focused 12/12）；logic 17/17 + 1 finding（F-1 `failures` 真实形状 → N-L10 doc/test-only 降级）；evidence 14/14（20 JPEG 逐张目视 + 20 dump）；host 13/13；hash 9/9（55 rows/56 files、blob/LF/历史 manifest/HAP）；static 10/10 + 8 doc findings；red leak pass=true（1698 repo text / 0 known-secret / 0 high-risk / 0 new path / 20 图 20/20 unique；未读 `.credentials.yaml` 内容）。
  - **MF-1（doc-only，已修）**：B 5 events 实为 3 setup + session/end-seed + model/selection low；README §5、host-facts 已改，并扫描同类措辞。
  - **MF-2（doc-only，已修）**：作者 TEMP home 清单在进程内读取并哈希 `.credentials.yaml`（sha256+size，仅 %TEMP%、未提交）；app 不读取；已在 README/host-facts/host-diff(.cjs/.json)/leak-scan(.cjs/.txt)/acceptance/caps/workspace/manifest 全量改正。
  - **N-L10（原 F-1；doc/test-only 降级）**：`failures` 真实形状 `{id,name,message}[]` 被忽略（恒 0、无 UI）；文档/测试已改，源码/HAP 未动。
  - **N-L11 低项（已修）**：时间、高亮、按钮标签、57 文件、host-facts 问号、projcache 落盘延迟；N-L1/N-L2/N-L4 已按 red 补正/收窄（含保留竞态窗口）。
  - 详见 `red-audit/review.md`、`logic-check.txt`、`evidence-check.txt`、`host-check.txt`、`hash-check.txt`、`static-check.txt`、`leak-audit.*`；`hash-check.txt`/`static-check.txt` 为 `3553b9f` 作者时点快照。
- **red 终稿轻量重核（2026-12-19 01:29 +08；对象 fix HEAD `5afa9dd`；`recheck.mjs` 9/9 pass）**：**通过（有保留，仅切片）；未决 must-fix 0；MF-1/MF-2 已关闭；N-L10 doc/test-only 接受；N-L1–N-L11 低项/保留；非 P2-04/P1-05 完整；P2 六框/P1-05 框 `[ ]`；不计完成。** 独立：224/224（23 文件）、focused 12/12；red leak 终稿 1702 repo text / 52 P2-04c text / 78 scope / 20 图 / 0 known-secret / 0 high-risk / 0 new user path / 20/20 unique；app 源码/HAP/20 JPEG/20 XML 零变更；HAP `bc15422a…`/3,870,127 B/00:59:35.123 未变。red-audit **18 文件**（新增 `recheck.mjs`/`recheck.txt`；更新 `review.md`、`leak-audit.json/.txt`、`recheck.mjs`）；P2 row 锚点 `...013x...`→`...01:28...` 由 red 修正（doc-only）。详见 `red-audit/review.md`、`red-audit/recheck.txt`。
- **lead 收口 `97abb8b124c4ba447e1face36c07dad5f6eab41f`（2026-12-19 01:31:59 +08；11 files +163/−89）**：仅 docs/evidence/manifest（README/§4U.5/caps §22/workspace 行/ledger/top/P2 row/§0 + manifest 重算 + 作者 leak 复跑）；**无 app 源码/tests/HAP/设备/Host/20 捕获/red-audit 内容变更**；red-audit 18 文件原样纳入；manifest **74 rows / 75 files**（56 author + 18 red + manifest 自身；closure 时点历史）；待 final record。
- **red lead-closure 最终轻量只读检查（2026-12-19 01:33 +08；对象 `97abb8b`；`closure-check.mjs` 8/8 pass）**：**closure checked, PASS（结构性）；无源码/HAP/设备/red-audit must-fix；D-1（closure 文档写 01:34 而实际 01:31:59；SHA/stat 待回填）→ 已在 final record 修正/回填。** 核：closure manifest 74 rows/75 files、75/75 HEAD blob=worktree、55/55 非 JPEG LF/0 CR、20 JPEG/20 XML、anchor/boxes/design 通过；app/tests/HAP/20 捕获自 5afa9dd 零变更。
- **终稿记录（本提交；final record；docs/evidence/manifest-only；无 app 源码/tests/HAP/设备/Host/20 捕获/red-audit 内容变更）**：**D-1 已修**（closure 时间统一 `2026-12-19 01:31:59 +08`；closure SHA/stat `97abb8b124c4ba447e1face36c07dad5f6eab41f` / 11 files +163/−89 回填）；red-audit **20 文件**原样纳入（closure 18 + 新增 `closure-check.mjs/.txt`；更新 `review.md`；closure 时 18/74/75 为历史事实）；**final manifest 76 rows / 77 files**（56 author + 20 red + manifest 自身）；red 终稿重核 9/9 + closure check 8/8；MF-1/MF-2 已关闭；未决 must-fix 0；N-L10 doc/test-only 接受；N-L1–N-L11 低项/保留；作者 leak 19 text / 0 high-risk / 1 baseline；**P2 六框/P1-05 框 `[ ]`；不计 P2-04/P1-05 完整；不默认 native；Web 未改；本提交 SHA/stat 见 git log。**

## 8. 提交链与证据清单

- 基线：`103eaf426c6763452defb5dd33b46403006dd138`（P2-04b final record，2026-12-19 00:53:35 +08）。
- feat：`7273ad116f701556eb863e30ee6d0744d0281494`（2026-12-19 01:03:32 +08；**3 files +1198/−1**；`composer-model.ts` 484 行（新增）、`NativeWorkspacePage.ets` +511/−1、`composer-model.test.ts` 203 行（新增））。
- 作者 docs/evidence：`3553b9fa2ca4eb2ae15b552ad4f29ba90b98b6ee`（2026-12-19 01:05:13 +08；59 files +1637/−1；含 55 author 文件 + manifest；red 首轮对象）。
- red 首轮 artifacts：`artifacts/native/P2-04c/red-audit/` 16 文件（review.md + unit/focused/logic/evidence/host/hash/static/leak）；red 在 `docs/native-acceptance.md` 的 top/§4U.4 red notes。
- **修正提交 `5afa9dd85b06595b110c8af7548b9ae96daa0cdc`**（2026-12-19 01:28:15 +08；35 files +2812/−364；`docs(native): fix P2-04c review findings and downgrade failures diagnostics`）：MF-1/MF-2/N-L10/N-L11 文档修正 + `composer-model.test.ts` failures 真实数组断言（test-only；224 总数/12 focused 不变）+ `build2-mid-state.txt` + 原样纳入 red-audit 17 文件（含 `recheck.mjs`）+ 重生成 `unit-tests.txt`/`composer-model-focused.txt`/`host-diff.json`/`leak-scan.txt`/`manifest.txt`（73 rows/74 files = 56 author + 17 red）；**无 app 源码/HAP/设备/Host/20 捕获变更**。
- **red 终稿轻量重核**：2026-12-19 01:29 +08；`recheck.mjs` 9/9 pass；224/224、focused 12/12；MF-1/MF-2 关闭；未决 must-fix 0；red-audit 18 文件（新增 `recheck.txt`，更新 `review.md`、`recheck.mjs`、`leak-audit.json/.txt`）；red leak 终稿 pass=true。
- **lead 收口 `97abb8b124c4ba447e1face36c07dad5f6eab41f`**（2026-12-19 01:31:59 +08；11 files +163/−89；`docs(native): close P2-04c model and reasoning picker slice`）：仅 docs/evidence/manifest（README/§4U.5/caps §22/workspace 行/ledger/top/P2 row/§0 + manifest 重算 + 作者 leak 复跑）；red-audit **18 文件原样纳入**；manifest **74 rows / 75 files**（56 author + 18 red + manifest 自身；closure 时点）；**无 app 源码/tests/HAP/设备/Host/20 捕获/red-audit 内容变更**。
- **red lead-closure 最终轻量只读检查**：2026-12-19 01:33 +08；`closure-check.mjs` 8/8 pass；D-1（closure 文档时间 01:34→实际 01:31:59；SHA/stat 待回填）已在 final record 修正；red-audit **20 文件**（closure 18 + 新增 `closure-check.mjs`/`closure-check.txt`；`review.md` 更新；`recheck.txt`/`leak-audit.*`/hash/static 保留时点记录）。
- **终稿记录（本提交；final record）**：**D-1 已修**（closure 时间 `2026-12-19 01:31:59 +08`；closure `97abb8b124c4ba447e1face36c07dad5f6eab41f` / 11 files +163/−89 回填）；red-audit **20 文件**原样纳入；**final manifest 76 rows / 77 files**（56 author + 20 red + manifest 自身；closure HEAD 74/75 为历史）；无 app 源码/tests/HAP/设备/Host/20 捕获/red-audit 内容变更；作者 leak 复跑 19 text / 0 high-risk / 1 baseline；不计完成；**本提交 SHA/stat 见 git log**。
- 证据目录：`README.md`、`build.txt`、`hap-facts.txt`、`device-facts.txt`、`ui-evidence-summary.txt`、`host-facts.txt`、`host-diff.cjs/.json`、`host-before.json`、`host-after.json`、`build2-mid-state.txt`、`unit-tests.txt`、`composer-model-focused.txt`、`ui-reader.mjs`、`leak-scan.cjs/.txt`、`final-01..20.jpeg`、`ui-final-01..20.xml`、`manifest.txt`、`red-audit/*`。
