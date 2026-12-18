# P1-03d red 独立复核报告（red-verifier）

- 复核对象：`645c8a177a63446a65427b8492d0a8a545b628cc`（feat）、`48ca47afb61f6e301b149431f17687af14b19dd4`（docs/evidence）、HAP `cc36d5eef46cbcf509c2b0301302fc14e81ade429e078905f23c7bfafd2c3b18`、`artifacts/native/P1-03d/`、`docs/native-acceptance.md` §4O。
- 基线：`3edf7916cb1a451005c6b4aa005cce7f160560bb`（P1-03c final record）。
- 复核时间：2026-12-18 22:10:42 +08 起（初稿 22:17；lead 22:19–22:22 文档修订后 red 复核并终稿 22:24；终扫见 `leak-audit.txt`/`hash-check.txt`）。
- 方式：**只读**源码/证据/设备 `hdc` 查询；未改作者文件、README、作者 manifest、源码、HAP；未安装/重建/重启、未点击设备 UI、未发 Host 写 RPC、未写仓库外。仅新增 `artifacts/native/P1-03d/red-audit/` 并回填 `docs/native-acceptance.md` §4O.5 等 red 行。
- 产物：`artifacts/native/P1-03d/red-audit/` **17 个文件**（6 个独立脚本 + 各自输出/JSON、独立回读 JSON、设备只读记录、独立单测输出、本报告）。作者 manifest 仍 64 条；收口时作者 64 + red 17 = **81 条**（以 lead 收口清单逐字节重算为准）。

## 0. 独立结论

**通过（有保留，仅切片；不计 P1-03 完成）。**

- 设备已实测的成功路径（create/rename/move-down/move-up/delete/invalid-path/cold restart）与证据链、8 个 Host 快照、24 条会话不变、20 余项规则与单测，经 red 独立重算/重跑/逐张目视复核**一致**；未发现未披露的额外写或数据删除；leak 复核通过；作者 L1–L17 披露总体充分。
- **原 MF-1（代码缺口真实存在；按 lead 决定以明示切片限制收口，不修代码/不重建 HAP）**：Host 有 0 个注册项目时（fresh 0 项目，或本切片删空最后两个项目后）页头 `新项目` 被禁用且无其他 `workspace/create` 入口，无法从 app 注册首个项目。lead 于 2026-12-18 22:21 +08 决定：**不修改代码、不重建 HAP**，保留既有 HAP `cc36d5ee…` 与 22 图/23 dump 的设备绑定；把该状态作为**明示的切片范围限制**写入 README §1.1/§1.2/§5/§6 L7 增补 + 新 L18 及 acceptance 0 项目限制说明，后续切片补 app 内注册首个项目。**这不是“已修复”**：代码缺口保留为已披露保留项/后续切片建议；red 复核 lead 文档文字后关闭 must-fix（见 §8 文档复核记录）。
- 另有 5 项新增低项（R-L13..R-L17；其中 R-L14 为 README §1.5 对删除确认对话框内容的夸大，lead 已按实际 UI 更正 README）与披露边界，见 §4/§5；R-L13、R-L15–R-L17 由 lead 增补披露注/处置。无未决 must-fix，保留项见 §7；仅切片，不代表 0 项目场景已支持。

## 1. 对象与不可变边界（独立哈希/历史封存）

