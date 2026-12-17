#!/usr/bin/env node
/**
 * P0-03 platform spike evidence extractor (read-only against the local SDK).
 *
 * Usage:
 *   node extract-sdk-facts.cjs ["D:\\HarmonyOS\\command-line-tools\\sdk\\default\\openharmony\\ets"]
 *
 * Writes sdk-facts.json and sdk-excerpts.md next to this script. The script
 * asserts that each declared fact's line range still contains an expected
 * substring, so a later SDK update cannot silently invalidate the citations.
 * It never reads anything from the repository or any credential.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const here = __dirname;
const sdkEts = process.argv[2] || 'D:\\HarmonyOS\\command-line-tools\\sdk\\default\\openharmony\\ets';

const FILES = {
  http: 'api/@ohos.net.http.d.ts',
  ws: 'api/@ohos.net.webSocket.d.ts',
  asset: 'api/@ohos.security.asset.d.ts',
  web: 'api/@ohos.web.webview.d.ts',
  kitNet: 'kits/@kit.NetworkKit.d.ts',
  kitAsset: 'kits/@kit.AssetStoreKit.d.ts',
  kitWeb: 'kits/@kit.ArkWeb.d.ts',
  kitData: 'kits/@kit.ArkData.d.ts',
  kitHuks: 'kits/@kit.UniversalKeystoreKit.d.ts',
};

function read(file) {
  return fs.readFileSync(path.join(sdkEts, file), 'utf8').split(/\r?\n/);
}

const lines = {};
for (const [key, rel] of Object.entries(FILES)) lines[key] = read(rel);

let pkg = {};
try {
  pkg = JSON.parse(fs.readFileSync(path.join(sdkEts, 'oh-uni-package.json'), 'utf8'));
} catch (_) {
  pkg = { apiVersion: 'unknown' };
}

/**
 * kind: 'option' | 'method' | 'type' | 'note' | 'error' | 'enum' | 'limit'
 * start/end are 1-based inclusive line numbers in the SDK .d.ts file.
 * expect is a literal substring that must be present in that range.
 */
