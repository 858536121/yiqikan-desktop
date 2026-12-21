import { Linking } from 'react-native';

type ExpoWebBrowserModule = typeof import('expo-web-browser');

let cachedModule: ExpoWebBrowserModule | null | undefined;

function getWebBrowser(): ExpoWebBrowserModule | null {
  if (cachedModule !== undefined) return cachedModule;
  try {
    // Lazy require keeps OTA bundles safe on older native binaries.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-web-browser') as ExpoWebBrowserModule;
    cachedModule = mod && typeof mod.openBrowserAsync === 'function' ? mod : null;
  } catch {
    cachedModule = null;
  }
  return cachedModule;
}

/**
 * Opens an HTTP(S) informational page inside an in-app browser sheet
 * (SFSafariViewController on iOS, Chrome Custom Tabs on Android),
 * falling back to system Linking if unavailable.
 */
export async function openInAppUrl(url: string): Promise<void> {
  const browser = getWebBrowser();
  if (browser) {
    try {
      await browser.openBrowserAsync(url, {
        presentationStyle: browser.WebBrowserPresentationStyle.PAGE_SHEET,
        controlsColor: '#F97316',
        toolbarColor: '#111214',
        secondaryToolbarColor: '#111214',
        dismissButtonStyle: 'close',
        enableBarCollapsing: true,
      });
      return;
    } catch {
      // Fall through to Linking below.
    }
  }
  await Linking.openURL(url).catch(() => {});
}
