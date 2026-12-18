/**
 * P2-04d: pure helpers for the Host-capability Agent Preset picker.
 *
 * Data comes from two read-only/one write Host RPCs:
 *   - agentPresets/list: { presets: [{ id, order, isDefault, name?, description?, broken? }] }.
 *   - session/projections: values.agentPreset (recorded id or null) and
 *     values.agentPresetSelectable (false once the first turn started).
 *   - agentPresets/select: { agentId: sessionId, agentPreset: id } -> committed id.
 *
 * This module never touches credentials, transport, storage or the page. It
 * validates/normalizes wire DTOs and builds the exact request shape. A preset
 * is session-level and locked by the Host once the session has started; the
 * picker never invents a name the roster did not publish (the id is the label
 * fallback) and never offers a write while the projection is unknown/locked.
 */

export const PRESET_ID_MAX_CHARS: number = 120;
export const PRESET_TEXT_MAX_CHARS: number = 300;

export interface PresetRow {
  readonly id: string;
  readonly order: number;
  readonly isDefault: boolean;
  readonly name: string;
  readonly description: string;
  readonly broken: string;
}

export interface PresetRoster {
  readonly presets: PresetRow[];
}

export interface PresetStateView {
  /** Recorded session preset; empty when the Host records none (default applies). */
  readonly recorded: string;
  /** Host projection agentPresetSelectable. */
  readonly selectable: boolean;
  /** True only when the projection carried a boolean selectable flag. */
  readonly known: boolean;
}

export interface PresetSelectOption {
  readonly id: string;
  readonly label: string;
  readonly isDefault: boolean;
  readonly isCurrent: boolean;
  readonly broken: string;
}

export interface PresetSelectArgs {
  readonly agentId: string;
  readonly agentPreset: string;
}

interface RawPresetRow {
  readonly id?: Object;
  readonly order?: Object;
  readonly isDefault?: Object;
  readonly name?: Object;
  readonly description?: Object;
  readonly broken?: Object;
}

interface RawPresetRoster {
  readonly presets?: Object;
}

interface RawPresetProjectionValues {
  readonly agentPreset?: Object;
  readonly agentPresetSelectable?: Object;
}

interface RawPresetProjectionValue {
  readonly values?: Object;
}

function isRecord(value: Object | null | undefined): boolean {
  return value !== null && value !== undefined && typeof value === 'object';
}

function cleanText(value: Object | null | undefined, maxChars: number): string {
  if (typeof value !== 'string') {
    return '';
  }
  const text: string = (value as string).trim();
  if (text.length === 0) {
    return '';
  }
  return text.length > maxChars ? text.substring(0, maxChars) : text;
}

/** Identifiers must fit as-is; an overlong id is rejected rather than truncated. */
function cleanId(value: Object | null | undefined, maxChars: number): string {
  if (typeof value !== 'string') {
    return '';
  }
  const text: string = (value as string).trim();
  if (text.length === 0 || text.length > maxChars) {
    return '';
  }
  return text;
}

export function emptyPresetRoster(): PresetRoster {
  return { presets: [] };
}

export function emptyPresetState(): PresetStateView {
  return { recorded: '', selectable: false, known: false };
}

/**
 * Validate and normalize agentPresets/list. Returns null only for a malformed
 * top-level payload (not an object, or presets is not an array). Invalid or
 * duplicate rows are skipped; an empty but valid roster is accepted (the UI
 * then explains that the deployment has no presets). Rows are ordered by the
 * Host-provided `order`, stable for ties, so the UI never reshuffles names.
 */
export function parsePresetRoster(raw: Object | null | undefined): PresetRoster | null {
  if (!isRecord(raw)) {
    return null;
  }
  const dto: RawPresetRoster = raw as RawPresetRoster;
  if (!Array.isArray(dto.presets)) {
    return null;
  }
  const list: Object[] = dto.presets as Object[];
  const rows: PresetRow[] = [];
  for (let i: number = 0; i < list.length; i++) {
    if (!isRecord(list[i])) {
      continue;
    }
    const item: RawPresetRow = list[i] as RawPresetRow;
    const id: string = cleanId(item.id, PRESET_ID_MAX_CHARS);
    if (id.length === 0) {
      continue;
    }
    let duplicate: boolean = false;
    for (let k: number = 0; k < rows.length; k++) {
      if (rows[k].id === id) {
        duplicate = true;
        break;
      }
    }
    if (duplicate) {
      continue;
    }
    let order: number = i + 1;
    if (typeof item.order === 'number' && Number.isFinite(item.order as number)) {
      order = item.order as number;
    }
    const name: string = cleanText(item.name, PRESET_ID_MAX_CHARS);
    const description: string = cleanText(item.description, PRESET_TEXT_MAX_CHARS);
    const broken: string = cleanText(item.broken, PRESET_TEXT_MAX_CHARS);
    const row: PresetRow = {
      id: id,
      order: order,
      isDefault: item.isDefault === true,
      name: name,
      description: description,
      broken: broken,
    };
    // Stable insertion by order: equal orders keep the roster's response order.
    let at: number = rows.length;
    for (let k: number = 0; k < rows.length; k++) {
      if (rows[k].order > order) {
        at = k;
        break;
      }
    }
    rows.splice(at, 0, row);
  }
  return { presets: rows };
}

/**
 * Parse the session/projections value for agentPreset and
 * agentPresetSelectable. A valid boolean selectable flag marks the state as
 * known; without it the picker stays read-only (never writes on unknown state).
 * `agentPreset: null` / absent means no recorded preset (default applies).
 */
