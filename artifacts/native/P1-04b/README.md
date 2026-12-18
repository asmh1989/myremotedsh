# P1-03b/04b — 按项目 cwd 新建会话并回读（单切片）

> **状态：lead 自测完成 → red 独立复核：通过（有保留，仅切片）；无未决 must-fix（2026-12-18 20:20 +08；对象 HEAD `5ad1e4d` / HAP `21bd2af2…`）。** 本切片仅覆盖 P1-03 的「按项目创建后回读 cwd」与 P1-04 的「新建」、cwd 本机降级路径；**P1-03/04/05 完整项仍未通过，三框保持 `[ ]`**。历史 P0/P1-01/P1-02/P2-01/02/03 及 P1-03a/04a/05a、P2-04a 结论不变；原生仍实验预览、未默认切 Web。

> **后续状态（P1-04c 重命名切片起，2026-12-18 20:33 +08；只补充当前状态，不改本切片 20:08 证据与 red 结论）**：设备与本机 HAP 已换为 P1-04c **`86b647dc…`**（3,281,324 B；mtime 20:30:40.544；updateTime 20:30:59.052；Mission #130）。P1-04c 用本切片新建的同一空白会话（`session-0eedc011…`）做了一次真实 `session/rename` → 当前 Host title **`P1-04c 重命名核对`**（非 null）；JSONL 追加 seq 3 `session/title` → 当前 **3 帧 / 1 header + 4 事件**（3 init + 1 title；history view 4/0/0/0/4、entries 0），空态文案更新为「初始化与标题等元事件」。`updatedAt 1797595725027`、blank true、running false 不变；Host 仍 23 会话 / 2 项目（A 21/9、B 2/1（Host）；0 running）。本目录 7 图 / 7 dump / 3 事件 JSONL 快照 / red 结论是 **20:08 历史封存、不改**；`runtime-readback.mjs` 读 live JSONL，重跑会看到 4 事件（不代表原记录错误；当前只读回读见 `artifacts/native/P1-04c/runtime-readback.txt`、`host-list-*.json`、`host-readback.txt`）。P1-04c 仍仅切片（长按菜单当前仅重命名 + rename 回读）；**P1-03/04/05 完整仍未通过、三框仍 `[ ]`；P2 六框仍 `[ ]`**；本次仅追加本说明、重算 manifest（**44 = 28 作者 + 16 red-audit**）、leak-scan；受审 7 图/7 dump/JSONL/red-audit 不变。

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
3. **只发一次** POST；失败（`ok=false`）、异常（`.catch`）、响应缺有效 `sessionId` 都不自动重发。此时 `listLoaded` 仍为 true：显示错误/回执待确认横幅，其他新建按钮保持禁用，横幅仅显示 **「回读会话列表」**；只有一次成功的列表回读后才恢复按钮（防止回执未知时连点重复建会话）。成功也需先回读验证后才算成功。
4. 成功响应后自动展开目标组、清空本机搜索/筛选，再 `loadSessions()`；在列表成功回调中 `classifyCreateReadback`：
   - `verified` → `createPhase=success`，横幅展示标题（兜底 `新会话`）、项目名、缩短 cwd、耗时；提供「打开新会话」/「关闭」；不自动打开历史。
   - `cwd-mismatch` → 错误横幅，显示请求/实际 cwd（缩短），不称已成功，不重试。
   - `missing` → 错误横幅：已收到 sessionId 但当前 `session/list` 未找到；不自动重试；仅可回读。
   - 回读列表失败 → `loadSessions` 失败/异常会置 `listLoaded=false`，页面改显示既有列表错误卡「重试（重新读取 session/list）」（**不是** create 横幅内的「回读会话列表」；横幅只在 `listLoaded` 分支显示）；`failCreateReadback` 仍保留 pending sessionId 并置 `uncertain`。重试成功后再按上述分类，全程不重发 create。
