import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform, Vibration } from 'react-native';
import type { ActivityHapticStyle, RoomReactionKind } from '@yiqikan/shared';

type ExpoHapticsModule = typeof import('expo-haptics');
export type HapticImpactStyle = 'light' | 'medium' | 'heavy' | 'soft' | 'rigid';
export type HapticNotificationType = 'success' | 'warning' | 'error';

const HAPTICS_STORAGE_KEY = '@yiqikan_haptics_enabled';
const ACTIVITY_HAPTIC_MIN_INTERVAL_MS = 25;

let cachedModule: ExpoHapticsModule | null | undefined;
let hapticsEnabled = true;
let loadedPreference = false;
let lastActivityHapticAt = 0;
const listeners = new Set<(enabled: boolean) => void>();

function getExpoHaptics(): ExpoHapticsModule | null {
  if (cachedModule !== undefined) return cachedModule;
  try {
    // Lazy require keeps OTA bundles safe if ever loaded on an older native binary.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-haptics') as ExpoHapticsModule;
    cachedModule = mod && typeof mod.impactAsync === 'function' ? mod : null;
  } catch {
    cachedModule = null;
  }
  return cachedModule;
}

function vibrateAndroidDirect(pattern: number | number[]) {
  if (!hapticsEnabled || Platform.OS !== 'android') return;
  try {
    Vibration.vibrate(pattern);
  } catch {
    // Ignore devices without vibrator or permission.
  }
}

function tryAndroidSystemHaptic(
  mod: ExpoHapticsModule,
  type: ExpoHapticsModule['AndroidHaptics'][keyof ExpoHapticsModule['AndroidHaptics']] | undefined,
  fallback: () => void,
): boolean {
  if (Platform.OS !== 'android' || !type || typeof mod.performAndroidHapticsAsync !== 'function') {
    return false;
  }
  void mod.performAndroidHapticsAsync(type).catch(fallback);
  return true;
}

function triggerSelection() {
  if (!hapticsEnabled) return;
  const mod = getExpoHaptics();
  if (!mod) return;
  const fallback = () => {
    void mod.selectionAsync().catch(() => {});
  };
  if (tryAndroidSystemHaptic(mod, mod.AndroidHaptics?.Clock_Tick, fallback)) return;
  fallback();
}

function triggerImpact(style: HapticImpactStyle = 'light', androidFallbackMs?: number) {
  if (!hapticsEnabled) return;
  const mod = getExpoHaptics();
  if (!mod) {
    if (androidFallbackMs) vibrateAndroidDirect(androidFallbackMs);
    return;
  }
  const styleMap: Record<HapticImpactStyle, ExpoHapticsModule['ImpactFeedbackStyle'][keyof ExpoHapticsModule['ImpactFeedbackStyle']]> = {
    light: mod.ImpactFeedbackStyle.Light,
    medium: mod.ImpactFeedbackStyle.Medium,
    heavy: mod.ImpactFeedbackStyle.Heavy,
    soft: mod.ImpactFeedbackStyle.Soft,
    rigid: mod.ImpactFeedbackStyle.Rigid,
  };
  const fallback = () => {
    void mod.impactAsync(styleMap[style]).catch(() => {
      if (androidFallbackMs) vibrateAndroidDirect(androidFallbackMs);
    });
  };
  if (Platform.OS === 'android' && mod.AndroidHaptics) {
    const androidMap: Record<HapticImpactStyle, ExpoHapticsModule['AndroidHaptics'][keyof ExpoHapticsModule['AndroidHaptics']]> = {
      soft: mod.AndroidHaptics.Keyboard_Tap,
      light: mod.AndroidHaptics.Context_Click,
      rigid: mod.AndroidHaptics.Context_Click,
      medium: mod.AndroidHaptics.Virtual_Key,
      heavy: mod.AndroidHaptics.Long_Press,
    };
    if (tryAndroidSystemHaptic(mod, androidMap[style], fallback)) return;
  }
  fallback();
}

function triggerNotification(type: HapticNotificationType) {
  if (!hapticsEnabled) return;
  const mod = getExpoHaptics();
  if (!mod) return;
  const typeMap: Record<HapticNotificationType, ExpoHapticsModule['NotificationFeedbackType'][keyof ExpoHapticsModule['NotificationFeedbackType']]> = {
    success: mod.NotificationFeedbackType.Success,
    warning: mod.NotificationFeedbackType.Warning,
    error: mod.NotificationFeedbackType.Error,
  };
  const fallback = () => {
    void mod.notificationAsync(typeMap[type]).catch(() => {});
  };
  if (Platform.OS === 'android' && mod.AndroidHaptics) {
    const androidType = type === 'success' ? mod.AndroidHaptics.Confirm : mod.AndroidHaptics.Reject;
    if (tryAndroidSystemHaptic(mod, androidType, fallback)) return;
  }
  fallback();
}

function triggerPulseSequence(steps: Array<{ delayMs: number; style: HapticImpactStyle }>, androidFallback: number[]) {
  if (!hapticsEnabled) return;
  const mod = getExpoHaptics();
  if (!mod) {
    vibrateAndroidDirect(androidFallback);
    return;
  }
  for (const step of steps) {
    if (step.delayMs <= 0) {
      triggerImpact(step.style);
    } else {
      setTimeout(() => {
        triggerImpact(step.style);
      }, step.delayMs);
    }
  }
}

