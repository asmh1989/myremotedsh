# P2-04d — Composer Agent Preset 选择切片（实验预览；不勾 P2/P1-05）

> **状态：终稿记录（本提交；final record；docs/evidence/manifest-only + 纳入 red-audit closure-check 2 文件；无 app 源码/tests/HAP/设备/Host/21 捕获/red-audit 内容变更；本提交 SHA/stat 见 git log）。** lead 收口 `bd44dca737d3e5bbde4cc7b9dbc4bbe8803fef24`（2026-12-19 01:58:56 +08；11 files +609/−25）已回填；red closure check 02:00 **PASS（4/4；无 D-1）**；red 首轮 01:50 must-fix 1（MF-1 仅 home-stat dash-encoded 路径卫生）+ F-2/F-3 low → 作者 fix `f07326c` → red 重核 01:57 **通过（有保留，仅切片；MF-1 关闭；F-2/F-3 关闭；无剩余 must-fix；R-L1 low 保留；D-L1–D-L10 接受）**；red-audit **17 文件**（首轮 10 原样 + recheck 5 + closure-check 2）；**manifest 83 rows / 84 files = 66 author + 17 red + manifest**；仅切片；不计完成。 red 首轮 01:50：must-fix 1（MF-1 仅 home-stat dash-encoded 路径卫生）+ F-2/F-3 low（无源码/HAP/设备/Host must-fix）→ 作者 fix `f07326c` 修复；**red 定向重核 01:57 通过（有保留，仅切片；MF-1 关闭；F-2/F-3 关闭；无剩余 must-fix；R-L1 low 保留；D-L1–D-L10 接受）**；red-audit **15 文件**（首轮 10 原样 + recheck 5）；**manifest 81 rows / 82 files = 66 author + 15 red + manifest**；待 red closure check 与 final record；不计完成。 本切片在 P2-04c 模型与推理等级选择之上，按 Host 能力增加 **Agent Preset 选择**（P2-04 的「按能力增加模型、Preset、推理参数和排队」中的 **Preset** 部分）；**排队、附件/图片/语音、`@`、`/`、编辑/再生成/分叉/引用、多行/外键/IME 等未做**。**不是 P2-04 完整；不是 P1-05 完整；不默认 native；Web/dsh-Go 未改。**
>
> 基线 HEAD `5091f3a1dc41763dcbaf3c207adf802343cfdc73`（P2-04c final record，2026-12-19 01:36:13 +08）；feat `e4cff2c799e7b6c33c642deeb3f30a2660606338`（2026-12-19 01:45:31 +08；3 files +1176/−1；`feat(native): add Host-capability agent preset picker`；父 `5091f3a`）；作者 docs/evidence `437a89de17eba3b346b9b93c80de19fb56aaf516`（01:46:26；70 files +4391）；作者 fix `f07326c12a0d11f85cb57e653ab410be2caaece0`（01:55:09；25 files +1249/−106）；lead 收口 `bd44dca737d3e5bbde4cc7b9dbc4bbe8803fef24`（01:58:56；11 files +609/−25）；red closure check 02:00 PASS（4/4；无 D-1）；本提交为终稿记录（final record；red-audit 17 原样；manifest 83/84；本提交 SHA/stat 见 git log）；本切片提交链见 §8。

## 1. 范围与结论口径

本切片只做 **Preset 选择**，不重做 P2-04c 的模型/推理等级，也不改 P2-04a/b 的发送、停止、草稿。已实现并在模拟器验证（最终 HAP `350adccb…`，仅一次构建/一次安装）：

