# P1-02 自适应壳 — 交付记录（lead 自测 + 首轮 MUST-01 修复；二轮红队复核：部分通过（有保留））

- **编号**：P1-02（`docs/native-workspace.md` §5，自适应壳）
- **首轮实现/证据提交**：feat `26f1ac30266e5b6404de2470f10176124f65ce51`（与 P1-01 同提交）；docs/evidence `06b4b48bbba1bc790156bc2b30f11e6d83f5ab4d`。
- **修复提交**：`3ce864e5a7224c707c82449a11d9fc7bed06dd83`（`fix(native): resolve P1-01 evidence and P1-02 sidebar overlap must-fix`；**P1-02-MUST-01**：侧栏中段+底部统一放入 `Scroll`，品牌区固定，消除 940×665vp 与「设置与关于」的重叠；`shell-layout.ts` 去除不可达回退分支、补 720/1024/1280 断言；`SettingsSheet` 外观 48vp 等 P1-01 一并修）；其后的 docs/审计提交见 `git log`。
- **最终 HAP（修复后）**：`sha256 596a7ace516727fbb0a4451f0822c798022a67e64f2153607a421c083e4054b9`；**2,725,156 B**；`2026-12-18 17:20:18.222 +08:00`；未签名 debug；见 `hap-facts.txt`、`build.txt`。
- **红队结论**：首轮 **部分通过（有保留）**；阻断项 OPEN-40（MUST-01 侧栏重叠）已在修复提交修并重拍/重 dump；**二轮仍为部分通过（有保留）**（`docs/native-acceptance.md` §4G.2；独立复算 42/42、unit 71/71、design 5/5、build HAP 未变、泄漏 0 命中）：**OPEN-40 已独立复核关闭**，OPEN-44/45 低项关闭，无新增阻断 must-fix；但 **OPEN-41（600–839/≥1200/右栏未设备实测）与 OPEN-42（输入区只读占位/无键盘避让）是 P1-02 字面要求的实质缺口**，lead 接受为永久披露例外、P1-05/P2-04 再补，**P1-02 不升级为通过**。workspace P1-02 保持 `[ ]`（P0 未收口；不默认 native）。
- **回退**：`git revert` 首轮 feat + 本轮 fix；P0 原有自检入口保留（从抽屉/侧栏「P0 自检入口」进入），P0 证据/历史提交不变。

## 1. 环境

- Host：隔离实例 `http://2.0.1.2:3092`（2.0.1.3 已失效，重新配对用 2.0.1.2；凭据不进证据）。
- 手机：`dsh_remote_api26`，1320×2232 px / density 480 → **440×744 vp**（单栏抽屉）。
- 宽折叠（临时验证实例，保留配置）：`dsh_p1_widefold`（Pura X Max；展开 2584×1828 px / density 440 → **940×665 vp**；折叠 1264×1848 px → **460×672 vp**）。本轮修复后重新启动、安装最终 HAP、重新配对状态保留（native / light）；**二轮复核期间运行中**（red 已只读确认 density 2.75 / EXPAND / 2584×1828），收尾后停止。
- 未下载 tablet/2-in-1 镜像；**没有 ≥1200vp 设备窗口**。
- **时序 INFO（red 二轮指出）**：设备 `updateTime`（手机 17:20:15.662 / 宽折叠 17:20:14.740）早于最终 HAP mtime（17:20:18.222）约 2.5s——同源增量重建 HAP 字节未变（sha `596a7ace…` / 2,725,156 B），设备安装的是同字节产物；不是“先安装后构建/装旧 HAP”。

## 2. 实现内容

