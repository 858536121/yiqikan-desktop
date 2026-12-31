import { NativeModules } from 'react-native';

type PlayerDeviceSiteDataBridge = {
  clearSiteDataForHost?: (host: string) => Promise<boolean>;
};

export function extractSiteDataHost(urlOrHost: string | null | undefined): string | null {
  if (!urlOrHost || typeof urlOrHost !== 'string') return null;
  const trimmed = urlOrHost.trim();
  if (!trimmed) return null;
  try {
    const parsed = /^https?:\/\//i.test(trimmed) ? new URL(trimmed) : new URL(`https://${trimmed}`);
    const host = parsed.hostname.trim().toLowerCase().replace(/^\.+/, '');
    if (host.length < 3 || host.length > 253 || !host.includes('.')) return null;
    if (!/^[a-z0-9.-]+$/.test(host)) return null;
    return host;
  } catch {
    return null;
  }
}

/**
 * Clears WebView cookies & storage for a single host (1.46.0+ native capability).
 * Safely returns false on older 1.45.x binaries without throwing.
 */
export async function clearWebViewSiteDataForHost(urlOrHost: string | null | undefined): Promise<boolean> {
  const host = extractSiteDataHost(urlOrHost);
  if (!host) return false;
  const bridge = NativeModules.YiqikanPlayerDevice as PlayerDeviceSiteDataBridge | undefined;
  if (typeof bridge?.clearSiteDataForHost !== 'function') return false;
  try {
    return Boolean(await bridge.clearSiteDataForHost(host));
  } catch {
    return false;
  }
}
