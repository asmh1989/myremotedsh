# Native workspace — current status

更新：2026-12-20 18:21 +08（Asia/Shanghai）。这是当前进度的简洁入口；要求仍以
[原生工作台开发手册](native-workspace.md)为准，逐项证据以
[原生验收台账](native-acceptance.md)和 `artifacts/native/P2-06/` 为准。

## Snapshot

| 项 | 当前状态 |
|---|---|
| Native 工作台 | 仍是实验预览；默认入口仍是官方 Web，保留手动回退 |
| 当前候选 | MF-2 candidate（作者自测，未独立验收；不升级 P2-04 / P2-06 验收） |
| 当前应用源码 | `ba2990d`（在 `b977e2d` 上经只读代码复核修正并再修两项：`36ee20a` + `ba2990d`） |
| 当前 HAP | `9731dd8aef5edbc0be58db14c6c5ae5a74237f7bc994576420342d862bd0f455`，5,160,631 B，安装在 16:24:36.153 |
| 纯逻辑测试 | 521 通过 / 0 失败 / 0 跳过 |
| 16:51 补证 | 最终 HAP 上已设备捕捉 `unconfirmed` 窗口、`待确认` 按钮 `enabled=false`、聚焦后 Ctrl+Enter 与 Host 计数；仍是作者自测，不是独立验收 |
| 17:02 补证 | 同一 HAP 上经“离开→继续上次会话”完成同进程页面重挂；history 前恢复 `unconfirmed`、Button `enabled=false`，Host 13 个 rpcId 各 1；作者自测 |
| 17:07 补证 | 关闭“本机保存”并清旧库后，同进程页面重挂仍靠内存恢复 `unconfirmed`（Button `enabled=false`）；Host 14 个 rpcId 各 1；作者自测 |
| 17:12 补证 | 保存 ON 时 1001 字草稿超过 journal 预算，footer 明示“未保存”；点 Send 被预检拒绝、无新 prompt，Host human14 不变；清除后文本为空；作者自测 |
| 17:15 补证 | A3 改字再改回：unconfirmed 期间实际改字/删回原 26 字，Send 仍禁用；history 对账后提示“已回读确认”，但新版本正文未被清空；Host human15、15 个 rpcId 各 1；作者自测 |
| 17:18 补证 | A5 普通 A/B 会话切换：两个会话各存一份草稿，来回切换只显示本会话草稿；清除后不复活；两次 Host 计数均未变；作者自测 |
| 17:34 独立审查 | `ba2990d` 被独立只读复核指出 F1/F4（即 D1/D2）等 HIGH 状态机缺陷；候选不能验收，修复/复审中 |
| 17:44 复审/修复候选 | `abab13d`：F2 关闭；D1/D2 原序列已修，但 disposed/跨页残留未闭；F3/F5 未修；533 tests；未构建新 HAP |
| 18:00 F3/F5 复核 | 提交 `2e04288`：F3（同页/重挂 tombstone R1）与 F5 经独立复审关闭；D1/D2 disposed/跨页残留仍开放；539 tests；未构建新 HAP |
| 18:10 D2 跨页桥 | 提交 `bf6f5d1`：same-process 跨页移除回执（disposed 收据 + live 未载入 guard）经独立复审关闭；账本仅进程内；D1 disposed 残留仍在；547 tests；未构建新 HAP |
| 18:13 新 HAP 自动 A3 | HEAD `3e573e3` 新建 HAP `A4BEA221…` / 5,205,286 B；安装后新 app PID 27986；自动场景 18 检查通过，human20→21、恰好 1 新 rpcId，结束自动清除；作者运行非独立验收 |
| 18:20 D1 修复 + 最新 HAP | 提交 `1747876`：D1 同进程 disposed 残留关闭（只把未 dispatch 的 posting 置 failed）；新 HAP `964626BD…` / 5,209,367 B，app PID 2546；自动 A3 18 检查通过 human21→22；550 tests；真实冷启动残余仍 OPEN |
| 整体发布验收 | **NOT ACCEPTED**；原生实验预览，不能切换默认 |

## Accepted / still open

- **P0、P2-05**：已有验收通过（有保留）记录；P2-05 为通过（有保留）。
- **P1-05、P2-01、P2-02、P2-03、P2-04、P2-06**：仍未整体接受；计划框仍为 `[ ]`。
- **当前主战场**：`P2-04` / MF-2 的发送安全门槛与独立验证，不是新协议，也不是 P3。

