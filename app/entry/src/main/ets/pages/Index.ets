import { common, ConfigurationConstant } from '@kit.AbilityKit';
import { BusinessError, pasteboard } from '@kit.BasicServicesKit';
import { webview } from '@kit.ArkWeb';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { util } from '@kit.ArkTS';
import { AmbientBackground } from '../components/AmbientBackground';
import { ConnectView } from '../views/ConnectView';
import { PairingView } from '../views/PairingView';
import { WorkspaceView } from '../views/WorkspaceView';
import { NativeWorkspacePage } from '../workspace/NativeWorkspacePage';
import { NativeBackController } from '../workspace/NativeBackController';
import { SettingsSheet } from '../views/SettingsSheet';
import { HelpSheet } from '../views/HelpSheet';
import {
  AppPreferences,
  RecentConnection,
  StoredState,
  addRecentConnection,
  emptyStoredState,
} from '../services/AppPreferences';
import {
  PairingCoordinator,
  PairingSnapshot,
  initialPairingSnapshot,
} from '../services/PairingCoordinator';
import { EndpointParseFailure, NormalizedEndpoint, normalizeEndpoint } from '../core/endpoint';
import { RemoteCookie, formatPairingCode } from '../core/pairing';
import {
  ConnectionEpoch,
  WORKSPACE_MODE_NATIVE,
  WORKSPACE_MODE_WEB,
  WorkspaceMode,
  parseWorkspaceMode,
} from '../core/connection/session-context';
import { credentialStore } from '../services/CredentialStore';
import { ComposerDraftStore } from '../services/ComposerDraftStore';
import {
  LogoutCleanupStep,
  LogoutCleanupTask,
  WORKSPACE_SWITCH_DELAY_MS,
  WorkspaceSwitchDecision,
  WorkspaceSwitchPrompt,
  WorkspaceSwitchTicket,
  decideWorkspaceSwitch,
  runLogoutCleanup,
  workspaceSwitchPrompt,
  workspaceSwitchStillValid,
} from '../core/connection/workspace-switch';
import {
  ThemeMode,
  THEME_MODE_DARK,
  THEME_MODE_LIGHT,
  parseThemeMode,
} from '../core/design/theme';

function generateLoginTag(): string {
  const raw: string = util.generateRandomUUID(false).replace(/-/g, '');
  return raw.slice(0, 12);
}

function errorCodeOf(error: Object): number {
  const err = error as BusinessError;
  return err !== null && err !== undefined && typeof err.code === 'number' ? err.code : 0;
}

const DOMAIN: number = 0xD5A0;
const TAG: string = 'DshRemote';

@Entry
@Component
struct Index {
  @StorageProp('safeTop') safeTop: number = 0;
  @StorageProp('safeBottom') safeBottom: number = 0;

  @State stage: string = 'connect';
  @State serverInput: string = '';
  @State connectBusy: boolean = false;
  @State connectError: string = '';
  @State currentAuthority: string = '';
  @State currentOrigin: string = '';
  @State pairingSnapshot: PairingSnapshot = initialPairingSnapshot();
  @State workspaceAuthority: string = '';
  @State workspaceOrigin: string = '';
  @State workspaceMode: WorkspaceMode = WORKSPACE_MODE_WEB;
  @State loginTag: string = '';
  @State connectionGeneration: number = 0;
  @State recentServers: RecentConnection[] = [];
  @State lastSessionAuthority: string = '';
  @State lastSessionOrigin: string = '';
  @State autoReconnect: boolean = true;
  @State themeMode: ThemeMode = 'system';
  @State reduceMotion: boolean = false;
  @State saveDraftsLocal: boolean = false;
  @State showSettings: boolean = false;
  @State showHelp: boolean = false;
  private nativeBack: NativeBackController = new NativeBackController();

  private prefs: AppPreferences = new AppPreferences();
  private pairing: PairingCoordinator | null = null;
  private activeEndpoint: NormalizedEndpoint | null = null;
  private approvalTimer: number = -1;
  private switchTimer: number = -1;
  /** P2-06 T9: invalidates delayed switch mount callbacks after cancel/logout. */
  private switchEpoch: number = 0;
  private switchConfirmPending: boolean = false;
  private logoutInFlight: boolean = false;
  private logoutDraftStore: ComposerDraftStore = new ComposerDraftStore();
  private epoch: ConnectionEpoch = new ConnectionEpoch();
  private booted: boolean = false;

