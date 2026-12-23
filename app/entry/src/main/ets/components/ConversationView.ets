import { pasteboard } from '@kit.BasicServicesKit';
import { LengthMetrics } from '@kit.ArkUI';
import { HistoryEntry } from '../core/protocol/history';
import {
  ConversationItem,
  ConversationModel,
  ConversationTool,
  ConversationToolGroup,
  buildConversation,
  foldConversationProcesses,
  groupConversationItems,
  isProcessRowGroup,
  processTextPreview,
  toolStateLabel,
  toolResultPreview,
} from '../core/protocol/conversation';
import {
  ReadingAnchor,
  ReadingAnchorRestorePlan,
  ReadingResumePlan,
  makeReadingAnchor,
  planReadingAnchorPrepend,
  planReadingAnchorRestore,
  planReadingBlockOffset,
  planReadingResume,
  sameReadingAnchor,
} from '../core/protocol/reading-anchor';
import { MdBlock, parseMarkdown } from '../core/markdown/markdown';
import { MarkdownView, markdownBlockElementId } from './MarkdownView';
import {
  WorkspaceChangeCard,
  mergeChangeCardsIntoItems,
} from '../core/protocol/workspace-changes';
import { ConversationChangesCard } from './ConversationChangesCard';

const EMPTY_ITEM: ConversationItem = {
  key: '', kind: 'notice', seq: 0, endSeq: 0, title: '', text: '', detail: '', tone: 'muted',
  streaming: false, tool: null,
};
const EMPTY_GROUP: ConversationToolGroup = {
  key: '', name: '', count: 0, summary: '', items: [],
};
/**
 * contentStartOffset used by the conversation List. ScrollAlign.START aligns
 * relative to this content start, so the saved relative offset is measured
 * from the same baseline (see readAnchorOffset()).
 */
const CONVERSATION_CONTENT_START_VP: number = 6;
const CONVERSATION_CONTENT_END_VP: number = 8;
const CONVERSATION_LIST_ID: string = 'p105-conversation-list';
const ROW_KEY_OLDER_BUTTON: string = '__p105_reading_row_older_button__';
const ROW_KEY_OLDER_ERROR: string = '__p105_reading_row_older_error__';
const ROW_KEY_STREAMING: string = '__p105_reading_row_streaming__';
const ROW_KEY_FOOTER: string = '__p105_reading_row_footer__';
const ROW_KEY_SPACER: string = '__p105_reading_row_spacer__';
const READING_ROW_PREFIX: string = '__p105_reading_row_';

/** Screen-vp vertical band of one Markdown block inside its message row. */
interface AnchorBlockBand {
  readonly top: number;
  readonly height: number;
}

function clipForDisplay(value: string, max: number): string {
  if (value.length <= max) {
    return value;
  }
  return value.substring(0, max) + '\n…（已截断显示，共 ' + value.length + ' 字）';
}

/**
 * P2-01/P2-02/P2-03 pull-forward: native conversation reader.
 *
 * Reads HistoryEntry rows from P0-04's validated session/events extraction
 * plus the live assistant-stream tail from session/follow. Markdown is parsed
 * and drawn with ArkUI primitives (no WebView). The P2-04a composer lives in
 * NativeWorkspacePage; this view still only renders the conversation window.
 */
@Component
export struct ConversationView {
  @Prop entries: HistoryEntry[] = [];
  @Prop streamingText: string = '';
  @Prop streamingReasoning: string = '';
  @Prop streaming: boolean = false;
  @Prop turnRunning: boolean = false;
  @Prop liveState: string = 'off';
  @Prop hasMore: boolean = false;
  @Prop olderLoading: boolean = false;
  @Prop olderError: string = '';
  @Prop footerText: string = '';
  // rc4 turn-tail "已编辑 N 个文件" cards, keyed by their announcing
  // workspace/changes event seq. The page owns summary loading/retry.
  @Prop @Watch('onChangeCardsChanged') changeCards: WorkspaceChangeCard[] = [];
  @Prop @Watch('onTick') updateTick: number = 0;
  // P1-05 foreground resync: loadHistory() replaces the whole history window.
  // The page bumps this after every completed history reload so a view that
  // survived the reload (the loading state can be coalesced with the loaded
  // one) re-applies its reading intent instead of staying at the list top.
  @Prop @Watch('onHistoryReload') historyReloadVersion: number = 0;
  // P1-05: the page owns the per-session anchor store and passes the saved
  // anchor in for this mount; the view reports every changed anchor back.
  @Prop @Watch('onSessionChanged') sessionId: string = '';
  @Prop initialAnchorKey: string = '';
  @Prop initialAnchorOffset: number = 0;
  @Prop initialAnchorIndex: number = -1;
  @Prop initialAnchorBlockIndex: number = -1;
  @Prop initialAnchorBlockFraction: number = 0;
  @StorageProp('fontSizeScale') @Watch('onFontScaleChange') layoutFontScale: number = 1;
  onLoadOlder: () => void = () => {};
  onReconnect: () => void = () => {};
  onAnchorChange: (sessionId: string, anchor: ReadingAnchor | null) => void =
    (sessionId: string, anchor: ReadingAnchor | null) => {};
  onOpenChangeFile: (seq: number, fileIndex: number) => void =
    (seq: number, fileIndex: number) => {};
  onRetryChange: (seq: number) => void = (seq: number) => {};

  @State autoFollow: boolean = true;
  @State hasNew: boolean = false;
  /** Process-fold expansion is lifted here so streaming re-renders never lose it. */
  @State expandedProcessKeys: string[] = [];
  private scroller: ListScroller = new ListScroller();
  private lastFirstSeq: number = -1;
  private lastLastSeq: number = -1;
  private lastCount: number = 0;
  private userScrolling: boolean = false;
  private lastStreaming: boolean = false;
  private lastStreamingTextLen: number = 0;
  private lastStreamingReasoningLen: number = 0;
  private alive: boolean = false;
  private currentAnchor: ReadingAnchor | null = null;
  private pendingAnchor: ReadingAnchor | null = null;
  private firstVisibleIndex: number = 0;
  private lastRowKeys: string[] = [];
  private viewportHeight: number = 0;
  private suppressAnchorSave: boolean = false;
  private restoreTimer: number = -1;
  private settleTimer: number = -1;
  private pendingDeadlineTimer: number = -1;

  aboutToAppear(): void {
    this.alive = true;
    this.currentAnchor = makeReadingAnchor(this.initialAnchorKey, this.initialAnchorOffset, this.initialAnchorIndex,
      this.initialAnchorBlockIndex, this.initialAnchorBlockFraction);
    this.lastRowKeys = this.rowKeys();
    this.hasNew = false;
    const plan: ReadingAnchorRestorePlan = planReadingAnchorRestore(this.lastRowKeys, this.currentAnchor);
    if (this.currentAnchor !== null && plan.kind !== 'key') {
      // The first HTTP page holds only the newest messages. A saved anchor for
      // an older row may only appear once the follow snapshot widens the
      // window; wait for it (bounded) instead of forcing the bottom at once.
      this.pendingAnchor = this.currentAnchor;
      this.autoFollow = false;
      this.beginSuppress();
      this.armPendingDeadline();
      return;
    }
    if (plan.kind === 'key') {
      this.autoFollow = false;
      this.beginSuppress();
      this.scheduleRestore(plan, 80, this.currentAnchor, null);
      return;
    }
    // No saved anchor: first entry defaults to the bottom with auto-follow on.
    this.autoFollow = true;
    this.beginSuppress();
    this.scheduleBottom(80);
  }