| 项 | red 独立结果 |
|---|---|
| HEAD / feat / baseline | `48ca47af…` / `645c8a17…` / `3edf7916…`；父子链 feat→baseline、HEAD→feat 成立 |
| feat 改动 | 恰 5 文件 **+1858/−9**：`session-project-tree.ts` +6/−1、`workspace-admin.ts` +417、`NativeWorkspacePage.ets` +1128/−8、`session-project-tree.test.ts` +54、`workspace-admin.test.ts` +253 |
| docs 提交 | 86 文件 **+6839/−28**；feat 之后 `app/`、`tests/` 0 改动 |
| HAP | SHA-256 `cc36d5ee…`；**3,604,230 B**；mtime **2026-12-18 22:00:29.221 +08**，与记录一致 |
| 设备只读 | `updateTime=1797602443984`（22:00:43.984 +08）；`installTime=1797582584917`、`firstInstall=1797501348643` 不变；HAP mtime→updateTime **14.763 s**；Mission **#142 FOREGROUND**；设备只读时间 22:11:47 CST |
| 作者 manifest | **64/64** 工作区字节 sha/size 通过；missing=0；uncovered=0（仅 red-audit 是未纳入的新文件）；author manifest 不含 acceptance |
| 历史 manifest | P1-03a 52/52、P1-03c 65/65、P1-04b 44/44、P1-04c 55/55、P1-04d 59/59、P2-04 48/48、P2-01 66/66 全部 bad=0/uncovered=0/missing=0 |
| 历史跟随改动 | 6 个历史目录仅 README.md/leak-scan.txt/manifest.txt 各 3 项；P2-01 0 项；历史 JPEG/dump/快照/red-audit 0 改动 |
| 工作区 | `git status` 仅 lead 文档更新（README/leak-scan/manifest/acceptance/capabilities/workspace）+ `?? artifacts/native/P1-03d/red-audit/`；无源码/HAP/作者证据改动；`git diff --check` 干净；作者 manifest 64/64（lead 22:22 重算） |
| 独立单测 | `node --test tests/unit/*.test.ts`：**19 文件 / 175 tests / 175 pass / 0 fail / 0 skipped**（`unit-tests-red.txt`） |

独立脚本：`static-check.mjs`、`logic-check.mjs`、`runtime-check.mjs`、`evidence-check.mjs`、`hash-check.mjs` 均 **FAIL count=0**；`leak-audit.cjs` 终扫 **pass=true**（详见对应 `.txt`/`.json`）。

## 2. Host 写账 / 8 快照 / fresh 状态（不依赖作者 diff 的独立解析）

- 独立重跑作者 `host-admin-diff.cjs` 到 `red-audit/host-admin-readback-red.json`：**12/12 allChecksPass=true**，与作者 `host-admin-readback.json` **sha256 完全一致**（`1291AD6E79EC79D358A1E61D7AB7D1580975F705D9AD746DA8C8D5B06D0B46C3`）。
- `logic-check.mjs` 另独立解析 8 个快照（48 项断言全过）：
  - 顺序：before/delete/restart/invalid `[B,A]`；create/rename/moveUp `[alpha,B,A]`；moveDown `[B,alpha,A]`；title alpha→`P1-03d 临时项目`；alpha id `0e71a541…`、path `D:\dsh-fixtures\p1-03d\alpha`、0 成员全程，delete 后不存在。
  - **24 条 sessions 8 阶段逐字节一致**；B/A 完整行稳定；archived/pinned 全 `[]`；未分组 **18** 不变；blank 11、running 0、origin 空；8 个 `capturedAt` 互异/单调；after-invalid 与 before 仅 `capturedAt` 不同（L16 已披露；diff 忽略 capturedAt 后相等）。
  - 用真实快照回放 `buildOfficialProjectBrowser`（title:null→''）：before B,A,U；afterCreate alpha(空),B,A,U（24/18，alpha 0）；afterRename 新名；moveDown B,alpha,A,U；moveUp alpha,B,A,U；afterDelete/restart/invalid B,A,U；旧 7 参隐藏 alpha；query alpha→0/hasNoMatch；筛选 blank 隐藏 alpha；已归档空池 emptyAll。
- `runtime-check.mjs`：fresh `reference.mjs --list` exit 0，24 行/24 unique、blank 11、running 0；ID 集 == after-delete/restart/invalid 快照；fresh `workspace.json` ids `[B,A]`、archived/pinned []、alpha absent、B/A title/sessionIds 与快照一致；fixture 目录存在且为空；target/new/main 三份 JSONL 未变（490 / 4,997 字节；351 / 87de3b6b…；92,673 / e7356a75…，只输出短指纹/布尔）。
- 写账独立核对：W1 create 接受（149 ms、created:true、前插 alpha）；W2 rename（140 ms）；W3 下移 before=A 74bf1a10…（184 ms，B→alpha→A）；W4 上移 before=B 0dc16202…（153 ms，alpha→B→A）；W5 delete（159 ms，B→A，24 行不变，fixture 目录仍在）；W6 create missing path 被 `workspace/invalid-path` 拒绝、状态不变。无预检写/自动重试/其他写/Host 重启。
- 设备只读时间 22:11:47 晚于 HAP 安装 22:00:43；`updateTime` 与 HAP mtime 差 14.763 s，支持“只安装一次最终 HAP”；Mission #142 与 README 一致。

