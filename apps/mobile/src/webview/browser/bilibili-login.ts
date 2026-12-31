import type { NativeMessage } from '../contracts';
import { findBestPlayerInFrame } from './players';

const LOGIN_STYLE_ID = '__yiqikan_bili_login_mobile_style';
const MODAL_SELECTORS = [
  '.bili-mini-mask',
  '.bili-mini-login-wrapper',
  '.bili-mini-login',
];
const CLOSE_SELECTORS = [
  '.bili-mini-close-icon',
  '.bili-mini-mask .close',
  '.bili-mini-login-wrapper .close',
  '.bili-mini-login .close',
];
const LOGIN_TRIGGER_SELECTORS = [
  '.header-login-entry',
  '.header-login-entry span',
  '.go-login-btn',
  '.bili-header__bar .header-login-entry',
  '.bpx-player-toast-login',
  '.bpx-player-toast-login-btn',
  '.login-tip .login-btn',
];

function isBilibiliHost(): boolean {
  try {
    var host = (window.location.hostname || '').toLowerCase();
    return (
      host === 'bilibili.com'
      || host === 'www.bilibili.com'
      || host === 'm.bilibili.com'
      || host === 'passport.bilibili.com'
    );
  } catch (_) {
    return false;
  }
}

function isPassportLoginPage(): boolean {
  try {
    var host = (window.location.hostname || '').toLowerCase();
    var path = (window.location.pathname || '').toLowerCase();
    return host === 'passport.bilibili.com' && path.indexOf('/login') !== -1;
  } catch (_) {
    return false;
  }
}

function isBilibiliVideoPath(): boolean {
  try {
    var host = (window.location.hostname || '').toLowerCase();
    if (host === 'passport.bilibili.com') return false;
    var path = window.location.pathname || '';
    return (
      path.indexOf('/video/') === 0
      || path.indexOf('/bangumi/play/') === 0
      || path.indexOf('/list/') === 0
      || path.indexOf('/cheese/play/') === 0
    );
  } catch (_) {
    return false;
  }
}

function isVisibleElement(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement) || !el.isConnected) return false;
  try {
    var style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
    var rect = el.getBoundingClientRect();
    return rect.width >= 100 && rect.height >= 100;
  } catch (_) {
    return false;
  }
}

function findLoginModal(): HTMLElement | null {
  if (isPassportLoginPage()) {
    return document.body || document.documentElement;
  }
  for (var i = 0; i < MODAL_SELECTORS.length; i++) {
    var nodes = document.querySelectorAll(MODAL_SELECTORS[i]);
    for (var j = 0; j < nodes.length; j++) {
      if (isVisibleElement(nodes[j])) return nodes[j] as HTMLElement;
    }
  }
  return null;
}

function isBilibiliLoggedIn(): boolean {
  // Authoritative check: Bilibili sets non-HttpOnly DedeUserID cookie on login.
  // Never match generic `.bili-avatar` because UP主 / comment avatars exist on video pages even when logged out.
  try {
    if (typeof document.cookie === 'string' && /(?:^|;\s*)DedeUserID=\d+/.test(document.cookie)) {
      return true;
    }
  } catch (_) {}
  try {
    var header = document.querySelector('#biliMainHeader, .bili-header');
    if (header) {
      var hasLoginBtn = Boolean(header.querySelector('.header-login-entry, .go-login-btn'));
      if (hasLoginBtn) return false;
      var userSpaceLinks = header.querySelectorAll<HTMLAnchorElement>('a[href*="space.bilibili.com/"]');
      for (var i = 0; i < userSpaceLinks.length; i++) {
        if (/space\.bilibili\.com\/\d+/.test(userSpaceLinks[i].href)) return true;
      }
    }
  } catch (_) {}
  return false;
}

