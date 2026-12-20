# P0-04 会话只读 — 交付说明与证据索引（lead）

> 范围：[docs/native-workspace.md](../../../docs/native-workspace.md) P0-04「会话只读」；
> 对照 [docs/native-contracts.md](../../../docs/native-contracts.md) §4.1 / §4.3 / §5；
> 验收清单 [verification-plan §2](../../../artifacts/native/P0-01/red-audit/verification-plan.md)。
> 验收结论与逐项判定由 red-verifier 独立复核后写入 [docs/native-acceptance.md](../../../docs/native-acceptance.md)（本文件不自行宣告“通过”）。
> **红队复核结论（22:49 +08）：P0-04 部分通过（有保留）**——核心链路证据充分可复算；DATA-05“经官方 Web UI 删除”在 rc.3 不可构造、DATA-06 无最近消息字段为替代口径；详见台账 §4B 与 `artifacts/native/P0-04/red-audit/review.md`。`docs/native-workspace.md` P0-04 不勾选，仅加“部分通过·有保留”注记。
>
> 采集时间：2026-12-17 22:20–22:41（Asia/Shanghai）。
> 隔离实例：`http://2.0.1.3:3092`（runtime `%TEMP%\dsh-native-p04`，DSH_HOME `%TEMP%\dsh-native-p04\home`）；
> 空列表演示实例 `http://2.0.1.3:3093`（一次性，已停并删除）。
> 模拟器 `dsh_remote_api26`（HarmonyOS 7.0.0(26.0.0) / API 26，1320×2232）；DSH 0.3.0-rc.3。

## 1. 结论（TL;DR）

- 原生 P0-04 交付：只读会话列表（`session/list`）+ 只读会话历史（`session/events` 多页），全部走原生页面与原生 HTTP，
  **不加载 Web/WebView/DOM**，不提供写 RPC；会话列表不依赖页面注入。
- 真实夹具（隔离 Host、真实模型，非假数据）：6 个会话（4 present + 2 删除演示；另 1 个 lead smoke）+ 2 个工作区（目录同名 `same-name`）。
- 设备实测（最终 HAP `7C96BDB8…`）：冷启动恢复凭据 → 会话列表 5 条（顺序/标题/cwd/ID/blank 徽标）→ 多轮会话两页加载
  （第 1 页 22 事件 / 用户 3 / 助手 3 → “加载更早消息” → 46 事件 / 用户 4 / 助手 4 / 2 页到底）
  → 工具会话（`read notes.txt` 调用/结果/思考/回答）→ 空对话空态 → 已删除会话 `session/not-found` UI → 刷新后列表 5 条
  → 全新空 profile 的“暂无会话”空态 → 重新配对回 3092 恢复 5 条。
- 分页边界：`maxMessages` 1..12 / 22 / 50 全程翻页 39/39 检查通过（含 N-1/N/N+1/2N、`throughSeq`/`beforeSeq`/`turnWindow`/空页/错误边界），
  逐页与 rc.3 `paginate()` 复刻 oracle 一致，无重无漏。
- Web 官方 UI 对照：`web-compare.json` **73/73 一致**（列表/顺序/同名目录/多轮文本逐字/工具调用与结果/空态）。
- 只读性：13 次纯 RPC 读前后 6 个目标 + 5 个共享文件 sha256/size/mtime 不变；设备端本轮 UI 操作前后 5 个会话文件 **0 变化**。
- 诚实缺口/限制（详见 §7）：rc.3 Web **没有“删除会话”入口**（仅归档/无 `session/delete` 端点）→ DATA-05 以“Host 存储删除 + 重启 + 设备陈旧行/刷新”演示；
  `session/list` 无“最近消息文本”字段（DATA-06 以 updatedAt/顺序 + events/Web 气泡对照）；Web 打开冷会话会由 Host 追加 `session/end-seed{}`（非消息、非 native 写，见 §5.4）；
  S_B 未在 Web 正文打开；模拟器非真机。

## 2. 提交 / 构建 / 设备绑定

