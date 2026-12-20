# P0-03 认证与 HTTP · 设备实测证据包（lead）

> 日期：2026-12-17 21:48–22:01（UTC+8）。设备：HarmonyOS 7.0.0(26.0.0) 模拟器 `dsh_remote_api26`（API 26，1320×2232@480dpi）。
> 被测量：本仓库 HarmonyOS App（`com.asmh1989.dshremote` v0.1.0）的「原生工作台」自检页；DSH 0.3.0-rc.3 隔离实例（`DSH_HOME=%TEMP%\dsh-native-p03` / `p03b`，`http://2.0.1.3:3090`）。
> 关联：`docs/native-acceptance.md` P0-03、`docs/native-capabilities.md` §6、`docs/native-platform-spike.md` §7.3、`artifacts/native/P0-03/spike/`。
> **本证据包是 P0-03 的“部分通过”依据，不是全通过**：缺口见 §7。

## 1. 结论（TL;DR）

| # | 验证项 | 结果 |
|---|---|---|
| 1 | 配对批准即保存凭据（不经过旧 Web 页） | ✅ Asset Store `persisted=true`（非内存降级）；`credential saved` 21:50:52.962 |
| 2 | 同源 + Cookie `HEAD /` | ✅ HTTP 200；随后 `session/list` 200 · 0 会话 · 104 ms |
| 3 | 杀进程冷启动恢复 | ✅ 新 PID 从 Asset 读回（`credential loaded … persisted=true`）→ `ready` |
| 4 | 401 失效 | ✅ HEAD 401 → `phase=unauthorized` → 1.4 s 后自动清凭据 → 连接页“登录状态已失效…”；**重新配对**后 ready（新 loginTag/代次） |
| 5 | 403（跨站 + 无 Cookie 故障注入） | ✅ HTTP 403 → `phase=forbidden`；**不清凭据、不循环配对、不自动重试**；点“恢复正常校验”→ ready，loginTag/代次不变 |
| 6 | 离开（保留凭据）→ 继续上次会话 | ✅ 新代次 ready，loginTag 不变；无 `credential cleared` 日志 |
| 7 | 本地退出登录 → 冷启动 → 重新配对 | ✅ `credential cleared`；冷启动停在连接页（不自动进入、无继续条）；重新配对后 ready |
| 8 | 原生 ⇄ 官方 Web 模式切换（共享同一受保护凭据） | ✅ 原生→Web：`remote cookie injected before navigation`，官方 DSH Web DOM 加载（`ui-22`）；Web→原生：确认对话框 → 新代次 → ready |
| 9 | 同主机不同端口隔离（设备端） | ⚠️ **未单独设备实测**：由纯 TS 单测（alias 按 origin hash、origin 精确比对）+ wire 实测（A Cookie 打 B 端口 401/403）支撑；设备端本轮只做了单 origin 全流程。见 §7 |
| 10 | 跨源重定向（3xx）、`maxRedirects:0` 遇 302 | ⚠️ 未实测（platform-spike H-D） |
| 11 | hilog / Preferences 凭据暴露面 | ✅ hilog 只打印 origin 与 persisted 布尔；无 Cookie/token/配对码；Preferences 只存非敏感偏好 |

> 红队（red-verifier）已独立复核本目录（至 21:56 的部分；22:00 后的补充见`docs/native-acceptance.md`最终版）。

## 2. 构建与时间线绑定（证据分属 3 个 HAP）

