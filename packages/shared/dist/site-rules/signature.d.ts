import { type SignedSiteRuleRelease, type SiteRuleRelease } from './schema';
export declare const SITE_RULE_SIGNATURE_DOMAIN = "yiqikan/site-rules/v1\n";
export declare function siteRuleUtf8(value: string): Uint8Array;
export interface VerifiedSiteRuleRelease {
    envelope: SignedSiteRuleRelease;
    release: SiteRuleRelease;
}
export declare function verifySiteRuleRelease(raw: string, trustedKeys: Readonly<Record<string, string>>): VerifiedSiteRuleRelease | null;
