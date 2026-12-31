import type {
  SiteRule,
  SiteRuleEpisodeDirectory,
  SiteRuleNavigatorPlatform,
  SiteRuleSnapshot,
} from './schema';

declare const __SITE_RULE_SNAPSHOT_JSON__: SiteRuleSnapshot | null;

type RuleStatus = 'applied' | 'abstain' | 'unsupported' | 'error';

interface RuleEvent {
  capability: string;
  status: RuleStatus;
  reason: string;
  count: number;
}

interface RuleResult<T = unknown> {
  status: RuleStatus;
  reason?: string;
  value?: T;
}

interface PlaybackSessionState {
  id: string;
  title?: string;
  episode: number | null;
}

interface PlaybackSourceRuntimeState {
  id: string;
}

interface SiteRulesApi {
  playbackPage(): RuleResult<{
    privatePage: boolean;
    shareUrl?: string;
    identityUrl?: string;
    title?: string;
    episode?: { label: string };
    episodeMetadata?: { positionKey?: string; selectionKey?: string };
  }>;
  episodeDirectory(): SiteRuleEpisodeDirectory | null;
  title(): RuleResult<string>;
  mediaCandidates(): RuleResult<HTMLVideoElement>;
  adState(video?: HTMLVideoElement | null): RuleResult<{ active: boolean }>;
  episodeList(): RuleResult<{
    items: Element[];
    activeSelectors: string[];
    labelMode: 'raw' | 'number-prefix';
    labelSelector?: string;
    titleAttribute?: string;
    maxChars: number;
  }>;
  playerContainer(video?: Element | null): RuleResult<Element>;
  urlIdentity(): RuleResult<{ stripQueryParams: string[]; canonicalHost?: string }>;
  viewport(): RuleResult<{ minWidth: number; allowZoom: boolean; preferLandscapeBrowse: boolean }>;
  playbackSource(): RuleResult<{
    current?: { id?: string; label: string };
    controls: {
      badgeSelector: string;
      badgeRequireSelector?: string;
      badgeLabelSelector?: string;
      openSelector: string;
      openLabel?: string;
      dialogSelector: string;
      optionSelector: string;
      optionLabelSelector?: string;
      activeSelector: string;
      closeSelector: string;
      maxChars: number;
    };
  }>;
  pageCleanup(): RuleResult<{ hideSelectors: string[]; unlockScroll: boolean; dismissSelectors: string[] }>;
  desktopEnvironment(): RuleResult<{ navigatorPlatform: SiteRuleNavigatorPlatform }>;
  videoFilter(video?: HTMLVideoElement | null): RuleResult<{ excluded: boolean; protected: boolean; disablePlayback: boolean }>;
  diagnostics(): {
    sequence: number | null;
    ruleId: string | null;
    ruleVersion: number | null;
    mode: SiteRule['mode'] | null;
    disabled: boolean;
    events: RuleEvent[];
  };
}

declare global {
  interface Window {
    __yiqikanSiteRules?: SiteRulesApi;
  }
}

