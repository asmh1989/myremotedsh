# DSH 0.3.0-rc.3 原 Web 工作台功能盘点（P0-01）

> 目的：给原生二版（HarmonyOS）提供「原 Web 工作台到底有什么、由谁提供、什么条件下出现」的事实基线，供 lead 整合进 `docs/native-capabilities.md`。
> 证据状态：**已实测**（在隔离实例上真实操作/截图）· **已核源码**（仅从 0.3.0-rc.3 源码与包产物核对）· **未测**（已知入口但本轮未触发）· **未查**。
> 所有实测证据来自隔离实例 `http://2.0.1.3:3081`（`DSH_HOME=%TEMP%\dsh-native-inventory\home`，全新 profile），**未登录 DeepSeek 账号、未配置 API Key/模型**；因此消息、工具、审批等仅在源码层核对，未在页面触发。**不代表手机原生可达性**。
> 脱敏：证据中 `<本机>\...\default-workspace` 统一记为 `<default-workspace>`，`%TEMP%\dsh-native-inventory` 记为 `%TEMP%/dsh-native-inventory`；远程连接页的 owner token 已替换为 `<已脱敏>`；无 Cookie/配对码/owner-url 入库。

## 0. 一页结论（给 lead）

1. **原 Web 工作台是"单页壳 + 插件槽"**：左侧栏（会话/工作区）+ 中间对话/主面板（`main` 槽，注入插件页/自动化任务页）+ 右侧 Dock 边栏（`sidebar.right` 槽）+ 覆盖层（设置、快捷键、对话框）。DOM 中每个区域带 `data-plugin` / `data-slot` 归属，可直接映射到包名（见 §2.4）。
2. **未配置模型时的主链路**：首次进入 →「预览版说明」→「开始使用」→「添加一个 API Key 开始使用」；可「稍后配置」跳过。跳过后的欢迎页可正常看：工作区/会话/Composer 菜单均可打开，发送一条消息会真实创建会话并把本轮跑失败：`处理失败` + `本轮运行失败 llm-deepseek: no API key ...` + `MISSING_CREDENTIAL`（证据 42）。**因此原生 P0 的最小空态/错误态文案可直接沿用这三层。**
3. **工作区**：全新 profile 自带一个「默认工作区」（`~/Documents/deepseek-harness/default-workspace`，空目录）；「添加工作区」打开页面内「选择工作区目录」对话框（Host 目录浏览 RPC + `dsh-host-directory-picker-auto`，**不是**浏览器 `<input type=file>`，也不是手机本地 picker；手机需 Host 目录接口）。成功添加后侧栏/Composer 工作区选择器都出现新工作区。
4. **Composer**：`+` 与 `/` 都弹出同一个「触发候选建议」列表（添加：文件/目标/计划/反馈；指令：压缩/权限/模型/下载日志；以及 5 个本机已安装 Skill）。`@` 弹出「文件与文件夹 + 对话」引用菜单（来自当前工作区）。模型按钮默认 `请选择模型`，打开菜单是「模型与推理等级」→ `暂无可用模型`。无「发送」/「停止」以外的显式推理参数入口；推理等级在模型菜单内部（已核源码）。
5. **右侧栏**：空态「开始」引导页只有 **工作区文件**、**新建终端**、**更多工具**（→ 浏览更多插件/创建你的插件）。**「浏览器」标签在 Web profile 被显式禁用**（仅 Desktop 启用，`dsh-web-app/cordis.patch.yml:373-375`）。文件树可开文档预览（Markdown/代码/纯文本）；终端真实可用（cmd.exe / xterm）。没有 Git 面板、没有独立"文件变更"面板；Git 相关在「实验性插件 · 变更请求与工作树」（默认关闭）。
6. **设置**是模态对话框 4 个页签：`通用设置 / 模型 / Agent 预设 / 远程连接`；内含外观（浅色/深色/跟随系统）、字号、字体、会话偏好、发送行为、快捷键、上传 Session Log、导入会话、版本 `0.3.0-rc.3`。**远程连接页把 owner 访问地址（含 `?token=`）明文显示**，还有「复制链接」「生成二维码」「配对申请」「设备管理」——原生远程客户端不得展示/回传这一 owner 凭据（见 §7）。
7. **快捷键**：Web 默认大量使用 `Ctrl+Alt+…` 以避开浏览器占用，与 Desktop 默认不同（如新会话 Desktop `Ctrl+N` / Web `Ctrl+Alt+N`）。完整表见 §4，来自实际快捷键面板 + `dsh-client-shortcuts` 等源码。
8. **没有找到** 独立「帮助/关于/更新」页或「全局搜索」：版本信息在 设置→通用设置 底部；「意见反馈」在左下账号菜单；插件页有「插件说明」小气泡；没有 help/about 菜单项。**尚未查**其他隐藏入口。

## 1. 实测环境与前提

| 项 | 实测值 |
|---|---|
| DSH | `0.3.0-rc.3`（设置→通用设置→版本与更新「当前版本：0.3.0-rc.3」，证据 14/15；`dsh-base`、`dsh-web-app` package.json 亦为 0.3.0-rc.3） |
| 实例 | 官方 `dsh web`，`--host 2.0.1.3 --port 3081 --profile web --no-open`；`DSH_HOME=%TEMP%\dsh-native-inventory\home`（隔离新 profile；不是真实用户 DSH_HOME） |
| 浏览器 | Edge headless `Edg/159.0.4402.55`，CDP 驱动；主流程视口 1440×900（`Emulation.setDeviceMetricsOverride`），早期 01–20 为 1414×807（窗口边框差），不影响文案 |
| 语言/主题 | `zh-CN`；「跟随系统」（浅色）；切「深色」实测立即生效（45），随后切回 |
| 账号/模型 | 未登录、无 API key、无可用模型；**未配置任何真实凭据** |
| 测试夹具 | `%TEMP%\dsh-native-inventory\fixtures\demo-workspace`，含 `README.md`、`docs/notes.md`、`src/app.ts`、`中文目录/说明.txt`（本轮自建，非真实用户数据） |
| 隔离 profile 配置 | `home/profiles/web/package.json` → `dsh.profile.bundles: ["@deepseek-ai/dsh-base","@deepseek-ai/dsh-web-app"]`；`cordis.yml` 为 `[]`；`cordis.patch.yml` 为 `[]`；`dependencies: {}`；`pnpm-workspace.yaml` 见证据 `profile-config.json` |
| 会话/工作区 ID | 隔离实例生成（`workspace:<uuid>` / `session:<uuid>`）已在原始 DOM 出现；保留在证据 JSON 内，非凭据 |

> 证据文件位于 `artifacts/native/P0-01/web/`。**截图 + 同名 `.text.txt`（页面 innerText）+ 同名 `.snap.json`（meta/overlays/可见控件清单，含 aria、role、disabled、矩形与 `data-plugin`/`data-slot` 归属）** 配套；早期 01–13 为 `.meta.json/.controls.json` 格式。

## 2. 已安装扩展 / 插件（隔离新 profile 的清单）

### 2.1 来源与事实

- **隔离新 profile 只有默认 bundles**：`@deepseek-ai/dsh-base`、`@deepseek-ai/dsh-web-app`（`home/profiles/web/package.json` 的 `dsh.profile.bundles`；`dependencies: {}`，`cordis.patch.yml: []`）。**没有用户安装的第三方插件**。真实用户环境可能不同（不得把本清单当成所有用户的已安装插件）。
- 所有包版本均为 `0.3.0-rc.3`（`dsh-web-app/package.json` 依赖声明与安装版本一致）。
- Web 页面 `data-plugin` 标记（首屏可达/已加载的客户端插件，DOM 实测）见 `dom-markers.json`；注意"在 bundle 依赖里"≠"本 profile 启用"（见 2.3）。

### 2.2 页面实测可见的功能块 → 插件归属（来自 DOM `data-plugin` / `data-slot`）

