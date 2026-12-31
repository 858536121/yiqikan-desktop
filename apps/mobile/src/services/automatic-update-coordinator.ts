import type { OtaCheckResult } from './ota-service';

export interface NativeUpdateSnapshot {
  startupRunning: boolean;
  checking: boolean;
  downloading: boolean;
  downloadProgress?: number;
  restartCount: number;
  checkedAt?: number;
  checkFailed?: boolean;
  manifest?: unknown;
  pendingManifest?: { id?: string };
  rollbackAvailable?: boolean;
  rollbackPending?: boolean;
}

export interface AutomaticUpdatePort {
  check(nativeCheck?: { isAvailable: boolean; isRollBackToEmbedded?: boolean; manifest?: unknown }): Promise<OtaCheckResult | null>;
  prefetch?(): void;
  download(result: OtaCheckResult, onProgress?: (percent: number) => void): Promise<unknown>;
  reload(): Promise<void>;
  allowed(): boolean;
  safe(): boolean;
  forceSafe?(): boolean;
  nativeUpgrade(result: OtaCheckResult): void;
  readDeferredUpdate(): Promise<string | null>;
  deferUpdate(key: string): Promise<void>;
  schedule(task: () => void, delay: number): () => void;
  warn(error: unknown): void;
  now(): number;
}

export type AutomaticUpdatePrompt = 'downloading' | 'reloading' | 'downloadFailed' | 'restartFailed' | null;

export interface AutomaticUpdateOverlayState {
  phase: AutomaticUpdatePrompt;
  targetVersion?: string;
  releaseNotes?: string;
  progress: number;
  progressKnown: boolean;
  isRollback: boolean;
}

export interface AutomaticUpdateCoordinatorOptions {
  minOverlayMs?: number;
  readyHoldMs?: number;
}

type UpdateOffer = {
  result: OtaCheckResult;
  key: string;
  choice: 'prompt' | 'now' | 'later' | 'silent';
  downloaded: boolean;
};

const CHECK_INTERVAL_MS = 180_000;
const RETRY_DELAY_MS = 3_000;
const DEFAULT_MIN_OVERLAY_MS = 600;
const DEFAULT_READY_HOLD_MS = 280;

const EMPTY_OVERLAY: AutomaticUpdateOverlayState = Object.freeze({
  phase: null,
  progress: 0,
  progressKnown: false,
  isRollback: false,
});

function sameOverlay(a: AutomaticUpdateOverlayState, b: AutomaticUpdateOverlayState): boolean {
  return (
    a.phase === b.phase &&
    a.targetVersion === b.targetVersion &&
    a.releaseNotes === b.releaseNotes &&
    a.progress === b.progress &&
    a.progressKnown === b.progressKnown &&
    a.isRollback === b.isRollback
  );
}

/**
 * Coordinates automatic OTA updates on mobile:
 * - `updateMode === 'silent'`: background download, reloads seamlessly on idle home before interaction,
 *   on foreground resume to idle home, or on next cold launch.
 * - `updateMode === 'prompt'` (forced home hot-update): highest-priority check on home entry,
 *   immediately displays a lightweight brand-icon progress overlay while downloading,
 *   and automatically reloads once ready without requiring a manual confirmation click.
 */
export class AutomaticUpdateCoordinator {
  private native: NativeUpdateSnapshot | null = null;
  private running = false;
  private active = true;
  private interacted = false;
  private busy = false;
  private prefetched = false;
  private lastCheck = -Infinity;
  private checkOnResume = true;
  private offer: UpdateOffer | null = null;
  private retryAt?: number;
  private retryDelay = RETRY_DELAY_MS;
  private cancelRetry?: () => void;
  private cancelReloadDelay?: () => void;
  private reloadState: 'idle' | 'applying' | 'failed' = 'idle';
  private downloadFailed = false;
  private jsDownloadProgress = 0;
  private overlayShownAt?: number;
  private readyShownAt?: number;
  private overlay: AutomaticUpdateOverlayState = EMPTY_OVERLAY;
  private listeners = new Set<() => void>();
  private readonly port: AutomaticUpdatePort;
  private readonly minOverlayMs: number;
  private readonly readyHoldMs: number;

