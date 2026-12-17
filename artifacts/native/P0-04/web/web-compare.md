# P0-04 Web 对照（官方 Web UI vs fixtures / Host truth）

生成时间：2026-12-17T14:39:59.167Z　|　采集窗口：2026-12-17T14:38:17.000Z → 2026-12-17T14:39:00.302Z　|　origin：http://2.0.1.3:3092　|　manifest：2026-12-17T14:36:08.300Z（sha256 `607d7951fb0e732b…`）

## 结论：**全部通过** — 73/73 项一致（0 失败）。

方法：临时 Edge profile（headless，1440×900，fresh localStorage）经 CDP 登录隔离实例 3092；**不发送/重命名/归档/删除任何会话**。Web 端只做官方 UI 导航与展开（含点击「已完成，用时 1秒」「已读取文件」「读取 · notes.txt」等 disclosure），Host 侧用同源只读 RPC（`session/list`、`session/events`、`workspace/follow` baseline）回读。截图与文本均经占位符脱敏（`<TEST_ROOT>` / `<HOME>` / `<REPO>`）。

> ⚠️ 只读边界：**Web 打开冷会话时 Host 会 append 1 条 `session/end-seed {}` restore marker**（S_MULTI seq45、S_TOOL seq26、S_BLANK seq4；非消息/非 turn，不影响消息数、title、updatedAt）。本对照的 Host 「current」以最终 manifest 与 `host-events-*` 为准，`web-multi.text.txt` 等即 Web 之后读回。纯 RPC 读不产生该写入；原生/设备读不存在该写入（见 p04-fixtures readonly proof）。

## 1. 会话身份、数量、顺序

### 1.1 sessionId / 标题 / 出现位置（逐 label）

| label | sessionId | Host title | Web 侧栏标题 | 出现条件 / 分组 |
|---|---|---|---|---|
| S_BLANK | `session-f7ef31a0-fd60-4921-a804-143f96f95688` | P0-04 空对话（未发消息） | 新会话 | only when selected as current session (blank placeholder row, title 新会话) |
| S_MULTI | `session-26d59014-0e2b-4762-b20a-7cff453f774e` | P0-04 多轮会话（4 轮） | P0-04 多轮会话（4 轮） | always (grouped/flat) |
| S_TOOL | `session-95f8fb94-6cb6-4481-9474-9761e75eac2e` | P0-04 只读工具会话 | P0-04 只读工具会话 | always (grouped/flat) |
| S_B | `session-9046f7db-bea7-4964-b8bd-5ef75e0a55e6` | P0-04 同名目录 B | P0-04 同名目录 B | always (grouped/flat) |
| S_DEL | `session-7727840d-1d03-4e4b-b451-838f71ef6462` | P0-04 待删除会话 | —（未出现） | never — deleted; session/list absent; session/events → session/not-found |
| SMOKE | `session-3083e742-13d0-4ba9-bf19-3dae1e2500b9` | 请求回复链路已通 | 请求回复链路已通 | always; ungrouped (cwd a, not in workspace a) |
| S_DEL2 | `session-7675665c-6d80-411d-aa99-f3a1fbeb72a5` | P0-04 设备删除演示（S_DEL2） | —（未出现） | never in final capture — device deletion demo, deleted before capture |

### 1.2 Host `session/list`（采集开始时的只读回读）

| # | label | sessionId | title | cwd | updatedAt | blank |
|---|---|---|---|---|---|---|
| 1 | S_B | `session-9046f7db-bea7-4964-b8bd-5ef75e0a55e6` | P0-04 同名目录 B | `<TEST_ROOT>\b\same-name` | 1797517440266 | false |
| 2 | S_TOOL | `session-95f8fb94-6cb6-4481-9474-9761e75eac2e` | P0-04 只读工具会话 | `<TEST_ROOT>\a\same-name` | 1797517438245 | false |
| 3 | S_MULTI | `session-26d59014-0e2b-4762-b20a-7cff453f774e` | P0-04 多轮会话（4 轮） | `<TEST_ROOT>\a\same-name` | 1797517436201 | false |
| 4 | S_BLANK | `session-f7ef31a0-fd60-4921-a804-143f96f95688` | P0-04 空对话（未发消息） | `<TEST_ROOT>\a\same-name` | 1797517429960 | true |
| 5 | SMOKE | `session-3083e742-13d0-4ba9-bf19-3dae1e2500b9` | 请求回复链路已通 | `<TEST_ROOT>\a\same-name` | 1797517017057 | false |

顺序（updatedAt 降序）：`S_B > S_TOOL > S_MULTI > S_BLANK > smoke`（`S_DEL`、`S_DEL2` 不在）。开始/结束同为 5 条、同 ID；updatedAt 全部不变。`S_DEL` 的 `session/events` 为 HTTP 200 + `session/not-found`。

### 1.3 Web 侧栏 — 按工作区（默认视图；展开后 DOM 顺序）

