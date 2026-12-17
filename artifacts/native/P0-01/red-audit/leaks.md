# 泄漏与证据卫生审计（P0-01 / P0-02 产出，红队）

- 审计人：red-verifier（独立复核，不参与实现）
- 首扫：2026-12-17T21:43:29+08:00；复扫：2026-12-17T21:45:37+08:00（425 文本文件）；21:54:09（511 文件）；22:00:02（558 文件）；**终扫 2026-12-17T22:03:19+08:00（640 文本文件）**；P0-02 静态摘要修订（21:46:15 生成）后再复核见 §4
- 扫描器：[`leak-scan.ps1`](leak-scan.ps1)（可重跑，只读），原始输出：[`leak-scan.txt`](leak-scan.txt)
- 范围：仓库内全部文本（387 → 425 个文件；`git status --short --untracked-files=all` 的新增/未跟踪文件、`docs/`、`artifacts/`、`tools/`、`scripts/`、`tests/`、`app/` 源码，外加已跟踪文本与已忽略的 `artifacts/native` 文件）；跳过 `.git`、`node_modules`、`app/entry/build`、二进制（PNG/HAP）。
- 扫描输出只记录 `文件:行号 | 规则 | 脱敏片段`；真实秘密值只在本机内存中比对，不落盘、不回显。

## 结论（一句话）

**未发现任何真实认证值（Cookie、owner token、配对 secret、API key、密码）进入仓库。** 首扫在 3 个隔离 runtime 读取 42 个已知秘密值反查 0 命中；**终扫 22:03:19 读取 93 个去重值**（owner-token×6、credential-secret×16、deviceId×30、cookie-fingerprint×33、anonymous-user-id×8；含 `dsh-native-probe/home`、`home-isolation` 的最终 wire run 凭据）对 640 个仓库文本文件字面量反查 **仍 0 命中**。真实用户目录数据问题（LEAK-06）已由 web-inventory 修复并经 red 复扫（0 命中）。未发现需要停用实例的凭据外泄。

| 编号 | 级别 | 问题 | 状态 |
|---|---|---|---|
| LEAK-01 | 中（证据完整性） | `artifacts/native/P0-01/baseline-commands.log` 被 `.gitignore` 的 `*.log` 忽略，提交后验收记录引用的证据不会入库 | **已修**：lead 改名 `baseline-commands.txt`（21:45）；`git check-ignore` 无命中；acceptance 链接已改 |
| LEAK-02 | 低（卫生） | `artifacts/native/P0-02/static/endpoints-summary.json` 的 `source.snapshotPath` 与 `extract-endpoints.cjs` 曾硬编码 `C:\Users\sun\AppData\Local\Temp\dsh-src-rc3` | contract-scout 已修；复核通过（紧凑版 149,541 B，无绝对路径） |
| LEAK-03 | 低（信息） | `artifacts/native/P0-01/web/_explore-initial.html` 含隔离 runtime 的 workspace/session UUID（非凭据） | 判定可接受，建议注明来源/必要时裁剪 |
| LEAK-04 | 低（预防） | `.gitignore` 未覆盖 `owner-url*.txt`、`.credentials.yaml`、`*revoked*`、`*.har`、cookie jar 等将来可能产生的敏感证据 | **部分修复**：lead 已加 `owner-url*.txt`、`.credentials.yaml`、`.credentials.yml`、`*.revoked`；`*.revoked` 不覆盖 `*+revoked`（当前无此实体）；`.har`/cookie jar 未加。当前无命中 |
| LEAK-05 | 信息 | `%TEMP%` 下的隔离 runtime 目录保存有实时凭据（在仓库外，0 命中） | 需验收结束后清理；不得复制入仓库 |
| LEAK-06 | **中（真实用户数据/隐私）** | web 盘点证据含宿主真实主目录列表与真实用户路径：`30-add-workspace.{png,text.txt,snap.json}` 列出 `C:\Users\sun` 下真实子目录；`27/29/30/31` 含 `C:\Users\sun\Documents\deepseek-harness\default-workspace`；`29/30` 截图终端 prompt 可见该路径 | **已修并复核**：`30-*` 已删；27/29/31 PNG 打码；全部 `.txt/.json/.html` 跑 sanitize；22:03 复扫 `Users\sun|AppData\Local\Temp|deepseek-harness|ai_completion|Brawlhalla|ZCodeProject|WPSDrive` **0 命中**（见 §6） |

