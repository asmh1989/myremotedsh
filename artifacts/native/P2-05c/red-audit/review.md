# P2-05c / P2-05 red-verifier 独立复核

- **结论：`reviewed, PASS（有保留，仅切片）`**
- **阻塞 must-fix：0 项。** 有 1 个可复现的**低危**预览截断缺陷（R-L1）和 4 个文档/证据文本 low（D-1–D-4）；均不改变数据、模型或 Host 状态，不阻塞本切片验收。D-1–D-4 请 lead 在 closure 修正或明确接受并重算受影响的哈希；R-L1 建议修但不作为本轮阻塞。
- **范围：仅 P2-05c / P2-05 切片。** 不表示 P2-05 完整、P2-04 完整、P1-05 或 P2-06 完成；P2/P1-05 复选框仍 `[ ]`；不默认 native。
- 复核时间：2026-12-20 08:27–08:38 +08。所有写入仅 `artifacts/native/P2-05c/red-audit/`；未改源码、tests、author 证据、docs、HAP、既有历史；未 build/install/重启 Host/操作模拟器 UI；未读取 `.credentials.yaml` 内容、runtime `owner-url` 或 `server.out.log`。

## 1. 对象与 Git 链

| 项目 | 独立核对 |
|---|---|
| HEAD（author v1 evidence） | `1833d76576b4825f9754229639bc4d7fd625ce23`，`2026-12-20T08:21:34+08:00`，`docs(native): P2-05c author evidence for tool result preview and copy` |
| HEAD 父 | `8655a055f61e481c6e82aebc1837fa3cba7dfd57`，`2026-12-20T08:20:11+08:00`，feat |
| 基线（feat 父） | `3d6cb5b4ce868f956e8be28b5c3cde88490545d6`，`2026-12-19T17:19:59+08:00`，P2-05b final record |
| feat 范围 | 仅 3 文件：`ConversationView.ets` +42/−6、`conversation.ts` +23/−0、`conversation.test.ts` +40/−0；合计 **+105/−6** |
| 证据 commit | `feat..HEAD` 只新增/改 P2-05c 证据与 `docs/native-acceptance.md`、`docs/native-capabilities.md`、`docs/native-workspace.md`；`baseline..HEAD` 34 个路径全部在本次切片及这三个 docs 内，未改 P2-05a/05b 或其它历史 |
| 工作区 | `git diff`/cached 均空；`git status --porcelain` 只有未跟踪的 `artifacts/native/P2-05c/red-audit/`；切片 `git diff --check` 无输出 |

Git 对象与工作区字节一致；manifest 的每个 HEAD blob SHA/大小也与磁盘一致。无 rebase/改写链迹象。

## 2. 独立验证结果

### 2.1 单元测试（独立重跑）

- `node --test tests/unit/*.test.ts`：**261 tests / 261 pass / 0 fail**（Node v24.14.1，25 个 `tests/unit/*.test.ts`，耗时约 0.35–0.42 s）；红队全量日志 `unit-tests.txt` 的 261 个测试名与 author 日志逐一相同（去除时间）。
- focused `tests/unit/conversation.test.ts tests/unit/history.test.ts`：**24/24 pass / 0 fail**；红队日志 `tool-result-focused.txt` 与 author focused 的 24 个名字一致。
- `conversation.test.ts:435–472` 的 P2-05c 用例确已执行：覆盖多行/空白、`错误：`、`结果：（空结果）`、null/pending/hasResult false→`''`、`maxChars=20` 截断和默认长度上界、以及 `ConversationView.ets` 的静态接线断言。它只做静态正则，不执行 ArkTS；错误/空结果/超长的真实渲染与错误色未设备验证。

### 2.2 `toolResultPreview` 与状态语义

