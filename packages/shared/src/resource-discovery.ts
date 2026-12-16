import { shareableWatchlistUrl } from './watchlist-share';

export const CO_WATCH_SAMPLE_EVENT = 'room:co_watch_sample';
export const CO_WATCH_MIN_SITE_ROOMS = 3;
export const RESOURCE_DISCOVERY_WINDOW_DAYS = 7;

export const RANKING_PLATFORM_GROUPS = ['pc', 'android', 'ios'] as const;
export type RankingPlatformGroup = (typeof RANKING_PLATFORM_GROUPS)[number];

export function normalizeRankingPlatformGroup(value: unknown): RankingPlatformGroup | null {
  if (typeof value !== 'string') return null;
  const lower = value.trim().toLowerCase();
  if (lower === 'pc' || lower === 'web' || lower === 'desktop') return 'pc';
  if (lower === 'android') return 'android';
  if (lower === 'ios') return 'ios';
  return null;
}

export type ResourceKind = 'website' | 'video';
export type ResourceStatus = 'published' | 'rejected' | 'removed';
export const RESOURCE_REPORT_REASONS = ['色情低俗', '广告或可疑跳转', '链接失效', '其他问题'] as const;
export type ResourceSubmission = { title: string; url: string; kind: ResourceKind; note: string };
export type PublicResource = { id: string; title: string; kind: ResourceKind; domain: string; note: string };
export type OwnResource = PublicResource & { status: ResourceStatus; reviewNote: string | null };
export type ResourceRank = { id: string; title: string; url: string; position?: number; heat: 'popular' | 'active' };
export type CoWatchSample = { instanceId: string; mediaKey: string; platform?: RankingPlatformGroup };

export function resourceDomain(url: URL): string {
  return url.hostname.toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
}

export function domainMatches(domain: string, parent: string) {
  return domain === parent || domain.endsWith('.' + parent);
}

export function coWatchMediaContext(url: string | null, mediaId?: string) {
  return JSON.stringify([url, mediaId ?? null]);
}

function cleanText(value: unknown, max: number) {
  if (typeof value !== 'string') return '';
  return Array.from(value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()).slice(0, max).join('');
}

export function readResourceSubmission(input: unknown): (ResourceSubmission & { domain: string }) | null {
  if (!input || typeof input !== 'object') return null;
  const { title: rawTitle, note: rawNote, url: rawUrl, kind } = input as Partial<ResourceSubmission>;
  const title = cleanText(rawTitle, 60);
  const note = cleanText(rawNote, 140);
  const prepared = shareableWatchlistUrl(typeof rawUrl === 'string' ? rawUrl.trim() : rawUrl);
  if (!title || !prepared || (kind !== 'website' && kind !== 'video')) return null;
  const url = new URL(prepared);
  const domain = resourceDomain(url);
  if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(domain) || /^\d+(\.\d+){3}$/.test(domain)) return null;
  return { title, note, kind, url: url.href, domain };
}
