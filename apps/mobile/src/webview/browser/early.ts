import type { NativeMessage } from '../contracts';

(function() {
  if (window.__YIQIKAN_EARLY_INJECTED) return;
  window.__YIQIKAN_EARLY_INJECTED = true;

  // 0. 命中站点规则 desktopEnvironment 时，第一时间对齐 navigator.platform
  // （解决部分移动广告脚本仅检测 navigator.platform 导致 Android 出现上下悬浮广告、而 iOS 桌面模式干净的问题）
  try {
    if (window.__yiqikanSiteRules && window.__yiqikanSiteRules.desktopEnvironment) {
      var envRes = window.__yiqikanSiteRules.desktopEnvironment();
      if (envRes && envRes.status === 'applied' && envRes.value && envRes.value.navigatorPlatform) {
        var targetPlatform = envRes.value.navigatorPlatform;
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
      }
    }
  } catch (_) {}

  // 1. 全局真实手势时间戳记录（严格区分用户主动交互与网页脚本自动触发）
  window.__lastUserTouchTime = 0;
  function markTouch() {
    window.__lastUserTouchTime = Date.now();
  }
  window.addEventListener('touchstart', markTouch, { passive: true, capture: true });
  window.addEventListener('pointerdown', markTouch, { passive: true, capture: true });
  window.addEventListener('mousedown', markTouch, { passive: true, capture: true });

  function postMsg(data: NativeMessage) {
    try {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify(data));
      }
    } catch(e) {}
  }

  // 2. window.open 与安全/权限拦截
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
          postMsg({ type: 'LOG', msg: '已拦截非Web协议弹窗: ' + nextUrl });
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
        postMsg({ type: 'LOG', msg: '已拦截非Web协议弹窗: ' + url });
        return { closed: true, location: {}, focus: function(){}, close: function(){} } as unknown as Window;
      }
      if (typeof url === 'string') {
        window.location.href = url;
      }
      return makeDeferredWindowProxy();
    };
  } catch (e) {}

  // 3. 全网通用：底层强制内联播放（Inline）、iOS 原生全屏弹窗屏蔽与隐藏/Shadow DOM 媒体登记
  try {
    type WeakRefLike<T extends object> = { deref(): T | undefined };
    type WeakRefCtor = new <T extends object>(target: T) => WeakRefLike<T>;
    var WeakRefImpl = (window as unknown as { WeakRef?: WeakRefCtor }).WeakRef;
    var trackedVideoSet = new WeakSet<HTMLVideoElement>();
    var trackedVideoRefs: Array<WeakRefLike<HTMLVideoElement> | HTMLVideoElement> = [];
    var MAX_FALLBACK_TRACKED = 32;

    function derefItem<T extends object>(entry: WeakRefLike<T> | T): T | undefined {
      if (WeakRefImpl && entry && typeof (entry as WeakRefLike<T>).deref === 'function') {
        return (entry as WeakRefLike<T>).deref();
      }
      return entry as T;
    }

    function trackVideo(el: unknown) {
      if (!el || typeof el !== 'object') return;
      var v = el as HTMLVideoElement;
      var tag = typeof v.tagName === 'string' ? v.tagName.toUpperCase() : '';
      if (tag !== 'VIDEO' && tag !== 'BWP-VIDEO') return;
      if (trackedVideoSet.has(v)) return;
      trackedVideoSet.add(v);
      if (WeakRefImpl) {
        if (trackedVideoRefs.length >= 64) {
          trackedVideoRefs = trackedVideoRefs.filter(function(r) { return Boolean(derefItem(r)); });
        }
        trackedVideoRefs.push(new WeakRefImpl(v));
      } else {
        if (trackedVideoRefs.length >= MAX_FALLBACK_TRACKED) {
          trackedVideoRefs = trackedVideoRefs.filter(function(item) {
            var node = item as HTMLVideoElement;
            if (node.isConnected || !node.paused) return true;
            trackedVideoSet.delete(node);
            return false;
          });
          if (trackedVideoRefs.length >= MAX_FALLBACK_TRACKED) {
            trackedVideoSet.delete(trackedVideoRefs.shift() as HTMLVideoElement);
          }
        }
        trackedVideoRefs.push(v);
      }
    }

    // Index newly inserted media, including parsed markup, without retaining or
    // publishing the page's closed roots. No root walk on playback heartbeats.
    function indexShadowChanges(records: MutationRecord[]) {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType !== 1) continue;
          const el = node as Element;
          trackVideo(el);
          if (el.firstElementChild) el.querySelectorAll('video,bwp-video').forEach(trackVideo);
        }
      }
    }
    var shadowObserver: MutationObserver | undefined;
    window.__yiqikanMediaTracker = {
      getVideos: function() {
        // A synchronous lookup may run before the observer microtask.
        if (shadowObserver) indexShadowChanges(shadowObserver.takeRecords());
        var alive: HTMLVideoElement[] = [];
        var next: Array<WeakRefLike<HTMLVideoElement> | HTMLVideoElement> = [];
        for (var i = 0; i < trackedVideoRefs.length; i++) {
          var v = derefItem(trackedVideoRefs[i]);
          if (v) {
            alive.push(v);
            next.push(trackedVideoRefs[i]);
          }
        }
        trackedVideoRefs = next;
        return alive;
      },
    };

    try {
      if (typeof MutationObserver === 'function' && typeof Element.prototype.attachShadow === 'function') {
        shadowObserver = new MutationObserver(indexShadowChanges);
        var origAttachShadow = Element.prototype.attachShadow;
        Element.prototype.attachShadow = function(init: ShadowRootInit) {
          var root = origAttachShadow.call(this, init);
          try { shadowObserver?.observe(root, { childList: true, subtree: true }); } catch (_) {}
          return root;
        };
      }
    } catch (_) {}

    function makeInline(v: HTMLVideoElement | null) {
      if (!v || !v.setAttribute) return;
      try {
        if (!v.hasAttribute('playsinline')) v.setAttribute('playsinline', 'true');
        if (!v.hasAttribute('webkit-playsinline')) v.setAttribute('webkit-playsinline', 'true');
        if (!v.hasAttribute('x5-playsinline')) v.setAttribute('x5-playsinline', 'true');
        if (!v.hasAttribute('x5-video-player-type')) v.setAttribute('x5-video-player-type', 'h5');
        v.playsInline = true;
        if ('webkitPlaysInline' in v) v.webkitPlaysInline = true;
      } catch(e) {}
    }

    // A. 拦截 document.createElement：动态创建的 video/bwp-video 元素在生成时即被注入 playsinline 并登记
    var origCreateElement = Document.prototype.createElement;
    Document.prototype.createElement = function(tagName: string, options?: ElementCreationOptions) {
      var el = origCreateElement.call(this, tagName, options);
      if (el && typeof tagName === 'string') {
        var lower = tagName.toLowerCase();
        if (lower === 'video' || lower === 'bwp-video') {
          makeInline(el as HTMLVideoElement);
          trackVideo(el);
        }
      }
      return el;
    };

    // B. Hook HTMLMediaElement & HTMLVideoElement 原型链
    if (window.HTMLMediaElement && HTMLMediaElement.prototype) {
      var origMediaPlay = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function() {
        if (this && (this.tagName === 'VIDEO' || this.tagName === 'BWP-VIDEO')) {
          makeInline(this as HTMLVideoElement);
          trackVideo(this);
        }
        return Reflect.apply(origMediaPlay, this, arguments);
      };
      if (typeof HTMLMediaElement.prototype.load === 'function') {
        var origMediaLoad = HTMLMediaElement.prototype.load;
        HTMLMediaElement.prototype.load = function() {
          if (this && (this.tagName === 'VIDEO' || this.tagName === 'BWP-VIDEO')) {
            makeInline(this as HTMLVideoElement);
            trackVideo(this);
          }
          return Reflect.apply(origMediaLoad, this, arguments);
        };
      }
    }

    if (window.HTMLVideoElement && HTMLVideoElement.prototype) {
      var videoProto = HTMLVideoElement.prototype;

      // 兜底防御 HTMLVideoElement 自身定义的 play
      if (videoProto.play && videoProto.play !== HTMLMediaElement.prototype.play) {
        var origVideoPlay = videoProto.play;
        videoProto.play = function() {
          makeInline(this as HTMLVideoElement);
          trackVideo(this);
          return Reflect.apply(origVideoPlay, this, arguments);
        };
      }

      // 彻底阻断 iOS 原生 webkitEnterFullscreen 弹窗（防止唤起 QuickTime/AVPlayer 破坏房间同步与覆盖层）
      videoProto.webkitEnterFullscreen = function() {
        makeInline(this as HTMLVideoElement);
        // 仅在真实手势（点击播放器全屏按钮）1200ms 内，才将意图传给 App 进入自定义横屏影院全屏
        // 网页脚本若在加载、自动播放时未经手势静默调用，直接静默忽略
        var touchTime = window.__lastUserTouchTime || 0;
        if (Date.now() - touchTime < 1200) {
          postMsg({ type: 'REQUEST_FULLSCREEN' });
        }
        return Promise.resolve();
      };

      videoProto.webkitExitFullscreen = function() {
        var touchTime = window.__lastUserTouchTime || 0;
        if (Date.now() - touchTime < 1200) {
          postMsg({ type: 'EXIT_FULLSCREEN' });
        }
        return Promise.resolve();
      };

      try {
        Object.defineProperty(videoProto, 'webkitSupportsFullscreen', {
          get: function() { return true; },
          configurable: true
        });
      } catch(e) {}
    }

    // C. 拦截标准的 Element.prototype.requestFullscreen（适配各大现代 Web 播放器全屏按钮）
    var handleFullscreenRequest = function(this: HTMLVideoElement) {
      if (this && this.tagName && (this.tagName === 'VIDEO' || this.tagName === 'BWP-VIDEO' || (this.querySelector && this.querySelector<HTMLVideoElement>('video, bwp-video')))) {
        makeInline(this.tagName === 'VIDEO' ? this : this.querySelector<HTMLVideoElement>('video, bwp-video'));
      }
      var touchTime = window.__lastUserTouchTime || 0;
      if (Date.now() - touchTime < 1200) {
        postMsg({ type: 'REQUEST_FULLSCREEN' });
      }
      return Promise.resolve();
    };

    if (window.Element && Element.prototype) {
      if (typeof Element.prototype.requestFullscreen === 'function') {
        Element.prototype.requestFullscreen = handleFullscreenRequest;
      }
      if (typeof Element.prototype.webkitRequestFullscreen === 'function') {
        Element.prototype.webkitRequestFullscreen = handleFullscreenRequest;
      }
    }

    // D. 拦截 document.exitFullscreen
    var handleExitFullscreen = function() {
      var touchTime = window.__lastUserTouchTime || 0;
      if (Date.now() - touchTime < 1200) {
        postMsg({ type: 'EXIT_FULLSCREEN' });
      }
      return Promise.resolve();
    };
    document.exitFullscreen = handleExitFullscreen;
    if ('webkitExitFullscreen' in document) {
      document.webkitExitFullscreen = handleExitFullscreen;
    }

    // E. 伪造标准全屏能力支持，确保各大网站播放器 UI 上正常亮起全屏按钮
    try {
      Object.defineProperty(document, 'fullscreenEnabled', { get: function() { return true; }, configurable: true });
      Object.defineProperty(document, 'webkitFullscreenEnabled', { get: function() { return true; }, configurable: true });
    } catch(e) {}

    // F. Early MutationObserver：在 HTML 流式解析的第一毫秒为进入 DOM 的视频标签注入 playsinline，
    // 在命中规则表 pageCleanup 的站点上第一时间注入隐藏样式避免首屏广告闪烁，
    // 并在命中规则表 viewport 解锁的站点（如爱奇艺、芒果、腾讯）上，第一时间改写 user-scalable=0 的 viewport meta，
    // 防止 iOS WKWebView 在初始解析时把最大缩放倍数锁死为 1.0。
    var earlyPageCleanupCss: string | null = null;
    try {
      if (window === window.top && window.__yiqikanSiteRules && window.__yiqikanSiteRules.pageCleanup) {
        var pcRes = window.__yiqikanSiteRules.pageCleanup();
        if (pcRes && pcRes.status === 'applied' && pcRes.value && Array.isArray(pcRes.value.hideSelectors) && pcRes.value.hideSelectors.length) {
          earlyPageCleanupCss = pcRes.value.hideSelectors
            .map(function(sel) {
              return sel + ' { display: none !important; visibility: hidden !important; pointer-events: none !important; }';
            })
            .join('\n');
          if (pcRes.value.unlockScroll) {
            earlyPageCleanupCss += '\nhtml, body { overflow-y: auto !important; }';
          }
        }
      }
    } catch (_) {}

    function ensureEarlyPageCleanupStyle() {
      if (!earlyPageCleanupCss) return;
      try {
        var styleId = '__yiqikan_ruled_page_cleanup_style';
        var existing = document.getElementById(styleId);
        if (existing) {
          if (existing.textContent !== earlyPageCleanupCss) existing.textContent = earlyPageCleanupCss;
          return;
        }
        var host = document.head || document.documentElement;
        if (host) {
          var st = document.createElement('style');
          st.id = styleId;
          st.textContent = earlyPageCleanupCss;
          host.appendChild(st);
        }
      } catch (_) {}
    }

    if (earlyPageCleanupCss) ensureEarlyPageCleanupStyle();

    var earlyViewportContent: string | null = null;
    try {
      if (window === window.top && window.__yiqikanSiteRules && window.__yiqikanSiteRules.viewport) {
        var vpRes = window.__yiqikanSiteRules.viewport();
        if (vpRes && vpRes.status === 'applied' && vpRes.value) {
          earlyViewportContent = 'width=' + vpRes.value.minWidth + (vpRes.value.allowZoom ? ', user-scalable=yes, minimum-scale=0.2, maximum-scale=5.0' : '');
        }
      }
    } catch (_) {}

    function enforceEarlyViewport(metaNode: Element | null) {
      if (!earlyViewportContent || !metaNode || metaNode.tagName !== 'META') return;
      var name = metaNode.getAttribute('name');
      if (!name || name.toLowerCase() !== 'viewport') return;
      if (metaNode.getAttribute('content') !== earlyViewportContent) {
        metaNode.setAttribute('content', earlyViewportContent);
      }
    }

    if (earlyViewportContent) {
      try {
        var existingMetas = document.querySelectorAll('meta[name="viewport"], meta[name="VIEWPORT"]');
        for (var em = 0; em < existingMetas.length; em++) enforceEarlyViewport(existingMetas[em]);
      } catch (_) {}
    }

    var earlyObserver = new MutationObserver(function(mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var added = mutations[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          var node = added[j] as Element;
          if (node && node.nodeType === 1) {
            if (earlyPageCleanupCss && (node.tagName === 'HEAD' || node.tagName === 'BODY')) {
              ensureEarlyPageCleanupStyle();
            }
            if (earlyViewportContent && node.tagName === 'META') {
              enforceEarlyViewport(node);
            }
            if (node.tagName === 'VIDEO' || node.tagName === 'BWP-VIDEO') {
              makeInline(node as HTMLVideoElement);
            } else if (node.querySelectorAll) {
              if (earlyViewportContent && node.tagName === 'HEAD') {
                var headMetas = node.querySelectorAll('meta[name="viewport"], meta[name="VIEWPORT"]');
                for (var hm = 0; hm < headMetas.length; hm++) enforceEarlyViewport(headMetas[hm]);
              }
              var vids = node.querySelectorAll<HTMLVideoElement>('video, bwp-video');
              for (var k = 0; k < vids.length; k++) {
                makeInline(vids[k]);
              }
            }
          }
        }
      }
    });
    earlyObserver.observe(document, { childList: true, subtree: true });
  } catch (e) {}
})();
true;
