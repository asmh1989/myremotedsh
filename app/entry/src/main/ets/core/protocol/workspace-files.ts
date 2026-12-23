/**
 * Read-only view model for DSH's workspaceFiles/list and workspaceFiles/read
 * RPCs. The right-pane file browser never writes, creates or deletes files.
 *
 * Wire args carry the Session identity directly as workspaceFileScopeId (the
 * gateway lookup field); paths are relative to that Session's workspace root,
 * with "." listing the root and "/" joining children.
 */

export interface WorkspaceFileEntry {
  readonly name: string;
  readonly type: string; // file | directory | other
  readonly size: number;
}

export interface WorkspaceFileList {
  readonly path: string;
  readonly entries: WorkspaceFileEntry[];
  readonly truncated: boolean;
}

export interface WorkspaceFileText {
  readonly offset: number;
  readonly text: string;
  readonly lines: number;
  readonly eof: boolean;
  readonly absolutePath: string;
  readonly version: string;
  readonly bytes: number;
}

export interface WorkspaceFilesListArgs {
  readonly workspaceFileScopeId: string;
  readonly path: string;
}

export interface WorkspaceFileRange {
  readonly offset: number;
  readonly limit: number;
}

export interface WorkspaceFilesReadArgs {
  readonly workspaceFileScopeId: string;
  readonly path: string;
  readonly range: WorkspaceFileRange;
}

interface WorkspaceFileEntryDto {
  name?: string;
  type?: string;
  size?: number;
}

interface WorkspaceFileListDto {
  path?: string;
  entries?: WorkspaceFileEntryDto[];
  truncated?: boolean;
}

interface WorkspaceFileTextDto {
  offset?: number;
  text?: string;
  lines?: number;
  eof?: boolean;
  absolutePath?: string;
  version?: string;
  bytes?: number;
}

export function parseWorkspaceFileList(raw: Object | null): WorkspaceFileList | null {
  if (raw === null || typeof raw !== 'object') {
    return null;
  }
  const dto: WorkspaceFileListDto = raw as WorkspaceFileListDto;
  if (!Array.isArray(dto.entries) || typeof dto.path !== 'string' || typeof dto.truncated !== 'boolean') {
    return null;
  }
  const entries: WorkspaceFileEntry[] = [];
  const rows: WorkspaceFileEntryDto[] = dto.entries;
  for (let index = 0; index < rows.length; index++) {
    const row: WorkspaceFileEntryDto = rows[index];
    if (row === null || typeof row !== 'object' || typeof row.name !== 'string' || row.name.length === 0
      || typeof row.type !== 'string') {
      continue;
    }
    const type: string = row.type === 'directory' ? 'directory' : (row.type === 'file' ? 'file' : 'other');
    entries.push({
      name: row.name,
      type: type,
      size: typeof row.size === 'number' && Number.isFinite(row.size) && row.size >= 0 ? row.size : 0,
    });
  }
  // DSH Web shows directories before files, each group in stable name order.
  entries.sort((left: WorkspaceFileEntry, right: WorkspaceFileEntry) => {
    const leftDir: number = left.type === 'directory' ? 0 : 1;
    const rightDir: number = right.type === 'directory' ? 0 : 1;
    if (leftDir !== rightDir) {
      return leftDir - rightDir;
    }
    const l: string = left.name.toLowerCase();
    const r: string = right.name.toLowerCase();
    return l < r ? -1 : l > r ? 1 : 0;
  });
  return { path: dto.path, entries: entries, truncated: dto.truncated };
}

export function parseWorkspaceFileText(raw: Object | null): WorkspaceFileText | null {
  if (raw === null || typeof raw !== 'object') {
    return null;
  }
  const dto: WorkspaceFileTextDto = raw as WorkspaceFileTextDto;
  if (typeof dto.offset !== 'number' || typeof dto.text !== 'string' || typeof dto.lines !== 'number'
    || typeof dto.eof !== 'boolean' || typeof dto.absolutePath !== 'string' || typeof dto.version !== 'string') {
    return null;
  }
  return {
    offset: dto.offset,
    text: dto.text,
    lines: dto.lines,
    eof: dto.eof,
    absolutePath: dto.absolutePath,
    version: dto.version,
    bytes: typeof dto.bytes === 'number' && Number.isFinite(dto.bytes) ? dto.bytes : 0,
  };
}

export function workspaceFileSizeLabel(bytes: number): string {
  if (bytes <= 0) {
    return '';
  }
  if (bytes < 1024) {
    return String(bytes) + ' B';
  }
  if (bytes < 1024 * 1024) {
    return (bytes / 1024).toFixed(bytes < 10240 ? 1 : 0) + ' KB';
  }
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

/**
 * Whether the right-pane preview can use the native Markdown reader for this
 * workspace path. Only the extension matters; callers still require the
 * complete file to have loaded before rendering Markdown.
 */
export function isMarkdownPreviewPath(path: string): boolean {
  const lower: string = path.toLowerCase();
  return lower.endsWith('.md') || lower.endsWith('.markdown') || lower.endsWith('.mdown')
    || lower.endsWith('.mkd');
}

export function workspaceParentPath(path: string): string {
  if (path.length === 0) {
    return '';
  }
  const slash: number = path.lastIndexOf('/');
  return slash < 0 ? '' : path.substring(0, slash);
}

export function workspaceChildPath(base: string, name: string): string {
  return base.length === 0 ? name : base + '/' + name;
}
