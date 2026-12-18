# DSH Remote 2.x｜HarmonyOS 7 原生工作台开发手册

修订 1.1 · 2026-12-17 · 工程基线 `1207010` · API 26 · 状态：实施计划，尚未完成 P0。版本号是里程碑，不改现有包版本。

**从 P0-01 开始。** 每次只领取一个编号；完成对应测试、补证据再勾选。先做能打开真实项目、接续对话的客户端，再做开发工具。主流程禁止加载完整 DSH Web、隐藏 WebView 转发消息、注入脚本或读取网页 DOM。保留用户主动选择的官方兼容入口。

## 1. 二次复核结论与范围

| 依据 | 可以依赖 | 不可推断 |
|---|---|---|
| [配对与传输实测](protocol.md) §7–9、12 | 仓库记录的 DSH 0.3.0-rc.3 已验证配对、Cookie、部分 RPC 与 WS 101 | 101 不是业务流成功；尚无鸿蒙原生会话读写与重连证明 |
| [传输方案](transport-plan.md) §0 | 官方客户端采用 HTTP 与单 WS 多路复用；快照流重开，单向通知不重放 | 这是第一版 Web 路线，非原生 SDK；不照搬其预热与缓存计划 |
| [初版验收](e2e-verification.md) / [视觉规范](design.md) | 配对、原工作台、同频主题作为回归基线 | 截图不能证明新客户端功能或性能 |
| [工程入口](../app/entry/src/main/ets/pages/Index.ets) | 新配对和恢复最终进入 `stage === 'workspace'`，当前传入 authority、origin、cookieValue | 原生网络栈不会因 ArkWeb 有登录态就必然共享 Cookie |

二版改变的是**协议客户端和视图**，不新建平行网关。沿用官方配对、RPC 与流协议；主机保管会话、模型、文件、Git、终端及插件。应用只负责操作、显示和必要缓存。安装版本升级时以目标版本的实现与隔离环境实测为准；若与旧文档矛盾，先记差异。当前尚未锁定会话、消息等业务方法，本文所有 SDK 名均为客户端设计，不得据此拼接请求。

**优先级规则**：P0–P7 表示顺序；每期区分必过和增量。能力不足时隐藏对应写操作或提供解释，不能用假数据宣告完成。P0 核心读写未通不能把原生设为默认。每一项均保留 `未查 / 已核源码 / 已实测 / 不支持 / 受限` 证据状态。

## 2. 工程起点与每次提交的操作

在仓库根目录 PowerShell 执行。Node ≥24 用于纯逻辑测试；Harmony SDK 和构建环境见[环境说明](environment.md)。

```powershell
git status --short
git rev-parse --short HEAD
node -v
node --test tests/unit/*.test.ts
. .\scripts\env\activate.ps1
.\scripts\env\Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned
```

记录每条退出码，失败先分辨环境故障与回归。无签名构建只证明编译，不等于安装通过；模拟器安装和证据格式沿用初版验收。纯逻辑放现有测试能加载的 `.ts`，设备 API、ArkUI 和 Network Kit 放 `.ets` 并做设备测试；不把 Node API 带入 HAP。

**最小改动顺序**（以下路径相对 `app/entry/src/main/ets/`）：

1. 保留 `services/PairingApi.ets`、`PairingCoordinator.ets`、`core/pairing.ts`。先对照 `pages/Index.ets` 的批准、恢复、失效、离开、登出和返回流程；不要另写配对。
2. 在 `services/AppPreferences.ets` 增加工作台模式，缺省 `web`；`views/SettingsSheet.ets` 提供手动切换。`Index.ets` 仅在工作台分支选择现有 `views/WorkspaceView.ets` 或新 `workspace/NativeWorkspacePage.ets`。两条路径复用离开和失效回调。
3. 先提取 `core/connection/SessionContext` 和凭据提供器，页面只接收不含凭据的状态和操作接口。新配对**不进入旧 Web 页也要能保存登录态**；验证现有注入时机。原生栈拿不到有效凭据则重新配对，不假定 Cookie 自动同步。
4. 按需添加 `core/protocol`（传输与解码）、`core/sdk`（领域操作）、`workspace`（路由、布局、Store）、`features/<模块>`（组件与 ViewModel）、`design`（主题）、`extensions`（适配器）。先单模块，避免预建空壳。保持现有状态管理风格；引入 V2 前先验证父子组件互通、列表局部更新和编译，不全局迁移。
5. 切换模式前处理未保存内容，取消订阅、定时器和旧连接，递增连接代次，再挂载目标页。离开视图不等于停止 Agent。协议异常仅提供显式返回 Web 的选择，不能自动重发。

每个编号用一次可回滚的变更交付。记录模板：`编号｜提交｜DSH/SDK 版本｜设备/窗口｜前提｜步骤｜预期/实际｜测试结果｜脱敏证据路径｜剩余问题｜回退方式`。建议证据放 `artifacts/native/<编号>/`，报告放 `docs/native-acceptance.md`（实施时创建）。不要提交 Cookie、启动链接、配对码、真实代码和未脱敏流量。

## 3. P0 · 2.0 alpha 1：先跑通原生数据链路

使用专用测试目录、会话与已授权的隔离 DSH 环境；测试账号的模型调用可能计费。禁止以生产项目做中断、写文件、审批、Git 或插件测试。以下步骤按顺序执行。

- [x] **P0-01 基线和功能盘点。** 运行第 2 节；记录目标 DSH 版本、已安装扩展、SDK、设备、原工作台可用功能。从 Web 实际入口逐项记录按钮、菜单、快捷键、条件、错误和所属插件，建立 `docs/native-capabilities.md`。相同版本不保证插件相同。*（验收：通过·有保留，见 [native-acceptance.md](native-acceptance.md) §3；交付 `eddeab7`）*
- [x] **P0-02 锁定业务合同。** 从目标安装包的 Web 调用点追到 Host 实现、远程导出和授权校验；运行时服务目录只辅助定位，内部 Service ≠ 远程 API。先查 `dsh-client-connection`、`dsh-api-gateway/src/stream-protocol.ts` 及对应客户端编解码，再查会话、对话、工具的所属包。确认启动所需数据是否依赖页面注入、有无受支持的非 DOM 获取方式。填写下表，留脱敏请求/响应和预期状态样例。没有依据的方法不调用。*（验收：通过·有保留，见 [native-acceptance.md](native-acceptance.md) §4；交付 `5998b7c`；未实测清单保留在合同 §11.1/§12.6）*
- [ ] **P0-03 认证与 HTTP。** 使用相同规范化 origin；从批准结果或安全 Cookie 存储只取该 origin 对应的 Remote `name=value`。先 `HEAD /` 校验，再验证只读业务 RPC。禁止跨源重定向携带凭据。证明冷启动恢复、401、403、同主机不同端口隔离、退出再进。*（**部分通过·有保留**，见 [native-acceptance.md](native-acceptance.md) §4A；交付 `e232887`。已实测：保存/冷启动恢复、HEAD 200/401、只读 session/list、401 失效→清凭据→重配对、403 注入→恢复不清凭据、离开/退出/重配对、原生⇄Web 模式切换。缺口：设备端同主机不同端口隔离（由单测 alias/origin + wire 05-isolation 覆盖）、跨源 3xx、Asset 边界、`persisted=false`、http 错误码、Host 撤销；不勾选，待 P0-05/P0-07 补）*
- [ ] **P0-04 会话只读。** 首批 SDK：`sessions.list`、`conversation.history`。真实会话至少覆盖空列表、两工作目录同名会话、分页边界、空对话、已删除会话。与 Web 对比 ID、目录、最近消息和顺序，不能仅比标题。*（**部分通过·有保留**，见 [native-acceptance.md](native-acceptance.md) §4B；交付 `f153d1c`。已实测：原生只读会话列表 + `session/events` 多页（设备 22→46 事件两页到底）、空列表（3093）、空对话、两同名目录、删除后 `session/not-found` 与刷新、分页 39/39、Web 对照 73/73、只读（13 次 RPC 读 + 设备 5 文件 0 变化）、47 单测、HAP `7C96…`。缺口：**DATA-05** rc.3 无 Web 删除入口/端点 → Host 存储删除+重启替代；**DATA-06** `session/list` 无最近消息文本 → updatedAt/顺序 + events/Web 气泡替代；Web 打开冷会话由 Host 写 `session/end-seed {}` restore marker；设备错误 UI 仅 not-found；S_B 未开 Web 正文；`turnWindow` 仅 Node；模拟器/单模型；**不勾选，待重评**）*
- [ ] **P0-05 实时流。** 通过 Network Kit 对同源 `/api/remote.mux` 建一条 WS。验证设备端实际发出的 Cookie、Origin、握手与压缩协商是否可用，只记录存在性。按目标版本实现逻辑流打开、标识、首快照、数据、错误、结束、取消；核实文本/二进制、帧限制、心跳及关闭语义。并发开两个逻辑流，关闭一个不能影响另一个。101 后必须收到可解码业务数据。*（**红队复核：通过（有保留）**（§4C，23:27；MUX-06 `受限`；无 must-fix）；按 §0.3 前置 P0-03/P0-04 仍部分通过，本项自身条件通过但暂不勾选、待前置收口，见 [native-acceptance.md](native-acceptance.md) 与 `artifacts/native/P0-05/README.md`；交付 `e5e2629`，最终 HAP `F73017A2…`。已实测：同源 WS 101 + 响应头存在性、mock 握手录得 Cookie `dsh-remote-*`/Origin 含端口=Host、101 后 2–30 ms 业务数据、首快照与 Host 参考一致、`session/control`+`session/follow` 快照/事件/`assistant-stream`（9 轮真实 prompt，与 prompt 输出逐项一致）、并发 A/B 与取消 B 后 A 继续（B 冻结）、error `session/not-found`/`gateway/invocation-unavailable`、mock `end`/`error`/binary/64–1024 KB 大帧/close 1000·1001·1008、`--no-pong` 8–9 s 传输断开、401/403 栅栏不建业务流、同视图重连与 DSH 重启恢复、55 单测 + 真实 S_REF 帧回放 38/38。受限：设备不 offer deflate（压缩协商成功/失败仅 mock/Node）、仅 1 MiB 帧、畸形帧仅单测、真实 Host `end` 未观察、投影值未逐项对账、模拟器/单实例、4 次 HAP 构建（最终 `F730…`）、11 轮真实模型；**不勾选（红队复核通过（有保留），按 §0.3 前置 P0-03/P0-04 未收口）**）*
- [ ] **P0-06 原生最小会话。** 在开发入口新建测试会话 → 订阅并等初始状态 → 发唯一测试文本 → 观察增量、完成和最终历史 → 发第二条并停止 → 触发只读工具。电脑端核对同一会话、无重复、停止状态一致。禁止依赖完整 Web 页。*（**红队复核：通过（有保留；lead 接受 RUN-03 pending 瞬态例外）；按 §0.3 前置未收口、不勾选**；收口链 `4208d6f → 1ca94f9 → 33f2079 → ecf2fa0 → 0f8215f`；最终 HAP `1D1B1216…`；**并入项**：RUN-02 generation 由 P0-07 epoch/gate 覆盖；**RUN-06 旧页未在 P0-07 覆盖 → 重开（lead 2026-12-18 00:31 接受例外、永久披露，不补测；见 acceptance §4E/OPEN-38）**；保留项见 [README](../artifacts/native/P0-06/README.md) §9 与 [native-acceptance.md](native-acceptance.md) §4D）*
- [ ] **P0-07 恢复与故障注入。** 发送后断网、流中断网、退后台、切换会话、Host 重启、身份撤销分别测试。保留最终快照、耗时、重复数、遗失数；证明旧事件不污染新连接。运行第 9 节 T1–T4。*（**红队终审：通过（有保留）**（00:37；首轮严格按 §5 字面部分通过（有保留）保留为审计轨迹）；lead 2026-12-18 00:31 接受 4 项例外并永久披露、不补测：REC-01 非物理回执前断网、草稿文本输入/保留未实测、REC-07 合成再投递、P0-06 RUN-06 旧页未覆盖→重开（OPEN-38，不写并入项全部关闭）；MUST-1/MUST-2 已修并关闭（`657aaff`）；交付 `2847210`，最终 HAP `85304A11…`；REC-02 真实流中断网、REC-03 后台 35.4 s、REC-04 切会话、REC-05/08 Host 停 122.6 s + 7 次回退、REC-06 设备撤销→WS 401→auth-expired 停止重连、REC-09 写冻结等已实测；Host truth 对账无重复执行/无丢失/无串会话，Host 重启后仅新增 `session/end-seed`；T3 仅 A/B、T4 部分；保留项见 [P0-07 README](../artifacts/native/P0-07/README.md) §7 与 [native-acceptance.md](native-acceptance.md) §4E；**按 §0.3 前置未收口，不勾选**）*

