# DSH Remote · 全盘 UI 复查与 Liquid Glass 调整

> 日期：2026-12-23
> 验证环境：HarmonyOS 7.0.0（API 26）模拟器，1320 × 2232 px（440 × 744 vp）
> 范围：`app/entry/src/main/ets` 的全部用户可见原生界面，以及设计 token 与背景光场
> 结果：HAP 构建成功；`node --test tests/unit/*.test.ts` **635 / 635** 通过。本轮改动未提交。
>
> 第二轮反馈跟进（同日晚）：见 §5；最新截图在 `artifacts/native/UI-GLASS-R2-20261223/`。
> 第三轮反馈跟进（同日晚）：见 §6；最新截图在 `artifacts/native/UI-GLASS-R3-20261223/`。
> 第四轮反馈跟进（同日晚）：见 §7；最新截图在 `artifacts/native/UI-GLASS-R4-20261223/`。
> 第五轮反馈跟进（同日晚）：见 §8；最新截图在 `artifacts/native/UI-GLASS-R5-20261223/`。

## 0. 先回答问题

| 问题 | 结论 |
|---|---|
| 侧栏标题、副标题和四个标签是重复的吗？ | 是，已删。右侧栏不再显示「会话侧栏」和重复四个标签的副标题，四个标签本身就是标题，合并为一条玻璃分段轨道。 |
| 还要很多圆角吗？ | 不要「很多」，但也不全删。圆角只表达层级：大表面 28、内容卡 20、字段/行 14、小元素 10/6，`full` 仅用于胶囊。去掉了为了圆角而存在的填充、描边和卡片套卡片。 |
| 怎样才像 HarmonyOS 7 的「液态玻璃」？ | 让背景有光、让悬浮层采样背景：极光光场 → 一层半透明采样材质 → 细高光边 → 轻阴影。只在固定 chrome、弹层和少数摘要卡上采样，不把每个列表卡片都做成实时模糊。 |

## 1. 本轮复查发现与处理

### 1.1 右侧会话侧栏：先删重复，再谈样式

原状（用户反馈）：顶部「会话侧栏」+「文件 · 改动 · 任务 · 终端」副标题，下面又并列四个描边胶囊。同一组导航信息读了两遍，四个独立描边还让侧栏像一组按钮而不是一个面板。

![复查前的侧栏标题与标签重复](../artifacts/native/UI-GLASS-20261223/before-user-highlight.png)

- 删除「会话侧栏」标题与副标题，四个标签成为唯一标题。
- 四个独立描边胶囊 → 一条 `glass_well` 分段轨道 + 一个 `glass_fill_strong` 的选中滑块；仍是原生可访问控件，id / accessibilityText 不变。
- 全屏与关闭变成两组 48 vp 热区的纯图标按钮；新增 `ic_expand` / `ic_collapse`，保留 `right-sidebar-fullscreen-toggle`。
- 侧栏从贴边实心白板 → 带 `backgroundEffect`、teal→iris 渐变洗色和 `glass_hairline` 分隔线的玻璃板。第二轮曾改成四角 28 vp、四周 8 vp 内缩的悬浮卡；第三轮按反馈取消圆角和内缩，改为贴右边缘、从顶栏下沿直达内容区底部的直角面板（普通与全屏同一外形）。

修改前 → 修改后：

![修改前：侧栏贴边、标题重复](../artifacts/native/UI-GLASS-20261223/before-sidebar.jpg)
![修改后：一条玻璃标签轨道，无重复标题](../artifacts/native/UI-GLASS-20261223/after-sidebar-files-light.jpg)
![修改后：终端标签与无边框文字操作](../artifacts/native/UI-GLASS-20261223/after-sidebar-terminal-light.jpg)

### 1.2 「每个东西都带一个圆角框」的清单

