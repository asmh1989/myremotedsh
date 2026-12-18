# P1-03b/04b — 按项目 cwd 新建会话并回读（单切片）

> **状态：作者交付完成，待 red 独立复核（2026-12-18 20:11 +08）**。本切片仅覆盖 P1-03 的「按项目创建后回读 cwd」与 P1-04 的「新建」、cwd 本机降级路径；**P1-03/04/05 完整项仍未通过，三框保持 `[ ]`**。历史 P0/P1-01/P1-02/P2-01/02/03 及 P1-03a/04a/05a、P2-04a 结论不变；原生仍实验预览、未默认切 Web。

## 0. 结论

在真实 Host `http://2.0.1.2:3092` 与已安装 P1-04b HAP 的 HarmonyOS 模拟器 `dsh_remote_api26` 上，纯 ArkUI 会话列表新增每个有 cwd 的项目组各一个 44vp **「新建」** 按钮：

- **一次点击 = 一次 `session/create`**（`{ request: { cwd } }`，不自动重试、无幂等键假设），然后立即 `session/list` 回读，**只有同时验证 `sessionId` 与 `cwd` 匹配**才显示「会话已新建」。
- 实测按项目 A 新建：Host 22 → **23 会话**；A `same-name` 20 → **21 会话 / 空对话 9**；B 2 / 空对话 1 不变。新会话 `session-0eedc011-2f71-421d-880d-a47817f1bb04`，`blank=true, running=false, agentAvailable=true`，cwd 为 A 的 `%TEMP%\dsh-p0-test\native-p04\a\same-name`；Host `title=null`，UI 用既有兜底显示 **新会话**。
- 新建后同页出现成功横幅：`已新建并回读：新会话 · 项目 same-name · cwd %TEMP%\dsh-p0-test\native-p04\a\same-name（107 ms）`，A 组首行即新 `新会话` 行（`空对话` 标签，无 `冷会话` 标签），总览与组计数同步。
- 点横幅「打开新会话」进入历史：`事件 3 · 用户 0 · 助手 0 · 工具 0 · 隐藏 3`、`此会话还没有消息`、`只包含会话初始化事件（3 条）`；Composer 可见，**未发送、未停止**。返回、关闭横幅、顶栏刷新、强停冷启动后，23/2、A 21/9、新行仍存在。
- Host 回读：after 列表相对 before **只新增 1 行，既有 22 行字段 0 变化、0 删除**；新会话 JSONL 仅 2 帧、1 header + 3 个隐藏初始化事件（`permission/preset`、`sandbox/mode`、`approval/policy`），0 消息、0 标题事件。P2-04a 主会话保持 **162/18/15/0/123** 未变。
- **非 workspace/follow**：本次以 `cwd`（而非 `workspaceId`）创建，`%TEMP%\dsh-native-p04\home\storages\workspace.json` mtime 仍为 2026-12-17 23:34:16.225、sha256 不变、两个官方 workspace 成员数仍 3/2；因此新会话只进入本机 cwd 分组，不进入官方项目成员关系。P1-03 官方项目语义仍缺。

| 自检 | 结果 |
|---|---|
| 单元测试 `node --test tests/unit/*.test.ts` | **122 pass / 0 fail**（旧 115 + 新 `session-create.test.ts` 7） |
| 构建 | `BUILD SUCCESSFUL in 8 s 976 ms`（仅既有 ArkTS 弃用告警）；HAP **3,192,926 B** / sha256 `21bd2af2…` / mtime 20:08:26.540 |
| 设备安装与前后台 | `hdc install -r` 成功；`bm updateTime 1797595708834` = 20:08:28.834；Mission **#129** FOREGROUND；冷启动后仍 #129 FOREGROUND |
| 新建回读 | 23/2；A 21/9；added 1 / changed existing 0 / removed 0；新会话 cwd 匹配；空白/空闲/可继续 |
| 历史与持久化 | 新会话空历史 3/0/0/0/3；返回、关闭横幅、刷新、冷启动后均保留 |
| 既有夹具只读性 | P2-04a 主会话 162/18/15/0/123 不变；新会话仅初始化事件；`workspace.json` 未写；未发送任何 prompt |
| 可知限制 | 错误/回执不确定/缺 id/cwd 不一致/回读失败分支仅代码与单测；未在设备注入；长按菜单/重命名/归档等仍未做 |