### 合同登记表（复制到能力清单，每个读、写、流分别一行）

| 功能 | 当前事实或待查项 | 必备证据 |
|---|---|---|
| 登录探活 | 旧版 `HEAD /`，200 / 401 | 目标设备冷启动与失效 |
| 普通 RPC | 旧版部分接口 `POST /api/<namespace>/<method>`，JSON envelope | 实际路径、参数、结果、错误、权限；不可一概套用 |
| 多路流 | 旧版 `/api/remote.mux` | 帧类型、流 ID、顺序、首快照、取消、重连 |
| 项目/会话 | 待查项目实体、cwd、分页、创建与归档 | 返回结构、稳定键、分页终止条件 |
| 对话 | 待查历史、发送、停止、工具、提问、审批 | 确认点、幂等条件、事件关联、最终状态 |
| 右栏/设置/插件 | 各期开始前分别补查 | 读写分离、远程授权、变更后通知和回读 |

每行补 `版本、包/源码位置、真实方法、样例文件、字段可空性、权限、超时/取消、重试规则、匹配测试、原生入口、降级方式、验证日期`。能力状态用 `unknown / supported / denied / unsupported / temporarilyUnavailable`，禁止用试写探测。断网不是不支持。无法可靠识别版本时以已验证的只读合同为准，未知写能力关闭。

**P0 失败分支**：HTTP 可用但 WS 不通，先核查设备头部支持、同源与协议，再查首帧/启动依赖；不要改 Host 信任策略。缺少业务导出时记录最小缺口，优先申请正式接口。必要时另行评审可选 Host 插件，只允许白名单操作、现有鉴权和授权、参数校验、版本检查；不新增未认证监听端口，不允许任意 RPC 转发，不把 `/connect` 凭据当配对替代品。核心仍不可用则保留 Web 默认并停止推进原生默认发布。

## 4. 跨页面数据与安全约束

**数据流**：ArkUI → ViewModel → Repository → SDK → 协议适配器。响应、快照与推送统一进 Reducer，Store 再通知局部视图。页面不拼路径、不解帧、不保存认证值。连接级 Store 由工作台持有；会话状态按需加载，面板卸载只释放本面板订阅。

| 对象 | 主键和来源 | 更新约束 |
|---|---|---|
| 连接 | origin + 登录隔离标识 + 本地 generation | 每次重建递增，丢弃旧回调，单一重连任务 |
| 项目 | Host 项目 ID，缺失时按远程目录分组 | 不用手机路径规则改写 Windows、UNC 或大小写；无目录独立分组 |
| 会话 | 登录隔离标识 + sessionId | 路由选中项只控制显示；后台事件按实际所属会话归并 |
| 消息 | 会话 + 实际稳定消息/块键 | 分清全量替换与增量追加；无可用序号时歧义触发重同步，不按文本去重 |
| 操作 | 本地 operationId + 服务端确认关联（若有） | 本地 ID 不等于服务端幂等保障；区分未发送、待确认、已确认、失败、结果未知 |
| 交互请求 | 会话 + Host 请求标识 | 只接受仍有效的选项；提交期间锁定，其他端处理后立即禁用 |

**重连算法**：断开 → 冻结依赖实时状态的写操作 → 以 1/2/4/8/15/30 秒上限加抖动重试 → 重新鉴权 → 恢复必需订阅 → 建立最新基线 → 对账运行中会话、消息、审批和待确认操作 → Ready。优先同流快照与后续事件；若独立拉取，先订阅缓冲，再依可靠版本边界合并；无边界时再次拉权威状态核对，不能盲加缓冲。一次性通知可能不重放；无法恢复的临时信息明确标缺。后台不保证常驻连接，回前台强制核对。

**错误分流**：401 停止重连并走失效页；403 提示信任或权限问题，不清凭据循环配对；404 核对版本和路径；415 核对媒体类型；429 按服务端节流；HTTP 200 仍解析业务 `result.ok`（适用该 envelope 时）。网络/5xx 只自动重试安全读。发送、停止、审批、终端输入、保存、Git、插件变更若回执丢失，先查状态，无法确认显示“结果未知”，不自动重发。

**安全和存储**：旧版配对后为 owner 级访问，产品仍坚持电脑批准设备。HTTP 局域网不加密，仅可信网络使用；生产外网接入须先另行实现并验证 TLS 与证书策略。Cookie 不进 Preferences、页面状态、URL、日志或回放样本；初版 `workspaceCookie` 须迁出，优先单一受保护凭据来源。验证 HttpOnly 读写、过期、冷启动和两模式切换；不支持安全持久化时仅本次内存使用。旧入口使用全局清 Cookie，实施时核对影响范围；无法按主机清除时明确提示全局影响。清最近记录、离开、本地退出、Host 撤销四者不可混用。退出关闭连接、清对应凭据和私有缓存；本机退出不等于服务端撤销。

默认只保存非敏感偏好；草稿先在会话内存隔离，跨启动保存需受保护存储、清理入口和用户选择。RDB 历史缓存延后，先验证收益、迁移和容量上限，不缓存原始 HTTP 响应、完整终端、源码或密钥。没有稳定登录身份时不跨登录复用缓存。

## 5. P1 · 2.0 alpha 2：项目、会话和原生布局

- [ ] **P1-01 主题和框架**：延用同频双弧和暖点，只用于品牌与状态。系统字体、语义色、浅/深色、减少动效、读屏标签、键盘焦点。初值：边距 16–20vp，触区 48vp，顶栏 56vp 加安全区，正文 16–17fp，代码 13–15fp，面板圆角 20vp，输入框 24vp。用颜色之外的图标和文字表示状态。这是项目参数，不是系统硬性规范。
- [ ] **P1-02 自适应壳**：顶栏左侧开导航，中间会话标题和项目，右侧新建与工具；未实现工具入口隐藏。中部消息，底部输入区避让键盘。<600vp 单栏抽屉；600–839vp 可覆盖双栏；840–1199vp 左栏可固定；≥1200vp 可三栏。建议左 280、右 340、正文至少 360vp，不够先收右栏再收左栏。切换窗口不重建连接。返回顺序：系统输入法/弹层 → 详情 → 覆盖栏 → 离开确认。
- [ ] **P1-03 项目树**：主机标识、搜索、新建、项目展开、置顶、最近、无项目组、底部连接详情和设置。远程目录选择不调用手机文件选择器。按项目创建后回读 cwd；项目名重复显示路径。展开与置顶无远端接口时标为本机偏好。
- [ ] **P1-04 会话列表**：稳定键懒加载、分页、搜索、运行/待处理/未读、长按菜单。先开关和新建，再重命名、归档、恢复、删除确认；仅据真实能力启用。局部搜索注明范围。旧搜索响应不可覆盖新查询；删除当前会话后路由到有效项或空页。
- [ ] **P1-05 状态与回归**：加载、空列表、无匹配、断线、拒绝访问均有对应文案和恢复动作。A/B 快切 20 次、旋转、折叠、切换深色和大字体，草稿与阅读锚点保持，后台任务不被取消。截图覆盖 360/720/1024/1280vp 或最接近可用窗口，记录实测尺寸。

