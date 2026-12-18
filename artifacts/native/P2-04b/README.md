# P2-04b / P1-05e — Composer 每会话草稿：显式 opt-in、受保护存储、可清除（跨进程）切片

> **状态：作者自测完成；待 red 独立复核（只读）；不计 P2-04 完整、不计 P1-05 完整；仅切片；原生实验预览、不默认 native；Web 未改；P2 六框/P1 五框 `[ ]`。** 基线 HEAD `313ae485cde02a7623aed18c60ce57f2c4d10758`（P1-03h final record，2026-12-19 00:17:00 +08）；feat `20e1030cbb0a3de99984dfe0573c3d8ab8c6a823`（2026-12-19 00:30:09 +08；6 files +584/−10）；最终 HAP `b861d5875a07d506f5cfaf3ef42ee0e69225780758a54ebe3c9171bf72be41da` / **3,767,421 B** / mtime **2026-12-19 00:26:37.729 +08**。

## 1. 范围（为什么是 P2-04b / P1-05e）

P2-04a 已交付文本发送、停止、进程内每会话草稿等，但明示 **“草稿仅进程内，不持久化”**；`docs/native-workspace.md`「安全和存储」又规定：**“草稿先在会话内存隔离，跨启动保存需受保护存储、清理入口和用户选择。”** 本切片只补 **跨进程草稿留存** 这一子问题，并严格按该约束实现：

- **默认不保存**：草稿仍先在会话内存隔离；composer 底部 `本机保存` Toggle 默认 **OFF**（`StoredState.saveDraftsLocal=false`）。OFF 时不加载、不写入，跨进程只保留当前运行内草稿（与 P2-04a 一致）。
- **用户选择**：用户必须在 composer 底部显式打开 `本机保存`；选择本身作为非敏感布尔偏好写入 AppPreferences；**草稿正文绝不写入 Preferences/URL/日志/页面状态恢复**。关闭 Toggle 同时删除已保存 asset，当前内存草稿仍保留到进程结束。
- **受保护存储**：开启后草稿写入 **Asset Store Kit**（硬件支持、应用私有、`DEVICE_FIRST_UNLOCKED`、卸载移除）的 secret；alias 为 `composer_drafts_v1_<safe loginTag>`（登录隔离标签，非密钥）；不存任何 cookie/owner token/pairing code/deviceId。
- **清理入口**：开启时 footer 出现 `清除`；点按清空 **Asset Store asset + 全部会话内存草稿 + 当前输入文字**（含失败/未知态回到 idle）；确认后 footer 显示“已清除本机保存的草稿”。Toggle 关也删除 asset。
- **有界**：Asset Store secret 上限 1024 B，客户端保守限制序列化 UTF-8 **≤ 800 B**、**≤ 20 个会话草稿**；按最近编辑优先，最早的被裁掉。空/纯空白、单条超长或超预算草稿只在本次运行内存保留（footer 注明“超长/超量仅本次运行”）。畸形/旧版本 payload **fail-closed 为无草稿**；不做迁移。

## 2. 实现（feat `20e1030`，6 files +584/−10）

