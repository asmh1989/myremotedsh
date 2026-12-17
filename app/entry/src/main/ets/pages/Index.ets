import { common } from '@kit.AbilityKit';
import { pasteboard } from '@kit.BasicServicesKit';
import { webview } from '@kit.ArkWeb';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { AmbientBackground } from '../components/AmbientBackground';
import { ConnectView } from '../views/ConnectView';
import { PairingView } from '../views/PairingView';
import { WorkspaceView } from '../views/WorkspaceView';
import { SettingsSheet } from '../views/SettingsSheet';
import { HelpSheet } from '../views/HelpSheet';
import {
  AppPreferences,
  RecentConnection,
  StoredState,
  addRecentConnection,
} from '../services/AppPreferences';
import {
  PairingCoordinator,
  PairingSnapshot,
  initialPairingSnapshot,
} from '../services/PairingCoordinator';
import { EndpointParseFailure, NormalizedEndpoint, normalizeEndpoint } from '../core/endpoint';
import { RemoteCookie, formatPairingCode } from '../core/pairing';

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
  @State workspaceCookie: string = '';
  @State recentServers: RecentConnection[] = [];
  @State lastSessionAuthority: string = '';
  @State lastSessionOrigin: string = '';
  @State autoReconnect: boolean = true;
  @State showSettings: boolean = false;
  @State showHelp: boolean = false;

  private prefs: AppPreferences = new AppPreferences();
  private pairing: PairingCoordinator | null = null;
  private activeEndpoint: NormalizedEndpoint | null = null;
  private approvalTimer: number = -1;
  private booted: boolean = false;

  aboutToAppear(): void {
    if (this.booted) {
      return;
    }
    this.booted = true;
    let state: StoredState = { recent: [], lastOrigin: '', lastAuthority: '', autoReconnect: true };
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
      this.openWorkspace(state.lastOrigin, state.lastAuthority, '');
    }
  }

  aboutToDisappear(): void {
    if (this.approvalTimer !== -1) {
      clearTimeout(this.approvalTimer);
      this.approvalTimer = -1;
    }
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
    });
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
  ): void {
    try {
      this.getUIContext().showAlertDialog({
        title: title,
        message: message,
        autoCancel: true,
        primaryButton: {
          value: cancelLabel,
          action: () => {},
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
    this.workspaceCookie = cookieValue;
    this.currentOrigin = endpoint.origin;
    this.currentAuthority = endpoint.authority;
    this.activeEndpoint = endpoint;
    this.lastSessionOrigin = endpoint.origin;
    this.lastSessionAuthority = endpoint.authority;
    this.recentServers = addRecentConnection(
      this.recentServers, endpoint.authority, endpoint.origin, Date.now(),
    );
    this.persist();
    if (this.approvalTimer !== -1) {
      clearTimeout(this.approvalTimer);
    }
    // Let the native "approved" moment breathe before replacing the page.
    this.approvalTimer = setTimeout(() => {
      this.approvalTimer = -1;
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

  private openWorkspace(origin: string, authority: string, cookieValue: string): void {
    this.workspaceOrigin = origin;
    this.workspaceAuthority = authority;
    this.workspaceCookie = cookieValue;
    this.currentOrigin = origin;
    this.currentAuthority = authority;
    this.showSettings = false;
    this.showHelp = false;
    this.stage = 'workspace';
  }

  private continueLastSession(): void {
    if (this.lastSessionOrigin.length === 0) {
      return;
    }
    this.openWorkspace(this.lastSessionOrigin, this.lastSessionAuthority, '');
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
    this.workspaceCookie = '';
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
    this.lastSessionOrigin = '';
    this.lastSessionAuthority = '';
    this.persist();
    this.workspaceCookie = '';
    this.workspaceOrigin = '';
    this.workspaceAuthority = '';
    this.showSettings = false;
    this.showHelp = false;
    this.stage = 'connect';
    this.connectBusy = false;
    this.serverInput = authority;
    this.connectError = '登录状态已失效，请重新申请配对以继续。';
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

  private onLogoutRequest(): void {
    this.showDialog(
      '退出此设备的登录？',
      '将清除此设备上的 DSH 登录 Cookie 并返回连接页。电脑端 DSH 中的已登录设备记录不会被撤销。',
      '退出登录', '取消',
      () => {
        this.performLogout();
      },
      true,
    );
  }

  private performLogout(): void {
    try {
      webview.WebCookieManager.clearAllCookiesSync(false);
      try {
        webview.WebCookieManager.saveCookieSync();
      } catch (error) {
        // Cookie store may not be initialized; clearing state is still safe.
      }
    } catch (error) {
      hilog.warn(DOMAIN, TAG, 'clear cookies failed: %{public}s', JSON.stringify(error));
    }
    const authority: string = this.currentAuthority.length > 0 ? this.currentAuthority : this.workspaceAuthority;
    this.lastSessionOrigin = '';
    this.lastSessionAuthority = '';
    this.workspaceCookie = '';
    this.workspaceOrigin = '';
    this.workspaceAuthority = '';
    this.persist();
    this.showSettings = false;
    this.showHelp = false;
    this.stage = 'connect';
    this.connectBusy = false;
    if (authority.length > 0) {
      this.serverInput = authority;
    }
    this.showToast('已退出此设备的登录');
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
        WorkspaceView({
          authority: this.workspaceAuthority,
          origin: this.workspaceOrigin,
          cookieValue: this.workspaceCookie,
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
