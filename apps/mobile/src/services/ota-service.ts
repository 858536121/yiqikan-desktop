import { NativeModules, NativeEventEmitter, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { compareVersions, normalizeAppStoreUrl, normalizeIosAppVersion, type AppReleaseConfig, type MobileReleaseConfig } from '@yiqikan/shared';
import { PROD_WEB_URL } from './environment';

const STORAGE_KEY_ACTIVE_OTA_VERSION = '@yiqikan_ota_active_version';
const STORAGE_KEY_PENDING_OTA_VERSION = '@yiqikan_ota_pending_version';
const RELEASE_CONFIG_TIMEOUT_MS = 5000;
const RELEASE_CONFIG_PREFETCH_TTL_MS = 4000;
const CHECK_TIMEOUT_MS = 30000;
const DOWNLOAD_TIMEOUT_MS = 120000;

async function withTimeout<T>(task: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([task, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), timeoutMs);
    })]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

const NativeOta = NativeModules.YiQiKanOTA;
const otaEventEmitter = NativeOta ? new NativeEventEmitter(NativeOta) : null;

export interface OtaCheckResult {
  status: 'UP_TO_DATE' | 'OTA_UPDATE_AVAILABLE' | 'APP_UPDATE_REQUIRED' | 'ERROR';
  currentVersion: string;
  updateId?: string;
  latestBundleVersion?: string;
  bundleUrl?: string;
  bundleHash?: string;
  updateMode?: 'silent' | 'prompt';
  releaseNotes?: string;
  appDownloadUrl?: string;
  forceAppUpdate?: boolean;
  error?: string;
}

export type DownloadProgressCallback = (percent: number, receivedBytes?: number, totalBytes?: number) => void;
export interface OtaCheckOptions {
  automatic?: boolean;
  nativeCheck?: { isAvailable: boolean; isRollBackToEmbedded?: boolean; manifest?: unknown };
}

class OtaService {
  private baseAppVersion: string;
  private otaAllowed = true;
  private downloadTask: Promise<boolean> | null = null;
  private updateFlowActive = false;
  private restartPromptedVersions = new Set<string>();
  private downloadedBundleVersion?: string;
  private prefetchedConfig: {
    baseUrl: string;
    fetchedAt: number;
    promise: Promise<{ mobileConfig: MobileReleaseConfig | null | undefined; configUnavailable: boolean }>;
  } | null = null;

  isUpdateReady(version: string): boolean {
    return this.downloadedBundleVersion === version;
  }

  beginUpdateFlow(): boolean {
    if (this.updateFlowActive || this.downloadTask) return false;
    this.updateFlowActive = true;
    return true;
  }

  endUpdateFlow(): void {
    this.updateFlowActive = false;
  }

  hasRestartPromptShown(version: string): boolean {
    return this.restartPromptedVersions.has(version);
  }

  markRestartPromptShown(version: string): void {
    // Session-only: a cold start runs the downloaded update. Manual checks may
    // still offer restart again, but foreground checks must respect "later".
    this.restartPromptedVersions.add(version);
  }

  isDownloading(): boolean {
    return this.downloadTask !== null;
  }

  constructor() {
    // Binary identity must stay stable when OTA replaces the JS manifest version.
    const nativeVersion = Constants.nativeAppVersion;
    const runtime = Updates.runtimeVersion;
    this.baseAppVersion = nativeVersion || (runtime && /^\d+\.\d+\.\d+$/.test(runtime)
      ? runtime : Constants.expoConfig?.version || '1.16.0');
  }