| 区域 | 复查前 | 本轮处理 |
|---|---|---|
| 右侧栏 | 标题 + 副标题 + 4 个独立胶囊 | 单条分段玻璃轨道；全屏/关闭变图标 |
| 顶栏 | 不透明卡片 + Divider，与内容脱节 | 顶栏玻璃 `glass_fill` + 148° teal→iris 渐变洗色（第三轮补上，与两侧栏统一）+ 底部 `glass_hairline`，标题/路径直接坐在材质上；对话页移除了无实际用途的刷新图标 |
| 抽屉 | 实心侧板、多道 Divider；底部有与右上角重复的「设置与关于」 | 第二轮改为悬浮玻璃抽屉；第三轮按反馈取消圆角/内缩，回到贴左边缘的直角玻璃板（`glass_fill_soft` + teal→iris 洗色 + 右侧 hairline）；移除重复的设置入口和两条内部 Divider |
| 设置 / 帮助 | sheet 里又放白色卡片容器 | 去掉「通用 / 安全与隐私 / 关于 / 当前设备」等外层白卡；分组标题与行直接坐在玻璃 sheet 上（28 + 高光边 + 阴影） |
| Composer | 输入框、停止/发送、添加图片、添加文件、preset、model 各有填充或描边；工具栏占最后一行 | 外层玻璃条 + 顶部 hairline；输入框 `glass_input`；工具栏移到输入框上方、收紧 4 vp 间距与外边距，底部不再有独立工具行 |
| 终端面板 | 「新建 / 关闭」和发送按钮都带 tint 底 + 描边 | 头部按钮改成无框 44 vp 文字操作；输入框玻璃采样、发送去除外框 |
| 视图选项、会话菜单、项目菜单、归档、重命名、连接详情、模型/预设选择器 | 实心 `card` 底 + 20/22 顶部圆角 | 统一 `glass_fill_strong` + `backgroundEffect`、顶部 28、`glass_stroke`；标题高度与关闭逻辑不变。视图选项第五轮改为 312 vp 锚定分段弹层，见 §8 |
| 自动化任务、改动摘要、会话内容卡 | 多处 `card` / `input_bg` 实色 + 普通 border；半径 7/8/9/12/16/18/22 混用 | 内容底换 `glass_fill`（半透明，不逐块采样），边换 `glass_stroke` / `glass_hairline`；全部按层级归一 |
| 深色图标 | 缺 `dark/media/ic_panel.svg`，深色下侧栏入口不可见 | 补齐；同时补上 expand / collapse 的浅深两套 |
| 对话页右上角 | 刷新图标紧挨设置；实时会话已有 follow/重连，手动刷新没有明显价值 | 仅对话页隐藏刷新；列表/任务页仍保留刷新 |
| 左侧抽屉 | 底部「设置与关于」与顶栏设置重复 | 删除抽屉入口，设置统一从右上角进入 |
| 运行状态 | `DSH 正在回复 · 可停止` 白占一行；无文本时还显示 `DSH 正在生成…` 文案 | 去掉这两处可见文字；停止按钮内用旋转指示，对话内加载只用 spinner；读屏仍保留说明 |

### 1.3 圆角规范：一个层级，一个数字

| Token | vp | 职责 | 典型用法 |
|---|---:|---|---|
| `RADIUS.xs` | 6 | 微元素 | 状态点、极小的内嵌标记 |
| `RADIUS.s` | 10 | 小元素 | 键帽、小 chip、终端快捷键 |
| `RADIUS.m` | 14 | 内嵌字段与行 | 输入框、列表行、内联控件 |
| `RADIUS.l` | 20 | 内容卡 | 会话改动卡、任务卡、内容分组 |
| `RADIUS.xl` | 28 | 浮层与大表面 | sheet、连接/配对主卡；同时 `SHELL.composerRadius = SHELL.panelRadius = 28`。第三轮起两个侧栏为直角贴边，不使用此圆角 |
| `RADIUS.full` | 999 | 仅胶囊 | 分段轨道与选中滑块、主 CTA、Toggle |

- 机械归一：本轮把 UI `.ets` 中 111 处散落的数值半径统一到 `6 / 10 / 14 / 20 / 28`，其中 `NativeWorkspacePage.ets` 63 处；新代码优先直接用 `RADIUS.*`。
- **删掉的是无意义的圆角框，不是圆角本身**：底部文字操作、无框文字按钮、设置的分组容器都不再有填充/描边/圆角三件套。
- **保留圆角并让它有意义**：筛选 pill、选中的标签滑块、按下的键帽、Toggle 必须看起来可点/可选；终端黑底与代码块保持深色高对比。

