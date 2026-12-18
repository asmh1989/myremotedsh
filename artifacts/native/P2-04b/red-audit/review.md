# P2-04b / P1-05e Composer 草稿跨进程持久化切片 — red 独立复核

**日期**：2026-12-19 00:45 +08（Asia/Shanghai）
**复核者**：red-verifier（只读）
**最终对象**：HEAD `089126eb7ffcf755c061ac6a9409c33744977676`（`docs(native): sync leak-scan note with MF-1 build3 attribution`，00:40:49 +08）
**提交链**：`313ae48`（P1-03h final record，00:17:00）→ feat `20e1030cbb0a3de99984dfe0573c3d8ab8c6a823`（00:30:09；6 files +584/−10）→ `52b9685`（author docs，00:32:08）→ MF-1 修正 `01d9382`（00:39:38）→ `5aa0d6f`（00:40:07）→ `089126e`（00:40:49）；`20e1030..HEAD` 共 53 files +1662/−1。
**最终 HAP**：`b861d5875a07d506f5cfaf3ef42ee0e69225780758a54ebe3c9171bf72be41da` / 3,767,421 B / mtime 2026-12-19 00:26:37.729 +08（未变、未重建）。
**复核范围**：代码 `313ae48..20e1030`；作者证据 `artifacts/native/P2-04b/` 全部 50 文件（49 rows + manifest）；18 JPEG 逐张目视；18 dump 全读；Host 前后快照 + `%TEMP%` 数据树 + 61 文件备份；docs 三份；red 全仓 leak。**未改**源码/tests/HAP/作者证据/manifest；未 build/install/send/stop/重启 Host；未 commit；写仅 `red-audit/` 与 `docs/native-acceptance.md` red notes。

## 结论

**通过（有保留，仅切片）；未决 must-fix 0；MF-1 已关闭；无新增 must-fix。** 非 P2-04 完整、非 P1-05 完整；P2 六框/P1-05 框 `[ ]`；不默认 native；Web 未改。

red 首轮发现 **1 项 must-fix：MF-1（证据/口径事实错误）**，lead/作者已修正并由 red 在 `089126e` 重核关闭。剩余 **N-L1–N-L7** 均为非 must-fix 的低项/保留（doc-only 口径、错误/并发边界、已披露 UX、未设备验证的无障碍文本）；建议本收口以 doc-only 记录，不改受审源码/HAP。

## MF-1 — 首轮发现与关闭记录

### 首轮发现（对象 `52b9685`，00:32）
- **`冷会话` 徽标叙述不实**：旧 README §5 / device-facts / ui-evidence-summary / manifest / §4T.2 / caps §21 称 A/B 列表行由 `空对话+冷会话` 变仅 `空对话`，冷启动未打开时又显示 `冷会话`（并引 final-04/07/11/14 对比 08/09/10）。实际 18 dump：**final-01/08/14/19 四个列表截图中 A/B 两行始终仅 `空对话`**；`冷会话` 在全部 18 dump 只出现 1 个文本节点，位于**第三行 `P0-04 同名目录 B`**（从未打开；bounds [1038,2129][1164,2148]）。final-04/05/06/07/09/10/11/12/13/16/17/18 是 history 屏，无列表行徽标。逐张目视 18 JPEG 与程序化 dump 结论一致。
- **Host 副作用归因错位**：旧稿将 A/B warm 摘要与 `session/end-seed`/projcache 改动归于“打开两会话/本切片设备流程”；但 final-01 拍摄 00:26:51，**早于 final build4 首次打开 A/B（final-02 00:26:57）**，A/B 行已无 `冷会话`（即已 warm）。A log 351→431 B / 4→5 records、`session/end-seed` seq3 at 00:21:14.183（mtime 00:21:14.184）、A projcache mtime 00:21:14.201、B projcache mtime 00:21:42.017（内容同备份）、B log 431 B mtime 00:11:44.467 未变——全部落在 **build3 中间实验窗口**（安装 updateTime 00:20:54.346；cold start 00:20:56.425；普通 Preferences 版、未提交、已废弃；被 build4 替换，updateTime 00:26:44.388，命令完成 00:26:45.348，cold start 00:26:46.670）。**最终 build4 打开/清除/三次冷启动未再产生 Host 文件改动（A log 仍 431 B/5 records）**。

