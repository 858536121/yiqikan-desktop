import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { AlertCircle, Check, CheckCircle2, Crown, RefreshCw, RotateCcw, Settings2 } from 'lucide-react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { ProductSubscriptionIOS, Purchase } from 'expo-iap';
import {
  VIP_PLAN_DURATIONS,
  VIP_PLAN_LABELS,
  VIP_PLAN_SHORT_LABELS,
  type VipPlanId,
  type VipStatus,
} from '@yiqikan/shared';
import { haptics } from '../../services/haptics';
import { openInAppUrl } from '../../services/in-app-browser';
import { mobileTelemetry } from '../../services/telemetry';
import { vipRequest } from '../../services/vip';
import { appControlColors as colors, vipColors } from '../../theme/colors';

type BusyAction = 'buy' | 'restore' | 'manage' | null;
type NoticeSource = 'buy' | 'footer';
type NoticeState = { tone: 'success' | 'warn' | 'info'; text: string; source?: NoticeSource } | null;
type VerifyOutcome = 'verified' | 'account_mismatch' | 'missing_token' | 'ignored';
type ExpoIapModule = typeof import('expo-iap');

export interface ApplePlanEntry {
  id: VipPlanId;
  productId: string;
  label: string;
  shortLabel: string;
  durationDays: number;
  months: number;
  recommended: boolean;
}

type CachedAppleOffer = {
  productId: string;
  currency: string;
  price: string;
  priceAmount: number | null;
  offerPrice: string;
  offerPriceAmount: number | null;
  groupId: string;
  introEligible: boolean | null;
  fetchedAt: number;
};

const PLAN_MONTHS: Record<VipPlanId, number> = { month: 1, quarter: 3, year: 12 };
const PLAN_UNIT_LABEL: Record<VipPlanId, string> = { month: '/月', quarter: '/季', year: '/年' };
const PLAN_PERIOD_CN: Record<VipPlanId, string> = { month: '每月', quarter: '每季', year: '每年' };

const PRODUCT_CACHE_TTL_MS = 10 * 60_000;
let sharedIapPromise: Promise<ExpoIapModule> | null = null;
const cachedOffers = new Map<string, CachedAppleOffer>();
const inFlightProductLoads = new Map<string, Promise<Map<string, CachedAppleOffer>>>();

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label)), ms);
    promise.then(
      value => { clearTimeout(timer); resolve(value); },
      error => { clearTimeout(timer); reject(error); },
    );
  });
}

function isUserCancelledError(error: unknown): boolean {
  const code = typeof error === 'object' && error && 'code' in error ? String((error as { code?: unknown }).code ?? '') : '';
  return /^(user-cancelled|e_user_cancelled|usercancelled|cancelled)$/i.test(code);
}

function formatIapError(error: unknown, fallback: string): string {
  const rawMsg = error instanceof Error
    ? error.message
    : typeof error === 'object' && error && 'message' in error
      ? String((error as { message?: unknown }).message ?? '')
      : '';
  const rawCode = typeof error === 'object' && error && 'code' in error
    ? String((error as { code?: unknown }).code ?? '')
    : '';
  if (!rawMsg) return rawCode ? `${fallback}（${rawCode}）` : fallback;
  return rawCode && !rawMsg.includes(rawCode) ? `${rawMsg}（${rawCode}）` : rawMsg;
}

function parsePositiveAmount(value: unknown): number | null {
  const num = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(num) && num > 0 ? num : null;
}

function formatCnyCompact(amount: number): string {
  if (Number.isInteger(amount)) return `¥${amount}`;
  const rounded1 = Math.round(amount * 10) / 10;
  if (Math.abs(amount - rounded1) < 0.005) {
    return Number.isInteger(rounded1) ? `¥${rounded1}` : `¥${rounded1.toFixed(1)}`;
  }
  return `¥${amount.toFixed(2)}`;
}

function monthlyIntroOffer(product: ProductSubscriptionIOS): { displayPrice: string; amount: number | null } {
  const offer = product.subscriptionOffers?.find(item =>
    item.type === 'introductory'
    && (item.paymentMode === 'pay-as-you-go' || item.paymentMode === 'pay-up-front')
    && (!item.currency || item.currency === product.currency)
    && item.period?.unit === 'month' && item.period.value === 1
    && (item.numberOfPeriodsIOS ?? item.periodCount ?? 1) === 1
    && item.price > 0,
  );
  if (offer?.displayPrice) {
    return { displayPrice: offer.displayPrice, amount: parsePositiveAmount(offer.price) };
  }
  if ((product.introductoryPricePaymentModeIOS === 'pay-as-you-go' || product.introductoryPricePaymentModeIOS === 'pay-up-front')
    && product.introductoryPriceSubscriptionPeriodIOS === 'month'
    && (!product.introductoryPriceNumberOfPeriodsIOS || product.introductoryPriceNumberOfPeriodsIOS === '1')) {
    return {
      displayPrice: product.introductoryPriceIOS || '',
      amount: parsePositiveAmount(product.introductoryPriceAsAmountIOS),
    };
  }
  return { displayPrice: '', amount: null };
}

async function ensureIapConnected(): Promise<ExpoIapModule> {
  if (!sharedIapPromise) {
    sharedIapPromise = (async () => {
      const iap = await import('expo-iap');
      const ok = await withTimeout(iap.initConnection(), 10_000, '连接 App Store 超时');
      if (!ok) throw new Error('App Store connection unavailable');
      return iap;
    })().catch(error => {
      sharedIapPromise = null;
      throw error;
    });
  }
  return sharedIapPromise;
}

const DEV_PREVIEW_QUARTER_SKU = '__dev_preview_quarter';
const DEV_PREVIEW_YEAR_SKU = '__dev_preview_year';
const isDevPreviewSku = (sku: string) => __DEV__ && sku.startsWith('__dev_preview_');

function devPreviewOfferFor(sku: string): CachedAppleOffer | null {
  if (!__DEV__) return null;
  const priceAmount = sku === DEV_PREVIEW_QUARTER_SKU ? 24 : sku === DEV_PREVIEW_YEAR_SKU ? 78 : null;
  if (priceAmount === null) return null;
  return {
    productId: sku,
    currency: 'CNY',
    price: formatCnyCompact(priceAmount),
    priceAmount,
    offerPrice: '',
    offerPriceAmount: null,
    groupId: '',
    introEligible: false,
    fetchedAt: Date.now(),
  };
}

function resolveApplePlanEntries(status: VipStatus | null): ApplePlanEntry[] {
  if (Platform.OS !== 'ios' || !status) return [];
  const entries: ApplePlanEntry[] = [];
  const seen = new Set<string>();
  for (const plan of status.plans ?? []) {
    const sku = plan.appleProductId?.trim();
    if (!sku || seen.has(sku)) continue;
    seen.add(sku);
    entries.push({
      id: plan.id,
      productId: sku,
      label: plan.label || VIP_PLAN_LABELS[plan.id],
      shortLabel: plan.shortLabel || VIP_PLAN_SHORT_LABELS[plan.id],
      durationDays: plan.durationDays || VIP_PLAN_DURATIONS[plan.id],
      months: PLAN_MONTHS[plan.id],
      recommended: Boolean(plan.recommended),
    });
  }
  if (entries.length === 0 && status.appleProductId?.trim()) {
    entries.push({
      id: 'month',
      productId: status.appleProductId.trim(),
      label: VIP_PLAN_LABELS.month,
      shortLabel: VIP_PLAN_SHORT_LABELS.month,
      durationDays: VIP_PLAN_DURATIONS.month,
      months: 1,
      recommended: false,
    });
  }
  // In local __DEV__ builds, preview the 3-tier UI when production server hasn't configured quarter/year SKUs yet.
  if (__DEV__ && entries.length === 1 && entries[0].id === 'month') {
    entries.push(
      {
        id: 'quarter',
        productId: DEV_PREVIEW_QUARTER_SKU,
        label: VIP_PLAN_LABELS.quarter,
        shortLabel: VIP_PLAN_SHORT_LABELS.quarter,
        durationDays: VIP_PLAN_DURATIONS.quarter,
        months: 3,
        recommended: true,
      },
      {
        id: 'year',
        productId: DEV_PREVIEW_YEAR_SKU,
        label: VIP_PLAN_LABELS.year,
        shortLabel: VIP_PLAN_SHORT_LABELS.year,
        durationDays: VIP_PLAN_DURATIONS.year,
        months: 12,
        recommended: false,
      },
    );
  }
  return entries;
}

