import { NativeEventEmitter, NativeModules, Platform } from 'react-native';

export interface AudioSessionState {
  reason: string;
  category: string;
  mode: string;
  options: number;
  outputs: string[];
  interrupted: boolean;
  nativeVoice?: boolean;
  nativeAudioRunning?: boolean;
  audioEnabled?: boolean;
  sessionActive?: boolean;
  inputAvailable?: boolean;
  inputChannels?: number;
  sampleRate?: number;
  audioUnitStartError?: { domain: string; code: number };
}

interface AudioSessionModule {
  activate: () => Promise<AudioSessionState>;
  recover: () => Promise<AudioSessionState>;
  retryActivation?: () => Promise<AudioSessionState>;
  getState?: () => Promise<AudioSessionState>;
  restartAudio?: () => Promise<AudioSessionState>;
  deactivate: () => Promise<void>;
  addListener: (eventName: string) => void;
  removeListeners: (count: number) => void;
}

const nativeSession: AudioSessionModule | undefined = Platform.OS === 'ios'
  ? NativeModules.YiQiKanAudioSession
  : undefined;

let cachedState: AudioSessionState | null = null;

function rememberState(state: AudioSessionState | undefined): AudioSessionState | undefined {
  if (state) cachedState = state;
  return state;
}

function compactRouteTag(outputs?: string[]): string {
  const first = outputs?.[0] || '';
  if (first === 'Speaker') return 'spk';
  if (first === 'Receiver') return 'rcv';
  if (first === 'Headphones') return 'hp';
  if (first.includes('BluetoothA2DP')) return 'bt_a2dp';
  if (first.includes('BluetoothHFP')) return 'bt_hfp';
  if (first.includes('Bluetooth')) return 'bt';
  if (first.includes('USB')) return 'usb';
  return first ? first.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toLowerCase() : 'none';
}

function compactModeTag(mode?: string): string {
  if (!mode) return 'unk';
  if (mode.includes('VoiceChat')) return 'vc';
  if (mode.includes('VideoChat')) return 'vid';
  if (mode.includes('MoviePlayback')) return 'mov';
  if (mode.includes('Default')) return 'def';
  return mode.replace(/^AVAudioSessionMode/, '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toLowerCase() || 'unk';
}

export const iosAudioSession = {
  async activate() {
    if (Platform.OS === 'ios' && !nativeSession) {
      console.warn('[VoiceAudio] 当前 iOS 包缺少音频模块，需要重新构建原生 App');
    }
    return rememberState(await nativeSession?.activate());
  },
  recover: (retryInterrupted = false) => {
    const req = retryInterrupted && nativeSession?.retryActivation
      ? nativeSession.retryActivation()
      : nativeSession?.recover();
    return req?.then(rememberState);
  },
  deactivate: () => {
    cachedState = null;
    return nativeSession?.deactivate();
  },
  snapshot: () => nativeSession?.getState?.().then(rememberState),
  restartAudio: () => nativeSession?.restartAudio?.().then(rememberState),
  getCompactDiagnosticTag(): string | null {
    if (Platform.OS !== 'ios' || !cachedState) return null;
    const route = compactRouteTag(cachedState.outputs);
    const mode = compactModeTag(cachedState.mode);
    return `${route}:${mode}`;
  },
  subscribe(listener: (state: AudioSessionState) => void) {
    const subscription = nativeSession
      ? new NativeEventEmitter(nativeSession).addListener('YiQiKanAudioSessionChanged', (state: AudioSessionState) => {
          rememberState(state);
          listener(state);
        })
      : undefined;
    return () => subscription?.remove();
  },
};
