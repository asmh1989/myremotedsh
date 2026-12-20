# tools/native-p205 — P2-05 实时交互的隔离 Host 触发/验证工具

面向 P2-05 的 **确定性、无危险副作用** 触发器：在**全新隔离**的 `dsh web` 进程里插入一个测试专用 Cordis 插件，产生真实的
`$events` waterfall（`approval/request`、`user-questions/request`），由 Node 客户端通过
`/api/remote.mux` + `POST /api/$events/result` 回答并核对 Host 的最终结果。

- 不修改 app 源码、现有 tools、现有 profile/runtime（`%TEMP%\dsh-native-p04`、`2.0.1.2:3092`）。
- 不调用模型、不打开真实 turn、不执行任何工具，不发送任何批准。
- 不操作模拟器 UI；设备验证步骤只写成操作说明，交给 lead。
- owner URL / token / Cookie 只在内存或 `%TEMP%` runtime 中，**不打印、不提交**。

## 文件

| 文件 | 用途 |
| --- | --- |
| `start-host.mjs` | 启动隔离 `dsh web`（默认 `--host 2.0.1.2 --port 3093`，runtime `%TEMP%\dsh-native-p205`），用 `--patch p205.overlay.yml` 加载测试插件；占用/已有存活 PID 时拒绝启动且不覆盖 owner URL |
| `stop-host.mjs` | 只停止本 runtime 记录的 PID：先校验命令行含 `dsh-desktop-host`、`--profile web`、`--patch` P2-05 覆盖层和记录端口，再 `process.kill` |
| `p205.overlay.yml` | 测试插件 overlay：`- insert: [{id: p205-test-trigger, name: ./p205-test-plugin.mjs}]`；由 overlay loader 转成相对 file URL |
| `p205-test-plugin.mjs` | 仅测试用的 Cordis 插件：回环控制口 `/health`、`/status`、`/trigger`；触发合成 approval waterfall / 调用真实 `ctx.userQuestions.ask` |
| `e2e-client.mjs` | 登录换 owner Cookie、`session/create`、WS `$events`、严格形状校验、只读/拒绝式回答、核验插件 outcome 与 observer `cancel`；`--manual` 供设备 UI 使用 |
| `README.md` | 本文件 |

全部零 npm 依赖，仅 Node 内置模块（Node 24 已实测；全局 `fetch`/`WebSocket` 之外的 WS 代码是文件内手写的 RFC 6455 客户端，因为 Node 内置
WebSocket 不能附带 Cookie 头）。

## 快速开始（纯 Node，无需设备）

在 worktree 根（`D:\git\myremotedsh-wt-p205tools`）执行：

```powershell
node tools/native-p205/start-host.mjs
# 打印 {"ready":true,...,"controlUrl":"http://127.0.0.1:<随机回环端口>"}
# owner 入口只写入 %TEMP%\dsh-native-p205\owner-url.txt（勿打印/分享/提交）

node tools/native-p205/e2e-client.mjs
# 默认 3 轮：approval + question-select + question-text-skip；输出 JSON，ok:true 才算通过

node tools/native-p205/stop-host.mjs
```

`e2e-client.mjs --help` 可看参数。常用：

```powershell
# 额外覆盖可选轮次：minimal approval 与无选项 freeform 问题
node tools/native-p205/e2e-client.mjs --rounds approval-minimal,question-freeform

# 本地监听（设备不需要访问时）；其余脚本带同一个 --runtime / --port
node tools/native-p205/start-host.mjs --host 127.0.0.1 --port 3094 --runtime "$env:TEMP\dsh-native-p205-local"
node tools/native-p205/e2e-client.mjs --runtime "$env:TEMP\dsh-native-p205-local"
node tools/native-p205/stop-host.mjs --runtime "$env:TEMP\dsh-native-p205-local"
```

`e2e-client.mjs` 也可用 `--timeout-ms 15000`（默认）、`--no-observer`（不起第二观察连接，这时不校验 `cancel` 帧）、
`--owner-url-file <path>`、`--control-port <n>`（默认从 runtime 的 `control.json` 读）。

### 成功时输出什么

默认运行的 JSON 摘要类似（节选；不会含 token/Cookie/owner URL/ready.host.home）：

