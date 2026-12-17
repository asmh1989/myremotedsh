import { asset } from '@kit.AssetStoreKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { util } from '@kit.ArkTS';
import { RemoteCookie } from '../core/pairing';
import {
  credentialAliasFor,
  isHttpOrigin,
  isRemoteCookieName,
  isRemoteCookieValue,
} from '../core/connection/credential';

const DOMAIN: number = 0xD5A0;
const TAG: string = 'DshRemoteCred';
const ACCESSIBILITY: asset.Accessibility = asset.Accessibility.DEVICE_FIRST_UNLOCKED;
const ASSET_NOT_FOUND: number = 24000002;
const SECRET_MAX_BYTES: number = 1024;
const ALIAS_MAX_BYTES: number = 256;
const LABEL_MAX_BYTES: number = 2048;

/**
 * Credential-free description of a stored login. The cookie value itself is
 * only ever held behind `CredentialStore` and handed to transports.
 */
export interface StoredCredential {
  readonly origin: string;
  readonly cookie: RemoteCookie;
  /** True when Asset Store Kit accepted the write; false = memory-only fallback. */
  readonly persisted: boolean;
}

interface CredentialMetaDto {
  origin?: string;
  cookieName?: string;
  path?: string;
  maxAgeSeconds?: number | null;
  savedAt?: number;
}

function encodeText(text: string): Uint8Array {
  return util.TextEncoder.create('utf-8').encodeInto(text);
}

function decodeText(bytes: Uint8Array): string {
  return util.TextDecoder.create('utf-8', { ignoreBOM: true }).decodeToString(bytes, { stream: false });
}

function buildAssetAlias(origin: string): string {
  return credentialAliasFor(origin);
}

function encodeMeta(meta: CredentialMetaDto): string {
  return JSON.stringify(meta);
}

function parseMeta(text: string): CredentialMetaDto | null {
  try {
    const parsed: CredentialMetaDto = JSON.parse(text) as CredentialMetaDto;
    if (parsed === null || typeof parsed !== 'object') {
      return null;
    }
    return parsed;
  } catch (error) {
    return null;
  }
}

/**
 * Single protected credential source for the native stack.
 *
 * - Keyed by the exact normalized origin (scheme + host + port), so the same
 *   IP on another port never reuses a Remote cookie.
 * - Persists the official `dsh-remote-*` value with Asset Store Kit (hardware
 *   backed, app-private, removed on uninstall). Only the value is secret; the
 *   alias and a local metadata label never contain it.
 * - If the platform service is unavailable, keeps the credential in memory for
 *   this process only and reports `persisted=false`; it never falls back to
 *   Preferences, URLs, logs or page state.
 */
export class CredentialStore {
  private readonly memory: Map<string, StoredCredential> = new Map();
  private persistentAvailable: boolean = true;

  isPersistentAvailable(): boolean {
    return this.persistentAvailable;
  }

  async save(origin: string, cookie: RemoteCookie): Promise<boolean> {
    if (!isHttpOrigin(origin) || !isRemoteCookieName(cookie.name) || !isRemoteCookieValue(cookie.value)) {
      hilog.warn(DOMAIN, TAG, 'refusing invalid credential shape');
      return false;
    }
    let persisted: boolean = false;
    const alias: string = buildAssetAlias(origin);
    const aliasBytes: Uint8Array = encodeText(alias);
    const secretBytes: Uint8Array = encodeText(cookie.value);
    const meta: CredentialMetaDto = {
      origin: origin,
      cookieName: cookie.name,
      path: cookie.path.startsWith('/') ? cookie.path : '/',
      maxAgeSeconds: cookie.maxAgeSeconds,
      savedAt: Date.now(),
    };
    const metaBytes: Uint8Array = encodeText(encodeMeta(meta));
    if (secretBytes.length >= 1 && secretBytes.length <= SECRET_MAX_BYTES
      && aliasBytes.length >= 1 && aliasBytes.length <= ALIAS_MAX_BYTES
      && metaBytes.length >= 1 && metaBytes.length <= LABEL_MAX_BYTES) {
      try {
        const attributes: asset.AssetMap = new Map();
        attributes.set(asset.Tag.SECRET, secretBytes);
        attributes.set(asset.Tag.ALIAS, aliasBytes);
        attributes.set(asset.Tag.ACCESSIBILITY, ACCESSIBILITY);
        attributes.set(asset.Tag.CONFLICT_RESOLUTION, asset.ConflictResolution.OVERWRITE);
        attributes.set(asset.Tag.DATA_LABEL_NORMAL_LOCAL_1, metaBytes);
        await asset.add(attributes);
        persisted = true;
      } catch (error) {
        const err = error as BusinessError;
        hilog.warn(DOMAIN, TAG, 'asset save failed: code=%{public}d', err.code ?? 0);
        this.noteAssetFailure(err.code ?? 0);
      }
    } else {
      hilog.warn(DOMAIN, TAG, 'credential exceeds asset limits; keeping in memory only');
    }
    this.memory.set(origin, {
      origin: origin,
      cookie: {
        name: cookie.name,
        value: cookie.value,
        pair: `${cookie.name}=${cookie.value}`,
        path: cookie.path.startsWith('/') ? cookie.path : '/',
        maxAgeSeconds: cookie.maxAgeSeconds,
      },
      persisted: persisted,
    });
    hilog.info(DOMAIN, TAG, 'credential saved: origin=%{public}s persisted=%{public}s',
      origin, String(persisted));
    return persisted;
  }