  /**
   * 获取当前生效的 UI Bundle 版本号
   * - 若运行在内置底包：严格以底包版本为准
   * - 若成功加载了热更包：读取热更生效版本
   */
  async getCurrentBundleVersion(): Promise<string> {
    try {
      if (Updates.isEnabled) {
        // 如果当前是底包（未加载任何热更包或热更回滚），清理缓存并返回底包版本
        if (Updates.isEmbeddedLaunch) {
          await AsyncStorage.removeItem(STORAGE_KEY_ACTIVE_OTA_VERSION);
          return Constants.expoConfig?.extra?.bundleVersion || this.baseAppVersion;
        }

        // 优先严格以当前正在运行的 Manifest 元数据为准
        const manifestVersion = (Updates.manifest as any)?.metadata?.version || (Updates.manifest as any)?.extra?.expoClient?.version;
        if (manifestVersion && typeof manifestVersion === 'string' && manifestVersion.trim()) {
          const verifiedVersion = manifestVersion.trim();
          await AsyncStorage.setItem(STORAGE_KEY_ACTIVE_OTA_VERSION, verifiedVersion);
          await AsyncStorage.removeItem(STORAGE_KEY_PENDING_OTA_VERSION);
          return verifiedVersion;
        }

        // 如果不是底包，说明已经成功加载了热更包
        const pending = await AsyncStorage.getItem(STORAGE_KEY_PENDING_OTA_VERSION);
        if (pending && pending.trim()) {
          await AsyncStorage.setItem(STORAGE_KEY_ACTIVE_OTA_VERSION, pending.trim());
          await AsyncStorage.removeItem(STORAGE_KEY_PENDING_OTA_VERSION);
          return pending.trim();
        }

        const active = await AsyncStorage.getItem(STORAGE_KEY_ACTIVE_OTA_VERSION);
        if (active && active.trim()) {
          return active.trim();
        }
      }
    } catch (e) {
      console.warn('[OTA] 获取当前 Bundle 版本异常:', e);
    }
    return this.baseAppVersion;
  }

  /**
   * 获取原生底包版本号
   */
  getBaseAppVersion(): string {
    return this.baseAppVersion;
  }

  canApplyOta(): boolean { return this.otaAllowed && Updates.isEnabled && !this.updateFlowActive; }

  /**
   * 标记当前启动健康进入业务
   */
  async markOtaSuccess(): Promise<void> {
    try {
      if (Platform.OS === 'android' && NativeOta?.markOtaSuccess) {
        await NativeOta.markOtaSuccess();
      }
    } catch {
      // ignore
    }
  }

  private fetchReleaseConfig(baseUrl: string): Promise<{
    mobileConfig: MobileReleaseConfig | null | undefined;
    configUnavailable: boolean;
  }> {
    const configRequest = new AbortController();
    return (async () => {
      try {
        const releaseConfig = await withTimeout((async () => {
          const response = await fetch(`${baseUrl}/api/release-config?platform=${Platform.OS}&version=${encodeURIComponent(this.baseAppVersion)}`, {
            signal: configRequest.signal,
            headers: { 'Cache-Control': 'no-cache' },
          });
          if (!response.ok) throw new Error('暂时无法获取更新配置，请稍后重试');
          return await response.json() as AppReleaseConfig;
        })(), RELEASE_CONFIG_TIMEOUT_MS, '获取更新配置超时');
        return { mobileConfig: releaseConfig?.mobile, configUnavailable: false };
      } catch (error) {
        console.warn('[OTA] 获取更新配置失败:', error);
        return { mobileConfig: undefined, configUnavailable: true };
      } finally {
        configRequest.abort();
      }
    })();
  }

  /**
   * 预拉取发布配置，使首入首页检查与首页卡片接口同步启动，不等原生检查结束才发起请求
   */
  prefetchReleaseConfig(customWebUrl?: string): void {
    if (__DEV__) return;
    const baseUrl = (customWebUrl || PROD_WEB_URL).replace(/\/+$/, '');
    const now = Date.now();
    if (
      this.prefetchedConfig &&
      this.prefetchedConfig.baseUrl === baseUrl &&
      now - this.prefetchedConfig.fetchedAt < RELEASE_CONFIG_PREFETCH_TTL_MS
    ) {
      return;
    }
    const promise = this.fetchReleaseConfig(baseUrl);
    const entry = { baseUrl, fetchedAt: now, promise };
    this.prefetchedConfig = entry;
    void promise.then((result) => {
      if (result.configUnavailable && this.prefetchedConfig === entry) {
        this.prefetchedConfig = null;
      }
    });
  }

