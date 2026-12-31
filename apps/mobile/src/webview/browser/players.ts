import type { Player } from './types';

export function getCleanVideoTitle() {
  try {
    var title = document.title || "";
    try {
      var playbackPage = window.__yiqikanSiteRules && window.__yiqikanSiteRules.playbackPage();
      var ruledTitle = window.__yiqikanSiteRules && window.__yiqikanSiteRules.title();
      if (playbackPage && playbackPage.status === 'applied' && playbackPage.value && typeof playbackPage.value.title === 'string' && playbackPage.value.title.trim()) {
        title = playbackPage.value.title;
      } else if (ruledTitle && ruledTitle.status === 'applied' && typeof ruledTitle.value === 'string' && ruledTitle.value.trim()) {
        title = ruledTitle.value;
      }
    } catch (_) {}
    title = title
      .replace(/_哔哩哔哩_bilibili.*$/i, "")
      .replace(/[_-]\s*腾讯视频.*$/i, "")
      .replace(/[_-]\s*优酷.*$/i, "")
      .replace(/[_-]\s*爱奇艺.*$/i, "")
      .replace(/[_-]\s*芒果TV.*$/i, "")
      .replace(/【[^】]*】/g, "")
      .trim();
    return title.length > 40 ? title.slice(0, 40) + "..." : (title || "当前视频");
  } catch (e) { return "当前视频"; }
}

function getTencentPlayerWrapper(): Player | null {
  try {
    var host = (window.location.hostname || '').toLowerCase();
    var path = window.location.pathname || '';
    if (host.indexOf('v.qq.com') !== -1 && path.indexOf('/x/cover/') !== 0 && path.indexOf('/x/page/') !== 0) {
      return null;
    }
    const playerObj = window.__PLAYER__;
    if (playerObj && playerObj.corePlayer && playerObj.currentVideoInfo) {
      return {
        isPlatformAdapter: true,
        controlOwner: playerObj,
        controlSource: String(playerObj.currentVideoInfo!.vid || playerObj.currentVideoInfo!.title || ''),
        canSeek: typeof playerObj.seek === 'function',
        get currentTime() { return Number(playerObj.currentVideoInfo!.playtime || 0); },
        set currentTime(val) { playerObj.seek && playerObj.seek(val); },
        get duration() { return Number(playerObj.currentVideoInfo!.duration || 0); },
        get paused() { return Boolean(playerObj.paused || (playerObj.corePlayer && playerObj.corePlayer.paused)); },
        get playbackRate() { return Number(playerObj.playbackRate || 1); },
        set playbackRate(r) { if (playerObj.setPlaybackRate) playerObj.setPlaybackRate(r); else playerObj.playbackRate = r; },
        play: function() { return playerObj.corePlayer!.play(); },
        pause: function() { return playerObj.corePlayer!.pause(); },
        seek: function(time: number) { playerObj.seek && playerObj.seek(time); }
      };
    }
  } catch (e) {}
  return null;
}

function getBaiduPanPlayerWrapper(): Player | null {
  try {
    if (window.location.host.indexOf("pan.baidu.com") !== -1) {
      var el = document.querySelector(".vjs-controls-enabled");
      const vjs = el && el.player;
      if (vjs && typeof vjs.currentTime === "function") {
        return {
          isPlatformAdapter: true,
          controlOwner: vjs,
          controlSource: String(vjs.currentSrc ? vjs.currentSrc() : ''),
          canSeek: true,
          get currentTime() { return vjs.currentTime() || 0; },
          set currentTime(val) { vjs.currentTime(val); },
          get duration() { return vjs.duration() || 0; },
          get paused() { return vjs.paused(); },
          get readyState() { return vjs.readyState ? vjs.readyState() : undefined; },
          get seeking() { return vjs.seeking ? vjs.seeking() : false; },
          get playbackRate() { return vjs.playbackRate() || 1; },
          set playbackRate(r) { vjs.playbackRate(r); },
          play: function() { return vjs.play(); },
          pause: function() { return vjs.pause(); },
          seek: function(time: number) { vjs.currentTime(time); }
        };
      }
    }
  } catch (e) {}
  return null;
}

export function wrapVideoElement(v: HTMLVideoElement): Player {
  return {
    element: v,
    isPlatformAdapter: false,
    get currentTime() { return v.currentTime || 0; },
    set currentTime(val) { v.currentTime = val; },
    get duration() { return v.duration || 0; },
    get paused() { return v.paused; },
    get readyState() { return v.readyState; },
    get seeking() { return v.seeking; },
    get playbackRate() { return v.playbackRate || 1; },
    set playbackRate(r) { try { v.playbackRate = r; } catch (e) {} },
    play: function() { return v.play(); },
    pause: function() { return v.pause(); },
    seek: function(time: number) { v.currentTime = time; }
  };
}

