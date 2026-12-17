/**
 * Pure endpoint normalization for DSH Remote's LAN-first connection flow.
 *
 * Kept free of HarmonyOS imports so the same logic can be unit-tested with
 * Node.js and shared by the ArkTS UI layer.
 */

export type EndpointErrorCode =
  | 'empty'
  | 'unsupported-scheme'
  | 'invalid-format'
  | 'invalid-port'
  | 'invalid-host'
  | 'loopback'
  | 'wildcard'
  | 'invalid-path';

export interface NormalizedEndpoint {
  /** Canonical HTTP origin, for example `http://192.168.1.8:3080`. */
  readonly origin: string;
  /** Lowercase IPv4 literal or hostname. */
  readonly host: string;
  readonly port: number;
  /** Value appropriate for the HTTP Host header and origin comparison. */
  readonly authority: string;
  /** The trimmed text the user entered. */
  readonly input: string;
}

export interface EndpointParseSuccess {
  readonly ok: true;
  readonly endpoint: NormalizedEndpoint;
}

export interface EndpointParseFailure {
  readonly ok: false;
  readonly code: EndpointErrorCode;
  readonly message: string;
}

export type EndpointParseResult = EndpointParseSuccess | EndpointParseFailure;

const IPV4_PATTERN: RegExp = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const NUMERIC_HOST_PATTERN: RegExp = /^[0-9.]+$/;
const HOST_LABEL_PATTERN: RegExp = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const PORT_PATTERN: RegExp = /^[0-9]{1,5}$/;

function failure(code: EndpointErrorCode, message: string): EndpointParseFailure {
  return { ok: false, code, message };
}

function parseIpv4(host: string): EndpointParseFailure | string {
  const match: RegExpExecArray | null = IPV4_PATTERN.exec(host);
  if (match === null) {
    return failure('invalid-host', '请填写有效的 IPv4 地址或主机名');
  }
  for (let index = 1; index <= 4; index++) {
    const part: string = match[index];
    if (part.length > 1 && part.startsWith('0')) {
      return failure('invalid-host', 'IPv4 地址不能包含前导零');
    }
    const octet: number = Number(part);
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) {
      return failure('invalid-host', 'IPv4 地址的每一段需在 0–255 之间');
    }
  }
  if (host === '0.0.0.0') {
    return failure('wildcard', '0.0.0.0 是监听地址，请填写电脑在局域网中的 IP');
  }
  if (match[1] === '127') {
    return failure('loopback', '不能使用本机回环地址；请填写电脑在局域网中的 IP');
  }
  return host;
}

function parseHostname(host: string): EndpointParseFailure | string {
  if (host.length === 0 || host.length > 253) {
    return failure('invalid-host', '请填写有效的 IPv4 地址或主机名');
  }
  const labels: string[] = host.split('.');
  for (const label of labels) {
    if (!HOST_LABEL_PATTERN.test(label)) {
      return failure('invalid-host', '请填写有效的 IPv4 地址或主机名');
    }
  }
  if (host === 'localhost' || host.endsWith('.localhost')) {
    return failure('loopback', '不能使用本机回环地址；请填写电脑在局域网中的 IP');
  }
  return host;
}

/**
 * Normalize user input such as `192.168.1.8:3080` or
 * `http://my-pc.local:3080/` into a canonical LAN endpoint.
 */
export function normalizeEndpoint(raw: string): EndpointParseResult {
  let value: string = raw.trim();
  if (value.length === 0) {
    return failure('empty', '请输入 DSH 的局域网地址');
  }

  const schemeIndex: number = value.indexOf('://');
  if (schemeIndex >= 0) {
    const scheme: string = value.slice(0, schemeIndex).toLowerCase();
    if (scheme !== 'http') {
      return failure('unsupported-scheme', '第一版仅支持局域网 HTTP，请直接输入 IP:端口');
    }
    value = value.slice(schemeIndex + 3);
  }

  // A single trailing slash is harmless (users often paste a copied origin).
  if (value.endsWith('/')) {
    value = value.slice(0, value.length - 1);
  }
  if (value.includes('/') || value.includes('?') || value.includes('#')) {
    return failure('invalid-path', '只需填写 IP:端口，不要附带路径或参数');
  }
  if (value.length === 0) {
    return failure('invalid-format', '地址格式应为 IP:端口，例如 192.168.1.8:3080');
  }
  if (/[\s@]/.test(value)) {
    return failure('invalid-format', '地址格式应为 IP:端口，例如 192.168.1.8:3080');
  }

  const colon: number = value.lastIndexOf(':');
  if (colon <= 0 || colon !== value.indexOf(':')) {
    // Covers both a missing port and unbracketed IPv6. IPv6 is outside v1.
    return failure('invalid-format', '地址格式应为 IP:端口，例如 192.168.1.8:3080');
  }
  if (colon === value.length - 1) {
    return failure('invalid-port', '请补全端口，例如 192.168.1.8:3080');
  }

  const rawHost: string = value.slice(0, colon).toLowerCase();
  const rawPort: string = value.slice(colon + 1);
  if (!PORT_PATTERN.test(rawPort)) {
    return failure('invalid-port', '端口需为 1–65535 的数字');
  }
  if (rawPort.length > 1 && rawPort.startsWith('0')) {
    return failure('invalid-port', '端口不能包含前导零');
  }
  const port: number = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return failure('invalid-port', '端口需为 1–65535 的数字');
  }

  let hostResult: EndpointParseFailure | string;
  if (NUMERIC_HOST_PATTERN.test(rawHost)) {
    hostResult = parseIpv4(rawHost);
  } else {
    hostResult = parseHostname(rawHost);
  }
  if (typeof hostResult !== 'string') {
    return hostResult;
  }

  // WHATWG URL canonicalization removes :80 for HTTP. Match it so the
  // authority returned by DSH (`new URL(...).origin`) compares equal.
  const authority: string = port === 80 ? hostResult : `${hostResult}:${port}`;
  const origin: string = `http://${authority}`;
  return {
    ok: true,
    endpoint: {
      origin,
      host: hostResult,
      port,
      authority,
      input: raw.trim(),
    },
  };
}

/** Whether the endpoint is safe to hand to the HTTP client. */
export function isUsableEndpoint(endpoint: NormalizedEndpoint | null): boolean {
  return endpoint !== null && endpoint.origin.startsWith('http://') && endpoint.port > 0;
}