  aboutToDisappear(): void {
    if (this.alive) {
      // auto-follow means "at the bottom": clear any stale anchor so a later
      // reload can never restore a position the reader already left behind.
      this.emitAnchor(this.autoFollow ? null : this.currentAnchor);
    }
    this.alive = false;
    this.clearRestoreTimer();
    this.clearPendingDeadline();
    if (this.settleTimer !== -1) {
      clearTimeout(this.settleTimer);
      this.settleTimer = -1;
    }
  }

  private rowKeys(): string[] {
    const keys: string[] = [];
    // Mirror every direct List child (including the non-message boundary
    // rows) so onScrollVisibleContentChange's start.index maps 1:1 to a key.
    if (this.hasMore) {
      keys.push(ROW_KEY_OLDER_BUTTON);
    }
    if (this.olderError.length > 0) {
      keys.push(ROW_KEY_OLDER_ERROR);
    }
    const rows: ConversationToolGroup[] = this.rows();
    for (let i = 0; i < rows.length; i++) {
      keys.push(rows[i].key);
    }
    if (this.streaming && this.streamingText.trim().length === 0) {
      keys.push(ROW_KEY_STREAMING);
    }
    if (this.footerText.length > 0) {
      keys.push(ROW_KEY_FOOTER);
    }
    keys.push(ROW_KEY_SPACER);
    return keys;
  }

  private clearRestoreTimer(): void {
    if (this.restoreTimer !== -1) {
      clearTimeout(this.restoreTimer);
      this.restoreTimer = -1;
    }
  }

  private clearPendingDeadline(): void {
    if (this.pendingDeadlineTimer !== -1) {
      clearTimeout(this.pendingDeadlineTimer);
      this.pendingDeadlineTimer = -1;
    }
  }

  /** Ignore visible-content callbacks while a programmatic scroll settles. */
  private beginSuppress(): void {
    this.suppressAnchorSave = true;
    if (this.settleTimer !== -1) {
      clearTimeout(this.settleTimer);
    }
    this.settleTimer = setTimeout(() => {
      this.settleTimer = -1;
      if (this.alive) {
        this.suppressAnchorSave = false;
      }
    }, 500);
  }

  private scrollToBottomNow(): void {
    // Choosing the bottom is an explicit auto-follow position: drop any
    // previously pinned anchor first (also covers callers that arrive here
    // while a settle-suppressed scroll-stop would skip refreshAnchorFromViewport).
    this.emitAnchor(null);
    try {
      this.scroller.scrollEdge(Edge.Bottom);
    } catch (error) {
      // The list may not be bound yet (for example the reader left in this frame).
    }
  }

  private scheduleBottom(delayMs: number): void {
    this.clearRestoreTimer();
    this.restoreTimer = setTimeout(() => {
      this.restoreTimer = -1;
      if (!this.alive) {
        return;
      }
      this.scrollToBottomNow();
    }, delayMs);
  }

  /**
   * When `anchor` is supplied the plan is recomputed against the row keys at
   * fire time. That matters because the follow snapshot can insert many rows
   * above the saved key between mount and the restore timer.
   */
  private scheduleRestore(
    plan: ReadingAnchorRestorePlan,
    delayMs: number,
    anchor: ReadingAnchor | null = null,
    prependFrom: string[] | null = null,
  ): void {
    this.clearRestoreTimer();
    this.restoreTimer = setTimeout(() => {
      this.restoreTimer = -1;
      if (!this.alive) {
        return;
      }
      let runtimePlan: ReadingAnchorRestorePlan = plan;
      if (anchor !== null) {
        runtimePlan = prependFrom === null
          ? planReadingAnchorRestore(this.rowKeys(), anchor)
          : planReadingAnchorPrepend(prependFrom, this.rowKeys(), anchor);
      }
      if (anchor !== null && runtimePlan.kind === 'key') {
        // P1-05: for an anchor deep inside a very tall Markdown row the flat
        // vp offset was measured at the old font scale and now names a
        // different block. Re-derive it from the measured block band; fall
        // back to the row-level offset when geometry is unavailable.
        const measured: number | null = this.measuredBlockOffset(runtimePlan.index, anchor);
        if (measured !== null) {
          runtimePlan = {
            kind: 'key', index: runtimePlan.index, offset: measured, autoFollow: runtimePlan.autoFollow,
          };
          if (this.currentAnchor !== null && this.currentAnchor.key === anchor.key) {
            this.emitAnchor(makeReadingAnchor(anchor.key, measured, runtimePlan.index,
              anchor.blockIndex, anchor.blockFraction));
          }
        }
      }
      this.applyRestorePlan(runtimePlan);
    }, delayMs);
  }

  private applyRestorePlan(plan: ReadingAnchorRestorePlan): void {
    if (plan.kind === 'bottom') {
      this.scrollToBottomNow();
      return;
    }
    if (plan.kind !== 'key' && plan.kind !== 'index') {
      return;
    }
    if (plan.index < 0) {
      return;
    }
    try {
      // ScrollToIndexOptions.extraOffset: a positive value scrolls further
      // toward the bottom. A row clipped `offset` vp above the viewport top is
      // therefore restored to exactly that relative position in one call.
      this.scroller.scrollToIndex(plan.index, false, ScrollAlign.START,
        { extraOffset: LengthMetrics.vp(plan.offset) });
    } catch (error) {
      // Out-of-range or unbound scroller: leave the reader where it is.
    }
  }

  private armPendingDeadline(): void {
    this.clearPendingDeadline();
    this.pendingDeadlineTimer = setTimeout(() => {
      this.pendingDeadlineTimer = -1;
      if (!this.alive || this.pendingAnchor === null) {
        return;
      }
      if (this.tryRestorePendingAnchor(this.rowKeys())) {
        return;
      }
      this.fallbackPendingToBottom();
    }, 2500);
  }

  private tryRestorePendingAnchor(nextKeys: string[]): boolean {
    const pending: ReadingAnchor | null = this.pendingAnchor;
    if (pending === null) {
      return false;
    }
    const plan: ReadingAnchorRestorePlan = planReadingAnchorRestore(nextKeys, pending);
    if (plan.kind !== 'key') {
      return false;
    }
    this.clearPendingDeadline();
    this.pendingAnchor = null;
    this.currentAnchor = makeReadingAnchor(pending.key, plan.offset, plan.index,
      pending.blockIndex, pending.blockFraction);
    this.autoFollow = false;
    this.hasNew = false;
    this.beginSuppress();
    this.scheduleRestore(plan, 20, pending, null);
    return true;
  }

