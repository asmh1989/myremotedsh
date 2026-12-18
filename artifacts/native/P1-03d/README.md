# P1-03d — Host 项目管理：项目注册 / 重命名 / 顺序 / 删除注册 + 默认树空项目组（单切片）

> **状态：red 独立复核（2026-12-18 22:10–22:23 +08）通过（有保留，仅切片；未决 must-fix 0；原 MF-1 按明示 0 项目切片限制关闭，不修代码；R-L13–R-L17 低项/保留项）→ lead 收口完成（2026-12-18 22:26 +08）；red task-29 终稿轻量复核维持通过（无新增 must-fix；N-L1/N-L2 doc-only 已修）。** 本切片只覆盖 P1-03 的「Host 项目注册（`workspace/create`）/ 重命名（`workspace/rename`）/ 项目顺序（`workspace/insertBefore`）/ 删除注册（`workspace/delete`）+ 默认未筛选树显示空 Host 项目组」；**不是 P1-03 完整交付；P1-03/04/05 完整仍未通过，P1 三框 `[ ]`、P2 六框 `[ ]`；原生仍实验预览、不默认切 native；Web 未改。** 基线 HEAD `3edf7916cb1a451005c6b4aa005cce7f160560bb`（P1-03c final record）；最终 HAP `cc36d5ee…` / 3,604,230 B / 22:00:29.221 +08（2 次成功构建、1 次安装）；设备/证据见 §2/§4；red 结果待 §7。

## 0. 结论（lead 自测 + red 独立复核；通过（有保留，仅切片））

- **red 独立复核（22:23 +08）：通过（有保留，仅切片）；未决 must-fix 0 项**（原 MF-1 以明示 0 项目切片限制关闭、不称已修复；R-L13–R-L17 低项/保留项；独立 175/175、HAP/设备/Host/作者 64 清单全部独立核对；red-audit 17 文件原样纳入，收口 manifest **81 = 64 作者 + 17 red**；详见 §7/§8 与 [`red-audit/review.md`](red-audit/review.md)）。
- **切片范围限制（red MF-1，不修代码、不重建 HAP）**：`新项目` 仅在 `workspace/follow` ready 且当前 `wsItems.length>0`（至少 1 个 Host 项目）时可用；Host 0 个项目（follow ready 但 `items=[]`）时按钮禁用、app 内无其他 `workspace/create` 入口 → **本切片不支持在 app 内注册首个项目**，需外部/其他客户端先有 ≥1 个项目；0 项目状态未设备实测，后续切片补；详见 §1.1/§6 L18。
- **已实现并在 440vp 深色单栏模拟器实测成功路径**：① `新项目`：手动输入 Host 上已存在目录的绝对路径（**不调用手机文件选择器，也不调用 Host 目录选择器；不创建目录**）→ 一次 `workspace/create` → 新项目 `alpha` 以 `created:true` 前插 Host 顺序首位，空项目组在默认视图可见（`Host 项目 3 个`，会话仍 24、未分组仍 18）；② 点 Host 项目标题/路径打开 `Host 项目管理` → `重命名项目`：一次 `workspace/rename` → 标题变为 `P1-03d 临时项目`，path/顺序/成员不变；③ `下移项目` / `上移项目`：各一次 `workspace/insertBefore`，fresh 基线顺序分别变为 `B → alpha → A`、再恢复 `alpha → B → A`；④ `删除项目注册`：一次 `workspace/delete` → 项目注册消失、默认树恢复 2 项目（B→A）、24 个会话行与 before 完全一致、fixture 目录仍存在；⑤ 冷启动后仍为 24 / Host 项目 2 / 未分组 18，无残留 alpha；⑥ 错误路径 `workspace/invalid-path` 被映射为中文错误，未注册、未自动重试、状态不变。
- **Host 回读**：`host-admin-readback.json` 12 项检查 **全 PASS**（`allChecksPass=true`）；8 份只读快照（before / after-create / after-rename / after-move-down / after-move-up / after-delete / after-restart / after-invalid）中 **24 个会话行逐字节相同**；B/A 的 title/path/sessionIds 全程不变；archived/pinned 全为 `[]`；唯一变化是临时项目 `alpha`（`0e71a541-f01e-4e3a-96a3-6522a429ab83`，`D:\dsh-fixtures\p1-03d\alpha`，0 成员）的注册/标题/顺序，最后被删除注册。
- **证据**：22 张 1320×2232 JPEG + 23 份 dump（ui-23 dump-only）+ 8 份 Host 快照 + `host-admin-readback.json` + `device-facts.txt` / `hap-facts.txt` / `build.txt` / `hilog-key-lines.txt` / `ui-evidence-summary.txt` / `unit-tests.txt` + red-audit 17 文件（独立复核；原样纳入；作者 64 + red 17 = 81 entries）。无凭据/owner URL/真实用户 profile 路径入库；fixture 路径为 `D:\dsh-fixtures\p1-03d\alpha`（非用户目录）。
- **测试/构建**：`node --test tests/unit/*.test.ts` → **175 pass / 0 fail**（19 个测试文件：旧 156 + 新 `workspace-admin.test.ts` 17 + `session-project-tree.test.ts` +2）；HAP 构建 **2 次成功、0 失败**（第 1 次新增重复 accessibility id 告警；拆 id 后第 2 次无该告警），仅第 2 次 HAP 安装 1 次（updateTime 22:00:43.984 +08；installTime 不变；Mission #142 FOREGROUND）。
- **写账**：设备共 **6 次 workspace RPC** = 5 次接受的状态变更（create / rename / move-down / move-up / delete，全部只作用于新的空临时项目 alpha）+ 1 次 `workspace/create` 被拒绝（不存在的路径）；**无预检写、无自动重试、无未披露写**；未调用 `session/create`、archive/unarchive、pinSession/unpinSession、insertSessionBefore、session/rename、session delete 或任何其他写 RPC。**不是 P1-03/04/05 完整通过。**

## 1. 行为与规则