async function loadAppleOffers(
  productIds: string[],
  force = false,
): Promise<{ iap: ExpoIapModule; offers: Map<string, CachedAppleOffer> }> {
  const uniqueIds = [...new Set(productIds.map(id => id.trim()).filter(Boolean))];
  const realIds = uniqueIds.filter(id => !isDevPreviewSku(id));
  const previewMap = new Map<string, CachedAppleOffer>();
  for (const id of uniqueIds) {
    const mock = devPreviewOfferFor(id);
    if (mock) {
      previewMap.set(id, mock);
      cachedOffers.set(id, mock);
    }
  }
  const iap = await ensureIapConnected();
  if (!realIds.length) return { iap, offers: previewMap };

  const now = Date.now();
  if (!force && realIds.every(id => {
    const cached = cachedOffers.get(id);
    return cached && now - cached.fetchedAt < PRODUCT_CACHE_TTL_MS;
  })) {
    const snapshot = new Map<string, CachedAppleOffer>(previewMap);
    for (const id of realIds) {
      const cached = cachedOffers.get(id);
      if (cached) snapshot.set(id, cached);
    }
    return { iap, offers: snapshot };
  }

  const batchKey = realIds.slice().sort().join(',');
  if (!force && inFlightProductLoads.has(batchKey)) {
    const loaded = await inFlightProductLoads.get(batchKey)!;
    return { iap, offers: new Map([...previewMap, ...loaded]) };
  }

  const promise = (async () => {
    const products = await withTimeout(
      iap.fetchProducts({ skus: realIds, type: 'subs' }),
      12_000,
      '读取 App Store 订阅信息超时',
    );
    const loaded = new Map<string, CachedAppleOffer>(previewMap);
    for (const product of products ?? []) {
      if (product.platform !== 'ios' || product.type !== 'subs' || !realIds.includes(product.id)) continue;
      const price = product.displayPrice;
      if (!price?.trim()) continue;
      const priceAmount = parsePositiveAmount(product.price);
      const intro = price ? monthlyIntroOffer(product) : { displayPrice: '', amount: null };
      const previous = cachedOffers.get(product.id);
      const previousEligible =
        previous && previous.offerPrice === intro.displayPrice
          ? previous.introEligible
          : null;
      const offer: CachedAppleOffer = {
        productId: product.id,
        currency: product.currency ?? '',
        price,
        priceAmount,
        offerPrice: intro.displayPrice,
        offerPriceAmount: intro.amount,
        groupId: product.subscriptionGroupIdIOS ?? '',
        introEligible: previousEligible,
        fetchedAt: Date.now(),
      };
      cachedOffers.set(product.id, offer);
      loaded.set(product.id, offer);
    }
    // A fresh StoreKit response can omit a previously cached product.
    for (const id of realIds) {
      if (!loaded.has(id)) cachedOffers.delete(id);
    }
    return loaded;
  })().finally(() => {
    if (inFlightProductLoads.get(batchKey) === promise) {
      inFlightProductLoads.delete(batchKey);
    }
  });

  inFlightProductLoads.set(batchKey, promise);
  return { iap, offers: await promise };
}

/**
 * Silently warm up StoreKit connection and product pricing before the user opens the VIP page.
 */
export function preloadAppleVipProduct(productIds?: string | string[] | null) {
  if (Platform.OS !== 'ios' || !productIds) return;
  const list = (Array.isArray(productIds) ? productIds : [productIds])
    .map(item => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean);
  if (!list.length) return;
  void loadAppleOffers(list).then(({ iap, offers }) => {
    for (const offer of offers.values()) {
      if (offer.offerPrice && offer.groupId && offer.introEligible === null) {
        void withTimeout(iap.isEligibleForIntroOfferIOS(offer.groupId), 8_000, 'intro-timeout')
          .then(eligible => {
            const currentOffer = cachedOffers.get(offer.productId);
            if (currentOffer) {
              cachedOffers.set(offer.productId, { ...currentOffer, introEligible: Boolean(eligible) });
            }
          })
          .catch(() => {});
      }
    }
  }).catch(() => {});
}

function splitDisplayPrice(raw: string): { prefix: string; amount: string } {
  const trimmed = raw.trim();
  const match = /^([^\d.,]+)?([\d.,]+.*)$/.exec(trimmed);
  if (!match) return { prefix: '', amount: trimmed };
  return { prefix: (match[1] ?? '').trim(), amount: match[2] ?? trimmed };
}

export interface ApplePlanQuote extends ApplePlanEntry {
  currency: string;
  price: string;
  priceAmount: number | null;
  introPrice: string;
  introPriceAmount: number | null;
  showIntroOffer: boolean;
  activePrice: string;
  activeAmount: number | null;
  priceParts: { prefix: string; amount: string } | null;
  monthlyEquivalentText: string;
  perPersonMonthlyText: string;
  isCurrentPlan: boolean;
  loaded: boolean;
}

export interface AppleVipSubscriptionController {
  appleSubscribed: boolean;
  activePlanId: VipPlanId | null;
  pendingPlan: ApplePlanEntry | null;
  canChangePlan: boolean;
  storeReady: boolean;
  plans: ApplePlanQuote[];
  selectedPlanId: VipPlanId;
  selectedPlan: ApplePlanQuote | null;
  selectPlan: (planId: VipPlanId) => void;
  price: string;
  introPrice: string;
  showIntroOffer: boolean;
  activePrice: string;
  priceParts: { prefix: string; amount: string } | null;
  loadingProduct: boolean;
  loadFailed: boolean;
  notice: NoticeState;
  busyAction: BusyAction;
  isBusy: boolean;
  buy: () => Promise<void>;
  restore: (source?: NoticeSource) => Promise<void>;
  manageSubscriptions: (source?: NoticeSource) => Promise<void>;
  retryLoad: () => void;
}

