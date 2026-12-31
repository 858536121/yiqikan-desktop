import { SITE_RULE_MAX_AGE_MS, SITE_RULE_MAX_BYTES } from './schema';
import { verifySiteRuleRelease } from './signature';
const CHECK_INTERVAL = 6 * 60 * 60 * 1000;
const RETRY_INTERVAL = 60 * 1000;
export class SiteRuleClient {
    options;
    current = null;
    initialized = null;
    checking = null;
    nextCheck = 0;
    now;
    constructor(options) {
        this.options = options;
        this.now = options.now ?? Date.now;
    }
    usable(value) {
        const { issuedAt, expiresAt } = value.release, now = this.now();
        return issuedAt <= now + 5 * 60 * 1000 && expiresAt > now && expiresAt - issuedAt <= SITE_RULE_MAX_AGE_MS;
    }
    initialize() {
        if (!this.options.enabled)
            return Promise.resolve();
        if (!this.initialized)
            this.initialized = (async () => {
                try {
                    const raw = await this.options.storage.getItem();
                    const value = raw ? verifySiteRuleRelease(raw, this.options.trustedKeys) : null;
                    // Retain expired, authentic sequence as a replay floor, never execute it.
                    if (value) {
                        this.current = value;
                        this.changed();
                    }
                }
                catch { /* Storage failure must not block the player. */ }
            })();
        return this.initialized;
    }
    hasSignedRelease() {
        return Boolean(this.options.enabled && this.current && this.usable(this.current));
    }
    snapshot() {
        if (!this.options.enabled || !this.current || !this.usable(this.current) || !this.current.release.enabled)
            return null;
        // No caller may mutate the verifier's cached state or monotonic sequence.
        return { platform: this.options.platform, clientVersion: this.options.clientVersion, release: JSON.parse(JSON.stringify(this.current.release)) };
    }
    changed() { try {
        this.options.onChange?.();
    }
    catch { /* Observer isolation. */ } }
    refresh() {
        if (!this.options.enabled)
            return Promise.resolve();
        if (this.checking)
            return this.checking;
        this.checking = (async () => {
            await this.initialize();
            if (this.now() < this.nextCheck)
                return;
            this.nextCheck = this.now() + RETRY_INTERVAL;
            try {
                const raw = await this.options.fetchText();
                if (!raw)
                    return;
                const value = verifySiteRuleRelease(raw, this.options.trustedKeys);
                if (!value || !this.usable(value))
                    return;
                if (this.current && (value.release.sequence < this.current.release.sequence
                    || (value.release.sequence === this.current.release.sequence && value.envelope.payload !== this.current.envelope.payload)))
                    return;
                if (value.envelope.payload === this.current?.envelope.payload) {
                    this.nextCheck = this.now() + CHECK_INTERVAL;
                    return;
                }
                // Atomic persistence before activation. Failure retains the previous snapshot.
                await this.options.storage.setItem(raw);
                this.current = value;
                this.nextCheck = this.now() + CHECK_INTERVAL;
                this.changed();
            }
            catch { /* Network, validation and persistence failures retain the old snapshot. */ }
        })().finally(() => { this.checking = null; });
        return this.checking;
    }
}
// One bounded request to a configured official endpoint. No page URL or user
// browsing data is sent. Disallow redirects, including a trusted URL redirecting
// to a private host. Adapters must supply their own timeout/abort signal.
export async function fetchSiteRuleText(url, signal) {
    const response = await fetch(url, {
        signal,
        redirect: 'error',
        credentials: 'omit',
        cache: 'no-store',
        headers: { 'Accept-Encoding': 'identity' },
    });
    if (!response.ok)
        return null;
    const rawLength = response.headers.get('content-length');
    const length = rawLength !== null ? Number(rawLength) : NaN;
    if (Number.isFinite(length) && length > SITE_RULE_MAX_BYTES)
        return null;
    if (!response.body?.getReader) {
        // RN fetch cannot bound a streaming response, and reverse proxies (e.g.
        // nginx gzip) often omit Content-Length with chunked transfer encoding.
        // Reject invalid/oversize Content-Length when present, and always enforce
        // the size cap on the decoded body.
        if (rawLength !== null && (!Number.isSafeInteger(length) || length < 1))
            return null;
        const text = await response.text();
        return text.length > 0 && text.length <= SITE_RULE_MAX_BYTES ? text : null;
    }
    const reader = response.body.getReader(), chunks = [];
    let size = 0;
    try {
        for (;;) {
            const { done, value } = await reader.read();
            if (done)
                break;
            size += value.byteLength;
            if (size > SITE_RULE_MAX_BYTES) {
                await reader.cancel();
                return null;
            }
            chunks.push(value);
        }
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) {
            bytes.set(chunk, offset);
            offset += chunk.length;
        }
        // Only browser/Node streaming fetch reaches this path. RN uses text().
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    }
    finally {
        reader.releaseLock();
    }
}
//# sourceMappingURL=client.js.map