### 修正与重核（`01d9382` → `5aa0d6f` → `089126e`）
- `01d9382`：README/device-facts/ui-evidence-summary/host-diff.txt/manifest/leak-scan/docs 三份全量改正 badge 事实 + build3 归因；`host-diff.txt` 头 after 时间修正为 00:29:31.956；host-diff.txt caveat 限定 final build4 vs build3 Preferences exception。
- `5aa0d6f`：`host-diff.cjs`/`.json` 的 `authorLedgerNote` 也限定 final build4 drafts only memory/Asset Store、build3 Preferences exception、ALL Host writes/warm in build3、不要归因 final build4 或草稿持久化。
- `089126e`：`leak-scan.cjs`/`leak-scan.txt` notes 同步 build3 归因 + final build4 无新改动 + A/B 仅空对话/唯一冷会话第三行；manifest/leak 重算。
- red 重核：全部 9 文件 + docs 的 badge/build3 表述一致；除“旧稿错误已删改”说明外无旧正述残留；`host-diff.json` 的 ledger note 已带 build3/final build4 限定；Host 数字、数据树、zstd 事件、mtime、final-01/02 时间线独立重算吻合。**MF-1 关闭。**

## 独立验证与计数（全部实测/未依赖作者输出）

| 项 | 结果 | 说明 |
|---|---|---|
| 单测（全量） | **212/212**，22 文件 | red 独立运行；`red-audit/unit-tests-red.txt` |
| focused | **17/17** | `composer.test.ts`+`composer-drafts.test.ts`；`composer-focused-red.txt` |
| 逻辑/静态 | **16/16** | helper 独立断言（含 800 B 精确边界、801 B 单条、转义、代理对、20 条、重复、raw 裁剪、fail-closed、alias）+ 源码设计点；`logic-check.txt` |
| 证据 | **18/18** | 18 JPEG 尺寸/18 sha 互异；18 dump 事实/状态矩阵；badge 扫描；MF-1 修正核对；`evidence-check.txt` |
| Host | **8/8** | 快照 diff、61-file backup、zstd 解压、mtime、build3/final 时间线、修正叙述；`host-check.txt` |
| manifest/blob/LF/历史/HAP | **9/9** | 49 rows/50 files；49/49 worktree sha+size；50/50 HEAD blob=worktree；32/32 文本 LF/0 CRLF；18 JPEG/18 dump；历史 52/65/81/56/59/43/41/44/55/59/66/48 全绿；HAP 未变；`hash-check.txt` |
| docs/scope | **12/12** | docs 仅新增 + 唯一 §0 标题行替换；设计规则原行未改；六框/五框 `[ ]`；scope/限制/4 构建 2 安装/build3/非 A/B；`static-check.txt` |
| red leak | **pass=true** | 见下；`leak-audit.txt/.json` |
| 18 JPEG 目视 | **18/18** | final-01..14、16..19 逐张 viewed；内容与 dump/README 一致 |

**red leak 精确口径**（`leak-audit.txt`）：repo 文本全扫（1665 文件）+ P2-04b scope 73 文本（28 个 P2-04b 文本含 red-audit）；604 distinct known runtime secret values loaded → **0 literal hits**；high-risk raw 12 = **3 baseline**（Index `cookie` 函数签名误报，与 baseline 相同）+ **9 benign 同签名重复**（作者 `leak-scan.cjs`/`.txt`/manifest 中描述该既有误报的文字，及本 scanner 自身引用）；**REAL NEW high-risk 0**；full-user-path 仅 acceptance ×21 + caps ×1（全 baseline；NEW 0）；18 JPEG secret/path 字节 **0/0**。作者 leak 0 high-risk + 4 baseline = 3 Index 签名 + 1 P0-06 既有披露，与我的分类一致。

