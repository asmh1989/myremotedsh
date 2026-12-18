/**
 * P2-04c: pure helpers for the Host-capability model + reasoning picker.
 *
 * Data comes from two read-only/one write Host RPCs:
 *   - models/catalog: provider groups, model ids/names and reasoning efforts.
 *   - session/projections: values.modelSelection { lastUsed, next } view.
 *   - session/selectModel: records a session-level selection (and the Host may
 *     also persist it as the default in the background).
 *
 * This module never touches credentials, transport, storage or the page. It
 * only validates/normalizes wire DTOs and builds the exact request shape.
 */

export const MODEL_ID_MAX_CHARS: number = 160;

export interface ModelReasoningEffort {
  readonly id: string;
  readonly name: string;
}

export interface ModelEntry {
  readonly id: string;
  readonly name: string;
  readonly efforts: ModelReasoningEffort[];
}

export interface ModelGroup {
  readonly id: string;
  readonly name: string;
  readonly models: ModelEntry[];
}

export interface ModelChoice {
  readonly provider: string;
  readonly model: string;
  /** Empty string means the selection omits reasoningEffort (adapter default). */
  readonly reasoningEffort: string;
}

export interface ModelCatalog {
  readonly hasDefault: boolean;
  readonly defaultChoice: ModelChoice;
  readonly groups: ModelGroup[];
  readonly failures: number;
}

export interface ModelSelectionView {
  readonly lastUsed: ModelChoice | null;
  readonly next: ModelChoice | null;
}

export interface ModelSelectOption {
  readonly key: string;
  readonly provider: string;
  readonly model: string;
  readonly modelName: string;
  readonly reasoningEffort: string;
  readonly reasoningName: string;
  readonly label: string;
}

export interface ModelSelectRequest {
  readonly sessionId: string;
  readonly provider: string;
  readonly model: string;
  readonly reasoningEffort?: string;
}

export interface ModelSelectArgs {
  readonly request: ModelSelectRequest;
}

export interface SessionProjectionsRequest {
  readonly sessionId: string;
}

export interface SessionProjectionsArgs {
  readonly request: SessionProjectionsRequest;
}

interface RawChoice {
  readonly provider?: Object;
  readonly model?: Object;
  readonly reasoningEffort?: Object;
}

interface RawEffort {
  readonly id?: Object;
  readonly name?: Object;
}

interface RawReasoning {
  readonly efforts?: Object;
}

interface RawModel {
  readonly id?: Object;
  readonly name?: Object;
  readonly reasoning?: Object;
}

interface RawGroup {
  readonly id?: Object;
  readonly name?: Object;
  readonly models?: Object;
}

interface RawCatalog {
  readonly default?: Object;
  readonly groups?: Object;
  readonly failures?: Object;
}

interface RawProjectionValues {
  readonly modelSelection?: Object;
}

interface RawProjectionValue {
  readonly values?: Object;
}

interface RawSelection {
  readonly lastUsed?: Object;
  readonly next?: Object;
}

interface RawSelectedValue {
  readonly selected?: Object;
}

export function emptyModelChoice(): ModelChoice {
  return { provider: '', model: '', reasoningEffort: '' };
}

export function emptyModelCatalog(): ModelCatalog {
  return { hasDefault: false, defaultChoice: emptyModelChoice(), groups: [], failures: 0 };
}

export function emptyModelSelection(): ModelSelectionView {
  return { lastUsed: null, next: null };
}

function cleanId(value: Object | null | undefined): string {
  if (typeof value !== 'string') {
    return '';
  }
  const text: string = (value as string).trim();
  if (text.length === 0 || text.length > MODEL_ID_MAX_CHARS) {
    return '';
  }
  return text;
}

function isRecord(value: Object | null | undefined): boolean {
  return value !== null && value !== undefined && typeof value === 'object';
}

/** Parse { provider, model, reasoningEffort? }; absent/blank effort is ''. */
export function parseModelChoice(raw: Object | null | undefined): ModelChoice | null {
  if (!isRecord(raw)) {
    return null;
  }
  const dto: RawChoice = raw as RawChoice;
  const provider: string = cleanId(dto.provider);
  const model: string = cleanId(dto.model);
  if (provider.length === 0 || model.length === 0) {
    return null;
  }
  let effort: string = '';
  if (dto.reasoningEffort !== undefined && dto.reasoningEffort !== null) {
    if (typeof dto.reasoningEffort !== 'string') {
      return null;
    }
    effort = cleanId(dto.reasoningEffort);
    if (effort.length === 0) {
      return null;
    }
  }
  return { provider: provider, model: model, reasoningEffort: effort };
}

