export declare const MAX_VIDEO_VOLUME = 1000;
export type VideoVolumeResult = {
    status: "normal" | "waiting" | "unavailable";
} | {
    status: "boosting";
    gain: number;
};
type CaptureElement = HTMLMediaElement & {
    captureStream?: () => MediaStream;
};
export declare function createVideoVolume(report: (result: VideoVolumeResult) => void): {
    set(media: CaptureElement | null, volume: number): void;
    retry(): void;
    clear(): void;
    dispose(): void;
};
export {};
