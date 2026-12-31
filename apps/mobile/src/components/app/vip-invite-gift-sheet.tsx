import { AppleLoginButton, LoginHint, performAppleLogin, useAppleLoginAvailable } from './apple-login';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { ArrowLeft, ChevronRight, ClipboardPaste, Gift, Mail, Sparkles, Ticket, X } from 'lucide-react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import {
  extractVipInviteFromText,
  normalizeVipInviteCode,
  formatInviteReward,
  type VipIncomingReferral,
  type VipInvitation,
} from '@yiqikan/shared';
import {
  getRoomEntryName,
  hasDeviceAuthentication,
  importQqProfile,
  signInWithQq,
  useAccountProfile,
} from '../../services/account-auth';
import { authorizeQq, canUseQqLogin, hasQqAuth } from '../../services/qq-auth';
import { socketService } from '../../services/socket';
import { MODAL_SUPPORTED_ORIENTATIONS } from '../../utils/modal-orientations';
import {
  dismissVipInviteMatch,
  markClipboardInviteHandled,
  markOwnInviteCode,
  refreshVipStatus,
  useVipStatusStore,
  vipRequest,
  type VipInviteIntent,
} from '../../services/vip';
import { useRoomStore } from '../../store/useRoomStore';
import { appControlColors as colors } from '../../theme/colors';
import { AppButton, AppModalKeyboardView } from './app-ui';
import { EmailAccountForm, type EmailAccountMode } from './email-account-form';

const qqLogo = require('../../../assets/qq-logo.png');

export type VipGiftSheetState =
  | { mode: 'gift'; intent: VipInviteIntent }
  | { mode: 'claim'; referral: VipIncomingReferral }
  | { mode: 'enter-code' };