function parseEfforts(raw: Object | null | undefined): ModelReasoningEffort[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const efforts: ModelReasoningEffort[] = [];
  const list: Object[] = raw as Object[];
  for (let i: number = 0; i < list.length; i++) {
    if (!isRecord(list[i])) {
      continue;
    }
    const dto: RawEffort = list[i] as RawEffort;
    const id: string = cleanId(dto.id);
    if (id.length === 0) {
      continue;
    }
    let duplicate: boolean = false;
    for (let k: number = 0; k < efforts.length; k++) {
      if (efforts[k].id === id) {
        duplicate = true;
        break;
      }
    }
    if (duplicate) {
      continue;
    }
    const name: string = cleanId(dto.name);
    efforts.push({ id: id, name: name.length > 0 ? name : id });
  }
  return efforts;
}

/**
 * Validate and normalize models/catalog. Returns null for a malformed top-level
 * payload (not an object, or groups is not an array). Invalid groups/models/
 * efforts are skipped; an empty but valid groups array is a valid catalog.
 */
export function parseModelCatalog(raw: Object | null | undefined): ModelCatalog | null {
  if (!isRecord(raw)) {
    return null;
  }
  const dto: RawCatalog = raw as RawCatalog;
  if (!Array.isArray(dto.groups)) {
    return null;
  }
  const groups: ModelGroup[] = [];
  const rawGroups: Object[] = dto.groups as Object[];
  for (let i: number = 0; i < rawGroups.length; i++) {
    if (!isRecord(rawGroups[i])) {
      continue;
    }
    const groupDto: RawGroup = rawGroups[i] as RawGroup;
    const groupId: string = cleanId(groupDto.id);
    if (groupId.length === 0) {
      continue;
    }
    let groupDuplicate: boolean = false;
    for (let g: number = 0; g < groups.length; g++) {
      if (groups[g].id === groupId) {
        groupDuplicate = true;
        break;
      }
    }
    if (groupDuplicate) {
      continue;
    }
    let groupName: string = cleanId(groupDto.name);
    if (groupName.length === 0) {
      groupName = groupId;
    }
    const models: ModelEntry[] = [];
    if (Array.isArray(groupDto.models)) {
      const rawModels: Object[] = groupDto.models as Object[];
      for (let j: number = 0; j < rawModels.length; j++) {
        if (!isRecord(rawModels[j])) {
          continue;
        }
        const modelDto: RawModel = rawModels[j] as RawModel;
        const modelId: string = cleanId(modelDto.id);
        if (modelId.length === 0) {
          continue;
        }
        let modelDuplicate: boolean = false;
        for (let m: number = 0; m < models.length; m++) {
          if (models[m].id === modelId) {
            modelDuplicate = true;
            break;
          }
        }
        if (modelDuplicate) {
          continue;
        }
        let modelName: string = cleanId(modelDto.name);
        if (modelName.length === 0) {
          modelName = modelId;
        }
        let efforts: ModelReasoningEffort[] = [];
        if (isRecord(modelDto.reasoning)) {
          const reasoning: RawReasoning = modelDto.reasoning as RawReasoning;
          efforts = parseEfforts(reasoning.efforts);
        }
        models.push({ id: modelId, name: modelName, efforts: efforts });
      }
    }
    groups.push({ id: groupId, name: groupName, models: models });
  }
  let failures: number = 0;
  if (typeof dto.failures === 'number' && isFinite(dto.failures as number)
    && (dto.failures as number) >= 0) {
    failures = Math.floor(dto.failures as number);
  }
  const defaultChoice: ModelChoice | null = parseModelChoice(dto.default);
  return {
    hasDefault: defaultChoice !== null,
    defaultChoice: defaultChoice === null ? emptyModelChoice() : defaultChoice,
    groups: groups,
    failures: failures,
  };
}

/** Read values.modelSelection from a session/projections value (fail-open to empty). */
export function parseModelSelectionProjection(raw: Object | null | undefined): ModelSelectionView {
  if (!isRecord(raw)) {
    return emptyModelSelection();
  }
  const top: RawProjectionValue = raw as RawProjectionValue;
  if (!isRecord(top.values)) {
    return emptyModelSelection();
  }
  const values: RawProjectionValues = top.values as RawProjectionValues;
  if (!isRecord(values.modelSelection)) {
    return emptyModelSelection();
  }
  const selection: RawSelection = values.modelSelection as RawSelection;
  const lastUsed: ModelChoice | null = parseModelChoice(selection.lastUsed);
  const next: ModelChoice | null = parseModelChoice(selection.next);
  return { lastUsed: lastUsed, next: next };
}

/** next (pending) wins over lastUsed; otherwise the catalog default, or null. */
export function effectiveModelChoice(selection: ModelSelectionView, catalog: ModelCatalog): ModelChoice | null {
  if (selection.next !== null) {
    return selection.next;
  }
  if (selection.lastUsed !== null) {
    return selection.lastUsed;
  }
  if (catalog.hasDefault) {
    return catalog.defaultChoice;
  }
  return null;
}

