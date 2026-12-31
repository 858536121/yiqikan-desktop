import { AppleLoginButton, LoginHint, performAppleLogin } from './apple-login';
import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Mail } from 'lucide-react-native';
import { ArrowsLeftRight } from 'phosphor-react-native/src/icons/ArrowsLeftRight';
import { CaretRight } from 'phosphor-react-native/src/icons/CaretRight';
import { SignOut } from 'phosphor-react-native/src/icons/SignOut';
import { Sparkle } from 'phosphor-react-native/src/icons/Sparkle';
import { formatPublicUserId } from '@yiqikan/shared';
import { loginNames, hasDeviceAuthentication, importQqProfile, signInWithQq, signOutAccount, useAccountProfile } from '../../services/account-auth';
import { resolveWebUrl } from '../../services/environment';
import { clearPartnerStatusCache } from '../../services/partner';
import { authorizeQq, canUseQqLogin } from '../../services/qq-auth';
import { socketService } from '../../services/socket';
import { useVipStatusStore } from '../../services/vip';
import { useRoomStore } from '../../store/useRoomStore';
import { avatarImageUrl } from '../../utils/profile-avatar';
import { AppButton } from './app-ui';
import { ProfileAvatarView, profileStyles as ps } from './profile-ui';

export const accountSwitchMessage = '请先退出房间，再切换账号。';
const qqLogo = require('../../../assets/qq-logo.png');

