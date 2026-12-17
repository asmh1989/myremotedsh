# P0-04 Web 对照（官方 Web UI vs fixtures / Host truth）

本目录是 P0-04「Web 端会话列表 / 多轮 / 只读工具 / 空态」对照的最终证据。
采集对象：隔离实例 `http://2.0.1.3:3092` 的官方 Web UI（临时 headless Edge profile，CDP，1440×900）。
对照基准：`../fixtures/fixtures-manifest.json`（最终版 14:36:08Z，sha256 `607d7951…`）、`../fixtures/fixture-sessions.json`、Host 同源只读 RPC 回读。

## 结果

- **`web-compare.json` + `web-compare.md`：73 / 73 项一致，0 失败。**
- 4 个 present 夹具（S_BLANK / S_MULTI / S_TOOL / S_B）+ lead smoke 均按预期出现；`S_DEL`（已删）与 `S_DEL2`（设备删除演示，最终采集前已删）不在 list / Web 中。
- 顺序：`session/list`（updatedAt 降序）= S_B > S_TOOL > S_MULTI > S_BLANK > smoke；Web 按工作区分组 b → a → 未分组（组内 updatedAt 降序）；单列表 = list 顺序去掉隐藏的 S_BLANK。
- S_MULTI：可见 4 user + 4 assistant，文本与顺序逐字一致；3 条 Host 注入 user/message 是隐藏 context 节点，不占气泡。
- S_TOOL：默认折叠「已完成，用时 1秒」→ 展开 turn-process →「已读取文件」step-process → 工具行「读取 · notes.txt」→ ReadBlock；`data-tool=read`、`data-state=ok`、callId `call_800cfc8f842745ed93dcb6bf`、ReadBlock 内容含 `P0-04 read-only fixture note: alpha-nonce-7f3a`；无报错/审批。
- S_BLANK：空态 hero「探索未至之境 / 预览版」、composer placeholder；0 聊天节点；侧栏仅在被选中时出现、显示占位标题「新会话」；reload 后官方 restoreBlank 发一次 `session/create` **复用** S_BLANK（list 5→5 同 ID，未新建）。

## ⚠️ 只读边界（重要）

- **Web 打开冷会话时 Host 会 append 1 条 `session/end-seed {}` restore marker**（`dsh-session-store/src/index.ts:271-281`）：S_MULTI cursor 44→45、S_TOOL 25→26、S_BLANK 3→4。**非消息事件**（不是 user/assistant/tool/turn），消息数/文本、title、updatedAt 都不变。S_B 未被 Web 打开仍 20；smoke 19。
- 因此 22:25 的 `../fixtures/host-truth.json` / `readonly-proof.json` 是 **pre-Web 基线**；Web 之后的 cursor 以最终 manifest（`postWebState` / `endSeed`）与本目录 `host-events-*` 为准。
- 纯 RPC 读（`session/list`、`session/events`）不产生此写入；**原生/设备读路径不存在该写入**（见 p04-fixtures readonly proof）。
- 本采集未发送消息、未重命名/归档/删除任何会话；网络记录中 `/api/session/*` 只有 `list / events / projections / create`（唯一 create 在 blank-reload，复用 S_BLANK）。
- 采集内 before/after 回读 cursor 相同（无新增 end-seed；末条已为 end-seed 的会话重复打开不会追加）。

## 关键证据

| 主题 | 文件 |
|---|---|
| 总对照 | `web-compare.md`、`web-compare.json` |
| 侧栏（按工作区展开 / 默认折叠 / 单列表 / 视图选项） | `web-sessions.png`、`web-sessions-default.png`、`web-sessions-flat.png`、`web-view-options.png`；`web-sessions.text.txt`、`web-sessions-flat.text.txt`、`web-sessions.rows.json`、`web-sessions.hover.json` |
| 多轮 S_MULTI | `web-multi.png`（1440×1142 全 4 轮）、`web-multi-1440x900*.png`、`web-multi.text.txt`、`web-multi.state.json` |
| 只读工具 S_TOOL（四阶段） | `web-tool.png`（1440×1015 全展开）、`web-tool-collapsed.png`、`web-tool-process.png`、`web-tool-step-process.png`、`web-tool-1440x900.png`、`web-tool.text.txt`、`web-tool.state.json`、`web-tool.before.*`、`web-tool.process.*`、`web-tool.step-process.*`、`web-tool.screenshot-meta.json` |
| 空态 S_BLANK | `web-blank.png`、`web-blank.text.txt`、`web-blank.state.json` |
| Host 读回 | `host-session-list-start/end/before-blank/after-blank.json`、`host-workspace-baseline-start/end.json`、`host-events-*.json`、`host-events-after-*.json` |
| 网络/浏览器本地状态/采集清单 | `web-network.json`（仅 path/method/status/phase，无 query/header/body）、`web-browser-localstorage.json`、`capture-manifest.json` |
| 泄漏扫描 | `leak-scan.json`（0 命中；含凭据查询标记、cookie 前缀、owner-home 路径、env key 名、原始 TEST_ROOT/用户目录/TEMP、owner token 值） |

## 复现

```powershell
# 前提：3092 在线、fixtures-manifest.json 就绪、%TEMP%\dsh-native-p04\owner-url.txt 可读
node artifacts/native/P0-04/web/capture.mjs    # 采集（约 75s；会打开 S_MULTI/S_TOOL/S_BLANK，不新开会话/不发消息）
node artifacts/native/P0-04/web/compare.mjs    # 生成 web-compare.json / web-compare.md
```

脚本：`capture.mjs`（CDP 采集）、`compare.mjs`（逐字段对照）、`dom.mjs`（页面状态抽取）、`host.mjs`（同源只读 RPC）、`redact.mjs`（脱敏）。
注意：再次运行 capture 会覆盖本目录证据；在 3092 上打开冷会话仍可能追加 end-seed（仅在末条不是 end-seed 时）。

## 呈现差异说明（非数据不一致）

- S_BLANK 侧栏用占位标题「新会话」（host title 与 document.title 仍是 `P0-04 空对话（未发消息）`）；空态无环境面板，cwd 仅由 workspace a 分组归属推出，未直接显示。
- Web 默认折叠已完成轮；S_TOOL 需依次展开 turn-process → step-process → 工具行才看到 read 详情。展开前 `[data-tool]` 在 DOM 中但 `checkVisibility=false`、文本为空。
- S_MULTI/S_TOOL 的「已完成，用时 1秒」「用量 …」「代码块」等是 UI chrome；工具行 read variant 不渲染 raw JSON 参数，用「读取 · notes.txt」+ ReadBlock 表达。
- 未在 Web 打开 S_B（只做侧栏/悬停/列表对照，未做其正文 DOM 对照）；S_DEL2 为设备删除演示，最终采集前已删，不在本轮对照。
- 侧栏相对时间（「14分钟」等）、未读/空闲、打开期间 `agentAvailable` 动态变化；未纳入内容对照，`updatedAt` 数值不变。