| domIndex | kind | rowKey / 标题 | aria-expanded | aria-selected | group | rowText |
|---|---|---|---|---|---|---|
| 0 | workspace | `workspace:0dc16202-9c2b-4968-8b92-f829ab296e62` / same-name | true | — | workspace:0dc16202-9c2b-4968-8b92-f829ab296e62 | same-name |
| 1 | session | `session:session-9046f7db-bea7-4964-b8bd-5ef75e0a55e6` / P0-04 同名目录 B | — | false | workspace:0dc16202-9c2b-4968-8b92-f829ab296e62 | P0-04 同名目录 B ⏎ 14分钟 |
| 2 | workspace | `workspace:74bf1a10-0c11-4a26-9ed1-4f6b95305bac` / same-name | true | — | workspace:74bf1a10-0c11-4a26-9ed1-4f6b95305bac | same-name |
| 3 | session | `session:session-95f8fb94-6cb6-4481-9474-9761e75eac2e` / P0-04 只读工具会话 | — | false | workspace:74bf1a10-0c11-4a26-9ed1-4f6b95305bac | P0-04 只读工具会话 ⏎ 14分钟 |
| 4 | session | `session:session-26d59014-0e2b-4762-b20a-7cff453f774e` / P0-04 多轮会话（4 轮） | — | true | workspace:74bf1a10-0c11-4a26-9ed1-4f6b95305bac | P0-04 多轮会话（4 轮） ⏎ 14分钟 |
| 5 | workspace | `workspace:` / 未分组 | true | — | workspace: | 未分组 |
| 6 | session | `session:session-3083e742-13d0-4ba9-bf19-3dae1e2500b9` / 请求回复链路已通 | — | false | workspace: | 请求回复链路已通 ⏎ 21分钟 |

- 组顺序：`b → a → 未分组`（= workspace/follow baseline items 顺序；b 先注册在前；**不是**全局 updatedAt 顺序）。
- 组内：b → `[S_B]`；a → `[S_TOOL, S_MULTI]`（updatedAt 降序；S_BLANK 最旧且当前未被选中 → 隐藏）；未分组 → `[smoke]`。
- 单列表（`groupBy=flat`）DOM 顺序：`S_B → S_TOOL → S_MULTI → smoke` = `session/list` 顺序去掉隐藏的 S_BLANK。
- 默认 boot：`groupBy=workspace, orderBy=updated, archivedFilter=default`；仅当前会话所在 a 组自动展开，b/未分组折叠（`web-sessions-default.*`），其余由脚本点击展开。
- 两个 `same-name` 工作区是两行（不同 `workspaceId`/`data-row-key`），不合并；`S_B` 在 b 组、`S_TOOL`/`S_MULTI` 在 a 组、`smoke` 在未分组。

### 1.4 cwd（Web 上真实可见的来源）

| label | Web 可见来源 | Web 观察值（脱敏） | manifest.cwd | 一致 |
|---|---|---|---|---|
| S_MULTI | 环境面板 `[data-session-panel-project]`（`same-name` + `<TEST_ROOT>\a`）+ 悬停卡片 | `<TEST_ROOT>\a\same-name` | `<TEST_ROOT>\a\same-name` | ✅ |
| S_TOOL | 环境面板 + 悬停卡片 | `<TEST_ROOT>\a\same-name` | `<TEST_ROOT>\a\same-name` | ✅ |
| S_B | 悬停卡片（未打开其对话） | `<TEST_ROOT>\b\same-name` | `<TEST_ROOT>\b\same-name` | ✅ |
| S_BLANK | 空态无环境面板；由 workspace a 分组成员关系 + baseline 推出 | （间接）a 目录 | `<TEST_ROOT>\a\same-name` | ✅（分组归属一致；未显示） |
| smoke | 悬停卡片 | `<TEST_ROOT>\a\same-name` | （非 P0-04 夹具） | —（在未分组） |

悬停卡片原文（脱敏）：workspace a `same-name | <TEST_ROOT>\a\same-name | 创建于 …`；b 同理；session 卡第 2 行即 cwd。

## 2. S_MULTI（4 轮多轮会话）逐字段

| # | role | expected（fixture prompts / assistantTexts） | actual（Web 可见 DOM） | match |
|---|---|---|---|---|
| 1 | user | 请只回复：收到一 | 请只回复：收到一 | ✅ |
| 2 | assistant | 收到一 | 收到一 | ✅ |
| 3 | user | 请只回复：收到二 | 请只回复：收到二 | ✅ |
| 4 | assistant | 收到二 | 收到二 | ✅ |
| 5 | user | 请只回复：收到三 | 请只回复：收到三 | ✅ |
| 6 | assistant | 收到三 | 收到三 | ✅ |
| 7 | user | 请只回复：收到四 | 请只回复：收到四 | ✅ |
| 8 | assistant | 收到四 | 收到四 | ✅ |

