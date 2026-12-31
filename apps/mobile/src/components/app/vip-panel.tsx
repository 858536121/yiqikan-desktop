import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { ArrowsClockwise } from 'phosphor-react-native/src/icons/ArrowsClockwise';
import { CalendarCheck } from 'phosphor-react-native/src/icons/CalendarCheck';
import { CaretRight } from 'phosphor-react-native/src/icons/CaretRight';
import { Check } from 'phosphor-react-native/src/icons/Check';
import { ClockCountdown } from 'phosphor-react-native/src/icons/ClockCountdown';
import { Devices } from 'phosphor-react-native/src/icons/Devices';
import { Gift } from 'phosphor-react-native/src/icons/Gift';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import {
  formatInviteReward,
  VIP_PLAN_DURATIONS,
  VIP_PLAN_LABELS,
  VIP_PLAN_SHORT_LABELS,
  VIP_PRICE_FEN,
  VIP_PROMO_LABEL,
  VIP_QUARTER_PRICE_FEN,
  VIP_QUARTER_STANDARD_PRICE_FEN,
  VIP_STANDARD_PRICE_FEN,
  VIP_YEAR_PRICE_FEN,
  VIP_YEAR_STANDARD_PRICE_FEN,
  type VipPlanId,
  type VipPlanOption,
  type VipStatus,
} from '@yiqikan/shared';
import { appControlColors as colors, vipColors } from '../../theme/colors';
import { haptics } from '../../services/haptics';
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
    title: '房间不限时长',
    desc: '同步观看、语音连麦、玩双人小游戏，都不受每日免费时长限制。',
  },
  {
    key: 'shared',
    title: '一份会员，两人都能用',
    desc: '绑定后，TA 单独建房也能享受会员权益。',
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
      ? '用原 Apple 账户和异起看账号恢复购买'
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
  return <CalendarCheck size={22} color="#FFC394" weight="duotone" />;
}

function formatYuanShort(fen: number): string {
  const yuan = fen / 100;
  if (Number.isInteger(yuan)) return String(yuan);
  return yuan.toFixed(2).replace(/0$/, '');
}

function formatMonthlyYuan(fen: number, months: number): string {
  const perMonth = fen / 100 / months;
  if (Number.isInteger(perMonth)) return `¥${perMonth}/月`;
  const rounded1 = Math.round(perMonth * 10) / 10;
  return Number.isInteger(rounded1) ? `¥${rounded1}/月` : `¥${rounded1.toFixed(1)}/月`;
}

function formatPerPersonMonthlyYuan(fen: number, months: number): string {
  const half = fen / 100 / months / 2;
  const rounded1 = Math.round(half * 10) / 10;
  return Number.isInteger(rounded1) ? `¥${rounded1}` : `¥${rounded1.toFixed(1)}`;
}

function resolveAndroidPlans(status: VipStatus | null): VipPlanOption[] {
  if (status?.plans && status.plans.length > 0) return status.plans;
  const monthPrice = status?.priceFen ?? VIP_PRICE_FEN;
  const monthStd = status?.standardPriceFen ?? VIP_STANDARD_PRICE_FEN;
  return [
    {
      id: 'month',
      label: VIP_PLAN_LABELS.month,
      shortLabel: VIP_PLAN_SHORT_LABELS.month,
      durationDays: VIP_PLAN_DURATIONS.month,
      priceFen: monthPrice,
      standardPriceFen: monthStd,
    },
    {
      id: 'quarter',
      label: VIP_PLAN_LABELS.quarter,
      shortLabel: VIP_PLAN_SHORT_LABELS.quarter,
      durationDays: VIP_PLAN_DURATIONS.quarter,
      priceFen: VIP_QUARTER_PRICE_FEN,
      standardPriceFen: VIP_QUARTER_STANDARD_PRICE_FEN,
      recommended: true,
    },
    {
      id: 'year',
      label: VIP_PLAN_LABELS.year,
      shortLabel: VIP_PLAN_SHORT_LABELS.year,
      durationDays: VIP_PLAN_DURATIONS.year,
      priceFen: VIP_YEAR_PRICE_FEN,
      standardPriceFen: VIP_YEAR_STANDARD_PRICE_FEN,
    },
  ];
}

