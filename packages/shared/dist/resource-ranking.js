import { parse } from 'tldts';
import { domainMatches, RANKING_PLATFORM_GROUPS } from './resource-discovery';
import { shareableWatchlistUrl } from './watchlist-share';
const PC_ONLY_PLATFORMS = ['pc'];
export const RESOURCE_DISCOVERY_DIRECTORY = [
    { id: 'bilibili', domain: 'bilibili.com', title: '哔哩哔哩', url: 'https://www.bilibili.com/', defaultPlatforms: RANKING_PLATFORM_GROUPS },
    { id: 'tencent-video', domain: 'v.qq.com', title: '腾讯视频', url: 'https://v.qq.com/', defaultPlatforms: PC_ONLY_PLATFORMS },
    { id: 'iqiyi', domain: 'iqiyi.com', title: '爱奇艺', url: 'https://www.iqiyi.com/', defaultPlatforms: PC_ONLY_PLATFORMS },
    { id: 'youku', domain: 'youku.com', title: '优酷', url: 'https://www.youku.com/', defaultPlatforms: PC_ONLY_PLATFORMS },
    { id: 'mgtv', domain: 'mgtv.com', title: '芒果 TV', url: 'https://www.mgtv.com/', defaultPlatforms: PC_ONLY_PLATFORMS },
];
export const MAX_ALIAS_PATTERNS_PER_SITE = 20;
const hostnamePattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const ipv4LikePattern = /^\d+(?:\.\d+)+$/;
const wildcardLabelPattern = /^(?:\*|[a-z0-9*](?:[a-z0-9*-]{0,61}[a-z0-9*])?)$/;
export function coWatchSite(url) {
    const publicUrl = shareableWatchlistUrl(url);
    if (!publicUrl)
        return;
    const hostname = new URL(publicUrl).hostname.toLowerCase().replace(/\.$/, '');
    if (hostname.length > 253 || !hostnamePattern.test(hostname))
        return;
    const known = RESOURCE_DISCOVERY_DIRECTORY.find(site => domainMatches(hostname, site.domain));
    if (known)
        return known;
    const { domain, isIcann, isPrivate } = parse(hostname, { allowPrivateDomains: true, extractHostname: false });
    if (!domain || (!isIcann && !isPrivate))
        return;
    return { id: domain, domain, title: domain, url: `https://${domain}/` };
}
export function resourceRankingSite(siteId) {
    const site = RESOURCE_DISCOVERY_DIRECTORY.find(item => item.id === siteId) ??
        (hostnamePattern.test(siteId) ? coWatchSite(`https://${siteId}/`) : undefined);
    if (site?.id === siteId)
        return site;
}
/**
 * Normalizes a single alias domain or mirror wildcard pattern (e.g. "souju.ai",
 * "kanju*.com", "libvio.*"). Returns null if invalid or overly broad (such as "*.com").
 */
