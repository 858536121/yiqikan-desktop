import { type SiteRuleNavigatorPlatform, type SiteRuleSnapshot } from './schema';
export declare function bundledSiteRuleSnapshot(platform: SiteRuleSnapshot['platform'], clientVersion: string): SiteRuleSnapshot;
export declare function localRoomNavigation(snapshot: SiteRuleSnapshot | null, value: string): boolean;
export declare function roomEntryCandidate(snapshot: SiteRuleSnapshot | null, value: string): {
    url: string;
    readySelector: string;
} | null;
export declare function privatePlaybackPage(snapshot: SiteRuleSnapshot | null, value: string): boolean;
export declare function publicPlaybackUrl(snapshot: SiteRuleSnapshot | null, page: string, value: unknown): string | null;
export declare function canonicalPlaybackIdentityUrl(snapshot: SiteRuleSnapshot | null, value: string): string | null;
export declare function allowSameSiteMemberNavigation(snapshot: SiteRuleSnapshot | null, targetUrl: string, nextUrl: string): boolean;
export declare function preferLandscapeBrowse(snapshot: SiteRuleSnapshot | null, value: string): boolean;
export declare function desktopNavigatorPlatform(snapshot: SiteRuleSnapshot | null, value: string): SiteRuleNavigatorPlatform | null;
