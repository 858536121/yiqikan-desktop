import { useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  extractRootSiteUrl,
  extractSiteDomain,
  type CustomSite,
  type RecentVisitedSite,
} from './custom-sites';
import { isHistorySiteIcon, type PlaybackHistoryItem } from './playback-history';

const SITE_ICON_URL_CACHE_KEY = '@yiqikan_site_icon_urls_v1';
const MAX_PERSISTED_ICON_URLS = 40;
const MAX_MEMORY_ICON_ENTRIES = 64;
const HTML_ICON_FETCH_TIMEOUT_MS = 4000;
const MAX_HTML_SCAN_CHARS = 32768;

const memoryIconCache = new Map<string, string | null>();
const inflightRequests = new Map<string, Promise<string | null>>();
let persistedLoaded = false;
let persistedLoadPromise: Promise<void> | null = null;
let persistWriteQueue = Promise.resolve();

function isSafeHttpIconUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

export function isValidResolvedIconUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !value || value.length > 12000) return false;
  return (value.length <= 1024 && isSafeHttpIconUrl(value)) || isHistorySiteIcon(value);
}

function readAttr(tag: string, attrName: string): string | null {
  const pattern = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` + '`' + `]+))`, 'i');
  const match = pattern.exec(tag);
  const raw = match?.[1] ?? match?.[2] ?? match?.[3];
  return raw ? raw.replace(/&amp;/gi, '&').trim() : null;
}

/**
 * Extracts the best icon URL from an HTML document's <head> <link rel="...icon..."> tags.
 * Prefers raster standard icons (PNG/ICO/WebP/JPG), then apple-touch-icon, then SVG icons.
 */