export const haptics = {
  /** Load persisted haptics preference on startup (default enabled). */
  async init(): Promise<boolean> {
    if (loadedPreference) return hapticsEnabled;
    loadedPreference = true;
    try {
      const stored = await AsyncStorage.getItem(HAPTICS_STORAGE_KEY);
      if (stored === '0' || stored === 'false') {
        hapticsEnabled = false;
      } else if (stored === '1' || stored === 'true') {
        hapticsEnabled = true;
      }
      listeners.forEach(fn => fn(hapticsEnabled));
    } catch {
      // Keep default enabled on storage failure.
    }
    return hapticsEnabled;
  },

  isEnabled(): boolean {
    return hapticsEnabled;
  },

  subscribe(listener: (enabled: boolean) => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  async setEnabled(next: boolean): Promise<void> {
    hapticsEnabled = next;
    loadedPreference = true;
    listeners.forEach(fn => fn(next));
    if (next) triggerSelection();
    try {
      await AsyncStorage.setItem(HAPTICS_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // Preference still applies for the current session.
    }
  },

  /** Crisp light tap for bottom navigation tab & segmented tab switches (synced with switch). */
  tabSwitch() {
    triggerImpact('light', 12);
  },

  /** Generic selection tick for toggles, pickers, and discrete steps. */
  selection() {
    triggerSelection();
  },

  /** Generic impact tap. */
  impact(style: HapticImpactStyle = 'light') {
    triggerImpact(style);
  },

  /** System notification feedback (success / warning / error). */
  notify(type: HapticNotificationType) {
    triggerNotification(type);
  },

  /** Rate-limited haptic bridge for embedded H5 / Arcade mini-games. */
  activity(style: ActivityHapticStyle = 'light') {
    if (!hapticsEnabled) return;
    const now = Date.now();
    if (now - lastActivityHapticAt < ACTIVITY_HAPTIC_MIN_INTERVAL_MS) return;
    lastActivityHapticAt = now;
    if (style === 'selection') {
      triggerSelection();
      return;
    }
    if (style === 'success' || style === 'warning' || style === 'error') {
      const mod = getExpoHaptics();
      if (!mod) {
        const patterns: Record<HapticNotificationType, number[]> = {
          success: [0, 14, 45, 22],
          warning: [0, 20, 50, 20],
          error: [0, 30, 40, 30],
        };
        vibrateAndroidDirect(patterns[style]);
        return;
      }
      triggerNotification(style);
      return;
    }
    const fallbackMs: Record<HapticImpactStyle, number> = {
      light: 12,
      soft: 12,
      rigid: 14,
      medium: 20,
      heavy: 34,
    };
    triggerImpact(style, fallbackMs[style]);
  },

  /**
   * Gentle two-beat pulse when receiving an incoming voice invite.
   * Uses direct vibrator on Android so incoming call alerts still register even if
   * keyboard touch-feedback is disabled in system settings.
   */
  voiceIncoming() {
    if (!hapticsEnabled) return;
    if (Platform.OS === 'android') {
      vibrateAndroidDirect([0, 26, 170, 20]);
      return;
    }
    triggerPulseSequence(
      [
        { delayMs: 0, style: 'medium' },
        { delayMs: 220, style: 'light' },
      ],
      [0, 26, 170, 20],
    );
  },

  /** Immediate tactile confirmation when sending an ambient reaction in fullscreen. */
  ambientSend(kind: RoomReactionKind) {
    if (kind === 'hug') {
      triggerPulseSequence(
        [
          { delayMs: 0, style: 'soft' },
          { delayMs: 110, style: 'light' },
        ],
        [0, 12, 80, 18],
      );
      return;
    }
    if (kind === 'poke') {
      triggerImpact('light', 12);
      return;
    }
    triggerImpact('soft');
  },

  /**
   * Tactile feedback when receiving a peer's ambient reaction (iOS Taptic Engine + Android).
   * Uses crisp direct pulses on Android so peer pokes & hugs stay distinct and reliable.
   */
  ambientReceive(kind: RoomReactionKind) {
    if (!hapticsEnabled) return;
    if (kind === 'poke') {
      if (Platform.OS === 'android') {
        vibrateAndroidDirect(18);
        return;
      }
      triggerImpact('medium', 18);
      return;
    }
    if (kind === 'hug') {
      if (Platform.OS === 'android') {
        vibrateAndroidDirect([0, 20, 95, 34]);
        return;
      }
      // Warm double-beat pulse for "抱一抱 / 贴贴".
      triggerPulseSequence(
        [
          { delayMs: 0, style: 'soft' },
          { delayMs: 130, style: 'medium' },
        ],
        [0, 20, 95, 34],
      );
    }
  },

  /** Celebratory double-beat feedback when both members trigger resonance ("心有灵犀"). */
  ambientResonance() {
    if (!hapticsEnabled) return;
    const mod = getExpoHaptics();
    if (!mod) {
      vibrateAndroidDirect([0, 18, 80, 28]);
      return;
    }
    triggerNotification('success');
    setTimeout(() => {
      triggerImpact('light');
    }, 140);
  },
};
