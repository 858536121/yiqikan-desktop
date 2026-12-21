export declare const VOICE_OPUS_MAX_BITRATE = 32000;
export declare const VOICE_OPUS_PTIME_MS = 20;
/**
 * Tunes Opus fmtp & ptime attributes on a *remote* SDP (SFU Answer or Offer)
 * right before `pc.setRemoteDescription`. Because only the local copy of the
 * remote SDP is adjusted, nothing non-standard is ever sent to third-party or
 * self-hosted SFUs, while the local Opus encoder uses continuous 20ms mono
 * 32 kbps frames with in-band FEC (DTX disabled to avoid metallic packet-loss
 * artifacts and NAT idle timeouts).
 */
export declare function tuneRemoteOpusSdp(sdp: string): string;