| 文件 | 变化 |
|---|---|
| `app/entry/src/main/ets/core/composer/composer-drafts.ts`（新，纯 TS） | `utf8ByteLength`、`composerDraftStorageKey`（日志隔离 tag 清洗/截断，key 长度 <80 B）、`serializeComposerDrafts`（新到旧选入，800 B/20 条预算）、`parseComposerDrafts`（版本/形状校验、去重保留后项、空白/超长/超预算剔除、fail-closed）；无运行时 import。 |
| `app/entry/src/main/ets/services/ComposerDraftStore.ets`（新） | Asset Store Kit `add/query/remove`：`save` 校验 ≤800 B 后写 secret；`load` 查询 `ALIAS+ACCESSIBILITY+RETURN_TYPE ALL` 解码校验；`clear` 移除；24000002 等失败非致命，只在内存保留本次草稿；**不使用 Preferences**。 |
| `app/entry/src/main/ets/services/AppPreferences.ets` | `StoredState.saveDraftsLocal: boolean`（默认 false；仅布尔 opt-in，非草稿内容）。 |
| `app/entry/src/main/ets/pages/Index.ets` | `@State saveDraftsLocal` 从偏好加载/随 `persist()` 保存；以 `draftsSaveLocal` + `onSetDraftsSaveLocal` 传给原生页。 |
| `app/entry/src/main/ets/workspace/NativeWorkspacePage.ets` | 页面持有 `ComposerDraftStore`；`aboutToAppear` 仅在 opt-in 时异步加载；footer 增加 `本机保存` Toggle + `清除`；`onComposerChange` 250 ms 防抖保存；`backToList`/accepted 清理/reconcile 清理/`aboutToDisappear` 立即 flush；加载 token 防陈旧覆盖；清空入口同时清 asset 与内存；footer 文案与无障碍文本；注释更新。原发送/停止/失败保留/rpcId 对账逻辑未改。 |
| `tests/unit/composer-drafts.test.ts`（新，8 项） | UTF-8 字节长度（ASCII/CJK/emoji）；key 登录隔离/字符清洗/截断 <80 B；多会话 round-trip 顺序/换行/空格精确保留；空白/空/重复/超长不持久化；800 B 预算最新优先；20 条上限；畸形/旧版本/错形状 fail-closed；重复 sessionId 保留后项、超预算 raw 裁剪最旧。 |

**未改**：`composer.ts` 发送/停止/失败策略、ConversationView、阅读器、Host/dsh-Go 源码、Web 模式、依赖、权限配置；无新 endpoint、无新 RPC、无自动重试/自动发送。

## 3. 单测 / 构建 / 安装

- **单测**：`node --test tests/unit/*.test.ts` → exit 0；**212/212 pass**（22 文件；P1-03h 204/21 + 8 新）；focused `composer.test.ts` + `composer-drafts.test.ts` → **17/17**。日志 `unit-tests.txt`。
- **构建（4 次尝试；仅 build 4 为最终；详见 `build.txt`）**：build1 成功但被废弃（引入 `getContext` deprecation warning，未安装）；build2 CompileArkTS 失败（prop/字段同名的 `draftStore` 重复声明，已删字段）；build3 成功并**曾安装**（`72373a3f…` / 3,742,722 B / 00:20:44.558；**中间实验版**：把草稿写进普通 Preferences、没有用户开关/受保护存储/清理入口，**违反设计约束，故改为 build 4，从未提交**）；**build 4 最终**：`BUILD SUCCESSFUL in 11 s 144 ms`；33 tasks（17 executed / 16 up-to-date）；warning 9 条全为既有集合：PairingApi 34/35、MarkdownView 128/148、ConversationView 301、NativeWorkspacePage 751/760（旧 619/628）、Index 95/187（旧 94/184）；无 ERROR/FAILED。
- **最终 HAP**：`b861d5875a07d506f5cfaf3ef42ee0e69225780758a54ebe3c9171bf72be41da` / 3,767,421 B / mtime 00:26:37.729。**安装**：build 4 安装一次，00:26:45.348 完成（0.69 s）；`bm dump` updateTime **1797611204388 = 00:26:44.388 +08**、installTime 1797582584917 与 firstInstallTime 1797501348643 未变；冷启动 **00:26:46.670**，**Mission #194 FOREGROUND**。本切片共计 **2 次安装**（build 3 中间实验被 build 4 覆盖）；旧 P1-03h HAP `bd393e05…` 被替换、未保留、**非 A/B**。build 3 遗留的未使用 Preferences store `dsh_remote_composer_drafts` 可能仍有测试草稿文本（`DRAFT-A/B…`），最终代码不读不写；只存在于该模拟器，不在仓库。

## 4. 设备实测（18 JPEG + 18 可读 dump；`final-01..14`、`final-16..19`；final-15 与 final-13 字节相同已删）

设备 `dsh_remote_api26`（127.0.0.1:5555），HarmonyOS 7 API 26，1320×2232 px / 440×744 vp 深色单栏；青绿色原生页；全部在最终 HAP 上。时间 2026-12-19 +08：

