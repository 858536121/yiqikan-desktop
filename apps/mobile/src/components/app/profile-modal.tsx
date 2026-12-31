import { performAppleLogin, useAppleLoginAvailable } from './apple-login';
import { APP_BACKGROUND, appControlColors } from '../../theme/colors';
import React, { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View, Text, Modal, Pressable, TouchableOpacity, TextInput, ActivityIndicator, Linking, Platform, Image, Switch, ScrollView, Keyboard, KeyboardAvoidingView } from 'react-native';
import { X, KeyRound, Trash2, Info, ChevronRight, ChevronLeft, Edit2, Settings2, History, MessageCircle, SlidersHorizontal, HardDrive, UserRoundMinus, Flag, RefreshCw, FileText, ShieldCheck, ExternalLink, Copy, Gem, Gift, Ticket } from 'lucide-react-native';
import { Camera as PhCamera } from 'phosphor-react-native/src/icons/Camera';
import { CaretRight as PhCaretRight } from 'phosphor-react-native/src/icons/CaretRight';
import { Copy as PhCopy } from 'phosphor-react-native/src/icons/Copy';
import { X as PhX } from 'phosphor-react-native/src/icons/X';
import { VipDiamondEmblemSvg } from '../icons/PartnerArtworkIcons';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import Constants from 'expo-constants';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatPublicUserId, type ProfileAvatar, type VipStatus } from '@yiqikan/shared';
import { loginNames, requestAccountDeletion, checkDeletionReceipts, getRoomEntryName, hasDeviceAuthentication, importQqProfile, refreshAccountProfile, saveAccountProfile, signInWithQq, uploadProfileAvatar, useAccountProfile } from '../../services/account-auth';
import { useRoomStore } from '../../store/useRoomStore';
import { socketService } from '../../services/socket';
import { otaService } from '../../services/ota-service';
import { ConfirmDialog, ConfirmDialogProps } from './confirm-dialog';

import { openSafetyPanel } from './safety-sheet';
import { mobileTelemetry } from '../../services/telemetry';
import { openAppUpdate } from '../../services/app-update';
import { openInAppUrl } from '../../services/in-app-browser';
import { haptics } from '../../services/haptics';
import { selectProfileAvatar } from '../../services/avatar-selection';
import { checkUnreadFeedbackReplies, newFeedbackRequestId } from '../../services/help-feedback';
import { resolveWebUrl } from '../../services/environment';
import { avatarImageUrl } from '../../utils/profile-avatar';
import { MODAL_SUPPORTED_ORIENTATIONS } from '../../utils/modal-orientations';
import { HelpCenter } from './help-center';
import { ProfileAvatarView, ProfileHeader, ProfileRow, profileStyles as ps } from './profile-ui';
import { ProfileInviteCard, ProfileInvitePanel } from './profile-invite-panel';
import { WatchlistProfileEntry } from './watchlist-ui';
import { QqLoginProbeRow } from './qq-login-probe-row';
import { QqAccountPanel } from './qq-account-panel';
import { EmailAccountForm, type EmailAccountMode } from './email-account-form';
import { authorizeQq, canUseQqLogin, hasQqAuth } from '../../services/qq-auth';
import { ProfileLoginActions } from './profile-login-actions';
import { refreshVipStatus, type VipInviteIntent } from '../../services/vip';
import { VipPanel } from './vip-panel';
import { preloadAppleVipProduct } from './vip-apple-actions';
import { VipInvitePanel } from './vip-invite-panel';
import type { VipGiftSheetState } from './vip-invite-gift-sheet';
import { PartnerBindSheet, PartnerManageSheet, PartnerProfileStage } from './partner-stage';
import { clearPartnerStatusCache, refreshPartnerStatus, updatePartnerSettings, usePartnerStore } from '../../services/partner';
import { clearPartnerWatchlistCache, refreshPartnerWatchlist, usePartnerWatchlist } from '../../services/partner-watchlist';
import { useWatchlists } from '../../services/watchlists';

const USERNAME_CACHE_KEY = '@yiqikan_username';
const PLAYBACK_HISTORY_KEY = '@yiqikan_playback_history';

type ProfileHistoryPreview = {
  count: number;
  latest: {
    title: string;
    currentTime: number;
    duration: number;
    progressRatio: number;
    isFinished: boolean;
    updatedAt: number;
  } | null;
};

function formatCompactDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (v: number) => String(v).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function formatCompactHistoryWhen(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return '';
  const now = Date.now();
  const diff = Math.max(0, now - ts);
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  const d = new Date(ts);
  const cur = new Date(now);
  const startToday = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate()).getTime();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (ts >= startToday) return `今天 ${hh}:${mm}`;
  if (ts >= startToday - 86_400_000) return `昨天 ${hh}:${mm}`;
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

function parseProfileHistoryPreview(raw: string | null): ProfileHistoryPreview {
  if (!raw) return { count: 0, latest: null };
  try {
    const list = JSON.parse(raw);
    if (!Array.isArray(list) || !list.length) return { count: 0, latest: null };
    const first = list[0];
    if (!first || typeof first !== 'object' || typeof first.url !== 'string') return { count: 0, latest: null };
    const rawTitle = typeof first.title === 'string' ? first.title : '';
    const cleaned = rawTitle
      .replace(/_哔哩哔哩_bilibili.*$/i, '')
      .replace(/[_-]\s*(?:腾讯视频|优酷|爱奇艺|芒果TV).*$/i, '')
      .replace(/【[^】]*】|\[[^\]]*\]/g, '')
      .trim();
    const currentTime = typeof first.currentTime === 'number' && Number.isFinite(first.currentTime) ? first.currentTime : 0;
    const duration = typeof first.duration === 'number' && Number.isFinite(first.duration) ? first.duration : 0;
    const isFinished = Boolean(first.isFinished);
    const progressRatio = isFinished
      ? 1
      : duration > 0 && currentTime > 0
        ? Math.min(1, Math.max(0, currentTime / duration))
        : typeof first.progressPercent === 'number' && first.progressPercent > 0
          ? Math.min(1, Math.max(0, first.progressPercent / 100))
          : 0;
    return {
      count: list.length,
      latest: {
        title: cleaned || '上次看过的视频',
        currentTime,
        duration,
        progressRatio,
        isFinished,
        updatedAt: typeof first.updatedAt === 'number' ? first.updatedAt : 0,
      },
    };
  } catch {
    return { count: 0, latest: null };
  }
}

interface ProfileModalProps {
  visible: boolean;
  onClose: () => void;
  embedded?: boolean;
  active?: boolean;
  onOpenHistory?: () => void;
  onOpenWatchlists?: () => void;
  onCreateInviteRoom?: () => void;
  onBackHandlerChange?: (handler: (() => boolean) | null) => void;
  onForceUpdate?: (info: { releaseNotes: string; downloadUrl: string }) => void;
  vipTarget?: { section: 'vip' | 'invite'; invite?: VipInviteIntent; source?: 'vip_warning' | 'vip_expired' | 'profile' };
  vipResumeRoom?: { roomId: string; password?: string } | null;
  onClearVipResumeRoom?: () => void;
  onDismissVipInvite?: () => void;
  onJoinVipInvite?: () => void;
  onVipPaid?: () => void;
  onOpenGiftSheet?: (state: VipGiftSheetState) => void;
  onExitRoomForAccount?: (options?: { silent?: boolean }) => void;
  onRejoinRoom?: (roomId: string, password?: string) => void | Promise<void>;
}