| 区域 | 归属插件（包名） | 说明 |
|---|---|---|
| 侧栏/新会话/全局面板/收起 | `dsh-client-ui-sidebar` | `data-slot="sidebar"`、`sidebar.session.action` |
| 工作区/会话列表/搜索/视图选项/右键菜单 | `dsh-client-ui-workspace` | `sidebar.workspaces`、`sidebar.workspaces.session.menu.item` 等；行菜单触发来自 `dsh-client-ui-context-menu` |
| 上下文菜单触发工厂 | `dsh-client-ui-context-menu` | `data-slot-factory="contextMenu.button"` |
| 对话骨架/Composer/Tab 视图 | `dsh-client-ui-conversation` | `conversation.session`、`conversation.composer`、`conversation.input.*`、tabs 对话/轨迹 |
| 聊天消息/工具/错误卡 | `dsh-client-ui-chat` | 消息区、`处理失败`、`已注入上下文`、复制按钮 |
| 输入触发菜单 `+` `/` `@` | `dsh-client-ui-input-trigger`（`+`/`/`）、`dsh-client-ui-reference`（`@`） | listbox aria「触发候选建议」 |
| 模型选择 | `dsh-client-ui-model-selection` | 按钮 aria `请选择模型`；菜单 aria「模型与推理等级」 |
| Agent 预设 | `dsh-client-ui-agent-preset` | `标准模式` 等 5 个内置预设 |
| 权限预设 | `dsh-client-ui-permission-presets` | `工作区内修改 / 仅可查看 / 完全权限` |
| 附件/文件拖入 | `dsh-client-ui-attachment`、`dsh-client-ui-file-drag` | 仅源码；未触发上传 |
| 命令 | `dsh-client-ui-commands` | `/` 指令：goal/plan/feedback/compact/permission/model/export |
| 右侧栏 Dock | `dsh-client-ui-sidebar-right` | `rightbar`、`rightbar.session`、guide |
| 文件树 | `dsh-client-ui-sidebar-files` | `sidebar.right.pane.tab`；打开/预览经 documentpreview |
| 文档预览 | `dsh-client-ui-sidebar-documentpreview` | 文档 tab：Markdown/代码/纯文本 |
| 终端 | `dsh-client-ui-sidebar-terminal`（+ Host `dsh-api-terminal-controller`） | tab 标题 `cmd.exe`，xterm textarea aria `终端` |
| 打开方式 / 文件位置 | `dsh-client-ui-open-in-app` | `用 文件资源管理器 打开`、`更多打开方式`、`显示文件位置`（Host 本机） |
| 插件页/插件详情/安装 | `dsh-client-ui-plugin-manager` + `dsh-client-ui-settings-subagent` 等 | `main` 槽页面 |
| 设置壳 + 通用设置 | `dsh-client-ui-settings` + `dsh-client-ui-settings-general` | 模态；页签 通用设置/模型/Agent 预设/远程连接 |
| 模型设置 | `dsh-client-ui-settings-models` | 模型页（API key、提供商） |
| 主题/外观/字体 | `dsh-client-ui-theme` | 浅色/深色/跟随系统、字号、字体 |
| 快捷键 | `dsh-client-shortcuts`（服务）+ `dsh-client-ui-shortcuts`（面板） | `Ctrl+/` |
| 账号/设置入口 | `dsh-client-ui-settings-account` | 左下「账号菜单」 |
| 远程连接 | `dsh-client-remote-connection` | 设 置→远程连接 页；owner token/配对/设备 |
| 自动化任务 | `dsh-client-ui-schedule` | `main` 槽页面 |
| 目录选择 | `dsh-host-directory-picker-auto` + `dsh-client-ui-directory-picker-browse` | 页面内「选择工作区目录」对话框（Host 目录浏览） |
| 会话面板/环境 | `dsh-client-ui-session-panel` | `会话面板` 按钮 + aside 环境 |
| 助手消息/输入/目标/计划/子代理 | `dsh-client-ui-chat`、`dsh-client-ui-goal`、`dsh-client-ui-plan`、`dsh-client-ui-subagent`、`dsh-client-ui-agent-team`、`dsh-client-ui-jobs`、`dsh-client-ui-workflow-run` | 源码中存在，未配置模型未能触发 |
| 审批/提问/反馈/附件等 | `dsh-client-ui-approval`、`dsh-client-ui-user-questions`、`dsh-client-ui-message-feedback`、`dsh-client-ui-action-cards` | 源码中存在；仅源码核对 |
| CUA | `dsh-cua`（插件页 switch「启用自动电脑操作」） | Host 端；隔离 Web 客户端可显示 |

### 2.3 随包安装但在 Web profile 被禁用的（重要）

| 插件 | 状态 | 依据 |
|---|---|---|
| `@deepseek-ai/dsh-client-ui-sidebar-browser` | **Web 禁用**：`dsh-web-app/cordis.patch.yml:373-375` `disabled: ctx.get('profileContext')?.name !== 'desktop'`；注释「Web profiles opt in; Desktop retains sandboxed HTTP(S) Browser tabs.」 | 实测右侧栏引导页无「浏览器」入口；`data-plugin` 列表无此包 |
| `dsh-tool-session-control` | `disabled: true`（patch:136） | 源码 |
| `dsh-api-...` 之外若干行 | 见 `cordis.patch.yml` 中 `disabled: true` 的 20+ 项（工具/技能按预设装配） | 源码；组件层不在本次范围 |

> 右侧栏「浏览器」标签及 `dsh-client-ui-sidebar-browser` 的输入校验文案（如 `只支持 HTTP 和 HTTPS 地址；本地文件请使用文档预览。`）只属于 **Desktop**；Web/手机原生不应把它当作已装 Web 能力。

### 2.4 插件页实测（`插件` 页，`main` 槽）

- 标题 `插件`，副标题 `安装、启用和配置插件`；右上 `刷新`、`添加插件`（下拉）、`插件说明`（`i`，气泡：`在这里配置官方插件，安装、管理和配置其他插件。`，证据 47）。
- **内置插件配置**（点击名称进入详情页，详情页有 `返回插件`）：
  - `子智能体` — `设置子智能体的递归层级、数量和模型。`（详情见 13：运行限制-最大递归深度/子智能体并行数量上限；模型选择-子智能体默认模型「与父 Agent 相同」；`允许 Agent 为子智能体选择模型` switch；`保存`）
  - `网页搜索与获取` — `选择网页搜索与网页获取使用的提供方。`
  - `Agent 循环` — `控制 Agent 派发工具调用的方式。`
  - `终端` — `限制每条命令最多能跑多久、最多输出多少内容。`
  - `自动电脑操作` — `允许智能体直接操作电脑上的应用程序。`（switch `启用自动电脑操作`，实测为开）
- **实验性插件**（每项带 `实验性` 标签 + switch `启用 X`，实测均关）：
  - `语音输入`、`语音朗读`、`自定义插件索引`、`自动授权审查`、`变更请求与工作树`、`连接器`（完整说明文案见 11/12 的 `.text.txt`）。
  - 说明：`实验性插件` 标题右侧有 `更多 >`（展开/收起，本轮未点）。
- **添加插件** 下拉（证据 48）：`安装第三方插件`（`支持 npm 包、Git 仓库和本地目录`）、`让 Agent 创建插件`（`进入创造模式，制作属于你的 DSH 插件`）。
  - 点 `安装第三方插件` → 对话框 `添加插件`（证据 49）：`输入插件的包名、GitHub 仓库地址或本地目录路径。`、`插件安装引导和示例`、`安装源`（下拉，实测显示 `中国大陆镜像源`）、安全提示 `请确认插件来源可信。插件在本机以你的权限运行，来源不明的插件可能损坏 DeepSeek Harness，或读取和泄露你的数据。`、`安装`。**未实际安装/卸载/启停任何插件**（避免改 profile）。
- 注：`添加插件` 页面/`浏览更多插件` 最终都落到同一个 `插件` 页（55 实测，与 11 相同）。**没有**独立"插件市场/发现"页，除非启用实验性 `自定义插件索引`（源码/文案）。

### 2.5 本机已安装 Skills（`/` 菜单里出现，供参考）

隔离实例 `/` 候选里列出 5 个 skill：`computer-use`、`diagnose-windows-sandbox-acl`、`dsh-doc`、`dsh-upgrade-plugin`、`office`（截断描述来自各 SKILL.md 首句）。这些来自安装包/环境自带 skill 目录，不是用户安装的 profile 插件；**真实用户环境可能不同**。

## 3. 入口与功能清单（主表）

> 证据列 `N` 指 `artifacts/native/P0-01/web/` 下 `NN-*.png` + 同名 `.text.txt` + `.snap.json`（01–13 为 `.controls.json/.meta.json`）。源码列相对 `dsh-src-rc3/`（0.3.0-rc.3 全量包 src/lib 快照）。

### 3.1 启动 / 登录 / 引导

| # | 入口 | 文案与控件 | 条件 / 行为 | 插件 / 源码 | 证据 | 状态 |
|---|---|---|---|---|---|---|
| A1 | 首次进入工作台 | 模态 `预览版说明`，正文「DeepSeek Harness 目前的 0.2 版本仍处于预览阶段…」（沿用旧版本号文案），按钮 `继续` | 全新 profile 首开出现；`继续` 关闭。说明：预览说明正文写 0.2 与当前 0.3.0-rc.3 不一致（真实观察） | 未直接定位；dsh-client-ui-settings 相关（onboarding 槽 `settings.onboarding`） | `_未单独留图_`（首次探索图已按脱敏要求删除）；文案见 §3.1 引用 | 已实测（仅文案） |
| A2 | 关闭预览说明后（未配置模型） | 对话框 `开始使用`：`登录 DeepSeek 账号，或添加 API Key，即可开始使用。你的项目和文件保存在本地。` 按钮 `添加 API Key`、`登录`、关闭（aria `关闭`） | 未配置模型/账号时自动出现；`关闭`/`稍后配置`后消失；**重新加载页面或某些操作后会复现** | `dsh-client-ui-settings-general`（onboarding）；不属插件页 | [01-welcome-unconfigured.png](../artifacts/native/P0-01/web/01-welcome-unconfigured.png) / `.text.txt` | 已实测 |
| A3 | 开始使用→`添加 API Key` | 对话框 `添加一个 API Key 开始使用`：`配置 DeepSeek 官方模型，即可开始使用。`、`API 密钥`（输入框，placeholder `输入 API 密钥`、`认证说明` `?`）、`稍后配置`、`保存并继续`（无输入时 disabled） | `保存并继续` 输入密钥前禁用；`稍后配置` 返回欢迎页 | `dsh-client-ui-settings-models` | [02-add-api-key.png](../artifacts/native/P0-01/web/02-add-api-key.png) | 已实测（未提交 key） |
| A4 | 空欢迎页 | 主区品牌 `探索未至之境` + `预览版`；`默认工作区`（或已选工作区）+ `标准模式`；Composer placeholder `描述你想要构建的内容, / 调用指令, @ 文件或对话`；`+`、`工作区内修改`、`请选择模型`、发送（disabled） | 无会话/空草稿时的 hero；`+` 等菜单仍可点 | `dsh-client-ui-conversation`（`conversation.hero.*`） | [03-after-later.png](../artifacts/native/P0-01/web/03-after-later.png) | 已实测 |
| A5 | 未登录/无 Cookie 打开根地址 | 独立登录页（HTTP 401，`<title>Connect to this Host</title>`）：`连接到此 Host`、`请用以下任意方式验证登录`、`输入登录令牌或链接`、`在已登录设备的「设置 → 远程连接」中复制链接，粘贴到此处`、按钮 `继续`、`配对此设备`、`申请配对`、`取消申请`、链接 `Open the app` | 清 Cookie 后访问 `/` 得到 401 登录页（不是工作台）；登录后回干净根 `/`；无 token 留 URL | `dsh-host-authentication-token`（`browser-auth.ts`）；HTML 存 `50-login-401.sanitized.html` | [50-login-401.png](../artifacts/native/P0-01/web/50-login-401.png) | 已实测 |
| A6 | HTTP 无 Cookie 探测 | `GET /`→401 HTML；`HEAD /`→401；`POST/GET /api/remoteConnection/pairingRequests`→401 text `unauthorized`；`GET /api/...`→401；未知路径 `/does-not-exist`→404；已登录 owner cookie 下未知 `/api/nope/nope`→404 `not found`；`POST /api/...` 带 `{type:'client-request',rpcId,method,payload:{args}}`→200 `server-response` JSON；参数缺失→200 且 `result.ok:false`、`error.code:"gateway/arguments-invalid"` | 用 Node fetch 实测；owner cookie 来自 owner token 交换（303，Set-Cookie `dsh-auth-*`，无 `dsh-remote-*`）。**403 未实测**（源码：非 owner peer 调用 owner-only 路由→`forbidden`，`dsh-client-connection/src/rpc-host.ts:157`） | `dsh-client-connection`、`dsh-api-gateway`、`dsh-host-authentication-token` | 本文 §5 数字；`50-login-401.sanitized.html` | 已实测（401/404/200/参数错）；403 已核源码 |

