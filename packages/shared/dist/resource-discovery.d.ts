export declare const CO_WATCH_SAMPLE_EVENT = "room:co_watch_sample";
export declare const CO_WATCH_MIN_SITE_ROOMS = 3;
export declare const RESOURCE_DISCOVERY_WINDOW_DAYS = 7;
export type ResourceKind = 'website' | 'video';
export type ResourceStatus = 'published' | 'rejected' | 'removed';
export declare const RESOURCE_REPORT_REASONS: readonly ["色情低俗", "广告或可疑跳转", "链接失效", "其他问题"];
export type ResourceSubmission = {
    title: string;
    url: string;
    kind: ResourceKind;
    note: string;
};
export type PublicResource = {
    id: string;
    title: string;
    kind: ResourceKind;
    domain: string;
    note: string;
};
export type OwnResource = PublicResource & {
    status: ResourceStatus;
    reviewNote: string | null;
};
export type ResourceRank = {
    id: string;
    title: string;
    url: string;
    position?: number;
    heat: 'popular' | 'active';
};
export type CoWatchSample = {
    instanceId: string;
    mediaKey: string;
};
export declare function resourceDomain(url: URL): string;
export declare function domainMatches(domain: string, parent: string): boolean;
export declare function coWatchMediaContext(url: string | null, mediaId?: string): string;
export declare function readResourceSubmission(input: unknown): (ResourceSubmission & {
    domain: string;
}) | null;
