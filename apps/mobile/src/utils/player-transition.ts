import type { PlaybackMedia } from '@yiqikan/shared';

export type PlayerMode = 'page' | 'floating' | 'fullscreen';
export interface LocalMedia {
  key: string;
  documentId: string;
  pageUrl?: string;
  title?: string;
  contentId?: string;
  episode?: { label: string; url?: string };
  source?: { id?: string; label: string };
  ready: boolean;
  platformAdapter?: boolean;
}
const TRACKING_QUERY_PARAMS = new Set(['spm_id_from', 'spm_id', 'vd_source', 'from', 'utm_source', 'utm_medium', 'utm_campaign']);
const canonicalSpaUrl = (value?: string) => {
  if (!value) return '';
  const noHash = value.split('#')[0];
  const qIndex = noHash.indexOf('?');
  const rawBase = qIndex >= 0 ? noHash.slice(0, qIndex) : noHash;
  const rawQuery = qIndex >= 0 ? noHash.slice(qIndex + 1) : '';
  const base = rawBase.replace(/\/+$/, '');
  if (!rawQuery) return base;
  const kept = rawQuery
    .split('&')
    .filter(Boolean)
    .filter((part) => {
      const eq = part.indexOf('=');
      const key = (eq >= 0 ? part.slice(0, eq) : part).toLowerCase();
      return !TRACKING_QUERY_PARAMS.has(key);
    })
    .sort();
  return kept.length ? `${base}?${kept.join('&')}` : base;
};
const canonicalBilibiliVideoKey = (url?: string, episode?: string): string | null => {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (!/(^|\.)bilibili\.com$/i.test(parsed.hostname)) return null;
    const bgm = parsed.pathname.match(/\/bangumi\/play\/((?:ep|ss)\d+)/i);
    if (bgm) return `bilibili.com|bangumi|${bgm[1].toLowerCase()}`;
    const bv = parsed.pathname.match(/\/video\/(BV[a-zA-Z0-9]+)/);
    if (!bv) return null;
    const epPart = (episode || '').replace(/\s+/g, '').match(/^p(\d+)$/i)?.[1];
    const part = epPart || parsed.searchParams.get('p') || '1';
    return `bilibili.com|${bv[1]}|p${part}`;
  } catch {
    return null;
  }
};
const titleText = (value?: string) => (value || '').replace(/\s+/g, '').toLowerCase();
export const episodeLabel = (value?: string) => {
  const text = titleText(value), match = text.match(/^(?:第)?(\d+)(?:集)?$/) || text.match(/^ep(\d+)$/);
  return match ? match[1].replace(/^0+/, '') || '0' : text;
};

function matchesInitialMedia(media: PlaybackMedia, local: LocalMedia | null): boolean {
  if (!local || (media.episode && episodeLabel(local.episode?.label) !== episodeLabel(media.episode.label))) return false;
  // P1 is also the default for every single-part BV. Collection metadata
  // can identify the same video before the browser updates its URL.
  const target = canonicalBilibiliVideoKey(media.pageUrl, media.episode?.label);
  return !target || target === canonicalBilibiliVideoKey(local.pageUrl, local.episode?.label)
    || Boolean(media.contentId && media.contentId === local.contentId);
}

// Keeps the desired presentation while the old document/media is invalidated.
// No clock command may cross this boundary until media is confirmed or the
// member explicitly confirms that their alternate source matches the host.
export class PlayerTransition {
  host: { room: string; url: string; media?: PlaybackMedia | null } | null = null;
  private beforeNavigation: { room: string; contentId: string } | null = null;
  private following = false;
  private hostReportsMedia = false;
  constructor(private canonicalUrl?: (url?: string) => string | null) {}
  pending: {
    phase: 'loading' | 'choose'; mode: PlayerMode; documentId: string; key: string;
    newDocument: boolean; media?: PlaybackMedia | null; targetUrl?: string; originUrl?: string;
    pageNavigation?: boolean;
    discoveryTimedOut?: boolean;
  } | null = null;

