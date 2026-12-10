export const VIP_PRICE_FEN = 520;
export const VIP_STANDARD_PRICE_FEN = 990;
export const VIP_PROMO_LABEL = '圣诞限时特惠';
export const VIP_DAILY_SECONDS = 5400;
export const VIP_DAILY_MINUTES = VIP_DAILY_SECONDS / 60;
export const VIP_DAY_MS = 86_400_000;
export const VIP_INVITE_SECONDS = 0;
export const VIP_INVITE_REWARD_DAYS = 3;
export const VIP_XHS_REWARD_DAYS = 7;
export const VIP_XHS_COOLDOWN_DAYS = 15;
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

export interface VipRuntimeConfig {
  inviteEnabled: boolean;
  inviteRewardDays: number;
  inviteMaxPer30Days: number;
  inviteWatchSeconds: number;
  inviteIpWindowMin: number;
  dailyFreeMinutes: number;
  roomLimitOverride: boolean | null;
  promoLabel: string;
  xhsRewardDays: number;
  xhsCooldownDays: number;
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
  xhsRewardDays: VIP_XHS_REWARD_DAYS,
  xhsCooldownDays: VIP_XHS_COOLDOWN_DAYS,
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
  noteTitle?: string | null;
  rejectReason?: string | null;
  createdAt: number;
  reviewedAt?: number | null;
}

export interface VipXhsPromoStatus {
  enabled: boolean;
  rewardDays: number;
  cooldownDays: number;
  nextEligibleAt: number | null;
  latestSubmission?: VipXhsSubmissionSummary | null;
}

export interface VipStatus {
  enabled: boolean;
  signedIn: boolean;
  expiresAt: number | null;
  remainingSeconds: number;
  resetAt: number;
  roomLimitEnforced?: boolean;
  alipayAppCheckout?: boolean;
  alipayWebCheckout?: boolean;
  appleProductId?: string;
  appleAccountToken?: string;
  appleSubscriptionExpiresAt?: number | null;
  pendingOrder?: string;
  referral?: VipIncomingReferral | null;
  canEnterInviteCode?: boolean;
  xhsPromo?: VipXhsPromoStatus;
  qqLoginEnabled?: boolean;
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
