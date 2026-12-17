/**
 * Official Remote pairing helpers: applicant credential, anonymous pairing
 * POSTs, owner launch-token login and owner Remote RPC. All values stay in
 * memory; callers decide what non-secret metadata to record.
 */
import { randomBytes, randomUUID } from 'node:crypto'
import { rawRequest, sleep } from './http.mjs'
import { cookiePairs } from './evidence.mjs'

/** Applicant credential: UUIDv4 + 32 random bytes as 43-char unpadded base64url. */
export function newCredential() {
  return { id: randomUUID(), secret: randomBytes(32).toString('base64url') }
}

/** POST /pairing/<operation> as the same-origin official login page does. */
export function pairingPost(origin, operation, credential, headers = {}) {
  return rawRequest(origin, {
    method: 'POST',
    path: `/pairing/${operation}`,
    headers: {
      'content-type': 'application/json',
      origin,
      'sec-fetch-site': 'same-origin',
      ...headers,
    },
    body: JSON.stringify({ id: credential.id, secret: credential.secret }),
  })
}

/** Redeem the one-time launch token for an owner cookie via the official 303 redirect. */
export async function loginOwner(origin, token) {
  const res = await rawRequest(origin, {
    method: 'GET',
    path: `/?token=${encodeURIComponent(token)}`,
    headers: { accept: 'text/html', 'sec-fetch-site': 'none' },
  })
  const pairs = cookiePairs(res.setCookies)
  return {
    status: res.status,
    location: res.headers.location,
    setCookies: res.setCookies,
    cookie: pairs.length > 0 ? pairs.join('; ') : undefined,
    ms: res.ms,
  }
}

/** Generic owner Remote RPC envelope used only for pairingRequests / decidePairing. */
export async function ownerRpc(origin, ownerCookie, endpoint, args = {}) {
  const rpcId = randomUUID()
  const res = await rawRequest(origin, {
    method: 'POST',
    path: `/api/${endpoint}`,
    headers: {
      'content-type': 'application/json',
      origin,
      'sec-fetch-site': 'same-origin',
      cookie: ownerCookie,
    },
    body: JSON.stringify({ type: 'client-request', rpcId, method: endpoint, payload: { args } }),
  })
  return { status: res.status, rpcId, envelope: res.json, text: res.text, res }
}

/**
 * Drive the complete official applicant flow:
 *   request -> owner list -> allow -> delayed status -> completed + Set-Cookie.
 * Returns the real `dsh-remote-*` name=value pair in memory plus sanitized steps.
 * Retries `slow-down`/`busy` status polls at the ticket's poll interval.
 */
export async function pairAndApprove({ origin, token, pollIntervalMsDefault = 2000, maxWaitMs = 25_000 }) {
  const credential = newCredential()
  const request = await pairingPost(origin, 'request', credential)
  if (request.status !== 200 || request.json === undefined) {
    throw new Error(`pairing/request failed with HTTP ${request.status}`)
  }
  const ticket = request.json
  const pollIntervalMs = Number(ticket.pollIntervalMs ?? pollIntervalMsDefault)

  const login = await loginOwner(origin, token)
  if (login.status !== 303 || login.cookie === undefined) {
    throw new Error(`owner launch-token login failed with HTTP ${login.status}`)
  }
  const ownerCookie = login.cookie

  let listed
  let pending
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const list = await ownerRpc(origin, ownerCookie, 'remoteConnection/pairingRequests', {})
    if (list.status !== 200 || list.envelope?.result?.ok !== true) {
      throw new Error(`owner pairingRequests failed with HTTP ${list.status}`)
    }
    const requests = list.envelope.result.value?.requests ?? []
    pending = requests.find((item) => item.id === ticket.id)
    listed = {
      status: list.status,
      count: requests.length,
      request: pending ? { id: pending.id, codeLength: typeof pending.code === 'string' ? pending.code.length : 0, authority: pending.authority, sourceIp: pending.sourceIp, expiresInMs: pending.expiresInMs } : null,
      pollIntervalMs: list.envelope.result.value?.pollIntervalMs,
    }
    if (pending) break
    await sleep(300)
  }
  if (pending === undefined) throw new Error('owner pairingRequests never listed the applicant ticket')

  const decide = await ownerRpc(origin, ownerCookie, 'remoteConnection/decidePairing', { id: ticket.id, decision: 'allow' })
  if (decide.status !== 200 || decide.envelope?.result?.ok !== true) {
    throw new Error(`owner decidePairing failed with HTTP ${decide.status}`)
  }

  // Respect the advertised poll cadence; first legal poll is after pollIntervalMs.
  const waitStarted = Date.now()
  await sleep(pollIntervalMs + 250)
  let statusResponse
  for (;;) {
    statusResponse = await pairingPost(origin, 'status', credential)
    if (statusResponse.status === 200 && statusResponse.json?.status === 'completed') break
    if (statusResponse.status === 429 && Date.now() - waitStarted < maxWaitMs) {
      await sleep(Math.min(pollIntervalMs, 1000) + 100)
      continue
    }
    throw new Error(`pairing/status ended with HTTP ${statusResponse.status} status=${statusResponse.json?.status ?? 'unknown'}`)
  }
  const pairs = cookiePairs(statusResponse.setCookies)
  if (pairs.length !== 1) throw new Error(`pairing completion returned ${pairs.length} cookies, expected exactly 1`)
  const remoteCookie = pairs[0]
  const remoteCookieName = remoteCookie.slice(0, remoteCookie.indexOf('='))

  return {
    credential, // includes secret: keep in memory; never record
    ticket: {
      authority: ticket.authority,
      sourceIp: ticket.sourceIp,
      expiresInMs: ticket.expiresInMs,
      pollIntervalMs: ticket.pollIntervalMs,
      codeLength: typeof ticket.code === 'string' ? ticket.code.length : 0,
      returnedKeys: Object.keys(ticket).sort(),
      includesSecretEcho: Object.hasOwn(ticket, 'secret'),
      ticketIdMatchesCredentialId: ticket.id === credential.id,
    },
    request: { status: request.status, ms: request.ms },
    ownerLogin: { status: login.status, location: login.location, setCookies: login.setCookies, ms: login.ms },
    listed,
    decide: { status: decide.status, value: decide.envelope?.result?.value, ok: decide.envelope?.result?.ok === true },
    status: { status: statusResponse.status, body: statusResponse.json, setCookies: statusResponse.setCookies, ms: statusResponse.ms },
    remoteCookie, // secret: memory only
    remoteCookieName,
    ownerCookie,
    pairingCode: ticket.code,
  }
}
