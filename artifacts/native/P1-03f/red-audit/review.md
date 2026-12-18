# P1-03f/04f 「最近行同键刷新修复（R-L1）+ 同键重命名设备回归」— red-verifier 独立复核

**结论：通过（有保留，仅切片）；未决 must-fix 0 项；R-L1 关闭（按原缺陷定义；设备仅直接验证“重命名成功→标题刷新”，其余 key 输入为单测/静态）；可进入 lead 收口；P1/P2 框仍 `[ ]`，不计 P1-03/04/05 完成。**
对象：HEAD `f267118f16ae814b81d2f7a82ec4c01000c259c5`（docs/evidence，23:17:03 +08）/ feat `826105d05759383d6d32d662acb7a20a0205eaee`（23:14:51 +08）/ 基线 `9d0fcff2696c6a434879593de71145323883e956`（P1-03e final record）。复核：red-verifier，只读；未操作模拟器/设备、未发 Host 写或其它 RPC、未改作者 43 文件/源码/tests/HAP/历史、未 commit；写域仅 `artifacts/native/P1-03f/red-audit/` 与 `docs/native-acceptance.md` red 回填。**15 张 JPEG 已逐张目视**（6 pre-fix + 9 final），15 份 dump 独立断言。

## 0. 结论与 R-L1 关闭

- **R-L1 关闭**：原缺陷为最近扁平列表 `ForEach` 仅以 `sessionId` 为 key，同键内容变化（重命名/刷新/项目改名等）可能保留旧行。本切片把 key 改为 `recentRowKey(item)`（纯函数 `recentRowRenderKey`），纳入 `sessionId` + `listVersion` + `wsTreeRev` + 每个渲染输入（title/cwd/updatedAt/lastPromptAt/origin/parent/running/blank/agentAvailable）+ `archived`/`pinned` + owner(name+cwd)（`\u001f` 连接）。`loadSessions()` 成功后 `listVersion += 1`，`submitRename()` 接受后调用 `loadSessions()`，所以重命名回读时 key 必变；**设备 pre-fix-06（旧 HAP：banner R-L1-check、行仍旧题）→ final-07（新 HAP：banner 回读原题、行立即原题）完成同键路径直接对照**，final-02 fresh load 显示 Host 当时标题 R-L1-check，final-09 最终行 2 原题，R-L1-check 全 dump 消失。独立 key 测试/静态/时序/写台账均通过。
- **未决 must-fix 0；未发现新阻断缺陷。** 设备只直接验证“从最近行重命名成功→标题刷新”这一条同键内容变化；`updatedAt/blank/running` 变化、项目改名 owner label、archived/pinned 翻转、快速连续重命名未设备注入（key 组合由单测/静态覆盖）——作为**保留限制**，不重启 R-L1。旧/新 HAP 为两次安装的顺序对照，非同一进程 A/B。
- **可进 lead 收口**：先处理 N-L1/N-L2 文档项并重算 manifest（作者 43 + red 16 = 59；red 原样纳入）；**不改代码/HAP**；P1-03d MF-1 仍未修；P1 三框/P2 六框保持 `[ ]`，不默认 native，Web 未改。

## 1. 提交 / 范围 / 构建 / HAP（独立核对）

- 链 `9d0fcff` → feat `826105d` → docs `f267118`；feat **3 files +116/−1**（`session-recent.ts` +36、`NativeWorkspacePage.ets` +20/−1、`session-recent.test.ts` +61）；docs/evidence **47 files +3273/−1** = **44 P1-03f 文件 + docs 三份**（author 43 rows + manifest.txt）；scope 内无其它源码/tests/HAP/Web/设备/Host/历史改动；`git diff --check` clean；开始时 worktree clean（复核写 red-audit 后仅 `?? red-audit/`，回填后另 `M docs/native-acceptance.md`）。
- HAP 现读：`ce05d6e70f89cdcb36933ac8bba27d49c63f0d7ccbf17e882eb8af16221cf641` / **3,669,608 B** / mtime **23:13:28.451 +08**；updateTime `1797606813851`=23:13:33.851 +08；Mission #178、1 build/1 install、33 tasks 17/16、warning 仅既有集（NativeWorkspacePage 612/621 为旧 611/620 平移）为作者 `build.txt`/`hap-facts.txt`/`device-facts.txt` 记录（raw build/test log 在 `%TEMP%` 未入库；red 未操作设备）。旧 P1-03e HAP `3caa97a8…`/3,666,636 B/22:43:24.316 仅用于 pre-fix 复现（旧 HAP 已不在盘，哈希取自已核 P1-03e 事实与 `hap-facts`；pre-fix 绑定依赖作者记录/时序，见保留限制）。
- 单测独立复跑：**192 pass / 0 fail / 20 文件**；focused `session-recent.test.ts` **17/17**（旧 13 + 新 4）；输出 `unit-tests-red.txt`、`recent-focused-red.txt`。新 4 测断言实质覆盖：确定性/含 sessionId、listVersion 与 wsTreeRev 变化、每个渲染输入（title/cwd/updatedAt/lastPromptAt/origin/parent/running/blank/agentAvailable/owner/archived/pinned）变化、同键重命名与项目改名 owner 场景；无弱断言发现。

