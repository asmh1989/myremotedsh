# DSH Remote pairing probe

Live end-to-end verification of the official DeepSeek Harness **0.3.0-rc.3** Remote browser pairing flow, using only Node.js built-ins and unmodified official code.

The probe starts its own isolated official `dsh --profile web` instance, acts as the **phone browser** against a LAN-IP authority, obtains a real **owner** session from the launch token printed by `dsh web`, approves the request through the official owner RPC (`remoteConnection/decidePairing`), collects the real `Set-Cookie`, and proves the cookie opens the root page and the WebSocket mux.

No pairing bypass, no forged cookie, no monkey-patching. `probe.mjs` never prints tokens, secrets, pairing codes or cookies, and none are written to this repository. (`owner-cli.mjs list` intentionally displays pending pairing codes so a human can compare them with the phone; codes are display-only values, not authentication credentials, and are never persisted. Launch tokens and owner cookies stay in memory in every helper.)

> Protocol details, source references and the observed wire evidence are in [`docs/protocol.md`](../../docs/protocol.md).

## Requirements

- Node.js **22+** (tested with Node 24.15.0 on Windows 11 / PowerShell 7).
- The official Windows Desktop installation of DeepSeek Harness 0.3.0-rc.3 (`C:\Users\<user>\AppData\Local\Programs\DeepSeek Harness`), including its bundled `dsh.cmd`.
- No third-party npm dependencies. No `npm install` needed.
- Optional real-browser smoke needs a locally installed Edge or Chrome (auto-detected; override with `--browser`).

The launcher locates the installation from `--dsh-cmd`, `DSH_PROBE_DSH_CMD`, the `DSH_NODE_EXECUTABLE` of a DSH session, the standard Windows install path, or `dsh.cmd` on `PATH` (in that order). It uses the same Electron runtime and CLI entry as the bundled `dsh.cmd`, so nothing inside `app.asar` is unpacked.

## Quick start

```powershell
cd tools/probe

# Default: launch an isolated official server on a free port starting at 3080,
# run 23 checks, stop the server and write evidence/last-run.json.
node probe.mjs --host 2.0.1.3 --port 3080

# Also wait out the default 300 s pairing TTL and verify expiry (24 checks, ~5.5 min).
node probe.mjs --host 2.0.1.3 --port 3080 --with-expiry

# Optional real-browser (Edge/Chrome headless + DevTools Protocol) UI smoke:
# launches its own isolated instance on 127.0.0.1:3081, 7 checks, ~8 s.
node browser-smoke.mjs

# Long-lived isolated test instance for manual / simulator E2E (detached):
node serve.mjs start --host 2.0.1.3 --port 3080
node serve.mjs url --port 3080          # prints ONLY the owner-url file path
node serve.mjs stop --port 3080
```

