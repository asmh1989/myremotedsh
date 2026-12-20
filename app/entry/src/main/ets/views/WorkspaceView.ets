import { webview } from '@kit.ArkWeb';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { cookieValueForWeb } from '../core/pairing';
import { credentialStore, StoredCredential } from '../services/CredentialStore';
import {
  WorkspaceCookieAction,
  WorkspaceCookieIdentity,
  decideWorkspaceCookie,
} from '../core/connection/workspace-cookie';

const DOMAIN: number = 0xD5A0;
const TAG: string = 'DshRemoteWeb';

type WorkspaceErrorKind = 'none' | 'expired' | 'network' | 'http';

function webErrorCode(error: Object): number {
  const err = error as BusinessError;
  return err !== null && err !== undefined && typeof err.code === 'number' ? err.code : 0;
}

@Component
export struct WorkspaceView {
  @Prop authority: string = '';
  @Prop origin: string = '';
  @Prop safeTop: number = 0;
  @Prop safeBottom: number = 0;

  onBack: () => void = () => {};
  onOpenSettings: () => void = () => {};
  onNeedPair: () => void = () => {};

  @State loading: boolean = true;
  @State progress: number = 0;
  @State errorKind: WorkspaceErrorKind = 'none';
  @State errorMessage: string = '';
  @State errorCode: number = 0;

  private controller: webview.WebviewController = new webview.WebviewController();
  private attached: boolean = false;
  private navigationStarted: boolean = false;
  private firstLoad: boolean = true;
  private disposed: boolean = false;
  private loadFallbackTimer: number = -1;
  private watchdogTimer: number = -1;
  private provisionalError: boolean = false;
  /** Invalidates in-flight credential loads across reload/unmount. */
  private navigationToken: number = 0;

  aboutToDisappear(): void {
    this.disposed = true;
    if (this.loadFallbackTimer !== -1) {
      clearTimeout(this.loadFallbackTimer);
      this.loadFallbackTimer = -1;
    }
    this.clearWatchdog();
  }

  private statusLabel(): string {
    if (this.loading) {
      return '正在载入…';
    }
    if (this.errorKind === 'expired') {
      return '需要重新配对';
    }
    if (this.errorKind !== 'none') {
      return '连接中断';
    }
    return '已配对';
  }

  private statusColor(): ResourceColor {
    if (this.errorKind !== 'none') {
      return $r('app.color.error');
    }
    return $r('app.color.brand');
  }

  private loadingPercent(): string {
    const value: number = Math.max(6, Math.min(100, Math.round(this.progress)));
    return `${value}%`;
  }

  private errorTitle(): string {
    if (this.errorKind === 'expired') {
      return '需要重新配对';
    }
    if (this.errorKind === 'http') {
      return 'DSH 返回了错误';
    }
    return '页面没有载入成功';
  }

  private errorBody(): string {
    if (this.errorKind === 'expired') {
      return '这台设备的登录状态已失效，或尚未获得批准。请点“重新配对”：本机会清除这个站点的旧登录凭据与网页登录 Cookie，然后返回连接页重新申请配对，配对成功后会自动进入工作台。';
    }
    if (this.errorKind === 'http') {
      return `DSH 返回了 HTTP ${this.errorCode}。请确认电脑端 DSH 运行正常，然后重新加载。`;
    }
    if (this.errorMessage.length > 0) {
      return `无法连接到 DSH 工作台。请检查手机与电脑是否仍在同一网络，以及电脑端 DSH 是否仍在运行。`;
    }
    return '请检查网络连接，并确认电脑端 DSH 仍在运行，然后重新加载。';
  }

  private errorDetail(): string {
    if (this.errorKind === 'network' && this.errorMessage.length > 0) {
      return `网络错误：${this.errorMessage}`;
    }
    return '';
  }

  private handleAttached(): void {
    if (this.attached) {
      return;
    }
    this.attached = true;
    hilog.info(DOMAIN, TAG, 'controller attached');
    // The Web is created with about:blank. Wait for that initial document to
    // finish (onPageEnd) before we inject the cookie and navigate, otherwise
    // the pending about:blank navigation can replace our loadUrl.
    this.loadFallbackTimer = setTimeout(() => {
      this.loadFallbackTimer = -1;
      if (!this.navigationStarted) {
        this.beginNavigation();
      }
    }, 800);
  }

  private beginNavigation(): void {
    if (this.disposed || this.navigationStarted) {
      return;
    }
    if (this.loadFallbackTimer !== -1) {
      clearTimeout(this.loadFallbackTimer);
      this.loadFallbackTimer = -1;
    }
    this.navigationStarted = true;
    this.navigateWithStoredCredential();
  }

