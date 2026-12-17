# P0-01 Web 工作台盘点 · 工具说明

零 npm 依赖，Node ≥ 24（使用内置 `fetch`、ESM、`node:child_process`）。仅用于在**隔离的**官方 `dsh web` 实例上抓取原 Web 工作台证据；不读取真实 DSH_HOME，不写真实凭据。

## 文件

| 文件 | 作用 |
|---|---|
| `run.mjs` | **可复现抓取**。起/复用隔离 `dsh web`、起无头 Edge（CDP）、用一次性 owner URL 登录、走 48 个核心场景，输出截图 + `innerText` + 控件/overlay JSON。 |
| `sanitize.mjs` | 二次脱敏：递归清洗目录下 `.txt/.json/.html`（路径 / token / 配对码）。可对主证据或 `repro/` 使用。 |
| `lib/cdp.mjs` | 零依赖 CDP 驱动（启动/附着 Edge、`evaluate`、`waitFor`、点击、键入、按键、截图）。 |
| `lib/inspect.mjs` | 采集表达式：页面 info、overlay、可见控件（含 `aria/role/disabled/expanded/checked/rect/data-plugin/data-slot`）、DOM 插件/槽清单。 |
| `lib/redact.mjs` | 文本/JSON 脱敏：把本机路径换成 `<default-workspace>` / `%TEMP%/...`、`token=` 换成 `<已脱敏>`、配对码占位。 |

## 复现（推荐顺序）

```powershell
# 1. 起隔离实例（全新 runtime；端口只用 3080/3081，别动别人的 3082）
node tools/e2e/start-dsh-web.mjs --host 2.0.1.3 --port 3081 --runtime "$env:TEMP\dsh-native-inventory"
#   owner URL / token 只写入 %TEMP%\dsh-native-inventory\owner-url.txt（脚本不打印）

# 2. 一键复现（若 runtime 里已有 owner-url.txt 就复用它，否则 run.mjs 会自己 start）
#    先清空旧 repro 目录会得到干净命名；脚本结束会 stop 自己启动的实例与浏览器
node tools/inventory/run.mjs --runtime "$env:TEMP\dsh-native-inventory" --out "artifacts\native\P0-01\web\repro"

# 3. 二次脱敏 + 检查（可选，但建议）
node tools/inventory/sanitize.mjs "artifacts\native\P0-01\web\repro"
Get-ChildItem "artifacts\native\P0-01\web\repro" -File |
  Where-Object {$_.Extension -in '.txt','.json','.html'} |
  Select-String -Pattern 'Users\\\\sun|Users\\sun|AppData[\\\\/]Local[\\\\/]Temp|deepseek-harness|token=[A-Za-z0-9_-]{8,}'

# 4. 停实例（只停该 runtime 的）
node tools/e2e/stop-dsh-web.mjs --runtime "$env:TEMP\dsh-native-inventory"
```

- 参数：`--runtime`（默认 `%TEMP%\dsh-native-inventory`）、`--out`（默认 `artifacts/native/P0-01/web/repro`）、`--host`（默认 `2.0.1.3`）、`--port`（默认 `3081`）、`--debug-port`（默认 `9343`）。
- `run.mjs` 依赖启动脚本 `tools/e2e/start-dsh-web.mjs` / `stop-dsh-web.mjs`（仓库既有）；Edge 路径由 `lib/cdp.mjs` 自动查找（`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`）。
- 复现会新建夹具 `%TEMP%\dsh-native-inventory\{repro}\fixtures\demo-workspace`，不含真实数据。

## 输出

- 每个场景：`NN-name.png`、`NN-name.text.txt`（页面 innerText，已脱敏）、`NN-name.snap.json`（`{name, info, overlays, controls}`；`controls` 含 tag/role/aria/title/placeholder/disabled/expanded/checked/plugin/slot/rect）。
- `dom-markers.json`（data-plugin 与 data-slot 清单）、`repro-manifest.json`（步骤/截图表/环境，仅 origin，不含 owner URL/token）。
- 已入库的主证据是人工交互抓取（`artifacts/native/P0-01/web/01-…53-*.png` 等）；`repro/` 是同一脚本可重复生成的对照集，用于验证选择器与文案未变。文档 §8 有说明。

## 脱敏约定

- 截图：**截图前**在页面 DOM 内把 `<本机>\Users\...` 路径替换（默认工作区 → `<default-workspace>`；夹具 → `%TEMP%\dsh-native-inventory\fixtures...`），远程连接页的访问地址 `token=` 值 → `<已脱敏>`。
- 文本/JSON：`lib/redact.mjs` 再兜底（含 JSON 转义的双反斜杠形式）。
- 绝不落盘：owner URL、`?token=` 真值、Cookie、配对码、真实用户凭据。
- 需要人工注意：如新增场景里出现真实主目录列表，**不要入库**（如当时的 `30-add-workspace.*` 已删除）。

## 限制 / 注意

- 抓取假设页面是**全新 profile**（首次「预览版说明」→「开始使用」）。若复用已有 runtime 可能无 onboarding 场景；建议每次用全新 runtime。
- 无模型/无账号时只能跑到「发送失败轮」；工具调用、审批、提问、todo、diff 等场景需要模型凭据，本脚本不覆盖。
- 只适配 zh-CN、1440×900（`lib/cdp.mjs` 会 `Emulation.setDeviceMetricsOverride`）。
- 终端页/文件页显示 Host 路径：DOM 脱敏后再截图（`run.mjs` 的 `DOM_REDACT`）；若改 UI，请复查截图里是否有未遮路径。
- 已知小瑕疵：`repro/30-files-empty-directory.*` 的文件头路径因源码把路径拆成两个文本节点，脱敏后显示为 `<default-workspace>default-workspace`（占位重复，非泄漏）。主证据 `27-rightsidebar-files.*` 是截图后打码的干净版本。
- `run.mjs` 的步骤失败不会中断整体，会写入 `repro-manifest.json` 的 `steps`；退出码非 0 表示有失败步骤。

## 已知未覆盖（与 `docs/native-web-inventory.md` §7 一致）

无模型场景（工具/审批/提问/todo/plan/文件变更/队列/停止生成/模型列表加载态/错误态）、附件与 @ 插入、`/` 各 action、会话/工作区写操作、设置保存与 provider、插件启停、自动化任务创建、右侧栏分栏/全屏/搜索文件/终端输入、登录与账号流程、二维码/复制链接/配对批准、移动端宽度、Desktop-only（浏览器 tab 等）。详见文档。
