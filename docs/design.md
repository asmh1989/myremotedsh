# DSH Remote · UI/UX 设计规范

> **HarmonyOS 7（API 26）· 手机竖屏 · 第一版（局域网连接与配对）**
> 文档版本：v1.0 · 2026-12-17 · 设计：design / DSH Remote 项目
> 适用：`app/` 的 ArkUI 实现、视觉验收、文案验收、真机/模拟器走查
> 关联：[`protocol.md`](protocol.md)（官方配对协议实测与源码结论）、[`environment.md`](environment.md)（工具链与模拟器）、[`transport-plan.md`](transport-plan.md)（传输路线）
>
> **设计稿只是视觉指导，最终以 ArkUI 实现为准。** 视觉稿中的时间 `10:08`、配对码 `K7M2 9Q4X`、地址 `192.168.3.52:3080`、倒计时 `04:32`、来源 IP、版本号 `1.0.0` 均为占位示例，不得硬编码。

> **2026-12-23 视觉体系更新（Liquid Glass 评审）**：本轮重做了背景、表面材质与圆角层级，右栏去掉重复标题。§4.3 / §4.3.2 中「卡片纯色、不做实时模糊、卡片圆角 16、配对码板 32」等视觉结论已由 [ui-liquid-glass-review.md](ui-liquid-glass-review.md) 及 `core/design/theme.ts` 的 `GLASS` / `RADIUS` 取代；配对流程、文案、安全与无障碍约束仍有效。
> 同日第二轮反馈的后续调整（左抽屉悬浮渐变玻璃、去除重复入口与状态文案、Composer 工具行移至输入框上方）见复查记录 §5。
> 同日第三轮反馈（左抽屉/右侧栏改直角贴边、顶栏同套 teal→iris 渐变玻璃、键盘避让改 RESIZE 修复状态栏叠字）见复查记录 §6。
> 同日第四轮反馈（「处理过程」展开行加入单行内容预览、压缩行距，接近 DSH Web 原生的信息密度）见复查记录 §7。
> 同日第五轮反馈（左栏「视图选项」由底部整宽 sheet 改为贴在「视图」按钮下的 312 vp 锚定分段弹层）见复查记录 §8。

---

## 0. 速览（TL;DR）

| 项目 | 结论 |
|---|---|
| 设计概念 | **「同频 / In Tune」**：双弧信标（两条对向弧 + 中心灯火点）。未连接 = 两弧未合；等待 = 弧线绕配对码缓慢呼吸；获批 = 合环 + 对勾点亮；进入 DSH。 |
| 色彩 | 夜航蓝（ink）做深色配对码板与图标底；**信标青** `#0A7F74`（浅）/ `#5FE0CF`（深）为主色；**灯火暖点** `#FFC46B` 只做「等待 / 获批」焦点与品牌标记中心点。不用通用系统蓝、不做大面积紫色渐变（光场可用低饱和 iris 辅助光）。 |
| 基础尺寸 | 设计基准 390×844 vp；支持 360–430 vp；左右安全边距 20 vp，内容 `maxWidth 480` 居中；状态栏 36 vp（真实值读取系统避让区）；标题栏 56 vp；主按钮 52 vp；卡片圆角 20 vp；主面板 / 弹层 28 vp；配对码板 28 vp。 |
| 触控 | 可点击热区 **≥ 44 vp（硬下限）**，主要控件 **48 vp（推荐）**；官方上架基线为不得小于 40 vp、推荐 48 vp，本设计取更严标准。 |
| 背景 | 静态「液态光场」：底色 + 4 个径向光池（teal / blue / iris / warm）+ 对角 veil + 一条极轻高光带；不做动画。玻璃壳层通过 `backgroundEffect` 采样，只用于固定 chrome、浮层与摘要卡（详见 [ui-liquid-glass-review.md](ui-liquid-glass-review.md)）。 |
| 材质 | 玻璃浮层 = `glass_fill_strong` + `backgroundEffect` + `glass_stroke` 高光边 + `glass_shadow`；内容卡 = `glass_fill` 半透明（不逐卡采样）+ hairline；配对码板 = 深色 ink 渐变。`systemMaterial` 在 API 26 仅限系统支持的区域（Navigation 标题栏 / TabBar / 弹窗等），**不贴在普通卡片上**；普通容器用 `backgroundEffect`（详见 [ui-liquid-glass-review.md](ui-liquid-glass-review.md)）。 |
| 官方流程 | 配对码来自官方 `POST /pairing/request` 响应（8 位大写，4+4 展示）；批准动作**只在 DSH Web「远程连接」页**发生；应用内**无二维码、无「批准/拒绝」按钮、不生成/补全配对码、不伪造 Cookie**。 |
| 文案 | 中文、第二人称、短句、克制。统一用「**批准**」（与官方 Web 中文按钮一致），不用「允许」。禁用「秒连 / 极速 / 绝对安全 / 官方出品 / 官方客户端 / 无缝」。 |
| 第一版不做 | 底部 Tabs、二维码、应用内批准/拒绝、账号体系、发现设备（P1 可选，见 §6.8）、HTTPS、应用内手动浅/深色切换（P1）、应用内更新。 |

**关键视觉稿（先看这三张）**

- 浅色三屏总览：[`key-screens-light.png`](../design/assets/overview/key-screens-light.png)
- 深色三屏总览：[`key-screens-dark.png`](../design/assets/overview/key-screens-dark.png)
- 其余界面（最近连接 / 会话壳层 / 设置 / 已失效）：[`secondary-screens-light.png`](../design/assets/overview/secondary-screens-light.png)

---

## 1. 产品定位与设计原则

### 1.1 第一版范围

DSH Remote 是一个 **HarmonyOS 7 原生客户端**（显示名 **DSH Remote**，中文副标题「远程工作台」，包名 `com.asmh1989.dshremote`）。第一版只解决一条主线：

> **输入运行 DSH 的电脑的局域网 `ip:port` → 向官方 DSH 申请配对 → 在手机上看官方配对码 → 在电脑的 DSH Web「远程连接」页核对并批准 → 手机自动获批 → 用 ArkWeb 进入官方 DSH Web。**

会话页默认是 **ArkWeb 原样加载官方 DSH Web + 原生连接壳/状态/错误覆盖层**，不是重写 DSH 界面。

### 1.2 设计原则

1. **原生优先。** 遵循 HarmonyOS 7 的视觉与交互语汇：字号/字重沿用官方 phone 字阶（§4.5），圆角采用官方 16 / 20 / 32 vp 通用值（§4.4），标题栏 56 vp、状态栏 36 vp（§4.10），原生 `AlertDialog` / `bindSheet` / `Toast` / `Toggle` / `TextInput` 优先；**不仿 iOS，不搬 Android/Material**（不做底部导航栏、FAB、iOS 分段控件、iOS 开关）。
2. **单一焦点。** 每屏只突出一个主角：首页是「地址与申请配对」；等待页是「配对码」；获批页是「合环 + 已获批准」；会话页是「官方 DSH 内容」。
3. **克制与诚实。** 不夸大、不制造虚假安全感、不做假进度、不写“秒连”“绝对安全”。凡是无法确认的事（例如取消结果未知、配对状态未知），文案必须保留不确定性。
4. **光只给状态，不给装饰。** 暖色（`ember`）只用于品牌标记中心点、等待状态小圆点/状态 pill、获批时的对勾圆盘。其余用中性色 + 信标青。**避免满屏渐变、光晕、玻璃卡片堆叠。**
5. **官方流程不可改。** 应用只做“申请 + 展示 + 轮询 + 等待 + 进入”，不重写、不绕过、不代批准。
6. **可失败、可返回、可重试。** 每一个网络/状态分支都有明确下一步；用户永远能回到首页、修改地址或取消申请。

### 1.3 不可变约束（实现与验收红线）

| 编号 | 约束 | 说明 |
|---|---|---|
| C1 | **不显示任何二维码** | 应用内所有页面、帮助、空状态都不出现二维码图形、二维码截图或“扫码”字样；不使用 QR 组件。配对靠“手机上显示官方配对码 + 电脑端核对”。 |
| C2 | **不提供「批准 / 拒绝」** | 应用内没有批准/拒绝按钮、开关、菜单项，也不提供绕过页面的“批准链接”。批准只发生在 DSH Web「远程连接 → 配对申请」。 |
| C3 | **配对码来自官方响应** | 只展示 `POST /pairing/request` 返回的 `code`；应用不生成、不补位、不变换字符集、不做“假占位码”；响应不合法 → 错误态（§6.2）。 |
| C4 | **不伪造登录态** | 获批后的 `dsh-remote-*` Cookie 只来自官方 `Set-Cookie`，由系统 ArkWeb Cookie 管理；不手写 Cookie、不注入 JS、不绕过配对接口、不修改 Host/Origin/Cookie 头。 |
| C5 | **不冒充官方** | 「关于」与隐私页必须写明：DSH Remote 是独立的第三方客户端，与 DeepSeek 官方无隶属或合作关系；不使用 DeepSeek 鲸鱼、华为官方 logo 作为自制图标；不出现“官方出品/官方客户端”。 |
| C6 | **不夸大** | 禁用词见 §7.3。不承诺“秒连”“绝对安全”“零延迟”；不宣称绕过 HTTP 明文风险。 |
| C7 | **地址与 Authority 一致** | 会话只加载与配对 `authority` 完全一致的 origin（`http://<ip>:<port>/`），不用 `localhost` / `127.0.0.1` / 主机名别名替换；否则 Cookie 绑定失败（见 [`protocol.md`](protocol.md) §9.4）。 |

### 1.4 术语表

| 术语 | 含义 | UI 用法 |
|---|---|---|
| DSH / DeepSeek Harness | 电脑端运行的产品与 Web 界面 | 首次出现可写「运行 DSH 的电脑」；正文可简称「DSH」 |
| 远程连接 | DSH Web 设置里的官方功能名（含「访问地址」「配对申请」） | 始终加引号写成「远程连接」 |
| 配对申请 | 手机发起、在电脑端「远程连接」页出现的待审批条目 | 标题/正文统一用「配对申请」 |
| 配对码 | 官方返回的 8 位大写码（`23456789ABCDEFGHJKLMNPQRSTUVWXYZ`，无 0/O/1/I），展示为 `XXXX XXXX` | 只读、只核对，不叫“验证码/密码/二维码” |
| 批准 / 拒绝 | 电脑端 owner 的决策动作（官方中文按钮：**批准** / **拒绝**） | 应用内只描述，不提供动作；**不写「允许」** |
| 获批 | `pairing/status` 返回 `completed` 且已拿到 Cookie | 过渡页文案「已获批准」 |
| 会话 / 工作台 | 获批后通过 ArkWeb 打开的官方 DSH Web | 标题栏显示 host；关于/设置里称「工作台」 |
| 最近连接 | 本机记住的上次地址（不是账号，不含配对码/Cookie 明文展示） | 「最近连接」卡片 |
| 来源 IP | 服务端观察到的手机出口 IP（`sourceIp`，可为 `null`） | 等待页脚注「来源 IP x.x.x.x」；为 `null` 时整项隐藏 |
| 失效 | `expired` 状态；协议中也涵盖“不存在 / secret 不符 / authority 不符” | 统一写「申请已失效」，不要断言“只是过期了” |

---

## 2. 设计概念：同频 / In Tune

### 2.1 一句话

> **两条弧，一次核对，一扇进入 DSH 的门。**

两台设备在同一个局域网里，像两段尚未合拢的弧；手机发起申请、电脑核对批准，弧线合环、灯火点亮，门打开，进入 DSH。配对码是这次“合环”唯一的核对凭据，所以它占据等待页最醒目的深色光窗；而**批准权始终在电脑端**，应用只是安静地等。

### 2.2 品牌标记（双弧信标）

- **图形**：两条对向圆弧（各约 128°，圆头端点）+ 中心一个暖色「灯火点」；两弧缺口位于左下与右上（整体旋转 −28°）。不是字母、不是鲸鱼、不是二维码、不是华为花瓣/圆环。
- **几何比例（以 1024 图标为例）**：中心 `(512,512)`；弧半径 `270`；描边 `64`；缺口总张角 `52°`；中心暖点半径 `56`（约为弧内径的 1/4）；整体外缘 ≈ 302（直径 604，约占画布 59%，四角留白充足，系统遮罩不裁切）。
- **小尺寸版**：`brand-mark-light.svg` / `brand-mark-dark.svg`（240×240，透明底）用于首页品牌栏 28 vp、关于页、启动页。首页 hero 右侧为 92 vp 的「信标徽章」（圆底 + 双弧 + 暖点 + 细轨道）；不用于 <24 vp 场景（换用单色 `ic_logo`）。
- **禁止**：改动弧的开口方向导致像“加载转圈”；旋转/拉伸 logo；给 logo 加投影、外发光以外的描边；把配对码放进圆环做一个“扫码框”；把品牌标记与二维码混用。

### 2.3 状态叙事（同一套几何，三种表情）

| 状态 | 图形 | 光 | 动效 | 对应屏幕 |
|---|---|---|---|---|
| 待连接（首页） | 两弧相对、未合；中心暖点 | 徽章内柔光 | 静止（无循环动画） | 首页 hero |
| 等待批准 | 配对码板中：标签 + 等待 pill（暖点 + 呼吸光晕）；板角有极淡的大弧装饰 | 暖点 `#FFC46B` 呼吸；倒计时进度条 | 暖点 2.8s 呼吸；进度条按秒衰减；**不旋转配对码**、不闪烁 | 等待配对 |
| 已获批准 | 两弧几乎合环（缺口 17°），中心暖点放大为圆盘 + 深色对勾 | 暖点 + teal 光晕；进度条微光 | 0–420ms 合环，暖点缩放 + 对勾描边，约 700–900ms 后进入 | 获批过渡 |
| 登录失效 / 失败 | 系统语义色圆形图标（警告/错误），不使用暖点 | 无循环光 | 静态 | 已失效 / 拒绝 / 错误 |

### 2.4 色彩叙事

- **夜航蓝（ink）**：`#10263F → #091524` 的深色渐变，是“信标光窗”。承载最关键的 8 位配对码，也用于应用图标底、启动页底。它让配对码在浅色和深色主题下都保持最高对比与仪式感。
- **信标青（brand）**：主操作与“已连接/正向”状态的唯一彩色。不是 HarmonyOS 系统高亮蓝 `#0A59F7`，也不是紫色渐变；它是本项目自己的品牌色。
- **灯火暖点（ember）**：只做“等待批准 / 已获批准”的暖色焦点，以及品牌标记中心。**不用于主按钮、链接、普通图标**，避免与警告色混淆；警告有自己的语义色（§4.1）。
- **中性色**：以官方「雪域灰 / 宇宙蓝」的冷灰蓝方向为底，新增 `#F2F4F7` 浅底与 `#080C11` 深底；所有正文对比度 ≥ 4.5:1（§4.1 实测）。

### 2.5 与 HarmonyOS 7 设计语言的关系

HarmonyOS 7 的公开设计关键词是「空间美学、沉浸光感、光随指动、光线勾勒、非线性形变」；ArkUI API 26 新增了系统材质（`systemMaterial`）与五档材质（`ULTRA_THIN → ULTRA_THICK`），并**把普通组件上的沉浸光感限制在 Navigation 标题栏 / 底部 TabBar 等区域**（详见 §4.3 与参考资料）。

本项目的取法：**借“光”的克制表达，不借“玻璃”的堆叠。**

- 借：光池/呼吸/暖点/合环等“光随状态变化”的叙事；原生 Dialog/Toast/半模态的默认材质；圆角/字阶/间距/标题栏的系统规范。
- 不借：满屏毛玻璃卡片、3D 空间卡片、动效堆叠、把 `systemMaterial` 硬贴在普通卡片上（API 26 Release 不生效，且耗 GPU）。
- 结论：**静态光场 + 纯色卡片 + 一块深色光窗 + 一个暖点**，已经足够有辨识度，也更省电、更可读。

---

## 3. 信息架构与页面流

### 3.1 信息架构

```
DSH Remote（单栈，无底部 Tabs）
├─ 连接首页 ConnectView
│  ├─ [首次使用] 开始之前 · 三步卡 ──────────► 帮助半模态 HelpSheet
│  ├─ [已连接过] 最近连接卡 ─────────────────► 继续上次会话 / 重新申请
│  ├─ 电脑地址输入 + 申请配对
│  ├─ 如何查看？ / 详细说明 ─────────────────► 帮助半模态 HelpSheet
│  ├─ 隐私与安全 ───────────────────────────► 隐私与安全页（半模态或子页）
│  └─ 右上角 设置（48×48）──────────────────► 设置半模态 / 子页 SettingsSheet
│       ├─ 外观（跟随系统；浅/深为 P1）
│       ├─ 自动恢复会话（Toggle）
│       ├─ 清除最近连接
│       ├─ 配对与数据说明（隐私与安全）──────► 隐私页
│       ├─ 关于 DSH Remote ────────────────► 关于（可展开/子页）
│       └─ 退出此设备的登录（清本机 Cookie）
├─ 等待配对 PairingView（申请提交成功后进入；返回 = 取消流程）
│  └─ 找不到申请？查看步骤 ─────────────────► 帮助半模态
├─ 获批过渡 ApprovedView（短暂，自动进入；忽略返回）
└─ 会话 WorkspaceView（ArkWeb 原样加载官方 DSH Web）
   ├─ 顶部原生壳：返回 / host / 更多
   ├─ 主文档加载中 / 加载失败 / 401 需重新配对 / 离线横幅
   └─ 返回确认「离开 DSH？」、更多菜单「重新加载 / 退出此设备的登录」
```

> **实现方式说明**：推荐 `Navigation` + `NavDestination` 单栈；当前主线采用单页 `stage` 切换 + `bindSheet`（帮助/设置）同样可接受。**验收以状态完整、视觉 token、文案与可达性为准，不强制路由实现形态。** 若用子页，标题栏 56 vp（返回 44 圆钮 + 居中 16 Medium 标题 + 可选右侧帮助）；若用 Sheet，使用 `bindSheet` 半模态（默认圆角 32 vp、系统材质），顶部有拖拽条，标题 20 Bold，内容内边距 20 vp，底部避开安全区。

### 3.2 全局状态机

**A. 首页 / 地址校验 → 申请**

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> valid: 输入合法地址
    idle --> invalid: 空 / 格式 / 端口 / 回环 / 0.0.0.0 / 非 http / 路径
    valid --> invalid: 编辑后不合法
    invalid --> valid: 修正
    valid --> requesting: 点「申请配对」/ 键盘 Go
    requesting --> waiting: 200 → ticket 合法
    requesting --> reqError: 4xx / 5xx / 超时 / 网络失败 / 非法响应
    reqError --> requesting: 重试（同一 id+secret 幂等）
    waiting --> [*]
```

**B. 等待配对（`PairingView`）**

```mermaid
stateDiagram-v2
    [*] --> pending: 携带 ticket 进入
    pending --> recovering: status 失败（网络/5xx/429 slow-down 超预算）
    recovering --> pending: 重试成功
    pending --> approved: completed（Set-Cookie 收到）
    pending --> denied: denied
    pending --> expired: expired（先 HEAD / 若 200 → approved）
    pending --> cancelled: cancelled
    pending --> cancelling: 返回 / 取消申请 / 重新申请
    cancelling --> cancelled: cancel → cancelled
    cancelling --> approved: cancel → completed（已批准，按获批进入）
    cancelling --> denied: cancel → denied
    cancelling --> cancelUnknown: cancel 失败/超时
    cancelUnknown --> cancelling: 重试取消
    cancelUnknown --> [*]: 仍然返回（提示可能仍有效至 TTL）
    pending --> reRequesting: 确认「重新申请」（先取消旧申请）
    denied --> reRequesting
    expired --> reRequesting
    cancelled --> reRequesting
    reRequesting --> pending: 新 ticket（新码）
    reRequesting --> reError: 取消/申请失败（保留错误，可重试或返回）
    approved --> [*]: 约 700–900ms → 会话
```
> 注：`recovering` 期间**保留配对码与倒计时**，只在状态 pill / 小字提示「连接不稳定，正在重试…」；连续失败到预算耗尽才切「无法确认配对状态」。`slow-down`（HTTP 429）与 `unavailable`（503）属于可重试，不向用户展示协议词。

**C. 会话（`WorkspaceView`，ArkWeb）**

```
loading（正在打开官方 DSH Web…）──► ready（原样显示）
   │ 主文档失败 / 超时                         │ 系统网络断开
   ▼                                            ▼
loadError（原生覆盖层：页面没有载入成功）     offlineBanner（非阻断）
   ├─ 重新加载 → loading                        └─ 恢复 → 收起（由官方 Web 自行重连；不主动重载）
   └─ 返回连接页
