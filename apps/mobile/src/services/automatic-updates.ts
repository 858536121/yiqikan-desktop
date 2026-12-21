import AsyncStorage from '@react-native-async-storage/async-storage';
import { AutomaticUpdateCoordinator } from './automatic-update-coordinator';
import { otaService, type OtaCheckResult } from './ota-service';
import { useDialogStore } from '../store/useDialogStore';
import { useRegistrationVerification } from './registration-verification';

let homeSafety: (() => boolean) | null = null;
let homeForceSafety: (() => boolean) | null = null;
let nativeUpgrade: ((result: OtaCheckResult) => void) | null = null;
const deferredUpdateKey = '@yiqikan_ota_deferred_update';

export const automaticUpdates = new AutomaticUpdateCoordinator({
  prefetch: () => otaService.prefetchReleaseConfig(),
  async check(nativeCheck) {
    if (!otaService.beginUpdateFlow()) return null;
    try { return await otaService.checkUpdate(undefined, { automatic: true, nativeCheck }); }
    finally { otaService.endUpdateFlow(); }
  },
  download: (result, onProgress) => otaService.downloadAndApply(result.bundleUrl, result.latestBundleVersion, result.bundleHash, onProgress),
  reload: () => otaService.reloadApp(),
  allowed: () => otaService.canApplyOta(),
  safe: () => Boolean(homeSafety?.()) && !useDialogStore.getState().currentDialog &&
    !useRegistrationVerification.getState().pending,
  forceSafe: () => Boolean((homeForceSafety ?? homeSafety)?.()) &&
    !useDialogStore.getState().currentDialog && !useRegistrationVerification.getState().pending,
  nativeUpgrade: result => nativeUpgrade?.(result),
  readDeferredUpdate: () => AsyncStorage.getItem(deferredUpdateKey),
  deferUpdate: key => AsyncStorage.setItem(deferredUpdateKey, key),
  schedule(task, delay) {
    const timer = setTimeout(task, delay);
    return () => clearTimeout(timer);
  },
  warn: error => console.warn('[OTA] 自动更新已延后:', error),
  now: Date.now,
});

export function registerUpdateHome(
  safe: () => boolean,
  upgrade: (result: OtaCheckResult) => void,
  forceSafe?: () => boolean,
) {
  homeSafety = safe;
  homeForceSafety = forceSafe ?? safe;
  nativeUpgrade = upgrade;
  automaticUpdates.safetyChanged();
  return () => {
    if (homeSafety === safe) {
      homeSafety = null;
      homeForceSafety = null;
      nativeUpgrade = null;
    }
  };
}
