# DSH Remote · HarmonyOS 7 模拟器 E2E 实测报告

> 实测日期：2026-12-17（Asia/Shanghai）  
> 设备：HarmonyOS 7 模拟器 `dsh_remote_api26`（Pura X View / `PHEMU-FD00`，HarmonyOS 7.0.0(26.0.0)，API 26.0.0，1320×2232 @480 dpi，模拟 440×744 vp）  
> 被测对象：`app/` 构建的 `com.asmh1989.dshremote` v0.1.0（unsigned debug HAP）  
> 电脑端：DeepSeek Harness **0.3.0-rc.3** 官方 `dsh web` 隔离实例，绑定 `2.0.1.3:3082`；独立临时 `DSH_HOME`，不接触真实用户 DSH 数据。

本报告记录**真实设备上的完整流程**：原生 ArkUI 发起官方配对 → 与电脑端 owner 列表核对 8 位码 → 官方 owner 批准 → 应用自动收到 Cookie 并进入 ArkWeb 加载官方 DSH Web；以及拒绝、取消、网络错误、401 失效、退出、自动恢复等分支。

所有截图均为模拟器实拍，存放在 [`../artifacts/screenshots/`](../artifacts/screenshots)。截图中的地址 `2.0.1.3:3082` 是本次隔离测试实例的局域网地址，配对码在测试完成后均已失效；没有 token、Cookie、密钥出现在截图或本文档中。

---

## 1. 构建与安装

| 项目 | 结果 |
| --- | --- |
| 构建命令 | `. .\scripts\env\activate.ps1` → `.\scripts\env\Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned` |
| 编译 | **BUILD SUCCESSFUL**（ArkTS 编译约 5 秒；仅剩 `createRandom` 系统能力提示、`getContext` 弃用提示与未签名提示） |
| 产物 | `app/entry/build/default/outputs/default/entry-default-unsigned.hap`，**1,474,934 bytes** |
| SHA-256 | `9A3AACE8AEB3753E204255DF6D5933ABCF9C27AC28558BFDE59432DEAF86E6F1` |
| 安装 | `hdc -t 127.0.0.1:5555 install -r <HAP>` → `install bundle successfully.` |
| 启动 | `hdc -t 127.0.0.1:5555 shell aa start -a EntryAbility -b com.asmh1989.dshremote` → `start ability successfully.` |
| 单元测试 | `node --test tests/unit/*.test.ts` → **18/18 pass** |

构建工具链与模拟器安装细节见 [environment.md](environment.md)。本轮最后一版代码（含获批徽标对勾、12 秒看门狗、重配提示修复）在重新构建后，重新完成了**全新配对 → 批准 → 进入工作台**的完整验证（§3）。

---

## 2. 验证矩阵