  aboutToAppear(): void {
    if (this.booted) {
      return;
    }
    this.booted = true;
    let state: StoredState = emptyStoredState();
    try {
      const context = getContext(this) as common.UIAbilityContext;
      state = this.prefs.init(context);
    } catch (error) {
      hilog.warn(DOMAIN, TAG, 'load preferences failed: %{public}s', JSON.stringify(error));
    }
    this.recentServers = state.recent;
    this.lastSessionAuthority = state.lastAuthority;
    this.lastSessionOrigin = state.lastOrigin;
    this.autoReconnect = state.autoReconnect;
    this.workspaceMode = parseWorkspaceMode(state.workspaceMode);
    this.loginTag = state.loginTag;
    this.themeMode = parseThemeMode(state.themeMode);
    this.reduceMotion = state.reduceMotion;
    this.saveDraftsLocal = state.saveDraftsLocal;
    this.applyThemeMode(this.themeMode);
    if (state.lastAuthority.length > 0) {
      this.serverInput = state.lastAuthority;
    }
    this.pairing = new PairingCoordinator({
      onUpdate: (snapshot: PairingSnapshot): void => {
        this.pairingSnapshot = snapshot;
      },
      onApproved: (endpoint: NormalizedEndpoint, cookie: RemoteCookie, cookieValue: string): void => {
        this.onPairingApproved(endpoint, cookie, cookieValue);
      },
    });
    if (state.autoReconnect && state.lastOrigin.length > 0) {
      this.openWorkspace(state.lastOrigin, state.lastAuthority);
    }
  }

  aboutToDisappear(): void {
    if (this.approvalTimer !== -1) {
      clearTimeout(this.approvalTimer);
      this.approvalTimer = -1;
    }
    this.cancelPendingWorkspaceSwitch();
    this.pairing?.dispose();
  }

  onPageShow(): void {
    this.pairing?.handleForeground();
  }

  onBackPress(): boolean {
    if (this.showHelp) {
      this.showHelp = false;
      return true;
    }
    if (this.showSettings) {
      this.showSettings = false;
      return true;
    }
    if (this.stage === 'pairing') {
      if (this.pairingSnapshot.phase !== 'approved') {
        this.handlePairingBack();
      }
      return true;
    }
    if (this.stage === 'workspace') {
      if (this.workspaceMode === WORKSPACE_MODE_NATIVE && this.nativeBack.handleBack()) {
        return true;
      }
      this.handleWorkspaceBack();
      return true;
    }
    return false;
  }

  private persist(): void {
    this.prefs.save({
      recent: this.recentServers,
      lastOrigin: this.lastSessionOrigin,
      lastAuthority: this.lastSessionAuthority,
      autoReconnect: this.autoReconnect,
      workspaceMode: this.workspaceMode,
      loginTag: this.loginTag,
      themeMode: this.themeMode,
      reduceMotion: this.reduceMotion,
      saveDraftsLocal: this.saveDraftsLocal,
    });
  }

  /**
   * P1-01 appearance: apply the user's explicit theme choice to this app
   * process. "system" clears the override so HarmonyOS follows the device.
   */
  private applyThemeMode(mode: ThemeMode): void {
    try {
      const context = getContext(this) as common.UIAbilityContext;
      let colorMode: ConfigurationConstant.ColorMode = ConfigurationConstant.ColorMode.COLOR_MODE_NOT_SET;
      if (mode === THEME_MODE_LIGHT) {
        colorMode = ConfigurationConstant.ColorMode.COLOR_MODE_LIGHT;
      } else if (mode === THEME_MODE_DARK) {
        colorMode = ConfigurationConstant.ColorMode.COLOR_MODE_DARK;
      }
      context.getApplicationContext().setColorMode(colorMode);
    } catch (error) {
      hilog.warn(DOMAIN, TAG, 'apply theme mode failed: %{public}s', JSON.stringify(error));
    }
  }