- Composer 输入框上方新增 `Preset <当前> … 更改` 行（`#composer-preset-row` / `#composer-preset-chip`），位于既有模型行上方；点整行打开底部弹层 **「Agent Preset」**。
- 目录来自只读 `agentPresets/list`：真实 Host 返回 5 个 Preset，按 `order` 排序：`standard`（默认）、`chat`、`ptc`、`minimal`、`cordis`；**实测行只有 `id` / `order` / `isDefault`，没有 `name` / `description` / `broken`**。因此 UI 以稳定 id 作为标签（不编造显示名）、显示「默认」标记与 id 明细，并注明「本机实测仅返回 id/顺序/默认（无显示名）」。
- 当前值来自只读 `session/projections`：`values.agentPreset`（会话记录，`null` 表示未记录→目录默认）与 `values.agentPresetSelectable`（布尔）。真实：A（已开始首轮）`standard` + `selectable=false`；B（空白）`standard` + `selectable=true`。
- 仅当投影读到布尔 `agentPresetSelectable=true` 且该行不是当前/不在 `broken` 时才允许点击发送**一次** `agentPresets/select`（精确参数 `{ agentId: <sessionId>, agentPreset: <id> }`；`agentId` 是该 Host 方法的 Agent wire lookup）；单飞、**不自动重试**。
- 成功只认 Host 回执：`agentPresets/select` 返回**该请求的 committed id** 才应用；成功后关闭弹层并显示「已切换：<id>（Host 已确认；会话级）」。回执非字符串/空/与请求不一致、业务拒绝、传输或调用异常均不伪报成功，自动**重读** `session/projections` 并保留错误说明。
- 会话已开始首轮（`agentPresetSelectable=false`）时：chip 显示 `<id> · 已锁定`；弹层显示「已锁定：会话已开始首轮（Host agent-preset/locked）」，所有非当前行显示「锁定」并阻止发送；当前行只读。未知状态（投影读失败/无布尔标记）同样只读，绝不写入。
- 每次打开会话与每次打开弹层都重读 `agentPresets/list` 与 `session/projections`（锁定状态/目录可能已变）；系统返回/关闭按钮/遮罩关闭弹层（均已设备验证：Back 关闭、遮罩点击关闭；A 锁定行点击无写入）。
- 设备真实闭环：B（空白、`standard` 可切换）选 `chat` → Host 事件 seq5 `agent-preset/selected {"agentPreset":"chat"}`（01:41:38.721）→ 再选回 `standard` → seq6（01:41:52.150）→ 第二次冷启动后仍为 `standard` 且可切换；A（已开始首轮、`standard` 锁定）保留 High 模型与既有消息，锁定行点击/返回/遮罩无任何 Host 事件。
- **与 P2-04c 的关系**：本 HAP 也包含 P2-04c 的模型/推理行（设备捕获中模型 chip 仍显示 `vigo-dsv41-flash · Low`（B）/`· High`（A）作为回归可见性）；本切片**没有**调用 `session/selectModel`、`models/catalog` 也不由 Preset 逻辑读取；P2-04c 的 HAP/证据保持历史不变。

## 2. 设计与数据流

新增纯逻辑 `app/entry/src/main/ets/core/composer/composer-preset.ts`（2 个常量、5 个接口、16 个 helper；无传输/存储/凭据代码）：
- `parsePresetRoster`：校验 `{presets:[...]}`；跳过非法/重复行；按 Host `order` 稳定排序；缺 `order` 的行按响应位置回退；`name`/`description`/`broken` 可选裁剪；`isDefault` 只认 `true`。
- `parsePresetStateProjection`：读 `values.agentPreset`（`null`/缺省→空=未记录；非字符串/空白→未知）与 `values.agentPresetSelectable`（仅布尔为已知）；没有布尔值→`known=false`（只读）。
- `defaultPresetId` / `effectivePresetId` / `presetLabel` / `presetSelectOptions` / `presetOptionDisabled` / `presetLockText` / `presetRowDetail` / `presetStateValueText`：默认行、当前行、锁定/不可用/未知、显示 fallback、状态文案。
- `buildSelectPresetArgs`：只产生 `{ agentId, agentPreset }`（空/超长 id 返回 null，不发送）；`parseSelectPresetValue`：只接受非空字符串（超长/空白/对象→null）。