1. **默认 OFF（final-03，00:27:02）**：A（`session-814ba92c…`，空会话）输入 `DRAFT-A-persist-01`（18 字）→ 键盘起、发送 enabled；footer `18 字 · 草稿仅本次运行（未开启本机保存）`；`本机保存` Toggle **checked=false**；**无 `清除`**；未写 asset。
2. **用户显式开启（final-04，00:27:11）**：点 Toggle → **checked=true**；footer `已开启：草稿将加密保存到本机`；`清除`出现；250 ms 防抖保存 + 返回列表时 flush。重开 A（final-05，00:27:15）→ `18 字 · 已加密保存本机（超长/超量仅本次运行）`，Toggle on。
3. **每会话隔离（final-06/07，00:27:23/31）**：返回 → 打开另一个空会话 B（`session-a2962f22…`）→ 起始为空（未串 A）；输入 `DRAFT-B-persist-02`（18 字）→ footer `已加密保存本机…`；发送 enabled；未发送。
4. **进程死亡后恢复（final-08/09/10；00:27:33.844 force-stop + 冷启动，00:27:38 列表，00:27:45/49 打开）**：冷启动列表 24 会话 / Host 2 / 未分组 18；先打开 A → TextArea 精确恢复 `DRAFT-A-persist-01`（18 字、未聚焦、键盘未起、发送 enabled、Toggle on、清除可见）；再打开 B → `DRAFT-B-persist-02` 精确恢复；两会话仍 `事件 4 · 用户 0 · 助手 0`。
5. **清理入口（final-11，00:27:56）**：在 B 点 `清除`（900,2075）→ B 输入框空、发送 disabled、footer `已清除本机保存的草稿`；Toggle 仍 on；再打开 A（final-12，00:28:01）→ **A 也为空**（一次清全部会话内存 + asset）；**再次 force-stop + 冷启动**（00:28:05.787）后打开 A（final-13，00:28:12）→ 仍为空、发送 disabled → 清除结果跨进程保持。final-14（00:28:15）回列表。
6. **关闭开关后不保存（final-16，00:29:03）**：A（saving on）点 Toggle 关闭 → 空草稿时 footer 消失、发送 disabled、无 Toggle；输入 `DRAFT-OFF-no-persist`（20 字，final-17，00:29:08）→ footer `20 字 · 草稿仅本次运行（未开启本机保存）`、Toggle checked=false、无 `清除`；返回 → **force-stop + 冷启动**（00:29:14.522）后打开 A（final-18，00:29:20）→ 输入框空、发送 disabled、footer/Toggle 均不显示 → **OFF 时输入的草稿不会跨进程恢复**。final-19（00:29:23）最终列表：24 会话 / Host 2 / 未分组 18，`刷新于 12-19 00:29 · 31 ms`；saving pref OFF、无已存草稿、无发送；Mission #194 FOREGROUND。

**目视**：作者逐张查看关键 03（默认未保存）、04（开启/出现清除）、09（重启后恢复）、11（清除后空）以及 01/08/14/19 列表；18 dump 全部程序化读取。red 应逐张目视全部 18 JPEG（1320×2232、18/18 sha 互异）。

## 5. Host / 数据副作用（必须如实披露；见 `host-diff.json/.txt`、`host-original-before/after.json`）