export function extractHtmlIconUrl(html: string, baseUrl: string): string | null {
  if (!html || !baseUrl) return null;
  const headEnd = html.search(/<\/head>/i);
  const slice = html.slice(0, headEnd > 0 ? Math.min(headEnd, MAX_HTML_SCAN_CHARS) : MAX_HTML_SCAN_CHARS);
  const linkPattern = /<link\b[^>]*>/gi;
  let best: { url: string; score: number } | null = null;
  let match: RegExpExecArray | null;

  while ((match = linkPattern.exec(slice)) !== null) {
    const tag = match[0];
    const relRaw = readAttr(tag, 'rel');
    if (!relRaw) continue;
    const relTokens = relRaw.toLowerCase().split(/\s+/).filter(Boolean);
    const isStandardIcon = relTokens.includes('icon');
    const isAppleIcon = relTokens.some(token => token === 'apple-touch-icon' || token === 'apple-touch-icon-precomposed');
    if (!isStandardIcon && !isAppleIcon) continue;

    const hrefRaw = readAttr(tag, 'href');
    if (!hrefRaw) continue;

    let resolvedUrl: string;
    if (hrefRaw.startsWith('data:')) {
      if (!isHistorySiteIcon(hrefRaw)) continue;
      resolvedUrl = hrefRaw;
    } else {
      try {
        const parsed = new URL(hrefRaw, baseUrl);
        if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || parsed.username || parsed.password) {
          continue;
        }
        resolvedUrl = parsed.toString();
      } catch {
        continue;
      }
    }

    const typeRaw = (readAttr(tag, 'type') || '').toLowerCase();
    const sizesRaw = (readAttr(tag, 'sizes') || '').toLowerCase();
    const isSvg = typeRaw.includes('svg') || /\.svg(?:[?#]|$)/i.test(resolvedUrl);
    const isRaster =
      typeRaw.includes('png') ||
      typeRaw.includes('icon') ||
      typeRaw.includes('webp') ||
      typeRaw.includes('jpeg') ||
      typeRaw.includes('jpg') ||
      /\.(?:png|ico|webp|jpe?g)(?:[?#]|$)/i.test(resolvedUrl);

    let score = isStandardIcon ? (isSvg ? 1 : isRaster ? 3 : 2.5) : (isSvg ? 0.5 : 2);
    if (/\b(?:32x32|48x48|64x64|96x96|128x128|180x180)\b/.test(sizesRaw)) {
      score += 0.2;
    }

    if (!best || score > best.score) {
      best = { url: resolvedUrl, score };
    }
  }

  return best?.url ?? null;
}

function setMemoryIcon(domain: string, url: string | null) {
  if (memoryIconCache.has(domain)) memoryIconCache.delete(domain);
  memoryIconCache.set(domain, url);
  if (memoryIconCache.size > MAX_MEMORY_ICON_ENTRIES) {
    const oldest = memoryIconCache.keys().next().value;
    if (oldest !== undefined) memoryIconCache.delete(oldest);
  }
}

export async function loadPersistedSiteIconUrls(): Promise<void> {
  if (persistedLoaded) return;
  if (persistedLoadPromise) return persistedLoadPromise;
  persistedLoadPromise = (async () => {
    try {
      const raw = await AsyncStorage.getItem(SITE_ICON_URL_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          for (const [domain, iconUrl] of Object.entries(parsed)) {
            if (domain && isValidResolvedIconUrl(iconUrl) && !memoryIconCache.has(domain)) {
              setMemoryIcon(domain, iconUrl);
            }
          }
        }
      }
    } catch {
      // Non-critical cache read.
    } finally {
      persistedLoaded = true;
      persistedLoadPromise = null;
    }
  })();
  return persistedLoadPromise;
}

function persistSiteIconUrl(domain: string, iconUrl: string) {
  persistWriteQueue = persistWriteQueue
    .catch(() => {})
    .then(async () => {
      const entries: Array<[string, string]> = [];
      for (const [k, v] of memoryIconCache.entries()) {
        if (typeof v === 'string' && isValidResolvedIconUrl(v)) {
          entries.push([k, v]);
        }
      }
      if (!entries.some(([k]) => k === domain)) {
        entries.push([domain, iconUrl]);
      }
      const trimmed = entries.slice(-MAX_PERSISTED_ICON_URLS);
      await AsyncStorage.setItem(SITE_ICON_URL_CACHE_KEY, JSON.stringify(Object.fromEntries(trimmed)));
    })
    .catch(() => {});
}

export function getCachedResolvedIconUrl(urlStr?: string | null): string | null | undefined {
  const domain = extractSiteDomain(urlStr);
  if (!domain) return undefined;
  return memoryIconCache.get(domain);
}

export async function resolveSiteIconFromHtml(
  urlStr: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const rootUrl = extractRootSiteUrl(urlStr);
  const domain = extractSiteDomain(rootUrl);
  if (!rootUrl || !domain) return null;

  if (memoryIconCache.has(domain)) {
    return memoryIconCache.get(domain) ?? null;
  }

  const pending = inflightRequests.get(domain);
  if (pending) return pending;

  const task = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), HTML_ICON_FETCH_TIMEOUT_MS);
    try {
      const response = await fetchImpl(rootUrl, {
        method: 'GET',
        headers: { Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1' },
        signal: controller.signal,
      });
      if (!response.ok) {
        setMemoryIcon(domain, null);
        return null;
      }
      const contentType = response.headers?.get?.('content-type') || '';
      if (contentType && !/html|xml|text/i.test(contentType)) {
        setMemoryIcon(domain, null);
        return null;
      }
      const html = await response.text();
      const discovered = extractHtmlIconUrl(html, response.url || rootUrl);
      setMemoryIcon(domain, discovered);
      if (discovered) {
        persistSiteIconUrl(domain, discovered);
      }
      return discovered;
    } catch {
      setMemoryIcon(domain, null);
      return null;
    } finally {
      clearTimeout(timer);
      inflightRequests.delete(domain);
    }
  })();

  inflightRequests.set(domain, task);
  return task;
}

