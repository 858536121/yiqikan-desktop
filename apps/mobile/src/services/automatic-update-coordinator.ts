import type { OtaCheckResult } from './ota-service';

export interface NativeUpdateSnapshot {
  startupRunning: boolean;
  checking: boolean;
  downloading: boolean;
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
  download(result: OtaCheckResult): Promise<unknown>;
  reload(): Promise<void>;
  allowed(): boolean;
  safe(): boolean;
  nativeUpgrade(result: OtaCheckResult): void;
  readDeferredUpdate(): Promise<string | null>;
  deferUpdate(key: string): Promise<void>;
  schedule(task: () => void, delay: number): () => void;
  warn(error: unknown): void;
  now(): number;
}

export type AutomaticUpdatePrompt = 'ready' | 'updating' | 'restartFailed' | null;

type UpdateOffer = {
  result: OtaCheckResult;
  key: string;
  choice: 'prompt' | 'now' | 'later' | 'silent';
  downloaded: boolean;
};

const CHECK_INTERVAL_MS = 180_000;
const RETRY_DELAY_MS = 15_000;

/**
 * Background-download OTA silently.
 * - `updateMode === 'silent'` (default): reload seamlessly on safe home before user interaction,
 *   on foreground resume to safe home, or automatically on next cold launch (Web-like zero-prompt).
 * - `updateMode === 'prompt'`: prompt without a cancel button once ready on safe home.
 */
export class AutomaticUpdateCoordinator {
  private native: NativeUpdateSnapshot | null = null;
  private running = false;
  private active = true;
  private interacted = false;
  private busy = false;
  private lastCheck = -Infinity;
  private checkOnResume = true;
  private offer: UpdateOffer | null = null;
  private retryAt?: number;
  private retryDelay = RETRY_DELAY_MS;
  private cancelRetry?: () => void;
  private reloadState: 'idle' | 'applying' | 'failed' = 'idle';
  private prompt: AutomaticUpdatePrompt = null;
  private listeners = new Set<() => void>();

  constructor(private readonly port: AutomaticUpdatePort) {}

  getPrompt = () => this.prompt;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  start() { this.running = true; this.armRetry(); this.pump(); }
  stop() { this.running = false; this.armRetry(); this.setPrompt(null); }
  interaction() {
    if (this.interacted) return;
    this.interacted = true;
    // Pure silent updates stay non-intrusive; only deferred prompt-mode updates re-prompt after interaction.
    if (this.offer?.choice === 'silent' && this.offer.result.updateMode !== 'silent') {
      this.offer.choice = 'prompt';
      this.pump();
    }
  }
  updateNative(snapshot: NativeUpdateSnapshot) { this.native = snapshot; this.pump(); }
  safetyChanged() { this.pump(); }

  appState(active: boolean) {
    if (this.active === active) return;
    this.active = active;
    if (!active) {
      if (this.offer?.choice === 'silent' && this.offer.result.updateMode === 'silent') {
        this.interacted = false;
        if (this.reloadState === 'failed') this.reloadState = 'idle';
      }
    } else if (!this.offer && this.port.now() - this.lastCheck >= CHECK_INTERVAL_MS) {
      this.checkOnResume = true;
    }
    this.armRetry();
    this.pump();
  }

  updateNow = () => {
    if (!this.prompt || !this.offer || this.reloadState === 'applying') return;
    this.offer.choice = 'now';
    this.reloadState = 'idle';
    if (this.retryAt !== undefined) this.retryAt = this.port.now();
    this.pump();
  };

  updateLater = () => {
    // Only allow dismissing as an escape hatch if reloadAsync() itself failed.
    if (this.prompt !== 'restartFailed' || !this.offer || this.reloadState !== 'failed') return;
    this.offer.choice = 'later';
    this.setPrompt(null);
    void this.port.deferUpdate(this.offer.key).catch(error => this.port.warn(error));
  };

  private setPrompt(prompt: AutomaticUpdatePrompt) {
    if (this.prompt === prompt) return;
    this.prompt = prompt;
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

  private pump() {
    const native = this.native;
    if (!this.running || !this.active || !native || native.restartCount > 0) {
      this.setPrompt(null);
      return;
    }
    const nativeBusy = native.startupRunning || native.checking || native.downloading;
    const offer = this.offer;
    const ready = Boolean(offer && (offer.downloaded ||
      Boolean(native.pendingManifest && (!offer.result.updateId || native.pendingManifest.id === offer.result.updateId)) ||
      Boolean(native.rollbackPending && offer.result.updateId === 'rollback-to-embedded')));
    if (ready && this.retryAt !== undefined && this.port.allowed()) {
      // A timed-out JS call may still finish downloading in Expo.
      this.retryAt = undefined;
      this.retryDelay = RETRY_DELAY_MS;
      this.armRetry();
    }
    const retryDue = this.retryAt !== undefined && this.port.now() >= this.retryAt;
    const initialManifest = this.lastCheck === -Infinity && !native.checking && !native.checkFailed
      ? native.manifest : undefined;
    const initialRollback = this.lastCheck === -Infinity && !native.checking && !native.checkFailed && Boolean(native.rollbackAvailable);
    if (!this.busy && (this.checkOnResume || retryDue) && (!nativeBusy || initialManifest || initialRollback)) {
      void this.check(native, initialManifest);
      return;
    }

    if (!offer) return;
    const safe = this.port.safe();
    const canPromptNow = safe && ready && !nativeBusy && this.port.allowed() &&
      (offer.choice === 'prompt' || offer.choice === 'now');
    let prompt: AutomaticUpdatePrompt = null;
    if (canPromptNow) {
      if (this.reloadState === 'failed') prompt = 'restartFailed';
      else if (this.reloadState === 'applying' || offer.choice === 'now') prompt = 'updating';
      else prompt = 'ready';
    }
    this.setPrompt(prompt);
    if (this.busy || nativeBusy || !this.port.allowed()) return;

    if (ready && safe && this.reloadState === 'idle' &&
        (offer.choice === 'now' || (offer.choice === 'silent' && !this.interacted))) {
      this.reloadState = 'applying';
      if (canPromptNow) this.setPrompt('updating');
      void this.port.reload().catch(error => {
        this.reloadState = 'failed';
        this.port.warn(error);
        this.pump();
      });
    } else if (!ready && this.retryAt === undefined) {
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
        this.setPrompt(null);
        this.retryDelay = RETRY_DELAY_MS;
        if (result.status === 'APP_UPDATE_REQUIRED' && result.forceAppUpdate && this.running) this.port.nativeUpgrade(result);
        return;
      }
      const key = result.updateId || `${result.currentVersion}:${result.latestBundleVersion}`;
      if (this.offer?.key === key) {
        this.offer.result = result;
      } else {
        const deferred = await this.port.readDeferredUpdate().catch(error => { this.port.warn(error); return null; });
        const useSilent = result.updateMode === 'silent' || deferred === key;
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
    try {
      await this.port.download(offer.result);
      offer.downloaded = true;
      this.retryDelay = RETRY_DELAY_MS;
    } catch (error) {
      this.port.warn(error);
      this.retry();
    } finally {
      this.busy = false;
      this.pump();
    }
  }
}