export function VipPanel({ status, error, pending, entrySource = 'profile', resumeRoom, onResumeRoom, onLogin, onRefresh, onInvite }: {
  status: VipStatus | null; error: string; pending: boolean; paidOrderId?: string;
  entrySource?: 'vip_warning' | 'vip_expired' | 'profile';
  resumeRoom?: { roomId: string; password?: string } | null;
  onResumeRoom?: () => void;
  onLogin: () => void; onRefresh: () => void; onInvite: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [payError, setPayError] = useState('');
  const [selectedPlanId, setSelectedPlanId] = useState<VipPlanId>('quarter');
  const paying = useRef(false);
  const panelViewTracked = useRef(false);
  const canPayInAlipay = Boolean(status?.alipayAppCheckout && supportsVipAlipayApp);
  const androidPurchase = Platform.OS === 'android' && Boolean(status?.alipayAppCheckout);
  const applePurchase = Platform.OS === 'ios' && Boolean(
    status?.appleProductId || status?.plans?.some(plan => Boolean(plan.appleProductId)),
  );
  const inviteReward = formatInviteReward(status?.inviteRewardDays);
  const isVipActive = Boolean(status?.expiresAt && status.expiresAt > Date.now());
  const remainingMinutes = status ? Math.ceil(status.remainingSeconds / 60) : null;
  const apple = useAppleVipSubscription({ status, isVipActive, onLogin, onRefresh });
  const partnerRelation = usePartnerStore(state => state.status?.relation ?? null);
  const androidPlans = useMemo(() => resolveAndroidPlans(status), [status]);
  const selectedPlan = androidPlans.find(item => item.id === selectedPlanId)
    ?? androidPlans.find(item => item.recommended)
    ?? androidPlans[0];
  const monthPlanPriceFen = androidPlans.find(item => item.id === 'month')?.priceFen ?? status?.priceFen ?? VIP_PRICE_FEN;
  const activePriceFen = selectedPlan?.priceFen ?? status?.priceFen ?? VIP_PRICE_FEN;
  const activePromoLabel = status?.promoLabel?.trim() || VIP_PROMO_LABEL;
  const vipPrice = `¥${(activePriceFen / 100).toFixed(2)}`;
  const vipPerPersonDaily = `¥${(activePriceFen / (selectedPlan?.durationDays ?? 30) / 200).toFixed(2)}`;

  useEffect(() => {
    if (!status || panelViewTracked.current) return;
    panelViewTracked.current = true;
    void mobileTelemetry.track('vip:panel_view', {
      source: entrySource,
      signedIn: Boolean(status.signedIn),
      isVip: isVipActive,
    });
  }, [status, entrySource, isVipActive]);

  async function pay(planId: VipPlanId) {
    if (paying.current) return;
    paying.current = true;
    setBusy(true);
    setPayError('');
    try {
      const result = await payVipWithAlipayApp(planId, activePriceFen);
      if (result === '6001') setPayError('已取消支付，可重新拉起或切换套餐');
      else if (result !== '9000' && result !== '8000' && result !== '6004') {
        setPayError('支付宝未确认本次付款，可刷新状态后重试');
      }
    }
    catch (e) { setPayError(e instanceof Error ? e.message : '暂时无法打开支付宝收银台'); }
    finally { paying.current = false; setBusy(false); onRefresh(); }
  }

  function startPurchase() {
    const targetPlanId = selectedPlan?.id ?? 'month';
    if (!status?.signedIn) {
      void mobileTelemetry.track('vip:checkout_click', {
        action: 'login_gate',
        outcome: 'login_gate',
        source: 'vip_panel',
        planId: targetPlanId,
        signedIn: false,
        isVip: false,
      });
      return onLogin();
    }
    void mobileTelemetry.track('vip:checkout_click', {
      action: 'alipay_app',
      outcome: isVipActive ? 'renew' : 'first_buy',
      source: 'vip_panel',
      planId: targetPlanId,
      signedIn: true,
      isVip: isVipActive,
    }).then(() => mobileTelemetry.flush());
    void pay(targetPlanId);
  }

  const quotaStatus = status?.roomLimitEnforced === false
    ? '当前房间使用不限时长'
    : `今日免费时长剩余 ${remainingMinutes} 分钟 · 00:00 重置`;
  const statusLine = status?.expiresAt
    ? status.vipSource === 'partner' && status.partnerNickname
      ? `由「${status.partnerNickname}」为你共享点亮 · 有效期至 ${formatVipExpiry(status.expiresAt)}`
      : `有效期至 ${formatVipExpiry(status.expiresAt)}`
    : status ? quotaStatus : '正在查询会员状态…';

  const selectedLabel = selectedPlan?.label ?? '双人 VIP';
  const purchaseLabel = !status?.signedIn
    ? `登录后开通${selectedLabel} · ${vipPrice}`
    : canPayInAlipay
      ? isVipActive
        ? `支付宝续费${selectedLabel} · ${vipPrice}`
        : `支付宝开通${selectedLabel} · ${vipPrice}`
      : isVipActive
        ? `立即续费${selectedLabel} · ${vipPrice}`
        : `立即开通${selectedLabel} · ${vipPrice}`;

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
          <Text style={styles.heroTitle}>
            {partnerRelation ? `与「${partnerRelation.partner.nickname}」共享 VIP` : '一人开通，两人共享'}
          </Text>
        </View>
        <View style={[styles.statusPill, isVipActive && styles.statusPillActive]}>
          <View style={[styles.statusDot, isVipActive && styles.statusDotActive]} />
          <Text style={[styles.statusPillText, isVipActive && styles.statusPillTextActive]}>
            {isVipActive ? (status?.vipSource === 'partner' ? '伴侣共享中' : '已开通') : '未开通'}
          </Text>
        </View>
      </View>

      <Text style={styles.heroSubtitle}>房间不限时长 · 从电影开场，陪你到晚安</Text>
      <Text style={styles.heroStatusText}>{statusLine}</Text>
    </View>

    {/* Resume Previous Room Banner (after VIP activation or while already VIP) */}
    {isVipActive && resumeRoom && onResumeRoom && (
      <Pressable
        testID="vip-resume-room"
        accessibilityRole="button"
        accessibilityLabel={`回到刚才的房间 ${resumeRoom.roomId}`}
        onPress={onResumeRoom}
        android_ripple={{ color: '#A6DBBF22' }}
        style={({ pressed }) => [styles.resumeRoomCard, pressed && { opacity: 0.85 }]}
      >
        <View style={styles.resumeRoomCopy}>
          <Text style={styles.resumeRoomTitle}>双人 VIP 已生效 · 回到刚才的房间</Text>
          <Text style={styles.resumeRoomDesc}>房间 {resumeRoom.roomId} · 一键回房继续连麦</Text>
        </View>
        <View style={styles.resumeRoomPill}>
          <Text style={styles.resumeRoomPillText}>立即返回</Text>
          <CaretRight size={13} color="#0E261B" weight="bold" />
        </View>
      </Pressable>
    )}

    {/* Android Purchase Plan & CTA */}
    {androidPurchase && <View style={styles.planCard}>
      <View style={styles.multiHeader}>
        <View style={styles.planTitleRow}>
          <Text style={styles.planTitle}>选择双人 VIP 套餐</Text>
          <View style={styles.promoTag}>
            <Text style={styles.promoTagText}>{activePromoLabel}</Text>
          </View>
        </View>
        <Text style={styles.planMeta} numberOfLines={1} adjustsFontSizeToFit>
          两人共享 · 人均仅 {vipPerPersonDaily}/天
        </Text>
      </View>

      <View style={styles.tierRow}>
        {androidPlans.map(plan => {
          const selected = selectedPlan?.id === plan.id;
          const months = plan.id === 'year' ? 12 : plan.id === 'quarter' ? 3 : 1;
          const savedYuan = months > 1 ? Math.round((monthPlanPriceFen * months - plan.priceFen) / 100) : 0;
          const badgeText = plan.recommended
            ? '情侣优选'
            : savedYuan >= 2
              ? `立省 ¥${savedYuan}`
              : '';
          const middleText = months > 1
            ? `折合 ${formatMonthlyYuan(plan.priceFen, months)}`
            : `${plan.durationDays} 天`;
          const bottomText = plan.id === 'year'
            ? `人均 ${formatPerPersonMonthlyYuan(plan.priceFen, months)}/月`
            : plan.id === 'quarter' && savedYuan >= 2
              ? `立省 ¥${savedYuan}`
              : `人均 ${formatPerPersonMonthlyYuan(plan.priceFen, 1)}/月`;
          return (
            <Pressable
              key={plan.id}
              testID={`vip-plan-${plan.id}`}
              accessibilityRole="radio"
              disabled={busy}
              accessibilityState={{ selected, disabled: busy }}
              accessibilityLabel={`${plan.label} ¥${formatYuanShort(plan.priceFen)}`}
              onPress={() => {
                haptics.selection();
                setSelectedPlanId(plan.id);
                setPayError('');
              }}
              style={({ pressed }) => [
                styles.tierCard,
                selected && styles.tierCardSelected,
                pressed && { opacity: 0.84 },
              ]}
            >
              {!!badgeText && (
                <View
                  style={[
                    styles.tierBadge,
                    plan.recommended ? styles.tierBadgeRecommended : styles.tierBadgeSavings,
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={[
                      styles.tierBadgeText,
                      plan.recommended ? styles.tierBadgeRecommendedText : styles.tierBadgeSavingsText,
                    ]}
                  >
                    {badgeText}
                  </Text>
                </View>
              )}
              {selected && (
                <View style={styles.tierCheckDot}>
                  <Check size={9} color="#261206" weight="bold" />
                </View>
              )}
              <Text style={[styles.tierName, selected && styles.tierNameSelected]} numberOfLines={1}>
                {plan.label}
              </Text>
              <View style={styles.tierPriceWrap}>
                <Text style={[styles.tierCurrency, selected && styles.tierCurrencySelected]}>¥</Text>
                <Text style={[styles.tierPrice, selected && styles.tierPriceSelected]} numberOfLines={1} adjustsFontSizeToFit>
                  {formatYuanShort(plan.priceFen)}
                </Text>
              </View>
              <Text style={[styles.tierSub, selected && styles.tierSubSelected]} numberOfLines={1} adjustsFontSizeToFit>
                {middleText}
              </Text>
              <Text style={[styles.tierFoot, selected && styles.tierFootSelected]} numberOfLines={1} adjustsFontSizeToFit>
                {bottomText}
              </Text>
            </Pressable>
          );
        })}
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
          {pending && !payError && <Text accessibilityLiveRegion="polite" style={styles.noticeText}>正在确认支付结果，到账后会自动更新</Text>}
          {!!noticeText && <Text accessibilityLiveRegion="polite" style={styles.noticeWarn}>{noticeText}</Text>}
        </View>
        <Pressable onPress={onRefresh} hitSlop={8} style={({ pressed }) => [styles.refreshPill, pressed && { opacity: 0.7 }]}>
          <ArrowsClockwise size={13} color="#FFC091" weight="bold" />
          <Text style={styles.refreshPillText}>刷新状态</Text>
        </Pressable>
      </View>}

      <Text style={styles.planFoot} numberOfLines={1} adjustsFontSizeToFit>单次购买不自动续费 · 绑定后两人共享</Text>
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
                    ? `同步观看、语音连麦、玩双人小游戏，都不受每日 ${status.dailyFreeMinutes} 分钟的限制。`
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
      accessibilityLabel={status.xhsPromo?.enabled ? '免费领 VIP，邀好友或晒小红书' : `邀请好友领 ${inviteReward}`}
      onPress={onInvite}
      android_ripple={{ color: '#FFFFFF14' }}
      style={({ pressed }) => [styles.inviteCard, pressed && { opacity: 0.82 }]}
    >
      <View style={styles.inviteGlyphSlot}>
        <Gift size={22} color="#9FE0BC" weight="duotone" />
      </View>
      <View style={styles.inviteCopy}>
        <Text style={styles.inviteTitle}>
          {status.xhsPromo?.enabled ? '免费领 VIP · 晒小红书 / 邀好友' : `邀好友一起看，各得 ${inviteReward}`}
        </Text>
        <Text style={styles.inviteDesc}>
          {status.xhsPromo?.enabled
            ? `晒小红书最高领 ${status.xhsPromo.maxRewardDays || status.xhsPromo.rewardDays} 天 · 邀好友各得 ${inviteReward}`
            : '新好友领取并登录账号后，奖励自动到账'}
        </Text>
      </View>
      <CaretRight size={16} color="#747971" weight="bold" />
    </Pressable>}

    {/* iOS Subscribed Footer Actions & Compliance Disclosure */}
    {applePurchase && status && <VipAppleSubscribedFooter status={status} apple={apple} />}
    {applePurchase && <VipAppleDisclosure apple={apple} />}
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
    gap: 7,
  },
  heroTopRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heroBrand: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 7 },
  heroTitle: { flex: 1, color: colors.ink, fontSize: 18, fontWeight: '700', lineHeight: 25 },
  heroSubtitle: { color: vipColors.gold, fontSize: 13, lineHeight: 19 },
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
  heroStatusText: { color: colors.warmMuted, fontSize: 12, lineHeight: 18, fontVariant: ['tabular-nums'] },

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
    borderWidth: 1,
    borderColor: 'rgba(255, 184, 128, 0.22)',
    padding: 16,
    gap: 14,
  },
  multiHeader: { gap: 5 },
  planTitleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7 },
  planTitle: { color: colors.ink, fontSize: 16, fontWeight: '700' },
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
  tierRow: { flexDirection: 'row', gap: 8, paddingTop: 6 },
  tierCard: {
    flex: 1,
    minWidth: 0,
    borderRadius: 15,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255, 255, 255, 0.035)',
    borderWidth: 1.2,
    borderColor: 'transparent',
    paddingTop: 15,
    paddingBottom: 11,
    paddingHorizontal: 6,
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
    top: 4,
    right: 4,
    width: 13,
    height: 13,
    borderRadius: 6.5,
    backgroundColor: vipColors.goldStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tierBadge: {
    position: 'absolute',
    top: -9,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    maxWidth: '94%',
  },
  tierBadgeRecommended: { backgroundColor: '#FFC394' },
  tierBadgeSavings: {
    backgroundColor: '#1F1B1C',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 195, 148, 0.36)',
  },
  tierBadgeText: { fontSize: 9.5, fontWeight: '800' },
  tierBadgeRecommendedText: { color: '#261206' },
  tierBadgeSavingsText: { color: '#FFD3B0' },
  tierName: { color: '#D5D1CB', fontSize: 12.5, fontWeight: '700' },
  tierNameSelected: { color: '#FFF4EA' },
  tierPriceWrap: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', marginTop: 2 },
  tierCurrency: { color: '#CFA384', fontSize: 12, fontWeight: '700' },
  tierCurrencySelected: { color: '#F6B882' },
  tierPrice: { color: '#F2ECE6', fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
  tierPriceSelected: { color: '#FFF5EC' },
  tierSub: { color: '#9E9B97', fontSize: 10.5, fontVariant: ['tabular-nums'] },
  tierSubSelected: { color: '#FFDAB9', fontWeight: '600' },
  tierFoot: { color: '#7D7A76', fontSize: 10, marginTop: 1, fontVariant: ['tabular-nums'] },
  tierFootSelected: { color: '#F6B882', fontWeight: '600' },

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
  resumeRoomCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    borderCurve: 'continuous',
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: 'rgba(117, 223, 168, 0.13)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(117, 223, 168, 0.4)',
  },
  resumeRoomCopy: { flex: 1, minWidth: 0, gap: 2 },
  resumeRoomTitle: { color: '#D7F7E5', fontSize: 13.5, fontWeight: '700' },
  resumeRoomDesc: { color: '#9EC8B2', fontSize: 11.5, lineHeight: 16 },
  resumeRoomPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    borderRadius: 999,
    backgroundColor: '#75DFA8',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  resumeRoomPillText: { color: '#0E261B', fontSize: 12, fontWeight: '700' },
});