- 可见消息 8 条 = 4 user + 4 assistant，顺序交替一致；无 tool/error。turn-process「已完成，用时 1秒」4 个、turn-tail 用量行等是 UI chrome，不计消息。
- Host（`host-events-S_MULTI`）：`user/message` 7 = 4 human + **3 injected**（runtime-context/skill-catalog/time-context，turn 1）；`assistant/message` 4；`turn/end` 4。Web：3 条注入是**隐藏 context 节点**（`data-turn-process-hidden`, visible=false），不占用户气泡；可见 user 气泡=4 ↔ human 4。
- Host human/assistant 文本与 fixture 逐字一致（见 checks `multi.host.*`）；Web 气泡文本与 fixture 逐字一致（无 markdown 差异）。

## 3. S_TOOL（只读工具会话）四阶段与工具呈现

| 阶段 | 操作 | 页面可见（摘要） | 证据 |
|---|---|---|---|
| 0 默认打开 | — | user 提问 +「已完成，用时 1秒」(折叠) + 最终 assistant；**tool-call 隐藏**（`data-turn-process-hidden`），`[data-tool]` 在 DOM 但不可见/文本空 | `web-tool-collapsed.png` / `web-tool.before.*` |
| 1 | 点击「已完成，用时 1秒」 | 出现**折叠**的 step-process 分组头「已读取文件」；工具行仍不可见 | `web-tool-process.png` / `web-tool.process.*` |
| 2 | 点击「已读取文件」 | 展开：3 条「上下文注入」(runtime-context / skill-catalog / time-context)、工具行「读取 · notes.txt」(折叠)、「思考」行、最终回答 | `web-tool-step-process.png` / `web-tool.step-process.*` |
| 3 | 点击工具行「读取 · notes.txt」 | ReadBlock：`notes.txt`，1 行 `P0-04 read-only fixture note: alpha-nonce-7f3a` + 「查看」；工具行 `data-tool="read" data-state="ok" data-variant="read" aria-expanded="true"` | `web-tool.png` (1440×1015) / `web-tool.text.txt` / `web-tool.state.json` |

逐字段（Host ↔ Web）：

| 项 | Host / fixture | Web 观察 | match |
|---|---|---|---|
| tool/call | seq17 name=`read` callId=`call_800cfc8f842745ed93dcb6bf` argumentsRaw=`{"file_path":"notes.txt"}` | 1 个 [data-tool] row：title「读取」+ path「notes.txt」；[data-chat-call-id]=`call_800cfc8f842745ed93dcb6bf`（Web 的 read variant 不渲染 raw JSON 参数，用「读取 · notes.txt」表达） | ✅ |
| tool/result | seq18 isError=false；text 含 `1: P0-04 read-only fixture note: alpha-nonce-7f3a` | ReadBlock 显示同名文件 1 行同内容；data-state=ok；无报错/审批行 | ✅ |
| assistant/message | 2 条：seq16 空 text（tool-call 步）、seq21 最终文本 | Web 可见 1 个最终回答气泡（空文本步=工具调用，不渲染成气泡）；「思考」= reasoning 行（展开后可见，不计消息） | ✅ |
| 最终回答文本 | `alpha-nonce-7f3a` ⏎  ⏎ `notes.txt` 的原文是： ⏎  ⏎ ``` ⏎ P0-04 read-only fixture note: alpha-nonce-7f3a ⏎ ``` ⏎  ⏎ 未修改任何文件。 | alpha-nonce-7f3a ⏎  ⏎ notes.txt 的原文是： ⏎  ⏎ 代码块 ⏎ P0-04 read-only fixture note: alpha-nonce-7f3a ⏎  ⏎ 未修改任何文件。 | ✅（normMd 对齐 Markdown 反引号/「代码块」标签后逐字一致） |
| 消息顺序（完全展开） | user → tool/call → assistant | user → tool → assistant（另有 3 上下文注入行、思考行、已完成/用量 chrome） | ✅ |

默认打开的 S_TOOL 看不到工具调用：**必须依次展开 turn-process → step-process → 工具行**；这不算缺失，而是该 profile 的折叠策略（`foldCompletedTurns` 等）。

## 4. S_BLANK（空对话）

| 项 | 观察 |
|---|---|
| 侧栏行 | 仅当 S_BLANK 被选中时出现；`rowKey=session:session-f7ef31a0-fd60-4921-a804-143f96f95688`，标题 **新会话**（占位），aria-selected=true，属于 a 组；此时 a 组顺序 = S_BLANK, S_TOOL, S_MULTI |
| 聊天节点 | 0（user 气泡 0 / assistant 0 / tool 0 / messages 0） |
| hero / 正文 | `探索未至之境` + `预览版` badge；composer placeholder「描述你想要构建的内容, / 调用指令, @ 文件或对话」；「仅可查看」等只读提示；无环境面板（空态） |
| document.title | `P0-04 空对话（未发消息） — DeepSeek Harness`（host 标题） |
| Host | S_BLANK blank=true；messages 全 0；events cursor 4 / 5 条 = setup + session/title + 1 条 session/end-seed；无 turn/start |
| 未新建会话 | listBeforeBlank=5、listAfterBlank=5、ID 相同；唯一 `POST /api/session/create` 发生在 blank-reload（200）→ 官方 restoreBlank 复用已有 S_BLANK |

