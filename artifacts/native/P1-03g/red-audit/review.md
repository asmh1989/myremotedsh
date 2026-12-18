# P1-03g/05b「只读连接详情弹层 + 设置入口」— red-verifier 独立复核

**结论：通过（有保留，仅切片）；未决 must-fix 0 项；R-L1 关闭状态维持（继承 P1-03f；本切片未重测重命名路径）；无新增 must-fix；可进入 lead 收口。P1 三框/P2 六框仍 `[ ]`，不计 P1-03/04/05 或 P1-05 完成。**
对象（最新 HEAD）：`63fc86fea33d3ae1fd3a4ad2a1928fc72708188f`（`docs(native): record P1-03g connection details read-only slice`，2026-12-18 23:32:38 +08；作者修正 final-06 文档数字后 amend）→ 父 feat `a47a875f714be035139d12318fe22aafabd78dd0`（23:30:53 +08）→ 基线 `ccbd7cd5aa6ac1deb8dc4472aa6ab56562477134`（P1-03f final record）。**实际 git 链为 `ccbd7cd → a47a875 → 63fc86f`：docs/evidence 提交的 parent 是 feat 而非 baseline（作者 README §9 口径正确；任务说明里“父 ccbd7cd”为口头简写）。** red-verifier 只读：未写任何作者/源码/HAP 文件，未操作设备/Host、未发 RPC、未 commit；写域仅 `artifacts/native/P1-03g/red-audit/` 与 `docs/native-acceptance.md` 的 red 回填（§4R.4、顶部红队 note、P1-03g 行、§0、§4R 标题、§8 red 行）。**8 张 JPEG 已逐张目视**（final-01..08），8 份 dump 独立断言。

## 1. 结论与范围

- **只读切片成立**：新增只读连接详情底部弹层 + 设置入口；侧栏连接卡 `connection-detail-open`（48vp）与右栏 `connection-detail-rail-open`（440vp 未显示，仅静态）；刷新按钮仅在 `phase==='ready' && !listLoading` 可点，复用既有 `loadSessions()` 的只读 `session/list`；设置按钮关闭弹层/抽屉并委托既有 `onOpenSettings()`。无新端点、无写 RPC、无自动重试、无新依赖；未改既有 rename/archive/workspace 流程，**未改 P1-03f 的 recentRowKey/ForEach 逻辑**（故 R-L1 关闭状态继承；本切片未重测 rename 路径，作者已明示）；P1-03d MF-1（0 Host 项目时新项目禁用）仍未修。
- 提交/范围：feat `a47a875` **3 files +607**（`core/connection/connection-detail.ts` +171、`workspace/NativeWorkspacePage.ets` +290、`tests/unit/connection-detail.test.ts` +146）；docs/evidence `63fc86f` **33 files +2507/−1** = P1-03g 作者 **30 files（29 rows + manifest）** + docs 三份；baseline..HEAD 共 **36 paths**，全部在 allowed 内；feat 后无源码/tests/Web/HAP/历史/P1-03e/03f 改动；worktree 复核开始时 clean；`git diff --check` clean；P1 三框 `[ ]`、P2 六框 `[ ]`（0 个 `[x]`）。
- HAP 现读 `86060794272f05aa6e1c44bc40bdd4dcc4903b497962f0b3e60da3b4f335c6c8` / **3,720,163 B** / mtime **23:28:21.133 +08**；`updateTime 1797607706216`=23:28:26.216 +08；1 成功构建/1 安装、10 s 933 ms、33 tasks 17 executed/16 up-to-date、warning 既有集平移（NativeWorkspacePage 617/626，旧 612/621 +5）；Mission #183 为作者 `build.txt`/`hap-facts.txt`/`device-facts.txt` 记录（raw build log 未入库；red 未操作设备，不能独立回读 bm/aa）。

## 2. 独立逻辑/边界核查（`logic-check.mjs` **13/13 PASS**）

