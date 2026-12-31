export declare const ROOM_REACTION_KINDS: readonly ["flower", "heart", "laugh", "hug", "poke"];
export type RoomReactionKind = (typeof ROOM_REACTION_KINDS)[number];
export declare const ROOM_REACTION_MAX_BURST = 3;
export declare const ROOM_REACTION_RESONANCE_WINDOW_MS = 3200;
export declare const ROOM_REACTION_META: Record<RoomReactionKind, {
    label: string;
    verb: string;
    accentColor: string;
    softColor: string;
}>;
export interface RoomReactionPayload {
    roomId: string;
    kind: RoomReactionKind;
    /** Coalesced rapid-tap count clamped to [1, ROOM_REACTION_MAX_BURST]. */
    burst?: number;
}
export interface RoomReactionBroadcast {
    id: string;
    roomId: string;
    actorId: string;
    actorName: string;
    kind: RoomReactionKind;
    burst: number;
    createdAt: number;
}
export declare function isRoomReactionKind(value: unknown): value is RoomReactionKind;
export declare function clampRoomReactionBurst(value: unknown): number;