- 实现位置 `app/entry/src/main/ets/core/protocol/conversation.ts:376–391`。`tool===null || !hasResult` 返回 `''`；结果先 `replace(/\s+/g,' ').trim()`；label 按 `resultIsError` 选 `错误：`/`结果：`；空/纯 JS 空白且已完成返回 `结果：（空结果）`/`错误：（空结果）`；超长 `substring(0,limit).trim()+'…'`；`maxChars<=0` 回退 96。
- 独立探针通过：普通多行/制表/前后空白压平；`tone:'error'`、`detail:'isError · …'` 两种错误来源都由 `buildConversation` 同时置 `state:'error'` 和 `resultIsError:true`，展开标题、预览标签、错误色取自同一错误标志，**没有“状态 error 但标签结果：”的错配**；无结果 pending（`turnRunning` true→running，idle→unknown）和 canceled 均不显示预览；有 hasResult 的成功空结果与错误空结果均显式标注，不伪造成功。
- 未发现 `hasResult:false` 仍因残留 `result` 文本显示预览的路径；`ConversationView` 的三处显示条件均围绕 `toolResultPreview(...).length>0`/`tool.hasResult`。
- 低危缺陷见 R-L1：非 BMP 文本在截断边界可能被拆代理对；不是标签/空白/hasResult 语义错误。

### 2.3 `ConversationView.ets` 预览、复制与事件接线

- 折叠预览在 `ConversationView.ets:483–505`：条件 `!expanded && tool!==null && toolResultPreview(...).length>0`；预览 `Text` 11fp、单行、ellipsis，错误色按 `resultIsError`；复制按钮 `:492–500` 调 `copyText(tool.result,'已复制结果')`，复制的是原始结果全文，不是截断串。
- **预览行是头部展开 `Row`（`:450–482`）之后的兄弟节点，不是其子节点**；头部 `onClick` 仅挂在自己的 Row 上。折叠复制按钮只调 copy/pasteboard，不会触发 `expanded=!expanded`。设备 04 也显示复制后 group 仍 `收起`、两个预览/两个复制按钮仍在——没有观察到预览复制冒泡折叠。
- 展开态 `:518–534` 的 `参数` 标题行加 `CopyAction('复制参数', tool.args)`，`:535–551` 的 `结果`/`错误结果` 标题行加 `CopyAction('复制结果', tool.result)`；仍在 `if (tool.args.length>0)`/`if (tool.hasResult)` 内，顺序仍是 callId→参数全文→结果全文。预览行只在 `!expanded` 出现，展开后消失；不存在展开态重复预览。
- `copyText`（`:321–332`）仍有同步 try/catch、异步成功 toast、失败 catch `复制失败`；`CopyAction`（`:335–343`）沿用既有 `copyText(text,'已复制')`。**toast 文本并非完全相同**：折叠新按钮说 `已复制结果`，展开两个既有 CopyAction 说通用 `已复制`；两者皆为成功文案，源码/README 已明示，不是错误成功提示。归 R-L3 UX low。
- 设备 05 实见：group 与首子卡均 `收起`，`调用 ID`、`call_324881207fca483c9d8081e4`、`参数`、`复制参数`（clickable）顺序正确；长参数把结果/展开的 `复制结果` 推到视口外，XML 05 中无结果标签、无预览、无 `复制结果` 节点。即**展开卡的两个新复制按钮只有静态接线/单测，未有设备点按成功证据**（作者已披露）。

### 2.4 author manifest、捕获与 XML/JPEG