- 实际导入 `connection-detail.ts` 跑纯函数（非只读自述）：
  - `sanitizeOriginForDisplay`：带 scheme 的 `http://alice:topsecret@2.0.1.2:3092/a?token=…#frag` → `http://2.0.1.2:3092/a`；https、IPv6 `[::1]` userinfo 均去；无 scheme `alice:topsecret@host:3092?pairing=CODE#f`、`2.0.1.2:3092?code=secret#x`、`alice:topsecret@host:3092?pairing=CODE` 均只留 host/port；空/空白 → `''`；path 按设计保留（`/path@kept`、`http://host?x=@secret` → 不含 query）。**标记值 `SECRET_MARKER`/`topsecret`/`pairing=CODE`/原始 listError 均不出现在 `buildConnectionDetail` 输出**。
  - `ready`：已连通 / 只读链路可用 · 连接代次 #1 / 会话：已加载 24 条 / 刷新于 12-18 23:28 · 39 ms · 列表版本 #1 / Host 项目基线已就绪 / Host 项目 2 个 · Host 置顶 0 个 · 已归档 0 个 · 树版本 #2 / `canRefresh=true` / `projectNote=''`。
  - loading：`会话：正在刷新…`、刷新禁用；error（非 loading）：`会话：上次刷新失败`、`hasListError=true`、错误原文不回显、ready 下可手动重试；loading+旧 error：loading 优先但 `hasListError=true`、仍禁用；**不自动重试**。
  - 8 个非 ready/未知 phase 标签全部正确且刷新禁用、statusDetail 明示“链路未就绪”；`wsFollowState` 四态正确；**仅 `ready && projectCount===0` 显示 0 项目提示**（“当前没有 Host 项目；项目树按本机 cwd 降级显示”）；未加载/时间戳 0 → `尚未加载`/`尚未刷新 · 列表版本 #N`；`formatConnectionClock(0)='—'`、合法时间 `MM-DD HH:mm`；非零 archived/pinned/treeRev 正确显示；返回稳定纯数据、不修改输入。
- **低风险观察（非 must-fix；N-L1）**：无 scheme 且 path 含 `@` 的非常规值（`2.0.1.2:3092/path@x`）会被误当 userinfo 截为 `x`；`formatConnectionClock(NaN)` 输出 `NaN-NaN NaN:NaN`。实际页面只传正常 origin/authority 与 `Date.now()`/0；不影响本切片数据；建议后续收紧解析/无效时间兜底。另 `origin/authority` 按设计保留 path（README 已写 scheme+host+path），path 中若误放 token 不会被剥（非本切片数据；凭据不进入 helper 输入）；可作后续安全说明。
- 4 个新增/相关页面状态接线：`connectionDetail()` 用 `this.origin/authority/phase/generation/listLoaded/listLoading/listError/sessions.length/listFetchedAt/listElapsedMs/listVersion/wsFollowState/wsItems.length/archivedIds.length/wsPinnedIds.length/wsTreeRev`；`loadSessions()` 成功分支设置 `listFetchedAt=Date.now()`、`listVersion += 1`（855-860，唯一自增点）；`final-03` #1 → `final-04` #2 → `final-07` 仍 #2，与“refresh 一次、重开不再发请求”一致。

## 3. 单测/静态/证据/Host/hash 独立结果

