import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { ArrowsClockwise } from 'phosphor-react-native/src/icons/ArrowsClockwise';
import { CaretRight } from 'phosphor-react-native/src/icons/CaretRight';
import { ClockCountdown } from 'phosphor-react-native/src/icons/ClockCountdown';
import { Devices } from 'phosphor-react-native/src/icons/Devices';
import { Gift } from 'phosphor-react-native/src/icons/Gift';
import { Sparkle } from 'phosphor-react-native/src/icons/Sparkle';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import {
  formatInviteReward,
  VIP_PRICE_FEN,
  VIP_PROMO_LABEL,
  VIP_STANDARD_PRICE_FEN,
  type VipStatus,
} from '@yiqikan/shared';
import { appControlColors as colors } from '../../theme/colors';
import { usePartnerStore } from '../../services/partner';
import { mobileTelemetry } from '../../services/telemetry';
import { payVipWithAlipayApp, supportsVipAlipayApp } from '../../services/vip';
import { AppButton } from './app-ui';
import {
  useAppleVipSubscription,
  VipAppleActions,
  VipAppleDisclosure,
  VipAppleSubscribedFooter,
} from './vip-apple-actions';
import { RelationEmblemSvg, VipDiamondEmblemSvg } from '../icons/PartnerArtworkIcons';

const VIP_BENEFITS = [
  {
    key: 'unlimited',
    title: '全天不限时观影',
    desc: '突破每日免费时长限制，追剧聊天不中断',
  },
  {
    key: 'shared',
    title: '1 人开通 · 2 人同时点亮 VIP',
    desc: '绑定专属 TA 后双方账号同步享 VIP 不限时，TA 单独建房也生效',
  },
  {
    key: 'sync',
    title: '多端账号权益同步',
    desc:
      Platform.OS === 'ios'
        ? '登录同一账号，跨设备同步当前会员状态'
        : '网页端、桌面端与移动端账号实时互通',
  },
  {
    key: 'extend',
    title: Platform.OS === 'ios' ? '支持恢复购买' : '续费与获赠自动顺延',
    desc: Platform.OS === 'ios'
      ? '使用同一 Apple 账户和异起看账号，在会员页恢复订阅'
      : '重复开通或邀请获赠的时长自动累加在当前有效期后',
  },
] as const;