### 1.1 新建 Host 项目（`workspace/create`）
- 入口：会话列表页头 `新项目` 按钮（`id project-create-open`；仅在 `workspace/follow` ready **且 `officialTreeActive()` 为真（`wsItems.length > 0`，即当前至少 1 个 Host 项目）**、非已归档、无其他弹层/忙态时可用；`canOpenProjectCreate()` 依赖 `officialTreeActive()` = `wsFollowState==='ready' && wsItems.length>0`）；点击打开底部对话框 `新建 Host 项目`。
- **0 Host 项目限制（red MF-1；切片范围，不修代码、不重建 HAP）**：当 Host 项目清单为空（fresh 0 项目，或全部项目注册被删除）时，follow 已 ready 但 `wsItems.length===0` → 页面保持 cwd 降级树、`新项目` 按钮**禁用**；app 内没有其他 `workspace/create` 入口 → **本切片不支持在 app 内注册首个 Host 项目**。需先由其他客户端/既有 Host 状态使项目数 ≥1，之后才能打开对话框并注册更多项目。该 0 项目状态未设备实测（设备全程 2–3 项目）；后续切片补。详见 §5/§6 L18。
- 输入：`TextInput`（`id project-create-input`）手动输入 **Host 上已存在目录的绝对路径**。UI 明确写「不调用手机文件选择器，也不创建目录」；**没有** `workspace/pickDirectory`、**没有**手机文件选择器、**没有**目录浏览器；Host 负责校验绝对路径与目录是否存在，失败返回 `workspace/invalid-path`。
- 请求：`buildWorkspaceCreateArgs(path)` 仅 trim 后精确返回 `{request:{path}}`；无额外字段、无幂等键。一次确认只调用一次 `workspace/create`。
- 响应：严格解析 `{workspace,created}`（workspace 需 `workspaceId/path/title` 非空、`sessionIds` 为非空字符串数组；`created` 必须为 boolean；否则 `uncertain`，不自动重试）。
- 回读：接受后重新打开 `workspace/follow`（fresh baseline；不是增量帧）。`created:true` 时必须找到该 workspaceId，且 title/path 与响应一致、**位于 items[0]**（registry 新项目前插）；`created:false`（幂等已存在）不要求 index 0。回读通过才显示 `已注册 Host 项目并回读：<title>（created:true · Host 项目 N 个 · X ms）` 并关闭对话框；无乐观插入。
- 设备实测：`D:/dsh-fixtures/p1-03d/alpha`（正斜杠输入）→ Host 归一为 `D:\dsh-fixtures\p1-03d\alpha`；created:true；notice 149 ms；Host `alpha(0)→B→A`。**`created:false` 仅单测，未设备实测**；无效路径（不存在的 `missing`）设备实测被拒绝。
- **0 项目状态**：`officialTreeIncludeEmptyProjects()` 只在官方树已激活（follow ready 且 `wsItems.length>0`）时起作用；Host 真正 0 个项目（`wsItems.length===0`）时页面走 cwd 降级、不显示空 Host 组，并且 `新项目` 被 `officialTreeActive()` 禁用（见 §1.1/§6 L18）。本切片设备未实测 0 项目状态。

### 1.2 默认未筛选树显示空 Host 项目组
- `buildOfficialProjectBrowser(..., includeEmptyProjects=false)` 新增第 8 个可选参数；页面仅在 **未归档 + 搜索为空 + 状态筛选 `all`** 时传 `true`（`officialTreeIncludeEmptyProjects()`）；搜索/状态筛选/已归档视图传 `false`，仍隐藏零匹配组（与 Web `deriveGroups` 的「archived-only 丢弃空组」一致；Web 默认树保留空 Workspace 组，本切片对齐默认视图）。
- 空组：`matchedCount=0`、`sessions=[]`、`runningCount=0`、`blankCount=0`、`pinned/collapsed` 仍为本机偏好；组头保留 `新建/置顶/收起`；展开时显示 `该项目暂无会话；点「新建」可按此 Host 项目 workspaceId 创建会话。`；`未分组` 只在有成员时出现，不变。
- 计数：默认视图 `Host 项目 N 个` 含空项目组（设备 alpha 存在时为 3；删除后恢复 2）；`共 24 个会话` / `未分组 18` 不变；`matched`/`running`/`blank` 汇总仍按会话计；搜索/筛选/已归档时 `Host 项目 N` 仍为有匹配行的组数。**空组隐藏规则仅单测，本切片未设备重新点搜索/筛选/已归档**。
- 旧 7 参调用默认 `false`，既有行为/测试不变；新增 2 测（空组默认顺序/计数/pin/同名统计/搜索筛选归档隐藏）。

### 1.3 项目菜单与重命名（`workspace/rename`）
- 入口：点 Host 项目组头部的**标题/路径/计数区域**（非按钮）打开 `Host 项目管理` 底部菜单；未分组/旧 cwd 降级组不打开。菜单显示名称、`Host 项目 · 第 i / N 位 · m 个会话成员`、脱敏路径、`重命名项目 / 上移项目 / 下移项目 / 删除项目注册 / 关闭`；首项 `上移` 或末项 `下移` 禁用；说明「每个动作都会再次确认…不自动重试…删除仅移除注册」。页脚有引导文案；未加额外可见 `管理` chip（可发现性低项，见 §6）。
- 重命名对话框：当前名/路径；`TextInput`（`id project-rename-input`）预填当前 title；`title.trim()` 为空报错；**与当前 title 相同**显示 `名称未变化…` 且主按钮禁用；与其他 Host 项目 **存储 title 精确相同**（区分大小写，与 Host `workspace/name-conflict` 语义一致）时前置提示并禁用；不同且非空才可提交。
- 请求：`buildWorkspaceRenameArgs(id,title)` → `{request:{workspaceId,title:trimmed}}`；一次确认只调用一次 `workspace/rename`。
- 响应：严格解析 `{workspace}`（同 workspace view 校验）；回读要求 fresh 基线同 id 的 **title 等于期望且 path 不变**；成员/顺序不要求变化。设备：`alpha` → `P1-03d 临时项目`，140 ms；Host after-rename 顺序/路径不变；重名冲突/空白/不变仅 UI+单测（未设备注入 `workspace/name-conflict`）。
- 失败映射：`workspace/name-conflict` → 中文说明「项目名已被其他 Host 项目使用…未更改项目，未自动重试」；`workspace/invalid-path`、`workspace/not-found`、`gateway/bad-request`、`gateway/arguments-invalid`、`gateway/internal`、默认码均有单测。**除 invalid-path 外未设备注入。**

### 1.4 项目顺序（`workspace/insertBefore`）
- `planWorkspaceMove(items, workspaceId, 'up'|'down')` 纯函数：`up` → `{workspaceId, beforeWorkspaceId: 原 index-1}`；`down` → 若存在「后一个之后」的项目（原 index+2）则 `beforeWorkspaceId = 原 index+2`，否则**省略 `beforeWorkspaceId`（追加到末尾）**；同时算出完整 `expectedOrder`（与 registry DOM-insertBefore 语义一致）。未知/重复 id、单项目、首项上移、末项下移、未知方向返回 null。
- 对话框显示目标、单次 RPC、`beforeWorkspaceId`（截短显示）、当前顺序、调整后预期顺序；主按钮 `确认上移/确认下移`。一次确认只调用一次 `workspace/insertBefore`。
- 响应严格解析 `{workspaceIds}`：非空、全为非空字符串、无重复；否则 `uncertain`。回执仅作参考/消息展示；**成功必须 fresh `workspace/follow` 的完整项目顺序严格等于 `expectedOrder`**（长度 + 逐 id），否则 `mismatch`（不乐观重排）。设备：alpha 从第 1 位下移 → `[B,alpha,A]`（beforeWorkspaceId=A `74bf1a10…`，184 ms，index 1/3）；再上移 → `[alpha,B,A]`（beforeWorkspaceId=B `0dc16202…`，153 ms，index 0/3）；hilog verified 两行均见 `hilog-key-lines.txt`。**仅项目顺序；会话手动排序 `workspace/insertSessionBefore` 未做。**

