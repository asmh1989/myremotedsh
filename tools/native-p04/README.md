# tools/native-p04 — P0-04 夹具 / Host 真相 / 删除演示 / 只读证明

生成并核验 **P0-04（DATA-01…09）** 的证据：隔离 DSH 0.3.0-rc.3 实例（`http://2.0.1.3:3092`，runtime `%TEMP%\dsh-native-p04`，DSH_HOME `%TEMP%\dsh-native-p04\home`）上的夹具创建、分页对照、Host 文件真相、删除/重启、只读证明、设备删除演示与 Web 打开后的 end-seed 调查。
产物默认写到 `artifacts/native/P0-04/fixtures/`；**结论/数字/限制看 `artifacts/native/P0-04/fixtures/findings.md`**，总索引是 `fixtures-manifest.json`。

零第三方依赖：Node 24 内置 + `tools/native-probe/lib/{http,pairing,evidence}.mjs`（官方 RPC 调用 / 官方配对 / 秘密断言）。脚本只在运行期读 runtime 的 `owner-url.txt`；**不打印、不写** token、cookie、配对 secret、用户主目录或仓库的绝对路径（`assertNoSecrets` + 正则 + 路径替换）。

## 脚本一览

| 脚本 | 作用 | 写操作 / 副作用 |
|---|---|---|
| `fixtures.mjs` | 主流程：`--stage create\|paginate\|delete\|truth\|manifest\|all` | create：`workspace/create`×2、`session/create`×5、7×`session/prompt`（真实模型 `np/vigo-dsv41-flash`）→ 会花模型 turn；rename；delete：**停/启 3092 一次**并删 S_DEL 的 2 个文件；其余为读 + 配对 |
| `device-delete-demo.mjs` | 设备端 DATA-05 演示 S_DEL2：`--stage create` 建 + 1 轮 prompt + rename；`--stage delete` 停/启 3092 一次、只删 S_DEL2 文件 | create：1 个 prompt；delete：**停/启 3092 一次**。`create` 后**必须停**等 lead 设备刷新确认，再 `delete` |
| `post-web-state.mjs` | 只读复核：Web 打开冷会话后 S_MULTI/S_TOOL/S_BLANK 的 `session/end-seed` 增量 + 当前 list/JSONL；写 `post-web-state.json`、`session-list-current.json` | 只 `session/list` + `session/events` 读 + 本地解码；会做一次官方配对（`.credentials.yaml` ledger 增加一条） |
| `empty-profile-check.mjs` | DATA-01：起**一次性**全新空 DSH_HOME（默认 3093/runtime `%TEMP%\dsh-native-p04-empty`；**当前应传 `--port 3193 --runtime "$env:TEMP\dsh-native-p04-empty2"`**，因为 3093 是 lead 的实例）→ `session/list` 期望 `{items: []}` → 停并删一次性 runtime | 起/停一个独立隔离实例（不碰 3092/3080/3082）；配对；结束删除该一次性 runtime |
| `leak-scan.mjs` | 扫 `artifacts/native/P0-04` + `tools/native-p04`：秘密字面量（owner token/cookie/凭据长串）与模式（token 查询参数、remote/auth cookie 对、Cookie 请求头、API key 赋值、用户主目录/仓库绝对路径等）；`--write-report` 写 `leak-scan.json` | 只读 |

## 用法

```powershell
cd <repo>
node tools/native-p04/fixtures.mjs --stage manifest      # 只重生成总索引（不联网、不写 runtime；可随时跑）
node tools/native-p04/fixtures.mjs --stage all           # 完整复现（见下“重跑注意”）
node tools/native-p04/device-delete-demo.mjs --stage create
#   → 等 lead 设备刷新看到 S_DEL2（必须先收到确认）
node tools/native-p04/device-delete-demo.mjs --stage delete
node tools/native-p04/post-web-state.mjs                 # Web 打开 3 个冷会话之后
node tools/native-p04/empty-profile-check.mjs --port 3193 --runtime "$env:TEMP\dsh-native-p04-empty2"
node tools/native-p04/leak-scan.mjs --write-report
```