## 2026-12-20 17:34 独立审查发现与工作方式调整

按用户指示，停止继续手工累加 A3/A5 自测，先对已完成候选 `ba2990d` 做独立只读复核。两份独立复核已返回，结果不可验收；缺陷全文与源码行号见
[`2026-12-20-ba2990d-independent-review.md`](../artifacts/native/P2-06/reviews/2026-12-20-ba2990d-independent-review.md)。

- **HIGH F1 = D2**：Host 已确认的排队项移除回执，在用户 Back/切换会话使 remove token 失效后被回调丢弃，guard 永远无法释放。
- **HIGH F4 = D1**：发送 marker 保存尚未完成时排入的第二个旧快照，可能在保存返回 false 后仍把“未发送”的 marker 写入；冷启动出现假的 `unconfirmed`。
- **HIGH F2**：本地 `queued` 只是猜测；页面当前轮次标志暂时为 false 时 Host 可能已经入队。确认移除仍需 `pending.queued`/rpcId 相等才释放，故可能永不解锁（队列行缺可选 rpcId 时同样）。
- **HIGH/MEDIUM F3**：opt-in 载入尚未完成时用户把文字改空（记录被删），旧载入文本会复活；v1/v2 版本错位时也可能让旧草稿在 idle 后可发送。**LOW F5**：aboutToAppear 时 `composerPendingForCurrent()` 取不到会话，附件提示字段未更新（当前 UI 撤销生成提示，暂无可见影响）。

这些都是状态机/源码可证明的缺陷，不等于已在真实 Host 证明重复发送。须先修复、加针对性回归、再独立复审，之后才生成新候选/HAP；旧 HAP 证据不得追认。独立审计还指出多数页面接线测试只是 substring/indexOf 检查，不能代替行为测试。

按用户要求已把复杂时序做成自动化：提交 `2ca5f83` 新增 `tools/native-p206/mf2-device-driver.mjs`、`mf2-host-hold.ps1`、`mf2-scenario-remount-edit-revert.mjs` 与 3 个 parser 自测；自动 A3 冒烟 marker `MF2-AUTO-A3-20261220T1734` 在 `ba2990d` HAP 上 18 项检查通过，基线 human19→human20，事件 192，最终 清除 后结束。它降低后续复核成本，但仍是作者运行的工具自测，不是独立验收。阅读器 OPEN-54 纯 Markdown 修复在独立复审/性能修正后已单独提交 `3dbd7cc`，不碰 composer；见下。

**17:44 re-review（独立、read-only）**：在未提交修复 diff 上，F2 关闭；D1 原“save false + Back flush”序列关闭（barrier 阻止了 posting 快照排队），但 disposed 时清空被跳过、且另一会话已排队快照可携带失败 marker 的残留仍在；D2 同页导航序列关闭，但 replacement page 先恢复 guard 时 P1 的已 dispose 回调无法释放 P2 的 map 的残留仍在（且此前的 disposed 写入已加 guard 停止，避免覆盖新页内存/vault）。**已提交局部修复 `abab13d`**（D1/D2/F2 的页面/纯逻辑改动+回归；当前树 533 pass / 0 fail），**不构建新 HAP、不追认 `ba2990d` 设备证据、不算验收**。F3（载入中改空被旧稿复活/版本错位）与 F5 仍未修；D1/D2 的 disposed/跨页残留仍须修与复审。OPEN-54 的 v1 功能修复经独立复审发现 O(n²) 性能回归，v2 已改单次 delimiter-run 收集+表查询；独立复审对 v2 给出 focused PASS（无新正确性/安全回归，533 tests，本机 80k 字约 8 ms），并已单独提交 `3dbd7cc`。OPEN-54 候选只是纯解析器阶段切片（无 HAP/设备证据，P2-01/P2-02 仍 `[ ]`）。