  /**
   * P2-06 T10: the protected credential for this exact origin is the only
   * source of truth for every Web navigation (first load and reload). A cookie
   * in the ArkWeb jar is reused only when it is byte-for-byte the stored
   * same-origin cookie; otherwise it is overwritten with the stored credential
   * before the request. No credential -> expired error, never a stale cookie.
   */
  private navigateWithStoredCredential(): void {
    if (this.disposed) {
      return;
    }
    const origin: string = this.origin;
    if (origin.length === 0) {
      this.showError('expired', 401, '');
      return;
    }
    const token: number = this.navigationToken + 1;
    this.navigationToken = token;
    credentialStore.load(origin).then((stored: StoredCredential | null) => {
      if (this.disposed || token !== this.navigationToken) {
        return;
      }
      const identity: WorkspaceCookieIdentity | null = stored === null ? null : {
        origin: stored.origin,
        name: stored.cookie.name,
        value: stored.cookie.value,
      };
      // fetchCookieSync(origin + '/') returns only cookies ArkWeb considers
      // applicable to this URL/origin; never read another origin's jar entry.
      let existing: string = '';
      try {
        existing = webview.WebCookieManager.fetchCookieSync(origin + '/');
      } catch (error) {
        existing = '';
        hilog.warn(DOMAIN, TAG, 'cookie fetch failed: code=%{public}d', webErrorCode(error as Object));
      }
      const action: WorkspaceCookieAction = decideWorkspaceCookie(origin, identity, existing);
      if (action === 'expired' || stored === null) {
        this.showError('expired', 401, '');
        return;
      }
      hilog.info(DOMAIN, TAG, 'workspace cookie decision: action=%{public}s', action);
      if (action === 'inject') {
        try {
          // configCookieSync expects Set-Cookie format. This sets the official
          // Remote cookie before the first document request, so DSH sees the
          // same authenticated browser session it issued to this device.
          webview.WebCookieManager.configCookieSync(
            origin + '/', cookieValueForWeb(stored.cookie, true), false, true);
          webview.WebCookieManager.saveCookieSync();
          hilog.info(DOMAIN, TAG, 'remote cookie injected before navigation');
        } catch (error) {
          hilog.warn(DOMAIN, TAG, 'cookie injection failed: code=%{public}d', webErrorCode(error as Object));
        }
      }
      this.startLoadingDocument();
    }).catch((error: Object) => {
      if (this.disposed || token !== this.navigationToken) {
        return;
      }
      hilog.warn(DOMAIN, TAG, 'credential load failed: code=%{public}d', webErrorCode(error));
      this.showError('expired', 401, '');
    });
  }

  private startLoadingDocument(): void {
    if (this.disposed) {
      return;
    }
    this.errorKind = 'none';
    this.errorMessage = '';
    this.errorCode = 0;
    this.progress = 0;
    this.loading = true;
    this.firstLoad = true;
    this.provisionalError = false;
    this.loadDocument();
  }

  private loadDocument(): void {
    if (this.disposed) {
      return;
    }
    try {
      hilog.info(DOMAIN, TAG, 'loadUrl start');
      this.controller.loadUrl(this.origin + '/');
      this.startWatchdog();
    } catch (error) {
      this.loading = false;
      this.firstLoad = false;
      this.errorKind = 'network';
      this.errorMessage = '无法发起页面加载';
      hilog.error(DOMAIN, TAG, 'loadUrl failed: %{public}s', JSON.stringify(error));
    }
  }

  private clearWatchdog(): void {
    if (this.watchdogTimer !== -1) {
      clearTimeout(this.watchdogTimer);
      this.watchdogTimer = -1;
    }
  }

  private startWatchdog(): void {
    this.clearWatchdog();
    // ArkWeb's own connect timeout can take ~35 s on a dead LAN peer. Give a
    // first load time to finish, then surface an actionable retry overlay while
    // the underlying request may still complete on its own.
    this.watchdogTimer = setTimeout(() => {
      this.watchdogTimer = -1;
      if (this.disposed || !this.loading || this.errorKind !== 'none') {
        return;
      }
      this.provisionalError = true;
      this.loading = false;
      this.firstLoad = false;
      this.errorKind = 'network';
      this.errorMessage = '';
      this.errorCode = 0;
    }, 12000);
  }