- 原 runtime `%TEMP%\dsh-native-p04`（2.0.1.2:3092）**未停/未重启/未换副本**；before 16:20:54.515Z（00:20:54.515）/ after 16:29:31.956Z（00:29:31.956）: **24→24 会话、2→2 项目**；`workspaceEqual=true`；archived/pinned `[]` 不变；**无 app 发起的写 RPC**（无 send/stop/create/rename/archive/workspace 写；`authorReportedWriteRpcCalls=0` 为作者台账、非快照字段）。
- **sessionsEqual=false**：2/24 会话仅运行时派生字段变化——A：`agentAvailable:false→true`、`projectionsKind:cached→sequenced`、`projectionsAsOfSeq:2→3`；B：`agentAvailable:false→true`、`projectionsKind:cached→sequenced`；`stableSessionsEqualIgnoringRuntimeProjections=true`。
- **归因（MF-1 修正；以设备文件 mtime 与 final-01 时间线为准）**：上述 warm 状态与下列 Host 持久化改动**全部发生在 build3 中间实验窗口**（安装 updateTime 00:20:54.346；冷启动 00:20:56.425；00:21:14–00:21:42 打开/跟随 A/B；普通 Preferences 版、未提交、已废弃），**不是最终 build4 HAP**。证据：A 的 session log 351→431 B 的 mtime 为 **00:21:14.184**、A projcache mtime **00:21:14.201**、B projcache mtime **00:21:42.017**（B log 仍为 2026-12-18 00:11:44.467、431 B）；build4 安装 updateTime 00:26:44.388/命令完成 00:26:45.348、冷启动 00:26:46.670；**final-01（00:26:51，早于最终 HAP 首次打开 A/B 的 final-02 00:26:57）中 A/B 行已为 warm**。build4 期间 A log 仍 431 B / 5 records（00:21:14 后无新 append），B log 未变 → **最终 HAP 的打开 A/B、清除与三次冷启动未再产生 Host 文件改动**。
- **徽标事实（MF-1 修正）**：四个列表截屏 **final-01/08/14/19 中 A/B 两行始终只有 `空对话`，从未显示 `冷会话`**；全部 18 dump 中 `冷会话` 仅 1 个文本节点，位于**第三行 `P0-04 同名目录 B`**（从未打开；bounds [1038,2129][1164,2148]）。旧稿“打开后冷会话消失/冷启动后又显示冷会话”为事实错误，已删改；**final HAP 的 force-stop/冷启动从未使 A/B 回冷**，A/B 的 warm 状态自 build3 起保持。
- **Host 自身写入（非 app 写 RPC；发生在 build3 实验窗口）**：对照 P1-03h 前的 61 文件备份——`home/sessions` 24 文件 diff **1**：A 的 `session.v4.jsonl.zstd` 351→431 B、4→5 records，追加 Host 元事件 `{"type":"session/end-seed","seq":3,"time":1797610874183}`（=00:21:14.183；文件 mtime 00:21:14.184），**无 human/assistant 消息**；`home/storages` 26 文件 diff **1**：A 的 `session_projcache` json 刷新（mtime 00:21:14.201；B 的 cache mtime 被触碰为 00:21:42.017 但内容同备份）；`home/profiles` 4 文件 diff **0**；`workspace.json` sha256 `e0a8fc9e5f618136fb6c585272685497703aebf18cda605da459434cd0807bad` 未变。A/B 仍为 `事件 4 · 用户 0 · 助手 0`。
- **口径**：不得写成“零 Host 写入/数据完全未变”。准确说法：**本切片无 app 发起写 RPC（send/stop/create/rename/archive/workspace 写均为 0）、无消息/workspace/归档变更；所有 Host 持久化/摘要 warm 副作用来自 build3 中间实验窗口打开/跟随 A/B（`session/end-seed` 元事件 + A projcache 刷新 + 2/24 运行时字段；已披露、重新基线化）；最终 build4 HAP 的打开/清除/冷启动未再产生 Host 文件改动**。该 Host 行为不是草稿持久化导致（P1-03h 打开会话已有同类运行时行为）；build3 的未使用 Preferences store `dsh_remote_composer_drafts`（测试草稿文本）仍可能留在模拟器，最终代码不读不写；**不得把 build3 的 Host 改动写成最终 HAP 造成**。

## 6. 未验证 / 限制（必须保留）

