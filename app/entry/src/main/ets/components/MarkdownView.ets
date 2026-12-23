import { pasteboard } from '@kit.BasicServicesKit';
import { common } from '@kit.AbilityKit';
import {
  CodeToken,
  MdBlock,
  MdCell,
  MdInlineSpan,
  MdListItem,
  MdTable,
  MdTableRow,
  highlightCode,
} from '../core/markdown/markdown';

const EMPTY_BLOCK: MdBlock = {
  kind: 'paragraph', key: '', spans: [], level: 0, lang: '', code: '', ordered: false, items: [], table: null,
};

function spanKey(span: MdInlineSpan, index: number): string {
  return index + '-' + span.text.length + '-' + (span.bold ? 'b' : '') + (span.italic ? 'i' : '')
    + (span.strike ? 's' : '') + (span.code ? 'c' : '')
    + (span.href === null ? '' : '-h' + span.href) + (span.image ? '-img' : '');
}

function cellWidth(cell: MdCell): number {
  let units: number = 0;
  for (const span of cell.spans) {
    for (let i: number = 0; i < span.text.length; i++) {
      const code: number = span.text.charCodeAt(i);
      units += code > 255 ? 14 : 8;
    }
  }
  return Math.max(76, Math.min(232, units + 24));
}

/**
 * P1-05 deep-anchor measurement: a stable component id for one Markdown block.
 * ConversationView measures these block bands (via ComponentUtils) to convert
 * an anchor inside a very tall message row across a font-scale reflow. The
 * wrapper this id sits on is purely a measuring container; it does not change
 * block content or styling.
 */
export function markdownBlockElementId(scope: string, blockIndex: number): string {
  return 'p105-mdblock-' + scope + '-' + blockIndex;
}

function rowKey(row: MdTableRow): string {
  return row.key;
}

function tokenColor(kind: string): ResourceColor {
  if (kind === 'comment') {
    return $r('app.color.text_tertiary');
  }
  if (kind === 'string') {
    return $r('app.color.brand_text');
  }
  if (kind === 'number') {
    return $r('app.color.warning');
  }
  if (kind === 'keyword') {
    return $r('app.color.brand');
  }
  if (kind === 'punctuation') {
    return $r('app.color.text_secondary');
  }
  return $r('app.color.text_primary');
}

/**
 * P2-02 native Markdown reader: pure ArkUI blocks, no WebView, no script/HTML
 * execution. Links/images are safe-scheme only; a link tap asks the system to
 * open the http(s) URL via UIAbilityContext.openLink and falls back to copying
 * the URL (host credentials are never attached; images stay placeholders).
 */
@Component
export struct MarkdownView {
  @Prop blocks: MdBlock[] = [];
  @Prop streaming: boolean = false;
  /** Unique scope for the block measuring ids (the ConversationItem key). */
  @Prop blockScope: string = '';

  build() {
    Column({ space: 10 }) {
      ForEach(this.blocks, (block: MdBlock, index: number) => {
        Column() {
          MarkdownBlockView({
            block: block,
            streaming: this.streaming,
            cursor: this.streaming && index === this.blocks.length - 1,
          })
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)
        .id(markdownBlockElementId(this.blockScope, index))
      }, (block: MdBlock, index: number) => `${block.key}-${index}`)
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }
}

@Component
struct MarkdownBlockView {
  @Prop block: MdBlock = EMPTY_BLOCK;
  @Prop streaming: boolean = false;
  @Prop cursor: boolean = false;
  @State codeExpanded: boolean = false;

  private codeLines(): number {
    if (this.block.code.length === 0) {
      return 0;
    }
    return this.block.code.split('\n').length;
  }

  private displayedCode(): string {
    if (this.block.kind !== 'code') {
      return '';
    }
    const lines: string[] = this.block.code.split('\n');
    if (this.streaming || this.codeExpanded || lines.length <= 14) {
      return this.block.code;
    }
    return lines.slice(0, 14).join('\n');
  }