5. 刷新/其他 `session/list` 成功：若还有 pending 则完成分类；否则把 error/uncertain 横幅清回 idle 并恢复按钮（该路径只回读，不重发 create）。成功横幅可手动关闭；从历史返回/刷新后仍保留直到用户关闭或页面重建。
6. 仍为 **cwd 本机降级**：不接 `workspace/follow`、不读项目官方成员/归档/置顶；不使用 `session/search`；不改 `EntryAbility`、`ConversationView`、`composer.ts`。

## 2. 提交 / 构建 / 设备绑定

| 项 | 值 |
|---|---|
| 基线 HEAD（切片前） | `19581040785c3178fdfc295252cc7fa27ff71231`（P1-03a/04a/05a 收口后，worktree clean） |
| 本切片提交 | feat `d895311d8af697e792ca17d4bb5677a14f34f5b7`（20:13:30 +08）+ docs `5ad1e4dd58ad70745fd42653b3fe61d18d5bd714`（20:13:33 +08，red 复核对象 HEAD）；收口提交见 §8。 |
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
2. **错误/边界未设备注入**：`session/create` HTTP/RPC 错误、异常、响应缺 sessionId、`cwd-mismatch`、`missing`、无项目 guard、连点/并发均仅有代码与（部分）纯函数单测；设备只验证成功路径。RPC 失败/异常/缺 id 的「回读会话列表」（只调用 `loadSessions`，不会自动重发 create）未在设备上点过；**列表回读失败**走 `listLoaded=false` 的既有列表错误卡「重试（重新读取 session/list）」，`failCreateReadback` 保留 pending + `uncertain`，重试成功后再分类；该分支同样未设备注入。**L3 低项（保留并披露）**：`parseSessionCreateValue` 只校验非空字符串，纯空白 `sessionId` 会被接受；真实 Host 不返回此类 id，后续回读会判 `missing`（不会成功绕过），本轮不改代码以保持受审 HAP/证据不变。
3. **修改 Host 夹具**：新会话被保留 → 当前 Host 为 23 会话 / A 21 / B 2 / 空对话 10；无删除接口，未清理。P1-03a/ P2-04a 的 22 会话快照为历史证据，不重写；已在各 README/manifest 说明。
4. **官方 workspace 关系不覆盖**：cwd 新建不会附带 `workspaceId`，`workspace.json` 成员数仍 3/2；界面分组按 cwd，非官方成员。官方 `workspace/follow` 的 pinned/archived、项目设置与连接详情尚未接入。
5. **仍非默认切换**：原生为实验预览；P0 核心要求/未红队复核前不默认切 native；Web 模式未改。
6. 未改 `EntryAbility.ets`、`ConversationView.ets`、`composer.ts`；无新依赖、凭据、WebView、写 RPC 以外权限；`session/create` 是唯一新增写调用；不发送 prompt；没有用户内容/凭据进入新证据。
7. 原 `host-list-*` 与 `host-create-readback` 已脱敏；作者扫描器不加载真实凭据；red 已用全仓扫描（含 `docs/native-acceptance.md` 与 red-audit、7 图字节）复核：1,261 文本 / 419 已知值 / 0 命中、high-risk 0、新增 user-path 0。

## 7. 独立复核（red-verifier）

**结论：通过（有保留，仅切片）；无未决 must-fix（0 项）**（2026-12-18 20:20 +08；对象 HEAD `5ad1e4d`、HAP `21bd2af2…`；只读）。red 独立复跑/复算：122/122 单测；HAP sha/size/mtime 与设备 updateTime 20:08:28.834、Mission #129 一致；fresh `session/list` **23 会话 / 2 组（21/2）/ blank 10 / running 0**，新会话仅 3 个隐藏初始化事件、无 title 事件；before→after 22→23、**added 1 / changed existing 0 / removed 0**；P2-04a 主会话仍 **162/18/15/0/123**；`workspace.json` 1243 B/sha `ae59e6da…` 未变、官方成员 3/2、新会话不在官方成员；7 图/7 dump 逐张一致；P1-04b interim 作者-only 28/28、P1-03a 52/52、P2-04 48/48、P2-01 66/66；全仓泄漏 **1,261 文本 / 419 已知值 / 0 命中**，high-risk 0，新增 user-path 0，7 图字节 0/0；P1-03a/P2-04 仅 README/leak/manifest 变化、历史证据/结论未改。

