import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { getRecentPlaybackList, isHistorySiteIcon, type PlaybackHistoryItem } from './playback-history';

export const CUSTOM_SITES_STORAGE_KEY = '@yiqikan_custom_sites_v1';
export const RECENT_SITES_STORAGE_KEY = '@yiqikan_recent_sites_v1';
export const LOCAL_VIDEO_SITE_URL = 'yiqikan://player';
export const MAX_CUSTOM_SITES = 16;
export const MAX_RECENT_VISITED_SITES = 10;
const MAX_SITE_NAME_LENGTH = 24;

export const CUSTOM_SITE_COLORS = [
  '#F97316',
  '#38BDF8',
  '#A78BFA',
  '#34D399',
  '#FB7185',
  '#FBBF24',
] as const;

export interface CustomSite {
  id: string;
  name: string;
  url: string;
  color: string;
  icon?: string;
  createdAt: number;
}

export interface CustomSitesData {
  sites: CustomSite[];
  showLocalVideo: boolean;
  /** Canonical URL keys of remote default sites dismissed by the user. */
  hiddenDefaultUrls: string[];
  /** Unified canonical URL ordering across custom sites, default sites, and local video. */
  siteOrder: string[];
}

export interface RecentVisitedSite {
  url: string;
  domain: string;
  name: string;
  icon?: string;
  visitedAt: number;
}

const KNOWN_SITE_NAMES: Record<string, string> = {
  'bilibili.com': '哔哩哔哩',
  'm.bilibili.com': '哔哩哔哩',
  'v.qq.com': '腾讯视频',
  'm.v.qq.com': '腾讯视频',
  'iqiyi.com': '爱奇艺',
  'm.iqiyi.com': '爱奇艺',
  'youku.com': '优酷',
  'm.youku.com': '优酷',
  'mgtv.com': '芒果 TV',
  'm.mgtv.com': '芒果 TV',
  'douyin.com': '抖音',
  'youtube.com': 'YouTube',
  'm.youtube.com': 'YouTube',
  'pan.baidu.com': '百度网盘',
  'alipan.com': '阿里云盘',
  'aliyundrive.com': '阿里云盘',
  'pan.quark.cn': '夸克网盘',
  'acfun.cn': 'AcFun',
  'ixigua.com': '西瓜视频',
};

const SEARCH_ENGINE_DOMAINS = new Set([
  'baidu.com',
  'bing.com',
  'google.com',
  'google.com.hk',
  'sogou.com',
  'so.com',
  'duckduckgo.com',
  'sm.cn',
  'yahoo.com',
  'yandex.com',
]);

const initialData: CustomSitesData = {
  sites: [],
  showLocalVideo: false,
  hiddenDefaultUrls: [],
  siteOrder: [],
};

export const useCustomSites = create<{
  data: CustomSitesData;
  recentSites: RecentVisitedSite[];
  status: 'idle' | 'loading' | 'ready';
}>(() => ({
  data: initialData,
  recentSites: [],
  status: 'idle',
}));

let loadingPromise: Promise<void> | undefined;
let writeQueue = Promise.resolve();
let recentWriteQueue = Promise.resolve();
let idSequence = 0;