```json
{
  "ok": true,
  "mode": "auto",
  "origin": "http://2.0.1.2:3093",
  "observerCancelVerified": true,
  "rounds": [
    { "round": "approval", "event": "approval/request", "requestKeys": ["toolName","callId","reason","displayReason"],
      "approvalSent": "rejected", "pluginOutcome": "rejected", "observerCancelFrame": true },
    { "round": "question-select", "event": "user-questions/request", "resultAccepted": true, "observerCancelFrame": true },
    { "round": "question-text-skip", "event": "user-questions/request", "resultAccepted": true, "observerCancelFrame": true }
  ]
}
```

客户端会在任何一步失败时以非零退出并打印 `p205 e2e FAILED: ...`。

## 隔离与安全边界

- `start-host.mjs` 的默认端口是 **3093**、默认 host 是当前局域网地址 **2.0.1.2**（与原 Host 一致）；**拒绝 3092**。
  端口被占用，或 runtime 的 `server.pid` 记录进程仍存活时，直接退出（不会截断 owner URL）。
- `DSH_HOME` = `<runtime>\home`（全新、独立；不读 `~/.dsh` 的真实凭据/会话）；测试会话 cwd 在 `<runtime>\workspace`。
- 通过 `--patch tools/native-p205/p205.overlay.yml` 只把测试插件插入**本进程**的配置合成树；不会写 profile 文件
  （实测隔离 runtime 的 `home/profiles/web/cordis.yml` / `cordis.patch.yml` 仍为空/模板内容）。
- 插件控制口只绑定 **127.0.0.1** 的随机端口，端口号由 `start-host.mjs` 分配到 `<runtime>\control.json`；无认证，**仅限本机隔离测试**，
  用完即停，不要把该端口转发出去。
- 启动 URL（一次性 owner token 模板）只由 `start-host.mjs` 写入 `<runtime>\owner-url.txt` 并在 e2e-client 内部交换 Cookie；
  两者都**不打印** URL/token/Cookie。`ready.host.home` 不进入摘要/日志。
- 测试插件不接受任意 toolName/命令/问题文本/outcome；`/trigger` 只接受 `kind`、`agentId`、`variant`。
- `e2e-client.mjs` 对 approval **只有 `{kind:"result",value:"rejected"}` 一条路径**；源码中没有允许/始终允许的字面 outcome，
  也没有 `next`。真实 approval 的允许操作完全不可由此工具触发。

## 测试插件的工作方式（与 rc.3 协议、rc.4 实测一致性）

`start-host.mjs` 用 Electron-as-Node 运行安装目录中的 `dsh-desktop-host/lib/cli.js`：

```
DeepSeek Harness.exe --expose-internals <...>\dsh-desktop-host\lib\cli.js
  --profile web --patch <repo>\tools\native-p205\p205.overlay.yml
  --host 2.0.1.2 --port 3093 --no-open
```

环境里设置 `DSH_HOME=<runtime>\home`、`P205_CONTROL_PORT=<随机回环端口>`、`P205_SCOPE_MODULE=<安装中的 dsh-scope lib/index.js>`。
`--patch` 的 `insert` 行成为 Cordis 配置树中的 `p205-test-trigger`，插件只加载在该 Host 进程。

### 1) approval/request（合成、无工具）

插件在实时 root Agent 上执行与 ApprovalService 相同的 scoped waterfall 派发：

```js
const carrier = scopeTarget(agent, agent)  // 从安装中的 @deepseek-ai/dsh-scope 动态 import
await ctx.waterfall(carrier, 'approval/request', {
  agent, toolName: 'p205.safe-approval-probe',
  callId: 'p205-call-<uuid>',
  reason: 'P2-05 synthetic approval/request waterfall probe; no tool is invoked',
  displayReason: { en: '…', zh: '…' },
}, () => Promise.resolve('unavailable'))
```

`api-remotes` 的转发器把它投影成 `$events` waterfall（去掉 `agent`/`signal`），真实走
`gateway → /api/remote.mux item → e2e-client → POST /api/$events/result → resolve → 插件记录 outcome`。
**没有真实工具会被执行**（`toolName` 是虚构的，测试插件不会注册/调用工具）；e2e-client 只会回 `rejected`，并断言插件端最终
outcome 确为 `rejected`。

