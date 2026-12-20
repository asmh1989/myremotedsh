import { asset } from '@kit.AssetStoreKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { util } from '@kit.ArkTS';
import type { SessionDraft } from '../core/composer/composer';
import {
  COMPOSER_DRAFT_BUDGET_BYTES,
  composerDraftStorageKey,
  parseComposerDrafts,
  serializeComposerDrafts,
} from '../core/composer/composer-drafts';

const DOMAIN: number = 0xD5A0;
const TAG: string = 'DshRemoteDraftVault';
const ACCESSIBILITY: asset.Accessibility = asset.Accessibility.DEVICE_FIRST_UNLOCKED;
const ASSET_NOT_FOUND: number = 24000002;
const ALIAS_MAX_BYTES: number = 256;

/** Result of a stored-draft load: `ok: false` means "could not tell", not "empty". */
export interface ComposerDraftLoadResult {
  readonly ok: boolean;
  readonly drafts: SessionDraft[];
}

/**
 * P2-06 T10: logout must win over the unmounting page's draft flush.
 *
 * NativeWorkspacePage.aboutToDisappear() starts an async flushPersistedDrafts()
 * with the old loginTag. Logout therefore calls clearForLogout(loginTag):
 *   1. the tag is added to `revokedLoginTags` synchronously, before the first
 *      await, so every later save for that login is refused (the tag itself is
 *      never reused: a re-pair generates a new random loginTag);
 *   2. per-login work is serialized, so the asset remove runs after any save
 *      that had already started and cannot be overwritten by it.
 * Deliberate in-page "清除"/toggle-off uses clear()/clearResult() (the latter
 * reports whether the removal was confirmed), which does not revoke the tag
 * and can be followed by a new save for the same login.
 */
const revokedLoginTags: Set<string> = new Set<string>();
const loginQueues: Map<string, Promise<void>> = new Map<string, Promise<void>>();

function enqueueLoginWork(loginTag: string, work: () => Promise<void>): Promise<void> {
  const previous: Promise<void> | undefined = loginQueues.get(loginTag);
  const base: Promise<void> = previous === undefined ? Promise.resolve() : previous;
  const run: Promise<void> = base.then(work, work);
  loginQueues.set(loginTag, run.then((): void => {}, (): void => {}));
  return run;
}

function encodeText(text: string): Uint8Array {
  return util.TextEncoder.create('utf-8').encodeInto(text);
}

function decodeText(bytes: Uint8Array): string {
  return util.TextDecoder.create('utf-8', { ignoreBOM: true }).decodeToString(bytes, { stream: false });
}

/**
 * P2-04b: protected, opt-in persistence for per-session composer drafts.
 *
 * Design contract (docs/native-workspace.md "安全和存储"):
 * - user choice: only used when the user explicitly turns on "本机保存" in the
 *   composer footer; the off default never reads or writes stored drafts;
 * - protected storage: the bounded draft payload is an Asset Store Kit secret
 *   (hardware-backed, app-private, removed on uninstall), never Preferences;
 * - cleanup: turning the option off or tapping "清除" removes this login's
 *   stored asset and the page clears its in-memory draft map.
 * Only draft text/session ids are stored; no credentials, cookies, transport
 * state or Host data. Failures are non-fatal (drafts remain in memory for this
 * run) and never trigger a send/retry. The asset alias is login-scoped.
 */
export class ComposerDraftStore {
  async save(loginTag: string, drafts: SessionDraft[]): Promise<boolean> {
    if (revokedLoginTags.has(loginTag)) {
      return false;
    }
    const payload: string = serializeComposerDrafts(drafts);
    const secretBytes: Uint8Array = encodeText(payload);
    const aliasBytes: Uint8Array = encodeText(composerDraftStorageKey(loginTag));
    if (secretBytes.length < 1 || secretBytes.length > COMPOSER_DRAFT_BUDGET_BYTES
      || aliasBytes.length < 1 || aliasBytes.length > ALIAS_MAX_BYTES) {
      return false;
    }
    let saved: boolean = false;
    await enqueueLoginWork(loginTag, async (): Promise<void> => {
      if (revokedLoginTags.has(loginTag)) {
        return;
      }
      saved = await this.writeDrafts(secretBytes, aliasBytes);
    });
    return saved;
  }

  private async writeDrafts(secretBytes: Uint8Array, aliasBytes: Uint8Array): Promise<boolean> {
    try {
      const attributes: asset.AssetMap = new Map();
      attributes.set(asset.Tag.SECRET, secretBytes);
      attributes.set(asset.Tag.ALIAS, aliasBytes);
      attributes.set(asset.Tag.ACCESSIBILITY, ACCESSIBILITY);
      attributes.set(asset.Tag.CONFLICT_RESOLUTION, asset.ConflictResolution.OVERWRITE);
      await asset.add(attributes);
      return true;
    } catch (error) {
      const err = error as BusinessError;
      hilog.warn(DOMAIN, TAG, 'asset save failed: code=%{public}d', err.code ?? 0);
      return false;
    }
  }