### 1.5 删除项目注册（`workspace/delete`）
- 菜单 `删除项目注册` 打开独立确认对话框：**实际 UI 显示**标题 `删除 Host 项目注册`、目标名/路径、`projectAdminDeleteMemberText()` 的成员说明（0 成员时为 `该项目当前没有会话成员；设备实测也只对空的临时项目执行删除注册，未验证有成员项目的删除效果。`；有成员时显示警告背景的成员/影响说明）、Workspace ID 简称与 `确认删除注册`/`取消`。**「只删注册不删目录/会话/消息」「单次 RPC + 回读 + 不自动重试」「删除后成员转未分组且重新注册不恢复成员关系」等完整说明位于 `Host 项目管理` 菜单 footer（`ui-06`/`ui-11`/`ui-15`）**；删除对话框本身不重复 render `projectAdminHintText()`（overlay 对 delete 隐藏 hint；`ui-18` 全文见 dump）。主按钮 `确认删除注册`。
- 请求：`buildWorkspaceDeleteArgs(id)` → `{request:{workspaceId}}`；一次确认只调用一次 `workspace/delete`。
- 响应严格 `{deleted:true}`；回读要求 fresh 基线 **不再包含该 workspaceId**，否则 `mismatch` detail `still-present`。设备仅对 **空临时项目 alpha** 执行：`{deleted:true}`，notice 159 ms，Host `B→A` 与 before 完全一致，24 个会话行逐字节相同，fixture 目录仍存在（`Test-Path` True），冷启动后状态不变。**有成员项目的删除未设备实测**（仅代码/单测/单测分类）；不声称已验证「成员转未分组」的设备效果。

### 1.6 单次写、fresh 基线回读、错误/重试语义
- 所有动作：`idle → submitting → readback → (verified → 关闭 + 成功提示) | rejected | uncertain | mismatch | missing`。**无乐观修改**；`submitting/readback` 期间主按钮/取消禁用，scrim 不关闭；对话框关闭/取消不发 RPC。
- 失败：业务拒绝（`outcome.ok=false` 且 `businessError`）→ `rejected` + `describeWorkspaceAdminFailure(op, code, message)`；主按钮 `重新提交`（**需用户再次显式点击**，不自动重试）；传输/协议/响应畸形 → `uncertain`，不自动重试；回读失败/超时 → `uncertain`；回读不符 → `mismatch` / `missing`；后三者主按钮为 `重新读取项目状态`（只重开 `workspace/follow`，**不重发写**）。**R-L13 例外**：`create` 在未解析出有效 workspaceId（传输失败/响应畸形/catch）时主按钮实际被 `projectAdminPrimaryEnabled()` 禁用（`workspaceId.length===0`），仅可取消；错误文案仍让点「重新读取项目状态」，见 §7/§6 L19。`startWorkspaceFollow()` 失败（state off）→ `failProjectAdminReadback`。
- 设备实测：W6 不存在路径 → `workspace/invalid-path` → `rejected` + 中文错误 + 主按钮 `重新提交`；**未点重新提交、未发生自动重试**；取消后 24/2/18 不变。其他拒绝/不确定/回读失败分支未设备注入（单测覆盖分类与映射）。
- 弹层互斥：项目菜单/对话框打开或忙时，`新建`（会话）、长按会话菜单、打开历史、项目 `新项目` 按钮均被阻止/禁用；`isCreateBlocked`、`openSessionMenu`、历史行点击、`canOpenProjectMenu`、`canOpenProjectCreate` 均加守卫；菜单/对话框为页面级 overlay（优先级在会话菜单/重命名/归档 overlay 之后）。
- `workspace/follow` 仍是 `wsItems/wsPinnedIds/wsTreeRev` 的唯一来源；每次写后重新订阅 fresh baseline，`handleWorkspaceFollowFrame` 的 baseline/replace 分支调用 `finishProjectAdminReadback()`，`onWorkspaceFollowFailure` 调用 `failProjectAdminReadback`。回读期间 `wsItems` 会短暂清空并可能显示 cwd 降级列表（既有 archive 行为），本切片未截到该瞬态；无乐观 UI。

## 2. 提交 / 构建 / 设备绑定

- **基线 HEAD**：`3edf7916cb1a451005c6b4aa005cce7f160560bb`（`docs(native): finalize P1 project tree acceptance record`，P1-03c 终稿；worktree clean）。
- **本切片 feat**：`645c8a177a63446a65427b8492d0a8a545b628cc`（`feat(native): add Host project management and empty project groups`，5 files +1858/−9）；docs/evidence 提交紧随其后（见 §8）。
- **最终 HAP**：`app/entry/build/default/outputs/default/entry-default-unsigned.hap`；**3,604,230 B**；mtime **2026-12-18 22:00:29.221 +08**；SHA-256 **`cc36d5eef46cbcf509c2b0301302fc14e81ade429e078905f23c7bfafd2c3b18`**。详见 `hap-facts.txt` / `build.txt`。
- **构建**：2 次成功、0 失败；第 1 次（HAP 3,604,202 B / 22:00:04.867 / sha `679fc159…`）出现新重复 id `project-admin-input` 告警（create/rename 共用 id），拆为 `project-create-input` / `project-rename-input` 后第 2 次（最终 HAP）无该告警；**仅第 2 次 HAP 安装**；第 1 次 HAP 未保留。第 2 次 `BUILD SUCCESSFUL in 10 s 795 ms`，33 tasks（17 executed / 16 up-to-date），既有告警集合（PairingApi 34/35、MarkdownView 128/148、ConversationView 301、NativeWorkspacePage 603/612、Index 94/184、No signingConfig）。
- **安装**：1 次 `hdc install -r`；updateTime **1797602443984** = **22:00:43.984 +08**；installTime 1797582584917 / firstInstallTime 1797501348643 不变；HAP mtime → updateTime 14.763 s。
- **设备**：`dsh_remote_api26` / `127.0.0.1:5555` / HarmonyOS 7.0.0 / API 26 / 1320×2232 px / 440×744 vp / dark 单栏；冷启动后 **Mission #142 FOREGROUND**；Host 真实 `http://2.0.1.2:3092`，runtime `%TEMP%\dsh-native-p04`；Host 未停/未重启/未重装。
- **Host fixture（PC 侧手工准备，非 app 创建）**：空目录 `D:\dsh-fixtures\p1-03d\alpha`（PowerShell `New-Item -ItemType Directory`，仓库外、无文件、无用户目录路径）；UI 输入 `D:/dsh-fixtures/p1-03d/alpha`；Host 归一为 `D:\dsh-fixtures\p1-03d\alpha`。删除注册后目录仍在（22:03:35 `Test-Path` True），保留在 PC，未提交。