const FACTS = [
  // ------------------------------------------------------------------ HTTP
  { id: 'http.createHttp.single-use', kind: 'note', file: 'http', lines: [51, 66], expect: 'An **HttpRequest** object corresponds to an HTTP request',
    claim: 'Each HttpRequest object corresponds to ONE HTTP request; create a new object per request and destroy it when done.' },
  { id: 'http.options.method', kind: 'option', file: 'http', lines: [76, 84], expect: 'method?: RequestMethod', claim: 'HttpRequestOptions.method (default GET).' },
  { id: 'http.options.extraData', kind: 'option', file: 'http', lines: [85, 124], expect: 'extraData?: string | Object | ArrayBuffer', claim: 'extraData legacy body/query carrier; API 26 advises body + queryParams.' },
  { id: 'http.options.expectDataType', kind: 'option', file: 'http', lines: [125, 135], expect: 'expectDataType?: HttpDataType', claim: 'expectDataType selects the HttpResponse.result JS type.' },
  { id: 'http.options.usingCache', kind: 'option', file: 'http', lines: [136, 146], expect: 'usingCache?: boolean', claim: 'usingCache default true; set false for API/auth responses.' },
  { id: 'http.options.priority', kind: 'option', file: 'http', lines: [147, 156], expect: 'priority?: number', claim: 'priority 1..1000, default 1.' },
  { id: 'http.options.header', kind: 'option', file: 'http', lines: [157, 171], expect: 'header?: Object', claim: 'header supports JSON object or Record<string,string>; custom headers; Map is NOT supported.' },
  { id: 'http.options.readTimeout', kind: 'option', file: 'http', lines: [172, 182], expect: 'readTimeout?: number', claim: 'readTimeout ms, default 60000, 0 = no timeout; guide says it is the total request time.' },
  { id: 'http.options.connectTimeout', kind: 'option', file: 'http', lines: [183, 191], expect: 'connectTimeout?: number', claim: 'connectTimeout ms, default 60000.' },
  { id: 'http.options.usingProtocol', kind: 'option', file: 'http', lines: [192, 200], expect: 'usingProtocol?: HttpProtocol', claim: 'usingProtocol optional (auto by default).' },
  { id: 'http.options.usingProxy', kind: 'option', file: 'http', lines: [201, 216], expect: 'usingProxy?: boolean | HttpProxy', claim: 'usingProxy: false disables proxies; default uses system proxy.' },
  { id: 'http.options.caPath', kind: 'option', file: 'http', lines: [217, 230], expect: 'caPath?: string', claim: 'caPath custom CA (sandbox path, PEM).' },
  { id: 'http.options.maxLimit', kind: 'option', file: 'http', lines: [320, 329], expect: 'maxLimit?: number', claim: 'maxLimit response byte cap; default 5*1024*1024, max 100*1024*1024.' },
  { id: 'http.options.addressFamily', kind: 'option', file: 'http', lines: [370, 376], expect: 'addressFamily?: AddressFamily', claim: 'addressFamily (since 15): DEFAULT / ONLY_V4 / ONLY_V6.' },
  { id: 'http.options.maxRedirects', kind: 'option', file: 'http', lines: [389, 400], expect: 'maxRedirects?: number', claim: 'maxRedirects (since 23): default 30; 0 disables redirection; exceeding -> 2300047.' },
  { id: 'http.options.customMethod', kind: 'option', file: 'http', lines: [401, 416], expect: 'customMethod?: string', claim: 'customMethod overrides method (WebDAV); not needed.' },
  { id: 'http.options.pathPreference', kind: 'option', file: 'http', lines: [417, 423], expect: 'pathPreference?: PathPreference', claim: 'pathPreference selects network path.' },
  { id: 'http.options.reuseConnections', kind: 'option', file: 'http', lines: [424, 439], expect: 'reuseConnections?: boolean', claim: 'reuseConnections (since 26): default true; same-target TCP pool reuse.' },
  { id: 'http.options.inactivityMs', kind: 'option', file: 'http', lines: [440, 454], expect: 'inactivityMs?: number', claim: 'inactivityMs (since 26): idle pooled connection TTL, default 118s.' },
  { id: 'http.options.usingSocks5Proxy', kind: 'option', file: 'http', lines: [455, 463], expect: 'usingSocks5Proxy?: Socks5Proxy', claim: 'usingSocks5Proxy (since 26); takes precedence over usingProxy.' },
  { id: 'http.options.queryParams', kind: 'option', file: 'http', lines: [476, 492], expect: 'queryParams?: string | QueryParamObject', claim: 'queryParams (since 26).' },
  { id: 'http.options.body', kind: 'option', file: 'http', lines: [493, 508], expect: 'body?: string | Object | ArrayBuffer', claim: 'body (since 26) preferred over extraData; string sent as-is.' },
  { id: 'http.request.promise', kind: 'method', file: 'http', lines: [1437, 1500], expect: 'request(url: string, options?: HttpRequestOptions): Promise<HttpResponse>', claim: 'request(url, options): Promise<HttpResponse>.' },
  { id: 'http.requestSync', kind: 'method', file: 'http', lines: [1501, 1562], expect: 'requestSync(url: string, options?: HttpRequestOptions): HttpResponse', claim: 'requestSync (since 26) exists; blocks caller; async request preferred.' },
  { id: 'http.requestInStream', kind: 'method', file: 'http', lines: [1664, 1713], expect: 'requestInStream(url: string, options?: HttpRequestOptions): Promise<number>', claim: 'requestInStream exists for streaming responses; not needed for unary RPC.' },
  { id: 'http.destroy', kind: 'method', file: 'http', lines: [1714, 1722], expect: 'destroy(): void', claim: 'destroy() stops the request task and releases system resources.' },
  { id: 'http.on.headersReceive', kind: 'method', file: 'http', lines: [1749, 1759], expect: 'on(type: "headersReceive", callback: Callback<Object>): void', claim: 'headersReceive event exists.' },
  { id: 'http.on.dataReceive', kind: 'method', file: 'http', lines: [1788, 1800], expect: 'on(type: "dataReceive", callback: Callback<ArrayBuffer>): void', claim: 'dataReceive event exists (streaming).' },
  { id: 'http.on.dataEnd', kind: 'method', file: 'http', lines: [1814, 1825], expect: 'on(type: "dataEnd", callback: Callback<void>): void', claim: 'dataEnd event exists (streaming).' },
  { id: 'http.enableAutoCookie', kind: 'method', file: 'http', lines: [1898, 1917], expect: 'enableAutoCookie(enable: boolean): void', claim: 'enableAutoCookie (since 26): default false; cookie sharing only among requests of the SAME HttpRequest instance.' },
  { id: 'http.enum.RequestMethod', kind: 'enum', file: 'http', lines: [1919, 2012], expect: 'HEAD = "HEAD"', claim: 'RequestMethod enum includes HEAD, POST, GET, PUT, DELETE, OPTIONS, TRACE, CONNECT, PATCH.' },
  { id: 'http.enum.ResponseCode', kind: 'enum', file: 'http', lines: [2013, 2355], expect: 'UNSUPPORTED_TYPE = 415', claim: 'ResponseCode enum covers 200..505; NOTE: 429 is NOT a member (responseCode is ResponseCode | number).' },
  { id: 'http.enum.HttpDataType', kind: 'enum', file: 'http', lines: [2395, 2437], expect: 'ARRAY_BUFFER = 2', claim: 'HttpDataType STRING=0, OBJECT=1, ARRAY_BUFFER=2.' },
  { id: 'http.type.HttpResponse', kind: 'type', file: 'http', lines: [2438, 2524], expect: 'export interface HttpResponse', claim: 'HttpResponse: result, resultType, responseCode, header, cookies, performanceTiming, connectionExtraInfo?.' },
  { id: 'http.response.result', kind: 'type', file: 'http', lines: [2447, 2464], expect: 'result: string | Object | ArrayBuffer', claim: 'result type is string | Object | ArrayBuffer.' },
  { id: 'http.response.responseCode', kind: 'type', file: 'http', lines: [2474, 2484], expect: 'responseCode: ResponseCode | number', claim: 'responseCode is ResponseCode | number.' },
  { id: 'http.response.header', kind: 'type', file: 'http', lines: [2485, 2499], expect: 'header: Object', claim: 'header is an Object (documented as JSON-format string; implementation returns an object with lowercase keys).' },
  { id: 'http.response.cookies', kind: 'type', file: 'http', lines: [2500, 2508], expect: 'cookies: string', claim: 'cookies: raw cookie data returned by the server; format is platform-defined (libcurl cookie list in OpenHarmony source).' },
  { id: 'http.response.performanceTiming', kind: 'type', file: 'http', lines: [2509, 2516], expect: 'performanceTiming: PerformanceTiming', claim: 'performanceTiming available.' },
  { id: 'http.throw.timeout', kind: 'error', file: 'http', lines: [1344, 1346], expect: '2300028 - Operation timeout', claim: '2300028 = operation timeout (connect or read).' },
  { id: 'http.throw.redirect', kind: 'error', file: 'http', lines: [1345, 1347], expect: '2300047', claim: '2300047 = max redirections reached.' },
  { id: 'http.throw.cleartext', kind: 'error', file: 'http', lines: [1361, 1363], expect: '2300997 - Cleartext traffic not permitted', claim: '2300997 = cleartext traffic not permitted (only when network_config disables it).' },
  { id: 'http.throw.domain', kind: 'error', file: 'http', lines: [1361, 1362], expect: '2300998', claim: '2300998 = domain access not allowed (atomic service domain config).' },
  { id: 'http.passCookieInOptions.1', kind: 'note', file: 'http', lines: [1322, 1322], expect: 'If you need to pass in cookies, add them to the **options** parameter', claim: 'Docs explicitly say: pass cookies via the options parameter (no shared cookie jar).' },
  { id: 'http.passCookieInOptions.2', kind: 'note', file: 'http', lines: [1384, 1384], expect: 'pass in cookies', claim: 'Same cookie note on the options overload.' },
  { id: 'http.passCookieInOptions.3', kind: 'note', file: 'http', lines: [1450, 1450], expect: 'pass in cookies', claim: 'Same cookie note on the promise overload.' },

  // ------------------------------------------------------------ WebSocket
  { id: 'ws.createWebSocket', kind: 'method', file: 'ws', lines: [74, 85], expect: 'function createWebSocket(): WebSocket', claim: 'createWebSocket(): WebSocket; one WebSocket object per connection.' },
  { id: 'ws.options.header', kind: 'option', file: 'ws', lines: [95, 104], expect: 'header?: Object', claim: 'WebSocketRequestOptions.header: custom handshake headers (Object, e.g. Record<string,string>).' },
  { id: 'ws.options.caPath', kind: 'option', file: 'ws', lines: [105, 115], expect: 'caPath?: string', claim: 'caPath custom CA.' },
  { id: 'ws.options.skipServerCertVerification', kind: 'option', file: 'ws', lines: [116, 124], expect: 'skipServerCertVerification?: boolean', claim: 'skipServerCertVerification (default false).' },
  { id: 'ws.options.clientCert', kind: 'option', file: 'ws', lines: [125, 132], expect: 'clientCert?: ClientCert', claim: 'clientCert.' },
  { id: 'ws.options.proxy', kind: 'option', file: 'ws', lines: [133, 140], expect: 'proxy?: ProxyConfiguration', claim: 'proxy: system | no-proxy | HttpProxy; default system.' },
  { id: 'ws.options.protocol', kind: 'option', file: 'ws', lines: [141, 148], expect: 'protocol?: string', claim: 'protocol sets Sec-WebSocket-Protocol; default empty.' },
  { id: 'ws.options.pingInterval', kind: 'option', file: 'ws', lines: [149, 158], expect: 'pingInterval?: number', claim: 'pingInterval (since 21): default 30s; 0 disables; max 30000s.' },
  { id: 'ws.options.pongTimeout', kind: 'option', file: 'ws', lines: [159, 168], expect: 'pongTimeout?: number', claim: 'pongTimeout (since 21): default 30s; must be <= pingInterval.' },
  { id: 'ws.options.minSupportTlsProtocol', kind: 'option', file: 'ws', lines: [169, 177], expect: 'minSupportTlsProtocol?: TlsProtocol', claim: 'minSupportTlsProtocol (since 26).' },
  { id: 'ws.options.supportOriginPort', kind: 'option', file: 'ws', lines: [178, 185], expect: 'supportOriginPort?: boolean', claim: 'supportOriginPort (since 26): default false -> Origin omits custom port; set true for ws on non-80 ports (DSH origin fence needs the port).' },
  { id: 'ws.enum.ProxyConfiguration', kind: 'type', file: 'ws', lines: [187, 197], expect: "export type ProxyConfiguration = 'system' | 'no-proxy' | HttpProxy", claim: 'ProxyConfiguration union.' },
  { id: 'ws.WebSocketCloseOptions', kind: 'type', file: 'ws', lines: [231, 261], expect: 'export interface WebSocketCloseOptions', claim: 'close options: code 1000..1015 (default 1000), reason (default CLOSE_NORMAL).' },
  { id: 'ws.CloseResult', kind: 'type', file: 'ws', lines: [262, 289], expect: 'export interface CloseResult', claim: 'CloseResult { code: number; reason: string }.' },
  { id: 'ws.WebSocketOpenInfo', kind: 'type', file: 'ws', lines: [290, 322], expect: 'export interface WebSocketOpenInfo', claim: 'openInfo event payload (since 26): { status, message, protocol? }.' },
  { id: 'ws.ResponseHeaders', kind: 'type', file: 'ws', lines: [323, 332], expect: 'export type ResponseHeaders', claim: 'ResponseHeaders = { [k:string]: string | string[] | undefined }.' },
  { id: 'ws.connect.promise', kind: 'method', file: 'ws', lines: [411, 444], expect: 'connect(url: string, options?: WebSocketRequestOptions): Promise<boolean>', claim: 'connect(url, options?): Promise<boolean>; boolean only means request created, listen to open.' },
  { id: 'ws.urlLimit', kind: 'limit', file: 'ws', lines: [354, 357], expect: '8196', claim: 'URL length limit 8196 chars since API 26 (was 2048).' },
  { id: 'ws.send.promise', kind: 'method', file: 'ws', lines: [463, 480], expect: 'send(data: string | ArrayBuffer): Promise<boolean>', claim: 'send(data: string | ArrayBuffer): Promise<boolean>.' },
  { id: 'ws.send.maxBytes', kind: 'limit', file: 'ws', lines: [448, 452], expect: '5,242,864 bytes', claim: 'Max outbound message payload 5,242,864 bytes (5 MiB - 16); larger -> 401.' },
  { id: 'ws.close.promise', kind: 'method', file: 'ws', lines: [512, 527], expect: 'close(options?: WebSocketCloseOptions): Promise<boolean>', claim: 'close(options?): Promise<boolean>.' },
  { id: 'ws.on.open', kind: 'method', file: 'ws', lines: [528, 541], expect: "on(type: 'open', callback: AsyncCallback<Object>): void", claim: "on('open') fires only on successful 101." },
  { id: 'ws.on.message', kind: 'method', file: 'ws', lines: [559, 575], expect: "on(type: 'message', callback: AsyncCallback<string | ArrayBuffer>): void", claim: "on('message') value is string (text) or ArrayBuffer (binary)." },
  { id: 'ws.on.openInfo', kind: 'method', file: 'ws', lines: [576, 585], expect: "on(type: 'openInfo', callback: AsyncCallback<WebSocketOpenInfo>): void", claim: "on('openInfo') available since 26." },
  { id: 'ws.on.close', kind: 'method', file: 'ws', lines: [616, 629], expect: "on(type: 'close', callback: AsyncCallback<CloseResult>): void", claim: "on('close') delivers CloseResult." },
  { id: 'ws.on.error', kind: 'method', file: 'ws', lines: [649, 666], expect: "on(type: 'error', callback: ErrorCallback): void", claim: "on('error') ErrorCallback; docs note rejection/non-101 surface here." },
  { id: 'ws.on.dataEnd', kind: 'method', file: 'ws', lines: [684, 695], expect: "on(type: 'dataEnd', callback: Callback<void>): void", claim: "on('dataEnd') exists." },
  { id: 'ws.on.headerReceive', kind: 'method', file: 'ws', lines: [713, 722], expect: "on(type: 'headerReceive', callback: Callback<ResponseHeaders>): void", claim: "on('headerReceive') exists (since 12)." },
  { id: 'ws.errors', kind: 'error', file: 'ws', lines: [359, 369], expect: '2302003 - Websocket connection already exists', claim: 'WS errors: 2302001 URL, 2302002 cert, 2302003 connection already exists, 2302998 domain, 2302999 unknown.' },

  // ---------------------------------------------------------------- Asset
  { id: 'asset.add', kind: 'method', file: 'asset', lines: [27, 58], expect: 'function add(attributes: AssetMap): Promise<void>', claim: 'asset.add(AssetMap): Promise<void> (since 11).' },
  { id: 'asset.addSync', kind: 'method', file: 'asset', lines: [87, 116], expect: 'function addSync(attributes: AssetMap): void', claim: 'asset.addSync (since 12).' },
  { id: 'asset.remove', kind: 'method', file: 'asset', lines: [117, 140], expect: 'function remove(query: AssetMap): Promise<void>', claim: 'asset.remove(query): Promise<void>; NOT_FOUND 24000002 when absent.' },
  { id: 'asset.update', kind: 'method', file: 'asset', lines: [189, 216], expect: 'function update(query: AssetMap, attributesToUpdate: AssetMap): Promise<void>', claim: 'asset.update(query, attributesToUpdate).' },
  { id: 'asset.query', kind: 'method', file: 'asset', lines: [330, 363], expect: 'function query(query: AssetMap): Promise<Array<AssetMap>>', claim: 'asset.query(query): Promise<Array<AssetMap>>; throws 24000002 if no asset is found (does not return []).' },
  { id: 'asset.query.notFound', kind: 'note', file: 'asset', lines: [336, 348], expect: 'no asset is found', claim: 'Query no-match is signaled by exception 24000002, not an empty result.' },
  { id: 'asset.querySync', kind: 'method', file: 'asset', lines: [364, 397], expect: 'function querySync(query: AssetMap): Array<AssetMap>', claim: 'asset.querySync (since 12).' },
  { id: 'asset.batchAdd', kind: 'method', file: 'asset', lines: [59, 86], expect: 'function batchAdd(attributesArray: Array<AssetMap>): Promise<BatchResult>', claim: 'batchAdd (since 26); only same GROUP_ID + REQUIRE_ATTR_ENCRYPTED.' },
  { id: 'asset.AssetMap', kind: 'type', file: 'asset', lines: [461, 480], expect: 'type AssetMap = Map<Tag, Value>', claim: 'AssetMap = Map<Tag, Value>; Value = boolean | number | Uint8Array.' },
  { id: 'asset.Accessibility', kind: 'enum', file: 'asset', lines: [481, 517], expect: 'DEVICE_FIRST_UNLOCKED = 1', claim: 'Accessibility: DEVICE_POWERED_ON=0, DEVICE_FIRST_UNLOCKED=1, DEVICE_UNLOCKED=2.' },
  { id: 'asset.AuthType', kind: 'enum', file: 'asset', lines: [518, 543], expect: 'NONE = 0x00', claim: 'AuthType: NONE=0, ANY=0xFF.' },
  { id: 'asset.SyncType', kind: 'enum', file: 'asset', lines: [544, 589], expect: 'NEVER = 0', claim: 'SyncType: NEVER=0, THIS_DEVICE, TRUSTED_DEVICE, TRUSTED_ACCOUNT (reserved).' },
  { id: 'asset.ConflictResolution', kind: 'enum', file: 'asset', lines: [612, 636], expect: 'OVERWRITE = 0', claim: 'ConflictResolution: OVERWRITE=0, THROW_ERROR=1.' },
  { id: 'asset.ReturnType', kind: 'enum', file: 'asset', lines: [637, 665], expect: 'ALL = 0', claim: 'ReturnType: ALL=0 (attributes + plaintext), ATTRIBUTES=1.' },
  { id: 'asset.Tag.SECRET', kind: 'enum', file: 'asset', lines: [817, 833], expect: 'SECRET = TagType.BYTES | 0x01', claim: 'Tag.SECRET (plaintext, Uint8Array 1..1024 bytes) and Tag.ALIAS (1..256 bytes).' },
  { id: 'asset.Tag.ACCESSIBILITY', kind: 'enum', file: 'asset', lines: [834, 866], expect: 'ACCESSIBILITY = TagType.NUMBER | 0x03', claim: 'Tag.ACCESSIBILITY / REQUIRE_PASSWORD_SET / AUTH_TYPE / AUTH_VALIDITY_PERIOD.' },
  { id: 'asset.Tag.SYNC_TYPE', kind: 'enum', file: 'asset', lines: [882, 896], expect: 'IS_PERSISTENT = TagType.BOOL | 0x11', claim: 'Tag.SYNC_TYPE, Tag.IS_PERSISTENT (retain across uninstall; needs STORE_PERSISTENT_DATA).' },
  { id: 'asset.Tag.DATA_LABEL', kind: 'enum', file: 'asset', lines: [897, 996], expect: 'DATA_LABEL_NORMAL_LOCAL_1 = TagType.BYTES | 0x34', claim: 'DATA_LABEL_CRITICAL_1..4, NORMAL_1..4, NORMAL_LOCAL_1..4 (all Uint8Array, not encrypted, no sensitive data).' },
  { id: 'asset.Tag.RETURN_TYPE', kind: 'enum', file: 'asset', lines: [997, 1048], expect: 'RETURN_TYPE = TagType.NUMBER | 0x40', claim: 'Tag.RETURN_TYPE / RETURN_LIMIT / RETURN_OFFSET / RETURN_ORDERED_BY / CONFLICT_RESOLUTION / UPDATE_TIME.' },
  { id: 'asset.Tag.GROUP_ID', kind: 'enum', file: 'asset', lines: [1049, 1078], expect: 'GROUP_ID = TagType.BYTES | 0x48', claim: 'Tag.OPERATION_TYPE, REQUIRE_ATTR_ENCRYPTED, GROUP_ID (18+), WRAP_TYPE (18+).' },
  { id: 'asset.ErrorCode', kind: 'enum', file: 'asset', lines: [1080, 1262], expect: 'NOT_FOUND = 24000002', claim: 'ErrorCode: 24000001 unavailable, 24000002 not found, 24000003 duplicate, 24000004 access denied, 24000005 screen lock mismatch, 24000006 OOM, 24000007 corrupted, 24000008 DB, 24000009 crypto, 24000010 IPC, 24000017 unsupported, 24000018 param, 24000019 inconsistent.' },
  { id: 'asset.IS_PERSISTENT.permission', kind: 'note', file: 'asset', lines: [30, 32], expect: 'ohos.permission.STORE_PERSISTENT_DATA', claim: 'IS_PERSISTENT requires ohos.permission.STORE_PERSISTENT_DATA.' },
  { id: 'asset.add.duplicate', kind: 'error', file: 'asset', lines: [41, 43], expect: '24000003', claim: 'add duplicate alias -> 24000003 unless CONFLICT_RESOLUTION=OVERWRITE.' },
  { id: 'asset.remove.notFound', kind: 'error', file: 'asset', lines: [126, 128], expect: '24000002', claim: 'remove absent asset -> 24000002.' },

  // ----------------------------------------------------------- Web Cookie
  { id: 'web.WebCookieManager', kind: 'type', file: 'web', lines: [1067, 1075], expect: 'class WebCookieManager', claim: 'webview.WebCookieManager class (ArkWeb cookie jar).' },
  { id: 'web.fetchCookieSync', kind: 'method', file: 'web', lines: [1090, 1110], expect: 'static fetchCookieSync(url: string, incognito?: boolean): string', claim: 'fetchCookieSync(url, incognito?): string; returns ALL cookies for URL joined by semicolons; no per-cookie extraction.' },
  { id: 'web.fetchCookieSync.26', kind: 'method', file: 'web', lines: [1506, 1525], expect: 'static fetchCookieSync(url: string, incognito?: boolean, includePartitionedCookies?: boolean): string', claim: 'API 26 adds includePartitionedCookies to fetchCookieSync.' },
  { id: 'web.configCookieSync', kind: 'method', file: 'web', lines: [1170, 1207], expect: 'static configCookieSync(url: string, value: string, incognito?: boolean): void', claim: 'configCookieSync(url, Set-Cookie value, incognito?): writes to ArkWeb jar; same host/path/name replaced; periodic 30s disk save.' },
  { id: 'web.configCookieSync.httpOnly', kind: 'method', file: 'web', lines: [1208, 1247], expect: 'static configCookieSync(url: string, value: string, incognito: boolean, includeHttpOnly: boolean): void', claim: 'configCookieSync 4-arg overload: includeHttpOnly=true can overwrite HttpOnly cookie; recommended before Web loaded.' },
  { id: 'web.saveCookieSync', kind: 'method', file: 'web', lines: [1302, 1315], expect: 'static saveCookieSync(): void', claim: 'saveCookieSync forces disk persistence; session cookies are not persisted on PC/2-in-1/tablet even when called.' },
  { id: 'web.clearAllCookiesSync', kind: 'method', file: 'web', lines: [1402, 1410], expect: 'static clearAllCookiesSync(incognito?: boolean): void', claim: 'clearAllCookiesSync removes ALL cookies (global jar), not per host/port.' },
  { id: 'web.clearSessionCookieSync', kind: 'method', file: 'web', lines: [1444, 1450], expect: 'static clearSessionCookieSync(): void', claim: 'clearSessionCookieSync removes session cookies only (also global).' },
  { id: 'web.fetchAllCookies', kind: 'method', file: 'web', lines: [1485, 1492], expect: 'static fetchAllCookies(incognito: boolean): Promise<Array<WebHttpCookie>>', claim: 'fetchAllCookies (since 23) can enumerate cookie attributes (name/path/domain/isHttpOnly/isSecure/...).' },
  { id: 'web.WebHttpCookie', kind: 'type', file: 'web', lines: [8085, 8157], expect: 'interface WebHttpCookie', claim: 'WebHttpCookie fields: samesitePolicy, expiresDate, name, value, path, isHttpOnly, isSecure, domain — NO port field; cookie scope is host/path only.' },
  { id: 'web.WebHttpCookie.maxAttr', kind: 'limit', file: 'web', lines: [8085, 8093], expect: 'maximum length allowed for each attribute value in a cookie string is 1024', claim: 'Each cookie attribute value max 1024 chars.' },
];

