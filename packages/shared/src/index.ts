export const ROOM_EVENTS = {
  CreateRoom: "room:create",
  JoinRoom: "room:join",
  LeaveRoom: "room:leave",
  CloseRoom: "room:close",
  UpdateRoomPassword: "room:update_password",
  UpdateMemberName: "room:update_member_name",
  KickMember: "room:kick_member",
  TransferHost: "room:transfer_host",
  StateSnapshot: "room:state_snapshot",
  StateUpdate: "room:state:update",
  PlayerEvent: "player:event",
  PlaybackSyncRequest: "player:sync_request",
  PlaybackSyncResponse: "player:sync_response",
  ChatMessage: "chat:message",
  RoomReaction: "room:reaction",
  SafetyIdentity: "safety:identity",
  AccountIdentity: "account:identity",
  AccountRefresh: "account:refresh",
  SafetyReport: "safety:report",
  SafetyBlock: "safety:block",
  SafetyBlocks: "safety:blocks",
  SafetyUnblock: "safety:unblock",
  SafetyReports: "safety:reports",
  UpdatePublicRoom: "room:update_public",
  VoiceGateway: "voice:gateway",
  VoiceGatewayResume: "voice:gateway_resume",
  VoiceJoin: "voice:join",
  VoiceSignal: "voice:signal",
  VoiceLeave: "voice:leave",
  VoiceCallAction: "voice:call_action",
  VoiceRoomState: "voice:room_state",
  VoiceCallNotice: "voice:call_notice",
  RuntimeNotice: "runtime:notice",
  VipAccess: "room:vip_access",
  Error: "room:error",
} as const;

export * from './vip';
export * from './partner';
export * from './partner-watchlist';
export * from './room-reaction';
export * from './fireworks';
export * from './activity';
export * from './voice-opus';
export * from './voice-volume';
export * from './site-search';

export type RoomEventName = (typeof ROOM_EVENTS)[keyof typeof ROOM_EVENTS];
export const YIQIKAN_PROTOCOL_VERSION = 1;
export const ROOM_ID_MAX_LENGTH = 12;
export type ReleaseChannel = "stable" | "beta" | "alpha";
export type RoomDeviceType = "ios" | "android" | "mobile" | "web" | "desktop" | "unknown";

export interface ClientRuntimeInfo {
  appName: string;
  appVersion: string;
  hotVersion: string | null;
  protocolVersion: number;
  platform: "desktop" | "web" | "mobile";
  /** Optional for older mobile clients; sent only with the connection handshake. */
  os?: "ios" | "android";
  releaseChannel: ReleaseChannel;
}

export interface ClientSessionAuth {
  client?: ClientRuntimeInfo;
  sessionId?: string;
  supportsSafety?: boolean;
  supportsManagedVoice?: boolean;
  supportsVoiceGateway?: boolean;
  supportsVoiceCall?: boolean;
  safetyToken?: string;
  /** V2 always requires a single-use device proof. Invalid V2 never falls back to V1. */
  accountProof?: AccountProof;
}