| 构建 | 源码状态 | HAP | 安装/启动 | 该构建下的证据 |
|---|---|---|---|---|
| B1 | 首次编过（含 `@Builder` 值参数不刷新的 UI 缺陷） | 1,673,860 B，21:48:30 | 21:48:59 安装（先 `bm uninstall -n` 清空旧数据）；PID 29533，21:49:00 启动 | `ui-02..12`（连接/设置/配对等待）、`p03-01-native-ready.jpeg`（21:50:53；**过程：步骤文案仍显示“校验中/等待中”**）、`p03-02-coldstart.jpeg`（21:51:17；**过程：过渡帧**，不能单独证明持久化，以 hilog 21:51:17.676 `credential loaded persisted=true` 为准） |
| B2 | 修 UI 响应式（StepRow/主按钮直接引用状态）；ArkTS 编译通过 | 1,676,053 B，21:51:36 | 21:51:37 覆盖安装（保留数据）；PID 31906 | `ui-13`（21:51:5x ready）、`ui-14`（开发者自检）、`ui-15`/`p03-04-fault-403.jpeg`（21:52:40 403 注入） |
| B3 | 中间构建（凭据纯函数抽取后；**未安装**） | 1,678,864 B，21:54:46 | — | 不引用 |
| **B4（最终）** | `isRemoteCookieName` 修正（39/39 单测通过）；此后源码未再改 | **1,678,942 B，21:55:01**；SHA-256 `D250EE0D374893E7404DABF00D7A788B464A71B70289A5249A46CBD682D498F7` | 21:55:01 覆盖安装；PID 2728（21:55:02 启动）→ 22:00:40 重启 PID 2830 | `ui-17` 起全部、`p03-05` 起全部、`hilog-excerpt.txt` 21:55:03 起 |

- 设备侧 `bm dump`（red-verifier 独立复核）：`updateTime=21:55:01.833`，`installTime=21:48:59.464`，versionName 0.1.0，appSignType none；最新源码 mtime（21:54:52）早于 HAP（21:55:01）。
- 单测：`node --test tests/unit/*.test.ts` → **39 pass / 0 fail**（18 原 + 18 协议/连接 + 3 credential；B4 对应树）。
- 构建：`Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned` → `BUILD SUCCESSFUL`（HAP 见上）。
- **B1/B2 的 `ui-13`–`ui-15`/`p03-04` 不能与 B4 的证据混用**；最终结论（§1 的 1、3–8 项）以 B4 时间点（≥21:55:03）为准，除 403 的首次注入（B2，`ui-15`）在 B4 上复测（`ui-28`→`ui-30`）。

## 3. 时间线（hilog 实证，完整 50 行见 `hilog-excerpt.txt`）

> 说明：`hilog-excerpt.txt` 是从设备 `/data/log/hilog/hilog.049..053*.gz` 中 `grep DshRemote` 汇总的 50 行（21:48:49–22:01:07）；前 6 行（21:48:49–51）是旧安装残留状态，不属于本轮证据。日志只含 origin / 阶段 / 布尔，无凭据。

