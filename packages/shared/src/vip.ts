export const VIP_PRICE_FEN = 900;
export const VIP_STANDARD_PRICE_FEN = 1800;
export const VIP_QUARTER_PRICE_FEN = 2200;
export const VIP_QUARTER_STANDARD_PRICE_FEN = 5400;
export const VIP_YEAR_PRICE_FEN = 6800;
export const VIP_YEAR_STANDARD_PRICE_FEN = 21600;
export const VIP_PROMO_LABEL = '限时特惠';

export const VIP_PLAN_IDS = ['month', 'quarter', 'year'] as const;
export type VipPlanId = (typeof VIP_PLAN_IDS)[number];

export const VIP_PLAN_DURATIONS: Record<VipPlanId, number> = {
  month: 30,
  quarter: 90,
  year: 365,
};

export const VIP_PLAN_LABELS: Record<VipPlanId, string> = {
  month: '双人月卡',
  quarter: '双人季卡',
  year: '双人年卡',
};

export const VIP_PLAN_SHORT_LABELS: Record<VipPlanId, string> = {
  month: '月卡',
  quarter: '季卡',
  year: '年卡',
};

export function normalizeVipPlanId(raw: unknown): VipPlanId | null {
  if (raw === undefined || raw === null || raw === '') return 'month';
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toLowerCase();
  return (VIP_PLAN_IDS as readonly string[]).includes(key) ? (key as VipPlanId) : null;
}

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
export const VIP_DAILY_SECONDS = 3600;
export const VIP_DAILY_MINUTES = VIP_DAILY_SECONDS / 60;
export const VIP_WEB_GUEST_TRIAL_SECONDS = 900;
export const VIP_WEB_GUEST_TRIAL_MINUTES = VIP_WEB_GUEST_TRIAL_SECONDS / 60;
export const VIP_WEB_GUEST_GRACE_SECONDS = 300;
export const VIP_WEB_GUEST_HARD_LIMIT_SECONDS = VIP_WEB_GUEST_TRIAL_SECONDS + VIP_WEB_GUEST_GRACE_SECONDS;
export const VIP_DAY_MS = 86_400_000;
export const VIP_INVITE_SECONDS = 0;
export const VIP_INVITE_REWARD_DAYS = 3;
export const VIP_XHS_REWARD_DAYS = 7;
export const VIP_XHS_INITIAL_DAYS = 1;
export const VIP_XHS_RECHECK_HOURS = 24;
export const VIP_XHS_RECHECK_MS = VIP_XHS_RECHECK_HOURS * 60 * 60 * 1000;
export const VIP_XHS_COOLDOWN_DAYS = 15;
export const VIP_XHS_LIKE_WINDOW_DAYS = 7;
export const VIP_XHS_LIKE_TIER1_LIKES = 10;
export const VIP_XHS_LIKE_TIER1_TOTAL_DAYS = 14;
export const VIP_XHS_LIKE_TIER2_LIKES = 30;
export const VIP_XHS_LIKE_TIER2_TOTAL_DAYS = 30;
export const VIP_XHS_HANDLE = 'yiqikan666';
export const VIP_XHS_NICKNAME = '异起看~';
export const VIP_XHS_PROFILE_URL = 'https://xhslink.com/m/3Ollypp9zy4';
export const VIP_INVITE_CLICK_TTL_MS = 10 * 60 * 1000;
export const VIP_CO_WATCH_EVENT = 'room:vip_co_watch';
export const VIP_INVITE_QUALIFIED_EVENT = 'room:vip_invite_qualified';
export const VIP_INVITE_SHORT_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const VIP_SHORT_INVITE_PATTERN = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/;
export const VIP_REFERRAL_PATTERN = /^(?:[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}|[a-zA-Z0-9_-]{12,32})$/;

