# P2-04b / P1-05e — Composer 每会话草稿：显式 opt-in、受保护存储、可清除（跨进程）切片

> **状态：终稿记录（2026-12-19 00:53 +08；本提交；仅 doc-only 回填 + 最终 manifest）；lead 收口 `b0b9f88766624aa17a32c0c46b3f51db5e903d54`（00:50:17；22 files +1850/−28）；red 独立复核 task-38 00:45 通过（有保留，仅切片）；未决 must-fix 0；MF-1 已关闭；无新增 must-fix；task-39 终稿轻量只读复核 00:52 通过（首轮 3 处 doc-only must-fix → `26189f8` 修正 → 重核通过；无剩余 must-fix）；N-L1–N-L7 低项/保留（全部非 must-fix；doc-only 记录/保留，未改源码/HAP）；不计 P2-04 完整、不计 P1-05 完整；仅切片；原生实验预览、不默认 native；Web 未改；P2 六框/P1 五框 `[ ]`。** 基线 HEAD `313ae485cde02a7623aed18c60ce57f2c4d10758`（P1-03h final record，2026-12-19 00:17:00 +08）；feat `20e1030cbb0a3de99984dfe0573c3d8ab8c6a823`（00:30:09 +08；6 files +584/−10）；作者文档 `52b968548ae2550254ab725fc246789ad9a43d5f`；MF-1 修正链 `01d9382`→`5aa0d6f`→`089126e`；task-39 修正 `26189f8`；red-audit 16 文件；最终 HAP `b861d5875a07d506f5cfaf3ef42ee0e69225780758a54ebe3c9171bf72be41da` / 3,767,421 B / 00:26:37.729（未重建）；证据 manifest **65 rows/66 files incl manifest**（49 author + 16 red-audit）；red 结论/独立计数见 §7 与 `red-audit/review.md`。

## 1. 范围（为什么是 P2-04b / P1-05e）

P2-04a 已交付文本发送、停止、进程内每会话草稿等，但明示 **“草稿仅进程内，不持久化”**；`docs/native-workspace.md`「安全和存储」又规定：**“草稿先在会话内存隔离，跨启动保存需受保护存储、清理入口和用户选择。”** 本切片只补 **跨进程草稿留存** 这一子问题，并严格按该约束实现：

- **默认不保存**：草稿仍先在会话内存隔离；composer 底部 `本机保存` Toggle 默认 **OFF**（`StoredState.saveDraftsLocal=false`）。OFF 时不加载、不写入，跨进程只保留当前运行内草稿（与 P2-04a 一致）。
- **用户选择**：用户必须在 composer 底部显式打开 `本机保存`；选择本身作为非敏感布尔偏好写入 AppPreferences；**草稿正文绝不写入 Preferences/URL/日志/页面状态恢复（final code / build4；被废弃的 build3 普通 Preferences 实验是唯一例外，见 §3/§6；N-L6）**。关闭 Toggle 同时删除已保存 asset，当前内存草稿仍保留到进程结束。
- **受保护存储**：开启后草稿写入 **Asset Store Kit**（硬件支持、应用私有、`DEVICE_FIRST_UNLOCKED`、卸载移除）的 secret；alias 为 `composer_drafts_v1_<safe loginTag>`（登录隔离标签，非密钥）；不存任何 cookie/owner token/pairing code/deviceId。
- **清理入口**：开启时 footer 出现 `清除`；点按删除 **Asset Store asset** 并清空 **全部会话内存草稿 + 当前输入文字**（含失败/未知态回到 idle）；确认后 footer 显示“已清除本机保存的草稿”。Toggle 关也删除 asset。**N-L2**：随后 `backToList()`/`aboutToDisappear()` 的 flush 可能写回 18 B 空 envelope `{"v":1,"items":[]}`——无草稿文本、无恢复；不得写“asset 永不再建”。
- **有界**：Asset Store secret 上限 1024 B，客户端保守限制序列化 UTF-8 **≤ 800 B**、**≤ 20 个会话草稿**；按最近编辑优先，最早的被裁掉。空/纯空白、单条超长或超预算草稿只在本次运行内存保留（footer 注明“超长/超量仅本次运行”）。畸形/旧版本 payload **fail-closed 为无草稿**；不做迁移。

## 2. 实现（feat `20e1030`，6 files +584/−10）