**P1-01 / P1-02 交付与修复注记（2026-12-18；二轮红队已录）**：

- **P1-01 主题和框架**：已实现 `core/design/theme.ts`（语义 light/dark、16 组 WCAG AA 对比度、字号/间距/触区/圆角/动效 token）、`AppPreferences` 的 `themeMode`/`reduceMotion` 持久化、设置「外观」三态循环（48vp 胶囊）与「减少动效」Toggle、冷启动主题应用、读屏标签与键盘焦点（Tab/Enter 模拟器实测）。修复首轮 OPEN-45：冷启动后重拍不同字节设置截图（链路自检背景，深色+减少动效开）+ 05b 列表 + dump；侧栏 7 个导航项（非 8）；`TOUCH` 注释如实；`shell-layout` 归属移至 P1-02。**保留/披露**：减少动效 Toggle 平台视觉 36×20vp、设置行非整行 48vp 点击区（仅 Toggle 可点）；P0 历史正文 14fp/加载更早 44vp 属旧组件；TalkBack 未实测、系统深色未交叉、减少动效未仪器测、P0 旧页未逐项重审。实现提交 `26f1ac3` + 修复提交（见 `git log`）；证据 `artifacts/native/P1-01/README.md`。保持 `[ ]`（P0 前置未收口；不默认 native）。**二轮复核：通过（有保留）**；OPEN-45 关闭、OPEN-46 保留；见 `docs/native-acceptance.md` §4F.2。
- **P1-02 自适应壳**：已实现 TopBar、左栏/抽屉（连接状态、7 项、P0 自检入口、设置、离开）、会话列表与只读历史 + 底部**只读占位**输入条、`<600` 单栏（手机 440vp、宽折叠 460vp）、`840–1199` 固定左栏（940vp）、`onAreaChange` 仅改 `shellWidth` 不重建连接（折叠↔展开前后「刷新于 17:20 · 77 ms」不变）、有序 Back（抽屉/历史/自检/离开确认）；`≥1200` 三栏仅单测。**首轮 MUST-01（OPEN-40）已修**：侧栏品牌固定、其余内容统一滚动，940×665 侧栏 0 相交、恢复→设置 46px gap；重拍 05/06/07 与 dumps，点击「恢复与注入自检」进入 P0-07 已验证；`07==05` 同字节已披露（独立证据为 unfolded dump）；`720/1024/1280` 断言已补。**lead 决定（披露例外）**：≥1200vp 三栏/右栏与 600–839vp overlay 未设备实测（P1-05 补）；底部输入/键盘避让属 P2-04；返回顺序覆盖栏优先于历史详情（与规范字面相反，有意模态优先；组合路径已实测：历史开抽屉→Back 只关抽屉仍历史），P1-05 再评估对齐；侧栏整栏滚动，940×665 初始可见到「设置与关于」，离开/脚注需滚动/Tab。未做 P1-03/04；大字体/真实横屏/读屏未测。实现提交 `26f1ac3` + 修复提交（见 `git log`）；证据 `artifacts/native/P1-02/README.md`。保持 `[ ]`。**二轮复核：仍部分通过（有保留）**；OPEN-40 已关闭；OPEN-41/42 接受为永久披露例外、OPEN-43 有意模态优先；不升级为通过；见 §4G.2。

**通过条件**：真实项目进入指定会话，反馈与电脑端一致；同名项目、空目录、超长标题和快速切换不串数据；旧 Web 模式可独立运行。

## 6. P2 · 2.0 Beta：可日用的核心对话

- [ ] **P2-01 消息模型**：会话 → 轮次 → 消息 → 有序 Block。至少覆盖用户文本、助手 Markdown、主机明确展示的摘要、工具调用及结果、文件变更、交互、附件、错误和未知块。未知块显示类型和安全摘要，不直接输出原始 JSON。分页前插按首个可见键及偏移恢复。
- [ ] **P2-02 阅读器**：原生 AST 分块渲染段落、标题、强调、引用、列表、任务、链接、行内代码、围栏、表格、图片。代码独立横滚、复制、折叠、全屏、换行和高亮降级；表格可横滑。禁止执行 HTML、脚本和任意链接协议，远程图片不附带主机凭据。复杂公式、图表延后；未支持先展示源码。
- [ ] **P2-03 流式性能**：30–60ms 合批是起测值，完成/错误立即冲刷；只更新尾块，跨块结构变化局部失效，结束后校正最终解析。测试半截代码围栏、重复文字、中文、Emoji、长 Diff。用户上翻停止自动跟随，显示新消息/到底按钮；展开工具、键盘弹起不抢阅读位置。
- [ ] **P2-04 Composer**：多行增高、每会话草稿、发送防连点、停止、失败保留原文、外接键盘和中文组合输入。按能力增加模型、Preset、推理参数和排队。手机上传、远程引用、模型图像输入分别处理；检查大小、类型、上传完成、取消和重试。`@` 文件接 P3，`/` 命令接 P6。
- [ ] **P2-05 工具和交互**：按调用 ID 配对，运行/成功/失败/取消/未知分别显示；合并同类摘要但可展开。问题支持单选、多选、文字、跳过，以 Host 提供内容为限。Agent 审批展示实际目标、范围、风险和允许的选项，不默认同意，不等同设备配对。如无法原生处理必须提示转电脑，不伪装已完成。
- [ ] **P2-06 发布验证**：执行 T1–T6、T9、T10，补全能力表。必过：新建/历史/发送/停止/工具状态/断线对账/多会话/有效交互提示/退出隔离；高级附件、高亮、公式等可标注缺口。无未解决的重复执行、越权、串会话、数据丢失或凭据泄漏，再将默认切到 native，保留手动回退。

> **2026-12-18 插入进展（用户新指示：参考 dsh-Go 对话 UI，原生对齐 DSH Web；首轮部分通过 → 二轮通过（有保留，仅只读切片）；不计完成）**：P1-01/P1-02 收口后优先切出 **P2-01/02/03 只读前置切片**——原生 ArkUI 对话阅读器：用户右气泡、助手 Markdown（标题/强调/引用/有序与任务列表/表格/围栏代码高亮/链接/分隔线）、推理与工具调用折叠卡（**工具按 speaker 工具名 LIFO 近似配对；callId 不参与 result 配对**，同名并发精确配对未实现）、代码复制/折叠/横滚（流式不显示无效折叠）、表格横滚、`session/follow` + `assistant-stream` 实时流（45ms 合批、思考/正文分流、保守流式修补（未闭合强调保持字面）、自动跟随/上翻不抢锚点/「有新内容 · 回到底部」、follow 全量快照合并后重算 `historyHasMore`/footer）、多轮同连接（11 轮）。修复后证据见 [artifacts/native/P2-01/README.md](../artifacts/native/P2-01/README.md)（**修复 HAP `bd46c52e…`，18:33:35；单测 93/93**；真实 Host 隔离实例 3092 + 手机模拟器 440×744vp 深色实测；测试会话 11 用户/11 助手/104 事件；手机只读，prompt 由电脑端脚本发出；12 张截图均修复 HAP）。**首轮 red（HAP `434669b8…`，HEAD `4b067ee`）= 部分通过（有保留，仅只读切片）**：MUST-01 流式字面 `*` 误补、MUST-02 旧页/footer 陈旧 + hidden-only 误报、MUST-03 callId 文案失实（OPEN-49..51）已在修复 HAP 中处理并留证。**二轮 red（HEAD `a44f121`，修复 HAP `bd46c52e…`，18:55）= 通过（有保留，仅只读切片），P2-MUST-01/02/03 全部关闭、无未关闭 must-fix；保留 OPEN-54（同段字面 `*`/`**` 后接成对强调的 naive parser 错配、转义反引号）与 OPEN-55（`conversation.ts` 顶部旧注释等文档/证据残余）；详见 `docs/native-acceptance.md` §4H/§4H.8、`artifacts/native/P2-01/red-audit/review-round2.md`。** 收口注意：lead 尝试改该注释并 build 使本机 HAP 重建为同源但不同字节的 `b4b13a03…`（3,019,911 B，18:55）；设备未重装、仍为受审 `bd46c52e…` 与 12 张截图；`build.txt` 保留受审构建，README §2 已披露。**这只是只读阅读器切片，不是 P2 完成**：Block AST 不全、附件/交互/文件变更/Todo 等卡未做；无图片渲染/全屏/换行切换；无自动重连/断线实测、无 FPS/长会话/尾块局部失效压测；链接打开、>14 行折叠、真多页旧页成功前插/锚点、hidden-only 旧页设备造例、浅色/宽折叠/TalkBack/48vp 触区等未设备验证；Composer 仍只读占位（P2-04 未开始）。**P2-01..P2-06 完成框均保持 `[ ]`**；P0 未完成、原生仍实验预览，不得默认切换。用户新要求的其余 dsh-Go 对话功能（发送/停止/排队/引用/分叉/版本/语音/图片/审批提问等）按 P2-04/P2-05 后续排期。

