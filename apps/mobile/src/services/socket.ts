import { io, Socket } from 'socket.io-client';
import { Platform } from 'react-native';
import { 
  formatInviteReward,
  ROOM_EVENTS,
  ACTIVITY_EVENTS,
  type ActivityBridgeEvent,
  type ActivityBroadcastPayload,
  type ActivityJoinPayload,
  type ActivityLeavePayload,
  type ActivityMessagePayload,
  type ActivityPresencePayload,
  type ActivityStateSetPayload,
  type ActivityStateSyncPayload,
  CO_WATCH_SAMPLE_EVENT, VIP_CO_WATCH_EVENT, VIP_INVITE_QUALIFIED_EVENT, type VipInviteQualifiedPayload, type VipRoomAccess,
  PARTNER_STATUS_UPDATE_EVENT, type PartnerStatusUpdatePayload,
  PARTNER_WATCHLIST_UPDATE_EVENT, type PartnerWatchlistUpdatePayload,
  ROOM_WATCHLIST_SHOWCASE_EVENT, type RoomWatchlistShowcaseBroadcast, type RoomWatchlistShowcasePayload,
  ROOM_WATCHLIST_WANT_EVENT, type RoomWatchlistWantBroadcast, type RoomWatchlistWantPayload,
  type RoomWatchlistActionResult,
  type CoWatchSample,
  RoomState, 
  PlaybackSyncResponsePayload, 
  type ChatMessage,
  ChatMessagePayload,
  type RoomReactionBroadcast,
  type RoomReactionKind,
  type RoomReactionPayload,
  clampRoomReactionBurst,
  PlayerEventPayload,
  CreateRoomPayload,
  JoinRoomPayload,
  UpdateRoomPasswordPayload,
  UpdateMemberNamePayload,
  YIQIKAN_PROTOCOL_VERSION,
  readPlaybackClock,
  playbackClockReply,
  openManagedVoice, VoiceLink, voiceGatewayOptions,
  type OpenManagedVoice,
  type PlaybackClockReply,
  type RoomEntryObservation,
  type TelemetryEntrySource,
  type VoiceCallActionPayload,
  type VoiceCallActionReply,
  type VoiceCallNoticePayload,
  type VoiceRoomSnapshot,
} from '@yiqikan/shared';
import { refreshVipStatus, useVipRoomAccess } from './vip';
import { mergeChatWithLocalAmbient, useRoomStore } from '../store/useRoomStore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { hasDeviceAuthentication, prepareAccountSession, createAccountProof, expireAccountSession, useAccountProfile } from './account-auth';
import { resolveServerUrl } from './environment';
import { siteRuleService } from './site-rules';
import { MobileSyncReceiver, playbackMonotonicNow, type RealtimePlayback } from '../utils/playback-sync';

const SERVER_URL = resolveServerUrl();
export const ROOM_SESSION_STORAGE_KEY = '@yiqikan_session_id';
const SAFETY_TOKEN_KEY = '@yiqikan_safety_token';
import type { SafetyReportInput, SafetyBlock, SafetyResult, ChatMessageResult, CloseRoomPayload } from '@yiqikan/shared';

type PendingRoomEntry = {
  event: typeof ROOM_EVENTS.CreateRoom | typeof ROOM_EVENTS.JoinRoom;
  payload: CreateRoomPayload | JoinRoomPayload;
  ready?: boolean;
  sent?: boolean;
  fallbackToRandomRoomId?: boolean;
  retriedAfterExit?: boolean;
};

const ROOM_ENTRY_ERRORS = new Set([
  'ROOM_NOT_FOUND', 'ROOM_EXISTS', 'INVALID_PASSWORD', 'ALREADY_IN_ROOM', 'KICKED', 'MEMBER_BLOCKED',
  'ROOM_CREATION_PAUSED', 'RATE_LIMITED', 'CONTENT_REJECTED', 'INVALID_NAME', 'INVALID_ROOM_ID', 'CREATE_FAILED', 'JOIN_FAILED',
  'VOICE_PILOT_CLIENT_REQUIRED',
]);

class SocketService {
  private entryObserver: ((event: RoomEntryObservation) => void) | null = null;
  private entryMeasurementEnabled: () => boolean = () => true;
  private latestEntryFlowId: string | null = null;
  private entryAttempt: { event: RoomEntryObservation; at: number; timer?: ReturnType<typeof setTimeout> } | null = null;

  setRoomEntryObserver(observer: ((event: RoomEntryObservation) => void) | null, enabled: () => boolean = () => true) {
    this.entryObserver = observer;
    this.entryMeasurementEnabled = enabled;
  }

  private observeEntry(event: RoomEntryObservation) {
    try { this.entryObserver?.(event); } catch { /* Analytics cannot block room entry. */ }
  }

  private beginEntry(action: 'create' | 'join', source: TelemetryEntrySource) {
    if (source === 'reconnect') {
      this.observeEntry({ action, source, outcome: 'request', flowId: '', elapsedMs: 0 });
      return;
    }
    this.finishEntry('cancelled');
    if (!this.entryObserver || !this.entryMeasurementEnabled()) { this.latestEntryFlowId = null; return; }
    const event: RoomEntryObservation = { action, source, outcome: 'request', elapsedMs: 0,
      flowId: `mt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 13)}` };
    this.entryAttempt = { event, at: Date.now() };
    this.latestEntryFlowId = event.flowId;
    this.observeEntry(event);
  }

  private finishEntry(outcome: 'success' | 'failure' | 'cancelled' | 'unconfirmed', errorCode?: string, members?: number) {
    const attempt = this.entryAttempt;
    if (!attempt) return;
    if (attempt.timer) clearTimeout(attempt.timer);
    this.entryAttempt = null;
    this.observeEntry({ ...attempt.event, outcome, errorCode, members, elapsedMs: Math.max(0, Date.now() - attempt.at) });
  }
  private socket: Socket | null = null;
  private link?: VoiceLink;
  private detachVoice?: () => void;
  private detachVoiceReconnect?: () => void;
  private voiceTransportReconnectListeners = new Set<() => void>();
  get independentVoice() { return !!this.link?.independent; }
  private safetyToken: string | null = null;
  private sessionId: string | null = null;
  private renewalTimer: ReturnType<typeof setTimeout> | null = null;
  private authAttempt = 0;
  private currentVideoPlaybackGetter: (() => Promise<RealtimePlayback | null>) | null = null;
  private syncReceiver = new MobileSyncReceiver();
  private lastSentSyncId = 0;
  private syncRequestedAt = 0;
  private forceRequestedUntil = 0;
  private localControlRevision = 0;
  private hostMedia: PlayerEventPayload['media'];
  private pendingHostContext: { roomId: string; instanceId?: string; hostId: string; syncId: number;
    url: string | null; mediaId: string | null } | null = null;
  private lastRecoveryAt = 0;
  private pendingRecovery: { roomId: string; at: number } | null = null;
  private syncFailureTimer: ReturnType<typeof setTimeout> | null = null;
  private voiceCallNoticeListeners = new Set<(notice: VoiceCallNoticePayload) => void>();
  private activityListeners = new Set<(event: ActivityBridgeEvent) => void>();
  private partnerUpdateListeners = new Set<(payload: PartnerStatusUpdatePayload) => void>();
  private partnerWatchlistListeners = new Set<(payload: PartnerWatchlistUpdatePayload) => void>();
  private roomWatchlistShowcaseListeners = new Set<(payload: RoomWatchlistShowcaseBroadcast) => void>();
  private roomWatchlistWantListeners = new Set<(payload: RoomWatchlistWantBroadcast) => void>();
  private incomingChatListeners = new Set<(message: ChatMessage) => void>();
  private roomReactionListeners = new Set<(payload: RoomReactionBroadcast) => void>();
  private connectListeners = new Set<() => void>();

