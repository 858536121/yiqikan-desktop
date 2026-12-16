export declare const SITE_HEALTH_PLATFORMS: readonly ["web", "desktop", "ios", "android"];
export type SiteHealthPlatform = typeof SITE_HEALTH_PLATFORMS[number];
export declare const SITE_HEALTH_ERROR_CODES: readonly ["HTTP", "NETWORK", "RENDER_PROCESS", "MEDIA", "BLOCKED", "NO_PLAYER"];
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
/**
 * Extracts ONLY a clean public hostname (no path, query, fragment, or auth).
 * Returns null for internal hosts, private IPs, non-HTTP schemes, and search engines.
 */
export declare function normalizeSiteHealthHost(urlOrHost: string | null | undefined): string | null;
export declare function sanitizeSiteHealthObservation(input: unknown): Omit<SiteHealthRecord, 'at'> | null;
