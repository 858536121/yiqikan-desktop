import type { RecommendedSite } from './index';
export type SiteSearchSourceKind = 'template' | 'autofill' | 'engine';
export interface SiteSearchNumericHost {
    prefix: string;
    suffix: string;
    minDigits: number;
    maxDigits: number;
}
export interface SiteSearchAutofill {
    /** Ordered CSS selectors for the visible search input/textarea. */
    inputSelectors: string[];
    /** Optional CSS selector for the submit button. */
    submitSelector?: string;
    /** Optional CSS selectors for blocking modal/reminder close buttons. */
    dismissSelectors?: string[];
    /** Optional exact button innerText strings to click to dismiss blocking modals. */
    dismissTexts?: string[];
    /** Optional extra hostnames allowed when the entry domain redirects. */
    allowedHosts?: string[];
    /** Optional bounded numeric mirror host patterns (e.g. prefix + 1..6 digits + suffix). */
    allowedNumericHosts?: SiteSearchNumericHost[];
}
export declare const AI_MOVIE_SEARCH_AUTOFILL_PRESET: SiteSearchAutofill;
export interface SiteSearchSource {
    id: string;
    name: string;
    color: string;
    kind: SiteSearchSourceKind;
    /** Template URL containing %s (for template and engine modes). */
    templateUrl?: string;
    /** Entry page URL (for autofill mode such as kanju.ai / souju.ai / custom SPA). */
    entryUrl?: string;
    /** Declarative autofill selectors when explicitly configured in admin. */
    autofill?: SiteSearchAutofill;
    /** Original recommended site URL when derived from recommendSites. */
    siteUrl?: string;
    isDefaultEngine?: boolean;
}
export type SiteSearchTarget = {
    mode: 'url';
    url: string;
} | {
    mode: 'autofill';
    entryUrl: string;
    siteUrl: string;
    query: string;
    autofill?: SiteSearchAutofill;
};
export declare const MAX_SITE_SEARCH_URL_LENGTH = 512;
export declare function matchesSiteSearchNumericHost(rawHost: string, pattern: SiteSearchNumericHost): boolean;
export declare function isValidSiteSearchAutofill(value: unknown): value is SiteSearchAutofill;
export declare function normalizeSiteSearchAutofill(value: unknown): SiteSearchAutofill | undefined;
export declare function isValidSiteSearchUrl(value: unknown): value is string;
export declare function isKanjuSearchUrl(urlStr: string): boolean;
export declare function isSoujuSearchUrl(urlStr: string): boolean;
export declare function matchesSiteSearchAutofillHost(siteUrl: string, currentUrl: string, autofill?: SiteSearchAutofill): boolean;
/**
 * Infers a built-in search capability for well-known sites when admin leaves searchUrl & searchAutofill blank.
 * Admin-provided `site.searchUrl` and `site.searchAutofill` always take precedence.
 */
export declare function inferBuiltInSiteSearch(urlStr: string): {
    kind: 'template';
    templateUrl: string;
} | {
    kind: 'autofill';
    entryUrl: string;
} | null;
export declare function shortenEngineLabel(name: string | undefined, templateUrl: string): string;
export declare const DEFAULT_ENGINE_SOURCE_ID = "engine:default";
/**
 * Builds the ordered list of search sources from the active recommendSites
 * plus the fallback search engine (always appended last).
 */
export declare function buildSiteSearchSources(recommendSites: ReadonlyArray<Pick<RecommendedSite, 'name' | 'url' | 'color' | 'tag' | 'searchUrl' | 'searchAutofill'>>, defaultEngine: {
    name?: string;
    templateUrl: string;
}): SiteSearchSource[];
/**
 * Resolves the active search source: remembers user preference if still available,
 * otherwise defaults to the first site source (falling back to the default engine).
 */
export declare function resolveActiveSearchSource(sources: ReadonlyArray<SiteSearchSource>, preferredSourceId?: string | null): SiteSearchSource;
export declare function buildSiteSearchTarget(source: SiteSearchSource, rawQuery: string): SiteSearchTarget;
