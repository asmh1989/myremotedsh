/**
 * P1-03g: pure, credential-free view model for the read-only connection
 * details sheet. All values come from state already held by the page; nothing
 * here calls the network, reads the credential store or formats secrets.
 */

export interface ConnectionDetailInput {
  readonly origin: string;
  readonly authority: string;
  readonly phase: string;
  readonly generation: number;
  readonly listLoaded: boolean;
  readonly listLoading: boolean;
  readonly listError: string;
  readonly sessionCount: number;
  readonly listFetchedAt: number;
  readonly listElapsedMs: number;
  readonly listVersion: number;
  readonly wsFollowState: string;
  readonly projectCount: number;
  readonly archivedCount: number;
  readonly pinnedCount: number;
  readonly wsTreeRev: number;
}

export interface ConnectionDetailView {
  readonly originText: string;
  readonly authorityText: string;
  readonly statusLabel: string;
  readonly statusDetail: string;
  readonly listLabel: string;
  readonly listDetail: string;
  readonly projectLabel: string;
  readonly projectDetail: string;
  readonly projectNote: string;
  readonly refreshLabel: string;
  readonly canRefresh: boolean;
  readonly hasListError: boolean;
  readonly footNote: string;
}

/**
 * Show only scheme + host[:port] + path for an origin-like value. Userinfo,
 * query and fragment are stripped so a token accidentally present in a URL is
 * never echoed into connection details. Non-URL values keep their text minus
 * query/fragment.
 */
export function sanitizeOriginForDisplay(raw: string): string {
  const trimmed: string = raw.trim();
  if (trimmed.length === 0) {
    return '';
  }
  const match: RegExpExecArray | null = /^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)([^/?#]*)(.*)$/.exec(trimmed);
  if (match === null) {
    let plain: string = trimmed.split('?')[0].split('#')[0];
    const at: number = plain.lastIndexOf('@');
    if (at >= 0) {
      plain = plain.slice(at + 1);
    }
    return plain;
  }
  let authority: string = match[2];
  const at: number = authority.lastIndexOf('@');
  if (at >= 0) {
    authority = authority.slice(at + 1);
  }
  let path: string = match[3];
  const query: number = path.indexOf('?');
  if (query >= 0) {
    path = path.slice(0, query);
  }
  const hash: number = path.indexOf('#');
  if (hash >= 0) {
    path = path.slice(0, hash);
  }
  return match[1] + authority + path;
}

/** Local wall-clock label used only in the details sheet (e.g. 12-18 23:13). */
export function formatConnectionClock(ms: number): string {
  if (ms <= 0) {
    return '—';
  }
  const date: Date = new Date(ms);
  const pad = (value: number): string => (value < 10 ? '0' + String(value) : String(value));
  return pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

function phaseStatusLabel(phase: string): string {
  if (phase === 'ready') {
    return '已连通';
  }
  if (phase === 'probing') {
    return '正在校验…';
  }
  if (phase === 'unauthorized') {
    return '需要重新配对';
  }
  if (phase === 'forbidden') {
    return '访问被拒绝';
  }
  if (phase === 'network-error') {
    return '网络不可达';
  }
  if (phase === 'server-error') {
    return '服务暂时不可用';
  }
  if (phase === 'protocol-error') {
    return '协议异常';
  }
  if (phase === 'idle') {
    return '尚未校验';
  }
  return '链路异常';
}

export function buildConnectionDetail(input: ConnectionDetailInput): ConnectionDetailView {
  const originText: string = sanitizeOriginForDisplay(input.origin).length > 0
    ? sanitizeOriginForDisplay(input.origin) : '未记录';
  const authorityText: string = sanitizeOriginForDisplay(input.authority).length > 0
    ? sanitizeOriginForDisplay(input.authority) : '未记录';
  const statusLabel: string = phaseStatusLabel(input.phase);
  const statusDetail: string = input.phase === 'ready'
    ? `只读链路可用 · 连接代次 #${input.generation}`
    : `链路未就绪，刷新按钮禁用 · 连接代次 #${input.generation}`;

  let listLabel: string = '会话：尚未加载';
  if (input.listLoading) {
    listLabel = '会话：正在刷新…';
  } else if (input.listError.length > 0) {
    listLabel = '会话：上次刷新失败';
  } else if (input.listLoaded) {
    listLabel = `会话：已加载 ${input.sessionCount} 条`;
  }
  let listDetail: string = `尚未刷新 · 列表版本 #${input.listVersion}`;
  if (input.listFetchedAt > 0) {
    listDetail = `刷新于 ${formatConnectionClock(input.listFetchedAt)} · ${input.listElapsedMs} ms · 列表版本 #${input.listVersion}`;
  }
  if (input.listLoading) {
    listDetail = `正在刷新（复用既有 session/list 只读调用）· 列表版本 #${input.listVersion}`;
  }

  let projectLabel: string = 'Host 项目基线未启用';
  if (input.wsFollowState === 'ready') {
    projectLabel = 'Host 项目基线已就绪';
  } else if (input.wsFollowState === 'connecting') {
    projectLabel = '正在读取 Host 项目基线…';
  } else if (input.wsFollowState === 'error') {
    projectLabel = 'Host 项目基线读取失败（本机降级显示）';
  }
  const projectDetail: string = `Host 项目 ${input.projectCount} 个 · Host 置顶 ${input.pinnedCount} 个 · 已归档 ${input.archivedCount} 个 · 树版本 #${input.wsTreeRev}`;
  const projectNote: string = input.wsFollowState === 'ready' && input.projectCount === 0
    ? '当前没有 Host 项目；项目树按本机 cwd 降级显示。'
    : '';
  const canRefresh: boolean = input.phase === 'ready' && !input.listLoading;
  return {
    originText: originText,
    authorityText: authorityText,
    statusLabel: statusLabel,
    statusDetail: statusDetail,
    listLabel: listLabel,
    listDetail: listDetail,
    projectLabel: projectLabel,
    projectDetail: projectDetail,
    projectNote: projectNote,
    refreshLabel: '刷新会话列表（只读）',
    canRefresh: canRefresh,
    hasListError: input.listError.length > 0,
    footNote: '只读视图：数据来自当前本机状态，不发起新 RPC；Cookie、配对码、token 与凭据不显示。刷新按钮仅复用既有 session/list 只读调用；项目与归档状态来自 workspace/follow 基线。',
  };
}