export interface AccountProof { accessToken: string; challengeId: string; signature: string }
export type SupportOperation = 'enable' | 'clearRestriction';
export const SUPPORT_OPERATION_LABELS: Record<SupportOperation, string> = {
  enable: '启用账号', clearRestriction: '解除禁言或封禁',
};
export function getSupportOperation(action: unknown, restriction?: unknown): SupportOperation | null {
  return action === 'enable' ? 'enable' : action === 'restriction' && restriction === 'clear' ? 'clearRestriction' : null;
}
export function normalizeSupportCode(value: string): string | null {
  const compact = value.normalize('NFKC').replace(/[\s-]/g, '').toUpperCase();
  return /^[A-HJ-NP-Z2-9]{8}$/.test(compact) ? compact : null;
}
export interface SupportCodeResult {
  userId: string;
  publicId: string;
  code: string;
  expiresAt: number;
  expiresInSeconds: number;
}
export interface SupportGrantResult {
  token: string;
  publicId: string;
  operation: SupportOperation;
  expiresAt: number;
  expiresInSeconds: number;
}
/** Public support information. This never grants account or room access. */
export interface ClientAccountSummary {
  userId: string;
  publicId: string;
  disabled: boolean;
  deviceRevoked: boolean;
  restriction: SafetyRestriction | null;
  nickname?: string;
  avatar?: ProfileAvatar;
  avatarId?: string | null;
  avatarPath?: string | null;
  profileUpdatedAt?: number | null;
  profileEditable?: boolean;
  loginProvider?: 'apple' | 'qq' | 'email';
}
export const PROFILE_AVATARS = ['yi', 'moon', 'mountain', 'sea'] as const;
export type ProfileAvatar = typeof PROFILE_AVATARS[number];
export const FEEDBACK_CATEGORIES = ['playback', 'room', 'account', 'suggestion'] as const;
export const FEEDBACK_CATEGORY_LABELS = { playback: '播放与同步', room: '房间与连麦', account: '账号与限制', suggestion: '建议与其他' } as const;
export type FeedbackCategory = typeof FEEDBACK_CATEGORIES[number];
export const FEEDBACK_STATUS_LABELS = { pending: '待处理', processing: '处理中', replied: '已回复', closed: '已结束' } as const;
export type FeedbackStatus = keyof typeof FEEDBACK_STATUS_LABELS;
export const FEEDBACK_MAX_ATTACHMENTS = 3;
export interface FeedbackDiagnostics {
  platform: string;
  osVersion: string;
  model: string;
  appVersion: string;
  bundleVersion: string;
  errorCode: string;
  siteHost?: string;
  roomState?: string;
  voiceState?: string;
  recentErrors?: string[];
}
export interface ClientFeedbackItem {
  id: string;
  reference: string;
  category: FeedbackCategory;
  description: string;
  status: FeedbackStatus;
  reply: string | null;
  attachments?: string[];
  createdAt: number;
  updatedAt: number;
}
export interface ClientFeedbackPage { items: ClientFeedbackItem[]; nextCursor: string | null }
export function normalizePublicUserId(value: string): string | null {
  const compact = value.normalize('NFKC').replace(/[\s-]/g, '').toUpperCase();
  const candidate = /^\d{10}$/.test(compact) ? `YQK${compact}` : compact;
  return /^YQK\d{10}$/.test(candidate) ? candidate : null;
}
export function formatPublicUserId(value: string): string {
  const id = normalizePublicUserId(value);
  return id ? `${id.slice(0, 3)} ${id.slice(3, 7)} ${id.slice(7, 11)} ${id.slice(11)}` : value;
}
export function isClientAccountSummary(value: unknown): value is ClientAccountSummary {
  if (!value || typeof value !== 'object') return false;
  const v = value as ClientAccountSummary;
  return typeof v.userId === 'string' && v.userId.length > 0 && v.userId.length <= 128 &&
    typeof v.publicId === 'string' && normalizePublicUserId(v.publicId) === v.publicId &&
    typeof v.disabled === 'boolean' && typeof v.deviceRevoked === 'boolean' &&
    (v.nickname === undefined || (typeof v.nickname === 'string' && v.nickname.length > 0 && v.nickname.length <= 30)) &&
    (v.avatar === undefined || PROFILE_AVATARS.includes(v.avatar)) &&
    (v.avatarId === undefined || v.avatarId === null || (typeof v.avatarId === 'string' && /^[a-f0-9-]{36}$/.test(v.avatarId))) &&
    (v.avatarPath === undefined || v.avatarPath === null || (typeof v.avatarPath === 'string' && /^\/api\/client-avatar\/image\/[a-f0-9-]{36}$/.test(v.avatarPath))) &&
    (v.profileUpdatedAt === undefined || v.profileUpdatedAt === null || (Number.isSafeInteger(v.profileUpdatedAt) && v.profileUpdatedAt > 0)) &&
    (v.loginProvider === undefined || ['qq', 'email', 'apple'].includes(v.loginProvider)) &&
    (v.profileEditable === undefined || typeof v.profileEditable === 'boolean') &&
    (v.restriction === null || Boolean(v.restriction && ['ban', 'mute'].includes(v.restriction.action) &&
      Number.isSafeInteger(v.restriction.until) && v.restriction.until > 0));
}
export type SecurityRule = 'connect' | 'register' | 'packet' | 'createRoom' | 'joinRoom' | 'chatMessage' | 'safety';
/** Source windows are independently releasable; request-window audits count a
 * blocked request once even when it exceeded several source quotas. */
export interface SecurityLimitIncident {
  id: string;
  rule: SecurityRule;
  targetId: string;
  count: number;
  blockedUntil: number;
  lastSeenAt: number;
  firstSeenAt?: number;
  windowStartedAt?: number;
  countScope?: 'source-window' | 'request-window';
  sources?: string[];
  client?: Partial<ClientRuntimeInfo>;
  /** Counts of packet types within the primary source window; no payloads. */
  events?: Record<string, number>;
}
export interface SecurityPolicy {
  allowLegacy: boolean;
  registrationEnabled: boolean;
  roomCreationEnabled: boolean;
  limits: Record<SecurityRule, { limit: number; windowSeconds: number }>;
}
export const DEFAULT_SECURITY_POLICY: SecurityPolicy = {
  allowLegacy: true, registrationEnabled: true, roomCreationEnabled: true,
  limits: {
    connect: { limit: 60, windowSeconds: 60 }, register: { limit: 20, windowSeconds: 3600 },
    packet: { limit: 120, windowSeconds: 10 },
    createRoom: { limit: 4, windowSeconds: 60 }, joinRoom: { limit: 10, windowSeconds: 60 },
    chatMessage: { limit: 12, windowSeconds: 10 }, safety: { limit: 30, windowSeconds: 60 },
  },
};

export const SAFETY_REASONS = ['骚扰辱骂', '不当内容', '广告诈骗', '侵权内容', '其他'] as const;
export interface SafetyReportInput {
  requestId: string;
  roomId: string;
  targetId: string;
  messageId?: string;
  reason: (typeof SAFETY_REASONS)[number];
  details: string;
}
export interface SafetyReport extends SafetyReportInput {
  id: string;
  reporterId: string;
  targetName: string;
  evidence?: { message: string; createdAt: number };
  createdAt: number;
  status: 'pending' | 'reviewing' | 'resolved';
  result?: string;
  handledBy?: string;
  handledAt?: number;
  resolvedAt?: number;
  handledAction?: SafetyDecision['action'];
}
export interface SafetyRestriction { action: 'mute' | 'ban'; until: number }
export interface SafetyReviewReport extends SafetyReport { restriction: SafetyRestriction | null }
export interface SafetyBlock { targetId: string; targetName: string; createdAt: number }
export interface SafetyDecision {
  status: SafetyReport['status'];
  result: string;
  action: 'none' | 'mute' | 'ban';
}
export type SafetyResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

