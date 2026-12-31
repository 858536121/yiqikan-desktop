import {
  AI_MOVIE_SEARCH_AUTOFILL_PRESET,
  isKanjuSearchUrl,
  isSoujuSearchUrl,
  matchesSiteSearchAutofillHost,
  type SiteSearchAutofill,
  type SiteSearchNumericHost,
} from '@yiqikan/shared/site-search';

export interface PendingSiteSearch {
  id: number;
  query: string;
  siteUrl: string;
  autofill?: SiteSearchAutofill;
}

export const SITE_SEARCH_AUTOFILL_TIMEOUT_MS = 18000;

export function matchesPendingSiteSearchUrl(task: PendingSiteSearch | null | undefined, url: string | null | undefined): boolean {
  if (!task || !url) return false;
  return matchesSiteSearchAutofillHost(task.siteUrl, url, task.autofill);
}

function resolveAllowedHosts(task: PendingSiteSearch, config: SiteSearchAutofill): {
  hosts: string[];
  allowKanjuNumeric: boolean;
  numericHosts: SiteSearchNumericHost[];
} {
  const hosts = new Set<string>();
  try {
    const parsed = new URL(task.siteUrl);
    if (parsed.hostname) hosts.add(parsed.hostname.toLowerCase().replace(/^www\./, ''));
  } catch { /* ignore */ }
  const allowKanjuNumeric = isKanjuSearchUrl(task.siteUrl);
  const numericHosts: SiteSearchNumericHost[] = [];
  if (allowKanjuNumeric) {
    hosts.add('kanju.ai');
    numericHosts.push({ prefix: 'kanju', suffix: 'com', minDigits: 1, maxDigits: 6 });
  }
  if (isSoujuSearchUrl(task.siteUrl)) {
    hosts.add('souju.ai');
    hosts.add('bpz8.com');
  }
  if (config.allowedHosts) {
    for (const h of config.allowedHosts) {
      const clean = h.trim().toLowerCase().replace(/^www\./, '');
      if (clean) hosts.add(clean);
    }
  }
  if (config.allowedNumericHosts) {
    for (const p of config.allowedNumericHosts) {
      if (!numericHosts.some(x => x.prefix === p.prefix && x.suffix === p.suffix && x.minDigits === p.minDigits && x.maxDigits === p.maxDigits)) {
        numericHosts.push(p);
      }
    }
  }
  return { hosts: Array.from(hosts), allowKanjuNumeric, numericHosts: numericHosts.slice(0, 4) };
}

/**
 * Generates an idempotent top-frame script that fills a site's search input/textarea
 * with `task.query` and submits it once the input becomes visible and interactive.
 */
export function siteSearchAutofillScript(task: PendingSiteSearch): string {
  const config = task.autofill ?? AI_MOVIE_SEARCH_AUTOFILL_PRESET;
  const { hosts, allowKanjuNumeric, numericHosts } = resolveAllowedHosts(task, config);
  const inputSelectors = config.inputSelectors;
  const submitSelector = config.submitSelector ?? 'button[type="submit"]';
  const dismissSelectors = config.dismissSelectors ?? [];
  const dismissTexts = config.dismissTexts ?? [];

  return `(function () {
    if (window !== window.top) return;
    var rawHost = (location.hostname || '').toLowerCase();
    var normalizedHost = rawHost.replace(/^www\\./, '');
    var allowedHosts = ${JSON.stringify(hosts)};
    var allowedNumericHosts = ${JSON.stringify(numericHosts)};
    var allowKanjuNumeric = ${allowKanjuNumeric ? 'true' : 'false'};
    var matchesNumeric = allowedNumericHosts.some(function (p) {
      var suffix = '.' + p.suffix;
      if (rawHost.indexOf(p.prefix) !== 0 || rawHost.slice(-suffix.length) !== suffix) return false;
      var digits = rawHost.slice(p.prefix.length, -suffix.length);
      return digits.length >= p.minDigits && digits.length <= p.maxDigits && /^[0-9]+$/.test(digits);
    });
    var hostAllowed = allowedHosts.indexOf(normalizedHost) !== -1
      || matchesNumeric
      || (allowKanjuNumeric && /^kanju\\d{1,6}\\.com$/.test(rawHost));
    if (!hostAllowed) return;
    if (window.__yiqikanSiteSearchTaskId === ${task.id}) return;
    var query = ${JSON.stringify(task.query)};
    if (!query) return;
    var inputSelectors = ${JSON.stringify(inputSelectors)};
    var submitSelector = ${JSON.stringify(submitSelector)};
    var dismissSelectors = ${JSON.stringify(dismissSelectors)};
    var dismissTexts = ${JSON.stringify(dismissTexts)};
    var startedAt = Date.now();
    var submitted = false;
    var filled = false;
    var submitAttempts = 0;

    function findInput() {
      var el = null;
      for (var i = 0; i < inputSelectors.length; i++) {
        try {
          el = document.querySelector(inputSelectors[i]);
        } catch (e) { el = null; }
        if (el) break;
      }
      if (!el || el.disabled || el.readOnly) return null;
      if (!el.getClientRects || !el.getClientRects().length) return null;
      try {
        if (getComputedStyle(el).visibility !== 'visible') return null;
      } catch (e) {}
      return el;
    }

    function dismissBlockers() {
      try {
        for (var s = 0; s < dismissSelectors.length; s++) {
          var closeBtn = document.querySelector(dismissSelectors[s]);
          if (closeBtn) closeBtn.click();
        }
        if (dismissTexts.length) {
          var buttons = document.querySelectorAll('button');
          for (var i = 0; i < buttons.length; i++) {
            var text = (buttons[i].innerText || '').trim();
            if (dismissTexts.indexOf(text) !== -1) {
              buttons[i].click();
              break;
            }
          }
        }
      } catch (e) {}
    }

    function setFieldValue(el, value) {
      try {
        var tag = (el.tagName || '').toUpperCase();
        var proto = tag === 'INPUT'
          ? (window.HTMLInputElement && window.HTMLInputElement.prototype)
          : (window.HTMLTextAreaElement && window.HTMLTextAreaElement.prototype);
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
        setFieldValue(input, query);
        filled = true;
        return;
      }

      var form = input.closest ? input.closest('form') : null;
      var submitBtn = null;
      if (submitSelector) {
        try {
          submitBtn = form ? form.querySelector(submitSelector) : null;
          if (!submitBtn && submitSelector !== 'button[type="submit"]') {
            submitBtn = document.querySelector(submitSelector);
          }
        } catch (e) { submitBtn = null; }
      }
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