## 2. 代码逻辑独立审查（`recentRowRenderKey` / `recentRowKey`）

- 独立逻辑 **30/30 PASS**（`logic-check.txt`）：实际 `host-after` 24 行经 `buildOfficialProjectBrowser` 得到 owner 组（24/24 找到，首行 same-name），按页面同式生成 key → **24/24 唯一**，可见 10 行 key 唯一；host 原始 title/cwd/owner 字段无 `\u001f`/`\u0002`；key 前缀/会话 id/两 revision 均存在。
- 对真实目标行（`session-0eedc011…`，title `P1-04c 重命名核对`、updatedAt 1797595725027、blank true）逐项扰动：listVersion、wsTreeRev、title、cwd、updatedAt、lastPromptAt、origin、parentSessionId、running、blank、agentAvailable、archived、pinned、owner label、sessionId **每项变化 key 均变**；archived=true 与 pinned=true 不混；**R-L1 路径** `R-L1-check/listVersion4` → 原题/listVersion5 key 不同；仅 revision 变化也变（覆盖刷新）。
- 页面静态：`recentRowKey` 取 `recentOwnerGroup(item)`，传 `owner.name`+`owner.cwd`（`\u0002` 组合）、`this.archivedIds.includes(item.sessionId)`、`this.wsPinnedIds.includes(item.sessionId)`、`listVersion`、`wsTreeRev`；最近 `ForEach` key 已为 `this.recentRowKey(item)`（不再 `item.sessionId`）；`loadSessions` 成功分支仅一次 `listVersion += 1` 且在 `finishRenameReadback` 前；`submitRename` 接受分支仅一次 `loadSessions()`；`recentRowKey`/helper 无 sdk.call/fetch/persist/fs；**未改树分组 `projectRenderKey`/pagination/其它视图逻辑，无新 RPC**。
- **低风险观察（N-L3，不阻断）**：key 用裸 `\u001f` 拼接、owner 内嵌 `\u0002`，未做转义；实际 host 数据无控制字符、24 key 唯一，但若 title/owner/cwd 含 U+001F 理论上可碰撞（UUID sessionId 固定+分隔字段；不属于本切片数据）。`recentRowKey` 每行调用 `recentOwnerGroup` → 每次 `treeBrowser()`（24 行下 O(n²) 规模，未测性能），且全局 revision 使每次 list/follow 刷新重建全部可见 recent 行；设备 final-07/09 未见滚动丢失，24 行切片不构成 must-fix，建议下一片用长度前缀/结构化编码 + owner 映射缓存。树行原有 `projectRenderKey` 未重测。

## 3. 设备证据（15 JPEG 逐张目视 + 15 dump）