- **全量单测：200/200 pass / 0 fail / 21 文件**（`unit-tests-red.txt`，exit 0；旧 192/20 + 本切片 8/1）；focused `connection-detail.test.ts` **8/8**（`connection-focused-red.txt`）。新 8 测为实质断言（origin 脱敏、ready 标签/计数/时间/版本、loading/error/刷新禁用与恢复、8 非 ready phase、wsFollowState 四态+0 项目、未加载/0 时间戳、secret marker 不回显、纯函数不修改输入）；无弱断言发现。
- **静态/范围：22/22 PASS**（`static-check.txt`）：提交链/统计/36 路径、无越界、feat 后无源码/tests/HAP/Web/历史、HAP/构建/安装事实、P1/P2 框、helper 无网络/凭据/fs/timer/import、页面新增 diff 无 `sdk.`/fetch/网络/新 RPC、刷新仅既有 `loadSessions()` 且先 `canRefresh`、`.enabled(canRefresh)`、设置仅关层/关抽屉+既有 `onOpenSettings()`、overlay 位于根 Stack 最后、入口/控件 id 齐全、限制未夸大、**final-06 40 ms 在 README/device-facts/ui-summary 与 dump 一致**、作者 leak 0+1 baseline、manifest 29 author/30 files、作者占位符合预期。**静态发现 0 must-fix**。
- **证据：17/17 PASS**（`evidence-check.txt`）：8 JPEG 全 1320×2232、8/8 sha256 互异、大小合理、无 pre-fix/PNG；8 dump Generated 时刻逐分 `23:28:35, :37, :42, :47, :52, :58, 23:29:02, :16` 严格递增、均为可读 widget-tree（非 raw JSON）；final-01 24/2/18+39 ms、无弹层；final-02 抽屉/连接详情入口；final-03 全套 id/文本/39 ms/#1/项目 2·0·0·#2；final-04 40 ms/#2/24 条/项目不变；final-05 设置弹层、无连接层；**final-06 项目树 24/2/18、主刷新 40 ms、无弹层/抽屉**；final-07 重开仍 #2/40 ms/代次 #1；final-08 干净 24/2/18/40 ms；时间线：host-before 23:28:03.503 < 安装 23:28:26.216 < final-01 23:28:35，final-08 23:29:16 < host-after 23:29:19.110；HAP/updateTime/Mission/build/警告与 README 一致；旧 HAP 仅 23:28:01 基线观察、非 A/B、本目录无旧图（已披露）。
- **Host/哈希：16/16 PASS**（`host-hash-check.txt`）：host-before `15:28:03.503Z`/host-after `15:29:19.110Z` = 23:28:03.503/23:29:19.110 +08；**24→24、24 unique、sessions 全等、workspaceFollowBaseline 全等、archived/pinned `[]`、added/removed/changed 0**；`host-diff.json` 与独立复算一致；快照 sanitized（`%TEMP%` cwd、公开 origin；无真实 profile 路径/ownerToken/cookie/pairing/deviceId）。作者 manifest **29 rows / 29 作者文件（+manifest=30）**，worktree **29/29 sha256/size**，30 作者文件 HEAD blob=worktree；历史 P1-03a 52、P1-03c 65、P1-04b 44、P1-04c 55、P1-04d 59、P2-04 48、P2-01 66、P1-03e 56、**P1-03f 59** 全绿。**red 14 文件，期望 lead 收口 manifest = 29 作者 + 14 red = 43 entries**（`manifest.txt` 自身不计）。
- **独立全仓 leak 终扫：pass=true**（`leak-audit.cjs`/`.json`/`.txt`，含 acceptance；最终数字见 `.txt`；无 known-secret/high-risk/new user-path/screenshot 命中；作者 leak-scan 当前 **0 高风险 + 1 既有 P0-06 baseline**，generatedAt 23:32:37、扫 24 文本；red 终扫包含 acceptance 与全部 red 文件）。
- **8 张 JPEG 逐张目视**：final-01 项目树 24/2/18+39 ms；02 抽屉原生链路已连通 + 连接详情入口；03 底部只读弹层（地址/Authority/已连通/代次 #1/24 条/39 ms/#1/项目 2·0·0·#2/只读 footnote/两按钮）；04 刷新后 40 ms/#2、仍在弹层；05 设置与关于（工作台模式/外观/减少动效等，未切换）；06 关设置回项目树、主刷新 40 ms；07 重开仍 #2/40 ms/代次 #1；08 关闭后干净项目树；与 dump/README/摘要一致，无凭据/真实路径回显（页面只显示脱敏值）。

## 4. 只读 / 写台账结论与边界

- **支持 0 写 RPC**：代码 diff 无任何写调用/新端点/自动重试（刷新只调既有 `loadSessions()`→`sdk.listSessions()`；设置只调既有 `onOpenSettings()`；打开/关闭只改本地状态并关抽屉）；host 前后 24 行/workspace baseline 全等、added/removed/changed 0；1 次刷新 `listVersion #1→#2` 与 final-03/04/07 显示一致；重开未增长；无 rename/archive/create 等现象；无 Host 停/重启/重装。
- **边界（已在 README §5/§4R.3 披露，接受）**：没有 raw RPC/mux 帧或传输日志，前后快照只能证明**可见 Host 状态无变化**，不能证明被拒/不可见请求为零；`listVersion`/耗时来自 UI dump 与页面状态，不是 wire 抓包；快速连点/并发刷新未测；1 build/1 install、Mission #183、旧 HAP 基线观察为作者记录（red 未操作设备）。
- **N-L2（低，证据语义；非阻断）**：`host-diff.cjs` 的 `writeRpcCallsObserved: 0` 是脚本硬编码字段，并非从快照“观测”得到；`device-facts`/`host-diff.txt` 同样写“write Rpc calls observed 0”。README §5/§4R.3 已明示无 raw 帧、无法证明被拒请求为零，故不构成 overclaim must-fix；建议 lead 收口在 README/§4R.6 把该字段注明为 author assertion/“快照不可见写”的边界（或改名），避免被读成抓包观测。
- **N-L3（低，文案；非阻断）**：弹层 footNote 写“只读视图：…不发起新 RPC；…刷新按钮仅复用既有 session/list 只读调用”，同句后段已澄清刷新行为；README §5 “唯一的 RPC 是既有只读 session/list 刷新”应理解为“本切片用户操作触发的唯一额外 RPC”（冷启动既有初始化/列表/workspace 读取不计）。建议收口文字改为“打开/关闭不发起新 RPC；刷新复用既有只读 session/list；本切片未新增其他 RPC”；非 must-fix。
- **N-L1（低，边界健壮性）**：见 §2（无 scheme + path@ / NaN clock）；仅非常规输入，实际页面不产生；非 must-fix。