function createId(): string {
  idSequence += 1;
  return `cs-${Date.now().toString(36)}-${idSequence.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function isLocalVideoUrl(urlStr?: string | null): boolean {
  if (!urlStr) return false;
  return urlStr.startsWith('yiqikan://player') || urlStr.startsWith('local://');
}

export function normalizeCustomSiteUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/[\u0000-\u001F\u007F]/g, '');
  if (!trimmed || /\s/.test(trimmed)) return null;

  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  let candidate = trimmed;
  if (hasScheme) {
    if (!/^https?:\/\//i.test(trimmed)) return null;
  } else {
    // Allow shorthand domain input like "bilibili.com" or "example.com/movies"
    const hostPart = trimmed.split(/[/?#]/)[0] || '';
    if (!hostPart || (!hostPart.includes('.') && !/^localhost(?::\d+)?$/i.test(hostPart))) {
      return null;
    }
    candidate = `https://${trimmed}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || parsed.hostname.startsWith('.') || parsed.hostname.endsWith('.')) return null;
    if (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function extractRootSiteUrl(raw?: string | null): string | null {
  const normalized = normalizeCustomSiteUrl(raw);
  if (!normalized) return null;
  try {
    const parsed = new URL(normalized);
    return `${parsed.origin}/`;
  } catch {
    return null;
  }
}

export function extractSiteDomain(urlStr?: string | null): string {
  const normalized = normalizeCustomSiteUrl(urlStr);
  if (!normalized) return '';
  try {
    return new URL(normalized).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function baseDomain(domain: string): string {
  const clean = domain.toLowerCase().replace(/^www\./, '');
  const parts = clean.split('.');
  if (parts.length <= 2) return clean;
  // Preserve multi-part public suffixes like .com.hk / .co.jp / .com.cn
  const tail2 = parts.slice(-2).join('.');
  if (/^(?:com|net|org|gov|edu|co)\.[a-z]{2}$/.test(tail2) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return tail2;
}

export function isSearchEngineDomain(domain: string): boolean {
  if (!domain) return false;
  const clean = domain.toLowerCase().replace(/^www\./, '');
  return SEARCH_ENGINE_DOMAINS.has(clean) || SEARCH_ENGINE_DOMAINS.has(baseDomain(clean));
}

export function pickSiteColor(input: string): string {
  const key = extractSiteDomain(input) || input.trim().toLowerCase();
  if (!key) return CUSTOM_SITE_COLORS[0];
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return CUSTOM_SITE_COLORS[hash % CUSTOM_SITE_COLORS.length];
}

function sanitizeSiteName(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/【[^】]*】/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_SITE_NAME_LENGTH);
}

function domainFallbackName(domain: string): string {
  const clean = domain.toLowerCase().replace(/^www\./, '');
  if (KNOWN_SITE_NAMES[clean]) return KNOWN_SITE_NAMES[clean];
  const root = baseDomain(clean);
  if (KNOWN_SITE_NAMES[root]) return KNOWN_SITE_NAMES[root];
  const firstLabel = root.split('.')[0] || clean.split('.')[0] || clean;
  if (!firstLabel) return '常用站点';
  return /^[a-z]/.test(firstLabel)
    ? firstLabel.charAt(0).toUpperCase() + firstLabel.slice(1)
    : firstLabel;
}

export function deriveSiteName(urlStr: string, pageTitle?: string | null): string {
  const normalized = normalizeCustomSiteUrl(urlStr);
  const domain = extractSiteDomain(normalized);
  const cleanDomain = domain.toLowerCase();
  if (KNOWN_SITE_NAMES[cleanDomain]) return KNOWN_SITE_NAMES[cleanDomain];
  const root = baseDomain(cleanDomain);
  if (KNOWN_SITE_NAMES[root]) return KNOWN_SITE_NAMES[root];

  const rawTitle = typeof pageTitle === 'string' ? pageTitle.trim() : '';
  if (
    rawTitle &&
    !/^(?:loading|加载中|正在加载|about:blank|当前视频|影视内容|https?:\/\/)/i.test(rawTitle)
  ) {
    let isHomepage = true;
    try {
      const parsed = new URL(normalized || urlStr);
      isHomepage = !parsed.pathname || parsed.pathname === '/' || /^\/index\.(?:html?|php|aspx?)$/i.test(parsed.pathname);
    } catch {
      isHomepage = true;
    }

    const segments = rawTitle
      .split(/\s*(?:-|_|—|–|\||·|｜)\s*/)
      .map(seg => sanitizeSiteName(seg))
      .filter(Boolean);

    if (segments.length > 0) {
      if (isHomepage) {
        const first = segments[0];
        if (first.length >= 2 && first.length <= 16) return first;
      } else if (segments.length >= 2) {
        const last = segments[segments.length - 1];
        if (
          last.length >= 2 &&
          last.length <= 14 &&
          !/第\s*\d+\s*[集话期部]|全集|在线观看|高清完整版/i.test(last)
        ) {
          return last;
        }
      }
    }
  }

  return domainFallbackName(domain);
}

export function canonicalCompareUrl(urlStr: string): string {
  if (isLocalVideoUrl(urlStr)) return LOCAL_VIDEO_SITE_URL;
  const normalized = normalizeCustomSiteUrl(urlStr);
  if (!normalized) return urlStr.trim().toLowerCase();
  try {
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const port = parsed.port ? `:${parsed.port}` : '';
    const pathname = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
    return `${parsed.protocol}//${host}${port}${pathname}${parsed.search}`;
  } catch {
    return normalized.toLowerCase();
  }
}

function sanitizeKeyList(raw: unknown, maxLen = 64): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = canonicalCompareUrl(trimmed);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
    if (out.length >= maxLen) break;
  }
  return out;
}

export interface UnifiedHomeSite<TDefault extends { name: string; url: string; color: string; tag?: string }> {
  key: string;
  kind: 'custom' | 'default' | 'local';
  name: string;
  url: string;
  color: string;
  tag: string;
  icon?: string;
  custom?: CustomSite;
  defaultSite?: TDefault;
}

/**
 * Merges user custom sites, remote default sites, and optional local-video card into a single
 * conflict-free, user-ordered list. Custom sites override same-URL defaults (preserving any
 * default metadata reference), dismissed defaults stay hidden, and new defaults append cleanly.
 */
export function buildUnifiedHomeSites<TDefault extends { name: string; url: string; color: string; tag?: string }>({
  customSites,
  defaultSites,
  hiddenDefaultUrls,
  siteOrder,
  showLocalVideo = false,
}: {
  customSites: readonly CustomSite[];
  defaultSites: readonly TDefault[];
  hiddenDefaultUrls: readonly string[];
  siteOrder: readonly string[];
  showLocalVideo?: boolean;
}): UnifiedHomeSite<TDefault>[] {
  const hiddenSet = new Set(hiddenDefaultUrls.map(k => canonicalCompareUrl(k)));
  const defaultByKey = new Map<string, TDefault>();
  for (const site of defaultSites) {
    const key = canonicalCompareUrl(site.url);
    if (key && !defaultByKey.has(key)) defaultByKey.set(key, site);
  }

  const byKey = new Map<string, UnifiedHomeSite<TDefault>>();
  const customKeys: string[] = [];
  for (const custom of customSites) {
    const key = canonicalCompareUrl(custom.url);
    if (!key || byKey.has(key)) continue;
    customKeys.push(key);
    byKey.set(key, {
      key,
      kind: 'custom',
      name: custom.name,
      url: custom.url,
      color: custom.color,
      tag: '',
      icon: custom.icon,
      custom,
      defaultSite: defaultByKey.get(key),
    });
  }

  const tailDefaultKeys: string[] = [];
  for (const site of defaultSites) {
    const key = canonicalCompareUrl(site.url);
    if (!key || byKey.has(key) || hiddenSet.has(key)) continue;
    tailDefaultKeys.push(key);
    byKey.set(key, {
      key,
      kind: 'default',
      name: site.name,
      url: site.url,
      color: site.color || '#F97316',
      tag: site.tag || '',
      defaultSite: site,
    });
  }

  if (showLocalVideo && !byKey.has(LOCAL_VIDEO_SITE_URL)) {
    tailDefaultKeys.push(LOCAL_VIDEO_SITE_URL);
    byKey.set(LOCAL_VIDEO_SITE_URL, {
      key: LOCAL_VIDEO_SITE_URL,
      kind: 'local',
      name: '本地视频',
      url: LOCAL_VIDEO_SITE_URL,
      color: '#10B981',
      tag: '手机文件',
    });
  }

  const result: UnifiedHomeSite<TDefault>[] = [];
  const emitted = new Set<string>();
  const emitKey = (key: string) => {
    if (emitted.has(key)) return;
    const item = byKey.get(key);
    if (!item) return;
    emitted.add(key);
    result.push(item);
  };

  // Explicitly ordered items (mixed custom, default, local) follow user order.
  for (const rawKey of siteOrder) {
    emitKey(canonicalCompareUrl(rawKey));
  }
  // User-collected custom sites not yet placed in siteOrder stay ahead of system defaults
  // so pinning a site immediately makes it first on home and in the search bar.
  for (const key of customKeys) {
    emitKey(key);
  }
  // Remote defaults / local video not yet in siteOrder follow after user custom sites.
  for (const key of tailDefaultKeys) {
    emitKey(key);
  }

  return result;
}

export function sameSiteDomain(aUrl?: string | null, bUrl?: string | null): boolean {
  const a = extractSiteDomain(aUrl);
  const b = extractSiteDomain(bUrl);
  return Boolean(a && b && a === b);
}

export function findPinnedSiteForUrl(sites: readonly CustomSite[], urlStr?: string | null): CustomSite | undefined {
  const normalized = normalizeCustomSiteUrl(urlStr);
  if (!normalized) return undefined;
  const exactKey = canonicalCompareUrl(normalized);
  const exact = sites.find(site => canonicalCompareUrl(site.url) === exactKey);
  if (exact) return exact;
  const domain = extractSiteDomain(normalized);
  if (!domain) return undefined;
  return sites.find(site => extractSiteDomain(site.url) === domain);
}

function isValidCustomSite(value: unknown): value is CustomSite {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === 'string' &&
    item.id.length > 0 &&
    typeof item.name === 'string' &&
    item.name.trim().length > 0 &&
    typeof item.url === 'string' &&
    Boolean(normalizeCustomSiteUrl(item.url)) &&
    typeof item.color === 'string' &&
    item.color.length > 0 &&
    (item.icon === undefined || isHistorySiteIcon(item.icon)) &&
    typeof item.createdAt === 'number' &&
    Number.isFinite(item.createdAt)
  );
}

function isValidRecentSite(value: unknown): value is RecentVisitedSite {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.url === 'string' &&
    Boolean(normalizeCustomSiteUrl(item.url)) &&
    typeof item.domain === 'string' &&
    item.domain.length > 0 &&
    typeof item.name === 'string' &&
    item.name.length > 0 &&
    (item.icon === undefined || isHistorySiteIcon(item.icon)) &&
    typeof item.visitedAt === 'number' &&
    Number.isFinite(item.visitedAt)
  );
}

