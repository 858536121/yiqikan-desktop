import { shareableWatchlistUrl } from './watchlist-share';

export const PARTNER_WATCHLIST_UPDATE_EVENT = 'partner:watchlist_update';
export const ROOM_WATCHLIST_SHOWCASE_EVENT = 'room:watchlist_showcase';
export const ROOM_WATCHLIST_WANT_EVENT = 'room:watchlist_want';

export const PARTNER_WATCHLIST_MAX_ITEMS = 120;
export const ROOM_WATCHLIST_SHOWCASE_MAX_ITEMS = 40;
export const WATCHLIST_TITLE_MAX_LENGTH = 80;
export const WATCHLIST_LIST_NAME_MAX_LENGTH = 30;
export const WATCHLIST_EPISODE_MAX_LENGTH = 40;

export interface PartnerWatchlistItem {
  id: string;
  relationId: string;
  url: string;
  episodeUrl?: string;
  episode?: string;
  contentId?: string;
  title: string;
  currentTime: number;
  duration: number;
  finished: boolean;
  watchedAt: number;
  addedByAccountId: string;
  addedByNickname: string;
  createdAt: number;
  updatedAt: number;
}

export interface PartnerWatchlistSnapshot {
  relationId: string | null;
  partnerNickname: string | null;
  items: PartnerWatchlistItem[];
  updatedAt: number;
}

export type PartnerWatchlistUpdateAction = 'added' | 'removed' | 'updated';

export interface PartnerWatchlistUpdatePayload {
  relationId: string;
  action: PartnerWatchlistUpdateAction;
  actorNickname: string;
  itemTitle?: string;
  items: PartnerWatchlistItem[];
  updatedAt: number;
}

export interface RoomWatchlistShowcaseItem {
  id: string;
  title: string;
  url: string;
  episodeUrl?: string;
  episode?: string;
  contentId?: string;
  progressText?: string;
}

export interface RoomWatchlistShowcasePayload {
  roomId: string;
  listName: string;
  isShared: boolean;
  items: RoomWatchlistShowcaseItem[];
}

export interface RoomWatchlistWantPayload {
  roomId: string;
  item: RoomWatchlistShowcaseItem;
}

export interface RoomWatchlistShowcaseBroadcast {
  id: string;
  roomId: string;
  actorId: string;
  actorName: string;
  listName: string;
  isShared: boolean;
  items: RoomWatchlistShowcaseItem[];
  createdAt: number;
}

export interface RoomWatchlistWantBroadcast {
  id: string;
  roomId: string;
  actorId: string;
  actorName: string;
  item: RoomWatchlistShowcaseItem;
  createdAt: number;
}

export interface RoomWatchlistActionResult {
  ok: boolean;
  error?: { code: string; message: string };
}

function cleanText(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return '';
  return Array.from(raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, max).join('');
}

export function partnerWatchlistMediaKey(url: string, contentId?: string | null): string | null {
  const safeUrl = shareableWatchlistUrl(url);
  if (!safeUrl) return null;
  try {
    const parsed = new URL(safeUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const cleanContentId = cleanText(contentId, 80);
    if (cleanContentId) return `cid:${host}:${cleanContentId}`;
    parsed.hash = '';
    return `url:${host}${parsed.pathname}${parsed.search}`.slice(0, 480);
  } catch {
    return null;
  }
}

export function sanitizeRoomWatchlistShowcaseItem(raw: unknown): RoomWatchlistShowcaseItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const input = raw as Record<string, unknown>;
  const url = shareableWatchlistUrl(typeof input.url === 'string' ? input.url.trim() : null);
  if (!url) return null;
  const episodeUrl = typeof input.episodeUrl === 'string' && input.episodeUrl.trim()
    ? shareableWatchlistUrl(input.episodeUrl.trim()) ?? undefined
    : undefined;
  const title = cleanText(input.title, WATCHLIST_TITLE_MAX_LENGTH) || new URL(url).hostname.replace(/^www\./, '');
  const id = cleanText(input.id, 80) || url.slice(0, 80);
  const episode = cleanText(input.episode, WATCHLIST_EPISODE_MAX_LENGTH) || undefined;
  const contentId = cleanText(input.contentId, 80) || undefined;
  const progressText = cleanText(input.progressText, 40) || undefined;
  return {
    id,
    title,
    url,
    ...(episodeUrl ? { episodeUrl } : {}),
    ...(episode ? { episode } : {}),
    ...(contentId ? { contentId } : {}),
    ...(progressText ? { progressText } : {}),
  };
}