export function VipInviteGiftSheet({
  state,
  onClose,
  onJoinRoom,
}: {
  state: VipGiftSheetState | null;
  onClose: () => void;
  onJoinRoom?: (roomId: string, password?: string) => void;
}) {
  const account = useAccountProfile(s => s.summary);
  const vipStatus = useVipStatusStore(s => s.status);
  const appleLoginEnabled = useAppleLoginAvailable(Boolean(state));
  const qqLoginEnabled = (Platform.OS !== 'ios' || appleLoginEnabled) && (typeof vipStatus?.qqLoginEnabled === 'boolean'
    ? Boolean(hasQqAuth && vipStatus.qqLoginEnabled)
    : Boolean(canUseQqLogin));
  const signedIn = account?.profileEditable === true;
  const inRoom = useRoomStore(s => Boolean(s.roomState));
  const [step, setStep] = useState<'main' | 'email'>('main');
  const [activeIntent, setActiveIntent] = useState<VipInviteIntent | null>(null);
  const [inviterName, setInviterName] = useState('');
  const [codeInput, setCodeInput] = useState('');
  const [emailScreen, setEmailScreen] = useState<{ mode: EmailAccountMode; address: string; notice: string }>({
    mode: 'login',
    address: '',
    notice: '',
  });
  const [busy, setBusy] = useState<'qq' | 'apple' | 'accept' | 'guest' | 'lookup' | null>(null);
  const [error, setError] = useState('');
  const [ineligibleForGift, setIneligibleForGift] = useState(false);
  const pendingRef = useRef(false);

  const visible = Boolean(state);
  const mode = state?.mode ?? 'gift';
  const effectiveMode = mode === 'enter-code' && activeIntent ? 'gift' : mode;

  useEffect(() => {
    if (!state) {
      setStep('main');
      setActiveIntent(null);
      setInviterName('');
      setCodeInput('');
      setError('');
      setBusy(null);
      setIneligibleForGift(false);
      pendingRef.current = false;
      return;
    }
    setStep('main');
    setError('');
    setIneligibleForGift(false);
    if (state.mode === 'gift') {
      setActiveIntent(state.intent);
      setInviterName(state.intent.inviter ?? '');
    } else if (state.mode === 'claim') {
      setActiveIntent(null);
      setInviterName(state.referral.inviter);
    } else {
      setActiveIntent(null);
      setInviterName('');
      setCodeInput('');
    }
  }, [state]);

  useEffect(() => {
    if (!activeIntent?.code || activeIntent.inviter) return;
    let active = true;
    void vipRequest<{ inviter: string }>('preview-invite', { code: activeIntent.code }, false)
      .then(result => {
        if (active) setInviterName(result.inviter);
      })
      .catch(cause => {
        if (active) setError(cause instanceof Error ? cause.message : '这个邀请已失效');
      });
    return () => { active = false; };
  }, [activeIntent?.code, activeIntent?.inviter]);

  const finishWithOptionalRoom = (toast: string, roomId?: string, password?: string) => {
    useRoomStore.getState().showToast(toast);
    onClose();
    if (roomId && onJoinRoom) {
      onJoinRoom(roomId, password);
    }
  };

  const acceptCurrentInvite = async (intent: VipInviteIntent, asGuest: boolean) => {
    const result = await vipRequest<VipInvitation>('accept-invite', {
      code: intent.code,
      platform: Platform.OS,
    });
    await refreshVipStatus().catch(() => {});
    if (result.status === 'expired') {
      markClipboardInviteHandled(intent.code);
      setIneligibleForGift(true);
      setError('这张邀请礼券已过期');
      return;
    }
    markClipboardInviteHandled(intent.code);
    if (result.status === 'rewarded' || result.status === 'limit') {
      finishWithOptionalRoom(`邀请已生效，${formatInviteReward(result.rewardDays)} 已立即到账`, intent.roomId, intent.password);
      return;
    }
    if (asGuest) {
      finishWithOptionalRoom(
        intent.roomId
          ? `已记住「${result.inviter ?? inviterName ?? '好友'}」的礼券，登录后立即到账`
          : `已记住「${result.inviter ?? inviterName ?? '好友'}」的礼券，登录账号后立即领取 ${formatInviteReward(result.rewardDays)}`,
        intent.roomId,
        intent.password,
      );
      return;
    }
    finishWithOptionalRoom(
      intent.roomId
        ? `已收下 ${formatInviteReward(result.rewardDays)} 礼券，登录即到账`
        : `已收下礼券！登录账号后双方各得 ${formatInviteReward(result.rewardDays)}`,
      intent.roomId,
      intent.password,
    );
  };

  const handleAcceptError = (cause: unknown, intent?: VipInviteIntent | null) => {
    const code = (cause as { code?: string } | null)?.code;
    if (code === 'SELF_INVITE') {
      markOwnInviteCode(intent?.code);
    }
    if (code === 'INVITE_NOT_NEW' || code === 'INVITE_ALREADY_BOUND' || code === 'SELF_INVITE' || code === 'INVITE_MUTUAL') {
      markClipboardInviteHandled(intent?.code);
      setIneligibleForGift(true);
      setError(
        intent?.roomId
          ? `${cause instanceof Error && cause.message ? cause.message : '每个账号仅可领取 1 次好友邀请礼券'}，你仍可直接加入好友房间`
          : cause instanceof Error ? cause.message : '暂时无法领取这张好友礼券',
      );
      return;
    }
    setError(cause instanceof Error ? cause.message : '领取失败，请重试');
  };

  const runQqLoginAndProceed = async () => {
    if (pendingRef.current) return;
    if (inRoom || socketService.hasRoomActivity()) {
      setError('请先退出当前房间，再登录账号领取 VIP');
      return;
    }
    pendingRef.current = true;
    setBusy('qq');
    setError('');
    try {
      const credential = await authorizeQq();
      if (!credential) {
        setError('未完成 QQ 授权，可重试或改用邮箱登录');
        return;
      }
      const displayName = await getRoomEntryName();
      const { switched, account: signedAccount, qqProfile } = await signInWithQq(credential);
      socketService.resetForAccountChange({ reconnect: true });
      void switched;
      if (qqProfile && !signedAccount.profileUpdatedAt) {
        await importQqProfile(qqProfile.grant, displayName).catch(() => {});
      }
      if (effectiveMode === 'claim') {
        const refreshed = await refreshVipStatus().catch(() => null);
        const rewarded = (refreshed?.status.referral?.status === 'rewarded' || refreshed?.status.referral?.status === 'limit');
        finishWithOptionalRoom(rewarded ? `登录成功！你的 VIP 奖励已到账` : '已用 QQ 登录');
        return;
      }
      if (activeIntent) {
        try {
          await acceptCurrentInvite(activeIntent, false);
        } catch (cause) {
          handleAcceptError(cause, activeIntent);
        }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'QQ 登录未完成，请重试');
    } finally {
      pendingRef.current = false;
      setBusy(null);
    }
  };

  const runAppleLoginAndProceed = async () => {
    if (pendingRef.current) return;
    if (inRoom || socketService.hasRoomActivity()) {
      setError('请先退出当前房间，再登录账号领取 VIP');
      return;
    }
    pendingRef.current = true;
    setBusy('apple');
    setError('');
    try {
      if (await performAppleLogin()) await handleSignedIn();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Apple 登录未完成，请重试');
    } finally {
      pendingRef.current = false;
      setBusy(null);
    }
  };

  const handleSignedIn = async () => {
    setStep('main');
    setError('');
    if (effectiveMode === 'claim') {
      const refreshed = await refreshVipStatus().catch(() => null);
      const rewarded = (refreshed?.status.referral?.status === 'rewarded' || refreshed?.status.referral?.status === 'limit');
      finishWithOptionalRoom(rewarded ? `登录成功！你的 VIP 奖励已到账` : '已登录账号');
      return;
    }
    if (!activeIntent) {
      onClose();
      return;
    }
    setBusy('accept');
    try {
      await acceptCurrentInvite(activeIntent, false);
    } catch (cause) {
      handleAcceptError(cause, activeIntent);
    } finally {
      setBusy(null);
    }
  };

  const runDirectAccept = async (asGuest: boolean) => {
    if (pendingRef.current || !activeIntent) return;
    pendingRef.current = true;
    setBusy(asGuest ? 'guest' : 'accept');
    setError('');
    try {
      await acceptCurrentInvite(activeIntent, asGuest);
    } catch (cause) {
      handleAcceptError(cause, activeIntent);
    } finally {
      pendingRef.current = false;
      setBusy(null);
    }
  };

  const lookupManualCode = async (raw: string) => {
    const parsed = extractVipInviteFromText(raw);
    const normalized = parsed?.code ?? normalizeVipInviteCode(raw);
    if (!normalized) {
      setError('请输入 6 位好友邀请码，或粘贴完整邀请消息');
      return;
    }
    if (pendingRef.current) return;
    pendingRef.current = true;
    setBusy('lookup');
    setError('');
    Keyboard.dismiss();
    try {
      const preview = await vipRequest<{ inviter: string }>('preview-invite', { code: normalized }, false);
      setInviterName(preview.inviter);
      setActiveIntent({
        code: normalized,
        inviter: preview.inviter,
        roomId: parsed?.roomId,
        password: parsed?.password,
        source: 'manual',
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '没有找到对应的邀请码，请核对后重试');
    } finally {
      pendingRef.current = false;
      setBusy(null);
    }
  };

  const handlePasteCode = async () => {
    try {
      const content = (await Clipboard.getStringAsync()).trim();
      if (!content) {
        setError('剪贴板里还没有邀请码');
        return;
      }
      const parsed = extractVipInviteFromText(content);
      if (parsed?.code) {
        setCodeInput(parsed.code);
        await lookupManualCode(content);
      } else {
        setCodeInput(content.slice(0, 32));
        setError('未在剪贴板里识别到有效邀请码，可手动输入 6 位短码');
      }
    } catch {
      setError('无法读取剪贴板，请手动输入 6 位邀请码');
    }
  };

  const handleClose = () => {
    if (activeIntent?.source === 'clipboard' && activeIntent.code) {
      markClipboardInviteHandled(activeIntent.code);
    } else if (activeIntent?.source === 'ip') {
      void dismissVipInviteMatch();
    }
    onClose();
  };

  const handleDismissIpMatch = () => {
    if (activeIntent?.source === 'ip') {
      void dismissVipInviteMatch();
    }
    onClose();
  };

  const isIpMatch = activeIntent?.source === 'ip';
  const rewardDays = vipStatus?.inviteRewardDays ?? (state?.mode === 'claim' ? state.referral.rewardDays : undefined);
  const reward = formatInviteReward(rewardDays);
  const senderLabel = inviterName || '好友';

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent supportedOrientations={MODAL_SUPPORTED_ORIENTATIONS} onRequestClose={handleClose}>
      <AppModalKeyboardView active={visible} style={styles.backdrop}>
        {androidKeyboardOpen => <>
          <Pressable style={StyleSheet.absoluteFill} onPress={busy ? undefined : handleClose} accessibilityLabel="关闭礼券弹窗" />
          <SafeAreaView edges={androidKeyboardOpen ? [] : ['bottom']} style={styles.sheet}>
          <View style={styles.handleBar} />
          <View style={styles.topRow}>
            {step === 'email' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="返回礼券"
                onPress={() => setStep('main')}
                hitSlop={10}
                style={({ pressed }) => [styles.iconBtn, pressed && styles.iconBtnPressed]}
              >
                <ArrowLeft size={18} color={colors.ink} />
              </Pressable>
            ) : (
              <View style={styles.headerTag}>
                {effectiveMode === 'claim' ? (
                  <Gift size={14} color="#A6DBBF" />
                ) : (
                  <Ticket size={14} color="#FFC394" />
                )}
                <Text style={styles.headerTagText}>
                  {effectiveMode === 'claim'
                    ? '奖励已就绪'
                    : effectiveMode === 'enter-code'
                      ? '填写好友邀请码'
                      : isIpMatch
                        ? '发现好友的观影邀请'
                        : '好友观影礼券'}
                </Text>
              </View>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="关闭"
              disabled={busy !== null}
              onPress={handleClose}
              hitSlop={10}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.iconBtnPressed]}
            >
              <X size={18} color={colors.muted} />
            </Pressable>
          </View>

          {step === 'email' ? (
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.emailScroll}>
              <Text style={styles.emailIntro}>
                {effectiveMode === 'claim'
                  ? `登录邮箱账号后，${reward} 将立即到账。`
                  : `登录邮箱账号即可收下「${senderLabel}」送你的 ${reward} 体验券。`}
              </Text>
              <EmailAccountForm
                mode={emailScreen.mode}
                email={emailScreen.address}
                loginNotice={emailScreen.notice}
                onEmailChange={address => setEmailScreen(curr => ({ ...curr, address, notice: '' }))}
                onModeChange={(nextMode, notice = '') => {
                  Keyboard.dismiss();
                  setEmailScreen(curr => ({ ...curr, mode: nextMode, notice }));
                }}
                onSignedIn={() => void handleSignedIn()}
              />
            </ScrollView>
          ) : effectiveMode === 'enter-code' ? (
            <View style={styles.body}>
              <Text style={styles.enterTitle}>输入 6 位邀请码，双方各得 {reward}</Text>
              <Text style={styles.enterSubtitle}>绑定邀请码并登录账号后，双方立即各得 {reward}。</Text>
              <View style={styles.codeRow}>
                <TextInput
                  testID="vip-manual-code-input"
                  accessibilityLabel="好友邀请码"
                  value={codeInput}
                  onChangeText={value => {
                    const cleaned = value.replace(/\s+/g, '');
                    setCodeInput(cleaned);
                    setError('');
                    if (cleaned.length === 6 && normalizeVipInviteCode(cleaned)) {
                      void lookupManualCode(cleaned);
                    }
                  }}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={32}
                  placeholder="例如 K7M4P8"
                  placeholderTextColor="#7D7980"
                  returnKeyType="done"
                  onSubmitEditing={() => void lookupManualCode(codeInput)}
                  style={styles.codeInput}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="一键粘贴邀请码"
                  disabled={busy !== null}
                  onPress={() => void handlePasteCode()}
                  style={({ pressed }) => [styles.pasteBtn, pressed && styles.pasteBtnPressed]}
                >
                  <ClipboardPaste size={15} color="#FFC394" />
                  <Text style={styles.pasteBtnText}>粘贴</Text>
                </Pressable>
              </View>
              {!!error && <Text role="alert" style={styles.errorText}>{error}</Text>}
              <AppButton
                label="查询礼券"
                tone="accent"
                busy={busy === 'lookup'}
                disabled={!codeInput.trim() || busy !== null}
                onPress={() => void lookupManualCode(codeInput)}
              />
            </View>
          ) : (
            <View style={styles.body}>
              {/* Cinema Ticket Pass */}
              <View style={styles.ticket}>
                <View pointerEvents="none" style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants">
                  <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
                    <Defs>
                      <LinearGradient id="giftTicketBg" x1="0%" y1="0%" x2="100%" y2="100%">
                        <Stop offset="0" stopColor="#3B2518" stopOpacity={1} />
                        <Stop offset="0.55" stopColor="#261B1A" stopOpacity={1} />
                        <Stop offset="1" stopColor="#1B1920" stopOpacity={1} />
                      </LinearGradient>
                      <RadialGradient id="giftTicketGlow" cx="88%" cy="18%" rx="55%" ry="60%">
                        <Stop offset="0" stopColor="#FF9F5A" stopOpacity={0.26} />
                        <Stop offset="1" stopColor="#FF9F5A" stopOpacity={0} />
                      </RadialGradient>
                    </Defs>
                    <Rect width="100%" height="100%" fill="url(#giftTicketBg)" />
                    <Rect width="100%" height="100%" fill="url(#giftTicketGlow)" />
                  </Svg>
                </View>

                <View style={styles.ticketTop}>
                  <View style={styles.ticketPill}>
                    <Sparkles size={12} color="#FFD2A8" />
                    <Text style={styles.ticketPillText}>
                      {effectiveMode === 'claim' ? '礼券已就绪' : `双方各得 ${reward}`}
                    </Text>
                  </View>
                  <Text style={styles.ticketTitle}>
                    {effectiveMode === 'claim'
                      ? `你的 ${reward} 已就绪`
                      : `${senderLabel} 送你 ${formatInviteReward(rewardDays, '不限时 VIP')}`}
                  </Text>
                  <Text style={styles.ticketDesc}>
                    {effectiveMode === 'claim'
                      ? `登录账号立即到账，并同时帮「${senderLabel}」解锁 ${reward}`
                      : `登录账号立即到账，你和「${senderLabel}」各得 ${formatInviteReward(rewardDays, '不限时 VIP')}`}
                  </Text>
                </View>

                <View style={styles.tearRow}>
                  <View style={[styles.notch, styles.notchLeft]} />
                  <View style={styles.dashedLine} />
                  <View style={[styles.notch, styles.notchRight]} />
                </View>

                <View style={styles.ticketStub}>
                  <Text style={styles.stubLabel}>
                    {activeIntent?.roomId
                      ? `附带房间邀请 · 房间 #${activeIntent.roomId}`
                      : effectiveMode === 'claim'
                        ? `来自「${senderLabel}」的邀请奖励`
                        : '全天不限时观影 · 双人共享席位'}
                  </Text>
                </View>
              </View>

              {!!error && <Text role="alert" style={styles.errorText}>{error}</Text>}

              {/* Action Buttons */}
              {ineligibleForGift ? (
                activeIntent?.roomId && onJoinRoom ? (
                  <AppButton
                    label={`直接加入房间 #${activeIntent.roomId}`}
                    tone="accent"
                    onPress={() => {
                      handleClose();
                      onJoinRoom(activeIntent.roomId!, activeIntent.password);
                    }}
                  />
                ) : (
                  <AppButton
                    label="我知道了"
                    tone="quiet"
                    onPress={handleClose}
                  />
                )
              ) : effectiveMode === 'claim' || !signedIn ? (
                <View style={styles.actionStack}>
                  {qqLoginEnabled && (
                    <AppButton
                      testID="vip-gift-qq-login"
                      label={effectiveMode === 'claim' ? 'QQ 一键登录领取' : activeIntent?.roomId ? 'QQ 一键登录并收下进房' : 'QQ 一键登录并收下'}
                      iconImage={qqLogo}
                      tone="qqLogin"
                      busy={busy === 'qq'}
                      disabled={busy !== null}
                      onPress={() => void runQqLoginAndProceed()}
                    />
                  )}
                  {appleLoginEnabled && <AppleLoginButton busy={busy === 'apple'} disabled={busy !== null} onPress={() => void runAppleLoginAndProceed()} />}
                  {hasDeviceAuthentication() && (
                    <AppButton
                      testID="vip-gift-email-login"
                      label={effectiveMode === 'claim' ? '邮箱登录领取' : '邮箱登录并收下'}
                      icon={Mail}
                      tone={qqLoginEnabled ? 'secondary' : 'accent'}
                      disabled={busy !== null}
                      onPress={() => {
                        if (inRoom || socketService.hasRoomActivity()) {
                          setError('请先退出当前房间，再登录账号领取 VIP');
                          return;
                        }
                        setError('');
                        setEmailScreen({ mode: 'login', address: '', notice: '' });
                        setStep('email');
                      }}
                    />
                  )}
                  <LoginHint />
                  {effectiveMode === 'gift' && activeIntent && (
                    <Pressable
                      testID="vip-gift-guest-skip"
                      accessibilityRole="button"
                      disabled={busy !== null}
                      onPress={() => void runDirectAccept(true)}
                      style={({ pressed }) => [styles.escapeLink, pressed && { opacity: 0.65 }]}
                    >
                      {busy === 'guest' ? (
                        <ActivityIndicator size="small" color={colors.warmMuted} />
                      ) : (
                        <>
                          <Text style={styles.escapeText}>
                            {activeIntent.roomId ? '先游客进房，看完再登录领取' : '先以游客收下，稍后再登录领取'}
                          </Text>
                          <ChevronRight size={14} color={colors.warmMuted} />
                        </>
                      )}
                    </Pressable>
                  )}
                  {isIpMatch && (
                    <Pressable
                      accessibilityRole="button"
                      disabled={busy !== null}
                      onPress={handleDismissIpMatch}
                      style={({ pressed }) => [styles.dismissLink, pressed && { opacity: 0.65 }]}
                    >
                      <Text style={styles.dismissText}>这不是我的邀请，忽略</Text>
                    </Pressable>
                  )}
                </View>
              ) : (
                <View style={styles.actionStack}>
                  <AppButton
                    testID="vip-gift-accept-signed"
                    label={activeIntent?.roomId ? '收下礼券并加入房间' : `收下 ${reward} 礼券`}
                    tone="accent"
                    busy={busy === 'accept'}
                    disabled={busy !== null}
                    onPress={() => void runDirectAccept(false)}
                  />
                  {isIpMatch && (
                    <Pressable
                      accessibilityRole="button"
                      disabled={busy !== null}
                      onPress={handleDismissIpMatch}
                      style={({ pressed }) => [styles.dismissLink, pressed && { opacity: 0.65 }]}
                    >
                      <Text style={styles.dismissText}>这不是我的邀请，忽略</Text>
                    </Pressable>
                  )}
                </View>
              )}
            </View>
          )}
          </SafeAreaView>
        </>}
      </AppModalKeyboardView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(6, 7, 10, 0.72)',
  },
  sheet: {
    backgroundColor: '#16161B',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderCurve: 'continuous',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 195, 148, 0.18)',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 16,
    maxHeight: '88%',
  },
  handleBar: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    marginBottom: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  headerTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerTagText: {
    color: colors.warmMuted,
    fontSize: 13,
    fontWeight: '600',
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnPressed: {
    opacity: 0.7,
  },
  body: {
    gap: 14,
  },
  ticket: {
    borderRadius: 20,
    borderCurve: 'continuous',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 184, 128, 0.28)',
    backgroundColor: '#241A18',
  },
  ticketTop: {
    padding: 18,
    gap: 8,
  },
  ticketPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(249, 115, 22, 0.18)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 195, 148, 0.36)',
  },
  ticketPillText: {
    color: '#FFD2A8',
    fontSize: 11.5,
    fontWeight: '700',
  },
  ticketTitle: {
    color: '#FFF6EE',
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 27,
    marginTop: 2,
  },
  ticketDesc: {
    color: '#D5C3B6',
    fontSize: 13,
    lineHeight: 19,
  },
  tearRow: {
    height: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  dashedLine: {
    flex: 1,
    marginHorizontal: 14,
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 200, 160, 0.28)',
  },
  notch: {
    position: 'absolute',
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#16161B',
  },
  notchLeft: { left: -8 },
  notchRight: { right: -8 },
  ticketStub: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.18)',
  },
  stubLabel: {
    color: '#C7B4A6',
    fontSize: 12.5,
    fontWeight: '500',
  },
  actionStack: {
    gap: 10,
  },
  escapeLink: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  escapeText: {
    color: colors.warmMuted,
    fontSize: 13,
    fontWeight: '500',
  },
  dismissLink: {
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissText: {
    color: colors.muted,
    fontSize: 12.5,
  },
  errorText: {
    color: '#F7BA8A',
    fontSize: 13,
    lineHeight: 19,
  },
  enterTitle: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 25,
  },
  enterSubtitle: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
  },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  codeInput: {
    flex: 1,
    minHeight: 50,
    borderRadius: 14,
    borderCurve: 'continuous',
    backgroundColor: '#222229',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 14,
    color: colors.ink,
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 3,
    fontVariant: ['tabular-nums'],
  },
  pasteBtn: {
    minHeight: 50,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255, 195, 148, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 195, 148, 0.3)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pasteBtnPressed: {
    opacity: 0.72,
  },
  pasteBtnText: {
    color: '#FFC394',
    fontSize: 13.5,
    fontWeight: '600',
  },
  emailScroll: {
    gap: 10,
    paddingBottom: 20,
  },
  emailIntro: {
    color: colors.warmMuted,
    fontSize: 13.5,
    lineHeight: 20,
    marginBottom: 4,
  },
});