## 1. 关键筛查结果

### 1.1 已知秘密字面量反查（最高信号）

从本机 `%TEMP%` 的隔离 runtime 读取并仅在内存中持有（**未打印**）：

| 来源（均在 `%TEMP%`，不在仓库） | 提取值 | 命中仓库文本 |
|---|---|---|
| `dsh-remote-e2e/owner-url.txt`、`dsh-remote-e2e-401/owner-url.txt`、`dsh-native-inventory/owner-url.txt` | owner token ×3 | 0 |
| 各 runtime 的 `home/.credentials.yaml`（browser-session secret、remote device-credentials、anonymous id 等） | secret ×6、deviceId ×14、fingerprint key ×16、anonymous-user-id ×3 | 0 |
| 合计 42 个去重值（长度 ≥16） | — | **0** |

### 1.2 Cookie / token / secret 形态

- `dsh-remote-*=…`（Cookie 值对）只命中 `tests/unit/pairing.test.ts:124,132`：这是**既有已跟踪单测**里的合成样例（值为 `abc.eyJ2ZXJzaW9uIjoyfQ.def_ghi-JKL`，明显为假值），非真实登录态。
- `dsh-auth-*` 前缀在仓库新增文本中无值对命中；仅 DSH 源码快照中出现 `COOKIE_PREFIX` 定义（不在仓库）。
- `Authorization: Bearer …`、`sk-…`、JWT（`eyJ…`）、Set-Cookie 实际值：**0** 命中（`tools/probe/lib/pairing.mjs`、`tools/e2e/owner-rpc.mjs` 命中的是代码里的 `cookie: ownerCookie` 标识符，不是值）。
- `"secret": "…"` JSON 形态：只命中既有 `docs/protocol.md:231`、`docs/transport-plan.md:53,854` 的占位符/已脱敏样例（既有跟踪内容，非本次新增）。
- 43 字符 base64url 随机值：只命中 `tests/unit/pairing.test.ts:29`（合成序列 `000102…`）与 `tools/probe/probe.mjs:743`（43 个连字符占位），无真实 secret。
- 8 位配对码：**新增 P0-03 证据里有一个已消耗码** `artifacts/native/P0-03/ui-12-pairing-wait.txt:20`（`NDY3 KE9F`，21:50 申请、已批准并重新配对成功）——已报 lead，建议替换为 `<pairing code redacted>`/裁图；既有 `docs/e2e-verification.md` 中的三个码已注明消耗，属既有记录。
- `dsh-source` 静态摘要（328 端点的 schema 描述）来自 DSH 0.3.0-rc.3 安装包，不含任何凭据或用户数据；contract-scout 已去掉绝对路径并缩至 149,541 B。

### 1.3 用户路径 / 个人数据

- 本次新增文本中的 `C:\Users\sun`、`%TEMP%` 路径均为工具链/安装目录/构建日志的**环境路径**；同名路径早已出现在已跟踪的 `docs/environment.md`、`docs/e2e-verification.md` 中，不构成新增隐私暴露。未发现任何真实用户 DSH_HOME 内容、真实会话文本、项目源码、账号或 API Key。
- 隔离 runtime 的网页证据：`artifacts/native/P0-01/web/*.meta.json` 的 `href` 均为 `http://2.0.1.3:3081/`（隔离实例，独立 `DSH_HOME`），不是真实桌面 DSH `127.0.0.1:55064`。网页文本/截图为未配置账号的初始态（`暂无可用模型`/`请选择模型`/`登录`），无邮箱、模型清单、API Key。抽查截图 `05-plus-menu.png`、`09-account-menu.png` 与 `_explore-initial.html`，未见认证值。
- `artifacts/native/P0-01/web/_explore-initial.html:13` 含 `workspace:3eacd0af-…`、`session:session-d3550ba8-…`（隔离测试 runtime 的 workspace/session ID）。**判定：非凭据、非真实用户数据**（该 runtime 用全新临时 profile 启动）；建议在 README/记录中注明来源为隔离样本，或只保留 `.text.txt` + `.controls.json` 不保留整页 HTML。
- `artifacts/native/P0-01/web/01..13*.png` 为隔离实例截图；`artifacts/native/P0-01/device/Screenshot_*.png` 为模拟器旧版首页。未逐张 OCR，二进制不参与文本扫描；按来源 meta 与抽查结果，判定无敏感内容。

