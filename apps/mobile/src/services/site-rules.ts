import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { SiteRuleClient, SITE_RULES_ENABLED, SITE_RULE_ENGINE_MAJOR, SITE_RULE_TRUSTED_KEYS, createSiteRulePageScript, fetchSiteRuleText, bundledSiteRuleSnapshot, localRoomNavigation, roomEntryCandidate, privatePlaybackPage, publicPlaybackUrl, canonicalPlaybackIdentityUrl, allowSameSiteMemberNavigation, preferLandscapeBrowse, desktopNavigatorPlatform, blockedSubresourceHosts, webviewContentMode } from '@yiqikan/shared/site-rules';
import { resolveWebUrl } from './environment';
import { isCardEntryRule, supportsCardEntryRule, type CardEntryRule } from '@yiqikan/shared/site-entry';

const listeners = new Set<() => void>();
const storageKey = '@yiqikan/site-rules/engine-1';
// Remote delivery stays disabled until a reviewed release provisions its public key.
// Packaged JSON rules still run through the same finite engine.
// No new native dependencies; verification uses the shared pure-JS verifier.
const client = new SiteRuleClient({
  enabled: SITE_RULES_ENABLED && (Platform.OS === 'ios' || Platform.OS === 'android'),
  trustedKeys: SITE_RULE_TRUSTED_KEYS,
  platform: Platform.OS === 'ios' ? 'ios' : 'android',
  clientVersion: Constants.nativeAppVersion || Constants.expoConfig?.version || '0.0.0',
  storage: {
    getItem: () => AsyncStorage.getItem(storageKey),
    setItem: value => AsyncStorage.setItem(storageKey, value),
  },
  fetchText: async () => {
    const abort = new AbortController(), timeout = setTimeout(() => abort.abort(), 8000);
    try { return await fetchSiteRuleText(`${resolveWebUrl()}/api/site-rules/manifest?engine=${SITE_RULE_ENGINE_MAJOR}`, abort.signal); }
    finally { clearTimeout(timeout); }
  },
  onChange: () => { for (const listener of listeners) listener(); },
});

const pageSnapshot = () => {
  const platform = Platform.OS === 'ios' ? 'ios' : 'android';
  const version = Constants.expoConfig?.version || Constants.nativeAppVersion || '0.0.0';
  if (!SITE_RULES_ENABLED) return bundledSiteRuleSnapshot(platform, version);
  const remote = client.snapshot();
  if (remote) return remote;
  return client.hasSignedRelease() ? null : bundledSiteRuleSnapshot(platform, version);
};
export const siteRuleService = {
  async start() { await client.initialize(); void client.refresh(); },
  refresh: () => client.refresh(),
  pageScript: () => createSiteRulePageScript(pageSnapshot()),
  localRoomNavigation: (url: string) => localRoomNavigation(pageSnapshot(), url),
  trialRoomEntry: (url: string, rule?: CardEntryRule) => Platform.OS === 'android' && supportsCardEntryRule(url)
    && isCardEntryRule(rule) && rule.enabled && roomEntryCandidate(pageSnapshot(), url)
    ? { url: rule.directUrl, readySelector: rule.readySelector, timeoutMs: rule.timeoutMs } : null,
  privatePlaybackPage: (url: string) => privatePlaybackPage(pageSnapshot(), url),
  publicPlaybackUrl: (url: string, candidate: unknown) => publicPlaybackUrl(pageSnapshot(), url, candidate),
  canonicalPlaybackUrl: (url: string) => canonicalPlaybackIdentityUrl(pageSnapshot(), url),
  allowSameSiteMemberNavigation: (targetUrl: string, nextUrl: string) => allowSameSiteMemberNavigation(pageSnapshot(), targetUrl, nextUrl),
  preferLandscapeBrowse: (url: string) => preferLandscapeBrowse(pageSnapshot(), url),
  desktopNavigatorPlatform: (url: string) => desktopNavigatorPlatform(pageSnapshot(), url),
  blockedSubresourceHosts: (url: string) => blockedSubresourceHosts(pageSnapshot(), url),
  webviewContentMode: (url: string) => webviewContentMode(pageSnapshot(), url),
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
};