### 1.4 材质规范：光从哪来，玻璃层怎么叠

1. **光场**（`AmbientBackground.ets`）：`bg_base` 上 4 个静态径向光池（teal / blue / iris / warm）+ 一层斜向 veil + 一条很轻的 specular sweep。全是静态渐变，没有动画或逐帧工作。
2. **玻璃 chrome / 浮层**：`backgroundEffect({ radius, saturation, brightness, color })`，`GLASS = { radiusSoft: 16, radius: 24, radiusStrong: 30, saturation: 1.16, brightness: 1.04 }`。应用内共 20 处采样：
   - `NativeWorkspacePage` 13 处：`ShellSidebar`、`RightSidebarOverlay`、`ShellTopBar`、`ComposerBar`、`ViewOptionsPopup`、`SessionActionOverlay`、`ProjectMenuOverlay`、`ProjectAdminDialogOverlay`、`RenameDialogOverlay`、`ConnectionDetailOverlay`、`ArchiveDialogOverlay`、`ModelPickerOverlay`、`PresetPickerOverlay`；
   - `SettingsSheet`、`HelpSheet`、`ConnectView`（3 处）、`PairingView`、`ConversationChangesCard` 各 1–3 处。
3. **高光边与阴影**：玻璃面用 `glass_stroke` 1 vp；控件/输入用更暗的 `glass_hairline`；悬浮/粘贴体用 `glass_shadow`。不再三层叠加 blur / backdropBlur / blurStyle。
4. **内容卡不上大范围模糊**：任务卡、列表、消息内文卡使用 `glass_fill` 半透明填充 + hairline，不改文字与滚动性能；密集文本仍在原 `bg` / `card` 可读性等级。

玻璃 token（浅 / 深）：

| Token | 浅色 | 深色 | 用途 |
|---|---|---|---|
| `glass_fill_strong` | `#DBFFFFFF` | `#DB141E29` | 弹层、右侧栏、sheet |
| `glass_fill` | `#94FFFFFF` | `#99141E29` | 顶栏、抽屉、输入区、内容卡、会话改动卡 |
| `glass_fill_soft` | `#59FFFFFF` | `#59141E29` | 斜向 veil、弱底 |
| `glass_stroke` | `#F2FFFFFF` | `#33FFFFFF` | 玻璃面的高光描边 |
| `glass_hairline` | `#1F16364F` | `#24FFFFFF` | 分隔线、控件细边 |
| `glass_shadow` | `#2616364F` | `#80000000` | 悬浮阴影 |
| `glass_input` | `#99FFFFFF` | `#8C1C2835` | 输入井 |
| `glass_well` | `#3D16364F` | `#4DFFFFFF` | 分段轨道的底 |
| `glass_sheen` | `#80FFFFFF` | `#26FFFFFF` | 光场高光带 |

背景：浅色 `bg_base = #EDF3F8`，深色 `bg_base = #070C12`；scrim 从重压改为 `#7316212C`（浅）/ `#99000000`（深），仍足以让前景读得清。

**为什么没有直接给普通容器上 `systemMaterial`**：API 26 的 `systemMaterial` 只在系统定义的材质区域生效（Navigation / NavDestination 标题栏、底部 TabBar、弹窗等），普通卡片/面板不会获得效果；因此这些表面改用 `backgroundEffect` + 语义化 glass token。这个边界与 HarmonyOS 7 液态玻璃公开资料一致（见文末资料）。平台原生的弹窗/系统材质没有被覆盖。

### 1.5 逐屏覆盖