export async function loadCustomSites(): Promise<void> {
  if (useCustomSites.getState().status === 'ready') return;
  if (loadingPromise) return loadingPromise;
  useCustomSites.setState({ status: 'loading' });
  loadingPromise = (async () => {
    try {
      const [rawSites, rawRecent] = await Promise.all([
        AsyncStorage.getItem(CUSTOM_SITES_STORAGE_KEY).catch(() => null),
        AsyncStorage.getItem(RECENT_SITES_STORAGE_KEY).catch(() => null),
      ]);
      let nextData = initialData;
      if (rawSites) {
        const parsed = JSON.parse(rawSites) as Partial<CustomSitesData>;
        const sites = Array.isArray(parsed?.sites)
          ? parsed.sites.filter(isValidCustomSite).slice(0, MAX_CUSTOM_SITES)
          : [];
        nextData = {
          sites,
          showLocalVideo: Boolean(parsed?.showLocalVideo),
          hiddenDefaultUrls: sanitizeKeyList(parsed?.hiddenDefaultUrls),
          siteOrder: sanitizeKeyList(parsed?.siteOrder),
        };
      }
      let nextRecent: RecentVisitedSite[] = [];
      if (rawRecent) {
        const parsedRecent = JSON.parse(rawRecent);
        if (Array.isArray(parsedRecent)) {
          nextRecent = parsedRecent.filter(isValidRecentSite).slice(0, MAX_RECENT_VISITED_SITES);
        }
      }
      useCustomSites.setState({ data: nextData, recentSites: nextRecent, status: 'ready' });
    } catch {
      useCustomSites.setState({ data: initialData, recentSites: [], status: 'ready' });
    } finally {
      loadingPromise = undefined;
    }
  })();
  return loadingPromise;
}