export interface UpdateReservationConfig {
  enabled: boolean;
  checkOnLaunch: boolean;
  allowPrerelease: boolean;
  feedUrl: string | null;
}

export interface RemoteConfigReservationConfig {
  enabled: boolean;
  url: string | null;
  refreshIntervalMs: number;
}

export interface MobileReleaseConfig {
  /** Effective OTA switch for the requesting platform and native binary version. */
  otaEnabled?: boolean;
  appMinVersion: string | null;
  appDownloadUrl: string | null;
  forceAppUpdate: boolean;
  iosAppMinVersion?: string | null;
  iosAppStoreUrl?: string | null;
  iosForceAppUpdate?: boolean;
  bundleVersion: string | null;
  bundleUrl: string | null;
  bundleHash?: string | null;
  releaseNotes?: string | null;
  updateMode?: "silent" | "prompt";
}

/** Accept a specific App Store product page, never an APK or a third-party download page. */
export function normalizeAppStoreUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        !['apps.apple.com', 'itunes.apple.com'].includes(url.hostname) ||
        !/\/id\d+\/?$/.test(url.pathname)) return null;
    return url.toString();
  } catch { return null; }
}

/** Stable iOS app versions use three numeric components, without a v prefix or prerelease suffix. */
export function normalizeIosAppVersion(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const version = value.trim();
  if (!/^\d+\.\d+\.\d+$/.test(version) ||
      !version.split('.').every(part => Number.isSafeInteger(Number(part)))) return null;
  return version;
}

export interface IosReviewConfig {
  reviewVersion: string;
  isReviewing: boolean;
  whitelistUrls: string[];
}

export type MobilePlatform = 'ios' | 'android';
export interface RecommendedSite {
  entryRule?: import('./site-entry').CardEntryRule;
  searchUrl?: string;
  searchAutofill?: import('./site-search').SiteSearchAutofill;
  name: string;
  url: string;
  color: string;
  tag: string;
  desc?: string;
  platforms?: ('web' | MobilePlatform)[];
}
export interface MobileVersionSettings {
  /** null inherits the platform default, or the global setting for defaults. */
  searchEngine: { name: string; templateUrl: string } | null;
  /** null inherits; [] deliberately hides all homepage cards. */
  recommendSites: RecommendedSite[] | null;
  otaEnabled: boolean;
  /** Controls whether the Xiaohongshu check-in VIP reward UI is shown for this platform/version. */
  xhsPromoEnabled?: boolean;
  /** Controls whether QQ one-tap login UI is shown for this platform/version (requires native SDK). */
  qqLoginEnabled?: boolean;
  /** Controls whether the "他们都在用" resource discovery entry & third-party rankings are shown for this platform/version. */
  discoveryEnabled?: boolean;
  /**
   * Non-destructive master review switch. When true, server resolution locks OTA, QQ login,
   * XHS promo, discovery, and third-party sites to the review-safe whitelist while preserving
   * the underlying production settings for instant one-click restoration on approval.
   */
  reviewMode?: boolean;
}
export interface MobileVersionRule extends MobileVersionSettings { version: string }
export type MobileVersionPolicies = Record<MobilePlatform, {
  defaults: MobileVersionSettings;
  versions: MobileVersionRule[];
  /** Custom homepage whitelist shown while reviewMode is active; null/undefined uses safe defaults (local + Bilibili). */
  reviewSites?: RecommendedSite[] | null;
}>;
export interface MobileVersionMutation {
  platform: MobilePlatform;
  /** null targets platform defaults. */
  version: string | null;
  /** null deletes an exact version rule. */
  settings: MobileVersionSettings | null;
}
export interface MobileReviewAction {
  action: 'enter' | 'approve';
  platform: MobilePlatform;
  version: string;
}
export interface MobileReviewSitesMutation {
  platform: MobilePlatform;
  /** null resets back to the built-in review whitelist (local + Bilibili). */
  sites: RecommendedSite[] | null;
}
export function normalizeMobileAppVersion(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const version = value.trim().replace(/^v/i, '');
  if (!/^\d+\.\d+\.\d+$/.test(version)) return null;
  const parts = version.split('.').map(Number);
  return parts.every(Number.isSafeInteger) ? parts.join('.') : null;
}

export interface ExtensionReleaseConfig {
  version: string | null;
  downloadUrl: string | null;
  hash?: string | null;
  forceUpdate?: boolean;
  releaseNotes?: string | null;
  updateMode?: "silent" | "prompt";
}

export interface AppReleaseConfig {
  shellMinVersion: string | null;
  forceShellUpdate: boolean;
  rendererVersion: string | null;
  rendererUrl: string | null;
  mobile?: MobileReleaseConfig | null;
  extension?: ExtensionReleaseConfig | null;
}

export interface DesktopRuntimeContext {
  client: ClientRuntimeInfo;
  updates: UpdateReservationConfig;
  remoteConfig: RemoteConfigReservationConfig;
}

export interface ServerCompatibilityConfig {
  minimumDesktopVersion: string | null;
  suggestedDesktopVersion: string | null;
  enforceMinimumDesktopVersion: boolean;
  minimumProtocolVersion: number;
}

