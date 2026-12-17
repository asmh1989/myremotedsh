import { hilog } from '@kit.PerformanceAnalysisKit';
import { NormalizedEndpoint } from '../core/endpoint';
import {
  PAIRING_CANCEL_PATH,
  PAIRING_DEFAULT_POLL_MS,
  PAIRING_MAX_RETRIES,
  PAIRING_REQUEST_PATH,
  PAIRING_REQUEST_TIMEOUT_MS,
  PAIRING_RETRY_MAX_DELAY_MS,
  PAIRING_STATUS_PATH,
  PairingCredential,
  PairingStatusDto,
  PairingTicket,
  PairingTicketDto,
  RemoteCookie,
  cookieValueForWeb,
  extractRemoteCookie,
  isRecoverableHttpStatus,
  nextRetryDelayMs,
  parsePairingStatus,
  parsePairingTicket,
} from '../core/pairing';
import {
  PairingApi,
  PairingHttpResult,
  describeRequestHttpFailure,
  describeStatusHttpFailure,
  generatePairingCredential,
} from './PairingApi';

const DOMAIN: number = 0xD5A0;
const TAG: string = 'DshRemotePairing';
const TICK_MS: number = 250;

export type PairingPhase =
  | 'requesting'
  | 'waiting'
  | 'polling-error'
  | 'approved'
  | 'denied'
  | 'expired'
  | 'cancelled'
  | 'failed';

/** Immutable UI snapshot emitted by the coordinator. */
export interface PairingSnapshot {
  readonly phase: PairingPhase;
  readonly ticket: PairingTicket | null;
  readonly remainingMs: number;
  readonly ttlMs: number;
  readonly hint: string;
  readonly errorMessage: string;
  readonly retryCount: number;
}

export interface PairingCallbacks {
  onUpdate: (snapshot: PairingSnapshot) => void;
  onApproved: (endpoint: NormalizedEndpoint, cookie: RemoteCookie, cookieValue: string) => void;
}

export function initialPairingSnapshot(): PairingSnapshot {
  return {
    phase: 'cancelled',
    ticket: null,
    remainingMs: 0,
    ttlMs: 0,
    hint: '',
    errorMessage: '',
    retryCount: 0,
  };
}

/**
 * Owns one official pairing session: credential creation, request retries,
 * status polling, countdown, expiry cleanup and approval delivery.
 *
 * All async continuations are guarded by a generation counter so cancelling
 * or starting again can never let a stale response overwrite the new session.
 */
export class PairingCoordinator {
  private readonly callbacks: PairingCallbacks;
  private endpoint: NormalizedEndpoint | null = null;
  private credential: PairingCredential | null = null;
  private ticket: PairingTicket | null = null;
  private phase: PairingPhase = 'cancelled';
  private remainingMs: number = 0;
  private ttlMs: number = 0;
  private hint: string = '';
  private errorMessage: string = '';
  private failures: number = 0;
  private generation: number = 0;
  private deadlineAt: number = 0;
  private nextPollAt: number = 0;
  private pollIntervalMs: number = PAIRING_DEFAULT_POLL_MS;
  private pollInFlight: boolean = false;
  private expiryStarted: boolean = false;
  private timerTick: number = -1;
  private timerPoll: number = -1;
  private timerRequest: number = -1;

  constructor(callbacks: PairingCallbacks) {
    this.callbacks = callbacks;
  }

  /** Begin a fresh official pairing request for an already validated endpoint. */
  start(endpoint: NormalizedEndpoint): void {
    this.clearTimers();
    this.generation += 1;
    const gen: number = this.generation;
    const credential: PairingCredential | null = generatePairingCredential();
    if (credential === null) {
      this.endpoint = endpoint;
      this.credential = null;
      this.ticket = null;
      this.fail('无法生成安全的配对凭据，请重新尝试。');
      return;
    }
    this.endpoint = endpoint;
    this.credential = credential;
    this.ticket = null;
    this.phase = 'requesting';
    this.remainingMs = 0;
    this.ttlMs = 0;
    this.hint = '正在向 DSH 发起配对请求…';
    this.errorMessage = '';
    this.failures = 0;
    this.deadlineAt = 0;
    this.nextPollAt = 0;
    this.pollIntervalMs = PAIRING_DEFAULT_POLL_MS;
    this.pollInFlight = false;
    this.expiryStarted = false;
    this.emit();
    this.sendRequest(gen, endpoint, credential, 0);
  }