function mutateData<T>(updater: (data: CustomSitesData) => [CustomSitesData, T]): Promise<T> {
  const operation = writeQueue.then(async () => {
    await loadCustomSites();
    const current = useCustomSites.getState().data;
    const [next, result] = updater(current);
    if (next !== current) {
      await AsyncStorage.setItem(CUSTOM_SITES_STORAGE_KEY, JSON.stringify(next));
      useCustomSites.setState({ data: next });
    }
    return result;
  });
  writeQueue = operation.then(() => {}, () => {});
  return operation;
}

export async function addCustomSite(input: {
  url: string;
  name?: string;
  color?: string;
  icon?: string;
  prepend?: boolean;
  /** Optional visible order snapshot to keep an overridden default site in its current slot. */
  preserveSlotOrder?: readonly string[];
}): Promise<{ site: CustomSite; added: boolean }> {
  const normalizedUrl = normalizeCustomSiteUrl(input.url);
  if (!normalizedUrl) {
    throw new Error('请输入有效的网页地址');
  }
  const cleanName = sanitizeSiteName(input.name) || deriveSiteName(normalizedUrl);
  const color = input.color && /^#[0-9a-fA-F]{6}$/.test(input.color)
    ? input.color
    : pickSiteColor(normalizedUrl);
  const icon = isHistorySiteIcon(input.icon) ? input.icon : undefined;

  return mutateData<{ site: CustomSite; added: boolean }>(data => {
    const targetKey = canonicalCompareUrl(normalizedUrl);
    const nextHidden = data.hiddenDefaultUrls.filter(k => k !== targetKey);
    const existing = data.sites.find(site => canonicalCompareUrl(site.url) === targetKey);
    if (existing) {
      if (nextHidden.length !== data.hiddenDefaultUrls.length) {
        return [{ ...data, hiddenDefaultUrls: nextHidden }, { site: existing, added: false }];
      }
      return [data, { site: existing, added: false }];
    }
    if (data.sites.length >= MAX_CUSTOM_SITES) {
      throw new Error(`最多添加 ${MAX_CUSTOM_SITES} 个常用站点，请先移除不常用的`);
    }
    const created: CustomSite = {
      id: createId(),
      name: cleanName,
      url: normalizedUrl,
      color,
      ...(icon ? { icon } : {}),
      createdAt: Date.now(),
    };
    const nextSites = input.prepend === true
      ? [created, ...data.sites]
      : [...data.sites, created];

    let nextOrder = data.siteOrder;
    if (input.preserveSlotOrder && input.preserveSlotOrder.length > 0) {
      const normalizedSnapshot = sanitizeKeyList(input.preserveSlotOrder);
      nextOrder = normalizedSnapshot.includes(targetKey)
        ? normalizedSnapshot
        : input.prepend === true
          ? [targetKey, ...normalizedSnapshot]
          : [...normalizedSnapshot, targetKey];
    } else if (data.siteOrder.length > 0) {
      const filteredOrder = data.siteOrder.filter(k => k !== targetKey);
      nextOrder = input.prepend === true
        ? [targetKey, ...filteredOrder]
        : filteredOrder;
    }
    return [
      { ...data, sites: nextSites, hiddenDefaultUrls: nextHidden, siteOrder: nextOrder },
      { site: created, added: true },
    ];
  });
}

