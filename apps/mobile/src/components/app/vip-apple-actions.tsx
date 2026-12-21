import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { AlertCircle, CheckCircle2, Crown, RefreshCw, RotateCcw, Settings2 } from 'lucide-react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { ProductSubscriptionIOS, Purchase } from 'expo-iap';
import type { VipStatus } from '@yiqikan/shared';
import { mobileTelemetry } from '../../services/telemetry';
import { vipRequest } from '../../services/vip';
import { appControlColors as colors } from '../../theme/colors';

type BusyAction = 'buy' | 'restore' | 'manage' | null;
type NoticeSource = 'buy' | 'footer';
type NoticeState = { tone: 'success' | 'warn' | 'info'; text: string; source?: NoticeSource } | null;
type VerifyOutcome = 'verified' | 'account_mismatch' | 'missing_token' | 'ignored';
type ExpoIapModule = typeof import('expo-iap');

type CachedAppleOffer = {
  productId: string;
  price: string;
  offerPrice: string;
  groupId: string;
  introEligible: boolean | null;
  fetchedAt: number;
};

const PRODUCT_CACHE_TTL_MS = 10 * 60_000;
let sharedIapPromise: Promise<ExpoIapModule> | null = null;
let cachedOffer: CachedAppleOffer | null = null;
let inFlightProductLoad: { productId: string; promise: Promise<CachedAppleOffer> } | null = null;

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