  private pendingDataSettled(): boolean {
    if (this.liveState === 'live') {
      return true;
    }
    if (this.liveState === 'off' || this.liveState === 'lost' || this.liveState === 'error') {
      return true;
    }
    return !this.hasMore;
  }

  private fallbackPendingToBottom(): void {
    this.clearPendingDeadline();
    this.pendingAnchor = null;
    this.emitAnchor(null);
    this.autoFollow = true;
    this.hasNew = false;
    this.beginSuppress();
    this.scheduleBottom(20);
  }

  private scrollerAtEnd(): boolean {
    try {
      return this.scroller.isAtEnd();
    } catch (error) {
      return false;
    }
  }

  private readAnchorOffset(index: number): number {
    try {
      const rect: RectResult = this.scroller.getItemRect(index);
      const y: number = rect.y;
      const relative: number = CONVERSATION_CONTENT_START_VP - y;
      if (!Number.isFinite(relative)) {
        return 0;
      }
      return relative;
    } catch (error) {
      return 0;
    }
  }

  private emitAnchor(anchor: ReadingAnchor | null): void {
    if (!this.alive) {
      return;
    }
    if (sameReadingAnchor(this.currentAnchor, anchor)) {
      return;
    }
    this.currentAnchor = anchor;
    this.onAnchorChange(this.sessionId, anchor);
  }

  /**
   * The visible-content event can lag (and a spring edge scroll to the edge
   * need not report it). Ask the bound ListScroller which child is actually at
   * the content-start coordinate before pinning an anchor: otherwise a stale
   * start.index of 0 after reaching the bottom would save the first message as
   * the reader's position, and a foreground reload would restore that top.
   */
  private measuredFirstVisibleIndex(): number {
    try {
      const info: VisibleListContentInfo =
        this.scroller.getVisibleListContentInfo(1, CONVERSATION_CONTENT_START_VP + 1);
      if (info.index >= 0) {
        return info.index;
      }
    } catch (error) {
      // Unbound scroller (or the probe point falls into an item gap): keep
      // the last index reported by onScrollVisibleContentChange.
    }
    return this.firstVisibleIndex;
  }

  private anchorGroupFor(key: string): ConversationToolGroup | null {
    const groups: ConversationToolGroup[] = this.rows();
    for (let i = 0; i < groups.length; i++) {
      if (groups[i].key === key) {
        return groups[i];
      }
    }
    return null;
  }

  /**
   * Screen-vp band of one Markdown block of the anchored row. The id is set
   * on the measuring container MarkdownView puts around each block. Returns
   * null whenever the component is not laid out / the id is unknown.
   */
  private anchorBlockBand(scope: string, blockIndex: number): AnchorBlockBand | null {
    try {
      const info = this.getUIContext().getComponentUtils()
        .getRectangleById(markdownBlockElementId(scope, blockIndex));
      const top: number = this.getUIContext().px2vp(info.screenOffset.y);
      const height: number = this.getUIContext().px2vp(info.size.height);
      if (!Number.isFinite(top) || !Number.isFinite(height) || height <= 0) {
        return null;
      }
      return { top: top, height: height };
    } catch (error) {
      return null;
    }
  }

  private listTopScreenVp(): number | null {
    try {
      const info = this.getUIContext().getComponentUtils().getRectangleById(CONVERSATION_LIST_ID);
      const top: number = this.getUIContext().px2vp(info.screenOffset.y);
      return Number.isFinite(top) ? top : null;
    } catch (error) {
      return null;
    }
  }

  /**
   * P1-05 deep anchor capture. A single assistant message can be far taller
   * than the viewport (the T5 message has a long code block and a 30-row
   * Markdown table). Its row-level offset is a vp distance into that row; a
   * font-scale reflow changes that distance, so also remember which Markdown
   * block the viewport top is in and how far into it (0..1).
   * Only rows large enough to make the flat offset ambiguous are measured.
   */
  private captureBlockPosition(key: string, rowIndex: number): number[] | null {
    try {
      const row: RectResult = this.scroller.getItemRect(rowIndex);
      if (this.viewportHeight > 0 && row.height < this.viewportHeight * 0.6) {
        return null;
      }
    } catch (error) {
      return null;
    }
    const group: ConversationToolGroup | null = this.anchorGroupFor(key);
    if (group === null || group.count !== 1 || group.items[0].kind !== 'assistant'
      || group.items[0].streaming) {
      return null;
    }
    const blocks: MdBlock[] = parseFor(group.items[0]);
    if (blocks.length < 2) {
      return null;
    }
    const listTop: number | null = this.listTopScreenVp();
    if (listTop === null) {
      return null;
    }
    let chosen: number = -1;
    let chosenBand: AnchorBlockBand | null = null;
    for (let i = 0; i < blocks.length; i++) {
      const candidate: AnchorBlockBand | null = this.anchorBlockBand(key, i);
      if (candidate === null) {
        return null;
      }
      if (candidate.top <= listTop + 0.5) {
        chosen = i;
        chosenBand = candidate;
      } else {
        break;
      }
    }
    if (chosen < 0 || chosenBand === null) {
      return null;
    }
    let fraction: number = (listTop - chosenBand.top) / chosenBand.height;
    if (fraction < 0) {
      fraction = 0;
    }
    if (fraction > 1) {
      fraction = 1;
    }
    return [chosen, Math.round(fraction * 10000) / 10000];
  }

  /**
   * Re-derive the anchor offset from the current (possibly reflowed) block
   * geometry: same block, same fraction inside it, plus the List content
   * start baseline used by applyRestorePlan()'s extraOffset.
   */
  private measuredBlockOffset(rowIndex: number, anchor: ReadingAnchor): number | null {
    if (anchor.blockIndex < 0 || anchor.key.length === 0) {
      return null;
    }
    const keys: string[] = this.rowKeys();
    if (rowIndex < 0 || rowIndex >= keys.length || keys[rowIndex] !== anchor.key) {
      return null;
    }
    const band: AnchorBlockBand | null = this.anchorBlockBand(anchor.key, anchor.blockIndex);
    const listTop: number | null = this.listTopScreenVp();
    if (band === null || listTop === null) {
      return null;
    }
    try {
      const row: RectResult = this.scroller.getItemRect(rowIndex);
      const blockTopInRow: number = band.top - listTop - row.y;
      if (blockTopInRow < -1 || blockTopInRow > row.height + 1) {
        return null;
      }
      return planReadingBlockOffset(anchor, blockTopInRow, band.height, CONVERSATION_CONTENT_START_VP);
    } catch (error) {
      return null;
    }
  }