| 文件 | 变化 |
|---|---|
| `app/entry/src/main/ets/core/composer/composer-drafts.ts`（新，纯 TS） | `utf8ByteLength`、`composerDraftStorageKey`（日志隔离 tag 清洗/截断，key 长度 <80 B）、`serializeComposerDrafts`（新到旧选入，800 B/20 条预算）、`parseComposerDrafts`（版本/形状校验、去重保留后项、空白/超长/超预算剔除、fail-closed）；无运行时 import。 |
| `app/entry/src/main/ets/services/ComposerDraftStore.ets`（新） | Asset Store Kit `add/query/remove`：`save` 校验 ≤800 B 后写 secret；`load` 查询 `ALIAS+ACCESSIBILITY+RETURN_TYPE ALL` 解码校验；`clear` 移除；24000002 等失败非致命，只在内存保留本次草稿；**不使用 Preferences**。 |
| `app/entry/src/main/ets/services/AppPreferences.ets` | `StoredState.saveDraftsLocal: boolean`（默认 false；仅布尔 opt-in，非草稿内容）。 |
| `app/entry/src/main/ets/pages/Index.ets` | `@State saveDraftsLocal` 从偏好加载/随 `persist()` 保存；以 `draftsSaveLocal` + `onSetDraftsSaveLocal` 传给原生页。 |
| `app/entry/src/main/ets/workspace/NativeWorkspacePage.ets` | 页面持有 `ComposerDraftStore`；`aboutToAppear` 仅在 opt-in 时异步加载；footer 增加 `本机保存` Toggle + `清除`；`onComposerChange` 250 ms 防抖保存；`backToList`/accepted 清理/reconcile 清理/`aboutToDisappear` 立即 flush；加载 token 防陈旧覆盖；清空入口同时清 asset 与内存；footer 文案；代码设置 `accessibilityText`（未做 TalkBack；18 dump 中 Toggle description/hint/text 均空、全库无“本机保存草稿”字符串，未设备验证无障碍名；N-L7）；注释更新。原发送/停止/失败保留/rpcId 对账逻辑未改。 |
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
5. **清理入口（final-11，00:27:56）**：在 B 点 `清除`（900,2075）→ B 输入框空、发送 disabled、footer `已清除本机保存的草稿`；Toggle 仍 on；再打开 A（final-12，00:28:01）→ **A 也为空**（一次清全部会话内存 + asset）；**再次 force-stop + 冷启动**（00:28:05.787）后打开 A（final-13，00:28:12）→ 仍为空、发送 disabled → 草稿内容清除结果跨进程保持（N-L2：清除 remove asset + 清内存；之后 `backToList`/`aboutToDisappear` flush 可能写回 18 B 空 envelope，无草稿文本、无恢复；final-11→12→13 观察为空）。final-14（00:28:15）回列表。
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
- **N-L1（doc-only 记录；未改源码/HAP）**：`composer-drafts.ts:5-6,70-74`、`NativeWorkspacePage.ets:3126-3128` 仍有 stale “Preferences”注释（最终实现是 Asset Store alias；行为已核）；为保持受审源码=HAP 血统，本收口不改源码，留待下次 rebuild/纯注释清理。
- **N-L2（口径澄清）**：`清除` remove asset + 清内存/当前文字；随后 `backToList()`（及 saving ON 时 `aboutToDisappear()`）flush 可能写回 18 B 空 envelope `{"v":1,"items":[]}`——无草稿文本、无恢复；不得把“asset 永不再建”写绝对。
- **N-L3（low error-path，未注入）**：`ComposerDraftStore.clear()` catch 后吞掉所有错误，页面仍乐观显示“已清除…”/“已关闭并清除…”；若 remove 失败，下次启动仍可能恢复。`load()` 错误→[] 与“无草稿”不可区分，随后 load 回调 `schedulePersistedDrafts()` 可能回写当前/空 map 覆盖旧 asset；正常路径设备已验，失败注入未测。
- **N-L4（low async/ordering，未复现）**：save/clear/load 无串行化/操作代次；`flushPersistedDrafts()` 的 in-flight save 与 `clearSavedDrafts()`/toggle-off 的 clear 可竞态；toggle off→on 的 clear/load 也可竞态；load 在途期间 accepted 清除当前会话（未递增 load token）后，旧 asset 草稿可能被合并回 map/当前输入并重存；单实例正常流程设备已验；无并发/失败注入。
- **N-L5（已披露 UX）**：OFF + 空草稿时 footer/Toggle 隐藏（final-02/16/18）；须先输入草稿才有 `本机保存` 可开启；关闭后空草稿 footer 消失、须再输入才能重开。
- **N-L6（doc-only 限定）**：“草稿正文绝不写入 Preferences”均指 **final code / final build4**；被废弃的 build3 普通 Preferences 实验是唯一例外（§3/§6 已披露；未提交、遗留 store 未被最终代码读取）。
- **N-L7（未设备验证无障碍）**：代码给 Toggle 设 `.accessibilityText(...)`、清除入口文案仅代码层；18 dump 中 Toggle description/hint/text 均空、全库无“本机保存草稿”字符串；未做 TalkBack；本 README 不称设备已验证无障碍名。
- 未改 `docs/native-workspace.md` 设计约束文本（本切片服从它）；未改 P2-04/P1-05 勾选框（`[ ]`）；不计完成。

