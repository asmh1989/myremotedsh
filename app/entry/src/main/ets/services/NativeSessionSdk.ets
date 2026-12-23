import { util } from '@kit.ArkTS';
import { credentialStore, StoredCredential } from './CredentialStore';
import {
  NativeHttp,
  NativeHttpCancelToken,
  NativeHttpResult,
  NATIVE_PROBE_TIMEOUT_MS,
  NATIVE_RPC_TIMEOUT_MS,
  NATIVE_UPLOAD_TIMEOUT_MS,
} from './NativeHttp';
import {
  RpcErrorInfo,
  RpcParseOutcome,
  buildRpcRequest,
  classifyHttpOutcome,
  isValidRpcMethod,
  parseRpcResponse,
  rpcCorrelationMatches,
  rpcPathFor,
} from '../core/protocol/rpc';
import {
  ConnectionPhase,
  phaseForHttpOutcome,
} from '../core/connection/session-context';
import {
  SessionListValue,
  SessionSummary,
  parseSessionListValue,
} from '../core/protocol/session';
import {
  SessionEventsQuery,
} from '../core/protocol/history';
import { buildBinaryUploadPath, fileUploadTimeoutMs } from '../core/composer/composer-attachments';

export type ProbeFaultMode = 'none' | 'cross-site';

/** Normalized result of one unary RPC call; never carries credentials. */
export interface RpcCallOutcome {
  /** True only for a valid 200 envelope with result.ok === true. */
  readonly ok: boolean;
  readonly value: Object | null;
  readonly businessError: RpcErrorInfo | null;
  readonly phase: ConnectionPhase;
  readonly status: number;
  readonly message: string;
}

/**
 * Raw outcome of one image/file binary upload attempt. `received` is true when
 * an HTTP response was received (any status); the page parses `status`+`body`
 * with the pure parser (which applies the Host imageLimits messages). A
 * transport failure has received=false and only a safe local message.
 */
export interface BinaryUploadCallResult {
  readonly received: boolean;
  readonly status: number;
  readonly body: string;
  readonly phase: ConnectionPhase;
  readonly message: string;
}

/** Credential-free report rendered by the P0-03 data-link self-check screen. */
export interface NativeProbeReport {
  phase: ConnectionPhase;
  message: string;
  credentialFound: boolean;
  credentialPersisted: boolean;
  headStatus: number;
  rpcStatus: number;
  rpcOk: boolean;
  sessionCount: number;
  sessionIds: string[];
  /** Parsed rows from the probe's own session/list call; reused by the first page load. */
  sessionItems: SessionSummary[];
  errorCode: string;
  elapsedMs: number;
  faultMode: string;
}

interface SessionListRequestArgs {
  readonly cursor?: string;
}

interface SessionListArgs {
  readonly _request: SessionListRequestArgs;
}

interface SessionEventsAddressArgs {
  kind: string;
  sessionId: string;
}

interface SessionEventsRequestArgs {
  address: SessionEventsAddressArgs;
  throughSeq?: number;
  beforeSeq?: number;
  maxMessages?: number;
}

interface SessionEventsArgs {
  request: SessionEventsRequestArgs;
}

function failureOutcome(
  phase: ConnectionPhase,
  status: number,
  message: string,
): RpcCallOutcome {
  return {
    ok: false,
    value: null,
    businessError: null,
    phase: phase,
    status: status,
    message: message,
  };
}

/** Transport-level classification shared by HEAD and RPC results. */
export function phaseForTransportFailure(result: NativeHttpResult): ConnectionPhase {
  if (!result.ok) {
    return 'network-error';
  }
  const mapped: ConnectionPhase | null = phaseForHttpOutcome(classifyHttpOutcome(result.status));
  return mapped === null ? 'protocol-error' : mapped;
}

function describeTransportFailure(result: NativeHttpResult): string {
  if (!result.ok) {
    return result.failureKind === 'timeout'
      ? '连接 DSH 超时，请确认电脑端仍在运行。'
      : '无法连接到 DSH，请检查网络与电脑端状态。';
  }
  if (result.status === 401) {
    return '登录状态已失效，需要重新配对。';
  }
  if (result.status === 403) {
    return 'DSH 拒绝了这次访问（信任或来源校验失败）。';
  }
  if (result.status === 404 || result.status === 405) {
    return 'DSH 没有提供该接口，请核对版本与地址。';
  }
  if (result.status === 415) {
    return 'DSH 认为请求格式不受支持。';
  }
  if (result.status === 429) {
    return 'DSH 正忙，请稍后再试。';
  }
  if (result.status >= 500) {
    return 'DSH 暂时不可用，请确认电脑端仍在运行。';
  }
  if (result.status >= 300 && result.status < 400) {
    return 'DSH 返回了重定向；为保护凭据，客户端不跟随重定向。';
  }
  return `DSH 返回了意外的状态（HTTP ${result.status}）。`;
}

