# DSH Remote 2.x 原生验收台账（Native Acceptance Ledger）

> 维护：red-verifier（红队验收官，独立复核；不参与实现、不操作模拟器）
> 依据：[`docs/native-workspace.md`](native-workspace.md) §2、§3、§4、§9（工程基线 `1207010`，API 26，DSH 0.3.0-rc.3）
> 最后更新：2026-12-17 23:54（Asia/Shanghai；**P0-06 已收口 → 通过（有保留）**：交付 `4208d6f` + docs 回填 `1ca94f9` + 收口 `33f2079` + **最终回填 `ecf2fa0`**（4 files +84/−33；acceptance 回填版 + review §9 + 复扫 + README 可选低修）；lead 23:49 接受 RUN-03 pending 瞬态例外；RUN-02 generation / RUN-06 旧页并入 P0-07；docs must-fix 已修；按 §0.3 workspace 保持 `[ ]`；提交链见 §4D/§8）
> 状态词沿用：`未查 / 已核源码 / 已实测 / 不支持 / 受限`；只有「已实测」可写入“实际”。

本台账是 P0 阶段的**唯一验收记录**。每条由 lead 提交、red-verifier 独立复核；证据不齐不写“通过”，不能实测写 `未查/受限`，禁止用假数据、编译通过或 101 握手冒充完成。详细红线与 P0-03–P0-07 检查表见 [`artifacts/native/P0-01/red-audit/verification-plan.md`](../artifacts/native/P0-01/red-audit/verification-plan.md)；泄漏审计见 [`leaks.md`](../artifacts/native/P0-01/red-audit/leaks.md)。

---

## 0. 验收状态总览（截至 23:54）