## 1. 本切片实现

| 文件 | 变更 |
|---|---|
| `app/entry/src/main/ets/core/sessions/session-create.ts`（新，89 行） | 纯 TS：`buildSessionCreateArgs(cwd)` **只生成 `{request:{cwd}}`**；`parseSessionCreateValue` 严格校验非空 `sessionId`（`agentPreset` 可选归一为 `''`）；`findSessionById`；`classifyCreateReadback(sessions, sessionId, cwd)` → `verified` / `cwd-mismatch` / `missing`；`shortSessionId` 仅供提示，不作稳定键。 |
| `app/entry/src/main/ets/workspace/NativeWorkspacePage.ets`（+272/−2；现 3354 行） | `@State createPhase/createBusy/createTargetKey/createTargetName/createMessage/createdSessionId/createdTitle/createdCwd` + private pending 字段；`newSessionInGroup`、`failCreateReadback`、`finishCreateReadback`、`retryCreateReadback`、`dismissCreateNotice`、`openCreatedSession`、`isCreateBlocked`；`loadSessions` 成功/失败/异常分支接入回读分类；项目组头新增 44vp「新建」；横幅（成功/创建中/错误/回执待确认）与「打开新会话 / 关闭 / 回读会话列表」；底部说明更新。 |
| `tests/unit/session-create.test.ts`（新，87 行） | 7 测：精确 args（无 workspaceId/幂等键）；value 解析接受/拒绝；回读 verified/mismatch/missing；`shortSessionId`。 |

**行为规则（均据真实能力与当前 Host 合同）**

1. 仅非 `无项目` 组显示「新建」；无 cwd 组不显示创建按钮，方法内也有 guard。按钮 44vp 触区、`accessibilityText` 说明按 cwd 新建且不自动重试。
2. 点击后 `createBusy=true`、所有新建按钮 `.enabled(false)`/降透明；`projectRenderKey` 追加 `createBusy|createTargetKey|createPhase`，确保组头「新建中」/禁用状态在 `ForEach` 下刷新（沿用 P1-03a 的视图修订键说明，不是纯稳定键）。
3. **只发一次** POST；失败（`ok=false`）、异常（`.catch`）、响应缺有效 `sessionId` 都不自动重发。失败/不确定时其他新建按钮保持禁用，仅显示 **「回读会话列表」**；只有一次成功的列表回读后才恢复按钮（防止回执未知时连点重复建会话）。成功也需先回读验证后才算成功。
4. 成功响应后自动展开目标组、清空本机搜索/筛选，再 `loadSessions()`；在列表成功回调中 `classifyCreateReadback`：
   - `verified` → `createPhase=success`，横幅展示标题（兜底 `新会话`）、项目名、缩短 cwd、耗时；提供「打开新会话」/「关闭」；不自动打开历史。
   - `cwd-mismatch` → 错误横幅，显示请求/实际 cwd（缩短），不称已成功，不重试。
   - `missing` → 错误横幅：已收到 sessionId 但当前 `session/list` 未找到；不自动重试；仅可回读。
   - 回读列表失败 → `uncertain` 横幅保留 pending sessionId；「回读会话列表」确认；成功后按上述分类。
5. 刷新/其他 `session/list` 成功：若还有 pending 则完成分类；否则把 error/uncertain 横幅清回 idle 并恢复按钮（该路径只回读，不重发 create）。成功横幅可手动关闭；从历史返回/刷新后仍保留直到用户关闭或页面重建。
6. 仍为 **cwd 本机降级**：不接 `workspace/follow`、不读项目官方成员/归档/置顶；不使用 `session/search`；不改 `EntryAbility`、`ConversationView`、`composer.ts`。

## 2. 提交 / 构建 / 设备绑定

