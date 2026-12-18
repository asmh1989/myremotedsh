# P1-03g（P1-03/P1-05 只读切片）：连接详情与设置入口 + Host 项目基线只读状态

> **状态：作者自测完成（2026-12-18 23:31 +08）；待 red 独立复核；不计 P1-03/04/05 或 P1-05 完整；原生实验预览、不默认 native；P1 三框/P2 六框 `[ ]`。**

## 1. 范围

- 在 P1-03f/04f 之后新增**只读连接详情**弹出层：从侧栏连接卡（`connection-detail-open`）或固定布局右栏（`connection-detail-rail-open`）打开；展示已脱敏的 Host 地址/Authority、连接阶段、连接代次、会话列表加载/刷新时间与版本、Host 项目基线状态与计数（Host 项目/Host 置顶/已归档/树版本）。
- 弹出层内提供「刷新会话列表（只读）」与「设置与关于」：刷新**复用既有 `loadSessions()` 的只读 `session/list`**；设置仅关闭弹出层并调用既有 `onOpenSettings()`，不改变任何模式/外观。无新端点、无写 RPC、无自动重试。
- 这是 **P1-03 项目树/连接详情/设置** 与 **P1-05 状态展示**的一小片：**不是 P1-03 或 P1-05 完整交付**；P1-03d MF-1（0 Host 项目时 `新项目` 禁用）**仍未修**；项目/会话手动排序、待处理/未读、删除确认、Composer、完整 P1-05 回归仍未做。

## 2. 实现

- 新纯函数模块 `app/entry/src/main/ets/core/connection/connection-detail.ts`（+171）：`buildConnectionDetail(input)`、`sanitizeOriginForDisplay(raw)`、`formatConnectionClock(ms)` 及 `ConnectionDetailInput/View` 类型。全部输入来自页面当前内存状态；不访问网络、不读凭据存储、不格式化任何 secret。
  - origin/authority 仅显示 scheme+host+path（无 scheme 的值也会去掉 `user:pass@`、query、fragment），避免把误入 URL 的 token/配对码回显到详情。
  - 状态映射：`ready→已连通`；`probing→正在校验…`；`unauthorized→需要重新配对`；`forbidden→访问被拒绝`；`network-error→网络不可达`；`server-error→服务暂时不可用`；`protocol-error→协议异常`；`idle→尚未校验`；其余为 `链路异常`。非 `ready` 或列表加载中时刷新按钮禁用。
  - 列表标签：未加载/正在刷新/上次刷新失败/已加载 N 条；刷新详情含 `MM-DD HH:mm · elapsed ms · 列表版本 #N`；`listError` 只驱动“上次刷新失败”和页内提示，不直接回显原始错误文本。
  - 项目标签：`wsFollowState=ready/connecting/error/off` 分别显示 Host 项目基线已就绪/正在读取…/读取失败（本机降级显示）/未启用；并显示 Host 项目数、Host 置顶数、已归档数、树版本；`ready` 且 0 项目时提示“当前没有 Host 项目；项目树按本机 cwd 降级显示”。
- `app/entry/src/main/ets/workspace/NativeWorkspacePage.ets`（+290）：新增 `connectionDetailOpen` 状态、`connectionDetail()`、`openConnectionDetail()`（先关抽屉）、`closeConnectionDetail()`、`refreshFromConnectionDetail()`（仅当可刷新时 `loadSessions()`）、`openSettingsFromConnectionDetail()`（关层/关抽屉 → 既有 `onOpenSettings()`）；`ConnectionDetailRow`/`ConnectionDetailOverlay` 两个 `@Builder`；侧栏连接卡新增 48vp 高「连接详情」按钮及辅助文案，右栏连接块新增入口；根 Stack 最后条件渲染 `ConnectionDetailOverlay`。
- 入口/控件 id：`connection-detail-open`（侧栏）、`connection-detail-rail-open`（右栏）、`connection-detail-close`、`connection-detail-origin`、`connection-detail-authority`、`connection-detail-status`、`connection-detail-status-detail`、`connection-detail-list`、`connection-detail-list-detail`、`connection-detail-list-error`、`connection-detail-project`、`connection-detail-project-detail`、`connection-detail-project-note`、`connection-detail-footnote`、`connection-detail-refresh`、`connection-detail-settings`。
- 单测 `tests/unit/connection-detail.test.ts`（+146，8 项）。
- feat：`a47a875f714be035139d12318fe22aafabd78dd0`（`feat(native): add read-only host connection details sheet`，2026-12-18 23:30:53 +08；**3 files +607**：171 + 290 + 146）。该 feat 在证据撰写前对测试夹具做了一次仅测试文本的 amend（把看似 token 的字面量改为 `SECRET_MARKER`；代码/HAP/设备未变），因此最终 feat SHA 为 `a47a875`；构建发生于 amend 前但应用代码逐字节相同（仅测试文件变化），随后重跑 200/200 单测并重写 `unit-tests.txt`。

