# DSH Remote 原生能力清单与合同登记表

> 编号：P0-01（盘点）＋ P0-02（合同）整合；P0-03–P0-07 设备结果见 §6。
> 目标安装：DeepSeek Harness **0.3.0-rc.3**（Windows Desktop，`app.asar` 内 `@deepseek-ai/*` 均为 0.3.0-rc.3）。
> 设备：HarmonyOS 7.0.0(26.0.0) 模拟器 `dsh_remote_api26`，1320×2232 @480dpi（约 440×744vp），API 26。
> 编写：lead（整合 web-inventory / contract-scout / wire-prober / platform-spike / red-verifier 的证据）；日期：2026-12-17（UTC+8）。
> **状态只按证据写**：`已实测`（落盘于 `artifacts/` 的真实请求/响应/设备日志）、`已核源码`、`未查`、`未实测`、`不支持`、`受限`。
> **能力状态**（手册 §3 词表）：`supported` / `denied` / `unsupported` / `temporarilyUnavailable` / `unknown`。没有实测依据的一律 `unknown` 或标 `已核源码`，不写成 supported。

证据来源（全部在仓库内，脱敏）：

| 文档 | 内容 |
|---|---|
| [docs/native-web-inventory.md](native-web-inventory.md) | P0-01 原 Web 工作台逐入口盘点（按钮、菜单、快捷键、条件、错误、所属插件、证据索引） |
| [docs/native-contracts.md](native-contracts.md) | P0-02 业务合同（HTTP RPC、`/api/remote.mux`、Session、历史事件、工作区、启动依赖、328 端点摘要、错误码、争议裁决） |
| [docs/native-platform-spike.md](native-platform-spike.md) | P0-03 平台能力侦察（Network Kit http/WebSocket、Asset Store Kit、WebCookieManager 的 SDK 行号事实与设备验证矩阵） |
| [docs/native-acceptance.md](native-acceptance.md) | 逐编号验收记录、问题台账、红队复核（含未通过/受限项） |
| [artifacts/native/P0-01/](../artifacts/native/P0-01/) | 基线命令输出、环境事实、设备基线截图、Web 盘点 153 件证据 |
| [artifacts/native/P0-02/](../artifacts/native/P0-02/) | `static/`（328 端点 / 129 错误码摘要）＋ `wire/`（82 checks：76 pass / 6 info / 0 fail；含真实帧样本） |
| [artifacts/native/P0-03/](../artifacts/native/P0-03/) | 设备自检证据、`spike/` 平台矩阵与 SDK 摘录、README 时间线 |

---

## 1. 环境基线（P0-01）

| 项 | 值 | 证据 |
|---|---|---|
| DSH | `0.3.0-rc.3`（`dsh-desktop`／`dsh-base`／`dsh-web-app` 等包一致） | [P0-01/environment-facts.md](../artifacts/native/P0-01/environment-facts.md)、web-inventory §1 |
| 隔离 profile | 全新 `DSH_HOME`；bundles 只有 `@deepseek-ai/dsh-base`、`@deepseek-ai/dsh-web-app`；`cordis.patch.yml: []`；无第三方插件 | web-inventory §2.1 |
| 客户端构建 | CLT 26.0.0.865；SDK 26.0.0.105 / API 26；hvigor 6.26.9；ohpm 26.0.0.630；hdc 3.2.0f；Emulator 26.0.0.402；JDK 21.0.13.1 | 同上 |
| Node | 系统 `v24.15.0`（纯逻辑测试）；activate 后 CLT `v24.14.1` | [P0-01/baseline-commands.txt](../artifacts/native/P0-01/baseline-commands.txt) |
| 设备 | 模拟器 `dsh_remote_api26`，PHEMU-FD00，HarmonyOS 7.0.0(26.0.0)，1320×2232@480dpi（≈440×744vp），4 核/4GB；hdc target `127.0.0.1:5555` | [P0-01/environment-facts.md](../artifacts/native/P0-01/environment-facts.md) |
| LAN 测试地址 | `2.0.1.3`（Host 绑定地址）；仅可信局域网 HTTP，**传输未加密** | P0-03 证据 |
| 隔离实例（本机本轮） | 3080/3081（web-inventory）、3082 被既有实例占用未动、3083/3084（wire-prober）、3090（P0-03 设备；3091 未用） | 各 README |
| 版本边界 | 相同版本不保证插件相同：真实用户 profile 可能多装插件；本清单只代表“0.3.0-rc.3 + 默认 Web profile” | web-inventory §0/§2 |

### 1.1 原 Web 已安装扩展（隔离 profile 观察）

- 默认 bundle 内的客户端插件（DOM `data-plugin` 实测）覆盖：侧栏、工作区/会话列表、对话/Composer、输入触发菜单、模型选择、Agent 预设、权限预设、右栏（文件树/文档预览/终端）、插件管理、设置、主题、快捷键、远程连接、自动化任务、目录选择（Host）。
- 随包但 **Web profile 禁用**：`@deepseek-ai/dsh-client-ui-sidebar-browser`（**仅 Desktop** 的浏览器 tab）；`dsh-tool-session-control` 等 20+ 项。
- 隔离实例 `/` 菜单可见 5 个环境自带 skills（`computer-use`、`diagnose-windows-sandbox-acl`、`dsh-doc`、`dsh-upgrade-plugin`、`office`）——来自本机环境，不代表所有用户。

> 结论：**原生二版不假设 Web 插件清单**。P0 仅依赖已锁定的业务合同（§3）；每个后续编号开始前重新核对当时安装版本的合同。

---

## 2. 原 Web 工作台能力盘点摘要（给原生排期）

完整逐项表（入口/文案/控件/条件/快捷键/错误/插件/证据）见 [native-web-inventory.md](native-web-inventory.md) §3–§7。下表是给原生二版的结论摘要。

| 领域 | 0.3.0-rc.3 Web 事实（实测/源码） | 原生二版定位 | 证据/备注 |
|---|---|---|---|
| 启动/引导 | 首次进入有“预览版说明”→ “开始使用”（登录 DeepSeek 或添加 API Key）→ 可“稍后配置”；未配置模型仍可看欢迎页/打开菜单，发送会创建会话并失败为 `处理失败 / MISSING_CREDENTIAL (llm-deepseek: no API key …)` | 原生 P0 不做 onboarding；P0-06 前只做数据链路；错误文案可沿用三层结构 | web-inventory §3.1、证据 01/02/03/42 |
| 登录（Web） | 无 Cookie 打开根 → HTTP 401 登录页（`连接到此 Host`、`输入登录令牌或链接`、`申请配对`）；**owner token URL 含 `?token=` 明文显示在 设置→远程连接** | 原生客户端**绝不展示/回传 owner token**；只走官方配对 + Remote Cookie | web-inventory §3.1 A5、§7；contract §2.8 |
| 工作区/项目 | 新 profile 自带默认工作区；“添加工作区”是 **Host 目录服务**对话框（`dsh-host-directory-picker-auto`，非手机文件选择器、非浏览器 `<input type=file>`）；侧栏/Composer 共享工作区选择器 | P1-03 原生项目树；P0 可按 cwd 分组降级；**不调用手机文件选择器** | web-inventory §3.2/§3.9；contract §6/§12.1(15) |
| 会话列表 | 按工作区显示会话；行右键菜单（重命名/归档/删除等，源码）；搜索/视图选项；`session/list` 无分页全量返回（实测 cursor 被忽略） | P0-04 只读列表（`session/list`）；P1-04 再补搜索/分页/菜单 | contract §4.1、§12.1(1) |
| 对话/Composer | 主区 hero `探索未至之境`；“选择工作区/标准模式”/模型/权限预设；`+`/`/` 触发菜单、`@` 引用；发送/停止；附件、审批、提问、Goal/Plan/SubAgent 等 | P0-05/06 仅文本 prompt + follow；其余 P1/P2 | web-inventory §3.3/§3.4；contract §4.4–4.8 |
| 消息/工具 | 消息区、工具卡、错误卡、复制、上下文注入折叠等 | P2；P0 只做最小文本事件展示 | web-inventory §3.4 |
| 右侧栏 | 工作区文件树（文档预览 Markdown/代码/文本）、终端（真实 cmd.exe/xterm）、更多工具；**浏览器 tab 仅 Desktop** | P3；P0 不做 | web-inventory §3.5、§2.3 |
| 设置/模型/账号 | 模态 4 页签：通用/模型/Agent 预设/远程连接；主题、字号、发送行为、导入/上传日志等；远程连接页有 owner 地址/二维码/设备管理 | P1+/P5；P0 只读 `session/list` 所用合同；不读 owner token | web-inventory §3.7；contract §12.1(17) |
| 自动化任务 | `main` 槽的 schedule 页面 | P4；未查 | web-inventory §3.6 |
| 插件管理 | 内置插件配置（子智能体/网页搜索/Agent 循环/终端/自动电脑操作）、实验性插件（默认关）、添加插件对话框 | P6；未查 | web-inventory §2.4/§3 |
| 快捷键 | Web 默认大量 `Ctrl+Alt+…`（与 Desktop 不同）；`Ctrl+/` 快捷键面板 | P1 之后参考；设备无键盘为主 | web-inventory §4 |
| 目录选择 | **Host 原生目录浏览器**（页面内对话框，经 Host 目录 RPC）；手机端无法复用手机文件选择器 | 原生 P1-03 需 Host 目录接口；P0 不碰 | web-inventory §3.9；red-verifier 提醒 |

**关键观察（对原生的约束）**

1. 原 Web 是“单页壳 + 插件槽”；**原生不是复刻 0.3.0-rc.3 Web DOM**，而是直接走已锁定的 HTTP/WS 合同；启动**不需要加载 Web、不需要 DOM 注入**（contract §7）。
2. 未配置模型时 Web 的发送失败路径（`turn/end{kind:'error'}`）是隔离环境里唯一真实模型结果；**真实 assistant 完成/Tool/审批需有模型的已授权测试环境**（P0-06 前置，见 §7）。
3. 远程登录 = **owner 全权**（默认只有 owner principal）；没有只读角色，写能力边界靠原生 UI 约束与版本校验，不靠“假只读”。
4. 原生 UI 必须区分：**设备配对（Remote Cookie）** / **Agent 审批** / **访问模式**；owner token 与 Cookie 不进页面状态、URL、日志或回放样本。

---

## 3. 合同登记表（复制自手册 §3，按读/写/流展开）

> 约定：`R` 只读、`W` 写、`S` 流。方法名均为 `POST /api/<namespace>/<method>` 的 `<namespace>/<method>`。
> 证据状态：**设备实测**＝真机/模拟器上的 App 调用；**wire 实测**＝`artifacts/native/P0-02/wire/run-summary.json` 的 pass check（82 checks）；**已核源码**＝rc3 快照行号（contract 文档）；未列者未查。
> 所有 RPC 的权限均为 **owner**（唯一登录 principal）；所有请求均需同源 `Origin`/`Host` 栅栏与 Remote Cookie（`dsh-remote-*`）。

| 功能 | 类 | 真实方法 / 路径 | 合同要点（参数、结果、可空） | 证据状态（2026-12-17） | 原生入口 / 降级 | 超时 / 取消 / 重试 |
|---|---|---|---|---|---|---|
| 登录探活 | R | `HEAD /`（也支持 `GET /`，但 Web 首页需加载） | 有 Cookie→200；无/坏 Cookie→401；Host/Origin 栅栏失败→403。带 `Cache-Control: no-store` 可避免缓存 | **设备实测**（P0-03：200 / 401 / 403 注入）；wire 实测（200/401/403 边界） | `NativeHttp.headRoot` → `NativeSessionSdk.probe`；401→失效回配对；403→提示信任问题不清凭据 | 6s 超时；只读可重试；403 不自动重试 |
| 只读 RPC | R | `session/list` | args **`{_request:{}}`**（必填键 `_request`，多/少键→200+`gateway/arguments-invalid`）；返回 `{items:[…]}`，无分页/无 nextCursor，按 `updatedAt` 降序；items 字段 `sessionId,updatedAt,running,blank,agentAvailable,projections{kind,asOfSeq,values{…}}`，`title` 可空/缺省；`cwd` 可缺（冷会话）；`formatStatus?` | **设备实测**（P0-03：200, 0 会话）；wire 实测（`_request` 正误、cursor 忽略、排序）；已核源码 | `NativeSessionSdk.listSessions` → `parseSessionListValue`（纯 TS 单测） | 15s 超时；只读可重试；不建议对 100+ 会话高频全量轮询（未测规模） |
| 只读 RPC | R | `session/events`（`session/page` deprecated 同实现） | args `{request:{address:{kind:"session",sessionId},throughSeq?,beforeSeq?,maxMessages?,turnWindow?}}`；默认 `maxMessages=50`；返回 `{cursor,records:[{type:"event",event}],hasMore}`；`hasMore` 多页边界**未实测** | 已核源码＋wire 实测（空会话 cursor:2/records:3；一轮后 cursor:18/19）；**设备未测** | P0-04 历史读取 | 只读可重试；分页算法 §4.3 |
| 只读 RPC | R | `session/state`（另有 `session/wait`；流 `session/observeState` / `session/observeEvent` / `session/observeProjections`） | `state`：`request:{sessionId}`；返回 `{cursor, running, queue, pendingInput, …}`；待审批/待输入需 `session/wait` 或轮询（`pendingInput` 变化不推 observeState）；空闲时 queue=[]；`session/wait` idle 立即返回 | 已核源码＋wire 实测（state cursor 2→18）；**设备未测** | P0-04/06 状态回读 | 只读可重试；`session/wait` 可重复 |
| 写 RPC | W | `session/create` | `request:{workspaceId? | cwd? | sessionId? | agentPreset?}` → `{sessionId}`；无 sessionId 时**不可自动重试**（会重复建会话） | 已核源码＋wire 实测（create 成功，workspaceId/cwd 路径）；**设备未测** | P0-06 新建测试会话 | 无超时重发；失败先 `session/list` 回读 |
| 写 RPC | W | `session/prompt` | `request:{requestId,sessionId,mode:"queue"|"steer",content:[{type:"text",text}|…],clientTimeZone?}` → `{accepted:true}`；`requestId` 持久化在 `user/message.source.rpcId`；**同 requestId 重发不重复入队（wire 实测）**；空 content 仅特定续跑；admission 可能长时间挂起 | 已核源码＋wire 实测（accepted、幂等、事件序列 seq 3..18、4 条 user/message 中仅 1 条 `source.kind=user`）；**设备未测** | P0-06；禁止自动重发写操作，仅用户显式重试复用同 requestId | 只读超时；写回执丢失→回读 `session/events`/`state`，无法确认显示“结果未知” |
| 写 RPC | W | `session/cancel` | `request:{sessionId}` → `{accepted:true}`；只对已附着 live agent 有效，否则 `session/not-found`；keepInbox；**idle 时也 accepted 且 state 不变（wire 实测）**（不能当停止成功）；**running 中取消未实测** | 已核源码＋wire 实测（idle 分支）；running 分支**未实测**（需模型运行） | P0-06 停止；回读 state | 写操作；不自动重发；取消后以 state 回读为准 |
| 多路流 | S | `session/control`（WS `/api/remote.mux`） | 无参数 `{args:{}}`；首帧 `{type:"baseline",value:{projections:{sessionId:{asOfSeq,values}}}}`（空 home 为 `{projections:{}}`）；后 `{type:"projection",sessionId,seq,changes:[{key,val}]}`（val 为完整新值）；baseline 只含 live 会话 | 已核源码＋wire 实测（baseline asOfSeq 2；14 projection；空 home baseline）；**设备未测（P0-05）** | P0-05；需 WS | 连接级；cancel 一逻辑流不影响其它流；断线后新 snapshot |
| 多路流 | S | `session/follow` | args `{request:{address,activate?,assistantStream?,maxMessages?,turnWindow?}}`；首帧 `{type:"snapshot",header,cursor,records,hasMore,projections,assistantStream?}`（header.version=4；实测 7 键）；后续 `{type:"event",event}`（seq 严格 +1）、`{type:"assistant-stream",frame}`（start/chunk/end）；Web 实际 `activate:true,assistantStream:true` | 已核源码＋wire 实测（snapshot/event/assistant-stream start；双 follow 并发；cancel 一静默、另一继续；heartbeat）；**设备未测（P0-05）** | P0-05/06 主订阅 | 无重放/续传；断线后新 snapshot；cancel 不发 error/end；`assistant-stream` 无 seq，仅临时增量 |
| 多路流 | S | `$events`（WS mux） | 首帧 `{type:'ready',clientId,host:{home}}`；用于 P1 通知；需 owner；waterfall 回复未查 | **已核源码；未实测** | P1 通知/审批；P0 不用 | — |
| 多路流 | S | `workspace/follow` | 无 HTTP 版本（contract §12.1(15)）；`payload.args={}`；首帧 baseline `{items,archivedSessionIds,pinnedSessionIds}` 已 wire 实测（P1-04d：2 项目、archived/pinned `[]`；归档后新连接 archived `[target]`；恢复后 `[]`）；P1-03c 已消费 `items/title/path/sessionIds/pinnedSessionIds` 组官方项目树（B→A、成员顺序、未分组、pin 优先排序仅单测）；P1-03c 新建后成员回读由 `workspace/follow` 状态提供（未见原始 upsert 帧日志）；P1-03d 以 fresh baseline 回读项目 create/rename/insertBefore/delete 后的 title/path/顺序/消失（8 份 Host 快照：alpha 前插、改名、B→alpha→A、alpha→B→A、删除回 B→A；24 行全程 byte-identical）；增量帧仍未逐帧抓包 | **baseline 已 wire 实测（P1-04d/P1-03c/P1-03d）；增量帧未逐帧抓包（仅合同+单测+成员/项目回读间接观察）** | P1-03c 已接入项目树/未分组；P1-03d 已 wire 实测项目 create/rename/insertBefore/delete + 空项目组默认展示；pinSession/unpinSession/归档项目/会话排序仍未做；`pinnedSessionIds` 非空仅单测 | — |
| 项目/会话 | R/W | 项目清单只经 `workspace/follow` 流（无 HTTP list）；写：`workspace/create`、`workspace/rename`、`workspace/delete`、`workspace/insertBefore`、`workspace/initializeDefault`、`archiveSession`/`unarchiveSession`/`pinSession` 等 | P1-03c 已 wire 实测 `session/create {request:{workspaceId}}`：新会话前插进目标项目 `sessionIds`（B 2→3，Host 24），`{workspaceId}` 与 `{cwd}` 互斥；`WorkspaceView` 字段是 `title`（不是 name）+ `path`（不是 cwd）+ `sessionIds`；baseline `{items,archivedSessionIds,pinnedSessionIds}`；新项目前插。`session/list` 无 workspaceId/归档/置顶字段。P1-04d：`workspace/archiveSession` / `unarchiveSession` 已 wire 实测（`request:{sessionId}` → `{archivedSessionIds}`）；P1-03d：`workspace/create {request:{path}}`（注册已存在目录；created:true 前插、空项目组可见）、`workspace/rename {request:{workspaceId,title}}`、`workspace/insertBefore {request:{workspaceId,beforeWorkspaceId?}}`→`{workspaceIds}`、`workspace/delete {request:{workspaceId}}`→`{deleted:true}` 已 wire 实测；`workspace/invalid-path` 拒绝实测；`workspace/name-conflict`/`not-found` 未设备注入；其余写仅源码、未测、不调用 | **已核源码；P1-04d 归档/恢复 + P1-03d 项目 create/rename/insertBefore/delete wire 实测（其余写未测；P1-03d 仅 invalid-path 拒绝设备注入）** | P1-03/P1-03d 项目管理；P1-04d 归档/恢复；P0 可按 cwd 分组降级，不显示项目树 | 除已实测 archive/unarchive 与项目 create/rename/insertBefore/delete 外未知写能力关闭；单次显式 RPC + fresh baseline 回读，不自动重试 |
| 对话 | R/W | 历史/发送/停止 | 见 `session/events`、`session/follow`、`session/prompt`、`session/cancel`；工具调用/审批/提问属 P1/P2，**未实测**（无模型 key，隔离环境无 assistant/message/tool） | 部分已核源码＋wire；工具/审批未实测 | P0-06 最小文本；工具只读 P2 | 写操作禁止自动重发 |
| 右栏/设置/插件 | R/W/S | `settings/describe`、`models/catalog`、插件接口等 | 未查；`settings/describe` 可能含敏感配置（服务端会 redact，但原生不展示/不缓存凭据）；`credentials/*` 绝不调 | **未查**（P1 前另立编号） | P1+/P5/P6；P0 不读 | — |

### 3.1 端点 / 错误码摘要（P0-02 静态证据）

- **328 个远程端点**（52 包，57 namespace），完整紧凑清单：[artifacts/native/P0-02/static/endpoints-summary.json](../artifacts/native/P0-02/static/endpoints-summary.json)（149,541 B；无凭据、无完整 schema）；生成脚本 `extract-endpoints.cjs`（可 `--full` 复现 1.6 MB schema，不入库）。
- **129 个错误码**：[error-codes-summary.json](../artifacts/native/P0-02/static/error-codes-summary.json)（18,436 B）。
- **HTTP 业务失败 ≠ 非 2xx**：业务失败一律 HTTP 200 + `result.ok=false`；4xx 只有栅栏/认证/媒体类型/JSON 语法/路由层。
- 关键错误码：`gateway/arguments-invalid`（args 键不符）、`gateway/input-invalid`、`gateway/bad-request`、`gateway/internal`、`gateway/invocation-unavailable`、`gateway/signature-invalid`（流/非流载体错）、`gateway/protocol`（item-after-end 等）、`gateway/uplink-overflow`（单流 inbox 262144 B）、`session/not-found`、`unauthorized`（401）、`forbidden`（403）、`not found`（404）、`content type must be application/json`（415）、`body is not JSON`（400）。
- **wire 实测 82 checks：76 pass / 6 info / 0 fail**（第二批 21:56:29–21:57:07；第一批 `ws-deflate-negotiation` fail 是探针 inflate 缺陷，已修复并重跑；详见 [wire/README.md](../artifacts/native/P0-02/wire/README.md) 与 [FINDINGS.md](../artifacts/native/P0-02/wire/FINDINGS.md)）。

### 3.2 关键合同事实（每条都有 wire 或源码依据）