export function buildPlaybackIconMap(history: readonly PlaybackHistoryItem[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const item of history) {
    if (!isHistorySiteIcon(item.siteIcon)) continue;
    const domain = extractSiteDomain(item.url);
    if (domain && !map.has(domain)) {
      map.set(domain, item.siteIcon);
    }
  }
  return map;
}

export function findCachedLocalSiteIcon(
  urlStr: string,
  sources: {
    customSites?: readonly CustomSite[];
    recentSites?: readonly RecentVisitedSite[];
    playbackIcons?: ReadonlyMap<string, string>;
  },
): string | undefined {
  const domain = extractSiteDomain(urlStr);
  if (!domain) return undefined;
  const fromCustom = sources.customSites?.find(
    site => extractSiteDomain(site.url) === domain && isHistorySiteIcon(site.icon),
  )?.icon;
  if (fromCustom) return fromCustom;
  const fromRecent = sources.recentSites?.find(
    site => site.domain === domain && isHistorySiteIcon(site.icon),
  )?.icon;
  if (fromRecent) return fromRecent;
  return sources.playbackIcons?.get(domain);
}

/**
 * Resolves a site's icon with graceful fallback:
 * 1. Explicit cached local icon (e.g. WebView-captured base64 PNG from customSites/recentSites/history)
 * 2. Cached HTML-discovered icon URL for the domain
 * 3. Standard `${origin}/favicon.ico`
 * 4. On load error, parses the site's HTML <link rel="icon"> once, then falls back to null (initial letter)
 */
export function useResolvedSiteIcon(url: string, preferredIcon?: string) {
  const rootUrl = useMemo(() => extractRootSiteUrl(url), [url]);
  const domain = useMemo(() => extractSiteDomain(rootUrl), [rootUrl]);
  const defaultFaviconUrl = rootUrl ? `${rootUrl}favicon.ico` : '';
  const mountedRef = useRef(true);
  const latestDomainRef = useRef(domain);
  latestDomainRef.current = domain;

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const [cacheTick, setCacheTick] = useState(0);
  const [discoveredUrl, setDiscoveredUrl] = useState<string | null>(() => {
    const cached = domain ? memoryIconCache.get(domain) : undefined;
    return typeof cached === 'string' ? cached : null;
  });
  const [preferredFailed, setPreferredFailed] = useState(false);
  const [faviconFailed, setFaviconFailed] = useState(false);
  const [discoveredFailed, setDiscoveredFailed] = useState(false);

  useEffect(() => {
    if (persistedLoaded) return;
    let active = true;
    void loadPersistedSiteIconUrls().then(() => {
      if (active) setCacheTick(t => t + 1);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const cached = domain ? memoryIconCache.get(domain) : undefined;
    setDiscoveredUrl(typeof cached === 'string' ? cached : null);
    setPreferredFailed(false);
    setFaviconFailed(false);
    setDiscoveredFailed(false);
  }, [domain, preferredIcon, cacheTick]);

  const activeUri = useMemo(() => {
    if (preferredIcon && !preferredFailed) return preferredIcon;
    if (discoveredUrl && !discoveredFailed) return discoveredUrl;
    if (defaultFaviconUrl && !faviconFailed) return defaultFaviconUrl;
    return null;
  }, [preferredIcon, preferredFailed, discoveredUrl, discoveredFailed, defaultFaviconUrl, faviconFailed]);

  const handleIconError = () => {
    if (preferredIcon && !preferredFailed) {
      setPreferredFailed(true);
      return;
    }
    if (discoveredUrl && !discoveredFailed) {
      setDiscoveredFailed(true);
      return;
    }
    if (defaultFaviconUrl && !faviconFailed) {
      setFaviconFailed(true);
      if (rootUrl && domain && !memoryIconCache.has(domain)) {
        const targetDomain = domain;
        void resolveSiteIconFromHtml(rootUrl).then(found => {
          if (mountedRef.current && found && found !== defaultFaviconUrl && latestDomainRef.current === targetDomain) {
            setDiscoveredUrl(found);
          }
        });
      }
    }
  };

  return { iconUri: activeUri, handleIconError };
}