- **工作台主界面 / Composer**：极光背景、玻璃顶栏、玻璃输入条；新 `ConversationChangesCard` 为 20 圆角玻璃摘要卡；正文保持高对比。工具行已移到输入框上方，运行态改为 spinner 表示，底部不再有「正在回复 · 可停止」文字行。
- **右侧会话侧栏**：见 §1.1。文件、改动、任务、终端四 tab 一致；终端面板的新建/关闭、输入区已去框。
- **抽屉与工作区**：第三轮起为贴左边缘的直角玻璃抽屉（`glass_fill_soft` + teal→iris 洗色，取消圆角、内缩与阴影；见 §6）；品牌头缩成一行 `DSH Remote`，底部状态与地址合并一行；抽屉里「视图选项」第五轮起是锚定在「视图」下方的小分段弹层（见 §8）。
- **自动化任务**：头图/卡片使用 20 圆角 + `glass_fill`；筛选 pill（全部/已开启/已暂停/已结束）保留胶囊因为它们表达筛选状态。
- **设置 / 帮助**：玻璃 sheet，去除卡片套卡片；设置里外观仍可「跟随系统 / 浅色 / 深色」切换（本轮验证后已切回跟随系统）。帮助步骤列表去框。
- **连接 / 配对 / 首次运行**：`ConnectCard`、`ContinueCard`、`RecentCard`、`FirstRunCard` 玻璃化；配对码板保持深色高对比（28 圆角），主要按钮保留足够对比。
- **所有弹层与 picker**：统一 28 顶圆角 + `glass_fill_strong` + 高光边；列表选项内不再每一项再套边框。
- **深色模式**：补暗色图标；背景光池、glass token、阴影均为独立深色值，主界面/侧栏/终端/设置/改动复查通过。

## 2. 验证与证据

| 项目 | 结果 |
|---|---|
| 构建 | `hvigorw assembleHap --mode module -p product=default -p buildMode=debug --no-daemon -p properties.enableSignTask=false` → `BUILD SUCCESSFUL`，exit 0 |
| 单元测试 | `node --test tests/unit/*.test.ts` → 635 pass / 0 fail |
| 模拟器 | HarmonyOS 7.0.0 API 26，1320 × 2232 px；安装后 `force-stop` / `start` 重启验证 |
| 浅色走查 | 主界面、右侧栏（文件/终端）、抽屉、视图选项、设置、自动化任务 |
| 深色走查 | 主界面、右侧栏、终端、改动、设置；之后已恢复 `follow system` |

可复查截图（`artifacts/native/UI-GLASS-20261223/`）：

- [修改前侧栏](../artifacts/native/UI-GLASS-20261223/before-sidebar.jpg) · [修改后侧栏（文件）](../artifacts/native/UI-GLASS-20261223/after-sidebar-files-light.jpg) · [修改后侧栏（终端）](../artifacts/native/UI-GLASS-20261223/after-sidebar-terminal-light.jpg)
- [浅色主界面](../artifacts/native/UI-GLASS-20261223/after-main-light.jpg) · [深色主界面](../artifacts/native/UI-GLASS-20261223/after-main-dark.jpg)
- [浅色设置](../artifacts/native/UI-GLASS-20261223/after-settings-light.jpg) · [深色设置](../artifacts/native/UI-GLASS-20261223/after-settings-dark.jpg)
- [抽屉](../artifacts/native/UI-GLASS-20261223/after-drawer-light.jpg) · [视图选项](../artifacts/native/UI-GLASS-20261223/after-view-options-light.jpg) · [自动化任务](../artifacts/native/UI-GLASS-20261223/after-tasks-light.jpg)

第二轮更新后的截图（`artifacts/native/UI-GLASS-R2-20261223/`）：

- [浅色主界面：工具栏在输入框上方、无状态文字行、停止按钮带 spinner](../artifacts/native/UI-GLASS-R2-20261223/after-main-light.jpg) · [深色主界面](../artifacts/native/UI-GLASS-R2-20261223/after-main-dark.jpg)
- [浅色悬浮玻璃抽屉](../artifacts/native/UI-GLASS-R2-20261223/after-drawer-light.jpg) · [深色悬浮玻璃抽屉](../artifacts/native/UI-GLASS-R2-20261223/after-drawer-dark.jpg)
- [浅色设置](../artifacts/native/UI-GLASS-R2-20261223/after-settings-light.jpg) · [深色设置](../artifacts/native/UI-GLASS-R2-20261223/after-settings-dark.jpg)

## 3. 未做 / 已知边界