export async function updateCustomSite(
  id: string,
  patch: { url?: string; name?: string; color?: string },
): Promise<CustomSite> {
  return mutateData<CustomSite>(data => {
    const index = data.sites.findIndex(site => site.id === id);
    if (index === -1) throw new Error('未找到该常用站点');
    const existing = data.sites[index];
    const oldKey = canonicalCompareUrl(existing.url);
    const nextUrl = patch.url !== undefined ? normalizeCustomSiteUrl(patch.url) : existing.url;
    if (!nextUrl) throw new Error('请输入有效的网页地址');
    const targetKey = canonicalCompareUrl(nextUrl);
    const duplicate = data.sites.find(site => site.id !== id && canonicalCompareUrl(site.url) === targetKey);
    if (duplicate) throw new Error('首页已有相同网址的站点');
    const nextName = patch.name !== undefined
      ? (sanitizeSiteName(patch.name) || deriveSiteName(nextUrl))
      : existing.name;
    const nextColor = patch.color && /^#[0-9a-fA-F]{6}$/.test(patch.color)
      ? patch.color
      : existing.color;
    const updated: CustomSite = {
      ...existing,
      url: nextUrl,
      name: nextName,
      color: nextColor,
      ...(extractSiteDomain(nextUrl) !== extractSiteDomain(existing.url) ? { icon: undefined } : {}),
    };
    const nextSites = data.sites.slice();
    nextSites[index] = updated;
    const nextHidden = data.hiddenDefaultUrls.filter(k => k !== targetKey);
    const nextOrder = oldKey === targetKey
      ? data.siteOrder
      : sanitizeKeyList(data.siteOrder.map(k => (k === oldKey ? targetKey : k)));
    return [{ ...data, sites: nextSites, hiddenDefaultUrls: nextHidden, siteOrder: nextOrder }, updated];
  });
}

