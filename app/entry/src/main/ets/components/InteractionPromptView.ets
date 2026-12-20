import { SessionEventRecord } from '../core/protocol/history';
import {
  ApprovalTarget,
  CONTINUED_QUESTIONS_TEXT,
  ContinuedQuestionEntry,
  EMPTY_INTERACTION,
  INTERACTION_CANCELLED_TEXT,
  INTERACTION_MISSING_TARGET_REASON,
  INTERACTION_MISSING_TARGET_TEXT,
  INTERACTION_UNSUPPORTED_TEXT,
  QuestionAnswerDraft,
  RemoteApprovalRequest,
  RemoteInteractionEntry,
  RemoteQuestionAnswerValue,
  RemoteQuestionItem,
  RemoteQuestionOption,
  RemoteQuestionRequest,
  approvalDisplayText,
  approvalTargetFromRecords,
  approvalTitle,
  canSubmitInteraction,
  continuedQuestionToInteractionEntry,
  encodeQuestionAnswer,
  formatInteractionRemaining,
  interactionCardRenderKey,
  interactionCardTargetRenderKey,
  interactionRemainingMs,
  interactionWaitCallId,
  visibleInteractionsForSession,
  isApprovalIntentQuestion,
  isApprovalTargetConfirmed,
  isQuestionComplete,
  pickLocalizedText,
} from '../core/protocol/interactions';
import {
  TOUCH,
  TYPE_CAPTION,
  TYPE_CAPTION_SM,
  TYPE_CODE,
  TYPE_MICRO,
  TYPE_ROW,
  TYPE_SUBTITLE,
  TYPE_TITLE,
} from '../core/design/theme';

interface QuestionDraftState {
  questionId: string;
  selected: string[];
  custom: string;
  skipped: boolean;
}

interface CachedQuestionDraft {
  eventId: string;
  questionId: string;
  selected: string[];
  custom: string;
  skipped: boolean;
}

function emptyDraftState(questionId: string): QuestionDraftState {
  return { questionId: questionId, selected: [], custom: '', skipped: false };
}

/**
 * P2-05d: page-level approval / user-question prompt cards.
 *
 * The component is presentation only. Every decision is an explicit user tap:
 * there is no default option, no auto-submit and no `next`/cancel on
 * "go to computer". Parents own the `$events` clientId/token guard and send
 * exactly one `$events/result` per explicit tap.
 */

@Component
export struct InteractionPromptView {
  @Prop interactions: RemoteInteractionEntry[] = [];
  @Prop records: SessionEventRecord[] = [];
  @Prop sessionId: string = '';
  /** off | connecting | ready | error (page-level $events channel). */
  @Prop channelState: string = 'off';
  @Prop channelMessage: string = '';
  @Prop otherCount: number = 0;
  @Prop continued: ContinuedQuestionEntry[] = [];
  @Prop continuedNotice: string = '';
  onApprove: (eventId: string) => void = (eventId: string) => {};
  onReject: (eventId: string) => void = (eventId: string) => {};
  onAnswer: (eventId: string, answer: RemoteQuestionAnswerValue) => void =
    (eventId: string, answer: RemoteQuestionAnswerValue) => {};
  onEngage: (eventId: string) => void = (eventId: string) => {};
  onContinuedAnswer: (callId: string, answer: RemoteQuestionAnswerValue) => void =
    (callId: string, answer: RemoteQuestionAnswerValue) => {};
  onHoldTimeout: (eventId: string) => void = (eventId: string) => {};
  onSwitchToWeb: () => void = () => {};
  onReconnect: () => void = () => {};
  // Child cards hold their live drafts in @State. The ForEach key below
  // changes on every phase/ack/error transition (rebuilding the card so its
  // @Prop refreshes); this mirror in the still-mounted parent restores the
  // user's question drafts on the rebuilt card.
  private draftCache: CachedQuestionDraft[] = [];

  private continuedCardsForSession(): RemoteInteractionEntry[] {
    const out: RemoteInteractionEntry[] = [];
    if (this.sessionId.length === 0) {
      return out;
    }
    for (let index = 0; index < this.continued.length; index++) {
      const entry: ContinuedQuestionEntry = this.continued[index];
      if (entry.agentId !== this.sessionId) {
        continue;
      }
      out.push(continuedQuestionToInteractionEntry(entry));
    }
    return out;
  }

  /**
   * Live cards plus projection-derived continued question cards. A callId is
   * never shown twice: while the live waterfall is still pending/sending the
   * live card wins; once it is closed (cancelled/submitted/...) the continued
   * card takes over. The continued card is still only answerable through
   * `userQuestions/answer` because its synthetic entry has continuedCallId.
   */
  private cards(): RemoteInteractionEntry[] {
    const live: RemoteInteractionEntry[] = visibleInteractionsForSession(this.interactions, this.sessionId);
    const continued: RemoteInteractionEntry[] = this.continuedCardsForSession();
    if (continued.length === 0) {
      return live;
    }
    const showLive: RemoteInteractionEntry[] = [];
    for (let index = 0; index < live.length; index++) {
      const entry: RemoteInteractionEntry = live[index];
      const callId: string = interactionWaitCallId(entry);
      let hasContinued: boolean = false;
      for (let c = 0; c < continued.length; c++) {
        if (callId.length > 0 && continued[c].continuedCallId === callId) {
          hasContinued = true;
        }
      }
      if (!hasContinued) {
        showLive.push(entry);
        continue;
      }
      if (entry.phase === 'pending' || entry.phase === 'sending') {
        showLive.push(entry);
      }
    }
    const shown: RemoteInteractionEntry[] = [];
    for (let c = 0; c < continued.length; c++) {
      const continuedEntry: RemoteInteractionEntry = continued[c];
      const callId: string = continuedEntry.continuedCallId;
      let suppressed: boolean = false;
      for (let index = 0; index < live.length; index++) {
        const liveEntry: RemoteInteractionEntry = live[index];
        if (callId.length > 0 && interactionWaitCallId(liveEntry) === callId
          && (liveEntry.phase === 'pending' || liveEntry.phase === 'sending')) {
          suppressed = true;
        }
      }
      if (!suppressed) {
        shown.push(continuedEntry);
      }
    }
    return showLive.concat(shown);
  }

  private cardKey(entry: RemoteInteractionEntry): string {
    return interactionCardRenderKey(entry) + '|target|'
      + interactionCardTargetRenderKey(entry, this.records);
  }