| # | 场景 | 预期 | 实测结果 | 证据 |
| --- | --- | --- | --- | --- |
| 1 | 首次启动，空地址 | 首页、CTA 弱化、三步引导、底部说明 | 通过；输入聚焦有品牌色描边 | [01-home.png](../artifacts/screenshots/01-home.png) |
| 2 | 输入合法 `IP:端口` | `http://` 前缀拼接、CTA 高亮、最近连接/继续会话入口 | 通过；键盘"开始"可提交 | [02-home-recent.png](../artifacts/screenshots/02-home-recent.png) |
| 3 | 发起配对（真实官方实例） | 出现官方 8 位码、4+4 分组、倒计时、状态 pill、来源 IP | 通过；**手机显示 `RJSW C8D6` = owner 列表 `RJSWC8D6`** | [03-waiting.png](../artifacts/screenshots/03-waiting.png) |
| 4 | 电脑端批准 | 下一次合法轮询收到 Cookie → 合环对勾页（约 850ms）→ 自动进入工作台 | 通过；快照序列 00 等待 → 01 已获批准（约 0.85s）→ 随后出现"正在打开 DSH 工作台…"→ DSH 页 | [04-approved.png](../artifacts/screenshots/04-approved.png) |
| 5 | ArkWeb 加载官方 DSH | 原样加载官方 Web，不注入 JS；原生顶栏显示主机/已配对 | 通过；UI 树出现 `探索未至之境`、`选择工作区`、`标准模式`、`发送消息` 等官方界面元素 | [05-workspace.png](../artifacts/screenshots/05-workspace.png) |
| 6 | 拒绝配对 | 原生终态卡片"配对申请未获批准"，可重新申请/返回 | 通过；手机码 `3GY7 RSR6` = owner 列表 `3GY7RSR6`；deny 后 UI 正确 | [09-denied.png](../artifacts/screenshots/09-denied.png) |
| 7 | 拒绝后重新申请 | 无需返回首页，生成新的 8 位码并重新出现在 owner 列表 | 通过；新码 `8PB2 DCZK` 与 owner 列表一致 | UI 树 + owner 列表（未留图） |
| 8 | 等待页取消申请 | 二次确认 → 取消 → 回到首页；服务端 pending 清空 | 通过；`pairingRequests` 返回 `count: 0` | 原生确认框 + owner 列表 |
| 9 | 帮助步骤 | 底部半模态 5 步指引与示例命令；正确使用「批准」措辞 | 通过 | [08-help.png](../artifacts/screenshots/08-help.png) |
| 10 | 设置与关于 | 外观仅只读"跟随系统"；自动恢复 Toggle；安全与隐私；第三方声明；退出本机登录 | 通过；滚动至底部可见关于与当前设备 | [06-settings.png](../artifacts/screenshots/06-settings.png)、[07-settings-about.png](../artifacts/screenshots/07-settings-about.png) |
| 11 | 退出本机登录 | 原生确认（"不撤销电脑端记录"）→ 清 Cookie/上次会话 → 首页；最近连接仍在 | 通过；随后空 Cookie 状态可重新配对 | [12-logout-confirm.png](../artifacts/screenshots/12-logout-confirm.png) |
| 12 | 离开 DSH | 返回确认；保留本机登录态，首页出现"继续上次会话" | 通过 | [13-leave-confirm.png](../artifacts/screenshots/13-leave-confirm.png)、[02-home-recent.png](../artifacts/screenshots/02-home-recent.png) |
| 13 | 自动恢复会话 | 强杀/重装后启动，直接进入上次工作台；复用 ArkWeb 持久 Cookie | 通过（多次重启/重装 `-r` 后均自动进入并加载官方页） | UI 树 + 截图 |
| 14 | 电脑端停止 | 重新加载后在有限时间给出网络错误覆盖层，可重试/返回 | 通过；最终版本 12s 看门狗即显示覆盖层；WebView 自身约 36s 后报告 `ERR_TIMED_OUT`。恢复同一 runtime 后点"重新加载"成功 | [10-network-error.png](../artifacts/screenshots/10-network-error.png)（实际 `ERR_TIMED_OUT` 版本） |
| 15 | Cookie 失效 / 401 | 加载得到原生"需要重新配对"；可返回连接页重新配对 | 通过；用全新 `DSH_HOME` 重启同端口（新签名密钥）后刷新，出现"需要重新配对"覆盖层；点"重新配对"回首页，随后重新完成配对 | [11-session-expired.png](../artifacts/screenshots/11-session-expired.png) |
| 16 | 同一实例重启后 Cookie 继续有效 | 重新加载直接进入，不重复配对 | 通过（同一 `DSH_HOME` 重启后 reload 成功） | UI 树：`探索未至之境` |
| 17 | 重新配对（401 → 回首页） | 保留地址、清理上次会话快捷入口；重新走完整配对 | 通过（回到首页后完成最终 `RJSW C8D6` 配对，进入工作台） | 见 §3 |
| 18 | 系统返回键 | 返回键关闭帮助/设置；等待中返回触发取消确认；获批 850ms 内忽略返回 | **未单独实测**（`onBackPress` 已实现；界面内返回/帮助/取消/离开按钮路径均已实测） | — |

不在本次验证范围（如实列出）：真机、发布签名、深色模式设备实测、HTTPS/TLS、`expired` 的 `HEAD /` 兜底、离线非阻断横幅、弱网/切网真实网络环境、大字号/TalkBack 全量走查、电脑端 Web 设置页人工点击批准（owner RPC 已实测，浏览器申请侧 UI 由 `tools/probe/browser-smoke.mjs` 单独验证 7/7）。

---

## 3. 最终完整配对时间线（最终构建）

1. 18:15:41 构建完成（1,474,934 bytes）；18:15:5x 通过 `hdc install -r` 覆盖安装并重启应用。
2. 首页输入 `2.0.1.3:3082`，点键盘"开始"提交；~1.8s 后等待页显示配对码 **`RJSW C8D6`**，有效期约 04:58，来源 IP `2.0.1.3`。
3. 用 `tools/e2e/owner-rpc.mjs` 以官方启动 token 换取 owner 会话，列出 pending：
   - `code = RJSWC8D6`、`authority = http://2.0.1.3:3082`、`sourceIp = 2.0.1.3`、`expiresInMs = 290929`；
   - 与手机页面显示的 `RJSW C8D6` 逐位一致后，调用官方 `remoteConnection/decidePairing {decision:"allow"}`。
4. 官方 RPC 返回 `result: "approved"`。随后在设备上用 `snapshot_display` 每 ~0.5s 连拍：
   - `seq-00`（约 +0.4s）：仍在等待页（`RJSW C8D6`，04:44）；
   - `seq-01`（约 +0.85s）：**"已获批准 / 正在进入 DSH…"** 合环对勾页；
   - 之后约 1 秒内进入"正在打开 DSH 工作台…"，再出现官方 DSH 页面。