(function (snapshot: SiteRuleSnapshot | null) {
  if (window.__yiqikanSiteRules) return;
  var profile: SiteRule | null = null;
  var events: RuleEvent[] = [];
  var disabled = false;

  function record(capability: string, status: RuleStatus, reason: string) {
    var last = events[events.length - 1];
    if (last && last.capability === capability && last.status === status && last.reason === reason) {
      last.count = Math.min(last.count + 1, 1000000);
      return;
    }
    events.push({ capability: capability, status: status, reason: reason, count: 1 });
    if (events.length > 32) events.shift();
  }

  function version(v: string): number[] {
    return v.split('.').map(Number);
  }

  function compare(a: string, b: string): number {
    var av = version(a);
    var bv = version(b);
    for (var i = 0; i < 3; i++) {
      if (av[i] !== bv[i]) return av[i] > bv[i] ? 1 : -1;
    }
    return 0;
  }

  function matches(rule: SiteRule): boolean {
    try {
      var u = new URL(location.href);
      var matchedHost = rule.match.hosts.indexOf(u.hostname) >= 0 || (rule.match.numericHosts || []).some(function (p) {
        var suffix = '.' + p.suffix;
        if (u.hostname.indexOf(p.prefix) !== 0 || u.hostname.slice(-suffix.length) !== suffix) return false;
        var digits = u.hostname.slice(p.prefix.length, -suffix.length);
        return digits.length >= p.minDigits && digits.length <= p.maxDigits && /^[0-9]+$/.test(digits);
      });
      return /^https?:$/.test(u.protocol) && matchedHost && rule.match.pathPrefixes.some(function (p) {
        return u.pathname.indexOf(p) === 0;
      });
    } catch (_) {
      return false;
    }
  }

  if (snapshot && snapshot.release.enabled && snapshot.release.expiresAt > Date.now()) {
    var rules = snapshot.release.rules.filter(function (r) {
      return r.platforms.indexOf(snapshot.platform) >= 0
        && compare(snapshot.clientVersion, r.clientVersions.min) >= 0
        && compare(snapshot.clientVersion, r.clientVersions.max) <= 0
        && matches(r);
    }).sort(function (a, b) {
      return b.priority - a.priority;
    });
    if (rules.length && (rules.length === 1 || rules[0].priority !== rules[1].priority)) profile = rules[0];
    else if (rules.length) record('profile', 'abstain', 'ambiguous-profile');
  }

  function result<T = never>(capability: string, status: RuleStatus, reason: string, value?: T): RuleResult<T> {
    record(capability, status, reason);
    return { status: status, reason: reason, value: value };
  }

  function canRead<K extends keyof SiteRule['capabilities']>(capability: K): boolean {
    if (disabled || !profile || !matches(profile) || !snapshot || snapshot.release.expiresAt <= Date.now()) return false;
    return Boolean(profile.capabilities[capability]);
  }

  function resolved<T>(capability: string, value: T): RuleResult<T> {
    return profile && profile.mode === 'active'
      ? result(capability, 'applied', 'matched', value)
      : result<T>(capability, 'abstain', 'observe');
  }

  var playback: PlaybackSessionState | null = null;
  var playbackSourceState: PlaybackSourceRuntimeState | null = null;

  function own(value: unknown, key: string): unknown {
    var d = value && typeof value === 'object' ? Object.getOwnPropertyDescriptor(value, key) : undefined;
    return d && Object.prototype.hasOwnProperty.call(d, 'value') ? d.value : undefined;
  }

  function playbackId(value: unknown, c: NonNullable<SiteRule['capabilities']['playbackPage']>): value is string {
    return typeof value === 'string'
      && value.indexOf(c.idPrefix) === 0
      && /^[A-Za-z0-9_-]{8,240}$/.test(value.slice(c.idPrefix.length));
  }

  if (profile && profile.capabilities.playbackPage) {
    window.addEventListener(profile.capabilities.playbackPage.event, function (event: Event) {
      if (!canRead('playbackPage') || !profile || !profile.capabilities.playbackPage) return;
      var c = profile.capabilities.playbackPage;
      var f = c.fields;
      var value = (event as CustomEvent).detail;
      if (own(value, f.active) !== true) {
        playback = null;
        return;
      }
      var id = own(value, f.id);
      if (!playbackId(id, c)) {
        playback = null;
        return;
      }
      var name = own(value, f.title);
      var episode = Number(own(value, f.episode));
      playback = {
        id: id,
        title: typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, 300) : undefined,
        episode: Number.isInteger(episode) && episode > 0 && episode < 1000000 ? episode : null,
      };
    });
  }

  if (profile && profile.capabilities.playbackSource && profile.capabilities.playbackSource.event) {
    window.addEventListener(profile.capabilities.playbackSource.event, function (event: Event) {
      if (!canRead('playbackSource') || !profile || !profile.capabilities.playbackSource) return;
      var c = profile.capabilities.playbackSource;
      var value = (event as CustomEvent).detail;
      if (c.activeField && own(value, c.activeField) === false) {
        playbackSourceState = null;
        return;
      }
      var rawId = c.idField ? own(value, c.idField) : undefined;
      if (typeof rawId === 'string') {
        var cleanId = rawId.replace(/\s+/g, ' ').trim().slice(0, 120);
        if (cleanId) playbackSourceState = { id: cleanId };
      }
    });
  }

  function playbackPage() {
    if (!canRead('playbackPage') || !profile || !profile.capabilities.playbackPage) return { status: 'unsupported' as const };
    try {
      var c = profile.capabilities.playbackPage;
      var u = new URL(location.href);
      if (u.protocol !== 'https:' || u.username || u.password) return result('playbackPage', 'abstain', 'unsafe-page');
      var privatePage = c.privatePathPrefixes.some(function (p) { return u.pathname.indexOf(p) === 0; });
      var id: string | null = privatePage
        ? (playback && playback.id)
        : (u.pathname.indexOf(c.playerPathPrefix) === 0 ? u.pathname.slice(c.playerPathPrefix.length) : null);
      if (!playbackId(id, c)) return resolved('playbackPage', { privatePage: privatePage });
      var state = playback && playback.id === id ? playback : null;
      var episode: number | null = (state && state.episode) || Number(u.searchParams.get(c.episodeQuery));
      if (!Number.isInteger(episode) || episode <= 0 || episode >= 1000000) episode = null;
      var route = new URL(c.playerPathPrefix + id, u.origin);
      var nav = profile.capabilities.roomNavigation;
      var canonicalHost = (nav && nav.entryHosts && nav.entryHosts[0]) || (profile.match.hosts && profile.match.hosts[0]) || u.hostname;
      var identityUrl = new URL(c.playerPathPrefix + id, 'https://' + canonicalHost).href;
      if (episode) route.searchParams.set(c.episodeQuery, String(episode));
      var selectedLabel: string | undefined;
      var episodeMetadata: { positionKey?: string; selectionKey?: string } | undefined;
      // Only an opted-in site profile may replace its numeric fallback label
      // with selected DOM metadata. Ambiguous/oversized queries give no proof.
      if (c.selectedEpisode) {
        var labels: string[] = [];
        var scanned = 0;
        var valid = true;
        for (var i = 0; i < c.selectedEpisode.selectors.length; i++) {
          var nodes = document.querySelectorAll(c.selectedEpisode.selectors[i]);
          scanned += nodes.length;
          if (scanned > 32) { valid = false; break; }
          for (var j = 0; j < nodes.length; j++) {
            var label = String(nodes[j].textContent || '').slice(0, 2000).replace(/\s+/g, ' ').trim();
            if (label.length > c.selectedEpisode.maxChars) { valid = false; break; }
            if (label && labels.indexOf(label) < 0) labels.push(label);
          }
          if (!valid) break;
        }
        if (valid && labels.length <= 1) {
          selectedLabel = labels[0];
          episodeMetadata = {
            positionKey: episode ? identityUrl + '|' + episode : undefined,
            selectionKey: selectedLabel ? identityUrl + '|' + selectedLabel : undefined,
          };
        }
      }
      return resolved('playbackPage', {
        privatePage: privatePage,
        shareUrl: privatePage ? route.href : undefined,
        identityUrl: identityUrl,
        title: (state && state.title) || undefined,
        episode: selectedLabel ? { label: selectedLabel } : episode ? { label: c.episodeLabel.prefix + episode + c.episodeLabel.suffix } : undefined,
        episodeMetadata: episodeMetadata,
      });
    } catch (_) {
      return result('playbackPage', 'abstain', 'invalid-metadata');
    }
  }

  function episodeDirectory(): SiteRuleEpisodeDirectory | null {
    if (!canRead('playbackPage') || !profile || profile.mode !== 'active' || !profile.capabilities.playbackPage) return null;
    var c = profile.capabilities.playbackPage;
    if (!c.episodeDirectory) return null;
    var u = new URL(location.href);
    if (u.protocol !== 'https:' || u.username || u.password
      || c.privatePathPrefixes.some(function (p) { return u.pathname.indexOf(p) === 0; })
      || u.pathname.indexOf(c.playerPathPrefix) !== 0
      || !playbackId(u.pathname.slice(c.playerPathPrefix.length), c)) return null;
    return Object.assign({}, c.episodeDirectory);
  }

  function applyTitleSuffixes(textValue: string, suffixes?: string[]): string {
    var out = textValue;
    if (Array.isArray(suffixes)) {
      for (var i = 0; i < suffixes.length; i++) {
        var s = suffixes[i];
        if (!s) continue;
        var idx = out.toLowerCase().indexOf(s.toLowerCase());
        if (idx > 0) out = out.slice(0, idx).trim();
      }
    }
    return out;
  }

  function title() {
    if (!canRead('title') || !profile || !profile.capabilities.title) return { status: 'unsupported' as const };
    try {
      var c = profile.capabilities.title;
      if (c.selectors.length === 0) {
        var docRaw = String(document.title || '').slice(0, 2000).replace(/\s+/g, ' ').trim();
        var docClean = applyTitleSuffixes(docRaw, c.stripSuffixes).slice(0, c.maxChars);
        if (docClean) return resolved('title', docClean);
        return result<string>('title', 'abstain', 'no-match');
      }
      for (var i = 0; i < c.selectors.length; i++) {
        var n = document.querySelector(c.selectors[i]);
        var raw = n && ((c.attribute && n.getAttribute(c.attribute)) || n.textContent || '');
        var normalized = raw && String(raw).slice(0, 2000).replace(/\s+/g, ' ').trim();
        var value = normalized ? applyTitleSuffixes(normalized, c.stripSuffixes).slice(0, c.maxChars) : '';
        if (value) return resolved('title', value);
      }
      return result<string>('title', 'abstain', 'no-match');
    } catch (_) {
      disabled = true;
      return result<string>('title', 'error', 'query-failed');
    }
  }

  function mediaCandidates() {
    if (!canRead('mediaCandidates') || !profile || !profile.capabilities.mediaCandidates) return { status: 'unsupported' as const };
    try {
      var c = profile.capabilities.mediaCandidates;
      var nodes: HTMLVideoElement[] = [];
      var scanned = 0;
      for (var i = 0; i < c.selectors.length; i++) {
        var found = document.querySelectorAll(c.selectors[i]);
        if (scanned + found.length > 100) return result<HTMLVideoElement>('mediaCandidates', 'abstain', 'candidate-limit');
        scanned += found.length;
        for (var j = 0; j < found.length; j++) {
          var n = found[j] as HTMLVideoElement;
          if (!/^(VIDEO|BWP-VIDEO)$/.test(n.tagName) || nodes.indexOf(n) >= 0 || !n.isConnected
            || c.excludeWithin.some(function (s) { return Boolean(n.closest(s)); })) continue;
          var r = n.getBoundingClientRect();
          var style = getComputedStyle(n);
          if (r.width >= 100 && r.height >= 60 && style.visibility !== 'hidden' && style.display !== 'none'
            && typeof n.play === 'function' && typeof n.pause === 'function') nodes.push(n);
        }
      }
      if (nodes.length !== 1) return result<HTMLVideoElement>('mediaCandidates', 'abstain', nodes.length ? 'ambiguous-candidate' : 'no-match');
      return resolved('mediaCandidates', nodes[0]);
    } catch (_) {
      disabled = true;
      return result<HTMLVideoElement>('mediaCandidates', 'error', 'query-failed');
    }
  }

  function isVisible(n: Element | null, minW: number, minH: number): boolean {
    if (!n || !n.isConnected) return false;
    var r = n.getBoundingClientRect();
    var style = getComputedStyle(n);
    return r.width >= minW && r.height >= minH && style.visibility !== 'hidden' && style.display !== 'none';
  }

  function adState(video?: HTMLVideoElement | null) {
    if (!canRead('adState') || !profile || !profile.capabilities.adState) return { status: 'unsupported' as const };
    try {
      var c = profile.capabilities.adState;
      var inactive = c.inactiveSelectors || [];
      var scanned = 0;
      var active = false;
      for (var i = 0; i < c.visibleSelectors.length && !active; i++) {
        var found = document.querySelectorAll(c.visibleSelectors[i]);
        if (scanned + found.length > 64) return result<{ active: boolean }>('adState', 'abstain', 'candidate-limit');
        scanned += found.length;
        for (var j = 0; j < found.length; j++) {
          var n = found[j];
          if (!isVisible(n, 1, 1)) continue;
          if (inactive.some(function (s) { return n.matches(s) || Boolean(n.closest(s)); })) continue;
          active = true;
          break;
        }
      }
      if (active && typeof c.maxDurationSec === 'number' && video && isFinite(video.duration) && video.duration > c.maxDurationSec) {
        active = false;
      }
      return resolved('adState', { active: active });
    } catch (_) {
      disabled = true;
      return result<{ active: boolean }>('adState', 'error', 'query-failed');
    }
  }

  function episodeList() {
    if (!canRead('episodeList') || !profile || !profile.capabilities.episodeList) return { status: 'unsupported' as const };
    try {
      var c = profile.capabilities.episodeList;
      var containers: Element[] = [];
      var scannedContainers = 0;
      for (var i = 0; i < c.containerSelectors.length; i++) {
        var found = document.querySelectorAll(c.containerSelectors[i]);
        if (scannedContainers + found.length > 32) return result('episodeList', 'abstain', 'candidate-limit');
        scannedContainers += found.length;
        for (var j = 0; j < found.length; j++) {
          var box = found[j];
          if (containers.indexOf(box) < 0 && isVisible(box, 1, 1)) containers.push(box);
        }
      }
      if (!containers.length) return result('episodeList', 'abstain', 'no-match');
      var items: Element[] = [];
      var scannedItems = 0;
      for (var k = 0; k < containers.length; k++) {
        for (var m = 0; m < c.itemSelectors.length; m++) {
          var foundItems = containers[k].querySelectorAll(c.itemSelectors[m]);
          if (scannedItems + foundItems.length > 400) return result('episodeList', 'abstain', 'candidate-limit');
          scannedItems += foundItems.length;
          for (var p = 0; p < foundItems.length; p++) {
            if (items.indexOf(foundItems[p]) < 0) items.push(foundItems[p]);
          }
        }
      }
      if (!items.length) return result('episodeList', 'abstain', 'no-match');
      return resolved('episodeList', {
        items: items,
        activeSelectors: c.activeSelectors.slice(),
        labelMode: c.labelMode,
        labelSelector: c.labelSelector,
        titleAttribute: c.titleAttribute,
        maxChars: c.maxChars,
      });
    } catch (_) {
      disabled = true;
      return result('episodeList', 'error', 'query-failed');
    }
  }

  function playerContainer(video?: Element | null) {
    if (!canRead('playerContainer') || !profile || !profile.capabilities.playerContainer) return { status: 'unsupported' as const };
    try {
      var c = profile.capabilities.playerContainer;
      for (var i = 0; i < c.selectors.length; i++) {
        var s = c.selectors[i];
        var hit = (video && video.closest ? video.closest(s) : null) || document.querySelector(s);
        if (hit && isVisible(hit, 100, 60)) return resolved('playerContainer', hit);
      }
      return result<Element>('playerContainer', 'abstain', 'no-match');
    } catch (_) {
      disabled = true;
      return result<Element>('playerContainer', 'error', 'query-failed');
    }
  }

  function urlIdentity() {
    if (!canRead('urlIdentity') || !profile || !profile.capabilities.urlIdentity) return { status: 'unsupported' as const };
    try {
      var c = profile.capabilities.urlIdentity;
      return resolved('urlIdentity', {
        stripQueryParams: c.stripQueryParams.slice(),
        canonicalHost: c.canonicalHost,
      });
    } catch (_) {
      disabled = true;
      return result<{ stripQueryParams: string[]; canonicalHost?: string }>('urlIdentity', 'error', 'query-failed');
    }
  }

  function viewport() {
    if (!canRead('viewport') || !profile || !profile.capabilities.viewport) return { status: 'unsupported' as const };
    try {
      var c = profile.capabilities.viewport;
      return resolved('viewport', {
        minWidth: c.minWidth,
        allowZoom: c.allowZoom,
        preferLandscapeBrowse: Boolean(c.preferLandscapeBrowse),
      });
    } catch (_) {
      disabled = true;
      return result<{ minWidth: number; allowZoom: boolean; preferLandscapeBrowse: boolean }>('viewport', 'error', 'query-failed');
    }
  }

  function pageCleanup() {
    if (!canRead('pageCleanup') || !profile || !profile.capabilities.pageCleanup) return { status: 'unsupported' as const };
    try {
      var c = profile.capabilities.pageCleanup;
      return resolved('pageCleanup', {
        hideSelectors: c.hideSelectors.slice(),
        unlockScroll: Boolean(c.unlockScroll),
        dismissSelectors: Array.isArray(c.dismissSelectors) ? c.dismissSelectors.slice() : [],
      });
    } catch (_) {
      disabled = true;
      return result<{ hideSelectors: string[]; unlockScroll: boolean; dismissSelectors: string[] }>('pageCleanup', 'error', 'query-failed');
    }
  }

  function desktopEnvironment() {
    if (!canRead('desktopEnvironment') || !profile || !profile.capabilities.desktopEnvironment) return { status: 'unsupported' as const };
    try {
      var c = profile.capabilities.desktopEnvironment;
      return resolved('desktopEnvironment', { navigatorPlatform: c.navigatorPlatform });
    } catch (_) {
      disabled = true;
      return result<{ navigatorPlatform: SiteRuleNavigatorPlatform }>('desktopEnvironment', 'error', 'query-failed');
    }
  }

  function videoFilter(video?: HTMLVideoElement | null) {
    if (!canRead('videoFilter') || !profile || !profile.capabilities.videoFilter) return { status: 'unsupported' as const };
    try {
      var c = profile.capabilities.videoFilter;
      if (c.disablePlayback === true) {
        return resolved('videoFilter', { excluded: true, protected: false, disablePlayback: true });
      }
      var isProtected = Boolean(
        video && video.closest && Array.isArray(c.protectWithin) && c.protectWithin.some(function (s) {
          return Boolean(video.closest(s));
        }),
      );
      var isExcluded = !isProtected && Boolean(
        video && video.closest && Array.isArray(c.excludeWithin) && c.excludeWithin.some(function (s) {
          return Boolean(video.closest(s));
        }),
      );
      return resolved('videoFilter', { excluded: isExcluded, protected: isProtected, disablePlayback: false });
    } catch (_) {
      disabled = true;
      return result<{ excluded: boolean; protected: boolean; disablePlayback: boolean }>('videoFilter', 'error', 'query-failed');
    }
  }

  function cleanSourceText(node: Element | null, maxChars: number): string {
    if (!node) return '';
    return String(node.textContent || '').slice(0, 2000).replace(/\s+/g, ' ').trim().slice(0, maxChars);
  }

  function playbackSource() {
    if (!canRead('playbackSource') || !profile || !profile.capabilities.playbackSource) return { status: 'unsupported' as const };
    try {
      var c = profile.capabilities.playbackSource;
      var label = '';
      var dialogs = document.querySelectorAll(c.dialogSelector);
      if (dialogs.length <= 16) {
        var activeLabels: string[] = [];
        for (var d = 0; d < dialogs.length; d++) {
          if (!isVisible(dialogs[d], 1, 1)) continue;
          var opts = dialogs[d].querySelectorAll(c.optionSelector);
          if (opts.length > 64) continue;
          for (var o = 0; o < opts.length; o++) {
            if (!opts[o].matches(c.activeSelector) && !opts[o].querySelector(c.activeSelector)) continue;
            var optLabel = cleanSourceText(c.optionLabelSelector ? opts[o].querySelector(c.optionLabelSelector) : opts[o], c.maxChars);
            if (optLabel && activeLabels.indexOf(optLabel) < 0) activeLabels.push(optLabel);
          }
        }
        if (activeLabels.length === 1) label = activeLabels[0];
      }
      if (!label) {
        var badges = document.querySelectorAll(c.badgeSelector);
        if (badges.length <= 32) {
          var badgeLabels: string[] = [];
          for (var b = 0; b < badges.length; b++) {
            if (!badges[b].isConnected) continue;
            if (c.badgeRequireSelector && !badges[b].querySelector(c.badgeRequireSelector)) continue;
            var bLabel = cleanSourceText(c.badgeLabelSelector ? badges[b].querySelector(c.badgeLabelSelector) : badges[b], c.maxChars);
            if (bLabel && badgeLabels.indexOf(bLabel) < 0) badgeLabels.push(bLabel);
          }
          if (badgeLabels.length === 1) label = badgeLabels[0];
        }
      }
      var current = label ? { id: (playbackSourceState && playbackSourceState.id) || undefined, label: label } : undefined;
      var controls = {
        badgeSelector: c.badgeSelector,
        badgeRequireSelector: c.badgeRequireSelector,
        badgeLabelSelector: c.badgeLabelSelector,
        openSelector: c.openSelector,
        openLabel: c.openLabel,
        dialogSelector: c.dialogSelector,
        optionSelector: c.optionSelector,
        optionLabelSelector: c.optionLabelSelector,
        activeSelector: c.activeSelector,
        closeSelector: c.closeSelector,
        maxChars: c.maxChars,
      };
      return resolved('playbackSource', { current: current, controls: controls });
    } catch (_) {
      disabled = true;
      return result('playbackSource', 'error', 'query-failed');
    }
  }

  // No setter or remote message listener: this snapshot is pinned to the page.
  window.__yiqikanSiteRules = {
    playbackPage: playbackPage,
    episodeDirectory: episodeDirectory,
    title: title,
    mediaCandidates: mediaCandidates,
    adState: adState,
    episodeList: episodeList,
    playerContainer: playerContainer,
    urlIdentity: urlIdentity,
    viewport: viewport,
    playbackSource: playbackSource,
    pageCleanup: pageCleanup,
    desktopEnvironment: desktopEnvironment,
    videoFilter: videoFilter,
    diagnostics: function () {
      return {
        sequence: snapshot ? snapshot.release.sequence : null,
        ruleId: profile ? profile.id : null,
        ruleVersion: profile ? profile.version : null,
        mode: profile ? profile.mode : null,
        disabled: disabled,
        events: events.map(function (e) { return Object.assign({}, e); }),
      };
    },
  };
})(__SITE_RULE_SNAPSHOT_JSON__);