| 文件 | 变更 |
|---|---|
| `app/entry/src/main/ets/core/design/shell-layout.ts`（新） | `<600` single/drawer（gutter 16，抽屉宽 min(max(260, round(w*0.82)), min(320,w-40))）；`600–839` overlay（gutter 20，抽屉 min(280,max(240,w-60))）；`840–1199` fixed sidebar（280，gutter 20，无右栏）；`≥1200` three-pane（左 280/右 340/正文 ≥580≥360）。**修复**：移除 w≥1200 内实际不可达的「收右栏/回退 overlay」分支与注释；`design.test.ts` 增加 720/1024/1280 断言。 |
| `app/entry/src/main/ets/workspace/NativeWorkspacePage.ets` | 自适应壳（旧 P0 自检视图仍可进入）：TopBar（左菜单、中标题+项目路径/authority、右刷新与设置；**未实现的新建/工具入口隐藏**）；左侧栏（品牌固定 + **整个侧栏内容（状态卡/工作台/P0 入口/设置/离开/脚注）在单个 `Scroll` 内滚动**，`scrollBar(Off)`、`layoutWeight(1)`；修复 940×665 重叠）；`ShellMain`（会话列表、历史详情+底部只读占位、链路自检）；`ShellRightRail`（≥1200 时显示，仅单测/代码，未设备显示）；`DrawerOverlay`（<840，scrim 点击关闭、`OPACITY` 过渡 + `animateTo`，减少动效 0ms）；`onAreaChange` 只更新 `shellWidth`，不重建 SDK/连接。会话卡片按 token 重排。 |
| `app/entry/src/main/ets/workspace/NativeBackController.ets`（新） | 由 `Index.onBackPress` 调用；`NativeWorkspacePage` 在 `aboutToAppear` 注册、`aboutToDisappear` 注销。 |
| `app/entry/src/main/ets/pages/Index.ets` | workspace 先交 native 控制器；返回 false 才落回既有离开确认。 |
| `app/entry/src/main/ets/core/design/theme.ts` | 壳使用 `TOUCH/SPACE/RADIUS/TYPE_*/SHELL/MOTION`（P1-01 同提交）。 |

### 2.1 导航与返回顺序（含 lead 对 OPEN-43 的决定）

- 顶栏左按钮（48vp，`accessibilityText`「打开或关闭导航」）；中间标题「会话 / 链路自检 / 当前会话标题(项目路径)」；右侧「刷新」「设置与关于」。
- 侧栏：品牌区（固定）、连接状态卡、工作台（会话/链路自检）、P0 自检入口（实时流 P0-05 / 会话运行 P0-06 / 恢复与注入自检 P0-07）、分隔线、设置与关于、离开工作台、只读脚注。**共 7 个导航项**。`NavRow` @Builder 直接读取 `screen`（避免 @Builder 值参数不刷新）；active 高亮随「会话 ↔ 链路自检」正确切换（经键盘 Enter 切到自检后回列表/再开抽屉验证；宽折叠截图见 05）。
- 返回顺序（最终 HAP 实测，`uitest uiInput keyEvent Back`）：
  - 抽屉打开（列表上）→ Back **只关闭抽屉**，仍列表（`ui/back-from-drawer-list.txt`）；
  - 历史详情 → Back **回会话列表**（`ui/back-from-history-list.txt`）；
  - 链路自检 → Back **回会话列表**（`ui/check-back-to-list.txt`）；
  - 会话列表且无覆盖层 → Back 到既有「离开 DSH？」确认（`ui/back-from-list-leave-dialog.txt`，含「继续使用」）；**实测点「继续使用」后回到列表**（`ui/after-continue-list.txt`）。
  - 三个 P0 自检 overlay（`showStream/showRun/showRecovery`）在 `handleNativeBack` 中最先关闭；**未单独用系统 Back 实测**（只验证了从侧栏点击「恢复与注入自检」进入 P0-07：`ui/widefold-recovery-click.txt`、`screenshots/09`）。
  - **P1-02-SPEC-01 决定（lead 接受并永久披露）**：`handleNativeBack` 顺序为 `showRecovery/showRun/showStream → drawerOpen 关闭 → history 回列表 → check 回列表 → false(Index 离开确认)`，即**覆盖栏（抽屉）优先于历史详情**；这与 `docs/native-workspace.md` §5 字面「详情 → 覆盖栏」相反。采用模态覆盖优先是**有意选择**，不改代码以迁就字面；组合路径已实测：**历史详情上打开抽屉 → Back 只关闭抽屉、仍留在历史详情**（`ui/combo-history-drawer-back.txt` 含「‹ 返回会话列表」与历史标题）。该偏差在 capability/workspace 注记与二轮 acceptance 永久披露；P1-05 再评估是否调整规范或代码。
  - 抽屉打开时页面内容 `.enabled(false)`；Tab 不落到遮罩后的会话卡片；但顶栏菜单/刷新/设置仍可聚焦（模态为内容区隔离，非整页焦点陷阱）。
- **首轮 OPEN-44 证据修**：`07` 与 `05` 同为 940vp 展开态、**字节相同**（同状态重截），不再宣称为独立截图；再展开状态的独立证据是 `ui/widefold-unfolded-940vp.txt`（Generated 时间戳更晚、独立捕获，内容除时间外一致）。`ui/widefold-open-940vp.txt` 与 `unfolded` 均显示「刷新于 17:20 · 77 ms」。