## 7. red 独立复核（task-38；2026-12-19 00:45 +08；对象 HEAD `089126e`）

- **结论：通过（有保留，仅切片）；未决 must-fix 0；首轮 MF-1 已关闭；无新增 must-fix。** 非 P2-04 完整、非 P1-05 完整；P2 六框/P1-05 框 `[ ]`；不默认 native；Web 未改。red 只读作者代码/证据/18 dump/18 JPEG/Host 快照与数据树；写仅 `artifacts/native/P2-04b/red-audit/` 与 acceptance red notes；未 commit，未 build/install/send/stop，未重启/操作 Host。
- **MF-1（首轮发现→修正→重核关闭；详见 `red-audit/review.md` §MF-1）**：旧稿 A/B `冷会话` 叙述不实（实际 final-01/08/14/19 中 A/B 两行始终仅 `空对话`；全部 18 dump 唯一 `冷会话` 在第三行 `P0-04 同名目录 B` [1038,2129][1164,2148]），且 Host 副作用归因错位（全部持久化/warm 改动在 build3 中间实验窗口 00:21:14–00:21:42；final-01 00:26:51 已 warm，早于 final build4 首次打开 A/B 00:26:57；final build4 无新 Host 文件改动）。修正 `01d9382`（README/device-facts/ui-summary/host-diff.txt/manifest/docs）+ `5aa0d6f`（host-diff.cjs/.json ledger note）+ `089126e`（leak-scan.cjs/.txt note；manifest 重算）；red 在 `089126e` 重核全部一致并关闭 MF-1。
- **独立计数（red 自跑；非引用作者输出）**：单测 **212/212**（22 文件）、focused **17/17**；逻辑/静态 **16/16**；证据 **18/18**（18 JPEG 全逐张目视 1320×2232、18/18 sha 互异；18 dump 全读；默认 OFF/opt-in/A-B 独立恢复/清除 B+A+再冷启动仍空/OFF 不恢复/最终 24-2-18 无发送逐项吻合）；Host **8/8**（快照 diff、61-file backup、zstd、mtime、build3/final 时间线、修正叙述）；manifest/blob/LF/历史/HAP **9/9**（收口前 49 rows/50 files、49/49 sha+size、50/50 HEAD blob=worktree、32/32 文本 LF、18 JPEG/18 dump、历史 52/65/81/56/59/43/41/44/55/59/66/48 全绿）；docs/scope **12/12**（仅新增/唯一 §0 标题行替换；设计规则行未改；六框/五框 `[ ]`）。
- **red leak（收口前口径）**：`red-audit/leak-audit.cjs/.json/.txt` pass=true；repo 1665 文本 + P2-04b 28 文本（scope 73）；604 known runtime secret values → 0 literal hits；raw high-risk 12 = 3 baseline Index cookie 函数签名误报 + 9 份同签名无害重复（7 作者 scanner/note/manifest + 2 red scanner 引用）→ **REAL NEW 0**；user-path 仅 acceptance 21 + caps 1 全 baseline（NEW 0）；18 图 secret/path 0/0。作者 leak 0 high-risk + 4 baseline 与 red 分类一致。
- **低项/保留（N-L1–N-L7；全部非 must-fix；本收口 doc-only 记录，未改源码/HAP）**：见 §6 逐项与 `red-audit/review.md`。处置：**N-L1** 不改 stale 注释（保 HAP 血统，记录待未来 rebuild）；**N-L2** 口径澄清（空 envelope）；**N-L3/N-L4** 错误/并发窗口保留限制（未注入/未复现，正常路径设备已验）；**N-L5** 已披露 UX；**N-L6** 限定 final build4/final code；**N-L7** 改为“代码设 accessibilityText；未做 TalkBack；dump 未体现”。
- **task-39 终稿轻量只读复核（2026-12-19 00:52 +08；只读；对象 closure b0b9f88）：首轮 3 处 doc-only closure 同步遗漏（caps §21 标题/证据行仍 pending、manifest generatedAt 仍 author pending）→ `26189f8`（00:52:18；2 files +5/−5）修正 → 重核通过：维持通过（有保留，仅切片）；无剩余 must-fix**；closure commit b0b9f88 仅 docs/evidence + red-audit 16 原样（22 files +1850/−28），无源码/tests/HAP/18 捕获变更；manifest 65 rows/66 files=49+16、65/65 worktree+HEAD blobs、LF、manifest blob=worktree。