export function modelOptionKey(provider: string, model: string, reasoningEffort: string): string {
  return provider + '/' + model + '/' + reasoningEffort;
}

export function choiceOptionKey(choice: ModelChoice): string {
  if (choice.provider.length === 0 || choice.model.length === 0) {
    return '';
  }
  return modelOptionKey(choice.provider, choice.model, choice.reasoningEffort);
}

/**
 * Flatten the catalog into selectable rows: for a model with reasoning efforts,
 * a "默认" row (omits reasoningEffort) followed by one row per effort; for a
 * model without efforts, a single "默认" row.
 */
export function modelSelectOptions(catalog: ModelCatalog): ModelSelectOption[] {
  const options: ModelSelectOption[] = [];
  for (let g: number = 0; g < catalog.groups.length; g++) {
    const group: ModelGroup = catalog.groups[g];
    for (let m: number = 0; m < group.models.length; m++) {
      const model: ModelEntry = group.models[m];
      const baseKey: string = modelOptionKey(group.id, model.id, '');
      let duplicate: boolean = false;
      for (let o: number = 0; o < options.length; o++) {
        if (options[o].key === baseKey) {
          duplicate = true;
          break;
        }
      }
      if (!duplicate) {
        options.push({
          key: baseKey,
          provider: group.id,
          model: model.id,
          modelName: model.name,
          reasoningEffort: '',
          reasoningName: '默认',
          label: model.name + ' · 默认',
        });
      }
      for (let e: number = 0; e < model.efforts.length; e++) {
        const effort: ModelReasoningEffort = model.efforts[e];
        const key: string = modelOptionKey(group.id, model.id, effort.id);
        let effortDuplicate: boolean = false;
        for (let o2: number = 0; o2 < options.length; o2++) {
          if (options[o2].key === key) {
            effortDuplicate = true;
            break;
          }
        }
        if (effortDuplicate) {
          continue;
        }
        options.push({
          key: key,
          provider: group.id,
          model: model.id,
          modelName: model.name,
          reasoningEffort: effort.id,
          reasoningName: effort.name,
          label: model.name + ' · ' + effort.name,
        });
      }
    }
  }
  return options;
}

/** Key of the option that should be highlighted (pending > used > default). */
export function activeModelOptionKey(catalog: ModelCatalog, selection: ModelSelectionView): string {
  const active: ModelChoice | null = effectiveModelChoice(selection, catalog);
  if (active === null) {
    return '';
  }
  return choiceOptionKey(active);
}

/** Stable display label, e.g. "vigo-dsv41-flash · High"; unknown ids fall back to ids. */
export function modelChoiceLabel(choice: ModelChoice | null, catalog: ModelCatalog): string {
  if (choice === null || choice.provider.length === 0 || choice.model.length === 0) {
    return '选择模型';
  }
  let modelName: string = choice.model;
  let effortName: string = choice.reasoningEffort.length === 0 ? '默认' : choice.reasoningEffort;
  for (let g: number = 0; g < catalog.groups.length; g++) {
    const group: ModelGroup = catalog.groups[g];
    if (group.id !== choice.provider) {
      continue;
    }
    for (let m: number = 0; m < group.models.length; m++) {
      const model: ModelEntry = group.models[m];
      if (model.id !== choice.model) {
        continue;
      }
      modelName = model.name;
      if (choice.reasoningEffort.length > 0) {
        for (let e: number = 0; e < model.efforts.length; e++) {
          if (model.efforts[e].id === choice.reasoningEffort) {
            effortName = model.efforts[e].name;
            break;
          }
        }
      }
      break;
    }
    break;
  }
  return modelName + ' · ' + effortName;
}

/**
 * Exact session/selectModel args. reasoningEffort is omitted when the option is
 * the "默认" row. Returns null for blank session/provider/model ids.
 */
export function buildSelectModelArgs(sessionId: string, option: ModelSelectOption): ModelSelectArgs | null {
  const sid: string = sessionId.trim();
  if (sid.length === 0 || sid.length > 400
    || option.provider.length === 0 || option.model.length === 0) {
    return null;
  }
  if (option.reasoningEffort.length > 0) {
    return {
      request: {
        sessionId: sid,
        provider: option.provider,
        model: option.model,
        reasoningEffort: option.reasoningEffort,
      },
    };
  }
  return { request: { sessionId: sid, provider: option.provider, model: option.model } };
}

/** Read the normalized selection from `{ selected }` returned by session/selectModel. */
export function parseSelectModelValue(raw: Object | null | undefined): ModelChoice | null {
  if (!isRecord(raw)) {
    return null;
  }
  const dto: RawSelectedValue = raw as RawSelectedValue;
  return parseModelChoice(dto.selected);
}

export function findModelOption(options: ModelSelectOption[], key: string): ModelSelectOption | null {
  for (let i: number = 0; i < options.length; i++) {
    if (options[i].key === key) {
      return options[i];
    }
  }
  return null;
}
