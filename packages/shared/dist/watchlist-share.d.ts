export declare const WATCHLIST_SHARE_MAX_ITEMS = 12;
export declare const WATCHLIST_SHARE_BODY_BYTES: number;
export declare const WATCHLIST_SHARE_TTL_DAYS = 30;
export declare const WATCHLIST_SHARE_ID: RegExp;
export type SharedWatchlistItem = {
    title: string;
    url: string;
    episode?: string;
};
export type SharedWatchlistInput = {
    name: string;
    items: SharedWatchlistItem[];
};
export declare function shareableWatchlistUrl(value: unknown): string | undefined;
export declare function readSharedWatchlist(value: unknown): SharedWatchlistInput | null;
export declare function sharedWatchlistIndex(value: string): number | undefined;
export declare function readSharedWatchlistIntent(url: string): {
    id: string;
    index: number;
} | null;