**18:00 round-7 复审（独立、read-only）**：在 `321aa85` 上复核未提交 F3/F5 diff。第一轮确认 F3 同页改空/version-superseded 过滤和 F5 已修，但指出 R1：载入未完成时卸载 page，cleared-session tombstone 只在页面字段中，重挂后旧 vault 草稿仍会回来。随后把 `clearedSessions` 纳入仅进程内的 `ComposerMemorySnapshot`（remember/recall 克隆、成功 merge 后清空、失败/过期保留、forget 隔离），复审确认 R1 关闭，F3/F5/version verdict 不变，未发现新缺陷。**已提交 `2e04288`**（7 files，323+/16−，含纯内存/合并/状态回归与 wiring 断言；全量 539 pass / 0 fail / 0 skipped）。边界：tombstone 只在进程内存，进程在 pending 载入期间死亡仍会丢未保存的空编辑（属正常“未确认保存”边界）；无动态 page harness，页面接线仍以字符串检查。**仍开放：D1/F4、D2/F1 的 disposed/跨页残留未修，未构建新 HAP，旧设备证据不追认。MF-2 仍 OPEN，非验收。**

**18:10 round-8 复审（独立、read-only）**：先由独立测试复审发现新桥的漏释放窗口——live 页面在 vault guard 尚未载入时收到 accepted:true，release 返回 false 却被忽略；修成 live release=false 也把已验证回执记入 ledger，等 guard 载入后的 drain 消费。最终候选在 `composer-memory.ts` 增加按 login 隔离的进程内 confirmed-removal ledger + listener registry：仅 `outcome.ok && accepted:true` 且精确非空 sessionId/rpcId 可记；apply 只释放 durable、同 session、精确 rpcId 的 pending，并沿用当前 attempt；只有 listener 真正释放并 remember/flush 后才消费条目；旧 dispose 页只 report，不写死 map；挂载时 restore→attach→drain，vault restore 后再 drain；forget 清 ledger/listener 且拒绝旧 login 迟到登记。独立复审确认 **D2 的 same-process 跨页残留关闭**（含 live-未载入窗口），无错误释放/双副作用；**提交 `bf6f5d1`**（5 files，725+/18−，全量 **547 pass / 0 fail / 0 skipped**）。仍诚实保留：ledger 只在进程内存（进程死亡后 accepted 确认仍丢失，冷启动可能仍 unconfirmed）；同页确认移除后旧草稿仍可显示（是否应清正文未做 UX 决策）；未匹配 ledger 项会留存到 logout/进程结束；同时双活页是未覆盖假设；接线测试仍为源字符串检查、无动态 page harness/HAP/设备证据。**D1/F4 的 disposed/跨进程残留仍未修；MF-2 OPEN，非验收；旧 `ba2990d` 证据不追认。**

**18:13 新候选自动 A3（作者运行，非独立验收）**：在 HEAD `3e573e3` 上成功构建并安装**新候选** HAP：SHA-256 `A4BEA22182CE8753AA9B233B1152A435BE2AB3D5E256E53F1216D0ABED1D3E42`，5,205,286 B，构建 18:11:26（`BUILD SUCCESSFUL` 14 s 326 ms）。新 app PID 27986；隔离 Host PID 6344 仍在。用现有自动 driver 打开隔离测试会话后运行 A3 场景（marker `MF2-AUTO-R9-20261220T1815`，expected human 20）：exit 0，18 项检查通过，human20→21，恰好新增 1 个 rpcId `fb8e1bf3-41b3-4a77-8497-8fb489a4b5b2`，事件 201，最后自动清除；之后 inspect 确认 TextArea 空、保存 ON、发送 disabled。**这是作者运行的工具冒烟，不是独立验收，也不代表 A1–A5 整体通过**；D1/F4 disposed 残留与 D2 ledger 的进程死亡边界仍开放。细节见 [`2026-12-20-mf2-r9-new-candidate-run.md`](../artifacts/native/P2-06/reviews/2026-12-20-mf2-r9-new-candidate-run.md)。旧 `ba2990d`/HAP `9731dd8a…` 的设备证据仍只属于旧候选。