5. 最终 UI 树确认：顶栏 `2.0.1.3:3082`、`已配对`；WebView 内容含 `探索未至之境`、`预览版`、`选择工作区`、`标准模式`、`添加文件或调用指令`、`发送消息`、`打开侧边栏`。
6. 完整配对耗时：从点提交到进入工作台约 6 秒（含等待 owner 批准与轮询间隔；具体取决于批准时机）。

> 备注：配对流程中界面不会显示任何 Cookie；截图中的配对码在本次批准后已消耗。

---

## 4. 分支验证记录

### 4.1 拒绝 → 重新申请

- 手机显示 `3GY7 RSR6`；owner 列表 `3GY7RSR6`；`deny` 返回 `denied`。
- 约 2 秒内（下一次轮询）界面转为"配对申请未获批准"，提供「重新申请」与「返回修改地址」。
- 点「重新申请」不弹确认（已处于终态），直接生成新码 `8PB2 DCZK`，owner 列表立刻出现该新码。

### 4.2 取消

- 等待页点「取消申请」→ 原生 AlertDialog："取消后，电脑端将不再显示这条申请；当前配对码会立即失效。"
- 点确认后回到首页（保留地址）；owner 列表 `count: 0`。

### 4.3 网络错误与恢复

- 停止监听 3082 的 DSH 进程，点工作台顶栏刷新。
- 最终构建：4s 时仍显示加载页，14s 时已显示"页面没有载入成功"（12s 看门狗）；文案为通用网络错误提示，按钮"重新加载 / 返回连接页"。
- 早期构建（无看门狗）在约 36s 后由 ArkWeb 报告 `网络错误：ERR_TIMED_OUT`，同样进入该覆盖层（截图存档）。
- 以相同 `DSH_HOME` 重启实例 → 点"重新加载"→ 进入官方 DSH；Cookie 继续有效。

### 4.4 登录失效（401）

- 停止实例，用**新的**临时 `DSH_HOME`（`%TEMP%\dsh-remote-e2e-401`）在同一 `2.0.1.3:3082` 重启：旧 Cookie 的签名不再被接受。
- 工作台刷新后收到 HTTP 401 → 原生"需要重新配对"覆盖层（顶栏状态"需要重新配对"）。
- 点「重新配对」回到首页（最近连接保留），再输入同一地址完成 §3 的新配对。

### 4.5 退出登录 / 离开 / 设置

- 设置底部 →「退出此设备的登录」→ 原生 AlertDialog 明确说明"电脑端 DSH 中的已登录设备记录不会被撤销"→ 确认后清除 ArkWeb Cookie 与上次会话；首页保留最近地址。随后回到了连接页并完成了新的配对（未单独做"退出后立即强杀重启"的步骤；自动恢复以已清除的上次会话为依据）。
- 工作台返回 →「离开 DSH？」→ 确认后回首页，保留登录态与"继续上次会话"；强杀重启会按"自动恢复会话"（默认开）回到工作台。
- 帮助 Sheet 的五步指引与示例命令、设置顶部卡片、关于卡、当前设备卡均正常滚动/展示。

---

## 5. 复现步骤

> 这是 2026-12-17 的实际复现路径。`tools/e2e/start-dsh-web.mjs` 默认使用本机 DSH 安装路径（`C:\Users\sun\AppData\Local\Programs\DeepSeek Harness`）；其他机器请改脚本顶部的 `install` 路径，或直接使用 `tools/probe/serve.mjs` 启动隔离实例。

```powershell
# 0) 环境与模拟器
. .\scripts\env\activate.ps1
.\scripts\env\Start-HarmonyEmulator.ps1

# 1) 构建、安装、启动 App
.\scripts\env\Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned
hdc -t 127.0.0.1:5555 install -r .\app\entry\build\default\outputs\default\entry-default-unsigned.hap
hdc -t 127.0.0.1:5555 shell aa start -a EntryAbility -b com.asmh1989.dshremote

# 2) 另开终端：启动隔离官方 DSH Web（若 3082 已被占用会安全拒绝且不截断 owner-url）
node tools/e2e/start-dsh-web.mjs --host 2.0.1.3 --port 3082

# 3) 操作手机（模拟器 CLI）：查看 UI 树、填入地址、点提交
Emulator -instance dsh_remote_api26 -uiLayout -i
#   UI 树写到 D:\HarmonyOS\emulator\instances\dsh_remote_api26\uiLayout\analysis.md，
#   其中带每个控件的坐标与 id；可查看 TextInput/Button 的 id。
Emulator -instance dsh_remote_api26 -fill "<TextInput id> 2.0.1.3:3082"
#   点击输入法"开始"键可触发 onSubmit；或先关键盘再点"申请配对"按钮。

# 4) 核对并批准：手机显示的 4+4 码与列表 code 逐位相同
node tools/e2e/owner-rpc.mjs list
node tools/e2e/owner-rpc.mjs allow --code "<手机显示的8位码，无空格>"

# 5) 截图
.\scripts\env\Get-HarmonyScreenshot.ps1 -OutDir .\artifacts\screenshots
```