1. **HTTP envelope**：`POST <origin>/api/<ns>/<method>`，`Content-Type: application/json`；body `{"type":"client-request","rpcId":"<uuid>","method":"<ns>/<method>","payload":{"args":{…}}}`；200 响应 `{"type":"server-response","rpcId":"…","result":{"ok":true,"value":…}}` 或 `{"ok":false,"error":{"code","message","details"}}`。**`payload` 必须恰为 `{args}`**，否则 `gateway/internal`。
2. **`args` 键名 = descriptor wire 名**（`assertExactArguments` 严格）：`session/list` → `_request`；其余 session 多为 `request`；`session/control` 无参数 `{}`。多/少键 → `gateway/arguments-invalid`（200 业务失败）。
3. **WS `/api/remote.mux`**：单条物理 WS；只文本 JSON 帧；二进制→1003，非法 JSON/重复 open→1008；client→host `open`/`item`/`end`/`cancel`，host→client `item`/`error`/`end`；`cancel` 正常静默；未知 streamId 丢弃；无重放；ping 每 2s，连续 2 次无活动→terminate（TCP 断，无 close 帧）；单流 inbox 262144 B；连接 outbox 1048576 B（未实测）。
4. **deflate**：客户端不 offer → 无扩展、全未压缩；offer → 服务端回 `permessage-deflate` 并压缩 ≥1024 字符 frame（wire 已成功 inflate）。**设备端必须抓实际握手**（P0-05）。
5. **`session/list` 无分页**：`_request.cursor` 被忽略；返回全量按 `updatedAt` 降序。
6. **`requestId` 幂等**：同 requestId 重发不会重复入队（wire 实测）；仅用于用户显式重试/回读确认后的再次提交，**不是自动重试许可**。
7. **启动不依赖 Web/DOM**：`session/list` + `session/events`/`session/state` + `session/follow` + `session/control` 都有非 DOM 路径；`window.__DSH_BOOT__` 等只是 Web 启动数据（contract §7）。
8. **401 vs 403**：401 停重连、走失效/重新配对；403 是信任/来源问题——提示、**不清凭据、不循环配对、不自动重发写**。
9. **重定向**：原生 HTTP 必须 `maxRedirects:0`（不跟随）；3xx 未实测（platform-spike H-D）。
10. **同主机不同端口**：Remote Cookie 名含 authority 的 hash；A 端口 Cookie → B 端口：HEAD 401 / RPC 401 / Origin 失配 403 / Host/Origin 同时改 3084 + A Cookie 仍 401（wire `05-isolation.json`）。原生凭据按完整 origin 存（Asset alias = hash(origin) + metadata 精确比对，单测）。
11. **配对 HTTP 路线**（P0-03 延续既有 `PairingApi`）：`POST /pairing/request` → owner 批准 → `POST /pairing/status` → `Set-Cookie dsh-remote-*`（30 天；HttpOnly; SameSite=Strict; Path=/）；细节见 contract §2.8 与 wire `01-pairing.json`。
12. **不支持的调用**：`OPTIONS` 预检（404）、`GET/HEAD /api/...`（404）、不存在的端点（404）、流走 HTTP 或一元走 mux（`gateway/signature-invalid`）。

---

## 4. 启动数据依赖（结论：无 DOM 依赖）

- 原 Web 首屏（`window.__DSH_BOOT__` 等）只是 Web 插件图启动数据；**原生 P0 不读取任何页面注入**（contract §7）。
- 原生最小启动路径建议（P0-04/05 起逐步落地）：
  1. 凭据（Asset Store，按 origin）→ `HEAD /` 探活（200）；
  2. `session/list {_request:{}}` 拿会话列表；
  3. 打开 `/api/remote.mux` → `session/control`（首帧 baseline）+ `session/follow`（首帧 snapshot）；
  4. 按 `sessionId` 读 `session/events` 分页 / `session/state` 回读；
  5. 断线：关闭旧 WS、丢弃旧 generation 回调、重开 WS、重订阅、以新 snapshot 全量替换（不续传）。
- **降级**：仅 HTTP 可用（WS 不通）时可显示 `session/list`/`session/events` 只读快照，但无实时；P0-05 失败分支按手册处理（核查设备头部/同源/协议，不改 Host 信任策略）。

---

## 5. 合同登记表使用说明（写能力门槛）

- 只有同时满足：① 有已锁定的合同与样例（wire 或源码行号）；② 有匹配测试；③ 原生入口已实现并有设备证据；④ 写操作有回读/幂等/结果未知策略，才把对应能力标 `supported` 并提供写入口。
- `unknown` / `已核源码` / `未实测` 的写能力（项目树写、重命名、归档、删除、设置、插件、终端、附件、审批、提问、Git 等）在原生中**隐藏或只读**；不得试写探测。
- 所有 P0 查询为 **owner 全权**，无方法级最小权限；产品边界=“设备是否获批 + 本地注销/撤销”。
- **安全红线**：Cookie/owner token/配对码/真实用户数据/未脱敏流量绝不入库；证据脱敏见各 README。

---

## 6. P0-03 设备实测回填（认证与 HTTP）

> 完整记录、时间线与命令见 [docs/native-acceptance.md](native-acceptance.md) P0-03 与 [artifacts/native/P0-03/README.md](../artifacts/native/P0-03/README.md)。设备：模拟器 API 26；DSH 0.3.0-rc.3 隔离实例 `http://2.0.1.3:3090`。

| 项 | 结果 | 证据 |
|---|---|---|
| 配对批准后先保存凭据（不依赖旧 Web 页） | ✅ `credential saved: origin=http://2.0.1.3:3090 persisted=true`（Asset Store，非内存降级） | hilog 摘录（P0-03/README）、`ui-13`/`p03-03` |
| `HEAD /` 同源 + Cookie | ✅ HTTP 200；`session/list` 200 · 0 会话 · 104 ms | `ui-13-native-ready.txt`、`p03-03-ready-fixed.jpeg` |
| 冷启动恢复 | ✅ force-stop 后新 PID：`credential loaded … persisted=true`（21:51:17.676 → ready 21:51:17.753）→ 最终 B4 上 21:55:03.169 同样 `loaded persisted=true` | `ui-17`、`p03-05-401-connect.jpeg` 前的时间线、`hilog-excerpt.txt` |
| 401（轮换 DSH_HOME/签名密钥后旧 Cookie） | ✅ HEAD 401 → `phase=unauthorized` → 1.4s 后自动 `credential cleared` → 连接页“登录状态已失效，请重新申请配对以继续。”；重新配对后 ready（新 loginTag/代次） | `ui-17→18→19`、`p03-05-401-connect.jpeg`、`p03-06-repaired-ready.jpeg` |
| 403 故障注入（跨站 + 不带 Cookie 的 HEAD） | ✅ HTTP 403 → `phase=forbidden`；提示来源/信任问题，**不清凭据、不循环配对、不自动重试**；点“恢复正常校验”→ ready，凭据/登录隔离标识/代次不变 | `ui-15`、`ui-28`、`ui-30`、`p03-04-fault-403.jpeg`、`p03-11-recovered-from-403.jpeg` |
| 离开 → 继续上次会话（凭据保留） | ✅ 离开不改凭据/登录标识；继续 → 新代次 ready | `ui-31..33`、`p03-12-reenter-after-leave.jpeg` |
| 本地退出登录 → 冷启动 → 重新配对 | ✅ `credential cleared`；连接页无“继续上次会话”；冷启动不自动进入；重新配对成功 ready | `ui-34..40`、`p03-13/14/15` |
| 同主机不同端口隔离（**设备端未单独实测**，见 §7） | ⚠️ 单测 alias 不同 + origin 精确比对；wire 实测同 Cookie 换端口 401/403；设备端仅单 origin 全流程 | `tests/unit/connection.test.ts`；`wire/05-isolation.json` |
| 跨源重定向 | ⚠️ 未实测（`maxRedirects:0` 已按 API 23+ 设置；3xx 行为见 platform-spike H-D） | platform-spike 矩阵 |
| 两模式切换（native ⇄ Web） | ✅ 原生→Web：共享凭据 store 注入 ArkWeb cookie 成功（无旧 Web 页预先保存）；Web→原生：确认对话框、代次递增、ready | `p03-07-web-mode.jpeg`、`ui-19..26`、`p03-10-back-to-native.jpeg` |
| 日志/Preferences 暴露面 | ✅ 设备 hilog 只打印 origin / persisted 布尔；无 Cookie 值；Preferences 仅非敏感偏好；证据扫描无凭据 | P0-03 README 扫描记录；red-verifier 复核 |

---

## 6.1 P0-04 设备实测回填（会话只读）

> 完整记录、时间线、命令见 [artifacts/native/P0-04/README.md](../artifacts/native/P0-04/README.md)；
> 夹具/Host 真相 [fixtures/findings.md](../artifacts/native/P0-04/fixtures/findings.md)；Web 对照 [web/web-compare.md](../artifacts/native/P0-04/web/web-compare.md)（73/73）。
> 隔离实例 `http://2.0.1.3:3092`（真实模型夹具）；最终 HAP `7C96BDB8…`（1,841,052 B，22:27:37）；模拟器 API 26。验收结论以 [native-acceptance.md](native-acceptance.md) P0-04 为准。
> 交付提交 `f153d1c`（`feat(native): P0-04 read-only session list and history`，22:50）；**红队复核：部分通过（有保留）**（§4B；DATA-05/06 为替代口径，未勾选）。

| 项 | 结果 | 证据 |
|---|---|---|
| 只读会话列表（`session/list`，无分页） | ✅ 设备冷启动 → 5 条（S_B > S_TOOL > S_MULTI > S_BLANK > smoke）；标题/`updatedAt`/完整 sessionId/`空对话`/`冷会话`；空态“暂无会话”在 3093 空 profile 上实测 | `device/ui-01`、`ui-11`、`ui-12`；`p04-01/11`；`fixtures/session-list.json` 20/20 |
| 同名目录 / 两工作区 | ✅ `a\same-name` 与 `b\same-name` 并列不合并（cwd、workspaceId 不同）；Web 分组 b→a→未分组，不按名字合并 | `device/ui-01`、`ui-10`；`web/web-compare.md`；`fixtures/session-list.json` |
| `session/events` 多页 / 边界 | ✅ 设备页大小 6：S_MULTI 22 事件（用户 3/助手 3）→“加载更早”→ 46 事件（4/4）/2 页到底；S_TOOL 19→27；`throughSeq` 固定、`beforeSeq` 前插无重无漏；Node 分页 39/39（maxMessages 1..12/22/50、throughSeq 越界→`gateway/bad-request`、`beforeSeq:0`、turnWindow{2,2}） | `device/ui-02/03/07/08`；`fixtures/pagination-checks.json` 39/39；`tests/unit/history.test.ts` |
| 历史渲染（合同 §5） | ✅ 4 轮 user/assistant 逐字一致；`read notes.txt` → `工具调用 · read` + args + `工具结果 · read`（含 nonce，isError=false）+ 思考 + 回答；Host 注入的 3 条 user/message 不渲染只计数；S_BLANK 空态；未知块占位/未知事件隐藏（unit） | `device/ui-03/07/08/09`；`web/web-tool*.png` \| `txt`；`web/web-multi.png` |
| 空对话 | ✅ S_BLANK `blank=true`、0 human/assistant、5 事件（初始化 4 + Web restore end-seed 1）；设备“此会话还没有消息”；无假消息 | `device/ui-09`；`web/web-blank.png`；`fixtures/fixtures-manifest.json` |
| 已删除会话（DATA-05） | ⚠️ **有保留**：rc.3 Web **无删除入口/端点**（仅归档）→ 以“停 Host→删隔离存储 2 文件→重启”替代；`session/list` 不含、`session/events` HTTP 200 `session/not-found`；设备陈旧行点开显示“会话不存在”→ 返回并刷新 → 5 条 | `device/ui-04/05/06`；`fixtures/delete-check*.json` 16/16、12/12；`device-delete-demo.json` |
| 与 Web 对照（DATA-06/08） | ✅ 73/73：ID/cwd/title/顺序/4+4 文本逐字/工具调用+结果/空态；`session/list` 无“最近消息文本”字段 → 以 updatedAt/顺序 + events/Web 气泡对照（非只比标题）；S_B 仅侧栏/hover 未开正文 | `web/web-compare.json` 73/73；`fixtures/fixtures-manifest.json` |
| 只读性（DATA-09） | ✅ 纯 RPC 读 13 次前后 6 目标 + 5 共享文件 sha/size/mtime 不变；设备 UI 操作前后 5 个会话文件 0 变化；**Web 打开冷会话**会由 Host 追加 `session/end-seed {}` restore marker（非消息/非 native 写；`dsh-session-store/src/index.ts:271-281`） | `fixtures/readonly-proof.json`；`device/readonly-device-check.json`；`fixtures/post-web-state.json` 18/18 |
| 脱敏/日志 | ✅ hilog 53 行只含 origin/phase/status/count/elapsedMs/persisted；无 Cookie/token/配对码；fixtures 扫描 32 文件 50 字面量 0 命中，web 54 文本 0 命中 | `device/hilog-excerpt.txt`；`fixtures/leak-scan.json`；`web/leak-scan.json` |

**P0-04 未证/受限**：① DATA-05 原文“经官方 Web UI 删除”在 rc.3 不可构造（Host 文件删除 + 设备刷新演示）；② `session/list` 无最近消息文本；③ Web 打开冷会话有 restore marker 写入（对只读证明的时间点要求）；④ 设备端未见 `gateway/*` 等错误 UI（仅 `session/not-found`）；⑤ `turnWindow` 仅 Node 证据，App 未用；`surfaceOp:'replace'`、subagent/附件/`workspace/follow` 未测；⑥ S_B 未 Web 正文打开；⑦ 模拟器非真机；单模型/单实例、页大小固定 6；⑧ 隔离 profile 用本机 provider `np/vigo-dsv41-flash`（`NP_API_KEY` 引用仅 `%TEMP%`，8 轮 prompt，可能计费）。

---

## 6.2 P0-05 设备实测回填（实时流 WebSocket）

> 完整记录、时间线、命令见 [artifacts/native/P0-05/README.md](../artifacts/native/P0-05/README.md)；真实 Host 参考/prompt 助手 [REFERENCE.md](../tools/native-p05/REFERENCE.md)；同源 mock [MOCK.md](../tools/native-p05/MOCK.md)；纯 reducer 回放 `reference/reducer-replay.json`（38/38）。
> 隔离实例 `http://2.0.1.3:3092`（真实模型，`%TEMP%\dsh-native-p04`）；**最终 HAP `F73017A2E1E4D6A9E0E13C80C2231AD8C7DAA9EAE3F6DA5EAD2FA1975C5140EE`**（2,126,368 B，23:12:25；设备 `updateTime 1797520345539` = 23:12:25.539 +08）；模拟器 API 26。最终 HAP 的 MUX-01..07 证据在 `artifacts/native/P0-05/device/final/`；早期 3 次构建为长对话/迭代补充（README §2）。
> 交付提交 `e5e2629`（`feat(native): P0-05 native mux websocket stream probe`，23:20）。**红队复核：通过（有保留）**（23:27，§4C；`artifacts/native/P0-05/red-audit/review.md`；**MUX-06 记 `受限`**；无 must-fix；按 §0.3 前置 P0-03/P0-04 仍部分通过、**不升级前置**，故 workspace 暂不勾选；验收记录以 [native-acceptance.md](native-acceptance.md) 为准）。

| 项 | 结果 | 证据 |
|---|---|---|
| MUX-01 握手（101 / Cookie / Origin / 扩展 / 子协议） | ✅ 同源 `/api/remote.mux` → **101**；响应头仅 3 个：`connection, sec-websocket-accept, upgrade`；`Sec-WebSocket-Accept` 存在；**无** `Sec-WebSocket-Extensions` / `Sec-WebSocket-Protocol` / `Set-Cookie`。mock 握手记录：`hasCookie=true,cookieCount=1,cookiePrefixDshRemote=true,cookieName="dsh-remote-*",hasOtherCookie=false`；`origin="http://2.0.1.3:3092"`、`host="2.0.1.3:3092"`、`originHasPort=true`、`originAuthorityEqualsHost=true`；`hasUpgrade/Connection/SecKey=true,secVersion=13`；客户端帧 masked；无 Cookie 值/Key 值入库 | `device/final/01-real-connect-snapshot.txt`、`13-mock-connect.txt`；`mock/final-state-01-after-connect.json`（handshakes[0]）；`final/hilog-excerpt.txt` |
| MUX-02 101 后业务数据 / 首快照 | ✅ 101 后 **2 ms** 收到首个可解码文本帧（control baseline 2231 B），随后 follow 快照 `cursor 66/records 67/hasMore false/title「P0-05 实时流会话」`（Host 重启后）；构建 2 空会话首快照 `cursor 3/records 4` 与 `s-stream.json before` 一致。第 8 轮设备：`cursor 66→77, records 67→78, event 11, assistant 7(start1/chunk5/end1), revision 7, 文本 4「实时流八」, committed@75` = prompt 输出 `range [67,77], user 71, assistant 75, stateAfter.cursor 77`；第 9 轮 → `cursor 85/records 86/event 8/assistant 14/revision 14/文本 8「实时流八实时流九」/@83` = `[78,85]`。S_REF 真实帧回放 reducer **38/38** | `device/final/01/03/05/24`、`p05-F01/F03/F05`；`reference/device-s-stream-round-8/9.json`；`reference/reducer-replay.json`、`s-stream.json`、`s-ref-frames.json`；`tests/unit/stream.test.ts` |
| MUX-03 生命周期 / 错误 / 取消 / 结束 / 关闭码 | ✅ 打开→快照→增量→取消（真实 Host 取消后无 error/end；B 冻结 A 继续；mock +200 ms 迟到 item 被忽略=1）→服务端 `end`（mock/end）→错误 `session/not-found`、`gateway/invocation-unavailable`、`mock/error`；重复 streamId → 整条 WS **1008** `invalid Remote stream request`；客户端 close **1000** `p05-leave`；mock close **1001** `mock peer left` / **1008** `mock policy`；pong 超时传输断 `code=0 The link is down`；同视图重连成功（新快照 85/86、计数归零） | `device/final/04/05/06/07/10/11/12/16/17/18/19/20`；`mock/final-state-02/04/05/06`；`ui-13a..14b`（构建 2） |
| MUX-04 并发两流 / 取消隔离 | ✅ 最终 HAP 真实 Host：A+B 同开，同一第 8 轮两流均 `77/78/11 events/7 assistant/rev7/文本4/@75`（各自独立计数）；取消 B → 第 9 轮 A `85/86/19 events/14 assistant/rev14/文本8/@83`，B 冻结 `77/78/11/7/4/@75`（`cancelled`，迟 0）；control 18 projections（60 变更）；`文本帧 72`。mock：开 B→两流推进→取消 A（late 1 忽略）→B 继续、control 继续（`activeStreams=[control,followB]`） | `device/final/02/03/04/05/14/15/16`；`mock/final-state-02`；`ui-13b/14b`（构建 2） |
| MUX-05 帧形态 / 限制 / 心跳 / 关闭码 | ✅ 全文本 JSON；mock binary（175 B payload/177 B 帧）→ `二进制 1` 标记协议异常、不解析、socket 仍可用；`mock/large` 64/256/1024 KB → 文本帧 65,630 / 262,239 / **1,048,672 B** 全成功、`maxTextBytes=1,048,672`、malformed/unknown=0；真实 Host 连接存活 33 s/145 s 持续收帧；`--no-pong`：t=5009 ms 客户端 Ping 收到无 Pong（`pongsSent=0`）→ t=9039 ms 传输断开（activeConnections 0）；设备 close 0 link down + error 200/0、计数冻结 18、不崩 | `device/final/17`、`21`、`22`；`mock/final-state-03/07`；`mock/node-selftest.json`（27/27）；`ui-01..03`、`ui-15` |
| MUX-06 压缩协商 | ⚠️ **部分**：设备未 offer（Network Kit 不暴露 permessage-deflate）→ 响应无 `Sec-WebSocket-Extensions`，全程未压缩文本 JSON（含 1 MiB 帧）可工作；**压缩协商成功（压缩帧）/协商失败降级未在设备触发**。mock 自测：客户端 offer deflate → mock 不回扩展 → 未压缩仍工作；真实 Host deflate 仅 P0-02 Node wire 验证 | `device/final/01/13/17`；`mock/node-selftest.json`；`docs/native-contracts.md` §3.1；P0-02 `wire/04-mux.json` |
| MUX-07 鉴权边界 | ✅ 无 Cookie 独立探测 → `error code=200 data=401`；`supportOriginPort=false` → `error code=200 data=403`；**均未 101、未开业务流**（`已发 6` 不变），主 WS 仍已连接（`文本帧 74`），之后仍可继续/重连；WS URL 仅由 origin 派生、Cookie 仅从该 origin 的凭据 store 取、`proxy:'no-proxy'`、不手写 Origin/Host | `device/final/08-real-auth-nocookie.txt`、`09-real-auth-origin.txt`、`p05-F09-auth-boundary.jpeg`；`final/hilog-excerpt.txt`（data=401/403）；`NativeMuxClient.ets` |
| 恢复 / 重启 | ✅ 1008 关闭后同视图重连（新快照 85/86、rev14、`文本帧 2/已发 2`）；停 DSH→mock→重启 3092 后列表刷新 7 条（23:17, 50 ms）→重连快照 85/86→Host restore `end-seed` seq 86→86/87（既有 `activate:true` 语义）；旧事件不进入新连接 | `device/final/11/23/24`、`p05-F23/F24`；`ui-41/42` |
| 纯逻辑 / 单测 | ✅ `node --test tests/unit/*.test.ts` **55 pass**（47 既有 + 8 新：follow snapshot/event/assistant-stream/control/UTF-8）；`stream.ts` 严格校验非法值；真实 S_REF 帧回放 **38/38**（follow 25/26、22 events、14 assistant、rev 14/gap0、文本「流参考一流参考二」、committed@23；control 1 baseline/22 projections/45 changes） | `tests/unit/stream.test.ts`、`artifacts/native/P0-05/reference/reducer-replay.json` |
| 脱敏 / 日志 | ✅ hilog 61 行（`DshRemoteMux` 51 + `DshRemoteNative` 10；22:56:06–23:17:58）只含 code/count/布尔/毫秒；无 Cookie/token/配对码/owner-url/帧文本；mock state 仅 `cookieName` 掩码/布尔；`artifacts/native/P0-05`+`tools/native-p05` 扫描无凭据值 | `device/final/hilog-excerpt.txt`；`mock/final-state-*.json`；README §6 |

**P0-05 未证/受限**：① MUX-06 压缩协商成功/失败路径仅 mock+Node 参考，设备不 offer、全程无压缩；② 只测到 1 MiB 单文本帧（>1 MiB/100 MiB 上限未压测；原生未设自定义帧上限）；③ 服务端畸形 JSON/未知 value/未知 streamId 帧仅单测，未在设备注入（设备 `unknown/malformed=0`；mock 迟到帧走 cancelled 丢弃路径）；④ 真实 Host 未观察到 `end` 帧（无限流；`end` 仅 mock；真实 Host 的 1000/1001/1008/error 已测）；`1003/1009/1011/4000/4002` 未触发；⑤ control 的 projections 基线数量随 Host 进程缓存变化（新进程 0/1 个，旧构建首连 6 个），未逐项对账控制投影值；⑥ 模拟器非真机、单 origin/单实例/单 provider、无弱网/TLS/跨域；`workspace/follow`/`observeState`/`$events` 未在设备测；⑦ `--no-pong` 时 SDK 先 close(0,"The link is down") 再 error(200,0)，UI 标题被后者覆盖为「连接失败」（日志保留 close；语义仍为传输断开）；⑧ `follow(activate:true)` 对冷会话的 Host `session/end-seed` restore（S_B 21→22；S_STREAM 两次 +1）为 Host 既有行为（P0-04 已知）；⑨ 4 次 HAP 构建（最终 `F730…`；早期仅长对话补充）；⑩ 11 轮真实模型 prompt 可能计费（设备 9 + S_REF 2）。

---

## 6.3 P0-06 设备实测回填（原生最小会话）

