export declare const VOICE_OPUS_MAX_BITRATE = 24000;
export declare const VOICE_OPUS_PTIME_MS = 40;
/**
 * Tunes Opus fmtp & ptime attributes on a *remote* SDP (SFU Answer or Offer)
 * right before `pc.setRemoteDescription`. Because only the local copy of the
 * remote SDP is adjusted, nothing non-standard is ever sent to third-party or
 * self-hosted SFUs, while the local Opus encoder enables DTX (silence
 * suppression), mono 24 kbps cap, in-band FEC, and 40ms packetization.
 */
export declare function tuneRemoteOpusSdp(sdp: string): string;
