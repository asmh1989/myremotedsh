# P0-03 / P0-05 设备验证矩阵（回填版）

记录人：platform-spike（依据 lead 回执 + 已落盘 UI dump/截图 + 本机纯逻辑单测复跑）
记录时间：2026-12-17 21:57（Asia/Shanghai）
设备：HarmonyOS 7 模拟器 `dsh_remote_api26`（PHEMU-FD00，HarmonyOS 7.0.0(26.0.0)，1320×2232@480dpi，4 核/4GB；hdc `127.0.0.1:5555`；包 `com.asmh1989.dshremote`；构建见 `artifacts/native/P0-01/environment-facts.md`）。
SDK：26.0.0.105 / API 26。
测试 origin（非凭据）：`http://2.0.1.3:3090`。
**本文件不含 cookie 值、配对码、token、owner-url。** 证据中的 Cookie 只以「存在/已读取」表述。

状态词：`PASS` = 设备/单测已实测；`待测` = 未实测；`部分` = 有实测但未覆盖验收全部条件。

## 1. 已回填结果（lead 设备实测 21:50–21:53；platform-spike 复核证据文件）

| ID | 项 | 结果 | 实测观察（脱敏） | 证据 |
|---|---|---|---|---|
| H-A | 明文 HTTP + INTERNET 权限 + 配对 | **PASS（间接）** | 官方配对在模拟器成功；`module.json5` 只有 `ohos.permission.INTERNET`；无 2300997/201 | `artifacts/native/P0-03/ui-12-pairing-wait.txt`（21:50:52 等待批准）、`ui-13-native-ready.txt`（21:51:48） |
| A-A | ASSET 写入 → 杀进程冷启动读回 | **PASS** | lead 回执：21:50:52 配对批准后 `credentialStore.save` 成功 `persisted=true`；21:51:17 杀进程冷启动 `load` 返回 `persisted=true`；UI 显示「受保护凭据 / 已从受保护存储读取」（非「仅本次内存」） | `artifacts/native/P0-03/p03-01-native-ready.jpeg`（21:50:59）、`p03-02-coldstart.jpeg`（21:51:23）、`p03-03-ready-fixed.jpeg`（21:51:41）、`ui-13-native-ready.txt`（21:51:48） |
| H-B | `HEAD /` 可用（带当前 origin Cookie） | **PASS** | `HEAD / 鉴权校验 → HTTP 200`；`session/list` → `HTTP 200 · 0 个会话`；总耗时 `104 ms`（单次观察） | `ui-13-native-ready.txt`、`ui-14-devtools.txt`、`p03-03-ready-fixed.jpeg` |
| H-C | 自定义头（Cookie / Origin / Referer / Sec-Fetch-Site）被 DSH 接受 | **PASS（服务端接受）** | 正常 HEAD：`Origin: http://2.0.1.3:3090`、`Referer`、`Sec-Fetch-Site: same-origin`、`Cookie: dsh-remote-…=…` → HTTP 200；缺 Cookie 的跨站注入 → 403。说明 Cookie 头确实到达并被接受（否则 401），同源 Origin/Sec-Fetch 未被栅栏拒绝。**未做 echo 逐头抓包**（见 H-C2） | `ui-13-native-ready.txt`、`ui-15-fault403.txt`；协议基线（省略 Cookie→401）见 `docs/protocol.md` §7/§8 |
| H-F | 403 分类 → forbidden，不自动循环/重试 | **PASS（分类与循环）** | 故障注入（HEAD /，不带 Cookie，`Sec-Fetch-Site: cross-site`）→ `HTTP 403` → UI「访问被拒绝」「DSH 拒绝了这次访问（信任或来源校验失败）」；开发者自检结果行原文：`注入结果：HTTP 403 → phase forbidden（符合预期）`；未自动重试/回配对。**「403 不清凭据」**：故障分支本身不读取/不写/不删除凭据（`NativeSessionSdk.headRoot('cross-site')` 直接走无凭据 HEAD）；真实 403 后恢复校验是否仍读到凭据 **未单独截图取证 → 待补** | `ui-15-fault403.txt`（21:52:45）、`p03-04-fault-403.jpeg`（21:52:44） |
| U-1 | 凭据 key 规则（纯逻辑） | **PASS（单测）** | `credentialAliasFor(origin)` = `dsh.remote.v1|` + 16 hex（双 32 位 hash），固定长度；`:3090` 与 `:3091` alias 不同；不内嵌原始 IP；长主机名仍固定长度；origin 校验拒 path/query/@/https；cookie value 上限 1024（v3 长值接受，>1024 拒绝）。`node --test tests/unit/connection.test.ts` → **8 tests / 8 pass / 0 fail**（platform-spike 21:56 复跑） | `tests/unit/connection.test.ts`、`app/entry/src/main/ets/core/connection/credential.ts` |
| U-2 | 凭据存储/凭据隔离相关代码 | **PASS（代码 / 单测）** | `CredentialStore.ets` 已改用 `core/connection/credential.ts`；alias=hash、`DATA_LABEL_NORMAL_LOCAL_1` 存完整 origin 并 `meta.origin===origin` 精确校验；`RETURN_TYPE=ALL`；`CONFLICT_RESOLUTION=OVERWRITE`；`24000002` 当 missing；失败写内存且 `persisted=false` | `app/entry/src/main/ets/services/CredentialStore.ets`（21:53:10 版） |