> 完整记录、时间线、命令见 [artifacts/native/P0-06/README.md](../artifacts/native/P0-06/README.md)；Host 对账 `tools/native-p06/readback.mjs`、Web 对照 `tools/native-p06/web-compare.mjs`、workspace 守卫 `tools/native-p06/workspace-guard.mjs`。
> 隔离实例 `http://2.0.1.3:3092`（真实模型 `vigo-dsv41-flash` Low，`%TEMP%\dsh-native-p04`）；**最终 HAP `1D1B121689055E52833AE665E8518C6D234131FCA6174F7C3EDD57CC7FD2F6C8`**（2,356,058 B，23:29:21.691；设备 `updateTime 1797521364861` = 23:29:24.861 +08）；模拟器 API 26。
> 交付提交 `4208d6f`（`feat(native): P0-06 native minimal session run`，23:37:03 +08）。**最终状态：红队复核：通过（有保留）**（[native-acceptance.md](native-acceptance.md) §4D、[red-audit/review.md](../artifacts/native/P0-06/red-audit/review.md)；lead 23:49 接受 RUN-03 pending 瞬态例外并永久披露；并入项：RUN-02 generation 已由 P0-07 epoch/gate 覆盖；**RUN-06 旧页未在 P0-07 覆盖 → 重开（OPEN-38；lead 2026-12-18 00:31 接受例外、永久披露，不补测）**）；收口链 `4208d6f → 1ca94f9 → 33f2079 → ecf2fa0 → 0f8215f`；docs must-fix 3 项（LOW，隔离路径披露/leak 规则/README 口径）已在 `33f2079` 修正并关闭。提交后从干净树重构建 HAP sha/size/mtime 不变（`artifacts/native/P0-06/build-check.txt`）；单测 **60 pass / 0 fail**（新增 5）。
> 主会话 `session-9d7826bc-1d21-4ae6-81bf-b7bc9c2ce625`（cwd `<TEST_ROOT>\a\same-name`）；3 条 user 发起消息 seq 8/24/32；`turn/end` seq 18 completed / 27 aborted(user) / 40 completed；cursor 40 / records 41；JSONL sha `7bfca49e9e614f3afb50257fade64b4b2c9f209df435e148a9d902ceed97c736`（42 行 / 16 帧 / 33,198 B）。另有 build1 dry-run 会话 `3e1967b5…`（已披露，非主证据）。

| 项 | 结果 | 证据 |
|---|---|---|
| RUN-01 入口/新建 | ✅ 纯 ArkUI `SessionRunView`（无 WebView）从列表选 cwd → `session/create` → `session-9d7826…`（23:29:38.838，28 ms）；Host list 出现、cwd 为测试 workspace；`session/create` 不自动重试 | `device/01-open-view.txt`、`02-created.txt`、`p06-01/02*.jpeg`；`host/readback-01-*` |
| RUN-02 订阅先于发送 | ✅ WS 101 `23:29:46.314` → 首快照 `.318`（4 ms）cursor 2/records 3/hasMore false/header cwd 回读=是；**初始窗口 0/0/0/0**；首次发送 `23:29:56.696`（晚于快照 10378 ms） | `device/03-subscribed.txt`、`p06-03*.jpeg` |
| RUN-03 唯一文本 | ✅ `P0-06-a7c31f`：requestId `571d454b…` accepted 23 ms；`user/message` seq 8 恰 1 条（rpcId 匹配、同 rpcId 条数 1、重复 0）；assistant seq 16（89 字）；`turn/end` seq 18 completed；assistant-stream 37 帧/rev 37/缺口 0；follow 19/20；readback 24/24；JSONL 21 行 sha `04d22c78…` | `device/04-first-round.txt`、`p06-04*.jpeg`；`host/readback-01-after-first.json` |
| RUN-04 第二条+停止 | ✅ `requestId d7be21f3…` accepted `23:31:05.680`（41 ms）；user seq 24；assistant seq 25 仅 reasoning（426 字，text 0）；**`turn/end` seq 27 aborted/user**；cancel POST `23:31:06.769`→accepted `.800`；停止后 1.5 s `cursor 27 / records 28 / assistant 2` 冻结；after-stop readback 29/29（停止后无事件）；随后工具轮可再次发送；无自动重发。**显示 `cancel 受理→turn/end 可见 -11 ms` 为 WS 先到/HTTP 回执后记的符号瑕疵**（停止本身生效） | `device/05-second-stopped.txt`、`p06-05*.jpeg`；`host/readback-02-after-stop.json` |
| RUN-05 只读工具 | ✅ 专用提示 → user seq 32 → `tool/call` seq 34 **read**（`p06-note.txt`）→ `tool/result` seq 35 `isError=false` 含 `P0-06-ONLY-READ-NONCE-4b9e` → assistant seq 38（619 字含 nonce）→ `turn/end` seq 40 completed；主会话唯一工具名 `read`；readback 36/36；**workspace 树哈希 `6e94eadc…` 前后不变**（2 文件 0 增删改，覆盖 dry-run+主跑） | `device/06-tool-round.txt`、`p06-06*.jpeg`；`host/readback-03-after-tool.json`、`workspace-before/after.json` |
| RUN-06 离开重开/回读 | ✅ 返回列表刷新 9 条 → 主会话标题「Identifier-only session request」→ 点开原生历史屏显示同 session（首答/长文本/「本轮已停止」/read 结果/nonce）；设备内 `session/events` 回读 cursor 40/records 41、与 follow 窗口 seq 逐项相等=是；历史视图 user 3/assistant 2/toolCalls 1/toolResults 1/hidden 31；Web 访问未新增事件。**旧页（首屏 25/41、hasMore=true、旧 16 条）未点「加载更早」→ 未在 P0-07 覆盖，重开（OPEN-38；lead 00:31 接受例外、永久披露）** | `device/07-history-readback.txt`、`08-after-back-list.txt`、`09-reopen-history.txt`、`p06-07/08/09*.jpeg`；`host/readback-04-final.json`、`05-after-web.json` |
| RUN-07 电脑端 Web 对照 | ✅ 官方 Web（headless Edge，只读）打开**同一 session**：标题一致、3 条 user 气泡与 Host 逐字一致且唯一、首答渲染文本匹配（去 markdown）、**turn 2 过程条「已停止」**、turn 1/3「已完成」、nonce 与 read 工具行在 DOM；**13/13 PASS**；访问前后 cursor 40 / JSONL sha 不变（无 end-seed） | `web/web-compare.json`、`web-state.json`、`web-conversation.txt`、`web-p06-*.png`；`host/readback-05-after-web.json` |
| Host 对账 / 状态 | ✅ 5 次 readback 全 PASS（24/29/36/38/32 项）；RPC events 与 JSONL 的 seq/type 列表逐项全等；state `active=true,running=false,queue=[],pendingInput=[]`；41 事件 = 3 基线 + turn1(3..18) + title(19) + turn2(20..27) + turn3(28..40)；user/message 6 条 = 3 user 发起 + 3 注入 | `host/readback-01..05*.json`；README §4 |
| 构建 / 单测 / 脱敏 | ✅ 单测 60 pass；提交后重构建 HAP 完全一致（1 s 605 ms，33 tasks）；作者 leak-scan 修订终扫 **946 文本 / 283 已知隔离凭据值 / 0 命中 / P0-06 高风险 0 / 16 文件含隔离或编码路径**（P0-04 同类 LOW，已如实披露：4 个 device dump + README + host readback/workspace 7 JSON + Web）；red 复核独立复扫（`leak-audit-p06-after-fix.txt`：692 文本 / 283 值 / 0 命中 / 0 高风险 / 16 路径文件） | `unit-tests.txt`、`build-check.txt`、`build-log.txt`、`leak-scan.*`、`red-audit/leak-audit-p06-after-fix.txt`、`device/hap-facts.txt` |

**P0-06 未证/受限（须保留）**：① 模拟器/单实例/单模型（`vigo-dsv41-flash` Low）；主跑 3 条 prompt（2 完成 + 1 停止轮 + 工具轮），无长会话/重复稳定性压测；② build1 dry-run（会话 `3e1967…`）中模型对裸 nonce 自动触发 **1 次 `pwsh` 只读列目录** + 2 次 `read`（命令仅 `Get-Location; Get-ChildItem -Force | Select-Object Mode,Length,Name`，sandbox 只读、workspace 哈希未变）；**主跑仅 `read`**；dry-run 的 `-fill` 追加/IME 遮挡、旧标签已留档于 `device/dryrun-build1/`，build2 修复后未重跑该会话；③ pending 瞬间未截取（accepted 23–41 ms；无独立乐观气泡，靠 rpcNote 状态 + 服务端 rpcId 对账）；④ 停止显示 `-11 ms` 符号瑕疵（WS turn/end 先于 cancel HTTP 回执）；停止轮 assistant 仅 reasoning 无正文；⑤ UI「文本增量」含 reasoning（首轮 389 vs 正文 89；停止轮 815 全 reasoning；累计 1677 vs 最终 619），最终正文以 `assistant/message`/Host 回读为准；⑥ 工具轮 assistant 最终 619 字除 nonce 外还续写了线性一致性正文（模型自发，不影响 read/result 对账、无写操作）；⑦ Web 只读 DOM/截图，`read` 工具行在折叠过程内未展开，assistant 渲染文本去 markdown 后比较；Web 未触发 end-seed；⑧ `SessionRunView` 不支持输入已有 sessionId 恢复（每次新建）；RUN-06 经列表 → P0-04 历史屏重开；**旧页未在 P0-07 覆盖 → 重开（lead 00:31 接受例外、永久披露）**；杀进程/断网/后台/重连归 P0-07；⑨ 4 个 device dump + `web-p06-conversation-top.png` 含隔离测试路径 `C:\Users\…\Temp\dsh-p0-test\native-p04\a\same-name`（测试夹具，非秘密；host readback/workspace JSON 及 Web 文本的隔离/编码路径已在修订版如实披露，read 后 P0-06 专项见 §6.3 表与 README §7）；⑩ 未做失败分支（`session/prompt` 失败、`session/cancel` 被拒、畸形/未知流界面）、审批、并发、断网/退后台/Host 重启/撤销/旧帧（P0-07）。**红队复核：通过（有保留）**（23:49 接受 RUN-03 pending 瞬态例外；must-fix 已关闭；保留项为永久披露）。

## 6.4 P0-07 设备实测回填（恢复与故障注入）

> 完整记录、时间线、保留项与命令见 [artifacts/native/P0-07/README.md](../artifacts/native/P0-07/README.md)；`tools/native-p07/truth.mjs`（只读 RPC+JSONL 多帧解码）、`compare-truth.mjs`、`revoke-device.mjs`。隔离 Host `http://2.0.1.3:3092`（`%TEMP%\dsh-native-p04`）；**最终 HAP `85304A11CD0CF683E42491DF61C1B1A4D5330917D512BEA35792825735734B46`**（2,603,472 B，00:04:04.947）；模拟器 API 26；单测 **66 pass / 0 fail**（含 `recovery.test.ts` 6 项）。
> 交付提交 `2847210`（`feat(native): P0-07 recovery and fault injection probe`，00:16:26 +08；63 files +9669/−3）；README 回填 `d99af62`；MUST 修复/lead 决定/首轮回填 `657aaff`（16 files +1943/−61，父 `6944970`）；**终审回填 `851cd42`**（`docs(native): finalize P0-07 acceptance and close review`，14 files +177/−78，父 `657aaff`，00:38:36；OPEN-39 修订并关闭 OPEN-37/39）。**红队终审：通过（有保留）**（00:37，[native-acceptance.md](native-acceptance.md) §4E、[red-audit/review.md](../artifacts/native/P0-07/red-audit/review.md)；首轮严格按 §5 字面为部分通过（有保留），保留审计轨迹）；lead 00:31 已接受 4 项例外并永久披露、不补测（REC-01 非物理回执前断网、草稿未实测、REC-07 合成、P0-06 RUN-06 旧页未覆盖→重开；不标已实测/已通过）；MUST-1/MUST-2 已修并关闭（`657aaff`）；T3 仅 A/B、T4 部分；按 §0.3 前置未收口、workspace 仍 `[ ]`。
> 最终会话 A `session-3357c086-fe03-492c-8405-0a4e006a4ee4`、B `session-bd3e1665-a45f-4645-b8da-e58b54a688d3`；list 22 条（P0-06 结束时 10 + P0-07 调试遗留 10 + 最终 A/B 2，未删；已披露）。最终设备状态：auth-expired（REC-06 撤销后）。

| 项 | 结果 | 证据 |
|---|---|---|
| REC-01 回执未知 + 发送后断网 | ✅ **有保留**：20 ms 超时注入 → `send 未确认` @00:05:41.718（rpcId `90b7b9f0…`）；立即回读 0 条；21 ms 后 follow 收到 user seq24；Host 最终该 rpcId **恰 1 条**（只执行一次）；恢复后显示「已对账：恰 1 条 → 不自动重发」；其后飞行模式真实断网 55.005 s / 6 次重试 6/6，恢复 snapshot 27/28、对账 added/missing/duplicate/lost 全 0。**非物理回执前断网** | `device/09-rec01-airplane-on.txt`、`10-rec01-recovered.txt`；`host/truth-before-rec01.json`、`truth-before-rec02.json`、`compare-rec01-A.json` |
| REC-02 流中途真实断网 | ✅ 流至 rev1047 / +2574 字时飞行模式断网（`13-rec02-cut-streaming`）；断线 13.366 s、4 次重试 984/1886/3522/6893 ms（cap 1/2/4/8；4/4）；恢复 epoch14 snapshot 35/36，assistant seq33 **1077 字**、尾与 Host 一致（sha `f2b9395d…52e857`）；对账 readback35/36 = follow35/36，lost 0 dup 0；`727d4bc9…` 恰 1 条 | `device/13..15`；`host/truth-before-rec02.json`、`truth-after-rec02.json`、`compare-rec02-A.json` |
| REC-03 退后台→回前台强制核对 | ✅ Home 后 `Ability onBackground tick=2`（00:08:12.898）；35.4 s 后回前台 `tick=3` → 强制 epoch15、重订阅、回读；35 ms 收到快照 35/36；对账 ok；**outage/recover 不增加**（保持 3/3），`回前台基线` 正确 | `device/16-rec03-foreground.txt`；`device/hilog-full.txt` |
| REC-04 切换会话 / 归属 | ✅ A 长回复 accepted 26 ms 后 1.15 s 切 B：epoch2，B 快照 cursor2/3、0 事件、无 A 内容；B 短答 11 字（`B-OK-4a7d90`）；切回 A：epoch3、快照 cursor19/20、assistant 17 **1133 字**、turn/end19 completed；回 A dump 中 B 文本命中 0；发送摘要已清空。**草稿文本输入未实测（见下）** | `device/06-switch-B.txt`、`07-B-short.txt`、`08-back-A.txt`；`host/compare-rec04-A/B.json` |
| REC-05 / REC-08 Host 重启 + 完整退避 | ✅ Host 停 122.569 s；7 次 tick：804/1609/3516/6533/13589/24837/28835 ms（cap 1/2/4/8/15/30/30；7/7）；重启后自动恢复 epoch22、快照 35/36、follow `session/end-seed` seq36、readback 36/37 ok；**users/assistants/turns delta 0**、无 rpc 重复、B 不变；另有一次校准短断网 896 ms（outage#2/recover#2） | `device/20..23`、`shot-outage-writefreeze.jpeg`；`host/compare-host-restart-A.json`、`truth-before/after-host-restart.json` |
| REC-06 身份撤销 | ✅ `deviceHub/requestLogout` → `completed` / issuer `client-remote-connection` `revoked`；撤销前 listBefore 4 台（目标+3 Edge，含本次临时 Edge）→ listAfter 3 台；WS 401 → `auth-expired`；约 18 s 后（24→25 dump）日志计数 50→50、重试冻结 1、不循环配对；truth 不变（delta 0）。**保留**：auth-expired 后连接/切会话/创建/回读按钮视觉仍可点（仅 openFresh 有 guard；未点击，无新连接）、恢复文案仍「断线中」；既有快照仍留在屏上（不再可取新数据） | `device/24-auth-expired-1.txt`、`25-auth-expired-after11s.txt`、`shot-auth-expired.jpeg`；`host/device-revoke.json`、`devices-before-revoke.json`、`compare-revoke-A.json` |
| REC-07 旧代次快照 gate | ✅ 上一连接真实快照 epoch14 → 当前 epoch15 合成投递：注入 1 / gate 丢弃 1 / 状态写入 0；cursor35/36 不变；hilog generation gate 丢弃。**合成投递非网络迟到帧** | `device/17..19`；`hilog-full.txt` |
| REC-09 断线写冻结 | ✅ retrying → 写冻结文案；点击禁用发送 id40 未产生新发送（最近 accepted 仍 00:07:40.717；`21/22` 无新 send；truth Δ0）；恢复后未自动重放写（delta 0）；恢复后仍须显式发送。草稿文本未输入（见下） | `device/21-host-outage-writefreeze.txt`、`22..23` |
| Host truth / 构建 / 脱敏 | ✅ 7 truth + 6 compare：`before-rec04→before-rec01` A/B 各 +1/+1/+1；`before-rec01→before-rec02` +1/+1/+1；`before-rec02→after-rec02` +1/+1/+1；`before-host-restart→after-host-restart` 仅 seq36 `session/end-seed`；`after-revoke` delta 0；全部 rpc 无重复、JSONL=RPC；MUST-1 修订后 leak-scan **1012 文本 / 326 已知隔离值 / 0 命中 / P0-07 高风险 0 / 路径 7 文件（6 truth x4 = 24 处 4 反斜杠嵌套完整用户路径 + scanner 自身 x3）**；red 独立复扫（1,011/1,012 文本 / 326 值 / 0 secret / 0 high-risk / 路径 7 文件）；66 单测 pass；独立 build HAP 未变 | `host/*.json`；`unit-tests.txt`；`leak-scan.*`；`red-audit/leak-audit-p07.*`；`hap-facts.txt` |

**P0-07 未证/受限（须保留）**：① **REC-01 非物理「回执前断网」**——回执未知为客户端 20 ms 超时注入（Host 已执行）；真实飞行模式断网在该轮完成后（55 s）；T4「发送回执前断网」未以物理断网覆盖；② **草稿文本输入未实测**——`Emulator -fill`/`uitest inputText` 未触发 TextInput `onChange`，`draftSummary` 保持 `A「」 B「」`；按会话草稿保留仅代码/UI 字段呈现，REC-04 草稿/T3 草稿项未实测通过；③ **REC-07 为合成旧帧再投递**，非网络迟到帧；④ **T3 仅 A/B 两会话**，无 C 待答/工具/审批、无 20 次快切/旋转/深色；T1 引用 P0-03（部分通过）、T2 工具/停止引用 P0-05/06（未新跑）；⑤ auth-expired 后非发送按钮（连接/切会话/创建/回读）视觉仍可点（仅 openFresh guard；未点击）、`recoveryText` 仍「断线中」；既有快照仍显示（不清本地内存）；⑥ 模拟器/单实例/单模型、未真机/弱网/TLS；`ifconfig eth0 down` 权限拒绝无效，断网靠控制中心飞行模式；`uitest` 手势慢使 REC-01 断网迟；`hilog` buffer 仅保留 00:07:42 后；⑦ 调试遗留 10 个会话（list 22）与 3 台 Edge 设备、1 次校准短断网 896 ms；⑧ 设备 dump 的 `%TEMP%\dsh-p0-test\native-p04\a\same-name` 为隔离 fixture 路径；**6 个 host truth JSON 的 `summary.injectedUserMessages[].text` 以 4 反斜杠嵌套含完整用户目录路径（每个 target 1 夹具+1 安装=2 处；每文件 A+B 4 处；6 文件 24 处 = 夹具 12 + DSH 安装目录 12；MUST-1，LOW 非秘密，已披露；见 [P0-07 README](../artifacts/native/P0-07/README.md) §7.6）**；⑨ **P0-06 RUN-06 旧页未覆盖 → 重开（OPEN-38；lead 00:31 接受例外、永久披露，不补测）**；`RUN-02 generation` 按 epoch/gate 已覆盖（未单独取证 `NativeMuxClient.generation` 原字段）；⑩ lead 00:31 已接受 4 项例外并永久披露；**红队终审：通过（有保留）**（首轮严格部分通过（有保留）留痕；仍非无保留；T3 仅 A/B、T4 部分；P0-07 workspace 保持 `[ ]`；P0 未完成、不得原生默认）。详见 [P0-07 README](../artifacts/native/P0-07/README.md) §7、§9。

---

## 7. 缺口 / 风险 / 下一步（截至 P0-07 终审收口）

**P0-03 已证明**：凭据受保护存储与冷启动恢复、HEAD 200/401/403 分流、只读 `session/list`、退出/离开/重新配对/模式切换、403 不清凭据不循环。
**P0-04 已证明**：原生只读会话列表 + 历史（真实夹具、空列表/空对话/同名目录/删除/分页 39/39/Web 73/73/只读）；详见 §6.1。
**P0-05 已证明**：Network Kit 同源 WS 101 + Cookie/Origin 存在性（`dsh-remote-*`、含端口 Origin=Host）、101 后 2–30 ms 业务数据、`session/control`+`session/follow` 快照/事件/`assistant-stream`（与 Host 参考/真实 prompt 逐项一致）、并发两流与取消隔离、error/end/cancel、1000/1001/1008、1 MiB 文本帧、binary 标记、心跳存活与 `--no-pong` 传输断开、401/403 栅栏（不建业务流）、同视图重连与 Host 重启恢复；详见 §6.2。**红队 23:27 复核：通过（有保留）**；MUX-06 `受限`；按 §0.3 前置 P0-03/P0-04 仍未收口（不升级前置）。
**P0-06 已证明**：纯 ArkUI 最小会话闭环（新建 → 订阅首快照先于发送 → 唯一文本 → 长文本+停止 → 只读 read → session/events 回读 → 离开重开）；Host RPC/JSONL 对账 38/38、Web 同会话对照 13/13、workspace 只读未变；详见 §6.3。**红队复核：通过（有保留）**（§4D；收口链 `4208d6f → 1ca94f9 → 33f2079 → ecf2fa0 → 0f8215f`；按 §0.3 前置未收口、workspace 仍 `[ ]`）。**并入项**：RUN-02 generation 由 P0-07 epoch/gate 覆盖；**RUN-06 旧页未在 P0-07 覆盖 → 重开（OPEN-38；lead 00:31 接受例外、永久披露）**。**P0-07 红队终审：通过（有保留）**（00:37；首轮严格部分通过（有保留）留痕；lead 00:31 接受 4 项例外并永久披露、不补测；MUST-1/2 已修关闭；T3 仅 A/B、T4 部分；见 §6.4 与 [P0-07 README](../artifacts/native/P0-07/README.md)）。