export function useAppleVipSubscription({
  status,
  isVipActive,
  onLogin,
  onRefresh,
}: {
  status: VipStatus | null;
  isVipActive: boolean;
  onLogin: () => void;
  onRefresh: () => void;
}): AppleVipSubscriptionController {
  const planEntries = useMemo(() => resolveApplePlanEntries(status), [status]);
  const skuKey = useMemo(() => planEntries.map(item => item.productId).join(','), [planEntries]);
  const allowedProductIds = useMemo(() => new Set(planEntries.map(item => item.productId)), [planEntries]);

  const [store, setStore] = useState<ExpoIapModule>();
  const [offersMap, setOffersMap] = useState<Map<string, CachedAppleOffer>>(() => {
    const map = new Map<string, CachedAppleOffer>();
    for (const entry of planEntries) {
      const cached = cachedOffers.get(entry.productId);
      if (cached) map.set(entry.productId, cached);
    }
    return map;
  });
  const [storeActive, setStoreActive] = useState<{
    token: string;
    productId: string;
    nextProductId?: string | null;
  } | null>(null);
  const planRevision = useRef(0);
  const [managementRevision, setManagementRevision] = useState(0);
  const [loadingProduct, setLoadingProduct] = useState(() =>
    planEntries.length > 0 && planEntries.some(entry => !cachedOffers.has(entry.productId)),
  );
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [notice, setNotice] = useState<NoticeState>(null);
  const [busyAction, setBusyAction] = useState<BusyAction>(null);
  const [selectedPlanId, setSelectedPlanId] = useState<VipPlanId>(() => {
    const preferred = planEntries.find(item => item.recommended) ?? planEntries[0];
    return preferred?.id ?? 'month';
  });
  const userTouchedSelection = useRef(false);

  const aliveRef = useRef(true);
  const current = useRef(status);
  current.current = status;
  const refresh = useRef(onRefresh);
  refresh.current = onRefresh;
  const allowedRef = useRef(allowedProductIds);
  allowedRef.current = allowedProductIds;

  const appleExpiresAt = status?.appleSubscriptionExpiresAt ?? 0;
  const appleSubscribed = Boolean(planEntries.length > 0 && appleExpiresAt > Date.now());
  const storeActiveProductId = storeActive && storeActive.token === status?.appleAccountToken?.toLowerCase()
    ? storeActive.productId : null;
  const activeProductId = appleSubscribed
    ? (status?.appleActiveProductId ?? storeActiveProductId ?? (planEntries.length === 1 ? planEntries[0].productId : null))
    : null;
  const activePlanId: VipPlanId | null = useMemo(() => {
    if (!appleSubscribed) return null;
    const matched = activeProductId ? planEntries.find(item => item.productId === activeProductId) : null;
    return matched?.id ?? null;
  }, [appleSubscribed, activeProductId, planEntries]);

  const pendingPlan = activePlanId && storeActiveProductId === activeProductId
    ? planEntries.find(entry => entry.id !== activePlanId && !isDevPreviewSku(entry.productId)
      && entry.productId === storeActive?.nextProductId) ?? null
    : null;

  // An Apple renewal preference belongs to the currently entitled account.
  // Never infer it from a tapped card or from dismissing the system sheet.
  const refreshStorePlan = useCallback(async (iap: ExpoIapModule) => {
    const revision = ++planRevision.current;
    const token = current.current?.appleAccountToken?.toLowerCase();
    if (!token) return;
    const items = await iap.getAvailablePurchases({ onlyIncludeActiveItemsIOS: true });
    const active = items.find(item => 'appAccountToken' in item
      && item.appAccountToken?.toLowerCase() === token && allowedRef.current.has(item.productId));
    if (!aliveRef.current || revision !== planRevision.current) return;
    if (!active) {
      setStoreActive(null);
      return;
    }

    let renewal = 'renewalInfoIOS' in active ? active.renewalInfoIOS : null;
    // The transaction can still carry the old preference after a crossgrade.
    try {
      const statuses = await iap.subscriptionStatusIOS(active.productId);
      if (statuses.length === 1 && statuses[0].renewalInfo) renewal = statuses[0].renewalInfo;
    } catch { /* Fall back to the matching transaction's renewal information. */ }
    if (!aliveRef.current || revision !== planRevision.current) return;
    const nextProductId = renewal?.willAutoRenew
      ? renewal.autoRenewPreference ?? renewal.pendingUpgradeProductId : null;
    setStoreActive({ token, productId: active.productId, nextProductId });
  }, []);

  // StoreKit can publish a new preference several seconds after dismissal.
  useEffect(() => {
    if (!managementRevision || !store || !appleSubscribed) return;
    const timers = [3500, 14000].map(ms => setTimeout(() => {
      void refreshStorePlan(store).catch(() => {});
    }, ms));
    return () => timers.forEach(timer => clearTimeout(timer));
  }, [managementRevision, store, appleSubscribed, status?.appleAccountToken, refreshStorePlan]);

  const verifying = useRef(new Map<string, Promise<VerifyOutcome>>());
  const verifiedIds = useRef(new Set<string>());

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  // Build visible plans: once StoreKit finishes loading, hide SKUs that are not yet approved/returned by StoreKit.
  const visibleEntries = useMemo(() => {
    if (loadingProduct || loadFailed || offersMap.size === 0) return planEntries;
    const loadedEntries = planEntries.filter(entry => offersMap.has(entry.productId));
    return loadedEntries.length > 0 ? loadedEntries : planEntries;
  }, [planEntries, loadingProduct, loadFailed, offersMap]);

  // All three SKUs have the same Apple service level. A different term is a
  // renewal preference, not an immediate purchase or a prorated upgrade.
  const canChangePlan = appleSubscribed && !!activePlanId && !loadingProduct && !loadFailed
    && visibleEntries.some(entry => entry.id === activePlanId)
    && visibleEntries.some(entry => entry.id !== activePlanId && !isDevPreviewSku(entry.productId));

  useEffect(() => {
    const choices = visibleEntries.filter(entry => entry.id !== activePlanId);
    if (userTouchedSelection.current && choices.some(entry => entry.id === selectedPlanId)) return;
    const preferred = choices.find(entry => entry.id === pendingPlan?.id)
      ?? choices.find(entry => entry.recommended) ?? choices[0];
    if (preferred && preferred.id !== selectedPlanId) setSelectedPlanId(preferred.id);
  }, [visibleEntries, selectedPlanId, activePlanId, pendingPlan]);

  async function verify(iap: ExpoIapModule, purchase: Purchase): Promise<VerifyOutcome> {
    const account = current.current;
    if (!account?.appleAccountToken || isDevPreviewSku(purchase.productId) || !allowedRef.current.has(purchase.productId)) return 'ignored';
    const token = account.appleAccountToken.toLowerCase();
    if (!purchase.purchaseToken) return 'missing_token';
    if ('appAccountToken' in purchase && purchase.appAccountToken && purchase.appAccountToken.toLowerCase() !== token) {
      return 'account_mismatch';
    }
    const key = token + ':' + purchase.id;
    if (verifiedIds.current.has(key)) return 'verified';
    const previous = verifying.current.get(key);
    if (previous) return previous;
    const confirmation = (async (): Promise<VerifyOutcome> => {
      await vipRequest('apple-purchase', { transaction: purchase.purchaseToken });
      for (const [id, offer] of cachedOffers.entries()) {
        cachedOffers.set(id, { ...offer, introEligible: false });
      }
      if (aliveRef.current) {
        ++planRevision.current;
        setStoreActive(previous => previous?.token === token && previous.productId === purchase.productId
          ? previous : { token, productId: purchase.productId });
        setOffersMap(previous => new Map([...previous].map(([id, offer]) => [id, { ...offer, introEligible: false }])));
      }
      refresh.current();
      await iap.finishTransaction({ purchase, isConsumable: false });
      verifiedIds.current.add(key);
      return current.current?.appleAccountToken?.toLowerCase() === token ? 'verified' : 'ignored';
    })();
    verifying.current.set(key, confirmation);
    try {
      return await confirmation;
    } finally {
      verifying.current.delete(key);
    }
  }

  useEffect(() => {
    const skus = skuKey ? skuKey.split(',').filter(Boolean) : [];
    if (!skus.length) return;
    let alive = true;
    let quoteRevision = 0;
    let updated: { remove(): void } | undefined;
    let errors: { remove(): void } | undefined;
    let appState: { remove(): void } | undefined;

    const refreshOffers = async (force: boolean) => {
      const revision = ++quoteRevision;
      const { iap, offers } = await loadAppleOffers(skus, force);
      if (!alive || revision !== quoteRevision) return null;
      setOffersMap(new Map(offers));
      setLoadingProduct(false);
      setLoadFailed(offers.size === 0);

      void refreshStorePlan(iap).catch(() => {});

      const checkedGroups = new Set<string>();
      for (const offer of offers.values()) {
        if (offer.offerPrice && offer.groupId && !checkedGroups.has(offer.groupId) && (force || offer.introEligible === null)) {
          checkedGroups.add(offer.groupId);
          void withTimeout(iap.isEligibleForIntroOfferIOS(offer.groupId), 8_000, 'intro-timeout')
            .then(eligible => {
              const ok = Boolean(eligible);
              for (const [id, item] of cachedOffers.entries()) {
                if (item.groupId === offer.groupId) {
                  cachedOffers.set(id, { ...item, introEligible: ok });
                }
              }
              if (alive && revision === quoteRevision) {
                const next = new Map<string, CachedAppleOffer>();
                for (const sku of offers.keys()) {
                  const latest = cachedOffers.get(sku);
                  if (latest) next.set(sku, latest);
                }
                setOffersMap(next);
              }
            })
            .catch(() => {});
        }
      }
      return iap;
    };

    const forceReload = reloadNonce > 0;
    if (forceReload || skus.some(sku => !cachedOffers.has(sku))) {
      setLoadingProduct(true);
    }
    setLoadFailed(false);

    void (async () => {
      const iap = await ensureIapConnected();
      if (!alive) return;
      // Restore and manage must remain usable even if the store catalog is unavailable.
      setStore(iap);

      updated = iap.purchaseUpdatedListener(purchase => {
        void verify(iap, purchase).then(outcome => {
          if (!alive) return;
          setBusyAction(null);
          if (outcome === 'verified') {
            setNotice({ tone: 'success', text: '订阅已确认，VIP 权益已生效', source: 'buy' });
          } else if (outcome === 'account_mismatch') {
            setNotice({ tone: 'warn', text: '当前 Apple ID 的订阅已绑定其他异起看账号，请切换原账号或在「管理订阅」中查看', source: 'buy' });
          } else if (outcome === 'missing_token') {
            setNotice({ tone: 'warn', text: '未获取到 Apple 交易凭证，请点击「恢复购买」重试', source: 'buy' });
          }
        }).catch(e => {
          if (alive) {
            setBusyAction(null);
            setNotice({ tone: 'warn', text: formatIapError(e, '交易确认中，可稍后点击“恢复购买”同步'), source: 'buy' });
          }
        });
      });

      errors = iap.purchaseErrorListener(error => {
        if (!alive) return;
        setBusyAction(null);
        if (!isUserCancelledError(error)) {
          setNotice({ tone: 'warn', text: formatIapError(error, '购买未完成，请重试'), source: 'buy' });
        }
      });

      appState = AppState.addEventListener('change', nextState => {
        if (nextState === 'active') {
          void refreshOffers(true).catch(() => {});
        }
      });

      await refreshOffers(forceReload);
    })().catch(error => {
      if (alive) {
        setLoadingProduct(false);
        setOffersMap(new Map());
        setLoadFailed(true);
        setNotice({
          tone: 'warn',
          source: 'buy',
          text: error instanceof Error && error.message.includes('App Store')
            ? error.message
            : '暂时无法连接 App Store，请检查网络后重试',
        });
      }
    });

    return () => {
      alive = false;
      ++planRevision.current;
      updated?.remove();
      errors?.remove();
      appState?.remove();
    };
  }, [skuKey, reloadNonce, status?.appleAccountToken, refreshStorePlan]);

  const plans: ApplePlanQuote[] = useMemo(() => {
    return visibleEntries.map(entry => {
      const offer = offersMap.get(entry.productId);
      const currency = offer?.currency ?? '';
      const price = offer?.price ?? '';
      const priceAmount = offer?.priceAmount ?? null;
      const introPrice = offer?.introEligible ? offer.offerPrice : '';
      const introPriceAmount = offer?.introEligible ? offer.offerPriceAmount : null;
      const showIntroOffer = Boolean(entry.id === 'month' && introPrice && !appleSubscribed);
      const activePrice = showIntroOffer ? introPrice : price;
      const activeAmount = showIntroOffer ? introPriceAmount : priceAmount;
      const priceParts = activePrice ? splitDisplayPrice(activePrice) : null;
      const isCny = currency.toUpperCase() === 'CNY';

      const monthlyAmount = isCny && priceAmount ? priceAmount / entry.months : null;
      const monthlyEquivalentText = monthlyAmount && entry.months > 1
        ? `折合 ${formatCnyCompact(monthlyAmount)}/月`
        : '';
      const perPersonMonthlyText = showIntroOffer
        ? (isCny && introPriceAmount ? `首月人均 ${formatCnyCompact(introPriceAmount / 2)}` : '')
        : monthlyAmount ? `人均 ${formatCnyCompact(monthlyAmount / 2)}/月` : '';

      const isCurrentPlan = Boolean(appleSubscribed && activePlanId === entry.id);

      return {
        ...entry,
        currency,
        price,
        priceAmount,
        introPrice,
        introPriceAmount,
        showIntroOffer,
        activePrice,
        activeAmount,
        priceParts,
        monthlyEquivalentText,
        perPersonMonthlyText,
        isCurrentPlan,
        loaded: Boolean(offer && price),
      };
    });
  }, [visibleEntries, offersMap, appleSubscribed, activePlanId]);

  const preferredId = !userTouchedSelection.current && pendingPlan ? pendingPlan.id : selectedPlanId;
  const selectedPlan = plans.find(item => item.id === preferredId && !item.isCurrentPlan)
    ?? plans.find(item => item.recommended && !item.isCurrentPlan)
    ?? plans.find(item => !item.isCurrentPlan) ?? null;

  function selectPlan(planId: VipPlanId) {
    const target = plans.find(item => item.id === planId);
    if (!target || target.isCurrentPlan) return;
    haptics.selection();
    userTouchedSelection.current = true;
    setSelectedPlanId(planId);
  }

  function retryLoad() {
    if (loadingProduct) return;
    setNotice(null);
    setReloadNonce(value => value + 1);
  }

  async function buy() {
    if (!status) return;
    if (!status.signedIn) {
      void mobileTelemetry.track('vip:checkout_click', {
        action: 'login_gate',
        outcome: 'login_gate',
        source: 'vip_panel',
        planId: selectedPlan?.id ?? 'month',
        signedIn: false,
        isVip: false,
      });
      onLogin();
      return;
    }
    if (!status.appleAccountToken) {
      setNotice({ tone: 'warn', text: '正在同步账号订阅标识，请稍后重试', source: 'buy' });
      refresh.current();
      return;
    }
    if (loadFailed) {
      retryLoad();
      return;
    }
    if (!selectedPlan?.productId || !selectedPlan.loaded) {
      setNotice({ tone: 'warn', text: '暂未加载到订阅商品，请稍后重试', source: 'buy' });
      return;
    }
    if (isDevPreviewSku(selectedPlan.productId)) {
      setNotice({ tone: 'info', text: '本地 UI 预览模式：在 App Store Connect 与服务端配置正式商品 ID 后即可发起真实订阅', source: 'buy' });
      return;
    }
    if (busyAction) return;
    if (appleSubscribed) {
      // Apple owns the final selection. Dismissing the sheet does not prove a change.
      return manageSubscriptions('buy');
    }
    void mobileTelemetry.track('vip:checkout_click', {
      action: 'apple_iap',
      outcome: isVipActive ? 'renew' : 'first_buy',
      source: 'vip_panel',
      planId: selectedPlan.id,
      signedIn: true,
      isVip: isVipActive,
    }).then(() => mobileTelemetry.flush());
    setBusyAction('buy');
    setNotice(null);
    const startedAt = Date.now();
    try {
      const iap = store ?? await ensureIapConnected();
      if (!store && aliveRef.current) setStore(iap);
      const result = await iap.requestPurchase({
        type: 'subs',
        request: { apple: { sku: selectedPlan.productId, appAccountToken: status.appleAccountToken } },
      });
      const purchases = Array.isArray(result) ? result : result ? [result] : [];
      if (purchases.length > 0) {
        const outcomes = await Promise.all(purchases.map(item => verify(iap, item)));
        if (!aliveRef.current) return;
        if (outcomes.includes('verified')) {
          setNotice({
            tone: 'success',
            text: '订阅已确认，VIP 权益已生效',
            source: 'buy',
          });
        } else if (outcomes.includes('account_mismatch')) {
          setNotice({ tone: 'warn', text: '当前 Apple ID 的订阅已绑定其他异起看账号，请切换原账号或在「管理订阅」中查看', source: 'buy' });
        } else if (outcomes.includes('missing_token')) {
          setNotice({ tone: 'warn', text: '未获取到 Apple 交易凭证，请点击「恢复购买」重试', source: 'buy' });
        } else {
          setNotice({ tone: 'warn', text: '未匹配到当前订阅商品，请点击「恢复购买」或重试', source: 'buy' });
        }
      } else if (aliveRef.current) {
        setNotice({ tone: 'warn', text: '未能拉起 Apple 订阅确认页，请检查当前 Apple ID / 沙盒状态或点击「管理订阅」查看', source: 'buy' });
      }
    } catch (e) {
      if (aliveRef.current) {
        if (isUserCancelledError(e)) {
          setNotice({
            tone: Date.now() - startedAt < 450 ? 'warn' : 'info',
            source: 'buy',
            text: Date.now() - startedAt < 450
              ? '未能弹出 Apple 订阅确认页（系统立即取消），请检查 Apple 账户 / 沙盒状态后重试'
              : '已取消本次订阅',
          });
        } else {
          setNotice({ tone: 'warn', text: formatIapError(e, '订阅未完成，请重试'), source: 'buy' });
        }
      }
    } finally {
      if (aliveRef.current) setBusyAction(null);
    }
  }

  async function restore(source: NoticeSource = 'buy') {
    if (!status) return;
    if (!status.signedIn) {
      onLogin();
      return;
    }
    if (!status.appleAccountToken) {
      setNotice({ tone: 'warn', text: '正在同步账号订阅标识，请稍后重试', source });
      refresh.current();
      return;
    }
    if (!store || busyAction) return;
    setBusyAction('restore');
    setNotice(null);
    try {
      await store.syncIOS();
      const purchases = await store.getAvailablePurchases({ onlyIncludeActiveItemsIOS: true });
      const outcomes = await Promise.all(purchases.map(purchase => verify(store, purchase)));
      if (aliveRef.current) {
        if (outcomes.includes('verified')) {
          setNotice({ tone: 'success', text: '已恢复订阅，VIP 权益已同步', source });
        } else if (outcomes.includes('account_mismatch')) {
          setNotice({ tone: 'warn', text: '检测到当前 Apple ID 有生效订阅，但已绑定到其他异起看账号', source });
        } else if (outcomes.includes('missing_token')) {
          setNotice({ tone: 'warn', text: '未获取到 Apple 交易凭证，请稍后重试', source });
        } else {
          setNotice({ tone: 'info', text: '当前账号暂无可恢复的 App Store 订阅', source });
        }
      }
    } catch (e) {
      if (aliveRef.current) {
        setNotice({ tone: 'warn', text: formatIapError(e, '暂时无法恢复购买，请稍后重试'), source });
      }
    } finally {
      if (aliveRef.current) setBusyAction(null);
    }
  }

  async function manageSubscriptions(source: NoticeSource = 'buy') {
    if (!store || busyAction) return;
    setBusyAction('manage');
    setNotice(null);
    try {
      await store.showManageSubscriptionsIOS();
      if (aliveRef.current) {
        refresh.current();
        void refreshStorePlan(store).catch(() => {});
        setManagementRevision(value => value + 1);
      }
    } catch {
      if (aliveRef.current) {
        setNotice({ tone: 'warn', text: '暂时无法打开系统订阅管理，可在 iPhone 设置中管理', source });
      }
    } finally {
      if (aliveRef.current) setBusyAction(null);
    }
  }

  const price = selectedPlan?.price ?? '';
  const introPrice = selectedPlan?.introPrice ?? '';
  const showIntroOffer = Boolean(selectedPlan?.showIntroOffer);
  const activePrice = selectedPlan?.activePrice ?? '';
  const priceParts = selectedPlan?.priceParts ?? null;
  const isBusy = busyAction !== null;

  return {
    appleSubscribed,
    activePlanId,
    pendingPlan,
    canChangePlan,
    storeReady: Boolean(store),
    plans,
    selectedPlanId: selectedPlan?.id ?? 'month',
    selectedPlan,
    selectPlan,
    price,
    introPrice,
    showIntroOffer,
    activePrice,
    priceParts,
    loadingProduct,
    loadFailed,
    notice,
    busyAction,
    isBusy,
    buy,
    restore,
    manageSubscriptions,
    retryLoad,
  };
}

