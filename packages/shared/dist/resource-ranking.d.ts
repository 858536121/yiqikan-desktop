import { type RankingPlatformGroup } from './resource-discovery';
export type RankingSite = {
    id: string;
    domain: string;
    title: string;
    url: string;
    defaultPlatforms?: readonly RankingPlatformGroup[];
};
export declare const RESOURCE_DISCOVERY_DIRECTORY: readonly RankingSite[];
export declare const MAX_ALIAS_PATTERNS_PER_SITE = 20;
export declare function coWatchSite(url: string | null): RankingSite | undefined;
export declare function resourceRankingSite(siteId: string): RankingSite | undefined;
/**
 * Normalizes a single alias domain or mirror wildcard pattern (e.g. "souju.ai",
 * "kanju*.com", "libvio.*"). Returns null if invalid or overly broad (such as "*.com").
 */
export declare function normalizeAliasPattern(raw: string): string | null;
export declare function isWildcardAliasPattern(pattern: string): boolean;
export declare function aliasPatternMatches(pattern: string, targetDomainOrSiteId: string): boolean;
export declare function aliasPatternsOverlap(a: string, b: string): boolean;