  private cachedDrafts(eventId: string): QuestionDraftState[] {
    const out: QuestionDraftState[] = [];
    for (let index = 0; index < this.draftCache.length; index++) {
      const cached: CachedQuestionDraft = this.draftCache[index];
      if (cached.eventId !== eventId) {
        continue;
      }
      out.push({
        questionId: cached.questionId,
        selected: cached.selected.slice(),
        custom: cached.custom,
        skipped: cached.skipped,
      });
    }
    return out;
  }

  private rememberDraft(eventId: string, draft: QuestionDraftState): void {
    const stored: CachedQuestionDraft = {
      eventId: eventId,
      questionId: draft.questionId,
      selected: draft.selected.slice(),
      custom: draft.custom,
      skipped: draft.skipped,
    };
    for (let index = 0; index < this.draftCache.length; index++) {
      if (this.draftCache[index].eventId === eventId
        && this.draftCache[index].questionId === draft.questionId) {
        this.draftCache[index] = stored;
        return;
      }
    }
    this.draftCache.push(stored);
  }

  private channelBroken(): boolean {
    return this.channelState === 'error';
  }

  private channelText(): string {
    if (this.channelMessage.length > 0) {
      return this.channelMessage;
    }
    return '交互通道已断开；未处理项仍保留，重连后 Host 会重投。';
  }

  @Builder
  ChannelStatus() {
    Column({ space: 8 }) {
      Text('交互通道已断开')
        .fontSize(TYPE_ROW.size)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.warning'))
        .width('100%')
      Text(this.channelText())
        .fontSize(TYPE_CAPTION_SM.size)
        .fontColor($r('app.color.text_secondary'))
        .lineHeight(18)
        .width('100%')
      Button({ type: ButtonType.Capsule, stateEffect: true }) {
        Text('重连交互通道')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.on_brand'))
      }
      .id('interaction-reconnect')
      .height(TOUCH.buttonSecondary)
      .padding({ left: 16, right: 16 })
      .backgroundColor($r('app.color.brand'))
      .accessibilityText('手动重连交互通道；不会自动重试或自动作答')
      .onClick(() => {
        this.onReconnect();
      })
    }
    .id('interaction-channel-status')
    .width('100%')
    .padding(12)
    .backgroundColor($r('app.color.warning_bg'))
    .borderRadius(14)
    .border({ width: 1, color: $r('app.color.warning_border') })
    .alignItems(HorizontalAlign.Start)
  }

  build() {
    Column({ space: 10 }) {
      if (this.channelBroken()) {
        this.ChannelStatus()
      }
      if (this.otherCount > 0) {
        Text(`其他会话还有 ${this.otherCount} 个待处理交互；这里只显示计数，请打开对应会话处理，或到电脑端处理。`)
          .id('interaction-other-count')
          .fontSize(TYPE_CAPTION_SM.size)
          .fontColor($r('app.color.text_secondary'))
          .lineHeight(18)
          .width('100%')
          .padding(10)
          .backgroundColor($r('app.color.input_bg'))
          .borderRadius(10)
          .border({ width: 1, color: $r('app.color.border') })
      }
      if (this.continuedNotice.length > 0) {
        Text(this.continuedNotice)
          .id('interaction-continued-notice')
          .fontSize(TYPE_CAPTION_SM.size)
          .fontColor($r('app.color.warning'))
          .lineHeight(18)
          .width('100%')
          .padding(10)
          .backgroundColor($r('app.color.warning_bg'))
          .borderRadius(10)
          .border({ width: 1, color: $r('app.color.warning_border') })
      }
      ForEach(this.cards(), (entry: RemoteInteractionEntry) => {
        if (entry.kind === 'approval') {
          ApprovalPromptCard({
            entry: entry,
            records: this.records,
            onApprove: (eventId: string) => {
              this.onApprove(eventId);
            },
            onReject: (eventId: string) => {
              this.onReject(eventId);
            },
            onSwitchToWeb: () => {
              this.onSwitchToWeb();
            },
          })
        } else if (entry.kind === 'questions') {
          QuestionPromptCard({
            entry: entry,
            initialDrafts: this.cachedDrafts(entry.eventId),
            onDraftChanged: (draft: QuestionDraftState) => {
              this.rememberDraft(entry.eventId, draft);
              this.onEngage(entry.eventId);
            },
            onAnswer: (eventId: string, answer: RemoteQuestionAnswerValue) => {
              this.onAnswer(eventId, answer);
            },
            onContinuedAnswer: (callId: string, answer: RemoteQuestionAnswerValue) => {
              this.onContinuedAnswer(callId, answer);
            },
            onHoldTimeout: (eventId: string) => {
              this.onHoldTimeout(eventId);
            },
            onSwitchToWeb: () => {
              this.onSwitchToWeb();
            },
          })
        } else {
          UnsupportedPromptCard({
            entry: entry,
            onSwitchToWeb: () => {
              this.onSwitchToWeb();
            },
          })
        }
      }, (entry: RemoteInteractionEntry) => this.cardKey(entry))
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }
}

@Component
struct ApprovalPromptCard {
  @Prop entry: RemoteInteractionEntry = EMPTY_INTERACTION;
  @Prop records: SessionEventRecord[] = [];
  onApprove: (eventId: string) => void = (eventId: string) => {};
  onReject: (eventId: string) => void = (eventId: string) => {};
  onSwitchToWeb: () => void = () => {};

  private request(): RemoteApprovalRequest | null {
    return this.entry.approval;
  }

  private target(): ApprovalTarget | null {
    const request: RemoteApprovalRequest | null = this.request();
    if (request === null) {
      return null;
    }
    return approvalTargetFromRecords(this.records, request.callId);
  }

  private titleText(): string {
    const request: RemoteApprovalRequest | null = this.request();
    if (request === null) {
      return INTERACTION_UNSUPPORTED_TEXT;
    }
    return approvalTitle(request);
  }

  private toolName(): string {
    const request: RemoteApprovalRequest | null = this.request();
    return request === null ? '' : request.toolName;
  }

  private callId(): string {
    const request: RemoteApprovalRequest | null = this.request();
    return request === null ? '' : request.callId;
  }

  private localizedReason(): string {
    const request: RemoteApprovalRequest | null = this.request();
    return request === null ? '' : approvalDisplayText(request);
  }

  private hostReason(): string {
    const request: RemoteApprovalRequest | null = this.request();
    return request === null ? '' : request.reason;
  }

  private showHostReason(): boolean {
    const reason: string = this.hostReason();
    return reason.length > 0 && reason !== this.localizedReason();
  }

  private targetCommand(): string {
    const target: ApprovalTarget | null = this.target();
    return target === null ? '' : target.command;
  }

  private targetToolName(): string {
    const target: ApprovalTarget | null = this.target();
    return target === null ? '' : target.toolName;
  }