## 3. 原 must-fix / 明示切片限制：MF-1（代码缺口真实存在，不修，已按 lead 决定披露收口）

### MF-1 0 项目时“新项目”注册入口被禁用（原 README §1.1 未披露；lead 22:21 决定以明示范围限制收口）

- **位置**：`app/entry/src/main/ets/workspace/NativeWorkspacePage.ets`
  - `officialTreeActive()` **896–898**：`return this.wsFollowState === 'ready' && this.wsItems.length > 0;`
  - `canOpenProjectCreate()` **1801–1806**：首行 `return !this.disposed && this.officialTreeActive() && !this.showArchived ...`；`openProjectCreateDialog()` **1808–1811** 同样 guard。
  - 页头按钮 **3757–3758**：`.opacity(this.canOpenProjectCreate() ? 1 : 0.45)`、`.enabled(this.canOpenProjectCreate())`；`onClick` 是唯一打开入口（**3760–3762**）。
  - README §1.1 第 16 行却写“仅在 `workspace/follow` ready、非已归档、无其他弹层/忙态时可用”；未提“必须已有 ≥1 个项目”；L7 仅说 cwd 降级不显示空 Host 组，也未披露注册被禁。
- **复现**（无需设备注入写）：Host `workspace/follow` baseline `items=[]` 且 state=ready（fresh Host 0 项目；或在本切片里依次对 B、A 执行删除注册，均为合法确认操作）。此时 `officialTreeActive()===false`（回退 cwd 降级树），`canOpenProjectCreate()===false`：页头 `新项目` 灰置且不可点；`openProjectCreateDialog()` 也直接 return；页面**没有其他** `workspace/create` 入口。结果是删空项目后无法在 app 内重新注册首个项目，只能靠外部客户端改 Host registry；fresh 0 项目 Host 同样无法开始。
- **影响/阈值**：任何 `wsItems.length===0 && wsFollowState==='ready'` 的 Host；device 22 张证据全程 2–3 个项目，未覆盖该状态；单测未覆盖 `canOpenProjectCreate` 的 0 项目分支。属于本切片新增删除/注册功能在有效状态下的自锁死路，不是并发或畸形输入边界。
- **建议修复**：将 `canOpenProjectCreate` 改为基于 `wsFollowState==='ready' && !showArchived && !busy/overlay`（不要依赖 `wsItems.length>0`），使 0 项目/降级树时仍可打开创建对话框；回读基线出现首个项目后自然切回官方树。若产品决定不修，则必须把“0 项目时需外部客户端先注册”写进 README §1.1/L7 并由 lead 明确接受为切片限制（属缩小声明，不是当前文档事实）。
- **lead 处置（2026-12-18 22:21 +08，已发消息）**：**不改代码、不重建 HAP**；保留既有 HAP `cc36d5ee…` 与 22 图/23 dump 的设备绑定（避免新 HAP/证据重跑风险）；把该状态作为**明示的切片范围限制**写入 README §1.1（明确 `新项目` 依赖 `officialTreeActive()` = follow ready 且 `wsItems.length>0`；0 Host 项目时按钮禁用、app 内无其他 `workspace/create` 入口 → 本切片不支持 app 内注册首个项目，需其他客户端/已有项目状态先有 ≥1 项目，后续切片补）、§1.2、§5、§6 L7 增补 + 新 L18，并在 acceptance 顶部/§0/P1 行/§4O.1/4O.2/4O.4 加 0 项目限制说明。**不是已修复**：代码缺口仍真实存在，保留为已披露保留项/后续切片建议。
- **复验要求（后续切片）**：若后续补 app 内注册首个项目，涉及 `.ets` → 新 HAP + 证据，需 red 复验；本切片按 lead 明示限制收口，不声称验证了 0 项目注册。red 只在核对 lead 文档文字确已披露后关闭原 must-fix（见 §8）。

## 4. 新增低项（不单独阻断；建议收口时处理/披露）

### R-L13（低；错误路径）`create` 未拿到有效响应时，错误文案指向的“重新读取项目状态”主按钮实际被禁用

