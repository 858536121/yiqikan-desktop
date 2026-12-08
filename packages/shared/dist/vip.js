export const VIP_PRICE_FEN = 520;
export const VIP_STANDARD_PRICE_FEN = 990;
export const VIP_PROMO_LABEL = '圣诞限时特惠';
export const VIP_DAILY_SECONDS = 5400;
export const VIP_DAILY_MINUTES = VIP_DAILY_SECONDS / 60;
export const VIP_DAY_MS = 86_400_000;
export const VIP_INVITE_SECONDS = 600;
export const VIP_INVITE_REWARD_DAYS = 3;
export const VIP_INVITE_CLICK_TTL_MS = 10 * 60 * 1000;
export const VIP_CO_WATCH_EVENT = 'room:vip_co_watch';
export const VIP_INVITE_QUALIFIED_EVENT = 'room:vip_invite_qualified';
export const VIP_INVITE_SHORT_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const VIP_SHORT_INVITE_PATTERN = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/;
export const VIP_REFERRAL_PATTERN = /^(?:[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}|[a-zA-Z0-9_-]{12,32})$/;
export const DEFAULT_VIP_RUNTIME_CONFIG = {
    inviteEnabled: true,
    inviteRewardDays: VIP_INVITE_REWARD_DAYS,
    inviteMaxPer30Days: 3,
    inviteWatchSeconds: VIP_INVITE_SECONDS,
    inviteIpWindowMin: 10,
    dailyFreeMinutes: VIP_DAILY_MINUTES,
    roomLimitOverride: null,
    promoLabel: VIP_PROMO_LABEL,
};
export function normalizeVipInviteCode(raw) {
    if (typeof raw !== 'string')
        return null;
    const trimmed = raw.trim();
    if (!trimmed)
        return null;
    const compact = trimmed.replace(/[\s-]+/g, '').toUpperCase();
    if (VIP_SHORT_INVITE_PATTERN.test(compact))
        return compact;
    if (/^[a-zA-Z0-9_-]{12,32}$/.test(trimmed))
        return trimmed;
    return null;
}
export function extractVipInviteFromText(text) {
    if (!text || typeof text !== 'string')
        return null;
    const trimmed = text.trim();
    if (!trimmed)
        return null;
    const urlMatch = trimmed.match(/(?:yiqikan:\/\/vip\/invite\/|https?:\/\/[^\s/]+\/(?:vip\/invite|i)\/)([a-zA-Z0-9_-]{6,32})([^\s]*)/i);
    if (urlMatch) {
        const code = normalizeVipInviteCode(urlMatch[1]);
        if (code) {
            let roomId;
            let password;
            const queryPart = urlMatch[2] ?? '';
            const qIndex = queryPart.indexOf('?');
            if (qIndex >= 0) {
                const params = new URLSearchParams(queryPart.slice(qIndex + 1).replace(/[)\]）】。，,]+$/, ''));
                const rawRoom = params.get('room') ?? params.get('r') ?? undefined;
                if (rawRoom && /^[a-zA-Z0-9_-]{1,12}$/.test(rawRoom))
                    roomId = rawRoom.toLowerCase();
                const rawPwd = params.get('password') ?? params.get('p') ?? undefined;
                if (rawPwd)
                    password = rawPwd.slice(0, 80);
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
    if (bare)
        return { code: bare };
    return null;
}
export function isVipCheckoutOriginAllowed(url, development) {
    if (url.username || url.password)
        return false;
    return url.protocol === 'https:' || (development && url.protocol === 'http:' && url.hostname === '127.0.0.1');
}
export function vipQuotaDay(now) {
    const offset = 8 * 60 * 60 * 1000;
    const midnight = Math.floor((now + offset) / VIP_DAY_MS) * VIP_DAY_MS - offset;
    return { day: new Date(midnight + offset).toISOString().slice(0, 10), resetAt: midnight + VIP_DAY_MS };
}
//# sourceMappingURL=vip.js.map