### 3.2 左侧栏 / 工作区 / 会话

| # | 入口 | 文案与控件 | 条件 / 行为 | 插件 / 源码 | 证据 | 状态 |
|---|---|---|---|---|---|---|
| B1 | 左上 brand / 收起 | 品牌 `deepseek HARNESS`；按钮 aria `收起侧边栏`；顶部 `新会话`（aria `新建会话`，Ctrl+Alt+N）；侧栏行为 `新会话 Ctrl + Alt + N` | 点击折叠/展开左栏；快捷键 Web `Ctrl+Alt+B` | `dsh-client-ui-sidebar`；`dsh-client-ui-layout`（`sidebar.left.toggle`） | [03-after-later.png](../artifacts/native/P0-01/web/03-after-later.png)、[20-shortcuts-overlay.png](../artifacts/native/P0-01/web/20-shortcuts-overlay.png) | 已实测 |
| B2 | 全局面板 `nav aria=全局面板` | `插件`、`自动化任务`（右侧有 `从侧边栏取消固定自动化任务`）、`更多`（aria 更多，`aria-expanded`） | `更多` 下拉：`浏览更多插件`、`创建你的插件`（[10-sidebar-more.png]）；`自动化任务` 是 pin 在侧栏的固定入口；`插件` 打开 main 槽插件页 | `dsh-client-ui-sidebar` | [10-sidebar-more.png](../artifacts/native/P0-01/web/10-sidebar-more.png)、[11-plugins-page.png](../artifacts/native/P0-01/web/11-plugins-page.png)、[37-schedule-page.png](../artifacts/native/P0-01/web/37-schedule-page.png) | 已实测 |
| B3 | 工作区标题行 | `工作区`；图标按钮 aria：`搜索会话`、`视图选项`、`添加工作区` | `搜索会话` 展开输入框（placeholder `搜索会话名称`，右侧 `清除搜索`）；`视图选项` 见 B6；`添加工作区` 见 C1 | `dsh-client-ui-workspace` | [52-session-search.png](../artifacts/native/P0-01/web/52-session-search.png)、[51-view-options-menu.png](../artifacts/native/P0-01/web/51-view-options-menu.png) | 已实测 |
| B4 | 工作区行（树 `role=tree aria=会话`） | 行 `默认工作区` / `demo-workspace`（`role=treeitem`，`aria-expanded`）；hover 出现按钮 aria `工作区“<名>”的操作`（`…`）与 `在“<名>”中新建会话`（`+`）；hover 还显示卡片：名称、cwd、`创建于 …` | 点击行展开/折叠（实测 `aria-expanded` 从 true→false）；`…` 菜单：`重命名`、`在文件夹显示`、`归档所有会话`、`删除工作区`（[34]）；`+` 在该工作区新开 `新会话`（并把 Composer 工作区切过去） | `dsh-client-ui-workspace`（Rows.tsx / WorkspaceBrowser.tsx） | [33-workspace-row-hover.png](../artifacts/native/P0-01/web/33-workspace-row-hover.png)、[34-workspace-context-menu.png](../artifacts/native/P0-01/web/34-workspace-context-menu.png)、[32-workspace-added.png](../artifacts/native/P0-01/web/32-workspace-added.png) | 已实测 |
| B5 | 会话行（`data-row-key="session:<id>"`） | 行标题（初始 `新会话`，首次发送后取首条文本截断）；hover 出现 aria `会话“<标题>”的操作`、`归档会话`、`置顶会话`；hover 卡片显示标题、cwd、状态 `空闲`；行菜单（[43]）：`置顶会话`、`重命名`(Ctrl+Alt+G)、`标为未读`(Ctrl+Shift+U)、`分叉会话`(Ctrl+Shift+F)、`复制 Session ID`、`在应用中打开`、`归档会话`(Ctrl+Alt+A) | 新建会话=发送首条消息时真实落库；新会话空态也占一行；`新会话`（空白）不显示菜单中的部分操作？未查。会话状态：`空闲`；运行中/待审批未测 | `dsh-client-ui-workspace`（`session-actions/context-menus.tsx:48-90`）；`dsh-client-ui-context-menu` | [42-send-without-model.png](../artifacts/native/P0-01/web/42-send-without-model.png)、[43-session-row-menu.png](../artifacts/native/P0-01/web/43-session-row-menu.png) | 已实测 |
| B6 | `视图选项` 菜单 | `分组方式`：`按工作区` / `按工作区树` / `单列表`；`排序方式`：`手动排序` / `最近更新`；`筛选会话`：`隐藏已归档` / `全部对话（显示已归档）` / `仅显示已归档` | 菜单项 `role=menuitem`；当前选中项有勾（截图可见）。切换后的列表/持久化未实测 | `dsh-client-ui-workspace`（`recent-views.ts` 等） | [51-view-options-menu.png](../artifacts/native/P0-01/web/51-view-options-menu.png) | 已实测（未切换） |
| B7 | `搜索会话` | 输入 placeholder `搜索会话名称`；有结果时侧栏树 `aria=搜索结果`（`@hello demo-workspace`）；无匹配显示 `无匹配会话`；按钮 `清除搜索` | 仅按会话名称搜索；输入即过滤；无结果空态 `无匹配会话` | `dsh-client-ui-workspace` | [52-session-search.png](../artifacts/native/P0-01/web/52-session-search.png)、[53-session-search-empty.png](../artifacts/native/P0-01/web/53-session-search-empty.png) | 已实测 |
| B8 | 左下 `账号菜单` | 按钮 aria `账号菜单` 文本 `更多`；菜单：`设置 Ctrl+Alt+,`、`意见反馈`、`登录` | 未登录时显示 `登录`；`意见反馈`/`登录` 未点开（未查） | `dsh-client-ui-settings-account` | [09-account-menu.png](../artifacts/native/P0-01/web/09-account-menu.png) | 已实测（菜单结构） |
| B9 | 顶部会话栏（进入对话后） | `nav aria=会话层级` 会话标题、`标准模式`、按钮 `会话面板`（aria，`aria-expanded`）、`更多操作`、`打开右侧边栏`；tab `对话` / `轨迹` / `更多会话视图` | 发送首条后才出现；`更多会话视图` 与侧栏「更多」同款菜单（浏览更多插件/创建你的插件）；`会话面板` 展开右侧 aside `环境`（工作区名、cwd、`工作目录操作` 按钮） | `dsh-client-ui-conversation`、`dsh-client-ui-session-panel`、`dsh-client-ui-context-menu`、`dsh-client-ui-sidebar-right` | [42-send-without-model.png](../artifacts/native/P0-01/web/42-send-without-model.png)、[44-trajectory-tab.png](../artifacts/native/P0-01/web/44-trajectory-tab.png) | 已实测 |

### 3.3 Composer（输入区）

