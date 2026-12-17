# P0-03 / P0-05 平台侦察证据包（spike）

任务 `task-4`（owner: platform-spike）。主交付文档：[`docs/native-platform-spike.md`](../../../../docs/native-platform-spike.md)。

## 先看什么

| 顺序 | 文件 | 用途 |
|---|---|---|
| 1 | [`docs/native-platform-spike.md`](../../../../docs/native-platform-spike.md) | **主交付**：API 26 的 HTTP / WebSocket / ASSET / WebCookieManager 事实、可抄骨架、设计草案、风险、设备验证矩阵、§7.3 已回填的实测结果 |
| 2 | [`device-verification-matrix.md`](device-verification-matrix.md) | **已回填版**设备验证清单：PASS 项 + 证据路径 + 仍待测项（按优先级） |
| 3 | [`openharmony-source-findings.md`](openharmony-source-findings.md) | 源码旁证：自动 Pong、Origin、permessage-deflate、Set-Cookie 形态、错误对象 |
| 4 | [`docs-sources.md`](docs-sources.md) | 官方指南 URL/引文、华为问答、commit 快照、SDK 文件 SHA-256 |
| 5 | [`sdk-excerpts.md`](sdk-excerpts.md) / [`sdk-facts.json`](sdk-facts.json) | 110 条 SDK 声明的逐行原文与机器可读事实（带行号/SHA-256） |
| 6 | [`sdk-sha256.txt`](sdk-sha256.txt) | 本机 SDK d.ts 哈希（可证对的是 26.0.0.105） |

## 30 秒结论（修订 1.1，含 2026-12-17 21:50–21:53 模拟器实测）

- **HTTP**：每请求 `createHttp()` + `finally destroy()`；`HEAD /` 带显式 `Cookie` + `Origin` + `Referer` + `Sec-Fetch-Site: same-origin` → **设备实测 200**；`session/list` → **200 · 0 个会话**（`ui-13-native-ready.txt`）。
- **Cookie**：原生 `http`/`webSocket` **不共享** ArkWeb jar；`Cookie` 必须显式放 `options.header`（HTTP 声明 :1322/:1384/:1450；已实测被接受）。`response.cookies` 是 curl cookie-list，原始 `Set-Cookie` 在 `header['set-cookie']`（string[]，源码旁证；待打印确认）。
- **重定向**：`maxRedirects: 0`（API 23+）；遇 3xx **不跟随**，实测行为待补（H-D）。
- **ASSET**：**设备实测** 配对批准立即 `save`（`persisted=true`）→ 杀进程 → 冷启动 `load` 成功 → 原生 HEAD 200；alias=`dsh.remote.v1|`+hash(origin) 固定 16 hex；完整 origin 存 `DATA_LABEL_NORMAL_LOCAL_1` 精确比对；`SECRET`=cookie value（≤1024B）；`ACCESSIBILITY=DEVICE_FIRST_UNLOCKED`；`CONFLICT_RESOLUTION=OVERWRITE`；`query` 无记录抛 24000002。
- **403**：**设备实测** 故障注入（不带 Cookie + cross-site）→ `HTTP 403` → `phase forbidden`，不自动重试/不循环（`ui-15-fault403.txt`）。「403 后原凭据仍在」还差一次「恢复校验」dump（待补证）。
- **WebSocket（P0-05，全部待实测）**：
  - **必须 `supportOriginPort: true`**（API 26，`ws.d.ts:178-185`）；默认 false 时自动 `Origin` 不带自定义端口 → DSH 403。**勿手写 Origin**（lws 已自动生成，会重复）。
  - `options.header.Cookie` 发送与接受、自动 Pong（DSH 2s Ping）、`Sec-WebSocket-Extensions`、消息完整性、101 后首条业务帧 → **都还没在设备上验证**，见矩阵 W-A…W-J。
  - SDK 面：`send` 上限 5,242,864 B；文本→string、二进制→ArrayBuffer（mux 只接受文本）；`pingInterval`/`pongTimeout` 默认 30s/30s，建议 `5`/`3`（单位秒，待实测）。
  - 源码旁证（非 API 26 快照，不能当实测）：lws 客户端自动回 Pong；netstack 默认不 offer permessage-deflate；多流共享一条 WS。

## 复现

```powershell
# 110 条 SDK 行号断言（只读；应输出 facts=110 files=9）
node artifacts\native\P0-03\spike\extract-sdk-facts.cjs
# 纯凭据/连接状态单测（platform-spike 21:56 复跑 8/8 pass）
node --test tests/unit/connection.test.ts
```

## 范围与边界

- 主文档全部事实来自本机 API 26 SDK `.d.ts`、OpenHarmony 指南/开源 master（仅旁证）、DSH 0.3.0-rc.3 源码快照，以及 **lead 回执的模拟器实测**（§7.3 + `artifacts/native/P0-03/ui-*.txt` / `p03-*.jpeg`）。
- platform-spike **没有**运行模拟器、没有改 `app/`、没有 commit、没有接触真实凭据值。本目录证据均已脱敏；设备测试 origin 为局域网测试地址（非凭据）。
- **不要**把「源码旁证」「待实测」读成已经通过；P0-05 仍为阻塞待验证项。