export async function removeCustomSite(
  id: string,
  options?: { hideIfDefaultKeys?: readonly string[] },
): Promise<boolean> {
  return mutateData<boolean>(data => {
    const target = data.sites.find(site => site.id === id);
    if (!target) return [data, false];
    const targetKey = canonicalCompareUrl(target.url);
    const nextSites = data.sites.filter(site => site.id !== id);
    const nextOrder = data.siteOrder.filter(k => k !== targetKey);
    let nextHidden = data.hiddenDefaultUrls;
    if (options?.hideIfDefaultKeys?.some(k => canonicalCompareUrl(k) === targetKey)) {
      nextHidden = sanitizeKeyList([...data.hiddenDefaultUrls, targetKey]);
    }
    return [{ ...data, sites: nextSites, hiddenDefaultUrls: nextHidden, siteOrder: nextOrder }, true];
  });
}

export async function hideDefaultSite(url: string): Promise<boolean> {
  const targetKey = canonicalCompareUrl(url);
  if (!targetKey) return false;
  return mutateData<boolean>(data => {
    if (targetKey === LOCAL_VIDEO_SITE_URL) {
      if (!data.showLocalVideo) return [data, false];
      return [
        {
          ...data,
          showLocalVideo: false,
          siteOrder: data.siteOrder.filter(k => k !== targetKey),
        },
        true,
      ];
    }
    const alreadyHidden = data.hiddenDefaultUrls.includes(targetKey);
    const nextSites = data.sites.filter(site => canonicalCompareUrl(site.url) !== targetKey);
    if (alreadyHidden && nextSites.length === data.sites.length) return [data, false];
    return [
      {
        ...data,
        sites: nextSites,
        hiddenDefaultUrls: sanitizeKeyList([...data.hiddenDefaultUrls, targetKey]),
        siteOrder: data.siteOrder.filter(k => k !== targetKey),
      },
      true,
    ];
  });
}

export async function restoreHiddenDefaultSites(): Promise<number> {
  return mutateData<number>(data => {
    const count = data.hiddenDefaultUrls.length;
    if (count === 0) return [data, 0];
    return [{ ...data, hiddenDefaultUrls: [] }, count];
  });
}

export async function moveHomeSite(
  key: string,
  direction: 'up' | 'down' | 'top',
  currentVisibleKeys: readonly string[],
): Promise<boolean> {
  const targetKey = canonicalCompareUrl(key);
  if (!targetKey) return false;
  return mutateData<boolean>(data => {
    const visible = sanitizeKeyList(currentVisibleKeys);
    const index = visible.indexOf(targetKey);
    if (index === -1) return [data, false];
    const targetIndex = direction === 'top'
      ? 0
      : direction === 'up'
        ? Math.max(0, index - 1)
        : Math.min(visible.length - 1, index + 1);
    if (targetIndex === index) return [data, false];
    const nextOrder = visible.slice();
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(targetIndex, 0, moved);

    // Keep custom sites array aligned with their relative order in siteOrder.
    const posMap = new Map(nextOrder.map((k, idx) => [k, idx]));
    const nextSites = data.sites.slice().sort((a, b) => {
      const pa = posMap.get(canonicalCompareUrl(a.url)) ?? Number.MAX_SAFE_INTEGER;
      const pb = posMap.get(canonicalCompareUrl(b.url)) ?? Number.MAX_SAFE_INTEGER;
      return pa - pb;
    });

    return [{ ...data, sites: nextSites, siteOrder: nextOrder }, true];
  });
}

export async function moveCustomSite(id: string, direction: 'up' | 'down' | 'top'): Promise<boolean> {
  return mutateData<boolean>(data => {
    const index = data.sites.findIndex(site => site.id === id);
    if (index === -1) return [data, false];
    const targetIndex = direction === 'top'
      ? 0
      : direction === 'up'
        ? Math.max(0, index - 1)
        : Math.min(data.sites.length - 1, index + 1);
    if (targetIndex === index) return [data, false];
    const nextSites = data.sites.slice();
    const [moved] = nextSites.splice(index, 1);
    nextSites.splice(targetIndex, 0, moved);
    const movedKey = canonicalCompareUrl(moved.url);
    const nextOrder = data.siteOrder.length > 0
      ? (() => {
          const order = data.siteOrder.slice();
          const oi = order.indexOf(movedKey);
          if (oi === -1) return order;
          const nextOi = direction === 'top'
            ? 0
            : direction === 'up'
              ? Math.max(0, oi - 1)
              : Math.min(order.length - 1, oi + 1);
          order.splice(oi, 1);
          order.splice(nextOi, 0, movedKey);
          return order;
        })()
      : data.siteOrder;
    return [{ ...data, sites: nextSites, siteOrder: nextOrder }, true];
  });
}