  onPartnerStatusUpdate(listener: (payload: PartnerStatusUpdatePayload) => void) {
    this.partnerUpdateListeners.add(listener);
    return () => {
      this.partnerUpdateListeners.delete(listener);
    };
  }

  onPartnerWatchlistUpdate(listener: (payload: PartnerWatchlistUpdatePayload) => void) {
    this.partnerWatchlistListeners.add(listener);
    return () => {
      this.partnerWatchlistListeners.delete(listener);
    };
  }

  onRoomWatchlistShowcase(listener: (payload: RoomWatchlistShowcaseBroadcast) => void) {
    this.roomWatchlistShowcaseListeners.add(listener);
    return () => {
      this.roomWatchlistShowcaseListeners.delete(listener);
    };
  }

  onRoomWatchlistWant(listener: (payload: RoomWatchlistWantBroadcast) => void) {
    this.roomWatchlistWantListeners.add(listener);
    return () => {
      this.roomWatchlistWantListeners.delete(listener);
    };
  }

  onIncomingChat(listener: (message: ChatMessage) => void) {
    this.incomingChatListeners.add(listener);
    return () => { this.incomingChatListeners.delete(listener); };
  }

  onRoomReaction(listener: (payload: RoomReactionBroadcast) => void) {
    this.roomReactionListeners.add(listener);
    return () => {
      this.roomReactionListeners.delete(listener);
    };
  }

  onConnect(listener: () => void) {
    this.connectListeners.add(listener);
    return () => {
      this.connectListeners.delete(listener);
    };
  }

  subscribeActivityEvents(listener: (event: ActivityBridgeEvent) => void) {
    this.activityListeners.add(listener);
    return () => {
      this.activityListeners.delete(listener);
    };
  }

  private emitActivityBridgeEvent(event: ActivityBridgeEvent) {
    for (const listener of this.activityListeners) {
      try {
        listener(event);
      } catch {
        // Ignore listener failure.
      }
    }
  }

  onVoiceCallNotice(listener: (notice: VoiceCallNoticePayload) => void) {
    this.voiceCallNoticeListeners.add(listener);
    return () => {
      this.voiceCallNoticeListeners.delete(listener);
    };
  }

  onVoiceTransportReconnect(listener: () => void) {
    this.voiceTransportReconnectListeners.add(listener);
    return () => {
      this.voiceTransportReconnectListeners.delete(listener);
    };
  }

  private notifyVoiceTransportReconnect() {
    for (const listener of this.voiceTransportReconnectListeners) {
      try {
        listener();
      } catch {
        // Ignore listener failure.
      }
    }
  }

  nudgeVoiceReconnect() {
    this.link?.nudgeReconnect();
    if (this.socket && !this.socket.connected && !this.connectPromise) {
      this.socket.connect();
    }
  }

  async sendVoiceCallAction(payload: VoiceCallActionPayload): Promise<VoiceCallActionReply> {
    if (!this.link?.connected) {
      return { ok: false, message: '房间未连接' };
    }
    try {
      return await this.link.timeout(5000).emitWithAck(ROOM_EVENTS.VoiceCallAction, payload);
    } catch {
      return { ok: false, message: '语音状态同步超时，请重试' };
    }
  }

  private clearSyncFailure() {
    if (this.syncFailureTimer) clearTimeout(this.syncFailureTimer);
    this.syncFailureTimer = null;
  }

  async recoverRoom() {
    await this.connect();
    const context = this.lastRoomContext;
    if (!context?.roomId || !this.socket?.connected || Date.now() - this.lastRecoveryAt < 1000) return;
    this.lastRecoveryAt = Date.now();
    this.pendingRecovery = { roomId: context.roomId, at: this.lastRecoveryAt };
    // Join is idempotent for existing membership, and restores an expired one.
    this.socket.emit(ROOM_EVENTS.JoinRoom, { roomId: context.roomId, userName: context.userName, password: context.password });
  }

  hasRoomActivity() {
    return Boolean(this.lastRoomContext || this.pendingRoomEntry || this.pendingRecovery || useRoomStore.getState().roomState);
  }

  registerPlaybackGetter(getter: () => Promise<RealtimePlayback | null>) {
    this.currentVideoPlaybackGetter = getter;
  }

  unregisterPlaybackGetter() {
    this.currentVideoPlaybackGetter = null;
  }

  private async sampleCurrentPlayback(): Promise<RealtimePlayback | null> {
    try {
      const sample = await this.currentVideoPlaybackGetter?.();
      if (!sample || !Number.isFinite(sample.currentTime) || sample.currentTime < 0
        || !Number.isFinite(sample.playbackRate) || sample.playbackRate <= 0) return null;
      return sample;
    } catch {
      return null;
    }
  }

  async initSession() {
    try {
      let storedId = await AsyncStorage.getItem(ROOM_SESSION_STORAGE_KEY);
      if (!storedId) {
        storedId = 'mob_' + Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
        await AsyncStorage.setItem(ROOM_SESSION_STORAGE_KEY, storedId);
      }
      this.sessionId = storedId;
      this.safetyToken = await AsyncStorage.getItem(SAFETY_TOKEN_KEY);
    } catch (e) {
      console.error('Failed to init session', e);
      this.sessionId = 'temp_' + Date.now();
    }
  }

  private connectPromise: Promise<void> | null = null;

  private normalizeConnectionError(error: unknown, fallbackMessage = '连接失败，请稍后重试') {
    const failure = error as { name?: string; message?: string; code?: string } | null;
    const code = typeof failure?.code === 'string' && failure.code ? failure.code : undefined;
    const rawMessage = typeof failure?.message === 'string' ? failure.message.trim() : '';
    const isAbort = failure?.name === 'AbortError' || /\b(?:aborted|abort|timed?\s*out)\b/i.test(rawMessage);
    const isRawNetwork = error instanceof TypeError
      || /\b(?:network request failed|failed to fetch|load failed|network error|internet connection appears to be offline|data connection is not currently allowed|could not connect to the server|hostname could not be found|network connection was lost|socket is not connected|err_network|econnrefused|enotfound|enetunreach)\b/i.test(rawMessage);
    if (code === 'CONNECT_ERROR' || code === 'NETWORK_ERROR') {
      return {
        message: rawMessage && !isRawNetwork && !isAbort ? rawMessage : (isAbort ? '网络请求超时，请检查网络后重试' : '当前网络不可用，请检查网络连接或系统网络权限后重试'),
        code: 'CONNECT_ERROR',
        transientNetwork: true,
      };
    }
    if (!code && (isAbort || isRawNetwork)) {
      return {
        message: isAbort ? '网络请求超时，请检查网络后重试' : '当前网络不可用，请检查网络连接或系统网络权限后重试',
        code: 'CONNECT_ERROR',
        transientNetwork: true,
      };
    }
    return {
      message: rawMessage || fallbackMessage,
      code: code || 'AUTH_UNAVAILABLE',
      transientNetwork: false,
    };
  }

  reportConnectionError(error: unknown, options?: { background?: boolean }) {
    const normalized = this.normalizeConnectionError(error);
    this.finishEntry(normalized.code === 'VERIFICATION_CANCELLED' ? 'cancelled' : 'failure', normalized.code);
    if (options?.background && normalized.transientNetwork && !this.pendingRoomEntry) {
      return;
    }
    useRoomStore.getState().setError(
      normalized.message,
      normalized.transientNetwork ? 'NETWORK_ERROR' : normalized.code,
    );
  }