  private sameCanonicalPlaybackPage(a?: string, b?: string): boolean {
    if (!a || !b) return false;
    if (this.canonicalUrl) {
      const ca = this.canonicalUrl(a), cb = this.canonicalUrl(b);
      if (ca && cb && ca === cb) return true;
    }
    const ba = canonicalBilibiliVideoKey(a), bb = canonicalBilibiliVideoKey(b);
    return Boolean(ba && bb && ba === bb);
  }

  observe(room: string, url: string, media: PlaybackMedia | null | undefined,
    following: boolean, mode: PlayerMode, local: LocalMedia | null) {
    const previous = this.host, resumedFollowing = following && !this.following, stoppedFollowing = !following && this.following;
    if (!previous || previous.room !== room) this.hostReportsMedia = Boolean(media);
    else if (previous.media || media) this.hostReportsMedia = true;
    this.following = following;
    if (stoppedFollowing && this.pending) this.pending.phase = 'choose';
    this.host = { room, url, media };
    if (!previous) {
      this.pending = null;
      if (following && media && !matchesInitialMedia(media, local)) {
        this.pending = { phase: 'loading', mode, documentId: local?.documentId || '', key: local?.key || '', newDocument: !local, media, targetUrl: url };
        return true;
      }
      return false;
    }
    if (previous.room !== room && previous.url === url && previous.media?.id === media?.id) {
      this.pending = null;
      return false;
    }
    const newDocument = previous.url !== url;
    if (previous.room !== room) this.beforeNavigation = null;
    if (newDocument && previous.room === room && previous.media?.contentId && !media) {
      this.beforeNavigation = { room, contentId: previous.media.contentId };
    }
    // load_url clears media before discovery. Keep the alternate source paused
    // until the host identifies its new page, then resume only on positive proof
    // that it is the same content. Following-page members still await that page.
    if (media && this.beforeNavigation) {
      const same = this.beforeNavigation.room === room && this.beforeNavigation.contentId === media.contentId;
      this.beforeNavigation = null;
      if (same && !following) { this.pending = null; return false; }
    }
    if (previous.room === room && !newDocument && (previous.media?.id || '') === (media?.id || '')) {
      // Free browsing retained the old source while the room changed episode.
      // Returning to follow must retry that target even without another host event.
      // The original ready checks still require the matching episode/new document.
      if (resumedFollowing && this.pending?.phase === 'choose' && (this.pending.newDocument || media?.episode)) {
        this.pending.phase = 'loading';
        this.pending.discoveryTimedOut = false;
        return true;
      }
      return false;
    }
    // Reloading or changing the line of a known episode is still the same
    // content. Alternate-source members can keep following without a prompt.
    if (previous.room === room && !this.pending && previous.media?.contentId && previous.media.contentId === media?.contentId) return false;
    if (previous.room === room && !newDocument && !this.pending && previous.media?.title && media?.title
      && previous.media.title === media.title && previous.media.pageUrl === media.pageUrl
      && previous.media.episode && media.episode
      && episodeLabel(previous.media.episode.label) === episodeLabel(media.episode.label)) return false;
    if (previous.room === room && !newDocument && !previous.media && !this.pending
      && (!following || !media || matchesInitialMedia(media, local))) return false;
    // Navigation first clears the generation; discovery subsequently supplies
    // one. Keep the same transaction instead of treating discovery as a second switch.
    const prior = this.pending;
    this.pending = {
      phase: following && (newDocument || prior?.newDocument || media?.episode || (!local && media)) ? 'loading' : 'choose',
      mode: prior?.mode || mode, documentId: prior ? prior.documentId : (local?.documentId || ''),
      key: prior ? prior.key : (local?.key || ''), newDocument: newDocument || Boolean(prior?.newDocument), media, targetUrl: url,
    };
    return true;
  }