function isSquareQrCandidate(el: Element): el is HTMLCanvasElement | HTMLImageElement {
  if (!(el instanceof HTMLElement)) return false;
  var rect = el.getBoundingClientRect();
  if (rect.width < 96 || rect.height < 96 || rect.width > 420 || rect.height > 420) return false;
  if (Math.abs(rect.width - rect.height) > 36) return false;
  if (el instanceof HTMLCanvasElement) return true;
  if (el instanceof HTMLImageElement && el.complete && el.naturalWidth >= 96) {
    if (el.src && el.src.indexOf('data:image/') === 0) return true;
    if (el.closest('.login-scan-box, .qrcode-img, .login-scan-wp, .bili-mini-login, .qrcode-con')) return true;
  }
  return false;
}

function findQrElement(root: ParentNode): HTMLCanvasElement | HTMLImageElement | null {
  var selectors = [
    '.login-scan-box canvas',
    '.qrcode-img canvas',
    '.login-scan-wp canvas',
    '.bili-mini-login canvas',
    '.login-scan-box img',
    '.qrcode-img img',
    '.login-scan-wp img',
    'img[src^="data:image/"]',
    'canvas',
  ];
  for (var i = 0; i < selectors.length; i++) {
    var nodes = root.querySelectorAll(selectors[i]);
    for (var j = 0; j < nodes.length; j++) {
      var candidate = nodes[j];
      if (isSquareQrCandidate(candidate)) return candidate;
    }
  }
  return null;
}

function exportQrPngDataUrl(el: HTMLCanvasElement | HTMLImageElement): string | null {
  try {
    var size = 480;
    var pad = 36;
    var out = document.createElement('canvas');
    out.width = size;
    out.height = size;
    var ctx = out.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(el, pad, pad, size - pad * 2, size - pad * 2);
    return out.toDataURL('image/png');
  } catch (_) {
    if (el instanceof HTMLImageElement && typeof el.src === 'string' && el.src.indexOf('data:image/png;base64,') === 0) {
      return el.src;
    }
    if (el instanceof HTMLCanvasElement) {
      try {
        return el.toDataURL('image/png');
      } catch (_) {}
    }
    return null;
  }
}

function applyMobileLoginStyle(enable: boolean) {
  try {
    var existing = document.getElementById(LOGIN_STYLE_ID);
    if (!enable || isPassportLoginPage()) {
      if (existing) existing.remove();
      return;
    }
    var css = [
      '.bili-mini-mask { z-index: 2147483640 !important; background: rgba(0,0,0,0.72) !important; display: flex !important; align-items: center !important; justify-content: center !important; }',
      '.bili-mini-login-wrapper, .bili-mini-login { position: fixed !important; left: 50% !important; top: 46% !important; transform: translate(-50%, -50%) scale(1.18) !important; transform-origin: center center !important; max-width: 94vw !important; z-index: 2147483641 !important; }',
      '.geetest_popup_box, .geetest_panel_box, .geetest_holder { z-index: 2147483645 !important; }',
    ].join('\n');
    if (existing) {
      if (existing.textContent !== css) existing.textContent = css;
      return;
    }
    var host = document.head || document.documentElement;
    if (!host) return;
    var style = document.createElement('style');
    style.id = LOGIN_STYLE_ID;
    style.textContent = css;
    host.appendChild(style);
  } catch (_) {}
}

function dispatchTrustedLikeClick(el: HTMLElement) {
  try {
    el.click();
  } catch (_) {}
  try {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
  } catch (_) {}
}

function clickElementByText(root: ParentNode, pattern: RegExp): boolean {
  try {
    var candidates = root.querySelectorAll('div, span, button, a, li');
    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      if (!(el instanceof HTMLElement)) continue;
      if (el.childElementCount > 2) continue;
      var txt = (el.textContent || '').trim();
      if (txt && pattern.test(txt)) {
        dispatchTrustedLikeClick(el);
        return true;
      }
    }
  } catch (_) {}
  return false;
}

function findPhoneInput(root: ParentNode): HTMLInputElement | null {
  var selectors = [
    'input[placeholder*="手机号"]',
    'input[type="tel"]',
    'input[autocomplete="tel"]',
  ];
  for (var i = 0; i < selectors.length; i++) {
    var nodes = root.querySelectorAll(selectors[i]);
    for (var j = 0; j < nodes.length; j++) {
      var el = nodes[j];
      if (!(el instanceof HTMLInputElement) || !el.isConnected) continue;
      var rect = el.getBoundingClientRect();
      if (rect.width >= 60 && rect.height >= 12) return el;
    }
  }
  return null;
}