  private showToast(message: string): void {
    try {
      this.getUIContext().getPromptAction().showToast({ message: message, duration: 2000 });
    } catch (error) {
      hilog.warn(DOMAIN, TAG, 'toast failed: %{public}s', JSON.stringify(error));
    }
  }

  private showDialog(
    title: string,
    message: string,
    confirmLabel: string,
    cancelLabel: string,
    onConfirm: () => void,
    destructive: boolean = false,
    onCancel: () => void = () => {},
  ): void {
    try {
      this.getUIContext().showAlertDialog({
        title: title,
        message: message,
        autoCancel: true,
        cancel: () => {
          onCancel();
        },
        primaryButton: {
          value: cancelLabel,
          action: () => {
            onCancel();
          },
        },
        secondaryButton: {
          value: confirmLabel,
          fontColor: destructive ? $r('app.color.error') : $r('app.color.brand_text'),
          action: () => {
            onConfirm();
          },
        },
      });
    } catch (error) {
      hilog.warn(DOMAIN, TAG, 'dialog failed: %{public}s', JSON.stringify(error));
      onCancel();
    }
  }

  private onServerInputChange(value: string): void {
    // TextInput may emit an initial onChange when it mounts with a pre-filled
    // value. Ignore that echo so a contextual error (e.g. after 401 re-pair)
    // is not cleared before the user sees it.
    if (value === this.serverInput) {
      return;
    }
    this.serverInput = value;
    if (this.connectError.length > 0) {
      this.connectError = '';
    }
  }

  private submitConnect(): void {
    if (this.stage === 'pairing') {
      return;
    }
    const result = normalizeEndpoint(this.serverInput);
    if (!result.ok) {
      const failure: EndpointParseFailure = result as EndpointParseFailure;
      this.connectError = failure.message;
      return;
    }
    const endpoint: NormalizedEndpoint = result.endpoint;
    this.activeEndpoint = endpoint;
    this.currentOrigin = endpoint.origin;
    this.currentAuthority = endpoint.authority;
    this.serverInput = endpoint.port === 80 ? endpoint.host : endpoint.authority;
    this.connectError = '';
    this.connectBusy = false;
    this.showHelp = false;
    this.showSettings = false;
    this.stage = 'pairing';
    if (this.pairing === null) {
      this.pairing = new PairingCoordinator({
        onUpdate: (snapshot: PairingSnapshot): void => {
          this.pairingSnapshot = snapshot;
        },
        onApproved: (endpointValue: NormalizedEndpoint, cookie: RemoteCookie, cookieValue: string): void => {
          this.onPairingApproved(endpointValue, cookie, cookieValue);
        },
      });
    }
    this.pairing.start(endpoint);
  }

  private onPairingApproved(endpoint: NormalizedEndpoint, cookie: RemoteCookie, cookieValue: string): void {
    this.workspaceOrigin = endpoint.origin;
    this.workspaceAuthority = endpoint.authority;
    this.currentOrigin = endpoint.origin;
    this.currentAuthority = endpoint.authority;
    this.activeEndpoint = endpoint;
    this.lastSessionOrigin = endpoint.origin;
    this.lastSessionAuthority = endpoint.authority;
    this.recentServers = addRecentConnection(
      this.recentServers, endpoint.authority, endpoint.origin, Date.now(),
    );
    this.loginTag = generateLoginTag();
    const generation: number = this.epoch.next();
    this.connectionGeneration = generation;
    this.persist();
    if (this.approvalTimer !== -1) {
      clearTimeout(this.approvalTimer);
      this.approvalTimer = -1;
    }
    // Persist the credential before any workspace mounts, so the native page
    // never depends on the old WebView having populated its cookie jar.
    credentialStore.save(endpoint.origin, cookie).then((persisted: boolean) => {
      hilog.info(DOMAIN, TAG, 'pairing credential saved: persisted=%{public}s', String(persisted));
      this.scheduleEnterWorkspace(generation);
    }).catch(() => {
      hilog.warn(DOMAIN, TAG, 'pairing credential save rejected; memory fallback expected');
      this.scheduleEnterWorkspace(generation);
    });
  }