- **red-audit 16 文件**（本收口原样纳入 manifest，65 rows/66 files）：`review.md`、`unit-tests-red.txt`、`composer-focused-red.txt`、`logic-check.mjs/.txt`、`evidence-check.mjs/.txt`、`host-check.mjs/.txt`、`hash-check.mjs/.txt`、`static-check.mjs/.txt`、`leak-audit.cjs/.json/.txt`（`hash-check.txt` 是收口前快照，注明 red-audit 尚未入 manifest；收口后为 65 rows）。

## 8. 提交链（终稿；已回填 closure/task-39）

- 基线：`313ae485cde02a7623aed18c60ce57f2c4d10758`（P1-03h final record，2026-12-19 00:17:00 +08；worktree clean）。
- feat：`20e1030cbb0a3de99984dfe0573c3d8ab8c6a823`（`feat(native): add opt-in protected per-session composer drafts`，2026-12-19 00:30:09 +08；**6 files +584/−10**：composer-drafts.ts、ComposerDraftStore.ets、AppPreferences.ets、Index.ets、NativeWorkspacePage.ets、composer-drafts.test.ts；未变）。
- 作者证据/文档：`52b968548ae2550254ab725fc246789ad9a43d5f`（`docs(native): record P2-04b opt-in composer drafts slice and device evidence`，00:32:08 +08；53 files +1658/−1；由 59b1786 仅 LF 规范化 amend；49 rows/50 files）。
- MF-1 修正：`01d938218b2ce5834773839ba42e9a602e96e37a`（00:39:38；9 files +36/−32：badge 事实 + build3 全量归因，README/device-facts/ui-summary/host-diff.txt/manifest/docs）；`5aa0d6f2720fc6cd0445c54d7be4744f013fc09b`（00:40:07；4 files +7/−7：host-diff.cjs/.json authorLedgerNote + host-diff.txt/leak/manifest）；`089126eb7ffcf755c061ac6a9409c33744977676`（00:40:49；3 files +6/−6：leak-scan notes + manifest）。red 在 089126e 重核关闭 MF-1。
- red 独立复核：**task-38 completed（revision 3）；2026-12-19 00:45 +08；通过（有保留，仅切片）；未决 must-fix 0；MF-1 关闭；无新增 must-fix**；对象 089126e；red-audit 16 文件（收口原样纳入；`review.md` 等）。
- lead 收口：`b0b9f88766624aa17a32c0c46b3f51db5e903d54`（`docs(native): close P2-04b opt-in composer drafts review and sync evidence`，2026-12-19 00:50:17 +08；**22 files +1850/−28**；父 089126e；仅 docs/evidence/red-audit 16/manifest 重算；无源码/tests/HAP/设备/Host/18 捕获变更；N-L1–N-L7 doc-only/保留；manifest 65 rows/66 files）。
- task-39 终稿轻量只读复核：**2026-12-19 00:52 +08；只读；对象 b0b9f88；首轮 3 处 doc-only must-fix → `26189f8f70ff4123e34c2a557a73cbcfee52b48c`（00:52:18；2 files +5/−5；caps §21 标题/证据行、manifest generatedAt）修正 → 重核维持通过（有保留，仅切片）；无剩余 must-fix**。
- final record：**本提交**（2026-12-19 00:53 +08；仅 doc-only 回填 README/acceptance/caps/workspace/manifest 重算；无源码/tests/HAP/设备/Host/red-audit/18 捕获变更；manifest 仍 65 rows/66 files）；SHA/stat 见 git log；worktree clean；当前不计完成。

## 9. 复现 / 验证命令（摘）

- 单测：`node --test tests/unit/*.test.ts`；focused：`node --test tests/unit/composer-drafts.test.ts tests/unit/composer.test.ts`。
- 构建：`. .\scripts\env\activate.ps1; .\scripts\env\Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned`（环境 HarmonyOS 7 / API 26；最终 HAP 3,767,421 B）。
- 安装/启动：`hdc -t 127.0.0.1:5555 install -r <HAP>`；`hdc shell "aa force-stop com.asmh1989.dshremote"`；`hdc shell "aa start -a EntryAbility -b com.asmh1989.dshremote"`。
- 证据：`node artifacts/native/P2-04b/host-diff.cjs`（重算 Host 差异与数据树/追加元事件）；`node artifacts/native/P2-04b/leak-scan.cjs`（作者 leak 扫描：0 高风险 + 4 baseline——1 条既有 P0-06 披露 + 3 条既有 Index 函数签名误报）；`ui-evidence-summary.txt`/`device-facts.txt` 有逐图键值。 red 独立复核可用 `node artifacts/native/P2-04b/red-audit/logic-check.mjs|evidence-check.mjs|host-check.mjs|hash-check.mjs|static-check.mjs|leak-audit.cjs`（收口后 manifest 为 65 rows/66 files；`hash-check.txt` 保留收口前 49 rows 快照）。