- `evidence-check.mjs` **26/26 PASS**（`evidence-check.txt`）：15 JPEG 全 1320×2232、15/15 字节互异（sha/size 见输出）；15 dump 全部 `Generated` 与文件名/预期时刻一致（pre-fix 23:11:13→23:12:23，final 23:13:43→23:14:46 各自严格递增）；均为可读 widget-tree 转换、非 raw JSON、非零面积、无凭据字段；`ui-evidence-summary` 15 名称/时间齐全。
- **逐张目视**：pre-fix-01 最近 10/24（新会话、P1-04c 重命名核对）；02 长按菜单（重命名会话/归档会话/取消，只读打开）；03 预填原题；04 清空后输入 `R-L1-check`（保存 enabled）；05 单次提交后 banner `已重命名并回读：R-L1-check（seq 4 · 74 ms）`（行在视口下）；**06 banner 仍 R-L1-check、行 2 仍 `P1-04c 重命名核对`（旧 HAP stale 复现，R-L1-check 仅出现在 banner）**。final-01 冷启动项目树 24/2/18 + `刷新于 23:13 · 38 ms`；**02 fresh recent 行 2 = R-L1-check**；03 预填 R-L1-check；04 空输入 + `标题不能为空` + 保存 disabled；05 输入原题 `P1-04c 重命名核对`（截图含剪贴板候选，非列表行）；06 banner 回读原题 seq 5 · 72 ms；**07 banner 原题、行 2 立即原题（同 short session id/20:08），整份 dump 无 R-L1-check**；08 关闭 banner 后行 2 原题稳定；09 滚顶 10/24、行 1 新会话/行 2 原题、无 R-L1-check。图像/文案/时序与 README/device-facts/ui-summary 一致。
- **时序自洽**：host-before 23:11:15.965 在 pre-fix-01 之后、pre-fix-02 之前；pre-fix 最后 23:12:23 早于新 HAP mtime 23:13:28.451；updateTime 23:13:33.851 早于 final-01 23:13:43；host-after 23:14:28.879 在 final-07 23:14:23 与 final-08 23:14:36 之间。**无把旧 HAP 证据绑到 final HAP**：pre-fix 01–06 文本/时间均旧 HAP 阶段，final 01–09 均在新 HAP 安装后；旧 HAP 绑定为作者 `hap-facts`/`device-facts` 与 P1-03e final HAP 事实（旧 HAP 已不在盘，独立复核边界）。

## 4. Host 写台账 / 持久差异（独立复算）

- `host-check.mjs` **8/8 PASS**（`host-device-check.txt`）：host-before `2026-12-18T15:11:15.965Z`（23:11:15.965 +08）vs after `15:14:28.879Z`（23:14:28.879 +08）：24→24、24 unique；**added 0 / removed 0 / changed 1**；唯一变化字段 **target `session-0eedc011…` 的 `projectionsAsOfSeq` 3→5**；其余 23 行 JSON 完全相同；目标 title 前后均 `P1-04c 重命名核对`、updatedAt 1797595725027、blank true 不变；workspaceFollowBaseline、archived `[]`、pinned `[]` 全等。独立 diff 与 `host-diff.json`/`host-diff.txt` 一致（2-entry writeLedger seq 4/5）。
- **2 次显式 `session/rename` 的交叉证据**：pre-fix-06 banner seq 4 + final-06/07 banner seq 5；`projectionsAsOfSeq` 3→5 恰好 +2；无其它行/workspace/archived/pinned 变化；无新 RPC（代码 diff 仅 key helper 与 key 调用）；故“仅 2 次写、其余只读”与快照/UI 自洽。**边界（明示）**：无 raw RPC/mux transcript 入库，快照本身不能排除不影响快照的失败/被拒写；这里以两次设备 banner（seq 4/5）、host 前后差异与代码 diff 共同支持 2 次成功写；此边界建议 final 收口补充披露（N-L2）。
- 快照脱敏：无真实 profile 路径/owner token/cookie/pairing code/Authorization；cwd 为 `%TEMP%` 占位，origin `http://2.0.1.2:3092`；**唯一持久 Host 差异 = 目标行 `projectionsAsOfSeq` 3→5**（两次重命名不可逆 seq），作者 README §3/§6、acceptance §4Q.4 已披露。

## 5. 低项（N-L；doc-only / 非阻断）