| 时间 | 事件 | 证据 |
|---|---|---|
| 21:48:30 / 21:48:59 | B1 build → 清理旧安装（`bm uninstall -n`）→ 安装 → 21:49:00 启动（PID 29533） | — |
| 21:49:10–21:49:20 | 设置 → 「工作台模式」Toggle 切为原生（toast “已选择原生工作台（下次进入工作台生效）”） | `ui-03`、`ui-04` |
| 21:49:26 | 填 `2.0.1.3:3090`（注意：`Emulator -fill` 是**追加**，需先点清空或 `-click` 清除；键盘会遮住页面按钮） | `ui-05` |
| 21:49:30 | `申请配对` → 等待页（码与 owner 列表一致；**码已脱敏**） | `ui-12`（`<pairing code redacted>`） |
| 21:50:52 | owner 批准 → **`credential saved: origin=http://2.0.1.3:3090 persisted=true`** → `pairing credential saved` | hilog |
| 21:50:53 | 原生自检 `phase=ready head=200 rpcOk=true count=0`（B1；`p03-01` UI 文案未刷新，仅过程） | `p03-01`、hilog |
| 21:51:17 | **force-stop 后冷启动**（新 PID 29928）→ `credential loaded … persisted=true` → ready | hilog、`p03-02`(过渡) |
| 21:51:36–37 | B2 覆盖安装 → 冷启动（PID 31906）→ `credential loaded … persisted=true` → ready | hilog |
| 21:51:5x | B2 最终态：三步“已从受保护存储读取 / HTTP 200 / HTTP 200 · 0 个会话 · 104 ms” | `ui-13`、`p03-03-ready-fixed.jpeg` |
| 21:52:40 | 开发者自检 → 注入错误来源（跨站+无 Cookie HEAD）→ `phase=forbidden head=403`；页面“访问被拒绝/HTTP 403/已停止自动重试”；**未回连接页、未清凭据** | `ui-14`、`ui-15`、`p03-04` |
| 21:54:46 → 21:55:01 | 凭据纯函数重构（credential.ts）+ 修正 cookie 名校验；**39/39 单测**；B4 build（1,678,942 B） | §2 |
| 21:55:02–03 | 停旧进程 → `install -r` B4 → 启动 PID 2728 → `credential loaded … persisted=true` → ready（**证明 403 之后凭据仍在**） | hilog、`ui-17-before-401.txt` |
| 21:55:19–21 | 停旧 DSH，用**新 `DSH_HOME`（p03b）同端口 3090 重启**（新签名密钥）→ 点“重新校验（只读）”→ `phase=unauthorized head=401` → 1.4 s 后 `credential cleared: origin=http://2.0.1.3:3090` + `stale credential cleared after auth failure` → 自动回连接页（地址/最近连接保留；错误“登录状态已失效，请重新申请配对以继续。”） | hilog、`ui-18`、`p03-05-401-connect.jpeg` |
| 21:55:38–39 | 重新配对（新码）→ `credential saved … persisted=true` → ready；loginTag 变为 `5f4638950e64`，代次 3 | hilog、`ui-19`、`p03-06-repaired-ready.jpeg` |
| 21:55:56 | 点“切回官方 Web 工作台”（显式降级，无二次确认）→ `controller attached` → `remote cookie injected before navigation` → `loadUrl start`；`ui-22` 的 Web DOM 已是官方界面（探索未至之境/选择工作区/标准模式/发送消息） | hilog、`ui-22-web-now.txt`、`p03-07-web-mode.jpeg` |
| 21:56:1x–21:57:0x | 见 §6 的模拟器/ArkWeb 渲染说明：切到 Web 后头两次 `snapshot_display` 的 WebView 区域为黑（DOM 已加载）；一次页面交互后重绘正常（`p03-07` 为 21:57:0x 重绘后的官方 Web 截图）。**未再改代码** | `p03-07`、`ui-22` |
| 21:57:2x | 在 Web 模式打开设置 → 切“工作台模式”回原生 → 确认对话框（“切到原生工作台？…当前工作台会先被卸载并重新建立连接…”）→ 切换 → 代次 7 → `phase=ready head=200` | `ui-25`、`ui-26`、`p03-10-back-to-native.jpeg` |
| 21:57:49 | Web→原生完成，ready（`5f4638950e64` · 代次 7） | hilog、`p03-10` |
| 21:59:01 → 21:59:25 | B4 上复测 403：`phase=forbidden head=403`（`ui-28`）→ 滚动后点“恢复正常校验” → `phase=ready head=200`；loginTag/代次不变（`ui-30`）；凭据“已从受保护存储读取” | hilog、`ui-28`、`ui-30`、`p03-11` |
| 21:59:4x | 返回（顶栏 ←）→ “离开 DSH？”→ 离开 → 连接页（“继续上次会话 2.0.1.3:3090” 仍在）→ 点继续 → 新代次 **9**，ready，loginTag 不变；无 cleared 日志 | `ui-31`、`ui-32`、`ui-33`、`p03-12-reenter-after-leave.jpeg` |
| 22:00:30 | 设置 → 滚动到“当前设备”→“退出此设备的登录”→ 确认“退出登录” → `credential cleared: origin=…3090` + `protected credential cleared on local logout` → 连接页；无“继续上次会话”；最近连接保留 | `ui-34..37`、`p03-13-after-logout.jpeg` |
| 22:00:40 | **退出后 force-stop 冷启动**（PID 2830）→ 停在连接页；无 `credential loaded`、无 native probe、无自动进入 | hilog、`ui-38`、`p03-14-coldstart-after-logout.jpeg` |
| 22:01:06–07 | 重新配对 → `credential saved … persisted=true` → ready；新 loginTag `5b5499bd0727`、代次 1 | hilog、`ui-40`、`p03-15-final-repaired-ready.jpeg` |