### 1.4 仓库内无 `.gitignore` 覆盖缺口（当前无文件，不代表将来安全）

- 扫描仓库、DSH 源码快照与本机 `%TEMP%` runtime：**均未发现名字含 `+revoked` / `revoked` 的产物**（DSH 的“撤销”状态写在 `home/.credentials.yaml` 的布尔字段 `revoked` 中）。
- `.gitignore` 现有相关规则（lead 21:50 后已补）：`*.log`、`*.cookie`、`*.cookies`、`.env*`、`artifacts/local/`、`artifacts/tmp/`、`.test-state/`、`signing/`、`*.p12`、`*.p7b`、`*.cer`、`*.csr`、`*.jks`、`*.keystore`、`*.local.json5`、**`owner-url*.txt`、`.credentials.yaml`、`.credentials.yml`、`*.revoked`**。
- **仍未覆盖**：命名 `*+revoked`（`*.revoked` 不匹配；当前无实体）、`*.har`、`*.tokens`、`*.secret`、`*.pem`、`cookies.sqlite`、`Cookies`、网络抓包/profile 目录等。当前这些只存在于 `%TEMP%` 或 DSH_HOME，仓库文本 0 命中；建议 lead 补 `*revoked*`、`*.har`、`cookies.sqlite` 等（本审计不改他人文件）。

## 2. 逐项问题与建议

### LEAK-01（中）：基线证据被 `*.log` 忽略
- 证据：`git check-ignore -v artifacts/native/P0-01/baseline-commands.log` → `.gitignore:15:*.log`。
- 影响：提交后 `docs/native-acceptance.md` 引用的基线命令日志将不在版本库；reviewer 无法从提交内复核。属于“证据不可复现”而非泄漏。
- 修复（任一）：改名为 `baseline-commands.txt`；或在 `.gitignore` 加 `!artifacts/native/**/*.log`（需先确认不会放行其他日志）；或 `git add -f`。修后跑 `git status --ignored --short -- artifacts` 验证 `!!` 消失。
- 同类：`artifacts/native/P0-01/red-audit/leak-scan.txt` 等 `.txt` 不受影响。

### LEAK-02（低）：静态摘要有本机绝对路径（已修）
- 原状：`endpoints-summary.json` 的 `source.snapshotPath="C:\\Users\\sun\\AppData\\Local\\Temp\\dsh-src-rc3"`；`extract-endpoints.cjs:6` 硬编码同名路径。
- contract-scout 已修（21:46 回复 + 落盘）：summary 重写为 149,541 B 紧凑版（328 端点，无绝对路径；`meta.source` 改说明性描述）；脚本改为按 `os.tmpdir()`/`DSH_SRC_SNAPSHOT`/位置参数取快照，仅注释里保留 `%TEMP%\dsh-src-rc3` 文字；另增 `error-codes-summary.json`（18,436 B，129 codes，相对 `包:行号`）。**我已复核**：P0-02/static 下 `C:\\Users`/`AppData` 命中 0，见 §4。

### LEAK-03（低/信息）：整页 HTML 抓取含隔离 UUID
- 位置：`artifacts/native/P0-01/web/_explore-initial.html:13`（217,569 B）；全页文本无 `token|secret|cookie|apiKey|authorization|password|ownerUrl|credential|pairing` 关键词；无本机路径、无 `2.0.1.3`/`3081` 字面量。
- 判定：可接受（非秘密）。建议 web-inventory 在 README 声明该 HTML 来自 `2.0.1.3:3081` 隔离 profile；若要最小化，可只保留 `.text.txt` + `.controls.json` + `.meta.json` 删除整页 HTML。**禁止**对真实桌面 DSH（127.0.0.1:55064）或真实用户 profile 做同样抓取。

### LEAK-04（低/预防）：`.gitignore` 未覆盖凭据/凭据撤销类文件
- 见 §1.4。当前无命中；建议补规则防未来误提交。