  private scheduleEnterWorkspace(generation: number): void {
    if (generation !== this.epoch.current()) {
      return;
    }
    if (this.approvalTimer !== -1) {
      clearTimeout(this.approvalTimer);
      this.approvalTimer = -1;
    }
    // Let the native "approved" moment breathe before replacing the page.
    this.approvalTimer = setTimeout(() => {
      this.approvalTimer = -1;
      if (generation !== this.epoch.current()) {
        return;
      }
      if (this.stage !== 'pairing' || this.pairingSnapshot.phase !== 'approved') {
        return;
      }
      this.stage = 'workspace';
    }, 850);
  }

  private copyPairingCode(code: string): void {
    try {
      const data = pasteboard.createData(pasteboard.MIMETYPE_TEXT_PLAIN, formatPairingCode(code));
      pasteboard.getSystemPasteboard().setData(data).then(() => {
        this.showToast('已复制配对码');
      }).catch(() => {
        this.showToast('复制失败，请手动抄写配对码');
      });
    } catch (error) {
      this.showToast('复制失败，请手动抄写配对码');
    }
  }

  private handlePairingBack(): void {
    const phase: string = this.pairingSnapshot.phase;
    if (phase === 'approved') {
      return;
    }
    if (phase === 'denied' || phase === 'expired' || phase === 'failed' || phase === 'cancelled') {
      this.returnToConnect();
      return;
    }
    this.showDialog(
      '取消配对申请？',
      '取消后，电脑端将不再显示这条申请；当前配对码会立即失效。',
      '取消申请', '继续等待',
      () => {
        this.cancelPairingAndReturn();
      },
      true,
    );
  }

  private handlePairingCancel(): void {
    this.handlePairingBack();
  }

  private cancelPairingAndReturn(): void {
    this.pairing?.cancel();
    this.connectBusy = false;
    if (this.activeEndpoint !== null) {
      this.serverInput = `${this.activeEndpoint.host}:${this.activeEndpoint.port}`;
    } else if (this.currentAuthority.length > 0) {
      this.serverInput = this.currentAuthority;
    }
    this.stage = 'connect';
    this.showToast('已取消配对申请');
  }

  private handleRestartPairing(): void {
    const phase: string = this.pairingSnapshot.phase;
    if (phase === 'approved') {
      return;
    }
    if (phase === 'requesting' || phase === 'waiting' || phase === 'polling-error') {
      this.showDialog(
        '重新申请配对码？',
        '当前配对码会立即失效，电脑端需要重新核对新生成的 8 位代码。',
        '重新申请', '继续等待',
        () => {
          this.performRestartPairing();
        },
      );
      return;
    }
    this.performRestartPairing();
  }

  private performRestartPairing(): void {
    const endpoint: NormalizedEndpoint | null = this.activeEndpoint;
    if (endpoint === null) {
      this.returnToConnect();
      return;
    }
    this.pairing?.cancel();
    this.pairing?.start(endpoint);
  }

  private returnToConnect(): void {
    this.stage = 'connect';
    this.connectBusy = false;
    this.showHelp = false;
    this.showSettings = false;
    if (this.activeEndpoint !== null) {
      this.serverInput = `${this.activeEndpoint.host}:${this.activeEndpoint.port}`;
    } else if (this.currentAuthority.length > 0) {
      this.serverInput = this.currentAuthority;
    }
  }

  private openWorkspace(origin: string, authority: string): void {
    // Any mount supersedes a pending manual switch or its stale timer.
    this.cancelPendingWorkspaceSwitch();
    this.workspaceOrigin = origin;
    this.workspaceAuthority = authority;
    this.currentOrigin = origin;
    this.currentAuthority = authority;
    this.connectionGeneration = this.epoch.next();
    this.showSettings = false;
    this.showHelp = false;
    this.stage = 'workspace';
  }

  private continueLastSession(): void {
    if (this.lastSessionOrigin.length === 0) {
      return;
    }
    this.openWorkspace(this.lastSessionOrigin, this.lastSessionAuthority);
  }

  private handleWorkspaceBack(): void {
    this.showDialog(
      '离开 DSH？',
      '将返回连接页。本机登录状态会保留，下次可以继续上次会话。',
      '离开', '继续使用',
      () => {
        this.leaveWorkspace();
      },
    );
  }

