import { avatarImageUrl } from '../../utils/profile-avatar';
import { resolveWebUrl } from '../../services/environment';
import { ProfileAvatarView } from './profile-ui';
import { roomInvite, parseRoomInvitation } from '../../services/room-invite';
import { getRoomEntryName, useAccountProfile } from '../../services/account-auth';
import { openSafetyPanel } from './safety-sheet';
import React, { useState, useEffect, useRef } from 'react';
import { StyleSheet, View, Text, TouchableOpacity, ScrollView, TextInput, ActivityIndicator, Modal, Keyboard, Platform } from 'react-native';
import { Crown, LogOut, Copy, Share2, Lock, KeyRound, User, Users, UserMinus, ShieldAlert, Check, Ellipsis, PlusCircle, LogIn, Eye, EyeOff, X, ClipboardPaste, Heart } from 'lucide-react-native';
import { PartnerBindSheet, PartnerManageSheet, PartnerRoomQuickCard } from './partner-stage';
import { usePartnerStore } from '../../services/partner';
import { socketService } from '../../services/socket';
import { mobileTelemetry } from '../../services/telemetry';
import { useRegistrationVerification } from '../../services/registration-verification';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRoomStore } from '../../store/useRoomStore';
import * as Clipboard from 'expo-clipboard';
import { haptics } from '../../services/haptics';
import { VoicePanel } from './voice-panel';
import { ConfirmDialog } from './confirm-dialog';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RoomActionButton } from './room-action-button';
import { AndroidChatComposer } from './chat-composer-layer';
import { useChatKeyboard } from '../../hooks/use-chat-keyboard';
import { MODAL_SUPPORTED_ORIENTATIONS } from '../../utils/modal-orientations';

const EntryLayer = Platform.OS === 'android' ? AndroidChatComposer : Modal;

export interface RoomEntryRequest { mode: 'create' | 'join'; id: number; }
import { useVoice } from '../../services/voice-service';

export const LAST_ROOM_ID_CACHE_KEY = '@yiqikan_last_room_id';
export const LAST_ROOM_PASSWORD_CACHE_KEY = '@yiqikan_last_room_password';

interface RoomMember {
  avatar?: string;
  avatarPath?: string | null;
  id: string;
  name: string;
  online?: boolean;
}

interface MembersPanelProps {
  entryRequest?: RoomEntryRequest;
  onEntryFormClose?: () => void;
  members: RoomMember[];
  hostId: string;
  myUserId: string;
  onLeaveRoom: () => void;
  isInRoom?: boolean;
  voiceNeedsLogin?: boolean;
  onRequireVoiceLogin?: () => void;
}