空态进入方式：浏览器本地 `dsh.sessions.current={"sessionId":S_BLANK}` → `Page.reload` → 官方 `restoreSelection → restoreBlank → session/create {workspaceId, sessionId}` 幂等复用。未点「新会话」，未发送消息。截图：`web-blank.png`；正文：`web-blank.text.txt`。

## 5. Host 侧变化、Web 行为与局限

| 项 | 值 / 说明 |
|---|---|
| `session/list` 条数 | 5 → 5；ID 集合相同（S_B, S_TOOL, S_MULTI, S_BLANK, smoke）；`updatedAt` 全部不变 |
| cursor 变化（相对 22:25 基线） | S_MULTI 44→45、S_TOOL 25→26、S_BLANK 3→4（各 +1 `session/end-seed {}`）；S_B 20→20；smoke 19→19 |
| 本次采集内 | before/after `session/events` 完全相同（无新增 end-seed；重复打开末条已为 end-seed 的会话不追加） |
| 消息/工具/turn | 全部不变（S_MULTI 4 human+4 assistant；S_TOOL 1 human+2 assistant+1 tool call/result；S_BLANK 0；S_B 1+1） |
| end-seed 语义 | Host restore 模式加载冷会话时 append 的 restore marker（`dsh-session-store/src/index.ts:271-281`，data `{}`）；**非消息事件**，不产生 turn/step/tool；纯 RPC 读/原生/设备读不写它 |
| 网络 | 观测 `/api/session/list` 6、`/api/session/events` 11、`/api/session/create` 1（仅 blank-reload）、`/api/remote.mux` WS 4 次 open；无 `session/prompt|delete|archive|rename|fork|abort` 调用 |
| 浏览器本地 | 预置 `dsh.sessions.current=S_MULTI` 让 boot 直接走官方 restore（避免 auto-connect 复用/新建 blank）；后设为 S_BLANK + reload 进空态；`dsh.workspace.view.v5` 切换 `groupBy` 仅本地 UI 状态 |
| 未在 Web 打开 | S_B（只做侧栏/悬停/列表对照）；S_DEL 已删（不在 list/Web，events session/not-found）；S_DEL2（设备删除演示，最终采集前已删，不在本轮） |
| 相对时间/未读/agentAvailable | 侧栏「N分钟」与未读/空闲状态随时间变化；`agentAvailable` 打开期间短暂为 true；未纳入内容对照 |

### 与 lead 要求的 end-seed 说明一致

已在上文与 `web-compare.json.notes` 注明：**Web 打开冷会话会由 Host append `session/end-seed {}`（restore marker），非消息事件；消息条数/文本不受影响；原生/设备读不存在该写入。** 三条新增时间点（22:27:42.824 S_MULTI、22:28:08.714 S_TOOL、22:28:13.442 S_BLANK）见 `fixtures-manifest.json.postWebState`。

## 6. 不一致 / 需注意的呈现差异（非数据不一致）

- S_BLANK 侧栏显示「新会话」而非 host title（official blank placeholder）；`document.title` 仍是 host title。
- 默认折叠把工具调用/上下文注入/思考隐藏：S_TOOL 默认只显示 user +「已完成，用时 1秒」+ 最终回答；展开后才与 Host 的 tool/context/reasoning 对照。
- S_MULTI / S_TOOL 的「已完成，用时 1秒」「用量 … tok」「N 轮 N 步…」等是 UI chrome，不是消息；S_TOOL 的「代码块」标签/反引号在渲染中消失（用 normMd 对齐）。
- S_BLANK 空态没有环境面板，cwd 不能像其它会话那样直接显示（只由组归属推 a）；hover 也未抓 S_BLANK。
- S_B 没有打开对话，未做其正文 DOM 对照（其 host truth 由 p04-fixtures 提供）。

## 7. 检查清单（73 项；通过 73，失败 0）