  private leaveWorkspace(): void {
    const authority: string = this.workspaceAuthority;
    const endpoint: NormalizedEndpoint | null = this.activeEndpoint;
    // Leaving keeps the credential, but invalidates every in-flight callback
    // of the page being unmounted by advancing the connection generation.
    this.cancelPendingWorkspaceSwitch();
    this.connectionGeneration = this.epoch.next();
    this.stage = 'connect';
    this.connectBusy = false;
    this.showSettings = false;
    this.showHelp = false;
    if (endpoint !== null) {
      this.serverInput = `${endpoint.host}:${endpoint.port}`;
    } else if (authority.length > 0) {
      this.serverInput = authority;
    }
  }

  private handleWebNeedPair(): void {
    const authority: string = this.workspaceAuthority.length > 0 ? this.workspaceAuthority : this.currentAuthority;
    const origin: string = this.workspaceOrigin.length > 0 ? this.workspaceOrigin : this.currentOrigin;
    const loginTag: string = this.loginTag;
    this.cancelPendingWorkspaceSwitch();
    this.lastSessionOrigin = '';
    this.lastSessionAuthority = '';
    this.persist();
    this.connectionGeneration = this.epoch.next();
    // An auth failure ends this login just like logout: revoke the draft-vault
    // tag so the unmounting native page's flush cannot re-save old drafts.
    this.logoutDraftStore.clearForLogout(loginTag).catch((error: Object) => {
      hilog.warn(DOMAIN, TAG, 'draft clear after auth failure failed: code=%{public}d', errorCodeOf(error));
    });
    this.loginTag = '';
    if (origin.length > 0) {
      // 401/revocation: drop the stale credential for this exact origin so the
      // next attempt asks for a fresh pairing instead of looping on it.
      credentialStore.clear(origin).then(() => {
        hilog.info(DOMAIN, TAG, 'stale credential cleared after auth failure');
      }).catch(() => {});
      // The WebView cookie jar can still hold the rejected cookie. ArkWeb only
      // exposes an app-wide clear, and this client serves one origin at a time.
      this.clearStaleWebCookies();
    }
    this.workspaceOrigin = '';
    this.workspaceAuthority = '';
    this.showSettings = false;
    this.showHelp = false;
    this.stage = 'connect';
    this.connectBusy = false;
    this.serverInput = authority;
    this.connectError = '登录状态已失效，请重新申请配对以继续。';
  }

  /** Drop WebView cookies that may belong to a credential the Host rejected. */
  private clearStaleWebCookies(): void {
    try {
      webview.WebCookieManager.clearAllCookiesSync(false);
      webview.WebCookieManager.saveCookieSync();
      hilog.info(DOMAIN, TAG, 'stale web cookies cleared after auth failure');
    } catch (error) {
      hilog.warn(DOMAIN, TAG, 'stale web cookie clear failed: code=%{public}d', errorCodeOf(error as Object));
    }
  }

  private onRecentTap(item: RecentConnection): void {
    this.serverInput = item.authority;
    this.connectError = '';
  }

  private onClearRecent(): void {
    if (this.recentServers.length === 0) {
      this.showToast('暂无最近连接');
      return;
    }
    this.showDialog(
      '清除最近连接？',
      '将移除保存的地址和「继续上次会话」入口。ArkWeb 中的登录 Cookie 不会被清除，当前工作台不受影响。',
      '清除', '取消',
      () => {
        this.recentServers = [];
        this.lastSessionOrigin = '';
        this.lastSessionAuthority = '';
        this.persist();
        this.showToast('已清除最近连接');
      },
    );
  }

  private onToggleAutoReconnect(value: boolean): void {
    this.autoReconnect = value;
    this.persist();
  }

  private onChangeThemeMode(value: string): void {
    const next: ThemeMode = parseThemeMode(value);
    this.themeMode = next;
    this.applyThemeMode(next);
    this.persist();
  }

  private onToggleReduceMotion(value: boolean): void {
    this.reduceMotion = value;
    this.persist();
  }

  private onLogoutRequest(): void {
    if (this.logoutInFlight) {
      return;
    }
    this.showDialog(
      '退出此设备的登录？',
      '将清除此设备上的 DSH 登录 Cookie、本机加密保存的草稿，以及 ArkWeb 的网页存储和缓存，并返回连接页。最近连接地址、主题等本机偏好会保留；电脑端 DSH 中的已登录设备记录不会被撤销。',
      '退出登录', '取消',
      () => {
        this.performLogout();
      },
      true,
    );
  }