export function QqAccountPanel({
  displayName,
  qqLoginEnabled,
  appleLoginEnabled,
  contextNotice,
  onEmail,
  onSignedIn,
  onConfirmExitRoom,
}: {
  displayName: string;
  qqLoginEnabled?: boolean;
  appleLoginEnabled?: boolean;
  contextNotice?: { title: string; subtitle: string } | null;
  onEmail: () => void;
  onSignedIn?: () => void;
  onConfirmExitRoom?: (actionLabel: string, proceed: () => void) => void;
}) {
  const effectiveQqLogin = typeof qqLoginEnabled === 'boolean' ? qqLoginEnabled : Boolean(canUseQqLogin);
  const account = useAccountProfile(state => state.summary);
  const inRoom = useRoomStore(state => Boolean(state.roomState));
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState<'qq' | 'apple' | 'sign-out' | null>(null);
  const [switching, setSwitching] = useState(false);
  const pending = useRef(false);
  const signedIn = account?.profileEditable === true;
  const unavailable = Boolean(account?.disabled || account?.deviceRevoked || (account?.restriction?.action === 'ban' && account.restriction.until > Date.now()));
  const blockedByRoom = inRoom && !onConfirmExitRoom;

  const runAfterExitConfirm = (actionLabel: string, proceed: () => void) => {
    if (inRoom && onConfirmExitRoom) {
      onConfirmExitRoom(actionLabel, proceed);
      return;
    }
    proceed();
  };

  async function perform(intent: 'qq' | 'apple' | 'sign-out') {
    if (pending.current) return;
    pending.current = true;
    setBusy(intent);
    setNotice('');
    setError('');
    try {
      if (socketService.hasRoomActivity()) throw new Error(accountSwitchMessage);
      if (intent === 'sign-out') {
        // Disconnect socket BEFORE server revokes the session so the server never pushes
        // a spurious SESSION_REVOKED ("登录已失效") error modal during an intentional sign-out.
        socketService.resetForAccountChange();
        await signOutAccount();
        clearPartnerStatusCache();
        useVipStatusStore.setState({ status: null });
        const room = useRoomStore.getState();
        if (room.errorCode === 'SESSION_REVOKED' || room.errorCode === 'SESSION_EXPIRED') {
          room.setError(null);
        }
        useRoomStore.getState().showToast('已退出账号，当前为游客');
        setNotice('已退出账号，当前为游客');
      } else if (intent === 'apple') {
        if (!await performAppleLogin()) return;
        setSwitching(false);
        useRoomStore.getState().showToast('已用 Apple 登录');
        onSignedIn?.();
        return;
      } else {
        const credential = await authorizeQq();
        if (!credential) return;
        if (socketService.hasRoomActivity()) throw new Error(accountSwitchMessage);
        const { switched, account: signedAccount, qqProfile } = await signInWithQq(credential);
        socketService.resetForAccountChange({ reconnect: true });
        if (switched) clearPartnerStatusCache();
        if (qqProfile && !signedAccount.profileUpdatedAt) {
          await importQqProfile(qqProfile.grant, displayName).catch(() => {});
        }
        useRoomStore.getState().showToast('已用 QQ 登录');
        setSwitching(false);
        onSignedIn?.();
        return;
      }
      setSwitching(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '操作暂未完成，请重试');
    } finally {
      pending.current = false;
      setBusy(null);
    }
  }

  return (
    <View style={styles.page}>
      {!signedIn && !!contextNotice && (
        <View style={styles.contextBanner}>
          <View style={styles.contextIconTile}>
            <Sparkle size={16} color="#FFC091" weight="duotone" />
          </View>
          <View style={styles.contextCopy}>
            <Text style={styles.contextTitle}>{contextNotice.title}</Text>
            <Text style={styles.contextSubtitle}>{contextNotice.subtitle}</Text>
          </View>
        </View>
      )}
      {/* Current Identity Card */}
      <View style={styles.accountCard}>
        <ProfileAvatarView
          size={48}
          avatar={account?.avatar}
          name={displayName}
          imageUri={avatarImageUrl(account?.avatarPath, resolveWebUrl())}
        />
        <View style={styles.accountCopy}>
          <View style={styles.accountNameRow}>
            <Text style={styles.accountName} numberOfLines={1}>{displayName}</Text>
            <View style={[styles.statusBadge, signedIn ? styles.statusBadgeSignedIn : styles.statusBadgeGuest]}>
              <Text style={[styles.statusBadgeText, signedIn ? styles.statusBadgeTextSignedIn : styles.statusBadgeTextGuest]}>
                {signedIn ? account?.loginProvider ? loginNames[account.loginProvider] + ' 登录' : '已登录' : '游客'}
              </Text>
            </View>
          </View>
          <Text style={styles.accountId} numberOfLines={1}>
            {account ? `用户编号 ${formatPublicUserId(account.publicId)}` : '用户编号尚未生成'}
          </Text>
        </View>
      </View>

      {/* Sign-in / Switch Methods */}
      {(!signedIn || switching) && (
        <View style={styles.methodsCard}>
          <View style={styles.methodsHeader}>
            <Text style={styles.methodsTitle}>{signedIn ? '切换登录方式' : '选择登录方式'}</Text>
            {signedIn && switching && (
              <TouchableOpacity
                onPress={() => {
                  setError('');
                  setSwitching(false);
                }}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={styles.cancelSwitchText}>取消</Text>
              </TouchableOpacity>
            )}
          </View>
          <Text style={styles.methodsSubtitle}>
            {signedIn
              ? '切换到其他账号后，本机的片单和观看记录会自动保留。'
              : '登录后可同步头像昵称、双人空间与 VIP 权益，本机记录自动保留。'}
          </Text>
          <View style={styles.methodsButtons}>
            {effectiveQqLogin && (
              <AppButton
                label="QQ 登录"
                iconImage={qqLogo}
                tone="qqLogin"
                testID="qq-sign-in"
                busy={busy === 'qq'}
                disabled={busy !== null || unavailable || blockedByRoom}
                onPress={() => runAfterExitConfirm('QQ 登录', () => void perform('qq'))}
              />
            )}
            {appleLoginEnabled && <AppleLoginButton busy={busy === 'apple'} disabled={busy !== null || unavailable || blockedByRoom}
              onPress={() => runAfterExitConfirm('Apple 登录', () => void perform('apple'))} />}
            {hasDeviceAuthentication() && (
              <AppButton
                label="邮箱登录"
                icon={Mail}
                tone={effectiveQqLogin ? 'secondary' : 'accent'}
                testID="email-sign-in"
                disabled={busy !== null || unavailable || blockedByRoom}
                onPress={() => runAfterExitConfirm('邮箱登录', onEmail)}
              />
            )}
            <LoginHint />
          </View>
        </View>
      )}

      {/* Signed-in Management Actions */}
      {signedIn && !switching && (effectiveQqLogin || hasDeviceAuthentication()) && (
        <View style={styles.actionGroup}>
          <TouchableOpacity
            testID="account-switch"
            accessibilityRole="button"
            accessibilityLabel="使用其他登录方式"
            disabled={busy !== null || unavailable || blockedByRoom}
            onPress={() => {
              setError('');
              setSwitching(true);
            }}
            activeOpacity={0.75}
            style={[styles.switchRow, (busy !== null || unavailable || blockedByRoom) && styles.disabledRow]}
          >
            <ArrowsLeftRight size={19} color="#D9AE88" weight="duotone" />
            <View style={styles.switchCopy}>
              <Text style={styles.switchTitle}>切换账号</Text>
              <Text style={styles.switchSub}>切换账号后保留本机片单和观看记录</Text>
            </View>
            <CaretRight size={16} color="#747971" weight="bold" />
          </TouchableOpacity>
        </View>
      )}

      {signedIn && (
        <TouchableOpacity
          testID="account-sign-out"
          accessibilityRole="button"
          accessibilityLabel="退出账号"
          disabled={busy !== null || blockedByRoom}
          onPress={() => {
            if (inRoom && onConfirmExitRoom) {
              onConfirmExitRoom('退出账号', () => void perform('sign-out'));
              return;
            }
            Alert.alert('退出账号？', '退出后可以继续以游客身份使用，片单和观看记录保留在本机。', [
              { text: '取消', style: 'cancel' },
              { text: '退出账号', style: 'destructive', onPress: () => void perform('sign-out') },
            ]);
          }}
          activeOpacity={0.8}
          style={[styles.signOutBtn, (busy !== null || blockedByRoom) && styles.disabledRow]}
        >
          {busy === 'sign-out' ? (
            <ActivityIndicator size="small" color="#F4A59B" />
          ) : (
            <>
              <SignOut size={17} color="#F4A59B" weight="duotone" />
              <Text style={styles.signOutBtnText}>退出当前账号</Text>
            </>
          )}
        </TouchableOpacity>
      )}

      {inRoom && (
        <Text style={styles.footnote}>
          {onConfirmExitRoom ? '当前在房间内，切换或退出账号前会先引导退出房间。' : accountSwitchMessage}
        </Text>
      )}
      {!!notice && (
        <Text accessibilityLiveRegion="polite" style={styles.noticeText}>
          {notice}
        </Text>
      )}
      {!!error && (
        <Text role="alert" style={ps.error}>
          {error}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    gap: 14,
    paddingTop: 4,
  },
  accountCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: 18,
    borderCurve: 'continuous',
    backgroundColor: '#1C1D20',
  },
  accountCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  accountNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  accountName: {
    color: '#FAF4EE',
    fontSize: 16,
    fontWeight: '700',
    flexShrink: 1,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  statusBadgeSignedIn: {
    backgroundColor: 'rgba(166, 219, 191, 0.14)',
    borderColor: 'rgba(166, 219, 191, 0.34)',
  },
  statusBadgeGuest: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  statusBadgeTextSignedIn: {
    color: '#A6DBBF',
  },
  statusBadgeTextGuest: {
    color: '#ABA5A9',
  },
  accountId: {
    color: '#9296A2',
    fontSize: 12,
  },
  methodsCard: {
    padding: 16,
    borderRadius: 18,
    borderCurve: 'continuous',
    backgroundColor: '#1C1D20',
    gap: 10,
  },
  methodsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  methodsTitle: {
    color: '#FAF4EE',
    fontSize: 15,
    fontWeight: '700',
  },
  cancelSwitchText: {
    color: '#F2A06A',
    fontSize: 13,
    fontWeight: '600',
  },
  methodsSubtitle: {
    color: '#9296A2',
    fontSize: 12,
    lineHeight: 18,
  },
  methodsButtons: {
    gap: 10,
    marginTop: 4,
  },
  actionGroup: {
    borderRadius: 18,
    borderCurve: 'continuous',
    backgroundColor: '#1C1D20',
    overflow: 'hidden',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  switchIconTile: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: 'rgba(255, 195, 148, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 195, 148, 0.26)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  switchTitle: {
    color: '#FAF4EE',
    fontSize: 14.5,
    fontWeight: '600',
  },
  switchSub: {
    color: '#9296A2',
    fontSize: 11.5,
  },
  signOutBtn: {
    minHeight: 50,
    borderRadius: 16,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(240, 138, 142, 0.11)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 6,
  },
  signOutBtnText: {
    color: '#F4A59B',
    fontSize: 14.5,
    fontWeight: '700',
  },
  disabledRow: {
    opacity: 0.45,
  },
  footnote: {
    color: '#8F928B',
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
  noticeText: {
    color: '#A6DBBF',
    fontSize: 12.5,
    textAlign: 'center',
  },
  contextBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderRadius: 16,
    borderCurve: 'continuous',
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: 'rgba(249, 115, 22, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 192, 145, 0.34)',
  },
  contextIconTile: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: 'rgba(249, 115, 22, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  contextCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  contextTitle: {
    color: '#FFE3CC',
    fontSize: 13.5,
    fontWeight: '700',
  },
  contextSubtitle: {
    color: '#D4B9A6',
    fontSize: 12,
    lineHeight: 17,
  },
});