> 限制（有意为之）：**不调用 `ctx.approval.request()`**。该服务要求在 open turn 内调用并写 `approval/asked` / `approval/decided`
> 审计事件；本工具不打开真实 turn、不调用模型，也不碰工具 pipeline/sandbox escalation。因此它验证的是
> approval 的 **Remote waterfall wire 与回答结算**，不是 ApprovalService 的审计对、open-turn gating、`APPROVAL_REJECTED`
> 的工具结果或真实 sandbox 权限。

### 2) user-questions/request（真实 `ctx.userQuestions.ask`）

插件调用 `ctx.userQuestions.ask({ agent, questions })`（两次触发、每次 2 题，blocking，无 `wait`/`timeout`）：

- 混合 fixture（`variant: mixed`，默认）：`p205-single` 单选（2 个选项）、`p205-multi` 多选（3 个选项）。
- freeform fixture（`variant: freeform`）：`p205-text` 无选项纯文字题、`p205-skip` 单选（2 个选项）。

这走真实的 `UserQuestionService.ask → dispatch → scoped waterfall → $events`，客户端回的 `{answers:[…]}` 是真实
`AskUserQuestionAnswer`。插件把 ask 的返回值与发送值逐字段比较。它没有关联真实 tool call，因此不产生 `tool/result`，
也不写 `userQuestions` projection（这是对 request/answer wire 的测试，不是工具集成测试）。

### 控制口（仅 127.0.0.1）

- `GET /health` → `{ok:true, plugin:'p205-test-trigger', listening:true, scopeTargetReady, …}`（`scopeTargetReady` 在首次
  approval 触发后才变 true，因为 scope 模块是懒加载）。
- `GET /status` → `{ok:true, triggers:[{id,kind,variant,phase:'pending'|'settled'|'error',elapsedMs,outcome?,error?}]}`。
  只保存内存中的合成 fixture 与结果；成功即 `settled`，异常为 `error`。
- `POST /trigger` `{kind:'approval'|'question', agentId, variant?}` → `202 {ok:true, trigger:{id,…}}`。
  `approval` 的 variant 可为 `full`/`minimal`；`question` 为 `mixed`/`freeform`。

## `e2e-client.mjs` 自动模式都断言了什么

1. 先 `GET /?token=...`（`redirect:manual`，303 + Set-Cookie）换 owner Cookie；Cookie 只存在内存。
2. 用 owner RPC `session/create`（`{request:{cwd:<runtime>\workspace}}`）获取一个**实时 root Agent**（`agentId` 即 sessionId）。
3. 打开 WS `ws://<origin>/api/remote.mux`，首帧发 `{type:"open",streamId,endpoint:"$events",payload:{args:{}}}`；
   可选的第二观察连接也打开 `$events`。
4. 对 `$events` item 的 value 做严格 rc.3 形状校验：
   - `ready` 必须**第一个**且只有一次，exact keys `type/clientId/host`、`host` 只有 `home`（不记录/不打印 home）；
   - `emit` exact keys，`args` 必须 JSON-safe 数组（仅计数，不解释语义）；
   - `waterfall` exact keys，`request` 不得有 `agent`/`signal`；approval 只允许
     `toolName/callId/reason/displayReason`（toolName 必填；displayReason 必须含 `en`）；questions 只允许
     `questions/wait/timeout`（二者互斥），逐题校验 `id/question/detail/header/options/multiSelect/intent`；
   - `cancel` exact keys；`$events` mux `error`/`end`/未知帧/重复 ready 都按协议错误失败。
5. 每轮先 `POST /trigger`，再等两个事件的 waterfall；校验 `agentId`、fixture 的题目/标签/multiSelect、full/minimal 形状；两个连接
   的 `eventId` 与 request 必须一致。在连接后、首次触发前若已有 pending waterfall 重放 → 直接失败并提示重启 Host/runtime
   （防止在旧未决状态上误答）。
6. 只通过 `POST /api/$events/result` 提交 `{clientId,eventId,outcome:{kind:"result",value}}`：
   - approval：`value` 恒为 `"rejected"`；
   - question：`select` 轮 = 单选 `[Option A]`、多选 `[Multi A, Multi C] + custom`；
     `text-skip` 轮 = 单选 `{selected:[],custom:"…"}`、多选 `{selected:[]}`（无 custom 键）。
   成功后响应 `ok:true` 且没有 value（`e2e-client` 也断言了这点）。