### 起始 → 结束 Host 状态
- **before**（`host-before.json`，22:00:41.697 +08）：24 sessions；items `B(0dc16202…, same-name, 3) → A(74bf1a10…, same-name, 3)`；archived `[]`；pinned `[]`；未分组 18。
- **after create**（22:01:38.706）：`alpha(0e71a541…, alpha, 0) → B → A`；24 sessions；archived/pinned `[]`。
- **after rename**（22:02:22.089）：`alpha(0e71a541…, P1-03d 临时项目, 0) → B → A`；path/成员不变。
- **after move-down**（22:02:45.131）：`B → alpha(P1-03d 临时项目, 0) → A`。
- **after move-up**（22:03:17.358）：`alpha(P1-03d 临时项目, 0) → B → A`。
- **after delete**（22:03:37.646）：`B → A`；24 sessions；archived/pinned `[]`；**与 before 的 sessions 与 baseline 完全相同**；alpha 不存在。
- **after cold restart**（22:04:14.801）：同 before；**after invalid path**（22:04:38.849）：同 before。
- `host-admin-readback.json`：`allChecksPass=true`；12 项检查：全阶段 24 行逐字节一致 / B→A 初态 / create 前插空 alpha / rename 保序保 path / move-down B-alpha-A / move-up alpha-B-A / delete 仅移除注册 / 冷启动同 before / invalid-path 无状态变化 / B/A 全阶段稳定 / archived+pinned 恒空 / before==after-delete。

### 设备写与回读台账（6 次 workspace RPC；详见 `device-facts.txt`）
| # | 动作 | 端点/关键实参 | UI 结果（dump 时间 / notice） | Host 快照结果 |
|---|---|---|---|---|
| W1 | 新建项目 | `workspace/create {request:{path:'D:/dsh-fixtures/p1-03d/alpha'}}` | 22:01:34；`created:true · Host 项目 3 个 · 149 ms` | 22:01:38.706：alpha(0) → B → A |
| W2 | 重命名 | `workspace/rename {request:{workspaceId:'0e71a541…', title:'P1-03d 临时项目'}}` | 22:02:18；`Host 项目 3 个 · 140 ms` | 22:02:22.089：alpha 改名，顺序/path 不变 |
| W3 | 下移 | `workspace/insertBefore {request:{workspaceId:'0e71a541…', beforeWorkspaceId:'74bf1a10…'}}` | 22:02:41；`第 2 / 3 位 · 184 ms` | 22:02:45.131：B → alpha → A |
| W4 | 上移 | `workspace/insertBefore {request:{workspaceId:'0e71a541…', beforeWorkspaceId:'0dc16202…'}}` | 22:03:13；`第 1 / 3 位 · 153 ms` | 22:03:17.358：alpha → B → A |
| W5 | 删除注册 | `workspace/delete {request:{workspaceId:'0e71a541…'}}` | 22:03:33；`Host 项目 2 个 · 159 ms` | 22:03:37.646：B → A；24 行同 before；目录仍在 |
| W6 | 新建被拒 | `workspace/create {request:{path:'D:/dsh-fixtures/p1-03d/missing'}}` | 22:04:30；`workspace/invalid-path…未注册项目，未自动重试`；`重新提交` | 22:04:38.849：同 before，无变化 |
- 6 次均来自单次显式点按提交（`uitest uiInput click`），无预检写、无自动重试、无脚本循环写；W2 输入替换使用设备键盘 DEL/文本注入，W1/W6 路径为 `uitest uiInput text` 注入。W5 后 22:04:01 `aa force-stop`/`aa start` 冷启动（非写）。**无其他 RPC 写**；无 `session/create`、archive/unarchive、pin/unpin、insertSessionBefore、session rename/delete；无 Host 重启/重装。
- 写入范围：仅新建的空临时项目 `alpha`（0 成员）；既有 B/A 的 title/path/sessionIds 未变；24 个会话行字节相同（无新增/删除/改动）；archived/pinned 始终空。
- 完整 8 份 Host 快照留在本目录（已脱敏：B/A 的 `%TEMP%` 前缀替换为 `%TEMP%`；alpha 路径 `D:\dsh-fixtures\p1-03d\alpha` 无用户 profile）；raw 抓取未保留。摘要 `host-admin-readback.json` 由 `host-admin-diff.cjs` 生成。

## 3. 变更文件（本切片作者范围）

- **新纯模块** `app/entry/src/main/ets/core/workspaces/workspace-admin.ts`（417 行）：4 个 args builder（create/rename/delete/insertBefore）+ 严格响应解析 `parseWorkspaceCreateValue` / `parseWorkspaceValue` / `parseWorkspaceDeleteValue` / `parseWorkspaceOrderValue` + `planWorkspaceMove`（up/down/before/expectedOrder）+ `classifyWorkspaceReadback`（create/rename/move/delete 的 verified/missing/mismatch detail）+ `workspaceCreatePathInputError` / `workspaceRenameInputCheck`（trim/unchanged/exact duplicate）+ `describeWorkspaceAdminFailure`。无 I/O、无全局状态、不修改输入。
- **新单测** `tests/unit/workspace-admin.test.ts`（253 行 / **17 测**）：args 精确形状与 trim、输入预检、move 规划（首/中/末/单/重复/未知/方向/四项目）、四类响应解析有效/畸形、四类回读 verified/missing/mismatch 全 detail、失败映射、输入不可变/新鲜拷贝。
- **项目树 helper** `app/entry/src/main/ets/core/sessions/session-project-tree.ts`（+6/−1 → 338 行）：`buildOfficialProjectBrowser` 增可选 `includeEmptyProjects=false`；空组纳入默认结构（空组保留 key/name/path/duplicateName/pinned/collapsed/0 计数，不进未分组、不影响 matched/total 汇总）；旧 7 参默认行为不变。
- **项目树单测** `tests/unit/session-project-tree.test.ts`（+54 行 / +2 测 → 286 行 / 14 测）：空 alpha 前插默认顺序、0 行/0 计数/总数不变、7 参默认隐藏、search/filter/archived 隐藏、pin 空组、空组参与同名统计。
- **页面** `app/entry/src/main/ets/workspace/NativeWorkspacePage.ets`（4778 → 5898 行；+1128/−8）：import workspace-admin；`project-admin` 状态 ~25 个 + pending 字段；`officialTreeIncludeEmptyProjects()` 接入 helper；`canOpenProjectCreate`/`openProjectCreateDialog`/`openProjectMenu`/`beginProjectRename`/`beginProjectMove`/`beginProjectDelete`/`submitProjectAdmin`/`finishProjectAdminReadback`/`failProjectAdminReadback`/`retryProjectAdminReadback` 等；`onWorkspaceFollowFailure` / baseline 分支接入；`isCreateBlocked`/`openSessionMenu`/`closeSessionMenu`/历史行点击/`projectRenderKey` 纳入新状态；页头 `新项目` 按钮；组头标题区点击与 accessibility；空组提示；成功 notice；`ProjectMenuOverlay` + `ProjectAdminDialogOverlay` 两个 builder 及 build 栈；页脚文案更新。
- **未改**：既有 P1-03a/04a/05a/03b/04b/04c/04d 与 P2-01/02/03/04a 行为；`session-archive.ts`/`session-project-tree.ts` 既有 7 参行为；HAP 外无依赖/网络端点/凭据；docs 三份仅追加 P1-03d 记录（见 docs diff）；历史证据目录只做 README 后续状态 + leak-scan + manifest 同步（不改图/dump/快照/red 结论）。