  private refreshAnchorFromViewport(): void {
    if (!this.alive) {
      return;
    }
    if (this.autoFollow) {
      this.emitAnchor(null);
      return;
    }
    const keys: string[] = this.rowKeys();
    const first: number = this.measuredFirstVisibleIndex();
    this.firstVisibleIndex = first;
    if (first < 0 || first >= keys.length) {
      return;
    }
    // Boundary rows (load-older button / footer / spinner / spacer) are not
    // reading anchors. Use the first visible *message* row instead; if only
    // boundary rows are visible keep the exact list position.
    let index: number = first;
    if (keys[first].startsWith(READING_ROW_PREFIX)) {
      index = -1;
      for (let i = first + 1; i < keys.length; i++) {
        if (!keys[i].startsWith(READING_ROW_PREFIX)) {
          index = i;
          break;
        }
      }
      if (index < 0) {
        index = first;
      }
    }
    const offset: number = this.readAnchorOffset(index);
    let blockIndex: number = -1;
    let blockFraction: number = 0;
    const blockPosition: number[] | null = this.captureBlockPosition(keys[index], index);
    if (blockPosition !== null) {
      blockIndex = blockPosition[0];
      blockFraction = blockPosition[1];
    }
    const anchor: ReadingAnchor | null =
      makeReadingAnchor(keys[index], offset, index, blockIndex, blockFraction);
    if (anchor === null) {
      return;
    }
    this.emitAnchor(anchor);
  }

  /** Re-apply the saved position after a viewport or font-scale change. */
  private reapplyReadingPosition(): void {
    if (!this.alive || this.pendingAnchor !== null) {
      return;
    }
    this.beginSuppress();
    if (this.autoFollow) {
      this.scheduleBottom(40);
      return;
    }
    const plan: ReadingAnchorRestorePlan = planReadingAnchorRestore(this.rowKeys(), this.currentAnchor);
    if (plan.kind === 'key') {
      this.scheduleRestore(plan, 40, this.currentAnchor, null);
    }
  }

  private onFontScaleChange(propName: string): void {
    this.reapplyReadingPosition();
  }

  private onSessionChanged(propName: string): void {
    if (this.expandedProcessKeys.length > 0) {
      this.expandedProcessKeys = [];
    }
  }

  /**
   * A change card loading→ready (or error→loading/ready) can change the list
   * height without changing entries/streaming state. Keep the reader nailed
   * to the bottom when auto-following; otherwise surface the existing
   * "有新内容" pill so the new card is discoverable.
   */
  private onChangeCardsChanged(propName: string): void {
    if (!this.alive) {
      return;
    }
    if (this.autoFollow) {
      this.scheduleBottom(40);
    } else {
      this.hasNew = true;
    }
  }

  private model(): ConversationModel {
    return buildConversation(this.entries, {
      streamingText: this.streamingText,
      streamingReasoning: this.streamingReasoning,
      streaming: this.streaming,
      turnRunning: this.turnRunning,
    });
  }

  /** Top-level rows: one collapsed turn-process fold per reasoning/tool run. */
  private rows(): ConversationToolGroup[] {
    return foldConversationProcesses(mergeChangeCardsIntoItems(this.model().items, this.changeCards));
  }

  private changesCardOf(group: ConversationToolGroup): WorkspaceChangeCard | null {
    if (group.items.length !== 1 || group.items[0].kind !== 'changes') {
      return null;
    }
    const card: WorkspaceChangeCard | null | undefined = group.items[0].changes;
    return card === undefined || card === null ? null : card;
  }

  private processExpanded(key: string): boolean {
    return this.expandedProcessKeys.includes(key);
  }

  private toggleProcessExpanded(key: string): void {
    const at: number = this.expandedProcessKeys.indexOf(key);
    if (at >= 0) {
      this.expandedProcessKeys = this.expandedProcessKeys.filter((item: string) => item !== key);
    } else {
      this.expandedProcessKeys = this.expandedProcessKeys.concat([key]);
    }
  }

  private rowRenderKey(group: ConversationToolGroup): string {
    if (!isProcessRowGroup(group)) {
      return group.key;
    }
    let key: string = group.key + '|' + String(group.count);
    for (let index = 0; index < group.items.length; index++) {
      const item: ConversationItem = group.items[index];
      const state: string = item.tool === null ? '' : item.tool.state;
      key += '|' + item.kind + ':' + state + ':' + String(item.streaming) + ':' + String(item.text.length);
    }
    return key;
  }

  private onTick(propName: string): void {
    const hasPrev: boolean = this.lastCount > 0;
    const first: number = this.entries.length > 0 ? this.entries[0].seq : -1;
    const last: number = this.entries.length > 0 ? this.entries[this.entries.length - 1].seq : -1;
    const olderPrepended: boolean = hasPrev && this.entries.length > this.lastCount && first >= 0 && first < this.lastFirstSeq;
    // Only a real visible change may move the reader or raise the new-content
    // pill. Hidden-only older pages / live control events keep the same visible
    // rows, so a count/last-seq delta alone would raise a false "有新内容".
    const visibleChanged: boolean = !hasPrev || this.entries.length !== this.lastCount
      || (this.entries.length > 0 && (first !== this.lastFirstSeq || last !== this.lastLastSeq));
    const streamChanged: boolean = this.streaming !== this.lastStreaming
      || this.streamingText.length !== this.lastStreamingTextLen
      || this.streamingReasoning.length !== this.lastStreamingReasoningLen;
    const previousKeys: string[] = this.lastRowKeys;
    this.lastFirstSeq = first;
    this.lastLastSeq = last;
    this.lastCount = this.entries.length;
    this.lastStreaming = this.streaming;
    this.lastStreamingTextLen = this.streamingText.length;
    this.lastStreamingReasoningLen = this.streamingReasoning.length;
    const nextKeys: string[] = this.rowKeys();
    this.lastRowKeys = nextKeys;
    if (!hasPrev) {
      // Adopt the first baseline only: a pending anchor may now be present in
      // the widened follow window, and the first tick must not raise "有新内容".
      if (this.pendingAnchor !== null) {
        if (!this.tryRestorePendingAnchor(nextKeys) && this.pendingDataSettled()) {
          this.fallbackPendingToBottom();
        }
        return;
      }
      if (this.autoFollow) {
        this.scheduleBottom(40);
        return;
      }
      if (this.currentAnchor !== null) {
        // The follow snapshot may have widened the window above the saved row
        // (or inserted the anchor between mount and the timer). Re-align it.
        const baselinePlan: ReadingAnchorRestorePlan =
          planReadingAnchorRestore(nextKeys, this.currentAnchor);
        if (baselinePlan.kind === 'key') {
          this.beginSuppress();
          this.scheduleRestore(baselinePlan, 20, this.currentAnchor, null);
        }
      }
      return;
    }
    if (this.pendingAnchor !== null) {
      if (!this.tryRestorePendingAnchor(nextKeys) && this.pendingDataSettled()) {
        this.fallbackPendingToBottom();
      }
      return;
    }
    if (olderPrepended) {
      if (!this.autoFollow && this.currentAnchor !== null) {
        // Loading older history must not yank the reader to the bottom or raise
        // the new-content pill: re-align the old first-visible row against the
        // inserted rows after the list has adopted the new data.
        const plan: ReadingAnchorRestorePlan =
          planReadingAnchorPrepend(previousKeys, nextKeys, this.currentAnchor);
        if (plan.kind === 'key' || plan.kind === 'index') {
          this.beginSuppress();
          this.scheduleRestore(plan, 30, this.currentAnchor, previousKeys);
        }
        return;
      }
      // No pinned reading position: a wider live snapshot may extend upward.
      // Keep following while at the bottom; otherwise leave the viewport alone.
      if (this.autoFollow) {
        this.scheduleBottom(40);
      }
      return;
    }
    if (!visibleChanged && !streamChanged) {
      return;
    }
    if (this.autoFollow) {
      this.scheduleBottom(50);
    } else {
      this.hasNew = true;
    }
  }