页面（`NativeWorkspacePage.ets`）：Preset 行 + `PresetPickerOverlay` 底部弹层；`openHistory` 重读 roster/投影；`openPresetPicker` 每次重读；`selectPresetOption` 单飞 + `presetSelectionToken` / `presetStateToken` / `presetRosterToken` 守卫（会话切换、返回、页面消失、迟到回读不覆盖新状态；选前使在途投影读失效）；失败/异常调用 `refreshPresetState` 对账；`backToList`/`aboutToDisappear`/返回键清理与失效；遮罩/关闭按钮/系统返回关闭；抽屉底注更新为「…Agent Preset 已接入；附件、排队等待后续」。没有新增凭据读取/存储/传输代码，没有自动重试。

## 3. 构建 / 安装（1 次构建、1 次安装、2 次冷启动；仅 build 1 且为最终）

- 环境：`scripts/env/activate.ps1`（HarmonyOS 7 / API 26）；工作目录 `app`；命令 `hvigorw assembleHap --mode module -p product=default -p buildMode=debug --no-daemon -p properties.enableSignTask=false`。
- **build 1（唯一构建，最终）**：2026-12-19 01:40:18.432–01:40:30.928 +08；exit 0；`BUILD SUCCESSFUL in 11 s 782 ms`；33 tasks：17 executed / 16 up-to-date；`CompileArkTS` 8 s 564 ms。**没有失败构建、中间 HAP 或废弃捕获。**
- HAP：`app/entry/build/default/outputs/default/entry-default-unsigned.hap`；**3,969,243 B**；mtime **2026-12-19 01:40:30.811 +08**；sha256 **`350adccb518e409e44d3dc85c96e130b7358872f40d84fba8c2931b7dd847950`**。9 条既有 ArkTS warning（同一批文件；NativeWorkspacePage 的两条行号从 P2-04c 的 787/796 变为 829/838）+ 既有 `No signingConfig`；无新 warning/ERROR/FAILED。设备验证后未再构建/安装，HAP sha/大小/mtime 未变。
- 安装 1 次：01:41:14.842–01:41:15.439 +08；exit 0；bm `updateTime 1797615674531` = 01:41:14.531 +08。冷启动 #1 请求 01:41:15.655；Mission #209 / `state #FOREGROUND`。冷启动 #2 在捕获 12（01:42:24.950）之后、13（01:42:30.671）之前执行；01:43:33 `aa dump` 仍 Mission #209 / FOREGROUND。切片开始时安装的是 P2-04c 最终 HAP `bc15422a…` / 3,870,127 B / 00:59:35.123，已被本 HAP 替换一次。

## 4. 设备证据（21 JPEG + 21 XML dump；21/21 为 1320×2232；17 个唯一 JPEG/XML，4 对预期无变化重复）

设备 `127.0.0.1:5555`（emulator；HarmonyOS 7.0.0.107 (SP8DEVC00E999R4P11)；1320×2232 = 440×744 vp；深色单栏）。21 个捕获（01–21；`final-*.jpeg` + `ui-final-*.xml`，明细/哈希/时间见 `ui-evidence-summary.txt`）：

1. 冷启动列表：24 会话（Host 项目 2 + 未分组 18；项目组内 3 会话 / 空对话 1）；A 标题 `P2-04C 模型选择通过`；B `新会话`。
2. 打开 B：Preset `standard`；模型 chip `vigo-dsv41-flash · Low`；事件 5/0/0/0/5。
3. 打开 Preset 弹层：`当前：standard（会话记录；可切换）`；`可切换：会话尚未开始首轮`；5 行 `standard`(默认/当前)、`chat`、`ptc`、`minimal`、`cordis`。
4. 点 `chat`：弹层关闭；chip `chat`；`已切换：chat（Host 已确认；会话级）`；事件 6/0/0/0/6；Host seq5。
5. 重开弹层：`当前：chat（会话记录；可切换）`；`standard` 可选、`chat` 当前。
6. 点 `standard`：chip `standard`；`已切换：standard（Host 已确认；会话级）`；事件 7/0/0/0/7；Host seq6 恢复。
7. 重开弹层：`当前：standard（会话记录；可切换）`；`chat` 可选；关闭后返回列表（24 会话：Host 项目 2 + 未分组 18；项目组内 3 会话/空 1；A/B 标题不变）。
8. 打开 A（已开始首轮）：chip `standard · 已锁定`；模型 High；事件 23/1/1/0/21；既有思考/回复保留。
9. 打开 A 弹层：`当前：standard（会话记录；已锁定）`；`已锁定：会话已开始首轮（Host agent-preset/locked）`；4 个非当前行均为「锁定」。
10. 点击 A 的 `chat` 锁定行：**UI 字节级不变**（捕获 10 与 11 的 JPEG+XML sha256 相同）；弹层保持、无错误、无写入；Host A 23 事件不变。
11. 系统 Back 关闭弹层，A 保留（捕获 12 与 09 字节相同）；再点「返回会话列表」。
12. 第二次冷启动 → 列表：24 会话（Host 项目 2 + 未分组 18；项目组内 3 会话/空 1）；A 标题、B 新会话保持。
13. 打开 B：chip `standard`、Low、事件 7；弹层 `当前：standard（会话记录；可切换）`；系统 Back 关闭（捕获 16 与 14 字节相同）；再 Back 回列表。
14. 打开 A：`standard · 已锁定`、High、事件 23/1/1/0/21；弹层锁定；点遮罩（660,400）关闭，A 保留（捕获 20 与 18 字节相同）；返回列表 → 最终 24 会话（Host 项目 2 + 未分组 18；项目组内 3 会话/空 1）。

