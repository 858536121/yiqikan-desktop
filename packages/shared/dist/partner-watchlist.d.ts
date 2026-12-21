export declare const PARTNER_WATCHLIST_UPDATE_EVENT = "partner:watchlist_update";
export declare const ROOM_WATCHLIST_SHOWCASE_EVENT = "room:watchlist_showcase";
export declare const ROOM_WATCHLIST_WANT_EVENT = "room:watchlist_want";
export declare const PARTNER_WATCHLIST_MAX_ITEMS = 120;
export declare const ROOM_WATCHLIST_SHOWCASE_MAX_ITEMS = 40;
export declare const WATCHLIST_TITLE_MAX_LENGTH = 80;
export declare const WATCHLIST_LIST_NAME_MAX_LENGTH = 30;
export declare const WATCHLIST_EPISODE_MAX_LENGTH = 40;
export interface PartnerWatchlistItem {
    id: string;
    relationId: string;
    url: string;
    episodeUrl?: string;
    episode?: string;
    contentId?: string;
    title: string;
    currentTime: number;
    duration: number;
    finished: boolean;
    watchedAt: number;
    addedByAccountId: string;
    addedByNickname: string;
    createdAt: number;
    updatedAt: number;
}
export interface PartnerWatchlistSnapshot {
    relationId: string | null;
    partnerNickname: string | null;
    items: PartnerWatchlistItem[];
    updatedAt: number;
}
export type PartnerWatchlistUpdateAction = 'added' | 'removed' | 'updated';
export interface PartnerWatchlistUpdatePayload {
    relationId: string;
    action: PartnerWatchlistUpdateAction;
    actorNickname: string;
    itemTitle?: string;
    items: PartnerWatchlistItem[];
    updatedAt: number;
}
export interface RoomWatchlistShowcaseItem {
    id: string;
    title: string;
    url: string;
    episodeUrl?: string;
    episode?: string;
    contentId?: string;
    progressText?: string;
}
export interface RoomWatchlistShowcasePayload {
    roomId: string;
    listName: string;
    isShared: boolean;
    items: RoomWatchlistShowcaseItem[];
}
export interface RoomWatchlistWantPayload {
    roomId: string;
    item: RoomWatchlistShowcaseItem;
}
export interface RoomWatchlistShowcaseBroadcast {
    id: string;
    roomId: string;
    actorId: string;
    actorName: string;
    listName: string;
    isShared: boolean;
    items: RoomWatchlistShowcaseItem[];
    createdAt: number;
}
export interface RoomWatchlistWantBroadcast {
    id: string;
    roomId: string;
    actorId: string;
    actorName: string;
    item: RoomWatchlistShowcaseItem;
    createdAt: number;
}
export interface RoomWatchlistActionResult {
    ok: boolean;
    error?: {
        code: string;
        message: string;
    };
}
export declare function partnerWatchlistMediaKey(url: string, contentId?: string | null): string | null;
export declare function sanitizeRoomWatchlistShowcaseItem(raw: unknown): RoomWatchlistShowcaseItem | null;
