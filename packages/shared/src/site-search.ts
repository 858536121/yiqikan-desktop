import type { RecommendedSite } from './index';
import { supportsCardEntryRule } from './site-entry';

export type SiteSearchSourceKind = 'template' | 'autofill' | 'engine';

export interface SiteSearchSource {
  id: string;
  name: string;
  color: string;
  kind: SiteSearchSourceKind;
  /** Template URL containing %s (for template and engine modes). */
  templateUrl?: string;
  /** Entry page URL (for autofill mode such as kanju.ai). */
  entryUrl?: string;
  /** Original recommended site URL when derived from recommendSites. */
  siteUrl?: string;
  isDefaultEngine?: boolean;
}

export type SiteSearchTarget =
  | { mode: 'url'; url: string }
  | { mode: 'autofill'; entryUrl: string; siteUrl: string; query: string };

export const MAX_SITE_SEARCH_URL_LENGTH = 512;

export function isValidSiteSearchUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_SITE_SEARCH_URL_LENGTH || !trimmed.includes('%s')) return false;
  try {
    const sample = new URL(trimmed.replace(/%s/g, 'test'));
    return (sample.protocol === 'https:' || sample.protocol === 'http:') && !sample.username && !sample.password;
  } catch {
    return false;
  }
}

export function isKanjuSearchUrl(urlStr: string): boolean {
  if (supportsCardEntryRule(urlStr)) return true;
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'kanju.ai' || host === 'www.kanju.ai' || /^kanju\d{1,6}\.com$/.test(host);
  } catch {
    return false;
  }
}

function normalizeHost(urlStr: string): { host: string; origin: string } | null {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return { host: parsed.hostname.toLowerCase().replace(/^www\./, ''), origin: parsed.origin };
  } catch {
    return null;
  }
}

/**
 * Infers a built-in search capability for well-known sites when admin leaves searchUrl blank.
 * Admin-provided `site.searchUrl` always takes precedence.
 */
export function inferBuiltInSiteSearch(
  urlStr: string,
): { kind: 'template'; templateUrl: string } | { kind: 'autofill'; entryUrl: string } | null {
  if (isKanjuSearchUrl(urlStr)) {
    return { kind: 'autofill', entryUrl: urlStr };
  }
  const info = normalizeHost(urlStr);
  if (!info) return null;
  const { host, origin } = info;
  if (host === 'bilibili.com' || host.endsWith('.bilibili.com')) {
    return { kind: 'template', templateUrl: 'https://search.bilibili.com/all?keyword=%s' };
  }
  if (/^libvio\.[a-z0-9-]+$/i.test(host) || host.includes('libvio.')) {
    return { kind: 'template', templateUrl: `${origin}/search/-------------.html?wd=%s` };
  }
  if (host === 'v.qq.com') {
    return { kind: 'template', templateUrl: 'https://v.qq.com/x/search/?q=%s' };
  }
  if (host === 'mgtv.com' || host.endsWith('.mgtv.com')) {
    return { kind: 'template', templateUrl: 'https://so.mgtv.com/so?k=%s' };
  }
  if (host === 'iqiyi.com' || host.endsWith('.iqiyi.com')) {
    return { kind: 'template', templateUrl: 'https://www.iqiyi.com/search/%s.html' };
  }
  if (host === 'youku.com' || host.endsWith('.youku.com')) {
    return { kind: 'template', templateUrl: 'https://so.youku.com/search_video/q_%s' };
  }
  return null;
}

function shortenSiteLabel(site: Pick<RecommendedSite, 'name' | 'tag'>): string {
  const raw = (site.name || site.tag || '影视')
    .replace(/^[【\[\(（\s]+[^】\]\)）]*[】\]\)）\s]*/g, '')
    .trim() || site.name.trim();
  if (/^哔哩哔哩/i.test(raw)) return 'B站';
  if (/^libvio/i.test(raw)) return 'Libvio';
  return raw.length > 8 ? raw.slice(0, 8) : raw;
}