### 2.2 断点与实测窗口

| 断点 | 规则 | 设备/单测证据 | 实测 |
|---|---|---|---|
| `<600vp` 单栏抽屉 | single/drawer；gutter 16 | 手机 440×744vp；宽折叠折叠 460×672vp | **已实测**：`screenshots/01`（手机浅色）、`02`（手机深色抽屉）、`04`（手机深色）、`06`（折叠） |
| `600–839vp` 可覆盖双栏 | overlay；gutter 20；无固定栏 | 仅 `design.test.ts` 断点/宽度断言（600/720/839 等） | **未设备实测**（无对应可用窗口；`-rotation` 未改变窗口） |
| `840–1199vp` 左栏可固定 | fixed sidebar 280；无右栏 | 宽折叠展开 940×665vp | **已实测**：`screenshots/05`、`07`（左栏 280 + 正文约 658vp，正文滚动区左 773px≈281vp） |
| `≥1200vp` 三栏（左 280/右 340/正文 ≥580） | `three-pane`；无动态收右栏（`≥1200` 起恒成立） | 仅 `design.test.ts`（1200/1280/1600）；`ShellRightRail` 代码存在 | **未设备实测**；右栏未在任何实际窗口显示 |

实测尺寸换算：手机 1320px/3=440vp；宽折叠展开 2584px/2.75=939.6≈940vp、折叠 1264px/2.75≈460vp（density 440 即 2.75×）。**修复后 940×665 侧栏**：`sidebar-overlap-check.cjs` 独立扫描 dump（仅侧栏 x<770 的 7 Button / 15 Text）：**按钮/按钮与文本/文本相交 0 对**；「恢复与注入自检」按钮 top 1416→bottom 1548，「设置与关于」top 1594→bottom 1726，**垂直间隔 46px（≈16.7vp）**；「离开工作台」top 1743。`ui/widefold-overlap-check.txt`。侧栏 Scroll 视口 421→1752（高 1331px），「设置与关于」在初始视口内可见；「离开工作台」与脚注在初始视口下，可滚动/Tab 到达（已知/披露，不再称“全部可见”）。
- **OPEN-41 决定（lead 接受为永久披露例外）**：`600–839vp` overlay、`≥1200vp` 三栏与 `ShellRightRail` 仅单测，**未设备验收**；无 tablet 镜像、本机旋转无效。P1-02 不宣称三档全实测；后续 P1-05 补测（或保留为长期未测，由二轮 acceptance 记录）。**OPEN-42 决定**：底部输入区仅只读占位，发送/键盘避让归 P2-04；P1-02 不宣称输入/键盘避让已实现。
- **修复后点击可达**：宽折叠 940 展开态 `Emulator -click 56` 点「恢复与注入自检」→ 打开「恢复与故障注入自检（P0-07）」（`ui/widefold-recovery-click.txt`、`screenshots/09`）；按 Back 返回列表（`ui/widefold-back-list.txt`）。

### 2.3 切换窗口不重建连接

- 宽折叠实例在同一已配对 SDK/连接的原生会话列表上执行 `-foldedState close` → `460vp` 单栏，再 `-foldedState open` → `940vp` 固定左栏；`onAreaChange` 只改 `shellWidth`，不调用 `runProbe`/不重建 SDK。
- **修复后实测**：展开前、折叠后、再展开后，列表页「刷新于 **12-18 17:20 · 77 ms**」完全一致，22 个会话仍为同一批（`ui/widefold-open-940vp.txt`、`ui/widefold-folded-460vp.txt`、`ui/widefold-unfolded-940vp.txt`；截图 05/06/07）。未发生重新拉取/重建连接，只有布局切换。
- 说明（非 bug）：从历史返回列表会重新拉 `list`（`backToList()` → `loadSessions()`）；那不是窗口切换。窗口折叠/展开保持 fetch 时间戳不变。

### 2.4 消息区与输入区（诚实占位）

