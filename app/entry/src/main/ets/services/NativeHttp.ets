import { http } from '@kit.NetworkKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';

const DOMAIN: number = 0xD5A0;
const TAG: string = 'DshRemoteHttp';

export type NativeTransportFailure = 'none' | 'timeout' | 'network' | 'other';

/** Result of one native HTTP request; never contains credentials or URL query. */
export interface NativeHttpResult {
  /** True when an HTTP response was received (any status code). */
  readonly ok: boolean;
  readonly status: number;
  readonly body: string;
  readonly contentType: string;
  readonly failureKind: NativeTransportFailure;
  readonly errorMessage: string;
}

export const NATIVE_PROBE_TIMEOUT_MS: number = 6000;
export const NATIVE_RPC_TIMEOUT_MS: number = 15000;
export const NATIVE_UPLOAD_TIMEOUT_MS: number = 60000;

/**
 * One-shot cancellation for a single native HTTP request. A binary upload can
 * be large, so removing its draft / leaving the page destroys the underlying
 * HttpRequest and ignores its late result. No credential or body is kept here.
 */
export class NativeHttpCancelToken {
  private cancelled: boolean = false;
  private listeners: Array<() => void> = [];

  isCancelled(): boolean {
    return this.cancelled;
  }

  onCancel(listener: () => void): void {
    if (this.cancelled) {
      listener();
      return;
    }
    this.listeners.push(listener);
  }

  cancel(): void {
    if (this.cancelled) {
      return;
    }
    this.cancelled = true;
    const snapshot: Array<() => void> = this.listeners.slice();
    this.listeners = [];
    for (let index: number = 0; index < snapshot.length; index++) {
      try {
        snapshot[index]();
      } catch (error) {
        // Cancellation is best effort; the request owner ignores its result.
      }
    }
  }

  clear(): void {
    this.listeners = [];
  }
}

function headerTextOf(response: http.HttpResponse): string {
  try {
    if (typeof response.header === 'string') {
      return response.header;
    }
    if (response.header !== undefined && response.header !== null) {
      return JSON.stringify(response.header);
    }
  } catch (error) {
    // Header formatting is diagnostic only.
  }
  return '';
}

function contentTypeOf(headerText: string): string {
  const match: RegExpExecArray | null =
    /content-type["']?\s*[:=]\s*["']?([^"',\r\n}]+)/i.exec(headerText);
  if (match === null) {
    return '';
  }
  return match[1].trim().toLowerCase();
}

function failureKindOf(error: BusinessError): NativeTransportFailure {
  const message: string = (error.message ?? '').toLowerCase();
  if (message.includes('timeout') || message.includes('timed out') || message.includes('超时')
    || error.code === 2300028) {
    return 'timeout';
  }
  if (error.code === 2300006 || error.code === 2300007 || error.code === 2300009
    || error.code === 2300047 || error.code === 2300997 || error.code === 2300998) {
    return 'network';
  }
  return 'other';
}

/**
 * Native HTTP transport for the DSH gateway.
 *
 * - Uses the exact normalized origin for URL, Origin and Referer; the cookie
 *   pair is supplied per request by the credential provider, never stored here.
 * - `maxRedirects: 0`: credentials are never forwarded across a redirect;
 *   any 3xx is returned as a status for the caller to reject.
 * - `usingCache: false` and `usingProxy: false`; one HttpRequest per call.
 */