**P0-03 未证/受限（须保留在验收）**：
1. 同主机不同端口**设备端**隔离：仅单测 + wire（设备无多 origin 入口可切 lastOrigin；如需强证需加“设备端多 origin 切换”入口或调试夹具——未做）。
2. 跨源重定向（3xx）行为、`response.header` 形态、`maxRedirects:0` 遇 302 结果未实测。
3. 卸载应用后 Asset 记录清除、锁屏/首次解锁前读取（ASSET `DEVICE_FIRST_UNLOCKED`）、24000002/OVERWRITE 边界未单独实测。
4. `persisted=false`（内存降级）时用户可见提示未做（自检页有文案；Index 只 hilog）——后续补。
5. `performLogout` 的 ArkWeb `clearAllCookiesSync(false)` 是**全局清**（会清同设备其他 Web 登录态），验收按“全局”记录；原生 Asset 按 origin 隔离。
6. P0-05 剩余受限（详见 §6.2）：设备不 offer deflate → 压缩协商成功/失败路径仅 mock/Node；只测到 1 MiB 文本帧；服务端畸形帧/未知 streamId 仅单测；真实 Host `end` 未观察（mock 验证）；`1003/1009/1011` 未触发；控制投影基线值未逐项对账；`workspace/follow`/`observeState`/`$events` 未在设备测；模拟器/单实例；pong 超时 UI 标题被 error 覆盖（日志保留 close）；4 次 HAP 构建（最终 `F730…`）；11 轮真实模型可能计费。
7. P0-04 剩余受限（详见 §6.1）：DATA-05 rc.3 无 Web 删除入口（Host 文件删除替代）；`session/list` 无最近消息文本；Web 打开冷会话会写 `session/end-seed` restore marker；设备端未见 `gateway/*` 等错误 UI；`turnWindow` App 未用 / `surfaceOp:'replace'` 等未测；S_B 未 Web 正文对照；单模型/单实例、模拟器非真机。
8. P0-06 剩余受限（详见 §6.3）：模拟器/单模型；build1 dry-run 会话 `3e1967…` 有模型自发的 1 次只读 `pwsh` 列目录 + 2 次 `read`（主跑仅 `read`，无写、workspace 未变）；pending 未截取；停止 `-11 ms` 显示瑕疵；文本增量含 reasoning；工具轮 assistant 续写线性一致性正文；Web 仅只读 DOM（read 行在折叠过程内）；SessionRunView 不支持按 sessionId 恢复；4 个 device dump + 1 张 Web 截图 + host 7 JSON 的隔离/编码路径（P0-04 同类 LOW，16 文件）；未做失败分支/审批/并发/断网/后台/Host 重启/撤销/旧帧（P0-07）。**红队复核：通过（有保留）；保留项永久披露**。
9. `workspace/follow`：P1-04d 已 wire 实测 baseline + `archivedSessionIds`（归档/恢复后新连接基线）；P1-03c 已接入 items/title/path/sessionIds/pinnedSessionIds 的官方项目树/未分组/成员顺序，并消费 baseline（新建后成员回读 103 ms；无原始 upsert 帧日志）；`pinnedSessionIds` 非空排序仅单测（设备始终 `[]`）、`pinSession`/`unpinSession` UI 未接；项目 CRUD/排序/归档项目等 `workspace/*` 写未测。
10. Web 盘点中未测项（真实用户 profile 插件、真实会话数据、审批/工具交互等）见 web-inventory §7。

**下一编号**：P0-07 恢复与故障注入（发送回执前断网、流中断网、退后台、切会话、Host 重启、身份撤销、晚到旧帧；T1–T4；见 `artifacts/native/P0-01/red-audit/verification-plan.md` §5 REC-01..09）。P0-06 已收口（通过，有保留；RUN-06 旧页重开例外）；**P0-07 红队终审：通过（有保留）**（00:37；lead 00:31 接受 4 项例外并永久披露、不补测；MUST-1/MUST-2 已修并关闭；T3 仅 A/B、T4 部分；README §7/§9、§6.4）。P0 未完成、**不得把原生设为默认**；P0-07 workspace 保持 `[ ]`（§0.3 前置 P0-03/P0-04 仍部分通过）。

## 8. P1-01 / P1-02 交付、修复与二轮复核（2026-12-18；二轮已录）

> 本段是 lead 的实现/自测/修复口径，**不改变 §4/§6/§7 的 P0 历史结论**；P0 仍未完成、原生仍不默认、P1 仅实验预览。二轮红队（2026-12-18 17:25–17:35）已完成：**P1-01 通过（有保留）**（独立复算 38/38、OPEN-45 关闭、OPEN-46 保留）；**P1-02 仍部分通过（有保留）**（复算 42/42、**OPEN-40 已独立复核关闭**、OPEN-44/45 关闭、OPEN-41/42/43 为 lead 决定并永久披露的例外、OPEN-46 保留、OPEN-47/48 在本轮 docs 回填）。台账 `docs/native-acceptance.md` §4F.2/§4G.2/§7；二轮 review：`artifacts/native/P1-01/red-audit/review-round2.md`、`../P1-02/red-audit/review-round2.md`。
>
> 提交链：feat `26f1ac30266e5b6404de2470f10176124f65ce51`（首轮实现）→ docs/evidence `06b4b48bbba1bc790156bc2b30f11e6d83f5ab4d` → **fix `3ce864e5a7224c707c82449a11d9fc7bed06dd83`**（OPEN-40/44/45 修复 + 首轮 red-audit）→ docs/audit `900723a464b5aec2d6b5cc8ae0cc5c23c245019b`（首轮 acceptance）→ 本轮二轮 docs/audit 提交（SHA 见 `git log`）。最终 HAP（修复后，二轮独立构建前后未变）：**`596a7ace516727fbb0a4451f0822c798022a67e64f2153607a421c083e4054b9` / 2,725,156 B / 2026-12-18 17:20:18.222 +08**；首轮 HAP `710e4eda…`/2,726,234 B 已被修复构建取代（首轮审计轨迹保留在 red-audit）。

**P1-01 主题和框架**（证据 [P1-01 README](../artifacts/native/P1-01/README.md)）：
- **已实现/已实测**：`core/design/theme.ts` 语义 light/dark 调色板、字号/间距/触区/圆角/动效 token；`tests/unit/design.test.ts` **5/5**（theme 解析/循环、tokens 合同、减少动效、16 组 WCAG AA 对比度、断点边界含 720/1024/1280）；全量单测 **71/71**；修复后 HAP 构建成功（2,725,156 B / 17:20:18.222 / `596a7ace…`）。
- 设置页：外观三态循环（跟随系统/浅色/深色）+「减少动效」Toggle；主题即时切换并写入偏好；深色 + 减少动效开在 `aa force-stop` 冷启动后仍生效——修复后重拍**不同字节**的 `05-cold-restart-dark-motion-on.jpeg`（链路自检背景、深色+减少动效开）+ `05b-cold-restart-list-dark.jpeg` + `ui/settings-after-cold-restart.txt`。持久化只写 `themeMode`/`reduceMotion`，不写凭据。
- 可访问性：新壳图标按钮、**7 个**侧栏导航项、外观按钮、减少动效 Toggle 有 `accessibilityText`；Tab/Enter 实测（Scroll 恢复后）：冷启动 Tab→菜单焦点环；Enter 开抽屉；再 Tab 5 次→「链路自检」焦点环（第 4 次为「会话」）；Enter 激活链路自检；抽屉内容区 `.enabled(false)`（非整页焦点陷阱，顶栏仍可聚焦）。读屏（TalkBack）朗读未实测；P0 旧页未逐项重审。
- **首轮 OPEN-45 修复**：05/03 不再同字节（05 为冷启动后不同背景重拍）；侧栏「8 个」→**7 个**；外观胶囊 44→**48vp**（dump 196×144px）；`theme.ts` TOUCH 注释如实；P1-02 的 `shell-layout.ts` 从 P1-01 文件表移出。**保留偏差（披露）**：减少动效 Toggle 平台视觉 36×20vp、设置行不是整行 48vp 点击区（仅 Toggle 可点）；P0 历史正文 14fp / 加载更早 44vp 未重排；系统深色未交叉验证；减少动效仅新壳抽屉 `animateTo` 且未仪器测；`animateTo`/`getContext` 既有 deprecation 警告。P1-01 工作项保持 `[ ]`（P0 未收口）。

**P1-02 自适应壳**（证据 [P1-02 README](../artifacts/native/P1-02/README.md)）：
- **首轮 MUST-01（OPEN-40）已修**：`ShellSidebar` 品牌区固定，状态卡/工作台/P0 入口/设置/离开/脚注统一置于单个 `Scroll`（`.layoutWeight(1)`、`.scrollBar(Off)`）；940×665 重拍/重 dump。`sidebar-overlap-check.cjs`：侧栏 7 Button/15 Text **0 相交对**，恢复按钮 1416→1548、设置按钮 1594→1726（**46px gap**）；`ui/widefold-overlap-check.txt`。修复后 `Emulator -click 56` 点击「恢复与注入自检」成功打开 P0-07（`ui/widefold-recovery-click.txt`、`screenshots/09`）；Back 返回列表。
- **已实现/已实测**：TopBar（菜单/标题+项目/刷新+设置；新建与工具未实现隐藏）；侧栏（连接状态、7 项/P0-05/06/07 入口）；会话列表新卡片与只读历史 + 底部**只读占位**输入条；`resolveShellLayout` 断点单测（含 600/720/839/840/1024/1199/1200/1280/1600）；手机 440×744vp 单栏抽屉（浅/深色、历史、焦点/Back）；宽折叠展开 **940×665vp** → 固定左栏 280（修复后截图 05/07、09）；折叠 **460×672vp** → 单栏（06）。折叠↔展开前后列表「刷新于 **17:20 · 77 ms**」与 22 个会话不变（`onAreaChange` 仅改 `shellWidth`，不重建 SDK/连接）。
- **返回顺序（最终 HAP 实测）**：抽屉开→Back 仅关抽屉；历史/自检→Back 回列表；列表无覆盖→Back 到「离开 DSH？」确认；点「继续使用」回列表（`ui/after-continue-list.txt`）；历史页上开抽屉→Back 只关抽屉仍历史（`ui/combo-history-drawer-back.txt`）。**lead 对 SPEC-01 决定（接受并永久披露）**：实现为覆盖栏（抽屉）优先于历史详情，与规范字面「详情→覆盖栏」相反，属有意模态优先；不改代码、P1-05 再评估规范对齐。设置 Sheet 由 Index 先处理；三个 P0 overlay 的系统 Back 仅代码路径、未实测。
- **lead 对 GAP 决定（接受为披露例外，不宣称完整通过）**：**≥1200vp 三栏/右栏与 600–839vp overlay 未设备实测**（仅单测；`ShellRightRail` 未实际显示）；底部输入区仅只读占位、发送/键盘避让属 P2-04；侧栏整栏滚动（940×665 初始可见到「设置与关于」；「离开工作台」/脚注在首屏下，可滚动/Tab 到达）；未做 P1-03/04；大字体/真实横屏/读屏未测；单 Host/单模型/未签名 debug/模拟器。`07` 与 `05` 截图同字节（同状态重截），独立证据是 `ui/widefold-unfolded-940vp.txt`。P1-02 工作项保持 `[ ]`。

**二轮复核结论（已落盘）**：P1-01 通过（有保留）；P1-02 **部分通过（有保留）**（不因 lead 例外而升级为通过）。二轮 red 独立复核：P1-01 38/38、P1-02 42/42（0 FAIL）；unit 71/71、design 5/5；主仓增量 build exit0/2.98s（15 executed/18 up-to-date）/HAP 未变；manifest 18/18 + 28/28；泄漏 1,078 文本/338 值/0 命中、P1 文本 60/高风险 0/截图密钥 0/主路径 0。侧栏 7 Button/15 Text 三类相交全 0；恢复 1416–1548、设置 1594–1726（gap 46px）、离开 1743–1875；设置完整在初始视口 421–1752 内，离开/脚注首屏下；三态 22 会话 + 17:20·77ms 同 fetch；恢复→P0-07→Back、05/06/07 重拍、09 新增。二轮 red 指出并已在本轮 docs 修正的低项（OPEN-48）：P1-01 README 设置可见范围、P1-02 README 焦点截图索引、二轮/停止文案、设备 updateTime 早于 HAP mtime 约 2.5s 的同源重建 INFO、冷启动 Toggle 仅视觉+时间链与 combo/after-continue 仅后态 dump 的如实措辞。**OPEN-46 继续保留**；**OPEN-47 已关闭**（最终 docs 收口提交见 `git log`；red 已在 `docs/native-acceptance.md` 最终回填）；**OPEN-48 已修并 red 17:36 确认关闭**。

**下一编号**：P1-03 项目树（尚未开始）。**P0 仍未完成、不得把原生设为默认**；P1 仍为实验预览，设置可切回官方 Web。

---

*来源与签署：lead 整合；P0-01 盘点：web-inventory；P0-02 合同：contract-scout + wire-prober；P0-03 平台：platform-spike；P0-04 夹具/Host 真相：p04-fixtures，Web 对照：p04-web；P0-05 mock：p05-mock，真实 Host 参考/prompt 助手：p05-wire；红队：red-verifier。任何状态如需升级，必须补落盘证据并同步更新本表与 native-acceptance。*

---

## 9. P2-01/02/03 只读前置切片：原生对话阅读器（2026-12-18；首轮部分通过 → 二轮通过（有保留，仅只读切片））

> 用户新指示：参考 `https://github.com/ccch1mneyyy/dsh-Go` 的对话 UI，用**原生**做得和 DSH Web 原生一致，并支持实时流、Markdown 预览等。P1-01/02 收口后，lead 优先插入 P2-01/02/03 的**只读阅读器切片**；本节是该切片的实现/自测口径，**不改变 §4/§6/§7 的 P0 历史结论，不把 P2 勾为完成**，`docs/native-workspace.md` 的 P2-01..06 仍为 `[ ]`。红队复核与验收回填另记 `docs/native-acceptance.md`。证据：[artifacts/native/P2-01/README.md](../artifacts/native/P2-01/README.md)。**首轮 red（HEAD `4b067ee` / HAP `434669b8`）= 部分通过（有保留，仅只读切片）；二轮 red（HEAD `a44f121` / 修复 HAP `bd46c52e`，18:55）= 通过（有保留，仅只读切片），MUST-01/02/03 全部关闭，OPEN-54/55 保留；P2-01/02/03 完整仍未通过、workspace 六个 P2 框保持 `[ ]`、P2-04 仍只读。旧句若与 §9.1 冲突以 §9.1 为准。**

**范围与事实**

- 纯 ArkTS/ArkUI 原生实现；**无 WebView、无 JS 引擎执行模型输出、无远程图片抓取**；dsh-Go（AGPL-3.0，本地只读参考 commit `5f6509746f600c00c7ddf7c668c2f7d7fd012f75`）只借鉴交互与功能，不引入其 Flutter/Dart 代码；DSH Web 只作视觉/信息结构参考（右对齐用户气泡、助手裸 Markdown、折叠推理/工具、底部圆角只读输入区）。
- **修复后 HAP** `bd46c52e32d17a2e2854092c648e9e2aca75dae9e5af3ff4c3e0f1ae15a094af`，3,019,911 B，18:33:35.716 +08，debug unsigned；已安装 `dsh_remote_api26`。单测 **93/93**（P1 基线 71 + 首轮 20 + 修复 2）；构建 exit 0（`BUILD SUCCESSFUL in 8 s 94 ms`；新增警告仅 `getContext` 弃用/may-throw、`animateTo` 既有弃用；无错误）。**首轮 HAP** `434669b8…` / 3,016,703 B / 18:00:13.526 是 red 首轮受审构建，已被修复构建取代（仅历史的旧截图已删除）。
- 新增：`core/markdown/markdown.ts`（纯 TS 解析/保守流式修补/轻量高亮）、`core/protocol/conversation.ts`（行模型/工具名 LIFO 近似配对/流尾与 live 合并）、`components/MarkdownView.ets`、`components/ConversationView.ets`；接入 `workspace/NativeWorkspacePage.ets`，并**共享修复** `core/protocol/stream.ts`：`streamedReasoning` 与正文分离、`start`/snapshot 清两个尾（修复同连接多轮串尾）。P0-05/06 旧单测仍全过；P0 结论不变。

**已实现并设备实测（最终 HAP，深色 440×744vp，真实 Host `2.0.1.2:3092` + 真实模型）**

- **P2-01（部分）**：从既有一页 `HistoryEntry[]` 建 `user / assistant / reasoning / tool / notice / error / unknown` 行；同 seq 文本合并；工具调用+结果**按 speaker 工具名 LIFO 近似配对（callId 不参与 result 配对）**、孤儿结果独立卡、失败标记；未知/未来 entry 显式保留且不输出原始 JSON；live 记录与历史按 seq union 去重；流式 assistant 行与 reasoning 行分离，最终消息去重。测试会话 `session-cd93f221-697e-4115-b83d-986506a8bf80`（原空「新会话」，经 **11 次真实 prompt** 后「对话阅读器就绪」：**11 用户/11 助手/104 事件/隐藏 82**）验证多轮历史与实时合并；follow 合并后重算 `historyHasMore`/footer（单页 79/27/104 事件显示「已到最早」，无陈旧旧页按钮）。
- **P2-02（部分）**：段落、h1–h6、粗/斜/粗斜/删除线/行内代码、转义、引用、有序/无序/任务列表（只读 ☑/☐）、管道表格（表头/对齐/行内样式/独立横滚/表头链接可点）、围栏代码（语言标签、自写轻量词法着色、独立横滚、复制 toast、>14 行折叠逻辑且流式不显示无效「收起」、未知语言/超长降级）、http(s) 链接（安全过滤后 `openLink`，失败复制）、图片→`图片：alt` 占位、分隔线；HTML 永不执行按文本。修复 HAP 证据：`final-16-heading-quote.jpeg`（h2/h3/粗斜/行内代码/删除线/引用）、`final-14-static-up.jpeg`（任务列表/表格/ts 代码）、`fix-stream-03.jpeg`（流式 sql 代码块）、`fix-stream-04.jpeg`（完成态字面 `*`/`2 * 3`/`2 ** 3` 与列表/粗体）、`fix-live-05.jpeg`、`final-08-copy-toast.jpeg`（「已复制代码」）、`final-07-tool-session.jpeg`（工具折叠卡 `read` 完成）。工具展开曾在首轮终端观察到参数/结果；因结果含本机用户路径未留截图/dump，修复 HAP 未重展，**不视为可独立复核证据**。
- **P2-03（部分）**：`session/follow` + `assistantStream:true`；`snapshot`→live；`assistant-stream` 正文/思考分流；45ms 合批，snapshot/error/end/close 立即 flush；完成/`turn/end` 清尾并最终解析；**流式修补只补半截链接与未闭合反引号，先屏蔽围栏/行内代码；未闭合 `*`/`**`/`~~` 保持字面，不猜测补全**；未闭合围栏保持代码到 EOF。修复 HAP 真实流验证：思考阶段「生成中 · 497 字」+ spinner（`fix-live-03.jpeg`）；正文阶段思考 518 字 +「实时流 · 生成中」+ sql 代码块「生成中…」+ `SELECT * FROM t;`（`fix-stream-03.jpeg`）；完成后字面 `*`/`2 * 3 = 6`/`2 ** 3 = 8` 完整、无错误强调（`fix-stream-04.jpeg`、`fix-live-05.jpeg`）；所保留流式快照未见「有新内容」误报（无连续 scroll 日志，不断言全程）；用户上翻后发真实短消息：位置保持、出现「有新内容 · 回到底部」、点击回底（`final-05-new-content-button.jpeg`、`fix-02-after-jump.jpeg`、`ui/new-content*.txt`）；同一连接连续 11 轮不串尾。

**未实现/未验证/不宣称（必须保留的缺口）**

- **P2-01**：非完整 Block AST/turn 分层；文件变更、审批/提问交互、摘要、附件图片/文件、Todo/Plan/Goal/Jobs/子 Agent 等专门卡未做；工具无实时 running 中间态；**同名并发工具仅按 speaker 工具名 LIFO 近似（callId 不参与），结果按调用序到达会互换**；分页前插首个可见键/偏移锚点未恢复；follow 快照一次给全量，**真多页前插成功路径/hidden-only 旧页未设备实测**。
- **P2-02**：无图片渲染/全屏/换行切换/行号；公式/Mermaid/HTML 预览延后；高亮非语法级；引用/列表嵌套语义简化；链接 `openLink`、>14 行折叠、表格横滚终点未设备实测；复制只验证 toast 未回读剪贴板；工具/推理无复制；浅色/宽折叠/字号/TalkBack 未测；新小文字动作触区约 25–40vp，未达 48vp 推荐值。
- **P2-03**：无自动重连（仅 lost/error 的「重连」按钮，未注入实测）；无 FPS/帧耗时、Emoji/代理对/长 Diff、长会话压测；每次 flush 重建可见行模型/Markdown，未做尾块局部失效；无精确 scroll anchor；45ms 是起测窗口不是性能结论；流式未闭合强调按字面显示（保守取舍）。
- **P2-04 仍为只读占位**：手机端发送/停止/多行/草稿/键盘避让等未开始；本轮真实消息全部从电脑端 `tools/native-p05/prompt.mjs` 发出。dsh-Go 的再生成/分叉/版本/引用/编辑/语音/图片/审批提问等属后续 P2/P4/P6，不在本切片。

**与 DSH Web / dsh-Go 的对照**：DSH Web 对话阅读/实时订阅/Markdown/工具折叠这一层，本切片用原生覆盖了主要阅读路径；DSH Web 的发送、停止、编辑重发、附件、交互审批/提问、任务面板、设置等仍未覆盖（P2-04/P2-05/P3+）。dsh-Go 的跟随与新内容按钮、折叠推理/工具、代码/表格/任务列表已按原生能力重写；其流式修补按更保守的原生口径实现；更丰富的消息动作与移动输入体验未全部移植。**结论：只读对话 UI 达到可演示阶段（lead 自测）；二轮 red = 通过（有保留，仅只读切片），MUST-01/02/03 关闭、OPEN-54/55 保留；P2-01/02/03 完整仍未通过，P0 未完成、原生仍实验预览、不得默认切换。**

### 9.1 首轮红队复核、must-fix 修复与二轮复核（2026-12-18 18:40；二轮 18:55）