  /** Withdraw a live request and invalidate all pending async continuations. */
  cancel(): void {
    const endpoint: NormalizedEndpoint | null = this.endpoint;
    const credential: PairingCredential | null = this.credential;
    const active: boolean = this.phase === 'requesting' || this.phase === 'waiting'
      || this.phase === 'polling-error';
    this.generation += 1;
    this.clearTimers();
    this.pollInFlight = false;
    this.ticket = null;
    this.remainingMs = 0;
    this.ttlMs = 0;
    this.hint = '';
    this.errorMessage = '';
    this.phase = 'cancelled';
    this.emit();
    if (active && endpoint !== null && credential !== null) {
      this.fireCancel(endpoint, credential);
    }
  }

  /** Re-check immediately; the server may answer slow-down, which is handled. */
  checkNow(): void {
    if (this.phase !== 'waiting' || this.ticket === null) {
      return;
    }
    if (Date.now() >= this.deadlineAt) {
      this.beginExpiry(this.generation);
      return;
    }
    this.doPoll(this.generation, true);
  }

  /** Resume polling/retry work after the app returns to the foreground. */
  handleForeground(): void {
    const gen: number = this.generation;
    if (this.phase === 'waiting' && this.ticket !== null) {
      this.ensureTick(gen);
      if (Date.now() >= this.deadlineAt) {
        this.beginExpiry(gen);
      } else if (Date.now() >= this.nextPollAt) {
        this.doPoll(gen, false);
      } else {
        this.schedulePoll(gen, this.nextPollAt - Date.now());
      }
    } else if (this.phase === 'polling-error') {
      this.ensureTick(gen);
    }
  }

  /** Recover from a polling-error state without creating a new credential. */
  retryAfterError(): void {
    if (this.phase !== 'polling-error' || this.ticket === null) {
      return;
    }
    const gen: number = this.generation;
    if (Date.now() >= this.deadlineAt) {
      this.beginExpiry(gen);
      return;
    }
    this.failures = 0;
    this.nextPollAt = 0;
    this.phase = 'waiting';
    this.errorMessage = '';
    this.hint = '正在重新检查配对状态…';
    this.emit();
    this.ensureTick(gen);
    this.doPoll(gen, true);
  }

  /** Stop timers when the hosting page is destroyed. */
  dispose(): void {
    this.generation += 1;
    this.clearTimers();
    this.pollInFlight = false;
  }

  private emit(): void {
    this.callbacks.onUpdate({
      phase: this.phase,
      ticket: this.ticket,
      remainingMs: this.remainingMs,
      ttlMs: this.ttlMs,
      hint: this.hint,
      errorMessage: this.errorMessage,
      retryCount: this.failures,
    });
  }

  private clearTimers(): void {
    if (this.timerTick !== -1) {
      clearTimeout(this.timerTick);
      this.timerTick = -1;
    }
    if (this.timerPoll !== -1) {
      clearTimeout(this.timerPoll);
      this.timerPoll = -1;
    }
    if (this.timerRequest !== -1) {
      clearTimeout(this.timerRequest);
      this.timerRequest = -1;
    }
  }

  private clearPollTimer(): void {
    if (this.timerPoll !== -1) {
      clearTimeout(this.timerPoll);
      this.timerPoll = -1;
    }
  }

  private sendRequest(
    gen: number,
    endpoint: NormalizedEndpoint,
    credential: PairingCredential,
    failures: number,
  ): void {
    if (gen !== this.generation) {
      return;
    }
    if (failures === 0) {
      this.phase = 'requesting';
      this.hint = '正在向 DSH 发起配对请求…';
      this.errorMessage = '';
      this.emit();
    }
    PairingApi.postCredential(endpoint, PAIRING_REQUEST_PATH, credential, PAIRING_REQUEST_TIMEOUT_MS)
      .then((result: PairingHttpResult) => {
        if (gen !== this.generation) {
          return;
        }
        this.handleRequestResult(gen, endpoint, credential, result, failures);
      })
      .catch(() => {
        if (gen !== this.generation) {
          return;
        }
        this.retryRequest(gen, endpoint, credential, failures, 'network');
      });
  }