ready ── 401（Cookie 无效/过期/换 authority）──► authLost（需要重新配对 → 回首页并预填地址）
ready ── 返回 / 退出此设备的登录 ──────────────► leaveConfirm / logoutConfirm
```

### 3.3 首次使用引导与帮助

- **首次启动**：首页在接线卡下方显示「**开始之前**」卡（`3 步完成` 也可以作为其小标）：① 在电脑上打开 DSH 的「远程连接」；② 让电脑与手机连接同一个 Wi-Fi；③ 输入电脑的局域网地址，申请配对。右上「详细说明」或底部「如何查看？」打开帮助半模态。
- **成功连接后**：「开始之前」自动折叠为「**最近连接**」卡；引导仍可在「如何查看？」/帮助中找到。不显示“已读/不再提示”的开关与弹窗墙。
- **帮助半模态（HelpSheet）** 内容（四步 + 排障）：
  1. **在电脑启动 DSH Web**：在电脑浏览器打开 DSH Web → 设置 → 远程连接，确认访问地址为局域网 IP:端口（不是 `0.0.0.0`）。
  2. **在手机发起申请**：手机连接同一 Wi-Fi，在 DSH Remote 输入该 IP:端口，点击「申请配对」。
  3. **在电脑核对并批准**：在「远程连接 → 配对申请」中找到本次请求，逐位核对 8 位配对码后点击「**批准**」。
  4. **自动进入工作台**：手机获批后自动进入 DSH。若提示已失效，请回连接页重新申请。
  - 橙色提示的排障说明：**如果电脑端显示「当前地址无法用于跨设备登录」，请用电脑的局域网 IP 重新启动 DSH Web 后再试。** 使用电脑的局域网 IP 作为 `--host`，而不是 `0.0.0.0` 或 `127.0.0.1`。
  - 命令示例（帮助里作为代码块/可复制文本，等宽字体）：`dsh web --host 192.168.1.8 --port 3080 --no-open`（以实际版本为准；示例地址不参与连接）。
  - 安全提示：第一版仅用于可信局域网；连接使用 **HTTP 明文**（见 §6.7 隐私与安全）。
  - 操作按钮：「我知道了」（主按钮或文字按钮，关闭 sheet）。帮助内**不出现**扫码/二维码/“允许”。

### 3.4 返回 / 取消 / 重连 / 退出规则

| 位置 | 返回手势 / 返回键 | 顶部返回 | 说明 |
|---|---|---|---|
| 首页 | 交给系统（退出应用/回桌面） | 无 | 不拦截 |
| 等待配对（pending） | 触发「取消本次配对？」确认 | 同左 | 确认后 `POST /pairing/cancel`；成功 → 首页 + Toast「已取消配对申请」；`completed` → 按获批进入；`denied` → 显示已拒绝；失败 → 不确定态（见 §6.2） |
| 等待配对（approved 过渡） | **忽略** | 无（过渡页不显示返回） | 最长约 1s，避免误触打断 |
| 等待配对（denied / expired / cancelled 终态） | 直接回首页（地址保留在输入框） | 同左 | 可「重新申请」或「返回首页」 |
| 会话 | 弹「离开 DSH？」确认 | 同左 | 继续使用 / 返回首页；**本机登录态保留**，可用最近连接再次进入 |
| 设置 / 帮助 / 关于 / 隐私 | 关闭 sheet / 回上一级 | 关闭 | 不改变会话状态 |
| 退出此设备的登录 | — | — | 二次确认（见 §6.5），清本机 Cookie 并回首页；**不撤销电脑端记录**，文案必须说明 |

**重连语义**

- 等待页的「**重新申请配对码**」只在明确需要时使用（过期 / 被拒绝 / 已取消 / 用户主动确认）。它**不是**“重试轮询”。临时网络失败应自动重试同一申请（同一 `id + secret`），保留同一个配对码——**不要重新申请新码**。
- 首页最近连接：本机登录态仍有效 → 直接进入工作台（「继续上次会话」）；否则回到配对流程（`申请配对` → 等待页新码）。若 Cookie 失效（会话页 401）→ 回首页预填 host，并提示「上次登录已失效，请重新申请配对」。
- 会话中网络恢复：**不主动重载页面**，让官方 DSH Web 自行重连；仅在系统断网时显示非阻断横幅；用户可在「更多」里手动「重新加载」。
- 「自动恢复会话」开启（默认）：冷启动且存在上次已配对 host、Cookie 仍有效 → 自动进入工作台；失败/401 → 回首页，不弹错误弹窗轰炸。

### 3.5 与协议对齐的关键时序（UI 视角）

以 [`protocol.md`](protocol.md) 为准，UI 只依赖以下事实：

| 事实 | 数值 / 行为 | UI 处理 |
|---|---|---|
| `POST /pairing/request` | 200 → `{id, code, authority, sourceIp, expiresInMs, pollIntervalMs, secret}`；`id`/`secret` 由申请端生成并随 body 发送 | `code` 原样展示（4+4）；`secret`/`id` 永不显示、不写日志；`authority` 必须与请求 origin 一致，否则视为非法响应 |
| 配对码 | 8 位大写，字符集 `23456789ABCDEFGHJKLMNPQRSTUVWXYZ`，显示 `XXXX XXXX` | `code.slice(0,4) + ' ' + code.slice(4)`；不本地生成/补全 |
| 默认 TTL | `expiresInMs` 默认 300000 ms（5 分钟），动态递减 | 本地单调时钟 `deadline = receivedAt + expiresInMs`；`ceil(remaining/1000)` → `mm:ss`；到 0 立即查一次状态 |
| 轮询 | `pollIntervalMs` 默认 2000 ms（可变） | 严格按响应值轮询；文案不写“每 2 秒”；`429 slow-down` 静默退避 |
| 重试 | 网络/超时/429/5xx：最多 3 次额外重试，延迟 `min(10000, pollIntervalMs × 2^failures)`（2s / 4s / 8s 默认） | 保留同一 `id+secret`；UI 先显示 recovering，预算耗尽显示「无法确认配对状态」 |
| 状态 | `pending` / `denied` / `cancelled` / `expired` / `completed` / `slow-down`(HTTP 429) / `unavailable`(HTTP 503) | 见 §6.2 状态表；`slow-down`/`unavailable` 不直接展示给用户 |
| `expired` | 也涵盖不存在 / secret 错 / authority 不符；收到后官方页面会先 `HEAD /` 确认是否其实已登录 | 收到 `expired` 先静默 `HEAD /`：200 → 直接进入会话；否则显示「申请已失效」 |
| `completed` | Cookie 只在 `Set-Cookie`，`body` 只有 `{"status":"completed"}`；`HttpOnly; SameSite=Strict; Path=/; Max-Age≈30 天` | 用系统 ArkWeb Cookie 管理保存；不显示 Cookie；不通过 JS 读取 |
| `cancel` | 幂等；`denied` → denied；`completed` → completed 并重发 Cookie（不撤回已授会话） | 取消流程必须处理返回 `completed`：按获批进入，不能提示“已取消” |
| 限流 | 创建 1 秒 1 次、池上限 32；超限 429 `{"status":"busy"}` | 防重复点击；收到 busy 显示「操作太频繁了，请稍后再试」，不自动连点 |
| 错误 | 400 invalid / 403（Host、Origin、Fetch Metadata）/ 429 / 503 / 401 | 首页与等待页按 §6.1 / §6.2 错误表映射；**403 的排障必须包含电脑端橙色提示的指引** |

---

## 4. 视觉系统（Design Tokens）

> 所有 token 以 **浅色 `resources/base`** 与 **深色 `resources/dark`** 两份资源实现；组件里只引用语义 token，禁止散落 HEX。下面列出的 HEX 即唯一真源；实现时在 `color.json` 中同名落盘。
> 对比度由 `design/assets/tools/check-contrast.mjs` 按 WCAG 2.x 相对亮度公式计算（结果列于 §4.1.3）。

### 4.1 色彩

#### 4.1.1 浅色（Light）

| Token | HEX | 用途 | 备注 |
|---|---|---|---|
| `bg.canvas` | `#F2F4F7` | 页面底（雪域灰） | 与 mesh 叠加 |
| `bg.card` | `#FFFFFF` | 卡片、输入卡片、sheet 内容 | **纯色**，不做玻璃 |
| `bg.subtle` | `#F5F7FA` | 输入框底、浅填充、分区 | 白卡内可用 |
| `bg.scrim` | `rgba(8,16,24,0.38)` | 自定义确认层遮罩 | 原生 Dialog 用默认 |
| `border.hairline` | `#E9EEF3` | 白卡描边 | 1 vp |
| `border.default` | `#E2E8EE` | 通用分隔、输入默认边 | 1 vp |
| `divider` | `#EDF0F4` | 列表内分隔线（左缩进 24） | 1 vp |
| `text.primary` | `#16212C` | 标题、正文、主按钮外的文字 | 不用纯黑 |
| `text.secondary` | `#55616F` | 说明、副标题 | 6.31 / 5.73 |
| `text.tertiary` | `#5F6B79` | 脚注、示例、占位辅助 | 5.43 / 4.93；**不再浅** |
| `text.disabled` | `#9AA5B1` | 禁用按钮文字、不可用说明 | 禁用控件不承载关键信息 |
| `brand.primary` | `#0A7F74` | 主按钮底、进度条起点、开关 On、焦点环 | 白字对比 4.88 |
| `brand.pressed` | `#086B62` | 主按钮按压态 | 也可叠加 6% 黑 |
| `brand.text` | `#08766C` | 文字链接、小图标强调、eyebrow | 白卡 5.50 / 画布 4.99 |
| `brand.tint` | `#E4F5F2` | 轻量按钮底（重新连接）、徽标底 | |
| `brand.onTint` | `#075E57` | tint 上的文字/数字 | 6.78 |
| `on.brand` | `#FFFFFF` | 主按钮文字与箭头 | 4.88 |
| `status.warning` | `#8A5300` | 警告文字/图标 | on `#FFF4DE` 5.80 |
| `status.warningBg` | `#FFF4DE` | 警告底（已失效图标圆底、提示条） | |
| `status.warningBorder` | `#F1D6A4` | 警告描边 | |
| `status.error` | `#B3261E` | 错误文字/图标、危险操作 | on `#FCEDEB` 5.74 |
| `status.errorBg` | `#FCEDEB` | 错误提示底 | |
| `status.errorBorder` | `#F1C9C5` | 错误描边 | |
| `ink.top` / `ink.bottom` | `#10263F` → `#091524` | 配对码板渐变（上→下） | 垂直略偏 15° |
| `ink.line` | `rgba(190,225,255,0.14)` | 码板 1 vp 内描边 | |
| `on.ink` | `#F2FAFF` | 码板上的主文字（配对码） | 14.5–17.4 |
| `on.inkMuted` | `#A8BDD2` | 码板上的标签、说明 | 7.9–9.5 |
| `accent.aurora` | `#7FF0DF` | 码板装饰弧、获批环 | 仅装饰/图形 |
| `accent.ember` | `#FFC46B` | 等待圆点、状态 pill、品牌中心点、获批圆盘 | 9.7–11.7 on ink |
| `statusBar.icon` | `#16212C` | 状态栏图标（系统自动，仅设计稿示范） | 应用不绘制系统状态栏 |
| `homeBar` | `rgba(22,33,44,0.32)` | 设计稿手势条（系统绘制） | 应用不绘制 |

#### 4.1.2 深色（Dark）

| Token | HEX | 用途 | 备注 |
|---|---|---|---|
| `bg.canvas` | `#080C11` | 页面底 | 不用纯黑 `#000`，保留层次 |
| `bg.card` | `#131A22` | 卡片 | |
| `bg.subtle` | `#1B242E` | 输入框底、浅填充 | |
| `border.hairline` | `#2A3541` | 深色卡描边 | |
| `border.default` | `#28323D` | 通用描边 | |
| `divider` | `#202933` | 列表分隔 | |
| `text.primary` | `#F2F5F8` | 标题、正文 | 16.0 on card |
| `text.secondary` | `#B0BCC8` | 说明 | 9.07 on card |
| `text.tertiary` | `#8E9AA8` | 脚注 | 6.12 on card |
| `text.disabled` | `#5B6672` | 禁用 | |
| `brand.primary` | `#5FE0CF` | 主按钮底、进度条、开关、焦点环 | 配 `on.brand #003A35`，7.88 |
| `brand.pressed` | `#7BEBDD` | 按压 | |
| `brand.text` | `#7BEBDD` | 链接、强调小字 | on card 12.32 / canvas 13.79 |
| `brand.tint` | `#0E2B29` | tint 底 | |
| `brand.onTint` | `#8FF3E6` | tint 上文字 | 9.3 |
| `on.brand` | `#003A35` | 主按钮文字/箭头 | 7.88 |
| `status.warning` | `#FFD08A` | 警告文字/图标 | on `#2E2412` 10.6 |
| `status.warningBg` | `#2E2412` | 警告底 | |
| `status.warningBorder` | `#57421E` | 警告描边 | |
| `status.error` | `#FF938A` | 错误/危险 | on `#331A18` 7.5 |
| `status.errorBg` | `#331A18` | 错误底 | |
| `status.errorBorder` | `#5D302C` | 错误描边 | |
| `ink.top` / `ink.bottom` | `#122A43` → `#091524` | 码板渐变（比页面略亮） | 加 `rgba(190,235,255,0.16)` 1 vp 描边 + 柔 teal 外发光（`#1C6B64` 30%，blur 16）区分页面 |
| `on.ink` / `on.inkMuted` | `#F2FAFF` / `#A8BDD2` | 同浅色 | |
| `accent.aurora` / `accent.ember` | `#7FF0DF` / `#FFC46B` | 同浅色 | |

> **深色规则**：不靠投影区分层级（深色下几乎不可见），用「底 `#080C11` → 卡 `#131A22` → 输入 `#1B242E`」三级明度 + 1 vp 描边；主按钮浅青底配深墨字；`brand.text` 在深色用更亮的 `#7BEBDD`。图片/品牌标记用深色版本（`brand-mark-dark.svg`），`ic_*` 用 `icons/dark`（或单套 + `fillColor`）。

#### 4.1.3 对比度实测（WCAG 2.x）

| 组合 | 对比度 | 判定 |
|---|---:|---|
| 浅：`text.primary #16212C` on `#FFFFFF` / `#F2F4F7` | 16.3 / 14.8 | AA / AAA |
| 浅：`text.secondary #55616F` on `#FFFFFF` / `#F2F4F7` | 6.31 / 5.73 | AA |
| 浅：`text.tertiary #5F6B79` on `#FFFFFF` / `#F2F4F7` / `#F5F7FA` / `#E4F5F2` | 5.43 / 4.93 / 5.06 / 4.82 | AA |
| 浅：`#FFFFFF` on `brand #0A7F74` | 4.88 | AA |
| 浅：`brand.text #08766C` on `#FFFFFF` / `#F2F4F7` / `#F5F7FA` / `#E4F5F2` | 5.50 / 4.99 / 5.12 / 4.88 | AA |
| 浅：`brand.onTint #075E57` on `#E4F5F2` | 6.78 | AA |
| 浅：`#8A5300` on `#FFF4DE`；`#B3261E` on `#FCEDEB` | 5.80；5.74 | AA |
| 深：`#F2F5F8` on `#131A22` / `#080C11` | 16.0 / 17.9 | AAA |
| 深：`#B0BCC8` on `#131A22` / `#080C11` | 9.07 / 10.15 | AAA |
| 深：`#8E9AA8` on `#131A22` / `#080C11` | 6.12 / 6.85 | AA |
| 深：`#003A35` on `brand #5FE0CF` | 7.88 | AAA |
| 深：`#7BEBDD` on `#131A22` / `#080C11` / `#0E2B29` | 12.32 / 13.79 / 10.58 | AAA |
| 深：`#FFD08A` on `#2E2412`；`#FF938A` on `#331A18` | 10.6；7.5 | AAA/AA |
| 码板：`#F2FAFF` on `#10263F` / `#091524`；`#A8BDD2` on `#10263F` / `#091524` | 14.51 / 17.38；7.93 / 9.50 | AA–AAA |
| 码板：`#FFC46B` on `#10263F` / `#091524`；`#7FF0DF` on `#091524` | 9.74 / 11.67；13.49 | AAA |

**要求**：所有正文/说明/链接/状态文字 ≥ 4.5:1；大号标题（≥24 Bold）≥ 3:1；**颜色不是唯一信息载体**（状态 pill 有文字、错误有图标 + 文字、进度条有数字倒计时、连接状态有文字）。浅色 mesh 最亮处会比 `#F2F4F7` 略亮，实现后请在模拟器/真机取样复核 `text.tertiary` 与 `brand.text` 的对比度；若不足 4.5，优先降低该处光池透明度（不要加深到低于当前 token）。禁用态文字不承载必需信息。

### 4.2 背景：「晨雾光场」Mesh

静态、无动画、无实时模糊，2–3 个大椭圆径向光池叠在画布色上，形成“清晨室内光从右上打进来”的柔和感。SVG 源：`design/assets/backgrounds/bg-mesh-{light,dark}.svg`；3× PNG：`bg-mesh-{light,dark}.png`（1170×2532，可作为图片背景兜底）。

**浅色（390×844 基准）**

| 图层 | 中心 / 半径 | 颜色 → 透明 | 备注 |
|---|---|---|---|
| 底 | 全画布 | `#F2F4F7` | |
| 光池 A（teal，主光） | (404, −16) / rx 340, ry 318 | `#6EDFD2` alpha 0.44 → 0.18 (55%) → 0 | 右上角，紧贴状态栏与品牌栏；注意内容对比度 |
| 光池 B（blue，冷补光） | (−6, 430) / rx 286, ry 336 | `#96B8FF` alpha 0.26 → 0 | 左侧中部 |
| 光池 C（warm，地面反光） | (300, 866) / rx 328, ry 236 | `#FFD7A0` alpha 0.16 → 0 | 底部，极淡暖色 |

**深色**

| 图层 | 中心 / 半径 | 颜色 → 透明 |
|---|---|---|
| 底 | 全画布 | `#080C11` |
| 光池 A | (404, −16) / rx 340, ry 318 | `#1BD4BE` alpha 0.28 → 0.10 (55%) → 0 |
| 光池 B | (−6, 430) / rx 286, ry 336 | `#355DFF` alpha 0.20 → 0 |
| 光池 C | (300, 866) / rx 328, ry 236 | `#FFB35C` alpha 0.08 → 0 |

**ArkUI 实现（二选一）**

1. **推荐（零 GPU 模糊、可复用）**：`Stack` 最底层放 `Image($r('app.media.bg_mesh_light'))`（深色同名放 `resources/dark/media`）`.width('100%').height('100%').objectFit(ImageFit.Cover).expandSafeArea([SafeAreaType.SYSTEM], [SafeAreaEdge.TOP, SafeAreaEdge.BOTTOM])`，上层内容正常避让安全区。PNG 体积约 0.6–0.7 MB（3×）；若在意包体可降为 2× 或改用方案 2。
2. **原生渐变**：`Stack` 底 `backgroundColor(bg.canvas)` + 2–3 个 `Column().width('100%').height('100%').radialGradient({ center: ['104%', '-2%'], radius: 380, colors: [[ 'rgba(110,223,210,0.44)', 0 ], ['rgba(110,223,210,0)', 1]] })`（或 Canvas 绘制）。API 26 设备可接受；需在模拟器确认 `radialGradient` 的位置/半径单位（vp）。**不要**给背景加 `backdropBlur` 或动画；静态即可。
3. 内容层：`Scroll` / `Column` 均透明；**不要**在整页上覆盖一层半透明白（会洗掉对比度）。

**性能**：背景单层图片或静态渐变，不随滚动重绘；无实时模糊。禁止用 `backdropBlur` 做卡片。若使用 `systemMaterial`（可选，见 §4.3），让它自己管理材质。

### 4.3 表面、材质与「沉浸光感」的克制用法

#### 4.3.1 表面层级

| 层级 | 浅色 | 深色 | 圆角 | 描边/阴影 |
|---|---|---|---|---|
| 画布 | `#F2F4F7` + mesh | `#080C11` + mesh | — | — |
| 内容卡（接线卡、开始之前、最近连接、设置分组、状态摘要） | `#FFFFFF` | `#131A22` | 16 vp | 1 vp `#E9EEF3` / `#2A3541`；`shadow: 0 10 28 rgba(21,48,74,0.10)` + `0 1 3 rgba(21,48,74,0.05)`（深色 `0 10 28 rgba(0,0,0,0.42)`） |
| 输入框 | `#F5F7FA` | `#1B242E` | 16 vp | 默认 1 vp `border.default`；聚焦 1.5 vp `brand` + 4 vp 外环 `brand` 14–24% alpha |
| 主按钮 | 渐变 `#0E8D81 → #0B7F74 → #097268`（上→下） | 渐变 `#86EFE1 → #5FE0CF → #48D2C1` | 胶囊（h/2） | 1.2 vp 顶部高光（白 20%/45%）+ 投影 `0 8 20 brand 26%`（深色黑 45%）；按压：深一档 + scale 0.98 |
| 次按钮（描边胶囊） | 白 55% 底 + `#CFD9E1` 1.2 vp | 白 3.5% 底 + 白 17% 1.2 vp | 胶囊 | 48 vp 高 |
| 配对码板 | 见下 | 见下 | 32 vp | 1.2 vp 内描边 + 重投影（见下） |
| 顶部圆钮（返回/帮助/设置/更多） | 白 66% 底 + 白 90% 1 vp 描边 | `#1A2634` 72% 底 + 青白 16% 1 vp 描边 | 圆 44 vp（热区 48） | 无投影或极轻 |
| 底部胶囊（手势条） | 系统绘制 | 系统绘制 | — | 应用不绘制 |

**配对码板（Brand plate）**

- 尺寸 342×224 vp（390 宽基准），圆角 32 vp；在 360 宽时宽度 = 屏宽 − 48、高度 224 不变；≥400 宽时宽度 ≤ 366（左右 24）；内容自适应。
- 填充：垂直（略 15°）渐变 `ink.top → ink.bottom`；叠两处径向光池：左上 `#49DDCB` 26% → 0（rx 210/ry 170）、右下 `#FFB85C` 14% → 0；再叠 2 条超低透明度（10% / 7%）的大弧装饰（clip 在圆角内），只是让深色板有“光窗”的空间感，**不可抢配对码**。
- 内描边 1.2 vp `rgba(190,225,255,0.14)`；外投影 `0 18 40 rgba(5,16,28,0.36)`（深色模式：额外柔 teal 外发光 `#1C6B64` 30% blur 16，让板与背景分离；不要用大白色模糊）。
- 内容：`配对码` 标签（12.5 Medium、`on.inkMuted`、字距 2）＋右上 `等待批准` 状态 pill（暖点 + 文字，底 `rgba(255,196,107,0.12)`、边 `rgba(255,196,107,0.30)`、高 28、圆角 14）；配对码 44 Bold、`#F4FBFF`、字距 5、4+4 分两组各居一半；说明 12.5 `on.inkMuted`；分隔线 `rgba(190,225,255,0.12)`；底行左「有效期还剩 04:32」，右「来源 IP …」；底边 3 vp 进度条（轨道白 12%，填充 `#3ED6C4 → #9BF6EA`，圆角 1.5）。
- **禁止**：在码板上放二维码、把码板做成玻璃、在码板上再放“批准/拒绝”。码板上不放应用 logo。

#### 4.3.2 沉浸光感（HarmonyOS 7 / API 26）— 用在哪里、不用在哪里

官方事实（据华为开发者文档与 7.0 Release 约束整理，见 §13）：

- API 26 起支持 `systemMaterial` 通用属性（`uiMaterial.ImmersiveMaterial` + `ImmersiveStyle`：`ULTRA_THIN / THIN / REGULAR / THICK / ULTRA_THICK`），应用级开关在 entry `module.json5` 的 `metadata`：`{ "name": "ohos.arkui.UIMaterial.state", "value": "enable" | "default" | "disable" }`（不配 = `default`）。
- 生效范围（7.0 Release）：**弹窗类组件/接口**（AlertDialog、ActionSheet、CustomDialog、PromptAction 弹窗、Popup/Tips/菜单/半模态转场等）与 **Slider / Toggle / Select** 可在页面内全部区域生效；**其他组件仅在 Navigation / NavDestination 标题栏，或横向 Tabs 的底部 TabBar** 生效。**在普通 Column/Row/卡片上写 `systemMaterial` 不生效**。
- 低算力设备上 `style` 与 `colorInvert` 不生效，材质降级为背景色 + 边框 + 阴影；材质随系统深浅色自动切换；**默认开启的 Dialog / Toast 在 DEFAULT 下已带材质**。
- 开启后 GPU 开销明显；`enable` 会改变 Toggle / Select / Chip 等默认外观（材质优先级高于组件自己的背景/模糊/阴影）。

**本项目的决策（v1）**

1. **保持默认 `default`（不写 `ohos.arkui.UIMaterial.state` 或显式写 `default`）**：原生 `AlertDialog`、`Toast`、`bindSheet` 已经有系统材质，视觉与系统一致；不改 Toggle 等控件默认观感，避免引入 GPU 与回归成本。
2. **顶部栏**：若采用 `Navigation` / `NavDestination` 的标题栏承载顶栏，可给标题栏容器加 `.systemMaterial(new uiMaterial.ImmersiveMaterial({ style: uiMaterial.ImmersiveStyle.THIN }))`（仅标题区域内生效，**不要同时叠自绘背景/模糊**，并保留低算力降级背景色）。**若主线为单页自绘顶栏（当前实现）**：不要尝试 `systemMaterial`（不会生效）；按视觉稿使用“透明顶栏 + 半透明白/深圆钮”，无需 blur。**不要为了用上材质去重写导航结构。**
3. **卡片不贴材质**：所有内容卡一律纯色 + 描边 + 轻投影。若被问到“为什么不用液态玻璃”，回答：API 26 Release 范围不支持普通卡片，且功耗/对比度不稳；我们的设计概念也不需要。
4. **禁止**：给页面/卡片套 `backdropBlur` 假装玻璃；在 `systemMaterial` 之外叠加自定义 `backgroundColor`/阴影（会被材质接管或冲突）；把所有组件设 `enable` 后不做视觉回归；带动画的大面积 blur。

**可选的组件级片段（仅当使用 Navigation 标题栏时）**

