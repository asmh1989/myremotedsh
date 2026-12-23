import { AbilityConstant, Configuration, ConfigurationConstant, UIAbility, Want } from '@kit.AbilityKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { KeyboardAvoidMode, window } from '@kit.ArkUI';

const DOMAIN: number = 0xD5A0;
const TAG: string = 'DshRemote';

export default class EntryAbility extends UIAbility {
  private mainWindow: window.Window | null = null;
  private avoidAreaListener: ((options: window.AvoidAreaOptions) => void) | null = null;
  private foregroundTick: number = 0;

  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    hilog.info(DOMAIN, TAG, 'Ability onCreate');
    AppStorage.setOrCreate('appForeground', true);
    AppStorage.setOrCreate('appForegroundTick', 0);
    this.publishFontScale(this.context.config.fontSizeScale);
  }

  onDestroy(): void {
    this.unbindWindow();
    hilog.info(DOMAIN, TAG, 'Ability onDestroy');
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    try {
      const mainWindow: window.Window = windowStage.getMainWindowSync();
      this.mainWindow = mainWindow;
      mainWindow.setWindowLayoutFullScreen(true).catch((error: Error) => {
        hilog.warn(DOMAIN, TAG, 'full screen failed: %{public}s', JSON.stringify(error));
      });
      this.applySystemBars();
      this.avoidAreaListener = (options: window.AvoidAreaOptions): void => {
        this.refreshSafeAreas();
      };
      mainWindow.on('avoidAreaChange', this.avoidAreaListener);
    } catch (error) {
      hilog.warn(DOMAIN, TAG, 'window setup skipped: %{public}s', JSON.stringify(error));
    }

    windowStage.loadContent('pages/Index', (err) => {
      if (err.code) {
        hilog.error(DOMAIN, TAG, 'loadContent failed: %{public}s', JSON.stringify(err));
        return;
      }
      hilog.info(DOMAIN, TAG, 'loadContent succeeded');
      this.refreshSafeAreas();
      try {
        // 2026-12-23: OFFSET pans the whole root upward, so the topbar and
        // scrolled text ended up underneath the status-bar glyphs while the
        // composer had focus. RESIZE keeps the topbar inside the safe area and
        // now fits the slimmer composer above the keyboard.
        windowStage.getMainWindowSync().getUIContext().setKeyboardAvoidMode(KeyboardAvoidMode.RESIZE);
        hilog.info(DOMAIN, TAG, 'keyboard avoid mode set to RESIZE');
      } catch (error) {
        hilog.warn(DOMAIN, TAG, 'keyboard avoid mode setup skipped: %{public}s', JSON.stringify(error));
      }
    });
  }

  onWindowStageDestroy(): void {
    this.unbindWindow();
    hilog.info(DOMAIN, TAG, 'Ability onWindowStageDestroy');
  }

  onConfigurationUpdate(newConfig: Configuration): void {
    // P1-05: AppScope configuration.json now follows the system font scale
    // (fontSizeScale: followSystem, fontSizeMaxScale: 1.75). Publish the live
    // ratio so the page can recompute the vp height of the fixed-height-free
    // composer and the reader can re-anchor after metric changes.
    this.publishFontScale(newConfig.fontSizeScale);
    // `this.context.config` can still carry the previously forced theme when
    // the app is switched back to「跟随系统」; the callback argument has the
    // effective color mode. Use it so the transparent status-bar glyphs do
    // not stay white on the now-light background.
    hilog.info(DOMAIN, TAG, 'configuration update colorMode=%{public}d contextColorMode=%{public}d',
      newConfig.colorMode ?? -99, this.context.config.colorMode);
    this.applySystemBars(newConfig.colorMode);
  }

  private publishFontScale(scale: number | undefined): void {
    let value: number = 1;
    if (scale !== undefined && scale !== null && Number.isFinite(scale) && scale > 0) {
      value = scale;
    }
    AppStorage.setOrCreate('fontSizeScale', value);
  }

  private isDarkMode(colorMode?: ConfigurationConstant.ColorMode): boolean {
    if (colorMode === ConfigurationConstant.ColorMode.COLOR_MODE_DARK) {
      return true;
    }
    if (colorMode === ConfigurationConstant.ColorMode.COLOR_MODE_LIGHT) {
      return false;
    }
    return this.context.config.colorMode === ConfigurationConstant.ColorMode.COLOR_MODE_DARK;
  }

  private applySystemBars(colorMode?: ConfigurationConstant.ColorMode): void {
    const mainWindow: window.Window | null = this.mainWindow;
    if (mainWindow === null) {
      return;
    }
    const contentColor: string = this.isDarkMode(colorMode) ? '#FFF2F5F8' : '#FF16212C';
    try {
      mainWindow.setWindowSystemBarProperties({
        statusBarColor: '#00000000',
        navigationBarColor: '#00000000',
        statusBarContentColor: contentColor,
        navigationBarContentColor: contentColor,
      }).catch((error: Error) => {
        hilog.warn(DOMAIN, TAG, 'system bar tint failed: %{public}s', JSON.stringify(error));
      });
    } catch (error) {
      hilog.warn(DOMAIN, TAG, 'system bar setup skipped: %{public}s', JSON.stringify(error));
    }
  }

  private refreshSafeAreas(): void {
    const mainWindow: window.Window | null = this.mainWindow;
    if (mainWindow === null) {
      return;
    }
    try {
      const systemArea: window.AvoidArea = mainWindow.getWindowAvoidArea(window.AvoidAreaType.TYPE_SYSTEM);
      const cutoutArea: window.AvoidArea = mainWindow.getWindowAvoidArea(window.AvoidAreaType.TYPE_CUTOUT);
      let topPx: number = Math.max(systemArea.topRect.height, cutoutArea.topRect.height);
      let bottomPx: number = Math.max(systemArea.bottomRect.height, cutoutArea.bottomRect.height);
      try {
        const indicatorArea: window.AvoidArea =
          mainWindow.getWindowAvoidArea(window.AvoidAreaType.TYPE_NAVIGATION_INDICATOR);
        bottomPx = Math.max(bottomPx, indicatorArea.bottomRect.height);
      } catch (error) {
        // Navigation indicator metrics are optional on some targets.
      }
      const uiContext = mainWindow.getUIContext();
      const topVp: number = uiContext.px2vp(topPx);
      const bottomVp: number = uiContext.px2vp(bottomPx);
      AppStorage.setOrCreate('safeTop', topVp);
      AppStorage.setOrCreate('safeBottom', bottomVp);
    } catch (error) {
      hilog.warn(DOMAIN, TAG, 'safe area read failed: %{public}s', JSON.stringify(error));
    }
  }

  private unbindWindow(): void {
    if (this.mainWindow !== null && this.avoidAreaListener !== null) {
      try {
        this.mainWindow.off('avoidAreaChange', this.avoidAreaListener);
      } catch (error) {
        // Window may already be gone.
      }
    }
    this.avoidAreaListener = null;
    this.mainWindow = null;
  }

  onForeground(): void {
    this.foregroundTick = (AppStorage.get<number>('appForegroundTick') ?? 0) + 1;
    AppStorage.setOrCreate('appForeground', true);
    AppStorage.setOrCreate('appForegroundTick', this.foregroundTick);
    hilog.info(DOMAIN, TAG, 'Ability onForeground tick=%{public}d', this.foregroundTick);
  }

  onBackground(): void {
    this.foregroundTick = (AppStorage.get<number>('appForegroundTick') ?? 0) + 1;
    AppStorage.setOrCreate('appForeground', false);
    AppStorage.setOrCreate('appForegroundTick', this.foregroundTick);
    hilog.info(DOMAIN, TAG, 'Ability onBackground tick=%{public}d', this.foregroundTick);
  }
}