  private handleRequestResult(
    gen: number,
    endpoint: NormalizedEndpoint,
    credential: PairingCredential,
    result: PairingHttpResult,
    failures: number,
  ): void {
    if (!result.ok) {
      this.retryRequest(gen, endpoint, credential, failures, result.failureKind);
      return;
    }
    if (result.status === 200) {
      let raw: PairingTicketDto | null = null;
      try {
        raw = JSON.parse(result.body) as PairingTicketDto;
      } catch (error) {
        raw = null;
      }
      const ticket: PairingTicket | null = parsePairingTicket(raw, credential, endpoint.origin);
      if (ticket === null) {
        this.fail('服务器返回了无法识别的配对数据。请确认这是支持官方远程连接的 DSH Web，并检查输入的地址与端口。');
        return;
      }
      this.acceptTicket(gen, ticket);
      return;
    }
    if (isRecoverableHttpStatus(result.status)) {
      this.retryRequest(gen, endpoint, credential, failures,
        result.status === 429 ? 'rate-limited' : 'server');
      return;
    }
    this.fail(describeRequestHttpFailure(result.status));
  }

  private retryRequest(
    gen: number,
    endpoint: NormalizedEndpoint,
    credential: PairingCredential,
    failures: number,
    reason: string,
  ): void {
    if (gen !== this.generation) {
      return;
    }
    const delay: number | null = nextRetryDelayMs(
      failures, PAIRING_DEFAULT_POLL_MS, PAIRING_MAX_RETRIES, PAIRING_RETRY_MAX_DELAY_MS,
    );
    if (delay === null) {
      let message: string = '无法连接到 DSH。请确认电脑上的 DSH Web 已启动、手机与电脑在同一局域网，并检查电脑防火墙。';
      if (reason === 'timeout') {
        message = '连接 DSH 超时。请确认 IP 和端口正确，并检查电脑防火墙是否放行。';
      } else if (reason === 'rate-limited') {
        message = 'DSH 暂时无法受理新的配对申请，请稍后重试。';
      } else if (reason === 'server') {
        message = 'DSH 远程连接服务暂时不可用。请确认电脑端 DSH 仍在运行，然后重试。';
      }
      this.fail(message);
      return;
    }
    this.phase = 'requesting';
    this.hint = reason === 'rate-limited' ? 'DSH 正忙，稍后自动重试…' : '网络有些波动，正在重试…';
    this.errorMessage = '';
    this.emit();
    this.timerRequest = setTimeout(() => {
      this.timerRequest = -1;
      if (gen !== this.generation) {
        return;
      }
      this.sendRequest(gen, endpoint, credential, failures + 1);
    }, delay);
  }

  private acceptTicket(gen: number, ticket: PairingTicket): void {
    if (gen !== this.generation) {
      return;
    }
    this.ticket = ticket;
    this.ttlMs = ticket.expiresInMs;
    this.remainingMs = ticket.expiresInMs;
    this.deadlineAt = Date.now() + ticket.expiresInMs;
    this.pollIntervalMs = ticket.pollIntervalMs > 0 ? ticket.pollIntervalMs : PAIRING_DEFAULT_POLL_MS;
    this.nextPollAt = Date.now() + this.pollIntervalMs;
    this.failures = 0;
    this.expiryStarted = false;
    this.phase = 'waiting';
    this.hint = '';
    this.errorMessage = '';
    this.emit();
    this.ensureTick(gen);
    this.schedulePoll(gen, this.pollIntervalMs);
  }