  async connect(serverUrl: string = SERVER_URL) {
    if (this.socket?.connected) return;
    if (this.connectPromise) return this.connectPromise;

    this.connectPromise = (async () => {
      const generation = this.authAttempt;
      if (!this.sessionId) {
        await this.initSession();
      }

      if (this.socket) {
        if (!this.socket.connected) {
          this.socket.connect();
        }
        return;
      }

      // Finish any human verification before opening a transport with a server
      // handshake timeout. Existing device sessions complete without a prompt.
      if (hasDeviceAuthentication()) await prepareAccountSession(this.safetyToken);
      if (generation !== this.authAttempt) return;
      this.socket = io(serverUrl, {
        transports: ['websocket'],
        autoConnect: true,
        auth: hasDeviceAuthentication() ? (callback) => {
          const attempt = ++this.authAttempt;
          void createAccountProof(this.safetyToken).then(({ proof, userId, expiresAt }) => {
            if (attempt !== this.authAttempt || !this.socket?.active) return;
            this.sessionId = userId;
            this.scheduleAccountRenewal(expiresAt, attempt);
            callback({ accountProof: proof, supportsVoiceGateway: true, supportsManagedVoice: true, supportsVoiceCall: true, client: { appName: '异起看', appVersion: '1.20.6', hotVersion: null, protocolVersion: YIQIKAN_PROTOCOL_VERSION, platform: 'mobile', os: Platform.OS, releaseChannel: 'stable' } });
          }).catch(error => {
            if (attempt !== this.authAttempt || !this.socket?.active) return;
            const hadEntry = Boolean(this.pendingRoomEntry);
            this.pendingRoomEntry = null;
            const normalized = this.normalizeConnectionError(error, '设备验证失败，请稍后重试');
            this.finishEntry(normalized.code === 'VERIFICATION_CANCELLED' ? 'cancelled' : 'failure', normalized.code);
            useRoomStore.getState().setError(
              normalized.message,
              normalized.transientNetwork ? (hadEntry ? 'NETWORK_ERROR' : 'CONNECT_ERROR') : normalized.code,
            );
            // Stop before sending a handshake, including against older servers
            // which do not understand V2 fields and would accept an empty guest.
            this.socket?.disconnect();
          });
        } : {
          sessionId: this.sessionId,
          supportsSafety: true,
          supportsVoiceGateway: true, supportsManagedVoice: true,
          supportsVoiceCall: true,
          ...(this.safetyToken ? { safetyToken: this.safetyToken } : {}),
          client: {
            appName: '异起看',
            appVersion: '1.0.0',
            hotVersion: null,
            protocolVersion: YIQIKAN_PROTOCOL_VERSION,
            platform: 'mobile',
            ...(Platform.OS === 'ios' || Platform.OS === 'android' ? { os: Platform.OS } : {}),
            releaseChannel: 'stable',
          },
        }
      });

      this.link = new VoiceLink(this.socket, auth => io(serverUrl,voiceGatewayOptions(auth)),
        () => useRoomStore.getState().roomState?.instanceId);
      this.detachVoice = this.link.attach();
      this.detachVoiceReconnect = this.link.onTransportReconnect(() => this.notifyVoiceTransportReconnect());
      this.setupListeners();
    })().finally(() => {
      this.connectPromise = null;
    });

    return this.connectPromise;
  }

  private scheduleAccountRenewal(expiresAt: number, expectedAttempt: number) {
    if (this.renewalTimer) clearTimeout(this.renewalTimer);
    this.renewalTimer = setTimeout(() => {
      void this.renewAccountSession(expectedAttempt);
    }, Math.max(1000, expiresAt - Date.now() - 30000));
  }

  private async renewAccountSession(expectedAttempt: number) {
    if (expectedAttempt !== this.authAttempt || !this.socket?.connected) return;
    expireAccountSession();
    try {
      const { proof, userId, expiresAt } = await createAccountProof(this.safetyToken);
      if (expectedAttempt !== this.authAttempt || !this.socket?.connected) return;
      if (userId !== this.sessionId) {
        this.socket.disconnect();
        this.socket.connect();
        return;
      }
      const reply = await new Promise<{ ok?: boolean; expiresAt?: number } | null>((resolve) => {
        const timer = setTimeout(() => resolve(null), 5000);
        this.socket?.emit(
          ROOM_EVENTS.AccountRefresh,
          { accountProof: proof },
          (res?: { ok?: boolean; expiresAt?: number }) => {
            clearTimeout(timer);
            resolve(res ?? null);
          },
        );
      });
      if (expectedAttempt !== this.authAttempt || !this.socket?.connected) return;
      if (reply?.ok) {
        this.scheduleAccountRenewal(reply.expiresAt ?? expiresAt, expectedAttempt);
        return;
      }
    } catch {
      // Fall back to reconnect renewal on transient network or older-server errors.
    }
    if (expectedAttempt !== this.authAttempt || !this.socket?.connected) return;
    this.socket.disconnect();
    this.socket.connect();
  }

  disconnect() {
    this.detachVoiceReconnect?.();
    this.detachVoiceReconnect = undefined;
    this.detachVoice?.();
    this.link=undefined;
    this.detachVoice=undefined;
    this.clearSyncFailure();
    this.pendingHostContext = null;
    this.authAttempt++;
    if (this.renewalTimer) { clearTimeout(this.renewalTimer); this.renewalTimer = null; }
    this.localControlRevision++;
    this.syncReceiver.reset();
    this.syncRequestedAt = 0;
    this.forceRequestedUntil = 0;
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }

  resetForAccountChange(options?: { reconnect?: boolean }) {
    this.lastRoomContext = null;
    this.activeActivity = null;
    this.pendingRoomEntry = null;
    this.disconnect();
    if (options?.reconnect) {
      void this.connect().catch(error => this.reportConnectionError(error, { background: true }));
    }
  }

  // Undefined permits a first cold restore; null means room intent was cleared.
  private lastRoomContext: { roomId: string; userName: string; password?: string; isHost: boolean } | null | undefined;
  private activeActivity: ActivityJoinPayload | null = null;
  private pendingRoomEntry: PendingRoomEntry | null = null;
  private pendingRoomExit: { roomId: string; isHost: boolean } | null = null;
  private hasReceivedSnapshotAfterConnect = false;

  private receivePlayback(payload: PlayerEventPayload, source: 'event' | 'response', clockReply?: PlaybackClockReply) {
    const state = useRoomStore.getState();
    const room = state.roomState;
    if (!room || state.isHost || payload.roomId !== room.id || payload.actorId !== room.hostId) return;
    const navigation = payload.action === 'load_url' || payload.action === 'navigate';
    const replacement = payload.action === 'media_change';
    if (!navigation && !replacement && payload.media?.id && room.playback.media?.id && payload.media.id !== room.playback.media.id) return;
    this.syncReceiver.setContext(`${room.id}|${room.hostId}|${room.playback.url || ''}|${room.playback.media?.id || ''}`);
    const event = this.syncReceiver.accept(payload, source, undefined, undefined, clockReply);
    if (!event) return;
    this.clearSyncFailure();
    const requestNow = playbackMonotonicNow();
    const requestAge = requestNow - this.syncRequestedAt;
    const requested = this.syncRequestedAt > 0 && requestAge >= 0 && requestAge < 4000;
    if (requested && typeof event.currentTime === 'number') {
      event.forceSync = requestNow < this.forceRequestedUntil;
      this.syncRequestedAt = 0;
      this.forceRequestedUntil = 0;
    }
    const nextPlayback = {
      ...room.playback,
      ...(navigation ? { url: event.url || '', media: event.media?.pageUrl === event.url ? event.media : null } : {}),
      ...(event.media !== undefined && !navigation ? { media: event.media } : {}),
      currentTime: navigation || replacement ? 0 : event.currentTime ?? room.playback.currentTime,
      paused: navigation || replacement ? true : event.action === 'play' ? false : event.action === 'pause' ? true : event.paused ?? room.playback.paused,
      playbackRate: event.playbackRate ?? room.playback.playbackRate,
      duration: navigation || replacement ? null : event.duration ?? room.playback.duration,
      syncId: event.syncId ?? room.playback.syncId,
      updatedAt: event.sampledAt ?? Date.now(),
    };
    if (typeof state.updateRoomPlayback === 'function') {
      state.updateRoomPlayback(nextPlayback);
    } else {
      state.setRoomState({ ...room, playback: nextPlayback });
    }
    state.handleRemotePlayerEvent(event);
  }