export async function setShowLocalVideoCard(show: boolean): Promise<boolean> {
  return mutateData<boolean>(data => {
    if (data.showLocalVideo === show) return [data, show];
    return [{ ...data, showLocalVideo: show }, show];
  });
}

export async function recordRecentVisitedSite(input: {
  url: string;
  title?: string;
  icon?: string;
  excludeHost?: string;
}): Promise<void> {
  const rootUrl = extractRootSiteUrl(input.url);
  if (!rootUrl) return;
  const domain = extractSiteDomain(rootUrl);
  if (!domain || isSearchEngineDomain(domain)) return;
  if (input.excludeHost && domain === input.excludeHost.toLowerCase().replace(/^www\./, '')) return;

  const name = deriveSiteName(input.url, input.title);
  const icon = isHistorySiteIcon(input.icon) ? input.icon : undefined;

  const operation = recentWriteQueue.then(async () => {
    await loadCustomSites();
    const current = useCustomSites.getState().recentSites;
    const existing = current.find(item => item.domain === domain);
    const merged: RecentVisitedSite = {
      url: rootUrl,
      domain,
      name: name !== domainFallbackName(domain) ? name : (existing?.name || name),
      icon: icon || existing?.icon,
      visitedAt: Date.now(),
    };
    const next = [merged, ...current.filter(item => item.domain !== domain)].slice(0, MAX_RECENT_VISITED_SITES);
    await AsyncStorage.setItem(RECENT_SITES_STORAGE_KEY, JSON.stringify(next));
    useCustomSites.setState({ recentSites: next });
  });
  recentWriteQueue = operation.then(() => {}, () => {});
  return operation;
}

export function buildRecentSiteCandidates({
  recentSites,
  playbackHistory,
  existingUrls,
  excludeHost,
  limit = 4,
}: {
  recentSites: readonly RecentVisitedSite[];
  playbackHistory: readonly PlaybackHistoryItem[];
  existingUrls: readonly string[];
  excludeHost?: string;
  limit?: number;
}): RecentVisitedSite[] {
  const excludedDomains = new Set<string>();
  for (const url of existingUrls) {
    const d = extractSiteDomain(url);
    if (d) excludedDomains.add(d);
  }
  if (excludeHost) {
    excludedDomains.add(excludeHost.toLowerCase().replace(/^www\./, ''));
  }

  const byDomain = new Map<string, RecentVisitedSite>();
  const accept = (candidate: RecentVisitedSite) => {
    if (!candidate.domain || excludedDomains.has(candidate.domain) || isSearchEngineDomain(candidate.domain)) return;
    const prev = byDomain.get(candidate.domain);
    if (!prev) {
      byDomain.set(candidate.domain, candidate);
      return;
    }
    byDomain.set(candidate.domain, {
      ...prev,
      name: prev.name || candidate.name,
      icon: prev.icon || candidate.icon,
      visitedAt: Math.max(prev.visitedAt, candidate.visitedAt),
    });
  };

  for (const item of recentSites) {
    accept(item);
  }
  for (const item of playbackHistory) {
    const rootUrl = extractRootSiteUrl(item.url);
    if (!rootUrl) continue;
    const domain = extractSiteDomain(rootUrl);
    if (!domain) continue;
    accept({
      url: rootUrl,
      domain,
      name: deriveSiteName(item.url, item.title),
      icon: isHistorySiteIcon(item.siteIcon) ? item.siteIcon : undefined,
      visitedAt: item.updatedAt,
    });
  }

  return Array.from(byDomain.values())
    .sort((a, b) => b.visitedAt - a.visitedAt)
    .slice(0, limit);
}

export async function loadRecentSiteCandidates(
  existingUrls: readonly string[],
  excludeHost?: string,
  limit = 4,
): Promise<RecentVisitedSite[]> {
  await loadCustomSites();
  const playbackHistory = await getRecentPlaybackList(20).catch(() => [] as PlaybackHistoryItem[]);
  return buildRecentSiteCandidates({
    recentSites: useCustomSites.getState().recentSites,
    playbackHistory,
    existingUrls,
    excludeHost,
    limit,
  });
}