- **首轮（HEAD `4b067ee`，HAP `434669b8…`）= 部分通过（有保留，仅只读切片）**：red 独立单测 91/91、design 5/5、增量 build 退出 0 且 HAP 未变、运行时 JSONL 79 事件/seq0..78、13 图逐张审阅、泄漏 0、consistency 107/107；发现 **P2-MUST-01**（流式修补对字面 `*`/`**`/反引号误补）、**P2-MUST-02**（follow 快照合并后旧页/footer 陈旧 + 旧页 no-op + hidden-only 误报）、**P2-MUST-03**（callId 配对文案失实；实际 speaker 工具名 LIFO）；OPEN-52 低项 10 条。详见 `artifacts/native/P2-01/red-audit/review.md`、`docs/native-acceptance.md` §4H、OPEN-49..53。
- **MUST-01 修复**：`repairStreamingMarkdown` 屏蔽围栏代码块/行内代码后只补半截链接与未闭合反引号，不做 `*`/`**`/`_`/`~~` 全文奇偶补全；`parseInline` 不再对未闭合强调做投机样式（成对强调正常）；`markdown` 单测 11→12（字面 `2 * 3`、`int *p`、`SELECT *`、`2 ** 3`、`**kwargs`、星号列表、围栏后正文、未闭合围栏、成对强调、链接回归）。red PROBE 1–5 重跑已转正确；真流 `prompt-fix-literal-stars`/`prompt-fix-stream-markdown` 验证 `fix-live-05`、`fix-stream-03`、`fix-stream-04`。代价：流式中未闭合强调短暂按字面显示（已披露）。
- **MUST-02 修复**：`flushConversationNow` 合并 follow 记录后用 `planOlderPage` 重算 `historyHasMore`（单页 79/27/104 事件 → 「已到最早」且无旧页按钮）；`ConversationView.onTick` 改由可见行变化或流式正文/思考变化驱动，hidden-only 不亮「有新内容」；新内容/回底 dump 已留存。**保留**：真多页前插成功路径、旧页锚点、hidden-only 旧页设备造例未实测（follow 快照一次给全量）；README/本节不再声称「旧页加载不抢锚点实测」。
- **MUST-03 修复（改口径，未实现 callId 配对）**：README、本节、`native-workspace.md` 统一为「按 speaker 工具名 LIFO 近似配对；callId 不参与 tool-result 配对；同名并发精确配对未实现」，与已知限制/测试一致并列入 P2-01 完整项。代码行为一致；`conversation.ts` 顶部仍留一句旧 `name/callId` 注释（OPEN-55 残余；尝试改注释会使 HAP 字节变化，未重建/替换受审 HAP）。
- **OPEN-52 低项**：L01 流式隐藏无效折叠标签；L02 表头链接；L04 尾去重按当轮 assistant 跨 notice（`conversation` 9→10 测）；L05 spanKey 含 href/image；L08 注释；L09 绝对措辞；L10 字数（prompt 约 700 字，实际回答 1,388 字符）；L06 新内容 dump 已留存（工具展开仍不可复核）；L07 新增 `manifest.txt` 并明列文件/哈希。保留：精确 callId、>14 行折叠、链接打开、真多页、重连、浅色/宽折叠/TalkBack/触区等缺口。
- **二轮（2026-12-18 18:55，red `review-round2.md` / `consistency-checks-round2.txt` / `behavior-probes-round2.txt` / `leak-audit-round2.txt` / `docs/native-acceptance.md` §4H.8）= 通过（有保留，仅只读切片）**：**P2-MUST-01/02/03 全部关闭，无未关闭 must-fix**；独立单测 93/93、design 5/5、增量 build exit0 1s390 且 HAP before=after `bd46c52e…`、设备 updateTime 18:33:42.933、运行时 104 events（11 user/11 assistant/hidden 82/entries 30）、12 图逐张审、6 prompt JSON 自洽（11 次真实 prompt 保留 6）、7 dumps、manifest 47/47 哈希匹配、泄漏 1138 文本/387 已知值/0 命中（P2 scope 76 文本新路径/高风险/12 图 secret+path 0）、consistency 88/88、3 个修复答案 682 流式前缀 124 次 repair 变化全部仅补反引号/`)`。
- **二轮保留**：**OPEN-54（低–中，既有 parser 边界）**同段字面 `*`/`**` 后紧跟成对强调时 naive `findClosing` 错配（PROBE 5d：`计算 2 * 3 的结果，*重点* 说明`、`2 ** 3 = 8 和 **粗体**`）；转义/字面反引号 prose 多补尾反引号（5e）。本次未修复，已在 README §3 限定并列入后续 flanking 规则/测试。**OPEN-55（低，文档/证据）**：`conversation.ts` 顶部旧注释仍在；`spanKey` 仍未含 text 哈希；`onTick` 同 keyset 内容替换无流式变化理论不滚动；`ui/older-click.txt` 是首轮旧构建历史；真多页/隐藏旧页/工具展开/折叠/链接/剪贴板/重连/FPS/浅色/TalkBack/48vp 等既有未测保留披露。
- **当前状态**：受审修复 HAP `bd46c52e…`（18:33:35，设备已安装、updateTime 18:33:42.933）/93 测/12 张同 HAP 截图/6 个 prompt JSON（11 次真实 prompt）；red 首轮与二轮产物、`docs/native-acceptance.md` §4H 已提交留痕。**收口注意**：lead 收口时为 OPEN-55 改 `conversation.ts` 注释并 build，发现 HAP 字节变化（`392c225e…`/3,019,912 B），回退注释后重建得 `b4b13a03…`（3,019,911 B，18:55:00；同一受审源码、非字节一致），本机 HAP 文件已不是 `bd46c52e…`，**设备未重装、仍为受审 `bd46c52e…`**；`build.txt` 保留 18:33 受审构建，详情见 README §2 与 manifest 前言。**P2-01/02/03 完整仍未通过，workspace 六个 P2 框保持 `[ ]`，P2-04 仍只读占位，P0/P1 结论不变。**

> 上条「P2-04 仍只读占位 / 设备仍为受审 HAP」是 **P2-01 切片收口时（18:33–19:00）** 的事实；后续 P2-04a 已于 19:16 在设备上安装新 HAP，见 §10。P2-01 受审结论、12 图与历史事实不改。

## 10. P2-04a Composer 切片：原生文本发送 / 停止 / 每会话草稿（2026-12-18 19:16–19:31；lead 自测 → red 独立复核：通过（有保留，仅切片）；无 must-fix）

> 范围：P2-04 的**可交付子切片**——原生 Composer 文本发送、停止、进程内每会话草稿、失败保留原文、rpcId 对账守卫、多行增高、键盘 RESIZE 避让。**不是 P2-04 完整交付，不勾 P2，不改 P0/P1/P2-01 历史结论**；证据与限制见 [`artifacts/native/P2-04/README.md`](../artifacts/native/P2-04/README.md)（`manifest.txt`/`leak-scan.txt`/`runtime-session-facts.txt` 同目录）。

**构建 / 测试 / 设备**：最终 HAP `2421d8b5064b3a4a99668622f1b93bdb929f55cdb9ea29878036fc172949c666` / 3,081,200 B / 19:16:20.850 +08；`build.txt` = `BUILD SUCCESSFUL in 7 s 520 ms`（无新增错误；既有告警）。单测 **102/102**（旧 93 + `composer.test.ts` 9）；`hap-facts.txt`、`device-facts.txt`。设备 `dsh_remote_api26`（127.0.0.1:5555）`updateTime=1797592587402` = **19:16:27.402 +08**；**设备当前不再安装 P2-01 受审 HAP `bd46c52e…`**（P2-01 12 图等仍为 18:33–19:00 历史封存）。

**已实现并设备实测（最终 HAP；真实 Host `http://2.0.1.2:3092` + 真实模型，测试会话 `session-cd93f221…`）**：

- **发送**：对真实 Host 单次 `session/prompt`（`mode:'queue'`、文本 content、`clientTimeZone:'Asia/Shanghai'`、UUID `requestId`）；严格 `accepted:true` 才清草稿；真实中文短句 `请只回复：原生发送闭环 P2-04C。` → 用户气泡 + 助手回复 `原生发送闭环 P2-04C。`；事件 145→153 / 用户 16→17 / 助手 14→15；输入框清空、发送禁用；**不离开不重开**再次输入 89 字长 prompt 发送成功（证明 accepted 守卫释放后连续发送）。
- **停止**：长回复流式中显示 `DSH 正在回复 · 可停止` + 红色「停止」；点停止 → Host `session/cancel` 受理 → Host 通知「本轮已停止 / 这一轮已被停止，上面的内容保留为已生成的部分。」→ Composer 状态「本轮已停止（Host turn/end: aborted）。」；事件 159→162 / 用户 18 / 助手 15；停止按钮消失回到发送；无自动重发（运行时 seq157 user 仅 1 条、turn/end seq161 `aborted/user`）。
- **每会话草稿（进程内）**：A 输入两行 `Draft-A final HAP` / `Second line`（29 字）→ 切换到「线性一致性定义与示例」（37 事件）输入 `Draft-B final second`（20 字）→ 回 A 原文/换行恢复、B 起始为空；不持久化，force-stop 重启后清空（UI 注明「本次运行内」）。
- **多行增高 + 键盘避让**：两行草稿 Composer 增高（`final-03`）；点输入框弹系统键盘时页面 RESIZE 到键盘上方，Composer/占位提示/顶栏完整可见（`final-02`、`final-03`、`final-09`）；`EntryAbility` 设置 `KeyboardAvoidMode.RESIZE`。
- **失败保留原文（真实飞行模式）**：断网（eth0 无 inet/无默认路由）点发送 → 红字「发送结果未知：无法连接到 DSH，请检查网络与电脑端状态。原文已保留，不会自动重发；可查看实时流确认，确认前请勿重复发送同一内容。」；原文 21 字保留、发送禁用、`实时连接已断开`；恢复网络点「重连」后实时流恢复、原文与错误仍在、事件计数保持 162/18/15/123；Host JSONL 无该离线草稿文本（未执行）。
- **源码/安全口径**：新增纯 TS `core/composer/composer.ts`（302 行；草稿/高度/请求形状/outcome 保守分类/发送守卫/运行态/turn-end/rpcId 对账），页面新增发送/停止/对账/会话归属守卫；`ConversationView.ets` 仅注释；未改 Host/dsh-Go 源码、未加依赖、未引入 WebView；运行时不打印凭据；收口 `leak-scan` 44 文本（含 red-audit）/0 新高风险/既有 baseline 1，10 张最终 HAP 截图逐张审阅；全仓 red 终扫 1,179 文本/387 已知值/0 命中、10 图字节 0。

**未实现 / 未验证（P2-04 完整仍未通过；workspace 六个框仍 `[ ]`）**：

- 完整 P2-04：模型/Preset/推理参数、排队 UI、附件上传/图片/语音、`@` 引用（P3）、`/` 命令（P6）、编辑重发/再生成/分叉/引用等未做；草稿仅进程内、不持久化。
- 外接键盘、真实 IME composition（中文/换行由 `uitest` 字面注入与 Enter 键码验证，无候选组合事件）、TalkBack、旋转/浅色、其它页面键盘回归未测；多行**发送**未测（多行草稿+增高已测；实际发送两条均单行）；高度封顶/超长多行仅单测。
- 失败仅真实注入传输失败（uncertain）；确定业务失败/401/403/404/5xx、取消失败/拒绝、非 aborted 的 turn/end 竞争、`发送中`/`停止中…` 瞬态未设备注入或未截图；`rpcId` 自动对账的正向链路（ack 丢失但 Host 已执行→回读清草稿）未设备故障注入，仅单测与代码路径；发送在途切会话的守卫未设备造例（迟到失败横幅不回显原会话、草稿保留，此边界未验证重复发送安全闭环）。
- **red L3 低项（未修代码、已披露）**：停止受理后、`turn/end` 前刷新/重连/离开会重置 `composerCancelAccepted`/`composerStopping`，后续 `turn/end` 不再写停止确认、旧等待提示可能滞留；发送在途/刚 accepted 时返回列表或重开原会话会重置在途 phase/requestId、accepted 守卫可能被清（草稿已清，但存在竞态窗口）。两条时间窗均未设备造例，保留为后续 P2-04 完整项。
- 旧 P2-01 README/capabilities 中「P2-04 仍只读占位」等描述均为 P2-01 切片当时事实；本切片后 UI 已改为文本可发送（列表/侧栏/历史旧「只读」措辞已改，P0 自检页保留），但 **P2-04 完整未通过**；P2 框保持 `[ ]`，P0/P1 结论不变。

**红队独立复核（red-verifier，2026-12-18 19:31 +08，只读）**：**通过（有保留，仅切片）；无 must-fix。** 独立复算：单测 102/102（composer 9）、P2-04 manifest 36/36（red 复核时；收口 48/48 = 作者 36 + red-audit 12）、P2-01 66/66、runtime 162/18/15/0/123（18 human rpcId 全 distinct/count=1；seq152 completed / seq161 aborted）、10 图+17 份 UI dump 一致、全仓泄漏 1,179 文本/387 已知值/0 命中（高风险 0、新增用户路径 0、10 图字节命中 0）；详见 `artifacts/native/P2-04/red-audit/review.md` 与 `docs/native-acceptance.md` §4I.6。**低项收口**：L1 行数（composer.ts 302 行、NativeWorkspacePage +428/−27 等）已更正；L2 manifest generatedAt 已按实际收口时刻重生成并纳入 red-audit；L3 时间窗已补披露、未修代码；L4 收口状态/标题/anchor 已同步。**P2-04 完整仍未通过；workspace 六个 P2 框保持 `[ ]`；P0/P1/P2-01 历史结论未改；原生仍实验预览。**

---

## 11. P1-03a/04a/05a 会话列表工作台切片：cwd 项目分组 / 本机搜索 / 状态与偏好（2026-12-18 19:49–19:50；lead 自测 → red 独立复核：通过（有保留，仅切片）；无 must-fix；2026-12-18 20:02）

> 范围：P1-03 项目树 / P1-04 会话列表 / P1-05 状态与回归的**只读列表工作台子切片**——按 `session/list` 的 `cwd` 本机分组、同名项目按路径区分、本机搜索/筛选、展开/置顶本机偏好、无匹配/空/错误/加载状态。**不是 P1-03/04/05 完整交付，不勾三框；不是 `workspace/follow` 官方项目语义；P1-01/P1-02、P0、P2-01/02/03、P2-04a 历史结论未改，P2 六框仍 `[ ]`。** 证据/限制见 [`artifacts/native/P1-03a/README.md`](../artifacts/native/P1-03a/README.md)；red 回填见 `docs/native-acceptance.md` §4J。

**构建 / 测试 / 设备**：最终 HAP `c3f2a3c4ea29e9823082ea486764daef2ca5f1b6fad92c287928dc57372e0d56` / 3,149,022 B / 19:49:11.701 +08；`build.txt` = `BUILD SUCCESSFUL in 6 s 086 ms`（仅既有告警）；单测 **115/115**（旧 102 + 新 `session-browser.test.ts` 13）。设备 `dsh_remote_api26` updateTime `1797594556064` = **19:49:16.064 +08**（HAP mtime 后 4.363 s），Mission #124 前台、焦点窗口 124。开发中三个候选 HAP：`7e78d8b9…`（19:39:31.072；ForEach 组 key 不刷新）、`d71661ea…`（19:40:35.651；同名按会话数而非 distinct cwd 组计数）、`4b2f451c…`（19:46:38.875；测试 fixture 含真实用户路径 + 搜索只匹配原始 title 不匹配兜底标签；red 发现）均已废弃、其截图/dump 已删除；最终 `c3f2a3c4…`（19:49:11.701，build 6 s 086 ms）修复为按 distinct cwd 组计数 + 搜索 `sessionTitleOf` 兜底标题 + 合成测试 fixture；13 图/12 dump 全部重采；Host 未写入。

**已实现并设备实测（最终 HAP；真实 Host `http://2.0.1.2:3092`、22 个夹具会话，模拟器 440×744vp 深色）**：

- **cwd 本机项目分组 + 同名路径**：22 会话分 2 组——`%TEMP%\dsh-p0-test\native-p04\a\same-name`（20 会话 / 8 空对话，`对话阅读器就绪` 等）与 `…\native-p04\b\same-name`（2 会话 / 1 空对话，`P0-04 同名目录 B`）；两组均标「同名 · 按路径区分」并显示各自路径；按组内最近更新排序，无项目组最后（无项目组/空 cwd 仅单测；Host 当前无空 cwd）。**未接 `workspace/follow`；归档/置顶会话状态、workspace 成员关系未应用**。
- **本机搜索（仅当前列表）**：搜索 `P0-05` → 匹配 **2 / 22 · 1 个项目**；A 组仅两行 `P0-05 实时流会话`、`P0-05 参考流会话`；同名标记仍在（同名从全部 distinct cwd 项目组计算，不按会话条数；见单测）。范围固定披露「标题 / 目录 / 会话 ID，仅本机当前已加载列表；不调用 session/search、不搜索消息正文」。键盘弹起时计数可见（`final-02`），收起后结果完整（`final-02b`）。 搜索纳入兜底标题 `sessionTitleOf`：`新会话` → **8 / 22 · 2 个项目**（A 7、B 1；另一个 blank 标题为 `P0-04 空对话（未发消息）` 不计入；`final-02c`/`ui-02c`），`（无标题）` 仅单测。
- **状态筛选**：`全部 / 运行中 / 空对话` 三个 44vp chip；`空对话` → **9 / 22 · 2 个项目**（A 8、B 1，只显示空对话行）；`运行中` 在 Host `running=0` 时显示无匹配空态（`当前状态筛选“运行中”下没有会话；筛选仅作用于当前已加载的 22 个会话`）与清除按钮。**待处理/未读未做**（`session/list` 无对应字段）；running>0 行未设备实测。
- **无匹配/恢复**：`zzz-no-such` → `没有匹配的会话`，说明当前已加载 22 会话、不请求远端/不搜正文、输入保留，按钮 `清除搜索与筛选`；清除后恢复完整列表。加载/失败/空列表卡片保留（失败重试/空列表刷新；本轮未注入真实空列表/失败/401/403/超时）。
- **展开/置顶本机偏好**：收起 A → 只剩 A 项目头（`展开`），B 展开 2 行；置顶 B → B `已置顶` 第一、A 仍收起第二；总计数仍 22/2。点顶部刷新后（`刷新于 19:50 · 23 ms`）置顶/收起保持；点开 B 的 `P0-04 同名目录 B` 历史页（事件 22/1/1/0/20、实时连接、P2-04a Composer 可见）再返回（`刷新于 19:50 · 11 ms`）仍保持；取消置顶并展开 A 恢复默认（`final-11`）。**仅本次运行内存；未持久化；未调用 workspace/pinSession 或任何写 RPC。**
- **源码**：新增纯 TS `core/sessions/session-browser.ts`（346 行：cwd key/项目名/`%TEMP%` 缩写/标题兜底/搜索/状态/分组排序/置顶/不可变 toggle/无匹配语义）；`NativeWorkspacePage.ets`（+332/−61）接入搜索框+清除、筛选 chip、状态卡、项目卡（同名+路径、44vp 置顶/收起）、会话行、范围与缺口说明、`projectRenderKey` 修复；新增 `tests/unit/session-browser.test.ts`（347 行/13 测）。未改 Composer/EntryAbility/ConversationView；未新增依赖/凭据/WebView；未改 Host。 搜索匹配 `sessionTitleOf`（含兜底标签）；同名按 distinct cwd 组计数；测试 fixture 为合成 `C:\fixtures\...`（无真实用户名/用户目录）。

**未实现 / 未验证（P1-03/04/05 完整仍未通过；P1-03/P1-04/P1-05 三框仍 `[ ]`）**：

- 未接 `workspace/follow` 官方项目树/项目选中/项目置顶/归档/最近/底部连接详情与设置；未做项目新建/重命名/删除/搜索；**`session/create` 按项目创建并回读 cwd 未做**；未做会话重命名/归档/恢复/删除确认/长按菜单/仅据真实能力启用。
- 未做分页/稳定键懒加载（本轮 22 条一次全量加载）、待处理/未读、远端 `session/search`/旧响应令牌（本地同步搜索无异步响应）；`listToken` 仅保护既有列表重载；未做 `session/search` 与 `session/control` 投影。
- 仅 440×744vp 深色手机；未测 360/460/600–839/940/1024/1200/1280vp、宽折叠/三栏、旋转、系统/应用大字体、浅色、TalkBack/焦点顺序、长列表滚动位置；44/48vp 为设计值未仪器测触区/对比度；`ForEach` 组 key 含视图修订（为正确刷新），不是可复用的纯稳定键，后续懒加载需 `LazyForEach`/`@Observed`。
- 查询/筛选/偏好仅页面 `@State`，重启清空未单独截图；实测刷新与打开返回保留置顶/收起；未单独实测带查询/筛选时刷新/打开返回；未测中文输入法候选/composition（搜索用 `uitest uiInput text` 直接注入 `P0-05`、`新会话`、`zzz-no-such`）、超长查询/粘贴/防抖；未注入真实空列表、RPC 失败/断网、401/403/超时、`session/list` 形状异常；running>0、无项目组、非 `%TEMP%` 长路径/非 Temp cwd 缩写仅单测或未造例。
- 证据：13 张最终 HAP 截图 + 12 份 UI dump + `host-list-snapshot.json`（22 会话/2 cwd/9 blank/0 running；脱敏副本：22 个 cwd 前缀 → `%TEMP%`，原始 `--list` 输出不保留）+ `runtime-readback.txt`（仍 **162/18/15/0/123**、seq 0..161 连续、18 human rpcId 全 distinct/count=1、无新 Host 写入；离线草稿不在 JSONL）；作者 `leak-scan.txt` 与 `manifest.txt` 见本目录；P2-04a README 只追加 P1-03a 起设备已换装说明（其 10 图/17 dump/runtime/red-audit 封存未改，manifest/leak-scan 仅因此重算）。 **收口 manifest 52 entries = 36 作者 + 16 red-audit（red 文件原样纳入；作者 leak-scan 27/0/1，red 全仓 1,221/407/0、新增 user-path 0）；red 结论见 §4J.6/§4J.7。**

**red 独立复核（red-verifier，2026-12-18 20:02，只读）**：**通过（有保留，仅切片）；无未决 must-fix。** 对象 HEAD `2ac0897`（feat `7e271b5` + fix `8d0896e`）；复核期 3 项 must-fix（同名计数、测试 fixture 用户路径、host snapshot 用户路径）已由 `8d0896e`/`2ac0897` 关闭；低项/保留见 [`artifacts/native/P1-03a/red-audit/review.md`](../artifacts/native/P1-03a/red-audit/review.md)、`docs/native-acceptance.md` §4J.6。red 独立：115/115、13 图 + 12 dump、runtime 162/18/15/0/123、全仓泄漏 1,221/407/0 命中、新增 user-path 0；P1 manifest 复核时 interim 36/36 → 收口 52/52（36 作者 + 16 red-audit）；P2-04 48/48、P2-01 66/66。**P1-03/04/05 完整未通过、三框仍 `[ ]`；P2 六框 `[ ]`；P0/P1-01/P1-02/P2-01/02/03/P2-04a 历史未改；原生仍实验预览。**

> **后续说明（P1-04b，2026-12-18 20:08 +08；仅补充，不改 §11 的 22 会话时点结论/证据）**：上文「`session/create` 按项目创建并回读 cwd 未做」已由 **P1-04b** 补上按项目 cwd 新建一次 `session/create` + `session/list` 回读的单切片（见 §12）。当前设备/HAP 为 P1-04b `21bd2af2…`（20:08:26.540，3,192,926 B）；Host 已由 22 → **23 会话**（A 21 / 空对话 9；B 2 / 1；0 running）。§11 的 13 图/12 dump/host snapshot 22 行/runtime 162/18/15/0/123/red 结论是 `c3f2a3c4…`、22 会话时点的封存证据；重命名/归档/恢复/删除/长按/待处理/未读/懒加载/`workspace/follow` 官方项目树仍未做，P1 三框仍 `[ ]`。

## 12. P1-03b/04b 新建会话切片：按项目 cwd 新建 + 回读（2026-12-18 20:08–20:09；lead 自测 → red 独立复核：通过（有保留，仅切片）；无 must-fix；2026-12-18 20:20）

> 范围：P1-03「按项目创建后回读 cwd」+ P1-04「新建」的 **cwd 本机降级**子切片。**不是 P1-03/04/05 完整交付，不勾三框；不是 `workspace/follow` 官方项目语义；P1-01/P1-02、P0、P2-01/02/03、P2-04a 历史结论未改，P2 六框仍 `[ ]`。** 证据与限制见 [`artifacts/native/P1-04b/README.md`](../artifacts/native/P1-04b/README.md)、`docs/native-acceptance.md` §4K。**当前结论：lead 自测完成 → red 独立复核：通过（有保留，仅切片）；无未决 must-fix（2026-12-18 20:20；对象 HEAD `5ad1e4d` / HAP `21bd2af2…`）；lead 收口 20:21 +08（仅 docs/清单/泄漏扫描，无代码/HAP/设备变更）。**