  /**
   * P1-05 foreground anchor fix. loadHistory() replaces the whole history
   * window while this view may still be the same mounted instance (the
   * loading state can be coalesced with the loaded state, and the widened
   * follow snapshot can return the list to the same count/seq range as
   * before). The List content then collapses and re-grows at the top, while
   * updateTick sees no visible change and never re-aligns. Re-apply the
   * reading intent the reader had before the reload:
   * - auto-follow / no pinned anchor: stay at the bottom;
   * - anchor present in the reloaded keys: restore key + relative vp offset;
   * - anchor not yet in the (newest-only first) window: the existing bounded
   *   pendingAnchor path waits for the widened follow snapshot. Never guess.
   */
  private onHistoryReload(propName: string): void {
    if (!this.alive) {
      return;
    }
    this.clearRestoreTimer();
    this.clearPendingDeadline();
    this.pendingAnchor = null;
    this.hasNew = false;
    const keys: string[] = this.rowKeys();
    // Adopt the reloaded page as the new baseline: the later, wider follow
    // snapshot is then an older-page prepend that re-aligns the pinned anchor
    // (or keeps following at the bottom) instead of an invisible no-op tick.
    this.lastRowKeys = keys;
    this.lastCount = this.entries.length;
    this.lastFirstSeq = this.entries.length > 0 ? this.entries[0].seq : -1;
    this.lastLastSeq = this.entries.length > 0 ? this.entries[this.entries.length - 1].seq : -1;
    this.lastStreaming = this.streaming;
    this.lastStreamingTextLen = this.streamingText.length;
    this.lastStreamingReasoningLen = this.streamingReasoning.length;
    const plan: ReadingResumePlan = planReadingResume(keys, this.currentAnchor, this.autoFollow);
    if (plan.kind === 'bottom') {
      this.emitAnchor(null);
      this.autoFollow = true;
      this.beginSuppress();
      this.scheduleBottom(40);
      return;
    }
    if (plan.kind === 'key') {
      this.autoFollow = false;
      this.beginSuppress();
      const restorePlan: ReadingAnchorRestorePlan = {
        kind: 'key', index: plan.index, offset: plan.offset, autoFollow: false,
      };
      this.scheduleRestore(restorePlan, 20, this.currentAnchor, null);
      return;
    }
    this.autoFollow = false;
    this.pendingAnchor = this.currentAnchor;
    this.beginSuppress();
    this.armPendingDeadline();
  }

  private jumpToBottom(): void {
    this.clearPendingDeadline();
    this.pendingAnchor = null;
    this.emitAnchor(null);
    this.autoFollow = true;
    this.hasNew = false;
    this.clearRestoreTimer();
    this.scrollToBottomNow();
  }

  private liveLabel(): string {
    if (this.liveState === 'live') {
      return '实时连接';
    }
    if (this.liveState === 'connecting') {
      return '正在连接实时流…';
    }
    if (this.liveState === 'lost') {
      return '实时连接已断开';
    }
    if (this.liveState === 'error') {
      return '实时连接异常';
    }
    return '';
  }

  private liveColor(): ResourceColor {
    if (this.liveState === 'live') {
      return $r('app.color.brand_text');
    }
    if (this.liveState === 'error' || this.liveState === 'lost') {
      return $r('app.color.warning');
    }
    return $r('app.color.text_tertiary');
  }

  @Builder
  LiveBar() {
    Row({ space: 6 }) {
      if (this.liveState === 'live') {
        Circle()
          .width(6)
          .height(6)
          .fill($r('app.color.brand'))
      }
      Text(this.liveLabel())
        .fontSize(11)
        .fontColor(this.liveColor())
      if (this.streaming) {
        Text('· DSH 正在生成')
          .fontSize(11)
          .fontColor($r('app.color.brand_text'))
      }
      Blank()
      if (this.liveState === 'lost' || this.liveState === 'error') {
        Text('重连')
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.brand_text'))
          .padding({ left: 8, right: 8, top: 6, bottom: 6 })
          .onClick(() => {
            this.onReconnect();
          })
      }
    }
    .width('100%')
    .padding({ left: 2, right: 2, top: 2, bottom: 2 })
    .alignItems(VerticalAlign.Center)
  }