**18:21 round-10：D1 disposed 同进程路径关闭 + 最新 HAP**：独立复审确认原 D1 残余（A 发送 marker 保存未决、B 的已排队快照包含 A、离开页面后 dispose）在同进程重挂中关闭。修法不敢把所有 `posting` 置 failed——posting 也可能已 dispatch 在飞；新增 `dispatchedComposerRequestIds`，`dispatchComposerPrompt` 在 `sdk.call` 前记录 requestId，`aboutToDisappear` 只把未 dispatch 的 posting 经 pure `failUndispatchedPostingSends` 置 failed（保正文/版本/附件标记，仅显式重试），随后才 remember/flush。已在飞请求保持保守，不会重复发。**提交 `1747876`**（4 files，222+，550 pass / 0 fail / 0 skipped；两个独立复审均无新安全回归）。并重建**最新候选 HAP**：源 HEAD `1747876`（构建 18:20:01，BUILD SUCCESSFUL 12 s 916 ms），SHA-256 `964626BD8391E8D1EF2A21875FC3E3D109A47F5C1E6CD60470DAFE7D2A537A0B`，5,209,367 B；安装成功、新 app PID 2546。自动 A3 再次 exit0 / 18 checks：human21→22，恰好新增 1 rpcId `889bf2ad-34b2-40af-8078-5633ed393144`，事件 209，结束自动清除；之后 inspect 空 TextArea、保存 ON、发送 disabled。**仍开放：真实进程死亡（内存丢失、cleanup 未落盘）仍会 unconfirmed；D2 ledger 仅进程内；A1–A5 未整体验收，非独立验收。** 详见 [`2026-12-20-mf2-r10-new-candidate-run.md`](../artifacts/native/P2-06/reviews/2026-12-20-mf2-r10-new-candidate-run.md)；`A4BEA221…` 是旧候选，不包含 D1 修复，旧证据不得追认。

## MF-2 candidate 做了什么（作者自测，MF-2 仍未关闭）

源码 `ba2990d`（`b977e2d` 的初版修复 + 复核修正 `36ee20a` / `ba2990d`）。首条可复现
失败测试在 `79902a4`；最终树 `node --test tests/unit/*.test.ts` 为 **521 pass / 0 fail /
0 skipped**，HAP 构建成功（14 s 53 ms），安装后 `updateTime 16:24:36.153`。最终事实见
[`p2-04-mf2-final-device-ledger.txt`](../artifacts/native/P2-06/evidence/p2-04-mf2-final-device-ledger.txt)，
初版 `b977e2d` 的 519 测试/设备证据保留为历史。

1. **持久发送守卫**：opt-in 保存升级为 v2 草稿日志，保存草稿版本、请求 ID、attempt、
   排队/曾带附件布尔标记；发送前先在现有受保护存储写入并等待成功，再复核页面/身份并
   只发一次 `session/prompt`。页面重挂或冷启动恢复为 `unconfirmed`，不再仅靠文本相等
   解锁，改字/清空/超时/切页均不能解除；只能由同 session + 原 rpcId 的人类消息对账，
   或明确的失败合同释放。保存失败、容量不足、无法解析的库均 fail closed；损坏库在明确
   清除前阻止发送且不被编辑覆盖。
2. **版本身份与内存交接**：每次真实编辑生成新版本，旧回执只能清理绑定的旧版本；
   关闭本机保存时不新增落盘，但同进程重挂用内存快照保留守卫（冷启动不恢复旧正文）；
   附件仅保存布尔标记，不保存字节、收据、凭据或可重放请求。
3. **只读复核后的修正（不是独立验收）**：修正前一轮只读代码复核指出的逃逸路径：
   有未决发送时“清除草稿”只清文字、保留标记（读取中先拒绝清除，读取完成可重试）；
   cleanup 写入失败后同进程重挂不会把已对账旧正文复活；队列 accepted 不再立即放行，
   必须等同 rpcId 人类消息或 Host 明确确认移除该队列项，后者也接受冷启动后的
   `unconfirmed`/`posting`/`uncertain` 并清理该次附件尝试；保存等待后复查实时通道冻结；
   退出后的内存标签 tombstone 阻止晚到 unmount 重新写回；解析器拒绝超过 20 条草稿/标记。
   **行为变化**：单会话同一时刻仍只保留一个发送守卫，因此队列受理后会阻止再提交下一条
   排队，直到本条出现人类消息或被确认移除；若产品仍要求连续多条排队，需另行设计。
4. **设备计数证据（仅部分 A2）**：隔离 3093 Host 新建一个测试会话，开启本机保存后
   真实发送可辨认测试文本，0.12 s 后强杀客户端；Host 快照显示该请求已记录为
   1 条人类消息。冷启动并首次加载历史后按原 rpcId 对账，旧草稿清空且没有自动/重复
   prompt，原请求关联的 Host
   人类消息恰为 1。初版 `b977e2d` 三次不同尝试共 3 条 Host 人类消息；最终 `ba2990d`
   在同一测试会话新增第 4 个 marker，基线 3 → 4，原/新 rpcId 各 1 次。**未在设备上
   捕捉到对账前的“发送结果待确认”界面，也尚未设备注入按钮/快捷键、A1、A3–A5；
   均不能据此通过。** 16:51 的补证见下一项；A1、A3–A5 等仍未设备注入。未完成
   独立复核人验收（只读代码复核不代替），MF-2 保持开放，P2-04 / P2-06 仍未接受。