export class NativeHttp {
  private static async send(
    origin: string,
    path: string,
    method: http.RequestMethod,
    cookiePair: string,
    body: string,
    jsonBody: boolean,
    timeoutMs: number,
    secFetchSite: string = 'same-origin',
    binaryBody: ArrayBuffer | null = null,
    contentType: string = '',
    cancelToken: NativeHttpCancelToken | null = null,
  ): Promise<NativeHttpResult> {
    if (!origin.startsWith('http://') || !path.startsWith('/')) {
      return {
        ok: false, status: 0, body: '', contentType: '', failureKind: 'other',
        errorMessage: 'invalid request target',
      };
    }
    const request = http.createHttp();
    let cancelListener: (() => void) | null = null;
    if (cancelToken !== null) {
      if (cancelToken.isCancelled()) {
        request.destroy();
        return {
          ok: false, status: 0, body: '', contentType: '', failureKind: 'other',
          errorMessage: 'request cancelled',
        };
      }
      cancelListener = () => {
        try {
          request.destroy();
        } catch (error) {
          // The request may already have completed.
        }
      };
      cancelToken.onCancel(cancelListener);
    }
    const headers: Record<string, string> = {
      'Origin': origin,
      'Referer': origin + '/',
      'Sec-Fetch-Site': secFetchSite,
      'Accept': (jsonBody || binaryBody !== null) ? 'application/json' : 'text/html',
      'Cache-Control': 'no-cache',
    };
    if (cookiePair.length > 0) {
      headers['Cookie'] = cookiePair;
    }
    if (jsonBody) {
      headers['Content-Type'] = 'application/json';
    } else if (binaryBody !== null && contentType.length > 0) {
      headers['Content-Type'] = contentType;
    }
    const options: http.HttpRequestOptions = {
      method: method,
      header: headers,
      body: binaryBody !== null ? binaryBody : (jsonBody ? body : undefined),
      expectDataType: http.HttpDataType.STRING,
      usingCache: false,
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
      usingProxy: false,
      maxRedirects: 0,
      priority: 100,
    };
    try {
      const response = await request.request(origin + path, options);
      let responseBody: string = '';
      if (typeof response.result === 'string') {
        responseBody = response.result;
      }
      const headerText: string = headerTextOf(response);
      return {
        ok: true,
        status: Number(response.responseCode),
        body: responseBody,
        contentType: contentTypeOf(headerText),
        failureKind: 'none',
        errorMessage: '',
      };
    } catch (error) {
      const err = error as BusinessError;
      const cancelled: boolean = cancelToken !== null && cancelToken.isCancelled();
      const kind: NativeTransportFailure = failureKindOf(err);
      if (!cancelled) {
        hilog.warn(DOMAIN, TAG, 'native http failed: kind=%{public}s code=%{public}d',
          kind, err.code ?? 0);
      }
      return {
        ok: false,
        status: 0,
        body: '',
        contentType: '',
        failureKind: kind,
        errorMessage: cancelled ? 'request cancelled' : (err.message ?? 'network error'),
      };
    } finally {
      if (cancelToken !== null) {
        cancelToken.clear();
      }
      request.destroy();
    }
  }

  /** `HEAD /` with the paired origin's Remote cookie (200 = authenticated). */
  static async headRoot(
    origin: string,
    cookiePair: string,
    timeoutMs: number = NATIVE_PROBE_TIMEOUT_MS,
  ): Promise<NativeHttpResult> {
    return NativeHttp.send(origin, '/', http.RequestMethod.HEAD, cookiePair, '', false, timeoutMs);
  }

  /** POST one JSON RPC body to a validated `/api/<method>` path. */
  static async postRpc(
    origin: string,
    path: string,
    cookiePair: string,
    body: string,
    timeoutMs: number = NATIVE_RPC_TIMEOUT_MS,
  ): Promise<NativeHttpResult> {
    return NativeHttp.send(origin, path, http.RequestMethod.POST, cookiePair, body, true, timeoutMs);
  }

  /**
   * GET one authenticated Host route. Only the SDK's fixed `/api/` read paths
   * reach this method; the cookie stays scoped to the paired origin and
   * redirects are never followed.
   */
  static async getAuthenticated(
    origin: string,
    path: string,
    cookiePair: string,
    timeoutMs: number = NATIVE_RPC_TIMEOUT_MS,
  ): Promise<NativeHttpResult> {
    return NativeHttp.send(origin, path, http.RequestMethod.GET, cookiePair, '', false, timeoutMs);
  }

  /**
   * POST raw image bytes to `/api/session/uploadFileBinary` with the exact
   * application/octet-stream content type the RC3 Host requires. The response
   * is still a JSON envelope; callers parse it with parseBinaryUploadResponse.
   * The path must already be validated/encoded by buildBinaryUploadPath; this
   * transport never logs the path, its query, cookie or body.
   */
  static async postBinaryUpload(
    origin: string,
    path: string,
    cookiePair: string,
    bytes: ArrayBuffer,
    timeoutMs: number = NATIVE_UPLOAD_TIMEOUT_MS,
    cancelToken: NativeHttpCancelToken | null = null,
  ): Promise<NativeHttpResult> {
    return NativeHttp.send(
      origin, path, http.RequestMethod.POST, cookiePair, '', false, timeoutMs,
      'same-origin', bytes, 'application/octet-stream', cancelToken,
    );
  }

  /**
   * Developer fault injection for P0-03/P0-07: one HEAD / with a cross-site
   * fetch metadata header and no cookie. DSH's trust fence must answer 403;
   * this never sends a credential and is only reachable from the self-check UI.
   */
  static async headRootCrossSite(
    origin: string,
    cookiePair: string,
    timeoutMs: number = NATIVE_PROBE_TIMEOUT_MS,
  ): Promise<NativeHttpResult> {
    return NativeHttp.send(origin, '/', http.RequestMethod.HEAD, '', '', false, timeoutMs, 'cross-site');
  }
}