  private reload(): void {
    if (this.origin.length === 0) {
      return;
    }
    this.errorKind = 'none';
    this.errorMessage = '';
    this.errorCode = 0;
    this.progress = 0;
    this.loading = true;
    this.firstLoad = true;
    this.navigationStarted = true;
    this.provisionalError = false;
    this.clearWatchdog();
    // A reload is a new navigation too: re-read the current stored credential
    // instead of trusting whatever cookie the jar holds now.
    this.navigateWithStoredCredential();
  }

  private showError(kind: WorkspaceErrorKind, code: number, message: string): void {
    this.clearWatchdog();
    this.provisionalError = false;
    this.firstLoad = false;
    this.loading = false;
    this.errorKind = kind;
    this.errorCode = code;
    this.errorMessage = message;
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
        this.IconButton($r('app.media.ic_back'), '返回连接页', () => {
          this.onBack();
        })

        Column({ space: 1 }) {
          Text(this.authority)
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text_primary'))
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          Row({ space: 5 }) {
            Circle()
              .width(6)
              .height(6)
              .fill(this.statusColor())
            Text(this.statusLabel())
              .fontSize(11)
              .fontColor($r('app.color.text_tertiary'))
          }
          .alignItems(VerticalAlign.Center)
        }
        .layoutWeight(1)
        .alignItems(HorizontalAlign.Center)
        .padding({ left: 4, right: 4 })

        this.IconButton($r('app.media.ic_refresh'), '重新加载', () => {
          this.reload();
        })
        this.IconButton($r('app.media.ic_more'), '更多操作', () => {
          this.onOpenSettings();
        })
      }
      .width('100%')
      .height(56)
      .padding({ left: 4, right: 4 })
      .alignItems(VerticalAlign.Center)
      .backgroundColor($r('app.color.card'))