  private targetRawArguments(): string {
    const target: ApprovalTarget | null = this.target();
    return target === null ? '' : target.argumentsRaw;
  }

  private targetUsable(): boolean {
    const request: RemoteApprovalRequest | null = this.request();
    if (request === null) {
      return false;
    }
    return isApprovalTargetConfirmed(this.target(), request);
  }

  private targetMismatch(): boolean {
    const request: RemoteApprovalRequest | null = this.request();
    const target: ApprovalTarget | null = this.target();
    return request !== null && target !== null && target.hasTarget && target.toolName !== request.toolName;
  }

  private targetWarning(): string {
    const request: RemoteApprovalRequest | null = this.request();
    if (request === null) {
      return INTERACTION_UNSUPPORTED_TEXT;
    }
    if (request.callId.length === 0) {
      return 'Host 未提供 callId，无法关联会话历史中的实际工具调用；不能在手机上允许。';
    }
    const target: ApprovalTarget | null = this.target();
    if (target === null) {
      return '当前已加载的历史中没有找到该 callId 的 tool/call 记录；不能在手机上允许。可加载更早历史后重试，或到电脑端处理。';
    }
    if (!target.hasTarget) {
      return '已找到工具调用记录，但无法从参数中提取实际命令/目标；不能在手机上允许。';
    }
    if (this.targetMismatch()) {
      return `历史工具名（${target.toolName}）与审批请求工具名（${request.toolName}）不一致；不能在手机上允许。`;
    }
    return '';
  }

  private canAct(): boolean {
    return canSubmitInteraction(this.entry);
  }

  private canAllow(): boolean {
    return this.canAct() && this.targetUsable();
  }

  private phaseLabel(): string {
    if (this.entry.phase === 'pending') {
      return '等待审批';
    }
    if (this.entry.phase === 'sending') {
      return '提交中…';
    }
    if (this.entry.phase === 'submitted') {
      return '已提交，等待 Host 确认';
    }
    if (this.entry.phase === 'cancelled') {
      return '已撤销或已在别处处理';
    }
    if (this.entry.phase === 'error') {
      return this.entry.retryable ? '提交失败，可手动重试' : '提交失败';
    }
    if (this.entry.phase === 'disconnected') {
      return '通道断开，已禁用';
    }
    return '等待审批';
  }

  private phaseNote(): string {
    if (this.entry.phase === 'sending') {
      return '正在提交结果，请稍候…';
    }
    if (this.entry.phase === 'submitted') {
      return '已提交，等待 Host 确认。是否生效以 Host 取消帧或会话记录为准。';
    }
    if (this.entry.phase === 'cancelled') {
      return INTERACTION_CANCELLED_TEXT;
    }
    if (this.entry.phase === 'error' || this.entry.phase === 'disconnected') {
      if (this.entry.phase === 'disconnected' && this.entry.acknowledged) {
        return this.entry.errorText + '（已提交但尚未收到 Host 确认）';
      }
      return this.entry.errorText;
    }
    return '';
  }

  private phaseTextColor(): ResourceColor {
    if (this.entry.phase === 'cancelled' || this.entry.phase === 'error') {
      return $r('app.color.error');
    }
    if (this.entry.phase === 'submitted' || this.entry.phase === 'sending') {
      return $r('app.color.brand_text');
    }
    if (this.entry.phase === 'disconnected') {
      return $r('app.color.warning');
    }
    return $r('app.color.warning');
  }

  private phaseBg(): ResourceColor {
    if (this.entry.phase === 'cancelled' || this.entry.phase === 'error') {
      return $r('app.color.error_bg');
    }
    if (this.entry.phase === 'submitted' || this.entry.phase === 'sending') {
      return $r('app.color.brand_tint');
    }
    if (this.entry.phase === 'disconnected') {
      return $r('app.color.warning_bg');
    }
    return $r('app.color.warning_bg');
  }

  @Builder
  MetaRow(label: string, value: string) {
    Row({ space: 8 }) {
      Text(label)
        .fontSize(TYPE_MICRO.size)
        .fontColor($r('app.color.text_tertiary'))
        .width(64)
      Text(value)
        .fontSize(TYPE_CAPTION_SM.size)
        .fontColor($r('app.color.text_primary'))
        .layoutWeight(1)
        .maxLines(2)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
    }
    .width('100%')
    .alignItems(VerticalAlign.Top)
  }

