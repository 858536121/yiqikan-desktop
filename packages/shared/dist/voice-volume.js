export const VOICE_VOLUME_MIN = 0;
export const VOICE_VOLUME_MAX = 200;
export const VOICE_VOLUME_DEFAULT = 100;
export const NATIVE_VOICE_MAX_GAIN = 3.0;
export const WEB_VOICE_MAX_GAIN = 2.5;
export const VOICE_VOLUME_PRESETS = [
    { label: "轻声", value: 50 },
    { label: "标准", value: 100 },
    { label: "放大", value: 160 },
];
export function clampVoiceVolumePercent(percent) {
    if (!Number.isFinite(percent))
        return VOICE_VOLUME_DEFAULT;
    return Math.round(Math.min(VOICE_VOLUME_MAX, Math.max(VOICE_VOLUME_MIN, percent)));
}
/**
 * Perceptual curve for remote voice gain:
 * - 0%        -> 0.0 (silent)
 * - 0..100%   -> quadratic attenuation so 50% drops ~12 dB (clearly audible change)
 * - 100..200% -> linear boost up to maxBoostGain (+8~9.5 dB for quiet speakers)
 */
export function voiceVolumePercentToGain(percent, maxBoostGain = NATIVE_VOICE_MAX_GAIN) {
    const clamped = clampVoiceVolumePercent(percent);
    if (clamped <= 0)
        return 0;
    if (clamped <= 100) {
        const ratio = clamped / 100;
        return Number((ratio * ratio).toFixed(4));
    }
    const boostRatio = (clamped - 100) / 100;
    const ceiling = Math.max(1, maxBoostGain);
    return Number((1 + boostRatio * (ceiling - 1)).toFixed(4));
}
//# sourceMappingURL=voice-volume.js.map