- 本轮没有运行真机性能基准；`backgroundEffect` 只放在固定 chrome / 浮层和一张摘要卡，滚动列表卡不做逐块采样。真实设备上的合成成本仍需在低端 HarmonyOS 设备上量测。
- 连接、配对、帮助和所有弹层用同一套构建与 token 校验通过，但模拟器走查没有逐一打开每一个（例如帮助、连接详情）；未再截图的部分不等于有单独的逐像素验收。
- 背景是静态光场，因此「减少动效」开关不需要影响它；本轮没有新增背景动画。
- 组件之间仍有嵌入老 token（`card`、`input_bg`）的少量语义用途（例如终端键帽、错误/警告 tint）；它们不都是装饰边，不强行替换为 glass token。
- 文字对比度仍按原有 design 测试与人工截图检查；本轮未引入自动 WCAG 扫描。

## 4. 后续建议

1. 需要继续提升「液态」感时，优先给 `glass_stroke` 加 1 vp→0.5 vp 的顶部高光层次（顶部亮、底部淡），而不是增大 blur 或给每张卡加阴影。
2. 用一个基于 `uitest dumpLayout` 的轻量截图回归，锁住右侧栏不再出现重复标题、四标签在 360 vp 宽度不换行。
3. 在真机上采样 `backgroundEffect` 的帧成本，再决定是否给大列表摘要卡也使用采样材质。
4. 后续新增界面先复用 `RADIUS` / `GLASS` / `glass_*` 语义 token，不再写裸数值与裸色值。

## 5. 第二轮反馈跟进（2026-12-23 晚；侧栏形状已被 §6 取代）

针对「左抽屉效果不好 / 对话右上角刷新没用 / 设置重复 / 不要状态文字 / 工具行挪到输入框上方并尽量放大对话区」逐项处理：

### 5.1 左侧抽屉：第二轮曾改成悬浮玻璃板（第三轮又改回直角贴边，见 §6）

- 第二轮曾改为四周 **8 vp 内缩**、四角统一 28 vp、外圈 1 vp `glass_stroke`、`glass_shadow` 的悬浮板；**第三轮已按反馈取消圆角、内缩与阴影**，恢复贴边直角（见 §6.1）。
- `backgroundEffect` 的填充从 58% 白降为 `glass_fill_soft`（浅色 35% 白 / 深色 35% `#141E29`），并叠一条 **teal → transparent → iris** 的 148° 渐变洗色（用已有 ambient token）。抽屉现在能看出玻璃折射出的冷色顶光与蓝紫底光，深色下也不会糊成纯黑。
- 品牌头由两行「DeepSeek Harness / DSH Remote」收敛为单行 `DSH Remote`；底部的连接状态与地址合并为一行（`已连接  172.18.1.54:3080`）。
- 删除抽屉底部的「设置与关于」：右上角齿轮是唯一设置入口；抽屉底部只留「自动化任务 / 离开工作台」。
- 抽屉出现时追加 `OPACITY + translate(-24 vp)` 的轻微滑入；仍然走原 `animateTo(motionMs(...))`，`reduceMotion` 时时长为 0。

### 5.2 对话右上角刷新

- `ShellTopBar` 在 `screen === 'history'` 时不再渲染刷新按钮。右上角只剩「会话侧栏 / 设置」两个入口。
- 列表页、任务页的刷新仍保留；`refreshCurrent()` 没有删。会话靠 follow 实时更新，断流时仍由 `ReadReconnectBanner` / conversation 的「重连」动作兜底。

### 5.3 「正在回复 · 可停止」不占文字

- `composerStatusText()` 在 `composerTurnRunning` 分支返回空串（只删这条运行提示，错误 / 待确认 / 排队 / 旧草稿等安全提示仍原样显示）。
- 停止按钮里加入 16 vp `LoadingProgress` + 「停止」动作文字（`id: composer-stop`）；对话内无文本时的 `DSH 正在生成…` 行也只剩 spinner，文字改为 `accessibilityText('DSH 正在生成')`，读屏仍然可达。
- 现在运行态靠「停止按钮里的转圈」和「对话尾部的 spinner」表达，不需要额外一行文字；「停止 / 停止中…」仍保留，因为它是动作按钮的标签。

