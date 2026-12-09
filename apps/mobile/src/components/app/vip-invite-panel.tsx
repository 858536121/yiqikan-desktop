import { useEffect, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { CheckCircle2, ChevronRight, Copy, Gift, Ticket } from 'lucide-react-native';
import {
  normalizeVipInviteCode,
  VIP_INVITE_REWARD_DAYS,
  VIP_SHORT_INVITE_PATTERN,
  type VipIncomingReferral,
  type VipInvitation,
} from '@yiqikan/shared';
import {
  markClipboardTextSelfCopied,
  markOwnInviteCode,
  vipRequest,
  type VipInviteIntent,
} from '../../services/vip';
import { useRoomStore } from '../../store/useRoomStore';
import { appControlColors } from '../../theme/colors';
import { AppButton } from './app-ui';
import { profileStyles as styles } from './profile-ui';

export function VipInvitePanel({
  incoming,
  active,
  signedIn,
  canEnterCode,
  referral,
  onLogin,
  onJoin,
  onCodeReady,
  onOpenCodeSheet,
}: {
  incoming?: VipInviteIntent;
  active: boolean;
  signedIn: boolean;
  canEnterCode?: boolean;
  referral?: VipIncomingReferral | null;
  onLogin: () => void;
  onJoin?: () => void;
  onCodeReady?: (code: string) => void;
  onOpenCodeSheet?: () => void;
}) {
  const [code, setCode] = useState('');
  const [stats, setStats] = useState<VipInvitation>();
  const [accepted, setAccepted] = useState<VipInvitation>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(Boolean(incoming));
  const [retry, setRetry] = useState(0);
  const incomingCode = incoming?.code;

  useEffect(() => {
    if (!signedIn || !active || incomingCode) return;
    let mounted = true;
    let refreshing = false;
    async function refresh() {
      if (refreshing || AppState.currentState !== 'active') return;
      refreshing = true;
      try {
        const result = await vipRequest<VipInvitation>('invitation');
        if (mounted) {
          setStats(result);
          if (result.code) {
            markOwnInviteCode(result.code);
            onCodeReady?.(result.code);
          }
        }
      } catch {} finally {
        refreshing = false;
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 8000);
    return () => { mounted = false; clearInterval(timer); };
  }, [signedIn, active, incomingCode, onCodeReady]);

  useEffect(() => {
    if (!incomingCode || !active || accepted) return;
    let mounted = true;
    setBusy(true);
    setError('');
    void vipRequest<VipInvitation>('accept-invite', { code: incomingCode, platform: Platform.OS })
      .then(result => {
        if (!mounted) return;
        setBusy(false);
        setAccepted(result);
      })
      .catch(e => {
        if (!mounted) return;
        setBusy(false);
        setError(e instanceof Error ? e.message : '邀请登记失败');
      });
    return () => { mounted = false; };
  }, [incomingCode, active, accepted, retry]);

  async function run(action: 'copy-code' | 'accept') {
    if (action === 'copy-code' && !signedIn) { onLogin(); return; }
    setBusy(true);
    setError('');
    try {
      if (action === 'copy-code') {
        const invitation = stats ?? await vipRequest<VipInvitation>('invitation');
        if (!invitation.code) throw new Error('无法获取邀请码');
        await Clipboard.setStringAsync(invitation.code);
        markClipboardTextSelfCopied(invitation.code, invitation.code);
        useRoomStore.getState().showToast(`邀请码 ${invitation.code} 已复制，发给好友即可`);
      } else {
        const value = normalizeVipInviteCode(code);
        if (!value) throw new Error('请输入有效的 6 位邀请码');
        setAccepted(await vipRequest<VipInvitation>('accept-invite', { code: value, platform: Platform.OS }));
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : '暂时无法处理邀请'); }
    finally { setBusy(false); }
  }

  const inviter = accepted?.inviter ?? incoming?.inviter;
  const rewardDays = accepted?.rewardDays ?? stats?.rewardDays ?? VIP_INVITE_REWARD_DAYS;
  const maxPer30Days = Math.max(1, stats?.maxPer30Days ?? 5);
  const dotTotal = Math.min(10, maxPer30Days);
  const rewardedCount = Math.min(dotTotal, stats?.rewarded ?? 0);
  const pendingCount = stats?.pending ?? 0;
  const message = accepted?.status === 'pending' || accepted?.status === 'qualified'
    ? `已收下礼券！登录账号后，双方各得 ${rewardDays} 天 VIP 立即到账。`
    : accepted?.status === 'rewarded' ? `双方各 ${rewardDays} 天 VIP 已立即到账`
      : accepted?.status === 'limit' ? `你的 ${rewardDays} 天 VIP 已到账`
        : accepted?.status === 'expired' ? '这次邀请已过期'
          : busy && incoming ? '正在登记邀请…' : '';
  const isShort = Boolean(stats?.code && VIP_SHORT_INVITE_PATTERN.test(stats.code));

  return <View style={[styles.group, inviteStyles.card]}>
    <View style={inviteStyles.headerRow}>
      <View style={inviteStyles.badge}>
        <Gift size={13} color="#A6DBBF" />
        <Text style={inviteStyles.badgeText}>双方各得 {rewardDays} 天 VIP</Text>
      </View>
      {!incoming && signedIn && (
        <View style={inviteStyles.progressWrap}>
          <View style={inviteStyles.dots}>
            {Array.from({ length: dotTotal }, (_, idx) => (
              <View key={idx} style={[inviteStyles.dot, idx < rewardedCount && inviteStyles.dotActive]} />
            ))}
          </View>
          <Text style={inviteStyles.counter}>近 30 天 {stats?.rewarded ?? 0}/{maxPer30Days}</Text>
        </View>
      )}
    </View>

    {incoming ? (
      <Text accessibilityRole="header" style={inviteStyles.title}>
        {inviter ? `${inviter}送你 ${rewardDays} 天 VIP` : `好友送你 ${rewardDays} 天 VIP 体验券`}
      </Text>
    ) : (
      <>
        <View style={inviteStyles.stepsRow}>
          <Text style={inviteStyles.stepText}>① 发口令或电影票</Text>
          <Text style={inviteStyles.stepArrow}>→</Text>
          <Text style={inviteStyles.stepText}>② 好友登录</Text>
          <Text style={inviteStyles.stepArrow}>→</Text>
          <Text style={inviteStyles.stepHighlight}>③ 双方立即到账</Text>
        </View>
        {signedIn && pendingCount > 0 && (
          <Text style={inviteStyles.pendingNotice}>当前有 {pendingCount} 位好友已领券，登录后即自动到账</Text>
        )}
      </>
    )}

    {!incoming && signedIn && stats?.code && (
      <View style={inviteStyles.codeBox}>
        <View style={inviteStyles.codeMeta}>
          <Text style={inviteStyles.codeLabel}>我的专属邀请码</Text>
          <Text style={inviteStyles.codeValue} selectable>{stats.code}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="复制邀请码"
          disabled={busy}
          onPress={() => void run('copy-code')}
          style={({ pressed }) => [inviteStyles.copyPill, pressed && { opacity: 0.7 }]}
        >
          <Copy size={13} color="#FFC394" />
          <Text style={inviteStyles.copyPillText}>{isShort ? '复制短码' : '复制'}</Text>
        </Pressable>
      </View>
    )}

    {!incoming && !signedIn && (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="登录后生成专属邀请码"
        onPress={onLogin}
        style={({ pressed }) => [inviteStyles.loginPrompt, pressed && { opacity: 0.78 }]}
      >
        <Text style={inviteStyles.loginPromptText}>登录后自动绑定专属邀请码，好友扫码即可领 {rewardDays} 天 VIP</Text>
        <View style={inviteStyles.loginPromptAction}>
          <Text style={inviteStyles.loginPromptActionText}>去登录</Text>
          <ChevronRight size={14} color="#FFC394" />
        </View>
      </Pressable>
    )}

    {!incoming && canEnterCode && onOpenCodeSheet && (
      <Pressable
        testID="vip-enter-code-entry"
        accessibilityRole="button"
        onPress={onOpenCodeSheet}
        style={({ pressed }) => [inviteStyles.manualEntryRow, pressed && { opacity: 0.72 }]}
      >
        <Ticket size={15} color="#FFC394" />
        <Text style={inviteStyles.manualEntryText}>收到好友邀请码？填写各得 {rewardDays} 天 VIP</Text>
        <ChevronRight size={15} color="#c09a8d" />
      </Pressable>
    )}

    {!incoming && !canEnterCode && referral && (
      <Pressable
        accessibilityRole={referral.requiresLogin ? 'button' : 'text'}
        disabled={!referral.requiresLogin}
        onPress={referral.requiresLogin ? onLogin : undefined}
        style={({ pressed }) => [inviteStyles.referralRow, referral.requiresLogin && pressed && { opacity: 0.75 }]}
      >
        <CheckCircle2 size={15} color="#A6DBBF" />
        <Text style={inviteStyles.referralRowText}>
          {referral.status === 'rewarded' || referral.status === 'limit'
            ? `已使用「${referral.inviter}」的邀请码 · ${referral.rewardDays} 天 VIP 已到账`
            : referral.requiresLogin
              ? `已收下「${referral.inviter}」的 ${referral.rewardDays} 天 VIP，登录立即到账`
              : `已绑定「${referral.inviter}」的邀请码`}
        </Text>
        {referral.requiresLogin && <ChevronRight size={14} color="#A6DBBF" />}
      </Pressable>
    )}

    {!incoming && !canEnterCode && !referral && (
      <Text style={inviteStyles.eligibilityNote}>每个账号可领取 1 次好友邀请；邀请好友登录双方各得 {rewardDays} 天 VIP</Text>
    )}

    {!incoming && canEnterCode && !onOpenCodeSheet && <>
      <TextInput accessibilityLabel="邀请码" style={styles.input} value={code} onChangeText={setCode} autoCapitalize="characters"
        autoCorrect={false} maxLength={32} placeholder="输入好友的 6 位邀请码" placeholderTextColor="#858980" />
      {!!code.trim() && <AppButton label="接受邀请" tone="quiet" busy={busy} onPress={() => void run('accept')} />}
    </>}

    {onJoin && <AppButton label="加入房间" tone="accent" disabled={busy} onPress={onJoin} />}
    {!!(error || message) && <Text accessibilityLiveRegion="polite" style={inviteStyles.caption}>{error || message}</Text>}
    {incoming && error && !accepted && <AppButton label="重试登记" tone="quiet" busy={busy} onPress={() => setRetry(value => value + 1)} />}
  </View>;
}

const inviteStyles = StyleSheet.create({
  card: { padding: 14, gap: 10 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 999,
    backgroundColor: 'rgba(159, 224, 188, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(159, 224, 188, 0.28)',
  },
  badgeText: { color: '#A6DBBF', fontSize: 11.5, fontWeight: '700' },
  progressWrap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.14)' },
  dotActive: { backgroundColor: '#A6DBBF' },
  counter: { color: appControlColors.muted, fontSize: 11.5, fontVariant: ['tabular-nums'] },
  title: { color: appControlColors.ink, fontSize: 16, fontWeight: '700' },
  stepsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 },
  stepText: { color: '#b5b2ba', fontSize: 11.5 },
  stepArrow: { color: '#6b6a72', fontSize: 11 },
  stepHighlight: { color: '#ffd1b2', fontSize: 11.5, fontWeight: '600' },
  pendingNotice: { color: '#A6DBBF', fontSize: 11.5, lineHeight: 17 },
  caption: { color: appControlColors.muted, fontSize: 12, lineHeight: 18 },
  codeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: '#15151b',
    borderRadius: 11,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 195, 148, 0.28)',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  codeMeta: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
  codeLabel: { color: '#9c969f', fontSize: 11.5 },
  codeValue: { color: '#FFE4CD', fontSize: 16.5, fontWeight: '800', letterSpacing: 2, fontVariant: ['tabular-nums'] },
  copyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6.5,
    borderRadius: 9,
    backgroundColor: 'rgba(255, 195, 148, 0.14)',
  },
  copyPillText: { color: '#FFC394', fontSize: 12, fontWeight: '600' },
  loginPrompt: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 11,
    backgroundColor: 'rgba(255, 195, 148, 0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 195, 148, 0.22)',
  },
  loginPromptText: { flex: 1, minWidth: 0, color: '#ddd4ce', fontSize: 12, lineHeight: 17 },
  loginPromptAction: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  loginPromptActionText: { color: '#FFC394', fontSize: 12.5, fontWeight: '700' },
  manualEntryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 11,
    backgroundColor: 'rgba(255, 195, 148, 0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 195, 148, 0.26)',
  },
  manualEntryText: { flex: 1, color: '#ffd1b2', fontSize: 12.5, fontWeight: '600' },
  referralRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 11,
    backgroundColor: 'rgba(159, 224, 188, 0.09)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(159, 224, 188, 0.24)',
  },
  referralRowText: { flex: 1, color: '#cfead9', fontSize: 12, lineHeight: 17 },
  eligibilityNote: { color: '#8f8b96', fontSize: 11.5, lineHeight: 16 },
});