  /**
   * Read the login-scoped stored drafts. Kept for callers that only want the
   * list (a failed read yields []); use loadResult() when the difference
   * between "nothing stored" and "read failed" matters for the UI.
   */
  async load(loginTag: string): Promise<SessionDraft[]> {
    const result: ComposerDraftLoadResult = await this.loadResult(loginTag);
    return result.ok ? result.drafts : [];
  }

  /**
   * Read with an explicit failure signal: revoked tag, unusable alias, or an
   * asset read error (anything other than "not found") yields ok:false. The
   * page must not treat a failed read as an empty store.
   */
  async loadResult(loginTag: string): Promise<ComposerDraftLoadResult> {
    if (revokedLoginTags.has(loginTag)) {
      return { ok: false, drafts: [] };
    }
    const aliasBytes: Uint8Array = encodeText(composerDraftStorageKey(loginTag));
    if (aliasBytes.length < 1 || aliasBytes.length > ALIAS_MAX_BYTES) {
      return { ok: false, drafts: [] };
    }
    let result: ComposerDraftLoadResult = { ok: true, drafts: [] };
    await enqueueLoginWork(loginTag, async (): Promise<void> => {
      if (revokedLoginTags.has(loginTag)) {
        result = { ok: false, drafts: [] };
        return;
      }
      const loaded: SessionDraft[] | null = await this.readDrafts(aliasBytes);
      if (loaded === null) {
        result = { ok: false, drafts: [] };
      } else {
        result = { ok: true, drafts: loaded };
      }
    });
    return revokedLoginTags.has(loginTag) ? { ok: false, drafts: [] } : result;
  }

  private async readDrafts(aliasBytes: Uint8Array): Promise<SessionDraft[] | null> {
    try {
      const query: asset.AssetMap = new Map();
      query.set(asset.Tag.ALIAS, aliasBytes);
      query.set(asset.Tag.ACCESSIBILITY, ACCESSIBILITY);
      query.set(asset.Tag.RETURN_TYPE, asset.ReturnType.ALL);
      const rows: Array<asset.AssetMap> = await asset.query(query);
      if (rows.length === 0) {
        return [];
      }
      const secretRaw: asset.Value | undefined = rows[0].get(asset.Tag.SECRET);
      if (!(secretRaw instanceof Uint8Array)) {
        hilog.warn(DOMAIN, TAG, 'stored draft payload is missing secret bytes');
        return null;
      }
      return parseComposerDrafts(decodeText(secretRaw as Uint8Array));
    } catch (error) {
      const err = error as BusinessError;
      if (err.code === ASSET_NOT_FOUND) {
        return [];
      }
      hilog.warn(DOMAIN, TAG, 'asset load failed: code=%{public}d', err.code ?? 0);
      return null;
    }
  }

  async clear(loginTag: string): Promise<void> {
    await this.clearResult(loginTag);
  }

  /**
   * Same queued removal as clear(), reporting whether the asset is confirmed
   * gone. ASSET_NOT_FOUND already means nothing is stored -> true. A failed
   * asset remove (or an unusable alias) -> false; the caller must not claim
   * "已清除". This never revokes the login tag (that is clearForLogout only).
   */
  async clearResult(loginTag: string): Promise<boolean> {
    const aliasBytes: Uint8Array = encodeText(composerDraftStorageKey(loginTag));
    if (aliasBytes.length < 1 || aliasBytes.length > ALIAS_MAX_BYTES) {
      return false;
    }
    let removed: boolean = false;
    await enqueueLoginWork(loginTag, async (): Promise<void> => {
      removed = await this.removeDrafts(aliasBytes);
    });
    return removed;
  }

  /**
   * Logout-only clear. Revokes the login tag synchronously before the first
   * await (so the unmounting page's draft flush cannot re-save it) and queues
   * the asset removal after any save that is already in flight. An empty tag
   * is still cleared because `composerDraftStorageKey('')` maps to the
   * `default` alias that a legacy workspace with no tag would have used.
   */
  clearForLogout(loginTag: string): Promise<void> {
    revokedLoginTags.add(loginTag);
    return this.clear(loginTag);
  }

  private async removeDrafts(aliasBytes: Uint8Array): Promise<boolean> {
    try {
      const query: asset.AssetMap = new Map();
      query.set(asset.Tag.ALIAS, aliasBytes);
      query.set(asset.Tag.ACCESSIBILITY, ACCESSIBILITY);
      await asset.remove(query);
      return true;
    } catch (error) {
      const err = error as BusinessError;
      if (err.code === ASSET_NOT_FOUND) {
        return true;
      }
      hilog.warn(DOMAIN, TAG, 'asset remove failed: code=%{public}d', err.code ?? 0);
      return false;
    }
  }
}