**401 触发方式（必须写清）**：不是 Host 撤销设备，而是**停止 3090 上的 p03 实例，用全新隔离 `DSH_HOME`（p03b）在同端口重启**，签发新 Cookie 密钥；旧 Cookie 因此失效 → 真实 HTTP 401。`credential cleared` 是 App 收到 401 后的本地行为（不是 Host 吊销记录）。

## 4. 关键交互 / 复现命令

环境：`. .\scripts\env\activate.ps1`；UI 操作：`Emulator -instance dsh_remote_api26 -uiLayout -i` / `-click <id|x y>` / `-fill "<id> <text>"` / `-slide "<id> up"`；可靠截图：`hdc -t 127.0.0.1:5555 shell "snapshot_display -f /data/local/tmp/frame.jpeg"` + `hdc … file recv`。

```powershell
# 1) 隔离 DSH（P0-03 用 3090；不要碰 3080–3084 其他队友/既有实例）
node tools/e2e/start-dsh-web.mjs --host 2.0.1.3 --port 3090 --runtime "$env:TEMP\dsh-native-p03b"
node tools/e2e/owner-rpc.mjs list  --owner-url-file "$env:TEMP\dsh-native-p03b\owner-url.txt"
node tools/e2e/owner-rpc.mjs allow --code <8位码> --owner-url-file "$env:TEMP\dsh-native-p03b\owner-url.txt"

# 2) 构建 / 装 / 启
. .\scripts\env\activate.ps1
.\scripts\env\Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned
hdc -t 127.0.0.1:5555 install -r .\app\entry\build\default\outputs\default\entry-default-unsigned.hap
hdc -t 127.0.0.1:5555 shell aa start -a EntryAbility -b com.asmh1989.dshremote
# 干净基线：hdc … shell aa force-stop com.asmh1989.dshremote; hdc … shell bm uninstall -n com.asmh1989.dshremote （必须 -n，否则只打印帮助）

# 3) 设备日志（持久化历史）
hdc -t 127.0.0.1:5555 shell "ls /data/log/hilog/ | grep -E 'hilog.05[0-9]'"
hdc -t 127.0.0.1:5555 shell "zcat /data/log/hilog/<file>.gz | grep DshRemote"

# 4) 轮换 runtime 触发 401（同端口、新 DSH_HOME）
node tools/e2e/stop-dsh-web.mjs --runtime "$env:TEMP\dsh-native-p03"
node tools/e2e/start-dsh-web.mjs --host 2.0.1.3 --port 3090 --runtime "$env:TEMP\dsh-native-p03b"

# 5) 停止全部
node tools/e2e/stop-dsh-web.mjs --runtime "$env:TEMP\dsh-native-p03b"
```

**模拟器操作坑（已踩，记录以免重演）**