export interface ServerRuntimeInfo {
  serverName: string;
  serverVersion: string;
  protocolVersion: number;
  compatibility: ServerCompatibilityConfig;
  updates: Omit<UpdateReservationConfig, "checkOnLaunch">;
  remoteConfig: RemoteConfigReservationConfig;
}

export interface RuntimeNoticePayload {
  code: "UPDATE_RECOMMENDED" | "UPDATE_REQUIRED" | "PROTOCOL_MISMATCH";
  severity: "info" | "warning" | "error";
  message: string;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  actorId: string;
  actorName: string;
  kind: "text" | "system";
  message: string;
  createdAt: number;
  cardType?: "watchlist_showcase" | "watchlist_want";
  watchlistCard?: {
    listName: string;
    isShared: boolean;
    items: import("./partner-watchlist").RoomWatchlistShowcaseItem[];
  };
  wantItem?: import("./partner-watchlist").RoomWatchlistShowcaseItem;
}

export interface MemberPresence {
  avatar?: string;
  avatarPath?: string | null;
  id: string;
  name: string;
  isHost: boolean;
  joinedAt: number;
  lastSeenAt: number;
  /** Optional for backward compatibility; omitted or true means online, false means disconnected within reconnect grace. */
  online?: boolean;
}

// A host-generated playback generation, independent of CDN URLs and tokens.
export interface PlaybackSource {
  id?: string;
  label: string;
}

export interface PlaybackMedia {
  id: string;
  pageUrl: string;
  contentId?: string;
  title?: string;
  episode?: { label: string; url?: string };
  source?: PlaybackSource;
}

export function normalizePlaybackSourceLabel(label?: string | null): string {
  return String(label || "").replace(/\s+/g, "").toLowerCase();
}

export function samePlaybackSource(a?: PlaybackSource | null, b?: PlaybackSource | null): boolean {
  if (!a || !b) return true;
  const la = normalizePlaybackSourceLabel(a.label);
  const lb = normalizePlaybackSourceLabel(b.label);
  if (la && lb) return la === lb;
  if (a.id && b.id) return a.id === b.id;
  return true;
}

export function hasPlaybackDurationMismatch(hostDuration?: number | null, localDuration?: number | null): boolean {
  if (typeof hostDuration !== "number" || typeof localDuration !== "number") return false;
  if (!Number.isFinite(hostDuration) || !Number.isFinite(localDuration)) return false;
  if (hostDuration < 60 || localDuration < 60) return false;
  return Math.abs(hostDuration - localDuration) >= 2;
}

export interface PlaybackState {
  url: string | null;
  pageTitle: string | null;
  paused: boolean;
  currentTime: number;
  playbackRate: number;
  duration: number | null;
  syncId: number;
  updatedAt: number;
  media?: PlaybackMedia | null;
}

export interface PublicRoomMeta {
  isPublic: boolean;
  title: string;
  hostUserId: string;
  hostNickname: string;
  publishedAt: number;
  updatedAt: number;
}

export interface RoomState {
  id: string;
  // Optional for older servers/clients. Distinguishes reused room IDs and stale snapshots.
  instanceId?: string;
  // Assigned once by the room server. Older snapshots use the legacy channel.
  voiceChannelId?: string;
  voiceProvider?: "managed";
  revision?: number;
  hostId: string;
  hostName: string;
  hasPassword: boolean;
  members: MemberPresence[];
  chatMessages: ChatMessage[];
  playback: PlaybackState;
  publicMeta?: PublicRoomMeta | null;
}

export function resolveVoiceChannelId(room: Pick<RoomState, "id" | "voiceChannelId">): string {
  return room.voiceChannelId || `yiqikan_${room.id}`;
}

export type VoiceSignalMethod = "turn" | "publish" | "subscribe" | "answer" | "trickle";
export type ManagedVoiceProvider = "kraken" | "videotogether";
export interface VoiceAssignment { provider: ManagedVoiceProvider }
export type VoiceFailureCode = "VOICE_BUSY" | "VOICE_ROOM_FULL" | "VOICE_UNAVAILABLE" | "VOICE_SESSION_EXPIRED"
  | "VOICE_LOGIN_REQUIRED" | "VOICE_HOST_REQUIRED" | "VOICE_DEVICE_REQUIRED" | "VOICE_HOST_BUSY" | "VOICE_RATE_LIMITED";
export const VOICE_FAILURE_MESSAGE: Record<VoiceFailureCode, string> = {
  VOICE_BUSY: "当前语音繁忙，请稍后重试",
  VOICE_ROOM_FULL: "本房语音席位已满",
  VOICE_UNAVAILABLE: "当前语音暂不可用，请稍后重试",
  VOICE_SESSION_EXPIRED: "语音连接已失效，请重新连麦",
  VOICE_LOGIN_REQUIRED: "请先登录异起看账号，再开启高清语音连麦",
  VOICE_HOST_REQUIRED: "请等待房主开启语音",
  VOICE_DEVICE_REQUIRED: "请先完成设备验证，再加入语音",
  VOICE_HOST_BUSY: "此账号已有一个语音房开启，请结束后重试",
  VOICE_RATE_LIMITED: "开启语音过于频繁，请稍后重试",
};
export interface VoiceJoinRequest { roomInstanceId: string; requestId: string }
export interface VoiceSignalRequest { requestId: string; method: VoiceSignalMethod; payload?: string }
export interface VoiceLeaveRequest { requestId: string }
export type VoiceReply<T = undefined> = { ok: true; data?: T } | { ok: false; code: VoiceFailureCode };

