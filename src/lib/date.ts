/**
 * Date formatting utilities for POST
 */

export function formatDateLocaleString(dateString: string, locale: string = 'es-AR'): string {
  try {
    const date = new Date(dateString);
    return date.toLocaleString(locale, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).replace(/\//g, '-');
  } catch {
    return dateString;
  }
}

export function formatDateTime(date: Date, showSeconds: boolean = true): string {
  const pad = (n: number) => n.toString().padStart(2, '0');
  const h = pad(date.getHours());
  const m = pad(date.getMinutes());
  const s = pad(date.getSeconds());
  return showSeconds ? `${h}:${m}:${s}` : `${h}:${m}`;
}

export function timeAgo(dateString: string): string {
  const now = Date.now();
  const then = new Date(dateString).getTime();
  const diffMs = now - then;
  
  const seconds = Math.floor(diffMs / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  const weeks = Math.floor(days / 7);
  
  if (seconds < 0) return 'Pronto';
  if (seconds < 60) return `Hace ${seconds}s`;
  if (minutes < 60) return `Hace ${minutes}m`;
  if (hours < 24) return `Hace ${hours}h`;
  if (days < 7) return `Hace ${days}d`;
  return `Hace ${weeks}w`;
}

export function isRecent(dateString: string, hoursThreshold: number = 1): boolean {
  const then = new Date(dateString).getTime();
  const now = Date.now();
  const diffHours = (now - then) / (1000 * 60 * 60);
  return diffHours <= hoursThreshold && diffHours >= 0;
}