  build() {
    Column() {
      if (this.liveState !== 'off' && this.liveState !== 'live') {
        this.LiveBar()
      }
      Stack({ alignContent: Alignment.BottomEnd }) {
        // P1-05: List rows keep the ConversationToolGroup keys stable, expose
        // the first visible row through onScrollVisibleContentChange and let
        // Scroller.getItemRect()/scrollToIndex(extraOffset) save and restore
        // the exact first-visible key + relative offset. Auto-follow, the
        // new-content pill and tool expansion keep their P2 behaviour.
        List({ scroller: this.scroller, space: 14 }) {
          if (this.hasMore) {
            ListItem() {
              Button({ type: ButtonType.Capsule, stateEffect: true }) {
                Text(this.olderLoading ? '正在加载更早消息…' : '加载更早消息')
                  .fontSize(13)
                  .fontWeight(FontWeight.Medium)
                  .fontColor($r('app.color.text_primary'))
              }
              .width('100%')
              .constraintSize({ minHeight: 44 })
              .padding({ left: 12, right: 12, top: 8, bottom: 8 })
              .backgroundColor($r('app.color.input_bg'))
              .border({ width: 1, color: $r('app.color.border') })
              .enabled(!this.olderLoading)
              .onClick(() => {
                this.onLoadOlder();
              })
            }
            .width('100%')
          }
          if (this.olderError.length > 0) {
            ListItem() {
              Text(this.olderError)
                .fontSize(12)
                .fontColor($r('app.color.error'))
                .lineHeight(18)
                .width('100%')
            }
            .width('100%')
          }

          ForEach(this.rows(), (group: ConversationToolGroup) => {
            ListItem() {
              if (isProcessRowGroup(group)) {
                ProcessFoldRow({
                  group: group,
                  expanded: this.processExpanded(group.key),
                  onToggle: (key: string) => {
                    this.toggleProcessExpanded(key);
                  },
                })
              } else if (group.count > 1) {
                ToolGroupRow({ group: group })
              } else if (this.changesCardOf(group) !== null) {
                ConversationChangesCard({
                  card: this.changesCardOf(group) as WorkspaceChangeCard,
                  onOpenFile: (seq: number, fileIndex: number) => {
                    this.onOpenChangeFile(seq, fileIndex);
                  },
                  onRetry: (seq: number) => {
                    this.onRetryChange(seq);
                  },
                })
              } else {
                ConversationRow({ item: group.items[0] })
              }
            }
            .width('100%')
          }, (group: ConversationToolGroup) => this.rowRenderKey(group))

          if (this.streaming && this.streamingText.trim().length === 0) {
            ListItem() {
              Row() {
                LoadingProgress()
                  .width(16)
                  .height(16)
                  .color($r('app.color.brand'))
              }
              .width('100%')
              .padding({ left: 4, top: 4, bottom: 4 })
              .alignItems(VerticalAlign.Center)
              .accessibilityText('DSH 正在生成')
            }
            .width('100%')
          }

          if (this.footerText.length > 0) {
            ListItem() {
              Text(this.footerText)
                .fontSize(11)
                .fontColor($r('app.color.text_tertiary'))
                .lineHeight(17)
                .width('100%')
            }
            .width('100%')
          }
          ListItem() {
            Row().height(16)
          }
          .width('100%')
        }
        .width('100%')
        .height('100%')
        .id(CONVERSATION_LIST_ID)
        .contentStartOffset(CONVERSATION_CONTENT_START_VP)
        .contentEndOffset(CONVERSATION_CONTENT_END_VP)
        .scrollBar(BarState.Off)
        .edgeEffect(EdgeEffect.Spring)
        .maintainVisibleContentPosition(true)
        .onScrollVisibleContentChange((start: VisibleListContentInfo, end: VisibleListContentInfo) => {
          if (start.index >= 0) {
            this.firstVisibleIndex = start.index;
          }
          if (!this.suppressAnchorSave) {
            this.refreshAnchorFromViewport();
          }
        })
        .onWillScroll((scrollOffset: number, scrollState: ScrollState, scrollSource: ScrollSource) => {
          // Programmatic scrollEdge() calls must never cancel follow mode: a
          // transiently-not-at-end frame while streaming used to flip
          // autoFollow off and show a spurious "新内容" button.
          if (scrollSource !== ScrollSource.SCROLLER && scrollSource !== ScrollSource.SCROLLER_ANIMATION) {
            this.userScrolling = true;
            // A real user gesture wins over a settle window: capture its anchor.
            this.suppressAnchorSave = false;
          }
        })
        .onDidScroll((scrollOffset: number, scrollState: ScrollState) => {
          if (this.userScrolling) {
            if (this.scrollerAtEnd()) {
              this.autoFollow = true;
              this.hasNew = false;
              this.emitAnchor(null);
            } else {
              this.autoFollow = false;
            }
          }
        })
        .onScrollStop(() => {
          this.userScrolling = false;
          if (this.scrollerAtEnd()) {
            this.autoFollow = true;
            this.hasNew = false;
            // Reaching the bottom is an auto-follow position. Clear the anchor
            // even inside a beginSuppress() settle window: skipping this used
            // to leave a pinned anchor alive while autoFollow was true, so a
            // later foreground reload restored the old (possibly top) row.
            this.emitAnchor(null);
          }
          if (!this.suppressAnchorSave) {
            this.refreshAnchorFromViewport();
          }
        })
        .onAreaChange((oldValue: Area, newValue: Area) => {
          const oldWidth: number = Number(oldValue.width);
          const oldHeight: number = Number(oldValue.height);
          const nextWidth: number = Number(newValue.width);
          const nextHeight: number = Number(newValue.height);
          if (nextHeight > 0) {
            this.viewportHeight = nextHeight;
          }
          if (oldWidth <= 0 || oldHeight <= 0 || nextWidth <= 0 || nextHeight <= 0) {
            return;
          }
          if (Math.abs(oldWidth - nextWidth) < 0.5 && Math.abs(oldHeight - nextHeight) < 0.5) {
            return;
          }
          this.reapplyReadingPosition();
        })

      if (this.hasNew) {
        Button({ type: ButtonType.Capsule, stateEffect: true }) {
          Text('有新内容 · 回到底部')
            .fontSize(12)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.on_brand'))
        }
        .constraintSize({ minHeight: 40 })
        .padding({ left: 14, right: 14, top: 8, bottom: 8 })
        .backgroundColor($r('app.color.brand'))
        .margin({ right: 10, bottom: 10 })
        .onClick(() => {
          this.jumpToBottom();
        })
      }
      }
      .width('100%')
      .layoutWeight(1)
      .alignContent(Alignment.BottomEnd)
    }
    .width('100%')
    .layoutWeight(1)
    .alignItems(HorizontalAlign.Start)
  }
}

@Component
struct ConversationRow {
  @Prop item: ConversationItem = EMPTY_ITEM;
  @State expanded: boolean = false;

  private showToast(message: string): void {
    this.getUIContext().getPromptAction().showToast({ message, duration: 1800 });
  }

  private copyText(text: string, label: string): void {
    try {
      const data = pasteboard.createData(pasteboard.MIMETYPE_TEXT_PLAIN, text);
      pasteboard.getSystemPasteboard().setData(data).then(() => {
        this.showToast(label);
      }).catch(() => {
        this.showToast('复制失败');
      });
    } catch (error) {
      this.showToast('复制失败');
    }
  }

  @Builder
  CopyAction(label: string, text: string) {
    Text(label)
      .fontSize(11)
      .fontColor($r('app.color.text_tertiary'))
      .padding({ left: 4, right: 4, top: 4, bottom: 4 })
      .onClick(() => {
        this.copyText(text, '已复制');
      })
  }

  private reasoningPreview(): string {
    return processTextPreview(this.item.text, 180);
  }

  private toolPreview(): string {
    const tool: ConversationTool | null = this.item.tool;
    if (tool === null) {
      return '';
    }
    const resultPreview: string = toolResultPreview(tool, 72);
    if (resultPreview.length > 0) {
      return resultPreview;
    }
    const argsPreview: string = processTextPreview(tool.args, 72);
    return argsPreview.length > 0 ? '参数：' + argsPreview : '';
  }