> 说明：`ui-15-fault403.txt` 里出现「未找到该地址的凭据」**不是凭据被清除**——故障注入分支故意不加载凭据（`NativeSessionSdk.headRoot(fault='cross-site')` → `NativeHttp.headRootCrossSite(origin, '', ...)`）。因此该截图只能证明 403 分类与 UI，不能单独证明「403 后原凭据仍在」；请补一次「注入 403 → 点『恢复正常校验』→ 仍显示『已从受保护存储读取』+ HEAD 200」的 dump 后再把该子项标 PASS。

## 2. 仍待实测（按优先级）

### 2.1 P0-05 WS（最高优先，尚未有设备证据）

| ID | 项 | 状态 | 要观察什么 | 通过标准 |
|---|---|---|---|---|
| W-A | `supportOriginPort:true` 是否让握手 `Origin` 带 `:3090` 并过 DSH 栅栏 | **待测** | 握手请求头（或服务端日志）Origin 值；带/不带 `supportOriginPort` 对照 | true → `Origin: http://2.0.1.3:3090` → 101；省略/ false → 无端口 → 403（预期对照，记录即可） |
| W-B | `options.header.Cookie` 是否发出并被接受 | **待测** | 错 cookie vs 正确 cookie；`error` 事件 | 正确 → open/101；错/无 → error（看 `err.data` 是否 `'401'`） |
| W-C | 默认握手头/无重复头/扩展 | **待测** | 抓包或 `headerReceive`：`Upgrade`、`Connection`、`Sec-WebSocket-Key/Version`、`Origin`、`Cookie`、`Sec-WebSocket-Extensions` 有无 | 标准头齐全；Origin 只 1 条；扩展头记录（期望无） |
| W-D | 客户端是否自动回 Pong（DSH 2s Ping，4–6s 无活动断） | **待测** | 101 后不发业务帧，保持 ≥10–20s；记录 close/error 与耗时；服务端日志若有 | 连接保持 ≥10s；无 1006/无故断开 |
| W-E | `pingInterval:5`/`pongTimeout:3` 单位与行为 | **待测** | 正常 20s + 断网/停服务后 close 延迟 | 正常不掉线；断网后数秒内关闭；单位确认（秒 vs ms） |
| W-F | 消息类型/大小/完整性 | **待测** | 打印 `typeof value`、length、首条 `type`；覆盖 ≥16KB、≥64KB、接近 256KB 的帧 | 全为 string；JSON 可解析；无 ArrayBuffer；无 1003；首快照完整 |
| W-G | 101 后收到可解码业务数据 | **待测（P0-05 必过）** | 101 时间 → 首条 `item` 可解码时间；`session/follow`/`session/control` 等只读流 | 101 后有可解码首快照；仅 101 不算通过 |
| W-H | 同 WS 两条逻辑流并发/取消一条 | **待测** | 同连接 open A、B；cancel/end A | A 结束不影响 B；B 继续收帧；无重复 streamId |
| W-I | close 语义/幂等 | **待测** | 服务端 close 1000；客户端 `close({code:1000,reason})`；重复 close | close 回调 code/reason 正确；无未处理 rejection；回调一次/幂等 |
| W-J | 401/403 拒绝升级的 `error` 字段 | **待测** | 错 Cookie / 错 Origin；读 `err.code`、`err.data`；`openInfo`/`headerReceive` 是否触发 | 记录实际字段；不可读时依赖 HEAD 预检分类 |

### 2.2 HTTP / ASSET / Cookie 剩余

