import { preferences } from '@kit.ArkData';
import { common } from '@kit.AbilityKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { parseWorkspaceMode } from '../core/connection/session-context';
import { ThemeMode, parseThemeMode } from '../core/design/theme';

const DOMAIN: number = 0xD5A0;
const TAG: string = 'DshRemotePrefs';
const STORE_NAME: string = 'dsh_remote_preferences';
const STATE_KEY: string = 'state_v1';
const MAX_RECENT: number = 5;

export interface RecentConnection {
  readonly authority: string;
  readonly origin: string;
  readonly lastUsedAt: number;
}

export interface StoredState {
  readonly recent: RecentConnection[];
  readonly lastOrigin: string;
  readonly lastAuthority: string;
  readonly autoReconnect: boolean;
  /** Workspace implementation: official Web (default) or native preview. */
  readonly workspaceMode: string;
  /** Local, non-secret login isolation id, regenerated on each pairing. */
  readonly loginTag: string;
  /** P1-01 appearance: system (default), light or dark. */
  readonly themeMode: string;
  /** P1-01 accessibility: zero transitions; state changes stay immediate. */
  readonly reduceMotion: boolean;
  /** P2-04b: explicit opt-in to protected local composer-draft saving. */
  readonly saveDraftsLocal: boolean;
}

export function emptyStoredState(): StoredState {
  return {
    recent: [], lastOrigin: '', lastAuthority: '', autoReconnect: true,
    workspaceMode: 'web', loginTag: '', themeMode: 'system', reduceMotion: false, saveDraftsLocal: false,
  };
}

/**
 * Small local preference store. It stores only addresses and timestamps.
 * Pairing secrets, tickets and the official Remote cookie are never written
 * here: the former stay in memory; the latter belongs to ArkWeb's cookie jar.
 */
export class AppPreferences {
  private store: preferences.Preferences | null = null;

  init(context: common.UIAbilityContext): StoredState {
    try {
      this.store = preferences.getPreferencesSync(context, { name: STORE_NAME });
      const raw = this.store.getSync(STATE_KEY, '') as string;
      if (typeof raw !== 'string' || raw.length === 0) {
        return emptyStoredState();
      }
      const parsed = JSON.parse(raw) as StoredState;
      return this.sanitize(parsed);
    } catch (error) {
      hilog.warn(DOMAIN, TAG, 'preferences unavailable: %{public}s', JSON.stringify(error));
      return emptyStoredState();
    }
  }

  save(state: StoredState): void {
    if (this.store === null) {
      return;
    }
    try {
      this.store.putSync(STATE_KEY, JSON.stringify(state));
      this.store.flushSync();
    } catch (error) {
      hilog.warn(DOMAIN, TAG, 'preferences save failed: %{public}s', JSON.stringify(error));
    }
  }

  private sanitize(parsed: StoredState): StoredState {
    if (parsed === null || parsed === undefined || !Array.isArray(parsed.recent)) {
      return emptyStoredState();
    }
    const valid: RecentConnection[] = [];
    for (const item of parsed.recent) {
      if (valid.length >= MAX_RECENT) {
        break;
      }
      if (item !== null && item !== undefined
        && typeof item.authority === 'string' && typeof item.origin === 'string'
        && typeof item.lastUsedAt === 'number' && item.origin.startsWith('http://')) {
        valid.push({
          authority: item.authority,
          origin: item.origin,
          lastUsedAt: item.lastUsedAt,
        });
      }
    }
    const lastOrigin: string = typeof parsed.lastOrigin === 'string' && parsed.lastOrigin.startsWith('http://')
      ? parsed.lastOrigin : '';
    const lastAuthority: string = typeof parsed.lastAuthority === 'string' ? parsed.lastAuthority : '';
    const themeMode: ThemeMode = parseThemeMode(
      typeof parsed.themeMode === 'string' ? parsed.themeMode : undefined);
    return {
      recent: valid,
      lastOrigin: lastOrigin,
      lastAuthority: lastAuthority,
      autoReconnect: typeof parsed.autoReconnect === 'boolean' ? parsed.autoReconnect : true,
      workspaceMode: parseWorkspaceMode(
        typeof parsed.workspaceMode === 'string' ? parsed.workspaceMode : undefined),
      loginTag: typeof parsed.loginTag === 'string' && parsed.loginTag.length <= 64 ? parsed.loginTag : '',
      themeMode: themeMode,
      reduceMotion: typeof parsed.reduceMotion === 'boolean' ? parsed.reduceMotion : false,
      saveDraftsLocal: typeof parsed.saveDraftsLocal === 'boolean' ? parsed.saveDraftsLocal : false,
    };
  }
}

export function addRecentConnection(
  existing: RecentConnection[],
  authority: string,
  origin: string,
  now: number,
): RecentConnection[] {
  const next: RecentConnection[] = [{ authority, origin, lastUsedAt: now }];
  for (const item of existing) {
    if (item.origin !== origin && next.length < MAX_RECENT) {
      next.push(item);
    }
  }
  return next;
}