7. 轮询 `/status`，断言插件最终 `phase:'settled'`：approval `outcome === "rejected"`；question `outcome` 与发送 answer 深比较相等。
8. 在默认的 observer 模式下，等观察连接的 `cancel` 帧（同 `eventId`）。原因：gateway 结算时先把**作答的 client** 的 delivery 移除，
   再给其余 delivery 发 `cancel`——单连接自己答完后**不会**收到 cancel 帧；第二 owner `$events` 连接是证明 cancel 广播的安全方式。
   `--no-observer` 时只验证到插件 outcome，不校验 cancel。

`--manual`（设备 UI）模式不打开 `$events`、不自动回答：触发后等已配对设备上的 app 作为 owner client 回答；`/status` 的
outcome 是唯一裁决。approval 要求 reject；问题只做结构校验（题目 id 各一次、selected 为 app 提供的 label、custom 非空、
skip 为 `selected:[]` 且无 custom），不打印用户输入的文字。

## 设备 app 验证步骤（lead 操作，工具不操作 UI）

1. **隔离 Host**：
   ```powershell
   node tools/native-p205/start-host.mjs
   ```
   终端会打印 origin 的 host/port（本机当前是 `2.0.1.2:3093`），不要把 `owner-url.txt` 内容发到任何地方。
2. **让设备指向隔离实例并重配对**：设备 app 增加/切换到 `2.0.1.2:3093`。它与原 `2.0.1.2:3092` 是**不同 origin**，旧的 3092
   Cookie 不会用于 3093，所以必须批准一次 8 位配对码（不是把原 IP 上的手机重新登录）。在主机上只传**文件路径**给现有
   `owner-rpc.mjs`（它会内部读 token，不打印）：
   ```powershell
   node tools/e2e/owner-rpc.mjs list  --owner-url-file "$env:TEMP\dsh-native-p205\owner-url.txt"
   node tools/e2e/owner-rpc.mjs allow --code "<设备显示的8位码>" --owner-url-file "$env:TEMP\dsh-native-p205\owner-url.txt"
   ```
   旧 3092 的 pairing/凭据不动；不要清 app 数据/不要改 `.credentials.yaml`。若 app 只保存一个 origin，记下原值，测完切回 3092。
   `start-host.mjs` 拒绝使用 3092；两个 Host 可同时运行（不同端口/不同 runtime）。
3. **触发并在设备上作答**（不要在 `--manual` 时同时跑自动模式）：
   ```powershell
   node tools/native-p205/e2e-client.mjs --manual --rounds approval --timeout-ms 180000
   # 设备出现审批卡 → 点“拒绝”（唯一应点的按钮）→ 终端出现 PASS
   node tools/native-p205/e2e-client.mjs --manual --rounds question-select --timeout-ms 180000
   # 设备出现 2 题问题卡：单选一个选项；多选两个选项可再添自定义文字；每题可跳过
   node tools/native-p205/e2e-client.mjs --manual --rounds question-text-skip --timeout-ms 180000
   # 覆盖纯文字（单选清空、题面填 custom）与跳过；question-freeform 可测无选项题
node tools/native-p205/e2e-client.mjs --manual --rounds timed,deadline --timeout-ms 180000
# 新会话需要先在设备上打开才能看到 8 秒倒计时；可加 --manual-pre-trigger-ms 30000，
# 脚本先打印 session=<完整 sessionId> 并等待，再触发定时问题。
# timed：8s 内点答；或不作答，等 Host 返回 {pending:true,callId}（不产生 continued 投影）
   # deadline：8s 内点答，或点“保持等待（不再超时）”后再答；不操作则 Host 报 ASK_TIMED_OUT
   ```
   `--manual` 只做 `POST /trigger` 并轮询 `/status`；设备未作答时一直等到 `--timeout-ms`。没有设备/未配对时它会超时，
   这时用 `stop-host.mjs` 重启隔离 Host 即可（或在同一 runtime 上停后再 start，会生成新 owner URL）。