  build() {
    if (this.item.kind === 'user') {
      Column({ space: 2 }) {
        Row() {
          Text(this.item.text)
            .fontSize(16)
            .lineHeight(25)
            .fontColor($r('app.color.text_primary'))
            .textAlign(TextAlign.Start)
            .constraintSize({ maxWidth: '86%' })
            .padding({ left: 14, right: 14, top: 10, bottom: 10 })
            .backgroundColor($r('app.color.brand_tint'))
            .borderRadius(20)
        }
        .width('100%')
        .justifyContent(FlexAlign.End)
        Row() {
          this.CopyAction('复制', this.item.text)
        }
        .width('100%')
        .justifyContent(FlexAlign.End)
      }
      .width('100%')
      .alignItems(HorizontalAlign.End)
    } else if (this.item.kind === 'assistant') {
      Column({ space: 4 }) {
        Row({ space: 6 }) {
          Text('DSH')
            .fontSize(12)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.brand_text'))
          if (this.item.streaming) {
            Text('实时流 · 生成中')
              .fontSize(10)
              .fontColor($r('app.color.brand_text'))
              .padding({ left: 6, right: 6, top: 2, bottom: 2 })
              .backgroundColor($r('app.color.brand_tint'))
              .borderRadius(10)
          }
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)

        MarkdownView({
          blocks: parseFor(this.item),
          streaming: this.item.streaming,
          blockScope: this.item.key,
        })

        if (!this.item.streaming) {
          Row({ space: 8 }) {
        this.CopyAction('复制', this.item.text)
          }
          .width('100%')
        }
      }
      .width('100%')
      .alignItems(HorizontalAlign.Start)
    } else if (this.item.kind === 'reasoning') {
      Column() {
        Row({ space: 4 }) {
          Text(this.expanded ? '▾' : '▸')
            .fontSize(12)
            .fontColor($r('app.color.text_tertiary'))
          Text('思考')
            .fontSize(12)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.item.streaming ? $r('app.color.brand_text') : $r('app.color.text_secondary'))
          if (this.reasoningPreview().length > 0) {
            Text('·')
              .fontSize(12)
              .fontColor($r('app.color.text_tertiary'))
            Text(this.reasoningPreview())
              .fontSize(12)
              .lineHeight(18)
              .fontColor($r('app.color.text_secondary'))
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
              .layoutWeight(1)
          } else {
            Blank()
          }
          if (this.item.streaming) {
            Text('生成中')
              .fontSize(10)
              .fontColor($r('app.color.brand_text'))
              .padding({ left: 5, right: 5, top: 1, bottom: 1 })
              .backgroundColor($r('app.color.brand_tint'))
              .borderRadius(10)
          } else {
            Text(String(this.item.text.length) + ' 字')
              .fontSize(10)
              .fontColor($r('app.color.text_tertiary'))
          }
        }
        .width('100%')
        .padding({ left: 8, right: 8, top: 6, bottom: 6 })
        .alignItems(VerticalAlign.Center)
        .onClick(() => {
          this.expanded = !this.expanded;
        })
        .accessibilityText('思考，' + (this.item.streaming ? '正在生成' : String(this.item.text.length) + ' 字')
          + '，' + (this.expanded ? '已展开，点按收起' : '已折叠，点按展开')
          + (this.reasoningPreview().length > 0 ? '，' + this.reasoningPreview() : ''))
        if (this.expanded) {
          Text(clipForDisplay(this.item.text, 12000))
            .fontSize(13)
            .lineHeight(21)
            .fontColor($r('app.color.text_secondary'))
            .width('100%')
            .padding({ left: 24, right: 8, bottom: 8 })
        }
      }
      .width('100%')
      .borderWidth({ bottom: 1 })
      .borderColor($r('app.color.glass_hairline'))
      .alignItems(HorizontalAlign.Start)
    } else if (this.item.kind === 'tool') {
      Column() {
        Row({ space: 4 }) {
          Text(this.expanded ? '▾' : '▸')
            .fontSize(12)
            .fontColor($r('app.color.text_tertiary'))
          Text('工具 · ' + this.item.title)
            .fontSize(12)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_primary'))
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .constraintSize({ maxWidth: '45%' })
          if (this.toolPreview().length > 0) {
            Text(this.toolPreview())
              .fontSize(11)
              .fontColor(this.item.tool !== null && this.item.tool.resultIsError
                ? $r('app.color.error') : $r('app.color.text_tertiary'))
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
              .layoutWeight(1)
          } else {
            Blank()
          }
          if (this.item.tool !== null) {
            Text(toolStateLabel(this.item.tool.state))
              .fontSize(10)
              .fontColor(this.item.tool.state === 'error'
                ? $r('app.color.error')
                : this.item.tool.state === 'success' ? $r('app.color.brand_text') : $r('app.color.text_secondary'))
              .padding({ left: 4, right: 4, top: 1, bottom: 1 })
              .backgroundColor(this.item.tool.state === 'error'
                ? $r('app.color.error_bg')
                : this.item.tool.state === 'success' ? $r('app.color.brand_tint') : $r('app.color.input_bg'))
              .borderRadius(10)
          }
        }
        .width('100%')
        .padding({ left: 8, right: 8, top: 6, bottom: 6 })
        .alignItems(VerticalAlign.Center)
        .onClick(() => {
          this.expanded = !this.expanded;
        })
        .accessibilityText('工具，' + this.item.title
          + (this.item.tool !== null ? '，' + toolStateLabel(this.item.tool.state) : '')
          + '，' + (this.expanded ? '已展开，点按收起' : '已折叠，点按展开')
          + (this.toolPreview().length > 0 ? '，' + this.toolPreview() : ''))
        if (this.expanded) {
          Column({ space: 6 }) {
            if (this.item.tool !== null && this.item.tool.callId.length > 0) {
              Text('调用 ID')
                .fontSize(10)
                .fontColor($r('app.color.text_tertiary'))
              Text(this.item.tool.callId)
                .fontSize(11)
                .fontFamily('monospace')
                .fontColor($r('app.color.text_secondary'))
                .width('100%')
            }
            if (this.item.tool !== null && this.item.tool.args.length > 0) {
              Row() {
                Text('参数')
                  .fontSize(10)
                  .fontColor($r('app.color.text_tertiary'))
                Blank()
                this.CopyAction('复制参数', this.item.tool.args)
              }
              .width('100%')
              .alignItems(VerticalAlign.Center)
              Text(clipForDisplay(this.item.tool.args, 8000))
                .fontSize(12)
                .lineHeight(19)
                .fontFamily('monospace')
                .fontColor($r('app.color.text_secondary'))
                .width('100%')
            }
            if (this.item.tool !== null && this.item.tool.hasResult) {
              Row() {
                Text(this.item.tool.resultIsError ? '错误结果' : '结果')
                  .fontSize(10)
                  .fontColor(this.item.tool.resultIsError ? $r('app.color.error') : $r('app.color.text_tertiary'))
                Blank()
                this.CopyAction('复制结果', this.item.tool.result)
              }
              .width('100%')
              .alignItems(VerticalAlign.Center)
              Text(clipForDisplay(this.item.tool.result, 12000))
                .fontSize(12)
                .lineHeight(19)
                .fontFamily('monospace')
                .fontColor($r('app.color.text_secondary'))
                .width('100%')
            }
          }
          .width('100%')
          .padding({ left: 24, right: 8, bottom: 8 })
          .alignItems(HorizontalAlign.Start)
        }
      }
      .width('100%')
      .borderWidth({ bottom: 1 })
      .borderColor($r('app.color.glass_hairline'))
      .alignItems(HorizontalAlign.Start)
    } else if (this.item.kind === 'error') {
      Column({ space: 4 }) {
        Row({ space: 6 }) {
          Text('●')
            .fontSize(10)
            .fontColor($r('app.color.error'))
          Text(this.item.title.length > 0 ? this.item.title : '本轮失败')
            .fontSize(13)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.error'))
            .layoutWeight(1)
          if (this.item.detail.length > 0) {
            Text(this.item.detail)
              .fontSize(10)
              .fontFamily('monospace')
              .fontColor($r('app.color.text_tertiary'))
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
          }
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)
        Text(this.item.text)
          .fontSize(13)
          .lineHeight(21)
          .fontColor($r('app.color.text_primary'))
          .width('100%')
      }
      .width('100%')
      .padding(12)
      .backgroundColor($r('app.color.error_bg'))
      .borderRadius(14)
      .border({ width: 1, color: $r('app.color.error_border') })
      .alignItems(HorizontalAlign.Start)
    } else {
      Column({ space: 3 }) {
        Text(this.item.title.length > 0 ? this.item.title : '提示')
          .fontSize(11)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_secondary'))
        Text(this.item.text)
          .fontSize(13)
          .lineHeight(21)
          .fontColor($r('app.color.text_secondary'))
          .width('100%')
      }
      .width('100%')
      .padding({ left: 10, right: 10, top: 8, bottom: 8 })
      .backgroundColor($r('app.color.input_bg'))
      .borderRadius(10)
      .alignItems(HorizontalAlign.Start)
    }
  }
}