export function ProfileModal({ visible, onClose, onForceUpdate, embedded = false, active = visible, onOpenHistory, onOpenWatchlists, onCreateInviteRoom, onBackHandlerChange, vipTarget, vipResumeRoom, onClearVipResumeRoom, onDismissVipInvite, onJoinVipInvite, onVipPaid, onOpenGiftSheet, onExitRoomForAccount, onRejoinRoom }: ProfileModalProps) {
  const insets = useSafeAreaInsets();
  const profileScroll = useRef<ScrollView | null>(null);
  const nicknameY = useRef(0);
  const nicknameFocused = useRef(false);
  const revealNickname = () => {
    if (nicknameFocused.current) profileScroll.current?.scrollTo({ y: Math.max(0, nicknameY.current - 16), animated: true });
  };
  const [section, setSection] = useState<'home'|'edit'|'help'|'invite'|'settings'|'security'|'storage'|'account'|'email'|'vip'>('home');
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => { setScrolled(false); }, [section]);
  const [vipStatus, setVipStatus] = useState<VipStatus | null>(null);
  const [inviteCode, setInviteCode] = useState<string | undefined>(undefined);
  const [quickLogin, setQuickLogin] = useState<'qq' | 'apple' | null>(null);
  const [vipError, setVipError] = useState('');
  const [vipPending, setVipPending] = useState(false);
  const [vipPaidOrderId, setVipPaidOrderId] = useState<string>();
  const vipRefresh = useRef<() => void>(() => {});
  const vipLoginReturn = useRef<'vip' | 'invite' | null>(null);
  const [vipLoginIntent, setVipLoginIntent] = useState<'vip' | 'invite' | null>(null);
  const setLoginReturnTarget = (target: 'vip' | 'invite' | null) => {
    vipLoginReturn.current = target;
    setVipLoginIntent(target);
  };
  const loginContextNotice = vipLoginIntent === 'vip'
    ? { title: '登录后自动返回开通双人 VIP', subtitle: '会员权益绑定至个人账号，绑定 TA 双方同享、换机不丢失' }
    : vipLoginIntent === 'invite'
      ? { title: '登录后自动返回领取免费 VIP', subtitle: '邀好友与小红书打卡奖励将直接发放到你的账号' }
      : null;
  const inviteReturn = useRef<'home' | 'vip'>('home');
  const paidCallback = useRef(onVipPaid);
  paidCallback.current = onVipPaid;
  const [emailScreen, setEmailScreen] = useState<{ mode: EmailAccountMode; address: string; notice: string }>({ mode: 'login', address: '', notice: '' });
  const [pickingAvatar,setPickingAvatar] = useState(false);
  const [avatarImage,setAvatarImage] = useState<string|null>(null);
  const [avatarId,setAvatarId] = useState<string|null>(null);
  const uploadId = useRef('');
  const editSession = useRef(0);
  const saveInFlight = useRef(false);
  const pickInFlight = useRef(false);
  const mounted = useRef(true);
  const profileVisible = useRef(visible && active);
  profileVisible.current = visible && active;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; editSession.current++; }; }, []);
  const [avatar, setAvatar] = useState<ProfileAvatar>('yi');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaveError, setProfileSaveError] = useState('');
  const helpBack = useRef<(() => boolean) | null>(null);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(false);
  const [savingConsent, setSavingConsent] = useState(false);
  const [hapticsEnabled, setHapticsEnabled] = useState(() => haptics.isEnabled());
  useEffect(() => {
    void haptics.init().then(setHapticsEnabled);
    return haptics.subscribe(setHapticsEnabled);
  }, []);
  const [username, setUsername] = useState('未设置昵称');
  const [editName, setEditName] = useState('');
  const [bundleVersion, setBundleVersion] = useState('1.12.0');
  const [isChecking, setIsChecking] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [downloadTip, setDownloadTip] = useState('');
  const [isViewingAbout, setIsViewingAbout] = useState(false);
  const [isViewingPrivacy, setIsViewingPrivacy] = useState(false);
  const [dialogConfig, setDialogConfig] = useState<Partial<ConfirmDialogProps> | null>(null);
  const [partnerBindOpen, setPartnerBindOpen] = useState(false);
  const [partnerManageOpen, setPartnerManageOpen] = useState(false);
  const [partnerInvBusy, setPartnerInvBusy] = useState(false);
  const partnerStatus = usePartnerStore((state) => state.status);
  const partnerWatchlist = usePartnerWatchlist((state) => state.snapshot);
  const localWatchlists = useWatchlists((state) => state.data.lists);
  const [rejoinCandidate, setRejoinCandidate] = useState<{ roomId: string; password?: string } | null>(null);
  const [historyPreview, setHistoryPreview] = useState<ProfileHistoryPreview>({ count: 0, latest: null });
  const [unreadFeedbackReplies, setUnreadFeedbackReplies] = useState(0);
  const roomState = useRoomStore((state) => state.roomState);
  const isRoomHost = useRoomStore((state) => state.isHost);
  const isConnected = useRoomStore((state) => state.isConnected);
  const errorCode = useRoomStore((state) => state.errorCode);
  const account = useAccountProfile((state) => state.summary);
  useEffect(() => { if (roomState) setRejoinCandidate(null); }, [roomState]);
  useEffect(() => {
    if (!visible || !active || section !== 'home') return;
    let alive = true;
    void AsyncStorage.getItem(PLAYBACK_HISTORY_KEY)
      .then(raw => { if (alive) setHistoryPreview(parseProfileHistoryPreview(raw)); })
      .catch(() => {});
    if (account?.userId && typeof checkUnreadFeedbackReplies === 'function') {
      void checkUnreadFeedbackReplies(account.userId)
        .then(count => { if (alive) setUnreadFeedbackReplies(count); })
        .catch(() => {});
    }
    return () => { alive = false; };
  }, [visible, active, section, account?.userId]);
  const vipEntrySource = useRef<'vip_warning' | 'vip_expired' | 'profile'>('profile');
  useEffect(() => {
    if (vipTarget) {
      inviteReturn.current = 'home';
      if (vipTarget.section === 'vip') vipEntrySource.current = vipTarget.source ?? 'profile';
      setSection(vipTarget.section);
    }
  }, [vipTarget]);
  useEffect(() => {
    if (!active || !hasDeviceAuthentication()) return;
    let mounted = true;
    let running = false;
    let queued = false;
    const refresh = (queueIfRunning = false) => {
      if (!mounted) return;
      if (running) {
        if (queueIfRunning) queued = true;
        return;
      }
      running = true;
      void refreshPartnerStatus({ force: true });
      void refreshVipStatus().then(({ status, pending, paid, paidOrderId }) => {
        if (!mounted) return;
        setVipStatus(status);
        const appleSkus = (status.plans ?? [])
          .map(plan => plan.appleProductId)
          .filter((sku): sku is string => Boolean(sku));
        preloadAppleVipProduct(appleSkus.length > 0 ? appleSkus : status.appleProductId);
        setVipPending(pending);
        setVipError('');
        if (paid) {
          setVipPaidOrderId(paidOrderId);
          useRoomStore.getState().showToast('支付成功，VIP 已开通');
          paidCallback.current?.();
        }
        if (status.signedIn && vipLoginReturn.current) {
          setSection(vipLoginReturn.current);
          setLoginReturnTarget(null);
        }
      }).catch(error => { if (mounted) setVipError(error.message); }).finally(() => {
        running = false;
        if (queued) {
          queued = false;
          refresh();
        }
      });
    };
    vipRefresh.current = () => refresh(true);
    refresh();
    const listener = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    const timer = setInterval(() => { if (AppState.currentState === 'active') refresh(); }, 12000);
    return () => { mounted = false; listener.remove(); clearInterval(timer); };
  }, [active, account?.userId, account?.profileEditable]);
  const canReturnFromAccount = useAccountProfile((state) => state.canReturnFromAccount);
  const displayName = canReturnFromAccount ? account?.nickname || '影迷' : username;
  const accountLoading = useAccountProfile((state) => state.loading);
  const accountError = useAccountProfile((state) => state.error);
  const accountCached = useAccountProfile((state) => state.cached);
  const restriction = account?.restriction;
  const restrictionActive = restriction && restriction.until > Date.now();
  const accountRestricted = account?.disabled || account?.deviceRevoked || restrictionActive;
  const profileEditable = account?.profileEditable === true && !accountRestricted;
  const signedIn = account?.profileEditable === true;
  const appleLoginEnabled = useAppleLoginAvailable(active && visible && (!signedIn || section === 'account'));
  const qqLoginEnabled = (Platform.OS !== 'ios' || appleLoginEnabled) && (typeof vipStatus?.qqLoginEnabled === 'boolean'
    ? Boolean(hasQqAuth && vipStatus.qqLoginEnabled)
    : Boolean(canUseQqLogin));
  const emailLoginEnabled = hasDeviceAuthentication();
  const showAccountEntry = emailLoginEnabled || qqLoginEnabled || canReturnFromAccount;
  const inviteToSignIn = showAccountEntry && !signedIn && !accountRestricted;
  const profileLoginHint = !profileEditable && !accountRestricted ? '登录后可设置昵称和头像' : undefined;
  const legacyId = !account ? socketService?.getUserId?.() : null;
  const legacyFeedbackId = legacyId && /^safe:[a-f0-9]{64}$/.test(legacyId) ? legacyId : null;
  useEffect(() => {
    if (!canReturnFromAccount && account?.profileUpdatedAt && account.nickname) {
      setUsername(account.nickname);
      void AsyncStorage.setItem(USERNAME_CACHE_KEY, account.nickname).catch(() => {});
    }
  }, [account?.profileUpdatedAt, account?.nickname, canReturnFromAccount]);
  useEffect(() => {
    if (!visible || !active || canReturnFromAccount) return;
    let current = true;
    void getRoomEntryName().then(name => {
      const profile = useAccountProfile.getState?.();
      if (current && name && !profile?.canReturnFromAccount && !profile?.summary?.profileUpdatedAt) setUsername(name);
    });
    return () => { current = false; };
  }, [visible, active, canReturnFromAccount, signedIn]);
  const confirmExitRoomThen = (actionLabel: string, onProceed: () => void) => {
    const store = useRoomStore.getState();
    const liveRoom = store.roomState;
    const hasActivity = Boolean(liveRoom || socketService.hasRoomActivity?.());
    if (!hasActivity) {
      onProceed();
      return;
    }
    const host = Boolean(store.isHost);
    const activeRoomId = liveRoom?.id;
    const activePassword = store.savedPassword || undefined;
    setDialogConfig({
      title: host ? `解散房间并${actionLabel}` : `退出房间并${actionLabel}`,
      message: host
        ? `${actionLabel}需要先解散当前房间${activeRoomId ? `（${activeRoomId}）` : ''}，房间内其他成员也会同步退出。确认继续吗？`
        : `${actionLabel}需要先退出当前房间${activeRoomId ? `（${activeRoomId}）` : ''}，完成后可一键回到原房间。`,
      confirmText: host ? '解散并继续' : '退房并继续',
      cancelText: '取消',
      type: host ? 'danger' : 'warning',
      icon: 'logout',
      onConfirm: () => {
        if (!host && activeRoomId) {
          setRejoinCandidate({ roomId: activeRoomId, password: activePassword });
        }
        if (onExitRoomForAccount) {
          onExitRoomForAccount({ silent: true });
        } else if (activeRoomId) {
          socketService.leaveRoom(activeRoomId);
        }
        if (Platform.OS === 'ios') {
          setTimeout(onProceed, 260);
        } else {
          onProceed();
        }
      },
    });
  };

  const handleManualExitRoom = () => {
    const store = useRoomStore.getState();
    const liveRoom = store.roomState;
    if (!liveRoom?.id) return;
    const host = Boolean(store.isHost);
    setDialogConfig({
      title: host ? '解散房间' : '退出房间',
      message: host
        ? `确认要解散当前观影房间（${liveRoom.id}）吗？解散后所有成员将立即退出观影。`
        : `确认要退出当前观影房间（${liveRoom.id}）吗？`,
      confirmText: '确定',
      cancelText: '取消',
      type: host ? 'danger' : 'warning',
      icon: 'logout',
      onConfirm: () => {
        if (onExitRoomForAccount) {
          onExitRoomForAccount();
        } else {
          socketService.leaveRoom(liveRoom.id);
        }
      },
    });
  };

  const handleQuickAppleLogin = async () => {
    if (quickLogin) return;
    if (useRoomStore.getState().roomState || socketService.hasRoomActivity()) {
      useRoomStore.getState().showToast('请先退出房间，再登录账号');
      return;
    }
    setQuickLogin('apple');
    try {
      if (!await performAppleLogin()) return;
      useRoomStore.getState().showToast('已用 Apple 登录');
      vipRefresh.current();
    } catch (cause) {
      useRoomStore.getState().showToast(cause instanceof Error ? cause.message : 'Apple 登录未完成，请重试');
    } finally { setQuickLogin(null); }
  };

  const handleQuickQqLogin = async () => {
    if (quickLogin) return;
    if (useRoomStore.getState().roomState || socketService.hasRoomActivity()) {
      useRoomStore.getState().showToast('请先退出房间，再登录账号');
      return;
    }
    setQuickLogin('qq');
    try {
      const credential = await authorizeQq();
      if (!credential) return;
      if (socketService.hasRoomActivity()) {
        useRoomStore.getState().showToast('请先退出房间，再登录账号');
        return;
      }
      const { switched, account: signedAccount, qqProfile } = await signInWithQq(credential);
      socketService.resetForAccountChange({ reconnect: true });
      if (switched) {
        clearPartnerStatusCache();
        clearPartnerWatchlistCache();
      }
      if (qqProfile && !signedAccount.profileUpdatedAt) {
        await importQqProfile(qqProfile.grant, displayName).catch(() => {});
      }
      useRoomStore.getState().showToast('已用 QQ 登录');
      vipRefresh.current();
    } catch (cause) {
      useRoomStore.getState().showToast(cause instanceof Error ? cause.message : 'QQ 登录未完成，请重试');
    } finally {
      setQuickLogin(null);
    }
  };

  const refreshProfile = () => {
    void AsyncStorage.getItem('@yiqikan_safety_token')
      .then(token => refreshAccountProfile(token))
      .catch(() => {
        if (!useAccountProfile.getState().error) useAccountProfile.setState({
          error: '读取账号信息失败，请点击刷新重试', cached: Boolean(useAccountProfile.getState().summary),
        });
      });
  };
  const feedbackInfo = () => [
    '异起看帮助与反馈',
    `用户编号：${account ? formatPublicUserId(account.publicId) : '尚未生成'}`,
    ...(legacyFeedbackId ? [`旧版房间身份：${legacyFeedbackId}`] : []),
    `平台：${Platform.OS}`,
    `App 版本：${Constants.nativeAppVersion || Constants.expoConfig?.version || '未知'}`,
    `热更新版本：${bundleVersion}`,
    `错误码：${errorCode || '无'}`,
    accountCached ? '账号状态：待联网确认' : `账号状态：${account?.disabled ? '已停用' : account?.deviceRevoked ? '设备已撤销' : restrictionActive ? restriction.action === 'ban' ? '临时封禁' : '禁言' : account ? '正常' : '未获取'}`,
    '问题描述：',
  ].join('\n');
  const copyAccountInfo = async (feedback = false) => {
    try {
      if (!feedback && !account) return;
      await Clipboard.setStringAsync(feedback ? feedbackInfo() : formatPublicUserId(account!.publicId));
      useRoomStore.getState().showToast(feedback ? '反馈信息已复制，可私信给开发者并补充问题' : '用户编号已复制');
    } catch { useRoomStore.getState().showToast('复制失败，请重试'); }
  };

  useEffect(() => {
    if (visible && active) refreshProfile();
  }, [visible, active, isConnected, errorCode]);

  useEffect(() => {
    if (!visible || !active || section !== 'edit') return;
    const shown = Keyboard.addListener('keyboardDidShow', revealNickname);
    return () => { shown.remove(); nicknameFocused.current = false; };
  }, [visible, active, section]);

  const handleBack = () => {
    if (section === 'help' && helpBack.current?.()) return true;
    if (isViewingPrivacy) { setIsViewingPrivacy(false); return true; }
    if (isViewingAbout) { setIsViewingAbout(false); return true; }
    if (section !== 'home') {
      if (section === 'invite') {
        if (vipTarget?.invite) onDismissVipInvite?.();
        const target = inviteReturn.current;
        inviteReturn.current = 'home';
        setSection(target);
        return true;
      }
      if (section === 'edit') { editSession.current++; nicknameFocused.current = false; }
      if (section === 'edit' || section === 'email') Keyboard.dismiss();
      if (section === 'email' && emailScreen.mode !== 'login') {
        setEmailScreen(current => ({ ...current, mode: 'login', notice: '' }));
        return true;
      }
      if (section === 'account' && vipLoginReturn.current) {
        const target = vipLoginReturn.current;
        setLoginReturnTarget(null);
        setSection(target);
        return true;
      }
      setSection(section === 'email' ? 'account' : section === 'storage' ? 'settings' : 'home');
      return true;
    }
    return false;
  };
  useEffect(() => {
    if (!embedded || !active || !onBackHandlerChange) return;
    onBackHandlerChange(handleBack);
    return () => onBackHandlerChange(null);
  }, [embedded, active, section, emailScreen.mode, isViewingPrivacy, isViewingAbout, onBackHandlerChange, onDismissVipInvite, vipTarget]);

  const showConfirm = (opts: Omit<ConfirmDialogProps, 'visible' | 'onConfirm' | 'onCancel'> & { onConfirm?: () => void | Promise<void>; onCancel?: () => void }) => {
    setDialogConfig(opts);
  };

  const showAlert = (opts: Omit<ConfirmDialogProps, 'visible' | 'cancelText' | 'onConfirm' | 'onCancel'> & { onConfirm?: () => void | Promise<void> }) => {
    setDialogConfig({ ...opts, cancelText: null });
  };

  useEffect(() => {
    if (visible && active) {
      void checkDeletionReceipts().then(ids => {
        if (ids.length) showAlert({ title: '账号已注销', message: ids.map(formatPublicUserId).join('、') + ' 已完成注销。', type: 'info', confirmText: '知道了' });
      }).catch(() => {});
      mobileTelemetry.getEnabled().then(setAnalyticsEnabled);
      otaService.getCurrentBundleVersion().then((v) => {
        setBundleVersion(v);
      });
      if (!embedded) {
        setSection('home');
        setIsViewingAbout(false);
        setIsViewingPrivacy(false);
        setDownloadProgress(null);
        setDownloadTip('');
      }
    }
  }, [visible, active, embedded]);

  useEffect(()=>{if(section!=='edit'||!active||!visible){editSession.current++;setPickingAvatar(false);setAvatarImage(null);}},[section,active,visible]);
  const chooseAvatar = async () => {
    if (pickInFlight.current || saveInFlight.current) return;
    const ticket = editSession.current;
    const currentEdit = () => mounted.current && profileVisible.current && ticket === editSession.current;
    Keyboard.dismiss();
    pickInFlight.current = true;
    setPickingAvatar(true); setProfileSaveError('');
    try {
      const image = await selectProfileAvatar();
      if (currentEdit() && image) { setAvatarImage(image); uploadId.current = newFeedbackRequestId(); }
    } catch (error) {
      if (currentEdit()) setProfileSaveError(error instanceof Error ? error.message : '无法选择照片，请重试或更新安装包');
    } finally { pickInFlight.current = false; if (mounted.current) setPickingAvatar(false); }
  };
  const handleSaveName = async () => {
    if (saveInFlight.current || pickInFlight.current) return;
    if (!profileEditable) { setProfileSaveError('登录后才能设置昵称和头像'); return; }
    if (!editName.trim() || editName.trim().length > 30) { setProfileSaveError('请填写 1 至 30 字的昵称'); return; }
    const ticket = editSession.current;
    const currentEdit = () => mounted.current && profileVisible.current && ticket === editSession.current;
    Keyboard.dismiss();
    saveInFlight.current = true;
    setSavingProfile(true); setProfileSaveError('');
    try {
      const selectedId=avatarImage ? (await uploadProfileAvatar(avatarImage,uploadId.current)).avatarId : avatarId;
      await saveAccountProfile(editName.trim(), avatar, selectedId);
      if (!canReturnFromAccount) {
        if (mounted.current) setUsername(editName.trim());
        try { await AsyncStorage.setItem(USERNAME_CACHE_KEY, editName.trim()); } catch { useRoomStore.getState().showToast('资料已保存，本地缓存失败，请联网刷新'); }
      }
      // A committed save still updates the account, but may not redirect a newer page or draft.
      if (currentEdit()) setSection('home');
    } catch (error) { if (currentEdit()) setProfileSaveError(error instanceof Error ? error.message : '保存失败，请重试'); }
    finally { saveInFlight.current = false; if (mounted.current) setSavingProfile(false); }
  };
  const openProfileEditor = () => {
    if (!profileEditable) {
      if (accountRestricted) { useRoomStore.getState().showToast('当前账号或设备受限'); return; }
      if (showAccountEntry) setSection('account');
      else useRoomStore.getState().showToast('登录后才能设置昵称和头像');
      return;
    }
    editSession.current++;
    setEditName(displayName);
    setAvatar(account?.avatar ?? 'yi');
    setAvatarId(account?.avatarId ?? null);
    setAvatarImage(null);
    setProfileSaveError('');
    setSection('edit');
  };
  const handleClearRecords = (kind: 'cache'|'history'|'input') => {
    const title = kind === 'history' ? '清空观看历史' : kind === 'input' ? '清空输入记录' : '清理首页配置缓存';
    showConfirm({ title, message: kind === 'history' ? '清除本机观看记录后无法恢复。保留昵称、账号身份和其他设置。' : kind === 'input' ? '仅清除本机搜索和地址输入记录，保留观看历史。' : '下次联网会重新获取首页配置。保留观看历史、昵称和账号身份。',
      confirmText: '确认清除', cancelText: '取消', type: 'danger', icon: 'alert', onConfirm: async () => {
        try {
          if (kind === 'cache') {
            const keys = await AsyncStorage.getAllKeys();
            await AsyncStorage.multiRemove(keys.filter(key => key === '@recommend_sites' || key.startsWith('@recommend_sites:') || key.startsWith('@search_template:')));
          } else {
            await AsyncStorage.removeItem(kind === 'history' ? PLAYBACK_HISTORY_KEY : '@recent_url');
            if (kind === 'history') setHistoryPreview({ count: 0, latest: null });
          }
          useRoomStore.getState().showToast('已清除');
        } catch { useRoomStore.getState().showToast('清除失败，请重试'); }
      } });
  };

  const handleCheckUpdate = async () => {
    if (isChecking || downloadProgress !== null) return;
    if (otaService.isDownloading()) {
      useRoomStore.getState().showToast('更新正在后台下载，请稍后再检查');
      return;
    }
    if (!otaService.beginUpdateFlow()) {
      useRoomStore.getState().showToast('正在检查更新，请稍后再试');
      return;
    }
    setIsChecking(true);
    try {
      const res = await otaService.checkUpdate();
      if (res.status === 'OTA_UPDATE_AVAILABLE' && res.latestBundleVersion) {
        try {
          setDownloadTip('正在下载更新');
          setDownloadProgress(0);

          await otaService.downloadAndApply(
            res.bundleUrl!,
            res.latestBundleVersion!,
            res.bundleHash,
            (p) => setDownloadProgress(p)
          );

          setDownloadProgress(null);

          otaService.markRestartPromptShown(res.latestBundleVersion);
          showConfirm({
            title: '更新已就绪',
            message: `新版本 v${res.latestBundleVersion} 已下载就绪，是否立即重启应用生效？`,
            confirmText: '立即重启',
            cancelText: '稍后生效',
            type: 'info',
            icon: 'info',
            onConfirm: async () => {
              try {
                await otaService.reloadApp();
              } catch (error: any) {
                showAlert({
                  title: '自动重启失败',
                  message: `更新已下载，请关闭并重新打开应用使更新生效。\n${error?.message || ''}`,
                  confirmText: '知道了', type: 'warning', icon: 'alert',
                });
              }
            },
          });
        } catch (err: any) {
          showAlert({
            title: '下载失败',
            message: err?.message || '下载更新失败',
            type: 'danger',
            icon: 'alert',
          });
        } finally {
          setDownloadProgress(null);
        }
      } else if (res.status === 'APP_UPDATE_REQUIRED') {
        if (res.forceAppUpdate && onForceUpdate) {
          // 强制更新：通知父组件显示全屏遮罩
          onForceUpdate({
            releaseNotes: res.releaseNotes || '当前版本已不再支持，请更新至最新版本以继续使用。',
            downloadUrl: res.appDownloadUrl || '',
          });
          onClose();
        } else {
          // 非强制：支持应用内一键下载并自动调起安装
          showConfirm({
            title: '发现新版本',
            message: res.releaseNotes || '请更新至最新版本 App 以获得完整功能支持。',
            confirmText: Platform.OS === 'ios' ? '前往 App Store' : '立即更新',
            cancelText: '稍后',
            type: 'info',
            icon: 'info',
            onConfirm: async () => {
              if (Platform.OS === 'android' && res.appDownloadUrl) {
                try {
                  setIsChecking(true);
                  setDownloadTip('正在下载安装包');
                  setDownloadProgress(0);

                  await otaService.downloadAndInstallApk(res.appDownloadUrl, (p) => {
                    setDownloadProgress(p);
                  });
                } catch (err: any) {
                  showConfirm({
                    title: '应用内下载失败',
                    message: '未能自动调起安装，是否前往浏览器下载？',
                    confirmText: '在浏览器中打开',
                    cancelText: '取消',
                    type: 'warning',
                    icon: 'alert',
                    onConfirm: () => {
                      Linking.openURL(res.appDownloadUrl!).catch(() => {});
                    },
                  });
                } finally {
                  setIsChecking(false);
                  setDownloadProgress(null);
                }
              } else {
                openAppUpdate(res.appDownloadUrl).catch(error => useRoomStore.getState().showToast(error.message));
              }
            },
          });
        }
      } else if (res.status === 'UP_TO_DATE') {
        showAlert({
          title: '版本检查',
          message: `当前已是最新版本 (v${bundleVersion})，无需更新。`,
          confirmText: '我知道了',
          type: 'info',
          icon: 'info',
        });
      } else {
        showAlert({
          title: '检查失败',
          message: res.error || '无法连接到更新服务器',
          type: 'warning',
          icon: 'alert',
        });
      }
    } catch (e: any) {
      showAlert({
        title: '检查失败',
        message: e?.message || '检查更新失败',
        type: 'warning',
        icon: 'alert',
      });
    } finally {
      setIsChecking(false);
      otaService.endUpdateFlow();
    }
  };

  const handleAbout = () => {
    setIsViewingAbout(true);
  };

  const handleDataRequest = async () => {
    try {
      const statisticsId = await AsyncStorage.getItem('@yiqikan_telemetry_distinct_id');
      showAlert({ title: '隐私与数据请求', message: `如需查询、更正或删除服务端数据，请联系 858536121@qq.com，并提供以下标识以便核实。请勿发送房间密码或身份密钥。\n\n用户编号：${account ? formatPublicUserId(account.publicId) : '尚未生成，请联网刷新'}${legacyFeedbackId ? `\n旧版房间身份：${legacyFeedbackId}` : ''}\n统计标识：${statisticsId || '尚未生成'}\n\n用户编号仅用于定位，涉及数据操作时还需核验账号归属。关闭使用统计会停止后续上传；本地播放缓存清理不等于删除服务端数据。`, confirmText: '知道了', type: 'info', icon: 'info' });
    } catch {
      useRoomStore.getState().showToast('读取数据标识失败，请重试');
    }
  };

  const confirmDeletion = () => {
    if (!account) {
      useRoomStore.getState().showToast('请先联网刷新账号信息');
      return;
    }
    const publicId = account.publicId;
    const appleSubscription = (vipStatus?.appleSubscriptionExpiresAt ?? 0) > Date.now();
    showConfirm({
      title: '申请注销当前账号？',
      message: [formatPublicUserId(publicId) + ' 注销后，个人资料、双人空间关联和剩余 VIP 权益将无法恢复。',
        appleSubscription ? '此账号有有效的 Apple 订阅。注销不会取消自动续费，请先管理订阅并取消续费。'
          : '如有 Apple 订阅，请先取消自动续费。注销不会自动退款或取消订阅。',
        '申请将在 7 个工作日内处理，结果可在本机“我的”查看。'].join('\n\n'),
      type: 'danger', cancelText: '取消', confirmText: '申请注销', confirmTestID: 'confirm-account-deletion',
      onConfirm: async () => {
        try {
          const reference = await requestAccountDeletion(publicId);
          showAlert({ title: '注销申请已提交', type: 'info', confirmText: '知道了',
            message: '申请编号 ' + reference + '，可在“我的反馈”查看进度。处理完成后，请在本机打开“我的”查看结果。' });
        } catch (e) {
          showAlert({ title: '请核对申请状态', message: e instanceof Error ? e.message : '提交失败，请重试', confirmText: '知道了' });
        }
      },
    });
  };

  const AboutContainer = embedded ? ScrollView : View;
  const content = (
    <>
      <View style={[styles.overlay, embedded && styles.pageOverlay]}>
        <View style={[styles.modalContent, embedded && styles.pageContent, !embedded && section === 'edit' && styles.editModalContent]}>
          {isViewingPrivacy ? (
            <View style={embedded ? styles.pageBody : { flexShrink: 1 }}>
              <View style={styles.header}>
                <TouchableOpacity onPress={() => setIsViewingPrivacy(false)} style={styles.backBtn}
                  testID="privacy-settings-back-btn" accessibilityLabel="返回设置" activeOpacity={0.7}>
                  <ChevronLeft color="#F97316" size={20} />
                  <Text style={styles.backBtnText}>设置</Text>
                </TouchableOpacity>
                <Text style={styles.headerTitle}>隐私与数据</Text>
                <TouchableOpacity onPress={onClose} style={[styles.closeBtn, embedded && styles.hiddenClose]}
                  testID="profile-modal-close-btn" accessibilityLabel="关闭个人中心">
                  <X color="#aaa" size={22} />
                </TouchableOpacity>
              </View>
              <ScrollView showsVerticalScrollIndicator={false} style={[styles.settingsList, embedded && styles.pageSettingsList]}>
                <View style={styles.settingItem}>
                  <View style={[styles.settingItemLeft, { flex: 1 }]}>
                    <ShieldCheck color="#aaa" size={18} />
                    <View style={{ marginLeft: 12, flex: 1 }}>
                      <Text style={styles.settingItemText}>使用统计</Text>
                      <Text style={styles.settingSubText}>用于了解使用情况和改进体验，可随时关闭</Text>
                    </View>
                  </View>
                  <Switch testID="switch-telemetry-consent" accessibilityLabel="使用统计" value={analyticsEnabled} disabled={savingConsent}
                    onValueChange={async (enabled) => {
                      setSavingConsent(true);
                      try { await mobileTelemetry.setEnabled(enabled); setAnalyticsEnabled(enabled); }
                      catch { setAnalyticsEnabled(false); useRoomStore.getState().showToast('保存失败，统计保持关闭'); }
                      finally { setSavingConsent(false); }
                    }} trackColor={{ false: '#444', true: '#F97316' }} />
                </View>
                <TouchableOpacity style={styles.settingItem} onPress={() => { void openInAppUrl('https://yiqikan.club/privacy'); }}
                  activeOpacity={0.7}>
                  <Text style={styles.settingItemText}>隐私政策</Text><ExternalLink color="#555" size={15} />
                </TouchableOpacity>
                <TouchableOpacity style={styles.settingItem} onPress={handleDataRequest} activeOpacity={0.7}
                  testID="btn-data-request">
                  <Text style={styles.settingItemText}>查询或删除数据</Text><ChevronRight color="#555" size={18} />
                </TouchableOpacity>
                {(Platform.OS === 'ios' || Boolean(vipStatus?.appleSubscriptionExpiresAt)) &&
                  <TouchableOpacity style={styles.settingItem} onPress={() => {
                    void Linking.openURL('https://apps.apple.com/account/subscriptions').catch(() =>
                      useRoomStore.getState().showToast('请在 Apple 账号设置中管理订阅'));
                  }}>
                    <Text style={styles.settingItemText}>管理 Apple 订阅</Text><ExternalLink color="#555" size={15} />
                  </TouchableOpacity>}
                <TouchableOpacity style={styles.settingItem} testID="btn-account-deletion" onPress={confirmDeletion}>
                  <Text style={styles.settingItemText}>注销账号</Text><ChevronRight color="#555" size={18} />
                </TouchableOpacity>
              </ScrollView>
            </View>
          ) : isViewingAbout ? (
            <AboutContainer style={embedded ? styles.pageBody : undefined} showsVerticalScrollIndicator={embedded ? false : undefined}>
              {/* About Header */}
              <View style={styles.header}>
                <TouchableOpacity
                  onPress={() => setIsViewingAbout(false)}
                  style={styles.backBtn}
                  activeOpacity={0.7}
                >
                  <ChevronLeft color="#F97316" size={20} />
                  <Text style={styles.backBtnText}>设置</Text>
                </TouchableOpacity>
                <Text style={styles.headerTitle}>关于 异起看</Text>
                <TouchableOpacity
                  onPress={onClose}
                  style={[styles.closeBtn, embedded && styles.hiddenClose]}
                  testID="profile-modal-close-btn"
                  accessibilityLabel="关闭个人中心"
                >
                  <X color="#aaa" size={22} />
                </TouchableOpacity>
              </View>

              {/* App Hero */}
              <View style={styles.aboutHero}>
                <Image
                  source={require('../../../assets/icon.png')}
                  style={styles.aboutLogo}
                  resizeMode="contain"
                />
                <Text style={styles.aboutAppName}>异起看 YiQiKan</Text>
                <Text style={styles.aboutSlogan}>为异地陪伴而生的同步观影应用</Text>
                <View style={styles.versionBadge}>
                  <Text style={styles.versionBadgeText}>
                    v{bundleVersion}
                  </Text>
                </View>
              </View>

              {/* Compliance & External Links */}
              <View style={styles.aboutLinksList}>
                {/* 检查更新 */}
                <TouchableOpacity
                  testID="btn-check-update"
                  style={styles.settingItem}
                  onPress={handleCheckUpdate}
                  activeOpacity={0.7}
                  disabled={isChecking || downloadProgress !== null}
                >
                  <View style={styles.settingItemLeft}>
                    <RefreshCw color="#F97316" size={18} />
                    <View style={{ marginLeft: 12 }}>
                      <Text style={styles.settingItemText}>检查更新</Text>
                      <Text style={styles.settingSubText}>
                        {downloadProgress !== null
                          ? `${downloadTip || '正在下载'}: ${downloadProgress}%`
                          : `当前版本: v${bundleVersion}`}
                      </Text>
                    </View>
                  </View>
                  {isChecking || downloadProgress !== null ? (
                    <ActivityIndicator size="small" color="#F97316" />
                  ) : (
                    <ChevronRight color="#555" size={18} />
                  )}
                </TouchableOpacity>
                {downloadProgress !== null && (
                  <View style={styles.inlineProgressContainer}>
                    <View style={styles.inlineProgressBar}>
                      <View
                        style={[styles.inlineProgressFill, { width: `${downloadProgress}%` }]}
                      />
                    </View>
                  </View>
                )}


                <TouchableOpacity
                  style={styles.aboutLinkItem}
                  onPress={() => { void openInAppUrl('https://yiqikan.club/terms'); }}
                  activeOpacity={0.7}
                >
                  <View style={styles.settingItemLeft}>
                    <FileText color="#F97316" size={17} />
                    <Text style={styles.aboutLinkText}>用户服务协议</Text>
                  </View>
                  <ExternalLink color="#555" size={15} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.aboutLinkItem}
                  onPress={() => { void openInAppUrl('https://yiqikan.club/privacy'); }}
                  activeOpacity={0.7}
                >
                  <View style={styles.settingItemLeft}>
                    <ShieldCheck color="#22C55E" size={17} />
                    <Text style={styles.aboutLinkText}>隐私保护政策</Text>
                  </View>
                  <ExternalLink color="#555" size={15} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.aboutLinkItem}
                  onPress={() => { void openInAppUrl('https://yiqikan.club'); }}
                  activeOpacity={0.7}
                >
                  <View style={styles.settingItemLeft}>
                    <Info color="#38BDF8" size={17} />
                    <Text style={styles.aboutLinkText}>官方网站与产品更新</Text>
                  </View>
                  <ExternalLink color="#555" size={15} />
                </TouchableOpacity>
              </View>

              {/* ICP Filing & Copyright Footer */}
              <View style={styles.aboutFooter}>
                <TouchableOpacity
                  onPress={() => { void openInAppUrl('https://beian.miit.gov.cn/'); }}
                  activeOpacity={0.7}
                  style={styles.icpContainer}
                >
                  <Text style={styles.icpLabel}>工信部 APP 备案号：</Text>
                  <Text style={styles.icpText}>鲁ICP备2026053440号-2A</Text>
                </TouchableOpacity>
                <Text style={styles.copyrightText}>
                  © 2026 异起看 (YiQiKan) · 保留所有权利
                </Text>
              </View>
            </AboutContainer>
          ) : (
            <View style={embedded || section === 'edit' || section === 'email' ? styles.pageBody : { flexShrink: 1 }}>
              {section === 'help' ? <View style={{flex:1,marginHorizontal:-20}}><HelpCenter key={account?.userId ?? 'unidentified'} active={visible && active} accountId={account?.userId ?? null} bundleVersion={bundleVersion} errorCode={errorCode}
                unreadReplyCount={unreadFeedbackReplies} onRepliesRead={() => setUnreadFeedbackReplies(0)}
                onBack={() => setSection('home')} onBackHandlerChange={handler => { helpBack.current = handler; }} copyFeedback={() => void copyAccountInfo(true)}/></View> : <>
              {section === 'home' ? <View style={[styles.homeHeader, scrolled && styles.homeHeaderScrolled]}><Text style={ps.title}>我的</Text><View style={styles.homeHeaderActions}>{showAccountEntry && !inviteToSignIn && (
                <Pressable
                  testID="btn-account-login"
                  accessibilityRole="button"
                  accessibilityLabel="账号与登录"
                  accessibilityHint={profileLoginHint ?? '已登录 · 管理当前账号'}
                  onPress={() => setSection('account')}
                  android_ripple={{ color: '#FFFFFF14' }}
                  style={({ pressed }) => [
                    styles.accountPill,
                    styles.accountPillManage,
                    pressed && styles.accountPillPressed,
                  ]}
                >
                  <KeyRound size={13} color="#c5c7c0" strokeWidth={2} />
                  <Text style={styles.accountPillText}>{account?.loginProvider ? loginNames[account.loginProvider] + ' 登录' : '账号'}</Text>
                  <ChevronRight size={14} color="#8f928b" />
                </Pressable>
              )}<TouchableOpacity accessibilityRole="button" accessibilityLabel="打开设置" testID="btn-profile-settings" onPress={() => setSection('settings')} style={[styles.profileIconAction, styles.headerSettingsBtn]} activeOpacity={0.7}><SlidersHorizontal color="#d4d5cf" size={20}/></TouchableOpacity></View></View>
                : <ProfileHeader title={{edit:'编辑资料',invite:vipStatus?.xhsPromo?.enabled ? '免费领 VIP' : '邀请好友',settings:'设置',security:'隐私与安全',storage:'存储与记录',account:'账号与登录',vip:'异起看 双人 VIP',email:{login:'邮箱登录',register:'注册账号',reset:'找回密码'}[emailScreen.mode]}[section]} onBack={handleBack}
                  action={section === 'edit' ? (
                    <TouchableOpacity
                      disabled={savingProfile || pickingAvatar || !editName.trim()}
                      testID="btn-save-profile"
                      accessibilityRole="button"
                      accessibilityLabel="保存资料"
                      onPress={() => void handleSaveName()}
                      activeOpacity={0.8}
                      style={[
                        styles.editSavePill,
                        (savingProfile || pickingAvatar || !editName.trim()) && styles.editSavePillDisabled,
                      ]}
                    >
                      {savingProfile ? (
                        <ActivityIndicator size="small" color="#281306" />
                      ) : (
                        <Text style={styles.editSavePillText}>保存</Text>
                      )}
                    </TouchableOpacity>
                  ) : undefined}/>}
              <ScrollView key={section === 'email' ? emailScreen.mode : 'profile'} ref={profileScroll} testID="profile-content-scroll" showsVerticalScrollIndicator={false} style={embedded || section === 'edit' || section === 'email' ? {flex:1} : undefined} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" scrollEventThrottle={16} onScroll={e => { const next = e.nativeEvent.contentOffset.y > 4; if (next !== scrolled) setScrolled(next); }} onLayout={revealNickname} contentContainerStyle={{paddingTop:4,paddingBottom:28}}>
              {section === 'home' && <>
                <PartnerProfileStage
                  signedIn={signedIn}
                  displayName={displayName}
                  publicId={account?.publicId ?? null}
                  avatar={account?.avatar}
                  avatarPath={account?.avatarPath ?? null}
                  profileEditable={profileEditable}
                  vipStatus={vipStatus}
                  partnerStatus={partnerStatus}
                  inRoom={Boolean(roomState)}
                  onEditProfile={openProfileEditor}
                  onCopyPublicId={() => void copyAccountInfo()}
                  onOpenBind={() => setPartnerBindOpen(true)}
                  onOpenManage={() => setPartnerManageOpen(true)}
                  onLogin={() => setSection('account')}
                  onQuickActionDone={onClose}
                />
                {(inviteToSignIn || (!showAccountEntry && !!profileLoginHint)) && <View style={[ps.group, { marginTop: 10 }]}>
                  {inviteToSignIn && (
                    <View style={[styles.guestLoginBox, appleLoginEnabled && emailLoginEnabled && styles.compactLoginBox]}>
                      {roomState && (
                        <View style={styles.inRoomBar}>
                          <Text style={styles.inRoomText} numberOfLines={1}>
                            当前在房间 {roomState.id}
                          </Text>
                          <TouchableOpacity
                            testID="btn-profile-exit-room"
                            accessibilityRole="button"
                            accessibilityLabel={isRoomHost ? '解散房间' : '退出房间'}
                            onPress={handleManualExitRoom}
                            style={styles.inRoomExitBtn}
                            activeOpacity={0.7}
                          >
                            <Text style={styles.inRoomExitText}>{isRoomHost ? '解散房间' : '退出房间'}</Text>
                          </TouchableOpacity>
                        </View>
                      )}
                      <Text style={styles.guestLoginDesc}>
                        {roomState
                          ? `点下方按钮可自动${isRoomHost ? '解散' : '退出'}房间并登录，解锁高清语音、自定义头像昵称与会员同步`
                          : appleLoginEnabled ? '登录后可开启高清语音、同步会员权益'
                          : '登录后可开启高清语音、自定义头像昵称、送 TA VIP 体验券，并跨设备保存会员权益'}
                      </Text>
                      <ProfileLoginActions
                        qqEnabled={qqLoginEnabled}
                        appleEnabled={appleLoginEnabled}
                        emailEnabled={emailLoginEnabled}
                        busy={quickLogin}
                        onQq={() => confirmExitRoomThen('QQ 登录', () => void handleQuickQqLogin())}
                        onApple={() => confirmExitRoomThen('Apple 登录', () => void handleQuickAppleLogin())}
                        onEmail={() => confirmExitRoomThen('邮箱登录', () => {
                          setEmailScreen({ mode: 'login', address: '', notice: '' });
                          setSection('email');
                        })}
                      />
                    </View>
                  )}
                  {!showAccountEntry && !!profileLoginHint && <Text style={[ps.caption, styles.identityHint]}>{profileLoginHint}</Text>}
                </View>}
                {accountCached && signedIn && <Text style={ps.caption}>编号已保存，账号状态待联网确认</Text>}
                {!accountCached&&accountRestricted&&<View style={ps.warning}>
                  <Text testID="account-restriction-summary" style={ps.text}>{[account?.disabled?'账号已停用':'',account?.deviceRevoked?'当前设备已撤销':'',restrictionActive?`${restriction.action==='ban'?'临时封禁':'禁言'}至 ${new Date(restriction.until).toLocaleString('zh-CN')}`:''].filter(Boolean).join(' · ')}</Text>
                  {account && !signedIn && <Text style={ps.caption}>游客临时编号：{formatPublicUserId(account.publicId)}</Text>}
                  <Text style={ps.caption}>仍可查看记录、提交问题和联系开发者复核。</Text><TouchableOpacity style={ps.link} testID="btn-account-review" onPress={()=>setSection('help')}><Text style={ps.linkText}>查看帮助与申请复核</Text></TouchableOpacity>
                </View>}
                {accountError&&<Text testID="account-profile-error" style={ps.error}>{accountError}，可点击刷新重试</Text>}
                {signedIn && !roomState && rejoinCandidate && onRejoinRoom && (
                  <View style={styles.rejoinBanner}>
                    <Pressable
                      testID="btn-rejoin-room-after-login"
                      accessibilityRole="button"
                      accessibilityLabel={`回到房间 ${rejoinCandidate.roomId}`}
                      onPress={() => {
                        const target = rejoinCandidate;
                        setRejoinCandidate(null);
                        void onRejoinRoom(target.roomId, target.password);
                      }}
                      style={({ pressed }) => [styles.rejoinBannerMain, pressed && styles.vipCardPressed]}
                    >
                      <View style={styles.claimBannerCopy}>
                        <Text style={styles.claimBannerTitle}>已登录 · 回到房间 {rejoinCandidate.roomId}</Text>
                        <Text style={styles.claimBannerDesc}>点击立即重新加入刚才的观影房间</Text>
                      </View>
                      <ChevronRight size={16} color="#A6DBBF" />
                    </Pressable>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="关闭回到房间提示"
                      onPress={() => setRejoinCandidate(null)}
                      style={styles.rejoinDismissBtn}
                    >
                      <X size={14} color="#8f928b" />
                    </TouchableOpacity>
                  </View>
                )}
                {!!vipStatus?.enabled && <Pressable testID="profile-vip-entry" accessibilityRole="button" accessibilityLabel="异起看 VIP"
                  accessibilityHint={vipStatus.expiresAt ? `有效期至 ${new Date(vipStatus.expiresAt).toLocaleDateString('zh-CN')}` : `今日还可加入房间 ${Math.ceil(vipStatus.remainingSeconds / 60)} 分钟`}
                  onPress={() => { vipEntrySource.current = 'profile'; setSection('vip'); }} android_ripple={{ color: '#F973161F' }}
                  style={({ pressed }) => [styles.vipCard, pressed && styles.vipCardPressed]}>
                  <View pointerEvents="none" style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants">
                    <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
                      <Defs>
                        <LinearGradient id="vipCardBg" x1="0%" y1="0%" x2="100%" y2="100%">
                          <Stop offset="0" stopColor="#322017" stopOpacity={1} />
                          <Stop offset="0.58" stopColor="#221817" stopOpacity={1} />
                          <Stop offset="1" stopColor="#19171D" stopOpacity={1} />
                        </LinearGradient>
                      </Defs>
                      <Rect width="100%" height="100%" fill="url(#vipCardBg)" />
                    </Svg>
                  </View>
                  <VipDiamondEmblemSvg size={32} />
                  <View style={styles.vipCopy}>
                    <View style={styles.vipTitleRow}>
                      <Text style={styles.vipTitle} numberOfLines={1}>双人 VIP</Text>
                      <View style={[styles.vipInlineTag, vipStatus.expiresAt && partnerStatus?.relation?.vipSharing.active ? styles.vipInlineTagActive : null]}>
                        <Text style={[styles.vipInlineTagText, vipStatus.expiresAt && partnerStatus?.relation?.vipSharing.active ? styles.vipInlineTagTextActive : null]}>
                          {vipStatus.expiresAt && vipStatus.vipSource === 'partner'
                            ? '伴侣点亮'
                            : vipStatus.expiresAt && partnerStatus?.relation?.vipSharing.active
                              ? '双方已亮'
                              : '1人买·2人用'}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.vipSubtitle} numberOfLines={1}>
                      {vipStatus.expiresAt
                        ? vipStatus.vipSource === 'partner' && vipStatus.partnerNickname
                          ? `由「${vipStatus.partnerNickname}」共享 · 至 ${new Date(vipStatus.expiresAt).toLocaleDateString('zh-CN')}`
                          : partnerStatus?.relation?.vipSharing.active
                            ? `与「${partnerStatus.relation.partner.nickname}」同享 · 至 ${new Date(vipStatus.expiresAt).toLocaleDateString('zh-CN')}`
                            : `至 ${new Date(vipStatus.expiresAt).toLocaleDateString('zh-CN')} · 绑 TA 同享`
                        : partnerStatus?.relation
                          ? `开通后为你和「${partnerStatus.relation.partner.nickname}」点亮`
                          : `今日免费剩余 ${Math.ceil(vipStatus.remainingSeconds / 60)} 分钟`}
                    </Text>
                  </View>
                  <View style={styles.vipTrailing}>
                    <View style={[styles.vipBadge, vipStatus.expiresAt ? styles.vipBadgeActive : null]}>
                      <Text style={[styles.vipBadgeText, vipStatus.expiresAt ? styles.vipBadgeTextActive : null]}>
                        {vipStatus.expiresAt ? '已开通' : '去开通'}
                      </Text>
                    </View>
                    <PhCaretRight size={15} color="#B89B89" weight="bold" />
                  </View>
                </Pressable>}
                {!!vipStatus?.enabled && vipStatus.referral?.status === 'qualified' && vipStatus.referral.requiresLogin && onOpenGiftSheet && (
                  <Pressable
                    testID="profile-claim-vip-banner"
                    accessibilityRole="button"
                    accessibilityLabel={`登录领取 ${vipStatus.referral.rewardDays} 天 VIP`}
                    onPress={() => onOpenGiftSheet({ mode: 'claim', referral: vipStatus.referral! })}
                    style={({ pressed }) => [styles.claimBanner, pressed && { opacity: 0.8 }]}
                  >
                    <View style={styles.claimBannerIcon}>
                      <Gift size={18} color="#A6DBBF" />
                    </View>
                    <View style={styles.claimBannerCopy}>
                      <Text style={styles.claimBannerTitle}>你的 {vipStatus.referral.rewardDays} 天 VIP 已就绪</Text>
                      <Text style={styles.claimBannerDesc}>已收到好友邀请，登录后立即到账</Text>
                    </View>
                    <ChevronRight size={16} color="#A6DBBF" />
                  </Pressable>
                )}
                <Text style={[ps.label, styles.watchSectionLabel]}>我的观看</Text>
                {onOpenWatchlists && <WatchlistProfileEntry
                  onPress={() => {
                    void refreshPartnerWatchlist().catch(() => {});
                    onOpenWatchlists();
                  }}
                  partnerNickname={partnerStatus?.relation?.partner.nickname ?? partnerWatchlist.partnerNickname}
                  sharedTodoCount={partnerWatchlist.items.filter(item => !item.finished).length}
                  personalCount={localWatchlists.reduce((sum, entry) => sum + entry.items.filter(i => !i.finished).length, 0)}
                />}
                <Pressable
                  testID="观看历史入口"
                  accessibilityRole="button"
                  accessibilityLabel="观看历史"
                  onPress={() => onOpenHistory?.()}
                  disabled={!onOpenHistory}
                  android_ripple={{ color: '#FFFFFF16' }}
                  style={({ pressed }) => [styles.historyCard, pressed && styles.historyCardPressed, !onOpenHistory && styles.historyCardDisabled]}
                >
                  <View pointerEvents="none" style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants">
                    <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
                      <Defs>
                        <LinearGradient id="historyEntryBg" x1="0%" y1="0%" x2="100%" y2="100%">
                          <Stop offset="0" stopColor="#251C22" stopOpacity={1} />
                          <Stop offset="0.58" stopColor="#19161F" stopOpacity={1} />
                          <Stop offset="1" stopColor="#14141B" stopOpacity={1} />
                        </LinearGradient>
                        <LinearGradient id="historyEntryGlow" x1="100%" y1="0%" x2="20%" y2="85%">
                          <Stop offset="0" stopColor="#FF9F5A" stopOpacity={0.13} />
                          <Stop offset="1" stopColor="#FF9F5A" stopOpacity={0} />
                        </LinearGradient>
                      </Defs>
                      <Rect width="100%" height="100%" fill="url(#historyEntryBg)" />
                      <Rect width="100%" height="100%" fill="url(#historyEntryGlow)" />
                    </Svg>
                  </View>
                  <View style={styles.historyTopRow}>
                    <View style={styles.historyIconBox}>
                      <History size={18} strokeWidth={1.85} color={appControlColors.accent} />
                    </View>
                    <View style={styles.historyCopy}>
                      <View style={styles.historyTitleRow}>
                        <Text style={styles.historyTitle}>观看历史</Text>
                        {historyPreview.count > 0 && (
                          <View style={styles.historyCountPill}>
                            <Text style={styles.historyCountText}>{historyPreview.count} 条</Text>
                          </View>
                        )}
                        {historyPreview.latest && (
                          <Text
                            style={[styles.historyInlineTime, historyPreview.latest.isFinished && styles.historyResumeDone]}
                            numberOfLines={1}
                          >
                            {historyPreview.latest.isFinished
                              ? '已看完'
                              : historyPreview.latest.currentTime > 0
                                ? `看到 ${formatCompactDuration(historyPreview.latest.currentTime)}`
                                : formatCompactHistoryWhen(historyPreview.latest.updatedAt)}
                          </Text>
                        )}
                      </View>
                      <Text style={styles.historySubtitle} numberOfLines={1}>
                        {historyPreview.latest
                          ? `上次看：${historyPreview.latest.title}`
                          : '找回上次看过的内容'}
                      </Text>
                    </View>
                    <PhCaretRight size={15} color="#B89B89" weight="bold" />
                  </View>
                  {historyPreview.latest && (historyPreview.latest.progressRatio > 0 || historyPreview.latest.isFinished) && (
                    <View style={styles.historyBottomTrack}>
                      <View
                        style={[
                          styles.historyProgressFill,
                          historyPreview.latest.isFinished && styles.historyProgressFillDone,
                          { width: `${Math.max(4, Math.round(historyPreview.latest.progressRatio * 100))}%` },
                        ]}
                      />
                    </View>
                  )}
                </Pressable>
                <ProfileInviteCard
                  vipEnabled={Boolean(vipStatus?.enabled)}
                  rewardDays={vipStatus?.inviteRewardDays}
                  xhsRewardDays={vipStatus?.xhsPromo?.enabled ? vipStatus.xhsPromo.rewardDays : undefined}
                  xhsMaxRewardDays={vipStatus?.xhsPromo?.enabled ? vipStatus.xhsPromo.maxRewardDays : undefined}
                  onPress={() => { inviteReturn.current = 'home'; setSection('invite'); }}
                />
                <Text style={[ps.label, styles.supportSectionLabel]}>支持与隐私</Text><View style={ps.group}><ProfileRow title="帮助与反馈" subtitle={unreadFeedbackReplies > 0 ? `有 ${unreadFeedbackReplies} 条开发者新回复` : '遇到问题，在这里告诉我们'} meta={unreadFeedbackReplies > 0 ? '新回复' : undefined} icon={MessageCircle} testID="btn-help-center" onPress={()=>setSection('help')}/><ProfileRow divider title="隐私与安全" icon={ShieldCheck} testID="btn-profile-security" onPress={()=>setSection('security')}/></View>
                <Text style={styles.brandFoot}>异起看 · 好时光，一起看</Text>
              </>}
              {section === 'account' && <QqAccountPanel displayName={displayName} qqLoginEnabled={qqLoginEnabled} appleLoginEnabled={appleLoginEnabled} contextNotice={loginContextNotice} onConfirmExitRoom={confirmExitRoomThen} onEmail={() => {
                setEmailScreen({ mode: 'login', address: '', notice: '' });
                setSection('email');
              }} onSignedIn={() => {
                const target = vipLoginReturn.current ?? 'home';
                setLoginReturnTarget(null);
                setSection(target);
                vipRefresh.current();
              }} />}
              {section === 'email' && <EmailAccountForm mode={emailScreen.mode} email={emailScreen.address} loginNotice={emailScreen.notice} contextNotice={loginContextNotice}
                onEmailChange={address => setEmailScreen(current => ({ ...current, address, notice: '' }))}
                onModeChange={(mode, notice = '') => {
                  Keyboard.dismiss();
                  setEmailScreen(current => ({ ...current, mode, notice }));
                }}
                onSignedIn={() => {
                  setEmailScreen({ mode: 'login', address: '', notice: '' });
                  useRoomStore.getState().showToast('登录成功');
                  const target = vipLoginReturn.current ?? 'home';
                  setLoginReturnTarget(null);
                  setSection(target);
                  vipRefresh.current();
                }} />}
              {section === 'vip' && <VipPanel status={vipStatus} error={vipError} pending={vipPending} paidOrderId={vipPaidOrderId} entrySource={vipEntrySource.current}
                resumeRoom={!roomState ? vipResumeRoom : null}
                onResumeRoom={vipResumeRoom && onRejoinRoom ? () => {
                  const target = vipResumeRoom;
                  onClearVipResumeRoom?.();
                  void onRejoinRoom(target.roomId, target.password);
                } : undefined}
                onRefresh={() => vipRefresh.current()}
                onInvite={() => { inviteReturn.current = 'vip'; setSection('invite'); }} onLogin={() => { setLoginReturnTarget('vip'); setSection('account'); }} />}
              {section === 'invite' && <View style={styles.inviteSections}>
                {vipTarget?.invite ? (
                  <VipInvitePanel
                    key={vipTarget.invite.code}
                    incoming={vipTarget.invite}
                    active={active}
                    signedIn={vipStatus?.signedIn === true}
                    inviteRewardDays={vipStatus?.inviteRewardDays}
                    canEnterCode={vipStatus?.canEnterInviteCode}
                    referral={vipStatus?.referral}
                    onCodeReady={setInviteCode}
                    onOpenCodeSheet={onOpenGiftSheet ? () => onOpenGiftSheet({ mode: 'enter-code' }) : undefined}
                    onJoin={vipTarget.invite.roomId ? onJoinVipInvite : undefined}
                    onLogin={() => { setLoginReturnTarget('invite'); setSection('account'); }}
                  />
                ) : (
                  <ProfileInvitePanel
                    onCreateRoom={onCreateInviteRoom}
                    inviteCode={vipStatus?.signedIn ? inviteCode : undefined}
                    signedIn={vipStatus?.signedIn === true}
                    rewardDays={vipStatus?.inviteRewardDays}
                    xhsPromo={vipStatus?.xhsPromo}
                    friendHeader={vipStatus?.enabled ? (
                      <VipInvitePanel
                        key="send"
                        active={active}
                        signedIn={vipStatus.signedIn === true}
                        inviteRewardDays={vipStatus.inviteRewardDays}
                        canEnterCode={vipStatus.canEnterInviteCode}
                        referral={vipStatus.referral}
                        onCodeReady={setInviteCode}
                        onOpenCodeSheet={onOpenGiftSheet ? () => onOpenGiftSheet({ mode: 'enter-code' }) : undefined}
                        onLogin={() => { setLoginReturnTarget('invite'); setSection('account'); }}
                      />
                    ) : null}
                    onLogin={() => { setLoginReturnTarget('invite'); setSection('account'); }}
                    onVipUpdated={() => vipRefresh.current()}
                  />
                )}
              </View>}
              {section === 'edit' && (
                <View style={styles.editPageWrap}>
                  {/* Avatar Hero: tap avatar directly to change photo */}
                  <View style={styles.editAvatarSection}>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="从相册选择头像"
                      testID="btn-pick-avatar"
                      disabled={savingProfile || pickingAvatar}
                      onPress={() => void chooseAvatar()}
                      activeOpacity={0.82}
                      style={styles.editAvatarTouch}
                    >
                      <View style={styles.editAvatarRing}>
                        <ProfileAvatarView
                          size={92}
                          avatar={avatar}
                          name={editName || displayName}
                          imageUri={
                            avatarImage
                              ? `data:image/jpeg;base64,${avatarImage}`
                              : avatarId
                                ? avatarImageUrl(`/api/client-avatar/image/${avatarId}`, resolveWebUrl())
                                : null
                          }
                        />
                      </View>
                      <View style={styles.editCameraBadge}>
                        {pickingAvatar ? (
                          <ActivityIndicator size="small" color="#FAF4EE" />
                        ) : (
                          <PhCamera size={15} color="#FAF4EE" weight="duotone" />
                        )}
                      </View>
                    </TouchableOpacity>
                    <Text style={styles.editAvatarHint}>
                      {pickingAvatar ? '正在打开相册…' : '点击头像更换照片'}
                    </Text>
                    {(avatarImage || avatarId) && (
                      <TouchableOpacity
                        testID="btn-reset-avatar"
                        accessibilityRole="button"
                        accessibilityLabel="恢复默认文字头像"
                        disabled={savingProfile || pickingAvatar}
                        onPress={() => {
                          setAvatarImage(null);
                          setAvatarId(null);
                        }}
                        activeOpacity={0.75}
                        style={styles.editResetPill}
                      >
                        <Text style={styles.editResetPillText}>恢复默认头像</Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {/* Grouped Profile Card */}
                  <View style={styles.editCard}>
                    <View
                      style={styles.editFieldBlock}
                      onLayout={event => {
                        nicknameY.current = event.nativeEvent.layout.y;
                        revealNickname();
                      }}
                    >
                      <View style={styles.editFieldHeader}>
                        <Text style={styles.editFieldLabel}>昵称</Text>
                        <Text style={styles.editFieldCount}>{editName.trim().length}/30</Text>
                      </View>
                      <View style={styles.editInputRow}>
                        <TextInput
                          testID="profile-nickname"
                          accessibilityLabel="昵称"
                          style={styles.editNicknameInput}
                          value={editName}
                          editable={!savingProfile && !pickingAvatar}
                          maxLength={30}
                          onFocus={() => {
                            nicknameFocused.current = true;
                            revealNickname();
                          }}
                          onBlur={() => {
                            nicknameFocused.current = false;
                          }}
                          returnKeyType="done"
                          onSubmitEditing={() => Keyboard.dismiss()}
                          onChangeText={setEditName}
                          placeholder="给自己取个昵称"
                          placeholderTextColor="#6E707A"
                        />
                        {!!editName && !savingProfile && !pickingAvatar && (
                          <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel="清空昵称"
                            onPress={() => setEditName('')}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            style={styles.editClearBtn}
                          >
                            <PhX size={12} color="#ABA5A9" weight="bold" />
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>

                    <View style={styles.editCardDivider} />

                    <TouchableOpacity
                      testID="btn-copy-user-id"
                      accessibilityRole="button"
                      accessibilityLabel="复制用户编号"
                      disabled={!account}
                      onPress={() => void copyAccountInfo()}
                      activeOpacity={0.75}
                      style={styles.editIdRow}
                    >
                      <View style={styles.editIdCopy}>
                        <Text style={styles.editFieldLabel}>用户编号</Text>
                        <Text style={styles.editIdValue} numberOfLines={1}>
                          {account ? formatPublicUserId(account.publicId) : '尚未生成'}
                        </Text>
                      </View>
                      {account && (
                        <View style={styles.editCopyPill}>
                          <PhCopy size={13} color="#E1C9BD" weight="duotone" />
                          <Text style={styles.editCopyPillText}>复制</Text>
                        </View>
                      )}
                    </TouchableOpacity>
                  </View>

                  {profileSaveError && (
                    <Text role="alert" style={ps.error}>
                      {profileSaveError}
                    </Text>
                  )}

                  <Text style={styles.editFootnote}>
                    点击右上角「保存」后，头像与昵称将同步至账号与观影房间
                  </Text>
                </View>
              )}
              {section === 'settings' && <><Text style={ps.label}>使用偏好</Text><View style={ps.group}><View style={ps.row}><View style={ps.rowIcon}><SlidersHorizontal size={19} color="#a0a39b"/></View><View style={{ flex: 1 }}><Text style={ps.rowTitle}>触感反馈</Text><Text style={ps.caption}>切页、全屏互动与语音提醒时的轻震反馈</Text></View><Switch testID="switch-haptics-enabled" accessibilityLabel="触感反馈" value={hapticsEnabled} onValueChange={(next) => { void haptics.setEnabled(next); }} trackColor={{ false: '#444', true: '#F97316' }} /></View><ProfileRow divider title="存储与记录" subtitle="缓存和观看历史分开管理" icon={HardDrive} testID="btn-profile-storage" onPress={()=>setSection('storage')}/><ProfileRow divider title="使用统计与数据" icon={ShieldCheck} testID="btn-privacy-settings" onPress={()=>setIsViewingPrivacy(true)}/></View><Text style={ps.label}>应用信息</Text><View style={ps.group}><ProfileRow testID="btn-check-update" title="检查更新" subtitle={downloadProgress!==null ? `${downloadTip||'正在下载'} ${downloadProgress}%` : `当前版本 v${bundleVersion}`} meta={isChecking?'检查中…':undefined} icon={RefreshCw} disabled={isChecking||downloadProgress!==null} onPress={()=>void handleCheckUpdate()}/><ProfileRow divider title="关于 异起看" subtitle="应用信息与协议" icon={Info} onPress={handleAbout}/><QqLoginProbeRow /></View></>}
              {section === 'security' && <>
                {partnerStatus?.relation && (
                  <>
                    <Text style={ps.label}>双人空间隐私</Text>
                    <View style={ps.group}>
                      <View style={styles.partnerPrivacyRow}>
                        <View style={styles.partnerPrivacyCopy}>
                          <Text style={ps.text}>对伴侣隐身</Text>
                          <Text style={ps.caption}>开启后对「{partnerStatus.relation.partner.nickname}」隐藏在线时间与当前房间，不影响双人 VIP</Text>
                        </View>
                        <Switch
                          testID="switch-partner-invisible"
                          value={partnerStatus.relation.myInvisible}
                          disabled={partnerInvBusy}
                          onValueChange={async (next) => {
                            if (partnerInvBusy) return;
                            setPartnerInvBusy(true);
                            try {
                              await updatePartnerSettings({ invisible: next });
                              useRoomStore.getState().showToast(next ? '已开启对伴侣隐身' : '已恢复对伴侣展示在线状态');
                            } catch (err) {
                              useRoomStore.getState().showToast(err instanceof Error ? err.message : '设置失败');
                            } finally {
                              setPartnerInvBusy(false);
                            }
                          }}
                          trackColor={{ false: '#35363F', true: '#F97316' }}
                          thumbColor="#FAF4EE"
                        />
                      </View>
                    </View>
                  </>
                )}
                <Text style={ps.label}>互动管理</Text><View style={ps.group}><ProfileRow title="已屏蔽成员" icon={UserRoundMinus} onPress={()=>{onClose();setTimeout(()=>openSafetyPanel({mode:'blocks'}),400);}}/><ProfileRow divider title="我的举报" icon={Flag} onPress={()=>{onClose();setTimeout(()=>openSafetyPanel({mode:'reports'}),400);}}/></View><Text style={ps.label}>账号与数据</Text><View style={ps.group}><ProfileRow title="账号问题与复核" icon={MessageCircle} onPress={()=>setSection('help')}/><ProfileRow divider title="使用统计与数据" icon={ShieldCheck} testID="btn-privacy-settings" onPress={()=>setIsViewingPrivacy(true)}/></View></>}
              {section === 'storage' && <><Text style={ps.label}>可重新获取的内容</Text><View style={ps.group}><ProfileRow title="清理首页配置缓存" subtitle="联网后重新获取，保留观看历史和身份" testID="btn-clear-cache" icon={HardDrive} onPress={()=>handleClearRecords('cache')}/></View><Text style={ps.label}>个人记录</Text><View style={ps.group}><ProfileRow title="清空观看历史" subtitle="仅清除本机观看记录，无法恢复" testID="btn-clear-history" icon={History} onPress={()=>handleClearRecords('history')}/><ProfileRow divider title="清空输入记录" subtitle="仅清除本机搜索和地址输入记录" testID="btn-clear-input" icon={Trash2} onPress={()=>handleClearRecords('input')}/></View></>}
              </ScrollView>
              </>}

            </View>
          )}
        </View>
      </View>

        <PartnerBindSheet
          visible={partnerBindOpen}
          onClose={() => setPartnerBindOpen(false)}
          onBound={() => vipRefresh.current()}
        />
        <PartnerManageSheet
          visible={partnerManageOpen}
          onClose={() => setPartnerManageOpen(false)}
        />
        <ConfirmDialog
          visible={Boolean(dialogConfig)}
          useNativeModal={embedded}
          title={dialogConfig?.title || ''}
          message={dialogConfig?.message}
          confirmText={dialogConfig?.confirmText || '确定'}
          cancelText={dialogConfig?.cancelText}
          type={dialogConfig?.type || 'warning'}
          icon={dialogConfig?.icon || 'alert'}
          confirmTestID={dialogConfig?.confirmTestID}
          cancelTestID={dialogConfig?.cancelTestID}
          onConfirm={async () => {
            const fn = dialogConfig?.onConfirm;
            setDialogConfig(null);
            if (fn) await fn();
          }}
          onCancel={() => {
            const fn = dialogConfig?.onCancel;
            setDialogConfig(null);
            if (fn) fn();
          }}
        />
    </>
  );
  // Resize only this module; the persistent watching WebView keeps its original bounds.
  const keyboardContent = <KeyboardAvoidingView testID="profile-keyboard-avoidance" style={{flex:1}} enabled={visible && active && (section === 'edit' || section === 'invite' || section === 'email')} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={insets.top}>{content}</KeyboardAvoidingView>;
  return embedded ? <View style={{ flex: 1 }}>{keyboardContent}</View> : (
    <Modal visible={visible} transparent animationType="slide" supportedOrientations={MODAL_SUPPORTED_ORIENTATIONS} onRequestClose={() => { if (!handleBack()) onClose(); }}>{keyboardContent}</Modal>
  );
}

