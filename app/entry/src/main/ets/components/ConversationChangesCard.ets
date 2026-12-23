/**
 * rc4 turn-tail "edited N files" card for the native conversation reader.
 *
 * Pure presentation: the parent owns fetching `/api/changes.summary`, updating
 * the card status and reacting to the taps. This component never fetches and
 * never invents file data. Visual tokens follow ConversationView.ets:
 * card surface, 1vp border, rounded corners, brand_text for additions and
 * error for deletions (the app has no separate `success` colour token; the
 * existing tool "完成" state uses brand_text too).
 *
 * Layout mirrors rc4's ChangedFiles.tsx:
 *  - ready, exactly one file: one clickable header row `已编辑 <basename>` with
 *    the full display path as a secondary line and the totals on the right;
 *  - ready, several files: header `已编辑 N 个文件` with the totals, then one
 *    row per file (`display`, `+added`, `-deleted`, or the binary/oversized
 *    label); more than 4 files start folded behind `全部 N 个文件`;
 *  - loading: `正在读取本轮改动…`; error: `无法读取本轮改动` with a retry tap;
 *  - missing or a ready summary without files: nothing is drawn.
 *
 * `onOpenFile(seq, fileIndex)` receives the announcing event sequence and the
 * file's original index in the summary's `files` array.
 */
import {
  WorkspaceChangeCard,
  WorkspaceChangedFile,
  WorkspaceChangesSummary,
  WORKSPACE_CHANGES_COLLAPSED_ROWS,
  addedCountLabel,
  deletedCountLabel,
  isWorkspaceChangeCardVisible,
  workspaceChangeSingleFile,
  workspaceChangeTitle,
} from '../core/protocol/workspace-changes';
import { GLASS, RADIUS } from '../core/design/theme';

const EMPTY_CHANGE_CARD: WorkspaceChangeCard = {
  sessionId: '', seq: 0, turn: 0, status: 'missing',
};

@Component
export struct ConversationChangesCard {
  @Prop card: WorkspaceChangeCard = EMPTY_CHANGE_CARD;
  onOpenFile: (seq: number, fileIndex: number) => void = (seq: number, fileIndex: number) => {};
  onRetry: (seq: number) => void = (seq: number) => {};
  @State expanded: boolean = false;

  private summary(): WorkspaceChangesSummary | null {
    if (this.card.status !== 'ready' || this.card.summary === undefined || this.card.summary === null) {
      return null;
    }
    return this.card.summary;
  }

  private visible(): boolean {
    return isWorkspaceChangeCardVisible(this.card);
  }

  private files(): WorkspaceChangedFile[] {
    const summary: WorkspaceChangesSummary | null = this.summary();
    return summary === null ? [] : summary.files;
  }

  private foldable(): boolean {
    return this.files().length > WORKSPACE_CHANGES_COLLAPSED_ROWS;
  }

  private visibleFiles(): WorkspaceChangedFile[] {
    const files: WorkspaceChangedFile[] = this.files();
    if (this.foldable() && !this.expanded) {
      return files.slice(0, WORKSPACE_CHANGES_COLLAPSED_ROWS);
    }
    return files;
  }

  private hasSingle(): boolean {
    return workspaceChangeSingleFile(this.summary()) !== null;
  }

  private singleDisplay(): string {
    const single: WorkspaceChangedFile | null = workspaceChangeSingleFile(this.summary());
    return single === null ? '' : single.display;
  }

  private singleBinary(): boolean {
    const single: WorkspaceChangedFile | null = workspaceChangeSingleFile(this.summary());
    return single !== null && single.binary === true;
  }

  private singleOversized(): boolean {
    const single: WorkspaceChangedFile | null = workspaceChangeSingleFile(this.summary());
    return single !== null && single.oversized === true;
  }

  private totalAdded(): number {
    const summary: WorkspaceChangesSummary | null = this.summary();
    return summary === null ? 0 : summary.added;
  }

  private totalDeleted(): number {
    const summary: WorkspaceChangesSummary | null = this.summary();
    return summary === null ? 0 : summary.deleted;
  }

  private errorDetail(): string {
    if (this.card.error === undefined || this.card.error === null) {
      return '';
    }
    return this.card.error.trim();
  }

  private toggleLabel(): string {
    if (this.expanded) {
      return '收起';
    }
    return '全部 ' + String(this.files().length) + ' 个文件';
  }

  private openFile(fileIndex: number): void {
    this.onOpenFile(this.card.seq, fileIndex);
  }

  private retry(): void {
    this.onRetry(this.card.seq);
  }