```ts
import { uiMaterial } from '@kit.ArkUI';

@Builder NavTitle() {
  Row() { /* back / title / action */ }
    .height(56)
    .width('100%')
    // 仅 Navigation/NavDestination 标题栏内生效；低算力设备自动退化为背景色+描边+阴影
    .systemMaterial(new uiMaterial.ImmersiveMaterial({
      style: uiMaterial.ImmersiveStyle.THIN,
      colorInvert: false,
    }))
    .backgroundColor($r('app.color.bg_canvas_glass_fallback'))
}
// Navigation(){...}.title(this.NavTitle).titleMode(NavigationTitleMode.Mini)
```

### 4.4 圆角 / 间距 / 尺寸

**圆角（对齐官方通用值）**

| Token | 值 | 用途 |
|---|---:|---|
| `radius.s` | 8 vp | 小标签、进度条端部（若不用胶囊）、小徽标 |
| `radius.m` | 16 vp | 所有内容卡、输入框、内嵌小卡、状态卡 |
| `radius.l` | 20 vp | 菜单项、可选的大按钮 |
| `radius.xl` | 32 vp | 配对码板、半模态 sheet、对话框（对齐官方「半模态/弹出框 32vp」） |
| `radius.full` | 999 / h÷2 | 主按钮、次按钮、chips、状态 pill、圆钮 |

> 官方通用值为 16（通用）/ 20（大，按钮与菜单）/ 32（超大，半模态与弹框）；本规范与其一致。**同层统一、层级正相关**：卡 16，浮层/码板 32。系统 Dialog / bindSheet 默认即 32，不要覆写成小圆角。

**间距（4 的倍数为主）**

| Token | 值 | 用途 |
|---|---:|---|
| `space.1` | 4 vp | 图标与文字最小间隙、内侧微调 |
| `space.2` | 8 vp | 紧邻元素、分组内小间距 |
| `space.3` | 12 vp | 相关控件之间、卡片内段落 |
| `space.4` | 16 vp | 卡片内边距基础、列表项垂直节奏 |
| `space.5` | 20 vp | 页面左右 gutter、卡片内边距（大卡） |
| `space.6` | 24 vp | 模块之间、区块标题上间距 |
| `space.7` | 32 vp | 大区块之间、顶部 hero 与上一区块 |
| `space.8` | 40/48 vp | 页面级留白、底部动作与正文之间 |

**布局网格（360–430 vp 手机竖屏）**

- 设计基准：**390×844 vp**；所有视觉稿按此绘制。
- 页面左右安全边距：**20 vp**（360–430 均 20；内容宽 320–390）；大屏（>430）内容 `constraintSize({ maxWidth: 480 })` 居中，避免拉宽变形（第一版只验收手机竖屏）。
- 卡片内边距：**20 vp**（小卡 16–18）；列表行左右 24（图标槽起点 44，分隔线从 44 或 24 起）；相邻可点击热区之间 ≥ 8 vp。
- 首页内容段落：顶部 app bar 56 → hero 约 140 → 卡片（262）→ 引导/最近（117–157）→ 脚注 40–60 → home indicator。
- 垂直节奏：标题到正文 12–16；正文到输入 20–24；输入到 helper 12；helper 到主按钮 20；卡片之间 18–24。
- 文本宽度：正文最大宽度约 300 vp；不要通栏小字；中文每行 16–24 字为宜。

**关键尺寸**

| 元素 | 尺寸 |
|---|---|
| 触控热区 | **主要 ≥ 48×48**；任何可点击 ≥ 44×44（硬下限）；图标视觉 20–24，外扩热区；行高 52–56；inline 文本链接用 `.padding`/`responseRegion` 补足 44 高 |
| 主按钮 | 高 52，圆角 26，左右撑满卡片内宽（310 @390）；最小宽度 240；`constraintSize({ minHeight: 52 })`（大字体可增高，不写死高度） |
| 次按钮（取消/返回首页） | 高 48，胶囊描边；宽度同主按钮或 342（屏宽−48） |
| 文字按钮（重新申请、隐私与安全、如何查看） | 视觉 12.5–14 Medium；热区 44 高；相邻间距 ≥ 8 |
| 顶部圆钮（返回/帮助/设置/更多） | 视觉直径 44；热区 48（`responseRegion` 外扩）；与屏幕左右 20 对齐（圆心 x=42 / 348） |
| 标题栏 | 高 56；状态栏下沿起；首页品牌栏 56；二级页 56；居中标题 16 Medium |
| 输入框 | 高 56；圆角 16；内边距左右 14–16；前缀 `http://` 固定 14.5 Medium；输入 16 Medium；清除钮视觉 22 圆（热区 44）；右侧留 44 |
| 配对码板 | 342×224，圆角 32（360 宽：312×224） |
| 配对码 | 44 Bold / 字距 5（390 宽）；每组 4 位各占一半，行高 ~54；360 宽自适应至 40–44（`minFontSize 28`） |
| 状态 pill | 高 28，圆角 14；12 Medium；内边距 10；暖点 3 |
| 进度条 | 3 vp 高，圆角 1.5；轨道白 12%；填充品牌渐变；宽 = 板内宽（286 @390） |
| 设置分组卡 | 圆角 16；行高 56；分组标题 12.5 Medium 三级色，位于卡上方 8–12；卡间距 24；破坏性行用 `error` 色 |
| 开关 Toggle | 48×28（视觉）；系统 `Toggle({ type: ToggleType.Switch })` 原生尺寸即可，不缩小热区 |
| 图标 | 24×24 网格，1.8 描边（填色版同形）；品牌标记 28（首页栏）/ 92（徽章）/ ≥120（启动/关于） |
| Home indicator | 系统绘制；不自己画（视觉稿仅示意） |

### 4.5 字体与排版

**字体家族**：系统默认（HarmonyOS Sans / HarmonyOS Sans SC）。**不内置自定义字体**，不引入授权风险；英文与数字沿用系统字体，配对码使用系统字体的等宽数字特性（如支持 `tnum`，或固定每组宽度防跳动）。

**字阶（fp，随系统字体大小缩放）**——以官方《文本排版》phone 阶（30/24/20/18/16/14/12/10）为骨架，增补 3 个用于紧凑 UI 的半档：

| 本规范 Token | 字号/字重 | 行高 | 对齐官方 | 典型场景 |
|---|---|---|---|---|
| `type.hero` | 30 / Bold 700 | 38 | Title_L 30 Bold | 首页大标题「连接到你的 DSH」 |
| `type.h1` | 24 / Bold 700 | 32 | Title_M 24 Bold | 等待/获批/失效标题 |
| `type.h2` | 20 / Bold 700 | 28 | Title_S 20 Bold | 空状态/关于页大标题（可选） |
| `type.brand` | 17 / Bold 700 | 24 | （介于 Subtitle_L/M） | 顶栏字标「DSH Remote」 |
| `type.title` | 16 / Medium 500 | 22 | Subtitle_M 16 Medium | 二级页居中标题、按钮、输入值 |
| `type.row` | 15 / Medium 500 | 22 | （14/16 之间，列表行） | 设置行、最近连接 host、chip |
| `type.subtitle` | 14 / Medium 500 | 20 | Subtitle_S 14 Medium | 字段标签、强调说明、链接 |
| `type.body` | 14 / Regular 400 | 22 | Body_M 14 Regular | 正文、说明、选项描述 |
| `type.bodySm` | 13.5 / Regular 400 | 20 | （Body_M/S 之间） | 引导步骤、短说明 |
| `type.caption` | 12.5 / Regular 400 或 Medium 500 | 19 | Caption_L 12 Medium | 卡片脚注、helper、倒计时行、链接（Medium） |
| `type.captionSm` | 12 / Regular 400 | 18 | Body_S 12 / Caption_L 12 | 底部说明、示例、来源 IP（11.5–12） |
| `type.micro` | 11 / Medium 500 | 16 | Caption_M 10 | 仅：品牌栏副标题「远程工作台」、状态栏示意、非关键元信息；**关键状态不 <12**，**正文不用 10** |
| `type.code` | 44 / Bold 700，字距 5 | 54 | 展示性数据（自定义） | 配对码；**4+4 固定分组，不换行、不省略号截断** |
| `type.eyebrow` | 12.5 / Medium 500，字距 1–2 | 18 | Caption_L 12 Medium | 「局域网连接」「配对申请已发送」等 |
| `type.button` | 16 / Medium 500 | 22 | Subtitle_M 16 Medium | 主按钮；次按钮 15.5 Medium；文字按钮 14 Medium |

**规则**

- 行高：标题 1.25–1.35；正文 1.55–1.6；caption 1.5。ArkUI 用 `.lineHeight()` 明确指定（如 14 → 22、24 → 32、30 → 38）。
- 字重只用 400 / 500 / 700（Regular / Medium / Bold）；**不用 600/800/900**，不斜体、不描边、不大写英文（除极少数字母间距标签）。
- 对齐：正文左对齐；标题左对齐（首页/设置）或居中（等待/获批/失效的仪式性状态）。中文不用两端强制分散。
- 字距：normal 正文 0；eyebrow +1–2 fp；配对码 +5 fp；数字计数/倒计时 +0.5–0.8 fp 或使用等宽数字；不要把正文加字距当装饰。
- 数字：配对码 4+4 分组；倒计时 `mm:ss`（`ceil(remainingMs/1000)`，如 `04:32`；不显示 `4:32` 也可以，但全应用一致，且等宽）；HTTP 状态码只在错误详情小字出现。
- 大字体无障碍：全部文字用 `fp`；容器用 `minHeight`/`constraintSize` 自适应高度，**不写死文字容器的 height**；允许标题/说明换行（`maxLines` 可留给标题 2 行）；配对码用两等宽 `Text`（各 `layoutWeight(1)`、`textAlign(Center)`、`maxLines(1)`、`minFontSize(28)`、`maxFontSize(44)`、`heightAdaptivePolicy`）；设置行在大字体下可两行；如空间不足，页面 `Scroll`。列表行的右侧 Toggle/箭头与文字之间保持 `layoutWeight` 留白。
- 大字体 1.75× 为官方法规测试上限；需保证按钮不截断、配对码可读、卡片不溢出。
- **已实现文案的微调**：`docs` 表中 13.5/12.5/15/17 等为本设计稿实际取值；若工程想严格归并官方字阶，可映射为 14/12/16/18（视觉损失很小），但**不得把正文降到 12 以下**。

### 4.6 图标与品牌标记

**图标规范**

- 24×24 网格；几何线宽 1.8（视觉，转换后为等宽填充轮廓）；端点/转角圆头；视觉重心居中；不填充大面积色块（除必要实心点、箭头）。
- **全部为「纯填充、单色」SVG**（`design/assets/icons/{light,dark,ink}/ic_*.svg`）：无 `stroke`、所有 `fill` 同一色。原因：ArkUI `Image.fillColor()` 只替换 `fill` 不替换 `stroke`（经查官方文档与社区实测）。因此：
  - 直接使用 `icons/light`（墨色 `#16212C`）或 `icons/dark`（`#F2F5F8`）即可；深色也可放 `resources/dark/media` 同名资源自动切换。
  - 需要任意着色时：`Image($r('app.media.ic_refresh')).width(24).height(24).fillColor($r('app.color.brand_text'))`；建议加 `.supportSvg2(true)`（API 21+，fillColor 会尊重 `fill='none'`，本套不含 `fill='none'`）。
  - 不要对 `brand-mark-*.svg` 用 `fillColor`（多色品牌标记，按浅/深取不同文件）。
- 尺寸：视觉 20–24（圆钮内 21–22）；`ic_logo` 为单色 24×24 小标记（首页 eyebrow 可 14–16）；彩色品牌标记使用 `brand/brand-mark-{light,dark}.svg`。
- 可用名字（30 个）：`logo, settings, arrow_right, back, chevron_right, chevron_down, shield, refresh, copy, check, check_circle, close, info, warning, error, clock, link, globe, desktop, wifi, wifi_off, help, lock, more, trash, logout, sun, moon, auto, radar`（文件名为 `ic_<name>.svg`；连字符换成下划线）。
- 自绘来源：`design/assets/tools/lib.mjs` 的几何定义 → `outline-icons.mjs` 生成 `icons-filled.generated.mjs` → `build-brand.mjs` 输出。无任何第三方图标库、字体图标、华为/DeepSeek 商标素材。
- 禁用：emoji 当图标；混用彩色系统 icon 与自绘线稿；用二维码图形做图标；用 `ic_logo` 替代品牌 mark 作为应用图标；把图标放大为装饰插画。

**品牌标记**

- `brand/brand-mark-light.svg`（浅底使用，深青渐变弧 + 暖点）与 `brand-mark-dark.svg`（深底使用，冰青/极光渐变弧 + 暖点）；`brand-mark-ink.svg` 同深色版，用于启动页/深色板。
- 安全留白：四周 ≥ 标记高度的 25%；最小显示 24 vp（单色版），彩色版 ≥ 28 vp；关于页/启动页可用 120–200 vp。
- 不旋转、不拆分两弧单独使用、不改变缺口方向、不给暖点加描边、不加“DSH”以外的文字；与「DSH Remote / 远程工作台」组合时优先用 `wordmark-*.svg` 或按视觉稿排版（图标左、字标 17 Bold、副标题 11）。

### 4.7 投影 / 层级

- 浅色：`card`: `0 10 28 rgba(21,48,74,0.10)` + `0 1 3 rgba(21,48,74,0.05)`；主按钮：`0 8 20 rgba(10,127,116,0.26)`；码板：`0 18 40 rgba(5,16,28,0.36)`；sheet/对话框用系统默认投影。
- 深色：`card`: `0 10 28 rgba(0,0,0,0.42)`；主按钮：`0 8 20 rgba(0,0,0,0.45)`；码板：`0 18 40 rgba(0,0,0,0.55)` + 柔 teal 外发光。
- ArkUI：`.shadow({ radius, color, offsetX, offsetY })` 或 `ShadowStyle`；不要用大面积重阴影；深色模式不要依赖投影表层级（用明度+描边）。
- 不追求 elevation 堆叠；同一屏最多 2 个带明显投影的层（卡片层 + 码板/按钮微影）。

### 4.8 动效 Token（详见 §8）

| Token | 值 | 用途 |
|---|---|---|
| `dur.press` | 100 ms | 按钮按下缩放/提亮；按下 0.98，松开弹簧回 1（180 ms） |
| `dur.fast` | 160–200 ms | 淡入淡出、错误提示出现、状态 pill 切换、Toast 内容变化 |
| `dur.medium` | 240–300 ms | 连接→等待、等待→会话的淡入 + 8 vp 上移；标题/引导卡替换 |
| `dur.approved` | 700–900 ms 总时长 | 0–420 ms 合环，0–300 ms 对勾/暖点，450–700 ms 标题淡入，约 800–900 ms 进入会话 |
| `dur.pulse` | 2800 ms 循环 | 等待暖点/状态 pill 呼吸：opacity 0.45→1→0.45，scale 0.92→1.08 |
| `dur.sweep` | 5200 ms 循环（可选） | 码板进度条微光/码板边缘极淡扫光；低算力/减弱动效时关闭 |
| `dur.shimmer` | 1200 ms 循环 | 仅“正在重新申请”占位，不显示假码 |
| `curve.standard` | `Curve.FastOutSlowIn` / `cubic-bezier(0.2,0,0,1)` | 通用淡入、位移 |
| `curve.spring` | ArkUI `springMotion` / `responsiveSpringMotion` | 合环、按钮回弹、sheet 由系统管理 |
| `curve.exit` | `Curve.EaseIn` 120–160 ms | 退出/收起 |

> 每段动效都必须有 **静态回退**（见 §8.3）。动画只用 `opacity`、`scale`、`translate`、进度宽度；不驱动 blur、阴影半径、大面积布局属性。

### 4.9 触控与热区

- 主要按钮高 52（≥44）；次按钮 48；圆钮视觉 44 + 热区 48；行高 52–56；输入清除 44；文字链接热区 44 高（`responseRegion` 或 padding）；开关用原生 `Toggle`（热区达系统标准）；不能只让 24 vp 图标本身可点。
- 相邻热区（如「如何查看」与输入框、两个文字按钮）之间留 ≥ 8 vp 不可点间隙；输入框与清除钮不重叠错点。
- 触觉反馈：仅在「获批」时可选轻触一次（`vibrator`，失败忽略）；不在轮询/倒计时/失败时震动；不连续震动。
- 键盘：输入框 `enterKeyType(Go)`，`onSubmit` 触发申请（等价点击主按钮）；外部键盘 Tab 顺序：输入 → 清除 → 申请配对 → 如何查看（按视觉阅读顺序可调）；焦点态用 2 vp `brand` 外环（同输入聚焦环），不能只靠系统默认细框。
- 禁用态：`opacity 0.45` + 文案不变或改为进行中文案；禁用按钮不可触发；不要仅靠颜色变化表明禁用。

### 4.10 状态栏、安全区与窗口

**设计基准（来自官方）**：HarmonyOS 手机状态栏高度 36 vp；单行标题栏 56 vp；强调型标题栏 112 vp（本设计以「品牌栏 56 + hero 大标题」等效实现强调层级，不额外占 112）。应用不绘制时间/信号/电池（视觉稿中的状态栏仅为设计示意）。

**实现要求**

- 背景层（mesh）用 `expandSafeArea([SafeAreaType.SYSTEM], [SafeAreaEdge.TOP, SafeAreaEdge.BOTTOM])` 延伸至状态栏与手势条；**内容层正常避让安全区**（顶部 = 状态栏高度；底部 = 导航条/手势区高度 + 16）。推荐使用 `Navigation` 默认安全区处理；自绘顶栏时在 `onAreaChange` / `window.getWindowAvoidArea(window.AvoidAreaType.TYPE_SYSTEM)` 取 `topRect.height`（px→vp 用 `px2vp`），**不要写死 36**。
- 状态栏图标颜色随主题：浅色深字、深色浅字；在 `EntryAbility` 配置全屏/透明状态栏，并按当前主题设置 `statusBarContentColor` 等（以 API 26 推荐方式为准）。不要做“顶部一条深色状态栏色块”。
- 手势条区域：底部主按钮/文字链接与 home indicator 至少留 16 vp；可滚动内容底部再加 `safeBottom + 16` padding，避免被手势条遮挡。
- 键盘：输入框聚焦时页面可滚动（`Scroll`），保证输入框、错误提示、主按钮可被滚到可见区域；不要固定绝对定位导致键盘遮挡；键盘避让模式用系统默认/RESIZE（以模拟器验证为准）。
- 横屏：第一版只保证竖屏；若系统允许横屏，布局按内容最大宽 480 居中、不崩坏；可在 `module.json5` 将 UIAbility 限定为竖屏（`orientation: 'portrait'`）作为 v1 稳妥选择。
- 挖孔/刘海：使用系统安全区，不自行按机型硬编码；背景可延伸，内容不进入 unsafe 区。
- 分屏/折叠展开：不验收；使用 `constraintSize({ maxWidth: 480 })` 防止过宽即可。字体大小与显示大小跟随系统。

---

## 5. 品牌与应用资产

### 5.1 应用图标（HarmonyOS 分层图标）

| 文件 | 规格 | 用途 |
|---|---|---|
| `design/assets/app-icon/app-icon-background.png` | 1024×1024，**不透明** RGB，直角满画布 | 分层背景（`layered_image.json` 的 `background`） |
| `design/assets/app-icon/app-icon-foreground.png` | 1024×1024，**透明** RGBA，直角，元素居中（alpha bbox ≈ 158–874） | 分层前景（`foreground`） |
| `design/assets/app-icon/app-icon-1024.png` | 1024×1024，合成不透明（RGB） | 设计稿/商店预览/兜底；**不是**分层交付件 |
| `design/assets/app-icon/start-window-icon.svg/.png` | 256×256，圆角 64，透明角 | `startWindowIcon`（简易启动页图标；官方建议不大于 ~256） |
| `design/assets/app-icon/app-icon-*.svg` | 同上的矢量源 | 修改/再导出 |

**配置要点**

- 图标必须为**分层资源**、1024×1024、PNG、正方形、**不要自行裁圆角/加内边距**；背景不允许透明像素；前景为透明 PNG。系统会应用遮罩（方圆/超椭圆随系统），图形主体在中心安全区（本稿外缘半径 302/1024，足够安全）。
- `AppScope/resources/base/media/layered_image.json`：
  ```json
  { "layered-image": { "background": "$media:app_icon_background", "foreground": "$media:app_icon_foreground" } }
  ```
  `AppScope/app.json5` → `app.icon: "$media:layered_image"`；`module.json5` 的 `abilities[].icon` 可同样引用（或按模板省略）；`startWindowIcon` 用 `$media:start_window_icon`（256 PNG）。**以工程资源实际文件名为准**（建议 `app_icon_background.png` / `app_icon_foreground.png` / `layered_image.json`；macOS 文件名避免连字符问题）。
- 视觉：深「夜航蓝」自上而下渐变 + 中央柔 teal 光晕 + 双弧（冰白→极光青 / 青绿→深青）+ 暖色灯火点；遵循官方「光源自上而下、上浅下深、轻拟物、细腻质感、简洁」；**不含** DeepSeek 鲸鱼、华为 logo、二维码或任何版权元素；无文字（应用图标不放字标）。
- 自检：缩小到 72 px / 48 px 仍能辨认“双弧 + 暖点”；系统圆角遮罩下弧线不被裁切；深色/浅色桌面均可见（自带深底）。

### 5.2 启动页

**推荐做法：系统简易启动页（StartWindow）+ 可选的首帧品牌 Splash。**

- 系统 StartWindow（`module.json5` → `abilities[]`）：
  - `startWindowIcon`: `$media:start_window_icon`（`start-window-icon.png`，256×256 圆角图标；按实际像素居中显示，不缩放。**不要**用整屏图当 `startWindowIcon`）。
  - `startWindowBackground`: 颜色资源，浅色 `#F2F4F7`、深色 `#07111C`（放 `resources/base/element/color.json` 与 `resources/dark/element/color.json` 同名资源）。**不建议透明**（官方说明）。
  - 增强启动页（API 19+ `startWindow` 字段）可用，但 v1 不需要；如用，首帧与下面 Splash 第一帧颜色一致。
- **可选应用内 Splash**（若产品希望品牌感更强）：`design/assets/splash/splash-light.svg/.png`、`splash-dark.svg/.png`（源 390×844 vp，PNG 1170×2532）。内容：居中的品牌标记（200）+ 「DSH Remote」26 Bold + 「远程工作台」13 + 底部小字「独立第三方 HarmonyOS 客户端」。背景与 mesh 同源。
  - 只展示到 «首帧就绪或初始化完成» 为止，**最长约 700–800 ms**；可提前结束；**不做假进度条、不放广告、不放二维码、不引入额外停留**；热启动不再显示；首帧颜色必须与 StartWindow 背景一致，避免闪白/闪黑。
  - 若不做应用内 Splash，则 `startWindowBackground` 直接用 canvas 色 + `start-window-icon`，启动后直接进首页/自动恢复目标。**v1 建议只做系统 StartWindow，Splash 素材备用**（降低复杂度）。
- 启动页不要出现「DSH Remote 是官方出品」等；底部小字已标明第三方。

### 5.3 素材索引（`design/assets/`）