- **位置**：`projectAdminPrimaryEnabled()` **1632–1638**，`projectAdminReadbackOnly()` 分支要求 `this.projectAdminWorkspaceId.length > 0`；`create` 的 `projectAdminWorkspaceId` 仅在 `parseWorkspaceCreateValue` 成功后才赋值（**2006–2010**）。而 W1 类失败分支在 **1991**（回执不确定）、**2002**（响应缺 `{workspace,created}`）、**2067**（调用异常）及 `failProjectAdminReadback`（**2079**，仅解析成功后才可能有 id）都提示“请点「重新读取项目状态」”。
- **复现**：打开新建 Host 项目 → 确认；使 `workspace/create` 超时/无有效回执/响应畸形（未解析出 workspaceId）。phase=`uncertain`，label 为“重新读取项目状态”，但 `projectAdminWorkspaceId=''` → 主按钮 disabled；只能取消。rename/move/delete 因打开时已有 id 不受影响；create 解析成功后的回读失败/不匹配有 id，也不受影响。
- **影响**：仅未设备实测的 create 异常/畸形分支（README L5 已声明这些分支未设备注入）；正常设备路径与 invalid-path `rejected` 路径不受影响。**建议**：调整 `create` uncertain 文案/按钮（无目标 id 时仅提供取消+明确刷新说明），或实现无目标 id 的只读重新跟随并关闭/告知需查看列表；补单测。归为低项而非 MF，因为不改写、不删除、可取消，且分支未进入设备成功路径。

### R-L14（低；README §1.5 夸大，需改文或改对话框）删除确认框实际不显示“只删注册/不删目录会话消息/单次 RPC+回读+不自动重试”

- **位置**：README §1.5 第 42 行称独立确认对话框含“只删注册不删目录/会话/消息、删除后成员转未分组且重新注册不恢复成员关系、单次 RPC+回读+不自动重试”。实际 `ProjectAdminDialogOverlay` **5256–5270**：`delete` 只渲染 `projectAdminDeleteMemberText()`；`if (this.projectAdminOp !== 'delete')` 才渲染 `projectAdminHintText()`（**5268–5270**），delete 的 hint 分支（1678 起）成为未显示文案。
- **证据**：`final-18` / `ui-18` 只有标题“删除 Host 项目注册”、目标、空成员说明（**1705**：“该项目当前没有会话成员；设备实测也只对空的临时项目执行删除注册，未验证有成员项目的删除效果。”）、`确认删除注册/取消`、Workspace ID。**没有**“只删注册不删目录/会话/消息/单次 RPC/回读/不自动重试”文案；这些在菜单页脚 `ui-06/11/15` 已出现（`删除仅移除项目注册，不删除目录、会话或消息`、`只发一次对应 workspace RPC…不自动重试`）。有成员时 member 文案（**1702–1704**）含“不删除目录/会话/消息”，但本切片未设备验证有成员删除。
- **影响**：README 对对话框内容的描述夸大/不准；实际删除效果仍为空项目快照证明的非破坏性（24 行不变、目录仍在），菜单页脚也向用户展示安全语义；不是数据丢失缺陷。**建议**：把 README §1.5 改成实际内容（或把 delete 的 hint 显示出来并重建设备证据）；设备空成员路径未展示该文案，不能写成已实测。lead 收口改文档后 red 复验文本即可。

### R-L15（低；单客户端边界）删除回读只验证“目标 id 消失”，不校验总数/其余项目/顺序

- **位置**：`workspace-admin.ts` `classifyWorkspaceReadback` **336–340**：`delete` 仅 `index < 0 → verified`；create/rename 只核对目标 title/path（create created:true 还要求 index 0），不校验其他项目；move 才严格校验完整顺序（**367–376**）。在单客户端设备流程中结果正确；多客户端并发/外部变更下可能把“目标不见但其他项被他人改动/数量异常”判为 verified。README L13 已声明未测多客户端并发，故列低项/边界，不要求本切片实现并发一致性（若要更严，可加 `count===beforeCount-1` 与其余项 unchanged，并补单测）。

### R-L16（低；仅单测分支）`create` 返回 `created:false` 时仍显示“已注册 Host 项目并回读”

- `finishProjectAdminReadback()` **2102–2103**：无论 `projectAdminPendingCreated` 真假，notice 都是 `已注册 Host 项目并回读：…（created:false …）`；`created:false` 表示项目已存在（幂等），“已注册”措辞不精确，但 notice 明确显示 created:false。README §1.1 已声明 created:false 仅单测、未设备实测。建议文案区分“项目已存在，未重复创建”，或保留并在 README 说明；不阻断。

