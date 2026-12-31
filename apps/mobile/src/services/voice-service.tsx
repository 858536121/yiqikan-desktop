import React, { useRef, useState, useCallback, useEffect, createContext, useContext } from 'react';
import { StyleSheet, View, AppState, PermissionsAndroid, Platform } from 'react-native';
import { WebView } from 'react-native-webview';
import { resolveVoiceChannelId, type ManagedVoiceCall, type OpenManagedVoice } from '@yiqikan/shared';
import { VOICE_BRIDGE_HTML } from './voice-bridge-html';
import { useRoomStore } from '../store/useRoomStore';
import { showAlert } from '../store/useDialogStore';
import { iosAudioSession } from './ios-audio-session';
import {
  clampVoiceVolumePercent,
  emptyVoiceStats,
  VOICE_VOLUME_DEFAULT,
  voiceVolumePercentToGain,
  WEB_VOICE_MAX_GAIN,
} from './voice-types';
import type { VoiceStatus, VoiceStats, VoiceContextValue, VoiceDiagnostics, VoiceReconnectEvent, VoiceReconnectReason, VoiceRecoveryPolicy, VoiceTransport } from './voice-types';
import { NATIVE_IOS_VOICE_ENABLED } from './native-voice-build';
import { useNativeVoice, type VoiceNetworkEvent } from './native-voice-service';
import { useVoiceCallCoordination } from './use-voice-call-coordination';

const SafeWebView = WebView as React.ComponentType<any>;

export type { VoiceStatus, VoiceStats, VoiceContextValue } from './voice-types';

const VoiceContext = createContext<VoiceContextValue | null>(null);

async function requestMicrophonePermission(isCurrent: () => boolean) {
  if (Platform.OS !== 'android') return true;
  const microphone = PermissionsAndroid.PERMISSIONS.RECORD_AUDIO;
  if (await PermissionsAndroid.check(microphone)) return true;
  return isCurrent() && await PermissionsAndroid.request(microphone) === PermissionsAndroid.RESULTS.GRANTED;
}

interface VoiceProviderProps {
  children: React.ReactNode;
  onShowToast?: (message: string) => void;
  openManagedVoice?: OpenManagedVoice;
  onNetworkChange?: (listener: (event: VoiceNetworkEvent) => void) => () => void;
  onVoiceReconnect?: (event: VoiceReconnectEvent) => void;
}