  private setupListeners() {
    if (!this.socket) return;

    this.socket.on(ROOM_EVENTS.AccountIdentity, ({ userId }: { userId: string }) => { this.sessionId = userId; });

    this.socket.on(ROOM_EVENTS.SafetyIdentity, (identity: { userId: string; token: string }) => {
      this.sessionId = identity.userId;
      this.safetyToken = identity.token;
      if (this.socket) this.socket.auth = { ...(this.socket.auth as object), supportsSafety: true, safetyToken: identity.token, sessionId: identity.userId };
      AsyncStorage.multiSet([[ROOM_SESSION_STORAGE_KEY, identity.userId], [SAFETY_TOKEN_KEY, identity.token]])
        .catch(() => useRoomStore.getState().showToast('房间身份保存失败，重启后屏蔽记录可能无法恢复'));
    });

    this.socket.on('connect', () => {
      console.log('Socket connected:', this.socket?.id);
      const store = useRoomStore.getState();
      store.setConnected(true);
      if (store.errorCode === 'CONNECT_ERROR' || store.errorCode === 'NETWORK_ERROR') {
        store.setError(null);
      }
      this.hasReceivedSnapshotAfterConnect = false;
      if (this.pendingRoomExit) {
        const exit = this.pendingRoomExit;
        this.pendingRoomExit = null;
        if (exit.isHost) {
          this.socket?.emit(ROOM_EVENTS.CloseRoom, { roomId: exit.roomId });
        } else {
          this.socket?.emit(ROOM_EVENTS.LeaveRoom, { roomId: exit.roomId, force: true });
        }
      }
      this.emitRoomEntry();
      if (this.activeActivity?.scope === 'plaza') {
        this.socket?.emit(ACTIVITY_EVENTS.Join, this.activeActivity);
      }
      for (const listener of this.connectListeners) {
        try {
          listener();
        } catch {
          // Ignore listener failure.
        }
      }

      // 断线重连自愈：检查是否需要恢复房间会话
      if (this.lastRoomContext) {
        const reconnectContext = this.lastRoomContext;
        setTimeout(() => {
          // 如果连接已恢复，但服务端未在 700ms 内自动下发快照（说明超过 30s 宽限期会话已被服务端移除），
          // 主动重新触发 joinRoom 恢复会话，避免成为孤儿假死客户端
          if (this.socket?.connected && this.lastRoomContext === reconnectContext && !this.hasReceivedSnapshotAfterConnect) {
            const { roomId, userName, password } = reconnectContext;
            console.log('[Socket] 服务端未自动恢复会话，尝试重新加入房间自愈:', roomId);
            this.joinRoom(userName, roomId, password, 'reconnect');
          }
        }, 700);
      }
    });

    this.socket.on('disconnect', () => {
      this.clearSyncFailure();
      this.pendingRecovery = null;
      console.log('Socket disconnected');
      this.localControlRevision++;
      this.syncReceiver.reset();
      useRoomStore.getState().setConnected(false);
      this.hasReceivedSnapshotAfterConnect = false;
    });

    this.socket.on('connect_error', (error: Error & { data?: { code?: string } }) => {
      this.pendingRoomEntry = null;
      this.finishEntry('failure', error.data?.code || 'CONNECT_ERROR');
      console.log('Socket connect error:', error.message);
      const restricted = error.data?.code === 'CONTENT_RESTRICTED' || error.message.startsWith('服务访问暂受限制');
      if (restricted) {
        this.lastRoomContext = null;
        useRoomStore.getState().reset();
      }
      useRoomStore.getState().setError(restricted ? '服务访问暂受限制，请通过帮助与反馈联系开发者' : error.data?.code ? error.message : '无法连接到服务器', restricted ? 'CONTENT_RESTRICTED' : error.data?.code || 'CONNECT_ERROR');
      useRoomStore.getState().setConnected(false);
      this.hasReceivedSnapshotAfterConnect = false;
    });

    // 监听房间状态快照（加入/创建房间成功或断线重连恢复时下发）
    const handleStateSnapshot = (state: RoomState, confirmation?: { telemetryRequestId?: string } | null) => {
      if (confirmation?.telemetryRequestId && confirmation.telemetryRequestId !== this.latestEntryFlowId) return;
      const myId = this.getUserId();
      const me = state.members.find(member => member.id === myId);
      const isHost = state.hostId === myId || state.hostId === `socket:${this.socket?.id}`;
      const entry = this.pendingRoomEntry;
      const target = entry?.payload.roomId?.toLowerCase();
      // Modern entry replies include confirmation metadata even with analytics off.
      // A bare restore bumps the room revision, unlike a legacy create reply.
      const restoredDuringCreation = entry?.event === ROOM_EVENTS.CreateRoom && !confirmation && (state.revision ?? 1) > 1;
      const partnerWaitingEntry = Boolean(
        entry?.event === ROOM_EVENTS.CreateRoom
        && (entry.payload as CreateRoomPayload).partnerWaiting
        && confirmation,
      );
      const entered = entry?.sent && me && !restoredDuringCreation
        && (partnerWaitingEntry || (target ? target === state.id : entry.event === ROOM_EVENTS.CreateRoom && isHost))
        ? entry : null;
      // Auto-restore can precede a buffered leave on reconnect. An explicit
      // exit or terminal error must not be undone by that in-flight snapshot.
      if (this.lastRoomContext === null && !entered) return;
      const reconnecting = !this.hasReceivedSnapshotAfterConnect;
      const previous = useRoomStore.getState();
      if (!entered && this.lastRoomContext && this.lastRoomContext.roomId !== state.id) return;
      if (previous.roomState?.id === state.id && previous.roomState.instanceId === state.instanceId
        && typeof state.revision === 'number' && typeof previous.roomState.revision === 'number'
        && state.revision < previous.roomState.revision) return;
      this.pendingRecovery = null;
      const context = `${state.id}|${state.hostId}|${state.playback.url || ''}|${state.playback.media?.id || ''}`;
      const changed = this.syncReceiver.setContext(context);
      // Legacy hosts may restart their counters while disconnected.
      if (reconnecting) this.syncReceiver.reset(context);
      this.hasReceivedSnapshotAfterConnect = true;
      const pending = this.pendingHostContext;
      if (!isHost || pending && (pending.roomId !== state.id || pending.instanceId !== state.instanceId || pending.hostId !== state.hostId)) {
        this.pendingHostContext = null;
      }
      // Reconnect snapshots can precede queued navigation/media changes. Keep
      // the latest local intent until its playback revision is acknowledged;
      // then refresh the response cache from every authoritative host snapshot.
      const acknowledged = this.pendingHostContext && (state.playback.syncId ?? 0) >= this.pendingHostContext.syncId
        && state.playback.url === this.pendingHostContext.url
        && (state.playback.media?.id ?? null) === this.pendingHostContext.mediaId;
      if (isHost && (!this.pendingHostContext || acknowledged)) {
        this.pendingHostContext = null;
        this.hostMedia = state.playback.media;
      }
      // A membership snapshot must not replace a fresher locally received heartbeat,
      // but same-episode metadata updates (e.g. host switched video source) must still land.
      const prevPlayback = previous.roomState?.playback;
      const sourceUpdated = Boolean(
        prevPlayback?.media?.id && state.playback.media?.id === prevPlayback.media.id
        && (state.playback.media.source?.id !== prevPlayback.media.source?.id
          || state.playback.media.source?.label !== prevPlayback.media.source?.label),
      );
      const nextState = !isHost && !changed && !reconnecting && previous.roomState && previous.lastRemotePlayerEvent
        ? { ...state, playback: sourceUpdated ? { ...prevPlayback!, media: state.playback.media } : prevPlayback! } : state;
      const password = state.hasPassword === false ? '' : previous.roomState?.id === state.id
        ? previous.savedPassword ?? this.lastRoomContext?.password ?? entered?.payload.password ?? ''
        : entered?.payload.password ?? '';
      if (entered) this.pendingRoomEntry = null;
      if (entered && partnerWaitingEntry) {
        useRoomStore.getState().showToast(
          isHost ? '已开好专属房，TA 打开异起看就能一键进房' : 'TA 已开好房间，已为你一键免密加入',
        );
      }
      // A cold restore can establish membership before an explicit join gets its reply.
      if (me) this.lastRoomContext = { roomId: state.id, userName: me.name, isHost, password: password || undefined };
      // Publish room + authority together so observers cannot see a new room
      // with the old role. Keep deliberate member pauses during normal recovery.
      const roomChanged = Boolean(
        previous.roomState && (previous.roomState.id !== state.id || previous.roomState.instanceId !== state.instanceId),
      );
      const mergedMessages = state.chatMessages
        ? (roomChanged
            ? state.chatMessages
            : (typeof mergeChatWithLocalAmbient === 'function'
                ? mergeChatWithLocalAmbient(state.chatMessages, previous.chatMessages, state.id)
                : state.chatMessages))
        : (roomChanged ? [] : previous.chatMessages);
      useRoomStore.setState({ roomState: nextState, isHost, savedPassword: password, isConnected: true, error: null, errorCode: null,
        chatMessages: mergedMessages,
        ...(isHost !== previous.isHost ? { memberLocalPause: false, memberMediaPending: false } : {}),
      });
      if (me && this.entryAttempt && confirmation?.telemetryRequestId === this.entryAttempt.event.flowId) {
        this.finishEntry('success', undefined, state.members.length);
      }

      if (changed || reconnecting) {
        this.syncRequestedAt = 0;
        this.forceRequestedUntil = 0;
        useRoomStore.setState({ lastRemotePlayerEvent: null });
      }
      if (reconnecting && this.activeActivity && this.activeActivity.scope !== 'plaza') {
        this.socket?.emit(ACTIVITY_EVENTS.Join, this.activeActivity);
      }
      // A paused snapshot has a fixed position. A playing snapshot can be old:
      // request a live sample and also accept the next heartbeat from legacy Web hosts.
      if (!isHost && state.playback?.url && (changed || reconnecting)) {
        if (state.playback.paused) {
          useRoomStore.getState().handleRemotePlayerEvent({
            roomId: state.id,
            actorId: state.hostId || '',
            action: 'video_sync',
            currentTime: state.playback.currentTime || 0,
            playbackRate: state.playback.playbackRate || 1,
            paused: state.playback.paused ?? true,
            duration: state.playback.duration ?? undefined,
            syncId: state.playback.syncId,
            media: state.playback.media,
            receivedAt: Date.now(),
            sampledAt: Date.now(),
            forceSync: true,
          });
        }
        this.requestPlaybackSync(state.id);
      }
    };
    this.socket.on(ROOM_EVENTS.StateSnapshot, handleStateSnapshot);
    this.socket.on(ROOM_EVENTS.StateUpdate, handleStateSnapshot);

    // 监听聊天消息
    this.socket.on(ROOM_EVENTS.ChatMessage, (message: ChatMessage) => {
      const before = useRoomStore.getState();
      if (!before.roomState || message.roomId !== before.roomState.id) return;
      before.addChatMessage(message);
      // Only live, newly appended texts trigger a preview. Snapshots and shared cards have their own UI.
      if (before.chatMessages === useRoomStore.getState().chatMessages || message.kind !== 'text'
        || message.cardType || message.actorId === this.getUserId()) return;
      for (const listener of this.incomingChatListeners) listener(message);
    });

    // 监听播放器事件同步
    this.socket.on(ROOM_EVENTS.PlayerEvent, (payload: PlayerEventPayload) => {
      this.receivePlayback(payload, 'event');
    });

    // 监听同步请求（房主响应跟播请求）
    this.socket.on(ROOM_EVENTS.PlaybackSyncRequest, async (payload) => {
      const receivedClock = readPlaybackClock();
      const state = useRoomStore.getState();
      if (state.isHost && state.roomState) {
        const roomId = state.roomState.id;
        const playbackUrl = state.roomState.playback.url;
        const controlRevision = this.localControlRevision;
        const media = this.hostMedia;
        const pb = await this.sampleCurrentPlayback();
        const current = useRoomStore.getState();
        if (!pb || controlRevision !== this.localControlRevision || !current.isHost
          || current.roomState?.id !== roomId || current.roomState.playback.url !== playbackUrl
          || this.hostMedia?.id !== media?.id || !this.socket?.connected) return;
        const response: PlaybackSyncResponsePayload = {
          roomId: state.roomState.id,
          requesterId: payload.requesterId,
          currentTime: pb.currentTime ?? 0,
          playbackRate: pb.playbackRate || 1,
          paused: pb.paused ?? true,
          duration: pb.duration || null,
          syncId: this.nextSyncId(),
          localTimestamp: (pb.sampledAt ?? Date.now()) / 1000,
          allowResume: true,
          media,
          clockReply: playbackClockReply(payload.clockProbeId, receivedClock),
        };
        this.socket?.emit(ROOM_EVENTS.PlaybackSyncResponse, response);
      }
    });

    // 监听同步响应（成员收到房主回传的播放状态）
    this.socket.on(ROOM_EVENTS.PlaybackSyncResponse, (payload: PlaybackSyncResponsePayload) => {
      const state = useRoomStore.getState();
      if (!state.isHost && state.roomState && state.roomState.id === payload.roomId
        && (!payload.hostId || payload.hostId === state.roomState.hostId)
        && (!payload.requesterId || payload.requesterId === this.getUserId())) {
        this.receivePlayback({
          roomId: payload.roomId,
          actorId: state.roomState.hostId || '',
          action: 'video_sync',
          currentTime: payload.currentTime,
          playbackRate: payload.playbackRate,
          paused: payload.paused,
          duration: payload.duration ?? undefined,
          syncId: payload.syncId,
          localTimestamp: payload.localTimestamp,
          media: payload.media,
        }, 'response', payload.clockReply);
      }
    });

    // 监听房间关闭或被移出房间
    this.socket.on(ROOM_EVENTS.VipAccess, (access: VipRoomAccess) => {
      if (useRoomStore.getState().roomState?.instanceId === access.instanceId) useVipRoomAccess.setState({ access });
    });
    this.socket.on(VIP_INVITE_QUALIFIED_EVENT, (payload: VipInviteQualifiedPayload) => {
      if (!payload) return;
      const reward = formatInviteReward(payload.rewardDays);
      if (payload.outcome === 'awaiting_login') {
        useRoomStore.getState().showToast(`邀请礼券已就绪！退房后登录即可领取 ${reward}`);
      } else if (payload.role === 'invitee') {
        useRoomStore.getState().showToast(`邀请生效！获赠的 ${reward} 已到账`);
      } else {
        useRoomStore.getState().showToast(`好友已完成登录！你获赠的 ${reward} 已到账`);
      }
      void refreshVipStatus().catch(() => {});
    });
    this.socket.on(PARTNER_STATUS_UPDATE_EVENT, (payload: PartnerStatusUpdatePayload) => {
      for (const listener of this.partnerUpdateListeners) {
        try {
          listener(payload);
        } catch {
          // Ignore listener failure.
        }
      }
    });
    this.socket.on(PARTNER_WATCHLIST_UPDATE_EVENT, (payload: PartnerWatchlistUpdatePayload) => {
      for (const listener of this.partnerWatchlistListeners) {
        try {
          listener(payload);
        } catch {
          // Ignore listener failure.
        }
      }
    });
    this.socket.on(ROOM_WATCHLIST_SHOWCASE_EVENT, (payload: RoomWatchlistShowcaseBroadcast) => {
      for (const listener of this.roomWatchlistShowcaseListeners) {
        try {
          listener(payload);
        } catch {
          // Ignore listener failure.
        }
      }
    });
    this.socket.on(ROOM_WATCHLIST_WANT_EVENT, (payload: RoomWatchlistWantBroadcast) => {
      for (const listener of this.roomWatchlistWantListeners) {
        try {
          listener(payload);
        } catch {
          // Ignore listener failure.
        }
      }
    });
    this.socket.on(ROOM_EVENTS.RoomReaction, (payload: RoomReactionBroadcast) => {
      if (!payload || !payload.roomId) return;
      for (const listener of this.roomReactionListeners) {
        try {
          listener(payload);
        } catch {
          // Ignore listener failure.
        }
      }
    });
    this.link!.on(ROOM_EVENTS.VoiceRoomState, (snapshot: VoiceRoomSnapshot) => {
      const currentRoom = useRoomStore.getState().roomState;
      if (!snapshot || !currentRoom || snapshot.roomId !== currentRoom.id) return;
      if (snapshot.roomInstanceId && currentRoom.instanceId && snapshot.roomInstanceId !== currentRoom.instanceId) return;
      useRoomStore.getState().setVoiceRoomState(snapshot);
    });
    this.link!.on(ROOM_EVENTS.VoiceCallNotice, (notice: VoiceCallNoticePayload) => {
      const currentRoom = useRoomStore.getState().roomState;
      if (!notice || !currentRoom || notice.roomId !== currentRoom.id) return;
      if (notice.roomInstanceId && currentRoom.instanceId && notice.roomInstanceId !== currentRoom.instanceId) return;
      for (const listener of this.voiceCallNoticeListeners) {
        try {
          listener(notice);
        } catch {
          // Ignore listener failure.
        }
      }
    });
    this.socket.on(ACTIVITY_EVENTS.Message, (payload: ActivityBroadcastPayload) => {
      this.emitActivityBridgeEvent({ event: 'message', payload });
    });
    this.socket.on(ACTIVITY_EVENTS.StateSync, (payload: ActivityStateSyncPayload) => {
      this.emitActivityBridgeEvent({ event: 'state_sync', payload });
    });
    this.socket.on(ACTIVITY_EVENTS.Presence, (payload: ActivityPresencePayload) => {
      this.emitActivityBridgeEvent({ event: 'presence', payload });
    });
    this.socket.on(ROOM_EVENTS.CloseRoom, (payload?: CloseRoomPayload) => {
      if (payload?.roomId && useRoomStore.getState().roomState?.id !== payload.roomId) return;
      this.clearSyncFailure();
      this.pendingRoomEntry = null;
      this.lastRoomContext = null;
      useRoomStore.getState().reset();
      if (payload?.reason === 'moderation') {
        useRoomStore.getState().setError('服务访问暂受限制，请通过帮助与反馈联系开发者', 'CONTENT_RESTRICTED');
        useRoomStore.getState().showToast('服务访问暂受限制，请通过帮助与反馈联系开发者');
      } else if (payload?.reason === 'vip-quota') {
        useRoomStore.getState().setError('今日免费观影时长已用完', 'VIP_QUOTA');
      } else useRoomStore.getState().showToast('房主已解散房间');
    });

    this.socket.on(ROOM_EVENTS.Error, (error) => {
      if (error.telemetryRequestId && error.telemetryRequestId !== this.latestEntryFlowId) return;
      const entry = this.pendingRoomEntry;
      // Creation checks availability on the server, including simultaneous
      // attempts to reuse the same ID. Only automatic entry retries randomly.
      if (error.code === 'ROOM_EXISTS' && entry?.sent && entry.fallbackToRandomRoomId && !useRoomStore.getState().roomState) {
        entry.fallbackToRandomRoomId = false;
        entry.payload.roomId = undefined;
        entry.sent = false;
        if (this.entryAttempt?.timer) {
          clearTimeout(this.entryAttempt.timer);
          this.entryAttempt.timer = undefined;
        }
        this.emitRoomEntry();
        return;
      }
      // An older server may not support idempotent foreground joins. Preserve
      // its existing room instead of surfacing an error for this recovery probe.
      if (!error.telemetryRequestId && error.code === 'ALREADY_IN_ROOM' && !entry?.sent && this.pendingRecovery
        && Date.now() - this.pendingRecovery.at < 5000
        && this.lastRoomContext?.roomId === this.pendingRecovery.roomId) {
        this.pendingRecovery = null;
        return;
      }
      // If the local client has no active room (e.g. after an offline exit or
      // stale cross-device session like a closed web tab), automatically leave
      // the stale server room once and retry the requested entry seamlessly.
      if (error.code === 'ALREADY_IN_ROOM' && error.roomId && entry?.sent && !entry.retriedAfterExit
        && !useRoomStore.getState().roomState && !this.lastRoomContext && this.socket?.connected) {
        entry.retriedAfterExit = true;
        entry.sent = false;
        let finished = false;
        const retry = () => {
          if (finished || this.pendingRoomEntry !== entry) return;
          finished = true;
          clearTimeout(fallbackTimer);
          if (this.entryAttempt?.timer) {
            clearTimeout(this.entryAttempt.timer);
            this.entryAttempt.timer = undefined;
          }
          this.emitRoomEntry();
        };
        const fallbackTimer = setTimeout(retry, 1500);
        this.socket.emit(ROOM_EVENTS.LeaveRoom, { roomId: error.roomId, force: true }, retry);
        return;
      }
      // Untagged restrictions while in a room can apply to the entire connection.
      const legacyEntryError = !error.telemetryRequestId && ROOM_ENTRY_ERRORS.has(error.code)
        && (error.code !== 'CONTENT_RESTRICTED' || !this.lastRoomContext);
      if (error.telemetryRequestId) this.finishEntry('failure', error.code);
      else if (entry?.sent && legacyEntryError) this.finishEntry('unconfirmed', error.code);
      if (entry?.sent && (error.telemetryRequestId || legacyEntryError)) {
        this.pendingRoomEntry = null;
        if (this.lastRoomContext && ROOM_ENTRY_ERRORS.has(error.code)) {
          useRoomStore.getState().showToast(error.message);
          return;
        }
      }
      if (error.code === 'SESSION_EXPIRED') {
        expireAccountSession();
        setTimeout(() => { if (this.socket && !this.socket.connected) this.socket.connect(); }, 100);
      }
      if (error.code === 'HOST_ONLY') {
        void this.recoverRoom().catch(() => {});
        return;
      }
      if (error.code === 'HOST_UNAVAILABLE') {
        if (useRoomStore.getState().roomState && playbackMonotonicNow() < this.forceRequestedUntil) {
          this.forceRequestedUntil = 0;
          this.clearSyncFailure();
          useRoomStore.getState().showToast(error.message);
        }
        return;
      }
      if (['ROOM_NOT_FOUND', 'KICKED', 'MEMBER_BLOCKED', 'CONTENT_RESTRICTED', 'SESSION_REVOKED', 'SESSION_REPLACED', 'UPDATE_REQUIRED'].includes(error.code)) {
        if (error.code === 'SESSION_REPLACED') this.link?.release();
        this.pendingRoomEntry = null;
        this.lastRoomContext = null;
        useRoomStore.getState().reset();
        if (error.code === 'SESSION_REPLACED') useRoomStore.getState().showToast(error.message);
      } else if (error.code === 'INVALID_PASSWORD') {
        this.lastRoomContext = null;
      }
      useRoomStore.getState().setError(error.message, error.code);
    });
  }