| 路径 | 内容 | 说明 |
|---|---|---|
| `overview/key-screens-light.png` / `-dark.png` | 三关键屏总览（首页/等待/获批）浅色 / 深色 | 1995×~1830 px（1330×1220 @1.5×），供评审/汇报 |
| `overview/secondary-screens-light.png` | 最近连接 / 会话壳层 / 设置 / 已失效 | 2076×1500 px |
| `overview/*.html` | 以上总览的源 | 引用 `../mockups/*.png`；Edge 渲染用 |
| `mockups/home-light.svg/.png`、`home-dark.*` | 首页（首次使用） | 390×844 vp；PNG 780×1688 |
| `mockups/waiting-light.*`、`waiting-dark.*` | 等待配对（pending） | 关键屏 |
| `mockups/approved-light.*`、`approved-dark.*` | 获批过渡 | 关键屏 |
| `mockups/home-recent-light.*` | 首页（最近连接） | 回到用户 |
| `mockups/session-light.*` | 会话壳层（ArkWeb 占位示意） | 虚线区为占位，不代表官方 UI |
| `mockups/settings-light.*` / `settings-dark.*` | 设置 | 浅/深 |
| `mockups/expired-light.*` | 等待配对 · 已失效 | 其余失败态见 §6.2 文案表 |
| `backgrounds/bg-mesh-{light,dark}.svg/.png` | 晨雾光场背景 | PNG 1170×2532（3×）；可直接作 Image 背景 |
| `brand/brand-mark-{light,dark}.svg/.png`、`brand-mark-ink.svg`、`wordmark-{light,dark}.svg` | 品牌标记/字标 | 透明底；浅/深 PNG 480×480（@2×）；ink 仅 SVG |
| `app-icon/*` | 应用图标分层+合成+StartWindow 图标 | 见 §5.1 |
| `splash/splash-{light,dark}.svg/.png` | 品牌启动页（可选） | 见 §5.2 |
| `icons/{light,dark,ink}/ic_*.svg` | 30 个单色填充图标 | 24×24 viewBox；可直接用或 `fillColor` |
| `icons/icon-sheet-{light,dark}.png` | 图标总览 | 1048×628 |
| `tools/` | 生成脚本（`lib.mjs`、`build-brand.mjs`、`outline-icons.mjs`、`build-mockups.mjs`、`build-overview.mjs`、`render-png.mjs`、`check-contrast.mjs`） | 见 `tools/README.md`；`node_modules` 已忽略 |
| `README.md` | 素材使用说明（给开发/设计） | 见该文件 |

---

## 6. 页面规格（组件树 · 尺寸 · 状态 · 文案 · 动效）

> 坐标均为 **390×844 vp** 设计基准；实现用弹性布局（`Column`/`Row`/`Scroll`/`layoutWeight`），不要把坐标写死。视觉稿与下列坐标可一一对应。
> 组件名用 `ArkUI` 概念（`Stack`/`Column`/`Row`/`Scroll`/`Text`/`Image`/`TextInput`/`Button`/`Toggle`/`bindSheet`）。

### 6.1 首页 ConnectView

**目标**：让第一次来的用户 10 秒内知道“输入什么、去哪里批准”；让老用户一键继续上次会话；所有错误都能就地修正。

#### 6.1.1 布局（390×844）

```
┌─────────────────────────────────────────────┐ y=0
│ 状态栏 36（系统）                             │
├─────────────────────────────────────────────┤ y=36
│ [brand mark 28] DSH Remote (17 Bold)   (⚙ 44)│  品牌栏 56：x20..48 / text x55 / 圆钮 cx346,64
│                  远程工作台 (11 Medium)        │
├─────────────────────────────────────────────┤ y=92
│  ● 局域网连接 (12.5 Medium, brand)             │ y≈118..128
│  连接到你的 DSH (30 Bold)          ╭─────╮     │ y≈152..182；徽章 92 圆心(318,168)
│  输入运行 DSH 的电脑地址，          │ 双弧 │     │
│  在电脑端核对配对码并批准后连接。    ╰─────╯     │ y≈204..238
│ ┌─────────────────────────────────────────┐ │ y=255..517 卡 350×262 r16 p20
│ │ 电脑地址 (14 Medium)          如何查看 › │ │ y≈272..291
│ │ ┌─────────────────────────────────────┐ │ │
│ │ │ 🌐 http:// 192.168.3.52:3080    [×] │ │ │ y=296..352 h56 r16
│ │ └─────────────────────────────────────┘ │ │ 聚焦：1.5 brand 边 + 4 halo
│ │ 同一 Wi-Fi 下，输入电脑的局域网 IP 与端口   │ │ y≈368..382 (12)
│ │ ┌─────────────────────────────────────┐ │ │
│ │ │            申请配对  →               │ │ │ y=397..449 h52 胶囊
│ │ └─────────────────────────────────────┘ │ │
│ │ 🛡 配对码由电脑端 DSH 生成；请你核对后，  │ │ y≈472..503 (12.5 ×2)
│ │    在电脑上批准。                         │ │
│ └─────────────────────────────────────────┘ │
│ ┌─────────────────────────────────────────┐ │ y=535..692 开始之前 350×157 r16 p20
│ │ 开始之前 (13.5 Bold)          详细说明 › │ │ y≈555..570
│ │ ① 在电脑上打开 DSH 的「远程连接」           │ │ 步骤中心 y=596/630/664，badge 22
│ │ ② 让电脑与手机连接同一个 Wi-Fi             │ │
│ │ ③ 输入电脑的局域网地址，申请配对           │ │
│ └─────────────────────────────────────────┘ │
│      仅在同一局域网内连接，不经过云端中转       │ y≈718..732 (12, 居中)
│              🔒 隐私与安全                    │ y≈742..764 (12.5 Medium)
└─────────────────────────────────────────────┘ y=844（手势条系统绘制）
```

**最近连接态**（替换“开始之前”卡，其他不动）：卡 350×117（y=535..652）；标题行「最近连接 / 管理」；行：46×46 图标磁贴（desktop 图标）+ host 15 Medium + 「上次连接 · 今天 14:32」12 三级 + 右侧 82×38 胶囊「继续上次会话 / 重新连接」（tint 底）；卡下说明「换一台电脑？在上方输入新的地址。」12.5 三级色，居中 y≈682。若返回时带错误（如 401），在最近连接卡上方或辅助位显示一行错误提示（见状态表）。

#### 6.1.2 组件树（ArkUI 伪结构）

```
Stack (全屏)
├─ AmbientBackground()                           // 静态 mesh；expandSafeArea；忽略点击
└─ Column (width 100%, height 100%, safe area)
   ├─ Scroll (layoutWeight 1, edgeEffect Spring, scrollBar Off)
   │  └─ Column (padding: top 0, horizontal 20, bottom 24; alignItems Start; maxWidth 480 居中)
   │     ├─ TopBar (height 56)
   │     │  ├─ Row (brand mark 28 + Column[Text DSHR, Text 远程工作台])
   │     │  └─ Row → IconButton(settings) 44×44 + responseRegion 48 (a11y "设置与关于")
   │     ├─ Hero (padding top 18)
   │     │  ├─ Row(live dot 6 + Text 局域网连接)
   │     │  ├─ Row(alignItems Center)
   │     │  │  ├─ Column(Text 连接到你的 DSH, Text 说明×2)
   │     │  │  └─ BeaconMedallion(92)             // canvas/叠层 或 Image(brand-mark-96 圆底)
   │     ├─ ConnectCard (16r, #FFF/#131A22, p20, shadow)
   │     │  ├─ Row(Text 电脑地址, Blank, TextButton 如何查看 + chevron)
   │     │  ├─ AddressField (56h, r16, focus/error states)
   │     │  ├─ HelperText (12; 或 ErrorText)
   │     │  ├─ PrimaryButton 申请配对 (52h, loading state)
   │     │  └─ TrustNote (shield 16 + 2 行 12.5)
   │     ├─ if firstRun → GuideCard (步骤 ×3)
   │     ├─ else → RecentCard (host 行 + 继续上次会话)
   │     └─ Footer (12 居中 + 隐私与安全 link)
   └─ (无底部栏；内容超过一屏时自然滚动)
```

**输入框细节**

- 外层 `Row` 或 `Stack`：固定前缀 `http://`（`Text` 14.5 Medium，三级色，不可编辑）＋ `TextInput`（value 16 Medium；`InputType.URL` 或 `Normal`；`enterKeyType(Go)`；`onSubmit` 触发申请；`maxLength 128`；禁用自动填充/拼写建议按平台能力）；左侧 `globe` 图标 19（`link` 也可，选一个全局统一——本稿用 `globe`）与清除按钮（`close` 12.8，圆底，热区 44，`onClick` 清空并聚焦、a11y「清空地址」）。
- 输入自动处理：`trim()`；粘贴 `http://192.168.1.8:3080/` 可接受并归一化；`https://` → 错误「第一版仅支持局域网 HTTP，请直接输入 IP:端口」；带路径/参数 → 错误；重复协议/空格 → 对应错误。**校验与归一化以 `app/entry/src/main/ets/core/endpoint.ts` 为准**（下表文案与之一致）。
- 错误时：输入框 1.5 vp `status.error` 边，helper 区替换为 `error` 色文案（12.5，必要时两行，带 `warning`/`error` 小图标 14）；错误出现时 `accessibility.announceForAccessibility`；不自动移走焦点；用户修改输入后错误立即清除（或按“再次提交才更新”，推荐**编辑即清**减少噪音）。
- 键盘弹出：`Scroll` 自动滚动、输入框与按钮不被遮挡；`Go` 等于点击主按钮；请求中隐藏键盘（`TextInput` 失焦）或保持；loading 时输入禁用，按钮显示 spinner + 「正在连接…」，避免重复提交。
- 主按钮：有内容且非 requesting 时可点；空输入时禁用（`opacity 0.45`）；**不做实时网络探测**（不用“校验地址是否可达”的假状态）；仅本地格式校验 + 提交后的真实请求。

#### 6.1.3 状态表（ConnectView）

| 状态 | 触发 | 输入框 | 主按钮 | 辅助区/其他 | a11y |
|---|---|---|---|---|---|
| `firstRun` | 无成功记录 | 空，placeholder `192.168.1.8:3080` | 禁用 | 开始之前 3 步卡 | 引导卡读作列表 |
| `idle`（已连接过） | 有最近连接 | 空/可预填最近 host | 空则禁用；非空可点 | 最近连接卡 + 继续上次会话 | — |
| `typing` | 输入中 | 聚焦环 | 非空可点 | helper 示例/说明 | — |
| `invalid`（客户端） | 提交或失焦校验失败 | 红边；helper→错误（见 §6.1.4） | 可点（再次提交）或禁用 | 清错误于编辑时 | 错误文案播报 |
| `requesting` | 点申请 / Go | 禁用（保留文本），清除钮隐藏 | loading spinner + 「正在连接…」，禁用 | 其他链接禁用或隐藏；返回不取消请求 | `accessibilityText`「正在申请配对」 |
| `requestError`（可恢复） | 网络/超时/5xx/429/403/404 等 | 解禁，可编辑 | 恢复「申请配对」 | 错误块（见 §6.1.4）；保留输入 | 错误标题播报；焦点留在输入或错误 |
| `recentRestoring` | 点「继续上次会话」 | — | — | 按钮 loading「正在进入…」，禁用；成功→会话；401→回首页提示「上次登录已失效，请重新申请配对」；失败→恢复按钮 + 错误 | 播报 |

**全页错误块的视觉**：在 helper 位置或卡片内输入框下方出现一块 `errorBg`（浅 `#FCEDEB` / 深 `#331A18`）圆角 12、内边距 12、1 vp `errorBorder`；首行 `error` 色图标 16 + 标题 14 Medium；正文 12.5 `text.secondary`（深色 `text.secondary`）；必要时一行文字链接（`如何解决`→帮助 sheet）。高度自适应，卡片自然撑高、页面可滚。**长错误不会遮住主按钮**（按钮在错误块下方，仍可点）。

#### 6.1.4 错误与文案映射（ConnectView）

**A. 本地校验（与 `core/endpoint.ts` 现有 message 完全一致）**

| 场景 | 文案（单行/两行均可） |
|---|---|
| 空 | `请输入 DSH 的局域网地址` |
| 协议不是 http（含 `https://`） | `第一版仅支持局域网 HTTP，请直接输入 IP:端口` |
| 格式（缺冒号/多余冒号/含空白/含 `@`） | `地址格式应为 IP:端口，例如 192.168.1.8:3080` |
| 缺端口（`192.168.1.8:`） | `请补全端口，例如 192.168.1.8:3080` |
| 端口非数字 / 超范围 / 前导零 | `端口需为 1–65535 的数字` / `端口不能包含前导零` |
| 主机非法（非 IPv4 且非合法主机名） | `请填写有效的 IPv4 地址或主机名` |
| IPv4 段越界 / 前导零 | `IPv4 地址的每一段需在 0–255 之间` / `IPv4 地址不能包含前导零` |
| `0.0.0.0` | `0.0.0.0 是监听地址，请填写电脑在局域网中的 IP`（可在后加小字「例如 192.168.1.8:3080」） |
| `127.x` / `localhost` / `*.localhost` | `不能使用本机回环地址；请填写电脑在局域网中的 IP` |
| 带路径/参数/片段 | `只需填写 IP:端口，不要附带路径或参数` |

> 实现若修改这些 message，请同步更新测试与本表；**必须仍能区分 0.0.0.0、回环、缺端口**，因为它们是最常见的三个真实错误。

**B. 请求阶段（映射到真实 HTTP/网络结果；文案为建议，可按实现微调但不得改变语义）**

| 情形 | 标题（14 Medium，error 色） | 正文（12.5） | 操作 |
|---|---|---|---|
| 网络不可达 / 连接被拒 / 超时 | `连接不到这台电脑` | 请确认手机与电脑连接同一个 Wi-Fi、电脑端 DSH 正在运行，并且已开启「远程连接」。 | 主按钮变回「申请配对」直接重试；链接「查看步骤」→ 帮助 |
| 403 / Host 不受信任 | `电脑端不允许用这个地址连接` | 请在电脑上查看 DSH 的「远程连接」页。若页面提示「当前地址无法用于跨设备登录」，请改用电脑的局域网 IP 重启 DSH，再重新申请。 | 主按钮重试；链接「如何解决」→ 帮助（含 `--host` 示例） |
| 404 / 405 / 400 / 非 DSH 响应 | `这里没有可用的 DSH 远程连接服务` | 请确认地址和端口指向正在运行 DSH 的电脑，并在 DSH 中开启「远程连接」。 | 重试；帮助 |
| 429 `busy` | `操作太频繁了` | 请稍等片刻再试。若刚才已经发起申请，请回到等待页或稍候重试。 | 重试（按钮禁用 1 秒或手动再点，不要自动连点） |
| 503 `unavailable` | `DSH 暂时不可用` | 电脑端的 DSH 可能正在启动或重启，请稍后再试。 | 重试 |
| 响应非法（缺 code / code 格式不对 / authority 不符 / expiresInMs ≤ 0） | `没有拿到有效的配对码` | DSH 返回的内容无法用于配对。请确认地址指向 DSH 远程连接服务后重试；若仍失败，请重启电脑端 DSH。 | 重试；帮助。**绝不显示占位码/假码** |
| 其他 | `申请配对失败` | 请检查地址与网络后重试。`（可选小字：HTTP xxx）` | 重试 |
| 权限被拒（本地网络权限等） | `无法访问网络` | 请在系统设置中允许 DSH Remote 使用网络，然后重试。 | 重试 |

**C. 源码/实现对齐**：当前 `PairingView` 已有自己的状态与文案；合并时**确保上述场景在界面上都有落点**（尤其 403/untrusted、429、非法响应、超时），不要把所有失败合并成一句“失败，请重试”。

#### 6.1.5 交互 / 动效 / 无障碍

- **交互**：`如何查看`→HelpSheet；`详细说明`→HelpSheet；`隐私与安全`→隐私页；设置→SettingsSheet；`继续上次会话`→恢复或配对；`管理`→SettingsSheet（最近连接管理/清除）。输入 `Go` 触发申请；清除钮清空并保持焦点。
- **动效**：进入首页：卡片以 40 ms 轻 stagger 淡入（可选，最多 2 组，`dur.medium`）；不循环动画。输入聚焦：边框/光环 160 ms 过渡；错误块 160 ms 淡入 + 4 vp 上移；主按钮按压 scale 0.98/100 ms，松开 180 ms 弹簧；loading spinner 仅按钮内 16 vp，颜色 `on.brand`。
- **无障碍**：品牌/设置按钮 `accessibilityText('设置与关于')`；输入 `accessibilityText('电脑地址，例如 192.168.1.8:3080')`（或 placeholder + label 关联）；清除 `accessibilityText('清空地址')`；主按钮 `accessibilityText` 在 loading 时更新为「正在申请配对」并 `accessibilityLevel('yes')`；错误块 `accessibilityGroup(true)` + 标题文本；页面首次显示时焦点不自动跳；屏幕朗读开启后不要每秒播报。

---

### 6.2 等待配对 PairingView

**目标**：让手机上的配对码一眼可读、可核对；让“下一步在电脑上做什么”一目了然；让等待有进度但不焦虑；让取消/重发/失败都不丢诚实。

#### 6.2.1 布局（390×844，pending）

```
┌─────────────────────────────────────────────┐
│ 状态栏 36                                     │
├─────────────────────────────────────────────┤
│ (‹ 44)            等待批准 (16 Medium)  (? 44)│ 返回圆钮 cx42 / 帮助圆钮 cx348, y64
│                                              │
│              ● 配对申请已发送                  │ y≈114..128（brand 点 + 12.5 Medium）
│           等待你在电脑上批准                   │ y≈150..174 (24 Bold 居中)
│       打开电脑端 DSH 的「远程连接」页，        │ y≈192..230 (14/22 ×2 居中)
│          核对配对码后点击「批准」。            │
│  ┌────────────────────────────────────────┐  │ y=242..466 码板 342×224 r32
│  │ 配对码 (12.5 M 字距2)    (● 等待批准 28) │  │ 标签 (52,278)；pill 82×28 @(273,257.5)
│  │                                        │  │
│  │        K7M2      9Q4X                  │  │ 44 Bold，字距 5，中心 y≈340
│  │                                        │  │
│  │      请与电脑端显示的配对码逐位核对       │  │ (195,399.5) 12.5
│  │  ────────────────────────────────────  │  │ y=417
│  │  ◷ 有效期还剩 04:32      来源 IP 192.168.3.36│ y≈432..446
│  │  ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░            │  │ y=452 h3；90.7%
│  └────────────────────────────────────────┘  │
│       在电脑上找不到这条申请？  ›             │ y≈498..520 (13 Medium brand)
│                                              │
│     批准后会自动进入 DSH，无需在此页面操作。   │ y≈548..574 (12.5 居中)
│                                              │
│  ┌────────────────────────────────────────┐  │ y=682..730 取消申请 342×48 描边
│  │              取消申请                   │  │
│  └────────────────────────────────────────┘  │
│              ↻ 重新申请配对码                 │ y≈738..770 (14 Medium brand)
└─────────────────────────────────────────────┘ y=844
```

- 顶部栏：左返回圆钮（a11y「返回」；等同取消流程）；中「等待批准」16 Medium；右帮助圆钮（a11y「配对帮助」）。
- 背景 mesh 同首页；码板为全屏唯一深色大块，形成视觉焦点。
- 码板内进度条=剩余有效期百分比（`remainingMs / expiresInMs`，以收到 ticket 时的 `expiresInMs` 为分母；不是硬编码 300s）。倒计时 ≤ 30 s 时：数字与进度条转为 `warning` 色（码板上用 `#FFD08A` / `#FFB65C`），**不闪烁、不震动**；仍可读。
- 来源 IP：`sourceIp` 为 `null` 时隐藏整个右侧文本，倒计时行保持左对齐；有值时用 `来源 IP  x.x.x.x` 11.5 三级（`on.inkMuted`）。可点击查看说明（可选）；不把它当身份。
- 「找不到申请？」→ HelpSheet。
- 取消与重新申请为底部双动作：描边胶囊（中性，不红）+ 文字按钮（brand）。两者点击都先弹确认。

**其他状态版式（同一骨架替换中部）**

- **请求中（重新申请或从首页跳转前的过渡）**：居中 32 vp spinner（brand）+ 「正在申请配对…」24 Bold + 副文「正在向电脑端 DSH 请求一次性配对码，请稍候。」14；码板位置显示一个静态/微光占位圆角 32 的深色块（**无任何字符、无二维码**）；底部「取消」文字按钮。若从首页请求，首页按钮 loading 即可，不必先跳本页。
- **recovering（轮询暂时失败）**：保留码板 + 配对码 + 倒计时；右上 pill 由 `等待批准` 换成 `正在重试`（`warning` 色：底 `rgba(255,208,138,0.12)`，边 `rgba(255,208,138,0.3)`，点由 ember 换成 `warning` 呼吸）；在码板下方原「找不到申请？」位置替换为一行 12.5：「连接不稳定，正在重试…」；「取消申请」「重新申请」保持可点（但重新申请需先取消确认）。若重试成功，恢复 `等待批准` 文案，无需打断用户。
- **无法确认配对状态（重试预算耗尽）**：隐藏码板或将其置灰？**推荐保留码板与配对码但降低 40% 透明度**并叠一块说明卡：标题「暂时无法确认配对状态」（20 Bold 或 24 Bold）；正文「配对码可能仍然有效。请检查网络后重试查询，无需向电脑重复申请。」；主按钮「重试查询」；次按钮「取消申请」；文字「返回首页」（点击走取消流程）。**不要**说“已过期”，不要丢弃当前 `id+secret`。
- **denied**：状态图标（`error` 色圆形底 `errorBg` + `close` 或 `shield` 图标，44–56 圆），标题「配对申请未获批准」；正文「你在电脑端拒绝了这次申请。如需连接，可以重新申请配对。」；补充小字「若这不是你本人的操作，请检查电脑上的 DSH 页面。」；主按钮「重新申请」；次按钮「返回首页」；**不显示配对码**（避免误用）；顶部标题「配对未完成」，可返回。
- **expired**：见视觉稿 [`expired-light.png`](../design/assets/mockups/expired-light.png)：顶部「配对未完成」+ 返回/帮助；`warningBg` 圆底 + `clock` 图标；标题「申请已失效」；正文「配对码可能已过期，或电脑端 DSH 已重启。请重新申请，电脑端会生成新的配对码。」；摘要卡「本次申请 / host / 配对码已失效，无法再用于批准」+ 右上「已失效」pill；提示「重新申请后，请再次在电脑端核对新的配对码。」；底部主按钮「重新申请」、次按钮「返回首页」。
- **cancelled（服务端返回已取消）**：同 expired 的骨架，图标用 `close`/`info` 中性，标题「配对申请已取消」，正文「本次配对已取消。如需连接，请重新申请。」；主「重新申请」/ 次「返回首页」。
- **cancelUnknown（取消失败）**：本页内联错误层或独立状态：标题「无法确认是否已取消」；正文「此配对码可能仍然有效，并在有效期结束后自动失效。请重试取消，或稍后检查电脑端「配对申请」。」；主「重试取消」；文字「仍然返回」（点击后回首页，Toast「返回首页；电脑端申请最迟在有效期结束后失效」——文案见 §7）；说明：选择「仍然返回」后不再轮询，未完成的申请最迟 TTL 后过期。**不要**显示“已取消”。
- **reRequesting**：同“请求中”，文案「正在重新申请配对码…」；期间旧码已不可用（按协议先取消再申请）——不显示旧码，防止用户核对到失效码。
- **approved**：切到获批过渡页（§6.3）；无需在等待页停留。

#### 6.2.2 组件树

