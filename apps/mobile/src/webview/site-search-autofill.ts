import { isKanjuSearchUrl } from '@yiqikan/shared/site-search';

export interface PendingSiteSearch {
  id: number;
  query: string;
  siteUrl: string;
}

export const SITE_SEARCH_AUTOFILL_TIMEOUT_MS = 18000;

export function matchesPendingSiteSearchUrl(task: PendingSiteSearch | null | undefined, url: string | null | undefined): boolean {
  if (!task || !url) return false;
  if (isKanjuSearchUrl(task.siteUrl)) {
    return isKanjuSearchUrl(url);
  }
  return false;
}

/**
 * Generates an idempotent top-frame script that fills the Kanju AI search composer
 * with `task.query` and submits it once the input becomes visible and interactive.
 */
export function siteSearchAutofillScript(task: PendingSiteSearch): string {
  return `(function () {
    if (window !== window.top) return;
    var host = (location.hostname || '').toLowerCase();
    var isKanju = host === 'kanju.ai' || host === 'www.kanju.ai' || /^kanju\\d{1,6}\\.com$/.test(host);
    if (!isKanju) return;
    if (window.__yiqikanSiteSearchTaskId === ${task.id}) return;
    var query = ${JSON.stringify(task.query)};
    if (!query) return;
    var startedAt = Date.now();
    var submitted = false;
    var filled = false;
    var submitAttempts = 0;

    function findInput() {
      var el = document.querySelector('textarea[aria-label="影视搜索输入"]')
        || document.querySelector('textarea.movie-composer-text-input');
      if (!el || el.disabled || el.readOnly) return null;
      if (!el.getClientRects || !el.getClientRects().length) return null;
      try {
        if (getComputedStyle(el).visibility !== 'visible') return null;
      } catch (e) {}
      return el;
    }

    function dismissBlockers() {
      try {
        var closeBtn = document.querySelector('button[aria-label="关闭回家地址提醒"]');
        if (closeBtn) closeBtn.click();
        var buttons = document.querySelectorAll('button');
        for (var i = 0; i < buttons.length; i++) {
          var text = (buttons[i].innerText || '').trim();
          if (text === '我知道了') {
            buttons[i].click();
            break;
          }
        }
      } catch (e) {}
    }

    function setTextareaValue(el, value) {
      try {
        var proto = window.HTMLTextAreaElement && window.HTMLTextAreaElement.prototype;
        var descriptor = proto && Object.getOwnPropertyDescriptor(proto, 'value');
        if (descriptor && typeof descriptor.set === 'function') {
          descriptor.set.call(el, value);
        } else {
          el.value = value;
        }
      } catch (e) {
        el.value = value;
      }
      try { el.focus(); } catch (e) {}
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function finish() {
      if (submitted) return;
      submitted = true;
      window.__yiqikanSiteSearchTaskId = ${task.id};
      clearInterval(poll);
      try {
        window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({
          type: 'SITE_SEARCH_SUBMITTED',
          taskId: ${task.id},
          pageUrl: location.href,
        }));
      } catch (e) {}
    }

    var poll = setInterval(function () {
      if (submitted || window.__yiqikanSiteSearchTaskId === ${task.id}) {
        clearInterval(poll);
        return;
      }
      if (Date.now() - startedAt >= ${SITE_SEARCH_AUTOFILL_TIMEOUT_MS}) {
        clearInterval(poll);
        return;
      }
      var input = findInput();
      if (!input) return;

      if (!filled || input.value !== query) {
        dismissBlockers();
        setTextareaValue(input, query);
        filled = true;
        return;
      }

      var form = input.closest ? input.closest('form') : null;
      var submitBtn = form ? form.querySelector('button[type="submit"]') : null;
      if (submitBtn && !submitBtn.disabled) {
        submitBtn.click();
        finish();
        return;
      }

      submitAttempts++;
      if (submitAttempts >= 12) {
        try {
          input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
        } catch (e) {}
        finish();
      }
    }, 150);
  })(); true;`;
}