function useWebVoice({ onShowToast, openManagedVoice, onNetworkChange, onVoiceReconnect }: VoiceProviderProps, manageAudioSession: boolean) {
  const webviewRef = useRef<WebView>(null);
  const reconnectTelemetryRef = useRef(onVoiceReconnect);
  reconnectTelemetryRef.current = onVoiceReconnect;
  const activeReconnectRef = useRef<{ startedAt: number; reason: VoiceReconnectReason; attempt?: number } | null>(null);
  const notifyToast = useCallback((message: string) => {
    if (onShowToast) onShowToast(message);
    else useRoomStore.getState().showToast(message);
  }, [onShowToast]);
  const audioSessionOwnedRef = useRef(false);
  const [isBridgeReady, setIsBridgeReady] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isDeafened, setIsDeafened] = useState(false);
  const [callVolume, setCallVolumeState] = useState(VOICE_VOLUME_DEFAULT);
  const controlsRef = useRef({ muted: false, deafened: false, volume: 1 });
  const [stats, setStats] = useState<VoiceStats>(emptyVoiceStats);
  const [remoteAudioPeerIds, setRemoteAudioPeerIds] = useState<string[]>([]);

  const pendingJoinRef = useRef<{ roomKey: string; voiceRoomId: string; userId: string; userName: string; managed?: boolean } | null>(null);
  const managedCall = useRef<{ instanceId: string; call: ManagedVoiceCall } | null>(null);
  const connectingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callRequestedRef = useRef(false);
  const callGenerationRef = useRef(0);
  const microphonePermissionRef = useRef<number | null>(null);
  const recoveryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshOutputRef = useRef(false);
  const retryInterruptedRef = useRef(false);
  const statusRef = useRef<VoiceStatus>('idle');
  const interruptedRef = useRef(false);
  const statsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [voiceDiagnostics, setVoiceDiagnostics] = useState<VoiceDiagnostics | null>(null);
  const diagnosticsEnabledRef = useRef(false);
  const diagnosticLogRef = useRef<Array<{ at: number; type: string; payload: unknown }>>([]);
  const recoveryPolicyRef = useRef<VoiceRecoveryPolicy>('current');
  const recordDiagnostic = useCallback((type: string, payload: unknown) => {
    if (!diagnosticsEnabledRef.current) return;
    diagnosticLogRef.current.push({ at: Date.now(), type, payload });
    if (diagnosticLogRef.current.length > 600) diagnosticLogRef.current.shift();
  }, []);
  const clearStats = useCallback(() => {
    if (statsTimerRef.current) clearTimeout(statsTimerRef.current);
    statsTimerRef.current = null;
    setStats(emptyVoiceStats());
  }, []);

  const requestAudioRecovery = useCallback((reason: string, refreshOutput = false, retryInterrupted = false) => {
    if (!callRequestedRef.current) return;
    refreshOutputRef.current ||= refreshOutput && (recoveryPolicyRef.current === 'current' || reason === 'output-clock-stalled');
    retryInterruptedRef.current ||= retryInterrupted;
    if (recoveryTimerRef.current) clearTimeout(recoveryTimerRef.current);
    const generation = callGenerationRef.current;
    // Let WebKit finish its playback/route transition before restoring output.
    recoveryTimerRef.current = setTimeout(async () => {
      recoveryTimerRef.current = null;
      const shouldRefresh = refreshOutputRef.current;
      const shouldRetryInterruption = retryInterruptedRef.current;
      refreshOutputRef.current = false;
      retryInterruptedRef.current = false;
      recordDiagnostic('RECOVERY_ATTEMPT', { reason, refreshOutput: shouldRefresh, retryInterrupted: shouldRetryInterruption });
      try {
        const shouldManage = manageAudioSession || audioSessionOwnedRef.current;
        const state = shouldManage ? await iosAudioSession.recover(shouldRetryInterruption) : undefined;
        if (state?.interrupted) return;
        if (state) console.log('[VoiceAudio:Session]', state);
        if (!callRequestedRef.current || generation !== callGenerationRef.current) return;
        interruptedRef.current = false;
        if (state || shouldRetryInterruption) {
          webviewRef.current?.injectJavaScript(
            'window.__voiceClient && window.__voiceClient.setSystemInterrupted(false); true;'
          );
        }
      } catch (error) {
        console.warn('[VoiceAudio] 原生音频会话恢复失败', error);
        if (shouldRetryInterruption) return;
      }
      if (!callRequestedRef.current || generation !== callGenerationRef.current) return;
      webviewRef.current?.injectJavaScript(
        `window.__voiceClient && window.__voiceClient.resumeAudio(${JSON.stringify(reason)}, ${shouldRefresh}); true;`
      );
    }, 250);
  }, [manageAudioSession, recordDiagnostic]);

  const startVoiceBridge = useCallback(async ({ roomKey, voiceRoomId, userId, userName, managed }: NonNullable<typeof pendingJoinRef.current>) => {
    const generation = callGenerationRef.current;
    recordDiagnostic('CONNECTION_STEP', { message: '正在初始化 iOS 音频会话' });
    let interrupted = false;
    try {
      const state = manageAudioSession ? await iosAudioSession.activate() : undefined;
      if (state) audioSessionOwnedRef.current = true;
      if (callRequestedRef.current && generation === callGenerationRef.current) {
        recordDiagnostic('NATIVE_ACTIVATION_RESULT', { available: !!state, state });
      }
      if (state) console.log('[VoiceAudio:Session]', state);
      interrupted = !!state?.interrupted;
    } catch (error) {
      if (callRequestedRef.current && generation === callGenerationRef.current) recordDiagnostic('NATIVE_ACTIVATION_RESULT', { failed: true });
      console.warn('[VoiceAudio] 原生音频会话初始化失败', error);
    }
    const room = useRoomStore.getState().roomState;
    if (!callRequestedRef.current || generation !== callGenerationRef.current || !room ||
        (room.instanceId ?? room.id) !== roomKey || resolveVoiceChannelId(room) !== voiceRoomId) return;
    recordDiagnostic('CONNECTION_STEP', { message: '正在启动语音 WebView' });
    interruptedRef.current = interrupted;
    webviewRef.current?.injectJavaScript(
      `if (window.__voiceClient) { window.__voiceClient.setSystemInterrupted(${interrupted}); window.__voiceClient.setDiagnosticsEnabled(${diagnosticsEnabledRef.current}); window.__voiceClient.setDeafened(${controlsRef.current.deafened}); window.__voiceClient.setVolume(${controlsRef.current.volume}); window.__voiceClient.join(${[voiceRoomId, userId, userName, generation, false, Boolean(managed), controlsRef.current.muted].map(value => JSON.stringify(value)).join(',')}); } true;`
    );
  }, [manageAudioSession, recordDiagnostic]);

  const releaseAudioSession = useCallback(() => {
    callRequestedRef.current = false;
    callGenerationRef.current++;
    if (recoveryTimerRef.current) clearTimeout(recoveryTimerRef.current);
    recoveryTimerRef.current = null;
    refreshOutputRef.current = false;
    retryInterruptedRef.current = false;
    if (manageAudioSession || audioSessionOwnedRef.current) {
      audioSessionOwnedRef.current = false;
      void iosAudioSession.deactivate()?.catch(error => console.warn('[VoiceAudio] 释放音频会话失败', error));
    }
  }, [manageAudioSession]);

  // All terminal paths invalidate the session before any asynchronous cleanup.
  const stopVoice = useCallback((reportCancelled = false) => {
    if (reportCancelled && activeReconnectRef.current) {
      const pending = activeReconnectRef.current;
      activeReconnectRef.current = null;
      try {
        reconnectTelemetryRef.current?.({
          source: 'webview_webrtc',
          outcome: 'cancelled',
          reason: pending.reason,
          elapsedMs: Math.max(0, Date.now() - pending.startedAt),
          ...(typeof pending.attempt === 'number' ? { attempt: pending.attempt } : {}),
        });
      } catch {}
    } else {
      activeReconnectRef.current = null;
    }
    releaseAudioSession();
    managedCall.current?.call.close();
    managedCall.current = null;
    if (connectingTimerRef.current) clearTimeout(connectingTimerRef.current);
    connectingTimerRef.current = null;
    pendingJoinRef.current = null;
    interruptedRef.current = false;
    clearStats();
    setVoiceDiagnostics(null);
    webviewRef.current?.injectJavaScript('window.__voiceClient && window.__voiceClient.leave(); true;');
  }, [releaseAudioSession, clearStats]);

  const handleMessage = (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type !== 'VOICE_LOG' && data.type !== 'VOICE_BRIDGE_READY' &&
          (!callRequestedRef.current || data.sessionId !== callGenerationRef.current)) return;
      if (['VOICE_STATUS', 'VOICE_ICE_STATE', 'VOICE_ERROR', 'VOICE_AUDIO_RECOVERY_REQUEST', 'VOICE_DIAGNOSTICS'].includes(data.type)) {
        recordDiagnostic(data.type, data.payload);
      }
      switch (data.type) {
        case 'VOICE_RPC': {
          const active = managedCall.current;
          const { id, method, params } = data.payload ?? {};
          if (!active || typeof id !== 'string' || !Array.isArray(params)) return;
          const generation = callGenerationRef.current;
          const reply = (payload: unknown) => {
            if (!callRequestedRef.current || generation !== callGenerationRef.current) return;
            webviewRef.current?.injectJavaScript(`window.__voiceClient?.resolveRpc(${JSON.stringify(id)}, ${JSON.stringify(payload)}); true;`);
          };
          void (async () => {
            if (!active.call.isCurrent() && method === 'turn' && openManagedVoice) {
              if (openManagedVoice.waitForReady) {
                const ready = await openManagedVoice.waitForReady(8000);
                if (!callRequestedRef.current || generation !== callGenerationRef.current) return;
                if (!ready) throw new Error('房间连接已断开，请重连后再试');
              }
              active.call.close();
              active.call = openManagedVoice(active.instanceId);
            }
            await active.call.ready;
            return active.call.signal(method, params);
          })().then(result => reply({ result }), error => reply({ error: (error as Error).message }));
          break;
        }
        case 'VOICE_LOG':
          if (callRequestedRef.current && data.sessionId === callGenerationRef.current &&
              ['Join', 'TURN', 'RPC', 'Mic', 'SFU', 'ICE', 'PeerConn', 'ERROR', 'WARN'].includes(data.payload.tag)) {
            // Preserve the connection stage without exporting raw RPC payloads.
            recordDiagnostic('CONNECTION_STEP', { tag: data.payload.tag, message: data.payload.message });
          }
          if (data.payload.tag === 'AudioRecovery' || data.payload.tag === 'Resume') recordDiagnostic(data.type, data.payload);
          console.log(`[Voice:${data.payload.tag}] ${data.payload.message}`, data.payload.extra ?? '');
          break;
        case 'VOICE_AUDIO_RECOVERY_REQUEST':
          requestAudioRecovery(data.payload.reason, !!data.payload.refreshOutput);
          break;
        case 'VOICE_RECONNECT_METRIC': {
          const outcome = data.payload?.outcome;
          const reason = data.payload?.reason;
          if (typeof outcome !== 'string' || typeof reason !== 'string') break;
          const elapsedMs = typeof data.payload?.elapsedMs === 'number' ? data.payload.elapsedMs : undefined;
          const attempt = typeof data.payload?.attempt === 'number' ? data.payload.attempt : undefined;
          if (outcome === 'request') {
            activeReconnectRef.current = { startedAt: Date.now(), reason: reason as VoiceReconnectReason, attempt };
          } else if (outcome === 'success' || outcome === 'failure' || outcome === 'cancelled') {
            activeReconnectRef.current = null;
          }
          try {
            reconnectTelemetryRef.current?.({
              source: 'webview_webrtc',
              outcome: outcome as VoiceReconnectEvent['outcome'],
              reason: reason as VoiceReconnectReason,
              ...(elapsedMs !== undefined ? { elapsedMs } : {}),
              ...(attempt !== undefined ? { attempt } : {}),
            });
          } catch {}
          break;
        }
        case 'VOICE_BRIDGE_READY':
          setIsBridgeReady(true);
          if (pendingJoinRef.current) {
            const pending = pendingJoinRef.current;
            pendingJoinRef.current = null;
            void startVoiceBridge(pending);
          }
          break;
        case 'VOICE_STATUS':
          if (data.payload.status === 'idle' || data.payload.status === 'error') stopVoice();
          statusRef.current = data.payload.status;
          if (data.payload.status !== 'connected') {
            clearStats();
            setRemoteAudioPeerIds([]);
          }
          if (data.payload.status === 'connected' || data.payload.status === 'error' || data.payload.status === 'idle') {
            if (connectingTimerRef.current) {
              clearTimeout(connectingTimerRef.current);
              connectingTimerRef.current = null;
            }
          }
          setVoiceStatus(prev => {
            if (prev === 'reconnecting' && data.payload.status === 'connected') {
              onShowToast?.('语音通话已恢复');
            } else if (data.payload.status === 'connected') {
              onShowToast?.('已连接实时语音频道');
            } else if (data.payload.status === 'reconnecting' && prev !== 'reconnecting') {
              onShowToast?.('语音网络波动，正在重连...');
            }
            return data.payload.status;
          });
          break;
        case 'VOICE_DIAGNOSTICS':
          if (diagnosticsEnabledRef.current) setVoiceDiagnostics(data.payload);
          break;
        case 'VOICE_REMOTE_PEERS':
          if (Array.isArray(data.payload?.peerIds)) {
            setRemoteAudioPeerIds(data.payload.peerIds.filter((id: unknown): id is string => typeof id === 'string'));
          }
          break;
        case 'VOICE_STATS':
          if (statusRef.current !== 'connected' || interruptedRef.current) return;
          setStats({ ...data.payload, remoteSpeakingByUserId: data.payload.remoteSpeakingByUserId ?? {} });
          if (statsTimerRef.current) clearTimeout(statsTimerRef.current);
          statsTimerRef.current = setTimeout(clearStats, 750);
          break;
        case 'VOICE_MUTE_CHANGED':
          controlsRef.current.muted = data.payload.isMuted;
          setIsMuted(data.payload.isMuted);
          break;
        case 'VOICE_MIC_ERROR':
          notifyToast(data.payload.message || '无法开启麦克风，请检查录音权限后重试');
          break;
        case 'VOICE_DEAFEN_CHANGED':
          controlsRef.current.deafened = data.payload.isDeafened;
          setIsDeafened(data.payload.isDeafened);
          break;
        case 'VOICE_VOLUME_CHANGED':
          controlsRef.current.volume = data.payload.volume;
          break;
        case 'VOICE_ERROR':
          stopVoice();
          statusRef.current = 'error';
          console.error('[MobileVoiceBridge:Error]', data.payload);
          setErrorMessage(data.payload.message || '语音连接失败');
          setVoiceStatus('error');
          if (onShowToast) {
            onShowToast(data.payload.message || '语音连接异常，请重试');
          } else {
            showAlert({
              title: '语音提示',
              message: data.payload.message || '连接语音服务器失败',
              type: 'warning',
              icon: 'alert',
            });
          }
          break;
      }
    } catch (e) {
      console.warn('Voice message parse error', e);
    }
  };

  useEffect(() => {
    const unsubscribe = iosAudioSession.subscribe(state => {
      if (!callRequestedRef.current || (!manageAudioSession && !audioSessionOwnedRef.current)) return;
      console.log('[VoiceAudio:Route]', state);
      recordDiagnostic('NATIVE_SESSION', state);
      interruptedRef.current = state.interrupted;
      if (state.interrupted) clearStats();
      webviewRef.current?.injectJavaScript(
        `window.__voiceClient && window.__voiceClient.setSystemInterrupted(${state.interrupted}); true;`
      );
      if (state.interrupted) {
        if (recoveryTimerRef.current) clearTimeout(recoveryTimerRef.current);
        recoveryTimerRef.current = null;
        // iOS can deliver an interruption-began notification only after a
        // suspended app resumes. Let activation decide if it is still active.
        if (AppState.currentState === 'active') {
          requestAudioRecovery('foreground-interruption', true, true);
        }
      } else {
        requestAudioRecovery(state.reason, true);
      }
    });
    return unsubscribe;
  }, [manageAudioSession, requestAudioRecovery, clearStats, recordDiagnostic]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        requestAudioRecovery('foreground', Platform.OS === 'ios', true);
      }
    });
    const unsubscribeReconnect = openManagedVoice?.onReconnect?.(() => {
      if (!callRequestedRef.current) return;
      const staleManaged = Boolean(managedCall.current && !managedCall.current.call.isCurrent());
      if (staleManaged || statusRef.current === 'reconnecting') {
        webviewRef.current?.injectJavaScript(
          'window.__voiceClient && window.__voiceClient.handleTransportReconnect && window.__voiceClient.handleTransportReconnect(); true;'
        );
      }
    });
    const unsubscribeNetwork = onNetworkChange?.(({ connected, typeChanged }) => {
      if (!connected) return;
      openManagedVoice?.nudgeReconnect?.();
      if (!callRequestedRef.current) return;
      const reason = typeChanged ? 'network-switch' : 'network-online';
      webviewRef.current?.injectJavaScript(
        `window.__voiceClient && window.__voiceClient.nudgeReconnect && window.__voiceClient.nudgeReconnect(${JSON.stringify(reason)}); true;`
      );
    });
    return () => {
      sub.remove();
      unsubscribeReconnect?.();
      unsubscribeNetwork?.();
    };
  }, [requestAudioRecovery, openManagedVoice, onNetworkChange]);

  const joinVoice = useCallback((roomId: string, userId: string, userName: string, options?: { initialMuted?: boolean }) => {
    if (callRequestedRef.current) stopVoice();
    if (typeof options?.initialMuted === 'boolean') {
      controlsRef.current.muted = options.initialMuted;
      setIsMuted(options.initialMuted);
    }
    const room = useRoomStore.getState().roomState;
    if (room?.id !== roomId) {
      const message = '语音房间尚未就绪，请重新进入房间';
      statusRef.current = 'error';
      setVoiceStatus('error');
      setErrorMessage(message);
      notifyToast(message);
      return;
    }
    const request = { roomKey: room.instanceId ?? room.id, voiceRoomId: resolveVoiceChannelId(room), userId, userName };
    callRequestedRef.current = true;
    const generation = ++callGenerationRef.current;
    statusRef.current = 'connecting';
    clearStats();
    setVoiceStatus('connecting');
    setErrorMessage(null);

    const current = () => callRequestedRef.current && generation === callGenerationRef.current;
    const failed = (error: Error) => {
      if (!current()) return;
      stopVoice();
      statusRef.current = 'error';
      setVoiceStatus('error');
      setErrorMessage(error.message);
      notifyToast(error.message);
    };

    void (async () => {
      if (!controlsRef.current.muted && !await requestMicrophonePermission(current)) {
        throw new Error('请允许麦克风权限后重新开启语音');
      }
      if (!current()) return;

      connectingTimerRef.current = setTimeout(() => {
        if (statusRef.current === 'connecting') failed(new Error('语音连接超时，请重试'));
      }, 15000);

      const managed = room.voiceProvider === 'managed' || openManagedVoice?.viaGateway?.(room.instanceId);
      if (managed) {
        if (!room.instanceId || !openManagedVoice) throw new Error('当前语音暂不可用，请稍后重试');
        const call = openManagedVoice(room.instanceId);
        managedCall.current = { instanceId: room.instanceId, call };
        await call.ready;
        if (!current()) return;
      }
      const next = { ...request, managed };
      if (!isBridgeReady) pendingJoinRef.current = next;
      else void startVoiceBridge(next);
    })().catch(failed);
  }, [isBridgeReady, onShowToast, openManagedVoice, startVoiceBridge, stopVoice, clearStats]);

  const leaveVoice = useCallback(() => {
    stopVoice(true);
    statusRef.current = 'idle';
    setVoiceStatus('idle');
    setErrorMessage(null);
    setRemoteAudioPeerIds([]);
  }, [stopVoice]);

  const refreshSubscriptions = useCallback(() => {
    webviewRef.current?.injectJavaScript(`window.__voiceClient && window.__voiceClient.nudgeSubscribe && window.__voiceClient.nudgeSubscribe(); true;`);
  }, []);

  const notifyVideoPlayback = useCallback((paused: boolean) => {
    if (Platform.OS === 'ios' && recoveryPolicyRef.current === 'current') requestAudioRecovery(paused ? 'video-pause' : 'video-play', true, true);
  }, [requestAudioRecovery]);

  useEffect(() => {
    return () => {
      leaveVoice();
    };
  }, [leaveVoice]);

  // 联动房间生命周期：当退出房间或房间被重置/解散时，彻底终止 WebRTC 语音通道并释放麦克风
  const currentRoomKey = useRoomStore((state) => state.roomState?.instanceId ?? state.roomState?.id);
  const previousRoomKey = useRef(currentRoomKey);

  useEffect(() => {
    if (previousRoomKey.current && previousRoomKey.current !== currentRoomKey) {
      leaveVoice();
    }
    previousRoomKey.current = currentRoomKey;
  }, [currentRoomKey, leaveVoice]);

  const toggleMute = useCallback(async () => {
    const next = !controlsRef.current.muted;
    if (!callRequestedRef.current) {
      controlsRef.current.muted = next;
      setIsMuted(next);
      return;
    }
    const generation = callGenerationRef.current;
    const current = () => generation === callGenerationRef.current && callRequestedRef.current;
    if (!next) {
      if (microphonePermissionRef.current === generation) return;
      microphonePermissionRef.current = generation;
      try {
        const granted = await requestMicrophonePermission(current);
        if (!current()) return;
        if (!granted) {
          notifyToast('请允许麦克风权限后再开麦');
          return;
        }
        // When an iOS listen-only session unmutes mid-call, activate the native mix-with-others
        // audio session so WebKit's getUserMedia doesn't interrupt ongoing video playback.
        if (Platform.OS === 'ios' && !manageAudioSession && !audioSessionOwnedRef.current) {
          const state = await iosAudioSession.activate().catch(() => undefined);
          if (!current()) {
            if (state) void iosAudioSession.deactivate()?.catch(() => {});
            return;
          }
          if (state) audioSessionOwnedRef.current = true;
        }
      } catch {
        if (current()) notifyToast('无法获取麦克风权限，请重试');
        return;
      } finally {
        if (microphonePermissionRef.current === generation) microphonePermissionRef.current = null;
      }
    } else {
      controlsRef.current.muted = true;
      setIsMuted(true);
      setStats(prev => ({ ...prev, localVolume: 0, isLocalSpeaking: false }));
    }
    webviewRef.current?.injectJavaScript(`window.__voiceClient && window.__voiceClient.setMuted(${next}); true;`);
  }, [manageAudioSession, notifyToast]);

  const toggleDeafen = useCallback(() => {
    const next = !controlsRef.current.deafened;
    controlsRef.current.deafened = next;
    setIsDeafened(next);
    if (next) setStats(prev => ({ ...prev, maxRemoteVolume: 0, isRemoteSpeaking: false, remoteSpeakingByUserId: {} }));
    webviewRef.current?.injectJavaScript(`window.__voiceClient && window.__voiceClient.setDeafened(${next}); true;`);
  }, []);

  const setCallVolume = useCallback((vol: number) => {
    const next = clampVoiceVolumePercent(vol);
    const gain = voiceVolumePercentToGain(next, WEB_VOICE_MAX_GAIN);
    controlsRef.current.volume = gain;
    setCallVolumeState(next);
    webviewRef.current?.injectJavaScript(`window.__voiceClient && window.__voiceClient.setVolume(${gain}); true;`);
  }, []);

  const setVoiceDiagnosticsEnabled = useCallback((enabled: boolean) => {
    diagnosticsEnabledRef.current = enabled;
    setVoiceDiagnostics(null);
    if (enabled) diagnosticLogRef.current = [];
    webviewRef.current?.injectJavaScript(`window.__voiceClient && window.__voiceClient.setDiagnosticsEnabled(${enabled}); true;`);
  }, []);
  const setRecoveryPolicy = useCallback((policy: VoiceRecoveryPolicy) => {
    recoveryPolicyRef.current = policy;
    // A strategy switch must not leave a queued refresh from the previous arm.
    if (recoveryTimerRef.current) clearTimeout(recoveryTimerRef.current);
    recoveryTimerRef.current = null;
    refreshOutputRef.current = false;
    retryInterruptedRef.current = false;
    recordDiagnostic('RECOVERY_POLICY', { policy });
  }, [recordDiagnostic]);
  const getVoiceDiagnosticLog = useCallback(() => diagnosticLogRef.current.slice(), []);
  const voice: VoiceTransport = {
    engine: 'webview-webrtc',
    voiceStatus,
    errorMessage,
    isMuted,
    isDeafened,
    callVolume,
    stats: voiceStatus === 'connected' ? {
      ...stats,
      localVolume: isMuted ? 0 : stats.localVolume,
      isLocalSpeaking: !isMuted && stats.isLocalSpeaking,
      maxRemoteVolume: isDeafened ? 0 : stats.maxRemoteVolume,
      isRemoteSpeaking: !isDeafened && stats.isRemoteSpeaking,
      remoteSpeakingByUserId: isDeafened ? {} : stats.remoteSpeakingByUserId,
    } : emptyVoiceStats(),
    remoteAudioPeerIds: voiceStatus === 'connected' ? remoteAudioPeerIds : [],
    joinVoice, leaveVoice, refreshSubscriptions, toggleMute, toggleDeafen, setCallVolume, notifyVideoPlayback,
    voiceDiagnostics, setVoiceDiagnosticsEnabled, setRecoveryPolicy, getVoiceDiagnosticLog,
  };

  const bridge = (
    <View style={styles.hiddenBridge} pointerEvents="none">
      <SafeWebView
        ref={webviewRef}
        originWhitelist={['*']}
        source={{ html: VOICE_BRIDGE_HTML, baseUrl: 'https://localhost' }}
        onMessage={handleMessage}
        allowsInlineMediaPlayback={true}
        mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="grant"
        javaScriptEnabled={true}
        domStorageEnabled={true}
        style={styles.bridgeWebView}
      />
    </View>
  );
  return { voice, bridge };
}