- 会话历史仍为 P0-04 的只读 `session/events` 数据（`HistoryScreen` 逻辑保留，置于新壳内、滚动区 + 底部输入条）。中文历史正文 14fp / 「加载更早消息」44vp 为 P0 遗留（未在 P1-02 重排）。
- 底部为**只读占位条**（锁图标 +「只读预览：原生发送与停止将在 P2 接入」），**不是可编辑输入框**；原生发送/停止/键盘避让属于 P2-04，本编号未实现，未测软键盘避让。`screenshots/03-phone-440vp-history-light.jpeg`。
- 会话列表卡片：标题、状态（空对话/冷会话/运行中）、`%TEMP%…` 路径、更新时间、session 短 ID；保留加载/错误/空态逻辑。

## 3. 测试与验证（最终修复后）

| 项 | 命令/操作 | 结果 |
|---|---|---|
| 全量单测 | `node --test tests/unit/*.test.ts` | 71 pass / 0 fail；`unit-tests.txt` |
| 断点单测 | `design.test.ts` | 5 pass；含 0/360/440/599/600/720/839/840/1024/1199/1200/1280/1600 边界与抽屉/侧栏宽度；`../P1-01/design-tests.txt` |
| 构建 | `Invoke-HarmonyBuild.ps1` | SUCCESS；HAP 2,725,156 B / 17:20:18.222 / `596a7ace…`；`build.txt`、`hap-facts.txt` |
| 手机 440vp | 最终 HAP：列表 → 抽屉 → 历史 → Back | 单栏列表、抽屉、历史只读+底部占位、Back 顺序正确；截图 01–04、08；ui dumps |
| 宽折叠 940vp | 重启 `dsh_p1_widefold` → 安装最终 HAP → 展开列表 | 固定左栏 280vp；侧栏滚动无重叠；点击恢复入口成功；`screenshots/05`、`09`；`ui/widefold-*` |
| 折叠 460vp ↔ 展开 940vp | `-foldedState close/open`（同一会话） | 布局切换、「刷新于 17:20 · 77 ms」保持不变；`ui/widefold-*.txt`、截图 05/06/07 |
| 键盘焦点/激活 | Tab 2049 / Enter 2054（Scroll 恢复后） | 冷启动 Tab→菜单；Enter 开抽屉；5 Tab→「链路自检」焦点环；Enter→链路自检；焦点图见 `../P1-01/screenshots/06-keyboard-focus-topbar.jpeg`、`07-keyboard-focus-drawer-check-item.jpeg`、`08-keyboard-enter-opens-drawer.jpeg`；本目录 `screenshots/08-phone-440vp-drawer-focus-after-scroll.jpeg` 是恢复 Scroll 后抽屉焦点环（实时流自检）；dump：`ui/keyboard-enter-check.txt`（= P1-01 `ui/keyboard-enter-activates-check.txt`） |
| Back | 见 §2.1 | 抽屉、历史、自检→列表、列表→离开确认、继续使用后回列表、历史+抽屉组合 全部实测 |
| 侧栏几何自检 | `node artifacts/native/P1-02/sidebar-overlap-check.cjs ui/widefold-open-940vp.txt ui/widefold-unfolded-940vp.txt` | 0 相交；recovery→settings 46px；exit 0；`ui/widefold-overlap-check.txt` |

## 4. 限制与未证（必须保留）

1. **≥1200vp 三栏与 600–839vp overlay 未在设备/模拟器实测**：只有断点单测；`ShellRightRail` 从未在实际屏宽显示，右栏内容/对齐未视觉验收；无 ≥1200vp 可用镜像（tablet/2-in-1 未下载）。Lead 接受为 P1-02 永久披露例外，P1-05 再补。
2. **输入区是只读占位**，不是输入框；发送与键盘避让属 P2-04，未实现未测历史。Lead 接受为披露例外，不将 P1-02 宣称完整通过。
3. 顶部**新建与工具入口未做，按规范隐藏**；刷新/设置保留。项目树/搜索/长按/分页/未读/待处理等属 P1-03/P1-04，未实现。
4. **侧栏为整栏滚动**（品牌固定）：940×665vp 下初始可见到「设置与关于」；「离开工作台」与脚注在首屏下，需滚动/Tab；手机 440×744vp 抽屉全部可见。极矮窗口/系统大字体可能更早裁切，未测；P1-05 需补。
5. 旋转/横屏未测：本机 `Emulator -rotation` 未改变窗口（仍 1320×2232）；用宽折叠验证了宽度变化，但未验证真实横竖屏切换。
6. 系统大字体/应用大字体、读屏朗读未测；P0 旧自检页仍为旧样式、仅入口保留并验证恢复入口点击；三个 P0 overlay 的系统 Back 仅代码路径、未实测。
7. 单 Host/单模型/单用户夹具；两模拟器均未签名 debug HAP；宽折叠模拟器凭据独立保存在该实例。
8. **返回顺序**：覆盖栏优先于历史详情，与规范字面相反（lead 接受并永久披露，§2.1）；P1-05 再评估规范对齐。
9. P0 状态不变：P0 未收口、原生不默认；P1 仍实验预览。P1-02 在 workspace 保持 `[ ]`。
10. 首轮 OPEN-45 的初值偏差披露（同样适用于新壳设置）：减少动效 Toggle 平台视觉 36×20vp、设置行非整行 48vp 点击区（仅 Toggle 可点）；P0 历史正文 14fp/加载更早 44vp 未重排。冷启动后 Toggle 开由 05 截图视觉 + 05b + 时间链证明（dump 无 checked 字段）；`combo` 与 `after-continue` 为后态 dump（无点击 trace）——red 二轮已作为低证据形式注记，不阻断。