> **2026-12-18 19:16–19:31 插入进展（P2-04a Composer 切片：原生文本发送/停止/进程内每会话草稿；lead 自测 → red 独立复核：通过（有保留，仅切片）；无 must-fix；不计完成）**：在阅读器切片之后，先把 P2-04 的可交付子切片接入：对话页底部从只读占位替换为真实 `TextArea` + 发送/停止按钮 + 状态行；`core/composer/composer.ts` 纯逻辑（48–132vp 多行增高估算、草稿 map、`session/prompt`/`session/cancel` 请求形状、严格 accepted / 保守 failed/uncertain 分类、发送守卫、turn 运行态、rpcId 对账）；单次 POST 不自动重试、失败/不确定保留原文、停止以 Host `turn/end` 为唯一确认；`EntryAbility` 键盘避让改为 `RESIZE`。**最终 HAP `2421d8b5…`/3,081,200 B/19:16:20.850；设备 `dsh_remote_api26` updateTime 19:16:27.402；102/102 单测**；真实 Host 证据 `artifacts/native/P2-04/final-01..10`（`final-06` 真实短句发送完成 153 事件；`final-07` 流式中思考 602 字/停止按钮；`final-08` Host `aborted` 后 162 事件；`final-09/10` 真实飞行模式断网保留原文 21 字、恢复重连后仍保留且 Host 未执行；`final-03/04/05` 两行草稿 A/B 隔离与恢复）。**限制**：P2-04 完整仍未通过——模型/Preset/推理参数/排队 UI、附件上传/图片/语音、`@` 引用、`/` 命令、跨进程草稿持久化、外接键盘与真实 IME composition、多行消息发送渲染、失败/取消的确定性故障注入、rpcId 自动对账正向注入、发送在途切会话等未做/未实测（详见 P2-04 README §5）。旧 P2-01 文档「P2-04 仍只读占位 / 设备仍装 bd46c52e…」为 18:33–19:00 历史；自本切片起 UI 文本可发送、设备已换装 P2-04a HAP，但 **P2-01 受审结论/12 图不改，P2-01..P2-06 完成框仍全部 `[ ]`**，原生仍实验预览。**red 独立复核（2026-12-18 19:31，只读）= 通过（有保留，仅切片）；无 must-fix**：独立 102/102 单测、P2-04 manifest 36/36（red 复核时）、P2-01 66/66、runtime 162/18/15/0/123、18 human rpcId 全 distinct/count=1、10 图+17 dump 一致、全仓泄漏 0；低项 L1（行数）/L2（manifest 时间）/L3（停止受理后刷新或重连、发送在途重开的时间窗，未测保留披露）/L4（收口状态）已在 19:34 收口处理（详见 `docs/native-acceptance.md` §4I.6/§4I.7 与 `artifacts/native/P2-04/red-audit/review.md`）。下一步：按 P1-03 项目树 / P1-04 会话列表 / P1-05 状态与回归，以及 P2-04 完整项继续。

> **2026-12-18 19:49–19:50 插入进展（P1-03a/04a/05a 会话列表工作台切片：cwd 本机项目分组 / 同名按路径区分 / 本机搜索 / 运行中·空对话筛选 / 无匹配恢复 / 展开与置顶本机偏好；lead 自测 → red 独立复核：通过（有保留，仅切片）；无 must-fix；不计完成）**：在 P2-04a 之后为 P1-03/04/05 先停靠一个只读子切片：新增纯 TS `core/sessions/session-browser.ts`（346 行；cwd 归一/项目名/`%TEMP%` 缩写/标题兜底/搜索/状态/分组排序/置顶/不可变 toggle）与 13 个单测；`NativeWorkspacePage` 的 `SessionsScreen` 接入搜索框+清除、三个 44vp 状态 chip、加载/失败/空/无匹配卡片、按 cwd 分组卡（同名 `a`/`b` 路径均显示）、44vp「收起/展开」「置顶/已置顶」、会话行（running/blank/冷会话标签）与固定范围/缺口说明；修复实测发现的 ArkUI `ForEach` 组 key 不刷新（`projectRenderKey` 包含视图修订/查询/筛选/折叠/置顶/匹配数）、同名按 distinct cwd 组计数（非会话条数）、搜索纳入兜底标题 `sessionTitleOf`；lead 自审与 red 同时发现同名计数 bug（must-fix）并修复；red 另发现测试 fixture 真实用户路径（hygiene，已改合成 fixture）与兜底标题低项（已改搜 `sessionTitleOf`）并重采；`host-list-snapshot.json` 为脱敏副本（22 个 cwd → `%TEMP%`，原始 `--list` 输出不保留）；三个中间候选（`7e78d8b9…`、`d71661ea…`、`4b2f451c…`）已废弃、截图/dump 已删。**只是 cwd 本机降级，不是 `workspace/follow` 官方项目语义**；未接项目/会话写操作、待处理/未读、分页懒加载、长按菜单、多视口/旋转/大字体。最终 HAP `c3f2a3c4…`/3,149,022 B/19:49:11.701，设备 updateTime 19:49:16.064；115/115 单测；实测 22 会话分 2 个同名项目（A 20/8 空，B 2/1 空），搜索 `P0-05` 匹配 2/22、空对话筛选 9/22、无匹配/筛选无匹配、收起/置顶/刷新保留/打开历史再返回保留/恢复均留证（13 图 + 12 UI dump；含兜底标题搜索 `新会话` 8/22、`P0-05` 搜索、空对话 9/22）。**P1-03/P1-04/P1-05 三框仍 `[ ]`，P1-01/P1-02、P2-01/02/03、P2-04a 历史未改，P2 六框仍 `[ ]`；不因本切片升级任何验收结论。** P2-04a 的 README 仅追加「P1-03a 起设备已换装」说明；证据与限制见 `artifacts/native/P1-03a/README.md`、`docs/native-acceptance.md` §4J（red 结论 §4J.6、收口 §4J.7；red 独立复核 2026-12-18 20:02：通过（有保留，仅切片）、无未决 must-fix、115/115、13 图 + 12 dump、red 全仓泄漏 1,221/407/0、新增 user-path 0；收口 manifest 52 = 36 作者 + 16 red-audit）。下一步：P1-03/04/05 完整项（官方 workspace/follow 项目树、session/create 与回读 cwd、重命名/归档/删除确认、待处理/未读、稳定键懒加载/分页、多视口与回归）及 P2-04 完整项（模型/Preset/推理/排队/附件等）。

> **2026-12-18 20:08–20:09 插入进展（P1-03b/04b 新建会话切片：按项目 cwd 新建一次 `session/create` + 回读 `session/list` 核对 cwd；lead 自测 → red 独立复核：通过（有保留，仅切片）；无 must-fix；不计完成）**：在 22 会话工作台之后，为 P1-03「按项目创建后回读 cwd」与 P1-04「新建」先补一次真实写路径：新增纯 TS `core/sessions/session-create.ts`（89 行；args 仅 `{request:{cwd}}`、严格 value 解析、回读分类 verified/cwd-mismatch/missing、`shortSessionId`）与 7 测；`NativeWorkspacePage` 在每个有 cwd 的项目组头新增 44vp「新建」（`无项目` 组不显示），点击只发**一次** `session/create`（不自动重试），成功后清空本机筛选/展开目标组并 `session/list` 回读，仅 `sessionId` 存在且回读 cwd 匹配才显示成功横幅（`已新建并回读…（107 ms）`）与「打开新会话/关闭」，失败/不确定/缺 id/cwd mismatch/missing/回读失败显示「回读会话列表」且在此之前禁用新建（代码/单测，未设备注入）；`projectRenderKey` 追加 create 状态。实测默认 22/2 点 A「新建」→ Host **23 会话 / 2 项目**，A **21 / 空对话 9**，B 2/1 不变；新会话 `session-0eedc011-2f71-421d-880d-a47817f1bb04`（Host title null → UI 兜底 `新会话`；blank/running=false、cwd A 匹配）居 A 首行；回读 **added 1 / existing changed 0 / removed 0**；新会话历史 3/0/0/0/3（仅 3 个隐藏初始化事件、entries 0），未发送 prompt；返回/关闭横幅/刷新/强停冷启动后 23/2、A 21/9、新行保持（刷新 20:09 · 32/27 ms）。**只读回读**：P2-04a 主会话 runtime **162/18/15/0/123 未变**；`workspace.json` mtime/sha 不变（official workspace 成员 a 3 / b 2；本次 cwd 新建不加入官方成员，**仍非 `workspace/follow` 官方项目语义**）。最终 HAP `21bd2af2…`/3,192,926 B/20:08:26.540，设备 updateTime 20:08:28.834、Mission #129；122/122 单测；7 图 + 7 dump；`host-list-before/after.json` 脱敏（22→23 行）、`host-create-readback.json`、`runtime-readback.mjs/.txt`。**P1-03/04/05 三框仍 `[ ]`，P1/P2 完整未通过；P1-01/P1-02、P0、P2-01/02/03、P2-04a 历史结论未改，P2 六框仍 `[ ]`；原生仍实验预览、未默认切 Web。** 限制：未做重命名/归档/恢复/删除确认/长按菜单/待处理/未读/分页懒加载/官方项目树；create 失败/边界未设备注入；未做 P1-05 多视口/回归；新会话保留使 Host 由 22 → **23**（A 21/9、B 2/1、blank 10），P1-03a/P2-04a 的 22 会话证据为历史封存，其 README 仅追加后续状态并重算 manifest/leak。证据与限制见 `artifacts/native/P1-04b/README.md`、`docs/native-acceptance.md` §4K；**red 独立复核（2026-12-18 20:20，只读）= 通过（有保留，仅切片）；无未决 must-fix**：对象 HEAD `5ad1e4d` / HAP `21bd2af2…`；独立 **122/122** 单测、fresh Host **23 会话/2 组（21/2）/blank 10/0**、before→after **added 1 / changed existing 0 / removed 0**、新会话 JSONL 2 帧/3 隐藏初始化事件/无 title、P2-04a 主会话 **162/18/15/0/123**、`workspace.json` 未变（成员 3/2、新会话非官方成员）、7 图/7 dump、P1-03a 52/52、P2-04 48/48、P2-01 66/66、全仓泄漏 **1,261 文本/419 已知值/0 命中**、high-risk 0、新增 user-path 0、7 图字节 0/0；低项 L1/L2 已收口修文档（device-facts 用 dump 实际 `Generated` 时间；回读失败由既有列表错误卡「重试（重新读取 session/list）」恢复，pending 保留、成功后分类、不重发 create；代码/HAP 不变）、L3 纯空白 id 保留并披露、L4 收口完成；详见 `docs/native-acceptance.md` §4K.6/§4K.7 与 `artifacts/native/P1-04b/red-audit/review.md`。**lead 收口（20:21，仅 docs/README/manifest/leak-scan；无代码/HAP/设备变更）**：P1-04b manifest 收口 **44 = 28 作者 + 16 red-audit**；README §7/§8、capabilities §12、workspace 本条与 §4K 标题/阶段/§4K.5/§4K.7/§0/顶部/§8 同步；P1-03a/P2-04/P2-01 封存未变；**P1-03/04/05 三框与 P2 六框仍 `[ ]`；P1/P2 完整未通过；原生仍实验预览、不默认切 Web。** 下一步：长按菜单 + `session/rename` / 归档恢复（需要 `workspace/follow` 读归档/成员）、待处理/未读与稳定键懒加载、官方项目树，以及 P2-04 完整项。