- **N-L1（doc-only，需 lead 收口/终稿改）**：`artifacts/native/P1-03f/README.md:89` §9 写“**作者 41 项** + red-audit”，实际作者 manifest **43 rows / 43 entries**（44 files 含 manifest；43 author + 0 red）；系复制 P1-03e 残留。请改为 43 并刷新 README hash/manifest（作者 state 仍 43；red 纳入后 43+16=59）。
- **N-L2（doc-only 披露补充）**：README §6/device-facts 未明确重申“无 raw RPC/mux 帧、无 raw uitest JSON 入库、旧 HAP 已不在盘/未保留”；§2 仅说 raw dump 未入库、§4 说 raw build/test log 在 `%TEMP%`，写台账以 host 前后 + banner seq + seq 差值支撑。建议 lead 收口在 §6/§4Q.4/§4Q.6 补一行继承限制（旧 HAP 绑定、写入计数无 raw 帧、1 build/1 install 为作者记录），不改变结论（不是缺陷）。
- **N-L3（低，设计健壮性/性能观察；不阻断）**：见 §2——key 拼接未转义控制分隔符（实际数据无冲突、24 key 唯一）、`recentRowKey` 每行重建 `treeBrowser()`、全局 revision 刷新重建全部可见行；建议后续改长度前缀/JSON tuple + owner 缓存并在更大列表测性能；本切片 24 行无观察到问题，不构成 must-fix。
- **流程文字（低，随手改）**：README §7 line 72 说 red 回填“§4Q.5/§4Q.6”；task-32 仅写 §4Q.5，§4Q.6 由 lead 写；lead 收口时同步为准确表述。

## 6. 保留限制与披露（接受，不称已验证）

- 仅设备验证**重命名成功→最近行标题同键刷新**（1 个会话、1 个成功路径）；`updatedAt/blank/running` 变化、项目改名 owner label、archived/pinned 翻转、快速连续重命名仅单测/静态；`session/rename` 错误/拒绝/回读失败/重试未设备注入（沿用 P1-04c 披露）；树分组未重测。
- **非 P1-05 完整**：仅 440vp 深色单栏；未做旋转/折叠/浅色/大字体/A-B 快切 20 次/草稿锚点/后台任务/多窗口/断线/拒绝访问；P1-03/04 其余、P2-04 完整未做；**P1-03d MF-1（0 项目入口）仍未修**；P1 三框/P2 六框 `[ ]`；仅切片、不计完成；原生实验预览、不默认 native；Web 未改。
- 旧/新 HAP 为两次安装的顺序对照（非同一进程 A/B）；pre-fix 旧 HAP 输入方式（ASCII 清空后输入 `R-L1-check`）与 final 中文输入注入不同，仅输入方式差异；旧 HAP 不在盘，pre-fix 绑定与 1 build/1 install/updateTime/Mission/旧 HAP hash 依赖作者 `hap-facts`/`build`/`device-facts` 记录（red 未操作设备）；无 raw RPC/mux 或 raw dump 入库；**唯一持久 Host 差异 `projectionsAsOfSeq` 3→5**。
- 作者限制（README §6 / acceptance §4Q.4）总体充分，接受；补 N-L2 的继承限制表述即可。

## 7. red-audit 文件清单（16；原样交 lead 纳入）

`review.md`、`unit-tests-red.txt`、`recent-focused-red.txt`、`logic-check.mjs`/`.txt`、`static-check.mjs`/`.txt`、`evidence-check.mjs`/`.txt`、`host-check.mjs`/`host-device-check.txt`、`hash-check.mjs`/`.txt`、`leak-audit.cjs`/`.json`/`.txt`。共 **16** 文件；作者 manifest **43** + red **16** = **期望收口 59 entries**（`manifest.txt` 自身不计入 rows，与作者口径同）。red 输出 `.txt` 已规范为 LF；作者 44 个文件 HEAD blob 与 worktree 逐字节一致、历史 52/65/44/55/59/48/66 与 P1-03e 56 全绿（`hash-check.txt`）。

**独立关键数字**：192/192（20 文件；recent 17/17，新 4）；feat 3 files +116/−1；docs 47 files +3273/−1；HAP `ce05d6e7…`/3,669,608 B/23:13:28.451；15 JPEG 全 1320×2232 互异且逐张目视；15 dump 时间/断言 26/26；host 24→24、changed 1 仅 `projectionsAsOfSeq` 3→5、title/updatedAt/blank/workspace 恢复；2 次写（seq 4/5）与 seq +2 互证；逻辑 30/30；静态 16/16；host 8/8；作者 manifest 43/43；作者 leak 0 高风险 + 1 既有 P0-06 baseline（red 终扫 pass=true，0 known/high-risk/new path/screenshot）；P1 三框/P2 六框 `[ ]`；P1-03d MF-1 未修；原生不默认 native、Web 未改。