  build() {
    if (this.visible()) {
      Column() {
        if (this.card.status === 'loading') {
          Row({ space: 8 }) {
            LoadingProgress()
              .width(16)
              .height(16)
              .color($r('app.color.brand'))
            Text('正在读取本轮改动…')
              .fontSize(12)
              .fontColor($r('app.color.text_secondary'))
              .layoutWeight(1)
          }
          .width('100%')
          .constraintSize({ minHeight: 44 })
          .padding({ left: 12, right: 12, top: 8, bottom: 8 })
          .alignItems(VerticalAlign.Center)
        } else if (this.card.status === 'error') {
          Row({ space: 8 }) {
            Column({ space: 2 }) {
              Text('无法读取本轮改动')
                .fontSize(13)
                .fontWeight(FontWeight.Medium)
                .fontColor($r('app.color.error'))
                .width('100%')
              if (this.errorDetail().length > 0) {
                Text(this.errorDetail())
                  .fontSize(11)
                  .lineHeight(17)
                  .fontColor($r('app.color.text_secondary'))
                  .maxLines(2)
                  .textOverflow({ overflow: TextOverflow.Ellipsis })
                  .width('100%')
              }
            }
            .layoutWeight(1)
            .alignItems(HorizontalAlign.Start)
            Text('重试')
              .fontSize(12)
              .fontWeight(FontWeight.Medium)
              .fontColor($r('app.color.brand_text'))
              .padding({ left: 10, right: 10, top: 8, bottom: 8 })
          }
          .width('100%')
          .constraintSize({ minHeight: 44 })
          .padding({ left: 12, right: 8, top: 8, bottom: 8 })
          .alignItems(VerticalAlign.Center)
          .onClick(() => {
            this.retry();
          })
        } else {
          // Header. For a single-file summary this header is the only row;
          // for a multi-file summary it summarises the whole turn.
          Row({ space: 8 }) {
            Column({ space: 2 }) {
              Text(workspaceChangeTitle(this.card))
                .fontSize(13)
                .fontWeight(FontWeight.Medium)
                .fontColor($r('app.color.text_primary'))
                .maxLines(1)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
                .width('100%')
              if (this.hasSingle()) {
                Text(this.singleDisplay())
                  .fontSize(11)
                  .lineHeight(16)
                  .fontColor($r('app.color.text_tertiary'))
                  .maxLines(1)
                  .textOverflow({ overflow: TextOverflow.Ellipsis })
                  .width('100%')
              }
            }
            .layoutWeight(1)
            .alignItems(HorizontalAlign.Start)

            if (this.singleBinary()) {
              Text('二进制')
                .fontSize(10)
                .fontColor($r('app.color.text_secondary'))
                .padding({ left: 6, right: 6, top: 2, bottom: 2 })
                .backgroundColor($r('app.color.input_bg'))
                .borderRadius(10)
            } else if (this.singleOversized()) {
              Text('过大')
                .fontSize(10)
                .fontColor($r('app.color.text_secondary'))
                .padding({ left: 6, right: 6, top: 2, bottom: 2 })
                .backgroundColor($r('app.color.input_bg'))
                .borderRadius(10)
            } else {
              Row({ space: 6 }) {
                Text(addedCountLabel(this.totalAdded()))
                  .fontSize(12)
                  .fontWeight(FontWeight.Medium)
                  .fontColor($r('app.color.brand_text'))
                Text(deletedCountLabel(this.totalDeleted()))
                  .fontSize(12)
                  .fontWeight(FontWeight.Medium)
                  .fontColor($r('app.color.error'))
              }
            }
          }
          .width('100%')
          .constraintSize({ minHeight: 44 })
          .padding({ left: 12, right: 12, top: 8, bottom: 8 })
          .alignItems(VerticalAlign.Center)
          .onClick(() => {
            this.openFile(0);
          })

          if (!this.hasSingle()) {
            ForEach(this.visibleFiles(), (file: WorkspaceChangedFile, index: number) => {
              Row({ space: 8 }) {
                Text(file.display)
                  .fontSize(12)
                  .lineHeight(18)
                  .fontColor($r('app.color.text_primary'))
                  .maxLines(1)
                  .textOverflow({ overflow: TextOverflow.Ellipsis })
                  .layoutWeight(1)
                if (file.binary === true) {
                  Text('二进制')
                    .fontSize(10)
                    .fontColor($r('app.color.text_secondary'))
                    .padding({ left: 6, right: 6, top: 2, bottom: 2 })
                    .backgroundColor($r('app.color.input_bg'))
                    .borderRadius(10)
                } else if (file.oversized === true) {
                  Text('过大')
                    .fontSize(10)
                    .fontColor($r('app.color.text_secondary'))
                    .padding({ left: 6, right: 6, top: 2, bottom: 2 })
                    .backgroundColor($r('app.color.input_bg'))
                    .borderRadius(10)
                } else {
                  Row({ space: 6 }) {
                    Text(addedCountLabel(file.added))
                      .fontSize(12)
                      .fontColor($r('app.color.brand_text'))
                    Text(deletedCountLabel(file.deleted))
                      .fontSize(12)
                      .fontColor($r('app.color.error'))
                  }
                }
              }
              .width('100%')
              .constraintSize({ minHeight: 44 })
              .padding({ left: 12, right: 12, top: 6, bottom: 6 })
              .border({ width: { top: 1 }, color: $r('app.color.divider') })
              .alignItems(VerticalAlign.Center)
              .onClick(() => {
                this.openFile(index);
              })
            }, (file: WorkspaceChangedFile, index: number) => file.path + ':' + String(index))
          }

          if (this.foldable()) {
            Row({ space: 4 }) {
              Text(this.toggleLabel())
                .fontSize(12)
                .fontColor($r('app.color.text_secondary'))
              Text(this.expanded ? '▴' : '▾')
                .fontSize(11)
                .fontColor($r('app.color.text_tertiary'))
            }
            .width('100%')
            .constraintSize({ minHeight: 44 })
            .border({ width: { top: 1 }, color: $r('app.color.divider') })
            .justifyContent(FlexAlign.Center)
            .alignItems(VerticalAlign.Center)
            .onClick(() => {
              this.expanded = !this.expanded;
            })
          }
        }
      }
      .id('conversation-changes-' + String(this.card.seq))
      .width('100%')
      .backgroundEffect({
        radius: GLASS.radiusSoft,
        saturation: GLASS.saturation,
        brightness: GLASS.brightness,
        color: $r('app.color.glass_fill'),
      })
      .borderRadius(RADIUS.l)
      .borderWidth(1)
      .borderColor($r('app.color.glass_stroke'))
      .alignItems(HorizontalAlign.Start)
    }
  }
}
