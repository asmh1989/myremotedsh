# P1-02 自适应壳 — 交付记录（lead 自测；待红队复核）

- **编号**：P1-02（`docs/native-workspace.md` §5，自适应壳）
- **实现提交**：`26f1ac30266e5b6404de2470f10176124f65ce51`（与 P1-01 同提交；`feat(native): P1-01 theme tokens and P1-02 adaptive shell`）
- **最终 HAP**：`sha256 710e4edaca630201a023c2cbaf0431f26e78e105ff0879b929bc1174d7d219e8`；2,726,234 B；`2026-12-18 16:52:33 +08:00`；未签名 debug；见 `hap-facts.txt`、`build.txt`。
- **复核状态**：lead 自测完成；红队复核见 `docs/native-acceptance.md`。workspace P1-02 保持 `[ ]`（P0 未收口；不默认 native）。
- **回退**：`git revert 26f1ac3`；P0 原有自检入口保留（从抽屉「P0 自检入口」进入），旧证据/历史提交不变。

## 1. 环境

- Host：隔离实例 `http://2.0.1.2:3092`（2.0.1.3 已失效，重新配对用 2.0.1.2；凭据不进证据）。
- 手机：`dsh_remote_api26`，1320×2232 px / density 480 → **440×744 vp**（单栏抽屉）。
- 宽折叠（临时验证实例，已停止、保留配置）：`dsh_p1_widefold`（Pura X Max；展开 2584×1828 px / density 440 → **940×665 vp**；折叠 1264×1848 px → **460×672 vp**）。其配对批准、`workspaceMode=native` 切换均在本次完成，凭据只留在该模拟器。
- 未下载 tablet/2-in-1 镜像；**没有 ≥1200vp 设备窗口**。

## 2. 实现内容

| 文件 | 变更 |
|---|---|
| `app/entry/src/main/ets/core/design/shell-layout.ts`（新） | `<600` single/drawer（gutter 16，抽屉宽 min(max(260, round(w*0.82)), min(320,w-40))）；`600–839` overlay（gutter 20，抽屉 min(280,max(240,w-60))）；`840–1199` fixed sidebar（280，gutter 20，无右栏）；`≥1200` three-pane 若正文仍 ≥360 给右栏 340，否则先收右栏/回退 overlay；`hasFixedSidebar`/`canOpenDrawer`。 |
| `app/entry/src/main/ets/workspace/NativeWorkspacePage.ets` | 重写 `build()` 为自适应壳（旧 P0 自检视图仍可进入）：自绘 TopBar（左菜单、中标题+项目路径/authority、右刷新与设置；**未实现的新建/工具入口隐藏**）；左侧栏（品牌、连接状态、工作台导航「会话/链路自检」、P0 自检入口、设置、离开）；`ShellMain`（会话列表、历史详情+底部只读占位输入条、链路自检）；`ShellRightRail`（≥1200 时显示会话详情/计数/连接信息）；`DrawerOverlay`（<840，scrim 点击关闭、`TransitionEffect.OPACITY` + `animateTo`，减少动效时 0ms）；`onAreaChange` 只更新 `shellWidth`，不重建 SDK/连接。会话卡片按设计 token 重排（标题/状态/路径/时间/短 ID）。 |
| `app/entry/src/main/ets/workspace/NativeBackController.ets`（新） | 由 `Index.onBackPress` 调用的有序返回控制器：`NativeWorkspacePage` 在 `aboutToAppear` 注册，`aboutToDisappear` 注销。 |
| `app/entry/src/main/ets/pages/Index.ets` | `onBackPress` 在 workspace 先交 native 控制器；返回 false 才落回既有离开确认。 |
| `app/entry/src/main/ets/core/design/theme.ts` | 壳使用 `TOUCH/SPACE/RADIUS/TYPE_*/SHELL/MOTION`（P1-01 同提交）。 |

### 2.1 导航与返回顺序

- 顶栏左按钮（48vp，`accessibilityText`「打开或关闭导航」）打开/关闭抽屉；中间标题为「会话 / 链路自检 / 当前会话标题(项目路径)」；右侧「刷新」「设置与关于」。
- 抽屉：品牌区、连接状态卡（圆点+「原生链路已连通」+ authority+只读）、「会话」「链路自检」、P0 自检入口（实时流 P0-05 / 会话运行 P0-06 / 恢复与注入 P0-07）、设置、离开。侧栏项用 `NavRow` @Builder 直接读取 `screen`（避免 @Builder 值参数不刷新的已知坑）；实测 active 高亮随「会话 ↔ 链路自检」正确切换。
- 返回顺序（设备实测，`uitest uiInput keyEvent Back`）：
  - 系统输入法/弹层：设置 Sheet 由 Index 先处理；本壳无已接通的输入法（底部占位不可编辑）。
  - 抽屉打开 → Back **只关闭抽屉**（`ui/back-from-drawer-list.txt` 仍为会话列表，无离开弹窗）；
  - 历史详情 → Back **回会话列表**（`ui/back-from-history-list.txt`）；
  - 链路自检 → Back **回会话列表**（最终键盘/Enter 进入自检后按 Back 验证；`ui/check-back-to-list.txt`）；
  - 会话列表且无覆盖层 → Back 落到既有「离开 DSH？」确认（`ui/back-from-list-leave-dialog.txt`，含「继续使用」按钮；随后点「继续使用」留在工作台）。
  - 三个 P0 自检 overlay（`showStream/showRun/showRecovery`）在 `handleNativeBack` 中最先关闭；**未单独用系统 Back 实测**（只测了从抽屉入口打开/链路自检）。