export type VipCheckoutMethod = 'alipay-app' | 'alipay-web';
export type VipReferralStatus = 'pending' | 'qualified' | 'rewarded' | 'limit' | 'expired';
export type VipXhsSubmissionStatus = 'pending' | 'approved' | 'rejected';
export type VipXhsBonusStatus = 'none' | 'scheduled' | 'granted' | 'forfeited' | 'manual';
export type VipXhsLikeBonusStatus = 'none' | 'manual' | 'partial' | 'maxed';

export interface VipXhsLikeTier {
  minLikes: number;
  totalDays: number;
}

export function splitXhsRewardDays(totalDays: number): { initialDays: number; bonusDays: number } {
  const safeTotal = Number.isInteger(totalDays) && totalDays > 0 ? totalDays : VIP_XHS_REWARD_DAYS;
  if (safeTotal <= VIP_XHS_INITIAL_DAYS) return { initialDays: safeTotal, bonusDays: 0 };
  return { initialDays: VIP_XHS_INITIAL_DAYS, bonusDays: safeTotal - VIP_XHS_INITIAL_DAYS };
}

export function resolveXhsLikeTiers(input: {
  baseRewardDays?: number;
  tier1Likes?: number | null;
  tier1TotalDays?: number | null;
  tier2Likes?: number | null;
  tier2TotalDays?: number | null;
}): VipXhsLikeTier[] {
  const base = Number.isInteger(input.baseRewardDays) && (input.baseRewardDays ?? 0) > 0
    ? input.baseRewardDays!
    : VIP_XHS_REWARD_DAYS;
  const raw: VipXhsLikeTier[] = [];
  const t1Likes = input.tier1Likes ?? VIP_XHS_LIKE_TIER1_LIKES;
  const t1Days = input.tier1TotalDays ?? VIP_XHS_LIKE_TIER1_TOTAL_DAYS;
  const t2Likes = input.tier2Likes ?? VIP_XHS_LIKE_TIER2_LIKES;
  const t2Days = input.tier2TotalDays ?? VIP_XHS_LIKE_TIER2_TOTAL_DAYS;
  if (Number.isInteger(t1Likes) && t1Likes > 0 && Number.isInteger(t1Days) && t1Days > base) {
    raw.push({ minLikes: t1Likes, totalDays: t1Days });
  }
  if (Number.isInteger(t2Likes) && t2Likes > 0 && Number.isInteger(t2Days) && t2Days > base) {
    raw.push({ minLikes: t2Likes, totalDays: t2Days });
  }
  raw.sort((a, b) => a.minLikes - b.minLikes || a.totalDays - b.totalDays);
  const tiers: VipXhsLikeTier[] = [];
  for (const tier of raw) {
    const prev = tiers[tiers.length - 1];
    if (!prev) {
      tiers.push(tier);
    } else if (tier.minLikes === prev.minLikes) {
      if (tier.totalDays > prev.totalDays) tiers[tiers.length - 1] = tier;
    } else if (tier.totalDays > prev.totalDays) {
      tiers.push(tier);
    }
  }
  return tiers;
}

export function getXhsMaxRewardDays(baseRewardDays: number, tiers: readonly VipXhsLikeTier[]): number {
  const base = Number.isInteger(baseRewardDays) && baseRewardDays > 0 ? baseRewardDays : VIP_XHS_REWARD_DAYS;
  return tiers.reduce((max, tier) => Math.max(max, tier.totalDays), base);
}

export function resolveXhsLikeTargetTotalDays(
  likeCount: number,
  baseRewardDays: number,
  tiers: readonly VipXhsLikeTier[],
): number {
  let target = Number.isInteger(baseRewardDays) && baseRewardDays > 0 ? baseRewardDays : VIP_XHS_REWARD_DAYS;
  for (const tier of tiers) {
    if (likeCount >= tier.minLikes && tier.totalDays > target) {
      target = tier.totalDays;
    }
  }
  return target;
}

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