低项（非阻断）：**L1** `device-facts.txt` 近似时间与 dump 实际 `Generated` 差 22–36 s → 收口改为实际时间（`20:08:36/48`、`20:09:11/17/26/32/40`）并注明是 dump 时间；**L2** 回读失败时 create 横幅被 `listLoaded=false` 的列表错误卡取代（实际由「重试（重新读取 session/list）」调用 `loadSessions`，pending 保留、成功后分类、不重发 create）→ 已在 README §1/§6 与 §4K.4 改正文案，代码不变；**L3** `parseSessionCreateValue` 接受纯空白 id（回读判 missing，不构成成功绕过）→ 保留并披露，不改代码以保持受审 HAP；**L4** 收口待办→已关闭（manifest 44 = 28 作者 + 16 red-audit；状态/标题/anchor 同步）；**L5** 已知未测保留见 §6 与 §4K.4。完整独立过程、命令、数字与限制见 [`red-audit/review.md`](red-audit/review.md)、`docs/native-acceptance.md` §4K.6；red 的 16 个文件原样纳入清单，未改。

## 8. 收口

**lead 收口（2026-12-18 20:21 +08；仅 docs/README/manifest/leak-scan 同步，无代码/HAP/设备变更）**

- red 结论：**通过（有保留，仅切片）；无未决 must-fix**（2026-12-18 20:20，对象 HEAD `5ad1e4d` / HAP `21bd2af2…`）。red 的 `artifacts/native/P1-04b/red-audit/` **16 文件**原样纳入清单、未改；本收口不改 HAP、代码、设备或受审作者证据；仅改 `device-facts.txt`（L1 实际时间）、`README.md`（L2 文案 + §7/§8 状态）、docs（§4K/§12/workspace note）、`leak-scan.*` 与 `manifest.txt`。
- 收口动作：README 顶部/§1/§2/§6/§7/§8、§4K 标题/阶段状态/§4K.5（已执行）/§4K.7、§0/顶部/§8 更新为「lead 自测 → red 独立复核：通过（有保留，仅切片）；无 must-fix」；P1 行 anchor 更新到最终 §4K 标题 anchor；capabilities §12、workspace P1 插入进展同步。**P1-03/04/05 三框与 P2 六框仍 `[ ]`；原生仍实验预览、不默认切换。**
- `artifacts/native/P1-04b/manifest.txt` 收口：**44 entries = 28 作者文件 + 16 red-audit 文件**（red 文件原样纳入、未改；作者文本 LF，red 文件按工作树字节列哈希，committed blob 按 `.gitattributes eol=lf` 规范化）；manifest 不含自身。red 的 `hash-check.*`/`review.md` 记录的是 interim 作者-only **28/28**（`generatedAt` 20:13:27、commit 20:13:33），收口新增/改动作者 README/device-facts/leak-scan/manifest/docs 与 16 个 red 文件；HAP/代码/截图/UI dump/runtime/host 快照/red-audit 未改。
- 终版作者 `leak-scan.txt`：作者范围 **26 文本 / 0 新增 high-risk / 既有 P0-06 基线 1**（排除 red-audit，输出仍不加载真实凭据）；red 全仓终扫 **1,261 文本 / 419 已知值 / 0 命中**、high-risk 0、新增 user-path 0、7 图字节 secret/path 0/0（以 `red-audit/leak-audit.txt` 为准）。`host-list-before/after.json` 与 `host-create-readback.json` 均为脱敏副本；raw `--list` 仅留 `%TEMP%`。
- 最终对象不变：HAP `21bd2af263ef9bdbab9cc87b4ba98f903232079d4344c0e842a693f7b3f435fd` / 3,192,926 B / mtime 20:08:26.540 +08；设备 updateTime `1797595708834` = 20:08:28.834、Mission #129 FOREGROUND；单测 122/122（旧 115 + 新 7）；7 图 + 7 dump；Host 23 会话 / 2 项目 / blank 10 / running 0（A 21/9、B 2/1）；P2-04a 主会话 runtime 162/18/15/0/123；P1-03a **52/52**、P2-04 **48/48**、P2-01 **66/66** 未变。**仍仅 cwd 本机降级成功路径；重命名/归档/恢复/删除确认/长按/待处理/未读/懒加载/官方项目树未做，错误分支未设备注入；P1 完整未通过、不因本切片升级。**
- 本收口提交：`（在提交后由微回填记录，见 docs/native-acceptance.md §4K.7 / §8 与 git log）`。