公共参数（各脚本）：`--origin`（默认 `http://2.0.1.3:3092`）、`--runtime`（默认 `%TEMP%\dsh-native-p04`）、`--out`（默认 `artifacts/native/P0-04/fixtures`）；`fixtures.mjs` 另有 `--stage`、`--force`；`post-web-state.mjs` 另有 `--web-out`；`empty-profile-check.mjs` 有 `--port`、`--runtime`、`--host`。

`fixtures.mjs` 阶段：
- **create**：存在既有 runtime 会拒绝，除非 `--force`（会清隔离 home 再建；**花 7 个模型 turn**）。建 `workspace a/b`（title 均 same-name）、5 夹具（S_BLANK 空 / S_MULTI 4 轮 / S_TOOL 只读 read / S_B 同名目录 B / S_DEL 待删）、rename 为固定标题、`session/list` 快照。真实模型直接可用（`np`/`vigo-dsv41-flash`，reasoningEffort `low`，permission preset `read-only`）；`cordis.patch.yml` 只存 apiKeyEnv 引用。
- **paginate**：S_MULTI 全量翻页（maxMessages 1..9,10,11,12,22,50；`turnWindow {2,2}` ×4；20 边界；空页穷举），对 rc.3 `history.ts:132-167` 的 JS 复刻 oracle 逐页比对（39 检查）。
- **delete**：S_DEL → 停 3092 → 只删其 `session.v4.jsonl.zstd` + `session_projcache/<sid>.json` → 同 runtime 重启 → list/events/workspace/其它会话校验（16 检查）。**会停/启 3092 一次。** 已删过会跳过（幂等）。
- **truth**：host-truth（磁盘 zstd 多帧 JSONL ↔ RPC，7 检查）+ readonly-proof（13 次纯读，6 目标文件 + 5 共享文件 sha/size/mtime + 延迟复测）。**注意**：它采的是“此刻”的 cursor；本包 22:25 采完后 Web 打开又加了 end-seed，重跑会得到 45/26/4。
- **manifest**：不联网，读本目录全部 JSON 生成 `fixtures-manifest.json`（labels/workspaces/deletion/deviceDeletionDemo/postWebState/emptyProfile/verification/notes）。
- **all**：create → paginate → delete → truth → manifest。

`--force` 仅在 create 使用（重建前清空隔离 home）。**`--stage all` 不是幂等的**：会停/启 3092（delete 阶段）并重花模型 turn。

## 重跑注意（重要）

