const VIDEO_URL_RE = /\/(?:video\/(?:BV|av)|bangumi\/play\/|x\/cover\/|x\/page\/|v_|b\/|player\/|play\/|vodplay\/)/i;
const EXCLUDED_CONTAINER_SELECTOR =
  'video, bwp-video, input, textarea, select, button, [contenteditable], ' +
  'header, nav, .bili-header, #biliMainHeader, ' +
  '.bili-watch-later, .bili-video-card__info--owner, ' +
  '.bpx-player-container, #main-player, .txp_player, .iqp-player, #mgtv-player-wrap, ' +
  '[data-yk-player], [data-yk-entry], [data-yk-frame-player]';

const GENERIC_LINK_CARD_SELECTOR =
  '.bili-video-card, .feed-card, .video-page-card-small, .video-card, .bangumi-card, .list_item';

const TENCENT_CARD_SELECTOR =
  '.banner-card, .video-card, .list_item, .card-item, #web-focus .video-focus__content, ' +
  '[class*="card-container"], [class*="poster-container"]';

const BILI_CARD_SELECTOR =
  '.bili-video-card, .bili-video-card__image, .bili-video-card__image--wrap, .bili-video-card__wrap, .floor-single-card, .video-page-card-small, .feed-card';

const MAINSTREAM_CARD_SELECTOR =
  '[class*="video-card"], [class*="poster"], [class*="card-item"]';

const MAX_TAP_MOVE_PX = 8;
const MAX_TAP_DURATION_MS = 380;
const CLICK_WAIT_MS = 150;

function isSafeHttpAnchor(anchor: HTMLAnchorElement): boolean {
  try {
    var href = anchor.getAttribute('href');
    if (!href || href.trim().toLowerCase().indexOf('javascript:') === 0) return false;
    var parsed = new URL(anchor.href, document.baseURI || window.location.href);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch (_) {
    return false;
  }
}

export function resolveVideoCardTarget(node: EventTarget | null): HTMLElement | null {
  if (!node || !(node instanceof Element)) return null;
  if (node.closest(EXCLUDED_CONTAINER_SELECTOR)) return null;

  var anchor = node.closest<HTMLAnchorElement>('a[href]');
  if (anchor && isSafeHttpAnchor(anchor)) {
    if (VIDEO_URL_RE.test(anchor.href) || anchor.closest(GENERIC_LINK_CARD_SELECTOR)) {
      return anchor;
    }
  }

  var host = (window.location.hostname || '').toLowerCase();
  if (host.indexOf('v.qq.com') !== -1) {
    var qqCard = node.closest<HTMLElement>(TENCENT_CARD_SELECTOR);
    if (qqCard) return qqCard;
  }
  if (host.indexOf('bilibili.com') !== -1) {
    var biliCard = node.closest<HTMLElement>(BILI_CARD_SELECTOR);
    if (biliCard) {
      var innerLink = biliCard.querySelector<HTMLAnchorElement>('a[href]');
      if (innerLink && isSafeHttpAnchor(innerLink)) return innerLink;
      return biliCard;
    }
  }
  if (host.indexOf('iqiyi.com') !== -1 || host.indexOf('mgtv.com') !== -1) {
    var card = node.closest<HTMLElement>(MAINSTREAM_CARD_SELECTOR);
    if (card) return card;
  }

  return null;
}

// iOS WKWebView in desktop contentMode suppresses the first click when a card's
// :hover / mouseenter handler mutates DOM or reveals a preview overlay.
// Only if a clean single-finger tap on a video card produces no native click
// within CLICK_WAIT_MS do we synthesize a single fallback click.
export function installIosSingleTapCardFix() {
  if (window.__yiqikanPictureInPicturePlatform !== 'ios') return;

  var pendingTap: {
    cardTarget: HTMLElement;
    rawTarget: Element;
    x: number;
    y: number;
    startTime: number;
    scrollX: number;
    scrollY: number;
    moved: boolean;
  } | null = null;
  var fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  var nativeClickSeen = false;

  function cancelFallback() {
    if (fallbackTimer !== null) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
  }

  function clearAll() {
    pendingTap = null;
    cancelFallback();
  }

  document.addEventListener('touchstart', function(e) {
    cancelFallback();
    if (window.__canNavigate === false) {
      pendingTap = null;
      return;
    }
    if (!e.touches || e.touches.length !== 1) {
      pendingTap = null;
      return;
    }
    var target = e.target as Element | null;
    var cardTarget = resolveVideoCardTarget(target);
    if (!cardTarget || !target) {
      pendingTap = null;
      return;
    }
    var touch = e.touches[0];
    pendingTap = {
      cardTarget: cardTarget,
      rawTarget: target,
      x: touch.clientX,
      y: touch.clientY,
      startTime: Date.now(),
      scrollX: window.scrollX,
      scrollY: window.scrollY,
      moved: false,
    };
    nativeClickSeen = false;
  }, { capture: true, passive: true });

  document.addEventListener('touchmove', function(e) {
    if (!pendingTap) return;
    if (!e.touches || e.touches.length !== 1) {
      pendingTap.moved = true;
      return;
    }
    var touch = e.touches[0];
    if (Math.hypot(touch.clientX - pendingTap.x, touch.clientY - pendingTap.y) > MAX_TAP_MOVE_PX) {
      pendingTap.moved = true;
    }
  }, { capture: true, passive: true });

  document.addEventListener('touchcancel', clearAll, { capture: true, passive: true });
  window.addEventListener('scroll', clearAll, { capture: true, passive: true });
  window.addEventListener('pagehide', clearAll, { capture: true, passive: true });

  document.addEventListener('click', function() {
    nativeClickSeen = true;
    cancelFallback();
  }, true);

  document.addEventListener('touchend', function(e) {
    const tap = pendingTap;
    pendingTap = null;
    if (!tap || tap.moved) return;
    if (e.touches && e.touches.length > 0) return;
    if (Date.now() - tap.startTime > MAX_TAP_DURATION_MS) return;
    if (Math.abs(window.scrollX - tap.scrollX) > 4 || Math.abs(window.scrollY - tap.scrollY) > 4) return;
    if (window.__canNavigate === false) return;

    cancelFallback();
    fallbackTimer = setTimeout(function() {
      fallbackTimer = null;
      if (nativeClickSeen || document.hidden || window.__canNavigate === false) return;
      if (Math.abs(window.scrollX - tap.scrollX) > 4 || Math.abs(window.scrollY - tap.scrollY) > 4) return;

      // Prefer the original tapped element (when still connected) so bubbling hits
      // framework click handlers attached on either child or card container; for
      // anchor cards, clicking the anchor ensures in-place navigation.
      var clickTarget: Element | null =
        tap.cardTarget.tagName === 'A'
          ? (tap.cardTarget.isConnected ? tap.cardTarget : null)
          : (tap.rawTarget.isConnected ? tap.rawTarget : tap.cardTarget.isConnected ? tap.cardTarget : null);

      if (!clickTarget) return;
      if (clickTarget.tagName === 'A') {
        var anchor = clickTarget as HTMLAnchorElement;
        if (anchor.target && anchor.target.toLowerCase() !== '_self') {
          anchor.target = '_self';
        }
      }
      try {
        if (typeof (clickTarget as HTMLElement).click === 'function') {
          (clickTarget as HTMLElement).click();
        } else {
          clickTarget.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
        }
      } catch (_) {}
    }, CLICK_WAIT_MS);
  }, { capture: true, passive: true });
}
