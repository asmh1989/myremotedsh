import { pasteboard } from '@kit.BasicServicesKit';
import { HistoryEntry } from '../core/protocol/history';
import {
  ConversationItem,
  ConversationModel,
  ConversationToolGroup,
  buildConversation,
  groupConversationItems,
  toolStateLabel,
  toolResultPreview,
} from '../core/protocol/conversation';
import { MdBlock, parseMarkdown } from '../core/markdown/markdown';
import { MarkdownView } from './MarkdownView';

const EMPTY_ITEM: ConversationItem = {
  key: '', kind: 'notice', seq: 0, endSeq: 0, title: '', text: '', detail: '', tone: 'muted',
  streaming: false, tool: null,
};
const EMPTY_GROUP: ConversationToolGroup = {
  key: '', name: '', count: 0, summary: '', items: [],
};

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
  @Prop @Watch('onTick') updateTick: number = 0;
  onLoadOlder: () => void = () => {};
  onReconnect: () => void = () => {};

  @State autoFollow: boolean = true;
  @State hasNew: boolean = false;
  private scroller: Scroller = new Scroller();
  private lastFirstSeq: number = -1;
  private lastLastSeq: number = -1;
  private lastCount: number = 0;
  private userScrolling: boolean = false;
  private lastStreaming: boolean = false;
  private lastStreamingTextLen: number = 0;
  private lastStreamingReasoningLen: number = 0;

  aboutToAppear(): void {
    setTimeout(() => {
      this.scroller.scrollEdge(Edge.Bottom);
    }, 80);
  }

  private model(): ConversationModel {
    return buildConversation(this.entries, {
      streamingText: this.streamingText,
      streamingReasoning: this.streamingReasoning,
      streaming: this.streaming,
      turnRunning: this.turnRunning,
    });
  }

  private groups(): ConversationToolGroup[] {
    return groupConversationItems(this.model().items);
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
    this.lastFirstSeq = first;
    this.lastLastSeq = last;
    this.lastCount = this.entries.length;
    this.lastStreaming = this.streaming;
    this.lastStreamingTextLen = this.streamingText.length;
    this.lastStreamingReasoningLen = this.streamingReasoning.length;
    if (olderPrepended) {
      // Loading older history must not yank the reader to the bottom or raise
      // the new-content pill: it is an earlier page, not an arrival.
      this.autoFollow = false;
      return;
    }
    if (!visibleChanged && !streamChanged) {
      return;
    }
    if (this.autoFollow) {
      setTimeout(() => {
        this.scroller.scrollEdge(Edge.Bottom);
      }, 50);
    } else {
      this.hasNew = true;
    }
  }

  private jumpToBottom(): void {
    this.autoFollow = true;
    this.hasNew = false;
    this.scroller.scrollEdge(Edge.Bottom);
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
      if (this.liveState !== 'off') {
        this.LiveBar()
      }
      Stack({ alignContent: Alignment.BottomEnd }) {
        Scroll(this.scroller) {
          Column({ space: 14 }) {
          if (this.hasMore) {
            Button({ type: ButtonType.Capsule, stateEffect: true }) {
              Text(this.olderLoading ? '正在加载更早消息…' : '加载更早消息')
                .fontSize(13)
                .fontWeight(FontWeight.Medium)
                .fontColor($r('app.color.text_primary'))
            }
            .width('100%')
            .height(44)
            .padding(0)
            .backgroundColor($r('app.color.input_bg'))
            .border({ width: 1, color: $r('app.color.border') })
            .enabled(!this.olderLoading)
            .onClick(() => {
              this.onLoadOlder();
            })
          }
          if (this.olderError.length > 0) {
            Text(this.olderError)
              .fontSize(12)
              .fontColor($r('app.color.error'))
              .lineHeight(18)
              .width('100%')
          }

          ForEach(this.groups(), (group: ConversationToolGroup) => {
            if (group.count > 1) {
              ToolGroupRow({ group: group })
            } else {
              ConversationRow({ item: group.items[0] })
            }
          }, (group: ConversationToolGroup) => group.key)

          if (this.streaming && this.streamingText.trim().length === 0) {
            Row({ space: 8 }) {
              LoadingProgress()
                .width(16)
                .height(16)
                .color($r('app.color.brand'))
              Text('DSH 正在生成…')
                .fontSize(13)
                .fontColor($r('app.color.text_secondary'))
            }
            .width('100%')
            .padding({ left: 4, top: 4, bottom: 4 })
            .alignItems(VerticalAlign.Center)
          }

          if (this.footerText.length > 0) {
            Text(this.footerText)
              .fontSize(11)
              .fontColor($r('app.color.text_tertiary'))
              .lineHeight(17)
              .width('100%')
          }
          Row().height(16)
        }
        .width('100%')
        .padding({ top: 6, bottom: 8 })
        .alignItems(HorizontalAlign.Start)
      }
      .width('100%')
      .height('100%')
      .scrollBar(BarState.Off)
      .edgeEffect(EdgeEffect.Spring)
      .onWillScroll((xOffset: number, yOffset: number, scrollState: ScrollState, scrollSource: ScrollSource) => {
        // Programmatic scrollEdge() calls must never cancel follow mode: a
        // transiently-not-at-end frame while streaming used to flip
        // autoFollow off and show a spurious "新内容" button.
        if (scrollSource !== ScrollSource.SCROLLER && scrollSource !== ScrollSource.SCROLLER_ANIMATION) {
          this.userScrolling = true;
        }
      })
      .onDidScroll((xOffset: number, yOffset: number, scrollState: ScrollState) => {
        if (this.userScrolling) {
          if (this.scroller.isAtEnd()) {
            this.autoFollow = true;
            this.hasNew = false;
          } else {
            this.autoFollow = false;
          }
        }
      })
      .onScrollStop(() => {
        this.userScrolling = false;
        if (this.scroller.isAtEnd()) {
          this.autoFollow = true;
          this.hasNew = false;
        }
      })

      if (this.hasNew) {
        Button({ type: ButtonType.Capsule, stateEffect: true }) {
          Text('有新内容 · 回到底部')
            .fontSize(12)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.on_brand'))
        }
        .height(40)
        .padding({ left: 14, right: 14 })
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
            .borderRadius(18)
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
              .borderRadius(8)
          }
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)

        MarkdownView({
          blocks: parseFor(this.item),
          streaming: this.item.streaming,
        })

        if (!this.item.streaming) {
          Row({ space: 8 }) {
            this.CopyAction('复制 Markdown', this.item.text)
          }
          .width('100%')
        }
      }
      .width('100%')
      .alignItems(HorizontalAlign.Start)
    } else if (this.item.kind === 'reasoning') {
      Column() {
        Row({ space: 6 }) {
          Text(this.expanded ? '▾' : '▸')
            .fontSize(12)
            .fontColor($r('app.color.text_tertiary'))
          Text('思考过程')
            .fontSize(12)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.item.streaming ? $r('app.color.brand_text') : $r('app.color.text_secondary'))
          if (this.item.streaming) {
            Text('生成中')
              .fontSize(10)
              .fontColor($r('app.color.brand_text'))
              .padding({ left: 6, right: 6, top: 2, bottom: 2 })
              .backgroundColor($r('app.color.brand_tint'))
              .borderRadius(8)
          }
          Text('· ' + this.item.text.length + ' 字')
            .fontSize(11)
            .fontColor($r('app.color.text_tertiary'))
          Blank()
          Text(this.expanded ? '收起' : '展开')
            .fontSize(11)
            .fontColor($r('app.color.brand_text'))
        }
        .width('100%')
        .padding({ top: 8, bottom: 8 })
        .alignItems(VerticalAlign.Center)
        .onClick(() => {
          this.expanded = !this.expanded;
        })
        if (this.expanded) {
          Text(clipForDisplay(this.item.text, 12000))
            .fontSize(13)
            .lineHeight(21)
            .fontColor($r('app.color.text_secondary'))
            .width('100%')
            .padding({ left: 2, right: 2, bottom: 8 })
        }
      }
      .width('100%')
      .padding({ left: 10, right: 10 })
      .backgroundColor($r('app.color.input_bg'))
      .borderRadius(10)
      .alignItems(HorizontalAlign.Start)
    } else if (this.item.kind === 'tool') {
      Column() {
        Row({ space: 6 }) {
          Text(this.expanded ? '▾' : '▸')
            .fontSize(12)
            .fontColor($r('app.color.text_tertiary'))
          Text('工具 · ' + this.item.title)
            .fontSize(12)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_primary'))
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          if (this.item.tool !== null) {
            Text(toolStateLabel(this.item.tool.state))
              .fontSize(10)
              .fontColor(this.item.tool.state === 'error'
                ? $r('app.color.error')
                : this.item.tool.state === 'success' ? $r('app.color.brand_text') : $r('app.color.text_secondary'))
              .padding({ left: 6, right: 6, top: 2, bottom: 2 })
              .backgroundColor(this.item.tool.state === 'error'
                ? $r('app.color.error_bg')
                : this.item.tool.state === 'success' ? $r('app.color.brand_tint') : $r('app.color.input_bg'))
              .borderRadius(8)
          }
          Blank()
          Text(this.expanded ? '收起' : '展开')
            .fontSize(11)
            .fontColor($r('app.color.brand_text'))
        }
        .width('100%')
        .padding({ top: 8, bottom: 8 })
        .alignItems(VerticalAlign.Center)
        .onClick(() => {
          this.expanded = !this.expanded;
        })
        if (!this.expanded && this.item.tool !== null && toolResultPreview(this.item.tool).length > 0) {
          Row({ space: 6 }) {
            Text(toolResultPreview(this.item.tool))
              .fontSize(11)
              .lineHeight(17)
              .fontColor(this.item.tool.resultIsError ? $r('app.color.error') : $r('app.color.text_tertiary'))
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
              .layoutWeight(1)
            Text('复制结果')
              .fontSize(11)
              .fontColor($r('app.color.brand_text'))
              .padding({ left: 4, right: 4, top: 4, bottom: 4 })
              .onClick(() => {
                if (this.item.tool !== null) {
                  this.copyText(this.item.tool.result, '已复制结果');
                }
              })
          }
          .width('100%')
          .padding({ left: 22, right: 8, bottom: 8 })
          .alignItems(VerticalAlign.Center)
        }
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
          .padding({ left: 2, right: 2, bottom: 8 })
          .alignItems(HorizontalAlign.Start)
        }
      }
      .width('100%')
      .padding({ left: 10, right: 10 })
      .backgroundColor($r('app.color.input_bg'))
      .borderRadius(10)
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
          Blank()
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
      .borderRadius(12)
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
 * P2-05b: one expandable summary for consecutive same-name tool cards.
 * Collapsed by default; expanding reveals the original ConversationRow cards
 * (their own args/result expand and state/callId display stay unchanged).
 */