  private async safetyRequest<T>(event: string, payload: unknown): Promise<T> {
    if (!this.socket?.connected) throw new Error('连接已断开，请重连后重试');
    try {
      const result = await this.socket.timeout(10000).emitWithAck(event, payload) as SafetyResult<T>;
      if (!result.ok) throw new Error(result.error);
      return result.data;
    } catch (error) {
      if ((error as Error).message === 'operation has timed out') throw new Error('未收到服务器确认，请稍后重试');
      throw error;
    }
  }

  report(input: SafetyReportInput) { return this.safetyRequest<{ id: string }>(ROOM_EVENTS.SafetyReport, input); }
  listBlocks() { return this.safetyRequest<SafetyBlock[]>(ROOM_EVENTS.SafetyBlocks, {}); }
  unblock(targetId: string) { return this.safetyRequest(ROOM_EVENTS.SafetyUnblock, { targetId }); }
  listReports() { return this.safetyRequest<{ id: string; createdAt: number; status: 'pending' | 'reviewing' | 'resolved'; result: string | null }[]>(ROOM_EVENTS.SafetyReports, {}); }
  async blockAndLeave(roomId: string, targetId: string) {
    await this.safetyRequest(ROOM_EVENTS.SafetyBlock, { roomId, targetId });
    this.pendingRoomEntry = null;
    this.lastRoomContext = null;
    useRoomStore.getState().reset();
  }