  /**
   * 检查全平台发布配置与移动端热更新
   */
  async checkUpdate(customWebUrl?: string, options: OtaCheckOptions = {}): Promise<OtaCheckResult> {
    const currentBundleVersion = await this.getCurrentBundleVersion();
    if (__DEV__) {
      return {
        status: 'UP_TO_DATE',
        currentVersion: currentBundleVersion,
      };
    }
    const baseUrl = (customWebUrl || PROD_WEB_URL).replace(/\/+$/, '');

    this.otaAllowed = false;
    let configResult: { mobileConfig: MobileReleaseConfig | null | undefined; configUnavailable: boolean };
    const prefetched = this.prefetchedConfig;
    if (
      prefetched &&
      prefetched.baseUrl === baseUrl &&
      Date.now() - prefetched.fetchedAt < RELEASE_CONFIG_PREFETCH_TTL_MS
    ) {
      this.prefetchedConfig = null;
      configResult = await prefetched.promise;
    } else {
      this.prefetchedConfig = null;
      configResult = await this.fetchReleaseConfig(baseUrl);
    }
    const { mobileConfig, configUnavailable } = configResult;

    try {
      let optionalAppUpdate: OtaCheckResult | undefined;

      // 2. 检查是否需要全量原生 APK 升级（严格限定 Android 平台底包）
      if (
        Platform.OS === 'android' &&
        mobileConfig?.appMinVersion &&
        compareVersions(this.baseAppVersion, mobileConfig.appMinVersion) < 0
      ) {
        const fullApkUrl = mobileConfig.appDownloadUrl?.startsWith('http')
          ? mobileConfig.appDownloadUrl
          : `${baseUrl}${mobileConfig.appDownloadUrl?.startsWith('/') ? '' : '/'}${mobileConfig.appDownloadUrl || 'download'}`;

        const appUpdate: OtaCheckResult = {
          status: 'APP_UPDATE_REQUIRED',
          currentVersion: currentBundleVersion,
          appDownloadUrl: fullApkUrl,
          forceAppUpdate: Boolean(mobileConfig.forceAppUpdate),
          releaseNotes: mobileConfig.releaseNotes || '请更新至最新版 App 以获得完整功能支持',
        };
        if (appUpdate.forceAppUpdate) return appUpdate;
        optionalAppUpdate = appUpdate;
      }

      // iOS 原生版本只使用独立配置，并跳转到 App Store。
      const iosMinVersion = normalizeIosAppVersion(mobileConfig?.iosAppMinVersion);
      if (Platform.OS === 'ios' && mobileConfig && iosMinVersion &&
          compareVersions(this.baseAppVersion, iosMinVersion) < 0) {
        const appStoreUrl = normalizeAppStoreUrl(mobileConfig.iosAppStoreUrl);
        if (!appStoreUrl && (mobileConfig.iosForceAppUpdate || !options.automatic)) {
          return { status: 'ERROR', currentVersion: currentBundleVersion,
            error: '暂时无法获取 App Store 更新入口，请稍后重试。' };
        }
        const appUpdate: OtaCheckResult = { status: 'APP_UPDATE_REQUIRED', currentVersion: currentBundleVersion,
          appDownloadUrl: appStoreUrl || undefined, forceAppUpdate: Boolean(mobileConfig.iosForceAppUpdate),
          releaseNotes: mobileConfig.releaseNotes || '请前往 App Store 更新到最新版本。' };
        if (appUpdate.forceAppUpdate) return appUpdate;
        optionalAppUpdate = appUpdate;
      }

      if (mobileConfig?.otaEnabled === false) {
        return !options.automatic && optionalAppUpdate ? optionalAppUpdate : { status: 'UP_TO_DATE', currentVersion: currentBundleVersion };
      }

      // The binary's Expo manifest endpoint can authorize an update even if release-config is unreachable.
      let nativeCheckFailed = false;
      if (Updates.isEnabled) {
        try {
          const updateCheck = options.nativeCheck || await withTimeout(Updates.checkForUpdateAsync(), CHECK_TIMEOUT_MS, '检查更新超时，请稍后重试');
          if (!updateCheck.isAvailable && 'reason' in updateCheck && updateCheck.reason === 'updatePreviouslyFailed') {
            // Native recovery has already rejected this update on this device.
            // A higher version number must not offer the failed bundle again.
            return { status: 'ERROR', currentVersion: currentBundleVersion,
              error: '此热更曾在本机启动失败，已停止再次应用，请等待新的修复版本。' };
          }
          if ('isRollBackToEmbedded' in updateCheck && updateCheck.isRollBackToEmbedded) {
            this.otaAllowed = true;
            return {
              status: 'OTA_UPDATE_AVAILABLE',
              currentVersion: currentBundleVersion,
              updateId: 'rollback-to-embedded',
              latestBundleVersion: this.baseAppVersion,
              bundleUrl: 'expo-updates',
              updateMode: 'silent',
              releaseNotes: '恢复到稳定基础版本',
            };
          }
          if (updateCheck.isAvailable) {
            this.otaAllowed = true;
            const manifest = updateCheck.manifest as { id?: string; metadata?: { version?: string }; launchAsset?: { url?: string } } | undefined;
            const targetVersion = manifest?.metadata?.version || mobileConfig?.bundleVersion || '最新版本';
            return {
              status: 'OTA_UPDATE_AVAILABLE',
              currentVersion: currentBundleVersion,
              updateId: manifest?.id,
              latestBundleVersion: targetVersion,
              bundleUrl: mobileConfig?.bundleUrl || manifest?.launchAsset?.url || 'expo-updates',
              bundleHash: mobileConfig?.bundleHash || undefined,
              updateMode: mobileConfig?.updateMode || 'silent',
              releaseNotes: mobileConfig?.releaseNotes || '优化了 UI 体验与已知问题',
            };
          }
        } catch (updateErr: any) {
          nativeCheckFailed = true;
          console.warn('[OTA] 检查 expo-updates 失败:', updateErr?.message || updateErr);
        }
      }

      if (!options.automatic && optionalAppUpdate) return optionalAppUpdate;
      if (configUnavailable || nativeCheckFailed) {
        return { status: 'ERROR', currentVersion: currentBundleVersion,
          error: '暂时无法检查更新，请联网后完全退出 App 并重新打开。' };
      }
      this.otaAllowed = Updates.isEnabled;
      return {
        status: 'UP_TO_DATE',
        currentVersion: currentBundleVersion,
      };
    } catch (err: any) {
      return {
        status: 'ERROR',
        currentVersion: currentBundleVersion,
        error: err?.message || '网络连接超时',
      };
    }
  }