### LEAK-05（信息）：`%TEMP%` 隔离 runtime 存有实时凭据
- 位置（仓库外）：`%TEMP%\dsh-remote-e2e\owner-url.txt`、`%TEMP%\dsh-remote-e2e\home\.credentials.yaml`（含 browser-session secret、device-credentials 等）、`%TEMP%\dsh-remote-e2e-401\`、`%TEMP%\dsh-native-inventory\owner-url.txt`、`%TEMP%\dsh-native-inventory-edge\`（Edge profile）、`%TEMP%\dsh-red-clean-build-214109\`（我的 clean-room 源码副本，无凭据）。
- 结论：未进入仓库（0 命中）。要求：验收结束 `node tools/e2e/stop-dsh-web.mjs` 停实例后清理 runtime / browser profile；不要把这些目录复制到仓库或聊天附件；`dsh-red-clean-build-*` 由我在收尾时删除。
- 另：`owner-url.txt` 与新 DSH 登录链接属于 owner 级凭据，任何截图/日志都要确认不含；目前新增证据中未见。

### LEAK-06（中，隐私/卫生；非凭据）：web 证据含真实宿主用户目录数据

- 发现时间：2026-12-17 21:50–21:52（web-inventory 新落盘的 27–32 号证据）。
- 位置与内容（未复制真实列表全文，仅说明）：
  - `artifacts/native/P0-01/web/30-add-workspace.png`：截图中“选择工作区目录”对话框列出宿主 `C:\Users\sun` 的真实子目录（含个人/应用目录名）；终端 prompt 显示真实路径。
  - `artifacts/native/P0-01/web/30-add-workspace.text.txt`（第 27 行起）与 `30-add-workspace.snap.json`（第 15 行）：同上目录列表的文本。
  - `27-rightsidebar-files.text.txt:21`、`29-rightsidebar-terminal.text.txt:23`、`30-add-workspace.text.txt:23`、`31-add-workspace-dialog.text.txt:23` 及对应 `.snap.json`：真实路径 `C:\Users\sun\Documents\deepseek-harness\default-workspace`；`29-rightsidebar-terminal.png`、`30-add-workspace.png` 画面内终端 prompt 可见。
  - `31-add-workspace-dialog` 显示 `AppData\Local\Temp\dsh-native-inventory\fixtures\demo-workspace`（自己的夹具，可保留但建议统一脱敏）。
- 判定：**不是凭据**（无 token/cookie/secret），但属于任务要求排查的“真实用户路径/数据”；该对话框是 Host 页面内「选择工作区目录」对话框（`directory.browser` / `dsh-host-directory-picker-auto`，由 Host 提供目录浏览 RPC），列出的是宿主真实 home，不属于隔离 `DSH_HOME`，入库须脱敏。
- 影响：若原样提交，会把开发机用户名、个人目录结构暴露进仓库历史。
- 修复要求（已发 web-inventory + 抄送 lead）：入库前对 `30-add-workspace.png` 删除/裁剪/打码；清洗 `30-add-workspace.text.txt/.snap.json` 的目录列表；把 27/29/30/31 中真实路径换成 `<test-workspace>` 或夹具路径；文档不复述真实 home 列表。
- 额外观察（已向 web-inventory 核实，**修正我早先的误判**）：该目录选择器是 **Host 页面内对话框**（`directory.browser` 槽 + Host 目录浏览 RPC；`dsh-host-directory-picker-auto` / `dsh-client-ui-directory-picker-browse`），**不是**浏览器原生 `<input type=file>`，也不是 Windows 桌面文件窗口；对手机而言仍不可直接复用，需 Host 目录接口（不得用手机本地 picker 选远程路径）。
- 状态：**已修复并复核**——`30-*` 已删；27/29/31 PNG 打码；全目录 `.txt/.json/.html` 二次 sanitize；red 22:00:02 / 22:03:19 复扫 0 命中；`docs/native-web-inventory.md` 已说明 Host 页面内对话框且未复述真实列表。**关闭**。

## 3. 未发现（明确留痕）

- 未发现真实 `dsh-remote-*` / `dsh-auth-*` Cookie 值、owner token、配对 secret、API key、密码、JWT、Bearer token。
- 未发现真实用户 DSH_HOME（`~/.dsh`）内容、真实会话/项目源码、账号标识、模型清单。
- 未发现新增文件对既有 tracked 文件的改动（`git diff --stat HEAD` 为空）。

## 4. 复核记录（追加）

- 21:45:37 复扫（425 文本文件）：新增 `json-secret-key` 规则只命中既有 docs 占位符；known-secret 命中仍为 0。
- 21:46 复核 P0-02 静态产物修订：`endpoints-summary.json`=149,541 B、`error-codes-summary.json`=18,436 B；两 JSON 与两个 extractor 仅注释含 `dsh-src-rc3` 说明文字，`C:\Users`/`AppData` 字面量命中 0；`source` 改为说明性描述。
- 22:00:02 复扫（558 文本文件）：81 个已知秘密值（此时 wire 3083/3084 owner-url 尚在，owner-token×5）→ 0 命中；LEAK-06 二次复扫发现 27/29/31 的 `.snap.json` 与 33/35/36/_current 仍含宿主路径 → 第三次报 web-inventory。
- 22:03:19 **终扫**（640 文本文件，含 `docs/native-web-inventory.md`、`docs/native-contracts.md` 22:02 版、最终 wire 证据/README、P0-03 最新证据）：**93 个已知秘密值 → 0 命中**；`dsh-remote-*=` 仍只命中既有 `tests/unit/pairing.test.ts:124,132` 的合成假值；web 目录 strict 正则 0 命中（153 文件）；`docs/` 新增的 `C:\Users\sun` 仅环境/说明路径（既有跟踪文档同样存在），非真实用户数据泄漏；P0-03 配对码残留（已消耗）见 §1.2，待 lead 脱敏。**终扫结果：[`leak-scan.txt`](leak-scan.txt)（22:03:19）。**
- **22:06:18 提交前最终扫**（646 文本文件；含 P0-03 README/hilog 50 行、`docs/native-capabilities.md`、P0-03 脱敏后 ui-12、acceptance 终稿）：**95 个已知秘密值 → 0 命中**；P0-03 全目录无配对码（`<pairing code redacted>`）无真实目录列表；`docs/native-web-inventory.md`/`docs/native-contracts.md` 的 `C:\Users` 仅环境路径（低）；web strict 正则 0。**输出见 [`leak-scan.txt`](leak-scan.txt)。**
- **22:09:47 / 22:10:32 提交前终扫**（均 651 文本文件 / 94 值 / 0 命中；`leak-scan.txt` 最新 22:10:32；含当前树 §2/clean-room 证据三份、`web/inventory.json`、`web/repro/` 147 文件、web-inventory 22:08 终版、acceptance 22:09 版）：**94 个已知秘密值 → 0 命中**；web main+repro 301 文件 strict 正则 0 命中、`token=`/`dsh-remote-*` 长值 0 命中；60 个 web 文档本地链接 0 悬空；`inventory.json` evidence 候选 46 个 0 缺失。**输出见 [`leak-scan.txt`](leak-scan.txt)。**
- wire-prober 22:00–22:02 清理：3083/3084 已停（无监听）、`dsh-native-probe/owner-url*.txt` 已删；`dsh-native-probe/home{,-isolation}/.credentials.yaml` 仍在 `%TEMP%`（仓库外、未入库）。最终 run 的凭据 secret 已在 22:03:19 的 93 个已知值中反查（0 命中）；其 owner token 在 22:00:02 扫描时仍由 owner-url 载入（0 命中），清理后不再可读，故无法再做字面量反查（正则形态扫描仍覆盖）。

## 5. 扫描局限

- 仅文本扫描 + 抽查 2 张截图；未对 PNG 做 OCR，也未还原被压缩/编码后的秘密（如 base64 包裹的 token）；未扫描二进制 HAP/asar。
- 已知秘密清单来自当前仍存活的隔离 runtime 的 `owner-url*.txt` 与 `.credentials.yaml`（终扫 93 个值）；wire-prober 已删除 3083/3084 的 owner-url，最终 run 的 owner token 只在 22:00:02 扫描时被反查过；若存在已删除/未落盘的旧凭据，无法做字面量反查（仍做了正则形态扫描）。
- 无法读取模拟器应用沙箱内的 Cookie 存储（需设备 UI 操作，由 lead 负责）；本审计不声称验证了设备端存储安全（归 P0-03/T1）。