- 重复捕获：`09=12`（Back 关闭后回到 A 打开态）、`10=11`（锁定行点击无变化）、`14=16`（Back 关闭后回到 B 打开态）、`18=20`（遮罩关闭后回到 A 打开态）。保留为真实前后对照，**不冒充不同视觉状态**；21 JPEG 中 17 个唯一。
- 捕获中包含 A 的既有测试对话（`请只回复：P2-04C 模型选择通过。` / `P2-04C 模型选择通过。`，属 P2-04c 证据）与 Host 模型 id；无凭据/令牌。证据文件：`ui-evidence-summary.txt`、`final-*.jpeg`、`ui-final-*.xml`、`ui-reader.mjs`、`capture.ps1`。

## 5. Host 事实与副作用（必须完整披露；详见 `host-facts.txt`、`host-diff.txt`、`home-stat-diff.txt`）

- 快照：`host-before.json` 01:41:10.604 +08；`host-mid-chat.json` 01:41:46.841；`host-after.json` 01:43:06.169。只读调用：`session/list`、`workspace/follow` 基线、`session/projections`、`session/events`、`agentPresets/list`、`models/catalog`。A 事件只存摘要（briefs），B 事件完整（空会话 setup + 两条 preset 事件）；路径 `%TEMP%` 脱敏；无凭据/token/cookie/owner URL。
- 会话：24→24（UI 列表：Host 项目 2 + 未分组 18；项目组内 3 会话 / 空 1）；workspace baseline 2→2 且逐字节相等；archived `[]`、pinned `[]` 不变；其余 22 行不变。A 行完全不变；B 行**仅 `projectionsAsOfSeq` 4→6**，title null / blank true / updatedAt 1797521656169 不变。
- A（已开始首轮；锁定）：before/mid/after 均 `asOfSeq=22`、`agentPreset="standard"`、`agentPresetSelectable=false`、events=23、modelSelection High；事件/投影/briefs 前后逐字节相同。**A 从未被 P2-04d 写入**（锁定点击、开合弹层、Back、遮罩均无事件）。
- B（空白；可切换）：before `asOfSeq=4`、`standard`、`selectable=true`、events=5；mid `asOfSeq=5`、`chat`、events=6；after `asOfSeq=6`、`standard`、events=7。新增事件恰为：seq5 `agent-preset/selected {"agentPreset":"chat"}`（1797615698721 = 01:41:38.721 +08）与 seq6 `agent-preset/selected {"agentPreset":"standard"}`（1797615712150 = 01:41:52.150 +08）。B 模型选择（lastUsed null、next low）、`agentPresetSelectable=true`、blank=true、投影键集（25）均前后不变。
- 目录/默认：roster 前后相同（standard 默认；chat/ptc/minimal/cordis）；`catalog.default` 仍为 `np/vigo-dsv41-flash/low`、`failures []`；**未改全局默认/Preset roster，未新建/重命名/归档/置顶/删除/发送/停止/选模型**。
- App UI 写 RPC 仅 **2 次 `agentPresets/select`**（均在 B：chat → standard；时间见上）；无 `session/prompt`、`session/selectModel`、stop/create/rename/archive/pin/workspace 写；无自动重试。设备捕获时间晚于对应 Host 事件（例如捕获 04 于 01:41:41.460，事件 01:41:38.721），**捕获时间≠点击时间**。
- 家目录 **仅 stat 清单**（57 文件→57；不含内容读取、不算哈希；`home-stat.cjs` / `home-stat-*.json`；清单键/diff 中 dash-encoded cwd 路径段已替换为 `%ENC_CWD%` 占位，保留 session UUID/文件名/size/mtime；red 首轮 MF-1 修复）：恰好 3 个文件变化：
  1. B 会话日志 `session.v4.jsonl.zstd` 556→749 B（+193 B），mtime 01:41:52.352（与两条事件追加一致）；
  2. B `session_projcache` 3614→3614 B（同大小），mtime 01:41:57.159（日志后约 5.0 s 落盘）；
  3. `.credentials.yaml` **59857→60661 B（+804）**，mtime 01:41:10.552→01:43:06.103 +08。