      Divider()
        .color($r('app.color.divider'))
        .strokeWidth(1)
    }
    .width('100%')
  }

  @Builder
  LoadingOverlay() {
    Column() {
      Image($r('app.media.brand_mark'))
        .width(72)
        .height(72)
      Text('正在打开 DSH 工作台…')
        .fontSize(16)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.text_primary'))
        .margin({ top: 20 })
      Text(this.authority)
        .fontSize(12)
        .fontColor($r('app.color.text_tertiary'))
        .margin({ top: 6 })
      Stack({ alignContent: Alignment.Start }) {
        Row()
          .width('100%')
          .height(3)
          .backgroundColor($r('app.color.divider'))
          .borderRadius(2)
        Row()
          .width(this.loadingPercent())
          .height(3)
          .backgroundColor($r('app.color.brand'))
          .borderRadius(2)
          .animation({ duration: 200, curve: Curve.EaseOut })
      }
      .width(156)
      .height(3)
      .margin({ top: 22 })
      Row({ space: 6 }) {
        Image($r('app.media.ic_shield'))
          .width(14)
          .height(14)
          .opacity(0.6)
        Text('使用已批准的官方配对会话')
          .fontSize(12)
          .fontColor($r('app.color.text_tertiary'))
      }
      .margin({ top: 18 })
      .alignItems(VerticalAlign.Center)
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
    .alignItems(HorizontalAlign.Center)
    .backgroundColor($r('app.color.card'))
  }

  @Builder
  PrimaryButton(label: string, action: () => void) {
    Button({ type: ButtonType.Capsule, stateEffect: true }) {
      Row({ space: 8 }) {
        Text(label)
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.on_brand'))
      }
      .justifyContent(FlexAlign.Center)
      .alignItems(VerticalAlign.Center)
    }
    .width('100%')
    .height(52)
    .padding(0)
    .backgroundColor($r('app.color.brand'))
    .onClick(action)
  }

  @Builder
  SecondaryButton(label: string, action: () => void) {
    Button({ type: ButtonType.Capsule, stateEffect: true }) {
      Row() {
        Text(label)
          .fontSize(15)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text_primary'))
      }
      .justifyContent(FlexAlign.Center)
      .alignItems(VerticalAlign.Center)
    }
    .width('100%')
    .height(48)
    .padding(0)
    .backgroundColor($r('app.color.card'))
    .border({ width: 1, color: $r('app.color.border') })
    .onClick(action)
  }

  @Builder
  ErrorOverlay() {
    Column() {
      Stack() {
        Circle()
          .width(68)
          .height(68)
          .fill(this.errorKind === 'expired' ? $r('app.color.warning_bg') : $r('app.color.error_bg'))
        Image(this.errorKind === 'expired' ? $r('app.media.ic_lock_warning') : $r('app.media.ic_wifi_off_error'))
          .width(30)
          .height(30)
      }
      .width(68)
      .height(68)

      Text(this.errorTitle())
        .fontSize(22)
        .fontWeight(FontWeight.Bold)
        .fontColor($r('app.color.text_primary'))
        .margin({ top: 20 })
        .textAlign(TextAlign.Center)

      Text(this.errorBody())
        .fontSize(14)
        .fontColor($r('app.color.text_secondary'))
        .lineHeight(22)
        .textAlign(TextAlign.Center)
        .margin({ top: 10 })

      if (this.errorDetail().length > 0) {
        Text(this.errorDetail())
          .fontSize(12)
          .fontColor($r('app.color.text_tertiary'))
          .textAlign(TextAlign.Center)
          .margin({ top: 10 })
      }

      Column() {
        if (this.errorKind === 'expired') {
          this.PrimaryButton('重新配对', () => {
            this.onNeedPair();
          })
          Row().height(10)
          this.SecondaryButton('返回连接页', () => {
            this.onBack();
          })
        } else {
          this.PrimaryButton('重新加载', () => {
            this.reload();
          })
          Row().height(10)
          this.SecondaryButton('返回连接页', () => {
            this.onBack();
          })
        }
      }
      .width('100%')
      .margin({ top: 28 })
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
    .alignItems(HorizontalAlign.Center)
    .padding({ left: 32, right: 32 })
    .backgroundColor($r('app.color.card'))
  }

  build() {
    Column() {
      Column() {
        this.TopBar()

        Stack() {
          Web({ src: 'about:blank', controller: this.controller })
            .width('100%')
            .height('100%')
            .javaScriptAccess(true)
            .domStorageAccess(true)
            .fileAccess(false)
            .imageAccess(true)
            .onlineImageAccess(true)
            .mixedMode(MixedMode.All)
            .cacheMode(CacheMode.Default)
            .darkMode(WebDarkMode.Auto)
            .forceDarkAccess(false)
            .zoomAccess(false)
            .backgroundColor($r('app.color.card'))
            .onControllerAttached(() => {
              this.handleAttached();
            })
            .onPageBegin((event: OnPageBeginEvent) => {
              if (this.navigationStarted && this.firstLoad) {
                this.loading = true;
                this.progress = 0;
              }
            })
            .onProgressChange((event: OnProgressChangeEvent) => {
              if (this.navigationStarted && this.firstLoad && !this.disposed) {
                this.progress = event.newProgress;
              }
            })
            .onPageEnd((event: OnPageEndEvent) => {
              if (this.disposed) {
                return;
              }
              if (!this.navigationStarted || event.url === 'about:blank') {
                // about:blank finished. Defer so we are outside the page event;
                // beginNavigation() is a no-op if a real navigation already began.
                setTimeout(() => {
                  this.beginNavigation();
                }, 0);
                return;
              }
              this.clearWatchdog();
              if (this.provisionalError) {
                this.provisionalError = false;
                this.errorKind = 'none';
                this.errorMessage = '';
                this.errorCode = 0;
              }
              if (this.firstLoad || this.loading) {
                this.firstLoad = false;
                this.loading = false;
                this.progress = 100;
              }
            })
            .onHttpErrorReceive((event: OnHttpErrorReceiveEvent) => {
              if (this.disposed || !this.navigationStarted || !event.request.isMainFrame()) {
                return;
              }
              const code: number = event.response.getResponseCode();
              if (code === 401) {
                this.showError('expired', code, '');
              } else if (code >= 400) {
                this.showError('http', code, '');
              }
            })
            .onErrorReceive((event: OnErrorReceiveEvent) => {
              if (this.disposed || !this.navigationStarted || !event.request.isMainFrame()) {
                return;
              }
              const code: number = event.error.getErrorCode();
              if (code !== 0) {
                this.showError('network', code, event.error.getErrorInfo());
              }
            })

          if (this.loading) {
            this.LoadingOverlay()
          }

          if (this.errorKind !== 'none') {
            this.ErrorOverlay()
          }
        }
        .width('100%')
        .layoutWeight(1)
        .backgroundColor($r('app.color.card'))
      }
      .width('100%')
      .layoutWeight(1)
      .padding({ top: this.safeTop })
      .backgroundColor($r('app.color.card'))

      Row()
        .width('100%')
        .height(this.safeBottom)
        .backgroundColor($r('app.color.card'))
    }
    .width('100%')
    .height('100%')
    .backgroundColor($r('app.color.card'))
  }
}
