# P0-01 环境事实（自动采集）

- 采集时间：2026-12-17T21:40:24.5911298+08:00
- 仓库 HEAD：1207010252804ca2d85f6920f18da18642d26b0a（feat: DSH Remote 0.1.0 — HarmonyOS 7 native client for official DSH remote pairing）
- Node：系统 `node -v` v24.15.0（§2 基线）；`activate.ps1` 后 PATH 为 CLT Node v24.14.1（均 ≥24）

## 目标 DSH
- 安装路径：`C:\Users\sun\AppData\Local\Programs\DeepSeek Harness`
- app.asar package：`@deepseek-ai/dsh-desktop 0.3.0-rc.3`（Electron as Node 读取 app.asar/package.json）
- 隔离测试 profile bundles：`@deepseek-ai/dsh-base`、`@deepseek-ai/dsh-web-app`（新 DSH_HOME，无用户插件）

## 构建工具链
- Command Line Tools 26.0.0.865；HarmonyOS SDK 26.0.0.105 / API 26；hvigor 6.26.9；ohpm 26.0.0.630；hdc 3.2.0f；Emulator 26.0.0.402；JDK 21.0.13.1

## 设备
- 模拟器实例 `dsh_remote_api26`，PHEMU-FD00，HarmonyOS 7.0.0(26.0.0)，1320×2232 @480dpi（约 440×744 vp），4 核/4GB
- hdc targets: 127.0.0.1:5555
- const.product.software.version: emulator 7.0.0.107(SP8DEVC00E999R4P11)
- 已安装包：com.asmh1989.dshremote
- HAP：entry-default-unsigned.hap 1474934 bytes
- 设备截图：[device/Screenshot_2026-12-17T214003.png](device/Screenshot_2026-12-17T214003.png)（旧版首页/连接页基线）