**构建 / 测试 / 设备**：基线 HEAD `1958104`；最终 HAP `21bd2af263ef9bdbab9cc87b4ba98f903232079d4344c0e842a693f7b3f435fd` / 3,192,926 B / 20:08:26.540 +08；`build.txt` = `BUILD SUCCESSFUL in 8 s 976 ms`（仅既有告警）；单测 **122/122**（旧 115 + 新 `session-create.test.ts` 7）；设备 `dsh_remote_api26`（127.0.0.1:5555，440×744vp 深色单栏），`bm updateTime 1797595708834` = 20:08:28.834 +08，Mission #129 FOREGROUND（冷启动后仍 #129）；Host `http://2.0.1.2:3092` 当前 **23 会话 / 2 项目 / blank 10 / running 0**。

**已实现并设备实测（最终 HAP；真实 Host）**：

- 每个有 cwd 的项目组头新增 44vp **「新建」**（`无项目` 组不显示，方法内有 guard）；点击后只发**一次** `session/create` `{request:{cwd: 组 cwd}}`，无自动重试；清空本机筛选/展开目标组后 `session/list` 回读；**仅当 `sessionId` 存在且回读 cwd 与请求一致**才置成功态；成功横幅显示 `已新建并回读：新会话 · 项目 same-name · cwd %TEMP%\…\a\same-name（107 ms）`，并提供「打开新会话 / 关闭」；RPC 失败/回执不确定/缺 id/cwd mismatch 显示错误/待确认横幅，仅提供「回读会话列表」（只调 `session/list`，不重发 create）并禁用新建防连点；列表回读失败则 `listLoaded=false`，由既有列表错误卡「重试（重新读取 session/list）」恢复（`failCreateReadback` 保留 pending + `uncertain`，成功回读后分类）；`projectRenderKey` 追加 create 状态以刷新 `ForEach` 组头。**所有这些非成功分支仅代码+部分纯函数单测，未设备注入。**
- 实测点 A 组「新建」：Host 22→**23 会话**；A `same-name` 20→**21 / 空对话 9**；B 2/1 不变；新会话 `session-0eedc011-2f71-421d-880d-a47817f1bb04`（title null，UI 兜底 `新会话`；blank=true、running=false、agentAvailable=true，cwd A 匹配）居 A 首行；Host 回读 **added 1 / existing changed 0 / removed 0**。新会话历史：`事件 3 · 用户 0 · 助手 0 · 工具 0 · 隐藏 3`、`此会话还没有消息`、仅 `permission/preset`/`sandbox/mode`/`approval/policy` 三个隐藏初始化事件，entries 0；未发送 prompt。返回、关闭横幅、顶栏刷新、强停冷启动后 23/2、A 21/9、新行仍在（刷新 20:09 · 32/27 ms）。
- 只读回读：P2-04a 主会话 runtime 仍 **162/18/15/0/123**；`workspace.json` mtime 仍 2026-12-17 23:34:16.225、sha256 不变、official workspace 成员仍 a 3 / b 2、archived/pinned 空；本次 cwd 新建**不加入 official workspace 成员**（P1 列表按 cwd 分组只是降级）。P1-03a 旧 22 会话/P2-04a 旧 22 会话证据为历史封存，README 仅追加后续状态并重算 manifest/leak。
- 证据：7 图（`final-01..07`）+ 7 dump（`ui-01..07`，LF）+ `host-list-before.json`（22 行，脱敏）+ `host-list-after.json`（23 行，脱敏）+ `host-create-readback.json` + `host-readback.txt` + `runtime-readback.mjs/.txt` + `build.txt` / `unit-tests.txt` / `hap-facts.txt` / `device-facts.txt` / `ui-evidence-summary.txt` + 作者 `leak-scan.*` / `manifest.txt`（收口 **44 = 28 作者 + 16 red-audit**；red 16 文件原样纳入、未改；详见 §4K.7）。

**未实现 / 未验证（P1-03/04/05 完整仍未通过；P1 三框仍 `[ ]`）**：

- 仅 cwd 本机降级新建；未接 `workspace/follow` 官方项目树/成员/pinned/archived/项目创建/重命名/删除/排序/最近/项目搜索/底部连接详情与设置；P1-04 其余未做：重命名、归档/恢复、删除确认（rc.3 无 `session/delete`）、长按菜单、待处理/未读、远端搜索、稳定键 `LazyForEach`/分页懒加载；`agentPreset` 未指定。
- 未设备注入 create 错误/异常/缺 id/cwd mismatch/missing/回读失败/无项目 guard/连点；只有成功路径设备实测。未做 P1-05 回归（A/B 快切 20 次、360/720/1024/1280vp、旋转/折叠/浅色/大字体/TalkBack、草稿/锚点/后台保持、断线/401/403 等）。当前仅 440vp 深色单栏。
- 新会话保留导致 Host 当前 23 会话 / blank 10（A 21/9，B 2/1），无删除接口未清理；P1-03a/P2-04a 的 22 会话计数不再代表当前 Host。原生仍实验预览，不默认切 Web。

**red 独立复核（red-verifier，2026-12-18 20:20，只读）**：**通过（有保留，仅切片）；无未决 must-fix（0 项）。** 对象 HEAD `5ad1e4d`（feat `d895311d` + docs `5ad1e4d`；基线 `1958104`）/ HAP `21bd2af2…`/3,192,926 B/20:08:26.540；独立 **122/122** 单测；HAP/设备 updateTime 20:08:28.834、Mission #129 一致；fresh `session/list` **23 会话 / 2 组（21/2）/ blank 10 / running 0**，before→after **added 1 / changed existing 0 / removed 0**，新会话 `session-0eedc011…` title null、3 个隐藏初始化事件/无 title 事件；P2-04a 主会话仍 **162/18/15/0/123**；`workspace.json` 未变（成员 3/2，新会话非官方成员）；7 图/7 dump 逐张一致；P1-04b 作者-only 28/28（interim）、P1-03a 52/52、P2-04 48/48、P2-01 66/66；全仓泄漏 **1,261 文本 / 419 已知值 / 0 命中**、high-risk 0、新增 user-path 0、7 图字节 0/0。低项 L1（`device-facts` 近似时间→收口改实际 dump `Generated` 时间）、L2（回读失败实际由列表错误卡恢复的文案→已校正，代码不变）、L3（纯空白 id 接受→保留并披露，不改受审 HAP）、L4（收口待办→已完成）见 [`red-audit/review.md`](../artifacts/native/P1-04b/red-audit/review.md) 与 `docs/native-acceptance.md` §4K.6/§4K.7。

**lead 收口（2026-12-18 20:21 +08；仅 docs/README/manifest/leak-scan，无代码/HAP/设备变更）**：README §7/§8、§4K 标题/阶段/§4K.5（已执行）/§4K.7/§0/顶部/§8、capabilities 本节、workspace P1 note 同步为通过（有保留，仅切片）；P1-04b manifest 收口 **44 = 28 作者 + 16 red-audit**（red 16 文件原样纳入、未改）；作者 leak-scan 26 文本/0 新高/baseline 1；P1-03a 52/52、P2-04 48/48、P2-01 66/66 未变；HAP/设备/122 单测/7 图+7 dump/Host 23（A 21/9、B 2/1）/P2-04a 162/18/15/0/123 均不变。**P1-03/04/05 三框仍 `[ ]`、P2 六框仍 `[ ]`；P1/P2 完整未通过；仍仅 cwd 本机降级成功路径（重命名/归档/恢复/删除/长按/待处理/未读/懒加载/官方项目树未做；错误分支未设备注入）；原生仍实验预览、不默认切 Web。**

> **后续状态（P1-04c，2026-12-18 20:33 +08）**：§12 记录的 P1-04b 新会话（title null、3 init events）在 P1-04c 被同一切片重命名为 `P1-04c 重命名核对`（4 events；见 §13）；§12 是 P1-04b 历史快照、结论不改。§12「P1-04 其余未做：重命名、长按菜单」已由 §13 补上「长按菜单（当前仅重命名）」与「重命名」子切片；归档/恢复/删除确认/其他动作仍未做，P1-04 完整仍未通过，三框仍 `[ ]`。

## 13. P1-04c 长按会话菜单 + 重命名切片（2026-12-18 20:31–20:34；lead 自测 → red 独立复核：通过（有保留，仅切片）；无未决 must-fix；lead 收口 20:52）

> 范围：P1-04「长按菜单（当前仅重命名）」与「`session/rename` 重命名 + `session/list` 回读」的 **cwd 本机降级**子切片。**不是 P1-04 完整交付，不勾三框；不是 `workspace/follow` 官方项目语义；P1-03/04/05 完整仍未通过、三框仍 `[ ]`；P2 六框仍 `[ ]`；P0/P1-01/P1-02/P2-01/02/03/P2-04a 与 P1-03a/04a/05a、P1-03b/04b 历史结论未改（P1-04b 20:08 快照封存；同一新会话已被本切片重命名）。** 证据与限制见 [`artifacts/native/P1-04c/README.md`](../artifacts/native/P1-04c/README.md)、`docs/native-acceptance.md` §4L。**结论：通过（有保留，仅切片）；未决 must-fix 0 项**（red 独立复核 2026-12-18 20:50 +08，对象 HEAD `4d8fab9` / feat `894fb52` / 基线 `fba640b`；HAP `86b647dc…`/3,281,324 B/20:30:40.544）；lead 收口 **55 = 39 作者 + 16 red-audit**（red 复核时作者-only 39/39）。

**构建 / 测试 / 设备**：基线 HEAD `fba640b`（P1-04b 收口）；最终 HAP `86b647dc4cb71d75004dd0ac6a6cdca4a70a190b3c2276b7cab3b17643893369` / 3,281,324 B / mtime 2026-12-18 20:30:40.544 +08；`build.txt` = `BUILD SUCCESSFUL in 9 s 229 ms`（33 tasks，17 executed/16 up-to-date；仅既有 ArkTS 告警）；单测 **133/133**（旧 122 + 新 `session-rename.test.ts` 11）；设备 `dsh_remote_api26`（127.0.0.1:5555，1320×2232 / 440×744vp 深色单栏），`bm updateTime 1797597059052` = 20:30:59.052 +08、`installTime 1797582584917` 不变；冷启动后 **Mission #130 FOREGROUND**；Host `http://2.0.1.2:3092`、runtime `%TEMP%\dsh-native-p04` 未停/未启/未重装；单测 133 pass；12 图 + 12 dump；唯一候选 HAP。

**已实现并设备实测（最终 HAP；真实 Host）**：
- 会话行 500 ms 长按 → 应用内底部菜单（`会话操作` / 标题 / 项目·cwd / 短 Session ID / `重命名会话` / `取消` / 关闭 / scrim；固定说明仅提供重命名，归档/恢复/删除确认未接 `workspace/follow` 与归档回读，不提供）；行点按仍进历史，长按后不会同时进历史；菜单/取消无 RPC。
- 重命名对话框：预填原始 Host title（空白新会话为空串）；空/纯空白禁用 `保存标题` 并提示可见字符；说明 Host 归一化空白/控制字符、按部署 80 字节截断；用户显式保存只发**一次** `session/rename` `{request:{sessionId,title}}`，无自动重试；`renameBusy` 期间禁用输入/按钮防连点；业务拒绝（`session/title-invalid`/not-found/bad-request/internal）显示映射错误并允许显式重试；传输/协议异常为 uncertain，仅提供「回读会话列表」（不重发）；响应严格解析 `{title,seq}`（非空 title、非负整数 seq）。
- 回读：收到接受标题后重新 `session/list`；仅 `item.title === acceptedTitle` 才 verified → 关闭对话框、显示 `会话已重命名` + `已重命名并回读：<标题>（seq N · X ms）` +「打开会话 / 关闭」；`title-mismatch`/`missing` 报错且只可回读；回读失败保留 pending、显示错误、`回读会话列表` 只重读列表，成功后分类；不自动重试/不自动打开历史。
- 实测：长按空白新会话 `session-0eedc011…` → 菜单 → 空标题 `保存标题 [enabled:false]` → `uitest uiInput inputText` 注入 `P1-04c 重命名核对`（键盘弹起）→ 保存 → 成功横幅（seq 3 · 181 ms，列表刷新 54 ms）→ 打开历史（标题新；`事件 4 · 用户 0 · 助手 0 · 工具 0 · 隐藏 4`；空态「只包含会话初始化与标题等元事件（4 条）」；Composer 可见未发送）→ 返回（刷新 23 ms；横幅/标题保持）→ 关闭横幅 → 顶栏刷新（48 ms，标题保持）→ 长按既有 P2-04a 行 `对话阅读器就绪` 菜单并取消（无写、列表不变）→ 强停冷启动（刷新 20:34 · 31 ms；23/2、A 21/9；`P1-04c 重命名核对` 居 A 首；无横幅）。设备停在默认分组列表（无覆盖层/查询/筛选；A 展开、B 在视口下方；键盘收起）。**L1 归属更正（收口）**：P1-04c 12 图/dump 仅 A 顶部可见视口，**未显示 B 组**；B 2/1（及总 blank 10、running 0）仅由 Host before/after 快照独立确认，不归为 UI 实测，未补 B 截图。
- Host 回读：before 23 → after 23；**added 0 / changed existing 1 / removed 0**；仅目标会话 `title` null→`P1-04c 重命名核对`、`projectionsAsOfSeq` 2→3；`updatedAt 1797595725027`、blank true、running false、agentAvailable true、formatStatus current、cwd 不变；A 21/9、B 2/1、blank 10、running 0 均不变。新会话 JSONL **3 帧 / 1 header + 4 事件**（3 init + seq 3 `session/title`，title 匹配、source user、messageSeqs []）；`extractHistoryView` 4/0/0/0/4、entries 0。P2-04a 主会话仍 **162/18/15/0/123**；`workspace.json` 1243 B/sha `ae59e6da…`/mtime 未变、成员 3/2、archived/pinned 0、新会话非官方成员。
- 源码：新增纯 TS `core/sessions/session-rename.ts`（122 行；只 `import type`，无 RPC/网络/凭据/存储/定时器）；`tests/unit/session-rename.test.ts`（132 行/11 测）；`NativeWorkspacePage.ets` +597/−5（现 3946 行；长按菜单/对话框/回读、`projectRenderKey` 纳入菜单与 rename 状态、`isCreateBlocked`、历史空态文案、底部说明）；全页 `sdk.call` 4 处（既有 create/prompt/cancel + 本切片唯一 `session/rename`）；无新依赖/凭据/WebView；未改 `EntryAbility`/`ConversationView`/`composer.ts`。
- 证据：`artifacts/native/P1-04c/`：12 图（`final-01..12`）+ 12 dump（`ui-01..12`，LF；`ui-dump.cjs` 转换器）+ `hap-facts.txt`/`device-facts.txt`/`ui-evidence-summary.txt`/`host-readback.txt` + `host-list-before.json`/`host-list-after.json`（各 23 行，脱敏）+ `host-rename-readback.json` + `runtime-readback.mjs/.txt` + `build.txt`/`unit-tests.txt` + 作者 `leak-scan.cjs/.txt`（交付时点 33 文本/0 新高/既有 P0-06 基线 1；12 图人工审阅）+ **`red-audit/` 16 文件原样纳入**（`review.md`、`unit-tests-red.txt`、runtime/logic/static/evidence/hash/host-device/leak-audit 等；全仓泄漏 1,307 文本/42 P1-04c/60 scope/431 值/0 命中/新 user-path 0/12 图字节 0,0）+ **`manifest.txt` 55 = 39 作者 + 16 red-audit**（red 复核时作者-only interim 39/39）。

**未实现 / 未验证（P1-03/04/05 完整仍未通过；P1 三框仍 `[ ]`；P2 六框仍 `[ ]`）**：
- 仅长按菜单 + 重命名；未做归档/恢复（需接 `workspace/follow` 归档回读）、删除确认（rc.3 无 `session/delete`，仅归档）、长按菜单其他动作、项目重命名/删除/排序、待处理/未读、稳定键 `LazyForEach`/分页懒加载、`session/search`、官方项目树/成员/项目设置/底部连接详情。
- 未设备注入 rename 业务拒绝/传输异常/协议异常/缺 title,seq/title-mismatch/missing/回读失败/重试/连点；这些仅代码 + 单测；设备实测成功路径、空输入禁用、取消路径。未做 P1-05 回归（A/B 快切 20 次、多视口/旋转/折叠/浅色/大字体/TalkBack、断线/401/403 等）；当前仅 440vp 深色单栏。未测超长标题/输入法中文组合（`uitest` 直接注入文本）。
- 新会话已被重命名但保留（无删除接口）：Host 仍 23 会话 / 2 项目 / blank 10 / running 0（A 21/9、B 2/1）；P1-04b 的 20:08 空白 3 事件快照为历史封存，当前新会话为 4 事件；P1-03a/P2-04a 22 会话旧快照仍是历史。原生仍实验预览，不默认切 Web。

**red 独立复核（2026-12-18 20:50 +08，只读；16 文件 [`red-audit/`](../artifacts/native/P1-04c/red-audit/)；§4L.6）**：**通过（有保留，仅切片）；未决 must-fix 0 项。** 独立复跑 133/133；HAP/设备 updateTime 20:30:59.052、installTime 不变、Mission #130；fresh 只读 Host 23/2（21+2）/blank 10/running 0，与作者 after 23/23 深等；before→after added 0/changed 1/removed 0（仅 title null→`P1-04c 重命名核对`、asOfSeq 2→3）；新会话 JSONL 3 帧/5 行/4 事件（seq3 session/title source user messageSeqs []）、view 4/0/0/0/4；P2-04a 162/18/15/0/123、18 rpcId distinct/count=1、离线草稿 0；workspace 1243 B/sha `ae59e6da…`/成员 3/2 未变；12 图/12 dump 逐项；`git diff --check` 0；历史 P1-03a 52/52、P2-04 48/48、P1-04b 44/44、P2-01 66/66 未改、§4I/§4J、§4K.6/§4K.7 核对通过；全仓泄漏 0 命中/新 user-path 0/12 图字节 0,0。**低项（均不阻断）**：L1 B 2/1 不在 P1-04c UI 视口、仅 Host 证实 → 收口已改 README/device-facts/ui-evidence-summary/§4L.2/§4L.4 的归属措辞（未补 B 截图，不称 UI 看过 B）；L2 既有非空标题预填仅代码审阅（未在设备打开其重命名对话框）；L3 `openSessionMenu` 未挡 create error/uncertain；L4 `openRenamedSession` missing 分支消息报错而 `renamePhase` 仍 success；L5 `parseSessionRenameValue` 原样返回 title、精确等值回读会 mismatch（保守不误报成功）→ L2–L5 已披露于 README §6 与 §4L.4/§4L.7，**不改代码/HAP**。**lead 收口（2026-12-18 20:52 +08；仅 docs/README/证据文本/leak-scan/manifest；无代码/HAP/设备/Host 变更）**：§4L 标题/阶段、§4L.2/§4L.4/§4L.5/§4L.7、§0/顶部/P1 行/§8、README §7/§8、本节同步；P1-04c manifest **55 = 39 作者 + 16 red-audit**；P1-03a **52/52**、P2-04 **48/48**、P1-04b **44/44** 仅追加 README 后续状态（P1-04c HAP 86b647dc…、Host 23/2、P1-04b 新会话现为 `P1-04c 重命名核对` 4 事件）+ 重跑 leak-scan + 重算 manifest，历史证据与 red 结论不变；P2-01 66/66 不动；**P1 三框 `[ ]`、P2 六框 `[ ]`、P1-03/04/05 与 P2 完整未通过、原生仍实验预览**；收口提交见 §4L.7/§8 及 README。

## 14. P1-04d 会话归档/恢复 + `workspace/follow` 归档状态回读切片（2026-12-18 21:01–21:04；lead 自测 → red 独立复核：通过（有保留，仅切片）；无未决 must-fix；lead 收口 21:22（收口提交 `231f7ba`）；不计完成）

> 范围：P1-04「归档、恢复」的 **cwd 本机降级**子切片；`workspace/follow` 首次 wire 接入（仅消费 `archivedSessionIds`）。**不是 P1-04 完整交付，不勾 P1-03/04/05 三框；P2 六框仍 `[ ]`；仍不是官方项目树/成员语义；删除确认（rc.3 无 `session/delete`）、待处理/未读、稳定键懒加载/分页、项目创建/重命名/删除/排序、`pinnedSessionIds` UI 未做。** 证据 [`artifacts/native/P1-04d/`](../artifacts/native/P1-04d/README.md)。

**构建 / 测试 / 设备**：基线 HEAD `2834024`（P1-04c 收口）；最终 HAP `98d7a7baaffc54b0fa78d9ba45b74573d36b15c8d1e396049fd6fee2943b05ce` / 3,398,419 B / mtime 2026-12-18 21:01:37.329 +08；`build.txt` = `BUILD SUCCESSFUL in 9 s 255 ms`（33 tasks，17 executed/16 up-to-date）；设备 updateTime `1797598899320` = 21:01:39.320 +08、installTime 1797582584917 不变、Mission #136 FOREGROUND（冷启动后）。**透明披露 2 次构建**：首构建 `d3ee0b07…`（3,397,717 B / 21:00:47）因 `workspace/follow` open 的 `args` 被 `{args:{}}` 双重包装，首次启动显示 `workspace/follow 回读失败`；未发写 RPC、无截图/dump 保留；修 `buildMuxOpen(id,'workspace/follow',{})` 后重建最终 HAP；`build-first-rejected.txt` 留档。单测 **143/143**（旧 133 + 新 `session-archive.test.ts` 10）；仅 3 个源码/测试文件改动：新 `session-archive.ts` 333 行、新 test 212 行/10 测、`NativeWorkspacePage.ets` +734/−32（3946→4648 行）。