```
Stack (全屏)
├─ AmbientBackground
├─ Column (safe area)
│  ├─ TopBar(56): IconButton(back, a11y 返回/取消) · Text 等待批准 · IconButton(help, a11y 配对帮助)
│  ├─ Scroll / Column (layoutWeight 1; 居中)
│  │  ├─ Eyebrow: live dot + Text 配对申请已发送
│  │  ├─ Text 等待你在电脑上批准 (24 Bold, center)
│  │  ├─ Text 说明 ×2 (14/22, center)
│  │  ├─ CodePlate (342×224, r32, clip)
│  │  │  ├─ Row: Text 配对码 · StatusPill(等待批准｜正在重试)
│  │  │  ├─ Row: Text codeA (4) · gap 24 · Text codeB (4)   // layoutWeight(1) 各半
│  │  │  │     a11y: "配对码 K 7 M 2 9 Q 4 X，请与电脑端核对"
│  │  │  ├─ Text 请与电脑端显示的配对码逐位核对
│  │  │  ├─ Divider
│  │  │  ├─ Row: clock + 有效期还剩 + mm:ss · Blank · 来源 IP …
│  │  │  └─ Progress(track 3, fill = remaining/total)
│  │  ├─ TextButton 在电脑上找不到这条申请？ ›   // 44 热区
│  │  ├─ Text 批准后会自动进入 DSH，无需在此页面操作。
│  │  ├─ (Spacer/layoutWeight)
│  │  ├─ Button 取消申请 (outline, 48h, full)
│  │  └─ TextButton ↻ 重新申请配对码 (44h)
│  └─ (状态变体替换：ApprovedView / ErrorState / Requesting / Denied / Expired / Cancelled / CancelUnknown)
```

#### 6.2.3 状态与动作语义表

| 事件 / 状态 | UI | 动作与注意 |
|---|---|---|
| 进入 pending | 显示官方 `code`、`expiresInMs` 倒计时、`sourceIp`（若有）、`pollIntervalMs` 轮询 | 倒计时用**单调时钟**（`Date.now` 可被改系统时间影响 → 用 `elapsedRealtime`/单调计时或每 tick 递减并定期校准）；deadline = 接收响应时刻 + expiresInMs。配对码用 `formatPairingCode`（4+4）。 |
| 轮询 `pending` | 无变化（不要闪 UI） | 严格 ≥ `pollIntervalMs`；后台/息屏可适当降频但不得丢失状态；回前台立即查一次。 |
| 轮询 429 `slow-down` | 不改 UI（保持等待） | 静默延后下一次；不要显示错误、不要弹 toast；仍保留预算逻辑。 |
| 轮询 503 `unavailable` / 5xx / 网络失败 | 首次失败：pill 切「正在重试」+ 小字「连接不稳定，正在重试…」；预算耗尽 → `无法确认配对状态` | 重试 3 次（延迟 2s/4s/8s 默认），保留同 `id+secret` + 码；成功后恢复；**不重发 request**。 |
| `slow-down`/`unavailable` 出现在 200 body 的防御 | 按等价语义处理（退避/重试） | 协议里它们实际是 429/503，代码仍做防御即可。 |
| `completed` | 立即切获批过渡（§6.3）；拿 `Set-Cookie` 的 Cookie 存 ArkWeb；随后进会话 | 若 Cookie 未收到/不合法：不能显示“已获批准，正在进入…”直到处理；进入“已获批准但登录未完成”错误（见下）。 |
| `approved` 中间态？ | 协议状态是 pending→completed（无独立 approved 状态返回）；**不要发明“等待批准后还有一个 approved 再 completed”的 UI 依赖** | 以 `completed` 为准；`cancel` 返回 `completed` 也按获批。 |
| `denied` | 拒绝态 | 停止轮询；不显示有效码；重新申请需新 `id+secret`。 |
| `expired` | 先静默 `HEAD /`（按协议 §10）：200 → 会话；否则 → 失效态 | 不立即断言过期；`HEAD /` 失败/401 后再走失效；也可尝试按取消旧请求再显示（协议建议）。 |
| `cancelled` | 已取消态（若用户主动取消成功则直接返回首页 + Toast，不展示本态） | 服务端返回 cancelled 一般来自其他流程；提供重新申请/返回首页。 |
| `cancel` 返回 `completed` | 直接进入获批过渡 | **不可**显示已取消；Cookie 已重发，保存并进入。 |
| `cancel` 返回 `denied` | 进入 denied 态 | — |
| `cancel` 失败 | `cancelUnknown` | 提供重试取消、仍然返回；说明可能仍有效；不要换新码（先取消旧）。 |
| 倒计时到 0 | 立即查一次 status；`expired` 处理同上；若网络失败 → 无法确认态 | 不自行把“0:00”当成功/失败；继续显示诚实状态；`00:00` 时停止进度条。 |
| 应用后台/回前台 | 回前台立即查 status（若已过 poll 时间）；倒计时按 deadline 重算 | 不因后台丢码；若已获批，回来直接进入。 |
| 屏幕旋转/尺寸变化 | 码板宽度自适应；码字号可降至 40/36；不截断 | 360 宽测试。 |
| 返回/取消 | 弹确认（见下） | — |
| 重新申请（pending） | 弹确认「重新申请配对码？」正文「当前配对码会立即失效，电脑端会出现一条新的配对申请。」按钮「继续等待」/「重新申请」；确认后先 cancel（必须确认成功，completed→获批）→ 等 ≥ 创建间隔（如需要）→ request 新 ticket；可能 429 busy → 提示稍后再试 | 失败：保留错误并在本页给出重试/返回，不显示旧码为有效。 |
| 重新申请（denied/expired/cancelled） | 可直接 request 新 ticket（不需取消旧）；loading → pending | 也受 1s 创建限流。 |
| `code` 缺失/非法 | 错误态「没有拿到有效的配对码」/「申请已失效」 | 未拿到合法 ticket 前不进入码板；不展示任何占位字符。 |

**取消确认对话框文案**

- 标题：`取消本次配对？`
- 正文：`取消后，电脑端的这条配对申请会失效。你可以随时重新申请。`
- 按钮：`继续等待`（次）/ `取消申请`（主，可保持中性/警示色；避免红色大按钮制造恐慌）
- 确认后：如果取消成功 → `pop` 回首页，输入保留，Toast `已取消配对申请`（2 s）。
- 若取消失败 → 转 `cancelUnknown`（不 pop）。

**重新申请确认文案**

- 标题：`重新申请配对码？`
- 正文：`当前配对码会立即失效，电脑端会出现一条新的配对申请。`
- 按钮：`继续等待` / `重新申请`。

**取消中 / 动作进行中**：按钮 loading、禁用重复点击；错误时恢复；页面不能卡死在 loading（每个请求有超时，失败回到可重试态）。

#### 6.2.4 文案表（等待页）

| 场景 | 文案 |
|---|---|
| 顶部标题 | `等待批准`（错误终态可用 `配对未完成`） |
| eyebrow | `配对申请已发送` |
| 主标题 | `等待你在电脑上批准` |
| 副文 | `打开电脑端 DSH 的「远程连接」页，`<br>`核对配对码后点击「批准」。` |
| 码标签 / 状态 pill | `配对码` / `等待批准`（recovering 时 `正在重试`） |
| 码说明 | `请与电脑端显示的配对码逐位核对` |
| 倒计时 / 来源 | `有效期还剩 04:32` / `来源 IP  192.168.3.36`（`sourceIp` 空则隐藏） |
| 帮助链接 | `在电脑上找不到这条申请？` |
| 说明 | `批准后会自动进入 DSH，无需在此页面操作。` |
| 按钮 | `取消申请` / `重新申请配对码` |
| recovering | `连接不稳定，正在重试…` |
| 无法确认 | 标题 `无法确认配对状态`；正文 `配对码可能仍然有效。请检查网络后重试查询，无需向电脑重复申请。`；按钮 `重试查询` / `取消申请`；链接 `返回首页` |
| 拒绝 | 标题 `配对申请未获批准`；正文 `你在电脑端拒绝了这次申请。如需连接，可以重新申请配对。`；小字 `若这不是你本人的操作，请检查电脑上的 DSH 页面。`；按钮 `重新申请` / `返回首页` |
| 失效 | 标题 `申请已失效`；正文 `配对码可能已过期，或电脑端 DSH 已重启。请重新申请，电脑端会生成新的配对码。`；卡片 `本次申请` / host / `配对码已失效，无法再用于批准` / pill `已失效`；提示 `重新申请后，请再次在电脑端核对新的配对码。`；按钮 `重新申请` / `返回首页` |
| 已取消 | 标题 `配对申请已取消`；正文 `本次配对已取消。如需连接，请重新申请。`；按钮 `重新申请` / `返回首页` |
| 取消失败 | 标题 `无法确认是否已取消`；正文 `此配对码可能仍然有效，并在有效期结束后自动失效。请重试取消，或稍后检查电脑端「配对申请」。`；按钮 `重试取消`；文字 `仍然返回` |
| 请求中 | `正在申请配对…` / `正在向电脑端 DSH 请求一次性配对码，请稍候。` |
| 重新申请中 | `正在重新申请配对码…` / `正在取消旧申请并向电脑端请求新的配对码。` |
| 已获批准但登录态未就绪 | 标题 `已获批准，但登录未完成`；正文 `电脑端已批准这次申请，但没能把登录状态交给 DSH 页面。请重试；若仍失败，请重新配对。`；按钮 `重试`（不重新申请，若 Cookie 可重取）/ `重新配对`（回首页）/ `返回首页`；视协议实现而定（见 §6.4） |

> **禁止**：`二维码`、`扫码`、`允许`、`秒`（除倒计时单位）、`绝对安全`、`已取消`（当取消结果未知时）、把 `expired` 只写成“已过期”。

#### 6.2.5 动效与无障碍

- **入场**：从首页 → 等待：系统/淡入+8 vp 上移 240 ms；码板淡入 220 ms（延迟 60 ms）；配对码**直接显示**（不做滚动/乱码/打字机式揭示，防止用户误读）。
- **脉冲**：`等待批准` pill 的暖点 2.8 s 呼吸（opacity .45–1、scale .92–1.08），外圈 halo 同步；码板边缘极淡 teal 扫光可选（5.2 s，极低对比）；进度条宽度按秒线性变化（1 s 步进可直接动画至下一秒宽度）。**不旋转码板、不旋转配对码、不闪烁文字**。
- **recovering**：pill 交叉淡入 180 ms；小字淡入；暖点改为 `warning` 色；**不**抖动、不警报音。
- **denied / expired**：图标 180 ms 缩放淡入（0.9→1）；标题淡入 200 ms；无循环。
- **reduced motion / 低算力**：关闭呼吸、扫光、shimmer；保留倒计时数字与进度条更新；转场变 120 ms 淡入（见 §8.3）。
- **触觉**：`completed` 可轻触一次；`denied/expired` 不震；不每秒震。
- **无障碍**：
  - 整块码板 `accessibilityGroup(true)`，`accessibilityText` 动态：`配对码 ${codeA} ${codeB}。请在电脑端 DSH 的远程连接页核对后点击批准。`
  - 每个字符单独读：传入 `code.split('').join(' ')` 的文本，屏幕朗读能逐位读出（如 `K 7 M 2 9 Q 4 X`）；可提供「逐位朗读」按钮可选（44 热区）。**不要**让屏幕朗读把 `K7M2 9Q4X` 当单词吞读。
  - 倒计时容器 `accessibilityText('配对码有效期还剩 4 分 32 秒')`；**不要每秒主动播报**（只随焦点读取）；≤30 s 时不重复播报；归零/失效时播报一次。
  - 关键状态变化主动播报（`announceForAccessibility`）：获批「配对申请已获批准，正在进入 DSH」；拒绝「配对申请未获批准」；失效「配对申请已失效」；无法确认「无法确认配对状态，配对码可能仍然有效」。
  - 按钮 `accessibilityText` 明确：「取消申请」「重新申请配对码」「返回」「配对帮助」；图标不丢标签。
  - 背景装饰弧 `accessibilityLevel('no')`；点状装饰不进入焦点。
  - 大字体：码字号自适应，分组不拆行；说明可换行；底部按钮 `minHeight 48`，可增高；页面 `Scroll`。
  - 色觉：等待/重试 pill 有文字，暖点仅辅助；`recovering` 状态同时有文字「正在重试」+ 小字。

---

### 6.3 获批过渡 ApprovedView

**目标**：在获批瞬间给一个明确、克制、<1 秒的正反馈，然后无缝进入会话；不要求用户点击。

#### 6.3.1 布局（390×844）

```
状态栏 36
        ✓ 配对完成  (check-circle 16 + 12.5 Medium brand)   y≈90..104 居中
                   ╭─────────────────╮
                   │  双弧接近合环     │   圆心 (195,312)；弧 r=64、描边 11、缺口 17°、旋转 −28°
                   │  radius 102 点线  │   暖点圆盘 r=28 + 深色对勾；外圈点线轨道 r=102（虚线 1/8）
                   ╰─────────────────╯   halo rx170；外层 r=86 细环
              已获批准 (24 Bold 居中)                  y≈462..490
              正在进入 DSH  • • •                      y≈510..526（15 Regular；三点 0.95/0.55/0.25）
         ┌────────────────────────────────┐
         │ ● 192.168.3.52:3080            │           170×36 胶囊居中 y=552..588
         └────────────────────────────────┘
                    ▓▓▓▓░░░░░░ (132×3)             y=634 细进度（不确定/循环 1.6s）
        首次载入可能需要一点时间，请保持页面开启。       y≈758..774 (12.5, 居中)
手勢条
```

- 无顶部栏、无返回；背景 mesh 同首页；页面淡入 180 ms。
- 标题/副文/主机 chip 按序 40 ms stagger 淡入；圆环 + 对勾为动画核心。

#### 6.3.2 动效时序（从收到 `completed` 起算）

| 时间 | 事件 |
|---|---|
| 0 ms | 记录 `completed`；停止倒计时/轮询；轻触觉（可选）；进入 ApprovedView；暖点/弧从静态起始（缺口由 17° 开始闭合） |
| 0–420 ms | 两弧闭环：缺口 17°→约 14°?（视觉“合拢”）或从 28° 收至 17°，用 spring / `FastOutSlowIn`；同时 halo 扩散（opacity 0→峰值→回落）；暖点圆盘 scale 0.85→1，对勾 stroke 描边动画 0–280 ms（若用 path 或 `animation` 的 opacity+scale 简化，可做 0.7→1 + 淡入）；标题「已获批准」180 ms 淡入 |
| 420–700 ms | 保持展示；副文三点循环脉冲（每点错开 160 ms，1.2 s 周期）；细进度条循环（1.6 s，宽度 46→132） |
| 700–900 ms | 若 ArkWeb 会话已准备好（Cookie 已存、origin 一致）：推进到 WorkspaceView（300 ms 淡入）；否则仍在当前页并显示「正在进入 DSH…」，可延长至页面可显示（最大等待见下）。 |
| 任何时刻返回键 | 忽略（不 pop、不取消）；只有系统级退出/切后台可离开；回前台继续状态。 |

- **不要**在过渡页做 3 秒以上的品牌动画；总时长目标 **700–900 ms**；如 ArkWeb 首次加载慢，进入会话页后由会话页自己的 loading 承载，不要卡在过渡页。
- 若拿 Cookie 后进入会话失败（401 / 无法写 Cookie）：过渡页改为错误态「已获批准，但登录未完成」，按钮「重试」/「重新配对」/「返回首页」（见 §6.4）。**不要**反复假动画。
- reduced motion：合环直接显示终态，淡入 120 ms；总时长约 300 ms。

#### 6.3.3 文案与无障碍

- eyebrow：`配对完成`；标题：`已获批准`；副文：`正在进入 DSH`；ceiling caption：`首次载入可能需要一点时间，请保持页面开启。`
- a11y：进入时一次性 `announceForAccessibility('配对申请已获批准，正在进入 DSH')`；标题 `accessibilityLevel('yes')`；圆环/对勾装饰 `no` 或提供 `accessibilityText('已获批准')`；不重复播报。
- 此页面不显示配对码/来源 IP；host 可显示（来源 `authority` 的 host:port，去掉 `http://` 前缀，或原样 `192.168.3.52:3080`）。
- 页面不可返回；若用户从系统最近任务划掉应用，再次打开按「自动恢复会话」处理。

---

### 6.4 会话页 WorkspaceView（原生壳 + ArkWeb）

**目标**：用最少的原生壳，原样承载官方 DSH Web；加载/错误/离线/退出都有明确反馈；不修改官方页面、不注入脚本、不抢夺官方重连。

#### 6.4.1 布局

```
状态栏 36（透明/沉浸，图标随主题）
┌─────────────────────────────────────────────┐
│ (‹ 44)     192.168.3.52:3080 (14.5 M)   (⋯ 44)│ 标题栏 56；host 居中，过长省略（中间/尾部）
├─────────────────────────────────────────────┤ y=100 1 vp divider
│                                             │
│   ArkWeb（全屏，y≈101..844，避开底部安全区）   │
│   默认加载：http://<authority>/              │
│   - 首帧前：加载状态 / 2 vp 顶部进度线         │
│   - 已载入：官方 DSH Web 原样显示，不覆盖不注入 │
│                                             │
│   [离线横幅] 当前网络不可用，恢复后可继续使用     │ 非阻断，安全区下 8 vp
│   [错误覆盖层] 页面没有载入成功 / 需要重新配对    │ 全内容区，原生
└─────────────────────────────────────────────┘
```

- 标题栏：左返回 44 圆钮（a11y「返回」）；中 host `192.168.3.52:3080`（或 `host:port`，14.5 Medium；太长时 `ellipsis` 尾部，保留端口优先？——建议 `textOverflow: Ellipsis`，title 最多一行；可选下方 11 小字 `DSH 会话`。若 host 很长，允许 13.5 字号）；右更多 44 圆钮（a11y「更多操作」）。
- 标题栏背景：透明/画布色；若在 `Navigation` 标题栏中可 `.systemMaterial(THIN)`；单页自绘时用 `bg.canvas`（或半透明 canvas 85%）+ 底部 1 vp divider。**不要**做玻璃模糊条（v1）。
- 内容区：`Web({ src: origin + '/', controller })` 铺满；`expandSafeArea` 仅背景，Web 内容避开状态栏/手势条；`webview` 需要 `javaScriptAccess(true)`（官方 SPA 需要）、`domStorageAccess(true)`、`fileAccess(false)`、混合内容关闭（LAN HTTP 顶层；无需 HTTPS 混合）；不开启 `onInterceptRequest` 改写请求（除非保留全部头，见协议 §9.4）；不注入 JS（不调用 `runJavaScript` 修改 DOM）。
- 加载中：中心展示「正在打开 DSH 工作台…」+ 轻量三点/品牌小环（或仅 2 vp 顶部进度条 + 背景色），不要全屏白闪；首次加载 > 6 s 可显示「仍在载入…」小字（不假进度）；加载完成即完全交给 Web。加载用 `onPageBegin/onPageEnd`、`onProgressChange`、`onErrorReceive/onHttpErrorReceive`。
- 原生壳只做三件事：错误覆盖层、离线横幅、返回/更多；其余交官方 Web。

#### 6.4.2 组件树

```
Stack (全屏, safe area)
├─ AmbientBackground (可选：Web 不透明时不可见；加载/错误时透出)
├─ Column
│  ├─ TopBar (56): IconButton(back) · Text(host, center, ellipsis) · IconButton(more)
│  ├─ Divider 1vp
│  └─ Stack (layoutWeight 1)
│     ├─ Web({ src: origin, controller })  // 原样加载；背景色与主题一致
│     ├─ if loading → LoadingOverlay (转圈/三点 + 正在打开 DSH 工作台…)
│     ├─ if offline → OfflineBanner (顶部, 非阻断: wifi_off + 文案)
│     ├─ if loadError → ErrorOverlay (页面没有载入成功 + 说明 + 重新加载/返回连接页)
│     └─ if authLost → AuthOverlay (需要重新配对 + 说明 + 重新配对/返回)
├─ bindMenu(更多) → [重新加载, 退出此设备的登录]
└─ AlertDialog / 自定义确认层：离开 DSH？ / 退出此设备的登录？
```

#### 6.4.3 状态与文案

| 状态 | 触发 | 原生 UI | 文案 |
|---|---|---|---|
| loading | 首次导航/重新加载 | 内容区中心轻量 loading；顶部 2 vp 进度条（`onProgressChange`） | `正在打开 DSH 工作台…`；>6 s 追加小字 `仍在载入，请稍候…` |
| ready | 主文档 200 且 JS 加载完成 | 无覆盖；官方页面 | —（不显示「已连接」等连接质量断言；host 足以） |
| offline | 系统默认网络不可用（网络管理监听） | 顶部非阻断横幅（圆角 12，`warningBg` 或 `bg.card`+图标，图标 `wifi_off`，高 40–44，左右 16，安全区下 8）；不遮 Web 交互 | `当前网络不可用，恢复后可继续使用。`（恢复后自动收起，不自动 reload；官方 Web 自行重连） |
| main-frame error | `onErrorReceive`/`onHttpErrorReceive`（主文档）或加载超时（约 15 s 无 pageEnd） | 全内容区原生错误态：`error` 圆底图标（或 `warning`），标题 20/24 Bold，正文，按钮 | 标题 `页面没有载入成功`；正文 `请检查网络连接，并确认电脑端 DSH 仍在运行，然后重新加载。`；主按钮 `重新加载`；次按钮 `返回连接页`；若网络恢复提示可在返回后重试 |
| authLost | 加载后主文档 401（Cookie 无效/过期/authority 变了）、或官方页面显示未授权（无法注入 JS 检测 → 以 HTTP 401 为主） | 全内容区原生遮罩：`lock`/`shield` 图标，标题 | 标题 `需要重新配对`；正文 `这台设备的登录状态已失效，或尚未获得批准。请返回连接页重新申请配对，配对成功后会自动进入工作台。`；主按钮 `重新配对`（回首页、预填 host、自动进入申请流程或让用户点申请）；次按钮 `返回连接页` |
| approvedButLoginFailed | 过渡页拿到 completed 但写 Cookie 失败/无法建立会话 | 过渡页或会话页错误态 | 标题 `已获批准，但登录未完成`；正文 `电脑端已批准，但没能把登录状态交给 DSH 页面。请重试；若仍失败，请重新配对。`；按钮 `重试` / `重新配对` / `返回首页` |
| leaveConfirm | 返回按钮/手势 | 原生 AlertDialog 或自定义确认层（32 r；遮罩 38%/58%） | 标题 `离开 DSH？`；正文 `返回连接页后，本机登录状态会保留，可直接再次进入。`；按钮 `继续使用` / `返回首页` |
| moreMenu | 点更多 | `bindMenu`（系统材质）或 ActionSheet | 项：`重新加载`、`退出此设备的登录`（`error` 色） |
| logoutConfirm | 更多→退出此设备的登录 | 原生 AlertDialog/确认层 | 标题 `退出此设备的登录？`；正文 `将清除本机保存的登录状态并返回连接页，但不会撤销电脑端 DSH 的登录记录。如需撤销，请在电脑端 DSH 的设备列表中退出此设备。`；按钮 `取消` / `退出登录`（error 色）；成功后回首页 + Toast `已清除本机登录状态` |
| exit to home | 离开确认→返回首页 | 回到首页；最近连接保留；可再次进入（Cookie 有效则进入，失效则 401 流程） | Toast 可选：无需 |
| menu reload | 更多→重新加载 | 重新加载 `origin/`；清错误覆盖层 | 无 toast；加载中按 loading |

**另**：若实现把 401 识别为官方匿名登录页（无 Cookie）而不是错误，则**不要**让用户进入一个应用内嵌的官方配对页而又绕回自己的配对流程——按协议，我们通过原生 pairing API 完成配对，401 应展示「需要重新配对」覆盖层（避免双重流程混淆）。若因特殊原因显示了 401 页面，必须在页面出现前拦截并进入 authLost。