function monthlyIntroPrice(product: ProductSubscriptionIOS) {
  const offer = product.subscriptionOffers?.find(item =>
    item.type === 'introductory'
    && (item.paymentMode === 'pay-as-you-go' || item.paymentMode === 'pay-up-front')
    && (!item.currency || item.currency === product.currency)
    && item.period?.unit === 'month' && item.period.value === 1
    && (item.numberOfPeriodsIOS ?? item.periodCount ?? 1) === 1
    && item.price > 0,
  );
  if (offer?.displayPrice) return offer.displayPrice;
  if ((product.introductoryPricePaymentModeIOS === 'pay-as-you-go' || product.introductoryPricePaymentModeIOS === 'pay-up-front')
    && product.introductoryPriceSubscriptionPeriodIOS === 'month'
    && (!product.introductoryPriceNumberOfPeriodsIOS || product.introductoryPriceNumberOfPeriodsIOS === '1')) {
    return product.introductoryPriceIOS || '';
  }
  return '';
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

async function loadAppleOffer(productId: string, force = false): Promise<{ iap: ExpoIapModule; offer: CachedAppleOffer }> {
  const iap = await ensureIapConnected();
  if (!force && cachedOffer && cachedOffer.productId === productId && Date.now() - cachedOffer.fetchedAt < PRODUCT_CACHE_TTL_MS) {
    return { iap, offer: cachedOffer };
  }
  if (!force && inFlightProductLoad && inFlightProductLoad.productId === productId) {
    return { iap, offer: await inFlightProductLoad.promise };
  }

  const promise = (async () => {
    const products = await withTimeout(
      iap.fetchProducts({ skus: [productId], type: 'subs' }),
      12_000,
      '读取 App Store 订阅信息超时',
    );
    const product = products?.find(item => item.id === productId && item.platform === 'ios' && item.type === 'subs');
    if (!product || product.platform !== 'ios' || product.type !== 'subs') {
      throw new Error('App Store 订阅商品暂未加载，请稍后重试');
    }
    const price = product.displayPrice;
    const offerPrice = price ? monthlyIntroPrice(product) : '';
    if (__DEV__) {
      console.log('[VIP Apple] product loaded:', {
        id: product.id,
        displayPrice: product.displayPrice,
        price,
        offerPrice,
        introductoryPriceIOS: product.introductoryPriceIOS,
        introductoryPricePaymentModeIOS: product.introductoryPricePaymentModeIOS,
        introductoryPriceSubscriptionPeriodIOS: product.introductoryPriceSubscriptionPeriodIOS,
        introductoryPriceNumberOfPeriodsIOS: product.introductoryPriceNumberOfPeriodsIOS,
        subscriptionGroupIdIOS: product.subscriptionGroupIdIOS,
        subscriptionOffers: product.subscriptionOffers,
      });
    }
    const previousEligible =
      cachedOffer && cachedOffer.productId === productId && cachedOffer.offerPrice === offerPrice
        ? cachedOffer.introEligible
        : null;
    const offer: CachedAppleOffer = {
      productId,
      price,
      offerPrice,
      groupId: product.subscriptionGroupIdIOS ?? '',
      introEligible: previousEligible,
      fetchedAt: Date.now(),
    };
    cachedOffer = offer;
    return offer;
  })().finally(() => {
    if (inFlightProductLoad?.productId === productId) {
      inFlightProductLoad = null;
    }
  });

  inFlightProductLoad = { productId, promise };
  return { iap, offer: await promise };
}

/**
 * Silently warm up StoreKit connection and product pricing before the user opens the VIP page.
 */
export function preloadAppleVipProduct(productId?: string | null) {
  if (Platform.OS !== 'ios' || !productId) return;
  void loadAppleOffer(productId).then(({ iap, offer }) => {
    if (offer.offerPrice && offer.groupId && offer.introEligible === null) {
      void withTimeout(iap.isEligibleForIntroOfferIOS(offer.groupId), 8_000, 'intro-timeout')
        .then(eligible => {
          if (cachedOffer && cachedOffer.productId === productId) {
            cachedOffer = { ...cachedOffer, introEligible: Boolean(eligible) };
          }
        })
        .catch(() => {});
    }
  }).catch(() => {});
}

function splitDisplayPrice(raw: string): { prefix: string; amount: string } {
  const trimmed = raw.trim();
  const match = /^([^\d.,]+)?([\d.,]+.*)$/.exec(trimmed);
  if (!match) return { prefix: '', amount: trimmed };
  return { prefix: (match[1] ?? '').trim(), amount: match[2] ?? trimmed };
}

export interface AppleVipSubscriptionController {
  appleSubscribed: boolean;
  storeReady: boolean;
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
  const productId = Platform.OS === 'ios' ? status?.appleProductId : undefined;
  const initialOffer = productId && cachedOffer && cachedOffer.productId === productId ? cachedOffer : null;
  const [store, setStore] = useState<ExpoIapModule>();
  const [price, setPrice] = useState(initialOffer?.price ?? '');
  const [introPrice, setIntroPrice] = useState(initialOffer?.introEligible ? initialOffer.offerPrice : '');
  const [loadingProduct, setLoadingProduct] = useState(Boolean(productId && !initialOffer));
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [notice, setNotice] = useState<NoticeState>(null);
  const [busyAction, setBusyAction] = useState<BusyAction>(null);

  const aliveRef = useRef(true);
  const current = useRef(status);
  current.current = status;
  const refresh = useRef(onRefresh);
  refresh.current = onRefresh;
  const appleExpiresAt = status?.appleSubscriptionExpiresAt ?? 0;
  const appleSubscribed = Boolean(productId && appleExpiresAt > Date.now());
  const verifying = useRef(new Map<string, Promise<VerifyOutcome>>());
  const verifiedIds = useRef(new Set<string>());

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  async function verify(iap: ExpoIapModule, purchase: Purchase): Promise<VerifyOutcome> {
    const account = current.current;
    if (!account?.appleAccountToken || purchase.productId !== account.appleProductId) return 'ignored';
    if (!purchase.purchaseToken) return 'missing_token';
    if ('appAccountToken' in purchase && purchase.appAccountToken && purchase.appAccountToken.toLowerCase() !== account.appleAccountToken.toLowerCase()) {
      return 'account_mismatch';
    }
    if (verifiedIds.current.has(purchase.id)) return 'verified';
    const previous = verifying.current.get(purchase.id);
    if (previous) return previous;
    const confirmation = (async (): Promise<VerifyOutcome> => {
      await vipRequest('apple-purchase', { transaction: purchase.purchaseToken });
      verifiedIds.current.add(purchase.id);
      if (cachedOffer) cachedOffer = { ...cachedOffer, introEligible: false };
      refresh.current();
      await iap.finishTransaction({ purchase, isConsumable: false });
      return 'verified';
    })();
    verifying.current.set(purchase.id, confirmation);
    try {
      return await confirmation;
    } finally {
      verifying.current.delete(purchase.id);
    }
  }

  useEffect(() => {
    if (!productId) return;
    let alive = true;
    let quoteRevision = 0;
    let updated: { remove(): void } | undefined;
    let errors: { remove(): void } | undefined;
    let appState: { remove(): void } | undefined;

    const refreshOffer = async (force: boolean) => {
      const revision = ++quoteRevision;
      const { iap, offer } = await loadAppleOffer(productId, force);
      if (!alive || revision !== quoteRevision) return null;
      setStore(iap);
      setPrice(offer.price);
      setIntroPrice(offer.introEligible ? offer.offerPrice : '');
      setLoadingProduct(false);
      setLoadFailed(false);

      if (offer.offerPrice && offer.groupId && (force || offer.introEligible === null)) {
        void withTimeout(iap.isEligibleForIntroOfferIOS(offer.groupId), 8_000, 'intro-timeout')
          .then(eligible => {
            const ok = Boolean(eligible);
            if (__DEV__) {
              console.log('[VIP Apple] intro eligibility:', { groupId: offer.groupId, eligible: ok, offerPrice: offer.offerPrice });
            }
            if (cachedOffer && cachedOffer.productId === productId) {
              cachedOffer = { ...cachedOffer, introEligible: ok };
            }
            if (alive && revision === quoteRevision) setIntroPrice(ok ? offer.offerPrice : '');
          })
          .catch(err => {
            if (__DEV__) console.warn('[VIP Apple] intro eligibility failed:', err);
          });
      }
      return iap;
    };

    const forceReload = reloadNonce > 0;
    if (forceReload || !cachedOffer || cachedOffer.productId !== productId) {
      setLoadingProduct(true);
    }
    setLoadFailed(false);

    void (async () => {
      const iap = await ensureIapConnected();
      if (!alive) return;

      updated = iap.purchaseUpdatedListener(purchase => {
        void verify(iap, purchase).then(outcome => {
          if (!alive) return;
          setBusyAction(null);
          if (outcome === 'verified') {
            setIntroPrice('');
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
          void refreshOffer(true).catch(() => {});
        }
      });

      await refreshOffer(forceReload);
    })().catch(error => {
      if (alive) {
        setLoadingProduct(false);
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
      updated?.remove();
      errors?.remove();
      appState?.remove();
    };
  }, [productId, reloadNonce]);

  function retryLoad() {
    if (loadingProduct) return;
    setNotice(null);
    setReloadNonce(value => value + 1);
  }

  async function buy() {
    if (!status) return;
    if (__DEV__) {
      console.log('[VIP Apple] buy tapped:', {
        signedIn: status.signedIn,
        hasToken: Boolean(status.appleAccountToken),
        productId: status.appleProductId,
        hasStore: Boolean(store),
        loadFailed,
        busyAction,
      });
    }
    if (!status.signedIn) {
      void mobileTelemetry.track('vip:checkout_click', {
        action: 'login_gate',
        outcome: 'login_gate',
        source: 'vip_panel',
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
    if (!status.appleProductId) {
      setNotice({ tone: 'warn', text: '暂未加载到订阅商品，请稍后重试', source: 'buy' });
      return;
    }
    if (busyAction) return;
    if (appleSubscribed) {
      setNotice({ tone: 'info', text: '当前账号 Apple 订阅已生效', source: 'buy' });
      return;
    }
    void mobileTelemetry.track('vip:checkout_click', {
      action: 'apple_iap',
      outcome: isVipActive ? 'renew' : 'first_buy',
      source: 'vip_panel',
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
        request: { apple: { sku: status.appleProductId, appAccountToken: status.appleAccountToken } },
      });
      if (__DEV__) {
        console.log('[VIP Apple] requestPurchase resolved:', Array.isArray(result) ? `array(${result.length})` : result ? 'object' : String(result));
      }
      // In StoreKit 2 / expo-iap, requestPurchase resolves directly with the purchase(s),
      // or with [] / null when cancelled or pending. Verify returned purchases if present
      // (deduped with purchaseUpdatedListener via verifying/verifiedIds).
      const purchases = Array.isArray(result) ? result : result ? [result] : [];
      if (purchases.length > 0) {
        const outcomes = await Promise.all(purchases.map(item => verify(iap, item)));
        if (!aliveRef.current) return;
        if (outcomes.includes('verified')) {
          setIntroPrice('');
          setNotice({ tone: 'success', text: '订阅已确认，VIP 权益已生效', source: 'buy' });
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
      if (__DEV__) console.warn('[VIP Apple] requestPurchase error:', e);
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
          setIntroPrice('');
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
      refresh.current();
    } catch {
      if (aliveRef.current) {
        setNotice({ tone: 'warn', text: '暂时无法打开系统订阅管理，可在 iPhone 设置中管理', source });
      }
    } finally {
      if (aliveRef.current) setBusyAction(null);
    }
  }

  const showIntroOffer = Boolean(introPrice && !appleSubscribed);
  const activePrice = showIntroOffer ? introPrice : price;
  const priceParts = activePrice ? splitDisplayPrice(activePrice) : null;
  const isBusy = busyAction !== null;

  return {
    appleSubscribed,
    storeReady: Boolean(store),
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
    storeReady,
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
  } = apple;

  // When the user's own Apple subscription is active, hide the middle plan/pricing card
  // to avoid repeating expiry details or pushing renewal pricing & cancellation right after purchase.
  if (appleSubscribed) {
    return notice && notice.source !== 'footer' ? (
      <VipAppleNoticeBanner notice={notice} loadFailed={loadFailed} onRetry={retryLoad} />
    ) : null;
  }

  const isPartnerSharedOnly = isVipActive && status.vipSource === 'partner';

  const ctaLabel = !status.signedIn
    ? activePrice
      ? showIntroOffer
        ? `登录后开通 · 首月 ${introPrice}`
        : `登录后开通 · ${price}/月`
      : '登录后开通 VIP'
    : loadingProduct && !price
      ? '正在获取 App Store 价格…'
      : loadFailed && !price
        ? '重新获取订阅信息'
        : !price
          ? '立即开通'
          : isPartnerSharedOnly
            ? showIntroOffer
              ? `自行开通 · 首月 ${introPrice}`
              : `自行开通 · ${price}/月`
            : showIntroOffer
              ? `立即开通 · 首月 ${introPrice}`
              : isVipActive
                ? `开通月会员 · ${price}/月`
                : `立即开通 · ${price}/月`;

  const planSubtitle = !price && loadingProduct
    ? '正在获取 App Store 方案信息…'
    : !price && loadFailed
      ? '暂时无法获取 App Store 价格，请重试'
      : isPartnerSharedOnly
        ? '当前已享伴侣共享 VIP · 也可自行开通独立生效'
        : isVipActive
          ? '当前权益生效中 · 随时可在 App Store 取消'
          : '1 人开通双人共享不限时 · 随时可取消';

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

      {/* Plan Header */}
      <View style={styles.planHeader}>
        <View style={styles.planTitleRow}>
          <Text style={styles.planTitle} numberOfLines={1}>
            异起看 VIP 月度订阅
          </Text>
          <View style={[styles.tag, showIntroOffer ? styles.tagPromo : styles.tagSoft]}>
            <Text style={[styles.tagText, showIntroOffer ? styles.tagPromoText : styles.tagSoftText]}>
              {showIntroOffer ? '首月特惠' : '双人共享'}
            </Text>
          </View>
        </View>

        <View style={styles.planDetailRow}>
          <View style={styles.planInfo}>
            <Text style={styles.planMeta}>{planSubtitle}</Text>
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
                  <Text style={styles.priceUnit}>{showIntroOffer ? '/首月' : '/月'}</Text>
                </View>
                <Text style={[styles.priceHint, showIntroOffer && styles.priceHintRenewal]}>
                  {showIntroOffer ? `之后 ${price}/月` : '月度方案'}
                </Text>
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

      {/* Primary Subscribe CTA */}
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

      {/* Secondary Inline Actions: Restore & Manage */}
      <View style={styles.actionRow}>
        <Pressable
          testID="vip-apple-restore"
          accessibilityRole="button"
          accessibilityLabel="恢复购买"
          accessibilityState={{ busy: busyAction === 'restore', disabled: isBusy || !storeReady }}
          disabled={isBusy || (!storeReady && status.signedIn)}
          onPress={() => void restore('buy')}
          hitSlop={{ top: 10, bottom: 10, left: 12, right: 12 }}
          style={({ pressed }) => [styles.inlineAction, pressed && styles.pressed, (!storeReady && status.signedIn) && styles.inlineDisabled]}
        >
          {busyAction === 'restore' ? (
            <ActivityIndicator size="small" color={colors.accent} />
          ) : (
            <RotateCcw size={13} color={colors.warmMuted} strokeWidth={2} />
          )}
          <Text style={styles.inlineActionText}>恢复购买</Text>
        </Pressable>

        <View style={styles.inlineDivider} />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="管理 Apple 订阅"
          accessibilityState={{ busy: busyAction === 'manage', disabled: isBusy || !storeReady }}
          disabled={isBusy || !storeReady}
          onPress={() => void manageSubscriptions('buy')}
          hitSlop={{ top: 10, bottom: 10, left: 12, right: 12 }}
          style={({ pressed }) => [styles.inlineAction, pressed && styles.pressed, !storeReady && styles.inlineDisabled]}
        >
          {busyAction === 'manage' ? (
            <ActivityIndicator size="small" color={colors.accent} />
          ) : (
            <Settings2 size={13} color={colors.warmMuted} strokeWidth={2} />
          )}
          <Text style={styles.inlineActionText}>管理订阅</Text>
        </Pressable>
      </View>

      {/* Status Notice Banner */}
      <VipAppleNoticeBanner notice={notice} loadFailed={loadFailed} onRetry={retryLoad} />

      <Text style={styles.planFoot} numberOfLines={1} adjustsFontSizeToFit>
        1 人订阅 2 人同享 · 专属双人同步观影与连麦体验
      </Text>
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

export function VipAppleDisclosure() {
  const [linkError, setLinkError] = useState('');

  function openLink(url: string, label: string) {
    setLinkError('');
    void Linking.openURL(url).catch(() => setLinkError(`暂时无法打开${label}`));
  }

  return (
    <View style={styles.disclosure}>
      <Text style={styles.disclosureText}>
        订阅说明：确认订阅后将通过您的 Apple 账户扣款。订阅按月自动续订，除非在当前订阅期结束前至少 24 小时关闭自动续订。您可随时在 iPhone「设置 → Apple 账户 → 订阅」中管理或取消。
      </Text>
      <View style={styles.legalRow}>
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
  planMeta: {
    color: '#9E9B97',
    fontSize: 12,
    lineHeight: 17,
  },
  priceCol: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    minWidth: 74,
    gap: 2,
  },
  priceWrap: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  priceCurrency: {
    color: '#E5B086',
    fontSize: 13,
    fontWeight: '600',
    marginRight: 1,
  },
  priceValue: {
    color: '#EAE4DD',
    fontSize: 19,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.3,
  },
  priceUnit: {
    color: '#ABA49D',
    fontSize: 11,
    fontWeight: '500',
    marginLeft: 2,
  },
  priceHint: {
    color: '#9E9B97',
    fontSize: 11.5,
  },
  priceHintRenewal: {
    color: '#BDB7B0',
    fontWeight: '500',
  },
  priceSkeletonWrap: {
    alignItems: 'flex-end',
    gap: 5,
  },
  priceSkeletonMain: {
    width: 68,
    height: 24,
    borderRadius: 7,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  priceSkeletonSub: {
    width: 48,
    height: 11,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  retryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 194, 153, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 194, 153, 0.28)',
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
    backgroundColor: colors.accentButton.pressed,
  },
  ctaDisabled: {
    opacity: 0.65,
  },
  ctaInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  ctaText: {
    color: colors.accentButton.ink,
    fontSize: 15.5,
    fontWeight: '800',
    letterSpacing: 0.15,
  },
  hidden: {
    opacity: 0,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingTop: 2,
  },
  inlineAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 28,
    paddingHorizontal: 4,
  },
  inlineActionText: {
    color: colors.warmMuted,
    fontSize: 12.5,
    fontWeight: '500',
  },
  inlineDisabled: {
    opacity: 0.45,
  },
  inlineDivider: {
    width: StyleSheet.hairlineWidth,
    height: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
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
  footerActionText: {
    color: '#8E8B86',
    fontSize: 12,
    fontWeight: '500',
  },
  footerDivider: {
    width: StyleSheet.hairlineWidth,
    height: 11,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  noticeSuccess: {
    backgroundColor: 'rgba(166, 219, 191, 0.1)',
    borderColor: 'rgba(166, 219, 191, 0.28)',
  },
  noticeWarn: {
    backgroundColor: 'rgba(249, 115, 22, 0.1)',
    borderColor: 'rgba(255, 184, 128, 0.26)',
  },
  noticeText: {
    flex: 1,
    color: '#C8C4BE',
    fontSize: 12,
    lineHeight: 17,
  },
  noticeSuccessText: {
    color: colors.done,
  },
  noticeWarnText: {
    color: '#F7BA8A',
  },
  retryInline: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 194, 153, 0.16)',
  },
  retryInlineText: {
    color: colors.accent,
    fontSize: 11.5,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.72,
  },
  planFoot: {
    color: '#7F7D7A',
    fontSize: 11.5,
    textAlign: 'center',
    lineHeight: 16,
    marginTop: -2,
  },
  disclosure: {
    paddingHorizontal: 6,
    paddingTop: 4,
    paddingBottom: 6,
    gap: 10,
  },
  disclosureText: {
    color: '#767470',
    fontSize: 11.5,
    lineHeight: 17,
    textAlign: 'center',
  },
  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  legalLink: {
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
  legalLinkText: {
    color: '#A8A39D',
    fontSize: 12,
    fontWeight: '500',
  },
  legalDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
  },
  linkError: {
    color: '#F7BA8A',
    fontSize: 11.5,
    textAlign: 'center',
  },
});
