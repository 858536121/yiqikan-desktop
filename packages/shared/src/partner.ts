export const PARTNER_RELATION_TYPES = ['couple', 'bestie', 'buddy'] as const;
export type PartnerRelationType = (typeof PARTNER_RELATION_TYPES)[number];

export const PARTNER_REBIND_COOLDOWN_DAYS_DEFAULT = 7;
export const PARTNER_ONLINE_WINDOW_MS = 3 * 60 * 1000;
export const PARTNER_INVITE_TTL_MS = 24 * 60 * 60 * 1000;
export const PARTNER_INVITE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const PARTNER_INVITE_CODE_PATTERN = /^YQP[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/;
export const PARTNER_STATUS_UPDATE_EVENT = 'partner:status_update';

export const PARTNER_RELATION_META: Record<
  PartnerRelationType,
  {
    label: string;
    badge: string;
    daysPrefix: string;
    accentColor: string;
    glowColor: string;
  }
> = {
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

export function isPartnerRelationType(value: unknown): value is PartnerRelationType {
  return typeof value === 'string' && (PARTNER_RELATION_TYPES as readonly string[]).includes(value);
}

export function normalizePartnerRelationType(value: unknown, fallback: PartnerRelationType = 'couple'): PartnerRelationType {
  return isPartnerRelationType(value) ? value : fallback;
}

export function normalizePartnerInviteCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const compact = raw.normalize('NFKC').replace(/[\s-]+/g, '').toUpperCase();
  if (PARTNER_INVITE_CODE_PATTERN.test(compact)) return compact;
  return null;
}

export function formatPartnerInviteCode(code: string): string {
  const normalized = normalizePartnerInviteCode(code);
  if (!normalized) return code;
  return `${normalized.slice(0, 3)}-${normalized.slice(3, 7)}-${normalized.slice(7, 11)}`;
}

export function extractPartnerInputFromText(
  raw: string,
): { kind: 'invite_code'; value: string } | { kind: 'public_id'; value: string } | null {
  if (!raw || typeof raw !== 'string') return null;
  const normalized = raw.normalize('NFKC');

  const codeMatch = normalized.match(/YQP[\s-]?([23456789A-HJ-NP-Z]{4})[\s-]?([23456789A-HJ-NP-Z]{4})/i);
  if (codeMatch) {
    const code = normalizePartnerInviteCode(`YQP${codeMatch[1]}${codeMatch[2]}`);
    if (code) return { kind: 'invite_code', value: code };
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

export function formatPartnerDaysTogether(days: number, relationType: PartnerRelationType): string {
  const safeDays = Math.max(1, Math.floor(days));
  return `${PARTNER_RELATION_META[relationType].daysPrefix}第 ${safeDays} 天`;
}

export function formatPartnerLastSeen(lastSeenAt: number | null | undefined, now = Date.now()): string {
  if (!lastSeenAt || !Number.isFinite(lastSeenAt)) return '最近离线';
  const diffMs = Math.max(0, now - lastSeenAt);
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 30) return '刚刚来过';
  const bjOffsetMs = 8 * 3600_000;
  const dayMs = 24 * 3600_000;
  const nowDay = Math.floor((now + bjOffsetMs) / dayMs);
  const seenDay = Math.floor((lastSeenAt + bjOffsetMs) / dayMs);
  const dayDiff = nowDay - seenDay;
  if (dayDiff <= 0) return '今天来过';
  if (dayDiff === 1) return '昨天来过';
  return '最近离线';
}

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

export type PartnerUpdateReason =
  | 'room_opened'
  | 'room_updated'
  | 'room_closed'
  | 'presence'
  | 'request_received'
  | 'request_canceled'
  | 'request_rejected'
  | 'relation_bound'
  | 'relation_updated'
  | 'relation_unbound';

export interface PartnerStatusUpdatePayload {
  reason: PartnerUpdateReason;
  status: PartnerStatusResponse;
  actorNickname?: string;
  relationType?: PartnerRelationType;
  roomId?: string;
}