#### 6.4.4 ArkWeb 技术要点（与协议 §9.4 对齐）

- **origin 必须严格等于 `authority`**（`http://<ip>:<port>`，含端口，无尾斜杠差异）；不要用 `localhost`、`127.0.0.1`、主机名别名替换；不同 authority 的 Cookie 不通用（Cookie 名含 authority 哈希）。
- 获批后的 Cookie 通过 ArkWeb `WebCookieManager` 写入对应 URL（保留 `Path=/; Max-Age=...; HttpOnly; SameSite=Strict`；HTTPS 时 `Secure`）；不要让 JS 读 Cookie；不把 Cookie/secret 写日志。
- **不要**拦截/重写 `Host`、`Origin`、`Cookie`、`Set-Cookie`、`Sec-Fetch-*` 请求头；不要做会改 Origin 的代理。
- 不注入 JS、不改 DOM、不注入自定义 CSS、不 `runJavaScript` 操纵官方页面；不 `onInterceptRequest` 改写 HTML。官方页面自身负责 `/api/remote.mux` WS 与重连。
- 主题：`Web` 的 `darkMode(WebDarkMode.Auto)` 跟随系统（或按应用外观 P1 设置映射）；不开启 `forceDarkAccess`（避免破坏官方配色）。原生壳颜色跟随同一主题，页面背景色与 `bg.canvas` 一致，避免加载时白闪（浅色用 #FFF 或 canvas；深色用 `#080C11`）。
- 明文 HTTP：系统网络策略必须允许 cleartext 访问局域网 HTTP 目标（HarmonyOS 网络安全配置按官方文档；Node 侧/主机侧不强制 HTTPS）；在设置/隐私页如实告知。
- 外部链接：官方页面内若出现打开外部浏览器链接（`onLoadIntercept` / `onOpenInNewWindow`），默认在系统浏览器打开（或不拦截交给 Web），不要劫持；本应用不主动放外部链接。若需要限制域名，仅放行 `authority` origin 与官方页面需要的外部资源（若官方页面无外部资源则无需）。
- `onErrorReceive` 只对主文档显示全屏错误；子资源失败（图片/字体）不覆盖页面，交给官方 Web；`onHttpErrorReceive` 主文档 401 → authLost；其他 4xx/5xx → main-frame error（或官方页面自带错误）。
- 生命周期：应用后台回来、切网（Wi‑Fi↔蜂窝）后**不自动 reload**，让官方 Web 自连；仅当主文档失败时才由用户「重新加载」。
- 返回手势：在 ArkWeb 内若有多级页面历史（官方 SPA 内部路由），优先让 Web 自身消费返回；当 Web 无可回退历史时再触发「离开 DSH？」。实现可用 `controller.accessBackward()` / `backward()`（以 API 26 文档为准）；若官方 SPA 用 History API，确保不把内部路由误当离开会话。**离开会话**只在「返回首页」确认后发生；不因一次返回就丢会话。
- 会话播放媒体/文件选择/剪贴板等权限：v1 不主动申请；若官方页面需要粘贴/上传，按系统弹窗由用户决定；不静默授权。

#### 6.4.5 无障碍

- 返回/更多按钮 `accessibilityText('返回')` / `更多操作`；host 标题 `accessibilityText('当前会话，192.168.3.52:3080')`；Web 内容由 ArkWeb 自身无障碍树负责；错误覆盖层标题 `accessibilityLevel('yes')` 并在出现时播报；离线横幅首次出现播报一次（不重复）；确认层焦点移入对话框，关闭后回到触发按钮；Web 区域可聚焦时不要抢走系统返回手势。

---

### 6.5 设置 SettingsSheet / 设置页

入口：首页右上角设置圆钮（a11y「设置与关于」）。形态：`bindSheet`（半模态，32 vp 圆角、系统标题/拖拽条、系统材质；推荐在当前单页实现中使用）或 `NavDestination` 子页；内容与顺序一致。标题：`设置`（或 `设置与关于`）。底部遵守安全区，可滚动。

**分组与行（浅色/深色同结构；分组标题 12.5 Medium 三级色；卡片 16 r；行高 56）**

| 分组 | 行 | 右侧 | 行为 / 文案 |
|---|---|---|---|
| 通用 | 外观 | `跟随系统` + › | **v1 只读**：打开说明小字「当前跟随系统浅色/深色外观；手动切换为后续版本」或仅展示值（**不弹假选择器**）。若实现手动切换（P1）：`bindSheet` 三选一（跟随系统/浅色/深色），选中带 `check` + 品牌色；说明「仅影响 DSH Remote 界面与网页容器深浅色；DSH 页面内主题以电脑端官方设置为准」。 |
| 通用 | 自动恢复会话 | `Toggle`（默认开） | 副说明（行下小字或说明卡）：`启动时自动进入上次已配对的工作台`。关闭后冷启动停在首页。立即生效并持久化。 |
| 通用 | 清除最近连接 | `trash` 图标（三级色） | 仅清除本机地址记录，**不退出当前会话/不清 Cookie**；若有最近记录，弹确认 `清除最近连接？` → `将清除本机记住的电脑地址，不会退出当前登录。` `取消` / `清除`（error 或中性）→ Toast `已清除最近连接`；无记录时禁用（opacity 0.45）或隐藏。 |
| 隐私与安全 | 配对与数据说明 | › | 打开隐私与安全页（完整文案见 §6.7）。 |
| 隐私与安全 | 退出此设备的登录 | `logout` 图标（`error` 色） | 行文字 `error` 色；确认层（见 §6.4.3 logoutConfirm）；成功后清本机 Cookie/会话状态并回首页 + Toast `已清除本机登录状态`；**如实说明不撤销电脑端记录**（确认正文必须包含）。无登录态时禁用/隐藏。 |
| 关于 | 关于 DSH Remote | `0.1.0`（实际版本）+ › | 打开关于页/展开关于卡：品牌标记 + 名称/「远程工作台」+ 版本 + 第三方声明 + 隐私摘要 + 开源许可（如无可写「本应用使用系统组件与自绘素材，无第三方开源库」按实际）。**版本号以工程实际为准**（视觉稿 1.0.0 仅示例；当前主线为 0.1.0）。 |
| 底部说明 | — | — | `DSH Remote 0.1.0 · 独立第三方客户端`（12 三级色居中）；如需说明 HTTP：`第一版仅支持可信局域网内的 HTTP 连接，传输未加密。请勿将 DSH 端口暴露到公网。`（可在隐私与安全页与设置底部同时出现，避免只在深处告知） |

**关于 / 第三方声明（必须出现在关于或设置中，建议原文）**

> DSH Remote 是独立的第三方客户端，与 DeepSeek 官方无隶属或合作关系。DeepSeek Harness 的名称与界面归其权利人所有。
> 配对采用 DeepSeek Harness 官方远程连接协议；工作台由 ArkWeb 原样加载 DSH Web，不改动电脑端数据或权限。配对始终由 DSH Web 端批准。应用不会读取你的 DSH 密码或登录令牌。

**外观说明（v1）**：资源色使用 `resources/base` + `resources/dark` 自动适配系统深浅色；「外观」行展示当前实际值（`跟随系统`）。不提供“假的浅色/深色”选项。若 P1 做手动切换：需要 `ApplicationContext.setColorMode`（或等效 API，按 SDK 为准）+ ArkWeb `darkMode` 同步 + 持久化 + 全页资源回归；设计稿已提供两套色彩，切换验收时两套都过。

**确认层规范**：原生 `AlertDialog` 优先；若自定义：圆角 32、遮罩 `scrim`、内边距 24、标题 20 Bold、正文 14 `text.secondary`、按钮区横向两个 48 高胶囊（主按钮在右）或纵向；按钮文案具体（`取消` / `清除` / `退出登录`），不使用「确定/否」；危险动作用 `error` 色文字/底色但避免大面积红底（可用 tint 底 + error 文字）；点遮罩/返回 = 取消（与「取消」等价）。

**动效**：`bindSheet` 由系统提供（弹簧/非线性形变，随设备算力与系统光感设置自适应）；Toggle 用系统动画；确认层用系统 Dialog 动画；自定义层 180 ms 遮罩淡入 + 0.96→1 面板淡入；无额外装饰动画。

**无障碍**：每行 `accessibilityGroup(true)` + `accessibilityText`（含行名、当前值/状态，如「自动恢复会话，已开启」；Toggle 用 `accessibilityDescription` 或原生语义）；`外观` 值可读；trash/logout 图标按钮 a11y 明确（「清除最近连接」「退出此设备的登录」）；确认层焦点陷阱；关闭后焦点回入口；行高 ≥56；开关热区用原生。

---

### 6.6 隐私与安全页（建议原文，可放设置内或独立子页/半模态）

标题：`隐私与安全`（返回/关闭）。

**正文（短段落 + 小标题；14/22 正文，`text.secondary`；标题 16 Medium `text.primary`）**

1. **数据留在本机**
   DSH Remote 不收集、不上传你的使用数据，不含广告，也不接入第三方统计 SDK。你输入过的电脑地址与「最近连接」只保存在本机；清除最近连接即可删除。
2. **配对如何生效**
   配对申请由你在手机发起，配对码由电脑端 DSH 生成并返回。只有能在电脑上打开 DSH Web「远程连接」页的人，才能核对配对码并点击「批准」。应用内不提供批准或拒绝，也不会代替你批准。
3. **登录状态**
   获批后，电脑端 DSH 会向本机发放一个仅用于当前地址的登录凭据（Cookie），由系统 ArkWeb 的 Cookie 管理器保存，仅用于访问你填写的这台电脑。应用不会读取你的 DSH 密码或电脑上的其他数据，也不会把登录凭据发送到任何第三方。
4. **关于 HTTP 明文**
   第一版通过局域网 HTTP 直连电脑上的 DSH，传输未加密。请只在可信的局域网内使用，不要在公共 Wi-Fi 下连接，也不要把 DSH 端口暴露到公网。如果电脑端 DSH 页面显示 HTTP 明文警告，请知悉并自行判断网络是否可信。
5. **如何撤销访问**
   在「设置 → 退出此设备的登录」可清除**本机**保存的登录状态，这不会撤销电脑端 DSH 的登录记录。如需让某台设备彻底退出，请在电脑端 DSH 的设备/登录列表中退出该设备；重启电脑端 DSH 后，旧的登录链接与凭据也可能失效（以 DSH 行为为准）。
6. **应用不会做的事**
   不显示二维码，不提供「批准/拒绝」，不生成或补全配对码，不伪造登录态，不修改官方 DSH 页面，不注入脚本，不记录或展示你的配对凭据。
7. **电脑显示「当前地址无法用于跨设备登录」？**
   这是电脑端 DSH 的地址提示：如果 DSH 监听在 `0.0.0.0` 或不受信任的地址，手机无法用它配对。请在电脑上确认 DSH 使用局域网 IP 启动，并在 DSH Web「远程连接」页看到可用的访问地址后再试。帮助页附有 `--host` 示例。

- 链接：「查看帮助」「关于 DSH Remote」；无外链/无追踪。
- 此页可与 HelpSheet、Settings 中的说明复用同一文案源；**实现时不要出现“绝对安全”“端到端加密”等与 LAN HTTP 事实不符的字样**。

---

### 6.7 关于 About

- 顶部：大号品牌标记 120–150；`DSH Remote`（h1 或 24 Bold）；`远程工作台`（13，字距 3，三级色）；版本 `0.1.0`（实际值）12.5 三级色。
- 声明卡（16 r，p20）：
  - 第三方声明（原文见 §6.5）。
  - `配对由电脑端 DSH 批准；应用不提供批准或拒绝。`
  - `第一版仅支持局域网 HTTP；请只在可信网络中使用。`
- 行：`隐私与安全` ›（如隐私是独立页）；`开源许可`（列出系统组件；本设计无第三方素材；实际依赖以工程 `LICENSE`/包清单为准）；`帮助`。
- 底部：`DSH Remote 0.1.0 · 独立第三方客户端`。
- 不出现：官方 logo、合作/认证徽章、“官方推荐”、夸大宣传语、联系方式（除非真实可用）。

---

### 6.8 空状态、边界与 P1 可选：局域网发现（发现中）

- **空状态**：
  - 首页无最近连接：不显示空卡，直接显示「开始之前」引导（首启）或仅输入卡（老用户清除记录后显示引导）。
  - 关于/许可无内容：不放空框，直接省略。
- **P1 可选：局域网发现**（v1 可不做；**若未实现，首页不出现「查找设备」入口、不出现任何“发现中”假状态**）：
  - 入口：输入卡下方文字按钮 `查找同一 Wi-Fi 下的 DSH 设备`（scan/radar 图标 16，brand 色，44 热区）；点击后进入 **发现中**：小雷达/双弧脉冲 + `正在查找同一 Wi-Fi 下的 DSH 设备…` + `停止查找`（44 热区）；不阻塞手动输入。
  - 发现结果：在输入卡下方/半模态列表显示设备项（`名称 · ip:port`，desktop 图标，点击填入并聚焦；不自动申请，用户确认后申请）；列表行 56 高。
  - 空结果：`没有发现设备` + 说明 `请确认电脑与手机连接同一个 Wi-Fi，DSH 正在运行并已开启「远程连接」。你也可以直接输入电脑的局域网地址。` + `重新查找`。
  - 失败：`查找失败` + `请检查网络后重试，或直接输入地址。`；不显示假设备、不做“发现 0 台”自动循环。
  - 发现协议/权限若未验证：不得上线该入口；发现结果也必须走同一官方配对流程（不跳过配对码）。
- **其他边界**：非常长的 host（>30 字符）→ 标题栏/卡片单行省略 + 完整值可在辅助文本/复制；手输含空格/大小写 → 归一化；系统时间被修改 → 倒计时用单调时钟不受影响；应用切后台/锁屏 → 回前台重查；旋转 → 不崩；网络极慢 → loading 文案 + 超时错误；系统语言非中文 → v1 中文，不强制英文（可后置 i18n）。

---

## 7. 微文案规范

### 7.1 语调（Voice）

- **克制、准确、第二人称、动词开头**。像一位可靠的同事实时告诉你“现在发生了什么、下一步做什么”。
- 使用「你」而不是「您」；不使用感叹号（除非极端错误也禁用）；不使用 emoji 充文案（图标用 SVG）；不用网络流行语、拟人化卖萌、夸张承诺。
- 句子短；标题 ≤ 14 个汉字（单行）；正文 ≤ 2–3 行；按钮 2–5 个字，动宾结构（`申请配对`、`取消申请`、`重新申请`、`返回首页`、`重新加载`、`继续使用`、`退出登录`）。
- 不确定就明说：`可能仍有效`、`无法确认`、`请稍后重试`、`以电脑端为准`。不把“未知”写成“失败/过期/已取消”。
- 状态变化用同一词：`配对申请`、`配对码`、`批准`、`拒绝`、`生效/失效`、`登录状态`、`工作台/DHS`。
- 引号：界面中文统一用「」与『』（嵌套）；英文术语两侧加半角空格（`运行 DSH 的电脑`）；数字与单位 `30 秒`、`1 秒`、`5 分钟`；HTTP 方法/路径用反引号仅在文档/帮助；不展示 `id/secret`。
- 简体中文，半角标点仅在英文/数字之间；省略号用 `…`（单个 U+2026），不用三个点；破折号少用。
- 数量/时间：倒计时 `mm:ss`；相对时间 `今天 14:32` / `昨天 09:10` / `12 月 16 日 20:05`（最近连接）；不写“刚刚”除非 <1 分钟且不误导。

### 7.2 术语与用词对照

| 用 | 不用 | 原因 |
|---|---|---|
| 批准 / 拒绝 | 允许 / 同意 / 通过 | 与官方 DSH Web 中文按钮一致（批准/拒绝） |
| 配对码 | 验证码、口令、二维码、PIN、安全码 | 官方术语；不是二维码，不是账号验证码 |
| 远程连接 | 远程设置、连接设置 | 官方页面名；加「」 |
| 配对申请 | 登录请求、配对请求 | 官方卡片名；加「」 |
| 申请已失效 | 已过期（仅指 expired 时） | expired 涵盖不存在/secret 不符/authority 不符 |
| 电脑端 / 电脑上的 DSH | 服务端、主机、服务器 | 用户视角；技术文档才用服务端 |
| 电脑地址 / 局域网地址 | 服务器地址、URL、域名 | 面向普通用户；格式示例给 `ip:端口` |
| 进入 DSH / 进入工作台 | 登录 DSH、连接成功 | 配对 ≠ 账号登录；避免混淆 |
| 退出此设备的登录 / 清除本机登录状态 | 注销、退出账号 | 无账号体系；仅是清除本机 Cookie |
| 重新申请配对码 | 刷新、重新加载 | 明确是新建申请（旧码失效），不是刷新页面 |
| 返回首页 / 返回连接页 | 取消（用于取消申请时） | 区分「取消申请」与「离开页面」 |
| 继续使用 / 返回首页 | 是 / 否 | 明确后果，避免抽象确认 |

### 7.3 禁用词与不实表述（验收红线）

- 禁用：`秒连`、`秒开`、`极速`、`零延迟`、`绝对安全`、`100% 安全`、`银行级加密`、`端到端加密`（LAN HTTP 下不成立）、`永不掉线`、`全面兼容`、`官方出品`、`官方客户端`、`官方认证`、`官方合作`、`华为官方推荐`、`扫码即连`、`无需电脑确认`、`自动批准`。
- 不宣称“密码/账号保护”：我们只用配对码 + 电脑端批准 + Cookie；诚实描述为“配对码 + 电脑端确认”。
- 不写“我们不会收集任何数据”如果 DSH 页面自身可能产生数据/统计；准确说法是「DSH Remote 不收集、不上传你的使用数据」。
- 不写“已连接”“连接稳定”等没有依据的状态；会话页只显示 host；加载/错误才由原生覆盖层描述。
- 不把示例值写成真实值（`192.168.3.52`、`K7M2 9Q4X`、`04:32` 等只出现在设计稿/占位）。
- 不出现「华为」「HUAWEI」品牌名作为出品/背书（技术文档中可写 HarmonyOS/HarmonyOS 7、ArkUI、ArkWeb 等平台名）；不出现 DeepSeek 官方 logo/鲸鱼图形。

### 7.4 常用句式模板

- 标题：`事件/结果`（`申请已失效`、`配对申请未获批准`、`页面没有载入成功`）。
- 正文：`原因（可能） + 现在能做什么`（`配对码可能已过期，或电脑端 DSH 已重启。请重新申请，电脑端会生成新的配对码。`）。
- 不确定：`可能…` + `请…`（`此配对码可能仍然有效，并在有效期结束后自动失效。请重试取消…`）。
- 安全提示：`只做/不做 + 原因`（`第一版仅支持可信局域网内的 HTTP 连接，传输未加密。请勿将 DSH 端口暴露到公网。`）。
- 拒绝/失效：先共情、不指责（`你在电脑端拒绝了这次申请。如需连接，可以重新申请。`），不写“操作失败”“错误！”。
- 按钮：动词 + 宾语；同一屏两个按钮主次清晰（主按钮在底部满宽或右侧）；确认层中按钮文案写具体动作（`取消申请`、`继续等待`、`退出登录`），避免「确定」。

### 7.5 标点与排版细则

- 中文引号「」；嵌套『』；英文术语前后空格；`Wi-Fi`（连字符，大写 W/F，小写 i）；`ip:端口`（全小写 ip 或 `IP:端口` 均可，界面建议用「IP:端口」或形式 `192.168.1.8:3080`；保持一致）；`DSH` 全大写；`DSH Remote` 中间空格；`HarmonyOS 7`；`ArkWeb`。
- 倒计时 `04:32`（不写 `4:32`，不用“分/秒”缩写）；`有效期还剩` 后接值；不写“仅剩”除非 ≤30 s 可换 `仅剩 00:28`（可选，语义更紧迫但仍克制）。
- 省略号只用于进行中（`正在申请配对…`）；加载文案不带三点循环动画以外的标点。
- 数字使用半角；范围用 en dash `1–65535`（文档与校验错误）；界面按钮不用数字开头。
- 版本号 `0.1.0`，不写 `v0.1.0`（句首/标签可 `版本 0.1.0`）。

---

## 8. 动效与触觉规格

### 8.1 动效清单

| # | 对象/触发 | 属性 | 时长/曲线 | 循环 | 静态/低算力回退 |
|---|---|---|---|---|---|
| M1 | 主按钮按下/松开 | scale 1→0.98→1；亮度 -4% | 按 100 ms；松 180 ms `springMotion` | 否 | 仍可有颜色按压（`brand.pressed`） |
| M2 | 输入框聚焦/失焦 | 边框色、外环 opacity | 160 ms `FastOutSlowIn` | 否 | 直接切换 |
| M3 | 错误块出现/消失 | opacity 0→1，translateY 4→0 | 180 ms `FastOutSlowIn`；消失 120 ms `EaseIn` | 否 | 直接显示 |
| M4 | 首页→等待 | 淡入 + 8 vp 上移（或系统 Navigation 右进转场） | 240–300 ms `FastOutSlowIn` | 否 | 120 ms 淡入 |
| M5 | 等待 pill 暖点/光晕 | opacity .45↔1；scale .92↔1.08；halo alpha 0.10↔0.22 | 2800 ms `EaseInOut` 往返 | 是 | 静态；仅文字“等待批准” |
| M6 | 码板边缘微扫光（可选） | 线性渐变位置/透明度 | 5200 ms 线性 | 是 | 关闭 |
| M7 | 倒计时进度条 | width（按剩余比例） | 每秒线性到下一值（或 1s 步进） | 否 | 仍更新数字/宽度 |
| M8 | 倒计时 ≤30s | 数字/进度条颜色→warning | 200 ms | 否 | 直接变色 |
| M9 | recovering pill 切换 | 交叉淡入/文字替换 | 180 ms | 否 | 直接切换 |
| M10 | 获批：合环 | 缺口角/旋转→闭合（或透明度+scale 终态） | 0–420 ms `springMotion`/`responsiveSpringMotion` | 否 | 直接终态 |
| M11 | 获批：暖点/对勾 | scale .85→1；对勾 opacity/描边 | 0–300 ms `FastOutSlowIn` | 否 | 直接显示 |
| M12 | 获批：三点/细进度 | 三点错峰 1.2s；细条 1.6s 往返 | 循环（仅过渡页可见） | 是 | 静态点 + 条 |
| M13 | 获批→会话 | 淡入/系统转场 | 300 ms | 否 | 120 ms |
| M14 | shimmer（重新申请占位） | 渐变位移 | 1200 ms 线性 | 是（≤1.5s 后多半完成） | 静态底块 |
| M15 | Toast/Dialog/Sheet | 系统默认（含 API 26 材质/空间动效） | 系统 | — | 系统自动降级 |
| M16 | 离线横幅 | 高度/opacity 展开收起 | 200 ms | 否 | 直接出现 |
| M17 | Toggle | 系统默认 | 系统 | — | 系统 |
| M18 | 错误覆盖层 | 淡入 200 ms | 200 ms | 否 | 直接 |

**禁止**：整页缩放入场/旋转；文字闪烁；配对码“滚动开奖”；超过 1 s 的品牌页动画；震动+声音同时报警；循环动画同时超过 2 处（等待页仅 M5 + 可选 M6；获批页 M10–M12 短时）。
**性能**：仅 transform/opacity/颜色/宽度，不驱动布局大面积重排；动画对象 ≤ 少量；页面不可见（onHidden/onPageHide/后台）时暂停 M5/M6/M12；`animator` 统一管理；不用 JS 定时器驱动帧。