### R-L17（低；耗时口径）重试回读不清 `projectAdminStartedAt`，重试成功 notice 的 `ms` 含前一次等待

- `projectAdminStartedAt` 仅在 `submitProjectAdmin()` **1976** 赋值；`retryProjectAdminReadback()` **2139–2151** 不重置；成功 notice 的 `elapsed` 用 `Date.now()-startedAt`。若先发生 `uncertain/mismatch/missing` 再点“重新读取项目状态”成功，notice 耗时包含前次失败/等待，不是本次回读时长。README L4 已说明 UI `ms` 为“提交→回读耗时，非 RPC 时长”，但未说明重试累计；仅代码/单测，未设备点击。低项，建议重试时重置计时或在 README 加一句。

## 5. 披露充分性与作者未夸大核对（L1–L17；L18 为 lead 依 red MF-1 增补；L19 为 lead 依 red 低项增补）

**总体裁定**：L1–L17 所列限制与被测范围**基本充分、未发现隐瞒的高风险写或数据破坏**；lead 于 22:19 增补 **L18**（red MF-1 的 0 Host 项目切片限制，不修代码）后，L1–L18 披露充分；以下逐项记录 red 裁定/补充：

- **L1 手动 Host 路径**：接受。代码/README/UI 均明确无选择器/不创建目录；fixture 为 PC 仓库外空目录 `D:\dsh-fixtures\p1-03d\alpha`（L16 已披露，非用户 profile 路径）。
- **L2 仅空项目删除设备实测**：接受。ui-18 与 README 均明说空成员；有成员删除仅代码/单测，不能声称验证了“成员转未分组”；快照仅证明空 alpha 删除后 B/A 与 24 sessions 不变、fixture 目录仍在。
- **L3 未在 alpha 新建会话**：接受。未新增 Host 会话（仍 24），空组“新建”未点击已披露；README 不把它写成已设备验证。
- **L4 无原始 RPC/帧日志、W1 verified hilog 行缺失**：接受但**证据限制须保留**。red 独立确认 hilog 仅 22:02:15.711 起的 tail（rename/move-down/move-up/delete verified、invalid-path failed；W1 行缺）；无原始 HTTP/mux 帧；W1 由 `ui-05`（created:true、149 ms、alpha 进 Host 3 个）+ `host-after-create` + 独立解析的快照/12 项 readback（sha 与作者一致）交叉证明；无法从原始帧独立验证 RPC 字节，但与全部可观测状态一致。UI `ms` 非 RPC 时长、dump 秒级、JPEG mtime 为转码时间也已披露。
- **L5 失败分支仅 invalid-path 设备实测**：接受披露；但 red 在此未测范围发现 **R-L13**（create 未解析出 id 时重试按钮禁用），已列低项，不能把“所有 uncertain 分支恢复按钮均可用”写成已测结论。重新提交/重新读取未设备点击、无自动重试（invalid path 后 24/2/18 不变）已观察到。lead 22:21 回复将 R-L13 作为低项/保留项（不改代码/HAP）；22:22 已在 README §1.6 第 51 行与 acceptance §4O.2 第 1291 行加入 **R-L13 例外**（create 未解析出有效 workspaceId 时主按钮禁用、仅可取消；错误文案仍让点重新读取），red 重读复核文字一致（见 §8）。
- **L6 重命名预检（空/未变/重名）**：接受。ui-07 未变禁用已见；重名冲突后端未设备触发、Unicode/大小写仅按作者声明/单测；README 未宣称已设备验证。
- **L7 空组展示范围**：接受其中“仅默认未筛选活跃视图显示；搜索/筛选/已归档隐藏仅单测；cwd 降级不显示空组；计数含空组”。原稿未写“cwd 降级/0 项目时 `新项目` 也被禁用”，故 red 判原 MF-1；lead 22:19 已按 red 处置更新 L7，并新增 **L18**（0 Host 项目时 app 内不能注册首个项目；切片范围，不修代码）与 §0/§1.1/§1.2/§5 限制说明；red 复核这些文字与代码事实一致，**作为已披露切片范围保留（不是已修复）**。
- **L8 2 次构建 / 1 次安装 / 日志重构**：接受披露。仅最终 HAP（sha/size/mtime/updateTime）可独立核对；第一份 HAP 未保留、`build.txt` 为重构，不能独立复现第一构建 3,604,202 B 的记录；设备只安装最终 HAP 的结论与 updateTime 14.763 s 差、单 HAP 文件一致。
- **L9 未点刷新/未回归既有 UI**：接受。全程无搜索/筛选/归档/会话点击/顶栏刷新；既有行为主要靠 175 单测与静态守卫；冷启动 24/2/18 正常已见。
- **L10 计数口径**：接受。默认视图 Host 项目数含空组（3→2）、未分组 18 为匹配行、共 24 为 active 池；ui-01/05/10/13/20/21/22/23 与独立快照一致。
- **L11 同名/截短 id**：接受。B/A 都显示 `same-name`，before id 显示 `74bf1a10…`/`0dc16202…`、Workspace ID `0e71a541…`；完整 id 只在 Host 快照/readback；未把 UI 文本误当唯一标识。
- **L12 已归档/旧组空组行为**：接受。项目菜单只对官方 `ws:` 组打开；旧 cwd/未分组不打开；空组 `新建` 未点击；pinned 空组仅单测。
- **L13 并发/路径/生命周期/多客户端**：接受。未测多客户端并发/外部变更/Host 重启/断线/旋转/长路径/空格/中文/UNC；另有 R-L15 删除/其他目标弱校验边界，与本披露一致，不阻断单客户端切片。
- **L14 时间/瞬态/截图观感**：接受。回读瞬态 <200 ms 未截到；`final-18/19` 滚动（alpha 组头/notice 裁切，`ui-18/19/20` dump 可读，ui-20 已滚回顶）；ui-23 dump-only；ui-01/21 的 `刷新于 … · 37/36 ms` 是启动自动加载而非刷新点击；独立检查 23 dump Generated 时间 22:00:57..22:04:45 单调，22 JPEG 全 1320×2232 且字节互异。
- **L15 发现性/弹层**：接受。管理入口是点 Host 组头标题/路径/计数区（非独立 `管理` chip）；无手势返回/物理 Back 关闭；弹层互斥由代码守卫和设备菜单/对话框流程覆盖；未测无键盘 Back。
- **L16 fixture 目录与路径展示**：接受。仓库外空目录、未提交、未清理；路径出现在 UI/证据/摘要属已披露安全路径；after-invalid 与 before 仅 capturedAt 不同已披露，独立 diff 也验证其余相等。
- **L17 不乐观 + 回读期 cwd 降级**：接受。静态确认 admin block 无 `wsItems` 乐观赋值；`wsItems/wsPinnedIds/wsTreeRev` 仍只由 follow 状态驱动；回读期间降级瞬态未截图已披露；follow 失败 → uncertain + 只读重试，不重发写（代码路径；设备未注入）。