  loading(mode: PlayerMode, local: LocalMedia | null, targetUrl?: string) {
    if (this.pending) { this.pending.pageNavigation = true; return; }
    this.pending = { phase: 'loading', mode, documentId: local?.documentId || '', key: local?.key || '', newDocument: true,
      pageNavigation: true,
      originUrl: local?.pageUrl, targetUrl: targetUrl || (this.following ? this.host?.url : undefined),
      media: this.following ? this.host?.media : undefined };
  }

  replacement(mode: PlayerMode, local: LocalMedia | null) {
    if (this.pending) { this.pending.pageNavigation = false; return; }
    this.pending = { phase: 'loading', mode, documentId: local?.documentId || '', key: local?.key || '', newDocument: false,
      targetUrl: this.following ? this.host?.url : undefined, media: this.following ? this.host?.media : undefined };
  }

  ready(local: LocalMedia, isHost = false): PlayerMode | null {
    const p = this.pending;
    if (!p || !local.ready || (!isHost && p.phase !== 'loading' && !this.following)) return null;
    // A media-aware host clears its target while browsing. A search preview or
    // an early local video cannot select the room's next film on its behalf.
    // Peers that have never reported media retain their legacy URL-based path.
    // API-only website players cannot publish DOM media identities either;
    // preserve their existing fallback only in a new document at the exact
    // requested page. Ordinary search previews still require a host target.
    const adapterTarget = local.platformAdapter && !p.media && p.newDocument && local.documentId !== p.documentId
      && p.targetUrl && local.pageUrl && local.pageUrl.split('#')[0] === p.targetUrl.split('#')[0];
    if (!isHost && this.following && this.hostReportsMedia && !this.host?.media && !adapterTarget) return null;
    const identified = Boolean(p.media?.contentId && local.contentId);
    const biliHostKey = canonicalBilibiliVideoKey(p.media?.pageUrl || p.targetUrl, p.media?.episode?.label);
    const biliLocalKey = canonicalBilibiliVideoKey(local.pageUrl, local.episode?.label);
    const sameCanonicalBili = Boolean(biliHostKey && biliLocalKey && biliHostKey === biliLocalKey);
    const sameIdentity = identified && (p.media?.contentId === local.contentId || sameCanonicalBili);
    if (!isHost && biliHostKey && biliLocalKey && !sameCanonicalBili && !sameIdentity) return null;
    const sameCanonicalPage = this.sameCanonicalPlaybackPage(p.media?.pageUrl || p.targetUrl, local.pageUrl);
    // Multi-domain mirrors (e.g. kanju.ai vs kanju36.com) on unpatched peers
    // hashed the mirror origin into contentId. Allow matching the same canonical
    // playback page ID only when title and episode also positively agree.
    const legacyOriginMismatch = Boolean(
      !isHost && identified && !sameIdentity && sameCanonicalPage
      && p.media?.title && local.title && titleText(local.title) === titleText(p.media.title)
      && (!p.media?.episode || (local.episode && episodeLabel(local.episode.label) === episodeLabel(p.media.episode.label)))
    );
    // Display headings can hydrate after the host discovers the new source.
    // Prefer the observer's stable identity; equal text cannot override an
    // explicit identity conflict. Source/document and episode gates still apply.
    if (!isHost && identified && !sameIdentity && !legacyOriginMismatch) return null;
    const sameContent = Boolean((sameIdentity || legacyOriginMismatch || (p.media?.title && local.title
      && titleText(local.title) === titleText(p.media.title))) && p.media?.episode && local.episode
      && episodeLabel(local.episode.label) === episodeLabel(p.media.episode.label));
    // A timeout describes how long discovery took, not a permanent rejection.
    // Late recovery needs positive content proof; merely finding any video on
    // the target page must not release the host clock after a timeout.
    if (!isHost && p.phase === 'choose' && !sameIdentity && !legacyOriginMismatch && !sameContent) return null;
    if (p.newDocument && local.documentId === p.documentId) {
      // Android reports load-start for SPA history too. The same document can
      // recover only after it positively reports readiness at the new target
      // URL. Old-page reports and same-URL reloads still require a new document.
      if (!isHost) {
        // Android also emits load-start for a member's SPA episode selection.
        // A fresh source plus the requested named film/part can prove that
        // transaction without accepting a late old-document readiness report.
        const samePage = Boolean(p.targetUrl && local.pageUrl
          && (p.targetUrl.split(/[?#]/)[0] === local.pageUrl.split(/[?#]/)[0]
            || this.sameCanonicalPlaybackPage(p.targetUrl, local.pageUrl)));
        if (!samePage || !sameContent || !p.key || p.key === local.key
          || (p.media?.contentId && !sameIdentity && !legacyOriginMismatch)) return null;
      } else {
        // Bilibili rewrites share links and adds tracking parameters in place.
        // The BV + part (or bangumi episode) must change and match the target.
        const origin = canonicalBilibiliVideoKey(p.originUrl) || canonicalSpaUrl(p.originUrl);
        const target = canonicalBilibiliVideoKey(p.targetUrl) || canonicalSpaUrl(p.targetUrl);
        const current = canonicalBilibiliVideoKey(local.pageUrl) || canonicalSpaUrl(local.pageUrl);
        if (!origin || !target || origin === target || current !== target) return null;
      }
    }
    // The host chooses the room's content. A current-document ready report
    // also recovers a brief buffer gap without requiring a new source/key.
    if (isHost) { this.pending = null; return p.mode; }
    if (!sameIdentity && !legacyOriginMismatch && p.media?.title && titleText(local.title) !== titleText(p.media.title)) return null;

    // Per-visitor redirects may change page parameters. A named matching film
    // and episode is stronger evidence than copying another visitor's URL.
    if (p.targetUrl && local.pageUrl && local.pageUrl.split('#')[0] !== p.targetUrl.split('#')[0]
      && !sameContent && !sameCanonicalPage) return null;
    if (!p.newDocument && local.key === p.key) return null;
    if (p.media?.episode && episodeLabel(local.episode?.label) !== episodeLabel(p.media.episode.label)) return null;
    this.pending = null;
    return p.mode;
  }

  canConfirmHostSelection(documentId?: string | null, actualUrl?: string): boolean {
    const p = this.pending;
    if (!p) return false;
    if (!p.newDocument) return true;
    if (Boolean(documentId) && documentId !== p.documentId) return true;
    // Bilibili SPA redirects (e.g. bangumi ss -> ep) can keep the same document
    // after onLoadStart; once the active URL is a different Bilibili video, an
    // explicit host tap may confirm the newly selected player.
    const originKey = canonicalBilibiliVideoKey(p.originUrl);
    const actualKey = canonicalBilibiliVideoKey(actualUrl);
    return Boolean(originKey && actualKey && originKey !== actualKey);
  }

  confirm(): PlayerMode {
    const mode = this.pending?.mode || 'page';
    this.pending = null;
    return mode;
  }

  noticePhase(isHost = false): 'loading' | 'choose' | null {
    if (!this.pending || (isHost && this.pending.pageNavigation)) return null;
    // Page following still invalidates the old clock, but it is not a video
    // switch until the host supplies a target. No spinner or video timeout on
    // home/search pages, including sites without a playback-page rule.
    if (!isHost && this.host && !this.host.media) return null;
    return this.pending.phase;
  }

  fail(discoveryTimedOut = false) {
    if (this.pending) {
      this.pending.phase = 'choose';
      this.pending.discoveryTimedOut = discoveryTimedOut;
      if (!this.following) this.pending.mode = 'page';
    }
  }

  retry(): boolean {
    if (!this.following || !this.pending || this.pending.phase !== 'choose') return false;
    this.pending.phase = 'loading';
    this.pending.discoveryTimedOut = false;
    return true;
  }
}