function excerpt(key, start, end) {
  return lines[key].slice(start - 1, end).join('\n');
}

const outFacts = [];
const problems = [];
for (const fact of FACTS) {
  const [start, end] = fact.lines;
  if (!lines[fact.file]) {
    problems.push(`${fact.id}: unknown file ${fact.file}`);
    continue;
  }
  const text = excerpt(fact.file, start, end);
  if (!text.includes(fact.expect)) {
    problems.push(`${fact.id}: expected ${JSON.stringify(fact.expect)} in ${FILES[fact.file]}:${start}-${end}`);
    continue;
  }
  outFacts.push({
    id: fact.id,
    kind: fact.kind,
    claim: fact.claim,
    source: FILES[fact.file],
    lines: `${start}-${end}`,
    quote: fact.expect,
  });
}

if (problems.length > 0) {
  console.error('SDK fact assertions failed:');
  for (const p of problems) console.error(' - ' + p);
  process.exit(1);
}

const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const status = [];
const files = [];
for (const [key, rel] of Object.entries(FILES)) {
  const abs = path.join(sdkEts, rel);
  files.push({ key, path: abs, bytes: fs.statSync(abs).size, sha256: sha256(abs) });
}

const json = {
  generatedAt: new Date().toISOString(),
  purpose: 'P0-03/P0-05 HarmonyOS API 26 SDK declaration facts (read-only extraction).',
  sdk: {
    root: sdkEts,
    apiVersion: pkg.apiVersion,
    platformVersion: pkg.platformVersion,
    sdkVersion: pkg.version,
    releaseType: pkg.releaseType,
  },
  files,
  facts: outFacts,
};
fs.writeFileSync(path.join(here, 'sdk-facts.json'), JSON.stringify(json, null, 2) + '\n');