function getRuledVideoFilter(v: HTMLVideoElement) {
  try {
    var res = window.__yiqikanSiteRules && window.__yiqikanSiteRules.videoFilter && window.__yiqikanSiteRules.videoFilter(v);
    return res && res.status === 'applied' && res.value ? res.value : null;
  } catch (_) {
    return null;
  }
}

function isSearchEngineResultsPage(host: string, path: string): boolean {
  if (host === "baidu.com" || host === "www.baidu.com" || host === "m.baidu.com") {
    return path === "/" || path === "/s" || /(?:^|\/)s(?:$|\/)/.test(path) || path.indexOf("/sf/vsearch") === 0;
  }
  if (host === "bing.com" || host === "www.bing.com" || host === "cn.bing.com") {
    return path === "/search" || path.indexOf("/search/") === 0;
  }
  if (host === "google.com" || host === "www.google.com" || host === "google.com.hk" || host === "www.google.com.hk") {
    return path === "/search" || path.indexOf("/search/") === 0;
  }
  if (host === "sogou.com" || host === "www.sogou.com" || host === "m.sogou.com") {
    return path === "/web" || path === "/sogou" || path.indexOf("/web/") === 0;
  }
  if (host === "so.com" || host === "www.so.com" || host === "m.so.com") {
    return path === "/s" || path.indexOf("/s/") === 0;
  }
  if (host === "sm.cn" || host === "m.sm.cn" || host === "quark.sm.cn") {
    return path === "/s" || path.indexOf("/s/") === 0;
  }
  return false;
}

function isAdOrThumbnailVideo(v: HTMLVideoElement) {
  try {
    if (v.VideoTogetherDisabled) return true;
    var ruledFilter = getRuledVideoFilter(v);
    if (ruledFilter) {
      if (ruledFilter.disablePlayback || ruledFilter.excluded) return true;
      if (ruledFilter.protected) return false;
    }
    // A video nested inside a clickable link is a feed/card hover preview, not a standalone player.
    if (v.closest && v.closest("a[href]")) return true;
    var host = (window.location.hostname || "").toLowerCase();
    var path = window.location.pathname || "";
    if (host === "search.bilibili.com") return true;
    // Search engine results pages often embed unloaded/hidden preview <video> elements.
    // Do not hijack the page as a video player until a video actually loads and plays.
    if (isSearchEngineResultsPage(host, path)) {
      var hasLoadedDuration = isFinite(v.duration) && v.duration > 0;
      if (v.paused || v.readyState < 2 || !hasLoadedDuration) return true;
    }
    var width = v.offsetWidth || 0;
    var height = v.offsetHeight || 0;
    if (width === 0 && height === 0 && v.paused && v.readyState === 0 && !(isFinite(v.duration) && v.duration > 0)) {
      return true;
    }
    if (host.indexOf("bilibili.com") !== -1) {
      if (host === "search.bilibili.com" || host === "space.bilibili.com" || host === "t.bilibili.com") return true;
      if (v.closest && (
        v.closest("div.video-page-card-small")
        || v.closest("div.feed-card")
        || v.closest(".bili-video-card")
        || v.closest(".bili-video-card__stats")
        || v.closest(".recommended-swipe")
        || v.closest(".floor-single-card")
        || v.closest(".rcmd-tab")
        || v.closest(".rec-list")
        || v.closest(".slide-ad-exp")
      )) return true;
      var isBiliPlayPath =
        path.indexOf("/video/") === 0
        || path.indexOf("/bangumi/play/") === 0
        || path.indexOf("/list/") === 0
        || path.indexOf("/cheese/play/") === 0
        || host === "live.bilibili.com";
      var inMainBiliPlayer = Boolean(v.closest && v.closest(".bpx-player-video-wrap, #bilibili-player, #live-player"));
      if (!isBiliPlayPath && !inMainBiliPlayer) return true;
    }
    if (host.indexOf("iqiyi.com") !== -1) {
      if (path.indexOf("/v_") !== 0 && !(v.closest && v.closest(".iqp-player-videolayer-inner, .iqp-player-videolayer, #outlayer"))) {
        return true;
      }
      var cdTimes = document.querySelectorAll<HTMLElement>(".cd-time");
      for (var i = 0; i < cdTimes.length; i++) {
        if (cdTimes[i].offsetParent !== null && v.duration && v.duration < 120 && !(v.closest && v.closest(".iqp-player-videolayer-inner, .iqp-player-videolayer"))) {
          return true;
        }
      }
    }
    if (host.indexOf("v.qq.com") !== -1) {
      if (v.closest && (v.closest("#web-focus") || v.closest(".video-focus") || v.closest("#vod-focus-play-wrap"))) {
        return true;
      }
      if (path.indexOf("/x/cover/") !== 0 && path.indexOf("/x/page/") !== 0 && !(v.closest && v.closest("#main-player"))) {
        return true;
      }
      var adCtrls = document.querySelectorAll('.txp_ad_control:not(.txp_none)[data-role="creative-player-video-ad-control"]');
      if (adCtrls.length > 0 && v.duration && v.duration < 120) return true;
    }
    if (host.indexOf("mgtv.com") !== -1) {
      if (path.indexOf("/b/") !== 0 && !(v.closest && v.closest("#mgtv-player-wrap, mango-kernel-layer"))) {
        return true;
      }
    }
    if (host.indexOf("youku.com") !== -1) {
      if (document.querySelector(".advertise-layer div") && v.duration && v.duration < 120) return true;
    }
    if (v.duration && v.duration < 5 && (v.offsetWidth < 60 || v.offsetHeight < 60)) return true;
  } catch (e) {}
  return false;
}

