# DSH Remote

> **在 HarmonyOS 7 手机上，用 DSH 官方远程配对进入你的 DeepSeek Harness 工作台。**
> 原生 ArkUI 界面 · 官方配对协议 · ArkWeb 原样加载 DSH Web · HarmonyOS 7（API 26）

DSH Remote 是一个独立第三方 HarmonyOS 7 原生客户端：输入电脑的局域网 `IP:端口` → 申请配对 → 在应用内核对并等待官方 8 位配对码 → 在电脑端 DSH Web 的「远程连接」中批准 → 自动获批并进入 DSH。

应用不内置账号密码登录，也不提供"跳过批准"或应用内允许/拒绝。**批准动作始终发生在电脑端 DSH Web 上。**

> **DSH Remote 是独立的第三方客户端，与 DeepSeek 官方无隶属或合作关系。**  
> DeepSeek Harness 的名称与界面归其权利人所有。

---

## 实测截图

以下全部是 HarmonyOS 7（API 26）模拟器上的真实运行截图（1320×2232，浅色模式；详见 [E2E 实测报告](docs/e2e-verification.md)）：

| 首页 | 等待批准 |
| --- | --- |
| ![首页](artifacts/screenshots/01-home.png) | ![等待批准](artifacts/screenshots/03-waiting.png) |
| **获批过渡（约 850ms）** | **进入 DSH 工作台（ArkWeb 加载官方页面）** |
| ![已获批准](artifacts/screenshots/04-approved.png) | ![DSH 工作台](artifacts/screenshots/05-workspace.png) |

更多：最近连接与继续会话 [02-home-recent.png](artifacts/screenshots/02-home-recent.png)、设置 [06-settings.png](artifacts/screenshots/06-settings.png) / [07-settings-about.png](artifacts/screenshots/07-settings-about.png)、帮助 [08-help.png](artifacts/screenshots/08-help.png)、拒绝 [09-denied.png](artifacts/screenshots/09-denied.png)、网络错误 [10-network-error.png](artifacts/screenshots/10-network-error.png)、登录失效 [11-session-expired.png](artifacts/screenshots/11-session-expired.png)、退出确认 [12-logout-confirm.png](artifacts/screenshots/12-logout-confirm.png)、离开确认 [13-leave-confirm.png](artifacts/screenshots/13-leave-confirm.png)。

界面概念为 **「同频 / In Tune」**：双弧信标 + 中心灯火暖点。未连接时两弧未合；等待时暖点呼吸；获批时合环出现对勾。视觉规范、深色视觉稿与素材见 [docs/design.md](docs/design.md) 与 [design/assets](design/assets)。

---

## 功能

- **局域网地址校验**：接受 `IP:端口`、`http://IP:端口`、主机名与可选尾斜杠；拒绝 loopback、`0.0.0.0`、缺端口、路径、IPv6、`https://` 等不适用输入，并在输入框下方给出中文原因。
- **完整官方配对状态机**：生成 UUIDv4 + 43 位 base64url 凭据 → `POST /pairing/request` → 展示官方 8 位配对码与有效期倒计时 → 按响应给出的 `pollIntervalMs` 轮询 `/pairing/status` → 收到 `completed` 的官方 `Set-Cookie` 后自动获批进入。支持取消、重新申请、`slow-down`、429/5xx/网络重试，以及"无法确认配对状态"的重试卡片。
- **不会伪造或绕过登录**：应用只提交匿名配对凭据；Cookie 只接受 `/pairing/status` 的官方 `Set-Cookie`。应用不读取 DSH 密码、不注入 JS、不修改 Web DOM。
- **原生等待页**：深色码板、4+4 配对码、状态 pill、倒计时与进度条、来源 IP、立即检查、复制配对码、取消/重新申请确认、帮助步骤。
- **获批过渡与自动进入**：获批时显示合环对勾与目标主机，约 850ms 后进入 ArkWeb 工作台。
- **原生 DSH 会话壳**：注入官方 Remote Cookie 后加载 `origin/`；保留登录态可下次自动恢复；顶栏显示主机与状态；重新加载、错误覆盖层、401 重新配对、返回确认、更多设置。
- **网络错误与失效兜底**：主文档网络错误（含 12 秒加载看门狗，避免黑洞网络下干等约 35 秒）→ 原生"页面没有载入成功"覆盖层；Cookie 失效/未认证（HTTP 401）→ "需要重新配对"覆盖层并回到连接页。
- **原生设置/隐私/关于**：跟随系统外观（只读，不提供假选项）、自动恢复会话开关、清除最近连接、安全与隐私说明、版本与第三方声明、退出此设备的登录（清除本机 Cookie，不撤销电脑端记录）。
- **本地偏好仅保存地址**：最近连接（最多 5 条）、上次地址、自动恢复开关；**不保存**配对凭据、配对码、Cookie 或任何 token。
- **深色/浅色资源**：所有语义颜色与 30 个图标均提供 `base`/`dark` 限定资源；系统栏内容色随系统深浅切换。本轮设备级 E2E 仅走查浅色模式，见下文限制。
- **原生体验**：全屏沉浸布局 + 真实安全区（状态栏/挖孔/导航指示器）、系统 AlertDialog 确认、底部半模态设置与帮助、`Toggle`、原生 `LoadingProgress`、可复制文本、触控热区 ≥44vp。

