# HarmonyOS 7（API 26）构建与模拟器环境

> 状态：**已验证可用**（2026-12-17，Windows 11 x64）。
> 本机已安装官方 Command Line Tools 26.0.0.865（内置 API 26 SDK + Emulator），
> 已下载 HarmonyOS 7.0.0(26.0.0) 手机镜像，已创建并启动 `dsh_remote_api26` 模拟器；
> 最小 ArkTS 工程已在本机 **构建成功 → 安装 → 启动 → 截图 → UI 点击** 全链路验证通过。
> 全量 DevEco Studio 26.0.0 IDE 安装包需要华为账号登录，**未安装**（见 §2.3）；CLT 已覆盖构建/签名工具/模拟器能力。
> 快速上手见 [§1 Quick start](#1-quick-start)。

---

## 1. Quick start

### 1.1 激活环境（每个新 PowerShell 会话一次）

```powershell
. .\scripts\env\activate.ps1
```

之后当前会话即可直接使用 `hvigorw` / `ohpm` / `hdc` / `Emulator` / `node` / `java`。
（用 **点 + 空格** dot-source，环境修改才会留在当前 shell。已执行过 `-Persistent`，见 §5。）

验证：

```powershell
. .\scripts\env\Test-HarmonyEnv.ps1
# hdc list targets -> 127.0.0.1:5555
```

### 1.2 启动模拟器（幂等；已运行则只回报状态）

```powershell
.\scripts\env\Start-HarmonyEmulator.ps1
# 首次冷启动约 40–90 秒；等 hdc 出现 127.0.0.1:5555 即 READY
```

手工等价命令见 [§7](#7-模拟器api-26)。停止：`.\scripts\env\Stop-HarmonyEmulator.ps1`。

### 1.3 构建项目（未签名 HAP）

```powershell
# 任选其一：
.\scripts\env\Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned

# 或手动执行（在工程根目录）：
ohpm install --all
hvigorw assembleHap --mode module -p product=default -p buildMode=debug `
    -p properties.enableSignTask=false --no-daemon
```

产物默认在 `<ProjectDir>\entry\build\default\outputs\default\entry-default-unsigned.hap`。

### 1.4 上模拟器、启动、截图

```powershell
$target = '127.0.0.1:5555'
$hap = '<工程>\entry\build\default\outputs\default\entry-default-unsigned.hap'

hdc -t $target install -r $hap
#   -> [Info]... msg:install bundle successfully.
hdc -t $target shell aa start -a EntryAbility -b <bundleName>
#   -> start ability successfully.

# 截图（写到目录；约 2–3 秒后落盘；文件名由模拟器生成 Screenshot_<时间>.png）
Emulator -instance dsh_remote_api26 -screenshot -screenshotPath "C:\Users\sun\AppData\Local\Temp\harmony-env-scratch\screenshots"
# 或封装脚本（等待文件非空并返回绝对路径）：
.\scripts\env\Get-HarmonyScreenshot.ps1 -OutDir C:\Users\sun\AppData\Local\Temp\harmony-env-scratch\screenshots
```

> **未签名 HAP 可直接装到本模拟器**：已实测 `properties.enableSignTask=false` 的 unsigned HAP
> `install bundle successfully.` 且 `aa start` 成功（见 §9 签名）。
> 其他成员正在用模拟器做 E2E 时不要随意 stop；先确认 `Emulator -list -details` 与当前使用情况。

---

## 2. 结论与版本矩阵

### 2.1 已验证版本

| 组件 | 版本 / 值 | 位置 |
|---|---|---|
| Command Line Tools（windows-x64） | **26.0.0.865** | `D:\HarmonyOS\command-line-tools` |
| HarmonyOS SDK | **HarmonyOS 26.0.0 Release** / `Ohos_sdk_public 26.0.0.105` / **API 26** | `D:\HarmonyOS\command-line-tools\sdk` |
| hvigor | **6.26.9** | `D:\HarmonyOS\command-line-tools\hvigor` |
| ohpm | **26.0.0.630** | `D:\HarmonyOS\command-line-tools\ohpm` |
| hdc | **3.2.0f** | `...\sdk\default\openharmony\toolchains\hdc.exe` |
| Emulator | **26.0.0.402** | `D:\HarmonyOS\command-line-tools\emulator\Emulator.exe` |
| CLT 内置 Node | **v24.14.1** | `D:\HarmonyOS\command-line-tools\tool\node\node.exe` |
| JDK（PackageHap 必需） | **Microsoft Build of OpenJDK 21.0.13.1**（21.0.13.1+2-LTS） | `D:\HarmonyOS\jdk\jdk-21.0.13.1+2` |
| 模拟器镜像 | **HarmonyOS 7.0.0(26.0.0)** / SoftWareVersion **7.0.0.107** / Release / phone | `D:\HarmonyOS\emulator\images` |
| 模拟器实例 | **`dsh_remote_api26`**（Pura X View / PHEMU-FD00） | `D:\HarmonyOS\emulator\instances\dsh_remote_api26` |
| hdc target | **`127.0.0.1:5555`** | `hdc list targets` |
| 屏幕 | **1320 × 2232 @ 480 dpi，6.39 英寸**；4 核 / 4 GB RAM / 6 GB 数据盘 | `Emulator -list -details` |
| 设备系统 | API 26；`const.ohos.fullname=OpenHarmony-7.0.0.105`；`const.product.software.version=emulator 7.0.0.107(SP8DEVC00E999R4P11)` | `hdc shell param get ...` |
| 设备 UDID | `454D55057494E05838360211CDED844CE41D1890FB27E7481C12B00000000000` | `hdc shell bm get --udid` |
| OS | Windows 11 专业版 10.0.26300 x64；AMD Ryzen 7 8745HS / 32 GB；HypervisorPresent=True | — |

完整版本输出见 [`scripts/env/evidence/tool-versions.txt`](../scripts/env/evidence/tool-versions.txt)。

### 2.2 为什么不是 DevEco Studio 26 全量 IDE

- 官网下载中心 <https://developer.huawei.com/consumer/cn/download/deveco-studio> 的
  DevEco Studio 26.0.0 Release（最新 Patch **26.0.0.865**，2026-10-31；初版 26.0.0.821）
  **必须登录华为开发者账号**才发放带签名的短时下载 URL；其后端 API 未登录返回 `90910011`，
  登录后还要实名/协议。本会话无法完成手机扫码/验证码登录，故 **未下载/安装 IDE**。
- 替代：官方 **Command Line Tools 26.0.0.865**（与 DevEco Studio 26.0.0.865 配套；
  内含同版本 SDK 26.0.0.105、hvigor、ohpm、hdc、Emulator、Node）。本机从社区 GitCode 镜像
  获取（Huawei 官方原包，逐卷 sha256 已核对），足以完成 ArkTS 构建、安装、运行、模拟器自动化。
- 若之后能拿到 IDE 安装包：直接装到任意无空格目录，IDE 的 `sdk\`、`tools\emulator\` 与 CLT
  同构，本仓库环境脚本仍可继续指向 CLT；IDE 的「自动签名」可再用于真机调试（见 §9）。
- 未装 IDE 的影响：**不影响** `hvigorw` 构建（`app/` 主工程已用本环境 BUILD SUCCESSFUL）、
  `hdc` 安装/启动、CLI 模拟器、UI 自动化；**只影响** IDE 图形界面与依赖华为账号的自动签名/AGC 流程。

### 2.3 本机旧环境（不要用）

- `C:\Program Files\Huawei\DevEco Studio\` 不存在；但 **Machine 级环境变量**仍指向它：
  `DEVECO_SDK_HOME=C:\Program Files\Huawei\DevEco Studio\sdk`、`JAVA_HOME=...\jbr`，
  Machine PATH 也含其 `jbr\bin`、`sdk\default\openharmony\toolchains`。
  已在 **User 级**写入正确值覆盖（Windows 同名变量 User 优先于 Machine）；仍建议每次 `activate.ps1`。
- `C:\Users\sun\Downloads\devecostudio-windows-5.1.1.830` 与
  `C:\Users\sun\AppData\Local\OpenHarmony\Sdk\{12,15}` 是旧版资源，API 26 **不能用**，未使用。
- `C:\Users\sun\AppData\Local\Huawei\Emulator\deployed\versionInfo.txt`（5.1.1.830）为旧残留；
  新 Emulator 实际使用 `C:\Users\sun\AppData\Local\Huawei\Emulator26.0\` 与
  `C:\Users\sun\AppData\Roaming\Huawei\DevEcoStudio26.0`。

---

## 3. 安装目录与关键文件

```text
D:\HarmonyOS\
├─ command-line-tools\                  # CLT 26.0.0.865（约 8.0 GB 解压后）
│  ├─ version.txt                       # 组件版本（hvigor 6.26.9 / ohpm 26.0.0.630 / SDK 26.0.0.105）
│  ├─ bin\                              # hvigorw.bat / ohpm.bat / Emulator.bat / codelinter.bat / ...
│  ├─ hvigor\                           # hvigor + hvigor-ohos-plugin
│  ├─ ohpm\
│  ├─ tool\node\                        # CLI 自带 Node v24.14.1
│  ├─ sdk\                              # ← DEVECO_SDK_HOME
│  │  └─ default\
│  │     ├─ openharmony\                # ets / js / native / previewer / toolchains
│  │     │  └─ toolchains\
│  │     │     ├─ hdc.exe               # hdc 3.2.0f
│  │     │     └─ lib\app_packing_tool.jar   # PackageHap 用 java -jar 调用
│  │     │     └─ lib\hap-sign-tool.jar      # 签名工具（12.66 MB）
│  │     └─ hms\                        # HarmonyOS 闭源 API（ets / native / toolchains ...）
│  └─ emulator\                         # ← Emulator 26.0.0.402
│     ├─ Emulator.exe                   # 101.9 MB
│     └─ Emulator.bat 在 ..\bin\
├─ emulator\
│  ├─ images\system-image\HarmonyOS-7.0.0\phone_all_x86\   # 镜像（system.img 3.67 GB 等）
│  ├─ instances\dsh_remote_api26\       # 实例（config.ini / *.qcow2 / Log / uiLayout）
│  └─ screenshots\                      # 可选：Get-HarmonyScreenshot.ps1 默认输出目录
└─ jdk\jdk-21.0.13.1+2\                # ← JAVA_HOME（Microsoft OpenJDK 21）
```

- 已保存的模拟器默认配置：`C:\Users\sun\AppData\Local\Huawei\Emulator26.0\.emu_config`
  ```text
  HarmonyOS_Software_Service_Agreement:agree
  HarmonyOS_SDK_Agreement:agree
  emuPath:D:\HarmonyOS\emulator\instances
  imagePath:D:\HarmonyOS\emulator\images
  ```
- 临时/验证工程：`C:\Users\sun\AppData\Local\Temp\harmony-env-scratch\`（hello 工程、日志、截图、下载缓存）。
  下载缓存 `downloads\commandline-tools-windows-x64-26.0.0.865.zip`（2.72 GB）可删。

---

## 4. 下载与安装（可复现）

### 4.1 Command Line Tools 26.0.0.865（Windows x64）

官方入口：<https://developer.huawei.com/consumer/cn/download/>（`命令行工具` → Windows → 26.0.0 Release）。
本机实际使用社区 GitCode 镜像（[yuanbaobaoo/ohos-tools v26.0](https://gitcode.com/yuanbaobaoo/ohos-tools/releases/tag/v26.0)，
URL 来源：[zcode-ohos `ohos-clt.ts`](https://gitcode.com/OpenHarmonyPCDeveloper/zcode-ohos/blob/main/packages/desktop/scripts/ohos-clt.ts)）：

```powershell
$base = 'https://gitcode.com/yuanbaobaoo/ohos-tools/releases/download/v26.0'
# 两个分卷（各约 1.36 GB，顺序合并）：
#   commandline-tools-windows-x64-26.0.0.865.zip.part1  (1,361,165,485 bytes)
#     sha256 3cf0d00bdafde304893be377a62b120abfca85804e2d1b3dc8d03a8400e63858
#   commandline-tools-windows-x64-26.0.0.865.zip.part2  (1,361,165,486 bytes)
#     sha256 c3193ef0519ccf41fcef2d5ff1805692988aa42e593348e58142e1bb2dfb560e
# 合并后 zip: 2,722,330,971 bytes
#     sha256 FEDD06DCCFD6134E93CA7727B6D202FCF47C3BC9C3A26A61AE7F2CCB97CF159A
```

> **GitCode WAF 注意**：本机 `curl` 对 release 资产 GET 返回 **HTTP 418**（HEAD 正常），
> 用 Node 24 的 `fetch()` 流式下载可正常 200（脚本 `...\harmony-env-scratch\download-clt.mjs`）。
> 若换网络/换机器，优先 `curl -L`；失败再改用 Node fetch。

合并 + 解压（zip 顶层目录就是 `command-line-tools\`）：

```powershell
cmd /c copy /b part1+part2 commandline-tools-windows-x64-26.0.0.865.zip
& 'C:\Program Files\7-Zip\7z.exe' x -y -o'D:\HarmonyOS' .\commandline-tools-windows-x64-26.0.0.865.zip
```

解压后核对 `D:\HarmonyOS\command-line-tools\version.txt`（见 §2.1）。

### 4.2 JDK 21（PackageHap 必需）

`hvigorw assembleHap` 的 `:entry:default@PackageHap` 调 `app_packing_tool.jar` 时固定
`spawn java`；**没有 Java 会以 `Error Code: 00308018 / spawn java ENOENT` 失败**。
CLT 不内置 JDK，故补装 Microsoft OpenJDK 21（zip，无需管理员）：

```powershell
# 实际下载（2026-12-17）：aka.ms → download.visualstudio.microsoft.com
# https://aka.ms/download-jdk/microsoft-jdk-21-windows-x64.zip  (202,060,375 bytes)
#   sha256 206E1FFF36E6651CF3317901F185B66E755B4A4CBAC916260B3595444DEB5452
# 解压到 D:\HarmonyOS\jdk\jdk-21.0.13.1+2
```

验证：`java -version` → `openjdk version "21.0.13.1" 2026-11-17 LTS`（Microsoft-16142612）。

### 4.3 API 26 模拟器镜像（免登录）

```powershell
$emu = 'D:\HarmonyOS\command-line-tools\emulator\Emulator.exe'
& $emu -license accept
& $emu -config -path 'D:\HarmonyOS\emulator\instances' -imageRoot 'D:\HarmonyOS\emulator\images'
& $emu -imageList -deviceType phone -downloaded true
& $emu -install -deviceType phone -osVersion 'HarmonyOS 7.0.0(26.0.0)' `
        -imageRoot 'D:\HarmonyOS\emulator\images' -force
```

- 镜像归档 **2,090,038,765 bytes**；本机 ~10 MB/s 约 4 分钟。
- 返回 JSON 中 `osVersion=HarmonyOS 7.0.0(26.0.0)`、`SoftWareVersion=7.0.0.107`、`releaseType=Release`、
  `deviceType=phone`、`downloaded=true`。
- **无需华为账号登录**，也无需修改地区。若换网络遇到
  `Currently, this capability is available only in the Chinese mainland.`：官方 FAQ 指认
  `%APPDATA%\Huawei\DevEcoStudio26.0\options\country.region.xml` 中写成
  `<countryregion name="CN"/>`（CLT 也可能读同目录；本机未改已可用，官方 FAQ 链接见文末）。
- 可选：`-imageList -deviceType phone` 看所有可下版本；`-screenProfileList -deviceType phone -details`
  看可选机型（本实例用默认模板 Pura X View；可 `-screenProfile` 或 `-screen "1280 2832 560 6.75"` 指定）。

---

## 5. 环境变量

| 变量 | 值 | 说明 |
|---|---|---|
| `DEVECO_SDK_HOME` | `D:\HarmonyOS\command-line-tools\sdk` | hvigor 找 SDK；不设则 `hvigorw.bat` 默认取 CLT 同级 `sdk`，但若 Machine 上的旧值仍存在会覆盖默认 → **必须设/覆盖** |
| `DEVECO_NODE_HOME` | `D:\HarmonyOS\command-line-tools\tool\node` | hvigorw / ohpm 使用内置 Node；不设时脚本自动取 `tool\node`（除非 PATH 中已有旧 node） |
| `JAVA_HOME` | `D:\HarmonyOS\jdk\jdk-21.0.13.1+2` | PackageHap 需有效 JAVA_HOME + PATH 上有 java |
| `DEVECO_CLI_CLT_PATH` | `D:\HarmonyOS\command-line-tools` | 供 `devecocli` 等生态 CLI 定位 CLT（方便可选工具） |
| `HARMONY_CLT_ROOT` / `HARMONY_JAVA_HOME` / `HARMONY_EMULATOR_HOME` | 同上 / JDK / `D:\HarmonyOS\emulator` | 本仓库脚本自用，可用参数覆盖 |
| `HARMONY_EMULATOR_INSTANCE` / `HARMONY_EMULATOR_OS_VERSION` | `dsh_remote_api26` / `HarmonyOS 7.0.0(26.0.0)` | 脚本默认实例/镜像版本 |
| `PATH`（前置） | `...\command-line-tools\bin`、`...\emulator`、`...\sdk\default\openharmony\toolchains`、`...\tool\node`、`<JDK>\bin` | hvigorw / ohpm / Emulator(bat) / hdc / node / java |

### 5.1 `scripts/env/activate.ps1`

```powershell
. .\scripts\env\activate.ps1               # 仅当前会话
. .\scripts\env\activate.ps1 -Persistent    # 同时写 User 级环境（幂等）
```

- **只改当前进程**，不碰 Machine 级变量；`-Persistent` 写 `HKCU\Environment`：
  标量变量走 `[Environment]::SetEnvironmentVariable(..., 'User')`，PATH 用注册表原始值
  更新（保留 `%LOCALAPPDATA%` 等 `REG_EXPAND_SZ` 原样，不展开、不重复），
  仅当值变化才写（重复运行约 0.2 秒；首次写会广播 `WM_SETTINGCHANGE`，可能耗时 1 分钟左右）。
- **本机已执行过 `-Persistent`**：User 级 `DEVECO_SDK_HOME` / `JAVA_HOME` 等已写入，PATH 前 5 项已追加。
  Machine 级旧值仍存在，但 Windows 同名变量 User 优先。仍建议每会话 dot-source 一次，最稳。
- **注意**：已运行的进程（含 DSH 各 agent 的宿主进程）不会自动获得新环境；每次 pwsh 工具调用
  先 `. activate.ps1`，或直接用 `pwsh -NoProfile -File scripts\env\...ps1` 封装脚本（内部已激活）。
- 校准覆盖：`-CltRoot`、`-JavaHome`、`-EmulatorHome`；或先设 `HARMONY_CLT_ROOT` 等。

### 5.2 其他脚本（均在 `scripts/env/`）

| 脚本 | 用途 | 关键参数 |
|---|---|---|
| `Test-HarmonyEnv.ps1` | 健康检查：env、6 个工具版本、version.txt、hdc targets、实例状态 | `-CltRoot -JavaHome` |
| `Invoke-HarmonyBuild.ps1` | `ohpm install --all` + `hvigorw assembleHap`，列出 HAP | `-ProjectDir`（必填）`-Product default` `-BuildMode debug` `-Unsigned` `-SkipOhpm` |
| `Start-HarmonyEmulator.ps1` | 幂等：许可 → config → 镜像（缺则下）→ 实例（无则建）→ 启动 → 等 hdc；打印 target/机型/截图命令 | `-Name -OsVersion -DeviceType -Recreate -SkipImageDownload -TimeoutSeconds 240 -NoWait` |
| `Stop-HarmonyEmulator.ps1` | `Emulator -stop` 并等 isRunning=false / hdc target 消失 | `-Name -TimeoutSeconds 90` |
| `Get-HarmonyScreenshot.ps1` | 调 `Emulator -instance ... -screenshot`，等新 PNG 非空，返回绝对路径 | `-Instance -OutDir -TimeoutSeconds 30` |

> 交接时模拟器正被主 App 的 E2E 占用；`Stop-HarmonyEmulator.ps1` 与"停止后冷启动"**未实际执行**
> （避免打断 E2E）；`Emulator -stop` 参数来自 `Emulator -help`（证据：`evidence/emulator-help.txt`）。
> `Start-HarmonyEmulator.ps1` 的"已运行"路径、`Stop-HarmonyEmulator.ps1` 的"实例不存在"无操作路径已实测；
> 首次冷启动（`Start-Process` 方式）已实测：17:48:40 启动 → 17:49:29 hdc 出现 target。
> E2E 结束后可执行 `Stop-HarmonyEmulator.ps1` → `Start-HarmonyEmulator.ps1` 做一次停机/重启复核。

---

## 6. 最小工程构建验证（ArkTS / Stage / API 26）

验证工程：`C:\Users\sun\AppData\Local\Temp\harmony-env-scratch\hello`（**不在仓库内**；约 20 个文本文件 + 图标）。
结构：

```text
hello\
├─ AppScope\app.json5                      # bundleName=com.example.harmonyhello, versionCode=1000000
├─ AppScope\resources\base\{element,media}\
├─ build-profile.json5                     # 见下：compatibleSdkVersion/targetSdkVersion = "26.0.0"
├─ hvigorfile.ts  (appTasks)
├─ oh-package.json5   (modelVersion 5.0.0)
├─ hvigor\hvigor-config.json5 (modelVersion 5.0.0)
└─ entry\
   ├─ build-profile.json5  (apiType stageMode, targets default)
   ├─ hvigorfile.ts (hapTasks)
   ├─ oh-package.json5
   └─ src\main\
      ├─ module.json5                     # deviceTypes: ["phone"], EntryAbility, pages $profile:main_pages
      ├─ ets\entryability\EntryAbility.ets # UIAbility + windowStage.loadContent('pages/Index')
      ├─ ets\pages\Index.ets               # @Entry @Component：文本 + Button('Tap me')
      └─ resources\base\{element,media,profile}\
```

**`build-profile.json5` 关键配置（API 26 必须 SemVer，不能写 `26.0.0(26)`）**：

```json5
{
  "app": {
    "products": [{
      "name": "default",
      "compatibleSdkVersion": "26.0.0",
      "targetSdkVersion": "26.0.0",
      "runtimeOS": "HarmonyOS",
      "buildOption": {}
    }],
    "buildModeSet": [{ "name": "debug" }, { "name": "release" }]
  },
  "modules": [{
    "name": "entry", "srcPath": "./entry",
    "targets": [{ "name": "default", "applyToProducts": ["default"] }]
  }]
}
```

- 不写 `compileSdkVersion` → 用内置 SDK 26.0.0.105（若写也要 `"26.0.0"`）。
- API 26 起版本号格式从 `6.1.1(24)` 改为 SemVer：`compatibleSdkVersion` / `targetSdkVersion` = `"26.0.0"`。
  社区/博客验证 `"26.0.0(26)"` 会报 `api version parameter is illegal`。
- 最小 `module.json5`：`module.type=entry`、`deviceTypes=["phone"]`、`abilities[0].srcEntry`、
  `startWindowIcon`/`startWindowBackground`（用 `$media:app_icon`、`$color:start_window_background`）、
  `pages: "$profile:main_pages"`（`{"src":["pages/Index"]}`）。

### 6.1 实际命令与结果

```powershell
. .\scripts\env\activate.ps1
Set-Location C:\Users\sun\AppData\Local\Temp\harmony-env-scratch\hello
ohpm install --all
# install completed in 0s 33ms  （无三方依赖，未生成 oh_modules 属正常）
hvigorw assembleHap --mode module -p product=default -p buildMode=debug `
    -p properties.enableSignTask=false --no-daemon
# ...
# hvigor WARN: No signingConfig found for product default
# hvigor Finished :entry:default@PackageHap... after 346 ms
# hvigor Finished :entry:default@SignHap... after 1 ms
# hvigor BUILD SUCCESSFUL in 2 s 195 ms
# 33 tasks in total: 16 executed, 17 up-to-date
```

产物：`C:\Users\sun\AppData\Local\Temp\harmony-env-scratch\hello\entry\build\default\outputs\default\entry-default-unsigned.hap`
（**64,025 bytes**）。完整记录见
[`evidence/build-and-run-hello.txt`](../scripts/env/evidence/build-and-run-hello.txt)、
[`evidence/build-success.txt`](../scripts/env/evidence/build-success.txt)。

### 6.2 构建踩过的坑

1. **`spawn java ENOENT`（Error Code 00308018，Failed :entry:default@PackageHap）**
   → 没装 JDK / `JAVA_HOME` 或 PATH 无效。装 JDK 21 并 `activate.ps1` 后通过。
   Build 日志 `.hvigor\outputs\build-logs\build.log` 中可见 `Use tool [...\toolchains\lib\app_packing_tool.jar]`。
2. **首次 hvigor 会自举 pnpm**：日志出现 `Installing pnpm@10.28.2...` → `Pnpm install success.`。
   它用系统 npm 装到 `C:\Users\sun\.hvigor\wrapper\tools\10.28.2`（约 20–60 秒；之后缓存命中）。
   若 `registry.npmjs.org` 慢，可在本会话设 `npm_config_registry=https://registry.npmmirror.com` 重试
   （本机直接成功，未需要更换）。
3. **旧 Machine 的 `DEVECO_SDK_HOME/JAVA_HOME` 指向不存在目录** → 不 `activate` 就可能读到旧路径。
4. API 26 版本字符串用 SemVer（见上）。
5. 带 `-p properties.enableSignTask=false` 时 `SignHap` 跳过、输出 `entry-default-unsigned.hap`；
   不加该参数但无 `signingConfig` 也会 WARN 后产出 unsigned（本机 hello 两种均成功）。
6. `hvigorw` 的 `--no-daemon` 对 CI/一次性命令更干净；本仓库脚本都带。

---

## 7. 模拟器（API 26）

### 7.1 已创建实例（`Emulator -list -details`）

```json
{
  "name": "dsh_remote_api26",
  "deviceType": "phone",
  "productModel": "Pura X View",
  "deviceModel": "PHEMU-FD00",
  "os.osVersion": "HarmonyOS 7.0.0(26.0.0)",
  "os.apiVersion": "26.0.0",
  "os.softwareVersion": "7.0.0.107",
  "hw.cpu.arch": "x86_64", "hw.cpu.ncore": "4",
  "hw.ramSize": "4096", "hw.dataPartitionSize": "6144",
  "hw.lcd.single.width": "1320", "hw.lcd.single.height": "2232",
  "hw.lcd.density": "480", "hw.lcd.single.diagonalSize": "6.39",
  "imageRoot": "D:\\HarmonyOS\\emulator\\images",
  "instancePath": "D:/HarmonyOS/emulator/instances/dsh_remote_api26",
  "isRunning": "true"
}
```

完整输出：[`evidence/emulator-list-details.json`](../scripts/env/evidence/emulator-list-details.json)。

### 7.2 命令速查

```powershell
# 先激活（若未做）： . .\scripts\env\activate.ps1

Emulator -version                                   # HarmonyOS Emulator :26.0.0.402
Emulator -help                                      # 全部命令（存于 evidence/emulator-help.txt）
Emulator -license accept                            # 首次许可（已接受，.emu_config 记录 agree）
Emulator -config -path D:\HarmonyOS\emulator\instances -imageRoot D:\HarmonyOS\emulator\images

Emulator -imageList -deviceType phone               # 可下镜像（含 "HarmonyOS 7.0.0(26.0.0)"）
Emulator -imageList -deviceType phone -downloaded true
Emulator -install  -deviceType phone -osVersion "HarmonyOS 7.0.0(26.0.0)" -imageRoot D:\HarmonyOS\emulator\images -force
Emulator -create dsh_remote_api26 -deviceType phone -osVersion "HarmonyOS 7.0.0(26.0.0)" `
         -instancePath D:\HarmonyOS\emulator\instances -imageRoot D:\HarmonyOS\emulator\images
Emulator -list -details                             # 实例 JSON（isRunning / 屏幕 / 路径）
Emulator -screenProfileList -deviceType phone -details

# 启动（会一直占用前台终端）：
Emulator -start dsh_remote_api26 -instancePath D:\HarmonyOS\emulator\instances -imageRoot D:\HarmonyOS\emulator\images
# 后台/脚本方式（已验证）：
Start-Process 'D:\HarmonyOS\command-line-tools\emulator\Emulator.exe' -ArgumentList '-start','dsh_remote_api26'

# 等待就绪（首次约 40–90 秒）：
hdc list targets                                    # -> 127.0.0.1:5555
Emulator -list -details | Select-String isRunning   # -> "isRunning": "true"

Emulator -stop dsh_remote_api26                     # 停止（见 §5.2 说明）
```

- 默认 hdc 端口 5555；被占用则 5557、5559…（`-hdcport` 可指定，10000~16555；`-start` 也支持 `-bootMode coldboot/reset/snapshot`、`-noWindow`）。
- 本机实际：`Start-Process ... -start dsh_remote_api26` @17:48:40 → `hdc list targets` 首次出现 `127.0.0.1:5555` @17:49:29（约 49 秒）。
- **镜像下载无需登录**；许可证只需接受一次（已接受）。
- 不要用旧 `Emulator\deployed` 路径；新路径由 `-config`/`.emu_config` 决定。

### 7.3 场景化自动化（26.0.0 起，已实测部分）

```powershell
# 1) 取 UI 控件树（自动写 <instancePath>\uiLayout\analysis.md，含 widget id）
Emulator -instance dsh_remote_api26 -uiLayout -i
#    -> Text Hello HarmonyOS 7 [id:4] ... Button Tap me [id:6] [top: 1205, left: 533, width: 255, height: 120]

# 2) 点击 widget / 坐标；填文本；滑动
Emulator -instance dsh_remote_api26 -click 6
Emulator -instance dsh_remote_api26 -click "660 1265"
Emulator -instance dsh_remote_api26 -fill "<widgetId> <text>"
Emulator -instance dsh_remote_api26 -slide "<widgetId> up|down|left|right"
Emulator -instance dsh_remote_api26 -slide "100 200 300 400"

# 3) 截图（-screenshotPath 是目录；返回后约 2–3 秒才写完，可能短暂 0 字节）
Emulator -instance dsh_remote_api26 -screenshot -screenshotPath "C:\...\screenshots"

# 4) 其他：rotation left/right、power、volume up/down、shake、battery 50、gps -city Beijing、sensor -light 20.3
```

- 已实测：`-click 6` → `Click performed successfully`；随后 `-uiLayout` 显示 `Text Button tapped! [id:4]`；
  截图 `Screenshot_2026-12-17T174958.png`（点击前，113,904 B）与 `Screenshot_2026-12-17T175011.png`
  （点击后，110,115 B）均 1320×2232 PNG。见 [`evidence/api26-hello.png`](../scripts/env/evidence/api26-hello.png)、
  [`evidence/api26-hello-tapped.png`](../scripts/env/evidence/api26-hello-tapped.png)、
  [`evidence/ui-layout-after-click.md`](../scripts/env/evidence/ui-layout-after-click.md)。
- 其它可用命令见 [`evidence/emulator-help.txt`](../scripts/env/evidence/emulator-help.txt)（含 `-uiLayout -i/-a`、`-battery*`、`-gps`、`-sensor`、`-foldedState` 等）。
- 说明：`-uiLayout` 需要 ARKUI 可访问性树；WebView/Flutter 等自绘内容可能不完整，可退回坐标 `-click "x y"`。

---

## 8. 安装、启动、截图（hdc）

```powershell
$hdc = 'D:\HarmonyOS\command-line-tools\sdk\default\openharmony\toolchains\hdc.exe'
$t   = '127.0.0.1:5555'

hdc list targets                          # 127.0.0.1:5555
hdc -t $t shell param get const.ohos.apiversion          # 26
hdc -t $t shell param get const.ohos.fullname            # OpenHarmony-7.0.0.105
hdc -t $t shell param get const.product.software.version # emulator 7.0.0.107(SP8DEVC00E999R4P11)
hdc -t $t shell bm get --udid

# 安装 unsigned HAP（-r 覆盖安装）
hdc -t $t install -r C:\Users\sun\AppData\Local\Temp\harmony-env-scratch\hello\entry\build\default\outputs\default\entry-default-unsigned.hap
#   [Info]App install path:... msg:install bundle successfully.

# 启动 Ability（EntryAbility 是 module.json5 里 abilities[0].name）
hdc -t $t shell aa start -a EntryAbility -b com.example.harmonyhello
#   start ability successfully.

# 查询安装/运行状态
hdc -t $t shell bm dump -n com.example.harmonyhello | Select-String 'versionName|apiTargetVersion|compileSdkVersion|debug'
#   compileSdkVersion: "26.0.0.105"; apiCompatibleVersion/apiTargetVersion: 260000026; debug: true
hdc -t $t shell "ps -ef | grep -i harmonyhello | grep -v grep"
hdc -t $t shell aa dump -a
#   Mission ... [#com.example.harmonyhello:entry:EntryAbility] ...

# 卸载
hdc -t $t uninstall com.example.harmonyhello

# 备选截图：设备端 snapshot_display + file recv（本次用 Emulator 场景截图已够）
hdc -t $t shell snapshot_display -f /data/local/tmp/screen.jpeg
hdc -t $t file recv /data/local/tmp/screen.jpeg C:\Users\sun\AppData\Local\Temp\harmony-env-scratch\screenshots\hdc-screen.jpeg
```

已记录的关键字段（hello）：`bundleName=com.example.harmonyhello`、`versionCode=1000000`、
`compileSdkVersion=26.0.0.105`、`apiCompatibleVersion=apiTargetVersion=260000026`、
`debug=true`、`appProvisionType=debug`。证据：
[`evidence/installed-app-hello.txt`](../scripts/env/evidence/installed-app-hello.txt)、
[`evidence/device-props.txt`](../scripts/env/evidence/device-props.txt)。

> 主工程 `app/` 的 bundleName/Ability 以它自己的 `module.json5` 为准；
> 本环境脚本不依赖 hello 的包名。主 App 的安装/启动/E2E 由 lead 负责。

---

## 9. 签名：现状、注意事项、下一步

### 9.1 已验证：模拟器不需要签名

- 本机 `hvigorw ... -p properties.enableSignTask=false` 产出 **unsigned HAP**（`entry-default-unsigned.hap`），
  `hdc install -r` 返回 **`install bundle successfully.`**，`aa start` 成功，界面正常显示。
- 因此 **本地模拟器调试/测试无需华为账号、无需 `.p12/.cer/.p7b`**；构建时
  `hvigor WARN: No signingConfig found for product default` 可忽略。
- 已安装包 `bm dump` 显示 `appProvisionType=debug`（模拟器侧对未签名 debug 包的处理），非真机可用的正式签名。
- 未创建任何证书/密钥/Profile；本机没有可复用的签名材料。

### 9.2 如要签名（真机/发布；本次未验证）

- 签名材料（AGC 申请，或 DevEco Studio 自动签名 / `devecocli signature generate` 生成）：
  - `*.p12` 密钥库 + 密码（storePassword / keyPassword）
  - `*.cer` 调试/发布证书
  - `*.p7b` Profile（绑定 bundleName；调试 Profile 还绑定设备 UDID；有效期）
  - `keyAlias`、`signAlg`（通常 `SHA256withECDSA`）
- 在工程根 `build-profile.json5` 的 `app.signingConfigs[]` 配置：

  ```json5
  "signingConfigs": [{
    "name": "default",
    "type": "HarmonyOS",
    "material": {
      "certpath": "C:\\keys\\debug.cer",
      "profile": "C:\\keys\\debug.p7b",
      "storeFile": "C:\\keys\\debug.p12",
      "keyAlias": "debugKey",
      "keyPassword": "******",
      "storePassword": "******",
      "signAlg": "SHA256withECDSA"
    }
  }]
  ```
  并给 `app.products[].signingConfig` 设为 `"default"`；然后正常 `hvigorw assembleHap`（不加 `enableSignTask=false`）。
- 工具：`...\sdk\default\openharmony\toolchains\lib\hap-sign-tool.jar`（12.66 MB，`java -jar` 手工签包），
  `...\lib\binary-sign-tool.jar`；hvigor 的 `SignHap` 任务会调用它们。
- **自动签名/申请 Profile 需要华为开发者账号登录**（DevEco Studio: Signing Configs → Automatically generate
  signature；或 `npm i -g @deveco/deveco-cli` → `devecocli auth login` → `devecocli signature generate`）。
  这是本会话无法跨越的登录/实名环节；真机还需要把设备 UDID 加入 Profile。
- 只给 emulator 测试可继续 unsigned；真机/应用市场发布必须走签名 + AGC。

---

## 10. 故障排查

| 现象 | 原因 / 处理 |
|---|---|
| `Failed :entry:default@PackageHap` / `spawn java ENOENT`（00308018） | 未装 JDK 或 `JAVA_HOME`/PATH 无效 → 用 `activate.ps1`（JDK 在 `D:\HarmonyOS\jdk\jdk-21.0.13.1+2`） |
| 构建报 SDK 不兼容 / 读不到 SDK | 旧 Machine `DEVECO_SDK_HOME` 生效 → `. activate.ps1`（先设 `$env:DEVECO_SDK_HOME` 到 `...\sdk`） |
| `api version parameter is illegal` / compileSdkVersion incompatible | API 26 用 SemVer：`"26.0.0"`，不是 `"26.0.0(26)"`、不是 `"6.1.1(24)"`；可删 `compileSdkVersion` 用内置 |
| 首次 `hvigorw` 卡在 `Installing pnpm@10.28.2...` | hvigor 自举 pnpm（npmjs 网络慢）→ 等待或更换 npm registry；成功后缓存于 `C:\Users\sun\.hvigor\wrapper\tools\10.28.2` |
| `hdc list targets` 显示 `[Empty]` | 模拟器尚未就绪（冷启动 40–90s）或未启动 → `Start-HarmonyEmulator.ps1`；`Emulator -list -details` 看 isRunning；看 `instances\<name>\Log\Emulator.log` |
| 启动模拟器时报 Hyper-V/虚拟化 | 本机满足（HypervisorPresent=True，虚拟化固件开启）；如换机需开启 Windows 虚拟机监控程序平台/Hyper-V |
| 镜像下载报“仅中国大陆可用” | 见 §4.3，改 `country.region.xml` 的 `<countryregion name="CN"/>`；本机未改即成功 |
| `curl` 下载 GitCode 返回 418 / 3224 字节 HTML | GitCode WAF 拦 curl → 用 Node `fetch`（`download-clt.mjs`）或浏览器；HEAD 可用不代表 GET 可用 |
| 截图文件 0 字节 / 没出现 | `-screenshot` 异步写盘（2–3 秒）；等一会或用 `Get-HarmonyScreenshot.ps1`；`-screenshotPath` 必须是**目录** |
| `Emulator -start` 后终端一直不返回 | 正常，它前台运行并占用终端；后台用 `Start-Process` 或 `Start-HarmonyEmulator.ps1` |
| 旧 emulator / 旧 SDK 混淆 | 只有 `D:\HarmonyOS\command-line-tools` + `D:\HarmonyOS\emulator` 是 API 26 有效环境；`deployed\versionInfo.txt=5.1.1.830` 是旧残留 |
| User 级环境改了但当前 shell 没变 | 已运行进程需 dot-source `activate.ps1`；新终端才会从注册表读 User 环境 |

---

## 11. 证据索引（`scripts/env/evidence/`）

| 文件 | 内容 |
|---|---|
| `api26-hello.png` | hello 运行于 API 26 模拟器的实拍（1320×2232） |
| `api26-hello-tapped.png` | `-click 6` 后文案变为 “Button tapped!” 的实拍 |
| `ui-layout-after-click.md` | `Emulator -uiLayout -i` 输出（widget id/坐标） |
| `build-and-run-hello.txt` | 构建、安装、启动、点击、截图全过程命令与关键输出 |
| `build-success.txt` | `hvigorw assembleHap` 末尾 12 行 |
| `tool-versions.txt` | OS/CPU、全部工具版本、镜像/实例/UDID、sha256 |
| `hdc-list-targets.txt` | `127.0.0.1:5555` |
| `emulator-list-details.json` / `emulator-list.txt` | 实例完整 JSON |
| `device-props.txt` | API/版本/UDID 等设备参数 |
| `installed-app-hello.txt` | hello 的 `bm dump` 关键字段 |
| `emulator-help.txt` | `Emulator -help` 全文（14 KB） |
| `emulator-image-list-phone.txt` | 可下载 phone 镜像列表（含 API 26） |
| `emulator-screen-profiles-phone.txt` | phone 可选屏幕模板 |

原始日志/工程（临时，不在仓库）：`C:\Users\sun\AppData\Local\Temp\harmony-env-scratch\`
（`hello\`、`hello-build*.log`、`image-install.log`、`screenshots\`、`download-clt.mjs`、`emulator-help.txt`）。

---

## 12. 未解决 / 风险

1. **DevEco Studio 26.0.0 全量 IDE 未安装**：官网下载需要华为账号登录（本会话无账号/无法扫码）。
   CLT 26.0.0.865 + Emulator 26.0.0.402 已满足构建/模拟器/自动化；IDE 图形界面、IDE 自动签名、
   Device Manager GUI 暂缺。需要时：用户登录官网下载 `devecostudio-windows-26.0.0.865`（约 3.1 GB）后安装即可。
2. **CLT 来源是社区 GitCode 镜像**（官方原包，分卷 sha256 核对；非 Huawei 官方域名直下）。
   若企业合规要求官方域名，需登录官网下载中心重新取包；解包目录/版本一致。
3. **签名链路未验证**：没有华为账号/证书/Profile；真机签名与发布未做（§9）。模拟器 unsigned 已足够当前目标。
4. **Stop / 冷重启脚本**：`Emulator -stop` 依据官方 `-help` 与文档编写，交接时 E2E 占用模拟器，
   未实际执行停机/重启；如需可等 E2E 结束后跑 `Stop-HarmonyEmulator.ps1` → `Start-HarmonyEmulator.ps1` 复核。
5. **镜像下载/许可依赖华为服务可达性**；若网络变化需重下时参考 §4.3，区域限制见 §10。
6. **模拟器性能**：软件渲染/首次启动较慢；主 App 为 WebView/Electron 类重应用时，UI 自动化 `-uiLayout`
   可能只覆盖原生控件层，坐标点击/`hdc shell uitest` 可作为后备。
7. `-Persistent` 首次广播较慢（实测 > 60 秒才返回）；当前已持久化，重复运行 0.2 秒。若在其他机器运行，
   可只 dot-source（不 `-Persistent`）避免等待。
8. **临时目录清理**：`harmony-env-scratch\downloads`（约 5.4 GB：两分卷 + 合并 zip）可删；hello 工程与
   截图按需保留；`D:\HarmonyOS` 占用约 15–20 GB（CLT 8 GB + 镜像 ~6.3 GB + 实例 ~1.5 GB + JDK 0.34 GB）。

---

### 参考（2026-12 核对）

- DevEco Studio 26.0.0 Release 发布信息 / 26.0.0.865 Patch：<https://developer.huawei.com/consumer/cn/doc/doccenter-release-notes/overview-2600>、<https://developer.huawei.com.cn/consumer/cn/forum/topic/0201223554149712811>
- 通过命令行使用模拟器（命令/参数/截屏/场景化）：<https://developer.huawei.com/consumer/cn/doc/HarmonyOS-Guides/ide-emulator-command-line>
- 模拟器工具（Emulator，CLT 集成）：<https://device.harmonyos.com/cn/docs/apiref/harmonyos-guides/ide-commandline-emulator>
- 离线部署模拟器 / 镜像目录结构：<https://developer.huawei.com/consumer/cn/doc/HarmonyOS-Guides/ide-emulator-no-network>
- 地区限制/`country.region.xml` FAQ：<https://developer.huawei.com/consumer/cn/doc/harmonyOS-faqs/faqs-development-environment-48>
- 获取 Command Line Tools：<https://developer.huawei.com/consumer/cn/doc/HarmonyOS-Guides/ide-commandline-get>
- API 26 SemVer 适配（三个 SDK 版本字段）：<https://developer.huawei.com/consumer/cn/blog/topic/03229256051709189>
- qt.io：HarmonyOS Emulator on Linux（`-imageList`/`-install`/`-create`/`--start` 用法、unsigned HAP）：<https://wiki.qt.io/HarmonyOS_Emulator_on_Linux>
- zcode-ohos（CLT 镜像 URL/sha256 与 Windows CLT 实测）：<https://gitcode.com/OpenHarmonyPCDeveloper/zcode-ohos/blob/main/specs/ohos-port/impl/impl-01-%E6%9E%84%E5%BB%BA%E4%B8%8E%E6%89%93%E5%8C%85.md>
- GitCode ohos-tools Release v26.0：<https://gitcode.com/yuanbaobaoo/ohos-tools/releases/tag/v26.0>
- 本机生成的 `Emulator -help`、镜像/屏幕列表：见 §11。