export const DEFAULT_VIP_RUNTIME_CONFIG: VipRuntimeConfig = {
  inviteEnabled: true,
  inviteRewardDays: VIP_INVITE_REWARD_DAYS,
  inviteMaxPer30Days: 5,
  inviteWatchSeconds: VIP_INVITE_SECONDS,
  inviteIpWindowMin: 10,
  dailyFreeMinutes: VIP_DAILY_MINUTES,
  roomLimitOverride: null,
  promoLabel: VIP_PROMO_LABEL,
  priceFen: VIP_PRICE_FEN,
  standardPriceFen: VIP_STANDARD_PRICE_FEN,
  quarterPriceFen: VIP_QUARTER_PRICE_FEN,
  quarterStandardPriceFen: VIP_QUARTER_STANDARD_PRICE_FEN,
  yearPriceFen: VIP_YEAR_PRICE_FEN,
  yearStandardPriceFen: VIP_YEAR_STANDARD_PRICE_FEN,
  xhsRewardDays: VIP_XHS_REWARD_DAYS,
  xhsCooldownDays: VIP_XHS_COOLDOWN_DAYS,
  xhsLikeWindowDays: VIP_XHS_LIKE_WINDOW_DAYS,
  xhsLikeTier1Likes: VIP_XHS_LIKE_TIER1_LIKES,
  xhsLikeTier1TotalDays: VIP_XHS_LIKE_TIER1_TOTAL_DAYS,
  xhsLikeTier2Likes: VIP_XHS_LIKE_TIER2_LIKES,
  xhsLikeTier2TotalDays: VIP_XHS_LIKE_TIER2_TOTAL_DAYS,
  partnerRebindCooldownDays: 7,
  partnerShareFreeVip: false,
  roomShareFreeVip: true,
};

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

export function formatInviteReward(days?: number, benefit = 'VIP'): string {
  return days && Number.isInteger(days) && days > 0 ? `${days} 天 ${benefit}` : benefit;
}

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

export function normalizeVipInviteCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const compact = trimmed.replace(/[\s-]+/g, '').toUpperCase();
  if (VIP_SHORT_INVITE_PATTERN.test(compact)) return compact;
  if (/^[a-zA-Z0-9_-]{12,32}$/.test(trimmed)) return trimmed;
  return null;
}