| 项 | 值 |
|---|---|
| 基线 HEAD | `9dd143f`（P0-01/02/03 交付后，P0-04 修改前） |
| **P0-04 交付提交** | **`f153d1c8d986bf8165f5903ad660040591e58763`**（short `f153d1c`；`feat(native): P0-04 read-only session list and history`；2026-12-17 22:50 +08；父 `9dd143f`；提交后 `git status --short` 0 行）。**红队复核：部分通过（有保留）**，见 [docs/native-acceptance.md](../../../docs/native-acceptance.md) §4B（务必读其中 DATA-05/06 替代口径）；`docs/native-workspace.md` P0-04 保持 `[ ]` 并加注记（与 P0-03 同） |
| **最终 HAP** | `app/entry/build/default/outputs/default/entry-default-unsigned.hap` · **1,841,052 B** · mtime **2026-12-17 22:27:37.596** · SHA-256 **`7C96BDB8A59A83A6E7AE1B38870373B6CB4DB81C1B3135E20014952F4963E8E5`** |
| 设备安装 | `hdc install -r` 后 `bm dump`：`versionName 0.1.0` / `versionCode 1000000`；`installTime 1797515339464`（21:48:59.464）；**`updateTime 1797517660223`（22:27:40.223）**；随后 `aa force-stop` + `aa start`（PID 25108，`Ability onCreate 22:27:41.739`） |
| 构建历史（不入最终结论） | 22:20:25 `E6629F5E…` 1,839,985 B（初始 P0-04；仅 smoke）；22:24:07 `689D423B…` 1,840,112 B（Scroll 顶对齐；22:26:34 首个夹具列表，未存证据）；**22:27:37 `7C96BDB8…`（修“累计加载耗时”；本目录全部设备证据均来自此 HAP）** |
| DSH / SDK | DSH `@deepseek-ai/dsh-desktop 0.3.0-rc.3`；HarmonyOS SDK 26.0.0.105 / API 26；CLT 26.0.0.865；hvigor 6.26.9；Node v24.15.0 |
| 设备 | 模拟器 `dsh_remote_api26`（PHEMU-FD00 / Pura X View，HarmonyOS 7.0.0(26.0.0)，API 26，1320×2232@480dpi）；`hdc 127.0.0.1:5555`；unsigned debug HAP |
| 隔离 Host | `%TEMP%\dsh-native-p04`（3092，PID 26956，保持运行供 P0-05/06）；`%TEMP%\dsh-native-p04-empty`（3093，空列表设备演示后已停+删） |
| 测试 cwd | `<TEST_ROOT>\a\same-name`、`<TEST_ROOT>\b\same-name`（`<TEST_ROOT>` = `%TEMP%\dsh-p0-test\native-p04`，各含 `notes.txt`：alpha/beta-nonce-7f3a） |
| 模型（测试用） | 隔离 profile `home/profiles/web/cordis.patch.yml` 配置真实 `llm-pi-ai` provider `np` / `vigo-dsv41-flash`（`reasoningEffort: low`，`apiKeyEnv: NP_API_KEY`，`defaultPreset: read-only`）；`NP_API_KEY` 引用仅从本机 `~/.dsh/.credentials.yaml` 复制到 **隔离 `%TEMP%` home** 的 `.credentials.yaml`（**未打印、未入库**）。共 8 轮真实 prompt（smoke 1 + 夹具 7），**可能计费**；只用隔离测试目录/会话，未碰生产项目。 |
| 模型说明 | 隔离 runtime 是本机既有 provider 指向的模型（用户环境已配置的 `np`）；若不允许计费，请以 Node 侧无模型证据（wire/合同）+ 空/错误路径为准，P0-06 依赖真实模型（无模型时按 `受限`）。 |

**证据按 HAP 绑定**：`device/` 下 `ui-01…ui-12`、`p04-01…p04-11` 全部由最终 HAP（`7C96…`）产生，时间 22:27:42–22:31:52；
`22:26:34`（PID 24096，`689D…` HAP）的列表/历史读数仅作过程参考，未作为任何保留证据。

## 3. 代码改动（P0-04）