4. **不要做**：在自动模式运行时同时点设备卡（app 也是 owner，两者谁先 `$events/result` 谁生效）；在真实 3092 上做这些触发；
   点击“允许一次”。若在设备上误点允许：只可能结算合成 `p205.safe-approval-probe` waterfall（没有工具/命令），但仍不是本工具的
   安全流程；此时 `/status` 的 approval outcome 不是 `rejected`，`--manual` 会失败并提示。
5. **清理**：
   ```powershell
   node tools/native-p205/stop-host.mjs
   ```
   之后可删除 `%TEMP%\dsh-native-p205`（含 owner URL/日志；先停 Host，**不要删 p04 runtime**）。设备切回原 `2.0.1.2:3092` 或删除
   3093 这个 origin 的条目即可；原 3092 的登录不受影响。

### 预期 UI 文案（fixture 实际发送的精确字符串）

`approval`（`variant: full`）：

- `toolName`: `p205.safe-approval-probe`
- `reason`: `P2-05 synthetic approval/request waterfall probe; no tool is invoked`
- `displayReason.en`: `P2-05 isolated approval probe. No tool, command, or file operation will run. Rejecting is always safe.`
- `displayReason.zh`: `P2-05 隔离审批探针：不会执行任何工具、命令或文件操作；拒绝始终安全。`
- `callId`: `p205-call-<uuid>`（故意不对应任何真实 tool/call；按计划 UI 应显示“无法关联实际命令/目标”提示，仍可拒绝；
  卡面不应出现任何真实命令参数——wire 没有 `args/command/scope/risk`）
- 预期操作：只点 **“拒绝”**。拒绝后 Host 会向观察连接发 `cancel`；设备卡应变为“Host 已撤销或已在别处处理/已结算”的禁用态
  （具体中文以 app 实现为准）。`approval-minimal` 只有 `toolName`，用于测试缺省字段。
- 应用自带的按钮文案以当前 app 为准（计划中为“拒绝 / 允许一次”）；测试中**不得点“允许一次”**。

`user-questions`（`variant: mixed`）：

| 字段 | 值 |
| --- | --- |
| q1 `id` / `header` | `p205-single` / `P2-05 single` |
| q1 `question` | `P2-05 probe: choose one option (or type a custom answer).` |
| q1 `detail` | `Synthetic user-questions/request from the isolated P2-05 test plugin. Nothing is written or executed.` |
| q1 options | `P2-05 Option A`（`First deterministic option`）、`P2-05 Option B`（`Second deterministic option`）；单选 |
| q2 `id` / `header` | `p205-multi` / `P2-05 multi` |
| q2 `question` | `P2-05 probe: choose one or more options (or skip this question).` |
| q2 `detail` | `Multiple selections and a custom note are allowed for this probe.` |
| q2 options | `P2-05 Multi A`（`Alpha`）、`P2-05 Multi B`（`Bravo`）、`P2-05 Multi C`（`Charlie`）；多选 |
| 顶层 | 只有 `questions`（blocking；无 `wait`、无 `timeout`、无 `intent`） |

`variant: freeform`：`p205-text` / header `P2-05 text` / question `P2-05 probe: type a custom answer (this question has no options).`
无 options；`p205-skip` / header `P2-05 skip` / question `P2-05 probe: this question is meant to be skipped.`，选项
`P2-05 Skip A`、`P2-05 Skip B`。

设备上应核对：两题一次提交；单选选完只保留一个 label；多选可多个 label 并可同时填文字；文字题只发 `custom` 且 `selected:[]`；
“跳过”发送 `{id, selected: []}`（**没有** `custom` 键）；不要对无选项题传 selected label。自动轮的精确 answer 见上文第 6 点。

## 排错 / 已知行为

- `refusing to start: … already in use` / `recorded PID … is still alive`：换端口/runtime，或先 `stop-host.mjs`。失败时不会改写
  owner URL。
- `EADDRNOTAVAIL: address not available 2.0.1.3:3093`：本机当前 IPv4 是 `2.0.1.2`，本工具默认已改为 `2.0.1.2`；若网络变化，
  用 `--host <当前地址>`（纯 Node 自测可 `--host 127.0.0.1`）。
- `timed out … waiting for approval/request waterfall`：先确认 Host 是 `start-host.mjs` 启动（隔离 runtime、带 overlay）；
  若设备 app 也连着并先答了，可能收到的是它的结算/`cancel`。