## 设计/代码复核要点（通过）

- **默认 OFF / 用户选择**：`Index.saveDraftsLocal` 与 `NativeWorkspacePage.draftsSaveLocal/draftSaveEnabled` 均默认 false；`AppPreferences` 仅加 `StoredState.saveDraftsLocal:boolean`（默认 false；非布尔回退 false；`persist()` 写入）；无草稿正文入 Preferences；旧实验 store 名不在最终代码中（`AppPreferences` store 为 `dsh_remote_preferences`）。OFF 不 load、不 schedule、不 flush；设备 final-17/18 证明 OFF 输入 20 字冷启动不恢复。
- **Asset Store 受保护存储**：仅 `ComposerDraftStore` 使用 `@kit.AssetStoreKit`；`asset.Tag.SECRET`/`ALIAS`/`ACCESSIBILITY: DEVICE_FIRST_UNLOCKED`/`CONFLICT_RESOLUTION: OVERWRITE`；`add/query/remove`；query `RETURN_TYPE ALL`；无 Preferences；800 B 校验；alias `composer_drafts_v1_<safe loginTag>`（app loginTag 12 hex；prefix+max48=67 B <80；ALIAS_MAX_BYTES=256 检查）。错误日志仅 code（无草稿正文/alias/凭据）；无 URL/日志/页面状态恢复写草稿。
- **800 B / 20 条 / fail-closed**：独立断言 800 B 精确可存、801 B 单条仅内存；`serialize` 最新优先、重复后项、空白/超长/超预算剔除；`parse` 版本/形状/JSON 错误→[]、raw 重复保留后项、超预算裁最旧、raw >24000 chars 失败；UTF-8 代理对/转义计数正确；count cap 20。测试 8 项与逻辑检查全过。
- **页面接线/async**：`aboutToAppear` 仅 opt-in 加载；load token；250 ms 防抖；`backToList`、accepted/reconcile 清理、`aboutToDisappear` flush；toggle on load、toggle off 清 timer/token+remove+note；clear 清 memory+current+failed/uncertain→idle+remove；footer Toggle/清除、accessibilityText；无重复 `draftStore` prop/field（build2 已修）；发送/停止/失败保留/rpcId 逻辑未改（page 仅 9 行删除均在 import/字段/footer 接线，accepted 处仅加 flush 行）。原 204/21 回归由全量 212/22 覆盖。
- **构建/证据**：build1 未装、build2 编译失败（duplicate draftStore）、build3 中间普通 Preferences 实验曾装且从未提交/已废弃、build4 最终（33 tasks 17/16；11 s 144 ms；9 既有 warning 无新 warning/ERROR）；2 次安装；旧 P1-03h HAP 被替换非 A/B；未保留 build3 HAP；未使用 Preferences store `dsh_remote_composer_drafts` 可能含 ASCII 测试草稿，仅模拟器、不在 repo、final 代码不读写（已披露）；build4 设备 final-01..14/16..19，Mission #194；无发送/停止。
- **设备事实**：18/18 dump 与图像一致；默认 OFF footer/Toggle false/无清除 → Toggle on/清除出现 → A 18 字 → B 空不串 A → B 18 字 → force-stop+冷启动 A/B 分别精确恢复（未聚焦、发送 enabled、Toggle on）→ `清除` 后 B 空、A 也空、再冷启动仍空、Toggle 仍 on → 关闭 Toggle 空草稿 footer 消失 → OFF 输入 20 字仅本次运行 → 冷启动空、无 footer/Toggle（pref OFF 对比 final-13 Toggle on）→ 最终 24/2/18、saving OFF、无草稿、无发送。仅 ASCII 测试草稿；未测真实中文 IME/多行发送/外接键盘/TalkBack 等（作者已列限制）。
- **Host 数据**：24→24、2→2、workspaceEqual、archived/pinned 不变、add/rem 0；2/24 仅运行时字段（A 3、B 2）；stable 字段全等；`authorReportedWriteRpcCalls=0` 为作者台账非快照字段；无 human/assistant 消息；61 文件备份：home/sessions 24 diff 1（A log 351→431 B，4→5 records，唯一 append 为 `session/end-seed` seq3 time 1797610874183 data {}；旧记录为前缀），home/storages 26 diff 1（A projcache 内容变；B projcache 内容同备份、mtime 被触碰），home/profiles 4 diff 0；workspace.json sha `e0a8fc9e…` 未变；B log 字节等备份；全部 mtime 在 build3 窗口；final build4 无新 Host 文件改动。**不称零 Host 写入/数据完全未变；不归因 build3 改动给 final HAP/草稿持久化。**
- **范围/历史**：**作者/修正提交阶段**（`313ae48..089126e`）docs 仅新增 45 行 + 替换 §0 标题行（无历史段删除；red notes 为本复核另加）；workspace「安全和存储」设计行与 baseline 完全相同（仅追加插入进展行）；P2 六框/P1 五框 `[ ]`；非 P2-04/P1-05 完整；不默认 native；Web 未改；source/tests/HAP 在 feat 后未改；manifest 49 rows/50 files、全 blob=worktree、历史全绿；18 JPEG+18 dump、final-15 重复已删（18 保留且 18/18 sha 互异）。