---

## 架构

```mermaid
flowchart LR
  subgraph Phone["HarmonyOS 7 · DSH Remote（ArkTS / ArkUI）"]
    UI["ConnectView / PairingView<br/>WorkspaceView / Sheets"]
    Core["core/endpoint.ts<br/>core/pairing.ts（纯逻辑 + 单测）"]
    Coord["PairingCoordinator<br/>状态机 / 轮询 / 重试 / 取消"]
    API["PairingApi<br/>NetworkKit HTTP"]
    Pref["AppPreferences<br/>仅地址 / 开关"]
    Web["WorkspaceView + ArkWeb<br/>WebCookieManager + Web"]
  end
  subgraph PC["电脑端 · DeepSeek Harness 0.3.0-rc.3"]
    Pair["POST /pairing/request · status · cancel"]
    Owner["官方 DSH Web「远程连接」<br/>owner 批准/拒绝"]
    WebUI["官方 DSH Web 应用"]
  end
  UI --> Core
  UI --> Coord
  Coord --> API --> Pair
  Owner --> Pair
  Coord -- "completed + Set-Cookie" --> Web
  Web -- "Cookie + GET / + /api / WebSocket" --> WebUI
  UI --> Pref
```

**关键设计：** 配对凭据由手机生成，批准由电脑端 owner 会话完成；获批后应用把官方下发的 `dsh-remote-*` Cookie 交给系统 ArkWeb Cookie 管理器，然后原样加载官方 DSH Web。第一版不在应用内重写 Web 的 RPC 或 WebSocket；传输层的后续优化路线见 [docs/transport-plan.md](docs/transport-plan.md)。

### 代码地图

| 路径 | 说明 |
| --- | --- |
| [app/entry/src/main/ets/core/endpoint.ts](app/entry/src/main/ets/core/endpoint.ts) | 地址规范化与安全校验（无平台依赖，可 Node 单测） |
| [app/entry/src/main/ets/core/pairing.ts](app/entry/src/main/ets/core/pairing.ts) | 凭据/ticket/status/Cookie 解析、重试策略、倒计时与格式化 |
| [app/entry/src/main/ets/core/format.ts](app/entry/src/main/ets/core/format.ts) | 最近连接相对时间等 |
| [app/entry/src/main/ets/services/PairingApi.ets](app/entry/src/main/ets/services/PairingApi.ets) | HarmonyOS NetworkKit HTTP 发送 `request/status/cancel` |
| [app/entry/src/main/ets/services/PairingCoordinator.ets](app/entry/src/main/ets/services/PairingCoordinator.ets) | 配对状态机：重试、轮询、取消、过期、前后台恢复 |
| [app/entry/src/main/ets/services/AppPreferences.ets](app/entry/src/main/ets/services/AppPreferences.ets) | Preferences 持久化（只存地址/开关） |
| [app/entry/src/main/ets/views/](app/entry/src/main/ets/views) | 首页、等待/获批/终态、ArkWeb 工作台、设置、帮助 |
| [app/entry/src/main/ets/components/AmbientBackground.ets](app/entry/src/main/ets/components/AmbientBackground.ets) | 静态光场背景（无实时模糊） |
| [app/entry/src/main/ets/entryability/EntryAbility.ets](app/entry/src/main/ets/entryability/EntryAbility.ets) | 全屏布局、安全区监听、系统栏内容色 |
| [tests/unit/](tests/unit) | Node 原生测试：endpoint / pairing / format |
| [tools/probe/](tools/probe) | 官方协议探针、真实浏览器冒烟、长期测试实例与 owner CLI |
| [tools/e2e/](tools/e2e) | 隔离启动官方 `dsh web` 与 owner RPC 的 E2E 辅助脚本 |
| [design/](design) | 设计规范、素材、视觉稿、图标与对比度检查脚本 |
| [scripts/env/](scripts/env) | HarmonyOS 7 环境激活、构建、模拟器启停、截图脚本 |

