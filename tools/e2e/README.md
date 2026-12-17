# tools/e2e — HarmonyOS 模拟器 E2E 辅助脚本

用于在隔离环境中启动官方 `dsh web`、通过**官方 owner RPC** 查看/批准/拒绝配对申请，以及停止该隔离实例。配合 `docs/e2e-verification.md` 中的模拟器操作命令与 `scripts/env/*.ps1` 使用。

这些是 **Windows + 本机 DeepSeek Harness 0.3.0-rc.3 安装** 辅助工具；不参与构建 App，也不修改官方 DSH。

## 文件

| 文件 | 用途 |
| --- | --- |
| `start-dsh-web.mjs` | 以独立临时 `DSH_HOME` 启动 `dsh web`；默认 `2.0.1.3:3082`，runtime `%TEMP%\dsh-remote-e2e`；端口忙时拒绝启动且不覆盖已有 `owner-url.txt` |
| `owner-rpc.mjs` | 用启动 token URL 换 owner Cookie（仅内存），调用 `remoteConnection/pairingRequests` 与 `decidePairing`：`list` / `allow` / `deny` |
| `stop-dsh-web.mjs` | 读取 runtime 的 `server.pid`，校验其命令行确属 `dsh-desktop-host` 后再停止 |

## 用法

```powershell
# 1) 启动隔离官方实例（默认 2.0.1.3:3082）
node tools/e2e/start-dsh-web.mjs
# 输出：{"launcherPid":...,"host":"2.0.1.3","port":"3082","runtime":"..."}
# 成功后 runtime\owner-url.txt 为该实例的一次性 owner 入口（bearer secret，勿分享/勿提交）

# 2) 列出待批准申请（含 code、authority、sourceIp、id、expiresInMs）
node tools/e2e/owner-rpc.mjs list

# 3) 在手机界面核对同一 8 位码后批准/拒绝
node tools/e2e/owner-rpc.mjs allow --code "ABCD1234"
node tools/e2e/owner-rpc.mjs deny  --code "ABCD1234"

# 4) 停止该隔离实例（只杀本轮 start 脚本记录的 DSH 进程）
node tools/e2e/stop-dsh-web.mjs
```

其他 runtime / 端口：

```powershell
node tools/e2e/start-dsh-web.mjs --host 2.0.1.3 --port 3082 --runtime "$env:TEMP\dsh-remote-e2e-401"
node tools/e2e/owner-rpc.mjs allow --code "ABCD1234" --owner-url-file "$env:TEMP\dsh-remote-e2e-401\owner-url.txt"
node tools/e2e/stop-dsh-web.mjs --runtime "$env:TEMP\dsh-remote-e2e-401"
```

`owner-rpc.mjs` 的子命令在最前，`--owner-url-file` 可放在子命令后；不带时默认读取 `%TEMP%\dsh-remote-e2e\owner-url.txt`。

## 说明

- `start-dsh-web.mjs` 中的 DSH 安装路径默认为 `C:\Users\sun\AppData\Local\Programs\DeepSeek Harness`；其他机器请修改脚本顶部的 `install` 路径，或改用 `tools/probe/serve.mjs`（同样零依赖）。
- 官方实例使用隔离的 `DSH_HOME`（runtime 下的 `home/`），不读取真实用户 DSH 数据；诊断日志留在 runtime 下，含启动 token 的 stdout 也只写在该 runtime，**不要提交 `%TEMP%`**。
- `owner-rpc.mjs` 不打印 token / Cookie；它调用的是 DSH Web 设置页"远程连接"所用的同一个官方 owner RPC。批准动作仍等价于 owner 在设置页点击「批准」。真实浏览器页面流程另见 `tools/probe/browser-smoke.mjs`。
- 若端口已被占用，`start-dsh-web.mjs` 会安全拒绝（不会截断已有 `owner-url.txt`）。已有实例请用它的 owner URL 或 `stop-dsh-web.mjs` 停止。
- `stop-dsh-web.mjs` 仅做精确 PID 校验后发送终止；不会批量杀其他 DSH/模拟器进程。