  private codeTokens(): CodeToken[] {
    return highlightCode(this.displayedCode(), this.block.lang);
  }

  private columnWidths(table: MdTable): number[] {
    const widths: number[] = [];
    for (let c: number = 0; c < table.header.cells.length; c++) {
      let w: number = cellWidth(table.header.cells[c]);
      for (const row of table.rows) {
        if (c < row.cells.length) {
          w = Math.max(w, cellWidth(row.cells[c]));
        }
      }
      widths.push(w);
    }
    return widths;
  }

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

  private tapLink(href: string): void {
    // Only sanitized http(s) URLs reach here. Open with the system handler;
    // if no browser/intent is available, copy instead so the link is not lost.
    try {
      const context = getContext(this) as common.UIAbilityContext;
      context.openLink(href).catch(() => {
        this.copyText(href, '无法打开链接，已复制到剪贴板');
      });
    } catch (error) {
      this.copyText(href, '无法打开链接，已复制到剪贴板');
    }
  }

  @Builder
  InlineText(spans: MdInlineSpan[], fontSize: number, lineHeight: number, weight: FontWeight, color: ResourceColor) {
    Text() {
      ForEach(spans, (span: MdInlineSpan, index: number) => {
        Span(span.text)
          .fontSize(fontSize)
          .lineHeight(lineHeight)
          .fontWeight(span.bold ? FontWeight.Bold : weight)
          .fontStyle(span.italic ? FontStyle.Italic : FontStyle.Normal)
          .fontColor(span.code ? $r('app.color.brand_text') : (span.href !== null ? $r('app.color.brand_text') : color))
          .fontFamily(span.code ? 'monospace' : 'sans-serif')
          .decoration({
            type: span.strike ? TextDecorationType.LineThrough
              : (span.href !== null ? TextDecorationType.Underline : TextDecorationType.None),
            color: $r('app.color.brand_text'),
          })
          .onClick(() => {
            if (span.href !== null) {
              this.tapLink(span.href);
            }
          })
      }, (span: MdInlineSpan, index: number) => spanKey(span, index))
      if (this.cursor) {
        Span(' ▍')
          .fontSize(fontSize)
          .fontColor($r('app.color.brand'))
      }
    }
    .fontSize(fontSize)
    .lineHeight(lineHeight)
    .fontWeight(weight)
    .fontColor(color)
    .width('100%')
    .textAlign(TextAlign.Start)
  }

  @Builder
  Paragraph() {
    this.InlineText(this.block.spans, 16, 26, FontWeight.Regular, $r('app.color.text_primary'))
  }

  @Builder
  Heading() {
    Column() {
      this.InlineText(
        this.block.spans,
        this.block.level <= 1 ? 23 : (this.block.level === 2 ? 20 : (this.block.level === 3 ? 18 : 16)),
        this.block.level <= 1 ? 32 : (this.block.level === 2 ? 29 : 26),
        FontWeight.Bold,
        $r('app.color.text_primary'),
      )
    }
    .width('100%')
    .padding({ top: 6, bottom: 0 })
  }

