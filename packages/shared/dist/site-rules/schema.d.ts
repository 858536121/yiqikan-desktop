export declare const SITE_RULE_ENGINE_MAJOR = 5;
export declare const SITE_RULE_MAX_BYTES: number;
export declare const SITE_RULE_MAX_AGE_MS: number;
export type SiteRulePlatform = 'ios' | 'android' | 'extension';
export type SiteRuleMode = 'observe' | 'active';
export interface NumericSiteRuleHost {
    prefix: string;
    suffix: string;
    minDigits: number;
    maxDigits: number;
}
export interface SiteRuleEpisodeDirectory {
    expandSelector: string;
    dialogSelector: string;
    listSelector: string;
    closeSelector: string;
    episodeSelector: string;
    tabSelector: string;
    moreSelector: string;
    moreLabel: string;
}
export interface SiteRule {
    schemaVersion: 1 | 2 | 3 | 4 | 5;
    id: string;
    version: number;
    engineMajor: 1 | 2 | 3 | 4 | 5;
    platforms: SiteRulePlatform[];
    clientVersions: {
        min: string;
        max: string;
    };
    priority: number;
    match: {
        hosts: string[];
        pathPrefixes: string[];
        numericHosts?: NumericSiteRuleHost[];
    };
    mode: SiteRuleMode;
    capabilities: {
        playbackPage?: {
            event: string;
            fields: {
                active: string;
                id: string;
                title: string;
                episode: string;
            };
            episodeLabel: {
                prefix: string;
                suffix: string;
            };
            selectedEpisode?: {
                selectors: string[];
                maxChars: number;
            };
            episodeDirectory?: SiteRuleEpisodeDirectory;
            idPrefix: string;
            privatePathPrefixes: string[];
            playerPathPrefix: string;
            episodeQuery: string;
        };
        title?: {
            selectors: string[];
            maxChars: number;
        };
        mediaCandidates?: {
            selectors: string[];
            excludeWithin: string[];
        };
        roomNavigation?: {
            entryHosts: string[];
            localPaths: string[];
            direct?: {
                host: string;
                readySelector: string;
            };
        };
    };
}
export interface SiteRuleRelease {
    schemaVersion: 1;
    sequence: number;
    issuedAt: number;
    expiresAt: number;
    enabled: boolean;
    rules: SiteRule[];
}
export interface SignedSiteRuleRelease {
    format: 1;
    keyId: string;
    payload: string;
    signature: string;
}
export interface SiteRuleSnapshot {
    platform: SiteRulePlatform;
    clientVersion: string;
    release: SiteRuleRelease;
}
export declare function isSiteRuleVersion(v: unknown): v is string;
export declare function compareSiteRuleVersions(a: string, b: string): number;
export declare function siteRuleHostMatches(match: SiteRule['match'], hostname: string): boolean;
export declare function siteRuleHostsOverlap(a: SiteRule['match'], b: SiteRule['match']): boolean;
export declare function validateSiteRule(v: unknown): v is SiteRule;
export declare function validateSiteRuleRelease(v: unknown): v is SiteRuleRelease;
export declare function siteRuleMatches(rule: SiteRule, url: string, platform: SiteRulePlatform, clientVersion: string): boolean;
