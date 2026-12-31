import { siteRuleMatches, validateSiteRule, type SiteRule, type SiteRuleContentMode, type SiteRuleNavigatorPlatform, type SiteRuleSnapshot } from './schema';
import { BUNDLED_SITE_RULES } from './bundled-rules';

// Packaged, reviewed JSON is separate from the remote trust gate. An unsigned
// network response can never become a bundled rule.
export function bundledSiteRuleSnapshot(platform: SiteRuleSnapshot['platform'], clientVersion: string): SiteRuleSnapshot {
  if (!BUNDLED_SITE_RULES.every(validateSiteRule)) throw Error('Invalid bundled site rule');
  const now = Date.now();
  return { platform, clientVersion, release: {
    schemaVersion: 1, sequence: 1, issuedAt: now, expiresAt: now + 86400000, enabled: true,
    rules: JSON.parse(JSON.stringify(BUNDLED_SITE_RULES)),
  } };
}

function profile(snapshot: SiteRuleSnapshot | null, url: string): SiteRule | null {
  if (!snapshot?.release.enabled || snapshot.release.expiresAt <= Date.now()) return null;
  const matches = snapshot.release.rules.filter(rule => siteRuleMatches(rule, url, snapshot.platform, snapshot.clientVersion))
    .sort((a, b) => b.priority - a.priority);
  const selected = matches.length && (matches.length === 1 || matches[0].priority !== matches[1].priority) ? matches[0] : null;
  return selected?.mode === 'active' ? selected : null;
}

export function localRoomNavigation(snapshot: SiteRuleSnapshot | null, value: string): boolean {
  try {
    const url = new URL(value), config = profile(snapshot, value)?.capabilities.roomNavigation;
    if (!config || url.username || url.password || url.port) return false;
    const path = decodeURIComponent(url.pathname);
    return config.localPaths.includes(path) || (path === '/' && config.entryHosts.includes(url.hostname));
  } catch { return false; }
}

export function roomEntryCandidate(snapshot: SiteRuleSnapshot | null, value: string): { url: string; readySelector: string } | null {
  try {
    const url = new URL(value), config = profile(snapshot, value)?.capabilities.roomNavigation;
    if (!config?.direct || url.protocol !== 'https:' || url.username || url.password || url.port
      || url.pathname !== '/' || url.search || url.hash || !config.entryHosts.includes(url.hostname)) return null;
    return { url: `https://${config.direct.host}/`, readySelector: config.direct.readySelector };
  } catch { return null; }
}

export function privatePlaybackPage(snapshot: SiteRuleSnapshot | null, value: string): boolean {
  try {
    const url = new URL(value), rule = profile(snapshot, value);
    return url.protocol === 'https:' && !url.username && !url.password
      && Boolean(rule?.capabilities.playbackPage?.privatePathPrefixes.some(path => url.pathname.startsWith(path)));
  } catch { return false; }
}

// Revalidate the observed route at the native navigation boundary. Reconstruct
// it from allowed fields so private search/auth query data cannot be forwarded.
export function publicPlaybackUrl(snapshot: SiteRuleSnapshot | null, page: string, value: unknown): string | null {
  if (!privatePlaybackPage(snapshot, page) || typeof value !== 'string') return null;
  try {
    const config = profile(snapshot, page)!.capabilities.playbackPage!, source = new URL(page), target = new URL(value);
    if (target.origin !== source.origin || target.username || target.password || !target.pathname.startsWith(config.playerPathPrefix)) return null;
    const id = target.pathname.slice(config.playerPathPrefix.length), token = id.slice(config.idPrefix.length);
    if (!id.startsWith(config.idPrefix) || !/^[A-Za-z0-9_-]{8,240}$/.test(token)) return null;
    const episode = target.searchParams.get(config.episodeQuery);
    if (episode !== null && !/^[1-9]\d{0,5}$/.test(episode)) return null;
    const result = new URL(config.playerPathPrefix + id, source.origin);
    if (episode) result.searchParams.set(config.episodeQuery, episode);
    return result.href;
  } catch { return null; }
}

export function canonicalPlaybackIdentityUrl(snapshot: SiteRuleSnapshot | null, value: string): string | null {
  try {
    const url = new URL(value), rule = profile(snapshot, value), config = rule?.capabilities.playbackPage;
    if (!config || url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    if (!url.pathname.startsWith(config.playerPathPrefix)) return null;
    const id = url.pathname.slice(config.playerPathPrefix.length), token = id.slice(config.idPrefix.length);
    if (!id.startsWith(config.idPrefix) || !/^[A-Za-z0-9_-]{8,240}$/.test(token)) return null;
    const canonicalHost = rule.capabilities.roomNavigation?.entryHosts?.[0] || rule.match.hosts[0] || url.hostname;
    return new URL(config.playerPathPrefix + id, `https://${canonicalHost}`).href;
  } catch { return null; }
}

// Allow a following member's WebView to complete same-site route-transfer hops
// and mirror-host redirects (e.g. kanju.ai -> kanju36.com) for the host's film,
// while still blocking arbitrary browsing, other films, or off-site navigations.
export function allowSameSiteMemberNavigation(snapshot: SiteRuleSnapshot | null, targetUrl: string, nextUrl: string): boolean {
  try {
    const target = new URL(targetUrl), next = new URL(nextUrl);
    if (target.protocol !== 'https:' || next.protocol !== 'https:' || target.username || target.password || target.port
      || next.username || next.password || next.port) return false;
    const targetRule = profile(snapshot, targetUrl), nextRule = profile(snapshot, nextUrl);
    if (!targetRule || !nextRule || targetRule.id !== nextRule.id) return false;
    const nav = nextRule.capabilities.roomNavigation;
    if (nav && nav.localPaths.includes(decodeURIComponent(next.pathname))) return true;
    const targetId = canonicalPlaybackIdentityUrl(snapshot, targetUrl);
    const nextId = canonicalPlaybackIdentityUrl(snapshot, nextUrl);
    return Boolean(targetId && nextId && targetId === nextId);
  } catch { return false; }
}

export function preferLandscapeBrowse(snapshot: SiteRuleSnapshot | null, value: string): boolean {
  try {
    const url = new URL(value);
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) return false;
    return Boolean(profile(snapshot, value)?.capabilities.viewport?.preferLandscapeBrowse);
  } catch { return false; }
}

export function desktopNavigatorPlatform(snapshot: SiteRuleSnapshot | null, value: string): SiteRuleNavigatorPlatform | null {
  try {
    const url = new URL(value);
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) return null;
    return profile(snapshot, value)?.capabilities.desktopEnvironment?.navigatorPlatform ?? null;
  } catch { return null; }
}

export function blockedSubresourceHosts(snapshot: SiteRuleSnapshot | null, value: string): string[] {
  try {
    const url = new URL(value);
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) return [];
    const hosts = profile(snapshot, value)?.capabilities.networkGuard?.blockedSubresourceHosts;
    return Array.isArray(hosts) && hosts.length ? hosts.slice() : [];
  } catch { return []; }
}

export function webviewContentMode(snapshot: SiteRuleSnapshot | null, value: string): SiteRuleContentMode | null {
  try {
    const url = new URL(value);
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) return null;
    return profile(snapshot, value)?.capabilities.viewport?.contentMode ?? null;
  } catch { return null; }
}