function calculateVideoScore(v: HTMLVideoElement) {
  if (isAdOrThumbnailVideo(v)) return -1000;
  var score = 0;
  var duration = v.duration || 0;
  if (isFinite(duration) && duration > 0) score += Math.min(duration, 7200) / 10;
  var width = v.offsetWidth || 0;
  var height = v.offsetHeight || 0;
  if (width >= 100 && height >= 60) score += (width * height) / 2000;
  if (!v.paused && v.currentTime > 0.3) score += 300;
  if (v.readyState >= 2) score += 200;
  var ruledFilter = getRuledVideoFilter(v);
  if (ruledFilter && ruledFilter.protected) score += 1000;
  if (window.location.hostname.indexOf("iqiyi.com") !== -1 && v.closest && v.closest(".iqp-player-videolayer-inner, .iqp-player-videolayer")) score += 2000;
  if (window.location.hostname.indexOf("bilibili.com") !== -1 && v.closest && v.closest(".bpx-player-video-wrap, #bilibili-player")) score += 2000;
  return score;
}

const SHADOW_SCAN_THROTTLE_MS = 1500;
const DETACHED_RESUME_MS = 30000;
const openShadowCache = new WeakMap<Document, { at: number; videos: HTMLVideoElement[] }>();
let detachedOwner: { video: HTMLVideoElement; source: string; page: string; at: number } | null = null;

// Declarative roots, pre-injection components and Android child documents may
// not have the early tracker. Bound the actual traversal, not just the result list.
function openShadowVideos(doc: Document): HTMLVideoElement[] {
  const now = Date.now();
  const cached = openShadowCache.get(doc);
  if (cached && now - cached.at < SHADOW_SCAN_THROTTLE_MS) return cached.videos;
  const videos: HTMLVideoElement[] = [];
  let remaining = doc === document ? 4000 : 1000;
  function walk(root: Node, depth: number) {
    const walker = doc.createTreeWalker(root, 1 /* SHOW_ELEMENT */);
    while (remaining > 0) {
      const node = walker.nextNode() as Element | null;
      if (!node) break;
      remaining--;
      if (depth && (node.localName === 'video' || node.localName === 'bwp-video')) {
        videos.push(node as HTMLVideoElement);
      }
      if (node.shadowRoot && depth < 6) walk(node.shadowRoot, depth + 1);
    }
  }
  try { walk(doc.body || doc.documentElement, 0); } catch (_) {}
  openShadowCache.set(doc, { at: now, videos });
  return videos;
}

function usableShadowVideo(video: HTMLVideoElement): boolean {
  if (!video.isConnected || video.error || video.ended || !(video.readyState >= 1)) return false;
  if (typeof video.play !== 'function' || typeof video.pause !== 'function') return false;
  // closest() stops at each shadow boundary. Check the enclosing cards as well.
  let host = (video.getRootNode() as ShadowRoot).host;
  if (!host) return false;
  while (host) {
    if (host.closest('a[href], .feed-card, .bili-video-card, .video-page-card-small, .slide-ad-exp, .txp_ad_container, .iqp-ad, .advertise-layer')) return false;
    host = (host.getRootNode() as ShadowRoot).host;
  }
  return true;
}