**作者未夸大核对（除上述差异）**：成功路径的 notice 文案、次数（6 写 RPC）、Host 顺序、24/18 计数、149/140/184/153/159 ms、`ui-18` 空成员说明、`ui-22` 错误映射与“未注册/未自动重试”、冷启动无 notice、invalid-path 24/2/18，均与 22 图/23 dump/快照独立核对一致。**原稿与 red 发现不一致的 3 处（lead 均已按 red 处置更新文档，未改代码/HAP）**：① 原 MF-1（README §1.1 入口条件）→ lead 22:19 改为明示切片范围限制（§0/§1.1/§1.2/§5/§6 L7+L18 与 acceptance；**不修代码、不重建 HAP，不是已修复**）；② R-L14（README §1.5 删除确认框安全文案）→ lead 已按实际 UI 更正 README §1.5 与 acceptance §4O.2/§4O.1，red 复核文字与 ui-18/dump 一致；③ R-L13（README §1.6“后三者重新读取”在 create 无 id 时不成立）→ 作为低项保留，lead 22:22 已在 README §1.6 第 51 行与 acceptance §4O.2 第 1291 行加入 R-L13 例外注。R-L14–R-L17 已逐条列入 README §6 **L19**；R-L15–R-L17 为原稿未提及的低项/边界，列入 §4 与 §4O.5。

## 6. UI 证据独立核验摘要（22 JPEG + 23 dump）