  constructor(
    port: AutomaticUpdatePort,
    options: AutomaticUpdateCoordinatorOptions = {},
  ) {
    this.port = port;
    this.minOverlayMs = options.minOverlayMs ?? DEFAULT_MIN_OVERLAY_MS;
    this.readyHoldMs = options.readyHoldMs ?? DEFAULT_READY_HOLD_MS;
  }

  getPrompt = (): AutomaticUpdatePrompt => this.overlay.phase;
  getOverlayState = (): AutomaticUpdateOverlayState => this.overlay;
  isBlockingHome = (): boolean => this.overlay.phase !== null;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  start() {
    this.running = true;
    this.prefetchIfNeeded();
    this.armRetry();
    this.pump();
  }

  stop() {
    this.running = false;
    this.armRetry();
    this.clearReloadDelay();
    this.setOverlay(EMPTY_OVERLAY);
  }

  interaction() {
    if (this.interacted) return;
    this.interacted = true;
    // Pure silent updates stay non-intrusive; only deferred prompt-mode updates switch back to forced overlay.
    if (this.offer?.choice === 'silent' && this.offer.result.updateMode !== 'silent') {
      this.offer.choice = 'prompt';
      this.pump();
    }
  }

  updateNative(snapshot: NativeUpdateSnapshot) {
    this.native = snapshot;
    this.prefetchIfNeeded();
    this.pump();
  }

  safetyChanged() {
    if (
      this.running &&
      this.active &&
      !this.offer &&
      !this.busy &&
      this.isForceSafe() &&
      this.port.now() - this.lastCheck >= CHECK_INTERVAL_MS
    ) {
      this.checkOnResume = true;
    }
    this.pump();
  }

  networkRecovered() {
    if (!this.running) return;
    if (this.offer) {
      if (!this.downloadFailed && this.retryAt === undefined) return;
      this.downloadFailed = false;
      this.retryDelay = RETRY_DELAY_MS;
      this.retryAt = undefined;
      this.armRetry();
      this.pump();
      return;
    }
    const needsRetry = this.retryAt !== undefined;
    const stale = this.lastCheck !== -Infinity && this.port.now() - this.lastCheck >= CHECK_INTERVAL_MS;
    if (!needsRetry && !stale) return;
    this.retryDelay = RETRY_DELAY_MS;
    this.retryAt = undefined;
    this.checkOnResume = true;
    this.armRetry();
    this.pump();
  }

  appState(active: boolean) {
    if (this.active === active) return;
    this.active = active;
    if (!active) {
      this.clearReloadDelay();
      if (this.offer?.choice === 'silent' && this.offer.result.updateMode === 'silent') {
        this.interacted = false;
        if (this.reloadState === 'failed') this.reloadState = 'idle';
      }
    } else if (this.offer) {
      if (this.offer.choice !== 'later' && (this.downloadFailed || this.retryAt !== undefined)) {
        this.downloadFailed = false;
        this.retryDelay = RETRY_DELAY_MS;
        this.retryAt = undefined;
      }
    } else if (this.retryAt !== undefined || this.port.now() - this.lastCheck >= CHECK_INTERVAL_MS) {
      this.checkOnResume = true;
      this.retryDelay = RETRY_DELAY_MS;
      this.retryAt = undefined;
    }
    this.armRetry();
    this.pump();
  }

  updateNow = () => {
    if (!this.offer || this.reloadState === 'applying') return;
    if (this.overlay.phase !== 'downloadFailed' && this.overlay.phase !== 'restartFailed') return;
    this.offer.choice = 'now';
    this.reloadState = 'idle';
    this.downloadFailed = false;
    this.jsDownloadProgress = 0;
    this.retryAt = undefined;
    this.armRetry();
    this.pump();
  };

  updateLater = () => {
    // Only allow dismissing as an escape hatch when download or reload itself failed.
    if ((this.overlay.phase !== 'downloadFailed' && this.overlay.phase !== 'restartFailed') || !this.offer) return;
    this.offer.choice = 'later';
    this.clearReloadDelay();
    this.setOverlay(EMPTY_OVERLAY);
    void this.port.deferUpdate(this.offer.key).catch(error => this.port.warn(error));
  };

  private isForceSafe(): boolean {
    return this.port.forceSafe ? this.port.forceSafe() : this.port.safe();
  }