export function VipAppleNoticeBanner({
  notice,
  loadFailed,
  onRetry,
}: {
  notice: NoticeState;
  loadFailed?: boolean;
  onRetry?: () => void;
}) {
  if (!notice) return null;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[
        styles.noticeBanner,
        notice.tone === 'success' && styles.noticeSuccess,
        notice.tone === 'warn' && styles.noticeWarn,
      ]}
    >
      {notice.tone === 'success' ? (
        <CheckCircle2 size={15} color={colors.done} strokeWidth={2} />
      ) : (
        <AlertCircle size={15} color={notice.tone === 'warn' ? '#F7BA8A' : colors.muted} strokeWidth={2} />
      )}
      <Text
        style={[
          styles.noticeText,
          notice.tone === 'success' && styles.noticeSuccessText,
          notice.tone === 'warn' && styles.noticeWarnText,
        ]}
      >
        {notice.text}
      </Text>
      {loadFailed && onRetry && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="重新加载"
          onPress={onRetry}
          hitSlop={8}
          style={({ pressed }) => [styles.retryInline, pressed && styles.pressed]}
        >
          <RefreshCw size={12} color={colors.accent} />
          <Text style={styles.retryInlineText}>重试</Text>
        </Pressable>
      )}
    </View>
  );
}