- 22 张 `final-01..22` 全部 **1320×2232**、两两字节不重复；`ui-23` 为 dump-only（取消后对话框关闭，24/2/18 不变）；23 dump Generated 时间 `22:00:57`…`22:04:45` 单调。
- red 已逐张打开 22 张 JPEG 目视核验（并读关键 dump 全文）：01 基线 24/2/18 + 新项目 + B 组；02 新建对话框初始（空输入、确认注册禁用、不调手机选择器/不创建目录）；03 输入 `D:/dsh-fixtures/p1-03d/alpha`、键盘上、确认可点；04 收键盘保留值；05 W1 notice `created:true · 149 ms`、24/3/18、alpha 空组首位与 empty hint；06 菜单 1/3、上移禁用/下移可用、页脚安全文案；07 重命名初始 alpha、未变禁用；08 新名 `P1-03d 临时项目` + 键盘、确认可用；09 收键盘保留值；10 W2 140 ms、alpha 改名保留 path、24/3/18；11 菜单改名后 1/3；12 下移对话框 `beforeWorkspaceId=74bf1a10…`、当前/预期；13 W3 184 ms → 第 2/3 位、B 组在前；14 滚动 B→alpha(空)→A；15 菜单 2/3 上移/下移可用；16 上移对话框 `0dc16202…`；17 W4 153 ms → 第 1/3 位、alpha 空组首位、B/A 顺序；18 删除确认（仅空成员说明+目标+按钮+id，见 R-L14）；19 W5 notice 159 ms、Host 2 个、B/A 行可见（顶部裁切为滚动）；20 滚回顶部完整 notice、24/2/18；21 冷启动 24/2/18、无 notice/alpha、刷新 22:04 · 36 ms；22 invalid-path 错误 `workspace/invalid-path`、`重新提交`、24/2/18、无 notice；23 dump-only 取消后 24/2/18。
- 上述 23 步状态链独立断言：24/2/18 → W1 24/3/18 → W2/W3/W4 24/3/18 → W5 24/2/18 → restart/invalid/cancel 24/2/18；与 `evidence-check.txt` 一致（FAIL count=0）。
- 未目视发现截图与 dump/README 关键描述不一致之处；唯一文案差异即 R-L14（README 夸大了删除确认框内容，而 dump/截图本身一致）。

## 7. 复核产物与收口前要求

- `red-audit/` 17 文件（作者 manifest 64 条之外；收口期望 **64+17=81**）：
  - 脚本/输出：`static-check.mjs/.txt`、`logic-check.mjs/.txt`、`runtime-check.mjs/.txt`、`evidence-check.mjs/.txt`、`hash-check.mjs/.txt`、`leak-audit.cjs/.json/.txt`；
  - 独立证据：`unit-tests-red.txt`、`host-device-check.txt`、`host-admin-readback-red.json`、`review.md`。
- 最终复核状态（以 `red-audit/` 内文件为准）：作者 manifest **64/64**（lead 22:22 按 README/leak-scan/L19 文字更新重算后仍 64 条，bad=0/uncovered 仅 red 17/missing=0）；历史 manifests 全绿；worktree 仅 lead 文档更新（README/leak-scan/manifest/acceptance/capabilities/workspace）+ red-audit；`git diff --check` 干净；**leak-audit 终扫（22:23 +08）pass=true：全仓文本 1468 / P1-03d 文本 58 / P2 scope 106 / 已知秘密值 543；known-secret 0 命中 / high-risk 0（baseline 0、new 0）/ new path 0 / screenshot-secret 0 / screenshot-path 0；22 张 JPEG expected 匹配**（path 基线 2 文件 acceptance/capabilities、new 0；详见 `leak-audit.txt`/`.json`）。
- lead 收口待办：① 把 red-audit 17 文件原样纳入最终 manifest 并重算（期望 **64+17=81 entries**）；② README §7/§8、acceptance §4O.6/§8/§0/顶部/P1 行按“通过（有保留，仅切片）”回填（本 red 已回填 §4O.5/顶部/§0/P1 行/§8 的 red 记录）；③ 收口时在 README §1.6 与 acceptance §4O.2 加 R-L13 例外注（create 未解析出 id 时“重新读取项目状态”实际禁用；以 §4O.5 为准），并把 R-L13/R-L15/R-L16/R-L17 低项写入 README §7/§8 或保留项引用（目前只在 red review 与 acceptance §4O.5）；④ 保持 P1 三框 `[ ]`、P2 六框 `[ ]`、P1-03/04/05 完整仍未通过、不计完成；⑤ MF-1 作为已披露切片范围限制收口（不修代码/不重建 HAP；后续切片补），不得写成“已修复/0 项目已支持”。
- 本 red 未 commit、未改作者源码/HAP/README/manifest（lead 22:19 自己更新 README/leak-scan/manifest/capabilities/workspace；red 只回填 acceptance 与写 red-audit），未操作设备或 Host 写；MF-1 由 lead 22:21 决定不修代码、以明示限制收口；如后续代码修复需 red 复验新 HAP/证据。