  getUserId() {
    return this.sessionId || (this.socket?.id ? `socket:${this.socket.id}` : '');
  }

  // 发送指令
  private nextSyncId() {
    this.lastSentSyncId = Math.max(this.lastSentSyncId + 1, Date.now());
    return this.lastSentSyncId;
  }

  createRoom(userName: string, roomId?: string, password?: string, source: TelemetryEntrySource = 'manual', options?: {
    reuseLastRoomId?: boolean; initialPlayback?: CreateRoomPayload['initialPlayback']; partnerWaiting?: boolean;
  }) {
    this.beginEntry('create', source);
    useRoomStore.getState().setError(null);
    const payload: CreateRoomPayload = {
      userName,
      roomId: roomId?.trim() || undefined,
      password: password?.trim() || undefined,
      ...(options?.initialPlayback ? { initialPlayback: options.initialPlayback } : {}),
      ...(options?.partnerWaiting ? { partnerWaiting: true } : {}),
    };
    const entry: PendingRoomEntry = { event: ROOM_EVENTS.CreateRoom, payload };
    this.pendingRoomEntry = entry;
    this.sendRoomEntry(entry, !payload.roomId && options?.reuseLastRoomId);
  }

  joinRoom(
    userName: string,
    roomId: string,
    password?: string,
    source: TelemetryEntrySource = 'manual',
    options?: { partnerJoin?: boolean },
  ) {
    this.beginEntry('join', source);
    const payload: JoinRoomPayload = {
      userName,
      roomId: roomId.trim(),
      password: password?.trim() || undefined,
      ...(options?.partnerJoin ? { partnerJoin: true } : {}),
    };
    if (source === 'reconnect') {
      this.socket?.emit(ROOM_EVENTS.JoinRoom, payload);
      return;
    }
    useRoomStore.getState().setError(null);
    const entry: PendingRoomEntry = { event: ROOM_EVENTS.JoinRoom, payload };
    this.pendingRoomEntry = entry;
    this.sendRoomEntry(entry);
  }