## 3. 单测

- `node --test tests/unit/*.test.ts` → **tests 200 / pass 200 / fail 0**；21 个测试文件（P1-03f 192/20 + 本切片 8 项/1 文件，`connection-detail.test.ts` 8/8）。完整日志 `%TEMP%\p103g-unit.log`（未入库）；摘要见 `unit-tests.txt`。
- 覆盖：origin 去 userinfo/query/fragment；ready 状态标签/计数/刷新时间/版本/canRefresh；loading/error 状态与刷新禁用/恢复、不直接回显错误；8 个非 ready 阶段标签与刷新禁用；`wsFollowState` 四态与 0 项目提示；未加载/时间戳 0；凭据类 marker 不回显；输入不变、返回稳定纯数据。
- **未覆盖/未实测**：`loadSessions()` 的既有加载路径本身未新增单测（P1-03e/03f 已测其纯函数）；设备未注入 loading/error/非 ready 阶段的丝滑过渡；`onOpenSettings()` 的父子回调仅既有设置路径，设备已验证打开设置；未测辅助文字在所有字号/主题下的布局。

## 4. 构建 / HAP / 设备实测

- 基线 HEAD `ccbd7cd5aa6ac1deb8dc4472aa6ab56562477134`（P1-03f final record）；feat `a47a875f714be035139d12318fe22aafabd78dd0`。
- **1 次构建 / 1 次安装**（本切片）：`BUILD SUCCESSFUL in 10 s 933 ms`；33 tasks：17 executed / 16 up-to-date；warning 仅既有集（PairingApi 34/35；MarkdownView 128/148；ConversationView 301；NativeWorkspacePage 617/626，较 P1-03f 的 612/621 平移 +5，源于新增 import/state；Index 94/184；No signingConfig）；无 ERROR/FAILED。
- 新 P1-03g build1 HAP：`86060794272f05aa6e1c44bc40bdd4dcc4903b497962f0b3e60da3b4f335c6c8` / **3,720,163 B** / mtime **23:28:21.133 +08**；`hdc -t 127.0.0.1:5555 install -r` 成功（一次）；`bm dump` updateTime `1797607706216` = **23:28:26.216 +08**；installTime `1797582584917`（16:29:44.917）与 firstInstallTime `1797501348643` 未变；冷启动（force-stop + start）后 Mission **#183**，`aa dump -l` 为 state #FOREGROUND / app state #FOREGROUND。
- 设备：`dsh_remote_api26`（127.0.0.1:5555），HarmonyOS 7.0.0 / API 26，1320×2232 px / 440×744 vp，深色单栏；CUA 不可用，用 hdc `uitest`/`snapshot_display`。Host `http://2.0.1.2:3092`（既有 profile；未停/未重启/未重装）。
- **8 JPEG + 8 可读 dump**（`final-01..08` / `ui-final-01..08`，23:28:35–23:29:16 +08；全 1320×2232、sha256 8/8 互异；raw XML 不入库）；全部产自新 HAP 安装后；P1-03f 旧 HAP `ce05d6e7…` 仅在 23:28:01 作为基线观察（最近 10/24，刷新 23:14；未保留其截图于本目录），**不是旧/新 A/B**。
- 流程（详见 `ui-evidence-summary.txt` / `device-facts.txt`）：
  1. `final-01` 23:28:35 冷启动默认项目树：24 会话 / Host 项目 2 / 未分组 18；主刷新 `12-18 23:28 · 39 ms`。
  2. `final-02` 23:28:37 点顶栏菜单（84,201）→ 抽屉：原生链路已连通 / 2.0.1.2:3092 / 新 `连接详情` 按钮（`connection-detail-open`，bounds [72,667][282,811]，48vp 高）。
  3. `final-03` 23:28:42 点连接详情（177,739）→ 抽屉关闭 + 底部弹层：Host 地址 `http://2.0.1.2:3092`；Authority `2.0.1.2:3092`；连接状态 `已连通`；`只读链路可用 · 连接代次 #1`；`会话：已加载 24 条`；`刷新于 12-18 23:28 · 39 ms · 列表版本 #1`；`Host 项目基线已就绪`；`Host 项目 2 个 · Host 置顶 0 个 · 已归档 0 个 · 树版本 #2`；只读 footnote；刷新/设置按钮 enabled。
  4. `final-04` 23:28:47 点「刷新会话列表（只读）」（480,2013）→ 仍停留在弹层；仅既有只读 `session/list` 完成：主刷新 `12-18 23:28 · 40 ms`；弹层 `会话：已加载 24 条`；`刷新于 12-18 23:28 · 40 ms · 列表版本 #2`；项目块保持 Host 项目 2 / Host 置顶 0 / 已归档 0 / 树版本 #2；无错误提示。
  5. `final-05` 23:28:52 点「设置与关于」（1101,2013）→ 连接弹层关闭，既有设置弹层打开：设置与关于 / 工作台模式 原生工作台（实验预览 · 数据链路自检） / 外观 / 减少动效；**未切换任何设置**。
  6. `final-06` 23:28:58 点设置关闭（1194,432）→ 回到项目树（24 / Host 2 / 未分组 18；主刷新为 `12-18 23:28 · 40 ms`，与刷新后的耗时一致）；无连接弹层/抽屉。
  7. `final-07` 23:29:02 重开抽屉 → 连接详情 → 弹层仍显示页面内已更新状态：连接代次 #1；`会话：已加载 24 条`；`刷新于 12-18 23:28 · 40 ms · 列表版本 #2`；Host 项目 2 / 置顶 0 / 已归档 0 / 树版本 #2。仅重开弹层没有重置数据，也没有额外请求（列表版本未再增长）。
  8. `final-08` 23:29:16 点关闭（1190,949）→ 干净项目树（24 / Host 2 / 未分组 18），无弹层/遮罩/抽屉残留；主刷新 `12-18 23:28 · 40 ms`；Mission #183 FOREGROUND。