  @Builder
  CodeBlock() {
    Column() {
      Row({ space: 6 }) {
        Text(this.block.lang.length > 0 ? this.block.lang : 'code')
          .fontSize(11)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_tertiary'))
          .fontFamily('monospace')
          .maxLines(1)
        if (this.streaming && this.cursor) {
          Text('生成中…')
            .fontSize(10)
            .fontColor($r('app.color.brand'))
        }
        Blank()
        if (this.codeLines() > 14 && !this.streaming) {
          Text(this.codeExpanded ? '收起' : `展开 ${this.codeLines()} 行`)
            .fontSize(11)
            .fontColor($r('app.color.brand_text'))
            .padding({ left: 8, right: 8, top: 8, bottom: 8 })
            .onClick(() => {
              this.codeExpanded = !this.codeExpanded;
            })
        }
        Text('复制')
          .fontSize(11)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.brand_text'))
          .padding({ left: 8, right: 8, top: 8, bottom: 8 })
          .onClick(() => {
            this.copyText(this.block.code, '已复制代码');
          })
      }
      .width('100%')
      .padding({ left: 12, right: 4, top: 2, bottom: 2 })
      .alignItems(VerticalAlign.Center)

      Scroll() {
        Text() {
          ForEach(this.codeTokens(), (token: CodeToken, index: number) => {
            Span(token.text)
              .fontColor(tokenColor(token.kind))
              .fontFamily('monospace')
              .fontSize(13)
          }, (token: CodeToken, index: number) => `${index}-${token.text.length}`)
        }
        .fontFamily('monospace')
        .fontSize(13)
        .lineHeight(21)
        .textAlign(TextAlign.Start)
        .padding({ left: 12, right: 12, bottom: 10, top: 2 })
      }
      .scrollable(ScrollDirection.Horizontal)
      .scrollBar(BarState.Off)
      .width('100%')
      .align(Alignment.TopStart)
    }
    .width('100%')
    .backgroundColor($r('app.color.input_bg'))
    .borderRadius(14)
    .border({ width: 1, color: $r('app.color.border') })
    .alignItems(HorizontalAlign.Start)
  }

  @Builder
  QuoteBlock() {
    Column() {
      this.InlineText(this.block.spans, 15, 25, FontWeight.Regular, $r('app.color.text_secondary'))
    }
    .width('100%')
    .padding({ left: 12, right: 10, top: 8, bottom: 8 })
    .backgroundColor($r('app.color.input_bg'))
    .border({ width: { left: 3 }, color: $r('app.color.brand') })
    .borderRadius(10)
    .alignItems(HorizontalAlign.Start)
  }