export function parsePresetStateProjection(raw: Object | null | undefined): PresetStateView {
  if (!isRecord(raw)) {
    return emptyPresetState();
  }
  const envelope: RawPresetProjectionValue = raw as RawPresetProjectionValue;
  if (!isRecord(envelope.values)) {
    return emptyPresetState();
  }
  const values: RawPresetProjectionValues = envelope.values as RawPresetProjectionValues;
  if (typeof values.agentPresetSelectable !== 'boolean') {
    return emptyPresetState();
  }
  let recorded: string = '';
  if (values.agentPreset !== undefined && values.agentPreset !== null) {
    if (typeof values.agentPreset !== 'string') {
      return emptyPresetState();
    }
    recorded = cleanId(values.agentPreset, PRESET_ID_MAX_CHARS);
    if (recorded.length === 0) {
      return emptyPresetState();
    }
  }
  return {
    recorded: recorded,
    selectable: values.agentPresetSelectable as boolean,
    known: true,
  };
}

/** First row marked isDefault; otherwise the first row; empty roster -> ''. */
export function defaultPresetId(roster: PresetRoster): string {
  for (let i: number = 0; i < roster.presets.length; i++) {
    if (roster.presets[i].isDefault) {
      return roster.presets[i].id;
    }
  }
  return roster.presets.length > 0 ? roster.presets[0].id : '';
}

/** Recorded session preset, or the roster default when the session records none. */
export function effectivePresetId(view: PresetStateView, roster: PresetRoster): string {
  return view.recorded.length > 0 ? view.recorded : defaultPresetId(roster);
}

export function findPresetRow(roster: PresetRoster, id: string): PresetRow | null {
  for (let i: number = 0; i < roster.presets.length; i++) {
    if (roster.presets[i].id === id) {
      return roster.presets[i];
    }
  }
  return null;
}

/** Display label: Host name when published, otherwise the stable id. */
export function presetLabel(id: string, roster: PresetRoster): string {
  if (id.length === 0) {
    return '选择 Preset';
  }
  const row: PresetRow | null = findPresetRow(roster, id);
  if (row !== null && row.name.length > 0) {
    return row.name;
  }
  return id;
}

/** One option row; Host provided no names in the verified roster, so id shows. */
export function presetSelectOptions(roster: PresetRoster, view: PresetStateView): PresetSelectOption[] {
  const current: string = effectivePresetId(view, roster);
  const options: PresetSelectOption[] = [];
  for (let i: number = 0; i < roster.presets.length; i++) {
    const row: PresetRow = roster.presets[i];
    options.push({
      id: row.id,
      label: row.name.length > 0 ? row.name : row.id,
      isDefault: row.isDefault,
      isCurrent: row.id === current,
      broken: row.broken,
    });
  }
  return options;
}

export function findPresetOption(options: PresetSelectOption[], id: string): PresetSelectOption | null {
  for (let i: number = 0; i < options.length; i++) {
    if (options[i].id === id) {
      return options[i];
    }
  }
  return null;
}

/**
 * Whether one row must be non-actionable: unknown state, Host-locked session,
 * broken preset, or already the effective selection. The page additionally
 * blocks all rows while a single select is in flight.
 */
export function presetOptionDisabled(view: PresetStateView, option: PresetSelectOption): boolean {
  return !view.known || !view.selectable || option.broken.length > 0 || option.isCurrent;
}

/** Lock/availability explanation for the picker header. */
export function presetLockText(view: PresetStateView): string {
  if (!view.known) {
    return 'Preset 状态未知：仅可查看，不可切换';
  }
  if (view.selectable) {
    return '可切换：会话尚未开始首轮';
  }
  return '已锁定：会话已开始首轮（Host agent-preset/locked）';
}

/** Secondary line for one row; discloses default/broken state from the Host. */
export function presetRowDetail(row: PresetRow): string {
  let detail: string = row.id;
  if (row.isDefault) {
    detail += ' · 默认';
  }
  if (row.broken.length > 0) {
    detail += ' · 不可用：' + row.broken;
  }
  return detail;
}

export function presetStateValueText(view: PresetStateView, roster: PresetRoster): string {
  if (!view.known) {
    return '未读到 Preset 状态';
  }
  const current: string = presetLabel(effectivePresetId(view, roster), roster);
  const source: string = view.recorded.length > 0 ? '会话记录' : '目录默认';
  return current + '（' + source + '；' + (view.selectable ? '可切换' : '已锁定') + '）';
}

/**
 * Build the exact agentPresets/select args. The Host's selected-scope method
 * takes the Agent wire lookup as `agentId` (the session id) and the preset id
 * as `agentPreset`. Invalid/blank input yields null (the caller must not send).
 */
export function buildSelectPresetArgs(sessionId: string, presetId: string): PresetSelectArgs | null {
  const sid: string = cleanId(sessionId, 200);
  const pid: string = cleanId(presetId, PRESET_ID_MAX_CHARS);
  if (sid.length === 0 || pid.length === 0) {
    return null;
  }
  return { agentId: sid, agentPreset: pid };
}

/** agentPresets/select returns the committed preset id as a string. */
export function parseSelectPresetValue(raw: Object | null | undefined): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const id: string = cleanId(raw, PRESET_ID_MAX_CHARS);
  return id.length > 0 ? id : null;
}