  /**
   * P2-06 T10 local logout: trigger/await the draft-vault clear, ArkWeb
   * cookies/storage/cache clear and protected-credential clear in order, then
   * leave for the connect page. Each earlier step is awaited and failures are
   * logged without skipping the remaining steps. User preferences and the
   * recent-connection list are kept; the Host device record is not revoked.
   */
  private performLogout(): void {
    if (this.logoutInFlight) {
      return;
    }
    this.logoutInFlight = true;
    this.runLogout().catch((error: Object) => {
      hilog.warn(DOMAIN, TAG, 'logout flow rejected: code=%{public}d', errorCodeOf(error));
      this.logoutInFlight = false;
    });
  }

  private async runLogout(): Promise<void> {
    const origin: string = this.currentOrigin.length > 0 ? this.currentOrigin : this.workspaceOrigin;
    const authority: string = this.currentAuthority.length > 0 ? this.currentAuthority : this.workspaceAuthority;
    const loginTag: string = this.loginTag;
    this.cancelPendingWorkspaceSwitch();
    // Invalidate every in-flight page callback before the workspace unmounts.
    this.connectionGeneration = this.epoch.next();
    this.showSettings = false;
    this.showHelp = false;
    this.stage = 'switching';
    try {
      const tasks: LogoutCleanupTask[] = [
        {
          step: 'drafts',
          run: (): Promise<void> => {
            // Revokes `loginTag` synchronously, then queues the Asset removal
            // behind any save already started. The unmounting page's
            // aboutToDisappear draft flush can therefore not re-save drafts.
            return this.logoutDraftStore.clearForLogout(loginTag);
          },
        },
        {
          step: 'cookies',
          run: (): Promise<void> => this.clearWebCookiesForLogout(),
        },
        {
          step: 'web-storage',
          run: (): Promise<void> => this.clearWebStorageForLogout(origin),
        },
        {
          step: 'web-cache',
          run: (): Promise<void> => this.clearWebCacheForLogout(),
        },
        {
          step: 'credential',
          run: (): Promise<void> => {
            if (origin.length === 0) {
              return Promise.resolve();
            }
            return credentialStore.clear(origin);
          },
        },
      ];
      await runLogoutCleanup(tasks, (step: LogoutCleanupStep, error: Object): void => {
        hilog.warn(DOMAIN, TAG, 'logout cleanup failed: step=%{public}s code=%{public}d', step, errorCodeOf(error));
      });
    } finally {
      this.loginTag = '';
      this.lastSessionOrigin = '';
      this.lastSessionAuthority = '';
      this.workspaceOrigin = '';
      this.workspaceAuthority = '';
      this.persist();
      this.stage = 'connect';
      this.connectBusy = false;
      this.logoutInFlight = false;
      if (authority.length > 0) {
        this.serverInput = authority;
      }
      this.showToast('已退出此设备的登录');
    }
  }

  private async clearWebCookiesForLogout(): Promise<void> {
    try {
      await webview.WebCookieManager.clearAllCookies();
    } catch (error) {
      hilog.warn(DOMAIN, TAG, 'async cookie clear failed, using sync: code=%{public}d', errorCodeOf(error as Object));
      webview.WebCookieManager.clearAllCookiesSync(false);
    }
    // Flush the cleared jar so a cold start cannot resurrect an old cookie.
    webview.WebCookieManager.saveCookieSync();
  }

  private async clearWebStorageForLogout(origin: string): Promise<void> {
    // WebStorage.deleteAllData(false) clears this app's JavaScript storage
    // (localStorage / Web SQL / HTML5 storage APIs) for every Web origin; the
    // API requires a loaded Web component, so a native-only session may throw
    // and is reported by the cleanup runner.
    try {
      webview.WebStorage.deleteAllData(false);
    } catch (error) {
      hilog.warn(DOMAIN, TAG, 'WebStorage.deleteAllData failed: code=%{public}d', errorCodeOf(error as Object));
      // Origin-scoped fallback: delete only this workspace origin's storage.
      if (origin.length > 0) {
        try {
          webview.WebStorage.deleteOrigin(origin);
        } catch (fallbackError) {
          hilog.warn(DOMAIN, TAG, 'WebStorage.deleteOrigin failed: code=%{public}d',
            errorCodeOf(fallbackError as Object));
        }
      }
    }
  }