  /**
   * 下载并应用热更包（通过 expo-updates 官方管道安全拉取与落盘）
   */
  async downloadAndApply(
    _zipUrl?: string,
    targetVersion?: string,
    _expectedHash?: string,
    onProgress?: DownloadProgressCallback
  ): Promise<boolean> {
    let progressSubscription: { remove(): void } | undefined;
    try {
      if (!this.otaAllowed) throw new Error('当前版本已关闭热更新');
      if (!Updates.isEnabled) {
        throw new Error('当前安装包未启用热更新，请更新 App 后重试');
      }
      if (targetVersion && this.isUpdateReady(targetVersion)) {
        onProgress?.(100, 100, 100);
        return true;
      }
      onProgress?.(0);
      if (onProgress && typeof Updates.addUpdatesStateChangeListener === 'function') {
        progressSubscription = Updates.addUpdatesStateChangeListener(({ context }) => {
          if (context.isDownloading && typeof context.downloadProgress === 'number') {
            onProgress(Math.max(0, Math.min(99, Math.round(context.downloadProgress * 100))));
          }
        });
      }

      if (!this.downloadTask) {
        const task = (async () => {
          const fetchResult = await Updates.fetchUpdateAsync();
          const isRollback = 'isRollBackToEmbedded' in fetchResult && fetchResult.isRollBackToEmbedded;
          if (!fetchResult.isNew && !isRollback) {
            throw new Error('未获取到可用的热更新，请重新检查版本后重试');
          }
          // The server may publish another patch between checking and fetching.
          const downloadedVersion = isRollback
            ? this.baseAppVersion
            : (fetchResult.manifest as any)?.metadata?.version || targetVersion;
          if (isRollback) {
            await AsyncStorage.removeItem(STORAGE_KEY_PENDING_OTA_VERSION);
          } else if (downloadedVersion) {
            await AsyncStorage.setItem(STORAGE_KEY_PENDING_OTA_VERSION, downloadedVersion);
          }
          this.downloadedBundleVersion = downloadedVersion;
          return true;
        })();
        this.downloadTask = task;
        const release = () => { if (this.downloadTask === task) this.downloadTask = null; };
        task.then(release, release);
      }
      // Timeout releases the UI, but the native download cannot be cancelled.
      // Retain the shared task until it settles so retry never starts a duplicate.
      await withTimeout(this.downloadTask, DOWNLOAD_TIMEOUT_MS, '下载更新超时，可继续使用应用；若更新已在后台完成，关闭并重新打开应用即可生效');
      onProgress?.(100, 100, 100);
      return true;
    } catch (e: any) {
      console.warn('[OTA] 下载/安装热更包失败:', e);
      throw e;
    } finally {
      progressSubscription?.remove();
    }
  }

