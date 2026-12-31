import { isSiteRuleVersion, validateSiteRuleRelease } from './schema';
import { SITE_RULE_PAGE_SCRIPT } from './generated/page-script';
export { SITE_RULE_PAGE_SCRIPT };
export function createSiteRulePageScript(snapshot) {
    if (snapshot && (!['ios', 'android', 'extension'].includes(snapshot.platform) || !isSiteRuleVersion(snapshot.clientVersion)
        || !validateSiteRuleRelease(snapshot.release)))
        snapshot = null;
    // JSON is data inside pre-bundled source. Release Hermes does not retain
    // function source, so never stringify a function to make an injected script.
    const json = JSON.stringify(snapshot).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    return SITE_RULE_PAGE_SCRIPT.replace('__SITE_RULE_SNAPSHOT_JSON__', () => json);
}
//# sourceMappingURL=page-script.js.map