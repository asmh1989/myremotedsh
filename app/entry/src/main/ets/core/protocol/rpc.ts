/**
 * Pure wire helpers for the official DSH Typert Gateway unary RPC.
 *
 * Wire reference (DSH 0.3.0-rc.3, dsh-client-connection/src/rpc.ts and
 * dsh-client-connection/src/client/rpc.ts):
 *   POST <origin>/api/<namespace>/<method>
 *   body: {"type":"client-request","rpcId":"<uuid>","method":"<namespace>/<method>",
 *          "payload":{"args":{...}}}
 *   response: {"type":"server-response","rpcId":"<uuid>",
 *              "result":{"ok":true,"value":...}}
 *          or {"type":"server-response","rpcId":"<uuid>",
 *              "result":{"ok":false,"error":{"code":"...","message":"...","details":{}}}}
 *
 * Nothing here touches the network. The ArkTS transport owns HTTP, headers and
 * credentials; this module builds the request, validates the response envelope
 * and classifies HTTP failures so the logic can be unit-tested with Node.
 */

export const API_CHANNEL: string = '/api';
export const RPC_CLIENT_TYPE: string = 'client-request';
export const RPC_SERVER_TYPE: string = 'server-response';

/** Endpoint segments allowed by the official Client: [A-Za-z0-9_$.-]. */
const ENDPOINT_SEGMENT_PATTERN: RegExp = /^[A-Za-z0-9_$.-]+$/;

export interface RpcPayload {
  /** Named wire arguments, e.g. `{ request: { ... } }` or `{}`. */
  readonly args: Object;
}

export interface RpcClientRequest {
  readonly type: string;
  readonly rpcId: string;
  readonly method: string;
  readonly payload: RpcPayload;
}

/** Business failure carried inside an HTTP 200 server-response. */
export interface RpcErrorInfo {
  readonly code: string;
  readonly message: string;
  readonly details: Object;
}

export interface RpcSuccess {
  readonly ok: true;
  readonly value: Object | null;
}

export interface RpcFailure {
  readonly ok: false;
  readonly error: RpcErrorInfo;
}

export type RpcResult = RpcSuccess | RpcFailure;

export interface ParsedRpcResponse {
  readonly rpcId: string;
  readonly result: RpcResult;
}

export interface RpcParseOutcome {
  readonly ok: boolean;
  readonly response: ParsedRpcResponse | null;
  /** Short, value-free diagnostic when the envelope is malformed. */
  readonly problem: string;
}

/** One transport-level outcome class derived from an HTTP status code. */
export type HttpOutcomeClass =
  | 'none'
  | 'redirect'
  | 'unauthorized'
  | 'forbidden'
  | 'not-found'
  | 'method-not-allowed'
  | 'unsupported-media'
  | 'rate-limited'
  | 'server'
  | 'unexpected';

/**
 * Validate a canonical `<namespace>/<method>` endpoint. Mirrors the official
 * Client target check so a malformed method can never reach the transport.
 */
export function isValidRpcMethod(method: string): boolean {
  if (typeof method !== 'string' || method.length === 0) {
    return false;
  }
  const segments: string[] = method.split('/');
  for (let index = 0; index < segments.length; index++) {
    const segment: string = segments[index];
    if (segment === '.' || segment === '..' || !ENDPOINT_SEGMENT_PATTERN.test(segment)) {
      return false;
    }
  }
  return true;
}

/** Absolute request path for a validated endpoint, e.g. `/api/session/list`. */
export function rpcPathFor(method: string): string {
  return `${API_CHANNEL}/${method}`;
}

/** Serialize one `client-request` envelope. Caller owns `rpcId` generation. */
export function buildRpcRequest(rpcId: string, method: string, args: Object): string {
  const request: RpcClientRequest = {
    type: RPC_CLIENT_TYPE,
    rpcId: rpcId,
    method: method,
    payload: { args: args },
  };
  return JSON.stringify(request);
}