## 8. lead 文档复核记录（22:20–22:23 +08）与收口边界

red 在 lead 通知“文档更新完成”后重读 `git diff`（仅文档/README/manifest/leak-scan，无源码/HAP/证据）：

- **README**：§0 新增“切片范围限制（red MF-1，不修代码、不重建 HAP）”；§1.1 第 17–18 行明确 `canOpenProjectCreate()` 依赖 `officialTreeActive()`=`wsFollowState==='ready' && wsItems.length>0`、0 Host 项目时按钮禁用、app 内无其他 create 入口、不能注册首个项目（需外部/其他客户端先有 ≥1 项目；后续切片补）；§1.2 第 24 行说明 0 项目走 cwd 降级且 `新项目` 禁用；§1.5 第 44 行按 `ui-18` 实际 UI 更正（标题/目标/成员说明/按钮/Workspace ID；delete 不 render hint；完整安全说明在菜单 footer ui-06/11/15）；§5 第 127 行加 0 Host 项目限制与 R-L14 注；§6 L7 第 138 行增补、L18 第 150 行新增（0 项目限制/未设备实测/不修代码/后续切片）。**red 复核：与代码事实（896–898/1801–1806/3757–3758/5256–5270）及 ui-18 一致。**
- **acceptance（lead 已改）**：顶部 P1-03d note 加 0 项目限制；P1 行加 MF-1；§4O.1 第 1286 行加已知限制；§4O.2 第 1292 行加 R-L13 例外、第 1295 行加 R-L14 更正；§4O.4 第 1307 行“仍未做/已知限制”加 0 项目限制（行号为 red 回填后当前行号）。数字/HAP/证据未改。
- **capabilities §16、workspace note**：加 MF-1 0 项目限制说明；未改结论/勾选。
- **red 提出 4 项文档小项的处置（lead 22:22 已全部处理，red 重读 diff 确认）**：
  1. **R-L13 例外已进正文**：README §1.6 第 51 行、acceptance §4O.2 第 1292 行已加“R-L13 例外：create 未解析出有效 workspaceId 时 `projectAdminPrimaryEnabled()` 因 `workspaceId.length===0` 禁用主按钮、仅可取消；错误文案仍让点「重新读取项目状态」”；与代码 1632–1638/1991/2002/2067 一致。R-L13 仍为低项/保留项（不改代码/HAP）。
  2. **§4O.1 第 1285 行已改为实际 UI**：“确认框实际显示标题/目标/成员说明/按钮/Workspace ID（完整删除说明在项目菜单 footer；见 §4O.2 R-L14 更正）”；不再与 `ui-18`/§4O.2 第 1295 行 R-L14 更正矛盾。
  3. **README §6 新增 L19（第 152–156 行）** 逐条披露 R-L14（已改 README §1.5，无 UI/HAP 变更）、R-L15（delete 只校目标消失/单客户端）、R-L16（created:false 文案）、R-L17（retry 未重置 startedAt）；R-L13–R-L17 低项/保留项均由 README/red review/acceptance §4O.5 覆盖。
  4. **L18/L19 与 `## 7` 之间空行已补**（README §7 现第 158 行起）；README §0 标题/§7/§8 仍“待 red”由 lead 收口回填（正常）。
- **结论维持：通过（有保留，仅切片）**。MF-1 原 must-fix 因 lead 明确以 README §0/§1.1/§1.2/§5/§6 L7+L18、acceptance 顶部/§4O.1/4O.2/4O.4 明示**切片范围限制**而关闭（**不声称已修复**；代码缺口真实、0 项目未设备实测、后续切片补；保留既有 HAP `cc36d5ee…` 与 22 图/23 dump 设备绑定）；R-L13–R-L17 为低项/保留项。P1 三框 `[ ]`、P2 六框 `[ ]`、P1-03/04/05 完整未通过、不计完成。