function findFallbackVideo(childDocs: Document[]): HTMLVideoElement | null {
  const now = Date.now();
  let tracked: HTMLVideoElement[] = [];
  try { tracked = window.__yiqikanMediaTracker?.getVideos() || []; } catch (_) {}
  let best: HTMLVideoElement | null = null;
  let score = -1;
  function considerShadow(video: HTMLVideoElement) {
    if (!usableShadowVideo(video)) return;
    const candidate = calculateVideoScore(video);
    if (candidate > score) { best = video; score = candidate; }
  }
  for (const video of tracked) {
    if (video.ownerDocument === document && video.isConnected) considerShadow(video);
  }
  if (!best) {
    for (const video of openShadowVideos(document)) considerShadow(video);
    for (const child of childDocs) {
      for (const video of openShadowVideos(child)) considerShadow(video);
    }
  }
  if (best) {
    detachedOwner = null;
    return best;
  }

  // Only an actively playing detached video can acquire control. A paused
  // owner may resume briefly; repeated heartbeats must not renew that lease.
  const owner = detachedOwner;
  detachedOwner = null;
  for (const video of tracked) {
    if (video.ownerDocument !== document || video.isConnected || video.ended || video.error ||
        !(video.readyState >= 2 && Number.isFinite(video.duration) && video.duration > 0)) continue;
    if (video.paused || !(video.currentTime > 0)) continue;
    const candidate = calculateVideoScore(video);
    if (candidate > score) { best = video; score = candidate; }
  }
  if (best) {
    detachedOwner = { video: best, source: best.src || best.currentSrc, page: location.href, at: now };
    return best;
  }
  if (owner && now - owner.at < DETACHED_RESUME_MS && owner.page === location.href) {
    const video = owner.video;
    if (video.ownerDocument === document && !video.isConnected && video.paused && !video.ended &&
        !video.error && video.readyState >= 2 && owner.source === (video.src || video.currentSrc) &&
        calculateVideoScore(video) >= 0) {
      detachedOwner = owner;
      return video;
    }
  }
  return null;
}

function findPrimaryPlayer(childDocs: Document[]): Player | null {
  var selectedVideo = window.__yiqikanSelectedVideo;
  if (selectedVideo && selectedVideo.isConnected) return wrapVideoElement(selectedVideo);
  var localVideo = document.getElementById("yiqikan-local-video") as HTMLVideoElement | null;
  if (localVideo && localVideo.src) return wrapVideoElement(localVideo);

  var tencent = getTencentPlayerWrapper();
  if (tencent) return tencent;
  var baidu = getBaiduPanPlayerWrapper();
  if (baidu) return baidu;

  // Supplemental candidate only; explicit selection, local files and existing
  // platform adapters retain priority and the normal validity checks still run.
  try {
    var ruled = window.__yiqikanSiteRules && window.__yiqikanSiteRules.mediaCandidates();
    if (ruled && ruled.status === 'applied' && calculateVideoScore(ruled.value!) > 0) return wrapVideoElement(ruled.value!);
  } catch (_) {}

  var videos = document.querySelectorAll<HTMLVideoElement>("video, bwp-video");
  var best: HTMLVideoElement | null = null;
  var bestScore = -1;
  for (var i = 0; i < videos.length; i++) {
    var score = calculateVideoScore(videos[i]);
    if (score > bestScore) {
      bestScore = score;
      best = videos[i];
    }
  }
  // Android injects only the main document. Control accessible iframe media
  // directly when that document has no independently injected controller.
  // Keep cross-origin frames and already routed child controllers separate.
  if (!best && window.__yiqikanScanSameOriginFrames === true) {
    function visitFrames(doc: Document, depth: number) {
      if (depth > 12) return;
      var frames = doc.querySelectorAll('iframe');
      for (var j = 0; j < frames.length; j++) {
        try {
          var child = frames[j].contentDocument;
          if (!child || !child.defaultView || child.defaultView.__YIQIKAN_INJECTED) continue;
          childDocs.push(child);
          var childVideos = child.querySelectorAll<HTMLVideoElement>('video, bwp-video');
          for (var k = 0; k < childVideos.length; k++) {
            var score = calculateVideoScore(childVideos[k]);
            if (score > bestScore) { bestScore = score; best = childVideos[k]; }
          }
          visitFrames(child, depth + 1);
        } catch (_) { /* Cross-origin documents need a native frame bridge. */ }
      }
    }
    visitFrames(document, 0);
  }
  return best ? wrapVideoElement(best) : null;
}

export function findBestPlayerInFrame(): Player | null {
  const childDocs: Document[] = [];
  const primary = findPrimaryPlayer(childDocs);
  if (primary) {
    detachedOwner = null;
    return primary;
  }
  const fallback = findFallbackVideo(childDocs);
  return fallback ? wrapVideoElement(fallback) : null;
}

export function isRuleAdActive(player: Player | null | undefined): boolean {
  try {
    var result = window.__yiqikanSiteRules && window.__yiqikanSiteRules.adState && window.__yiqikanSiteRules.adState(player && player.element ? player.element : null);
    return Boolean(result && result.status === 'applied' && result.value && result.value.active === true);
  } catch (_) {
    return false;
  }
}

export function installPlayerDiscovery() {
  window.__yiqikanIsVideoCandidate = function(v) { return !isAdOrThumbnailVideo(v); };
  window.__yiqikanCurrentVideo = function() { var player=findBestPlayerInFrame(); return player && player.element; };
}