  @Builder
  ListBlock() {
    Column({ space: 6 }) {
      ForEach(this.block.items, (item: MdListItem) => {
        Row() {
          Text(item.checked !== null ? (item.checked ? '☑' : '☐') : item.marker)
            .fontSize(item.checked !== null ? 15 : 14)
            .fontColor(item.checked === true ? $r('app.color.brand') : $r('app.color.text_tertiary'))
            .fontWeight(FontWeight.Medium)
            .width(24)
            .textAlign(TextAlign.Start)
          Text() {
            ForEach(item.spans, (span: MdInlineSpan, index: number) => {
              Span(span.text)
                .fontSize(16)
                .lineHeight(25)
                .fontWeight(span.bold ? FontWeight.Bold : FontWeight.Regular)
                .fontStyle(span.italic ? FontStyle.Italic : FontStyle.Normal)
                .fontColor(span.code ? $r('app.color.brand_text') : (span.href !== null ? $r('app.color.brand_text') : $r('app.color.text_primary')))
                .fontFamily(span.code ? 'monospace' : 'sans-serif')
                .decoration({
                  type: span.strike ? TextDecorationType.LineThrough
                    : (span.href !== null ? TextDecorationType.Underline : TextDecorationType.None),
                  color: $r('app.color.brand_text'),
                })
                .onClick(() => {
                  if (span.href !== null) {
                    this.tapLink(span.href);
                  }
                })
            }, (span: MdInlineSpan, index: number) => spanKey(span, index))
          }
          .fontSize(16)
          .lineHeight(25)
          .fontColor($r('app.color.text_primary'))
          .layoutWeight(1)
          .textAlign(TextAlign.Start)
        }
        .width('100%')
        .padding({ left: item.indent * 16 })
        .alignItems(VerticalAlign.Top)
      }, (item: MdListItem) => item.key)
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }

  @Builder
  TableBlock() {
    Scroll() {
      Column() {
        Row() {
          ForEach(this.block.table === null ? [] : this.block.table.header.cells, (cell: MdCell, index: number) => {
            Text() {
              ForEach(cell.spans, (span: MdInlineSpan, spanIndex: number) => {
                Span(span.text)
                  .fontSize(13)
                  .fontColor(span.code || span.href !== null ? $r('app.color.brand_text') : $r('app.color.text_primary'))
                  .fontWeight(FontWeight.Bold)
                  .decoration({
                    type: span.href !== null ? TextDecorationType.Underline : TextDecorationType.None,
                    color: $r('app.color.brand_text'),
                  })
                  .onClick(() => {
                    if (span.href !== null) {
                      this.tapLink(span.href);
                    }
                  })
              }, (span: MdInlineSpan, spanIndex: number) => spanKey(span, spanIndex))
            }
            .fontSize(13)
            .fontColor($r('app.color.text_primary'))
            .fontWeight(FontWeight.Bold)
            .width((this.block.table === null ? [] : this.columnWidths(this.block.table))[index])
            .padding(8)
            .textAlign(this.block.table !== null && this.block.table.aligns[index] === 'right' ? TextAlign.End
              : (this.block.table !== null && this.block.table.aligns[index] === 'center' ? TextAlign.Center : TextAlign.Start))
          }, (cell: MdCell, index: number) => 'h' + index)
        }
        .backgroundColor($r('app.color.input_bg'))
        .alignItems(VerticalAlign.Center)

        ForEach(this.block.table === null ? [] : this.block.table.rows, (row: MdTableRow, rowIndex: number) => {
          Row() {
            ForEach(row.cells, (cell: MdCell, cellIndex: number) => {
              Text() {
                ForEach(cell.spans, (span: MdInlineSpan, spanIndex: number) => {
                  Span(span.text)
                    .fontSize(13)
                    .fontColor(span.code || span.href !== null ? $r('app.color.brand_text') : $r('app.color.text_primary'))
                    .fontWeight(span.bold ? FontWeight.Bold : FontWeight.Regular)
                    .fontStyle(span.italic ? FontStyle.Italic : FontStyle.Normal)
                    .decoration({
                      type: span.strike ? TextDecorationType.LineThrough
                        : (span.href !== null ? TextDecorationType.Underline : TextDecorationType.None),
                      color: $r('app.color.brand_text'),
                    })
                    .onClick(() => {
                      if (span.href !== null) {
                        this.tapLink(span.href);
                      }
                    })
                }, (span: MdInlineSpan, spanIndex: number) => spanKey(span, spanIndex))
              }
              .fontSize(13)
              .fontColor($r('app.color.text_primary'))
              .width((this.block.table === null ? [] : this.columnWidths(this.block.table))[cellIndex])
              .padding(8)
              .textAlign(this.block.table !== null && this.block.table.aligns[cellIndex] === 'right' ? TextAlign.End
                : (this.block.table !== null && this.block.table.aligns[cellIndex] === 'center' ? TextAlign.Center : TextAlign.Start))
            }, (cell: MdCell, cellIndex: number) => cell.key)
          }
          .alignItems(VerticalAlign.Top)
          .border({ width: { top: 1 }, color: $r('app.color.divider') })
        }, rowKey)
      }
      .alignItems(HorizontalAlign.Start)
    }
    .scrollable(ScrollDirection.Horizontal)
    .scrollBar(BarState.Off)
    .width('100%')
    .backgroundColor($r('app.color.card'))
    .borderRadius(10)
    .border({ width: 1, color: $r('app.color.border') })
    .align(Alignment.TopStart)
  }

  build() {
    if (this.block.kind === 'heading') {
      this.Heading()
    } else if (this.block.kind === 'code') {
      this.CodeBlock()
    } else if (this.block.kind === 'quote') {
      this.QuoteBlock()
    } else if (this.block.kind === 'list') {
      this.ListBlock()
    } else if (this.block.kind === 'table') {
      this.TableBlock()
    } else if (this.block.kind === 'hr') {
      Divider()
        .color($r('app.color.divider'))
        .strokeWidth(1)
        .width('100%')
        .margin({ top: 2, bottom: 2 })
    } else {
      this.Paragraph()
    }
  }
}
