import type { RecommendedSite } from './index';
import { supportsCardEntryRule } from './site-entry';

export type SiteSearchSourceKind = 'template' | 'autofill' | 'engine';

export interface SiteSearchNumericHost {
  prefix: string;
  suffix: string;
  minDigits: number;
  maxDigits: number;
}

export interface SiteSearchAutofill {
  /** Ordered CSS selectors for the visible search input/textarea. */
  inputSelectors: string[];
  /** Optional CSS selector for the submit button. */
  submitSelector?: string;
  /** Optional CSS selectors for blocking modal/reminder close buttons. */
  dismissSelectors?: string[];
  /** Optional exact button innerText strings to click to dismiss blocking modals. */
  dismissTexts?: string[];
  /** Optional extra hostnames allowed when the entry domain redirects. */
  allowedHosts?: string[];
  /** Optional bounded numeric mirror host patterns (e.g. prefix + 1..6 digits + suffix). */
  allowedNumericHosts?: SiteSearchNumericHost[];
}

export const AI_MOVIE_SEARCH_AUTOFILL_PRESET: SiteSearchAutofill = {
  inputSelectors: [
    'textarea[aria-label="影视搜索输入"]',
    'textarea.movie-composer-text-input',
  ],
  submitSelector: 'button[type="submit"]',
  dismissSelectors: ['button[aria-label="关闭回家地址提醒"]'],
  dismissTexts: ['我知道了'],
};

export interface SiteSearchSource {
  id: string;
  name: string;
  color: string;
  kind: SiteSearchSourceKind;
  /** Template URL containing %s (for template and engine modes). */
  templateUrl?: string;
  /** Entry page URL (for autofill mode such as kanju.ai / souju.ai / custom SPA). */
  entryUrl?: string;
  /** Declarative autofill selectors when explicitly configured in admin. */
  autofill?: SiteSearchAutofill;
  /** Original recommended site URL when derived from recommendSites. */
  siteUrl?: string;
  isDefaultEngine?: boolean;
}

export type SiteSearchTarget =
  | { mode: 'url'; url: string }
  | { mode: 'autofill'; entryUrl: string; siteUrl: string; query: string; autofill?: SiteSearchAutofill };

export const MAX_SITE_SEARCH_URL_LENGTH = 512;

const AUTOFILL_ALLOWED_KEYS = new Set([
  'inputSelectors',
  'submitSelector',
  'dismissSelectors',
  'dismissTexts',
  'allowedHosts',
  'allowedNumericHosts',
]);
const AUTOFILL_SELECTOR_TOKEN =
  '(?:[a-zA-Z][a-zA-Z0-9-]*)?(?:[.#][a-zA-Z_][a-zA-Z0-9_-]*|\\[[a-zA-Z_][a-zA-Z0-9_-]*(?:="[^"\'\\\\<>\\u0000-\\u001f]{1,80}")?\\])*';
const AUTOFILL_SELECTOR_REGEX = new RegExp(
  '^' + AUTOFILL_SELECTOR_TOKEN + '(?:(?: +| *> *)' + AUTOFILL_SELECTOR_TOKEN + ')*$',
);
const AUTOFILL_HOST_REGEX = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;

function isValidAutofillSelector(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value.length < 1 || value.length > 200 || value.trim() !== value) return false;
  return AUTOFILL_SELECTOR_REGEX.test(value) && !/(^|[ >])([ >]|$)/.test(value.replace(/ *> */g, '>'));
}

function isValidAutofillHost(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const normalized = value.trim().toLowerCase();
  return normalized.length > 0
    && normalized.length <= 253
    && AUTOFILL_HOST_REGEX.test(normalized)
    && normalized.split('.').every(label => label.length <= 63);
}

function isValidDismissText(value: unknown): value is string {
  return typeof value === 'string'
    && value.length > 0
    && value.length <= 40
    && value.trim() === value
    && !/[<>\u0000-\u001f]/.test(value);
}