## 4. 设备实测（22 图 + 23 dump；详见 `ui-evidence-summary.txt`）

| 阶段 | 图 / dump（Generated +08） | 观察 |
|---|---|---|
| 01 基线 | `final-01-baseline-24-2-18` / `ui-01`（22:00:57） | 安装后启动：24 / Host 2 / 未分组 18；页头 `新项目`；B→A；无 notice；`刷新于 22:00 · 37 ms` 为启动自动加载（未点顶栏刷新） |
| 02–04 新建对话框 | `final-02..04` / `ui-02..04`（22:01:11/21/27） | 空路径 `确认注册` 禁用；输入 `D:/dsh-fixtures/p1-03d/alpha` 后启用（键盘态）；`keyEvent Back` 只收键盘，对话框仍开、值保留；尚未提交 |
| 05 新建成功 | `final-05-created-alpha` / `ui-05`（22:01:34） | `已注册 Host 项目并回读：alpha（created:true · Host 项目 3 个 · 149 ms）`；Host 3 + 未分组 18；alpha 首组（空组提示 `该项目暂无会话…`）；B 次；Host after-create 吻合 |
| 06 项目菜单 | `final-06-project-menu` / `ui-06`（22:01:44） | `Host 项目管理`：第 1 / 3 位、0 成员、路径；`上移` 禁用、`下移` 启用、重命名/删除启用 |
| 07–09 重命名输入 | `final-07..09` / `ui-07..09`（22:01:52/22:02:07/14） | 初始 `alpha`：`名称未变化` + `确认重命名` 禁用；DEL×5 + 输入 `P1-03d 临时项目` 后启用（键盘态）；收键盘后值保留、仍启用 |
| 10 重命名成功 | `final-10-renamed` / `ui-10`（22:02:18） | `已重命名 Host 项目并回读：P1-03d 临时项目（Host 项目 3 个 · 140 ms）`；组头改名、path 不变、仍首位；B 在下；24/3/18；Host after-rename 吻合 |
| 11–12 下移确认 | `final-11..12` / `ui-11..12`（22:02:29/32） | 第 1 / 3 位；`上移` 仍禁；下移对话框：`beforeWorkspaceId=74bf1a10…`、当前/预期顺序明确；尚未提交 |
| 13–14 下移成功/顺序 | `final-13..14` / `ui-13..14`（22:02:41/55） | `已下移…→ 第 2 / 3 位（184 ms）`；B 首组（3 会话）；滚动后 B→alpha(空)→A 三组顺序可见；Host after-move-down 吻合 |
| 15–16 上移确认 | `final-15..16` / `ui-15..16`（22:03:03/05） | 第 2 / 3 位；上移/下移均启用；上移对话框 `beforeWorkspaceId=0dc16202…`（B）；当前/预期顺序；尚未提交 |
| 17 上移成功 | `final-17-moved-up` / `ui-17`（22:03:13） | `已上移…→ 第 1 / 3 位（153 ms）`；alpha 回到首位；Host after-move-up 吻合 |
| 18–19 删除确认/成功 | `final-18..19` / `ui-18..19`（22:03:24/33） | 对话框：目标 `P1-03d 临时项目`、`当前没有会话成员…仅对空的临时项目执行删除注册，未验证有成员项目…`、`确认删除注册`；成功后 notice `已删除 Host 项目注册并回读…（Host 项目 2 个 · 159 ms）`（因列表滚动 notice 顶部在视口外，全文见 dump）；B、A 两组、无 alpha；Host after-delete 同 before |
| 20 恢复顶部 | `final-20-restored-top` / `ui-20`（22:03:53） | 滚回顶部（非写）：notice 完整、24 / Host 2 / 未分组 18、B 首组、无 alpha |
| 21 冷启动 | `final-21-cold-restart` / `ui-21`（22:04:10） | `aa force-stop` + `aa start`：Mission #142 FOREGROUND；无 notice；24/2/18；B→A；无 alpha；`刷新于 22:04 · 36 ms` |
| 22 无效路径 | `final-22-invalid-path-error` / `ui-22`（22:04:30） | 输入 `D:/dsh-fixtures/p1-03d/missing` → `workspace/invalid-path` 中文错误、`未注册项目，未自动重试`、主按钮 `重新提交`；背景仍 24/2/18；Host after-invalid 同 before |
| 23 取消 | dump-only `ui-23-after-cancel`（22:04:45） | 点 `取消` 后错误对话框关闭；24/2/18、无 notice/error；无新 RPC |
- 全部 JPEG 1320×2232、互不重复（见 manifest/leak-scan 记录）；`ui-03`/`ui-08` 为键盘弹起态；`ui-23` 无 JPEG。原始 `uitest dumpLayout` JSON 与 PNG 留在 `%TEMP%`、未提交；`ui-dump.cjs` 用 P1-04d 的转换器（未复制，仅文本树入库）。

## 5. 边界 / 未做（不得误读为 P1-03/04/05 完整通过）