- 抽屉模态时页面内容 `.enabled(false)`；Tab 不会聚焦遮罩后的会话卡片（见 P1-01 README §2.3 与 `screenshots/` 焦点图）。

### 2.2 断点与实测窗口

| 断点 | 规则 | 设备/单测证据 | 实测 |
|---|---|---|---|
| `<600vp` 单栏抽屉 | single/drawer；gutter 16 | 手机 440×744vp；宽折叠折叠 460×672vp | **已实测**：`screenshots/01`（手机浅色）、`02`（抽屉）、`04`（深色）、`06`（折叠） |
| `600–839vp` 可覆盖双栏 | overlay；gutter 20；无固定栏 | 仅 `design.test.ts` 断点/宽度断言（如 600/720/839） | **未设备实测**（无对应可用窗口；`-rotation` 未改变窗口） |
| `840–1199vp` 左栏可固定 | fixed sidebar 280；无右栏 | 宽折叠展开 940×665vp | **已实测**：`screenshots/05`、`07`（左栏 280 + 正文约 658vp，item 左 773px≈281vp） |
| `≥1200vp` 三栏（左 280/右 340/正文 ≥360） | `three-pane`；不足先收右栏再回退 | 仅 `design.test.ts`（1200/1600、窄化回退）；`ShellRightRail` 代码存在 | **未设备实测**；右栏未在任何实际窗口显示 |

实测尺寸换算：手机 1320px/3=440vp；宽折叠展开 2584px/2.75=939.6≈940vp、折叠 1264px/2.75=459.6≈460vp（`density 440` 即 2.75×）。展开时侧栏宽 770px÷2.75=280vp，正文起始 773px≈281vp；折叠时正文宽 1264px、gutter 44px=16vp。断点对象 `mode/sidebar/showRightRail/sidebarWidth/contentWidth` 由 `tests/unit/design.test.ts` 全断言。

### 2.3 切换窗口不重建连接

- 宽折叠实例在原生会话列表（同一个已配对 SDK/连接）时执行 `-foldedState close` → `460vp` 单栏，再 `-foldedState open` → `940vp` 固定左栏；`onAreaChange` 只改 `shellWidth`，不调用 `runProbe`/不重建 SDK。
- **实测**：展开前、折叠后、再展开后列表页「刷新于 **12-18 16:52 · 22 ms**」完全一致，22 个会话仍为同一批（`ui/widefold-open-940vp.txt`、`ui/widefold-folded-460vp.txt`、`ui/widefold-unfolded-940vp.txt`；截图 05/06/07）。即没有重新拉取/重建连接；仅发生布局切换。

### 2.4 消息区与输入区（诚实占位）

- 会话历史仍为 P0-04 的只读 `session/events` 数据（`HistoryScreen` 逻辑保留，放在新壳内、滚动区 + 底部输入条）。
- 底部为 **只读占位条**（锁图标 +「只读预览：原生发送与停止将在 P2 接入」），不是可编辑输入框；**原生发送/停止/键盘避让属于 P2-04**，本编号未实现，未测软键盘避让。P1-02 的「底部输入区」目前只保证视觉位置/安全区留白与只读诚实提示。`screenshots/03-phone-440vp-history-light.jpeg`。
- 会话列表卡片：标题、状态（空对话/冷会话/运行中）、`%TEMP%…` 路径、更新时间、session 短 ID；保留加载/错误/空态逻辑；`SessionsScreen` 顶部旧内联 P0 链接移入抽屉。

## 3. 测试与验证

