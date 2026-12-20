import { asset } from '@kit.AssetStoreKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { util } from '@kit.ArkTS';
import {
  ComposerJournalParseResult,
  ComposerJournalState,
  emptyComposerJournalState,
  parseComposerJournal,
  serializeComposerJournal,
} from '../core/composer/composer-journal';
import { composerDraftStorageKey } from '../core/composer/composer-drafts';
import { forgetComposerMemory } from '../core/composer/composer-memory';

const DOMAIN: number = 0xD5A0;
const TAG: string = 'DshRemoteDraftVault';
const ACCESSIBILITY: asset.Accessibility = asset.Accessibility.DEVICE_FIRST_UNLOCKED;
const ASSET_NOT_FOUND: number = 24000002;
const ALIAS_MAX_BYTES: number = 256;

/**
 * Result of a stored journal load: `ok:false` means "could not tell" (asset
 * read error or corrupt/ambiguous payload), never "empty". `migratedLegacy`
 * says the payload was the old v1 text-only format, whose drafts are returned
 * marked unverified (there was no send marker in that format).
 */
export interface ComposerDraftLoadResult {
  readonly ok: boolean;
  readonly state: ComposerJournalState;
  readonly migratedLegacy: boolean;
}

/**
 * P2-06 T10 + MF-2: logout must win over the unmounting page's draft journal
 * flush.
 *
 * NativeWorkspacePage.aboutToDisappear() may have just queued an async save
 * with the old loginTag. Logout calls clearForLogout(loginTag): the tag is
 * added to `revokedLoginTags` synchronously before the first await, so every
 * later save for that login is refused (the tag is never reused: a re-pair
 * generates a new random loginTag); work is per-login serialized, so the asset
 * remove cannot be overwritten. `clearResult` (in-page clear/toggle-off) does
 * not revoke the tag, because the same login may save again afterwards.
 *
 * `revokedLoginTags`, `loginQueues` and the optional process-memory handoff
 * are app-process state, never persisted.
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
 * P2-04b + MF-2: protected, opt-in persistence for composer drafts and their
 * minimal unresolved-send markers.
 *
 * Design contract (docs/native-workspace.md "安全和存储", native-implementation-
 * plan.md MF-2):
 * - only used after the user explicitly turns on "本机保存"; the off default
 *   NEVER reads or writes this store (the page uses the separate memory-only
 *   module for same-process guard retention);
 * - the v2 journal is one Asset Store secret (hardware-backed, app-private,
 *   removed on uninstall), overwritten as a whole. Drafts, bound version
 *   tokens and minimal request markers are therefore saved atomically;
 * - no credentials, cookies, attachment bytes/ids, URLs or request bodies are
 *   stored; only session ids, draft text, version tokens, request id, local
 *   attempt number, queue/attachment booleans;
 * - the whole save is rejected when the mandatory markers cannot fit the
 *   bounded envelope; ordinary drafts never evict a marker;
 * - turning the option off / tapping "清除" removes this login's asset, while
 *   logout additionally revokes the login tag and clears its memory handoff.
 * The asset alias stays the old login-scoped name so v1 drafts migrate in place.
 */
export class ComposerDraftStore {
  async saveJournal(loginTag: string, state: ComposerJournalState): Promise<boolean> {
    if (revokedLoginTags.has(loginTag)) {
      return false;
    }
    const payload: string = serializeComposerJournal(state);
    if (payload.length === 0) {
      return false;
    }
    const secretBytes: Uint8Array = encodeText(payload);
    const aliasBytes: Uint8Array = encodeText(composerDraftStorageKey(loginTag));
    if (secretBytes.length < 1 || aliasBytes.length < 1 || aliasBytes.length > ALIAS_MAX_BYTES) {
      return false;
    }
    let saved: boolean = false;
    await enqueueLoginWork(loginTag, async (): Promise<void> => {
      if (revokedLoginTags.has(loginTag)) {
        return;
      }
      saved = await this.writeJournal(secretBytes, aliasBytes);
    });
    return saved;
  }