### 5.4 Composer：工具行移到输入框上方，并压缩高度

- `添加图片 / 添加文件 / preset / model` 整行从输入框**下方**移到**上方**（在附件托盘之后、`TextArea` 之前，`id: composer-tools`）。底部不再有最后一行。
- `Column` 间距 6 → 4 vp，外层上下 padding 8 → 4 vp；状态行删除后，运行态 Composer 从约 **137 vp** 降到 **104 vp**（约 -33 vp ≈ 100 px@3x），全部给对话区。
- 原有 44 vp 触控热区、所有 id / onClick / accessibilityText 保持不变；`composer-attachment-wiring` 等结构测试仍通过。

第二轮验证：`hvigorw assembleHap ...` **BUILD SUCCESSFUL**，`node --test tests/unit/*.test.ts` **633 pass / 0 fail**；模拟器安装重启验证浅色/深色主界面与抽屉，外观已恢复「跟随系统」。

## 6. 第三轮反馈跟进（2026-12-23 晚）

针对「两个侧边栏不用圆角 / 左侧边栏外还露背景 / 两侧玻璃后导航栏不协调 / 键盘弹起时状态栏文字与下层重叠」：

### 6.1 两个侧边栏：直角、贴边、直达上下边缘

- 左抽屉和右侧栏都移除了 28 vp 圆角、8 vp 浮动内缩、阴影、`glass_stroke` 高光外圈和 clip；左抽屉贴左边缘（320 vp），右侧栏从顶栏下沿直达内容区底部与右边缘。圆角外露的那条背景和左侧的浮动缝没有了。
- 玻璃材质保留并统一：左抽屉仍用 `glass_fill_soft` + 148° teal→iris 洗色；右栏在 `glass_fill_strong` 上叠同样洗色。贴边处只用 1 vp `glass_hairline` 的竖细线（左板右边 / 右板左边）分隔，不再有卡片式边框与投影。
- 顶部导航栏补上共享的 148° teal→iris 渐变洗色（原 `glass_fill` 与 `backgroundEffect` 保留、底部 hairline 保留）。现在抽屉、右栏、顶栏三个 chrome 面同属一套玻璃语言，浅/深色均已看；布局语义、所有 id、全屏/关闭与触控热区不变。

### 6.2 键盘弹起：RESIZE 不再让顶栏/正文压到状态栏

**原因**：`EntryAbility` 默认 `KeyboardAvoidMode.OFFSET`。键盘弹起时它把整页向上平移，透明状态栏下出现了正文（「一、修复内容」等）和时间/信号文字叠在一起。

**修复**：`EntryAbility` 与终端失焦/聚焦的键盘避让路径统一改为 `KeyboardAvoidMode.RESIZE`；键盘占用底部后内容区缩到键盘上方，`safeTop` 仍生效、顶栏留在状态栏下面，Composer 仍贴键盘上沿。`tests/unit/keyboard-avoid.test.ts` 同步改为断言 RESIZE。

**顺带修复状态栏图标对比度**：切换「深色 → 跟随系统（浅色）」后，状态栏图标一度仍是白色（`this.context.config.colorMode` 还是上一个强制模式的旧值）。`onConfigurationUpdate` 现在把 `newConfig.colorMode` 传给 `applySystemBars` / `isDarkMode`；用系统→浅色→深色→跟随系统循环复测，回到浅色时时间/信号/电量恢复深色字，日志确认回调模式与 context 旧值已分离。新增 `tests/unit/system-bar-color.test.ts`。

**验证**：浅色竖屏聚焦 Composer 后，顶栏、`加载更早消息`、`停止`、输入框与工具行完整可见，状态栏不再压着正文。横屏 / 旋转后的键盘组合本轮未重测。

### 6.3 验证与截图