function centerElementInViewport(el: Element | null, verticalRatio = 0.38) {
  if (!el || !(el instanceof HTMLElement) || !el.isConnected) return;
  try {
    var rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    var vv = window.visualViewport;
    var vpW = (vv && vv.width) || window.innerWidth || document.documentElement.clientWidth || 390;
    var vpH = (vv && vv.height) || window.innerHeight || document.documentElement.clientHeight || 700;

    if (isPassportLoginPage()) {
      var curX = window.scrollX || window.pageXOffset || 0;
      var curY = window.scrollY || window.pageYOffset || 0;
      var targetLeft = Math.max(0, curX + rect.left + rect.width / 2 - vpW / 2);
      var targetTop = Math.max(0, curY + rect.top + rect.height / 2 - vpH * verticalRatio);
      try {
        window.scrollTo({ left: Math.round(targetLeft), top: Math.round(targetTop), behavior: 'smooth' });
      } catch (_) {
        window.scrollTo(Math.round(targetLeft), Math.round(targetTop));
      }
      return;
    }

    var modal = findLoginModal();
    if (modal && modal !== document.body && modal !== document.documentElement) {
      var panel = (modal.matches('.bili-mini-login-wrapper, .bili-mini-login')
        ? modal
        : modal.querySelector('.bili-mini-login-wrapper, .bili-mini-login')) as HTMLElement | null;
      if (panel) {
        var panelRect = panel.getBoundingClientRect();
        var overflowsViewport =
          panelRect.width > vpW * 0.96
          || panel.scrollWidth > vpW * 0.96
          || rect.left < 8
          || rect.right > vpW - 8;
        if (overflowsViewport) {
          var targetCenterX = rect.left + rect.width / 2;
          var deltaX = vpW / 2 - targetCenterX;
          var currentOffset = Number(panel.getAttribute('data-yk-pan-x') || '0') || 0;
          var maxPan = Math.max(vpW, 420);
          var nextOffset = Math.max(-maxPan, Math.min(maxPan, Math.round(currentOffset + deltaX)));
          panel.setAttribute('data-yk-pan-x', String(nextOffset));
          panel.style.setProperty('transition', 'transform 240ms ease', 'important');
          panel.style.setProperty('transform', 'translate(calc(-50% + ' + nextOffset + 'px), -50%) scale(1.06)', 'important');
          return;
        }
      }
    }

    if (typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
    }
  } catch (_) {}
}