**已实现并设备实测（最终 HAP；真实 Host；13 图/13 dump）**：
- `workspace/follow`：新开 `/api/remote.mux`，`buildMuxOpen(wsFollowId,'workspace/follow',{})`（`payload.args={}`）；首帧 baseline 实测 `items=2`（B 2 成员、A 3 成员）、`archivedSessionIds/pinnedSessionIds`；`applyWorkspaceFollowFrame` 校验 items/集合，支持 baseline/replace/upsert/remove/order/archived/pinned、未知帧忽略；订阅失败显示 `workspace/follow 回读失败（刷新可重试）`，不自动重连；`aboutToDisappear` 停连。`archived`/`pinned` 增量未在真实 Host 观察到（仅合同+单测）；每次写后重开连接取 fresh baseline。
- 列表：默认隐藏已归档行（`partitionSessionsByArchived`），新增第 4 chip `已归档 N`（选中态/清除）；已归档视图只展示 archived 池，搜索仍生效；摘要 `共 23 个会话` / `共 22 个活跃会话 · 已归档 1` / `已归档 1 个会话`；A 21/9 → 20/8 → 21/9（B 不在视口，仅 Host 快照 2/1）。
- 菜单/对话框：默认行菜单 `重命名会话` + `归档会话` + `取消`；已归档行菜单仅 `恢复会话` + `取消`（说明随状态切换）；确认对话框写明只改 `archivedSessionIds`、不删会话/消息、只发一次、成功后新基线回读、不自动重试。`openSessionMenu`/行点击/`isCreateBlocked` 增加 archiveBusy/Open 守卫；`projectRenderKey` 纳入 showArchived/archivedIds/phase。
- 写与状态机：`{request:{sessionId}}` → `workspace/archiveSession` / `workspace/unarchiveSession`；响应严格 `{archivedSessionIds:string[]}`；业务拒绝 `rejected`（primary `重新归档/恢复`，仅再次显式点按重发）；传输/畸形响应 `uncertain`、回读失败 `uncertain`、回读不一致 `mismatch`、列表缺行 `missing`（primary 均只重读 baseline，不重发）；写被接受后**不乐观隐藏**，以 `classifyArchiveReadback` 在新 baseline 上 `actual === desired` 且 `present` 才 `verified`。
- 实测成功路径：长按 `P1-04c 重命名核对`（`session-0eedc011-2f71-421d-880d-a47817f1bb04`，非任何 workspace 成员）→ 归档确认 → 一次 workspace/archiveSession → 新 baseline `archived=1` + hilog `archive verified desired=true` → `会话已归档` / `已归档并回读：…（archived 1 项 · 146 ms）`、`共 22 个活跃会话 · 已归档 1 · 2 个项目`、A 20/8、目标行隐藏 → `查看已归档` → 已归档视图 1 会话/1 项目（仅目标行）→ 长按仅 `恢复会话` → 恢复确认 → 一次 workspace/unarchiveSession → 新 baseline `archived=0` + verified → `会话已恢复` / `已恢复并回读：…（archived 0 项 · 41 ms）`、23/2、A 21/9、目标回 A 首、自动回默认 → 关闭横幅 → `已归档 0` 空视图（`已归档 0 个会话 · 0 个项目` + 页脚，无专门空态卡，L3）→ 清除 → 刷新（新 baseline）→ 强停冷启动（23/2、A 21/9、archived 0、无横幅）。
- Host/workspace 回读：before/archived/after 三次 `session/list` 均 **23 行且 byte-identical**；workspace items 相同（成员 3/2、顺序 B→A）；pinned `[]` 全程；`archivedSessionIds [] → [target] → []`；`workspace.json` 1243 B/sha `ae59e6da…` → **1301 B/sha `98a500b5…`**（archived `[target]`，mtime 21:02:23.165）→ 1243 B/sha `ae59e6da…`（archived `[]`，mtime 21:02:59.939，before/after 内容同 sha）。目标会话 JSONL 未被触碰：3 zstd 帧/5 行/4 事件、title `P1-04c 重命名核对` seq 3、0 UI entries、490 B/sha `4997bb46…`、mtime 20:33:06.128 不变；P2-04a 主会话 JSONL 162/18/15/0/123、mtime 19:18:03.828 不变，行 title `对话阅读器就绪`/updatedAt 1797592681492/projectionsAsOfSeq 161 不变。
- **设备写** = 一次 `workspace/archiveSession` + 一次 `workspace/unarchiveSession`（均一次确认触发；无自动重试）；**设备前 Node 合约预检**同目标 archive→unarchive 各一次（用于确认 `{request:{sessionId}}`/响应 `{archivedSessionIds}` 及非官方成员可归档；`workspace.json` 内容回到 1243 B/sha `ae59e6da…`，mtime 20:57:44.943；预检不算设备证据，before 快照在预检恢复后）；详细披露见 README §6 L1/L2。

**未实现 / 未验证（P1-03/04/05 完整未通过；P1 三框 `[ ]`；P2 六框 `[ ]`）**：仍 cwd 本机降级分组，`workspace.items/sessionIds` 仅校验不组树（P1-03 项目树未做）；`pinnedSessionIds` 仅解析不用于 UI（既有置顶仍本机偏好）；`archiveAllSessions`/pin/unpin/insertSessionBefore/项目写均未做；删除确认 rc.3 无 `session/delete` 未做；待处理/未读、`session/search`、`LazyForEach`/分页懒加载未做；错误/uncertain/mismatch/missing/回读失败/重试/连点仅代码+单测，未设备注入；`workspace/follow` 增量未 wire 观察；B 组不在任何截图视口（Host 2/1）；仅 440vp 深色单栏模拟器；未做浅色/大字体/旋转/TalkBack/P1-05 回归；在已归档视图点 `新建` 的行为未实测（L4）；空已归档视图无专门空态卡（L3）。


**red 独立复核（2026-12-18 21:21 +08，只读；16 文件 [`red-audit/`](../artifacts/native/P1-04d/red-audit/)；acceptance §4M.5）**：**通过（有保留，仅切片）；未决 must-fix 0 项。** 独立复跑 143/143；fresh Host 23 行（A 21/9、B 2/1 Host-only）与 after 23/23；before/archived/after 23 行 byte-identical；archived `[]→[target]→[]`、pinned `[]`；workspace live 1243 B/`ae59e6da…`，内存按 archived `[target]` 重构 1301 B/`98a500b5…`；目标 JSONL 490 B/`4997bb46…`/3 帧/5 行/4 事件、P2-04a 主会话 162/18/15/0/123 未动；13 图逐张目视 + 13 dump 程序化一致；泄漏扫描 0 已知秘密/0 新增高风险/0 新增用户路径。两项披露（设备前 Node 预检 archive/unarchive 各一次；2 次构建、首构建因 args 双重包装被拒且无写无证据）均判披露充分；red 低项 R-L1–R-L7 均不阻断（见 acceptance §4M.5/review.md §4），lead 收口 21:22（收口提交 `231f7ba`）已在 README L10–L11/§4 注/§1.1 与 evidence 文本记录（见 §14 上文及 §4M.6）；**lead 收口仅 docs/README/证据文本/leak-scan/manifest/red-audit 原样纳入，无代码/HAP/设备/Host 变更**；P1-04d manifest 收口 **59 = 43 作者 + 16 red-audit**。

## 15. P1-03c Host 官方项目树 + 未分组会话 + 按项目 `workspaceId` 新建归属切片（2026-12-18 21:29–21:34；lead 自测 → red 独立复核 21:48 通过（有保留，仅切片）；未决 must-fix 0 项；lead 收口 21:51；不计完成）

> 范围：P1-03「官方项目树/成员顺序/未分组/同名/展开折叠与本机置顶/按项目新建归属」子集，回归 P1-04 归档/恢复在官方树下的显示。**不是 P1-03/04/05 完整交付，不勾三框；P2 六框仍 `[ ]`；原生不默认切 native；Web 未改。** 证据 [`artifacts/native/P1-03c/`](../artifacts/native/P1-03c/README.md)。

**构建 / 测试 / 设备**：基线 HEAD `bd51372`（P1-04d 终稿）；最终 HAP `737c3006ff1adc7f809a24f8b71b0486a687e77b42314bbdc0baf0d75f6621c9` / 3,439,366 B / mtime 2026-12-18 21:29:28.857 +08；一次构建（`BUILD SUCCESSFUL in 10 s 50 ms`，无失败/被拒构建）；一次安装，updateTime `1797600584546` = 21:29:44.546、installTime 不变；冷启动后 Mission #137 FOREGROUND。单测 **156/156**（旧 143 + 新 `session-project-tree.test.ts` 12 + `session-create.test.ts` 新增 1）。设备 **18 图 + 19 dump**（`ui-19` dump-only），Host 快照 before 23 / after 24（无归档中间 Host 快照；中间态由 ui-10/11 + hilog 证明，见 README §6 L1）。

**已实现并设备实测**：ws ready 且 items>0 时 `buildOfficialProjectBrowser` 按 Host `items` 顺序（B→A；不按 updatedAt）、`item.sessionIds` 成员顺序（不按 updatedAt）、同名按 items 标题（`同名 · 按路径区分` + `%TEMP%` 路径）、未加入任何项目者进 `未分组会话`（按最近，pin 优先，无新建）；`Host 项目`/`未分组` 角标；本机项目置顶/收起/展开/搜索/状态筛选（`匹配 11 / 24 · Host 项目 2 · 未分组 8`）；`Host 项目 N` 为当前有匹配行的可见项目组数。`pinnedSessionIds` 非空时组内/未分组 pin 优先有纯单测，**设备始终 `[]`，未观察非空**。`buildWorkspaceSessionCreateArgs` → `{request:{workspaceId}}`（仅 workspaceId，无 cwd/幂等键）；B 一次新建成功 → 新会话 `session-814ba92c…`（title null/blank true，B 首行），横幅 `Host 项目成员已回读（103 ms）`，`共 24`（B 3 / A 3 / 未分组 18）；Host after 确认既有 23 行 byte-identical、B 前插、A 不变、未分组 18 不变、archived/pinned `[]`。归档/恢复在官方树下回归：未分组目标归档 → 22 活跃/已归档 1/未分组 17 → 已归档视图仅未分组 1 → 恢复 23/2/18；设备写共 3 次（一次 archive + 一次 unarchive + 一次 create），无预检写、无自动重试，`session/create` 不可回滚（当前 Host 24 会话）。

**未实现 / 未验证**：项目创建/重命名/删除/insertBefore、最近列表/设置/底部连接详情、项目或会话手动排序、`pinSession`/`unpinSession` 动作、`origin=subagent/side` 过滤、项目标题独立搜索、`session/search`、分页懒加载/稳定键、待处理/未读、删除确认（rc.3 无 `session/delete`）均未做；`pinnedSessionIds` 非空排序仅单测；ws 失败/空 items/重连瞬态、未知/重复成员、空标题、归档中间 Host 快照、新建/归档/恢复异常分支未设备注入或未抓取；仅 440vp 深色单栏模拟器/单 Host；P1-03/04/05 完整仍未通过。（注：§17 P1-03e/04e 已补「最近会话」视图、`origin=subagent/side` 过滤与本机每页 10 条稳定键分页；服务端分页/搜索仍未做。）

**red 独立复核（2026-12-18 21:48 +08，只读；16 文件 [`red-audit/`](../artifacts/native/P1-03c/red-audit/review.md)；acceptance §4N.5）**：**通过（有保留，仅切片）；未决 must-fix 0 项。** 独立 156/156；HAP/设备/Mission #137 一致；fresh Host 24（B3/A3/未分组18、blank 11、running 0）、archived/pinned `[]`；before 23→after 24 added 1/removed 0/changed existing 0；18 JPEG 逐张目视 + 19 dump 程序化核对、真实 Host-after 重放 blank 11/24；独立泄漏扫 `pass=true`（全仓 1406 文本/491 已知值/0 命中、18 JPEG 0 命中/0 重复图）；披露充分（写 3 次、无预检写/无自动重试/无未披露写）。低项 R-L1–R-L12 均不阻断（含 R-L5 空标题页面路径不可达需澄清、L3 无原始 upsert/hilog 行、L9 成员等待无超时）；已由 lead 收口加注/处置。**red-audit 16 文件原样纳入；P1-03c manifest 收口 65 = 49 作者 + 16 red-audit；**收口提交 `fcdeca9c363ac8fb0f0b9fd5932bbd78b0f15477`（21:51:26 +08；24 files +1508/−30）；red 终稿轻量只读复核 task-27（2026-12-18 21:54 +08；未写文件）维持通过（有保留，仅切片）、无新增 must-fix；final record 见 README §8/acceptance §4N.6/§8/git log。**
## 16. P1-03d Host 项目管理（项目注册 / 重命名 / 项目顺序 / 删除注册）+ 默认树空项目组切片（2026-12-18 22:00–22:05 lead 自测；red 独立复核 22:23 通过（有保留，仅切片）；lead 收口 22:26；task-29 终稿轻量复核维持；不计完成）

**范围**：在 P1-03c 官方项目树之上补 P1-03「项目创建 / 重命名 / 删除 / 排序」写路径与空项目可见性：`新项目`（手动输入 Host 上已存在目录的绝对路径；不调用手机文件选择器、不调用 Host 目录选择器、app 不创建目录）→ 一次 `workspace/create {request:{path}}`；点 Host 项目标题/路径 → `Host 项目管理` → `重命名项目`（一次 `workspace/rename {request:{workspaceId,title}}`）、`上移/下移项目`（一次 `workspace/insertBefore {request:{workspaceId,beforeWorkspaceId?}}`）、`删除项目注册`（一次 `workspace/delete {request:{workspaceId}}`）；每个动作经确认对话框、无预检写、无自动重试，成功只由 fresh `workspace/follow` baseline 回读判定（不乐观修改）。
**构建 / 测试 / 设备**：基线 HEAD `3edf7916cb1a451005c6b4aa005cce7f160560bb`（P1-03c final record）；最终 HAP `cc36d5eef46cbcf509c2b0301302fc14e81ade429e078905f23c7bfafd2c3b18` / 3,604,230 B / mtime 22:00:29.221 +08；2 次成功构建（首构建重复 id 告警→拆 create/rename input id 后重建）、0 失败、1 次安装（updateTime `1797602443984` = 22:00:43.984 +08；installTime/firstInstallTime 不变）；冷启动后 Mission #142 FOREGROUND；**175/175 单测**（19 文件；旧 156 + 新 `workspace-admin` 17 + `session-project-tree` 2）；**22 图 + 23 dump**（ui-23 dump-only）；Host before 24 会话 / 2 项目 B→A / archived,pinned `[]` → 过程 3 项目 `alpha→B→A`（create）、改名 `P1-03d 临时项目`、`B→alpha→A`（move-down）、`alpha→B→A`（move-up）→ delete 后 B→A / 24 行与 before byte-identical；冷启动仍 24/2/18。
**已实现并设备实测**：`workspace/create`（`created:true`，alpha workspaceId `0e71a541-f01e-4e3a-96a3-6522a429ab83`，path `D:\dsh-fixtures\p1-03d\alpha`，0 成员，前插并空组可见，notice 149 ms）；`workspace/rename`（title 变更、path/顺序/成员不变，140 ms）；`workspace/insertBefore`（下移 beforeWorkspaceId=A `74bf1a10…`，184 ms，index 1/3；上移 beforeWorkspaceId=B `0dc16202…`，153 ms，index 0/3）；`workspace/delete`（`{deleted:true}`，159 ms，Host 2 项目 B→A，fixture 目录仍在，无会话变化）；`workspace/invalid-path` 拒绝（不存在的 `D:/dsh-fixtures/p1-03d/missing`，中文错误、`重新提交`、无自动重试、状态不变）；`Host 项目管理` 菜单与对话框、未变/空输入禁用、空组 `该项目暂无会话…` 提示、冷启动持久性。设备共 **6 次 workspace RPC**（5 接受 + 1 拒绝；无 `session/create`、archive/unarchive、pin/unpin、insertSessionBefore、session rename/delete 或其他写）；B/A 与 24 行全程不变。
**未实现 / 未验证**：**0 Host 项目时不能在 app 内注册首个项目（red MF-1；`新项目` 依赖 `officialTreeActive()`=ready 且 `wsItems.length>0`，0 项目时禁用；0 项目未设备实测；切片限制保留、后续切片补）**；Host 目录选择器（手动输入绝对路径，仅一次 invalid-path）；有成员项目的删除（仅空临时项目设备实测，成员转未分组未实测）；新建空项目内创建会话未点；`created:false` 幂等、`workspace/name-conflict`、`workspace/not-found`、超时/响应畸形/回读 mismatch 或 uncertain、重新提交/重新读取项目状态未设备注入（单测/代码覆盖）；空项目组在搜索/状态筛选/已归档隐藏仅单测；未点顶栏刷新/搜索/筛选/归档；仅 440vp 深色单栏；无原始 RPC/mux 帧日志，hilog 仅部分 tail（W1 create verified 行未捕获）；`final-18/19` 列表滚动、`final-22` 错误态、`ui-23` dump-only。仍缺 P1-03 主机标识/连接详情/设置/远端项目置顶/会话手动排序/项目搜索分页（最近会话、origin 过滤、本机稳定键分页已由 §17 P1-03e/04e 补齐；服务端分页/搜索仍未做）；P1-04/05、P2-04 完整未做。**P1 三框 `[ ]`、P2 六框 `[ ]`；P1-03/04/05 完整仍未通过；原生实验预览、不默认 native；Web 未改。**
**red 独立复核与收口**：red-verifier 22:10–22:23 独立复核 → **通过（有保留，仅切片）；未决 must-fix 0**（原 MF-1 为明示 0 项目切片限制、不修代码/不重建 HAP、不是已修复；R-L13–R-L17 低项/保留项）；lead 收口 22:26（收口提交 `57ad0009f43a3420f98d322d1e7fbef367b71c2c`；red-audit 17 文件原样纳入；manifest 81 = 64 作者 + 17 red）；red task-29 终稿轻量复核维持通过，无新增 must-fix；N-L1/N-L2 doc-only 已在终稿记录修正。详见 acceptance §4O.5/§4O.6 与 README §7/§8；不计完成。

## 17. P1-03e/04e 「最近会话」本机视图：最近更新排序 + origin 过滤 + 稳定键本机分页切片（2026-12-18 22:35–22:48 lead 自测；red 独立复核 23:03 通过（有保留，仅切片）；lead 收口 23:06；task-31 终稿轻量只读复核 23:08 维持通过（有保留，仅切片；未决 must-fix 0；无新增 must-fix）；final record 23:09；不计完成）

**范围**：在 P1-03d 之后补 P1-03「最近」与 P1-04「稳定键分页」的本机切片：原生会话列表页新增「项目树 / 最近」本机视图切换；`最近` 为扁平视图——按 `session/list` 的 `updatedAt` 降序（同时间 `sessionId` 升序、Host `pinnedSessionIds` 优先）排列；按 Web 侧栏 `sessionVisible` 规则排除 `origin=subagent/side`（项目树与最近均过滤）；每页 10 条本机分页（首屏 10，显式点「加载更多」+10：24→10→20→24；`ForEach` 稳定 `sessionId` key）；搜索/状态筛选/已归档空态/无匹配沿用本机规则并复位分页。**不调 `session/search`、不做服务端分页、不新增 RPC、不写 Host。** 新 `core/sessions/session-recent.ts` 199 行 + `tests/unit/session-recent.test.ts` 250 行/13 测；`NativeWorkspacePage.ets` +364/−4（5898→6258 行）。设备 24 行 `updatedAt` 全唯一；`sessionId` 升序 tie-break 仅单测/合成、设备未触发（R-L3）。
**构建 / 测试 / 设备**：基线 HEAD `085aa8a`（P1-03d final record）；feat `0a80201bee3cb8d49e1bca6824ea5ef826feab28`（22:49:58 +08；3 files +813/−4）；最终 HAP `3caa97a863100c11cd592b9cf408135c3369ddb66a503e16f58a648d3993d443` / 3,666,636 B / mtime 22:43:24.316 +08；设备 updateTime 22:43:27.576 +08、installTime 不变、Mission #165 FOREGROUND；**188/188 单测**（20 文件；旧 175 + 新 13）；**3 次成功构建 / 0 失败 / 3 次安装**（build 1 `182efd7e…`、build 2 `3ad1590f…` 为已披露 UI 迭代并安装，全部证据仅绑定 build 3）；15 张 1320×2232 JPEG + 15 份可读 dump；`host-readonly-check.txt` **13/13 PASS**（host-after 24 行与 P1-03d host-before 完全相同、2 项目 B→A、未分组 18、archived/pinned `[]`）；**本切片 app 写账 = 0**（无 workspace/*、session/create、session/rename、session/prompt、archive*、pin*）。
**已实现并设备实测**：项目树/最近切换（`session-view-tree`/`session-view-recent`；默认 tree，本机内存偏好）；最近 24 行 `updatedAt` 降序（21:32、20:08…；`P0-04` 4 行按 updatedAt 22:24:00.266 / 22:23:58.245 / 22:23:56.201 / 22:23:49.960 降序，设备无同 updatedAt；ui-07 视口仅捕获前 2 行，4/4 计数可见，后 2 行身份由 host-after + 本机规则确定，R-L6）；分页 10/24 → 点一次 20/24 → 再点 24/24 且按钮消失；空对话筛选 11/24（10/11 → 加载 1 → 11/11）；搜索 `P0-04` 4/24、`no-such-xyz` 无匹配、已归档 0 空态（新项目禁用）；长按首行共享会话菜单（显示 owner 项目 same-name 与 `%TEMP%` cwd，仅打开→`session-menu-close` 关闭，无写）；回项目树 24/2/18；再进最近复位 10/24；最近副标题 `更新 HH:mm · 项目/未分组 · shortSessionId`（前 18 字符 + `…`）；菜单底部「分页懒加载仍为后续」已更正为「本机每页 10 条分页」。
**未实现 / 未验证**：origin 过滤仅单测/静态（设备 24 行 origin 全空、已排除 0）；Host pinned 非空置顶仅单测（设备 pinned `[]`）；本机分页非服务端分页/搜索（仍一次 `session/list` 全量 24 行后本机切片，不调 `session/search`）；空对话 11 行全显示（沿用 app 现有行为，非 Web current-blank-only）；最近副标题仅 shortSessionId（完整 ID 在 `.id`/dump/accessibilityText）；最近 = `updatedAt` 非事件实时时间；cwd 降级/0 Host 项目路径、非空已归档+最近未设备实测（仅归档空态）；最近行点按打开历史未实点（仅长按菜单并关闭）；搜索设备实测限 ASCII；CUA Emulator 本轮不可用，证据为 hdc `uitest`/`dumpLayout`/`snapshot_display`，无原始 RPC/mux 帧日志；**R-L1（高关注静态风险，未设备复现）**：最近列表 `ForEach` 仅以 `sessionId` 为 key、无 revision 盐；同 sessionId 内容变化（最近行重命名成功/刷新 title·updatedAt·blank/项目改名改 owner 标签）未设备验证，可能显示旧行；本切片不修代码/HAP，README §6 L14 明示，下一片修 key/换数据源并设备复验；**R-L5**：全 hidden-origin 走「没有匹配的会话」卡片 + origin 解释 + 无效清除按钮（仅静态/单测，README L15）；**R-L6**：ui-07 仅 2/4 行直接可见（L16）；**P1-03d MF-1（0 Host 项目时 `新项目` 禁用、app 内不能注册首个项目）仍未修、不称已修复**；P1-03 主机标识/连接详情/设置/远端项目置顶/会话手动排序、P1-04 待处理/未读/删除确认/服务端分页/搜索、P1-05 完整回归、P2-04 完整均未做；P1 三框 `[ ]`、P2 六框 `[ ]`；P1-03/04/05 完整仍未通过；原生实验预览、不默认 native；Web 未改。
**red 独立复核与收口**：red-verifier 23:03 独立复核（只读；对象 HEAD `a64ad30` / feat `0a80201`）→ **通过（有保留，仅切片）；未决 must-fix 0**；独立 188/188 单测、逻辑 51/51、静态 25/25、证据 56/56、Host 11/11、15 JPEG 逐张 + 15 dump、red leak pass；R-L1–R-L6 低项（R-L1 ForEach 无修订盐→README L14；R-L5→L15；R-L6→L16；R-L2–R-L4 文档口径已更正）；lead 收口 23:06（§4P.6；red-audit 15 原样纳入；manifest **56 = 41 作者 + 15 red**；作者 leak 0 高风险 + 1 既有 baseline）；P1-03d MF-1/R-L13–R-L17 仍未修；P1 三框/P2 六框 `[ ]`；仅切片、不计完成；task-31 终稿轻量只读复核（23:08 +08；对象 HEAD `fae260c`）维持通过（有保留，仅切片）；未决 must-fix 0；无新增 must-fix；N-L1/N-L2 doc-only 已在本终稿记录修正（R-L6 引用改 §0/§6 L16；task-31/收口占位回填）；收口提交 `fae260cefe18497d68e9677af0071fd0da77af2b` / 23:06:14 / 23 files +1445/−48；final record 23:09；manifest 仍 56=41+15（red 15 未改）。详见 `docs/native-acceptance.md` §4P.5/§4P.6 与 `artifacts/native/P1-03e/README.md` §7/§8/§9。