/**
 * Read-only SDK for DSH 0.3.0-rc.3. One instance belongs to one origin and is
 * recreated whenever the connection generation changes.
 *
 * Credentials come only from `credentialStore` for this exact origin; they are
 * never accepted from page state. Unary calls use the official `/api` channel
 * envelope. Only safe reads are offered in P0-03/P0-04.
 */
export class NativeSessionSdk {
  private readonly origin: string;
  private credential: StoredCredential | null = null;
  private credentialLoaded: boolean = false;

  constructor(origin: string) {
    this.origin = origin;
  }

  getOrigin(): string {
    return this.origin;
  }

  /** Load this origin's credential once; missing/invalid yields null. */
  async ensureCredential(): Promise<StoredCredential | null> {
    if (!this.credentialLoaded) {
      this.credential = await credentialStore.load(this.origin);
      this.credentialLoaded = true;
    }
    return this.credential;
  }

  async clearCredential(): Promise<void> {
    this.credential = null;
    this.credentialLoaded = true;
    await credentialStore.clear(this.origin);
  }

  /** HEAD / with this origin's cookie: 200 = authenticated, 401 = expired. */
  async headRoot(fault: ProbeFaultMode = 'none'): Promise<NativeHttpResult> {
    if (fault === 'cross-site') {
      return NativeHttp.headRootCrossSite(this.origin, '', NATIVE_PROBE_TIMEOUT_MS);
    }
    const credential: StoredCredential | null = await this.ensureCredential();
    if (credential === null) {
      return {
        ok: false, status: 0, body: '', contentType: '', failureKind: 'other',
        errorMessage: 'missing credential',
      };
    }
    return NativeHttp.headRoot(this.origin, credential.cookie.pair, NATIVE_PROBE_TIMEOUT_MS);
  }

  /**
   * GET a paired-origin Host read route (for example `/api/changes.summary`).
   * The caller supplies a path built only by the pure protocol helpers; this
   * method rejects anything outside `/api/` and never follows redirects.
   * Credentials come only from the origin-bound store.
   */
  async getAuthenticated(path: string, timeoutMs: number = NATIVE_RPC_TIMEOUT_MS): Promise<NativeHttpResult> {
    if (!path.startsWith('/api/') || path.includes('\r') || path.includes('\n')) {
      return {
        ok: false, status: 0, body: '', contentType: '', failureKind: 'other',
        errorMessage: 'invalid authenticated GET path',
      };
    }
    const credential: StoredCredential | null = await this.ensureCredential();
    if (credential === null) {
      return {
        ok: false, status: 0, body: '', contentType: '', failureKind: 'other',
        errorMessage: 'missing credential',
      };
    }
    return NativeHttp.getAuthenticated(this.origin, path, credential.cookie.pair, timeoutMs);
  }

  /**
   * One unary RPC through POST /api/<method>. Correlation is verified; HTTP
   * 200 is only a transport success and the envelope's result.ok decides.
   */
  async call(method: string, args: Object, timeoutMs: number = NATIVE_RPC_TIMEOUT_MS): Promise<RpcCallOutcome> {
    if (!isValidRpcMethod(method)) {
      return failureOutcome('protocol-error', 0, '非法的 RPC 方法名。');
    }
    const credential: StoredCredential | null = await this.ensureCredential();
    if (credential === null) {
      return failureOutcome('unauthorized', 0, '本机没有该地址的配对凭据，请重新配对。');
    }
    const rpcId: string = util.generateRandomUUID(false);
    const body: string = buildRpcRequest(rpcId, method, args);
    const result: NativeHttpResult =
      await NativeHttp.postRpc(this.origin, rpcPathFor(method), credential.cookie.pair, body, timeoutMs);
    if (!result.ok) {
      return failureOutcome(phaseForTransportFailure(result), 0, describeTransportFailure(result));
    }
    const statusPhase: ConnectionPhase | null =
      phaseForHttpOutcome(classifyHttpOutcome(result.status));
    if (statusPhase !== null) {
      return failureOutcome(statusPhase, result.status, describeTransportFailure(result));
    }
    const parsed: RpcParseOutcome = parseRpcResponse(result.body);
    if (!parsed.ok || parsed.response === null) {
      return failureOutcome('protocol-error', result.status, `RPC 响应无法解析：${parsed.problem}`);
    }
    if (!rpcCorrelationMatches(parsed, rpcId)) {
      return failureOutcome('protocol-error', result.status, 'RPC 响应与请求不匹配（rpcId）。');
    }
    const rpcResult = parsed.response.result;
    if (rpcResult.ok === false) {
      return {
        ok: false,
        value: null,
        businessError: rpcResult.error,
        phase: 'protocol-error',
        status: result.status,
        message: `DSH 业务错误：${rpcResult.error.code}`,
      };
    }
    return {
      ok: true,
      value: rpcResult.value,
      businessError: null,
      phase: 'ready',
      status: result.status,
      message: '',
    };
  }