  async load(origin: string): Promise<StoredCredential | null> {
    const cached: StoredCredential | undefined = this.memory.get(origin);
    if (cached !== undefined) {
      return cached;
    }
    if (!isHttpOrigin(origin) || !this.persistentAvailable) {
      return null;
    }
    const aliasBytes: Uint8Array = encodeText(buildAssetAlias(origin));
    if (aliasBytes.length > ALIAS_MAX_BYTES) {
      return null;
    }
    try {
      const query: asset.AssetMap = new Map();
      query.set(asset.Tag.ALIAS, aliasBytes);
      query.set(asset.Tag.ACCESSIBILITY, ACCESSIBILITY);
      query.set(asset.Tag.RETURN_TYPE, asset.ReturnType.ALL);
      const rows: Array<asset.AssetMap> = await asset.query(query);
      if (rows.length === 0) {
        return null;
      }
      const row: asset.AssetMap = rows[0];
      const secretRaw: asset.Value | undefined = row.get(asset.Tag.SECRET);
      const metaRaw: asset.Value | undefined = row.get(asset.Tag.DATA_LABEL_NORMAL_LOCAL_1);
      if (!(secretRaw instanceof Uint8Array) || !(metaRaw instanceof Uint8Array)) {
        hilog.warn(DOMAIN, TAG, 'stored credential is missing fields');
        return null;
      }
      const value: string = decodeText(secretRaw as Uint8Array);
      const meta: CredentialMetaDto | null = parseMeta(decodeText(metaRaw as Uint8Array));
      if (meta === null || meta.origin !== origin || typeof meta.cookieName !== 'string'
        || !isRemoteCookieName(meta.cookieName) || !isRemoteCookieValue(value)) {
        hilog.warn(DOMAIN, TAG, 'stored credential failed validation');
        return null;
      }
      const stored: StoredCredential = {
        origin: origin,
        cookie: {
          name: meta.cookieName,
          value: value,
          pair: `${meta.cookieName}=${value}`,
          path: typeof meta.path === 'string' && meta.path.startsWith('/') ? meta.path : '/',
          maxAgeSeconds: typeof meta.maxAgeSeconds === 'number' && meta.maxAgeSeconds > 0
            ? meta.maxAgeSeconds : null,
        },
        persisted: true,
      };
      this.memory.set(origin, stored);
      hilog.info(DOMAIN, TAG, 'credential loaded: origin=%{public}s persisted=true', origin);
      return stored;
    } catch (error) {
      const err = error as BusinessError;
      if (err.code !== ASSET_NOT_FOUND) {
        hilog.warn(DOMAIN, TAG, 'asset load failed: code=%{public}d', err.code ?? 0);
        this.noteAssetFailure(err.code ?? 0);
      }
      return null;
    }
  }

  async clear(origin: string): Promise<void> {
    this.memory.delete(origin);
    if (!isHttpOrigin(origin)) {
      return;
    }
    const aliasBytes: Uint8Array = encodeText(buildAssetAlias(origin));
    if (aliasBytes.length > ALIAS_MAX_BYTES) {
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
    hilog.info(DOMAIN, TAG, 'credential cleared: origin=%{public}s', origin);
  }

  private noteAssetFailure(code: number): void {
    // 24000001 service unavailable / 24000017 capability not supported.
    if (code === 24000001 || code === 24000017) {
      this.persistentAvailable = false;
    }
  }
}

/** Process-wide protected credential source; never exposed to page state. */
export const credentialStore: CredentialStore = new CredentialStore();
