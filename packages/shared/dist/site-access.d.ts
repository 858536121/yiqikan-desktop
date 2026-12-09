export interface WebSiteAccessPolicy {
    id: string;
    name: string;
    hosts: string[];
    pathPrefixes: string[];
    cookieNames: string[];
    retryMode?: 'reload' | 'partitioned-cookie';
    cleanupLegacyAliases?: boolean;
    referrerPolicy: 'no-referrer' | 'strict-origin-when-cross-origin';
}
export interface WebSiteAccessConfig {
    version: 1;
    policies: WebSiteAccessPolicy[];
}
export type SiteAccessResult = 'prepared' | 'verification-needed' | 'unsupported' | 'denied' | 'failed';
export declare const DEFAULT_WEB_SITE_ACCESS: WebSiteAccessConfig;
export declare function validateWebSiteAccess(input: unknown): input is WebSiteAccessConfig;
export declare function matchWebSiteAccess(config: WebSiteAccessConfig, url: string | null): WebSiteAccessPolicy | null;
