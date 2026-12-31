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
export const FEEDBACK_MAX_ATTACHMENTS = 3;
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
export function normalizePlaybackSourceLabel(label) {
    return String(label || "").replace(/\s+/g, "").toLowerCase();
}
export function samePlaybackSource(a, b) {
    if (!a || !b)
        return true;
    const la = normalizePlaybackSourceLabel(a.label);
    const lb = normalizePlaybackSourceLabel(b.label);
    if (la && lb)
        return la === lb;
    if (a.id && b.id)
        return a.id === b.id;
    return true;
}
export function hasPlaybackDurationMismatch(hostDuration, localDuration) {
    if (typeof hostDuration !== "number" || typeof localDuration !== "number")
        return false;
    if (!Number.isFinite(hostDuration) || !Number.isFinite(localDuration))
        return false;
    if (hostDuration < 60 || localDuration < 60)
        return false;
    return Math.abs(hostDuration - localDuration) >= 2;
}
export function resolveVoiceChannelId(room) {
    return room.voiceChannelId || `yiqikan_${room.id}`;
}
export const VOICE_FAILURE_MESSAGE = {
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
};
export * from './telemetry-policy';
export { MEDIA_CONTEXT_SCRIPT } from "./media-context-script";
export * from './registration';
export * from './playback-clock';
export * from './resource-discovery';
export * from './site-health';
const GATEWAY_RESUME_BACKOFF_MS = [500, 1500, 3000, 4000, 5000, 5000, 5000];
export class VoiceLink {
    room;
    create;
    currentRoom;
    gateway;
    instance;
    viaKraken = false;
    resumeToken;
    reconnectTimer;
    reconnectNow;
    sessionGeneration = 0;
    listeners = new Map();
    transportReconnectListeners = new Set();
    readyWaiters = new Set();
    constructor(room, create, currentRoom) {
        this.room = room;
        this.create = create;
        this.currentRoom = currentRoom;
    }
    get connected() { return (this.gateway ?? this.room).connected; }
    get independent() { return !!this.gateway; }
    open = Object.assign((instance) => openManagedVoice(this.gateway ?? this.room, instance), {
        viaGateway: (instance) => !!this.gateway && instance === this.instance && this.viaKraken,
        waitForReady: (timeoutMs = 8000) => this.waitForConnected(timeoutMs),
        onReconnect: (listener) => this.onTransportReconnect(listener),
        nudgeReconnect: () => this.nudgeReconnect(),
    });
    timeout(ms) {
        const target = this.gateway ?? this.room;
        return { emitWithAck: (event, data) => target.timeout(ms).emitWithAck(event, data) };
    }
    emit(event, data) { return (this.gateway ?? this.room).emit(event, data); }
    on(event, listener) {
        if (!this.listeners.has(event))
            this.listeners.set(event, new Set());
        this.listeners.get(event).add(listener);
    }
    off(event, listener) { this.listeners.get(event)?.delete(listener); }
    onTransportReconnect(listener) {
        this.transportReconnectListeners.add(listener);
        return () => { this.transportReconnectListeners.delete(listener); };
    }
    notifyTransportReconnect() {
        for (const listener of this.transportReconnectListeners) {
            try {
                listener();
            }
            catch { /* ignore listener failure */ }
        }
    }
    resolveWaiters(ready) {
        if (!this.readyWaiters.size)
            return;
        const waiters = [...this.readyWaiters];
        this.readyWaiters.clear();
        for (const resolve of waiters)
            resolve(ready);
    }
    waitForConnected(timeoutMs = 8000) {
        if (this.connected)
            return Promise.resolve(true);
        return new Promise(resolve => {
            let settled = false;
            const done = (ready) => {
                if (settled)
                    return;
                settled = true;
                clearTimeout(timer);
                this.readyWaiters.delete(done);
                resolve(ready);
            };
            const timer = setTimeout(() => done(this.connected), timeoutMs);
            timer.unref?.();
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
    clearReconnectTimer() {
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = undefined;
        }
        this.reconnectNow = undefined;
    }
    deliver(event, payload) {
        for (const listener of this.listeners.get(event) ?? [])
            listener(payload);
    }
    localState = (data) => {
        if (!this.gateway)
            this.deliver(ROOM_EVENTS.VoiceRoomState, data);
    };
    localNotice = (data) => {
        if (!this.gateway)
            this.deliver(ROOM_EVENTS.VoiceCallNotice, data);
    };
    handleRoomConnect = () => {
        if (!this.gateway) {
            this.resolveWaiters(true);
            this.notifyTransportReconnect();
        }
    };
    invite = ({ roomId, instance, ticket }) => {
        if (this.gateway || !this.room.id || !instance || instance !== this.currentRoom())
            return;
        const initialRoomSocketId = this.room.id;
        const generation = ++this.sessionGeneration;
        let reconnectAttempt = 0;
        this.instance = instance;
        this.resumeToken = undefined;
        const isCurrentSession = () => this.sessionGeneration === generation && this.instance === instance;
        const end = (message) => {
            if (!isCurrentSession())
                return;
            this.release();
            this.deliver(ROOM_EVENTS.VoiceRoomState, { roomId, roomInstanceId: instance, mode: "idle", participants: [], maxSeats: null });
            this.deliver(ROOM_EVENTS.VoiceCallNotice, { kind: "disconnect", roomId, roomInstanceId: instance, message });
        };
        const scheduleResume = () => {
            if (!isCurrentSession() || !this.resumeToken || this.reconnectTimer)
                return;
            if (reconnectAttempt >= GATEWAY_RESUME_BACKOFF_MS.length) {
                end("语音连接中断，请重新发起");
                return;
            }
            const delay = GATEWAY_RESUME_BACKOFF_MS[reconnectAttempt++];
            const fire = () => {
                this.clearReconnectTimer();
                if (!isCurrentSession() || !this.resumeToken)
                    return;
                const token = this.resumeToken;
                connectGateway({ resumeToken: token, instance, roomSocketId: initialRoomSocketId }, true);
            };
            this.reconnectNow = fire;
            this.reconnectTimer = setTimeout(fire, delay);
            this.reconnectTimer.unref?.();
        };
        const connectGateway = (auth, isResume) => {
            if (!isCurrentSession())
                return;
            const socket = this.create(auth);
            this.gateway = socket;
            socket.on(ROOM_EVENTS.VoiceGatewayResume, (payload) => {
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
                if (isResume)
                    this.notifyTransportReconnect();
            });
            socket.on(ROOM_EVENTS.VoiceRoomState, (state) => {
                if (this.gateway === socket && state.roomInstanceId === instance)
                    this.deliver(ROOM_EVENTS.VoiceRoomState, state);
            });
            socket.on(ROOM_EVENTS.VoiceCallNotice, (notice) => {
                if (this.gateway !== socket || notice.roomInstanceId !== instance)
                    return;
                if (notice.kind === "disconnect") {
                    this.resumeToken = undefined;
                    return end(notice.message ?? "");
                }
                if (notice.kind === "connect")
                    this.viaKraken = !!notice.gatewayManaged;
                this.deliver(ROOM_EVENTS.VoiceCallNotice, notice);
            });
            socket.on("connect_error", (err) => {
                if (this.gateway !== socket || !isCurrentSession())
                    return;
                const rejected = Boolean(err?.message && /Voice (ticket|resume) rejected/i.test(err.message));
                if (!isResume || rejected || !this.resumeToken) {
                    end(isResume ? "语音连接中断，请重新发起" : "语音网关连接失败，请重新发起");
                    return;
                }
                socket.disconnect();
                scheduleResume();
            });
            socket.on("disconnect", (reason) => {
                if (this.gateway !== socket || !isCurrentSession())
                    return;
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
        this.gateway = undefined;
        this.instance = undefined;
        this.viaKraken = false;
        this.resumeToken = undefined;
        this.resolveWaiters(false);
        socket?.disconnect();
    }
    attach() {
        this.room.on(ROOM_EVENTS.VoiceGateway, this.invite);
        this.room.on(ROOM_EVENTS.VoiceRoomState, this.localState);
        this.room.on(ROOM_EVENTS.VoiceCallNotice, this.localNotice);
        this.room.on("connect", this.handleRoomConnect);
        return () => {
            this.room.off(ROOM_EVENTS.VoiceGateway, this.invite);
            this.room.off(ROOM_EVENTS.VoiceRoomState, this.localState);
            this.room.off(ROOM_EVENTS.VoiceCallNotice, this.localNotice);
            this.room.off("connect", this.handleRoomConnect);
            this.release();
        };
    }
}
export function voiceGatewayOptions(auth) {
    return { path: "/voice/", auth, forceNew: true, transports: ["websocket"], reconnection: false,
        autoConnect: false, timeout: 6000 };
}
export * from './arcade';
//# sourceMappingURL=index.js.map