> **2026-12-18 20:31–20:34 插入进展（P1-04c 长按会话菜单 + `session/rename` 重命名并回读；lead 自测 → red 独立复核：通过（有保留，仅切片）；无 must-fix；lead 收口 20:52；不计完成）**：在 P1-04b 新建会话切片之后，为 P1-04「长按菜单」与「重命名」补上 cwd 本机降级写路径：会话行挂 500 ms `LongPressGesture` → 应用内底部菜单（当前仅「重命名会话 / 取消 / 关闭」；说明归档/恢复/删除确认未接 `workspace/follow` 与归档回读故不提供）→ 重命名对话框（预填原始 title、空/纯空白禁用保存、提示 Host 归一化与 80 字节上限）→ 用户显式保存只发**一次** `session/rename` `{request:{sessionId,title}}`（不自动重试）→ 仅当响应 `{title,seq}` 有效且新 `session/list` 中该会话 title 与接受标题完全一致才显示「会话已重命名」。新增纯 TS `core/sessions/session-rename.ts`（122 行：args/空草稿校验/严格 `{title,seq}` 解析/`verified|title-mismatch|missing` 回读分类/业务错误映射）+ `tests/unit/session-rename.test.ts`（132 行/11 测）；`NativeWorkspacePage.ets` +597/−5（3946 行）：长按菜单/重命名对话框/回读与错误态、`projectRenderKey` 纳入菜单与 rename 状态、`isCreateBlocked` 同步、历史空态改为「初始化与标题等元事件」；全页 `sdk.call` 4 处（既有 create/prompt/cancel + 唯一新 `session/rename`），无新依赖/凭据/WebView，未改 `EntryAbility`/`ConversationView`/`composer.ts`。最终唯一 HAP `86b647dc…` / 3,281,324 B / 20:30:40.544；build 9 s 229 ms；设备 updateTime 20:30:59.052、Mission #130 FOREGROUND；单测 **133/133**（旧 122 + 新 11）。设备实测：空白新会话（`session-0eedc011…`，P1-04b 创建）长按 → 菜单 → 空输入 `保存标题 [enabled:false]` → 注入 `P1-04c 重命名核对` → 保存 → 横幅 `已重命名并回读：P1-04c 重命名核对（seq 3 · 181 ms）`；Host 23→23、**changed existing 1 / added 0 / removed 0**，仅 `title` null→`P1-04c 重命名核对` 与 `projectionsAsOfSeq` 2→3，`updatedAt 1797595725027`/blank true/running false 不变；新会话 JSONL **3 帧 / 1 header + 4 事件**（3 init + seq 3 `session/title` source user、messageSeqs []），history view **4/0/0/0/4、entries 0**；历史页显示标题与「只包含会话初始化与标题等元事件（4 条）」；返回列表横幅/标题保持；关闭横幅、刷新（48 ms）、长按既有 P2-04a 行并取消（无写）、冷启动后标题仍居 A 首（23/2、A 21/9（UI）；B 2/1 仅 Host 快照，P1-04c 12 图/dump 未滚到 B；刷新 20:34 · 31 ms）；P2-04a 主会话仍 **162/18/15/0/123**；`workspace.json` 1243 B/sha `ae59e6da…` 未变（成员 3/2、archived/pinned 0、新会话非官方成员）。证据 `artifacts/native/P1-04c/`：12 图 + 12 dump + 脱敏 host before/after 与 diff + runtime + build/unit/leak-scan（作者扫描 0 新高、既有 P0-06 基线 1）。限制：**P1-03/04/05 完整仍未通过、三框仍 `[ ]`；P2 六框仍 `[ ]`**；仅 cwd 本机降级成功路径；错误（title-invalid/not-found/bad-request/internal/传输或协议异常/缺 title,seq/title-mismatch/missing/回读失败/重试/连点）未设备注入，仅代码+单测；归档/恢复/删除确认/其他长按动作/待处理/未读/懒加载/项目搜索/官方项目树未做；未做 P1-05 回归；仅 440vp 深色单栏；P1-04b 的 20:08 空白 3 事件快照为历史封存（同一新会话已被重命名，当前为 4 事件；P1-04b `runtime-readback.mjs` 不应重跑当作当前）；原生仍实验预览、不默认切 Web。**red 独立复核（2026-12-18 20:50 +08，只读）**：**通过（有保留，仅切片）；未决 must-fix 0 项**；独立 133/133、fresh 只读 Host 23/2（21+2）/blank 10/running 0 与作者 after 23/23 深等、before→after added 0/changed 1/removed 0、新会话 JSONL 3 帧/5 行/4 事件、view 4/0/0/0/4、P2-04a 162/18/15/0/123、workspace 1243 B/sha 未变、12 图/12 dump、全仓泄漏 1,307 文本/42 P1-04c/60 scope/431 值/0 命中/新 user-path 0/12 图字节 0,0；历史 P1-03a 52/52、P2-04 48/48、P1-04b 44/44、P2-01 66/66 未改。**低项 L1–L5（不阻断）**：L1 P1-04c UI 仅 A 顶部可见视口、无 B 2/1 图/dump → 已把 B 2/1 归属改为 Host 快照（未补 B 截图，不称 UI 看过 B）；L2 既有非空标题预填仅代码审阅（设备改名空白新会话；P2-04a 行仅菜单→取消）；L3 `openSessionMenu` 未挡 create error/uncertain；L4 `openRenamedSession` missing 分支消息报错而 `renamePhase` 仍 success；L5 `parseSessionRenameValue` 原样返回 title、精确等值回读会 mismatch（保守不误报成功）→ L2–L5 已披露，不改代码/HAP。**lead 收口（2026-12-18 20:52 +08；仅 docs/README/证据文本/leak-scan/manifest；无代码/HAP/设备/Host 变更）**：P1-04c manifest 55 = 39 作者 + 16 red-audit；P1-03a/P2-04/P1-04b 仅追加 README 后续状态（P1-04c HAP 86b647dc…、Host 23/2、P1-04b 新会话现为 `P1-04c 重命名核对` 4 事件）+ 重跑 leak-scan + 重算 manifest（52/48/44），历史证据与 red 结论不变；P2-01 66/66 不动。下一步：P1-04 归档/恢复（需 `workspace/follow` 归档回读）、删除确认、稳定键/懒加载、官方项目树；随后 P1-05 回归与 P2-04 Composer 其余项。

> **2026-12-18 21:01–21:04 插入进展（P1-04d 会话归档/恢复 + `workspace/follow` 归档状态回读；lead 自测 → red 独立复核：通过（有保留，仅切片）；无未决 must-fix；lead 收口 21:22（收口提交 `231f7ba`）；不计完成）**：在 P1-04c 之后补 P1-04「归档、恢复」子切片：`workspace/follow` 首次 wire 接入，仅消费 `archivedSessionIds`（baseline 实测 2 项目/成员 3 与 2；pinned 仅解析；仍 cwd 本机降级分组，不是 P1-03 项目树）；长按默认行菜单新增 `归档会话`（已归档行仅 `恢复会话`）→ 确认对话框 → 一次 `workspace/archiveSession` 或 `workspace/unarchiveSession {request:{sessionId}}` → 重开 `workspace/follow` 取新 baseline 验证目标成员与期望一致才报成功（无乐观隐藏、无自动重试）；默认列表隐藏已归档行，新增 `已归档 N` chip/视图，恢复成功若清空则自动回默认。实测目标 `P1-04c 重命名核对`（`session-0eedc011…`，非官方成员、空白会话）：归档后 22 活跃 + 已归档 1、A 20/8；已归档视图只有目标行且菜单仅恢复；恢复后 23/2、A 21/9、`workspace.json` sha 回到 `ae59e6da…`（1243 B）。Host before/archived/after `session/list` 23 行 byte-identical，`archivedSessionIds []→[target]→[]`，pinned `[]`；目标 JSONL 与 P2-04a 主会话 JSONL 均未被触碰（主 162/18/15/0/123）。设备写 = 一次 archive + 一次 unarchive（测试前 Node 预检同目标各一次已披露）；最终 HAP `98d7a7ba…`（2 次构建，首构建 args 双重包装在首次启动被拒、无写无证据）。13 图/13 dump、143/143 单测。证据 [`artifacts/native/P1-04d/`](../artifacts/native/P1-04d/README.md)。**P1-03/04/05 完整仍未通过，三框仍 `[ ]`，P2 六框仍 `[ ]`；删除确认（rc.3 无 `session/delete`）、待处理/未读、分页懒加载、官方项目树/成员/置顶排序仍未做；归档仅改 workspace 归档集合，不删会话或消息。**