function isPlainRecord(value: Object | null | undefined): boolean {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

interface RpcResponseDto {
  type?: string;
  rpcId?: string;
  result?: RpcResultDto;
}

interface RpcResultDto {
  ok?: boolean;
  value?: Object | null;
  error?: RpcErrorDto;
}

interface RpcErrorDto {
  code?: string;
  message?: string;
  details?: Object | null;
}

function malformed(problem: string): RpcParseOutcome {
  return { ok: false, response: null, problem: problem };
}

/**
 * Parse and validate one `server-response` envelope.
 *
 * A business failure (`result.ok === false`) is still a valid response: only a
 * structurally invalid envelope or an unrecognised `result` shape is malformed.
 * Correlation with the request's rpcId is checked by the caller.
 */
export function parseRpcResponse(text: string): RpcParseOutcome {
  if (typeof text !== 'string' || text.length === 0) {
    return malformed('empty response body');
  }
  let decoded: RpcResponseDto | null = null;
  try {
    decoded = JSON.parse(text) as RpcResponseDto;
  } catch (error) {
    return malformed('response is not JSON');
  }
  if (decoded === null || !isPlainRecord(decoded)) {
    return malformed('response is not a JSON object');
  }
  if (decoded.type !== RPC_SERVER_TYPE) {
    return malformed('response type is not server-response');
  }
  if (typeof decoded.rpcId !== 'string' || decoded.rpcId.length === 0) {
    return malformed('response rpcId is missing');
  }
  const result: RpcResultDto | undefined = decoded.result;
  if (result === undefined || !isPlainRecord(result)) {
    return malformed('response result is missing');
  }
  if (result.ok === true) {
    let value: Object | null = null;
    if (result.value !== undefined && result.value !== null) {
      value = result.value;
    }
    const success: RpcSuccess = { ok: true, value: value };
    return {
      ok: true,
      response: { rpcId: decoded.rpcId, result: success },
      problem: '',
    };
  }
  if (result.ok === false) {
    const error: RpcErrorDto | undefined = result.error;
    if (error === undefined || !isPlainRecord(error)) {
      return malformed('failure result has no error object');
    }
    if (typeof error.code !== 'string' || error.code.length === 0
      || typeof error.message !== 'string') {
      return malformed('failure error lacks code or message');
    }
    let details: Object = {};
    if (error.details !== undefined && error.details !== null) {
      if (!isPlainRecord(error.details)) {
        return malformed('failure error details is not an object');
      }
      details = error.details;
    }
    const failure: RpcFailure = {
      ok: false,
      error: { code: error.code, message: error.message, details: details },
    };
    return {
      ok: true,
      response: { rpcId: decoded.rpcId, result: failure },
      problem: '',
    };
  }
  return malformed('response result.ok is not boolean');
}

/** True only when the parsed envelope answers the exact request we sent. */
export function rpcCorrelationMatches(outcome: RpcParseOutcome, expectedRpcId: string): boolean {
  return outcome.ok && outcome.response !== null && outcome.response.rpcId === expectedRpcId;
}

/**
 * Map an HTTP status to a transport outcome class. A 2xx status is `none`; the
 * caller must still validate the JSON envelope (HTTP 200 can carry ok=false).
 * Any 3xx is isolated as `redirect`: the native client sends credentials only
 * to the exact paired origin and never follows a cross-origin redirect.
 */
export function classifyHttpOutcome(status: number): HttpOutcomeClass {
  if (status >= 200 && status < 300) {
    return 'none';
  }
  if (status >= 300 && status < 400) {
    return 'redirect';
  }
  if (status === 401) {
    return 'unauthorized';
  }
  if (status === 403) {
    return 'forbidden';
  }
  if (status === 404) {
    return 'not-found';
  }
  if (status === 405) {
    return 'method-not-allowed';
  }
  if (status === 415) {
    return 'unsupported-media';
  }
  if (status === 429) {
    return 'rate-limited';
  }
  if (status >= 500 && status < 600) {
    return 'server';
  }
  return 'unexpected';
}

/**
 * Whether an operation may be retried automatically after this outcome.
 * Only safe reads may be retried, and only for network/5xx/429 outcomes; the
 * caller supplies `isSafeRead`. 401/403/3xx protocol outcomes are never retried.
 */
export function isRetryableReadOutcome(outcome: HttpOutcomeClass, isSafeRead: boolean): boolean {
  if (!isSafeRead) {
    return false;
  }
  return outcome === 'server' || outcome === 'rate-limited';
}