  /**
   * 应用内下载全量 APK 安装包并自动调起系统安装器
   */
  async downloadAndInstallApk(
    apkUrl: string,
    onProgress?: DownloadProgressCallback
  ): Promise<boolean> {
    if (Platform.OS !== 'android' || !NativeOta?.downloadAndInstallApk) {
      throw new Error('当前平台不支持应用内静默安装 APK');
    }

    let subscription: any = null;

    if (onProgress && otaEventEmitter) {
      subscription = otaEventEmitter.addListener('onApkDownloadProgress', (data: any) => {
        onProgress(data.percent || 0, data.receivedBytes, data.totalBytes);
      });
    }

    try {
      await NativeOta.downloadAndInstallApk(apkUrl);
      return true;
    } catch (e: any) {
      console.warn('[OTA] APK 下载/拉起安装失败:', e);
      throw e;
    } finally {
      if (subscription) {
        subscription.remove();
      }
    }
  }

  /**
   * 手动重新调起已下载 APK 的系统安装器
   */
  async installExistingApk(): Promise<boolean> {
    if (Platform.OS === 'android' && NativeOta?.installExistingApk) {
      await NativeOta.installExistingApk();
      return true;
    }
    return false;
  }

  /**
   * 重载/重启应用使新 Bundle 立即生效
   */
  async reloadApp(): Promise<void> {
    if (Updates.isEnabled) {
      await Updates.reloadAsync({ reloadScreenOptions: {
        backgroundColor: '#0c0d12', spinner: { enabled: false }, fade: true,
      } });
      return;
    }
    if (Platform.OS === 'android' && NativeOta?.reloadApp) {
      await NativeOta.reloadApp();
      return;
    }
    throw new Error('当前安装包无法自动重启，请关闭并重新打开应用使更新生效');
  }

  /**
   * 清除热更缓存并回退到底包
   */
  async clearOtaCache(): Promise<void> {
    if (Platform.OS === 'android' && NativeOta?.clearOtaCache) {
      await NativeOta.clearOtaCache();
    }
    await AsyncStorage.removeItem(STORAGE_KEY_ACTIVE_OTA_VERSION);
    await AsyncStorage.removeItem(STORAGE_KEY_PENDING_OTA_VERSION);
  }

  /**
   * 记录已应用的热更版本
   */
  async recordAppliedVersion(version: string): Promise<void> {
    await AsyncStorage.setItem(STORAGE_KEY_ACTIVE_OTA_VERSION, version);
  }
}

export const otaService = new OtaService();
