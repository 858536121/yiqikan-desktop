export declare const ROOM_EVENTS: {
    readonly CreateRoom: "room:create";
    readonly JoinRoom: "room:join";
    readonly LeaveRoom: "room:leave";
    readonly CloseRoom: "room:close";
    readonly UpdateRoomPassword: "room:update_password";
    readonly UpdateMemberName: "room:update_member_name";
    readonly KickMember: "room:kick_member";
    readonly TransferHost: "room:transfer_host";
    readonly StateSnapshot: "room:state_snapshot";
    readonly StateUpdate: "room:state:update";
    readonly PlayerEvent: "player:event";
    readonly PlaybackSyncRequest: "player:sync_request";
    readonly PlaybackSyncResponse: "player:sync_response";
    readonly ChatMessage: "chat:message";
    readonly RoomReaction: "room:reaction";
    readonly SafetyIdentity: "safety:identity";
    readonly AccountIdentity: "account:identity";
    readonly AccountRefresh: "account:refresh";
    readonly SafetyReport: "safety:report";
    readonly SafetyBlock: "safety:block";
    readonly SafetyBlocks: "safety:blocks";
    readonly SafetyUnblock: "safety:unblock";
    readonly SafetyReports: "safety:reports";
    readonly UpdatePublicRoom: "room:update_public";
    readonly VoiceGateway: "voice:gateway";
    readonly VoiceGatewayResume: "voice:gateway_resume";
    readonly VoiceJoin: "voice:join";
    readonly VoiceSignal: "voice:signal";
    readonly VoiceLeave: "voice:leave";
    readonly VoiceCallAction: "voice:call_action";
    readonly VoiceRoomState: "voice:room_state";
    readonly VoiceCallNotice: "voice:call_notice";
    readonly RuntimeNotice: "runtime:notice";
    readonly VipAccess: "room:vip_access";
    readonly Error: "room:error";
};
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
export declare const YIQIKAN_PROTOCOL_VERSION = 1;
export declare const ROOM_ID_MAX_LENGTH = 12;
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
export interface AccountProof {
    accessToken: string;
    challengeId: string;
    signature: string;
}
export type SupportOperation = 'enable' | 'clearRestriction';
export declare const SUPPORT_OPERATION_LABELS: Record<SupportOperation, string>;
export declare function getSupportOperation(action: unknown, restriction?: unknown): SupportOperation | null;
export declare function normalizeSupportCode(value: string): string | null;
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
}
export declare const PROFILE_AVATARS: readonly ["yi", "moon", "mountain", "sea"];
export type ProfileAvatar = typeof PROFILE_AVATARS[number];
export declare const FEEDBACK_CATEGORIES: readonly ["playback", "room", "account", "suggestion"];
export declare const FEEDBACK_CATEGORY_LABELS: {
    readonly playback: "播放与同步";
    readonly room: "房间与连麦";
    readonly account: "账号与限制";
    readonly suggestion: "建议与其他";
};
export type FeedbackCategory = typeof FEEDBACK_CATEGORIES[number];
export declare const FEEDBACK_STATUS_LABELS: {
    readonly pending: "待处理";
    readonly processing: "处理中";
    readonly replied: "已回复";
    readonly closed: "已结束";
};
export type FeedbackStatus = keyof typeof FEEDBACK_STATUS_LABELS;
export declare const FEEDBACK_MAX_ATTACHMENTS = 3;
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
export interface ClientFeedbackPage {
    items: ClientFeedbackItem[];
    nextCursor: string | null;
}
export declare function normalizePublicUserId(value: string): string | null;
export declare function formatPublicUserId(value: string): string;
export declare function isClientAccountSummary(value: unknown): value is ClientAccountSummary;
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
    limits: Record<SecurityRule, {
        limit: number;
        windowSeconds: number;
    }>;
}
export declare const DEFAULT_SECURITY_POLICY: SecurityPolicy;
export declare const SAFETY_REASONS: readonly ["骚扰辱骂", "不当内容", "广告诈骗", "侵权内容", "其他"];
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
    evidence?: {
        message: string;
        createdAt: number;
    };
    createdAt: number;
    status: 'pending' | 'reviewing' | 'resolved';
    result?: string;
    handledBy?: string;
    handledAt?: number;
    resolvedAt?: number;
    handledAction?: SafetyDecision['action'];
}
export interface SafetyRestriction {
    action: 'mute' | 'ban';
    until: number;
}
export interface SafetyReviewReport extends SafetyReport {
    restriction: SafetyRestriction | null;
}
export interface SafetyBlock {
    targetId: string;
    targetName: string;
    createdAt: number;
}
export interface SafetyDecision {
    status: SafetyReport['status'];
    result: string;
    action: 'none' | 'mute' | 'ban';
}
export type SafetyResult<T = undefined> = {
    ok: true;
    data: T;
} | {
    ok: false;
    error: string;
};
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
export declare function normalizeAppStoreUrl(value: string | null | undefined): string | null;
/** Stable iOS app versions use three numeric components, without a v prefix or prerelease suffix. */
export declare function normalizeIosAppVersion(value: unknown): string | null;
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
    searchEngine: {
        name: string;
        templateUrl: string;
    } | null;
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
export interface MobileVersionRule extends MobileVersionSettings {
    version: string;
}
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
export declare function normalizeMobileAppVersion(value: unknown): string | null;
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
export interface PlaybackSource {
    id?: string;
    label: string;
}
export interface PlaybackMedia {
    id: string;
    pageUrl: string;
    contentId?: string;
    title?: string;
    episode?: {
        label: string;
        url?: string;
    };
    source?: PlaybackSource;
}
export declare function normalizePlaybackSourceLabel(label?: string | null): string;
export declare function samePlaybackSource(a?: PlaybackSource | null, b?: PlaybackSource | null): boolean;
export declare function hasPlaybackDurationMismatch(hostDuration?: number | null, localDuration?: number | null): boolean;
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
    instanceId?: string;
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
export declare function resolveVoiceChannelId(room: Pick<RoomState, "id" | "voiceChannelId">): string;
export type VoiceSignalMethod = "turn" | "publish" | "subscribe" | "answer" | "trickle";
export type ManagedVoiceProvider = "kraken" | "videotogether";
export interface VoiceAssignment {
    provider: ManagedVoiceProvider;
}
export type VoiceFailureCode = "VOICE_BUSY" | "VOICE_ROOM_FULL" | "VOICE_UNAVAILABLE" | "VOICE_SESSION_EXPIRED" | "VOICE_LOGIN_REQUIRED" | "VOICE_HOST_REQUIRED" | "VOICE_DEVICE_REQUIRED" | "VOICE_HOST_BUSY" | "VOICE_RATE_LIMITED";
export declare const VOICE_FAILURE_MESSAGE: Record<VoiceFailureCode, string>;
export interface VoiceJoinRequest {
    roomInstanceId: string;
    requestId: string;
}
export interface VoiceSignalRequest {
    requestId: string;
    method: VoiceSignalMethod;
    payload?: string;
}
export interface VoiceLeaveRequest {
    requestId: string;
}
export type VoiceReply<T = undefined> = {
    ok: true;
    data?: T;
} | {
    ok: false;
    code: VoiceFailureCode;
};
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
export type VoiceCallActionPayload = {
    type: "request";
    muted?: boolean;
} | {
    type: "accept";
    muted?: boolean;
} | {
    type: "decline";
} | {
    type: "cancel";
} | {
    type: "hangup";
} | {
    type: "sync_state";
    connected: boolean;
    muted: boolean;
    reconnecting?: boolean;
};
export type VoiceCallActionReply = {
    ok: true;
    state?: VoiceRoomSnapshot;
} | {
    ok: false;
    code?: string;
    message?: string;
};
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
    timeout(ms: number): {
        emitWithAck(event: string, request: unknown): Promise<VoiceReply<unknown>>;
    };
    emit(event: string, request: VoiceLeaveRequest): unknown;
}
export declare function openManagedVoice(socket: VoiceSocket, roomInstanceId: string): ManagedVoiceCall;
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
export type ChatMessageResult = {
    ok: true;
} | {
    ok: false;
    error: ServerErrorPayload;
};
export declare function compareVersions(left: string, right: string): 0 | 1 | -1;
export declare function isVersionAtLeast(version: string, minimumVersion: string): boolean;
export declare function normalizeRoomIdInput(value: unknown): string;
export declare function createInitialPlaybackState(): PlaybackState;
export type TelemetryPlatform = "desktop_mac_arm64" | "desktop_mac_x64" | "desktop_windows" | "desktop_linux" | "mobile_android" | "mobile_ios" | "web_windows" | "web_mac" | "web_mobile" | "web_linux" | "web_other" | "web" | "web_chrome" | "web_safari" | "web_firefox" | "web_edge" | "unknown";
export declare const TELEMETRY_EVENTS: {
    readonly WebPageView: "web:page_view";
    readonly WebDownloadClick: "web:download_click";
    readonly WebStoreClick: "web:store_click";
    readonly WebDownloadGuideOpen: "web:download_guide_open";
    readonly WebAppOpenAttempt: "web:app_open_attempt";
    readonly WebBrowserGuideOpen: "web:browser_guide_open";
    readonly WebFeatureClick: "web:feature_click";
    readonly WebExtensionDetected: "web:extension_detected";
    readonly WebExtensionMissing: "web:extension_missing";
    readonly AuthSendCode: "auth:send_code";
    readonly AuthLoginSuccess: "auth:login_success";
    readonly AuthRegisterSuccess: "auth:register_success";
    readonly AuthDesktopGrant: "auth:desktop_grant";
    readonly AppLaunch: "app:launch";
    readonly AppHeartbeat: "app:heartbeat";
    readonly AppExit: "app:exit";
    readonly RoomCreate: "room:create";
    readonly RoomJoin: "room:join";
    readonly RoomLeave: "room:leave";
    readonly BrowserNavigate: "browser:navigate";
    readonly VideoSniffResult: "video:sniff_result";
    readonly PlaybackSyncAction: "playback:sync_action";
    readonly VoiceJoin: "voice:join";
    readonly VoiceConnected: "voice:connected";
    readonly VoiceLeave: "voice:leave";
    readonly ChatSendMessage: "chat:send_message";
    readonly VipLimitHit: "vip:limit_hit";
    readonly VipPanelView: "vip:panel_view";
    readonly VipCheckoutClick: "vip:checkout_click";
};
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
interface VoiceTransport extends VoiceSocket {
    on(event: string, listener: (...args: any[]) => void): unknown;
    off(event: string, listener: (...args: any[]) => void): unknown;
    connect(): unknown;
    disconnect(): unknown;
}
export type VoiceGatewayAuth = {
    ticket: string;
    roomSocketId: string;
    instance: string;
} | {
    resumeToken: string;
    roomSocketId: string;
    instance: string;
};
export declare class VoiceLink {
    private room;
    private create;
    private currentRoom;
    private gateway?;
    private instance?;
    private viaKraken;
    private resumeToken?;
    private reconnectTimer?;
    private reconnectNow?;
    private sessionGeneration;
    private listeners;
    private transportReconnectListeners;
    private readyWaiters;
    constructor(room: VoiceTransport, create: (auth: VoiceGatewayAuth) => VoiceTransport, currentRoom: () => string | undefined);
    get connected(): boolean;
    get independent(): boolean;
    open: OpenManagedVoice;
    timeout(ms: number): {
        emitWithAck: (event: string, data: unknown) => Promise<VoiceCallActionReply>;
    };
    emit(event: string, data: any): unknown;
    on(event: string, listener: (...args: any[]) => void): void;
    off(event: string, listener: (...args: any[]) => void): void;
    onTransportReconnect(listener: () => void): () => void;
    private notifyTransportReconnect;
    private resolveWaiters;
    waitForConnected(timeoutMs?: number): Promise<boolean>;
    nudgeReconnect(): void;
    private clearReconnectTimer;
    private deliver;
    private localState;
    private localNotice;
    private handleRoomConnect;
    private invite;
    release(): void;
    attach(): () => void;
}
export declare function voiceGatewayOptions(auth: VoiceGatewayAuth): {
    path: string;
    auth: VoiceGatewayAuth;
    forceNew: boolean;
    transports: string[];
    reconnection: boolean;
    autoConnect: boolean;
    timeout: number;
};
export * from './arcade';