---

## 快速开始

### 1. 电脑端：启动 DSH Web（局域网 IP）

需要 **DeepSeek Harness 0.3.0-rc.3**（桌面安装版）。`dsh web` 的监听地址必须是具体的局域网 IP 字面量；`0.0.0.0` 会被官方拒绝。

```powershell
# 示例：电脑局域网 IP 为 192.168.1.8
dsh web --host 192.168.1.8 --port 3080 --no-open
```

启动输出会打印一个带一次性 token 的入口地址（勿分享）：

```text
dsh web: http://192.168.1.8:3080/?token=...
```

1. 在电脑浏览器打开该地址，完成 owner 登录；
2. 打开 DSH Web → 设置 → **远程连接**，确认显示的是局域网 `IP:端口`；
3. 保持 DSH 运行，手机与电脑连接同一 Wi-Fi。

若电脑端「远程连接」提示"当前地址无法用于跨设备登录"，请用电脑的局域网 IP（而非 `127.0.0.1`/`0.0.0.0`）重启 DSH 后再试。不要将 DSH 端口暴露到公网。

### 2. 手机端：构建并安装

本轮在 Windows 11 + **HarmonyOS Command Line Tools 26.0.0.865** + API 26 模拟器上验证；环境安装、JDK、镜像与故障排查见 [docs/environment.md](docs/environment.md)。

```powershell
# 在仓库根目录。首次需要环境安装见 docs/environment.md
. .\scripts\env\activate.ps1

# 1) 构建未签名 debug HAP
.\scripts\env\Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned

# 2) 安装并启动（模拟器 hdc target 127.0.0.1:5555）
hdc -t 127.0.0.1:5555 install -r .\app\entry\build\default\outputs\default\entry-default-unsigned.hap
hdc -t 127.0.0.1:5555 shell aa start -a EntryAbility -b com.asmh1989.dshremote
```

等效的手工构建命令：

```powershell
cd app
ohpm install --all
hvigorw assembleHap --mode module -p product=default -p buildMode=debug `
  -p properties.enableSignTask=false --no-daemon
```

产物位于 `app/entry/build/default/outputs/default/entry-default-unsigned.hap`（本轮最终构建 1,474,934 bytes）。

> **真机 / 发布：** 本轮仅验证模拟器 + unsigned debug HAP（模拟器可直接安装）。真机与发布需要 AGC 证书/Profile 并配置 `signingConfigs`，尚未纳入本轮。详见 [docs/environment.md](docs/environment.md) 的签名章节。

### 3. 在手机上配对

1. 首页输入电脑地址（例：`192.168.1.8:3080`，`http://` 可省略）→ **申请配对**；
2. 手机上出现 8 位配对码（例如 `ABCD 1234`）与有效期倒计时；
3. 在电脑端 DSH Web → 设置 → 远程连接 → 配对申请中，**核对同一 8 位码后点击「批准」**；
4. 手机自动显示"已获批准"，约 850ms 后打开 DSH 工作台。若被拒绝/失效，可按页面提示重新申请。

没有二维码，也没有在手机应用内直接"允许/拒绝"的入口；这是有意的安全边界。

---

## 验证与测试

### 单元测试（本机，18/18）

```powershell
node --test tests/unit/*.test.ts
```

覆盖：地址规范化/拒绝项、凭据格式、ticket 校验、wire 状态、重试与退避、Cookie 解析、配对码/倒计时/相对时间格式化。

### 官方协议探针（`tools/probe`）

```powershell
node tools/probe/probe.mjs              # 23 项快速检查；--with-expiry 为 24 项（含 300s TTL，约 5.5 分钟）
node tools/probe/browser-smoke.mjs      # 真实 Edge headless 页面流程（7 项）
node tools/probe/serve.mjs --help       # 长期隔离测试实例；owner-cli.mjs 可查看/批准/拒绝
```

结果：协议/WebSocket 探针 **24/24** 通过；真实浏览器 UI 冒烟 **7/7** 通过（Edge 159 headless）。证据在 [tools/probe/evidence/](tools/probe/evidence)；用法见 [tools/probe/README.md](tools/probe/README.md)。探针与真实浏览器冒烟在隔离的临时 `DSH_HOME` 中运行，不接触真实用户 DSH 数据。

### 模拟器端到端（本机，HarmonyOS 7 API 26）