| # | 入口 | 文案与控件 | 条件 / 行为 | 插件 / 源码 | 证据 | 状态 |
|---|---|---|---|---|---|---|
| C1 | 工作区选择（Composer 上方） | 按钮 aria `选择工作区`，文本当前工作区（`默认工作区` / `demo-workspace`）；菜单 `role=menu`：`默认工作区`、`添加工作区…` | 可选已有工作区或触发添加；切换会改变新任务 cwd | `dsh-client-ui-conversation` / `dsh-client-ui-workspace`（`WorkspacePicker.tsx`） | [06-workspace-picker.png](../artifacts/native/P0-01/web/06-workspace-picker.png)、[32-workspace-added.png](../artifacts/native/P0-01/web/32-workspace-added.png) | 已实测 |
| C2 | Agent 预设 | 按钮文本 `标准模式`，title/aria `选择新任务使用的 Agent 预设`；菜单 5 项（含描述）：`标准模式`（√ 当前）、`聊天模式`、`PTC 模式`、`极简模式`、`创造模式` | 选择改当前任务预设；完整描述见 07 文本；预设详情列表还可在 设置→Agent 预设 查看（18） | `dsh-client-ui-agent-preset`；预设来自 `dsh-web-app/presets/*.patch.yml` | [07-agent-preset.png](../artifacts/native/P0-01/web/07-agent-preset.png)、[18-settings-agent-presets.png](../artifacts/native/P0-01/web/18-settings-agent-presets.png) | 已实测（未切换） |
| C3 | 访问模式（权限预设） | 按钮 aria `访问模式，当前：工作区内修改`，文本 `工作区内修改`；菜单：`仅可查看`、`工作区内修改`、`完全权限` | 仅影响工具审批/沙箱策略（源码）；**不等同设备配对/登录** | `dsh-client-ui-permission-presets` | [08-permission-preset.png](../artifacts/native/P0-01/web/08-permission-preset.png) | 已实测（未切换） |
| C4 | 模型 / 推理 | 按钮 aria `请选择模型`（空态）；菜单 aria `模型与推理等级`，空态文本 `暂无可用模型` | 有模型时菜单按「模型 / 推理等级」分组 + 搜索（文案见 `dsh-client-ui-model-selection/src/client/locales.ts`：`搜索模型…`、`没有匹配的模型。`、`当前模型未提供推理等级。`、`选择模型，当前 {model}，推理等级 {effort}`）；**本轮无模型，只有空态** | `dsh-client-ui-model-selection` | [04-model-picker.png](../artifacts/native/P0-01/web/04-model-picker.png) | 已实测空态；其余已核源码 |
| C5 | `+`（aria `添加文件或调用指令`） | 打开 `role=listbox aria=触发候选建议`（与 `/` 同一菜单，见 C6） | `+` 在空输入时也可用；`文件 file` 等 action 未实际执行 | `dsh-client-ui-input-trigger`、`dsh-client-ui-conversation`（`commandUi`） | [05-plus-menu.png](../artifacts/native/P0-01/web/05-plus-menu.png) | 已实测（菜单）；执行未测 |
| C6 | `/` 命令菜单 | 同上 listbox；分组：`添加` → `文件 file`、`目标 goal 设置或查看长期任务目标`、`计划 plan 进入或退出计划模式`、`反馈 feedback 发送关于当前会话的反馈`；`指令` → `压缩 compact 压缩以上对话内容`、`权限 permission 切换权限预设（沙箱模式与审批策略）`、`模型 model 选择本会话使用的模型`、`下载日志 export 将当前会话内容导出为 ZIP`；`技能` → `computer-use`、`diagnose-windows-sandbox-acl`、`dsh-doc`、`dsh-upgrade-plugin`、`office`（按 SKILL.md 首句） | 输入 `/` 触发；11 项中 8 项指令+5 skill=13 个 option（实测）。选中的行为未逐项触发 | `dsh-client-ui-input-trigger`、`dsh-client-ui-commands`、`dsh-client-ui-goal`、`dsh-client-ui-plan`、`dsh-session-log-export`、`dsh-skill` | [40-slash-command-menu.png](../artifacts/native/P0-01/web/40-slash-command-menu.png) | 已实测（列表） |
| C7 | `@` 引用菜单 | listbox：`文件与文件夹` → `docs/`（`进入目录` `Tab`）、`src/`、`中文目录/`、`README.md`；`对话` → `session-<uuid>` + `<default-workspace> · 14分钟` | 输入 `@` 触发；按当前工作区列文件/文件夹、历史会话；`Tab` 进入目录；选中插入不是本轮测试范围 | `dsh-client-ui-reference`（`ReferenceChip`）、`dsh-client-ui-input-trigger` | [41-at-reference-menu.png](../artifacts/native/P0-01/web/41-at-reference-menu.png) | 已实测（列表） |
| C8 | 占位符 | 空 hero：`描述你想要构建的内容, / 调用指令, @ 文件或对话`；已有会话后：`发消息或创建任务, / 调用指令, @ 文件或对话` | 随 hero/会话状态变化 | `dsh-client-ui-conversation`（`conversation.input.placeholder`） | [03-after-later.png](../artifacts/native/P0-01/web/03-after-later.png)、[42-send-without-model.png](../artifacts/native/P0-01/web/42-send-without-model.png) | 已实测 |
| C9 | 发送 / 停止 | 发送按钮 aria `发送消息`（空草稿 disabled，输入文字后 enabled）；停止态未实测，源码固定快捷键 `Esc Esc`（`停止生成`）+ 运行中按钮 | 点发送：有模型时提交；**本轮无模型** → 真实创建 `@hello` 会话并失败，见 E1；运行中显示停止（源码） | `dsh-client-ui-conversation`（`InputBar.tsx`、`stop-shortcut.ts`、`stop-sequence.ts`） | [42-send-without-model.png](../artifacts/native/P0-01/web/42-send-without-model.png) | 已实测发送；停止已核源码 |
| C10 | 附件 | `+`→`文件 file`；声明的输入可含图片等；文案/条件见 `dsh-client-ui-attachment`、`dsh-client-file-upload` | 未上传，未测；`canPickFiles` 受限时由插件隐藏 | `dsh-client-ui-attachment`、`dsh-client-file-upload` | — | 未测（源码在） |
| C11 | 键盘 | Enter 发送；Shift+Enter 换行；Ctrl+Enter 互补 Queue/Steer；`/` 命令；`@` 引用；Esc Esc 停止；详见 §4 | 由 `shortcuts` 固定输入注册；不同平台/区域条件见源码 | `dsh-client-ui-conversation/src/client/apply.ts:272-299` | [20-shortcuts-overlay.png](../artifacts/native/P0-01/web/20-shortcuts-overlay.png) | 已实测（面板）/已核源码 |

### 3.4 消息区 / 工具 / 交互（本轮多为源码级）

> 未能配置模型 → 只有一轮 `@hello` 的无模型失败轮可看；工具调用折叠、审批卡、提问、todo/plan、文件变更均**未实测**。下面给出源码位置与已知文案；状态=已核源码/未测。

| # | 入口/块 | 已知文案/行为（源码） | 所属插件 / 源码 | 证据 | 状态 |
|---|---|---|---|---|---|
| D1 | 用户消息 | 右对齐气泡（`@hello`），时间 `21:55`，hover 有 `复制`（aria 复制，`dsh-client-ui-chat`）；无编辑/重发本轮未测 | `dsh-client-ui-chat`（MessageItem） | [42] | 已实测 |
| D2 | 失败轮 | 分隔标题 `处理失败`；行 `已注入上下文`；`本轮运行失败` + `llm-deepseek: no API key for provider route "deepseek-official"; store DEEPSEEK_API_KEY through the credentials service (the web Models page writes it), or export DEEPSEEK_API_KEY in the launching environment`；右侧等宽小标 `MISSING_CREDENTIAL`；底部 `1 轮 1 步` | `dsh-client-ui-chat`（`turn-error.ts`、`ContextInjectionRow.tsx`）、`dsh-llm-deepseek` | [42-send-without-model.png](../artifacts/native/P0-01/web/42-send-without-model.png) | 已实测 |
| D3 | 轨迹视图 | tab `轨迹` → `第 1 轮`、`#1`、`用户`、`@hello`、`上下文`（原样显示 system-reminder 片段：cwd、file policy、available skills、时间上下文等）；`对话` 切回 | `dsh-client-ui-conversation`（trajectory view）；`dsh-client-ui-trajectory` | [44-trajectory-tab.png](../artifacts/native/P0-01/web/44-trajectory-tab.png) | 已实测 |
| D4 | 工具调用折叠 | 工作步骤分「步骤」折叠/展开；设置项：`工作步骤展示`（详细/…）、`工作步骤收起时机`（回答结束后/…）、`收起后显示的回复`（全部回复/…）；工具名/状态/耗时/文件变更卡在 `conversation-nodes/tool.ts` 等 | `dsh-client-ui-chat`（`conversation-nodes/tool.ts`、`process-groups.ts`、`TurnProcessNodeView.tsx`） | 仅设置页 [14/15] | 已核源码 / 未实测 |
| D5 | Agent 审批 | 审批卡在 Composer 位置接管（`conversation.composer` 的 `select`）；快捷键 `Enter`=允许、`Esc`=拒绝（`审批区域`）；`ApprovalCard`/`ApprovalPanel`；不是设备配对 | `dsh-client-ui-approval`（`index.ts:83-109`） | 快捷键面板 [20] | 已核源码 / 未实测 |
| D6 | 提问（user questions） | 单选/多选/文字/跳过由 Host 提供（见手册 P2-05）；`dsh-client-ui-user-questions` | `dsh-client-ui-user-questions` | — | 已核源码（存在）/ 未实测 |
| D7 | Todo / Plan / Goal / Jobs | `TodoPanel`、`plan` 模式（`/` 计划）、`goal`（`/` 目标）、后台 Job 列表；`dsh-client-ui-plan`、`dsh-client-ui-goal`、`dsh-client-ui-jobs` | `dsh-client-ui-conversation/src/client/skeleton/TodoPanel.tsx` 等 | `/` 菜单 [40] | 已核源码（存在）/ 未实测 |
| D8 | 文件变更 / 交付物 | `dsh-client-ui-deliverables`、`dsh-workspace-changes`、`dsh-client-ui-file-actions`；设置 `显示代码工作视图`「开启后，显示轨迹、本轮代码差异，可选择完整的 Agent 预设切换」 | 见上 | [14/15] 设置文案 | 已核源码 / 未实测 |
| D9 | 轮内反馈/复制 | 消息 hover aria `复制`；`dsh-client-ui-message-feedback`（`反馈 feedback` 指令） | `dsh-client-ui-message-feedback`、`dsh-command-feedback` | [42] | 已实测复制按钮存在；反馈未测 |
| D10 | 子代理 / Agent team / Workflow | `dsh-client-ui-subagent`、`dsh-client-ui-agent-team`、`dsh-client-ui-workflow-run`；子智能体配置见 13 | 见 §2 | [13] | 已核源码 / 未实测 |
| D11 | 队列（Queue/Steer） | 设置 `繁忙时的发送行为`：`排队发送`（当前）；`Ctrl+Enter` 使用互补的 Queue／Steer 方式（快捷键面板）；队列 UI `QueueDock` | `dsh-client-ui-conversation/src/client/queue/QueueDock.tsx`、`settings/EnterBehaviorRow.tsx` | [15] | 已核源码 / 未实测 |

### 3.5 右侧栏（`sidebar.right`）