- **`.credentials.yaml` 披露**：本切片只 `stat`（大小/mtime），**未读取/打印/解析/哈希/复制其内容**（与 P2-04c 作者 TEMP 清单不同；本次连 hash 都未计算）；无任何凭据内容或 hash 入库；app 从不读取该存储（P2-04c MF-2 的代码事实不变，本切片未加凭据代码）。该 stat 变化**不归因于 P2-04d**：它发生在操作窗口内，此前切片已观察到该文件独立增长（P2-04c 作者 after 58249 B；red stat 01:17 为 58651 B；本切片 before stat 59857 B；after 60661 B），最符合 Host 后台维护（P2-04c F-3 同类）；未读内容、不判定原因。**不得写“零 Host 写入 / 数据完全未变”**。
- 其他 54 个家目录文件大小+mtime 不变（A 日志/缓存、其他会话、`workspace.json`、`profiles/web/*`、`storages/cua_permissions_*` 等）。未重启 Host、未改 Host 运行时/dsh-Go/Web。

## 6. 限制 / 未验证 / 保留项（D-L1–D-L10；全部非 must-fix，待 red 复核）

- **D-L1 选择范围**：设备只验证 B 的 `chat` 与回 `standard`；`ptc`/`minimal`/`cordis` 只显示/可点击（未选择）；真实 roster 无 name/description/broken，显示名与 broken 分支仅单测/代码审查。
- **D-L2 锁定**：真实 Host `agent-preset/locked` 写拒绝未注入（锁定 UI 已先阻止写入）；A 的锁定行点击、Back、遮罩无写入已设备验证；但“本地仍显示可切换、Host 实际拒绝”的竞态未设备注入。
- **D-L3 失败路径**：roster/projection 读取失败、空目录、malformed 回执、业务错误、超时/离线未设备注入；页面错误/重试/只读分支仅代码审查，纯 helper 有单测；`#preset-picker-retry`、`#preset-read-error`、`#preset-select-error` 未出现在最终捕获。
- **D-L4 未记录/首轮锁定**：无 `agentPreset=null` 会话的设备验证（默认回退仅单测）；无首轮开始后 `selectable true→false` 的实时转换验证（B 保持空白；A 早已锁定）；B 若发送后不打开弹层，chip 的锁定状态可能仍是旧值，直到下次打开弹层/重读（未设备验证，代码上 `openPresetPicker` 必重读）。
- **D-L5 页面级并发**：单飞 + token/会话守卫为代码审查；无页面级自动测试、无多击/快速 A-B 切换/选择中返回的设备压力（P1-05 未完成）；`closePresetPicker` 不取消在途写，但 token 防止其覆盖后续状态。
- **D-L6 可访问性/形态**：有 id/a11y 文案，但未做 TalkBack、对比度/大字体/浅色/旋转/折叠/外接键盘/IME/多行测试；Preset 弹层沿用深色 440vp 单栏。
- **D-L7 范围**：排队、附件/图片/语音、`@`、`/`、编辑/再生成/分叉/引用、多行发送、停止/流式态、外接键盘、IME 等仍未做；Preset 仅“会话级选择 + 锁定”；不含 Host 设置页默认 Preset 编辑、`agentPresets/read` 组成查看、本地化显示名、roster 热更新订阅。
- **D-L8 证据边界**：Host 快照是 helper 采集的只读状态，不是完整 RPC/WS 原始转录；A 事件仅摘要；B projcache 落盘晚约 5 s；家目录 stat-only 不能证明内容未变；`.credentials.yaml` stat 变化不可归因；A 的测试对话来自 P2-04c，非本切片新增。
- **D-L9 P2-04c 回归**：仅验证模型 chip 仍可见/值不变（B Low、A High）与 P2-04c 会话/消息保留；未在 P2-04d 再次执行 `session/selectModel`、模型弹层完整流程或 P2-04c 20 捕获复跑；P2-04c HAP/证据为历史版本。
- **D-L10 构建/设备**：仅 1 次构建、1 次安装、2 次冷启动、1 台模拟器、深色单栏；未做多设备/不同分辨率/横竖屏/真实键盘/网络异常；未测试 roster 在会话打开期间变化的实时性。

