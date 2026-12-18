type RankingSite = {
    id: string;
    domain: string;
    title: string;
    url: string;
};
export declare const RESOURCE_DISCOVERY_DIRECTORY: readonly RankingSite[];
export declare function coWatchSite(url: string | null): RankingSite | undefined;
export declare function resourceRankingSite(siteId: string): RankingSite | undefined;
export {};