1. `Emulator -fill` 是**追加**而不是替换；先点 TextInput 的清除按钮（id 随布局变化）再 `-fill`。
2. 键盘会盖住“申请配对”按钮；按 `-uiLayout` 得到的按钮坐标会点到键盘（曾误删输入字符）。要么点键盘右下角“开始”（真实坐标约 `1180 2080`）提交，要么点键盘右上收起箭头（约 `1250 1340`）后再 `-click` 页面按钮。**输入框 `.onSubmit` 已接 `onSubmit`**。
3. `Emulator -screenshot` 在本轮**返回过时画面**（与 `-uiLayout` 矛盾）；一律以 `snapshot_display` 抓屏为准。印证：`Screenshot_2149*.png` 显示旧地址/旧数据，已删除不入库。
4. `snapshot_display` 在 WebView 首次显示/切模式后可能抓到黑色 WebView 区域（`p03-08` 已删；DOM 已加载官方页面）；触发一次页面重绘后正常（`p03-07`）。这是模拟器/ArkWeb 合成层抓屏现象，不据此判 Web 加载失败；用 `uiLayout` + 后续重绘截图交叉验证。
5. `uiLayout` 的 `id` 每次都可能变；操作前重新 dump。滚动需对可滚动列表做（内容未超出时不会动）；`开发者自检` 展开后按钮才在屏外，先 `-slide`。
6. `-uiLayout` 看不到 WebView 的目录选择对话框里的“宿主主目录”属于真实用户数据——相关截图/dump（`p03-09-web-tap-field.jpeg`、`ui-23-picker-dialog.txt`）**已删除，不入库**（见 §5）。

## 5. 脱敏与清理记录

- **已删除**（不入库）：
  - `p03-09-web-tap-field.jpeg`、`ui-23-picker-dialog.txt`：误触 Web 工作区选择器，显示 Host 本机主目录真实目录列表（与 web-inventory 发现的同类宿主数据）。
  - `now*.jpeg`（4 张过程抓屏）、`Screenshot_2026-12-17T2149*.png` / `215616.png`（Emulator 过时/黑屏抓屏）、`p03-08-web-reloaded.jpeg`（黑屏重复）。
  - 失败/重复中间 dump：`ui-01`、`ui-06`..`ui-11`、`ui-16`、`ui-20`、`ui-21`、`ui-24`、`ui-27`、`ui-29`。
  - 早期 `hilog-excerpt.txt`（实时 `-x` 截断只剩 11 行）已由持久化日志汇总的 50 行版覆盖。
- **已脱敏**：`ui-12-pairing-wait.txt` 中 8 位配对码替换为 `<pairing code redacted>`（该码已消耗/过期，仍脱敏）。
- **扫描**：`artifacts/native/P0-03/*.txt` 无 `Users\`、`AppData`、`deepseek-harness`、主目录目录名、配对码、`dsh-remote-*` 值、`token=`。
- 日志仅：origin（`http://2.0.1.3:3090`）、阶段、状态码、persisted 布尔；**无 Cookie/配对码/token**。
- `owner-url.txt` 只在 `%TEMP%`（start 脚本生成，不入库）。
- **保留但为过程**：`p03-01`/`p03-02`（B1：旧 UI 文案/过渡帧）；`ui-13`–`ui-15`、`p03-04`（B2，403 首测）。最终结论用 B4 的 `ui-17` 起与 `p03-05` 起。

## 6. 设备观察（回填 platform-spike）

- **Asset Store Kit**：模拟器上 `asset.add` 成功（`persisted=true`）；进程重启 `asset.query` 成功；`CredentialStore.load` 通过 alias（hash(origin)）+ metadata 精确比对。未做 24000002/OVERWRITE/卸载/锁屏边界单测。
- **Network Kit http**：`HEAD /` 与 `POST /api/session/list` 携带显式 `Cookie` + `Origin` + `Referer` + `Sec-Fetch-Site: same-origin` 成功；`maxRedirects:0` 已设置（3xx 未实测）；`header` 形态未打印（仅状态码/body 使用）；`http` 错误码映射未在设备上触发（无断网实验，留给 P0-07）。
- **ArkWeb Cookie 与原生栈**：两栈**不共享**内存态；本实现让 `WorkspaceView` 在 jar 无 Cookie 时从同一 Asset 凭据注入（`remote cookie injected before navigation`），并在原生 401/登出时清 Asset；ArkWeb jar 的 `clearAllCookiesSync` 为**全局清**（不按 host），验收按全局记录。
- **WebView 抓屏**：见 §4 坑 4。
- **登录隔离标识（loginTag）**：每次配对批准生成新随机 12 hex；本机单值存 Preferences（非凭据）。同一配对下冷启动/离开/模式切换保持；重新配对后变化（`1e65e3400f3c` → `5f4638950e64` → `5b5499bd0727`）。
- **代次（generation）**：进入/离开/切换/登出/401 递增，用于丢弃旧回调；证据可见 1 → 3 → 7 → 9 → 1（重启后新进程）等。