| # | 入口 | 文案与控件 | 条件 / 行为 | 插件 / 源码 | 证据 | 状态 |
|---|---|---|---|---|---|---|
| E1 | 顶部 `打开右侧边栏`（aria，头部右上角） | 打开后为 `开始` tab：`工作区文件`（`浏览会话工作区的文件`，`Ctrl+Alt+P`）、`新建终端`（`在会话工作区运行命令`，``Ctrl+` ``，带 `选择 Shell` 按钮）、`更多工具`（菜单：`浏览更多插件`、`创建你的插件`） | 空态引导页；tab 标题 `开始`；无「浏览器」入口（Web 禁用）；tab 头按钮：`关闭`、`新标签页`、`分栏`、`全屏`、`收起右侧边栏`；`新标签页` 重新打开 `开始` | `dsh-client-ui-sidebar-right`、`dsh-client-ui-sidebar-files`、`dsh-client-ui-sidebar-terminal` | [24-rightsidebar-open.png](../artifacts/native/P0-01/web/24-rightsidebar-open.png)、[25-rightsidebar-more-tools.png](../artifacts/native/P0-01/web/25-rightsidebar-more-tools.png) | 已实测 |
| E2 | `工作区文件`（文件树） | tab `文件`；头部显示当前 cwd（实测 `<default-workspace>`；夹具下 `%TEMP%/…/fixtures/demo-workspace`）；按钮 aria `重新读取`、`搜索文件`、`用 文件资源管理器 打开`、`更多打开方式`；空态 `空目录`；夹具树：`中文目录`、`docs`、`src`、`README.md` | 默认工作区为空 → `空目录`；添加 demo 工作区后列出 4 项；目录可展开；`搜索文件` 未展开；`用资源管理器打开` 为 Host 本机行为（手机不可用） | `dsh-client-ui-sidebar-files`、`dsh-client-ui-open-in-app` | [27-rightsidebar-files.png](../artifacts/native/P0-01/web/27-rightsidebar-files.png)（脱敏路径）、[35-files-tree-fixture.png](../artifacts/native/P0-01/web/35-files-tree-fixture.png) | 已实测 |
| E3 | 文档预览（点 `README.md`） | 新 tab `README.md`；头部路径 + `打开方式`=`Markdown` 下拉（菜单：`Markdown`、`代码`、`纯文本`）；按钮 aria `重新读取文件`、`显示文件位置`、`更多打开方式`、`显示文件树`；正文为渲染后的 Markdown（`Demo Workspace`/`P0-01 inventory fixture...`） | 点文件树文件在右侧栏内打开文档 tab；`显示文件树` 返回文件 tab；`打开方式` 可切换渲染器（菜单实测，未切换）；`新版文件预览` 设置开（默认） | `dsh-client-ui-sidebar-documentpreview`、`dsh-client-ui-open-in-app`、`dsh-client-ui-sidebar-files` | [36-document-preview.png](../artifacts/native/P0-01/web/36-document-preview.png) | 已实测 |
| E4 | `新建终端` | 新 tab 标题 `cmd.exe`；终端区 xterm；textarea aria `终端`；引导卡有 `选择 Shell` | 从 `开始` 卡片点击内层按钮后创建真实 `cmd.exe`（在 demo 工作区 cwd 下）；支持分栏/全屏（按钮已见）；在终端输入/退出未做 | `dsh-client-ui-sidebar-terminal`（`LazyTerminalBody`）、Host `dsh-api-terminal-controller` | [29-rightsidebar-terminal.png](../artifacts/native/P0-01/web/29-rightsidebar-terminal.png)（路径脱敏） | 已实测（打开） |
| E5 | 文档/文件打开方式（Host） | `用 文件资源管理器 打开`、`更多打开方式`、`显示文件位置` | 调用 Host 本机应用；**手机不可用**（仅电脑/Host） | `dsh-client-ui-open-in-app` | 见 [27]/[36] | 已实测（按钮存在）；点击未测 |
| E6 | `浏览器` tab | 无入口（Web profile 显式禁用）；Desktop 才有（`地址` 输入、`输入 HTTP(S) 地址` 等文案见源码 locales） | `dsh-web-app/cordis.patch.yml:373-375`；`dsh-client-ui-sidebar-browser` | — | 已实测（无入口）/已核源码 |
| E7 | 分栏/全屏 | 按钮 aria `分栏`、`全屏`；快捷键 `Ctrl+\`、`Ctrl+Alt+Enter`；`全屏/退出全屏` | 未实际触发分栏；源码有 `pane.split` / `pane.fullscreen.toggle` 命令 | `dsh-client-ui-sidebar-right/src/client/shortcuts.ts:44-63` | [24] | 已实测按钮/已核源码 |
| E8 | 右侧栏 tab 关闭 | tab 上 `关闭`（aria）；**别名冲突**：页面里多个 `关闭` 按钮（tab 关闭、设置关闭、对话框关闭），自动化时需限定范围 | 关闭最后一个 tab 后侧栏收起（实测） | `dsh-client-ui-sidebar-right` | — | 已实测 |

### 3.6 自动化任务（`main` 槽页面）

| # | 入口 | 文案与控件 | 条件 / 行为 | 插件 / 源码 | 证据 | 状态 |
|---|---|---|---|---|---|---|
| F1 | 侧栏 `自动化任务` | 页面标题/筛选 tab：`已开启`、`已暂停`、`已结束`、`全部`；空态 `没有已开启的自动化任务`；按钮 `新建自动化任务`；`推荐` 模板 8 个：`每日简报`（工作日 9:00）、`每周回顾`（周五 16:00）、`Issue 扫描`（工作日 10:00）、`插件兼容检查`（每天 10:00）、`主题和论文追踪`（每天 9:00）、`分支和 worktree 清理`（周五 17:00）、`天气和出行`（每天 7:30）、`一周运动计划`（周日 20:00），各带一句描述 | 打开即列空态 + 模板；模板点击后的预填未测 | `dsh-client-ui-schedule`（Host `dsh-schedule`） | [37-schedule-page.png](../artifacts/native/P0-01/web/37-schedule-page.png) | 已实测 |
| F2 | `新建自动化任务` | 标题 `手动创建`；字段：`自动化任务名称`、`自动化任务内容`、`执行位置`（下拉：`新建会话并复用`）、`关联工作区`（下拉：`默认工作区`）、`运行时间`：`重复`=`仅一次`、`日期`=`2026/12/17`、`时间`=`22:54:00`、`时区`=`UTC+08:00 · 中国标准时间（系统）`；按钮 `放弃`、`创建` | 不填内容时 `创建` 状态未查；`放弃` 关闭（实测）；**未创建任务** | `dsh-client-ui-schedule` | [38-schedule-new-task.png](../artifacts/native/P0-01/web/38-schedule-new-task.png) | 已实测（表单） |

### 3.7 设置（模态对话框）

打开：左下 `账号菜单` → `设置`，或 `Ctrl+Alt+,`。壳：左 tab `通用设置`、`模型`、`Agent 预设`、`远程连接`；右上 `关闭`；内容滚动区。

| # | 页签/项 | 文案与控件 | 行为/条件 | 插件 / 源码 | 证据 | 状态 |
|---|---|---|---|---|---|---|
| G1 | 通用设置 · 常规 | `语言` 下拉=`中文`；`外观` 三卡：`浅色`、`深色`、`跟随系统`（当前）；`字号大小`=`14 px`（`仅影响会话内容的字号`，`增大字号`/`减小字号`、`更多字体设置`） | 点 `深色` 立即全局变暗（45，恢复由 `跟随系统`）；`更多字体设置` 打开字体面板（46）：`正文字体`、`代码字体`、`代码字号 11 px`、`终端字体`、`终端字号 13 px`（各带说明） | `dsh-client-ui-theme`、`dsh-client-locale` | [14-settings.png](../artifacts/native/P0-01/web/14-settings.png)、[45-settings-theme-dark.png](../artifacts/native/P0-01/web/45-settings-theme-dark.png)、[46-font-settings-dialog.png](../artifacts/native/P0-01/web/46-font-settings-dialog.png) | 已实测 |
| G2 | 通用设置 · 会话偏好 | `会话默认权限`=`工作区内修改`；`工作步骤展示`=`详细`；`工作步骤收起时机`=`回答结束后`；`收起后显示的回复`=`全部回复`；`个性化推荐` switch；`显示代码工作视图` switch；`性能与用量`=`详细`；`启用新版文件预览` switch | 均为下拉/开关，本轮未逐一改；**未看到「最大输出/推理」设置** | `dsh-client-ui-settings-general`、`dsh-client-ui-permission-presets`、`dsh-client-ui-chat`、`dsh-client-ui-sidebar-documentpreview` | [15-settings-general-bottom.png](../artifacts/native/P0-01/web/15-settings-general-bottom.png) | 已实测（展示） |
| G3 | 通用设置 · 交互与快捷键 | `繁忙时的发送行为`=`排队发送`（说明：`智能体运行时 Enter 键和发送按钮的行为；Cmd/Ctrl+Enter 使用另一行为`）；`快捷键` 行（说明 `查看和编辑当前可用的快捷键和输入操作`，按钮 `编辑快捷键`） | `编辑快捷键` 打开快捷键面板（实测 `Ctrl+/` 同款） | `dsh-client-ui-conversation`、`dsh-client-ui-shortcuts` | [15] | 已实测 |
| G4 | 通用设置 · 数据管理/版本 | `在使用官方模型 API 时上传 Session Log` switch（`帮助改进 DeepSeek 模型与产品`）；`导入 DeepSeek 会话`（说明 `从 DeepSeek 账号或官网导出的 ZIP 文件导入聊天记录，在 DeepSeek Harness 中继续对话`，按钮 `导入`）；`版本与更新` → `当前版本：0.3.0-rc.3` | `导入` 未点；版本号已核实 | `dsh-client-ui-settings-session-log`、`dsh-deepseek-chat-import` | [15] | 已实测 |
| G5 | 模型 | `模型` / `填入各提供商的 API 密钥即可使用其模型。`；`DeepSeek API`（`deepseek-official`）；`API 密钥` 输入（`?` 认证说明）、占位 `留空使用环境认证（DEEPSEEK_API_KEY）`、警告 `未检测到环境变量。请填写 API 密钥，或设置环境变量 DEEPSEEK_API_KEY。`；模型列表：`deepseek-flash`→`DeepSeek-V4.1-Flash`、`deepseek-v4-pro`→`DeepSeek-V4-Pro`（每行右侧 `>` 与删除）；`添加模型`、`高级设置`、`取消`、`保存`；底部 `添加模型提供商` | 点 `添加模型提供商` 展开：`第三方模型提供商` / `自定义模型 API`；提供商下拉 41 项（`amazon-bedrock`…`zai-coding-cn`，见 17 文本）；`API 密钥`、`模型`、`获取可用模型`、提示 `正在使用内置目录的全部模型；挑选或添加模型后，只提供列表中的模型`、`添加模型`、`高级设置`、`取消`、`保存` | `dsh-client-ui-settings-models` | [16-settings-models.png](../artifacts/native/P0-01/web/16-settings-models.png)、[17-settings-add-provider.png](../artifacts/native/P0-01/web/17-settings-add-provider.png) | 已实测（展示） |
| G6 | Agent 预设 | `选择 Agent 的工具和工作方式。日常任务用「标准模式」，扩展 DSH 的能力用「创造模式」。`；`内置`：`标准模式`（`新任务默认`、`standard`）、`聊天模式`（`chat`）、`PTC 模式`（`ptc`）、`极简模式`（`minimal`）、`创造模式`（`cordis`），每项有 `模式说明`、`如何使用`；`自定义` → `让 Agent 帮我创建预设模式` | 未点 `模式说明`/`如何使用` | `dsh-client-ui-settings` + `dsh-web-app` presets | [18-settings-agent-presets.png](../artifacts/native/P0-01/web/18-settings-agent-presets.png) | 已实测（展示） |
| G7 | 远程连接 | `通过以下方式，在其他设备上登录并使用 DeepSeek Harness。`；`访问地址`：`http://2.0.1.3:3081/?token=<已脱敏>` + 按钮 `复制链接`；`二维码登录` + `生成二维码`；`配对申请`（说明 `在另一台设备上打开此应用并申请配对，核对两端配对码后再批准`）；`设备管理`（说明 `已确认的当前设备排在首位，其余按最近登录时间排列，无记录的设备排在最后`）；设备行：`Windows 上的 Microsoft Edge`、`在线`、`当前设备`、`最近登录 2026/12/17 21:41` | **页面明文显示 owner token URL**（截图已脱敏）；`复制链接` 未点（会写剪贴板）；`生成二维码` 未点（会编码 token）；配对申请当前空（设备行即本浏览器）；真实 owner 凭据只用于本机实例 | `dsh-client-remote-connection`、`dsh-client-ui-settings-general` | [19-settings-remote-connection.png](../artifacts/native/P0-01/web/19-settings-remote-connection.png) | 已实测（已脱敏） |
| G8 | 设置关闭 | 右上 `关闭` 按钮；`Ctrl+Alt+,` 切换 | 关闭后回原页 | `dsh-client-ui-settings` | — | 已实测 |

