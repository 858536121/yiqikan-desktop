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
    SafetyIdentity: "safety:identity",
    AccountIdentity: "account:identity",
    SafetyReport: "safety:report",
    SafetyBlock: "safety:block",
    SafetyBlocks: "safety:blocks",
    SafetyUnblock: "safety:unblock",
    SafetyReports: "safety:reports",
    UpdatePublicRoom: "room:update_public",
    VoiceJoin: "voice:join",
    VoiceSignal: "voice:signal",
    VoiceLeave: "voice:leave",
    VoiceCallAction: "voice:call_action",
    VoiceRoomState: "voice:room_state",
    VoiceCallNotice: "voice:call_notice",
    RuntimeNotice: "runtime:notice",
    VipAccess: "room:vip_access",
    Error: "room:error",
};
export * from './vip';
export * from './fireworks';
export * from './activity';
export * from './voice-opus';
export const YIQIKAN_PROTOCOL_VERSION = 1;
export const ROOM_ID_MAX_LENGTH = 12;
export const SUPPORT_OPERATION_LABELS = {
    enable: '启用账号', clearRestriction: '解除禁言或封禁',
};
export function getSupportOperation(action, restriction) {
    return action === 'enable' ? 'enable' : action === 'restriction' && restriction === 'clear' ? 'clearRestriction' : null;
}
export function normalizeSupportCode(value) {
    const compact = value.normalize('NFKC').replace(/[\s-]/g, '').toUpperCase();
    return /^[A-HJ-NP-Z2-9]{8}$/.test(compact) ? compact : null;
}
export const PROFILE_AVATARS = ['yi', 'moon', 'mountain', 'sea'];
export const FEEDBACK_CATEGORIES = ['playback', 'room', 'account', 'suggestion'];
export const FEEDBACK_CATEGORY_LABELS = { playback: '播放与同步', room: '房间与连麦', account: '账号与限制', suggestion: '建议与其他' };
export const FEEDBACK_STATUS_LABELS = { pending: '待处理', processing: '处理中', replied: '已回复', closed: '已结束' };
export function normalizePublicUserId(value) {
    const compact = value.normalize('NFKC').replace(/[\s-]/g, '').toUpperCase();
    const candidate = /^\d{10}$/.test(compact) ? `YQK${compact}` : compact;
    return /^YQK\d{10}$/.test(candidate) ? candidate : null;
}
export function formatPublicUserId(value) {
    const id = normalizePublicUserId(value);
    return id ? `${id.slice(0, 3)} ${id.slice(3, 7)} ${id.slice(7, 11)} ${id.slice(11)}` : value;
}
export function isClientAccountSummary(value) {
    if (!value || typeof value !== 'object')
        return false;
    const v = value;
    return typeof v.userId === 'string' && v.userId.length > 0 && v.userId.length <= 128 &&
        typeof v.publicId === 'string' && normalizePublicUserId(v.publicId) === v.publicId &&
        typeof v.disabled === 'boolean' && typeof v.deviceRevoked === 'boolean' &&
        (v.nickname === undefined || (typeof v.nickname === 'string' && v.nickname.length > 0 && v.nickname.length <= 30)) &&
        (v.avatar === undefined || PROFILE_AVATARS.includes(v.avatar)) &&
        (v.avatarId === undefined || v.avatarId === null || (typeof v.avatarId === 'string' && /^[a-f0-9-]{36}$/.test(v.avatarId))) &&
        (v.avatarPath === undefined || v.avatarPath === null || (typeof v.avatarPath === 'string' && /^\/api\/client-avatar\/image\/[a-f0-9-]{36}$/.test(v.avatarPath))) &&
        (v.profileUpdatedAt === undefined || v.profileUpdatedAt === null || (Number.isSafeInteger(v.profileUpdatedAt) && v.profileUpdatedAt > 0)) &&
        (v.profileEditable === undefined || typeof v.profileEditable === 'boolean') &&
        (v.restriction === null || Boolean(v.restriction && ['ban', 'mute'].includes(v.restriction.action) &&
            Number.isSafeInteger(v.restriction.until) && v.restriction.until > 0));
}
export const DEFAULT_SECURITY_POLICY = {
    allowLegacy: true, registrationEnabled: true, roomCreationEnabled: true,
    limits: {
        connect: { limit: 60, windowSeconds: 60 }, register: { limit: 20, windowSeconds: 3600 },
        packet: { limit: 120, windowSeconds: 10 },
        createRoom: { limit: 4, windowSeconds: 60 }, joinRoom: { limit: 10, windowSeconds: 60 },
        chatMessage: { limit: 12, windowSeconds: 10 }, safety: { limit: 30, windowSeconds: 60 },
    },
};
export const SAFETY_REASONS = ['骚扰辱骂', '不当内容', '广告诈骗', '侵权内容', '其他'];
/** Accept a specific App Store product page, never an APK or a third-party download page. */
export function normalizeAppStoreUrl(value) {
    if (!value)
        return null;
    try {
        const url = new URL(value.trim());
        if (url.protocol !== 'https:' || url.username || url.password || url.port ||
            !['apps.apple.com', 'itunes.apple.com'].includes(url.hostname) ||
            !/\/id\d+\/?$/.test(url.pathname))
            return null;
        return url.toString();
    }
    catch {
        return null;
    }
}
/** Stable iOS app versions use three numeric components, without a v prefix or prerelease suffix. */
export function normalizeIosAppVersion(value) {
    if (typeof value !== 'string')
        return null;
    const version = value.trim();
    if (!/^\d+\.\d+\.\d+$/.test(version) ||
        !version.split('.').every(part => Number.isSafeInteger(Number(part))))
        return null;
    return version;
}
export function normalizeMobileAppVersion(value) {
    if (typeof value !== 'string')
        return null;
    const version = value.trim().replace(/^v/i, '');
    if (!/^\d+\.\d+\.\d+$/.test(version))
        return null;
    const parts = version.split('.').map(Number);
    return parts.every(Number.isSafeInteger) ? parts.join('.') : null;
}
export function resolveVoiceChannelId(room) {
    return room.voiceChannelId || `yiqikan_${room.id}`;
}
export const VOICE_FAILURE_MESSAGE = {
    VOICE_BUSY: "当前语音繁忙，请稍后重试",
    VOICE_ROOM_FULL: "本房语音席位已满",
    VOICE_UNAVAILABLE: "当前语音暂不可用，请稍后重试",
    VOICE_SESSION_EXPIRED: "语音连接已失效，请重新连麦",
    VOICE_LOGIN_REQUIRED: "房主请先登录异起看账号，再开启语音",
    VOICE_HOST_REQUIRED: "请等待房主开启语音",
    VOICE_DEVICE_REQUIRED: "请先完成设备验证，再加入语音",
    VOICE_HOST_BUSY: "此账号已有一个语音房开启，请结束后重试",
    VOICE_RATE_LIMITED: "开启语音过于频繁，请稍后重试",
};
export function openManagedVoice(socket, roomInstanceId) {
    const requestId = globalThis.crypto?.randomUUID?.() ?? `voice-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const socketId = socket.id;
    let closed = false;
    const isCurrent = () => !closed && !!socketId && socket.connected && socket.id === socketId;
    const send = async (event, request) => {
        if (!isCurrent())
            throw new Error(VOICE_FAILURE_MESSAGE.VOICE_SESSION_EXPIRED);
        const reply = await socket.timeout(6500).emitWithAck(event, request).catch(() => { throw new Error('语音服务响应超时，请重试'); });
        if (!isCurrent())
            throw new Error(VOICE_FAILURE_MESSAGE.VOICE_SESSION_EXPIRED);
        if (!reply?.ok)
            throw new Error(VOICE_FAILURE_MESSAGE[reply?.code] ?? VOICE_FAILURE_MESSAGE.VOICE_UNAVAILABLE);
        return reply.data;
    };
    return {
        ready: send(ROOM_EVENTS.VoiceJoin, { requestId, roomInstanceId }).then(data => {
            const provider = data?.provider;
            if (provider !== "kraken" && provider !== "videotogether")
                throw new Error(VOICE_FAILURE_MESSAGE.VOICE_UNAVAILABLE);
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
            if (isCurrent())
                socket.emit(ROOM_EVENTS.VoiceLeave, { requestId });
            closed = true;
        },
    };
}
function parseVersionPart(value) {
    const normalized = value.trim().split("-")[0] ?? "";
    return normalized
        .split(".")
        .map((part) => Number.parseInt(part, 10))
        .filter((part) => Number.isFinite(part));
}
export function compareVersions(left, right) {
    const leftParts = parseVersionPart(left);
    const rightParts = parseVersionPart(right);
    const length = Math.max(leftParts.length, rightParts.length);
    for (let index = 0; index < length; index += 1) {
        const leftPart = leftParts[index] ?? 0;
        const rightPart = rightParts[index] ?? 0;
        if (leftPart > rightPart)
            return 1;
        if (leftPart < rightPart)
            return -1;
    }
    return 0;
}
export function isVersionAtLeast(version, minimumVersion) {
    return compareVersions(version, minimumVersion) >= 0;
}
export function normalizeRoomIdInput(value) {
    if (typeof value !== "string")
        return "";
    return value.trim().toLowerCase().slice(0, ROOM_ID_MAX_LENGTH);
}
export function createInitialPlaybackState() {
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
export const TELEMETRY_EVENTS = {
    // Web events
    WebPageView: "web:page_view",
    WebDownloadClick: "web:download_click",
    WebStoreClick: "web:store_click",
    WebDownloadGuideOpen: "web:download_guide_open",
    WebAppOpenAttempt: "web:app_open_attempt",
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
};
export * from './telemetry-policy';
export { MEDIA_CONTEXT_SCRIPT } from "./media-context-script";
export * from './registration';
export * from './playback-clock';
export * from './resource-discovery';
//# sourceMappingURL=index.js.map