| 文件 | 内容 |
|---|---|
| `app/entry/src/main/ets/core/protocol/history.ts`（新，纯 TS） | `parseSessionEventsPage`（严格校验 envelope/cursor/hasMore/record/seq 升序/surfaceOp/ignorable/sourceEventSeqs，坏页→null）；`extractHistoryView`（用户/助手/思考/工具调用/工具结果/turn 错误与提示；**只渲染 `user/message` 且 `source.kind==='user'`** 的人类消息，Host 注入 runtime-context/skill-catalog/time-context 不渲染只计数；未知 ContentBlock → `[暂不支持的内容块：…]` 占位；未知事件只隐藏计数）；`planOlderPage`；`mergeOlderRecords`（校验 < beforeSeq、升序、不重叠/不重复，坏页不改窗口）；类型 `SessionEventsQuery/OlderPageRequest/HistoryEntry/HistoryCounts/HistoryView` |
| `app/entry/src/main/ets/services/NativeSessionSdk.ets` | 新增 `eventsPage(query)`：`POST /api/session/events`，args `{request:{address:{kind:'session',sessionId}, throughSeq?, beforeSeq?, maxMessages?}}`（只读；`throughSeq:null` 不发送，`maxMessages` 固定页大小 6）；沿用同源 credentialStore 凭据与 `call()` 错误分类 |
| `app/entry/src/main/ets/workspace/NativeWorkspacePage.ets` | 页面拆为三屏：`check`（P0-03 自检/开发故障注入，保留）/ `list`（会话只读列表）/ `history`（会话历史）。探针 ready 后自动进入 list；列表显示标题（title 投影，空→“新会话/（无标题）”）、**cwd**（`%TEMP%\…` 展示）、更新时刻、完整 sessionId、`空对话`/`运行中`/`冷会话`徽标；`ForEach` key 带 `listVersion` 保证刷新；空态/加载/错误/重试；点行→历史：标题/cwd/sessionId/统计（事件·用户·助手·工具·隐藏）/条目卡片；“加载更早消息”按 `throughSeq` 固定翻页并前插；`session/not-found` 显示“会话不存在”专用错误与“返回会话列表并刷新”；列表错误/401/403 走 `handleAuthOutcome`（不循环）；顶部刷新按屏分派；Scroll `.align(Alignment.TopStart)`；`displayCwd` 把 `C:\Users\…\AppData\Local\Temp\` 显示为 `%TEMP%\` |
| `tests/unit/history.test.ts`（新） | 8 个测试：页解析严格性（含空页合法/缺 data/重复 seq/坏 surfaceOp/ignorable）、消息提取与注入过滤、未知块安全降级 + tool error + aborted/max-tokens、replace/null data 宽容、`planOlderPage` 停止条件、`mergeOlderRecords` 校验、**按合同 `paginate()` oracle 对 10 种页大小做全量翻页无重无漏** |
| 文档 | `docs/native-capabilities.md` 增 §6.1 P0-04 回填与 §7 更新；`docs/native-workspace.md` 勾选 P0-04（待红队通过后）；`docs/native-acceptance.md` 由 red-verifier 增 P0-04 记录 |

**未新增任何写 RPC**：应用只调用 `session/list`、`session/events`（及既有 `HEAD /`）；`list` 页只读提示与 `history` 页“只读 · session/events”文案一致。

## 4. 设备实测与证据（`artifacts/native/P0-04/device/`）

| 步骤 | UI dump | 截图 | 关键观察 |
|---|---|---|---|
| 1. 冷启动 → 会话列表 5 条 | `ui-01-list.txt` | `p04-01-list.jpeg` | `credential loaded origin=…3092 persisted=true`（22:27:42.318）→ probe ready head=200 count=5；列表顺序 `S_B > S_TOOL > S_MULTI > S_BLANK > smoke`；两同名目录 `%TEMP%\…\a\same-name` / `…\b\same-name` 并列、不合并；`空对话`徽标在 S_BLANK；4 夹具 `冷会话` |
| 2. 多轮会话第 1 页 | `ui-02-multi-page1.txt` | `p04-02-multi-page1.jpeg` | 事件 22 · 用户 3 · 助手 3 · 隐藏 16；`第 1 页 · 26 ms`；“加载更早消息”按钮；可见 收到二/三/四 三轮 6 条气泡；页脚“还有更早的消息未加载（已加载 22 条事件）”；**无任何 inject 气泡** |
| 3. 加载更早 → 第 2 页（到底） | `ui-03-multi-page2-all.txt` | `p04-03-multi-page2-all.jpeg` | 事件 46 · 用户 4 · 助手 4 · 隐藏 38；`第 2 页 · 48 ms`；四轮完整顺序 一→二→三→四；“已到最早：共 2 页、46 条事件”；按“用户 4/助手 4”逐条与 Host/Web 对照一致 |
| 4. 新建 S_DEL2 后刷新列表 6 条 | `ui-04-list-with-del2.txt` | `p04-04-list-with-del2.jpeg` | 6 条，`S_DEL2` position 0（22:28，`P0-04 设备删除演示（S_DEL2）`，无“冷会话”徽标 = agentAvailable=true） |
| 5. 点陈旧行（Host 已删）→ 不存在 | `ui-05-del2-not-found.txt` | `p04-05-del2-not-found.jpeg` | “会话不存在”+`session/not-found`+解释；hilog `native history failed: phase=protocol-error status=200`（HTTP 200 + `result.ok=false` 的业务错误）；保留标题/cwd/sessionId（来自陈旧列表），不伪造历史 |
| 6. “返回会话列表并刷新” | `ui-06-list-after-del2.txt` | `p04-06-list-after-del2.jpeg` | 列表回到 **5 条**，S_DEL2 消失；S_DEL/S_DEL2 都不在 |
| 7. 工具会话（第 1 页） | `ui-07-tool-history.txt` | `p04-07-tool-history.jpeg` | 事件 19 · 用户 1 · 助手 1 · 工具 2 · 隐藏 15；`工具调用 · read` + args `{"file_path":"notes.txt"}` + callId 行；`工具结果 · read` 文本含 `alpha-nonce-7f3a`；`思考` 行；`DSH` 回答；有“加载更早消息” |
| 8. 工具会话（加载更早到底） | `ui-08-tool-history-all.txt` | `p04-08-tool-history-all.jpeg` | 事件 27 · 用户 1 · 助手 1 · 工具 2 · 隐藏 23；`第 2 页 · 66 ms`；“已到最早：共 2 页、27 条事件”。第 2 页只有被隐藏的早期控制/上下文事件 → 可见气泡不变（分页计数含 Host 注入 user/message 的合同语义，见 §7） |
| 9. 空对话 S_BLANK | `ui-09-blank-history.txt` | `p04-09-blank-history.jpeg` | 事件 5 · 用户 0 · 助手 0 · 隐藏 5；“此会话还没有消息 / 只包含会话初始化事件（5 条），没有可显示的对话内容。”；无假消息 |
| 10. 同名目录 B 的会话 | `ui-10-same-name-B-history.txt` | `p04-10-same-name-B-history.jpeg` | cwd `%TEMP%\…\b\same-name`；sessionId `9046f7db…`；用户「请只回复：乙目录」→ 思考 → 助手「乙目录」；事件 21，1 页到底 |
| 11. 全新空 profile（3093）设备空态 | `ui-11-empty-list.txt` | `p04-11-empty-list.jpeg` | 配对 3093（`credential saved origin=…3093 persisted=true`）→ ready count=0 → “暂无会话 / 电脑端这个账号下还没有可见的会话…”；Host `sessions` 目录 0 文件；随后离开并回 3092 重新配对 |
| 12. 回到 3092 | `ui-12-list-after-repair-3092.txt` | — | 22:31:52 `credential saved origin=…3092` → probe ready count=5 → 列表 5 条恢复 |
| 13. 只读性（设备） | `readonly-device-check.json` | — | 22:40:27–22:40:45 设备 UI：刷新列表、S_MULTI 两页、S_BLANK、S_TOOL 前后，5 个 `session.v4.jsonl.zstd` 的 sha256/size/mtime **0 变化** |
| 14. hilog 摘录 | `hilog-excerpt.txt` | — | 设备 `hilog.054..061*.gz` 的 53 行 `DshRemote`；窗口 22:20:38→22:40:44；只有 origin/phase/status/count/elapsedMs/persisted 布尔；**无 Cookie/token/配对码**（对 53 行扫描敏感模式 0 命中） |

插件/操作注意事项（重跑）：`Emulator -uiLayout -i` 的 id 每次可能变，点前重 dump；`Emulator -fill` 是追加，先点输入框清除按钮；键盘遮按钮时点键盘右上收起（约 `1250 1340`）；截图用 `hdc shell snapshot_display -f /data/local/tmp/frame.jpeg` + `hdc file recv`；离开当前工作台要确认“离开 DSH？”对话框（点“离开”）。
`ui-02` 的 `22:27:51` 首次读取为 22 事件（45 条日志里 cursor 44 时是 21 事件；Web 打开后 Host 追加 `end-seed` 成 46，见 §5.4；最终 `ui-02` 复采于 22:27:51 已是 22 事件）。

## 5. 夹具 / Host 真相 / 分页 / Web 对照（由 `p04-fixtures`、`p04-web` 产出）

> 详细文档：[fixtures/findings.md](fixtures/findings.md)（43.7 KB，结论/数字/限制/复现/索引）、
> [fixtures/fixtures-manifest.json](fixtures/fixtures-manifest.json)（总索引，含 `labels`、`endSeed`、`postWebState`、`deviceDeletionDemo`、`emptyProfile`、`verification`）、
> [web/README.md](web/README.md)、[web/web-compare.md](web/web-compare.md)（**73/73 一致**）、[web/web-compare.json](web/web-compare.json)。

### 5.1 夹具表（当前状态；`eventCount = cursor+1`）

| label | sessionId | cwd | title | blank | 当前事件 | human user / assistant / tool | 备注 |
|---|---|---|---|---|---|---|---|
| S_BLANK | `session-f7ef31a0-fd60-4921-a804-143f96f95688` | `<TEST_ROOT>\a\same-name` | P0-04 空对话（未发消息） | true | 5（cursor 4；22:25 为 4/3） | 0 / 0 / 0 | 空对话；Web 打开后 +end-seed |
| S_MULTI | `session-26d59014-0e2b-4762-b20a-7cff453f774e` | `<TEST_ROOT>\a\same-name` | P0-04 多轮会话（4 轮） | false | 46（cursor 45；22:25 为 45/44） | 4 / 4 / 0 | 4 轮 prompt「收到一…四」→「收到一…四」，全 completed；append-surface 消息总 11（4 human + 3 注入 + 4 assistant） |
| S_TOOL | `session-95f8fb94-6cb6-4481-9474-9761e75eac2e` | `<TEST_ROOT>\a\same-name` | P0-04 只读工具会话 | false | 27（cursor 26；22:25 为 26/25） | 1 / 1（assistant/message×2，其中首条仅 tool-call）/ tool/call 1 + tool/result 1 | `tool/call` seq17 `read {"file_path":"notes.txt"}` → `tool/result` seq18 含 `alpha-nonce-7f3a`，isError=false，无 approval；turn/end completed；无写副作用 |
| S_B | `session-9046f7db-bea7-4964-b8bd-5ef75e0a55e6` | `<TEST_ROOT>\b\same-name` | P0-04 同名目录 B | false | 21（cursor 20，未变） | 1 / 1 / 0 | 「请只回复：乙目录」→「乙目录」；与 a 目录同名 `same-name`、cwd 不同、workspaceId 不同 |
| smoke（lead） | `session-3083e742-13d0-4ba9-bf19-3dae1e2500b9` | `<TEST_ROOT>\a\same-name`（未挂 workspace） | 请求回复链路已通 | false | 20（cursor 19，未变） | 1 / 1 / 0 | 22:17 模型冒烟（不属于夹具）；列表/历史可见 |
| S_DEL | `session-7727840d-1d03-4e4b-b451-838f71ef6462` | `<TEST_ROOT>\b\same-name` | P0-04 待删除会话 | false | 已删 | 1 / 1 / 0（删除前） | 22:25 停→删 2 文件→重启：list 不含、events `session/not-found`（16/16 检查） |
| S_DEL2 | `session-7675665c-6d80-411d-aa99-f3a1fbeb72a5` | `<TEST_ROOT>\b\same-name` | P0-04 设备删除演示（S_DEL2） | false | 已删 | 1 / 1 / 0（删除前） | 22:28:12 建 → 设备列表见 6 条 position 0 → 22:28:45 停→删→重启 → 设备陈旧行 not-found → 刷新 5 条（12/12 检查） |

工作区：a `74bf1a10-0c11-4a26-9ed1-4f6b95305bac`（sessionIds `[S_TOOL, S_MULTI, S_BLANK]`）、b `0dc16202-9c2b-4968-8b92-f829ab296e62`（`[S_B]`）；**两 workspace title 都是 `same-name`**，Web 按工作区分组显示为两个项目（b → a → 未分组），不合并。

### 5.2 `session/list`（DATA-01/02/06 基础）

- `session/list` args `{_request:{}}`；**无分页**（带 `cursor` 被忽略，响应值仅 `items`）。20/20 检查：排序 `updatedAt` 降序、两同名目录 cwd 正确、S_BLANK `blank=true`、冷/活状态（重启后 4 夹具 `agentAvailable=false`、`projections.kind=cached`）、`projections.values.title`、`updatedAt=max(createdAt,lastPromptAt)`。
- `session/list` **不含最近消息文本**（合同 §4.1 字段表只有 title/updatedAt/…）；最近消息/顺序改由 `session/events` 全量 + Web 气泡逐条对照（DATA-06/07），不是只比标题。
- Web 对照：`session/list` 顺序 = Web「单列表」顺序（S_BLANK 在 Web 单列表默认隐藏）；按工作区分组时 b→a→未分组、组内 updatedAt 降序；两同名目录按 workspaceId 区分（不是只按 cwd 字符串）；smoke 属未分组（cwd=a 但未挂 a）。

### 5.3 分页（DATA-03，`fixtures/pagination-checks.json`）

- 合同算法复刻：`end=min(throughSeq+1, beforeSeq??throughSeq+1)`；`maxMessages` 只计 **append-surface 的 `user/message`+`assistant/message`**（含 Host 注入的 user/message！本会话 N=11，不是 8）；`cut` 取到第 N 条消息的 seq（groupStart）；`hasMore=cut>0`。
- S_MULTI 全量翻页 14 档：`maxMessages` = 1..9、10(N-1)、11(N)、12(N+1)、22(2N)、50 → union=0..44（22:25 时点）逐页无重无漏、末页 `hasMore=false`、逐页 seq 集合/消息数/oracle 全一致；例：**4 → 3 页**（32–44 / 11–31 / 0–10），**6 → 2 页**（24–44 / 0–23，设备页大小 6 即此分页），**11 → 2 页**（8–44 / 0–7，末页 0 条消息）。
- 边界（20 项）：`throughSeq` 超当前末尾 → `gateway/bad-request`；`throughSeq:-1` → cursor=-1 空页；`maxMessages` 0/-1/小数 → `gateway/bad-request`；`beforeSeq:0` → 空页 hasMore=false；`turnWindow{minMessages:2,minTurns:2}` + maxMessages 3/4/5/8 全量翻页均 oracle 一致（4/3 时 maxMessages 先触发；5/8 时 turnWindow 在 seq29 切页）；穷举未出现 empty+hasMore=true（连续日志 `cut>0 ⇒ 非空`）。
- 设备端（页大小 6）：S_MULTI 第 1 页 22 事件（seq 24..45）→ `hasMore=true` → “加载更早消息”（`throughSeq` 固定首屏 cursor=45，`beforeSeq=24`）→ 前插 24 事件 → 46 事件 / 2 页 / `hasMore=false`；无重无漏（与 oracle maxMessages=6 的当前版本一致：24–45 / 0–23）。S_TOOL 19 事件（seq 8..26）→ 8 事件（0..7）→ 27。S_B 21 事件一页到底。

### 5.4 `session/end-seed`（重要观察，非消息事件）

- 22:27:42.824 / 22:28:08.714 / 22:28:13.442，**p04-web 用官方 Web UI 打开冷会话 S_MULTI / S_TOOL / S_BLANK** 时，Host 各追加 1 条 `session/end-seed {}`（seq 45 / 26 / 4），cursor 44→45、25→26、3→4；S_B（未在 Web 正文打开）与 smoke 不变（20/19）。
- 源码：`dsh-session-store/src/index.ts:271-281` —— `mode='restore'` 且日志末条非 end-seed 时还原标记追加；`{inherited:true}` 变体来自 `dsh-session/src/fork.ts`（fork 种子）。
- 性质：**非消息/非 turn/非 tool**；append-surface 消息数（11）、lastMessage、title、updatedAt、blank 全不变；再次打开不再追加。**纯 RPC 读（session/list、session/events）与原生/设备读不产生该写入**（§4 #13、fixtures readonly proof）。
- 因此：22:25 的 `host-truth.json`/`readonly-proof.json` 是 **pre-Web 基线**；当前值以 manifest / `session-list-current.json` / `post-web-state.json`（18/18）为准。设备 `ui-02/03` 读到的 22/46 事件与当前 Host 一致。
- 教训（对 P0-05/06）：**用官方 Web UI 打开冷会话不是零写操作**（会写一条 restore marker）；做只读证明/对照时，基线要注明“Web 打开前/后”。

### 5.5 删除（DATA-05）

- 触发方式（**必须如实记录**）：DSH 0.3.0-rc.3 的 Web 会话菜单**没有“删除会话”**（只有置顶/重命名/标为未读/分叉/复制 ID/在应用中打开/归档；无 `session/delete` 远程端点；`workspace/archiveSession` 仅归档，`session/list` 也不按归档过滤）。
  所以 DATA-05 的“经官方 Web UI 删除”在 rc.3 **不可构造**。本轮的替代（已与 delete-check 记录）：在隔离 DSH_HOME 里**停 DSH → 仅删该会话的持久化文件（`sessions/<cwdKey>/<sessionId>/session.v4.jsonl.zstd` + `storages/session_projcache/sessions/<sessionId>.json`）→ 同 runtime 重启**（等价于 Host 侧会话数据被移除）。
- 结果：S_DEL（Node 流程 16/16）：删除重启后 `session/list` 5 条不含它，`session/events` HTTP **200** → `result.ok=false`、`error.code="session/not-found"`、`details:{sessionId}`；同时从未存在的 id 同样行为；其它会话仍在（冷）。
- S_DEL2（**设备端演示** 12/12）：22:28:12 建（list 6 条 position 0）→ 设备刷新见 `ui-04` → 22:28:45 停→删→重启 → 设备（列表未刷新，仍是陈旧行）点 S_DEL2 → `ui-05` 显示“会话不存在 / session/not-found / 返回列表并刷新即可…”→ 点按钮 → `ui-06` 列表 5 条不含 S_DEL2。
- 清理更正：删文件后空 session 目录曾残留（脚本 rmdir 路径深度 bug），22:33:21 验证 0 文件后清理并记入 `delete-check*.json.steps.deleted.emptyDirCleanup`；不影响 list/events 结论。

### 5.6 Host 真相 / 只读（DATA-07/09）

- `fixtures/host-truth.json` 7/7：对 S_BLANK/S_MULTI/S_TOOL/S_B/S_DEL 等持久化 `session.v4.jsonl.zstd`（zstd 多帧）解码 45/26/21/4 events（22:25 时点），与 RPC 回读的 cursor/seq 序列/消息/lastMessage sha 逐项一致。
- `fixtures/readonly-proof.json`：13 次纯 RPC 读（list + events 多次）前后，6 个目标文件 + 5 个共享文件（`workspace.json`、credentials、profile 等）sha256/size/mtime 不变（含延迟复测）；`.credentials.yaml` 的 remote-login ledger 因每次官方配对追加记录而异步重写（非读副作用，已在证据中注明）。
- 设备侧只读：`device/readonly-device-check.json`（22:40:27–22:40:45；刷新列表 + 打开/翻页 S_MULTI + S_BLANK + S_TOOL 前后 5 个 `session.v4.jsonl.zstd` sha/size/mtime 全同）。
- 请求只读清单：应用全部设备请求为 `HEAD /` + `POST /api/session/list` + `POST /api/session/events`（hilog `native list loaded` / `native history loaded` / `native history older`）；无 prompt/create/rename/delete 等写调用。夹具创建/重命名/删除属证据准备（单独记录在 fixtures 的 rpc-log）。

### 5.7 Web 对照（`web/web-compare.md`，73/73）

- 5 条 list 一致；S_DEL/S_DEL2 不在。Web 侧栏按工作区分组 b → a → 未分组（组内 updatedAt 降序），单列表 = list 顺序去隐藏 S_BLANK。
- S_MULTI：Web 可见 4 user + 4 assistant，**文本与顺序与 fixture 逐字一致**；3 条 Host 注入 user/message 是隐藏 context 节点，不占气泡（与原生过滤规则一致）。
- S_TOOL：Web 默认折叠“已完成，用时 1 秒”→ 展开 turn-process → “已读取文件” step-process → 工具行“读取 · notes.txt”→ ReadBlock 含 `alpha-nonce-7f3a`；`data-tool=read`、`data-state=ok`、callId `call_800cfc8f842745ed93dcb6bf`、args `{"file_path":"notes.txt"}`、isError=false、无审批（与原生 `工具调用 · read` / `工具结果 · read` 一致）。
- S_BLANK：Web 空态 hero“探索未至之境 / 预览版”、0 聊天节点；原生显示“此会话还没有消息”（文案不同、语义一致：无消息、不伪造）。
- cwd：Web 由环境面板（same-name + `<TEST_ROOT>\a`）与 hover 卡（S_B/…b\same-name）读出，与 manifest 一致；S_BLANK 空态无环境面板，仅由 a 组归属推得（compare 已注明）。
- 局限：未在 Web 打开 S_B 正文（只侧栏/hover）；Web 打开冷会话会写 end-seed（§5.4）；Web 相对时间/未读等动态值未纳入。

## 6. DATA-01…09 对账（lead 自评，最终以 red-verifier 验收为准）

| ID | 判定 | 依据 |
|---|---|---|
| DATA-01 空列表 | ✅ 已实测（Node + 设备） | 空 profile 3193 `{items:[]}`（6/6）；设备 3093 空态 `ui-11` + `p04-11`，Host sessions 目录 0 文件；随后恢复 3092 |
| DATA-02 两目录同名 | ✅ 已实测 | `a\same-name` 与 `b\same-name`；S_B vs S_MULTI/S_TOOL/S_BLANK 的 sessionId/cwd/workspaceId 不同；设备列表/历史 cwd 显示正确；Web 两个同名项目不合并；不按名字合并 |
| DATA-03 分页边界 | ✅ 已实测（Node 39/39 + 设备 2 页） | 见 §5.3；无重无漏、终止、边界错误码、turnWindow、throughSeq 固定、设备“加载更早”两页到底 |
| DATA-04 空对话 | ✅ 已实测 | S_BLANK blank=true、0 human/assistant、events 初始化 4(+end-seed 1)；设备 `ui-09` 空态；Web `web-blank` 0 聊天节点；无假消息 |
| DATA-05 已删除会话 | ⚠️ **部分 / 替代** | rc.3 Web 无删除入口/端点（仅归档）；以“停 Host→删隔离存储 2 文件→重启”实现；list 不含、events `session/not-found`（Node 16/16 + 设备 S_DEL2 12/12、`ui-04/05/06`）；如必须“官方 Web UI 删除”则该项记为受限 |
| DATA-06 最近消息/顺序 | ✅ 有替代对照 | `session/list` 无最近消息字段（合同）；比 updatedAt / lastPromptAt / 列表顺序 + `session/events` 全量最后消息（S_MULTI 最后 human「收到四」→ assistant「收到四」；S_TOOL 最终回答含 nonce）+ Web 气泡逐字；非只比标题 |
| DATA-07 history 内容与顺序 | ✅ 已实测 | S_MULTI 4+4 逐字一致；S_TOOL tool call/result/思考/回答；事件/消息计数与 Host/Web 一致；未知块/未知事件/replace 有单测安全降级 |
| DATA-08 与 Web 一致 | ✅ 已实测（S_MULTI + S_TOOL + S_BLANK；S_B 仅列表/hover） | `web-compare.json` 73/73；同 Host 同会话；顺序/ID/cwd/title/消息/工具/空态 |
| DATA-09 只读性 | ✅ 已实测（+说明） | 只读请求清单；Host 文件 hash 前后不变（Node 13 读；设备 5 文件 0 变化）；Web 打开冷会话的 end-seed 是 Host restore 标记（§5.4，不是 native 读） |

## 7. 局限 / 未证 / 风险（必须保留）

1. **DATA-05 原文不可完全满足**：rc.3 无 Web 删除入口/`session/delete` 端点；只能 Host 文件删除 + 重启 + 设备演示（已如实记录）。若把“官方 Web UI 删除”作为硬性前提，该项只能算受限。
2. **DATA-06 的“最近消息”**：`session/list` 不提供消息文本；以 events/Web 气泡对照替代（标题只作列表展示，不作为消息对照依据）。
3. **Web 打开冷会话写入 `session/end-seed{}`**（Host restore marker）：导致 22:25 与 22:27 后的事件计数差 1（消息数不变）；已定位源码并记录；后续只读证明/对照基线需带“Web 打开前后”时间点。
4. **分页页语义**：`maxMessages` 把 Host 注入的 `user/message` 也计为消息（合同/源码如此），所以 S_MULTI 的 `N=11` 而非 8，S_TOOL 第 2 页只有隐藏事件（可见气泡不变、按钮存在）；原生页大小固定 6（Web 用 500/`turnWindow`），`turnWindow` 只在 Node 证据测试，App 未用；`surfaceOp:'replace'` 的旧消息隐藏/重排（P1）未实测（unit 只验证宽容跳过）。
5. **未实测的错误路径（设备）**：`gateway/bad-request`、`gateway/arguments-invalid`、列表 401/403/网络错误/超时在 list/history 屏的 UI（只走 P0-03 自检页的 403/401 注入路径）；`session/agent-busy`、`throughSeq` 越界 UI 等未在设备构造；S_V 只测了 `session/not-found`。
6. **未测会话类型**：subagent/side/rewind 会话、`parentSessionId`/`origin`、附件图片/文件消息、`workspace/follow` 项目树（P1）、归档/置顶、`todo`/`subagent` 等事件渲染（隐藏计数）；`reasoning` 全量原样显示（长文本可能占屏）；未知 ContentBlock 只显示占位。
7. **Web 侧范围**：S_B 未打开正文；S_BLANK 的 cwd 只由组归属推得；Web 相对时间/未读/动态状态未对照；Web 单列表隐藏 S_BLANK、原生列表显示（两处都如实记录）。
8. **环境限制**：模拟器非真机、unsigned debug HAP；单个模型/单个隔离实例；模型调用使用本机已配置 provider（8 轮 prompt，可能计费；key 只在 `%TEMP%` 隔离 home，未打印/未入库）；测试数据仅 `%TEMP%\dsh-p0-test\native-p04`；未碰 3080/3082 既有实例与真实用户数据。
9. **UI 展示**：列表不显示“最近消息摘要”（本版范围）；cwd 以 `%TEMP%\…` 显示（环境路径，非秘密）；工具结果里的原始绝对路径（`C:\Users\…\Temp\…\notes.txt`）原样显示在截图/`ui-07` 中（测试目录环境路径，非凭据）；`ui-02` 的 first read 计数与 Web end-seed 的时间解释见 §5.4。
10. **未做**：列表实时更新（`session/control`/`$events`）、下拉刷新手势、搜索/筛选、分页每页大小设置、深链/系统返回键在历史屏的专门测试。

## 8. 复现命令

```powershell
# 前提：. .\scripts\env\activate.ps1；隔离 runtime %TEMP%\dsh-native-p04（3092）已存在并运行
# （模型配置见 §2；cwd 目录已在 %TEMP%\dsh-p0-test\native-p04\{a,b}\same-name）