| 编号 | 交付 | 状态 | 红队复核结论 | 关键证据 |
|---|---|---|---|---|
| P0-01 | 基线和功能盘点 | **通过（有保留）** | 基线 1207010 独立复核 + **当前树 §2 全量复跑 + clean-room（34/34 executed，HAP 等价）通过**；功能盘点+web 产物（inventory.json/repro 147 文件）已审；保留仅环境限制（模拟器/unsigned/无真实插件/未人工批准） | [`P0-01` 记录](#p0-01-记录) |
| P0-02 | 锁定业务合同 | **通过（有保留）** | 合同 §0–§12（1453 行/223,093 B）已审；wire 两批（终批 82 checks/76 pass/6 info/0 fail）；未实测项明示；保留：未实测清单（workspace/follow 等） | [`P0-02` 记录](#p0-02-记录) |
| P0-03 | 认证与 HTTP | **部分通过（有保留）** | AUTH-01/02/03/04/07 已实测（B4+hilog）；AUTH-05（设备端）/06/08 部分；缺口见 §4A.2 | [`P0-03` 记录](#4a-p0-03-记录认证与-http) |
| P0-04 | 会话只读 | **部分通过（有保留）** | 原生只读列表 + events 多页/空态/同名目录/删除 not-found/Web 73/73/分页 39/39/只读通过；47 测、HAP `7C96…` 与设备 22:27:40.223 独立核对；**交付 `f153d1c`**（141 files, +54,767/−34；clean）；**docs 回填 `60af004`（收尾完成）**；**保留**：DATA-05 官方 Web 删除不可构造（Host 删除替代）、DATA-06 无最近消息字段、Web end-seed、设备错误路径未测、S_B 未开 Web 正文、单模型/模拟器 | [`P0-04` 记录](#4b-p0-04-记录会话只读) |
| P0-05 | 实时流 | **通过（有保留）** | MUX-01–04、07 已实测（101+3 头 / 设备 Cookie·Origin 存在性、首帧 2–30 ms、快照/增量/prompt 第 8/9 轮对照、A/B 并发与取消隔离、401/403）；MUX-05 合同部分（1 MiB 大帧/binary/心跳/1000·1001·1008/`--no-pong` 9.039 s）；**MUX-06 `受限`**（设备不 offer deflate，仅无压缩可用）；55 测、回放 38/38、s-ref 76/76、mock 27/27；HAP `F730…`/2,126,368 B 与 updateTime 23:12:25.539 独立核对；**交付 `e5e2629`**（151 files, +100,336/−84）、**docs 回填 `c76cc30`**（3 files, +31/−7）、**收口 `33038bb`**（13 files, +5,442/−9；workspace 保持 `[ ]`，选 (b)）；保留：MUX-06 受限、>1 MiB 未压测、畸形帧仅单测、真实 Host `end` 未观察、control 投影值未对账、模拟器；**§0.3 前置 P0-03/P0-04 仍部分通过** | [`P0-05` 记录](#4c-p0-05-记录实时流) |
| P0-06 | 原生最小会话 | **通过（有保留）** | RUN-01/02/04/05/07 已实测；RUN-03 核心已实测（“本地 pending→确认”瞬态未截取，lead 23:49 接受例外并永久披露）；RUN-02 generation、RUN-06 重开旧页并入 P0-07；60/60 测、JSONL 16 帧/42 行/41 events/`7bfca49e…`、readback 24/29/36/38/32、Web 13/13、workspace `6e94eadc…` 不变、HAP `1D1B…`/2,356,058 B/23:29:21.691；无红线违反/无凭据泄漏；docs must-fix 已在 `33f2079` 修正（leak 修订版 946 文本/283 值/0/0/16 路径文件；host 7 JSON 已如实披露；list 9→10 与 `a2962f22…` 来源已注明）；收口 `33f2079` + 最终回填 `ecf2fa0`；按 §0.3 前置未收口 → workspace 保持 `[ ]`。见 §4D | [`P0-06` 记录](#4d-p0-06-记录原生最小会话)、[`review`](../artifacts/native/P0-06/red-audit/review.md)、[`README`](../artifacts/native/P0-06/README.md) |
| P0-07 | 恢复与故障注入 | 未验收（代码进行中） | 未查；清单见 verification-plan §5 | — |
| T1–T4 | 回归用例 | 未开始 | P0 仅可声称子集，映射见 verification-plan §6 | — |

> **当前验收结论：P0 未完成，不得把原生设为默认。** 已通过：工程基线（1207010 时点 + 当前树 clean-room）、功能盘点（有保留）、业务合同（有保留）；P0-03、P0-04 均为部分通过（有保留）；**P0-05 通过（有保留；MUX-06 `受限`；按 §0.3，前置 P0-03/P0-04 仍未收口，不因本条升级）**；**P0-06 通过（有保留；lead 接受 RUN-03 pending 瞬态例外；RUN-02 generation/RUN-06 旧页并入 P0-07；docs must-fix 已修；按 §0.3 前置未收口，workspace 保持 `[ ]`）**；恢复未验收，T1–T4 未开始。

---

## 1. 记录模板（每条必须填写，不得省略字段）

`编号｜提交｜DSH/SDK 版本｜设备/窗口｜前提｜步骤｜预期/实际｜测试结果｜脱敏证据路径｜剩余问题｜回退方式`

| 字段 | 填写要求 |
|---|---|
| **编号** | 如 P0-03、AUTH-01、REC-04；子场景用同一编号下 ID |
| **提交** | `git rev-parse --short HEAD`（必要时完整 SHA）+ 工作树状态（`git status --short --untracked-files=all` 摘要）+ 构建 HAP SHA-256/大小/时间；不得只写分支名 |
| **DSH/SDK 版本** | 目标 DSH 版本（从已安装 app.asar 的 package.json 读）+ 隔离 profile 的 bundles；SDK/CLT/hvigor/ohpm 版本；Node 版本（注明 activate 前/后） |
| **设备/窗口** | 设备型号/实例名、OS/API、分辨率×dpi（vp）、窗口尺寸；模拟器/真机；安装包 versionName/versionCode/签名、`updateTime` |
| **前提** | 隔离 DSH_HOME、测试目录/会话、凭据来源（只写“已配对/已授权”，不写值）、依赖的合同行号、前置编号是否通过 |
| **步骤** | 可复现的命令/点击路径，含时间戳与执行者（lead 设备 / agent Node）；不得写“同前” |
| **预期/实际** | 预期可判定（状态码/字段/计数/文案）；实际逐条对应，来自本轮的“已实测”观察；不得只写“正常/通过” |
| **测试结果** | 通过 / 未通过 / 进行中 / 受限 / 未查；未通过必须写原因与最小下一步；受限必须写限制来源 |
| **脱敏证据路径** | 仓库内相对链接；说明脱敏方式（Cookie/token 只记存在性）；不得放原始凭据/真实用户数据 |
| **剩余问题** | 未覆盖场景、已知差异、后续编号；没有写“无” |
| **回退方式** | 默认回 `web` 模式的具体开关/步骤或回滚提交；说明回退不能撤销已发生的远端操作；P0 期间默认保持 Web |
| *（附加，建议）* | **证据状态**（未查/已核源码/已实测/不支持/受限）、**执行/复核**、**测试时间** |

模板骨架（复制用）：

```markdown
### P0-XX <标题>（<通过/进行中/未通过/受限>）
| 字段 | 内容 |
|---|---|
| 编号 | P0-XX |
| 提交 | `<short sha>`；工作树：`…`；HAP `<sha256>` / `<bytes>` / `<time>` |
| DSH/SDK 版本 | DSH 0.3.0-rc.3；SDK 26.0.0.105 / API 26；CLT …；Node … |
| 设备/窗口 | 模拟器 dsh_remote_api26 …；窗口 … |
| 前提 | 隔离 DSH_HOME `%TEMP%\dsh-remote-e2e\home`；测试目录 …；合同 §…；前置 … |
| 步骤 | 1) … 2) …（命令 + 时间 + 执行者） |
| 预期/实际 | 预期：…；实际：…（逐条） |
| 测试结果 | 通过（证据状态：已实测 ×N；已核源码 ×N；未查/受限 项：…） |
| 脱敏证据路径 | `artifacts/native/P0-XX/…`（写实际路径，不得存 token/cookie/配对码/真实用户数据） |
| 剩余问题 | … |
| 回退方式 | 默认 `web` 模式；回滚 `<commit>`；不撤销远端操作 |
```

---

## 2. 环境与版本矩阵（P0-01 采集，red-verifier 独立核实）

采集时间：2026-12-17 21:40–21:48（Asia/Shanghai）。除注明“lead 采集/未独立核实”外，均由 red-verifier 用只读命令独立复核。

| 项 | 实测值 | 证据/命令 | 状态 |
|---|---|---|---|
| 仓库 / 分支 | `D:\git\myremotedsh`，`main`；HEAD `1207010252804ca2d85f6920f18da18642d26b0a`（short `1207010`；2026-12-17T18:22:39+08:00） | `git rev-parse HEAD`、`git log -1` | 已实测 |
| 初始工作树 | HEAD 之外无已跟踪改动（`git diff --stat HEAD` 空）；未跟踪：`docs/native-workspace.md`（以及随后产生的 `artifacts/native/`、`tools/inventory/`、`tools/native-probe/`） | `git status --short --untracked-files=all` | 已实测 |
| Node（§2 顺序） | activate 前 `v24.15.0`（`C:\Users\sun\AppData\Roaming\fnm\aliases\default\node.exe`）；**activate 后** PATH 切到 CLT Node `v24.14.1`（`D:\HarmonyOS\command-line-tools\tool\node\node.exe`） | `node -v`；`(Get-Command node).Source` | 已实测 |
| 目标 DSH | `@deepseek-ai/dsh-desktop 0.3.0-rc.3`（`C:\Users\sun\AppData\Local\Programs\DeepSeek Harness\resources\app.asar/package.json`，Electron as Node 读取；app.asar 244,850,868 B） | 读 package.json | 已实测 |
| 运行中的 Host | 3082 监听进程 PID 37588 = `DeepSeek Harness.exe`（cmdline 含 `--expose-internals`、端口 3082）；监听 `2.0.1.3:3082` | `Get-NetTCPConnection -LocalPort 3082`、`Win32_Process` | 已实测（监听）；版本绑定属推理 |
| 隔离 `DSH_HOME` | `%TEMP%\dsh-remote-e2e\home`；`profiles\web\package.json` → `dsh.profile.bundles = ["@deepseek-ai/dsh-base","@deepseek-ai/dsh-web-app"]`；`cordis.patch.yml` 为空数组；`cordis.yml` 空根；仅 `.credentials.yaml`/`.anonymous-user-id`/`storages\workspace.json`；**无用户插件** | 读 profile 的 package.json/cordis*.yml；文件列举 | 已实测（该目录内容）；进程是否绑定该 home 未独立证明 |
| 构建工具链 | CLT 26.0.0.865；HarmonyOS SDK 26.0.0.105 / API 26；hvigor 6.26.9；ohpm 26.0.0.630；hdc 3.2.0f；Emulator 26.0.0.402；JDK 21.0.13.1（Microsoft OpenJDK） | `command-line-tools/version.txt`、`sdk/default/sdk-pkg.json`、`hvigorw -v`、`ohpm -v`、`hdc -v`、`Emulator -version`、`java -version` | 已实测 |
| 设备/窗口 | 模拟器实例 `dsh_remote_api26`；`hdc list targets` → `127.0.0.1:5555`；config.ini：`deviceModel=PHEMU-FD00`、`productModel=Pura X View`、`hw.cpu.arch=x86_64`、`hw.cpu.ncore=4`、`hw.lcd.density=480`、1320×2232；`hidumper -s RenderService -a screen` 1320×2232、60Hz；`hidumper DisplayManager` 虚拟 440×744 vp；`const.ohos.apiversion=26`、`const.product.software.version=emulator 7.0.0.107(SP8DEVC00E999R4P11)`；`hidumper` 列 4 核/内存未复核（lead environment-facts 称 4GB） | hdc 只读查询 + `D:\HarmonyOS\emulator\instances\dsh_remote_api26\config.ini` | 已实测（模拟器） |
| 已安装应用 | `com.asmh1989.dshremote` versionName `0.1.0`、versionCode `1000000`、`debug: true`、`appSignType: none`、`appProvisionType: debug`、`hapPath=/data/app/el1/bundle/public/com.asmh1989.dshremote/entry.hap`；firstInstallTime 17:55:48.643，updateTime **21:39:57.839** | `hdc shell bm dump -n com.asmh1989.dshremote`（存 `red-audit/device-bm-dump.txt`） | 已实测 |
| HAP 产物 | `app/entry/build/default/outputs/default/entry-default-unsigned.hap`：**1,474,934 B**、mtime **2026-12-17 18:15:41.378**、SHA-256 **`9A3AACE8AEB3753E204255DF6D5933ABCF9C27AC28558BFDE59432DEAF86E6F1`**；与 `docs/e2e-verification.md` §1 一致 | `Get-FileHash`、`Get-ChildItem` | 已实测 |
| 隔离运行态 | `%TEMP%\dsh-remote-e2e\owner-url.txt`、`home\.credentials.yaml`、`server.{out,err}.log`、`server.pid` 存在（仅 `%TEMP%`，仓库 0 命中；内容含 owner 级凭据，未打印） | 目录列举 + 泄漏扫描 | 已实测（存在性） |

### 2.1 已核源码 / 已实测 / 未查 / 受限 边界（P0-01 时点）

| 事项 | 状态 | 说明 |
|---|---|---|
| §2 全部命令（git/node/单测/activate/build） | **已实测** | 21:40:53 red 独立复跑；见 §3 |
| 干净副本全新编译（排除缓存） | **已实测** | 21:41:09 起；34/34 tasks executed；见 §3 |
| DSH 版本 / profile bundles / 工具链 / 设备 / 安装包 / HAP | **已实测** | 只读命令或读文件 |
| Web 原工作台功能盘点（按钮/菜单/快捷键/条件/错误/插件） | **待审**（盘点素材已产出） | `artifacts/native/P0-01/web/*` 已落盘（13+ 截图/文本/controls、snap）；`docs/native-web-inventory.md` 21:50 时尚未落盘 → 本记录状态“进行中” |
| P0-02 业务合同 | **进行中** | 静态提取（328 端点/129 codes）已产出并复核去绝对路径；`docs/native-contracts.md` 与 wire 实测未落盘 |
| 电脑端 Web 设置页**人工点击**批准 | **未查（本轮）** | 初版 E2E 用 owner RPC 批准（`tools/e2e/owner-rpc.mjs`）；`browser-smoke` 只验证申请侧 UI；本轮未重测，不得声称人工批准已实测 |
| 设备端配对/登录会话（本轮） | **未查** | 初版 `docs/e2e-verification.md` 有 18 项记录，但属旧构建/旧时点；本轮只有 `device/Screenshot_2026-12-17T214003.png` 旧版首页 |
| 真机（非模拟器） | **受限/未查** | 仅 PHEMU-FD00 模拟器；未测真机，不得写“达标” |
| 签名/发布 HAP | **未查** | 仅 unsigned debug（`No signingConfig`，`appSignType none`） |
| 真实用户插件 / 真实用户数据 | **受限** | 隔离 DSH_HOME 仅 dsh-base + dsh-web-app，无用户插件/会话；同版本不保证插件相同 |
| TLS / 外网接入 / 跨网段 | **未查** | 局域网明文 HTTP（2.0.1.3:3081/3082） |
| 模型调用 / 计费 / 长对话 | **未查** | 隔离 profile 未配置账号/模型；Web 初始文本显示“暂无可用模型/请选择模型” |
| P0-03–P0-07 | **未查** | 本轮未开始；清单见 verification-plan |
| 性能测量（p50/p95、掉帧、内存） | **未查** | 未测，不得写“达标”；未测真机 |

### 2.2 本环境限制（写进每条 P0 记录的前置/剩余问题）

1. **模拟器，非真机**：`dsh_remote_api26`（PHEMU-FD00 / Pura X View，x86_64，4 核，HarmonyOS 7.0.0(26.0.0) / API 26，1320×2232@480dpi ≈ 440×744 vp）。不得把模拟器结果写成真机/性能达标。
2. **未签名 debug 构建**：`-Unsigned`，`No signingConfig`，`appSignType=none`；仅证明编译/模拟器可装，不等于发布签名/真机安装。
3. **隔离 `DSH_HOME`**：`%TEMP%\dsh-remote-e2e\home`；全新 profile，默认 bundles = dsh-base + dsh-web-app；**无真实用户插件、真实会话、真实数据**；`cordis.patch` 空；未配置账号/模型（Web 初始态显示“暂无可用模型”）。模型相关验证若无法进行须写 `受限`，不得用假数据。
4. **明文局域网 HTTP**：`2.0.1.3:3081/3082`，无 TLS；不覆盖外网/HTTPS/证书策略。
5. **未做 Web 人工点击批准**：初版 E2E 用 owner RPC 批准；本轮未做电脑端 Web 设置页人工点击，也未在真机/真实账号上验证。T1 记录须注明批准方式。
6. **Node 版本切换**：§2 顺序下 `node -v` 为 activate 前 v24.15.0（fnm），单测用该 Node；activate 后 PATH 为 CLT Node v24.14.1（build 使用）。两者均 ≥24；后续记录需写明。
7. **基线的时点性**：P0-01 基线（21:38–21:41）之后，21:43:22–33 工作区新增未跟踪源码 `app/entry/src/main/ets/core/protocol/{rpc,mux}.ts`、`core/connection/session-context.ts` 与 `tests/unit/{protocol,connection}.test.ts`。**这使 18/18 与 clean build 不再是当前工作树的结果**——须在新代码稳定后重跑 §2 并把新计数写入验收（见 §3.4）。
8. **red-verifier 不操作模拟器**：设备操作/安装/配对/截图由 lead 执行；red-verifier 只做只读 hdc 查询、Host/文件/证据复核与泄漏扫描。
9. **凭据在 `%TEMP%`**：`owner-url.txt`、`.credentials.yaml`（含 browser-session secret、device-credentials）在仓库外；不得复制入库/入证据。

---

## 3. P0-01 基线与功能盘点

### 3.1 P0-01 记录

| 字段 | 内容 |
|---|---|
| **编号** | P0-01（基线和功能盘点） |
| **提交** | 基线 `1207010`（`1207010252804ca2d85f6920f18da18642d26b0a`，`main`）；**交付提交 `eddeab7`**（`docs(native): P0-01 baseline, capabilities and web inventory`，326 文件；基于 `1207010`），其后 `5998b7c`（P0-02）、`e232887`（P0-03）。基线时 `git diff --stat HEAD` 空；实现后 1207010 + 新代码/文档/证据（`core/protocol`、`core/connection`、`Native*`、`workspace/`、新单测、wire/probe 工具与证据，见 §3.4）。基线 HAP `9A3AACE8…E86E6F1`/1,474,934 B/18:15:41；**最终 HAP `D250EE0D…98F7`/1,678,942 B/21:55:01.99**（22:07 复核未变）；**当前树 clean-room HAP `3CE84156…5F68`/1,678,942 B/22:08:31**（同大小、141 条目 140 同，仅 `ets/sourceMaps.map` 不同） |
| **DSH/SDK 版本** | DSH `@deepseek-ai/dsh-desktop 0.3.0-rc.3`；隔离 profile bundles `dsh-base` + `dsh-web-app`；HarmonyOS SDK 26.0.0.105 / API 26；CLT 26.0.0.865；hvigor 6.26.9；ohpm 26.0.0.630；hdc 3.2.0f；Emulator 26.0.0.402；JDK 21.0.13.1；Node v24.15.0（pre-activate）/ v24.14.1（post-activate） |
| **设备/窗口** | 模拟器 `dsh_remote_api26`（PHEMU-FD00 / Pura X View，HarmonyOS 7.0.0(26.0.0)，API 26，1320×2232@480dpi ≈ 440×744 vp，4 核 x86_64）；`hdc 127.0.0.1:5555`；已装 `com.asmh1989.dshremote` v0.1.0 (1000000)、debug、unsigned（`appSignType none`）、`installTime 21:48:59.464`、**updateTime 21:55:01.833**（21:55:46 hdc 查）；基线时 updateTime 21:39:57.839 |
| **前提** | 仓库根 `D:\git\myremotedsh`；Node ≥24；`. .\scripts\env\activate.ps1` 可用；隔离 `DSH_HOME=%TEMP%\dsh-remote-e2e\home`（无用户插件/数据）；旧版 HAP 已安装在模拟器；无真实项目/生产数据；red 不操作模拟器 |
| **步骤** | ① lead 21:38:51–56 跑 §2（`artifacts/native/P0-01/baseline-commands.txt`）；② red 21:40:53 在同一 HEAD/工作树上按 §2 顺序独立复跑全部 5 步并记录退出码（`independent-baseline.txt`）；③ red 将 `app`（排除 `entry\build`、`.hvigor`）复制到 `%TEMP%\dsh-red-clean-build-214109`，用同一 `Invoke-HarmonyBuild.ps1 -ProjectDir <copy>\app -Unsigned` 做全新编译（`clean-build.txt`）；④ 对比两份 HAP 的 141 个 zip 条目 SHA-256（`hap-diff.txt`）；⑤ hdc 只读查询设备/包/显示，读取 app.asar package.json、profile package.json/cordis*.yml、CLT version.txt/sdk-pkg.json；⑥ 泄漏扫描（`leak-scan.ps1` → `leak-scan.txt`、`leaks.md`）；⑦ 21:56–22:08 审 `docs/native-web-inventory.md` 与证据（§3.5）；⑧ **22:07–22:08 当前树全量 §2 复跑 + clean-room**（`clean-build-final-commands.txt`、`clean-build-final.txt`、`clean-build-final-hap-diff.txt`；§3.3 末、§3.4 末）。 |
| **预期/实际** | **预期（基线 1207010 时点）**：HEAD `1207010`；node ≥24；18/18 单测 pass；`Invoke-HarmonyBuild.ps1 -Unsigned` `BUILD SUCCESSFUL` exit 0；HAP 未变；环境与 lead log 一致；干净副本也能编译；无凭据泄漏。**实际**：§3.2/§3.3 全部符合（增量 build 为 UP-TO-DATE，故补 clean-room：34/34 executed、同大小同 141 条目、仅 `ets/sourceMaps.map` 不同；无已知秘密命中 0/42→终扫 0/95）。**当前树（22:07–22:08 复核）**：全量 §2 复跑 **39/39 pass**、增量 build exit 0（33 tasks：15 executed / 18 up-to-date）；**clean-room 34/34 executed、0 up-to-date**，clean HAP **1,678,942 B**、141 条目，140 同、仅 `ets/sourceMaps.map` 不同 → 当前树可全新编译且与 B4 HAP 内容等价（§3.3 末）。HAP `D250…` 未变并已装（updateTime 21:55:01.833）。功能盘点：`docs/native-web-inventory.md`（22:08 版 372 行/69,784 B）+301 个证据文件（main 154 + repro 147），red 已审（§3.5）。 |
| **测试结果** | **P0-01 整体：通过（有保留；保留仅为环境/边界限制）**。基线段（1207010 + 当前树）通过：18→39 单测、增量 build、clean-room、HAP 等价；功能盘点主体通过（60 链接 0 悬空，断言抽查有据，未测项明示；`inventory.json`/`repro/` 已落盘、临时脚本已清、脱敏 0 残留）。**剩余保留（环境限制）**：模拟器非真机、unsigned、隔离 profile 无真实插件/数据、未做 Web 人工点击批准（见 §2.2）。**原保留项“当前树未重跑 §2/clean-room”和“web 文档悬空引用”已关闭（22:08–22:09）**。 |
| **脱敏证据路径** | lead：[`baseline-commands.txt`](../artifacts/native/P0-01/baseline-commands.txt)、[`environment-facts.md`](../artifacts/native/P0-01/environment-facts.md)、[`device/Screenshot_2026-12-17T214003.png`](../artifacts/native/P0-01/device/Screenshot_2026-12-17T214003.png)；red：[`independent-baseline.txt`](../artifacts/native/P0-01/red-audit/independent-baseline.txt)、[`clean-build.txt`](../artifacts/native/P0-01/red-audit/clean-build.txt)、[`hap-diff.txt`](../artifacts/native/P0-01/red-audit/hap-diff.txt)、[`clean-build-final-commands.txt`](../artifacts/native/P0-01/red-audit/clean-build-final-commands.txt)、[`clean-build-final.txt`](../artifacts/native/P0-01/red-audit/clean-build-final.txt)、[`clean-build-final-hap-diff.txt`](../artifacts/native/P0-01/red-audit/clean-build-final-hap-diff.txt)、[`device-bm-dump.txt`](../artifacts/native/P0-01/red-audit/device-bm-dump.txt)、[`leak-scan.txt`](../artifacts/native/P0-01/red-audit/leak-scan.txt)、[`leaks.md`](../artifacts/native/P0-01/red-audit/leaks.md)；[`docs/native-web-inventory.md`](native-web-inventory.md) + [`artifacts/native/P0-01/web/`](../artifacts/native/P0-01/web/)（[`inventory.json`](../artifacts/native/P0-01/web/inventory.json)、[`repro/`](../artifacts/native/P0-01/web/repro/)、[`tools/inventory/README.md`](../tools/inventory/README.md)） |
| **剩余问题** | ① 环境限制（非缺陷）：模拟器非真机、unsigned、隔离 profile 无真实插件/数据、未做 Web 人工点击批准（见 §2.2）；② 低：`.gitignore` 未覆盖 `*+revoked`、`*.har`、cookie jar（LEAK-04 部分，当前无实体）；③ 低：`docs/native-web-inventory.md` 已改 `<本机>`/`%TEMP%`（`C:\Users` 0 处）；`P0-03/spike/docs-sources.md:82` 仍 1 处环境路径；④ 初版 E2E 18 项非本轮结果，仅作回归参照；⑤ 初版 clean-room `%TEMP%\dsh-red-clean-build-214109` 与当前树两份副本已删（`clean-build-final.txt` 记录）；⑥ web-inventory 的 3080 实例 22:09 仍监听（PID 35676），3081/3090 已停 → 待 she/lead 收尾；⑦ 已关闭：当前树 §2+clean-room、web `inventory.json`/`repro`、临时脚本、配对码脱敏（`<pairing code redacted>`） |
| **回退方式** | P0-01 为只读基线 + 功能盘点，**无产品代码/配置改动**，无需回退；若有任何后续实现，保持 `workspaceMode` 默认 `web`，手动切回 Web 即回退；不要删除基线证据。若基线不通过：修复环境/工具链后再重跑，不得改验收标准。 |

### 3.2 §2 独立复跑明细（red，2026-12-17 21:40:53–21:40:58）

| # | 命令 | lead log（21:38:51） | red 复跑（21:40:53） | 判定 |
|---|---|---|---|---|
| 1 | `git status --short` | `?? docs/native-workspace.md` | `?? artifacts/native/`、`?? docs/native-workspace.md`（count=2） | 一致（多出新证据目录） |
| 2 | `git rev-parse --short HEAD` | `1207010` | `1207010`；full `1207010252804ca2d85f6920f18da18642d26b0a` | 一致 |
| 3 | `node -v`（activate 前） | `v24.15.0` | `v24.15.0`（fnm）；activate 后 `v24.14.1`（CLT） | 一致；注意切换 |
| 4 | `node --test tests/unit/*.test.ts` | tests 18 / pass 18 / fail 0；exit 0；duration 111.4628ms | tests 18 / pass 18 / fail 0 / skipped 0；exit 0；duration 149.3314ms；wall 0.22s | 一致（通过） |
| 5 | `. .\scripts\env\activate.ps1` + `.\scripts\env\Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned` | BUILD SUCCESSFUL in 1s 410ms；33 tasks: 15 executed, 18 up-to-date；exit 0 | BUILD SUCCESSFUL in 1s 966ms；33 tasks: 15 executed, 18 up-to-date；exit 0；wall 4.23s（含 ohpm 50ms） | 一致（通过）；**增量未重编译** |
| 6 | HAP 事后核对 | 未记录 size/time | 1,474,934 B；mtime 18:15:41.378（**未变**）；SHA-256 `9A3AACE8…E86E6F1` | 与 e2e-verification §1 一致 |

**关键限制（21:40 时点）**：第 5 步中 `CompileArkTS` 与 `PackageHap` 都是 `UP-TO-DATE`（18/33 up-to-date）→ 这次 `BUILD SUCCESSFUL` 只证明**增量无回归**，不证明源码可重新编译。HAP 仍是 18:15:41 的旧产物。lead log 亦如此。→ 因此补做 clean-room（§3.3）。

### 3.3 Clean-room 全新编译（red，21:41:09–21:41:21）

- 方法：`robocopy app %TEMP%\dsh-red-clean-build-214109\app /E /XD app\entry\build app\.hvigor`（164 files）＋复制 `scripts\env`；在该副本运行 `Invoke-HarmonyBuild.ps1 -ProjectDir <copy>\app -Unsigned`（不触碰原工作树/build 产物）。
- 结果：exit 0；**34 tasks in total: 34 executed, 0 up-to-date**；`CompileArkTS` 5 s 378 ms；`PackageHap` 387 ms；`BUILD SUCCESSFUL in 9 s 942 ms`；wall 11.72s。仅出现既有告警：`createRandom`/`generateRandomSync` 系统能力提示、`getContext` 弃用、`No signingConfig`、entry version SemVer 警告。
- 产物：`entry-default-unsigned.hap` **1,474,934 B**（21:41:20）。
- 与工作区 HAP 对比：zip 条目 141 vs 141；only-workspace / only-clean 均空；**仅 `ets/sourceMaps.map` 的 SHA 不同**（内含构建副本绝对路径）；其余 140 个条目逐字节相同 → 当前跟踪源码（21:41:09 时）与 18:15:41 HAP 的编译内容等价，且可全新编译通过。
- 证据：[`clean-build.txt`](../artifacts/native/P0-01/red-audit/clean-build.txt)、[`hap-diff.txt`](../artifacts/native/P0-01/red-audit/hap-diff.txt)。源码副本 `%TEMP%\dsh-red-clean-build-214109` 收尾删除。

**当前树 clean-room（22:07–22:08，red；关闭“当前树未重跑 clean-room”保留）**

- 方法：`robocopy app %TEMP%\dsh-red-clean-build-final-220819\app /E /XD <src>\entry\build <src>\.hvigor` + 复制 `scripts\env`。**构建前核验**：副本 173 文件，`entry\build` 与 `.hvigor` **均不存在**；副本与源码（排除两目录）逐文件 SHA-256 比对 **0 差异**；随后运行 `Invoke-HarmonyBuild.ps1 -ProjectDir <copy>\app -Unsigned`（不触碰原工作树）。中间一次试算副本因未在构建前记录排除状态而作废重做（清理记录见 `clean-build-final.txt` 末尾）。
- 结果：exit 0；**34 tasks in total: 34 executed, 0 up-to-date**；`CompileArkTS` 5 s 36 ms；`PackageHap` 427 ms；`BUILD SUCCESSFUL in 9 s 164 ms`；wall 11.13s；仅既有告警。
- 产物：clean HAP `entry-default-unsigned.hap` **1,678,942 B**，mtime 22:08:31.25，SHA-256 **`3CE84156E49E89E0FC7EE26F00A4E8F204333DC125231BB7B2C395964C055F68`**。
- 与工作区 B4 HAP 对比（`D250…`，1,678,942 B，21:55:01.99）：**141 vs 141** entries；only-workspace / only-clean 均空；**hash 不同仅 `ets/sourceMaps.map`（1 条；内含构建副本绝对路径），其余 140/141 逐字节相同**；大小相同 → 当前树与 B4 HAP 的编译内容等价。
- 证据：[`clean-build-final.txt`](../artifacts/native/P0-01/red-audit/clean-build-final.txt)、[`clean-build-final-hap-diff.txt`](../artifacts/native/P0-01/red-audit/clean-build-final-hap-diff.txt)、[`clean-build-final-commands.txt`](../artifacts/native/P0-01/red-audit/clean-build-final-commands.txt)。三份 `%TEMP%\dsh-red-clean-build*` 副本（含 1207010 旧副本）已删除。
- 结论：**当前树可全新编译通过，与 B4 HAP 内容等价**；§3.4 的“必须重跑”保留关闭。

### 3.4 基线时点后的工作树变化（必须重跑）

- 21:43:22–21:43:33 新出现（未跟踪）：`app/entry/src/main/ets/core/protocol/rpc.ts`（8,184 B）、`mux.ts`（6,224 B）、`app/entry/src/main/ets/core/connection/session-context.ts`（3,656 B）、`tests/unit/protocol.test.ts`（9,374 B）、`tests/unit/connection.test.ts`（2,668 B）。这些**不在** 18/18 与 clean-build 的时点。
- 21:44–21:48 工作树继续被修改（lead 的实现）：新增未跟踪 `app/.../core/protocol/session.ts`、`services/CredentialStore.ets`、`services/NativeHttp.ets`、`services/NativeSessionSdk.ets`、`workspace/NativeWorkspacePage.ets`；**已跟踪文件被改**：`app/.../pages/Index.ets`、`services/AppPreferences.ets`、`views/SettingsSheet.ets`、`views/WorkspaceView.ets`、`.gitignore`（21:49 时 `git diff --stat` = 5 files, +265/−46）。`git status` 同时新增 `tools/native-probe/` 骨架与更多 `tools/inventory/` 脚本。
- 21:49:16 red 复跑 `node --test tests/unit/*.test.ts`：**36/36 pass**（18 旧 + 18 新，duration 152ms，exit 0）。此时 HAP 仍是 **18:15:41 / 9A3A…** 的旧产物，**比源码旧**；`main` 树不再等同于 §3.2 的 1207010 基线。lead 的新 build/HAP/install（新 `updateTime`）尚未产生。
- 21:51:36 lead 首次新构建：HAP **1,676,053 B**、SHA-256 `EF7D917E…DB34`；随后 21:55:01 再次构建：HAP **1,678,942 B**、mtime **21:55:01.99**、SHA-256 **`D250EE0D374893E7404DABF00D7A788B464A71B70289A5249A46CBD682D498F7`**（21:55:46 实测）。`hdc bm dump` 的 `updateTime=21:55:01.833`、`installTime=21:48:59.464`；latest source mtime 21:54:52 < HAP 21:55:01.99（22:05/22:07 复核一致；**lead 22:06 确认 B4 为最终构建**；P0-03 README §2 已按 B1/B2/B3/B4 绑定并说明 p03-01/02 为过程、p03-03 为 B2 终态）。
- 21:55 后 red 连跑 4 次 `node --test tests/unit/*.test.ts`：**39/39 pass**（18 旧 + 18 protocol/connection + 3 credential 相关，5 个测试文件），无失败；21:54:45 的一次失败断言恰逢并行写文件（transient，不作回归）。HAP `D250…` ≥ 最新源码 mtime。
- 影响：`node --test tests/unit/*.test.ts` 现在将跑更多测试（18 → 39）；`app` 源码变化可能影响 build/HAP。**§2 已于 22:07–22:08 在新代码稳定后重跑（见下）**；§3.2 的“18/18、HAP 9A3A…”仅作 1207010 基线与 21:41 时点历史证据。
- **22:07–22:08 当前树全量 §2 复跑（red，`clean-build-final-commands.txt`）**：HEAD `1207010`；`git status --short` 22 行（`-uall` 430 项）、`git diff --stat HEAD` 5 files；pre-activate `node v24.15.0`；`node --test tests/unit/*.test.ts` → **tests 39 / pass 39 / fail 0 / skipped 0，exit 0，wall 0.21s**；activate 后 `node v24.14.1`；`Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned` → **BUILD SUCCESSFUL in 1 s 623 ms**，33 tasks（15 executed / 18 up-to-date），exit 0；HAP 未变（`D250…`，1,678,942 B，21:55:01.99）。随后 clean-room（§3.3 末）**34/34 executed，0 up-to-date**，clean HAP `3CE8…` 1,678,942 B，140/141 条目相同（仅 `ets/sourceMaps.map`）。→ 当前树 §2 全量 + clean-room 通过；**“当前树未重跑 §2/clean-room”保留关闭**。22:08 复查源码 latest mtime 仍 21:54:52、HAP 未变。
- 21:43:29 首轮泄漏扫描已覆盖这些新文件（无命中）；最新文件清单/复扫见 `leak-scan.txt`。
- `.gitignore` 已被 lead 追加 `owner-url*.txt`、`.credentials.yaml`、`.credentials.yml`、`*.revoked`（回应 LEAK-04）；`baseline-commands.log` 已改名 `baseline-commands.txt`（LEAK-01 **已修**，`git check-ignore` 无命中）；`*.revoked` 不覆盖 `*+revoked` 命名（当前无该实体）。

### 3.5 功能盘点（P0-01 后半）—— red 审查结论（22:01–22:05）

- 产出：`docs/native-web-inventory.md`（22:08 终版，372 行 / 69,784 B）+ `artifacts/native/P0-01/web/` **301 个文件**：main 154（49 PNG、61 JSON[含 `inventory.json`]、43 TXT、1 sanitized HTML；01–53 编号 + 同名 `.text.txt`/`.snap.json`；01–13 另有 `.meta.json`/`.controls.json`）+ `repro/` 147（48 PNG + 48 text + 48 snap + `dom-markers.json` + `repro-manifest.json` + `49-login-401.sanitized.html`；独立隔离 runtime `%TEMP%\dsh-native-inventory-repro`，0 失败步骤）；来源均为隔离实例 `http://2.0.1.3:3081/`（独立 `DSH_HOME`，未登录、无 API Key/模型），非真实 127.0.0.1:55064。
- **已核通过**：① 文档 60 个 markdown 链接 → 43 个唯一目标 **0 悬空**（22:08 终版复核仍 60/43/0）；② 断言抽查有据：`14/15` 文本「当前版本：0.3.0-rc.3」；`42` 文本「处理失败 / 本轮运行失败…no API key…/ MISSING_CREDENTIAL」；`19` 文本 owner URL `?token=<已脱敏>` + 复制链接/生成二维码/设备管理；`dsh-web-app/cordis.patch.yml:372-375` 确为 `ui-sidebar-browser disabled: profileContext?.name !== 'desktop'`；③ 覆盖手册要求的按钮/菜单/快捷键/条件/错误/所属插件（§3 主表 3.1–3.10、§4 快捷键、§5 条件/空态/错误、§2 插件归属），并诚实列出 §7 未测（工具/审批/提问/停止/403/写操作/账号等）；④ Host「选择工作区目录」明确标为 Host 目录浏览对话框（非浏览器原生 file picker、非手机本地 picker；需 Host 目录接口）；⑤ 脱敏：`30-*` 已删，27/29/31 PNG 打码，全部 `.txt/.json/.html` 二次 sanitize；red 22:03 复扫 strict 正则 **0 命中**（当时 153 文件）、22:09 再扫 **main+repro 301 文件 0 命中**；⑥ 未把“源码推断”写成实测（`已实测`/`已核源码`/`未测` 词表）。
- **已修完并复核（22:08–22:09）**：`inventory.json`（24,856 B，valid JSON；entries 34 / shortcuts 27 / states 8 / gaps 14；46 个证据路径候选 0 缺失；无 token/cookie）已落盘；`repro/` 147 文件 + `repro-manifest.json` 已生成；`tools/inventory/` 仅剩 `README.md run.mjs sanitize.mjs lib/{cdp,inspect,redact}.mjs`（`_*.mjs` 全清）；`docs/native-web-inventory.md` 22:08 版已把 §8 改为真实存在的产物、`C:\Users` 0 处、`directory.browser` 改标“槽位名，RPC 名/合同待 P0-02/P1 核实”；red 复扫 web（main+repro）strict 正则 **0 命中**、`token=`/`dsh-remote-*` 长值 0 命中、60 链接 0 悬空。小提示：`repro/30` 脱敏占位重复（`<default-workspace>default-workspace`，非泄漏，README 已注）。
- **判定**：**功能盘点通过（有保留：仅环境限制）**——原 §8 产物/临时脚本保留项已关闭；不影响 §3 主表可信度。**P0-01 总状态：通过（有保留）**；当前树 §2+clean-room 也于 22:08 通过（§3.3 末）。

---

## 4. P0-02 记录（业务合同）

**状态：通过（有保留）**（终审 2026-12-17 22:05；`docs/native-contracts.md` 22:03:15 / 223,093 B / 1453 行；wire 终批 21:57:07；未实测项明示，不表示全部合同事实已实测）

| 字段 | 内容 |
|---|---|
| **编号** | P0-02（锁定业务合同：HTTP、mux、session 各方法、启动依赖、授权、错误） |
| **提交** | **交付提交 `5998b7c`**（`docs(native): P0-02 lock remote business contracts`，36 文件：`docs/native-contracts.md` + `artifacts/native/P0-02/` + `tools/native-probe/`；基于 `1207010`）；无产品代码由本任务引入 |
| **DSH/SDK 版本** | DSH 0.3.0-rc.3（官方 Windows Desktop 安装 + `%TEMP%\dsh-src-rc3` 源码快照）；Node v24.15.0；隔离实例 3083（请求 3082 被占，portFallback）与 3084（第二隔离 home）；SDK 26.0.0.105 / API 26（环境同 §2） |
| **设备/窗口** | 不依赖模拟器（静态源码 + Node wire 实测）；设备端验证分别归 P0-03（HTTP）与 P0-05（WS） |
| **前提** | 以已安装 0.3.0-rc.3 的生成产物为源（`*/lib/typert.remote-client.js`、`dsh-api-gateway/src/stream-protocol.ts`、session 包等）；隔离 DSH_HOME（`%TEMP%\dsh-native-probe\{home,home-isolation}`、workspace）；仅通过官方配对取得 owner Cookie（只在内存）；prompt 为固定测试串；不触碰 3080–3082 既有实例/真实 DSH_HOME；证据脱敏 |
| **步骤** | ① contract-scout 静态追踪：Web 调用点→生成 descriptor→Gateway→Host 实现/授权/错误；② wire-prober 两批隔离真实请求/响应/帧（21:53:46–21:54:17 首批 79 checks；21:56:29–21:57:07 终批 82 checks）；③ red 四读复核（21:50 → 22:03）并核计数/链接/行号/危险建议/未实测标注；④ 独立泄漏反查（`leaks.md`） |
| **预期/实际** | **预期**：覆盖 HTTP envelope/路径、`/api/remote.mux` 帧与流生命周期、12 个 P0 端点、启动依赖（非 DOM 路径）、授权（owner/Cookie/Origin/Host 栅栏）、错误码、真实脱敏样例、证据状态与源码行号；未实测明确标注；无绕过配对/试写探测。**实际**：`docs/native-contracts.md` §0–§12+附录（含 §4.13 合同登记表、§7 启动依赖、§11 两批 wire 对账、§12 风险/未实测）；wire 终批 **82 checks / 76 pass / 6 info / 0 fail**，`status:"passed"`、`exitCode:0`；`ws-deflate-negotiation` 由首批 fail（探针 inflate 缺陷）→ 修复后 pass；证据含 `run-summary.json`、`README.md`、`FINDINGS.md`、`01..05*.json`、`frame-*.json`、`run-summary.written`（sha256）；未实测清单保留（§11.1 29、31–36；§12.6 #3；FINDINGS §7）。 |
| **测试结果** | **通过（有保留）**。合同主体 + wire 证据通过；**保留（不得写 supported/已实测）**：`workspace/follow` 全链、`observeState`/`observeEvent`、多页 `hasMore`、running cancel、真实 `assistant/message` 完成、tool/审批、`$events`、1001/outbox/maxPayload、deflate context takeover、多会话排序、删除/归档、HTTPS/Secure、配对 deny/expiry、非 owner remoteAccess；源码行号未逐一复读（采信“已核源码”并保留抽查权）。 |
| **脱敏证据路径** | [`docs/native-contracts.md`](native-contracts.md)；[`endpoints-summary.json`](../artifacts/native/P0-02/static/endpoints-summary.json)（149,541 B）、[`error-codes-summary.json`](../artifacts/native/P0-02/static/error-codes-summary.json)（18,436 B）、[`extract-endpoints.cjs`](../artifacts/native/P0-02/static/extract-endpoints.cjs)、[`extract-error-codes.cjs`](../artifacts/native/P0-02/static/extract-error-codes.cjs)；[`artifacts/native/P0-02/wire/`](../artifacts/native/P0-02/wire/)（[`run-summary.json`](../artifacts/native/P0-02/wire/run-summary.json)、[`README.md`](../artifacts/native/P0-02/wire/README.md) 14,635 B、[`FINDINGS.md`](../artifacts/native/P0-02/wire/FINDINGS.md) 38,930 B、`01-pairing.json`、`02-http-boundary.json`、`03-session-http.json`、`04-mux.json`、`05-isolation.json`、`frame-*.json`）；[`tools/native-probe/`](../tools/native-probe/)；[`docs/native-capabilities.md`](native-capabilities.md) §3–§5 |
| **剩余问题** | ① 未实测清单（见“测试结果”）；`workspace/follow` 是 12 个 P0 端点中唯一无 wire 样本者，P0-04 前需补测或按 cwd 分组降级；② 隔离环境无模型 key → 真实 assistant/tool/审批未测（P0-06 前置）；③ wire-prober 已停 3083/3084 并删 owner-url；最终 run 的 credential secret 已纳入 red 22:03 的 93 值反查（0 命中）；④ 无设备侧 WS（P0-05 必测）；⑤ 未做试写探测（隔离 runtime 的 prompt 属合同验证，不是对真实环境的试写） |
| **回退方式** | 纯文档/只读提取 + 隔离探针，无产品代码变更；无需回退；若合同结论与实测矛盾 → 按 §11 裁决以实测为准，未知写能力关闭；wire 实例已停、owner-url 已删；不删除证据。 |

**red 终审记录（22:03–22:05，依据 22:03:15 版）**：C-01（§6–§12 缺）→ **关闭**；C-02（wire 首批计数过时）→ **关闭**（§0/§3.1/§4.13/§11/§12 两批对齐，终批 82/76/6/0）；C-03（149,540→149,541）→ **关闭**（149,540 仅留在修正记录）；C-04/C-08/C-09 → 已关闭；C-10（“同 requestId 可重试/不自动重发（除同 requestId）”）→ **关闭**（grep 0 残留；§4.8/§4.13/§12.1/§12.5“P0 不得自动重发、仅用户显式重试/回读确认后”一致）；C-07 行 3 绝对路径 → 已移除（`C:\Users` 0 命中）。`§11.1#30` 同 requestId 幂等已实测并明记“幂等≠自动重发许可”。终审发现的最后 2 处残留（1394/1397）已由 contract-scout 22:03:15 修掉。**证据可复核性**：`run-summary.json` 与 `README.md` 的实例/时间/计数一致（3083/3084、21:56:29–21:57:07、82 checks）；`written` 含生成文件 sha256；red 24 次泄漏反查 0 命中。**保留：未实测清单；行号未逐一复读源码。**

---

## 4A. P0-03 记录（认证与 HTTP）

> 首审 2026-12-17 21:56–21:59；**终审 22:04–22:07**（lead 已补 `artifacts/native/P0-03/README.md` 21,329 B、`hilog-excerpt.txt` 50 行、B4 复测/离开/退出/模式切换证据；`docs/native-capabilities.md` 22:03）。**状态：部分通过（有保留）——不得标 P0-03 整体通过**；终审结论见 §4A.2，未测缺口保留。复核方式：red 逐份读 UI dump/截图/README/hilog、hdc 只读核安装包、复跑单测、文本泄漏扫描；设备操作由 lead 执行。

| 字段 | 内容 |
|---|---|
| **编号** | P0-03（认证与 HTTP；映射 T1 子集） |
| **提交** | **交付提交 `e232887`**（`feat(native): P0-03 protected credential store, HTTP probe and self-check`，65 文件：修改 `pages/Index.ets`、`services/AppPreferences.ets`、`views/SettingsSheet.ets`、`views/WorkspaceView.ets`；新增 `core/protocol/`、`core/connection/`、`services/{CredentialStore,NativeHttp,NativeSessionSdk}.ets`、`workspace/`、2 个新单测、`docs/native-platform-spike.md`、`artifacts/native/P0-03/`；基于 `1207010`）。HAP 见 §3.4：**最终 B4 `D250EE0D…` / 1,678,942 B / 21:55:01.99**；B4 证据自 21:55:03 起；早期证据属 B1/B2（`EF7D917E…` 21:51:36 等，见 `P0-03/README.md` §2）；设备 `updateTime=21:55:01.833` |
| **DSH/SDK 版本** | DSH 0.3.0-rc.3；隔离实例 `http://2.0.1.3:3090`（监听 PID 34072）；SDK 26.0.0.105 / API 26；CLT 26.0.0.865；hvigor 6.26.9；Node 24.15.0（pre-activate）；其余同 §2 |
| **设备/窗口** | 模拟器 `dsh_remote_api26`（PHEMU-FD00，HarmonyOS 7.0.0(26.0.0)/API 26，1320×2232@480dpi ≈ 440×744 vp）；窗口：原生工作台（标题「原生工作台」，2.0.1.3:3090）与连接页；截图状态栏设备时间 09:51/09:52（与宿主 +8 时区不同，记录用宿主时间） |
| **前提** | 隔离 DSH_HOME 的 3090 实例（由 lead 启停；与旧 3082/3081 隔离）；设置中切到「实验性原生工作台」；官方配对成功（`ui-10/12`，配对码 NDY3 KE9F 已消耗——见剩余问题）；凭据存 ASSET（`persisted=true` 来自 lead 回执）；只做只读 `HEAD /`、`session/list`；无真实用户数据；未挂完整 Web 页 |
| **步骤** | lead 21:48–21:57：连接页填 `2.0.1.3:3090` → 申请配对/等待批准（ui-05..12）→ 原生 ready（ui-13/14、p03-03）→ 杀进程冷启动（p03-02，UI 见 ui-*）→ 故障注入跨站 HEAD 403（ui-15、p03-04）→ 恢复校验（ui-17）→ 触发 401（ui-18、p03-05）→ 重新配对（ui-19、p03-06）→ 切回官方 Web 工作台（ui-20..22、p03-08/09）。red：审读 ui/截图、`hdc bm dump`、`hidumper`、单测、泄漏扫描 |
| **预期/实际** | 逐项见 §4A.1。**预期**：HEAD 200、session/list 200、冷启动读回凭据、401 停止重试回失效/重新配对、403 提示信任问题且不循环/不清凭据。**实际**：上述主路径在 UI 观察成立；但 401 触发方式、冷启动 persisted 的独立证据、403 后“未清凭据”的直接证据、以及 AUTH-05–08 尚未齐 |
| **测试结果** | **部分通过（有保留）**：终审后 AUTH-01/02/03/04/07 **已实测**（hilog+UI+B4）；AUTH-05 设备端未测（单测+wire 旁证）；AUTH-06 未测；AUTH-08 hilog 已核、Preferences 未独立核；Asset 边界/`persisted=false`/http 错误码未测。**不得写 P0-03 整体通过**；详见 §4A.2。 |
| **脱敏证据路径** | `artifacts/native/P0-03/ui-13-native-ready.txt`、`ui-14-devtools.txt`、`ui-15-fault403.txt`、`ui-16-scrolled.txt`、`ui-17-before-401.txt`、`ui-18-after-401.txt`、`ui-19-ready-again.txt`、`p03-02-coldstart.jpeg`、`p03-03-ready-fixed.jpeg`、`p03-04-fault-403.jpeg`、`p03-05-401-connect.jpeg`、`p03-06-repaired-ready.jpeg`、`p03-08/09`（web 回退）、`ui-20..22`；`spike/device-verification-matrix.md`（作者：platform-spike，含 lead 回执回填）；`spike/sdk-facts.json` 等；`docs/native-platform-spike.md` |
| **剩余问题** | **终审后仍保留**：① AUTH-05 同主机不同端口**设备端**未单独实测（仅单测 alias/origin 比对 + wire 05-isolation）；② AUTH-06 跨源 3xx 未测；③ Asset 边界（24000002/OVERWRITE/卸载清除/锁屏首次解锁）未测；④ `persisted=false` 内存降级路径未触发；⑤ http 超时/断网错误码未在设备触发（P0-07）；⑥ AUTH-08 的 Preferences 内容未独立核（shell 无法读 app prefs；hilog 50 行已核无 Cookie/token）；⑦ README `spike/docs-sources.md:82` 仍有一处环境路径 `C:\Users\sun\...`（低）；⑧ 22:05 查 3090 仍监听 PID 34072（待 lead 确认已停）；⑨ 已解决：冷启动 hilog 21:51:17.676 `loaded persisted=true`（p03-02 仅过渡帧，README 已注明）；401 触发方式已写清（新 DSH_HOME p03b 同端口 3090 重启）；403→恢复 `ui-28→ui-30` 同 loginTag；B1/B2/B4 构建已绑定；`ui-12` 配对码已脱敏；README 已补；HAP B4 已确认最终（源码 21:54:52 后未改，22:05 核对） |
| **回退方式** | 设置 → 工作台模式 → 「官方 DSH Web 工作台（默认）」（`workspaceMode` 默认 `web`）；或 revert 本次提交；退出本机登录只清本机凭据、不撤销电脑端记录；不删除证据。P0 阶段默认保持 Web |

### 4A.1 逐项核对（red，依据 21:56–21:59 落盘文件）

| ID | 检查 | 实测观察（脱敏） | 判定 |
|---|---|---|---|
| AUTH-01 冷启动恢复 | `p03-02-coldstart.jpeg`（21:51:23）是**过渡帧**：「原生链路已连通 / 受保护凭据 校验中… / HEAD 等待中… / session/list 等待中… / 正在校验…」；`ui-13`（21:51:48）/`ui-14`/`ui-17` 显示「已从受保护存储读取」+ HEAD 200 + session/list 200；lead 回执：21:50:52 配对批准后 save `persisted=true`，21:51:17 杀进程冷启动 load `persisted=true` | **部分/间接** — 需 README 时间线/日志/最终态截图；`p03-02` 本身不能证明 persisted |
| AUTH-02 `HEAD /` | 带凭据：`HEAD /` → HTTP 200；`session/list` → HTTP 200·0 个会话；104 ms；origin `http://2.0.1.3:3090`（ui-13/14/17、p03-03）；无凭据设备端 401：**未测**（wire Node `http-head-root-no-cookie` 401 pass，仅作合同旁证） | **部分** |
| AUTH-03 401 失效 | `ui-17`（21:55:20）ready → `ui-18`（21:55:26）回连接页，提示「登录状态已失效，请重新申请配对以继续。」，地址 `2.0.1.3:3090` 与最近连接保留 → 重新配对 → `ui-19`（21:55:51）ready，登录隔离标识 `5f4638950e64 · 代次 3`（此前 `1e65e3400f3c · 代次 1`）；`p03-05/06` 对应截图 | **部分** — UI 行为已实测；401 触发方式、是否符合“停止重连/无循环”（无重试计数/服务端日志）待补 |
| AUTH-04 403 分流 | `ui-15`（21:52:45）/`p03-04`：注入 cross-site（不带 Cookie）HEAD → HTTP 403 → 「访问被拒绝」「DSH 拒绝了这次访问（信任或来源校验失败）」/「未完成」/「已停止自动重试」；文案「不会自动循环配对，也不会清除凭据」；`ui-17` 同 login tag `1e65e3400f3c` 仍「已从受保护存储读取」→ 间接说明 403 后凭据仍在；`ui-15` 第一行「未找到该地址的凭据」是故障分支**故意不加载凭据**（matrix 已说明），不能单凭该行证明“未清凭据” | **部分** — 403 分类与不循环已实测；未清凭据=间接（需 lead 写明 ui-15→恢复正常→ui-17 的顺序） |
| AUTH-05 同主机不同端口 | 设备端**未测**；wire Node：3083 主实例 Cookie 到 3084 端口 → 401（`isolation-same-cookie-other-port-*`）、错误 Origin 403 等，6 项 pass | **未查（设备）**；合同旁证已实测 |
| AUTH-06 跨源重定向不带凭据 | **未测**（platform-spike 矩阵 H-D 待测；`maxRedirects:0` 为源码设计） | **未查** |
| AUTH-07 退出/离开/退出登录/撤销 | 仅见设置页 UI（ui-03/04：「工作台模式」「仅清除地址记录，不会退出当前会话」等文案）；未做实际操作/重启验证 | **未查** |
| AUTH-08 凭据暴露面 | artifacts 文本扫描：P0-03 未见 `dsh-remote-*=`/token 值、owner token（已知 70 个秘密值反查 0 命中，见 §5）；设备 hilog/Preferences/本地存储检查未做；ui-13 文案称 Cookie 不进页面状态/URL/日志（方向与源码一致） | **部分/未查**（设备侧） |

**与 lead 确认点**：① 冷启动时间线与 persisted=true 的来源；② 401 如何触发；③ 403 后“恢复正常校验”的顺序证据；④ 最终 HAP 与证据按构建绑定；⑤ `ui-12` 配对码脱敏。已消息 lead（21:56）。**（以上已由 §4A.2 终审解决；最终状态：部分通过（有保留）。）**

### 4A.2 终审补充（red，22:04–22:07；lead README + hilog 50 行 + B4 证据）

**新证据核对**
- `artifacts/native/P0-03/README.md`（22:04:46，21,329 B，188 行）：构建绑定 B1/B2/B3/B4、时间线、401 触发方式、清理记录、未证清单齐全。我核了 §8 索引列出的 31 个文件 **全部存在**；声称已删的 `p03-09-web-tap-field.jpeg`、`ui-23-picker-dialog.txt`、`now*.jpeg`、`Screenshot_*`、`p03-08` 等 **均不存在**；`ui-12-pairing-wait.txt` 已为 `<pairing code redacted>`；P0-03 目录 49 个文件（根 41 + spike），无真实目录列表残留（仅 `spike/docs-sources.md:82` 一行环境路径，低）。
- `hilog-excerpt.txt` 50 行（21:48:49–22:01:07，设备持久化日志汇总）已核关键行：21:50:52.962 `credential saved … persisted=true` → 21:50:53 ready；**21:51:17.676 `credential loaded … persisted=true` → 21:51:17.753 ready**（新 PID 29928）；21:52:40 forbidden 403；21:55:19.903 `phase=unauthorized head=401` → 21:55:21.365 `credential cleared` → 21:55:38.997 saved persisted=true → 21:55:39.917 ready；21:55:56.744 `remote cookie injected before navigation`；21:59:01 forbidden → 21:59:25 ready；22:00:30.555 cleared on local logout → 22:00:40 Ability onCreate（新 PID 2830）→ 22:01:06.805 saved persisted=true → 22:01:07.718 ready。日志只含 origin/阶段/状态码/persisted 布尔（grep 无 Cookie/token/配对码）。
- B4 绑定：HAP `D250EE0D…`/1,678,942 B/21:55:01.99，`updateTime=21:55:01.833`；源码 latest 21:54:52；22:05 复查 HAP/源码未变 → 当前无“HAP 旧于源码”。B1/B2 证据（p03-01/02、ui-13..15、p03-03/04）与新结论分开；B4 证据自 21:55:03 起。

**逐项终审**
| ID | 终审判定 | 依据 |
|---|---|---|
| AUTH-01 冷启动 | **已实测**（此前“间接”已解除） | hilog 21:51:17.676 `credential loaded … persisted=true`+新 PID+ready；`ui-17`（B4 冷启动 ready）；README 注明 `p03-02` 仅过渡帧 |
| AUTH-02 `HEAD /` | **已实测**（200 与 401 均设备实测） | ui-13/17/19/40：HEAD 200、session/list 200·0；hilog 21:55:19.903 401；origin 3090 |
| AUTH-03 401 | **已实测（UI+hilog）**；无重试计数 | 触发=停 p03 → 新 `DSH_HOME=p03b` 同端口 3090 重启（新签名密钥）；401→1.4s 清凭据→连接页「登录状态已失效…」→重配对（5f4638950e64 代次 3）；hilog+ui-17→18→19 |
| AUTH-04 403 | **已实测**（含 403 后恢复） | B4 `ui-28`(21:59:01 forbidden) → “恢复正常校验” → `ui-30`(21:59:25 ready，同 loginTag `5f4638950e64`/代次 7，已读取)；hilog forbidden→ready；B2 ui-15 为首次注入；未清凭据=同 loginTag+后续 ready |
| AUTH-05 同主机不同端口 | **部分/设备未测** | 单测 alias 按 origin hash + origin 精确比对；wire `05-isolation.json` 同 Cookie 换端口 401/403；设备无多 origin 入口、shell 无法写 prefs |
| AUTH-06 跨源 3xx | **未测** | `maxRedirects:0` 为源码设计；3xx 未触发 |
| AUTH-07 退出/离开/撤销 | **已实测（本地退出/离开）**；Host 撤销未测 | 离开→继续（ui-31..33，代次 9，loginTag 不变，hilog 无 cleared）；退出→`credential cleared`→冷启动停连接页（ui-37/38）→重配对 ready（5b5499bd0727 代次 1）；Host 撤销设备未测（401 是新 DSH_HOME） |
| AUTH-08 暴露面 | **hilog 已核 / Preferences 未独立核** | 50 行 hilog 无 Cookie/token/配对码；README 称 Preferences 仅非敏感偏好（red 未独立读沙箱） |
| 模式切换（附加观察） | **已实测** | 原生→Web：`remote cookie injected before navigation`、ui-22/p03-07；Web→原生：确认框、代次 7、ready（ui-25/26、p03-10）；ArkWeb `clearAllCookiesSync` 为全局清（README 已记） |

**审 `docs/native-capabilities.md`（22:03，27,014 B，184 行）**：§6 回填与 README/hilog 一致、§7 缺口诚实（设备端端口隔离/3xx/Asset 边界/P0-05 全待测）；抽查 §0–§2 的 web 摘要与合同登记表来源链接存在。**小项**：§1 行 34 写“3090/3091（P0-03 设备）”，3091 未见证据（建议注明“计划/未用”，当前设备只走 3090）；§6 行 153 冷启动证据引“ui-17”可补 hilog 时间；其余无阻断。

**终审结论：P0-03 部分通过（有保留）**——核心链路（保存/冷启动/HEAD/session-list/401/403/离开/退出/重配对/模式切换）已实测；**AUTH-05 设备端、AUTH-06、Asset 边界、persisted=false、http 错误码、Host 撤销未测**，不得写全通过。`docs/native-capabilities.md` §6–§7 与本结论一致。**可以提交 P0-03 记录（如实保留缺口）。**

---

## 4B. P0-04 记录（会话只读）

> 复核 2026-12-17 22:44–22:49（red-verifier）；交付 [`artifacts/native/P0-04/README.md`](../artifacts/native/P0-04/README.md)（22:42:12，33,877 B）。**状态：部分通过（有保留）**——核心只读列表/多页历史证据充分、可独立复算；但 `verification-plan §2` 的通过条件要求 **DATA-01–07 全部已实测**，其中 **DATA-05 的“经官方 Web UI 删除”在 rc.3 不可构造**（无删除入口 / 合同无 `session/delete`，仅 `workspace/archive*`）、**DATA-06 的“list 最近消息文本”字段在 rc.3 不存在** → 两项只能替代验证；另有设备错误路径等未测。**P0-03 保持部分通过（不升级）。** 独立复核记录/脚本：[`review.md`](../artifacts/native/P0-04/red-audit/review.md)、[`consistency-checks.txt`](../artifacts/native/P0-04/red-audit/consistency-checks.txt)、[`leak-audit-p04.txt`](../artifacts/native/P0-04/red-audit/leak-audit-p04.txt)。

| 字段 | 内容 |
|---|---|
| **编号** | P0-04（会话只读；映射 T2 前半 / DATA-01…09） |
| **提交** | **交付提交 `f153d1c`**（完整 `f153d1c8d986bf8165f5903ad660040591e58763`，`feat(native): P0-04 read-only session list and history`，2026-12-17 22:49:44 +0800，父 `9dd143f`；`git show --stat f153d1c`：**141 files changed, 54,767 insertions(+), 34 deletions(-)**，含 `docs/native-acceptance.md` §4B 73 行、`docs/native-capabilities.md`、`history.ts`、`history.test.ts`、`artifacts/native/P0-04/`、`tools/native-p04/` 等；**提交后工作树 clean：`git status --short` 0 行 / `-uall` 0 项**（red 22:49:54 复核））。**docs 回填提交 `60af004`**（完整 `60af004ba27aabc1ca884ab93888f801e76d5b84`，`docs(native): record P0-04 delivery commit and review`，22:50:36 +0800；5 files changed, 17 insertions(+), 14 deletions(-)：README §2/红队结论、capabilities §6.1、workspace P0-04 注记（仍 `[ ]`）、acceptance §4B、red-audit review.md；提交后 clean）→ **P0-04 收尾完成**。复核时（commit 前）曾为 `HEAD=9dd143f` + `git status --short` 7 行 / `-uall` 139 项（3 files +885/−27）→ 该 Must-fix 已关闭。最终 HAP **`7C96BDB8…`** / 1,841,052 B / 22:27:37.596；设备 updateTime **22:27:40.223**；构建史 22:20:25 `E662…` 1,839,985 B → 22:24:07 `689D…` 1,840,112 B → **22:27:37 `7C96…`**；全部设备证据来自最终 HAP |
| **DSH/SDK 版本** | DSH `@deepseek-ai/dsh-desktop 0.3.0-rc.3`；隔离实例 `http://2.0.1.3:3092`（`%TEMP%\dsh-native-p04`，PID 26956 在线）；空列表演示 3093（`dsh-native-p04-empty`，已停+删）；HarmonyOS SDK 26.0.0.105 / API 26；CLT 26.0.0.865；hvigor 6.26.9；Node v24.15.0 |
| **设备/窗口** | 模拟器 `dsh_remote_api26`（PHEMU-FD00 / Pura X View，HarmonyOS 7.0.0(26.0.0)，API 26，1320×2232@480dpi）；`hdc 127.0.0.1:5555`；unsigned debug HAP；原生「会话（只读）」列表页 +「会话历史」页 |
| **前提** | 隔离 `DSH_HOME=%TEMP%\dsh-native-p04\home`；真实模型（本机 provider `np` / `vigo-dsv41-flash`，`reasoningEffort low`，`defaultPreset read-only`；**8 轮真实 prompt，可能计费**；key 仅存 `%TEMP%` 隔离 home、未打印/未入库）；测试目录 `%TEMP%\dsh-p0-test\native-p04\{a,b}\same-name`（含 `notes.txt`，nonce `alpha-nonce-7f3a`/beta）；6 夹具（S_BLANK/S_MULTI/S_TOOL/S_B + 已删 S_DEL/S_DEL2）+ 1 个既有 smoke；未碰 3080/3082 或真实用户数据；red 不操作模拟器、未重启/写 3092、未用 Edge 打开会话 |
| **步骤** | ① agent（p04-fixtures，22:24–22:30）：在隔离 Host 用官方 RPC 建 5 夹具（真实模型 7 轮 + smoke 1 轮）、分页 39 checks、Host 真相、删除 S_DEL（停 Host→删 2 文件→重启）、post-Web end-seed 调查、只读证明；Web 对照 73 checks（headless Edge）；S_DEL2 设备删除演示（停 Host→删 2 文件→重启）；空 profile 3193/3093。② lead 22:27:41 起在最终 HAP：冷启动→5 条列表→S_MULTI 第 1 页 22 事件→加载更早 46 事件（2 页到底）→S_TOOL 19→27→S_BLANK 空态→S_DEL2 陈旧行 `session/not-found`→刷新 5 条→3093「暂无会话」→回 3092 恢复 5 条（`ui-01..12`、`p04-01..11`、hilog 53 行）；③ 22:40 设备只读复测 5 文件 0 变化；④ red 22:44–22:49：47 测、HAP/设备绑定、JSON 自洽复算、dump/截图抽查、代码/只读审计、泄漏审计（脚本见 red-audit）。 |
| **预期/实际** | 逐项见 §4B.2。**预期**：DATA-01–07 全部已实测 + DATA-08 ≥1 多轮 + 1 工具会话 + DATA-09 有请求清单；只读、不产生写 RPC。**实际**：DATA-01/02/03/04/07/08/09 已实测；**DATA-05 以 Host 存储删除替代官方 Web UI 删除**（list 不含、events `session/not-found`、UI 陈旧行处理、不复活）；**DATA-06 以 updatedAt/顺序 + events/Web 气泡替代 list 最近消息**；Web 打开冷会话由 Host 追加 `session/end-seed {}`（非 native 写）；设备端只测了 `session/not-found` 一种错误 UI。 |
| **测试结果** | **部分通过（有保留）**。独立复跑 **47/47 pass**（0 fail，exit 0，0.23s）；HAP `7C96…`/1,841,052 B/22:27:37.596 与 `updateTime 22:27:40.223` 独立核对一致；增量 build exit 0（33 tasks：15 executed/18 up-to-date，HAP 未变）；pagination **39/39**（red 从 seqRange 重算 18 个 full/turnWindow 并集，0 重 0 漏）；web-compare **73/73**（9 area，list.order=当前 list 顺序）；post-web 18/18、host-truth 7/7、delete 16/16 + del2 12/12、empty 6/6、readonly 10/10（13 读=1 list+12 events）；设备只读 5 文件 0 变化。**不写“通过”**：DATA-05/06 原文条件未完全满足 + 设备错误 UI 等未测。 |
| **脱敏证据路径** | [`README.md`](../artifacts/native/P0-04/README.md)、[`fixtures/findings.md`](../artifacts/native/P0-04/fixtures/findings.md)、[`fixtures-manifest.json`](../artifacts/native/P0-04/fixtures/fixtures-manifest.json)、[`pagination-checks.json`](../artifacts/native/P0-04/fixtures/pagination-checks.json)、[`host-truth.json`](../artifacts/native/P0-04/fixtures/host-truth.json)、[`post-web-state.json`](../artifacts/native/P0-04/fixtures/post-web-state.json)、[`readonly-proof.json`](../artifacts/native/P0-04/fixtures/readonly-proof.json)、[`delete-check.json`](../artifacts/native/P0-04/fixtures/delete-check.json)、[`delete-check-del2.json`](../artifacts/native/P0-04/fixtures/delete-check-del2.json)、[`empty-profile-check.json`](../artifacts/native/P0-04/fixtures/empty-profile-check.json)；`web/`：[`web-compare.md`](../artifacts/native/P0-04/web/web-compare.md)、[`web-compare.json`](../artifacts/native/P0-04/web/web-compare.json)；`device/`：[`ui-01..12`](../artifacts/native/P0-04/device/)、[`p04-01..11`](../artifacts/native/P0-04/device/)、[`readonly-device-check.json`](../artifacts/native/P0-04/device/readonly-device-check.json)、[`hilog-excerpt.txt`](../artifacts/native/P0-04/device/hilog-excerpt.txt)；代码 [`history.ts`](../app/entry/src/main/ets/core/protocol/history.ts)、[`history.test.ts`](../tests/unit/history.test.ts)、[`NativeSessionSdk.ets`](../app/entry/src/main/ets/services/NativeSessionSdk.ets)、[`NativeWorkspacePage.ets`](../app/entry/src/main/ets/workspace/NativeWorkspacePage.ets)；red：[`review.md`](../artifacts/native/P0-04/red-audit/review.md)、[`consistency-checks.cjs`](../artifacts/native/P0-04/red-audit/consistency-checks.cjs)、[`leak-audit-p04.cjs`](../artifacts/native/P0-04/red-audit/leak-audit-p04.cjs)、[`build-check.txt`](../artifacts/native/P0-04/red-audit/build-check.txt)、[`device-facts.txt`](../artifacts/native/P0-04/red-audit/device-facts.txt)、[`unit-tests.txt`](../artifacts/native/P0-04/red-audit/unit-tests.txt) |
| **剩余问题** | **必须保留（不写成已满足）**：① **DATA-05**：rc.3 无官方 Web UI 删除入口、无 `session/delete` → 只能 Host 存储删除+重启+设备陈旧行 not-found 替代；② **DATA-06**：`session/list` 无最近消息文本 → updatedAt/顺序 + events/Web 气泡替代，非 list 字段对照；③ Web 打开冷会话 Host 追加 `session/end-seed {}`（S_MULTI 44→45、S_TOOL 25→26、S_BLANK 3→4；非消息、不改消息数/title/updatedAt；22:25 readonly 为 pre-Web 基线，当前以 manifest/post-web-state 为准）；④ S_B 未在 Web 正文打开；Web 相对时间/未读/动态状态未对照，Web 单列表隐藏 S_BLANK 而原生显示；⑤ 设备端错误路径只测 `session/not-found`：`gateway/bad-request` / `gateway/arguments-invalid`、401/403/网络错误/超时、`agent-busy`、`throughSeq` 越界 UI 未在设备构造；⑥ 未测：subagent/side/rewind、附件 image/file、workspace/follow（P1）、归档/置顶、todo/subagent 事件渲染、`surfaceOp:'replace'` 重排；`turnWindow` 仅 Node、App 固定每页 6；⑦ 环境：模拟器非真机/unsigned/单模型单实例；本机 provider 8 轮 prompt 可能计费；⑧ 低：`ui-07/08`+`p04-07` 的 `C:\Users\sun\AppData\Local\Temp\...\notes.txt` 测试路径（red 裁定可接受，非秘密）；`%TEMP%\dsh-native-p04`、`dsh-p0-test` 待最终清理；⑨ **已关闭**：复核时的“交付 commit 尚未创建”已由 `f153d1c` 收口（22:49:44，141 files/+54,767/−34，status clean；见 §4B.3）；待 lead docs 回填 commit |
| **回退方式** | 只读页不改写任何会话/文件、不提供写 RPC；设置 → 工作台模式 →「官方 DSH Web 工作台（默认）」（`workspaceMode` 默认 `web`），或 revert P0-04 提交；P0 阶段默认保持 Web；`%TEMP%\dsh-native-p04` 仅隔离测试 runtime，可整目录清理（含 owner-url/隔离凭据，均在仓库外） |

### 4B.1 独立复核（red，22:44–22:49；只读，未重启/写 3092、未用 Edge）

- **单测/构建/绑定**：`node v24.15.0`；`node --test tests/unit/*.test.ts` → **tests 47 / pass 47 / fail 0 / skipped 0，exit 0，wall 0.23s**（39 + `history.test.ts` 8 test；`unit-tests.txt`）。HAP **1,841,052 B**、mtime **22:27:37.5966872**、SHA-256 **`7C96BDB8A59A83A6E7AE1B38870373B6CB4DB81C1B3135E20014952F4963E8E5`**、最新源码 mtime 22:27:25 < HAP；`Invoke-HarmonyBuild.ps1 -Unsigned` 独立增量 build：exit 0、`BUILD SUCCESSFUL in 1 s 634 ms`、33 tasks（15 executed/18 up-to-date）、**build 前后 HAP 未变**（`build-check.txt`；非 clean-room）。`hdc bm dump`（只读）：versionName 0.1.0 / versionCode 1000000 / appSignType none / debug；**installTime 1797515339464 = 21:48:59.464**；**updateTime 1797517660223 = 22:27:40.223**（=HAP mtime+2.6s）；3092 listen PID 26956、3093 无监听（`device-facts.txt`）。
- **设备/截图抽查**：`ui-01` 5 条（S_B→S_TOOL→S_MULTI→S_BLANK→smoke；a/b 同名 cwd 并列不合并；S_BLANK「空对话」徽标）；`ui-02`「事件 22 · 用户 3 · 助手 3 · 工具 0 · 隐藏 16」+「加载更早消息」→ `ui-03`「事件 46 · 用户 4 · 助手 4 · 工具 0 · 隐藏 38」「已到最早：共 2 页、46 条事件」；`ui-04` 6 条（含 S_DEL2）→ `ui-05`「会话不存在或已被删除（session/not-found）」→ `ui-06` 刷新 5 条；`ui-07` 19 事件/1u/1a/工具 2 → `ui-08` 27 事件；`ui-09` S_BLANK 5 事件空态；`ui-10` S_B 21 事件；`ui-11` 3093「暂无会话」；`ui-12` 回 3092 恢复 5 条。截图 `p04-07` 显示工具结果（含 nonce 与测试绝对路径）、`p04-11` 显示 3093 空列表，与 dump 一致。`hilog-excerpt.txt`（53 行日志+4 行注释）时间线与 README 一致（22:27:42.454 list 5 → 22:27:51 events 22 → 22:27:55 older 46 → 22:28:28 list 6 → 22:29:00.976 `native history failed: phase=protocol-error status=200` → 22:29:07 list 5 → 22:29:13 events 19 → 22:29:24 events 27 → 22:29:54 events 5 → 22:30:05 events 21 → 22:30:50 list 0（3093）→ 22:31:52 list 5 → 22:40:27–44 只读复测）。`readonly-device-check.json`：5 文件 before/after sha256/size/mtime 全同、changedFiles=[]。
- **分页独立复算**：`pagination-checks.json` 39 = 14 full（maxMessages 1..12/22/50）+ 4 turnWindow-full + 20 boundary（11 error + 9 ok）+ 1 exhaustive；summary 39/39/[]。red **不依赖作者 union 字段**，从每页 `seqRange` 重算 18 个 full/turnWindow 的 0..44：无重、无漏、每页 oracleMatch=true、HTTP 200、末页 hasMore=false、首请求省略 throughSeq、后续 throughSeq=44、recordCount 与 seqRange 一致、总和 45；`maxMessages=6` → `[24,44]`（21 条）+ `[0,23]`（23 条），pre-Web cursor 44；Web 后 46 事件/cursor 45（设备第 1 页 22 条 = 24..45）。11 个 error 期望的 `actual.error.code` 与期望一致。
- **Web/清单独立复算**：`web-compare.json` 73/73（byArea：identity 11、order 10、cwd 5、S_MULTI 10、S_TOOL 16、S_BLANK 9、host-state 8、network 3、manifest 1；每 area pass=total、fail=0）；`list.order.actual` 逐项等于 `session-list-current.json` 5 个 id 顺序、`list.count.actual=5`。`fixtures-manifest.json`：6 labels，`eventCount == eventCursor+1` 全真；S_MULTI 46（endSeed delta 1，44→45）、S_TOOL 27（25→26）、S_BLANK 5（3→4）、S_B 21（delta 0）；消息数 4u/4a、1u/2a、0/0；current list 5 = 4 present + 1 smoke、无重复。`post-web-state.json` 18/18 pass；`host-truth` 7/7；`delete-check` 16/16；`delete-check-del2` 12/12；`empty-profile-check` 6/6。`readonly-proof` 10/10：**13 次 RPC 读 = session/list ×1 + session/events ×12**，全部 HTTP 200/ok/白名单；3 目标（6 文件）+5 共享文件+delayed 快照 sha/size/mtime 全同。全部断言见 `consistency-checks.txt`（54 行，**ALL ASSERTIONS PASSED**）。
- **代码/只读承诺**：`NativeSessionSdk.ets` 仅 `listSessions()`→`session/list`、`eventsPage()`→`session/events`（`probe()` 为 P0-03 HEAD+list）；`NativeWorkspacePage.ets` RPC 调用点仅 351/471/531（list/events）；全 app `ets` grep 无 `session/prompt|cancel|control|create|delete` 等写方法调用。`history.ts` 严格校验页/事件形状、seq 严格递增、surfaceOp（append/replace）/sourceEventSeqs 类型，非法返回 null；`planOlderPage` 停止条件；`mergeOlderRecords` 校验 older<beforeSeq、递增、不重叠，否则原窗不动；`extractHistoryView` 只显示 `source.kind==='user'`（过滤 runtime-context/skill-catalog/time-context 注入，只计数），未知块占位、控制/未知事件隐藏、replace 安全降级。`history.test.ts` 8 test 覆盖畸形拒绝/注入过滤/未知块/tool error/replacement/分页停止/合并拒绝/循环无重漏。观察（低，非阻断）：`parseSessionEventsPage` 未校验 `seq<=cursor`；`NativeSessionSdk.call()` 为 public 通用封装（当前无写调用）；`tools/native-p04/*.mjs` 是夹具/证据工具（会通过 owner RPC 创建/prompt 或停 Host 删隔离存储），**不属于 App 运行路径**。`session/end-seed` 见 `post-web-state.json` 18/18、manifest endSeed、`findings.md §5`；S_B 未受影响。

### 4B.2 DATA-01…09 逐项（red）

| ID | 判定 | 依据（red 复核） |
|---|---|---|
| DATA-01 空列表 | **已实测** | 3193 空 profile `{items:[]}` 6/6；设备 `ui-11`/`p04-11`「暂无会话」；`ui-12` 回 3092 后 5 条；3093 已停 |
| DATA-02 两目录同名 | **已实测** | S_B（b\same-name）与 S_MULTI/S_TOOL/S_BLANK（a\same-name）sessionId/cwd/workspaceId 不同（manifest）；`ui-01` 两条同名 cwd 并列；Web b→a→未分组、不按名字合并（73/73 cwd/order） |
| DATA-03 分页边界 | **已实测** | 39/39（red 独立复算）；设备 S_MULTI 22→46（2 页到底）、S_TOOL 19→27；throughSeq 越界→`gateway/bad-request`；turnWindow 仅 Node（App 未用） |
| DATA-04 空对话 | **已实测** | S_BLANK blank=true、0 user/0 assistant、初始 4+end-seed 1=5 事件；`ui-09` 空态；Web `web-blank` 0 聊天节点；无假消息 |
| **DATA-05 已删除会话** | **部分 / 替代** | rc.3 无 Web 删除入口、合同 §4.1–4.11 **无 `session/delete`**（仅 `workspace/archive*`）；以“停 Host→删隔离存储 2 文件→重启”构造。结果全对：list 不含（delete-check 16/16、del2 12/12、`ui-04/06`）、events HTTP 200 `session/not-found`（`ui-05`；hilog 22:29:00.976）、陈旧行点开→not-found→返回刷新 5 条、不复活；**但“经官方 Web UI 删除”前置步骤不可执行** |
| **DATA-06 最近消息/顺序** | **部分 / 替代** | `session/list` 无最近消息文本字段；已验证 updatedAt/lastPromptAt/顺序与 Host truth/Web 一致，并以 `session/events` 最后消息（S_MULTI 最后 human「收到四」→assistant「收到四」；S_TOOL 最终回答含 nonce）+ Web 气泡逐字对照；**非 list 字段级“最近消息”对照** |
| DATA-07 history 内容与顺序 | **已实测** | S_MULTI 4+4 逐字一致；S_TOOL 工具调用/结果/思考/回答；事件计数与 Host/Web 一致；未知块/replace 安全降级有单测 |
| DATA-08 与 Web 一致 | **已实测** | 73/73；S_MULTI + S_TOOL + S_BLANK（满足 ≥1 多轮 + ≥1 工具）；S_B 仅列表/hover 未开 Web 正文（保留） |
| DATA-09 只读性 | **已实测（带时间点说明）** | 13 次纯读前后目标/共享/延迟快照不变；设备只读 UI 前后 5 文件 0 变化；**Web 打开冷会话由 Host 追加 `session/end-seed {}`**（44→45/25→26/3→4；非消息、不改消息数/title/updatedAt；22:25 readonly 为 pre-Web 基线；非 native 写，源码 `dsh-session-store/src/index.ts:271-281` 已定位） |

### 4B.3 泄漏审计、发现与状态建议（red）

- **泄漏审计（独立，22:46 初扫 / 22:49 终扫；`leak-audit-p04.cjs` → `leak-audit-p04.txt`）**：仓库文本文件 **502 → 505**（终扫含 red-audit 终稿；排除 .git/node_modules/entry-build 等；含 acceptance 与 P0-04 全部文本）；从 `%TEMP%\dsh-native-p04`（owner token、隔离 `.credentials.yaml` 的 secret/cookie fingerprint/deviceId）、`dsh-remote-e2e*`、用户 `.dsh/.credentials.yaml` 的 `refs.NP_API_KEY` 等加载 **139 个去重秘密值**（credential-secret 9、cookie-fingerprint 62、deviceId 60、anonymous-user-id 3、owner-token 3、generic 2）→ 字面量命中 **0**。P0-04 文本 **100 → 103** 个的高风险模式（`sk-…`/`Bearer …`/`dsh-remote-*` 长值/`token=` 值/pairing code/apiKey 赋值/Cookie header）**0 命中**；`hilog` 53 行无 Cookie/token/配对码；作者 `fixtures/leak-scan.json` 32 文件/50 字面量/0 与 `web/leak-scan.json` 54 文本/0 与 red 一致。
- **环境路径裁定**：`ui-07-tool-history.txt:33`、`ui-08-tool-history-all.txt:31`（及截图 `p04-07`）含 `<path>C:\Users\sun\AppData\Local\Temp\dsh-p0-test\native-p04\a\same-name\notes.txt</path>`（README §10 已说明；`ui-01` 等 cwd 显示 `%TEMP%\…`）。**red 裁定：可接受（LOW，非秘密）**——这是工具结果/隔离测试夹具路径，不含凭据、真实项目或真实数据，与已接受的 `P0-03/spike/docs-sources.md:82` 环境路径同级；可选占位 `<TEST_ROOT>`，不阻断。另 `ui-02` 的“隐藏 16”→46 的“隐藏 38”为计数一致（差 22）；`hilog`/README/capabilities 行数（53 行日志）一致；README §9 目录计数（fixtures 26 / web 69 / device 25 / tools 6）与实测一致。
- **Must-fix（已关闭，22:49:54 复核）**：**P0-04 交付 commit 已创建**——`f153d1c`（完整 `f153d1c8d986bf8165f5903ad660040591e58763`，`feat(native): P0-04 read-only session list and history`，22:49:44 +0800，父 `9dd143f`；`git show --stat f153d1c`：141 files changed, 54,767 insertions(+), 34 deletions(-)）；**`git status --short` 0 行 / `-uall` 0 项 → 工作树 clean**。此前复核时（commit 前）为 `HEAD=9dd143f` + 7 行 short/139 项未提交（3 files +885/−27；修改 `NativeSessionSdk.ets`、`NativeWorkspacePage.ets`、`docs/native-capabilities.md`，新增 `history.ts`、`history.test.ts`、`artifacts/native/P0-04/`、`tools/native-p04/`），README §2 引用的 commit 名当时尚不存在 → 现已存在。无其他 must-fix。
- **状态建议：部分通过（有保留）**。核心链路（只读列表、events 多页/空态/同名目录/删除 not-found、Web 对照 73/73、分页 39/39、只读 13 读+设备 0 变化、47 单测、HAP/设备绑定）证据充分、可复算、无阻断缺陷；但 `verification-plan §2` 明定“DATA-01–07 全部已实测”，**DATA-05 官方 Web UI 删除不可构造**、**DATA-06 list 最近消息字段不存在** → 只能替代验证，加上设备错误 UI 等未测项，按台账纪律不写“通过”。与 P0-03 同级；P0-03 不升级。
- **`docs/native-workspace.md` P0-04 勾选：建议暂不勾**（沿用 P0-03 先例：`[ ]` + 注「部分通过·有保留，见 native-acceptance.md §4B；交付 `<commit>`」）。若 lead 决定把 DATA-05/06 替代口径视为可接受例外并在 workspace/台账注明，才可改判“通过（有保留）”并 `[x]`；red 不建议未注明例外就勾选。

---

## 4C. P0-05 记录（实时流）

> 复核 2026-12-17 23:21–23:27（red-verifier，只读）；交付 [`artifacts/native/P0-05/README.md`](../artifacts/native/P0-05/README.md)；红队独立报告 [`red-audit/review.md`](../artifacts/native/P0-05/red-audit/review.md)。**状态：通过（有保留）**——verification-plan §3 通过条件逐项达到（MUX-01–04 已实测；MUX-05/06 至少按合同验证到的部分；MUX-07 做 401 与错误 Origin）；**MUX-06 为 `受限`**；保留项见 4C.3。**不升级 P0-03/P0-04（仍部分通过）；§0.3 顺序声明见 4C.3。**

| 字段 | 内容 |
|---|---|
| **编号** | P0-05 实时流（MUX-01..07；T2 后半/T4 依赖） |
| **提交** | 交付 **`e5e2629`**（完整 `e5e2629fc91db73147483d3047c3b01040dca968`，`feat(native): P0-05 native mux websocket stream probe`，2026-12-17 23:20:24 +0800，父 `c037b67`；`git show --stat`：**151 files changed, 100,336 insertions(+), 84 deletions(-)**）；docs 回填 **`c76cc30`**（完整 `c76cc30f3677b0f567c0edc776ce86ae1d1ca7bb`，`docs(native): record P0-05 delivery and capabilities`，23:20:49 +0800，父 `e5e2629`；**3 files changed, 31 insertions(+), 7 deletions(-)**：README、capabilities、workspace；P0-05 仍 `[ ]` + 待红队复核注记）。red **23:21:18** 复核 `HEAD=c76cc30`、`git status --short` 0 行 / `-uall` 0 项（clean）；此后 lead 开工 P0-06（`?? run.ts`、`?? run.test.ts`）与 red 写 `red-audit/`，不属 P0-05 交付状态。**收口提交 `33038bb`**（完整 `33038bb0bfbf2ff6e283dfa7128658f3e453da58`，`docs(native): close P0-05 acceptance record`，2026-12-17 23:27:43 +0800，父 `c76cc30`；`git show --stat`：**13 files changed, 5,442 insertions(+), 9 deletions(-)**：本 §4C 回填、red-audit 9 文件、README §2 low 观察、capabilities §6.2/§7、workspace P0-05 注记；lead 选 **(b)**：workspace 保持 `[ ]`，注「红队复核：通过（有保留）；按 §0.3 前置 P0-03/P0-04 仍部分通过、不勾选、待前置收口」并写明 MUX-06 受限）。收口后 `git status --short` **6 行 / `-uall` 12 项**为 P0-06 开工（lead 未提交的 `NativeWorkspacePage.ets` 修改与 `run.ts`/`SessionRunView.ets`/`run.test.ts`/P0-06 证据/tools；勿动），非 P0-05 遗留；**P0-05 收尾完成**。 |
| **DSH/SDK 版本** | DSH **0.3.0-rc.3**；隔离 runtime `%TEMP%\dsh-native-p04`，origin `http://2.0.1.3:3092`（真实模型 np/vigo-dsv41-flash）；HarmonyOS 7.0.0 / API 26；hdc `127.0.0.1:5555`；Node v24.15.0；模拟器 `dsh_remote_api26`（1320×2232）；**单实例/单模型/模拟器** |
| **设备/窗口** | `com.asmh1989.dshremote`；`versionName 0.1.0` / `versionCode 1000000` / `appSignType none` / `debug true`；`installTime 1797515339464` = 21:48:59.464；**`updateTime 1797520345539` = 23:12:25.539 +08**；`3092=listen(PID 24392)`、`3093=none`。最终 HAP **`F73017A2E1E4D6A9E0E13C80C2231AD8C7DAA9EAE3F6DA5EAD2FA1975C5140EE`**、**2,126,368 B**、mtime **23:12:25.7762490**；App 源码最新 mtime 23:12:14.280 < HAP。观察（低）：updateTime 比 HAP mtime **早 0.237 s**（时钟/安装时点；证据自 23:12:48 起，见 4C.3） |
| **前提** | P0-03 凭据与 Origin 行为（部分通过）、P0-04 只读会话（部分通过）；合同 §3 / §4.4 / §4.6–4.9 / §5.1；平台 spike §2；隔离 runtime 已配对；`S_STREAM=session-2a9b76a5-0e27-41dd-a5b9-1ca715a8e469`（9 轮 prompt 后 cursor 85→86 end-seed）；`S_REF=session-299fd9cf…` 仅参考且**未再发 prompt**；设备只读流，prompt 由 Host 侧助手在第 8/9 轮发（1 次/轮） |
| **步骤** | 最终 HAP（23:12:25 安装）：23:12:44–23:14:36 真实 Host（`device/final/01..12`：连接/快照→B→第 8 轮并发→取消 B→第 9 轮→not-found/未知 endpoint→401/403→1008→重连→close 1000）；23:14:50–23:16:50 同源 mock（`13..20`：握手/Cookie-Origin 取证→A/B→取消 A→error/end/binary/大帧→1008/1001/dup）；23:17:11–23:17:19 `--no-pong`（`21/22`）；23:17:50 停 mock 重启真实 DSH→23:17:58 重连（`23/24`）；23:18:22 采 hilog。复跑见 README §5；red 23:21–23:27 只读复核 |
| **预期/实际** | MUX-01..07 见 4C.2；核心实际：101+3 响应头、首业务帧 2–30 ms；首快照 66/67；第 8 轮 A/B 均 77/78/11 events/assistant 7(1/5/1)/rev7/文本 4「实时流八」/committed@75；取消 B 后第 9 轮 A 85/86/19/14(2/10/2)/rev14/文本 8「实时流八实时流九」/committed@83，B 冻结 77/78/11/7/4/@75；`session/not-found`、`gateway/invocation-unavailable`；401 `data=401`、403 `data=403`（主 WS `文本帧 74`/`已发 6` 不变）；1008/1001/1000；mock 大帧 65,630 / 262,239 / 1,048,672 B 与 binary 177 B；`--no-pong` t=5009 ms Ping 无 Pong → t=9039 ms transport 断；重启后列表 7 条、重连 85/86→86/87（end-seed seq 86，red 只读快照确认类型） |
| **测试结果** | **通过（有保留）**；MUX-01–04、07 已实测；MUX-05 合同部分；**MUX-06 `受限`**；保留项见 4C.3；无 must-fix |
| **脱敏证据路径** | [`P0-05 README`](../artifacts/native/P0-05/README.md)、[`device/final/`](../artifacts/native/P0-05/device/final/)（24 文本 + 7 截图 + [`hilog-excerpt.txt`](../artifacts/native/P0-05/device/final/hilog-excerpt.txt)）、[`mock/final-state-01..07`](../artifacts/native/P0-05/mock/)、[`reference/`](../artifacts/native/P0-05/reference/)（`reducer-replay.json` 38/38、`s-ref-frames.json` 76/76、round 8/9）、[`red-audit/review.md`](../artifacts/native/P0-05/red-audit/review.md) 与 `consistency-checks.txt` / `leak-audit-p05.txt`。Cookie 只记存在性/名称掩码 `dsh-remote-*`；hilog 只 code/count/布尔；泄漏扫描 645 文本/227 值 **0 命中** |
| **剩余问题** | 见 4C.3（MUX-06 受限；MUX-05 边界未压测；真实 Host `end` 未观察；control 投影值未对账；401/403 未抓握手状态行；模拟器；end-seed；4 次构建/11 轮 prompt；updateTime 早 0.237 s） |
| **回退方式** | P0 阶段默认仍 `web`（`workspaceMode` 默认 `web`）；P0-05 仅开发自检页 `StreamProbeView`，未改默认、未上线；流只发 open/cancel/close（不写会话）；可 revert `e5e2629` 或回官方 Web；`%TEMP%\dsh-native-p04` 为隔离 runtime（含 owner-url/凭据，仓库外）可整目录清理；回退不撤销已发生的 Host 侧 `session/end-seed`（`activate:true` 既有行为）与已发 prompt（可能计费） |

### 4C.1 独立复核（red，23:21–23:27；只读，未操作模拟器/发 prompt/停 Host/改作者证据）

- **绑定/构建**：HAP SHA-256/大小/mtime 与 README 一致（`F730…` / 2,126,368 B / 23:12:25.776）；`hdc bm dump` 只读：0.1.0/1000000、sign none/debug、updateTime 23:12:25.539、installTime 21:48:59.464；3092 listen PID 24392、3093 none。App 源码 max mtime 23:12:14.280 < HAP（`tools/native-p05/replay-reference.mjs` 23:18:28 晚于 HAP，系证据/回放工具、不在 App 路径）。red 独立增量 build：**exit 0、`BUILD SUCCESSFUL in 1 s 750 ms`、33 tasks（15 executed / 18 up-to-date）、build 前后 HAP 字节不变**（`build-check.txt`；非 clean-room）。
- **单测/复算**：`node --test tests/unit/*.test.ts`（v24.15.0）→ **tests 55 / pass 55 / fail 0 / skipped 0，exit 0，wall 0.24s**（47 + `stream.test.ts` 8；`unit-tests.txt`）。`consistency-checks.cjs`：**93 条断言 0 失败（exit 0）**——24 份 final dump 关键字段、mock state 01–07、round 8/9、`reducer-replay` 38/38（follow 37 + control 23 全 applied）、`s-ref-frames` 76/76（inbound 60 = 37+23、other 0；outbound 2 text+1 close）、`node-selftest` 27/27。`reference/s-stream.json` before = cursor 3 / 4 records（构建 2 快照 3/4 与之一致）。red 用只读 `reference.mjs --snapshot` 复核当前 S_STREAM：cursor 86 / eventCount 87、**最后事件 `session/end-seed` seq 86**、`eventTypes["session/end-seed"]=2`、running=false（产物在 `red-audit/s-stream-snapshot-readonly.json`；非设备证据；未 follow/未 prompt）。
- **设备/截图/hilog 抽查**：`01` 101+3 头（无 extensions/protocol/set-cookie）+首帧 2 ms/2231 B+快照 66/67；`03` 两流均 77/78/11/7(1/5/1)/rev7/文本 4/`committed@75`；`05` A 85/86/19/14(2/10/2)/rev14/文本 8/`committed@83`、B 冻结 77/78/11/7/4/@75；`08/09` 401/403 后主 WS `文本帧 74`/`已发 6` 不变；`10` 1008；`11` 重连 85/86、rev14、计数归零；`12` 1000 `p05-leave`；`16` `取消后迟到 1`、A 冻结 18/19、B live 14/15/+10、assistant 20(5/10/5)/rev20/85 字/@14、projection 13 帧；`17` 202 文本（max 1,048,672 B）/二进制 1、end ✓、mock/error ✓、binary 177 B 不解析、大帧 65,630/262,239/1,048,672 B；`21/22` 已连接 6 s、`WS closed code=0 reason=The link is down`、UI「连接失败」、文本帧 18；`23/24` 7 条、85/86→86/87（+1）。实看 `p05-F03-concurrent-round8.jpeg`（A/B 与 dump 一致）、`p05-F09-auth-boundary.jpeg`（403、错误分类提示）。`hilog-excerpt.txt` 66 行 = 5 注释 + **61 行日志**（final PID 24254；23:12:27–23:17:58；`mux headers: count=3 accept=true extensions=false protocol=false`、`ws open: http=101`、`ws error: code=200 data=401/403/0`、close 1008/1000/1001/0；无 open 日志对应 401/403 时点）与时间线一致。
- **代码/只读审计**：`NativeMuxClient.ets`：URL 仅由 paired origin + `/api/remote.mux` 派生；Cookie 仅从 exact-origin 凭据取 `pair` 且 `options.cookie` 为真才发；`proxy:'no-proxy'`、`supportOriginPort: options.originPort`、`pingInterval/pongTimeout`；`headerReceive` 只上报 `count/accept/extensions/protocol` 布尔，hilog 仅 code/count/时长，不打印 header 值/Cookie/帧文本。`StreamProbeView.ets` 只发 mux `open/cancel/close` 与 `mock/*` 只读场景；提交 `e5e2629` 的 App `ets` 无 `session/prompt|session/cancel|session/create|session/delete|workspace/archive` 调用（`stream.ts:6` 仅注释）；UI 明示“场景只发送 open/cancel 等只读控制帧，不发 prompt”。`stream.ts` 严格校验（畸形→malformed 不猜；event dup/gap 显式；assistant revision 缺口显式；终止态 sticky）。观察（低）：`markFollowCancelled` 可覆盖已 error/ended（仅 UI 本地取消路径）；`applyFollowValue` 在 phase=cancelled 时仍会接受后续 event（取消后的忽略在视图/路由层完成，mock 实测 `取消后迟到 1` 且 A 冻结）。
- **泄漏/证据卫生**：`leak-audit-p05.cjs` → `leak-audit-p05.txt`：仓库文本 **645** 文件、**227** 个去重已知秘密值（owner-token 3、credential-secret 9、cookie-fingerprint 106、deviceId 104、anonymous-user-id 3、generic 2；含 `%TEMP%\dsh-native-p04`、`dsh-remote-e2e*`、用户 `.dsh/.credentials.yaml` 的 `refs.NP_API_KEY`）→ **0 命中**；P0-05 **128** 个文本（含 red-audit）高风险模式 **0**；mock state raw cookie/auth **0**；P0-05 无 `C:\Users\sun`/`AppData\Local\Temp` **0**；hilog 61 行敏感模式 **0**。值数比 P0-04（139）增长系 P0-05 新增隔离凭据/设备指纹，非仓库泄漏；`dsh-native-p04` runtime 仍在 `%TEMP%` 外置，待最终清理。

### 4C.2 MUX-01..07 逐项（red）

| ID | 判定 | 依据（red 复核，详见 [`review.md`](../artifacts/native/P0-05/red-audit/review.md) §5） |
|---|---|---|
| MUX-01 握手 | **已实测** | 设备→真实 Host：101、响应头恰 3（`connection,sec-websocket-accept,upgrade`，accept=true，无 extensions/protocol/set-cookie）；mock 同源录得实际请求头存在性：恰 1 个 `dsh-remote-*` Cookie、无其他 Cookie；Origin `http://2.0.1.3:3092` 含端口且 authority==Host；无 ext/protocol offer；客户端 masked=true |
| MUX-02 101 后业务数据 | **已实测** | 101 后 2–30 ms 收到可解码业务帧（01：2 ms/2231 B；11：27 ms/2403 B；13：23 ms/102 B）；快照 66/67 与参考一致；第 8/9 轮 prompt 输出 range/seq/cursor/文本逐项一致；真实 S_REF 帧回放 38/38（**仅纯 reducer 逻辑验证，不冒充设备流**） |
| MUX-03 生命周期 | **已实测**（真实 Host `end` 除外） | 打开→首帧→快照→增量（重复 0/缺口 0）→`session/not-found`、`gateway/invocation-unavailable`→客户端取消→（mock）`end`→关闭码 1000/1001/1008；streamId 唯一且与首帧对应；重复 streamId → 整条 WS 1008 `invalid Remote stream request`；取消后 A 无帧、mock 迟到 item 忽略=1；无未处理异常 |
| MUX-04 并发两流 | **已实测** | 真实 Host A/B 同开均走完第 8 轮（77/78/11/7/rev7/4 字），取消 B 后第 9 轮 A 85/86/19/14/rev14/8 字、B 冻结 77/78/11/7/4；mock 取消 A 后 `取消后迟到 1`、A 冻结、B 继续 14/15/+10、control projection 13 帧；无串流 |
| MUX-05 帧形态/限制/心跳 | **已实测（边界按合同部分）** | 文本 JSON 全解码；binary 175 B payload/177 B 帧 → `二进制 1` 标协议异常不解析、后续可用；64/256/1024 KB → 65,630/262,239/1,048,672 B 全 `JSON.parse` 成功、unknown/malformed=0；mock 正常 Pong 长活；`--no-pong` t=5009 ms Ping 无 Pong → t=9039 ms transport 断；close 1000/1001/1008。**保留**：>1 MiB/100 MiB 未压测；服务端畸形帧/未知 streamId 仅单测；1003/1009/1011 未触发；`--no-pong` close(0,'The link is down')+error(200,0) 且 UI 标题被 error 覆盖 |
| MUX-06 压缩协商 | **受限（合同允许的“部分”）** | 设备不 offer `permessage-deflate`（mock 握手 `hasSecWebSocketExtensions=false`；响应无 `Sec-WebSocket-Extensions`）；**无压缩文本 JSON 全程可工作（含 1 MiB 帧）**；mock 自测 offer→无扩展；P0-02 Node deflate 仅参考；未关 Host 安全策略。**未触发**压缩帧/协商失败降级 → 写 `受限`，不得写“压缩已验证”；最小下一步：若 Network Kit 暴露或另一客户端 offer deflate，再设备复测，否则保持受限记录 |
| MUX-07 鉴权边界 | **已实测（按合同/设备错误形状）** | 无 Cookie → `error code=200 data=401`；`supportOriginPort=false` → `error code=200 data=403`；主 WS 仍连接、`文本帧 74`/`已发 6` 不变，之后可继续/重连；hilog 23:13:53.174/23:14:05.377 仅 `mux ws error`、无 `mux ws open`/`mux headers`；探测连接自动 dispose；无跨源凭据（URL/Cookie exact-origin）。**保留**：未直接抓失败握手 HTTP 状态行/Host 拒绝日志，“未 101、未建业务流”由无 open 日志+主 WS 计数不变+错误 code/data 支撑 |

**红线核对**：非 101 单独判过；非 Node 参考冒充设备（设备实测为主，Node 仅 Host 真相/纯 reducer 校验）；回放录制帧仅用于 `stream.ts` 纯 reducer；未改 Host 信任/Origin 策略（401/403 为每连接 `cookie:false`/`originPort:false` 探测，主 WS 不变）；压缩不静默通过（写 `受限`+最小下一步）。

### 4C.3 保留项、发现与状态建议（red）

- **Must-fix：无**。交付/回填/收口 commit 已核对（`e5e2629`/`c76cc30`/`33038bb`；收口 13 files +5,442/−9，父 `c76cc30`）；无缺失证据；无阻断缺陷。
- **必须保留的保留项（不得写成无保留“通过”）**：① **MUX-06 `受限`**（设备不 offer deflate；压缩帧/协商失败未在设备触发；仅无压缩可用 + mock/Node 参考）；② **MUX-05 边界**：>1 MiB/100 MiB 未压测、服务端畸形帧/未知 streamId 仅单测、1003/1009/1011 未触发；`--no-pong` 先 close(0,'The link is down') 再 error(200,0)，UI 标题被 error 覆盖为「连接失败」（日志保留 close，语义为传输断开）；③ **真实 Host `end` 未观察**（仅 mock）；真实 Host 取消后服务端资源释放未直接观测（仅“取消后无帧”+mock activeStreams/连接计数）；④ control projections 值未逐项对账、基线数量随 Host 缓存变（新进程 0/1；旧构建首连 6），`workspace/follow`/`observeState`/`$events` 未设备测；⑤ 401/403 失败握手未抓 HTTP 状态行/Host 拒绝日志（按错误 code/data+无 open+主 WS 不变）；⑥ 模拟器非真机、单 origin/单实例/单 provider、无弱网/TLS/跨域；⑦ Host `activate:true` 对冷会话追加 `session/end-seed`（S_STREAM 85/86→86/87；S_B 构建 1 21→22 已披露；P0-04 快照证据不回改）；⑧ 4 次 HAP 迭代（最终 `F730…` 的 `device/final/` 才作主证据，早期 `device/ui-*` 仅参考；`ui-17` 为构建 2 失败尝试、不在 final）；11 轮真实模型（设备 9 + S_REF 2，可能计费）；⑨ **updateTime 23:12:25.539 比 HAP mtime 23:12:25.776 早 0.237 s**（时钟/安装时点；证据自 23:12:48 起，HAP 包名/版本/签名一致；低）。
- **依赖/顺序声明（重要）**：verification-plan §0.3 写“前一项未通过不做后一项的‘通过’声明”。当前 **P0-03、P0-04 均为部分通过（有保留）**（§4A/§4B）；本条只对 **P0-05 自身 MUX-01..07 的 §3 条件** 给“通过（有保留）”，**不升级 P0-03/P0-04，也不代表前置保留项已收口**。lead 在 workspace/总表二选一并写明：**(a)** 把 §0.3 当建议性顺序 → 可 `[x]` P0-05 并注「通过（有保留）；前置 P0-03/P0-04 仍部分通过」；**(b)** 严格按 §0.3 门禁 → 暂保持 `[ ]`，注「P0-05 自身条件通过（有保留），待前置 P0-03/P0-04 收口」。**无论 (a)/(b) 都必须带注，不能写成无保留 `[x]`；red 不单方面改 workspace。** **lead 已选 (b)**：`33038bb` 中 workspace 保持 `[ ]` + 注「红队复核：通过（有保留）；按 §0.3 前置 P0-03/P0-04 仍部分通过、不勾选、待前置收口」，并写明 MUX-06 `受限`。
- **可选 low 文档补充（不阻断）**：README §2 加一句 updateTime 0.237 s 早于 HAP mtime 的说明；`final/24` 的 `event seq 86` 类型 `session/end-seed` 已由 red 只读快照佐证；401/403 的“未 101”依据写明是 hilog 无 open + 主 WS 计数不变量（非抓包状态行）。
- **后续需补（非阻断）**：保留 P0-03/P0-04 状态；若要把 MUX-06 从 `受限` 升为“已验证”，按上述最小下一步补设备端 deflate 协商/压缩帧；P0-06/07 继续保留本条的保留项。**P0-05 已收尾（`33038bb`，23:27:43）；不因收尾升级前置，workspace 仍 `[ ]`（选择 (b)）。**

---

## 4D. P0-06 记录（原生最小会话）

> 首轮复核 2026-12-17 23:38–23:48（red-verifier，只读）；**复核后注记 23:49–23:54**（lead 决定 + docs must-fix 处置 + 提交回填；详见 4D.3）。交付 [`artifacts/native/P0-06/README.md`](../artifacts/native/P0-06/README.md)；红队独立报告 [`red-audit/review.md`](../artifacts/native/P0-06/red-audit/review.md)（§9 复核后注记）。**最终状态：通过（有保留）**——首轮按 §4“RUN-01–05 必过”字面记**部分通过（有保留）**（RUN-03 必须观察项“**本地 pending→确认**”瞬态未截取；RUN-02 generation 未显式记录；RUN-06 重开首屏 25/41）。**lead 于 23:49 决定**：① **接受 RUN-03 “本地 pending→确认”瞬态未截取例外（不重跑）**，为不改已审计 41 events 基线、不新增计费，永久披露（README §9.3/§10）；② **RUN-02 generation 与 RUN-06 重开旧页按 §4 并入 P0-07**（P0-07 将显式记录 epoch/generation gate、旧帧拒收与恢复对账；P0-06 不补跑）；③ **workspace 保持 `[ ]`**（§0.3 前置未收口）。核心真实链路 RUN-01/02/04/05/07 已实测，**无红线违反、无凭据泄漏、无阻断失败**；docs/证据卫生 must-fix 3 项（LOW）已在 `33f2079` 修正并由 red 复扫确认（4D.3）。**按 §0.3，前置 P0-03/P0-04/P0-05 未收口（P0-05 workspace 亦为 `[ ]`），P0-06 workspace 保持 `[ ]`。**

| 字段 | 内容 |
|---|---|
| **编号** | P0-06 原生最小会话（RUN-01..07；T2/T3 最小子集） |
| **提交** | 交付 **`4208d6f`**（完整 `4208d6fac9e468292bd7428e7461afbdb620ec14`，`feat(native): P0-06 native minimal session run`，23:37:03 +0800，父 `3308c2f`；**57 files changed, 10,434 insertions(+), 1 deletion(-)**）；docs 回填 **`1ca94f9`**（完整 `1ca94f90944e92e57ff83f061948c6cc33de3357`，`docs(native): record P0-06 delivery and capabilities`，23:38:13 +0800，父 `4208d6f`；6 files +49/−15：README/build-check/leak-scan/capabilities/workspace 注记）；**收口 `33f2079`**（完整 `33f207962e2810ec53c3193fc1347a567ba353c6`，`docs(native): record P0-06 red review and fix evidence hygiene`，23:49:24 +0800，父 `1ca94f9`；**16 files changed, 4,192 insertions(+), 46 deletions(-)**：README must-fix、leak-scan 四类规则修订版、red-audit 11 文件、acceptance 首版）；**最终回填 `ecf2fa0`**（完整 `ecf2fa03ee95e4b152b8686859910ade562b2069`，`docs(native): close P0-06 as pass with reservations`，23:52:29 +0800，父 `33f2079`；**4 files changed, 84 insertions(+), 33 deletions(-)**：acceptance 23:54 回填版、red-audit `review.md` §9、`leak-audit-p06-after-fix.txt`、README 可选低修（首行状态/§9 标题/generatedAt/§0 首轮→最终））；**P0-06 收口链完整：`4208d6f` → `1ca94f9` → `33f2079` → `ecf2fa0`**（本表已回填 `ecf2fa0` 并注明父/统计） |
| **DSH/SDK 版本** | DSH **0.3.0-rc.3**；隔离 runtime `%TEMP%\dsh-native-p04`，origin `http://2.0.1.3:3092`；模型 `np/vigo-dsv41-flash`（Low）；HarmonyOS 7.0.0 / API 26；hdc `127.0.0.1:5555`；Node v24.15.0；模拟器 `dsh_remote_api26`（1320×2232）；**单实例/单模型/模拟器** |
| **设备/窗口** | `com.asmh1989.dshremote`：0.1.0 / 1000000 / sign none / debug true；installTime 21:48:59.464；**updateTime 1797521364861 = 23:29:24.861 +08**；`3092=listen(PID 24392)`、`3093=none`；**HAP 2,356,058 B / mtime 23:29:21.6917320 / SHA-256 `1D1B121689055E52833AE665E8518C6D234131FCA6174F7C3EDD57CC7FD2F6C8`**；主跑窗口 23:29:38–23:33:23（list 8→9；WS 23:29:46.314）；见 [`device-facts.txt`](../artifacts/native/P0-06/red-audit/device-facts.txt) |
| **前提** | P0-03/P0-04 部分通过、P0-05 通过（有保留）；夹具 `p06-note.txt`（nonce `P0-06-ONLY-READ-NONCE-4b9e`，62 B）+ 既有 `notes.txt`；隔离 cwd `%TEMP%\dsh-p0-test\native-p04\a\same-name`；纯 ArkUI 新页 `SessionRunView`（从 P0-04 入口进入，未改默认） |
| **步骤** | ① 23:29:38.810 POST `session/create`（cwd 来自列表）→ 23:29:38.838 created `session-9d7826bc…`（28 ms）；② 先 WS follow（首快照 23:29:46.318，早于发送 10,378 ms）；③ 首条唯一文本 `P0-06-a7c31f`（23:29:56.696→accepted 23 ms）→ 完成；④ 第二条约 500 字线性一致性请求（23:31:05.680）→ 点停止（cancel 23:31:06.769）→ Host `turn/end` aborted/user；⑤ 只读工具提示（23:31:35.412，read `p06-note.txt`）→ tool/call → tool/result → 终答；⑥ `session/events` 回读（cursor 40 / records 41）；⑦ 返回列表 → 重开原生历史屏；电脑端只读 list/events/state + Host JSONL 对账 + 官方 Web 只读对照（23:34:42–50） |
| **预期/实际** | Host JSONL：41 events（seq 0..40）；`user/message` 6 = 3 user（seq 8/24/32）+ 3 注入；assistant 4（seq 16/25/33/38）正文 89/0/0/619 字；`tool/call` 1（read，seq34）、`tool/result` 1（seq35，isError=false，含 nonce）；`turn/end` 18 completed / 27 aborted(user) / 40 completed；assistant-stream 37 帧（1/35/1）、rev 37、缺口 0；dry-run `3e1967b5…` 为 1 次只读 pwsh（列目录）+2 read（已披露，非主证据）；workspace 2 文件树哈希 `6e94eadc…` 前后不变；Web 13/13（3 user 气泡逐字、turn2「已停止」、nonce、read 行） |
| **测试结果** | **通过（有保留）**（lead 23:49 接受 RUN-03 pending 瞬态例外；RUN-02 generation / RUN-06 旧页并入 P0-07）；RUN-01/02/04/05/07 已实测；RUN-03 核心已实测（pending 瞬态未截取，永久披露）；RUN-06 首屏已实测（旧页并入 P0-07）；必须保留项见 4D.3；docs must-fix 3 项（LOW）已在 `33f2079` 修正并关闭 |
| **脱敏证据路径** | [`P0-06 README`](../artifacts/native/P0-06/README.md)、[`device/`](../artifacts/native/P0-06/device/)（9 dump + 9 jpeg + hap-facts；[`dryrun-build1/`](../artifacts/native/P0-06/device/dryrun-build1/)）、[`host/`](../artifacts/native/P0-06/host/)（readback 5 + workspace 2）、[`web/`](../artifacts/native/P0-06/web/)（compare/state/conversation + 3 png）、[`red-audit/review.md`](../artifacts/native/P0-06/red-audit/review.md)、[`consistency-checks.txt`](../artifacts/native/P0-06/red-audit/consistency-checks.txt)、[`leak-audit-p06.txt`](../artifacts/native/P0-06/red-audit/leak-audit-p06.txt)、[`build-check.txt`](../artifacts/native/P0-06/red-audit/build-check.txt) |
| **剩余问题** | 见 4D.3：RUN-03 pending 瞬态未截取（lead 接受例外、永久披露）；RUN-02 generation / RUN-06 旧页并入 P0-07；-11 ms 显示；文本增量含 reasoning；工具轮 619 续写；Web 只读/折叠 read 行；`SessionRunView` 不按 id 恢复；dry-run 1 次只读 pwsh；未做失败/审批/并发/断网/重启/撤销（P0-07）；readback/workspace JSON 隔离路径 LOW（已如实披露，leak 修订版 16 文件）；list 10 条（多 blank `a2962f22…`：Web 侧副作用推断，未计入 P0-06 结果） |
| **回退方式** | P0 阶段默认仍 `web`（未改默认、未上线）；P0-06 仅新增开发自检页 `SessionRunView`（P0-04 入口进入）与 `run.ts` 纯函数；回退 revert `4208d6f`/`1ca94f9` 或回官方 Web；隔离 runtime `%TEMP%\dsh-native-p04` 与夹具 `%TEMP%\dsh-p0-test\native-p04` 在仓库外可整目录清理；已发生的 3 条主跑 prompt（+dry-run 1 条）与自动标题可能计费；不撤销 Host 侧已生成会话/标题（可删隔离 runtime） |

### 4D.1 独立复核（red，23:38–23:48；只读，未操作模拟器/发 prompt/取消/停 Host/改作者证据）

- **提交/工作树**：`4208d6f` 57 files +10,434/−1（`run.ts` 384 行、`SessionRunView.ets` 1421 行、`NativeWorkspacePage.ets` 修改、`run.test.ts` 132 行、`tools/native-p06/*`、`artifacts/native/P0-06/*`；`docs/` 不在其中）；`1ca94f9` 6 files +49/−15（README/build-check/leak-scan/capabilities/workspace 注记）；**`33f2079` 16 files +4,192/−46**（`docs(native): record P0-06 red review and fix evidence hygiene`，23:49:24 +0800，父 `1ca94f9`；含 README must-fix、leak-scan 四类规则修订版、red-audit 11 文件、acceptance 首版）；**`ecf2fa0` 4 files +84/−33**（`docs(native): close P0-06 as pass with reservations`，23:52:29 +0800，父 `33f2079`；acceptance 23:54 回填版 + `review.md` §9 + `leak-audit-p06-after-fix.txt` + README 可选低修）；red 23:38:46 首轮时 `HEAD=1ca94f9` 工作树 clean，之后 lead 开工 P0-07（`recovery.ts` 等）不属 P0-06；`33f2079` 后 red 已复核 docs 修正与复扫（4D.3），`ecf2fa0` 已提交并由 red 回填本表。
- **绑定/构建**：HAP SHA/size/mtime 与 README 一致（`1D1B1216…F6C8` / 2,356,058 B / 23:29:21.6917320）；`hdc bm dump` 只读：0.1.0/1000000、sign none/debug、**updateTime 23:29:24.861**（= HAP mtime +3.169 s）、installTime 21:48:59.464；3092 listen PID 24392、3093 none；P0-06 三源码 mtime（`run.ts` 23:25:15、`NativeWorkspacePage.ets` 23:26:24、`SessionRunView.ets` 23:29:07）< HAP；red 独立增量 build（工作树=1ca94f9，P0-07 文件未出现时）：**exit 0、`BUILD SUCCESSFUL in 1 s 621 ms`、33 tasks（15 executed / 18 up-to-date）、build 前后 HAP 字节/SHA/mtime 完全不变**（非 clean-room；作者干净树 build-check 1 s 605 ms、同 HAP）。README §2“构建于提交前 1–2 分钟”实为 HAP→feat 7m42s（中间做测试/回读/Web 对照），属措辞（低）。
- **单测/复算**：`node --test tests/unit/*.test.ts`（v24.15.0）→ **tests 60 / pass 60 / fail 0 / skipped 0，exit 0**（`unit-tests.txt`；`run.test.ts` 5 项）。独立 `consistency-checks.cjs`：**89 条断言 0 失败（exit 0）**（`consistency-checks.txt`；含下项全部复算）。**直接多帧 zstd 解码**（不经作者 readback）：主会话 JSONL **33,198 B / 16 帧 / 42 行 / 96,220 明文字节 / SHA `7bfca49e9e614f3afb50257fade64b4b2c9f209df435e148a9d902ceed97c736`**；41 events seq 0..40 连续，类型计数与 `readback-04.hostTruth.eventTypes` 逐键相等；`eventTimeline` seq/type 全等；3 条 user 文本/rpcId 与 `userRows` 全等且每 rpcId 恰 1 条（重复 0）；assistant seq 16/25/33/38 正文 89/0/0/619，seq25 仅 reasoning 426；`tool/call` 只 1 条 read（seq34）与 1 条 result（seq35，isError=false，含 nonce）；`turn/end` 18 completed / 27 aborted(user) / 40 completed；seq28–31 仅 setup，seq40 后无事件；runtime-context 明写 file policy read-only。**workspace 独立重算**（读实际 2 文件、`name\tSize\tsha256` manifest）：树哈希 **`6e94eadc4232e337c4083d0ecc30c2af68c751d9538afab4390431611b30ea04`** == before/after，`added/removed/changed=[]`，6/6 checks，实际文件内容与 before 一致。**readback 5 阶段** checks **24/24、29/29、36/36、38/38、32/32**；cursor/events 19/20→27/28→40/41→40/41→40/41；sha 前缀 `04d22c78…`→`b27f7bf1…`→`7bfca49e…`→`7bfca49e…`→`7bfca49e…`；每阶段 `active=true,running=false,queue=[],pendingInput=[]`；`rb2.stopCheck` seq27 aborted/user、after-stop 无事件；`rb4.toolCheck` 工具名仅 `read`。**Web** `web-compare.json` **13/13、warnings=[]**：同 sessionId、3 条 user 气泡逐字等于 Host 3 条 prompt、role counts user3/assistant2、turnProcess 1「已完成」/2「已停止」/3「已完成」、read 行 `state=ok, visible=false`（折叠内）、nonce 终答、`hostCompare` sha 7bfca…/cursor40/turnEnds completed,aborted,completed。red 只读 snapshot（23:40:36）：cursor 40/41 events、state 同、listItem title「Identifier-only session request」/cwd `<TEST_ROOT>\a\same-name`/asOfSeq 40。
- **设备/截图/hilog 抽查**：dump 01 纯 ArkUI 无 WebView；02 create 28 ms；03 WS 23:29:46.314→首快照 .318（cursor2/records3，初始窗口 0/0/0/0，cwd 回读=是）→首次发送 10,378 ms 后；04 accepted 23 ms、seq8/16/18、stream 37 帧(1/35/1) rev37 缺口0；05 accepted 41 ms、seq24/25/27 aborted/user、停止后 1.5 s freeze cursor27/records28、cancel 受理→turn/end 可见 -11 ms、stream 815 字；06 accepted 40 ms、seq32/33/34/35/38/40、tool seq34 read + result seq35 isError=false 含 nonce、stream 1677 字；07 回读 cursor40/records41、与 follow 窗口 seq 逐项相等=是、历史视图 user3/assistant2/toolCalls1/toolResults1/hidden31；08 列表 9 条、title「Identifier-only session request」、主会话行；09 重开历史屏（首屏 25 事件 user2/assistant2/tool2/hidden16、本轮已停止、read 行与 nonce、明示“还有更早的消息未加载（已加载 25 条事件；第 1 页）”）；`hap-facts.txt` 6 行 hilog 与上述时间线一致（含 23:33:23 `native history loaded: events=25 pages=1 hasMore=true`）。实看 `p06-05-second-stopped.jpeg` 与 Web `web-p06-conversation-top.png`，与文本一致。
- **代码/只读审计**：`SessionRunView.ets` 纯 ArkUI（源码无 WebView/ArkWeb/Web 组件/loadUrl；UI 文案“纯 ArkUI·无 WebView”）；只调 `session/create`/`session/prompt`/`session/cancel`/`session/events`（及既有 `eventsPage`），`session/list` 来自 P0-04 入口；未见自动重试循环（prompt/create/cancel 失败文案均“不自动重发”；pending 时按钮禁重入、每请求新 requestId）；`NativeMuxClient.generation` guard 在代码；`run.ts` 纯函数（`summarizeRun`/`buildRoundViews`），单测用 P0-05/P0-04 真实事件与 rpcId 对账；`web-compare.mjs` 仅只读 DOM/截图（点击 onboarding 关闭、侧栏展开、会话行），`readback.mjs` 只读 list/events/state 并写输出，无 prompt/cancel；主跑工具仅 read、无写动作。
- **泄漏/证据卫生（首轮发现 → 修订后复核）**：首轮 red `leak-audit-p06.cjs` → `leak-audit-p06.txt`：仓库文本 **688**（red 口径）、**283** 个去重已知值、**0 命中**；P0-06 40 文本高风险 0；Web 0 路径；hilog 6 行 0 敏感；red 快照 0 路径。**发现（LOW，隔离测试路径，同类 P0-04 已裁可接受）**：作者 leak-scan 只报 5 文件（4 device dump + README），但 **host 7 JSON 也含隔离路径/编码路径**：`readback-01/02` 的 `hostTruth.path` 目录名 `--C-Users-sun-AppData-Local-Temp-dsh-p0-test-…`、`readback-03/04/05` 的 `toolCheck.allToolCalls[0].arguments` 完整 cwd + 编码路径、`workspace-before/after.json` 的 `workspace` 完整 cwd；**README §7“readback JSON 已全部脱敏”与 leak-scan note 不实**（旧 envPathRe 不匹配 JSON 转义双反斜杠/编码目录）→ docs must-fix。**lead 处置（33f2079）**：README §7/§9.9 撤回旧声明并如实披露 7 个 host JSON；leak-scan 扩为四类规则（literal-backslash / json-escaped-backslash / dash-encoded-dir / posix-users-sun）并重跑：**946 文本 / 283 已知值 / 0 秘密命中 / 0 高风险 / 16 文件含隔离测试路径**（4 dump + 7 host JSON + README/扫描器/red-audit）；§0 与 §7 已统一。**red 23:49:55 复扫**（`leak-audit-p06-after-fix.txt`）：**692 文本（red 口径）/ 283 值 / 0 命中 / 高风险 0 / 16 文件路径**（host 7 = readback 5 + workspace 2；Web 0；hilog 0），与修订版一致 → **must-fix 关闭**。

### 4D.2 RUN-01..07 逐项（red）

| ID | 判定 | 依据（red；详见 [`review.md`](../artifacts/native/P0-06/red-audit/review.md) §5） | 保留/缺口 |
|---|---|---|---|
| RUN-01 新建 | **已实测** | `session/create` 真实返回主会话（28 ms）；Host list/readback 有该会话、cwd 回读正确；纯 ArkUI（源码无 WebView/ArkWeb；UI 文案） | 未抓 Web 请求 UA（以无 Web 组件/加载路径替代） |
| RUN-02 订阅首快照 | **已实测**（generation 记录并入 P0-07） | WS 101 23:29:46.314 → 首快照 .318（cursor2/records3、初始窗口 0/0/0/0）→ 首次 prompt 23:29:56.696，**早 10,378 ms**；snapshot header cwd 回读=是 | generation 未在设备 dump 显式记录（`NativeMuxClient.generation` guard 在代码；以 WS open/首快照/send 顺序替代）；**lead 23:49 决定并入 P0-07**（P0-07 显式记录 epoch/generation gate、旧帧拒收与恢复对账；P0-06 不补跑） |
| RUN-03 发送唯一文本 | **已实测**（有保留：pending 瞬态未截取，lead 接受例外） | accepted:true 23 ms；user seq8 恰 1（rpcId 匹配、重复 0）；assistant seq16 89 字；stream 37 帧(1/35/1) rev37 缺口0→终文 89；turn/end 18 completed；最终历史/JSONL/Web 全等；follow 19/20 | **必须观察“本地 pending→确认”无落盘证据**（accepted 23 ms、无独立乐观气泡；代码有 pending 文案/禁重入、回执后才计 accepted 但未截到）；**lead 23:49 接受例外（不重跑；为不改已审计 41 events 基线、不新增计费），README §9.3/§10 永久披露**；核心证据见左 |
| RUN-04 第二条+停止 | **已实测** | accepted 41 ms；user seq24；assistant seq25 仅 reasoning 426/text 0；**turn/end 27 aborted/user**（Host 事件）；停止后 1.5 s freeze cursor27/records28/assistant2；after-stop 无事件（28–31 仅 setup）；随后第 3 轮成功（可再发）；Web「已停止」/1、3「已完成」 | `cancel 受理→turn/end 可见 -11 ms`（设备同钟 WS 先到、cancel HTTP 后到）为显示符号瑕疵；停止由 Host aborted/user+JSONL+Web 支撑，**非仅 UI 文案** |
| RUN-05 只读工具 | **已实测** | 专用提示→user seq32→tool/call seq34 read(p06-note.txt)→tool/result seq35 isError=false 含 nonce→assistant seq38 619 字含 nonce→turn/end 40 completed；主会话唯一工具 read；JSONL 含 tool 块；workspace 树哈希前后不变/2 文件未变；UI tool 调用/结果可见（06/09） | 工具轮 619 字除 nonce 外续写了被停第 2 条正文（模型行为，无写入）；dry-run build1 有 1 次只读 pwsh（不属主跑，见 4D.3） |
| RUN-06 重开/回读 | **已实测**（首屏；旧页并入 P0-07） | 回读 cursor40/records41、与 follow 窗口 seq 逐项相等=是；历史视图 user3/assistant2/toolCalls1/toolResults1/hidden31；返回列表 9 条（23:33）→点开原生历史屏（同 session，首答、长文本用户消息、「本轮已停止」、read 工具/结果/nonce） | 重开屏只加载首屏 25/41 事件（user2/assistant2/tool2/hidden16，`hasMore=true`，UI 明示“还有更早的消息未加载…第 1 页”；hilog 23:33:23 同）——未点“加载更早”验证旧页；完整 41 条由 07 回读与 Host JSONL 对账；**lead 23:49 决定旧页/恢复对账并入 P0-07（按 §4）**；`SessionRunView` 不支持按 sessionId 恢复（经列表→P0-04 历史屏） |
| RUN-07 Web 对照 | **已实测** | 同 Host/会话；13/13；sessionId/title 一致；3 条 user 气泡逐字匹配且唯一；首答（去 markdown）与终答（nonce+正文）可见；turn2「已停止」、turn1/3「已完成」；read 工具行（折叠内 visible=false/state=ok）；Web 前后 cursor40/JSONL sha 不变（无 end-seed） | Web 只读 DOM+截图；read 行未展开；首答比较含 markdown 归一；Web 未发消息/新建/删除 |

**红线核对（§4 末）**：未用完整 Web 页/隐藏 WebView 发消息（纯 ArkUI；会话由原生 `session/create`+`session/prompt` 产生，Web 事后只读）；未回放硬编码 transcript（真实 Host/模型/JSONL）；未只凭 UI 文案判停止（Host turn/end aborted/user + JSONL + Web）；未触发写工具/生产项目（主跑仅 read、workspace 哈希不变；dry-run 1 次只读 pwsh 见 4D.3）；回执不确定未重发（代码不自动重试；3 个 rpcId 各恰 1 条 user/message；无重复 prompt/事件）。

### 4D.3 保留项、发现与状态建议（red）

- **dry-run build1 的 1 次 `pwsh` 不属写工具红线违反（已披露的 dry-run 流程偏差）**：独立解码 `session-3e1967b5…`（29,843 B/14 帧/34 events，SHA `385da782…`）→ `pwsh`×1（seq17）+`read`×2（seq25 `notes.txt`、seq26 `p06-note.txt`）；pwsh 实参为 `Get-Location; Get-ChildItem -Force | Select-Object Mode,Length,Name`（无写动作 token），结果仅目录列表（notes/p06-note/Mode/Length）；3 个 result 均 isError=false；runtime-context 明写只读策略；workspace 树哈希 23:26:52→23:32:18 不变；**主跑唯一工具 read、无 pwsh**。故无写副作用/未触生产项目；但 dry-run 提示未约束工具属流程瑕疵，**不得把 build1 当 P0-06 主证据**（README 已如此定）。
- **must-fix 处置与关闭（`33f2079` + `ecf2fa0`）**：首轮 docs/证据卫生 must-fix 3 项（LOW，非秘密；不阻断核心 RUN 证据）均已处置，red 复核关闭：① **host 7 隔离路径披露**：README §7/§9.9 已撤回“readback JSON 已全部脱敏”，如实披露 7 个 host JSON（`readback-01/02` 的 `hostTruth.path` dash 编码目录；`readback-03/04/05` 的 `toolCheck.allToolCalls[0].arguments` JSON 转义完整路径 + 编码目录；`workspace-before/after.json` 完整 cwd），leak-scan 扩为四类规则（literal-backslash / json-escaped-backslash / dash-encoded-dir / posix-users-sun）并重跑 **946 文本 / 283 已知值 / 0 秘密 / 0 高风险 / 16 文件含隔离测试路径**（4 dump + 7 host JSON + README/扫描器/red-audit）；red 23:49:55 独立复扫 **692 / 283 / 0 / 0 / 16**（`leak-audit-p06-after-fix.txt`）一致 → **关闭**；② **列表 9↔10 与 `a2962f22…`**：README §4/§8/§9.10 已改为 `readback-04-final` 9 条 / `after-web` 及之后 10 条，并注明来源（见下）→ **关闭**；③ **计数/时间口径**：§0 统一为修订版 946/283/0/0/16（原 926/932 混用已去）、§2 改为 HAP→feat 实际 **7m42s**（HAP 23:29:21.691→feat 23:37:03；非“1–2 分钟”）→ **关闭**。**无剩余阻断 must-fix；可选低文档小差亦已在 `ecf2fa0` 修**：README §7 `generatedAt` 改为实际 `leak-scan.txt` 15:49:22.651Z / `leak-scan.json` 15:49:23.148Z；README 首行状态改「作者交付完成 → 红队复核：通过（有保留）」、§9 标题改「红队已复核」、§0 段同步“首轮部分通过→最终通过（有保留）”；red 复核 README diff（4+/4−）一致。**无剩余可选低项。**
- **`a2962f22…` 来源（lead 交代，非确证；已按 README §4/§5/§9.10）**：不属 P0-06 主跑/dry-run，也不是最终 web-compare（startedAt 23:34:42）。Host 设备目录显示 **23:34:14.9 有一次早于正式 web-compare 的临时 Edge owner 登录（设备 `f58376cd…`）**，1.3 s 后官方 Web 在最近工作区 `b\same-name` 自动建了空白会话（title null、cwd `b\same-name`、createdAt 23:34:16.169、JSONL 351 B 仅 header、cursor 2）。该次早先 Edge 尝试未留独立产物，仅能判为 **Web 侧副作用（推断）**；保留未删、**不计入 P0-06 结果**。red 首轮 `origin TBD` 记录保留于 review §7，本节据 lead 说明补记；与 `readback-05 count=10` / red `--list`=10 一致，不影响主会话 41 events/sha。
- **lead 决定（2026-12-17 23:49，README §10）与最终结论**：① **接受 RUN-03 “本地 pending→确认”瞬态未截取例外（不重跑）**——accepted 23–41 ms、无独立乐观气泡；代码有 pending 文案/禁重入/回执后才计 accepted，但未留 pending 画面；为不改已审计 41 events 基线、不新增计费，接受并永久披露（README §9.3/§10）；② **RUN-02 generation 与 RUN-06 重开旧页按 §4 并入 P0-07**（P0-07 将显式记录 epoch/generation gate、旧帧拒收与恢复对账；P0-06 不补跑）；③ **workspace P0-06 保持 `[ ]`**（即使结论通过（有保留）；§0.3 前置 P0-03/P0-04 未收口；不升级前置）。**最终结论：通过（有保留）**；首轮字面部分通过记录保留于 review §8 与本表首轮说明，作为审计轨迹。red 不擅自替 lead 接受例外；若 P0-07 未覆盖并入项，应在 P0-07 验收时重开。
- **必须保留的保留项**：RUN-03 pending 瞬态未截取（lead 例外、永久披露）；RUN-02 generation（并入 P0-07）；RUN-06 首屏 25/41 + 旧页未点（旧页并入 P0-07）；RUN-01 UA 未抓包；停止 -11 ms 显示；文本增量含 reasoning（首轮 389 vs 正文 89；停止轮 815 全 reasoning；工具轮 1677 vs 619）；工具轮 619 续写；Web 只读 DOM/折叠 read 行；`SessionRunView` 不按 id 恢复；单模型 np/vigo-dsv41-flash（Low）/单实例/模拟器非真机；dry-run 1 次只读 pwsh 已披露；无失败分支/审批/并发多轮/断网/后台/Host 重启/撤销/旧帧（P0-07）；主跑 3 条 user prompt（2 完成+1 停止轮+工具轮）+dry-run 1 条=4 条 prompt 轮，可能计费；时钟：Host JSONL 事件 time 比设备同事件显示晚约 0.8 s（Host 钟快于模拟器），对账用 seq/rpcId/顺序，不用跨钟毫秒（-11 ms 是设备同钟）；list 10 条含 Web 侧空白 `a2962f22…`（推断、非 P0-06、未删）。
- **依赖/顺序声明与 workspace 建议**：§0.3“前一项未通过不做后一项的通过声明”；当前 P0-03/P0-04 仍部分通过、P0-05 通过（有保留）且 workspace 保持 `[ ]` → **P0-06 workspace 保持 `[ ]`**（lead 23:49 已决定），注「红队复核：通过（有保留；lead 接受 RUN-03 pending 瞬态例外；RUN-02 generation / RUN-06 旧页并入 P0-07）；按 §0.3 前置未收口、不勾选」；不得因此升级 P0-03/P0-04/P0-05，也不得写无保留 `[x]`。**后续**：`ecf2fa0` 已含 acceptance 23:54 回填版 + review §9 + 复扫 + README 可选低修；red 已把 `ecf2fa0` 回填本表（本次仅 docs 变更，待 lead 并入最终记录）；workspace 注记由 lead 更新（保持 `[ ]`）；P0-07 交付时重开并入项。

---

## 5. 泄漏与证据卫生审计（摘要）

完整报告：[`artifacts/native/P0-01/red-audit/leaks.md`](../artifacts/native/P0-01/red-audit/leaks.md)；扫描器/原始输出：[`leak-scan.ps1`](../artifacts/native/P0-01/red-audit/leak-scan.ps1)、[`leak-scan.txt`](../artifacts/native/P0-01/red-audit/leak-scan.txt)。

- 扫描时点：21:43:29（387 文件）→ 21:45:37（425）→ 21:54:09（511）→ 22:00:02（558）→ 22:03:19（640）→ 22:06:18（646）→ **22:09:47 与 22:10:32 提交前两次终扫均 651 文件 / 94 值 / 0 命中**（`leak-scan.txt` 最新 22:10:32；覆盖当前树 §2/clean-room 证据、`web/inventory.json`、`web/repro/` 147 文件、acceptance 终稿）。
- **已知秘密字面量反查**：首扫 42 值 → 22:03:19 93 值 → **22:09:47/22:10:32 终扫 94 个去重值**（owner-token×6、credential-secret×16、deviceId×30、cookie-fingerprint×34、anonymous-user-id×8；含 `dsh-native-probe\{home,home-isolation}` 最终 wire 凭据）→ 仓库文本命中 **0**；22:00:02 扫（81 值，当时 wire owner-url 尚在）也 0。
- Cookie 值对 `dsh-remote-*=` 仅命中既有 `tests/unit/pairing.test.ts:124,132` 的合成假值；`dsh-auth-*` 值对、`Authorization: Bearer`、`sk-…`、JWT 值均 0。`dsh-remote-e2e` 等目录只存在于 `%TEMP%`。
- 未发现真实用户 DSH_HOME 数据/真实会话/项目源码/账号/模型清单进入仓库；Web 证据全部来自 `2.0.1.3:3081` 隔离实例，页面为未配置初始态；无真实桌面 127.0.0.1:55064 数据。
- **已修复并关闭**：LEAK-01（`baseline-commands.log` → `.txt`，`git check-ignore` 无命中）；LEAK-02（静态产物绝对路径已去）；**LEAK-06**（`30-*` 已删、27/29/31 PNG 打码、全部 `.txt/.json/.html` 二次 sanitize；red 22:03/22:09 两轮复扫 web **main+repro 301 文件** strict 正则 **0 命中**；文档已改为 Host 页面内目录对话框）；LEAK-03 隔离 UUID（低，可接受）。
- **仍保留（低）**：LEAK-04 `.gitignore` 已加 `owner-url*.txt`、`.credentials.yaml`、`.credentials.yml`、`*.revoked`，仍未覆盖 `*+revoked`、`*.har`、cookie jar（当前无实体）；LEAK-05 `%TEMP%` runtime 存凭据（仓库外、不入库，待 lead 收尾清理；3083/3084 已停、owner-url 已删；**3090 已停**（22:07 起无监听）；**22:09 查 3080 仍监听 PID 35676**（web-inventory）→ 待她/lead 停）。`docs/native-web-inventory.md` 已改 `<本机>`/`%TEMP%`（`C:\Users` 0 处）；`P0-03/spike/docs-sources.md:82` 1 处环境路径（低）；P0-03 原始证据已清理（误触宿主目录截图/dump 已删）；`dsh-native-*` 等 `%TEMP%` 目录仍有隔离凭据（不入库）。

- **P0-04 专项（22:46 初扫 / 22:49 终扫，red 独立扫描 `leak-audit-p04.cjs` → `leak-audit-p04.txt`）**：仓库 **505 文本（初扫 502）/ 139 个已知值（含 P0-04 runtime owner token、隔离凭据、deviceId、cookie fingerprint 与用户 `refs.NP_API_KEY`）/ 0 命中**；P0-04 100→103 个文本高风险模式 0；`hilog` 53 行无凭据；作者 `fixtures/leak-scan.json` 32 文件/50 字面量/0、`web/leak-scan.json` 54 文本/0 与 red 一致。**`ui-07/08` + 截图 `p04-07` 的 `C:\Users\sun\AppData\Local\Temp\dsh-p0-test\native-p04\a\same-name\notes.txt` 属隔离测试夹具环境路径（非秘密、无真实项目/凭据）→ red 裁定可接受（低）**；`dsh-native-p04` runtime（owner-url、隔离 `.credentials.yaml` 等）只在 `%TEMP%`、未入库，留待最终清理。详见 `artifacts/native/P0-04/red-audit/review.md §6`。

- **P0-05 专项（23:24 终扫，red 独立扫描 `leak-audit-p05.cjs` → `leak-audit-p05.txt`）**：仓库 **645 文本 / 227 个已知值（P0-05 新增隔离凭据/设备指纹；owner-token 3、credential-secret 9、cookie-fingerprint 106、deviceId 104、anonymous-user-id 3、generic 2）/ 0 命中**；P0-05 **128** 个文本（含 red-audit）高风险模式 **0**；mock state raw cookie/auth **0**；P0-05 `C:\Users\sun`/`AppData\Local\Temp` **0**；`hilog` 61 行日志（+5 注释）敏感模式 **0**；`dsh-native-p04` runtime 只在 `%TEMP%`、未入库，留待最终清理。详见 `artifacts/native/P0-05/red-audit/review.md §6`。

- **P0-06 专项（首扫 23:42 red → 23:49 lead 修订重扫 → red 23:49:55 复扫）**：首轮 red `leak-audit-p06.cjs` → `leak-audit-p06.txt`：**688 文本（red 口径）/ 283 已知值 / 0 命中**、P0-06 40 文本高风险 0、Web 0 路径、hilog 0 敏感、快照 0 路径；**发现（LOW，隔离测试路径，非秘密，同类 P0-04 已裁可接受）**：作者 leak-scan 仅报 5 文件（4 device dump + README），但 **host 7 JSON 也含隔离路径/编码路径**（`readback-01/02` 的 `hostTruth.path` 目录名 `--C-Users-sun-…`、`readback-03/04/05` 的 `toolCheck.allToolCalls[0].arguments` 完整 cwd + 编码路径、`workspace-before/after.json` 的 `workspace` 完整 cwd）→ **README §7“readback JSON 已全部脱敏”/leak-scan note 不实**（`envPathRe` 不匹配 JSON 转义双反斜杠/编码目录）→ docs must-fix（OPEN-29，不阻断主会话证据）。**lead 处置（`33f2079`）**：README §7/§9.9 撤回旧声明并如实披露 7 个 host JSON；leak-scan 扩为四类规则（literal-backslash / json-escaped-backslash / dash-encoded-dir / posix-users-sun）并重跑 **946 文本 / 283 值 / 0 秘密 / 0 高风险 / 16 文件含隔离测试路径**（4 dump + 7 host JSON + README/扫描器/red-audit）；§0/§7 计数统一为修订版。**red 23:49:55 复扫**（`leak-audit-p06-after-fix.txt`）：**692 文本（red 口径）/ 283 值 / 0 命中 / 高风险 0 / 16 路径文件**（host 7 = readback 5 + workspace 2；Web 0；hilog 0），与修订版一致 → **must-fix 关闭**。详见 `artifacts/native/P0-06/red-audit/review.md §7` 与 §9。

---

## 6. 后续验证清单（P0-03–P0-07 与 T1–T4）

完整检查表（前提/步骤/必须观察/证据/执行者/红线/映射）见 [`artifacts/native/P0-01/red-audit/verification-plan.md`](../artifacts/native/P0-01/red-audit/verification-plan.md)。摘要：

| 编号 | 必做核心 | 状态 | 执行 |
|---|---|---|---|
| **P0-03 认证与 HTTP** | 同左清单；**已实测**：HEAD 200/401、只读 session/list、冷启动、401→清凭据→重配对、403→恢复/不循环、leave/logout/re-pair、模式切换、hilog 无凭据；**缺口**：设备端端口隔离、跨源 3xx、Asset 边界、Host 撤销、Preferences 独立核 | **部分通过（有保留）** | lead 设备 + red 复核（AUTH-01–08）；见 §4A |
| **P0-04 会话只读** | **已实测**：只读列表（5 条/空列表/同名目录/空对话）、events 多页（22→46、19→27/2 页到底）、删除 not-found、Web 73/73、分页 39/39、只读（13 读+设备 5 文件 0 变化）；**缺口**：DATA-05 官方 Web 删除不可构造（Host 删除替代）、DATA-06 无最近消息字段、Web end-seed Host 写入、设备错误 UI、S_B 未开 Web 正文 | **部分通过（有保留）**；交付 `f153d1c` | lead 设备 + p04-fixtures/web + red 复算（§4B） |
| **P0-05 实时流** | **已实测**：101+3 响应头、设备 Cookie/Origin 存在性、首帧 2–30 ms、快照/增量、第 8/9 轮 prompt 对照、A/B 并发与取消隔离、错误/结束/1000·1001·1008、64–1024 KB 大帧、binary、`--no-pong` 9.039 s、401/403；55 测、回放 38/38、s-ref 76/76、mock 27/27；**缺口**：MUX-06 `受限`（设备不 offer deflate）、>1 MiB 未压测、畸形帧仅单测、真实 Host `end` 未观察、control 投影值未对账、模拟器/单模型 | **通过（有保留）**；交付 `e5e2629` / docs `c76cc30` / 收口 `33038bb`；MUX-06 `受限`；§0.3 前置 P0-03/P0-04 未收口（workspace 保持 `[ ]`，选 (b)） | lead 设备 + p05-mock + p05-wire + red 复算（§4C） |
| **P0-06 原生最小会话** | 开发入口新建测试会话→订阅首快照→发唯一 `P0-06-<nonce>`→增量/完成/最终历史→第二条+停止→只读工具；电脑端核对同会话/无重复/停止一致；**核心不挂 Web** | **通过（有保留）**；RUN-01/02/04/05/07 已实测；RUN-03 核心已实测（pending 瞬态未截取，lead 接受例外并永久披露）；RUN-02 generation、RUN-06 旧页并入 P0-07；60/60 测、JSONL 16 帧/42 行/41 events、readback 24/29/36/38/32、Web 13/13、workspace `6e94eadc…` 不变；交付 `4208d6f` + docs `1ca94f9` + 收口 `33f2079` + 最终回填 `ecf2fa0`；docs must-fix 已修；workspace `[ ]`（§0.3）；保留/发现见 §4D.3 | lead 设备 + agent Node Host 真相/Web 对照 + red（RUN-01–07） |
| **P0-07 恢复与故障注入** | 发送回执前断网、流中断网、退后台、切会话、Host 重启、身份撤销、晚到旧帧；最终快照/耗时/重复数/遗失数；不自动重发；不确定显示“结果未知”；退避 1/2/4/8/15/30s+抖动；旧事件不污染新连接 | 未开始 | lead 设备（断网/后台）+ agent Node（Host 停启/撤销/真相）+ red 复算（REC-01–09） |

**T1–T4 映射摘要**：T1 → P0-03 + REC-06（注意“仅电脑批准”的批准方式须记录；本轮未做 Web 人工点击批准）；T2 → P0-04/05/06（P0 最小子集）；T3 → P0 仅可声称 MUX 并发 + 切会话不串 + 停止一致，**C 待答/审批/旧按钮/草稿属于 P2，不能声称完整 T3**；T4 → P0-07 各场景。T5–T10 不属 P0 验收（T10 仅本台账的卫生扫描部分）。完整表见 verification-plan §6。

**红线**：不得用假数据/桩响应、编译通过、单测通过、HTTP 200、WS 101 单独冒充完成；不得用完整 Web/隐藏 WebView/注入/读 DOM 冒充原生；不得试写探测、绕过配对、改 Host 信任策略、用 `/connect` 当配对；不得自动重发/把不确定当成功；不得泄漏凭据；不得把未测项写绿。

---

## 7. 待办 / 问题台账（Open Items）

| ID | 严重级 | 问题 | 责任 | 状态 |
|---|---|---|---|---|
| OPEN-01 | 高（验收阻塞） | **已关闭（22:08–22:09）**：B4 最终 HAP `D250…`/1,678,942 B（21:55:01，updateTime 21:55:01.833，源码 21:54:52 后未改）；**当前树全量 §2 复跑 39/39 pass + clean-room 34/34 executed（0 up-to-date）**，clean HAP `3CE84156…`/1,678,942 B，141 条目 140 同（仅 `ets/sourceMaps.map`）→ 当前树可全新编译且与 B4 内容等价；证据 `clean-build-final-*.txt`（§3.3 末/§3.4） | lead | **已关闭** |
| OPEN-02 | 中（证据） | `baseline-commands.log` → 已改名 `baseline-commands.txt`（21:45）；`git check-ignore` 无命中 | lead | **已关闭** |
| OPEN-03 | 中 | **已关闭（22:08–22:09）**：`docs/native-web-inventory.md` 22:08 终版 372 行/69,784 B；`inventory.json`（24,856 B，valid，34 entries/27 shortcuts/8 states/14 gaps）、`repro/` 147 文件 + `repro-manifest.json` 已落盘；`_*.mjs` 全清（仅 `README.md run.mjs sanitize.mjs lib/`）；`C:\Users` 0 处、strict 0 命中、60 链接 0 悬空 | web-inventory | **已关闭** |
| OPEN-04 | 中 | `docs/native-contracts.md` 22:03:15 终版 223,093 B/1453 行，§0–§12+附录；C-01 关闭 | contract-scout | **已关闭** |
| OPEN-05 | 中 | wire 终批 21:57:07 passed 82/76/6/0；README（14,635 B）/FINDINGS（38,930 B）已落盘；§11 对账完成；首批 deflate 失败史保留 | wire-prober / contract-scout | **已关闭** |
| OPEN-06 | 低 | `.gitignore` 已加 `owner-url*.txt`、`.credentials.yaml`、`.credentials.yml`、`*.revoked`；仍未覆盖 `*+revoked`、`*.har`、cookie jar（当前无实体） | lead | 部分 |
| OPEN-07 | 低 | `%TEMP%` 隔离 runtime 存有凭据（`dsh-remote-e2e`、`dsh-native-inventory*`、`dsh-native-probe`、`dsh-native-p03/p03b`、`*-repro` 等）；3083/3084 已停、owner-url 已删；**3090 已停**（22:07 起无监听）；**22:09 查 3080 仍监听 PID 35676**（web-inventory 收尾）→ 待停并清 runtime（LEAK-05）；`dsh-red-clean-build*` 三副本已删 | lead / web-inventory | 待收尾（仅 3080） |
| OPEN-08 | 低 | 无模型/账号配置：隔离 profile 未配置模型 → P0-06 的流式/工具/停止可能受限；需 lead 决定是否配置测试账号（计费）或如实标受限 | lead | 待决策 |
| OPEN-09 | 低 | T1“仅电脑批准”方式：用 owner RPC allow，未做 Web 设置页人工点击批准；建议写清限制 | lead | 待决策 |
| OPEN-10 | 低 | 旧版 E2E 截图/记录（`docs/e2e-verification.md`）不是本轮证据；不得复用为“已实测” | 全员 | 已声明 |
| OPEN-11 | 低 | P0-02 `endpoints-summary.json` 曾含绝对路径；已修并复核（LEAK-02） | contract-scout | 已关闭 |
| OPEN-12 | 低 | `artifacts/native/P0-01/web/_explore-initial.html` 系旧名；现保留 1 个 `50-login-401.sanitized.html`（隔离 UUID 非凭据）；临时 HTML 已清 | web-inventory | 已关闭/可接受 |
| OPEN-13 | 中（隐私） | LEAK-06：**已修复并复核**——`30-*` 删、27/29/31 PNG 打码、全目录 `.txt/.json/.html` 二次 sanitize，22:03 复扫 0 命中；文档改为 Host 页面内目录对话框 | web-inventory / lead | **已关闭** |
| OPEN-14 | 中→低 | P0-03 README/hilog/B4 已补：AUTH-01/02/03/04/07 已实测；仍缺 AUTH-05 设备端、AUTH-06、Asset 边界、persisted=false、http 错误码、Host 撤销、Preferences 独立核（见 §4A.2） | lead | 大部分关闭；缺口保留 |
| OPEN-15 | 中 | C-01/C-02/C-03/C-10/C-07 等均已修（22:03:15 终版复核：`C:\Users` 0，retry 残留 0，两批计数一致） | contract-scout | **已关闭** |
| OPEN-16 | 低 | `ui-12-pairing-wait.txt` 已替换 `<pairing code redacted>`（22:04:12）；P0-03 全目录无 NDY3/KE9F 命中 | lead | **已关闭** |
| OPEN-17 | 低 | README §2 已按 B1/B2/B3/B4 绑定证据、`p03-01/02` 过程说明、`p03-03` B2 终态；B4 起为最终结论 | lead | **已关闭** |
| OPEN-18 | 低 | wire README/FINDINGS 已补（22:02）；两批差异/失败史已写；合同 §11 已对齐 | wire-prober / contract-scout | **已关闭** |
| OPEN-19 | 中（验收口径） | **P0-04 DATA-05**：rc.3 无官方 Web UI 删除入口、合同无 `session/delete`（仅 `workspace/archive*`）→ 以“停 Host→删隔离存储 2 文件→重启”+设备陈旧行 not-found 替代；verification-plan 的“经官方 Web UI 删除”前置不可执行 → P0-04 记部分通过（有保留） | lead | 保留（待 lead 决定是否接受例外口径） |
| OPEN-20 | 低 | **P0-04 DATA-06**：`session/list` 无最近消息字段 → updatedAt/lastPromptAt/顺序 + events/Web 气泡对照（非 list 字段级）；Web 单列表隐藏 S_BLANK 而原生显示、S_B 未开 Web 正文 | lead | 保留（产品/范围限制） |
| OPEN-21 | 中（提交前）→ 已关闭 | **已关闭（22:49:54 复核）**：P0-04 交付提交 **`f153d1c8d986bf8165f5903ad660040591e58763`**（short `f153d1c`，`feat(native): P0-04 read-only session list and history`，22:49:44 +0800，父 `9dd143f`；`git show --stat`：141 files changed, 54,767 insertions(+), 34 deletions(-)）已创建；`git status --short` **0 行** / `-uall` 0 项（clean）。README §2/台账 §4B“提交”已回填；`docs/native-workspace.md` P0-04 注记与 README/capabilities 由 lead 同步 | lead | **已关闭** |
| OPEN-22 | 低 | P0-04 环境路径：`ui-07/08`+`p04-07` 含 `C:\Users\sun\AppData\Local\Temp\dsh-p0-test\...\notes.txt`（red 裁定**可接受**，非秘密，测试夹具）；`%TEMP%\dsh-native-p04`（含 owner-url/隔离凭据）与 `dsh-p0-test\native-p04` 留待最终清理（仓库外）；`dsh-native-p04` 3092 在线 PID 26956、3093 已停/删 | lead | 可接受 / 待最终清理 |
| OPEN-23 | 低 | P0-04 未测保留：设备 `gateway/*`、401/403/网络错误/超时、`agent-busy`、`throughSeq` 越界 UI；subagent/side/rewind、附件 image/file、`workspace/follow`、归档/置顶、`replace` 重排、todo/subagent 事件；`turnWindow` 仅 Node、App 每页 6；模拟器/unsigned/单模型（8 轮 prompt 可能计费） | lead | 保留缺口 |
| OPEN-24 | 中（保留/受限） | **P0-05 MUX-06 压缩协商 `受限`**：设备不 offer `permessage-deflate` → 无压缩文本 JSON 可工作（含 1 MiB 帧）；压缩帧/协商失败降级未在设备触发（mock offer→无扩展、P0-02 Node deflate 仅参考）；不得写“压缩已验证”。最小下一步：若 Network Kit 暴露或另一客户端可 offer deflate，设备复测；否则保持受限 | lead | 保留（受限） |
| OPEN-25 | 低 | **P0-05 MUX-05/03/04 未证边界**：>1 MiB / 100 MiB 未压测；服务端畸形帧/未知 streamId 仅单测；1003/1009/1011 未触发；真实 Host `end` 未观察（仅 mock）；真实 Host 取消后服务端资源释放未直接观测；control projections 值与基线未逐项对账（新进程 0/1、旧构建 6）；`workspace/follow`/`observeState`/`$events` 未设备测；`--no-pong` close(0,'The link is down')+error(200,0) 且 UI 标题被 error 覆盖；模拟器单模型/单实例、无弱网/TLS/跨域 | lead | 保留缺口 |
| OPEN-26 | 中（验收口径/依赖） | **P0-05 自身 §3 条件达“通过（有保留）”，但 §0.3“前一项未通过不做后一项的通过声明”**：P0-03/P0-04 仍部分通过 → 不升级前置。**lead 已选 (b)**（`33038bb`）：workspace 保持 `[ ]` + 注「红队复核：通过（有保留）；按 §0.3 前置 P0-03/P0-04 仍部分通过、不勾选、待前置收口」，并写明 MUX-06 受限；README §2 已加 updateTime 0.237 s 低观察说明；另 updateTime 23:12:25.539 比 HAP mtime 23:12:25.776 早 0.237 s（低，时钟/安装时点，证据自 23:12:48 起） | lead | 已按 (b) 记录（`33038bb`）；待前置收口再议勾选 |
| OPEN-27 | 低 | **P0-05 收口 commit `33038bb`**（`docs(native): close P0-05 acceptance record`，23:27:43 +0800，父 `c76cc30`，13 files +5,442/−9）已建并核对：含 `docs/native-acceptance.md`、red-audit 9 文件、README 低观察、capabilities §6.2/§7、workspace P0-05（保持 `[ ]`，选 (b)）；提交后 `git status --short` 6 行/`-uall` 12 项为 P0-06 开工（`NativeWorkspacePage.ets` 修改 + `run.ts`/`SessionRunView.ets`/`run.test.ts`/P0-06 证据/tools，lead 未提交，勿动）。遗留：`dsh-native-p04` runtime 凭据在仓库外，待最终清理；S_STREAM 当前 cursor 86（end-seed seq 86，red 只读快照确认） | lead | **已关闭**（P0-05 收口）；runtime 清理待 |
| OPEN-28 | 中（验收缺口）→ 已关闭 | **已关闭（lead 23:49 决定；README §10）**：① **接受 RUN-03“本地 pending→确认”瞬态未截取例外（不重跑）**——accepted 23–41 ms、无独立乐观气泡；代码有 pending 文案/禁重入/回执后才计 accepted，但未留 pending 画面；为不改已审计 41 events 基线、不新增计费，接受并永久披露（README §9.3/§10）；② **RUN-02 generation 与 RUN-06 重开旧页并入 P0-07**（P0-07 显式记录 epoch/generation gate、旧帧拒收与恢复对账；P0-06 不补跑）；③ 首轮“部分通过（有保留）”按 §4 字面记录保留为审计轨迹；最终 **通过（有保留）**（§4D）。若 P0-07 未覆盖并入项，应在 P0-07 验收时重开 | lead | **已关闭**（lead 例外 + P0-07 并入；最终通过（有保留）） |
| OPEN-29 | 低（证据卫生·docs must-fix）→ 已关闭 | **已关闭（`33f2079` 修正；red 23:49:55 复扫确认；可选低 `ecf2fa0` 亦修）**：README §7/§9.9 已撤回“readback JSON 已全部脱敏”，如实披露 host 7 JSON（readback-01/02 的 hostTruth.path dash 编码目录；03/04/05 toolCheck arguments JSON 转义完整路径 + 编码目录；workspace-before/after 完整 cwd）；leak-scan 扩为四类规则重跑 **946/283/0/0/16**（4 dump + 7 host JSON + README/扫描器/red-audit）；§0 统一 946（原 926/932 混用）、§2 改为 7m42s；red 独立复扫 **692/283/0/0/16**（`leak-audit-p06-after-fix.txt`）一致。LOW、非秘密、不阻断证据。**可选低项已在 `ecf2fa0` 修**：README §7 generatedAt → `leak-scan.txt` 15:49:22.651Z / `leak-scan.json` 15:49:23.148Z；README 首行状态→「作者交付完成 → 红队复核：通过（有保留）」、§9 标题→「红队已复核」、§0 段同步“首轮部分通过→最终通过”；red 复核 4+/4− diff 一致 | lead | **已关闭**（含可选低已修） |
| OPEN-30 | 低（状态/列表）→ 已关闭 | **已关闭（`33f2079` 已记；来源为 lead 交代·非确证）**：`readback-04-final` 9 条 → `readback-05-after-web` 与 red 23:41 `--list` **10 条**，多出空白 `session-a2962f22-26a1-48ed-9564-266919f1d270`；lead 交代：23:34:14.9 早先一次临时 Edge owner 登录（设备 `f58376cd…`）后 1.3 s 官方 Web 在最近工作区 `b\same-name` 自动建空白会话（createdAt 23:34:16.169、JSONL 351 B 仅 header、cursor 2）；早先尝试未留独立产物，只能判 **Web 侧副作用（推断）**；未删、不计入 P0-06 结果；README §4/§5/§8/§9.10 已改 | lead | **已关闭**（推断来源已披露） |
| OPEN-31 | 中（验收口径/依赖）→ 已决定 | **lead 23:49 决定：P0-06 workspace 保持 `[ ]`**——最终通过（有保留），但 §0.3 前置 P0-03/P0-04 仍未收口（P0-05 通过（有保留）亦 workspace `[ ]`）→ 不勾选、不升级前置；注「红队复核：通过（有保留；lead 接受 RUN-03 pending 瞬态例外；RUN-02 generation / RUN-06 旧页并入 P0-07）；按 §0.3 前置未收口、不勾选」。前置未收口前不得写无保留 `[x]`；lead 更新 workspace 注记（本轮不改勾选） | lead | **已决定（保持 `[ ]`）** |
| OPEN-32 | 低 | **已关闭（`33f2079` → `ecf2fa0` 均已建并核；red 23:54 已回填）**：`33f2079`（`docs(native): record P0-06 red review and fix evidence hygiene`，23:49:24 +0800，父 `1ca94f9`，**16 files +4,192/−46**：acceptance 首版 + red-audit 11 文件 + README must-fix + leak-scan 四类规则修订版）；**`ecf2fa0`**（完整 `ecf2fa03ee95e4b152b8686859910ade562b2069`，`docs(native): close P0-06 as pass with reservations`，23:52:29 +0800，父 `33f2079`，**4 files +84/−33**：acceptance 23:54 回填版 + `review.md` §9 + `leak-audit-p06-after-fix.txt` + README 可选低修）；**P0-06 收口链完整：`4208d6f`→`1ca94f9`→`33f2079`→`ecf2fa0`**；red 已把 `ecf2fa0` 回填 §4D/§8/顶部/§0 | lead / red | **已关闭** |

> 提交与收尾记录（lead，22:12）：① 三段“提交”字段已回填 `eddeab7` / `5998b7c` / `e232887`；② 已清 `%TEMP%\dsh-native-{inventory*,probe,p03,p03b}` 与 `dsh-red-clean-build*`；`dsh-native-p03b` 已停（3090 释放）、3081/3083/3084 已停；**3080 PID 35676 并非 web-inventory**——启动于 18:00:33（早于本轮），父进程为 `node tools/probe/serve.mjs run --host 2.0.1.3 --port 3080 --runtime %TEMP%\dsh-pairing-serve-3080`，属既有 E2E 实例，本轮未动（3082 同为既有）；③ `docs/native-capabilities.md` §1 已改“3090（3091 未用）”；④ 遗留低项：`P0-03/spike/docs-sources.md:82` 环境路径、`LEAK-04` 未覆盖 `*+revoked`/har/cookie jar（当前无实体）。**P0-01/02 通过（有保留）；P0-03/P0-04 部分通过（有保留，见 §4A/§4B）；P0-05–P0-07 未开始。**

> 文档审查发现（web-inventory / contracts）将在此表与 §3.5/§4 追加；作者修正后 red 复核并注明。

### 7.1 文档审查记录 — `docs/native-contracts.md`（首读 21:50，文件版本 21:49:40 / 42,732 B / 377 行；**半成品**）

> 已把下列问题发 contract-scout 并抄送 lead；待作者修订后复核。**当前结论：不能据此写 SDK，不能算 P0-02 通过。**

| 编号 | 级别 | 问题 | 状态 |
|---|---|---|---|
| CONTRACT-C01 | 高 | 文档只到 §3.8；正文引用的 §4（session 各方法）、§7（启动依赖/非 DOM 路径）、§10（错误码）、§11（wire 对账）缺失；开头的“可直接据此写原生 SDK”暂不成立。P0 的 12 个端点（session/cancel, control, create, events, follow, list, observeState, page, prompt, state, wait, workspace/follow）尚未逐个展开 | 待补 |
| CONTRACT-C02 | 高 | 多处写「已实测（wire-prober）」但 `artifacts/native/P0-02/wire/` 21:50 时不存在（只有 static/）；涉及 OPTIONS 404、HEAD 200/401、session/list 200+args 错误、101+Accept、无 extensions、session/control baseline 首帧、端口 3083。证据落盘并可在 §11 按文件行引用前，应降级为「wire-prober 回报，回执待落盘」，不得计入已实测 | 待修 |
| CONTRACT-C03 | 中 | §0.1 写 `endpoints-summary.json` 149,540 B；实际 149,541 B（P0=12/P1=70/other=246 与 meta 一致） | 待修 |
| CONTRACT-C04 | 中 | §3.4 上行（uplink）段保留了未决问号（“服务端在 openStream 里消费/释放？——…”）；合同不得留疑问句，应查源定句或标「未查，P0 不发上行 item/end」 | 待修 |
| CONTRACT-C05 | 中 | §1 的「无页面注入依赖（§7）」缺 §7 逐项论证：P0 所需数据各走哪条非 DOM 路径、启动还缺哪些 Web boot 数据（clientId/peer/generation 等） | 待补 |
| CONTRACT-C06 | 低 | 行 5 “独立 runtime 端口 3083、隔离 home”与行 74/152 “wire-prober 首轮”应统一实例/端口/时间/home 来源，勿混入 3081/3082 初版 e2e | 待修 |
| CONTRACT-C07 | 低 | 行 3 含本机绝对路径 `C:\Users\sun\...`；建议改相对描述（非秘密） | 待修 |
| CONTRACT-C08 | 低 | 手册 §3 要求的每行字段（版本/包+源码位置/真实方法/样例文件/字段可空性/权限/超时取消/重试规则/匹配测试/原生入口/降级方式/验证日期）尚未在 §4 覆盖 | 待补 |
| CONTRACT-C09 | 低 | §2.7 示例已正确标“未实测”；P0-02 还要求**真实**脱敏请求/响应/状态样例（list 成功/失败、control baseline、follow snapshot 等），待在 §11 或 wire 目录补 | 待补 |

**已核通过（首读）**：§0 证据状态词表与“源码/实测”约定；§2.4 状态码矩阵列了触发/HTTP/错误码/源码行；§2.7 明确标注未实测样例；§2.8 Cookie 名=base64url(sha256(origin))→端口不同名不同（与仓库既有 `core/pairing.ts` 实现方向一致）；§3.1 明确“无子协议、压缩需客户端请求、≥1024 才压”、§3.2–3.7 覆盖帧类型/生命周期/背压/心跳/关闭码/无重放，且对未实测项（1009、原生实际握手、header.version）做了标注。**行号引用抽查待完整版。**

### 7.2 文档审查记录 — `docs/native-contracts.md` 二读（21:57，21:56:45 版：124,255 B / 941 行，§0–§5）

**二读结论：§4–§5 质量高（可作实现依据的主体），但仍不能算 P0-02 通过**——§6–§11 仍缺 + 若干 must-fix。已把下列问题发 contract-scout（21:57）。

| 编号 | 级别 | 问题 | 状态 |
|---|---|---|---|
| CONTRACT-C01（续） | 高 | 仍只有 §0–§5；正文引用的 §6（授权/§6.4）、§7（启动依赖/§7）、§10（错误码）、§11（wire 对账/§11.3）不存在。§7 必须逐项回答“启动所需数据是否依赖页面注入”，并给出非 DOM 路径与缺项（clientId/peer/generation 等） | 待补 |
| CONTRACT-C02（续） | 高 | §4.13 行 744 仍写首轮 `79 checks：72 pass / 6 info / 1 fail`、时间 21:53–21:54；wire 21:57:07 已 `passed`：**82 checks / 76 pass / 6 info / 0 fail**，`ws-deflate-negotiation` 现 pass（`compressedFrames=1 inflatedFrames=1 decoded=true`）。须更新计数与 deflate 措辞，并在 §3.1/§11 保留“首轮 inflate Z_BUF_ERROR、修复后通过”的两次记录 | 待修 |
| CONTRACT-C03（续） | 中 | §0.1 仍写 `endpoints-summary.json` 149,540 B；实际 149,541 B | 待修 |
| CONTRACT-C04 | — | §4.7 已定句「P0 流一律不发送 item/end 上行帧」，无问号；已修 | **已关闭** |
| CONTRACT-C05（续） | 中 | §1 仍引 §7 论证“无页面注入依赖”；等 §7 落盘 | 待补 |
| CONTRACT-C07 | 低 | 行 3 仍含 `C:\Users\sun\...`（非秘密，建议相对描述） | 待修 |
| CONTRACT-C08 | — | §4.13 合同登记表 14 列（功能/端点/源码/真实方法/样例/可空性/权限/超时取消/重试/测试/入口/降级/状态/日期）已覆盖手册要求；状态多标 `unknown` 诚实 | **已关闭** |
| CONTRACT-C09（续） | — | §5.7 已补真实脱敏样本并引 `wire/frame-*.json`；`§4` 大量引用真实 wire 路径（抽查 `04-mux.json` main.follow/control、frame-* 与 run-summary 一致） | **已关闭** |
| CONTRACT-C10 | **中（危险建议）** | §4.8（行 643）“网络超时/重试时用同一个 requestId 重发”与 §4.13（行 756）“回执丢失 → 用同 requestId 重试一次”与手册 §4/§9（行 41、87）“**不自动重发**、先查状态、无法确认显示结果未知”冲突。须改为：`requestId` 幂等仅作**用户显式重试/回读后**的安全网；P0 **不得自动重发**；回执不确定先读 events 的 `source.rpcId`/state | 待修 |

**二读已核通过**：§4.0 的准确 `args` 键（`session/list` 唯一 `_request`，其余 `request`；`session/control`/`workspace/follow` 为 `{}`）与 12 个 P0 端点逐项；§4.1 list 排序/无分页/`updatedAt` 语义与实测键集；§4.3 `session/events` 分页算法与终止条件、`hasMore=cut>0`、`throughSeq` 固定；§4.4 follow 快照/`assistantStream`/取消静默/无重放；§4.5–4.10 state/observeState/control/prompt/cancel/wait；§4.12 错误码；§4.13 合同登记表；§5 事件模型/稳定键/真实样本；对未实测边界（多页翻页、冷会话、running 取消、幂等重发、steer、observeState 等）逐条标了未实测。**行号引用未逐一复读源码，按“已核源码”采信并保留抽查权。**

---

## 8. 更新记录

| 时间 | 更新 | 人 |
|---|---|---|
| 2026-12-17 21:50 | 创建台账：记录模板、环境矩阵、P0-01 记录（进行中/基线通过有保留）、P0-02 占位、泄漏摘要、P0-03–07 清单索引、问题台账 | red-verifier |
| 2026-12-17 21:52 | LEAK-06：web 证据真实主目录泄露 → 已报 web-inventory/lead；leaks.md 更新 | red-verifier |
| 2026-12-17 21:56 | 二读 contracts（半成品 42,732 B）→ C-01..C-09 发 contract-scout | red-verifier |
| 2026-12-17 21:57 | wire 二次跑通过（82/76/6/0，deflate pass）；合同 124,255 B 二读 → C-01/C-02/C-03/C-10 等发 contract-scout | red-verifier |
| 2026-12-17 21:59 | 新增 §4A P0-03 部分记录；更新 §3.4 最终 HAP/39 测、§7 问题台账与 §7.2 审查记录 | red-verifier |
| 2026-12-17 22:05 | P0-02 终审通过（有保留）：contracts 223,093 B/1453 行、wire 终批 82/76/6/0、README/FINDINGS；C-01..C-10 全部关闭；改写 §4 P0-02 记录 | red-verifier |
| 2026-12-17 22:07 | P0-01 功能盘点审查（主体通过，§3.5）；LEAK-06 关闭、终扫 0/93；新增 §4A.2 P0-03 终审（README+hilog+B4→部分通过有保留）；审 `docs/native-capabilities.md`；更新 §0/§5/§7 | red-verifier |
| 2026-12-17 22:08 | **当前树全量 §2 复跑**（39/39；增量 build 33 tasks/15 executed/18 up-to-date；exit 0）+ **clean-room**（34/34 executed；0 up-to-date；clean HAP `3CE84156…`/1,678,942 B；141 条目 140 同，仅 sourceMaps.map）；副本已删；证据 `clean-build-final-*.txt`；更新 §3.3/§3.4/§0/§7 | red-verifier |
| 2026-12-17 22:10 | web-inventory 收尾复核（inventory.json/repro 147/临时脚本清/`C:\Users` 0）；`docs/native-web-inventory.md` 22:08 终版；LEAK-06 复核 0；22:09:47/22:10:32 终扫 651 文件/94 值 0 命中；OPEN-01/03 关闭；更新 §3.5/§5/§7 | red-verifier |
| 2026-12-17 22:12 | lead 交付提交：`eddeab7`（P0-01）、`5998b7c`（P0-02）、`e232887`（P0-03）；回填三段“提交”字段；清理 `%TEMP%` 自建 runtime；注明 3080/3082 为既有实例（未动） | lead |
| 2026-12-17 22:49 | **P0-04 红队独立复核（§4B）→ 部分通过（有保留）**：47/47 测、HAP `7C96…`/1,841,052 B/22:27:37.596 与 updateTime 22:27:40.223 一致、增量 build HAP 未变；分页 39/39 独立复算（18 full 并集）、web 73/73、post-web 18/18、readonly 13 读；设备 dump/截图/hilog 抽查一致；代码只读审计（仅 list/events）；泄漏独立扫 502 文件/139 值 0 命中（`ui-07/08` 环境路径裁定可接受）；记 OPEN-19..23；**P0-03 不升级** | red-verifier |
| 2026-12-17 22:49 | red 复核产物：`artifacts/native/P0-04/red-audit/{review.md,consistency-checks.cjs/.txt,leak-audit-p04.cjs/.txt,build-check.txt,device-facts.txt,unit-tests.txt}`；**待办：lead commit P0-04 并回填 SHA；P0-04 勾选建议暂不勾（注记 部分通过·有保留）** | red-verifier |
| 2026-12-17 22:50 | lead P0-04 交付提交 **`f153d1c`**（`feat(native): P0-04 read-only session list and history`，22:49:44 +0800，父 `9dd143f`；141 files changed, 54,767 insertions(+), 34 deletions(-)；commit 后 `git status --short` 0 行）；red 22:49:54 复核 `git show --stat` 与 clean，回填 §4B“提交”/Must-fix/OPEN-21/§0/§6/§8（结论保持 **部分通过（有保留）**；workspace P0-04 保持 `[ ]`+注记，由 lead 改） | lead / red-verifier |
| 2026-12-17 22:50 | lead docs 回填提交 **`60af004`**（完整 `60af004ba27aabc1ca884ab93888f801e76d5b84`，`docs(native): record P0-04 delivery commit and review`，22:50:36 +0800；5 files changed, 17 insertions(+), 14 deletions(-)：`artifacts/native/P0-04/README.md`、`red-audit/review.md`、`docs/native-acceptance.md`、`docs/native-capabilities.md`、`docs/native-workspace.md`（P0-04 仍 `[ ]` + 部分通过·有保留注记）；提交后 `git status --short` 0 行）；red 回填 §8/顶部/§4B“提交” `60af004` → **P0-04 收尾完成**（部分通过·有保留；不升级 P0-03） | lead / red-verifier |
| 2026-12-17 23:20 | lead P0-05 交付提交 **`e5e2629`**（`feat(native): P0-05 native mux websocket stream probe`，23:20:24 +0800，父 `c037b67`；151 files changed, 100,336 insertions(+), 84 deletions(-)）；docs 回填 **`c76cc30`**（`docs(native): record P0-05 delivery and capabilities`，23:20:49 +0800，父 `e5e2629`；3 files changed, 31 insertions(+), 7 deletions(-)：README/capabilities/workspace）；red 23:21:18 复核 `HEAD=c76cc30`、status 0 行 / `-uall` 0 项 clean | lead / red-verifier |
| 2026-12-17 23:27 | **P0-05 红队独立复核（§4C）→ 通过（有保留）**：55/55 测（exit 0，0.24 s）；HAP `F730…`/2,126,368 B/23:12:25.776 与设备 updateTime 23:12:25.539/installTime/版本独立核对；增量 build exit 0、1 s 750 ms、33 tasks（15 executed/18 up-to-date）、HAP 未变；93 条断言 0 失败（24 dump 关键字段、mock state 01–07、round 8/9、replay 38/38、s-ref 76/76、selftest 27/27）；只读快照确认 seq 86 `session/end-seed`；独立泄漏扫 645 文件/227 值 0 命中；记 OPEN-24..27；**P0-03/P0-04 不升级** | red-verifier |
| 2026-12-17 23:27 | red 复核产物：`artifacts/native/P0-05/red-audit/{review.md,consistency-checks.cjs/.txt,leak-audit-p05.cjs/.txt,unit-tests.txt,build-check.txt,device-facts.txt,s-stream-snapshot-readonly.json}`；**MUX-06 `受限`、保留项 OPEN-24..26；P0-05 勾选建议见 §4C.3（lead 决定）；待 lead docs 回填 commit** | red-verifier |
| 2026-12-17 23:27 | lead P0-05 收口提交 **`33038bb`**（完整 `33038bb0bfbf2ff6e283dfa7128658f3e453da58`，`docs(native): close P0-05 acceptance record`，23:27:43 +0800，父 `c76cc30`；**13 files changed, 5,442 insertions(+), 9 deletions(-)**：`docs/native-acceptance.md`、`artifacts/native/P0-05/red-audit/` 9 文件、`P0-05/README.md`（+1 low 观察）、`docs/native-capabilities.md`（§6.2/§7）、`docs/native-workspace.md`（P0-05 保持 `[ ]`，选 (b)：通过（有保留）、§0.3 前置未收口暂不勾选、MUX-06 受限））；red 复核 `git show --stat`/文件清单，回填 §8/§4C 提交字段、§0/§6、OPEN-26/27 → **P0-05 收尾完成**（通过·有保留；不升级 P0-03/P0-04）；提交后 6 行/12 项为 P0-06 开工（lead，勿动） | lead / red-verifier |
| 2026-12-17 23:37 | lead P0-06 交付提交 **`4208d6f`**（完整 `4208d6fac9e468292bd7428e7461afbdb620ec14`，`feat(native): P0-06 native minimal session run`，23:37:03 +0800，父 `3308c2f`；**57 files changed, 10,434 insertions(+), 1 deletion(-)**）；docs 回填 **`1ca94f9`**（完整 `1ca94f90944e92e57ff83f061948c6cc33de3357`，`docs(native): record P0-06 delivery and capabilities`，23:38:13 +0800，父 `4208d6f`；6 files changed, 49 insertions(+), 15 deletions(-)：README/build-check/leak-scan/capabilities §6.3+§7/workspace 注记）；red 23:38:46 核 `git status` clean；之后 lead 开工 P0-07（`?? recovery.ts`） | lead |
| 2026-12-17 23:48 | **P0-06 红队独立复核（§4D，首轮）→ 部分通过（有保留）**（后经 lead 23:49 决定 → 23:54 行最终通过（有保留））：60/60 测（exit 0）；HAP `1D1B…`/2,356,058 B/23:29:21.691 与 updateTime 23:29:24.861；独立增量 build 1 s 621 ms/33 tasks（15+18）/HAP 未变；独立多帧 zstd 解码 JSONL 16 帧/42 行/41 events/`7bfca49e…`；89 条断言 0 失败；readback 24/29/36/38/32；Web 13/13；workspace `6e94eadc…` 不变；leak 0/0；**RUN-03 pending 未取证、RUN-02 generation 未显式记录、RUN-06 重开首屏 25/41 → 部分通过**；docs must-fix：host 7 JSON 含隔离路径（README §7“已全部脱敏”不实）、list 9↔10（多 blank `a2962f22…`）、计数 926↔932；dry-run 1 次只读 pwsh 不属红线；workspace 建议保持 `[ ]`（§0.3 前置未收口） | red-verifier |
| 2026-12-17 23:48 | red 复核产物（首轮）：`artifacts/native/P0-06/red-audit/{review.md,consistency-checks.cjs/.txt,jsonl-independent.json,leak-audit-p06.cjs/.txt,unit-tests.txt,build-check.txt,device-facts.txt,session-list-readonly.txt,main-snapshot-readonly.json}`；**待办：lead 确认 `a2962f22…` 来源；修 README §7/§9.9 + leak-scan + 列表数（OPEN-29/30）；决定 pending 例外或补证（OPEN-28）；建 P0-06 收口 commit 后回填（OPEN-32）** | red-verifier |
| 2026-12-17 23:49 | lead P0-06 收口提交 **`33f2079`**（完整 `33f207962e2810ec53c3193fc1347a567ba353c6`，`docs(native): record P0-06 red review and fix evidence hygiene`，23:49:24 +0800，父 `1ca94f9`；**16 files changed, 4,192 insertions(+), 46 deletions(-)**）：acceptance 首版 + red-audit 11 文件 + README must-fix（§7/§9.9 撤回已脱敏、如实披露 host 7 JSON；§4/§5/§8/§9.10 列表 9/10 与 `a2962f22…` 来源；§2 7m42s；§10 lead 决定）+ leak-scan 四类规则重跑 **946/283/0/0/16**；red 23:49:55 复扫 **692/283/0/0/16** 一致 | lead / red-verifier |
| 2026-12-17 23:52 | lead P0-06 最终回填提交 **`ecf2fa0`**（完整 `ecf2fa03ee95e4b152b8686859910ade562b2069`，`docs(native): close P0-06 as pass with reservations`，23:52:29 +0800，父 `33f2079`；**4 files changed, 84 insertions(+), 33 deletions(-)**：`docs/native-acceptance.md`（acceptance 23:54 回填版）+ `red-audit/review.md`（§9）+ `red-audit/leak-audit-p06-after-fix.txt`（新增）+ `P0-06/README.md`（可选低修：首行状态/§9 标题/generatedAt/§0 首轮→最终）；未带 P0-07 在写文件）；red 23:54 回填 `ecf2fa0` 到 §4D/§8/顶部/§0/§6/§7 OPEN-32 → **P0-06 收口链完整**（`4208d6f`→`1ca94f9`→`33f2079`→`ecf2fa0`） | lead / red-verifier |
| 2026-12-17 23:54 | **P0-06 复核后注记与最终结论 → 通过（有保留）**：lead 23:49 决定 ① 接受 RUN-03 pending 瞬态未截取例外（不重跑、永久披露）② RUN-02 generation / RUN-06 重开旧页并入 P0-07 ③ workspace 保持 `[ ]`（§0.3 前置未收口）；docs must-fix 3 项已在 `33f2079` 关闭；red 复扫 0 秘密/0 高风险/16 路径文件一致；首轮字面部分通过保留为审计轨迹；**最终通过（有保留）**；本次回填已由 lead 提交为 **`ecf2fa0`** 并回填（见 23:52 行） | red-verifier |
| 2026-12-17 23:54 | red 更新产物：`docs/native-acceptance.md`（本次回填：§4D 最终通过/提交字段、§0/§5/§6/§7 OPEN-28..32/§8）、`artifacts/native/P0-06/red-audit/review.md` §9 复核后注记与最终结论、`leak-audit-p06-after-fix.txt`（23:49:55 复扫 692/283/0/0/16）；`33f2079` 已含首轮 11 文件；本次回填由 `ecf2fa0` 提交 | red-verifier |
| *(待补)* | **P0-06 已收口闭链**（`4208d6f`→`1ca94f9`→`33f2079`→`ecf2fa0`；SHA 已回填 §4D/§8/顶部/§0/§6/§7 OPEN-32）；P0-07 记录与 T1–T4 证据待补（P0-05 已收尾：交付 `e5e2629`、docs `c76cc30`、收口 `33038bb`；**P0-06 通过（有保留），workspace 保持 `[ ]`**；P0-03/P0-04 仍部分通过） | lead / red-verifier |