### 8.2 关键时序（获批 → 进入）

```
t0  status=completed（或 cancel 返回 completed）
    ├─ 停止轮询/倒计时；保存 Cookie（ArkWeb WebCookieManager）
    ├─ 播报；轻触觉（可选）
    └─ 切 ApprovedView；t0+0..420ms 合环；t0+450ms 标题/对勾稳定
t0+700..900ms  → 导航到 WorkspaceView（开始加载 authority/）
    ├─ 成功：官方 DSH Web 显示（首帧后移除 loading）
    └─ 401/失败：authLost / loadError 原生覆盖层
```
> 轮询到 `completed` 的延迟最大约 `pollIntervalMs`（默认 2 s）→ 用户从点击「批准」到看见获批最多约 2–3 s；不要写“立即/秒进”。（文档不承诺秒数。）

### 8.3 减弱动效与设备算力

- 定义全局 `REDUCE_MOTION`（可后续接系统无障碍/省电/低算力设置；v1 至少由代码常量或设置项驱动）：为 true 时停用 M5/M6/M12/M14 循环，转场 120 ms 淡入，合环直接终态，M11 直接显示；**状态文本与倒计时仍更新**；获批仍停留 ~300 ms 后进入。
- 设备低算力（API 26 材质自动降级）：不依赖 `systemMaterial` 呈现任何必要信息；不透明纯色顶栏/按钮仍可读。
- 若系统开启“省电模式”/应用退后台：暂停循环动画与轮询降频；recovering 时不疯狂重试（遵循协议退避）。
- 帧率目标：等待页/获批页 60 fps（模拟器按实际）；不允许因背景 blur/大阴影导致掉帧；真机走查时观察滚动与转场。

---

## 9. 无障碍规格（Accessibility）

### 9.1 对比度

- 见 §4.1.3；所有文本 ≥4.5:1（大字 ≥3:1）；图形/边框 ≥3:1（输入框聚焦边框、Toggle 轨道与背景、进度条填充与轨道）。**不能只靠颜色**：状态 pill 有文字、错误块有图标+标题+正文、倒计时数字、离线横幅有文字、连接失败有标题。
- 深/浅色两套均需实测（可在模拟器截图取样或 `design/assets/tools/check-contrast.mjs` 校验 token 组合）。

### 9.2 字号缩放与布局

- 所有文本用 `fp` 并跟随系统；不通过 `fontSize(vp)` 锁定正文。
- 关键约束：1.75× 系统字体下：首页标题可换行、卡片可撑高、按钮文字不截断；配对码不截断且完整可读（`minFontSize` 回退）；等待页说明换行、按钮可增高、页面可滚动；设置行可两行；底栏不被挤出屏幕。
- 不用固定 `height` 包文字（用 `constraintSize({ minHeight })`）；不写 `maxLines(1)` 于标题/说明（按钮可 1 行但需 `minHeight` 增长，若空间不足可允许 2 行）；配对码例外（`maxLines(1)` + `minFontSize`）。
- 屏幕阅读器（屏幕朗读）开启时，图标按钮必须有 `accessibilityText`；装饰性图形 `accessibilityLevel('no')` 或 `accessibilityGroup` 合并。

### 9.3 屏幕朗读标签与播报

| 元素 | accessibilityText / 做法 |
|---|---|
| 设置圆钮 | `设置与关于` |
| 帮助圆钮 | `配对帮助`；返回圆钮 `返回`（等待页可 `返回并取消配对` 更明确） |
| 输入框 | `电脑地址` + 提示例；前缀 `http://` 不单独聚焦；清除钮 `清空地址` |
| 主按钮 loading | `正在申请配对`；`accessibilityLevel('yes')` 或 `accessibilityState({ disabled: true })` |
| 配对码板 | 分组读出：`配对码 K 7 M 2 空格 9 Q 4 X。请与电脑端显示的配对码逐位核对。`；整块 `accessibilityGroup(true)` |
| 状态 pill | 文本已含；不加冗余 `按钮` 语义 |
| 倒计时 | `配对码有效期还剩 4 分 32 秒`（只读）；不逐秒播报 |
| 错误块 | `accessibilityGroup(true)` + 标题+正文；出现时 `announceForAccessibility`（如「连接不到这台电脑。请确认…」） |
| 状态变化 | `completed`：`配对申请已获批准，正在进入 DSH`；`denied`：`配对申请未获批准`；`expired`：`配对申请已失效`；`recoverFailed`：`无法确认配对状态，配对码可能仍然有效`；`authLost`：`需要重新配对`；离线：`当前网络不可用`（只播一次） |
| 更多/菜单项 | `重新加载`、`退出此设备的登录`（含“会清除本机登录状态”说明可在描述） |
| 确认层 | 焦点移入标题；按钮可读；Esc/返回 = 取消；关闭后焦点回触发控件 |

- 播报实现：`@kit.AccessibilityKit` 的 `accessibility.sendAccessibilityEvent({ type: 'announceForAccessibility', bundleName: 'com.asmh1989.dshremote', triggerAction: 'common', textAnnouncedForAccessibility: '...' })`（需创建组件实例后调用；以 SDK 为准）。不要对每秒倒计时/轮询结果播报；避免重复播报。
- 焦点顺序：按视觉顺序（顶栏 → 输入 → 清除 → 主按钮 → 链接/卡片）；弹层内焦点陷阱；Toast 不作为关键信息的唯一载体（错误必须同时有内联/覆盖层持久文案）。
- 触控：见 §4.9；不用 hover-only 信息；`onClick` 与无障碍 `action` 都能触发。
- 色觉：状态通过图标形状 + 文案区分（等待=暖点+文字；重试=文字；拒绝=close/文字；失效=clock/文字；错误=warning/文字）；暖色/青色不置于是非唯一线索。
- 动效：见 §8.3；不闪烁（频率 <3 Hz）；自动播放动画有静态回退。
- 键盘：可达全部控件；Enter 提交地址；无键盘陷阱；焦点样式可见（2 vp brand 环）。
- 语言：`zh-CN`；`accessibilityText` 与可见文案一致（英文术语保留英文）。

---

## 10. ArkUI 实现映射（API 26）

### 10.1 资源与 token

- 颜色：`entry/src/main/resources/base/element/color.json`（浅）与 `entry/src/main/resources/dark/element/color.json`（深）同名 key；命名建议：`bg_canvas, bg_card, bg_subtle, text_primary, text_secondary, text_tertiary, brand_primary, brand_text, brand_tint, on_brand, on_tint, border_hairline, border_default, divider, status_warning, status_warning_bg, status_error, status_error_bg, code_top, code_bottom, on_ink, on_ink_muted, ember, aurora …`。组件只引用 `$r('app.color.xxx')`；渐变里用 `[[$r('app.color.code_top'), 0], [$r('app.color.code_bottom'), 1]]`。**禁止**组件内写死 HEX（除设计稿/预览）。
- 媒体：`resources/base/media/` 放浅色背景、浅色品牌标记、`icons/light` 图标；`resources/dark/media/` 放深色同名资源（`bg_mesh.png`、`brand_mark.png`、`ic_*.svg`），代码同名 `$r('app.media.xxx')` 自动切换。品牌标记两套必须名字一致、路径对应（浅/深）；**不要**只放一套、用 `fillColor` 给多色标记染色。
- 字符串：关键文案放 `resources/base/element/string.json`（便于校对与后续 i18n；v1 中文）。占位符 `%s` 注意使用 `$r('app.string.xxx', ...)`。
- 尺寸/圆角/间距/字阶：集中 `ThemeTokens`（`constants/Theme.ets`）或直接常量；不要散落魔法数（设计稿坐标除外）。
- 图标：`Image($r('app.media.ic_settings')).width(24).height(24).fillColor($r('app.color.text_primary'))`；需要动态色时用 `fillColor`（fill-only 已保证生效）；若使用 `supportSvg2(true)` 请只在 API 21+（本项目 API 26 无碍）；**不要**对 brand mark 用 `fillColor`。图标资源名建议 `ic_settings.svg` 等（无连字符）。

### 10.2 关键代码片段（示意）

**安全区与沉浸背景**

```ts
// EntryAbility: 全屏布局 + 透明状态栏（按 API 26 官方推荐方式）
// 页面中：
@State safeTop: number = 0; // vp
aboutToAppear() {
  const win = getContext().getLastWindowSync?.() // 以实际 window 获取方式为准
  // win.getWindowAvoidArea(window.AvoidAreaType.TYPE_SYSTEM).topRect.height -> px2vp()
}
// 背景：Image($r('app.media.bg_mesh')).width('100%').height('100%')
//        .objectFit(ImageFit.Cover)
//        .expandSafeArea([SafeAreaType.SYSTEM], [SafeAreaEdge.TOP, SafeAreaEdge.BOTTOM])
```

**主色按钮（无自定义状态覆盖系统点击态）**

```ts
Button({ type: ButtonType.Capsule, stateEffect: true }) {
  Row({ space: 7 }) {
    if (this.requesting) { LoadingProgress().width(18).height(18).color($r('app.color.on_brand')) }
    Text(this.requesting ? '正在连接…' : '申请配对')
      .fontSize(16).fontWeight(FontWeight.Medium).fontColor($r('app.color.on_brand'))
    if (!this.requesting) { Image($r('app.media.ic_arrow_right')).width(18).height(18).fillColor($r('app.color.on_brand')) }
  }
}
.height(52).constraintSize({ minHeight: 52 }).width('100%')
.backgroundColor($r('app.color.brand_primary'))   // 渐变可用 linearGradient
.borderRadius(26)
.enabled(!this.requesting && this.canSubmit)
.accessibilityText(this.requesting ? '正在申请配对' : '申请配对')
```

**输入框（前缀 + 清除 + 错误）**

```ts
Row() {
  Image($r('app.media.ic_globe')).width(19).height(19).fillColor($r('app.color.text_tertiary'))
  Text('http://').fontSize(14.5).fontWeight(FontWeight.Medium).fontColor($r('app.color.text_tertiary'))
  TextInput({ text: this.address, placeholder: '192.168.1.8:3080' })
    .type(InputType.URL)                    // 若 IME 不便输入冒号可退回 Normal；enterKeyType 保持 Go
    .enterKeyType(EnterKeyType.Go)
    .fontSize(16).fontWeight(FontWeight.Medium).fontColor($r('app.color.text_primary'))
    .placeholderColor($r('app.color.text_tertiary'))
    .backgroundColor(Color.Transparent)
    .padding({ left: 0, right: 0 })
    .layoutWeight(1)
    .onChange((v) => { this.address = v; this.clearErrorOnEdit(); })
    .onSubmit(() => this.submit())
  if (this.address.length > 0) {
    Button({ type: ButtonType.Circle }) { Image($r('app.media.ic_close'))... }
      .width(44).height(44).backgroundColor(Color.Transparent)
      .accessibilityText('清空地址')
      .onClick(() => { this.address = ''; })
  }
}
.height(56).padding({ left: 14, right: 4 }).borderRadius(16)
.backgroundColor($r('app.color.bg_subtle'))
.border({ width: this.hasError ? 1.5 : (this.focused ? 1.5 : 1),
          color: this.hasError ? $r('app.color.status_error') : (this.focused ? $r('app.color.brand_primary') : $r('app.color.border_default')) })
// 聚焦光环：外层 Stack 加 border 4 或 shadow；不要用大 blur
```

**配对码（两组各半、不截断）**

```ts
Row() {
  Text(this.codeA)
    .fontSize(44).fontWeight(FontWeight.Bold).fontColor($r('app.color.on_ink'))
    .letterSpacing(5).textAlign(TextAlign.Center).maxLines(1)
    .minFontSize(28).maxFontSize(44).layoutWeight(1)
  Text(this.codeB)
    /* 同上 */
    .layoutWeight(1)
}
.width('100%')
.accessibilityGroup(true)
.accessibilityText(`配对码 ${this.code.split('').join(' ')}。请与电脑端显示的配对码逐位核对。`)
// 注意：同时设置 fontSize 与 minFontSize/maxFontSize 时 fontSize 不生效（自适应字号规则），
// 若要控制自适应，给定宽度/布局约束并只设 min/max + maxLines；以真机/模拟器验证为准。
```

**状态播报**

```ts
import { accessibility } from '@kit.AccessibilityKit';
function announce(text: string) {
  accessibility.sendAccessibilityEvent({
    type: 'announceForAccessibility',
    bundleName: 'com.asmh1989.dshremote',
    triggerAction: 'common',
    textAnnouncedForAccessibility: text,
  } as accessibility.EventInfo);
}
```

**半模态 / 对话框 / Toast**

- `bindSheet($$this.showHelp, this.HelpSheet(), { detents: [SheetSize.MEDIUM, SheetSize.LARGE], preferType: SheetType.BOTTOM, showClose: true, title: { title: '配对帮助' } })`（参数以 SDK 为准）；内容 `Scroll` + 底部安全区 padding；沉浸光感/材质由系统默认提供（DEFAULT 下即带）；不要给 sheet 内容根容器设不透明大背景盖住材质。
- `AlertDialog.show({ title: '取消本次配对？', message: '…', primaryButton: { value: '继续等待', action: () => {} }, secondaryButton: { value: '取消申请', action: () => … } })`（注意主/次按钮位置与色，以 `primaryButton`/`secondaryButton` 视觉层级确认；危险操作可用 `fontColor: $r('app.color.status_error')`）。
- Toast：`this.getUIContext().getPromptAction().showToast({ message: '已取消配对申请', duration: 2000 })`（UIContext 方式；避免全局直调导致 UI 上下文不明）。**Toast 只作确认，不承载错误/取消结果**。
- 自定义确认层（如果不用原生 AlertDialog）：`Stack` + 遮罩 `rgba(8,16,24,0.38)`（深 0.58）+ 居中/底部面板 32 r；用 `@Builder` 的 `CustomDialogController` 或 `openCustomDialog` 时注意返回键与遮罩关闭；焦点/无障碍按 §9。

**ArkWeb**

```ts
import { webview } from '@kit.ArkWeb';
Web({ src: this.origin + '/', controller: this.controller })
  .width('100%').layoutWeight(1)
  .domStorageAccess(true)
  .javaScriptAccess(true)          // 官方 SPA 必需
  .fileAccess(false)
  .darkMode(WebDarkMode.Auto)      // 跟随系统；手动外观 P1 时映射 On/Off；不开 forceDarkAccess
  .backgroundColor($r('app.color.bg_canvas'))
  .onPageBegin(() => { this.loading = true; })
  .onPageEnd(() => { this.loading = false; })
  .onProgressChange((e) => { this.progress = e.newProgress; })
  .onErrorReceive((e) => { if (isMainFrame(e.request)) this.showLoadError(); })
  .onHttpErrorReceive((e) => { if (isMainFrame(e.request) && e.response.getResponseCode() === 401) this.showAuthLost(); })
```

- Cookie：使用 `webview.WebCookieManager`（`putCookie` 等，具体签名以 SDK 为准）在**进入会话前**为 `authority` 的 URL 写入官方 `Set-Cookie` 值（保留 Path/Max-Age/HttpOnly/SameSite；HTTPS 才 Secure）。不要在 WebView JS 中 `document.cookie=...`（HttpOnly 读不到也写不了）。写入失败要显示 `approvedButLoginFailed`，不是静默放行。
- 不要加 `.onInterceptRequest` 改写请求；不要 `runJavaScript` 改 DOM；不要重写 Cookie/Origin/Host。若官方页面需要特定 `User-Agent` 以展示移动布局，交给默认 UA 即可（不要伪装成桌面除非协议/页面需要）。
- 返回键/手势：外层 `onBackPress()` 返回 `true` 时拦截；先让 Web 消费内部历史（若可回退），否则弹「离开 DSH？」。避免在 Web 内有内部历史时误判“离开会话”。
- 加载表单/文件上传等能力：按需开放；v1 若官方页面需要可选择/相机等，按系统权限弹窗，不静默。
- 主题：`WebDarkMode.Auto` 跟随系统；若「外观」P1 支持手动切换，需同步 `.darkMode(WebDarkMode.On/Off)`，且官方页面需支持 `prefers-color-scheme`（不要强制反色）。

**设置 / 持久化**

- `@kit.ArkData` 的 `preferences`：key 如 `recent_servers`, `auto_restore`, `theme_mode (P1)`, `last_authority`；**不要**存 Cookie 明文、配对码、secret。Cookie 仅由 ArkWeb 管理（`WebCookieManager`）。
- 「清除最近连接」「退出此设备的登录」要同时清理对应 preferences 与（后者）Cookie/会话状态；`退出` 后回到首页并清空从内存读取的 Cookie 引用。
- 首次启动判定：`recent_servers` 为空 & 从未成功连接 → 显示「开始之前」；有成功记录 → 最近连接；用户清除最近连接且仍有登录 Cookie 时，可保留登录但首页显示引导（文案「换一台电脑？在上方输入新的地址」仅在最近连接存在时显示）。

### 10.3 实现注意事项 / 常见坑（与本项目直接相关）

1. **fillColor 只改 fill 不改 stroke**：本套图标已全部转成 fill-only 单色路径；不要再拿 `icons/*` 的原始描边稿去 `fillColor`（`tools/lib.mjs` 仅作源，交付目录里的 `ic_*.svg` 已经是填充版）。品牌标记（多色）不要 `fillColor`，用浅/深两套。
2. **`systemMaterial` 生效范围**：不要在普通卡片/自绘顶栏上设；不生效且浪费。单页自绘顶栏就不要用。DEFAULT 下原生 Dialog/Toast 自动带材质；若设 `enable`，先回归 Toggle/Select/Chip 观感与功耗。
3. **`fontSize` 与 `minFontSize/maxFontSize` 冲突**：自适应字号生效时 `fontSize` 不生效；配对码用 `layoutWeight(1)` 两个 `Text` + `maxLines(1)` + `minFontSize(28)` + `maxFontSize(44)`（或按宽度算字号），并在 360 宽/1.75× 字体下真机验证，不截断。
4. **固定高度 + 大字体**：按钮/列表/卡片用 `constraintSize({ minHeight })`；不写 `height` 包文字；`maxLines` 不要滥用；确保 1.75× 不截断。
5. **轮询与重试**：严格按 `pollIntervalMs`；`slow-down`（429）静默；`unavailable`/网络失败按同一 `id+secret` 重试（不要重新 request 新码）；预算 3 次、退避 2/4/8 s（封顶 10 s）；`expired` 先 `HEAD /`；`cancel` 返回 `completed` 必须进入会话；失败/未知不得错误标记为“已取消/已过期”。
6. **文案与官方按钮一致**：用「批准」不用「允许」；「远程连接」「配对申请」加「」；不要写死“每 2 秒”；非官方声明必须存在；HTTP 明文提示必须存在。
7. **不展示假数据**：无配对码时不显示占位字符/假 QR；没有最近连接不显示假 host；加载不写百分比（进度条可用但无假数字）；不伪造“已连接”状态。
8. **状态与错误不要合并**：403（地址/信任）、429（频繁）、503（暂不可用）、网络不可达、非 DSH、非法响应各自有落点（至少要能区分 403/超时/其他和 非法响应）；不要把一切错误写成“配对失败”。
9. **ArkWeb 加载**：主文档错误才全屏覆盖；401 → 需要重新配对；不要注入/改写；网络恢复不主动 reload；等待页与过渡页不被 ArkWeb 初始化阻塞。
10. **安全**：不打印 `secret`/`code`/Cookie；不把 Cookie 放 preferences；不在 URL 查询串里放敏感数据（`/` 根地址即可）；不记录用户地址到日志（必要时脱敏）；清除操作真的清掉（preferences + 内存 + Cookie）。
11. **方向/键盘/安全区**：不要写死 36 vp 状态栏；用系统避让；键盘弹出页面可滚；底部按钮避让手势条；`expandSafeArea` 只给背景层。
12. **代码组织**：视觉 token 集中；文案集中（string.json 或常量）；状态机集中在 `Index`/`PairingCoordinator`（现有实现）；视图只读状态 + 发事件，便于测试。

---

## 11. 验收清单（给 ArkUI 开发者 / QA）

> 用法：逐项勾选；P0 = 第一版必须；P1 = 可选/后续。每项都应有可观察的证据（截图 / 屏幕朗读 / 实测日志）。**验收环境**：HarmonyOS 7 API 26 模拟器（`docs/environment.md`）+ 真机（若可得）+ 真实 DSH Web 服务（`docs/protocol.md` 的 probe 环境）。无法实测的项标注「模拟器验证」或「待真机」。

### A. 流程与状态（P0）

- [ ] A1 首次启动首页显示「开始之前」三步卡；成功连接一次后再次冷启动，该位置显示「最近连接」卡，三步卡不再默认出现，帮助里仍可查看。
- [ ] A2 空输入时主按钮禁用（或点击给出明确提示），不会发起请求。
- [ ] A3 输入 `0.0.0.0:3080` 显示 `0.0.0.0 是监听地址，请填写电脑在局域网中的 IP`，不发请求。
- [ ] A4 输入 `127.0.0.1:3080` / `localhost:3080` 显示回环地址错误，不发请求。
- [ ] A5 输入 `http://192.168.1.8:3080/` 可归一化并成功；`https://…` 报不支持协议；带路径/参数报格式错误；缺端口提示补全端口；端口越界/前导零有对应文案。
- [ ] A6 点「申请配对」后按钮进入 loading（「正在连接…」）且不可重复点击；请求有超时（≤10 s）；失败有具体错误与重试，不是无限转圈。
- [ ] A7 收到 ticket 后进入等待页，配对码完全来自响应（4+4 展示，8 位、大写、字符集正确）；响应异常时不显示任何假码并显示错误。
- [ ] A8 轮询按 `pollIntervalMs` 执行；`slow-down` 不显示错误、不加快轮询；网络抖动时保留码并显示「正在重试」；重试预算耗尽后显示「无法确认配对状态」且「重试查询」复用同一申请（不出现新码）。
- [ ] A9 电脑端批准后，应用在无需点击的情况下自动进入获批过渡并进入会话；会话页显示的 host 与配对 authority 一致。
- [ ] A10 电脑端拒绝 → 「配对申请未获批准」；不显示有效码；「重新申请」得到新码；「返回首页」回到首页。
- [ ] A11 过期（或 `expired`）→ 「申请已失效」；文案不把 expired 写成只有“已过期”；先做 `HEAD /` 检查（若已登录则进入会话）；「重新申请」得到新码。
- [ ] A12 等待页点返回 / 取消申请 → 出现确认；确认后取消成功回首页 + Toast「已取消配对申请」；取消失败 → 「无法确认是否已取消」+ 重试 + 仍然返回，且不谎称已取消。
- [ ] A13 取消请求返回 `completed` 时按获批进入会话（不显示已取消）。
- [ ] A14 等待页「重新申请配对码」→ 确认 → 取消旧申请 → 新申请 → 新码；失败时不在旧码上继续显示为有效。
- [ ] A15 首页「继续上次会话」：Cookie 有效直接进入；401/失效回到首页有明确提示并预填地址；会话页 401 显示「需要重新配对」而非空白/官方匿名页。
- [ ] A16 会话页返回弹「离开 DSH？ / 继续使用 / 返回首页」；继续使用留在会话；返回首页后最近连接保留，再次进入不要求重新配对（Cookie 有效时）。
- [ ] A17 会话页「更多 → 重新加载」可重新加载；「退出此设备的登录」二次确认后清本机 Cookie 并回首页，且提示不撤销电脑端记录。
- [ ] A18 网络断开时会话页显示非阻断离线横幅，不崩溃；恢复后收起；主文档加载失败出现原生错误覆盖层，可重新加载 / 返回连接页。
- [ ] A19 设置：自动恢复会话开关生效并持久化；清除最近连接不退出登录；退出此设备的登录清 Cookie；各确认层文案与后果一致。
- [ ] A20 外观在 v1 仅显示「跟随系统」，无假选择器；浅/深主题随系统切换，全部页面与原生弹层均正确适配。
- [ ] A21 帮助半模态：四步文案完整、有 `--host` 示例、有电脑端「当前地址无法用于跨设备登录」排障、按钮「批准」用词正确。
- [ ] A22 关于/隐私与安全：包含第三方声明、HTTP 明文提示、不收集数据/不代批准/不显示二维码等说明；无矛盾、无不实承诺。