export type VoiceSessionMode = "idle" | "waiting" | "ringing" | "active";

export interface VoiceParticipantState {
  userId: string;
  name: string;
  muted: boolean;
  reconnecting?: boolean;
  joinedAt: number;
}

export interface VoiceRoomSnapshot {
  roomId: string;
  roomInstanceId?: string;
  mode: VoiceSessionMode;
  maxSeats: number | null;
  initiatorId?: string;
  initiatorName?: string;
  startedAt?: number;
  expiresAt?: number;
  participants: VoiceParticipantState[];
  pendingConnectIds?: string[];
}

export type VoiceCallActionPayload =
  | { type: "request"; muted?: boolean }
  | { type: "accept"; muted?: boolean }
  | { type: "decline" }
  | { type: "cancel" }
  | { type: "hangup" }
  | { type: "sync_state"; connected: boolean; muted: boolean; reconnecting?: boolean };

export type VoiceCallActionReply = { ok: true; state?: VoiceRoomSnapshot } | { ok: false; code?: string; message?: string };

export interface VoiceCallNoticePayload {
  gatewayManaged?: boolean;
  kind: "connect" | "disconnect" | "declined" | "timeout" | "ended" | "busy";
  roomId: string;
  roomInstanceId?: string;
  message?: string;
  initialMuted?: boolean;
  actorId?: string;
  actorName?: string;
}

export interface ManagedVoiceCall {
  ready: Promise<VoiceAssignment>;
  signal(method: string, params: unknown[]): Promise<unknown>;
  isCurrent(): boolean;
  close(): void;
}

export type OpenManagedVoice = ((roomInstanceId: string) => ManagedVoiceCall) & {
  viaGateway?: (instance?: string) => boolean;
  waitForReady?: (timeoutMs?: number) => Promise<boolean>;
  onReconnect?: (listener: () => void) => () => void;
  nudgeReconnect?: () => void;
};

interface VoiceSocket {
  readonly id?: string;
  readonly connected: boolean;
  timeout(ms: number): { emitWithAck(event: string, request: unknown): Promise<VoiceReply<unknown>> };
  emit(event: string, request: VoiceLeaveRequest): unknown;
}