- `manifest.txt` 27 行对应 27 个 author 文件；加 manifest 共 28 个 author 文件，全部 SHA-256、字节数、HEAD blob 与磁盘匹配；6 JPEG + 6 XML + 15 其它文本；无 red-audit、无 `.credentials*`。`generatedAt: 2026-12-20T00:21:34.458Z`，与 HEAD 的 08:21:34 +08 同分钟。
- 6 JPEG/6 XML 全为 1320×2232，JPEG 有 SOI/EOI、6/6 唯一，6 XML 哈希也唯一，无 PNG；mtime（取整到 ms）01–06 为 08:19:22.342→08:19:23.108、25.962→26.777、33.419→34.251、38.928→39.738、44.334→45.105、54.292→54.984，逐对 XML 先于 JPEG，严格按操作递增。与 README/manifest 表在显示精度内一致。
- **我逐张看了六张 JPEG**。01 列表 `共 24 个会话 · Host 项目 2 个 · 未分组 18`、`刷新于 12-20 08:19 · 39 ms`、B 标题；02 B `事件 120 · 用户 7 · 助手 5 · 工具 14 · 隐藏 87`、`第 1 页 · 48 ms`、实时连接、group `工具 · pwsh ×2`/`完成 2`/`展开`，XML 还有正确 Session ID 与折叠状态；03 两张已展开组内子卡各有结果预览与右侧 `复制结果`；04 同一布局保留、toast `已复制结果`；05 首子卡展开见 callId/参数/`复制参数`，结果在视口外；06 回列表 24/2/18、38 ms、B 标题保留。
- XML 的关键文字已独立解析：02 没有预览/`复制结果`（摘要折叠时不显示预览，符合范围）；03 恰两个 preview 文本，均以 `结果：` 起、非 `错误：`、XML 完整 Text 长度 100（`结果：`+96 码元+`…`），中心 (594,1191)/(594,1544)，两个 `复制结果` 均 `clickable=true enabled=true`，中心 (1116,1191)/(1116,1544)；04 仍两个预览+两个可点复制、group 仍展开，`已复制结果` 恰两节点（Toast+Text，中心 660,1854），无 `复制失败`；05 `复制参数` 一个可点节点中心 (1134,1307)，无 preview/`复制结果`。作者对 03 的“实见”表述把 XML 完整辅助文本当成屏幕可见全文，详见 D-4；实际预览在 `P6: 221…` 就被单行宽度裁掉（证实 UI 正常单行 ellipsis，不是产品缺陷）。
- 设备未覆盖错误/空/超长预览、未覆盖展开卡两个复制按钮的设备点击，也未独立读剪贴板内容。toast 只证明 pasteboard handler 被调用并成功返回（无失败 toast）；这些限制作者已披露，接受为本切片保留。

### 2.5 HAP / 构建事实

- `app/entry/build/default/outputs/default/` 只有一个 HAP `entry-default-unsigned.hap`；独立 SHA-256 **`af70419df0e8a5368f15d0b228ae52f1cebedfa411a52cc1e20a1d587473d002`**，**4,075,363 B**，mtime **2026-12-20 08:19:08.518 +08**；与 `hap-facts.txt`、`build.txt`、README、acceptance、caps 一致。
- `build.txt` 的 `BUILD SUCCESSFUL 11 s 320 ms`、`CompileArkTS 7 s 812 ms`、33 tasks（17 executed/16 up-to-date）、9 既有 warning + No signingConfig、无 ERROR、1 build/1 install/1 coldstart/Mission #35 等是**作者记录的事实摘要，不是原始编译日志**。切片没有 raw build log，red 未重建；故只能独立核对 HAP 身份、源静态接线、warning 行号迁移（新 import 使既有 warning 317→318）与各文档一致，不能从 HAP 字节反推它逐字节等同于 HEAD 编译产物。未见矛盾，也不将缺 raw log 记为缺陷。

### 2.6 Host/home 披露（非零写入）

- 独立比较 `artifacts/native/P2-05b/home-stat-after.json` 与本次 `home-stat-after.json`：57 个文件、0 added/0 removed、**52 same / 5 changed**。5 项恰为：`profiles/web/cordis.yml` 大小仍 223、mtime→08:17:52；A `session-814ba92c…` zstd 26,435→26,516 B（+81 B，mtime→08:18:32）及同会话 projcache mtime 变大小仍 28,798；B `session-a2962f22…` zstd 174,503→174,585 B（+82 B，mtime→08:19:23）及 projcache mtime 变大小仍 30,916。`.credentials.yaml` 的 size/mtime 均未变（只看元数据，未读/未哈希内容）。
- 我在复核时用作者提供的 **stat-only** `home-stat.cjs` 读取当前隔离 runtime home 的元数据到红队 `home-stat-recheck.json`：仍 57 文件，**57/57 与 after JSON 完全相同**（无后续漂移）。脚本只 `readdir/stat`，没有读任何 home 文件内容；也没有读取 runtime owner-url/server.out.log。
- 主披露自洽：README §3/5、manifest、device-facts、contract、acceptance、caps、workspace 均写 52 同/5 变、A/B 日志增量、Host 重启、隐藏事件 119→120 / hidden 86→87、B UI 120/7/5/14/87；无“零写入/零 home 变化”或 Host 未重启的说法（**例外是过期的 leak-scan 两行，见 D-1**）。从 feat 源码 diff 未见新 `sdk.call`、prompt、Toggle、draft、pairing 或其它写 RPC；未发现**未披露**的 Host 写。隐藏事件类型仍只是“与 restore/end-seed 类一致”，无作者主机原始快照或逐事件解码，不能独立归因；这与作者声明的范围一致。