| 项 | 值 |
|---|---|
| 基线 HEAD（切片前） | `19581040785c3178fdfc295252cc7fa27ff71231`（P1-03a/04a/05a 收口后，worktree clean） |
| 本切片提交 | 见本目录 §8 收口回填（feat + docs/red 收口后） |
| **最终 HAP** | `app/entry/build/default/outputs/default/entry-default-unsigned.hap` · **3,192,926 B** · mtime **2026-12-18 20:08:26.540 +08** · SHA-256 **`21bd2af263ef9bdbab9cc87b4ba98f903232079d4344c0e842a693f7b3f435fd`** |
| 构建历史 | 本切片仅 1 个候选；无被废弃中间构建/截屏/dump。构建日志 `build.txt`：`BUILD SUCCESSFUL in 8 s 976 ms`，仅既有 ArkTS deprecation 告警（含 `Index.ets` getContext 等既有项）。 |
| 设备安装 | `hdc -t 127.0.0.1:5555 install -r <HAP>` 成功；`bm dump` `updateTime 1797595708834` = **20:08:28.834 +08**；`installTime 1797582584917` 不变；`aa force-stop` + `aa start -a EntryAbility -b com.asmh1989.dshremote`；Mission **#129** FOREGROUND。 |
| 设备 | `dsh_remote_api26` / `127.0.0.1:5555` / HarmonyOS 7.0.0 / API 26 / 1320×2232 物理像素 / shell 440vp 单栏手机布局。 |
| Host / runtime | `http://2.0.1.2:3092`，未停/未启/未重装；runtime `%TEMP%\dsh-native-p04`；`session/create` + `session/list` 读写由设备 App 发出一次。 |
| 单测 | `node --test tests/unit/*.test.ts` → 122 pass / 0 fail（`unit-tests.txt`）。 |

> **Host 夹具已从 22 增至 23**：本切片保留该新建的空白会话作为真实设备证据，未删除（协议无 `session/delete` 且不伪造清理）。A 组现在 21 会话 / 9 空对话，B 组 2 / 1，总 23 / 2 项目，0 running。P1-03a 的证据与 red 结论是其在 `c3f2a3c4…`、22 会话时点的封存记录；P2-04a 的证据/受审 HAP 同样为历史时点，其主会话运行时本次未变。`P1-03a/README.md`、`P2-04/README.md` 与 manifest 已同步本说明。

## 3. 设备实测（最终 HAP `21bd2af2…`，2026-12-18 20:08–20:09）

| 步骤 | 截图 / dump | 实际观察 |
|---|---|---|
| 1. 新 HAP 首次进入默认列表 | `final-01-before-create.jpeg` / `ui-01-before-create.txt` | 22 会话 / 2 项目；A 20/8 空对话，B 2/1；两组均展开、无置顶；空搜索/全部筛选、键盘收起；每组头有 **新建 / 置顶 / 收起** 三按钮（A 新建 top 1110,left 699,162×132）；点 (780,1176)。 |
| 2. 点 A 新建 → 回读成功 | `final-02-created-readback.jpeg` / `ui-02-created-readback.txt` | 共 23 会话 / 2 项目；刷新于 20:08 · 28 ms；会话已新建；`已新建并回读：新会话 · 项目 same-name · cwd %TEMP%\dsh-p0-test\native-p04\a\same-name（107 ms）`；A 共 21 / 空对话 9；A 首行 `新会话`（空对话；更新 20:08；`session-0eedc011-2f71-421d-880d-…`）；点「打开新会话」(222,1327)。 |
| 3. 打开新会话历史 | `final-03-created-history.jpeg` / `ui-03-created-history.txt` | 标题 `新会话`；`实时流 · 可发送`；`事件 3 · 用户 0 · 助手 0 · 工具 0 · 隐藏 3`；`此会话还没有消息`；`只包含会话初始化事件（3 条），没有可显示的对话内容。`；Composer 可见（未发送）；点返回 (189,359)。 |
| 4. 返回列表 | `final-04-back-list.jpeg` / `ui-04-back-list.txt` | 23/2；刷新于 20:09 · 39 ms；成功横幅（原 107 ms 文本）仍在；A 21/9；新行仍首；点「关闭」(463,1327)。 |
| 5. 关闭横幅 | `final-05-banner-dismissed.jpeg` / `ui-05-banner-dismissed.txt` | 横幅消失；23/2；A 21/9；B 2/1；新 `新会话` 仍在 A 首行；刷新于 20:09 · 39 ms。 |
| 6. 顶栏刷新 | `final-06-refreshed.jpeg` / `ui-06-refreshed.txt` | 刷新于 20:09 · 32 ms；23/2；A 21/9；B 2/1；新行仍首；无横幅（未重发 create）。 |
| 7. 强停冷启动 | `final-07-after-restart.jpeg` / `ui-07-after-restart.txt` | `aa force-stop` + `aa start` 后：刷新于 20:09 · 27 ms；23/2；A 21/9；B 2/1；新行仍首；无横幅；Mission #129 FOREGROUND。设备停于此默认列表（无查询/筛选、无置顶、两组展开、键盘收起）。 |