  private prefetchIfNeeded() {
    if (!this.running || this.prefetched || this.offer || this.lastCheck !== -Infinity) return;
    this.prefetched = true;
    this.port.prefetch?.();
  }

  private clearReloadDelay() {
    this.cancelReloadDelay?.();
    this.cancelReloadDelay = undefined;
  }

  private setOverlay(next: AutomaticUpdateOverlayState) {
    if (next.phase === null) {
      this.overlayShownAt = undefined;
      this.readyShownAt = undefined;
      this.clearReloadDelay();
    } else {
      if (this.overlayShownAt === undefined) this.overlayShownAt = this.port.now();
      if (next.phase === 'reloading') {
        if (this.readyShownAt === undefined) this.readyShownAt = this.port.now();
      } else {
        this.readyShownAt = undefined;
        this.clearReloadDelay();
      }
    }
    if (sameOverlay(this.overlay, next)) return;
    this.overlay = next;
    for (const listener of this.listeners) listener();
  }

  private armRetry() {
    this.cancelRetry?.();
    this.cancelRetry = undefined;
    if (this.running && this.active && this.retryAt !== undefined) {
      this.cancelRetry = this.port.schedule(() => this.pump(), Math.max(0, this.retryAt - this.port.now()));
    }
  }

  private retry() {
    this.retryAt = this.port.now() + this.retryDelay;
    this.retryDelay = Math.min(this.retryDelay * 2, CHECK_INTERVAL_MS);
    this.armRetry();
  }

  private executeReload() {
    this.clearReloadDelay();
    this.reloadState = 'applying';
    void this.port.reload().catch(error => {
      this.reloadState = 'failed';
      this.port.warn(error);
      this.pump();
    });
  }

  private pump() {
    const native = this.native;
    if (!this.running || !this.active || !native || native.restartCount > 0) {
      this.setOverlay(EMPTY_OVERLAY);
      return;
    }
    const nativeBusy = native.startupRunning || native.checking || native.downloading;
    const offer = this.offer;
    const ready = Boolean(offer && (offer.downloaded ||
      Boolean(native.pendingManifest && (!offer.result.updateId || native.pendingManifest.id === offer.result.updateId)) ||
      Boolean(native.rollbackPending && offer.result.updateId === 'rollback-to-embedded')));
    if (ready) {
      this.downloadFailed = false;
      if (this.retryAt !== undefined && this.port.allowed()) {
        // A timed-out JS call may still finish downloading in Expo.
        this.retryAt = undefined;
        this.retryDelay = RETRY_DELAY_MS;
        this.armRetry();
      }
    }
    const retryDue = this.retryAt !== undefined && this.port.now() >= this.retryAt;
    const initialManifest = this.lastCheck === -Infinity && !native.checking && !native.checkFailed
      ? native.manifest : undefined;
    const initialRollback = this.lastCheck === -Infinity && !native.checking && !native.checkFailed && Boolean(native.rollbackAvailable);
    if (!this.busy && (this.checkOnResume || retryDue) && (!nativeBusy || initialManifest || initialRollback)) {
      void this.check(native, initialManifest);
      return;
    }

    if (!offer) {
      this.setOverlay(EMPTY_OVERLAY);
      return;
    }

    const idleSafe = this.port.safe();
    const forceSafe = this.isForceSafe();
    const isForced = offer.choice === 'prompt' || offer.choice === 'now';
    const canShowOverlay = isForced && forceSafe && this.port.allowed();

    if (!canShowOverlay) {
      this.setOverlay(EMPTY_OVERLAY);
    } else {
      const isRollback = offer.result.updateId === 'rollback-to-embedded';
      const targetVersion = offer.result.latestBundleVersion;
      const releaseNotes = offer.result.releaseNotes;
      let phase: AutomaticUpdatePrompt;
      let progress: number;
      let progressKnown: boolean;

      if (ready) {
        phase = this.reloadState === 'failed' ? 'restartFailed' : 'reloading';
        progress = 100;
        progressKnown = true;
      } else if (this.downloadFailed && !this.busy && !native.downloading) {
        phase = 'downloadFailed';
        progress = this.jsDownloadProgress;
        progressKnown = this.jsDownloadProgress > 0;
      } else {
        phase = 'downloading';
        const nativePercent = native.downloading && typeof native.downloadProgress === 'number' && native.downloadProgress > 0
          ? Math.max(0, Math.min(99, Math.round(native.downloadProgress * 100)))
          : 0;
        progress = Math.max(this.jsDownloadProgress, nativePercent);
        progressKnown = progress > 0;
      }

      this.setOverlay({ phase, targetVersion, releaseNotes, progress, progressKnown, isRollback });
    }

    if (this.busy || nativeBusy || !this.port.allowed()) return;

    if (ready && this.reloadState === 'idle') {
      if (isForced && forceSafe) {
        if (offer.choice === 'now') {
          this.executeReload();
          return;
        }
        const now = this.port.now();
        const targetAt = Math.max(
          (this.overlayShownAt ?? now) + this.minOverlayMs,
          (this.readyShownAt ?? now) + this.readyHoldMs,
        );
        const waitMs = Math.max(0, targetAt - now);
        if (waitMs > 0) {
          if (!this.cancelReloadDelay) {
            this.cancelReloadDelay = this.port.schedule(() => {
              this.cancelReloadDelay = undefined;
              this.pump();
            }, waitMs);
          }
          return;
        }
        this.executeReload();
      } else if (offer.choice === 'silent' && !this.interacted && idleSafe) {
        this.executeReload();
      }
    } else if (!ready && this.retryAt === undefined && !this.downloadFailed) {
      void this.download(offer);
    }
  }