# 构建 / 单测
node --test tests/unit/*.test.ts                     # 47/47
.\scripts\env\Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned
# HAP -> app\entry\build\default\outputs\default\entry-default-unsigned.hap

# 设备
hdc -t 127.0.0.1:5555 install -r .\app\entry\build\default\outputs\default\entry-default-unsigned.hap
hdc -t 127.0.0.1:5555 shell aa force-stop com.asmh1989.dshremote
hdc -t 127.0.0.1:5555 shell aa start -a EntryAbility -b com.asmh1989.dshremote
Emulator -instance dsh_remote_api26 -uiLayout -i
Emulator -instance dsh_remote_api26 -click <id>
hdc -t 127.0.0.1:5555 shell "snapshot_display -f /data/local/tmp/frame.jpeg"
hdc -t 127.0.0.1:5555 file recv /data/local/tmp/frame.jpeg <out.jpeg>

# 证据/夹具（需要先有 3092 runtime；会跑真实模型 turn、会重启 3092 / 删夹具）
node tools/native-p04/fixtures.mjs --stage manifest      # 只重建总索引
node tools/native-p04/post-web-state.mjs                 # end-seed 调查（只读）
node tools/native-p04/device-delete-demo.mjs --stage create|delete
node tools/native-p04/empty-profile-check.mjs --port 3193 --runtime "$env:TEMP\dsh-native-p04-empty2"
node tools/native-p04/leak-scan.mjs --write-report
# Web 对照（需 3092 在线、manifest 就绪、owner-url.txt 可读；headless Edge）
node artifacts/native/P0-04/web/capture.mjs ; node artifacts/native/P0-04/web/compare.mjs
```

## 9. 文件索引

- `artifacts/native/P0-04/fixtures/`（26 文件）：`findings.md`、`fixtures-manifest.json`、`session-list*.json`、`pagination-checks.json`、`host-truth.json`、`readonly-proof.json`、`delete-check*.json`、`post-web-state.json`、`empty-profile-check.json`、`device-delete-demo.json`、`events-page-*.json`、`tool-session-events.json`、`leak-scan.json` 等。
- `artifacts/native/P0-04/web/`（69 文件）：`README.md`、`web-compare.md|json`、`web-sessions*.png|txt|json`、`web-multi*.png|txt`、`web-tool*.png|txt`、`web-blank.*`、`web-network.json`、`host-*.json`、`capture-manifest.json`、`capture.mjs/compare.mjs/dom.mjs/host.mjs/redact.mjs`、`leak-scan.json`。
- `artifacts/native/P0-04/device/`（25 文件）：`ui-01…ui-12`、`p04-01…p04-11` 截图、`readonly-device-check.json`、`hilog-excerpt.txt`。
- `tools/native-p04/`（6 文件）：`README.md`、`fixtures.mjs`、`device-delete-demo.mjs`、`post-web-state.mjs`、`empty-profile-check.mjs`、`leak-scan.mjs`。
- 代码：`app/entry/src/main/ets/core/protocol/history.ts`、`services/NativeSessionSdk.ets`、`workspace/NativeWorkspacePage.ets`、`tests/unit/history.test.ts`。
- 验收：[docs/native-acceptance.md](../../../docs/native-acceptance.md) P0-04 记录（red-verifier）；能力：[docs/native-capabilities.md](../../../docs/native-capabilities.md) §6.1。

## 10. 脱敏 / 清理

- 证据内无 Cookie/token/配对码/owner-url/API key（`fixtures/leak-scan.json` `pass=true`：32 文件、50 字面量、0 命中；`web/leak-scan.json`：54 文本 0 命中；lead 对 `device/` + `artifacts/native/P0-04` 复扫见下）。
- `web/` 的 `<TEST_ROOT>` / `<HOME>` / `<REPO>` 已占位；`fixtures/` 的 cwd 统一 `<TEST_ROOT>`；`device/` 是设备原始 UI dump/截图：cwd 显示为 `%TEMP%\…`（`displayCwd`），工具结果文本含原始 `C:\Users\…\AppData\Local\Temp\…\notes.txt` **环境路径（非秘密，测试目录）**；`ui-11`/`p04-11` 是 3093 空态。
- 临时：`%TEMP%\dsh-native-p04-empty` 已停并删；p04-web 的 Edge profile 已删；lead 的 `p04-ui.txt`、`p04-hilog-raw.txt`、`p04-events-look.mjs`、`p04-smoke.mjs` 等临时文件在 `%TEMP%`（不入库，收尾清理）。**`%TEMP%\dsh-native-p04` 保留供 P0-05/06**（含 `.owner-url`、隔离 `.credentials.yaml`、`.zstd` 测试会话——全在仓库外；最终阶段清理）。
- 测试工作目录 `%TEMP%\dsh-p0-test\native-p04`（保留给后续 P0-06 只读工具/夹具；最终阶段清理）。

---

## 2026-12-20 P0 前置重评 addendum（只追加；不改原文/raw）

- **重评结论：P0-04 → 通过（有保留）**（原“部分通过（有保留）”与未勾选为 2026-12-17 历史，保留不改）。依据 [docs/native-acceptance.md](../../../docs/native-acceptance.md) §4AB。
- **永久契约例外**：DATA-05 rc.3 无 `session/delete`/官方 Web 删除入口 → 保留“Host 存储删除+重启+设备陈旧行 `session/not-found`”替代；DATA-06 `session/list` 无最近消息字段 → 保留 updatedAt/顺序 + `session/events`/Web 气泡替代。二者按已接受口径一次性保留，不再作为设备待补项。
- **只读口径更新**：**不得再写“打开会话零 Host 写”**。准确口径：**无 prompt / 无业务消息写；Host 可追加恢复/投影元数据**——P2-05c 环境重启后打开 B：events 119→120、hidden 86→87，user/assistant/tool 不变（[P2-05c README](../P2-05c/README.md)）。
- **保留**：原 §4 的 22→46 两页等设备证据属 P0 旧 HAP/HistoryScreen，**当前 P2 阅读器未复测多页**（P2-01 README 明示）；设备错误 UI 仅 not-found、S_B 未开 Web 正文、`turnWindow` 仅 Node、模拟器/单模型等原披露全部保留；本 addendum 无新测试/构建，不改 raw/HAP/时间。
