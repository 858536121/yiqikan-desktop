import type { VoiceRoomSnapshot } from '@yiqikan/shared';
export {
  VOICE_VOLUME_MIN,
  VOICE_VOLUME_MAX,
  VOICE_VOLUME_DEFAULT,
  NATIVE_VOICE_MAX_GAIN,
  WEB_VOICE_MAX_GAIN,
  VOICE_VOLUME_PRESETS,
  clampVoiceVolumePercent,
  voiceVolumePercentToGain,
} from '@yiqikan/shared';

export type VoiceRecoveryPolicy = 'current' | 'abnormal-only';

export interface VoiceDiagnostics {
  engine?: 'native-webrtc';
  nativeAudioRunning?: boolean;
  inboundSamples?: number;
  microphoneEnabled?: boolean;
  audioUnitStartError?: { domain: string; code: number };
  connectionEpoch: number;
  statsSupported: boolean;
  inboundBytes: number | null;
  outboundBytes: number | null;
  inboundPackets: number | null;
  inboundAudioEnergy: number | null;
  audioState: string;
  audioCurrentTime: number | null;
  systemInterrupted: boolean;
  remoteStreams: number;
  maxRemoteVolume: number;
}

export type VoiceStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export type VoiceReconnectSource = 'native_webrtc' | 'webview_webrtc';
export type VoiceReconnectReason =
  | 'ice_disconnected'
  | 'ice_failed'
  | 'signaling_rebind'
  | 'signaling_expired'
  | 'timeout'
  | 'network_change'
  | 'rpc_error';
export type VoiceReconnectOutcome = 'request' | 'success' | 'failure' | 'cancelled' | 'recovered';

export interface VoiceReconnectEvent {
  source: VoiceReconnectSource;
  outcome: VoiceReconnectOutcome;
  reason: VoiceReconnectReason;
  elapsedMs?: number;
  attempt?: number;
}

export function normalizeVoiceReconnectReason(reason?: string): VoiceReconnectReason {
  if (reason === 'ice-disconnected' || reason === 'ice_disconnected') return 'ice_disconnected';
  if (reason === 'ice-failed' || reason === 'ice_failed') return 'ice_failed';
  if (reason === 'signaling-rebind' || reason === 'signaling_rebind') return 'signaling_rebind';
  if (reason === 'signaling-expired' || reason === 'signaling_expired') return 'signaling_expired';
  if (reason === 'timeout') return 'timeout';
  if (reason === 'network-switch' || reason === 'network-online' || reason === 'foreground' || reason === 'network_change') {
    return 'network_change';
  }
  return 'rpc_error';
}

export interface VoiceStats {
  localVolume: number;
  isLocalSpeaking: boolean;
  maxRemoteVolume: number;
  isRemoteSpeaking: boolean;
  remoteSpeakingByUserId: Record<string, boolean>;
}

export const emptyVoiceStats = (): VoiceStats => ({
  localVolume: 0,
  isLocalSpeaking: false,
  maxRemoteVolume: 0,
  isRemoteSpeaking: false,
  remoteSpeakingByUserId: {},
});

export interface VoiceContextValue {
  engine: 'webview-webrtc' | 'native-webrtc';
  voiceStatus: VoiceStatus;
  voiceRoomState: VoiceRoomSnapshot | null;
  errorMessage: string | null;
  isMuted: boolean;
  isDeafened: boolean;
  callVolume: number;
  stats: VoiceStats;
  remoteAudioPeerIds: string[];
  joinVoice: (roomId: string, userId: string, userName: string, options?: { initialMuted?: boolean }) => void;
  leaveVoice: () => void;
  refreshSubscriptions: () => void;
  requestVoice: (muted?: boolean) => Promise<void>;
  acceptVoice: (muted?: boolean) => Promise<void>;
  declineVoice: () => Promise<void>;
  cancelVoice: () => Promise<void>;
  hangupVoice: () => Promise<void>;
  toggleMute: () => void;
  toggleDeafen: () => void;
  setCallVolume: (vol: number) => void;
  notifyVideoPlayback: (paused: boolean) => void;
  voiceDiagnostics: VoiceDiagnostics | null;
  setVoiceDiagnosticsEnabled: (enabled: boolean) => void;
  setRecoveryPolicy: (policy: VoiceRecoveryPolicy) => void;
  getVoiceDiagnosticLog: () => Array<{ at: number; type: string; payload: unknown }>;
}

export type VoiceTransport = Omit<VoiceContextValue,
  'voiceRoomState' | 'requestVoice' | 'acceptVoice' | 'declineVoice' | 'cancelVoice' | 'hangupVoice'>;