## 5. Host / 只读确认 / 写台账

- 本切片**无写 RPC**。作者在安装前（23:28:03.503 +08，旧 HAP 基线）与关闭弹层后（23:29:19.110 +08）分别做只读快照：24→24 会话；sessions 全等；workspace baseline 全等；added 0 / removed 0 / changed 0；archived `[]`、pinned `[]`。见 `host-before.json`、`host-after.json`、`host-diff.cjs/.json/.txt`。
- 唯一的 RPC 是既有只读 `session/list` 刷新：`listVersion #1 → #2`（弹层与主刷新均显示 `40 ms`）；弹层重开显示 `#2` 未再增长。没有 `session/rename`、`session/archive`、`workspace/*` 或任何其他写调用；没有自动重试/循环；没有 Host 启停/重启/重装。
- 只读 helper 配对可能刷新既有 `.credentials.yaml`（既有披露，不在 repo）；host 快照已由既有 helper 脱敏（fixture cwd 用 `%TEMP%`，origin 为公开局域网地址，无 cookie/token/配对码/deviceId）。
- **限制**：没有 raw RPC/mux 帧或 host 传输日志；“无写”由 host 前后快照 + 代码路径 + `listVersion`/时间证据支撑，无法证明被拒/不可见的网络请求为零；`session/list` 刷新由用户点按触发一次，未测快速连点/并发。

## 6. 未验证 / 保留限制

