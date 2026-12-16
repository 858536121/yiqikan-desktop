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
        lastSyncedRef.current = { roomKey: room?.instanceId ?? room?.id, connected: false, muted: lastSyncedRef.current.muted };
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
  // so peers do not wait for the steady-state 3s poll timer.
  const remoteParticipantsKey = (voiceRoomState?.participants ?? [])
    .map(p => `${p.userId}:${p.muted ? 1 : 0}`)
    .sort()
    .join(',');
  useEffect(() => {
    if (voiceStatus !== 'connected' && voiceStatus !== 'connecting') return;
    if (!remoteParticipantsKey) return;
    refreshRef.current?.();
  }, [remoteParticipantsKey, voiceStatus]);

  const lastSyncedRef = useRef<{ roomKey?: string; connected: boolean; muted: boolean }>({ connected: false, muted: false });
  useEffect(() => {
    const connected = voiceStatus === 'connected';
    if ((!isConnected && !socketService.independentVoice) || !roomKey) {
      lastSyncedRef.current = { connected: false, muted: false };
      return;
    }
    if (voiceStatus === 'connecting' || voiceStatus === 'reconnecting') return;
    const prev = lastSyncedRef.current;
    const failedBeforeConnect = voiceStatus === 'error' && pendingRoomRef.current === roomKey;
    const wasConnected = prev.roomKey === roomKey && prev.connected;
    if (!failedBeforeConnect && !connected && !wasConnected) return;
    if (!failedBeforeConnect && wasConnected && connected && prev.muted === isMuted) return;
    pendingRoomRef.current = null;
    const update = { roomKey, connected, muted: isMuted };
    lastSyncedRef.current = update;
    void socketService.sendVoiceCallAction({ type: 'sync_state', connected, muted: isMuted }).then(reply => {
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
    lastSyncedRef.current = { roomKey: room?.instanceId ?? room?.id, connected: false, muted: isMuted };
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