5. **16:51 在最终 HAP 补上 `unconfirmed` 窗口（作者自测，仍非独立验收）**：
   在相同 `ba2990d` HAP / 隔离 3093 会话上，用只读并发 `session/events` 把
   history 回调从约 60 ms 拉长到 1688 ms。设备端 hilog watcher 在 prompt 日志后
   随即 `aa force-stop`（16:51:03.644）；冷启动 16:51:08.492 新 PID 4202。
   16:51:21.230 截图和 22.630 的 UI dump（history 到 22.768 才落地）显示红色
   “发送结果待确认”提示、TextArea `focused=true` 且 26 字原样未改、发送 Button
   `enabled=false`（文字“待确认”）。期间实际点了禁用的发送按钮、聚焦输入框并在
   history 前发出 Ctrl+Enter；HMKeyboard 在 22.055 收到 `isCtrl:true` 下调。
   history 到达后 UI 显示“已回读确认：消息已受理（未重复发送）。”、输入框为空
   （事件 125 / 用户 12 / 助手 12），Host 始终 human=12，新 rpcId
   `a094bb8f…` 恰 1，全部 12 个 rpcId 各 1，且没有第二次 prompt。
   **校准说明**：此前 final 证据结束时该会话 human=4；调宽窗口先在同一隔离会话
   加 7 条无害 marker 到 human=11，选中运行再加 1 条到 human=12，全部计入计数，
   没有写其他会话。**这只补 A2 的冷启动丢回执一个实例；同进程重挂当时未覆盖
    （17:02 补证见下一项），A1、A3–A5 仍未设备覆盖，MF-2 仍开放，P2-04/P2-06
    仍未接受，Web 仍默认。** 证据见
   [`p2-04-mf2-unconf-device-ledger.txt`](../artifacts/native/P2-06/evidence/p2-04-mf2-unconf-device-ledger.txt)。
6. **17:02 同进程页面重挂补证（作者自测，仍非独立验收）**：同一 `ba2990d` HAP、
   同一 app PID 4202，未强杀或重启。用临时 helper 暂挂隔离 Host（NtSuspendProcess
   返回 0，之后 NtResumeProcess 返回 0；这是受控时序，不是网络故障）。17:01:04.258
   prompt `e335e7c6-2a0e-43ca-a291-4da999f40272`（26 字
   `MF2-REMNT-A2-20261220T1701`，基线 human=12）后 UI 为“正在发送…”。随后
   Back 回列表 → “离开 DSH？”确认 → Connect 页（Native 页面已卸载）；恢复 Host
   后旧在途请求被记录，17:01:39 的 host-01 为 cursor133 / records134 / human13，
   新 rpcId 恰 1、13 个 rpcId 全 1。再点“继续上次会话”在同一 PID 重挂 Native 页；
   随后暂挂 Host 并打开同会话：17:02:02.444 的 UI dump（history 到 17:02:11.999 才落地）
   显示“发送结果待确认…尚未完成历史核对”、原 26 字未改、发送 Button `enabled=false`
   （待确认）。history 到达后显示“已回读确认…”且输入为空；host-02 仍 human13、
   13 个 rpcId 各 1、无第二次 prompt。**限制**：Host 暂挂是测试装置；本机保存 ON，
   未单独隔离“关闭本机保存的纯内存重挂”（17:07 见下一项）；此次重挂窗口只直接观察了 Button disabled，
   未再次点按钮/Ctrl+Enter（实际输入尝试见 16:51 项）。这只补 A2 页面重挂路径；
   A1、A3–A5 等与独立验收仍缺，MF-2 仍开放，P2-04/P2-06 仍未接受，默认仍 Web。
   证据见 [`p2-04-mf2-remount-device-ledger.txt`](../artifacts/native/P2-06/evidence/p2-04-mf2-remount-device-ledger.txt)。