  private async check(native: NativeUpdateSnapshot, initialManifest: unknown) {
    this.busy = true;
    const reuseNative = this.lastCheck === -Infinity && !native.checkFailed && native.checkedAt !== undefined;
    const manifest = initialManifest || native.manifest;
    this.lastCheck = this.port.now();
    this.checkOnResume = false;
    this.retryAt = undefined;
    this.armRetry();
    try {
      const rollback = Boolean(native.rollbackAvailable);
      // An available native manifest is enough to confirm the offer while its assets are still downloading.
      const result = await this.port.check(initialManifest || rollback || reuseNative
        ? { isAvailable: Boolean(manifest), ...(rollback ? { isRollBackToEmbedded: true } : {}), manifest }
        : undefined);
      if (!result || result.status === 'ERROR') {
        this.retry();
        return;
      }
      if (result.status !== 'OTA_UPDATE_AVAILABLE') {
        this.offer = null;
        this.downloadFailed = false;
        this.jsDownloadProgress = 0;
        this.setOverlay(EMPTY_OVERLAY);
        this.retryDelay = RETRY_DELAY_MS;
        if (result.status === 'APP_UPDATE_REQUIRED' && result.forceAppUpdate && this.running) this.port.nativeUpgrade(result);
        return;
      }
      const key = result.updateId || `${result.currentVersion}:${result.latestBundleVersion}`;
      if (this.offer?.key === key) {
        this.offer.result = result;
        this.downloadFailed = false;
      } else {
        const deferred = await this.port.readDeferredUpdate().catch(error => { this.port.warn(error); return null; });
        const useSilent = result.updateMode === 'silent' || deferred === key;
        this.downloadFailed = false;
        this.jsDownloadProgress = 0;
        this.reloadState = 'idle';
        this.offer = { result, key, choice: useSilent ? 'silent' : 'prompt', downloaded: false };
      }
    } catch (error) {
      this.port.warn(error);
      this.retry();
    } finally {
      this.busy = false;
      this.pump();
    }
  }

  private async download(offer: UpdateOffer) {
    this.busy = true;
    this.downloadFailed = false;
    try {
      await this.port.download(offer.result, percent => {
        if (!Number.isFinite(percent)) return;
        const clamped = Math.max(0, Math.min(99, Math.round(percent)));
        if (clamped > this.jsDownloadProgress) {
          this.jsDownloadProgress = clamped;
          this.pump();
        }
      });
      offer.downloaded = true;
      this.jsDownloadProgress = 100;
      this.retryDelay = RETRY_DELAY_MS;
    } catch (error) {
      this.downloadFailed = true;
      this.port.warn(error);
      this.retry();
    } finally {
      this.busy = false;
      this.pump();
    }
  }
}