| 项 | 命令/操作 | 结果 |
|---|---|---|
| 全量单测 | `node --test tests/unit/*.test.ts` | 71 pass / 0 fail；`unit-tests.txt` |
| 断点单测 | `design.test.ts` | 5 pass；含 0/360/440/599/600/839/840/1199/1200/1600 边界与抽屉/侧栏宽度；`../P1-01/design-tests.txt` |
| 构建 | `Invoke-HarmonyBuild.ps1` | SUCCESS；HAP 2,726,234 B / 16:52:33；`build.txt` |
| 手机 440vp | 安装最终 HAP → 列表 → 抽屉 → 历史 → Back | 单栏列表、抽屉 overlay、历史只读+底部占位、Back 顺序正确；截图 01–04、ui dumps |
| 宽折叠 940vp | `dsh_p1_widefold` 展开 → 原生列表 | 固定左栏 280vp + 正文；`screenshots/05`；`ui/widefold-open-940vp.txt` |
| 折叠 460vp ↔ 展开 940vp | `-foldedState close/open`（同一会话） | 布局切换、列表「刷新于 16:52 · 22ms」保持不变；`ui/widefold-*.txt`、截图 05/06/07 |
| 键盘焦点/激活 | Tab 2049 / Enter 2054 | 顶栏/抽屉/侧栏项焦点环、Enter 打开抽屉、Enter 激活链路自检；见 P1-01 README §2.3 与截图 06–08、`ui/keyboard-enter-check.txt` |
| Back | 见 §2.1 | 抽屉、历史、自检→列表、列表→离开确认 全部实测（最终构建 dumps 在 `ui/back-*.txt`） |

## 4. 限制与未证（必须保留）

1. **≥1200vp 三栏与 600–839vp overlay 未在设备/模拟器实测**：只有断点单测；`ShellRightRail` 从未在实际屏宽显示，右栏内容/对齐未视觉验收；没有任何 ≥1200vp 可用镜像（tablet/2-in-1 未下载）。
2. **输入区是只读占位**，不是输入框；P1-02 的「键盘避让」未实测/未实现（P2-04）。历史滚动区底部留白 + safeBottom 已处理。
3. 顶部**新建与工具入口未做，按规范隐藏**；刷新/设置保留。项目树/搜索/长按/分页/未读/待处理等属 P1-03/P1-04，未实现。
4. 侧栏为**非滚动 Column**（P1 高度下 744/665vp 全部可见）；更矮窗口或系统大字体下可能裁切，未测；P1-05 需补。
5. 旋转/横屏未测：本机 `Emulator -rotation left/right` 未改变窗口（仍 1320×2232）；用宽折叠验证了宽度变化，但未验证真实横竖屏切换。
6. 系统大字体/应用大字体、读屏朗读未测；P0 旧自检页仍为旧样式、仅入口保留；三个 P0 overlay 的系统 Back 仅代码路径、未实测。
7. 单 Host/单模型/单用户夹具；两模拟器均未签名 debug HAP；宽折叠模拟器完成配对操作，但凭据仅存于该实例。
8. P0 状态不变：P0 未收口、原生不默认；P1 仍实验预览。

## 5. 证据索引

- `hap-facts.txt`、`build.txt`、`unit-tests.txt`
- `screenshots/01-phone-440vp-single-light.jpeg` — 手机单栏 + 新顶栏/卡片（浅色）
- `screenshots/02-phone-440vp-drawer-light.jpeg` — 抽屉（scrim、状态、导航、P0 自检入口、设置/离开）
- `screenshots/03-phone-440vp-history-light.jpeg` — 历史详情 + 底部只读占位输入条
- `screenshots/04-phone-440vp-single-dark.jpeg` — 深色单栏
- `screenshots/05-widefold-940vp-fixed-sidebar.jpeg` — 940vp 固定左栏（280vp）
- `screenshots/06-widefold-460vp-single-drawer.jpeg` — 折叠 460vp 单栏（菜单按钮可见）
- `screenshots/07-widefold-940vp-unfolded-same-fetch.jpeg` — 再展开 940vp；与 05 同「刷新于 16:52 · 22 ms」
- `ui/phone-list.txt` — 手机列表布局 dump
- `ui/back-from-drawer-list.txt`、`ui/back-from-history-list.txt`、`ui/back-from-list-leave-dialog.txt` — 返回顺序 dump
- `ui/check-back-to-list.txt` — 从链路自检返回列表的 dump
- `ui/keyboard-enter-check.txt` — 键盘激活自检后 dump
- `ui/widefold-open-940vp.txt`、`ui/widefold-folded-460vp.txt`、`ui/widefold-unfolded-940vp.txt` — 宽度切换前后同 fetch 时间戳/宽折叠左右栏像素
- `manifest.txt` — 文件 SHA256 清单

脱敏扫描：未含 owner URL/Cookie/配对码/用户主目录的完整路径；会话 ID、`%TEMP%\dsh-p0-test\...` 为隔离夹具路径（同 P0 先例）。截图中的 `2.0.1.2:3092` 为局域网 Host 地址（非凭据）。

## 6. 回退与下一编号

- 回退：`git revert 26f1ac3`；旧 P0-07 基线 `4fde509`；原生仍可在设置切回官方 Web（P0 既有入口）。P1 不改变默认模式。
- 下一编号：**P1-03 项目树**（尚未开始）；之后 P1-04 会话列表、P1-05 状态与回归（含 ≥1200vp / 屏幕旋转 / 大字体 / 键盘实测补齐）。