const styles = StyleSheet.create({
  homeHeader: {flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginHorizontal:-20,paddingHorizontal:20,paddingBottom:10,marginBottom:4,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:'transparent'},
  homeHeaderActions: {flexDirection:'row',alignItems:'center',gap:8},
  editSavePill: {minWidth:58,height:32,paddingHorizontal:14,borderRadius:999,backgroundColor:appControlColors.accentButton.fill,alignItems:'center',justifyContent:'center'},
  editSavePillDisabled: {opacity:0.42},
  editSavePillText: {color:appControlColors.accentButton.ink,fontSize:13,fontWeight:'700'},
  editPageWrap: {gap:16},
  editAvatarSection: {alignItems:'center',paddingTop:14,paddingBottom:8,gap:10},
  editAvatarTouch: {position:'relative'},
  editAvatarRing: {padding:3,borderRadius:52,borderWidth:1.5,borderColor:'rgba(255, 255, 255, 0.14)',backgroundColor:'#181922'},
  editCameraBadge: {position:'absolute',right:0,bottom:0,width:30,height:30,borderRadius:15,backgroundColor:'#262328',borderWidth:2,borderColor:APP_BACKGROUND,alignItems:'center',justifyContent:'center'},
  editAvatarHint: {color:'#ABA5A9',fontSize:12.5,fontWeight:'500'},
  editResetPill: {paddingHorizontal:12,paddingVertical:5,borderRadius:999,backgroundColor:'rgba(255,255,255,0.06)',borderWidth:StyleSheet.hairlineWidth,borderColor:'rgba(255,255,255,0.1)'},
  editResetPillText: {color:'#D5CFCB',fontSize:11.5,fontWeight:'500'},
  editCard: {borderRadius:18,borderCurve:'continuous',backgroundColor:'#1C1D20',overflow:'hidden'},
  editFieldBlock: {paddingHorizontal:16,paddingVertical:14,gap:8},
  editFieldHeader: {flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  editFieldLabel: {color:'#ABA5A9',fontSize:12,fontWeight:'600'},
  editFieldCount: {color:'#6E707A',fontSize:11.5,fontVariant:['tabular-nums']},
  editInputRow: {flexDirection:'row',alignItems:'center',gap:8},
  editNicknameInput: {flex:1,color:'#FAF4EE',fontSize:16,fontWeight:'500',paddingVertical:4,paddingHorizontal:0},
  editClearBtn: {width:22,height:22,borderRadius:11,backgroundColor:'rgba(255,255,255,0.09)',alignItems:'center',justifyContent:'center'},
  editCardDivider: {height:StyleSheet.hairlineWidth,backgroundColor:'rgba(255,255,255,0.08)',marginHorizontal:16},
  editIdRow: {flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12,paddingHorizontal:16,paddingVertical:14},
  editIdCopy: {flex:1,minWidth:0,gap:4},
  editIdValue: {color:'#E5E4DF',fontSize:14,fontWeight:'500',letterSpacing:0.4},
  editCopyPill: {flexDirection:'row',alignItems:'center',gap:5,paddingHorizontal:10,paddingVertical:6,borderRadius:999,backgroundColor:'rgba(255,255,255,0.07)',borderWidth:StyleSheet.hairlineWidth,borderColor:'rgba(255,255,255,0.12)'},
  editCopyPillText: {color:'#E1C9BD',fontSize:11.5,fontWeight:'600'},
  editFootnote: {color:'#7C7E87',fontSize:11.5,lineHeight:17,textAlign:'center',paddingHorizontal:12},
  partnerPrivacyRow: {flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12,paddingHorizontal:16,paddingVertical:14},
  partnerPrivacyCopy: {flex:1,minWidth:0,gap:3},
  homeHeaderScrolled: {borderBottomColor:'rgba(255, 255, 255, 0.08)'},
  headerSettingsBtn: {borderRadius:22,backgroundColor:'rgba(255, 255, 255, 0.05)'},
  compactProfile: {flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,paddingVertical:12,paddingHorizontal:14},
  identityLeft: {flex:1,minWidth:0,flexDirection:'row',alignItems:'center',gap:12},
  identityAvatarHit: {borderRadius:24},
  identityDetails: {flex:1,minWidth:0,gap:2},
  identityNameRow: {flexDirection:'row',alignItems:'center',gap:6,paddingVertical:1},
  compactName: {color:'#f0efeb',fontSize:17,fontWeight:'600',flexShrink:1},
  inlineIdRow: {flexDirection:'row',alignItems:'center',gap:5,alignSelf:'flex-start',paddingVertical:2,paddingRight:6},
  identityActions: {flexDirection:'row',alignItems:'center',gap:6,flexShrink:0},
  compactRefreshBtn: {width:34,height:34,borderRadius:17,alignItems:'center',justifyContent:'center',backgroundColor:'rgba(255, 255, 255, 0.05)'},
  accountPill: {flexDirection:'row',alignItems:'center',gap:4,minHeight:36,borderRadius:999,overflow:'hidden',borderWidth:StyleSheet.hairlineWidth},
  accountPillSignIn: {paddingLeft:13,paddingRight:9,backgroundColor:appControlColors.accentButton.fill,borderColor:appControlColors.accentButton.edge},
  accountPillSignInPressed: {backgroundColor:appControlColors.accentButton.pressed},
  accountPillManage: {paddingLeft:11,paddingRight:8,backgroundColor:'rgba(255, 255, 255, 0.07)',borderColor:'rgba(255, 255, 255, 0.12)'},
  accountPillPressed: {opacity:0.78},
  accountPillText: {color:'#e5e4df',fontSize:13,fontWeight:'600'},
  accountPillSignInText: {color:appControlColors.accentButton.ink,fontWeight:'700'},
  profileIconAction: {minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center'},
  identityHint: {marginHorizontal:16,marginTop:0,marginBottom:12},
  vipCard: {marginTop:12,borderRadius:18,borderCurve:'continuous',overflow:'hidden',borderWidth:StyleSheet.hairlineWidth,borderColor:'rgba(255, 190, 140, 0.28)',backgroundColor:'#211815',flexDirection:'row',alignItems:'center',gap:12,paddingHorizontal:16,paddingVertical:14,minHeight:72},
  vipCardPressed: {opacity:0.86},
  vipIconTile: {width:40,height:40,borderRadius:12,backgroundColor:'rgba(249, 115, 22, 0.16)',borderWidth:StyleSheet.hairlineWidth,borderColor:'rgba(255, 178, 122, 0.36)',alignItems:'center',justifyContent:'center'},
  vipCopy: {flex:1,minWidth:0,gap:4},
  vipTitleRow: {flexDirection:'row',alignItems:'center',gap:6},
  vipTitle: {color:'#FFF4EA',fontSize:15.5,fontWeight:'700'},
  vipInlineTag: {paddingHorizontal:6.5,paddingVertical:1.5,borderRadius:999,backgroundColor:'rgba(255, 195, 148, 0.14)'},
  vipInlineTagActive: {backgroundColor:'rgba(166, 219, 191, 0.14)'},
  vipInlineTagText: {color:'#FFD3B0',fontSize:10.5,fontWeight:'600'},
  vipInlineTagTextActive: {color:'#A6DBBF'},
  vipSubtitle: {color:'#C9B3A4',fontSize:12,lineHeight:17},
  vipTrailing: {flexDirection:'row',alignItems:'center',gap:6},
  vipBadge: {paddingHorizontal:10,paddingVertical:4,borderRadius:999,backgroundColor:'rgba(249, 115, 22, 0.18)',borderWidth:StyleSheet.hairlineWidth,borderColor:'rgba(255, 178, 122, 0.36)'},
  vipBadgeActive: {backgroundColor:'rgba(166, 219, 191, 0.14)',borderColor:'rgba(166, 219, 191, 0.32)'},
  vipBadgeText: {color:'#FFC091',fontSize:12,fontWeight:'600'},
  vipBadgeTextActive: {color:'#A6DBBF'},
  watchSectionLabel: {marginTop:22},
  supportSectionLabel: {marginTop:22},
  brandFoot: {color:'#858980',fontSize:11,letterSpacing:1.4,textAlign:'center',marginTop:28,marginBottom:12},
  pageOverlay: { backgroundColor: APP_BACKGROUND, justifyContent: 'flex-start' },
  pageContent: { flex: 1, minHeight: 0, maxHeight: '100%', borderRadius: 0, borderTopLeftRadius: 0, borderTopRightRadius: 0, borderWidth: 0, backgroundColor: APP_BACKGROUND, padding: 20 },
  pageBody: { flex: 1 },
  inviteSections: { gap: 16 },
  editModalContent: {height:'90%',minHeight:0,maxHeight:'100%'},
  pageTitle: { fontSize: 24, fontWeight: '600' },
  pageSettingsList: { flex: 1, maxHeight: '100%' },
  hiddenClose: { display: 'none' },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#18181c',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 22,
    minHeight: 380,
    maxHeight: '90%',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 26,
  },
  headerTitle: {
    color: '#fff',
    fontSize: 17,
    fontWeight: 'bold',
  },
  closeBtn: {
    padding: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  userInfoContainer: {
    alignItems: 'center',
    marginBottom: 32,
  },
  avatarCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: 'rgba(249, 115, 22, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(249, 115, 22, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  nameDisplayContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  usernameText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  editNameContainer: {
    marginBottom: 6,
    width: '65%',
  },
  nameInput: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
    borderBottomWidth: 1.5,
    borderBottomColor: '#F97316',
    paddingBottom: 4,
  },
  userDescText: {
    color: '#777',
    fontSize: 12,
  },
  accountIdRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6, maxWidth: '100%' },
  accountIdCopy: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1, paddingVertical: 8 },
  accountIdText: { color: '#bbb', fontSize: 12, flexShrink: 1, fontVariant: ['tabular-nums'] },
  accountWarning: { color: '#fb923c', fontSize: 11, marginTop: 6, textAlign: 'center', lineHeight: 17 },
  settingsList: {
    maxHeight: 360,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
  },
  settingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.04)',
  },
  settingItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  settingItemText: {
    color: '#eee',
    fontSize: 14.5,
    fontWeight: '500',
  },
  settingSubText: {
    color: '#777',
    fontSize: 11.5,
    marginTop: 2,
  },
  inlineProgressContainer: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    backgroundColor: 'rgba(249, 115, 22, 0.04)',
  },
  inlineProgressBar: {
    height: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 1.5,
    overflow: 'hidden',
  },
  inlineProgressFill: {
    height: '100%',
    backgroundColor: '#F97316',
    borderRadius: 1.5,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    paddingRight: 8,
  },
  backBtnText: {
    color: '#F97316',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 2,
  },
  aboutHero: {
    alignItems: 'center',
    marginBottom: 20,
  },
  aboutLogo: {
    width: 60,
    height: 60,
    borderRadius: 14,
    marginBottom: 10,
  },
  aboutAppName: {
    color: '#fff',
    fontSize: 17,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  aboutSlogan: {
    color: '#888',
    fontSize: 12,
    marginBottom: 8,
  },
  versionBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  versionBadgeText: {
    color: '#aaa',
    fontSize: 11,
  },
  aboutLinksList: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
    marginBottom: 18,
  },
  aboutLinkItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.04)',
  },
  aboutLinkText: {
    color: '#ddd',
    fontSize: 14,
    marginLeft: 10,
  },
  aboutFooter: {
    alignItems: 'center',
    paddingTop: 6,
    paddingBottom: 4,
  },
  icpContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
    paddingVertical: 2,
  },
  icpLabel: {
    color: '#666',
    fontSize: 11.5,
  },
  icpText: {
    color: '#F97316',
    fontSize: 11.5,
    textDecorationLine: 'underline',
  },
  copyrightText: {
    color: '#555',
    fontSize: 10.5,
  },
  claimBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 16,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(159, 224, 188, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(159, 224, 188, 0.34)',
  },
  claimBannerIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(159, 224, 188, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  claimBannerCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  claimBannerTitle: {
    color: '#E5F7ED',
    fontSize: 14.5,
    fontWeight: '700',
  },
  claimBannerDesc: {
    color: '#A6DBBF',
    fontSize: 12,
  },
  enterCodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255, 195, 148, 0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 195, 148, 0.24)',
  },
  enterCodeText: {
    flex: 1,
    color: '#FFE4CD',
    fontSize: 13,
    fontWeight: '600',
  },
  guestLoginBox: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 14,
    gap: 10,
  },
  guestLoginDesc: {
    color: '#c9beb7',
    fontSize: 12.5,
    lineHeight: 18,
  },
  compactLoginBox: {
    paddingBottom: 2,
  },
  inRoomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: 'rgba(249, 115, 22, 0.1)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(249, 115, 22, 0.28)',
  },
  inRoomText: {
    flex: 1,
    color: '#FFE4CD',
    fontSize: 12,
    fontWeight: '600',
  },
  inRoomExitBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(248, 113, 113, 0.16)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(248, 113, 113, 0.36)',
  },
  inRoomExitText: {
    color: '#FCA5A5',
    fontSize: 11.5,
    fontWeight: '600',
  },
  rejoinBanner: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(166, 219, 191, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(166, 219, 191, 0.34)',
    overflow: 'hidden',
  },
  rejoinBannerMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 14,
    paddingRight: 8,
    paddingVertical: 12,
  },
  rejoinDismissBtn: {
    paddingHorizontal: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyCard: {
    borderRadius: 16,
    borderCurve: 'continuous',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 194, 153, 0.16)',
    backgroundColor: '#19161F',
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  historyCardPressed: {
    opacity: 0.82,
  },
  historyCardDisabled: {
    opacity: 0.5,
  },
  historyTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  historyIconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(252, 179, 132, 0.13)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(249, 189, 142, 0.34)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  historyTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  historyTitle: {
    color: '#FAF4EE',
    fontSize: 15,
    fontWeight: '700',
  },
  historyCountPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 194, 153, 0.13)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 194, 153, 0.26)',
  },
  historyCountText: {
    color: '#FFD3B0',
    fontSize: 10,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  historyInlineTime: {
    marginLeft: 'auto',
    color: '#D5BFA8',
    fontSize: 11,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  historySubtitle: {
    color: '#C7B8B1',
    fontSize: 12,
  },
  historyResumeDone: {
    color: '#A6DBBF',
  },
  historyBottomTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 2.5,
    backgroundColor: 'rgba(255, 236, 219, 0.1)',
  },
  historyProgressFill: {
    height: '100%',
    backgroundColor: '#FFC299',
  },
  historyProgressFillDone: {
    backgroundColor: '#A6DBBF',
  },
});