function formatVipExpiry(expiresAt: number): string {
  const d = new Date(expiresAt);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  if (expiresAt - Date.now() <= 24 * 60 * 60 * 1000) {
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${y}/${m}/${day} ${hh}:${mm}`;
  }
  return `${y}/${m}/${day}`;
}

function BenefitGlyph({ itemKey }: { itemKey: (typeof VIP_BENEFITS)[number]['key'] }) {
  if (itemKey === 'shared') return <RelationEmblemSvg type="couple" size={22} active />;
  if (itemKey === 'unlimited') return <ClockCountdown size={22} color="#FFC394" weight="duotone" />;
  if (itemKey === 'sync') return <Devices size={22} color="#FFC394" weight="duotone" />;
  return <Sparkle size={22} color="#FFC394" weight="duotone" />;
}

export function VipPanel({ status, error, pending, entrySource = 'profile', onLogin, onRefresh, onInvite }: {
  status: VipStatus | null; error: string; pending: boolean; paidOrderId?: string;
  entrySource?: 'vip_warning' | 'vip_expired' | 'profile';
  onLogin: () => void; onRefresh: () => void; onInvite: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [payError, setPayError] = useState('');
  const paying = useRef(false);
  const panelViewTracked = useRef(false);
  const canPayInAlipay = Boolean(status?.alipayAppCheckout && supportsVipAlipayApp);
  const androidPurchase = Platform.OS === 'android' && Boolean(status?.alipayAppCheckout);
  const applePurchase = Platform.OS === 'ios' && status?.appleProductId;
  const inviteReward = formatInviteReward(status?.inviteRewardDays);
  const isVipActive = Boolean(status?.expiresAt && status.expiresAt > Date.now());
  const remainingMinutes = status ? Math.ceil(status.remainingSeconds / 60) : null;
  const apple = useAppleVipSubscription({ status, isVipActive, onLogin, onRefresh });
  const partnerRelation = usePartnerStore(state => state.status?.relation ?? null);
  const activePriceFen = status?.priceFen ?? VIP_PRICE_FEN;
  const activeStandardPriceFen = status?.standardPriceFen ?? VIP_STANDARD_PRICE_FEN;
  const activePromoLabel = status?.promoLabel?.trim() || VIP_PROMO_LABEL;
  const vipPrice = `¥${(activePriceFen / 100).toFixed(2)}`;
  const vipPriceNumber = (activePriceFen / 100).toFixed(2);
  const vipStandardPrice = `¥${(activeStandardPriceFen / 100).toFixed(2)}`;
  const vipDailyPrice = `¥${(activePriceFen / 3000).toFixed(2)}`;

  useEffect(() => {
    if (!status || panelViewTracked.current) return;
    panelViewTracked.current = true;
    void mobileTelemetry.track('vip:panel_view', {
      source: entrySource,
      signedIn: Boolean(status.signedIn),
      isVip: isVipActive,
    });
  }, [status, entrySource, isVipActive]);

  async function pay() {
    if (paying.current) return;
    paying.current = true;
    setBusy(true);
    setPayError('');
    try {
      const result = await payVipWithAlipayApp();
      if (result === '6001') setPayError('已取消支付，可重新拉起同一笔订单');
      else if (result !== '9000' && result !== '8000' && result !== '6004') {
        setPayError('支付宝未确认本次付款，可刷新状态后重试');
      }
    }
    catch (e) { setPayError(e instanceof Error ? e.message : '暂时无法打开支付宝收银台'); }
    finally { paying.current = false; setBusy(false); onRefresh(); }
  }

  function startPurchase() {
    if (!status?.signedIn) {
      void mobileTelemetry.track('vip:checkout_click', {
        action: 'login_gate',
        outcome: 'login_gate',
        source: 'vip_panel',
        signedIn: false,
        isVip: false,
      });
      return onLogin();
    }
    void mobileTelemetry.track('vip:checkout_click', {
      action: 'alipay_app',
      outcome: isVipActive ? 'renew' : 'first_buy',
      source: 'vip_panel',
      signedIn: true,
      isVip: isVipActive,
    }).then(() => mobileTelemetry.flush());
    void pay();
  }

  const quotaStatus = status?.roomLimitEnforced === false
    ? '当前观影时长不限'
    : `今日免费加入房间剩余 ${remainingMinutes} 分钟 · 00:00 重置`;
  const statusLine = status?.expiresAt
    ? status.vipSource === 'partner' && status.partnerNickname
      ? `由「${status.partnerNickname}」为你共享点亮 · 有效期至 ${formatVipExpiry(status.expiresAt)}`
      : `有效期至 ${formatVipExpiry(status.expiresAt)}`
    : status ? quotaStatus : '正在查询会员状态…';

  const purchaseLabel = !status?.signedIn
    ? '登录后开通 · 双人共享'
    : canPayInAlipay
      ? isVipActive
        ? `支付宝续费 · ${vipPrice}`
        : `支付宝开通 · ${vipPrice}（双人共享）`
      : isVipActive
        ? `立即续费 · ${vipPrice}`
        : `立即开通 · ${vipPrice}（双人共享）`;

  const noticeText = payError || error;

  return <View style={styles.body}>
    {/* Hero Membership Pass */}
    <View style={styles.heroCard}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants">
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="vipHeroBg" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0" stopColor="#352318" stopOpacity={1} />
              <Stop offset="0.55" stopColor="#231918" stopOpacity={1} />
              <Stop offset="1" stopColor="#19171D" stopOpacity={1} />
            </LinearGradient>
            <RadialGradient id="vipHeroGlow" cx="88%" cy="15%" rx="55%" ry="65%">
              <Stop offset="0" stopColor="#FF9F5A" stopOpacity={0.22} />
              <Stop offset="1" stopColor="#FF9F5A" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#vipHeroBg)" />
          <Rect width="100%" height="100%" fill="url(#vipHeroGlow)" />
        </Svg>
      </View>

      <View style={styles.heroTopRow}>
        <View style={styles.heroBrand}>
          <VipDiamondEmblemSvg size={22} />
          <Text style={styles.heroBrandText}>异起看 · 双人 VIP</Text>
        </View>
        <View style={[styles.statusPill, isVipActive && styles.statusPillActive]}>
          <View style={[styles.statusDot, isVipActive && styles.statusDotActive]} />
          <Text style={[styles.statusPillText, isVipActive && styles.statusPillTextActive]}>
            {isVipActive ? (status?.vipSource === 'partner' ? '伴侣共享中' : '已开通') : '未开通'}
          </Text>
        </View>
      </View>

      <Text style={styles.heroTitle}>
        {partnerRelation ? `你和「${partnerRelation.partner.nickname}」双人同享 VIP` : '一人开通，两人同时点亮 VIP'}
      </Text>

      <View style={styles.heroStatusBar}>
        <Text style={styles.heroStatusText}>{statusLine}</Text>
      </View>
    </View>

    {/* Android Purchase Plan & CTA */}
    {androidPurchase && <View style={styles.planCard}>
      <View style={styles.planHeader}>
        <View style={styles.planInfo}>
          <View style={styles.planTitleRow}>
            <Text style={styles.planTitle}>双人 VIP · 30 天</Text>
            <View style={styles.promoTag}>
              <Text style={styles.promoTagText}>{activePromoLabel}</Text>
            </View>
          </View>
          <Text style={styles.planMeta}>1 人开通双人共享 · 日均仅 {vipDailyPrice}</Text>
        </View>
        <View style={styles.priceCol}>
          <View style={styles.priceWrap}>
            <Text style={styles.priceCurrency}>¥</Text>
            <Text style={styles.priceValue}>{vipPriceNumber}</Text>
          </View>
          {activeStandardPriceFen > activePriceFen && (
            <Text style={styles.priceStandard}>日常价 {vipStandardPrice}</Text>
          )}
        </View>
      </View>

      {canPayInAlipay && status?.signedIn ? (
        <Pressable
          testID="vip-purchase"
          accessibilityRole="button"
          accessibilityLabel={purchaseLabel}
          accessibilityState={{ busy, disabled: busy }}
          disabled={busy}
          onPress={startPurchase}
          android_ripple={{ color: '#FFFFFF28' }}
          style={({ pressed }) => [styles.alipayButton, pressed && styles.alipayButtonPressed, busy && styles.buttonDisabled]}
        >
          <View style={[styles.alipayButtonInner, busy && styles.busyHidden]}>
            <View style={styles.alipayMark}>
              <Text style={styles.alipayMarkText}>支</Text>
            </View>
            <Text style={styles.alipayButtonText}>{purchaseLabel}</Text>
          </View>
          {busy && <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.buttonProgress]}>
            <ActivityIndicator size="small" color="#FFFFFF" />
          </View>}
        </Pressable>
      ) : (
        <AppButton
          tone="accent"
          label={purchaseLabel}
          busy={busy}
          onPress={startPurchase}
          testID="vip-purchase"
        />
      )}

      {(pending || !!noticeText) && <View style={styles.noticeBox}>
        <View style={styles.noticeCopy}>
          {pending && <Text accessibilityLiveRegion="polite" style={styles.noticeText}>正在确认支付结果，到账后会自动更新</Text>}
          {!!noticeText && <Text accessibilityLiveRegion="polite" style={styles.noticeWarn}>{noticeText}</Text>}
        </View>
        <Pressable onPress={onRefresh} hitSlop={8} style={({ pressed }) => [styles.refreshPill, pressed && { opacity: 0.7 }]}>
          <ArrowsClockwise size={13} color="#FFC091" weight="bold" />
          <Text style={styles.refreshPillText}>刷新状态</Text>
        </Pressable>
      </View>}

      <Text style={styles.planFoot} numberOfLines={1} adjustsFontSizeToFit>单次购买不自动续费 · 1 人开通，双方同步畅看不限时</Text>
    </View>}

    {/* iOS Purchase Plan & Actions */}
    {applePurchase && status && (
      <VipAppleActions
        status={status}
        isVipActive={isVipActive}
        apple={apple}
      />
    )}

    {/* Non-Android fallback status notice */}
    {!androidPurchase && (pending || !!noticeText) && <View style={styles.noticeBox}>
      <View style={styles.noticeCopy}>
        {pending && <Text accessibilityLiveRegion="polite" style={styles.noticeText}>正在确认支付结果，到账后会自动更新</Text>}
        {!!noticeText && <Text accessibilityLiveRegion="polite" style={styles.noticeWarn}>{noticeText}</Text>}
      </View>
      <Pressable onPress={onRefresh} hitSlop={8} style={({ pressed }) => [styles.refreshPill, pressed && { opacity: 0.7 }]}>
        <ArrowsClockwise size={13} color="#FFC091" weight="bold" />
        <Text style={styles.refreshPillText}>刷新状态</Text>
      </Pressable>
    </View>}

    {/* Benefits Section */}
    <View style={styles.sectionBlock}>
      <Text style={styles.sectionLabel}>会员专属权益</Text>
      <View style={styles.card}>
        {VIP_BENEFITS.map((item, idx) => {
          return <View key={item.key}>
            {idx > 0 && <View style={styles.rowDivider} />}
            <View style={styles.benefitRow}>
              <View style={styles.benefitGlyphSlot}>
                <BenefitGlyph itemKey={item.key} />
              </View>
              <View style={styles.benefitCopy}>
                <Text style={styles.benefitTitle}>{item.title}</Text>
                <Text style={styles.benefitDesc}>
                  {item.key === 'unlimited' && status?.dailyFreeMinutes
                    ? `突破每日 ${status.dailyFreeMinutes} 分钟免费限制，追剧聊天不中断`
                    : item.desc}
                </Text>
              </View>
            </View>
          </View>;
        })}
      </View>
    </View>

    {/* Invite Entry Card */}
    {status?.enabled && <Pressable
      accessibilityRole="button"
      accessibilityLabel={`邀请好友领 ${inviteReward}`}
      onPress={onInvite}
      android_ripple={{ color: '#FFFFFF14' }}
      style={({ pressed }) => [styles.inviteCard, pressed && { opacity: 0.82 }]}
    >
      <View style={styles.inviteGlyphSlot}>
        <Gift size={22} color="#9FE0BC" weight="duotone" />
      </View>
      <View style={styles.inviteCopy}>
        <Text style={styles.inviteTitle}>邀好友一起看，各得 {inviteReward}</Text>
        <Text style={styles.inviteDesc}>新好友领取并登录账号后，奖励自动到账</Text>
      </View>
      <CaretRight size={16} color="#747971" weight="bold" />
    </Pressable>}

    {/* iOS Subscribed Footer Actions & Compliance Disclosure */}
    {applePurchase && status && <VipAppleSubscribedFooter status={status} apple={apple} />}
    {applePurchase && <VipAppleDisclosure />}
  </View>;
}

const styles = StyleSheet.create({
  body: { gap: 14, paddingBottom: 12 },

  heroCard: {
    borderRadius: 20,
    borderCurve: 'continuous',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 184, 128, 0.28)',
    backgroundColor: '#231918',
    padding: 16,
    gap: 11,
  },
  heroTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroBrand: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  heroBrandIcon: {
    width: 24,
    height: 24,
    borderRadius: 8,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(249, 115, 22, 0.2)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 190, 140, 0.36)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBrandText: { color: '#FFD3B0', fontSize: 13, fontWeight: '600', letterSpacing: 0.3 },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  statusPillActive: {
    backgroundColor: 'rgba(166, 219, 191, 0.16)',
    borderColor: 'rgba(166, 219, 191, 0.36)',
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#A9998F',
  },
  statusDotActive: {
    backgroundColor: '#75DFA8',
  },
  statusPillText: { color: '#C8B8AE', fontSize: 11.5, fontWeight: '600' },
  statusPillTextActive: { color: '#A6DBBF' },
  heroTitle: { color: '#FFF6EE', fontSize: 19.5, fontWeight: '700', lineHeight: 26 },
  heroStatusBar: {
    backgroundColor: 'rgba(0, 0, 0, 0.26)',
    borderRadius: 11,
    borderCurve: 'continuous',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  heroStatusText: { color: '#D3BFB1', fontSize: 12.5, lineHeight: 18, fontVariant: ['tabular-nums'] },

  sectionBlock: { gap: 8, marginTop: 2 },
  sectionLabel: { fontSize: 12, color: '#a0a39b', marginLeft: 3 },
  card: {
    backgroundColor: '#1c1d20',
    borderRadius: 18,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    marginLeft: 52,
    marginRight: 16,
  },
  benefitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  benefitGlyphSlot: {
    width: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  benefitCopy: { flex: 1, minWidth: 0, gap: 2 },
  benefitTitle: { color: '#F3EFEA', fontSize: 14.5, fontWeight: '600' },
  benefitDesc: { color: '#9E9B97', fontSize: 12, lineHeight: 17 },

  planCard: {
    backgroundColor: '#1c1d20',
    borderRadius: 18,
    borderCurve: 'continuous',
    padding: 16,
    gap: 14,
  },
  planHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  planInfo: { flex: 1, minWidth: 0, gap: 4 },
  planTitleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7 },
  planTitle: { color: colors.ink, fontSize: 16.5, fontWeight: '700' },
  promoTag: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
    backgroundColor: 'rgba(244, 63, 94, 0.16)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(251, 146, 60, 0.42)',
  },
  promoTagText: { color: '#FFC7A3', fontSize: 10.5, fontWeight: '700' },
  planMeta: { color: '#9E9B97', fontSize: 12, lineHeight: 17 },
  priceCol: { alignItems: 'flex-end', gap: 2 },
  priceWrap: { flexDirection: 'row', alignItems: 'baseline', gap: 1 },
  priceCurrency: { color: '#FFB885', fontSize: 13.5, fontWeight: '700' },
  priceValue: { color: '#FFF2E6', fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
  priceStandard: {
    color: '#767470',
    fontSize: 11,
    textDecorationLine: 'line-through',
    fontVariant: ['tabular-nums'],
  },

  alipayButton: {
    minHeight: 50,
    borderRadius: 14,
    backgroundColor: '#1677FF',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#4096FF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    overflow: 'hidden',
  },
  alipayButtonPressed: { backgroundColor: '#0E63DB' },
  buttonDisabled: { opacity: 0.7 },
  alipayButtonInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  alipayMark: {
    width: 21,
    height: 21,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  alipayMarkText: { color: '#1677FF', fontSize: 12.5, fontWeight: '800', includeFontPadding: false },
  alipayButtonText: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '700', letterSpacing: 0.2 },
  busyHidden: { opacity: 0 },
  buttonProgress: { alignItems: 'center', justifyContent: 'center' },

  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  noticeCopy: { flex: 1, minWidth: 0, gap: 3 },
  noticeText: { color: '#C8C4BE', fontSize: 12, lineHeight: 17 },
  noticeWarn: { color: '#F7BA8A', fontSize: 12, lineHeight: 17 },
  refreshPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 192, 145, 0.12)',
  },
  refreshPillText: { color: '#FFC091', fontSize: 12, fontWeight: '600' },
  planFoot: { color: '#7F7D7A', fontSize: 11.5, textAlign: 'center', lineHeight: 16 },

  inviteCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#1c1d20',
    borderRadius: 18,
    borderCurve: 'continuous',
    paddingHorizontal: 16,
    paddingVertical: 14,
    overflow: 'hidden',
  },
  inviteGlyphSlot: {
    width: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inviteCopy: { flex: 1, minWidth: 0, gap: 2 },
  inviteTitle: { color: '#F0EFEB', fontSize: 14.5, fontWeight: '600' },
  inviteDesc: { color: '#9E9B97', fontSize: 12, lineHeight: 17 },
});