## 低项/保留（N-L1–N-L7；全部非 must-fix；建议收口/final record 以 doc-only 处理，不改源码/HAP）

| 项 | 类型 | 事实/位置 | 建议 |
|---|---|---|---|
| **N-L1** | doc-only；建议不改源码 | `composer-drafts.ts:5-6,70-74` 仍称 “app-local preferences store / Preferences 80-byte key limit”；`NativeWorkspacePage.ets:3126-3128` 仍称 “saved to app-local preferences (login-scoped, bounded)”。最终实现是 Asset Store alias，行为正确。 | 本收口只记录，**不要改源码注释**（否则源码≠受审 HAP；除非重建/重装并重新绑定证据）；在 README/§4T.3 记录 stale comments，后续纯注释清理/下次 rebuild 一并修。 |
| **N-L2** | 低（脱敏语义/可选未来硬化）；doc-only 澄清 | `clearSavedDrafts()`（page 521-534）remove asset + 清 memory/current；但 saving ON 时随后的 `backToList()`（3148-3152）或 `aboutToDisappear()`（551-553）仍 `flushPersistedDrafts()`（484-500）→ `save([])` 写回 18 B `{"v":1,"items":[]}`。**无草稿文本、无恢复**；设备 final-11→12→13 仍空。旧口径“清空 asset/cleared asset stays cleared”仅在“无草稿文本”意义成立（asset 可能以空 envelope 重建）。 | README §1/§5、§4T.3/final record 改为“清除草稿内容并 remove；后续 flush 可能重建空 envelope，不含任何草稿文本”；未来 `save([])` 改走 remove 或加 cleared 标记跳过 flush。非 must-fix。 |
| **N-L3** | low error-path（未注入）；建议 doc-only 披露 | `ComposerDraftStore.clear()`（65-109）catch 所有错误、返回 void；page 530-533/515-517 仍显示“已清除/已关闭并清除”；remove 失败时 asset 仍可能含文本。`load()`（65-91）错误→[]（与空不可区分）；load 回调 `schedulePersistedDrafts()`（459-460）可能用当前/空 map 回写覆盖旧 asset。正常路径设备已验证；README 仅笼统写 Asset Store 失败降级 code-only。 | 在 §4T.3/README 明确这两条错误路径；未来 clear 返回状态/错误提示、load 返回 error 时不自动回写。非 must-fix（未故障注入、正常路径通过）。 |
| **N-L4** | low async/ordering（未复现）；保留限制/未来硬化 | `flushPersistedDrafts`（484-500）、`clearSavedDrafts`（521-534）、toggle off/on（502-519）、load（434-464）的异步 asset 操作无队列/操作代次；in-flight save 与 clear/toggle 可竞态；load 回调按 loaded + 当前 memory 合并并立即回写，load 在途时若用户删空当前草稿/accepted 清理（未递增 load token；只有 clear-all/toggle-off 才递增），旧 asset 可能被合并回 map/current 并重存。作者已披露“无多实例/并发测试（仅 load token+防抖）”，但上述单实例窗口未单列。 | §4T.3/README 明确列为保留限制；未来 store 操作串行化（await/queue）+ 操作代次/tombstone + 并发单测。非 must-fix（未设备/注入复现、窗口小，作者已披露无并发测试）。 |
| **N-L5** | low UX（已披露行为） | footer 仅在 `composerDraft.length>0 || composerTurnRunning || draftSaveEnabled` 时渲染（page 5299）；默认 OFF 空 composer 无 footer/Toggle（final-02/16/18）；用户须先输入草稿才可开启；关闭后空草稿 footer 消失，须再输入。README §4 line 43/§6 与 device-facts 已披露。 | 保留为限制（或未来 footer 恒显）；无需源码改动。 |
| **N-L6** | doc-only 精确化 | README §1 “草稿正文绝不写入 Preferences…”、acceptance top “不写 Preferences”、manifest scope “No draft text in Preferences/URL/logs” 未限定 final build4/final code；build3 中间实验确曾写普通 Preferences（§3/§6/limits/host-diff 已披露）。 | 在 README §1、manifest scope、acceptance top 加“final build4/final code；build3 实验例外见 §3/limits”限定；不改变 final 代码事实。 |
| **N-L7** | doc-only/未设备验证 | 页面给 Toggle `.accessibilityText('本机保存草稿（加密，可清除）')`（page 5321-5328），但 18 dump 的 Toggle description/hint/text 均空、全库无该字符串；`清除` 也无独立 accessibilityText；TalkBack 未做（§6 已披露）。README §2/§5 的“footer 文案/无障碍”可能被读成设备验证。 | README §2/§5 改为“代码设了 accessibilityText；dump 未体现无障碍名、TalkBack 未测”，或保留为代码层表述；非 must-fix。 |

