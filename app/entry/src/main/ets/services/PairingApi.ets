import { http } from '@kit.NetworkKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { cryptoFramework } from '@kit.CryptoArchitectureKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { NormalizedEndpoint } from '../core/endpoint';
import {
  PAIRING_REQUEST_TIMEOUT_MS,
  PairingCredential,
  credentialFromRandomBytes,
} from '../core/pairing';

const DOMAIN: number = 0xD5A0;
const TAG: string = 'DshRemoteApi';

export type TransportFailureKind = 'none' | 'timeout' | 'network';

/**
 * Result of one official pairing HTTP call. Network failures are normalized
 * so the coordinator never has to interpret platform-specific error codes.
 */
export interface PairingHttpResult {
  readonly ok: boolean;
  readonly status: number;
  readonly body: string;
  /** Raw Set-Cookie / cookies data, inspected only for the official cookie. */
  readonly cookieRaw: string;
  readonly failureKind: TransportFailureKind;
  readonly errorMessage: string;
}

/** Generate the browser-equivalent 16-byte UUID + 32-byte secret credential. */
export function generatePairingCredential(): PairingCredential | null {
  try {
    const random = cryptoFramework.createRandom();
    const blob = random.generateRandomSync(48);
    return credentialFromRandomBytes(blob.data);
  } catch (error) {
    const err = error as BusinessError;
    hilog.error(DOMAIN, TAG, 'secure random failed: %{public}s', err.message ?? 'unknown');
    return null;
  }
}

function collectCookieRaw(response: http.HttpResponse): string {
  let combined: string = '';
  try {
    if (typeof response.cookies === 'string' && response.cookies.length > 0) {
      combined += response.cookies + '\n';
    }
  } catch (error) {
    // Some platform builds may omit cookies; the header fallback below covers it.
  }
  try {
    if (typeof response.header === 'string') {
      combined += response.header + '\n';
    } else if (response.header !== undefined && response.header !== null) {
      combined += JSON.stringify(response.header) + '\n';
    }
  } catch (error) {
    // Header serialization is best-effort only.
  }
  return combined;
}

function requestFailureKind(error: BusinessError): TransportFailureKind {
  const message: string = (error.message ?? '').toLowerCase();
  if (message.includes('timeout') || message.includes('timed out') || message.includes('超时')) {
    return 'timeout';
  }
  // HarmonyOS netstack timeout / connect error codes observed across releases.
  if (error.code === 2300028 || error.code === 2300007 || error.code === 2300006) {
    return 'timeout';
  }
  return 'network';
}

/**
 * The single network transport for official pairing. Each call uses a fresh
 * http.Request and destroys it afterwards, as required by NetworkKit.
 */
export class PairingApi {
  static async postCredential(
    endpoint: NormalizedEndpoint,
    path: string,
    credential: PairingCredential,
    timeoutMs: number = PAIRING_REQUEST_TIMEOUT_MS,
  ): Promise<PairingHttpResult> {
    const request = http.createHttp();
    const url: string = endpoint.origin + path;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'Cache-Control': 'no-cache',
      // These mirror a same-origin browser POST. DSH's trust fence accepts an
      // absent Origin too, but supplying the exact listener origin is both
      // browser-faithful and compatible with stricter deployments.
      'Origin': endpoint.origin,
      'Referer': endpoint.origin + '/',
      'Sec-Fetch-Site': 'same-origin',
    };
    const options: http.HttpRequestOptions = {
      method: http.RequestMethod.POST,
      header: headers,
      body: JSON.stringify(credential),
      expectDataType: http.HttpDataType.STRING,
      usingCache: false,
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
      usingProxy: false,
      priority: 100,
    };
    try {
      const response = await request.request(url, options);
      let body: string = '';
      if (typeof response.result === 'string') {
        body = response.result;
      }
      return {
        ok: true,
        status: Number(response.responseCode),
        body: body,
        cookieRaw: collectCookieRaw(response),
        failureKind: 'none',
        errorMessage: '',
      };
    } catch (error) {
      const err = error as BusinessError;
      hilog.warn(DOMAIN, TAG, 'pairing request failed: code=%{public}d message=%{public}s',
        err.code ?? 0, err.message ?? 'unknown');
      return {
        ok: false,
        status: 0,
        body: '',
        cookieRaw: '',
        failureKind: requestFailureKind(err),
        errorMessage: err.message ?? 'network error',
      };
    } finally {
      request.destroy();
    }
  }
}

export function describeRequestHttpFailure(status: number): string {
  if (status === 429) {
    return 'DSH 暂时无法受理新的配对申请，请稍后再试。';
  }
  if (status === 403) {
    return 'DSH 拒绝了这次连接。请确认填写的是电脑的局域网 IP，并在同一局域网内访问。';
  }
  if (status === 404 || status === 405) {
    return '这个地址没有提供官方配对接口。请确认它是支持远程连接的 DSH Web 地址，并检查端口。';
  }
  if (status === 400) {
    return 'DSH 无法识别这次配对请求。请确认 DSH 版本支持官方远程连接，必要时更新电脑端 DSH。';
  }
  if (status >= 500) {
    return 'DSH 远程连接服务暂时不可用。请确认电脑端 DSH 仍在运行，然后重试。';
  }
  return `DSH 返回了意外的响应（HTTP ${status}），请稍后重试。`;
}

export function describeStatusHttpFailure(status: number): string {
  if (status === 403) {
    return 'DSH 拒绝了状态查询。请确认仍通过同一个局域网地址访问。';
  }
  if (status === 404 || status === 405) {
    return '配对接口已不可用。请确认 DSH Web 仍在运行并支持远程连接。';
  }
  if (status === 400) {
    return 'DSH 无法识别当前配对请求，请返回后重新申请。';
  }
  if (status >= 500) {
    return 'DSH 暂时无法返回配对状态，请稍后重试。';
  }
  return `配对状态查询失败（HTTP ${status}），请返回后重新申请。`;
}