- **非 P1-03 / P1-05 完整**：只验证 440vp 深色单栏、1 个 Host/24 会话/2 项目；未做旋转/折叠/浅色/大字体/系统字号/软键盘/A-B 20 次快切/多窗口/后台恢复/草稿锚点等 P1-05 回归；无性能/内存/长列表测时。
- 未设备注入连接异常阶段（`unauthorized/forbidden/network-error/server-error/protocol-error`）、列表 `listError`/慢加载、`wsFollowState=connecting/error/off`、0 Host 项目提示、0 会话、归档/置顶非零计数；这些仅由纯函数单测/静态覆盖（`connection-detail.test.ts`），非设备实测。
- 右栏入口 `connection-detail-rail-open` 仅在固定宽屏布局（`shellLayout().showRightRail`）出现；本切片 440vp 下**未设备实测**；遮罩点击关闭、设置关闭后回到主界面、关闭按钮均已分别实现，其中设置关闭→主界面由 `final-06` 覆盖；遮罩点击关闭（scrim）仅静态路径，未设备点按。
- 设置弹层仅验证**打开**，未切模式/外观/减少动效；切回 Web 未在本切片复测；不默认 native、Web 未改。
- P1-03d **MF-1 仍未修**（0 Host 项目时 `新项目` 禁用；本切片只显示 0 项目提示，不改变创建入口）；P1-03d/P1-04 手动排序、删除/归档确认、待处理/未读、删除确认、Composer 等仍未做；P1-03/04/05 三框、P2 六框仍 `[ ]`。
- `NativeWorkspacePage.ets` 的预存 ArkTS warning（617/626）仅因新增 import/state 行号平移；未新增/消除既有 warning；未做 full build（仅 assembleHap debug）。
- 构建发生于 feat 的测试夹具 amend 前；应用代码（helper/page）未变，HAP `86060794…` 与最终 feat 的 app 代码对应；测试文件在 amend 后重跑 200/200。旧 HAP 仅基线观察，非 A/B；本切片未再次验证 P1-03f 重命名修复路径（沿用上一切片）。

## 7. red 独立复核

- **待做**：尚未派发/回填；red 独立复核（只读）后在此写结论与数字；lead 收口/终稿另记。

## 8. 证据清单与 manifest

- 作者文件（本 README 写入后、manifest 生成前）：8 JPEG + 8 dump + `host-before.json`/`host-after.json`/`host-diff.cjs`/`host-diff.json`/`host-diff.txt` + `build.txt`/`hap-facts.txt`/`device-facts.txt`/`unit-tests.txt`/`ui-evidence-summary.txt` + `README.md` + `leak-scan.cjs`/`leak-scan.txt` = **29 个证据文件**；`manifest.txt` 另计（自身不计入 rows）。**作者 rows = 29**（待 red 复核后生成/刷新 manifest；red 文件另列，不改 red 字节）。
- 8 JPEG 全 1320×2232、8/8 sha256 互异；无 PNG；raw `uitest` XML 与 `%TEMP%` 构建/单测原始日志未入库。
- 泄漏扫描 `leak-scan.cjs`（作者范围：P1-03g 文本证据 + 变更 docs/sources/tests，不含 red-audit/acceptance/manifest）：**0 高风险 + 1 既有 P0-06 baseline**（`docs/native-capabilities.md` 的 P0-06 披露行，非本切片引入）；8 张 JPEG 未做文本扫描，作者已逐张目视（无真实路径/凭据/完整 deviceId）；host 快照已脱敏。red 应对全 repo（含 acceptance）独立复扫。
- `docs/native-acceptance.md` 不在作者 leak-scan 范围（含既有 P0 baseline 文本）；red 终扫应包含它。

## 9. 提交链

- 基线：`ccbd7cd5aa6ac1deb8dc4472aa6ab56562477134`（P1-03f final record；worktree clean）。
- feat：`a47a875f714be035139d12318fe22aafabd78dd0`（`feat(native): add read-only host connection details sheet`，2026-12-18 23:30:53 +08；3 files +607；含 8 项新单测与夹具 marker 调整）。
- docs/evidence：本提交（待写实际 SHA；包含 `artifacts/native/P1-03g/` 作者证据 + docs 三份；red 独立复核与 lead 收口随后）。
- red 独立复核：待做。
- lead 收口 / 终稿：待做（最终 HEAD 以 git log 为准；不写自身 SHA）。

## 10. 复现 / 验证命令

```powershell
node --test tests/unit/*.test.ts
node artifacts/native/P1-03g/host-diff.cjs
node artifacts/native/P1-03g/leak-scan.cjs
node <temp manifest verifier>
```

- 设备采集：`%TEMP%\p103e-capture.ps1 -Name <name>`（截图 + `uitest dumpLayout`）；本切片 raw 在 `%TEMP%\p103e-r0*-p103g-*.jpeg/.xml`，最终只提交 `final-*`/`ui-final-*`。
- Host 快照：`node %TEMP%\p103d-host-capture.mjs <out>`（只读、已脱敏）；`host-diff.cjs` 仅读同目录 before/after，不联网。
- 未修改 P1-03f/03e/03d 等历史证据目录或 red-audit 字节；P1-03f 终稿链保持 `9d0fcff→826105d→f267118→ff6faf5→ccbd7cd`。

