export declare const VOICE_VOLUME_MIN = 0;
export declare const VOICE_VOLUME_MAX = 200;
export declare const VOICE_VOLUME_DEFAULT = 100;
export declare const NATIVE_VOICE_MAX_GAIN = 3;
export declare const WEB_VOICE_MAX_GAIN = 2.5;
export declare const VOICE_VOLUME_PRESETS: readonly [{
    readonly label: "轻声";
    readonly value: 50;
}, {
    readonly label: "标准";
    readonly value: 100;
}, {
    readonly label: "放大";
    readonly value: 160;
}];
export declare function clampVoiceVolumePercent(percent: number): number;
/**
 * Perceptual curve for remote voice gain:
 * - 0%        -> 0.0 (silent)
 * - 0..100%   -> quadratic attenuation so 50% drops ~12 dB (clearly audible change)
 * - 100..200% -> linear boost up to maxBoostGain (+8~9.5 dB for quiet speakers)
 */
export declare function voiceVolumePercentToGain(percent: number, maxBoostGain?: number): number;