> **2026-12-18 21:29–21:34 插入进展（P1-03c Host 官方项目树 + 未分组会话 + 按项目 `workspaceId` 新建归属；lead 自测 → red 独立复核 21:48 通过（有保留，仅切片；未决 must-fix 0）；lead 收口 21:51；不计完成）**：在 P1-04d 之后把 `workspace/follow` 的 `items`/`title`/`path`/`sessionIds`/`pinnedSessionIds` 真正用于列表分组：新增纯 TS `core/sessions/session-project-tree.ts`（333 行，12 单测）+ `SessionBrowserGroup.workspaceId` + `buildWorkspaceSessionCreateArgs` → `{request:{workspaceId}}`；ws ready 且 items>0 时项目树（Host items 顺序 B→A、sessionIds 成员顺序、同名按路径区分、未分组按最近、pin 优先、本机展开/项目置顶），否则回退 cwd；Host 项目「新建」改传 workspaceId（一次 `session/create`，B 新会话前插，Host 24 会话；成员由 `workspace/follow` 回读 103 ms），未分组无新建。设备实测官方树/搜索/筛选/项目置顶收起/归档→恢复/新建/冷启动；18 图 + 19 dump、156/156 单测、HAP `737c3006…`/3,439,366 B/21:29:28.857、一次构建安装；Host 23→24（B 3 / A 3 / 未分组 18），archived `[]`、pinned `[]`。仍仅切片：项目 CRUD/排序/最近/设置/连接详情/分页/待处理未读/删除确认/远端 pin 未做；`pinnedSessionIds` 非空仅单测、origin 未过滤；P1-03/04/05 完整仍未通过，三框 `[ ]`/P2 六框 `[ ]`，原生不默认切 native。

> **2026-12-18 22:00–22:05 插入进展（P1-03d Host 项目管理：项目注册 / 重命名 / 项目顺序 / 删除注册 + 默认树空项目组；lead 自测 → red 独立复核 22:23 通过（有保留，仅切片；原 MF-1 按明示 0 项目限制关闭、不修代码）→ lead 收口 22:26；task-29 维持；不计完成）**：在 P1-03c 之后补 P1-03「项目创建 / 重命名 / 删除 / 排序」写路径与空项目可见性。新增纯 TS `core/workspaces/workspace-admin.ts`（417 行；create/rename/delete/insertBefore args、严格响应解析、`planWorkspaceMove`、`classifyWorkspaceReadback`、输入预检、失败映射）+ 新单测 17；`session-project-tree.ts` 增可选 `includeEmptyProjects`（仅默认未筛选活跃视图传 true；搜索/状态筛选/已归档隐藏空组；旧 7 参默认不变）+ 2 测试；`NativeWorkspacePage.ets` 加页头 `新项目`、点 Host 项目标题/路径打开 `Host 项目管理`（重命名 / 上移 / 下移 / 删除注册）、确认对话框、单次 RPC + fresh `workspace/follow` 基线回读、成功 notice 与 invalid-path 错误。设备实测 **6 次 workspace RPC**（5 接受：create alpha `0e71a541…`→rename `P1-03d 临时项目`→下移 `B→alpha→A`→上移 `alpha→B→A`→delete 回 `B→A`；1 拒绝 invalid-path），无预检写/无自动重试；Host 24 行全程 byte-identical、B/A 不变，冷启动后 24 会话 / Host 项目 2 / 未分组 18；2 次成功构建、1 次安装，**175/175** 单测，22 图 + 23 dump。未实现/限制：**0 Host 项目时不能在 app 内注册首个项目（red MF-1；`新项目` 仅在 follow ready 且 `wsItems.length>0` 时可用，0 项目时禁用/无其他 create 入口；未设备实测，后续切片补）**、Host 目录选择器（手动输入 Host 绝对路径，不调用手机文件选择器）、有成员项目删除、会话手动排序 `insertSessionBefore`、远端项目置顶、最近/设置/主机信息等；`created:false`/name-conflict/not-found/超时等失败分支仅单测；仅 440vp 深色单栏。仍仅切片：P1 三框 `[ ]`、P2 六框 `[ ]`；P1-03/04/05 完整未通过；原生仍实验预览、不默认 native；Web 未改。证据 [`artifacts/native/P1-03d/README.md`](../artifacts/native/P1-03d/README.md)；red 独立复核 22:23 通过（有保留，仅切片）；lead 收口 22:26（收口提交 `57ad0009…`；manifest 81=64+17；red-audit 17 原样）；task-29 终稿轻量复核维持通过；详见 README §7/§8 与 acceptance §4O.5/§4O.6。
> **2026-12-18 22:35–22:48 插入进展（P1-03e/04e 「最近会话」本机视图：最近更新排序 + origin 过滤 + 稳定键本机分页；lead 自测 → red 独立复核 23:03 通过（有保留，仅切片；未决 must-fix 0）→ lead 收口 23:06 → red task-31 终稿轻量只读复核 23:08 维持通过（无新增 must-fix）→ final record 23:09；不计完成）**：在 P1-03d 之后补 P1-03「最近」与 P1-04「稳定键/分页」的本机切片。新增纯 TS `core/sessions/session-recent.ts`（199 行；`updatedAt` 降序 / `sessionId` 升序 tie-break、Host `pinnedSessionIds` 前置、`origin=subagent/side` 排除、每页 10 条本机夹取/计数/空态）；页面新增 `项目树/最近` 本机切换（`sessionViewMode`/`recentVisibleLimit`；搜索/筛选/已归档/切视图复位 10），最近扁平列表用稳定 `sessionId` key + 显式 `加载更多`（10→20→24；空对话筛选 10/11→11/11），显示所属项目/未分组与 shortSessionId（前 18 字符+…），长按共享会话操作菜单；项目树与最近统一排除 `origin=subagent/side`；无新 RPC、无 Host 写（host-after == P1-03d host-before 13/13）。设备：最终 HAP `3caa97a8…`/3,666,636 B/mtime 22:43:24.316、updateTime 22:43:27.576、Mission #165；188/188 单测（20 文件；旧 175 + 新 13）；3 次构建/3 次安装（build 1/2 已披露 UI 迭代，证据仅 build 3）；15 图/15 dump。限制：origin/pinned 仅单测（设备 origin 全空、pinned `[]`）；本机分页非服务端分页/搜索（仍不调 `session/search`）；空对话 11 行全显示（沿用现有行为）；最近副标题 shortSessionId；最近行点按打开历史未实点；cwd 降级/非空已归档未设备；**R-L1（ForEach 无修订盐，最近行同键内容更新未设备验证，下一片修 key/换数据源；README L14）**、R-L5（全 hidden 卡标题；L15）、R-L6（ui-07 仅 2/4 行；L16）；**P1-03d MF-1（0 项目入口）仍在、未修**；P1-03 主机标识/连接详情/设置/远端置顶/手动排序等仍未做；仍仅切片：P1 三框 `[ ]`、P2 六框 `[ ]`；P1-03/04/05 完整未通过；原生仍实验预览、不默认 native；Web 未改。证据 [`artifacts/native/P1-03e/README.md`](../artifacts/native/P1-03e/README.md)；red 独立复核 23:03 通过（有保留，仅切片）；lead 收口 23:06（§4P.6；red-audit 15 原样纳入；manifest 56=41+15；R-L1/R-L5/R-L6→README L14–L16；R-L2–R-L4 文档口径已更正）；red task-31 终稿轻量只读复核 23:08 维持通过（未决 must-fix 0；无新增 must-fix；N-L1/N-L2 doc-only 已修）；final record 23:09（收口提交 `fae260ce…`）；manifest 仍 56=41+15（red 15 未改）。
> **2026-12-18 23:11–23:15 插入进展（P1-03f/04f R-L1 修复：最近行 `ForEach` key 加 revision + 渲染输入盐；旧 HAP 复现 stale 行 → 新 HAP 同键重命名回读后行立即刷新；192/192 单测；2 次显式 session/rename 写；host 仅目标行 projectionsAsOfSeq 3→5；red 独立复核 23:21 通过（有保留，仅切片；未决 must-fix 0；R-L1 关闭；N-L1/N-L2 已修、N-L3 低项）；lead 收口 23:23；task-33 终稿轻量只读复核 23:25 维持通过（无新增 must-fix）；final record 23:26；不计完成）**：在 P1-03e/04e 之后修 R-L1（`recentRowRenderKey` / `recentRowKey`；不新增 RPC，不改 rename 流程）；旧 P1-03e build3 HAP 设备复现 stale 行，新 P1-03f build1 HAP（`ce05d6e7…`/3,669,608 B/23:13:28.451；updateTime 23:13:33.851、Mission #178）改回原题后行立即刷新；Host before/after 24→24、仅目标行 projectionsAsOfSeq 3→5、title/updatedAt/blank/workspace 全恢复；15 图/15 dump（6 pre-fix + 9 final）、`artifacts/native/P1-03f/`；**非 P1-05 完整**（无旋转/大字体/A-B 20x/草稿锚点等）；red 独立复核 23:21 通过（有保留，仅切片；未决 must-fix 0；R-L1 关闭；N-L1/N-L2 已修、N-L3 低项）；red task-33 终稿轻量只读复核 23:25 维持通过（无新增 must-fix）；N-L4 doc-only 已修；lead 收口 23:23:24（收口提交 `ff6faf50f0958d6b37c1f7a22bd27687ef1c4490`；23 files +1237/−27；red-audit 16 原样纳入；manifest 59=43+16；无代码/HAP/设备/Host 变更）；final record 23:26；P1 三框/P2 六框仍 `[ ]`；P1-03d MF-1 仍未修；原生实验预览、不默认 native/Web 未改。

