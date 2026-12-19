import { shareableWatchlistUrl } from './watchlist-share';
export const CO_WATCH_SAMPLE_EVENT = 'room:co_watch_sample';
export const CO_WATCH_MIN_SITE_ROOMS = 3;
export const RESOURCE_DISCOVERY_WINDOW_DAYS = 7;
export const RANKING_PLATFORM_GROUPS = ['pc', 'android', 'ios'];
export function normalizeRankingPlatformGroup(value) {
    if (typeof value !== 'string')
        return null;
    const lower = value.trim().toLowerCase();
    if (lower === 'pc' || lower === 'web' || lower === 'desktop')
        return 'pc';
    if (lower === 'android')
        return 'android';
    if (lower === 'ios')
        return 'ios';
    return null;
}
export const RESOURCE_REPORT_REASONS = ['色情低俗', '广告或可疑跳转', '链接失效', '其他问题'];
export function resourceDomain(url) {
    return url.hostname.toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
}
export function domainMatches(domain, parent) {
    return domain === parent || domain.endsWith('.' + parent);
}
export function coWatchMediaContext(url, mediaId) {
    return JSON.stringify([url, mediaId ?? null]);
}
function cleanText(value, max) {
    if (typeof value !== 'string')
        return '';
    return Array.from(value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()).slice(0, max).join('');
}
export function readResourceSubmission(input) {
    if (!input || typeof input !== 'object')
        return null;
    const { title: rawTitle, note: rawNote, url: rawUrl, kind } = input;
    const title = cleanText(rawTitle, 60);
    const note = cleanText(rawNote, 140);
    const prepared = shareableWatchlistUrl(typeof rawUrl === 'string' ? rawUrl.trim() : rawUrl);
    if (!title || !prepared || (kind !== 'website' && kind !== 'video'))
        return null;
    const url = new URL(prepared);
    const domain = resourceDomain(url);
    if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(domain) || /^\d+(\.\d+){3}$/.test(domain))
        return null;
    return { title, note, kind, url: url.href, domain };
}
//# sourceMappingURL=resource-discovery.js.map