  private sendRoomEntry(entry: PendingRoomEntry, reuseLastRoomId = false) {
    const { payload } = entry;
    // Registration can pause here for human verification. A cancelled or
    // superseded request must never be replayed by a later connection.
    void this.connect().then(async () => {
      if (this.pendingRoomEntry !== entry) return;
      if (reuseLastRoomId) {
        // This is the shared create/join history also used by MembersPanel.
        let rememberedRoomId: string | undefined;
        try { rememberedRoomId = (await AsyncStorage.getItem('@yiqikan_last_room_id'))?.trim().toLowerCase() || undefined; }
        catch { /* Unavailable local history must not block automatic creation. */ }
        if (this.pendingRoomEntry !== entry) return;
        payload.roomId = rememberedRoomId;
        entry.fallbackToRandomRoomId = Boolean(rememberedRoomId);
      }
      entry.ready = true;
      this.emitRoomEntry();
    }).catch(error => {
      if (this.pendingRoomEntry !== entry) return;
      this.pendingRoomEntry = null;
      this.reportConnectionError(error);
    });
  }

  private emitRoomEntry() {
    const entry = this.pendingRoomEntry;
    if (!entry?.ready || entry.sent || !this.socket?.connected) return;
    const { event, payload } = entry;
    // Device login may have loaded a newer profile after the form was opened.
    const profile = useAccountProfile.getState().summary;
    if (profile?.profileUpdatedAt && profile.nickname?.trim()) payload.userName = profile.nickname.trim();
    if (this.entryAttempt && !this.entryMeasurementEnabled()) this.finishEntry('cancelled');
    const attempt = this.entryAttempt;
    entry.sent = true;
    this.socket.emit(event, { ...payload, ...(attempt ? { telemetryRequestId: attempt.event.flowId } : {}) });
    if (attempt && !attempt.timer) attempt.timer = setTimeout(() => {
      if (this.entryAttempt === attempt) this.finishEntry('unconfirmed', 'TIMEOUT');
    }, 15000);
  }

  updateRoomPassword(roomId: string, password?: string) {
    const payload: UpdateRoomPasswordPayload = {
      roomId,
      password: password !== undefined ? password : '',
    };
    this.socket?.emit(ROOM_EVENTS.UpdateRoomPassword, payload);
  }

  updateMemberName(roomId: string, userName: string) {
    const payload: UpdateMemberNamePayload = {
      roomId,
      userName: userName.trim(),
    };
    this.socket?.emit(ROOM_EVENTS.UpdateMemberName, payload);
  }

  leaveRoom(roomId: string) {
    this.link?.release();
    this.finishEntry('cancelled');
    this.latestEntryFlowId = null;
    this.pendingHostContext = null;
    this.clearSyncFailure();
    this.pendingRecovery = null;
    this.pendingRoomEntry = null;
    this.lastRoomContext = null;
    if (this.activeActivity && this.activeActivity.scope !== 'plaza') {
      this.activeActivity = null;
    }
    const isHost = useRoomStore.getState().isHost;
    if (this.socket?.connected) {
      this.pendingRoomExit = null;
      if (isHost) {
        this.socket.emit(ROOM_EVENTS.CloseRoom, { roomId });
      } else {
        this.socket.emit(ROOM_EVENTS.LeaveRoom, { roomId });
      }
    } else if (roomId) {
      this.pendingRoomExit = { roomId, isHost };
    }
    useRoomStore.getState().reset();
  }

  openManagedVoice: OpenManagedVoice = Object.assign((instanceId:string) => {
    if (this.link?.independent) return this.link.open(instanceId);
    if (!this.socket?.connected) throw new Error('房间连接已断开，请重连后再试');
    return openManagedVoice(this.socket, instanceId);
  }, {
    viaGateway: (id?:string) => !!this.link?.open.viaGateway?.(id),
    waitForReady: (timeoutMs = 8000) => this.link
      ? this.link.waitForConnected(timeoutMs)
      : Promise.resolve(Boolean(this.socket?.connected)),
    onReconnect: (listener: () => void) => this.onVoiceTransportReconnect(listener),
    nudgeReconnect: () => this.nudgeVoiceReconnect(),
  });

