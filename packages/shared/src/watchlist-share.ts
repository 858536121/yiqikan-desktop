export const WATCHLIST_SHARE_MAX_ITEMS = 12;
export const WATCHLIST_SHARE_BODY_BYTES = 64 * 1024;
export const WATCHLIST_SHARE_TTL_DAYS = 30;
export const WATCHLIST_SHARE_ID = /^[A-Za-z0-9_-]{22}$/;

export type SharedWatchlistItem = { title: string; url: string; episode?: string };
export type SharedWatchlistInput = { name: string; items: SharedWatchlistItem[] };

export function shareableWatchlistUrl(value: unknown) {
  if (typeof value !== 'string' || value.length > 4096 || !/^https?:\/\//i.test(value) || /[\s\\]/.test(value)) return;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    if (url.username || url.password || !host.includes('.') || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return;
    const ip = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(host);
    if (ip) {
      const first = Number(ip[1]), second = Number(ip[2]);
      if ([0, 10, 127].includes(first) || first >= 224 || (first === 169 && second === 254) ||
        (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168) ||
        (first === 100 && second >= 64 && second <= 127)) return;
    }
    return url.href.length <= 4096 ? url.href : undefined;
  } catch { return undefined; }
}

function shareText(value: unknown, max: number) {
  if (typeof value !== 'string') return;
  const normalized = value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  return normalized ? Array.from(normalized).slice(0, max).join('') : undefined;
}

export function readSharedWatchlist(value: unknown): SharedWatchlistInput | null {
  if (!value || typeof value !== 'object') return null;
  const input = value as Partial<SharedWatchlistInput>;
  const name = shareText(input.name, 30);
  if (!name || !Array.isArray(input.items) || !input.items.length || input.items.length > WATCHLIST_SHARE_MAX_ITEMS) return null;
  const items: SharedWatchlistItem[] = [];
  for (const item of input.items) {
    const title = shareText(item?.title, 80);
    const url = shareableWatchlistUrl(item?.url);
    if (!title || !url) return null;
    const episode = shareText(item.episode, 60);
    items.push({ title, url, ...(episode ? { episode } : {}) });
  }
  return { name, items };
}

export function sharedWatchlistIndex(value: string) {
  return /^(?:0|[1-9]\d?)$/.test(value) && Number(value) < WATCHLIST_SHARE_MAX_ITEMS ? Number(value) : undefined;
}

export function readSharedWatchlistIntent(url: string) {
  const match = /^yiqikan:\/\/watchlist\/([A-Za-z0-9_-]{22})\/(\d{1,2})$/i.exec(url);
  if (!match) return null;
  const index = sharedWatchlistIndex(match[2]);
  return index === undefined ? null : { id: match[1], index };
}