设备操作均为 `Emulator -instance dsh_remote_api26 -click "x y"` 与 `hdc snapshot_display` / `Emulator -uiLayout -i`；**唯一写操作为 A 组「新建」触发的一次 `session/create`**。未发送 prompt/stop/cancel，未重命名/归档/删除/置顶远端，未改搜索内容（仅成功回读前自动清空既有本机筛选，本场景原本为空）。详细坐标与文本见 `device-facts.txt`、`ui-evidence-summary.txt`。

## 4. Host / runtime / workspace 回读

- `host-list-before.json`（脱敏，22 行）→ `host-list-after.json`（脱敏，23 行）：所有 cwd 用户目录前缀替换为 `%TEMP%`；原始 `--list` 输出仅留 `%TEMP%`，不入库。
- `host-create-readback.json`：before（22；A 20、B 2；blank 9；running 0）→ after（23；A 21、B 2；blank 10；running 0）；**added 1、changed existing 0、removed 0**；新会话字段：`sessionId=session-0eedc011-2f71-421d-880d-a47817f1bb04`、`title=null`、cwd A（sanitized）、`blank=true`、`running=false`、`agentAvailable=true`、`updatedAt=1797595725027`（20:08:45.027）、`projectionsKind=sequenced`、`projectionsAsOfSeq=2`、`formatStatus=current`。
- `runtime-readback.mjs` → `runtime-readback.txt`（只读解 JSONL，无 Host RPC/无凭据/不打印 cwd）：
  - P2-04a 主会话 `session-cd93f221-…`：仍 **162/18/15/0/123**（与 P2-04a 收口快照一致；本次未写它）。
  - 新会话：2 zstd 帧；4 行 = 1 header + **3 事件**；seq 0..2 连续；类型 `permission/preset`、`sandbox/mode`、`approval/policy`；`extractHistoryView` = events 3、user 0、assistant 0、toolCalls 0、toolResults 0、hiddenEvents 3、entries 0；**无 title 事件**（故 Host title null，`新会话` 仅是 UI 兜底）。
- `%TEMP%\dsh-native-p04\home\storages\workspace.json`：mtime 2026-12-17 23:34:16.225、1243 B、sha256 `ae59e6da257da903ed61b6bf064c0ecadb626b7759807dfa8f0a3ed31dfb7517`；`global.workspaceIds` 2、`archivedSessionIds=[]`、`pinnedSessionIds=[]`；a workspace sessionIds 3、b 2。**未因本次 cwd 创建而变化**。说明：P1 列表是 cwd 分组降级，官方 workspace 只看到 5 个成员；本次新会话不加入官方 workspace 成员。

## 5. 证据清单（本目录）