  build() {
    Column({ space: 8 }) {
      Row({ space: 8 }) {
        Text(this.phaseLabel())
          .fontSize(TYPE_MICRO.size)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.phaseTextColor())
          .padding({ left: 8, right: 8, top: 4, bottom: 4 })
          .backgroundColor(this.phaseBg())
          .borderRadius(999)
        Blank()
        Text('仅本次工具调用')
          .fontSize(TYPE_MICRO.size)
          .fontColor($r('app.color.text_tertiary'))
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)

      Text('等待审批 · ' + this.toolName())
        .fontSize(TYPE_MICRO.size)
        .fontColor($r('app.color.warning'))
        .width('100%')

      Text(this.titleText())
        .fontSize(TYPE_TITLE.size)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.text_primary'))
        .lineHeight(TYPE_TITLE.lineHeight)
        .width('100%')

      Column({ space: 4 }) {
        this.MetaRow('工具', this.toolName())
        this.MetaRow('调用 ID', this.callId().length > 0 ? this.callId() : '（未提供）')
      }
      .width('100%')

      if (this.targetUsable()) {
        Column({ space: 4 }) {
          Text('实际目标 / 命令（来自会话历史 tool/call）')
            .fontSize(TYPE_MICRO.size)
            .fontColor($r('app.color.text_tertiary'))
            .width('100%')
          Text(this.targetCommand())
            .fontSize(TYPE_CODE.size)
            .fontFamily('monospace')
            .fontColor($r('app.color.text_primary'))
            .lineHeight(TYPE_CODE.lineHeight)
            .width('100%')
            .padding(10)
            .backgroundColor($r('app.color.input_bg'))
            .borderRadius(10)
            .border({ width: 1, color: $r('app.color.border') })
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)
      } else {
        Column({ space: 4 }) {
          Text(INTERACTION_MISSING_TARGET_TEXT)
            .fontSize(TYPE_SUBTITLE.size)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.error'))
            .width('100%')
          Text(this.targetWarning())
            .fontSize(TYPE_CAPTION_SM.size)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(18)
            .width('100%')
          Text(INTERACTION_MISSING_TARGET_REASON)
            .fontSize(TYPE_MICRO.size)
            .fontColor($r('app.color.text_tertiary'))
            .lineHeight(16)
            .width('100%')
          if (this.targetMismatch()) {
            Text('历史记录工具：' + this.targetToolName() + ' · 请求工具：' + this.toolName())
              .fontSize(TYPE_CAPTION_SM.size)
              .fontColor($r('app.color.text_secondary'))
              .width('100%')
          }
          if (this.targetCommand().length > 0) {
            Text(this.targetCommand())
              .fontSize(TYPE_CODE.size)
              .fontFamily('monospace')
              .fontColor($r('app.color.text_primary'))
              .lineHeight(TYPE_CODE.lineHeight)
              .width('100%')
              .padding(10)
              .backgroundColor($r('app.color.input_bg'))
              .borderRadius(10)
          }
        }
        .width('100%')
        .padding(10)
        .backgroundColor($r('app.color.error_bg'))
        .borderRadius(12)
        .border({ width: 1, color: $r('app.color.error_border') })
        .alignItems(HorizontalAlign.Start)
      }

      if (this.showHostReason()) {
        Column({ space: 4 }) {
          Text('Host 说明（reason）')
            .fontSize(TYPE_MICRO.size)
            .fontColor($r('app.color.text_tertiary'))
            .width('100%')
          Text(this.hostReason())
            .fontSize(TYPE_CAPTION_SM.size)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(18)
            .width('100%')
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)
      }

      Text('Host 未提供结构化的范围/风险字段；以上仅为 Host 文案原文，未作推断。')
        .fontSize(TYPE_MICRO.size)
        .fontColor($r('app.color.text_tertiary'))
        .lineHeight(16)
        .width('100%')

      if (this.phaseNote().length > 0) {
        Text(this.phaseNote())
          .fontSize(TYPE_CAPTION_SM.size)
          .fontColor(this.phaseTextColor())
          .lineHeight(18)
          .width('100%')
          .padding(8)
          .backgroundColor(this.phaseBg())
          .borderRadius(8)
      }

      Row({ space: 8 }) {
        Button({ type: ButtonType.Capsule, stateEffect: true }) {
          Text('拒绝')
            .fontSize(15)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.canAct() ? $r('app.color.error') : $r('app.color.text_disabled'))
        }
        .id('interaction-reject-' + this.entry.eventId)
        .layoutWeight(1)
        .height(TOUCH.buttonSecondary)
        .padding(0)
        .backgroundColor(this.canAct() ? $r('app.color.error_bg') : $r('app.color.input_bg'))
        .border({ width: 1, color: this.canAct() ? $r('app.color.error_border') : $r('app.color.border') })
        .enabled(this.canAct())
        .accessibilityText('拒绝本次工具调用；不会自动同意')
        .onClick(() => {
          if (this.canAct()) {
            this.onReject(this.entry.eventId);
          }
        })
        if (this.targetUsable()) {
          Button({ type: ButtonType.Capsule, stateEffect: true }) {
            Text(this.entry.phase === 'sending' ? '提交中…' : '允许一次')
              .fontSize(15)
              .fontWeight(FontWeight.Medium)
              .fontColor(this.canAllow() ? $r('app.color.on_brand') : $r('app.color.text_disabled'))
          }
          .id('interaction-approve-' + this.entry.eventId)
          .layoutWeight(1)
          .height(TOUCH.buttonSecondary)
          .padding(0)
          .backgroundColor(this.canAllow() ? $r('app.color.brand') : $r('app.color.input_bg'))
          .border({ width: 1, color: this.canAllow() ? $r('app.color.brand') : $r('app.color.border') })
          .enabled(this.canAllow())
          .accessibilityText(this.canAllow()
            ? '允许一次：只对本次工具调用生效'
            : '当前不能允许')
          .onClick(() => {
            if (this.canAllow()) {
              this.onApprove(this.entry.eventId);
            }
          })
        }
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)

      Button({ type: ButtonType.Capsule, stateEffect: true }) {
        Text('去电脑端处理（不会自动同意或拒绝）')
          .fontSize(TYPE_SUBTITLE.size)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.brand_text'))
      }
      .id('interaction-switch-web-' + this.entry.eventId)
      .width('100%')
      .height(TOUCH.min)
      .padding(0)
      .backgroundColor($r('app.color.card'))
      .border({ width: 1, color: $r('app.color.border') })
      .accessibilityText('去电脑端处理；手机不会发送任何结果，Host 待处理项保留')
      .onClick(() => {
        this.onSwitchToWeb();
      })
    }
    .id('interaction-approval-' + this.entry.eventId)
    .width('100%')
    .padding(14)
    .backgroundColor($r('app.color.card'))
    .borderRadius(16)
    .border({ width: 1, color: $r('app.color.warning_border') })
    .alignItems(HorizontalAlign.Start)
  }
}

@Component
struct QuestionPromptCard {
  @Prop entry: RemoteInteractionEntry = EMPTY_INTERACTION;
  @Prop initialDrafts: QuestionDraftState[] = [];
  @State drafts: QuestionDraftState[] = [];
  /** Local clock used only for the countdown Text (never part of the ForEach key). */
  @State nowMs: number = 0;
  private countdownTimer: number = -1;
  onDraftChanged: (draft: QuestionDraftState) => void = (draft: QuestionDraftState) => {};
  onAnswer: (eventId: string, answer: RemoteQuestionAnswerValue) => void =
    (eventId: string, answer: RemoteQuestionAnswerValue) => {};
  onContinuedAnswer: (callId: string, answer: RemoteQuestionAnswerValue) => void =
    (callId: string, answer: RemoteQuestionAnswerValue) => {};
  onHoldTimeout: (eventId: string) => void = (eventId: string) => {};
  onSwitchToWeb: () => void = () => {};

  aboutToAppear(): void {
    const restored: QuestionDraftState[] = [];
    for (let index = 0; index < this.initialDrafts.length; index++) {
      const source: QuestionDraftState = this.initialDrafts[index];
      restored.push({
        questionId: source.questionId,
        selected: source.selected.slice(),
        custom: source.custom,
        skipped: source.skipped,
      });
    }
    this.drafts = restored;
    this.nowMs = Date.now();
    this.syncCountdownTimer();
  }

  aboutToDisappear(): void {
    this.stopCountdownTimer();
  }

  private countdownRunning(): boolean {
    return (this.entry.timerKind === 'wait' || this.entry.timerKind === 'timeout')
      && this.entry.timerState === 'active' && this.entry.deadlineAt > 0;
  }

  private syncCountdownTimer(): void {
    if (!this.countdownRunning()) {
      this.stopCountdownTimer();
      return;
    }
    this.nowMs = Date.now();
    if (this.countdownTimer !== -1) {
      return;
    }
    this.countdownTimer = setInterval(() => {
      this.nowMs = Date.now();
    }, 500);
  }

