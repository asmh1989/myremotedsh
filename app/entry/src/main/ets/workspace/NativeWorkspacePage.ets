import { util } from '@kit.ArkTS';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { KeyCode } from '@kit.InputKit';
import { KeyboardAvoidMode } from '@kit.ArkUI';
import { fileIo, picker } from '@kit.CoreFileKit';
import { photoAccessHelper } from '@kit.MediaLibraryKit';
import { AmbientBackground } from '../components/AmbientBackground';
import { StreamProbeView } from '../views/StreamProbeView';
import { SessionRunView } from '../views/SessionRunView';
import { RecoveryProbeView } from '../views/RecoveryProbeView';
import { ConversationView } from '../components/ConversationView';
import { InteractionPromptView } from '../components/InteractionPromptView';
import { MarkdownView } from '../components/MarkdownView';
import { parseMarkdown } from '../core/markdown/markdown';
import { NativeBackController } from './NativeBackController';
import { ConnectionPhase, canRetryPhase, describeConnectionPhase } from '../core/connection/session-context';
import {
  BinaryUploadCallResult,
  NativeProbeReport,
  NativeSessionSdk,
  ProbeFaultMode,
  RpcCallOutcome,
} from '../services/NativeSessionSdk';
import { NativeHttpCancelToken, NativeHttpResult } from '../services/NativeHttp';
import { SessionSummary, parseSessionListValue } from '../core/protocol/session';
import {
  TimelineMeasure,
  TimelineProjectionRead,
  TimelineReport,
  TimelineTask,
  TimelineTree,
  TimelineView,
  readTimelineProjection,
  timelineBulletText,
  timelineElapsedMs,
  timelineEstimateRemainingMs,
  timelineFormatEstimate,
  timelineFormatMinutes,
  timelineLeafTasks,
  timelineMeasure,
  timelineProgressPercent,
  timelineReportCount,
  timelineReportLevelLabel,
  timelineReportRangeLabel,
  timelineStatusLabel,
  timelineVisibleReports,
} from '../core/protocol/timeline';
import {
  ScheduleCatalogArgs,
  ScheduleTaskView,
  parseScheduleCatalog,
  taskTouchesSession,
} from '../core/protocol/schedule';
import {
  WorkspaceFileEntry,
  WorkspaceFileList,
  WorkspaceFilesListArgs,
  WorkspaceFilesReadArgs,
  WorkspaceFileText,
  parseWorkspaceFileList,
  parseWorkspaceFileText,
  workspaceChildPath,
  workspaceFileSizeLabel,
  isMarkdownPreviewPath,
  workspaceParentPath,
} from '../core/protocol/workspace-files';
import {
  HistoryEntry,
  HistoryView,
  OlderPageRequest,
  SessionEventRecord,
  SessionEventsPage,
  SessionEventsQuery,
  extractHistoryView,
  mergeOlderRecords,
  parseSessionEventsPage,
  planOlderPage,
} from '../core/protocol/history';
import { mergeConversationRecords } from '../core/protocol/conversation';
import {
  WorkspaceChangeCard,
  WorkspaceChangedFile,
  WorkspaceChangesSummary,
  WorkspaceDiffHunk,
  WorkspaceFileDiff,
  addedCountLabel,
  deletedCountLabel,
  diffCoarseNote,
  diffHunkHeader,
  diffLineText,
  diffLineTone,
  diffNote,
  diffTitle,
  extractWorkspaceChangeEvents,
  parseWorkspaceChangesSummary,
  parseWorkspaceFileDiff,
  workspaceChangedFileCount,
  workspaceChangesDiffPath,
  workspaceChangesSummaryPath,
} from '../core/protocol/workspace-changes';
import {
  ReadingAnchor,
  ReadingAnchorStoreEntry,
  getSessionReadingAnchor,
  setSessionReadingAnchor,
} from '../core/protocol/reading-anchor';
import {
  ForegroundResyncDecision,
  planForegroundResync,
} from '../core/protocol/foreground-resync';
import {
  READ_RECOVERED_VISIBLE_MS,
  ReadReconnectMachine,
  ReadReconnectSchedule,
  ReadReconnectSnapshot,
  ReadRecoveryReadbackPlan,
  isReadLinkWriteFrozen,
  isRetryableRemoteEventsErrorCode,
  planReadRecoveryReadback,
  readReconnectLabel,
} from '../core/protocol/read-reconnect';
import {
  MuxCallbacks,
  MuxConnectOptions,
  NativeMuxClient,
} from '../services/NativeMuxClient';
import { MuxServerFrame, buildMuxCancel, buildMuxItem, buildMuxOpen, parseMuxServerFrame } from '../core/protocol/mux';
import {
  TerminalScreen,
  TerminalStyleLine,
  TERMINAL_DEFAULT_BACKGROUND,
  TERMINAL_DEFAULT_FOREGROUND,
  createTerminalScreen,
  terminalResolvedColors,
} from '../core/terminal/terminal-screen';
import {
  TerminalFrame,
  TerminalInfo,
  buildTerminalAttachArgs,
  buildTerminalCloseArgs,
  buildTerminalCreateArgs,
  buildTerminalInputResize,
  buildTerminalInputWrite,
  buildTerminalListArgs,
  parseTerminalFrame,
  parseTerminalInfo,
  parseTerminalList,
  terminalInfoWritable,
} from '../core/terminal/terminal-protocol';
import {
  APPROVAL_ALLOWED_ONCE,
  APPROVAL_REJECTED,
  REMOTE_EVENTS_ENDPOINT,
  REMOTE_EVENT_RESULT_ENDPOINT,
  SESSION_PROJECTIONS_ENDPOINT,
  USER_QUESTIONS_ANSWER_ENDPOINT,
  USER_QUESTIONS_ATTACH_WAIT_ENDPOINT,
  USER_QUESTIONS_HOLD_TIMEOUT_ENDPOINT,
  USER_QUESTIONS_WATCH_TIMEOUT_ENDPOINT,
  ContinuedQuestionEntry,
  RemoteEventOutcome,
  RemoteEventParse,
  RemoteEventResultFacts,
  RemoteInteractionEntry,
  RemoteQuestionAnswerValue,
  applyInteractionCancel,
  approvalTargetFromRecords,
  buildApprovalOutcome,
  buildQuestionTimeoutOutcome,
  buildRemoteEventResultArgs,
  canSubmitInteraction,
  classifyRemoteEventResult,
  clearAllInteractionTimers,
  countOtherOpenInteractions,
  describeRemoteEventsStreamError,
  dropClosedWaitInteractions,
  engageInteractionDeadline,
  findInteraction,
  findContinuedQuestion,
  interactionDeadlineFrom,
  isApprovalTargetConfirmed,
  isQuestionAnswerValid,
  markInteractionError,
  markInteractionSending,
  markInteractionSubmitted,
  markInteractionsDisconnected,
  parseRemoteEventValue,
  parseRemainingMs,
  parseTimeoutFrame,
  readUserQuestionsProjectionValue,
  reconcileContinuedQuestions,
  setInteractionTimer,
  updateContinuedQuestion,
  upsertInteraction,
  visibleInteractionsForSession,
} from '../core/protocol/interactions';
import {
  FollowStreamState,
  applyFollowValue,
  createFollowState,
  markFollowEnded,
  markFollowError,
  markFollowSocketLost,
} from '../core/protocol/stream';
import {
  GLASS,
  MOTION,
  RADIUS,
  SHELL,
  TOUCH,
  TYPE_BRAND,
  TYPE_CAPTION,
  TYPE_CAPTION_SM,
  TYPE_H2,
  TYPE_MICRO,
  TYPE_ROW,
  TYPE_SUBTITLE,
  TYPE_TITLE,
  motionMs,
} from '../core/design/theme';
import {
  ShellLayout,
  canOpenDrawer,
  hasFixedSidebar,
  resolveShellLayout,
} from '../core/design/shell-layout';
import {
  ComposerCancelArgs,
  buildCancelArgs,
  classifyPromptOutcome,
  composerHeightVp,
  isAcceptedValue,
  isTurnRunningFromRecords,
  latestTurnEndKind,
  latestTurnEndSeq,
  userMessageHasRpcId,
} from '../core/composer/composer';
import {
  ComposerPendingMap,
  ComposerRestorableSend,
  ComposerSessionPending,
  beginSend,
  beginStop,
  canBeginStop,
  canSendForSession,
  clearStopFeedback,
  composerSaveAllowsDispatch,
  composerStateFor,
  emptyComposerPendingMap,
  failUndispatchedPostingSends,
  hasDurableComposerSend,
  isDurableSendPhase,
  isConsumedJournalSendInMemory,
  isSupersededJournalSendInMemory,
  markCancelAccepted,
  markCancelFailure,
  markDraftEdited,
  markSendOutcome,
  onTurnEnded,
  reconcileSentRpcId,
  rehydrateComposerPendingForMount,
  restoreUnconfirmedSend,
} from '../core/composer/composer-pending';
import {
  ComposerJournalDraft,
  ComposerJournalSend,
  ComposerJournalState,
  clearComposerJournalDraftIfVersion,
  composerJournalDraftFor,
  composerJournalDraftText,
  composerJournalPayloadContainsDraft,
  composerJournalPayloadContainsSend,
  mergeComposerJournalDrafts,
  serializeComposerJournal,
  setComposerJournalDraft,
} from '../core/composer/composer-journal';
import {
  ComposerQueueRemoval,
  ComposerQueueRemovalApplication,
  applyComposerQueueRemovals,
  drainComposerQueueRemovals,
  recallComposerMemory,
  registerComposerQueueRemovalListener,
  rememberComposerMemory,
  reportComposerQueueRemoval,
  unregisterComposerQueueRemovalListener,
} from '../core/composer/composer-memory';
import {
  ComposerDraftFlushBarrier,
  ComposerDraftFlushEnd,
  ComposerDraftSaveState,
  beginComposerSendSave,
  beginDraftClear,
  beginDraftSave,
  composerDraftSaveFooterText,
  deferComposerDraftFlush,
  disableDraftSave,
  emptyComposerDraftFlushBarrier,
  emptyComposerDraftSaveState,
  enableDraftSave,
  endComposerSendSave,
  markDraftClearFailed,
  markDraftClearSucceeded,
  markDraftLoadFailed,
  markDraftLoadSucceeded,
  markDraftSaveEdited,
  markDraftSaveFailed,
  markDraftSaved,
} from '../core/composer/composer-draft-save';
import { ComposerDraftLoadResult, ComposerDraftStore } from '../services/ComposerDraftStore';
import {
  ModelCatalog,
  ModelSelectArgs,
  ModelSelectOption,
  ModelSelectionView,
  SessionProjectionsArgs,
  activeModelOptionKey,
  buildSelectModelArgs,
  effectiveModelChoice,
  emptyModelCatalog,
  emptyModelSelection,
  modelChoiceLabel,
  modelSelectOptions,
  parseModelCatalog,
  parseModelSelectionProjection,
  parseSelectModelValue,
} from '../core/composer/composer-model';
import {
  PresetRoster,
  PresetSelectArgs,
  PresetSelectOption,
  PresetStateView,
  buildSelectPresetArgs,
  effectivePresetId,
  emptyPresetRoster,
  emptyPresetState,
  findPresetRow,
  parsePresetRoster,
  parsePresetStateProjection,
  parseSelectPresetValue,
  presetLabel,
  presetLockText,
  presetOptionDisabled,
  presetRowDetail,
  presetSelectOptions,
  presetStateValueText,
} from '../core/composer/composer-preset';
import {
  ComposerQueueItem,
  ComposerQueueRemoveArgs,
  ComposerQueueStateArgs,
  buildQueueRemoveArgs,
  buildQueueSteerArgs,
  buildQueueStateArgs,
  canSteerQueueItem,
  parseComposerQueueState,
  parseQueueSteerAccepted,
  queueRemoveReceiptConfirmsAccepted,
  queueCountText,
  queueItemAccessibilityText,
  queueItemPreview,
  queuePlacementLabel,
} from '../core/composer/composer-queue';
import {
  AttachmentCheck,
  AttachmentDraft,
  AttachmentDraftState,
  AttachmentFailureView,
  ComposerContentPromptArgs,
  ImageBatchCandidate,
  ImageLimitsView,
  ImageMediaType,
  PromptContentPart,
  PromptFilePart,
  UploadOutcome,
  addUploadingDraft,
  attachmentDisplayName,
  attachmentInvalidReasonFromDetails,
  attachmentNameFromUri,
  beginSendingDrafts,
  buildPromptArgsWithContent,
  buildPromptContentParts,
  buildReceiptContentParts,
  describeAttachmentRpcFailure,
  emptyAttachmentDraftState,
  findAttachmentDraft,
  imageMediaTypeForName,
  imageSizeText,
  isPromptContentSubmittable,
  markDraftUploadFailed,
  markDraftUploadReady,
  markAllUploadingDraftsFailed,
  parseBinaryUploadResponse,
  parseImageLimitsProjection,
  removeAttachmentDraft,
  resetRejectedDrafts,
  resetUploadFailedDraft,
  settleDraftsAccepted,
  settleDraftsRejected,
  settleDraftsUncertain,
  sniffImageMediaType,
  validateFileCandidate,
  validateImageBatch,
  validateImageCandidate,
} from '../core/composer/composer-attachments';
import {
  ATTACHMENT_ONLY_SENT_TEXT,
  LOCAL_FILE_MAX_BYTES,
  LOCAL_FILE_MAX_DRAFTS,
  LOCAL_FILE_READ_CHUNK_BYTES,
  LOCAL_FILE_TOTAL_MAX_BYTES,
  SessionImageLimits,
  attachmentAddBlockReason,
  attachmentDraftCanRetry,
  attachmentDraftKindLabel,
  attachmentDraftRenderKey,
  attachmentDraftSizeText,
  attachmentDraftStatusLabel,
  attachmentDraftsForSession,
  attachmentDraftsOfKind,
  attachmentReadyIds,
  attachmentSendBlockReason,
  attachmentUploadRemoveNotice,
  imageLimitsEntryFor,
  imageLimitsReadApplied,
  imageLimitsReadFailed,
  imageLimitsReadStarted,
  localFileAddBlockReason,
} from '../core/composer/composer-attachment-ui';
import {
  SessionBrowserGroup,
  SessionBrowserView,
  buildSessionBrowser,
  normalizeStatusFilter,
  sessionDisplayPath,
  sessionStatusFilterLabel,
  sessionTitleOf,
  toggleKey,
} from '../core/sessions/session-browser';
import {
  buildOfficialProjectBrowser,
  isHostProjectGroupKey,
} from '../core/sessions/session-project-tree';
import {
  RECENT_PAGE_SIZE,
  RecentBrowserView,
  buildRecentBrowser,
  filterSidebarSessions,
  recentRowRenderKey,
} from '../core/sessions/session-recent';
import {
  ConnectionDetailView,
  buildConnectionDetail,
} from '../core/connection/connection-detail';
import {
  SessionCreateArgs,
  buildSessionCreateArgs,
  buildWorkspaceSessionCreateArgs,
  classifyCreateReadback,
  findSessionById,
  parseSessionCreateValue,
  shortSessionId,
} from '../core/sessions/session-create';
import {
  buildSessionRenameArgs,
  canSubmitRename,
  classifyRenameReadback,
  describeRenameFailure,
  parseSessionRenameValue,
} from '../core/sessions/session-rename';
import {
  ArchiveReadback,
  ArchivedPartition,
  WorkspaceFollowApply,
  WorkspaceFollowState,
  WorkspaceProjectSummary,
  applyWorkspaceFollowFrame,
  archiveEndpointFor,
  buildArchiveSessionArgs,
  classifyArchiveReadback,
  describeArchiveFailure,
  emptyWorkspaceFollowState,
  parseArchiveValue,
  partitionSessionsByArchived,
} from '../core/sessions/session-archive';
import {
  WorkspaceAdminOp,
  WorkspaceAdminReadback,
  WorkspaceAdminTarget,
  WorkspaceMovePlan,
  WorkspaceRenameCheck,
  buildWorkspaceCreateArgs,
  buildWorkspaceDeleteArgs,
  buildWorkspaceInsertBeforeArgs,
  buildWorkspaceRenameArgs,
  canOpenWorkspaceCreate,
  classifyWorkspaceReadback,
  describeWorkspaceAdminFailure,
  parseWorkspaceCreateValue,
  parseWorkspaceDeleteValue,
  parseWorkspaceOrderValue,
  parseWorkspaceValue,
  planWorkspaceMove,
  workspaceCreatePathInputError,
  workspaceRenameInputCheck,
  workspaceTreeIsOfficial,
} from '../core/workspaces/workspace-admin';
import {
  WorkspaceReorderPlan,
  WorkspaceReorderSlot,
  planWorkspaceReorder,
  workspaceReorderTargetIndex,
} from '../core/workspaces/workspace-reorder';

const DOMAIN: number = 0xD5A0;
const TAG: string = 'DshRemoteNative';
const AUTO_REPAIR_DELAY_MS: number = 1400;
/** Render a bounded slice of each expanded sidebar group; "load more" grows it lazily. */
const SIDEBAR_PAGE_SIZE: number = 30;
/**
 * Native history page size in appended user/assistant messages (contract
 * maxMessages). The old 6-message page made a 1000-message conversation need
 * about 157 explicit "load older" taps; 120 keeps a bounded page while making
 * long histories practical on device.
 */
const HISTORY_PAGE_SIZE: number = 120;
/** P2-03 starting point: coalesce assistant-stream UI commits (30-60ms window). */
const LIVE_FLUSH_MS: number = 45;

interface ConvFollowAddress {
  readonly kind: string;
  readonly sessionId: string;
}

interface ConvFollowRequest {
  readonly address: ConvFollowAddress;
  readonly activate: boolean;
  readonly assistantStream: boolean;
}

interface ConvFollowArgs {
  readonly request: ConvFollowRequest;
}

interface ConvFollowFrameShape {
  readonly type?: string;
}

interface ConvFollowValueShape {
  readonly type?: string;
  readonly frame?: ConvFollowFrameShape;
}

/** Screen band of one Host project group while a sidebar drag is in flight. */
interface SidebarProjectArea {
  readonly workspaceId: string;
  readonly top: number;
  readonly bottom: number;
}

/** One in-flight raw image upload, owned by a draft id and origin session. */
interface AttachmentUploadHandle {
  readonly draftId: string;
  readonly sessionId: string;
  readonly token: NativeHttpCancelToken;
  active: boolean;
}

/** Retryable original bytes; dropped on upload-ready/accepted/removal. */
interface AttachmentUploadSource {
  readonly draftId: string;
  readonly bytes: Uint8Array;
}

/** Maps a prompt requestId to the attachment ids sent with that attempt. */
interface AttachmentSendAttempt {
  readonly sessionId: string;
  readonly requestId: string;
  readonly ids: string[];
}
/** One auxiliary logical mux stream that observes a timed user question. */
interface InteractionAuxStream {
  readonly streamId: string;
  readonly eventId: string;
  readonly agentId: string;
  /** wait (attachWait claim) | timeout (watchTimeout observer) */
  readonly kind: string;
  /** wait.callId for `wait`, timeout.id for `timeout`. */
  readonly targetId: string;
}

interface UserQuestionsWaitArgs {
  readonly agentId: string;
  readonly callId: string;
}

interface UserQuestionsTimeoutArgs {
  readonly agentId: string;
  readonly id: string;
}

interface UserQuestionsAnswerArgs {
  readonly agentId: string;
  readonly callId: string;
  readonly answer: RemoteQuestionAnswerValue;
}

/** Page-local "last read-only check" stamp for an unconfirmed restored send. */
interface ComposerUnconfirmedCheck {
  readonly sessionId: string;
  readonly at: number;
}

/** One resolved, ready-to-paint run of terminal text (same SGR style). */
interface TerminalPaintSpan {
  readonly text: string;
  readonly fg: string;
  readonly bg: string;
  readonly bold: boolean;
  readonly italic: boolean;
  readonly underline: boolean;
  readonly strikethrough: boolean;
}

/** One terminal row as plain text plus resolved paint spans. */
interface TerminalPaintLine {
  readonly text: string;
  readonly spans: TerminalPaintSpan[];
}

const USER_QUESTIONS_PROJECTION_DELAY_MS: number = 300;
/**
 * P0-03/P0-04 native workspace: proves the native data path end to end
 * (protected credential → HEAD / → read-only session/list) and renders the
 * read-only session list and history (session/events pages) without loading
 * any Web page or WebView. No write RPC is offered here.
 *
 * The page receives only credential-free props and callbacks. The credential
 * is read by NativeSessionSdk from the protected store keyed by exact origin.
 */
@Component
export struct NativeWorkspacePage {
  @Prop authority: string = '';
  @Prop origin: string = '';
  @Prop loginTag: string = '';
  @Prop generation: number = 0;
  @Prop reduceMotion: boolean = false;
  @Prop safeTop: number = 0;
  @Prop safeBottom: number = 0;
  backController: NativeBackController = new NativeBackController();
  // P2-04b: explicit opt-in stored in app preferences; off by default.
  @Prop draftsSaveLocal: boolean = false;
  // P1-05: EntryAbility publishes the shared foreground tick on BOTH
  // onForeground and onBackground; the boolean disambiguates the direction.
  // Do not rename: RecoveryProbeView polls the same AppStorage keys (P0-07).
  @StorageProp('appForegroundTick') @Watch('onAppForegroundTick') appForegroundTick: number = 0;
  // P1-05: EntryAbility publishes Configuration.fontSizeScale after applying
  // AppScope's configuration.json followSystem setting.
  @StorageProp('fontSizeScale') fontSizeScale: number = 1;

  onBack: () => void = () => {};
  onOpenSettings: () => void = () => {};
  onNeedPair: () => void = () => {};
  onSetDraftsSaveLocal: (value: boolean) => void = (value: boolean) => {};

  @State phase: string = 'idle';
  @State message: string = '';
  @State probing: boolean = false;
  @State credentialFound: boolean = false;
  @State credentialPersisted: boolean = false;
  @State headStatus: number = 0;
  @State rpcStatus: number = 0;
  @State rpcOk: boolean = false;
  @State sessionCount: number = 0;
  @State sessionIds: string[] = [];
  @State errorCode: string = '';
  @State elapsedMs: number = 0;
  @State faultMode: string = 'none';
  @State showDevTools: boolean = false;
  @State screen: string = 'check';
  /** P1-02 adaptive shell: measured content width in vp. */
  @State shellWidth: number = 440;
  @State drawerOpen: boolean = false;
  @State showStream: boolean = false;
  @State streamTargetId: string = '';
  @State showRun: boolean = false;
  @State runCwd: string = '';
  @State showRecovery: boolean = false;
  @State recoveryCwd: string = '';

  // P0-04 read-only session list
  @State sessions: SessionSummary[] = [];
  @State listLoading: boolean = false;
  @State listLoaded: boolean = false;
  @State listError: string = '';
  @State listElapsedMs: number = 0;
  @State listFetchedAt: number = 0;
  @State listVersion: number = 0;
  // P1-03a/04a/05a: local-only list workbench preferences and query.
  @State sessionQuery: string = '';
  @State sessionFilter: string = 'all';
  @State collapsedProjects: string[] = [];
  @State pinnedProjects: string[] = [];
  @State sessionViewMode: string = 'tree'; // tree | recent (local preference)
  /** DSH Web 侧栏同款视图选项：分组方式 / 排序方式 / 归档筛选。 */
  @State sessionGroupBy: string = 'workspace'; // workspace | workspace-tree | flat
  @State sessionOrderBy: string = 'updated'; // manual | updated
  @State archiveFilter: string = 'hide'; // hide | show | only
  @State viewMenuOpen: boolean = false;
  @State sidebarSearchOpen: boolean = false;
  @State sidebarVisibleCap: number = SIDEBAR_PAGE_SIZE;
  @State recentVisibleLimit: number = RECENT_PAGE_SIZE;
  // 自动化任务（Host schedule/catalog 只读视图）
  @State tasks: ScheduleTaskView[] = [];
  @State tasksLoading: boolean = false;
  @State tasksLoaded: boolean = false;
  @State tasksError: string = '';
  @State tasksFetchedAt: number = 0;
  @State tasksFilter: string = 'all'; // all | active | paused | ended
  @State taskDetailId: string = '';
  private tasksToken: number = 0;
  // 会话内右侧栏：文件浏览、本轮改动、任务时间线与终端
  @State rightPaneOpen: boolean = false;
  @State rightPaneTab: string = 'files'; // files | changes | tasks | terminal
  @State rightPaneFullscreen: boolean = false;
  @State rightFiles: WorkspaceFileEntry[] = [];
  @State rightFilesPath: string = '';
  @State rightFilesLoading: boolean = false;
  @State rightFilesLoaded: boolean = false;
  @State rightFilesError: string = '';
  @State rightFilesTruncated: boolean = false;
  @State rightFilesSession: string = '';
  @State rightFilePreviewOpen: boolean = false;
  @State rightFilePreviewPath: string = '';
  @State rightFilePreviewText: string = '';
  @State rightFilePreviewLines: number = 0;
  @State rightFilePreviewEof: boolean = true;
  @State rightFilePreviewBytes: number = 0;
  @State rightFilePreviewAbs: string = '';
  @State rightFilePreviewLoading: boolean = false;
  @State rightFilePreviewMoreLoading: boolean = false;
  @State rightFilePreviewError: string = '';
  @State rightFilePreviewReturn: string = 'files'; // files | changes
  @State rightFileNextOffset: number = 1;
  private rightFilesToken: number = 0;
  private rightFilePreviewToken: number = 0;
  // 对话内「已编辑 N 个文件」与右侧栏改动详情（workspace/changes + HTTP 只读路由）
  @State changeCards: WorkspaceChangeCard[] = [];
  private changeCardToken: number = 0;
  private changeCardRequests: string[] = [];
  @State rightChangeSeq: number = -1;
  @State rightChangeFileIndex: number = 0;
  @State rightChangeDiff: WorkspaceFileDiff | null = null;
  @State rightChangeDiffLoading: boolean = false;
  @State rightChangeDiffError: string = '';
  @State rightChangeDiffMissing: boolean = false;
  private rightChangeDiffToken: number = 0;
  // 终端：terminal/* unary RPC + terminal/attach mux stream + 本地 ANSI 屏幕
  @State termState: string = 'off'; // off | connecting | ready | exited | error
  @State termId: string = '';
  @State termTitle: string = '';
  @State termWritable: boolean = false;
  @State termLineViews: TerminalPaintLine[] = [];
  @State termError: string = '';
  @State termInput: string = '';
  @State termBusy: boolean = false;
  @State termMeta: string = '';
  private termMux: NativeMuxClient | null = null;
  private termStreamId: string = '';
  private termSessionId: string = '';
  private termReplacingId: string = '';
  private termToken: number = 0;
  private termSeq: number = 0;
  private termCols: number = 48;
  private termRows: number = 24;
  private termScreen: TerminalScreen | null = null;
  private termFlushTimer: number = -1;
  private termScroller: Scroller = new Scroller();
  // 当前会话任务时间线（只读，来自 session/projections 的 timeline 投影）。
  @State timelineTrees: TimelineTree[] = [];
  @State timelineActiveTreeId: string = '';
  @State timelineReports: TimelineReport[] = [];
  @State timelineAnnotationCount: number = 0;
  @State timelineProjectionError: string = '';
  @State timelineLoading: boolean = false;
  @State timelineLoaded: boolean = false;
  @State timelineError: string = '';
  @State timelineFetchedAt: number = 0;
  @State timelineNowMs: number = Date.now();
  @State timelineTab: string = 'tasks'; // tasks | reports
  @State timelineFilter: string = 'all'; // all | active
  @State timelineExpandedTaskId: string = '';
  @State timelineExpandedReportId: string = '';
  @State timelineReportsCap: number = 20;
  @State timelineEtaHintOpen: boolean = false;
  private timelineToken: number = 0;
  private timelineSessionId: string = '';
  private timelineClockTimer: number = -1;
  private timelineRefreshTimer: number = -1;
  // 启动/抽屉加速：复用 probe 的 session/list；侧栏默认只展开当前会话所在分组。
  private probeSessionCache: SessionSummary[] | null = null;
  private autoOpenOnLoad: boolean = false;
  private sidebarDefaultsSignature: string = '';
  private tasksReturnScreen: string = 'list';
  private tasksReturnSessionId: string = '';
  private sidebarScroller: Scroller = new Scroller();
  // P1-03b/04b: create a real session in a cwd project and verify its readback.
  @State createPhase: string = 'idle'; // idle | creating | success | error | uncertain
  @State createBusy: boolean = false;
  @State createTargetKey: string = '';
  @State createTargetName: string = '';
  @State createMessage: string = '';
  @State createdSessionId: string = '';
  @State createdTitle: string = '';
  @State createdCwd: string = '';
  @State createdMembershipVerified: boolean = false;
  private pendingCreateId: string = '';
  private pendingCreateCwd: string = '';
  private pendingCreateName: string = '';
  private pendingCreateKey: string = '';
  private pendingCreateWorkspaceId: string = '';
  private createStartedAt: number = 0;

  // P1-04c: long-press session action menu and rename with session/list readback.
  @State sessionMenuOpen: boolean = false;
  @State sessionMenuId: string = '';
  @State sessionMenuTitle: string = '';
  @State sessionMenuRawTitle: string = '';
  @State sessionMenuGroup: string = '';
  @State sessionMenuCwd: string = '';
  @State renameOpen: boolean = false;
  @State renameInput: string = '';
  @State renameBusy: boolean = false;
  @State renamePhase: string = 'idle'; // idle | submitting | readback | success | rejected | uncertain | mismatch | missing
  @State renameError: string = '';
  @State renameMessage: string = '';
  @State renameTargetId: string = '';
  @State renameTargetTitle: string = '';
  @State renameTargetCwd: string = '';
  @State renamedSeq: number = -1;
  @State renameNoticeSessionId: string = '';
  @State renameNoticeMessage: string = '';
  private pendingRenameId: string = '';
  private pendingRenameTitle: string = '';
  private renameStartedAt: number = 0;

  // P1-04d: archive/restore (workspace/follow archived set + one write RPC +
  // fresh workspace/follow baseline readback). The default view hides archived
  // rows; the archived view is a local view over the same session/list snapshot.
  @State archivedIds: string[] = [];
  @State showArchived: boolean = false;
  /** archiveFilter === 'show'：已归档与普通会话一起展示。 */
  @State showArchivedMixed: boolean = false;
  @State wsFollowState: string = 'off'; // off | connecting | ready | error
  @State wsItems: WorkspaceProjectSummary[] = [];
  @State wsPinnedIds: string[] = [];
  @State wsTreeRev: number = 0;
  @State sessionMenuArchived: boolean = false;
  @State archiveOpen: boolean = false;
  @State archiveBusy: boolean = false;
  @State archivePhase: string = 'idle'; // idle | submitting | readback | success | rejected | uncertain | mismatch | missing
  @State archiveError: string = '';
  @State archiveMessage: string = '';
  @State archiveTargetId: string = '';
  @State archiveTargetTitle: string = '';
  @State archiveTargetCwd: string = '';
  @State archiveDesiredArchived: boolean = true;
  @State archiveNoticeSessionId: string = '';
  @State archiveNoticeMessage: string = '';
  @State archiveNoticeArchived: boolean = true;
  @State archiveNoticeCount: number = 0;
  private wsMux: NativeMuxClient | null = null;
  private wsFollowId: string = '';
  private wsToken: number = 0;
  private wsFollow: WorkspaceFollowState = emptyWorkspaceFollowState();
  private archiveStartedAt: number = 0;

  // P1-03d: Host project administration (create/rename/order/delete +
  // fresh workspace/follow baseline readback). One explicit write per action;
  // no optimistic mutation and no automatic retry on rejection/uncertainty.
  @State projectMenuOpen: boolean = false;
  @State projectMenuWorkspaceId: string = '';
  @State projectAdminOpen: boolean = false;
  @State connectionDetailOpen: boolean = false;
  @State projectAdminOp: string = 'create';
  @State projectAdminBusy: boolean = false;
  @State projectAdminPhase: string = 'idle';
  @State projectAdminError: string = '';
  @State projectAdminMessage: string = '';
  @State projectAdminInput: string = '';
  @State projectAdminWorkspaceId: string = '';
  @State projectAdminName: string = '';
  @State projectAdminPath: string = '';
  @State projectAdminCreated: boolean = false;
  @State projectAdminExpectedOrder: string[] = [];
  @State projectAdminBeforeId: string = '';
  @State projectAdminMemberCount: number = 0;
  @State projectNoticeMessage: string = '';
  private projectAdminStartedAt: number = 0;
  private projectAdminPendingWorkspaceId: string = '';
  private projectAdminPendingTitle: string = '';
  private projectAdminPendingPath: string = '';
  private projectAdminPendingCreated: boolean = false;
  private projectAdminPendingExpectedOrder: string[] = [];
  private projectAdminPendingDelete: boolean = false;
  // Long-press drag reorder in the Host project tree (pure plan in
  // workspace-reorder.ts; one workspace/insertBefore write + follow readback).
  @State projectDragActive: boolean = false;
  @State projectDragId: string = '';
  @State projectDragTargetId: string = '';
  @State projectDragOffsetY: number = 0;
  private projectDragStartY: number = 0;
  private projectPanActive: boolean = false;
  private projectGroupAreas: SidebarProjectArea[] = [];

  // P0-04 read-only history (session/events)
  @State historySessionId: string = '';
  @State historyTitle: string = '';
  @State historyCwd: string = '';
  @State historyLoading: boolean = false;
  @State historyLoaded: boolean = false;
  @State historyError: string = '';
  @State historyErrorKind: string = '';
  @State historyEntries: HistoryEntry[] = [];
  @State historyEventCount: number = 0;
  @State historyUserCount: number = 0;
  @State historyAssistantCount: number = 0;
  @State historyToolCount: number = 0;
  @State historyErrorCount: number = 0;
  @State historyHiddenCount: number = 0;
  @State historyHasMore: boolean = false;
  @State historyPages: number = 0;
  @State historyElapsedMs: number = 0;
  @State historyOlderLoading: boolean = false;
  @State historyOlderError: string = '';
  @State historyVersion: number = 0;
  // P1-05 foreground anchor fix: bumped when a full loadHistory() replaced
  // historyEntries. ConversationView watches it and re-applies the reader's
  // reading intent (bottom/auto-follow, pinned anchor, or pending anchor).
  @State historyReloadVersion: number = 0;

  // P2 (pull-forward): live conversation reader (session/follow + assistant-stream)
  @State convLiveState: string = 'off';
  @State convStreaming: boolean = false;
  @State convStreamingText: string = '';
  @State convStreamingReasoning: string = '';
  @State convTick: number = 0;
  // P2-04a: native text composer (send / stop / per-session drafts).
  // P2-04 pending fix: send/stop pending state is per session and lives in
  // composerPending (pure reducers in core/composer/composer-pending). Never
  // reset it on openHistory/backToList/loadHistory/follow reconnect/resync;
  // derive the visible session's phase/error/stop via composerStateFor().
  @State composerDraft: string = '';
  @State composerPending: ComposerPendingMap = emptyComposerPendingMap();
  // MF-2 D1 disposed residual: requestIds already handed to the prompt RPC
  // dispatch. Only still-posting entries absent from this list are certainly
  // unsent and may become failed when the page disappears; dispatched ones
  // stay conservative because an outcome can still be in flight.
  private dispatchedComposerRequestIds: string[] = [];
  @State composerTurnRunning: boolean = false;
  // Page-local transient confirmation banner (e.g. rpcId reconcile note).
  @State composerNotice: string = '';
  // P2-04 IME: ArkUI reports previewText while a candidate composition is in
  // flight. A preview is not yet committed text, so it must never be sent.
  @State composerImePreviewActive: boolean = false;
  // MF-2: restored send guards show when the page last checked the loaded
  // history window (not a claim about the whole session or Host truth).
  @State composerUnconfirmedChecks: ComposerUnconfirmedCheck[] = [];
  private composerSendShortcutAt: number = 0;
  // P2-04 draft-save truth: single source for the opt-in enable flag and the
  // save/load/clear footer truth (pure reducers in
  // core/composer/composer-draft-save). "已加密保存本机" is only produced by
  // composerDraftSaveFooterText(state) for the saved phase of the current
  // revision, and is overridden when the acknowledged bounded payload does
  // not actually contain the visible draft.
  @State draftSaveState: ComposerDraftSaveState = emptyComposerDraftSaveState();
  // P2-04c: Host-capability model + reasoning picker (models/catalog / selectModel).
  @State modelPickerOpen: boolean = false;
  @State modelCatalog: ModelCatalog = emptyModelCatalog();
  @State modelCatalogLoaded: boolean = false;
  @State modelCatalogLoading: boolean = false;
  @State modelCatalogError: string = '';
  @State modelChoiceLabel: string = '选择模型';
  @State modelActiveKey: string = '';
  @State modelRecorded: boolean = false;
  @State modelReadState: string = 'idle';
  @State modelSelectingKey: string = '';
  @State modelSelectError: string = '';
  @State modelNote: string = '';
  private modelView: ModelSelectionView = emptyModelSelection();
  private modelSelectionToken: number = 0;
  private modelCatalogToken: number = 0;
  // P2-04d: Host-capability Agent Preset picker (agentPresets/list + select).
  @State presetPickerOpen: boolean = false;
  @State presetRoster: PresetRoster = emptyPresetRoster();
  @State presetLoaded: boolean = false;
  @State presetLoading: boolean = false;
  @State presetError: string = '';
  @State presetLabel: string = '选择 Preset';
  @State presetCurrent: string = '';
  @State presetSelectable: boolean = false;
  @State presetSelectableKnown: boolean = false;
  @State presetReadState: string = 'idle';
  @State presetSelectingId: string = '';
  @State presetSelectError: string = '';
  @State presetNote: string = '';
  private presetView: PresetStateView = emptyPresetState();
  private presetStateToken: number = 0;
  private presetRosterToken: number = 0;
  private presetSelectionToken: number = 0;
  // P2-04e: Composer run-time queue (session/prompt queue + session/state + updateQueue remove).
  @State composerQueueItems: ComposerQueueItem[] = [];
  @State composerQueueOtherCount: number = 0;
  @State composerQueueError: string = '';
  @State composerQueueNote: string = '';
  @State composerQueueRemovingId: string = '';
  @State composerQueueSteeringId: string = '';
  private composerQueueToken: number = 0;
  private composerQueueSteerToken: number = 0;
  private composerQueueRemoveToken: number = 0;
  private composerQueueRefreshTimer: number = -1;
  private composerLastRunningForQueue: boolean = false;
  // MF-2 D2 bridge: this page listening registration (0 = none) and the
  // loginTag captured at registration so dispose unregisters the exact entry.
  private queueRemovalListenerId: number = 0;
  private queueRemovalListenerLoginTag: string = '';
  private composerDrafts: ComposerJournalDraft[] = [];
  private draftStore: ComposerDraftStore = new ComposerDraftStore();
  private draftSaveTimer: number = -1;
  private draftLoadToken: number = 0;
  // MF-2 F3: sessions whose text was explicitly edited to empty while an
  // opt-in journal load was pending. An empty edit removes the draft record
  // from composerDrafts, so the load merge must suppress that session loaded
  // base record (otherwise the old text is restored into the empty composer).
  // Reset once a successful load has merged this state.
  private draftLoadClearedSessions: string[] = [];
  // Bumped by toggle-off/on, explicit clear and load completion. A send that
  // began its marker save before any of those must not issue its RPC after
  // the awaiting save resolves (the vault/guard may now belong to a different
  // local state).
  private draftSafetyEpoch: number = 0;
  // Set when the opt-in vault could not be read/parsed. While true, edits must
  // not overwrite a vault that may contain guards we failed to read and sends
  // stay blocked. Only a storage-confirmed user clear releases this block,
  // with an explicit warning that old sends may still have reached the Host.
  private draftLoadUnsafe: boolean = false;
  // MF-2 D1: while the send saveJournal(marker snapshot) is unresolved, a
  // flush snapshot captured from posting state must not be queued behind it:
  // if the marker save returns false/rejects, that snapshot would still write
  // the marker for a request that was never dispatched. Ordinary flushes are
  // deferred and rebuilt from the post-settlement state once the barrier is
  // empty (pure transitions in composer-draft-save.ts).
  private draftFlushBarrier: ComposerDraftFlushBarrier = emptyComposerDraftFlushBarrier();
  // Serialized payload of the last save acknowledged for the current revision
  // ('' unless draftSaveState.savePhase === 'saved'). Used to verify that the
  // bounded snapshot actually kept the currently visible draft.
  private draftSavedPayload: string = '';
  // P2-04 attachments: per-session file/image drafts, per-session Host
  // imageLimits, and page-local upload/send attempt bookkeeping (never persisted).
  @State attachmentDrafts: AttachmentDraftState = emptyAttachmentDraftState();
  @State attachmentLimits: SessionImageLimits[] = [];
  @State attachmentNotice: string = '';
  @State attachmentPicking: boolean = false;
  @State attachmentFilePicking: boolean = false;
  private attachmentPickToken: number = 0;
  private attachmentLimitToken: number = 0;
  private attachmentUploads: AttachmentUploadHandle[] = [];
  private attachmentSources: AttachmentUploadSource[] = [];
  private attachmentAttempts: AttachmentSendAttempt[] = [];
  private convMux: NativeMuxClient | null = null;
  private convFollowId: string = '';
  private convFollow: FollowStreamState = createFollowState();
  private convFollowSessionId: string = '';
  private convToken: number = 0;
  private convFlushTimer: number = -1;
  private convStreamingPlain: boolean = false;
  private convMergedFirstSeq: number = -1;
  private convMergedLastSeq: number = -1;
  private convMergedCount: number = -1;
  // P2-05d: page-level `$events` interaction channel (approval + questions).
  // Kept for the whole page (list + history); switching sessions never
  // restarts it. `remoteEventState`: off | connecting | ready | error.
  @State remoteEventState: string = 'off';
  @State remoteEventMessage: string = '';
  @State remoteInteractions: RemoteInteractionEntry[] = [];
  private eventsMux: NativeMuxClient | null = null;
  private eventsStreamId: string = '';
  private eventsToken: number = 0;
  private eventsClientId: string = '';
  private eventsOrder: number = 0;
  // P2-06 T4: automatic read-channel reconnect. The machine is pure/testable
  // (core/protocol/read-reconnect.ts); the page only owns the timer/UI mirror.
  @State readReconnectPhase: string = 'idle';
  @State readReconnectAttempt: number = 0;
  @State readReconnectDelayMs: number = 0;
  private readReconnect: ReadReconnectMachine = new ReadReconnectMachine();
  private readReconnectTimer: number = -1;
  private readRecoveredDismissTimer: number = -1;
  private readRecoveryReadbackCount: number = 0;
  // P2-05 timed / continued user questions: local timer/claim bookkeeping and
  // the authoritative `session/projections` continued-question view.
  @State continuedQuestions: ContinuedQuestionEntry[] = [];
  @State continuedNotice: string = '';
  private interactionAuxStreams: InteractionAuxStream[] = [];
  private interactionAuxSeq: number = 0;
  private interactionTickTimer: number = -1;
  private interactionHoldPending: string[] = [];
  private userQuestionsProjectionToken: number = 0;
  private userQuestionsProjectionTimer: number = -1;

  private sdk: NativeSessionSdk | null = null;
  private attempt: number = 0;
  private disposed: boolean = false;
  private repairTimer: number = -1;
  private listToken: number = 0;
  private historyToken: number = 0;
  private historyRecords: SessionEventRecord[] = [];
  private historyThroughSeq: number = -1;
  private historyStartedAt: number = 0;
  // P1-05: reading anchors persist per sessionId for this page instance (not
  // across cold starts) and survive list <-> history navigation / re-mounts.
  private readingAnchors: ReadingAnchorStoreEntry[] = [];
  private foregroundSeenTick: number = -1;
  private foregroundResyncTick: number = -1;

  aboutToAppear(): void {
    this.foregroundSeenTick = this.appForegroundTick;
    this.sdk = new NativeSessionSdk(this.origin);
    this.backController.setHandler(() => this.handleNativeBack());
    // MF-2: a same-process page remount gets the previous page's guards from
    // memory only (no new disk writes, especially when local saving is off).
    // Every in-flight/accepted/uncertain send becomes unconfirmed; it is never
    // restored as a directly sendable ordinary draft.
    this.restoreRememberedComposerState();
    this.attachComposerQueueRemovalListener();
    // A Host-confirmed removal recorded while no page was listening (or by a
    // disposed page) is applied to the recalled guard before the opt-in load.
    drainComposerQueueRemovals(this.loginTag);
    if (this.draftsSaveLocal) {
      // A stored opt-in starts in pending+loading: nothing was acknowledged
      // for this page instance yet, so the footer must not claim "saved".
      this.draftSaveState = enableDraftSave(this.draftSaveState);
      this.loadPersistedComposerDrafts();
    }
    this.runProbe('none');
  }

  private newDraftVersion(): string {
    return util.generateRandomUUID(false);
  }

  private unconfirmedSendError(hadAttachments: boolean): string {
    let text: string = '发送结果待确认：本机保存了原请求，但尚未在已加载历史中看到对应的人类消息；'
      + '未确认前不会重发，改字、切页或超时也不会解锁。请刷新或打开该会话核对，也可到电脑端查看。';
    if (hadAttachments) {
      text += ' 原尝试含附件，但本机没有保存附件内容，无法恢复或重发该附件。';
    }
    return text;
  }

  private rememberComposerState(): void {
    rememberComposerMemory(
      this.loginTag, this.composerDrafts, this.composerPending, this.draftLoadClearedSessions);
  }

  private restoreRememberedComposerState(): void {
    const snapshot = recallComposerMemory(this.loginTag);
    if (snapshot === null) {
      return;
    }
    this.composerDrafts = snapshot.drafts;
    this.composerPending = rehydrateComposerPendingForMount(
      snapshot.pending, this.unconfirmedSendError(false), this.unconfirmedSendError(true));
    // Carry the edit-to-empty tombstones across the remount so the new page
    // load still suppresses the old vault record for those sessions.
    this.draftLoadClearedSessions = snapshot.clearedSessions;
  }

  /**
   * MF-2 D2: listen for Host-confirmed queue removals recorded in process
   * memory by a disposed page or a page that is no longer here. The closure
   * re-checks this live page identity before releasing; a disposed page returns
   * false without touching its dead map or flushing stale state.
   */
  private attachComposerQueueRemovalListener(): void {
    this.detachComposerQueueRemovalListener();
    const listenerLoginTag: string = this.loginTag;
    const listenerId: number = registerComposerQueueRemovalListener(
      listenerLoginTag,
      (sessionId: string, rpcId: string): boolean => {
        if (this.disposed || this.loginTag !== listenerLoginTag) {
          return false;
        }
        return this.releaseQueueGuardAfterConfirmedRemoval(sessionId, rpcId);
      });
    this.queueRemovalListenerId = listenerId;
    this.queueRemovalListenerLoginTag = listenerId > 0 ? listenerLoginTag : '';
  }

  private detachComposerQueueRemovalListener(): void {
    if (this.queueRemovalListenerId > 0) {
      unregisterComposerQueueRemovalListener(
        this.queueRemovalListenerLoginTag, this.queueRemovalListenerId);
      this.queueRemovalListenerId = 0;
      this.queueRemovalListenerLoginTag = '';
    }
  }

  /** Build the disk-only journal: failed/idle sends are definitely not pending. */
  private buildComposerJournal(
    drafts: ComposerJournalDraft[],
    pending: ComposerPendingMap,
  ): ComposerJournalState {
    const sends: ComposerJournalSend[] = [];
    for (let i: number = 0; i < pending.length; i++) {
      const entry: ComposerSessionPending = pending[i];
      if (entry.requestId.length === 0 || entry.draftVersion.length === 0) {
        continue;
      }
      if (!isDurableSendPhase(entry.phase)) {
        continue;
      }
      sends.push({
        sessionId: entry.sessionId,
        requestId: entry.requestId,
        attempt: entry.attempt,
        draftVersion: entry.draftVersion,
        queued: entry.queued,
        hadAttachments: entry.hadAttachments,
      });
    }
    return { drafts: drafts, sends: sends };
  }

  private persistedComposerJournal(): ComposerJournalState {
    return this.buildComposerJournal(this.composerDrafts, this.composerPending);
  }

  private restorePersistedSendGuards(sends: ComposerJournalSend[]): void {
    for (let i: number = 0; i < sends.length; i++) {
      const send: ComposerJournalSend = sends[i];
      const current: ComposerSessionPending = composerStateFor(this.composerPending, send.sessionId);
      if (current.phase !== 'idle') {
        continue;
      }
      let sentText: string = '';
      const draft: ComposerJournalDraft | null =
        composerJournalDraftFor(this.composerDrafts, send.sessionId);
      if (draft !== null && draft.version === send.draftVersion) {
        sentText = draft.text;
      }
      this.composerPending = restoreUnconfirmedSend(
        this.composerPending, send, sentText, this.unconfirmedSendError(send.hadAttachments));
    }
  }

  /**
   * A memory idle entry at the same or newer attempt means this process
   * already consumed/reconciled that persisted send. If a cleanup save failed,
   * the old vault can still contain both the send marker and its bound draft;
   * drop that consumed draft version instead of reviving old text beside an
   * idle (apparently sendable) guard. A non-idle live attempt also supersedes
   * a strictly older persisted attempt, or the same attempt with another bound
   * draft version; its old bound draft must not come back beside the newer
   * guard and become sendable after that guard reconciles to idle. A newer
   * edited version in memory is never touched here (only loaded drafts are).
   */
  private dropConsumedPersistedDrafts(
    drafts: ComposerJournalDraft[],
    sends: ComposerJournalSend[],
  ): ComposerJournalDraft[] {
    let next: ComposerJournalDraft[] = drafts;
    for (let i: number = 0; i < sends.length; i++) {
      if (isConsumedJournalSendInMemory(this.composerPending, sends[i].sessionId, sends[i].attempt)
        || isSupersededJournalSendInMemory(
          this.composerPending, sends[i].sessionId, sends[i].attempt, sends[i].draftVersion)) {
        next = clearComposerJournalDraftIfVersion(
          next, sends[i].sessionId, sends[i].draftVersion);
      }
    }
    return next;
  }

  private loadPersistedComposerDrafts(): void {
    if (!this.draftSaveState.enabled) {
      return;
    }
    const token: number = this.draftLoadToken + 1;
    this.draftLoadToken = token;
    this.draftStore.loadJournalResult(this.loginTag).then((result: ComposerDraftLoadResult) => {
      if (this.disposed || !this.draftSaveState.enabled || token !== this.draftLoadToken) {
        return;
      }
      this.draftSafetyEpoch += 1;
      if (!result.ok) {
        // ok:false is "could not tell", never "empty". Keep memory guards and
        // block submissions (canSendComposer checks loadPhase) so a corrupt
        // vault cannot be overwritten by an unguarded snapshot.
        this.draftSaveState = markDraftLoadFailed(this.draftSaveState, '本机草稿读取失败');
        this.draftLoadUnsafe = true;
        this.composerNotice = this.draftJournalSendBlockText();
        this.rememberComposerState();
        hilog.warn(DOMAIN, TAG, 'load composer journal failed: storage read/parse error');
        return;
      }
      this.draftLoadUnsafe = false;
      // Overlay drafts already in memory (typed while the opt-in loaded) on
      // top of restored ones. Every record keeps its version token.
      const usableLoadedDrafts: ComposerJournalDraft[] =
        this.dropConsumedPersistedDrafts(result.state.drafts, result.state.sends);
      this.composerDrafts = mergeComposerJournalDrafts(
        usableLoadedDrafts, this.composerDrafts, this.draftLoadClearedSessions);
      // The merge has consumed the explicit-empty tombstones: from here the
      // in-memory map (minus the suppressed loaded records) is the truth.
      this.draftLoadClearedSessions = [];
      // Restore the send guard BEFORE the page lets any new submission in.
      // canSendComposer stays false while loadPhase is loading.
      this.restorePersistedSendGuards(result.state.sends);
      // A confirmed removal can target a durable guard restored only from
      // this vault while no page was listening. Deliver again now that the
      // guards exist; the active listener releases it through the same helper.
      drainComposerQueueRemovals(this.loginTag);
      if (this.screen === 'history' && this.historySessionId.length > 0 && this.composerDraft.length === 0) {
        const restored: string = composerJournalDraftText(this.composerDrafts, this.historySessionId);
        if (restored.length > 0) {
          this.composerDraft = restored;
          this.composerImePreviewActive = false;
        }
      }
      if (this.composerNotice === '本机草稿仍在读取，请等待读取完成后再清除。') {
        // That honest loading-time refusal is no longer true once the read
        // completed; do not leave it as a stale banner above the composer.
        this.composerNotice = '';
      }
      if (result.migratedLegacy) {
        this.composerNotice = '已迁移旧版本机草稿：旧版没有发送标记，无法证明这些草稿尚未发送；'
          + '请先在 Host 会话内核对，再决定是否发送。';
      }
      // The merge changes the map: bump the revision so any save of the
      // pre-merge snapshot can never be shown as saved for it. The merged map
      // still has to be saved and acknowledged before "已加密保存本机".
      this.draftSaveState = markDraftLoadSucceeded(this.draftSaveState);
      this.rememberComposerState();
      if (this.historyLoaded) {
        this.refreshComposerAfterRecords();
      }
      // Persist the merged map (covers a draft typed while the opt-in loaded).
      this.schedulePersistedDrafts();
    }).catch((error: Object) => {
      if (this.disposed || !this.draftSaveState.enabled || token !== this.draftLoadToken) {
        return;
      }
      this.draftSafetyEpoch += 1;
      this.draftLoadUnsafe = true;
      this.draftSaveState = markDraftLoadFailed(this.draftSaveState, '本机草稿读取异常');
      this.composerNotice = this.draftJournalSendBlockText();
      this.rememberComposerState();
      hilog.warn(DOMAIN, TAG, 'load composer journal failed: %{public}s', JSON.stringify(error));
    });
  }

  private clearDraftSaveTimer(): void {
    if (this.draftSaveTimer !== -1) {
      clearTimeout(this.draftSaveTimer);
      this.draftSaveTimer = -1;
    }
  }

  private schedulePersistedDrafts(): void {
    if (!this.draftSaveState.enabled) {
      return;
    }
    if (this.draftLoadUnsafe) {
      // Do not overwrite an unreadable vault: it may contain a send guard we
      // could not load. Only an explicit, confirmed clear (below) releases it.
      return;
    }
    this.clearDraftSaveTimer();
    this.draftSaveTimer = setTimeout(() => {
      this.draftSaveTimer = -1;
      this.flushPersistedDrafts();
    }, 250);
  }

  private flushPersistedDrafts(): void {
    this.clearDraftSaveTimer();
    this.rememberComposerState();
    if (!this.draftSaveState.enabled) {
      return;
    }
    if (this.draftLoadUnsafe) {
      // Direct flushes (retry/outcome paths) must obey the same block as the
      // timer: an unreadable vault may hold a guard we failed to load.
      return;
    }
    if (this.draftFlushBarrier.sendSavesInFlight > 0) {
      // MF-2 D1: a send-marker save is unresolved. Do not queue a snapshot
      // built from the still-posting pending map (or from any state captured
      // before the result of that save is known); remember the flush and let the
      // send-save settlement rebuild it from current state.
      this.draftFlushBarrier = deferComposerDraftFlush(this.draftFlushBarrier);
      return;
    }
    const journal: ComposerJournalState = this.persistedComposerJournal();
    const serialized: string = serializeComposerJournal(journal);
    const before: ComposerDraftSaveState = this.draftSaveState;
    this.draftSaveState = beginDraftSave(before);
    if (this.draftSaveState === before) {
      // A clear request is in flight; do not write a snapshot that competes
      // with the removal.
      return;
    }
    const revision: number = this.draftSaveState.revision;
    const saveToken: number = this.draftSaveState.saveToken;
    this.draftSavedPayload = '';
    if (serialized.length === 0) {
      this.draftSaveState = markDraftSaveFailed(
        this.draftSaveState, revision, saveToken, '未决发送记录无法安全保存（超出容量或格式无效）');
      return;
    }
    this.draftStore.saveJournal(this.loginTag, journal).then((ok: boolean) => {
      if (this.disposed) {
        return;
      }
      if (ok) {
        const beforeApply: ComposerDraftSaveState = this.draftSaveState;
        const applied: ComposerDraftSaveState = markDraftSaved(beforeApply, revision, saveToken);
        if (applied !== beforeApply) {
          this.draftSaveState = applied;
          this.draftSavedPayload = serialized;
        }
        return;
      }
      // If the revision is still current the visible draft is still the one
      // this snapshot was for (an accepted-send clear changes both the map
      // and the visible draft without bumping the revision, so use the
      // current text here instead of a value captured before the clear).
      const reason: string = this.draftSaveFailureReason(
        serialized, this.historySessionId, this.composerDraft);
      this.draftSaveState = markDraftSaveFailed(this.draftSaveState, revision, saveToken, reason);
    }).catch((error: Object) => {
      if (this.disposed) {
        return;
      }
      this.draftSaveState = markDraftSaveFailed(
        this.draftSaveState, revision, saveToken, '本机草稿保存异常');
      hilog.warn(DOMAIN, TAG, 'save composer drafts failed: %{public}s', JSON.stringify(error));
    });
  }

  /**
   * The bounded snapshot (what ComposerDraftStore.save actually writes) may
   * drop the visible draft (blank/oversized/over-budget). A save that returned
   * true then does NOT mean this draft is stored; report why instead of
   * showing "已加密保存本机".
   */
  private draftSaveSnapshotUnsavedReason(serialized: string, sessionId: string, text: string): string {
    if (text.length === 0) {
      return '';
    }
    const current: ComposerJournalDraft | null =
      composerJournalDraftFor(this.composerDrafts, sessionId);
    if (current !== null
      && composerJournalPayloadContainsDraft(serialized, sessionId, text, current.version)) {
        return '';
    }
    return text.trim().length === 0 ? '空白草稿不写入本机' : '超过本机保存上限';
  }

  private draftSaveFailureReason(serialized: string, sessionId: string, text: string): string {
    const coverage: string = this.draftSaveSnapshotUnsavedReason(serialized, sessionId, text);
    return coverage.length > 0 ? coverage : '本机草稿未能写入（存储不可用）';
  }

  private onToggleDraftSave(isOn: boolean): void {
    if (isOn === this.draftSaveState.enabled) {
      return;
    }
    // Any in-flight marker-save send must not issue its RPC after this point.
    this.draftSafetyEpoch += 1;
    this.onSetDraftsSaveLocal(isOn);
    if (isOn) {
      this.draftSaveState = enableDraftSave(this.draftSaveState);
      this.draftSavedPayload = '';
      this.loadPersistedComposerDrafts();
    } else {
      this.clearDraftSaveTimer();
      this.draftLoadToken += 1;
      this.draftSaveState = disableDraftSave(this.draftSaveState);
      this.draftSavedPayload = '';
      // UI says "clearing…" until storage confirms; a failed remove is shown
      // as a failure that may have left old drafts on this device.
      this.clearStoredDrafts(this.draftSaveState.revision);
    }
    this.rememberComposerState();
  }

  private clearStoredDrafts(revision: number): void {
    this.draftStore.clearResult(this.loginTag).then((cleared: boolean) => {
      if (this.disposed) {
        return;
      }
      if (cleared) {
        const beforeClearState: ComposerDraftSaveState = this.draftSaveState;
        this.draftSaveState = markDraftClearSucceeded(this.draftSaveState, revision);
        if (this.draftLoadUnsafe && this.draftSaveState !== beforeClearState) {
          this.draftLoadUnsafe = false;
          this.composerNotice = '本机草稿库读取失败，已按你的操作清除本机草稿。'
            + '这不等于确认旧发送未受理；请先核对 Host 会话，再继续发送。';
          this.rememberComposerState();
        }
      } else {
        this.draftSaveState = markDraftClearFailed(this.draftSaveState, revision, '本机存储删除失败');
      }
    }).catch((error: Object) => {
      if (this.disposed) {
        return;
      }
      this.draftSaveState = markDraftClearFailed(this.draftSaveState, revision, '本机存储删除异常');
      hilog.warn(DOMAIN, TAG, 'clear composer drafts failed: %{public}s', JSON.stringify(error));
    });
  }

  private clearSavedDrafts(): void {
    if (this.draftSaveState.enabled && this.draftSaveState.loadPhase === 'loading') {
      // The vault may contain guards not in memory yet. Do not cancel the load
      // and overwrite it; let the read finish, then the user can clear again.
      this.composerNotice = '本机草稿仍在读取，请等待读取完成后再清除。';
      return;
    }
    this.draftSafetyEpoch += 1;
    this.clearDraftSaveTimer();
    this.draftLoadToken += 1;
    this.composerDrafts = [];
    this.composerDraft = '';
    this.composerImePreviewActive = false;
    if (this.historySessionId.length > 0) {
      // Explicit user action: only a definitely failed attempt becomes an idle
      // draft again. Posting/accepted/uncertain/unconfirmed attempts (and stop
      // truth) are not unlocked by clearing ordinary drafts.
      this.composerPending = markDraftEdited(this.composerPending, this.historySessionId, '');
    }
    this.composerNotice = '';
    this.rememberComposerState();
    if (!this.draftLoadUnsafe && hasDurableComposerSend(this.composerPending)) {
      // Clearing ordinary draft text must NOT delete the protected journal:
      // it also carries unresolved send guards. Write a draft-less journal and
      // keep the guard until rpcId reconciliation or an explicit removal.
      this.composerNotice = '当前输入框中的草稿文字已清空；未决发送的本机发送守卫仍保留，需按原请求核对后释放。';
      this.draftSaveState = markDraftSaveEdited(this.draftSaveState);
      this.draftSavedPayload = '';
      this.flushPersistedDrafts();
      return;
    }
    this.draftSaveState = beginDraftClear(this.draftSaveState);
    this.draftSavedPayload = '';
    const revision: number = this.draftSaveState.revision;
    this.clearStoredDrafts(revision);
  }

  private draftFooterText(): string {
    let unsavedReason: string = '';
    if (this.draftSaveState.enabled && this.draftSaveState.savePhase === 'saved') {
      unsavedReason = this.draftSaveSnapshotUnsavedReason(
        this.draftSavedPayload, this.historySessionId, this.composerDraft);
    }
    return composerDraftSaveFooterText(this.draftSaveState, this.composerDraft.length, unsavedReason);
  }

  aboutToDisappear(): void {
    this.detachComposerQueueRemovalListener();
    this.settleUnsentPostingOnDisappear();
    this.rememberComposerState();
    this.flushPersistedDrafts();
    this.clearDraftSaveTimer();
    // In-flight image uploads never outlive the page; their late receipts are
    // ignored because the handle is deactivated/cancelled and disposed is set.
    this.cancelAllAttachmentUploads();
    this.attachmentPickToken += 1;
    this.attachmentLimitToken += 1;
    this.attachmentPicking = false;
    this.attachmentFilePicking = false;
    this.attachmentNotice = '';
    this.attachmentSources = [];
    this.attachmentAttempts = [];
    this.attachmentDrafts = emptyAttachmentDraftState();
    this.attachmentLimits = [];
    this.resetComposerQueue();
    this.modelPickerOpen = false;
    this.modelSelectionToken += 1;
    this.modelCatalogToken += 1;
    this.presetPickerOpen = false;
    this.presetSelectionToken += 1;
    this.presetStateToken += 1;
    this.presetRosterToken += 1;
    this.backController.setHandler(null);
    this.stopConversationFollow();
    this.stopWorkspaceFollow();
    this.clearContinuedQuestionsState();
    this.clearTimelineRefreshTimer();
    this.stopTimelineClock();
    this.timelineToken += 1;
    this.detachTerminalStream();
    this.setTerminalKeyboardResize(false);
    this.changeCardToken += 1;
    this.rightChangeDiffToken += 1;
    this.stopRemoteEvents();
    this.disposed = true;
    this.attempt += 1;
    this.listToken += 1;
    this.historyToken += 1;
    this.clearRepairTimer();
  }

  private clearRepairTimer(): void {
    if (this.repairTimer !== -1) {
      clearTimeout(this.repairTimer);
      this.repairTimer = -1;
    }
  }

  private phaseLabel(): string {
    if (this.phase === 'ready') {
      return '已连接';
    }
    if (this.phase === 'probing') {
      return '正在连接…';
    }
    if (this.phase === 'unauthorized') {
      return '需要重新配对';
    }
    if (this.phase === 'forbidden') {
      return '访问被拒绝';
    }
    return '链路异常';
  }

  private phaseColor(): ResourceColor {
    if (this.phase === 'ready') {
      return $r('app.color.brand');
    }
    if (this.phase === 'probing' || this.phase === 'idle') {
      return $r('app.color.text_tertiary');
    }
    if (this.phase === 'unauthorized') {
      return $r('app.color.warning');
    }
    return $r('app.color.error');
  }

  private phaseTint(): ResourceColor {
    if (this.phase === 'ready') {
      return $r('app.color.brand_tint');
    }
    if (this.phase === 'unauthorized') {
      return $r('app.color.warning_bg');
    }
    return $r('app.color.error_bg');
  }

  private runProbe(fault: ProbeFaultMode): void {
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null || this.disposed) {
      return;
    }
    this.clearRepairTimer();
    this.attempt += 1;
    const token: number = this.attempt;
    this.probing = true;
    this.phase = 'probing';
    this.message = describeConnectionPhase('probing');
    this.faultMode = fault;
    sdk.probe(fault).then((report: NativeProbeReport) => {
      if (this.disposed || token !== this.attempt) {
        return;
      }
      this.applyReport(report);
    }).catch(() => {
      if (this.disposed || token !== this.attempt) {
        return;
      }
      this.probing = false;
      this.phase = 'protocol-error';
      this.message = '自检过程中出现未预期的异常，已停止。';
      hilog.warn(DOMAIN, TAG, 'native probe rejected');
    });
  }

  private applyReport(report: NativeProbeReport): void {
    this.probing = false;
    this.phase = report.phase;
    this.message = report.message;
    this.credentialFound = report.credentialFound;
    this.credentialPersisted = report.credentialPersisted;
    this.headStatus = report.headStatus;
    this.rpcStatus = report.rpcStatus;
    this.rpcOk = report.rpcOk;
    this.sessionCount = report.sessionCount;
    this.sessionIds = report.sessionIds;
    this.errorCode = report.errorCode;
    this.elapsedMs = report.elapsedMs;
    this.faultMode = report.faultMode;
    hilog.info(DOMAIN, TAG, 'native probe: phase=%{public}s head=%{public}d rpcOk=%{public}s count=%{public}d',
      report.phase, report.headStatus, String(report.rpcOk), report.sessionCount);
    if (report.phase === 'unauthorized' && report.faultMode === 'none') {
      this.scheduleAutoPair();
    }
    if (report.phase === 'ready' && report.faultMode === 'none') {
      this.releaseAllInteractionAuxAndTimers(true);
      this.clearContinuedQuestionsState();
      // Reuse the probe's own session/list result as the first snapshot. This
      // removes a duplicate ~1s list RPC from cold start; a normal refresh
      // still calls session/list again.
      this.probeSessionCache = report.sessionItems;
      this.autoOpenOnLoad = true;
      this.listElapsedMs = report.elapsedMs;
      this.screen = 'list';
      // A fresh initial channel start: backoff state starts at zero and no
      // "reconnecting" banner is shown for this first connection.
      this.readReconnect.reset();
      this.syncReadReconnectUi();
      this.loadSessions();
      this.startWorkspaceFollow();
      this.startRemoteEvents();
    } else if (report.phase !== 'ready') {
      this.stopRemoteEvents();
      this.clearContinuedQuestionsState();
      this.screen = 'check';
      this.listToken += 1;
      this.listLoading = false;
      this.historyToken += 1;
      this.historyLoading = false;
      this.historyOlderLoading = false;
    }
  }

  private scheduleAutoPair(): void {
    // 401 stops here: one explicit hand-off to the re-pair entry, never a loop.
    this.clearRepairTimer();
    this.repairTimer = setTimeout(() => {
      this.repairTimer = -1;
      if (!this.disposed && this.phase === 'unauthorized') {
        this.onNeedPair();
      }
    }, AUTO_REPAIR_DELAY_MS);
  }

  private retry(): void {
    this.runProbe('none');
  }

  private refreshCurrent(): void {
    if (this.screen === 'history') {
      this.loadHistory();
      if (this.rightPaneOpen) {
        if (this.rightPaneTab === 'tasks') {
          this.loadTimeline();
        } else if (this.rightPaneTab === 'terminal') {
          if (this.termState === 'off') {
            this.openTerminalTab(false);
          }
        } else if (this.rightPaneTab === 'changes') {
          if (this.rightChangeSeq >= 0) {
            this.retryRightChangeDiff();
          }
        } else if (!this.rightFilePreviewOpen) {
          this.loadRightFiles(this.rightFilesPath);
        }
      }
    } else if (this.screen === 'tasks') {
      this.loadTasks();
    } else if (this.screen === 'list') {
      this.loadSessions();
      if (!this.archiveBusy) {
        this.startWorkspaceFollow();
      }
    } else {
      this.retry();
    }
  }

  // ---------------------------------------------------------------------------
  // P1-05: per-session reading-anchor store + font-scale helpers
  // ---------------------------------------------------------------------------

  private readingAnchorFor(sessionId: string): ReadingAnchor | null {
    return getSessionReadingAnchor(this.readingAnchors, sessionId);
  }

  private readingAnchorKeyFor(sessionId: string): string {
    const anchor: ReadingAnchor | null = this.readingAnchorFor(sessionId);
    return anchor === null ? '' : anchor.key;
  }

  private readingAnchorOffsetFor(sessionId: string): number {
    const anchor: ReadingAnchor | null = this.readingAnchorFor(sessionId);
    return anchor === null ? 0 : anchor.offset;
  }

  private readingAnchorIndexFor(sessionId: string): number {
    const anchor: ReadingAnchor | null = this.readingAnchorFor(sessionId);
    return anchor === null ? -1 : anchor.index;
  }

  private readingAnchorBlockIndexFor(sessionId: string): number {
    const anchor: ReadingAnchor | null = this.readingAnchorFor(sessionId);
    return anchor === null ? -1 : anchor.blockIndex;
  }

  private readingAnchorBlockFractionFor(sessionId: string): number {
    const anchor: ReadingAnchor | null = this.readingAnchorFor(sessionId);
    return anchor === null ? 0 : anchor.blockFraction;
  }

  private storeReadingAnchor(sessionId: string, anchor: ReadingAnchor | null): void {
    if (sessionId.length === 0) {
      return;
    }
    this.readingAnchors = setSessionReadingAnchor(this.readingAnchors, sessionId, anchor);
  }

  private layoutFontScale(): number {
    const value: number = Number(this.fontSizeScale);
    if (!Number.isFinite(value) || value < 1) {
      return 1;
    }
    return value > 3.2 ? 3.2 : value;
  }

  /**
   * P1-05 foreground resync. One pass per foreground tick, guarded by the
   * tick value + disposed + phase + write-busy. Read-only: it re-reads
   * sessions/projections/the history window and lets the existing
   * session/follow + workspace/follow start paths reconnect. It never sends
   * a prompt and never touches composerDraft/composerDrafts.
   */
  private onAppForegroundTick(propName: string): void {
    const foreground: boolean = AppStorage.get<boolean>('appForeground') ?? true;
    // P2-06 T4: a reconnect waiting on the backoff timer must not wait any
    // longer once the app is back in the foreground. Cancel the remaining
    // wait, retry the read channel now, and let the recovery readback do the
    // re-read after `ready` (it covers list/history/workspace/projections).
    // A background tick never does this (nor does it claim reconciliation).
    if (foreground && this.tryReadReconnectNow()) {
      this.foregroundSeenTick = this.appForegroundTick;
      this.foregroundResyncTick = this.appForegroundTick;
      hilog.info(DOMAIN, TAG, 'foreground immediate read reconnect: tick=%{public}d', this.appForegroundTick);
      return;
    }
    const decision: ForegroundResyncDecision = planForegroundResync({
      disposed: this.disposed,
      foreground: foreground,
      tick: this.appForegroundTick,
      lastTick: this.foregroundSeenTick,
      phase: this.phase,
      screen: this.screen,
      historySessionId: this.historySessionId,
      historyLoaded: this.historyLoaded,
      listLoaded: this.listLoaded,
      hasSessions: this.sessions.length > 0,
      writeBusy: this.createBusy || this.renameBusy || this.archiveBusy || this.projectAdminBusy,
      conversationLiveState: this.convLiveState,
      workspaceFollowState: this.wsFollowState,
      resyncInFlightTick: this.foregroundResyncTick,
    });
    if (decision.consume) {
      this.foregroundSeenTick = this.appForegroundTick;
    }
    if (decision.action === 'none') {
      if (decision.reason === 'background' || decision.reason === 'phase-not-ready') {
        hilog.info(DOMAIN, TAG, 'foreground tick consumed without resync: reason=%{public}s tick=%{public}d',
          decision.reason, this.appForegroundTick);
      }
      return;
    }
    this.foregroundResyncTick = this.appForegroundTick;
    hilog.info(DOMAIN, TAG, 'foreground resync: action=%{public}s tick=%{public}d screen=%{public}s live=%{public}s ws=%{public}s',
      decision.action, this.appForegroundTick, this.screen, this.convLiveState, this.wsFollowState);
    if (decision.action === 'history') {
      const sessionId: string = this.historySessionId;
      // loadHistory() stops the old follow, re-reads the newest session/events
      // window and (on success) starts one clean session/follow subscription.
      this.loadHistory();
      if (decision.reloadList) {
        this.loadSessions();
      }
      if (decision.restartWorkspaceFollow) {
        this.startWorkspaceFollow();
      }
      if (decision.reloadProjections) {
        this.refreshModelSelection(sessionId);
        this.refreshPresetState(sessionId);
        this.refreshComposerQueue(sessionId);
      }
      return;
    }
    if (decision.action === 'list') {
      if (decision.reloadList) {
        this.loadSessions();
      }
      if (decision.restartWorkspaceFollow) {
        this.startWorkspaceFollow();
      }
    }
  }

  // ---------------------------------------------------------------------------
  // P1-02 adaptive shell helpers
  // ---------------------------------------------------------------------------

  private shellLayout(): ShellLayout {
    return resolveShellLayout(this.shellWidth);
  }

  /**
   * P1-05: at font scale 1.45 the 744x440vp landscape viewport cannot fit both
   * the history strip and the full inline composer chrome. Keep the primary
   * composer (TextArea/send) and conversation usable; the attachment tray is
   * the lowest-priority repeated helper text. Portrait and normal-width
   * landscape keep it inline.
   */
  private compactLargeFontLandscape(): boolean {
    return this.shellWidth > 600 && this.layoutFontScale() >= 1.25;
  }

  private shellFixed(): boolean {
    return hasFixedSidebar(this.shellLayout());
  }

  private isNavActive(key: string): boolean {
    if (key === 'sessions') {
      return this.screen === 'list' || this.screen === 'history';
    }
    if (key === 'tasks') {
      return this.screen === 'tasks';
    }
    if (key === 'check') {
      return this.screen === 'check';
    }
    return false;
  }

  private shellTitle(): string {
    if (this.screen === 'history') {
      return this.historyTitle.length > 0 ? this.historyTitle : '会话';
    }
    if (this.screen === 'tasks') {
      return '自动化任务';
    }
    if (this.screen === 'list') {
      return '会话';
    }
    return 'DSH Remote';
  }

  private shellSubtitle(): string {
    if (this.screen === 'history') {
      return this.displayCwd(this.historyCwd);
    }
    if (this.screen === 'tasks') {
      return 'Host 计划任务 · 只读';
    }
    return this.authority;
  }

  private toggleDrawer(): void {
    if (this.rightPaneOpen) {
      this.closeRightPane();
    }
    if (this.shellFixed()) {
      this.drawerOpen = false;
      return;
    }
    if (this.drawerOpen) {
      this.closeDrawer();
      return;
    }
    if (!canOpenDrawer(this.shellLayout())) {
      return;
    }
    // Re-focus the current conversation's workspace on every drawer open:
    // everything else is just a compact header row until the user taps it.
    this.ensureSidebarDefaults(true);
    // P1-01 reduced motion: zero duration means the drawer appears instantly.
    animateTo({ duration: motionMs(MOTION.fastMs, this.reduceMotion), curve: Curve.FastOutSlowIn }, () => {
      this.drawerOpen = true;
    });
    setTimeout(() => {
      if (!this.disposed && this.drawerOpen) {
        this.scrollSidebarToCurrent();
      }
    }, motionMs(MOTION.fastMs, this.reduceMotion) + 60);
  }

  private closeDrawer(): void {
    if (!this.drawerOpen) {
      return;
    }
    if (this.viewMenuOpen) {
      this.closeViewMenu();
    }
    animateTo({ duration: motionMs(MOTION.fastMs, this.reduceMotion), curve: Curve.FastOutSlowIn }, () => {
      this.drawerOpen = false;
    });
  }

  private showTasks(): void {
    if (this.screen !== 'tasks') {
      this.tasksReturnScreen = this.screen;
      this.tasksReturnSessionId = this.screen === 'history' ? this.historySessionId : '';
    }
    this.showScreen('tasks');
    this.loadTasks();
  }

  private leaveTasks(): void {
    const returnScreen: string = this.tasksReturnScreen;
    const returnSessionId: string = this.tasksReturnSessionId;
    this.tasksReturnScreen = 'list';
    this.tasksReturnSessionId = '';
    this.taskDetailId = '';
    if (returnScreen === 'history' && returnSessionId.length > 0) {
      const item: SessionSummary | null = findSessionById(this.sessions, returnSessionId);
      if (item !== null) {
        this.openHistory(item);
        return;
      }
    }
    this.showScreen('list');
  }

  private showScreen(next: string): void {
    this.closeDrawer();
    if (next !== 'history') {
      this.rightPaneOpen = false;
      this.rightPaneFullscreen = false;
      this.resetTimelineState();
      this.resetTerminalSession();
      this.setTerminalKeyboardResize(false);
      this.resetChangeCardsForHistoryLoad();
    }
    if (next !== 'history') {
      this.stopConversationFollow();
    }
    if (this.screen === 'history' && next !== 'history') {
      this.releaseAllInteractionAuxAndTimers(true);
      this.clearContinuedQuestionsState();
    }
    this.screen = next;
    if (next === 'list' && !this.listLoaded && !this.listLoading) {
      this.loadSessions();
    }
  }

  /**
   * P1-02 back order: probe overlays / drawer / session detail first; returning
   * false lets Index fall through to the existing leave-workspace confirmation.
   * Settings and help sheets are already handled earlier by Index.
   */
  private handleNativeBack(): boolean {
    if (this.showRecovery) {
      this.showRecovery = false;
      return true;
    }
    if (this.showRun) {
      this.showRun = false;
      return true;
    }
    if (this.showStream) {
      this.showStream = false;
      return true;
    }
    if (this.viewMenuOpen) {
      this.closeViewMenu();
      return true;
    }
    if (this.rightPaneOpen) {
      // Back first leaves the expanded ("fullscreen") sidebar view, keeping
      // the current tab/detail; the next Back then follows the normal
      // preview -> diff -> sidebar close chain below.
      if (this.rightPaneFullscreen) {
        this.exitRightPaneFullscreen();
        return true;
      }
      if (this.rightPaneTab === 'files' && this.rightFilePreviewOpen) {
        this.resetRightFilePreview();
        return true;
      }
      if (this.rightPaneTab === 'changes' && this.rightFilePreviewOpen
        && this.rightFilePreviewReturn === 'changes') {
        this.resetRightFilePreview();
        return true;
      }
      if (this.rightPaneTab === 'changes' && this.rightChangeSeq >= 0) {
        this.rightChangeBackToOverview();
        return true;
      }
      if (this.rightPaneTab === 'files' && this.rightFilesPath.length > 0) {
        this.rightFilesGoUp();
        return true;
      }
      this.closeRightPane();
      return true;
    }
    if (this.presetPickerOpen) {
      this.closePresetPicker();
      return true;
    }
    if (this.modelPickerOpen) {
      this.closeModelPicker();
      return true;
    }
    if (this.drawerOpen) {
      this.closeDrawer();
      return true;
    }
    if (this.screen === 'history') {
      if (!this.shellFixed()) {
        // DSH Web-style: back opens the workspace/session sidebar first.
        this.toggleDrawer();
        return true;
      }
      return false;
    }
    if (this.screen === 'tasks') {
      if (this.taskDetailId.length > 0) {
        this.taskDetailId = '';
        return true;
      }
      this.leaveTasks();
      return true;
    }
    if (this.screen === 'list') {
      if (!this.shellFixed()) {
        this.toggleDrawer();
        return true;
      }
      return false;
    }
    if (this.screen === 'check') {
      return false;
    }
    return false;
  }

  private onShellAreaChange(width: number): void {
    if (!Number.isFinite(width) || width <= 0) {
      return;
    }
    if (Math.abs(width - this.shellWidth) > 0.5) {
      this.shellWidth = width;
      if (this.rightPaneOpen && this.rightPaneFullscreen && this.rightPaneTab === 'terminal') {
        // Keep a fullscreen terminal using the new window width after a
        // rotation or foldable resize.
        this.syncTerminalSizeForPane();
      }
    }
    if (this.drawerOpen && hasFixedSidebar(resolveShellLayout(width))) {
      if (this.viewMenuOpen) {
        this.closeViewMenu();
      }
      this.drawerOpen = false;
    }
  }

  /** Prefer the dedicated P0-05 device session, else the first non-blank session. */
  private chooseStreamSession(): string {
    for (let index = 0; index < this.sessions.length; index++) {
      if (this.sessions[index].title.indexOf('实时流会话') >= 0) {
        return this.sessions[index].sessionId;
      }
    }
    for (let index = 0; index < this.sessions.length; index++) {
      if (!this.sessions[index].blank) {
        return this.sessions[index].sessionId;
      }
    }
    return this.sessions.length > 0 ? this.sessions[0].sessionId : '';
  }

  private openStreamProbe(): void {
    this.streamTargetId = this.chooseStreamSession();
    this.showStream = true;
  }

  /** Prefer the P0-05 session's test workspace cwd (a\same-name); else first real cwd. */
  private chooseRunCwd(): string {
    for (let index = 0; index < this.sessions.length; index++) {
      if (this.sessions[index].title.indexOf('实时流会话') >= 0 && this.sessions[index].cwd.length > 0) {
        return this.sessions[index].cwd;
      }
    }
    for (let index = 0; index < this.sessions.length; index++) {
      if (this.sessions[index].cwd.length > 0) {
        return this.sessions[index].cwd;
      }
    }
    return '';
  }

  private openSessionRun(): void {
    this.runCwd = this.chooseRunCwd();
    this.showRun = true;
  }

  private openRecoveryProbe(): void {
    this.recoveryCwd = this.chooseRunCwd();
    this.showRecovery = true;
  }

  private handleAuthOutcome(outcome: RpcCallOutcome): void {
    if (outcome.phase === 'unauthorized' || outcome.phase === 'forbidden') {
      // An auth loss cancels/freezes all in-flight image requests; their late
      // results must not re-enable or mutate the composer on the auth screen.
      this.cancelAllAttachmentUploads();
      // Cancelling a handle only discards its late result. Without an explicit
      // failed state, every other in-flight draft stays "uploading" forever
      // (no retry button, send blocked) after a 403 recovery returns to the
      // list. Keep the source bytes and make all of them retryable instead.
      this.attachmentDrafts = markAllUploadingDraftsFailed(
        this.attachmentDrafts, 'auth-cancelled',
        '登录或权限已失效，本机已停止该附件上传；草稿已保留，重新校验成功后请点“重新上传”。');
      this.attachmentPickToken += 1;
      this.attachmentPicking = false;
      this.attachmentFilePicking = false;
      this.stopConversationFollow();
      this.stopRemoteEvents();
      this.phase = outcome.phase;
      this.message = outcome.message;
      this.clearContinuedQuestionsState();
      this.screen = 'check';
      this.rpcOk = false;
      this.listLoading = false;
      this.historyLoading = false;
      this.historyOlderLoading = false;
      this.tasksLoading = false;
      if (outcome.phase === 'unauthorized') {
        this.scheduleAutoPair();
      }
    }
  }

  private displayTitle(item: SessionSummary): string {
    if (item.title.length > 0) {
      return item.title;
    }
    if (item.blank) {
      return '新会话';
    }
    return '（无标题）';
  }

  private displayCwd(cwd: string): string {
    const marker: string = '\\AppData\\Local\\Temp\\';
    const at: number = cwd.indexOf(marker);
    if (at >= 0) {
      return '%TEMP%\\' + cwd.substring(at + marker.length);
    }
    return cwd.length > 0 ? cwd : '（未记录目录）';
  }

  private pad2(value: number): string {
    return value < 10 ? '0' + String(value) : String(value);
  }

  private formatClock(ms: number): string {
    if (ms <= 0) {
      return '—';
    }
    const date: Date = new Date(ms);
    return this.pad2(date.getMonth() + 1) + '-' + this.pad2(date.getDate()) + ' '
      + this.pad2(date.getHours()) + ':' + this.pad2(date.getMinutes());
  }

  private formatDuration(ms: number): string {
    return ms < 1000 ? String(ms) + ' ms' : (ms / 1000).toFixed(1) + ' s';
  }

  /** Short confirmation for writes whose success notice used to sit on the removed list page. */
  private showActionToast(message: string): void {
    if (message.length === 0) {
      return;
    }
    try {
      this.getUIContext().getPromptAction().showToast({ message: message, duration: 2200 });
    } catch (error) {
      hilog.warn(DOMAIN, TAG, 'toast failed');
    }
  }

  private toneBackground(tone: string): ResourceColor {
    if (tone === 'user') {
      return $r('app.color.brand_tint');
    }
    if (tone === 'error') {
      return $r('app.color.error_bg');
    }
    if (tone === 'assistant') {
      return $r('app.color.glass_fill');
    }
    return $r('app.color.input_bg');
  }

  private toneBorder(tone: string): ResourceColor {
    if (tone === 'user') {
      return $r('app.color.brand_border');
    }
    if (tone === 'error') {
      return $r('app.color.error_border');
    }
    return $r('app.color.border');
  }

  private toneSpeakerColor(tone: string): ResourceColor {
    if (tone === 'user') {
      return $r('app.color.brand_text');
    }
    if (tone === 'error') {
      return $r('app.color.error');
    }
    if (tone === 'assistant') {
      return $r('app.color.text_primary');
    }
    return $r('app.color.text_tertiary');
  }

  private loadSessions(): void {
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null || this.disposed) {
      return;
    }
    // Cold start: probe() already parsed session/list; consume it once instead
    // of issuing the same ~1s RPC a second time.
    const cached: SessionSummary[] | null = this.probeSessionCache;
    if (cached !== null) {
      this.probeSessionCache = null;
      this.listToken += 1;
      this.listLoading = false;
      this.listError = '';
      this.applySessionsSnapshot(cached);
      return;
    }
    this.listToken += 1;
    const token: number = this.listToken;
    this.listLoading = true;
    this.listError = '';
    const startedAt: number = Date.now();
    sdk.listSessions().then((outcome: RpcCallOutcome) => {
      if (this.disposed || token !== this.listToken) {
        return;
      }
      this.listLoading = false;
      this.listElapsedMs = Date.now() - startedAt;
      if (!outcome.ok) {
        this.listLoaded = false;
        this.listError = outcome.message;
        this.failCreateReadback(outcome.message);
        this.failRenameReadback(outcome.message);
        hilog.warn(DOMAIN, TAG, 'native list failed: phase=%{public}s status=%{public}d',
          outcome.phase, outcome.status);
        this.handleAuthOutcome(outcome);
        return;
      }
      const parsed = parseSessionListValue(outcome.value);
      if (parsed === null) {
        this.listLoaded = false;
        this.listError = 'session/list 返回了不符合协议的数据。';
        this.failCreateReadback('session/list 返回了不符合协议的数据。');
        this.failRenameReadback('session/list 返回了不符合协议的数据。');
        hilog.warn(DOMAIN, TAG, 'native list invalid response shape');
        return;
      }
      this.applySessionsSnapshot(parsed.items);
    }).catch(() => {
      if (this.disposed || token !== this.listToken) {
        return;
      }
      this.listLoading = false;
      this.listLoaded = false;
      this.listError = '加载会话时出现未预期的异常，已停止。';
      this.failCreateReadback('会话列表读取异常。');
      this.failRenameReadback('会话列表读取异常。');
      hilog.warn(DOMAIN, TAG, 'native list rejected');
    });
  }

  /**
   * Apply one complete session/list snapshot (from probe cache or a fresh RPC)
   * and advance the one-time navigation side effects.
   */
  private applySessionsSnapshot(items: SessionSummary[]): void {
    this.sessions = items;
    this.listLoaded = true;
    this.listFetchedAt = Date.now();
    this.listVersion += 1;
    this.finishCreateReadback(items);
    this.finishRenameReadback(items);
    hilog.info(DOMAIN, TAG, 'native list loaded: count=%{public}d elapsedMs=%{public}d',
      items.length, this.listElapsedMs);
    if (this.createPhase === 'success' && this.createdSessionId.length > 0 && this.screen === 'list') {
      const created: SessionSummary | null = findSessionById(items, this.createdSessionId);
      if (created !== null) {
        this.dismissCreateNotice();
        this.openHistory(created);
      }
    } else {
      this.maybeAutoOpenLatest();
    }
    this.ensureSidebarDefaults();
  }

  /**
   * First ready snapshot opens the most recent visible conversation directly
   * (DSH Web-style: the sidebar is the browser, not a separate list page).
   * Returning to the home shell later never re-triggers this.
   */
  private maybeAutoOpenLatest(): void {
    if (!this.autoOpenOnLoad) {
      return;
    }
    this.autoOpenOnLoad = false;
    if (this.screen !== 'list') {
      return;
    }
    const pool: SessionSummary[] = filterSidebarSessions(this.sessions);
    let target: SessionSummary | null = null;
    for (let index = 0; index < pool.length; index++) {
      if (!this.archivedIds.includes(pool[index].sessionId)) {
        target = pool[index];
        break;
      }
    }
    if (target === null && pool.length > 0) {
      target = pool[0];
    }
    if (target !== null) {
      this.openHistory(target);
    }
  }

  // -------------------------------------------------------------------------
  // P1-03a/04a/05a: local session-list workbench (cwd grouping fallback)
  // -------------------------------------------------------------------------

  // -------------------------------------------------------------------------
  // 自动化任务：Host schedule/catalog 只读视图
  // -------------------------------------------------------------------------

  private loadTasks(): void {
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null || this.disposed) {
      return;
    }
    this.tasksToken += 1;
    const token: number = this.tasksToken;
    this.tasksLoading = true;
    this.tasksError = '';
    const args: ScheduleCatalogArgs = {};
    sdk.call('schedule/catalog', args, 15000).then((outcome: RpcCallOutcome) => {
      if (this.disposed || token !== this.tasksToken) {
        return;
      }
      this.tasksLoading = false;
      if (!outcome.ok) {
        this.tasksError = outcome.message;
        this.handleAuthOutcome(outcome);
        return;
      }
      const parsed: ScheduleTaskView[] | null = parseScheduleCatalog(outcome.value, this.historySessionId);
      if (parsed === null) {
        this.tasksError = '任务列表返回了不符合协议的数据。';
        return;
      }
      this.tasks = parsed;
      this.tasksLoaded = true;
      this.tasksFetchedAt = Date.now();
      if (this.taskDetailId.length > 0) {
        let found: boolean = false;
        for (let index = 0; index < parsed.length; index++) {
          if (parsed[index].id === this.taskDetailId) {
            found = true;
            break;
          }
        }
        if (!found) {
          this.taskDetailId = '';
        }
      }
    }).catch(() => {
      if (this.disposed || token !== this.tasksToken) {
        return;
      }
      this.tasksLoading = false;
      this.tasksError = '加载任务时出现未预期的异常，已停止。';
    });
  }

  private taskCountFor(status: string): number {
    if (status === 'all') {
      return this.tasks.length;
    }
    let count: number = 0;
    for (let index = 0; index < this.tasks.length; index++) {
      if (this.tasks[index].status === status) {
        count += 1;
      }
    }
    return count;
  }

  private taskFiltered(): ScheduleTaskView[] {
    if (this.tasksFilter === 'all') {
      return this.tasks;
    }
    const out: ScheduleTaskView[] = [];
    for (let index = 0; index < this.tasks.length; index++) {
      if (this.tasks[index].status === this.tasksFilter) {
        out.push(this.tasks[index]);
      }
    }
    return out;
  }

  private taskById(id: string): ScheduleTaskView | null {
    for (let index = 0; index < this.tasks.length; index++) {
      if (this.tasks[index].id === id) {
        return this.tasks[index];
      }
    }
    return null;
  }

  private taskDetailForRender(): ScheduleTaskView {
    const found: ScheduleTaskView | null = this.taskById(this.taskDetailId);
    if (found !== null) {
      return found;
    }
    return {
      id: '',
      title: '',
      prompt: '',
      kind: '',
      status: '',
      statusLabel: '',
      timingLabel: '',
      nextAtLabel: '',
      targetLabel: '',
      targetSessionId: '',
      involvedSessionIds: [],
      createdAtLabel: '',
      lastDeliveryLabel: '',
      executionActive: false,
    };
  }

  private taskSessionsForCurrent(task: ScheduleTaskView): boolean {
    return taskTouchesSession(task, this.historySessionId);
  }

  private taskStatusColor(status: string): ResourceColor {
    if (status === 'active') {
      return $r('app.color.brand_text');
    }
    if (status === 'paused') {
      return $r('app.color.warning');
    }
    return $r('app.color.text_secondary');
  }

  private taskStatusBackground(status: string): ResourceColor {
    if (status === 'active') {
      return $r('app.color.brand_tint');
    }
    if (status === 'paused') {
      return $r('app.color.warning_bg');
    }
    return $r('app.color.input_bg');
  }

  // -------------------------------------------------------------------------
  // 会话内右侧栏：只读文件浏览 + 当前会话的任务时间线
  // （DSH Web 右侧栏 timeline 投影的移动端只读版本；不是“自动化任务”）
  // -------------------------------------------------------------------------

  private loadTimeline(): void {
    const sessionId: string = this.historySessionId;
    if (this.disposed || sessionId.length === 0 || this.screen !== 'history') {
      return;
    }
    if (this.timelineSessionId !== sessionId) {
      this.clearTimelineRefreshTimer();
      this.timelineToken += 1;
      this.timelineSessionId = sessionId;
      this.timelineTrees = [];
      this.timelineActiveTreeId = '';
      this.timelineReports = [];
      this.timelineAnnotationCount = 0;
      this.timelineProjectionError = '';
      this.timelineLoaded = false;
      this.timelineError = '';
      this.timelineFetchedAt = 0;
      this.timelineTab = 'tasks';
      this.timelineFilter = 'all';
      this.timelineExpandedTaskId = '';
      this.timelineExpandedReportId = '';
      this.timelineReportsCap = 20;
      this.timelineEtaHintOpen = false;
    }
    this.timelineToken += 1;
    const token: number = this.timelineToken;
    const hadData: boolean = this.timelineLoaded;
    this.timelineLoading = true;
    this.timelineError = '';
    this.timelineNowMs = Date.now();
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null) {
      this.timelineLoading = false;
      this.timelineError = '尚未连接 Host，无法读取任务时间线。';
      this.timelineLoaded = false;
      return;
    }
    const startedAt: number = Date.now();
    const args: SessionProjectionsArgs = { request: { sessionId: sessionId } };
    sdk.call(SESSION_PROJECTIONS_ENDPOINT, args, 15000).then((outcome: RpcCallOutcome) => {
      if (this.disposed || token !== this.timelineToken || this.historySessionId !== sessionId) {
        return;
      }
      this.timelineLoading = false;
      if (!outcome.ok) {
        this.timelineError = outcome.message;
        if (!hadData) {
          this.timelineLoaded = false;
        }
        hilog.info(DOMAIN, TAG, 'native timeline load failed: %{public}s', outcome.message);
        return;
      }
      const read: TimelineProjectionRead = readTimelineProjection(outcome.value);
      if (read.kind === 'invalid') {
        this.timelineError = '任务时间线返回了不符合协议的数据。';
        if (!hadData) {
          this.timelineLoaded = false;
        }
        hilog.warn(DOMAIN, TAG, 'native timeline projection invalid');
        return;
      }
      const view: TimelineView | null = read.view;
      this.timelineTrees = view === null ? [] : view.trees;
      this.timelineActiveTreeId = view === null ? '' : view.activeTreeId;
      this.timelineReports = view === null ? [] : view.reports;
      this.timelineAnnotationCount = view === null ? 0 : view.annotationCount;
      this.timelineProjectionError = view === null ? '' : view.error;
      this.timelineLoaded = true;
      this.timelineFetchedAt = Date.now();
      this.timelineNowMs = Date.now();
      if (this.timelineExpandedTaskId.length > 0 && !this.timelineTaskExists(this.timelineExpandedTaskId)) {
        this.timelineExpandedTaskId = '';
      }
      if (this.timelineExpandedReportId.length > 0 && !this.timelineReportExists(this.timelineExpandedReportId)) {
        this.timelineExpandedReportId = '';
      }
      let taskCount: number = 0;
      let leafCount: number = 0;
      let historyCount: number = 0;
      for (let t = 0; t < this.timelineTrees.length; t++) {
        const tasks: TimelineTask[] = this.timelineTrees[t].tasks;
        taskCount += tasks.length;
        leafCount += timelineLeafTasks(tasks).length;
        for (let k = 0; k < tasks.length; k++) {
          historyCount += tasks[k].history.length;
        }
      }
      hilog.info(DOMAIN, TAG,
        'native timeline loaded: kind=%{public}s trees=%{public}d active=%{public}s tasks=%{public}d leaves=%{public}d reports=%{public}d activeReports=%{public}d annotations=%{public}d history=%{public}d elapsedMs=%{public}d',
        read.kind, this.timelineTrees.length, this.timelineActiveTreeId, taskCount, leafCount,
        this.timelineReports.length, timelineReportCount(this.timelineReports),
        this.timelineAnnotationCount, historyCount, Date.now() - startedAt);
    }).catch((error: Object) => {
      if (this.disposed || token !== this.timelineToken || this.historySessionId !== sessionId) {
        return;
      }
      this.timelineLoading = false;
      this.timelineError = '任务时间线读取异常，请稍后重试。';
      if (!hadData) {
        this.timelineLoaded = false;
      }
    });
  }

  private clearTimelineRefreshTimer(): void {
    if (this.timelineRefreshTimer !== -1) {
      clearTimeout(this.timelineRefreshTimer);
      this.timelineRefreshTimer = -1;
    }
  }

  /** Debounced re-read after live events; only while the timeline panel is visible. */
  private scheduleTimelineRefresh(): void {
    if (this.disposed || this.screen !== 'history' || !this.rightPaneOpen || this.rightPaneTab !== 'tasks'
      || this.timelineSessionId !== this.historySessionId) {
      return;
    }
    this.clearTimelineRefreshTimer();
    this.timelineRefreshTimer = setTimeout(() => {
      this.timelineRefreshTimer = -1;
      if (!this.disposed && this.screen === 'history' && this.rightPaneOpen && this.rightPaneTab === 'tasks') {
        this.loadTimeline();
      }
    }, 800);
  }

  private startTimelineClock(): void {
    if (this.disposed) {
      return;
    }
    this.timelineNowMs = Date.now();
    if (this.timelineClockTimer !== -1) {
      return;
    }
    this.timelineClockTimer = setInterval(() => {
      if (this.disposed || this.screen !== 'history' || !this.rightPaneOpen || this.rightPaneTab !== 'tasks') {
        this.stopTimelineClock();
        return;
      }
      this.timelineNowMs = Date.now();
    }, 15000);
  }

  private stopTimelineClock(): void {
    if (this.timelineClockTimer !== -1) {
      clearInterval(this.timelineClockTimer);
      this.timelineClockTimer = -1;
    }
  }

  private resetTimelineState(): void {
    this.stopTimelineClock();
    this.clearTimelineRefreshTimer();
    this.timelineToken += 1;
    this.timelineSessionId = '';
    this.timelineTrees = [];
    this.timelineActiveTreeId = '';
    this.timelineReports = [];
    this.timelineAnnotationCount = 0;
    this.timelineProjectionError = '';
    this.timelineLoading = false;
    this.timelineLoaded = false;
    this.timelineError = '';
    this.timelineFetchedAt = 0;
    this.timelineTab = 'tasks';
    this.timelineFilter = 'all';
    this.timelineExpandedTaskId = '';
    this.timelineExpandedReportId = '';
    this.timelineReportsCap = 20;
    this.timelineEtaHintOpen = false;
  }

  private openRightPane(tab: string): void {
    if (this.screen !== 'history' || this.historySessionId.length === 0) {
      return;
    }
    if (this.drawerOpen) {
      this.closeDrawer();
    }
    this.rightPaneOpen = true;
    this.rightPaneFullscreen = false;
    this.rightPaneTab = tab === 'tasks' || tab === 'changes' || tab === 'terminal' ? tab : 'files';
    if (this.rightPaneTab === 'tasks') {
      this.detachTerminalStream();
      this.startTimelineClock();
      this.loadTimeline();
    } else if (this.rightPaneTab === 'changes') {
      this.detachTerminalStream();
      this.stopTimelineClock();
      this.ensureRightChangeSelection();
    } else if (this.rightPaneTab === 'terminal') {
      this.stopTimelineClock();
      this.openTerminalTab(false);
    } else {
      this.detachTerminalStream();
      this.stopTimelineClock();
      if (this.rightFilePreviewOpen && this.rightFilePreviewReturn === 'changes') {
        this.resetRightFilePreview();
        this.rightFilePreviewReturn = 'files';
      }
      this.openRightFilesFresh();
    }
  }

  private toggleRightPane(): void {
    if (this.rightPaneOpen) {
      this.closeRightPane();
    } else {
      this.openRightPane('files');
    }
  }

  private closeRightPane(): void {
    this.rightPaneOpen = false;
    this.rightPaneFullscreen = false;
    this.stopTimelineClock();
    this.detachTerminalStream();
    this.setTerminalKeyboardResize(false);
  }

  /** Expand the right sidebar over the whole window, or return it to the side. */
  private toggleRightPaneFullscreen(): void {
    if (!this.rightPaneOpen) {
      return;
    }
    this.rightPaneFullscreen = !this.rightPaneFullscreen;
    this.syncTerminalSizeForPane();
  }

  /** Leave fullscreen without closing the sidebar; used by both toggle and Back. */
  private exitRightPaneFullscreen(): void {
    if (!this.rightPaneFullscreen) {
      return;
    }
    this.rightPaneFullscreen = false;
    this.syncTerminalSizeForPane();
  }

  /**
   * Keep an attached terminal in step with the pane width. Fullscreen exposes
   * roughly the whole window, while the docked sidebar is only 280-360vp;
   * the Host PTY is resized so full-width apps and long lines can use it.
   */
  private syncTerminalSizeForPane(): void {
    if (!this.rightPaneOpen || this.rightPaneTab !== 'terminal') {
      return;
    }
    if (this.termState !== 'ready' || this.termMux === null || this.termStreamId.length === 0) {
      return;
    }
    const nextCols: number = this.terminalPreferredCols();
    if (nextCols === this.termCols || this.termScreen === null) {
      return;
    }
    this.resizeTerminalScreen(nextCols, this.termRows);
  }

  /** Resize both the local emulator grid and the Host PTY (one input command). */
  private resizeTerminalScreen(cols: number, rows: number): void {
    const mux: NativeMuxClient | null = this.termMux;
    const screen: TerminalScreen | null = this.termScreen;
    if (mux === null || screen === null || this.termStreamId.length === 0) {
      return;
    }
    const nextCols: number = cols < 2 ? 2 : cols;
    const nextRows: number = rows < 1 ? 1 : rows;
    if (nextCols === this.termCols && nextRows === this.termRows) {
      return;
    }
    this.termSeq += 1;
    const sequence: number = this.termSeq;
    screen.resize(nextCols, nextRows);
    this.termCols = nextCols;
    this.termRows = nextRows;
    this.flushTerminalNow();
    mux.send(buildMuxItem(this.termStreamId, buildTerminalInputResize(sequence, nextCols, nextRows)))
      .then((ok: boolean) => {
        if (!ok && !this.disposed) {
          this.showActionToast('终端尺寸调整发送失败；重新打开终端可恢复。');
        }
      }).catch(() => {
        if (!this.disposed) {
          this.showActionToast('终端尺寸调整发送异常；重新打开终端可恢复。');
        }
      });
  }

  private switchRightPaneTab(tab: string): void {
    const next: string = tab === 'tasks' || tab === 'changes' || tab === 'terminal' ? tab : 'files';
    if (this.rightPaneTab === next) {
      return;
    }
    if (this.rightPaneTab === 'terminal' && next !== 'terminal') {
      this.detachTerminalStream();
      this.setTerminalKeyboardResize(false);
    }
    if (next !== 'changes' && this.rightFilePreviewOpen && this.rightFilePreviewReturn === 'changes') {
      this.resetRightFilePreview();
      this.rightFilePreviewReturn = 'files';
    }
    this.rightPaneTab = next;
    if (next === 'tasks') {
      this.startTimelineClock();
      this.loadTimeline();
    } else if (next === 'changes') {
      this.stopTimelineClock();
      this.ensureRightChangeSelection();
    } else if (next === 'terminal') {
      this.stopTimelineClock();
      this.openTerminalTab(false);
    } else {
      this.stopTimelineClock();
      if (!this.rightFilesLoaded || this.rightFilesSession !== this.historySessionId) {
        this.openRightFilesFresh();
      }
    }
  }

  private resetRightFilePreview(): void {
    this.rightFilePreviewToken += 1;
    this.rightFilePreviewOpen = false;
    this.rightFilePreviewPath = '';
    this.rightFilePreviewText = '';
    this.rightFilePreviewLines = 0;
    this.rightFilePreviewEof = true;
    this.rightFilePreviewBytes = 0;
    this.rightFilePreviewAbs = '';
    this.rightFilePreviewLoading = false;
    this.rightFilePreviewMoreLoading = false;
    this.rightFilePreviewError = '';
    this.rightFileNextOffset = 1;
  }

  private openRightFilesFresh(): void {
    this.rightFiles = [];
    this.rightFilesPath = '';
    this.rightFilesLoaded = false;
    this.rightFilesError = '';
    this.rightFilesTruncated = false;
    this.rightFilesSession = '';
    this.resetRightFilePreview();
    this.loadRightFiles('');
  }

  private loadRightFiles(path: string): void {
    const sdk: NativeSessionSdk | null = this.sdk;
    const sessionId: string = this.historySessionId;
    if (sdk === null || this.disposed || sessionId.length === 0) {
      return;
    }
    this.rightFilesToken += 1;
    const token: number = this.rightFilesToken;
    this.rightFilesLoading = true;
    this.rightFilesError = '';
    this.rightFiles = [];
    this.rightFilesLoaded = false;
    this.resetRightFilePreview();
    const args: WorkspaceFilesListArgs = {
      workspaceFileScopeId: sessionId,
      path: path.length === 0 ? '.' : path,
    };
    sdk.call('workspaceFiles/list', args, 12000).then((outcome: RpcCallOutcome) => {
      if (this.disposed || token !== this.rightFilesToken) {
        return;
      }
      if (this.historySessionId !== sessionId) {
        return;
      }
      this.rightFilesLoading = false;
      if (!outcome.ok) {
        this.rightFilesError = outcome.message;
        this.rightFilesLoaded = false;
        this.handleAuthOutcome(outcome);
        return;
      }
      const parsed: WorkspaceFileList | null = parseWorkspaceFileList(outcome.value);
      if (parsed === null) {
        this.rightFilesError = '文件列表返回了不符合协议的数据。';
        return;
      }
      this.rightFiles = parsed.entries;
      this.rightFilesPath = parsed.path;
      this.rightFilesTruncated = parsed.truncated;
      this.rightFilesLoaded = true;
      this.rightFilesSession = sessionId;
    }).catch(() => {
      if (this.disposed || token !== this.rightFilesToken) {
        return;
      }
      this.rightFilesLoading = false;
      this.rightFilesError = '加载文件列表时出现未预期的异常，已停止。';
    });
  }

  private rightFilesGoUp(): void {
    if (this.rightFilesPath.length === 0) {
      return;
    }
    this.loadRightFiles(workspaceParentPath(this.rightFilesPath));
  }

  private openRightFile(entry: WorkspaceFileEntry): void {
    const path: string = workspaceChildPath(this.rightFilesPath, entry.name);
    if (entry.type === 'directory') {
      this.loadRightFiles(path);
      return;
    }
    this.resetRightFilePreview();
    this.rightFilePreviewReturn = 'files';
    this.rightFilePreviewOpen = true;
    this.rightFilePreviewPath = path;
    if (entry.type !== 'file') {
      this.rightFilePreviewError = '这个条目不是普通文件，暂不支持预览。';
      return;
    }
    this.rightFilePreviewLoading = true;
    this.loadRightFilePage(path, 1, false);
  }

  private loadRightFilePage(path: string, offset: number, append: boolean): void {
    const sdk: NativeSessionSdk | null = this.sdk;
    const sessionId: string = this.historySessionId;
    if (sdk === null || this.disposed || sessionId.length === 0) {
      return;
    }
    this.rightFilePreviewToken += 1;
    const token: number = this.rightFilePreviewToken;
    if (append) {
      this.rightFilePreviewMoreLoading = true;
      this.rightFilePreviewError = '';
    } else {
      this.rightFilePreviewLoading = true;
      this.rightFilePreviewMoreLoading = false;
      this.rightFilePreviewError = '';
      this.rightFilePreviewText = '';
      this.rightFilePreviewLines = 0;
      this.rightFilePreviewEof = true;
      this.rightFilePreviewBytes = 0;
      this.rightFilePreviewAbs = '';
      this.rightFileNextOffset = 1;
    }
    const args: WorkspaceFilesReadArgs = {
      workspaceFileScopeId: sessionId,
      path: path,
      range: { offset: offset, limit: 200 },
    };
    sdk.call('workspaceFiles/read', args, 15000).then((outcome: RpcCallOutcome) => {
      if (this.disposed || token !== this.rightFilePreviewToken) {
        return;
      }
      if (this.historySessionId !== sessionId) {
        return;
      }
      this.rightFilePreviewLoading = false;
      this.rightFilePreviewMoreLoading = false;
      if (!outcome.ok) {
        this.rightFilePreviewError = outcome.message;
        this.handleAuthOutcome(outcome);
        return;
      }
      const parsed: WorkspaceFileText | null = parseWorkspaceFileText(outcome.value);
      if (parsed === null) {
        this.rightFilePreviewError = '文件内容返回了不符合协议的数据。';
        return;
      }
      if (append) {
        this.rightFilePreviewText = this.rightFilePreviewText.length > 0
          ? this.rightFilePreviewText + '\n' + parsed.text : parsed.text;
        this.rightFilePreviewLines += parsed.lines;
      } else {
        this.rightFilePreviewText = parsed.text;
        this.rightFilePreviewLines = parsed.lines;
        this.rightFilePreviewBytes = parsed.bytes;
        this.rightFilePreviewAbs = parsed.absolutePath;
      }
      this.rightFilePreviewEof = parsed.eof || parsed.lines === 0;
      this.rightFileNextOffset = parsed.offset + parsed.lines;
    }).catch(() => {
      if (this.disposed || token !== this.rightFilePreviewToken) {
        return;
      }
      this.rightFilePreviewLoading = false;
      this.rightFilePreviewMoreLoading = false;
      this.rightFilePreviewError = '读取文件时出现未预期的异常，已停止。';
    });
  }

  private rightFileLoadMore(): void {
    if (this.rightFilePreviewLoading || this.rightFilePreviewMoreLoading || this.rightFilePreviewEof) {
      return;
    }
    this.loadRightFilePage(this.rightFilePreviewPath, this.rightFileNextOffset, true);
  }

  // -------------------------------------------------------------------------
  // Conversation "已编辑 N 个文件" cards + right-pane change review.
  // Announcements are `workspace/changes` events in the loaded history window.
  // Summary/diff are authenticated GET reads from the paired Host; both are
  // served only while the Host session lives (404 hides the card / marks the
  // comparison unavailable). No write ever happens here.
  // -------------------------------------------------------------------------

  private changeCardIndex(seq: number): number {
    for (let index = 0; index < this.changeCards.length; index++) {
      if (this.changeCards[index].seq === seq) {
        return index;
      }
    }
    return -1;
  }

  private changeCardFor(seq: number): WorkspaceChangeCard | null {
    const index: number = this.changeCardIndex(seq);
    return index < 0 ? null : this.changeCards[index];
  }

  private replaceChangeCard(nextCard: WorkspaceChangeCard): void {
    const next: WorkspaceChangeCard[] = [];
    let found: boolean = false;
    for (let index = 0; index < this.changeCards.length; index++) {
      if (this.changeCards[index].seq === nextCard.seq) {
        next.push(nextCard);
        found = true;
      } else {
        next.push(this.changeCards[index]);
      }
    }
    if (found) {
      this.changeCards = next;
    }
  }

  private clearChangeRequest(seq: number): void {
    const key: string = String(seq);
    const next: string[] = [];
    for (let index = 0; index < this.changeCardRequests.length; index++) {
      if (this.changeCardRequests[index] !== key) {
        next.push(this.changeCardRequests[index]);
      }
    }
    this.changeCardRequests = next;
  }

  private resetRightChangeReview(): void {
    this.rightChangeDiffToken += 1;
    this.rightChangeSeq = -1;
    this.rightChangeFileIndex = 0;
    this.rightChangeDiff = null;
    this.rightChangeDiffLoading = false;
    this.rightChangeDiffError = '';
    this.rightChangeDiffMissing = false;
  }

  private resetChangeCardsForHistoryLoad(): void {
    this.changeCardToken += 1;
    this.changeCards = [];
    this.changeCardRequests = [];
    this.resetRightChangeReview();
    if (this.rightFilePreviewReturn === 'changes' && this.rightFilePreviewOpen) {
      this.resetRightFilePreview();
      this.rightFilePreviewReturn = 'files';
    }
  }

  /** Merge `workspace/changes` announcements from historyRecords into cards. */
  private syncChangeCards(): void {
    const sessionId: string = this.historySessionId;
    if (this.disposed || this.screen !== 'history' || sessionId.length === 0) {
      return;
    }
    const token: number = this.changeCardToken;
    const events = extractWorkspaceChangeEvents(this.historyRecords);
    const next: WorkspaceChangeCard[] = [];
    let changed: boolean = false;
    for (let index = 0; index < events.length; index++) {
      const eventSeq: number = events[index].seq;
      const eventTurn: number = events[index].turn;
      let existing: WorkspaceChangeCard | null = null;
      for (let cardIndex = 0; cardIndex < this.changeCards.length; cardIndex++) {
        if (this.changeCards[cardIndex].seq === eventSeq) {
          existing = this.changeCards[cardIndex];
          break;
        }
      }
      if (existing !== null && existing.sessionId === sessionId) {
        next.push(existing);
      } else {
        next.push({ sessionId: sessionId, seq: eventSeq, turn: eventTurn, status: 'loading' });
        changed = true;
      }
    }
    let sameOrder: boolean = next.length === this.changeCards.length;
    if (sameOrder) {
      for (let index = 0; index < next.length; index++) {
        if (next[index].seq !== this.changeCards[index].seq) {
          sameOrder = false;
          break;
        }
      }
    }
    if (changed || !sameOrder) {
      this.changeCards = next;
    }
    // One summary read per announcing event. Retry removes the seq from
    // changeCardRequests and syncs again. A 404 remains `missing` so a later
    // follow tick cannot re-request it in a loop.
    for (let index = 0; index < this.changeCards.length; index++) {
      const card: WorkspaceChangeCard = this.changeCards[index];
      if (card.status !== 'loading') {
        continue;
      }
      const key: string = String(card.seq);
      if (this.changeCardRequests.includes(key)) {
        continue;
      }
      this.changeCardRequests.push(key);
      this.requestChangeSummary(token, sessionId, card.seq);
    }
  }

  private describeAuthenticatedReadFailure(result: NativeHttpResult): string {
    if (!result.ok) {
      return result.status > 0
        ? `读取改动失败（HTTP ${result.status}），请稍后重试。`
        : '无法连接 Host，读取改动失败；请确认电脑端仍在运行。';
    }
    if (result.status === 401 || result.status === 403) {
      return '配对凭据可能已失效；请重新配对后再试。';
    }
    if (result.status === 404) {
      return 'Host 已不再提供这份改动记录（会话可能已结束或记录已过期）。';
    }
    if (result.status >= 300 && result.status < 400) {
      return 'Host 返回了重定向；为保护凭据，客户端不跟随重定向。';
    }
    if (result.status !== 200) {
      return `读取改动失败（HTTP ${result.status}）。`;
    }
    return '';
  }

  private requestChangeSummary(token: number, sessionId: string, seq: number): void {
    const sdk: NativeSessionSdk | null = this.sdk;
    const path: string = workspaceChangesSummaryPath(sessionId, seq);
    if (sdk === null || path.length === 0) {
      this.clearChangeRequest(seq);
      const current: WorkspaceChangeCard | null = this.changeCardFor(seq);
      if (current !== null) {
        this.replaceChangeCard({
          sessionId: current.sessionId, seq: current.seq, turn: current.turn,
          status: 'error', error: '尚未连接 Host 或改动坐标无效。',
        });
      }
      return;
    }
    sdk.getAuthenticated(path, 12000).then((result: NativeHttpResult) => {
      if (this.disposed || token !== this.changeCardToken || this.historySessionId !== sessionId) {
        return;
      }
      this.clearChangeRequest(seq);
      const current: WorkspaceChangeCard | null = this.changeCardFor(seq);
      if (current === null) {
        return;
      }
      if (result.status === 404) {
        this.replaceChangeCard({
          sessionId: current.sessionId, seq: current.seq, turn: current.turn, status: 'missing',
        });
        if (this.rightChangeSeq === seq) {
          this.resetRightChangeReview();
        }
        return;
      }
      if (!result.ok || result.status !== 200) {
        const message: string = this.describeAuthenticatedReadFailure(result);
        this.replaceChangeCard({
          sessionId: current.sessionId, seq: current.seq, turn: current.turn,
          status: 'error', error: message.length > 0 ? message : '读取改动摘要失败。',
        });
        hilog.info(DOMAIN, TAG, 'native changes summary failed: seq=%{public}d status=%{public}d ok=%{public}s',
          seq, result.status, result.ok ? 'true' : 'false');
        return;
      }
      let raw: Object | null = null;
      try {
        raw = JSON.parse(result.body) as Object;
      } catch (error) {
        raw = null;
      }
      const summary: WorkspaceChangesSummary | null = parseWorkspaceChangesSummary(raw);
      if (summary === null) {
        this.replaceChangeCard({
          sessionId: current.sessionId, seq: current.seq, turn: current.turn,
          status: 'error', error: '改动摘要返回了不符合协议的数据，请稍后重试。',
        });
        return;
      }
      this.replaceChangeCard({
        sessionId: current.sessionId, seq: current.seq, turn: current.turn,
        status: 'ready', summary: summary,
      });
      hilog.info(DOMAIN, TAG, 'native changes summary ready: seq=%{public}d files=%{public}d',
        seq, summary.files.length);
    }).catch(() => {
      if (this.disposed || token !== this.changeCardToken || this.historySessionId !== sessionId) {
        return;
      }
      this.clearChangeRequest(seq);
      const current: WorkspaceChangeCard | null = this.changeCardFor(seq);
      if (current !== null) {
        this.replaceChangeCard({
          sessionId: current.sessionId, seq: current.seq, turn: current.turn,
          status: 'error', error: '读取改动摘要时出现未预期的异常，已停止。',
        });
      }
    });
  }

  private retryChangeCard(seq: number): void {
    const current: WorkspaceChangeCard | null = this.changeCardFor(seq);
    if (current === null || current.status === 'loading') {
      return;
    }
    this.clearChangeRequest(seq);
    this.replaceChangeCard({
      sessionId: current.sessionId, seq: current.seq, turn: current.turn, status: 'loading',
    });
    this.syncChangeCards();
  }

  private rightChangeCard(): WorkspaceChangeCard | null {
    return this.rightChangeSeq < 0 ? null : this.changeCardFor(this.rightChangeSeq);
  }

  private ensureRightChangeSelection(): void {
    const card: WorkspaceChangeCard | null = this.rightChangeCard();
    if (card !== null && card.status === 'ready' && card.summary !== undefined
      && this.rightChangeFileIndex >= 0 && this.rightChangeFileIndex < card.summary.files.length) {
      if (this.rightChangeDiff === null && !this.rightChangeDiffLoading && !this.rightChangeDiffMissing
        && this.rightChangeDiffError.length === 0) {
        this.loadChangeDiff(card.seq, this.rightChangeFileIndex);
      }
      return;
    }
    this.resetRightChangeReview();
    if (this.rightFilePreviewOpen && this.rightFilePreviewReturn === 'changes') {
      this.resetRightFilePreview();
    }
  }

  private openChangeReview(seq: number, fileIndex: number): void {
    if (this.screen !== 'history' || this.historySessionId.length === 0) {
      return;
    }
    const card: WorkspaceChangeCard | null = this.changeCardFor(seq);
    if (card === null || card.status !== 'ready' || card.summary === undefined) {
      return;
    }
    const files: WorkspaceChangedFile[] = card.summary.files;
    if (files.length === 0) {
      return;
    }
    const safeIndex: number = fileIndex >= 0 && fileIndex < files.length ? fileIndex : 0;
    this.rightPaneOpen = true;
    this.detachTerminalStream();
    this.stopTimelineClock();
    this.rightPaneTab = 'changes';
    if (this.rightFilePreviewOpen) {
      this.resetRightFilePreview();
      this.rightFilePreviewReturn = 'files';
    }
    this.rightChangeSeq = seq;
    this.loadChangeDiff(seq, safeIndex);
  }

  private loadChangeDiff(seq: number, fileIndex: number): void {
    const sdk: NativeSessionSdk | null = this.sdk;
    const sessionId: string = this.historySessionId;
    const card: WorkspaceChangeCard | null = this.changeCardFor(seq);
    this.rightChangeDiffToken += 1;
    const token: number = this.rightChangeDiffToken;
    this.rightChangeSeq = seq;
    this.rightChangeFileIndex = fileIndex;
    this.rightChangeDiff = null;
    this.rightChangeDiffError = '';
    this.rightChangeDiffMissing = false;
    if (sdk === null || this.disposed || sessionId.length === 0 || card === null
      || card.status !== 'ready' || card.summary === undefined
      || fileIndex < 0 || fileIndex >= card.summary.files.length) {
      this.rightChangeDiffLoading = false;
      this.rightChangeDiffMissing = true;
      this.rightChangeDiffError = '这份改动记录已不可用（会话可能已结束或记录已过期）。';
      return;
    }
    const path: string = workspaceChangesDiffPath(sessionId, seq, fileIndex);
    if (path.length === 0) {
      this.rightChangeDiffLoading = false;
      this.rightChangeDiffMissing = true;
      this.rightChangeDiffError = '改动坐标无效。';
      return;
    }
    this.rightChangeDiffLoading = true;
    sdk.getAuthenticated(path, 15000).then((result: NativeHttpResult) => {
      if (this.disposed || token !== this.rightChangeDiffToken || this.historySessionId !== sessionId) {
        return;
      }
      this.rightChangeDiffLoading = false;
      if (result.status === 404) {
        this.rightChangeDiffMissing = true;
        this.rightChangeDiffError = '这份文件改动已不可用（会话可能已结束或记录已过期）。';
        return;
      }
      if (!result.ok || result.status !== 200) {
        const message: string = this.describeAuthenticatedReadFailure(result);
        this.rightChangeDiffError = message.length > 0 ? message : '读取改动详情失败。';
        return;
      }
      let raw: Object | null = null;
      try {
        raw = JSON.parse(result.body) as Object;
      } catch (error) {
        raw = null;
      }
      const diff: WorkspaceFileDiff | null = parseWorkspaceFileDiff(raw);
      if (diff === null) {
        this.rightChangeDiffError = '改动详情返回了不符合协议的数据，请重试。';
        return;
      }
      this.rightChangeDiff = diff;
    }).catch(() => {
      if (this.disposed || token !== this.rightChangeDiffToken || this.historySessionId !== sessionId) {
        return;
      }
      this.rightChangeDiffLoading = false;
      this.rightChangeDiffError = '读取改动详情时出现未预期的异常，已停止。';
    });
  }

  private retryRightChangeDiff(): void {
    if (this.rightChangeSeq < 0 || this.rightChangeDiffLoading) {
      return;
    }
    this.loadChangeDiff(this.rightChangeSeq, this.rightChangeFileIndex);
  }

  private rightChangeBackToOverview(): void {
    this.rightChangeDiffToken += 1;
    this.rightChangeSeq = -1;
    this.rightChangeFileIndex = 0;
    this.rightChangeDiff = null;
    this.rightChangeDiffLoading = false;
    this.rightChangeDiffError = '';
    this.rightChangeDiffMissing = false;
    if (this.rightFilePreviewOpen && this.rightFilePreviewReturn === 'changes') {
      this.resetRightFilePreview();
      this.rightFilePreviewReturn = 'files';
    }
  }

  private rightChangeSelectFile(fileIndex: number): void {
    if (this.rightChangeSeq < 0) {
      return;
    }
    const card: WorkspaceChangeCard | null = this.rightChangeCard();
    if (card === null || card.summary === undefined || fileIndex < 0 || fileIndex >= card.summary.files.length) {
      return;
    }
    if (this.rightFilePreviewOpen && this.rightFilePreviewReturn === 'changes') {
      this.resetRightFilePreview();
    }
    this.loadChangeDiff(card.seq, fileIndex);
  }

  private canPreviewDiffFile(): boolean {
    const diff: WorkspaceFileDiff | null = this.rightChangeDiff;
    return diff !== null && diff.kind === 'text' && diff.after !== false;
  }

  private openRightChangePreview(): void {
    const diff: WorkspaceFileDiff | null = this.rightChangeDiff;
    if (diff === null || diff.kind !== 'text' || diff.after === false) {
      return;
    }
    this.resetRightFilePreview();
    this.rightFilePreviewReturn = 'changes';
    this.rightFilePreviewOpen = true;
    this.rightFilePreviewPath = diff.path;
    this.rightFilePreviewLoading = true;
    this.loadRightFilePage(diff.path, 1, false);
  }

  private rightChangeCardsForList(): WorkspaceChangeCard[] {
    const out: WorkspaceChangeCard[] = [];
    for (let index = 0; index < this.changeCards.length; index++) {
      const card: WorkspaceChangeCard = this.changeCards[index];
      if (card.status === 'missing') {
        continue;
      }
      if (card.status === 'ready' && (card.summary === undefined || card.summary.files.length === 0)) {
        continue;
      }
      out.push(card);
    }
    return out;
  }

  private rightChangeOverviewKey(card: WorkspaceChangeCard): string {
    const summary: WorkspaceChangesSummary | undefined = card.summary;
    const fingerprint: string = summary === undefined
      ? ''
      : String(summary.files.length) + ':' + String(summary.total) + ':' + String(summary.added) + ':' + String(summary.deleted);
    return String(card.seq) + ':' + card.status + ':' + String(card.turn) + ':' + fingerprint + ':'
      + (card.error === undefined ? '' : card.error);
  }

  private rightChangeCurrentFileLabel(): string {
    const card: WorkspaceChangeCard | null = this.rightChangeCard();
    if (card === null || card.summary === undefined) {
      return '';
    }
    const files: WorkspaceChangedFile[] = card.summary.files;
    if (this.rightChangeFileIndex < 0 || this.rightChangeFileIndex >= files.length) {
      return '';
    }
    return files[this.rightChangeFileIndex].display;
  }

  private rightChangeOverviewDetail(card: WorkspaceChangeCard): string {
    if (card.status !== 'ready' || card.summary === undefined) {
      return '';
    }
    const files: WorkspaceChangedFile[] = card.summary.files;
    if (files.length === 0) {
      return '';
    }
    if (files.length === 1) {
      return files[0].display;
    }
    return files[0].display + ' 等 ' + String(files.length) + ' 个文件';
  }

  private rightChangeFileCountText(card: WorkspaceChangeCard): string {
    if (card.status !== 'ready' || card.summary === undefined) {
      return '';
    }
    const summary: WorkspaceChangesSummary = card.summary;
    const listed: number = summary.files.length;
    return '已编辑 ' + String(workspaceChangedFileCount(summary)) + ' 个文件'
      + (listed < summary.total ? '（列出 ' + String(listed) + ' 个）' : '');
  }

  private rightChangeCardFiles(card: WorkspaceChangeCard): WorkspaceChangedFile[] {
    if (card.status !== 'ready' || card.summary === undefined) {
      return [];
    }
    return card.summary.files;
  }

  private rightChangeShortName(file: WorkspaceChangedFile): string {
    const path: string = file.display.length > 0 ? file.display : file.path;
    const slash: number = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
    return slash >= 0 && slash + 1 < path.length ? path.substring(slash + 1) : path;
  }

  private rightChangeSummary(): WorkspaceChangesSummary | null {
    const card: WorkspaceChangeCard | null = this.rightChangeCard();
    if (card === null || card.status !== 'ready' || card.summary === undefined) {
      return null;
    }
    return card.summary;
  }

  private rightChangeFiles(): WorkspaceChangedFile[] {
    const summary: WorkspaceChangesSummary | null = this.rightChangeSummary();
    return summary === null ? [] : summary.files;
  }

  private rightChangeDetailTitle(): string {
    const summary: WorkspaceChangesSummary | null = this.rightChangeSummary();
    if (summary === null) {
      return '';
    }
    return '第 ' + String(summary.turn) + ' 轮改动 · 已编辑 ' + String(summary.total) + ' 个文件';
  }

  private rightChangeDiffKind(): string {
    return this.rightChangeDiff === null ? '' : this.rightChangeDiff.kind;
  }

  private rightChangeDiffTitle(): string {
    return this.rightChangeDiff === null ? '' : diffTitle(this.rightChangeDiff);
  }

  private rightChangeDiffNote(): string {
    return this.rightChangeDiff === null ? '' : diffNote(this.rightChangeDiff);
  }

  private rightChangeDiffCoarseNote(): string {
    return this.rightChangeDiff === null ? '' : diffCoarseNote(this.rightChangeDiff);
  }

  private rightChangeDiffHunks(): WorkspaceDiffHunk[] {
    if (this.rightChangeDiff === null || this.rightChangeDiff.hunks === undefined) {
      return [];
    }
    return this.rightChangeDiff.hunks;
  }

  private rightChangeDiffFile(): WorkspaceChangedFile | null {
    const files: WorkspaceChangedFile[] = this.rightChangeFiles();
    if (this.rightChangeFileIndex < 0 || this.rightChangeFileIndex >= files.length) {
      return null;
    }
    return files[this.rightChangeFileIndex];
  }

  private rightChangeDiffIsText(): boolean {
    return this.rightChangeDiff !== null && this.rightChangeDiff.kind === 'text';
  }

  private rightChangeDiffFileDeleted(): boolean {
    return this.rightChangeDiff !== null && this.rightChangeDiff.after === false;
  }

  private rightChangeDiffAddedText(): string {
    const file: WorkspaceChangedFile | null = this.rightChangeDiffFile();
    return file === null ? '' : addedCountLabel(file.added);
  }

  private rightChangeDiffDeletedText(): string {
    const file: WorkspaceChangedFile | null = this.rightChangeDiffFile();
    return file === null ? '' : deletedCountLabel(file.deleted);
  }

  // -------------------------------------------------------------------------
  // Right-pane terminal: terminal/* unary RPC + one terminal/attach mux stream.
  // The Host PTY is driven through a local ANSI screen model (no WebView).
  // Leaving the terminal tab / closing the pane only detaches the mux stream;
  // the Host terminal keeps running and is reattached from termId on reopen.
  // "新建" closes the current terminal then creates a fresh one; "关闭" closes
  // the Host terminal explicitly.
  // -------------------------------------------------------------------------

  /**
   * The app defaults to KeyboardAvoidMode.OFFSET so the conversation composer
   * keeps its place above the keyboard. OFFSET pans the whole window, which
   * hides the sidebar header and the top terminal rows while the terminal
   * input is focused. RESIZE is the right model for this panel: the overlay
   * keeps its header, the screen shrinks to the remaining rows, and the input
   * stays visible. Restore the app-wide OFFSET mode on blur / leave.
   */
  private setTerminalKeyboardResize(_active: boolean): void {
    try {
      // App-wide RESIZE keeps the topbar inside the safe area. Re-apply it on
      // focus/blur so leaving the terminal cannot go back to OFFSET (which
      // panned the whole page under the status bar when the keyboard opened).
      this.getUIContext().setKeyboardAvoidMode(KeyboardAvoidMode.RESIZE);
    } catch (error) {
      hilog.warn(DOMAIN, TAG, 'terminal keyboard avoid reapply skipped');
    }
  }

  private terminalPreferredCols(): number {
    // The docked sidebar is narrow; fullscreen uses the whole window width.
    const paneWidth: number = this.rightPaneFullscreen ? this.shellWidth : this.rightSidebarWidth();
    const usable: number = Math.max(160, paneWidth - 44);
    const cols: number = Math.floor(usable / 6.2);
    const maxCols: number = this.rightPaneFullscreen ? 120 : 58;
    return cols < 32 ? 32 : (cols > maxCols ? maxCols : cols);
  }

  private terminalStatusText(): string {
    if (this.termState === 'connecting') {
      return '正在连接…';
    }
    if (this.termState === 'ready') {
      return this.termWritable ? '可输入' : '只读';
    }
    if (this.termState === 'exited') {
      return '已结束';
    }
    if (this.termState === 'error') {
      return '连接失败';
    }
    return '未连接';
  }

  private terminalHintText(): string {
    if (this.termState === 'connecting') {
      return '正在打开当前会话的 Host Shell…';
    }
    if (this.termState === 'exited') {
      return '终端进程已结束。可点「新建」重新打开；已结束的终端只保留最后一次画面。';
    }
    if (this.termState === 'error') {
      return this.termError.length > 0 ? this.termError : '终端暂时不可用。';
    }
    if (this.termState === 'ready' && !this.termWritable) {
      return '这个终端当前只读（可能由 Agent 控制或正在等待输入）；可点「新建」开启自己的终端。';
    }
    return '';
  }

  private applyTerminalInfo(info: TerminalInfo, writable: boolean): void {
    this.termId = info.id;
    this.termTitle = info.title.length > 0 ? info.title
      : (info.shell.name.length > 0 ? info.shell.name : '终端');
    this.termCols = info.cols;
    this.termRows = info.rows;
    const stateLabel: string = info.state === 'running' ? '运行中'
      : (info.state === 'exited' ? '已结束' : '失败');
    let meta: string = (info.shell.name.length > 0 ? info.shell.name : 'shell') + ' · '
      + String(info.cols) + '×' + String(info.rows) + ' · ' + stateLabel;
    if (info.exitCode !== null) {
      meta += ' · exit ' + String(info.exitCode);
    }
    if (info.cwd.length > 0) {
      meta += ' · ' + info.cwd;
    }
    this.termMeta = meta;
    this.termWritable = terminalInfoWritable(info, writable);
  }

  private clearTerminalFlush(): void {
    if (this.termFlushTimer !== -1) {
      clearTimeout(this.termFlushTimer);
      this.termFlushTimer = -1;
    }
  }

  /** Resolve one emulated screen row into ArkUI-ready coloured spans. */
  private paintTerminalLine(line: TerminalStyleLine): TerminalPaintLine {
    const spans: TerminalPaintSpan[] = [];
    for (let index = 0; index < line.spans.length; index++) {
      const span = line.spans[index];
      const colors = terminalResolvedColors(span.style);
      spans.push({
        text: span.text,
        fg: colors.fg,
        bg: colors.bg,
        bold: span.style.bold,
        italic: span.style.italic,
        underline: span.style.underline,
        strikethrough: span.style.strikethrough,
      });
    }
    return { text: line.text, spans: spans };
  }

  /** A plain (unstyled) terminal message, e.g. the "already exited" hint. */
  private plainTerminalLine(text: string): TerminalPaintLine {
    if (text.length === 0) {
      return { text: '', spans: [] };
    }
    return {
      text: text,
      spans: [{
        text: text,
        fg: TERMINAL_DEFAULT_FOREGROUND,
        bg: TERMINAL_DEFAULT_BACKGROUND,
        bold: false,
        italic: false,
        underline: false,
        strikethrough: false,
      }],
    };
  }

  /**
   * ForEach identity for a painted terminal row. It includes every span's
   * resolved colours and attributes so a same-text repaint (for example a
   * prompt switching colour) is not skipped as an unchanged item.
   */
  private terminalPaintLineKey(line: TerminalPaintLine, index: number): string {
    let key: string = String(index) + ':' + line.text + ':' + String(line.spans.length);
    for (let spanIndex = 0; spanIndex < line.spans.length; spanIndex++) {
      const span: TerminalPaintSpan = line.spans[spanIndex];
      key += ':' + span.fg + span.bg + (span.bold ? 'b' : '') + (span.italic ? 'i' : '')
        + (span.underline ? 'u' : '') + (span.strikethrough ? 's' : '');
    }
    return key;
  }

  private flushTerminalNow(): void {
    const screen: TerminalScreen | null = this.termScreen;
    if (screen === null) {
      return;
    }
    const all: TerminalStyleLine[] = screen.allStyledLines();
    // The emulated screen always has `rows` visible lines; most of them are
    // trailing blanks. When the keyboard is open the Scroll viewport is only
    // a few rows tall, so scrolling to the very bottom of all rows would show
    // blank padding instead of the prompt/cursor line. Render only up to the
    // last used row (or the cursor row when it sits on a fresh line).
    let usedEnd: number = all.length;
    while (usedEnd > 1 && all[usedEnd - 1].text.length === 0) {
      usedEnd -= 1;
    }
    const cursorIndex: number = screen.scrollbackCount() + screen.cursor.row;
    if (cursorIndex + 1 > usedEnd) {
      usedEnd = Math.min(all.length, cursorIndex + 1);
    }
    const maxLines: number = 400;
    const start: number = usedEnd > maxLines ? usedEnd - maxLines : 0;
    const painted: TerminalPaintLine[] = [];
    for (let index = start; index < usedEnd; index++) {
      painted.push(this.paintTerminalLine(all[index]));
    }
    this.termLineViews = painted;
    if (this.rightPaneOpen && this.rightPaneTab === 'terminal') {
      setTimeout(() => {
        if (!this.disposed && this.rightPaneOpen && this.rightPaneTab === 'terminal') {
          try {
            this.termScroller.scrollEdge(Edge.Bottom);
          } catch (error) {
            // The Scroll may not be bound yet (first render); safe to ignore.
          }
        }
      }, 0);
    }
  }

  private scheduleTerminalFlush(): void {
    if (this.termFlushTimer !== -1) {
      return;
    }
    this.termFlushTimer = setTimeout(() => {
      this.termFlushTimer = -1;
      if (!this.disposed) {
        this.flushTerminalNow();
      }
    }, 45);
  }

  /**
   * The keyboard resize animation changes the terminal viewport; scrolling
   * once it settles keeps the prompt/cursor row visible even when no new
   * output arrives (for example right after focusing a freshly opened tab).
   */
  private scrollTerminalToBottomSoon(): void {
    setTimeout(() => {
      if (!this.disposed && this.rightPaneOpen && this.rightPaneTab === 'terminal') {
        try {
          this.termScroller.scrollEdge(Edge.Bottom);
        } catch (error) {
          // The Scroll may not be bound yet; safe to ignore.
        }
      }
    }, 350);
  }

  private failTerminal(message: string): void {
    this.clearTerminalFlush();
    this.termState = 'error';
    this.termBusy = false;
    this.termWritable = false;
    this.termError = message;
    this.termMeta = '终端不可用';
  }

  private disposeTerminalMux(): void {
    const mux: NativeMuxClient | null = this.termMux;
    this.termMux = null;
    this.termStreamId = '';
    if (mux !== null) {
      mux.dispose('native-terminal-detach').catch(() => {});
    }
  }

  /** Stop the attach stream without closing the Host terminal process. */
  private detachTerminalStream(): void {
    this.termToken += 1;
    this.disposeTerminalMux();
    this.clearTerminalFlush();
    this.termBusy = false;
    this.termWritable = false;
    if (this.termState === 'ready' || this.termState === 'connecting') {
      this.termState = 'off';
    }
  }

  private resetTerminalSession(): void {
    this.detachTerminalStream();
    this.termSessionId = '';
    this.termReplacingId = '';
    this.termId = '';
    this.termTitle = '';
    this.termWritable = false;
    this.termLineViews = [];
    this.termError = '';
    this.termInput = '';
    this.termBusy = false;
    this.termMeta = '';
    this.termSeq = 0;
    this.termScreen = null;
    this.termState = 'off';
  }

  private openTerminalTab(reset: boolean): void {
    if (this.screen !== 'history' || this.historySessionId.length === 0) {
      return;
    }
    if (this.termSessionId !== this.historySessionId) {
      this.resetTerminalSession();
    }
    if (this.termSessionId.length === 0) {
      this.termSessionId = this.historySessionId;
    }
    if (reset) {
      this.newTerminal();
      return;
    }
    if (this.termState === 'connecting' || this.termState === 'ready'
      || this.termState === 'exited' || this.termState === 'error') {
      return;
    }
    if (this.termId.length > 0) {
      this.attachTerminal();
      return;
    }
    this.startNewTerminal();
  }

  private startNewTerminal(): void {
    const sdk: NativeSessionSdk | null = this.sdk;
    const sessionId: string = this.historySessionId;
    this.termToken += 1;
    const token: number = this.termToken;
    this.disposeTerminalMux();
    this.clearTerminalFlush();
    this.termState = 'connecting';
    this.termError = '';
    this.termWritable = false;
    this.termBusy = true;
    this.termId = '';
    this.termTitle = '';
    this.termLineViews = [];
    this.termInput = '';
    this.termSeq = 0;
    this.termScreen = null;
    this.termMeta = '正在准备终端…';
    if (sdk === null || this.disposed || sessionId.length === 0) {
      this.failTerminal('尚未连接 Host，无法打开终端。');
      return;
    }
    this.termSessionId = sessionId;
    this.termCols = this.terminalPreferredCols();
    this.termRows = 24;
    // Reuse a running user terminal of this session when one exists (for
    // example after the page/process was reopened); otherwise create one.
    sdk.call('terminal/list', buildTerminalListArgs(sessionId), 12000).then((outcome: RpcCallOutcome) => {
      if (this.disposed || token !== this.termToken || this.termSessionId !== sessionId) {
        return;
      }
      if (outcome.ok) {
        const list: TerminalInfo[] | null = parseTerminalList(outcome.value);
        if (list !== null) {
          let reuse: TerminalInfo | null = null;
          for (let index = 0; index < list.length; index++) {
            if (list[index].state === 'running' && list[index].origin === 'user'
              && list[index].id !== this.termReplacingId) {
              reuse = list[index];
              break;
            }
          }
          if (reuse !== null) {
            this.applyTerminalInfo(reuse, true);
            this.attachTerminal();
            return;
          }
        }
      }
      this.createTerminalForTab(token, sessionId);
    }).catch(() => {
      if (this.disposed || token !== this.termToken || this.termSessionId !== sessionId) {
        return;
      }
      this.createTerminalForTab(token, sessionId);
    });
  }

  private createTerminalForTab(token: number, sessionId: string): void {
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null || this.disposed || token !== this.termToken || sessionId !== this.termSessionId) {
      return;
    }
    this.termMeta = '正在创建终端…';
    const id: string = 'native-' + util.generateRandomUUID(false);
    const args = buildTerminalCreateArgs(sessionId, id, this.termCols, this.termRows);
    sdk.call('terminal/create', args, 15000).then((outcome: RpcCallOutcome) => {
      if (this.disposed || token !== this.termToken || sessionId !== this.termSessionId) {
        return;
      }
      if (!outcome.ok) {
        this.failTerminal('创建终端失败：' + outcome.message);
        return;
      }
      const info: TerminalInfo | null = parseTerminalInfo(outcome.value);
      if (info === null) {
        this.failTerminal('终端创建返回了不符合协议的数据。');
        return;
      }
      this.applyTerminalInfo(info, false);
      if (info.state === 'running') {
        this.attachTerminal();
        return;
      }
      this.termState = info.state === 'exited' ? 'exited' : 'error';
      this.termBusy = false;
      this.termWritable = false;
      this.termError = info.error.length > 0 ? info.error : '';
      this.termLineViews = [this.plainTerminalLine('（终端已结束，没有可显示的初始画面）')];
    }).catch(() => {
      if (this.disposed || token !== this.termToken || sessionId !== this.termSessionId) {
        return;
      }
      this.failTerminal('创建终端时出现未预期的异常，请重试。');
    });
  }

  private attachTerminal(): void {
    const sdk: NativeSessionSdk | null = this.sdk;
    const sessionId: string = this.termSessionId;
    const id: string = this.termId;
    this.termToken += 1;
    const token: number = this.termToken;
    this.disposeTerminalMux();
    this.clearTerminalFlush();
    if (sdk === null || this.disposed || sessionId.length === 0 || id.length === 0) {
      this.failTerminal('尚未连接 Host 或终端 ID 缺失。');
      return;
    }
    this.termState = 'connecting';
    this.termError = '';
    this.termWritable = false;
    this.termBusy = true;
    this.termSeq = 0;
    this.termInput = '';
    this.termMeta = '正在连接终端…';
    if (this.termCols < 2) {
      this.termCols = this.terminalPreferredCols();
    }
    if (this.termRows < 1) {
      this.termRows = 24;
    }
    this.termScreen = createTerminalScreen(this.termCols, this.termRows, { scrollback: 1000 });
    this.termLineViews = [];
    const mux: NativeMuxClient = new NativeMuxClient(this.origin);
    this.termMux = mux;
    const streamId: string = 'term-' + token.toString(36) + '-' + Date.now().toString(36);
    this.termStreamId = streamId;
    const callbacks: MuxCallbacks = {
      onOpen: () => {
        if (this.disposed || token !== this.termToken || this.termMux !== mux) {
          return;
        }
        const text: string = buildMuxOpen(streamId, 'terminal/attach', buildTerminalAttachArgs(sessionId, id));
        mux.send(text).then((ok: boolean) => {
          if (this.disposed || token !== this.termToken || this.termMux !== mux) {
            return;
          }
          if (!ok) {
            this.failTerminal('terminal/attach 打开失败。');
          }
        }).catch(() => {
          if (this.disposed || token !== this.termToken || this.termMux !== mux) {
            return;
          }
          this.failTerminal('terminal/attach 打开异常。');
        });
      },
      onHeaders: () => {
        // WebSocket response headers are transport details only.
      },
      onText: (text: string) => {
        this.handleTerminalMuxText(text, token, streamId, mux);
      },
      onBinary: () => {
        // terminal/attach values are text JSON frames.
      },
      onClosed: (code: number, reason: string) => {
        if (this.disposed || token !== this.termToken || this.termMux !== mux) {
          return;
        }
        this.termMux = null;
        this.termStreamId = '';
        this.termBusy = false;
        this.termWritable = false;
        this.flushTerminalNow();
        if (this.termState === 'connecting') {
          this.failTerminal('终端通道已关闭（' + String(code) + '）。');
        } else if (this.termState === 'ready') {
          this.termState = 'exited';
        }
      },
      onError: (code: number, data: string, message: string) => {
        if (this.disposed || token !== this.termToken || this.termMux !== mux) {
          return;
        }
        this.failTerminal('终端通道错误：' + (message.length > 0 ? message : '连接失败'));
      },
      onTimeout: (phase: string) => {
        if (this.disposed || token !== this.termToken || this.termMux !== mux) {
          return;
        }
        this.failTerminal('终端连接超时（' + phase + '）。');
      },
    };
    mux.connect(callbacks, { cookie: true, originPort: true }).then((accepted: boolean) => {
      if (!accepted && !this.disposed && token === this.termToken && this.termMux === mux) {
        this.failTerminal('无法连接终端通道。');
      }
    }).catch(() => {
      if (!this.disposed && token === this.termToken && this.termMux === mux) {
        this.failTerminal('终端通道连接异常。');
      }
    });
  }

  private handleTerminalMuxText(text: string, token: number, streamId: string, mux: NativeMuxClient): void {
    if (this.disposed || token !== this.termToken || this.termMux !== mux || this.termStreamId !== streamId) {
      return;
    }
    const parsed = parseMuxServerFrame(text);
    if (!parsed.ok || parsed.frame === null) {
      return;
    }
    const frame: MuxServerFrame = parsed.frame;
    if (frame.streamId !== streamId) {
      return;
    }
    if (frame.type === 'error') {
      const code: string = frame.error === null ? 'error' : frame.error.code;
      this.failTerminal('终端连接错误：' + code);
      return;
    }
    if (frame.type === 'end') {
      this.flushTerminalNow();
      this.termBusy = false;
      this.termWritable = false;
      if (this.termState === 'connecting') {
        this.failTerminal('终端连接在打开时结束。');
      } else if (this.termState === 'ready') {
        this.termState = 'exited';
      }
      return;
    }
    if (frame.type !== 'item' || frame.value === null) {
      return;
    }
    const termFrame: TerminalFrame | null = parseTerminalFrame(frame.value);
    if (termFrame === null) {
      return;
    }
    if (termFrame.type === 'snapshot') {
      this.termCols = termFrame.info.cols;
      this.termRows = termFrame.info.rows;
      this.applyTerminalInfo(termFrame.info, termFrame.writable);
      this.termScreen = createTerminalScreen(termFrame.info.cols, termFrame.info.rows, { scrollback: 1000 });
      this.termSeq = 0;
      this.termScreen.feed(termFrame.screen);
      this.termState = termFrame.info.state === 'running' ? 'ready' : 'exited';
      this.termBusy = false;
      this.termWritable = terminalInfoWritable(termFrame.info, termFrame.writable);
      this.flushTerminalNow();
      // Fit the PTY to whichever pane width is current when the attach
      // completes. This covers a reused terminal created in the other mode,
      // and toggling fullscreen while the attach was still opening.
      this.syncTerminalSizeForPane();
    } else if (termFrame.type === 'output') {
      if (this.termScreen === null) {
        this.termScreen = createTerminalScreen(this.termCols, this.termRows, { scrollback: 1000 });
      }
      this.termScreen.feed(termFrame.data);
      this.scheduleTerminalFlush();
    } else if (termFrame.type === 'state') {
      this.applyTerminalInfo(termFrame.info, termFrame.writable);
      if (termFrame.info.state !== 'running') {
        this.termState = 'exited';
        this.termWritable = false;
        this.termBusy = false;
        this.flushTerminalNow();
      } else if (this.termState === 'connecting' || this.termState === 'exited') {
        this.termState = 'ready';
      }
    } else if (termFrame.type === 'ack') {
      if (termFrame.refusal !== null) {
        this.termWritable = false;
        this.showActionToast(termFrame.refusal === 'read-only'
          ? '终端当前只读，输入被拒绝。' : '终端已结束，输入被拒绝。');
      }
    }
  }

  private sendTerminalInput(data: string): void {
    if (data.length === 0 || !this.termWritable || this.termState !== 'ready'
      || this.termMux === null || this.termStreamId.length === 0) {
      return;
    }
    this.termSeq += 1;
    const mux: NativeMuxClient = this.termMux;
    mux.send(buildMuxItem(this.termStreamId, buildTerminalInputWrite(this.termSeq, data))).then((ok: boolean) => {
      if (!ok && !this.disposed) {
        this.showActionToast('终端输入发送失败，请重试连接。');
      }
    }).catch(() => {
      if (!this.disposed) {
        this.showActionToast('终端输入发送异常，请重试连接。');
      }
    });
  }

  private onTerminalInputChange(value: string): void {
    const previous: string = this.termInput;
    this.termInput = value;
    if (!this.termWritable || this.termState !== 'ready') {
      return;
    }
    let common: number = 0;
    const shorter: number = previous.length < value.length ? previous.length : value.length;
    while (common < shorter && previous.charAt(common) === value.charAt(common)) {
      common += 1;
    }
    let payload: string = '';
    for (let index = common; index < previous.length; index++) {
      payload += '\u007f';
    }
    if (common < value.length) {
      payload += value.substring(common);
    }
    if (payload.length > 0) {
      this.sendTerminalInput(payload);
    }
  }

  private submitTerminalInput(): void {
    if (!this.termWritable || this.termState !== 'ready') {
      return;
    }
    if (this.termInput.length > 0) {
      // onChange already forwarded the visible characters; clear the draft
      // before Enter so the controlled TextInput resets immediately.
      this.termInput = '';
    }
    this.sendTerminalInput('\r');
  }

  private sendTerminalKey(data: string): void {
    if (!this.termWritable || this.termState !== 'ready') {
      return;
    }
    this.sendTerminalInput(data);
  }

  private newTerminal(): void {
    const sdk: NativeSessionSdk | null = this.sdk;
    const oldSession: string = this.termSessionId;
    const oldId: string = this.termId;
    this.detachTerminalStream();
    this.termReplacingId = oldId;
    if (sdk !== null && oldId.length > 0 && oldSession.length > 0 && !this.disposed) {
      sdk.call('terminal/close', buildTerminalCloseArgs(oldSession, oldId), 10000).then(() => {}).catch(() => {});
    }
    if (this.screen !== 'history' || this.historySessionId.length === 0) {
      return;
    }
    this.termSessionId = this.historySessionId;
    this.startNewTerminal();
  }

  private closeTerminal(): void {
    const sdk: NativeSessionSdk | null = this.sdk;
    const sessionId: string = this.termSessionId;
    const id: string = this.termId;
    if (sdk === null || id.length === 0 || sessionId.length === 0) {
      this.resetTerminalSession();
      if (this.screen === 'history' && this.historySessionId.length > 0) {
        this.termSessionId = this.historySessionId;
      }
      return;
    }
    this.detachTerminalStream();
    this.termToken += 1;
    const token: number = this.termToken;
    this.termState = 'connecting';
    this.termBusy = true;
    this.termMeta = '正在关闭终端…';
    sdk.call('terminal/close', buildTerminalCloseArgs(sessionId, id), 10000).then((outcome: RpcCallOutcome) => {
      if (this.disposed || token !== this.termToken) {
        return;
      }
      this.resetTerminalSession();
      if (this.screen === 'history' && this.historySessionId.length > 0) {
        this.termSessionId = this.historySessionId;
      }
      if (!outcome.ok) {
        this.showActionToast('关闭终端失败：' + outcome.message);
      }
    }).catch(() => {
      if (this.disposed || token !== this.termToken) {
        return;
      }
      this.resetTerminalSession();
      if (this.screen === 'history' && this.historySessionId.length > 0) {
        this.termSessionId = this.historySessionId;
      }
      this.showActionToast('关闭终端请求异常。');
    });
  }

  private timelineTaskExists(id: string): boolean {
    for (let t = 0; t < this.timelineTrees.length; t++) {
      const tasks: TimelineTask[] = this.timelineTrees[t].tasks;
      for (let k = 0; k < tasks.length; k++) {
        if (tasks[k].id === id) {
          return true;
        }
      }
    }
    return false;
  }

  private timelineReportExists(id: string): boolean {
    for (let index = 0; index < this.timelineReports.length; index++) {
      if (this.timelineReports[index].id === id) {
        return true;
      }
    }
    return false;
  }

  private timelineCurrentTree(): TimelineTree | null {
    if (this.timelineTrees.length === 0) {
      return null;
    }
    for (let index = 0; index < this.timelineTrees.length; index++) {
      if (this.timelineTrees[index].id === this.timelineActiveTreeId) {
        return this.timelineTrees[index];
      }
    }
    return this.timelineTrees[this.timelineTrees.length - 1];
  }

  private timelineCurrentTreeTitle(): string {
    const tree: TimelineTree | null = this.timelineCurrentTree();
    return tree === null ? '' : tree.title;
  }

  private timelineCurrentTasks(): TimelineTask[] {
    const tree: TimelineTree | null = this.timelineCurrentTree();
    return tree === null ? [] : tree.tasks;
  }

  private timelineCurrentLeaves(): TimelineTask[] {
    return timelineLeafTasks(this.timelineCurrentTasks());
  }

  private timelineCurrentMeasure(): TimelineMeasure {
    return timelineMeasure(this.timelineCurrentTasks());
  }

  private timelineFilteredLeaves(): TimelineTask[] {
    const leaves: TimelineTask[] = this.timelineCurrentLeaves();
    if (this.timelineFilter !== 'active') {
      return leaves;
    }
    const active: TimelineTask[] = [];
    for (let index = 0; index < leaves.length; index++) {
      if (leaves[index].status === 'active') {
        active.push(leaves[index]);
      }
    }
    return active;
  }

  private timelineActiveLeafCount(): number {
    const leaves: TimelineTask[] = this.timelineCurrentLeaves();
    let count: number = 0;
    for (let index = 0; index < leaves.length; index++) {
      if (leaves[index].status === 'active') {
        count += 1;
      }
    }
    return count;
  }

  private timelineLeavesCountLabel(): string {
    const leaves: TimelineTask[] = this.timelineCurrentLeaves();
    let done: number = 0;
    for (let index = 0; index < leaves.length; index++) {
      if (leaves[index].status === 'done') {
        done += 1;
      }
    }
    return String(done) + '/' + String(leaves.length) + ' 项子任务';
  }

  private timelineWorking(): boolean {
    return this.timelineCurrentMeasure().status === 'active' && this.composerTurnRunning;
  }

  private timelineElapsedLabel(): string {
    const tree: TimelineTree | null = this.timelineCurrentTree();
    if (tree === null) {
      return '<1m';
    }
    const ms: number = timelineElapsedMs(tree, tree.tasks, this.timelineNowMs, this.timelineWorking());
    return timelineFormatMinutes(ms);
  }

  private timelineRemainingLabel(): string {
    const measure: TimelineMeasure = this.timelineCurrentMeasure();
    if (measure.progress <= 0) {
      return '未知';
    }
    const tree: TimelineTree | null = this.timelineCurrentTree();
    if (tree === null) {
      return '未知';
    }
    const elapsed: number = timelineElapsedMs(tree, tree.tasks, this.timelineNowMs, true);
    const estimate: number | null = timelineEstimateRemainingMs(elapsed, measure.progress);
    return estimate === null ? '未知' : '约 ' + timelineFormatEstimate(estimate);
  }

  private timelineStatsLine(): string {
    if (this.timelineWorking()) {
      return '已用：' + this.timelineElapsedLabel() + ' · 预计剩余：' + this.timelineRemainingLabel();
    }
    return '已用：' + this.timelineElapsedLabel();
  }

  private timelineProgressValue(): number {
    return this.timelineCurrentMeasure().progress;
  }

  private timelineProgressWidth(): string {
    return timelineProgressPercent(this.timelineProgressValue()) + '%';
  }

  private timelineOverallStatus(): string {
    return this.timelineCurrentMeasure().status;
  }

  private timelineOverallStatusLabel(): string {
    return timelineStatusLabel(this.timelineOverallStatus());
  }

  private timelineOverallStatusColor(): ResourceColor {
    return this.timelineStatusColor(this.timelineOverallStatus());
  }

  private timelineOverallStatusBackground(): ResourceColor {
    return this.timelineStatusBackground(this.timelineOverallStatus());
  }

  private timelineStatusColor(status: string): ResourceColor {
    if (status === 'active' || status === 'done') {
      return $r('app.color.brand_text');
    }
    if (status === 'blocked') {
      return $r('app.color.error');
    }
    if (status === 'paused') {
      return $r('app.color.warning');
    }
    return $r('app.color.text_secondary');
  }

  private timelineStatusBackground(status: string): ResourceColor {
    if (status === 'active' || status === 'done') {
      return $r('app.color.brand_tint');
    }
    if (status === 'blocked') {
      return $r('app.color.error_bg');
    }
    if (status === 'paused') {
      return $r('app.color.warning_bg');
    }
    return $r('app.color.input_bg');
  }

  private timelineTaskProgressLabel(task: TimelineTask): string {
    if (task.status === 'done') {
      return '完成';
    }
    if (task.doneDone > 0 && task.doneTotal > 1) {
      return String(task.doneDone) + '/' + String(task.doneTotal);
    }
    return '';
  }

  private timelineTaskWeightLabel(task: TimelineTask): string {
    const rounded: number = Math.round(task.timeShare * 100) / 100;
    return String(rounded);
  }

  private timelineTaskUpdatedLabel(task: TimelineTask): string {
    return task.updatedAt > 0 ? this.formatClock(task.updatedAt) : '';
  }

  private timelineVisibleReportCount(): number {
    return timelineReportCount(this.timelineReports);
  }

  private timelineReportsForRender(): TimelineReport[] {
    return timelineVisibleReports(this.timelineReports, this.timelineReportsCap);
  }

  private timelineMoreReportsCount(): number {
    return Math.max(0, this.timelineVisibleReportCount() - this.timelineReportsCap);
  }

  private switchTimelineTab(tab: string): void {
    const next: string = tab === 'reports' ? 'reports' : 'tasks';
    if (this.timelineTab === next) {
      return;
    }
    this.timelineTab = next;
    this.timelineExpandedTaskId = '';
    this.timelineExpandedReportId = '';
    this.timelineEtaHintOpen = false;
  }

  private setTimelineFilter(scope: string): void {
    this.timelineFilter = scope === 'active' ? 'active' : 'all';
  }

  private toggleTimelineTask(id: string): void {
    this.timelineExpandedTaskId = this.timelineExpandedTaskId === id ? '' : id;
  }

  private toggleTimelineReport(id: string): void {
    this.timelineExpandedReportId = this.timelineExpandedReportId === id ? '' : id;
  }

  private showMoreTimelineReports(): void {
    this.timelineReportsCap += 20;
  }

  private toggleTimelineEtaHint(): void {
    this.timelineEtaHintOpen = !this.timelineEtaHintOpen;
  }

  /** Current active/archived pool before any origin or search/filter rule. */
  private rawSessionPool(): SessionSummary[] {
    const partition: ArchivedPartition = partitionSessionsByArchived(this.sessions, this.archivedIds);
    if (this.showArchived) {
      return partition.archived;
    }
    if (this.showArchivedMixed) {
      return this.sessions.slice();
    }
    return partition.active;
  }

  /**
   * P1-03e: Web's sidebar `sessionVisible` hides subagent/side rows. Apply the
   * same origin rule to both the project tree and the recent view. Returns a
   * fresh visible pool for the tree builders; the recent builder does its own
   * pass so it can report how many hidden-origin rows were excluded.
   */
  private treeBrowser(): SessionBrowserView {
    const pool: SessionSummary[] = filterSidebarSessions(this.rawSessionPool());
    if (this.officialTreeActive()) {
      return buildOfficialProjectBrowser(
        pool,
        this.sessionQuery,
        this.showArchived ? 'all' : this.sessionFilter,
        this.collapsedProjects,
        this.pinnedProjects,
        this.wsItems,
        this.wsPinnedIds,
        this.officialTreeIncludeEmptyProjects(),
      );
    }
    return buildSessionBrowser(
      pool,
      this.sessionQuery,
      this.showArchived ? 'all' : this.sessionFilter,
      this.collapsedProjects,
      this.pinnedProjects,
    );
  }

  private recentViewActive(): boolean {
    return this.sessionViewMode === 'recent';
  }

  /**
   * P1-03e/04e: local flat "最近" view over the loaded snapshot. Recency sort,
   * origin filter, pinned-first order and local paging all live in the pure
   * session-recent helper; no RPC or Host write happens here.
   */
  private recentBrowser(): RecentBrowserView {
    return buildRecentBrowser(
      this.rawSessionPool(),
      this.sessionQuery,
      this.showArchived ? 'all' : this.sessionFilter,
      this.wsPinnedIds,
      RECENT_PAGE_SIZE,
      this.recentVisibleLimit,
    );
  }

  /** Pinned rows lead in Host pin order, the rest keeps the caller order. */
  private pinnedSessionRowsFirst(rows: SessionSummary[]): SessionSummary[] {
    if (this.wsPinnedIds.length === 0) {
      return rows;
    }
    const byId: Map<string, SessionSummary> = new Map();
    for (let index = 0; index < rows.length; index++) {
      byId.set(rows[index].sessionId, rows[index]);
    }
    const included: Set<string> = new Set();
    const ordered: SessionSummary[] = [];
    for (let index = 0; index < this.wsPinnedIds.length; index++) {
      const row: SessionSummary | undefined = byId.get(this.wsPinnedIds[index]);
      if (row !== undefined && !included.has(row.sessionId)) {
        included.add(row.sessionId);
        ordered.push(row);
      }
    }
    for (let index = 0; index < rows.length; index++) {
      if (!included.has(rows[index].sessionId)) {
        ordered.push(rows[index]);
      }
    }
    return ordered;
  }

  /** DSH "最近更新": pinned rows first, then updatedAt descending. */
  private recencyFirst(rows: SessionSummary[]): SessionSummary[] {
    const sorted: SessionSummary[] = rows.slice();
    sorted.sort((left: SessionSummary, right: SessionSummary) => {
      if (right.updatedAt !== left.updatedAt) {
        return right.updatedAt - left.updatedAt;
      }
      return left.sessionId < right.sessionId ? -1 : left.sessionId > right.sessionId ? 1 : 0;
    });
    return this.pinnedSessionRowsFirst(sorted);
  }

  private recencyOrderedGroups(groups: SessionBrowserGroup[]): SessionBrowserGroup[] {
    const out: SessionBrowserGroup[] = [];
    for (let index = 0; index < groups.length; index++) {
      const group: SessionBrowserGroup = groups[index];
      const sessions: SessionSummary[] = this.recencyFirst(group.sessions);
      out.push({
        key: group.key,
        name: group.name,
        cwd: group.cwd,
        workspaceId: group.workspaceId,
        displayPath: group.displayPath,
        duplicateName: group.duplicateName,
        isNoProject: group.isNoProject,
        sessions: sessions,
        matchedCount: group.matchedCount,
        runningCount: group.runningCount,
        blankCount: group.blankCount,
        updatedAt: group.updatedAt,
        collapsed: group.collapsed,
        pinned: group.pinned,
      });
    }
    return out;
  }

  private normalizedProjectPath(path: string): string {
    let value: string = path.split('\\').join('/').toLowerCase();
    while (value.length > 1 && value.endsWith('/')) {
      value = value.substring(0, value.length - 1);
    }
    return value;
  }

  private isProjectAncestorPath(parentPath: string, childPath: string): boolean {
    const parent: string = this.normalizedProjectPath(parentPath);
    const child: string = this.normalizedProjectPath(childPath);
    return parent.length > 0 && child.length > parent.length && child.startsWith(parent + '/');
  }

  /** "按工作区树": order groups so a nested Workspace follows its nearest ancestor. */
  private workspaceTreeOrder(groups: SessionBrowserGroup[]): SessionBrowserGroup[] {
    if (groups.length <= 1) {
      return groups;
    }
    const parents: number[] = [];
    const children: number[][] = [];
    for (let index = 0; index < groups.length; index++) {
      parents.push(-1);
      children.push([]);
    }
    for (let child = 0; child < groups.length; child++) {
      let parent: number = -1;
      let parentLength: number = -1;
      for (let candidate = 0; candidate < groups.length; candidate++) {
        if (candidate === child || groups[candidate].isNoProject || groups[child].isNoProject) {
          continue;
        }
        if (this.isProjectAncestorPath(groups[candidate].cwd, groups[child].cwd)) {
          const length: number = this.normalizedProjectPath(groups[candidate].cwd).length;
          if (length > parentLength) {
            parentLength = length;
            parent = candidate;
          }
        }
      }
      parents[child] = parent;
      if (parent >= 0) {
        children[parent].push(child);
      }
    }
    const roots: number[] = [];
    for (let index = 0; index < groups.length; index++) {
      if (parents[index] < 0) {
        roots.push(index);
      }
    }
    const out: SessionBrowserGroup[] = [];
    const stack: number[] = roots.slice().reverse();
    while (stack.length > 0) {
      const index: number = stack.pop() as number;
      out.push(groups[index]);
      for (let child = children[index].length - 1; child >= 0; child--) {
        stack.push(children[index][child]);
      }
    }
    return out.length === groups.length ? out : groups;
  }

  private workspaceGroupDepth(group: SessionBrowserGroup): number {
    if (this.sessionGroupBy !== 'workspace-tree' || group.isNoProject || group.cwd.length === 0) {
      return 0;
    }
    let depth: number = 0;
    let currentPath: string = group.cwd;
    for (let step = 0; step < 8; step++) {
      let bestLength: number = -1;
      let nextPath: string = '';
      for (let index = 0; index < this.wsItems.length; index++) {
        const candidate: string = this.wsItems[index].path;
        if (this.isProjectAncestorPath(candidate, currentPath)) {
          const length: number = this.normalizedProjectPath(candidate).length;
          if (length > bestLength) {
            bestLength = length;
            nextPath = candidate;
          }
        }
      }
      if (bestLength < 0) {
        break;
      }
      depth += 1;
      currentPath = nextPath;
    }
    return Math.min(depth, 4);
  }

  private flatSessionBrowser(tree: SessionBrowserView): SessionBrowserView {
    const rows: SessionSummary[] = [];
    for (let g = 0; g < tree.groups.length; g++) {
      for (let s = 0; s < tree.groups[g].sessions.length; s++) {
        rows.push(tree.groups[g].sessions[s]);
      }
    }
    const ordered: SessionSummary[] = this.sessionOrderBy === 'updated'
      ? this.recencyFirst(rows)
      : this.pinnedSessionRowsFirst(rows);
    const groups: SessionBrowserGroup[] = [];
    if (ordered.length > 0) {
      let latest: number = 0;
      for (let index = 0; index < ordered.length; index++) {
        if (ordered[index].updatedAt > latest) {
          latest = ordered[index].updatedAt;
        }
      }
      groups.push({
        key: '__flat__',
        name: '全部会话',
        cwd: '',
        workspaceId: '',
        displayPath: '',
        duplicateName: false,
        isNoProject: true,
        sessions: ordered,
        matchedCount: ordered.length,
        runningCount: tree.running,
        blankCount: tree.blank,
        updatedAt: latest,
        collapsed: false,
        pinned: false,
      });
    }
    return {
      query: tree.query,
      filter: tree.filter,
      total: tree.total,
      matched: tree.matched,
      running: tree.running,
      blank: tree.blank,
      groupCount: groups.length,
      groups: groups,
      hasSearchOrFilter: tree.hasSearchOrFilter,
      hasNoMatch: tree.hasNoMatch,
      emptyAll: tree.emptyAll,
    };
  }

  /**
   * Summary/empty-state view consumed by the workspace sidebar.
   * Tree mode returns the tree derivation with the selected sort; flat mode
   * collapses the matched rows into one section. Recent mode keeps its local
   * paged view for compatibility (no longer reachable from the view menu).
   */
  private sessionBrowser(): SessionBrowserView {
    const tree: SessionBrowserView = this.treeBrowser();
    if (this.recentViewActive()) {
      const recent: RecentBrowserView = this.recentBrowser();
      return {
        query: tree.query,
        filter: tree.filter,
        total: recent.total,
        matched: recent.matched,
        running: recent.running,
        blank: recent.blank,
        groupCount: recent.matched > 0 ? 1 : 0,
        groups: tree.groups,
        hasSearchOrFilter: recent.hasSearchOrFilter,
        hasNoMatch: recent.hasNoMatch || (recent.emptyAll && this.sessions.length > 0),
        emptyAll: recent.emptyAll,
      };
    }
    if (this.sessionGroupBy === 'flat') {
      return this.flatSessionBrowser(tree);
    }
    let groups: SessionBrowserGroup[] = tree.groups;
    if (this.sessionOrderBy === 'updated') {
      groups = this.recencyOrderedGroups(groups);
    }
    if (this.sessionGroupBy === 'workspace-tree') {
      groups = this.workspaceTreeOrder(groups);
    }
    return {
      query: tree.query,
      filter: tree.filter,
      total: tree.total,
      matched: tree.matched,
      running: tree.running,
      blank: tree.blank,
      groupCount: groups.length,
      groups: groups,
      hasSearchOrFilter: tree.hasSearchOrFilter,
      hasNoMatch: tree.hasNoMatch,
      emptyAll: tree.emptyAll,
    };
  }

  /** Owning project/un-grouped group for a recent row (menu + group label). */
  private recentOwnerGroup(item: SessionSummary): SessionBrowserGroup {
    const groups: SessionBrowserGroup[] = this.treeBrowser().groups;
    for (let groupIndex = 0; groupIndex < groups.length; groupIndex++) {
      const group: SessionBrowserGroup = groups[groupIndex];
      for (let rowIndex = 0; rowIndex < group.sessions.length; rowIndex++) {
        if (group.sessions[rowIndex].sessionId === item.sessionId) {
          return group;
        }
      }
    }
    return {
      key: '__recent_fallback__',
      name: '最近会话',
      cwd: item.cwd,
      workspaceId: '',
      displayPath: sessionDisplayPath(item.cwd),
      duplicateName: false,
      isNoProject: true,
      sessions: [item],
      matchedCount: 1,
      runningCount: item.running ? 1 : 0,
      blankCount: item.blank ? 1 : 0,
      updatedAt: item.updatedAt,
      collapsed: false,
      pinned: false,
    };
  }

  /**
   * P1-03f (R-L1): rebuild a recent row whenever its rendered content or its
   * owner/archived/pinned context changes, even when sessionId is unchanged
   * (ForEach diffs by key alone; see projectRenderKey for the tree groups).
   */
  private recentRowKey(item: SessionSummary): string {
    const owner: SessionBrowserGroup = this.recentOwnerGroup(item);
    return recentRowRenderKey(
      item,
      this.listVersion,
      this.wsTreeRev,
      `${owner.name}\u0002${owner.cwd}`,
      this.archivedIds.includes(item.sessionId),
      this.wsPinnedIds.includes(item.sessionId),
    );
  }

  private recentPagingText(): string {
    const recent: RecentBrowserView = this.recentBrowser();
    return `已显示 ${recent.visibleRows.length} / ${recent.matched} 条`
      + (recent.hasMore ? ` · 还有 ${recent.remaining} 条` : ' · 已全部显示');
  }

  private recentLoadMoreLabel(): string {
    const recent: RecentBrowserView = this.recentBrowser();
    return `加载更多（剩余 ${recent.remaining}）`;
  }

  /**
   * P1-03c: once the Host workspace baseline/increments are ready with at
   * least one project, group by official project membership; otherwise keep
   * the cwd local fallback (offline/error/degraded). The tree is read-only and
   * still driven by the loaded session/list snapshot + workspace/follow sets.
   */
  private officialTreeActive(): boolean {
    // P1-03h: a ready baseline with 0 Host projects is authoritative too:
    // show all sessions under 未分组 and keep 新项目 reachable for the first project.
    return workspaceTreeIsOfficial(this.wsFollowState);
  }

  /**
   * P1-03d: mirror Web's default workspace tree by keeping zero-session Host
   * projects visible only in the unfiltered active view. Search, status filter
   * and archived-only views still hide groups without matched rows.
   */
  private officialTreeIncludeEmptyProjects(): boolean {
    return !this.showArchived && this.sessionQuery.trim().length === 0
      && normalizeStatusFilter(this.sessionFilter) === 'all';
  }

  private hostProjectGroupCount(): number {
    const groups: SessionBrowserGroup[] = this.sessionBrowser().groups;
    let count: number = 0;
    for (let index = 0; index < groups.length; index++) {
      if (isHostProjectGroupKey(groups[index].key)) {
        count += 1;
      }
    }
    return count;
  }

  private ungroupedMatchedCount(): number {
    const groups: SessionBrowserGroup[] = this.sessionBrowser().groups;
    for (let index = 0; index < groups.length; index++) {
      if (groups[index].isNoProject) {
        return groups[index].matchedCount;
      }
    }
    return 0;
  }

  private groupingModeLabel(): string {
    if (this.recentViewActive()) {
      if (this.showArchived) {
        return `最近视图（已归档）：最近更新倒序（本机）· 置顶优先 · 已排除 subagent/side · 每页 ${RECENT_PAGE_SIZE} 条`;
      }
      return `最近视图：最近更新倒序（本机）· 置顶优先 · 已排除 subagent/side · 每页 ${RECENT_PAGE_SIZE} 条`;
    }
    if (this.officialTreeActive()) {
      return `项目树：Host 项目 ${this.hostProjectGroupCount()} 个 + 未分组会话 ${this.ungroupedMatchedCount()} 个（workspace/follow）`;
    }
    return '按目录分组（cwd 本机降级）';
  }

  private resetRecentPaging(): void {
    this.recentVisibleLimit = RECENT_PAGE_SIZE;
  }

  private setSessionViewMode(mode: string): void {
    const next: string = mode === 'recent' ? 'recent' : 'tree';
    if (this.sessionViewMode === next) {
      return;
    }
    this.sessionViewMode = next;
    this.resetRecentPaging();
  }

  private setSessionGroupBy(mode: string): void {
    this.sessionGroupBy = mode === 'workspace-tree' ? 'workspace-tree' : (mode === 'flat' ? 'flat' : 'workspace');
    this.resetSidebarPaging();
    this.ensureSidebarDefaults();
  }

  private setSessionOrderBy(mode: string): void {
    this.sessionOrderBy = mode === 'manual' ? 'manual' : 'updated';
    this.resetSidebarPaging();
    this.ensureSidebarDefaults();
  }

  private setArchiveFilter(mode: string): void {
    const next: string = mode === 'only' ? 'only' : (mode === 'show' ? 'show' : 'hide');
    this.archiveFilter = next;
    this.showArchived = next === 'only';
    this.showArchivedMixed = next === 'show';
    this.resetRecentPaging();
    this.resetSidebarPaging();
    this.ensureSidebarDefaults();
  }

  private openViewMenu(): void {
    this.viewMenuOpen = true;
  }

  private closeViewMenu(): void {
    this.viewMenuOpen = false;
  }

  private loadMoreRecent(): void {
    const recent: RecentBrowserView = this.recentBrowser();
    if (!recent.hasMore) {
      return;
    }
    this.recentVisibleLimit = recent.visibleLimit + RECENT_PAGE_SIZE;
  }

  private onSessionQueryChange(value: string): void {
    this.sessionQuery = value;
    this.resetRecentPaging();
    this.resetSidebarPaging();
    this.expandSidebarSearchResults();
  }

  /**
   * While a search query is active every workspace that actually contains a
   * match is expanded, so results are never hidden under a collapsed header
   * left over from the default current-workspace focus.
   */
  private expandSidebarSearchResults(): void {
    if (this.sessionGroupBy === 'flat') {
      return;
    }
    if (this.sessionQuery.trim().length === 0) {
      this.ensureSidebarDefaults(true);
      return;
    }
    const groups: SessionBrowserGroup[] = this.sessionBrowser().groups;
    if (groups.length === 0) {
      return;
    }
    const collapsed: string[] = [];
    for (let index = 0; index < groups.length; index++) {
      if (groups[index].matchedCount === 0) {
        collapsed.push(groups[index].key);
      }
    }
    this.collapsedProjects = collapsed;
    this.sidebarDefaultsSignature = '';
  }

  private setSessionFilter(next: string): void {
    this.showArchived = false;
    this.sessionFilter = normalizeStatusFilter(next);
    this.resetRecentPaging();
  }

  private toggleArchivedView(): void {
    this.setArchiveFilter(this.archiveFilter === 'only' ? 'hide' : 'only');
  }

  private clearSessionFilters(): void {
    this.sessionQuery = '';
    this.sessionFilter = 'all';
    this.setArchiveFilter('hide');
    this.resetRecentPaging();
    this.resetSidebarPaging();
  }

  private toggleProjectCollapsed(key: string): void {
    this.collapsedProjects = toggleKey(this.collapsedProjects, key);
  }

  private resetSidebarPaging(): void {
    this.sidebarVisibleCap = SIDEBAR_PAGE_SIZE;
  }

  /**
   * Bound the number of rows built for one expanded group. Large hosts have
   * hundreds of ungrouped sessions; rendering them all in a Scroll blocks the
   * UI for seconds. The user can grow the window in SIDEBAR_PAGE_SIZE steps.
   */
  private sidebarSessionsFor(group: SessionBrowserGroup): SessionSummary[] {
    if (group.sessions.length <= this.sidebarVisibleCap) {
      return group.sessions;
    }
    return group.sessions.slice(0, this.sidebarVisibleCap);
  }

  private sidebarRemainingCount(group: SessionBrowserGroup): number {
    const remaining: number = group.sessions.length - this.sidebarVisibleCap;
    return remaining > 0 ? remaining : 0;
  }

  private showMoreSidebarSessions(): void {
    this.sidebarVisibleCap += SIDEBAR_PAGE_SIZE;
  }

  private sidebarTargetGroupKey(groups: SessionBrowserGroup[]): string {
    if (this.historySessionId.length > 0) {
      for (let g = 0; g < groups.length; g++) {
        for (let s = 0; s < groups[g].sessions.length; s++) {
          if (groups[g].sessions[s].sessionId === this.historySessionId) {
            return groups[g].key;
          }
        }
      }
    }
    for (let g = 0; g < groups.length; g++) {
      if (groups[g].sessions.length > 0) {
        return groups[g].key;
      }
    }
    return '';
  }

  /**
   * DSH Web-like initial expansion: only the current conversation's workspace
   * is open; every other workspace is a header until tapped. Recomputed when
   * the group layout changes (first load, workspace baseline, view option),
   * but left alone while the user toggles groups.
   */
  private ensureSidebarDefaults(force: boolean = false): void {
    const groups: SessionBrowserGroup[] = this.sessionBrowser().groups;
    if (groups.length === 0) {
      return;
    }
    let signature: string = this.sessionGroupBy + '|' + this.sessionOrderBy;
    for (let g = 0; g < groups.length; g++) {
      signature += '|' + groups[g].key;
    }
    if (!force && signature === this.sidebarDefaultsSignature) {
      return;
    }
    this.sidebarDefaultsSignature = signature;
    const targetKey: string = this.sidebarTargetGroupKey(groups);
    const collapsed: string[] = [];
    for (let g = 0; g < groups.length; g++) {
      if (groups[g].key !== targetKey) {
        collapsed.push(groups[g].key);
      }
    }
    this.collapsedProjects = collapsed;
  }

  private revealSidebarGroupForSession(sessionId: string): void {
    if (sessionId.length === 0) {
      return;
    }
    const groups: SessionBrowserGroup[] = this.sessionBrowser().groups;
    for (let g = 0; g < groups.length; g++) {
      for (let s = 0; s < groups[g].sessions.length; s++) {
        if (groups[g].sessions[s].sessionId === sessionId) {
          if (this.collapsedProjects.includes(groups[g].key)) {
            this.collapsedProjects = this.collapsedProjects.filter((key: string) => key !== groups[g].key);
          }
          return;
        }
      }
    }
  }

  /**
   * Bring the current workspace's header to the top of the drawer list.
   * With ensureSidebarDefaults(true) every other group is collapsed, so each
   * preceding header is a fixed 40vp row + 1vp column spacing.
   */
  private scrollSidebarToCurrent(): void {
    if (this.sessionGroupBy === 'flat') {
      try {
        this.sidebarScroller.scrollTo({ xOffset: 0, yOffset: 0 });
      } catch (error) {
        // The list may not be mounted in this frame; a later open retries.
      }
      return;
    }
    const groups: SessionBrowserGroup[] = this.sessionBrowser().groups;
    if (groups.length === 0) {
      return;
    }
    const targetKey: string = this.sidebarTargetGroupKey(groups);
    let targetIndex: number = 0;
    for (let g = 0; g < groups.length; g++) {
      if (groups[g].key === targetKey) {
        targetIndex = g;
        break;
      }
    }
    const offset: number = targetIndex <= 0 ? 0 : 4 + targetIndex * 41;
    try {
      this.sidebarScroller.scrollTo({ xOffset: 0, yOffset: offset });
    } catch (error) {
      // Best-effort only: the current group stays expanded regardless.
    }
  }

  private toggleProjectPinned(key: string): void {
    this.pinnedProjects = toggleKey(this.pinnedProjects, key);
  }

  private activeFilterLabel(): string {
    return sessionStatusFilterLabel(normalizeStatusFilter(this.sessionFilter));
  }

  private archiveStatusLabel(): string {
    if (this.wsFollowState === 'ready') {
      return `workspace/follow 已连通 · 已归档 ${this.archivedIds.length}`;
    }
    if (this.wsFollowState === 'connecting') {
      return 'workspace/follow 连接中…';
    }
    if (this.wsFollowState === 'error') {
      return 'workspace/follow 回读失败（刷新可重试）';
    }
    return 'workspace/follow 未启动';
  }

  private listSummaryText(): string {
    if (this.recentViewActive()) {
      const recent: RecentBrowserView = this.recentBrowser();
      const originNote: string = recent.excludedOriginCount > 0
        ? ` · 已排除 subagent/side ${recent.excludedOriginCount}` : '';
      const pageNote: string = ` · 已显示 ${recent.visibleRows.length}/${recent.matched}`
        + (recent.hasMore ? ` · 还有 ${recent.remaining}` : '');
      if (this.showArchived) {
        return recent.hasSearchOrFilter
          ? `最近（已归档）· 匹配 ${recent.matched} / ${recent.total}${pageNote}${originNote}`
          : `最近（已归档）· 共 ${recent.total} 个会话${pageNote}${originNote}`;
      }
      if (recent.hasSearchOrFilter) {
        return `最近 · 匹配 ${recent.matched} / ${recent.total}${pageNote}${originNote}`;
      }
      return `最近 · 共 ${recent.total} 个会话${pageNote}${originNote}`;
    }
    const browser: SessionBrowserView = this.sessionBrowser();
    const archived: number = this.archivedIds.length;
    if (this.officialTreeActive()) {
      const hostCount: number = this.hostProjectGroupCount();
      const ungrouped: number = this.ungroupedMatchedCount();
      if (this.showArchived) {
        return browser.hasSearchOrFilter
          ? `匹配 ${browser.matched} / ${browser.total} 个已归档会话 · Host 项目 ${hostCount} 个 · 未分组 ${ungrouped}`
          : `已归档 ${archived} 个会话 · Host 项目 ${hostCount} 个 · 未分组 ${ungrouped}`;
      }
      if (browser.hasSearchOrFilter) {
        return `匹配 ${browser.matched} / ${browser.total} · Host 项目 ${hostCount} 个 · 未分组 ${ungrouped}`;
      }
      if (archived > 0) {
        return `共 ${browser.total} 个活跃会话 · 已归档 ${archived} · Host 项目 ${hostCount} 个 · 未分组 ${ungrouped}`;
      }
      return `共 ${browser.total} 个会话 · Host 项目 ${hostCount} 个 · 未分组 ${ungrouped}`;
    }
    if (this.showArchived) {
      return browser.hasSearchOrFilter
        ? `匹配 ${browser.matched} / ${browser.total} 个已归档会话 · ${browser.groupCount} 个项目`
        : `已归档 ${archived} 个会话 · ${browser.groupCount} 个项目`;
    }
    if (browser.hasSearchOrFilter) {
      return `匹配 ${browser.matched} / ${browser.total} · ${browser.groupCount} 个项目`;
    }
    if (archived > 0) {
      return `共 ${browser.total} 个活跃会话 · 已归档 ${archived} · ${browser.groupCount} 个项目`;
    }
    return `共 ${browser.total} 个会话 · ${browser.groupCount} 个项目`;
  }

  private filterDetailText(): string {
    if (this.recentViewActive()) {
      const recent: RecentBrowserView = this.recentBrowser();
      const stateLabel: string = this.showArchived ? '已归档' : `状态筛选：${this.activeFilterLabel()}`;
      return `视图：最近 · ${stateLabel} · 匹配中运行中 ${recent.running} · 空对话 ${recent.blank}`
        + ` · 仅当前列表 · 已排除 subagent/side ${recent.excludedOriginCount}`;
    }
    const browser: SessionBrowserView = this.sessionBrowser();
    const modeSuffix: string = this.officialTreeActive() ? ' · 分组：Host 项目 + 未分组' : '';
    if (this.showArchived) {
      return `视图：已归档 · 匹配中运行中 ${browser.running} · 空对话 ${browser.blank} · 仅当前列表${modeSuffix}`;
    }
    return `状态筛选：${this.activeFilterLabel()} · 匹配中运行中 ${browser.running} · 空对话 ${browser.blank} · 仅当前列表${modeSuffix}`;
  }

  private noMatchMessage(): string {
    const query: string = this.sessionQuery.trim();
    if (this.recentViewActive()) {
      const recent: RecentBrowserView = this.recentBrowser();
      if (this.showArchived) {
        if (query.length > 0) {
          return `最近（已归档）视图中没有符合“${query}”的会话；搜索/筛选仅作用于当前已加载的 ${this.sessions.length} 个会话，已排除 subagent/side ${recent.excludedOriginCount} 个。`;
        }
        return `当前没有可显示的已归档会话（已排除 subagent/side ${recent.excludedOriginCount} 个）；归档状态来自 workspace/follow 基线，归档不会删除会话或消息。`;
      }
      if (query.length > 0) {
        return `最近视图中没有符合“${query}”${this.sessionFilter !== 'all' ? ' 且状态为“' + this.activeFilterLabel() + '”' : ''} 的会话；搜索/筛选仅作用于当前已加载的 ${this.sessions.length} 个会话，已排除 subagent/side ${recent.excludedOriginCount} 个。`;
      }
      if (recent.total === 0 && recent.excludedOriginCount > 0) {
        return `当前 ${recent.excludedOriginCount} 个会话的 origin 为 subagent/side（子代理/侧聊），与 Web 侧栏一致不在最近视图/项目树显示；暂无普通会话。`;
      }
      if (this.archivedIds.length > 0 && this.sessionFilter === 'all') {
        return `最近视图当前没有活跃会话（已归档 ${this.archivedIds.length} 个）；请切到「已归档」查看或恢复。`;
      }
      return `最近视图在当前状态筛选“${this.activeFilterLabel()}”下没有会话；筛选仅作用于当前已加载的 ${this.sessions.length} 个会话。`;
    }
    const projectNote: string = this.officialTreeActive()
      ? ' 项目归属来自 workspace/follow 的 items/sessionIds；未加入任何项目的会话列在未分组会话。' : '';
    if (this.showArchived) {
      if (query.length > 0) {
      return `已归档视图中没有符合“${query}”的会话；搜索仅作用于当前已加载的 ${this.sessions.length} 个会话。${projectNote}`;
    }
      return `当前没有已归档会话；归档状态来自 workspace/follow 基线，归档不会删除会话或消息。${projectNote}`;
    }
    if (query.length > 0) {
      return `没有符合“${query}”${this.sessionFilter !== 'all' ? ' 且状态为“' + this.activeFilterLabel() + '”' : ''} 的会话；搜索/筛选仅作用于当前已加载的 ${this.sessions.length} 个会话。${projectNote}`;
    }
    if (this.archivedIds.length > 0 && this.sessionFilter === 'all') {
      return `当前没有活跃会话（已归档 ${this.archivedIds.length} 个）；请切到「已归档」查看或恢复。`;
    }
    return `当前状态筛选“${this.activeFilterLabel()}”下没有会话；筛选仅作用于当前已加载的 ${this.sessions.length} 个会话。${projectNote}`;
  }

  /**
   * ArkUI ForEach diffs by key alone: a project key that stays the same while
   * its matched rows change would keep stale children (observed on device when
   * a search kept the same cwd group). Include the view revision + local
   * preference bits so the group subtree is rebuilt whenever its content can
   * change; session rows inside it still use their stable sessionId as key.
   */
  private projectRenderKey(group: SessionBrowserGroup): string {
    // Called once per sidebar row by ForEach key evaluation. Keep this O(1):
    // rebuilding sessionBrowser() here turned a 500-row render into hundreds of
    // full 1000-session tree builds (and seconds of frozen UI).
    return `${this.listVersion}|${this.sessionQuery}|${this.sessionFilter}|${this.showArchived ? 'v' : 'a'}|${this.archivedIds.join(',')}|${group.key}|`
      + `${this.archiveFilter}|${this.sessionGroupBy}|${this.sessionOrderBy}|`
      + `${this.wsTreeRev}|${this.wsPinnedIds.join(',')}|${this.wsItems.length}|`
      + `${group.collapsed ? 'c' : 'e'}|${group.pinned ? 'p' : 'n'}|${group.matchedCount}|${group.sessions.length}|`
      + `${this.createBusy ? 'b' : 'i'}|${this.createTargetKey}|${this.createPhase}|`
      + `${this.renameBusy ? 'r' : 'n'}|${this.renameOpen ? 'o' : 'c'}|${this.sessionMenuOpen ? 'm' : 'x'}|${this.renamePhase}|`
      + `${this.archiveBusy ? 'B' : 'b'}|${this.archiveOpen ? 'A' : 'a'}|${this.archivePhase}|`
      + `${this.projectMenuOpen ? 'P' : 'p'}|${this.projectAdminOpen ? 'A' : 'a'}|${this.projectAdminBusy ? 'B' : 'b'}|${this.projectAdminPhase}`;
  }

  // -------------------------------------------------------------------------
  // P1-03b/04b: create a session in a cwd project, then verify session/list.
  // One POST only; no automatic retry (omitted sessionId has no idempotency key).
  // -------------------------------------------------------------------------

  private isCreateBlocked(): boolean {
    return this.createBusy || this.createPhase === 'error' || this.createPhase === 'uncertain'
      || this.renameBusy || this.renameOpen || this.sessionMenuOpen || this.archiveBusy || this.archiveOpen
      || this.projectMenuOpen || this.projectAdminBusy || this.projectAdminOpen;
  }

  private newSessionInGroup(group: SessionBrowserGroup): void {
    if (this.readLinkWriteFrozen()) {
      this.createMessage = '实时通道正在重连，暂时不能新建会话；恢复后会重新读取列表，请稍后重试。';
      return;
    }
    if (this.isCreateBlocked()) {
      return;
    }
    if (this.renamePhase === 'success') {
      this.dismissRenameNotice();
    }
    if (this.archivePhase === 'success') {
      this.dismissArchiveNotice();
    }
    if (group.isNoProject || group.cwd.length === 0) {
      this.createPhase = 'error';
      this.createMessage = '无项目目录的会话组不能作为新建 cwd；请选择有路径的项目。';
      return;
    }
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null || this.disposed) {
      return;
    }
    this.createPhase = 'creating';
    this.createBusy = true;
    this.createTargetKey = group.key;
    this.createTargetName = group.name;
    this.createdSessionId = '';
    this.createdTitle = '';
    this.createdCwd = '';
    this.createdMembershipVerified = false;
    this.pendingCreateWorkspaceId = group.workspaceId;
    this.createStartedAt = Date.now();
    const createArgs: SessionCreateArgs = group.workspaceId.length > 0
      ? buildWorkspaceSessionCreateArgs(group.workspaceId)
      : buildSessionCreateArgs(group.cwd);
    this.createMessage = group.workspaceId.length > 0
      ? `正在按 Host 项目新建会话（${group.name} · workspaceId 归属一次 session/create）…`
      : `正在按项目目录新建会话（${group.name} · ${sessionDisplayPath(group.cwd)}）…`;
    sdk.call('session/create', createArgs, 15000).then((outcome: RpcCallOutcome) => {
      if (this.disposed) {
        return;
      }
      if (!outcome.ok) {
        this.createBusy = false;
        this.createPhase = 'error';
        this.createMessage = `新建失败（${outcome.message}）；未自动重试。请先点「回读会话列表」确认是否已创建，再决定是否手动重试。`;
        hilog.warn(DOMAIN, TAG, 'native create failed: phase=%{public}s status=%{public}d',
          outcome.phase, outcome.status);
        return;
      }
      const created = parseSessionCreateValue(outcome.value);
      if (created === null) {
        this.createBusy = false;
        this.createPhase = 'uncertain';
        this.createMessage = 'session/create 响应缺少有效 sessionId（协议异常）；未自动重试，请点「回读会话列表」确认。';
        hilog.warn(DOMAIN, TAG, 'native create invalid response shape');
        return;
      }
      this.pendingCreateId = created.sessionId;
      this.pendingCreateCwd = group.cwd;
      this.pendingCreateName = group.name;
      this.pendingCreateKey = group.key;
      this.createMessage = group.workspaceId.length > 0
        ? `已受理新建（${shortSessionId(created.sessionId)}），正在回读 session/list 核对 cwd 与 workspace/follow 项目成员…`
        : `已受理新建（${shortSessionId(created.sessionId)}），正在回读 session/list 核对 cwd…`;
      this.collapsedProjects = this.collapsedProjects.filter((key: string) => key !== group.key);
      this.clearSessionFilters();
      this.loadSessions();
    }).catch(() => {
      if (this.disposed) {
        return;
      }
      this.createBusy = false;
      this.createPhase = 'uncertain';
      this.createMessage = 'session/create 回执不确定（未收到有效结果）；未自动重试。请点「回读会话列表」确认，不要直接重复新建。';
      hilog.warn(DOMAIN, TAG, 'native create rejected');
    });
  }

  private failCreateReadback(reason: string): void {
    if (this.pendingCreateId.length === 0) {
      return;
    }
    this.createBusy = false;
    this.createPhase = 'uncertain';
    this.createMessage = `已提交新建（${shortSessionId(this.pendingCreateId)}），但会话列表回读失败（${reason}）；未自动重试。请点「回读会话列表」确认。`;
  }

  private finishCreateReadback(items: SessionSummary[]): void {
    if (this.pendingCreateId.length > 0) {
      const sid: string = this.pendingCreateId;
      const cwd: string = this.pendingCreateCwd;
      const name: string = this.pendingCreateName;
      const result = classifyCreateReadback(items, sid, cwd);
      this.pendingCreateId = '';
      this.pendingCreateCwd = '';
      this.pendingCreateName = '';
      this.pendingCreateKey = '';
      this.createBusy = false;
      if (result.kind === 'verified' && result.item !== null) {
        this.createPhase = 'success';
        this.createdSessionId = sid;
        this.createdTitle = sessionTitleOf(result.item);
        this.createdCwd = result.item.cwd;
        let membershipSuffix: string = '';
        if (this.pendingCreateWorkspaceId.length > 0) {
          const member: boolean = this.wsFollow.items.some((project: WorkspaceProjectSummary) => {
            return project.workspaceId === this.pendingCreateWorkspaceId && project.sessionIds.includes(sid);
          });
          if (member) {
            this.createdMembershipVerified = true;
            membershipSuffix = ' · Host 项目成员已回读';
          } else {
            membershipSuffix = ' · 等待 workspace/follow 项目成员更新';
          }
        }
        this.createMessage = `已新建并回读：${this.createdTitle} · 项目 ${name} · cwd ${sessionDisplayPath(result.item.cwd)}${membershipSuffix}（${Date.now() - this.createStartedAt} ms）`;
        this.showActionToast('已新建会话：' + this.createdTitle);
        hilog.info(DOMAIN, TAG, 'native create verified: cwd matched; list count=%{public}d', items.length);
        return;
      }
      if (result.kind === 'cwd-mismatch' && result.item !== null) {
        this.createPhase = 'error';
        this.createdSessionId = sid;
        this.createdTitle = sessionTitleOf(result.item);
        this.createdCwd = result.item.cwd;
        this.createMessage = `已创建会话（${shortSessionId(sid)}），但回读 cwd 与请求不一致（请求 ${sessionDisplayPath(cwd)}，实际 ${sessionDisplayPath(result.item.cwd)}）；未自动重试。`;
        return;
      }
      this.createPhase = 'error';
      this.createMessage = `已收到 sessionId（${shortSessionId(sid)}），但当前 session/list 回读未找到；未自动重试。请点「回读会话列表」确认，不要直接重复新建。`;
      return;
    }
    // A later successful list read is the safe gate for enabling create again
    // after an error/uncertain notice; it never re-sends session/create.
    if (this.createPhase === 'error' || this.createPhase === 'uncertain') {
      this.createPhase = 'idle';
      this.createBusy = false;
      this.createMessage = '';
    }
  }

  private retryCreateReadback(): void {
    if (this.createBusy) {
      return;
    }
    this.createMessage = '正在重新读取 session/list 核对新建结果…';
    this.loadSessions();
  }

  private dismissCreateNotice(): void {
    if (this.createPhase === 'success') {
      this.createPhase = 'idle';
      this.createMessage = '';
    }
  }

  private openCreatedSession(): void {
    const item: SessionSummary | null = findSessionById(this.sessions, this.createdSessionId);
    if (item === null) {
      this.createMessage = `当前列表未找到新建会话（${shortSessionId(this.createdSessionId)}）；请重新读取会话列表。`;
      return;
    }
    this.openHistory(item);
  }

  // -------------------------------------------------------------------------
  // P1-04c: long-press session action menu + session/rename with readback.
  // One explicit POST only; a rejected/uncertain result never auto-retries.
  // -------------------------------------------------------------------------

  private openSessionMenu(item: SessionSummary, group: SessionBrowserGroup): void {
    if (this.disposed || this.createBusy || this.renameBusy || this.renameOpen || this.sessionMenuOpen
      || this.archiveBusy || this.archiveOpen || this.projectMenuOpen || this.projectAdminBusy || this.projectAdminOpen) {
      return;
    }
    this.sessionMenuId = item.sessionId;
    this.sessionMenuTitle = sessionTitleOf(item);
    this.sessionMenuRawTitle = item.title;
    this.sessionMenuGroup = group.name;
    this.sessionMenuCwd = sessionDisplayPath(item.cwd);
    this.sessionMenuArchived = this.archivedIds.includes(item.sessionId);
    this.sessionMenuOpen = true;
  }

  private closeSessionMenu(): void {
    if (this.renameBusy || this.renameOpen || this.archiveBusy || this.archiveOpen
      || this.projectMenuOpen || this.projectAdminBusy || this.projectAdminOpen) {
      return;
    }
    this.sessionMenuOpen = false;
  }

  private beginRenameFromMenu(): void {
    if (this.renameBusy || this.sessionMenuId.length === 0) {
      return;
    }
    if (this.createPhase === 'success') {
      this.dismissCreateNotice();
    }
    if (this.archivePhase === 'success') {
      this.dismissArchiveNotice();
    }
    this.sessionMenuOpen = false;
    this.renameTargetId = this.sessionMenuId;
    this.renameTargetTitle = this.sessionMenuTitle;
    this.renameTargetCwd = this.sessionMenuCwd;
    this.renameInput = this.sessionMenuRawTitle;
    this.renameError = '';
    this.renameMessage = '';
    this.renamePhase = 'idle';
    this.renameBusy = false;
    this.renameOpen = true;
    this.renamedSeq = -1;
    this.pendingRenameId = '';
    this.pendingRenameTitle = '';
    this.renameStartedAt = 0;
  }

  // -------------------------------------------------------------------------
  // P1-04d: archive/restore. One explicit write RPC, then a fresh
  // workspace/follow baseline must show the expected archived membership.
  // No optimistic hide and no automatic retry on rejection/uncertainty.
  // -------------------------------------------------------------------------

  private archiveActionLabel(): string {
    return this.archiveDesiredArchived ? '归档' : '恢复';
  }

  private archivePrimaryLabel(): string {
    if (this.archivePhase === 'submitting') {
      return `正在${this.archiveActionLabel()}…`;
    }
    if (this.archivePhase === 'readback') {
      return '正在回读归档集合…';
    }
    if (this.archivePhase === 'rejected') {
      return `重新${this.archiveActionLabel()}`;
    }
    if (this.archivePhase === 'uncertain' || this.archivePhase === 'mismatch' || this.archivePhase === 'missing') {
      return '重新读取归档状态';
    }
    return `确认${this.archiveActionLabel()}`;
  }

  private archivePrimaryEnabled(): boolean {
    return !this.archiveBusy && this.archiveTargetId.length > 0;
  }

  private archiveIsReadbackOnly(): boolean {
    return this.archivePhase === 'uncertain' || this.archivePhase === 'mismatch' || this.archivePhase === 'missing';
  }

  private beginArchiveFromMenu(): void {
    if (this.archiveBusy || this.sessionMenuId.length === 0) {
      return;
    }
    if (this.createPhase === 'success') {
      this.dismissCreateNotice();
    }
    if (this.renamePhase === 'success') {
      this.dismissRenameNotice();
    }
    if (this.archivePhase === 'success') {
      this.dismissArchiveNotice();
    }
    this.sessionMenuOpen = false;
    this.archiveTargetId = this.sessionMenuId;
    this.archiveTargetTitle = this.sessionMenuTitle;
    this.archiveTargetCwd = this.sessionMenuCwd;
    this.archiveDesiredArchived = !this.sessionMenuArchived;
    this.archiveError = '';
    this.archiveMessage = '';
    this.archivePhase = 'idle';
    this.archiveBusy = false;
    this.archiveOpen = true;
    this.archiveStartedAt = 0;
    this.archiveNoticeSessionId = '';
    this.archiveNoticeMessage = '';
  }

  private closeArchiveDialog(): void {
    if (this.archiveBusy) {
      return;
    }
    this.archiveOpen = false;
    this.archivePhase = 'idle';
    this.archiveError = '';
    this.archiveMessage = '';
    this.archiveTargetId = '';
    this.archiveTargetTitle = '';
    this.archiveTargetCwd = '';
    this.archiveStartedAt = 0;
  }

  private submitArchive(): void {
    if (this.readLinkWriteFrozen()) {
      this.archiveError = '实时通道正在重连，暂时不能提交归档操作；恢复后再试。';
      return;
    }
    if (this.archiveBusy) {
      return;
    }
    const targetId: string = this.archiveTargetId;
    if (targetId.length === 0) {
      this.archiveError = `${this.archiveActionLabel()}目标缺失；请关闭后重新长按会话。`;
      return;
    }
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null || this.disposed) {
      return;
    }
    const desired: boolean = this.archiveDesiredArchived;
    const endpoint: string = archiveEndpointFor(desired);
    this.archiveBusy = true;
    this.archivePhase = 'submitting';
    this.archiveError = '';
    this.archiveMessage = `正在提交${this.archiveActionLabel()}（只发一次 ${endpoint}，不自动重试）…`;
    this.archiveStartedAt = Date.now();
    sdk.call(endpoint, buildArchiveSessionArgs(targetId), 15000).then((outcome: RpcCallOutcome) => {
      if (this.disposed) {
        return;
      }
      if (!outcome.ok) {
        this.archiveBusy = false;
        this.archiveMessage = '';
        const error = outcome.businessError;
        if (error !== null) {
          this.archivePhase = 'rejected';
          this.archiveError = describeArchiveFailure(error.code, error.message, desired);
        } else {
          this.archivePhase = 'uncertain';
          this.archiveError = `${this.archiveActionLabel()}回执不确定（${outcome.message}）；未自动重试。请点「重新读取归档状态」核对 workspace/follow 基线。`;
        }
        hilog.warn(DOMAIN, TAG, 'native archive write failed: phase=%{public}s status=%{public}d', outcome.phase, outcome.status);
        return;
      }
      const accepted: string[] | null = parseArchiveValue(outcome.value);
      if (accepted === null) {
        this.archiveBusy = false;
        this.archivePhase = 'uncertain';
        this.archiveMessage = '';
        this.archiveError = `${endpoint} 响应缺少有效 archivedSessionIds（协议异常）；未自动重试。请点「重新读取归档状态」核对当前归档集合。`;
        hilog.warn(DOMAIN, TAG, 'native archive write invalid response shape');
        return;
      }
      this.archivePhase = 'readback';
      this.archiveMessage = `服务端已接受${this.archiveActionLabel()}（archivedSessionIds ${accepted.length} 项）；正在用 workspace/follow 新基线回读核对…`;
      this.startWorkspaceFollow();
      if (this.wsFollowState === 'off') {
        this.failArchiveReadback('workspace/follow 未能启动');
      }
    }).catch(() => {
      if (this.disposed) {
        return;
      }
      this.archiveBusy = false;
      this.archivePhase = 'uncertain';
      this.archiveMessage = '';
      this.archiveError = `${endpoint} 调用异常（未收到有效回执）；未自动重试。请点「重新读取归档状态」核对 workspace/follow 基线。`;
      hilog.warn(DOMAIN, TAG, 'native archive write rejected');
    });
  }

  private failArchiveReadback(reason: string): void {
    if (!this.archiveBusy || this.archivePhase !== 'readback') {
      return;
    }
    this.archiveBusy = false;
    this.archivePhase = 'uncertain';
    this.archiveMessage = '';
    this.archiveError = `已提交${this.archiveActionLabel()}请求，但 workspace/follow 回读失败（${reason}）；未自动重试。请点「重新读取归档状态」核对。`;
  }

  private finishArchiveReadback(): void {
    if (!this.archiveBusy || this.archivePhase !== 'readback') {
      return;
    }
    const sid: string = this.archiveTargetId;
    const desired: boolean = this.archiveDesiredArchived;
    const title: string = this.archiveTargetTitle;
    const present: boolean = !this.listLoaded || this.sessions.some((item: SessionSummary) => item.sessionId === sid);
    const result: ArchiveReadback = classifyArchiveReadback(this.wsFollow, sid, desired, present);
    const elapsed: number = Math.max(0, Date.now() - this.archiveStartedAt);
    this.archiveBusy = false;
    if (result.kind === 'verified') {
      this.archiveOpen = false;
      this.archivePhase = 'success';
      this.archiveError = '';
      this.archiveMessage = '';
      this.archiveTargetId = '';
      this.archiveTargetTitle = '';
      this.archiveTargetCwd = '';
      this.archiveStartedAt = 0;
      this.archiveNoticeSessionId = sid;
      this.archiveNoticeArchived = desired;
      this.archiveNoticeCount = result.archivedCount;
      if (!desired && this.archiveFilter === 'only' && this.wsFollow.archivedSessionIds.length === 0) {
        // Restoring the last archived row leaves no archived content; return to
        // the default list so the success notice and the restored row are visible.
        this.setArchiveFilter('hide');
      }
      this.archiveNoticeMessage = `${desired ? '已归档' : '已恢复'}并回读：${title.length > 0 ? title : shortSessionId(sid)}（archived ${result.archivedCount} 项 · ${elapsed} ms）`;
      this.showActionToast(this.archiveNoticeArchived ? '会话已归档' : '会话已恢复');
      hilog.info(DOMAIN, TAG, 'native archive verified: desired=%{public}s archivedCount=%{public}d', String(desired), result.archivedCount);
      return;
    }
    this.archiveMessage = '';
    if (result.kind === 'missing') {
      this.archivePhase = 'missing';
      this.archiveError = `已提交${this.archiveActionLabel()}请求，但回读时当前 session/list 未找到会话（${shortSessionId(sid)}）；未自动重试。请点「重新读取归档状态」确认。`;
      return;
    }
    this.archivePhase = 'mismatch';
    if (result.kind === 'still-archived') {
      this.archiveError = `已提交恢复请求，但 workspace/follow 回读仍显示该会话已归档（archived ${result.archivedCount} 项）；未自动重试。请点「重新读取归档状态」确认。`;
    } else {
      this.archiveError = `已提交归档请求，但 workspace/follow 回读仍显示该会话未归档（archived ${result.archivedCount} 项）；未自动重试。请点「重新读取归档状态」确认。`;
    }
  }

  private retryArchiveReadback(): void {
    if (this.archiveBusy) {
      return;
    }
    if (this.archivePhase === 'rejected' || this.archivePhase === 'idle') {
      this.submitArchive();
      return;
    }
    this.archiveBusy = true;
    this.archivePhase = 'readback';
    this.archiveError = '';
    this.archiveMessage = '正在重新打开 workspace/follow 回读归档集合…';
    this.startWorkspaceFollow();
    if (this.wsFollowState === 'off') {
      this.failArchiveReadback('workspace/follow 未能启动');
    }
  }

  private dismissArchiveNotice(): void {
    if (this.archivePhase === 'success') {
      this.archivePhase = 'idle';
      this.archiveNoticeSessionId = '';
      this.archiveNoticeMessage = '';
      this.archiveNoticeArchived = true;
      this.archiveNoticeCount = 0;
    }
  }

  private openArchiveNoticeView(): void {
    const archivedView: boolean = this.archiveNoticeArchived;
    this.dismissArchiveNotice();
    this.setArchiveFilter(archivedView ? 'only' : 'hide');
    this.sessionFilter = 'all';
  }

  // -------------------------------------------------------------------------
  // P1-03d: Host project administration. One explicit write per action
  // (workspace/create | rename | insertBefore | delete) followed by a fresh
  // workspace/follow baseline readback. No optimistic order/title/removal and
  // no automatic retry on rejection/uncertainty.
  // -------------------------------------------------------------------------

  private shortProjectId(id: string): string {
    return id.length <= 12 ? id : id.slice(0, 8) + '…';
  }

  private projectNameById(id: string): string {
    for (let i = 0; i < this.wsItems.length; i++) {
      if (this.wsItems[i].workspaceId === id) {
        return this.wsItems[i].title;
      }
    }
    return this.shortProjectId(id);
  }

  private projectAdminTargetOp(): WorkspaceAdminOp {
    if (this.projectAdminOp === 'reorder') {
      return 'reorder';
    }
    if (this.projectAdminOp === 'rename') {
      return 'rename';
    }
    if (this.projectAdminOp === 'move-up') {
      return 'move-up';
    }
    if (this.projectAdminOp === 'move-down') {
      return 'move-down';
    }
    if (this.projectAdminOp === 'delete') {
      return 'delete';
    }
    return 'create';
  }

  private projectAdminOpLabel(): string {
    if (this.projectAdminOp === 'rename') {
      return '重命名项目';
    }
    if (this.projectAdminOp === 'move-up' || this.projectAdminOp === 'move-down'
      || this.projectAdminOp === 'reorder') {
      return '调整项目顺序';
    }
    if (this.projectAdminOp === 'delete') {
      return '删除项目注册';
    }
    return '注册项目';
  }

  private projectAdminTitle(): string {
    if (this.projectAdminOp === 'reorder') {
      return '拖动调整 Host 项目顺序';
    }
    if (this.projectAdminOp === 'rename') {
      return '重命名 Host 项目';
    }
    if (this.projectAdminOp === 'move-up') {
      return '上移 Host 项目';
    }
    if (this.projectAdminOp === 'move-down') {
      return '下移 Host 项目';
    }
    if (this.projectAdminOp === 'delete') {
      return '删除 Host 项目注册';
    }
    return '新建 Host 项目';
  }

  private projectAdminPrimaryLabel(): string {
    if (this.projectAdminPhase === 'submitting') {
      return `正在${this.projectAdminOpLabel()}…`;
    }
    if (this.projectAdminPhase === 'readback') {
      return '正在回读项目状态…';
    }
    if (this.projectAdminPhase === 'rejected') {
      return '重新提交';
    }
    if (this.projectAdminReadbackOnly()) {
      return '重新读取项目状态';
    }
    if (this.projectAdminOp === 'rename') {
      return '确认重命名';
    }
    if (this.projectAdminOp === 'move-up') {
      return '确认上移';
    }
    if (this.projectAdminOp === 'move-down') {
      return '确认下移';
    }
    if (this.projectAdminOp === 'reorder') {
      return '确认调整';
    }
    if (this.projectAdminOp === 'delete') {
      return '确认删除注册';
    }
    return '确认注册';
  }

  private projectAdminReadbackOnly(): boolean {
    return this.projectAdminPhase === 'uncertain' || this.projectAdminPhase === 'mismatch'
      || this.projectAdminPhase === 'missing';
  }

  private projectAdminOtherTitles(): string[] {
    const others: string[] = [];
    for (let i = 0; i < this.wsItems.length; i++) {
      const item: WorkspaceProjectSummary = this.wsItems[i];
      if (item.workspaceId !== this.projectAdminWorkspaceId && item.title.length > 0) {
        others.push(item.title);
      }
    }
    return others;
  }

  private projectAdminRenameCheck(): WorkspaceRenameCheck {
    return workspaceRenameInputCheck(this.projectAdminInput, this.projectAdminName, this.projectAdminOtherTitles());
  }

  private projectAdminPrimaryEnabled(): boolean {
    if (this.projectAdminBusy) {
      return false;
    }
    if (this.projectAdminReadbackOnly()) {
      return this.projectAdminWorkspaceId.length > 0;
    }
    if (this.projectAdminOp === 'create') {
      return workspaceCreatePathInputError(this.projectAdminInput) === '';
    }
    if (this.projectAdminOp === 'rename') {
      const check: WorkspaceRenameCheck = this.projectAdminRenameCheck();
      return check.error.length === 0 && !check.unchanged;
    }
    if (this.projectAdminOp === 'move-up' || this.projectAdminOp === 'move-down'
      || this.projectAdminOp === 'reorder') {
      return this.projectAdminExpectedOrder.length > 0 && this.projectAdminWorkspaceId.length > 0;
    }
    if (this.projectAdminOp === 'delete') {
      return this.projectAdminWorkspaceId.length > 0;
    }
    return false;
  }

  private projectAdminExpectedNames(): string {
    const names: string[] = [];
    for (let i = 0; i < this.projectAdminExpectedOrder.length; i++) {
      names.push(this.projectNameById(this.projectAdminExpectedOrder[i]));
    }
    return names.join(' → ');
  }

  private projectAdminCurrentOrderNames(): string {
    const names: string[] = [];
    for (let i = 0; i < this.wsItems.length; i++) {
      names.push(this.wsItems[i].title);
    }
    return names.join(' → ');
  }

  private projectAdminMoveAnchorText(): string {
    if (this.projectAdminBeforeId.length === 0) {
      return '追加到项目顺序末尾（省略 beforeWorkspaceId）';
    }
    return `插到项目 “${this.projectNameById(this.projectAdminBeforeId)}” 之前（beforeWorkspaceId=${this.shortProjectId(this.projectAdminBeforeId)}）`;
  }

  private projectAdminHintText(): string {
    if (this.projectAdminOp === 'create') {
      return '输入 Host 上已存在目录的绝对路径；只发一次 workspace/create {request:{path}}。不调用手机文件选择器，也不创建目录；Host 校验绝对路径/目录是否存在（workspace/invalid-path）。成功后重新打开 workspace/follow，新基线须包含该项目且位于 Host 顺序首位（created:true）。';
    }
    if (this.projectAdminOp === 'rename') {
      const check: WorkspaceRenameCheck = this.projectAdminRenameCheck();
      if (check.error.length > 0) {
        return check.error;
      }
      if (check.unchanged) {
        return '名称未变化；请输入与当前不同的项目名。';
      }
      return '只发一次 workspace/rename {request:{workspaceId,title}}（title 去除首尾空白）；成功后重新打开 workspace/follow 新基线核对 title/path。项目名按 Host 精确匹配（区分大小写），与其他 Host 项目相同会被拒绝 workspace/name-conflict；不自动重试。';
    }
    if (this.projectAdminOp === 'move-up' || this.projectAdminOp === 'move-down'
      || this.projectAdminOp === 'reorder') {
      return `只发一次 workspace/insertBefore：${this.projectAdminMoveAnchorText()}；当前顺序：${this.projectAdminCurrentOrderNames()}；调整后预期：${this.projectAdminExpectedNames()}。成功后新基线完整顺序必须与预期一致（回执 workspaceIds 仅作参考）；不自动重试。`;
    }
    if (this.projectAdminOp === 'delete') {
      return '只发一次 workspace/delete {request:{workspaceId}}；只删除项目注册，不删除 Host 目录、会话或消息。删除后现有会话转为未分组；重新注册目录不会自动恢复成员关系。成功后 workspace/follow 新基线须不再包含该 workspaceId；不自动重试。';
    }
    return '';
  }

  private projectAdminDeleteMemberText(): string {
    if (this.projectAdminMemberCount > 0) {
      return `该项目当前有 ${this.projectAdminMemberCount} 个会话成员；删除注册后它们会转为未分组（不删除目录/会话/消息），成员关系不会自动恢复。本切片设备实测只删除空的临时项目；有成员项目未设备实测。`;
    }
    return '该项目当前没有会话成员；设备实测也只对空的临时项目执行删除注册，未验证有成员项目的删除效果。';
  }

  private clearProjectAdminDialog(): void {
    this.projectAdminOpen = false;
    this.projectAdminBusy = false;
    this.projectAdminPhase = 'idle';
    this.projectAdminError = '';
    this.projectAdminMessage = '';
    this.projectAdminInput = '';
    this.projectAdminWorkspaceId = '';
    this.projectAdminName = '';
    this.projectAdminPath = '';
    this.projectAdminCreated = false;
    this.projectAdminExpectedOrder = [];
    this.projectAdminBeforeId = '';
    this.projectAdminMemberCount = 0;
    this.projectAdminStartedAt = 0;
    this.projectAdminPendingWorkspaceId = '';
    this.projectAdminPendingTitle = '';
    this.projectAdminPendingPath = '';
    this.projectAdminPendingCreated = false;
    this.projectAdminPendingExpectedOrder = [];
    this.projectAdminPendingDelete = false;
  }

  private closeProjectMenu(): void {
    if (this.projectAdminBusy || this.projectAdminOpen) {
      return;
    }
    this.projectMenuOpen = false;
    this.projectMenuWorkspaceId = '';
  }

  private canOpenProjectMenu(): boolean {
    return !this.disposed && !this.createBusy && !this.renameBusy && !this.renameOpen
      && !this.sessionMenuOpen && !this.archiveBusy && !this.archiveOpen
      && !this.projectMenuOpen && !this.projectAdminBusy && !this.projectAdminOpen;
  }

  private openProjectMenu(group: SessionBrowserGroup): void {
    if (!isHostProjectGroupKey(group.key) || group.workspaceId.length === 0 || !this.canOpenProjectMenu()) {
      return;
    }
    let index: number = -1;
    for (let i = 0; i < this.wsItems.length; i++) {
      if (this.wsItems[i].workspaceId === group.workspaceId) {
        index = i;
        break;
      }
    }
    if (index < 0) {
      return;
    }
    this.projectNoticeMessage = '';
    this.projectMenuWorkspaceId = group.workspaceId;
    this.projectMenuOpen = true;
  }

  private projectMenuItem(): WorkspaceProjectSummary | null {
    for (let i = 0; i < this.wsItems.length; i++) {
      if (this.wsItems[i].workspaceId === this.projectMenuWorkspaceId) {
        return this.wsItems[i];
      }
    }
    return null;
  }

  private projectMenuName(): string {
    const item: WorkspaceProjectSummary | null = this.projectMenuItem();
    return item === null ? '' : item.title;
  }

  private projectMenuPath(): string {
    const item: WorkspaceProjectSummary | null = this.projectMenuItem();
    return item === null ? '' : sessionDisplayPath(item.path);
  }

  private projectMenuMemberCount(): number {
    const item: WorkspaceProjectSummary | null = this.projectMenuItem();
    return item === null ? 0 : item.sessionIds.length;
  }

  private projectMenuItemIndex(): number {
    for (let i = 0; i < this.wsItems.length; i++) {
      if (this.wsItems[i].workspaceId === this.projectMenuWorkspaceId) {
        return i;
      }
    }
    return -1;
  }

  private projectMenuCanMove(direction: string): boolean {
    return planWorkspaceMove(this.wsItems, this.projectMenuWorkspaceId, direction) !== null;
  }

  private canOpenProjectCreate(): boolean {
    return canOpenWorkspaceCreate({
      disposed: this.disposed,
      wsFollowState: this.wsFollowState,
      showArchived: this.showArchived,
      createBusy: this.createBusy,
      renameBusy: this.renameBusy,
      renameOpen: this.renameOpen,
      sessionMenuOpen: this.sessionMenuOpen,
      archiveBusy: this.archiveBusy,
      archiveOpen: this.archiveOpen,
      projectMenuOpen: this.projectMenuOpen,
      projectAdminBusy: this.projectAdminBusy,
      projectAdminOpen: this.projectAdminOpen,
    });
  }

  private openProjectCreateDialog(): void {
    if (!this.canOpenProjectCreate()) {
      return;
    }
    this.projectNoticeMessage = '';
    this.clearProjectAdminDialog();
    this.projectAdminOp = 'create';
    this.projectAdminPhase = 'idle';
    this.projectAdminOpen = true;
    this.projectAdminInput = '';
  }

  private beginProjectRename(): void {
    if (this.projectAdminBusy) {
      return;
    }
    const item: WorkspaceProjectSummary | null = this.projectMenuItem();
    if (item === null) {
      return;
    }
    this.projectMenuOpen = false;
    this.projectMenuWorkspaceId = '';
    this.projectNoticeMessage = '';
    this.clearProjectAdminDialog();
    this.projectAdminOp = 'rename';
    this.projectAdminWorkspaceId = item.workspaceId;
    this.projectAdminName = item.title;
    this.projectAdminPath = item.path;
    this.projectAdminMemberCount = item.sessionIds.length;
    this.projectAdminInput = item.title;
    this.projectAdminPhase = 'idle';
    this.projectAdminOpen = true;
  }

  private beginProjectMove(direction: string): void {
    if (this.projectAdminBusy) {
      return;
    }
    const item: WorkspaceProjectSummary | null = this.projectMenuItem();
    if (item === null) {
      return;
    }
    const plan: WorkspaceMovePlan | null = planWorkspaceMove(this.wsItems, item.workspaceId, direction);
    if (plan === null) {
      return;
    }
    this.projectMenuOpen = false;
    this.projectMenuWorkspaceId = '';
    this.projectNoticeMessage = '';
    this.clearProjectAdminDialog();
    this.projectAdminOp = direction === 'up' ? 'move-up' : 'move-down';
    this.projectAdminWorkspaceId = item.workspaceId;
    this.projectAdminName = item.title;
    this.projectAdminPath = item.path;
    this.projectAdminMemberCount = item.sessionIds.length;
    this.projectAdminExpectedOrder = plan.expectedOrder.slice();
    this.projectAdminBeforeId = plan.beforeWorkspaceId;
    this.projectAdminPhase = 'idle';
    this.projectAdminOpen = true;
  }

  private beginProjectDelete(): void {
    if (this.projectAdminBusy) {
      return;
    }
    const item: WorkspaceProjectSummary | null = this.projectMenuItem();
    if (item === null) {
      return;
    }
    this.projectMenuOpen = false;
    this.projectMenuWorkspaceId = '';
    this.projectNoticeMessage = '';
    this.clearProjectAdminDialog();
    this.projectAdminOp = 'delete';
    this.projectAdminWorkspaceId = item.workspaceId;
    this.projectAdminName = item.title;
    this.projectAdminPath = item.path;
    this.projectAdminMemberCount = item.sessionIds.length;
    this.projectAdminPhase = 'idle';
    this.projectAdminOpen = true;
  }

  // -------------------------------------------------------------------------
  // Long-press drag reorder of Host projects in the sidebar project tree.
  // The displayed project order equals Host wsItems order only in the
  // "按工作区" tree (no search/filter/archive-only, no local pin). The drag
  // never mutates optimistically: on release it builds one pure
  // WorkspaceReorderPlan and writes exactly one workspace/insertBefore RPC,
  // then verifies the fresh workspace/follow baseline (op 'reorder').
  // -------------------------------------------------------------------------

  private projectDragBlockedReason(): string {
    if (this.wsItems.length < 2) {
      return '至少需要两个 Host 项目才能拖动排序。';
    }
    if (!workspaceTreeIsOfficial(this.wsFollowState)) {
      return 'Host 项目顺序尚未就绪，暂时不能拖动排序。';
    }
    if (this.sessionQuery.trim().length > 0 || normalizeStatusFilter(this.sessionFilter) !== 'all'
      || this.archiveFilter !== 'hide') {
      return '请先清除搜索或筛选（并选择「隐藏已归档」）后再拖动排序。';
    }
    if (this.pinnedProjects.length > 0) {
      return '有置顶项目时不能拖动排序；请先取消置顶。';
    }
    if (this.recentViewActive() || this.sessionGroupBy !== 'workspace') {
      return '请先在 视图 → 分组方式 选择「按工作区」后再拖动排序。';
    }
    if (this.projectAdminBusy || this.archiveBusy || this.createBusy || this.renameBusy) {
      return '有项目操作正在进行，请稍后再拖动。';
    }
    if (this.readLinkWriteFrozen()) {
      return '实时通道正在重连，暂时不能调整项目顺序。';
    }
    return '';
  }

  private projectDragHintVisible(): boolean {
    return this.wsItems.length > 1 && workspaceTreeIsOfficial(this.wsFollowState)
      && !this.recentViewActive() && this.sessionGroupBy === 'workspace'
      && this.projectDragBlockedReason().length === 0;
  }

  private projectDragHintText(): string {
    if (this.projectDragActive) {
      const targetId: string = this.projectDragTargetId.length > 0
        ? this.projectDragTargetId : this.projectDragId;
      if (targetId.length > 0 && targetId !== this.projectDragId) {
        return `拖动「${this.projectNameById(this.projectDragId)}」到「${this.projectNameById(targetId)}」的位置 · 松手保存`;
      }
      return `已按住「${this.projectNameById(this.projectDragId)}」· 上下拖动后松手保存`;
    }
    return this.projectDragHintVisible() ? '长按项目名称可上下拖动排序' : '';
  }

  private projectAreaFor(workspaceId: string): SidebarProjectArea | null {
    for (let index = 0; index < this.projectGroupAreas.length; index++) {
      if (this.projectGroupAreas[index].workspaceId === workspaceId) {
        return this.projectGroupAreas[index];
      }
    }
    return null;
  }

  private recordProjectGroupArea(workspaceId: string, area: Area): void {
    if (workspaceId.length === 0) {
      return;
    }
    const top: number = Number(area.globalPosition.y);
    const height: number = Number(area.height);
    if (!Number.isFinite(top) || !Number.isFinite(height) || height <= 0) {
      return;
    }
    const next: SidebarProjectArea[] = [];
    for (let index = 0; index < this.projectGroupAreas.length; index++) {
      if (this.projectGroupAreas[index].workspaceId !== workspaceId) {
        next.push(this.projectGroupAreas[index]);
      }
    }
    next.push({
      workspaceId: workspaceId,
      top: top,
      bottom: top + height,
    });
    this.projectGroupAreas = next;
  }

  private projectDragPointerY(event: GestureEvent): number {
    for (let index = 0; index < event.fingerList.length; index++) {
      const y: number = event.fingerList[index].globalY;
      if (Number.isFinite(y)) {
        return y;
      }
    }
    return -1;
  }

  /**
   * Re-measure project bands in window-vp right before a drag. Cached
   * onAreaChange positions can be stale after the sidebar scrolled (Scroll
   * scrolling is not a layout change), and are cleared after a committed
   * write. ComponentUtils returns px, while GestureEvent.fingerList globalY
   * is window vp, so both top and height go through px2vp.
   */
  private refreshProjectGroupAreas(): void {
    const utils = this.getUIContext().getComponentUtils();
    const next: SidebarProjectArea[] = [];
    for (let index = 0; index < this.wsItems.length; index++) {
      const id: string = this.wsItems[index].workspaceId;
      try {
        const info = utils.getRectangleById('sidebar-project-group-' + id);
        const top: number = this.getUIContext().px2vp(info.windowOffset.y);
        const height: number = this.getUIContext().px2vp(info.size.height);
        if (Number.isFinite(top) && Number.isFinite(height) && height > 0) {
          next.push({ workspaceId: id, top: top, bottom: top + height });
        }
      } catch (error) {
        const cached: SidebarProjectArea | null = this.projectAreaFor(id);
        if (cached !== null) {
          next.push(cached);
        }
      }
    }
    if (next.length > 0) {
      this.projectGroupAreas = next;
    }
  }

  private beginProjectDrag(group: SessionBrowserGroup): void {
    if (this.disposed || !isHostProjectGroupKey(group.key) || group.workspaceId.length === 0) {
      return;
    }
    const reason: string = this.projectDragBlockedReason();
    if (reason.length > 0) {
      this.showActionToast(reason);
      return;
    }
    let sourcePresent: boolean = false;
    for (let index = 0; index < this.wsItems.length; index++) {
      if (this.wsItems[index].workspaceId === group.workspaceId) {
        sourcePresent = true;
        break;
      }
    }
    if (!sourcePresent) {
      return;
    }
    this.projectPanActive = false;
    this.projectDragId = group.workspaceId;
    this.projectDragTargetId = group.workspaceId;
    this.projectDragStartY = 0;
    this.projectDragOffsetY = 0;
    this.projectDragActive = true;
  }

  private startProjectDragPan(event: GestureEvent): void {
    if (!this.projectDragActive) {
      return;
    }
    this.projectPanActive = true;
    this.refreshProjectGroupAreas();
    const y: number = this.projectDragPointerY(event);
    if (y >= 0) {
      this.projectDragStartY = y;
      this.projectDragOffsetY = 0;
    }
    this.updateProjectDrag(event);
  }

  private updateProjectDrag(event: GestureEvent): void {
    if (!this.projectDragActive || !this.projectPanActive) {
      return;
    }
    const y: number = this.projectDragPointerY(event);
    if (y < 0) {
      return;
    }
    this.projectDragOffsetY = y - this.projectDragStartY;
    // Build slots in Host wsItems order so a hit index corresponds to the
    // project the user sees at that band (display order === wsItems order).
    const slots: WorkspaceReorderSlot[] = [];
    for (let index = 0; index < this.wsItems.length; index++) {
      const id: string = this.wsItems[index].workspaceId;
      const area: SidebarProjectArea | null = this.projectAreaFor(id);
      if (area !== null && area.bottom > area.top) {
        slots.push({ workspaceId: id, top: area.top, height: area.bottom - area.top });
      }
    }
    if (slots.length < 2) {
      return;
    }
    const hit: number = workspaceReorderTargetIndex(slots, y);
    if (hit < 0 || hit >= slots.length) {
      return;
    }
    const targetId: string = slots[hit].workspaceId;
    if (targetId !== this.projectDragTargetId) {
      this.projectDragTargetId = targetId;
    }
  }

  private finishProjectDrag(): void {
    if (!this.projectDragActive) {
      return;
    }
    const fromId: string = this.projectDragId;
    const targetId: string = this.projectDragTargetId;
    this.projectDragActive = false;
    this.projectPanActive = false;
    this.projectDragId = '';
    this.projectDragTargetId = '';
    this.projectDragStartY = 0;
    this.projectDragOffsetY = 0;
    if (fromId.length === 0 || targetId.length === 0 || fromId === targetId) {
      return;
    }
    const plan: WorkspaceReorderPlan | null = planWorkspaceReorder(this.wsItems, fromId, targetId);
    if (plan === null) {
      return;
    }
    this.commitProjectReorder(plan);
  }

  private cancelProjectDrag(): void {
    if (!this.projectDragActive && !this.projectPanActive) {
      return;
    }
    this.projectDragActive = false;
    this.projectPanActive = false;
    this.projectDragId = '';
    this.projectDragTargetId = '';
    this.projectDragStartY = 0;
    this.projectDragOffsetY = 0;
  }

  private commitProjectReorder(plan: WorkspaceReorderPlan): void {
    if (this.projectAdminBusy || this.disposed) {
      return;
    }
    if (this.readLinkWriteFrozen()) {
      this.showActionToast('实时通道正在重连，暂时不能调整项目顺序。');
      return;
    }
    const movedId: string = plan.args.request.workspaceId;
    let item: WorkspaceProjectSummary | null = null;
    for (let index = 0; index < this.wsItems.length; index++) {
      if (this.wsItems[index].workspaceId === movedId) {
        item = this.wsItems[index];
        break;
      }
    }
    if (item === null) {
      return;
    }
    this.projectMenuOpen = false;
    this.projectMenuWorkspaceId = '';
    this.projectNoticeMessage = '';
    this.clearProjectAdminDialog();
    this.projectAdminOp = 'reorder';
    this.projectAdminWorkspaceId = item.workspaceId;
    this.projectAdminName = item.title;
    this.projectAdminPath = item.path;
    this.projectAdminMemberCount = item.sessionIds.length;
    this.projectAdminExpectedOrder = plan.expectedOrder.slice();
    this.projectAdminBeforeId = plan.beforeWorkspaceId;
    this.projectAdminPhase = 'idle';
    // No modal during the normal drag flow; failures open the existing
    // project-admin retry sheet so the error and readback action stay visible.
    this.projectAdminOpen = false;
    this.submitProjectAdmin();
    if (this.projectAdminError.length > 0 && this.projectAdminOp === 'reorder') {
      this.projectAdminOpen = true;
    }
  }

  private closeProjectAdminDialog(): void {
    if (this.projectAdminBusy) {
      return;
    }
    this.clearProjectAdminDialog();
    this.projectAdminOp = 'create';
  }

  private dismissProjectNotice(): void {
    this.projectNoticeMessage = '';
  }

  private projectAdminPrimaryAction(): void {
    if (this.projectAdminReadbackOnly()) {
      this.retryProjectAdminReadback();
    } else {
      this.submitProjectAdmin();
    }
  }

  private submitProjectAdmin(): void {
    if (this.readLinkWriteFrozen()) {
      this.projectAdminError = '实时通道正在重连，暂时不能提交项目变更；已保留输入，恢复后再试。';
      return;
    }
    if (this.projectAdminBusy) {
      return;
    }
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null || this.disposed) {
      return;
    }
    const op: WorkspaceAdminOp = this.projectAdminTargetOp();
    let endpoint: string = '';
    let args: Object | null = null;
    let pendingTitle: string = '';
    let pendingPath: string = '';
    let pendingBefore: string = '';
    let pendingOrder: string[] = [];
    if (op === 'create') {
      const error: string = workspaceCreatePathInputError(this.projectAdminInput);
      if (error.length > 0) {
        this.projectAdminError = error;
        return;
      }
      const path: string = this.projectAdminInput.trim();
      endpoint = 'workspace/create';
      args = buildWorkspaceCreateArgs(path);
      pendingTitle = '';
      pendingPath = path;
    } else if (op === 'rename') {
      const check: WorkspaceRenameCheck = this.projectAdminRenameCheck();
      if (check.error.length > 0 || check.unchanged || this.projectAdminWorkspaceId.length === 0) {
        this.projectAdminError = check.error.length > 0 ? check.error : '项目名未变化或目标缺失；请修改项目名。';
        return;
      }
      endpoint = 'workspace/rename';
      args = buildWorkspaceRenameArgs(this.projectAdminWorkspaceId, check.title);
      pendingTitle = check.title;
      pendingPath = this.projectAdminPath;
    } else if (op === 'move-up' || op === 'move-down') {
      const direction: string = op === 'move-up' ? 'up' : 'down';
      const plan: WorkspaceMovePlan | null = planWorkspaceMove(this.wsItems, this.projectAdminWorkspaceId, direction);
      if (plan === null) {
        this.projectAdminError = '当前 Host 项目顺序不允许该移动（可能已被其他客户端改变）；请关闭后重新打开项目操作。';
        return;
      }
      endpoint = 'workspace/insertBefore';
      args = plan.args;
      pendingBefore = plan.beforeWorkspaceId;
      pendingOrder = plan.expectedOrder.slice();
    } else if (op === 'reorder') {
      // Drag reorder: the pure planner already produced the complete expected
      // order and anchor. Re-validate against the current Host snapshot before
      // sending the one insertBefore write.
      if (this.projectAdminWorkspaceId.length === 0 || this.projectAdminExpectedOrder.length !== this.wsItems.length) {
        this.projectAdminError = '项目顺序在拖动期间发生了变化；未发送写入。请重新拖动排序。';
        if (this.projectAdminOp === 'reorder') {
          this.projectAdminOpen = true;
        }
        return;
      }
      for (let index = 0; index < this.projectAdminExpectedOrder.length; index++) {
        const id: string = this.projectAdminExpectedOrder[index];
        let present: boolean = false;
        for (let itemIndex = 0; itemIndex < this.wsItems.length; itemIndex++) {
          if (this.wsItems[itemIndex].workspaceId === id) {
            present = true;
            break;
          }
        }
        if (!present) {
          this.projectAdminError = '项目顺序在拖动期间发生了变化；未发送写入。请重新拖动排序。';
          if (this.projectAdminOp === 'reorder') {
            this.projectAdminOpen = true;
          }
          return;
        }
      }
      endpoint = 'workspace/insertBefore';
      args = buildWorkspaceInsertBeforeArgs(this.projectAdminWorkspaceId,
        this.projectAdminBeforeId.length > 0 ? this.projectAdminBeforeId : undefined);
      pendingBefore = this.projectAdminBeforeId;
      pendingOrder = this.projectAdminExpectedOrder.slice();
    } else if (op === 'delete') {
      if (this.projectAdminWorkspaceId.length === 0) {
        return;
      }
      endpoint = 'workspace/delete';
      args = buildWorkspaceDeleteArgs(this.projectAdminWorkspaceId);
    } else {
      return;
    }
    this.projectAdminPendingWorkspaceId = this.projectAdminWorkspaceId;
    this.projectAdminPendingTitle = pendingTitle;
    this.projectAdminPendingPath = pendingPath;
    this.projectAdminPendingCreated = false;
    this.projectAdminPendingExpectedOrder = pendingOrder.slice();
    this.projectAdminPendingDelete = op === 'delete';
    this.projectAdminBusy = true;
    this.projectAdminPhase = 'submitting';
    this.projectAdminError = '';
    this.projectAdminMessage = `正在${this.projectAdminOpLabel()}（只发一次 ${endpoint}，不自动重试）…`;
    this.projectAdminStartedAt = Date.now();
    this.projectNoticeMessage = '';
    sdk.call(endpoint, args, 15000).then((outcome: RpcCallOutcome) => {
      if (this.disposed) {
        return;
      }
      if (!outcome.ok) {
        this.projectAdminBusy = false;
        this.projectAdminMessage = '';
        const error = outcome.businessError;
        if (error !== null) {
          this.projectAdminPhase = 'rejected';
          this.projectAdminError = describeWorkspaceAdminFailure(op, error.code, error.message);
        } else {
          this.projectAdminPhase = 'uncertain';
          this.projectAdminError = `${this.projectAdminOpLabel()}回执不确定（${outcome.message}）；未自动重试。请点「重新读取项目状态」核对 workspace/follow 基线。`;
        }
        hilog.warn(DOMAIN, TAG, 'native project admin write failed: op=%{public}s phase=%{public}s status=%{public}d', op, outcome.phase, outcome.status);
        if (op === 'reorder') {
          this.projectAdminOpen = true;
        }
        return;
      }
      if (op === 'create') {
        const parsed = parseWorkspaceCreateValue(outcome.value);
        if (parsed === null) {
          this.projectAdminBusy = false;
          this.projectAdminPhase = 'uncertain';
          this.projectAdminMessage = '';
          this.projectAdminError = 'workspace/create 响应缺少有效 {workspace,created}（协议异常）；未自动重试。请点「重新读取项目状态」核对当前 Host 项目。';
          hilog.warn(DOMAIN, TAG, 'native project admin create invalid response shape');
          return;
        }
        this.projectAdminPendingWorkspaceId = parsed.workspace.workspaceId;
        this.projectAdminPendingTitle = parsed.workspace.title;
        this.projectAdminPendingPath = parsed.workspace.path;
        this.projectAdminPendingCreated = parsed.created;
        this.projectAdminWorkspaceId = parsed.workspace.workspaceId;
        this.projectAdminName = parsed.workspace.title;
        this.projectAdminPath = parsed.workspace.path;
        this.projectAdminMessage = `服务端已接受注册（created:${parsed.created ? 'true' : 'false'}；workspaceId ${this.shortProjectId(parsed.workspace.workspaceId)}）；正在用 workspace/follow 新基线回读核对…`;
      } else if (op === 'rename') {
        const parsedItem = parseWorkspaceValue(outcome.value);
        if (parsedItem === null) {
          this.projectAdminBusy = false;
          this.projectAdminPhase = 'uncertain';
          this.projectAdminMessage = '';
          this.projectAdminError = 'workspace/rename 响应缺少有效 workspace（协议异常）；未自动重试。请点「重新读取项目状态」核对当前 Host 项目。';
          hilog.warn(DOMAIN, TAG, 'native project admin rename invalid response shape');
          return;
        }
        this.projectAdminPendingTitle = parsedItem.title;
        this.projectAdminPendingPath = parsedItem.path;
        this.projectAdminName = parsedItem.title;
        this.projectAdminPath = parsedItem.path;
        this.projectAdminMessage = '服务端已接受重命名；正在用 workspace/follow 新基线回读核对…';
      } else if (op === 'move-up' || op === 'move-down' || op === 'reorder') {
        const returnedOrder = parseWorkspaceOrderValue(outcome.value);
        if (returnedOrder === null) {
          this.projectAdminBusy = false;
          this.projectAdminPhase = 'uncertain';
          this.projectAdminMessage = '';
          this.projectAdminError = 'workspace/insertBefore 响应缺少有效 workspaceIds（协议异常）；未自动重试。请点「重新读取项目状态」核对当前 Host 项目顺序。';
          hilog.warn(DOMAIN, TAG, 'native project admin order invalid response shape');
          if (op === 'reorder') {
            this.projectAdminOpen = true;
          }
          return;
        }
        const returnedNames: string[] = [];
        for (let i = 0; i < returnedOrder.length; i++) {
          returnedNames.push(this.projectNameById(returnedOrder[i]));
        }
        this.projectAdminMessage = `服务端已接受顺序调整（回执 workspaceIds：${returnedNames.join(' → ')}）；正在用 workspace/follow 新基线回读核对…`;
      } else if (op === 'delete') {
        if (!parseWorkspaceDeleteValue(outcome.value)) {
          this.projectAdminBusy = false;
          this.projectAdminPhase = 'uncertain';
          this.projectAdminMessage = '';
          this.projectAdminError = 'workspace/delete 响应不是有效 {deleted:true}（协议异常）；未自动重试。请点「重新读取项目状态」核对当前 Host 项目。';
          hilog.warn(DOMAIN, TAG, 'native project admin delete invalid response shape');
          return;
        }
        this.projectAdminMessage = '服务端已接受删除项目注册；正在用 workspace/follow 新基线回读核对…';
      }
      this.projectAdminPhase = 'readback';
      this.startWorkspaceFollow();
      if (this.wsFollowState === 'off') {
        this.failProjectAdminReadback('workspace/follow 未能启动');
      }
    }).catch(() => {
      if (this.disposed) {
        return;
      }
      this.projectAdminBusy = false;
      this.projectAdminPhase = 'uncertain';
      this.projectAdminMessage = '';
      this.projectAdminError = `${endpoint} 调用异常（未收到有效回执）；未自动重试。请点「重新读取项目状态」核对 workspace/follow 基线。`;
      hilog.warn(DOMAIN, TAG, 'native project admin write rejected');
      if (op === 'reorder') {
        this.projectAdminOpen = true;
      }
    });
  }

  private failProjectAdminReadback(reason: string): void {
    if (!this.projectAdminBusy || this.projectAdminPhase !== 'readback') {
      return;
    }
    this.projectAdminBusy = false;
    this.projectAdminPhase = 'uncertain';
    this.projectAdminMessage = '';
    this.projectAdminError = `已提交${this.projectAdminOpLabel()}请求，但 workspace/follow 回读失败（${reason}）；未自动重试。请点「重新读取项目状态」核对。`;
    if (this.projectAdminOp === 'reorder') {
      this.projectAdminOpen = true;
    }
  }

  private finishProjectAdminReadback(): void {
    if (!this.projectAdminBusy || this.projectAdminPhase !== 'readback') {
      return;
    }
    const op: WorkspaceAdminOp = this.projectAdminTargetOp();
    const target: WorkspaceAdminTarget = {
      op: op,
      workspaceId: this.projectAdminPendingWorkspaceId,
      expectedTitle: this.projectAdminPendingTitle,
      expectedPath: this.projectAdminPendingPath,
      created: this.projectAdminPendingCreated,
      expectedOrder: this.projectAdminPendingExpectedOrder.slice(),
    };
    const result: WorkspaceAdminReadback = classifyWorkspaceReadback(this.wsFollow.items, target);
    const elapsed: number = Math.max(0, Date.now() - this.projectAdminStartedAt);
    this.projectAdminBusy = false;
    if (result.kind === 'verified') {
      const title: string = this.projectAdminPendingTitle.length > 0
        ? this.projectAdminPendingTitle : this.projectAdminName;
      let notice: string = '';
      if (op === 'create') {
        notice = `已注册 Host 项目并回读：${title}（created:${this.projectAdminPendingCreated ? 'true' : 'false'} · Host 项目 ${result.workspaceCount} 个 · ${elapsed} ms）`;
      } else if (op === 'rename') {
        notice = `已重命名 Host 项目并回读：${title}（Host 项目 ${result.workspaceCount} 个 · ${elapsed} ms）`;
      } else if (op === 'move-up') {
        notice = `已上移 Host 项目并回读：${title} → 第 ${result.workspaceIndex + 1} / ${result.workspaceCount} 位（${elapsed} ms）`;
      } else if (op === 'move-down') {
        notice = `已下移 Host 项目并回读：${title} → 第 ${result.workspaceIndex + 1} / ${result.workspaceCount} 位（${elapsed} ms）`;
      } else if (op === 'reorder') {
        notice = `已调整 Host 项目顺序并回读：${title} → 第 ${result.workspaceIndex + 1} / ${result.workspaceCount} 位（${elapsed} ms）`;
      } else {
        notice = `已删除 Host 项目注册并回读：${title}（Host 项目 ${result.workspaceCount} 个 · ${elapsed} ms）`;
      }
      this.clearProjectAdminDialog();
      this.projectAdminOp = 'create';
      this.projectNoticeMessage = notice;
      this.showActionToast('项目已更新');
      hilog.info(DOMAIN, TAG, 'native project admin verified: op=%{public}s count=%{public}d index=%{public}d', op, result.workspaceCount, result.workspaceIndex);
      return;
    }
    this.projectAdminMessage = '';
    if (result.kind === 'missing') {
      this.projectAdminPhase = 'missing';
      this.projectAdminError = `已提交${this.projectAdminOpLabel()}请求，但 workspace/follow 新基线未找到项目 ${this.shortProjectId(this.projectAdminPendingWorkspaceId)}（当前 ${result.workspaceCount} 个项目）；未自动重试。请点「重新读取项目状态」确认。`;
      if (this.projectAdminOp === 'reorder') {
        this.projectAdminOpen = true;
      }
      return;
    }
    this.projectAdminPhase = 'mismatch';
    if (result.detail === 'still-present') {
      this.projectAdminError = `已提交删除项目注册，但 workspace/follow 新基线仍包含该项目（当前 ${result.workspaceCount} 个项目）；未自动重试。请点「重新读取项目状态」确认。`;
    } else if (result.detail === 'title') {
      this.projectAdminError = `已提交${this.projectAdminOpLabel()}请求，但 workspace/follow 新基线中项目标题仍不符（期望 “${this.projectAdminPendingTitle}”）；未自动重试。请点「重新读取项目状态」确认。`;
    } else if (result.detail === 'path') {
      this.projectAdminError = `已提交${this.projectAdminOpLabel()}请求，但 workspace/follow 新基线中项目路径不符；未自动重试。请点「重新读取项目状态」确认。`;
    } else if (result.detail === 'order') {
      this.projectAdminError = `已提交${this.projectAdminOpLabel()}请求，但 workspace/follow 新基线项目顺序与预期不一致；未自动重试。请点「重新读取项目状态」确认。`;
    } else {
      this.projectAdminError = `已提交${this.projectAdminOpLabel()}请求，但 workspace/follow 新基线核对未通过（${result.detail}）；未自动重试。请点「重新读取项目状态」确认。`;
    }
    if (this.projectAdminOp === 'reorder') {
      this.projectAdminOpen = true;
    }
  }

  private retryProjectAdminReadback(): void {
    if (this.projectAdminBusy) {
      return;
    }
    if (this.projectAdminPhase === 'idle' || this.projectAdminPhase === 'rejected') {
      this.submitProjectAdmin();
      return;
    }
    this.projectAdminBusy = true;
    this.projectAdminPhase = 'readback';
    this.projectAdminError = '';
    this.projectAdminMessage = '正在重新打开 workspace/follow 回读项目状态…';
    this.startWorkspaceFollow();
    if (this.wsFollowState === 'off') {
      this.failProjectAdminReadback('workspace/follow 未能启动');
    }
  }

  private closeRenameDialog(): void {
    if (this.renameBusy) {
      return;
    }
    this.renameOpen = false;
    this.renamePhase = 'idle';
    this.renameError = '';
    this.renameMessage = '';
    this.renameInput = '';
    this.renameTargetId = '';
    this.renameTargetTitle = '';
    this.renameTargetCwd = '';
    this.pendingRenameId = '';
    this.pendingRenameTitle = '';
    this.renamedSeq = -1;
  }

  private renameReadbackOnly(): boolean {
    return this.renamePhase === 'uncertain' || this.renamePhase === 'mismatch' || this.renamePhase === 'missing';
  }

  private renamePrimaryLabel(): string {
    if (this.renamePhase === 'submitting') {
      return '正在保存…';
    }
    if (this.renamePhase === 'readback') {
      return '正在回读…';
    }
    if (this.renamePhase === 'rejected') {
      return '重新保存标题';
    }
    if (this.renameReadbackOnly()) {
      return '回读会话列表';
    }
    return '保存标题';
  }

  private renamePrimaryEnabled(): boolean {
    if (this.renameBusy) {
      return false;
    }
    if (this.renameReadbackOnly()) {
      return true;
    }
    return canSubmitRename(this.renameInput);
  }

  private submitRename(): void {
    if (this.readLinkWriteFrozen()) {
      this.renameError = '实时通道正在重连，暂时不能提交重命名；已保留输入，恢复后再试。';
      return;
    }
    if (this.renameBusy || !canSubmitRename(this.renameInput)) {
      return;
    }
    const targetId: string = this.renameTargetId;
    if (targetId.length === 0) {
      this.renameError = '重命名目标缺失；请关闭后重新长按会话。';
      return;
    }
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null || this.disposed) {
      return;
    }
    this.renameBusy = true;
    this.renamePhase = 'submitting';
    this.renameError = '';
    this.renameMessage = '正在提交重命名（只发一次 session/rename，不自动重试）…';
    this.pendingRenameId = '';
    this.pendingRenameTitle = '';
    this.renamedSeq = -1;
    this.renameStartedAt = Date.now();
    sdk.call('session/rename', buildSessionRenameArgs(targetId, this.renameInput), 15000).then((outcome: RpcCallOutcome) => {
      if (this.disposed) {
        return;
      }
      if (!outcome.ok) {
        this.renameBusy = false;
        this.pendingRenameId = '';
        this.pendingRenameTitle = '';
        this.renameMessage = '';
        const error = outcome.businessError;
        if (error !== null) {
          this.renamePhase = 'rejected';
          this.renameError = describeRenameFailure(error.code, error.message);
        } else {
          this.renamePhase = 'uncertain';
          this.renameError = `重命名回执不确定（${outcome.message}）；未自动重试。请点「回读会话列表」查看当前标题，确认未改名后再手动重试。`;
        }
        hilog.warn(DOMAIN, TAG, 'native rename failed: phase=%{public}s status=%{public}d', outcome.phase, outcome.status);
        return;
      }
      const accepted = parseSessionRenameValue(outcome.value);
      if (accepted === null) {
        this.renameBusy = false;
        this.renamePhase = 'uncertain';
        this.renameMessage = '';
        this.pendingRenameId = '';
        this.pendingRenameTitle = '';
        this.renameError = 'session/rename 响应缺少有效 title/seq（协议异常）；未自动重试。请点「回读会话列表」查看当前标题。';
        hilog.warn(DOMAIN, TAG, 'native rename invalid response shape');
        return;
      }
      this.pendingRenameId = targetId;
      this.pendingRenameTitle = accepted.title;
      this.renamedSeq = accepted.seq;
      this.renamePhase = 'readback';
      this.renameMessage = `服务端已接受标题「${accepted.title}」（seq ${accepted.seq}）；正在回读 session/list 核对…`;
      this.loadSessions();
    }).catch(() => {
      if (this.disposed) {
        return;
      }
      this.renameBusy = false;
      this.renamePhase = 'uncertain';
      this.renameMessage = '';
      this.pendingRenameId = '';
      this.pendingRenameTitle = '';
      this.renameError = 'session/rename 调用异常（未收到有效回执）；未自动重试。请点「回读会话列表」查看当前标题，确认未改名后再手动重试。';
      hilog.warn(DOMAIN, TAG, 'native rename rejected');
    });
  }

  private failRenameReadback(reason: string): void {
    if (this.pendingRenameId.length === 0) {
      return;
    }
    this.renameBusy = false;
    this.renamePhase = 'uncertain';
    this.renameMessage = '';
    this.renameError = `已收到接受标题「${this.pendingRenameTitle}」（seq ${this.renamedSeq}），但会话列表回读失败（${reason}）；未自动重试。请点「回读会话列表」确认。`;
  }

  private finishRenameReadback(items: SessionSummary[]): void {
    if (this.pendingRenameId.length === 0) {
      return;
    }
    const sid: string = this.pendingRenameId;
    const accepted: string = this.pendingRenameTitle;
    const seq: number = this.renamedSeq;
    const result = classifyRenameReadback(items, sid, accepted);
    this.pendingRenameId = '';
    this.pendingRenameTitle = '';
    this.renameBusy = false;
    if (result.kind === 'verified' && result.item !== null) {
      this.renameOpen = false;
      this.renamePhase = 'success';
      this.renameError = '';
      this.renameMessage = '';
      this.renameInput = '';
      this.renameTargetId = '';
      this.renameTargetTitle = '';
      this.renameTargetCwd = '';
      this.renameNoticeSessionId = sid;
      const elapsed: number = Math.max(0, Date.now() - this.renameStartedAt);
      this.renameNoticeMessage = `已重命名并回读：${sessionTitleOf(result.item)}（seq ${seq} · ${elapsed} ms）`;
      if (this.screen === 'history' && this.historySessionId === sid) {
        this.historyTitle = sessionTitleOf(result.item);
      }
      this.showActionToast('已重命名：' + sessionTitleOf(result.item));
      hilog.info(DOMAIN, TAG, 'native rename verified: title matched; list count=%{public}d', items.length);
      return;
    }
    this.renameMessage = '';
    if (result.kind === 'title-mismatch' && result.item !== null) {
      this.renamePhase = 'mismatch';
      this.renameError = `服务端已接受标题「${accepted}」，但回读列表仍为「${sessionTitleOf(result.item)}」；未自动重试。请点「回读会话列表」确认。`;
      return;
    }
    this.renamePhase = 'missing';
    this.renameError = `已收到接受标题「${accepted}」，但当前 session/list 未找到会话（${shortSessionId(sid)}）；未自动重试。请点「回读会话列表」确认。`;
  }

  private retryRenameReadback(): void {
    if (this.renameBusy) {
      return;
    }
    if (this.pendingRenameId.length > 0) {
      this.renameBusy = true;
      this.renamePhase = 'readback';
      this.renameError = '';
      this.renameMessage = '正在重新回读 session/list 核对重命名…';
      this.loadSessions();
      return;
    }
    // No accepted title to compare (rejected/uncertain without pending,
    // mismatch or missing): close the dialog and reload the list only.
    this.renameOpen = false;
    this.renamePhase = 'idle';
    this.renameError = '';
    this.renameMessage = '';
    this.loadSessions();
  }

  private dismissRenameNotice(): void {
    if (this.renamePhase === 'success') {
      this.renamePhase = 'idle';
      this.renameNoticeSessionId = '';
      this.renameNoticeMessage = '';
    }
  }

  private openRenamedSession(): void {
    const item: SessionSummary | null = findSessionById(this.sessions, this.renameNoticeSessionId);
    if (item === null) {
      this.renameNoticeMessage = `当前列表未找到重命名会话（${shortSessionId(this.renameNoticeSessionId)}）；请刷新会话列表。`;
      return;
    }
    this.openHistory(item);
  }

  // ---------------------------------------------------------------------------
  // P1-04d: workspace/follow subscription (archived/pinned sets only).
  // First baseline is the readback source; a reconnect gets a fresh baseline.
  // ---------------------------------------------------------------------------

  private stopWorkspaceFollow(): void {
    this.wsToken += 1;
    const mux: NativeMuxClient | null = this.wsMux;
    this.wsMux = null;
    this.wsFollowId = '';
    if (mux !== null) {
      mux.dispose('p1-workspace-follow-stop').catch(() => {});
    }
    this.wsFollowState = 'off';
  }

  private onWorkspaceFollowFailure(reason: string): void {
    this.wsFollowState = 'error';
    hilog.warn(DOMAIN, TAG, 'native workspace follow failed: %{public}s', reason);
    if (this.archiveBusy && this.archivePhase === 'readback') {
      this.failArchiveReadback(reason);
    }
    if (this.projectAdminBusy && this.projectAdminPhase === 'readback') {
      this.failProjectAdminReadback(reason);
    }
  }

  private handleWorkspaceFollowFrame(frame: MuxServerFrame, token: number): void {
    if (this.disposed || token !== this.wsToken) {
      return;
    }
    if (frame.type === 'error' && frame.error !== null) {
      this.onWorkspaceFollowFailure(`workspace/follow 错误 ${frame.error.code}`);
      return;
    }
    if (frame.type === 'end') {
      this.onWorkspaceFollowFailure('workspace/follow 已结束');
      return;
    }
    if (frame.type !== 'item' || frame.value === null) {
      return;
    }
    const applied: WorkspaceFollowApply = applyWorkspaceFollowFrame(frame.value, this.wsFollow);
    if (!applied.ok) {
      this.onWorkspaceFollowFailure(applied.error);
      return;
    }
    this.wsFollow = applied.state;
    this.archivedIds = applied.state.archivedSessionIds.slice();
    this.wsItems = applied.state.items.slice();
    this.wsPinnedIds = applied.state.pinnedSessionIds.slice();
    this.wsTreeRev += 1;
    this.wsFollowState = 'ready';
    if (applied.kind === 'baseline' || applied.kind === 'replace') {
      hilog.info(DOMAIN, TAG, 'native workspace follow ready: items=%{public}d archived=%{public}d', applied.state.items.length, applied.state.archivedSessionIds.length);
      if (!this.drawerOpen || this.shellFixed()) {
        this.ensureSidebarDefaults();
      }
    }
    if ((applied.kind === 'baseline' || applied.kind === 'replace') && this.archiveBusy && this.archivePhase === 'readback') {
      this.finishArchiveReadback();
    }
    if ((applied.kind === 'baseline' || applied.kind === 'replace') && this.projectAdminBusy && this.projectAdminPhase === 'readback') {
      this.finishProjectAdminReadback();
    }
    if (this.createPhase === 'success' && !this.createdMembershipVerified && this.createdSessionId.length > 0
      && this.pendingCreateWorkspaceId.length > 0) {
      const member: boolean = applied.state.items.some((project: WorkspaceProjectSummary) => {
        return project.workspaceId === this.pendingCreateWorkspaceId && project.sessionIds.includes(this.createdSessionId);
      });
      if (member) {
        this.createdMembershipVerified = true;
        this.createMessage = this.createMessage.replace(' · 等待 workspace/follow 项目成员更新', ' · Host 项目成员已回读');
        hilog.info(DOMAIN, TAG, 'native create membership verified: workspace follow');
      }
    }
  }

  private startWorkspaceFollow(): void {
    this.stopWorkspaceFollow();
    if (this.disposed || this.phase !== 'ready') {
      return;
    }
    const token: number = this.wsToken;
    this.wsFollow = emptyWorkspaceFollowState();
    this.wsItems = [];
    this.wsPinnedIds = [];
    this.wsTreeRev += 1;
    this.wsFollowState = 'connecting';
    const mux: NativeMuxClient = new NativeMuxClient(this.origin);
    this.wsMux = mux;
    const callbacks: MuxCallbacks = {
      onOpen: () => {
        if (this.disposed || token !== this.wsToken) {
          return;
        }
        this.wsFollowId = 'ws-follow-' + token.toString(36) + '-' + Date.now().toString(36);
        const text: string = buildMuxOpen(this.wsFollowId, 'workspace/follow', {});
        mux.send(text).then((ok: boolean) => {
          if (this.disposed || token !== this.wsToken) {
            return;
          }
          if (!ok) {
            this.onWorkspaceFollowFailure('workspace/follow open 发送失败');
          }
        }).catch(() => {
          if (this.disposed || token !== this.wsToken) {
            return;
          }
          this.onWorkspaceFollowFailure('workspace/follow open 发送异常');
        });
      },
      onHeaders: () => {
        // Headers are transport details; the list view only shows archived sets.
      },
      onText: (text: string) => {
        if (this.disposed || token !== this.wsToken) {
          return;
        }
        const outcome = parseMuxServerFrame(text);
        if (!outcome.ok || outcome.frame === null) {
          return;
        }
        const frame: MuxServerFrame = outcome.frame;
        if (this.wsFollowId.length > 0 && frame.streamId === this.wsFollowId) {
          this.handleWorkspaceFollowFrame(frame, token);
        }
      },
      onBinary: () => {
        // workspace/follow frames are text.
      },
      onClosed: (code: number, reason: string) => {
        if (this.disposed || token !== this.wsToken) {
          return;
        }
        this.onWorkspaceFollowFailure(`连接关闭（${code}）`);
      },
      onError: (code: number, data: string, message: string) => {
        if (this.disposed || token !== this.wsToken) {
          return;
        }
        this.onWorkspaceFollowFailure(`连接错误（${code}）`);
      },
      onTimeout: (phase: string) => {
        if (this.disposed || token !== this.wsToken) {
          return;
        }
        this.onWorkspaceFollowFailure(`超时（${phase}）`);
      },
    };
    const options: MuxConnectOptions = { cookie: true, originPort: true };
    mux.connect(callbacks, options).then((requested: boolean) => {
      if (this.disposed || token !== this.wsToken) {
        return;
      }
      if (!requested) {
        this.onWorkspaceFollowFailure('连接未发起');
      }
    }).catch(() => {
      if (this.disposed || token !== this.wsToken) {
        return;
      }
      this.onWorkspaceFollowFailure('连接异常');
    });
  }

  // ---------------------------------------------------------------------------
  // P2-05d: page-level `$events` interaction channel (approval + questions)
  //
  // Opened only after the native data link reports `ready`. It stays alive on
  // the list and history screens (switching sessions never reopens it) and
  // receives Host pendings for EVERY session; only the current session's cards
  // are rendered, other sessions are count-only. Every callback is guarded by
  // token + clientId + eventId. Nothing is auto-answered, auto-retried or sent
  // as `next`; "go to computer" only switches the page and leaves the Host
  // pending untouched for the Web owner.
  // ---------------------------------------------------------------------------

  /**
   * Entry to the `$events` channel. applyReport() resets the reconnect machine
   * just before the first start (phase idle => no recovery banner). Any other
   * call is a manual reconnect after a loss/permanent error: it cancels a
   * pending backoff timer and runs the next attempt now.
   */
  private startRemoteEvents(): void {
    this.clearReadReconnectTimer();
    this.clearReadRecoveredDismissTimer();
    if (this.readReconnect.snapshot().phase === 'idle') {
      this.readReconnect.reset();
    } else {
      this.readReconnect.manualAttempt();
    }
    this.syncReadReconnectUi();
    this.teardownRemoteEvents();
    if (this.disposed || this.phase !== 'ready' || this.sdk === null) {
      return;
    }
    this.openRemoteEventsMux();
  }

  /** Auto or foreground-forced retry: the reconnect machine validated the token. */
  private beginRemoteEventsAttempt(): void {
    this.teardownRemoteEvents();
    if (this.disposed || this.phase !== 'ready' || this.sdk === null) {
      this.readReconnect.stop();
      this.syncReadReconnectUi();
      return;
    }
    this.openRemoteEventsMux();
  }

  /** Open one fresh `$events` mux with a new eventsToken generation. */
  private openRemoteEventsMux(): void {
    const token: number = this.eventsToken;
    this.remoteEventState = 'connecting';
    this.remoteEventMessage = '';
    this.eventsClientId = '';
    this.eventsOrder = 0;
    this.remoteInteractions = [];
    const mux: NativeMuxClient = new NativeMuxClient(this.origin);
    this.eventsMux = mux;
    const callbacks: MuxCallbacks = {
      onOpen: () => {
        if (this.disposed || token !== this.eventsToken) {
          return;
        }
        this.eventsStreamId = 'events-' + token.toString(36) + '-' + Date.now().toString(36);
        // payload.args MUST be exactly {} for $events.
        const text: string = buildMuxOpen(this.eventsStreamId, REMOTE_EVENTS_ENDPOINT, {});
        mux.send(text).then((ok: boolean) => {
          if (this.disposed || token !== this.eventsToken) {
            return;
          }
          if (!ok) {
            this.failRemoteEvents(token, '交互通道 open 发送失败');
          }
        }).catch(() => {
          if (this.disposed || token !== this.eventsToken) {
            return;
          }
          this.failRemoteEvents(token, '交互通道 open 发送异常');
        });
      },
      onHeaders: () => {
        // Interaction channel headers are transport details only.
      },
      onText: (text: string) => {
        if (this.disposed || token !== this.eventsToken) {
          return;
        }
        const frameOutcome = parseMuxServerFrame(text);
        if (!frameOutcome.ok || frameOutcome.frame === null) {
          return;
        }
        const frame: MuxServerFrame = frameOutcome.frame;
        if (this.eventsStreamId.length > 0 && frame.streamId === this.eventsStreamId) {
          this.handleRemoteEventsFrame(frame, token);
          return;
        }
        this.handleInteractionAuxFrame(frame, token);
      },
      onBinary: () => {
        // $events frames are text only.
      },
      onClosed: (code: number, reason: string) => {
        if (this.disposed || token !== this.eventsToken) {
          return;
        }
        this.failRemoteEvents(token, '交互通道连接已关闭（' + String(code) + '）');
      },
      onError: (code: number, data: string, message: string) => {
        if (this.disposed || token !== this.eventsToken) {
          return;
        }
        this.failRemoteEvents(token, '交互通道连接错误（' + String(code) + '）');
      },
      onTimeout: (phase: string) => {
        if (this.disposed || token !== this.eventsToken) {
          return;
        }
        this.failRemoteEvents(token, '交互通道超时（' + phase + '）');
      },
    };
    const options: MuxConnectOptions = { cookie: true, originPort: true };
    mux.connect(callbacks, options).then((requested: boolean) => {
      if (this.disposed || token !== this.eventsToken) {
        return;
      }
      if (!requested) {
        this.failRemoteEvents(token, '交互通道连接未发起');
      }
    }).catch(() => {
      if (this.disposed || token !== this.eventsToken) {
        return;
      }
      this.failRemoteEvents(token, '交互通道连接异常');
    });
  }

  /** Full stop: cancel the auto-reconnect timer and tear the channel down. */
  private stopRemoteEvents(): void {
    this.clearReadReconnectTimer();
    this.clearReadRecoveredDismissTimer();
    this.readReconnect.stop();
    this.syncReadReconnectUi();
    this.teardownRemoteEvents();
  }

  /** Drop the current events mux/state without touching retry scheduling. */
  private teardownRemoteEvents(): void {
    this.eventsToken += 1;
    this.releaseAllInteractionAuxAndTimers(true);
    const mux: NativeMuxClient | null = this.eventsMux;
    this.eventsMux = null;
    this.eventsStreamId = '';
    this.eventsClientId = '';
    this.eventsOrder = 0;
    this.remoteInteractions = [];
    this.remoteEventState = 'off';
    this.remoteEventMessage = '';
    if (mux !== null) {
      mux.dispose('p2-interactions-stop').catch(() => {});
    }
  }

  /**
   * Event-stream loss (closed/error/end/protocol error): keep the pending
   * cards, clear the event clientId and disable all answer controls. A
   * transient loss schedules ONE automatic, read-only retry with the recovery
   * backoff; auth-expired (phase != ready) and permanent gateway refusals
   * (`autoRetry=false`) stop the loop and keep only the manual button. No
   * automatic result is ever sent.
   */
  private failRemoteEvents(token: number, message: string, autoRetry: boolean = true): void {
    if (this.disposed || token !== this.eventsToken) {
      return;
    }
    this.eventsToken += 1;
    this.releaseAllInteractionAuxAndTimers(false);
    this.eventsClientId = '';
    this.eventsStreamId = '';
    const mux: NativeMuxClient | null = this.eventsMux;
    this.eventsMux = null;
    if (mux !== null) {
      mux.dispose('p2-interactions-lost').catch(() => {});
    }
    this.remoteInteractions = markInteractionsDisconnected(this.remoteInteractions);
    this.remoteEventState = 'error';
    this.remoteEventMessage = message;
    hilog.warn(DOMAIN, TAG, 'native remote events lost: %{public}s', message);
    // Locally generated protocol errors are not transient network losses: a
    // reconnect would only repeat the same bad frame, so keep them manual.
    const protocolStop: boolean = message.indexOf('交互通道协议错误') >= 0
      || message.indexOf('交互通道收到无法识别的数据') >= 0;
    this.scheduleReadReconnect(autoRetry && !protocolStop && this.phase === 'ready' && !this.disposed);
    if (this.phase === 'ready' && !this.disposed) {
      // 401/403 on the events channel is not always distinguishable from a
      // transport loss. A cheap read-only list call lets the existing auth
      // handler stop the loop and take the re-pair path instead of retrying.
      this.verifyReadAuthAfterLoss();
    }
  }

  // ---------------------------------------------------------------------------
  // P2-06 T4: read-channel auto-reconnect loop + readback reconciliation
  // ---------------------------------------------------------------------------

  private clearReadReconnectTimer(): void {
    if (this.readReconnectTimer !== -1) {
      clearTimeout(this.readReconnectTimer);
      this.readReconnectTimer = -1;
    }
  }

  private clearReadRecoveredDismissTimer(): void {
    if (this.readRecoveredDismissTimer !== -1) {
      clearTimeout(this.readRecoveredDismissTimer);
      this.readRecoveredDismissTimer = -1;
    }
  }

  /** A recovered read link makes the "reconnecting" write-freeze notices stale. */
  private clearReadLinkFreezeNotices(): void {
    const prefix: string = '实时通道正在重连，暂时不能';
    if (this.createMessage.startsWith(prefix)) {
      this.createMessage = '';
    }
    if (this.archiveError.startsWith(prefix)) {
      this.archiveError = '';
    }
    if (this.projectAdminError.startsWith(prefix)) {
      this.projectAdminError = '';
    }
    if (this.renameError.startsWith(prefix)) {
      this.renameError = '';
    }
    if (this.modelSelectError.startsWith(prefix)) {
      this.modelSelectError = '';
    }
    if (this.presetSelectError.startsWith(prefix)) {
      this.presetSelectError = '';
    }
    if (this.composerNotice.startsWith(prefix)) {
      this.composerNotice = '';
    }
    if (this.composerQueueError.startsWith(prefix)) {
      this.composerQueueError = '';
    }
  }

  private syncReadReconnectUi(): void {
    const snapshot: ReadReconnectSnapshot = this.readReconnect.snapshot();
    this.readReconnectPhase = snapshot.phase;
    this.readReconnectAttempt = snapshot.attempt;
    this.readReconnectDelayMs = snapshot.delayMs;
  }

  /** Banner text for the read-channel reconnect state ('' = hidden). */
  private readReconnectBannerText(): string {
    if (this.disposed || this.phase !== 'ready') {
      return '';
    }
    return readReconnectLabel(this.readReconnectPhase, this.readReconnectAttempt, this.readReconnectDelayMs);
  }

  /**
   * Schedule the one pending retry timer. The machine refuses a second timer
   * while one is armed/in flight; an ineligible loss stops the loop.
   */
  private scheduleReadReconnect(eligible: boolean): void {
    this.clearReadRecoveredDismissTimer();
    const plan: ReadReconnectSchedule | null = this.readReconnect.onLost(eligible, Math.random());
    this.syncReadReconnectUi();
    if (this.readReconnectPhase !== 'waiting') {
      // Ineligible: machine stopped; make sure no old timer survives.
      this.clearReadReconnectTimer();
      return;
    }
    if (plan === null) {
      // Already waiting/in flight: single-task lock, keep the existing timer.
      return;
    }
    this.clearReadReconnectTimer();
    const token: number = plan.token;
    hilog.info(DOMAIN, TAG, 'read reconnect scheduled: attempt=%{public}d delayMs=%{public}d',
      plan.attempt, plan.delayMs);
    this.readReconnectTimer = setTimeout(() => {
      this.readReconnectTimer = -1;
      this.onReadReconnectTimer(token);
    }, plan.delayMs);
  }

  private onReadReconnectTimer(token: number): void {
    this.readReconnectTimer = -1;
    if (this.disposed || this.phase !== 'ready') {
      this.readReconnect.stop();
      this.syncReadReconnectUi();
      return;
    }
    const fired: number = this.readReconnect.fire(token);
    this.syncReadReconnectUi();
    if (fired === 0) {
      // Stale timer from a cancelled/superseded epoch: never start a mux.
      hilog.info(DOMAIN, TAG, 'read reconnect stale timer ignored');
      return;
    }
    hilog.info(DOMAIN, TAG, 'read reconnect attempt: attempt=%{public}d', this.readReconnectAttempt);
    this.beginRemoteEventsAttempt();
  }

  /**
   * Foreground fast retry: cancel the remaining backoff and try now. Returns
   * true when an immediate attempt was started (the recovery readback covers
   * the re-read after `ready`, so the caller must not double the resync work).
   */
  private tryReadReconnectNow(): boolean {
    if (this.disposed || this.phase !== 'ready' || this.remoteEventState !== 'error') {
      return false;
    }
    const token: number = this.readReconnect.retryNow(true);
    this.syncReadReconnectUi();
    if (token === 0) {
      return false;
    }
    this.clearReadReconnectTimer();
    this.clearReadRecoveredDismissTimer();
    hilog.info(DOMAIN, TAG, 'read reconnect immediate retry: attempt=%{public}d', this.readReconnectAttempt);
    this.beginRemoteEventsAttempt();
    return true;
  }

  /**
   * Read-only reconciliation after the `$events` channel recovered. Re-reads
   * sessions, workspace/follow baseline, history, composer projections and
   * attachment limits for the current screen. It never clears drafts,
   * composer pending state, reading anchors or the history model by itself;
   * loadHistory() already preserves those through the P1-05 anchor path.
   */
  private performReadRecoveryReadback(): void {
    if (this.disposed || this.phase !== 'ready') {
      return;
    }
    const plan: ReadRecoveryReadbackPlan = planReadRecoveryReadback({
      phase: this.phase,
      screen: this.screen,
      historySessionId: this.historySessionId,
      workspaceFollowState: this.wsFollowState,
    });
    if (!plan.reloadList && !plan.reloadHistory && !plan.restartWorkspaceFollow) {
      return;
    }
    this.readRecoveryReadbackCount += 1;
    hilog.info(DOMAIN, TAG, 'read recovery readback: count=%{public}d screen=%{public}s ws=%{public}s',
      this.readRecoveryReadbackCount, this.screen, this.wsFollowState);
    if (plan.reloadList) {
      this.loadSessions();
    }
    if (plan.restartWorkspaceFollow) {
      this.startWorkspaceFollow();
    }
    if (plan.reloadHistory) {
      const sessionId: string = this.historySessionId;
      this.loadHistory();
      if (plan.reloadProjections) {
        this.refreshModelSelection(sessionId);
        this.refreshPresetState(sessionId);
        this.refreshComposerQueue(sessionId);
        this.scheduleUserQuestionsProjectionRefresh();
        this.refreshAttachmentLimits(sessionId);
        this.scheduleTimelineRefresh();
      }
    }
  }

  private scheduleReadRecoveredDismiss(): void {
    this.clearReadRecoveredDismissTimer();
    this.readRecoveredDismissTimer = setTimeout(() => {
      this.readRecoveredDismissTimer = -1;
      this.readReconnect.dismissRecovered();
      this.syncReadReconnectUi();
    }, READ_RECOVERED_VISIBLE_MS);
  }

  /** True while a write that depends on live state must be refused. */
  private readLinkWriteFrozen(): boolean {
    return isReadLinkWriteFrozen({
      disposed: this.disposed,
      phase: this.phase,
      readReconnectPhase: this.readReconnectPhase,
    });
  }

  /**
   * Read-only auth check after an events-channel loss. It does not touch the
   * list UI state; only an unauthorized/forbidden outcome is forwarded to the
   * existing handleAuthOutcome (which stops auto reconnect; 401 keeps the
   * existing re-pair hand-off and 403 keeps the credential).
   */
  private verifyReadAuthAfterLoss(): void {
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null || this.disposed) {
      return;
    }
    sdk.listSessions().then((outcome: RpcCallOutcome) => {
      if (this.disposed || this.phase !== 'ready') {
        return;
      }
      if (outcome.phase === 'unauthorized' || outcome.phase === 'forbidden') {
        hilog.warn(DOMAIN, TAG, 'read auth check after events loss: phase=%{public}s status=%{public}d',
          outcome.phase, outcome.status);
        this.handleAuthOutcome(outcome);
      }
    }).catch(() => {});
  }

  private handleRemoteEventsFrame(frame: MuxServerFrame, token: number): void {
    if (this.disposed || token !== this.eventsToken) {
      return;
    }
    if (frame.type === 'error' && frame.error !== null) {
      this.failRemoteEvents(token, describeRemoteEventsStreamError(frame.error.code, frame.error.message),
        isRetryableRemoteEventsErrorCode(frame.error.code));
      return;
    }
    if (frame.type === 'end') {
      this.failRemoteEvents(token, '交互通道已结束（Host 关闭）。未处理项仍保留，可手动重连。');
      return;
    }
    if (frame.type !== 'item') {
      return;
    }
    const parsed: RemoteEventParse = parseRemoteEventValue(frame.value);
    if (!parsed.ok) {
      this.failRemoteEvents(token, '交互通道收到无法识别的数据（' + parsed.problem + '），已停止；请手动重连。');
      return;
    }
    if (parsed.kind === 'ready' && parsed.ready !== null) {
      if (this.eventsClientId.length > 0) {
        this.failRemoteEvents(token, '交互通道协议错误：重复的 ready。');
        return;
      }
      this.eventsClientId = parsed.ready.clientId;
      this.remoteEventState = 'ready';
      this.remoteEventMessage = '';
      // New generation: the old clientId is dead. Host re-delivers every
      // still-pending waterfall right after ready, with this new clientId.
      // Any local wait claim / timeout observer from the old generation is
      // dead too: release before taking the new deliveries.
      this.releaseAllInteractionAuxAndTimers(true);
      this.remoteInteractions = [];
      this.scheduleUserQuestionsProjectionRefresh();
      // P2-06 T4: a recovered channel ends the retry loop, resets the backoff
      // and triggers one read-only reconciliation of the main page state.
      const recovered: boolean = this.readReconnect.onSuccess();
      this.syncReadReconnectUi();
      if (recovered) {
        this.clearReadLinkFreezeNotices();
        this.performReadRecoveryReadback();
        this.scheduleReadRecoveredDismiss();
      }
      return;
    }
    if (this.eventsClientId.length === 0) {
      this.failRemoteEvents(token, '交互通道协议错误：ready 之前收到交互帧。');
      return;
    }
    if (parsed.kind === 'emit') {
      return;
    }
    if (parsed.kind === 'cancel' && parsed.cancel !== null) {
      this.remoteInteractions = applyInteractionCancel(this.remoteInteractions, parsed.cancel.eventId);
      this.releaseInteractionAuxForEvent(parsed.cancel.eventId);
      this.ensureInteractionTick();
      this.scheduleUserQuestionsProjectionRefresh();
      return;
    }
    if (parsed.kind === 'waterfall' && parsed.waterfall !== null) {
      this.eventsOrder += 1;
      this.remoteInteractions = upsertInteraction(
        this.remoteInteractions, parsed.waterfall, this.eventsClientId, Date.now(), this.eventsOrder);
      const delivered: RemoteInteractionEntry | null =
        findInteraction(this.remoteInteractions, parsed.waterfall.eventId);
      if (delivered !== null) {
        this.maybeOpenInteractionTimerForEntry(delivered);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // P2-05 timed waits / blocking timeouts / continued question projection
  // ---------------------------------------------------------------------------

  private findInteractionAux(streamId: string): InteractionAuxStream | null {
    for (let index = 0; index < this.interactionAuxStreams.length; index++) {
      if (this.interactionAuxStreams[index].streamId === streamId) {
        return this.interactionAuxStreams[index];
      }
    }
    return null;
  }

  private removeInteractionAux(streamId: string, sendCancel: boolean): InteractionAuxStream | null {
    let removed: InteractionAuxStream | null = null;
    const kept: InteractionAuxStream[] = [];
    for (let index = 0; index < this.interactionAuxStreams.length; index++) {
      const aux: InteractionAuxStream = this.interactionAuxStreams[index];
      if (aux.streamId === streamId) {
        removed = aux;
      } else {
        kept.push(aux);
      }
    }
    if (removed === null) {
      return null;
    }
    this.interactionAuxStreams = kept;
    const mux: NativeMuxClient | null = this.eventsMux;
    if (sendCancel && mux !== null) {
      mux.send(buildMuxCancel(streamId)).catch(() => {});
    }
    return removed;
  }

  private releaseInteractionAuxForEvent(eventId: string): void {
    const streamIds: string[] = [];
    for (let index = 0; index < this.interactionAuxStreams.length; index++) {
      if (this.interactionAuxStreams[index].eventId === eventId) {
        streamIds.push(this.interactionAuxStreams[index].streamId);
      }
    }
    for (let index = 0; index < streamIds.length; index++) {
      this.removeInteractionAux(streamIds[index], true);
    }
  }

  /**
   * Drop every wait claim / timeout observer and all local deadlines. A wait
   * claim is the only thing keeping the Host's timed wait from expiring, so a
   * failed/superseded scope must always release it (sendCancel=false is only
   * for an already-dead mux).
   */
  private releaseAllInteractionAuxAndTimers(sendCancel: boolean): void {
    const mux: NativeMuxClient | null = this.eventsMux;
    if (sendCancel && mux !== null) {
      for (let index = 0; index < this.interactionAuxStreams.length; index++) {
        mux.send(buildMuxCancel(this.interactionAuxStreams[index].streamId)).catch(() => {});
      }
    }
    this.interactionAuxStreams = [];
    this.interactionHoldPending = [];
    this.stopInteractionTick();
    this.remoteInteractions = clearAllInteractionTimers(this.remoteInteractions);
  }

  private abandonInteractionAux(aux: InteractionAuxStream): void {
    this.removeInteractionAux(aux.streamId, true);
    const entry: RemoteInteractionEntry | null = findInteraction(this.remoteInteractions, aux.eventId);
    if (entry === null || entry.timerKind !== aux.kind) {
      return;
    }
    if (entry.timerState === 'opening' || entry.timerState === 'active') {
      this.remoteInteractions = setInteractionTimer(this.remoteInteractions, entry.eventId, 'none', 'none', 0);
      this.ensureInteractionTick();
    }
  }

  private markInteractionAuxLost(streamId: string, sendCancel: boolean): void {
    const aux: InteractionAuxStream | null = this.removeInteractionAux(streamId, sendCancel);
    if (aux === null) {
      return;
    }
    const entry: RemoteInteractionEntry | null = findInteraction(this.remoteInteractions, aux.eventId);
    if (entry === null || entry.clientId !== this.eventsClientId || entry.agentId !== this.historySessionId) {
      return;
    }
    if (entry.timerKind !== aux.kind) {
      return;
    }
    if (entry.phase === 'sending') {
      // A stream can end because the Host accepted our in-flight result; let
      // the result callback clear the timer instead of flashing "lost".
      return;
    }
    if (entry.timerState !== 'opening' && entry.timerState !== 'active'
      && entry.timerState !== 'engaged') {
      return;
    }
    this.remoteInteractions = setInteractionTimer(this.remoteInteractions, entry.eventId, aux.kind, 'lost', 0);
    this.ensureInteractionTick();
  }

  private openInteractionAux(kind: string, entry: RemoteInteractionEntry, targetId: string): void {
    const mux: NativeMuxClient | null = this.eventsMux;
    if (mux === null || this.disposed || this.screen !== 'history' || this.remoteEventState !== 'ready') {
      return;
    }
    if (kind !== 'wait' && kind !== 'timeout') {
      return;
    }
    if (entry.agentId !== this.historySessionId || entry.clientId !== this.eventsClientId) {
      return;
    }
    if (entry.kind !== 'questions' || entry.questions === null || entry.phase !== 'pending') {
      return;
    }
    if (entry.timerKind !== 'none') {
      return;
    }
    const token: number = this.eventsToken;
    this.interactionAuxSeq += 1;
    const streamId: string = 'p205-' + kind + '-' + token.toString(36) + '-'
      + Date.now().toString(36) + '-' + this.interactionAuxSeq.toString(36);
    this.interactionAuxStreams = this.interactionAuxStreams.concat([{
      streamId: streamId,
      eventId: entry.eventId,
      agentId: entry.agentId,
      kind: kind,
      targetId: targetId,
    }]);
    this.remoteInteractions = setInteractionTimer(this.remoteInteractions, entry.eventId, kind, 'opening', 0);
    let endpoint: string = '';
    let args: Object;
    if (kind === 'wait') {
      endpoint = USER_QUESTIONS_ATTACH_WAIT_ENDPOINT;
      const waitArgs: UserQuestionsWaitArgs = { agentId: entry.agentId, callId: targetId };
      args = waitArgs;
    } else {
      endpoint = USER_QUESTIONS_WATCH_TIMEOUT_ENDPOINT;
      const timeoutArgs: UserQuestionsTimeoutArgs = { agentId: entry.agentId, id: targetId };
      args = timeoutArgs;
    }
    mux.send(buildMuxOpen(streamId, endpoint, args)).then((ok: boolean) => {
      if (this.disposed || token !== this.eventsToken) {
        return;
      }
      if (!ok) {
        this.markInteractionAuxLost(streamId, false);
      }
    }).catch(() => {
      if (this.disposed || token !== this.eventsToken) {
        return;
      }
      this.markInteractionAuxLost(streamId, false);
    });
  }

  private maybeOpenInteractionTimerForEntry(entry: RemoteInteractionEntry): void {
    if (this.disposed || this.screen !== 'history' || this.remoteEventState !== 'ready') {
      return;
    }
    if (entry.agentId !== this.historySessionId || entry.clientId !== this.eventsClientId) {
      return;
    }
    if (entry.kind !== 'questions' || entry.questions === null || entry.phase !== 'pending') {
      return;
    }
    if (entry.timerKind !== 'none') {
      return;
    }
    const request = entry.questions;
    if (request.wait !== null) {
      if (request.wait.timed) {
        this.openInteractionAux('wait', entry, request.wait.callId);
      }
      return;
    }
    if (request.timeout !== null) {
      this.openInteractionAux('timeout', entry, request.timeout.id);
    }
  }

  /** Re-open claims for still-pending timed cards after entering a session. */
  private resumeInteractionTimersForHistory(): void {
    if (this.disposed || this.screen !== 'history' || this.remoteEventState !== 'ready') {
      return;
    }
    for (let index = 0; index < this.remoteInteractions.length; index++) {
      const entry: RemoteInteractionEntry = this.remoteInteractions[index];
      if (entry.agentId === this.historySessionId && entry.clientId === this.eventsClientId) {
        this.maybeOpenInteractionTimerForEntry(entry);
      }
    }
  }

  private handleInteractionAuxFrame(frame: MuxServerFrame, token: number): void {
    if (this.disposed || token !== this.eventsToken) {
      return;
    }
    const aux: InteractionAuxStream | null = this.findInteractionAux(frame.streamId);
    if (aux === null) {
      return;
    }
    if (frame.type === 'error' || frame.type === 'end') {
      this.markInteractionAuxLost(frame.streamId, false);
      return;
    }
    if (frame.type !== 'item') {
      return;
    }
    const entry: RemoteInteractionEntry | null = findInteraction(this.remoteInteractions, aux.eventId);
    if (entry === null || entry.clientId !== this.eventsClientId || entry.agentId !== this.historySessionId) {
      this.removeInteractionAux(frame.streamId, true);
      return;
    }
    if (entry.timerKind !== aux.kind) {
      this.removeInteractionAux(frame.streamId, true);
      return;
    }
    if (aux.kind === 'wait') {
      const remaining: number | null = parseRemainingMs(frame.value);
      if (remaining === null) {
        this.markInteractionAuxLost(frame.streamId, true);
        return;
      }
      if (entry.phase !== 'pending') {
        if (entry.phase !== 'sending') {
          this.abandonInteractionAux(aux);
        }
        return;
      }
      if (entry.timerState !== 'opening') {
        return;
      }
      const deadline: number = interactionDeadlineFrom(remaining, Date.now());
      this.remoteInteractions = setInteractionTimer(this.remoteInteractions, entry.eventId, 'wait', 'active', deadline);
      this.ensureInteractionTick();
      this.onInteractionTick();
      return;
    }
    const timeoutFrame = parseTimeoutFrame(frame.value);
    if (timeoutFrame === null) {
      this.markInteractionAuxLost(frame.streamId, true);
      return;
    }
    if (entry.phase !== 'pending') {
      if (entry.phase !== 'sending') {
        this.abandonInteractionAux(aux);
      }
      return;
    }
    if (timeoutFrame.kind === 'held') {
      this.remoteInteractions = setInteractionTimer(this.remoteInteractions, entry.eventId, 'timeout', 'held', 0);
      this.removeInteractionAux(frame.streamId, false);
      this.ensureInteractionTick();
      return;
    }
    if (entry.timerState !== 'opening') {
      return;
    }
    const deadline: number = interactionDeadlineFrom(timeoutFrame.remainingMs, Date.now());
    this.remoteInteractions = setInteractionTimer(this.remoteInteractions, entry.eventId, 'timeout', 'active', deadline);
    this.ensureInteractionTick();
    this.onInteractionTick();
  }

  private stopInteractionTick(): void {
    if (this.interactionTickTimer !== -1) {
      clearInterval(this.interactionTickTimer);
      this.interactionTickTimer = -1;
    }
  }

  private hasActiveInteractionDeadline(): boolean {
    for (let index = 0; index < this.remoteInteractions.length; index++) {
      const entry: RemoteInteractionEntry = this.remoteInteractions[index];
      if (entry.phase === 'pending' && entry.timerState === 'active' && entry.deadlineAt > 0
        && entry.agentId === this.historySessionId && entry.clientId === this.eventsClientId) {
        return true;
      }
    }
    return false;
  }

  private ensureInteractionTick(): void {
    if (this.disposed || this.screen !== 'history' || this.remoteEventState !== 'ready') {
      this.stopInteractionTick();
      return;
    }
    if (!this.hasActiveInteractionDeadline()) {
      this.stopInteractionTick();
      return;
    }
    if (this.interactionTickTimer === -1) {
      this.interactionTickTimer = setInterval(() => {
        this.onInteractionTick();
      }, 1000);
    }
  }

  private onInteractionTick(): void {
    if (this.disposed || this.screen !== 'history' || this.remoteEventState !== 'ready') {
      this.stopInteractionTick();
      return;
    }
    const now: number = Date.now();
    const dueWait: string[] = [];
    for (let index = 0; index < this.remoteInteractions.length; index++) {
      const entry: RemoteInteractionEntry = this.remoteInteractions[index];
      if (entry.phase !== 'pending' || entry.timerState !== 'active' || entry.deadlineAt <= 0) {
        continue;
      }
      if (entry.agentId !== this.historySessionId || entry.clientId !== this.eventsClientId) {
        continue;
      }
      if (now < entry.deadlineAt) {
        continue;
      }
      if (entry.timerKind === 'timeout') {
        // Host-only blocking deadline: never send `$events/result` for this.
        this.remoteInteractions = setInteractionTimer(this.remoteInteractions, entry.eventId, 'timeout', 'expired', 0);
      } else if (entry.timerKind === 'wait') {
        this.remoteInteractions = setInteractionTimer(this.remoteInteractions, entry.eventId, 'wait', 'expired', 0);
        dueWait.push(entry.eventId);
      }
    }
    for (let index = 0; index < dueWait.length; index++) {
      this.fireInteractionTimeout(dueWait[index]);
    }
    this.ensureInteractionTick();
  }

  /**
   * First edit on a timed wait question (option/free text/skip) freezes only
   * the local deadline and stops our tick. It must NOT release or cancel the
   * attachWait auxiliary stream: that claim is what keeps the Host timer paused
   * until submit/leave/switch/cancel/disconnect follows the existing paths.
   */
  private onInteractionEngage(eventId: string): void {
    if (this.disposed || this.screen !== 'history' || this.remoteEventState !== 'ready') {
      return;
    }
    const entry: RemoteInteractionEntry | null = findInteraction(this.remoteInteractions, eventId);
    if (entry === null || entry.kind !== 'questions' || entry.phase !== 'pending') {
      return;
    }
    // watchTimeout is a Host-owned blocking deadline: editing must never freeze it.
    if (entry.timerKind !== 'wait') {
      return;
    }
    if (entry.agentId !== this.historySessionId || entry.clientId !== this.eventsClientId) {
      return;
    }
    const now: number = Date.now();
    const next: RemoteInteractionEntry[] =
      engageInteractionDeadline(this.remoteInteractions, eventId, now);
    if (next !== this.remoteInteractions) {
      this.remoteInteractions = next;
      this.ensureInteractionTick();
      return;
    }
    if (entry.timerState === 'active' && entry.deadlineAt > 0 && entry.deadlineAt <= now) {
      // The edit raced the deadline: do not turn it into a late engagement.
      this.onInteractionTick();
    }
  }

  /**
   * Deadline for an `attachWait` claim: send the ONE rejected ASK_TIMED_OUT
   * outcome through the existing `$events/result` path. The phase moves to
   * sending synchronously (duplicate ticks/guards see phase != pending), and
   * the wait claim is only released once that result settles.
   */
  private fireInteractionTimeout(eventId: string): void {
    const entry: RemoteInteractionEntry | null = findInteraction(this.remoteInteractions, eventId);
    if (entry === null || entry.kind !== 'questions' || entry.questions === null) {
      return;
    }
    if (entry.phase !== 'pending' || entry.timerKind !== 'wait' || entry.timerState !== 'expired') {
      return;
    }
    if (entry.clientId !== this.eventsClientId || entry.agentId !== this.historySessionId) {
      return;
    }
    this.submitInteractionOutcome(eventId, buildQuestionTimeoutOutcome(), true);
  }

  /**
   * After a result attempt settles, release the wait claim / timeout observer
   * and clear its deadline. A locally expired wait keeps its `expired` marker
   * for display/disable; normal submits clear the timer to `none`.
   */
  private finishInteractionSend(eventId: string, keepExpired: boolean): void {
    this.releaseInteractionAuxForEvent(eventId);
    const current: RemoteInteractionEntry | null = findInteraction(this.remoteInteractions, eventId);
    if (current !== null) {
      let kind: string = 'none';
      let state: string = 'none';
      if (keepExpired && current.timerKind === 'wait' && current.timerState === 'expired') {
        kind = 'wait';
        state = 'expired';
      }
      this.remoteInteractions = setInteractionTimer(this.remoteInteractions, eventId, kind, state, 0);
    }
    this.ensureInteractionTick();
    this.scheduleUserQuestionsProjectionRefresh();
  }

  private onInteractionHoldTimeout(eventId: string): void {
    const entry: RemoteInteractionEntry | null = findInteraction(this.remoteInteractions, eventId);
    if (entry === null || entry.kind !== 'questions' || entry.questions === null
      || entry.questions.timeout === null) {
      return;
    }
    if (entry.phase !== 'pending' || entry.timerKind !== 'timeout' || entry.timerState !== 'active') {
      return;
    }
    if (entry.clientId !== this.eventsClientId || entry.agentId !== this.historySessionId) {
      return;
    }
    if (this.interactionHoldPending.indexOf(eventId) >= 0) {
      return;
    }
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null) {
      return;
    }
    const sessionId: string = this.historySessionId;
    const agentId: string = entry.agentId;
    this.interactionHoldPending.push(eventId);
    const args: UserQuestionsTimeoutArgs = { agentId: agentId, id: entry.questions.timeout.id };
    sdk.call(USER_QUESTIONS_HOLD_TIMEOUT_ENDPOINT, args, 15000).then((outcome: RpcCallOutcome) => {
      this.removeHoldPending(eventId);
      if (this.disposed || this.screen !== 'history' || this.historySessionId !== sessionId) {
        return;
      }
      if (outcome.phase === 'unauthorized' || outcome.phase === 'forbidden') {
        this.handleAuthOutcome(outcome);
        return;
      }
      const current: RemoteInteractionEntry | null = findInteraction(this.remoteInteractions, eventId);
      if (current === null || current.clientId !== this.eventsClientId || current.agentId !== agentId) {
        return;
      }
      if (outcome.ok && outcome.value === true) {
        this.remoteInteractions = setInteractionTimer(this.remoteInteractions, eventId, 'timeout', 'held', 0);
        this.releaseInteractionAuxForEvent(eventId);
        this.ensureInteractionTick();
      }
    }).catch(() => {
      this.removeHoldPending(eventId);
    });
  }

  private removeHoldPending(eventId: string): void {
    const kept: string[] = [];
    for (let index = 0; index < this.interactionHoldPending.length; index++) {
      if (this.interactionHoldPending[index] !== eventId) {
        kept.push(this.interactionHoldPending[index]);
      }
    }
    this.interactionHoldPending = kept;
  }

  private clearUserQuestionsProjectionTimer(): void {
    if (this.userQuestionsProjectionTimer !== -1) {
      clearTimeout(this.userQuestionsProjectionTimer);
      this.userQuestionsProjectionTimer = -1;
    }
  }

  private clearContinuedQuestionsState(): void {
    this.userQuestionsProjectionToken += 1;
    this.clearUserQuestionsProjectionTimer();
    if (this.continuedQuestions.length > 0) {
      const callIds: string[] = [];
      for (let index = 0; index < this.continuedQuestions.length; index++) {
        callIds.push(this.continuedQuestions[index].callId);
      }
      this.remoteInteractions = dropClosedWaitInteractions(this.remoteInteractions, callIds);
    }
    this.continuedQuestions = [];
    this.continuedNotice = '';
  }

  private scheduleUserQuestionsProjectionRefresh(): void {
    if (this.disposed || this.screen !== 'history' || this.historySessionId.length === 0) {
      return;
    }
    if (this.userQuestionsProjectionTimer !== -1) {
      return;
    }
    this.userQuestionsProjectionTimer = setTimeout(() => {
      this.userQuestionsProjectionTimer = -1;
      this.refreshUserQuestionsProjection();
    }, USER_QUESTIONS_PROJECTION_DELAY_MS);
  }

  /**
   * Re-read the authoritative projection. `migration-required`, error/null and
   * malformed responses keep the existing continued cards; only a valid
   * `sequenced` baseline (including a valid empty view) reconciles them.
   */
  private refreshUserQuestionsProjection(): void {
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null || this.disposed || this.screen !== 'history' || this.historySessionId.length === 0) {
      return;
    }
    const sessionId: string = this.historySessionId;
    this.userQuestionsProjectionToken += 1;
    const token: number = this.userQuestionsProjectionToken;
    const args: SessionProjectionsArgs = { request: { sessionId: sessionId } };
    sdk.call(SESSION_PROJECTIONS_ENDPOINT, args, 15000).then((outcome: RpcCallOutcome) => {
      if (this.disposed || token !== this.userQuestionsProjectionToken
        || this.screen !== 'history' || this.historySessionId !== sessionId) {
        return;
      }
      if (outcome.phase === 'unauthorized' || outcome.phase === 'forbidden') {
        this.handleAuthOutcome(outcome);
        return;
      }
      if (!outcome.ok) {
        return;
      }
      const read = readUserQuestionsProjectionValue(outcome.value);
      if (read.kind === 'sequenced' && read.view !== null) {
        const previousContinued: ContinuedQuestionEntry[] = this.continuedQuestions;
        const nextContinued: ContinuedQuestionEntry[] =
          reconcileContinuedQuestions(previousContinued, read.view, sessionId);
        const vanished: string[] = [];
        for (let index = 0; index < previousContinued.length; index++) {
          if (findContinuedQuestion(nextContinued, previousContinued[index].callId) === null) {
            vanished.push(previousContinued[index].callId);
          }
        }
        this.continuedQuestions = nextContinued;
        if (vanished.length > 0) {
          // A settled/removed continued row also retires its old closed live
          // card; otherwise that ack would reappear behind the removed card.
          this.remoteInteractions = dropClosedWaitInteractions(this.remoteInteractions, vanished);
        }
        this.continuedNotice = '';
        return;
      }
      if (read.kind === 'migration-required') {
        this.continuedNotice = 'Host 处于 migration-required：continued 投影仅供参考，不会据此清除已有卡片。';
      }
    }).catch(() => {
      // Keep existing continued cards; the next authoritative read reconciles.
    });
  }

  /**
   * Continued questions are answerable ONLY through userQuestions/answer;
   * this path never calls `$events/result`. true queues a late reply (keep the
   * card disabled until the projection settles/removes it), false marks the
   * question unavailable and re-reads the projection. Errors never auto-retry.
   */
  private onContinuedAnswer(callId: string, answer: RemoteQuestionAnswerValue): void {
    const entry: ContinuedQuestionEntry | null = findContinuedQuestion(this.continuedQuestions, callId);
    if (entry === null || entry.phase !== 'ready' || entry.agentId !== this.historySessionId) {
      return;
    }
    if (!isQuestionAnswerValid(entry.questions, answer)) {
      return;
    }
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null) {
      return;
    }
    const sessionId: string = this.historySessionId;
    this.continuedQuestions = updateContinuedQuestion(this.continuedQuestions, callId, 'sending', '', false);
    const args: UserQuestionsAnswerArgs = {
      agentId: entry.agentId,
      callId: callId,
      answer: answer,
    };
    sdk.call(USER_QUESTIONS_ANSWER_ENDPOINT, args, 15000).then((outcome: RpcCallOutcome) => {
      if (this.disposed || this.screen !== 'history' || this.historySessionId !== sessionId) {
        return;
      }
      const current: ContinuedQuestionEntry | null = findContinuedQuestion(this.continuedQuestions, callId);
      if (current === null) {
        return;
      }
      if (outcome.phase === 'unauthorized' || outcome.phase === 'forbidden') {
        this.handleAuthOutcome(outcome);
        return;
      }
      if (outcome.ok && outcome.value === true) {
        this.continuedQuestions = updateContinuedQuestion(
          this.continuedQuestions, callId, 'queued', '已交给 Agent，等待确认/生效；不会重复提交。', false);
        this.continuedNotice = '';
        this.scheduleUserQuestionsProjectionRefresh();
        return;
      }
      if (outcome.ok && outcome.value === false) {
        this.continuedNotice = '当前不能回答（Host 返回 false）；正在重新读取投影…';
        this.continuedQuestions = updateContinuedQuestion(
          this.continuedQuestions, callId, 'unavailable', '当前不能回答：Host 返回 false。', false);
        this.scheduleUserQuestionsProjectionRefresh();
        return;
      }
      if (outcome.ok) {
        this.continuedNotice = 'Host 的 answer 响应不符合协议（应为 boolean）；不会自动重试。';
        this.continuedQuestions = updateContinuedQuestion(
          this.continuedQuestions, callId, 'error', 'Host 的 answer 响应不符合协议；不会自动重试。', false);
        this.scheduleUserQuestionsProjectionRefresh();
        return;
      }
      if (outcome.businessError !== null) {
        const message: string = outcome.businessError.message.length > 0
          ? outcome.businessError.message : outcome.businessError.code;
        this.continuedNotice = '回答未提交：' + message + '（不会自动重试）';
        this.continuedQuestions = updateContinuedQuestion(
          this.continuedQuestions, callId, 'error', '回答未提交：' + message + '。不会自动重试。', true);
      } else {
        this.continuedNotice = '回答结果未知（' + outcome.phase + '）；不会自动重试，正在重读投影…';
        this.continuedQuestions = updateContinuedQuestion(
          this.continuedQuestions, callId, 'error', '回答结果未知；不会自动重试。', false);
      }
      this.scheduleUserQuestionsProjectionRefresh();
    }).catch(() => {
      if (this.disposed || this.screen !== 'history' || this.historySessionId !== sessionId) {
        return;
      }
      const current: ContinuedQuestionEntry | null = findContinuedQuestion(this.continuedQuestions, callId);
      if (current === null) {
        return;
      }
      this.continuedNotice = '回答调用异常；不会自动重试，正在重读投影…';
      this.continuedQuestions = updateContinuedQuestion(
        this.continuedQuestions, callId, 'error', '回答调用异常；不会自动重试。', false);
      this.scheduleUserQuestionsProjectionRefresh();
    });
  }

  /**
   * Send exactly one `$events/result` for an explicit tap. The reducer's
   * pending -> sending guard returns the same array reference for a duplicate
   * tap, stale clientId or a cancelled/submitted card, so nothing is sent.
   * `ok:true` becomes "submitted (waiting Host confirmation)", never "done".
   */
  private submitInteractionOutcome(
    eventId: string,
    outcome: RemoteEventOutcome,
    allowExpired: boolean = false,
  ): void {
    if (this.disposed) {
      return;
    }
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null) {
      return;
    }
    const entry: RemoteInteractionEntry | null = findInteraction(this.remoteInteractions, eventId);
    if (entry === null) {
      return;
    }
    if (entry.timerState === 'expired' && !allowExpired) {
      // A wait whose local claim deadline passed must never be answered late
      // through the ordinary answer path; only the timer itself may send the
      // one ASK_TIMED_OUT rejection (`allowExpired=true`).
      return;
    }
    const clientId: string = this.eventsClientId;
    if (clientId.length === 0 || entry.clientId !== clientId || !canSubmitInteraction(entry)) {
      return;
    }
    if (!allowExpired && entry.timerState === 'active' && entry.deadlineAt > 0
      && entry.deadlineAt <= Date.now()) {
      // A tap that races the 1s tick after the absolute deadline must not turn
      // into a late answer. Run the deadline logic now: wait sends its one
      // ASK_TIMED_OUT, timeout only marks local expiry and waits for Host cancel.
      this.onInteractionTick();
      return;
    }
    const token: number = this.eventsToken;
    const agentId: string = entry.agentId;
    const timeoutExpired: boolean = entry.timerKind === 'wait' && entry.timerState === 'expired';
    const sending: RemoteInteractionEntry[] =
      markInteractionSending(this.remoteInteractions, eventId, clientId);
    if (sending === this.remoteInteractions) {
      return;
    }
    this.remoteInteractions = sending;
    // args are the result object itself: {clientId, eventId, outcome} (no
    // request wrapper, no extra fields).
    const args = buildRemoteEventResultArgs(clientId, eventId, outcome);
    sdk.call(REMOTE_EVENT_RESULT_ENDPOINT, args, 15000).then((result: RpcCallOutcome) => {
      if (this.disposed || token !== this.eventsToken || this.eventsClientId !== clientId) {
        return;
      }
      const current: RemoteInteractionEntry | null = findInteraction(this.remoteInteractions, eventId);
      if (current === null || current.clientId !== clientId || current.agentId !== agentId) {
        return;
      }
      if (result.phase === 'unauthorized' || result.phase === 'forbidden') {
        this.handleAuthOutcome(result);
        return;
      }
      const facts: RemoteEventResultFacts = {
        ok: result.ok,
        hasBusinessError: result.businessError !== null,
        code: result.businessError === null ? '' : result.businessError.code,
        message: result.businessError === null ? result.message : result.businessError.message,
        phase: result.phase,
        status: result.status,
      };
      const disposition = classifyRemoteEventResult(facts);
      if (disposition.state === 'submitted') {
        this.remoteInteractions =
          markInteractionSubmitted(this.remoteInteractions, eventId, clientId);
        this.finishInteractionSend(eventId, timeoutExpired);
        return;
      }
      this.remoteInteractions = markInteractionError(
        this.remoteInteractions, eventId, clientId,
        disposition.text, disposition.code, disposition.retryable);
      this.finishInteractionSend(eventId, timeoutExpired);
      if (!disposition.retryable
        && (disposition.code === 'gateway/peer-disposed' || disposition.code === 'gateway/internal')) {
        // The Host says this event-stream identity is gone; stop relying on
        // the old clientId and offer an explicit event-channel reconnect.
        this.failRemoteEvents(token, disposition.text + ' 未处理项仍在 Host 等待；请手动重连交互通道。');
      }
    }).catch(() => {
      if (this.disposed || token !== this.eventsToken || this.eventsClientId !== clientId) {
        return;
      }
      const current: RemoteInteractionEntry | null = findInteraction(this.remoteInteractions, eventId);
      if (current === null || current.clientId !== clientId || current.agentId !== agentId) {
        return;
      }
      this.remoteInteractions = markInteractionError(
        this.remoteInteractions, eventId, clientId,
        '结果未知：请等待 Host 取消帧或重连交互通道；不会自动重发。', '', false);
      this.finishInteractionSend(eventId, timeoutExpired);
    });
  }

  /** Explicit "allow once" only: requires a confirmed correlated tool/call target. */
  private onInteractionApprove(eventId: string): void {
    const entry: RemoteInteractionEntry | null = findInteraction(this.remoteInteractions, eventId);
    if (entry === null || entry.kind !== 'approval' || entry.approval === null) {
      return;
    }
    if (entry.approval.callId.length === 0) {
      return;
    }
    const target = approvalTargetFromRecords(this.historyRecords, entry.approval.callId);
    if (!isApprovalTargetConfirmed(target, entry.approval)) {
      return;
    }
    const outcome: RemoteEventOutcome | null = buildApprovalOutcome(APPROVAL_ALLOWED_ONCE);
    if (outcome === null) {
      return;
    }
    this.submitInteractionOutcome(eventId, outcome);
  }

  /** Explicit "reject": allowed even when the actual target could not be correlated. */
  private onInteractionReject(eventId: string): void {
    const entry: RemoteInteractionEntry | null = findInteraction(this.remoteInteractions, eventId);
    if (entry === null || entry.kind !== 'approval' || entry.approval === null) {
      return;
    }
    const outcome: RemoteEventOutcome | null = buildApprovalOutcome(APPROVAL_REJECTED);
    if (outcome === null) {
      return;
    }
    this.submitInteractionOutcome(eventId, outcome);
  }

  /** Explicit question submit; the answer was encoded by the pure helper. */
  private onInteractionAnswer(eventId: string, answer: RemoteQuestionAnswerValue): void {
    const entry: RemoteInteractionEntry | null = findInteraction(this.remoteInteractions, eventId);
    if (entry === null || entry.kind !== 'questions' || entry.questions === null) {
      return;
    }
    if (!isQuestionAnswerValid(entry.questions.questions, answer)) {
      return;
    }
    const outcome: RemoteEventOutcome = { kind: 'result', value: answer };
    this.submitInteractionOutcome(eventId, outcome);
  }

  // ---------------------------------------------------------------------------
  // P2 pull-forward: native conversation live stream (read-only, no prompts)
  // ---------------------------------------------------------------------------

  private stopConversationFollow(): void {
    this.convToken += 1;
    if (this.convFlushTimer !== -1) {
      clearTimeout(this.convFlushTimer);
      this.convFlushTimer = -1;
    }
    const mux: NativeMuxClient | null = this.convMux;
    this.convMux = null;
    this.convFollowId = '';
    this.convFollowSessionId = '';
    this.convFollow = createFollowState();
    this.convStreamingPlain = false;
    this.convLiveState = 'off';
    this.convStreaming = false;
    this.convStreamingText = '';
    this.convStreamingReasoning = '';
    this.composerTurnRunning = false;
    this.convMergedFirstSeq = -1;
    this.convMergedLastSeq = -1;
    this.convMergedCount = -1;
    if (mux !== null) {
      mux.dispose('p2-conversation-leave').catch(() => {});
    }
  }

  private startConversationFollow(sessionId: string): void {
    this.stopConversationFollow();
    if (this.disposed || sessionId.length === 0) {
      return;
    }
    const token: number = this.convToken;
    this.convFollowSessionId = sessionId;
    this.convFollow = createFollowState();
    this.convLiveState = 'connecting';
    const mux: NativeMuxClient = new NativeMuxClient(this.origin);
    this.convMux = mux;
    const callbacks: MuxCallbacks = {
      onOpen: () => {
        if (this.disposed || token !== this.convToken) {
          return;
        }
        this.convFollowId = 'conv-follow-' + Date.now().toString(36);
        const address: ConvFollowAddress = { kind: 'session', sessionId: sessionId };
        const request: ConvFollowRequest = { address: address, activate: true, assistantStream: true };
        const args: ConvFollowArgs = { request: request };
        const text: string = buildMuxOpen(this.convFollowId, 'session/follow', args);
        mux.send(text).then((ok: boolean) => {
          if (this.disposed || token !== this.convToken) {
            return;
          }
          if (!ok) {
            this.convLiveState = 'error';
            this.convStreamingPlain = false;
            this.flushConversationNow();
          }
        }).catch(() => {
          if (this.disposed || token !== this.convToken) {
            return;
          }
          this.convLiveState = 'error';
          this.convStreamingPlain = false;
          this.flushConversationNow();
        });
      },
      onHeaders: () => {
        // Headers are transport details; the conversation reader does not show them.
      },
      onText: (text: string) => {
        if (this.disposed || token !== this.convToken) {
          return;
        }
        const outcome = parseMuxServerFrame(text);
        if (!outcome.ok || outcome.frame === null) {
          return;
        }
        const frame: MuxServerFrame = outcome.frame;
        if (this.convFollowId.length > 0 && frame.streamId === this.convFollowId) {
          this.handleConversationFrame(frame, token);
        }
      },
      onBinary: () => {
        // Mux conversation frames are text; binary frames are ignored.
      },
      onClosed: (code: number, reason: string) => {
        if (this.disposed || token !== this.convToken) {
          return;
        }
        this.convFollow = markFollowSocketLost(this.convFollow, Date.now());
        this.convLiveState = 'lost';
        this.convStreamingPlain = false;
        this.flushConversationNow();
      },
      onError: (code: number, data: string, message: string) => {
        if (this.disposed || token !== this.convToken) {
          return;
        }
        this.convFollow = markFollowSocketLost(this.convFollow, Date.now());
        this.convLiveState = 'error';
        this.convStreamingPlain = false;
        this.flushConversationNow();
      },
      onTimeout: (phase: string) => {
        if (this.disposed || token !== this.convToken) {
          return;
        }
        this.convFollow = markFollowSocketLost(this.convFollow, Date.now());
        this.convLiveState = 'lost';
        this.convStreamingPlain = false;
        this.flushConversationNow();
      },
    };
    const options: MuxConnectOptions = { cookie: true, originPort: true };
    mux.connect(callbacks, options).then((requested: boolean) => {
      if (this.disposed || token !== this.convToken) {
        return;
      }
      if (!requested) {
        this.convLiveState = 'error';
        this.flushConversationNow();
      }
    }).catch(() => {
      if (this.disposed || token !== this.convToken) {
        return;
      }
      this.convLiveState = 'error';
      this.flushConversationNow();
    });
  }

  private scheduleConversationFlush(): void {
    if (this.convFlushTimer !== -1) {
      return;
    }
    // Coalesce high-frequency deltas; snapshot/end/error paths flush at once.
    this.convFlushTimer = setTimeout(() => {
      this.convFlushTimer = -1;
      this.flushConversationNow();
    }, LIVE_FLUSH_MS);
  }

  private flushConversationNow(): void {
    if (this.convFlushTimer !== -1) {
      clearTimeout(this.convFlushTimer);
      this.convFlushTimer = -1;
    }
    if (this.disposed) {
      return;
    }
    if (this.convFollowSessionId === this.historySessionId && this.convFollow.records.length > 0) {
      const records: SessionEventRecord[] = this.convFollow.records;
      const first: number = records[0].seq;
      const last: number = records[records.length - 1].seq;
      if (records.length !== this.convMergedCount || first !== this.convMergedFirstSeq || last !== this.convMergedLastSeq) {
        this.convMergedCount = records.length;
        this.convMergedFirstSeq = first;
        this.convMergedLastSeq = last;
        const merged: SessionEventRecord[] = mergeConversationRecords(this.historyRecords, records);
        this.historyRecords = merged;
        this.applyHistoryView(extractHistoryView(merged));
        // A follow snapshot / new durable event may settle a continued question
        // or move a timed call from open to continued. Re-read the projection
        // (debounced) instead of trusting any older snapshot.
        this.scheduleUserQuestionsProjectionRefresh();
        // A follow snapshot carries the full event window (not just the first
        // HTTP page). After merging, the old-page control must reflect what is
        // actually loaded: seq 0..N means there is nothing older to fetch, so
        // do not leave a stale "还有更早" footer / button that would no-op.
        if (this.historyHasMore && this.historyRecords.length > 0) {
          const olderPlan: OlderPageRequest | null =
            planOlderPage(this.historyThroughSeq, this.historyRecords, true, HISTORY_PAGE_SIZE);
          if (olderPlan === null) {
            this.historyHasMore = false;
          }
        }
      }
    }
    this.convStreamingText = this.convFollow.streamedText;
    this.convStreamingReasoning = this.convFollow.streamedReasoning;
    this.convStreaming = this.convStreamingPlain;
    this.convTick += 1;
    this.refreshComposerAfterRecords();
  }

  private handleConversationFrame(frame: MuxServerFrame, token: number): void {
    if (this.disposed || token !== this.convToken) {
      return;
    }
    const now: number = Date.now();
    if (frame.type === 'error' && frame.error !== null) {
      this.convFollow = markFollowError(this.convFollow, frame.error.code, frame.error.message, '', now);
      this.convLiveState = 'error';
      this.convStreamingPlain = false;
      this.flushConversationNow();
      return;
    }
    if (frame.type === 'end') {
      this.convFollow = markFollowEnded(this.convFollow, now);
      this.convLiveState = 'lost';
      this.convStreamingPlain = false;
      this.flushConversationNow();
      return;
    }
    if (frame.type !== 'item') {
      return;
    }
    let valueType: string = '';
    let innerType: string = '';
    if (frame.value !== null) {
      const shape: ConvFollowValueShape = frame.value as ConvFollowValueShape;
      valueType = shape.type === undefined ? '' : shape.type;
      if (shape.frame !== undefined && shape.frame !== null && shape.frame.type !== undefined) {
        innerType = shape.frame.type;
      }
    }
    const applied = applyFollowValue(this.convFollow, frame.value, now);
    if (!applied.ok) {
      return;
    }
    this.convFollow = applied.state;
    if (applied.state.lastValueKind === 'snapshot' || applied.state.lastValueKind === 'event') {
      this.scheduleTimelineRefresh();
    }
    if (applied.state.lastValueKind === 'snapshot') {
      this.convLiveState = 'live';
      this.convStreamingPlain = false;
      this.flushConversationNow();
      return;
    }
    if (applied.state.lastValueKind === 'event') {
      const records: SessionEventRecord[] = applied.state.records;
      const last: SessionEventRecord | null = records.length > 0 ? records[records.length - 1] : null;
      if (last !== null && (last.type === 'assistant/message' || last.type === 'turn/end')) {
        this.convStreamingPlain = false;
        // The final message/event now owns the text; drop the transient tail
        // so a later turn can start from an empty buffer.
        this.convFollow.streamedText = '';
        this.convFollow.streamedReasoning = '';
      }
      this.scheduleConversationFlush();
      return;
    }
    if (applied.state.lastValueKind === 'assistant-stream') {
      if (valueType === 'assistant-stream') {
        if (innerType === 'start') {
          this.convStreamingPlain = true;
        } else if (innerType === 'chunk') {
          this.convStreamingPlain = true;
        } else if (innerType === 'end') {
          this.convStreamingPlain = false;
        }
      }
      this.scheduleConversationFlush();
      return;
    }
    this.scheduleConversationFlush();
  }

  // P2-04c: model + reasoning selection is session-level. The catalog and the
  // current projection are read-only; only session/selectModel is a write and
  // it is sent once per tap (never auto-retried). A failed/uncertain outcome
  // re-reads session/projections so the UI shows what the Host actually holds.
  private applyModelState(): void {
    const active = effectiveModelChoice(this.modelView, this.modelCatalog);
    if (this.modelReadState === 'ok') {
      this.modelChoiceLabel = modelChoiceLabel(active, this.modelCatalog);
    } else {
      this.modelChoiceLabel = '选择模型';
    }
    this.modelActiveKey = activeModelOptionKey(this.modelCatalog, this.modelView);
    this.modelRecorded = this.modelView.next !== null || this.modelView.lastUsed !== null;
  }

  private modelChipText(): string {
    if (this.modelReadState === 'loading') {
      return '正在读取模型…';
    }
    if (this.modelReadState === 'failed') {
      return '模型状态读取失败 · 点此重读';
    }
    if (!this.modelCatalogLoaded && this.modelCatalogError.length > 0 && this.modelChoiceLabel === '选择模型') {
      return '模型目录不可用 · 点此重试';
    }
    return this.modelChoiceLabel;
  }

  private ensureModelCatalog(force: boolean = false): void {
    if (this.modelCatalogLoading) {
      return;
    }
    if (this.modelCatalogLoaded && !force) {
      this.applyModelState();
      return;
    }
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null) {
      this.modelCatalogError = '尚未连接 Host';
      return;
    }
    this.modelCatalogLoading = true;
    this.modelCatalogError = '';
    this.modelCatalogToken += 1;
    const token: number = this.modelCatalogToken;
    const catalogArgs: Object = new Object();
    sdk.call('models/catalog', catalogArgs, 10000).then((outcome: RpcCallOutcome) => {
      if (this.disposed || token !== this.modelCatalogToken) {
        return;
      }
      this.modelCatalogLoading = false;
      if (!outcome.ok) {
        this.modelCatalogError = outcome.businessError !== null
          ? 'Host 拒绝（' + outcome.businessError.code + '）'
          : (outcome.message.length > 0 ? outcome.message : '读取失败');
        return;
      }
      const catalog: ModelCatalog | null = parseModelCatalog(outcome.value);
      if (catalog === null) {
        this.modelCatalogError = '模型目录响应不符合协议';
        return;
      }
      this.modelCatalog = catalog;
      this.modelCatalogLoaded = true;
      this.modelCatalogError = '';
      this.applyModelState();
    }).catch((error: Object) => {
      if (this.disposed || token !== this.modelCatalogToken) {
        return;
      }
      this.modelCatalogLoading = false;
      this.modelCatalogError = '模型目录调用异常（未自动重试）';
    });
  }

  private refreshModelSelection(sessionId: string): void {
    this.modelSelectionToken += 1;
    const token: number = this.modelSelectionToken;
    if (sessionId.length === 0) {
      return;
    }
    this.modelReadState = 'loading';
    this.modelView = emptyModelSelection();
    this.applyModelState();
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null) {
      this.modelReadState = 'failed';
      this.applyModelState();
      return;
    }
    const args: SessionProjectionsArgs = { request: { sessionId: sessionId } };
    sdk.call('session/projections', args, 15000).then((outcome: RpcCallOutcome) => {
      if (this.disposed || token !== this.modelSelectionToken || this.historySessionId !== sessionId) {
        return;
      }
      if (!outcome.ok) {
        this.attachmentLimits = imageLimitsReadFailed(this.attachmentLimits, sessionId);
        this.modelReadState = 'failed';
        this.applyModelState();
        return;
      }
      // The same session/projections baseline carries Host imageLimits; reuse
      // it instead of issuing a second (potentially large) projections read.
      this.attachmentLimits = imageLimitsReadApplied(
        this.attachmentLimits, sessionId, parseImageLimitsProjection(outcome.value));
      this.modelView = parseModelSelectionProjection(outcome.value);
      this.modelReadState = 'ok';
      this.applyModelState();
    }).catch((error: Object) => {
      if (this.disposed || token !== this.modelSelectionToken || this.historySessionId !== sessionId) {
        return;
      }
      this.attachmentLimits = imageLimitsReadFailed(this.attachmentLimits, sessionId);
      this.modelReadState = 'failed';
      this.applyModelState();
    });
  }

  private openModelPicker(): void {
    if (this.screen !== 'history' || this.historySessionId.length === 0) {
      return;
    }
    this.modelPickerOpen = true;
    this.modelSelectError = '';
    this.modelNote = '';
    this.ensureModelCatalog(false);
    this.refreshModelSelection(this.historySessionId);
  }

  private closeModelPicker(): void {
    this.modelPickerOpen = false;
    this.modelSelectError = '';
  }

  private retryModelPickerReads(): void {
    if (this.modelCatalogError.length > 0 || !this.modelCatalogLoaded) {
      this.ensureModelCatalog(true);
    }
    if (this.historySessionId.length > 0) {
      this.refreshModelSelection(this.historySessionId);
    }
  }

  private selectModelOption(option: ModelSelectOption): void {
    if (this.readLinkWriteFrozen()) {
      this.modelSelectError = '实时通道正在重连，暂时不能切换模型；恢复后可重试。';
      return;
    }
    if (this.modelSelectingKey.length > 0) {
      return;
    }
    const sessionId: string = this.historySessionId;
    const args: ModelSelectArgs | null = buildSelectModelArgs(sessionId, option);
    if (args === null) {
      this.modelSelectError = '无效的模型选择参数；未发送请求。';
      return;
    }
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null) {
      this.modelSelectError = '尚未连接 Host，无法切换模型。';
      return;
    }
    this.modelSelectingKey = option.key;
    // Invalidate any in-flight projection read: the accepted selection below
    // is newer than that read and must not be overwritten by its late reply.
    this.modelSelectionToken += 1;
    this.modelSelectError = '';
    this.modelNote = '';
    sdk.call('session/selectModel', args, 15000).then((outcome: RpcCallOutcome) => {
      this.modelSelectingKey = '';
      if (this.disposed || sessionId !== this.historySessionId) {
        return;
      }
      if (outcome.ok) {
        const selected = parseSelectModelValue(outcome.value);
        if (selected !== null) {
          this.modelView = { lastUsed: this.modelView.lastUsed, next: selected };
          this.modelReadState = 'ok';
          this.applyModelState();
          this.modelNote = '已切换：' + modelChoiceLabel(selected, this.modelCatalog) + '（Host 已确认；会话级）';
          this.modelSelectError = '';
          this.modelPickerOpen = false;
          return;
        }
        this.modelSelectError = 'Host 回执缺少有效 selected，切换未确认；已重读会话模型状态（不自动重试）。';
        this.refreshModelSelection(sessionId);
        return;
      }
      if (outcome.businessError !== null) {
        this.modelSelectError = '切换被 Host 拒绝（' + outcome.businessError.code + '）；当前选择未改变，不自动重试。';
        this.refreshModelSelection(sessionId);
        return;
      }
      this.modelSelectError = '切换结果未知（' + outcome.message + '）；未自动重试。请用「重读模型状态」确认 Host 是否已应用。';
      this.refreshModelSelection(sessionId);
    }).catch((error: Object) => {
      this.modelSelectingKey = '';
      if (this.disposed || sessionId !== this.historySessionId) {
        return;
      }
      this.modelSelectError = '切换调用异常，结果未知；未自动重试。请用「重读模型状态」确认 Host 是否已应用。';
      this.refreshModelSelection(sessionId);
    });
  }

  // P2-04d: Agent Preset is session-level and Host-locked once the first turn
  // starts. Roster + projection reads are read-only; agentPresets/select is
  // the only write, sent once per explicit tap (never auto-retried). A preset
  // is applied only when the Host returns that exact committed id.
  private applyPresetState(): void {
    const active: string = effectivePresetId(this.presetView, this.presetRoster);
    if (this.presetReadState === 'ok') {
      this.presetLabel = presetLabel(active, this.presetRoster);
      this.presetCurrent = active;
    } else {
      this.presetLabel = '选择 Preset';
      this.presetCurrent = '';
    }
    this.presetSelectable = this.presetView.selectable;
    this.presetSelectableKnown = this.presetView.known;
  }

  private presetChipText(): string {
    if (this.presetReadState === 'loading') {
      return '正在读取 Preset…';
    }
    if (this.presetReadState === 'failed') {
      return 'Preset 状态读取失败 · 点此重读';
    }
    if (!this.presetLoaded && this.presetError.length > 0 && this.presetLabel === '选择 Preset') {
      return 'Preset 目录不可用 · 点此重试';
    }
    if (this.presetReadState === 'ok') {
      if (!this.presetSelectableKnown) {
        return this.presetLabel + ' · 仅查看';
      }
      if (!this.presetSelectable) {
        return this.presetLabel + ' · 已锁定';
      }
    }
    return this.presetLabel;
  }

  private ensurePresetRoster(force: boolean = false): void {
    if (this.presetLoading) {
      return;
    }
    if (this.presetLoaded && !force) {
      this.applyPresetState();
      return;
    }
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null) {
      this.presetError = '尚未连接 Host';
      return;
    }
    this.presetLoading = true;
    this.presetError = '';
    this.presetRosterToken += 1;
    const token: number = this.presetRosterToken;
    const rosterArgs: Object = new Object();
    sdk.call('agentPresets/list', rosterArgs, 10000).then((outcome: RpcCallOutcome) => {
      if (this.disposed || token !== this.presetRosterToken) {
        return;
      }
      this.presetLoading = false;
      if (!outcome.ok) {
        this.presetError = outcome.businessError !== null
          ? 'Host 拒绝（' + outcome.businessError.code + '）'
          : (outcome.message.length > 0 ? outcome.message : '读取失败');
        return;
      }
      const roster: PresetRoster | null = parsePresetRoster(outcome.value);
      if (roster === null) {
        this.presetError = 'Preset 目录响应不符合协议';
        return;
      }
      this.presetRoster = roster;
      this.presetLoaded = true;
      this.presetError = '';
      this.applyPresetState();
    }).catch((error: Object) => {
      if (this.disposed || token !== this.presetRosterToken) {
        return;
      }
      this.presetLoading = false;
      this.presetError = 'Preset 目录调用异常（未自动重试）';
    });
  }

  private refreshPresetState(sessionId: string): void {
    this.presetStateToken += 1;
    const token: number = this.presetStateToken;
    if (sessionId.length === 0) {
      return;
    }
    this.presetReadState = 'loading';
    this.presetView = emptyPresetState();
    this.applyPresetState();
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null) {
      this.presetReadState = 'failed';
      this.applyPresetState();
      return;
    }
    const args: SessionProjectionsArgs = { request: { sessionId: sessionId } };
    sdk.call('session/projections', args, 15000).then((outcome: RpcCallOutcome) => {
      if (this.disposed || token !== this.presetStateToken || this.historySessionId !== sessionId) {
        return;
      }
      if (!outcome.ok) {
        this.attachmentLimits = imageLimitsReadFailed(this.attachmentLimits, sessionId);
        this.presetView = emptyPresetState();
        this.presetReadState = 'failed';
        this.applyPresetState();
        return;
      }
      this.attachmentLimits = imageLimitsReadApplied(
        this.attachmentLimits, sessionId, parseImageLimitsProjection(outcome.value));
      const view: PresetStateView = parsePresetStateProjection(outcome.value);
      this.presetView = view;
      this.presetReadState = view.known ? 'ok' : 'failed';
      this.applyPresetState();
    }).catch((error: Object) => {
      if (this.disposed || token !== this.presetStateToken || this.historySessionId !== sessionId) {
        return;
      }
      this.attachmentLimits = imageLimitsReadFailed(this.attachmentLimits, sessionId);
      this.presetView = emptyPresetState();
      this.presetReadState = 'failed';
      this.applyPresetState();
    });
  }

  private openPresetPicker(): void {
    if (this.historySessionId.length === 0) {
      return;
    }
    this.presetPickerOpen = true;
    this.presetSelectError = '';
    this.presetNote = '';
    // Refresh both reads on every open so the lock state and roster are current.
    this.ensurePresetRoster(true);
    this.refreshPresetState(this.historySessionId);
  }

  private closePresetPicker(): void {
    this.presetPickerOpen = false;
    this.presetSelectError = '';
  }

  private retryPresetPickerReads(): void {
    this.ensurePresetRoster(true);
    if (this.historySessionId.length > 0) {
      this.refreshPresetState(this.historySessionId);
    }
  }

  private presetPickerOptions(): PresetSelectOption[] {
    return presetSelectOptions(this.presetRoster, this.presetView);
  }

  private presetRowDetailFor(option: PresetSelectOption): string {
    const row = findPresetRow(this.presetRoster, option.id);
    return row !== null ? presetRowDetail(row) : option.id;
  }

  private presetOptionRowDisabled(option: PresetSelectOption): boolean {
    if (this.presetSelectingId.length > 0 || this.presetReadState !== 'ok') {
      return true;
    }
    return presetOptionDisabled(this.presetView, option);
  }

  private presetPickerBusy(): boolean {
    return this.presetLoading || this.presetReadState === 'loading'
      || (!this.presetLoaded && this.presetError.length === 0);
  }

  private presetPickerFailed(): boolean {
    if (this.presetLoading || this.presetReadState === 'loading') {
      return false;
    }
    return this.presetError.length > 0 || this.presetReadState === 'failed';
  }

  private presetPickerFailureText(): string {
    let text: string = '';
    if (this.presetReadState === 'failed') {
      text = 'Preset 状态读取失败';
    }
    if (this.presetError.length > 0) {
      text = text.length > 0 ? text + '；' + this.presetError : this.presetError;
    }
    return text.length > 0 ? text : 'Preset 读取失败';
  }

  private selectPresetOption(option: PresetSelectOption): void {
    if (this.readLinkWriteFrozen()) {
      this.presetSelectError = '实时通道正在重连，暂时不能切换 Preset；恢复后可重试。';
      return;
    }
    if (this.presetSelectingId.length > 0) {
      return;
    }
    if (this.presetReadState !== 'ok' || !this.presetSelectableKnown || !this.presetSelectable) {
      return;
    }
    if (option.broken.length > 0 || option.isCurrent) {
      return;
    }
    const sessionId: string = this.historySessionId;
    const args: PresetSelectArgs | null = buildSelectPresetArgs(sessionId, option.id);
    if (args === null) {
      this.presetSelectError = '无效的 Preset 选择参数；未发送请求。';
      return;
    }
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null) {
      this.presetSelectError = '尚未连接 Host，无法切换 Preset。';
      return;
    }
    this.presetSelectingId = option.id;
    this.presetSelectionToken += 1;
    const token: number = this.presetSelectionToken;
    // Invalidate any in-flight preset projection read; the accepted selection
    // below is newer than that read and must not be overwritten by its reply.
    this.presetStateToken += 1;
    this.presetSelectError = '';
    this.presetNote = '';
    sdk.call('agentPresets/select', args, 15000).then((outcome: RpcCallOutcome) => {
      if (this.disposed || token !== this.presetSelectionToken || sessionId !== this.historySessionId) {
        return;
      }
      if (this.presetSelectingId !== option.id) {
        return;
      }
      this.presetSelectingId = '';
      if (!outcome.ok) {
        this.presetSelectError = outcome.businessError !== null
          ? 'Host 拒绝（' + outcome.businessError.code + '）；未自动重试'
          : (outcome.message.length > 0 ? outcome.message + '（未自动重试）' : '切换失败（未自动重试）');
        this.refreshPresetState(sessionId);
        return;
      }
      const committed: string | null = parseSelectPresetValue(outcome.value);
      if (committed === null) {
        this.presetSelectError = 'Preset 选择回执不符合协议；未自动重试';
        this.refreshPresetState(sessionId);
        return;
      }
      if (committed !== option.id) {
        this.presetSelectError = 'Host 返回的 Preset 与请求不一致（' + committed + '）；未自动重试';
        this.refreshPresetState(sessionId);
        return;
      }
      this.presetView = { recorded: committed, selectable: this.presetView.selectable, known: this.presetView.known };
      this.presetReadState = 'ok';
      this.applyPresetState();
      this.presetNote = '已切换：' + presetLabel(committed, this.presetRoster) + '（Host 已确认；会话级）';
      this.presetSelectError = '';
      this.presetPickerOpen = false;
    }).catch((error: Object) => {
      if (this.disposed || token !== this.presetSelectionToken || sessionId !== this.historySessionId) {
        return;
      }
      if (this.presetSelectingId !== option.id) {
        return;
      }
      this.presetSelectingId = '';
      this.presetSelectError = 'Preset 选择调用异常（未自动重试）；正在重读 Preset 状态…';
      this.refreshPresetState(sessionId);
    });
  }

  private openHistory(item: SessionSummary): void {
    this.rightPaneOpen = false;
    this.rightPaneFullscreen = false;
    this.resetTimelineState();
    this.resetTerminalSession();
    this.setTerminalKeyboardResize(false);
    this.changeCardToken += 1;
    this.changeCards = [];
    this.changeCardRequests = [];
    this.resetRightChangeReview();
    this.rightFilesLoaded = false;
    this.rightFiles = [];
    this.rightFilesPath = '';
    this.rightFilesSession = '';
    this.resetRightFilePreview();
    this.rightFilePreviewReturn = 'files';
    // Drafts are per session. P2-04b: the map is updated on every edit and
    // saved to app-local preferences (login-scoped, bounded); opening another
    // session never clears or crosses drafts within or across app restarts.
    this.composerDraft = composerJournalDraftText(this.composerDrafts, item.sessionId);
    this.composerImePreviewActive = false;
    this.composerTurnRunning = false;
    this.composerNotice = '';
    // P2-04 image attachments: the picker result belongs to the session it was
    // opened from. Invalidate any pending picker callback, keep other
    // sessions' drafts/limits, and mark this session's limits for a re-read.
    this.attachmentPickToken += 1;
    this.attachmentPicking = false;
    this.attachmentFilePicking = false;
    this.attachmentNotice = '';
    this.attachmentLimitToken += 1;
    this.attachmentLimits = imageLimitsReadStarted(this.attachmentLimits, item.sessionId);
    this.modelPickerOpen = false;
    this.modelSelectError = '';
    this.modelSelectingKey = '';
    this.modelNote = '';
    this.modelView = emptyModelSelection();
    this.modelReadState = 'loading';
    this.modelChoiceLabel = '选择模型';
    this.modelActiveKey = '';
    this.modelRecorded = false;
    this.presetPickerOpen = false;
    this.presetSelectError = '';
    this.presetSelectingId = '';
    this.presetNote = '';
    this.presetView = emptyPresetState();
    this.presetReadState = 'loading';
    this.presetLabel = '选择 Preset';
    this.presetCurrent = '';
    this.presetSelectable = false;
    this.presetSelectableKnown = false;
    this.presetSelectionToken += 1;
    this.resetComposerQueue();
    // Re-read the catalog on every open: session/selectModel also asks the Host
    // to save the choice as the default, so an unrecorded session's effective
    // default (and the catalog) may have changed since the cached copy.
    this.ensureModelCatalog(true);
    this.refreshModelSelection(item.sessionId);
    // Re-read the preset roster and the per-session preset projection on every
    // open: the session may have started while we were away (locking the
    // preset), and the deployment roster can change between opens.
    this.ensurePresetRoster(true);
    this.refreshPresetState(item.sessionId);
    // Release wait claims / timeout observers before scoping timed questions to
    // another history session (this includes claims made for the old session
    // while it was visible). Only the current history session may hold claims.
    this.releaseAllInteractionAuxAndTimers(true);
    this.clearContinuedQuestionsState();
    this.historyToken += 1;
    this.historySessionId = item.sessionId;
    this.historyTitle = this.displayTitle(item);
    this.historyCwd = item.cwd;
    this.revealSidebarGroupForSession(item.sessionId);
    this.screen = 'history';
    this.loadHistory();
    this.refreshComposerQueue(item.sessionId);
    this.resumeInteractionTimersForHistory();
    this.scheduleUserQuestionsProjectionRefresh();
  }

  private backToList(): void {
    if (this.historySessionId.length > 0) {
      this.flushPersistedDrafts();
    }
    this.releaseAllInteractionAuxAndTimers(true);
    this.clearContinuedQuestionsState();
    this.modelPickerOpen = false;
    this.modelSelectError = '';
    this.modelNote = '';
    this.modelSelectionToken += 1;
    this.modelReadState = 'idle';
    this.presetPickerOpen = false;
    this.presetSelectError = '';
    this.presetSelectingId = '';
    this.presetNote = '';
    this.presetView = emptyPresetState();
    this.presetReadState = 'idle';
    this.presetLabel = '选择 Preset';
    this.presetCurrent = '';
    this.presetSelectable = false;
    this.presetSelectableKnown = false;
    this.presetSelectionToken += 1;
    this.presetStateToken += 1;
    this.resetComposerQueue();
    this.stopConversationFollow();
    this.historyToken += 1;
    this.attachmentPickToken += 1;
    this.attachmentPicking = false;
    this.attachmentFilePicking = false;
    this.attachmentNotice = '';
    this.historyLoading = false;
    this.historyOlderLoading = false;
    this.rightPaneOpen = false;
    this.rightPaneFullscreen = false;
    this.resetTimelineState();
    this.detachTerminalStream();
    this.resetTerminalSession();
    this.setTerminalKeyboardResize(false);
    this.resetChangeCardsForHistoryLoad();
    this.screen = 'list';
    this.loadSessions();
    if (!this.archiveBusy) {
      this.startWorkspaceFollow();
    }
  }

  private topbarBack(): void {
    if (this.screen === 'tasks') {
      if (this.taskDetailId.length > 0) {
        this.taskDetailId = '';
        return;
      }
      this.leaveTasks();
      return;
    }
    if (!this.shellFixed()) {
      this.toggleDrawer();
    }
  }

  private resetHistoryCounts(): void {
    this.historyEventCount = 0;
    this.historyUserCount = 0;
    this.historyAssistantCount = 0;
    this.historyToolCount = 0;
    this.historyErrorCount = 0;
    this.historyHiddenCount = 0;
  }

  private applyHistoryView(view: HistoryView): void {
    this.historyEntries = view.entries;
    this.historyEventCount = view.counts.events;
    this.historyUserCount = view.counts.user;
    this.historyAssistantCount = view.counts.assistant;
    this.historyToolCount = view.counts.toolCalls + view.counts.toolResults;
    this.historyErrorCount = view.counts.errors;
    this.historyHiddenCount = view.counts.hiddenEvents;
    this.historyVersion += 1;
    this.refreshComposerAfterRecords();
    this.syncChangeCards();
  }

  private applyHistoryFailure(outcome: RpcCallOutcome): void {
    const code: string = outcome.businessError === null ? '' : outcome.businessError.code;
    if (code === 'session/not-found') {
      this.historyErrorKind = 'not-found';
      this.historyError = '会话不存在或已被删除（session/not-found）。';
      return;
    }
    if (outcome.phase === 'unauthorized' || outcome.phase === 'forbidden') {
      this.historyError = outcome.message;
      this.handleAuthOutcome(outcome);
      return;
    }
    this.historyErrorKind = code.length > 0 ? code : 'transport';
    this.historyError = outcome.message.length > 0 ? outcome.message : '读取会话历史失败。';
  }

  // ---------------------------------------------------------------------------
  // P2-04a: native text composer — send / stop / drafts / reconciliation
  // ---------------------------------------------------------------------------

  /**
   * P2-04 pending fix: state for the visible session derived from the
   * per-session map. Switching sessions only changes which entry is read; the
   * map itself is never reset by navigation or a read-only refresh.
   */
  private composerPendingForCurrent(): ComposerSessionPending {
    return composerStateFor(this.composerPending, this.historySessionId);
  }

  private composerPhaseNow(): string {
    return this.composerPendingForCurrent().phase;
  }

  private composerStoppingNow(): boolean {
    const stopState: string = this.composerPendingForCurrent().stopState;
    return stopState === 'requesting' || stopState === 'wait-end';
  }

  private composerQueuePostingNow(): boolean {
    const pending: ComposerSessionPending = this.composerPendingForCurrent();
    return pending.phase === 'posting' && pending.queued;
  }

  private composerCanStopNow(): boolean {
    return canBeginStop(this.composerPendingForCurrent(), this.composerTurnRunning);
  }

  /** Highest event seq already observed for the visible session (or -1). */
  private composerLatestObservedSeq(): number {
    let latest: number = -1;
    for (let index: number = 0; index < this.historyRecords.length; index++) {
      if (this.historyRecords[index].seq > latest) {
        latest = this.historyRecords[index].seq;
      }
    }
    return latest;
  }

  private refreshComposerAfterRecords(): void {
    const running: boolean = this.convStreamingPlain || isTurnRunningFromRecords(this.historyRecords);
    this.composerTurnRunning = running;
    if (running !== this.composerLastRunningForQueue) {
      this.composerLastRunningForQueue = running;
      if (this.historySessionId.length > 0 && this.screen === 'history') {
        this.refreshComposerQueue(this.historySessionId);
      }
    }
    const sessionId: string = this.historySessionId;
    if (sessionId.length === 0) {
      return;
    }
    // P2-04 pending fix: reconcile pending sends from positive persisted
    // evidence in this session's history window. Scan every pending entry;
    // entries of other sessions are untouched because these records belong to
    // historySessionId only. A read-only refresh never resets a pending entry.
    const entries: ComposerSessionPending[] = this.composerPending;
    let reconciledAny: boolean = false;
    for (let index: number = 0; index < entries.length; index++) {
      const entry: ComposerSessionPending = entries[index];
      if (entry.sessionId !== sessionId || entry.requestId.length === 0 || entry.phase === 'idle') {
        continue;
      }
      if (!userMessageHasRpcId(this.historyRecords, entry.requestId)) {
        continue;
      }
      const phaseBefore: string = entry.phase;
      const currentDraft: ComposerJournalDraft | null =
        composerJournalDraftFor(this.composerDrafts, sessionId);
      // MF-2/A3: identity is the bound draft VERSION, not text equality. An
      // edit-and-revert produces a new version, so a late/old reconciliation
      // can never clear the newer draft.
      const draftStillMatches: boolean = currentDraft !== null
        && entry.draftVersion.length > 0 && currentDraft.version === entry.draftVersion;
      this.composerPending = reconcileSentRpcId(this.composerPending, sessionId, entry.requestId);
      reconciledAny = true;
      this.removeComposerUnconfirmedCheck(sessionId);
      // Persisted user/message for this exact rpcId proves the attempt was
      // accepted. Retire only the attachment ids snapshotted for that attempt;
      // a newer draft added while waiting has a different id and is untouched.
      const attemptIds: string[] = this.takeAttachmentAttempt(sessionId, entry.requestId);
      if (attemptIds.length > 0) {
        this.attachmentDrafts = settleDraftsAccepted(this.attachmentDrafts, attemptIds);
      }
      // The persisted human user/message with this exact rpcId proves the
      // prompt was accepted, regardless of whether its HTTP receipt already
      // arrived. Clear the preserved text even when reconciliation beats a
      // still-posting/accepted callback; otherwise that late callback becomes
      // a no-op and the same text could be sent again under a new requestId.
      // Only the exact bound draft VERSION is cleared, so a later user edit
      // (including one that happened to restore the old text) is preserved.
      if (draftStillMatches) {
        this.composerDrafts = clearComposerJournalDraftIfVersion(
          this.composerDrafts, sessionId, entry.draftVersion);
        if (this.historySessionId === sessionId) {
          this.composerDraft = '';
          this.composerImePreviewActive = false;
        }
      }
      if (phaseBefore === 'failed' || phaseBefore === 'uncertain' || phaseBefore === 'unconfirmed') {
        this.composerNotice = '已回读确认：消息已受理（未重复发送）。';
      }
    }
    // Stop is confirmed only by a real Host turn/end whose seq is newer than
    // the baseline captured by beginStop. onTurnEnded rejects a stale turn/end
    // (seq <= baseline), so reloading/reconnecting an old snapshot never
    // clears a waiting stop. Accepted send state is deliberately left alone:
    // it waits for the persisted user/message rpcId reconciliation above.
    const pending: ComposerSessionPending = composerStateFor(this.composerPending, sessionId);
    if (pending.stopState !== 'idle') {
      const turnEndSeq: number = latestTurnEndSeq(this.historyRecords);
      if (turnEndSeq >= 0) {
        this.composerPending = onTurnEnded(
          this.composerPending, sessionId, turnEndSeq, latestTurnEndKind(this.historyRecords));
      }
    }
    if (composerStateFor(this.composerPending, sessionId).phase === 'unconfirmed') {
      this.setComposerUnconfirmedCheck(sessionId, Date.now());
    } else {
      this.removeComposerUnconfirmedCheck(sessionId);
    }
    this.rememberComposerState();
    if (reconciledAny) {
      this.flushPersistedDrafts();
    }
  }

  private composerUnconfirmedCheckAt(sessionId: string): number {
    for (let i: number = 0; i < this.composerUnconfirmedChecks.length; i++) {
      if (this.composerUnconfirmedChecks[i].sessionId === sessionId) {
        return this.composerUnconfirmedChecks[i].at;
      }
    }
    return 0;
  }

  private setComposerUnconfirmedCheck(sessionId: string, at: number): void {
    const next: ComposerUnconfirmedCheck[] = [];
    let replaced: boolean = false;
    for (let i: number = 0; i < this.composerUnconfirmedChecks.length; i++) {
      if (this.composerUnconfirmedChecks[i].sessionId === sessionId) {
        next.push({ sessionId: sessionId, at: at });
        replaced = true;
      } else {
        next.push(this.composerUnconfirmedChecks[i]);
      }
    }
    if (!replaced) {
      next.push({ sessionId: sessionId, at: at });
    }
    this.composerUnconfirmedChecks = next;
  }

  private removeComposerUnconfirmedCheck(sessionId: string): void {
    const next: ComposerUnconfirmedCheck[] = [];
    let changed: boolean = false;
    for (let i: number = 0; i < this.composerUnconfirmedChecks.length; i++) {
      if (this.composerUnconfirmedChecks[i].sessionId === sessionId) {
        changed = true;
      } else {
        next.push(this.composerUnconfirmedChecks[i]);
      }
    }
    if (changed) {
      this.composerUnconfirmedChecks = next;
    }
  }

  private clockText(at: number): string {
    const date: Date = new Date(at);
    const pad = (value: number): string => value < 10 ? '0' + value : '' + value;
    return pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds());
  }

  private composerFailureDetail(outcome: RpcCallOutcome): string {
    let detail: string = '';
    if (outcome.businessError !== null) {
      detail = outcome.businessError.code;
    } else if (outcome.message.length > 0) {
      detail = outcome.message;
    } else if (outcome.status > 0) {
      detail = 'HTTP ' + outcome.status;
    } else {
      detail = outcome.phase;
    }
    // Transport messages may already end with sentence punctuation; the
    // caller adds its own full stop, so avoid "状态。。".
    while (detail.length > 0) {
      const last: string = detail.charAt(detail.length - 1);
      if (last === '。' || last === '.') {
        detail = detail.substring(0, detail.length - 1);
      } else {
        break;
      }
    }
    return detail.length > 0 ? detail : '未知错误';
  }

  private onComposerChange(value: string): void {
    // TextArea may echo its mounted text; do not clear restored drafts/errors.
    if (value === this.composerDraft) {
      return;
    }
    this.composerDraft = value;
    // A real edit is a new draft revision: the previous save result (saved or
    // failed) no longer describes this text. With saving on the footer becomes
    // pending until a save for the new revision returns true.
    this.draftSaveState = markDraftSaveEdited(this.draftSaveState);
    this.draftSavedPayload = '';
    if (this.historySessionId.length > 0) {
      // Every real edit gets a fresh opaque draft version. Clearing and
      // retyping the same characters is still a new revision and must never be
      // cleared by an old attempt's reconciliation.
      this.composerDrafts = setComposerJournalDraft(
        this.composerDrafts, this.historySessionId, value, this.newDraftVersion());
      if (value.length === 0 && this.draftSaveState.enabled
        && this.draftSaveState.loadPhase === 'loading'
        && this.draftLoadClearedSessions.indexOf(this.historySessionId) < 0) {
        // MF-2 F3: an empty edit removes the record, so a pending load merge
        // could not otherwise see this deletion and would restore the old
        // loaded text. Remember the tombstone until that load result is merged.
        this.draftLoadClearedSessions =
          this.draftLoadClearedSessions.concat([this.historySessionId]);
      }
      this.schedulePersistedDrafts();
      // Real user edit only (never a programmatic draft restore): only an
      // explicitly failed attempt may become a new idle draft. Posting,
      // accepted, uncertain and unconfirmed attempts are never unlocked by
      // editing text. Stop truth is untouched; only the stop banner
      // (note/error) is cleared, as before.
      this.composerPending = markDraftEdited(this.composerPending, this.historySessionId, value);
      this.composerPending = clearStopFeedback(this.composerPending, this.historySessionId);
      this.rememberComposerState();
    }
    this.composerNotice = '';
  }

  private draftJournalReadyForSend(): boolean {
    if (this.draftLoadUnsafe) {
      return false;
    }
    if (!this.draftSaveState.enabled) {
      return true;
    }
    return (this.draftSaveState.loadPhase === 'done' || this.draftSaveState.loadPhase === 'idle')
      && this.draftSaveState.clearPhase !== 'clearing';
  }

  private draftJournalSendBlockText(): string {
    if (this.draftLoadUnsafe) {
      return '本机草稿库读取失败，无法排除未决发送；为防重复执行，当前禁止发送。'
        + '可在确认风险后清除本机草稿，或关闭本机保存以清除该库，再核对 Host 会话。';
    }
    if (!this.draftSaveState.enabled) {
      return '';
    }
    if (this.draftSaveState.loadPhase === 'loading') {
      return '本机草稿仍在读取；先等待未决发送记录恢复完成，才能安全发送。';
    }
    if (this.draftSaveState.loadPhase === 'failed') {
      return '本机草稿读取失败，无法确认是否存在未决发送；请关闭本机保存（会清除本机草稿）后再发送。';
    }
    if (this.draftSaveState.clearPhase === 'clearing') {
      return '本机草稿清除尚未确认；完成前不能发送。';
    }
    return '本机草稿尚未就绪；未决发送记录恢复前不能发送。';
  }

  private canSendComposer(): boolean {
    if (this.composerImePreviewActive) {
      return false;
    }
    if (this.readLinkWriteFrozen()) {
      return false;
    }
    if (!this.draftJournalReadyForSend()) {
      return false;
    }
    if (this.attachmentBlockText().length > 0) {
      return false;
    }
    if (this.composerDraft.trim().length === 0 && this.visibleAttachmentDrafts().length > 0) {
      // Attachment-only message: submit via the pending machine's
      // non-whitespace sentinel; the prompt content itself has no text part.
      return canSendForSession(this.composerPendingForCurrent(), ATTACHMENT_ONLY_SENT_TEXT);
    }
    return canSendForSession(this.composerPendingForCurrent(), this.composerDraft);
  }

  private composerAttachmentAttemptStillSending(attachmentIds: string[]): boolean {
    for (let i: number = 0; i < attachmentIds.length; i++) {
      const draft: AttachmentDraft | null = findAttachmentDraft(this.attachmentDrafts, attachmentIds[i]);
      if (draft === null || draft.status !== 'sending') {
        return false;
      }
    }
    return true;
  }

  /**
   * The marker was persisted (or its save returned false) but this page did
   * NOT issue the prompt. This is a definite local non-send, not a Host
   * uncertainty: move only this attempt to retryable `failed` and keep the
   * original text/attachments. When the marker may have been written, flush a
   * snapshot without the failed guard so a later cold start does not treat a
   * request that never left the device as pending. If that cleanup write
   * fails, the old marker remains conservatively unconfirmed.
   */
  private abortUnsentComposerSend(
    sessionId: string,
    requestId: string,
    attempt: number,
    attachmentIds: string[],
    errorText: string,
    clearPersistedMarker: boolean,
  ): void {
    const before: ComposerPendingMap = this.composerPending;
    this.composerPending = markSendOutcome(
      this.composerPending, sessionId, requestId, attempt, 'failed', errorText);
    if (this.composerPending === before) {
      return;
    }
    if (attachmentIds.length > 0) {
      this.attachmentDrafts = settleDraftsRejected(
        this.attachmentDrafts, attachmentIds, '', errorText);
      this.takeAttachmentAttempt(sessionId, requestId);
    }
    this.rememberComposerState();
    if (clearPersistedMarker && this.draftSaveState.enabled) {
      this.flushPersistedDrafts();
    }
  }

  /**
   * MF-2 D1 disposed residual: before the final memory remember, move only
   * still-posting attempts that were never handed to prompt dispatch to
   * failed. Their save callback cannot dispatch after this page is disposed,
   * so a same-process remount must not restore them as permanent unconfirmed
   * guards. A dispatched posting attempt may have an RPC in flight and stays
   * untouched. The failed attempt keeps its text and draft version for retry;
   * only its exact attachment attempt is settled rejected.
   */
  private settleUnsentPostingOnDisappear(): void {
    const before: ComposerPendingMap = this.composerPending;
    const next: ComposerPendingMap = failUndispatchedPostingSends(
      before, this.dispatchedComposerRequestIds,
      '未发送：页面在保存完成前已离开，本次没有发出请求。原文已保留，请重新发送。');
    if (next === before) {
      return;
    }
    for (let i: number = 0; i < before.length; i++) {
      const previous: ComposerSessionPending = before[i];
      if (previous.phase !== 'posting') {
        continue;
      }
      const after: ComposerSessionPending = composerStateFor(next, previous.sessionId);
      if (after.phase !== 'failed') {
        continue;
      }
      const ids: string[] = this.takeAttachmentAttempt(previous.sessionId, previous.requestId);
      if (ids.length > 0) {
        this.attachmentDrafts = settleDraftsRejected(
          this.attachmentDrafts, ids, '', after.error);
      }
    }
    this.composerPending = next;
  }

  private sendComposer(): void {
    if (this.readLinkWriteFrozen()) {
      // P2-06 T4 write freeze: an entry-point refusal, not just a disabled
      // button. The draft/attachments/pending state are untouched.
      this.composerNotice = '实时通道正在重连，暂时不能发送；草稿已保留，恢复后请再确认发送。';
      return;
    }
    if (this.composerImePreviewActive) {
      this.composerNotice = '输入法仍在组合文字，请先确认候选内容再发送；草稿已保留。';
      return;
    }
    if (!this.draftJournalReadyForSend()) {
      this.composerNotice = this.draftJournalSendBlockText();
      return;
    }
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null || this.disposed) {
      return;
    }
    const sessionId: string = this.historySessionId;
    if (sessionId.length === 0) {
      return;
    }
    const queueMode: boolean = this.composerTurnRunning;
    if (!this.canSendComposer()) {
      return;
    }
    const uiText: string = this.composerDraft;
    const visibleDrafts: AttachmentDraft[] = attachmentDraftsForSession(this.attachmentDrafts, sessionId);
    let attachmentIds: string[] = [];
    let receiptParts: PromptFilePart[] = [];
    if (visibleDrafts.length > 0) {
      const readyIds: string[] | null = attachmentReadyIds(visibleDrafts);
      if (readyIds === null) {
        return;
      }
      const builtParts: PromptFilePart[] | null =
        buildReceiptContentParts(this.attachmentDrafts, sessionId, readyIds);
      if (builtParts === null) {
        this.attachmentNotice = '附件已变化，请移除后重新选择并上传。';
        return;
      }
      attachmentIds = readyIds;
      receiptParts = builtParts;
    }
    const content: PromptContentPart[] = buildPromptContentParts(uiText, receiptParts);
    if (!isPromptContentSubmittable(content)) {
      return;
    }
    // canSendForSession() needs non-blank text; an attachment-only message
    // carries a non-whitespace sentinel only inside the pending state machine.
    const text: string = uiText.trim().length === 0 && attachmentIds.length > 0
      ? ATTACHMENT_ONLY_SENT_TEXT : uiText;
    const requestId: string = util.generateRandomUUID(false);
    const args: ComposerContentPromptArgs = buildPromptArgsWithContent(requestId, sessionId, content);

    // Bind this attempt to an opaque draft version. Programmatic open/restore
    // never changes it; every real edit (including edit-then-revert) does.
    let nextDrafts: ComposerJournalDraft[] = this.composerDrafts;
    let draftVersion: string = '';
    const currentRecord: ComposerJournalDraft | null =
      composerJournalDraftFor(this.composerDrafts, sessionId);
    if (currentRecord !== null && currentRecord.text === uiText
      && (uiText.length > 0 || attachmentIds.length > 0)) {
      draftVersion = currentRecord.version;
    } else {
      draftVersion = this.newDraftVersion();
      nextDrafts = setComposerJournalDraft(
        nextDrafts, sessionId, uiText, draftVersion, false, attachmentIds.length > 0);
    }
    if (draftVersion.length === 0) {
      return;
    }
    const beforeSend: ComposerPendingMap = this.composerPending;
    let nextPending: ComposerPendingMap = beginSend(
      this.composerPending, sessionId, requestId, text, queueMode,
      draftVersion, attachmentIds.length > 0);
    if (nextPending === beforeSend) {
      // The pure guard refused (posting/accepted/uncertain/unconfirmed): never
      // issue a second POST for a state the map did not move to posting.
      return;
    }
    nextPending = clearStopFeedback(nextPending, sessionId);
    const attempt: number = composerStateFor(nextPending, sessionId).attempt;
    const candidateJournal: ComposerJournalState =
      this.buildComposerJournal(nextDrafts, nextPending);
    const candidatePayload: string = serializeComposerJournal(candidateJournal);
    const candidateSend: ComposerJournalSend = {
      sessionId: sessionId,
      requestId: requestId,
      attempt: attempt,
      draftVersion: draftVersion,
      queued: queueMode,
      hadAttachments: attachmentIds.length > 0,
    };
    const candidateDraft: ComposerJournalDraft | null =
      composerJournalDraftFor(nextDrafts, sessionId);
    // Save-before-send preflight. Both the exact pending marker and the draft
    // record with the bound version/text must fit the protected payload. If
    // not, refuse BEFORE changing any guard or issuing a request.
    if (candidatePayload.length === 0 || candidateDraft === null
      || !composerJournalPayloadContainsSend(candidatePayload, candidateSend, candidateDraft.text)) {
      this.composerNotice = '发送已阻止：未决发送标记或草稿版本无法安全保存（容量/格式），没有发出请求。请缩短草稿或清理草稿后重试。';
      return;
    }
    const beforeDraftState: AttachmentDraftState = this.attachmentDrafts;
    const nextDraftState: AttachmentDraftState = attachmentIds.length > 0
      ? beginSendingDrafts(this.attachmentDrafts, sessionId, attachmentIds) : beforeDraftState;
    if (attachmentIds.length > 0 && nextDraftState === beforeDraftState) {
      return;
    }

    // Synchronously lock this attempt and the draft version before any await.
    this.composerPending = nextPending;
    this.composerDrafts = nextDrafts;
    if (draftVersion.length > 0 && (currentRecord === null || currentRecord.version !== draftVersion)) {
      this.draftSaveState = markDraftSaveEdited(this.draftSaveState);
    }
    this.attachmentDrafts = nextDraftState;
    this.rememberAttachmentAttempt(sessionId, requestId, attachmentIds);
    this.composerQueueError = '';
    if (queueMode) {
      this.composerQueueNote = '';
    }
    this.composerNotice = '';
    this.attachmentNotice = '';
    this.rememberComposerState();

    if (!this.draftSaveState.enabled) {
      // Opt-in off: no new disk write; the in-process memory handoff above
      // keeps the guard across same-process page remounts.
      this.dispatchComposerPrompt(
        sdk, args, sessionId, requestId, attempt, uiText, draftVersion,
        attachmentIds, queueMode);
      return;
    }

    this.clearDraftSaveTimer();
    const sendEpoch: number = this.draftSafetyEpoch;
    const captureLoginTag: string = this.loginTag;
    const captureOrigin: string = this.origin;
    const captureGeneration: number = this.generation;
    const beforeSave: ComposerDraftSaveState = this.draftSaveState;
    this.draftSaveState = beginDraftSave(beforeSave);
    if (this.draftSaveState === beforeSave) {
      this.abortUnsentComposerSend(
        sessionId, requestId, attempt, attachmentIds,
        '未发送：本机保存当前不可用，已取消本次发送。原文已保留，请稍后重试。', false);
      return;
    }
    const revision: number = this.draftSaveState.revision;
    const saveToken: number = this.draftSaveState.saveToken;
    this.draftSavedPayload = '';
    // The awaited write is the send barrier: no prompt RPC is issued anywhere
    // before the journal save resolves true and every post-save check passes.
    // D1: while it is unresolved, ordinary flush snapshots are deferred (see
    // flushPersistedDrafts); a failed/rejected save therefore has no queued
    // posting-state snapshot that could still persist this marker.
    this.draftFlushBarrier = beginComposerSendSave(this.draftFlushBarrier);
    let sendSaveSettled: boolean = false;
    this.draftStore.saveJournal(captureLoginTag, candidateJournal).then((ok: boolean) => {
      const identitySame: boolean = this.loginTag === captureLoginTag
        && this.origin === captureOrigin && this.generation === captureGeneration;
      let flushAfter: boolean = false;
      try {
        if (this.disposed) {
          return;
        }
        if (ok) {
          if (this.draftSaveState.revision === revision && this.draftSaveState.saveToken === saveToken) {
            this.draftSaveState = markDraftSaved(this.draftSaveState, revision, saveToken);
            this.draftSavedPayload = candidatePayload;
          }
        } else if (this.draftSaveState.revision === revision
          && this.draftSaveState.saveToken === saveToken) {
          this.draftSaveState = markDraftSaveFailed(
            this.draftSaveState, revision, saveToken, '未决发送标记未写入本机，本次没有发送');
        }
        if (!identitySame) {
          // Never fall through to an RPC (or write a cleanup marker) under a
          // different pairing/connection identity than the capture.
          return;
        }
        const currentPending: ComposerSessionPending =
          composerStateFor(this.composerPending, sessionId);
        const stillPosting: boolean = currentPending.phase === 'posting'
          && currentPending.requestId === requestId && currentPending.attempt === attempt;
        if (!ok) {
          // D1: another in-flight send save (or an already-queued snapshot)
          // may still have captured this posting marker. The barrier drains in
          // `finally`, which then flushes the already-failed state without it.
          flushAfter = true;
          if (stillPosting) {
            this.abortUnsentComposerSend(
              sessionId, requestId, attempt, attachmentIds,
              '未发送：未决发送标记未能安全写入本机，本次没有发出请求。原文已保留，请重试。', false);
          }
          return;
        }
        const writeStillCurrent: boolean = this.draftSaveState.enabled
          && this.draftSafetyEpoch === sendEpoch;
        const canDispatch: boolean = composerSaveAllowsDispatch(
          ok, identitySame, stillPosting, writeStillCurrent,
          this.composerAttachmentAttemptStillSending(attachmentIds),
          !this.readLinkWriteFrozen());
        if (!canDispatch) {
          // The marker may already be durable although no prompt was issued:
          // drain the barrier and write the non-marker state afterwards.
          flushAfter = true;
          if (stillPosting) {
            this.abortUnsentComposerSend(
              sessionId, requestId, attempt, attachmentIds,
              '未发送：本机保存期间草稿或连接状态已变化，已取消本次发送。原文已保留，请重新确认。', true);
          }
          return;
        }
        this.dispatchComposerPrompt(
          sdk, args, sessionId, requestId, attempt, uiText, draftVersion,
          attachmentIds, queueMode);
      } finally {
        if (!sendSaveSettled) {
          sendSaveSettled = true;
          const ended: ComposerDraftFlushEnd = endComposerSendSave(this.draftFlushBarrier, flushAfter);
          this.draftFlushBarrier = ended.barrier;
          if (ended.flush && identitySame && !this.disposed) {
            this.flushPersistedDrafts();
          }
        }
      }
    }).catch(() => {
      if (sendSaveSettled) {
        // The save itself already resolved and the barrier was settled in
        // `finally`; this catch only sees an exception thrown while applying
        // that result. Treating it as a save rejection would wrongly move a
        // possibly-dispatched attempt to failed and double-settle the barrier.
        hilog.warn(DOMAIN, TAG, 'composer result handling threw after save settlement');
        return;
      }
      const identitySame: boolean = this.loginTag === captureLoginTag
        && this.origin === captureOrigin && this.generation === captureGeneration;
      let flushAfter: boolean = false;
      try {
        if (this.disposed) {
          return;
        }
        if (this.draftSaveState.revision === revision && this.draftSaveState.saveToken === saveToken) {
          this.draftSaveState = markDraftSaveFailed(
            this.draftSaveState, revision, saveToken, '未决发送标记写入异常，本次没有发送');
        }
        const currentPending: ComposerSessionPending =
          composerStateFor(this.composerPending, sessionId);
        if (currentPending.phase === 'posting' && currentPending.requestId === requestId
          && currentPending.attempt === attempt) {
          this.abortUnsentComposerSend(
            sessionId, requestId, attempt, attachmentIds,
            '未发送：未决发送标记写入异常，本次没有发出请求。原文已保留，请重试。', false);
        }
        // D1: a rejection can also follow a snapshot queued while this marker
        // was posting. Flush the failed/no-marker state once the barrier drains.
        flushAfter = true;
      } finally {
        if (!sendSaveSettled) {
          sendSaveSettled = true;
          const ended: ComposerDraftFlushEnd = endComposerSendSave(this.draftFlushBarrier, flushAfter);
          this.draftFlushBarrier = ended.barrier;
          if (ended.flush && identitySame && !this.disposed) {
            this.flushPersistedDrafts();
          }
        }
      }
    });
  }

  /**
   * Issue exactly one prompt RPC after the local marker is durable (or opt-in
   * saving is explicitly off). The single POST is never retried automatically.
   * Every outcome is written back to the ORIGIN session via captured
   * sessionId/requestId/attempt; stale callbacks are ignored by the reducer.
   */
  private dispatchComposerPrompt(
    sdk: NativeSessionSdk,
    args: ComposerContentPromptArgs,
    sessionId: string,
    requestId: string,
    attempt: number,
    uiText: string,
    draftVersion: string,
    attachmentIds: string[],
    queueMode: boolean,
  ): void {
    // MF-2 D1 disposed residual: record this dispatch before the RPC can be
    // in flight. A posting entry in this list must stay conservative if the
    // page disappears before the outcome callback.
    if (this.dispatchedComposerRequestIds.indexOf(requestId) < 0) {
      this.dispatchedComposerRequestIds =
        this.dispatchedComposerRequestIds.concat([requestId]);
    }
    hilog.info(DOMAIN, TAG, 'native composer prompt: session=%{public}s chars=%{public}d images=%{public}d requestId=%{public}s',
      sessionId, uiText.length, attachmentIds.length, requestId);
    sdk.call('session/prompt', args, 20000).then((outcome: RpcCallOutcome) => {
      if (this.disposed) {
        return;
      }
      const accepted: boolean = isAcceptedValue(outcome.value);
      const decision = classifyPromptOutcome(
        outcome.ok, outcome.businessError !== null, outcome.phase, accepted);
      const detail: string = this.composerFailureDetail(outcome);
      const actionLabel: string = queueMode ? '排队' : '发送';
      let errorText: string = '';
      if (decision.phase === 'failed') {
        errorText = actionLabel + '失败：' + detail + '。原文已保留，可修改后重试。';
      } else if (decision.phase === 'uncertain') {
        errorText = actionLabel + '结果未知：' + detail
          + '。原文已保留，不会自动重发；确认前本会话不会解锁，改字或切页也不会重发；请刷新核对历史。';
      }
      // No visible-session early return: a late A receipt must still land in
      // A's pending entry while the user looks at B.
      const beforeOutcome: ComposerPendingMap = this.composerPending;
      this.composerPending = markSendOutcome(
        this.composerPending, sessionId, requestId, attempt, decision.phase, errorText);
      if (this.composerPending === beforeOutcome) {
        return;
      }
      if (decision.phase === 'accepted') {
        // Clear only the draft version bound to this attempt. A newer edit
        // (even one that restored the old characters) and other sessions are
        // untouched.
        const beforeDrafts: ComposerJournalDraft[] = this.composerDrafts;
        this.composerDrafts = clearComposerJournalDraftIfVersion(
          this.composerDrafts, sessionId, draftVersion);
        if (this.composerDrafts !== beforeDrafts && this.historySessionId === sessionId) {
          this.composerDraft = '';
          this.composerImePreviewActive = false;
        }
        // accepted:true consumes this message's receipts. Retire only the
        // attachment ids snapshotted for this attempt; a newer draft is safe.
        this.attachmentDrafts = settleDraftsAccepted(this.attachmentDrafts, attachmentIds);
        this.takeAttachmentAttempt(sessionId, requestId);
        if (queueMode) {
          // mode=queue accepted means the Host enqueued this prompt, not that
          // a user/message exists. Keep the exact durable guard until that
          // rpcId appears in Host history, or the user gets a confirmed
          // explicit removal of this queue item below.
          if (this.historySessionId === sessionId) {
            this.composerQueueNote = '已加入排队（Host 已受理；待当前轮结束后按序发送）。';
            this.refreshComposerQueue(sessionId);
            this.scheduleComposerQueueRefresh(sessionId, 700);
          }
          this.rememberComposerState();
          this.flushPersistedDrafts();
          return;
        }
        this.rememberComposerState();
        this.flushPersistedDrafts();
        this.refreshComposerAfterRecords();
        return;
      }
      if (decision.phase === 'failed') {
        if (outcome.businessError !== null) {
          const failure: AttachmentFailureView = describeAttachmentRpcFailure(
            outcome.businessError.code, outcome.businessError.details,
            imageLimitsEntryFor(this.attachmentLimits, sessionId).limits);
          // Only the one reason the draft reducer acts on is kept. Unknown
          // Host detail strings are never copied into draft state/render keys;
          // the mapped message above is already the sanitized user-facing copy.
          const rawReason: string = attachmentInvalidReasonFromDetails(outcome.businessError.details);
          const reason: string = rawReason === 'FILE_NOT_STAGED' ? 'FILE_NOT_STAGED' : '';
          this.attachmentDrafts = settleDraftsRejected(
            this.attachmentDrafts, attachmentIds, reason, failure.message);
        } else {
          this.attachmentDrafts = settleDraftsRejected(
            this.attachmentDrafts, attachmentIds, '',
            actionLabel + '失败：' + detail + '。附件已保留，可重试或移除。');
        }
      } else if (decision.phase === 'uncertain') {
        // Keep receipts but lock them: only a later rpcId reconciliation may
        // consume them; a failed/uncertain outcome never triggers a resend.
        this.attachmentDrafts = settleDraftsUncertain(
          this.attachmentDrafts, attachmentIds,
          '发送结果待确认：附件已保留并锁定，确认前不会自动重发；可移除后重新添加。');
      }
      // A definite failure removes the durable marker (buildComposerJournal
      // excludes failed); uncertain/accepted keep it. If cleanup fails the old
      // marker remains and a restart safely stays unconfirmed.
      this.rememberComposerState();
      this.flushPersistedDrafts();
      if (decision.phase === 'failed' && (outcome.phase === 'unauthorized' || outcome.phase === 'forbidden')) {
        this.handleAuthOutcome(outcome);
        return;
      }
      this.refreshComposerAfterRecords();
    }).catch(() => {
      if (this.disposed) {
        return;
      }
      const errorText: string = (queueMode ? '排队结果未知：' : '发送结果未知：')
        + 'RPC 异常（回执不确定）。原文已保留，不会自动重发；'
        + '确认前本会话不会解锁，改字或切页也不会重发；请刷新核对历史。';
      const beforeOutcome: ComposerPendingMap = this.composerPending;
      this.composerPending = markSendOutcome(
        this.composerPending, sessionId, requestId, attempt, 'uncertain', errorText);
      if (this.composerPending === beforeOutcome) {
        return;
      }
      this.attachmentDrafts = settleDraftsUncertain(
        this.attachmentDrafts, attachmentIds,
        '发送结果待确认：附件已保留并锁定，确认前不会自动重发；可移除后重新添加。');
      this.rememberComposerState();
      this.flushPersistedDrafts();
      this.refreshComposerAfterRecords();
    });
  }

  private stopComposerTurn(): void {
    if (this.readLinkWriteFrozen()) {
      this.composerNotice = '实时通道正在重连，暂时不能停止本轮；恢复后请再确认当前状态。';
      return;
    }
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null || this.disposed || this.historySessionId.length === 0) {
      return;
    }
    const sessionId: string = this.historySessionId;
    if (!canBeginStop(composerStateFor(this.composerPending, sessionId), this.composerTurnRunning)) {
      return;
    }
    const args: ComposerCancelArgs = buildCancelArgs(sessionId);
    const observedSeq: number = this.composerLatestObservedSeq();
    const beforeStop: ComposerPendingMap = this.composerPending;
    this.composerPending = beginStop(this.composerPending, sessionId, observedSeq, this.composerTurnRunning);
    if (this.composerPending === beforeStop) {
      return;
    }
    const stopAttempt: number = composerStateFor(this.composerPending, sessionId).stopAttempt;
    this.composerNotice = '';
    hilog.info(DOMAIN, TAG, 'native composer cancel: session=%{public}s', sessionId);
    // session/cancel accepted:true only means the Host accepted the request;
    // stop is confirmed only by a real turn/end seq newer than the baseline
    // captured by beginStop (checked in refreshComposerAfterRecords).
    sdk.call('session/cancel', args, 10000).then((outcome: RpcCallOutcome) => {
      if (this.disposed) {
        return;
      }
      if (!outcome.ok) {
        this.composerPending = markCancelFailure(
          this.composerPending, sessionId, stopAttempt, 'failed', this.composerFailureDetail(outcome));
        if (outcome.phase === 'unauthorized' || outcome.phase === 'forbidden') {
          this.handleAuthOutcome(outcome);
        }
        return;
      }
      if (!isAcceptedValue(outcome.value)) {
        this.composerPending = markCancelFailure(
          this.composerPending, sessionId, stopAttempt, 'uncertain',
          '停止回执异常（缺少 accepted:true）');
        return;
      }
      this.composerPending = markCancelAccepted(this.composerPending, sessionId, stopAttempt);
      this.refreshComposerAfterRecords();
    }).catch(() => {
      if (this.disposed) {
        return;
      }
      // Unsure receipt: keep the conservative uncertain state (not idle, not
      // accepted). canBeginStop allows an explicit retry with a new attempt.
      this.composerPending = markCancelFailure(
        this.composerPending, sessionId, stopAttempt, 'uncertain', 'RPC 异常（回执不确定）');
    });
  }

  private clearComposerQueueTimer(): void {
    if (this.composerQueueRefreshTimer !== -1) {
      clearTimeout(this.composerQueueRefreshTimer);
      this.composerQueueRefreshTimer = -1;
    }
  }

  private resetComposerQueue(): void {
    this.clearComposerQueueTimer();
    this.composerQueueToken += 1;
    this.composerQueueItems = [];
    this.composerQueueOtherCount = 0;
    this.composerQueueError = '';
    this.composerQueueNote = '';
    this.composerQueueRemovingId = '';
    this.composerQueueSteeringId = '';
    this.composerQueueSteerToken += 1;
    this.composerQueueRemoveToken += 1;
    this.composerLastRunningForQueue = false;
  }

  private scheduleComposerQueueRefresh(sessionId: string, delayMs: number): void {
    this.clearComposerQueueTimer();
    this.composerQueueRefreshTimer = setTimeout(() => {
      this.composerQueueRefreshTimer = -1;
      if (!this.disposed && this.historySessionId === sessionId) {
        this.refreshComposerQueue(sessionId);
      }
    }, delayMs);
  }

  /**
   * Read session/state for the pending queue. This is a read-only snapshot;
   * a malformed or failed read keeps the previous display and reports the
   * error, never pretending the queue is empty. A token/session guard drops
   * late responses after switching sessions, going back or leaving.
   */
  private refreshComposerQueue(sessionId: string): void {
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null || this.disposed || sessionId.length === 0
      || this.historySessionId !== sessionId || this.screen !== 'history') {
      return;
    }
    const args: ComposerQueueStateArgs | null = buildQueueStateArgs(sessionId);
    if (args === null) {
      return;
    }
    this.composerQueueToken += 1;
    const token: number = this.composerQueueToken;
    sdk.call('session/state', args, 12000).then((outcome: RpcCallOutcome) => {
      if (this.disposed || token !== this.composerQueueToken
        || this.historySessionId !== sessionId || this.screen !== 'history') {
        return;
      }
      if (outcome.ok) {
        const parsed = parseComposerQueueState(outcome.value);
        if (parsed === null) {
          this.composerQueueError = '队列状态回读异常（协议不符）。已发送消息不受影响。';
          return;
        }
        this.composerQueueItems = parsed.items;
        this.composerQueueOtherCount = parsed.otherCount;
        this.composerQueueError = '';
        if (parsed.items.length === 0 && (!parsed.running || this.composerQueueNote.indexOf('已加入排队') === 0)) {
          this.composerQueueNote = '';
        }
        return;
      }
      if (outcome.phase === 'unauthorized' || outcome.phase === 'forbidden') {
        this.composerQueueError = '队列状态读取被拒绝。';
        this.handleAuthOutcome(outcome);
        return;
      }
      this.composerQueueError = '队列状态读取失败：' + this.composerFailureDetail(outcome)
        + '。已发送消息不受影响；可稍后重读。';
    }).catch(() => {
      if (this.disposed || token !== this.composerQueueToken
        || this.historySessionId !== sessionId || this.screen !== 'history') {
        return;
      }
      this.composerQueueError = '队列状态读取异常（RPC 异常）。已发送消息不受影响。';
    });
  }

  /**
   * Remove one pending queue item through session/updateQueue {kind:'remove'}.
   * Single-flight; never optimistic; only {accepted:true} confirms, then the
   * queue is re-read from session/state. A late or failed receipt re-reads the
   * queue and reports what is known; it is never retried automatically.
   */
  private removeQueuedItem(item: ComposerQueueItem): void {
    if (this.readLinkWriteFrozen()) {
      this.composerQueueError = '实时通道正在重连，暂时不能修改排队队列；恢复后可重试。';
      return;
    }
    const sdk: NativeSessionSdk | null = this.sdk;
    const sessionId: string = this.historySessionId;
    if (sdk === null || this.disposed || sessionId.length === 0
      || this.composerQueueBusy()) {
      return;
    }
    const args: ComposerQueueRemoveArgs | null = buildQueueRemoveArgs(sessionId, item.id);
    if (args === null) {
      this.composerQueueError = '排队项无效，无法移除。';
      return;
    }
    this.composerQueueRemoveToken += 1;
    const removeToken: number = this.composerQueueRemoveToken;
    this.composerQueueRemovingId = item.id;
    this.composerQueueError = '';
    sdk.call('session/updateQueue', args, 15000).then((outcome: RpcCallOutcome) => {
      const acceptedRemoval: boolean = queueRemoveReceiptConfirmsAccepted(outcome.ok, outcome.value);
      if (acceptedRemoval) {
        // MF-2 D2: a Host-confirmed accepted removal ends the exact queued-send
        // guard for the origin session even if Back/openHistory/reset already
        // invalidated this view token while the page is still live. The helper
        // only touches composerPending/attachment attempts for that
        // session+rpcId and then remembers/flushes that state; unrelated queue
        // view fields must stay untouched when the view has moved on.
        // A disposed page must not run that release or write its dead map into
        // the shared memory handoff/vault: a replacement page can already own
        // a newer snapshot for the same login. Record only the verified
        // confirmation in the login-scoped process bridge; it reaches the live
        // page listener or is applied on the next page restore/load. The dead
        // page never remembers or flushes its old map.
        if (this.disposed) {
          reportComposerQueueRemoval(this.loginTag, sessionId, item.rpcId);
          return;
        }
        const released: boolean =
          this.releaseQueueGuardAfterConfirmedRemoval(sessionId, item.rpcId);
        if (!released) {
          // A live page can still be before the opt-in vault load (guard not
          // restored yet) or blocked by an unsafe load. Record the verified
          // receipt in the process bridge; its listener or a later load drain
          // applies it once the durable guard exists. The view update below
          // still runs for this current page.
          reportComposerQueueRemoval(this.loginTag, sessionId, item.rpcId);
        }
        if (this.historySessionId !== sessionId || this.screen !== 'history'
          || removeToken !== this.composerQueueRemoveToken) {
          return;
        }
        this.composerQueueRemovingId = '';
        this.composerQueueNote = '已移除排队项（Host 已确认）。';
        this.refreshComposerQueue(sessionId);
        this.scheduleComposerQueueRefresh(sessionId, 600);
        return;
      }
      // Failed, malformed and non-accepted receipts are view-scoped: they may
      // update the still-current view error/removing state but never release
      // a guard or alter another view after navigation.
      if (this.disposed || this.historySessionId !== sessionId || this.screen !== 'history'
        || removeToken !== this.composerQueueRemoveToken) {
        return;
      }
      if (!outcome.ok) {
        this.composerQueueRemovingId = '';
        if (outcome.phase === 'unauthorized' || outcome.phase === 'forbidden') {
          this.composerQueueError = '移除排队项被拒绝。';
          this.handleAuthOutcome(outcome);
          return;
        }
        this.composerQueueError = '移除失败：' + this.composerFailureDetail(outcome)
          + '。排队项可能仍存在或已被处理；已重读队列。';
        this.refreshComposerQueue(sessionId);
        return;
      }
      this.composerQueueRemovingId = '';
      this.composerQueueError = '移除回执异常（缺少 accepted:true）。已重读队列，不自动重试。';
      this.refreshComposerQueue(sessionId);
    }).catch(() => {
      if (this.disposed || this.historySessionId !== sessionId || this.screen !== 'history'
        || removeToken !== this.composerQueueRemoveToken) {
        return;
      }
      this.composerQueueRemovingId = '';
      this.composerQueueError = '移除结果未知：RPC 异常（回执不确定）。已重读队列；不会自动重试。';
      this.refreshComposerQueue(sessionId);
    });
  }

  /**
   * Host confirmation that this exact queued item was removed ends the
   * request guard: no user/message will arrive for it. It applies to every
   * durable phase, including an `unconfirmed` guard rehydrated after
   * remount/cold start (or a posting attempt whose HTTP receipt was lost), and
   * even when the local `queued` guess was false (composerTurnRunning
   * can lag while the Host enqueues every prompt mode:'queue'). The exact
   * non-empty rpcId is the identity; a queue row without rpcId cannot match,
   * and no text/position guess is made, so that guard stays in place.
   * Acceptance into the queue alone is NOT enough (see dispatchComposerPrompt).
   * Unknown/other rpcIds are a no-op; the ordinary reconciliation path stays
   * authoritative. Returns true only when this page actually released its
   * guard, so a bridge listener/ledger can consume the exact confirmation once.
   */
  private releaseQueueGuardAfterConfirmedRemoval(sessionId: string, rpcId: string): boolean {
    const pending: ComposerSessionPending = composerStateFor(this.composerPending, sessionId);
    if (rpcId.length === 0 || !isDurableSendPhase(pending.phase) || pending.requestId.length === 0
      || pending.requestId !== rpcId) {
      return false;
    }
    const removal: ComposerQueueRemoval = { sessionId: sessionId, rpcId: rpcId };
    const application: ComposerQueueRemovalApplication =
      applyComposerQueueRemovals(this.composerPending, [removal]);
    if (application.applied.length === 0) {
      return false;
    }
    this.composerPending = application.pending;
    // A confirmed removal can arrive while the original HTTP receipt is still
    // unknown. The late accepted/failed callback will be a no-op after the
    // pending entry becomes idle, so settle the attachments for this exact attempt
    // here; otherwise uploading/uncertain receipts would stay locked forever.
    const ids: string[] = this.takeAttachmentAttempt(sessionId, pending.requestId);
    this.attachmentDrafts = settleDraftsAccepted(this.attachmentDrafts, ids);
    this.rememberComposerState();
    this.flushPersistedDrafts();
    return true;
  }

  private composerQueueBusy(): boolean {
    return this.composerQueueRemovingId.length > 0 || this.composerQueueSteeringId.length > 0;
  }

  /**
   * P2-04f: move one queued next-turn item into the running turn's next-step
   * inbox ("steer") through session/updateQueue {kind:'steer'}. Single-flight
   * with remove; never optimistic; only {accepted:true} confirms; the queue is
   * re-read from session/state. Late responses are dropped by the steer token,
   * session/screen/disposed guards; no automatic retry; unavailable/not-found
   * are reported and followed by a state re-read.
   */
  private steerQueuedItem(item: ComposerQueueItem): void {
    if (this.readLinkWriteFrozen()) {
      this.composerQueueError = '实时通道正在重连，暂时不能修改排队队列；恢复后可重试。';
      return;
    }
    const sdk: NativeSessionSdk | null = this.sdk;
    const sessionId: string = this.historySessionId;
    if (sdk === null || this.disposed || sessionId.length === 0
      || this.screen !== 'history' || this.composerQueueBusy()) {
      return;
    }
    if (!canSteerQueueItem(item, this.composerTurnRunning)) {
      this.composerQueueError = '当前轮已结束，或该项已不是排队状态，无法提前注入；已重读队列。';
      this.refreshComposerQueue(sessionId);
      return;
    }
    const args: ComposerQueueRemoveArgs | null = buildQueueSteerArgs(sessionId, item.id);
    if (args === null) {
      this.composerQueueError = '排队项无效，无法提前注入。';
      return;
    }
    this.composerQueueSteerToken += 1;
    const steerToken: number = this.composerQueueSteerToken;
    this.composerQueueSteeringId = item.id;
    this.composerQueueError = '';
    sdk.call('session/updateQueue', args, 15000).then((outcome: RpcCallOutcome) => {
      if (this.disposed || this.historySessionId !== sessionId || this.screen !== 'history'
        || steerToken !== this.composerQueueSteerToken) {
        return;
      }
      if (!outcome.ok) {
        this.composerQueueSteeringId = '';
        if (outcome.phase === 'unauthorized' || outcome.phase === 'forbidden') {
          this.composerQueueError = '提前注入被拒绝。';
          this.handleAuthOutcome(outcome);
          return;
        }
        const code: string = outcome.businessError !== null ? outcome.businessError.code : '';
        if (code === 'session/steer-unavailable') {
          this.composerQueueError = '当前轮不再接受提前注入（可能已结束，或该项已变化）；已重读队列。';
        } else if (code === 'session/queue-item-not-found') {
          this.composerQueueError = '排队项已不存在（可能已被发送或移除）；已重读队列。';
        } else {
          this.composerQueueError = '提前注入失败：' + this.composerFailureDetail(outcome)
            + '。排队项可能仍存在或已被处理；已重读队列。';
        }
        this.refreshComposerQueue(sessionId);
        return;
      }
      if (!parseQueueSteerAccepted(outcome.value)) {
        this.composerQueueSteeringId = '';
        this.composerQueueError = '提前注入回执异常（缺少 accepted:true）。已重读队列，不自动重试。';
        this.refreshComposerQueue(sessionId);
        return;
      }
      this.composerQueueSteeringId = '';
      this.composerQueueNote = '已提前注入当前轮（Host 已确认）；将在当前轮下一模型步骤生效。';
      this.refreshComposerQueue(sessionId);
      this.scheduleComposerQueueRefresh(sessionId, 500);
    }).catch(() => {
      if (this.disposed || this.historySessionId !== sessionId || this.screen !== 'history'
        || steerToken !== this.composerQueueSteerToken) {
        return;
      }
      this.composerQueueSteeringId = '';
      this.composerQueueError = '提前注入结果未知：RPC 异常（回执不确定）。已重读队列；不会自动重试。';
      this.refreshComposerQueue(sessionId);
    });
  }

  private composerInputHeight(): number {
    // composerHeightVp() is measured in vp at font scale 1; the text itself
    // is fp, so scale the estimate by the live system font ratio (1..3.2).
    return Math.ceil(composerHeightVp(this.composerDraft) * this.layoutFontScale());
  }

  private composerInputMaxHeight(): number {
    return Math.ceil(132 * this.layoutFontScale());
  }

  private composerStatusText(): string {
    const pending: ComposerSessionPending = this.composerPendingForCurrent();
    if (pending.phase === 'unconfirmed') {
      const checkedAt: number = this.composerUnconfirmedCheckAt(pending.sessionId);
      let text: string = '发送结果待确认：本机保存的原请求尚未在当前历史窗口看到对应人类消息'
        + '（未看到不等于未发送）。未确认前不会重发；改字、切页或超时也不会解锁。';
      if (checkedAt > 0) {
        text += ' 最后核对：' + this.clockText(checkedAt) + '（仅已加载历史窗口）。';
      } else {
        text += ' 尚未完成历史核对。';
      }
      text += ' 请刷新或查看该会话，也可到电脑端核对。';
      if (pending.hadAttachments) {
        text += ' 原尝试含附件，但本机没有保存附件内容，无法恢复或重发该附件。';
      }
      return text;
    }
    if (pending.error.length > 0) {
      return pending.error;
    }
    if (pending.stopError.length > 0) {
      return pending.stopError;
    }
    if (pending.stopNote.length > 0) {
      return pending.stopNote;
    }
    if (this.composerNotice.length > 0) {
      return this.composerNotice;
    }
    if (this.composerQueueSteeringId.length > 0) {
      return '正在提前注入当前轮…（只提交一次，不会自动重发）';
    }
    if (this.composerQueuePostingNow()) {
      return '正在加入排队…（只提交一次，不会自动重发）';
    }
    if (this.composerQueueNote.length > 0) {
      return this.composerQueueNote;
    }
    if (pending.phase === 'posting') {
      return '正在发送…（只提交一次，不会自动重发）';
    }
    if (pending.phase === 'accepted') {
      return '已受理，等待 Host 开始本轮…';
    }
    const draftRecord: ComposerJournalDraft | null =
      composerJournalDraftFor(this.composerDrafts, this.historySessionId);
    if (draftRecord !== null && draftRecord.legacy) {
      return '旧版本机草稿没有发送标记，无法证明尚未发送；请先在 Host 会话核对，再决定是否发送。';
    }
    // A running turn is expressed by the spinner in the stop button and the
    // in-thread loader; no extra composer line steals conversation height.
    return '';
  }

  private composerStatusIsError(): boolean {
    const pending: ComposerSessionPending = this.composerPendingForCurrent();
    return pending.phase === 'unconfirmed' || pending.error.length > 0 || pending.stopError.length > 0;
  }

  // ---------------------------------------------------------------------------
  // P2-04 attachments: images use photo picker + image limits; ordinary
  // files use DocumentViewPicker + verbatim raw upload without image limits.
  // ---------------------------------------------------------------------------

  private attachmentLimitsNow(): SessionImageLimits {
    return imageLimitsEntryFor(this.attachmentLimits, this.historySessionId);
  }

  private visibleAttachmentDrafts(): AttachmentDraft[] {
    return attachmentDraftsForSession(this.attachmentDrafts, this.historySessionId);
  }

  /**
   * Empty only when this session's visible attachments may be sent: every
   * draft ready, Host image limits known when images exist, and the image
   * batch still passes the pure validator. File-only sets need no imageLimits;
   * a text-only send never depends on attachment limits.
   */
  private attachmentBlockText(): string {
    if (this.historySessionId.length === 0) {
      return '';
    }
    const drafts: AttachmentDraft[] = this.visibleAttachmentDrafts();
    if (drafts.length === 0) {
      return '';
    }
    const entry: SessionImageLimits = this.attachmentLimitsNow();
    const basic: string = attachmentSendBlockReason(entry, drafts);
    if (basic.length > 0) {
      return basic;
    }
    const imageDrafts: AttachmentDraft[] = attachmentDraftsOfKind(drafts, 'image');
    if (imageDrafts.length === 0) {
      // Ordinary files have no Host admission limit and no imageLimits gate.
      return '';
    }
    if (entry.phase !== 'ready' || entry.limits === null) {
      return '未读到 Host 的图片限额，不能发送图片。可重试读取，或移除图片后只发送文字。';
    }
    const candidates: ImageBatchCandidate[] = [];
    for (let index: number = 0; index < imageDrafts.length; index++) {
      candidates.push({ mediaType: imageDrafts[index].mediaType, bytes: imageDrafts[index].bytes });
    }
    const check: AttachmentCheck = validateImageBatch(entry.limits, candidates);
    return check.ok ? '' : check.message;
  }

  private attachmentLimitsText(): string {
    const entry: SessionImageLimits = this.attachmentLimitsNow();
    if (entry.limits !== null) {
      const limits: ImageLimitsView = entry.limits;
      return 'Host 图片限额：最多 ' + limits.maxImagesPerMessage + ' 张，单张 ≤ '
        + imageSizeText(limits.maxImageBytes) + '，单条合计 ≤ '
        + imageSizeText(limits.maxMessageImageBytes) + '；单张 ≤ '
        + limits.maxImagePixels + ' 像素，宽高 ≤ ' + limits.maxImageDimension + 'px。';
    }
    return entry.note.length > 0 ? entry.note
      : '尚未读到 Host 的图片限额：暂不能添加或发送图片；可先重试读取，或去电脑端发送。';
  }

  /** Local ordinary-file memory-safety limits; explicitly NOT Host limits. */
  private attachmentFileLimitsText(): string {
    return '普通文件本机内存安全上限（不是 Host 准入限制）：单个 ≤ '
      + (LOCAL_FILE_MAX_BYTES / (1024 * 1024)) + ' MiB，所有会话的文件草稿合计 ≤ '
      + (LOCAL_FILE_TOTAL_MAX_BYTES / (1024 * 1024)) + ' MiB，最多 '
      + LOCAL_FILE_MAX_DRAFTS + ' 个文件草稿。';
  }

  private refreshAttachmentLimits(sessionId: string): void {
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null || this.disposed || sessionId.length === 0) {
      return;
    }
    this.attachmentLimitToken += 1;
    const token: number = this.attachmentLimitToken;
    this.attachmentLimits = imageLimitsReadStarted(this.attachmentLimits, sessionId);
    const args: SessionProjectionsArgs = { request: { sessionId: sessionId } };
    sdk.call('session/projections', args, 15000).then((outcome: RpcCallOutcome) => {
      if (this.disposed || token !== this.attachmentLimitToken) {
        return;
      }
      if (!outcome.ok) {
        this.attachmentLimits = imageLimitsReadFailed(this.attachmentLimits, sessionId);
        return;
      }
      this.attachmentLimits = imageLimitsReadApplied(
        this.attachmentLimits, sessionId, parseImageLimitsProjection(outcome.value));
    }).catch((error: Object) => {
      if (this.disposed || token !== this.attachmentLimitToken) {
        return;
      }
      this.attachmentLimits = imageLimitsReadFailed(this.attachmentLimits, sessionId);
    });
  }

  private retryAttachmentLimits(): void {
    if (this.disposed || this.screen !== 'history' || this.historySessionId.length === 0) {
      return;
    }
    this.attachmentNotice = '';
    this.refreshAttachmentLimits(this.historySessionId);
  }

  private attachmentCandidatesWith(
    drafts: AttachmentDraft[], mediaType: string, bytes: number,
  ): ImageBatchCandidate[] {
    const candidates: ImageBatchCandidate[] = [];
    for (let index: number = 0; index < drafts.length; index++) {
      if (drafts[index].kind === 'image') {
        candidates.push({ mediaType: drafts[index].mediaType, bytes: drafts[index].bytes });
      }
    }
    candidates.push({ mediaType: mediaType, bytes: bytes });
    return candidates;
  }

  private pickImages(): void {
    if (this.disposed || this.screen !== 'history' || this.historySessionId.length === 0) {
      return;
    }
    if (this.attachmentPicking || this.attachmentFilePicking) {
      return;
    }
    const sessionId: string = this.historySessionId;
    const entry: SessionImageLimits = this.attachmentLimitsNow();
    const drafts: AttachmentDraft[] = this.visibleAttachmentDrafts();
    const block: string = attachmentAddBlockReason(entry, drafts);
    if (block.length > 0) {
      // Unknown/unavailable Host limits are a hard refusal, never a default.
      this.attachmentNotice = block;
      return;
    }
    if (entry.limits === null) {
      return;
    }
    const remaining: number = entry.limits.maxImagesPerMessage
      - attachmentDraftsOfKind(drafts, 'image').length;
    if (remaining <= 0) {
      this.attachmentNotice = '一条消息最多 ' + entry.limits.maxImagesPerMessage + ' 张图片，请先移除部分图片。';
      return;
    }
    this.attachmentNotice = '';
    this.attachmentPicking = true;
    this.attachmentPickToken += 1;
    const token: number = this.attachmentPickToken;
    const picker: photoAccessHelper.PhotoViewPicker = new photoAccessHelper.PhotoViewPicker();
    const options: photoAccessHelper.PhotoSelectOptions = new photoAccessHelper.PhotoSelectOptions();
    options.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_TYPE;
    options.maxSelectNumber = remaining > 500 ? 500 : remaining;
    picker.select(options).then((result: photoAccessHelper.PhotoSelectResult) => {
      if (this.disposed || token !== this.attachmentPickToken
        || this.historySessionId !== sessionId || this.screen !== 'history') {
        return;
      }
      const picked: string[] = result.photoUris === undefined ? [] : result.photoUris;
      if (picked.length === 0) {
        this.attachmentPicking = false;
        return;
      }
      this.acceptPickedImageUris(sessionId, token, picked).catch((error: Object) => {
        if (this.disposed || token !== this.attachmentPickToken) {
          return;
        }
        this.attachmentPicking = false;
        this.attachmentNotice = '读取所选图片失败；本机未上传这些图片，可重新选择或去电脑端。';
      });
    }).catch((error: Object) => {
      if (this.disposed || token !== this.attachmentPickToken
        || this.historySessionId !== sessionId || this.screen !== 'history') {
        return;
      }
      this.attachmentPicking = false;
      this.attachmentNotice = '未选择图片（已取消，或未获得相册访问权限）。可重试，或改在电脑端发送图片。';
    });
  }

  /**
   * Read each picked URI locally (bounded by the Host byte limit before
   * allocating), sniff the allowed container, validate the whole proposed
   * batch through the pure Host-limits rules, then add one uploading draft and
   * start exactly one raw upload. Never logs URIs, names, bytes or tokens.
   */
  private async acceptPickedImageUris(sessionId: string, token: number, uris: string[]): Promise<void> {
    let firstProblem: string = '';
    try {
      for (let index: number = 0; index < uris.length; index++) {
        if (this.disposed || token !== this.attachmentPickToken
          || this.historySessionId !== sessionId || this.screen !== 'history') {
          return;
        }
        const entry: SessionImageLimits = this.attachmentLimitsNow();
        const limitsValue: ImageLimitsView | null = entry.limits;
        if (entry.phase !== 'ready' || limitsValue === null) {
          firstProblem = attachmentAddBlockReason(entry, this.visibleAttachmentDrafts());
          break;
        }
        const limits: ImageLimitsView = limitsValue;
        const uri: string = uris[index];
        const leafName: string = attachmentNameFromUri(uri, '图片');
        const safeName: string = attachmentDisplayName(leafName) === undefined ? '图片' : leafName;

        let file: fileIo.File | null = null;
        let problem: string = '';
        let bytes: Uint8Array | null = null;
        let size: number = 0;
        try {
          file = fileIo.openSync(uri, fileIo.OpenMode.READ_ONLY);
          const stat: fileIo.Stat = fileIo.statSync(file.fd);
          size = stat.size;
          if (size <= 0) {
            problem = validateImageCandidate(limits, limits.mediaTypes[0], 0).message;
          } else {
            const guessed: ImageMediaType | null = imageMediaTypeForName(safeName);
            const sizeType: string = guessed !== null ? guessed : limits.mediaTypes[0];
            if (size > limits.maxImageBytes || size > limits.maxMessageImageBytes) {
              const early: AttachmentCheck = validateImageBatch(
                limits, this.attachmentCandidatesWith(this.visibleAttachmentDrafts(), sizeType, size));
              problem = early.ok ? '所选图片超过 Host 图片限额，已跳过。' : early.message;
            } else {
              const buffer: ArrayBuffer = new ArrayBuffer(size);
              let total: number = 0;
              while (total < size) {
                const chunk: ArrayBuffer = new ArrayBuffer(size - total);
                const got: number = fileIo.readSync(file.fd, chunk);
                if (got <= 0) {
                  problem = '读取所选图片不完整，已跳过；可重新选择。';
                  break;
                }
                new Uint8Array(buffer, total, got).set(new Uint8Array(chunk, 0, got));
                total += got;
              }
              if (problem.length === 0) {
                if (total !== size) {
                  problem = '读取所选图片不完整，已跳过；可重新选择。';
                } else {
                  bytes = new Uint8Array(buffer);
                }
              }
            }
          }
        } catch (error) {
          problem = '无法读取所选图片（文件不可访问或读取失败），已跳过；可重新选择。';
        } finally {
          if (file !== null) {
            try {
              fileIo.closeSync(file);
            } catch (error) {
              // Closing a failed read must not replace the user-facing reason.
            }
          }
        }
        if (problem.length > 0 || bytes === null) {
          if (firstProblem.length === 0 && problem.length > 0) {
            firstProblem = problem;
          }
          continue;
        }
        let mediaType: ImageMediaType | null = sniffImageMediaType(bytes);
        if (mediaType === null) {
          mediaType = imageMediaTypeForName(safeName);
        }
        if (mediaType === null) {
          const unsupported: AttachmentCheck =
            validateImageCandidate(limits, 'application/octet-stream', size);
          if (firstProblem.length === 0) {
            firstProblem = '「' + safeName + '」：' + unsupported.message;
          }
          continue;
        }
        const batch: AttachmentCheck = validateImageBatch(
          limits, this.attachmentCandidatesWith(this.visibleAttachmentDrafts(), mediaType, size));
        if (!batch.ok) {
          if (firstProblem.length === 0) {
            firstProblem = '「' + safeName + '」：' + batch.message;
          }
          continue;
        }
        const draftId: string = 'image-' + util.generateRandomUUID(false);
        const beforeCount: number = this.attachmentDrafts.drafts.length;
        this.attachmentDrafts = addUploadingDraft(this.attachmentDrafts, {
          id: draftId,
          sessionId: sessionId,
          kind: 'image',
          name: safeName,
          mediaType: mediaType,
          bytes: size,
        });
        if (this.attachmentDrafts.drafts.length === beforeCount) {
          if (firstProblem.length === 0) {
            firstProblem = '无法添加所选图片，请重新选择。';
          }
          continue;
        }
        this.attachmentSources.push({ draftId: draftId, bytes: bytes });
        this.startImageUpload(draftId, sessionId, bytes, mediaType, safeName);
      }
    } finally {
      if (!this.disposed && token === this.attachmentPickToken) {
        this.attachmentPicking = false;
        if (firstProblem.length > 0) {
          this.attachmentNotice = firstProblem;
        }
      }
    }
  }

  private startImageUpload(
    draftId: string, sessionId: string, bytes: Uint8Array, mediaType: string, name: string,
  ): void {
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null || this.disposed) {
      return;
    }
    const token: NativeHttpCancelToken = new NativeHttpCancelToken();
    const handle: AttachmentUploadHandle = {
      draftId: draftId,
      sessionId: sessionId,
      token: token,
      active: true,
    };
    this.attachmentUploads.push(handle);
    sdk.uploadImageBinary(sessionId, mediaType, name, bytes, token).then((result: BinaryUploadCallResult) => {
      if (this.disposed || !handle.active) {
        return;
      }
      handle.active = false;
      this.removeAttachmentUploadHandle(handle);
      if (!result.received) {
        this.attachmentDrafts = markDraftUploadFailed(
          this.attachmentDrafts, draftId, 'transport',
          result.message.length > 0 ? result.message : '图片上传失败，请重试或移除。');
        if (result.phase === 'unauthorized' || result.phase === 'forbidden') {
          const authOutcome: RpcCallOutcome = {
            ok: false,
            value: null,
            businessError: null,
            phase: result.phase,
            status: result.status,
            message: result.message,
          };
          this.handleAuthOutcome(authOutcome);
        }
        return;
      }
      const limitsEntry: SessionImageLimits = imageLimitsEntryFor(this.attachmentLimits, sessionId);
      const outcome: UploadOutcome = parseBinaryUploadResponse(
        result.status, result.body, 'image', limitsEntry.limits);
      const uploaded = outcome.image;
      if (outcome.ok && uploaded !== null) {
        this.attachmentDrafts = markDraftUploadReady(this.attachmentDrafts, draftId, {
          receiptId: uploaded.receiptId,
          storedBytes: uploaded.image.bytes,
          name: uploaded.image.name,
          mediaType: uploaded.image.mediaType,
        });
        // No re-upload can be needed after a receipt exists; drop the bytes.
        this.removeAttachmentSource(draftId);
        if (this.historySessionId === sessionId) {
          this.attachmentNotice = '';
        }
        return;
      }
      const reason: string = outcome.reason.length > 0 ? outcome.reason
        : (outcome.code.length > 0 ? outcome.code : 'upload');
      this.attachmentDrafts = markDraftUploadFailed(
        this.attachmentDrafts, draftId, reason,
        outcome.message.length > 0 ? outcome.message : '图片上传失败，请重试或移除。');
      if (result.phase === 'unauthorized' || result.phase === 'forbidden') {
        const authOutcome: RpcCallOutcome = {
          ok: false,
          value: null,
          businessError: null,
          phase: result.phase,
          status: result.status,
          message: result.message,
        };
        this.handleAuthOutcome(authOutcome);
      }
    }).catch((error: Object) => {
      if (this.disposed || !handle.active) {
        return;
      }
      handle.active = false;
      this.removeAttachmentUploadHandle(handle);
      this.attachmentDrafts = markDraftUploadFailed(
        this.attachmentDrafts, draftId, 'transport',
        '图片上传连接异常、回执未知；请点“重新上传”，或移除。');
    });
  }

  /**
   * Open the system document picker for one ordinary file. Cancellation
   * (empty result or a rejected picker promise) creates no draft and no
   * upload; a late result is dropped by the shared pick token/session guard.
   */
  private pickFiles(): void {
    if (this.disposed || this.screen !== 'history' || this.historySessionId.length === 0) {
      return;
    }
    if (this.attachmentPicking || this.attachmentFilePicking) {
      return;
    }
    const sessionId: string = this.historySessionId;
    this.attachmentNotice = '';
    this.attachmentFilePicking = true;
    this.attachmentPickToken += 1;
    const token: number = this.attachmentPickToken;
    const pickerInstance: picker.DocumentViewPicker = new picker.DocumentViewPicker();
    const options: picker.DocumentSelectOptions = new picker.DocumentSelectOptions();
    options.maxSelectNumber = 1;
    pickerInstance.select(options).then((uris: string[]) => {
      if (this.disposed || token !== this.attachmentPickToken
        || this.historySessionId !== sessionId || this.screen !== 'history') {
        return;
      }
      if (uris.length === 0) {
        this.attachmentFilePicking = false;
        return;
      }
      this.acceptPickedFileUris(sessionId, token, uris).catch((error: Object) => {
        if (this.disposed || token !== this.attachmentPickToken
          || this.historySessionId !== sessionId || this.screen !== 'history') {
          return;
        }
        this.attachmentFilePicking = false;
        this.attachmentNotice = '读取所选文件失败；本机未上传这些文件，可重新选择。';
      });
    }).catch((error: Object) => {
      if (this.disposed || token !== this.attachmentPickToken
        || this.historySessionId !== sessionId || this.screen !== 'history') {
        return;
      }
      this.attachmentFilePicking = false;
      this.attachmentNotice = '未选择文件（已取消，或文件选择器不可用）。可重试。';
    });
  }

  /**
   * Read the picked document's exact bytes with async fileIo.read calls into
   * ONE stat.size ArrayBuffer, reusing one fixed-size small read buffer. The
   * local memory-safety budget (NOT a Host admission limit) is checked after
   * stat and before that ArrayBuffer allocation; an over-limit file creates
   * no draft, starts no upload and allocates no large buffer. After every
   * await the dispose/pick-token/session/screen guard runs; a stale read
   * returns safely and its finally still closes the fd without touching the
   * new screen's notice. Zero-byte files are valid, short reads and read
   * errors create no draft. Never logs URIs, names or bytes.
   */
  private async acceptPickedFileUris(sessionId: string, token: number, uris: string[]): Promise<void> {
    let firstProblem: string = '';
    try {
      for (let index: number = 0; index < uris.length; index++) {
        if (this.disposed || token !== this.attachmentPickToken
          || this.historySessionId !== sessionId || this.screen !== 'history') {
          return;
        }
        const uri: string = uris[index];
        const leafName: string = attachmentNameFromUri(uri, '文件');
        const safeName: string = attachmentDisplayName(leafName) === undefined ? '文件' : leafName;
        let file: fileIo.File | null = null;
        let problem: string = '';
        let bytes: Uint8Array | null = null;
        let size: number = 0;
        try {
          file = fileIo.openSync(uri, fileIo.OpenMode.READ_ONLY);
          const stat: fileIo.Stat = fileIo.statSync(file.fd);
          size = stat.size;
          const sizeCheck: AttachmentCheck = validateFileCandidate(size);
          if (!sizeCheck.ok) {
            problem = sizeCheck.message;
          } else {
            // Local memory-safety budget, NOT a Host admission limit. Checked
            // after stat and before any stat.size-sized ArrayBuffer exists.
            const budgetBlock: string = localFileAddBlockReason(this.attachmentDrafts, size);
            if (budgetBlock.length > 0) {
              problem = budgetBlock;
            } else if (size === 0) {
              // A zero-byte file is valid: no read loop or sized buffer needed.
              bytes = new Uint8Array(0);
            } else {
              const buffer: ArrayBuffer = new ArrayBuffer(size);
              const target: Uint8Array = new Uint8Array(buffer);
              const chunk: ArrayBuffer = new ArrayBuffer(LOCAL_FILE_READ_CHUNK_BYTES);
              const chunkBytes: Uint8Array = new Uint8Array(chunk);
              let total: number = 0;
              while (total < size) {
                const remaining: number = size - total;
                const want: number = remaining < LOCAL_FILE_READ_CHUNK_BYTES
                  ? remaining : LOCAL_FILE_READ_CHUNK_BYTES;
                // ReadOptions.offset is relative to the file's current pointer,
                // which advances after every read. Omit it so each chunk
                // continues exactly where the previous async read stopped.
                const got: number = await fileIo.read(file.fd, chunk, { length: want });
                // Every await re-checks ownership before touching state/UI.
                if (this.disposed || token !== this.attachmentPickToken
                  || this.historySessionId !== sessionId || this.screen !== 'history') {
                  return;
                }
                if (got <= 0) {
                  problem = '读取所选文件不完整，已跳过；可重新选择。';
                  break;
                }
                const copy: number = got > want ? want : got;
                target.set(chunkBytes.subarray(0, copy), total);
                total += copy;
              }
              if (problem.length === 0) {
                if (total !== size) {
                  problem = '读取所选文件不完整，已跳过；可重新选择。';
                } else {
                  bytes = target;
                }
              }
            }
          }
        } catch (error) {
          problem = '无法读取所选文件（文件不可访问或读取失败），已跳过；可重新选择。';
        } finally {
          if (file !== null) {
            try {
              fileIo.closeSync(file);
            } catch (error) {
              // Closing a failed read must not replace the user-facing reason.
            }
          }
        }
        if (problem.length > 0 || bytes === null) {
          if (firstProblem.length === 0 && problem.length > 0) {
            firstProblem = problem;
          }
          continue;
        }
        // Re-check the local budget at the actual add point: state can change
        // while async reads yield. If it is now full, drop the read bytes
        // without creating a draft or starting an upload.
        const finalBudgetBlock: string = localFileAddBlockReason(this.attachmentDrafts, size);
        if (finalBudgetBlock.length > 0) {
          if (firstProblem.length === 0) {
            firstProblem = finalBudgetBlock;
          }
          continue;
        }
        const draftId: string = 'file-' + util.generateRandomUUID(false);
        const beforeCount: number = this.attachmentDrafts.drafts.length;
        this.attachmentDrafts = addUploadingDraft(this.attachmentDrafts, {
          id: draftId,
          sessionId: sessionId,
          kind: 'file',
          name: safeName,
          mediaType: '',
          bytes: size,
        });
        if (this.attachmentDrafts.drafts.length === beforeCount) {
          if (firstProblem.length === 0) {
            firstProblem = '无法添加所选文件，请重新选择。';
          }
          continue;
        }
        this.attachmentSources.push({ draftId: draftId, bytes: bytes });
        this.startFileUpload(draftId, sessionId, bytes, safeName);
      }
    } finally {
      if (!this.disposed && token === this.attachmentPickToken
        && this.historySessionId === sessionId && this.screen === 'history') {
        this.attachmentFilePicking = false;
        if (firstProblem.length > 0) {
          this.attachmentNotice = firstProblem;
        }
      }
    }
  }

  /**
   * One verbatim raw upload for a file draft. The path omits mediaType (the
   * Host stores the bytes as an ordinary file, never an image), and the
   * strict `'file'` response parser produces the receipt. Retry is manual
   * only: the original bytes stay in attachmentSources on any failure.
   */
  private startFileUpload(
    draftId: string, sessionId: string, bytes: Uint8Array, name: string,
  ): void {
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null || this.disposed) {
      return;
    }
    const token: NativeHttpCancelToken = new NativeHttpCancelToken();
    const handle: AttachmentUploadHandle = {
      draftId: draftId,
      sessionId: sessionId,
      token: token,
      active: true,
    };
    this.attachmentUploads.push(handle);
    sdk.uploadFileBinary(sessionId, name, bytes, token).then((result: BinaryUploadCallResult) => {
      if (this.disposed || !handle.active) {
        return;
      }
      handle.active = false;
      this.removeAttachmentUploadHandle(handle);
      if (!result.received) {
        this.attachmentDrafts = markDraftUploadFailed(
          this.attachmentDrafts, draftId, 'transport',
          result.message.length > 0 ? result.message : '文件上传失败，请重试或移除。');
        if (result.phase === 'unauthorized' || result.phase === 'forbidden') {
          const authOutcome: RpcCallOutcome = {
            ok: false,
            value: null,
            businessError: null,
            phase: result.phase,
            status: result.status,
            message: result.message,
          };
          this.handleAuthOutcome(authOutcome);
        }
        return;
      }
      const limitsEntry: SessionImageLimits = imageLimitsEntryFor(this.attachmentLimits, sessionId);
      const outcome: UploadOutcome = parseBinaryUploadResponse(
        result.status, result.body, 'file', limitsEntry.limits);
      const uploaded = outcome.file;
      if (outcome.ok && uploaded !== null) {
        this.attachmentDrafts = markDraftUploadReady(this.attachmentDrafts, draftId, {
          receiptId: uploaded.receiptId,
          storedBytes: uploaded.file.bytes,
          name: uploaded.file.name,
        });
        // No re-upload can be needed after a receipt exists; drop the bytes.
        this.removeAttachmentSource(draftId);
        if (this.historySessionId === sessionId) {
          this.attachmentNotice = '';
        }
        return;
      }
      const reason: string = outcome.reason.length > 0 ? outcome.reason
        : (outcome.code.length > 0 ? outcome.code : 'upload');
      this.attachmentDrafts = markDraftUploadFailed(
        this.attachmentDrafts, draftId, reason,
        outcome.message.length > 0 ? outcome.message : '文件上传失败，请重试或移除。');
      if (result.phase === 'unauthorized' || result.phase === 'forbidden') {
        const authOutcome: RpcCallOutcome = {
          ok: false,
          value: null,
          businessError: null,
          phase: result.phase,
          status: result.status,
          message: result.message,
        };
        this.handleAuthOutcome(authOutcome);
      }
    }).catch((error: Object) => {
      if (this.disposed || !handle.active) {
        return;
      }
      handle.active = false;
      this.removeAttachmentUploadHandle(handle);
      this.attachmentDrafts = markDraftUploadFailed(
        this.attachmentDrafts, draftId, 'transport',
        '文件上传连接异常、回执未知；请点“重新上传”，或移除。');
    });
  }

  /** Explicit retry only: upload-failed re-uploads same bytes, never a new card. */
  private retryAttachmentDraft(draftId: string): void {
    const draft: AttachmentDraft | null = findAttachmentDraft(this.attachmentDrafts, draftId);
    if (draft === null || draft.sessionId !== this.historySessionId) {
      return;
    }
    if (draft.status === 'upload-failed') {
      const source: Uint8Array | null = this.attachmentSourceBytes(draftId);
      if (source === null) {
        const sourceMissing: string = draft.kind === 'file'
          ? '原文件数据已不在内存中，请移除后重新选择文件。'
          : '原图数据已不在内存中，请移除后重新选择图片。';
        this.attachmentDrafts = markDraftUploadFailed(
          this.attachmentDrafts, draftId, 'source-missing',
          sourceMissing);
        return;
      }
      const before: AttachmentDraftState = this.attachmentDrafts;
      this.attachmentDrafts = resetUploadFailedDraft(this.attachmentDrafts, draftId);
      if (this.attachmentDrafts === before) {
        return;
      }
      if (draft.kind === 'file') {
        this.startFileUpload(draftId, draft.sessionId, source, draft.name);
      } else {
        this.startImageUpload(draftId, draft.sessionId, source, draft.mediaType, draft.name);
      }
      return;
    }
    if (draft.status === 'send-failed') {
      const before: AttachmentDraftState = this.attachmentDrafts;
      this.attachmentDrafts = resetRejectedDrafts(this.attachmentDrafts, [draftId]);
      if (this.attachmentDrafts !== before) {
        this.attachmentNotice = '已恢复为待发送；请再次点“发送”重试（不会自动发送）。';
      } else {
        this.attachmentNotice = draft.kind === 'file'
          ? '该文件的上传凭据已失效，不能重试发送；请移除后重新选择文件。'
          : '该图片的上传凭据已失效，不能重试发送；请移除后重新选择图片。';
      }
    }
    // uncertain is intentionally not retryable: only remove/reconcile.
  }

  private removeAttachmentDraftById(draftId: string): void {
    const draft: AttachmentDraft | null = findAttachmentDraft(this.attachmentDrafts, draftId);
    if (draft === null || draft.sessionId !== this.historySessionId) {
      return;
    }
    this.deactivateAttachmentUpload(draftId);
    this.removeAttachmentSource(draftId);
    this.attachmentDrafts = removeAttachmentDraft(this.attachmentDrafts, draftId);
    this.attachmentNotice = attachmentUploadRemoveNotice(draft);
  }

  private attachmentSourceBytes(draftId: string): Uint8Array | null {
    for (let index: number = 0; index < this.attachmentSources.length; index++) {
      if (this.attachmentSources[index].draftId === draftId) {
        return this.attachmentSources[index].bytes;
      }
    }
    return null;
  }

  private removeAttachmentSource(draftId: string): void {
    const next: AttachmentUploadSource[] = [];
    for (let index: number = 0; index < this.attachmentSources.length; index++) {
      if (this.attachmentSources[index].draftId !== draftId) {
        next.push(this.attachmentSources[index]);
      }
    }
    this.attachmentSources = next;
  }

  private deactivateAttachmentUpload(draftId: string): void {
    const remaining: AttachmentUploadHandle[] = [];
    for (let index: number = 0; index < this.attachmentUploads.length; index++) {
      const handle: AttachmentUploadHandle = this.attachmentUploads[index];
      if (handle.draftId === draftId) {
        handle.active = false;
        handle.token.cancel();
      } else {
        remaining.push(handle);
      }
    }
    this.attachmentUploads = remaining;
  }

  private removeAttachmentUploadHandle(handle: AttachmentUploadHandle): void {
    const remaining: AttachmentUploadHandle[] = [];
    for (let index: number = 0; index < this.attachmentUploads.length; index++) {
      if (this.attachmentUploads[index] !== handle) {
        remaining.push(this.attachmentUploads[index]);
      }
    }
    this.attachmentUploads = remaining;
  }

  private cancelAllAttachmentUploads(): void {
    for (let index: number = 0; index < this.attachmentUploads.length; index++) {
      const handle: AttachmentUploadHandle = this.attachmentUploads[index];
      handle.active = false;
      handle.token.cancel();
    }
    this.attachmentUploads = [];
  }

  private rememberAttachmentAttempt(sessionId: string, requestId: string, ids: string[]): void {
    const next: AttachmentSendAttempt[] = [];
    for (let index: number = 0; index < this.attachmentAttempts.length; index++) {
      if (this.attachmentAttempts[index].sessionId !== sessionId) {
        next.push(this.attachmentAttempts[index]);
      }
    }
    if (ids.length > 0) {
      next.push({ sessionId: sessionId, requestId: requestId, ids: ids.slice() });
    }
    this.attachmentAttempts = next;
  }

  private takeAttachmentAttempt(sessionId: string, requestId: string): string[] {
    const next: AttachmentSendAttempt[] = [];
    let found: string[] = [];
    for (let index: number = 0; index < this.attachmentAttempts.length; index++) {
      const attempt: AttachmentSendAttempt = this.attachmentAttempts[index];
      if (attempt.sessionId === sessionId && attempt.requestId === requestId) {
        found = attempt.ids;
      } else {
        next.push(attempt);
      }
    }
    this.attachmentAttempts = next;
    return found;
  }

  /** First history page: no throughSeq/beforeSeq; cursor becomes the fixed cut. */
  private loadHistory(): void {
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null || this.disposed) {
      return;
    }
    this.stopConversationFollow();
    this.historyToken += 1;
    const token: number = this.historyToken;
    const sessionId: string = this.historySessionId;
    this.historyLoading = true;
    this.historyLoaded = false;
    this.historyError = '';
    this.historyErrorKind = '';
    this.historyOlderError = '';
    this.historyOlderLoading = false;
    this.historyHasMore = false;
    this.historyPages = 0;
    this.historyEntries = [];
    this.historyRecords = [];
    this.resetChangeCardsForHistoryLoad();
    this.historyThroughSeq = -1;
    this.historyElapsedMs = 0;
    this.resetHistoryCounts();
    this.historyStartedAt = Date.now();
    const query: SessionEventsQuery = {
      sessionId: sessionId,
      beforeSeq: null,
      throughSeq: null,
      maxMessages: HISTORY_PAGE_SIZE,
    };
    sdk.eventsPage(query).then((outcome: RpcCallOutcome) => {
      if (this.disposed || token !== this.historyToken) {
        return;
      }
      this.historyLoading = false;
      this.historyElapsedMs = Date.now() - this.historyStartedAt;
      if (!outcome.ok) {
        this.applyHistoryFailure(outcome);
        hilog.warn(DOMAIN, TAG, 'native history failed: phase=%{public}s status=%{public}d',
          outcome.phase, outcome.status);
        return;
      }
      const page: SessionEventsPage | null = parseSessionEventsPage(outcome.value);
      if (page === null) {
        this.historyErrorKind = 'protocol';
        this.historyError = 'session/events 返回了不符合协议的数据。';
        return;
      }
      this.historyRecords = page.records;
      this.historyThroughSeq = page.cursor;
      this.historyHasMore = page.hasMore;
      this.historyPages = 1;
      this.historyLoaded = true;
      this.applyHistoryView(extractHistoryView(page.records));
      // The reload has replaced the history window under a possibly still
      // mounted ConversationView: tell it to re-apply the preserved reading
      // position (auto-follow bottom / anchor / pending) now.
      this.historyReloadVersion += 1;
      hilog.info(DOMAIN, TAG, 'native history loaded: events=%{public}d pages=1 hasMore=%{public}s elapsedMs=%{public}d',
        page.records.length, String(page.hasMore), this.historyElapsedMs);
      // P2: start the read-only live follow only after the first page loaded.
      this.startConversationFollow(sessionId);
      this.scheduleUserQuestionsProjectionRefresh();
      this.scheduleTimelineRefresh();
    }).catch(() => {
      if (this.disposed || token !== this.historyToken) {
        return;
      }
      this.historyLoading = false;
      this.historyErrorKind = 'exception';
      this.historyError = '读取会话历史时出现未预期的异常，已停止。';
      hilog.warn(DOMAIN, TAG, 'native history rejected');
    });
  }

  /** Older page: throughSeq fixed at the first cursor; beforeSeq = current oldest seq. */
  private loadOlderHistory(): void {
    const sdk: NativeSessionSdk | null = this.sdk;
    if (sdk === null || this.disposed || this.historyLoading || this.historyOlderLoading) {
      return;
    }
    const request: OlderPageRequest | null =
      planOlderPage(this.historyThroughSeq, this.historyRecords, this.historyHasMore, HISTORY_PAGE_SIZE);
    if (request === null) {
      this.historyHasMore = false;
      return;
    }
    const token: number = this.historyToken;
    const sessionId: string = this.historySessionId;
    this.historyOlderLoading = true;
    this.historyOlderError = '';
    const olderStartedAt: number = Date.now();
    const query: SessionEventsQuery = {
      sessionId: sessionId,
      beforeSeq: request.beforeSeq,
      throughSeq: request.throughSeq,
      maxMessages: request.maxMessages,
    };
    sdk.eventsPage(query).then((outcome: RpcCallOutcome) => {
      if (this.disposed || token !== this.historyToken) {
        return;
      }
      this.historyOlderLoading = false;
      if (!outcome.ok) {
        const code: string = outcome.businessError === null ? '' : outcome.businessError.code;
        if (outcome.phase === 'unauthorized' || outcome.phase === 'forbidden') {
          this.handleAuthOutcome(outcome);
          return;
        }
        this.historyOlderError = code.length > 0
          ? '加载更早消息失败：' + code
          : '加载更早消息失败：' + outcome.message;
        return;
      }
      const page: SessionEventsPage | null = parseSessionEventsPage(outcome.value);
      if (page === null) {
        this.historyOlderError = '加载更早消息返回了不符合协议的数据。';
        return;
      }
      const merged = mergeOlderRecords(this.historyRecords, page.records, request.beforeSeq);
      if (!merged.ok) {
        this.historyOlderError = '更早的消息与已加载窗口重叠或乱序，已停止合并（' + merged.problem + '）。';
        this.historyHasMore = false;
        hilog.warn(DOMAIN, TAG, 'native history older page rejected: %{public}s', merged.problem);
        return;
      }
      this.historyRecords = merged.records;
      this.historyPages += 1;
      this.historyElapsedMs += Date.now() - olderStartedAt;
      if (merged.added === 0) {
        this.historyHasMore = false;
        this.historyOlderError = '没有取得更早的消息（空页），已停止翻页。';
      } else {
        this.historyHasMore = page.hasMore;
      }
      if (this.historyHasMore) {
        const next: OlderPageRequest | null =
          planOlderPage(this.historyThroughSeq, this.historyRecords, true, HISTORY_PAGE_SIZE);
        if (next === null) {
          this.historyHasMore = false;
        }
      }
      this.applyHistoryView(extractHistoryView(this.historyRecords));
      this.convTick += 1;
      hilog.info(DOMAIN, TAG, 'native history older: pages=%{public}d events=%{public}d hasMore=%{public}s',
        this.historyPages, this.historyRecords.length, String(this.historyHasMore));
    }).catch(() => {
      if (this.disposed || token !== this.historyToken) {
        return;
      }
      this.historyOlderLoading = false;
      this.historyOlderError = '加载更早消息时出现未预期的异常，已停止；已加载的内容保留。';
      hilog.warn(DOMAIN, TAG, 'native history older rejected');
    });
  }

  private stepValue(step: number): string {
    if (step === 1) {
      if (this.probing && !this.credentialFound) {
        return '校验中…';
      }
      if (!this.credentialFound) {
        return '未找到该地址的凭据';
      }
      return this.credentialPersisted ? '已从受保护存储读取' : '仅本次内存（未持久化）';
    }
    if (step === 2) {
      if (this.headStatus === 0) {
        return this.probing ? '等待中…' : '未完成';
      }
      return `HTTP ${this.headStatus}`;
    }
    if (step === 3) {
      if (this.rpcOk) {
        return `HTTP ${this.rpcStatus} · ${this.sessionCount} 个会话`;
      }
      if (this.errorCode.length > 0) {
        return `业务错误 ${this.errorCode}`;
      }
      if (this.rpcStatus > 0) {
        return `HTTP ${this.rpcStatus}`;
      }
      return this.probing ? '等待中…' : '未完成';
    }
    return '';
  }

  private stepDone(step: number): boolean {
    if (step === 1) {
      return this.credentialFound;
    }
    if (step === 2) {
      return this.headStatus === 200;
    }
    if (step === 3) {
      return this.rpcOk;
    }
    return false;
  }

  @Builder
  IconButton(icon: Resource, label: string, action: () => void) {
    Button({ type: ButtonType.Circle, stateEffect: true }) {
      Image(icon)
        .width(24)
        .height(24)
    }
    .width(44)
    .height(44)
    .padding(0)
    .backgroundColor(Color.Transparent)
    .accessibilityText(label)
    .onClick(action)
  }

  @Builder
  TopBar() {
    Column() {
      Row() {
        this.IconButton($r('app.media.ic_back'), this.screen === 'history' ? '返回会话列表' : '返回连接页', () => {
          if (this.screen === 'history') {
            this.backToList();
          } else {
            this.onBack();
          }
        })

        Column({ space: 1 }) {
          Text(this.screen === 'history' ? '会话历史' : '原生工作台')
            .fontSize(15)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_primary'))
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          Text(this.authority)
            .fontSize(11)
            .fontColor($r('app.color.text_tertiary'))
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
        }
        .layoutWeight(1)
        .alignItems(HorizontalAlign.Center)
        .padding({ left: 4, right: 4 })

        this.IconButton($r('app.media.ic_refresh'), '刷新（只读）', () => {
          this.refreshCurrent();
        })
        this.IconButton($r('app.media.ic_more'), '更多操作', () => {
          this.onOpenSettings();
        })
      }
      .width('100%')
      .constraintSize({ minHeight: 56 })
      .padding({ left: 4, right: 4, top: 4, bottom: 4 })
      .alignItems(VerticalAlign.Center)
      .backgroundColor($r('app.color.glass_fill'))

      Divider()
        .color($r('app.color.divider'))
        .strokeWidth(1)
    }
    .width('100%')
  }

  @Builder
  SecondaryButton(label: string, action: () => void) {
    Button({ type: ButtonType.Capsule, stateEffect: true }) {
      Text(label)
        .fontSize(15)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.text_primary'))
    }
    .width('100%')
    .height(48)
    .padding(0)
    .backgroundColor($r('app.color.glass_fill'))
    .border({ width: 1, color: $r('app.color.glass_hairline') })
    .onClick(action)
  }

  // ---------------------------------------------------------------------------
  // P1-02 adaptive shell components
  // ---------------------------------------------------------------------------

  @Builder
  ShellIconButton(icon: Resource, label: string, action: () => void) {
    Button({ type: ButtonType.Circle, stateEffect: true }) {
      Image(icon)
        .width(TOUCH.icon)
        .height(TOUCH.icon)
    }
    .width(TOUCH.iconButton)
    .height(TOUCH.iconButton)
    .padding(0)
    .backgroundColor(Color.Transparent)
    .accessibilityText(label)
    .onClick(action)
  }

  /**
   * Focusable sidebar row. Active state is read from component state inside
   * this @Builder (not passed as a value parameter), so it stays in sync with
   * `screen`. Focus styling comes from the platform's default focus ring.
   */
  @Builder
  NavRow(key: string, label: string, icon: Resource, a11y: string, action: () => void) {
    Button({ type: ButtonType.Normal, stateEffect: true }) {
      Row({ space: 10 }) {
        Image(icon)
          .width(20)
          .height(20)
          .opacity(this.isNavActive(key) ? 1 : 0.78)
        Text(label)
          .fontSize(TYPE_ROW.size)
          .fontWeight(this.isNavActive(key) ? FontWeight.Medium : FontWeight.Regular)
          .fontColor(this.isNavActive(key) ? $r('app.color.on_brand_tint') : $r('app.color.text_primary'))
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .layoutWeight(1)
        if (this.isNavActive(key)) {
          Circle()
            .width(6)
            .height(6)
            .fill($r('app.color.brand'))
        }
      }
      .width('100%')
      .padding({ left: 12, right: 12 })
      .alignItems(VerticalAlign.Center)
    }
    .width('100%')
    .height(TOUCH.primary)
    .padding(0)
    .backgroundColor(this.isNavActive(key) ? $r('app.color.brand_tint') : Color.Transparent)
    .borderRadius(14)
    .accessibilityText(a11y)
    .onClick(action)
  }

  private sidebarActive(item: SessionSummary): boolean {
    return this.screen === 'history' && this.historySessionId === item.sessionId;
  }

  private sidebarRelativeTime(ms: number): string {
    if (ms <= 0) {
      return '';
    }
    const diff: number = Date.now() - ms;
    if (diff < 60000) {
      return '刚刚';
    }
    if (diff < 3600000) {
      return Math.floor(diff / 60000) + '分钟';
    }
    if (diff < 86400000) {
      return Math.floor(diff / 3600000) + '小时';
    }
    if (diff < 7 * 86400000) {
      return Math.floor(diff / 86400000) + '天';
    }
    return this.formatClock(ms);
  }

  private openSidebarSession(item: SessionSummary, group: SessionBrowserGroup): void {
    if (this.sessionMenuOpen || this.renameOpen || this.archiveOpen || this.archiveBusy
      || this.projectMenuOpen || this.projectAdminBusy || this.projectAdminOpen) {
      return;
    }
    this.closeDrawer();
    this.openHistory(item);
  }

  private openSidebarSessionMenu(item: SessionSummary, group: SessionBrowserGroup): void {
    if (this.renameOpen || this.archiveOpen || this.archiveBusy || this.projectAdminBusy || this.projectAdminOpen) {
      return;
    }
    this.closeDrawer();
    this.openSessionMenu(item, group);
  }

  private newSessionFromSidebar(group: SessionBrowserGroup): void {
    this.closeDrawer();
    if (this.screen !== 'list') {
      this.showScreen('list');
    }
    this.newSessionInGroup(group);
  }

  private clearSidebarSearch(): void {
    this.sessionQuery = '';
    this.sidebarSearchOpen = false;
    this.resetRecentPaging();
    this.ensureSidebarDefaults(true);
  }

  private toggleSidebarSearch(): void {
    this.sidebarSearchOpen = !this.sidebarSearchOpen;
    if (this.sidebarSearchOpen && this.sessionQuery.trim().length > 0) {
      // The query is intentionally kept between openings; re-expand its
      // matched groups so results do not reappear under a collapsed header.
      this.expandSidebarSearchResults();
    }
  }

  @Builder
  SidebarSessionRow(item: SessionSummary, group: SessionBrowserGroup) {
    Row({ space: 6 }) {
      if (item.running) {
        Circle()
          .width(6)
          .height(6)
          .fill($r('app.color.warning'))
      }
      Text(sessionTitleOf(item))
        .fontSize(13)
        .fontWeight(this.sidebarActive(item) ? FontWeight.Medium : FontWeight.Regular)
        .fontColor(this.sidebarActive(item) ? $r('app.color.on_brand_tint') : $r('app.color.text_primary'))
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .layoutWeight(1)
      Text(this.sidebarRelativeTime(item.updatedAt))
        .fontSize(10)
        .fontColor($r('app.color.text_tertiary'))
        .maxLines(1)
    }
    .id('sidebar-session-' + item.sessionId)
    .width('100%')
    .height(40)
    .padding({
      left: 26 + this.workspaceGroupDepth(group) * 12,
      right: 10,
    })
    .backgroundColor(this.sidebarActive(item) ? $r('app.color.brand_tint') : Color.Transparent)
    .borderRadius(10)
    .alignItems(VerticalAlign.Center)
    .opacity(this.archivedIds.includes(item.sessionId) && this.archiveFilter !== 'only' ? 0.58 : 1)
    .accessibilityText(`会话 ${sessionTitleOf(item)}，项目 ${group.name}，${this.archivedIds.includes(item.sessionId) ? '已归档，' : ''}点按打开，长按打开会话操作`)
    .onClick(() => {
      this.openSidebarSession(item, group);
    })
    .gesture(
      LongPressGesture({ repeat: false, duration: 500 })
        .onAction(() => {
          this.openSidebarSessionMenu(item, group);
        })
    )
  }

  @Builder
  SidebarGroupHeader(group: SessionBrowserGroup) {
    Row({ space: 2 }) {
      Row({ space: 5 }) {
        Text(group.collapsed ? '▸' : '▾')
          .fontSize(12)
          .fontColor($r('app.color.text_tertiary'))
        Text(group.name)
          .fontSize(13)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.projectDragActive && isHostProjectGroupKey(group.key)
            && (this.projectDragId === group.workspaceId || this.projectDragTargetId === group.workspaceId)
            ? $r('app.color.brand_text') : $r('app.color.text_secondary'))
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .layoutWeight(1)
        if (this.projectDragActive && this.projectDragId === group.workspaceId) {
          Text('拖动中')
            .fontSize(9)
            .fontColor($r('app.color.warning'))
            .padding({ left: 4, right: 4, top: 1, bottom: 1 })
            .backgroundColor($r('app.color.warning_bg'))
            .borderRadius(6)
        } else if (this.projectDragActive && this.projectDragTargetId === group.workspaceId
          && isHostProjectGroupKey(group.key)) {
          Text('放到这里')
            .fontSize(9)
            .fontColor($r('app.color.brand_text'))
            .padding({ left: 4, right: 4, top: 1, bottom: 1 })
            .backgroundColor($r('app.color.brand_tint'))
            .borderRadius(6)
        }
        if (group.matchedCount > 0) {
          Text(String(group.matchedCount))
            .fontSize(10)
            .fontColor($r('app.color.text_tertiary'))
        }
      }
      .layoutWeight(1)
      .height(40)
      .alignItems(VerticalAlign.Center)
      .backgroundColor(this.projectDragActive && this.projectDragId === group.workspaceId
        ? $r('app.color.warning_bg')
        : (this.projectDragActive && this.projectDragTargetId === group.workspaceId
          ? $r('app.color.brand_tint') : Color.Transparent))
      .borderRadius(10)
      .accessibilityText(`${group.name}，${group.matchedCount} 个会话，点按${group.collapsed ? '展开' : '收起'}；长按后上下拖动可调整项目顺序`)
      .onClick(() => {
        this.toggleProjectCollapsed(group.key);
      })
      .gesture(
        GestureGroup(GestureMode.Sequence,
          LongPressGesture({ repeat: false, duration: 450 })
            .onAction(() => {
              this.beginProjectDrag(group);
            })
            .onActionEnd(() => {
              if (!this.projectPanActive) {
                this.cancelProjectDrag();
              }
            })
            .onActionCancel(() => {
              this.cancelProjectDrag();
            }),
          PanGesture({ fingers: 1, direction: PanDirection.Vertical, distance: 1 })
            .onActionStart((event: GestureEvent) => {
              this.startProjectDragPan(event);
            })
            .onActionUpdate((event: GestureEvent) => {
              this.updateProjectDrag(event);
            })
            .onActionEnd(() => {
              this.finishProjectDrag();
            })
            .onActionCancel(() => {
              this.cancelProjectDrag();
            })
        ).onCancel(() => {
          this.cancelProjectDrag();
        })
      )
      if (!group.isNoProject) {
        Text('＋')
          .id('sidebar-new-session-' + group.key)
          .fontSize(17)
          .fontColor(this.isCreateBlocked() ? $r('app.color.text_disabled') : $r('app.color.brand_text'))
          .width(38)
          .height(40)
          .textAlign(TextAlign.Center)
          .accessibilityText(`在 ${group.name} 新建会话`)
          .enabled(!this.isCreateBlocked())
          .onClick(() => {
            this.newSessionFromSidebar(group);
          })
        if (isHostProjectGroupKey(group.key)) {
          Text('⋯')
            .id('sidebar-project-menu-' + group.workspaceId)
            .fontSize(18)
            .fontColor($r('app.color.text_secondary'))
            .width(36)
            .height(40)
            .textAlign(TextAlign.Center)
            .accessibilityText(`项目 ${group.name} 的操作`)
            .onClick(() => {
              this.openProjectMenu(group);
            })
        }
      }
    }
    .width('100%')
    .padding({ left: 4 + this.workspaceGroupDepth(group) * 12, right: 2 })
    .alignItems(VerticalAlign.Center)
  }

  @Builder
  SidebarWorkspaceBrowser() {
    Column() {
      Row({ space: 2 }) {
        Text('工作区')
          .fontSize(TYPE_CAPTION_SM.size)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_tertiary'))
          .layoutWeight(1)
        Text('搜索')
          .id('sidebar-search-toggle')
          .fontSize(11)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.sidebarSearchOpen || this.sessionQuery.length > 0
            ? $r('app.color.brand_text') : $r('app.color.text_secondary'))
          .height(40)
          .padding({ left: 8, right: 8 })
          .textAlign(TextAlign.Center)
          .backgroundColor(this.sidebarSearchOpen || this.sessionQuery.length > 0
            ? $r('app.color.brand_tint') : Color.Transparent)
          .borderRadius(10)
          .accessibilityText('搜索会话名称')
          .onClick(() => {
            this.toggleSidebarSearch();
          })
        Text('视图')
          .id('sidebar-view-options')
          .fontSize(11)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_secondary'))
          .height(40)
          .padding({ left: 8, right: 8 })
          .textAlign(TextAlign.Center)
          .backgroundColor(Color.Transparent)
          .borderRadius(10)
          .accessibilityText('视图选项：分组、排序与归档筛选')
          .onClick(() => {
            if (this.viewMenuOpen) {
              this.closeViewMenu();
            } else {
              this.openViewMenu();
            }
          })
          .bindPopup(this.viewMenuOpen, {
            builder: this.ViewOptionsPopup,
            placement: Placement.Bottom,
            width: 312,
            targetSpace: 6,
            enableArrow: false,
            mask: true,
            popupColor: Color.Transparent,
            backgroundBlurStyle: BlurStyle.NONE,
            radius: 20,
            autoCancel: true,
            onStateChange: (event: PopupStateChangeParam) => {
              if (!event.isVisible) {
                this.closeViewMenu();
              }
            },
          })
        Text('＋')
          .id('sidebar-add-workspace')
          .fontSize(17)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.canOpenProjectCreate() ? $r('app.color.brand_text') : $r('app.color.text_disabled'))
          .width(36)
          .height(40)
          .textAlign(TextAlign.Center)
          .accessibilityText('添加工作区')
          .enabled(this.canOpenProjectCreate())
          .onClick(() => {
            this.openProjectCreateDialog();
          })
      }
      .width('100%')
      .padding({ left: 16, right: 6, top: 2 })
      .alignItems(VerticalAlign.Center)

      if (this.projectDragHintText().length > 0) {
        Text(this.projectDragHintText())
          .id('sidebar-project-reorder-hint')
          .fontSize(10)
          .fontColor(this.projectDragActive ? $r('app.color.brand_text') : $r('app.color.text_tertiary'))
          .lineHeight(16)
          .maxLines(2)
          .width('100%')
          .padding({ left: 16, right: 12, top: 1, bottom: 3 })
      }

      if (this.sidebarSearchOpen || this.sessionQuery.length > 0) {
        Row({ space: 6 }) {
          TextInput({ text: this.sessionQuery, placeholder: '搜索会话名称' })
            .id('sidebar-session-search')
            .fontSize(13)
            .fontColor($r('app.color.text_primary'))
            .placeholderColor($r('app.color.text_tertiary'))
            .backgroundColor($r('app.color.input_bg'))
            .borderRadius(10)
            .border({ width: 1, color: $r('app.color.glass_hairline') })
            .height(40)
            .layoutWeight(1)
            .onChange((value: string) => {
              this.onSessionQueryChange(value);
            })
          if (this.sessionQuery.length > 0) {
            Text('清除')
              .id('sidebar-session-search-clear')
              .fontSize(11)
              .fontColor($r('app.color.brand_text'))
              .height(40)
              .padding({ left: 8, right: 8 })
              .textAlign(TextAlign.Center)
              .onClick(() => {
                this.clearSidebarSearch();
              })
          }
        }
        .width('100%')
        .padding({ left: 12, right: 8, top: 4, bottom: 2 })
        .alignItems(VerticalAlign.Center)
      }

      Scroll(this.sidebarScroller) {
        Column({ space: 1 }) {
          if (this.listLoading && !this.listLoaded) {
            Text('正在加载会话…')
              .fontSize(12)
              .fontColor($r('app.color.text_secondary'))
              .padding({ left: 12, top: 14, bottom: 14 })
              .width('100%')
          } else if (this.listError.length > 0 && !this.listLoaded) {
            Column({ space: 8 }) {
              Text('会话列表加载失败')
                .fontSize(13)
                .fontWeight(FontWeight.Medium)
                .fontColor($r('app.color.error'))
                .width('100%')
              Text('点按重试')
                .fontSize(12)
                .fontColor($r('app.color.brand_text'))
                .height(40)
                .onClick(() => {
                  this.loadSessions();
                })
            }
            .padding({ left: 12, right: 12, top: 10, bottom: 10 })
            .width('100%')
            .alignItems(HorizontalAlign.Start)
          } else if (this.sessionBrowser().groups.length === 0) {
            Text(this.sessionQuery.length > 0 ? '无匹配会话'
              : (this.archiveFilter === 'only' ? '没有已归档会话'
                : (this.archivedIds.length > 0 && this.archiveFilter === 'hide' ? '没有活跃会话' : '暂无会话')))
              .fontSize(12)
              .fontColor($r('app.color.text_secondary'))
              .padding({ left: 12, top: 14, bottom: 14 })
              .width('100%')
          } else {
            ForEach(this.sessionBrowser().groups, (group: SessionBrowserGroup) => {
              Column({ space: 1 }) {
                if (this.sessionGroupBy !== 'flat') {
                  this.SidebarGroupHeader(group)
                }
                if (!group.collapsed) {
                  if (group.sessions.length === 0) {
                    if (!group.isNoProject) {
                      Text('暂无会话')
                        .fontSize(11)
                        .fontColor($r('app.color.text_tertiary'))
                        .padding({ left: 26 + this.workspaceGroupDepth(group) * 12, top: 4, bottom: 8 })
                        .width('100%')
                    }
                  } else {
                    ForEach(this.sidebarSessionsFor(group), (item: SessionSummary) => {
                      this.SidebarSessionRow(item, group)
                    }, (item: SessionSummary) => this.projectRenderKey(group) + ':' + item.sessionId)
                    if (this.sidebarRemainingCount(group) > 0) {
                      Text('再显示 ' + String(Math.min(SIDEBAR_PAGE_SIZE, this.sidebarRemainingCount(group)))
                        + ' 个 · 还有 ' + String(this.sidebarRemainingCount(group)) + ' 个会话')
                        .id('sidebar-more-' + group.key)
                        .fontSize(11)
                        .fontColor($r('app.color.brand_text'))
                        .height(40)
                        .width('100%')
                        .textAlign(TextAlign.Center)
                        .accessibilityText('再显示更多会话')
                        .onClick(() => {
                          this.showMoreSidebarSessions();
                        })
                    }
                  }
                }
              }
              .id(isHostProjectGroupKey(group.key) ? 'sidebar-project-group-' + group.workspaceId
                : 'sidebar-group-' + group.key)
              .width('100%')
              .alignItems(HorizontalAlign.Start)
              .onAreaChange((oldValue: Area, newValue: Area) => {
                if (isHostProjectGroupKey(group.key)) {
                  this.recordProjectGroupArea(group.workspaceId, newValue);
                }
              })
            }, (group: SessionBrowserGroup) => this.projectRenderKey(group) + ':' + this.sessionGroupBy + ':' + this.sessionOrderBy + ':' + this.archiveFilter)
          }
        }
        .width('100%')
        .padding({ left: 6, right: 6, top: 4, bottom: 12 })
        .alignItems(HorizontalAlign.Start)
      }
      .width('100%')
      .layoutWeight(1)
      .scrollBar(BarState.Off)
      .edgeEffect(EdgeEffect.Spring)
      .align(Alignment.TopStart)
      .enableScrollInteraction(!this.projectDragActive)
    }
    .width('100%')
    .layoutWeight(1)
    .alignItems(HorizontalAlign.Start)
  }

  @Builder
  ShellSidebar() {
    Column() {
      Row({ space: 8 }) {
        Image($r('app.media.brand_mark'))
          .width(24)
          .height(24)
        Text('DSH Remote')
          .fontSize(TYPE_BRAND.size)
          .fontWeight(FontWeight.Bold)
          .fontColor($r('app.color.text_primary'))
          .layoutWeight(1)
        if (!this.shellFixed()) {
          this.ShellIconButton($r('app.media.ic_close'), '关闭导航', () => {
            this.closeDrawer();
          })
        }
      }
      .width('100%')
      .constraintSize({ minHeight: TOUCH.topBar })
      .padding({ left: 16, right: 8, top: 4, bottom: 4 })
      .alignItems(VerticalAlign.Center)

      this.SidebarWorkspaceBrowser()

      Column({ space: 2 }) {
        this.NavRow('tasks', '自动化任务', $r('app.media.ic_clock'), '自动化任务', () => {
          this.showTasks();
        })
        this.NavRow('leave', '离开工作台', $r('app.media.ic_logout'), '离开工作台', () => {
          this.closeDrawer();
          this.onBack();
        })
      }
      .width('100%')
      .padding({ left: 8, right: 8, top: 6, bottom: 2 })
      .alignItems(HorizontalAlign.Start)

      Divider()
        .color($r('app.color.glass_hairline'))
        .strokeWidth(1)
        .margin({ left: 16, right: 16 })
      Row({ space: 6 }) {
        Circle()
          .width(7)
          .height(7)
          .fill(this.phaseColor())
        Text(this.phaseLabel())
          .fontSize(TYPE_CAPTION_SM.size)
          .fontColor(this.phaseColor())
        Text(this.authority)
          .fontSize(TYPE_MICRO.size)
          .fontColor($r('app.color.text_tertiary'))
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .layoutWeight(1)
      }
      .width('100%')
      .padding({ left: 20, right: 20, top: 10, bottom: 10 })
      .alignItems(VerticalAlign.Center)
    }
    .width(this.shellLayout().sidebarWidth)
    .height('100%')
    .backgroundEffect({
      radius: GLASS.radius,
      saturation: GLASS.saturation,
      brightness: GLASS.brightness,
      color: $r('app.color.glass_fill_soft'),
    })
    .linearGradient({
      angle: 148,
      colors: [
        [$r('app.color.ambient_teal'), 0.0],
        [$r('app.color.ambient_transparent'), 0.38],
        [$r('app.color.ambient_transparent'), 0.66],
        [$r('app.color.ambient_iris'), 1.0],
      ],
    })
    .alignItems(HorizontalAlign.Start)
  }

﻿  @Builder
  TaskFilterChip(value: string, label: string) {
    Text(label + ' ' + String(this.taskCountFor(value)))
      .id('task-filter-' + value)
      .fontSize(12)
      .fontWeight(this.tasksFilter === value ? FontWeight.Medium : FontWeight.Regular)
      .fontColor(this.tasksFilter === value ? $r('app.color.on_brand_tint') : $r('app.color.text_secondary'))
      .height(40)
      .padding({ left: 14, right: 14 })
      .textAlign(TextAlign.Center)
      .backgroundColor(this.tasksFilter === value ? $r('app.color.brand_tint') : $r('app.color.input_bg'))
      .borderRadius(20)
      .border({ width: 1, color: this.tasksFilter === value ? $r('app.color.brand_border') : $r('app.color.border') })
      .accessibilityText('筛选任务：' + label + '，' + String(this.taskCountFor(value)) + ' 个'
        + (this.tasksFilter === value ? '，已选中' : ''))
      .onClick(() => {
        this.tasksFilter = value;
      })
  }

  @Builder
  TaskStatusBadge(task: ScheduleTaskView) {
    Text(task.executionActive ? '运行中' : task.statusLabel)
      .fontSize(10)
      .fontWeight(FontWeight.Medium)
      .fontColor(task.executionActive ? $r('app.color.warning') : this.taskStatusColor(task.status))
      .padding({ left: 7, right: 7, top: 3, bottom: 3 })
      .backgroundColor(task.executionActive ? $r('app.color.warning_bg') : this.taskStatusBackground(task.status))
      .borderRadius(6)
  }

  @Builder
  TaskCard(task: ScheduleTaskView) {
    Column({ space: 8 }) {
      Row({ space: 8 }) {
        Text(task.title)
          .fontSize(15)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_primary'))
          .maxLines(2)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .layoutWeight(1)
        this.TaskStatusBadge(task)
      }
      .width('100%')
      .alignItems(VerticalAlign.Top)

      Row({ space: 8 }) {
        Text(task.timingLabel)
          .fontSize(12)
          .fontColor($r('app.color.text_secondary'))
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
        if (task.status === 'active' && task.nextAtLabel.length > 0) {
          Text('下次 ' + task.nextAtLabel)
            .fontSize(12)
            .fontColor($r('app.color.text_secondary'))
        }
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)

      Row({ space: 8 }) {
        Text(task.targetLabel)
          .fontSize(11)
          .fontColor($r('app.color.text_tertiary'))
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .layoutWeight(1)
        Text('查看 ›')
          .fontSize(11)
          .fontColor($r('app.color.brand_text'))
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)
    }
    .id('task-card-' + task.id)
    .width('100%')
    .padding(14)
    .backgroundColor($r('app.color.glass_fill'))
    .borderRadius(SHELL.cardRadius)
    .border({ width: 1, color: $r('app.color.glass_stroke') })
    .alignItems(HorizontalAlign.Start)
    .onClick(() => {
      this.taskDetailId = task.id;
    })
  }

  @Builder
  TaskMetaRow(label: string, value: string) {
    Row({ space: 10 }) {
      Text(label)
        .fontSize(12)
        .fontColor($r('app.color.text_tertiary'))
        .width(68)
      Text(value)
        .fontSize(13)
        .fontColor($r('app.color.text_primary'))
        .lineHeight(19)
        .layoutWeight(1)
    }
    .width('100%')
    .alignItems(VerticalAlign.Top)
  }

  @Builder
  TaskDetailContent(task: ScheduleTaskView) {
    Column({ space: 12 }) {
      Row({ space: 8 }) {
        Text('‹ 返回任务列表')
          .id('task-detail-back')
          .fontSize(13)
          .fontColor($r('app.color.brand_text'))
          .height(40)
          .padding({ left: 4, right: 10 })
          .textAlign(TextAlign.Center)
          .onClick(() => {
            this.taskDetailId = '';
          })
        Blank()
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)

      Row({ space: 8 }) {
        Text(task.title)
          .fontSize(19)
          .fontWeight(FontWeight.Bold)
          .fontColor($r('app.color.text_primary'))
          .lineHeight(26)
          .layoutWeight(1)
        this.TaskStatusBadge(task)
      }
      .width('100%')
      .alignItems(VerticalAlign.Top)

      Column({ space: 8 }) {
        Text('投递内容')
          .fontSize(TYPE_CAPTION_SM.size)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_tertiary'))
          .width('100%')
        Text(task.prompt.length > 0 ? task.prompt : '（空）')
          .fontSize(14)
          .fontColor($r('app.color.text_primary'))
          .lineHeight(22)
          .width('100%')
          .copyOption(CopyOptions.LocalDevice)
      }
      .width('100%')
      .padding(14)
      .backgroundColor($r('app.color.glass_fill'))
      .borderRadius(SHELL.cardRadius)
      .border({ width: 1, color: $r('app.color.glass_stroke') })
      .alignItems(HorizontalAlign.Start)

      Column({ space: 10 }) {
        Text('计划')
          .fontSize(TYPE_CAPTION_SM.size)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_tertiary'))
          .width('100%')
        this.TaskMetaRow('规则', task.timingLabel)
        if (task.status === 'active' && task.nextAtLabel.length > 0) {
          this.TaskMetaRow('下次执行', task.nextAtLabel)
        }
        if (task.createdAtLabel.length > 0) {
          this.TaskMetaRow('创建时间', task.createdAtLabel)
        }
        if (task.lastDeliveryLabel.length > 0) {
          this.TaskMetaRow('最近投递', task.lastDeliveryLabel)
        }
        this.TaskMetaRow('任务 ID', task.id)
      }
      .width('100%')
      .padding(14)
      .backgroundColor($r('app.color.glass_fill'))
      .borderRadius(SHELL.cardRadius)
      .border({ width: 1, color: $r('app.color.glass_stroke') })
      .alignItems(HorizontalAlign.Start)

      Column({ space: 10 }) {
        Text('投递目标')
          .fontSize(TYPE_CAPTION_SM.size)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_tertiary'))
          .width('100%')
        this.TaskMetaRow('方式', task.targetLabel)
        if (task.targetSessionId.length > 0) {
          this.TaskMetaRow('会话', task.targetSessionId)
        }
      }
      .width('100%')
      .padding(14)
      .backgroundColor($r('app.color.glass_fill'))
      .borderRadius(SHELL.cardRadius)
      .border({ width: 1, color: $r('app.color.glass_stroke') })
      .alignItems(HorizontalAlign.Start)

      Text('当前为只读任务视图；创建、暂停、编辑或删除任务请在 DSH Web 的“自动化任务”中操作。')
        .fontSize(11)
        .fontColor($r('app.color.text_tertiary'))
        .lineHeight(17)
        .width('100%')
        .padding({ left: 4, right: 4 })
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }

  @Builder
  TasksScreen() {
    Column({ space: 12 }) {
      if (this.taskDetailId.length > 0 && this.taskById(this.taskDetailId) !== null) {
        this.TaskDetailContent(this.taskDetailForRender())
      } else if (this.tasksLoading || (!this.tasksLoaded && this.tasksError.length === 0)) {
        Column({ space: 10 }) {
          LoadingProgress()
            .width(26)
            .height(26)
            .color($r('app.color.brand'))
          Text('正在读取任务…')
            .fontSize(13)
            .fontColor($r('app.color.text_secondary'))
        }
        .width('100%')
        .padding(28)
        .alignItems(HorizontalAlign.Center)
      } else if (this.tasksError.length > 0 && !this.tasksLoaded) {
        Column({ space: 10 }) {
          Text('任务列表加载失败')
            .fontSize(15)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.error'))
            .width('100%')
          Text(this.tasksError)
            .fontSize(13)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(20)
            .width('100%')
          this.SecondaryButton('重试', () => {
            this.loadTasks();
          })
        }
        .width('100%')
        .padding(16)
        .backgroundColor($r('app.color.error_bg'))
        .borderRadius(20)
        .border({ width: 1, color: $r('app.color.error_border') })
        .alignItems(HorizontalAlign.Start)
      } else {
        Row({ space: 8 }) {
          Text('Host 计划任务')
            .fontSize(13)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_secondary'))
            .layoutWeight(1)
          if (this.tasksFetchedAt > 0) {
            Text('读取于 ' + this.formatClock(this.tasksFetchedAt))
              .fontSize(10)
              .fontColor($r('app.color.text_tertiary'))
          }
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)

        Scroll() {
          Row({ space: 8 }) {
            this.TaskFilterChip('all', '全部')
            this.TaskFilterChip('active', '已开启')
            this.TaskFilterChip('paused', '已暂停')
            this.TaskFilterChip('ended', '已结束')
          }
          .padding({ left: 0, right: 8 })
          .alignItems(VerticalAlign.Center)
        }
        .width('100%')
        .scrollable(ScrollDirection.Horizontal)
        .scrollBar(BarState.Off)
        .edgeEffect(EdgeEffect.Spring)
        .align(Alignment.Start)

        if (this.tasksError.length > 0) {
          Text(this.tasksError)
            .fontSize(12)
            .fontColor($r('app.color.error'))
            .width('100%')
          this.SecondaryButton('重试', () => {
            this.loadTasks();
          })
        }

        if (this.tasks.length === 0) {
          Column({ space: 8 }) {
            Text('还没有自动化任务')
              .fontSize(16)
              .fontWeight(FontWeight.Medium)
              .fontColor($r('app.color.text_primary'))
              .width('100%')
            Text('在电脑端 DSH 的“自动化任务”中创建任务后，这里会显示计划、下次运行与投递内容。')
              .fontSize(13)
              .fontColor($r('app.color.text_secondary'))
              .lineHeight(20)
              .width('100%')
            this.SecondaryButton('刷新任务', () => {
              this.loadTasks();
            })
          }
          .width('100%')
          .padding(18)
          .backgroundColor($r('app.color.glass_fill'))
          .borderRadius(20)
          .border({ width: 1, color: $r('app.color.glass_stroke') })
          .alignItems(HorizontalAlign.Start)
        } else if (this.taskFiltered().length === 0) {
          Text('这个筛选下没有任务')
            .fontSize(13)
            .fontColor($r('app.color.text_secondary'))
            .width('100%')
            .padding({ top: 12, bottom: 12 })
        } else {
          ForEach(this.taskFiltered(), (task: ScheduleTaskView) => {
            this.TaskCard(task)
          }, (task: ScheduleTaskView) => task.id + ':' + task.status + ':' + task.title + ':' + task.nextAtLabel + ':' + String(task.executionActive))
        }
      }
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }


  private rightSidebarWidth(): number {
    const available: number = this.shellWidth - 56;
    return Math.max(280, Math.min(360, available));
  }

  private rightFilesDisplayPath(): string {
    if (this.rightFilesPath.length === 0) {
      return '工作区根目录';
    }
    return '/ ' + this.rightFilesPath.split('/').join(' / ');
  }

  @Builder
  RightSidebarTab(key: string, label: string) {
    Text(label)
      .id('right-tab-' + key)
      .fontSize(12.5)
      .fontWeight(this.rightPaneTab === key ? FontWeight.Medium : FontWeight.Regular)
      .fontColor(this.rightPaneTab === key ? $r('app.color.brand_text') : $r('app.color.text_secondary'))
      .height(34)
      .padding({ left: 11, right: 11 })
      .textAlign(TextAlign.Center)
      .backgroundColor(this.rightPaneTab === key ? $r('app.color.glass_fill_strong') : Color.Transparent)
      .borderRadius(RADIUS.full)
      .accessibilityText((this.rightPaneTab === key ? '当前标签：' : '切换到') + label)
      .onClick(() => {
        this.switchRightPaneTab(key);
      })
  }

  @Builder
  RightFileRow(entry: WorkspaceFileEntry) {
    Row({ space: 8 }) {
      Text(entry.type === 'directory' ? '▸' : (entry.type === 'file' ? '·' : '?'))
        .fontSize(entry.type === 'directory' ? 12 : 16)
        .fontWeight(FontWeight.Medium)
        .fontColor(entry.type === 'directory' ? $r('app.color.text_secondary') : $r('app.color.text_tertiary'))
        .width(16)
        .textAlign(TextAlign.Center)
      Text(entry.name)
        .fontSize(13)
        .fontColor(entry.type === 'directory' ? $r('app.color.text_primary') : $r('app.color.text_secondary'))
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .layoutWeight(1)
      if (entry.type === 'directory') {
        Text('›')
          .fontSize(17)
          .fontColor($r('app.color.text_tertiary'))
      } else if (entry.type === 'file' && entry.size > 0) {
        Text(workspaceFileSizeLabel(entry.size))
          .fontSize(10)
          .fontColor($r('app.color.text_tertiary'))
      } else if (entry.type === 'other') {
        Text('非普通文件')
          .fontSize(10)
          .fontColor($r('app.color.text_tertiary'))
      }
    }
    .id('right-file-' + entry.name)
    .width('100%')
    .height(44)
    .padding({ left: 8, right: 8 })
    .borderRadius(10)
    .alignItems(VerticalAlign.Center)
    .accessibilityText((entry.type === 'directory' ? '目录 ' : '文件 ') + entry.name
      + (entry.type === 'directory' ? '，点按进入' : '，点按预览'))
    .onClick(() => {
      this.openRightFile(entry);
    })
  }

  @Builder
  RightFilesPanel() {
    if (this.rightFilePreviewOpen) {
      Column({ space: 10 }) {
        Row({ space: 8 }) {
          Text(this.rightFilePreviewReturn === 'changes' ? '‹ 改动详情' : '‹ 文件列表')
            .id('right-file-back')
            .fontSize(12)
            .fontColor($r('app.color.brand_text'))
            .height(40)
            .padding({ left: 4, right: 10 })
            .textAlign(TextAlign.Center)
            .onClick(() => {
              this.resetRightFilePreview();
            })
          Blank()
          Text('刷新')
            .id('right-file-preview-refresh')
            .fontSize(12)
            .fontColor($r('app.color.text_secondary'))
            .height(40)
            .padding({ left: 10, right: 4 })
            .onClick(() => {
              if (!this.rightFilePreviewLoading) {
                this.loadRightFilePage(this.rightFilePreviewPath, 1, false);
              }
            })
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)

        Text(this.rightFilePreviewPath)
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_primary'))
          .width('100%')
          .maxLines(2)
          .textOverflow({ overflow: TextOverflow.Ellipsis })

        if (this.rightFilePreviewLoading) {
          Column({ space: 8 }) {
            LoadingProgress()
              .width(24)
              .height(24)
              .color($r('app.color.brand'))
            Text('正在读取文件…')
              .fontSize(12)
              .fontColor($r('app.color.text_secondary'))
          }
          .width('100%')
          .padding({ top: 24, bottom: 24 })
          .alignItems(HorizontalAlign.Center)
        } else {
          if (this.rightFilePreviewError.length > 0) {
            Column({ space: 6 }) {
              Text(this.rightFilePreviewError)
                .fontSize(12)
                .fontColor($r('app.color.error'))
                .lineHeight(18)
                .width('100%')
              Text('重试')
                .fontSize(12)
                .fontColor($r('app.color.brand_text'))
                .height(40)
                .onClick(() => {
                  this.loadRightFilePage(this.rightFilePreviewPath, 1, false);
                })
            }
            .width('100%')
            .padding(10)
            .backgroundColor($r('app.color.error_bg'))
            .borderRadius(10)
            .border({ width: 1, color: $r('app.color.error_border') })
            .alignItems(HorizontalAlign.Start)
          }

          if (this.rightFilePreviewText.length > 0) {
            Row({ space: 8 }) {
              Text('共 ' + String(this.rightFilePreviewLines) + ' 行'
                + (this.rightFilePreviewBytes > 0 ? ' · ' + workspaceFileSizeLabel(this.rightFilePreviewBytes) : ''))
                .fontSize(10)
                .fontColor($r('app.color.text_tertiary'))
                .layoutWeight(1)
              Text(this.rightFilePreviewEof ? '已到末尾' : '还有更多')
                .fontSize(10)
                .fontColor($r('app.color.text_tertiary'))
            }
            .width('100%')
            .alignItems(VerticalAlign.Center)

            if (this.rightFilePreviewEof && isMarkdownPreviewPath(this.rightFilePreviewPath)) {
              Column() {
                MarkdownView({
                  blocks: parseMarkdown(this.rightFilePreviewText, { streaming: false }),
                  streaming: false,
                  blockScope: 'right-file-preview',
                })
              }
              .id('right-file-markdown-preview')
              .width('100%')
              .alignItems(HorizontalAlign.Start)
            } else {
              Text(this.rightFilePreviewText)
                .fontSize(11.5)
                .lineHeight(18)
                .fontFamily('monospace')
                .fontColor($r('app.color.text_primary'))
                .width('100%')
                .copyOption(CopyOptions.LocalDevice)
            }
          } else if (this.rightFilePreviewError.length === 0) {
            Text('（空文件）')
              .fontSize(12)
              .fontColor($r('app.color.text_secondary'))
              .width('100%')
          }

          if (!this.rightFilePreviewEof && this.rightFilePreviewText.length > 0) {
            Text(this.rightFilePreviewMoreLoading ? '正在加载更多…' : '加载更多')
              .id('right-file-load-more')
              .fontSize(12)
              .fontWeight(FontWeight.Medium)
              .fontColor($r('app.color.brand_text'))
              .height(40)
              .padding({ left: 12, right: 12 })
              .textAlign(TextAlign.Center)
              .backgroundColor($r('app.color.brand_tint'))
              .borderRadius(14)
              .enabled(!this.rightFilePreviewMoreLoading)
              .onClick(() => {
                this.rightFileLoadMore();
              })
          }

          if (this.rightFilePreviewAbs.length > 0) {
            Text(this.rightFilePreviewAbs)
              .fontSize(9.5)
              .fontColor($r('app.color.text_tertiary'))
              .lineHeight(15)
              .width('100%')
              .maxLines(3)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
          }
        }
      }
      .width('100%')
      .alignItems(HorizontalAlign.Start)
    } else {
      Column({ space: 10 }) {
        Row({ space: 6 }) {
          Text(this.rightFilesDisplayPath())
            .id('right-files-path')
            .fontSize(11)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(17)
            .maxLines(2)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .layoutWeight(1)
          Text('上级')
            .id('right-files-up')
            .fontSize(12)
            .fontColor(this.rightFilesPath.length > 0 ? $r('app.color.brand_text') : $r('app.color.text_disabled'))
            .height(40)
            .padding({ left: 8, right: 8 })
            .textAlign(TextAlign.Center)
            .enabled(this.rightFilesPath.length > 0 && !this.rightFilesLoading)
            .onClick(() => {
              this.rightFilesGoUp();
            })
          Text('刷新')
            .id('right-files-refresh')
            .fontSize(12)
            .fontColor($r('app.color.text_secondary'))
            .height(40)
            .padding({ left: 8, right: 4 })
            .textAlign(TextAlign.Center)
            .onClick(() => {
              if (!this.rightFilesLoading) {
                this.loadRightFiles(this.rightFilesPath);
              }
            })
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)

        if (this.rightFilesLoading) {
          Column({ space: 8 }) {
            LoadingProgress()
              .width(24)
              .height(24)
              .color($r('app.color.brand'))
            Text('正在读取文件…')
              .fontSize(12)
              .fontColor($r('app.color.text_secondary'))
          }
          .width('100%')
          .padding({ top: 24, bottom: 24 })
          .alignItems(HorizontalAlign.Center)
        } else if (this.rightFilesError.length > 0) {
          Column({ space: 8 }) {
            Text('文件列表加载失败')
              .fontSize(13)
              .fontWeight(FontWeight.Medium)
              .fontColor($r('app.color.error'))
              .width('100%')
            Text(this.rightFilesError)
              .fontSize(12)
              .fontColor($r('app.color.text_secondary'))
              .lineHeight(18)
              .width('100%')
            Text('重试')
              .fontSize(12)
              .fontWeight(FontWeight.Medium)
              .fontColor($r('app.color.brand_text'))
              .height(40)
              .padding({ left: 12, right: 12 })
              .textAlign(TextAlign.Center)
              .backgroundColor($r('app.color.brand_tint'))
              .borderRadius(14)
              .onClick(() => {
                this.loadRightFiles(this.rightFilesPath);
              })
          }
          .width('100%')
          .padding(12)
          .backgroundColor($r('app.color.error_bg'))
          .borderRadius(14)
          .border({ width: 1, color: $r('app.color.error_border') })
          .alignItems(HorizontalAlign.Start)
        } else if (this.rightFilesLoaded) {
          if (this.rightFiles.length === 0) {
            Text('这个目录是空的')
              .fontSize(12)
              .fontColor($r('app.color.text_secondary'))
              .width('100%')
              .padding({ top: 12, bottom: 12 })
          } else {
            ForEach(this.rightFiles, (entry: WorkspaceFileEntry) => {
              this.RightFileRow(entry)
            }, (entry: WorkspaceFileEntry) => entry.name + ':' + entry.type + ':' + String(entry.size))
          }
          if (this.rightFilesTruncated) {
            Text('目录内容较多，Host 只返回了前一部分。')
              .fontSize(10)
              .fontColor($r('app.color.text_tertiary'))
              .lineHeight(16)
              .width('100%')
          }
          Text('只读浏览 · 文件来自当前会话的工作区目录')
            .fontSize(10)
            .fontColor($r('app.color.text_tertiary'))
            .width('100%')
            .padding({ top: 6, bottom: 4 })
        }
      }
      .width('100%')
      .alignItems(HorizontalAlign.Start)
    }
  }

  @Builder
  RightChangeOverviewRow(card: WorkspaceChangeCard) {
    Column({ space: 6 }) {
      if (card.status === 'loading') {
        Row({ space: 8 }) {
          LoadingProgress()
            .width(16)
            .height(16)
            .color($r('app.color.brand'))
          Text('正在读取第 ' + String(card.turn) + ' 轮改动…')
            .fontSize(12)
            .fontColor($r('app.color.text_secondary'))
            .layoutWeight(1)
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)
      } else if (card.status === 'error') {
        Text('第 ' + String(card.turn) + ' 轮改动读取失败')
          .fontSize(13)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.error'))
          .width('100%')
        Text(card.error === undefined ? '读取改动摘要失败，请重试。' : card.error)
          .fontSize(11)
          .fontColor($r('app.color.text_secondary'))
          .lineHeight(17)
          .width('100%')
        Text('重试')
          .id('right-change-retry-' + card.seq)
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.brand_text'))
          .height(36)
          .padding({ left: 12, right: 12 })
          .textAlign(TextAlign.Center)
          .backgroundColor($r('app.color.brand_tint'))
          .borderRadius(10)
          .onClick(() => {
            this.retryChangeCard(card.seq);
          })
      } else if (card.status === 'ready' && card.summary !== undefined) {
        Row({ space: 8 }) {
          Column({ space: 2 }) {
            Text('第 ' + String(card.turn) + ' 轮改动')
              .fontSize(13)
              .fontWeight(FontWeight.Medium)
              .fontColor($r('app.color.text_primary'))
              .width('100%')
            Text(this.rightChangeFileCountText(card))
              .fontSize(11)
              .fontColor($r('app.color.text_secondary'))
              .width('100%')
          }
          .layoutWeight(1)
          .alignItems(HorizontalAlign.Start)
          Text(addedCountLabel(card.summary.added))
            .fontSize(11)
            .fontColor($r('app.color.brand_text'))
          Text(deletedCountLabel(card.summary.deleted))
            .fontSize(11)
            .fontColor($r('app.color.error'))
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)
        Text(this.rightChangeOverviewDetail(card))
          .fontSize(11)
          .fontColor($r('app.color.text_secondary'))
          .maxLines(2)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .width('100%')
        Text('查看逐文件 diff 与原文件预览 ›')
          .fontSize(11)
          .fontColor($r('app.color.brand_text'))
          .width('100%')
      }
    }
    .id('right-change-card-' + card.seq)
    .width('100%')
    .padding(10)
    .backgroundColor($r('app.color.input_bg'))
    .borderRadius(14)
    .border({ width: 1, color: $r('app.color.glass_stroke') })
    .alignItems(HorizontalAlign.Start)
    .onClick(() => {
      if (card.status === 'ready' && card.summary !== undefined && card.summary.files.length > 0) {
        this.openChangeReview(card.seq, 0);
      }
    })
  }

  @Builder
  RightChangeOverview() {
    Column({ space: 8 }) {
      Text('按轮次汇总 Host 记录的已编辑文件。点开可查看逐文件 diff 与当前原文件预览；记录仅在 Host 会话存活期间可读。')
        .fontSize(11)
        .fontColor($r('app.color.text_tertiary'))
        .lineHeight(17)
        .width('100%')
      if (this.rightChangeCardsForList().length === 0) {
        Text('本会话还没有已编辑文件记录。完成一轮修改后，Host 会在这里汇总改动。')
          .fontSize(12)
          .fontColor($r('app.color.text_secondary'))
          .lineHeight(19)
          .width('100%')
          .padding(12)
          .backgroundColor($r('app.color.input_bg'))
          .borderRadius(14)
      } else {
        ForEach(this.rightChangeCardsForList(), (card: WorkspaceChangeCard) => {
          this.RightChangeOverviewRow(card)
        }, (card: WorkspaceChangeCard) => this.rightChangeOverviewKey(card))
      }
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }

  @Builder
  RightChangeFileRow(file: WorkspaceChangedFile, index: number) {
    Row({ space: 6 }) {
      Text(this.rightChangeShortName(file))
        .fontSize(11.5)
        .fontWeight(this.rightChangeFileIndex === index ? FontWeight.Medium : FontWeight.Regular)
        .fontColor(this.rightChangeFileIndex === index
          ? $r('app.color.on_brand_tint') : $r('app.color.text_primary'))
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .constraintSize({ maxWidth: 150 })
      if (file.binary === true) {
        Text('二进制')
          .fontSize(9)
          .fontColor($r('app.color.text_tertiary'))
      } else if (file.oversized === true) {
        Text('过大')
          .fontSize(9)
          .fontColor($r('app.color.text_tertiary'))
      } else {
        Text(addedCountLabel(file.added))
          .fontSize(10)
          .fontColor($r('app.color.brand_text'))
        Text(deletedCountLabel(file.deleted))
          .fontSize(10)
          .fontColor($r('app.color.error'))
      }
    }
    .id('right-change-file-' + String(index))
    .height(36)
    .padding({ left: 10, right: 10 })
    .backgroundColor(this.rightChangeFileIndex === index
      ? $r('app.color.brand_tint') : $r('app.color.input_bg'))
    .borderRadius(20)
    .border({
      width: 1,
      color: this.rightChangeFileIndex === index ? $r('app.color.brand_border') : $r('app.color.border'),
    })
    .alignItems(VerticalAlign.Center)
    .onClick(() => {
      this.rightChangeSelectFile(index);
    })
  }

  @Builder
  RightChangeHunk(hunk: WorkspaceDiffHunk, hunkIndex: number) {
    Column({ space: 0 }) {
      Text(diffHunkHeader(hunk))
        .fontSize(10)
        .fontFamily('monospace')
        .fontColor($r('app.color.text_tertiary'))
        .width('100%')
        .padding({ left: 4, right: 4, top: 4, bottom: 3 })
      ForEach(hunk.lines, (line: string, lineIndex: number) => {
        Row({ space: 2 }) {
          Text(diffLineTone(line) === 'add' ? '+' : (diffLineTone(line) === 'del' ? '-' : ' '))
            .fontSize(10.5)
            .lineHeight(17)
            .fontFamily('monospace')
            .fontColor(diffLineTone(line) === 'add' ? $r('app.color.brand_text')
              : (diffLineTone(line) === 'del' ? $r('app.color.error') : $r('app.color.text_tertiary')))
            .width(10)
          Text(diffLineText(line).length > 0 ? diffLineText(line) : ' ')
            .fontSize(10.5)
            .lineHeight(17)
            .fontFamily('monospace')
            .fontColor(diffLineTone(line) === 'add' ? $r('app.color.brand_text')
              : (diffLineTone(line) === 'del' ? $r('app.color.error') : $r('app.color.text_primary')))
            .layoutWeight(1)
            .copyOption(CopyOptions.LocalDevice)
        }
        .width('100%')
        .padding({ left: 4, right: 4 })
        .backgroundColor(diffLineTone(line) === 'add' ? $r('app.color.brand_tint')
          : (diffLineTone(line) === 'del' ? $r('app.color.error_bg') : Color.Transparent))
        .alignItems(VerticalAlign.Top)
      }, (line: string, lineIndex: number) => String(hunkIndex) + ':' + String(lineIndex) + ':' + line)
    }
    .width('100%')
    .backgroundColor($r('app.color.input_bg'))
    .borderRadius(10)
    .border({ width: 1, color: $r('app.color.glass_hairline') })
    .alignItems(HorizontalAlign.Start)
  }

  @Builder
  RightChangeDiffBody() {
    Column({ space: 8 }) {
      if (this.rightChangeDiff !== null) {
        Row({ space: 6 }) {
          Text(this.rightChangeDiffTitle())
            .fontSize(13)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_primary'))
            .layoutWeight(1)
          Text(this.rightChangeDiffAddedText())
            .fontSize(11)
            .fontColor($r('app.color.brand_text'))
          Text(this.rightChangeDiffDeletedText())
            .fontSize(11)
            .fontColor($r('app.color.error'))
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)

        if (this.rightChangeDiffNote().length > 0 && this.rightChangeDiffIsText()) {
          Text(this.rightChangeDiffNote())
            .fontSize(11)
            .fontColor($r('app.color.text_secondary'))
            .width('100%')
        }
        if (this.rightChangeDiffCoarseNote().length > 0) {
          Text(this.rightChangeDiffCoarseNote())
            .fontSize(11)
            .fontColor($r('app.color.warning'))
            .lineHeight(17)
            .width('100%')
            .padding(8)
            .backgroundColor($r('app.color.warning_bg'))
            .borderRadius(10)
        }
        if (this.rightChangeDiffKind() === 'binary') {
          Text('二进制文件不提供行级对比；可在文件列表里尝试其他文本文件。')
            .fontSize(11)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(17)
            .width('100%')
        } else if (this.rightChangeDiffKind() === 'oversized') {
          Text('文件超过 Host 的改动对比读取上限，仅显示摘要。')
            .fontSize(11)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(17)
            .width('100%')
        } else {
          if (this.canPreviewDiffFile()) {
            Text('预览当前原文件 ›')
              .id('right-change-preview-file')
              .fontSize(12)
              .fontWeight(FontWeight.Medium)
              .fontColor($r('app.color.brand_text'))
              .height(36)
              .padding({ left: 12, right: 12 })
              .textAlign(TextAlign.Center)
              .backgroundColor($r('app.color.brand_tint'))
              .borderRadius(10)
              .border({ width: 1, color: $r('app.color.brand_border') })
              .onClick(() => {
                this.openRightChangePreview();
              })
          } else if (this.rightChangeDiffFileDeleted()) {
            Text('该文件在本轮结束时已删除，无法预览当前原文件。')
              .fontSize(11)
              .fontColor($r('app.color.text_tertiary'))
              .width('100%')
          }
          if (this.rightChangeDiffHunks().length === 0) {
            Text('两侧内容相同，没有可显示的行差异。')
              .fontSize(12)
              .fontColor($r('app.color.text_secondary'))
              .lineHeight(18)
              .width('100%')
              .padding(10)
              .backgroundColor($r('app.color.input_bg'))
              .borderRadius(10)
          } else {
            ForEach(this.rightChangeDiffHunks(), (hunk: WorkspaceDiffHunk, hunkIndex: number) => {
              this.RightChangeHunk(hunk, hunkIndex)
            }, (hunk: WorkspaceDiffHunk, hunkIndex: number) => String(this.rightChangeSeq) + ':'
              + String(this.rightChangeFileIndex) + ':' + String(hunkIndex) + ':'
              + String(hunk.oldStart) + ':' + String(hunk.lines.length))
          }
        }
      }
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }

  @Builder
  RightChangesDetail() {
    Column({ space: 8 }) {
      Row({ space: 8 }) {
        Text('‹ 全部改动')
          .id('right-change-back')
          .fontSize(12)
          .fontColor($r('app.color.brand_text'))
          .height(40)
          .padding({ left: 4, right: 10 })
          .textAlign(TextAlign.Center)
          .onClick(() => {
            this.rightChangeBackToOverview();
          })
        Blank()
        Text('刷新')
          .id('right-change-diff-refresh')
          .fontSize(12)
          .fontColor($r('app.color.text_secondary'))
          .height(40)
          .padding({ left: 10, right: 4 })
          .onClick(() => {
            if (!this.rightChangeDiffLoading) {
              this.retryRightChangeDiff();
            }
          })
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)

      if (this.rightChangeSummary() !== null) {
        Text(this.rightChangeDetailTitle())
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_primary'))
          .width('100%')
        Text(this.rightChangeCurrentFileLabel())
          .id('right-change-current-file')
          .fontSize(11)
          .fontColor($r('app.color.text_secondary'))
          .lineHeight(17)
          .width('100%')
          .maxLines(3)
          .textOverflow({ overflow: TextOverflow.Ellipsis })

        Text('本轮 ' + String(this.rightChangeFiles().length) + ' 个文件 · 左右滑动切换')
          .fontSize(10)
          .fontColor($r('app.color.text_tertiary'))
          .width('100%')

        Scroll() {
          Row({ space: 6 }) {
          ForEach(this.rightChangeFiles(), (file: WorkspaceChangedFile, index: number) => {
            this.RightChangeFileRow(file, index)
          }, (file: WorkspaceChangedFile, index: number) => String(index) + ':' + file.path + ':'
            + String(file.added) + ':' + String(file.deleted) + ':' + String(this.rightChangeFileIndex))
          }
          .alignItems(VerticalAlign.Center)
        }
        .id('right-change-file-list')
        .scrollable(ScrollDirection.Horizontal)
        .width('100%')
        .height(40)
        .scrollBar(BarState.Off)
        .edgeEffect(EdgeEffect.Spring)

        Divider()
          .color($r('app.color.divider'))
          .strokeWidth(1)

        if (this.rightChangeDiffLoading) {
          Column({ space: 8 }) {
            LoadingProgress()
              .width(24)
              .height(24)
              .color($r('app.color.brand'))
            Text('正在读取这个文件的改动…')
              .fontSize(12)
              .fontColor($r('app.color.text_secondary'))
          }
          .width('100%')
          .padding({ top: 20, bottom: 20 })
          .alignItems(HorizontalAlign.Center)
        } else if (this.rightChangeDiffError.length > 0) {
          Column({ space: 6 }) {
            Text(this.rightChangeDiffError)
              .fontSize(12)
              .fontColor($r('app.color.error'))
              .lineHeight(18)
              .width('100%')
            Text(this.rightChangeDiffMissing ? '返回全部改动' : '重试')
              .fontSize(12)
              .fontWeight(FontWeight.Medium)
              .fontColor($r('app.color.brand_text'))
              .height(36)
              .padding({ left: 12, right: 12 })
              .textAlign(TextAlign.Center)
              .backgroundColor($r('app.color.brand_tint'))
              .borderRadius(10)
              .onClick(() => {
                if (this.rightChangeDiffMissing) {
                  this.rightChangeBackToOverview();
                } else {
                  this.retryRightChangeDiff();
                }
              })
          }
          .width('100%')
          .padding(10)
          .backgroundColor($r('app.color.error_bg'))
          .borderRadius(10)
          .border({ width: 1, color: $r('app.color.error_border') })
          .alignItems(HorizontalAlign.Start)
        } else if (this.rightChangeDiff !== null) {
          this.RightChangeDiffBody()
        }
      } else {
        Text('这份改动记录已不可用（Host 会话可能已结束或记录已过期）。')
          .fontSize(12)
          .fontColor($r('app.color.text_secondary'))
          .lineHeight(18)
          .width('100%')
        Text('返回全部改动')
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.brand_text'))
          .height(36)
          .padding({ left: 12, right: 12 })
          .textAlign(TextAlign.Center)
          .backgroundColor($r('app.color.brand_tint'))
          .borderRadius(10)
          .onClick(() => {
            this.rightChangeBackToOverview();
          })
      }
    }
    .id('right-changes-detail')
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }

  @Builder
  RightChangesPanel() {
    if (this.rightFilePreviewOpen && this.rightFilePreviewReturn === 'changes') {
      this.RightFilesPanel()
    } else if (this.rightChangeSeq >= 0) {
      this.RightChangesDetail()
    } else {
      this.RightChangeOverview()
    }
  }

  @Builder
  TimelineInnerTab(tab: string) {
    Column({ space: 5 }) {
      // Read the dynamic count inside the builder: @Builder primitive
      // parameters are passed by value and would stay stale after a reload.
      Text(tab === 'reports' ? '时间脉络 ' + String(this.timelineVisibleReportCount()) : '任务')
        .fontSize(14)
        .fontWeight(this.timelineTab === tab ? FontWeight.Bold : FontWeight.Medium)
        .fontColor(this.timelineTab === tab ? $r('app.color.text_primary') : $r('app.color.text_secondary'))
      Row()
        .width(20)
        .height(2)
        .borderRadius(1)
        .backgroundColor(this.timelineTab === tab ? $r('app.color.brand') : Color.Transparent)
    }
    .id('timeline-tab-' + tab)
    .padding({ top: 8, bottom: 2 })
    .alignItems(HorizontalAlign.Center)
    .accessibilityText((this.timelineTab === tab ? '当前：' : '切换到')
      + (tab === 'reports' ? '时间脉络 ' + String(this.timelineVisibleReportCount()) : '任务'))
    .onClick(() => {
      this.switchTimelineTab(tab);
    })
  }

  @Builder
  TimelineFilterChip(scope: string) {
    Text(scope === 'all'
      ? '全部 ' + String(this.timelineCurrentLeaves().length)
      : '进行中 ' + String(this.timelineActiveLeafCount()))
      .id('timeline-filter-' + scope)
      .fontSize(11)
      .fontWeight(this.timelineFilter === scope ? FontWeight.Medium : FontWeight.Regular)
      .fontColor(this.timelineFilter === scope ? $r('app.color.on_brand_tint') : $r('app.color.text_secondary'))
      .height(36)
      .padding({ left: 12, right: 12 })
      .textAlign(TextAlign.Center)
      .backgroundColor(this.timelineFilter === scope ? $r('app.color.brand_tint') : $r('app.color.input_bg'))
      .borderRadius(20)
      .border({
        width: 1,
        color: this.timelineFilter === scope ? $r('app.color.brand_border') : $r('app.color.border'),
      })
      .onClick(() => {
        this.setTimelineFilter(scope);
      })
  }

  @Builder
  TimelineTaskIcon(task: TimelineTask) {
    Row() {
      if (task.status === 'done') {
        Text('✓')
          .fontSize(13)
          .fontWeight(FontWeight.Bold)
          .fontColor($r('app.color.brand_text'))
      } else if (task.status === 'active') {
        Row()
          .width(13)
          .height(13)
          .borderRadius(3)
          .border({ width: 1.5, color: $r('app.color.brand') })
      } else if (task.status === 'blocked') {
        Text('!')
          .fontSize(13)
          .fontWeight(FontWeight.Bold)
          .fontColor($r('app.color.error'))
      } else if (task.status === 'paused') {
        Text('Ⅱ')
          .fontSize(11)
          .fontWeight(FontWeight.Bold)
          .fontColor($r('app.color.warning'))
      } else {
        Circle()
          .width(6)
          .height(6)
          .fill($r('app.color.text_tertiary'))
      }
    }
    .width(20)
    .height(20)
    .justifyContent(FlexAlign.Center)
    .alignItems(VerticalAlign.Center)
  }

  @Builder
  TimelineTaskRow(task: TimelineTask) {
    Column() {
      Row({ space: 8 }) {
        this.TimelineTaskIcon(task)
        Text(task.title)
          .fontSize(13)
          .fontWeight(task.status === 'active' ? FontWeight.Medium : FontWeight.Regular)
          .fontColor(task.status === 'done' || task.status === 'retired'
            ? $r('app.color.text_secondary') : $r('app.color.text_primary'))
          .maxLines(2)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .layoutWeight(1)
        if (this.timelineTaskProgressLabel(task).length > 0) {
          Text(this.timelineTaskProgressLabel(task))
            .fontSize(10)
            .fontColor($r('app.color.text_tertiary'))
        }
      }
      .id('timeline-task-' + task.id)
      .width('100%')
      .constraintSize({ minHeight: 48 })
      .padding({ top: 8, bottom: 8 })
      .alignItems(VerticalAlign.Center)
      .accessibilityText('子任务：' + task.title + '，' + timelineStatusLabel(task.status))
      .onClick(() => {
        this.toggleTimelineTask(task.id);
      })

      if (this.timelineExpandedTaskId === task.id) {
        Column({ space: 5 }) {
          if (task.description.length > 0) {
            Text(task.description)
              .fontSize(12)
              .fontColor($r('app.color.text_primary'))
              .lineHeight(18)
              .width('100%')
          }
          if (task.note.length > 0) {
            Text('进展：' + task.note)
              .fontSize(12)
              .fontColor($r('app.color.text_secondary'))
              .lineHeight(18)
              .width('100%')
          }
          Text('状态：' + timelineStatusLabel(task.status)
            + ' · 进度 ' + String(task.doneDone) + '/' + String(task.doneTotal)
            + ' · 权重 ' + this.timelineTaskWeightLabel(task))
            .fontSize(11)
            .fontColor($r('app.color.text_secondary'))
            .width('100%')
          if (task.updatedAt > 0) {
            Text('更新于 ' + this.timelineTaskUpdatedLabel(task))
              .fontSize(10)
              .fontColor($r('app.color.text_tertiary'))
              .width('100%')
          }
          if (task.details.length > 0) {
            Text(task.details)
              .fontSize(11)
              .fontColor($r('app.color.text_secondary'))
              .lineHeight(17)
              .width('100%')
          }
        }
        .width('100%')
        .padding({ left: 28, right: 4, bottom: 10 })
        .alignItems(HorizontalAlign.Start)
      }

      Divider()
        .color($r('app.color.divider'))
        .strokeWidth(1)
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }

  @Builder
  TimelineReportCard(report: TimelineReport) {
    Column({ space: 6 }) {
      Row({ space: 8 }) {
        Text(timelineReportRangeLabel(report.start, report.end))
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_primary'))
          .layoutWeight(1)
        Text(timelineReportLevelLabel(report.level))
          .fontSize(10)
          .fontColor($r('app.color.text_secondary'))
          .padding({ left: 6, right: 6, top: 2, bottom: 2 })
          .backgroundColor($r('app.color.input_bg'))
          .borderRadius(10)
        Text(this.timelineExpandedReportId === report.id ? '收起' : '展开')
          .fontSize(10)
          .fontColor($r('app.color.brand_text'))
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)

      if (report.progress.length > 0) {
        Text(timelineBulletText(report.progress))
          .fontSize(12)
          .fontColor($r('app.color.text_primary'))
          .lineHeight(19)
          .width('100%')
          .maxLines(this.timelineExpandedReportId === report.id ? 30 : 4)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
      } else {
        Text('（这份报告没有进展摘要）')
          .fontSize(12)
          .fontColor($r('app.color.text_tertiary'))
          .width('100%')
      }

      if (this.timelineExpandedReportId === report.id) {
        if (report.uncertainties.length > 0) {
          Text('待定事项')
            .fontSize(10)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_tertiary'))
            .width('100%')
          Text(timelineBulletText(report.uncertainties))
            .fontSize(12)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(19)
            .width('100%')
        }
        if (report.userActions.length > 0) {
          Text('你可以做的事')
            .fontSize(10)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_tertiary'))
            .width('100%')
          Text(timelineBulletText(report.userActions))
            .fontSize(12)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(19)
            .width('100%')
        }
      }
    }
    .id('timeline-report-' + report.id)
    .width('100%')
    .padding(12)
    .backgroundColor($r('app.color.input_bg'))
    .borderRadius(14)
    .border({ width: 1, color: $r('app.color.glass_stroke') })
    .alignItems(HorizontalAlign.Start)
    .onClick(() => {
      this.toggleTimelineReport(report.id);
    })
  }

  @Builder
  RightTimelineTasks() {
    if (this.timelineTrees.length === 0) {
      Column({ space: 6 }) {
        Text('这个会话还没有任务时间线')
          .id('timeline-empty')
          .fontSize(13)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_primary'))
          .width('100%')
        Text('多步骤任务进行时，DSH 会把任务与进展记录在这里；简单对话不会生成任务树。')
          .fontSize(12)
          .fontColor($r('app.color.text_secondary'))
          .lineHeight(18)
          .width('100%')
        Row({ space: 8 }) {
          Text('刷新')
            .id('timeline-empty-refresh')
            .fontSize(12)
            .fontColor($r('app.color.brand_text'))
            .height(40)
            .padding({ left: 10, right: 10 })
            .textAlign(TextAlign.Center)
            .onClick(() => {
              this.loadTimeline();
            })
        }
        .width('100%')
      }
      .width('100%')
      .padding(12)
      .backgroundColor($r('app.color.input_bg'))
      .borderRadius(14)
      .alignItems(HorizontalAlign.Start)
    } else {
      Column({ space: 10 }) {
        Row({ space: 8 }) {
          Text(this.timelineCurrentTreeTitle())
            .id('timeline-tree-title')
            .fontSize(15)
            .fontWeight(FontWeight.Bold)
            .fontColor($r('app.color.text_primary'))
            .maxLines(2)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .layoutWeight(1)
          Text(this.timelineOverallStatusLabel())
            .id('timeline-overall-status')
            .fontSize(11)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.timelineOverallStatusColor())
            .padding({ left: 8, right: 8, top: 3, bottom: 3 })
            .backgroundColor(this.timelineOverallStatusBackground())
            .borderRadius(10)
          Text(timelineProgressPercent(this.timelineProgressValue()) + '%')
            .id('timeline-overall-percent')
            .fontSize(12)
            .fontColor($r('app.color.text_secondary'))
        }
        .width('100%')
        .alignItems(VerticalAlign.Top)

        Row() {
          Row()
            .width(this.timelineProgressWidth())
            .height(6)
            .borderRadius(3)
            .backgroundColor($r('app.color.brand'))
        }
        .id('timeline-progress-track')
        .width('100%')
        .height(6)
        .borderRadius(3)
        .backgroundColor($r('app.color.input_bg'))
        .clip(true)

        Row({ space: 6 }) {
          Text(this.timelineLeavesCountLabel())
            .id('timeline-leaf-count')
            .fontSize(11)
            .fontColor($r('app.color.text_secondary'))
          Blank()
          Text(this.timelineStatsLine())
            .id('timeline-elapsed-line')
            .fontSize(11)
            .fontColor($r('app.color.text_secondary'))
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          Text('?')
            .id('timeline-eta-help')
            .fontSize(11)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_secondary'))
            .width(20)
            .height(20)
            .textAlign(TextAlign.Center)
            .borderRadius(10)
            .border({ width: 1, color: $r('app.color.glass_hairline') })
            .onClick(() => {
              this.toggleTimelineEtaHint();
            })
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)

        if (this.timelineEtaHintOpen) {
          Text('按当前速度粗略估算：已用时间 ×（1 − 进度）÷ 进度；只在任务进行中显示，仅供参考。')
            .id('timeline-eta-hint')
            .fontSize(10)
            .fontColor($r('app.color.text_tertiary'))
            .lineHeight(16)
            .width('100%')
        }

        Row({ space: 8 }) {
          this.TimelineFilterChip('all')
          this.TimelineFilterChip('active')
          Blank()
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)

        if (this.timelineFilteredLeaves().length === 0) {
          Text(this.timelineFilter === 'active' ? '当前没有进行中的子任务' : '这棵任务树还没有子任务')
            .fontSize(12)
            .fontColor($r('app.color.text_tertiary'))
            .width('100%')
            .padding({ top: 12, bottom: 12 })
        } else {
          Column() {
            ForEach(this.timelineFilteredLeaves(), (task: TimelineTask) => {
              this.TimelineTaskRow(task)
            }, (task: TimelineTask) => task.id + ':' + task.status + ':' + String(task.doneDone) + '/'
              + String(task.doneTotal) + ':' + String(task.timeShare) + ':' + task.title + ':'
              + String(task.updatedAt) + ':' + String(task.description.length) + ':' + String(task.note.length) + ':'
              + String(task.details.length) + ':' + String(this.timelineExpandedTaskId === task.id))
          }
          .width('100%')
          .alignItems(HorizontalAlign.Start)
        }

        if (this.timelineTrees.length > 1) {
          Text('本会话共有 ' + String(this.timelineTrees.length) + ' 棵任务树，当前显示最近激活的一棵。')
            .fontSize(10)
            .fontColor($r('app.color.text_tertiary'))
            .lineHeight(16)
            .width('100%')
        }
        Text('只读 · 来自当前会话的任务时间线，随对话进展更新')
          .fontSize(10)
          .fontColor($r('app.color.text_tertiary'))
          .lineHeight(16)
          .width('100%')
          .padding({ top: 2, bottom: 6 })
      }
      .width('100%')
      .alignItems(HorizontalAlign.Start)
    }
  }

  @Builder
  RightTimelineReports() {
    if (this.timelineVisibleReportCount() === 0) {
      Column({ space: 6 }) {
        Text('还没有进展报告')
          .id('timeline-reports-empty')
          .fontSize(13)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_primary'))
          .width('100%')
        Text('任务进行中时，DSH 会按阶段记录进展；已生成的报告会出现在这里。')
          .fontSize(12)
          .fontColor($r('app.color.text_secondary'))
          .lineHeight(18)
          .width('100%')
        Text('刷新')
          .id('timeline-reports-refresh')
          .fontSize(12)
          .fontColor($r('app.color.brand_text'))
          .height(40)
          .padding({ left: 10, right: 10 })
          .textAlign(TextAlign.Center)
          .onClick(() => {
            this.loadTimeline();
          })
      }
      .width('100%')
      .padding(12)
      .backgroundColor($r('app.color.input_bg'))
      .borderRadius(14)
      .alignItems(HorizontalAlign.Start)
    } else {
      Column({ space: 8 }) {
        ForEach(this.timelineReportsForRender(), (report: TimelineReport) => {
          this.TimelineReportCard(report)
        }, (report: TimelineReport) => report.id + ':' + String(report.end) + ':' + String(report.progress.length)
          + ':' + String(report.start) + ':' + String(report.uncertainties.length) + ':'
          + String(report.userActions.length) + ':' + String(this.timelineExpandedReportId === report.id))
        if (this.timelineMoreReportsCount() > 0) {
          Text('再显示 20 条 · 还有 ' + String(this.timelineMoreReportsCount()) + ' 条')
            .id('timeline-more-reports')
            .fontSize(12)
            .fontColor($r('app.color.brand_text'))
            .height(40)
            .textAlign(TextAlign.Center)
            .width('100%')
            .onClick(() => {
              this.showMoreTimelineReports();
            })
        }
        Text('只读 · 按时间从新到旧 · 展开可看待定事项与建议动作')
          .fontSize(10)
          .fontColor($r('app.color.text_tertiary'))
          .lineHeight(16)
          .width('100%')
          .padding({ top: 2, bottom: 6 })
      }
      .width('100%')
      .alignItems(HorizontalAlign.Start)
    }
  }

  @Builder
  RightTimelinePanel() {
    Column({ space: 8 }) {
      Row({ space: 16 }) {
        this.TimelineInnerTab('tasks')
        this.TimelineInnerTab('reports')
        Blank()
      }
      .width('100%')
      .alignItems(VerticalAlign.Bottom)

      Divider()
        .color($r('app.color.divider'))
        .strokeWidth(1)

      if (this.timelineLoading && !this.timelineLoaded) {
        Column({ space: 8 }) {
          LoadingProgress()
            .width(24)
            .height(24)
            .color($r('app.color.brand'))
          Text('正在读取任务时间线…')
            .fontSize(12)
            .fontColor($r('app.color.text_secondary'))
        }
        .width('100%')
        .padding({ top: 28, bottom: 28 })
        .alignItems(HorizontalAlign.Center)
      } else if (this.timelineError.length > 0 && !this.timelineLoaded) {
        Column({ space: 8 }) {
          Text('任务时间线加载失败')
            .fontSize(13)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.error'))
            .width('100%')
          Text(this.timelineError)
            .fontSize(12)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(18)
            .width('100%')
          Text('重试')
            .id('timeline-error-retry')
            .fontSize(12)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.brand_text'))
            .height(40)
            .padding({ left: 12, right: 12 })
            .textAlign(TextAlign.Center)
            .backgroundColor($r('app.color.brand_tint'))
            .borderRadius(14)
            .onClick(() => {
              this.loadTimeline();
            })
        }
        .width('100%')
        .padding(12)
        .backgroundColor($r('app.color.error_bg'))
        .borderRadius(14)
        .border({ width: 1, color: $r('app.color.error_border') })
        .alignItems(HorizontalAlign.Start)
      } else if (this.timelineLoaded) {
        if (this.timelineError.length > 0) {
          Text('刷新失败，显示上次读取结果：' + this.timelineError)
            .fontSize(11)
            .fontColor($r('app.color.error'))
            .lineHeight(17)
            .width('100%')
        }
        if (this.timelineProjectionError.length > 0) {
          Text('时间线报告：' + this.timelineProjectionError)
            .fontSize(11)
            .fontColor($r('app.color.warning'))
            .lineHeight(17)
            .width('100%')
        }
        if (this.timelineTab === 'reports') {
          this.RightTimelineReports()
        } else {
          this.RightTimelineTasks()
        }
      } else {
        Column({ space: 8 }) {
          LoadingProgress()
            .width(24)
            .height(24)
            .color($r('app.color.brand'))
          Text('正在读取任务时间线…')
            .fontSize(12)
            .fontColor($r('app.color.text_secondary'))
        }
        .width('100%')
        .padding({ top: 28, bottom: 28 })
        .alignItems(HorizontalAlign.Center)
      }
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }

  @Builder
  TerminalKeyChip(label: string, data: string) {
    Text(label)
      .id('terminal-key-' + label)
      .fontSize(11)
      .fontWeight(FontWeight.Medium)
      .fontColor(this.termWritable && this.termState === 'ready'
        ? $r('app.color.text_primary') : $r('app.color.text_disabled'))
      .height(34)
      .padding({ left: 10, right: 10 })
      .textAlign(TextAlign.Center)
      .backgroundColor($r('app.color.input_bg'))
      .borderRadius(10)
      .border({ width: 1, color: $r('app.color.glass_hairline') })
      .enabled(this.termWritable && this.termState === 'ready')
      .accessibilityText('发送终端按键 ' + label)
      .onClick(() => {
        this.sendTerminalKey(data);
      })
  }

  @Builder
  RightTerminalPanel() {
    Column({ space: 6 }) {
      Row({ space: 6 }) {
        Column({ space: 1 }) {
          Row({ space: 5 }) {
            Text(this.termTitle.length > 0 ? this.termTitle : '终端')
              .fontSize(13)
              .fontWeight(FontWeight.Medium)
              .fontColor($r('app.color.text_primary'))
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
              .constraintSize({ maxWidth: '70%' })
            Text(this.terminalStatusText())
              .fontSize(9)
              .fontColor(this.termState === 'ready' && this.termWritable
                ? $r('app.color.brand_text') : $r('app.color.text_tertiary'))
              .padding({ left: 5, right: 5, top: 1, bottom: 1 })
              .backgroundColor(this.termState === 'ready' && this.termWritable
                ? $r('app.color.brand_tint') : $r('app.color.input_bg'))
              .borderRadius(6)
          }
          .width('100%')
          .alignItems(VerticalAlign.Center)
          Text(this.termMeta.length > 0 ? this.termMeta : '当前会话的 Host Shell')
            .fontSize(9.5)
            .fontColor($r('app.color.text_tertiary'))
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .width('100%')
        }
        .layoutWeight(1)
        .alignItems(HorizontalAlign.Start)
        Text('新建')
          .id('terminal-new')
          .fontSize(11)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.brand_text'))
          .height(44)
          .padding({ left: 8, right: 8 })
          .textAlign(TextAlign.Center)
          .accessibilityText('新建终端（关闭当前终端）')
          .onClick(() => {
            this.newTerminal();
          })
        Text('关闭')
          .id('terminal-close')
          .fontSize(11)
          .fontColor($r('app.color.text_secondary'))
          .height(44)
          .padding({ left: 8, right: 8 })
          .textAlign(TextAlign.Center)
          .accessibilityText('关闭 Host 终端')
          .onClick(() => {
            this.closeTerminal();
          })
      }
      .width('100%')
      .padding({ left: 14, right: 8, top: 8, bottom: 2 })
      .alignItems(VerticalAlign.Center)

      if (this.terminalHintText().length > 0) {
        Row({ space: 6 }) {
          Text(this.terminalHintText())
            .fontSize(10.5)
            .fontColor(this.termState === 'error' ? $r('app.color.error') : $r('app.color.text_secondary'))
            .lineHeight(16)
            .layoutWeight(1)
          if (this.termState === 'error') {
            Text('重试')
              .id('terminal-retry')
              .fontSize(11)
              .fontWeight(FontWeight.Medium)
              .fontColor($r('app.color.brand_text'))
              .height(32)
              .padding({ left: 8, right: 8 })
              .textAlign(TextAlign.Center)
              .backgroundColor($r('app.color.brand_tint'))
              .borderRadius(10)
              .onClick(() => {
                this.newTerminal();
              })
          }
        }
        .width('100%')
        .padding({ left: 14, right: 10 })
        .alignItems(VerticalAlign.Center)
      }

      if (this.termState === 'connecting' && this.termLineViews.length === 0) {
        Column({ space: 8 }) {
          LoadingProgress()
            .width(24)
            .height(24)
            .color($r('app.color.brand'))
          Text('正在连接终端…')
            .fontSize(12)
            .fontColor($r('app.color.text_secondary'))
        }
        .width('100%')
        .layoutWeight(1)
        .justifyContent(FlexAlign.Center)
        .alignItems(HorizontalAlign.Center)
      } else {
        Scroll(this.termScroller) {
          Column({ space: 0 }) {
            ForEach(this.termLineViews, (line: TerminalPaintLine, index: number) => {
              if (line.spans.length === 0) {
                Text(' ')
                  .fontSize(10.5)
                  .lineHeight(16)
                  .fontFamily('monospace')
                  .fontColor(TERMINAL_DEFAULT_FOREGROUND)
                  .maxLines(1)
                  .textOverflow({ overflow: TextOverflow.Clip })
                  .width('100%')
                  .copyOption(CopyOptions.LocalDevice)
              } else {
                Text() {
                  ForEach(line.spans, (span: TerminalPaintSpan, spanIndex: number) => {
                    Span(span.text)
                      .fontColor(span.fg)
                      .textBackgroundStyle({ color: span.bg })
                      .fontWeight(span.bold ? FontWeight.Bold : FontWeight.Normal)
                      .fontStyle(span.italic ? FontStyle.Italic : FontStyle.Normal)
                      .decoration({
                        type: span.underline && span.strikethrough
                          ? (TextDecorationType.Underline | TextDecorationType.LineThrough)
                          : (span.underline ? TextDecorationType.Underline
                            : (span.strikethrough ? TextDecorationType.LineThrough : TextDecorationType.None)),
                        color: span.fg,
                        style: TextDecorationStyle.SOLID,
                      })
                  }, (span: TerminalPaintSpan, spanIndex: number) => String(spanIndex) + ':' + span.text + ':'
                    + span.fg + ':' + span.bg + ':' + (span.bold ? 'b' : '') + (span.italic ? 'i' : '')
                    + (span.underline ? 'u' : '') + (span.strikethrough ? 's' : ''))
                }
                .fontSize(10.5)
                .lineHeight(16)
                .fontFamily('monospace')
                .fontColor(TERMINAL_DEFAULT_FOREGROUND)
                .maxLines(1)
                .textOverflow({ overflow: TextOverflow.Clip })
                .width('100%')
                .copyOption(CopyOptions.LocalDevice)
              }
            }, (line: TerminalPaintLine, index: number) => this.terminalPaintLineKey(line, index))
          }
          .width('100%')
          .alignItems(HorizontalAlign.Start)
        }
        .id('terminal-screen')
        .width('100%')
        .layoutWeight(1)
        .padding({ left: 10, right: 6, top: 6, bottom: 6 })
        .backgroundColor(TERMINAL_DEFAULT_BACKGROUND)
        .borderRadius(10)
        .border({ width: 1, color: '#30363D' })
        .scrollBar(BarState.Auto)
        .edgeEffect(EdgeEffect.None)
        .align(Alignment.TopStart)
      }

      Row({ space: 6 }) {
        this.TerminalKeyChip('Esc', '\u001b')
        this.TerminalKeyChip('Tab', '\t')
        this.TerminalKeyChip('Ctrl+C', '\u0003')
        this.TerminalKeyChip('↑', '\u001b[A')
        this.TerminalKeyChip('↓', '\u001b[B')
        Blank()
      }
      .width('100%')
      .padding({ left: 10, right: 10, top: 2 })
      .alignItems(VerticalAlign.Center)

      Row({ space: 6 }) {
        TextInput({
          text: this.termInput,
          placeholder: this.termState === 'ready' ? '输入命令，回车发送' : '终端不可输入',
        })
          .id('terminal-input')
          .fontSize(13)
          .fontColor($r('app.color.text_primary'))
          .placeholderColor($r('app.color.text_tertiary'))
          .backgroundColor($r('app.color.glass_input'))
          .borderRadius(10)
          .border({ width: 1, color: $r('app.color.glass_hairline') })
          .height(42)
          .layoutWeight(1)
          .enabled(this.termWritable && this.termState === 'ready')
          .onChange((value: string) => {
            this.onTerminalInputChange(value);
          })
          .onFocus(() => {
            this.setTerminalKeyboardResize(true);
            this.scrollTerminalToBottomSoon();
          })
          .onBlur(() => {
            this.setTerminalKeyboardResize(false);
          })
          .onSubmit(() => {
            this.submitTerminalInput();
          })
        Text('发送')
          .id('terminal-send')
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.termWritable && this.termState === 'ready'
            ? $r('app.color.brand_text') : $r('app.color.text_disabled'))
          .height(42)
          .padding({ left: 10, right: 10 })
          .textAlign(TextAlign.Center)
          .backgroundColor(this.termWritable && this.termState === 'ready'
            ? $r('app.color.brand_tint') : $r('app.color.input_bg'))
          .borderRadius(10)
          .enabled(this.termWritable && this.termState === 'ready')
          .onClick(() => {
            this.submitTerminalInput();
          })
      }
      .width('100%')
      .padding({ left: 10, right: 10, bottom: 10, top: 4 })
      .alignItems(VerticalAlign.Center)
    }
    .id('right-terminal-panel')
    .width('100%')
    .layoutWeight(1)
    .alignItems(HorizontalAlign.Start)
  }

  @Builder
  RightSidebarOverlay() {
    Stack({ alignContent: Alignment.TopEnd }) {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor(this.rightPaneFullscreen ? Color.Transparent : $r('app.color.scrim'))
        .accessibilityText(this.rightPaneFullscreen ? '全屏会话侧栏' : '关闭会话侧栏')
        .onClick(() => {
          if (!this.rightPaneFullscreen) {
            this.closeRightPane();
          }
        })

      Stack({ alignContent: Alignment.TopEnd }) {
        Column() {
          // The tab labels are the sidebar's title. A separate「会话侧栏」heading
          // and a "文件 · 改动 · 任务 · 终端" subtitle repeated the same four words
          // twice; the glass tab rail is now the single source of navigation.
          Row({ space: 4 }) {
          Row() {
            this.RightSidebarTab('files', '文件')
            this.RightSidebarTab('changes', '改动')
            this.RightSidebarTab('tasks', '任务')
            this.RightSidebarTab('terminal', '终端')
          }
          .padding(3)
          .backgroundColor($r('app.color.glass_well'))
          .borderRadius(RADIUS.full)
          .border({ width: 1, color: $r('app.color.glass_stroke') })
          .alignItems(VerticalAlign.Center)

          Blank()

          Button({ type: ButtonType.Circle, stateEffect: true }) {
            Image(this.rightPaneFullscreen ? $r('app.media.ic_collapse') : $r('app.media.ic_expand'))
              .width(20)
              .height(20)
          }
            .id('right-sidebar-fullscreen-toggle')
            .width(TOUCH.iconButton)
            .height(TOUCH.iconButton)
            .padding(0)
            .backgroundColor(Color.Transparent)
            .accessibilityText(this.rightPaneFullscreen ? '退出侧栏全屏，恢复侧边显示' : '侧栏全屏浏览')
            .onClick(() => {
              this.toggleRightPaneFullscreen();
            })

          this.ShellIconButton($r('app.media.ic_close'), '关闭会话侧栏', () => {
            this.closeRightPane();
          })
          }
          .width('100%')
          .padding({ left: 12, right: 4, top: 8, bottom: 4 })
          .alignItems(VerticalAlign.Center)

        if (this.rightPaneTab === 'terminal') {
          this.RightTerminalPanel()
        } else {
          Scroll() {
            Column() {
              if (this.rightPaneTab === 'files') {
                this.RightFilesPanel()
              } else if (this.rightPaneTab === 'changes') {
                this.RightChangesPanel()
              } else {
                this.RightTimelinePanel()
              }
            }
            .width('100%')
            .padding({ left: 16, right: 16, top: 8, bottom: 24 })
            .alignItems(HorizontalAlign.Start)
          }
          .width('100%')
          .layoutWeight(1)
          .scrollBar(BarState.Off)
          .edgeEffect(EdgeEffect.Spring)
          .align(Alignment.TopStart)
        }
        }
        .width(this.rightPaneFullscreen ? '100%' : this.rightSidebarWidth())
        .height('100%')
        .padding({
          top: this.rightPaneFullscreen ? this.safeTop : 0,
          bottom: this.rightPaneFullscreen ? this.safeBottom : 0,
        })
        .backgroundEffect({
          radius: GLASS.radius,
          saturation: GLASS.saturation,
          brightness: GLASS.brightness,
          color: $r('app.color.glass_fill_strong'),
        })
        .linearGradient({
          angle: 148,
          colors: [
            [$r('app.color.ambient_teal'), 0.0],
            [$r('app.color.ambient_transparent'), 0.35],
            [$r('app.color.ambient_transparent'), 0.68],
            [$r('app.color.ambient_iris'), 1.0],
          ],
        })
        .borderWidth({ left: 1 })
        .borderColor($r('app.color.glass_hairline'))
        .id('right-sidebar')
      }
      .width('100%')
      .height('100%')
    }
    .width('100%')
    .height('100%')
    .id('right-sidebar-overlay')
  }

  @Builder
  ShellTopBar() {
    Column() {
      Row() {
        if (this.screen === 'tasks') {
          this.ShellIconButton($r('app.media.ic_back'), '返回', () => {
            this.topbarBack();
          })
        } else if (this.shellFixed()) {
          Image($r('app.media.brand_mark'))
            .width(28)
            .height(28)
            .margin({ left: 16, right: 8 })
        } else {
          this.ShellIconButton($r('app.media.ic_menu'), '工作区与会话', () => {
            this.toggleDrawer();
          })
        }
        Column({ space: 1 }) {
          Text(this.shellTitle())
            .fontSize(TYPE_TITLE.size)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_primary'))
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          if (this.shellSubtitle().length > 0) {
            Text(this.shellSubtitle())
              .fontSize(TYPE_MICRO.size)
              .fontColor($r('app.color.text_tertiary'))
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
          }
        }
        .layoutWeight(1)
        .alignItems(HorizontalAlign.Start)
        .padding({ left: 4, right: 4 })
        if (this.screen === 'history') {
          this.ShellIconButton($r('app.media.ic_panel'), '会话侧栏：文件与任务', () => {
            this.toggleRightPane();
          })
        }
        if (this.screen !== 'history') {
          this.ShellIconButton($r('app.media.ic_refresh'), '刷新', () => {
            this.refreshCurrent();
          })
        }
        this.ShellIconButton($r('app.media.ic_settings'), '设置与关于', () => {
          this.onOpenSettings();
        })
      }
      .width('100%')
      .constraintSize({ minHeight: TOUCH.topBar })
      .padding({ left: 4, right: 4, top: 4, bottom: 4 })
      .alignItems(VerticalAlign.Center)
      .backgroundEffect({
        radius: GLASS.radiusSoft,
        saturation: GLASS.saturation,
        brightness: GLASS.brightness,
        color: $r('app.color.glass_fill'),
      })
      .linearGradient({
        angle: 148,
        colors: [
          [$r('app.color.ambient_teal'), 0.0],
          [$r('app.color.ambient_transparent'), 0.42],
          [$r('app.color.ambient_iris'), 1.0],
        ],
      })
      .borderWidth({ bottom: 1 })
      .borderColor($r('app.color.glass_hairline'))
    }
    .width('100%')
  }

  @Builder
  ComposerAttachmentTray() {
    Column({ space: 4 }) {
      ForEach(this.visibleAttachmentDrafts(), (draft: AttachmentDraft) => {
        Column({ space: 2 }) {
          Row({ space: 6 }) {
            Text(draft.name.length > 0 ? draft.name : attachmentDraftKindLabel(draft))
              .fontSize(TYPE_CAPTION_SM.size)
              .fontColor($r('app.color.text_primary'))
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
              .layoutWeight(1)
            Text(attachmentDraftStatusLabel(draft))
              .fontSize(TYPE_MICRO.size)
              .fontColor(draft.status === 'upload-failed' || draft.status === 'send-failed'
                || draft.status === 'uncertain' ? $r('app.color.error') : $r('app.color.text_secondary'))
            Text(attachmentDraftSizeText(draft.bytes))
              .fontSize(TYPE_MICRO.size)
              .fontColor($r('app.color.text_tertiary'))
          }
          .width('100%')
          .alignItems(VerticalAlign.Center)
          if (draft.message.length > 0) {
            Text(draft.message)
              .fontSize(TYPE_MICRO.size)
              .fontColor($r('app.color.error'))
              .lineHeight(17)
              .width('100%')
              .maxLines(3)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
          }
          Row({ space: 6 }) {
            if (attachmentDraftCanRetry(draft)
              && (draft.status === 'upload-failed' || draft.receiptId.length > 0)) {
              Text(draft.status === 'upload-failed' ? '重新上传' : '重试')
                .id('composer-attachment-retry-' + draft.id)
                .fontSize(TYPE_MICRO.size)
                .fontColor($r('app.color.brand_text'))
                .padding({ left: 8, right: 8, top: 6, bottom: 6 })
                .accessibilityText((draft.status === 'upload-failed' ? '重新上传' : '恢复待发送')
                  + attachmentDraftKindLabel(draft) + '：' + draft.name)
                .onClick(() => {
                  this.retryAttachmentDraft(draft.id);
                })
            }
            Text('移除')
              .id('composer-attachment-remove-' + draft.id)
              .fontSize(TYPE_MICRO.size)
              .fontColor($r('app.color.brand_text'))
              .padding({ left: 8, right: 8, top: 6, bottom: 6 })
              .accessibilityText('移除' + attachmentDraftKindLabel(draft) + '：' + draft.name)
              .onClick(() => {
                this.removeAttachmentDraftById(draft.id);
              })
          }
          .width('100%')
          .justifyContent(FlexAlign.End)
          .alignItems(VerticalAlign.Center)
        }
        .id('composer-attachment-row-' + draft.id)
        .width('100%')
        .padding({ left: 8, right: 4, top: 6, bottom: 6 })
        .borderRadius(10)
        .backgroundColor($r('app.color.input_bg'))
        .border({ width: 1, color: $r('app.color.glass_hairline') })
      }, (draft: AttachmentDraft) => attachmentDraftRenderKey(draft))
      if (this.attachmentNotice.length > 0) {
        Text(this.attachmentNotice)
          .id('composer-attachment-notice')
          .fontSize(TYPE_MICRO.size)
          .fontColor($r('app.color.error'))
          .lineHeight(17)
          .width('100%')
          .maxLines(4)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
      }
      if (this.attachmentBlockText().length > 0) {
        Text(this.attachmentBlockText())
          .id('composer-attachment-block')
          .fontSize(TYPE_MICRO.size)
          .fontColor($r('app.color.error'))
          .lineHeight(17)
          .width('100%')
          .maxLines(4)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
      }
    }
    .id('composer-attachment-tray')
    .width('100%')
    .alignItems(HorizontalAlign.Start)
    .padding({ left: 4, right: 4 })
  }

  @Builder
  ComposerBar() {
    Column({ space: 4 }) {
      if (this.composerStatusText().length > 0) {
        Row() {
          Text(this.composerStatusText())
            .fontSize(TYPE_MICRO.size)
            .fontColor(this.composerStatusIsError() ? $r('app.color.error') : $r('app.color.text_secondary'))
            .lineHeight(17)
            .width('100%')
            .maxLines(3)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
        }
        .width('100%')
        .padding({ left: 8, right: 8 })
        .alignItems(VerticalAlign.Top)
      }
      if (this.composerQueueItems.length > 0 || this.composerQueueError.length > 0) {
        Column({ space: 4 }) {
          if (this.composerQueueItems.length > 0) {
            Text(queueCountText(this.composerQueueItems, this.composerQueueOtherCount))
              .id('composer-queue-title')
              .fontSize(TYPE_MICRO.size)
              .fontColor($r('app.color.text_secondary'))
              .width('100%')
          }
          ForEach(this.composerQueueItems, (item: ComposerQueueItem) => {
            Row({ space: 6 }) {
              Text(queuePlacementLabel(item.placement))
                .fontSize(TYPE_MICRO.size)
                .fontColor($r('app.color.brand_text'))
              Text(queueItemPreview(item.text))
                .fontSize(TYPE_CAPTION_SM.size)
                .fontColor($r('app.color.text_primary'))
                .layoutWeight(1)
                .maxLines(1)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
              if (item.placement === 'queued' && this.composerTurnRunning) {
                Text(this.composerQueueSteeringId === item.id ? '注入中…' : '提前注入')
                  .id('composer-queue-steer-' + item.id)
                  .fontSize(TYPE_MICRO.size)
                  .fontColor(this.composerQueueBusy()
                    ? $r('app.color.text_tertiary') : $r('app.color.brand_text'))
                  .padding({ left: 8, right: 8, top: 6, bottom: 6 })
                  .accessibilityText('提前注入当前轮：' + queueItemAccessibilityText(item))
                  .onClick(() => {
                    this.steerQueuedItem(item);
                  })
              }
              Text(this.composerQueueRemovingId === item.id ? '移除中…' : '移除')
                .fontSize(TYPE_MICRO.size)
                .fontColor(this.composerQueueBusy()
                  ? $r('app.color.text_tertiary') : $r('app.color.brand_text'))
                .padding({ left: 8, right: 8, top: 6, bottom: 6 })
                .accessibilityText('移除' + queueItemAccessibilityText(item))
                .onClick(() => {
                  this.removeQueuedItem(item);
                })
            }
            .id('composer-queue-item-' + item.id)
            .width('100%')
            .alignItems(VerticalAlign.Center)
            .padding({ left: 8, right: 4, top: 2, bottom: 2 })
            .borderRadius(10)
            .backgroundColor($r('app.color.input_bg'))
            .border({ width: 1, color: $r('app.color.glass_hairline') })
          }, (item: ComposerQueueItem) => item.id + ':' + item.placement + ':' + item.rpcId + ':' + item.text)
          if (this.composerQueueError.length > 0) {
            Text(this.composerQueueError)
              .id('composer-queue-error')
              .fontSize(TYPE_MICRO.size)
              .fontColor($r('app.color.error'))
              .width('100%')
              .maxLines(3)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
          }
        }
        .id('composer-queue-strip')
        .width('100%')
        .alignItems(HorizontalAlign.Start)
      }
      if (this.screen === 'history' && this.historySessionId.length > 0) {
        this.ComposerAttachmentTray()
      }
      if (this.screen === 'history' && this.historySessionId.length > 0) {
        Row({ space: 4 }) {
          Text(this.attachmentPicking ? '正在选择图片…' : '添加图片')
            .id('composer-add-image')
            .fontSize(TYPE_MICRO.size)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.attachmentPicking ? $r('app.color.text_tertiary') : $r('app.color.text_secondary'))
            .height(44)
            .padding({ left: 8, right: 8 })
            .textAlign(TextAlign.Center)
            .accessibilityText('添加图片')
            .onClick(() => {
              this.pickImages();
            })
          Text(this.attachmentFilePicking ? '正在选择文件…' : '添加文件')
            .id('composer-add-file')
            .fontSize(TYPE_MICRO.size)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.attachmentFilePicking ? $r('app.color.text_tertiary') : $r('app.color.text_secondary'))
            .height(44)
            .padding({ left: 8, right: 8 })
            .textAlign(TextAlign.Center)
            .accessibilityText('添加文件')
            .onClick(() => {
              this.pickFiles();
            })
          Blank()
          Text(this.presetChipText())
            .id('composer-preset-chip')
            .fontSize(TYPE_MICRO.size)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.brand_text'))
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .constraintSize({ maxWidth: 110 })
            .visibility(this.compactLargeFontLandscape() ? Visibility.None : Visibility.Visible)
            .height(44)
            .padding({ left: 8, right: 8 })
            .accessibilityText('选择 Agent Preset：' + this.presetChipText())
            .onClick(() => {
              this.openPresetPicker();
            })
          Text(this.modelChipText())
            .id('composer-model-chip')
            .fontSize(TYPE_MICRO.size)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.brand_text'))
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .constraintSize({ maxWidth: 150 })
            .visibility(this.compactLargeFontLandscape() ? Visibility.None : Visibility.Visible)
            .height(44)
            .padding({ left: 8, right: 8 })
            .accessibilityText('选择模型与推理等级：' + this.modelChipText())
            .onClick(() => {
              this.openModelPicker();
            })
        }
        .id('composer-tools')
        .width('100%')
        .alignItems(VerticalAlign.Center)
      }
      Row({ space: 8 }) {
        TextArea({ text: this.composerDraft, placeholder: '发送消息给 DSH…' })
          .fontSize(15)
          .fontColor($r('app.color.text_primary'))
          .placeholderColor($r('app.color.text_tertiary'))
          .backgroundColor($r('app.color.glass_input'))
          .padding({ left: 14, right: 14, top: 11, bottom: 11 })
          .layoutWeight(1)
          .height(this.composerInputHeight())
          .constraintSize({
            minHeight: Math.ceil(TOUCH.primary * this.layoutFontScale()),
            maxHeight: this.composerInputMaxHeight(),
          })
          .enabled(this.composerPhaseNow() !== 'posting')
          .borderRadius(SHELL.composerRadius)
          .border({ width: 1, color: $r('app.color.glass_stroke') })
          .enablePreviewText(true)
          .onChange((value: string, previewText?: PreviewText) => {
            this.composerImePreviewActive = previewText !== undefined && previewText.value.length > 0;
            this.onComposerChange(value);
          })
          .onKeyPreIme((event: KeyEvent): boolean => {
            if (event.type !== KeyType.Down
              || (event.keyCode !== KeyCode.KEYCODE_ENTER && event.keyCode !== KeyCode.KEYCODE_NUMPAD_ENTER)) {
              return false;
            }
            const ctrl: boolean = event.getModifierKeyState !== undefined
              && event.getModifierKeyState(['Ctrl']);
            if (!ctrl && event.metaKey <= 0) {
              return false;
            }
            const now: number = Date.now();
            if (now - this.composerSendShortcutAt < 750) {
              return true;
            }
            this.composerSendShortcutAt = now;
            this.sendComposer();
            return true;
          })
        if (this.composerTurnRunning) {
          Button({ type: ButtonType.Capsule, stateEffect: true }) {
            Row({ space: 6 }) {
              LoadingProgress()
                .width(16)
                .height(16)
                .color($r('app.color.error'))
              Text(this.composerStoppingNow() ? '停止中…' : '停止')
                .fontSize(15)
                .fontWeight(FontWeight.Medium)
                .fontColor($r('app.color.error'))
                .maxLines(1)
            }
            .alignItems(VerticalAlign.Center)
          }
          .id('composer-stop')
          .constraintSize({ minHeight: TOUCH.primary })
          .padding({ left: 14, right: 14, top: 8, bottom: 8 })
          .backgroundColor($r('app.color.error_bg'))
          .enabled(this.composerCanStopNow())
          .accessibilityText(this.composerStoppingNow() ? '正在停止本轮' : '停止本轮')
          .onClick(() => {
            this.stopComposerTurn();
          })
          if (this.composerDraft.length > 0 || this.visibleAttachmentDrafts().length > 0
            || this.composerQueuePostingNow() || this.composerPhaseNow() === 'posting') {
            Button({ type: ButtonType.Capsule, stateEffect: true }) {
              Text(this.composerQueuePostingNow() ? '排队中' : '排队')
                .fontSize(15)
                .fontWeight(FontWeight.Medium)
                .fontColor(this.canSendComposer() && !this.composerQueuePostingNow()
                  ? $r('app.color.on_brand') : $r('app.color.text_tertiary'))
                .maxLines(1)
            }
            .id('composer-queue-send')
            .constraintSize({ minHeight: TOUCH.primary })
            .padding({ left: 12, right: 12, top: 8, bottom: 8 })
            .backgroundColor(this.canSendComposer() && !this.composerQueuePostingNow()
              ? $r('app.color.brand') : $r('app.color.input_bg'))
            .enabled(this.canSendComposer() && !this.composerQueuePostingNow())
            .accessibilityText(this.composerPhaseNow() === 'unconfirmed'
              ? '发送结果待确认，未确认前不能重发'
              : (this.composerQueuePostingNow() ? '正在加入排队' : '排队发送（当前轮结束后发送）'))
            .onClick(() => {
              this.sendComposer();
            })
          }
        } else {
          Button({ type: ButtonType.Capsule, stateEffect: true }) {
            Text(this.composerPhaseNow() === 'posting'
              ? '发送中' : (this.composerPhaseNow() === 'unconfirmed' ? '待确认' : '发送'))
              .fontSize(15)
              .fontWeight(FontWeight.Medium)
              .fontColor(this.canSendComposer() ? $r('app.color.on_brand') : $r('app.color.text_tertiary'))
              .maxLines(1)
          }
          .constraintSize({ minHeight: TOUCH.primary })
          .padding({ left: 14, right: 14, top: 8, bottom: 8 })
          .backgroundColor(this.canSendComposer() ? $r('app.color.brand') : $r('app.color.input_bg'))
          .enabled(this.canSendComposer())
          .accessibilityText(this.composerPhaseNow() === 'posting'
            ? '正在发送消息'
            : (this.composerPhaseNow() === 'unconfirmed' ? '发送结果待确认，未确认前不能重发' : '发送消息'))
          .onClick(() => {
            this.sendComposer();
          })
        }
      }
      .width('100%')
      .alignItems(VerticalAlign.Bottom)
    }
    .width('100%')
    .padding({ left: this.shellLayout().gutter, right: this.shellLayout().gutter, top: 4, bottom: 4 })
    .backgroundEffect({
      radius: GLASS.radiusSoft,
      saturation: GLASS.saturation,
      brightness: GLASS.brightness,
      color: $r('app.color.glass_fill'),
    })
    .borderWidth({ top: 1 })
    .borderColor($r('app.color.glass_hairline'))
  }

  @Builder
  ShellRightRail() {
    Column({ space: 14 }) {
      Text('会话信息')
        .fontSize(TYPE_CAPTION.size)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.text_tertiary'))
        .width('100%')

      if (this.screen === 'history') {
        Column({ space: 8 }) {
          Text(this.historyTitle.length > 0 ? this.historyTitle : '（无标题）')
            .fontSize(TYPE_TITLE.size)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_primary'))
            .width('100%')
          Text(this.displayCwd(this.historyCwd))
            .fontSize(TYPE_CAPTION_SM.size)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(18)
            .width('100%')
          Text('Session ID')
            .fontSize(TYPE_MICRO.size)
            .fontColor($r('app.color.text_tertiary'))
            .width('100%')
            .margin({ top: 4 })
          Text(this.historySessionId)
            .fontSize(TYPE_MICRO.size)
            .fontColor($r('app.color.text_secondary'))
            .width('100%')
          Row({ space: 8 }) {
            Text(`用户 ${this.historyUserCount}`)
              .fontSize(TYPE_MICRO.size)
              .fontColor($r('app.color.text_secondary'))
            Text(`助手 ${this.historyAssistantCount}`)
              .fontSize(TYPE_MICRO.size)
              .fontColor($r('app.color.text_secondary'))
            Text(`工具 ${this.historyToolCount}`)
              .fontSize(TYPE_MICRO.size)
              .fontColor($r('app.color.text_secondary'))
          }
          .width('100%')
          .margin({ top: 4 })
          Text(`事件 ${this.historyEventCount} · 隐藏 ${this.historyHiddenCount} · 第 ${this.historyPages} 页`)
            .fontSize(TYPE_MICRO.size)
            .fontColor($r('app.color.text_tertiary'))
            .width('100%')
        Text('对话 · session/events + follow')
            .fontSize(TYPE_MICRO.size)
            .fontColor($r('app.color.text_tertiary'))
            .width('100%')
        }
        .width('100%')
        .padding(14)
        .backgroundColor($r('app.color.input_bg'))
        .borderRadius(14)
        .alignItems(HorizontalAlign.Start)
      } else {
        Column({ space: 8 }) {
          Text('选择会话后显示详情')
            .fontSize(TYPE_SUBTITLE.size)
            .fontColor($r('app.color.text_secondary'))
            .width('100%')
        Text('从左侧列表点选会话，即可查看对话、发送文本并停止本轮。')
            .fontSize(TYPE_CAPTION_SM.size)
            .fontColor($r('app.color.text_tertiary'))
            .lineHeight(18)
            .width('100%')
        }
        .width('100%')
        .padding(14)
        .backgroundColor($r('app.color.input_bg'))
        .borderRadius(14)
        .alignItems(HorizontalAlign.Start)
      }

      Divider()
        .color($r('app.color.divider'))
        .strokeWidth(1)

      Text('连接')
        .fontSize(TYPE_CAPTION.size)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.text_tertiary'))
        .width('100%')
      Row({ space: 8 }) {
        Circle()
          .width(8)
          .height(8)
          .fill(this.phaseColor())
        Text(this.phaseLabel())
          .fontSize(TYPE_SUBTITLE.size)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.phaseColor())
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)
      Text(this.authority)
        .fontSize(TYPE_CAPTION_SM.size)
        .fontColor($r('app.color.text_secondary'))
        .width('100%')
      Text('连接详情')
        .id('connection-detail-rail-open')
        .fontSize(TYPE_CAPTION_SM.size)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.brand_text'))
        .height(48)
        .padding({ left: 12, right: 12 })
        .textAlign(TextAlign.Center)
        .backgroundColor($r('app.color.brand_tint'))
        .borderRadius(14)
        .border({ width: 1, color: $r('app.color.glass_stroke') })
        .accessibilityText('打开连接详情（只读）')
        .onClick(() => {
          this.openConnectionDetail();
        })
      Text('Cookie 只在受保护凭据存储与传输层使用；不进入页面状态或日志。')
        .fontSize(TYPE_MICRO.size)
        .fontColor($r('app.color.text_tertiary'))
        .lineHeight(17)
        .width('100%')
      Blank()
      Text('工具入口将在 P3 接入')
        .fontSize(TYPE_MICRO.size)
        .fontColor($r('app.color.text_tertiary'))
        .width('100%')
    }
    .width(SHELL.rightRailWidth)
    .height('100%')
    .padding({ left: 16, right: 16, top: 16, bottom: 16 })
    .backgroundColor($r('app.color.glass_fill'))
    .alignItems(HorizontalAlign.Start)
  }

  private viewOptionSelected(group: string, value: string): boolean {
    if (group === 'group') {
      return this.sessionGroupBy === value;
    }
    if (group === 'order') {
      return this.sessionOrderBy === value;
    }
    return this.archiveFilter === value;
  }

  private pickViewOption(group: string, value: string): void {
    if (group === 'group') {
      this.setSessionGroupBy(value);
    } else if (group === 'order') {
      this.setSessionOrderBy(value);
    } else {
      this.setArchiveFilter(value);
    }
  }

  @Builder
  ViewOptionRow(group: string, value: string, label: string) {
    Row() {
      Text(label)
        .fontSize(12)
        .fontWeight(this.viewOptionSelected(group, value) ? FontWeight.Medium : FontWeight.Regular)
        .fontColor(this.viewOptionSelected(group, value)
          ? $r('app.color.on_brand_tint') : $r('app.color.text_secondary'))
        .lineHeight(16)
        .textAlign(TextAlign.Center)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .padding({ left: 4, right: 4 })
    }
    .id('view-option-' + group + '-' + value)
    .width('100%')
    .height(36)
    .layoutWeight(1)
    .backgroundColor(this.viewOptionSelected(group, value) ? $r('app.color.brand_tint') : Color.Transparent)
    .borderRadius(10)
    .justifyContent(FlexAlign.Center)
    .alignItems(VerticalAlign.Center)
    .accessibilityText(label + (this.viewOptionSelected(group, value) ? '，已选中' : ''))
    .onClick(() => {
      this.pickViewOption(group, value);
    })
  }

  @Builder
  ViewOptionsPopup() {
    Column({ space: 8 }) {
      Row() {
        Text('视图选项')
          .fontSize(15)
          .fontWeight(FontWeight.Bold)
          .fontColor($r('app.color.text_primary'))
          .layoutWeight(1)
        Text('完成')
          .id('view-options-done')
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.brand_text'))
          .height(34)
          .padding({ left: 12, right: 12 })
          .textAlign(TextAlign.Center)
          .backgroundColor($r('app.color.brand_tint'))
          .borderRadius(17)
          .onClick(() => {
            this.closeViewMenu();
          })
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)

      Text('分组方式')
        .fontSize(TYPE_CAPTION_SM.size)
        .fontColor($r('app.color.text_tertiary'))
        .width('100%')
      Row({ space: 2 }) {
        this.ViewOptionRow('group', 'workspace', '按工作区')
        this.ViewOptionRow('group', 'workspace-tree', '按工作区树')
        this.ViewOptionRow('group', 'flat', '单列表')
      }
      .width('100%')
      .padding(3)
      .backgroundColor($r('app.color.glass_well'))
      .borderRadius(12)
      .border({ width: 1, color: $r('app.color.glass_hairline') })
      .alignItems(VerticalAlign.Center)

      Text('排序方式')
        .fontSize(TYPE_CAPTION_SM.size)
        .fontColor($r('app.color.text_tertiary'))
        .width('100%')
      Row({ space: 2 }) {
        this.ViewOptionRow('order', 'manual', '手动排序')
        this.ViewOptionRow('order', 'updated', '最近更新')
      }
      .width('100%')
      .padding(3)
      .backgroundColor($r('app.color.glass_well'))
      .borderRadius(12)
      .border({ width: 1, color: $r('app.color.glass_hairline') })
      .alignItems(VerticalAlign.Center)

      Text('筛选会话')
        .fontSize(TYPE_CAPTION_SM.size)
        .fontColor($r('app.color.text_tertiary'))
        .width('100%')
      Row({ space: 2 }) {
        this.ViewOptionRow('archive', 'hide', '隐藏已归档')
        this.ViewOptionRow('archive', 'show', '全部对话')
        this.ViewOptionRow('archive', 'only', '仅已归档')
      }
      .width('100%')
      .padding(3)
      .backgroundColor($r('app.color.glass_well'))
      .borderRadius(12)
      .border({ width: 1, color: $r('app.color.glass_hairline') })
      .alignItems(VerticalAlign.Center)
    }
    .width('100%')
    .padding({ left: 12, right: 12, top: 12, bottom: 12 })
    .backgroundEffect({
      radius: GLASS.radius,
      saturation: GLASS.saturation,
      brightness: GLASS.brightness,
      color: $r('app.color.glass_fill_strong'),
    })
    .borderRadius(20)
    .borderWidth(1)
    .borderColor($r('app.color.glass_stroke'))
    .shadow({ radius: 24, color: $r('app.color.glass_shadow'), offsetX: 0, offsetY: 6 })
    .alignItems(HorizontalAlign.Start)
    .id('view-options-overlay')
  }

  @Builder
  DrawerOverlay() {
    Row() {
      Column() {
        this.ShellSidebar()
      }
      .width(this.shellLayout().sidebarWidth)
      .height('100%')
      .borderWidth({ right: 1 })
      .borderColor($r('app.color.glass_hairline'))
      .transition(TransitionEffect.OPACITY.combine(TransitionEffect.translate({ x: -24 })))

      Column()
        .layoutWeight(1)
        .height('100%')
        .backgroundColor($r('app.color.scrim'))
        .accessibilityText('关闭导航')
        .focusable(false)
        .onClick(() => {
          this.closeDrawer();
        })
    }
    .width('100%')
    .height('100%')
    .alignItems(VerticalAlign.Top)
    .transition(TransitionEffect.OPACITY)
  }

  @Builder
  SessionActionOverlay() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor($r('app.color.scrim'))
        .onClick(() => {
          this.closeSessionMenu();
        })
        .accessibilityText('关闭会话操作菜单')

      Column({ space: 10 }) {
        Row() {
          Text('会话操作')
            .fontSize(TYPE_SUBTITLE.size)
            .fontWeight(FontWeight.Bold)
            .fontColor($r('app.color.text_primary'))
            .layoutWeight(1)
          Text('关闭')
            .id('session-menu-close')
            .fontSize(12)
            .fontColor($r('app.color.text_secondary'))
            .height(44)
            .padding({ left: 12, right: 12 })
            .textAlign(TextAlign.Center)
            .onClick(() => {
              this.closeSessionMenu();
            })
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)

        Text(this.sessionMenuTitle)
          .fontSize(17)
          .fontWeight(FontWeight.Bold)
          .fontColor($r('app.color.text_primary'))
          .width('100%')
          .maxLines(2)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
        Text(`${this.sessionMenuGroup} · ${this.sessionMenuCwd}`)
          .fontSize(12)
          .fontColor($r('app.color.text_secondary'))
          .lineHeight(18)
          .width('100%')
          .maxLines(2)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
        Text(`Session ID：${shortSessionId(this.sessionMenuId)}`)
          .fontSize(10)
          .fontColor($r('app.color.text_tertiary'))
          .width('100%')
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })

        if (!this.sessionMenuArchived) {
          Text('重命名会话')
            .id('session-menu-rename')
            .fontSize(15)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.brand_text'))
            .width('100%')
            .height(48)
            .textAlign(TextAlign.Center)
            .backgroundColor($r('app.color.brand_tint'))
            .borderRadius(14)
            .border({ width: 1, color: $r('app.color.glass_stroke') })
            .accessibilityText(`重命名会话 ${this.sessionMenuTitle}`)
            .onClick(() => {
              this.beginRenameFromMenu();
            })
        }
        Text(this.sessionMenuArchived ? '恢复会话' : '归档会话')
          .id('session-menu-archive')
          .fontSize(15)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.sessionMenuArchived ? $r('app.color.brand_text') : $r('app.color.warning'))
          .width('100%')
          .height(48)
          .textAlign(TextAlign.Center)
          .backgroundColor(this.sessionMenuArchived ? $r('app.color.brand_tint') : $r('app.color.warning_bg'))
          .borderRadius(14)
          .border({ width: 1, color: this.sessionMenuArchived ? $r('app.color.brand_border') : $r('app.color.warning_border') })
          .accessibilityText(`${this.sessionMenuArchived ? '恢复' : '归档'}会话 ${this.sessionMenuTitle}`)
          .onClick(() => {
            this.beginArchiveFromMenu();
          })
        Text('取消')
          .id('session-menu-cancel')
          .fontSize(13)
          .fontColor($r('app.color.text_secondary'))
          .width('100%')
          .height(44)
          .textAlign(TextAlign.Center)
          .backgroundColor($r('app.color.input_bg'))
          .borderRadius(14)
          .border({ width: 1, color: $r('app.color.glass_stroke') })
          .accessibilityText('取消会话操作')
          .onClick(() => {
            this.closeSessionMenu();
          })
        Text(this.sessionMenuArchived
          ? '当前提供恢复会话（一次 workspace/unarchiveSession + workspace/follow 新基线回读，不自动重试）。删除确认尚未接入（rc.3 无 session/delete）。'
          : '当前提供重命名（一次 session/rename + session/list 回读）与归档会话（一次 workspace/archiveSession + workspace/follow 新基线回读，不自动重试）。删除确认尚未接入（rc.3 无 session/delete）；待处理/未读、服务端分页/搜索仍为后续 P1-04 完整项（最近视图已提供本机每页 10 条分页）。')
          .fontSize(11)
          .fontColor($r('app.color.text_tertiary'))
          .lineHeight(16)
          .width('100%')
      }
      .width('100%')
      .padding({ left: this.shellLayout().gutter, right: this.shellLayout().gutter, top: 16, bottom: 20 + this.safeBottom })
      .backgroundEffect({
        radius: GLASS.radius,
        saturation: GLASS.saturation,
        brightness: GLASS.brightness,
        color: $r('app.color.glass_fill_strong'),
      })
      .borderRadius({ topLeft: RADIUS.xl, topRight: RADIUS.xl })
      .borderWidth({ top: 1, left: 1, right: 1 })
      .borderColor($r('app.color.glass_stroke'))
      .alignItems(HorizontalAlign.Start)
    }
    .width('100%')
    .height('100%')
  }

  @Builder
  ProjectMenuOverlay() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor($r('app.color.scrim'))
        .onClick(() => {
          this.closeProjectMenu();
        })
        .accessibilityText('关闭 Host 项目管理菜单')

      Column({ space: 10 }) {
        Row() {
          Text('Host 项目管理')
            .fontSize(TYPE_SUBTITLE.size)
            .fontWeight(FontWeight.Bold)
            .fontColor($r('app.color.text_primary'))
            .layoutWeight(1)
          Text('关闭')
            .id('project-menu-close')
            .fontSize(12)
            .fontColor($r('app.color.text_secondary'))
            .height(44)
            .padding({ left: 12, right: 12 })
            .textAlign(TextAlign.Center)
            .accessibilityText('关闭 Host 项目管理菜单')
            .onClick(() => {
              this.closeProjectMenu();
            })
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)

        Column({ space: 3 }) {
          Text(this.projectMenuName())
            .fontSize(16)
            .fontWeight(FontWeight.Bold)
            .fontColor($r('app.color.text_primary'))
            .width('100%')
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          Text(`Host 项目 · 第 ${this.projectMenuItemIndex() + 1} / ${this.wsItems.length} 位 · ${this.projectMenuMemberCount()} 个会话成员`)
            .fontSize(11)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(16)
            .width('100%')
          Text(this.projectMenuPath())
            .fontSize(11)
            .fontColor($r('app.color.text_tertiary'))
            .lineHeight(16)
            .width('100%')
            .maxLines(2)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
        }
        .width('100%')
        .padding(12)
        .backgroundColor($r('app.color.bg_base'))
        .borderRadius(14)
        .border({ width: 1, color: $r('app.color.glass_stroke') })
        .alignItems(HorizontalAlign.Start)

        Text('重命名项目')
          .id('project-menu-rename')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.brand_text'))
          .height(48)
          .width('100%')
          .textAlign(TextAlign.Center)
          .backgroundColor($r('app.color.brand_tint'))
          .borderRadius(14)
          .border({ width: 1, color: $r('app.color.glass_stroke') })
          .accessibilityText('重命名 Host 项目')
          .onClick(() => {
            this.beginProjectRename();
          })

        Row({ space: 8 }) {
          Text('上移项目')
            .id('project-menu-move-up')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_secondary'))
            .height(48)
            .layoutWeight(1)
            .textAlign(TextAlign.Center)
            .backgroundColor($r('app.color.input_bg'))
            .borderRadius(14)
            .border({ width: 1, color: $r('app.color.glass_stroke') })
            .opacity(this.projectMenuCanMove('up') ? 1 : 0.4)
            .enabled(this.projectMenuCanMove('up'))
            .accessibilityText('上移 Host 项目一位')
            .onClick(() => {
              this.beginProjectMove('up');
            })
          Text('下移项目')
            .id('project-menu-move-down')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_secondary'))
            .height(48)
            .layoutWeight(1)
            .textAlign(TextAlign.Center)
            .backgroundColor($r('app.color.input_bg'))
            .borderRadius(14)
            .border({ width: 1, color: $r('app.color.glass_stroke') })
            .opacity(this.projectMenuCanMove('down') ? 1 : 0.4)
            .enabled(this.projectMenuCanMove('down'))
            .accessibilityText('下移 Host 项目一位')
            .onClick(() => {
              this.beginProjectMove('down');
            })
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)

        Text('删除项目注册')
          .id('project-menu-delete')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.error'))
          .height(48)
          .width('100%')
          .textAlign(TextAlign.Center)
          .backgroundColor($r('app.color.error_bg'))
          .borderRadius(14)
          .border({ width: 1, color: $r('app.color.error_border') })
          .accessibilityText('删除 Host 项目注册（不删除目录/会话/消息）')
          .onClick(() => {
            this.beginProjectDelete();
          })

        Text('每个动作都会再次确认：只发一次对应的 workspace RPC，再用 workspace/follow 新基线回读项目 title/path/顺序/删除结果；不自动重试。删除仅移除项目注册，不删除目录、会话或消息。')
          .fontSize(11)
          .fontColor($r('app.color.text_tertiary'))
          .lineHeight(16)
          .width('100%')
      }
      .width('100%')
      .padding({ left: this.shellLayout().gutter, right: this.shellLayout().gutter, top: 16, bottom: 20 + this.safeBottom })
      .backgroundEffect({
        radius: GLASS.radius,
        saturation: GLASS.saturation,
        brightness: GLASS.brightness,
        color: $r('app.color.glass_fill_strong'),
      })
      .borderRadius({ topLeft: RADIUS.xl, topRight: RADIUS.xl })
      .borderWidth({ top: 1, left: 1, right: 1 })
      .borderColor($r('app.color.glass_stroke'))
      .alignItems(HorizontalAlign.Start)
    }
    .width('100%')
    .height('100%')
  }

  @Builder
  ProjectAdminDialogOverlay() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor($r('app.color.scrim'))
        .onClick(() => {
          this.closeProjectAdminDialog();
        })
        .accessibilityText('关闭 Host 项目操作对话框')

      Column({ space: 8 }) {
        Text(this.projectAdminTitle())
          .fontSize(17)
          .fontWeight(FontWeight.Bold)
          .fontColor($r('app.color.text_primary'))
          .width('100%')

        if (this.projectAdminOp === 'create') {
          Text('注册 Host 上已存在的目录为新项目；不调用手机文件选择器，也不创建目录。')
            .fontSize(12)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(18)
            .width('100%')
          TextInput({ text: this.projectAdminInput, placeholder: 'Host 上已存在目录的绝对路径，例如 D:\\dsh-fixtures\\p1-03d\\alpha' })
            .id('project-create-input')
            .fontSize(14)
            .fontColor($r('app.color.text_primary'))
            .placeholderColor($r('app.color.text_tertiary'))
            .backgroundColor($r('app.color.input_bg'))
            .borderRadius(14)
            .border({ width: 1, color: $r('app.color.glass_stroke') })
            .height(48)
            .width('100%')
            .enabled(!this.projectAdminBusy)
            .onChange((value: string) => {
              if (this.projectAdminBusy) {
                return;
              }
              this.projectAdminInput = value;
              if (this.projectAdminPhase === 'idle' || this.projectAdminPhase === 'rejected') {
                this.projectAdminError = '';
              }
            })
        } else if (this.projectAdminOp === 'rename') {
          Text(`当前：${this.projectAdminName} · ${sessionDisplayPath(this.projectAdminPath)}`)
            .fontSize(12)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(18)
            .width('100%')
            .maxLines(2)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          TextInput({ text: this.projectAdminInput, placeholder: '输入新的项目名（留空/未变化不提交）' })
            .id('project-rename-input')
            .fontSize(15)
            .fontColor($r('app.color.text_primary'))
            .placeholderColor($r('app.color.text_tertiary'))
            .backgroundColor($r('app.color.input_bg'))
            .borderRadius(14)
            .border({ width: 1, color: $r('app.color.glass_stroke') })
            .height(48)
            .width('100%')
            .enabled(!this.projectAdminBusy)
            .onChange((value: string) => {
              if (this.projectAdminBusy) {
                return;
              }
              this.projectAdminInput = value;
              if (this.projectAdminPhase === 'idle' || this.projectAdminPhase === 'rejected') {
                this.projectAdminError = '';
              }
            })
        } else {
          Text(`目标：${this.projectAdminName} · ${sessionDisplayPath(this.projectAdminPath)}`)
            .fontSize(12)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(18)
            .width('100%')
            .maxLines(2)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
        }

        if (this.projectAdminOp === 'delete' && (this.projectAdminPhase === 'idle' || this.projectAdminPhase === 'rejected')) {
          Text(this.projectAdminDeleteMemberText())
            .fontSize(12)
            .fontColor(this.projectAdminMemberCount > 0 ? $r('app.color.warning') : $r('app.color.text_secondary'))
            .lineHeight(18)
            .width('100%')
            .padding(10)
            .backgroundColor(this.projectAdminMemberCount > 0 ? $r('app.color.warning_bg') : $r('app.color.input_bg'))
            .borderRadius(10)
            .border({ width: 1, color: this.projectAdminMemberCount > 0 ? $r('app.color.warning') : $r('app.color.border') })
        }

        if (this.projectAdminOp !== 'delete') {
          Text(this.projectAdminHintText())
            .id('project-admin-hint')
            .fontSize(11)
            .fontColor(this.projectAdminOp === 'rename' && this.projectAdminRenameCheck().error.length > 0
              ? $r('app.color.error') : $r('app.color.text_tertiary'))
            .lineHeight(16)
            .width('100%')
        }

        if (this.projectAdminMessage.length > 0) {
          Text(this.projectAdminMessage)
            .fontSize(12)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(18)
            .width('100%')
        }
        if (this.projectAdminError.length > 0) {
          Text(this.projectAdminError)
            .id('project-admin-error')
            .fontSize(12)
            .fontColor($r('app.color.error'))
            .lineHeight(18)
            .width('100%')
            .padding(10)
            .backgroundColor($r('app.color.error_bg'))
            .borderRadius(10)
            .border({ width: 1, color: $r('app.color.error_border') })
        }

        Row({ space: 8 }) {
          Text(this.projectAdminPrimaryLabel())
            .id('project-admin-submit')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.brand_text'))
            .height(48)
            .layoutWeight(1)
            .textAlign(TextAlign.Center)
            .backgroundColor($r('app.color.brand_tint'))
            .borderRadius(14)
            .border({ width: 1, color: $r('app.color.glass_stroke') })
            .opacity(this.projectAdminPrimaryEnabled() ? 1 : 0.45)
            .enabled(this.projectAdminPrimaryEnabled())
            .accessibilityText(this.projectAdminPrimaryLabel())
            .onClick(() => {
              this.projectAdminPrimaryAction();
            })
          Text('取消')
            .id('project-admin-cancel')
            .fontSize(14)
            .fontColor($r('app.color.text_secondary'))
            .height(48)
            .width(88)
            .textAlign(TextAlign.Center)
            .backgroundColor($r('app.color.input_bg'))
            .borderRadius(14)
            .border({ width: 1, color: $r('app.color.glass_stroke') })
            .opacity(this.projectAdminBusy ? 0.45 : 1)
            .enabled(!this.projectAdminBusy)
            .accessibilityText('取消 Host 项目操作')
            .onClick(() => {
              this.closeProjectAdminDialog();
            })
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)

        Text(`Workspace ID：${this.projectAdminWorkspaceId.length > 0 ? this.shortProjectId(this.projectAdminWorkspaceId) : '（注册成功后回填）'}`)
          .fontSize(10)
          .fontColor($r('app.color.text_tertiary'))
          .width('100%')
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
      }
      .width('100%')
      .padding({ left: this.shellLayout().gutter, right: this.shellLayout().gutter, top: 16, bottom: 20 + this.safeBottom })
      .backgroundEffect({
        radius: GLASS.radius,
        saturation: GLASS.saturation,
        brightness: GLASS.brightness,
        color: $r('app.color.glass_fill_strong'),
      })
      .borderRadius({ topLeft: RADIUS.xl, topRight: RADIUS.xl })
      .borderWidth({ top: 1, left: 1, right: 1 })
      .borderColor($r('app.color.glass_stroke'))
      .alignItems(HorizontalAlign.Start)
    }
    .width('100%')
    .height('100%')
  }

  @Builder
  RenameDialogOverlay() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor($r('app.color.scrim'))
        .onClick(() => {
          this.closeRenameDialog();
        })
        .accessibilityText('关闭重命名对话框')

      Column({ space: 8 }) {
        Text('重命名会话')
          .fontSize(17)
          .fontWeight(FontWeight.Bold)
          .fontColor($r('app.color.text_primary'))
          .width('100%')
        Text(`当前：${this.renameTargetTitle} · ${this.renameTargetCwd}`)
          .fontSize(12)
          .fontColor($r('app.color.text_secondary'))
          .lineHeight(18)
          .width('100%')
          .maxLines(2)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
        TextInput({ text: this.renameInput, placeholder: '输入新标题（留空不提交）' })
          .id('rename-input')
          .fontSize(15)
          .fontColor($r('app.color.text_primary'))
          .placeholderColor($r('app.color.text_tertiary'))
          .backgroundColor($r('app.color.input_bg'))
          .borderRadius(14)
          .border({ width: 1, color: $r('app.color.glass_stroke') })
          .height(48)
          .width('100%')
          .enabled(!this.renameBusy)
          .onChange((value: string) => {
            if (this.renameBusy) {
              return;
            }
            this.renameInput = value;
            if (this.renamePhase === 'idle' || this.renamePhase === 'rejected') {
              this.renameError = '';
            }
          })

        if (this.renamePhase === 'idle' || this.renamePhase === 'rejected') {
          Text(this.renameInput.trim().length === 0
            ? '标题不能为空（只有空白也不行）；请输入至少一个可见字符。'
            : '服务端会归一化空白、清理控制字符并按字节上限截断（本部署 80 字节）；成功后按 session/list 回读标题。')
            .fontSize(11)
            .fontColor($r('app.color.text_tertiary'))
            .lineHeight(16)
            .width('100%')
        }
        if (this.renameMessage.length > 0) {
          Text(this.renameMessage)
            .fontSize(12)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(18)
            .width('100%')
        }
        if (this.renameError.length > 0) {
          Text(this.renameError)
            .fontSize(12)
            .fontColor($r('app.color.error'))
            .lineHeight(18)
            .width('100%')
            .padding(10)
            .backgroundColor($r('app.color.error_bg'))
            .borderRadius(10)
            .border({ width: 1, color: $r('app.color.error_border') })
        }

        Row({ space: 8 }) {
          Text(this.renamePrimaryLabel())
            .id('rename-submit')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.brand_text'))
            .height(48)
            .layoutWeight(1)
            .textAlign(TextAlign.Center)
            .backgroundColor($r('app.color.brand_tint'))
            .borderRadius(14)
            .border({ width: 1, color: $r('app.color.glass_stroke') })
            .opacity(this.renamePrimaryEnabled() ? 1 : 0.45)
            .enabled(this.renamePrimaryEnabled())
            .accessibilityText(this.renamePrimaryLabel())
            .onClick(() => {
              if (this.renameReadbackOnly()) {
                this.retryRenameReadback();
              } else {
                this.submitRename();
              }
            })
          Text('取消')
            .id('rename-cancel')
            .fontSize(14)
            .fontColor($r('app.color.text_secondary'))
            .height(48)
            .width(88)
            .textAlign(TextAlign.Center)
            .backgroundColor($r('app.color.input_bg'))
            .borderRadius(14)
            .border({ width: 1, color: $r('app.color.glass_stroke') })
            .opacity(this.renameBusy ? 0.45 : 1)
            .enabled(!this.renameBusy)
            .accessibilityText('取消重命名')
            .onClick(() => {
              this.closeRenameDialog();
            })
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)

        Text(`Session ID：${this.renameTargetId}`)
          .fontSize(10)
          .fontColor($r('app.color.text_tertiary'))
          .width('100%')
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
      }
      .width('100%')
      .padding({ left: this.shellLayout().gutter, right: this.shellLayout().gutter, top: 16, bottom: 20 + this.safeBottom })
      .backgroundEffect({
        radius: GLASS.radius,
        saturation: GLASS.saturation,
        brightness: GLASS.brightness,
        color: $r('app.color.glass_fill_strong'),
      })
      .borderRadius({ topLeft: RADIUS.xl, topRight: RADIUS.xl })
      .borderWidth({ top: 1, left: 1, right: 1 })
      .borderColor($r('app.color.glass_stroke'))
      .alignItems(HorizontalAlign.Start)
    }
    .width('100%')
    .height('100%')
  }

  @Builder
  ConnectionDetailRow(id: string, label: string, value: string) {
    Row({ space: 8 }) {
      Text(label)
        .fontSize(TYPE_MICRO.size)
        .fontColor($r('app.color.text_tertiary'))
        .width(76)
      Text(value)
        .id(id)
        .fontSize(12)
        .fontColor($r('app.color.text_primary'))
        .layoutWeight(1)
        .maxLines(2)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
    }
    .width('100%')
    .alignItems(VerticalAlign.Top)
  }

  @Builder
  ConnectionDetailOverlay() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor($r('app.color.scrim'))
        .onClick(() => {
          this.closeConnectionDetail();
        })
        .accessibilityText('关闭连接详情')

      Column({ space: 8 }) {
        Row({ space: 8 }) {
          Text('连接详情')
            .fontSize(17)
            .fontWeight(FontWeight.Bold)
            .fontColor($r('app.color.text_primary'))
            .layoutWeight(1)
          Text('只读')
            .fontSize(TYPE_MICRO.size)
            .fontColor($r('app.color.on_brand_tint'))
            .padding({ left: 8, right: 8, top: 3, bottom: 3 })
            .backgroundColor($r('app.color.brand_tint'))
            .borderRadius(999)
          Text('关闭')
            .id('connection-detail-close')
            .fontSize(13)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.brand_text'))
            .height(48)
            .padding({ left: 12, right: 12 })
            .textAlign(TextAlign.Center)
            .backgroundColor($r('app.color.brand_tint'))
            .borderRadius(14)
            .border({ width: 1, color: $r('app.color.glass_stroke') })
            .accessibilityText('关闭连接详情')
            .onClick(() => {
              this.closeConnectionDetail();
            })
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)

        Column({ space: 6 }) {
          this.ConnectionDetailRow('connection-detail-origin', 'Host 地址', this.connectionDetail().originText)
          this.ConnectionDetailRow('connection-detail-authority', 'Authority', this.connectionDetail().authorityText)
          this.ConnectionDetailRow('connection-detail-status', '连接状态', this.connectionDetail().statusLabel)
          Text(this.connectionDetail().statusDetail)
            .id('connection-detail-status-detail')
            .fontSize(11)
            .fontColor($r('app.color.text_tertiary'))
            .lineHeight(16)
            .width('100%')
        }
        .width('100%')
        .padding(12)
        .backgroundColor($r('app.color.input_bg'))
        .borderRadius(14)
        .alignItems(HorizontalAlign.Start)

        Column({ space: 4 }) {
          Text(this.connectionDetail().listLabel)
            .id('connection-detail-list')
            .fontSize(13)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_primary'))
            .width('100%')
          Text(this.connectionDetail().listDetail)
            .id('connection-detail-list-detail')
            .fontSize(11)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(16)
            .width('100%')
          if (this.connectionDetail().hasListError) {
            Text('上次刷新失败；可点下方只读刷新重试，不自动重试。')
              .id('connection-detail-list-error')
              .fontSize(11)
              .fontColor($r('app.color.error'))
              .lineHeight(16)
              .width('100%')
          }
        }
        .width('100%')
        .padding(12)
        .backgroundColor($r('app.color.input_bg'))
        .borderRadius(14)
        .alignItems(HorizontalAlign.Start)

        Column({ space: 4 }) {
          Text(this.connectionDetail().projectLabel)
            .id('connection-detail-project')
            .fontSize(13)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_primary'))
            .width('100%')
          Text(this.connectionDetail().projectDetail)
            .id('connection-detail-project-detail')
            .fontSize(11)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(16)
            .width('100%')
          if (this.connectionDetail().projectNote.length > 0) {
            Text(this.connectionDetail().projectNote)
              .id('connection-detail-project-note')
              .fontSize(11)
              .fontColor($r('app.color.text_tertiary'))
              .lineHeight(16)
              .width('100%')
          }
        }
        .width('100%')
        .padding(12)
        .backgroundColor($r('app.color.input_bg'))
        .borderRadius(14)
        .alignItems(HorizontalAlign.Start)

        Text(this.connectionDetail().footNote)
          .id('connection-detail-footnote')
          .fontSize(11)
          .fontColor($r('app.color.text_tertiary'))
          .lineHeight(16)
          .width('100%')

        Row({ space: 8 }) {
          Text(this.connectionDetail().refreshLabel)
            .id('connection-detail-refresh')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.brand_text'))
            .height(48)
            .layoutWeight(1)
            .textAlign(TextAlign.Center)
            .backgroundColor($r('app.color.brand_tint'))
            .borderRadius(14)
            .border({ width: 1, color: $r('app.color.glass_stroke') })
            .opacity(this.connectionDetail().canRefresh ? 1 : 0.45)
            .enabled(this.connectionDetail().canRefresh)
            .accessibilityText(this.connectionDetail().refreshLabel)
            .onClick(() => {
              this.refreshFromConnectionDetail();
            })
          Text('设置与关于')
            .id('connection-detail-settings')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_secondary'))
            .height(48)
            .width(112)
            .textAlign(TextAlign.Center)
            .backgroundColor($r('app.color.input_bg'))
            .borderRadius(14)
            .border({ width: 1, color: $r('app.color.glass_stroke') })
            .accessibilityText('打开设置与关于')
            .onClick(() => {
              this.openSettingsFromConnectionDetail();
            })
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)
      }
      .width('100%')
      .padding({ left: 16, right: 16, top: 14, bottom: 20 + this.safeBottom })
      .backgroundEffect({
        radius: GLASS.radius,
        saturation: GLASS.saturation,
        brightness: GLASS.brightness,
        color: $r('app.color.glass_fill_strong'),
      })
      .borderRadius({ topLeft: RADIUS.xl, topRight: RADIUS.xl })
      .borderWidth({ top: 1, left: 1, right: 1 })
      .borderColor($r('app.color.glass_stroke'))
      .alignItems(HorizontalAlign.Start)
    }
    .width('100%')
    .height('100%')
  }

  @Builder
  ArchiveDialogOverlay() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor($r('app.color.scrim'))
        .onClick(() => {
          this.closeArchiveDialog();
        })
        .accessibilityText('关闭归档确认对话框')

      Column({ space: 8 }) {
        Text(this.archiveDesiredArchived ? '归档会话' : '恢复会话')
          .fontSize(17)
          .fontWeight(FontWeight.Bold)
          .fontColor($r('app.color.text_primary'))
          .width('100%')
        Text(`目标：${this.archiveTargetTitle} · ${this.archiveTargetCwd}`)
          .fontSize(12)
          .fontColor($r('app.color.text_secondary'))
          .lineHeight(18)
          .width('100%')
          .maxLines(2)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
        Text(this.archiveDesiredArchived
          ? '归档只把该会话加入 workspace 的已归档集合（archivedSessionIds），不删除会话或消息；默认列表将隐藏该会话，可在「已归档」视图恢复。'
          : '恢复只把该会话从 workspace 的已归档集合移除，不删除会话或消息；恢复后回到默认列表。')
          .fontSize(12)
          .fontColor($r('app.color.text_secondary'))
          .lineHeight(18)
          .width('100%')
        Text('只发一次 workspace/archiveSession 或 workspace/unarchiveSession；成功后重新打开 workspace/follow 读取新基线核对归档集合。拒绝/不确定不会自动重试。')
          .fontSize(11)
          .fontColor($r('app.color.text_tertiary'))
          .lineHeight(16)
          .width('100%')
        if (this.archiveMessage.length > 0) {
          Text(this.archiveMessage)
            .fontSize(12)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(18)
            .width('100%')
        }
        if (this.archiveError.length > 0) {
          Text(this.archiveError)
            .fontSize(12)
            .fontColor($r('app.color.error'))
            .lineHeight(18)
            .width('100%')
            .padding(10)
            .backgroundColor($r('app.color.error_bg'))
            .borderRadius(10)
            .border({ width: 1, color: $r('app.color.error_border') })
        }

        Row({ space: 8 }) {
          Text(this.archivePrimaryLabel())
            .id('archive-submit')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.brand_text'))
            .height(48)
            .layoutWeight(1)
            .textAlign(TextAlign.Center)
            .backgroundColor($r('app.color.brand_tint'))
            .borderRadius(14)
            .border({ width: 1, color: $r('app.color.glass_stroke') })
            .opacity(this.archivePrimaryEnabled() ? 1 : 0.45)
            .enabled(this.archivePrimaryEnabled())
            .accessibilityText(this.archivePrimaryLabel())
            .onClick(() => {
              if (this.archiveIsReadbackOnly()) {
                this.retryArchiveReadback();
              } else {
                this.submitArchive();
              }
            })
          Text('取消')
            .id('archive-cancel')
            .fontSize(14)
            .fontColor($r('app.color.text_secondary'))
            .height(48)
            .width(88)
            .textAlign(TextAlign.Center)
            .backgroundColor($r('app.color.input_bg'))
            .borderRadius(14)
            .border({ width: 1, color: $r('app.color.glass_stroke') })
            .opacity(this.archiveBusy ? 0.45 : 1)
            .enabled(!this.archiveBusy)
            .accessibilityText('取消归档操作')
            .onClick(() => {
              this.closeArchiveDialog();
            })
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)

        Text(`Session ID：${this.archiveTargetId}`)
          .fontSize(10)
          .fontColor($r('app.color.text_tertiary'))
          .width('100%')
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
      }
      .width('100%')
      .padding({ left: this.shellLayout().gutter, right: this.shellLayout().gutter, top: 16, bottom: 20 + this.safeBottom })
      .backgroundEffect({
        radius: GLASS.radius,
        saturation: GLASS.saturation,
        brightness: GLASS.brightness,
        color: $r('app.color.glass_fill_strong'),
      })
      .borderRadius({ topLeft: RADIUS.xl, topRight: RADIUS.xl })
      .borderWidth({ top: 1, left: 1, right: 1 })
      .borderColor($r('app.color.glass_stroke'))
      .alignItems(HorizontalAlign.Start)
    }
    .width('100%')
    .height('100%')
  }

  @Builder
  InteractionPromptPanel() {
    InteractionPromptView({
      interactions: this.remoteInteractions,
      records: this.historyRecords,
      sessionId: this.historySessionId,
      channelState: this.remoteEventState,
      channelMessage: this.remoteEventMessage,
      otherCount: countOtherOpenInteractions(this.remoteInteractions, this.historySessionId),
      continued: this.continuedQuestions,
      continuedNotice: this.continuedNotice,
      onApprove: (eventId: string) => {
        this.onInteractionApprove(eventId);
      },
      onReject: (eventId: string) => {
        this.onInteractionReject(eventId);
      },
      onAnswer: (eventId: string, answer: RemoteQuestionAnswerValue) => {
        this.onInteractionAnswer(eventId, answer);
      },
      onEngage: (eventId: string) => {
        this.onInteractionEngage(eventId);
      },
      onContinuedAnswer: (callId: string, answer: RemoteQuestionAnswerValue) => {
        this.onContinuedAnswer(callId, answer);
      },
      onHoldTimeout: (eventId: string) => {
        this.onInteractionHoldTimeout(eventId);
      },
      onReconnect: () => {
        this.startRemoteEvents();
      },
    })
  }

  /** List screen: channel status (error + manual reconnect) and count-only other sessions. */
  @Builder
  InteractionListHint() {
    InteractionPromptView({
      interactions: this.remoteInteractions,
      records: [],
      sessionId: '',
      channelState: this.remoteEventState,
      channelMessage: this.remoteEventMessage,
      otherCount: countOtherOpenInteractions(this.remoteInteractions, ''),
      onApprove: (eventId: string) => {
        this.onInteractionApprove(eventId);
      },
      onReject: (eventId: string) => {
        this.onInteractionReject(eventId);
      },
      onAnswer: (eventId: string, answer: RemoteQuestionAnswerValue) => {
        this.onInteractionAnswer(eventId, answer);
      },
      onReconnect: () => {
        this.startRemoteEvents();
      },
    })
  }

  private interactionPanelVisible(): boolean {
    if (this.remoteEventState === 'error') {
      return true;
    }
    const sessionId: string = this.historySessionId;
    if (visibleInteractionsForSession(this.remoteInteractions, sessionId).length > 0) {
      return true;
    }
    for (let index = 0; index < this.continuedQuestions.length; index++) {
      if (this.continuedQuestions[index].agentId === sessionId) {
        return true;
      }
    }
    return countOtherOpenInteractions(this.remoteInteractions, sessionId) > 0;
  }

  /**
   * P2-06 T4: read-channel reconnect status. Shown on list + history while the
   * channel is waiting for the backoff retry / reconnecting, and briefly after
   * it recovers; hidden when the channel is healthy again.
   */
  @Builder
  ReadReconnectBanner() {
    Row({ space: 8 }) {
      Circle()
        .width(7)
        .height(7)
        .fill(this.readReconnectPhase === 'recovered' ? $r('app.color.brand') : $r('app.color.warning'))
      Text(this.readReconnectBannerText())
        .id('read-reconnect-text')
        .fontSize(TYPE_CAPTION_SM.size)
        .fontColor($r('app.color.text_primary'))
        .lineHeight(18)
        .layoutWeight(1)
    }
    .id('read-reconnect-banner')
    .width('100%')
    .padding({ left: 12, right: 12, top: 8, bottom: 8 })
    .backgroundColor(this.readReconnectPhase === 'recovered'
      ? $r('app.color.brand_tint') : $r('app.color.warning_bg'))
    .border({
      width: 1,
      color: this.readReconnectPhase === 'recovered'
        ? $r('app.color.brand_border') : $r('app.color.warning_border'),
    })
    .alignItems(VerticalAlign.Center)
    .accessibilityGroup(true)
    .accessibilityText(this.readReconnectBannerText())
  }

  @Builder
  ConnectionStatusScreen() {
    Column({ space: 14 }) {
      Blank()
      Image($r('app.media.brand_mark'))
        .width(48)
        .height(48)
        .opacity(0.85)
      if (this.probing) {
        LoadingProgress()
          .width(26)
          .height(26)
          .color($r('app.color.brand'))
        Text('正在连接 DSH…')
          .fontSize(20)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_primary'))
      } else {
        Text(this.phaseLabel())
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .fontColor($r('app.color.text_primary'))
      }
      if (this.message.length > 0) {
        Text(this.message)
          .fontSize(14)
          .fontColor($r('app.color.text_secondary'))
          .lineHeight(22)
          .textAlign(TextAlign.Center)
          .width('100%')
      }
      if (!this.probing) {
        if (this.phase === 'unauthorized') {
          Button({ type: ButtonType.Capsule, stateEffect: true }) {
            Text('重新配对')
              .fontSize(16)
              .fontWeight(FontWeight.Medium)
              .fontColor($r('app.color.on_brand'))
          }
          .width(220)
          .height(48)
          .padding(0)
          .backgroundColor($r('app.color.brand'))
          .onClick(() => {
            this.onNeedPair();
          })
          Text('重试')
            .fontSize(14)
            .fontColor($r('app.color.brand_text'))
            .padding({ left: 16, right: 16, top: 10, bottom: 10 })
            .onClick(() => {
              this.retry();
            })
        } else {
          Button({ type: ButtonType.Capsule, stateEffect: true }) {
            Text('重试')
              .fontSize(16)
              .fontWeight(FontWeight.Medium)
              .fontColor($r('app.color.on_brand'))
          }
          .width(220)
          .height(48)
          .padding(0)
          .backgroundColor($r('app.color.brand'))
          .onClick(() => {
            this.retry();
          })
        }
      }
      Text(this.authority)
        .fontSize(12)
        .fontColor($r('app.color.text_tertiary'))
      Blank()
    }
    .width('100%')
    .layoutWeight(1)
    .padding({ left: 24, right: 24, top: 24, bottom: 24 })
    .alignItems(HorizontalAlign.Center)
  }

  @Builder
  HomeScreen() {
    Column({ space: 10 }) {
      if (this.listLoading || (!this.listLoaded && this.listError.length === 0)) {
        Column({ space: 10 }) {
          LoadingProgress()
            .width(26)
            .height(26)
            .color($r('app.color.brand'))
          Text('正在打开最近会话…')
            .fontSize(13)
            .fontColor($r('app.color.text_secondary'))
        }
        .width('100%')
        .padding({ top: 48, bottom: 48 })
        .alignItems(HorizontalAlign.Center)
      } else if (this.listError.length > 0) {
        Column({ space: 8 }) {
          Text('会话列表加载失败')
            .fontSize(15)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.error'))
            .width('100%')
          Text(this.listError)
            .fontSize(13)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(20)
            .width('100%')
          this.SecondaryButton('重试', () => {
            this.loadSessions();
          })
        }
        .width('100%')
        .padding(16)
        .backgroundColor($r('app.color.error_bg'))
        .borderRadius(20)
        .border({ width: 1, color: $r('app.color.error_border') })
        .alignItems(HorizontalAlign.Start)
      } else if (this.sessions.length === 0) {
        Column({ space: 8 }) {
          Text('还没有会话')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_primary'))
            .width('100%')
          Text('打开左侧工作区，在项目右侧点 ＋ 即可新建并进入会话。')
            .fontSize(13)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(20)
            .width('100%')
          if (!this.shellFixed()) {
            this.SecondaryButton('打开工作区', () => {
              this.toggleDrawer();
            })
          }
        }
        .width('100%')
        .padding(18)
        .backgroundColor($r('app.color.glass_fill'))
        .borderRadius(20)
        .border({ width: 1, color: $r('app.color.glass_stroke') })
        .alignItems(HorizontalAlign.Start)
      } else if (filterSidebarSessions(this.sessions).length === 0) {
        Column({ space: 8 }) {
          Text('没有可显示的会话')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_primary'))
            .width('100%')
          Text('当前筛选下没有活跃会话；打开左侧工作区，可在“视图”里切换归档筛选。')
            .fontSize(13)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(20)
            .width('100%')
          if (!this.shellFixed()) {
            this.SecondaryButton('打开工作区', () => {
              this.toggleDrawer();
            })
          }
        }
        .width('100%')
        .padding(18)
        .backgroundColor($r('app.color.glass_fill'))
        .borderRadius(20)
        .border({ width: 1, color: $r('app.color.glass_stroke') })
        .alignItems(HorizontalAlign.Start)
      } else {
        Column({ space: 8 }) {
          Text('选择一个会话')
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_primary'))
            .width('100%')
          Text('项目和会话都在左侧“工作区”侧栏里；选一个即可继续对话。')
            .fontSize(13)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(20)
            .width('100%')
          if (!this.shellFixed()) {
            this.SecondaryButton('打开工作区', () => {
              this.toggleDrawer();
            })
          }
        }
        .width('100%')
        .padding(18)
        .backgroundColor($r('app.color.glass_fill'))
        .borderRadius(20)
        .border({ width: 1, color: $r('app.color.glass_stroke') })
        .alignItems(HorizontalAlign.Start)
      }

      if (this.createPhase !== 'idle') {
        Column({ space: 6 }) {
          Text(this.createPhase === 'success' ? '会话已新建'
            : this.createPhase === 'creating' ? '正在新建会话'
              : this.createPhase === 'uncertain' ? '新建回执待确认' : '新建未完成')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.createPhase === 'success' ? $r('app.color.brand_text')
              : this.createPhase === 'error' ? $r('app.color.error') : $r('app.color.warning'))
            .width('100%')
          Text(this.createMessage)
            .fontSize(12)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(18)
            .width('100%')
          if (this.createPhase === 'success' && this.createdSessionId.length > 0) {
            Row({ space: 8 }) {
              Text('打开新会话')
                .id('home-create-open-session')
                .fontSize(12)
                .fontWeight(FontWeight.Medium)
                .fontColor($r('app.color.brand_text'))
                .height(44)
                .padding({ left: 14, right: 14 })
                .textAlign(TextAlign.Center)
                .backgroundColor($r('app.color.glass_fill'))
                .borderRadius(14)
                .border({ width: 1, color: $r('app.color.glass_stroke') })
                .onClick(() => {
                  this.openCreatedSession();
                })
              Text('关闭')
                .id('home-create-dismiss-notice')
                .fontSize(12)
                .fontColor($r('app.color.text_secondary'))
                .height(44)
                .padding({ left: 14, right: 14 })
                .textAlign(TextAlign.Center)
                .backgroundColor($r('app.color.glass_fill'))
                .borderRadius(14)
                .border({ width: 1, color: $r('app.color.glass_stroke') })
                .onClick(() => {
                  this.dismissCreateNotice();
                })
            }
            .width('100%')
            .alignItems(VerticalAlign.Center)
          } else if (this.createPhase === 'error' || this.createPhase === 'uncertain') {
            Text('回读会话列表')
              .id('home-create-reload-list')
              .fontSize(12)
              .fontWeight(FontWeight.Medium)
              .fontColor($r('app.color.text_primary'))
              .height(44)
              .padding({ left: 14, right: 14 })
              .textAlign(TextAlign.Center)
              .backgroundColor($r('app.color.glass_fill'))
              .borderRadius(14)
              .border({ width: 1, color: $r('app.color.glass_stroke') })
              .onClick(() => {
                this.retryCreateReadback();
              })
          }
        }
        .width('100%')
        .padding(12)
        .backgroundColor(this.createPhase === 'success' ? $r('app.color.brand_tint')
          : this.createPhase === 'error' ? $r('app.color.error_bg') : $r('app.color.warning_bg'))
        .borderRadius(14)
        .border({
          width: 1,
          color: this.createPhase === 'success' ? $r('app.color.brand_border')
            : this.createPhase === 'error' ? $r('app.color.error_border') : $r('app.color.warning_border'),
        })
        .alignItems(HorizontalAlign.Start)
      }

      if (this.projectNoticeMessage.length > 0) {
        Row({ space: 8 }) {
          Column({ space: 2 }) {
            Text('项目已更新')
              .fontSize(13)
              .fontWeight(FontWeight.Medium)
              .fontColor($r('app.color.brand_text'))
              .width('100%')
            Text(this.projectNoticeMessage)
              .fontSize(12)
              .fontColor($r('app.color.text_secondary'))
              .lineHeight(18)
              .width('100%')
          }
          .layoutWeight(1)
          .alignItems(HorizontalAlign.Start)
          Text('知道了')
            .fontSize(12)
            .fontColor($r('app.color.brand_text'))
            .height(44)
            .padding({ left: 10, right: 10 })
            .textAlign(TextAlign.Center)
            .onClick(() => {
              this.dismissProjectNotice();
            })
        }
        .width('100%')
        .padding(12)
        .backgroundColor($r('app.color.brand_tint'))
        .borderRadius(14)
        .border({ width: 1, color: $r('app.color.glass_stroke') })
        .alignItems(VerticalAlign.Center)
      }

      Row().height(16)
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }

  @Builder
  ShellMain() {
    Column() {
      if (this.screen === 'history') {
        Column() {
          this.HistoryScreen()
        }
        .width('100%')
        .layoutWeight(1)
        .padding({ left: this.shellLayout().gutter, right: this.shellLayout().gutter, top: 12 })
        .alignItems(HorizontalAlign.Start)
        // The wrapper is always present so conditional panel content never
        // changes the ComposerBar's sibling position (no focus/IME reset).
        Column() {
          if (this.interactionPanelVisible()) {
            Scroll() {
              Column() {
                this.InteractionPromptPanel()
              }
              .width('100%')
              .padding({ left: this.shellLayout().gutter, right: this.shellLayout().gutter, top: 6, bottom: 4 })
            }
            .width('100%')
            .constraintSize({ maxHeight: 340 })
            .scrollBar(BarState.Off)
            .edgeEffect(EdgeEffect.Spring)
          }
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)
        this.ComposerBar()
      } else if (this.screen === 'tasks') {
        Scroll() {
          Column() {
            this.TasksScreen()
            Row().height(24)
          }
          .width('100%')
          .padding({ left: this.shellLayout().gutter, right: this.shellLayout().gutter, top: 12 })
        }
        .width('100%')
        .layoutWeight(1)
        .scrollBar(BarState.Off)
        .edgeEffect(EdgeEffect.Spring)
        .align(Alignment.TopStart)
      } else if (this.screen === 'list') {
        Scroll() {
          Column() {
            this.InteractionListHint()
            this.HomeScreen()
            Row().height(24)
          }
          .width('100%')
          .padding({ left: this.shellLayout().gutter, right: this.shellLayout().gutter, top: 12 })
        }
        .width('100%')
        .layoutWeight(1)
        .scrollBar(BarState.Off)
        .edgeEffect(EdgeEffect.Spring)
        .align(Alignment.TopStart)
      } else {
        this.ConnectionStatusScreen()
      }
    }
    .width('100%')
    .height('100%')
  }

  @Builder
  HistoryScreen() {
    Column({ space: 10 }) {
      if (this.historyLoading) {
        Column({ space: 10 }) {
          LoadingProgress()
            .width(26)
            .height(26)
            .color($r('app.color.brand'))
          Text('正在加载对话…')
            .fontSize(13)
            .fontColor($r('app.color.text_secondary'))
        }
        .width('100%')
        .padding(24)
        .alignItems(HorizontalAlign.Center)
      } else if (this.historyError.length > 0) {
        Column({ space: 10 }) {
          Text(this.historyErrorKind === 'not-found' ? '会话不存在' : '对话加载失败')
            .fontSize(15)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.error'))
          Text(this.historyError)
            .fontSize(13)
            .fontColor($r('app.color.text_secondary'))
            .lineHeight(20)
            .width('100%')
          if (this.historyErrorKind === 'not-found') {
            Text('这个会话可能已在电脑端删除。')
              .fontSize(12)
              .fontColor($r('app.color.text_tertiary'))
              .lineHeight(19)
              .width('100%')
          }
          this.SecondaryButton('打开会话列表', () => {
            if (!this.shellFixed()) {
              this.toggleDrawer();
            } else {
              this.backToList();
            }
          })
          if (this.historyErrorKind !== 'not-found') {
            this.SecondaryButton('重试', () => {
              this.loadHistory();
            })
          }
        }
        .width('100%')
        .padding(16)
        .backgroundColor($r('app.color.error_bg'))
        .borderRadius(20)
        .border({ width: 1, color: $r('app.color.error_border') })
        .alignItems(HorizontalAlign.Start)
      } else if (this.historyLoaded) {
        if (this.historyEntries.length === 0) {
          Column({ space: 8 }) {
            Text('还没有消息')
              .fontSize(16)
              .fontWeight(FontWeight.Medium)
              .fontColor($r('app.color.text_primary'))
            Text('在下方输入消息，开始和 DSH 对话。')
              .fontSize(13)
              .fontColor($r('app.color.text_secondary'))
              .lineHeight(20)
              .width('100%')
          }
          .width('100%')
          .padding(18)
          .alignItems(HorizontalAlign.Start)
        } else {
          ConversationView({
            sessionId: this.historySessionId,
            initialAnchorKey: this.readingAnchorKeyFor(this.historySessionId),
            initialAnchorOffset: this.readingAnchorOffsetFor(this.historySessionId),
            initialAnchorIndex: this.readingAnchorIndexFor(this.historySessionId),
            initialAnchorBlockIndex: this.readingAnchorBlockIndexFor(this.historySessionId),
            initialAnchorBlockFraction: this.readingAnchorBlockFractionFor(this.historySessionId),
            entries: this.historyEntries,
            changeCards: this.changeCards,
            streamingText: this.convStreamingText,
            streamingReasoning: this.convStreamingReasoning,
            streaming: this.convStreaming,
            turnRunning: this.composerTurnRunning,
            liveState: this.convLiveState,
            hasMore: this.historyHasMore,
            olderLoading: this.historyOlderLoading,
            olderError: this.historyOlderError,
            footerText: '',
            updateTick: this.convTick,
            historyReloadVersion: this.historyReloadVersion,
            onAnchorChange: (sessionId: string, anchor: ReadingAnchor | null) => {
              this.storeReadingAnchor(sessionId, anchor);
            },
            onLoadOlder: () => {
              this.loadOlderHistory();
            },
            onReconnect: () => {
              this.startConversationFollow(this.historySessionId);
              this.startRemoteEvents();
            },
            onOpenChangeFile: (seq: number, fileIndex: number) => {
              this.openChangeReview(seq, fileIndex);
            },
            onRetryChange: (seq: number) => {
              this.retryChangeCard(seq);
            },
          })
        }
      }
    }
    .width('100%')
    .layoutWeight(1)
    .alignItems(HorizontalAlign.Start)
  }

  // -------------------------------------------------------------------------
  // P1-03g: read-only connection details sheet. All values come from current
  // page state; open/close/refresh reuse existing read-only loads, and settings
  // delegates to the existing app settings sheet. No new RPC/write is added.
  // -------------------------------------------------------------------------
  private connectionDetail(): ConnectionDetailView {
    return buildConnectionDetail({
      origin: this.origin,
      authority: this.authority,
      phase: this.phase,
      generation: this.generation,
      listLoaded: this.listLoaded,
      listLoading: this.listLoading,
      listError: this.listError,
      sessionCount: this.sessions.length,
      listFetchedAt: this.listFetchedAt,
      listElapsedMs: this.listElapsedMs,
      listVersion: this.listVersion,
      wsFollowState: this.wsFollowState,
      projectCount: this.wsItems.length,
      archivedCount: this.archivedIds.length,
      pinnedCount: this.wsPinnedIds.length,
      wsTreeRev: this.wsTreeRev,
    });
  }

  private openConnectionDetail(): void {
    if (this.connectionDetailOpen) {
      return;
    }
    this.closeDrawer();
    this.connectionDetailOpen = true;
  }

  private closeConnectionDetail(): void {
    this.connectionDetailOpen = false;
  }

  private refreshFromConnectionDetail(): void {
    if (!this.connectionDetail().canRefresh) {
      return;
    }
    this.loadSessions();
  }

  private modelPickerOptions(): ModelSelectOption[] {
    return modelSelectOptions(this.modelCatalog);
  }

  @Builder
  ModelPickerOverlay() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor($r('app.color.scrim'))
        .onClick(() => {
          this.closeModelPicker();
        })
        .accessibilityText('关闭模型选择')

      Column({ space: 8 }) {
        Row({ space: 8 }) {
          Column({ space: 2 }) {
            Text('模型与推理等级')
              .fontSize(17)
              .fontWeight(FontWeight.Bold)
              .fontColor($r('app.color.text_primary'))
            Text('由 Host models/catalog 提供；按会话选择，Host 可能同时保存为默认')
              .fontSize(TYPE_MICRO.size)
              .fontColor($r('app.color.text_tertiary'))
              .lineHeight(16)
              .maxLines(2)
          }
          .layoutWeight(1)
          .alignItems(HorizontalAlign.Start)
          Text('关闭')
            .id('model-picker-close')
            .fontSize(13)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.brand_text'))
            .height(48)
            .padding({ left: 12, right: 12 })
            .textAlign(TextAlign.Center)
            .backgroundColor($r('app.color.brand_tint'))
            .borderRadius(14)
            .border({ width: 1, color: $r('app.color.glass_stroke') })
            .accessibilityText('关闭模型选择')
            .onClick(() => {
              this.closeModelPicker();
            })
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)

        if (this.modelCatalogLoading) {
          Text('正在读取模型目录…')
            .fontSize(TYPE_CAPTION.size)
            .fontColor($r('app.color.text_secondary'))
            .width('100%')
        } else if (this.modelCatalogError.length > 0) {
          Text('模型目录读取失败：' + this.modelCatalogError)
            .fontSize(TYPE_CAPTION.size)
            .fontColor($r('app.color.error'))
            .lineHeight(19)
            .width('100%')
          Button('重试读取模型目录')
            .id('model-catalog-retry')
            .fontSize(13)
            .height(40)
            .backgroundColor($r('app.color.input_bg'))
            .fontColor($r('app.color.text_primary'))
            .onClick(() => {
              this.retryModelPickerReads();
            })
        }

        if (this.modelReadState === 'loading') {
          Text('正在读取当前会话的模型选择…')
            .id('model-read-loading')
            .fontSize(TYPE_MICRO.size)
            .fontColor($r('app.color.text_tertiary'))
            .width('100%')
        } else if (this.modelReadState === 'failed') {
          Row({ space: 8 }) {
            Text('当前会话模型状态读取失败；仍可尝试选择（Host 会校验）。')
              .fontSize(TYPE_MICRO.size)
              .fontColor($r('app.color.text_secondary'))
              .lineHeight(17)
              .layoutWeight(1)
            Text('重读')
              .id('model-state-retry')
              .fontSize(TYPE_MICRO.size)
              .fontColor($r('app.color.brand_text'))
              .padding({ left: 8, right: 8, top: 6, bottom: 6 })
              .accessibilityText('重读当前会话模型状态')
              .onClick(() => {
                this.retryModelPickerReads();
              })
          }
          .width('100%')
          .alignItems(VerticalAlign.Center)
        } else if (this.modelReadState === 'ok') {
          Text('当前：' + this.modelChoiceLabel + (this.modelRecorded ? '（会话记录）' : '（默认/未记录）'))
            .id('model-current-line')
            .fontSize(TYPE_CAPTION.size)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_primary'))
            .width('100%')
            .maxLines(2)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
        }

        if (this.modelSelectError.length > 0) {
          Text(this.modelSelectError)
            .id('model-select-error')
            .fontSize(TYPE_CAPTION.size)
            .fontColor($r('app.color.error'))
            .lineHeight(19)
            .width('100%')
            .padding(10)
            .backgroundColor($r('app.color.error_bg'))
            .borderRadius(10)
            .border({ width: 1, color: $r('app.color.error_border') })
        }

        if (this.modelCatalogLoaded) {
          if (this.modelPickerOptions().length === 0) {
            Text('Host 模型目录为空；没有可选项，当前选择保持不变。')
              .id('model-options-empty')
              .fontSize(TYPE_CAPTION.size)
              .fontColor($r('app.color.text_secondary'))
              .lineHeight(19)
              .width('100%')
          } else {
            Scroll() {
              Column({ space: 6 }) {
                ForEach(this.modelPickerOptions(), (option: ModelSelectOption, index: number) => {
                  Row({ space: 8 }) {
                    Column({ space: 2 }) {
                      Text(option.label)
                        .fontSize(14)
                        .fontWeight(this.modelReadState === 'ok' && this.modelActiveKey === option.key
                          ? FontWeight.Bold : FontWeight.Medium)
                        .fontColor($r('app.color.text_primary'))
                        .maxLines(1)
                        .textOverflow({ overflow: TextOverflow.Ellipsis })
                      Text(option.reasoningEffort.length === 0
                        ? '不指定推理等级（使用 Host 适配器默认）'
                        : 'reasoningEffort = ' + option.reasoningEffort)
                        .fontSize(TYPE_MICRO.size)
                        .fontColor($r('app.color.text_tertiary'))
                        .maxLines(1)
                        .textOverflow({ overflow: TextOverflow.Ellipsis })
                    }
                    .layoutWeight(1)
                    .alignItems(HorizontalAlign.Start)
                    if (this.modelSelectingKey === option.key) {
                      Text('提交中…')
                        .fontSize(TYPE_MICRO.size)
                        .fontColor($r('app.color.brand_text'))
                    } else if (this.modelReadState === 'ok' && this.modelActiveKey === option.key) {
                      Text('当前')
                        .fontSize(TYPE_MICRO.size)
                        .fontColor($r('app.color.on_brand_tint'))
                        .padding({ left: 8, right: 8, top: 3, bottom: 3 })
                        .backgroundColor($r('app.color.brand_tint'))
                        .borderRadius(999)
                    }
                  }
                  .id('model-option-' + index)
                  .width('100%')
                  .padding({ left: 12, right: 12, top: 10, bottom: 10 })
                  .backgroundColor($r('app.color.input_bg'))
                  .borderRadius(14)
                  .border({
                    width: 1,
                    color: this.modelReadState === 'ok' && this.modelActiveKey === option.key
                      ? $r('app.color.brand_border') : $r('app.color.border'),
                  })
                  .opacity(this.modelSelectingKey.length > 0 && this.modelSelectingKey !== option.key ? 0.5 : 1)
                  .alignItems(VerticalAlign.Center)
                  .onClick(() => {
                    this.selectModelOption(option);
                  })
                  .accessibilityText('选择 ' + option.label)
                }, (option: ModelSelectOption) => option.key)
              }
              .width('100%')
            }
            .width('100%')
            .constraintSize({ maxHeight: 330 })
            .scrollBar(BarState.Auto)
            .edgeEffect(EdgeEffect.Spring)
          }
        }

        if (this.modelSelectingKey.length > 0) {
          Text('正在提交一次 session/selectModel（不自动重试）…')
            .fontSize(TYPE_MICRO.size)
            .fontColor($r('app.color.text_tertiary'))
            .width('100%')
        }

        Text('仅显示 Host 目录中的模型与推理等级；不读取/不展示 API Key 或凭据。选择失败不会自动重试。')
          .fontSize(TYPE_MICRO.size)
          .fontColor($r('app.color.text_tertiary'))
          .lineHeight(16)
          .width('100%')
      }
      .width('100%')
      .padding({ left: 16, right: 16, top: 16, bottom: 16 })
      .backgroundEffect({
        radius: GLASS.radius,
        saturation: GLASS.saturation,
        brightness: GLASS.brightness,
        color: $r('app.color.glass_fill_strong'),
      })
      .borderRadius({ topLeft: RADIUS.xl, topRight: RADIUS.xl })
      .borderWidth({ top: 1, left: 1, right: 1 })
      .borderColor($r('app.color.glass_stroke'))
      .alignItems(HorizontalAlign.Start)
      .accessibilityGroup(true)
    }
    .width('100%')
    .height('100%')
  }

  private openSettingsFromConnectionDetail(): void {
    this.connectionDetailOpen = false;
    this.closeDrawer();
    this.onOpenSettings();
  }

  @Builder
  PresetPickerOverlay() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor($r('app.color.scrim'))
        .onClick(() => {
          this.closePresetPicker();
        })
        .accessibilityText('关闭 Preset 选择')

      Column({ space: 8 }) {
        Row({ space: 8 }) {
          Column({ space: 2 }) {
            Text('Agent Preset')
              .fontSize(17)
              .fontWeight(FontWeight.Bold)
              .fontColor($r('app.color.text_primary'))
            Text('由 Host agentPresets/list 提供；仅会话尚未开始首轮时可切换')
              .fontSize(TYPE_MICRO.size)
              .fontColor($r('app.color.text_tertiary'))
              .lineHeight(16)
              .maxLines(2)
          }
          .layoutWeight(1)
          .alignItems(HorizontalAlign.Start)
          Text('关闭')
            .id('preset-picker-close')
            .fontSize(13)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.brand_text'))
            .height(48)
            .padding({ left: 12, right: 12 })
            .textAlign(TextAlign.Center)
            .backgroundColor($r('app.color.brand_tint'))
            .borderRadius(14)
            .border({ width: 1, color: $r('app.color.glass_stroke') })
            .accessibilityText('关闭 Preset 选择')
            .onClick(() => {
              this.closePresetPicker();
            })
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)

        if (this.presetPickerBusy()) {
          Text('正在读取 Host Preset 目录与当前会话状态…')
            .id('preset-read-loading')
            .fontSize(TYPE_CAPTION.size)
            .fontColor($r('app.color.text_secondary'))
            .width('100%')
        } else if (this.presetPickerFailed()) {
          Text(this.presetPickerFailureText())
            .id('preset-read-error')
            .fontSize(TYPE_CAPTION.size)
            .fontColor($r('app.color.error'))
            .lineHeight(19)
            .width('100%')
          Button('重读 Preset 目录与状态')
            .id('preset-picker-retry')
            .fontSize(13)
            .height(40)
            .backgroundColor($r('app.color.input_bg'))
            .fontColor($r('app.color.text_primary'))
            .onClick(() => {
              this.retryPresetPickerReads();
            })
        } else {
          Text('当前：' + presetStateValueText(this.presetView, this.presetRoster))
            .id('preset-current-line')
            .fontSize(TYPE_CAPTION.size)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_primary'))
            .width('100%')
            .maxLines(2)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          Text(presetLockText(this.presetView))
            .id('preset-lock-line')
            .fontSize(TYPE_MICRO.size)
            .fontColor(this.presetSelectable ? $r('app.color.text_tertiary') : $r('app.color.text_secondary'))
            .lineHeight(17)
            .width('100%')
        }

        if (this.presetSelectError.length > 0) {
          Text(this.presetSelectError)
            .id('preset-select-error')
            .fontSize(TYPE_CAPTION.size)
            .fontColor($r('app.color.error'))
            .lineHeight(19)
            .width('100%')
            .padding(10)
            .backgroundColor($r('app.color.error_bg'))
            .borderRadius(10)
            .border({ width: 1, color: $r('app.color.error_border') })
        }

        if (!this.presetPickerBusy() && !this.presetPickerFailed()) {
          if (this.presetPickerOptions().length === 0) {
            Text('Host Preset 目录为空；没有可选项，当前 Preset 保持不变。')
              .id('preset-options-empty')
              .fontSize(TYPE_CAPTION.size)
              .fontColor($r('app.color.text_secondary'))
              .lineHeight(19)
              .width('100%')
          } else {
            Scroll() {
              Column({ space: 6 }) {
                ForEach(this.presetPickerOptions(), (option: PresetSelectOption, index: number) => {
                  Row({ space: 8 }) {
                    Column({ space: 2 }) {
                      Text(option.label)
                        .fontSize(14)
                        .fontWeight(option.isCurrent ? FontWeight.Bold : FontWeight.Medium)
                        .fontColor($r('app.color.text_primary'))
                        .maxLines(1)
                        .textOverflow({ overflow: TextOverflow.Ellipsis })
                      Text(this.presetRowDetailFor(option))
                        .fontSize(TYPE_MICRO.size)
                        .fontColor($r('app.color.text_tertiary'))
                        .maxLines(1)
                        .textOverflow({ overflow: TextOverflow.Ellipsis })
                    }
                    .layoutWeight(1)
                    .alignItems(HorizontalAlign.Start)
                    if (this.presetSelectingId === option.id) {
                      Text('提交中…')
                        .fontSize(TYPE_MICRO.size)
                        .fontColor($r('app.color.brand_text'))
                    } else if (option.isCurrent) {
                      Text('当前')
                        .fontSize(TYPE_MICRO.size)
                        .fontColor($r('app.color.on_brand_tint'))
                        .padding({ left: 8, right: 8, top: 3, bottom: 3 })
                        .backgroundColor($r('app.color.brand_tint'))
                        .borderRadius(999)
                    } else if (option.broken.length > 0) {
                      Text('不可用')
                        .fontSize(TYPE_MICRO.size)
                        .fontColor($r('app.color.error'))
                    } else if (!this.presetSelectable || !this.presetSelectableKnown) {
                      Text('锁定')
                        .fontSize(TYPE_MICRO.size)
                        .fontColor($r('app.color.text_tertiary'))
                    } else {
                      Text('选择')
                        .fontSize(TYPE_MICRO.size)
                        .fontColor($r('app.color.brand_text'))
                    }
                  }
                  .id('preset-option-' + option.id)
                  .width('100%')
                  .padding({ left: 12, right: 12, top: 10, bottom: 10 })
                  .backgroundColor($r('app.color.input_bg'))
                  .borderRadius(14)
                  .border({
                    width: 1,
                    color: option.isCurrent ? $r('app.color.brand_border') : $r('app.color.border'),
                  })
                  .opacity(this.presetOptionRowDisabled(option) ? 0.55 : 1)
                  .alignItems(VerticalAlign.Center)
                  .onClick(() => {
                    this.selectPresetOption(option);
                  })
                  .accessibilityText(this.presetOptionRowDisabled(option)
                    ? '不可选择 Preset ' + option.label
                    : '选择 Preset ' + option.label)
                }, (option: PresetSelectOption) => option.id)
              }
              .width('100%')
            }
            .width('100%')
            .constraintSize({ maxHeight: 330 })
            .scrollBar(BarState.Auto)
            .edgeEffect(EdgeEffect.Spring)
          }
        }

        if (this.presetSelectingId.length > 0) {
          Text('正在提交一次 agentPresets/select（不自动重试）…')
            .id('preset-submitting')
            .fontSize(TYPE_MICRO.size)
            .fontColor($r('app.color.text_tertiary'))
            .width('100%')
        }

        Text('仅显示 Host Preset 目录；本机实测仅返回 id/顺序/默认（无显示名）。不读取/不展示凭据；失败不会自动重试，Host 锁定后仅可查看。')
          .fontSize(TYPE_MICRO.size)
          .fontColor($r('app.color.text_tertiary'))
          .lineHeight(16)
          .width('100%')
      }
      .width('100%')
      .padding({ left: 16, right: 16, top: 16, bottom: 16 })
      .backgroundEffect({
        radius: GLASS.radius,
        saturation: GLASS.saturation,
        brightness: GLASS.brightness,
        color: $r('app.color.glass_fill_strong'),
      })
      .borderRadius({ topLeft: RADIUS.xl, topRight: RADIUS.xl })
      .borderWidth({ top: 1, left: 1, right: 1 })
      .borderColor($r('app.color.glass_stroke'))
      .alignItems(HorizontalAlign.Start)
      .accessibilityGroup(true)
    }
    .width('100%')
    .height('100%')
  }

  build() {
    Stack() {
      if (this.showRecovery) {
        RecoveryProbeView({
          authority: this.authority,
          origin: this.origin,
          cwd: this.recoveryCwd,
          safeTop: this.safeTop,
          safeBottom: this.safeBottom,
          onBack: () => {
            this.showRecovery = false;
          },
        })
      } else if (this.showRun) {
        SessionRunView({
          authority: this.authority,
          origin: this.origin,
          cwd: this.runCwd,
          safeTop: this.safeTop,
          safeBottom: this.safeBottom,
          onBack: () => {
            this.showRun = false;
          },
        })
      } else if (this.showStream) {
        StreamProbeView({
          authority: this.authority,
          origin: this.origin,
          sessionId: this.streamTargetId,
          safeTop: this.safeTop,
          safeBottom: this.safeBottom,
          onBack: () => {
            this.showStream = false;
          },
        })
      } else {
        AmbientBackground()
        Column() {
          this.ShellTopBar()
          if (this.readReconnectBannerText().length > 0) {
            this.ReadReconnectBanner()
          }
          Stack({ alignContent: Alignment.TopStart }) {
            if (this.shellFixed()) {
              Row() {
                this.ShellSidebar()
                Column() {
                  this.ShellMain()
                }
                .layoutWeight(1)
                .height('100%')
              }
              .width('100%')
              .height('100%')
              .alignItems(VerticalAlign.Top)
            } else {
              // Modal drawer: keep keyboard/pointer focus out of the page behind
              // the scrim until the drawer is closed.
              Column() {
                this.ShellMain()
              }
              .width('100%')
              .height('100%')
              .enabled(!this.drawerOpen && !this.rightPaneOpen)
            }
            if (this.drawerOpen && !this.shellFixed()) {
              this.DrawerOverlay()
            }
            if (this.rightPaneOpen && this.screen === 'history' && !this.rightPaneFullscreen) {
              this.RightSidebarOverlay()
            }
          }
          .width('100%')
          .layoutWeight(1)
          .clip(true)
          Column()
            .width('100%')
            .height(this.safeBottom)
            .backgroundColor(Color.Transparent)
        }
        .width('100%')
        .height('100%')
        .padding({ top: this.safeTop })
        .backgroundColor(Color.Transparent)
      }
      if (this.sessionMenuOpen) {
        this.SessionActionOverlay()
      }
      if (this.renameOpen) {
        this.RenameDialogOverlay()
      }
      if (this.archiveOpen) {
        this.ArchiveDialogOverlay()
      }
      if (this.projectMenuOpen) {
        this.ProjectMenuOverlay()
      }
      if (this.projectAdminOpen) {
        this.ProjectAdminDialogOverlay()
      }
      if (this.connectionDetailOpen) {
        this.ConnectionDetailOverlay()
      }
      if (this.modelPickerOpen) {
        this.ModelPickerOverlay()
      }
      if (this.presetPickerOpen) {
        this.PresetPickerOverlay()
      }
      // Fullscreen sidebar is hosted at the root so it really covers the
      // whole window (including the app top bar), with safe-area padding
      // applied inside RightSidebarOverlay. The docked sidebar stays inside
      // the content stack above, below the top bar.
      if (this.rightPaneOpen && this.screen === 'history' && this.rightPaneFullscreen) {
        this.RightSidebarOverlay()
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor($r('app.color.bg_base'))
    .onAreaChange((oldValue: Area, newValue: Area) => {
      const next: number = Number(newValue.width);
      this.onShellAreaChange(next);
    })
  }
}