export function extractVipInviteFromText(text: string): { code: string; roomId?: string; password?: string } | null {
  if (!text || typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/(?:yiqikan:\/\/vip\/invite\/|https?:\/\/[^\s/]+\/(?:vip\/invite|i)\/)([a-zA-Z0-9_-]{6,32})([^\s]*)/i);
  if (urlMatch) {
    const code = normalizeVipInviteCode(urlMatch[1]);
    if (code) {
      let roomId: string | undefined;
      let password: string | undefined;
      const queryPart = urlMatch[2] ?? '';
      const qIndex = queryPart.indexOf('?');
      if (qIndex >= 0) {
        const params = new URLSearchParams(queryPart.slice(qIndex + 1).replace(/[)\]）】。，,]+$/, ''));
        const rawRoom = params.get('room') ?? params.get('r') ?? undefined;
        if (rawRoom && /^[a-zA-Z0-9_-]{1,12}$/.test(rawRoom)) roomId = rawRoom.toLowerCase();
        const rawPwd = params.get('password') ?? params.get('p') ?? undefined;
        if (rawPwd) password = rawPwd.slice(0, 80);
      }
      return { code, roomId, password };
    }
  }

  const tokenMatch = trimmed.match(/[￥#]YQK-?([23456789A-HJ-NP-Z]{6})[￥#]/i);
  if (tokenMatch) {
    const code = normalizeVipInviteCode(tokenMatch[1]);
    if (code) {
      const roomMatch = trimmed.match(/[￥#](?!YQK-?)([a-zA-Z0-9_-]{1,12})[￥#]/i);
      const pwdMatch = trimmed.match(/(?:密码|pwd|password)[：:\s=]+([a-zA-Z0-9_-]+)/i);
      return {
        code,
        roomId: roomMatch ? roomMatch[1].toLowerCase() : undefined,
        password: pwdMatch ? pwdMatch[1].slice(0, 80) : undefined,
      };
    }
  }

  const bare = normalizeVipInviteCode(trimmed);
  if (bare) return { code: bare };
  return null;
}

export function isVipCheckoutOriginAllowed(url: URL, development: boolean) {
  if (url.username || url.password) return false;
  return url.protocol === 'https:' || (development && url.protocol === 'http:' && url.hostname === '127.0.0.1');
}

export function isAllowedXhsHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  return host === 'xhslink.com'
    || host.endsWith('.xhslink.com')
    || host === 'xhslink.cn'
    || host.endsWith('.xhslink.cn')
    || host === 'xiaohongshu.com'
    || host === 'www.xiaohongshu.com'
    || host === 'm.xiaohongshu.com';
}

export function extractXhsUrlFromText(text: string): string | null {
  if (!text || typeof text !== 'string') return null;
  const matches = text.match(/https?:\/\/[^\s<>"'`\u3000-\u303f\uff00-\uffef]+/gi);
  if (!matches) return null;
  for (const raw of matches) {
    const cleaned = raw.replace(/[)\]}>.,;:!?'"，。！？）】》]+$/, '');
    try {
      const parsed = new URL(cleaned);
      if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && isAllowedXhsHost(parsed.hostname)) {
        return parsed.href;
      }
    } catch {
      // Ignore malformed candidate URLs
    }
  }
  return null;
}

export function vipQuotaDay(now: number) {
  const offset = 8 * 60 * 60 * 1000;
  const midnight = Math.floor((now + offset) / VIP_DAY_MS) * VIP_DAY_MS - offset;
  return { day: new Date(midnight + offset).toISOString().slice(0, 10), resetAt: midnight + VIP_DAY_MS };
}

export const VIP_REDEEM_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const VIP_REDEEM_GENERATED_PATTERN = /^VIP[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}$/;
export const VIP_REDEEM_CUSTOM_PATTERN = /^[A-Z0-9]{4,24}$/;

export const VIP_REDEEM_CHANNELS = ['xhs_shop', 'xhs_promo', 'gift', 'support', 'promo'] as const;
export type VipRedeemChannel = (typeof VIP_REDEEM_CHANNELS)[number];
export type VipRedeemBatchKind = 'single' | 'multi';

export const VIP_REDEEM_CHANNEL_LABELS: Record<VipRedeemChannel, string> = {
  xhs_shop: '小红书店铺',
  xhs_promo: '小红书活动',
  gift: '赠礼 / 内测',
  support: '客服补偿',
  promo: '推广口令',
};

export function isVipRedeemChannel(value: unknown): value is VipRedeemChannel {
  return typeof value === 'string' && (VIP_REDEEM_CHANNELS as readonly string[]).includes(value);
}

export function looksLikePublicUserIdInput(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const compact = raw.normalize('NFKC').replace(/[\s-]+/g, '').toUpperCase();
  return /^(?:YQK)?\d{10}$/.test(compact);
}

export function looksLikeVipRedeemCodeInput(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const compact = raw.normalize('NFKC').replace(/[\s-]+/g, '').toUpperCase();
  return VIP_REDEEM_GENERATED_PATTERN.test(compact);
}

export function normalizeVipRedeemCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const compact = raw.normalize('NFKC').replace(/[\s-]+/g, '').toUpperCase();
  if (!compact) return null;
  // Prevent confusion with YQK + 10-digit public user IDs
  if (/^(?:YQK)?\d{10}$/.test(compact)) return null;
  if (VIP_REDEEM_GENERATED_PATTERN.test(compact)) return compact;
  if (VIP_REDEEM_CUSTOM_PATTERN.test(compact)) return compact;
  return null;
}

export function formatVipRedeemCode(code: string): string {
  const normalized = normalizeVipRedeemCode(code);
  if (!normalized) return code;
  if (VIP_REDEEM_GENERATED_PATTERN.test(normalized)) {
    return `${normalized.slice(0, 3)}-${normalized.slice(3, 7)}-${normalized.slice(7, 11)}-${normalized.slice(11, 15)}`;
  }
  return normalized;
}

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
