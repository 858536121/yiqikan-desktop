type NetworkHeaders = {
    get(name: string): string | null;
};
export declare function normalizeClientIp(value: string): string | null;
export declare function trustedClientIp(headers: NetworkHeaders, secret?: string | undefined): string | null;
/** Web enrollment and legacy sockets must spend the same source quota.
 * IPv6 privacy addresses within a /64 share a bucket. Unauthenticated forwarded
 * headers never choose a bucket; direct sockets fall back to their actual peer.
 */
export declare function clientNetworkKey(headers: NetworkHeaders, peer?: string, secret?: string | undefined): string;
export {};