export function MembersPanel({
  members,
  hostId,
  myUserId,
  onLeaveRoom,
  isInRoom = true,
  entryRequest,
  onEntryFormClose,
  voiceNeedsLogin = false,
  onRequireVoiceLogin,
}: MembersPanelProps) {
  const formInsets = useSafeAreaInsets();
  const [fallbackName, setFallbackName] = useState('');
  const account = useAccountProfile(state => state.summary);
  const userName = (account?.profileUpdatedAt && account.nickname?.trim()) || fallbackName;
  const [entryMode, setEntryMode] = useState<'create' | 'join'>('create');
  const [roomIdInput, setRoomIdInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isEntryFormVisible, setIsEntryFormVisible] = useState(false);
  const isEntryFormOpen = isEntryFormVisible && !isInRoom;
  const entryKeyboard = useChatKeyboard(isEntryFormOpen);
  const [pasteError, setPasteError] = useState<string | null>(null);
  const lastEntryRequestRef = useRef<number | null>(null);
  const entryInitializationRef = useRef(0);

  const [confirmDialogConfig, setConfirmDialogConfig] = useState<{
    visible: boolean;
    title: string;
    message?: string;
    confirmText?: string;
    cancelText?: string;
    type?: 'danger' | 'warning' | 'info';
    icon?: 'alert' | 'logout' | 'info';
    onConfirm: () => void;
    onCancel?: () => void;
  }>({
    visible: false,
    title: '',
    onConfirm: () => {},
  });

  const roomIdInputRef = useRef<TextInput>(null);
  const passwordInputRef = useRef<TextInput>(null);
  const { voiceStatus, isMuted, stats } = useVoice();

  const [transferTarget, setTransferTarget] = useState<(RoomMember & { roomId: string }) | null>(null);

  // 房主修改密码状态
  const [isEditingPassword, setIsEditingPassword] = useState(false);
  const [newRoomPassword, setNewRoomPassword] = useState('');

  // 成员操作弹窗
  const [selectedMember, setSelectedMember] = useState<RoomMember | null>(null);
  const [partnerBindTarget, setPartnerBindTarget] = useState<{ id?: string; name?: string } | null>(null);
  const [partnerManageOpen, setPartnerManageOpen] = useState(false);
  const partnerStatus = usePartnerStore(state => state.status);

  const error = useRoomStore((state) => state.error);
  const errorCode = useRoomStore((state) => state.errorCode);
  const registrationPending = useRegistrationVerification(state => !!state.pending);
  const roomState = useRoomStore((state) => state.roomState);
  const isHost = myUserId === hostId;
  const savedPassword = useRoomStore((state) => state.savedPassword);
  const setSavedPassword = useRoomStore((state) => state.setSavedPassword);

  useEffect(() => {
    let active = true;
    void getRoomEntryName().then(name => { if (active) setFallbackName(name); });
    return () => { active = false; };
  }, []);

  // 当处于房间中时，保持输入框与房间最新状态同步
  useEffect(() => {
    if (roomState?.id) {
      const pwd = roomState.hasPassword === false ? '' : savedPassword;
      setRoomIdInput(roomState.id);
      setPasswordInput(pwd);
    }
  }, [roomState?.id, roomState?.hasPassword, savedPassword]);

  useEffect(() => {
    if (roomState && isConnecting) {
      setIsConnecting(false);
    }
  }, [roomState, isConnecting]);

  // 连接超时防呆机制（10秒无响应自动解除 loading 并提示）
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    if (isConnecting && !registrationPending) {
      timer = setTimeout(() => {
        setIsConnecting(false);
        useRoomStore.getState().setError('连接超时，请重试', 'TIMEOUT');
      }, 10000);
    }
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [isConnecting, registrationPending]);

  // 成功进房后确保关闭所有历史弹窗
  useEffect(() => {
    if (isInRoom) {
      setConfirmDialogConfig((prev) => ({ ...prev, visible: false }));
      setIsEntryFormVisible(false);
      entryInitializationRef.current += 1;
    }
  }, [isInRoom]);

  const handleJoin = async (overrideRoomId?: unknown) => {
    Keyboard.dismiss();
    const targetRoomId = (typeof overrideRoomId === 'string' ? overrideRoomId : roomIdInput).trim();
    if (targetRoomId && userName.trim()) {
      setConfirmDialogConfig((prev) => ({ ...prev, visible: false }));
      useRoomStore.getState().setError(null);
      setIsConnecting(true);
      const trimmedPwd = passwordInput.trim();
      socketService.joinRoom(await getRoomEntryName(), targetRoomId, trimmedPwd || undefined);
    }
  };

  const handleCreate = async (overrideRoomId?: unknown) => {
    Keyboard.dismiss();
    if (userName.trim()) {
      setConfirmDialogConfig((prev) => ({ ...prev, visible: false }));
      useRoomStore.getState().setError(null);
      setIsConnecting(true);
      const trimmedRoomId = (typeof overrideRoomId === 'string' ? overrideRoomId : roomIdInput).trim();
      const trimmedPwd = passwordInput.trim();
      socketService.createRoom(await getRoomEntryName(), trimmedRoomId || undefined, trimmedPwd || undefined);
    }
  };

  // 统一错误监听与用户交互反馈
  useEffect(() => {
    if (!error) return;

    if (isConnecting) {
      setIsConnecting(false);
    }

    if (errorCode === 'VERIFICATION_CANCELLED') {
      useRoomStore.getState().setError(null);
      return;
    }

    // 后台网络重试引起的 CONNECT_ERROR 不向用户弹窗
    if (errorCode === 'CONNECT_ERROR' && !isConnecting) {
      return;
    }

    const trimmedRoomId = roomIdInput.trim();

    if (errorCode === 'ROOM_EXISTS' || error.includes('房间号已经存在')) {
      setConfirmDialogConfig({
        visible: true,
        title: '房间已存在',
        message: `房间号 ${trimmedRoomId ? `"${trimmedRoomId}" ` : ''}已被创建，是否直接加入该房间？`,
        confirmText: '直接加入',
        cancelText: '换个房间号',
        type: 'warning',
        icon: 'alert',
        onConfirm: () => {
          setConfirmDialogConfig((prev) => ({ ...prev, visible: false }));
          useRoomStore.getState().setError(null);
          handleJoin(trimmedRoomId);
        },
        onCancel: () => {
          setConfirmDialogConfig((prev) => ({ ...prev, visible: false }));
          useRoomStore.getState().setError(null);
          roomIdInputRef.current?.focus();
        },
      });
    } else if (errorCode === 'ROOM_NOT_FOUND' || error.includes('房间不存在')) {
      if (trimmedRoomId) {
        setConfirmDialogConfig({
          visible: true,
          title: '房间不存在',
          message: `未找到房间号 "${trimmedRoomId}"，对方可能尚未开启，是否直接由你创建该房间？`,
          confirmText: '新建此房间',
          cancelText: '取消',
          type: 'warning',
          icon: 'alert',
          onConfirm: () => {
            setConfirmDialogConfig((prev) => ({ ...prev, visible: false }));
            useRoomStore.getState().setError(null);
            handleCreate(trimmedRoomId);
          },
          onCancel: () => {
            setConfirmDialogConfig((prev) => ({ ...prev, visible: false }));
            useRoomStore.getState().setError(null);
            roomIdInputRef.current?.focus();
          },
        });
      } else {
        setConfirmDialogConfig({
          visible: true,
          title: '房间不存在',
          message: '未找到该房间，请检查房间号后重试。',
          confirmText: '确定',
          cancelText: '',
          type: 'warning',
          icon: 'alert',
          onConfirm: () => {
            setConfirmDialogConfig((prev) => ({ ...prev, visible: false }));
            useRoomStore.getState().setError(null);
            roomIdInputRef.current?.focus();
          },
        });
      }
    } else if (errorCode === 'INVALID_PASSWORD' || error.includes('密码不正确')) {
      setConfirmDialogConfig({
        visible: true,
        title: '密码错误',
        message: '房间密码不正确，请输入正确的房间密码。',
        confirmText: '重新输入',
        cancelText: '',
        type: 'danger',
        icon: 'alert',
        onConfirm: () => {
          setConfirmDialogConfig((prev) => ({ ...prev, visible: false }));
          useRoomStore.getState().setError(null);
          passwordInputRef.current?.focus();
        },
      });
    } else if (errorCode === 'KICKED') {
      setConfirmDialogConfig({
        visible: true,
        title: '已被移出房间',
        message: error || '你已被移出该房间，暂无法重新加入。',
        confirmText: '确定',
        cancelText: '',
        type: 'danger',
        icon: 'logout',
        onConfirm: () => {
          setConfirmDialogConfig((prev) => ({ ...prev, visible: false }));
          useRoomStore.getState().setError(null);
        },
      });
    } else if (errorCode === 'NETWORK_ERROR') {
      setConfirmDialogConfig({
        visible: true,
        title: '无法连接网络',
        message: error || '当前网络不可用，请检查网络连接或系统网络权限后重试',
        confirmText: '知道了',
        cancelText: '',
        type: 'warning',
        icon: 'alert',
        onConfirm: () => {
          setConfirmDialogConfig((prev) => ({ ...prev, visible: false }));
          useRoomStore.getState().setError(null);
        },
      });
    } else {
      setConfirmDialogConfig({
        visible: true,
        title: '提示',
        message: error,
        confirmText: '确定',
        cancelText: '',
        type: 'warning',
        icon: 'alert',
        onConfirm: () => {
          setConfirmDialogConfig((prev) => ({ ...prev, visible: false }));
          useRoomStore.getState().setError(null);
        },
      });
    }
  }, [error, errorCode, roomIdInput]);

  const handleSaveRoomPassword = () => {
    if (!roomState || !isHost) return;
    const trimmed = newRoomPassword.trim();
    socketService.updateRoomPassword(roomState.id, trimmed || undefined);
    setSavedPassword(trimmed);
    if (trimmed) {
      AsyncStorage.setItem(LAST_ROOM_PASSWORD_CACHE_KEY, trimmed).catch(() => {});
    } else {
      AsyncStorage.removeItem(LAST_ROOM_PASSWORD_CACHE_KEY).catch(() => {});
    }
    setIsEditingPassword(false);
    useRoomStore.getState().showToast(trimmed ? '房间密码已更新' : '已取消房间密码');
  };

  const copyRoomCode = () => {
    if (!roomState?.id) return;
    Clipboard.setStringAsync(roomState.id).then(() => {
      haptics.notify('success');
      void mobileTelemetry.track('invite:action', { action: 'copy_code', source: 'room', outcome: 'success' });
      useRoomStore.getState().showToast('房间号已复制到剪贴板');
    }).catch(() => {
      void mobileTelemetry.track('invite:action', { action: 'copy_code', source: 'room', outcome: 'failure' });
      useRoomStore.getState().showToast('复制失败，请重试');
    });
  };

  const copyInviteLink = () => {
    if (!roomState?.id) return;
    const shareText = roomInvite(roomState.id, roomState.hasPassword, savedPassword);
    Clipboard.setStringAsync(shareText).then(() => {
      haptics.notify('success');
      void mobileTelemetry.track('invite:action', { action: 'copy', source: 'room', outcome: 'success' });
      useRoomStore.getState().showToast('邀请口令已复制，可直接发给 TA');
    }).catch(() => {
      void mobileTelemetry.track('invite:action', { action: 'copy', source: 'room', outcome: 'failure' });
      useRoomStore.getState().showToast('复制失败，请重试');
    });
  };

  const openEntryForm = async (mode: 'create' | 'join') => {
    const initialization = ++entryInitializationRef.current;
    useRoomStore.getState().setError(null);
    setShowPassword(false);
    setPasteError(null);
    setEntryMode(mode);
    // 创建与加入共用上次房号及密码，方便重复进入同一个房间。
    let cached: ReadonlyArray<readonly [string, string | null]> = [];
    try { cached = await AsyncStorage.multiGet([LAST_ROOM_ID_CACHE_KEY, LAST_ROOM_PASSWORD_CACHE_KEY]); } catch {}
    if (initialization !== entryInitializationRef.current) return;
    const rememberedRoomId = (cached[0]?.[1] ?? '').trim().toLowerCase();
    setRoomIdInput(rememberedRoomId);
    setPasswordInput(cached[1]?.[1] ?? '');
    setIsEntryFormVisible(true);
  };

  const closeEntryForm = () => {
    if (isConnecting) return;
    entryInitializationRef.current += 1;
    Keyboard.dismiss();
    setIsEntryFormVisible(false);
    onEntryFormClose?.();
  };

  const handleEntryRequestClose = () => {
    if (confirmDialogConfig.visible) {
      confirmDialogConfig.onCancel?.();
      setConfirmDialogConfig((prev) => ({ ...prev, visible: false }));
      return;
    }
    closeEntryForm();
  };

  useEffect(() => {
    if (!entryRequest || isInRoom || entryRequest.id === lastEntryRequestRef.current) return;
    lastEntryRequestRef.current = entryRequest.id;
    void openEntryForm(entryRequest.mode);
  }, [entryRequest, isInRoom]);

  useEffect(() => () => { entryInitializationRef.current += 1; }, []);

  const handlePasteInvitation = async (openForm = false) => {
    const initialization = ++entryInitializationRef.current;
    const reportPasteError = (message: string) => {
      if (isEntryFormVisible) setPasteError(message);
      else useRoomStore.getState().showToast(message);
    };
    try {
      const text = await Clipboard.getStringAsync();
      if (initialization !== entryInitializationRef.current) return;
      const invite = parseRoomInvitation(text);
      if (!invite) { reportPasteError('未识别到邀请，可手动输入房间号'); return; }
      setPasteError(null);
      setRoomIdInput(invite.roomId);
      setPasswordInput(invite.password ?? '');
      if (openForm) {
        useRoomStore.getState().setError(null);
        setShowPassword(false);
        setEntryMode('join');
        setIsEntryFormVisible(true);
      }
    } catch { reportPasteError('无法读取剪贴板，请在房间号输入框中粘贴或输入'); }
  };

  const confirmation = (
    <ConfirmDialog
      {...confirmDialogConfig}
      useNativeModal={!isEntryFormVisible}
      onCancel={() => {
        confirmDialogConfig.onCancel?.();
        setConfirmDialogConfig((prev) => ({ ...prev, visible: false }));
      }}
    />
  );

  return (
    <View style={styles.container}>
      {!isInRoom ? (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.entryActionsContent}>
          {partnerStatus?.relation ? (
            <>
              <View style={styles.entryIntro}>
                <Text style={styles.entryTitle}>和 TA 一起看</Text>
                <Text style={styles.entrySubtitle}>一键免密进房，或开房等 TA 上线</Text>
              </View>
              <PartnerRoomQuickCard
                onOpenBind={() => setPartnerBindTarget({})}
                onOpenManage={() => setPartnerManageOpen(true)}
              />
              <Text style={styles.foyerSectionLabel}>或约其他好友</Text>
              <View style={styles.entryCardsRow}>
                <RoomActionButton icon={PlusCircle} testID="room-panel-create" title="创建房间"
                  subtitle="自选房号密码" onPress={() => void openEntryForm('create')} />
                <RoomActionButton icon={LogIn} testID="room-panel-join" title="加入房间"
                  subtitle="输房号或粘贴" onPress={() => void openEntryForm('join')} />
              </View>
              <TouchableOpacity testID="room-panel-paste" accessibilityLabel="粘贴邀请" accessibilityRole="button"
                style={styles.entryPasteButton} onPress={() => void handlePasteInvitation(true)} activeOpacity={0.75}>
                <ClipboardPaste size={16} strokeWidth={2.5} color="#fb923c" />
                <Text style={styles.entryPasteText}>粘贴邀请</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <View style={styles.entryIntro}>
                <Text style={styles.entryTitle}>和 TA 一起看</Text>
                <Text style={styles.entrySubtitle}>建一个房间，或赴一场邀请</Text>
              </View>
              <View style={styles.entryCards}>
                <RoomActionButton primary expanded icon={PlusCircle} testID="room-panel-create" title="创建房间"
                  subtitle="建好后，邀请 TA 一起看" onPress={() => void openEntryForm('create')} />
                <RoomActionButton expanded icon={LogIn} testID="room-panel-join" title="加入房间"
                  subtitle="输入房间号，或粘贴 TA 的邀请" onPress={() => void openEntryForm('join')} />
              </View>
              <TouchableOpacity testID="room-panel-paste" accessibilityLabel="粘贴邀请" accessibilityRole="button"
                style={styles.entryPasteButton} onPress={() => void handlePasteInvitation(true)} activeOpacity={0.75}>
                <ClipboardPaste size={16} strokeWidth={2.5} color="#fb923c" />
                <Text style={styles.entryPasteText}>粘贴邀请</Text>
              </TouchableOpacity>
              <PartnerRoomQuickCard
                onOpenBind={() => setPartnerBindTarget({})}
                onOpenManage={() => setPartnerManageOpen(true)}
              />
            </>
          )}
        </ScrollView>
      ) : (
        <>
          {/* 顶部房间信息操作卡片 */}
          <View style={styles.roomHeaderCard}>
        <View style={styles.roomMetaRow}>
          {/* 左侧：房号胶囊 + 语音胶囊 (紧密并排) */}
          <View style={styles.roomMetaLeft}>
            <TouchableOpacity
              style={styles.roomIdBadge}
              onPress={copyRoomCode}
              activeOpacity={0.7}
              testID="房号胶囊"
              accessibilityLabel={`房间号 ${roomState?.id}`}
            >
              <Text style={styles.roomIdText} numberOfLines={1}>
                <Text style={styles.roomIdLabel}>房号: </Text>
                <Text style={styles.roomIdValue}>{roomState?.id}</Text>
              </Text>
              <Copy size={12} color="#999" style={{ marginLeft: 5 }} />
            </TouchableOpacity>

            {/* 语音快捷控制胶囊 (紧挨房号) */}
            {roomState?.id && (
              <VoicePanel
                roomId={roomState.id}
                myUserId={myUserId}
                myName={userName || 'User'}
                compact={true}
                requiresLogin={voiceNeedsLogin}
                onRequireLogin={onRequireVoiceLogin}
              />
            )}
          </View>

          {/* 右侧：分享 & 退出 */}
          <View style={styles.roomActionButtons}>
            <TouchableOpacity
              style={styles.iconActionBtn}
              onPress={copyInviteLink}
              activeOpacity={0.7}
              testID="分享邀请口令"
              accessibilityLabel="分享邀请口令"
            >
              <Share2 size={15} color="#F97316" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.leaveBtn}
              onPress={onLeaveRoom}
              activeOpacity={0.7}
              testID="退出房间"
              accessibilityLabel="退出房间"
            >
              <LogOut size={14} color="#F87171" />
              <Text style={styles.leaveBtnText}>{isHost ? '解散' : '退出'}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* 房间密码设置状态栏 */}
        <View style={styles.passwordRow}>
          <View style={styles.passwordStatus}>
            <Lock size={12} color={roomState?.hasPassword ? "#F97316" : "#666"} style={{ marginRight: 4 }} />
            <Text style={styles.passwordText}>
              {roomState?.hasPassword ? "已设密码保护" : "未设密码 · 拿到房间号即可加入"}
            </Text>
          </View>
          {isHost && (
            <TouchableOpacity
              style={styles.changePwdBtn}
              onPress={() => {
                setNewRoomPassword(savedPassword || '');
                setIsEditingPassword(true);
              }}
              activeOpacity={0.7}
            >
              <KeyRound size={11} color="#aaa" style={{ marginRight: 3 }} />
              <Text style={styles.changePwdBtnText}>
                {roomState?.hasPassword ? "修改密码" : "设置密码"}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* 成员列表 */}
      <ScrollView style={styles.membersList} contentContainerStyle={{ padding: 8, paddingBottom: 16 }}>
        <Text style={styles.listSectionTitle}>
          房间成员 ({members?.length || 0}人)
        </Text>

        {members?.map((member) => {
          const isMe = member.id === myUserId;
          const isOffline = !isMe && member.online === false;
          const isMemberHost = hostId === member.id;
          const isSpeaking = !isOffline && voiceStatus === 'connected' && (isMe
            ? stats.isLocalSpeaking && !isMuted
            : stats.remoteSpeakingByUserId?.[member.id] === true);

          const MemberRow = isMe ? View : TouchableOpacity;
          return (
            <MemberRow
              key={member.id}
              testID={`room-member-${member.id}`}
              accessible={isMe}
              accessibilityRole={isMe ? 'text' : 'button'}
              accessibilityLabel={`${member.name}，${isMemberHost ? '房主，' : ''}${isOffline ? '暂时离线，' : ''}${isMe ? '我' : isHost ? '点击举报或管理' : '点击举报或屏蔽'}`}
              style={styles.memberRow}
              onPress={isMe ? undefined : () => setSelectedMember(member)}
              activeOpacity={0.7}
            >
              <View style={styles.memberLeft}>
                <View style={[styles.avatar, isMemberHost && styles.avatarHost, isSpeaking && styles.avatarSpeaking, isOffline && styles.avatarOffline]}>
                  <ProfileAvatarView avatar={member.avatar} size={32} name={member.name} imageUri={avatarImageUrl(member.avatarPath,resolveWebUrl())}/>
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={[styles.memberName, isOffline && styles.memberNameOffline, { flexShrink: 1 }]} numberOfLines={1}>{member.name}</Text>
                    {isMe && <Text style={styles.meTag}>(我)</Text>}
                    {isOffline && <Text style={styles.offlineTag}>暂时离线</Text>}
                  </View>
                </View>
              </View>

              <View style={styles.memberRight}>
                {isMemberHost && (
                  <View style={styles.hostBadge}>
                    <Crown color="#F59E0B" size={14} style={{ marginRight: 3 }} />
                    <Text style={styles.hostBadgeText}>房主</Text>
                  </View>
                )}
                {!isMe && (
                  <TouchableOpacity testID={`room-member-more-${member.id}`} accessibilityRole="button"
                    accessibilityLabel={isHost ? `管理成员 ${member.name}` : `更多操作 ${member.name}`}
                    style={styles.memberMoreButton} activeOpacity={0.7}
                    onPress={event => { event.stopPropagation(); setSelectedMember(member); }}>
                    <Ellipsis size={21} color="#aaa" />
                  </TouchableOpacity>
                )}
              </View>
            </MemberRow>
          );
        })}
      </ScrollView>
    </>
  )}

      <EntryLayer testID="room-entry-modal" visible={isEntryFormOpen} transparent animationType="slide"
        supportedOrientations={MODAL_SUPPORTED_ORIENTATIONS}
        onRequestClose={handleEntryRequestClose}>
        <View
          testID="room-entry-sheet-frame"
          style={[styles.formPage, { paddingTop: formInsets.top + 16, paddingBottom: entryKeyboard.inset }]}
          onLayout={entryKeyboard.onLayout}
        >
          <TouchableOpacity testID="room-entry-backdrop" accessibilityLabel="关闭房间表单背景" accessibilityRole="button"
            style={StyleSheet.absoluteFill} disabled={isConnecting} onPress={closeEntryForm} activeOpacity={1} />
          <View style={[styles.formSafeArea, { paddingLeft: formInsets.left, paddingRight: formInsets.right }]}>
            <View style={styles.formHeader}>
              <View style={styles.formHeaderTitle}>
                <Users size={20} strokeWidth={2.5} color="#F97316" />
                <Text testID="room-entry-title" style={styles.formHeaderText}>{entryMode === 'create' ? '创建房间' : '加入房间'}</Text>
              </View>
              <TouchableOpacity testID="room-entry-close" accessibilityLabel="关闭房间表单" accessibilityRole="button"
                style={styles.formCloseButton} onPress={closeEntryForm} disabled={isConnecting} activeOpacity={0.7}>
                <X size={22} color={isConnecting ? '#555' : '#ccc'} />
              </TouchableOpacity>
            </View>
            <ScrollView
              style={styles.formContainer}
              contentContainerStyle={styles.formContent}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            >
              <Text style={styles.formIntro}>{entryMode === 'create' ? '建一个房间，邀请 TA 一起看' : '粘贴 TA 的邀请，或填写房间号'}</Text>
              {!!pasteError && <Text testID="room-entry-feedback" style={styles.formFeedback}>{pasteError}</Text>}
              <View>
                <View style={styles.inputGroup}>
                  <View style={styles.inputLabelRow}>
                    <Text style={styles.inputLabel}>{entryMode === 'create' ? '房间号（选填）' : '房间号或邀请口令'}</Text>
                    <View style={styles.roomIdLabelActions}>
                      {entryMode === 'join' && <TouchableOpacity
                        testID="room-paste-invitation"
                        accessibilityLabel="粘贴 TA 的邀请口令"
                        accessibilityRole="button"
                        style={styles.pasteInviteButton}
                        onPress={() => handlePasteInvitation()}
                        disabled={isConnecting}
                        activeOpacity={0.7}
                        hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                      >
                        <Copy size={11} color="#F97316" />
                        <Text style={styles.pasteInviteText}>粘贴</Text>
                      </TouchableOpacity>}
                      {!!roomIdInput && (
                        <TouchableOpacity
                          onPress={() => {
                            setRoomIdInput('');
                          }}
                          activeOpacity={0.7}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          testID="清空房间号"
                          accessibilityLabel="清空房间号"
                        >
                          <Text style={styles.clearBtnText}>清空</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                  <TextInput
                    ref={roomIdInputRef}
                    style={styles.input}
                    value={roomIdInput}
                    editable={!isConnecting}
                    onChangeText={text => {
                      const invite = entryMode === 'join' ? parseRoomInvitation(text) : null;
                      if (invite) { setRoomIdInput(invite.roomId); setPasswordInput(invite.password ?? ''); }
                      else setRoomIdInput(text);
                    }}
                    placeholder={entryMode === 'create' ? '留空自动生成' : '填写房间号，或粘贴邀请口令'}
                    placeholderTextColor="#666"
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="off"
                    textContentType="none"
                    keyboardAppearance="dark"
                    returnKeyType="next"
                    submitBehavior="submit"
                    testID="房间号输入框"
                    accessibilityLabel="房间号输入框"
                    onSubmitEditing={() => passwordInputRef.current?.focus()}
                  />
                </View>

                <View style={styles.lastInputGroup}>
                  <View style={styles.inputLabelRow}>
                    <Text style={styles.inputLabel}>房间密码 (选填)</Text>
                    {!!passwordInput && (
                      <TouchableOpacity
                        onPress={() => {
                          setPasswordInput('');
                        }}
                        activeOpacity={0.7}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        testID="清空房间密码"
                        accessibilityLabel="清空房间密码"
                      >
                        <Text style={styles.clearBtnText}>清空</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                  <View style={styles.passwordInputWrapper}>
                    <TextInput
                      ref={passwordInputRef}
                      style={styles.passwordInput}
                      value={passwordInput}
                      editable={!isConnecting}
                      onChangeText={setPasswordInput}
                      placeholder="留空不设密码"
                      placeholderTextColor="#666"
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoComplete="off"
                      textContentType="none"
                      keyboardAppearance="dark"
                      secureTextEntry={!showPassword}
                      returnKeyType="done"
                      testID="房间密码输入框"
                      accessibilityLabel="房间密码输入框"
                      onSubmitEditing={() => {
                        Keyboard.dismiss();
                        if (entryMode === 'join') void handleJoin();
                        else void handleCreate();
                      }}
                    />
                    <TouchableOpacity
                      style={styles.passwordEyeBtn}
                      onPress={() => setShowPassword((prev) => !prev)}
                      activeOpacity={0.7}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      testID="密码显隐切换"
                      accessibilityLabel={showPassword ? '隐藏密码' : '显示密码'}
                    >
                      {showPassword ? (
                        <EyeOff size={15} color="#F97316" />
                      ) : (
                        <Eye size={15} color="#888" />
                      )}
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            </ScrollView>
            <View
              testID="room-entry-footer"
              style={[
                styles.formFooter,
                { paddingBottom: entryKeyboard.visible ? 12 : Math.max(formInsets.bottom, 16) },
              ]}
            >
              <View style={styles.formActionButtonsRow}>
                {entryMode === 'create' ? <TouchableOpacity
                  style={[styles.primaryButton, !userName.trim() && styles.buttonDisabled]}
                  onPress={handleCreate}
                  disabled={!userName.trim() || isConnecting}
                  activeOpacity={0.8}
                  testID="新建观影房间"
                  accessibilityLabel="新建观影房间"
                >
                  <PlusCircle size={16} color="#fff" style={{ marginRight: 6 }} />
                  <Text style={styles.primaryButtonText}>创建房间</Text>
                </TouchableOpacity> : <TouchableOpacity
                  style={[styles.primaryButton, (!userName.trim() || !roomIdInput.trim()) && styles.buttonDisabled]}
                  onPress={handleJoin}
                  disabled={!userName.trim() || !roomIdInput.trim() || isConnecting}
                  activeOpacity={0.8}
                  testID="加入已有房间"
                  accessibilityLabel="加入已有房间"
                >
                  <LogIn size={16} color="#fff" style={{ marginRight: 6 }} />
                  <Text style={styles.primaryButtonText}>加入房间</Text>
                </TouchableOpacity>}
              </View>
              {isConnecting && (
                <View style={styles.loading}>
                  <ActivityIndicator size="small" color="#F97316" />
                  <Text style={styles.loadingText}>正在连接服务器...</Text>
                </View>
              )}
            </View>
          </View>
          {confirmation}
        </View>
      </EntryLayer>

      {/* 房主修改房间密码 Modal */}
      <Modal visible={isEditingPassword} transparent animationType="fade" supportedOrientations={MODAL_SUPPORTED_ORIENTATIONS} onRequestClose={() => setIsEditingPassword(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalDialog}>
            <Text style={styles.modalDialogTitle}>设置 / 修改房间密码</Text>
            <Text style={styles.modalDialogSub}>留空保存则表示取消密码保护，所有人可自由加入</Text>
            <TextInput
              style={styles.dialogInput}
              value={newRoomPassword}
              onChangeText={setNewRoomPassword}
              placeholder="输入新房间密码（留空则无需密码）"
              placeholderTextColor="#666"
              autoFocus
            />
            <View style={styles.dialogActions}>
              <TouchableOpacity style={styles.dialogCancelBtn} onPress={() => setIsEditingPassword(false)}>
                <Text style={styles.dialogCancelText}>取消</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.dialogConfirmBtn} onPress={handleSaveRoomPassword}>
                <Text style={styles.dialogConfirmText}>确定</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* 在同一个原生弹窗内确认转让，避免 iOS 弹窗切换时丢失确认界面。 */}
      <Modal visible={!!selectedMember || !!transferTarget} transparent animationType="fade" supportedOrientations={MODAL_SUPPORTED_ORIENTATIONS} onRequestClose={() => { setSelectedMember(null); setTransferTarget(null); }}>
        <View style={{ flex: 1 }}>
        {!transferTarget && <View style={styles.modalOverlay}>
          <View style={styles.modalDialog}>
            <Text style={styles.modalDialogTitle}>{isHost ? '成员管理' : '成员操作'}</Text>
            <Text style={styles.modalDialogSub}>{selectedMember?.name}</Text>

            {isHost && <>
            <TouchableOpacity
              testID="member-transfer-host"
              accessibilityRole="button"
              accessibilityLabel="转让房主"
              style={styles.memberActionRow}
              onPress={() => {
                if (selectedMember && roomState && selectedMember.id !== myUserId) {
                  setTransferTarget({ ...selectedMember, roomId: roomState.id });
                  setSelectedMember(null);
                }
              }}
            >
              <Crown color="#F59E0B" size={18} style={{ marginRight: 10 }} />
              <Text style={styles.memberActionRowText}>转让房主</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.memberActionRow, { borderBottomWidth: 0 }]}
              onPress={() => {
                if (selectedMember && roomState) {
                  socketService.kickMember(roomState.id, selectedMember.id);
                  setSelectedMember(null);
                }
              }}
            >
              <UserMinus color="#ef4444" size={18} style={{ marginRight: 10 }} />
              <Text style={[styles.memberActionRowText, { color: '#ef4444' }]}>移出房间</Text>
            </TouchableOpacity>

            </>}
            {selectedMember && selectedMember.id !== myUserId && partnerStatus?.signedIn && !partnerStatus.relation && (
              <TouchableOpacity
                testID="member-bind-partner"
                style={styles.memberActionRow}
                onPress={() => {
                  const target = selectedMember;
                  setSelectedMember(null);
                  setPartnerBindTarget({ id: target.id, name: target.name });
                }}
              >
                <Heart color="#FB7185" size={18} style={{ marginRight: 10 }} />
                <Text style={styles.memberActionRowText}>设为专属 TA（共享双人 VIP）</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity testID="member-open-safety" style={styles.memberActionRow} onPress={() => {
              const target = selectedMember;
              setSelectedMember(null);
              if (target) setTimeout(() => openSafetyPanel({ mode: 'target', target }), 350);
            }}>
              <ShieldAlert color="#fb923c" size={18} style={{ marginRight: 10 }} />
              <Text style={styles.memberActionRowText}>举报或屏蔽此人</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.memberActionCancel} onPress={() => setSelectedMember(null)}>
              <Text style={styles.dialogCancelText}>取消</Text>
            </TouchableOpacity>
          </View>
        </View>}
      <ConfirmDialog useNativeModal={false} visible={!!transferTarget} title="转让房主"
        message={`将房主转让给「${transferTarget?.name ?? ''}」？转让后，你将成为普通成员。`}
        confirmText="确认转让" cancelText="取消" type="warning" icon="info"
        onCancel={() => setTransferTarget(null)}
        onConfirm={() => {
          const current = useRoomStore.getState().roomState;
          if (transferTarget && current?.id === transferTarget.roomId && current?.hostId === myUserId
              && transferTarget.id !== myUserId && current.members.some(member => member.id === transferTarget.id)) {
            socketService.transferHost(current.id, transferTarget.id);
          } else {
            useRoomStore.getState().showToast('成员或房主已变更，请重新选择');
          }
          setTransferTarget(null);
        }} />
        </View>
      </Modal>

      {!isEntryFormVisible && confirmation}
      <PartnerBindSheet
        visible={Boolean(partnerBindTarget)}
        initialTargetAccountId={partnerBindTarget?.id ?? null}
        initialTargetName={partnerBindTarget?.name ?? null}
        onClose={() => setPartnerBindTarget(null)}
      />
      <PartnerManageSheet
        visible={partnerManageOpen}
        onClose={() => setPartnerManageOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  entryActionsContent: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 24, gap: 16 },
  foyerSectionLabel: { color: '#8f928b', fontSize: 12.5, fontWeight: '600', marginTop: 4, marginBottom: -4, paddingHorizontal: 2 },
  entryIntro: { gap: 6, marginBottom: 2 },
  entryTitle: { color: '#eee', fontSize: 25, fontWeight: '600' },
  entrySubtitle: { color: '#a0a4b0', fontSize: 13, lineHeight: 20 },
  entryCards: { gap: 14 },
  entryCardsRow: { flexDirection: 'row', gap: 12 },
  entryPasteButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    alignSelf: 'center', gap: 7, paddingHorizontal: 20, borderRadius: 12,
    backgroundColor: 'rgba(249,115,22,0.08)', borderWidth: 1, borderColor: 'rgba(249,115,22,0.18)' },
  entryPasteText: { color: '#fb923c', fontSize: 13, fontWeight: '600' },
  formPage: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' },
  formSafeArea: { maxHeight: '100%', width: '100%', maxWidth: 560, alignSelf: 'center', backgroundColor: '#0D0E12',
    borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' },
  formHeader: { height: 56, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' },
  formHeaderTitle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  formHeaderText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  formCloseButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  formContent: { paddingTop: 16, paddingBottom: 14 },
  formIntro: { color: '#a0a4b0', fontSize: 13, lineHeight: 20, marginBottom: 14 },
  formFeedback: { color: '#fb923c', fontSize: 12, lineHeight: 18, marginBottom: 14 },
  formFooter: { paddingHorizontal: 20, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.08)', backgroundColor: '#0D0E12' },
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  formContainer: {
    flexGrow: 0,
    flexShrink: 1,
    paddingHorizontal: 20,
    backgroundColor: 'transparent',
  },
  inputGroup: {
    marginBottom: 14,
  },
  lastInputGroup: {
    marginBottom: 0,
  },
  inputLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  inputLabel: {
    color: '#aaa',
    fontSize: 13,
    fontWeight: '600',
  },
  roomIdLabelActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pasteInviteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: 'rgba(249, 115, 22, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(249, 115, 22, 0.24)',
  },
  pasteInviteText: {
    color: '#F97316',
    fontSize: 10.5,
    fontWeight: '600',
  },
  clearBtnText: {
    color: '#888',
    fontSize: 11,
    fontWeight: '500',
  },
  input: {
    minHeight: 48,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    color: '#fff',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9.5,
    fontSize: 13,
    borderWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.16)',
    borderLeftColor: 'rgba(255, 255, 255, 0.10)',
    borderRightColor: 'rgba(255, 255, 255, 0.08)',
    borderBottomColor: 'rgba(255, 255, 255, 0.05)',
  },
  passwordInputWrapper: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderRadius: 12,
    borderWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.16)',
    borderLeftColor: 'rgba(255, 255, 255, 0.10)',
    borderRightColor: 'rgba(255, 255, 255, 0.08)',
    borderBottomColor: 'rgba(255, 255, 255, 0.05)',
  },
  passwordInput: {
    flex: 1,
    color: '#fff',
    paddingLeft: 12,
    paddingRight: 4,
    paddingVertical: 9.5,
    fontSize: 13,
  },
  passwordEyeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 9.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  formActionButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  primaryButton: {
    minHeight: 48,
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F97316',
    paddingVertical: 10.5,
    borderRadius: 12,
    shadowColor: '#F97316',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 4,
    borderWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.35)',
    borderBottomColor: 'rgba(0, 0, 0, 0.15)',
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  primaryButtonText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: 'bold',
  },
  secondaryButton: {
    minHeight: 48,
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    paddingVertical: 10.5,
    borderRadius: 12,
    borderWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.18)',
    borderLeftColor: 'rgba(255, 255, 255, 0.10)',
    borderRightColor: 'rgba(255, 255, 255, 0.08)',
    borderBottomColor: 'rgba(255, 255, 255, 0.05)',
  },
  secondaryButtonText: {
    color: '#ddd',
    fontSize: 13,
    fontWeight: '600',
  },
  buttonDisabled: {
    opacity: 0.4,
  },
  loading: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 12,
  },
  loadingText: {
    color: '#aaa',
    marginLeft: 8,
    fontSize: 13,
  },
  roomHeaderCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.06)',
  },
  roomMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 6,
  },
  roomMetaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  roomIdBadge: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    paddingHorizontal: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.22)',
    borderBottomColor: 'rgba(0, 0, 0, 0.35)',
    borderLeftColor: 'rgba(255, 255, 255, 0.10)',
    borderRightColor: 'rgba(255, 255, 255, 0.10)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 2,
    flexShrink: 0,
  },
  roomIdText: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  roomIdLabel: {
    color: '#9090a0',
    fontSize: 11.5,
    fontWeight: '500',
  },
  roomIdValue: {
    color: '#F97316',
    fontSize: 12.5,
    fontWeight: 'bold',
    fontFamily: 'monospace',
    letterSpacing: 0.5,
  },
  roomActionButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconActionBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.22)',
    borderBottomColor: 'rgba(0, 0, 0, 0.35)',
    borderLeftColor: 'rgba(255, 255, 255, 0.10)',
    borderRightColor: 'rgba(255, 255, 255, 0.10)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 2,
  },
  leaveBtn: {
    height: 32,
    paddingHorizontal: 10,
    flexDirection: 'row',
    gap: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: 'rgba(248, 113, 113, 0.12)',
    borderWidth: 1,
    borderTopColor: 'rgba(248, 113, 113, 0.34)',
    borderBottomColor: 'rgba(0, 0, 0, 0.35)',
    borderLeftColor: 'rgba(248, 113, 113, 0.22)',
    borderRightColor: 'rgba(248, 113, 113, 0.22)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 2,
  },
  leaveBtnText: {
    color: '#FCA5A5',
    fontSize: 12,
    fontWeight: '600',
  },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.06)',
  },
  passwordStatus: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  passwordText: {
    color: '#888',
    fontSize: 12,
  },
  changePwdBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  changePwdBtnText: {
    color: '#aaa',
    fontSize: 11,
  },
  listSectionTitle: {
    color: '#888',
    fontSize: 11.5,
    fontWeight: '600',
    marginBottom: 6,
    marginHorizontal: 12,
    marginTop: 2,
  },
  membersList: {
    flex: 1,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    paddingHorizontal: 12,
    paddingVertical: 9.5,
    borderRadius: 12,
    marginBottom: 6,
    marginHorizontal: 10,
    borderWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.10)',
    borderLeftColor: 'rgba(255, 255, 255, 0.06)',
    borderRightColor: 'rgba(255, 255, 255, 0.04)',
    borderBottomColor: 'rgba(255, 255, 255, 0.02)',
  },
  memberLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  avatarHost: {
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
  },
  avatarSpeaking: {
    borderColor: '#22C55E',
    borderWidth: 2,
    shadowColor: '#22C55E',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 6,
    elevation: 4,
  },
  avatarOffline: {
    opacity: 0.42,
  },
  memberName: {
    color: '#eee',
    fontSize: 14,
    fontWeight: '500',
  },
  memberNameOffline: {
    opacity: 0.6,
  },
  offlineTag: {
    color: '#8E93A0',
    fontSize: 11,
    marginLeft: 6,
  },
  meTag: {
    color: '#F97316',
    fontSize: 12,
    marginLeft: 5,
    fontWeight: '600',
  },
  memberRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  memberMoreButton: { width: 44, height: 44, marginLeft: 4, marginRight: -6, alignItems: 'center', justifyContent: 'center' },
  hostBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  hostBadgeText: {
    color: '#F59E0B',
    fontSize: 11,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalDialog: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#1c1c22',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  modalDialogTitle: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 6,
  },
  modalDialogSub: {
    color: '#888',
    fontSize: 12,
    marginBottom: 14,
    lineHeight: 16,
  },
  dialogInput: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    color: '#fff',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    borderWidth: 1,
    borderColor: '#F97316',
    marginBottom: 16,
  },
  dialogActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  dialogCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  dialogCancelText: {
    color: '#888',
    fontSize: 13,
  },
  dialogConfirmBtn: {
    backgroundColor: '#F97316',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  dialogConfirmText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: 'bold',
  },
  memberActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.06)',
  },
  memberActionRowText: {
    color: '#eee',
    fontSize: 14,
  },
  memberActionCancel: {
    marginTop: 14,
    alignItems: 'center',
    paddingVertical: 8,
  },
});