function isValidNumericHost(value: unknown): value is SiteSearchNumericHost {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj);
  if (keys.length !== 4 || !keys.every(k => k === 'prefix' || k === 'suffix' || k === 'minDigits' || k === 'maxDigits')) {
    return false;
  }
  return typeof obj.prefix === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(obj.prefix)
    && typeof obj.suffix === 'string' && obj.suffix.length <= 200 && isValidAutofillHost('a.' + obj.suffix)
    && Number.isSafeInteger(obj.minDigits) && (obj.minDigits as number) >= 1 && (obj.minDigits as number) <= 6
    && Number.isSafeInteger(obj.maxDigits) && (obj.maxDigits as number) >= (obj.minDigits as number) && (obj.maxDigits as number) <= 6;
}

export function matchesSiteSearchNumericHost(rawHost: string, pattern: SiteSearchNumericHost): boolean {
  const host = rawHost.toLowerCase();
  const suffix = '.' + pattern.suffix;
  if (!host.startsWith(pattern.prefix) || !host.endsWith(suffix)) return false;
  const digits = host.slice(pattern.prefix.length, -suffix.length);
  return digits.length >= pattern.minDigits && digits.length <= pattern.maxDigits && /^[0-9]+$/.test(digits);
}

function uniqueStrings(list: string[]): string[] {
  return Array.from(new Set(list));
}

export function isValidSiteSearchAutofill(value: unknown): value is SiteSearchAutofill {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (!AUTOFILL_ALLOWED_KEYS.has(key)) return false;
  }
  if (!Array.isArray(obj.inputSelectors) || obj.inputSelectors.length < 1 || obj.inputSelectors.length > 5) return false;
  if (!obj.inputSelectors.every(isValidAutofillSelector)) return false;

  if (obj.submitSelector !== undefined && !isValidAutofillSelector(obj.submitSelector)) return false;

  if (obj.dismissSelectors !== undefined) {
    if (!Array.isArray(obj.dismissSelectors) || obj.dismissSelectors.length > 5
      || !obj.dismissSelectors.every(isValidAutofillSelector)) return false;
  }

  if (obj.dismissTexts !== undefined) {
    if (!Array.isArray(obj.dismissTexts) || obj.dismissTexts.length > 5
      || !obj.dismissTexts.every(isValidDismissText)) return false;
  }

  if (obj.allowedHosts !== undefined) {
    if (!Array.isArray(obj.allowedHosts) || obj.allowedHosts.length > 10
      || !obj.allowedHosts.every(item => typeof item === 'string' && item === item.trim().toLowerCase() && isValidAutofillHost(item))) {
      return false;
    }
  }

  if (obj.allowedNumericHosts !== undefined) {
    if (!Array.isArray(obj.allowedNumericHosts) || obj.allowedNumericHosts.length < 1 || obj.allowedNumericHosts.length > 4
      || !obj.allowedNumericHosts.every(isValidNumericHost)) {
      return false;
    }
  }

  return true;
}