| ID | 项 | 状态 | 要观察什么 | 通过标准 |
|---|---|---|---|---|
| H-C2 | 逐头抓包确认 `Cookie`/`Origin`/`Referer`/`Sec-Fetch-Site` 实际值 | 待测（可选） | 本地 echo 或 DSH 请求日志（只记头名/存在性） | 四个头存在且值正确；无重复 Cookie/Origin |
| H-D | `maxRedirects:0` 遇到 3xx 的行为 | 待测 | 临时 302 端点 → 看返回 3xx 还是异常；是否自动跟第二跳 | 不跟随；若返回 3xx 按 protocol-error；若抛错记录 code 并映射 |
| H-E | `response.header` 实际形态 / `set-cookie` 提取 | 待测 | 打印 `typeof header`、`Object.keys(header)`、`Array.isArray(header['set-cookie'])`、`typeof response.cookies`（不打印值） | 记录形态；确认 `header['set-cookie']` 可取、键小写；`cookies` 不是 `name=value` 也可接受 |
| H-G | 超时/断网错误码 → 分类 | 待测 | 停 DSH / 断 Wi-Fi / 错端口 → 看 `err.code` | 2300007/2300006/2300028 → network/timeout；无卡死；文案正确 |
| H-H | destroy 与连接复用 | 待测（不阻塞） | 连续 HEAD→RPC→RPC；服务端连接日志/耗时；`performanceTiming` | 不泄漏；记录是否复用 |
| A-B | ASSET 边界 | 待测 | 重复 add 不带 OVERWRITE→24000003；带 OVERWRITE 二次写；query/remove 不存在→24000002 | 与 d.ts 一致；24000002 当 missing |
| A-C | 锁屏/首次解锁状态 | 待测 | 模拟器无锁屏下 `DEVICE_FIRST_UNLOCKED` 读成功（已发生）；有条件时锁屏/重启再试 | 冷启动可读；记录 24000005 是否出现 |
| A-E | 同 IP 不同端口凭据隔离（设备） | 待测（仅单测） | 同主机先后配 3090/3091；分别 load/HEAD；清 3091 看 3090 | 各自独立；不串 cookie；清一个不影响另一个 |
| A-D | 卸载清除 | 待测（可跳过） | 卸载重装后 query → missing；确认未声明 `STORE_PERSISTENT_DATA` | 记录事实 |
| C-A | ArkWeb 与原生 Cookie 不共享 | 待测 | 只用 ArkWeb 登录（原生未 save）→ 原生 load | 返回 null（预期）；若相反记录平台行为 |
| C-B | Web 模式冷启动注入 | 待测 | 清 jar 后 Web 模式由 `credentialStore.load` → `configCookieSync` → `saveCookieSync` → 加载 | 页面 200；杀进程后仍可用 |
| C-C | 清除范围 | 待测 | `clearAllCookiesSync(false)` 后 `fetchCookieSync` → 空/17100002 | 记录为「全局清」；不声称按 host/port 清 |
| M-A | 模式切换/离开/登出 generation 与连接清理 | 待测（P0-05 有 WS 后） | native⇄web、离开、登出、重配；观察 WS close、旧回调、定时器 | 无旧回调写状态；WS 关闭；无重复连接/残留定时器 |
| M-B | 401 流程 | 待测 | 过期/错 cookie 做 HEAD；或服务端撤销 | 401 → 清当前 origin 凭据 + loginTag → 回配对；不自动循环 |
| M-C | 日志/状态/Preferences 脱敏 | 部分（代码审查） | 扫描 hilog/截图/状态/元数据 | 无 cookie/pair/token；`ALIAS`/`DATA_LABEL` 非敏感 |
| P-1 | 「403 不清凭据」补证 | 待测 | 注入 403 → 点「恢复正常校验」→ dump | 仍显示「已从受保护存储读取」+ HEAD 200 |
| P-2 | `persisted=false` 用户提示 | 待测 | 可临时模拟 ASSET 失败（如打包关闭/受限环境）或代码走查 | 用户可见提示「仅本次内存…」；不阻断配对 |
| P-3 | 退出登录清 ASSET / ArkWeb jar | 待测 | 退出登录 → 冷启动 → 原生 load / Web `fetchCookieSync` | 原生无凭据；Web jar 已清（全局） |

## 3. 复跑记录

```text
# 2026-12-17 ~21:56 platform-spike（只读复跑）
node --test tests/unit/connection.test.ts
ℹ tests 8
ℹ pass 8
ℹ fail 0
```

```text
# 2026-12-17 21:57 platform-spike
node artifacts/native/P0-03/spike/extract-sdk-facts.cjs
facts=110 files=9
```

## 4. 证据文件（lead 产出，本 spike 只引用）

| 文件 | 时间 | 说明 |
|---|---|---|
| `artifacts/native/P0-03/p03-01-native-ready.jpeg` | 21:50:59 | 配对后首次原生自检就绪 |
| `artifacts/native/P0-03/p03-02-coldstart.jpeg` | 21:51:23 | 杀进程冷启动后 |
| `artifacts/native/P0-03/p03-03-ready-fixed.jpeg` | 21:51:41 | 修复后自检就绪（HEAD 200 / session/list 200） |
| `artifacts/native/P0-03/p03-04-fault-403.jpeg` | 21:52:44 | 403 故障注入 |
| `artifacts/native/P0-03/ui-13-native-ready.txt` | 21:51:48 | UI dump：`已从受保护存储读取`、`HTTP 200`、`HTTP 200 · 0 个会话`、`104 ms` |
| `artifacts/native/P0-03/ui-14-devtools.txt` | 21:51:55 | 展开开发者自检 |
| `artifacts/native/P0-03/ui-15-fault403.txt` | 21:52:45 | UI dump：`HTTP 403`、`注入结果：HTTP 403 → phase forbidden（符合预期）` |
| `artifacts/native/P0-03/ui-16-scrolled.txt` | 21:52:27 | 自检页滚动（含故障注入说明） |

> 以上文件为 lead 21:50–21:53 的设备取证；本 spike 未重新运行模拟器。若证据被重命名/清理，以 `docs/native-acceptance.md` 的 P0-03 记录为准。