### 3.8 快捷键面板

| # | 入口 | 文案与控件 | 条件 / 行为 | 插件 / 源码 | 证据 | 状态 |
|---|---|---|---|---|---|---|
| H1 | `Ctrl+/`（或 设置→编辑快捷键） | 对话框 `aria=快捷键`：标题 `快捷键`；搜索 `搜索快捷键`；分组 `应用操作` / `消息输入` / `菜单与弹层` / `审批区域`；每行是按钮（aria `修改<名称>快捷键`）；底部 `恢复全部默认` | 打开即列表；搜索为实时过滤（未实测输入）；点行进入录制模式（H2） | `dsh-client-ui-shortcuts`（`Reference.tsx`） | [20-shortcuts-overlay.png](../artifacts/native/P0-01/web/20-shortcuts-overlay.png)、[21-shortcuts-overlay-bottom.png](../artifacts/native/P0-01/web/21-shortcuts-overlay-bottom.png) | 已实测 |
| H2 | 编辑快捷键（录制态） | 点击 `分栏` 行后：该行显示 `恢复默认`、`移除`、`按下快捷键`；提示 `可设置 Ctrl+/、Ctrl+,、Ctrl+Alt+按键或 Ctrl+Shift+按键。也支持三个或四个不同修饰键的组合。浏览器或系统占用的组合可能无法送达页面。` | `Esc` 取消录制；未实际改键（避免污染） | `dsh-client-ui-shortcuts`（`Editor.tsx`、`locales.ts`） | [22-shortcut-recording.png](../artifacts/native/P0-01/web/22-shortcut-recording.png) | 已实测 |
| H3 | 生效范围/冲突 | `dsh-client-shortcuts` 源码：`regions: page/editable/terminal`、`modals`、`fixed` 保留键；`冲突`/`无效` 提示在源码（`reference.*` 文案） | 未触发冲突态 | `dsh-client-shortcuts/src/client/{registry,configuration,binding}.ts` | — | 已核源码 |

### 3.9 添加工作区 / 目录选择

| # | 入口 | 文案与控件 | 条件 / 行为 | 插件 / 源码 | 证据 | 状态 |
|---|---|---|---|---|---|---|
| I1 | `添加工作区`（侧栏 `+`）或 工作区菜单 `添加工作区…` | 页面内对话框 `选择工作区目录`：面包屑（`主目录 > AppData > Local > Temp > dsh-native-inventory > fixtures > demo-workspace`）+ `编辑路径`；左列当前目录、右列子目录（`中文目录`、`docs`、`src`）；底部 `新建文件夹`、`显示隐藏文件`、`取消`、`打开` | **从侧栏打开时先显示 Host 的「主目录」目录列表（真实 home 内容，本轮已删图/脱敏，不引用）；`编辑路径` 可输入绝对路径跳转**。选择夹具 `demo-workspace` 后 `打开` → 添加成功；返回侧栏/Composer 出现 `demo-workspace`。**这是 Host 目录浏览对话框（Host RPC `directory.browser`，`dsh-host-directory-picker-auto` 选择 browse 实现；桌面端/Web 共用，不是浏览器原生 file picker，也不是手机本地 picker；手机端需 Host 目录接口，不能当本地文件选择器）**。`新建文件夹`、`显示隐藏文件` 未点 | `dsh-host-directory-picker-auto`、`dsh-client-ui-directory-picker-browse`（`data-slot-factory="directory.browser"`） | [31-add-workspace-dialog.png](../artifacts/native/P0-01/web/31-add-workspace-dialog.png)（仅夹具路径；host 路径已遮） | 已实测 |
| I2 | 添加成功 | 侧栏：`demo-workspace`（带 `新会话`）、`默认工作区`；Composer 工作区按钮=`demo-workspace`；提示/页面无额外 toast；工作区 hover 卡片含 cwd 与 `创建于 2026年12月17日 21:50` | 添加后当前会话切换到该工作区新建 `新会话`；原会话仍挂在 `默认工作区` | `dsh-client-ui-workspace` | [32-workspace-added.png](../artifacts/native/P0-01/web/32-workspace-added.png)、[33-workspace-row-hover.png](../artifacts/native/P0-01/web/33-workspace-row-hover.png) | 已实测 |

### 3.10 帮助 / 关于 / 反馈（盘点结果）

| # | 入口 | 现状 | 证据 | 状态 |
|---|---|---|---|---|
| J1 | `关于`/`帮助`/`检查更新` | **未找到**独立菜单项或页面；版本信息仅在 设置→通用设置 底部 `当前版本：0.3.0-rc.3`；插件页右上 `插件说明`（tooltip：`在这里配置官方插件，安装、管理和配置其他插件。`，47）；`意见反馈` 在左下账号菜单 | [09]、[14]、[47] | 已实测（未找到）；不排除隐藏入口 |
| J2 | `意见反馈` / `登录` | 菜单项存在；未点击（未查） | [09-account-menu.png](../artifacts/native/P0-01/web/09-account-menu.png) | 未查 |

## 4. 快捷键汇总（Web 平台实际生效默认值）

来源交叉验证：实际 `Ctrl+/` 快捷键面板（[20]/[21] 文本）+ `dsh-client-ui-workspace/src/client/shortcuts.ts`、`dsh-client-ui-layout/src/client/index.ts:201-232`、`dsh-client-ui-shortcuts/src/client/{index,fixed}.ts`、`dsh-client-ui-conversation/src/client/apply.ts:271-299`、`dsh-client-ui-approval/src/client/index.ts:81-89`、`dsh-client-ui-settings-general/src/client/index.ts:260-277`、`dsh-client-ui-sidebar-{files,terminal,browser}/src/client/index.ts`、`dsh-client-ui-sidebar-right/src/client/shortcuts.ts`、`dsh-client-ui-open-in-app/src/client/index.ts:86-104`、`dsh-client-ui-sidebar-documentpreview/src/client/source/index.ts:76-92`、`dsh-client-ui-theme/src/client/index.ts:574-605`。

> **平台差异**：以下为 **Web** 默认键；Desktop 默认多处不同（如 新会话 Desktop `Ctrl+N`、Web `Ctrl+Alt+N`；左栏 Desktop `Ctrl+B`、Web `Ctrl+Alt+B`；右栏 Desktop `Ctrl+Alt+B`、Web `Ctrl+Shift+B`；关闭页 Desktop `Ctrl+W`、Web `Ctrl+Alt+W`；文件 Desktop `Ctrl+P`、Web `Ctrl+Alt+P`）。原生二版应自定手机/外接键盘映射，不应照抄 Web 的 Alt 组合。

### 4.1 可编辑命令（应用操作）