- **不是 P2-04 完整、不是 P1-05 完整**：模型/Preset/推理参数/排队、附件/图片/语音、`@`/`/` 命令、编辑重发/再生成/分叉等仍未做；多行发送、外接键盘、真实中文 IME 组合输入、发送中/停止中瞬态、失败注入均未在本切片验证；P2-04a 的发送/停止/离线保留/rpcId 对账历史结论不改、本切片未重跑。
- **本切片未发送/未停止**；accepted/回读清理 asset 的代码路径（`flushPersistedDrafts`）未设备验证；只在 `清除`（手动）与 Toggle off 验证了 asset 清理。未有发送后草稿自动清除的设备证据。
- 仅测试 ASCII 测试草稿（hdc `uitest uiInput text`），非真实中文 IME/组合；未做多行草稿跨进程（虽然序列化保留换行，测试纯函数验证）；未做附件/富文本。
- 清理入口在 composer footer（仅开启保存或草稿/运行中可见）；没有 Settings 的全局“清除草稿”入口；关闭开关时已存 asset 被清除但该清除结果未再做“关闭→冷启动→确认不恢复”的设备组合（仅手动清除后冷启动验证）；开启保存时**已有旧 asset 的合并**只在代码里做（首次开启时 asset 为空）。
- 登录隔离 alias 只做纯函数单测；未在设备上换配对/切 loginTag 验证；没有多实例并发写/跨进程竞争测试（单 UI + load token + 防抖）；Asset Store 不可用/失败降级仅代码路径，未设备注入。
- 800 B/20 条上限意味着较长草稿不跨进程；footer 已注明“超长/超量仅本次运行”；超长单条（>800 B）不存但保留内存；无容量/剩余条数指示。
- 未做浅色/旋转/折叠/大字体/TalkBack/宽屏/A-B 快切；仅 440vp 深色单栏；未做 0 会话/空列表回归；旧 P1-03h HAP 被替换、**非 A/B**；旧 P2-04a HAP 非 A/B；build3 中间实验及其普通 Preferences 遗留（未使用）已披露。
- 未改 `docs/native-workspace.md` 设计约束文本（本切片服从它）；未改 P2-04/P1-05 勾选框（`[ ]`）；不计完成。

## 7. red 独立复核

- **待做（task 待创建）**：red 将只读复核本切片代码/证据/设备事实与设计约束符合性（默认 OFF、用户选择、Asset Store 受保护存储、清理入口、800 B/20 条、fail-closed、Host 副作用口径）；结果、must-fix/低项与处置在收口回填。当前不计完成、不宣称通过。

## 8. 提交链（待收口回填）

- 基线：`313ae485cde02a7623aed18c60ce57f2c4d10758`（P1-03h final record，2026-12-19 00:17:00 +08；worktree clean）。
- feat：`20e1030cbb0a3de99984dfe0573c3d8ab8c6a823`（`feat(native): add opt-in protected per-session composer drafts`，2026-12-19 00:30:09 +08；**6 files +584/−10**：composer-drafts.ts、ComposerDraftStore.ets、AppPreferences.ets、Index.ets、NativeWorkspacePage.ets、composer-drafts.test.ts）。
- 证据/文档：待 commit（`artifacts/native/P2-04b/` 49 rows/50 files incl manifest + docs 三份）。
- red 复核 / 收口 / final record：待做。

## 9. 复现 / 验证命令（摘）

- 单测：`node --test tests/unit/*.test.ts`；focused：`node --test tests/unit/composer-drafts.test.ts tests/unit/composer.test.ts`。
- 构建：`. .\scripts\env\activate.ps1; .\scripts\env\Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned`（环境 HarmonyOS 7 / API 26；最终 HAP 3,767,421 B）。
- 安装/启动：`hdc -t 127.0.0.1:5555 install -r <HAP>`；`hdc shell "aa force-stop com.asmh1989.dshremote"`；`hdc shell "aa start -a EntryAbility -b com.asmh1989.dshremote"`。
- 证据：`node artifacts/native/P2-04b/host-diff.cjs`（重算 Host 差异与数据树/追加元事件）；`node artifacts/native/P2-04b/leak-scan.cjs`（作者 leak 扫描：0 高风险 + 4 baseline——1 条既有 P0-06 披露 + 3 条既有 Index 函数签名误报）；`ui-evidence-summary.txt`/`device-facts.txt` 有逐图键值。
