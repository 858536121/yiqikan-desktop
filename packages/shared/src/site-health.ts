export const SITE_HEALTH_PLATFORMS = ['web', 'desktop', 'ios', 'android'] as const;
export type SiteHealthPlatform = typeof SITE_HEALTH_PLATFORMS[number];

export const SITE_HEALTH_ERROR_CODES = [
  'HTTP',
  'NETWORK',
  'RENDER_PROCESS',
  'MEDIA',
  'BLOCKED',
  'NO_PLAYER',
] as const;
export type SiteHealthErrorCode = typeof SITE_HEALTH_ERROR_CODES[number];

export interface SiteHealthObservationInput {
  url?: string;
  host?: string;
  platform: SiteHealthPlatform;
  playerReady: boolean;
  playing: boolean;
  sustainedPlay: boolean;
  syncLimited?: boolean;
  errorCode?: SiteHealthErrorCode;
}

export interface SiteHealthRecord {
  at: string;
  host: string;
  platform: SiteHealthPlatform;
  playerReady: boolean;
  playing: boolean;
  sustainedPlay: boolean;
  syncLimited?: boolean;
  errorCode?: SiteHealthErrorCode;
}

export interface SiteHealthHostMetrics {
  host: string;
  visits: number;
  playerReadyCount: number;
  playerReadyRate: number;
  playingCount: number;
  playingRate: number;
  sustainedPlayCount: number;
  sustainedPlayRate: number;
  errorCount: number;
  errorRate: number;
  syncLimitedCount: number;
  painScore: number;
  platforms: Partial<Record<SiteHealthPlatform, number>>;
  errorCodes: Partial<Record<SiteHealthErrorCode, number>>;
  lastSeenAt: string;
}

const EXCLUDED_EXACT_HOSTS = new Set([
  'yiqikan.club',
  'yiqikan.cn',
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
]);

const SEARCH_ENGINE_ROOTS = [
  'baidu.com',
  'bing.com',
  'google.com',
  'google.com.hk',
  'sogou.com',
  'so.com',
  'quark.cn',
  'sm.cn',
  'yandex.com',
  'yandex.ru',
  'duckduckgo.com',
];

function isExcludedHost(host: string): boolean {
  if (EXCLUDED_EXACT_HOSTS.has(host)) return true;
  if (host.endsWith('.yiqikan.club') || host.endsWith('.yiqikan.cn') || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.lan')) {
    return true;
  }
  if (/^\d+(?:\.\d+){3}$/.test(host) || host.includes(':')) return true;
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(host)) return true;
  return SEARCH_ENGINE_ROOTS.some(root => host === root || host.endsWith(`.${root}`));
}

/**
 * Extracts ONLY a clean public hostname (no path, query, fragment, or auth).
 * Returns null for internal hosts, private IPs, non-HTTP schemes, and search engines.
 */
export function normalizeSiteHealthHost(urlOrHost: string | null | undefined): string | null {
  if (typeof urlOrHost !== 'string') return null;
  const trimmed = urlOrHost.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  let hostname = '';
  try {
    if (/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed)) {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
      hostname = parsed.hostname;
    } else {
      const parsed = new URL(`https://${trimmed}`);
      hostname = parsed.hostname;
    }
  } catch {
    return null;
  }
  const normalized = hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
  if (!normalized || normalized.length > 253 || isExcludedHost(normalized)) return null;
  return normalized;
}

export function sanitizeSiteHealthObservation(input: unknown): Omit<SiteHealthRecord, 'at'> | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  const host = normalizeSiteHealthHost(typeof raw.host === 'string' ? raw.host : typeof raw.url === 'string' ? raw.url : null);
  if (!host) return null;
  if (typeof raw.platform !== 'string' || !SITE_HEALTH_PLATFORMS.includes(raw.platform as SiteHealthPlatform)) return null;
  if (typeof raw.playerReady !== 'boolean' || typeof raw.playing !== 'boolean' || typeof raw.sustainedPlay !== 'boolean') return null;

  const sustainedPlay = raw.sustainedPlay;
  const playing = raw.playing || sustainedPlay;
  const playerReady = raw.playerReady || playing;
  const syncLimited = raw.syncLimited === true;
  const errorCode = typeof raw.errorCode === 'string' && SITE_HEALTH_ERROR_CODES.includes(raw.errorCode as SiteHealthErrorCode)
    ? (raw.errorCode as SiteHealthErrorCode)
    : undefined;

  return {
    host,
    platform: raw.platform as SiteHealthPlatform,
    playerReady,
    playing,
    sustainedPlay,
    ...(syncLimited ? { syncLimited: true } : {}),
    ...(errorCode ? { errorCode } : {}),
  };
}
