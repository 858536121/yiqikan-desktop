export const VOICE_OPUS_MAX_BITRATE = 32_000;
export const VOICE_OPUS_PTIME_MS = 20;
const OPUS_FMTP_OVERRIDES = [
    ["usedtx", "0"],
    ["maxaveragebitrate", String(VOICE_OPUS_MAX_BITRATE)],
    ["stereo", "0"],
    ["sprop-stereo", "0"],
    ["useinbandfec", "1"],
];
/**
 * Tunes Opus fmtp & ptime attributes on a *remote* SDP (SFU Answer or Offer)
 * right before `pc.setRemoteDescription`. Because only the local copy of the
 * remote SDP is adjusted, nothing non-standard is ever sent to third-party or
 * self-hosted SFUs, while the local Opus encoder uses continuous 20ms mono
 * 32 kbps frames with in-band FEC (DTX disabled to avoid metallic packet-loss
 * artifacts and NAT idle timeouts).
 */
export function tuneRemoteOpusSdp(sdp) {
    if (!sdp || typeof sdp !== "string")
        return sdp;
    const eol = sdp.includes("\r\n") ? "\r\n" : "\n";
    const trailingEol = sdp.endsWith(eol);
    const lines = sdp.split(/\r?\n/);
    if (trailingEol && lines[lines.length - 1] === "")
        lines.pop();
    const sections = [];
    let current = [];
    for (const line of lines) {
        if (line.startsWith("m=")) {
            sections.push(current);
            current = [line];
        }
        else {
            current.push(line);
        }
    }
    sections.push(current);
    const out = [];
    for (const section of sections) {
        if (!section.length || !section[0].startsWith("m=audio ")) {
            out.push(...section);
            continue;
        }
        const opusPts = new Set();
        let maxPtime = null;
        for (const line of section) {
            const rtpmap = /^a=rtpmap:(\d+)\s+opus\/48000(?:\/\d+)?/i.exec(line);
            if (rtpmap)
                opusPts.add(rtpmap[1]);
            const mp = /^a=maxptime:(\d+)/i.exec(line);
            if (mp)
                maxPtime = Number(mp[1]);
        }
        if (!opusPts.size) {
            out.push(...section);
            continue;
        }
        const handledFmtp = new Set();
        let hasPtime = false;
        const tuned = [];
        for (const line of section) {
            if (/^a=ptime:\d+/i.test(line)) {
                hasPtime = true;
                tuned.push(maxPtime !== null && maxPtime < VOICE_OPUS_PTIME_MS ? line : `a=ptime:${VOICE_OPUS_PTIME_MS}`);
                continue;
            }
            const fmtp = /^a=fmtp:(\d+)\s*(.*)$/i.exec(line);
            if (fmtp && opusPts.has(fmtp[1])) {
                const pt = fmtp[1];
                handledFmtp.add(pt);
                const kv = new Map();
                for (const part of fmtp[2].split(";")) {
                    const trimmed = part.trim();
                    if (!trimmed)
                        continue;
                    const eq = trimmed.indexOf("=");
                    if (eq === -1)
                        kv.set(trimmed, "");
                    else
                        kv.set(trimmed.slice(0, eq).trim().toLowerCase(), trimmed.slice(eq + 1).trim());
                }
                for (const [k, v] of OPUS_FMTP_OVERRIDES) {
                    kv.set(k, v);
                }
                const serialized = Array.from(kv.entries())
                    .map(([k, v]) => (v === "" ? k : `${k}=${v}`))
                    .join(";");
                tuned.push(`a=fmtp:${pt} ${serialized}`);
                continue;
            }
            tuned.push(line);
        }
        const withMissingFmtp = [];
        const defaultParams = OPUS_FMTP_OVERRIDES.map(([k, v]) => `${k}=${v}`).join(";");
        for (const line of tuned) {
            withMissingFmtp.push(line);
            const rtpmap = /^a=rtpmap:(\d+)\s+opus\/48000(?:\/\d+)?/i.exec(line);
            if (rtpmap && opusPts.has(rtpmap[1]) && !handledFmtp.has(rtpmap[1])) {
                handledFmtp.add(rtpmap[1]);
                withMissingFmtp.push(`a=fmtp:${rtpmap[1]} ${defaultParams}`);
            }
        }
        if (!hasPtime && (maxPtime === null || maxPtime >= VOICE_OPUS_PTIME_MS)) {
            withMissingFmtp.push(`a=ptime:${VOICE_OPUS_PTIME_MS}`);
        }
        out.push(...withMissingFmtp);
    }
    return out.join(eol) + (trailingEol ? eol : "");
}
//# sourceMappingURL=voice-opus.js.map