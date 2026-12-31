export declare const ACTIVITY_EVENTS: {
    readonly Join: "activity:join";
    readonly Leave: "activity:leave";
    readonly Message: "activity:message";
    readonly StateSet: "activity:state_set";
    readonly StateSync: "activity:state_sync";
    readonly Presence: "activity:presence";
};
export type ActivityEventName = (typeof ACTIVITY_EVENTS)[keyof typeof ACTIVITY_EVENTS];
export type ActivityScope = "room" | "plaza";
export declare const ACTIVITY_BRIDGE_CHANNEL = "yiqikan:activity";
export declare const ACTIVITY_MAX_MESSAGE_BYTES: number;
export declare const ACTIVITY_MAX_STATE_BYTES: number;
export declare const ACTIVITY_HAPTIC_STYLES: readonly ["selection", "light", "medium", "heavy", "soft", "rigid", "success", "warning", "error"];
export type ActivityHapticStyle = (typeof ACTIVITY_HAPTIC_STYLES)[number];
export declare function isActivityHapticStyle(value: unknown): value is ActivityHapticStyle;
export interface ActivityParticipant {
    id: string;
    name: string;
    isHost?: boolean;
    avatar?: string;
    avatarPath?: string | null;
}
export declare function sanitizeActivityAvatarPath(value: unknown): string | null;
export interface ActivityRoomSnapshot {
    roomId: string | null;
    me: ActivityParticipant;
    members: ActivityParticipant[];
    isHost: boolean;
    source: "mobile" | "web" | "desktop";
}
export interface ActivityJoinPayload {
    activityId: string;
    scope?: ActivityScope;
}
export interface ActivityLeavePayload {
    activityId?: string;
}
export interface ActivityMessagePayload {
    activityId: string;
    type: string;
    payload?: unknown;
    to?: string;
}
export interface ActivityBroadcastPayload {
    id: string;
    activityId: string;
    scope: ActivityScope;
    roomId: string | null;
    from: ActivityParticipant;
    type: string;
    payload: unknown;
    ts: number;
}
export interface ActivityStateSetPayload {
    activityId: string;
    patch: Record<string, unknown>;
    replace?: boolean;
}
export interface ActivityStateSyncPayload {
    activityId: string;
    scope: ActivityScope;
    roomId: string | null;
    state: Record<string, unknown>;
    version: number;
    updatedBy?: ActivityParticipant;
    ts: number;
}
export interface ActivityPresencePayload {
    activityId: string;
    scope: ActivityScope;
    roomId: string | null;
    count: number;
    participants: ActivityParticipant[];
}
export type ActivityBridgeCommand = {
    cmd: "ready";
} | {
    cmd: "join";
    payload: ActivityJoinPayload;
} | {
    cmd: "leave";
    payload?: ActivityLeavePayload;
} | {
    cmd: "message";
    payload: ActivityMessagePayload;
} | {
    cmd: "state_set";
    payload: ActivityStateSetPayload;
};
export type ActivityBridgeEvent = {
    event: "room";
    payload: ActivityRoomSnapshot;
} | {
    event: "message";
    payload: ActivityBroadcastPayload;
} | {
    event: "state_sync";
    payload: ActivityStateSyncPayload;
} | {
    event: "presence";
    payload: ActivityPresencePayload;
};
export interface YiqikanActivitySdk {
    readonly version: number;
    readonly isAvailable: boolean;
    getRoom(): ActivityRoomSnapshot | null;
    getState(): Record<string, unknown>;
    getPresence(): ActivityPresencePayload | null;
    join(activityId: string, options?: {
        scope?: ActivityScope;
    }): void;
    leave(): void;
    send(type: string, payload?: unknown, options?: {
        to?: string;
    }): void;
    setState(patch: Record<string, unknown>, options?: {
        replace?: boolean;
    }): void;
    onRoomChange(listener: (room: ActivityRoomSnapshot) => void): () => void;
    onMessage(listener: (message: ActivityBroadcastPayload) => void): () => void;
    onStateChange(listener: (sync: ActivityStateSyncPayload) => void): () => void;
    onPresenceChange(listener: (presence: ActivityPresencePayload) => void): () => void;
    haptic?(style?: ActivityHapticStyle): void;
}
export declare function sanitizeActivityId(value: unknown): string | null;
export declare function sanitizeActivityMessageType(value: unknown): string | null;
export declare function isTrustedActivityUrl(rawUrl: string | null | undefined): boolean;
/**
 * Generates an inline bootstrap script that exposes `window.Yiqikan` inside
 * a trusted WebView (Mobile) or iframe. Transport is provided via `postCmd`.
 */
export declare function buildMobileActivityBridgeScript(room: ActivityRoomSnapshot): string;