  private stopCountdownTimer(): void {
    if (this.countdownTimer !== -1) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = -1;
    }
  }

  private remainingText(): string {
    if (!this.countdownRunning()) {
      return '';
    }
    const now: number = this.nowMs > 0 ? this.nowMs : Date.now();
    return formatInteractionRemaining(interactionRemainingMs(this.entry.deadlineAt, now));
  }

  private request(): RemoteQuestionRequest | null {
    return this.entry.questions;
  }

  private questions(): RemoteQuestionItem[] {
    const request: RemoteQuestionRequest | null = this.request();
    // Return a fresh array per render so ForEach re-evaluates option/selection
    // bindings (they read @State drafts) after every explicit tap/keystroke.
    return request === null ? [] : request.questions.slice();
  }

  private optionsOf(question: RemoteQuestionItem): RemoteQuestionOption[] {
    return question.options.slice();
  }

  private canAct(): boolean {
    if (this.entry.timerState === 'expired') {
      // Host wait deadline reached (or a blocking timeout expired): never answer
      // through the ordinary path again.
      return false;
    }
    return canSubmitInteraction(this.entry);
  }

  private draftOf(questionId: string): QuestionDraftState {
    for (let index = 0; index < this.drafts.length; index++) {
      if (this.drafts[index].questionId === questionId) {
        return this.drafts[index];
      }
    }
    return emptyDraftState(questionId);
  }

  private applyDraft(next: QuestionDraftState): void {
    const copy: QuestionDraftState[] = [];
    let replaced: boolean = false;
    for (let index = 0; index < this.drafts.length; index++) {
      if (this.drafts[index].questionId === next.questionId) {
        copy.push(next);
        replaced = true;
      } else {
        copy.push(this.drafts[index]);
      }
    }
    if (!replaced) {
      copy.push(next);
    }
    this.drafts = copy;
    this.onDraftChanged({
      questionId: next.questionId,
      selected: next.selected.slice(),
      custom: next.custom,
      skipped: next.skipped,
    });
  }

  private answerDraftOf(questionId: string): QuestionAnswerDraft {
    const draft: QuestionDraftState = this.draftOf(questionId);
    return {
      id: questionId,
      selected: draft.selected.slice(),
      custom: draft.custom,
      skipped: draft.skipped,
    };
  }

  private isSelected(questionId: string, label: string): boolean {
    return this.draftOf(questionId).selected.indexOf(label) >= 0;
  }

  private selectionMark(question: RemoteQuestionItem, label: string): string {
    const selected: boolean = this.isSelected(question.id, label);
    if (question.multiSelect === true) {
      return selected ? '☑' : '☐';
    }
    return selected ? '●' : '○';
  }

  private customOf(questionId: string): string {
    return this.draftOf(questionId).custom;
  }

  private isSkipped(questionId: string): boolean {
    return this.draftOf(questionId).skipped;
  }

  private questionComplete(question: RemoteQuestionItem): boolean {
    return isQuestionComplete(question, this.answerDraftOf(question.id));
  }

  private allComplete(): boolean {
    const questions: RemoteQuestionItem[] = this.questions();
    if (questions.length === 0) {
      return false;
    }
    for (let index = 0; index < questions.length; index++) {
      if (!isQuestionComplete(questions[index], this.answerDraftOf(questions[index].id))) {
        return false;
      }
    }
    return true;
  }

  private canSubmit(): boolean {
    return this.canAct() && this.allComplete();
  }

  /** Only a live blocking-timeout question can be put on hold, by explicit tap. */
  private canHold(): boolean {
    if (this.entry.continuedCallId.length > 0) {
      return false;
    }
    const request: RemoteQuestionRequest | null = this.request();
    return this.entry.phase === 'pending' && request !== null && request.timeout !== null
      && this.entry.timerKind === 'timeout' && this.entry.timerState === 'active';
  }

  private questionHeadline(question: RemoteQuestionItem): string {
    const intent = question.intent;
    if (intent !== null && intent.known && intent.kind === 'approval' && intent.displayQuestion !== null) {
      const localized: string = pickLocalizedText(intent.displayQuestion, 'zh');
      if (localized.length > 0) {
        return localized;
      }
    }
    return question.question;
  }

  private questionDetailText(question: RemoteQuestionItem): string {
    const intent = question.intent;
    if (intent !== null && intent.known && intent.kind === 'approval' && intent.displayDetail !== null) {
      const localized: string = pickLocalizedText(intent.displayDetail, 'zh');
      if (localized.length > 0) {
        return localized;
      }
    }
    return question.detail;
  }

  private subjectName(question: RemoteQuestionItem): string {
    const intent = question.intent;
    if (intent === null || !intent.known || intent.kind !== 'approval') {
      return '';
    }
    return intent.subjectName;
  }

  private timingNote(): string {
    if (this.entry.continuedCallId.length > 0) {
      return CONTINUED_QUESTIONS_TEXT + ' 成功提交后仍要等 session/projections 的 continued 结算。';
    }
    const request: RemoteQuestionRequest | null = this.request();
    if (request === null) {
      return '';
    }
    if (this.entry.phase === 'disconnected') {
      if (request.wait !== null && request.wait.timed) {
        return '交互通道已断开：不再由本机计时；attachWait claim 已释放，Host 计时已恢复，等待 Host 撤销或重连重投（切走不会重新开计时）。';
      }
      if (request.timeout !== null) {
        return '交互通道已断开：不再读取 watchTimeout（只观察，不会暂停 Host 计时）；等待重连重投或 Host 撤销。';
      }
    }
    if (this.entry.timerKind === 'wait') {
      if (this.entry.timerState === 'opening') {
        return '正在连接 Host 的 timed 等待（attachWait），以暂停 Host 计时；收到首帧前仍可能超时。';
      }
      if (this.entry.timerState === 'active') {
        return '已挂接 Host 的 timed 等待（attachWait 已暂停 Host 计时）。剩余 ' + this.remainingText()
          + '；到 0 仍未作答，会向 Host 发送一次“超时未答”（ASK_TIMED_OUT），之后不能作答。';
      }
      if (this.entry.timerState === 'engaged') {
        return '已开始作答：本机倒计时已停止；attachWait 仍保持，Host 计时暂停，仍可正常提交。';
      }
      if (this.entry.timerState === 'expired') {
        return '本机保持的等待截止已到：已按超时处理并向 Host 发送一次 ASK_TIMED_OUT；此卡不能再作答。';
      }
      if (this.entry.timerState === 'lost') {
        return 'Host 的 timed 等待计时流已结束或不可用（attachWait）；不再由本机计时，等待 Host 撤销或重投（切走会释放 claim）。';
      }
    }
    if (this.entry.timerKind === 'timeout') {
      if (this.entry.timerState === 'opening') {
        return '正在读取 Host 的阻塞截止时间（watchTimeout；只观察，不会暂停计时）…';
      }
      if (this.entry.timerState === 'active') {
        return 'Host 的阻塞截止时间还剩 ' + this.remainingText()
          + '（watchTimeout 只观察，不会暂停计时）。到点由 Host 撤销；本机不会发送 $events/result。';
      }
      if (this.entry.timerState === 'held') {
        return '已保持等待：Host 已永久取消该阻塞截止（holdTimeout）。仍可正常作答。';
      }
      if (this.entry.timerState === 'expired') {
        return 'Host 的阻塞截止时间已到，正在等待 Host 撤销（cancel）；本机不会发送 $events/result，也不再作答。';
      }
      if (this.entry.timerState === 'lost') {
        return 'Host 截止时间的观察流已结束或不可用（watchTimeout）；到点仍由 Host 撤销，本机不会自行发结果。';
      }
    }
    if (request.wait !== null) {
      return request.wait.timed
        ? 'Host 标记了 timed 等待（wait.timed）：当前未持有 attachWait（不在当前会话/历史页），Host 计时未暂停。'
        : 'Host 标记了 wait 等待：本版本不会占用/暂停 Host 计时。';
    }
    if (request.timeout !== null) {
      return 'Host 带截止时间（timeout）：尚未收到 watchTimeout 的剩余时间；到点由 Host 撤销，本机不自行发结果。';
    }
    return '';
  }

  private phaseLabel(): string {
    if (this.entry.phase === 'queued') {
      return '已交给 Agent，等待确认/生效';
    }
    if (this.entry.phase === 'unavailable') {
      return '当前不能回答';
    }
    if (this.entry.timerKind === 'wait' && this.entry.timerState === 'expired') {
      if (this.entry.phase === 'submitted') {
        return '已超时，已通知 Host';
      }
      if (this.entry.phase === 'error') {
        return '超时通知失败';
      }
      if (this.entry.phase === 'sending') {
        return '已超时，正在通知 Host…';
      }
      if (this.entry.phase === 'pending') {
        return '已超时';
      }
    }
    if (this.entry.timerKind === 'timeout' && this.entry.timerState === 'expired'
      && this.entry.phase === 'pending') {
      return 'Host 截止时间已到';
    }
    if (this.entry.phase === 'pending') {
      return '等待回答';
    }
    if (this.entry.phase === 'sending') {
      return '提交中…';
    }
    if (this.entry.phase === 'submitted') {
      return '已提交，等待 Host 确认';
    }
    if (this.entry.phase === 'cancelled') {
      return '已撤销或已在别处处理';
    }
    if (this.entry.phase === 'error') {
      return this.entry.retryable ? '提交失败，可手动重试' : '提交失败';
    }
    if (this.entry.phase === 'disconnected') {
      return '通道断开，已禁用';
    }
    return '等待回答';
  }

  private phaseNote(): string {
    if (this.entry.continuedCallId.length > 0) {
      if (this.entry.phase === 'sending') {
        return '正在提交回答（userQuestions/answer），请稍候…';
      }
      if (this.entry.phase === 'queued') {
        return this.entry.errorText.length > 0
          ? this.entry.errorText : '已交给 Agent，等待确认/生效；不会重复提交。';
      }
      if (this.entry.phase === 'unavailable') {
        return this.entry.errorText.length > 0 ? this.entry.errorText : '当前不能回答；正在重新读取投影。';
      }
      if (this.entry.phase === 'error') {
        return this.entry.errorText;
      }
      if (this.entry.phase === 'pending' && this.entry.errorText.length > 0) {
        return this.entry.errorText;
      }
      return '';
    }
    if (this.entry.phase === 'sending') {
      return '正在提交回答，请稍候…';
    }
    if (this.entry.phase === 'submitted') {
      return '已提交，等待 Host 确认。是否生效以 Host 取消帧或会话记录为准。';
    }
    if (this.entry.phase === 'cancelled') {
      return INTERACTION_CANCELLED_TEXT;
    }
    if (this.entry.phase === 'error' || this.entry.phase === 'disconnected') {
      if (this.entry.phase === 'disconnected' && this.entry.acknowledged) {
        return this.entry.errorText + '（已提交但尚未收到 Host 确认）';
      }
      return this.entry.errorText;
    }
    return '';
  }

  private phaseTextColor(): ResourceColor {
    if (this.entry.phase === 'cancelled' || this.entry.phase === 'error') {
      return $r('app.color.error');
    }
    if (this.entry.phase === 'submitted' || this.entry.phase === 'sending'
      || this.entry.phase === 'queued') {
      return $r('app.color.brand_text');
    }
    return $r('app.color.warning');
  }

  private phaseBg(): ResourceColor {
    if (this.entry.phase === 'cancelled' || this.entry.phase === 'error') {
      return $r('app.color.error_bg');
    }
    if (this.entry.phase === 'submitted' || this.entry.phase === 'sending'
      || this.entry.phase === 'queued') {
      return $r('app.color.brand_tint');
    }
    return $r('app.color.warning_bg');
  }

  private toggleOption(question: RemoteQuestionItem, label: string): void {
    if (!this.canAct()) {
      return;
    }
    const current: QuestionDraftState = this.draftOf(question.id);
    if (question.multiSelect === true) {
      const nextSelected: string[] = current.selected.slice();
      const at: number = nextSelected.indexOf(label);
      if (at >= 0) {
        nextSelected.splice(at, 1);
      } else {
        nextSelected.push(label);
      }
      this.applyDraft({
        questionId: question.id, selected: nextSelected, custom: current.custom, skipped: false,
      });
      return;
    }
    const already: boolean = current.selected.length === 1 && current.selected[0] === label;
    const nextSingle: string[] = already ? [] : [label];
    this.applyDraft({
      questionId: question.id, selected: nextSingle, custom: '', skipped: false,
    });
  }

  private onCustomChange(question: RemoteQuestionItem, value: string): void {
    if (!this.canAct()) {
      return;
    }
    const current: QuestionDraftState = this.draftOf(question.id);
    let nextSelected: string[] = current.selected.slice();
    if (question.multiSelect !== true) {
      nextSelected = value.length > 0 ? [] : nextSelected;
    }
    this.applyDraft({
      questionId: question.id, selected: nextSelected, custom: value, skipped: false,
    });
  }

  private toggleSkip(question: RemoteQuestionItem): void {
    if (!this.canAct()) {
      return;
    }
    const current: QuestionDraftState = this.draftOf(question.id);
    if (current.skipped) {
      this.applyDraft({ questionId: question.id, selected: [], custom: '', skipped: false });
    } else {
      this.applyDraft({ questionId: question.id, selected: [], custom: '', skipped: true });
    }
  }

  private submit(): void {
    if (!this.canSubmit()) {
      return;
    }
    const questions: RemoteQuestionItem[] = this.questions();
    const drafts: QuestionAnswerDraft[] = [];
    for (let index = 0; index < questions.length; index++) {
      drafts.push(this.answerDraftOf(questions[index].id));
    }
    const answer: RemoteQuestionAnswerValue | null = encodeQuestionAnswer(questions, drafts);
    if (answer === null) {
      return;
    }
    if (this.entry.continuedCallId.length > 0) {
      // Projection-derived continued questions NEVER go through $events/result.
      this.onContinuedAnswer(this.entry.continuedCallId, answer);
      return;
    }
    this.onAnswer(this.entry.eventId, answer);
  }

  build() {
    Column({ space: 10 }) {
      Row({ space: 8 }) {
        Text(this.phaseLabel())
          .fontSize(TYPE_MICRO.size)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.phaseTextColor())
          .padding({ left: 8, right: 8, top: 4, bottom: 4 })
          .backgroundColor(this.phaseBg())
          .borderRadius(999)
        Blank()
        Text(`共 ${this.questions().length} 题 · 无默认选项`)
          .fontSize(TYPE_MICRO.size)
          .fontColor($r('app.color.text_tertiary'))
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)

      if (this.timingNote().length > 0) {
        Text(this.timingNote())
          .fontSize(TYPE_CAPTION_SM.size)
          .fontColor($r('app.color.warning'))
          .lineHeight(18)
          .width('100%')
          .padding(8)
          .backgroundColor($r('app.color.warning_bg'))
          .borderRadius(8)
      }

      if (this.canHold()) {
        Button({ type: ButtonType.Capsule, stateEffect: true }) {
          Text('保持等待（不再超时）')
            .fontSize(TYPE_SUBTITLE.size)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.brand_text'))
        }
        .id('interaction-hold-' + this.entry.eventId)
        .width('100%')
        .height(TOUCH.buttonSecondary)
        .padding(0)
        .backgroundColor($r('app.color.brand_tint'))
        .border({ width: 1, color: $r('app.color.brand_border') })
        .accessibilityText('保持等待：让 Host 永久取消该阻塞问题的截止时间；不会替用户作答')
        .onClick(() => {
          if (this.canHold()) {
            this.onHoldTimeout(this.entry.eventId);
          }
        })
      }

      ForEach(this.questions(), (question: RemoteQuestionItem) => {
        Column({ space: 6 }) {
          if (question.header.length > 0) {
            Text(question.header)
              .fontSize(TYPE_MICRO.size)
              .fontColor($r('app.color.text_tertiary'))
              .width('100%')
          }
          Text(this.questionHeadline(question))
            .fontSize(TYPE_ROW.size)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_primary'))
            .lineHeight(22)
            .width('100%')
          if (this.subjectName(question).length > 0) {
            Text('对象：' + this.subjectName(question))
              .fontSize(TYPE_CAPTION_SM.size)
              .fontColor($r('app.color.text_secondary'))
              .width('100%')
          }
          if (this.questionDetailText(question).length > 0) {
            Text(this.questionDetailText(question))
              .fontSize(TYPE_CAPTION_SM.size)
              .fontColor($r('app.color.text_secondary'))
              .lineHeight(18)
              .width('100%')
          }
          if (isApprovalIntentQuestion(question)) {
            Text('Host 将此题标记为 permission 决策：只能选择 Host 提供的动作 label，不能填写自由文字或跳过。')
              .fontSize(TYPE_MICRO.size)
              .fontColor($r('app.color.warning'))
              .lineHeight(16)
              .width('100%')
          }
          if (question.options.length > 0) {
            ForEach(this.optionsOf(question), (option: RemoteQuestionOption, index: number) => {
              Row({ space: 10 }) {
                Text(this.selectionMark(question, option.label))
                  .fontSize(18)
                  .fontColor(this.isSelected(question.id, option.label)
                    ? $r('app.color.brand_text') : $r('app.color.text_tertiary'))
                  .width(24)
                  .textAlign(TextAlign.Center)
                Column({ space: 2 }) {
                  Text(option.label)
                    .fontSize(TYPE_SUBTITLE.size)
                    .fontColor($r('app.color.text_primary'))
                    .lineHeight(20)
                    .width('100%')
                  if (option.description.length > 0) {
                    Text(option.description)
                      .fontSize(TYPE_CAPTION_SM.size)
                      .fontColor($r('app.color.text_secondary'))
                      .lineHeight(18)
                      .width('100%')
                  }
                }
                .layoutWeight(1)
                .alignItems(HorizontalAlign.Start)
              }
              .id('interaction-option-' + this.entry.eventId + '-' + question.id + '-' + index)
              .width('100%')
              .constraintSize({ minHeight: TOUCH.min })
              .padding({ left: 10, right: 10, top: 8, bottom: 8 })
              .backgroundColor(this.isSelected(question.id, option.label)
                ? $r('app.color.brand_tint') : $r('app.color.input_bg'))
              .borderRadius(12)
              .border({
                width: 1,
                color: this.isSelected(question.id, option.label)
                  ? $r('app.color.brand_border') : $r('app.color.border'),
              })
              .opacity(this.canAct() ? 1 : 0.55)
              .enabled(this.canAct())
              .accessibilityText((question.multiSelect === true ? '多选' : '单选') + '：' + option.label)
              .onClick(() => {
                this.toggleOption(question, option.label);
              })
            }, (option: RemoteQuestionOption, index: number) => question.id + ':' + index)
          }
          if (!isApprovalIntentQuestion(question)) {
            TextInput({ text: this.customOf(question.id), placeholder: question.multiSelect === true
              ? '其他 / 补充文字（可与上述选项同时保留）'
              : '其他 / 自定义回答（填写后替代选项选择）' })
              .id('interaction-custom-' + this.entry.eventId + '-' + question.id)
              .fontSize(TYPE_SUBTITLE.size)
              .fontColor($r('app.color.text_primary'))
              .placeholderColor($r('app.color.text_tertiary'))
              .backgroundColor($r('app.color.input_bg'))
              .borderRadius(12)
              .border({ width: 1, color: $r('app.color.border') })
              .height(TOUCH.min)
              .width('100%')
              .enabled(this.canAct())
              .onChange((value: string) => {
                this.onCustomChange(question, value);
              })
            Row({ space: 8 }) {
              Text(this.isSkipped(question.id) ? '已跳过 · 点此取消跳过' : '跳过此题（提交为未回答）')
                .id('interaction-skip-' + this.entry.eventId + '-' + question.id)
                .fontSize(TYPE_CAPTION_SM.size)
                .fontWeight(FontWeight.Medium)
                .fontColor(this.isSkipped(question.id)
                  ? $r('app.color.brand_text') : $r('app.color.text_secondary'))
                .height(TOUCH.min)
                .padding({ left: 10, right: 10 })
                .textAlign(TextAlign.Center)
                .backgroundColor(this.isSkipped(question.id)
                  ? $r('app.color.brand_tint') : $r('app.color.input_bg'))
                .borderRadius(12)
                .border({
                  width: 1,
                  color: this.isSkipped(question.id)
                    ? $r('app.color.brand_border') : $r('app.color.border'),
                })
                .opacity(this.canAct() ? 1 : 0.55)
                .enabled(this.canAct())
                .accessibilityText(this.isSkipped(question.id) ? '取消跳过此题' : '跳过此题，提交空选择')
                .onClick(() => {
                  this.toggleSkip(question);
                })
              Blank()
              Text(this.questionComplete(question) ? '已决定' : '尚未决定')
                .fontSize(TYPE_MICRO.size)
                .fontColor(this.questionComplete(question)
                  ? $r('app.color.brand_text') : $r('app.color.warning'))
            }
            .width('100%')
            .alignItems(VerticalAlign.Center)
          }
        }
        .id('interaction-question-' + this.entry.eventId + '-' + question.id)
        .width('100%')
        .padding(10)
        .backgroundColor($r('app.color.card'))
        .borderRadius(12)
        .border({ width: 1, color: $r('app.color.border') })
        .alignItems(HorizontalAlign.Start)
      }, (question: RemoteQuestionItem) => question.id)

      if (this.canAct() && !this.allComplete()) {
        Text('还有题目未作答或未跳过：每题都需要明确选择、填写文字，或点击“跳过此题”。')
          .fontSize(TYPE_CAPTION_SM.size)
          .fontColor($r('app.color.warning'))
          .lineHeight(18)
          .width('100%')
      }

      if (this.phaseNote().length > 0) {
        Text(this.phaseNote())
          .fontSize(TYPE_CAPTION_SM.size)
          .fontColor(this.phaseTextColor())
          .lineHeight(18)
          .width('100%')
          .padding(8)
          .backgroundColor(this.phaseBg())
          .borderRadius(8)
      }

      Button({ type: ButtonType.Capsule, stateEffect: true }) {
        Text(this.entry.phase === 'sending' ? '提交中…' : '提交回答')
          .fontSize(15)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.canSubmit() ? $r('app.color.on_brand') : $r('app.color.text_disabled'))
      }
      .id('interaction-submit-' + this.entry.eventId)
      .width('100%')
      .height(TOUCH.buttonSecondary)
      .padding(0)
      .backgroundColor(this.canSubmit() ? $r('app.color.brand') : $r('app.color.input_bg'))
      .border({ width: 1, color: this.canSubmit() ? $r('app.color.brand') : $r('app.color.border') })
      .enabled(this.canSubmit())
      .accessibilityText('提交回答；不会自动作答，也不会自动重试')
      .onClick(() => {
        this.submit();
      })

      Button({ type: ButtonType.Capsule, stateEffect: true }) {
        Text('去电脑端处理（不会自动作答）')
          .fontSize(TYPE_SUBTITLE.size)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.brand_text'))
      }
      .id('interaction-switch-web-' + this.entry.eventId)
      .width('100%')
      .height(TOUCH.min)
      .padding(0)
      .backgroundColor($r('app.color.card'))
      .border({ width: 1, color: $r('app.color.border') })
      .accessibilityText('去电脑端处理；手机不会发送任何结果，Host 待处理项保留')
      .onClick(() => {
        this.onSwitchToWeb();
      })
    }
    .id('interaction-questions-' + this.entry.eventId)
    .width('100%')
    .padding(14)
    .backgroundColor($r('app.color.card'))
    .borderRadius(16)
    .border({ width: 1, color: $r('app.color.warning_border') })
    .alignItems(HorizontalAlign.Start)
  }
}