  async sendChatMessage(roomId: string, message: string) {
    if (!this.socket?.connected) throw new Error('连接已断开，消息未发送，请重连后重试');
    const payload: ChatMessagePayload = { roomId, message, kind: 'text' };
    let result: ChatMessageResult;
    try {
      result = await this.socket.timeout(10000).emitWithAck(ROOM_EVENTS.ChatMessage, payload);
    } catch {
      throw new Error('未收到发送确认，请检查聊天记录后再重试');
    }
    if (!result.ok) throw new Error(result.error.message);
  }

  async sendRoomWatchlistShowcase(payload: RoomWatchlistShowcasePayload) {
    if (!this.socket?.connected) throw new Error('连接已断开，片单未发送，请重连后重试');
    let result: RoomWatchlistActionResult;
    try {
      result = await this.socket.timeout(10000).emitWithAck(ROOM_WATCHLIST_SHOWCASE_EVENT, payload);
    } catch {
      throw new Error('未收到发送确认，请稍后重试');
    }
    if (!result.ok) throw new Error(result.error?.message || '发送片单失败');
  }

  async sendRoomWatchlistWant(payload: RoomWatchlistWantPayload) {
    if (!this.socket?.connected) throw new Error('连接已断开，请重连后重试');
    let result: RoomWatchlistActionResult;
    try {
      result = await this.socket.timeout(10000).emitWithAck(ROOM_WATCHLIST_WANT_EVENT, payload);
    } catch {
      throw new Error('未收到发送确认，请稍后重试');
    }
    if (!result.ok) throw new Error(result.error?.message || '发送想看请求失败');
  }

  sendRoomReaction(roomId: string, kind: RoomReactionKind, burst = 1) {
    if (!roomId || !this.socket?.connected) return;
    const payload: RoomReactionPayload = {
      roomId,
      kind,
      burst: clampRoomReactionBurst(burst),
    };
    this.socket.volatile.emit(ROOM_EVENTS.RoomReaction, payload);
  }

  reportCoWatch(sample: CoWatchSample) {
    if (this.socket?.connected) this.socket.volatile.emit(CO_WATCH_SAMPLE_EVENT, sample);
  }

  reportVipCoWatch(sample: CoWatchSample) {
    if (this.socket?.connected) this.socket.volatile.emit(VIP_CO_WATCH_EVENT, sample);
  }

  sendPlayerEvent(payload: PlayerEventPayload) {
    const navigation = payload.action === 'load_url' || payload.action === 'navigate' || payload.action === 'reload';
    if ((navigation && payload.url && siteRuleService.localRoomNavigation(payload.url))
      || (payload.media?.pageUrl && siteRuleService.localRoomNavigation(payload.media.pageUrl))) return;
    this.localControlRevision++;
    if (navigation && payload.action !== 'reload' && this.hostMedia?.pageUrl !== payload.url) this.hostMedia = null;
    else if (payload.action === 'media_change' || (payload.media && payload.media.id === this.hostMedia?.id)) this.hostMedia = payload.media;
    const contextChange = navigation || payload.action === 'media_change';
    if (!this.socket || (!this.socket.connected && !contextChange)) return;
    const syncId = payload.syncId ?? this.nextSyncId();
    const state = useRoomStore.getState();
    if (contextChange && state.isHost && state.roomState?.id === payload.roomId) {
      this.pendingHostContext = { roomId: state.roomState.id, instanceId: state.roomState.instanceId,
        hostId: state.roomState.hostId, syncId, mediaId: this.hostMedia?.id ?? null,
        url: navigation && payload.action !== 'reload' ? payload.url ?? '' : state.roomState.playback.url };
    }
    // Socket.IO preserves context changes in order across reconnects. Clock
    // commands are discarded offline and sampled anew when connected again.
    const actorId = payload.actorId || useRoomStore.getState().roomState?.hostId || this.getUserId();
    this.socket.emit(ROOM_EVENTS.PlayerEvent, {
      ...payload, actorId, syncId,
      media: payload.media ?? this.hostMedia,
      localTimestamp: payload.localTimestamp ?? Date.now() / 1000,
    });
  }

  async publishCurrentPlayback(action: 'play' | 'pause') {
    const initial = useRoomStore.getState();
    if (!initial.isHost || !initial.roomState) return;
    const revision = ++this.localControlRevision;
    const { id, hostId } = initial.roomState;
    const url = initial.roomState.playback.url;
    const sample = await this.sampleCurrentPlayback();
    const current = useRoomStore.getState();
    if (!sample || revision !== this.localControlRevision || !current.isHost || current.roomState?.id !== id || current.roomState.hostId !== hostId
      || current.roomState.playback.url !== url || (action === 'pause' && !sample.paused)) return;
    this.sendPlayerEvent({
      roomId: id, actorId: hostId, action: action === 'play' && sample.paused ? 'video_sync' : action,
      currentTime: sample.currentTime, paused: sample.paused, playbackRate: sample.playbackRate,
      duration: sample.duration, localTimestamp: (sample.sampledAt ?? Date.now()) / 1000,
    });
  }

  requestPlaybackSync(roomId: string, force = true) {
    if (!this.socket?.connected) return;
    const state = useRoomStore.getState();
    if (state.isHost || state.roomState?.id !== roomId || state.memberLocalPause || state.memberMediaPending) return;
    const now = playbackMonotonicNow();
    if (now < this.syncRequestedAt) this.forceRequestedUntil = 0;
    if (force) this.forceRequestedUntil = now + 4000;
    if (this.syncRequestedAt > 0 && now >= this.syncRequestedAt && now - this.syncRequestedAt < 800) {
      return;
    }
    this.syncRequestedAt = now;
    if (force) {
      this.clearSyncFailure();
      const context = `${state.roomState.id}|${state.roomState.hostId}|${state.roomState.playback.media?.id || ''}`;
      this.syncFailureTimer = setTimeout(() => {
        this.syncFailureTimer = null;
        const latest = useRoomStore.getState(), room = latest.roomState;
        if (room && `${room.id}|${room.hostId}|${room.playback.media?.id || ''}` === context
          && !latest.isHost && !latest.memberLocalPause && !latest.memberMediaPending) {
          latest.showToast('暂未收到房主播放状态，请稍后重试');
        }
      }, 4000);
      (this.syncFailureTimer as unknown as { unref?: () => void }).unref?.();
    }
    this.syncReceiver.setContext(`${state.roomState.id}|${state.roomState.hostId}|${state.roomState.playback.url || ''}|${state.roomState.playback.media?.id || ''}`);
    this.socket?.emit(ROOM_EVENTS.PlaybackSyncRequest, {
      roomId,
      requesterId: this.getUserId(),
      clockProbeId: this.syncReceiver.beginClockProbe(),
    });
  }

  transferHost(roomId: string, targetId: string) {
    this.socket?.emit(ROOM_EVENTS.TransferHost, { roomId, targetId });
  }

  kickMember(roomId: string, targetId: string) {
    this.socket?.emit(ROOM_EVENTS.KickMember, { roomId, targetId });
  }

  emitActivityJoin(payload: ActivityJoinPayload) {
    this.activeActivity = { ...payload };
    this.socket?.emit(ACTIVITY_EVENTS.Join, payload);
  }

  emitActivityLeave(payload?: ActivityLeavePayload) {
    if (!payload?.activityId || this.activeActivity?.activityId === payload.activityId) {
      this.activeActivity = null;
    }
    this.socket?.emit(ACTIVITY_EVENTS.Leave, payload);
  }

  emitActivityMessage(payload: ActivityMessagePayload) {
    this.socket?.emit(ACTIVITY_EVENTS.Message, payload);
  }

  emitActivityStateSet(payload: ActivityStateSetPayload) {
    this.socket?.emit(ACTIVITY_EVENTS.StateSet, payload);
  }
}

export const socketService = new SocketService();