> **2026-12-18 23:28–23:31 插入进展（P1-03g/05b 连接详情只读弹层 + 设置入口；实验预览；不计完成）**：新增只读底部弹层（侧栏 `connection-detail-open` 48vp / 右栏 `connection-detail-rail-open`），展示脱敏 Host 地址/Authority、连接阶段与代次、会话列表刷新时间/耗时/版本、Host 项目基线状态与 Host 项目/置顶/归档/树版本计数；「刷新会话列表（只读）」复用既有 `loadSessions()` 只读 `session/list`；「设置与关于」关闭弹层并调用既有 `onOpenSettings()`；新纯 helper `core/connection/connection-detail.ts` +171（脱敏/阶段标签/刷新启用/0 项目提示/时间版本，8 项单测）与 `NativeWorkspacePage.ets` +290；feat `a47a875f714be035139d12318fe22aafabd78dd0`（23:30:53 +08；3 files +607，构建早于仅测试文本 amend；amend 后重跑 200/200）；**200/200 单测**（21 文件；旧 192/20 + 8 新）；1 构建/1 安装，HAP `86060794…`/3,720,163 B/23:28:21.133、updateTime 23:28:26.216、Mission #183 FOREGROUND；8 图/8 dump（`final-01..08`，23:28:35–23:29:16，1320×2232、8/8 唯一）：项目树 24/2/18 → 抽屉连接详情入口 → 弹层（Host 地址 `http://2.0.1.2:3092` / Authority / 已连通 / 连接代次 #1 / 已加载 24 / 39 ms / 列表版本 #1 / Host 项目 2·置顶 0·已归档 0·树版本 #2）→ 只读刷新（列表版本 #2、40 ms、项目块不变）→ 设置弹层打开（未切换）→ 关设置回项目树 → 重开仍 #2 → 关闭干净项目树；**0 写 RPC**（唯一 RPC 为既有只读 `session/list` #1→#2），Host before 23:28:03.503 vs after 23:29:19.110：24→24、sessionsEqual/workspaceEqual=true、added/removed/changed 0；无 Host 停/重启/重装；**非 P1-03/P1-05 完整**（仅 440vp 深色单栏、单 Host；未设备注入非 ready/listError/wsFollow 异常/0 项目/0 会话；右栏入口与遮罩关闭仅静态；设置未切换；旧 HAP 仅基线观察非 A/B）；**P1-03d MF-1 仍未修**；P1 三框/P2 六框 `[ ]`；原生实验预览、不默认 native、Web 未改；作者 leak 0 高风险 + 1 既有 baseline；**red 独立复核 task-34（23:37）通过（有保留，仅切片；未决 must-fix 0；R-L1 关闭状态维持；N-L1–N-L3 低项；独立逻辑 13/13、静态 22/22、证据 17/17、host/hash 16/16；8 JPEG 逐张目视；red 全仓 leak pass=true）**；N-L2/N-L3 doc-only 口径已补、N-L1 低项未修；lead 收口 `ab25404c18e26aa71f7bab929027de9ed4fb90c0`（`docs(native): close P1-03g connection details review and sync evidence`，2026-12-18 23:42:00 +08；20 files +1109/−58；manifest 43=29+14；red-audit 14 原样纳入、全 LF 无 CRLF 例外；无代码/HAP/设备/Host 变更）；red task-35 终稿轻量只读复核 23:43 维持通过（无新增 must-fix；N-L4 doc-only 已修）；final record 23:46；`artifacts/native/P1-03g/`。
> **2026-12-18 23:49–23:53 插入进展（P1-03h/04g/05d 空项目清单切片：0 Host 项目官方树 + 首个新项目入口；P1-03d MF-1 修复；实验预览；不计完成）**：`workspace/follow` ready 即官方项目树（含 0 项目，全部会话归未分组；`新项目` 可达）；`workspace-admin.ts` 新增 `workspaceTreeIsOfficial` + `canOpenWorkspaceCreate` 纯守卫，页面 `officialTreeActive()`/`canOpenProjectCreate()` 改用之；新建沿用一次 `workspace/create` + `workspace/follow` 回读（index 0/title/path/`created:true`）。基线 `e56cf45`；feat `7a7e706`（3 files +131/−5）；204/204 单测；HAP `bd393e05…`/3,722,204 B/23:49:33.354；1 build/1 install（updateTime 23:50:16.585，Mission #184）。**设备披露**：原 Host 临时停/重启各一次，以在相同 origin 2.0.1.2:3092 启动一次性空副本（仅 workspace store 清空）；空副本 0→1 设备实测：`新项目` enabled → 输入 `D:\dsh-native-p103h-fixture` → `已注册 Host 项目并回读…（created:true · Host 项目 1 个 · 298 ms）`、Host 1/未分组 24；恢复原 runtime 后 24/2/18。**重启副作用**：6/24 会话摘要仅 `agentAvailable:true→false`、`projectionsKind:sequenced→cached` 变化；workspace/归档/置顶/持久化数据文件与备份一致；原 runtime 0 写、空副本 1 次显式 `workspace/create`；无 raw RPC/mux 帧，台账为作者口径。低项：N-L1 长标题 header 徽标遮挡（未修）、N-L2 重启副作用、N-L3 台账口径。red task-36 独立复核 00:04 通过（有保留，仅切片；未决 must-fix 0；P1-03d MF-1（0 项目入口）按本切片关闭；无新增 must-fix）；N-L1 低项未修、N-L2 重启副作用披露/保留（非 must-fix；原 runtime workspace/归档/置顶/持久化数据与备份全等；不得称“原 Host 完全恢复/24 会话全等”；重启后未回归发送/停止/follow，后续补测）、N-L3 台账口径、N-L4 doc-only JSDoc（未改受审源码/HAP，后续清理）；lead 收口 00:12（manifest 41=25+16；red-audit 16 原样纳入；无源码/HAP/设备/Host 变更）；证据 `artifacts/native/P1-03h/`；red task-37 终稿轻量只读复核 00:15 维持通过（有保留，仅切片；未决 must-fix 0；P1-03d MF-1（0 项目入口）按本切片关闭；无新增 must-fix）；N-L5 doc-only（README §8 引用 §9 错位）已在 final record 修正；lead 收口提交 `a437dc8e0b9d0f9918d83dda74f67808d750c0e2`（00:12:00 +08；22 files +1166/−37；manifest 41=25+16；无源码/HAP/设备/Host 变更）；final record 00:17；不计完成。
> **2026-12-19 00:26–00:30 插入进展（P2-04b/P1-05e Composer 草稿跨进程持久化切片：显式 opt-in + Asset Store 受保护存储 + 可清除；实验预览；不计完成）**：按本文件「安全和存储」约束（草稿默认内存隔离；跨启动保存需受保护存储、清理入口、用户选择），composer footer 增加 `本机保存` Toggle（默认 OFF；选择存为 AppPreferences 布尔 `saveDraftsLocal`）与 `清除`；草稿正文仅在用户开启后写入 Asset Store Kit secret（登录隔离 alias、≤800 UTF-8 B、≤20 条、最新优先、fail-closed），final code 不写 Preferences（build3 中间实验普通 Preferences 例外见证据）；关闭开关或 `清除` 删除 asset 并清内存草稿。设备（最终 HAP `b861d587…`/3,767,421 B/00:26:37.729；build 4；Mission #194）：默认 OFF 输入 `DRAFT-A-persist-01`（18 字）仅本次运行 → 显式开启 → A/B 各 18 字 → force-stop+冷启动后 A/B 各自恢复 → `清除` 使 B 空且 A 也空、再冷启动仍空 → 关闭开关后输入 `DRAFT-OFF-no-persist`（20 字）冷启动不恢复；最终列表 24/2/18（saving OFF、无草稿、无发送）。212/212 单测（22 文件；+8）；18 JPEG+18 dump；Host 原 runtime 24→24、2→2、workspace 相等、无 app 写 RPC；**build3 中间实验窗口（00:20:54–00:26:44；普通 Preferences 版、未提交、已废弃）打开/跟随 A/B 触发 Host `session/end-seed` 元事件（A 351→431 B、seq 3；00:21:14）与投影缓存/运行时摘要刷新（2/24 仅 agentAvailable/projectionsKind/projectionsAsOfSeq；无 human/assistant 消息），已披露；最终 build4 HAP 打开/清除/冷启动未再产生 Host 文件改动（A log 仍 431 B/5 records）；A/B 列表行在 final-01/08/14/19 始终仅 `空对话`（唯一 `冷会话` 为第三行未打开会话，[1038,2129][1164,2148]）**；作者 leak 0 高风险 + 4 baseline；red 独立复核 00:45 通过（有保留，仅切片；未决 must-fix 0；首轮 MF-1 已关闭；N-L1–N-L7 低项/保留）；lead 收口 b0b9f88（00:50:17；22 files +1850/−28；manifest 65=49+16；N-L1–N-L7 doc-only/保留；无源码/HAP/设备/Host/18 捕获变更）；task-39 终稿轻量只读复核 00:52 通过（首轮 3 处 doc-only→26189f8 修正→无剩余 must-fix）；final record 00:53；未做发送/停止/多行发送/外接键盘/IME、模型/Preset 等；P1-05/P2 框仍 `[ ]`。历史 P2-04a「草稿仅进程内」为当时状态；本切片仅在其上增加 opt-in 跨进程草稿。证据 `artifacts/native/P2-04b/`。


