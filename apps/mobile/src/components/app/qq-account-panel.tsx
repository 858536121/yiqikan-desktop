import { useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { LogOut, Mail } from 'lucide-react-native';
import { formatPublicUserId } from '@yiqikan/shared';
import { hasDeviceAuthentication, importQqProfile, signInWithQq, signOutAccount, useAccountProfile } from '../../services/account-auth';
import { authorizeQq, canUseQqLogin } from '../../services/qq-auth';
import { socketService } from '../../services/socket';
import { useRoomStore } from '../../store/useRoomStore';
import { AppButton } from './app-ui';
import { profileStyles as ps } from './profile-ui';

export const accountSwitchMessage = '请先退出房间，再切换账号。';
const qqLogo = require('../../../assets/qq-logo.png');

export function QqAccountPanel({
  displayName,
  qqLoginEnabled,
  onEmail,
  onSignedIn,
  onConfirmExitRoom,
}: {
  displayName: string;
  qqLoginEnabled?: boolean;
  onEmail: () => void;
  onSignedIn?: () => void;
  onConfirmExitRoom?: (actionLabel: string, proceed: () => void) => void;
}) {
  const effectiveQqLogin = typeof qqLoginEnabled === 'boolean' ? qqLoginEnabled : Boolean(canUseQqLogin);
  const account = useAccountProfile(state => state.summary);
  const inRoom = useRoomStore(state => Boolean(state.roomState));
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState<'qq' | 'sign-out' | null>(null);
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

  async function perform(intent: 'qq' | 'sign-out') {
    if (pending.current) return;
    pending.current = true;
    setBusy(intent);
    setNotice('');
    setError('');
    try {
      if (socketService.hasRoomActivity()) throw new Error(accountSwitchMessage);
      if (intent === 'sign-out') {
        await signOutAccount();
        socketService.resetForAccountChange();
        const room = useRoomStore.getState();
        if (room.errorCode === 'SESSION_REVOKED') room.setError(null);
        setNotice('已退出账号，当前为游客');
      } else {
        const credential = await authorizeQq();
        if (!credential) return;
        if (socketService.hasRoomActivity()) throw new Error(accountSwitchMessage);
        const { switched, account: signedAccount, qqProfile } = await signInWithQq(credential);
        if (switched) socketService.resetForAccountChange();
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

  return <>
    <Text style={ps.label}>当前账号</Text>
    <View style={ps.group}>
      <View style={ps.row}><View>
        <Text style={ps.rowTitle}>{displayName}</Text>
        {account && <Text style={ps.caption}>用户编号 {formatPublicUserId(account.publicId)}</Text>}
      </View></View>
    </View>
    {(!signedIn || switching) && <>
      <Text style={ps.label}>选择登录方式</Text>
      <Text style={ps.caption}>{signedIn ? '本机的片单和观看记录会自动保留。' : '登录后同步账号头像、昵称与会员权益，本机片单和观看记录会自动保留。'}</Text>
      {effectiveQqLogin && <View style={ps.accountAction}><AppButton label="QQ 登录" iconImage={qqLogo} tone="accent" testID="qq-sign-in"
        busy={busy === 'qq'} disabled={busy !== null || unavailable || blockedByRoom} onPress={() => runAfterExitConfirm('QQ 登录', () => void perform('qq'))} /></View>}
      {hasDeviceAuthentication() && <View style={ps.accountAction}><AppButton label="邮箱登录" icon={Mail} tone={effectiveQqLogin ? 'secondary' : 'accent'}
        testID="email-sign-in" disabled={busy !== null || unavailable || blockedByRoom} onPress={() => runAfterExitConfirm('邮箱登录', onEmail)} /></View>}
    </>}
    {signedIn && !notice && <Text style={ps.caption}>已登录</Text>}
    {signedIn && !switching && (effectiveQqLogin || hasDeviceAuthentication()) && <View style={ps.accountAction}>
      <AppButton label="使用其他登录方式" tone="quiet" testID="account-switch" disabled={busy !== null || unavailable || blockedByRoom}
        onPress={() => { setError(''); setSwitching(true); }} />
    </View>}
    {signedIn && <View style={ps.accountAction}><AppButton label="退出账号" icon={LogOut} tone="quiet" busy={busy === 'sign-out'}
      testID="account-sign-out" disabled={busy !== null || blockedByRoom} onPress={() => {
        if (inRoom && onConfirmExitRoom) {
          onConfirmExitRoom('退出账号', () => void perform('sign-out'));
          return;
        }
        Alert.alert('退出账号？', '退出后可以继续以游客身份使用，片单和观看记录保留在本机。', [
          { text: '取消', style: 'cancel' }, { text: '退出账号', style: 'destructive', onPress: () => void perform('sign-out') },
        ]);
      }} /></View>}
    {inRoom && <Text style={ps.caption}>{onConfirmExitRoom ? '当前在房间内，点击登录或切换账号将先引导退出房间。' : accountSwitchMessage}</Text>}
    {!!notice && <Text accessibilityLiveRegion="polite" style={ps.caption}>{notice}</Text>}
    {!!error && <Text role="alert" style={ps.error}>{error}</Text>}
  </>;
}
