export declare const PARTNER_RELATION_TYPES: readonly ["couple", "bestie", "buddy"];
export type PartnerRelationType = (typeof PARTNER_RELATION_TYPES)[number];
export declare const PARTNER_REBIND_COOLDOWN_DAYS_DEFAULT = 7;
export declare const PARTNER_ONLINE_WINDOW_MS: number;
export declare const PARTNER_INVITE_TTL_MS: number;
export declare const PARTNER_INVITE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export declare const PARTNER_INVITE_CODE_PATTERN: RegExp;
export declare const PARTNER_STATUS_UPDATE_EVENT = "partner:status_update";
export declare const PARTNER_RELATION_META: Record<PartnerRelationType, {
    label: string;
    badge: string;
    daysPrefix: string;
    accentColor: string;
    glowColor: string;
}>;
export declare function isPartnerRelationType(value: unknown): value is PartnerRelationType;
export declare function normalizePartnerRelationType(value: unknown, fallback?: PartnerRelationType): PartnerRelationType;
export declare function normalizePartnerInviteCode(raw: unknown): string | null;
export declare function formatPartnerInviteCode(code: string): string;
export declare function extractPartnerInputFromText(raw: string): {
    kind: 'invite_code';
    value: string;
} | {
    kind: 'public_id';
    value: string;
} | null;
export declare function formatPartnerDaysTogether(days: number, relationType: PartnerRelationType): string;
export declare function formatPartnerLastSeen(lastSeenAt: number | null | undefined, now?: number): string;
export type PartnerPresenceState = 'in_room' | 'online' | 'offline' | 'hidden';
export interface PartnerRoomWaiting {
    roomId: string;
    mediaTitle?: string | null;
    canQuickJoin: boolean;
    /** Number of members currently inside the room; >1 indicates group viewing rather than waiting solo */
    memberCount?: number;
}
export interface PartnerPeerProfile {
    accountId: string;
    publicId: string;
    nickname: string;
    avatar: string;
    avatarPath?: string | null;
}
export interface PartnerSummary {
    relationId: string;
    relationType: PartnerRelationType;
    connectedAt: number;
    daysTogether: number;
    myInvisible: boolean;
    partner: PartnerPeerProfile & {
        presence: PartnerPresenceState;
        lastSeenAt: number | null;
        room?: PartnerRoomWaiting | null;
    };
    vipSharing: {
        active: boolean;
        role: 'sponsor' | 'recipient' | 'both' | 'none';
        sharedExpiresAt: number | null;
        ownExpiresAt: number | null;
    };
}
export interface PartnerPendingRequest {
    relationId: string;
    relationType: PartnerRelationType;
    peer: PartnerPeerProfile;
    createdAt: number;
}
export interface PartnerStatusResponse {
    signedIn: boolean;
    relation: PartnerSummary | null;
    incomingRequests: PartnerPendingRequest[];
    outgoingRequest: PartnerPendingRequest | null;
    rebindCooldownUntil: number | null;
    rebindExemptPublicId?: string | null;
    rebindCooldownDays: number;
}
export interface PartnerPreviewResult {
    kind: 'public_id' | 'invite_code';
    code?: string;
    relationType?: PartnerRelationType;
    target: {
        publicId: string;
        nickname: string;
        avatar: string;
        avatarPath?: string | null;
        signedIn: boolean;
        alreadyBound: boolean;
        isSelf: boolean;
    };
}
export interface PartnerInviteLinkResult {
    code: string;
    formattedCode: string;
    relationType: PartnerRelationType;
    expiresAt: number;
    shareText: string;
}
export type PartnerUpdateReason = 'room_opened' | 'room_updated' | 'room_closed' | 'presence' | 'request_received' | 'request_canceled' | 'request_rejected' | 'relation_bound' | 'relation_updated' | 'relation_unbound';
export interface PartnerStatusUpdatePayload {
    reason: PartnerUpdateReason;
    status: PartnerStatusResponse;
    actorNickname?: string;
    relationType?: PartnerRelationType;
    roomId?: string;
}
