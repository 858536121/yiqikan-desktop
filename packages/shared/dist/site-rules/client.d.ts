import { type SiteRulePlatform, type SiteRuleSnapshot } from './schema';
export interface SiteRuleClientOptions {
    enabled: boolean;
    trustedKeys: Readonly<Record<string, string>>;
    platform: SiteRulePlatform;
    clientVersion: string;
    storage: {
        getItem(): Promise<string | null>;
        setItem(value: string): Promise<void>;
    };
    fetchText(): Promise<string | null>;
    now?: () => number;
    onChange?: () => void;
}
export declare class SiteRuleClient {
    private options;
    private current;
    private initialized;
    private checking;
    private nextCheck;
    private now;
    constructor(options: SiteRuleClientOptions);
    private usable;
    initialize(): Promise<void>;
    hasSignedRelease(): boolean;
    snapshot(): SiteRuleSnapshot | null;
    private changed;
    refresh(): Promise<void>;
}
export declare function fetchSiteRuleText(url: string, signal: AbortSignal): Promise<string | null>;
