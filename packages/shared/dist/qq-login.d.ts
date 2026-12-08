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
