export declare const VIP_PRICE_FEN = 900;
export declare const VIP_STANDARD_PRICE_FEN = 1800;
export declare const VIP_QUARTER_PRICE_FEN = 2200;
export declare const VIP_QUARTER_STANDARD_PRICE_FEN = 5400;
export declare const VIP_YEAR_PRICE_FEN = 6800;
export declare const VIP_YEAR_STANDARD_PRICE_FEN = 21600;
export declare const VIP_PROMO_LABEL = "\u9650\u65F6\u7279\u60E0";
export declare const VIP_PLAN_IDS: readonly ["month", "quarter", "year"];
export type VipPlanId = (typeof VIP_PLAN_IDS)[number];
export declare const VIP_PLAN_DURATIONS: Record<VipPlanId, number>;
export declare const VIP_PLAN_LABELS: Record<VipPlanId, string>;
export declare const VIP_PLAN_SHORT_LABELS: Record<VipPlanId, string>;
export declare function normalizeVipPlanId(raw: unknown): VipPlanId | null;
export interface VipPlanOption {
    id: VipPlanId;
    label: string;
    shortLabel: string;
    durationDays: number;
    priceFen: number;
    standardPriceFen: number;
    recommended?: boolean;
    appleProductId?: string;
}
export declare const VIP_DAILY_SECONDS = 3600;
export declare const VIP_DAILY_MINUTES: number;
export declare const VIP_WEB_GUEST_TRIAL_SECONDS = 900;
export declare const VIP_WEB_GUEST_TRIAL_MINUTES: number;
export declare const VIP_WEB_GUEST_GRACE_SECONDS = 300;
export declare const VIP_WEB_GUEST_HARD_LIMIT_SECONDS: number;
export declare const VIP_DAY_MS = 86400000;
export declare const VIP_INVITE_SECONDS = 0;
export declare const VIP_INVITE_REWARD_DAYS = 3;
export declare const VIP_XHS_REWARD_DAYS = 7;
export declare const VIP_XHS_INITIAL_DAYS = 1;
export declare const VIP_XHS_RECHECK_HOURS = 24;
export declare const VIP_XHS_RECHECK_MS: number;
export declare const VIP_XHS_COOLDOWN_DAYS = 15;
export declare const VIP_XHS_LIKE_WINDOW_DAYS = 7;
export declare const VIP_XHS_LIKE_TIER1_LIKES = 10;
export declare const VIP_XHS_LIKE_TIER1_TOTAL_DAYS = 14;
export declare const VIP_XHS_LIKE_TIER2_LIKES = 30;
export declare const VIP_XHS_LIKE_TIER2_TOTAL_DAYS = 30;
export declare const VIP_XHS_HANDLE = "yiqikan666";
export declare const VIP_XHS_NICKNAME = "\u5F02\u8D77\u770B~";
export declare const VIP_XHS_PROFILE_URL = "https://xhslink.com/m/3Ollypp9zy4";
export declare const VIP_INVITE_CLICK_TTL_MS: number;
export declare const VIP_CO_WATCH_EVENT = "room:vip_co_watch";
export declare const VIP_INVITE_QUALIFIED_EVENT = "room:vip_invite_qualified";
export declare const VIP_INVITE_SHORT_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export declare const VIP_SHORT_INVITE_PATTERN: RegExp;
export declare const VIP_REFERRAL_PATTERN: RegExp;
export type VipCheckoutMethod = 'alipay-app' | 'alipay-web';
export type VipReferralStatus = 'pending' | 'qualified' | 'rewarded' | 'limit' | 'expired';
export type VipXhsSubmissionStatus = 'pending' | 'approved' | 'rejected';
export type VipXhsBonusStatus = 'none' | 'scheduled' | 'granted' | 'forfeited' | 'manual';
export type VipXhsLikeBonusStatus = 'none' | 'manual' | 'partial' | 'maxed';
export interface VipXhsLikeTier {
    minLikes: number;
    totalDays: number;
}
export declare function splitXhsRewardDays(totalDays: number): {
    initialDays: number;
    bonusDays: number;
};
export declare function resolveXhsLikeTiers(input: {
    baseRewardDays?: number;
    tier1Likes?: number | null;
    tier1TotalDays?: number | null;
    tier2Likes?: number | null;
    tier2TotalDays?: number | null;
}): VipXhsLikeTier[];
export declare function getXhsMaxRewardDays(baseRewardDays: number, tiers: readonly VipXhsLikeTier[]): number;
export declare function resolveXhsLikeTargetTotalDays(likeCount: number, baseRewardDays: number, tiers: readonly VipXhsLikeTier[]): number;
export interface VipRuntimeConfig {
    inviteEnabled: boolean;
    inviteRewardDays: number;
    inviteMaxPer30Days: number;
    inviteWatchSeconds: number;
    inviteIpWindowMin: number;
    dailyFreeMinutes: number;
    roomLimitOverride: boolean | null;
    promoLabel: string;
    priceFen?: number;
    standardPriceFen?: number;
    quarterPriceFen?: number;
    quarterStandardPriceFen?: number;
    yearPriceFen?: number;
    yearStandardPriceFen?: number;
    xhsRewardDays: number;
    xhsCooldownDays: number;
    xhsLikeWindowDays?: number;
    xhsLikeTier1Likes?: number;
    xhsLikeTier1TotalDays?: number;
    xhsLikeTier2Likes?: number;
    xhsLikeTier2TotalDays?: number;
    partnerRebindCooldownDays?: number;
    partnerShareFreeVip?: boolean;
    roomShareFreeVip?: boolean;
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
export interface VipXhsSubmissionSummary {
    id: string;
    noteUrl: string;
    noteId: string | null;
    status: VipXhsSubmissionStatus;
    autoVerified: boolean;
    rewardDays: number;
    initialDays?: number;
    bonusDays?: number;
    bonusStatus?: VipXhsBonusStatus;
    recheckAfter?: number | null;
    bonusGrantedAt?: number | null;
    recheckDetail?: string | null;
    likeCount?: number | null;
    likeBonusDays?: number;
    likeBonusStatus?: VipXhsLikeBonusStatus;
    likeCheckUrl?: string | null;
    likeCheckDetail?: string | null;
    likeCheckedAt?: number | null;
    likeBonusGrantedAt?: number | null;
    likeWindowEndsAt?: number | null;
    noteTitle?: string | null;
    rejectReason?: string | null;
    createdAt: number;
    reviewedAt?: number | null;
}
export interface VipXhsPromoStatus {
    enabled: boolean;
    rewardDays: number;
    maxRewardDays?: number;
    initialDays?: number;
    bonusDays?: number;
    recheckHours?: number;
    cooldownDays: number;
    likeWindowDays?: number;
    likeTiers?: VipXhsLikeTier[];
    canClaimLikeBonus?: boolean;
    nextEligibleAt: number | null;
    latestSubmission?: VipXhsSubmissionSummary | null;
}
export declare function formatInviteReward(days?: number, benefit?: string): string;
export interface VipStatus {
    inviteRewardDays?: number;
    inviteMaxPer30Days?: number;
    enabled: boolean;
    signedIn: boolean;
    guestTrial?: boolean;
    expiresAt: number | null;
    remainingSeconds: number;
    dailyFreeMinutes?: number;
    resetAt: number;
    roomLimitEnforced?: boolean;
    alipayAppCheckout?: boolean;
    alipayWebCheckout?: boolean;
    priceFen?: number;
    standardPriceFen?: number;
    promoLabel?: string;
    plans?: VipPlanOption[];
    appleProductId?: string;
    appleActiveProductId?: string | null;
    appleAccountToken?: string;
    appleSubscriptionExpiresAt?: number | null;
    pendingOrder?: string;
    referral?: VipIncomingReferral | null;
    canEnterInviteCode?: boolean;
    xhsPromo?: VipXhsPromoStatus;
    qqLoginEnabled?: boolean;
    vipSource?: 'own' | 'partner' | 'both';
    ownExpiresAt?: number | null;
    partnerSharedExpiresAt?: number | null;
    partnerNickname?: string | null;
}
export type VipGuestTrialPhase = 'waiting' | 'trial' | 'grace' | 'expired';
export interface VipRoomAccess {
    roomId: string;
    instanceId: string;
    hostVip: boolean;
    vipMemberIds: string[];
    partnerVipMemberIds?: string[];
    sharedMemberId: string | null;
    mode: 'host' | 'vip' | 'shared' | 'free' | 'expired';
    remainingSeconds: number;
    dailyFreeMinutes?: number;
    resetAt: number;
    deadlineAt: number | null;
    warning?: 15 | 5 | 3;
    enforced: boolean;
    guestTrial?: boolean;
    guestPhase?: VipGuestTrialPhase;
    graceDeadlineAt?: number | null;
    graceRemainingSeconds?: number;
}
export interface VipInvitation {
    code?: string;
    inviter?: string;
    expiresAt?: number;
    qualifiedAt?: number | null;
    requiresLogin?: boolean;
    rewardDays?: number;
    maxPer30Days?: number;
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
export declare function isAllowedXhsHost(hostname: string): boolean;
export declare function extractXhsUrlFromText(text: string): string | null;
export declare function vipQuotaDay(now: number): {
    day: string;
    resetAt: number;
};
export declare const VIP_REDEEM_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export declare const VIP_REDEEM_GENERATED_PATTERN: RegExp;
export declare const VIP_REDEEM_CUSTOM_PATTERN: RegExp;
export declare const VIP_REDEEM_CHANNELS: readonly ["xhs_shop", "xhs_promo", "gift", "support", "promo"];
export type VipRedeemChannel = (typeof VIP_REDEEM_CHANNELS)[number];
export type VipRedeemBatchKind = 'single' | 'multi';
export declare const VIP_REDEEM_CHANNEL_LABELS: Record<VipRedeemChannel, string>;
export declare function isVipRedeemChannel(value: unknown): value is VipRedeemChannel;
export declare function looksLikePublicUserIdInput(raw: unknown): boolean;
export declare function looksLikeVipRedeemCodeInput(raw: unknown): boolean;
export declare function normalizeVipRedeemCode(raw: unknown): string | null;
export declare function formatVipRedeemCode(code: string): string;
export interface VipRedeemPreviewTarget {
    publicId: string;
    maskedNickname: string;
    signedIn: boolean;
    providers: string[];
    vipExpiresAt: number | null;
}
export interface VipRedeemPreviewResult {
    code: string;
    formattedCode: string;
    days: number;
    channel: VipRedeemChannel;
    batchName: string;
    expiresAt: number | null;
    remainingUses: number;
    target: VipRedeemPreviewTarget | null;
}
export interface VipRedeemResult {
    ok: true;
    code: string;
    formattedCode: string;
    days: number;
    grantId: string;
    expiresAt: number;
    targetPublicId: string;
    targetMaskedNickname: string;
}