### 2.7 独立 leak / hygiene

- 红队 `leak-audit.cjs` 扫描 1993 个 Git 文本文件（含未忽略 untracked；排除忽略/构建目录/二进制）和本次 scope；**高危字面量命中 0，baseline 0，新 0**；全用户路径字面量总计 22 处、baseline 22、**新增 0**（acceptance 21 处、caps 1 处，皆既有基线行）。这些路径不是秘密。**未加载任何已知秘密值做等值比对**（那需要读被禁止的 runtime owner-url），因此泄漏结论是独立正则/路径覆盖 + 图像目视，不是对已知 token 的穷尽搜索。未读 `.credentials.yaml`、runtime owner-url/server.out.log 或读取任何 home 内容。
- 6 JPEG 全唯一，且与所有其它 `artifacts/native` 图片交叉哈希无重复；6 XML 唯一；截图原始字节中无本地用户目录字面量（补充性，JPEG 是压缩字节）。泄漏扫描覆盖 acceptance、caps、workspace、所有本次改动源码/tests、全部 P2-05c XML 及红队产物。作者 `leak-scan.txt` 的 19 文本/0 高危/1 baseline 与红队规则不同（作者把部分路径类算 baseline）；未发现 author 文本中的新秘密值。

## 3. must-fix

**0 项。** 未发现导致错误标签、伪造成功、错误复制正文、事件冒泡折叠、无结果误显示、模型/配对/状态回归、或未披露 Host 写/秘密泄漏的阻塞缺陷。下列均为低危或文档/证据文本项，不应当作为 must-fix 记为阻塞，但 D-1–D-4 在 lead closure 前应处理。

## 4. low / 文档与证据文本项

### R-L1（真实功能缺陷，低危、非阻塞）— UTF-16 截断可拆代理对

- 文件/行：`app/entry/src/main/ets/core/protocol/conversation.ts:386–387`（`flat.length` 与 `flat.substring(0, limit)`）。
- 复现（独立执行）：`toolResultPreview({ ...tool, hasResult:true, result: 'a' + '😀'.repeat(60) })` 返回长度 100 的字符串，`charCodeAt(98) === 0xD83D`，即 `…😀<lone high surrogate>…`；`[...p]` 中存在孤立代理项，ArkUI 通常会显示替代/损坏字形。默认 96 实际按 **UTF-16 码元**，不是文档所称的 96 “字”（该输入预览里只有 `a` + 47 个完整 emoji + 孤立高代理）。此外非整数 `maxChars=0.5` 会返回 `结果：…`，`Infinity` 会绕过上限（UI 目前只用默认值，不影响设备路径；但 API 边界未校验）。
- 最小修复建议：按 Unicode code point 安全截断，例如 `const chars=Array.from(flat); if (chars.length>limit) return label+chars.slice(0,limit).join('').trim()+'…'; return label+flat;`，并把“96 字”说明改为 96 个 Unicode 码点（如必须按 UTF-16 上限则至少去掉截断末尾的高代理项）；可选增加 `Number.isInteger(limit)` 校验。补一条非 BMP/组合字符边界断言。无需改模型或 RPC。
- 定级理由：仅在截断点恰好落在非 BMP 码元中间时影响预览最后一个字形的显示；不影响复制的原文、事件/工具状态/数据/存储，不影响正常 B 成功样本，故 PASS 有保留；不是阻塞项。若 lead 要求本切片 Unicode 预览零缺陷，建议 closure 前用一个小修复提交处理并重跑纯测，再由 lead 决定是否重采 HAP（本切片功能仅 view/helper）。

### R-L2（可点区域/无障碍，保留）— 新复制控件是小号 Text 触区