  private ensureTick(gen: number): void {
    if (this.timerTick !== -1) {
      return;
    }
    const tick = (): void => {
      this.timerTick = -1;
      if (gen !== this.generation) {
        return;
      }
      if (this.phase !== 'waiting' && this.phase !== 'polling-error') {
        return;
      }
      const remaining: number = Math.max(0, this.deadlineAt - Date.now());
      this.remainingMs = remaining;
      if (remaining <= 0 && !this.expiryStarted) {
        this.beginExpiry(gen);
        return;
      }
      this.emit();
      this.timerTick = setTimeout(tick, TICK_MS);
    };
    this.timerTick = setTimeout(tick, TICK_MS);
  }

  private schedulePoll(gen: number, delayMs: number): void {
    this.clearPollTimer();
    const wait: number = Math.max(0, Math.floor(delayMs));
    this.timerPoll = setTimeout(() => {
      this.timerPoll = -1;
      if (gen !== this.generation) {
        return;
      }
      this.doPoll(gen, false);
    }, wait);
  }

  private doPoll(gen: number, force: boolean): void {
    if (gen !== this.generation || this.ticket === null
      || this.endpoint === null || this.credential === null) {
      return;
    }
    if (this.pollInFlight) {
      return;
    }
    const now: number = Date.now();
    if (!force && now < this.nextPollAt) {
      this.schedulePoll(gen, this.nextPollAt - now);
      return;
    }
    this.clearPollTimer();
    this.pollInFlight = true;
    const endpoint: NormalizedEndpoint = this.endpoint;
    const credential: PairingCredential = this.credential;
    PairingApi.postCredential(endpoint, PAIRING_STATUS_PATH, credential, PAIRING_REQUEST_TIMEOUT_MS)
      .then((result: PairingHttpResult) => {
        if (gen !== this.generation) {
          return;
        }
        this.pollInFlight = false;
        this.handlePollResult(gen, endpoint, credential, result);
      })
      .catch(() => {
        if (gen !== this.generation) {
          return;
        }
        this.pollInFlight = false;
        this.retryPoll(gen, 'network');
      });
  }

  private handlePollResult(
    gen: number,
    endpoint: NormalizedEndpoint,
    credential: PairingCredential,
    result: PairingHttpResult,
  ): void {
    if (gen !== this.generation) {
      return;
    }
    if (!result.ok) {
      this.retryPoll(gen, result.failureKind);
      return;
    }
    if (result.status === 200) {
      let raw: PairingStatusDto | null = null;
      try {
        raw = JSON.parse(result.body) as PairingStatusDto;
      } catch (error) {
        raw = null;
      }
      const status = parsePairingStatus(raw);
      if (status === null) {
        this.retryPoll(gen, 'protocol');
        return;
      }
      this.failures = 0;
      if (status === 'pending' || status === 'slow-down') {
        this.phase = 'waiting';
        this.hint = '';
        this.errorMessage = '';
        this.nextPollAt = Date.now() + this.pollIntervalMs;
        this.emit();
        this.schedulePoll(gen, this.pollIntervalMs);
        return;
      }
      if (status === 'completed') {
        const cookie: RemoteCookie | null = extractRemoteCookie(result.cookieRaw);
        if (cookie === null) {
          this.retryPoll(gen, 'cookie');
          return;
        }
        this.approve(gen, endpoint, cookie);
        return;
      }
      if (status === 'denied' || status === 'expired' || status === 'cancelled') {
        this.setTerminal(status);
        return;
      }
      // unavailable
      this.retryPoll(gen, 'unavailable');
      return;
    }
    if (isRecoverableHttpStatus(result.status)) {
      this.retryPoll(gen, result.status === 429 ? 'rate-limited' : 'server');
      return;
    }
    // A role-revoked/withdrawn ticket can surface as a non-recoverable status.
    this.fireCancel(endpoint, credential);
    this.fail(describeStatusHttpFailure(result.status));
  }