其它可复现操作：

- 拒绝：`node tools/e2e/owner-rpc.mjs deny --code "<code>"`；
- 点击控件：`Emulator -instance dsh_remote_api26 -click <widgetId>` 或 `-click "x y"`；
- 滑屏：`Emulator -instance dsh_remote_api26 -slide "50 up"`（id 50 为 Scroll）；
- 停止隔离实例：`node tools/e2e/stop-dsh-web.mjs`（校验 PID 命令行后再杀；只针对 `%TEMP%\dsh-remote-e2e` 的实例）；
- 新 runtime 模拟 401：先停掉 3082 实例，再 `node tools/e2e/start-dsh-web.mjs --host 2.0.1.3 --port 3082 --runtime "$env:TEMP\dsh-remote-e2e-401"`，并用 `--owner-url-file` 指向该 runtime 的 `owner-url.txt`。

截图设置（本机实测）：

```powershell
# 模拟器 CLI 截图（约 2–3s 落盘）
Emulator -instance dsh_remote_api26 -screenshot -screenshotPath "<目录>"
# 快速时序截图（约 0.5s/张，用于捕获 850ms 的获批过渡）
hdc -t 127.0.0.1:5555 shell "snapshot_display -f /data/local/tmp/frame.jpeg"
hdc -t 127.0.0.1:5555 file recv "/data/local/tmp/frame.jpeg" ".\frame.jpeg"
```

---

## 6. 证据文件索引

| 文件 | 内容 |
| --- | --- |
| [01-home.png](../artifacts/screenshots/01-home.png) | 首页（首次运行，未填地址） |
| [02-home-recent.png](../artifacts/screenshots/02-home-recent.png) | 最近连接 + 继续上次会话 + 已填地址 |
| [03-waiting.png](../artifacts/screenshots/03-waiting.png) | 最终配对等待页（码板/倒计时/自动确认/取消） |
| [04-approved.png](../artifacts/screenshots/04-approved.png) | 获批过渡（合环 + 对勾；约 850ms） |
| [05-workspace.png](../artifacts/screenshots/05-workspace.png) | ArkWeb 中的官方 DSH 工作台（`探索未至之境`） |
| [06-settings.png](../artifacts/screenshots/06-settings.png) | 设置顶部（外观/自动恢复/清除/安全与隐私） |
| [07-settings-about.png](../artifacts/screenshots/07-settings-about.png) | 设置底部（关于/声明/退出本机登录） |
| [08-help.png](../artifacts/screenshots/08-help.png) | 帮助 Sheet（5 步 + 示例 + 警告） |
| [09-denied.png](../artifacts/screenshots/09-denied.png) | 配对被拒终态 |
| [10-network-error.png](../artifacts/screenshots/10-network-error.png) | 网络错误覆盖层（`ERR_TIMED_OUT`） |
| [11-session-expired.png](../artifacts/screenshots/11-session-expired.png) | 401 会话失效覆盖层 |
| [12-logout-confirm.png](../artifacts/screenshots/12-logout-confirm.png) | 退出本机登录确认（原生 AlertDialog） |
| [13-leave-confirm.png](../artifacts/screenshots/13-leave-confirm.png) | 离开 DSH 确认（原生 AlertDialog） |
| [scripts/env/evidence](../scripts/env/evidence) | 环境、构建、模拟器与 hello 证据（toolchain） |
| [tools/probe/evidence](../tools/probe/evidence) | 24/24 协议探针与 7/7 真实浏览器冒烟报告（脱敏） |

---

## 7. 脱敏与卫生检查

- E2E 的 `owner-url.txt`、owner Cookie、Remote Cookie、配对 secret 全部只存在于 `%TEMP%` 临时目录与进程内存；本文档、README、截图与入库代码均未包含它们。
- 测试用的官方实例使用临时 `DSH_HOME`，没有触碰真实用户 DSH 配置或真实桌面会话（`127.0.0.1:55064`）。
- 入库前扫描（token / cookie / owner-url / 临时目录）结果记录见仓库提交记录与 [tools/e2e/README.md](../tools/e2e/README.md)。如发现任何疑似凭据，请立即停用对应实例；旧 token 会在实例重启后失效。
