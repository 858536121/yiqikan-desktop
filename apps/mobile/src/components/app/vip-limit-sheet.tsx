import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Reanimated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronRight, Crown, Gift, X } from 'lucide-react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { formatInviteReward, type VipStatus } from '@yiqikan/shared';
import { haptics } from '../../services/haptics';
import { appControlColors as colors, vipColors } from '../../theme/colors';
import { MODAL_SUPPORTED_ORIENTATIONS } from '../../utils/modal-orientations';
import { VipDiamondEmblemSvg } from '../icons/PartnerArtworkIcons';

export function VipLimitSheet({
  mode,
  vipStatus,
  onClose,
  onOpenVip,
  onOpenInvite,
}: {
  mode: 'warning' | 'expired' | null;
  vipStatus: VipStatus | null;
  onClose: () => void;
  onOpenVip: () => void;
  onOpenInvite: () => void;
}) {
  const insets = useSafeAreaInsets();
  const visible = Boolean(mode);
  const isExpired = mode === 'expired';
  const translateY = useSharedValue(0);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (visible) translateY.value = 0;
  }, [translateY, visible]);

  const dismissWithHaptic = useCallback(() => {
    haptics.selection();
    onCloseRef.current();
  }, []);

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY([6, 9999])
        .failOffsetX([-24, 24])
        .onUpdate((event) => {
          translateY.value = event.translationY > 0 ? event.translationY : event.translationY * 0.16;
        })
        .onEnd((event) => {
          if (event.translationY > 88 || event.velocityY > 750) {
            translateY.value = withTiming(420, { duration: 170 }, (finished) => {
              if (finished) scheduleOnRN(dismissWithHaptic);
            });
          } else {
            translateY.value = withSpring(0, { damping: 22, stiffness: 280 });
          }
        }),
    [dismissWithHaptic, translateY],
  );

  const animatedSheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const inviteReward = formatInviteReward(vipStatus?.inviteRewardDays);
  const xhsEnabled = Boolean(vipStatus?.xhsPromo?.enabled);
  const freeLinkLabel = xhsEnabled
    ? '免费领 VIP · 邀好友或晒小红书'
    : `免费领 VIP · 邀好友各得 ${inviteReward}`;

  const heading = isExpired
    ? (vipStatus?.dailyFreeMinutes ? `今天的 ${vipStatus.dailyFreeMinutes} 分钟已用完` : '今日免费时长已用完')
    : '今日免费时长还剩 5 分钟';
  const subtitle = isExpired
    ? '明天 00:00 恢复免费时长'
    : '到点后将暂停房间同步与语音';

  const passMeta = '一起同步观看、语音连麦、玩双人小游戏';

  const ctaLabel = isExpired ? '开通双人 VIP · 返回房间' : '开通双人 VIP · 继续使用';

  const handleOpenVip = () => {
    haptics.impact('light');
    onOpenVip();
  };

  const handleOpenInvite = () => {
    haptics.selection();
    onOpenInvite();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      statusBarTranslucent
      supportedOrientations={MODAL_SUPPORTED_ORIENTATIONS}
      onRequestClose={onClose}
    >
      <GestureHandlerRootView style={styles.root}>
        <View style={styles.backdrop}>
          <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
          <Reanimated.View
            accessibilityViewIsModal
            style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 18) }, animatedSheetStyle]}
          >
            {/* Draggable Minimal Header */}
            <GestureDetector gesture={panGesture}>
              <View style={styles.headerWrap}>
                <View style={styles.handle} />
                <View style={styles.headerRow}>
                  <View style={styles.headerCopy}>
                    <Text accessibilityRole="header" style={styles.title}>{heading}</Text>
                    <Text style={styles.subtitle}>{subtitle}</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="关闭"
                    onPress={onClose}
                    hitSlop={8}
                    style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}
                  >
                    <X size={18} color="#9A979B" strokeWidth={2} />
                  </Pressable>
                </View>
              </View>
            </GestureDetector>

            {/* Black-Gold Cinema VIP Membership Card */}
            <View style={styles.passCard}>
              <View pointerEvents="none" style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants">
                <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
                  <Defs>
                    <LinearGradient id="vipPassCardBg" x1="0%" y1="0%" x2="100%" y2="100%">
                      <Stop offset="0" stopColor="#312016" stopOpacity={1} />
                      <Stop offset="0.48" stopColor="#1F1818" stopOpacity={1} />
                      <Stop offset="1" stopColor="#17161C" stopOpacity={1} />
                    </LinearGradient>
                    <RadialGradient id="vipPassCardGlow" cx="90%" cy="10%" rx="58%" ry="64%">
                      <Stop offset="0" stopColor="#FF9F5A" stopOpacity={0.24} />
                      <Stop offset="1" stopColor="#FF9F5A" stopOpacity={0} />
                    </RadialGradient>
                  </Defs>
                  <Rect width="100%" height="100%" fill="url(#vipPassCardBg)" />
                  <Rect width="100%" height="100%" fill="url(#vipPassCardGlow)" />
                </Svg>
              </View>

              {/* Top Metallic Sheen Line */}
              <View pointerEvents="none" style={styles.passTopSheen} />

              <View style={styles.passHeader}>
                <View style={styles.passBrand}>
                  <VipDiamondEmblemSvg size={20} />
                  <Text style={styles.passBrandText}>异起看 · 双人 VIP</Text>
                </View>
                <View style={styles.passTag}>
                  <Text style={styles.passTagText}>1 人买 · 2 人用</Text>
                </View>
              </View>

              <View style={styles.passCopy}>
                <Text style={styles.passHeadline}>房间不限时长</Text>
                <Text style={styles.passMeta} numberOfLines={1} adjustsFontSizeToFit>{passMeta}</Text>
              </View>

              {/* High-Contrast Paywall CTA (matches VipAppleActions) */}
              <Pressable
                testID="vip-limit-open-vip"
                accessibilityRole="button"
                accessibilityLabel={ctaLabel}
                onPress={handleOpenVip}
                android_ripple={{ color: colors.accentButton.ripple }}
                style={({ pressed }) => [styles.ctaButton, pressed && styles.ctaButtonPressed]}
              >
                <Crown size={17} color={colors.accentButton.ink} strokeWidth={2.2} />
                <Text style={styles.ctaText} numberOfLines={1} adjustsFontSizeToFit>
                  {ctaLabel}
                </Text>
              </Pressable>
            </View>

            {/* Clean Subordinate Footer */}
            {!isExpired ? (
              <View style={styles.footerStack}>
                <Pressable
                  testID="vip-limit-continue"
                  accessibilityRole="button"
                  accessibilityLabel="暂不开通"
                  onPress={onClose}
                  android_ripple={{ color: '#FFFFFF16' }}
                  style={({ pressed }) => [styles.continueBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.continueBtnText}>暂不开通</Text>
                </Pressable>

                <Pressable
                  testID="vip-limit-open-invite"
                  accessibilityRole="button"
                  accessibilityLabel={freeLinkLabel}
                  onPress={handleOpenInvite}
                  hitSlop={{ top: 8, bottom: 8, left: 16, right: 16 }}
                  style={({ pressed }) => [styles.inlineLink, pressed && styles.pressed]}
                >
                  <Gift size={13.5} color="#A6A1A5" strokeWidth={1.9} />
                  <Text style={styles.inlineLinkText}>{freeLinkLabel}</Text>
                  <ChevronRight size={13.5} color="#7D7A80" strokeWidth={2} />
                </Pressable>
              </View>
            ) : (
              <View style={styles.expiredFooter}>
                <Pressable
                  testID="vip-limit-open-invite"
                  accessibilityRole="button"
                  accessibilityLabel={freeLinkLabel}
                  onPress={handleOpenInvite}
                  hitSlop={{ top: 10, bottom: 10, left: 16, right: 16 }}
                  style={({ pressed }) => [styles.inlineLink, pressed && styles.pressed]}
                >
                  <Gift size={14} color={colors.warmMuted} strokeWidth={1.9} />
                  <Text style={styles.inlineLinkTextWarm}>{freeLinkLabel}</Text>
                  <ChevronRight size={14} color="#9E8D84" strokeWidth={2} />
                </Pressable>

                <Pressable
                  testID="vip-limit-dismiss"
                  accessibilityRole="button"
                  accessibilityLabel="暂不开通"
                  onPress={onClose}
                  hitSlop={{ top: 8, bottom: 8, left: 20, right: 20 }}
                  style={({ pressed }) => [styles.dismissBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.dismissText}>暂不开通</Text>
                </Pressable>
              </View>
            )}
          </Reanimated.View>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
  },
  sheet: {
    backgroundColor: '#131318',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  headerWrap: {
    marginBottom: 16,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginTop: 18,
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  title: {
    color: colors.ink,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  subtitle: {
    color: '#96939A',
    fontSize: 13,
    lineHeight: 18,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },

  passCard: {
    borderRadius: 20,
    borderCurve: 'continuous',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 192, 145, 0.28)',
    backgroundColor: '#1F1818',
    padding: 15,
    gap: 11,
  },
  passTopSheen: {
    position: 'absolute',
    top: 0,
    left: 24,
    right: 24,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255, 224, 198, 0.35)',
  },
  passHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  passBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  passBrandText: {
    color: vipColors.gold,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  passTag: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 195, 148, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 195, 148, 0.36)',
  },
  passTagText: {
    color: '#FFD9BA',
    fontSize: 11,
    fontWeight: '700',
  },
  passCopy: {
    gap: 4,
  },
  passHeadline: {
    color: '#FFF6EE',
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.15,
  },
  passMeta: {
    color: '#D5C3B6',
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: '500',
  },
  ctaButton: {
    minHeight: 49,
    marginTop: 2,
    borderRadius: 14,
    borderCurve: 'continuous',
    backgroundColor: colors.accentButton.fill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.accentButton.edge,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 16,
    overflow: 'hidden',
  },
  ctaButtonPressed: {
    backgroundColor: colors.accentButton.pressed,
  },
  ctaText: {
    color: colors.accentButton.ink,
    fontSize: 15.5,
    fontWeight: '800',
    letterSpacing: 0.15,
  },

  footerStack: {
    marginTop: 12,
    gap: 8,
    alignItems: 'center',
  },
  continueBtn: {
    width: '100%',
    minHeight: 46,
    borderRadius: 14,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  continueBtnText: {
    color: '#EAE6E3',
    fontSize: 14.5,
    fontWeight: '600',
  },
  expiredFooter: {
    marginTop: 12,
    gap: 4,
    alignItems: 'center',
  },
  inlineLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 34,
    paddingHorizontal: 8,
  },
  inlineLinkText: {
    color: '#9C989E',
    fontSize: 12.5,
    fontWeight: '500',
  },
  inlineLinkTextWarm: {
    color: colors.warmMuted,
    fontSize: 13,
    fontWeight: '500',
  },
  dismissBtn: {
    minHeight: 30,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  dismissText: {
    color: '#76737A',
    fontSize: 12,
    fontWeight: '500',
  },
  pressed: {
    opacity: 0.72,
  },
});
