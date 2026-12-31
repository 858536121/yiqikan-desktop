import { useCallback, useEffect, useRef } from 'react';
import { useRoomStore } from '../store/useRoomStore';
import { socketService } from './socket';
import type { VoiceStatus } from './voice-types';

interface UseVoiceCallCoordinationOptions {
  voiceStatus: VoiceStatus;
  isMuted: boolean;
  joinVoice: (roomId: string, userId: string, userName: string, options?: { initialMuted?: boolean }) => void;
  leaveVoice: () => void;
  refreshSubscriptions?: () => void;
  onShowToast?: (message: string) => void;
}

const RECONNECTING_SYNC_DELAY_MS = 2000;

export function useVoiceCallCoordination({
  voiceStatus,
  isMuted,
  joinVoice,
  leaveVoice,
  refreshSubscriptions,
  onShowToast,
}: UseVoiceCallCoordinationOptions) {
  const voiceRoomState = useRoomStore(state => state.voiceRoomState);
  const roomKey = useRoomStore(state => state.roomState?.instanceId ?? state.roomState?.id);
  const isConnected = useRoomStore(state => state.isConnected);

  const joinRef = useRef(joinVoice);
  joinRef.current = joinVoice;
  const leaveRef = useRef(leaveVoice);
  leaveRef.current = leaveVoice;
  const refreshRef = useRef(refreshSubscriptions);
  refreshRef.current = refreshSubscriptions;
  const toastRef = useRef(onShowToast);
  toastRef.current = onShowToast;
  const voiceStatusRef = useRef(voiceStatus);
  voiceStatusRef.current = voiceStatus;
  const pendingRoomRef = useRef<string | null>(null);

  const notifyToast = useCallback((message: string) => {
    if (toastRef.current) toastRef.current(message);
    else useRoomStore.getState().showToast(message);
  }, []);

  useEffect(() => {
    return socketService.onVoiceCallNotice(notice => {
      if (notice.kind === 'connect') {
        const room = useRoomStore.getState().roomState;
        const userId = socketService.getUserId();
        if (!room || !userId) return;
        pendingRoomRef.current = room.instanceId ?? room.id;
        const myName = room.members.find(member => member.id === userId)?.name || '我';
        joinRef.current(room.id, userId, myName, { initialMuted: Boolean(notice.initialMuted) });
        return;
      }
      if (notice.kind === 'disconnect') {
        pendingRoomRef.current = null;
        const room = useRoomStore.getState().roomState;
        lastSyncedRef.current = { roomKey: room?.instanceId ?? room?.id, connected: false, muted: lastSyncedRef.current.muted, reconnecting: false };
        leaveRef.current();
        if (notice.message) notifyToast(notice.message);
        return;
      }
      if (notice.message) {
        notifyToast(notice.message);
      }
    });
  }, [notifyToast]);

  // Trigger an immediate SFU subscribe whenever remote voice participants appear/change
  // (including finishing a reconnect and publishing a fresh track) so peers do not wait
  // for the steady-state 3s poll timer.
  const remoteParticipantsKey = (voiceRoomState?.participants ?? [])
    .map(p => `${p.userId}:${p.muted ? 1 : 0}:${p.reconnecting ? 1 : 0}`)
    .sort()
    .join(',');
  useEffect(() => {
    if (voiceStatus !== 'connected' && voiceStatus !== 'connecting') return;
    if (!remoteParticipantsKey) return;
    refreshRef.current?.();
  }, [remoteParticipantsKey, voiceStatus]);

  const lastSyncedRef = useRef<{ roomKey?: string; connected: boolean; muted: boolean; reconnecting: boolean }>({
    connected: false,
    muted: false,
    reconnecting: false,
  });
  useEffect(() => {
    const connected = voiceStatus === 'connected';
    if ((!isConnected && !socketService.independentVoice) || !roomKey) {
      lastSyncedRef.current = { connected: false, muted: false, reconnecting: false };
      return;
    }
    if (voiceStatus === 'connecting') return;
    const prev = lastSyncedRef.current;
    const wasConnected = prev.roomKey === roomKey && prev.connected;
    if (voiceStatus === 'reconnecting') {
      if (!wasConnected || prev.reconnecting) return;
      const timer = setTimeout(() => {
        if (voiceStatusRef.current !== 'reconnecting') return;
        const currentRoom = useRoomStore.getState().roomState;
        if ((currentRoom?.instanceId ?? currentRoom?.id) !== roomKey) return;
        const update = { roomKey, connected: true, muted: isMuted, reconnecting: true };
        lastSyncedRef.current = update;
        void socketService.sendVoiceCallAction({ type: 'sync_state', connected: true, muted: isMuted, reconnecting: true });
      }, RECONNECTING_SYNC_DELAY_MS);
      return () => clearTimeout(timer);
    }
    const failedBeforeConnect = voiceStatus === 'error' && pendingRoomRef.current === roomKey;
    if (!failedBeforeConnect && !connected && !wasConnected) return;
    if (!failedBeforeConnect && wasConnected && connected && prev.muted === isMuted && !prev.reconnecting) return;
    pendingRoomRef.current = null;
    const update = { roomKey, connected, muted: isMuted, reconnecting: false };
    lastSyncedRef.current = update;
    void socketService.sendVoiceCallAction({ type: 'sync_state', connected, muted: isMuted, ...(connected ? { reconnecting: false } : {}) }).then(reply => {
      if (connected && !reply.ok && reply.code === 'VOICE_SESSION_EXPIRED' && lastSyncedRef.current === update) {
        const room = useRoomStore.getState().roomState;
        if ((room?.instanceId ?? room?.id) === roomKey) leaveRef.current();
      }
    });
  }, [isConnected, isMuted, roomKey, voiceStatus]);

  const requestVoice = useCallback(async (muted = false) => {
    const { roomState, isConnected: socketConnected } = useRoomStore.getState();
    const userId = socketService.getUserId();
    if (!roomState || !userId) {
      notifyToast('请先加入房间');
      return;
    }
    if (voiceStatusRef.current === 'error') {
      leaveRef.current();
    }
    if (!socketConnected && !socketService.independentVoice) {
      const myName = roomState.members.find(member => member.id === userId)?.name || '我';
      joinRef.current(roomState.id, userId, myName, { initialMuted: muted });
      return;
    }
    const reply = await socketService.sendVoiceCallAction({ type: 'request', muted });
    if (!reply.ok && reply.message) {
      notifyToast(reply.message);
    } else if (reply.ok && reply.state?.mode === 'waiting') {
      notifyToast('已预约语音，好友进房后将自动邀请连麦');
    }
  }, [notifyToast]);

  const acceptVoice = useCallback(async (muted = false) => {
    const { roomState, isConnected: socketConnected } = useRoomStore.getState();
    const userId = socketService.getUserId();
    if (!roomState || !userId) return;
    if (voiceStatusRef.current === 'error') {
      leaveRef.current();
    }
    if (!socketConnected && !socketService.independentVoice) {
      const myName = roomState.members.find(member => member.id === userId)?.name || '我';
      joinRef.current(roomState.id, userId, myName, { initialMuted: muted });
      return;
    }
    const reply = await socketService.sendVoiceCallAction({ type: 'accept', muted });
    if (!reply.ok && reply.message) {
      notifyToast(reply.message);
    }
  }, [notifyToast]);

  const declineVoice = useCallback(async () => {
    await socketService.sendVoiceCallAction({ type: 'decline' });
  }, []);

  const cancelVoice = useCallback(async () => {
    leaveRef.current();
    await socketService.sendVoiceCallAction({ type: 'cancel' });
  }, []);

  const hangupVoice = useCallback(async () => {
    pendingRoomRef.current = null;
    const room = useRoomStore.getState().roomState;
    lastSyncedRef.current = { roomKey: room?.instanceId ?? room?.id, connected: false, muted: isMuted, reconnecting: false };
    const hangupPromise = socketService.sendVoiceCallAction({ type: 'hangup' });
    leaveRef.current();
    await hangupPromise;
  }, [isMuted]);

  return {
    voiceRoomState,
    requestVoice,
    acceptVoice,
    declineVoice,
    cancelVoice,
    hangupVoice,
  };
}