  private retryPoll(gen: number, reason: string): void {
    if (gen !== this.generation) {
      return;
    }
    const delay: number | null = nextRetryDelayMs(
      this.failures, this.pollIntervalMs, PAIRING_MAX_RETRIES, PAIRING_RETRY_MAX_DELAY_MS,
    );
    if (delay === null) {
      this.phase = 'polling-error';
      this.hint = '';
      if (reason === 'unavailable') {
        this.errorMessage = 'DSH 的远程连接服务暂时不可用。请确认电脑端 DSH 仍在运行，然后重试。';
      } else if (reason === 'cookie' || reason === 'protocol') {
        this.errorMessage = 'DSH 表示已批准，但应用未能读取登录凭据。请重试；若仍失败，请返回后重新申请配对。';
      } else {
        this.errorMessage = '暂时无法获取配对状态。请检查手机与电脑是否仍在同一网络，然后重试。';
      }
      this.emit();
      this.ensureTick(gen);
      return;
    }
    this.failures += 1;
    this.phase = 'waiting';
    this.hint = reason === 'rate-limited' ? '请求稍快，正在自动重试…' : '网络波动，正在重试…';
    this.errorMessage = '';
    this.emit();
    this.schedulePoll(gen, delay);
  }

  private beginExpiry(gen: number): void {
    if (gen !== this.generation || this.expiryStarted) {
      return;
    }
    this.expiryStarted = true;
    this.clearPollTimer();
    if (this.endpoint === null || this.credential === null || this.ticket === null) {
      this.setTerminal('expired');
      return;
    }
    const endpoint: NormalizedEndpoint = this.endpoint;
    const credential: PairingCredential = this.credential;
    // A last-second approval can race the local countdown. Check once, then
    // withdraw the pending ticket before showing the expired state.
    PairingApi.postCredential(endpoint, PAIRING_STATUS_PATH, credential, 5000)
      .then((result: PairingHttpResult) => {
        if (gen !== this.generation) {
          return;
        }
        if (result.ok && result.status === 200) {
          let raw: PairingStatusDto | null = null;
          try {
            raw = JSON.parse(result.body) as PairingStatusDto;
          } catch (error) {
            raw = null;
          }
          const status = parsePairingStatus(raw);
          if (status === 'completed') {
            const cookie: RemoteCookie | null = extractRemoteCookie(result.cookieRaw);
            if (cookie !== null) {
              this.approve(gen, endpoint, cookie);
              return;
            }
          }
          if (status === 'denied') {
            this.setTerminal('denied');
            return;
          }
        }
        this.fireCancel(endpoint, credential);
        this.setTerminal('expired');
      })
      .catch(() => {
        if (gen !== this.generation) {
          return;
        }
        this.fireCancel(endpoint, credential);
        this.setTerminal('expired');
      });
  }

  private approve(gen: number, endpoint: NormalizedEndpoint, cookie: RemoteCookie): void {
    if (gen !== this.generation) {
      return;
    }
    this.clearTimers();
    this.pollInFlight = false;
    this.phase = 'approved';
    this.hint = '已获 DSH 批准';
    this.errorMessage = '';
    this.remainingMs = Math.max(0, this.deadlineAt - Date.now());
    this.emit();
    this.callbacks.onApproved(endpoint, cookie, cookieValueForWeb(cookie, true));
  }

  private setTerminal(phase: PairingPhase): void {
    this.clearTimers();
    this.pollInFlight = false;
    this.phase = phase;
    this.hint = '';
    this.errorMessage = '';
    this.remainingMs = Math.max(0, this.deadlineAt - Date.now());
    this.emit();
  }

  private fail(message: string): void {
    this.clearTimers();
    this.pollInFlight = false;
    const endpoint: NormalizedEndpoint | null = this.endpoint;
    const credential: PairingCredential | null = this.credential;
    this.phase = 'failed';
    this.hint = '';
    this.errorMessage = message;
    this.emit();
    if (endpoint !== null && credential !== null) {
      this.fireCancel(endpoint, credential);
    }
  }

  private fireCancel(endpoint: NormalizedEndpoint, credential: PairingCredential): void {
    PairingApi.postCredential(endpoint, PAIRING_CANCEL_PATH, credential, PAIRING_REQUEST_TIMEOUT_MS)
      .then((result: PairingHttpResult) => {
        hilog.info(DOMAIN, TAG, 'cancel request settled: ok=%{public}s status=%{public}d',
          String(result.ok), result.status);
      })
      .catch(() => {
        // Best-effort cleanup; the server expires abandoned tickets itself.
      });
  }
}