- `hvigorw assembleHap ...` → **BUILD SUCCESSFUL**；`node --test tests/unit/*.test.ts` → **634 pass / 0 fail**（含第三轮新增的 1 条状态栏颜色回归）。
- 模拟器：HarmonyOS 7 API 26，1320×2232 px。安装最新 HAP 后重启，浅色/深色主界面、左抽屉与右栏已看；键盘修复在浅色竖屏实测；外观最终已恢复「跟随系统」。
- 第三轮截图（`artifacts/native/UI-GLASS-R3-20261223/`）：
  - [浅色主界面：顶栏渐变玻璃](../artifacts/native/UI-GLASS-R3-20261223/after-main-light.jpg) · [深色主界面](../artifacts/native/UI-GLASS-R3-20261223/after-main-dark.jpg)
  - [浅色直角贴边抽屉](../artifacts/native/UI-GLASS-R3-20261223/after-drawer-light.jpg) · [深色抽屉](../artifacts/native/UI-GLASS-R3-20261223/after-drawer-dark.jpg) · [浅色直角右栏](../artifacts/native/UI-GLASS-R3-20261223/after-right-sidebar-light.jpg)
  - [修复前：键盘弹起时状态栏叠字](../artifacts/native/UI-GLASS-R3-20261223/before-keyboard-overlap-light.jpg) · [修复后：RESIZE 键盘弹起，顶栏完整位于状态栏下](../artifacts/native/UI-GLASS-R3-20261223/after-keyboard-light.jpg)

## 7. 第四轮跟进：处理过程展开区改成原生的信息密度

针对「处理过程展开后空间利用率能不能再优化，还是不如原生 Web 的好看/紧凑」：

### 7.1 行内预览替代只有标题的行

- 展开后的思考行由「思考过程 / 118 字 / 展开」改为单行 **思考 · 一段内容预览 · 118 字**；预览由 `processTextPreview()` 把换行和连续空白压成一行，截到 180 字，空内容不显示空白圆点。
- 工具行把原先必占一行的「结果：… / 复制结果」收进同一标题行：**工具 · write　结果：<path>…　完成**。结果预览优先（72 字），没有结果时退回参数预览（`参数：…`）；错误结果继续用 `error` 色。`复制结果` 不再占据每个折叠行的第二行，展开后仍保留 `复制参数 / 复制结果`。
- 工具组（如 `bash ×5`）的标题行也去掉右侧「展开/收起」，左侧 `▸/▾` 承担展开提示；尺寸与说明保留。思考/工具行头补了完整的 `accessibilityText`（标签、状态、字数/预览和展开状态），`ToolGroupRow` 同样保留。

### 7.2 间距与层级压缩

- 折叠内的步骤行上下 padding `8 → 6`、相邻步骤 gap `8 → 0`；`ToolGroupRow` 顶/底 padding `10 → 6`，展开前后的 gap `8 → 0`；`ProcessFoldRow` 头部 `10 → 8`，展开区 padding `left/right 8, top 2, bottom 10 → left/right 8, top 0, bottom 4`。
- 相邻步骤之间改用 1 vp `glass_hairline` 底边，和整张 `input_bg` 底卡同色，不再让每行看起来像独立厚卡片；展开后的详情缩进 24 vp，层级更清楚。浅/深色都验证了分隔线可见但不过抢。
- 按 1320×2232 截图与 UI dump 行距估算：普通单行步骤约 **39 → 33 vp**，带旧结果副行的工具行省得更多；同一屏的展开步骤从约 **5 行 → 12 行**（两次截图的折叠步数不同，数字仅表达密度量级）。

### 7.3 验证与截图

- `hvigorw assembleHap ...` → **BUILD SUCCESSFUL**；`node --test tests/unit/*.test.ts` → **634 pass / 0 fail**（`conversation.test.ts` 更新为断言新行内预览与展开后的复制操作，并覆盖 `processTextPreview` 的空白折叠/截断）。
- 模拟器浅色展开过程（约 224 步）：12 条左右步骤同时可见；点开 `工具 · write` 后调用 ID / 参数 / 复制仍正常；切到深色检查预览、状态色、hairline，再切回「跟随系统」。
- 第四轮截图（`artifacts/native/UI-GLASS-R4-20261223/`）：
  - [改动前：一行只有标题/字数，工具结果另占一行](../artifacts/native/UI-GLASS-R4-20261223/before-row-density-light.jpg)
  - [改动后：单行预览 + 紧凑分隔，浅色](../artifacts/native/UI-GLASS-R4-20261223/after-compact-light.jpg) · [深色](../artifacts/native/UI-GLASS-R4-20261223/after-compact-dark.jpg)
  - [点开工具行的详情与复制操作仍保留](../artifacts/native/UI-GLASS-R4-20261223/after-expanded-tool-light.jpg)