## 7. 未证 / 受限（P0-03 不能标全通过）

1. **同主机不同端口隔离（设备端）**：无多 origin 切换入口（本轮只做了单 origin 3090）；`CredentialStore` 按 origin hash 的隔离由纯 TS 单测 + wire 实测（A Cookie 打 B 端口 401/403）支撑。若要求设备侧强证，需要新增“保存多 origin 并切换”的调试入口或 prefs 夹具（shell 无法写 app preferences：`Permission denied`）。
2. **跨源重定向**：未实测；`NativeHttp.maxRedirects=0` 只是不跟随，3xx 具体是返回 3xx 还是抛错未知。
3. Asset 边界（24000002 不存在的查询、OVERWRITE、卸载清除、锁屏/首次解锁前的 DEVICE_FIRST_UNLOCKED 行为）未单测。
4. `persisted=false` 的内存降级路径在模拟器未触发（Asset 成功）——仅代码路径审查；Index 无 toast（自检页有文案）。
5. `http` 超时/断网错误码（2300028/2300006…）未在设备触发（P0-07）。
6. 用户消息/assistant 完成/工具等需要模型调用的合同部分不在 P0-03；P0-04 起再验证。
7. 本目录中 `ui-*.txt` 是 `Emulator -uiLayout -i` 的**交互控件树**（Interactive Only），非完整无障碍树；未包含所有文本时以截图为准。
8. P0-03 的“同源”只验证了 `2.0.1.3:3090` 单 origin；模拟器访问 LAN IP（非 loopback）路径已实测；其他网络形态（热点、IPv6）未测。

## 8. 文件索引

| 文件 | 含义 |
|---|---|
| `hilog-excerpt.txt` | 设备持久化 hilog 的 `DshRemote*` 全量 50 行（21:48:49–22:01:07）；前 6 行为旧安装残留 |
| `p03-01-native-ready.jpeg` | B1 首次 ready（过程：文案未刷新） |
| `p03-02-coldstart.jpeg` | B1 冷启动过渡帧（过程） |
| `p03-03-ready-fixed.jpeg` | B2 最终 ready 截图（三步 HTTP 200，104ms） |
| `p03-04-fault-403.jpeg` | B2 403 注入页面（访问被拒绝/HTTP 403/已停止自动重试） |
| `p03-05-401-connect.jpeg` | 401 后自动回连接页（错误提示、地址保留） |
| `p03-06-repaired-ready.jpeg` | 401 后重新配对 ready（loginTag `5f4638950e64`，代次 3） |
| `p03-07-web-mode.jpeg` | 切回官方 Web 工作台（重绘后；`探索未至之境`） |
| `p03-10-back-to-native.jpeg` | Web → 原生（代次 7）ready |
| `p03-11-recovered-from-403.jpeg` | B4 403 → “恢复正常校验” → ready（loginTag/代次不变） |
| `p03-12-reenter-after-leave.jpeg` | 离开 → 继续上次会话 ready（代次 9） |
| `p03-13-after-logout.jpeg` | 退出登录后连接页（无继续条） |
| `p03-14-coldstart-after-logout.jpeg` | 退出后冷启动停在连接页 |
| `p03-15-final-repaired-ready.jpeg` | 重新配对后 ready（loginTag `5b5499bd0727`，代次 1） |
| `ui-02-connect.txt` | 清理后首次连接页（空地址） |
| `ui-03/04-settings*.txt` | 设置页；切“工作台模式”后的 toast |
| `ui-05-filled.txt` | 填好 2.0.1.3:3090 |
| `ui-12-pairing-wait.txt` | 配对等待（码已 `<pairing code redacted>`） |
| `ui-13-native-ready.txt` | B2 最终 ready 的控件树（读取自受保护存储/HTTP 200/0 会话/104ms/代次 1/loginTag `1e65e3400f3c`） |
| `ui-14-devtools.txt` | 展开开发者自检（注入/恢复按钮） |
| `ui-15-fault403.txt` | B2 403 注入后的控件树 |
| `ui-17-before-401.txt` | B4 冷启动后 ready 控件树（日志 `credential loaded persisted=true`） |
| `ui-18-after-401.txt` | 401 后连接页（错误“登录状态已失效…”，地址/最近连接在） |
| `ui-19-ready-again.txt` | 重新配对 ready（`5f4638950e64` 代次 3） |
| `ui-22-web-now.txt` | 切回 Web 后 WebView 的交互树（官方界面元素已出现） |
| `ui-25-switch-confirm.txt` | Web→原生确认对话框 |
| `ui-26-back-to-native.txt` | 原生 ready（代次 7） |
| `ui-28-fault403-again.txt` | B4 403 注入（已从受保护存储读取；HTTP 403；代次 7 不变） |
| `ui-30-recovered-final.txt` | 恢复正常校验 → ready（同一 loginTag/代次） |
| `ui-31-leave-dialog.txt` / `ui-32-left-connect.txt` / `ui-33-reentered.txt` | 离开确认 → 连接页（继续条在）→ 继续后 ready（代次 9） |
| `ui-34..36` | 设置页滚动 → 退出登录确认对话框 |
| `ui-37-after-logout.txt` | 退出后连接页（无继续条；最近连接保留） |
| `ui-38-coldstart-after-logout.txt` | 退出后冷启动控件树（连接页、空地址） |
| `ui-39-filled-again.txt` / `ui-40-final-ready.txt` | 重新填写 → 最终 ready（`5b5499bd0727` 代次 1） |
| `spike/` | platform-spike 的 SDK 事实/设备矩阵/源码摘录（见 `spike/README.md`） |

