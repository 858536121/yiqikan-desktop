export declare const FIREWORKS_NAMESPACE = "/fireworks";
export declare const FIREWORKS_EVENTS: {
    readonly Join: "fireworks:join";
    readonly Launch: "fireworks:launch";
    readonly Count: "fireworks:count";
};
export type FireworksEventName = (typeof FIREWORKS_EVENTS)[keyof typeof FIREWORKS_EVENTS];
export type FireworksChannelMode = "room" | "plaza";
export declare const FIREWORKS_USER_NAME_MAX_LENGTH = 24;
export declare const FIREWORKS_DEFAULT_USER_NAME = "\u65E0\u540D\u70DF\u706B";
export interface FireworksHostContext {
    userName?: string | null;
    roomId?: string | null;
    userId?: string | null;
    avatarPath?: string | null;
    source?: "mobile" | "web" | "desktop";
}
export interface FireworksJoinPayload {
    mode?: FireworksChannelMode;
    roomId?: string | null;
    userName?: string | null;
    userId?: string | null;
    avatarPath?: string | null;
}
export interface FireworksLaunchPayload {
    /** Normalized horizontal viewport ratio in [0, 1]. */
    x: number;
    /** Normalized vertical viewport ratio in [0, 1]. */
    y: number;
    userName?: string | null;
    avatarPath?: string | null;
}
export interface FireworksBroadcastPayload {
    id: string;
    userName: string;
    avatarPath?: string | null;
    /** Normalized horizontal viewport ratio in [0, 1]. */
    x: number;
    /** Normalized vertical viewport ratio in [0, 1]. */
    y: number;
    mode: FireworksChannelMode;
    roomId: string | null;
    ts: number;
}
export interface FireworksCountPayload {
    count: number;
    mode: FireworksChannelMode;
    roomId: string | null;
}
export declare function sanitizeFireworksRoomId(value: unknown): string | null;
export declare function sanitizeFireworksUserName(value: unknown): string;
export declare function clampFireworksRatio(value: unknown, fallback?: number): number;
export declare function isFireworksPageUrl(rawUrl: string | null | undefined): boolean;