@Component
struct UnsupportedPromptCard {
  @Prop entry: RemoteInteractionEntry = EMPTY_INTERACTION;
  onSwitchToWeb: () => void = () => {};

  private titleText(): string {
    if (this.entry.phase === 'cancelled') {
      return '无法识别此交互';
    }
    return INTERACTION_UNSUPPORTED_TEXT;
  }

  private detail(): string {
    const base: string = '事件：' + this.entry.event;
    if (this.entry.unsupportedReason.length > 0) {
      return base + ' · ' + this.entry.unsupportedReason;
    }
    return base;
  }

  build() {
    Column({ space: 8 }) {
      Text(this.titleText())
        .fontSize(TYPE_TITLE.size)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.warning'))
        .width('100%')
      Text(this.detail())
        .fontSize(TYPE_CAPTION_SM.size)
        .fontColor($r('app.color.text_secondary'))
        .lineHeight(18)
        .width('100%')
      if (this.entry.phase === 'cancelled') {
        Text(INTERACTION_CANCELLED_TEXT)
          .fontSize(TYPE_SUBTITLE.size)
          .fontColor($r('app.color.text_primary'))
          .lineHeight(20)
          .width('100%')
      } else {
        Text('手机端不会发送 next、拒绝或任何答案；该请求仍在 Host 待处理，请到电脑端处理。')
          .fontSize(TYPE_CAPTION_SM.size)
          .fontColor($r('app.color.text_tertiary'))
          .lineHeight(18)
          .width('100%')
      }
      Button({ type: ButtonType.Capsule, stateEffect: true }) {
        Text('去电脑端处理')
          .fontSize(TYPE_SUBTITLE.size)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.brand_text'))
      }
      .id('interaction-switch-web-' + this.entry.eventId)
      .width('100%')
      .height(TOUCH.min)
      .padding(0)
      .backgroundColor($r('app.color.card'))
      .border({ width: 1, color: $r('app.color.border') })
      .onClick(() => {
        this.onSwitchToWeb();
      })
    }
    .id('interaction-unsupported-' + this.entry.eventId)
    .width('100%')
    .padding(14)
    .backgroundColor($r('app.color.warning_bg'))
    .borderRadius(16)
    .border({ width: 1, color: $r('app.color.warning_border') })
    .alignItems(HorizontalAlign.Start)
  }
}
