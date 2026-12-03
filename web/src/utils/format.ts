import dayjs from 'dayjs';

export function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  return dayjs(value).format('YYYY-MM-DD HH:mm:ss');
}

export function formatDate(value?: string | null): string {
  if (!value) return '—';
  return dayjs(value).format('YYYY-MM-DD');
}

export function fromNow(value?: string | null): string {
  if (!value) return '—';
  const target = dayjs(value);
  const diffMinutes = dayjs().diff(target, 'minute');
  if (diffMinutes < 1) return '刚刚';
  if (diffMinutes < 60) return `${diffMinutes} 分钟前`;
  const hours = Math.floor(diffMinutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} 天前`;
  return target.format('YYYY-MM-DD');
}

export function percent(part: number, total: number): number {
  if (!total) return 0;
  return Math.round((part / total) * 100);
}

export function truncate(value: string, length = 80): string {
  if (!value) return '';
  return value.length <= length ? value : `${value.slice(0, length)}…`;
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  const hours = Math.floor(seconds / 3600);
  return `${hours}h ${Math.floor((seconds % 3600) / 60)}m`;
}