export function VipAppleActions({
  status,
  isVipActive,
  apple,
}: {
  status: VipStatus;
  isVipActive: boolean;
  apple: AppleVipSubscriptionController;
}) {
  const {
    appleSubscribed,
    canChangePlan,
    storeReady,
    plans,
    selectedPlan,
    selectPlan,
    price,
    introPrice,
    showIntroOffer,
    activePrice,
    priceParts,
    loadingProduct,
    loadFailed,
    notice,
    busyAction,
    isBusy,
    buy,
    restore,
    retryLoad,
  } = apple;

  // Existing subscribers can still manage or restore even when no alternatives are available.
  if (appleSubscribed && !canChangePlan) {
    return notice && notice.source !== 'footer' ? (
      <VipAppleNoticeBanner notice={notice} loadFailed={loadFailed} onRetry={retryLoad} />
    ) : null;
  }

  const isMultiPlan = plans.length > 1;
  const isPartnerSharedOnly = isVipActive && status.vipSource === 'partner';
  const hasOwnNonAppleVip = isVipActive && !appleSubscribed && !isPartnerSharedOnly;
  const unit = selectedPlan ? PLAN_UNIT_LABEL[selectedPlan.id] : '/月';
  const planName = selectedPlan?.label ?? '双人 VIP';
  const isPendingSelection = !!apple.pendingPlan && apple.pendingPlan.id === selectedPlan?.id;

  const ctaLabel = !status.signedIn
    ? activePrice
      ? showIntroOffer
        ? `登录后开通 · 首月 ${introPrice}`
        : `登录后开通${planName} · ${price}${unit}`
      : '登录后开通 VIP'
    : loadingProduct && !price
      ? '正在获取 App Store 价格…'
      : loadFailed && !price
        ? '重新获取订阅信息'
        : !price
          ? '立即开通'
          : appleSubscribed
            ? isPendingSelection ? '管理 Apple 订阅' : `前往 Apple 选择${planName}`
            : isPartnerSharedOnly
              ? showIntroOffer
                ? `自行开通 · 首月 ${introPrice}`
                : `自行开通${planName} · ${price}${unit}`
              : hasOwnNonAppleVip
                ? showIntroOffer
                  ? `叠加订阅 · 首月 ${introPrice}`
                  : `叠加订阅${planName} · ${price}${unit}`
                : showIntroOffer
                  ? `立即开通 · 首月 ${introPrice}`
                  : `订阅${planName} · ${price}${unit}`;

  const renewalText = selectedPlan && price
    ? appleSubscribed
      ? '价格与生效日期以 Apple 确认为准'
      : `${showIntroOffer ? '次月起' : ''}${PLAN_PERIOD_CN[selectedPlan.id]} ${price} 自动续订，可随时取消`
    : '';
  const hasPreviewPrices = plans.some(plan => isDevPreviewSku(plan.productId));
  const year = plans.find(plan => plan.id === 'year');
  const yearlyRate = year?.priceAmount ? year.priceAmount / year.months : null;
  const yearIsBestValue = yearlyRate !== null && !!year?.currency && plans.length > 1
    && plans.every(plan => plan.id === 'year' || (
      plan.currency === year.currency && plan.priceAmount !== null && plan.priceAmount / plan.months > yearlyRate
    ));

  const planSubtitle = !price && loadingProduct
    ? '正在获取 App Store 方案信息…'
    : !price && loadFailed
      ? '暂时无法获取 App Store 价格，请重试'
      : appleSubscribed && canChangePlan
        ? apple.pendingPlan
          ? `下次续订将切换为${apple.pendingPlan.shortLabel}`
          : '切换周期后，新方案将在下次续订时生效'
        : isPartnerSharedOnly
          ? '当前已享伴侣共享 VIP · 可自行开通独立生效'
          : '';

  return (
    <View style={styles.planCard}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants">
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id="iosVipPlanGlow" cx="92%" cy="8%" rx="60%" ry="70%">
              <Stop offset="0" stopColor="#F97316" stopOpacity={0.14} />
              <Stop offset="1" stopColor="#F97316" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#iosVipPlanGlow)" />
        </Svg>
      </View>

      {isMultiPlan ? (
        <>
          <View style={styles.multiHeader}>
            <Text style={styles.planTitle}>
              {appleSubscribed ? '切换订阅周期' : '选择会员套餐'}
            </Text>
            {!!planSubtitle && <Text style={styles.planMeta}>{planSubtitle}</Text>}
          </View>

          {/* 3-tier selectable plan grid */}
          <View style={styles.tierRow}>
            {plans.map(plan => {
              const selected = selectedPlan?.id === plan.id;
              const disabledTier = plan.isCurrentPlan;
              const isHighlightBadge = plan.recommended && !appleSubscribed && !plan.showIntroOffer;
              const badgeText = plan.isCurrentPlan ? '当前方案'
                : plan.id === apple.pendingPlan?.id ? '下期生效'
                : plan.showIntroOffer ? '首月特惠'
                  : isHighlightBadge ? '推荐'
                    : plan.id === 'year' && yearIsBestValue ? '月均最低' : '';
              const middleLine = !plan.loaded
                ? (loadFailed ? '暂不可用' : '读取中…')
                : plan.showIntroOffer
                  ? `续费 ${plan.price}`
                  : plan.monthlyEquivalentText || `${PLAN_PERIOD_CN[plan.id]}续订`;
              const bottomLine = plan.perPersonMonthlyText || (plan.showIntroOffer ? '按月续订' : '两人共享');

              return (
                <Pressable
                  key={plan.id}
                  testID={`vip-apple-plan-${plan.id}`}
                  accessibilityRole="radio"
                  accessibilityState={{ selected, disabled: disabledTier }}
                  accessibilityLabel={[plan.label, badgeText, plan.activePrice, middleLine, bottomLine].filter(Boolean).join('，')}
                  disabled={disabledTier}
                  onPress={() => selectPlan(plan.id)}
                  style={({ pressed }) => [
                    styles.tierCard,
                    selected && styles.tierCardSelected,
                    disabledTier && styles.tierCardDisabled,
                    pressed && !disabledTier && styles.pressed,
                  ]}
                >
                  {!!badgeText && (
                    <View
                      style={[
                        styles.tierBadge,
                        plan.isCurrentPlan
                          ? styles.tierBadgeCurrent
                          : isHighlightBadge
                            ? styles.tierBadgeRecommended
                            : styles.tierBadgeSavings,
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        style={[
                          styles.tierBadgeText,
                          plan.isCurrentPlan
                            ? styles.tierBadgeCurrentText
                            : isHighlightBadge
                              ? styles.tierBadgeRecommendedText
                              : styles.tierBadgeSavingsText,
                        ]}
                      >
                        {badgeText}
                      </Text>
                    </View>
                  )}

                  {selected && !disabledTier && (
                    <View style={styles.tierCheckDot}>
                      <Check size={9} color="#261206" strokeWidth={3} />
                    </View>
                  )}

                  <Text style={[styles.tierName, selected && styles.tierNameSelected]} numberOfLines={1} adjustsFontSizeToFit>
                    {plan.label}
                  </Text>

                  {plan.priceParts ? (
                    <View style={styles.tierPriceWrap}>
                      {!!plan.priceParts.prefix && (
                        <Text style={[styles.tierCurrency, selected && styles.tierCurrencySelected]}>
                          {plan.priceParts.prefix}
                        </Text>
                      )}
                      <Text
                        style={[styles.tierPrice, selected && styles.tierPriceSelected]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                      >
                        {plan.priceParts.amount}
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.tierSkeleton} />
                  )}

                  <Text style={[styles.tierSub, selected && styles.tierSubSelected]} numberOfLines={1} adjustsFontSizeToFit>
                    {middleLine}
                  </Text>
                  <Text
                    style={[
                      styles.tierFoot,
                      selected && styles.tierFootSelected,
                      plan.isCurrentPlan && styles.tierFootCurrent,
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {bottomLine}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : (
        /* Single-plan fallback (before Quarter/Year SKUs are approved & enabled) */
        <View style={styles.planHeader}>
          <View style={styles.planTitleRow}>
            <Text style={styles.planTitle} numberOfLines={1}>
              {planName}
            </Text>
            <View style={[styles.tag, showIntroOffer ? styles.tagPromo : styles.tagSoft]}>
              <Text style={[styles.tagText, showIntroOffer ? styles.tagPromoText : styles.tagSoftText]}>
                {showIntroOffer ? '首月特惠' : '双人共享'}
              </Text>
            </View>
          </View>

          <View style={styles.planDetailRow}>
            <View style={styles.planInfo}>
              <Text style={styles.planHighlight}>
                {selectedPlan?.perPersonMonthlyText || '房间不限时长'}
              </Text>
              {!!planSubtitle && <Text style={styles.planMeta}>{planSubtitle}</Text>}
            </View>

            <View style={styles.priceCol}>
              {loadingProduct && !priceParts ? (
                <View style={styles.priceSkeletonWrap} accessible accessibilityLabel="正在加载价格">
                  <View style={styles.priceSkeletonMain} />
                  <View style={styles.priceSkeletonSub} />
                </View>
              ) : priceParts ? (
                <>
                  <View style={styles.priceWrap}>
                    {!!priceParts.prefix && <Text style={styles.priceCurrency}>{priceParts.prefix}</Text>}
                    <Text style={styles.priceValue} numberOfLines={1}>{priceParts.amount}</Text>
                    <Text style={styles.priceUnit}>{showIntroOffer ? '/首月' : unit}</Text>
                  </View>
                  {(showIntroOffer || !!selectedPlan?.monthlyEquivalentText) && (
                    <Text style={[styles.priceHint, showIntroOffer && styles.priceHintRenewal]}>
                      {showIntroOffer ? `之后 ${price}/月` : selectedPlan?.monthlyEquivalentText}
                    </Text>
                  )}
                </>
              ) : loadFailed ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="重新获取价格"
                  onPress={retryLoad}
                  hitSlop={8}
                  style={({ pressed }) => [styles.retryChip, pressed && styles.pressed]}
                >
                  <RefreshCw size={12} color={colors.accent} />
                  <Text style={styles.retryChipText}>重试</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </View>
      )}

      {/* Reassuring non-Apple VIP stacking notice (neutral & Apple Guideline compliant) */}
      {hasOwnNonAppleVip && (
        <View style={styles.stackingNote}>
          <Text style={styles.stackingNoteText}>
            当前账号已有生效中的会员有效期，继续订阅将按周期自动续费，原有剩余时长自动顺延累加。
          </Text>
        </View>
      )}

      {/* Primary subscribe / change term CTA */}
      <Pressable
        testID="vip-apple-purchase"
        accessibilityRole="button"
        accessibilityLabel={ctaLabel}
        accessibilityState={{ busy: busyAction === 'buy', disabled: isBusy || (loadingProduct && !price && status.signedIn) }}
        disabled={isBusy || (loadingProduct && !price && status.signedIn)}
        onPress={() => void buy()}
        style={({ pressed }) => [
          styles.ctaButton,
          pressed && styles.ctaButtonPressed,
          (isBusy || (loadingProduct && !price && status.signedIn)) && styles.ctaDisabled,
        ]}
      >
        <View style={[styles.ctaInner, busyAction === 'buy' && styles.hidden]}>
          <Crown size={17} color={colors.accentButton.ink} strokeWidth={2.2} />
          <Text style={styles.ctaText} numberOfLines={1} adjustsFontSizeToFit>
            {ctaLabel}
          </Text>
        </View>
        {busyAction === 'buy' && (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
            <ActivityIndicator size="small" color={colors.accentButton.ink} />
          </View>
        )}
      </Pressable>

      {!!renewalText && (
        <Text
          style={styles.planFoot}
          numberOfLines={appleSubscribed ? 1 : undefined}
          adjustsFontSizeToFit={appleSubscribed}
          minimumFontScale={0.85}
        >
          {renewalText}
        </Text>
      )}
      {hasPreviewPrices && <Text style={styles.planFoot}>开发预览 · 季卡和年卡为示例价格，无法购买</Text>}

      {/* Secondary Inline Action: Restore Purchase (only when not already showing subscribed footer) */}
      {!appleSubscribed && (
        <View style={styles.actionRow}>
          <Pressable
            testID="vip-apple-restore"
            accessibilityRole="button"
            accessibilityLabel="恢复购买"
            accessibilityState={{ busy: busyAction === 'restore', disabled: isBusy || !storeReady }}
            disabled={isBusy || (!storeReady && status.signedIn)}
            onPress={() => void restore('buy')}
            hitSlop={{ top: 10, bottom: 10, left: 16, right: 16 }}
            style={({ pressed }) => [styles.inlineAction, pressed && styles.pressed, (!storeReady && status.signedIn) && styles.inlineDisabled]}
          >
            {busyAction === 'restore' ? (
              <ActivityIndicator size="small" color={colors.accent} />
            ) : (
              <RotateCcw size={13} color={colors.warmMuted} strokeWidth={2} />
            )}
            <Text style={styles.inlineActionText}>已开通？恢复购买</Text>
          </Pressable>
        </View>
      )}

      {/* Status Notice Banner */}
      <VipAppleNoticeBanner notice={notice} loadFailed={loadFailed} onRetry={retryLoad} />
    </View>
  );
}

export function VipAppleSubscribedFooter({
  status,
  apple,
}: {
  status: VipStatus;
  apple: AppleVipSubscriptionController;
}) {
  const { appleSubscribed, storeReady, busyAction, isBusy, notice, loadFailed, restore, manageSubscriptions, retryLoad } = apple;
  if (!appleSubscribed) return null;

  return (
    <View style={styles.subscribedFooter}>
      {notice?.source === 'footer' && (
        <VipAppleNoticeBanner notice={notice} loadFailed={loadFailed} onRetry={retryLoad} />
      )}
      <View style={styles.footerActionRow}>
        <Pressable
          testID="vip-apple-restore"
          accessibilityRole="button"
          accessibilityLabel="恢复购买"
          accessibilityState={{ busy: busyAction === 'restore', disabled: isBusy || !storeReady }}
          disabled={isBusy || (!storeReady && status.signedIn)}
          onPress={() => void restore('footer')}
          hitSlop={{ top: 10, bottom: 10, left: 12, right: 12 }}
          style={({ pressed }) => [styles.inlineAction, pressed && styles.pressed, (!storeReady && status.signedIn) && styles.inlineDisabled]}
        >
          {busyAction === 'restore' ? (
            <ActivityIndicator size="small" color={colors.accent} />
          ) : (
            <RotateCcw size={12.5} color="#8E8B86" strokeWidth={2} />
          )}
          <Text style={styles.footerActionText}>恢复购买</Text>
        </Pressable>

        <View style={styles.footerDivider} />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="管理 Apple 订阅"
          accessibilityState={{ busy: busyAction === 'manage', disabled: isBusy || !storeReady }}
          disabled={isBusy || !storeReady}
          onPress={() => void manageSubscriptions('footer')}
          hitSlop={{ top: 10, bottom: 10, left: 12, right: 12 }}
          style={({ pressed }) => [styles.inlineAction, pressed && styles.pressed, !storeReady && styles.inlineDisabled]}
        >
          {busyAction === 'manage' ? (
            <ActivityIndicator size="small" color={colors.accent} />
          ) : (
            <Settings2 size={12.5} color="#8E8B86" strokeWidth={2} />
          )}
          <Text style={styles.footerActionText}>管理订阅</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function VipAppleDisclosure({
  apple,
}: {
  apple?: AppleVipSubscriptionController;
} = {}) {
  const [linkError, setLinkError] = useState('');

  function openLink(url: string, label: string) {
    setLinkError('');
    void openInAppUrl(url).catch(() => setLinkError(`暂时无法打开${label}`));
  }

  const showBottomManage = Boolean(apple && !apple.appleSubscribed);
  const period = apple?.appleSubscribed ? apple.pendingPlan?.id ?? apple.activePlanId : apple?.selectedPlan?.id;
  const periodLabel = period ? PLAN_PERIOD_CN[period] : '按所选周期';

  return (
    <View style={styles.disclosure}>
      <Text style={styles.disclosureText}>
        订阅说明：确认订阅后将通过您的 Apple 账户扣款。订阅{apple?.pendingPlan ? '自下次续订起' : ''}{periodLabel}自动续订，除非在当前订阅期结束前至少 24 小时关闭自动续订。您可随时在 iPhone「设置 → Apple 账户 → 订阅」中管理或取消。
      </Text>
      <View style={styles.legalRow}>
        {showBottomManage && apple && (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="管理 Apple 订阅"
              accessibilityState={{ busy: apple.busyAction === 'manage', disabled: apple.isBusy || !apple.storeReady }}
              disabled={apple.isBusy || !apple.storeReady}
              onPress={() => void apple.manageSubscriptions('buy')}
              hitSlop={{ top: 10, bottom: 10, left: 12, right: 12 }}
              style={({ pressed }) => [
                styles.legalLink,
                pressed && styles.pressed,
                !apple.storeReady && styles.inlineDisabled,
              ]}
            >
              <Text style={styles.legalLinkText}>管理订阅</Text>
            </Pressable>
            <View style={styles.legalDot} />
          </>
        )}
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="用户服务协议"
          onPress={() => openLink('https://yiqikan.club/terms', '用户服务协议')}
          hitSlop={{ top: 10, bottom: 10, left: 12, right: 12 }}
          style={({ pressed }) => [styles.legalLink, pressed && styles.pressed]}
        >
          <Text style={styles.legalLinkText}>用户服务协议</Text>
        </Pressable>
        <View style={styles.legalDot} />
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="隐私政策"
          onPress={() => openLink('https://yiqikan.club/privacy', '隐私政策')}
          hitSlop={{ top: 10, bottom: 10, left: 12, right: 12 }}
          style={({ pressed }) => [styles.legalLink, pressed && styles.pressed]}
        >
          <Text style={styles.legalLinkText}>隐私政策</Text>
        </Pressable>
      </View>
      {!!linkError && <Text style={styles.linkError}>{linkError}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  planCard: {
    backgroundColor: '#1c1d20',
    borderRadius: 20,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: 'rgba(255, 184, 128, 0.24)',
    padding: 16,
    gap: 14,
    overflow: 'hidden',
  },
  multiHeader: {
    gap: 5,
  },
  planHeader: {
    gap: 8,
  },
  planDetailRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
  },
  planInfo: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  planTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 7,
  },
  planTitle: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
  tag: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  tagPromo: {
    backgroundColor: 'rgba(249, 115, 22, 0.18)',
    borderColor: 'rgba(255, 170, 114, 0.45)',
  },
  tagSoft: {
    backgroundColor: 'rgba(255, 194, 153, 0.12)',
    borderColor: 'rgba(255, 194, 153, 0.24)',
  },
  tagText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  tagPromoText: {
    color: '#FFC7A3',
  },
  tagSoftText: {
    color: colors.warmMuted,
  },
  planHighlight: {
    color: '#FFD4B2',
    fontSize: 12.5,
    fontWeight: '600',
    lineHeight: 18,
  },
  planMeta: {
    color: '#9E9B97',
    fontSize: 12,
    lineHeight: 17,
  },
  tierRow: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 8,
  },
  tierCard: {
    flex: 1,
    minWidth: 0,
    borderRadius: 15,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255, 255, 255, 0.035)',
    borderWidth: 1.2,
    borderColor: 'transparent',
    paddingTop: 17,
    paddingBottom: 11,
    paddingHorizontal: 4,
    alignItems: 'center',
    gap: 4,
    position: 'relative',
  },
  tierCardSelected: {
    backgroundColor: 'rgba(249, 115, 22, 0.11)',
    borderColor: 'rgba(255, 195, 148, 0.68)',
  },
  tierCheckDot: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 15,
    height: 15,
    borderRadius: 7.5,
    backgroundColor: '#FFC394',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tierCardDisabled: {
    opacity: 0.62,
  },
  tierBadge: {
    position: 'absolute',
    top: -9,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    maxWidth: '94%',
  },
  tierBadgeRecommended: {
    backgroundColor: '#FFC394',
  },
  tierBadgeSavings: {
    backgroundColor: '#1F1B1C',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 195, 148, 0.36)',
  },
  tierBadgeCurrent: {
    backgroundColor: '#1B382B',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(117, 223, 168, 0.45)',
  },
  tierBadgeText: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  tierBadgeRecommendedText: {
    color: '#261206',
  },
  tierBadgeSavingsText: {
    color: '#FFC89E',
  },
  tierBadgeCurrentText: {
    color: '#9BE8BF',
  },
  tierName: {
    maxWidth: '100%',
    color: '#D5D1CB',
    fontSize: 12.5,
    fontWeight: '700',
  },
  tierNameSelected: {
    color: '#FFF4EA',
  },
  tierPriceWrap: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    marginTop: 2,
  },
  tierCurrency: {
    color: '#CFA384',
    fontSize: 12,
    fontWeight: '700',
  },
  tierCurrencySelected: {
    color: '#FFB885',
  },
  tierPrice: {
    color: colors.ink,
    fontSize: 22,
    flexShrink: 1,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  tierPriceSelected: {
    color: '#FFF5EC',
  },
  tierSkeleton: {
    width: 44,
    height: 22,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    marginVertical: 3,
  },
  tierSub: {
    color: colors.warmMuted,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  tierSubSelected: {
    color: '#FFD4B2',
    fontWeight: '600',
  },
  tierFoot: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 1,
    fontVariant: ['tabular-nums'],
  },
  tierFootSelected: {
    color: vipColors.goldStrong,
    fontWeight: '600',
  },
  tierFootCurrent: {
    color: '#8BD8B1',
  },
  stackingNote: {
    borderRadius: 11,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255, 192, 145, 0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 192, 145, 0.22)',
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  stackingNoteText: {
    color: '#D8C2B1',
    fontSize: 11.5,
    lineHeight: 16.5,
  },
  priceCol: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    minWidth: 78,
    gap: 2,
  },
  priceWrap: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  priceCurrency: {
    color: '#FFB885',
    fontSize: 13.5,
    fontWeight: '700',
    marginRight: 1,
  },
  priceValue: {
    color: '#FFF2E6',
    fontSize: 22,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  priceUnit: {
    color: colors.warmMuted,
    fontSize: 11.5,
    fontWeight: '600',
    marginLeft: 2,
  },
  priceHint: {
    color: '#8E8B86',
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  priceHintRenewal: {
    color: '#C7A994',
  },
  priceSkeletonWrap: {
    alignItems: 'flex-end',
    gap: 6,
  },
  priceSkeletonMain: {
    width: 68,
    height: 22,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  priceSkeletonSub: {
    width: 48,
    height: 12,
    borderRadius: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  retryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(249, 115, 22, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(249, 115, 22, 0.35)',
  },
  retryChipText: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: '600',
  },
  ctaButton: {
    minHeight: 50,
    borderRadius: 15,
    borderCurve: 'continuous',
    backgroundColor: colors.accentButton.fill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.accentButton.edge,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    overflow: 'hidden',
  },
  ctaButtonPressed: {
    opacity: 0.88,
  },
  ctaDisabled: {
    opacity: 0.62,
  },
  ctaInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  ctaText: {
    flexShrink: 1,
    color: colors.accentButton.ink,
    fontSize: 15.5,
    fontWeight: '800',
    letterSpacing: 0.15,
  },
  actionRow: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  inlineActionText: {
    color: colors.warmMuted,
    fontSize: 12.5,
    fontWeight: '600',
  },
  inlineDisabled: {
    opacity: 0.45,
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderCurve: 'continuous',
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  noticeSuccess: {
    backgroundColor: 'rgba(117, 223, 168, 0.12)',
    borderColor: 'rgba(117, 223, 168, 0.32)',
  },
  noticeWarn: {
    backgroundColor: 'rgba(249, 115, 22, 0.11)',
    borderColor: 'rgba(255, 184, 128, 0.3)',
  },
  noticeText: {
    flex: 1,
    minWidth: 0,
    color: '#C8C4BE',
    fontSize: 12,
    lineHeight: 17,
  },
  noticeSuccessText: {
    color: '#B8F0D2',
  },
  noticeWarnText: {
    color: '#F7C49B',
  },
  retryInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(249, 115, 22, 0.16)',
  },
  retryInlineText: {
    color: colors.accent,
    fontSize: 11.5,
    fontWeight: '600',
  },
  planFoot: {
    color: colors.muted,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 16,
  },
  subscribedFooter: {
    gap: 10,
    paddingTop: 2,
  },
  footerActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  footerDivider: {
    width: StyleSheet.hairlineWidth,
    height: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  footerActionText: {
    color: '#8E8B86',
    fontSize: 12,
    fontWeight: '600',
  },
  disclosure: {
    gap: 8,
    paddingHorizontal: 4,
    paddingTop: 2,
  },
  disclosureText: {
    color: '#706E6B',
    fontSize: 11,
    lineHeight: 16.5,
  },
  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  legalLink: {
    paddingVertical: 2,
  },
  legalLinkText: {
    color: '#95918B',
    fontSize: 11.5,
    fontWeight: '500',
    textDecorationLine: 'underline',
  },
  legalDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: '#565452',
  },
  linkError: {
    color: '#F7BA8A',
    fontSize: 11.5,
    textAlign: 'center',
  },
  hidden: {
    opacity: 0,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.78,
  },
});