export function openManagedVoice(socket: VoiceSocket, roomInstanceId: string): ManagedVoiceCall {
  const requestId = globalThis.crypto?.randomUUID?.() ?? `voice-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const socketId = socket.id;
  let closed = false;
  const isCurrent = () => !closed && !!socketId && socket.connected && socket.id === socketId;
  const send = async (event: string, request: VoiceJoinRequest | VoiceSignalRequest) => {
    if (!isCurrent()) throw new Error(VOICE_FAILURE_MESSAGE.VOICE_SESSION_EXPIRED);
    const reply = await socket.timeout(6500).emitWithAck(event, request).catch(() => { throw new Error('语音服务响应超时，请重试'); });
    if (!isCurrent()) throw new Error(VOICE_FAILURE_MESSAGE.VOICE_SESSION_EXPIRED);
    if (!reply?.ok) throw new Error(VOICE_FAILURE_MESSAGE[reply?.code] ?? VOICE_FAILURE_MESSAGE.VOICE_UNAVAILABLE);
    return reply.data;
  };
  return {
    ready: send(ROOM_EVENTS.VoiceJoin, { requestId, roomInstanceId }).then(data => {
      const provider = (data as VoiceAssignment | undefined)?.provider;
      if (provider !== "kraken" && provider !== "videotogether") throw new Error(VOICE_FAILURE_MESSAGE.VOICE_UNAVAILABLE);
      return { provider };
    }),
    async signal(method, params) {
      if (method !== 'turn' && method !== 'publish' && method !== 'subscribe' && method !== 'answer' && method !== 'trickle') {
        throw new Error(VOICE_FAILURE_MESSAGE.VOICE_UNAVAILABLE);
      }
      const argument = method === 'publish' ? params[2] : method === 'answer' || method === 'trickle' ? params[3] : undefined;
      return send(ROOM_EVENTS.VoiceSignal, { requestId, method, payload: typeof argument === 'string' ? argument : undefined });
    },
    isCurrent,
    close() {
      if (isCurrent()) socket.emit(ROOM_EVENTS.VoiceLeave, { requestId });
      closed = true;
    },
  };
}

export interface CreateRoomPayload {
  telemetryRequestId?: string;
  roomId?: string;
  userName: string;
  password?: string;
  initialPlayback?: Partial<PlaybackState>;
  /** When true, join the caller's bound partner's active quick-joinable room instead of creating a second room. */
  partnerWaiting?: boolean;
}

export interface JoinRoomPayload {
  telemetryRequestId?: string;
  roomId: string;
  userName: string;
  password?: string;
  partnerJoin?: boolean;
}

export interface LeaveRoomPayload {
  roomId: string;
  force?: boolean;
}

export interface CloseRoomPayload {
  roomId: string;
  reason?: 'moderation' | 'vip-quota';
}

export interface UpdateRoomPasswordPayload {
  roomId: string;
  password?: string;
}

export interface UpdateMemberNamePayload {
  roomId: string;
  userName: string;
}

export interface UpdatePublicRoomPayload {
  roomId: string;
  isPublic: boolean;
  title?: string;
  authToken?: string;
}

export interface PublicRoomSummary {
  roomId: string;
  title: string;
  hostNickname: string;
  memberCount: number;
  hasPassword: boolean;
  pageTitle: string | null;
  paused: boolean;
  updatedAt: number;
  publishedAt: number;
}

export interface KickMemberPayload {
  roomId: string;
  targetId: string;
}

export interface TransferHostPayload {
  roomId: string;
  targetId: string;
}

export interface ChatMessagePayload {
  roomId: string;
  message: string;
  kind?: "text" | "system";
}

export type PlayerAction = "load_url" | "navigate" | "reload" | "media_change" | "play" | "pause" | "seek" | "rate_change" | "video_sync";

export interface PlayerEventPayload {
  roomId: string;
  actorId: string;
  action: PlayerAction;
  url?: string | null;
  pageTitle?: string | null;
  currentTime?: number;
  playbackRate?: number;
  paused?: boolean;
  duration?: number | null;
  syncId?: number;
  localTimestamp?: number;
  allowResume?: boolean;
  media?: PlaybackMedia | null;
}

export interface PlaybackSyncRequestPayload {
  roomId: string;
  requesterId: string;
  /** Optional opaque request ID for direct member/host clock measurement. */
  clockProbeId?: string;
}

export interface PlaybackClockReply {
  id: string;
  /** Host wall-clock milliseconds, independent of localTimestamp's legacy units. */
  receivedAt: number;
  sentAt: number;
  /** Host processing duration measured with a monotonic clock. */
  elapsedMs: number;
}

export interface PlaybackSyncResponsePayload {
  roomId: string;
  /** Server-stamped authority; optional for older servers. */
  hostId?: string;
  requesterId: string;
  currentTime: number;
  playbackRate: number;
  paused: boolean;
  duration?: number | null;
  syncId: number;
  localTimestamp: number;
  allowResume: boolean;
  media?: PlaybackMedia | null;
  clockReply?: PlaybackClockReply;
}

export interface ServerErrorPayload {
  telemetryRequestId?: string;
  code: string;
  message: string;
  roomId?: string;
}

export type ChatMessageResult = { ok: true } | { ok: false; error: ServerErrorPayload };

function parseVersionPart(value: string) {
  const normalized = value.trim().split("-")[0] ?? "";
  return normalized
    .split(".")
    .map((part) => Number.parseInt(part, 10))
    .filter((part) => Number.isFinite(part));
}

export function compareVersions(left: string, right: string) {
  const leftParts = parseVersionPart(left);
  const rightParts = parseVersionPart(right);
  const length = Math.max(leftParts.length, rightParts.length);

  for (let index = 0; index < length; index += 1) {
    const leftPart = leftParts[index] ?? 0;
    const rightPart = rightParts[index] ?? 0;

    if (leftPart > rightPart) return 1;
    if (leftPart < rightPart) return -1;
  }

  return 0;
}

export function isVersionAtLeast(version: string, minimumVersion: string) {
  return compareVersions(version, minimumVersion) >= 0;
}

export function normalizeRoomIdInput(value: unknown) {
  if (typeof value !== "string") return "";
  return value.trim().toLowerCase().slice(0, ROOM_ID_MAX_LENGTH);
}

export function createInitialPlaybackState(): PlaybackState {
  return {
    url: null,
    pageTitle: null,
    paused: true,
    currentTime: 0,
    playbackRate: 1,
    duration: null,
    syncId: 0,
    updatedAt: Date.now(),
  };
}

/* ------------------------------------------------------------------ */
/*  Telemetry & Analytics Types                                       */
/* ------------------------------------------------------------------ */

export type TelemetryPlatform =
  | "desktop_mac_arm64"
  | "desktop_mac_x64"
  | "desktop_windows"
  | "desktop_linux"
  | "mobile_android"
  | "mobile_ios"
  | "web_windows"
  | "web_mac"
  | "web_mobile"
  | "web_linux"
  | "web_other"
  | "web"
  | "web_chrome"
  | "web_safari"
  | "web_firefox"
  | "web_edge"
  | "unknown";

export const TELEMETRY_EVENTS = {
  // Web events
  WebPageView: "web:page_view",
  WebDownloadClick: "web:download_click",
  WebStoreClick: "web:store_click",
  WebDownloadGuideOpen: "web:download_guide_open",
  WebAppOpenAttempt: "web:app_open_attempt",
  WebBrowserGuideOpen: "web:browser_guide_open",
  WebFeatureClick: "web:feature_click",
  WebExtensionDetected: "web:extension_detected",
  WebExtensionMissing: "web:extension_missing",

  // Auth events
  AuthSendCode: "auth:send_code",
  AuthLoginSuccess: "auth:login_success",
  AuthRegisterSuccess: "auth:register_success",
  AuthDesktopGrant: "auth:desktop_grant",

  // App & Session Lifecycle
  AppLaunch: "app:launch",
  AppHeartbeat: "app:heartbeat",
  AppExit: "app:exit",

  // Room lifecycle
  RoomCreate: "room:create",
  RoomJoin: "room:join",
  RoomLeave: "room:leave",

  // Playback & Video Sniffing
  BrowserNavigate: "browser:navigate",
  VideoSniffResult: "video:sniff_result",
  PlaybackSyncAction: "playback:sync_action",

  // Voice & Interaction
  VoiceJoin: "voice:join",
  VoiceConnected: "voice:connected",
  VoiceLeave: "voice:leave",
  ChatSendMessage: "chat:send_message",

  // VIP conversion funnel
  VipLimitHit: "vip:limit_hit",
  VipPanelView: "vip:panel_view",
  VipCheckoutClick: "vip:checkout_click",
} as const;

export type TelemetryEventName = (typeof TELEMETRY_EVENTS)[keyof typeof TELEMETRY_EVENTS] | (string & {});

export interface TelemetryEventItem {
  eventId?: string;
  eventName: TelemetryEventName;
  distinctId: string;
  userId?: string | null;
  sessionId: string;
  platform: TelemetryPlatform;
  appVersion: string;
  rendererVersion?: string | null;
  os?: string;
  osVersion?: string;
  deviceModel?: string;
  properties?: Record<string, any>;
  clientTime?: number;
}

export interface TelemetryReportPayload {
  events: TelemetryEventItem[];
}

export interface TelemetryHeartbeatPayload {
  sessionId: string;
  distinctId: string;
  userId?: string | null;
  platform: TelemetryPlatform;
  appVersion: string;
  inRoom?: boolean;
  roomId?: string | null;
  activeSeconds?: number;
  rendererVersion?: string | null;
}

export * from './telemetry-policy';

export { MEDIA_CONTEXT_SCRIPT } from "./media-context-script";
export * from './registration';
export * from './playback-clock';

export * from './resource-discovery';
export * from './site-health';

// The room connection is only used for discovery. Once a ticket arrives,
// all notices, call control and managed signaling use one independent socket.
interface VoiceTransport extends VoiceSocket {
  on(event: string, listener: (...args: any[]) => void): unknown;
  off(event: string, listener: (...args: any[]) => void): unknown;
  connect(): unknown;
  disconnect(): unknown;
}
export type VoiceGatewayAuth =
  | { ticket: string; roomSocketId: string; instance: string }
  | { resumeToken: string; roomSocketId: string; instance: string };

const GATEWAY_RESUME_BACKOFF_MS = [500, 1500, 3000, 4000, 5000, 5000, 5000];

export class VoiceLink {
  private gateway?: VoiceTransport;
  private instance?: string;
  private viaKraken = false;
  private resumeToken?: string;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private reconnectNow?: () => void;
  private sessionGeneration = 0;
  private listeners = new Map<string, Set<(...args: any[]) => void>>();
  private transportReconnectListeners = new Set<() => void>();
  private readyWaiters = new Set<(ready: boolean) => void>();
  constructor(private room: VoiceTransport,
    private create: (auth: VoiceGatewayAuth) => VoiceTransport,
    private currentRoom: () => string | undefined) {}
  get connected() { return (this.gateway ?? this.room).connected; }
  get independent() { return !!this.gateway; }
  open: OpenManagedVoice = Object.assign((instance: string) => openManagedVoice(this.gateway ?? this.room, instance), {
    viaGateway: (instance?: string) => !!this.gateway && instance === this.instance && this.viaKraken,
    waitForReady: (timeoutMs = 8000) => this.waitForConnected(timeoutMs),
    onReconnect: (listener: () => void) => this.onTransportReconnect(listener),
    nudgeReconnect: () => this.nudgeReconnect(),
  });
  timeout(ms: number) {
    const target = this.gateway ?? this.room;
    return {emitWithAck: (event: string, data: unknown) =>
      target.timeout(ms).emitWithAck(event, data) as Promise<VoiceCallActionReply>};
  }
  emit(event: string, data: any) { return (this.gateway ?? this.room).emit(event, data); }
  on(event: string, listener: (...args: any[])=>void) {
    if (!this.listeners.has(event)) this.listeners.set(event,new Set());
    this.listeners.get(event)!.add(listener);
  }
  off(event: string, listener: (...args: any[])=>void) { this.listeners.get(event)?.delete(listener); }
  onTransportReconnect(listener: () => void) {
    this.transportReconnectListeners.add(listener);
    return () => { this.transportReconnectListeners.delete(listener); };
  }
  private notifyTransportReconnect() {
    for (const listener of this.transportReconnectListeners) {
      try { listener(); } catch { /* ignore listener failure */ }
    }
  }
  private resolveWaiters(ready: boolean) {
    if (!this.readyWaiters.size) return;
    const waiters = [...this.readyWaiters];
    this.readyWaiters.clear();
    for (const resolve of waiters) resolve(ready);
  }
  waitForConnected(timeoutMs = 8000): Promise<boolean> {
    if (this.connected) return Promise.resolve(true);
    return new Promise<boolean>(resolve => {
      let settled = false;
      const done = (ready: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.readyWaiters.delete(done);
        resolve(ready);
      };
      const timer = setTimeout(() => done(this.connected), timeoutMs);
      (timer as unknown as { unref?: () => void }).unref?.();
      this.readyWaiters.add(done);
    });
  }
  nudgeReconnect() {
    if (this.reconnectNow) {
      const trigger = this.reconnectNow;
      this.reconnectNow = undefined;
      trigger();
    }
  }
  private clearReconnectTimer() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = undefined;
    }
    this.reconnectNow = undefined;
  }
  private deliver(event: string, payload: unknown) {
    for (const listener of this.listeners.get(event) ?? []) listener(payload);
  }
  private localState = (data: VoiceRoomSnapshot) => {
    if (!this.gateway) this.deliver(ROOM_EVENTS.VoiceRoomState,data);
  };
  private localNotice = (data: VoiceCallNoticePayload) => {
    if (!this.gateway) this.deliver(ROOM_EVENTS.VoiceCallNotice,data);
  };
  private handleRoomConnect = () => {
    if (!this.gateway) {
      this.resolveWaiters(true);
      this.notifyTransportReconnect();
    }
  };
  private invite = ({roomId,instance,ticket}: {roomId:string;instance:string;ticket:string}) => {
    if (this.gateway || !this.room.id || !instance || instance !== this.currentRoom()) return;
    const initialRoomSocketId = this.room.id;
    const generation = ++this.sessionGeneration;
    let reconnectAttempt = 0;
    this.instance = instance;
    this.resumeToken = undefined;
    const isCurrentSession = () => this.sessionGeneration === generation && this.instance === instance;
    const end = (message: string) => {
      if (!isCurrentSession()) return;
      this.release();
      this.deliver(ROOM_EVENTS.VoiceRoomState,{roomId,roomInstanceId:instance,mode:"idle",participants:[],maxSeats:null});
      this.deliver(ROOM_EVENTS.VoiceCallNotice,{kind:"disconnect",roomId,roomInstanceId:instance,message});
    };
    const scheduleResume = () => {
      if (!isCurrentSession() || !this.resumeToken || this.reconnectTimer) return;
      if (reconnectAttempt >= GATEWAY_RESUME_BACKOFF_MS.length) {
        end("语音连接中断，请重新发起");
        return;
      }
      const delay = GATEWAY_RESUME_BACKOFF_MS[reconnectAttempt++];
      const fire = () => {
        this.clearReconnectTimer();
        if (!isCurrentSession() || !this.resumeToken) return;
        const token = this.resumeToken;
        connectGateway({ resumeToken: token, instance, roomSocketId: initialRoomSocketId }, true);
      };
      this.reconnectNow = fire;
      this.reconnectTimer = setTimeout(fire, delay);
      (this.reconnectTimer as unknown as { unref?: () => void }).unref?.();
    };
    const connectGateway = (auth: VoiceGatewayAuth, isResume: boolean) => {
      if (!isCurrentSession()) return;
      const socket = this.create(auth);
      this.gateway = socket;
      socket.on(ROOM_EVENTS.VoiceGatewayResume, (payload: { token?: string }) => {
        if (this.gateway === socket && isCurrentSession() && typeof payload?.token === "string" && payload.token) {
          this.resumeToken = payload.token;
        }
      });
      socket.on("connect", () => {
        if (this.gateway !== socket || !isCurrentSession()) {
          socket.disconnect();
          return;
        }
        reconnectAttempt = 0;
        this.resolveWaiters(true);
        if (isResume) this.notifyTransportReconnect();
      });
      socket.on(ROOM_EVENTS.VoiceRoomState,(state:VoiceRoomSnapshot) => {
        if (this.gateway===socket && state.roomInstanceId===instance) this.deliver(ROOM_EVENTS.VoiceRoomState,state);
      });
      socket.on(ROOM_EVENTS.VoiceCallNotice,(notice:VoiceCallNoticePayload) => {
        if (this.gateway!==socket || notice.roomInstanceId!==instance) return;
        if (notice.kind==="disconnect") {
          this.resumeToken = undefined;
          return end(notice.message ?? "");
        }
        if (notice.kind==="connect") this.viaKraken=!!notice.gatewayManaged;
        this.deliver(ROOM_EVENTS.VoiceCallNotice,notice);
      });
      socket.on("connect_error",(err?: Error) => {
        if (this.gateway !== socket || !isCurrentSession()) return;
        const rejected = Boolean(err?.message && /Voice (ticket|resume) rejected/i.test(err.message));
        if (!isResume || rejected || !this.resumeToken) {
          end(isResume ? "语音连接中断，请重新发起" : "语音网关连接失败，请重新发起");
          return;
        }
        socket.disconnect();
        scheduleResume();
      });
      socket.on("disconnect",(reason?: string) => {
        if (this.gateway !== socket || !isCurrentSession()) return;
        if (!this.resumeToken || reason === "io server disconnect" || reason === "io client disconnect") {
          end("语音连接中断，请重新发起");
          return;
        }
        scheduleResume();
      });
      socket.connect();
    };
    connectGateway({ ticket, instance, roomSocketId: initialRoomSocketId }, false);
  };
  release() {
    this.sessionGeneration++;
    this.clearReconnectTimer();
    const socket = this.gateway;
    this.gateway=undefined;
    this.instance=undefined;
    this.viaKraken=false;
    this.resumeToken=undefined;
    this.resolveWaiters(false);
    socket?.disconnect();
  }
  attach() {
    this.room.on(ROOM_EVENTS.VoiceGateway,this.invite);
    this.room.on(ROOM_EVENTS.VoiceRoomState,this.localState);
    this.room.on(ROOM_EVENTS.VoiceCallNotice,this.localNotice);
    this.room.on("connect", this.handleRoomConnect);
    return () => {
      this.room.off(ROOM_EVENTS.VoiceGateway,this.invite);
      this.room.off(ROOM_EVENTS.VoiceRoomState,this.localState);
      this.room.off(ROOM_EVENTS.VoiceCallNotice,this.localNotice);
      this.room.off("connect", this.handleRoomConnect);
      this.release();
    };
  }
}

export function voiceGatewayOptions(auth: VoiceGatewayAuth) {
  return { path:"/voice/", auth, forceNew:true, transports:["websocket"], reconnection:false,
    autoConnect:false, timeout:6000 };
}
export * from './arcade';