export function installBilibiliLoginBridge(
  sendMessage: (msg: NativeMessage) => void,
  withSuppressedControlsClick: (fn: () => void) => void,
) {
  if (window !== window.top || !isBilibiliHost()) return;

  var lastSnapshot = '';
  var checkTimer: ReturnType<typeof setTimeout> | null = null;
  var smsFocusTimer: ReturnType<typeof setTimeout> | null = null;
  var autoFocusedQr = false;

  function focusQrInView(modal: HTMLElement) {
    var qrEl = findQrElement(modal);
    if (!qrEl) return false;
    var qrContainer = qrEl.closest('.login-scan-box, .qrcode-con, .qrcode-img, .login-scan-wp') || qrEl;
    centerElementInViewport(qrContainer, 0.38);
    return true;
  }

  function focusSmsInputInView(modal: HTMLElement): boolean {
    var input = findPhoneInput(modal);
    if (!input) return false;
    var formBox = input.closest('.tab__form, form, .login-sms-wp, .form__box') || input;
    centerElementInViewport(formBox, 0.28);
    setTimeout(function() {
      if (!input || !input.isConnected) return;
      try {
        input.focus({ preventScroll: true });
      } catch (_) {
        try { input.focus(); } catch (_) {}
      }
      try { input.click(); } catch (_) {}
    }, 260);
    return true;
  }

  function scheduleSmsInputFocus() {
    autoFocusedQr = true;
    if (smsFocusTimer !== null) clearTimeout(smsFocusTimer);
    smsFocusTimer = setTimeout(function() {
      smsFocusTimer = null;
      var targetModal = findLoginModal();
      if (!targetModal) return;
      if (!focusSmsInputInView(targetModal)) {
        setTimeout(function() {
          var retryModal = findLoginModal();
          if (retryModal) focusSmsInputInView(retryModal);
          reportState(true);
        }, 260);
      }
      reportState(true);
    }, 160);
  }

  function reportState(force = false) {
    if (!isBilibiliHost()) return;
    var modal = findLoginModal();
    var modalVisible = Boolean(modal);
    var loggedIn = isBilibiliLoggedIn();
    var qrEl = modal ? findQrElement(modal) : null;
    var hasQr = Boolean(qrEl);
    var onVideoPage = isBilibiliVideoPath();

    if (modalVisible) {
      applyMobileLoginStyle(true);
      if (hasQr && !autoFocusedQr && modal) {
        autoFocusedQr = true;
        var currentModal = modal;
        var triggeredAt = Date.now();
        setTimeout(function() { focusQrInView(currentModal); }, 120);
        setTimeout(function() {
          var lastTouch = window.__lastUserTouchTime || 0;
          if (lastTouch > triggeredAt) return;
          if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
          var settledModal = findLoginModal();
          if (settledModal) focusQrInView(settledModal);
        }, 620);
      }
    } else {
      autoFocusedQr = false;
      applyMobileLoginStyle(false);
    }

    var key = `${modalVisible ? 1 : 0}|${loggedIn ? 1 : 0}|${hasQr ? 1 : 0}|${onVideoPage ? 1 : 0}`;
    if (!force && key === lastSnapshot) return;
    lastSnapshot = key;
    sendMessage({
      type: 'BILIBILI_LOGIN_STATE',
      modalVisible: modalVisible,
      loggedIn: loggedIn,
      hasQr: hasQr,
      onVideoPage: onVideoPage,
    });
  }

  function scheduleReport() {
    if (checkTimer !== null) return;
    checkTimer = setTimeout(function() {
      checkTimer = null;
      reportState(false);
    }, 220);
  }

  window.__yiqikanBiliLogin = {
    openLogin: function() {
      if (isPassportLoginPage()) {
        var passportModal = findLoginModal();
        if (passportModal && (!document.activeElement || document.activeElement.tagName !== 'INPUT')) {
          focusQrInView(passportModal);
        }
        reportState(true);
        return;
      }
      var modal = findLoginModal();
      if (!modal) {
        var clicked = false;
        for (var i = 0; i < LOGIN_TRIGGER_SELECTORS.length; i++) {
          const trigger = document.querySelector(LOGIN_TRIGGER_SELECTORS[i]);
          if (trigger instanceof HTMLElement) {
            withSuppressedControlsClick(function() { dispatchTrustedLikeClick(trigger); });
            clicked = true;
            break;
          }
        }
        if (!clicked) {
          const header = document.querySelector('#biliMainHeader, .bili-header, .bili-header__bar');
          if (header) {
            withSuppressedControlsClick(function() {
              clicked = clickElementByText(header, /^登录$/);
            });
          }
        }
      }
      applyMobileLoginStyle(true);
      setTimeout(function() { reportState(true); }, 300);
      // Fallback: if Bilibili's in-page login dialog didn't mount (e.g. header not hydrated),
      // navigate to official passport.bilibili.com/login with gourl returning to this exact video.
      setTimeout(function() {
        if (!isPassportLoginPage() && !findLoginModal() && !isBilibiliLoggedIn()) {
          var target = 'https://passport.bilibili.com/login?gourl=' + encodeURIComponent(window.location.href);
          window.location.href = target;
          return;
        }
        reportState(true);
      }, 750);
    },
    dismissAndResume: function() {
      applyMobileLoginStyle(false);
      var closed = false;
      for (var i = 0; i < CLOSE_SELECTORS.length; i++) {
        const btn = document.querySelector(CLOSE_SELECTORS[i]);
        if (btn instanceof HTMLElement && btn.isConnected) {
          withSuppressedControlsClick(function() { btn.click(); });
          closed = true;
          break;
        }
      }
      if (!closed) {
        var modal = findLoginModal();
        if (modal && !isPassportLoginPage()) {
          modal.style.setProperty('display', 'none', 'important');
        }
      }
      try {
        if (document.body) document.body.style.overflow = '';
        if (document.documentElement) document.documentElement.style.overflow = '';
      } catch (_) {}

      setTimeout(function() {
        var player = findBestPlayerInFrame();
        if (player && player.paused) {
          try {
            if (window.__isHost === false) {
              sendMessage({ type: 'REQUEST_RESYNC' });
            } else {
              void Promise.resolve(player.play()).catch(function() {});
            }
          } catch (_) {}
        }
        reportState(true);
      }, 150);
    },
    switchToSms: function() {
      autoFocusedQr = true;
      const activateSms = function(targetModal: HTMLElement) {
        withSuppressedControlsClick(function() {
          clickElementByText(targetModal, /^短信登录$/);
        });
        scheduleSmsInputFocus();
      };
      const modal = findLoginModal();
      if (!modal) {
        window.__yiqikanBiliLogin?.openLogin();
        setTimeout(function() {
          const opened = findLoginModal();
          if (opened) activateSms(opened);
        }, 450);
        return;
      }
      activateSms(modal);
    },
    captureQr: function(requestId: string) {
      var attemptCapture = function(retriesLeft: number) {
        const modal = findLoginModal();
        if (!modal) {
          sendMessage({ type: 'BILIBILI_QR_IMAGE', requestId: requestId, error: '未检测到 B 站登录二维码，请先打开登录弹窗' });
          return;
        }
        var qrEl = findQrElement(modal);
        if (!qrEl && retriesLeft > 0) {
          withSuppressedControlsClick(function() {
            clickElementByText(modal, /扫码登录|点击刷新|重新获取/);
          });
          setTimeout(function() { attemptCapture(retriesLeft - 1); }, 350);
          return;
        }
        if (!qrEl) {
          sendMessage({ type: 'BILIBILI_QR_IMAGE', requestId: requestId, error: '二维码正在加载，请稍候 1 秒重试' });
          return;
        }
        var qrRect = qrEl.getBoundingClientRect();
        var vpW = window.innerWidth || document.documentElement.clientWidth || 390;
        if (qrRect.left < 0 || qrRect.right > vpW) {
          focusQrInView(modal);
        }
        var dataUrl = exportQrPngDataUrl(qrEl);
        if (!dataUrl) {
          sendMessage({ type: 'BILIBILI_QR_IMAGE', requestId: requestId, error: '无法读取二维码图片，请使用短信登录或手动截屏' });
          return;
        }
        sendMessage({ type: 'BILIBILI_QR_IMAGE', requestId: requestId, dataUrl: dataUrl });
      };
      attemptCapture(2);
    },
    refreshState: function() {
      reportState(true);
    },
  };

  document.addEventListener('click', function(ev) {
    try {
      var target = ev.target;
      if (!(target instanceof HTMLElement)) return;
      var modal = findLoginModal();
      if (!modal || !modal.contains(target)) return;
      var clickable = target.closest('div, span, button, a, li');
      if (!(clickable instanceof HTMLElement) || clickable.childElementCount > 2) return;
      var txt = (clickable.textContent || '').trim();
      if (/^短信登录$/.test(txt)) {
        scheduleSmsInputFocus();
      } else if (/^(扫码登录|二维码登录)$/.test(txt)) {
        setTimeout(function() {
          var current = findLoginModal();
          if (current) focusQrInView(current);
        }, 160);
      }
    } catch (_) {}
  }, true);

  if (document.documentElement) {
    var obs = new MutationObserver(scheduleReport);
    obs.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'hidden'],
    });
  }
  setInterval(function() { reportState(false); }, 1500);
  setTimeout(function() { reportState(true); }, 600);
}