## 7. P3–P6：按依赖逐项补齐工作台

每行均先补第 3 节合同，依次实现读、操作、事件刷新、失败回读。右上工具注册 `id、标题、所需能力、页面工厂、作用域、释放动作`。手机只开一个覆盖栏，详情全屏；平板可常驻。切换项目取消旧请求，不能把 A 的工具结果显示在 B。

| 完成 | 编号与交付 | 实施顺序与验收 |
|---|---|---|
| [ ] | P3-01 文件树 | 远程根、面包屑、懒加载、搜索、隐藏文件、Git 标记、复制路径、加入对话。测试中文、同名、符号链接、权限拒绝；由 Host 执行边界校验，不把远程路径当本机路径。 |
| [ ] | P3-02 预览 | 文本/代码、Markdown、图片、二进制信息、PDF 安全预览；大文件先取元数据，有范围能力才分段，否则明确限额。取消旧加载，快速换文件不串内容。 |
| [ ] | P3-03 编辑 | 查找替换、撤销、编码和换行保留、脏状态离开确认。需 Host 原子条件写入或可靠锁；只读后比较哈希再写仍有竞态，无保护则只读/另存。模拟电脑同时修改，必须阻止覆盖。新建、移动、删除独立确认。 |
| [ ] | P3-04 Git 只读 | 锁定仓库及 worktree，分支、上下游、暂存/未暂存/未跟踪、历史、统一 Diff；大屏再加双栏。测试无仓库、空仓库、二进制、重命名、冲突、分离 HEAD。 |
| [ ] | P3-05 Git 写入 | 暂存/取消、提交，再分支、拉取、推送、Stash、Worktree。预览目标与范围，提交核对暂存集并回读 HEAD；网络未知不重复提交。丢弃需二次确认；无正式服务不拼 Shell。 |
| [ ] | P3-06 终端 | 先验证 PTY 创建、附着、输出、输入、resize、退出；区分关闭面板和终止进程。原生工具栏支持多终端、Ctrl、Esc、Tab、方向、多行粘贴提醒。验证中文宽度、ANSI、全屏应用、背压、有界缓冲和重连缺口；输入不重放。 |
| [ ] | P4-01 任务 | 会话 Todo、Job、子 Agent、定时任务、长期目标分来源呈现；按 Host ID 展示进度、日志、跳转和允许的停止操作。不从回复猜进度。测试另端完成后旧按钮失效。 |
| [ ] | P4-02 时间线 | 标注消息、工具、文件、Git 和检查点来源；分页、按会话/文件/类型过滤、跳转。缺少事件标不完整。只有 Host 提供真实恢复能力时才展示恢复，先显示影响范围及确认。 |
| [ ] | P5-01 本机设置 | 连接恢复、外观、字号、工具折叠、滚动、终端、缓存清理、诊断和模式。改动不写 Host；重启验证偏好。 |
| [ ] | P5-02 DSH 设置 | 明示目标电脑和影响范围。模型、Provider、Agent、工具、权限、MCP 等按远程 Schema 生成。布尔、枚举、数值、数组、分组、路径、条件、默认值与校验分别适配。未知只读，密钥未改不提交，不以脱敏占位符覆盖。最小变更、并发检测、回读、失败保留编辑、提示重启。 |
| [ ] | P6-01 左上角更多 | 工作台、搜索、项目、插件、Agent、Skills、MCP、自动化、切换设备、帮助。复用同一路由与能力表，命令入口明确参数和副作用。 |
| [ ] | P6-02 插件中心 | 清单、详情、来源、版本、配置、兼容状态，后加启停、安装、更新、卸载。管理操作影响电脑端环境；缺授权、版本不符或需额外确认时交给电脑处理。操作后重新发现能力，已卸载面板释放订阅。 |

**终端选型门槛**：先在 API 26 样机比较原生库、C++ 模拟核心配原生渲染、本地打包的 xterm.js 独立组件。记录许可证、包体、输入法、帧率和维护成本。若采用 ArkWeb 仅加载审核过的本地资源，禁外部导航、任意原生桥及工作台凭据，限制剪贴板和终端控制序列；不为单个终端加载完整 DSH。没有 PTY 只提供明确标注的日志视图。

## 8. P7 · 第三方插件兼容

先分类再选择渲染方式。DSH Web Client 通过 `dsh.client`、浏览器模块环境、React 及 Slot 注册组件；ArkUI 不能直接执行这些组件。以下扩展名是本项目定义，不是假设存在的官方移动协议。

- [ ] **P7-01 Host 功能**：用一个纯工具插件验证 Host 执行、标准结果、错误、取消和历史回放；不在手机安装其执行代码。MCP、Skills、Provider 分别实测，不因 Host 可用就标为原生 UI 支持。
- [ ] **P7-02 通用数据**：配置复用 P5 表单；已识别结构化结果映射列表、表格和文件引用，校验类型、深度、长度、链接；未知内容安全降级。
- [ ] **P7-03 原生适配器**：按插件 ID、版本范围、实际 Slot 与 props 选择内置适配器。映射到侧栏、右面板、消息动作、工具结果、输入框、设置或弹层；冲突按固定优先级处理。测试停用、热变更、适配器异常和不匹配版本。
- [ ] **P7-04 可选声明式协议**：另行版本化 `schemaVersion / pluginId / placement / view / actions`。仅允许内置 Text、Card、List、Form、Button 等组件和已注册动作；校验参数、权限、当前会话和资源预算。拒绝任意脚本、动态安装代码、任意 RPC 名与越权路径。先做一个只读统计面板再开放交互。
- [ ] **P7-05 Web 兼容**：只打开经过验证的配对同源官方入口。插件无独立 URL 时打开完整官方工作台并说明导航方式；不能把 React 插件当独立网页。依赖 Electron/本地桌面的标“仅电脑”。返回时重新对账并恢复原会话和锚点。不得向第三方站点传 Cookie。

能力表增加 `原生 / Host 功能 / 仅配置 / 官方 Web / 仅电脑 / 未验证`，同一插件可按功能分行。各选一个实际样例测试，缺样例标未验证；故障不得阻止打开核心对话。

## 9. 回归测试和发布门槛

| 用例 | 操作 | 必须观察到 |
|---|---|---|
| T1 认证 | 新配对、冷启动、同 IP 换端口、失效、退出 | 仅电脑批准；凭据不跨源；401 重新配对，403 不循环；退出后不可恢复旧数据 |
| T2 基本对话 | 项目中新建、发送、看流、工具、停止、重新打开 | 与电脑同一会话、消息顺序与最终内容一致；核心不挂载 Web |
| T3 并发 | A 输出、B 工具、C 待答，来回切换；另端处理 C | 三者隔离，无重复操作，旧按钮失效，草稿和滚动正确 |
| T4 断线 | 发送回执前断网、流中断网、后台、重启 Host、晚到旧帧 | 无重复执行，最终可恢复数据与主机一致；不确定状态不伪报成功 |
| T5 渲染 | 1000 条合成历史、长代码、表格、图片、未知块、重复增量 | 可分页，首条可见锚点稳定，最终文本与样本一致，不崩溃 |
| T6 布局 | 明暗、大字、读屏、横竖屏、软硬键盘、折叠窗口 | 输入不遮挡、按钮可达、焦点与返回顺序正确、无多余重连 |
| T7 工具 | 外部改文件、暂存变化、提交丢回执、终端掉线、任务完成 | 不覆盖、不重复提交或输入，任务状态回读正确 |
| T8 扩展 | 未知 Schema、密钥未改、插件禁用、版本失配、异常结果 | 不泄密、不误覆盖、单插件故障可降级 |
| T9 回退 | 原生 → 官方 Web → 原生，再离开/登出 | 无双连接残留、无旧状态写入，新数据已同步，旧版配对路径可用 |
| T10 安全 | 检查日志、缓存、截图、外链、跨源跳转和拒绝授权 | 无认证值、敏感样本或私有终端记录外泄；拒绝后无动作 |

**性能测量**：同一设备、构建类型、网络和样本，分冷启动、热切换、长列表和流式场景各测至少 20 次，记录 p50/p95、掉帧、内存峰值与切换 20 次后的残留订阅。初始目标：本地操作反馈 100ms 内、已在内存的会话首屏 300ms 内、60Hz 设备按 16.7ms 帧预算观察；不含模型生成耗时。分开报告网络耗时，未测真机不得写“达标”。

**发布顺序**：P0 仅开发验证；P1 可选原生预览；P2 达标后默认原生；P3–P7 每项独立开关，早期功能先只读。每次变更跑第 2 节、相关用例和旧版配对冒烟，记录未测项。DSH 升级后重跑合同回放、只读握手、测试会话和 T1–T4，再恢复写功能。若出现重复执行、串数据、凭据泄漏或文件覆盖，立即关对应写入，停止发布，保留脱敏证据，回退已验证的工作台模式。切换模式不能撤销已经发生的远程操作。

## 10. 交接与排期

上一轮粗估 P0–P2 合计 26–45 人日，全量 87–174+ 人日，仅作容量参考。P0-02 后按实际远程覆盖率重估，P0-07 后按设备结果再排期。新增 Host Bridge、独立原生终端或大量专用插件适配需另估。不得用工期替代验收。

**下一次开发指令**：从本手册第一个未勾选编号开始。先读该项引用、检查工作树、复现基线，只修改该项所需文件。提交前填写证据和能力表；有阻塞写明版本、复现步骤、实际错误、缺少的合同和最小下一步，保留未勾选。交接时报告已通过编号、未通过项、回退方式和下一个编号。