  private async writeJournal(secretBytes: Uint8Array, aliasBytes: Uint8Array): Promise<boolean> {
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
      hilog.warn(DOMAIN, TAG, 'asset journal save failed: code=%{public}d', err.code ?? 0);
      return false;
    }
  }

  /**
   * Read the login-scoped journal. A failed read, invalid alias, revoked tag
   * or corrupt/ambiguous v2 payload is always ok:false; only a confirmed
   * absent asset is an empty ok:true. The page must not overwrite an ok:false
   * vault with a fresh in-memory snapshot.
   */
  async loadJournalResult(loginTag: string): Promise<ComposerDraftLoadResult> {
    const empty: ComposerDraftLoadResult = {
      ok: true,
      state: emptyComposerJournalState(),
      migratedLegacy: false,
    };
    if (revokedLoginTags.has(loginTag)) {
      return { ok: false, state: emptyComposerJournalState(), migratedLegacy: false };
    }
    const aliasBytes: Uint8Array = encodeText(composerDraftStorageKey(loginTag));
    if (aliasBytes.length < 1 || aliasBytes.length > ALIAS_MAX_BYTES) {
      return { ok: false, state: emptyComposerJournalState(), migratedLegacy: false };
    }
    let result: ComposerDraftLoadResult = empty;
    await enqueueLoginWork(loginTag, async (): Promise<void> => {
      if (revokedLoginTags.has(loginTag)) {
        result = { ok: false, state: emptyComposerJournalState(), migratedLegacy: false };
        return;
      }
      const loaded: ComposerDraftLoadResult | null = await this.readJournal(aliasBytes);
      if (loaded === null) {
        result = { ok: false, state: emptyComposerJournalState(), migratedLegacy: false };
      } else {
        result = loaded;
      }
    });
    return revokedLoginTags.has(loginTag)
      ? { ok: false, state: emptyComposerJournalState(), migratedLegacy: false } : result;
  }

  private async readJournal(aliasBytes: Uint8Array): Promise<ComposerDraftLoadResult | null> {
    try {
      const query: asset.AssetMap = new Map();
      query.set(asset.Tag.ALIAS, aliasBytes);
      query.set(asset.Tag.ACCESSIBILITY, ACCESSIBILITY);
      query.set(asset.Tag.RETURN_TYPE, asset.ReturnType.ALL);
      const rows: Array<asset.AssetMap> = await asset.query(query);
      if (rows.length === 0) {
        return { ok: true, state: emptyComposerJournalState(), migratedLegacy: false };
      }
      const secretRaw: asset.Value | undefined = rows[0].get(asset.Tag.SECRET);
      if (!(secretRaw instanceof Uint8Array)) {
        hilog.warn(DOMAIN, TAG, 'stored composer journal is missing secret bytes');
        return null;
      }
      const parsed: ComposerJournalParseResult = parseComposerJournal(decodeText(secretRaw as Uint8Array));
      if (!parsed.ok) {
        hilog.warn(DOMAIN, TAG, 'stored composer journal is corrupt or unsupported');
        return null;
      }
      return { ok: true, state: parsed.state, migratedLegacy: parsed.migratedLegacy };
    } catch (error) {
      const err = error as BusinessError;
      if (err.code === ASSET_NOT_FOUND) {
        return { ok: true, state: emptyComposerJournalState(), migratedLegacy: false };
      }
      hilog.warn(DOMAIN, TAG, 'asset journal load failed: code=%{public}d', err.code ?? 0);
      return null;
    }
  }

  async clear(loginTag: string): Promise<void> {
    await this.clearResult(loginTag);
  }

  /**
   * Same queued removal as clear(), reporting whether the asset is confirmed
   * gone. ASSET_NOT_FOUND already means nothing is stored -> true. A failed
   * asset remove (or unusable alias) -> false; the caller must not claim
   * "已清除". This never revokes the login tag and does not erase the
   * process-memory guard (the page keeps an unresolved send blocked).
   */
  async clearResult(loginTag: string): Promise<boolean> {
    const aliasBytes: Uint8Array = encodeText(composerDraftStorageKey(loginTag));
    if (aliasBytes.length < 1 || aliasBytes.length > ALIAS_MAX_BYTES) {
      return false;
    }
    let removed: boolean = false;
    await enqueueLoginWork(loginTag, async (): Promise<void> => {
      removed = await this.removeJournal(aliasBytes);
    });
    return removed;
  }

  /**
   * Logout-only clear. Revoke synchronously before the first await so the
   * unmounting page's journal flush cannot re-save; queue the asset removal
   * after any save already started; clear the process-memory handoff too.
   */
  clearForLogout(loginTag: string): Promise<void> {
    revokedLoginTags.add(loginTag);
    forgetComposerMemory(loginTag);
    return this.clear(loginTag);
  }

  private async removeJournal(aliasBytes: Uint8Array): Promise<boolean> {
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
      hilog.warn(DOMAIN, TAG, 'asset journal remove failed: code=%{public}d', err.code ?? 0);
      return false;
    }
  }
}