export function normalizeAliasPattern(raw) {
    if (typeof raw !== 'string')
        return null;
    let cleaned = raw.trim().toLowerCase();
    if (!cleaned)
        return null;
    cleaned = cleaned
        .replace(/^https?:\/\//, '')
        .replace(/[/?#].*$/, '')
        .replace(/:\d+$/, '')
        .replace(/^www\./, '')
        .replace(/\.+$/, '');
    if (cleaned.length < 3 || cleaned.length > 120)
        return null;
    if (!/^[a-z0-9.*-]+$/.test(cleaned))
        return null;
    if (cleaned.includes('..') || cleaned.includes('**'))
        return null;
    if (cleaned.startsWith('.') || cleaned.endsWith('.'))
        return null;
    if (ipv4LikePattern.test(cleaned))
        return null;
    const starCount = (cleaned.match(/\*/g) ?? []).length;
    if (starCount === 0) {
        if (!hostnamePattern.test(cleaned))
            return null;
        return cleaned;
    }
    if (starCount > 2)
        return null;
    const labels = cleaned.split('.');
    if (labels.length < 2)
        return null;
    for (const label of labels) {
        if (!label || label.length > 63)
            return null;
        if (label.startsWith('-') || label.endsWith('-'))
            return null;
        if (!wildcardLabelPattern.test(label))
            return null;
    }
    // Require at least one non-TLD label to have >= 2 literal alphanumeric chars
    // so overly broad patterns like "*.com", "*.*", or "a*.com" are rejected.
    const hasStrongAnchor = labels
        .slice(0, -1)
        .some(label => label.replace(/[^a-z0-9]/g, '').length >= 2);
    if (!hasStrongAnchor)
        return null;
    // If the TLD is literal, require a valid alphabetic or punycode TLD.
    const tld = labels[labels.length - 1];
    if (!tld.includes('*') && !/^(?:[a-z]{2,}|xn--[a-z0-9-]{2,})$/.test(tld))
        return null;
    return cleaned;
}
export function isWildcardAliasPattern(pattern) {
    return pattern.includes('*');
}
function labelMatches(patternLabel, valueLabel) {
    if (patternLabel === '*')
        return valueLabel.length > 0;
    const parts = patternLabel.split('*');
    if (parts.length === 1)
        return patternLabel === valueLabel;
    if (!valueLabel.startsWith(parts[0]) || !valueLabel.endsWith(parts[parts.length - 1]))
        return false;
    let cursor = parts[0].length;
    const limit = valueLabel.length - parts[parts.length - 1].length;
    if (cursor > limit)
        return false;
    for (let i = 1; i < parts.length - 1; i++) {
        const idx = valueLabel.indexOf(parts[i], cursor);
        if (idx === -1 || idx + parts[i].length > limit)
            return false;
        cursor = idx + parts[i].length;
    }
    return true;
}
export function aliasPatternMatches(pattern, targetDomainOrSiteId) {
    const normalizedTarget = targetDomainOrSiteId.trim().toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
    if (!pattern || !normalizedTarget)
        return false;
    if (!pattern.includes('*')) {
        return normalizedTarget === pattern || domainMatches(normalizedTarget, pattern);
    }
    const patternLabels = pattern.split('.');
    const targetLabels = normalizedTarget.split('.');
    if (targetLabels.length < patternLabels.length)
        return false;
    const suffixLabels = targetLabels.slice(targetLabels.length - patternLabels.length);
    return patternLabels.every((pLabel, index) => labelMatches(pLabel, suffixLabels[index]));
}
function wildcardLabelsCanOverlap(a, b) {
    if (a === '*' || b === '*')
        return true;
    if (!a.includes('*'))
        return labelMatches(b, a);
    if (!b.includes('*'))
        return labelMatches(a, b);
    const aParts = a.split('*');
    const bParts = b.split('*');
    const aPrefix = aParts[0];
    const bPrefix = bParts[0];
    const aSuffix = aParts[aParts.length - 1];
    const bSuffix = bParts[bParts.length - 1];
    const prefixCompatible = aPrefix.startsWith(bPrefix) || bPrefix.startsWith(aPrefix);
    const suffixCompatible = aSuffix.endsWith(bSuffix) || bSuffix.endsWith(aSuffix);
    return prefixCompatible && suffixCompatible;
}
export function aliasPatternsOverlap(a, b) {
    if (a === b)
        return true;
    if (!a.includes('*') && aliasPatternMatches(b, a))
        return true;
    if (!b.includes('*') && aliasPatternMatches(a, b))
        return true;
    const aLabels = a.split('.');
    const bLabels = b.split('.');
    const len = Math.min(aLabels.length, bLabels.length);
    const aSuffix = aLabels.slice(aLabels.length - len);
    const bSuffix = bLabels.slice(bLabels.length - len);
    return aSuffix.every((label, index) => wildcardLabelsCanOverlap(label, bSuffix[index]));
}
//# sourceMappingURL=resource-ranking.js.map