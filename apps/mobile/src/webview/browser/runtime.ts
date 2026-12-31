import { findBestPlayerInFrame, wrapVideoElement, getCleanVideoTitle, installPlayerDiscovery } from './players';
import { installPlayback } from './playback';
import { applyTheaterMode } from './presentation';
import { installIosSingleTapCardFix } from './ios-single-tap';
import { installBilibiliLoginBridge } from './bilibili-login';
import type { NativeMessage } from '../contracts';


// 1. 拦截非法协议与 window.open，强制在当前安全 Web 容器中加载
try {
  function isSafeWebUrl(u: unknown) {
    if (!u || typeof u !== 'string') return false;
    try {
      var parsed = new URL(u, document.baseURI || window.location.href);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:' ||
        (parsed.protocol === 'about:' && (parsed.pathname === 'blank' || parsed.pathname === 'srcdoc')) ||
        parsed.protocol === 'data:' || parsed.protocol === 'blob:';
    } catch (e) { return false; }
  }

  function makeDeferredWindowProxy() {
    var navigate = function(nextUrl: unknown) {
      if (window.__canNavigate === false) return;
      if (typeof nextUrl !== 'string' || !nextUrl || nextUrl === 'about:blank') return;
      if (!isSafeWebUrl(nextUrl)) {
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'LOG', msg: '已拦截非Web协议弹窗: ' + nextUrl }));
        }
        return;
      }
      window.location.href = nextUrl;
    };
    var loc = {
      get href() { return ''; },
      set href(v: unknown) { navigate(v); },
      assign: navigate,
      replace: navigate,
    };
    return {
      closed: false,
      get location() { return loc; },
      set location(v: unknown) { navigate(v); },
      opener: null,
      focus: function() {},
      blur: function() {},
      close: function() {},
    } as unknown as Window;
  }

  window.open = function(url) {
    if (window.__canNavigate === false) {
      return { closed: true, location: {}, focus: function(){}, close: function(){} } as unknown as Window;
    }
    if (url === undefined || url === null || url === '' || url === 'about:blank') {
      return makeDeferredWindowProxy();
    }
    if (!isSafeWebUrl(url)) {
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'LOG', msg: '已拦截非Web协议弹窗: ' + url }));
      }
      return { closed: true, location: {}, focus: function(){}, close: function(){} } as unknown as Window;
    }
    if (typeof url === 'string') {
      window.location.href = url;
    }
    return makeDeferredWindowProxy();
  };
} catch (e) {}

// 2. 点击事件拦截：重写 target 为 _self，并对跟随页面模式及第三方应用私有 Scheme 进行阻断
var suppressToggleControlsClick = false;
document.addEventListener('click', (e) => {
  const target = e.target as Element | null;
  const anchor = target && target.closest ? target.closest<HTMLAnchorElement>('a') : null;
  if (anchor && anchor.href) {
    var lowerHref = anchor.href.trim().toLowerCase();
    var isWebHref = lowerHref.startsWith('http://') || lowerHref.startsWith('https://') ||
      /^about:(blank|srcdoc)([?#]|$)/.test(lowerHref) || lowerHref.startsWith('data:') || lowerHref.startsWith('blob:');
    // 通用协议策略，不依赖网站或 App 名单；站内 JavaScript 控件仍交给页面处理。
    if (!lowerHref.startsWith('javascript:') && !isWebHref) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (anchor.target && anchor.target.toLowerCase() !== '_self') {
      anchor.target = '_self';
    }
    if (window.__canNavigate === false && anchor.href && !anchor.href.startsWith('javascript:')) {
      e.preventDefault();
      e.stopPropagation();
      if (e.isTrusted && /^https?:/.test(lowerHref) && window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'BROWSER_NAVIGATION_BLOCKED' }));
      }
      return;
    }
  }

  if (!suppressToggleControlsClick && window.ReactNativeWebView) {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'TOGGLE_CONTROLS' }));
  }
}, true);

