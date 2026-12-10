export declare const VIP_PRICE_FEN = 520;
export declare const VIP_STANDARD_PRICE_FEN = 990;
export declare const VIP_PROMO_LABEL = "\u5723\u8BDE\u9650\u65F6\u7279\u60E0";
export declare const VIP_DAILY_SECONDS = 5400;
export declare const VIP_DAILY_MINUTES: number;
export declare const VIP_DAY_MS = 86400000;
export declare const VIP_INVITE_SECONDS = 600;
export declare const VIP_INVITE_REWARD_DAYS = 3;
export declare const VIP_INVITE_CLICK_TTL_MS: number;
export declare const VIP_CO_WATCH_EVENT = "room:vip_co_watch";
export declare const VIP_INVITE_QUALIFIED_EVENT = "room:vip_invite_qualified";
export declare const VIP_INVITE_SHORT_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export declare const VIP_SHORT_INVITE_PATTERN: RegExp;
export declare const VIP_REFERRAL_PATTERN: RegExp;
export type VipCheckoutMethod = 'alipay-app' | 'alipay-web';
export type VipReferralStatus = 'pending' | 'qualified' | 'rewarded' | 'limit' | 'expired';
export interface VipRuntimeConfig {
    inviteEnabled: boolean;
    inviteRewardDays: number;
    inviteMaxPer30Days: number;
    inviteWatchSeconds: number;
    inviteIpWindowMin: number;
    dailyFreeMinutes: number;
    roomLimitOverride: boolean | null;
    promoLabel: string;
}
export declare const DEFAULT_VIP_RUNTIME_CONFIG: VipRuntimeConfig;
export interface VipIncomingReferral {
    inviter: string;
    status: VipReferralStatus;
    expiresAt: number;
    qualifiedAt?: number | null;
    requiresLogin: boolean;
    rewardDays: number;
}
export interface VipInviteMatch {
    code: string;
    inviter: string;
    roomId?: string;
    password?: string;
    source: 'ip';
}
export interface VipInviteQualifiedPayload {
    outcome: 'rewarded' | 'awaiting_login';
    role: 'invitee' | 'inviter';
    inviter?: string;
    rewardDays: number;
}
export interface VipStatus {
    enabled: boolean;
    signedIn: boolean;
    expiresAt: number | null;
    remainingSeconds: number;
    resetAt: number;
    alipayAppCheckout?: boolean;
    alipayWebCheckout?: boolean;
    appleProductId?: string;
    appleAccountToken?: string;
    pendingOrder?: string;
    referral?: VipIncomingReferral | null;
    canEnterInviteCode?: boolean;
}
export interface VipRoomAccess {
    roomId: string;
    instanceId: string;
    hostVip: boolean;
    vipMemberIds: string[];
    sharedMemberId: string | null;
    mode: 'host' | 'vip' | 'shared' | 'free' | 'expired';
    remainingSeconds: number;
    resetAt: number;
    deadlineAt: number | null;
    warning?: 15 | 5;
    enforced: boolean;
}
export interface VipInvitation {
    code?: string;
    inviter?: string;
    expiresAt?: number;
    qualifiedAt?: number | null;
    requiresLogin?: boolean;
    rewardDays?: number;
    status?: VipReferralStatus;
    rewarded?: number;
    pending?: number;
}
export declare function normalizeVipInviteCode(raw: unknown): string | null;
export declare function extractVipInviteFromText(text: string): {
    code: string;
    roomId?: string;
    password?: string;
} | null;
export declare function isVipCheckoutOriginAllowed(url: URL, development: boolean): boolean;
export declare function vipQuotaDay(now: number): {
    day: string;
    resetAt: number;
};