## 7. 红队独立复核

- **red 首轮（2026-12-19 01:50 +08；red-verifier；task-42；只读；对象 HEAD `437a89d` / feat `e4cff2c` / HAP `350adccb…`；未 commit/build/设备/写 Host）**：**must-fix 1 项（MF-1，仅证据/文档路径卫生；无源码/HAP/设备/Host must-fix）+ F-2/F-3 low → 首轮暂不通过；修正后重核可 `通过（有保留，仅切片）`。** 独立数字：单测 238/238（24 文件）、focused 14/14、logic 4/4、checks 8/8；manifest 66 rows/67 files；HAP `350adccb…`/3,969,243 B/01:40:30.811；Host 24→24、workspace 2→2 相等、仅 B asOfSeq 4→6、A 23 events/22 asOfSeq 不变、B 5→6→7；home stat 57→57 恰 3 变化；red leak 1741 repo text/53 P2 text/80 P2 scope、10 known runtime secret 值 0 命中、high-risk 0/0、new path 49（即 MF-1）。详见 `red-audit/review.md`、`leak-audit.txt`、`checks.txt`、`logic-check.txt`。
- **MF-1（已修，仅证据/文档；不重建 HAP）**：新增 `home-stat-before.json`（24）、`home-stat-after.json`（24）、`home-stat-diff.txt`（1）共 49 处完整 dash-encoded Windows 用户目录/cwd 路径；作者首版 leak-scan 只 mask 反斜杠/JSON 转义/正斜杠、未覆盖 dash 编码 → 漏报。修复：3 文件路径段改 `sessions/--%ENC_CWD%--/` 占位（保留 session UUID/文件名/size/mtime；diff 重生成）；`home-stat.cjs` 源头脱敏；`leak-scan.cjs` 增 dash-encoded mask，重跑 26 text/0 high-risk/1 baseline（此前 49 处漏报如实记录）；manifest 重算 76 rows/77 files。**red 定向重核 PENDING**（确认 newPath=0）。
- **F-2（low，已修）**：列表口径改为「24 会话 = Host 项目 2 + 未分组 18；项目组 3 会话/空 1」（README/device/ui summary/host-facts）；workspace 仍 2→2。
- **F-3（low，已修）**：seq6 epoch 改 `1797615712150`（= 01:41:52.150；原 `1797615732150` 为整数 typo）。
- **R-L1（red low，保留/已披露）**：成功路径沿用选前 `selectable`，不立即重读 projections；并发首轮锁定可能短暂 stale 至下次打开弹层；D-L4/D-L5 已披露、未注入，非阻塞。
- **D-L1–D-L10 全部被 red 接受为保留限制**（stat-only 局限与 `.credentials.yaml` 不归因口径接受）。
- **作者修正：`f07326c`（2026-12-19 01:55:09 +08；25 files +1249/−106；父 `437a89d`；仅 docs/evidence/manifest + home-stat 脱敏 + red-audit 首轮 10 原样；无 app 源码/tests/HAP/设备/Host/21 捕获/red-audit 内容变更）**：MF-1/F-2/F-3 修复；red-audit 首轮 10 原样；manifest 76 rows/77 files = 66 author + 10 red + manifest。
- **red 定向重核（2026-12-19 01:57 +08；task-43；只读；对象 HEAD `f07326c`；`recheck.mjs` 7/7；独立重跑 238/238（24 文件）、focused 14/14）**：**通过（有保留，仅切片）；MF-1 关闭；无剩余 must-fix；F-2/F-3 关闭；R-L1 low 保留；D-L1–D-L10 接受。** MF-1：home-stat 各 57 keys、各 24 个 `%ENC_CWD%` 占位、0 raw dash path；session UUID/文件名/size/mtime 保留；red leak `recheck-leak.cjs` **pass=true / newPath=0**、known-secret 0、high-risk 0/0、screenshot 0/0、repo 1746 text / P2 55 / scope 82；21 JPEG 17 唯一/4 对预期。透明说明：首轮 `leak-audit.cjs` 的 pass 公式还要求 unique==screens，4 对预期重复即使路径清零也会 false；实际阻塞 finding 是 newPath=49；`recheck-leak.cjs` 明确允许 4 对预期重复；首轮/重核输出并存。F-3：README「原 `1797615732150` 为整数 typo」为明确否定的历史对照 1 处，非数据声明；host-facts 0。`red-audit` 15 文件 = 首轮 10 原样 + recheck 5（`recheck.mjs`/`recheck.txt`/`recheck-leak.cjs`/`recheck-leak.json`/`recheck-leak.txt`）。
- **lead 收口：`bd44dca737d3e5bbde4cc7b9dbc4bbe8803fef24`（2026-12-19 01:58:56 +08；11 files +609/−25；仅 docs/evidence/manifest + 纳入 red-audit 5 新文件；无 app 源码/tests/HAP/设备/Host/21 捕获/red-audit 内容变更）**：red 定向重核 01:57 通过；`red-audit` 15 文件原样纳入；closure manifest 81 rows/82 files = 66 author + 15 red + manifest；README/caps §23/workspace/acceptance §4V.5/ledger 收口同步。
- **red lead-closure 最终轻量只读检查（2026-12-19 02:00 +08；task-44；只读；对象 `bd44dca`；closure-check.mjs 4/4；原 red 15 文件未改）**：**closure checked, PASS；无源码/HAP/设备/Host/red must-fix；无 doc-only D-1。** closure 11 files +609/−25；manifest 81 rows/82 files；red 新增 `closure-check.mjs`/`closure-check.txt` → red-audit 17；post-red-notes 临时 leak 副本 pass=true/newPath=0/known-secret 0/high-risk 0/0/17 unique/4 pairs（repo 1748 text / P2 57 / scope 84）；详见 `red-audit/closure-check.txt`。
- **终稿记录（本提交；final record；docs/evidence/manifest-only + 纳入 red-audit closure-check 2 文件；无 app 源码/tests/HAP/设备/Host/21 捕获/red-audit 内容变更；本提交 SHA/stat 见 git log）**：closure SHA/stat 已回填；red closure check 02:00 PASS（4/4；无 D-1）；`red-audit` 17 文件原样（首轮 10 + recheck 5 + closure-check 2）；**manifest 83 rows / 84 files = 66 author + 17 red + manifest**；P2/P1-05 框 `[ ]`；不计完成。