On the machine used for the recorded run the LAN address was `2.0.1.3`. Omit `--host` to auto-detect a non-internal IPv4 address (on that machine the automatic choice was `192.168.3.52` because Node's network list omitted the Ethernet address); pass `--host` explicitly on multi-homed machines.

`--port 3080` is preferred. If it is already taken, the probe chooses the next free port on that host and records the substitution in the report (`service.port`, `service.requestedPort`, `service.fallbackPort`).

Exit codes: `0` all checks passed · `1` a check failed or the run aborted · `2` bad CLI usage.

## What is checked

Default run (23 checks, ~17 s on the recorded machine):

| Area | Checks |
|---|---|
| Service | Official `dsh web` printed an entry URL for the requested LAN-IP authority; isolated temp `DSH_HOME`; concrete host/port recorded. |
| Anonymous login page | `GET /` → `401` HTML with `<dsh-device-pairing>`, `./pairing/client.js` and CSP; `GET /?login=qr` → `200` same document; `/pairing/client.js` → `200`. |
| Host / Origin / Fetch Metadata fence | Foreign `Host`, foreign origin, `Origin: null`, wrong origin port, and `Sec-Fetch-Site: cross-site` all get `403 forbidden` before the pairing handler. |
| Owner bootstrap | `GET /?token=<launch token>` → `303 ./` plus authority-bound `dsh-auth-*` cookie (`Max-Age=2592000; Path=/; Expires=…; HttpOnly; SameSite=Strict`); root becomes `200`; wrong token is `401` with no cookie. |
| Owner RPC | No cookie `401`; foreign `Origin` `403`; `remoteConnection/pairingRequests` returns `{requests:[], pollIntervalMs:2000}` for a fresh server. |
| Anonymous validation | Wrong method `405` (`Allow: POST`), text/plain/malformed JSON/extra field/short secret `400`, body > 1024 B `413` + connection close; all JSON errors are `{"status":"invalid"}`. Unknown credentials: status/cancel `200 {"status":"expired"}` with no `Set-Cookie`. |
| Ticket | Server echoes the applicant-generated UUIDv4 + 43-char base64url secret, adds an 8-char code from `23456789ABCDEFGHJKLMNPQRSTUVWXYZ`, binds `authority` to the Host origin, records the observed `sourceIp` (ignores `X-Forwarded-For` / `Forwarded`), `pollIntervalMs: 2000`, `expiresInMs ≤ 300000`. |
| Cadence | Immediate status is `429 {"status":"slow-down"}`; fresh id within 1 s is `429 {"status":"busy"}`; repeat id+secret returns the same ticket without extending expiry; conflicting secret is `429 busy`; missing `Origin` still accepted by the Host-only fence; HTTPS `Origin` on an HTTP Host passes the scheme-agnostic origin fence (TLS-proxy compatibility). |
| Credential binding | Wrong secret and a different accepted Host authority both return `200 {"status":"expired"}`. |
| Owner list | Pending row has exactly `{id, code, authority, sourceIp, expiresInMs}` — the same code, authority and source IP as the applicant ticket and **no secret**; `pollIntervalMs: 2000`. |
| Approval | `remoteConnection/decidePairing {id, decision:"allow"}` → `"approved"`; pending list empties; retry with `"deny"` still reports `"approved"` (first decision wins). |
| Cookie delivery | After `pollIntervalMs`, status → `200 {"status":"completed"}` with exactly **one** `Set-Cookie`; `dsh-remote-<base64url(sha256(authority))>`; attributes `Max-Age=2592000; Path=/; Expires=…; HttpOnly; SameSite=Strict`; value `v2.<base64url(payload)>.<HMAC>`; payload binds the origin, device id/kind and a 30-day absolute lifetime. |
| Cookie access | Root `GET`/`HEAD` `200`; no cookie `401`; the same cookie under another Host authority `401`; the pairing cookie works as an owner RPC credential. |
| WebSocket | `GET /api/remote.mux` with cookie + same `Origin` → `101` and valid `Sec-WebSocket-Accept`; no cookie → `401 unauthorized`; foreign `Origin` → `403 forbidden`. |
| Completed re-delivery | Immediate poll after `completed` is `429 slow-down`; `cancel` after completion returns the same cookie; a later status returns the same cookie again. |
| Owner RPC validation | Invalid decision → `gateway/input-invalid`; missing/extra args → `gateway/arguments-invalid`; unknown id → `"unavailable"`; unknown endpoint → `404 not found`. |
| Deny flow | New ticket listed → `deny` → first decision retained → list empty → status/cancel both `"denied"` without a cookie. |
| Cancel flow | `cancel` is idempotent → pending list cleared → `decidePairing` → `"unavailable"` → later status `"cancelled"`, no cookie. |
| Approved-then-cancelled | Approval can be withdrawn before collection: approve → cancel → `"cancelled"`, decide `"unavailable"`, status stays `"cancelled"` with no cookie. |
| Renewal (`v3`) | Collecting a new approval while presenting the valid `v2` cookie yields `v3.<payload>.<HMAC>` with `loginKey` (43), `loginAt` equal to the original `issuedAt`, same `deviceId`, new 30-day expiry; both old v2 and new v3 still open the app. |

`--with-expiry` adds one long check (~300 s): a pending ticket stays listed, then after the default `requestTtlMs` the applicant status is `200 {"status":"expired"}`, the owner list drops it, `decidePairing` is `"unavailable"`, `cancel` is `"expired"`, no cookie is issued, and the same credential can be created again (usually with a new code).

### Real-browser UI smoke (optional)

`browser-smoke.mjs` drives a real Edge/Chrome headless window over the Chrome DevTools Protocol (Node's built-in `WebSocket` + `fetch`, still zero npm packages):

1. Loads the official anonymous login page and checks the `<dsh-device-pairing>` controls (pair button, hidden code element, cancel, Token form).
2. Clicks **Request pairing** in the page, waits for the displayed code, and checks its `4+4` shape and official alphabet.
3. Uses the official launch token + owner RPC to verify the owner pending list contains **the same code the browser is showing**, then approves via `remoteConnection/decidePairing`.
4. Waits for the browser's own next poll to receive `Set-Cookie`, navigate to the clean root, and boot the app; verifies the cookie jar holds one `HttpOnly`, `SameSite=Strict`, non-`Secure`, ~30-day `dsh-remote-*` v2 cookie that `document.cookie` cannot see; finally runs a same-origin owner RPC from page JavaScript using the browser-managed cookie.

It launches its own isolated instance and cleans up its headless browser and temp state. Default host is `127.0.0.1` because on the recorded Windows host Edge's network path returned HTTP 502 for the LAN address (host proxy), while loopback worked; the page flow is authority-relative and identical. Pass `--host` when the local browser can reach the LAN IP. The recorded result is `evidence/browser-ui-smoke.json` (`7/7` passed, Edge 159.0.4402.55). The owner **settings page is not clicked** in this smoke — the owner side is verified via the same `pairingRequests`/`decidePairing` RPC the settings page uses, plus source review of the React card in `docs/protocol.md`.

## Reuse against a running instance

If an official `dsh web` is already running, attach to it instead of launching one:

```powershell
# owner-url.txt holds the printed "dsh web: http://<host>:<port>/?token=..." line.
node probe.mjs --attach http://2.0.1.3:3080 --owner-url-file C:\temp\owner-url.txt
```

- The owner URL origin must equal `--attach`; ticket authority and cookie names are derived from the Host origin.
- Treat that URL as a bearer credential: it permits owner login until the server stops. The probe never echoes or reports it.
- Requests run against the live instance: the run creates and cancels real pairing tickets and consumes the owner list. Use an isolated instance for unattended runs.

## Persistent test service for manual E2E (`serve.mjs`)

`probe.mjs` stops its instance when finished. For a phone/simulator E2E you usually want the official instance to stay up while you interact with the app:

```powershell
node serve.mjs start --host 2.0.1.3 --port 3080   # detached; prints origin + paths, never the token
node serve.mjs status --port 3080                 # helper alive, origin reachable, owner-url present
node serve.mjs url --port 3080                    # prints only: <runtime>\owner-url.txt
node serve.mjs stop --port 3080                   # stop helper tree, clear owner-url/ready/pid
node serve.mjs stop --port 3080 --purge           # also delete the isolated home/runtime
```

- Default runtime is `%TEMP%\dsh-pairing-serve-<port>` (override with `--runtime`); it contains `home/` (isolated `DSH_HOME`), `owner-url.txt` (the launch URL **with token** — secret, never commit/log), `ready.txt` (origin, pid, start time; no secrets), `serve.pid`, and sanitized `serve.out.log`/`serve.err.log`.
- Different `--port` values use different default runtimes, so a 3080 and a 3082 instance can coexist. `start` first checks the port and existing state; **if the port is busy it refuses without touching any file**, and it writes `owner-url.txt` atomically only after the server printed it. Never point two launchers at the same runtime.
- The helper is the first process (`serve.pid`); its detached child `node serve.mjs run` owns the official `dsh web` child. `stop` verifies the pid's command line belongs to this runtime before killing the tree. If you kill the DSH process externally, `run` cleans the owner-url/ready state and exits.
- The owner URL is valid only until the server restarts; a restart regenerates `owner-url.txt` (same runtime/home). If an owner token exchange unexpectedly returns 401, re-read the current file.

## Owner CLI: list and approve/deny pending requests (`owner-cli.mjs`)

`owner-cli.mjs` is the minimal owner-side helper for manual E2E. It works with `serve.mjs` or any official instance for which you have the launch URL file:

```powershell
$urlf = (node serve.mjs url --port 3080).Trim()   # or the owner-url file of your own instance
node owner-cli.mjs --owner-url-file $urlf list       # CODE  SOURCE IP  EXPIRES  ID (+ pollIntervalMs)
node owner-cli.mjs --owner-url-file $urlf list --json
node owner-cli.mjs --owner-url-file $urlf approve "ABCD 1234"   # or ABCD1234; or pass a request UUID
node owner-cli.mjs --owner-url-file $urlf deny ABCD1234
```

- `list` shows only pending requests from the official `remoteConnection/pairingRequests` owner RPC. It prints the 4+4 code, source IP, remaining TTL and request UUID; `--json` emits `{origin, pollIntervalMs, pending:[{id, code, displayCode, sourceIp, authority, expiresInMs}]}` for scripts.
- `approve <code>` re-reads the pending list, requires exactly one match, prints `target: code … sourceIp … authority … expires …`, then calls the official `remoteConnection/decidePairing {id, decision:"allow"}`. Exit code `0` only if the returned value is `"approved"`; `1` on no match / concurrent terminal state / error; `2` on CLI usage. `deny` works the same way. A UUID is accepted instead of a code for disambiguation.
- `--owner-url-file` defaults to env `DSH_OWNER_URL_FILE`; `--base <origin>` optionally asserts the expected origin. The launch token is exchanged via the official `GET /?token=` flow; the owner cookie and token exist only in memory and are never printed or written. No token/cookie appears in errors or `--json` output.
- After `approved`, the owner list becomes empty (it shows pending only). The applicant's next legal `pairing/status` poll (≥ 2 s after creation/last poll) returns `completed` + `Set-Cookie`; no further owner action is needed.
- Without a browser at hand this is enough to complete the real pairing flow; `browser-smoke.mjs` and the official Web settings page call the same RPC. For the UI, open the owner launch URL in a browser and use Settings → Remote connection → Pairing requests; the owner list refreshes every 2 s.

## Files

| Path | Purpose |
|---|---|
| `probe.mjs` | CLI, checks, sanitized report writer. |
| `lib/server.mjs` | Official launcher discovery, isolated `DSH_HOME` creation, port fallback, readiness wait, cleanup, launch-token redaction. |
| `lib/http.mjs` | Raw `node:http`/`node:https` request and WebSocket-handshake helpers with full header control. |
| `lib/pairing.mjs` | Credential generation, cookie parsing/decoding, anonymous pairing POSTs, owner RPC envelope, launch-token login. |
| `browser-smoke.mjs` | Optional real Edge/Chrome headless UI smoke over CDP; starts its own isolated server and browser, cleans up both. |
| `serve.mjs` | Lifecycle helper for a long-lived isolated test instance: detached start, status, owner-url path, safe stop. |
| `owner-cli.mjs` | Minimal owner-side list / approve / deny helper; official owner RPC only; never prints or stores token/cookie. |
| `evidence/last-run.json` | Secret-free result of the recorded run (this repository's evidence). |
| `evidence/browser-ui-smoke.json` | Secret-free result of the real-browser UI smoke. |
| `package.json` | `type: module`, engines Node ≥ 22; scripts only, no dependencies. |

### Evidence hygiene

- The report contains only check names, booleans, counts, status codes, timings and cookie *metadata* (version, attribute names, payload key names, lifetime). It contains no launch token, applicant UUID, secret, pairing code, cookie value or signature.
- The launch URL printed by `dsh web` is captured in memory only. The temp server logs are written with `token=…` redacted and are deleted with the temp directory at the end of the run (`--keep` retains them for inspection; **never commit a kept DSH_HOME** — it contains the server's local credentials).
- The probe never sets a fabricated cookie or calls internal services. Approval uses the public owner RPC and the owner session created by the official launch token flow.

## Limits / notes

- The probe targets the **official Windows Desktop install layout** and the **plain-HTTP listener** used for LAN pairing. The `Secure` cookie attribute for HTTPS listeners / HTTPS advertised URLs and reverse-proxy `publicUrl` setups are covered in `docs/protocol.md` from source, not exercised here.
- It uses the root-path listener (`http://<host>:<port>/`), not a reverse-proxy path prefix.
- Request limits (`maxRequests` 32) and concurrent-request behavior are established from source, not exhausted by this script.
- `GET /?token=` is an owner bootstrap helper for automated verification. On a real phone there is no launch token; the pairing screen is the anonymous login page served at `/`.
- Plain HTTP sends the launch token, cookie, pairing code and secret in clear text. Bind a trusted LAN or terminate TLS at a trusted proxy. `dsh web` itself warns when binding non-loopback HTTP.