### B. 官方流程与诚实性（P0，红线）

- [ ] B1 全应用（含帮助、空状态、错误、关于、启动页、图标）**无任何二维码图形/“扫码”文案**；源码 grep `qr|二维码|扫码` 只应命中「不显示二维码」这类说明。
- [ ] B2 应用内**没有**批准/拒绝按钮、开关、菜单项或链接；没有绕过电脑端批准的逻辑；没有用 code 换 Cookie 的未授权路径。
- [ ] B3 配对码只来自 `pairing/request` 响应；不在本地生成/补全/变形；`id/secret` 不展示、不写入日志/preferences。
- [ ] B4 统一使用「批准」而非「允许」（官方 Web 中文按钮）；`远程连接`、`配对申请` 用「」。
- [ ] B5 不写死“每 2 秒”，不承诺“秒连/极速/绝对安全/端到端加密/官方出品/官方认证/华为推荐”；grep 禁用词为空。
- [ ] B6 关于/隐私/设置含「独立第三方客户端，与 DeepSeek 官方无隶属或合作关系」；不含 DeepSeek 鲸鱼、华为 logo、官方背书元素。
- [ ] B7 来源 IP：`sourceIp` 为 null 时隐藏整项；不作身份依据；不显示在错误文案中当作归因。
- [ ] B8 错误态诚实：取消未知不写“已取消”；轮询未知不写“已过期”；获批但登录未完成不显示“已进入”；未拿到有效码不显示码。
- [ ] B9 不自动把用户地址/配对码/凭据发送给任何第三方；仅访问用户输入的 authority 与官方页面自身资源；没有统计 SDK/广告 ID。
- [ ] B10 不把 `http://` 改写成 `https://` 或反向；不改 Host/Origin；不注入 JS、不改 DOM/CSS。

### C. 视觉与 Token（P1，对照视觉稿）

- [ ] C1 颜色与 §4.1 一致（浅/深 token）；组件内无散落硬编码 HEX（预览/调试除外）。
- [ ] C2 背景为静态 mesh（光池位置/强度与 §4.2 一致），无实时 blur；卡片纯色 + 16 r + 细边 + 轻投影；无玻璃拟态卡片。
- [ ] C3 配对码板：342×224 / r32 / ink 渐变 / 两处柔光 / 1.2 边 / 44 Bold 字距 5 / 4+4 各半 / 标签+pill+说明+分隔+倒计时+来源 IP+3 vp 进度条；深色模式与背景有足够区分（描边/柔光）。
- [ ] C4 主按钮：52 高胶囊、渐变/按压/禁用/loading 状态完整；次按钮 48 描边；圆钮 44 视觉/48 热区；图标 24/18 正确。
- [ ] C5 首页/等待/获批/设置/失效 与对应视觉稿在 390×844 下布局比例一致（允许实现细节差异，但层级/间距/字体大小/对齐不跑偏）。
- [ ] C6 状态 pill、倒计时 ≤30s、进度条、错误块、离线横幅等语义色正确；暖点仅出现在允许的位置（品牌中心、等待/获批），不滥用于按钮/链接。
- [ ] C7 浅/深两套均无低对比/消失元素；输入聚焦环、错误红边、深色卡片描边可见。
- [ ] C8 圆角层级正确（16 卡 / 32 码板&sheet / 胶囊按钮）；不出现卡片 8 或码板 16 的错配。
- [ ] C9 图标集统一 24 网格、单色、无 emoji 混用；`ic_logo` 不替代品牌标记；品牌标记符合双弧几何与留白。
- [ ] C10 应用图标：分层 1024 资源正确（前景透明/背景不透明、无预裁圆角）、桌面遮罩下不被裁、48 px 仍可辨识；启动页 `startWindowIcon/Background` 配置不闪白/闪黑。

### D. 多尺寸、深色、大字体与无障碍（P0/P1）

- [ ] D1 360 vp 宽：无横向溢出/截断（尤其输入行、配对码、按钮、标题）；配对码完整可读。
- [ ] D2 430 vp 宽：内容不过度拉伸；按钮/卡片宽度合理（gutter 20/内容 max 480）。
- [ ] D3 系统浅色↔深色切换：所有页面（含 sheet/对话框/Toast/错误覆盖层/启动页）无残留、无闪烁、图标颜色正确。
- [ ] D4 系统字体 1.75×：标题/说明/按钮不截断；卡片自然增高；配对码不拆组、不省略；页面可滚动；底部按钮不被挤掉。
- [ ] D5 触控热区：所有可点元素 ≥44×44（圆钮 48、行 52–56、文字链接 44、清除 44）；相邻热区 ≥8 间距；无误触。
- [ ] D6 屏幕朗读：图标按钮、输入、清除、主按钮、配对码、倒计时、状态变化、错误、离线、对话框均有合理朗读文本；配对码可逐位读；不逐秒播报。
- [ ] D7 状态变化有主动播报（获批/拒绝/失效/无法确认/需要重新配对/离线一次）；焦点在弹层内循环，关闭后回原控件。
- [ ] D8 颜色不是唯一线索：状态 pill、错误、离线、倒计时均有文字/图标；色弱模拟下仍可区分。
- [ ] D9 键盘/回车：Enter 提交；Tab 顺序合理；焦点样式可见；无键盘陷阱。
- [ ] D10 动效：减弱动效/低算力下静态回退可用；无闪烁；不因动画丢失状态；后台回来状态正确。
- [ ] D11 对比度：抽样主要文本/背景 ≥4.5:1（§4.1.3）；浅色 mesh 最亮处复核通过。

### E. 性能、稳定与安全（P0）

- [ ] E1 冷启动无明显白屏/黑屏闪烁；StartWindow→首屏 ≤ 合理时间（不阻塞网络）；不显示假进度。
- [ ] E2 页面切换/等待脉冲/获批动画流畅（目标 60 fps）；无持续 GPU 高占用（不用的 blur/材质不启用；后台暂停循环）。
- [ ] E3 应用后台/回前台、锁屏/解锁、旋转（如允许）、Wi‑Fi↔蜂窝切换：状态不丢、倒计时准确、回前台重查 status。
- [ ] E4 快速连点/重复点击「申请配对」「重新申请」「取消」不会发出重复/并发冲突请求；1 秒创建限流被遵守；429 busy 有提示。
- [ ] E5 请求都有超时与错误处理，无永久 loading；轮询有停止条件（终态/页面离开/应用退出）；取消/退出无内存泄漏与后台空转。
- [ ] E6 Cookie 只在 WebCookieManager；preferences/日志无 secret、code、Cookie 明文；退出/清除真的清掉；`HEAD /` 检查在 expired 分支实现。
- [ ] E7 不打印用户地址/凭据；不把 `id/secret` 放 URL；无外部数据上报。
- [ ] E8 `自动恢复会话` 关闭时冷启动不自动跳会话；开启时有效 Cookie 自动进入、401 回首页；用户可预期。
- [ ] E9 本地存储损坏/无权限/首次启动时应用不崩溃，回退到首页空状态。
- [ ] E10 应用锁/后台截屏：如启用 `setWindowPrivacyMode`（可选），需验证不影响正常使用；至少配对码与登录态不显示在系统最近任务缩略图的明文日志/通知中。

### F. 素材与交付（P0/P1）

- [ ] F1 `design/assets/app-icon` 的分层 PNG 已正确复制进 `AppScope/resources/base/media` 并按 `layered_image.json` 配置（文件名一致）；桌面图标显示正常。
- [ ] F2 `start-window-icon` 与 `startWindowBackground` 配置生效；无整屏非法 `startWindowIcon`；启动页不闪。
- [ ] F3 浅/深 `brand-mark` 与 `icons/light|dark` 已放入对应资源目录；无遗漏/错色/错名；`fillColor` 着色生效（真机/模拟器验证）。
- [ ] F4 未使用未授权素材（无第三方图标库、无版权字体、无官方 logo/鲸鱼/华为图形）；素材生成脚本与 README 在 `design/assets/tools`。
- [ ] F5 文档-实现差异已记录（版本号、流水线命名如「允许→批准」、设置形态 sheet vs page、P1 外观/发现未做）。

### G. 自动化/回归建议（建议实现，非全部 P0）

- [ ] `node design/assets/tools/check-contrast.mjs` 输出全部通过（≥4.5 正文）。
- [ ] `node design/assets/tools/build-brand.mjs && node build-mockups.mjs && node build-overview.mjs` 可重建全部素材；`render-png.mjs` 可重渲染（Edge 本机）。
- [ ] 源码 grep 红线：`qrcode|二维码|扫码`、`允许`（帮助/按钮）、`秒连|极速|绝对安全|官方出品|官方认证|端到端`、`每 2 秒`（硬编码文案）——逐项清零或仅存在于“不显示二维码”类说明。
- [ ] 对 `core/endpoint.ts`、`core/format.ts`、`core/pairing.ts` 的既有单测保持通过（本设计不改变协议）。
- [ ] 可选：用真实 probe 环境跑一遍「申请→批准→会话」与「拒绝」「取消」「过期」「取消未知」分支（见 `docs/protocol.md` 的实测脚本）；至少覆盖成功/拒绝/取消/过期四条 UI 路径。
- [ ] 模拟器走查：360×800 或 390×844 分辨率 + 1.75× 字体 + 深色模式 + 屏幕朗读；截图留档到 `artifacts/`（如工程已有约定）。

---

## 12. 取舍、风险与待确认

| # | 议题 | 决策 / 取舍 | 风险与缓解 |
|---|---|---|---|
| 1 | **不用二维码** | 第一版来自“输入 ip:port + 官方配对码 + 电脑端批准”。官方 Web 的“二维码登录”是浏览器跨设备登录场景，本原生客户端走同一 pairing API；应用内不展示二维码。 | 不熟悉的用户可能期待扫码；通过首屏三步、帮助、等待页文案明确“在电脑端核对并批准”。若后续产品要引入扫码，需重新评估权限与官方二维码流程（不在 v1）。 |
| 2 | **LAN + HTTP** | v1 仅局域网 HTTP；不做 HTTPS/证书 UI；隐私页/设置明确告知明文风险。 | 用户误在公共 Wi‑Fi 使用；用多处提示与文案克制；不宣称“安全”；P2 可评估 HTTPS/可信反代 + 证书校验。 |
| 3 | **设置形态** | 视觉稿画成整页；当前实现是 `bindSheet` 半模态。**两者都可接受**；sheet 更轻、更符合单页结构；内容与顺序按 §6.5。 | 半模态内长列表可滚动；`bindSheet` 高度/detent 适配与底部安全区需真机验证；不要做成“假页面”。 |
| 4 | **外观手动切换** | v1 跟随系统（只读展示）；浅色/深色两个主题仍必须完整适配。手动切换列 P1（需 `setColorMode` + ArkWeb darkMode + 持久化）。 | 若 v1 时间允许可实现；不在 v1 时不要显示可点击的假选项。 |
| 5 | **沉浸光感** | 默认不开启全局 `enable`；原生弹层/Toast/Sheet 默认材质即可；标题栏材质仅在 `Navigation` 方案可选；自绘顶栏不启用。 | 评审/演示时可能希望“更有鸿蒙 7 光感”；以概念光场/暖点/码板与原生弹层材质回应，不牺牲可读性/功耗；真机低算力需回退验证。 |
| 6 | **自动恢复 / “自动重连”** | 行名用「自动恢复会话」（主线实现）或「自动重连」均可；语义 = 启动时自动进入上次已配对工作台。网络恢复后的重连交给官方 DSH Web，不主动刷新。 | 用户关闭后冷启动停在首页；开启时若 401 要回首页并解释，不要黑屏/空页。 |
| 7 | **“发现设备”** | 不纳入 v1 必需（任务中的“发现中”按 P1 规格写在 §6.8）；若未实现，**不展示入口**，避免假 loading。 | 后续实现需真实 mDNS/UDP 或官方能力；发现后仍必须走官方配对，不可免码。 |
| 8 | **复制配对码 / 立即检查** | 主线已实现；保留为**次动作**，不鼓励分享，不替代自动轮询；「立即检查」可保留（对用户与无障碍都友好），但需遵守 `pollIntervalMs` 最小间隔，避免点太快触 429 slow-down（可禁用 2 秒或提示稍候）。 | 复制不是安全漏洞（仅 code 不能操作接口），但文案不要引导“发给别人”；若觉得多余可移除复制，仅留立即检查。 |
| 9 | **版本号 / 文案差异** | 视觉稿用 1.0.0、0.1.0 仅是示意；以实际 `0.1.0` 为准。主线若干文案（“允许”等）需按 §7 统一为「批准」；“每 2 秒”不得写死。 | 视觉稿与实现有细微措辞差异时，以本规范 §7 与官方按钮用词为准；验收时用 grep 过一遍。 |
| 10 | **会话返回与官方 SPA 历史** | 优先让 Web 内部历史回退；无历史时弹离开确认。不同 DSH 版本的路由行为可能不同；需真机验证。 | 若误拦截，用户需点两次返回；可在真机上按 Task 测；不要把“返回一次”直接断开会话。 |
| 11 | **启动页** | v1 建议只用系统 StartWindow（256 图标 + 背景色）；`splash-*.svg/png` 作为可选品牌 Splash 备用，不做长停留。 | 若产品坚持全屏 Splash，注意首帧一致、≤800 ms、无假进度；不要阻塞初始化。 |
| 12 | **图标视觉** | 自绘「双弧信标」与 30 个线性图标；填充版轮廓化后文件略大（每个 2–12 KB），换取 fillColor 兼容。 | 若真机 SVG 渲染有差异，可用 `supportSvg2(true)` 或导出 PNG @2x/3x 兜底（需再验 fillColor 不适用 PNG，用 colorFilter/双套资源）。 |
| 13 | **多语言 / 平板 / 横屏** | v1 中文、手机竖屏；其他后置。 | 不引入大量硬编码英文；文案集中便于 i18n；先锁定竖屏。 |

**待确认（给 lead）**

1. 版本号与 About/设置显示值（`0.1.0` 还是后续）。
2. 「设置」确认用 `bindSheet`（主线）还是 `NavDestination` 子页；文档两种都给了规格。
3. 是否保留配对码「复制」与「立即检查」次动作；若保留，按 §12.8 约束。
4. P1 外观手动切换 / 局域网发现是否进入本次迭代。
5. 是否启用 `setWindowPrivacyMode`（防截屏/录屏）——在等待页与会话页；需真机验证对用户截图/辅助功能的影响。

---

## 13. 参考资料与依据

**官方设计 / ArkUI 文档（联网调研，2026-12）**

- HarmonyOS 7 消费者介绍（空间计算 / 沉浸光感 / 光随指动 / 光晕引力等）：<https://consumer.huawei.com/cn/harmonyos-7/>
- 沉浸光感简介（API 26 新能力；五档系统材质；空间动效；算力/设置自适应）：<https://developer.huawei.com/consumer/cn/doc/HarmonyOS-guides/arkts-immersive-light-sense-overview>
- 开启沉浸光感（应用级/组件级/默认开启；Release 生效范围；功耗）：<https://developer.huawei.com/consumer/cn/doc/harmonyos-Guides/arkts-immersive-light-sense-enable>
- 组件适配沉浸光感（Tabs 悬浮样式 / 标题栏 / 弹窗类）：<https://developer.huawei.com/consumer/cn/doc/harmonyos-Guides/arkts-immersive-light-sense-component-adaptation>
- 文本排版（phone 字阶 30/24/20/18/16/14/12/10、字重、大字体）：<https://developer.huawei.com/consumer/cn/doc/doccenter-ux-design/typography-0000002622688363>
- 色彩（宇宙蓝 + 雪域灰；Token 分层；对比度 ≥3:1 基线）：<https://developer.huawei.com/consumer/cn/doc/doccenter-ux-design/color-0000001776857164>
- 圆角参数（16 / 20 / 32 vp 通用值）：<https://developer.huawei.com/consumer/cn/doc/doccenter-ux-design/corner-radius-parameter-0000002556468705>
- 应用图标（分层、1024、背景不透明、前景透明、上浅下深、光感勾边）：<https://developer.huawei.com/consumer/cn/doc/doccenter-ux-design/application-icon-0000001953444009>
- 标题栏（单行 56 vp；强调型 112 vp；信号栏 36 vp；一级页无返回）：<https://developer.huawei.com/consumer/cn/doc/doccenter-ux-design/titlebar-0000001929628982>
- 通用应用 UX 体验标准（点击热区：≥40 vp 必须、48 vp 推荐；转场/动效/大字体等）：<https://developer.huawei.com/consumer/cn/doc/doccenter-ux-design/ux-guidelines-general-0000001760708152>
- 安全区域（`expandSafeArea` 用法与限制）：<https://developer.huawei.com/consumer/cn/doc/harmonyOS-references/ts-universal-attributes-expand-safe-area>
- 获取状态栏/导航栏高度（`getWindowAvoidArea`，px）：<https://developer.huawei.com/consumer/cn/doc/harmonyos-faqs/faqs-arkui-202>
- 配置应用启动页（`startWindowIcon` / `startWindowBackground`；不缩放；建议 ≤256；增强启动页 API 19+）：<https://developer.huawei.com/consumer/cn/doc/harmonyos-Guides/launch-page-config>
- 半模态转场（`bindSheet`，默认圆角 32 vp）：<https://developer.huawei.com/consumer/cn/doc/HarmonyOS-references/ts-universal-attributes-sheet-transition>
- `Image.fillColor`（仅 SVG，替换所有可绘制元素填充；不作用于 stroke）与 `supportSvg2`（API 21+，尊重 `fill='none'`）：<https://developer.huawei.com/consumer/cn/doc/harmonyos-references/ts-basic-components-image>、<https://developer.huawei.com/consumer/cn/doc/doccenter-references/api/ts-image-svg2-capabilities>
- 内容动态变化·无障碍主动播报（`announceForAccessibility`）：<https://developer.huawei.com/consumer/cn/doc/harmonyos-Guides/scenario-dynamic-content-change>
- ArkWeb 深色模式（`WebDarkMode.Auto/On/Off`、`forceDarkAccess`）：<https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/web-set-dark-mode>
- 沉浸光感 Release 生效范围调整（社区转述官方 changelog；用于实现提醒）：<https://developer.huawei.com/consumer/cn/forum/topic/0201223898526624077>、<https://developer.huawei.com/consumer/cn/blog/topic/03229602089789028>
- 华为开发者文章：浅/深色资源、`sys.color` 与资源限定符边界（实现提醒）：<https://developer.huawei.com/consumer/cn/blog/topic/03229711474497053>

**项目内依据**

- [`docs/protocol.md`](protocol.md)：官方配对协议实测（`/pairing/request|status|cancel`、状态机、Cookie、TTL、重试、`HEAD /`、ArkWeb 注意点）。
- [`docs/environment.md`](environment.md)：HarmonyOS 7 API 26 工具链、模拟器与截图命令。
- [`docs/transport-plan.md`](transport-plan.md)：后续传输优化与架构边界（不影响第一版 UI 事实）。
- `app/entry/src/main/ets/core/endpoint.ts`、`pairing.ts`、`format.ts`：校验/格式化/重试的当前实现（本规范 §6.1.4 文案与之一致）。
- 用户提供的参考截图：DSH Web「远程连接」设置页（橙色提示「当前地址无法用于跨设备登录…」、访问地址 `http://0.0.0.0:3080`、复制链接、配对申请卡）——本设计 §3.3 / §6.1.4 的 403 排障与等待页指引直接对齐该页面文案。

---

## 附录 A：素材与源码索引

| 类别 | 位置 |
|---|---|
| 视觉稿（浅/深） | `design/assets/mockups/{home,waiting,approved}-{light,dark}.{svg,png}` |
| 其他界面 | `home-recent-light`、`session-light`、`settings-{light,dark}`、`expired-light` |
| 总览板 | `design/assets/overview/key-screens-{light,dark}.png`、`secondary-screens-light.png`（+ `.html` 源） |
| 背景 | `design/assets/backgrounds/bg-mesh-{light,dark}.{svg,png}` |
| 应用图标 | `design/assets/app-icon/app-icon-{1024,background,foreground}.png`、`start-window-icon.{svg,png}`、对应 `.svg` |
| 品牌 | `design/assets/brand/brand-mark-{light,dark,ink}.{svg,png}`、`wordmark-*.svg` |
| 图标 | `design/assets/icons/{light,dark,ink}/ic_*.svg`（30 个）、`icon-sheet-*.png` |
| 启动页（可选） | `design/assets/splash/splash-{light,dark}.{svg,png}` |
| 生成脚本 | `design/assets/tools/`（见 `tools/README.md`） |
| 素材说明 | `design/assets/README.md` |

## 附录 B：一页速查（给开发者贴在手边）

- 颜色：浅 `#F2F4F7` 底 / `#FFFFFF` 卡 / `#16212C` 字 / `#55616F` 次字 / `#5F6B79` 三字 / `#0A7F74` 主色 / `#08766C` 链接 / `#E4F5F2` tint；深 `#080C11` 底 / `#131A22` 卡 / `#F2F5F8` 字 / `#B0BCC8` 次字 / `#8E9AA8` 三字 / `#5FE0CF` 主色 / `#003A35` 按钮字 / `#0E2B29` tint。
- 码板：`#10263F → #091524`（深 `#122A43 → #091524`）；字 `#F2FAFF`；标签 `#A8BDD2`；暖点 `#FFC46B`。
- 尺寸：页边 20；卡 16 r / p20；码板 342×224 r32；主按钮 52 胶囊；次按钮 48；圆钮 44（热区 48）；标题栏 56；状态栏 36（读系统）；触控 ≥44。
- 字：30B / 24B / 17B / 16M / 15M / 14M / 14R / 13.5R / 12.5R·M / 12R / 11M / 码 44B ls5。行高：14→22，24→32，30→38。
- 流程：输入 `ip:port` → `POST /pairing/request` → 显示 `code`（4+4）+ 倒计时 + 来源 IP → 轮询 `pollIntervalMs` → 电脑 Web「远程连接」核对并**批准** → `completed` → 存 Cookie → 便获批过渡 700–900ms → ArkWeb 打开 `authority/`。
- 红线：无二维码、无批准/拒绝、不本地生成码、不伪造 Cookie、不冒充官方、不夸大、HTTP 明文要说明、「批准」不用「允许」。
- 失败哲学：临时网络失败 = 保留码 + 重试同一申请；取消未知 ≠ 已取消；`expired` 先 `HEAD /`；`cancel` 返回 `completed` = 获批；没有有效码就绝不显示码。

---

*本规范与视觉稿由 `design/assets/tools` 生成，可复现；如与实现冲突，以「官方协议事实 → 红线约束 → 本规范 → 视觉稿」的优先级处理，并在 PR/交付说明中记录差异。*