7. **17:07 关闭本机保存的同进程纯内存重挂补证（作者自测，仍非独立验收）**：同
   `ba2990d` HAP / app PID 4202。先在已对账状态把“本机保存”切 OFF：UI 显示
   “已关闭并清除本机保存的草稿”（Toggle checked=false），旧草稿库被清空。随后输入
   26 字 `MF2-MEMRY-A2-20261220T1706`，footer 为“26 字 · 草稿仅本次运行（未开启本机
   保存）”，基线 human=13。用临时 helper 暂挂/恢复隔离 Host 控时序：17:06:21.723
   prompt `d88ec7fb-d0ba-40a8-a615-17e9abdcb7db` 后 UI 为“正在发送…”，随后
   Back → “离开 DSH？” → Connect 页（Native 页卸载）；恢复 Host 后旧在途请求被记录，
   host-01 为 cursor141 / records142 / human14（新 rpc 1、14 个 rpcId 全 1）。再点
   “继续上次会话”同 PID 重挂后，再次暂挂 Host 并打开同会话：17:07:08.669 的 UI dump
   （history 到 17:07:16.268 才返回）显示“发送结果待确认…尚未完成历史核对”、原 26 字
   未改、发送 Button `enabled=false`（待确认），Toggle 仍 OFF、footer 仍为“草稿仅本次
   运行（未开启本机保存）”。host 恢复后 read recovery readback 在 17:07:16.268 加载
   events142（elapsedMs=36）；最终显示“已回读确认…”且输入空，host-02 仍 human14、
   14 个 rpcId 各 1、无第二次 prompt。**限制**：Host 暂挂为测试装置；“无新增落盘”
   由 Toggle OFF/清空提示与代码路径支持，未做文件层 instrument；未测保存 OFF 冷启动
   语义（设计为不恢复旧正文）、旧快照、容量、退出再配对、A/B；重挂窗口未再次点按钮/
   Ctrl+Enter。A1、A3、A4 等仍缺；MF-2 仍开放，P2-04/P2-06 仍未接受，默认仍 Web。
   证据见 [`p2-04-mf2-memonly-device-ledger.txt`](../artifacts/native/P2-06/evidence/p2-04-mf2-memonly-device-ledger.txt)。
8. **17:12 超预算草稿的发送预检拒绝（作者自测，仍非独立验收）**：同 `ba2990d` HAP /
   PID 4202，本机保存 ON。先把临时 `x` 保存（footer“1 字 · 已加密保存本机”），再追加
   1000 个 `A`：17:12:00.944 的 UI dump 为 1001 字，footer
   “未保存：超过本机保存上限；当前文字仅本次运行保留（可减少文字或清除）”
   （超过 `COMPOSER_JOURNAL_BUDGET_BYTES=800` 的 UTF-8 JSON 预算）。点 Send 后
   17:12:07.572 显示“发送已阻止：未决发送标记或草稿版本无法安全保存（容量/格式），
   没有发出请求。请缩短草稿或清理草稿后重试。”，1001 字仍原样、Toggle 仍 ON。
   清空前的 DshRemoteNative hilog 为 0 字节（无 prompt）；host-00/01/02 均为
   cursor141 / records142 / human14，14 个 rpcId 各 1，发送前后无变化。随后点“清除”：
   输入为空、显示“已清除本机保存的草稿”、Toggle 仍 ON；Host 仍 human14。
   **限制**：这是 A5 的容量边界实例，**不是 A1 的写入失败注入**（没有让 asset.add
   返回 false）；未覆盖 20 条草稿上限、pending 与普通草稿的淘汰顺序、Asset 配额。
   Send Button 在超预算时仍显示 enabled，阻止发生在 sendComposer 入口而非按钮
   禁用态。A1、A3、A4 等仍缺；MF-2 仍开放，P2-04/P2-06 仍未接受，默认仍 Web。
   证据见 [`p2-04-mf2-budget-device-ledger.txt`](../artifacts/native/P2-06/evidence/p2-04-mf2-budget-device-ledger.txt)。