  /**
   * Upload one locally validated image as raw octets through the RC3
   * `/api/session/uploadFileBinary` route. The route returns a JSON envelope
   * (even on business/HTTP-level failure), so the page owns parsing it with
   * parseBinaryUploadResponse and the current session's Host imageLimits.
   * Only the one HttpRequest is cancelled; never log the path, name, bytes or
   * cookie. The credential comes only from the origin-bound store.
   */
  async uploadImageBinary(
    sessionId: string,
    mediaType: string,
    name: string,
    bytes: Uint8Array,
    cancelToken: NativeHttpCancelToken | null = null,
  ): Promise<BinaryUploadCallResult> {
    const path: string | null = buildBinaryUploadPath({
      sessionId: sessionId, name: name, mediaType: mediaType,
    });
    if (path === null) {
      return {
        received: false, status: 0, body: '', phase: 'protocol-error',
        message: '图片上传参数无效，请移除后重新选择图片。',
      };
    }
    const credential: StoredCredential | null = await this.ensureCredential();
    if (credential === null) {
      return {
        received: false, status: 0, body: '', phase: 'unauthorized',
        message: '本机没有该地址的配对凭据，请重新配对。',
      };
    }
    const result: NativeHttpResult = await NativeHttp.postBinaryUpload(
      this.origin, path, credential.cookie.pair, bytes.buffer as ArrayBuffer,
      NATIVE_UPLOAD_TIMEOUT_MS, cancelToken,
    );
    if (!result.ok) {
      return {
        received: false, status: 0, body: '',
        phase: phaseForTransportFailure(result),
        message: describeTransportFailure(result),
      };
    }
    const statusPhase: ConnectionPhase | null = phaseForHttpOutcome(classifyHttpOutcome(result.status));
    return {
      received: true,
      status: result.status,
      body: result.body,
      phase: statusPhase === null ? 'ready' : statusPhase,
      message: statusPhase === null ? '' : describeTransportFailure(result),
    };
  }

  /**
   * Upload one picked ordinary file as verbatim raw octets through the same
   * `/api/session/uploadFileBinary` route, with no mediaType query. Omitting
   * mediaType makes the Host store the bytes as an ordinary file instead of
   * normalizing them as an image. The page parses the response with
   * parseBinaryUploadResponse(..., 'file'). Never log the path, name, bytes
   * or cookie.
   */
  async uploadFileBinary(
    sessionId: string,
    name: string,
    bytes: Uint8Array,
    cancelToken: NativeHttpCancelToken | null = null,
  ): Promise<BinaryUploadCallResult> {
    const path: string | null = buildBinaryUploadPath({
      sessionId: sessionId, name: name,
    });
    if (path === null) {
      return {
        received: false, status: 0, body: '', phase: 'protocol-error',
        message: '文件上传参数无效，请移除后重新选择文件。',
      };
    }
    const credential: StoredCredential | null = await this.ensureCredential();
    if (credential === null) {
      return {
        received: false, status: 0, body: '', phase: 'unauthorized',
        message: '本机没有该地址的配对凭据，请重新配对。',
      };
    }
    const result: NativeHttpResult = await NativeHttp.postBinaryUpload(
      this.origin, path, credential.cookie.pair, bytes.buffer as ArrayBuffer,
      fileUploadTimeoutMs(bytes.byteLength), cancelToken,
    );
    if (!result.ok) {
      return {
        received: false, status: 0, body: '',
        phase: phaseForTransportFailure(result),
        message: describeTransportFailure(result),
      };
    }
    const statusPhase: ConnectionPhase | null = phaseForHttpOutcome(classifyHttpOutcome(result.status));
    return {
      received: true,
      status: result.status,
      body: result.body,
      phase: statusPhase === null ? 'ready' : statusPhase,
      message: statusPhase === null ? '' : describeTransportFailure(result),
    };
  }

