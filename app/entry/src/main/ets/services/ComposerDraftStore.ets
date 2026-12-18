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
    const payload: string = serializeComposerDrafts(drafts);
    const secretBytes: Uint8Array = encodeText(payload);
    const aliasBytes: Uint8Array = encodeText(composerDraftStorageKey(loginTag));
    if (secretBytes.length < 1 || secretBytes.length > COMPOSER_DRAFT_BUDGET_BYTES
      || aliasBytes.length < 1 || aliasBytes.length > ALIAS_MAX_BYTES) {
      return false;
    }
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

  async load(loginTag: string): Promise<SessionDraft[]> {
    const aliasBytes: Uint8Array = encodeText(composerDraftStorageKey(loginTag));
    if (aliasBytes.length < 1 || aliasBytes.length > ALIAS_MAX_BYTES) {
      return [];
    }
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
        return [];
      }
      return parseComposerDrafts(decodeText(secretRaw as Uint8Array));
    } catch (error) {
      const err = error as BusinessError;
      if (err.code !== ASSET_NOT_FOUND) {
        hilog.warn(DOMAIN, TAG, 'asset load failed: code=%{public}d', err.code ?? 0);
      }
      return [];
    }
  }

  async clear(loginTag: string): Promise<void> {
    const aliasBytes: Uint8Array = encodeText(composerDraftStorageKey(loginTag));
    if (aliasBytes.length < 1 || aliasBytes.length > ALIAS_MAX_BYTES) {
      return;
    }
    try {
      const query: asset.AssetMap = new Map();
      query.set(asset.Tag.ALIAS, aliasBytes);
      query.set(asset.Tag.ACCESSIBILITY, ACCESSIBILITY);
      await asset.remove(query);
    } catch (error) {
      const err = error as BusinessError;
      if (err.code !== ASSET_NOT_FOUND) {
        hilog.warn(DOMAIN, TAG, 'asset remove failed: code=%{public}d', err.code ?? 0);
      }
    }
  }
}