- `a pending waterfall was replayed before any trigger`：上一次运行中途失败留下了 Host 内存 pending。停 Host 后重新
  `start-host.mjs`（同一个 runtime 也可以；重启会清空内存 pending 并生成新 owner URL）再跑。不要对未知 pending 乱发结果。
- 排查启动问题只能看 **本隔离 runtime** 的 `server.err.log`；不要 `cat`/粘贴 `server.out.log`（首行含 owner token）或
  `owner-url.txt`，也不要读现有 p04 runtime 的 `.credentials.yaml`/`owner-url.txt`/`server.out.log`。

## 本机验证记录（2026-12-20，仅 Node，无设备）

- 安装的 DSH carrier 包版本为 `0.3.0-rc.4`（`app.asar/dsh/...`）；把已安装的
  `dsh-api-gateway`, `dsh-api-remotes`, `dsh-user-questions`, `dsh-user-approval`, `dsh-scope`, `dsh-agent`,
  `dsh-app-boot`, `dsh`, `dsh-web-app`, `dsh-base` 的 `src` 与 `%TEMP%\dsh-src-rc3` 对比：**这些包的 src 无差异**
  （rc.3 的 wire 结论适用于本次 rc.4 实测）。
- 新隔离 Host：`2.0.1.2:3093`，`DSH_HOME=%TEMP%\dsh-native-p205\home`；插件 `/health` → `ok:true, listening:true`。
- 自动 E2E 全过：
  - `approval`：request keys `toolName,callId,reason,displayReason`，发出 `rejected`，插件 outcome `rejected`，
    observer 收到同 `eventId` 的 `cancel`。
  - `question-select`：q1 单选标签、q2 多选 2 个标签 + custom，插件返回的 answer 与发送值完全一致，observer cancel。
  - `question-text-skip`：q1 `{selected:[],custom:…}`、q2 `{selected:[]}`（无 custom），插件一致，observer cancel。
  - 可选轮次 `approval-minimal`（request 只有 `toolName`）与 `question-freeform`（无选项文字 + 跳过）也通过。
  - 每轮 `$events/result` 返回 `ok:true` 无 value；emit 帧只计数忽略；ready 首帧断言通过。
- 再次运行 `start-host.mjs`（同 runtime 且原 PID 存活）被拒绝，owner URL 文件哈希未变。
- 验证完成后已用 `stop-host.mjs` 停掉本工具启动的 Host；未触碰 3092 Host、未操作模拟器 UI/设备。

## 限制 / 未验证

- approval 是**直接派发 waterfall**（见上），不含真实 `ApprovalService.request`、open turn、`approval/asked|decided`、
  工具 pipeline/sandbox escalation、真实工具执行/拒绝。若需要这些，要另建带 fake model/fake tool 的隔离 driver（本工具未做）。
- question 是真实 `ctx.userQuestions.ask`，但未绑定 tool call，不验证 `tool/result`、projection 或 `userQuestions/answer`
  continued 路径；`intent`（CUA approval-intent、plan-review）、多题任意长文本仍**未**覆盖。
  `timed`/`deadline` 轮次覆盖真实 `askTimed(wait.timed, 8s)` / `ask(timeoutMs:8000)` 的瀑布形状与答案；manual 还覆盖
  Host 侧超时结果（`{pending:true,callId}` / `ASK_TIMED_OUT`）。它们不是 tool call，故仍不产生 projection，也不验证设备
  `attachWait`/`watchTimeout`/`holdTimeout` 的实际线上行为（由 app 在历史页打开对应流）。
- 未测试非法/未知 waterfall、错误 `result` 形状、旧 `clientId`、断线重连重投（虽然客户端有 ready/形状/错误处理）；
  仅覆盖正常正路径 + observer cancel。
- 设备 app 的 `--manual` 路径与文案/按钮布局需 lead 在设备上确认；本工具未操作设备。自动模式若设备同 origin 也连着，
  设备也是 owner delivery，可能抢答 → 自动测试不要和设备同时用。
- 测试插件控制口无认证（仅回环）；不要在不可信多用户主机上运行，或把它暴露到 LAN/公网。用完 `stop-host.mjs`。
- `$events` 是 Host 全局的；同一隔离 Host 上若还有别的 session pending，重连会重放。本工具特意在首次触发前检测并拒绝。