- **证据已冻结**：`artifacts/native/P0-04/fixtures/` 里的数字（cursor 44→45、S_DEL2、end-seed 时间、删除等）是 2026-12-17 22:23–22:33 那次运行的；复跑会生成新时间戳/新 id 并覆盖同名文件。**不要为了“验证”重跑 `all`**；`--stage manifest` 是安全的。
- `create` 无 `--force` 会拒绝（runtime 已存在）；`--force` 会重新花模型 turn 并改变所有 sessionId（p04-web/lead 的对照会失效）。
- `device-delete-demo.mjs --stage create` 只在 `device-delete-demo.json` 无 present S_DEL2 时建；**delete 必须先等 lead 设备确认“已刷新”**（不能自己建完就删）。
- `delete` / `device-delete-demo delete` 会**停/启 3092**（约 10–20 秒；owner-url token 变、owner PID 变；`.credentials.yaml` ledger 增长；`profiles/web/cordis.yml` mtime-only 重写）。重启后 4 夹具变 cold（`agentAvailable=false`、`projectionsKind=cached`）。
- `empty-profile-check.mjs` 默认端口 3093 当前被 **lead 的 DATA-01 空实例**占用 → 传 `--port 3193 --runtime "$env:TEMP\dsh-native-p04-empty2"`；它会拒绝占用中的端口/已存在的 runtime，结束停实例并删自己的一次性 runtime（**不会**删 lead 的 `%TEMP%\dsh-native-p04-empty`）。不要用它去动 3093/3080/3082。
- **Web 打开冷会话会追加 `session/end-seed {}`**（`dsh-session-store/src/index.ts:271-281` restore 分支；不是消息/turn/tool；不影响消息/标题/updatedAt/blank）。这是 Host 写入：22:25 的 `host-truth.json`/`readonly-proof.json` 只代表 Web 之前；Web 之后当前 cursor 是 45/26/4/20（S_MULTI/S_TOOL/S_BLANK/S_B）。再打开不会再多增（末条已是 end-seed）。`post-web-state.mjs` 记录当前态。
- 官方配对会改隔离 `.credentials.yaml`（credential + remote-login ledger）：每次配对新增条目并异步重写；**不是 session 读取副作用**。纯读轮里它不变（`readonly-proof.json`）；带配对的阶段窗口内增长（`delete-check*.json` 的 `notes` / `homeAfterDeleteStage`）。`profiles/web/cordis.yml` 每次重启 mtime-only 重写（内容同）；`.anonymous-user-id`、`cordis.patch.yml` 不变。
- 删除只删指定会话自己的文件（`sessions/<cwdKey>/<sessionId>/…` 与 `storages/session_projcache/sessions/<sid>.json`），不递归、不碰其它会话。脚本会用 `rmdir` 清 0 文件的空 session 目录并记入 `steps.deleted.removedEmptySessionDirs`（早期运行曾因路径深度 3/4 写错留下空目录，22:33:21 已清理并在 `emptyDirCleanup` 记录；现 guard 已修为 4 段）。
- rc.3 **Web 无删除会话入口**（仅归档）：本工具的删除 = Host 文件删除 + 重启；S_DEL/S_DEL2 两条记录分开。验收 DATA-05 的“经官方 Web UI 删除”需 lead/red 另行裁定。

## 证据文件（`artifacts/native/P0-04/fixtures/`）

`fixtures-manifest.json`（总索引）、`findings.md`（结论/限制/复现）、`fixture-sessions.json`、`session-list.json` / `session-list-after-restart.json` / `session-list-current.json`、`pagination-checks.json`、`events-page-1.json` / `events-page-2.json`（maxMessages=4 前两页）、`tool-session-events.json`、`host-truth.json`、`readonly-proof.json`、`delete-check.json`（S_DEL）、`device-delete-demo.json` + `delete-check-del2.json`（S_DEL2 设备演示）、`post-web-state.json`、`empty-profile-check.json`、`rpc-log-*.json`（create/paginate/delete/delete-after-restart/truth/del2-create/del2-delete）、`stage-status.json`、`leak-scan.json`。

`fixtures-manifest.json.labels`：`S_BLANK,S_MULTI,S_TOOL,S_B,S_DEL,S_DEL2`（含完整 sessionId、cwd label、workspaceId、title、blank、human/assistant/append 消息数、turn/tool、当前 `eventCursor/eventCount`、`cursorAt2250Snapshot`、`endSeed`、`listCurrent`）；`deviceDeletionDemo`、`postWebState`、`emptyProfile`、`deletion`、`verification` 各有摘要。**当前 cursor**：S_MULTI 45（46 ev）、S_TOOL 26（27）、S_BLANK 4（5）、S_B 20（21）、smoke 19（20）；S_DEL/S_DEL2 已删除。

## 限制

- 单实例、单真实模型、单 S_MULTI 分页对象；`turnWindow` 仅 `{minMessages:2,minTurns:2}`；`session/list` 无“最近消息文本”；未测非 0 起点日志/追加后固定切面的行为。
- `session/end-seed` 归因来自源码分支 + 事件时间 + p04-web 快照/确认；无请求级日志。`.credentials.yaml` 增量按 ledger 结构与配对时机判定，未逐条对应到单次配对请求。
- 只验证 `session/events` 的 not-found 形状（S_DEL、S_DEL2、从未存在的 id 相同）；未逐一验证其它读端点。
- 设备树/截图与 Web 逐字段对照分别由 lead 的 `artifacts/native/P0-04/device/`、p04-web 的 `artifacts/native/P0-04/web/` 提供；本工具不生成/修改它们。