@Component
struct ToolGroupRow {
  @Prop group: ConversationToolGroup = EMPTY_GROUP;
  @State expanded: boolean = false;

  build() {
    Column({ space: 8 }) {
      Row({ space: 6 }) {
        Text(this.expanded ? '▾' : '▸')
          .fontSize(12)
          .fontColor($r('app.color.text_tertiary'))
        Text('工具 · ' + this.group.name + ' ×' + this.group.count)
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_primary'))
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
        Text(this.group.summary)
          .fontSize(10)
          .fontColor($r('app.color.text_secondary'))
          .padding({ left: 6, right: 6, top: 2, bottom: 2 })
          .backgroundColor($r('app.color.brand_tint'))
          .borderRadius(8)
        Blank()
        Text(this.expanded ? '收起' : '展开')
          .fontSize(11)
          .fontColor($r('app.color.brand_text'))
      }
      .width('100%')
      .padding({ left: 10, right: 10, top: 10, bottom: 10 })
      .backgroundColor($r('app.color.input_bg'))
      .borderRadius(10)
      .alignItems(VerticalAlign.Center)
      .onClick(() => {
        this.expanded = !this.expanded;
      })
      if (this.expanded) {
        Column({ space: 8 }) {
          ForEach(this.group.items, (item: ConversationItem) => {
            ConversationRow({ item: item })
          }, (item: ConversationItem) => item.key)
        }
        .width('100%')
        .padding({ left: 8, right: 8 })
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