设备：Pura X View `PHEMU-FD00`，HarmonyOS 7.0.0(26.0.0)，1320×2232 @ 480dpi；DSH 0.3.0-rc.3 隔离实例 `2.0.1.3:3082`。完整步骤、时间线与证据见 **[docs/e2e-verification.md](docs/e2e-verification.md)**。

已实测（详见报告）：

- 未签名 HAP 安装/启动；应用内完成配对 → 手机显示码与 owner 列表一致 → 官方 owner RPC 批准 → 自动进入并加载官方 DSH Web（`探索未至之境`）；
- 拒绝、取消（pending 清空）、重新申请、退出登录（清 Cookie/自动恢复入口）、离开确认、帮助与设置 Sheet、清除最近连接入口；
- 服务器停止后重新加载：12 秒看门狗展示网络错误覆盖层（WebView 自身约 35 秒超时）→ 恢复同一实例后"重新加载"成功；
- 用全新 `DSH_HOME` 重启实例使旧 Cookie 失效：加载得到 HTTP 401 → 原生"需要重新配对" → 回到连接页 → 重新配对成功；
- 应用重启自动恢复上次工作台（ArkWeb 持久 Cookie）；同一实例重启后 Cookie 继续有效。

> 说明：模拟器 E2E 的 owner 批准使用官方 owner RPC（`remoteConnection/pairingRequests` / `decidePairing`，即 DSH Web 设置页所用的同一官方接口）；真实浏览器内点击 Request pairing → 页面显示码 → owner 批准 → 自动加载的 UI 流程由 `browser-smoke.mjs` 单独验证（7/7）。我们没有在模拟器里手动点击电脑端设置页的批准按钮。

### E2E 辅助脚本

```powershell
# 启动一个隔离的官方 dsh web 实例（默认 2.0.1.3:3082，runtime 在 %TEMP%\dsh-remote-e2e）
node tools/e2e/start-dsh-web.mjs --host 2.0.1.3 --port 3082

# 用官方启动 token 换 owner Cookie（仅内存），查看 pending 并批准与手机相同的码
node tools/e2e/owner-rpc.mjs list
node tools/e2e/owner-rpc.mjs allow --code "ABCD1234"
node tools/e2e/owner-rpc.mjs deny  --code "ABCD1234"
```

`owner-url.txt`、token、Cookie、配对 secret 只留在临时目录和进程内存中，不入库、不打印；别把 `%TEMP%` 下的文件提交或分享。详见 [tools/e2e/README.md](tools/e2e/README.md)。

---

## 安全与隐私

- **官方配对，无凭据代管**：手机只发送自己生成的 UUIDv4 + 43 位随机 secret；不收集 DSH 密码。获批的唯一来源是官方 `/pairing/status` 的 `completed` + `Set-Cookie`。
- **Cookie 由系统管理**：`WebCookieManager.configCookieSync(url, value, incognito=false, includeHttpOnly=true)` + `saveCookieSync()`；不在应用 Preferences、日志或代码中保存/输出 Cookie。
- **只在局域网使用**：第一版仅支持 `http://` 局域网地址；**传输未加密**（同网段嗅探风险）。请仅在可信 Wi-Fi 使用，不要把 DSH 端口暴露到公网；HTTPS/TLS 与证书固定不在 v1 范围。
- **最小本地持久化**：Preferences 只保存最近地址、上次 origin/authority、自动恢复开关（见 [AppPreferences.ets](app/entry/src/main/ets/services/AppPreferences.ets)）。退出本机登录会清除 ArkWeb Cookie 与"继续上次会话"入口，但**不撤销**电脑端已登录设备记录（界面与确认框已说明）。
- **Web 内容原样加载**：不注入 JS、不篡改官方页面；仅以系统 Cookie 管理器 + `loadUrl` 建立会话。WebView 的 `fileAccess(false)`、`zoomAccess(false)`，混合内容允许以支持局域网 HTTP。
- **仓库卫生**：`.gitignore` 排除构建产物、`oh_modules`、签名材料、Cookie、`.local.json5`、临时 E2E 状态；提交前会做 token/secret 扫描（见 E2E 报告）。

### 已知限制（v1）

