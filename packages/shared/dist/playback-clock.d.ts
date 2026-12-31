import type { PlaybackClockReply } from './index';
export interface PlaybackClockReading {
    wallMs: number;
    monotonicMs: number;
}
export declare function readPlaybackClock(): PlaybackClockReading | undefined;
export declare function playbackClockReply(id: unknown, received: PlaybackClockReading | undefined, sent?: PlaybackClockReading | undefined): PlaybackClockReply | undefined;