  private async clearWebCacheForLogout(): Promise<void> {
    // This SDK (API 26) has no WebCacheManager. removeAllCache(true) is the
    // documented static clear for all ArkWeb resource caches in this app
    // (ROM + RAM); it is available since API 18.
    webview.WebviewController.removeAllCache(true);
  }

  private cancelPendingWorkspaceSwitch(): void {
    if (this.switchTimer !== -1) {
      clearTimeout(this.switchTimer);
      this.switchTimer = -1;
    }
    this.switchEpoch += 1;
    this.switchConfirmPending = false;
  }

  /**
   * Manual workspace mode switch from Settings or the native "切回官方 Web"
   * button. Both directions stay behind a confirmation dialog that states the
   * cost: unmounting does not cancel remote work that is in flight/already done.
   * Duplicate requests while a switch/logout is running are ignored.
   */
  private onChangeWorkspaceMode(value: string): void {
    const decision: WorkspaceSwitchDecision =
      decideWorkspaceSwitch(this.workspaceMode, value, this.stage === 'switching', this.logoutInFlight);
    if (decision.kind === 'noop') {
      return;
    }
    if (decision.kind === 'blocked') {
      this.showToast('工作台正在切换或正在退出，请稍候');
      return;
    }
    if (this.switchConfirmPending) {
      return;
    }
    const next: WorkspaceMode = decision.target;
    const inWorkspace: boolean = this.stage === 'workspace';
    const prompt: WorkspaceSwitchPrompt = workspaceSwitchPrompt(next, inWorkspace);
    this.switchConfirmPending = true;
    this.showDialog(
      prompt.title, prompt.message, prompt.confirmLabel, '取消',
      () => {
        this.switchConfirmPending = false;
        if (this.stage === 'workspace') {
          this.applyWorkspaceMode(next);
          return;
        }
        if (this.logoutInFlight || this.stage === 'switching') {
          return;
        }
        this.workspaceMode = next;
        this.persist();
        this.showToast(next === WORKSPACE_MODE_NATIVE
          ? '已选择原生工作台（下次进入工作台生效）'
          : '已选择官方 Web 工作台（下次进入工作台生效）');
      },
      false,
      () => {
        this.switchConfirmPending = false;
      },
    );
  }

  /**
   * Tear the current page down, advance the connection generation and mount
   * the target for the same origin after a short beat. The delayed callback is
   * bound to `switchEpoch` + target and is dropped if cancel/logout/another
   * switch superseded it (old openWorkspace callback protection).
   */
  private applyWorkspaceMode(next: WorkspaceMode): void {
    this.switchConfirmPending = false;
    if (this.logoutInFlight || this.stage === 'switching') {
      return;
    }
    const origin: string = this.workspaceOrigin;
    const authority: string = this.workspaceAuthority;
    this.showSettings = false;
    this.showHelp = false;
    this.connectionGeneration = this.epoch.next();
    this.stage = 'switching';
    this.workspaceMode = next;
    this.persist();
    if (this.switchTimer !== -1) {
      clearTimeout(this.switchTimer);
      this.switchTimer = -1;
    }
    this.switchEpoch += 1;
    const ticket: WorkspaceSwitchTicket = { token: this.switchEpoch, target: next };
    this.switchTimer = setTimeout(() => {
      this.switchTimer = -1;
      if (!workspaceSwitchStillValid(ticket, this.switchEpoch, this.stage, this.workspaceMode)) {
        return;
      }
      if (origin.length === 0) {
        this.stage = 'connect';
        return;
      }
      this.openWorkspace(origin, authority);
    }, WORKSPACE_SWITCH_DELAY_MS);
  }