> **后续状态（P1-04d，2026-12-18 21:08 +08；仅补充，不改本切片 20:08 证据/结论）**：本切片新建的空白会话后被 P1-04c 重命名为 `P1-04c 重命名核对`（4 隐藏事件），并在 P1-04d 被归档后恢复；当前设备/本地 HAP 为 P1-04d `98d7a7ba…`/3,398,419 B/21:01:37.329；Host 仍 23 会话/2 项目（A 21/9、B 2/1 仅 Host 快照），`archivedSessionIds=[]`、`workspace.json` sha `ae59e6da…`、P2-04a 主会话 162/18/15/0/123 未变。P1-04b 的 22→23、新会话 3 事件等为历史快照；P1-03/04/05 完整仍未通过、三框/P2 六框仍 `[ ]`。详见 ../P1-04d/README.md。

> **后续状态（P1-03c，2026-12-18 21:38 +08；仅补充，不改本切片 20:08 证据/结论）**：本切片新建的空白会话后被 P1-04c 重命名为 P1-04c 重命名核对，并在 P1-03c 官方项目树下被归档后恢复（仍未分组）；当前设备/本地 HAP 为 P1-03c 737c3006…/3,439,366 B/21:29:28.857；Host 已由 23→24 会话/2 项目（B 3、A 3、未分组 18），新增第 24 个会话为 P1-03c 在 B 组按 workspaceId 新建的 session-814ba92c…（title null/blank true，B sessionIds [814b…, a296…, 9046…]）；archived []、pinned []。历史 P1-04d 23 会话快照、P1-04b 7 图/7 dump/3 事件 JSONL 保持历史封存；P1-03c 未直接重读该 JSONL。P1-03c 仍仅切片，P1-03/04/05 完整仍未通过、P1 三框/P2 六框仍 [ ]。

> **后续状态（P1-03d，2026-12-18 22:05 +08；仅补充，不改本切片 20:08–20:22 证据/结论）**：P1-03d 在此之后加入 Host 项目管理（新建项目=`workspace/create`；重命名 `workspace/rename`；项目顺序 `workspace/insertBefore`；删除注册 `workspace/delete`）与默认未筛选树空项目组展示，见 [artifacts/native/P1-03d/README.md](../P1-03d/README.md)；本切片按项目 `workspaceId` 新建归属/cwd 行为未改，历史 44 条清单/red-audit 保持封存。当前设备/本地 HAP 为 P1-03d `cc36d5eef46cbcf509c2b0301302fc14e81ade429e078905f23c7bfafd2c3b18`/3,604,230 B/22:00:29.221；Host 仍 24 会话 / 2 项目（B 3、A 3、未分组 18），archived `[]`、pinned `[]`；P1-03d 只对新建空临时项目 alpha（`0e71a541…`）做了 create→rename→下移→上移→delete 注册（另一次 invalid-path create 被拒、状态不变），Host 24 行全程 byte-identical，最终恢复 B→A；历史证据/red-audit/历史结论与清单条目数保持封存（仅追加本注、重跑 leak-scan、刷新 manifest hash/生成时间，条目数不变）。
