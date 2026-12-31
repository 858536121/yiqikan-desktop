export declare const QQ_APP_ID = "1112545470";
export type QqAccountIntent = 'bind' | 'login';
export type QqProfile = {
    nickname?: string;
    avatarUrl?: string;
};
export type QqProfilePreview = QqProfile & {
    grant: string;
};
export declare function normalizeQqAvatarUrl(value: unknown): string | null;
export type QqVerifiedIdentity = {
    openId: string;
    unionId: string | null;
};
export declare class QqVerificationUnavailable extends Error {
}
export declare function verifyQqAccessTokenIdentity(accessToken: string): Promise<QqVerifiedIdentity | null>;
export declare function verifyQqAccessToken(accessToken: string): Promise<string | null>;
export type QqMergeIdentity = {
    provider: string;
    providerAppId: string;
    subjectHash: string;
};
export type QqMergeCandidate = {
    id: string;
    publicId: string;
    disabled: boolean;
    banned?: boolean;
    legacyId: string | null;
    createdAtMs: number;
    hasRealEmail: boolean;
    hasAppleHistory: boolean;
    hasPendingCheckout: boolean;
    activeVipExpiresAtMs: number | null;
    paidOrderCount: number;
    identities: QqMergeIdentity[];
};
export type QqMergePlan = {
    allowed: true;
    targetId: string;
    sourceId: string;
    reason: string;
} | {
    allowed: false;
    reason: string;
};
export declare function computeActiveVipUntilMs(grants: ReadonlyArray<{
    startsAtMs: number;
    expiresAtMs: number;
    revokedAtMs: number | null;
}>, nowMs: number): number | null;
export declare function planQqSplitAccountMerge(a: QqMergeCandidate, b: QqMergeCandidate, options?: {
    preferredTargetId?: string;
}): QqMergePlan;
export type StackedVipGrantMove = {
    id: string;
    startsAtMs: number;
    expiresAtMs: number;
    shifted: boolean;
};
export declare function planStackedVipGrantMoves(targetActiveUntilMs: number | null, sourceGrants: ReadonlyArray<{
    id: string;
    startsAtMs: number;
    expiresAtMs: number;
    revokedAtMs: number | null;
}>, nowMs: number): StackedVipGrantMove[];