export function shortenEngineLabel(name: string | undefined, templateUrl: string): string {
  const cleaned = (name || '').trim().replace(/搜索$/u, '').trim();
  if (cleaned) {
    if (/必应|bing/i.test(cleaned)) return '必应';
    return cleaned.length > 8 ? cleaned.slice(0, 8) : cleaned;
  }
  const info = normalizeHost(templateUrl.replace(/%s/g, 'q'));
  if (!info) return '默认';
  if (info.host.includes('baidu.')) return '百度';
  if (info.host.includes('bing.')) return '必应';
  if (info.host.includes('google.')) return 'Google';
  if (info.host.includes('so.com')) return '360';
  if (info.host.includes('yandex.')) return 'Yandex';
  return info.host;
}

export const DEFAULT_ENGINE_SOURCE_ID = 'engine:default';

/**
 * Builds the ordered list of search sources from the active recommendSites
 * plus the fallback search engine (always appended last).
 */
export function buildSiteSearchSources(
  recommendSites: ReadonlyArray<Pick<RecommendedSite, 'name' | 'url' | 'color' | 'tag' | 'searchUrl'>>,
  defaultEngine: { name?: string; templateUrl: string },
): SiteSearchSource[] {
  const sources: SiteSearchSource[] = [];
  const seenIds = new Set<string>();

  for (const site of recommendSites) {
    if (!site || !site.url) continue;
    if (/^(yiqikan|local):\/\//i.test(site.url)) continue;

    const info = normalizeHost(site.url);
    if (!info) continue;

    const explicitTemplate = isValidSiteSearchUrl(site.searchUrl) ? site.searchUrl.trim() : null;
    const inferred = explicitTemplate ? null : inferBuiltInSiteSearch(site.url);
    if (!explicitTemplate && !inferred) continue;

    const id = `site:${info.host}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const name = shortenSiteLabel(site);
    const color = site.color || '#F97316';

    if (explicitTemplate) {
      sources.push({
        id,
        name,
        color,
        kind: 'template',
        templateUrl: explicitTemplate,
        siteUrl: site.url,
      });
    } else if (inferred?.kind === 'autofill') {
      sources.push({
        id,
        name,
        color,
        kind: 'autofill',
        entryUrl: inferred.entryUrl,
        siteUrl: site.url,
      });
    } else if (inferred?.kind === 'template') {
      sources.push({
        id,
        name,
        color,
        kind: 'template',
        templateUrl: inferred.templateUrl,
        siteUrl: site.url,
      });
    }
  }

  const fallbackTemplate = isValidSiteSearchUrl(defaultEngine.templateUrl)
    ? defaultEngine.templateUrl.trim()
    : 'https://www.baidu.com/s?wd=%s';

  sources.push({
    id: DEFAULT_ENGINE_SOURCE_ID,
    name: shortenEngineLabel(defaultEngine.name, fallbackTemplate),
    color: '#3B82F6',
    kind: 'engine',
    templateUrl: fallbackTemplate,
    isDefaultEngine: true,
  });

  return sources;
}

/**
 * Resolves the active search source: remembers user preference if still available,
 * otherwise defaults to the first site source (falling back to the default engine).
 */
export function resolveActiveSearchSource(
  sources: ReadonlyArray<SiteSearchSource>,
  preferredSourceId?: string | null,
): SiteSearchSource {
  if (preferredSourceId) {
    const matched = sources.find(source => source.id === preferredSourceId);
    if (matched) return matched;
  }
  return sources[0] ?? {
    id: DEFAULT_ENGINE_SOURCE_ID,
    name: '百度',
    color: '#3B82F6',
    kind: 'engine',
    templateUrl: 'https://www.baidu.com/s?wd=%s',
    isDefaultEngine: true,
  };
}

export function buildSiteSearchTarget(source: SiteSearchSource, rawQuery: string): SiteSearchTarget {
  const query = rawQuery.trim();
  if (source.kind === 'autofill' && source.entryUrl) {
    return {
      mode: 'autofill',
      entryUrl: source.entryUrl,
      siteUrl: source.siteUrl ?? source.entryUrl,
      query,
    };
  }
  const template = source.templateUrl || 'https://www.baidu.com/s?wd=%s';
  const encoded = encodeURIComponent(query);
  const url = template.includes('%s')
    ? template.replace(/%s/g, encoded)
    : `${template}${encoded}`;
  return { mode: 'url', url };
}