## 8. 第五轮跟进：视图选项改为锚定的小弹层

针对「左栏点视图后弹出这么大的界面，体验不好」：

### 8.1 从底部整宽 sheet 改为贴在「视图」按钮下方的小弹层

- 原来 `ViewOptionsOverlay` 用 `Stack(Alignment.Bottom)`，横向 `100%`，从屏幕底部盖住大半屏；8 个选项每行 48 vp。现在在「视图」文字控件上 `bindPopup`：`Placement.Bottom`、`width: 312`、`targetSpace: 6`，`enableArrow: false`。
- 弹层自身仍为玻璃：`glass_fill_strong` + `backgroundEffect`、20 vp 圆角、`glass_stroke` 细边、`glass_shadow`；`mask: true`（透明遮罩，点弹层外只收起弹层、不关闭抽屉）；`autoCancel: true`。点「完成」、再点「视图」或按系统返回键都会关闭。关闭抽屉 / 宽屏切换为固定侧栏时也同步清理 `viewMenuOpen`。
- 3 个分类改为 **一行分段选择**：每格 36 vp（原 48 vp 整行），分组 `按工作区 / 按工作区树 / 单列表` 不变；排序 `手动排序 / 最近更新` 不变；归档筛选压缩为 `隐藏已归档 / 全部对话 / 仅已归档`。选中态是 `brand_tint` 滑块 + `brand_text` 字重；不再另画勾图标与第二列「已选」。
- 原 id `view-option-<group>-<value>` 和 `view-options-done` 保留，`view-options-overlay` 移到弹层根；`ViewOptionsOverlay` builder 改名 `ViewOptionsPopup`。新增 `tests/unit/view-options-popup.test.ts` 断言锚定 popup、312 宽、36 vp 分段、旧全屏 overlay 已移除。

### 8.2 验证与截图

- 弹层约 **312 × 290 vp**（1320×2232 截图），不再全宽铺满底部；浅色、深色均看。
- 功能实测：选「单列表」后选项即时选中、抽屉列表切为单列表；再选「按工作区」还原；点「完成」关闭弹层且抽屉保留；真点弹层外的遮罩只关弹层、抽屉保留；Back 只关弹层。最终外观恢复「跟随系统」。
- `hvigorw assembleHap ...` → **BUILD SUCCESSFUL**；`node --test tests/unit/*.test.ts` → **635 pass / 0 fail**。
- 第五轮截图（`artifacts/native/UI-GLASS-R5-20261223/`）：
  - [改动前：全宽底部 sheet](../artifacts/native/UI-GLASS-R5-20261223/before-view-options-light.jpg)
  - [改动后浅色：312 vp 锚定分段弹层](../artifacts/native/UI-GLASS-R5-20261223/after-view-options-light.jpg) · [深色](../artifacts/native/UI-GLASS-R5-20261223/after-view-options-dark.jpg)
  - [选择「单列表」后的选中态](../artifacts/native/UI-GLASS-R5-20261223/after-view-options-selected-light.jpg)

## 资料

- 华为开发者：[一行配置拿到 HarmonyOS 7 的“液态玻璃”](https://developer.huawei.com/consumer/cn/blog/topic/03229602089789028)
- OpenHarmony 7.0.0.40 ArkUI changelog（`systemMaterial` 生效范围）：[changelogs-arkui.md](https://github.com/openharmony-rs/openharmony-docs/blob/e42bd18a89ff75e48e3effdf3d58748376c2caec/zh-cn/release-notes/changelogs/OpenHarmony-7.0.0.40/changelogs-arkui.md)
- 旧版全量设计规范：[design.md](design.md)（本轮只变更视觉层材质/圆角；流程、安全、文案与无障碍约束继续适用）
