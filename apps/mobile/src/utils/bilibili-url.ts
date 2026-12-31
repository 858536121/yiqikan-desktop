/**
 * Normalize mobile Bilibili URLs (m.bilibili.com) to desktop www.bilibili.com
 * so iOS, Android, and desktop peers share identical player DOM, episode lists,
 * and playback identity.
 */
export function normalizeBilibiliDesktopUrl(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname.toLowerCase() !== 'm.bilibili.com') return rawUrl;
    const path = parsed.pathname || '/';
    if (
      path === '/'
      || path.startsWith('/video/')
      || path.startsWith('/bangumi/play/')
      || path.startsWith('/list/')
      || path.startsWith('/cheese/play/')
    ) {
      parsed.hostname = 'www.bilibili.com';
      return parsed.toString();
    }
    return rawUrl;
  } catch {
    return rawUrl;
  }
}

export function isBilibiliUrl(rawUrl?: string | null): boolean {
  if (!rawUrl) return false;
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === 'bilibili.com' || host.endsWith('.bilibili.com');
  } catch {
    return false;
  }
}