- XML 03 的 `复制结果` 可点节点 bounds `[1038,1159][1194,1222]`，**156×63 px**；按设备屏宽 1320px / 既有 440vp 布局约 **52×21vp**，高度低于常见 44–48vp 触区建议。`复制参数` 同为 156×63 px。`type=Text`、`clickable=true`、`enabled=true`、`description` 为空；可访问名来自文本（两个同名“复制结果”），未提供工具名/callId 上下文，TalkBack 与屏幕阅读器语义/焦点顺序未设备验证。
- 这是新控件沿用既有 `CopyAction` 小字点击模式的可访问性保留；设备坐标点击 (1116,1191) 实测成功，不阻塞。建议后续统一放大触区或封装带语义的复制按钮，并做 TalkBack/大字体检查；不是本轮 must-fix。

### R-L3（UX 一致性，non-blocking）— 成功 toast 两套文案；展开复制未设备点按

- 折叠 `复制结果` 成功 toast `已复制结果`；展开 `CopyAction('复制参数'/'复制结果')` 成功 toast 通用 `已复制`。都是成功文案，无误导；作者 manifest/contract 也写明既有 CopyAction→`已复制`。若产品要统一，建议展开也用 `已复制结果`/`已复制参数`，或接受既有通用 toast 并记限制。展开两个新按钮的设备侧成功 toast/剪贴板未取景（05 里结果 copy 在视口外），只靠 static wiring 与既有 CopyAction 行为；作者已披露，接受为覆盖保留。

### D-1（证据/文档 low，必须在 lead closure 修正）— `leak-scan` 留有旧 build2 / 零 home 写法的过期文本

- `artifacts/native/P2-05c/leak-scan.cjs:106,109` 硬编码、`leak-scan.txt:5,8` 输出仍写 **“retained build2 JPEGs”** 和 **“home-stat-after.json … identical 57/57 to P2-04f/home-stat-after.json (0 changed)”**。实际 HEAD 证据是 **6 张 build1 JPEG**，与 **P2-05b** 基线 **52 same/5 changed**（README/manifest/home-stat-diff 均正确）。这两行与本次最重要的非零写入披露直接冲突；manifest 第 15/41 行还哈希了过期文本文件。closure 应改为 build1、57 个文件 52 same / 5 changed（并删除 P2-04f 错引），重跑/重算 `leak-scan.txt` 与 manifest（无需改 HAP/源码）。

### D-2（文档/状态 low，必须修正）— 日期 08:25 晚于提交，README 仍写 `leak 待跑`

- `artifacts/native/P2-05c/README.md:3` 标题状态写 **2026-12-20 08:25 +08** 且行尾仍 **`leak 待跑`**；`docs/native-capabilities.md:639` §28.1 标题也写 08:25。实际 HEAD commit 与 manifest generatedAt 为 **08:21:34 +08**（manifest:2 `00:21:34.458Z`），`leak-scan.txt` 已存在（00:21:34.413Z）且 caps/manifest 引用了 leak 19/0/1。08:25 是晚于所提交证据的时间，应统一为实际 08:21（或去掉钟点只留日期），删除 `leak 待跑`/写完成状态；closure/final 重算哈希。

### D-3（证据范围 low）— author `changed docs` 扫描漏了 acceptance

- `leak-scan.cjs:20–28` 的“changed docs”扫描列表没有 `docs/native-acceptance.md`（19 个文本=13 P2 文本+6 repo 文件；若含 acceptance 应为 20）；manifest:15 的 “changed docs/sources/tests” 表述过宽，leak-scan.txt:7 自己承认不在 scope。红队 2.7 的全仓扫描包含 acceptance 且新增命中 0，因此这是证据文本 low、不是隐藏泄漏。closure 可在修正 D-1 重跑 scanner 时补上 acceptance，或把 manifest 措辞限定为实际 19 文件。

### D-4（证据措辞 low）— `实见` 把 XML 完整辅助文本当成屏幕可见全文