## 9. 相关文档

- [docs/native-acceptance.md](../../../docs/native-acceptance.md)（P0-03 记录、红队复核、问题台账）
- [docs/native-capabilities.md](../../../docs/native-capabilities.md) §6
- [docs/native-platform-spike.md](../../../docs/native-platform-spike.md) §7.3
- [docs/native-contracts.md](../../../docs/native-contracts.md) §2、§4

---

## 2026-12-20 P0 前置重评 addendum（只追加；不改原文/raw）

- **重评结论：P0-03 → 通过（有保留）**（原 §7 的“部分通过（有保留）/不能标全通过”与未勾选为 2026-12-17 历史，保留不改）。依据 [docs/native-acceptance.md](../../../docs/native-acceptance.md) §4AB（2026-12-20）。
- **吸收的后证**（均既有证据，非本次新测）：Host 撤销 → WS 401 → `auth-expired` 见 [P0-07 README §4.6](../P0-07/README.md)（REC-06，`RecoveryProbeView` 探针路径，不声称默认阅读器已集成）；设备 timeout `kind=timeout code=2300028` 见 [P0-04 device/hilog-excerpt.txt](../P0-04/device/hilog-excerpt.txt)；`AppPreferences` 无 Cookie 字段（源码已核）；AUTH-08 按原规则（源码+旧日志扫描）满足。
- **保留（不写全项实测）**：同主机不同端口**无设备直测**（源码精确 origin alias + 单测 + wire `05-isolation`）；跨源 3xx **未设备实测**（仅 `maxRedirects:0` + 分类单测；302 设备行为未知）；Asset 边界（24000002/OVERWRITE/卸载/锁屏）、`persisted=false` 内存降级未触发；具体 network 错误码未逐码（仅 timeout 2300028 有设备实证）。原 §7 其余限制不变。
- **范围**：本 addendum 仅文档追加；未改 app/tests/HAP/raw 证据与时间戳，未新建设备测试/构建。