- **不是 P1-03 完整**：仍缺主机标识/连接详情/设置/最近会话区、远端项目置顶、会话手动排序（`workspace/insertSessionBefore`）、项目目录选择器（Host 侧系统/目录浏览器）、项目搜索/分页等；P1-04 的删除确认（rc.3 无 `session/delete`）、待处理/未读、分页懒加载、会话稳定键/完整搜索仍未做；P1-05 多尺寸/旋转/浅色/大字体/断线拒绝恢复回归仍未做；P2-04 Composer 完整项仍未做。**P1 三框 `[ ]`、P2 六框 `[ ]`；原生实验预览、不默认 native；Web 未改。**
- 本切片**没有**在新建的 alpha 空项目里点 `新建` 创建会话（未增加第 25 个会话；`新建` 按钮在空组可见、逻辑复用 P1-03c 的 `workspaceId` 新建路径但本切片未再设备验证）；没有向 alpha 添加成员、没有验证有成员项目的删除后果；没有验证 `created:false` 幂等新建、重命名冲突、not-found、超时/回读失败/顺序不符/删除后仍存在等失败分支（仅单测/代码分类；设备只有 invalid-path 拒绝）。
- 未点顶栏刷新；未在设备重新点搜索/状态筛选/已归档视图（空组隐藏规则仅单测）；未测多视口/横屏/折叠/浅色/大字体/字体缩放/TalkBack；仅 440vp 深色单栏成功路径 + 一次 invalid-path。
- 目录选择：**手动输入 Host 路径**，不是目录选择器；不调用手机文件选择器（符合 P1-03 的「远程目录选择不调用手机文件选择器」的最低要求），但未实现 Host 侧目录浏览/选择器；输入路径必须已在 Host 存在，app 不创建目录；未验证含空格/中文/UNC/长路径。
- 项目名：create 默认取目录 basename（Host 行为）；本切片未在创建时输入自定义名（随后用 rename 改为 `P1-03d 临时项目`）；同名项目仍按路径区分（B/A 既有 `same-name`）；重命名前置的重复检查按 Host 精确（大小写敏感）比较，未设备注入冲突。排序对话框用项目名显示当前/预期顺序，同名 B/A 无法从文本肉眼区分，但 `beforeWorkspaceId` 截短值（`74bf1a10…`/`0dc16202…`）与 Host snapshot 全 id 可核对；未在 UI 显示完整 id（低项）。
- 删除只对空临时项目设备实测；有成员项目的「成员转未分组/不删消息」仅依据 Host 契约/代码与既有 P1-04d（归档/成员证据）推断，本切片未实测；fixture 目录 `D:\dsh-fixtures\p1-03d\alpha` 未删除（保留在 PC，仓库外）。
- **0 Host 项目不能 app 内注册首个项目（MF-1 切片范围）**：`新项目` 只在 `officialTreeActive()`（follow ready 且 `wsItems.length>0`）时可用；Host 0 个项目时按钮禁用且无其他 create 入口，需外部/其他客户端先有 ≥1 项目；本切片未设备实测 0 项目，不修代码、不重建 HAP；后续切片补（README §1.1/§6 L18，red review MF-1）。另：删除确认框实际只显示目标/成员说明/按钮/Workspace ID，完整删除说明在项目菜单 footer（见 §1.5 与 red R-L14）。
- 非写约束：Host 未停/未重启/未重装；无凭据/owner URL/真实用户 profile 路径/完整 deviceId 入库；Host 快照已脱敏；无失败 HAP 保留；无原始帧日志/原始 RPC 抓包。

## 6. 低项 / 披露（lead 自测阶段识别 + red 低项/保留项；L1–L19 总体充分）

- **L1（手动 Host 路径，非选择器）**：新建项目仅支持手动输入 Host 绝对路径；无 Host 目录浏览器/系统选择器；不调用手机文件选择器；目录必须已存在，app 不创建。fixture 目录由作者在 PC 手工创建（空目录，仓库外），保留在 Host。
- **L2（删除仅空项目设备实测）**：只删除注册；对空 alpha 验证目录仍在、无会话变化；有成员项目的成员转未分组、不删消息等未设备验证；重新注册不恢复成员关系为 Host 契约说明；不声称已验证删除有成员项目。
- **L3（未在 alpha 新建会话）**：新空组显示 `新建` 按钮，但本切片未点击，避免新增不可回滚会话；按 `workspaceId` 新建的成员回读已由 P1-03c 覆盖；本切片不新增 Host 会话（仍 24）。
- **L4（无原始 RPC/帧日志；hilog 部分丢失）**：无原始 HTTP/mux 帧抓包；hilog 两次读取只保留 22:02:15.711 起的 tail：rename / move-down / move-up / delete verified 与 invalid-path failed 可见；**W1 create 的 verified 行未捕获**（缓冲滚动），W1 由 ui-05（created:true · 149 ms）+ host-after-create 证明。UI notice 的 `ms` 是 `Date.now()` 提交→回读耗时，非 RPC 时长；dump Generated 秒级；JPEG mtime 是转码/复制时间。
- **L5（失败分支仅 invalid-path 设备实测）**：`workspace/invalid-path` 已设备实测（错误框、`重新提交`、无自动重试、状态不变）；未设备注入 name-conflict / not-found / gateway 错误 / 超时 / 响应畸形 / 回读 mismatch 或 uncertain / created:false；这些由单测与代码路径覆盖；`重新提交`/`重新读取项目状态` 在设备上未点击（不自动重试已观察到）。
- **L6（重复名/不变预检）**：重命名空/未变/重复的前端禁用与提示由单测+UI 初始态验证（未变禁用），重复标题禁用未设备注入；后端 `workspace/name-conflict` 未设备触发；create 允许同名（Host 默认）；rename 冲突比较为精确、大小写敏感，未验证 Unicode 归一/大小写视觉歧义。
- **L7（空项目组展示范围）**：仅默认未筛选活跃视图显示空组；搜索/状态筛选/已归档隐藏空组由单测覆盖，设备未重新点搜索/筛选/已归档；已归档视图既有保留（P1-04d）；cwd 降级（follow 未 ready/空 items）不显示空 Host 组；**0 Host 项目（follow ready + `wsItems.length===0`）时页面走 cwd 降级、不显示空 Host 组且 `新项目` 禁用（MF-1 → L18）**；默认树现在包含空项目组是对 P1-03c「只显示有匹配行项目」的有意行为变更，汇总 `Host 项目 N 个` 在默认视图计空组；24 会话总数/未分组 18 不变。
- **L8（2 次构建 / 1 次安装 / 日志未保留）**：第 1 次成功构建有新重复 id 告警，拆 id 后第 2 次成功；无失败构建、无失败 HAP 保留；`build.txt` 为命令输出重构，非原始完整 hvigor 日志；仅最终 HAP 安装 1 次；无安装失败记录。
- **L9（未点顶栏刷新；未重测既有功能）**：本切片只走项目管理成功路径 + invalid path + 冷启动；未点刷新、搜索、筛选、归档/恢复、重命名会话、新建会话、长按会话、历史打开；既有功能回归主要依赖 175 单测与代码守卫；冷启动后基线 24/2/18 正常。
- **L10（计数口径）**：默认视图 `Host 项目 3 个` 为可见 Host 组数（含 alpha 空组），`未分组 18` 为匹配行数，`共 24 个会话` 为 active 池；搜索/筛选/已归档为匹配组数；`已归档 N` chip 既有口径未变（本切片全程 0）。
- **L11（顺序 UI 显示同名/截短 id）**：当前/预期顺序按项目 title 显示，B/A 同为 `same-name` 不可文本区分；`beforeWorkspaceId` 显示前 8 位 + `…`（`74bf1a10…`/`0dc16202…`）；workspaceId 显示前 8 位 + `…`；完整 id 在 Host 快照/host-admin-readback；未在 UI 显示完整 id；排序语义另由 plan 单测覆盖。
- **L12（已归档/旧降级组行为）**：项目菜单仅对官方 Host 组（`ws:`）打开；未分组/旧 cwd 组不打开；空 Host 组仍显示 `新建/置顶/收起`，`新建` 未点；默认树 pinned 空组置顶逻辑单测覆盖，未设备验证。
- **L13（并发/路径/生命周期）**：未测多客户端并发、外部注册表变更（row 已被删/被改名）、Host 重启、断线重连轮次、冷启动前项目菜单打开态、电梯滚动/旋转；未测长路径/空格/中文/UNC 路径；fixture 使用短 ASCII 路径与正斜杠；invalid-path 设备只一次。
- **L14（时间/瞬态/截图观感）**：回读瞬态（`正在…`、`正在回读项目状态…`、cwd 降级闪动）<200 ms，未截到；`final-18`/`final-19` 列表已滚动（alpha 组头在视口外，对话框/notice 全文在 dump，`ui-20` 已滚回顶部展示完整 notice 与 24/2/18）；`ui-23` dump-only；`ui-01`/`ui-21` 的 `刷新于 … · 37/36 ms` 是启动自动 `session/list` 加载，不是顶栏刷新点击。
- **L15（发现性/弹层）**：项目管理入口是点击项目组头标题/路径/计数区 + 页脚提示 + accessibility 文案，没有独立可见 `管理` 按钮/chip；项目菜单/对话框未加手势返回/物理 Back 关闭（只用按钮/scrim；`keyEvent Back` 在键盘弹起时只收键盘，未在无键盘态测试 Back 关闭）；overlay 互斥由代码守卫与设备菜单/对话框流程覆盖。
- **L16（fixture 目录与路径展示）**：`D:\dsh-fixtures\p1-03d\alpha` 为 PC 上仓库外临时空目录，未删除、未提交；出现在 UI/证据/摘要（非用户 profile 路径，`leak-scan` 视为安全）；如后续清理可 `Remove-Item`（未在本切片执行）；pending 快照 `after-invalid` 与原 before 的 `capturedAt` 不同，其余相同（host-admin-diff 比较时忽略 capturedAt）。
- **L17（不乐观 + 回读期间降级）**：写后不乐观改 wsItems；`startWorkspaceFollow()` 会先清空 wsItems 并重置 rev，然后 fresh baseline 到达才恢复官方树；期间 `sessionBrowser()` 回退 cwd 分组（既有 P1-04d 归档行为），未在截图中捕获；若 `workspace/follow` 失败则进入 error/uncertain 并允许只读重试，不重发写。