## 5. 证据索引（均来自最终修复 HAP，另有说明除外）

- `hap-facts.txt`、`build.txt`、`unit-tests.txt`、`sidebar-overlap-check.cjs`
- `screenshots/01-phone-440vp-single-light.jpeg` — 手机单栏 + 新顶栏/卡片（浅色）
- `screenshots/02-phone-440vp-drawer-dark.jpeg` — 手机抽屉（最终 HAP，深色；品牌/状态/7 项/P0 入口/设置/离开）
- `screenshots/03-phone-440vp-history-light.jpeg` — 历史详情 + 底部只读占位输入条（最终 HAP，浅色）
- `screenshots/04-phone-440vp-single-dark.jpeg` — 深色单栏
- `screenshots/05-widefold-940vp-fixed-sidebar.jpeg` — 940vp 固定左栏（280vp）；**修复后无重叠**（侧栏可见到「设置与关于」）
- `screenshots/06-widefold-460vp-single-drawer.jpeg` — 折叠 460vp 单栏
- `screenshots/07-widefold-940vp-unfolded-same-fetch.jpeg` — 再展开 940vp；**与 05 同字节（同状态重截）**，独立证据见 `ui/widefold-unfolded-940vp.txt`
- `screenshots/08-phone-440vp-drawer-focus-after-scroll.jpeg` — Scroll 恢复后抽屉内 Tab 焦点环（实时流自检）
- `screenshots/09-widefold-940vp-recovery-reachable.jpeg` — 宽折叠点击「恢复与注入自检」后打开 P0-07（修复可达性）
- `ui/phone-list.txt` — 手机最终列表布局 dump
- `ui/back-from-drawer-list.txt`、`ui/back-from-history-list.txt`、`ui/back-from-list-leave-dialog.txt`、`ui/after-continue-list.txt`、`ui/check-back-to-list.txt` — 返回/继续使用 dump
- `ui/combo-history-drawer-back.txt` — 历史页开抽屉→Back 只关抽屉（仍历史）；SPEC-01 组合证据
- `ui/keyboard-enter-check.txt` — 键盘激活「链路自检」后 dump
- `ui/widefold-open-940vp.txt`、`ui/widefold-folded-460vp.txt`、`ui/widefold-unfolded-940vp.txt` — 宽度切换前后同 fetch 时间戳（17:20·77ms）/固定栏像素
- `ui/widefold-recovery-click.txt`、`ui/widefold-back-list.txt` — 宽折叠恢复入口点击与返回
- `ui/widefold-overlap-check.txt` — 侧栏无相交自检输出（0 对；46px gap）
- `manifest.txt` — 文件 SHA256 清单

脱敏：未含 owner URL/Cookie/配对码/用户主目录完整路径；会话 ID、`%TEMP%\dsh-p0-test\...` 为隔离夹具路径（同 P0 先例）。截图中的 `2.0.1.2:3092` 为局域网 Host 地址（非凭据）。

## 6. 回退与下一编号

- 回退：`git revert` 首轮 feat `26f1ac3` + 本轮 fix；旧 P0-07 基线 `4fde509`；原生仍可在设置切回官方 Web（P0 既有入口）。P1 不改变默认模式。
- 下一编号：**P1-03 项目树**（尚未开始）；之后 P1-04 会话列表、P1-05 状态与回归（补 ≥1200vp/600–839 overlay/大字体/真实横屏/键盘；并评估 SPEC-01 返回顺序与 Toggle 整行点击）。
