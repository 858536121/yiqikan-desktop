import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, NativeModules } from 'react-native';
import { resolveVoiceChannelId, type OpenManagedVoice } from '@yiqikan/shared';
import {
  clampVoiceVolumePercent,
  emptyVoiceStats,
  NATIVE_VOICE_MAX_GAIN,
  VOICE_VOLUME_DEFAULT,
  voiceVolumePercentToGain,
} from './voice-types';
import type { VoiceDiagnostics, VoiceReconnectEvent, VoiceStats, VoiceStatus, VoiceTransport } from './voice-types';
import { NativeVoiceEngine } from './native-voice-engine';
import { iosAudioSession } from './ios-audio-session';
import { useRoomStore } from '../store/useRoomStore';

export interface VoiceNetworkEvent {
  connected: boolean;
  typeChanged: boolean;
}

export function useNativeVoice({ onShowToast, openManagedVoice, onNetworkChange, onVoiceReconnect }: {
  onShowToast?: (message: string) => void;
  openManagedVoice?: OpenManagedVoice;
  onNetworkChange?: (listener: (event: VoiceNetworkEvent) => void) => () => void;
  onVoiceReconnect?: (event: VoiceReconnectEvent) => void;
}): VoiceTransport {
  const [voiceStatus, setStatus] = useState<VoiceStatus>('idle');
  const [errorMessage, setError] = useState<string | null>(null);
  const [isMuted, setMuted] = useState(false), [isDeafened, setDeafened] = useState(false);
  const [callVolume, setVolume] = useState(VOICE_VOLUME_DEFAULT);
  const [stats, setStats] = useState<VoiceStats>(emptyVoiceStats);
  const [remoteAudioPeerIds, setRemoteAudioPeerIds] = useState<string[]>([]);
  const [voiceDiagnostics, setDiagnostics] = useState<VoiceDiagnostics | null>(null);
  const engine = useRef<NativeVoiceEngine | null>(null);
  const unmuteRequest = useRef<object | null>(null);
  const controls = useRef({ muted: false, deafened: false, volume: 1 });
  const diagnosticsEnabled = useRef(false);
  const toast = useRef(onShowToast); toast.current = onShowToast;
  const reconnectTelemetry = useRef(onVoiceReconnect); reconnectTelemetry.current = onVoiceReconnect;
  const notifyToast = useCallback((message: string) => {
    if (toast.current) toast.current(message);
    else useRoomStore.getState().showToast(message);
  }, []);
  const alive = useRef(true);
  const statusRef = useRef<VoiceStatus>('idle');
  const journal = useRef<Array<{ at: number; type: string; payload: unknown }>>([]);
  const statsDeadline = useRef<ReturnType<typeof setTimeout> | null>(null);
  const record = useCallback((type: string, payload: unknown) => {
    if (!diagnosticsEnabled.current) return;
    journal.current.push({ at: Date.now(), type, payload });
    if (journal.current.length > 600) journal.current.shift();
  }, []);
  const clearStats = useCallback(() => {
    if (statsDeadline.current) clearTimeout(statsDeadline.current);
    statsDeadline.current = null; if (alive.current) setStats(emptyVoiceStats());
  }, []);
  const leaveVoice = useCallback(() => {
    unmuteRequest.current = null;
    statusRef.current = 'idle';
    engine.current?.leave(); clearStats();
    if (alive.current) { setStatus('idle'); setError(null); setDiagnostics(null); setRemoteAudioPeerIds([]); }
  }, [clearStats]);
  const refreshSubscriptions = useCallback(() => {
    engine.current?.nudgeSubscribe();
  }, []);
  const joinVoice = useCallback((room: string, uid: string, name: string, options?: { initialMuted?: boolean }) => {
    unmuteRequest.current = null;
    setError(null);
    if (typeof options?.initialMuted === 'boolean') {
      controls.current.muted = options.initialMuted;
      setMuted(options.initialMuted);
    }
    try {
      const state = useRoomStore.getState().roomState;
      if (state?.id !== room) throw new Error('语音房间尚未就绪，请重新进入房间');
      const managedInstanceId = state.voiceProvider === 'managed' || openManagedVoice?.viaGateway?.(state.instanceId) ? state.instanceId : undefined;
      if (state.voiceProvider === 'managed' && (!managedInstanceId || !openManagedVoice)) throw new Error('当前语音暂不可用，请稍后重试');
      if (!NativeModules.WebRTCModule) throw new Error('当前安装包缺少语音组件，请更新 App 后重试');
      if (!engine.current) {
        // Load the native SDK on the first call, after checking the installed binary.
        const rtc = require('react-native-webrtc') as typeof import('react-native-webrtc');
        engine.current = new NativeVoiceEngine({ rtc, openManagedVoice, activate: () => iosAudioSession.activate(),
          deactivate: () => iosAudioSession.deactivate(), snapshot: async () => iosAudioSession.snapshot(),
          recover: retry => iosAudioSession.recover(retry), log: record,
          restartAudio: () => iosAudioSession.restartAudio(),
          onReconnectEvent(event) {
            try { reconnectTelemetry.current?.({ source: 'native_webrtc', ...event }); } catch {}
          },
          status(next, error) {
            if (!alive.current) return;
            const prev = statusRef.current;
            statusRef.current = next;
            if (next === 'idle' || next === 'error' || next === 'reconnecting') unmuteRequest.current = null;
            record('VOICE_STATUS', { status: next }); setStatus(next);
            if (next !== 'connected') { clearStats(); setDiagnostics(null); setRemoteAudioPeerIds([]); }
            if (error) { setError(error); setDiagnostics(null); notifyToast(error); }
            if (next === 'connected') {
              notifyToast(prev === 'reconnecting' ? '语音通话已恢复' : '已连接语音频道');
            } else if (next === 'reconnecting' && prev !== 'reconnecting') {
              notifyToast('语音网络波动，正在重连...');
            }
          },
          remotePeers(peerIds) {
            if (!alive.current) return;
            setRemoteAudioPeerIds(peerIds);
          },
          stats(value) {
            if (!alive.current) return;
            setStats(value);
            if (statsDeadline.current) clearTimeout(statsDeadline.current);
            statsDeadline.current = setTimeout(clearStats, 1500);
          },
          diagnostics(value) { if (alive.current && diagnosticsEnabled.current) setDiagnostics(value); },
        });
      }
      engine.current.setMuted(controls.current.muted);
      engine.current.setDeafened(controls.current.deafened);
      engine.current.setVolume(controls.current.volume);
      engine.current.setDiagnosticsEnabled(diagnosticsEnabled.current);
      if (managedInstanceId) void engine.current.join(resolveVoiceChannelId(state), uid, name, false, managedInstanceId);
      else void engine.current.join(resolveVoiceChannelId(state), uid, name);
    } catch (error) {
      statusRef.current = 'error';
      clearStats(); setStatus('error'); setError((error as Error).message); notifyToast((error as Error).message);
    }
  }, [record, clearStats, openManagedVoice, notifyToast]);

  useEffect(() => {
    alive.current = true;
    const unsubscribe = iosAudioSession.subscribe(state => {
      engine.current?.setInterrupted(state.interrupted); record('NATIVE_SESSION', state);
      // Audio-device callbacks report state; recovering them would feed back into start/stop.
      if (state.reason === 'route-change' || state.reason === 'media-services-reset' || state.reason === 'interruption-ended') {
        void engine.current?.recoverAudioSession(state.reason !== 'route-change');
      }
    });
    const sub = AppState.addEventListener('change', next => {
      if (next === 'active') {
        void engine.current?.recoverAudioSession(true);
        engine.current?.checkConnection?.('foreground');
      }
    });
    return () => { alive.current = false; unsubscribe(); sub.remove(); engine.current?.leave(); clearStats(); };
  }, [record, clearStats]);
  useEffect(() => {
    const unsubscribeReconnect = openManagedVoice?.onReconnect?.(() => {
      engine.current?.handleTransportReconnect?.();
    });
    const unsubscribeNetwork = onNetworkChange?.(({ connected, typeChanged }) => {
      if (!connected) return;
      openManagedVoice?.nudgeReconnect?.();
      engine.current?.checkConnection?.(typeChanged ? 'network-switch' : 'network-online');
    });
    return () => {
      unsubscribeReconnect?.();
      unsubscribeNetwork?.();
    };
  }, [openManagedVoice, onNetworkChange]);
  const roomKey = useRoomStore(state => state.roomState?.instanceId ?? state.roomState?.id);
  const previousRoom = useRef(roomKey);
  useEffect(() => {
    if (previousRoom.current && previousRoom.current !== roomKey) leaveVoice();
    previousRoom.current = roomKey;
  }, [roomKey, leaveVoice]);
  const setVoiceDiagnosticsEnabled = useCallback((enabled: boolean) => {
    diagnosticsEnabled.current = enabled; setDiagnostics(null);
    if (enabled) journal.current = [];
    engine.current?.setDiagnosticsEnabled(enabled);
  }, []);
  const setRecoveryPolicy = useCallback((policy: 'current' | 'abnormal-only') => {
    record('RECOVERY_POLICY', { policy, applies: false, engine: 'native-webrtc' });
  }, [record]);
  const notifyVideoPlayback = useCallback((paused: boolean) => { record('VIDEO_PLAYBACK', { paused }); }, [record]);
  const getVoiceDiagnosticLog = useCallback(() => journal.current.slice(), []);
  return { engine: 'native-webrtc', voiceStatus, errorMessage, isMuted, isDeafened, callVolume,
    stats: voiceStatus === 'connected' ? { ...stats, localVolume: isMuted ? 0 : stats.localVolume,
      isLocalSpeaking: !isMuted && stats.isLocalSpeaking, maxRemoteVolume: isDeafened ? 0 : stats.maxRemoteVolume,
      isRemoteSpeaking: !isDeafened && stats.isRemoteSpeaking,
      remoteSpeakingByUserId: isDeafened ? {} : stats.remoteSpeakingByUserId } : emptyVoiceStats(),
    remoteAudioPeerIds: voiceStatus === 'connected' ? remoteAudioPeerIds : [],
    joinVoice, leaveVoice, refreshSubscriptions,
    toggleMute() {
      const next = !controls.current.muted;
      if (next || voiceStatus === 'idle' || voiceStatus === 'error') {
        engine.current?.setMuted(next);
        controls.current.muted = next;
        setMuted(next);
        if (next) clearStats();
        return;
      }
      if (!engine.current || unmuteRequest.current) return;
      const request = {};
      unmuteRequest.current = request;
      void engine.current.enableMicrophone().then(enabled => {
        if (!enabled || !alive.current || unmuteRequest.current !== request) return;
        controls.current.muted = false;
        setMuted(false);
      }).catch(() => {
        if (alive.current && unmuteRequest.current === request) notifyToast('无法开启麦克风，请检查录音权限后重试');
      }).finally(() => {
        if (unmuteRequest.current === request) unmuteRequest.current = null;
      });
    },
    toggleDeafen() { const next = !controls.current.deafened; controls.current.deafened = next;
      setDeafened(next); engine.current?.setDeafened(next); if (next) clearStats(); },
    setCallVolume(vol) {
      const next = clampVoiceVolumePercent(vol);
      const gain = voiceVolumePercentToGain(next, NATIVE_VOICE_MAX_GAIN);
      controls.current.volume = gain;
      setVolume(next);
      engine.current?.setVolume(gain);
    },
    notifyVideoPlayback,
    voiceDiagnostics,
    setVoiceDiagnosticsEnabled, setRecoveryPolicy, getVoiceDiagnosticLog,
  };
}