/**
 * DSH Web-style turn process fold. One header hides every consecutive
 * reasoning/tool step of a turn (default collapsed); expanding reveals the
 * existing per-tool-group / per-row cards in their original order.
 */
@Component
struct ProcessFoldRow {
  @Prop group: ConversationToolGroup = EMPTY_GROUP;
  @Prop expanded: boolean = false;
  onToggle: (key: string) => void = (key: string) => {};

  private generating(): boolean {
    for (let index = 0; index < this.group.items.length; index++) {
      if (this.group.items[index].streaming) {
        return true;
      }
    }
    return false;
  }

  private runningCount(): number {
    let count: number = 0;
    for (let index = 0; index < this.group.items.length; index++) {
      const tool = this.group.items[index].tool;
      if (tool !== null && tool.state === 'running') {
        count += 1;
      }
    }
    return count;
  }

  private failureCount(): number {
    let count: number = 0;
    for (let index = 0; index < this.group.items.length; index++) {
      const tool = this.group.items[index].tool;
      if (tool !== null && tool.state === 'error') {
        count += 1;
      }
    }
    return count;
  }

  private headerLabel(): string {
    return this.generating() ? '正在处理' : '处理过程';
  }

  private innerGroups(): ConversationToolGroup[] {
    return groupConversationItems(this.group.items);
  }

  private accessibilityLabel(): string {
    return '处理过程，' + String(this.group.count) + ' 步，'
      + (this.expanded ? '已展开，点按收起' : '已折叠，点按展开查看思考与工具');
  }

  build() {
    Column() {
      Row({ space: 6 }) {
        Text(this.expanded ? '▾' : '▸')
          .fontSize(12)
          .fontColor($r('app.color.text_tertiary'))
        Text(this.headerLabel())
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.generating() ? $r('app.color.brand_text') : $r('app.color.text_secondary'))
        Text('· ' + String(this.group.count) + ' 步')
          .fontSize(11)
          .fontColor($r('app.color.text_tertiary'))
        if (this.generating()) {
          Text('生成中')
            .fontSize(10)
            .fontColor($r('app.color.brand_text'))
            .padding({ left: 6, right: 6, top: 2, bottom: 2 })
            .backgroundColor($r('app.color.brand_tint'))
            .borderRadius(10)
        } else if (this.runningCount() > 0) {
          Text('运行中 ' + String(this.runningCount()))
            .fontSize(10)
            .fontColor($r('app.color.warning'))
            .padding({ left: 6, right: 6, top: 2, bottom: 2 })
            .backgroundColor($r('app.color.warning_bg'))
            .borderRadius(10)
        } else if (this.failureCount() > 0) {
          Text('失败 ' + String(this.failureCount()))
            .fontSize(10)
            .fontColor($r('app.color.error'))
            .padding({ left: 6, right: 6, top: 2, bottom: 2 })
            .backgroundColor($r('app.color.error_bg'))
            .borderRadius(10)
        }
        Blank()
        Text(this.expanded ? '收起' : '展开')
          .fontSize(11)
          .fontColor($r('app.color.brand_text'))
      }
      .id('process-fold-toggle-' + this.group.key)
      .width('100%')
      .padding({ left: 10, right: 10, top: 8, bottom: 8 })
      .alignItems(VerticalAlign.Center)
      .accessibilityText(this.accessibilityLabel())
      .onClick(() => {
        this.onToggle(this.group.key);
      })

      if (this.expanded) {
        Column({ space: 0 }) {
          ForEach(this.innerGroups(), (sub: ConversationToolGroup) => {
            if (sub.count > 1) {
              ToolGroupRow({ group: sub })
            } else {
              ConversationRow({ item: sub.items[0] })
            }
          }, (sub: ConversationToolGroup) => sub.key)
        }
        .width('100%')
        .padding({ left: 8, right: 8, top: 0, bottom: 4 })
        .alignItems(HorizontalAlign.Start)
      }
    }
    .width('100%')
    .backgroundColor($r('app.color.input_bg'))
    .borderRadius(10)
    .alignItems(HorizontalAlign.Start)
  }
}

/**
 * P2-05b: one expandable summary for consecutive same-name tool cards.
 * Collapsed by default; expanding reveals the original ConversationRow cards
 * (their own args/result expand and state/callId display stay unchanged).
 */
@Component
struct ToolGroupRow {
  @Prop group: ConversationToolGroup = EMPTY_GROUP;
  @State expanded: boolean = false;

  build() {
    Column({ space: 0 }) {
      Row({ space: 4 }) {
        Text(this.expanded ? '▾' : '▸')
          .fontSize(12)
          .fontColor($r('app.color.text_tertiary'))
        Text('工具 · ' + this.group.name + ' ×' + this.group.count)
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_primary'))
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .layoutWeight(1)
        Text(this.group.summary)
          .fontSize(10)
          .fontColor($r('app.color.text_secondary'))
          .padding({ left: 5, right: 5, top: 1, bottom: 1 })
          .backgroundColor($r('app.color.brand_tint'))
          .borderRadius(10)
      }
      .width('100%')
      .padding({ left: 8, right: 8, top: 6, bottom: 6 })
      .alignItems(VerticalAlign.Center)
      .accessibilityText('工具 ' + this.group.name + ' ×' + String(this.group.count) + '，'
        + this.group.summary + (this.expanded ? '，已展开，点按收起' : '，已折叠，点按展开'))
      .onClick(() => {
        this.expanded = !this.expanded;
      })
      if (this.expanded) {
        Column({ space: 0 }) {
          ForEach(this.group.items, (item: ConversationItem) => {
            ConversationRow({ item: item })
          }, (item: ConversationItem) => item.key)
        }
        .width('100%')
        .padding({ left: 0, right: 0 })
        .alignItems(HorizontalAlign.Start)
      }
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }
}

function parseFor(item: ConversationItem): MdBlock[] {
  return parseMarkdown(item.text, { streaming: item.streaming });
}