// Markdown with full numbered excerpts for the most load-bearing declarations.
const MD_FACTS = new Set([
  'http.createHttp.single-use', 'http.options.header', 'http.options.readTimeout', 'http.options.connectTimeout',
  'http.options.maxRedirects', 'http.options.reuseConnections', 'http.options.inactivityMs', 'http.options.body',
  'http.request.promise', 'http.destroy', 'http.enableAutoCookie', 'http.enum.RequestMethod',
  'http.enum.ResponseCode', 'http.enum.HttpDataType', 'http.type.HttpResponse', 'http.response.result',
  'http.response.responseCode', 'http.response.header', 'http.response.cookies',
  'http.passCookieInOptions.1', 'http.throw.timeout', 'http.throw.redirect', 'http.throw.cleartext',
  'ws.createWebSocket', 'ws.options.header', 'ws.options.proxy', 'ws.options.protocol', 'ws.options.pingInterval',
  'ws.options.pongTimeout', 'ws.options.supportOriginPort', 'ws.WebSocketCloseOptions', 'ws.CloseResult',
  'ws.WebSocketOpenInfo', 'ws.ResponseHeaders', 'ws.connect.promise', 'ws.send.maxBytes', 'ws.send.promise',
  'ws.close.promise', 'ws.on.open', 'ws.on.message', 'ws.on.openInfo', 'ws.on.close', 'ws.on.error',
  'ws.on.dataEnd', 'ws.on.headerReceive', 'ws.errors',
  'asset.add', 'asset.addSync', 'asset.remove', 'asset.query', 'asset.AssetMap', 'asset.Accessibility',
  'asset.AuthType', 'asset.SyncType', 'asset.ConflictResolution', 'asset.ReturnType', 'asset.Tag.SECRET',
  'asset.Tag.DATA_LABEL', 'asset.Tag.RETURN_TYPE', 'asset.ErrorCode', 'asset.IS_PERSISTENT.permission',
  'web.WebCookieManager', 'web.fetchCookieSync', 'web.configCookieSync', 'web.configCookieSync.httpOnly',
  'web.saveCookieSync', 'web.clearAllCookiesSync', 'web.clearSessionCookieSync', 'web.fetchAllCookies',
  'web.WebHttpCookie', 'web.WebHttpCookie.maxAttr',
]);