export function normalizeSiteSearchAutofill(value: unknown): SiteSearchAutofill | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (!AUTOFILL_ALLOWED_KEYS.has(key)) return undefined;
  }
  const inputSelectors = Array.isArray(obj.inputSelectors)
    ? uniqueStrings(obj.inputSelectors.map(v => (typeof v === 'string' ? v.trim() : '')).filter(Boolean))
    : [];
  const submitSelector = typeof obj.submitSelector === 'string' && obj.submitSelector.trim()
    ? obj.submitSelector.trim()
    : undefined;
  const dismissSelectors = Array.isArray(obj.dismissSelectors)
    ? uniqueStrings(obj.dismissSelectors.map(v => (typeof v === 'string' ? v.trim() : '')).filter(Boolean))
    : undefined;
  const dismissTexts = Array.isArray(obj.dismissTexts)
    ? uniqueStrings(obj.dismissTexts.map(v => (typeof v === 'string' ? v.trim() : '')).filter(Boolean))
    : undefined;
  const allowedHosts = Array.isArray(obj.allowedHosts)
    ? uniqueStrings(obj.allowedHosts.map(v => (typeof v === 'string' ? v.trim().toLowerCase() : '')).filter(Boolean))
    : undefined;
  const allowedNumericHosts = Array.isArray(obj.allowedNumericHosts)
    ? obj.allowedNumericHosts.map((item) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
        const r = item as Record<string, unknown>;
        return {
          prefix: typeof r.prefix === 'string' ? r.prefix.trim().toLowerCase() : '',
          suffix: typeof r.suffix === 'string' ? r.suffix.trim().toLowerCase() : '',
          minDigits: Number(r.minDigits),
          maxDigits: Number(r.maxDigits),
        };
      }).filter((item): item is SiteSearchNumericHost => isValidNumericHost(item))
    : undefined;

  const candidate: SiteSearchAutofill = {
    inputSelectors,
    ...(submitSelector ? { submitSelector } : {}),
    ...(dismissSelectors && dismissSelectors.length > 0 ? { dismissSelectors } : {}),
    ...(dismissTexts && dismissTexts.length > 0 ? { dismissTexts } : {}),
    ...(allowedHosts && allowedHosts.length > 0 ? { allowedHosts } : {}),
    ...(allowedNumericHosts && allowedNumericHosts.length > 0 ? { allowedNumericHosts } : {}),
  };

  return isValidSiteSearchAutofill(candidate) ? candidate : undefined;
}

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

export function isSoujuSearchUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    return host === 'souju.ai' || host === 'bpz8.com';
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

export function matchesSiteSearchAutofillHost(
  siteUrl: string,
  currentUrl: string,
  autofill?: SiteSearchAutofill,
): boolean {
  const current = normalizeHost(currentUrl);
  if (!current) return false;
  if (isKanjuSearchUrl(siteUrl) && isKanjuSearchUrl(currentUrl)) return true;
  if (isSoujuSearchUrl(siteUrl) && isSoujuSearchUrl(currentUrl)) return true;
  const site = normalizeHost(siteUrl);
  if (!site) return false;
  if (current.host === site.host) return true;
  if (autofill?.allowedHosts?.length) {
    if (autofill.allowedHosts.some(allowed => allowed.toLowerCase().replace(/^www\./, '') === current.host)) {
      return true;
    }
  }
  if (autofill?.allowedNumericHosts?.length) {
    try {
      const rawHost = new URL(currentUrl).hostname.toLowerCase();
      if (autofill.allowedNumericHosts.some(pattern => matchesSiteSearchNumericHost(rawHost, pattern))) {
        return true;
      }
    } catch { /* ignore */ }
  }
  return false;
}

/**
 * Infers a built-in search capability for well-known sites when admin leaves searchUrl & searchAutofill blank.
 * Admin-provided `site.searchUrl` and `site.searchAutofill` always take precedence.
 */
export function inferBuiltInSiteSearch(
  urlStr: string,
): { kind: 'template'; templateUrl: string } | { kind: 'autofill'; entryUrl: string } | null {
  if (isKanjuSearchUrl(urlStr) || isSoujuSearchUrl(urlStr)) {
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
  recommendSites: ReadonlyArray<Pick<RecommendedSite, 'name' | 'url' | 'color' | 'tag' | 'searchUrl' | 'searchAutofill'>>,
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
    const explicitAutofill = explicitTemplate ? undefined : normalizeSiteSearchAutofill(site.searchAutofill);
    const inferred = explicitTemplate || explicitAutofill ? null : inferBuiltInSiteSearch(site.url);
    if (!explicitTemplate && !explicitAutofill && !inferred) continue;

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
    } else if (explicitAutofill) {
      sources.push({
        id,
        name,
        color,
        kind: 'autofill',
        entryUrl: site.url,
        autofill: explicitAutofill,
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
      ...(source.autofill ? { autofill: source.autofill } : {}),
    };
  }
  const template = source.templateUrl || 'https://www.baidu.com/s?wd=%s';
  const encoded = encodeURIComponent(query);
  const url = template.includes('%s')
    ? template.replace(/%s/g, encoded)
    : `${template}${encoded}`;
  return { mode: 'url', url };
}