(function() {
  if (window.__YIQIKAN_INJECTED) return;
  window.__YIQIKAN_INJECTED = true;

  const sendMessage = (msg: NativeMessage) => {
    window.ReactNativeWebView.postMessage(JSON.stringify(msg));
  };

  installPlayerDiscovery();
  installIosSingleTapCardFix();
  installBilibiliLoginBridge(sendMessage, (fn) => {
    suppressToggleControlsClick = true;
    try {
      fn();
    } finally {
      suppressToggleControlsClick = false;
    }
  });
  // Opt-in desktop viewport unlock for mainstream video sites on mobile WebView:
  // prevents narrow-viewport sidebar collapse and restores pinch-zoom + panning.
  // Never runs on sites without an explicit active v6 viewport rule.
  var viewportObserverInstalled = false;
  function applyRuledMobileViewport() {
    try {
      if (window !== window.top) return;
      var result = window.__yiqikanSiteRules && window.__yiqikanSiteRules.viewport && window.__yiqikanSiteRules.viewport();
      if (!result || result.status !== 'applied' || !result.value) return;
      var minWidth = result.value.minWidth;
      var allowZoom = result.value.allowZoom;
      var content = 'width=' + minWidth + (allowZoom ? ', user-scalable=yes, minimum-scale=0.2, maximum-scale=5.0' : '');
      var existing = document.querySelectorAll('meta[name="viewport"], meta[name="VIEWPORT"]');
      var needsReplace = existing.length !== 1 || existing[0].getAttribute('content') !== content;
      if (needsReplace && document.head) {
        // Removing and recreating <meta name="viewport"> forces iOS WKWebView to
        // re-read zoom bounds when the initial document shipped user-scalable=0.
        for (var i = 0; i < existing.length; i++) {
          existing[i].remove();
        }
        var fresh = document.createElement('meta');
        fresh.setAttribute('name', 'viewport');
        fresh.setAttribute('content', content);
        document.head.appendChild(fresh);
      }
      var styleId = '__yiqikan_ruled_viewport_style';
      if (!document.getElementById(styleId) && document.head) {
        var s = document.createElement('style');
        s.id = styleId;
        s.textContent = 'html, body { min-width: ' + minWidth + 'px !important; overflow-x: auto !important; }';
        document.head.appendChild(s);
      }
      if (!viewportObserverInstalled && document.head) {
        viewportObserverInstalled = true;
        var headObserver = new MutationObserver(function() {
          var current = document.querySelectorAll('meta[name="viewport"], meta[name="VIEWPORT"]');
          if (current.length !== 1 || current[0].getAttribute('content') !== content) {
            applyRuledMobileViewport();
          }
        });
        headObserver.observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ['content'] });
      }
    } catch (_) {}
  }
  var pageCleanupObserverInstalled = false;
  function applyRuledPageCleanup() {
    try {
      if (window !== window.top) return;
      var result = window.__yiqikanSiteRules && window.__yiqikanSiteRules.pageCleanup && window.__yiqikanSiteRules.pageCleanup();
      if (!result || result.status !== 'applied' || !result.value) return;
      var selectors = result.value.hideSelectors;
      var dismissSelectors = Array.isArray(result.value.dismissSelectors) ? result.value.dismissSelectors : [];
      if (Array.isArray(selectors) && selectors.length) {
        var styleId = '__yiqikan_ruled_page_cleanup_style';
        var css = selectors
          .map(function(sel) {
            return sel + ' { display: none !important; visibility: hidden !important; pointer-events: none !important; }';
          })
          .join('\n');
        if (result.value.unlockScroll) {
          css += '\nhtml, body { overflow-y: auto !important; }';
        }
        var existing = document.getElementById(styleId);
        if (existing) {
          if (existing.textContent !== css) existing.textContent = css;
        } else {
          var host = document.head || document.documentElement;
          if (host) {
            var s = document.createElement('style');
            s.id = styleId;
            s.textContent = css;
            host.appendChild(s);
          }
        }
      }
      if (dismissSelectors.length && !pageCleanupObserverInstalled && document.documentElement) {
        pageCleanupObserverInstalled = true;
        var clickHistory = new WeakMap<Element, { count: number; windowStart: number; lastAt: number }>();
        var runDismiss = function() {
          try {
            var now = Date.now();
            for (var i = 0; i < dismissSelectors.length; i++) {
              var found = document.querySelectorAll(dismissSelectors[i]);
              var limit = Math.min(found.length, 8);
              for (var j = 0; j < limit; j++) {
                var el = found[j];
                if (!(el instanceof HTMLElement) || !el.isConnected) continue;
                if (el.tagName === 'A' || el.closest('a') || el.hasAttribute('disabled') || el.closest('[inert]')) continue;
                if (typeof el.click !== 'function') continue;
                var rec = clickHistory.get(el);
                if (!rec || now - rec.windowStart > 5000) {
                  rec = { count: 0, windowStart: now, lastAt: 0 };
                }
                if (now - rec.lastAt < 150 || rec.count >= 6) continue;
                rec.count += 1;
                rec.lastAt = now;
                clickHistory.set(el, rec);
                suppressToggleControlsClick = true;
                try {
                  el.click();
                } finally {
                  suppressToggleControlsClick = false;
                }
              }
            }
          } catch (_) {}
        };
        runDismiss();
        var cleanupObserver = new MutationObserver(runDismiss);
        cleanupObserver.observe(document.documentElement, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['class', 'data-ad-status', 'aria-hidden', 'hidden', 'style'],
        });
      }
    } catch (_) {}
  }
  var desktopAdObserverInstalled = false;
  var STANDARD_BODY_TAGS = /^(DIV|SECTION|MAIN|HEADER|FOOTER|NAV|ARTICLE|ASIDE|UL|OL|FORM|SCRIPT|STYLE|LINK|NOSCRIPT|IFRAME|VIDEO|AUDIO|CANVAS|SVG|P|A|SPAN|IMG|BUTTON|INPUT|TEMPLATE|DIALOG|H[1-6])$/;
  function applyRuledDesktopEnvironment() {
    try {
      var res = window.__yiqikanSiteRules && window.__yiqikanSiteRules.desktopEnvironment && window.__yiqikanSiteRules.desktopEnvironment();
      if (!res || res.status !== 'applied' || !res.value || !res.value.navigatorPlatform) return;
      var targetPlatform = res.value.navigatorPlatform;
      if (navigator.platform !== targetPlatform) {
        try {
          Object.defineProperty(navigator, 'platform', {
            get: function() { return targetPlatform; },
            configurable: true,
          });
        } catch (_) {
          if (typeof Navigator !== 'undefined' && Navigator.prototype) {
            Object.defineProperty(Navigator.prototype, 'platform', {
              get: function() { return targetPlatform; },
              configurable: true,
            });
          }
        }
      }
      if (window !== window.top) return;
      // 兜底清理：Android WebView 首次注入偶发晚于页面首行广告脚本时，定向清理移动联盟注入的顶/底横幅与透明劫持网格
      var cleanupBannerAds = function() {
        try {
          var anchorIds: string[] = [];
          var tileClasses: string[] = [];
          var closeTags: string[] = [];
          var styles = document.querySelectorAll('style');
          for (var i = 0; i < styles.length; i++) {
            var st = styles[i];
            if (st.id && st.id.indexOf('__yiqikan') === 0) continue;
            var txt = st.textContent || '';
            if (st.id && /_style_id$/.test(st.id) && txt.indexOf('padding-bottom:100px') >= 0) {
              st.remove();
              continue;
            }
            var m = txt.match(/#([a-zA-Z0-9_-]+)\s*~\s*\.([a-zA-Z0-9_-]+)\s*\{[^}]*z-index\s*:\s*214748364[5-7]/);
            if (m) {
              if (anchorIds.indexOf(m[1]) < 0) anchorIds.push(m[1]);
              if (tileClasses.indexOf(m[2]) < 0) tileClasses.push(m[2]);
              var cm = txt.match(/#[a-zA-Z0-9_-]+\s*~\s*([a-zA-Z][a-zA-Z0-9_-]*)\s*\{[^}]*border-radius\s*:\s*5px/);
              if (cm && closeTags.indexOf(cm[1].toUpperCase()) < 0) closeTags.push(cm[1].toUpperCase());
              st.remove();
              continue;
            }
            var mImg = txt.match(/#([a-zA-Z0-9_-]+)\s*~\s*\.([a-zA-Z0-9_-]+)\s*\{[^}]*background-image\s*:\s*url\(data:image\//);
            if (mImg) {
              if (anchorIds.indexOf(mImg[1]) < 0) anchorIds.push(mImg[1]);
              if (tileClasses.indexOf(mImg[2]) < 0) tileClasses.push(mImg[2]);
              st.remove();
            }
          }
          for (var a = 0; a < anchorIds.length; a++) {
            var anchor = document.getElementById(anchorIds[a]);
            if (anchor) anchor.remove();
          }
          for (var tc = 0; tc < tileClasses.length; tc++) {
            var tiles = document.getElementsByClassName(tileClasses[tc]);
            while (tiles.length) tiles[0].remove();
          }
          if (document.body) {
            var children = Array.prototype.slice.call(document.body.children) as Element[];
            for (var b = 0; b < children.length; b++) {
              var el = children[b];
              if (el.hasAttribute('data-yk-player') || el.hasAttribute('data-yk-entry') || el.hasAttribute('data-yk-frame-player')) continue;
              if (closeTags.indexOf(el.tagName) >= 0) {
                el.remove();
                continue;
              }
              var inlineStyle = el.getAttribute('style') || '';
              var isTransparentGrid = el.tagName === 'DIV' && el.childElementCount === 0 && !(el.textContent || '').trim()
                && /position\s*:\s*fixed/i.test(inlineStyle)
                && (/opacity\s*:\s*0\.01/i.test(inlineStyle) || /z-index\s*:\s*214748364[5-7]/i.test(inlineStyle));
              if (isTransparentGrid) {
                el.remove();
                continue;
              }
              var isHighZFakeOverlay = el.childElementCount === 0 && !(el.textContent || '').trim()
                && /position\s*:\s*fixed/i.test(inlineStyle) && /z-index\s*:\s*214748364[5-7]/i.test(inlineStyle);
              if (isHighZFakeOverlay) {
                el.remove();
                continue;
              }
              var isAdSpacer = !STANDARD_BODY_TAGS.test(el.tagName) && el.childElementCount === 0 && !(el.textContent || '').trim()
                && /width\s*:\s*100%/i.test(inlineStyle) && /height\s*:\s*\d+px/i.test(inlineStyle);
              if (isAdSpacer) {
                el.remove();
              }
            }
          }
        } catch (_) {}
      };
      cleanupBannerAds();
      if (!desktopAdObserverInstalled && document.documentElement) {
        desktopAdObserverInstalled = true;
        var scheduled = false;
        var scheduleCleanup = function() {
          if (scheduled) return;
          scheduled = true;
          setTimeout(function() {
            scheduled = false;
            cleanupBannerAds();
          }, 60);
        };
        var adObserver = new MutationObserver(scheduleCleanup);
        adObserver.observe(document.documentElement, { childList: true, subtree: true });
        setTimeout(cleanupBannerAds, 350);
        setTimeout(cleanupBannerAds, 1200);
        setTimeout(cleanupBannerAds, 2600);
      }
    } catch (_) {}
  }
  applyRuledMobileViewport();
  applyRuledPageCleanup();
  applyRuledDesktopEnvironment();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function() {
      applyRuledMobileViewport();
      applyRuledPageCleanup();
      applyRuledDesktopEnvironment();
    }, { once: true });
  }
  setTimeout(function() {
    applyRuledMobileViewport();
    applyRuledPageCleanup();
    applyRuledDesktopEnvironment();
  }, 800);
  const playback = installPlayback({ findBestPlayerInFrame, wrapVideoElement, getCleanVideoTitle, sendMessage, applyTheaterMode });
  const { reportState, hookVideoEvents } = playback;
  const forceInline = (v: HTMLVideoElement) => {
    if (v.__inlineSet) return;
    try {
      if (!v.hasAttribute('playsinline')) v.setAttribute('playsinline', 'true');
      if (!v.hasAttribute('webkit-playsinline')) v.setAttribute('webkit-playsinline', 'true');
      if (!v.hasAttribute('x5-playsinline')) v.setAttribute('x5-playsinline', 'true');
      if (!v.hasAttribute('x5-video-player-type')) v.setAttribute('x5-video-player-type', 'h5');
      v.playsInline = true;
      if ('webkitPlaysInline' in v) v.webkitPlaysInline = true;
    } catch (e) {}

    // 拦截原生全屏 API，触发自定义全屏（需手势校验，杜绝自动播放时误触全屏）
    const preventFullscreen = function() {
      var touchTime = window.__lastUserTouchTime || playback.lastTouchTime || 0;
      if (Date.now() - touchTime < 1200) {
        sendMessage({ type: 'REQUEST_FULLSCREEN' });
      }
      return Promise.resolve();
    };
    if (typeof v.webkitEnterFullscreen === 'function') v.webkitEnterFullscreen = preventFullscreen;
    if (typeof v.requestFullscreen === 'function') v.requestFullscreen = preventFullscreen;

    v.__inlineSet = true;
  };

  // 监听动态插入
  const observer = new MutationObserver((mutations) => {
    mutations.forEach((m) => {
      m.addedNodes.forEach((addedNode) => {
        const node = addedNode as Element;
        if (node.tagName === 'VIDEO' || node.tagName === 'BWP-VIDEO') {
          forceInline(node as HTMLVideoElement);
        } else if (node.querySelectorAll) {
          const videos = node.querySelectorAll<HTMLVideoElement>('video, bwp-video');
          if (videos.length > 0) videos.forEach(forceInline);
        }
      });
    });
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });

  let hasReportedVideoFound = false;
  let lastVideoElement: HTMLVideoElement | boolean | null = null;

  function pollVideo() {
    const player = findBestPlayerInFrame();
    if (player) {
      if (player.element) {
        forceInline(player.element);
        hookVideoEvents(player.element);
      }

      const el = player.element || player.isPlatformAdapter || true;
      if (el !== lastVideoElement || !hasReportedVideoFound) {
        lastVideoElement = el;
        hasReportedVideoFound = true;
        sendMessage({ type: 'VIDEO_FOUND', title: getCleanVideoTitle(), platformAdapter: Boolean(player.isPlatformAdapter) });
      }
      return true;
    }
    lastVideoElement = null;
    hasReportedVideoFound = false;
    return false;
  }

  function pollIframe() {
    const pathname = window.location.pathname;
    if (pathname === '/' || pathname === '/index.html' || pathname === '/index.php') return false;

    const iframes = document.querySelectorAll('iframe');
    let bestIframe = null;
    for (let i = 0; i < iframes.length; i++) {
      const iframe = iframes[i];
      if (iframe.src && !iframe.src.includes('google') && !iframe.src.includes('baidu')) {
        if (iframe.offsetWidth > 100 || iframe.src.includes('player') || iframe.src.includes('m3u8') || iframe.src.includes('url=')) {
          bestIframe = iframe;
          break;
        }
      }
    }
    if (bestIframe && bestIframe.src) {
      if (window.__lastFoundIframe === bestIframe.src) return false;
      window.__lastFoundIframe = bestIframe.src;
      sendMessage({ type: 'FOUND_IFRAME', url: bestIframe.src, parentHost: window.location.href });
      return true;
    }
    return false;
  }

  window.addEventListener('pagehide', () => window.__resetVideoSync());
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    // A restored history document keeps its old detection flag, but its sync
    // was cleared on pagehide. Rediscover it so native requests a fresh sample.
    hasReportedVideoFound = false;
    pollVideo();
  });

  let lastDiscoveryAt = -Infinity;
  setInterval(() => {
    const now = Date.now();
    if (now - lastDiscoveryAt >= 1000) {
      lastDiscoveryAt = now;
      if (!pollVideo()) pollIframe();
    }
    const player = findBestPlayerInFrame();
    if (player) reportState(player, 'heartbeat');
  }, 250);

})();
true;