## 5. 保留限制 / 未验证（接受，不称已验证）

- **非 P1-03/P1-05 完整**：仅 440vp 深色单栏、单 Host/24 会话/2 项目；未做旋转/折叠/浅色/大字体/系统字号/软键盘/A-B 20 次快切/多窗口/后台恢复/草稿锚点/性能/内存；不勾 P1-03/04/05 三框、P2 六框 `[ ]`；不默认 native、Web 未改。
- **未设备注入**：`unauthorized/forbidden/network-error/server-error/protocol-error` 等非 ready 阶段、`listError`/慢加载/失败重试、`wsFollowState=connecting/error/off`、0 Host 项目提示、0 会话、非零 archived/pinned 计数；仅纯函数单测/静态。**右栏入口** `connection-detail-rail-open` 440vp 不可见，仅静态；**遮罩点击关闭**仅静态；设置弹层仅打开、未切模式/外观/减少动效；切回 Web 未复测；**0 项目创建限制（P1-03d MF-1）仍未修**（只显示提示，禁用新项目）。
- 构建早于仅测试文本的 amend（测试夹具 `SECRET_MARKER`；应用代码/HAP 未变；amend 后重跑 200/200）已披露；P1-03f 旧 HAP 仅 23:28:01 基线观察、非旧/新 A/B、本目录无旧图；本切片未重测 P1-03f 重命名修复路径（R-L1 关闭状态继承，recent key 逻辑未被本切片修改）；**1 会话/成功路径**的局限对本切片不适用（本切片无写），但仍不构成完整 P1。
- **P1-03g 事实/文档无夸大**：只读/0 写/失败禁用/0 项目提示/右栏仅静态/非完整/MF-1 未修/旧新非 A/B/无 raw 帧等均已明示；作者占位（README §7/§9、§4R.4/§4R.5、final record）按任务口径预期，非缺陷。**作者修正 final-06 为 40 ms 后，README/device-facts/ui-evidence-summary 与 dump 全一致；未发现第二个数字不一致。**

## 6. red-audit 文件清单（14；原样交 lead 纳入）

`review.md`、`unit-tests-red.txt`、`connection-focused-red.txt`、`logic-check.mjs/.txt`、`static-check.mjs/.txt`、`evidence-check.mjs/.txt`、`host-hash-check.mjs/.txt`、`leak-audit.cjs/.json/.txt`。共 **14** 文件；作者 manifest **29** rows（30 作者文件含 manifest）+ red **14** = **期望收口 43 entries**。red 输出 `.txt` 统一 LF（若 lead 收口后 HEAD blob 有 CRLF 规范化，须按实际披露；本 red 文件保持原样，lead 可重算 manifest 纳入）。

**独立关键数字**：HEAD `63fc86f`（23:32:38）/ feat `a47a875`（23:30:53）/ 基线 `ccbd7cd`；feat 3 files +607；docs 33 files +2507/−1；200/200（21 文件；focused 8/8）；逻辑 13/13；静态 22/22；证据 17/17；host/hash 16/16；8 JPEG 全 1320×2232、8/8 唯一且逐张目视；8 dump 23:28:35–23:29:16 严格递增、final-06 40 ms、final-07 #2 未增长；Host 24→24 全等、0 changed；HAP `86060794…`/3,720,163 B/23:28:21.133/updateTime 23:28:26.216/Mission #183；作者 manifest 29/29；历史 52/65/44/55/59/48/66、P1-03e 56、P1-03f 59 全绿；作者 leak 0+1 baseline；red leak pass=true；P1 三框/P2 六框 `[ ]`；MF-1 未修；原生不默认 native、Web 未改；**未决 must-fix 0**；R-L1 关闭状态维持（继承）。
