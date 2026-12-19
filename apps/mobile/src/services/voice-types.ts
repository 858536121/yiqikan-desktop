import type { VoiceRoomSnapshot } from '@yiqikan/shared';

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

export interface VoiceStats {
  localVolume: number;
  isLocalSpeaking: boolean;
  maxRemoteVolume: number;
  isRemoteSpeaking: boolean;
  remoteSpeakingByUserId: Record<string, boolean>;
}

export const VOICE_VOLUME_MIN = 0;
export const VOICE_VOLUME_MAX = 200;
export const VOICE_VOLUME_DEFAULT = 100;
export const NATIVE_VOICE_MAX_GAIN = 3.0;
export const WEB_VOICE_MAX_GAIN = 2.5;

export function clampVoiceVolumePercent(percent: number): number {
  if (!Number.isFinite(percent)) return VOICE_VOLUME_DEFAULT;
  return Math.round(Math.min(VOICE_VOLUME_MAX, Math.max(VOICE_VOLUME_MIN, percent)));
}

/**
 * Perceptual curve for remote voice gain:
 * - 0%       -> 0.0 (silent)
 * - 0..100%  -> quadratic attenuation so 50% drops ~12 dB (clearly audible change)
 * - 100..200% -> linear boost up to maxBoostGain (+8~9.5 dB for quiet speakers)
 */
export function voiceVolumePercentToGain(percent: number, maxBoostGain = NATIVE_VOICE_MAX_GAIN): number {
  const clamped = clampVoiceVolumePercent(percent);
  if (clamped <= 0) return 0;
  if (clamped <= 100) {
    const ratio = clamped / 100;
    return Number((ratio * ratio).toFixed(4));
  }
  const boostRatio = (clamped - 100) / 100;
  const ceiling = Math.max(1, maxBoostGain);
  return Number((1 + boostRatio * (ceiling - 1)).toFixed(4));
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

