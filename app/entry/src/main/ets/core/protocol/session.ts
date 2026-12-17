/**
 * Read-only session wire DTOs for DSH 0.3.0-rc.3 (`session/list`).
 *
 * Reference: dsh-api-session-controller/src/types.ts (SessionSummary) and the
 * generated strict result schema in lib/typert.remote-client.js. The parser is
 * intentionally strict: a malformed row is reported as a protocol error rather
 * than guessed, because the UI must never invent session data.
 */

export interface SessionProjectionHintsDto {
  kind?: string;
  asOfSeq?: number;
  values?: SessionProjectionValuesDto;
}

export interface SessionProjectionValuesDto {
  title?: string | null;
  sessionListMetadata?: SessionListMetadataDto;
}

export interface SessionListMetadataDto {
  blank?: boolean;
  lastPromptAt?: number | null;
}

export interface SessionSummaryDto {
  agentAvailable?: boolean;
  formatStatus?: string;
  sessionId?: string;
  updatedAt?: number;
  running?: boolean;
  blank?: boolean;
  parentSessionId?: string;
  origin?: string;
  cwd?: string;
  projections?: SessionProjectionHintsDto;
}

export interface SessionListValueDto {
  items?: SessionSummaryDto[];
}

/** Normalized, credential-free row rendered by the session list. */
export interface SessionSummary {
  readonly sessionId: string;
  readonly updatedAt: number;
  readonly running: boolean;
  readonly blank: boolean;
  readonly agentAvailable: boolean;
  readonly cwd: string;
  readonly parentSessionId: string;
  readonly origin: string;
  readonly title: string;
  readonly lastPromptAt: number | null;
  readonly projectionsKind: string;
  readonly formatStatus: string;
}

export interface SessionListValue {
  readonly items: SessionSummary[];
}

function isNonEmptyString(value: string | undefined | null): boolean {
  return typeof value === 'string' && value.length > 0;
}

/**
 * Validate one `session/list` result value. Returns null when the value does
 * not match the generated contract (missing/typed-wrong `items`, row, or
 * stable `sessionId`). Order is preserved exactly as the Host returned it.
 */
export function parseSessionListValue(raw: Object | null): SessionListValue | null {
  if (raw === null || typeof raw !== 'object') {
    return null;
  }
  const dto: SessionListValueDto = raw as SessionListValueDto;
  const rows: SessionSummaryDto[] | undefined = dto.items;
  if (!Array.isArray(rows)) {
    return null;
  }
  const items: SessionSummary[] = [];
  for (let index = 0; index < rows.length; index++) {
    const row: SessionSummaryDto = rows[index];
    if (row === null || typeof row !== 'object') {
      return null;
    }
    if (!isNonEmptyString(row.sessionId)) {
      return null;
    }
    if (typeof row.updatedAt !== 'number' || !Number.isFinite(row.updatedAt)) {
      return null;
    }
    if (typeof row.running !== 'boolean' || typeof row.blank !== 'boolean'
      || typeof row.agentAvailable !== 'boolean') {
      return null;
    }
    const projections: SessionProjectionHintsDto | undefined = row.projections;
    let title: string = '';
    let lastPromptAt: number | null = null;
    let projectionsKind: string = '';
    if (projections !== undefined && projections !== null && typeof projections === 'object') {
      projectionsKind = typeof projections.kind === 'string' ? projections.kind : '';
      const values: SessionProjectionValuesDto | undefined = projections.values;
      if (values !== undefined && values !== null && typeof values === 'object') {
        if (typeof values.title === 'string') {
          title = values.title;
        }
        const metadata: SessionListMetadataDto | undefined = values.sessionListMetadata;
        if (metadata !== undefined && metadata !== null && typeof metadata === 'object'
          && typeof metadata.lastPromptAt === 'number') {
          lastPromptAt = metadata.lastPromptAt;
        }
      }
    }
    items.push({
      sessionId: row.sessionId,
      updatedAt: row.updatedAt,
      running: row.running,
      blank: row.blank,
      agentAvailable: row.agentAvailable,
      cwd: typeof row.cwd === 'string' ? row.cwd : '',
      parentSessionId: typeof row.parentSessionId === 'string' ? row.parentSessionId : '',
      origin: typeof row.origin === 'string' ? row.origin : '',
      title: title,
      lastPromptAt: lastPromptAt,
      projectionsKind: projectionsKind,
      formatStatus: typeof row.formatStatus === 'string' ? row.formatStatus : '',
    });
  }
  return { items: items };
}

/** Number of rows in a validated list result (0 for null). */
export function sessionCountOf(value: SessionListValue | null): number {
  return value === null ? 0 : value.items.length;
}