## 未做 / 保留

- red 未重建、未安装、未启动/停止 App、未发送/停止、未重启/停止 Host、未操作模拟器；构建/安装/设备事实沿用作者证据并独立核对 dump/JPEG/数据文件，不视为 red 重新实测。
- accepted-send 清理 asset 仅代码/静态核对（设备未发送）；OFF 的 toggle-off→冷启动组合、旧 asset 合并、登录切换、Asset Store 失败/并发竞态未设备/注入验证（作者已列限制）。
- 18 JPEG 全逐张看过；未做 TalkBack/浅色/旋转/大字体/宽屏/A-B。
- red-audit 尚未在作者 manifest；lead 收口时原样纳入并重算。未运行会写作者证据的 `host-diff.cjs`/`leak-scan.cjs`；HAP/源码/作者证据/manifest 未改。
- HAP `b861d587…` 仍是受审 HAP；当前源码仅 red notes（docs）变更，无源码/HAP 变更。若后续修改源码注释（N-L1）则须明确 HAP 血统并要求重建重装（本收口不建议）。

## red-audit 文件

`review.md`、`unit-tests-red.txt`、`composer-focused-red.txt`、`logic-check.mjs/.txt`、`evidence-check.mjs/.txt`、`host-check.mjs/.txt`、`hash-check.mjs/.txt`、`static-check.mjs/.txt`、`leak-audit.cjs/.json/.txt`。