9. **17:15 A3 改字再改回：旧对账不清新版本草稿（作者自测，仍非独立验收）**：同一
   `ba2990d` HAP / PID 4202，保存 ON；基线 human14。输入 26 字
   `MF2-EDITR-A3-20261220T1715` 并已加密保存。用临时 helper 暂挂 Host 控时序：17:15:09.612
   prompt `6b325705-6df3-4fa1-bb8c-5b9b8a6268b4` 后“正在发送…”，Back → “离开 DSH？” →
   Connect 页（Native 页卸载）；恢复 Host 后 host-01 为 cursor150 / records151 / human15，
   新 rpc 1、15 个 rpcId 全 1。点“继续上次会话”同 PID 重挂，再暂挂 Host 并打开同会话：
   17:15:43.698 的 UI dump（history 17:16:01.162 才到）显示 `unconfirmed`、原 26 字、
   Send `enabled=false`/待确认。**Host 仍暂挂时**真实输入 `X`：17:15:53.791 变为
   `MF2-EDITXR-A3-20261220T1715`，red 提示未变、Send 仍 disabled；再用
   KEYCODE_DEL(2055) 删掉 X，17:15:56.815 恢复为**恰好原 26 字**，仍为 `unconfirmed`、
   Send disabled。恢复 Host 后 17:16:01.162 `history loaded events=151 … elapsedMs=23`；
   17:16:05.054 final UI 显示“已回读确认：消息已受理（未重复发送）。”
   **但 TextArea 仍是那 26 字原样**、Send `enabled=true`、footer“26 字 · 已加密保存本机”、
   Toggle ON；host-02/03 仍 cursor150/records151/human15、15 个 rpcId 各 1，清空后 hilog
   无 prompt。点“清除”后输入为空/“已清除本机保存的草稿”，host-04 仍 human15。
   **限制**：只覆盖 A3 的“改字再改回→旧 rpcId 对账不删新版本草稿”子例，**不覆盖**
   history-first/HTTP-first 竞态、晚到 HTTP 回执、带附件改字等 A3 其余矩阵；Host 暂挂是
   测试装置，版本号本身未从内部 dump；仍非独立验收。A1、A3 其余、A4 与 A5 其余仍缺；
   MF-2 仍开放，P2-04/P2-06 仍未接受，默认仍 Web。证据见
   [`p2-04-mf2-editrev-device-ledger.txt`](../artifacts/native/P2-06/evidence/p2-04-mf2-editrev-device-ledger.txt)。
10. **17:18 A5 普通 A/B 会话切换的草稿隔离（作者自测，仍非独立验收）**：同一
    `ba2990d` HAP / PID 4202、同登录、保存 ON。会话 A=MF2-SAFE-20261220-1606
    （event151 / human15），B=Approval-gated pwsh temp file write
    （session-c6a99749…，event183 / human14）。A 输入 25 字
    `MF2-ISOA-A2-20261220T1723` 并已加密保存；Back→会话列表→B：B 的 TextArea
    为空、footer 为“本机保存已开启 · 草稿将按会话加密保存”，不显示 A 的内容；
    B 输入 25 字 `MF2-ISOB-B2-20261220T1724` 并保存。再 A→B 来回切换：A 只恢复
    A 的 25 字并显示已加密保存；B 只恢复 B 的 25 字（06/08 证据）。
    host-a/b 的 00 baseline、01 after、02 final 均不变（A cursor150/records151/
    human15，B cursor182/records183/human14，全部 rpcId 各 1）；本轮未点 Send。
    在 B 点“清除”后 B 输入为空、“已清除本机保存的草稿”；切回 A 也为空
    （“本机保存已开启 · 草稿将按会话加密保存”），旧 A 文本不复活。
    **限制**：只覆盖保存 ON 下普通草稿在两个会话间切换（A→B→A→B）与清除后
    不复活；**未覆盖** pending/unconfirmed 跨会话、附件草稿、关闭保存的内存
    跨会话、旧快照/并发、20 次切换压力、退出再配对与授权；未清日志/未发请求。
    A1、A3 其余、A4 与 A5 其余仍缺；MF-2 仍开放，P2-04/P2-06 仍未接受，默认仍
    Web。证据见
    [`p2-04-mf2-abswitch-device-ledger.txt`](../artifacts/native/P2-06/evidence/p2-04-mf2-abswitch-device-ledger.txt)。

## 此前 r23 做了什么（历史）

源码提交 `2df79f3`，+205/−10，六文件；完整数字见
[`p2-04-inflight-r23-ledger.txt`](../artifacts/native/P2-06/evidence/p2-04-inflight-r23-ledger.txt)。

1. **上传中移除如实说明结果**：本地取消/移除后提示「Host 可能已保存副本，但不会自动发送；
   移除只清理本地草稿，不等于删除 Host 文件」。此前移除时直接把提示清空，会把本地移除
   误导成服务端删除。