  /** First P0 read method: `session/list` (exact args key `_request`). */
  async listSessions(): Promise<RpcCallOutcome> {
    // The generated descriptor names the wire parameter `_request`; the
    // gateway rejects missing/extra argument keys with gateway/arguments-invalid.
    const request: SessionListRequestArgs = {};
    const args: SessionListArgs = { _request: request };
    return this.call('session/list', args);
  }

  /**
   * One read-only `session/events` page (exact args key `request`).
   * throughSeq / beforeSeq / maxMessages are sent only when provided.
   */
  async eventsPage(query: SessionEventsQuery): Promise<RpcCallOutcome> {
    const address: SessionEventsAddressArgs = { kind: 'session', sessionId: query.sessionId };
    const request: SessionEventsRequestArgs = { address: address };
    if (query.throughSeq !== null) {
      request.throughSeq = query.throughSeq;
    }
    if (query.beforeSeq !== null) {
      request.beforeSeq = query.beforeSeq;
    }
    if (query.maxMessages > 0) {
      request.maxMessages = query.maxMessages;
    }
    const args: SessionEventsArgs = { request: request };
    return this.call('session/events', args);
  }

  /**
   * P0-03 connection self-check: credential → HEAD / → session/list.
   * Returns a credential-free report; callers apply generation/disposal guards.
   */
  async probe(fault: ProbeFaultMode = 'none'): Promise<NativeProbeReport> {
    const startedAt: number = Date.now();
    const report: NativeProbeReport = {
      phase: 'probing',
      message: '',
      credentialFound: false,
      credentialPersisted: false,
      headStatus: 0,
      rpcStatus: 0,
      rpcOk: false,
      sessionCount: 0,
      sessionIds: [] as string[],
      sessionItems: [] as SessionSummary[],
      errorCode: '',
      faultMode: fault,
      elapsedMs: 0,
    };
    if (fault === 'cross-site') {
      const existing: StoredCredential | null = await this.ensureCredential();
      report.credentialFound = existing !== null;
      report.credentialPersisted = existing === null ? false : existing.persisted;
      const headFault: NativeHttpResult = await this.headRoot('cross-site');
      report.phase = phaseForTransportFailure(headFault);
      report.message = describeTransportFailure(headFault);
      report.headStatus = headFault.ok ? headFault.status : 0;
      report.elapsedMs = Date.now() - startedAt;
      return report;
    }
    const credential: StoredCredential | null = await this.ensureCredential();
    if (credential === null) {
      report.phase = 'unauthorized';
      report.message = '本机没有该地址的配对凭据，请重新配对。';
      report.elapsedMs = Date.now() - startedAt;
      return report;
    }
    report.credentialFound = true;
    report.credentialPersisted = credential.persisted;
    const head: NativeHttpResult = await this.headRoot();
    const headStatus: number = head.ok ? head.status : 0;
    if (!head.ok || head.status !== 200) {
      report.phase = phaseForTransportFailure(head);
      report.message = describeTransportFailure(head);
      report.headStatus = headStatus;
      report.elapsedMs = Date.now() - startedAt;
      return report;
    }
    report.headStatus = headStatus;
    const list: RpcCallOutcome = await this.listSessions();
    if (!list.ok) {
      report.phase = list.phase;
      report.message = list.message;
      report.rpcStatus = list.status;
      report.errorCode = list.businessError === null ? '' : list.businessError.code;
      report.elapsedMs = Date.now() - startedAt;
      return report;
    }
    const sessions: SessionListValue | null = parseSessionListValue(list.value);
    if (sessions === null) {
      report.phase = 'protocol-error';
      report.message = 'session/list 返回了不符合协议的数据。';
      report.rpcStatus = list.status;
      report.elapsedMs = Date.now() - startedAt;
      return report;
    }
    const ids: string[] = [];
    for (let index = 0; index < sessions.items.length && index < 5; index++) {
      const item: SessionSummary = sessions.items[index];
      ids.push(item.sessionId);
    }
    report.phase = 'ready';
    report.message = 'HEAD / 与 session/list 均已通过。';
    report.rpcStatus = list.status;
    report.rpcOk = true;
    report.sessionCount = sessions.items.length;
    report.sessionIds = ids;
    report.sessionItems = sessions.items;
    report.elapsedMs = Date.now() - startedAt;
    return report;
  }
}