1. **仅模拟器 + unsigned debug 验证**：未在真机/发布签名/AGC Profile 上验证；没有发布流水线。
2. **仅局域网 HTTP**：不支持 HTTPS、反向代理前缀、IPv6、QR/loginUrl、跨公网连接。
3. **外观**：跟随系统深浅色，不提供手动主题切换（设计 P1）；深色资源与视觉稿已交付，但本轮设备级 E2E 只走查了浅色模式。
4. **`expired` 语义**：收到 `expired` 时直接引导重新申请；尚未实现"先 `HEAD /` 检查已有合法 Cookie 再判定失效"的 P1 优化（设计/协议建议）。Cookie 已存在但无效时会由 401 覆盖层兜底。
5. **离线体验**：有错误覆盖层、重试、401/网络中断识别；未实现非阻断离线横幅、后台自动重连、网络切换自动探测（transport-plan 的后续项）。
6. **传输优化未在 v1 实施**：仍是官方 Web + ArkWeb 的标准 HTTP/WS；没有自建传输、代理或协议帧重写。ArkWeb 自身对"服务器黑洞"的主文档超时约 35s，我们加了 12s 看门狗提前给出可操作的重试界面，但不取消底层请求。
7. **Owner 侧 UI**：E2E 用官方 owner RPC 批准；设置页按钮的真实浏览器点击未在模拟器轮次中重复（browser-smoke 覆盖了申请侧真实页面与 owner RPC）。
8. **语言/无障碍**：界面仅中文；已配置触控热区与对比度规范（44 组文本 ≥4.5:1），未做真机 TalkBack/大字号全量走查。
9. **工具链**：CLT 来自社区 GitCode 镜像（sha256 校验）；DevEco Studio GUI 因华为账号登录墙未安装；发布签名链路未验证。详见 [docs/environment.md](docs/environment.md)。

---

## 传输优化方向（后续版本）

第一版的目标是 **把官方配对与官方 Web 体验稳稳装进原生壳**，而不是在客户端重写一套与 DSH 主机版本强耦合的 RPC/帧协议。后续优化按 [docs/transport-plan.md](docs/transport-plan.md) 的优先级推进，重点包括：

1. **启动与静态资源**：官方客户端壳 JS/插件 bundle 较大（静态统计约 10.7MB JS / 2.9MB gzip 估算）；规划原生预热、合理缓存策略、官方侧 immutable/缓存头与按需插件加载。
2. **弱网与切网**：把配对/会话探活、回前台检查、网络切换检测与官方连接恢复状态机协同起来（原生 HEAD 探活、避免 401 循环、快速失败与退避、离线/重连状态提示）；当前已有 12s 加载看门狗、401 重配对与回前台轮询恢复，后续统一到 `ConnectionProbe/Observer`。
3. **长连接与事件**：官方浏览器路径已有单条 `/api/remote.mux` WebSocket、压缩与心跳；建议官方侧补强客户端 Pong 超时、事件游标/重放、keepAliveTimeout 默认值与嵌入桥，再考虑原生传输适配。
4. **安全存储**：将 Cookie/会话元数据迁入系统安全存储（Asset Store）与显式 SessionRecord schema；当前依赖 ArkWeb 持久 Cookie jar + 最小 Preferences。
5. **可测量性**：按 transport-plan 的 B0/B1 场景建立真机/弱网基线与 SLO；本文档中的大小与默认值均为静态或本机探测，不是真机性能数据。

---

## 文档索引

- [E2E 实测报告](docs/e2e-verification.md) — 模拟器验证矩阵、时间线、截图与未覆盖项
- [官方配对协议研究](docs/protocol.md) — 0.3.0-rc.3 源码结论 + 24/24 协议探针 + 真实浏览器 UI 冒烟
- [HarmonyOS 7 构建与模拟器环境](docs/environment.md) — CLT/API 26/模拟器/构建/安装/签名/FAQ
- [设计规范](docs/design.md) — 「同频 / In Tune」、设计 token、逐屏规格、微文案、无障碍与验收清单
- [全盘 UI 复查 · Liquid Glass](docs/ui-liquid-glass-review.md) — 2026-12-23 视觉复查：去重复侧栏标题、圆角层级、背景光场与玻璃材质 token
- [传输架构与路线](docs/transport-plan.md) — 官方传输现状、瓶颈假设、路线图与 SLO 建议
- [协议探针说明](tools/probe/README.md) · [E2E 辅助脚本说明](tools/e2e/README.md)
- [设计素材说明](design/assets/README.md) · [设计工具说明](design/assets/tools/README.md)

---

## 许可证

[MIT License](LICENSE) · Copyright (c) 2026 asmh1989

再次声明：**DSH Remote 是独立的第三方客户端，与 DeepSeek 官方无隶属或合作关系。** 使用 DSH Remote 仍需遵守你所用 DeepSeek Harness 的许可与条款。