| 类别 | 文件 |
|---|---|
| 截图 7 | `final-01-before-create.jpeg`、`final-02-created-readback.jpeg`、`final-03-created-history.jpeg`、`final-04-back-list.jpeg`、`final-05-banner-dismissed.jpeg`、`final-06-refreshed.jpeg`、`final-07-after-restart.jpeg`（全部 1320×2232 JPEG；人工审阅仅测试夹具标题/路径、截断 UUID、`%TEMP%`、新 `新会话` 行/横幅、2.0.1.2 origin；无秘密/用户目录路径） |
| UI dump 7 | `ui-01-before-create.txt`、`ui-02-created-readback.txt`、`ui-03-created-history.txt`、`ui-04-back-list.txt`、`ui-05-banner-dismissed.txt`、`ui-06-refreshed.txt`、`ui-07-after-restart.txt`（LF 正常化） |
| 事实/说明 | `README.md`、`hap-facts.txt`、`device-facts.txt`、`ui-evidence-summary.txt`、`host-readback.txt` |
| 构建/测试 | `build.txt`、`unit-tests.txt` |
| Host 脱敏回读 | `host-list-before.json`、`host-list-after.json`、`host-create-readback.json` |
| 运行时 | `runtime-readback.mjs`、`runtime-readback.txt` |
| 作者扫描/清单 | `leak-scan.cjs`、`leak-scan.txt`、`manifest.txt`（作者文件；`red-audit/` 若存在则原样列清单、不计入作者扫描范围） |

## 6. 限制与诚实缺口

1. **P1-03 / P1-04 / P1-05 仍全部未通过**：本切片仅 P1-03「按项目创建后回读 cwd」与 P1-04「新建」的 cwd 降级路径。
   - 未做：`workspace/follow` 官方项目树/成员/项目选中/创建/重命名/删除/归档/最近/置顶/底部连接详情；本地项目「新建项目」（目录选择）与官方归档；`session/rename` 重命名；归档/恢复；删除确认（协议无 `session/delete`，rc.3 仅归档）；长按菜单；待处理/未读（无真实数据源）；`session/search` 或范围扩展；稳定键 `LazyForEach`/分页懒加载；`session/state` 轮询等。
   - 新建只覆盖有 cwd 的项目组；`无项目` 组不显示新建。`agentPreset` 未指定（使用 Host 默认）；返回的 `agentPreset` 已解析但未在 UI 展示。
2. **错误/边界未设备注入**：`session/create` HTTP/RPC 错误、异常、响应缺 sessionId、`cwd-mismatch`、`session/list` 回读失败（`uncertain`）、缺失（`missing`）、无项目 guard、连点/并发均仅有代码与（部分）纯函数单测；设备只验证成功路径。失败横幅中「回读会话列表」不会自动重发 create，成功回读后恢复按钮；该交互未在设备上实际点过。
3. **修改 Host 夹具**：新会话被保留 → 当前 Host 为 23 会话 / A 21 / B 2 / 空对话 10；无删除接口，未清理。P1-03a/ P2-04a 的 22 会话快照为历史证据，不重写；已在各 README/manifest 说明。
4. **官方 workspace 关系不覆盖**：cwd 新建不会附带 `workspaceId`，`workspace.json` 成员数仍 3/2；界面分组按 cwd，非官方成员。官方 `workspace/follow` 的 pinned/archived、项目设置与连接详情尚未接入。
5. **仍非默认切换**：原生为实验预览；P0 核心要求/未红队复核前不默认切 native；Web 模式未改。
6. 未改 `EntryAbility.ets`、`ConversationView.ets`、`composer.ts`；无新依赖、凭据、WebView、写 RPC 以外权限；`session/create` 是唯一新增写调用；不发送 prompt；没有用户内容/凭据进入新证据。
7. 原 `host-list-*` 与 `host-create-readback` 已脱敏；扫描器不加载真实凭据；red 需用其全仓扫描（含 `docs/native-acceptance.md` 与 red-audit）复核。

## 7. 独立复核（red-verifier）

> 待 red 写入；本节及 §8 收口由 red/lead 在复核后回填。作者不预写通过结论。

## 8. 收口

> 待 red 独立复核与 lead 收口；当前状态：作者交付完成，待复核。