  build() {
    Stack() {
      if (this.stage === 'connect') {
        ConnectView({
          serverInput: this.serverInput,
          busy: this.connectBusy,
          errorMessage: this.connectError,
          recent: this.recentServers,
          lastAuthority: this.lastSessionAuthority,
          safeTop: this.safeTop,
          safeBottom: this.safeBottom,
          onInputChange: (value: string) => {
            this.onServerInputChange(value);
          },
          onSubmit: () => {
            this.submitConnect();
          },
          onRecentTap: (item: RecentConnection) => {
            this.onRecentTap(item);
          },
          onContinue: () => {
            this.continueLastSession();
          },
          onOpenSettings: () => {
            this.showHelp = false;
            this.showSettings = true;
          },
          onOpenHelp: () => {
            this.showSettings = false;
            this.showHelp = true;
          },
        })
      } else if (this.stage === 'pairing') {
        PairingView({
          snapshot: this.pairingSnapshot,
          authority: this.currentAuthority,
          safeTop: this.safeTop,
          safeBottom: this.safeBottom,
          onBack: () => {
            this.handlePairingBack();
          },
          onCancel: () => {
            this.handlePairingCancel();
          },
          onCheckNow: () => {
            this.pairing?.checkNow();
          },
          onRetryAfterError: () => {
            this.pairing?.retryAfterError();
          },
          onRestart: () => {
            this.handleRestartPairing();
          },
          onHelp: () => {
            this.showSettings = false;
            this.showHelp = true;
          },
          onCopyCode: (code: string) => {
            this.copyPairingCode(code);
          },
        })
      } else if (this.stage === 'workspace') {
        if (this.workspaceMode === WORKSPACE_MODE_NATIVE) {
        NativeWorkspacePage({
          authority: this.workspaceAuthority,
          origin: this.workspaceOrigin,
          loginTag: this.loginTag,
          draftsSaveLocal: this.saveDraftsLocal,
          onSetDraftsSaveLocal: (value: boolean) => {
            this.saveDraftsLocal = value;
            this.persist();
          },
          generation: this.connectionGeneration,
          reduceMotion: this.reduceMotion,
          safeTop: this.safeTop,
            safeBottom: this.safeBottom,
            onBack: () => {
              this.handleWorkspaceBack();
            },
            onOpenSettings: () => {
              this.showHelp = false;
              this.showSettings = true;
            },
            onNeedPair: () => {
              this.handleWebNeedPair();
            },
            onSwitchToWeb: () => {
              // Page-internal fallback goes through the same confirmation as
              // the Settings toggle; never unmount a native page without it.
              this.onChangeWorkspaceMode(WORKSPACE_MODE_WEB);
            },
            backController: this.nativeBack,
          })
        } else {
          WorkspaceView({
            authority: this.workspaceAuthority,
            origin: this.workspaceOrigin,
            safeTop: this.safeTop,
            safeBottom: this.safeBottom,
            onBack: () => {
              this.handleWorkspaceBack();
            },
            onOpenSettings: () => {
              this.showHelp = false;
              this.showSettings = true;
            },
            onNeedPair: () => {
              this.handleWebNeedPair();
            },
          })
        }
      } else {
        Stack() {
          AmbientBackground()
        }
        .width('100%')
        .height('100%')
      }

      if (this.showSettings) {
        SettingsSheet({
          inWorkspace: this.stage === 'workspace',
          currentAuthority: this.stage === 'workspace' ? this.workspaceAuthority : this.currentAuthority,
          autoReconnect: this.autoReconnect,
          recentCount: this.recentServers.length,
          workspaceMode: this.workspaceMode,
          themeMode: this.themeMode,
          reduceMotion: this.reduceMotion,
          safeBottom: this.safeBottom,
          onClose: () => {
            this.showSettings = false;
          },
          onToggleAutoReconnect: (value: boolean) => {
            this.onToggleAutoReconnect(value);
          },
          onClearRecent: () => {
            this.onClearRecent();
          },
          onLogout: () => {
            this.onLogoutRequest();
          },
          onChangeWorkspaceMode: (mode: string) => {
            this.onChangeWorkspaceMode(mode);
          },
          onChangeThemeMode: (mode: string) => {
            this.onChangeThemeMode(mode);
          },
          onToggleReduceMotion: (value: boolean) => {
            this.onToggleReduceMotion(value);
          },
        })
      }

      if (this.showHelp) {
        HelpSheet({
          safeBottom: this.safeBottom,
          onClose: () => {
            this.showHelp = false;
          },
        })
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor($r('app.color.bg_base'))
  }
}