| id | area | 结果 | expected（摘要） | actual（摘要） |
|---|---|---|---|---|
| list.count | identity | ✅ | 5 | 5 |
| list.order | identity | ✅ | ["session-9046f7db-bea7-4964-b8bd-5ef75e0a55e6","session-95f8fb94-6cb6-4481-9474-9761e75eac2e","session-26d590… | ["session-9046f7db-bea7-4964-b8bd-5ef75e0a55e6","session-95f8fb94-6cb6-4481-9474-9761e75eac2e","session-26d590… |
| list.ids.unchanged | identity | ✅ | ["session-9046f7db-bea7-4964-b8bd-5ef75e0a55e6","session-95f8fb94-6cb6-4481-9474-9761e75eac2e","session-26d590… | ["session-9046f7db-bea7-4964-b8bd-5ef75e0a55e6","session-95f8fb94-6cb6-4481-9474-9761e75eac2e","session-26d590… |
| list.updatedAt.stable | identity | ✅ | true | true |
| list.S_DEL.absent | identity | ✅ | {"inList":false,"inWebRows":false} | {"inList":false,"inWebRows":false} |
| list.S_DEL2.absent | identity | ✅ | {"inList":false,"inWebRows":false} | {"inList":false,"inWebRows":false} |
| list.titles.host | identity | ✅ | {"S_BLANK":"P0-04 空对话（未发消息）","S_MULTI":"P0-04 多轮会话（4 轮）","S_TOOL":"P0-04 只读工具会话","S_B":"P0-04 同名目录 B","SMOKE":… | {"S_B":"P0-04 同名目录 B","S_TOOL":"P0-04 只读工具会话","S_MULTI":"P0-04 多轮会话（4 轮）","S_BLANK":"P0-04 空对话（未发消息）","SMOKE":… |
| list.blankFlag.host | identity | ✅ | {"S_BLANK":true,"S_MULTI":false,"S_TOOL":false,"S_B":false,"SMOKE":false} | {"S_B":false,"S_TOOL":false,"S_MULTI":false,"S_BLANK":true,"SMOKE":false} |
| web.visibleSessionIds | identity | ✅ | ["session-9046f7db-bea7-4964-b8bd-5ef75e0a55e6","session-95f8fb94-6cb6-4481-9474-9761e75eac2e","session-26d590… | ["session-9046f7db-bea7-4964-b8bd-5ef75e0a55e6","session-95f8fb94-6cb6-4481-9474-9761e75eac2e","session-26d590… |
| web.S_BLANK.hiddenWhenNotSelected | identity | ✅ | {"workspaceRows":false,"flatRows":false} | {"workspaceRows":false,"flatRows":false} |
| web.titles.visible | identity | ✅ | {"S_B":"P0-04 同名目录 B","S_TOOL":"P0-04 只读工具会话","S_MULTI":"P0-04 多轮会话（4 轮）","SMOKE":"请求回复链路已通"} | {"S_B":"P0-04 同名目录 B","S_TOOL":"P0-04 只读工具会话","S_MULTI":"P0-04 多轮会话（4 轮）","SMOKE":"请求回复链路已通"} |
| web.workspaceOrder | order | ✅ | ["workspace:0dc16202-9c2b-4968-8b92-f829ab296e62","workspace:74bf1a10-0c11-4a26-9ed1-4f6b95305bac","workspace:… | ["workspace:0dc16202-9c2b-4968-8b92-f829ab296e62","workspace:74bf1a10-0c11-4a26-9ed1-4f6b95305bac","workspace:… |
| web.groupMembers | order | ✅ | {"b":["S_B"],"a":["S_TOOL","S_MULTI"],"ungrouped":["SMOKE"]} | {"b":["S_B"],"a":["S_TOOL","S_MULTI"],"ungrouped":["SMOKE"]} |
| web.groupA.updatedDesc | order | ✅ | ["session-95f8fb94-6cb6-4481-9474-9761e75eac2e","session-26d59014-0e2b-4762-b20a-7cff453f774e"] | ["session-95f8fb94-6cb6-4481-9474-9761e75eac2e","session-26d59014-0e2b-4762-b20a-7cff453f774e"] |
| web.smoke.ungrouped | order | ✅ | {"group":"workspace:","cwd":"<TEST_ROOT>\\a\\same-name","inWorkspaceA":false} | {"group":"workspace:","cwd":"<TEST_ROOT>\\a\\same-name","inWorkspaceA":false} |
| web.flat.order | order | ✅ | ["session-9046f7db-bea7-4964-b8bd-5ef75e0a55e6","session-95f8fb94-6cb6-4481-9474-9761e75eac2e","session-26d590… | ["session-9046f7db-bea7-4964-b8bd-5ef75e0a55e6","session-95f8fb94-6cb6-4481-9474-9761e75eac2e","session-26d590… |
| web.flat.groupBy | order | ✅ | flat | flat |
| web.default.groupBy | order | ✅ | {"groupBy":"workspace","orderBy":"updated","archivedFilter":"default"} | {"groupBy":"workspace","orderBy":"updated","archivedFilter":"default"} |
| web.default.autoExpandCurrentGroup | order | ✅ | {"expanded":["workspace:74bf1a10-0c11-4a26-9ed1-4f6b95305bac"],"collapsed":["workspace:0dc16202-9c2b-4968-8b92… | {"expanded":["workspace:74bf1a10-0c11-4a26-9ed1-4f6b95305bac"],"collapsed":["workspace:0dc16202-9c2b-4968-8b92… |
| workspace.baseline.items | order | ✅ | {"order":["b","a"],"a":{"title":"same-name","path":"<TEST_ROOT>\\a\\same-name","sessionIds":["session-95f8fb94… | {"order":["b","a"],"a":{"title":"same-name","path":"<TEST_ROOT>\\a\\same-name","sessionIds":["session-95f8fb94… |
| workspace.twoSameNameRowsDistinct | order | ✅ | {"namedWorkspaceRows":2,"titles":["same-name","same-name"],"distinctIds":true} | {"namedWorkspaceRows":2,"titles":["same-name","same-name"],"distinctIds":true} |
| web.hover.cwd.sessions | cwd | ✅ | {"S_B":"<TEST_ROOT>\\b\\same-name","S_TOOL":"<TEST_ROOT>\\a\\same-name","S_MULTI":"<TEST_ROOT>\\a\\same-name",… | {"S_B":"<TEST_ROOT>\\b\\same-name","S_TOOL":"<TEST_ROOT>\\a\\same-name","S_MULTI":"<TEST_ROOT>\\a\\same-name",… |
| web.hover.cwd.workspaces | cwd | ✅ | {"a":"<TEST_ROOT>\\a\\same-name","b":"<TEST_ROOT>\\b\\same-name"} | {"a":"<TEST_ROOT>\\a\\same-name","b":"<TEST_ROOT>\\b\\same-name"} |
| web.panel.cwd | cwd | ✅ | {"S_MULTI":"<TEST_ROOT>\\a\\same-name","S_TOOL":"<TEST_ROOT>\\a\\same-name"} | {"S_MULTI":"<TEST_ROOT>\\a\\same-name","S_TOOL":"<TEST_ROOT>\\a\\same-name"} |
| web.panel.projectText | cwd | ✅ | {"S_MULTI":"same-name\n<TEST_ROOT>\\a","S_TOOL":"same-name\n<TEST_ROOT>\\a"} | {"S_MULTI":"same-name\n<TEST_ROOT>\\a","S_TOOL":"same-name\n<TEST_ROOT>\\a"} |
| web.blank.cwdNotShown | cwd | ✅ | {"panelPresent":false,"group":"workspace:74bf1a10-0c11-4a26-9ed1-4f6b95305bac","manifestCwd":"<TEST_ROOT>\\a\\… | {"panelPresent":false,"group":"workspace:74bf1a10-0c11-4a26-9ed1-4f6b95305bac","manifestCwd":"<TEST_ROOT>\\a\\… |
| multi.visible.counts | S_MULTI | ✅ | {"user":4,"assistant":4,"tool":0,"error":0} | {"user":4,"assistant":4,"tool":0,"error":0} |
| multi.user.texts | S_MULTI | ✅ | ["请只回复：收到一","请只回复：收到二","请只回复：收到三","请只回复：收到四"] | ["请只回复：收到一","请只回复：收到二","请只回复：收到三","请只回复：收到四"] |
| multi.assistant.texts | S_MULTI | ✅ | ["收到一","收到二","收到三","收到四"] | ["收到一","收到二","收到三","收到四"] |
| multi.sequence | S_MULTI | ✅ | ["user","assistant","user","assistant","user","assistant","user","assistant"] | ["user","assistant","user","assistant","user","assistant","user","assistant"] |
| multi.host.counts | S_MULTI | ✅ | {"humanUser":4,"injectedUser":3,"assistant":4,"user/message-events":7,"appendSurfaceTotal":11} | {"humanUser":4,"injectedUser":3,"assistant":4,"user/message-events":7,"appendSurfaceTotal":11} |
| multi.host.userTexts | S_MULTI | ✅ | ["请只回复：收到一","请只回复：收到二","请只回复：收到三","请只回复：收到四"] | ["请只回复：收到一","请只回复：收到二","请只回复：收到三","请只回复：收到四"] |
| multi.host.assistantTexts | S_MULTI | ✅ | ["收到一","收到二","收到三","收到四"] | ["收到一","收到二","收到三","收到四"] |
| multi.hidden.injectedContext | S_MULTI | ✅ | {"contextNodes":3,"hiddenUserNodes":0,"visibleBubbles":4} | {"contextNodes":3,"hiddenUserNodes":0,"visibleBubbles":4} |
| multi.turnProcess.chrome | S_MULTI | ✅ | 4 | 4 |
| multi.updatedAt | S_MULTI | ✅ | 1797517436201 | 1797517436201 |
| tool.default.visibleMessages | S_TOOL | ✅ | {"roles":["user","assistant"],"toolRowsVisible":0,"toolNodeHidden":true} | {"roles":["user","assistant"],"toolRowsVisible":0,"toolNodeHidden":true} |
| tool.expand.chain | S_TOOL | ✅ | {"turnProcess":"已完成，用时 1秒","stepProcess":"已读取文件","toolRow":"读取\nnotes.txt"} | {"turnProcess":"已完成","stepProcess":"已读取文件","toolRow":"读取\nnotes.txt"} |
| tool.processOnly.hidden | S_TOOL | ✅ | {"toolRowVisible":false,"toolRowText":""} | {"toolRowVisible":false,"toolRowText":""} |
| tool.step.contextRows | S_TOOL | ✅ | {"visibleContextNodes":3,"hasRuntimeContext":true} | {"visibleContextNodes":3,"hasRuntimeContext":true} |
| tool.row.attrs | S_TOOL | ✅ | {"tool":"read","state":"ok","variant":"read","expanded":"true"} | {"tool":"read","state":"ok","variant":"read","expanded":"true"} |
| tool.row.text | S_TOOL | ✅ | {"title":"读取","path":"notes.txt","readLine":"P0-04 read-only fixture note: alpha-nonce-7f3a"} | {"title":"读取","path":true,"readLine":true} |
| tool.host.call | S_TOOL | ✅ | {"name":"read","argumentsRaw":"{\"file_path\":\"notes.txt\"}","callId":"call_800cfc8f842745ed93dcb6bf"} | {"name":"read","argumentsRaw":"{\"file_path\":\"notes.txt\"}","callId":"call_800cfc8f842745ed93dcb6bf"} |
| tool.host.result | S_TOOL | ✅ | {"isError":false,"containsNonce":true,"matchesCall":true} | {"isError":false,"containsNonce":true,"matchesCall":true} |
| tool.web.callId | S_TOOL | ✅ | ["call_800cfc8f842745ed93dcb6bf"] | ["call_800cfc8f842745ed93dcb6bf"] |
| tool.after.sequence | S_TOOL | ✅ | ["user","tool","assistant"] | ["user","tool","assistant"] |
| tool.user.text | S_TOOL | ✅ | 请用只读工具查看当前目录的 notes.txt，原样告诉我其中的 nonce，不要修改任何文件。 | 请用只读工具查看当前目录的 notes.txt，原样告诉我其中的 nonce，不要修改任何文件。 |
| tool.assistant.text | S_TOOL | ✅ | alpha-nonce-7f3a ⏎ notes.txt 的原文是： ⏎ P0-04 read-only fixture note: alpha-nonce-7f3a ⏎ 未修改任何文件。 | alpha-nonce-7f3a ⏎ notes.txt 的原文是： ⏎ P0-04 read-only fixture note: alpha-nonce-7f3a ⏎ 未修改任何文件。 |
| tool.host.assistantMessages | S_TOOL | ✅ | {"count":2,"firstEmpty":true,"lastNorm":"alpha-nonce-7f3a\nnotes.txt 的原文是：\nP0-04 read-only fixture note: alph… | {"count":2,"firstEmpty":true,"lastNorm":"alpha-nonce-7f3a\nnotes.txt 的原文是：\nP0-04 read-only fixture note: alph… |
| tool.noError | S_TOOL | ✅ | {"turnErrors":0,"toolState":"ok","bodyHasErrorStyle":false} | {"turnErrors":0,"toolState":"ok","bodyHasErrorStyle":false} |
| tool.reasoning.visibleWhenExpanded | S_TOOL | ✅ | {"reasoningVisibleInFinal":true,"countedAsMessage":false} | {"reasoningVisibleInFinal":true,"countedAsMessage":false} |
| tool.before.assistantText | S_TOOL | ✅ | alpha-nonce-7f3a ⏎ notes.txt 的原文是： ⏎ P0-04 read-only fixture note: alpha-nonce-7f3a ⏎ 未修改任何文件。 | alpha-nonce-7f3a ⏎ notes.txt 的原文是： ⏎ P0-04 read-only fixture note: alpha-nonce-7f3a ⏎ 未修改任何文件。 |
| blank.empty | S_BLANK | ✅ | {"nodes":0,"userBubbles":0,"assistant":0,"toolRows":0,"messages":0} | {"nodes":0,"userBubbles":0,"assistant":0,"toolRows":0,"messages":0} |
| blank.hero | S_BLANK | ✅ | ["探索未至之境","预览版"] | ["探索未至之境","预览版"] |
| blank.composer | S_BLANK | ✅ | 描述你想要构建的内容, / 调用指令, @ 文件或对话 | 描述你想要构建的内容, / 调用指令, @ 文件或对话 |
| blank.rowSelected | S_BLANK | ✅ | {"titleText":"新会话","ariaSelected":"true","group":"workspace:74bf1a10-0c11-4a26-9ed1-4f6b95305bac"} | {"titleText":"新会话","ariaSelected":"true","group":"workspace:74bf1a10-0c11-4a26-9ed1-4f6b95305bac"} |
| blank.pageTitle | S_BLANK | ✅ | true | true |
| blank.host.counts | S_BLANK | ✅ | {"cursor":4,"recordCount":5,"userMessages":0,"assistantMessages":0,"endSeed":1} | {"cursor":4,"recordCount":5,"userMessages":0,"assistantMessages":0,"endSeed":1} |
| blank.reuse.noNewSession | S_BLANK | ✅ | {"beforeCount":5,"afterCount":5,"sameIds":true,"createCalls":1} | {"beforeCount":5,"afterCount":5,"sameIds":true,"createCalls":1} |
| blank.afterBlank.events | S_BLANK | ✅ | {"cursor":4,"user":0,"assistant":0,"endSeed":1} | {"cursor":4,"user":0,"assistant":0,"endSeed":1} |
| blank.titleVsHost | S_BLANK | ✅ | {"hostTitle":"P0-04 空对话（未发消息）","webRowTitle":"新会话"} | {"hostTitle":"P0-04 空对话（未发消息）","webRowTitle":"新会话"} |
| events.cursorNow | host-state | ✅ | {"S_MULTI":45,"S_TOOL":26,"S_BLANK":4,"S_B":20} | {"S_MULTI":45,"S_TOOL":26,"S_BLANK":4,"S_B":20} |
| events.endSeedDelta.from2250 | host-state | ✅ | {"S_MULTI":1,"S_TOOL":1,"S_BLANK":1,"S_B":0} | {"S_MULTI":1,"S_TOOL":1,"S_BLANK":1,"S_B":0} |
| events.endSeedStableDuringCapture | host-state | ✅ | true | true |
| events.endSeedInLog | host-state | ✅ | {"S_MULTI":1,"S_TOOL":1,"S_BLANK":1,"S_B":0} | {"S_MULTI":1,"S_TOOL":1,"S_BLANK":1,"S_B":0} |
| events.S_DEL.notFound | host-state | ✅ | {"httpStatus":200,"ok":false,"code":"session/not-found"} | {"httpStatus":200,"ok":false,"code":"session/not-found"} |
| events.messageCountsAfterWeb | host-state | ✅ | {"S_MULTI":{"user":7,"human":4,"injected":3,"assistant":4,"tools":0,"toolResults":0,"turns":4},"S_TOOL":{"user… | {"S_BLANK":{"user":0,"human":0,"injected":0,"assistant":0,"tools":0,"toolResults":0,"turns":0},"S_MULTI":{"use… |
| events.S_B.notOpened | host-state | ✅ | {"cursor":20,"endSeed":0} | {"cursor":20,"endSeed":0} |
| events.smoke.unmodified | host-state | ✅ | {"cursor":19} | {"cursor":19} |
| network.noUserMutations | network | ✅ | [] | [] |
| network.sessionCreate | network | ✅ | [{"path":"/api/session/create","phase":"blank-reload","status":200,"count":1}] | [{"path":"/api/session/create","phase":"blank-reload","status":200,"count":1}] |
| network.observedApi | network | ✅ | {"sessionList":6,"sessionEvents":11,"create":1,"wsCount":4} | {"sessionList":6,"sessionEvents":11,"create":1,"wsCount":4} |
| manifest.captureVsFinal | manifest | ✅ | {"sameManifest":true,"generatedAt":"2026-12-17T14:36:08.300Z","sha256":"607d7951fb0e732b8ad42ae4150a0ca10ee4f1… | {"sameManifest":true,"capture":{"path":"artifacts/native/P0-04/fixtures/fixtures-manifest.json","bytes":71463,… |

## 8. 证据文件

- 截图：`web-sessions.png`（按工作区展开）、`web-sessions-default.png`（boot 折叠态）、`web-sessions-flat.png`（单列表）、`web-view-options.png`、`web-multi.png`（1440×1142 全 4 轮；另有 `web-multi-1440x900*.png`）、`web-tool-collapsed.png`、`web-tool-process.png`、`web-tool-step-process.png`、`web-tool.png`（1440×1015 全展开）、`web-blank.png`。
- 文本：`web-sessions.text.txt`、`web-sessions-flat.text.txt`、`web-view-options.text.txt`、`web-multi.text.txt`、`web-tool.text.txt` 及 before/process/step-process、`web-blank.text.txt`。
- 数据：`web-*.state.json` / `.rows.json` / `.hover.json`、`web-network.json`、`web-browser-localstorage.json`、`capture-manifest.json`、`host-*.json`。
- 夹具/真值：`../fixtures/fixtures-manifest.json`（14:36 最终版）、`../fixtures/fixture-sessions.json`、`../fixtures/host-truth.json`、`../fixtures/readonly-proof.json`。
- 可复现脚本：`capture.mjs`（采集）、`compare.mjs`（本对照，可重跑）、`dom.mjs`、`host.mjs`、`redact.mjs`（脱敏）。

> 所有 Web 证据已做占位符脱敏：`<TEST_ROOT>` / `<HOME>` / `<REPO>` / `<TEMP>`；`web-network.json` 仅 path/method/status/phase，无 query/header/body。

