export const PARTNER_RELATION_TYPES = ['couple', 'bestie', 'buddy'];
export const PARTNER_REBIND_COOLDOWN_DAYS_DEFAULT = 7;
export const PARTNER_ONLINE_WINDOW_MS = 3 * 60 * 1000;
export const PARTNER_INVITE_TTL_MS = 24 * 60 * 60 * 1000;
export const PARTNER_INVITE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const PARTNER_INVITE_CODE_PATTERN = /^YQP[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/;
export const PARTNER_RELATION_META = {
    couple: {
        label: '情侣',
        badge: '专属情侣',
        daysPrefix: '相伴看剧',
        accentColor: '#FB7185',
        glowColor: 'rgba(251, 113, 133, 0.22)',
    },
    bestie: {
        label: '密友',
        badge: '专属密友',
        daysPrefix: '一起看剧',
        accentColor: '#FBBF24',
        glowColor: 'rgba(251, 191, 36, 0.20)',
    },
    buddy: {
        label: '观影搭子',
        badge: '观影搭子',
        daysPrefix: '同频观影',
        accentColor: '#F97316',
        glowColor: 'rgba(249, 115, 22, 0.22)',
    },
};
export function isPartnerRelationType(value) {
    return typeof value === 'string' && PARTNER_RELATION_TYPES.includes(value);
}
export function normalizePartnerRelationType(value, fallback = 'couple') {
    return isPartnerRelationType(value) ? value : fallback;
}
export function normalizePartnerInviteCode(raw) {
    if (typeof raw !== 'string')
        return null;
    const compact = raw.normalize('NFKC').replace(/[\s-]+/g, '').toUpperCase();
    if (PARTNER_INVITE_CODE_PATTERN.test(compact))
        return compact;
    return null;
}
export function formatPartnerInviteCode(code) {
    const normalized = normalizePartnerInviteCode(code);
    if (!normalized)
        return code;
    return `${normalized.slice(0, 3)}-${normalized.slice(3, 7)}-${normalized.slice(7, 11)}`;
}
export function extractPartnerInputFromText(raw) {
    if (!raw || typeof raw !== 'string')
        return null;
    const normalized = raw.normalize('NFKC');
    const codeMatch = normalized.match(/YQP[\s-]?([23456789A-HJ-NP-Z]{4})[\s-]?([23456789A-HJ-NP-Z]{4})/i);
    if (codeMatch) {
        const code = normalizePartnerInviteCode(`YQP${codeMatch[1]}${codeMatch[2]}`);
        if (code)
            return { kind: 'invite_code', value: code };
    }
    const publicIdMatch = normalized.match(/YQK[\s-]?(\d{4})[\s-]?(\d{4})[\s-]?(\d{2})/i);
    if (publicIdMatch) {
        return { kind: 'public_id', value: `YQK${publicIdMatch[1]}${publicIdMatch[2]}${publicIdMatch[3]}` };
    }
    const compact = normalized.replace(/[\s-]+/g, '').toUpperCase();
    if (/^(?:YQK)?\d{10}$/.test(compact)) {
        return { kind: 'public_id', value: compact.startsWith('YQK') ? compact : `YQK${compact}` };
    }
    return null;
}
export function formatPartnerDaysTogether(days, relationType) {
    const safeDays = Math.max(1, Math.floor(days));
    return `${PARTNER_RELATION_META[relationType].daysPrefix}第 ${safeDays} 天`;
}
export function formatPartnerLastSeen(lastSeenAt, now = Date.now()) {
    if (!lastSeenAt || !Number.isFinite(lastSeenAt))
        return '最近离线';
    const diffMs = Math.max(0, now - lastSeenAt);
    const diffMin = Math.floor(diffMs / 60_000);
    if (diffMin < 5)
        return '刚刚在线';
    if (diffMin < 60)
        return `${diffMin} 分钟前在线`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24)
        return `${diffHours} 小时前在线`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays === 1) {
        const d = new Date(lastSeenAt + 8 * 3600_000);
        const hh = String(d.getUTCHours()).padStart(2, '0');
        const mm = String(d.getUTCMinutes()).padStart(2, '0');
        return `昨天 ${hh}:${mm} 在线`;
    }
    if (diffDays < 7)
        return `${diffDays} 天前在线`;
    return '7 天前在线';
}
//# sourceMappingURL=partner.js.map