- `README.md:27`、`ui-evidence-summary.txt:6`、`tool-result-contract.txt:23`、`manifest.txt:12` 把 03 的 `结果：P1: 200 … P8: 193 Total: 1625 [stderr] InvalidOper…`（及第二条）列为“实见”。XML Text 节点确实保存这 100 码元完整串，但 **03 JPEG 目视只到 `结果：P1: 200 P2: 193 P3: 200 P4: 202 P5: 212 P6: 221…`**（第二条到 `P6: 221…`）；这是因为 `maxLines(1)+ellipsis` 在屏幕宽度提前截断。建议措辞分成“XML 辅助文本（a11y）全文”与“屏幕可见前缀”，避免给读者不实的可见性；产品单行 ellipsis 行为正确。源码接线显示复制按钮传的是 `tool.result` 原文而非 helper 截断串，但 XML 本身只显示 helper 的预览文本，不能证明剪贴板内容。

### 证据小观察（非缺陷）

- README/manifest 的 mtime 表对 stat 的 ms 值四舍五入（例如 01 XML .34152→.342），我以原始 mtimeMs/round 对到表内时间；不构成错配。
- 任务要求的“build 日志”在切片内只有 facts 摘要 `build.txt`，无 raw 编译日志；见 2.5。此项是验证限制，非 author 未披露的写。

## 5. 保留 / 未独立验证

- HAP 只验证了唯一候选、SHA-256/大小/mtime 与文档一致；未按任务限制重建，不能独立证明 HAP 与 HEAD 100% 源码同源、不能复核 11.320s/33 tasks/warnings 的原始编译器输出。
- 未操作设备、未重装、未重采图；设备证据的读取来自作者保留的 6 JPEG/6 XML 与 stat。无错误/空结果/超长/错误态设备造例，无实时 pending/failure 注入，无剪贴板独立读回，只 toast 证明 handler 成功。
- 未请求 Host、未读 host 快照/原始事件；Host/home 写入是依据作者留存的 stat-only JSON 与 UI 数字自洽性、独立 stat 复核（当前 57 与 after 相同）；隐藏事件具体类型未解码，不能独立归因。未发现其它未披露写。
- 无已知秘密值等值比对（禁止读 runtime owner-url 等）；泄漏使用正则/路径/截图目视，非穷尽秘密搜索。
- 展开卡两个新增复制按钮没有设备点击证据；错误/空/超长只纯函数/静态接线，无 ArkTS 真渲染；小触区/TalkBack/大字体未测。

## 6. 红队产物（仅此目录）

| 文件 | 说明 |
|---|---|
| `review.md` | 本文件；结论、链、独立核验、must-fix/low/保留 |
| `checks.mjs` | 可复跑的红队独立检查脚本（只读；写 `checks.txt`） |
| `checks.txt` | 16/16 检查通过（含 1 code-low、4 doc-low 记录；must-fix 0），Git/manifest/捕获/XML/纯函数/HAP/home/unit/hygiene |
| `unit-tests.txt` | 红队独立全量测试日志：261/261；UTF-8 |
| `tool-result-focused.txt` | 红队 focused 日志：24/24；UTF-8 |
| `home-stat-recheck.json` | 用作者 stat-only 脚本独立读当前 runtime home 元数据：57 文件，与 `P2-05c/home-stat-after.json` 逐项等；仅 name/size/mtimeMs |
| `leak-audit.cjs` | 红队独立泄漏/路径/图片重复扫描（无 credentials/owner-url/server.out.log 内容、无已知秘密值加载） |
| `leak-audit.txt`、`leak-audit.json` | 红队 leak 审计结果：pass=true；1993 文本，高危新 0/基线 0，新全用户路径 0，6/6 图唯一、无跨证据重复 |

未写入 `artifacts/native/P2-05c/red-audit/` 之外任何文件；红队新增文件未进入 author manifest。lead closure 如需纳入红队产物，请按最终 red 文件数重算 manifest（并以 closure 实际提交/文件为准）。

## 7. 是否可进入 lead closure

**可以进入 lead closure（仅 P2-05c 切片；有保留）。** 无阻塞 must-fix、代码主体与设备证据通过；但 lead 收口前请至少修正 D-1（过期/矛盾的 leak-scan 文本及哈希）、D-2（08:25/leak 待跑状态）、D-3（acceptance 扫描范围）、D-4（可见性措辞），并明确接受 R-L1（emoji 截断）、R-L2（小触区/无障碍）、R-L3（toast 文案）或安排小修。closure 不是 P2-05 完成记录，P2/P1-05 仍不勾、不默认 native。