| 组合键（Web 实测） | 作用 | 生效区域 / 条件（源码） | 插件 / 源码 |
|---|---|---|---|
| `Ctrl+/` | 快捷键速查 | page/editable/terminal；modal 仅 settings/shortcuts；已开时再按关闭 | `dsh-client-ui-shortcuts` (`shortcuts.open`) |
| `Ctrl+Alt+N` | 新会话 | page/editable；`modals:['sidebar']` | `dsh-client-ui-workspace` (`session.new`) |
| `Ctrl+Alt+B` | 展开／收起左侧栏 | page/editable；modal 仅 sidebar 或 null 生效 | `dsh-client-ui-layout` (`sidebar.left.toggle`) |
| `Ctrl+Alt+K` | 搜索会话 | page/editable；modals sidebar | `dsh-client-ui-workspace` (`session.search`) |
| `Ctrl+Alt+O` | 添加工作区 | 有 directoryFlow 槽且不忙；否则 blocked reason | `dsh-client-ui-workspace` (`workspace.add`) |
| `Ctrl+Alt+G` | 重命名会话 | 需当前有非空白主会话、无其他 modal、无激活 main 面板；否则阻断 | `dsh-client-ui-workspace` (`session.rename`) |
| `Ctrl+Shift+F` | 分叉会话 | 需非空白会话；fork 不可用→提示 | `dsh-client-ui-workspace` (`session.fork`) |
| `Ctrl+Alt+A` | 归档会话 | 需当前会话 | `dsh-client-ui-workspace` (`session.archive`) |
| `Ctrl+Shift+U` | 切换已读/未读 | 需非空白会话、有 `sessionStatus/mark` 授权、无 modal/面板、未归档、readingReady | `dsh-client-ui-workspace` (`session.toggleRead`) |
| `Ctrl+Alt+,` | 打开设置 | page/editable/terminal；已开则关闭 | `dsh-client-ui-settings-general` (`settings.open`) |
| `Ctrl+Shift+O` | 在本地打开 | 需有选区/主机应用且不忙；否则 blocked（`workspace.openLocal`） | `dsh-client-ui-open-in-app` |
| `Ctrl+Shift+B` | 展开／收起右侧栏 | page/editable/terminal；需有会话与 commandTarget | `dsh-client-ui-sidebar-right` (`sidebar.right.toggle`) |
| `Ctrl+Alt+P` | 工作区文件 | 打开/聚焦文件树页（`workspace.files`）；需会话 | `dsh-client-ui-sidebar-files` |
| ``Ctrl+` `` | 新建终端 | 打开 terminal tab（`terminal.new`）；需会话 | `dsh-client-ui-sidebar-terminal` |
| `Ctrl+\` | 分栏 | 需聚焦右侧栏页面目标且可 split（`pane.split`） | `dsh-client-ui-sidebar-right` |
| `Ctrl+Alt+Enter` | 面板全屏／退出全屏 | 需聚焦页面目标且非 float（`pane.fullscreen.toggle`） | `dsh-client-ui-sidebar-right` |
| `Ctrl+Alt+R` | 刷新当前页面 | 需当前右侧栏页面提供 refresh（`page.refresh`） | `dsh-client-ui-sidebar-right` |
| `Ctrl+Alt+W` | 关闭当前页面／窗口 | 先关顶层 modal；或关当前右侧栏页面；Web 上无页面目标时 blocked `noFocus` | `dsh-client-ui-sidebar-right` (`page.close`) |
| `Ctrl+T`（Desktop 有，Web 默认也有注册但 Web 无浏览器类型） | 新建浏览器标签 | 仅 Desktop 有 browser 类型；Web 无入口 | `dsh-client-ui-sidebar-browser` (`browser.new`) |
| `Ctrl+Shift+?` / 文档预览查找 | 文档查找 | 仅 `dsh-client-ui-sidebar-documentpreview` 加载且新预览开启时固定注册（`documentPreview.source.find`，组合键源码 `FIND`） | `dsh-client-ui-sidebar-documentpreview` |
| `Ctrl+=` / `Ctrl+-`（+`Ctrl+Shift+=`） | 增大/减小字号 | **仅 Desktop**（`runtime === 'desktop'`）；Web 不注册 | `dsh-client-ui-theme` |

> 备注：实测面板里 `Ctrl+=`/`Ctrl+-` 未出现 → 与源码「desktop only」一致。`browser.new`（Ctrl+T）也不在面板（Web 禁用）。
> `dsh-client-ui-sidebar-right` 还有 `page.close` 的 web:macos 仅 close 注册等细节（见源码）。
> 以上均带 `aria-keyshortcuts` 或无；原生要重新映射，不建议对手机用户展示 Ctrl 组合。

### 4.2 固定输入（不可改，按区域）

| 组合键 | 作用 | 条件 | 插件 / 源码 |
|---|---|---|---|
| `Enter` | 发送消息（输入框）；审批区域=允许；菜单=选择 | 输入区/菜单/审批；`fixed.send`、`approval.allow` | `dsh-client-ui-conversation`、`dsh-client-ui-approval` |
| `Shift+Enter` | 换行 | 输入区 | `dsh-client-ui-conversation` (`shortcut.newline`) |
| `Ctrl+Enter`（meta/control） | 互补的 Queue／Steer 方式 | 输入区 | `dsh-client-ui-conversation` (`fixed.complementary`) |
| `/` | 打开命令菜单 | 输入区 | `dsh-client-ui-conversation` (`fixed.slash`) |
| `@` | 打开引用菜单 | 输入区 | `dsh-client-ui-conversation` (`fixed.mention`) |
| `Esc Esc` | 停止生成 | 当前会话运行中、无 modal、非 terminal、非审批/iframe 等；`stopSequenceMs` 上限 | `dsh-client-ui-conversation` (`response.stop` / `stop-shortcut.ts`) |
| `Esc` | 关闭菜单或顶层弹窗；审批区域=拒绝 | 菜单/审批；`fixed.dismiss`、`approval.reject` | `dsh-client-ui-shortcuts` fixed / `dsh-client-ui-approval` |
| `↑` `↓` | 移动菜单选择 | 菜单 | `dsh-client-ui-shortcuts` fixed |
| `Enter` | 选择菜单项 | 菜单 | `dsh-client-ui-shortcuts` fixed |

> 面板原文（20/21 文本）：应用操作 19 项 + 消息输入 6 项 + 菜单与弹层 3 项 + 审批区域 2 项；「恢复全部默认」按钮在未修改时 disabled（截图可见）。

## 5. 条件 / 空态 / 错误态（本轮实测 + 源码）

| 状态 | 触发条件 | 实际/源码表现 | 证据 | 状态 |
|---|---|---|---|---|
| 全新 profile 首次进入 | 空 DSH_HOME | 先「预览版说明」modal → 关后「开始使用」modal | 文 §3.1；`_未单独留图_` | 已实测 |
| 未配置模型 | 无 API key、未登录、无 provider | 开始使用对话框；Composer 模型按钮 `请选择模型`；点开 → `暂无可用模型`；发送后本轮失败 `MISSING_CREDENTIAL`（原文见 D2） | [01]、[04]、[42] | 已实测 |
| 未登录（无 Cookie）访问 `/` | 清 Cookie | HTTP 401 + 「连接到此 Host」登录页（token 输入 / 申请配对） | [50]、`50-…sanitized.html` | 已实测 |
| API 无 Cookie/错 Cookie | 无/失效凭据 | `/api/*` → 401 `unauthorized`（text）；`/` → 401 HTML | §3.1 A6 | 已实测（无 Cookie） |
| 403 | 已配对但非 owner 的 peer 调 owner-only 路由 | 源码：`dsh-client-connection/src/rpc-host.ts:157` 返回 `forbidden` 403；**Web 本轮未构造出 403** | — | 已核源码 / 未实测 |
| 参数错误（gateway） | 调 `decidePairing` 缺 `id/decision` | HTTP 200；`result.ok:false`；`error.code="gateway/arguments-invalid"`，message 说明缺字段 | §3.1 A6 | 已实测 |
| 模型目录加载失败 | 模型目录 RPC 失败 | 源码文案 `目录加载失败：{message}` / `正在加载模型…` / `模型操作失败：{message}` / `当前会话已被占用…` | `dsh-client-ui-model-selection/src/client/locales.ts` | 已核源码 / 未实测 |
| 空工作区/空目录 | 默认工作区无文件 | 文件树 `空目录` | [27] | 已实测 |
| 会话搜索无匹配 | 搜不存在的名称 | 侧栏 `无匹配会话` | [53] | 已实测 |
| 无会话 | 全新 profile 是否完全没有会话？ | 初始侧栏在 `默认工作区` 下已有一行 `新会话`（空白会话）；未见“尚无会话”的空态 | [03] | 已实测（只有空白行） |
| 未选工作区 | 初始/无工作区 | 默认始终有 `默认工作区`；无"未选工作区"独立空态（源码 `workspace` 相关 claim 未查） | [03] | 已实测（未见） |
| 工作区目录选择器 | 点 `添加工作区` | 打开 Host 目录浏览对话框；列出宿主目录（真实 home，本证据不保留） | [31] | 已实测 |
| 网络断开 / 5xx / 429 / 415 | 未注入 | **未测**；错误分流见手册 §4 与 `dsh-client-connection` | — | 未测 |
| 工具/审批/提问/错误卡 | 需模型跑工具 | **未测**（仅源码） | — | 未测 |

## 6. 关键观察与对原生二版的含义 / 优先级提示

1. **P0 先对齐空态与认证**：`/` 无 Cookie=401 登录页（HTML），`/api/*` 无 Cookie=401 `unauthorized`；`/api` 是 `POST /api/<namespace>/<method>` + JSON envelope（`{type:'client-request',rpcId,method,payload:{args}}`），响应 `{type:'server-response',rpcId,result:{ok,value|error}}`；业务错误可为 HTTP 200 + `result.ok:false`。原生要保留「未配对 → 登录/申请配对」「未配置模型 → 开始使用」「空工作区 → 空目录」三条空态链路。**契约细节由 contract-scout/wire-prober 定稿，本轮仅 P0-01 页面佐证。**
2. **「开始使用」不是阻断**：`稍后配置` 后欢迎页/菜单全部可用；只有发消息才报 `MISSING_CREDENTIAL`。原生 Composer 也应允许浏览，发送前提示配置模型或直接显示同款失败原因。
3. **消息区尚未实测**：无模型无法触发工具调用、审批、提问、todo/plan、diff；这些是本轮最大证据缺口，建议 P0-02 后用测试账号在一个一次性会话中补测。**不要仅凭本轮源码就宣布原生支持**。
4. **右侧栏与工具**：Web 端实际可用 `工作区文件`、`文档预览`、`终端`；**`浏览器` 仅 Desktop**（原生不必为 Web 浏览器标签投入）；无 Git 面板（Git/Worktree 在实验性插件，默认关）；`用文件资源管理器打开` 等为 Host 本机能力，手机不可用。
5. **目录选择**：手机端不能调用 Host 的目录选择窗口；需用 Host 侧目录浏览接口实现远程目录选择（本轮 Web 对话框由 `dsh-host-directory-picker-auto` + `dsh-client-ui-directory-picker-browse` 提供，DOM `data-slot-factory="directory.browser"` 只是槽位名；**具体 RPC 名/合同待 P0-02/P1 核实**，本轮只证实它是 Host 目录浏览对话框）。**不得用手机文件选择器选远程路径**（与手册 P1-03 一致）。
6. **设置面很大**：通用设置 20+ 项，涉及主题/字号/字体/工作步骤展示/发送行为/上传开关/导入；模型页还有 key、provider 目录 41 项、自定义 provider。原生 P5-02 应按远程 Schema 生成，不要硬编码。**「上传 Session Log」和「导入 DeepSeek 会话」是设备侧/官方账号功能**，原生要默认关闭并明示。
7. **安全红线（实测）**：`设置 → 远程连接` 页面**明文展示含 owner token 的访问地址**，且能 `复制链接`/`生成二维码`；原生远程客户端不能用该 owner token（它是 Host owner 凭据），也不应把网页上这个值透出；本盘点截图已把 token 替换为 `<已脱敏>`。会话/工作区 UUID 也出现在 DOM，但非凭据。
8. **快捷键**：Web 默认是 `Ctrl+Alt+…` 集合；原生二版如用外接键盘/手势，应另行设计并保留「快捷键速查」可发现性；`Esc Esc` 停止、`Enter` 发送/允许、`Esc` 拒绝/关闭弹层、`@` 引用、`/` 命令、`Shift+Enter` 换行可优先对齐。
9. **插件页是 Host 管理面**：安装/启停/卸载影响电脑 Host；原生如实现 P6-02 只能经授权 RPC 并提示范围；本轮未实测写操作。插件详情页（子智能体等）是配置表单，术语/默认值来自 Host。
10. **语义差异**：`访问模式（仅可查看/工作区内修改/完全权限）` 是 Agent 工具权限预设，**不是**设备登录/配对审批；`审批区域` 的 `Enter 允许 / Esc 拒绝` 是工具调用审批，也不等于设备配对。原生 UI 必须区分。
11. **未找到帮助/关于**：`版本与更新` 只在设置底部；`插件说明` 是插件页 tooltip；`意见反馈` 在账号菜单。原生 P6-01 若列「帮助/关于」，需自建页面并展示目标 Host 版本（0.3.0-rc.3）与授权范围。
12. **真实用户环境可能不同**：本清单仅隔离新 profile（2 bundles）的实测；真实用户 profile 可能有额外 bundles/插件，P0-01 不能替代每台 Host 的运行时插件发现。

## 7. 未测 / 未查 / 缺口（诚实清单）

- **消息/工具/审批/提问/todo/plan/文件变更/队列**：未配置模型，未触发；只有失败轮。→ 已核源码位置见 D4–D11，**未实测**。
- **模型菜单有模型时的完整 UI**（模型列表、搜索、推理等级、错误/加载态）：仅源码；空态已实测。
- **停止生成**（Esc Esc / 停止按钮）：未触发（无模型运行）。
- **文件上传/附件、@ 选中插入、/ 命令执行、技能调用**：菜单已见，未执行。
- **`/` 中 goal/plan/compact/feedback/export 的实际结果**：未执行。
- **审批 403 / 拒绝**、**401 失效页**（已配对但失效）、**429/415/5xx/断网**：未注入；仅无 Cookie 401 实测。
- **会话重命名/置顶/归档/删除/分叉/复制 ID/在应用中打开**：菜单已见，未逐项执行（避免改数据/调本机应用）。
- **工作区重命名/删除/归档所有会话/在文件夹显示**：菜单已见，未执行。
- **设置项修改后行为**：仅主题切换（浅→深）实测；其他未逐一改/保存。
- **模型/provider 保存、删除、添加**：未执行（不写凭据）。
- **插件启停/安装/卸载**：未执行；`刷新` 未点。
- **`自动化任务` 创建/模板预填/暂停/运行**：仅表单/空态；未创建。
- **右侧栏**：分栏、全屏、刷新页、`搜索文件`、`显示隐藏文件`、`新建文件夹`、`显示文件位置`、`用资源管理器打开` 未点；`选择 Shell` 未选；终端未输入。
- **登录/DeepSeek 账号/意见反馈/导入会话/上传 Session Log/生成二维码/复制链接/配对批准**：未执行（部分含凭据/外发）。
- **`@` 中其它文件（docs/notes.md 等）**、中文/空格路径、错误目录权限：未测。
- **屏幕尺寸**：只测 1440×900（部分 1414×807），未测手机宽度；本轮非响应式验证。
- **Desktop-only**：浏览器标签、Desktop 字体快捷键、`在本地打开`（web 快捷键暂不可用）等仅源码。
- **真实用户 profile 插件差异**：未查真实环境（按要求不读真实 DSH_HOME）。

## 8. 证据索引与复现

### 8.1 证据文件（`artifacts/native/P0-01/web/`）

- 截图 `NN-*.png`（编号 01–53，中间有跳号，见目录；均为本机隔离实例；01–20 为 1414×807，21+ 为 1440×900）；同名 `.text.txt`（页面 innerText，已脱敏）与 `.snap.json`（meta/overlays/controls，已脱敏）；01–13 还带 `.controls.json` + `.meta.json`。
- `50-login-401.sanitized.html`：匿名 401 登录页 HTML（已脱敏）。
- `inventory.json`：机器可读汇总（**已落盘**；与本文同源；字段：meta / installed / entries=34 / shortcuts=27 / states=8 / gaps）。
- `repro/`：`run.mjs` 在另一全新隔离 runtime（`%TEMP%\dsh-native-inventory-repro`）上可重复生成的对照集（**已生成**：48 张截图 + 同名 text/snap + `dom-markers.json` + `repro-manifest.json`，共 147 文件；0 失败步骤）。
- 注意：`30-add-workspace.*`（宿主 home 目录列表）**已删除**；`27/29/31` 与 `repro/30` 截图/文本里的宿主路径已替换为 `<default-workspace>`（主证据 27/29/31 为截图后打码，repro 为截图前 DOM 替换）；全部 `.txt/.json/.html`（含 `repro/`）已跑 `tools/inventory/sanitize.mjs`；最终 strict grep 0 命中。
- `tools/inventory/` 仅保留 `run.mjs`、`sanitize.mjs`、`README.md` 与 `lib/{cdp,inspect,redact}.mjs`；探索期的 `_*.mjs` 临时脚本与 `_explore*` / `_current*` / `_snap*` 等临时产物均已删除。

### 8.2 复现（零依赖）

```powershell
# 1) 抓取/复现核心场景（全新 runtime 且无 owner-url.txt 时，run.mjs 会自己 start 隔离实例；
#    Edge headless + CDP，无 npm 依赖；自动登录 owner URL、脱敏、输出到 repro/）
node tools/inventory/run.mjs --runtime "$env:TEMP\dsh-native-inventory-repro" --out "artifacts\native\P0-01\web\repro"
# 2) 结束（run.mjs 只停它自己 start 的实例与浏览器；若手动 start 则用下面命令）
node tools/e2e/stop-dsh-web.mjs --runtime "$env:TEMP\dsh-native-inventory-repro"
```

- 说明：`run.mjs` 启动自己的隔离实例/Edge/夹具（`fixtures/demo-workspace`），走「登录 → 入职弹窗 → 欢迎 → 各菜单 → 设置 → 快捷键 → 右侧栏 → 添加工作区 → 文件/预览/终端 → 发送失败轮 → 搜索/视图 → 401 登录页」48 个场景（已实际跑通，`repro-manifest.json` 记 0 失败步骤），输出与正文同构的截图/文本/控件 JSON 与 `repro-manifest.json`。**正文引用的是本次人工交互抓取的证据（编号 01–53，在 `web/` 根下）**；`repro/` 是同一脚本可重复生成的对照集（在 `web/repro/`，同名编号但内容为独立一次运行），用于校验选择器与文案未变（若后续版本 UI 改动，以新 repro 为准）。
- `tools/inventory/sanitize.mjs` 可在抓取后二次清洗 `.txt/.json/.html`（递归，含 `repro/`；把本机路径与 `token=` 替换为占位符）。
- 环境：Node v24.15.0；Edge `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`（可 `--browser` 指定）；`--host 2.0.1.3 --port 3081`；不用 npm 包。
- 重要：不要把 `%TEMP%\dsh-native-inventory*\owner-url.txt` 的 owner URL、Cookie、token、配对码写入仓库；`run.mjs` 只在内存读取 owner URL，`repro-manifest.json` 仅记录 origin，不含 token；日志不打印 URL。

### 8.3 源码快照位置

`%TEMP%\dsh-src-rc3\<pkg>\src|lib`（DSH 0.3.0-rc.3 全量 @deepseek-ai 包；本盘点引用的路径均相对此目录）。安装在 `<本机>\AppData\Local\Programs\DeepSeek Harness`。

## 9. 给 lead 的整合建议（`docs/native-capabilities.md` 时可直接引用）

- 按本文 §3 行号做能力表：`原生支持 / 仅配置 / 官方 Web / 仅电脑 / 未验证`。
- P0 必过候选（已实测聚焦）：登录 401 与 owner 登录、空欢迎/无模型、工作区列表 & 添加（Host 目录）、会话新建/搜索/空态、Composer 菜单（模型/预设/权限/+/@//）、发送失败文案。
- 二版增量：右侧栏文件树+文档预览（P3-01/02）、终端（P3-06）、设置（P5-02）、自动化任务（P4-01）、插件管理（P6-02）。
- 不建议纳入 Web 能力的：浏览器 tab（Desktop only）、Desktop 字体快捷键、Host 本机「用资源管理器打开」、`上传 Session Log`/`导入 DeepSeek 会话` 作为默认。
- 必须在原生 UI 中显式区分：设备配对 vs Agent 审批 vs 访问模式；owner token URL 不展示。

---
*盘点人：web-inventory（产品考古员）· 2026-12-17 · 证据来自隔离实例 `2.0.1.3:3081` · 环境与脱敏见 §1/§8。*