## 18. P1-03f/04f（P1-05 回归）「最近行同键刷新修复（R-L1）+ 同键重命名设备回归」（2026-12-18 23:11–23:15 lead 自测；red 独立复核 23:21 通过（有保留，仅切片）；未决 must-fix 0；R-L1 关闭；lead 收口 23:23（`ff6faf5…`）；task-33 终稿轻量只读复核 23:25 维持通过（未决 must-fix 0；R-L1 关闭；无新增 must-fix）；N-L1/N-L2/N-L4 doc-only 已修、N-L3 低项；final record 23:26；不计完成）

**范围**：修复 P1-03e/04e red 复核 **R-L1**（最近扁平列表 `ForEach` 仅以 `sessionId` 为 key、无 revision 盐；同键内容变化可能显示旧行）。**只做此修复与同键重命名回归，不是 P1-05 完整交付**；不勾 P1-03/04/05 三框、P2 六框仍 `[ ]`；原生实验预览、不默认 native、Web 未改。

**实现（3 files +116/−1）**：`core/sessions/session-recent.ts` 新增纯函数 `recentRowRenderKey(item, listVersion, wsTreeRev, ownerLabel, archived, pinned)`（key 含 sessionId、listVersion、wsTreeRev、title/cwd/updatedAt/lastPromptAt/origin/parent、running/blank/agentAvailable、archived/pinned、owner name+cwd；分隔符 `\u001f`）；`NativeWorkspacePage.ets` 新增 `recentRowKey(item)`（owner 取 `recentOwnerGroup`，archived/pinned 取当前视图状态），最近可见行 `ForEach` key 改为 `this.recentRowKey(item)`；`tests/unit/session-recent.test.ts` +4 测。既有 `session/rename` 仍一次调用、成功后 `loadSessions()` 回读（`listVersion += 1`）并只读核对；不新增 RPC、无乐观写、无重试、无持久化。

**构建 / 测试 / 设备**：基线 HEAD `9d0fcff2696c6a434879593de71145323883e956`（P1-03e final record）；feat `826105d05759383d6d32d662acb7a20a0205eaee`（23:14:51 +08）；**1 次构建**（Build 1 = FINAL；`BUILD SUCCESSFUL in 11 s 180 ms`；33 tasks：17 executed / 16 up-to-date；warning 仅既有集，NativeWorkspacePage 612/621 为旧 611/620 因 +1 import 平移；无新 warning/ERROR）；最终 HAP `ce05d6e70f89cdcb36933ac8bba27d49c63f0d7ccbf17e882eb8af16221cf641` / 3,669,608 B / mtime 23:13:28.451 +08；**1 次安装** `hdc -t 127.0.0.1:5555 install -r` → updateTime `1797606813851` = 23:13:33.851 +08；installTime `1797582584917`（16:29:44.917 +08）原始字段未变、firstInstallTime `1797501348643`；冷启动 Mission **#178** FOREGROUND；设备 440×744vp 深色单栏、1320×2232 px、HarmonyOS 7 / API 26。**192/192 单测**（20 文件；旧 188 + 新 4）；`session-recent.test.ts` 17/17。**15 图/15 dump**（6 张 pre-fix 旧 HAP + 9 张 final 新 HAP；1320×2232、sha256 15/15 互异、可读 dump 来自 raw 未入库）；作者 leak-scan 0 高风险 + 1 既有 P0-06 baseline。

**已实现并设备实测（同键刷新）**：**旧 P1-03e build3 HAP `3caa97a8…`** 复现：23:11:13 最近基线 10/24（行 2 `P1-04c 重命名核对`，session-0eedc011…）→ 长按/重命名/清空/输入 `R-L1-check` → 23:12:13 单次点保存 → banner `已重命名并回读：R-L1-check（seq 4 · 74 ms）`；23:12:23 滚回行 2 **仍显示旧题 `P1-04c 重命名核对`**（Host 已为 R-L1-check）→ stale 行设备复现。**新 HAP `ce05d6e7…`** 冷启动 23:13:43 → 23:13:47 进最近行 2 显示 `R-L1-check`（fresh load）→ 长按重命名（预填 R-L1-check）→ 清空后输入原题 `P1-04c 重命名核对`（23:14:11 dump 可读）→ 23:14:16 单次点保存 → banner `已重命名并回读：P1-04c 重命名核对（seq 5 · 72 ms）` → 23:14:23 滚回**行 2 立即显示 `P1-04c 重命名核对`**、`R-L1-check` 不再出现；23:14:36 关 banner；23:14:46 滚顶最终 10/24、行 1 新会话/行 2 原题。**同一 session、同一路径、同一 updatedAt 20:08 的 pre-fix vs final 对照**（`pre-fix-06` vs `final-07`）。CUA Emulator 本轮不可用，设备经 hdc `uitest`/`snapshot_display`。

**Host 写台账 / 前后差异**：仅 **2 次显式用户点按 `session/rename`**：W1 旧 HAP（`P1-04c 重命名核对`→`R-L1-check`，accepted seq 4，23:12:13）；W2 新 HAP（`R-L1-check`→原题，accepted seq 5，23:14:16）。均一次点保存只发一次；无自动重试/循环/脚本写；**无其他写 RPC**；无 Host 停/重启/重装。`host-before.json`（23:11:15.965 +08）vs `host-after.json`（23:14:28.879 +08）：24→24、added 0/removed 0、**changed 1 行仅 `projectionsAsOfSeq` 3→5**；title 恢复、updatedAt 1797595725027 不变、blank true 不变；`workspaceFollowBaseline` 全等（2 项目/18 未分组/archived 与 pinned `[]`）。**唯一持久差异 = 目标行 projectionsAsOfSeq 3→5**（两次真实重命名的不可逆 seq 标记）。

**未实现 / 未验证**：仅设备验证「重命名成功 → 最近行标题同键刷新」；刷新改 updatedAt/blank/running、项目改名影响 owner label、archived/pinned 翻转、快速连续重命名等仅 key 组合单测/静态，未设备注入；树分组既有 `projectRenderKey` 未重测；非 P1-05 完整（未做旋转/折叠/浅色/大字体/A-B 快切 20 次/草稿与锚点/后台任务/多窗口尺寸/断线/拒绝访问）；仅 1 会话/成功路径；错误/拒绝/回读失败/重试未设备注入（沿用 P1-04c 披露）；旧/新 HAP 为两次安装顺序对照非同一进程 A/B；未做 P1-03 主机标识/连接详情/设置/项目置顶/会话手动排序；未做 P1-04 待处理/未读/删除确认/服务端分页/搜索；**P1-03d MF-1（0 项目入口）仍未修**；P2-04 完整未做。

**red 独立复核与收口**：red-verifier 23:21 独立复核（task-32，只读；对象 HEAD `f267118` / feat `826105d`）→ **通过（有保留，仅切片）；未决 must-fix 0；R-L1 关闭（按原缺陷定义）**；独立 192/192 单测、recent 17/17、逻辑 30/30、静态 16/16、证据 26/26、Host 8/8、15 JPEG 逐张 + 15 dump、red leak 终扫 pass=true；作者 manifest 43/43、44 作者文件 blob=worktree；历史 52/65/44/55/59/48/66 + P1-03e 56 全绿；N-L1（README §9 作者数 41→43、§7 分工）与 N-L2（无 raw 帧/raw JSON/旧 HAP 不在盘、1 build/1 install 作者记录披露）已在 lead 收口修正/补充；N-L3（裸控制分隔符/owner 重建/全局重建；低，不阻断，后续加固）记录；red task-33 终稿轻量只读复核（23:25 +08；只读、未写文件；对象 HEAD `ff6faf5`）维持通过（有保留，仅切片；未决 must-fix 0；R-L1 关闭；无新增 must-fix）；N-L4（acceptance P1 行残留旧句“red 独立复核待做”）doc-only 已在终稿记录删除；lead 收口 23:23:24（收口提交 `ff6faf50f0958d6b37c1f7a22bd27687ef1c4490`；23 files +1237/−27；red-audit 16 原样纳入；manifest **59=43+16**；无代码/HAP/设备/Host 变更）；final record 23:26；R-L1 历史口径见 P1-03e README §6 L14/§7（当时未修历史，本切片已关闭）。

## 19. P1-03g/05b（P1-03/P1-05 只读切片）「连接详情弹层 + 设置入口」（2026-12-18 23:28–23:31 lead 自测；red 独立复核 23:37 通过（有保留，仅切片）；未决 must-fix 0；R-L1 关闭状态维持；N-L1 低项未修、N-L2/N-L3 doc-only 口径已补；lead 收口 23:42:00（`ab25404…`；20 files +1109/−58；manifest 43=29+14）；task-35 终稿轻量只读复核 23:43 维持通过（无新增 must-fix；N-L4 doc-only 已修）；final record 23:46；不计完成）

**范围**：新增只读连接详情底部弹层（侧栏连接卡 `connection-detail-open` 48vp 入口 / 右栏 `connection-detail-rail-open`），展示脱敏 Host 地址/Authority、连接阶段与代次、会话列表刷新时间/耗时/版本、Host 项目基线状态与计数；「刷新会话列表（只读）」复用既有 `loadSessions()`（只读 `session/list`），「设置与关于」关闭弹层并调用既有 `onOpenSettings()`。**不是 P1-03/P1-05 完整交付**；P1 三框/P2 六框 `[ ]`；不默认 native、Web 未改；P1-03d MF-1 仍未修。

**实现（3 files +607）**：新 `core/connection/connection-detail.ts` +171（`buildConnectionDetail` / `sanitizeOriginForDisplay` / `formatConnectionClock` + 类型；不联网/不读凭据；origin/authority 去 userinfo/query/fragment；非 ready 或加载中刷新禁用；listError 只驱动标志/提示）；`NativeWorkspacePage.ets` +290（`connectionDetailOpen`、open 先关抽屉/close/refresh/settings 委托、`ConnectionDetailRow`/`ConnectionDetailOverlay`、侧栏/右栏入口、根 Stack 条件渲染）；`tests/unit/connection-detail.test.ts` +146（8 项）。feat `a47a875f714be035139d12318fe22aafabd78dd0`（23:30:53 +08；构建早于仅测试文本的 amend：`SECRET_MARKER` 夹具，应用代码/HAP 未变；amend 后重跑 200/200）。

**构建 / 测试 / 设备**：基线 `ccbd7cd`；**1 构建 / 1 安装** — `BUILD SUCCESSFUL in 10 s 933 ms`；33 tasks：17 executed / 16 up-to-date；warning 仅既有集（NativeWorkspacePage 617/626 平移 +5；PairingApi/MarkdownView/ConversationView/Index/No signingConfig）；新 HAP `86060794…`/3,720,163 B/23:28:21.133；updateTime 23:28:26.216；installTime/firstInstallTime 未变；Mission #183 FOREGROUND；**200/200 单测**（21 文件；旧 192/20 + 8 新）；**8 JPEG + 8 dump**（`final-01..08`，23:28:35–23:29:16；1320×2232；8/8 唯一）。

**已实现并设备实测（只读流程）**：冷启动项目树 24/2/18（final-01）→ 菜单抽屉显示连接详情入口（final-02）→ 点连接详情：Host 地址 `http://2.0.1.2:3092`、Authority `2.0.1.2:3092`、已连通、`只读链路可用 · 连接代次 #1`、已加载 24 条、`刷新于 12-18 23:28 · 39 ms · 列表版本 #1`、Host 项目基线已就绪、Host 项目 2/置顶 0/已归档 0/树版本 #2（final-03）→ 点只读刷新：弹层留在原地、列表版本 #2、40 ms、项目块不变（final-04）→ 点设置与关于：既有设置弹层打开（final-05）→ 关设置回项目树（final-06）→ 重开弹层仍 #2/40 ms（final-07）→ 关闭回干净项目树（final-08）。

**Host / 写台账**：before 23:28:03.503 +08 vs after 23:29:19.110 +08：24→24；sessionsEqual=true；workspaceEqual=true；added/removed/changed 0；**0 写 RPC**（本切片用户操作触发的唯一额外 RPC 为既有只读 `session/list`，listVersion #1→#2；39→40 ms；冷启动既有初始化/列表/workspace 读取不计）；无 Host 停/重启/重装；无 raw RPC/mux 帧。`host-diff.cjs` 的 `writeRpcCallsObserved: 0` 是作者断言/硬编码字段，不是快照观测；快照仅证可见 Host 状态不变，不能证明被拒/不可见请求为零。作者 leak **0 高风险 + 1 既有 P0-06 baseline**；8 JPEG 目视；host 快照已脱敏。

**未验证 / 保留限制**：仅 440vp 深色单栏/单 Host/24 会话/2 项目；非 P1-03/P1-05 完整（无旋转/浅色/大字体/A-B 20x/键盘/多窗口/后台恢复/草稿锚点等）；未设备注入非 ready 阶段、listError、wsFollow connecting/error/off、0 项目、0 会话、非零置顶/归档计数；右栏入口 440vp 不可见（仅静态）；遮罩点击关闭仅静态；设置仅打开未切换；旧 HAP 仅基线观察非 A/B；构建早于仅测试文本 amend；P1-03d MF-1 仍未修；P1 三框/P2 六框 `[ ]`；不计完成。

**red 独立复核（task-34，23:37 +08；只读；对象 HEAD `63fc86f` / feat `a47a875` / 基线 `ccbd7cd`）**：**通过（有保留，仅切片）；未决 must-fix 0；R-L1 关闭状态维持（继承 P1-03f；本切片未重测重命名路径）；无新增 must-fix**。独立全量 **200/200**（21 文件；focused 8/8）、逻辑 **13/13**、静态 **22/22**、证据 **17/17**、host/hash **16/16**；8 JPEG 全 1320×2232、8/8 唯一且逐张目视 + 8 dump；final-06 40 ms 一致；只读成立、host 24→24 全等；作者 manifest 29/29、历史全绿；作者 leak 0+1 baseline、red 全仓 leak pass=true（repo 1595 文本 / P1 34 / scope 48 / known 563；0 命中/high-risk/new path/screenshot）；red-audit 14 文件（详见 `red-audit/review.md` 与 §4R.4/§4R.5）。

**N-L1–N-L3 / lead 收口（23:42 +08；manifest 43=29+14）**：**N-L2**（`writeRpcCallsObserved:0` 为作者断言、非快照观测）与 **N-L3**（“唯一 RPC”限定为“用户操作触发的唯一额外 RPC”；footnote “不发起新 RPC”指打开/关闭/设置跳转本身）为 doc-only，已在 README §5/§6/§4R.5 补口径；**N-L1**（无 scheme+path@ 误截、`formatConnectionClock(NaN)`）低边界健壮性、实际页面不产生，本切片不修、后续收紧；均非 must-fix。lead 收口 `ab25404c18e26aa71f7bab929027de9ed4fb90c0`（`docs(native): close P1-03g connection details review and sync evidence`，2026-12-18 23:42:00 +08；20 files +1109/−58；父 `63fc86f`）仅 README/docs/leak-scan/manifest 文本；red-audit 14 原样纳入（全 LF、与 red 快照逐字节一致，无 CRLF 例外）；无源码/tests/HAP/设备/Host 变更；P1 三框/P2 六框 `[ ]`。**red task-35 终稿轻量只读复核（23:43 +08；只读、未写文件；对象 HEAD ab25404）维持通过（有保留，仅切片；未决 must-fix 0；R-L1 关闭状态维持；无新增 must-fix）**；仅 N-L4 doc-only（§4R 状态 blockquote 旧句）已在 final record 修正；manifest 仍 43=29+14、44 文件 blob=worktree、全部文本 LF/0 CRLF；历史全绿；作者 leak 0+1 baseline；final record 23:46；最终 HEAD 以 git log 为准。

## 20. P1-03h/04g/05d（P1-03d MF-1 修复）「0 Host 项目官方树 + 首个新项目入口」（2026-12-18 23:49–23:53 作者自测完成；red 独立复核 2026-12-19 00:04 通过（有保留，仅切片）；未决 must-fix 0；P1-03d MF-1（0 项目入口）按本切片关闭；lead 收口 00:12:00（`a437dc8…`；22 files +1166/−37；manifest 41=25+16）；task-37 终稿轻量只读复核 00:15 维持通过（无新增 must-fix；N-L5 doc-only 已修）；final record 00:17；仅切片；不计完成）

- **范围与实现**：`workspace/follow` ready 即官方项目树——包括 **0 个项目**（全部会话在未分组；`新项目` 可达）；`workspace-admin.ts` 新增 `workspaceTreeIsOfficial(wsFollowState)`（不看项目数）、`WorkspaceCreateEntryState` + `canOpenWorkspaceCreate`（ready 且无 disposed/归档/激活弹层/写忙）；页面 `officialTreeActive()` 与 `canOpenProjectCreate()` 改用之。新建沿用既有 `workspace/create`→`workspace/follow` 回读（index 0/title/path/`created:true`）；无新端点、无自动重试。
- **基线/构建**：基线 `e56cf4521a51bf31283f4df6f75f0d7f96115b5d`（P1-03g final）；feat `7a7e7061e24ce0f0e572dcb3f0283a27019e8b5b`（23:53:06 +08；3 files +131/−5）；204/204 单测（21 文件；+4：0 项目官方树/入口、非 ready/归档/disposed 守卫、9 忙/弹层守卫、首次 create 回读 index 0）；1 构建（10 s 822 ms；33 tasks 17 executed/16 up-to-date；warning 仅既有集，NativeWorkspacePage 619/628 = 旧 617/626 +2）；HAP `bd393e05c7ece5d751eea3286c71cf79ec4a623a684b3c16f047de54cc90fe88`/3,722,204 B/23:49:33.354；1 安装（updateTime 1797609016585 = 23:50:16.585 +08；Mission #184）。
- **设备/Host（重要披露）**：原 runtime `%TEMP%\dsh-native-p04`（24 会话/2 项目/18 未分组）被**临时停/重启各一次**，以在相同 origin 2.0.1.2:3092 启动一次性空副本 `%TEMP%\dsh-native-p04-empty`（仅 `home/storages/workspace.json` 改写为空 store 226 B；空副本先在 127.0.0.1:3093 只读探测 24 会话/0 项目）。App 原配对直接认证；空副本设备实测：0 项目官方树 + `新项目 enabled clickable` → 弹层 → 输入 `D:\dsh-native-p103h-fixture` → `确认注册` → 提示 `已注册 Host 项目并回读：dsh-native-p103h-fixture（created:true · Host 项目 1 个 · 298 ms）`、Host 1/未分组 24/新项目组 0 会话；停副本、重启原 runtime 后冷启动回到 24/2/18（final-05）。**原 runtime 重启后 6/24 会话摘要仅运行时字段 `agentAvailable:true→false`、`projectionsKind:sequenced→cached` 变化**；稳定字段/workspace/归档/置顶/持久化 `home/sessions`+`home/storages`+`home/profiles` 文件树与备份一致；原 runtime 0 写；空副本 24→24 会话全等、项目 0→1（added `dsh-native-p103h-fixture`/workspaceId `98f7441b-f488-4655-a5c7-2c4de77d265e`/0 members）、1 次显式 `workspace/create`。无 raw RPC/mux 帧；`authorReportedWriteRpcCalls` 为作者台账、非快照观测（原 0/空副本 1）；快照不证明被拒/不可见请求为零。
- **低项/限制**：N-L1 长项目名（27 字符）使项目卡头 `Host 项目` 徽标被 `新建` 部分遮挡（既有 P1-03d 组头样式，本切片未修；标题/路径/计数 dump 完整）；N-L2 原 Host 重启副作用（见上，未回归重启后发送/停止/follow）；N-L3 台账口径；旧 P1-03g HAP 被替换、非 A/B；仅 440vp 深色单栏、一个空副本，未做旋转/浅色/大字体/0 会话/0 项目且 0 会话/0→1 后 rename-delete-排序回归；P1/P2 框仍 `[ ]`、不默认 native、Web 未改；非 P1-03/04/05 完整。
- **证据**：`artifacts/native/P1-03h/`（README、5 JPEG + 5 可读 dump、4 脱敏 Host 快照、host-diff、build/unit/device/hap/ui 摘要、leak-scan）；作者 leak 0 + 1 既有 P0-06 baseline；red 全仓 leak **pass=true**（1632 文本 / P1 范围 46 / 5 JPEG；0 known-secret、0 NEW high-risk、0 NEW user-path、0 screenshot secret/path byte）。临时残留：`%TEMP%\dsh-native-p04-empty`（停）、备份目录、`D:\dsh-native-p103h-fixture` 空目录（repo 外）。

- **red task-36 / lead 收口（2026-12-19 00:04 / 00:12 +08；manifest 41=25 作者+16 red）**：red 独立 204/204（21 文件；focused 21/21）、逻辑 12/12、静态/范围/docs 18/18、证据 11/11、host/数据目录 14/14、manifest/blob/历史/LF 6/6；5 JPEG 逐张目视 + 5 dump；red-audit 16 原样纳入；41 rows/42 文件（含 manifest）、全部 LF/0 CRLF、blob=worktree；历史 52/65/44/55/59/48/66 + P1-03e 56 + P1-03f 59 + P1-03g 43 全绿；作者 leak 0+1 baseline、red 全仓 leak pass=true；P1/P2 框 `[ ]`。**N-L1** 长项目名使项目卡头 `Host 项目` 徽标被 `新建` 部分遮挡（既有 P1-03d 组头样式）→ 低项、未修、披露。**N-L2** 原 Host 停/重启后 6/24 会话仅 `agentAvailable:true→false`、`projectionsKind:sequenced→cached` 运行时派生字段变化 → 环境副作用，red 明确**不判 must-fix**、按保留限制接受：原 runtime workspace/归档/置顶/持久化数据（home/sessions+home/storages+home/profiles）与 61 文件备份全等；6/24 变化已披露；**不得称“原 Host 完全恢复/24 会话全等”**；重启后未回归发送/停止/follow，后续补测并重新基线化运行时摘要。**N-L3** `authorReportedWriteRpcCalls` 作者台账（原 0/空 1）、无 raw RPC/mux 帧 → 已披露。**N-L4 doc-only**：`NativeWorkspacePage.ets:1020-1025` P1-03c JSDoc 仍写旧“至少一个项目才官方树/否则 cwd 降级”，与 P1-03h ready-only 行为不符；实际代码/设备正确；本收口不改受审源码/HAP、只记录、后续纯注释清理。lead 收口提交 `a437dc8e0b9d0f9918d83dda74f67808d750c0e2`（`docs(native): close P1-03h empty-project entry review and sync evidence`，2026-12-19 00:12:00 +08；22 files +1166/−37；父 `c287e6a`）；无源码/HAP/设备/Host 变更。**red task-37 终稿轻量只读复核（2026-12-19 00:15 +08；只读、未写文件；对象 HEAD a437dc8）维持通过（有保留，仅切片；未决 must-fix 0；P1-03d MF-1（0 项目入口）按本切片关闭；无新增 must-fix）**；仅 N-L5 doc-only（README §8 引用 §9 错位）已在 final record 修正；manifest 仍 41=25+16、42 文件 blob=worktree、全部文本 LF/0 CRLF；历史全绿；作者 leak 0+1 baseline、red 全仓 pass=true（对象 c287e6a 复核态）；final record 00:17；不计完成。
