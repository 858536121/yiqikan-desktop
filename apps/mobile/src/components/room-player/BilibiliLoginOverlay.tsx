import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { QrCode, Smartphone, ShieldCheck, X } from 'lucide-react-native';

export interface BilibiliLoginState {
  modalVisible: boolean;
  loggedIn: boolean;
  hasQr: boolean;
  onVideoPage: boolean;
}

interface BilibiliLoginOverlayProps {
  visible: boolean;
  state: BilibiliLoginState;
  isFullscreen: boolean;
  isFloatingPlayer: boolean;
  guestHintDismissed: boolean;
  modalHelperDismissed: boolean;
  savingQr: boolean;
  onOpenLogin: () => void;
  onDismissAndResume: () => void;
  onSaveQrAndOpenBili: () => void;
  onSwitchToSms: () => void;
  onDismissGuestHint: () => void;
  onDismissModalHelper: () => void;
}

export function BilibiliLoginOverlay({
  visible,
  state,
  isFullscreen,
  isFloatingPlayer,
  guestHintDismissed,
  modalHelperDismissed,
  savingQr,
  onOpenLogin,
  onDismissAndResume,
  onSaveQrAndOpenBili,
  onSwitchToSms,
  onDismissGuestHint,
  onDismissModalHelper,
}: BilibiliLoginOverlayProps) {
  if (!visible) return null;

  // 1. 全屏 / 小窗内触发 B 站游客登录弹窗：打破黑盒，明确告知原因并给出双出口
  if (state.modalVisible && (isFullscreen || isFloatingPlayer)) {
    return (
      <View
        testID="bilibili-login-wall-overlay"
        style={[styles.wallBackdrop, isFullscreen ? styles.wallBackdropFullscreen : styles.wallBackdropFloating]}
        pointerEvents="auto"
      >
        <View style={[styles.wallCard, isFullscreen && styles.wallCardCompact]}>
          <View style={styles.wallBadgeRow}>
            <ShieldCheck size={16} color="#FB923C" />
            <Text style={styles.wallBadgeText}>B 站官方登录提示</Text>
          </View>
          <Text style={styles.wallTitle}>B 站提示登录后继续观看</Text>
          <Text style={styles.wallDesc}>
            未登录状态下 B 站约 1 分钟后会暂停提示登录。登录一次即可解锁高清且不再中断，后续自动记住登录态。
          </Text>
          <View style={styles.wallActions}>
            <TouchableOpacity
              testID="bilibili-login-wall-primary"
              style={styles.primaryBtn}
              onPress={onOpenLogin}
              activeOpacity={0.82}
            >
              <Text style={styles.primaryBtnText}>去登录 B 站（推荐）</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="bilibili-login-wall-dismiss"
              style={styles.secondaryBtn}
              onPress={onDismissAndResume}
              activeOpacity={0.78}
            >
              <Text style={styles.secondaryBtnText}>暂不登录，继续试看</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  }

  // 2. 网页态 B 站登录框已打开：底部轻量辅助条（保存二维码去 B 站扫码 / 切换短信登录）
  if (state.modalVisible && !isFullscreen && !isFloatingPlayer && !modalHelperDismissed) {
    return (
      <View testID="bilibili-login-helper-dock" style={styles.helperDockWrap} pointerEvents="box-none">
        <View style={styles.helperDock}>
          <View style={styles.helperHeader}>
            <Text style={styles.helperHint} numberOfLines={1}>
              手机端推荐保存二维码用 B 站扫码，无需输密码
            </Text>
            <TouchableOpacity
              testID="bilibili-login-helper-close"
              onPress={onDismissModalHelper}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={styles.helperCloseBtn}
            >
              <X size={15} color="rgba(255,255,255,0.62)" />
            </TouchableOpacity>
          </View>
          <View style={styles.helperBtnRow}>
            <TouchableOpacity
              testID="bilibili-save-qr-btn"
              style={[styles.helperPrimaryBtn, savingQr && styles.helperBtnDisabled]}
              onPress={onSaveQrAndOpenBili}
              disabled={savingQr}
              activeOpacity={0.82}
            >
              {savingQr ? (
                <ActivityIndicator size="small" color="#FFF7ED" style={styles.btnIcon} />
              ) : (
                <QrCode size={15} color="#FFF7ED" style={styles.btnIcon} />
              )}
              <Text style={styles.helperPrimaryText}>
                {savingQr ? '正在保存二维码…' : '保存二维码 · 去 B 站扫码'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="bilibili-switch-sms-btn"
              style={styles.helperSecondaryBtn}
              onPress={onSwitchToSms}
              activeOpacity={0.78}
            >
              <Smartphone size={14} color="rgba(255,255,255,0.88)" style={styles.btnIcon} />
              <Text style={styles.helperSecondaryText}>短信登录</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  }

  // 3. 网页态进入 B 站播放页且未登录：顶部极轻引导条（可关闭）
  if (state.onVideoPage && !state.loggedIn && !state.modalVisible && !isFullscreen && !isFloatingPlayer && !guestHintDismissed) {
    return (
      <View testID="bilibili-guest-hint-banner" style={styles.guestBannerWrap} pointerEvents="box-none">
        <View style={styles.guestBanner}>
          <Text style={styles.guestBannerText} numberOfLines={1}>
            未登录 B 站可能 1 分钟后暂停
          </Text>
          <TouchableOpacity
            testID="bilibili-guest-hint-login"
            style={styles.guestBannerCta}
            onPress={onOpenLogin}
            activeOpacity={0.8}
          >
            <Text style={styles.guestBannerCtaText}>去登录看高清</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="bilibili-guest-hint-close"
            onPress={onDismissGuestHint}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={styles.guestBannerClose}
          >
            <X size={14} color="rgba(255,255,255,0.58)" />
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  wallBackdrop: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(8, 10, 14, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    zIndex: 60,
  },
  wallBackdropFullscreen: {
    paddingHorizontal: 32,
  },
  wallBackdropFloating: {
    paddingHorizontal: 16,
  },
  wallCard: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 18,
    backgroundColor: 'rgba(22, 23, 28, 0.96)',
    borderWidth: 1,
    borderColor: 'rgba(251, 146, 60, 0.28)',
    paddingHorizontal: 20,
    paddingVertical: 18,
  },
  wallCardCompact: {
    maxWidth: 380,
    paddingVertical: 16,
  },
  wallBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  wallBadgeText: {
    color: '#FDBA74',
    fontSize: 12,
    fontWeight: '600',
  },
  wallTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 6,
  },
  wallDesc: {
    color: 'rgba(255, 255, 255, 0.72)',
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 16,
  },
  wallActions: {
    gap: 10,
  },
  primaryBtn: {
    height: 42,
    borderRadius: 12,
    backgroundColor: '#F97316',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFF7ED',
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryBtn: {
    height: 38,
    borderRadius: 11,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    color: 'rgba(255, 255, 255, 0.82)',
    fontSize: 13,
    fontWeight: '600',
  },
  helperDockWrap: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 14,
    zIndex: 55,
    alignItems: 'center',
  },
  helperDock: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 16,
    backgroundColor: 'rgba(20, 21, 26, 0.96)',
    borderWidth: 1,
    borderColor: 'rgba(251, 146, 60, 0.3)',
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 9,
  },
  helperHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  helperHint: {
    flex: 1,
    color: 'rgba(255, 255, 255, 0.78)',
    fontSize: 12,
  },
  helperCloseBtn: {
    padding: 2,
  },
  helperBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  helperPrimaryBtn: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#F97316',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  helperBtnDisabled: {
    opacity: 0.7,
  },
  helperPrimaryText: {
    color: '#FFF7ED',
    fontSize: 13,
    fontWeight: '700',
  },
  helperSecondaryBtn: {
    height: 38,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  helperSecondaryText: {
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: 12,
    fontWeight: '600',
  },
  btnIcon: {
    marginRight: 5,
  },
  guestBannerWrap: {
    position: 'absolute',
    top: 8,
    left: 10,
    right: 10,
    zIndex: 40,
    alignItems: 'center',
  },
  guestBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(18, 20, 26, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(251, 146, 60, 0.28)',
    borderRadius: 999,
    paddingLeft: 13,
    paddingRight: 8,
    paddingVertical: 6,
    gap: 8,
    maxWidth: '100%',
  },
  guestBannerText: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: 12,
    flexShrink: 1,
  },
  guestBannerCta: {
    backgroundColor: '#F97316',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  guestBannerCtaText: {
    color: '#FFF7ED',
    fontSize: 11,
    fontWeight: '700',
  },
  guestBannerClose: {
    padding: 2,
  },
});