const md = [];
md.push('# P0-03 SDK declaration excerpts (API 26, generated)');
md.push('');
md.push(`Generated: ${json.generatedAt}`);
md.push(`SDK: \`${sdkEts}\` · apiVersion=${pkg.apiVersion} · platformVersion=${pkg.platformVersion} · version=${pkg.version}`);
md.push('');
md.push('Every block below is a verbatim line-numbered excerpt from the local .d.ts. ');
md.push('Generated by `extract-sdk-facts.cjs`; it asserts each expected substring is still present.');
md.push('');
let lastFile = '';
for (const fact of FACTS) {
  if (!MD_FACTS.has(fact.id)) continue;
  if (fact.file !== lastFile) {
    lastFile = fact.file;
    md.push(`## ${FILES[fact.file]}`);
    md.push('');
  }
  md.push(`### ${fact.id} — ${fact.claim}`);
  md.push('');
  md.push(`\`${FILES[fact.file]}:${fact.lines[0]}-${fact.lines[1]}\``);
  md.push('');
  md.push('```ts');
  const ex = excerpt(fact.file, fact.lines[0], fact.lines[1]).split('\n');
  for (let i = 0; i < ex.length; i++) {
    md.push(`${String(fact.lines[0] + i).padStart(5, ' ')} | ${ex[i]}`);
  }
  md.push('```');
  md.push('');
}
fs.writeFileSync(path.join(here, 'sdk-excerpts.md'), md.join('\n'));

const hashLines = files.map((f) => `${f.sha256}  ${f.path}  (${f.bytes} bytes)`);
fs.writeFileSync(path.join(here, 'sdk-sha256.txt'), hashLines.join('\n') + '\n');

console.log(`facts=${outFacts.length} files=${files.length} -> sdk-facts.json / sdk-excerpts.md / sdk-sha256.txt`);
