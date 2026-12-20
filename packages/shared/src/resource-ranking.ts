import { parse } from 'tldts';
import { domainMatches, RANKING_PLATFORM_GROUPS, type RankingPlatformGroup } from './resource-discovery';
import { BUNDLED_SITE_RULES } from './site-rules/bundled-rules';
import { siteRuleHostMatches } from './site-rules/schema';
import { shareableWatchlistUrl } from './watchlist-share';

type RankingSite = {
  id: string;
  domain: string;
  title: string;
  url: string;
  defaultPlatforms?: readonly RankingPlatformGroup[];
};

const PC_ONLY_PLATFORMS: readonly RankingPlatformGroup[] = ['pc'];

export const RESOURCE_DISCOVERY_DIRECTORY: readonly RankingSite[] = [
  { id: 'bilibili', domain: 'bilibili.com', title: '哔哩哔哩', url: 'https://www.bilibili.com/', defaultPlatforms: RANKING_PLATFORM_GROUPS },
  { id: 'tencent-video', domain: 'v.qq.com', title: '腾讯视频', url: 'https://v.qq.com/', defaultPlatforms: PC_ONLY_PLATFORMS },
  { id: 'iqiyi', domain: 'iqiyi.com', title: '爱奇艺', url: 'https://www.iqiyi.com/', defaultPlatforms: PC_ONLY_PLATFORMS },
  { id: 'youku', domain: 'youku.com', title: '优酷', url: 'https://www.youku.com/', defaultPlatforms: PC_ONLY_PLATFORMS },
  { id: 'mgtv', domain: 'mgtv.com', title: '芒果 TV', url: 'https://www.mgtv.com/', defaultPlatforms: PC_ONLY_PLATFORMS },
];

const kanju: RankingSite = { id: 'kanju.ai', domain: 'kanju.ai', title: '看剧 AI', url: 'https://kanju.ai/' };
const souju: RankingSite = { id: 'souju.ai', domain: 'souju.ai', title: '搜剧 AI', url: 'https://souju.ai/' };
const kanjuRule = BUNDLED_SITE_RULES.find(rule => rule.id === 'kanju-search-playback');
const soujuRule = BUNDLED_SITE_RULES.find(rule => rule.id === 'souju-search-playback');
const knownSites = [...RESOURCE_DISCOVERY_DIRECTORY, kanju, souju];
const hostnamePattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function coWatchSite(url: string | null): RankingSite | undefined {
  const publicUrl = shareableWatchlistUrl(url);
  if (!publicUrl) return;
  const hostname = new URL(publicUrl).hostname.toLowerCase().replace(/\.$/, '');
  if (hostname.length > 253 || !hostnamePattern.test(hostname)) return;
  const known = knownSites.find(site => domainMatches(hostname, site.domain));
  if (known) return known;

  const { domain, isIcann, isPrivate } = parse(hostname, { allowPrivateDomains: true, extractHostname: false });
  if (!domain || (!isIcann && !isPrivate)) return;
  if (kanjuRule && siteRuleHostMatches(kanjuRule.match, domain)) return kanju;
  if (soujuRule && siteRuleHostMatches(soujuRule.match, domain)) return souju;
  return { id: domain, domain, title: domain, url: `https://${domain}/` };
}

export function resourceRankingSite(siteId: string): RankingSite | undefined {
  const site = knownSites.find(site => site.id === siteId) ??
    (hostnamePattern.test(siteId) ? coWatchSite(`https://${siteId}/`) : undefined);
  if (site?.id === siteId) return site;
}