## 8. 提交链与证据清单

- 基线：`5091f3a1dc41763dcbaf3c207adf802343cfdc73`（P2-04c final record，2026-12-19 01:36:13 +08）。
- feat：`e4cff2c799e7b6c33c642deeb3f30a2660606338`（2026-12-19 01:45:31 +08；**3 files +1176/−1**；`composer-preset.ts`、`NativeWorkspacePage.ets`、`composer-preset.test.ts`；父 `5091f3a`）。
- 作者 docs/evidence：`437a89de17eba3b346b9b93c80de19fb56aaf516`（2026-12-19 01:46:26 +08；70 files +4391；父 feat `e4cff2c`；red 首轮对象）。
- 作者修正：`f07326c12a0d11f85cb57e653ab410be2caaece0`（2026-12-19 01:55:09 +08；25 files +1249/−106；仅 docs/evidence/manifest + home-stat 脱敏 + red-audit 首轮 10 原样；无 app 源码/tests/HAP/设备/Host/21 捕获/red-audit 内容变更）：MF-1（home-stat 路径→`%ENC_CWD%` 占位/diff 重生成；home-stat.cjs 源头脱敏；leak-scan 增 dash mask 并重跑 26/0/1）、F-2（列表口径）、F-3（epoch）已修；**red 定向重核 01:57 通过（有保留，仅切片；MF-1 关闭；F-2/F-3 关闭；无剩余 must-fix；R-L1 low 保留；D-L1–D-L10 接受）**。
- red 定向重核 01:57：**通过（有保留，仅切片；MF-1 关闭；F-2/F-3 关闭；无剩余 must-fix；R-L1 low 保留；D-L1–D-L10 接受）**；red-audit 15 文件（首轮 10 原样 + recheck 5）；详见 §7。
- lead 收口：`bd44dca737d3e5bbde4cc7b9dbc4bbe8803fef24`（2026-12-19 01:58:56 +08；**11 files +609/−25**；仅 docs/evidence/manifest + red-audit 5 新文件；无 app 源码/tests/HAP/设备/Host/21 捕获/red-audit 内容变更）：`red-audit` 15 原样纳入；**manifest 81 rows / 82 files = 66 author + 15 red + manifest**；待 red closure check 与 final record 回填最终计数。
- red closure check（2026-12-19 02:00 +08；task-44；只读；对象 `bd44dca`；closure-check 4/4；原 red 15 文件未改）：**closure checked, PASS；无源码/HAP/设备/Host/red must-fix；无 doc-only D-1。** 新增 `closure-check.mjs`/`closure-check.txt` → red-audit 17；post-red-notes 临时 leak 副本 pass=true/newPath=0/known-secret 0/high-risk 0/0/17 unique/4 pairs（repo 1748 text/P2 57/scope 84）；详见 `red-audit/closure-check.txt`。
- 终稿记录：**本提交**（final record；本提交 SHA/stat 见 git log；docs/evidence/manifest-only + 纳入 red-audit closure-check 2 文件；无 app 源码/tests/HAP/设备/Host/21 捕获/red-audit 内容变更）：closure `bd44dca`（01:58:56；11 files +609/−25）已回填；red closure check PASS；red-audit 17 原样；**manifest 83 rows / 84 files = 66 author + 17 red + manifest**；P2/P1-05 框 `[ ]`；不计完成。
- 证据目录：作者证据 **66 文件** + red-audit **17 文件** + `manifest.txt`（**manifest 83 rows / 84 files = 66 author + 17 red + manifest**；red-audit 17 原样纳入）：`README.md`、`build.txt`、`hap-facts.txt`、`device-facts.txt`、`ui-evidence-summary.txt`、`host-before.json`、`host-mid-chat.json`、`host-after.json`、`host-capture.mjs`、`hostdiff.cjs`、`host-diff.txt`、`host-facts.txt`、`home-stat.cjs`、`home-stat-before.json`、`home-stat-after.json`、`home-stat-diff.cjs`、`home-stat-diff.txt`、`agent-preset-contract.txt`、`unit-tests.txt`、`composer-preset-focused.txt`、`leak-scan.cjs`、`leak-scan.txt`、`final-01..21.jpeg`、`ui-final-01..21.xml`、`ui-reader.mjs`、`capture.ps1`、`manifest.txt`。
- 兼容性/范围提醒：P2 六框与 P1-05 框保持 `[ ]`；不默认 native；Web 未改；后续 slice 继续处理排队/附件/P1-05 回归等。