2. **rpcId 对账早于 HTTP 回执时清理草稿**：只要回读到同 `requestId` 的人类 `user/message`，
   无论当时是 `posting`/`accepted`，都会在同一次对账中清掉仍与已发送内容一致的草稿；
   用户后来改过的文字不清理。这堵住“消息已在 Host，文本还在输入框，可换新 requestId 再发一次”的路径。
3. **认证失效后不让其余上传永久卡住**：403 取消所有上传句柄后，把所有仍 `uploading` 的草稿
   转成可重试的 `upload-failed`，保留原字节与原名，重新校验成功后可点“重新上传”。
4. **测试**：新增上述状态/接线回归测试；总数 494 → 497，全通过；HAP 构建成功并安装。

## 已取得的设备证据（lead 自测，不是独立验收）

证据目录和索引见 [`P2-06 README`](../artifacts/native/P2-06/README.md) R56 行。

- r22：50 MiB 普通文件真实显示「上传中…」；在设备端 15:36:06.006 点移除，15:36:06.240 返回，
  Host 仍在 15:36:06.838 写入 `files` + `file-objects`；本地草稿随后不出现。
  这说明本地取消/移除不能等同 Host 删除，迟到的客户端结果被原句柄守卫丢弃。
- r23：同理上传中移除后，新提示在 500 ms 与 1.5 s 后都保持显示；行消失、发送不可点；
  Host 会话仍为 183 条事件（没有发送 prompt），附件库存仍 17 项（r23 复用了 r22 已写入的同哈希对象）。
- 本轮没有独立 red 审计；不把作者自测写成验收通过。

## 下一步（按优先级，沿原计划）

1. **MF-2 仍是开放阻断项，先修独立复核缺陷**：F2、F3（含重挂 R1）、F5 已确认关闭；D2 same-process 跨页回执桥（`bf6f5d1`，547 tests）已确认关闭，但 ledger 仅进程内存（进程死亡后仍丢 accepted 确认）。F2、F3（含重挂 R1）、F5 已确认关闭；D2 same-process 跨页回执桥（`bf6f5d1`，547 tests）已确认关闭，但 ledger 仅进程内存（进程死亡后仍丢 accepted 确认）；D1 disposed 同进程路径由 `1747876` 关闭（550 tests），但真实进程死亡、cleanup 未落盘仍可能 unconfirmed。**已重建最新候选 HAP `964626BD…`（18:20，源 HEAD `1747876`），并在其上完成自动 A3 冒烟（18:21，见上）；下一轮补受影响时序与设备验证，旧 HAP 证据不追认。**已做的 A2 冷启动、同进程页面重挂与
    关闭保存的纯内存路径已有 16:51 / 17:02 / 17:07 作者补证，但仍需补 A1
    写入失败/标记落盘后未发请求退出、A3 乱序/晚到（17:15 只覆盖编辑改回子例）、
    A4 附件与 A5 其余（旧快照、20 条/配额边界、退出再配对，以及 pending/附件/
    关保存的跨会话与更多 A/B 组合；17:18 只覆盖普通草稿切换）的矩阵；17:12
    只覆盖超 journal 预算的单草稿提交拒绝。再用主机人类消息计数而非
    单测总数结案。不得把部分 A2 自测写成 MF-2 通过。
2. **补 P2-04 仍缺的真实时序验证**：带附件明确拒绝 vs 丢回执、已上传附件 + 明确发送
    失败、多附件/切会话/退出时的迟到回调隔离。403 多上传与 rpcId 抢先对账目前只有
    纯逻辑/接线测试，仍需设备定向注入。
3. **明确远程引用归属**：仓库尚无独立远程引用合同；建议不在 P2-04 自定义新协议，按计划归 P3
   （Host 工作目录、`@` 引用），并在计划/验收中正式记录范围。
4. **并行推进不依赖 MF-2 的独立线**：阅读器 OPEN-54 候选已在 `3dbd7cc` 完成（纯解析器、Node 单测+独立复审，未构建 HAP；P2-01/P2-02 仍 `[ ]`），P2-03 测量协议随后；不再让阅读/性能/布局全部排队。只有各里程碑集中验收通过后才考虑冻结 Native RC1、切换默认入口；P3 文件工作台仍在此之后。

不要将本页当作验收勾选依据；未通过前不要切换默认工作台。
