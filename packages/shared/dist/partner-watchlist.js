import { shareableWatchlistUrl } from './watchlist-share';
export const PARTNER_WATCHLIST_UPDATE_EVENT = 'partner:watchlist_update';
export const ROOM_WATCHLIST_SHOWCASE_EVENT = 'room:watchlist_showcase';
export const ROOM_WATCHLIST_WANT_EVENT = 'room:watchlist_want';
export const PARTNER_WATCHLIST_MAX_ITEMS = 120;
export const ROOM_WATCHLIST_SHOWCASE_MAX_ITEMS = 40;
export const WATCHLIST_TITLE_MAX_LENGTH = 80;
export const WATCHLIST_LIST_NAME_MAX_LENGTH = 30;
export const WATCHLIST_EPISODE_MAX_LENGTH = 40;
function cleanText(raw, max) {
    if (typeof raw !== 'string')
        return '';
    return Array.from(raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, max).join('');
}
export function partnerWatchlistMediaKey(url, contentId) {
    const safeUrl = shareableWatchlistUrl(url);
    if (!safeUrl)
        return null;
    try {
        const parsed = new URL(safeUrl);
        const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
        const cleanContentId = cleanText(contentId, 80);
        if (cleanContentId)
            return `cid:${host}:${cleanContentId}`;
        parsed.hash = '';
        return `url:${host}${parsed.pathname}${parsed.search}`.slice(0, 480);
    }
    catch {
        return null;
    }
}
export function sanitizeRoomWatchlistShowcaseItem(raw) {
    if (!raw || typeof raw !== 'object')
        return null;
    const input = raw;
    const url = shareableWatchlistUrl(typeof input.url === 'string' ? input.url.trim() : null);
    if (!url)
        return null;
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
//# sourceMappingURL=partner-watchlist.js.map