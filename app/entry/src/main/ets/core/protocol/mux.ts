/**
 * Pure wire helpers for the official DSH Remote stream mux (0.3.0-rc.3).
 *
 * Reference: dsh-api-gateway/src/stream-protocol.ts.
 *   WS path: /api/remote.mux (same origin, Cookie + Origin headers)
 *   Client -> Host text JSON frames:
 *     {"type":"open","streamId":"...","endpoint":"session/follow","payload":{"args":{...}}}
 *     {"type":"item","streamId":"...","value":...}
 *     {"type":"end","streamId":"..."}
 *     {"type":"cancel","streamId":"..."}
 *   Host -> Client text JSON frames:
 *     {"type":"item","streamId":"...","value":...}   (value may be omitted)
 *     {"type":"error","streamId":"...","error":{"code":"...","message":"...","details":{}}}
 *     {"type":"end","streamId":"..."}
 *
 * Binary frames are illegal (server closes 1003) and malformed client frames
 * close the socket with 1008. Unknown streamIds are ignored by the server.
 */

export const REMOTE_MUX_PATH: string = '/api/remote.mux';

const ENDPOINT_SEGMENT_PATTERN: RegExp = /^[A-Za-z0-9_$.-]+$/;

export interface MuxFailureInfo {
  readonly code: string;
  readonly message: string;
  readonly details: Object;
}

/** One validated Host -> Client frame. */
export interface MuxServerFrame {
  /** `item` | `error` | `end`. */
  readonly type: string;
  readonly streamId: string;
  /** True for an `item` frame that carried an explicit `value` member. */
  readonly hasValue: boolean;
  readonly value: Object | null;
  readonly error: MuxFailureInfo | null;
}

export interface MuxParseOutcome {
  readonly ok: boolean;
  readonly frame: MuxServerFrame | null;
  /** Value-free diagnostic for logs; never includes frame payload text. */
  readonly problem: string;
}

interface MuxServerFrameDto {
  type?: string;
  streamId?: string;
  value?: Object | null;
  error?: MuxErrorDto;
}

interface MuxErrorDto {
  code?: string;
  message?: string;
  details?: Object | null;
}

function isPlainRecord(value: Object | null | undefined): boolean {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function malformed(problem: string): MuxParseOutcome {
  return { ok: false, frame: null, problem: problem };
}

/** Validate an endpoint name accepted by mux `open` (e.g. `session/follow`, `$events`). */
export function isValidMuxEndpoint(endpoint: string): boolean {
  if (typeof endpoint !== 'string' || endpoint.length === 0) {
    return false;
  }
  const segments: string[] = endpoint.split('/');
  for (let index = 0; index < segments.length; index++) {
    const segment: string = segments[index];
    if (segment === '.' || segment === '..' || !ENDPOINT_SEGMENT_PATTERN.test(segment)) {
      return false;
    }
  }
  return true;
}

function isStreamId(value: string): boolean {
  return typeof value === 'string' && value.length > 0;
}

/** Serialize a logical `open` request; caller generates a fresh UUID streamId. */
export function buildMuxOpen(streamId: string, endpoint: string, args: Object): string {
  return JSON.stringify({
    type: 'open',
    streamId: streamId,
    endpoint: endpoint,
    payload: { args: args },
  });
}

/** Serialize one Client -> Host uplink item. */
export function buildMuxItem(streamId: string, value: Object): string {
  return JSON.stringify({ type: 'item', streamId: streamId, value: value });
}

/** Serialize Client -> Host uplink half-close. */
export function buildMuxEnd(streamId: string): string {
  return JSON.stringify({ type: 'end', streamId: streamId });
}

/** Serialize cancellation of one logical stream (other streams stay open). */
export function buildMuxCancel(streamId: string): string {
  return JSON.stringify({ type: 'cancel', streamId: streamId });
}

/**
 * Parse and validate one Host -> Client text frame. Exact keys are enforced the
 * same way the official server writes them: `item` = type/streamId/value?,
 * `end` = type/streamId, `error` = type/streamId/error{code,message,details}.
 */
export function parseMuxServerFrame(text: string): MuxParseOutcome {
  if (typeof text !== 'string' || text.length === 0) {
    return malformed('empty frame');
  }
  let decoded: MuxServerFrameDto | null = null;
  try {
    decoded = JSON.parse(text) as MuxServerFrameDto;
  } catch (error) {
    return malformed('frame is not JSON');
  }
  if (decoded === null || !isPlainRecord(decoded)) {
    return malformed('frame is not a JSON object');
  }
  if (typeof decoded.type !== 'string' || !isStreamId(decoded.streamId ?? '')) {
    return malformed('frame lacks type or streamId');
  }
  if (decoded.type === 'item') {
    const hasValue: boolean = Object.prototype.hasOwnProperty.call(decoded, 'value');
    let value: Object | null = null;
    if (hasValue && decoded.value !== undefined && decoded.value !== null) {
      value = decoded.value;
    }
    return {
      ok: true,
      frame: { type: 'item', streamId: decoded.streamId, hasValue: hasValue, value: value, error: null },
      problem: '',
    };
  }
  if (decoded.type === 'end') {
    return {
      ok: true,
      frame: { type: 'end', streamId: decoded.streamId, hasValue: false, value: null, error: null },
      problem: '',
    };
  }
  if (decoded.type === 'error') {
    const error: MuxErrorDto | undefined = decoded.error;
    if (error === undefined || !isPlainRecord(error)
      || typeof error.code !== 'string' || error.code.length === 0
      || typeof error.message !== 'string') {
      return malformed('error frame lacks a valid error object');
    }
    let details: Object = {};
    if (error.details !== undefined && error.details !== null) {
      if (!isPlainRecord(error.details)) {
        return malformed('error frame details is not an object');
      }
      details = error.details;
    }
    return {
      ok: true,
      frame: {
        type: 'error',
        streamId: decoded.streamId,
        hasValue: false,
        value: null,
        error: { code: error.code, message: error.message, details: details },
      },
      problem: '',
    };
  }
  return malformed('unknown server frame type');
}

/** Whether a parsed frame is the terminal frame for its logical stream. */
export function isTerminalMuxFrame(frame: MuxServerFrame): boolean {
  return frame.type === 'end' || frame.type === 'error';
}