function WebVoiceProvider(props: VoiceProviderProps) {
  const { voice, bridge } = useWebVoice(props, true);
  const coordination = useVoiceCallCoordination({ ...voice, onShowToast: props.onShowToast });
  return <VoiceContext.Provider value={{ ...voice, ...coordination }}>{props.children}{bridge}</VoiceContext.Provider>;
}

function IOSVoiceProvider(props: VoiceProviderProps) {
  const { voice: webVoice, bridge } = useWebVoice(props, false);
  const nativeVoice = useNativeVoice(props);
  const [engine, setEngine] = useState<VoiceTransport['engine']>('native-webrtc');
  const [hasUsedWebVoice, setHasUsedWebVoice] = useState(false);
  const activeEngine = useRef(engine);
  const voice = engine === 'native-webrtc' ? nativeVoice : webVoice;
  const { joinVoice: joinNative, leaveVoice: leaveNative, refreshSubscriptions: refreshNative, setRecoveryPolicy: setNativeRecovery,
    setVoiceDiagnosticsEnabled: setNativeDiagnostics } = nativeVoice;
  const { joinVoice: joinWeb, leaveVoice: leaveWeb, refreshSubscriptions: refreshWeb, setRecoveryPolicy: setWebRecovery,
    setVoiceDiagnosticsEnabled: setWebDiagnostics } = webVoice;

  const joinVoice = useCallback<VoiceTransport['joinVoice']>((roomId, userId, userName, options) => {
    const initialMuted = options?.initialMuted ?? false;
    // The native iOS audio unit opens the microphone during remote playback.
    // Keep listen-only and subsequent unmute on a single WebKit connection.
    const nextEngine = initialMuted ? 'webview-webrtc' : 'native-webrtc';
    if (activeEngine.current !== nextEngine) {
      if (activeEngine.current === 'native-webrtc') leaveNative();
      else leaveWeb();
      activeEngine.current = nextEngine;
      setEngine(nextEngine);
    }
    if (initialMuted) {
      setHasUsedWebVoice(true);
      joinWeb(roomId, userId, userName, { initialMuted });
    } else {
      joinNative(roomId, userId, userName, { initialMuted });
    }
  }, [joinNative, joinWeb, leaveNative, leaveWeb]);
  const leaveVoice = useCallback(() => {
    if (activeEngine.current === 'native-webrtc') leaveNative();
    else leaveWeb();
  }, [leaveNative, leaveWeb]);
  const refreshSubscriptions = useCallback(() => {
    if (activeEngine.current === 'native-webrtc') refreshNative();
    else refreshWeb();
  }, [refreshNative, refreshWeb]);
  const setVoiceDiagnosticsEnabled = useCallback((enabled: boolean) => {
    setNativeDiagnostics(enabled);
    setWebDiagnostics(enabled);
  }, [setNativeDiagnostics, setWebDiagnostics]);
  const setRecoveryPolicy = useCallback((policy: VoiceRecoveryPolicy) => {
    setNativeRecovery(policy);
    setWebRecovery(policy);
  }, [setNativeRecovery, setWebRecovery]);
  const coordination = useVoiceCallCoordination({
    voiceStatus: voice.voiceStatus, isMuted: voice.isMuted, joinVoice, leaveVoice, refreshSubscriptions, onShowToast: props.onShowToast,
  });
  const value: VoiceContextValue = {
    ...voice, ...coordination, joinVoice, leaveVoice, refreshSubscriptions, setVoiceDiagnosticsEnabled, setRecoveryPolicy,
    toggleDeafen() { nativeVoice.toggleDeafen(); webVoice.toggleDeafen(); },
    setCallVolume(volume) { nativeVoice.setCallVolume(volume); webVoice.setCallVolume(volume); },
  };
  return <VoiceContext.Provider value={value}>{props.children}{hasUsedWebVoice && bridge}</VoiceContext.Provider>;
}

export const VoiceProvider = NATIVE_IOS_VOICE_ENABLED ? IOSVoiceProvider : WebVoiceProvider;

export const useVoice = () => {
  const context = useContext(VoiceContext);
  if (!context) {
    throw new Error('useVoice must be used within a VoiceProvider');
  }
  return context;
};

const styles = StyleSheet.create({
  hiddenBridge: {
    width: 1,
    height: 1,
    position: 'absolute',
    bottom: -100,
    left: -100,
    opacity: 0.01,
    overflow: 'hidden',
  },
  bridgeWebView: {
    width: 1,
    height: 1,
    backgroundColor: '#000000',
  },
});