- **L18（red MF-1，0 Host 项目时 app 内不能注册首个项目；切片范围，不修代码）**：`canOpenProjectCreate()`（`NativeWorkspacePage.ets:1801–1806`）依赖 `officialTreeActive()`（`896–898` = `wsFollowState==='ready' && wsItems.length>0`）；页头 `新项目` 按钮 `3757–3758` 因此当 Host `items=[]`（fresh 0 项目或全部注册被删除）时禁用；app 内无其他 `workspace/create` 入口。需先由其他客户端/既有状态使 Host 至少 1 个项目，之后才能注册更多项目。本切片设备全程 2–3 项目，未实测 0 项目；README §1.1/§1.2/§5 已明示该限制，作为切片范围保留（不是已修复），后续切片补。这与 `includeEmptyProjects` 的空组展示不同：空组是「已有项目、0 会话成员」，本限制是「0 个项目」。

- **L19（red R-L14 / R-L15 / R-L16 / R-L17，低项；不改代码，仅披露/文档更正）**：
  - **R-L14（已改 README §1.5，无 UI/HAP 变更）**：删除确认框实际只显示标题/目标/成员说明/按钮/Workspace ID；「只删注册不删目录/会话/消息、单次 RPC+回读+不自动重试、成员转未分组」在菜单 footer（`ui-06/11/15`），`projectAdminHintText()` 对 delete 隐藏（`5268–5270`）；`ui-18` 实际内容相符。未改 UI/重拍证据。
  - **R-L15（保留，单客户端边界 L13）**：`classifyWorkspaceReadback('delete')` 只要求目标 id 在 fresh 基线中消失即 `verified`（`workspace-admin.ts:336–340`）；未校验项目总数/其他项目未变/其他 title 未改；单客户端假设，外部并发改动未设备验证。
  - **R-L16（保留，文案低项）**：`created:false`（幂等已存在）仍显示 `已注册 Host 项目并回读…（created:false …）`，措辞略偏「已注册」；`created:false` 仅单测覆盖，未设备实测。
  - **R-L17（保留，低项）**：`retryProjectAdminReadback()` 重新回读时未重置 `projectAdminStartedAt`（`NativeWorkspacePage.ets:2139–2155`），重试成功 notice 的 `ms` 含首次等待；仅单测/静态，未设备注入。

## 7. red 独立复核结果

**red-verifier 独立复核（2026-12-18 22:10–22:23 +08；只读；对象 HEAD `48ca47afb61f6e301b149431f17687af14b19dd4` / feat `645c8a177a63446a65427b8492d0a8a545b628cc` / 基线 `3edf7916…` / HAP `cc36d5ee…`/3,604,230 B/22:00:29.221 +08；task-28）：通过（有保留，仅切片）；未决 must-fix 0 项；不计 P1-03 完成。** 独立报告：[`red-audit/review.md`](red-audit/review.md)；red-audit 17 文件原样纳入本目录清单（作者 64 + red 17 = **81 entries**）。

