/** Human-friendly formatting shared by native screens. */

export function relativeTimeLabel(timestamp: number, now: number = Date.now()): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) {
    return '';
  }
  const diff: number = Math.max(0, now - timestamp);
  const minute: number = 60 * 1000;
  const hour: number = 60 * minute;
  const day: number = 24 * hour;
  if (diff < minute) {
    return '刚刚';
  }
  if (diff < hour) {
    return `${Math.floor(diff / minute)} 分钟前`;
  }
  if (diff < day) {
    return `${Math.floor(diff / hour)} 小时前`;
  }
  if (diff < day * 2) {
    return '昨天';
  }
  if (diff < day * 7) {
    return `${Math.floor(diff / day)} 天前`;
  }
  const date = new Date(timestamp);
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日`;
}

export function hostPortOfAuthority(authority: string): string {
  return authority.length > 0 ? authority : '';
}