- **原 MF-1（代码缺口真实存在；以明示切片范围限制关闭，不修代码/不重建 HAP，不是已修复）**：Host 0 个注册项目（fresh 0 项目或全部项目注册被删除）时 `workspace/follow` 已 ready 但 `wsItems.length===0` → `officialTreeActive()` false（`NativeWorkspacePage.ets:896–898`）→ `canOpenProjectCreate()` false（`1801–1806`）→ 页头 `新项目` 禁用（`3757–3758`），app 内无其他 `workspace/create` 入口 → 不能注册首个 Host 项目。lead 决定保留既有 HAP `cc36d5ee…` 与 22 图/23 dump 设备绑定，不修代码；README §0/§1.1/§1.2/§5/§6 L7+L18 与 acceptance §4O 已明示该限制；0 项目状态未设备实测，后续切片补。red 已重读 diff 并确认文字与代码一致。
- **red 低项/保留项（均不阻断；不改代码/HAP）**：**R-L13**（`create` 未解析出有效 workspaceId 时错误文案让点“重新读取项目状态”，但 `projectAdminPrimaryEnabled` 实际禁用、仅可取消；README §1.6/acceptance §4O.2 已加例外）；**R-L14**（原 README §1.5 删除确认框文案夸大；已按 `ui-18` 实际 UI 更正 README §1.5/§4O.1/§4O.2，无 UI 变更）；**R-L15**（`delete` 回读仅校目标消失、单客户端边界）；**R-L16**（`created:false` 通知仍称“已注册”，仅单测）；**R-L17**（重试回读未重置 `startedAt`，elapsed 含前次，仅单测/静态）。全部见 §6 L19、red review §4 与 acceptance §4O.5。
- **独立关键数字**：19 文件 **175/175** pass；HAP `cc36d5ee…`/3,604,230 B/mtime 22:00:29.221 +08；设备只读 updateTime `1797602443984`=22:00:43.984、installTime/firstInstall 不变、Mission #142 FOREGROUND、mtime→updateTime 14.763 s；8 快照独立解析 48 项全过，独立重跑 host-admin-readback **12/12** 且与作者 JSON sha 完全相同（`1291ad6e…`）；fresh Host 24/2/18、B→A、alpha absent、fixture 空、3 份 JSONL 不变；22 JPEG 全 1320×2232 字节互异且逐张目视 + 23 dump（ui-23 dump-only）一致；作者 manifest 64/64、历史 52/65/44/55/59/48 与 P2-01 66/66 全绿；`git diff --check` 干净；**leak 终扫 pass=true**（全仓 1468 文本 / P1-03d 58 / P2 scope 106 / 已知值 543；known-secret 0 命中、high-risk 0 baseline/new、new path 0、screenshot 0/0、22 JPEG expected 匹配）。
- **红队披露裁定**：lead L1–L17 + 依 red MF-1 增补 L18 + 低项增补 L19 **总体充分**；W1 hilog 缺行/无原始帧（W1 由 `ui-05`+`host-after-create`+独立快照/readback 交叉支持，不能从原始帧独立验证）、2 构建 1 安装/日志重构（首 HAP 未保留、仅最终 HAP 可独立核验）、仅 invalid-path 设备注入等已披露并接受。red 未改源码/HAP/README/manifest/作者证据，仅写 `red-audit/` 17 文件 + acceptance 回填；lead 未改 red-audit 任何内容。

## 8. 收口记录

**已收口（red 独立复核后；2026-12-18 22:26 +08；仅 docs/README/证据文本/leak-scan/manifest/red-audit 原样纳入；无源码/测试/HAP/设备/Host 变更）。** 结论：**通过（有保留，仅切片）；未决 must-fix 0 项；不计完成。**

- **提交链**：
  - 基线：`3edf7916cb1a451005c6b4aa005cce7f160560bb`（`docs(native): finalize P1 project tree acceptance record`，P1-03c final record）。
  - feat：`645c8a177a63446a65427b8492d0a8a545b628cc`（`feat(native): add Host project management and empty project groups`，5 files +1858/−9；见 §2/§3）。
  - docs/evidence（作者交付）：`48ca47afb61f6e301b149431f17687af14b19dd4`（`docs(native): record P1-03d project administration slice and evidence`；作者 64 条 pre-red 清单 + docs 三份 + 6 个历史目录 follow-up）。
  - red 独立复核（task-28）：22:10–22:23 +08；只读；写 `artifacts/native/P1-03d/red-audit/` 17 文件 + acceptance 回填；报告 `red-audit/review.md`；结论/低项见 §7。
  - lead 收口提交：`57ad0009f43a3420f98d322d1e7fbef367b71c2c`（`docs(native): close P1-03d project administration review and sync evidence`，22:26:45 +08；23 files +2032/−36）；纳入 red-audit 17 文件原样、README §7/§8、acceptance §4O.6/顶部/§0/P1 行/§8、manifest **81 = 64 作者 + 17 red**、leak-scan 重跑（0 高风险/1 既有 baseline）与作者文档更正；未改源码/测试/HAP/设备/Host/作者图/dump/快照/red-audit。
  - 终稿记录提交（red task-29 轻量只读复核后；本提交）：回填收口 SHA/时间/复核结果与 N-L1/N-L2 文档修正；manifest 保持 81（64+17；重算生成时间，red 17 未改）；最终 HEAD 以 `git log` 为准（其后若仅记录本行，SHA 见 `git log`）。
- **收口改动（相对 `48ca47a`）**：README（状态/§0 结论/§6 标题+L19/§7/§8）；`leak-scan.txt`（重跑，0 高风险/1 既有 P0-06 baseline；22 JPEG 互异/1320×2232）；`manifest.txt`（81 = 64+17；逐字节 worktree bytes）；`docs/native-acceptance.md`（§4O.5 red 回填 + §4O.6 lead 收口 + 顶部/§0/P1 行/§8 收口行）；`docs/native-capabilities.md` §16 与 `docs/native-workspace.md` 注的 0 项目限制更新已在 red 前完成并随本收口提交。历史目录（P1-03a/P1-03c/P1-04b/P1-04c/P1-04d/P2-04）自 `48ca47a` 后未再改（README/leak/manifest 已在 48ca47a 同步；条目数 52/65/44/55/59/48；P2-01 66 未动）。
- **收口验证**：P1-03d manifest 81/81（64 作者 + 17 red-audit，bad=0；red 17 文件 sha/size 与 red 交付时一致；历史 52/65/44/55/59/48 与 P2-01 66 全绿）；作者 leak-scan 0 高风险 + 1 既有 baseline；red 独立 leak-audit pass=true；22 JPEG 互异/1320×2232；`git diff --check` 干净；P1 三框 `[ ]`、P2 六框 `[ ]`；P1-03/04/05 完整仍未通过；原生实验预览、不默认 native；Web 未改。
- **未做/保留**：保持 red MF-1 0 Host 项目切片范围限制（不在 app 内注册首个项目；0 项目未设备实测；后续切片补）；red 低项 R-L13–R-L17 如 §6 L19/§7 保留；P1-03 其余（主机标识/连接详情/设置/最近/远端置顶/会话手动排序/目录选择器/项目搜索分页等）、P1-04/05、P2-04 完整均未做。red 终稿轻量只读复核（task-29）结果见 acceptance §4O.6/§8 与后续记录。
- **red 终稿轻量只读复核（task-29，对象 HEAD `57ad0009f43a3420f98d322d1e7fbef367b71c2c`；只读；未写任何文件）**：维持 **通过（有保留，仅切片）；无新增 must-fix**；核 23 files +2032/−36、manifest 81/81=64+17、red 17 未改、历史 52/65/44/55/59/48/66 全绿、HAP/设备未变、工作树 clean；N-L1（capabilities §16 / workspace 注仍“待 red”）与 N-L2（§8 red 行 539→543 口径、行号漂移）为 doc-only 新 low，已在本次终稿记录修正（不阻断开/不改 red-audit）。
