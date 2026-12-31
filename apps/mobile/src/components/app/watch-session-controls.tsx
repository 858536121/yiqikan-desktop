import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ActivityIndicator, Animated, AppState, Easing, PanResponder, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { MessageCircle, Mic, MicOff, Phone, PhoneCall, PhoneIncoming, PhoneOutgoing, UserPlus } from 'lucide-react-native';
import type { MemberPresence } from '@yiqikan/shared';
import { APP_ACCENT, ROOM_SPEAKING, appControlColors as colors } from '../../theme/colors';
import { socketService } from '../../services/socket';
import { haptics } from '../../services/haptics';
import { useVoice } from '../../services/voice-service';
import { useVoiceHandshake } from '../../services/use-voice-handshake';
import { resolveWebUrl } from '../../services/environment';
import { avatarImageUrl } from '../../utils/profile-avatar';
import { ProfileAvatarView } from './profile-ui';

export const WATCH_CAPSULE_INSET = 24;
export const WATCH_CAPSULE_BOTTOM_INSET = 12;
export const WATCH_CAPSULE_HEIGHT = 48;
const COLLAPSED_KEY = '@yiqikan_watch_capsule_collapsed';
const COLLAPSED_INSET = 6;
const SNAP_DISTANCE = 16;
const UNDOCK_DISTANCE = 28; // Give vertical drags along the edge some slack.
const MINI_DELAY_MS = 5000;
const MESSAGE_PREVIEW_MS = 4000;

// Ratios keep the same position across rotation and changes in capsule width.
type Placement = { x: number; y: number; collapsed: boolean };
const DEFAULT_PLACEMENT: Placement = { x: 1, y: 1, collapsed: false };

function readPlacement(value: string | null): Placement {
  if (!value || value === '0' || value === '1') return { ...DEFAULT_PLACEMENT, collapsed: value === '1' };
  const saved = JSON.parse(value);
  if (!Number.isFinite(saved?.x) || !Number.isFinite(saved?.y) || typeof saved.collapsed !== 'boolean'
    || saved.x < 0 || saved.x > 1 || saved.y < 0 || saved.y > 1) return DEFAULT_PLACEMENT;
  return { x: saved.x, y: saved.y, collapsed: saved.collapsed };
}

type CapsulePress = (action: () => void) => void;

function useMessagePreview(roomId?: string) {
  const [preview, setPreview] = useState<{ sender: string; text: string } | null>(null);
  useEffect(() => {
    if (!roomId) {
      setPreview(null);
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const dismiss = () => {
      clearTimeout(timer);
      setPreview(null);
    };
    const unsubscribe = socketService.onIncomingChat(message => {
      if (message.roomId !== roomId || AppState.currentState !== 'active') return;
      const text = message.message.replace(/\s+/g, ' ').trim();
      if (!text) return;
      clearTimeout(timer);
      setPreview({ sender: message.actorName, text });
      timer = setTimeout(dismiss, MESSAGE_PREVIEW_MS);
    });
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') dismiss();
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
      subscription.remove();
    };
  }, [roomId]);
  return roomId ? preview : null;
}

function CallingPulseIcon() {
  const wave = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(wave, { toValue: 1, duration: 1350, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(wave, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [wave]);

  return (
    <View style={styles.callingIconWrap}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.callingRipple,
          {
            opacity: wave.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.72, 0] }),
            transform: [{ scale: wave.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1.7] }) }],
          },
        ]}
      />
      <PhoneOutgoing size={16} color={APP_ACCENT} strokeWidth={2.1} />
    </View>
  );
}

function SpeakingHalo() {
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const breathe = (toValue: number) => Animated.timing(pulse, {
      toValue, duration: 720, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false,
    });
    const animation = Animated.loop(Animated.sequence([breathe(1), breathe(0)]));
    animation.start();
    return () => animation.stop();
  }, [pulse]);
  return <Animated.View pointerEvents="none" style={[styles.halo, {
    opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.8] }),
    transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] }) }],
  }]} />;
}

export function FloatingWatchCapsule({ children, hidden = false, idleOpacity = 1, mode = 'full', placement, onPlace, onMinimize, style }: {
  children: (press: CapsulePress) => React.ReactNode;
  hidden?: boolean;
  idleOpacity?: number;
  mode?: 'full' | 'mini' | 'avatar' | 'bubble';
  placement?: Placement;
  onPlace?: (placement: Placement) => void;
  onMinimize?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const collapsed = mode === 'avatar' || mode === 'bubble';
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const [size, setSize] = useState({ width: 0, height: 0, mode });
  const pan = useRef(new Animated.ValueXY()).current;
  const opacity = useRef(new Animated.Value(1)).current;
  const scale = useRef(new Animated.Value(1)).current;
  const resetScale = useCallback(() => {
    Animated.spring(scale, { toValue: 1, stiffness: 310, damping: 20, mass: 0.7, useNativeDriver: false }).start();
  }, [scale]);
  const fadeAfterIdle = useCallback(() => {
    if (idleOpacity === 1 || hidden) return;
    // Keep the same driver as the drag transform on this view.
    Animated.timing(opacity, {
      toValue: idleOpacity, delay: 3000, duration: 300, isInteraction: false, useNativeDriver: false,
    }).start();
  }, [idleOpacity, hidden, opacity]);
  useEffect(() => {
    opacity.setValue(1);
    fadeAfterIdle();
    return () => opacity.stopAnimation();
  }, [fadeAfterIdle, opacity]);

  const miniTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stopMinimize = useCallback(() => {
    clearTimeout(miniTimer.current);
    miniTimer.current = undefined;
  }, []);
  const scheduleMinimize = useCallback(() => {
    stopMinimize();
    if (onMinimize && !hidden) miniTimer.current = setTimeout(onMinimize, MINI_DELAY_MS);
  }, [onMinimize, hidden, stopMinimize]);
  useEffect(() => {
    scheduleMinimize();
    return stopMinimize;
  }, [scheduleMinimize, stopMinimize]);
  const endTouch = () => { fadeAfterIdle(); scheduleMinimize(); };

  const dock = useRef(DEFAULT_PLACEMENT);
  const origin = useRef({ x: 0, y: 0 });
  const dragging = useRef(false);
  const suppressUntil = useRef(0);
  const width = Math.max(0, bounds.width - size.width);
  const height = Math.max(0, bounds.height - size.height);
  const insetX = Math.min(collapsed ? COLLAPSED_INSET : WATCH_CAPSULE_INSET, width / 2);
  const insetY = Math.min(WATCH_CAPSULE_BOTTOM_INSET, height / 2);
  const layout = { minX: insetX, maxX: width - insetX, minY: insetY, maxY: height - insetY, width, onPlace, collapsed };
  const geometry = useRef(layout);
  geometry.current = layout;
  const clamp = (dx: number, dy: number) => {
    const g = geometry.current;
    const margin = g.onPlace ? Math.min(COLLAPSED_INSET, g.minX) : g.minX;
    return { x: Math.min(g.width - margin, Math.max(margin, origin.current.x + dx)),
      y: Math.min(g.maxY, Math.max(g.minY, origin.current.y + dy)) };
  };
  const moveDrag = (dx: number, dy: number) => {
    if (!dragging.current) return;
    const next = clamp(dx, dy);
    const g = geometry.current;
    if (g.onPlace && !g.collapsed && g.width > SNAP_DISTANCE * 2) {
      const distance = Math.min(next.x, g.width - next.x);
      scale.setValue(1 - 0.08 * Math.max(0, 1 - distance / WATCH_CAPSULE_INSET));
    }
    pan.setValue(next);
  };
  const finishDrag = (dx: number, dy: number, released: boolean) => {
    if (!dragging.current) return;
    dragging.current = false;
    suppressUntil.current = Date.now() + 150;
    resetScale();
    if (!released) {
      pan.setValue(origin.current);
      return;
    }
    const g = geometry.current, next = clamp(dx, dy);
    const right = next.x >= g.width / 2;
    const edge = right ? 1 : 0;
    const y = g.maxY > g.minY ? (next.y - g.minY) / (g.maxY - g.minY) : 1;
    // Only the room controls can float freely. Entry and invite still snap.
    const nearEdge = Math.min(next.x, g.width - next.x) <= (g.collapsed ? UNDOCK_DISTANCE : SNAP_DISTANCE);
    const fold = Boolean(g.onPlace && nearEdge && (g.collapsed || g.width > SNAP_DISTANCE * 2));
    const x = g.onPlace && !fold && g.maxX > g.minX
      ? Math.max(0, Math.min(1, (next.x - g.minX) / (g.maxX - g.minX))) : edge;
    const target = { x, y, collapsed: fold };
    if (g.onPlace) g.onPlace(target);
    else dock.current = target;
    if (!g.onPlace || g.collapsed !== fold) haptics.selection();
    Animated.spring(pan, { toValue: { x: g.minX + x * (g.maxX - g.minX), y: next.y },
      damping: 24, stiffness: 260, mass: 0.8, useNativeDriver: false }).start();
  };
  // Geometry is read from refs so one responder stays valid while the viewport
  // resizes or voice controls appear. Only movement captures a button's touch.
  const responder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponderCapture: (_event, gesture) => Math.abs(gesture.dx) > 6 || Math.abs(gesture.dy) > 6,
    onPanResponderGrant: () => { dragging.current = true; pan.stopAnimation(value => { origin.current = value; }); },
    onPanResponderMove: (_event, gesture) => moveDrag(gesture.dx, gesture.dy),
    onPanResponderRelease: (_event, gesture) => finishDrag(gesture.dx, gesture.dy, true),
    onPanResponderTerminate: (_event, gesture) => finishDrag(gesture.dx, gesture.dy, false),
  })).current;
  useLayoutEffect(() => {
    pan.stopAnimation();
    if (dragging.current) scale.setValue(1);
    dragging.current = false;
    const g = geometry.current;
    const target = placement ?? dock.current;
    pan.setValue({ x: g.minX + target.x * (g.maxX - g.minX),
      y: g.minY + target.y * (g.maxY - g.minY) });
  }, [width, height, insetX, placement, pan, scale]);
  const visible = !hidden && bounds.width > 0 && size.width > 0 && size.mode === mode;
  const press = (action: () => void) => { if (!dragging.current && Date.now() >= suppressUntil.current) action(); };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={hidden ? 'none' : 'box-none'} testID="观看浮层范围"
      accessibilityElementsHidden={hidden} importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      onLayout={event => { const { width, height } = event.nativeEvent.layout; setBounds({ width, height }); }}>
      <Animated.View {...responder.panHandlers} testID="可拖动观看控件"
        onTouchStart={() => { stopMinimize(); opacity.setValue(1); }}
        onTouchEnd={endTouch}
        onTouchCancel={endTouch}
        onLayout={event => {
          const { width, height } = event.nativeEvent.layout;
          if (size.mode !== mode && size.width) {
            scale.setValue(0.9);
            resetScale();
          }
          setSize({ width, height, mode });
        }}
        style={[style, styles.floating, { opacity: visible ? opacity : 0, transform: [...pan.getTranslateTransform(), { scale }] }]}>
        {children(press)}
      </Animated.View>
    </View>
  );
}

export function WatchSessionControls({ members, myUserId, previewRoomId, onInvite, onOpenChat, unreadCount = 0, roomConnected, floating, hidden = false, voiceNeedsLogin = false, onRequireVoiceLogin }: {
  members: readonly MemberPresence[];
  previewRoomId?: string;
  myUserId: string;
  onInvite: () => void;
  onOpenChat: () => void;
  roomConnected: boolean;
  floating: boolean;
  unreadCount?: number;
  hidden?: boolean;
  voiceNeedsLogin?: boolean;
  onRequireVoiceLogin?: () => void;
}) {
  const { voiceStatus, voiceRoomState, isMuted, stats, remoteAudioPeerIds, toggleMute, requestVoice, acceptVoice, cancelVoice } = useVoice();
  const [savedPlacement, setSavedPlacement] = useState<Placement | null>(null);
  const [mini, setMini] = useState(false);
  const minimize = useCallback(() => setMini(true), []);
  const placement = savedPlacement ?? DEFAULT_PLACEMENT;
  useEffect(() => {
    if (!floating) return;
    let active = true;
    void AsyncStorage.getItem(COLLAPSED_KEY).then(value => {
      const restored = readPlacement(value);
      if (active && value) setSavedPlacement(current => current ?? restored);
    }).catch(() => {});
    return () => { active = false; };
  }, [floating]);
  const rememberPlacement = (next: Placement) => {
    if (placement.collapsed && !next.collapsed) minimize();
    setSavedPlacement(next);
    void AsyncStorage.setItem(COLLAPSED_KEY, JSON.stringify(next)).catch(() => {});
  };
  const voiceConnected = voiceStatus === 'connected';
  const voiceReconnecting = voiceStatus === 'reconnecting';
  const voiceConnecting = voiceStatus === 'connecting';
  const audioHandshake = useVoiceHandshake(voiceConnected, voiceRoomState, myUserId, remoteAudioPeerIds);
  const isMemberOffline = (member: MemberPresence) => member.online === false;
  const peers = myUserId ? members.filter(member => member.id !== myUserId) : [];
  const inviting = peers.length === 0;
  const partner = peers.length === 1 ? peers[0] : undefined;
  const partnerOffline = Boolean(partner && isMemberOffline(partner));
  const onlinePeersCount = peers.filter(member => !isMemberOffline(member)).length;
  const allPeersOffline = !inviting && onlinePeersCount === 0;
  const visiblePeers = peers.slice(0, 2);
  const extraPeers = peers.length - visiblePeers.length;
  const isInactiveVoice = voiceStatus === 'idle' || voiceStatus === 'error';
  const isCallingOut = isInactiveVoice && voiceRoomState?.mode === 'ringing' && voiceRoomState.initiatorId === myUserId;
  const isIncomingCall = isInactiveVoice && voiceRoomState?.mode === 'ringing' && voiceRoomState.initiatorId !== myUserId;
  const ringing = isIncomingCall || isCallingOut;
  const canCollapse = floating && !inviting && !ringing;
  const collapsed = canCollapse && placement.collapsed;
  const incoming = useMessagePreview(canCollapse && !hidden && roomConnected ? previewRoomId : undefined);
  const preview = unreadCount > 0 && incoming
    ? (partner || !incoming.sender ? incoming.text : `${incoming.sender}：${incoming.text}`)
    : null;
  useEffect(() => { if (inviting) setMini(false); }, [inviting]);
  const occupiedCount = new Set([
    ...(voiceRoomState?.participants.map(p => p.userId) ?? []),
    ...(voiceRoomState?.pendingConnectIds ?? []),
  ]).size;
  const isVoiceFull = Boolean(
    voiceRoomState?.mode === 'active' &&
      voiceRoomState.maxSeats !== null &&
      occupiedCount >= voiceRoomState.maxSeats &&
      !voiceRoomState.participants.some(p => p.userId === myUserId),
  );
  const isJoinableActive = Boolean(
    isInactiveVoice &&
      voiceRoomState?.mode === 'active' &&
      !voiceRoomState.participants.some(p => p.userId === myUserId) &&
      !isVoiceFull &&
      occupiedCount > 0,
  );
  const showMini = canCollapse && !collapsed && !preview && mini && roomConnected && !voiceConnecting && !voiceReconnecting && !isVoiceFull;
  const voiceParticipantsById = new Map((voiceRoomState?.participants ?? []).map(p => [p.userId, p]));
  const partnerVoice = partner ? voiceParticipantsById.get(partner.id) : undefined;
  const partnerReconnecting = Boolean(partnerVoice?.reconnecting && !partnerOffline);
  const peerSpeaking = (member: MemberPresence) => !isMemberOffline(member) && !voiceParticipantsById.get(member.id)?.reconnecting && roomConnected && voiceConnected && stats.remoteSpeakingByUserId[member.id] === true;
  const speaking = partner ? peerSpeaking(partner) : false;
  const speaker = collapsed || showMini ? peers.find(peerSpeaking) : undefined;
  const avatar = speaker ?? peers.find(peer => !isMemberOffline(peer)) ?? peers[0];
  const label = inviting ? '邀请好友' : partner ? partner.name || '好友' : '房间聊天';
  const status = !roomConnected ? '房间重连中'
    : voiceReconnecting ? '语音重连中'
    : audioHandshake === 'pending_peer' ? '等待对方接入…'
    : audioHandshake === 'syncing_audio' ? '语音对接中…'
    : isCallingOut ? '正在呼叫语音…'
    : isIncomingCall ? '邀请你语音'
    : inviting ? '等 TA 来一起看'
    : partner ? (partnerOffline ? '暂时离线' : partnerReconnecting ? '对方重连中…' : speaking ? '正在说话' : partnerVoice ? (partnerVoice.muted ? '仅收听' : '已连麦') : '和你一起看')
    : allPeersOffline ? '对方暂时离线'
    : onlinePeersCount < peers.length ? `${onlinePeersCount + 1} 人在线`
    : `${members.length} 人在房间`;
  const accessibilityLabel = [label, preview ?? status, !inviting && unreadCount > 0 ? `${unreadCount}条未读消息` : null].filter(Boolean).join('，');
  const inviteDisabled = inviting && !roomConnected;
  const renderAvatar = (member: MemberPresence, index = 0) => (
    <View key={member.id} testID={`watch-avatar-${member.id}`}
      style={[styles.avatarRing, collapsed && styles.compactRing, index > 0 && styles.overlap,
        peerSpeaking(member) && styles.speakingRing,
        (isMemberOffline(member) || voiceParticipantsById.get(member.id)?.reconnecting) && styles.avatarOffline]}>
      <ProfileAvatarView name={member.name} avatar={member.avatar} size={collapsed ? 36 : 30}
        imageUri={avatarImageUrl(member.avatarPath, resolveWebUrl())} />
    </View>
  );
  const content = (press: CapsulePress) => <>
    <Pressable testID={inviting ? 'home-copy-invite' : '观看页聊天入口'}
      accessibilityRole="button" accessibilityLabel={accessibilityLabel}
      accessibilityHint={inviting ? '复制房间邀请' : '打开快捷聊天'}
      accessibilityActions={canCollapse ? [{ name: 'collapse', label: '收起为悬浮头像' }] : undefined}
      onAccessibilityAction={event => {
        if (canCollapse && event.nativeEvent.actionName === 'collapse') {
          rememberPlacement({ ...placement, x: placement.x < 0.5 ? 0 : 1, collapsed: true });
        }
      }}
      accessibilityState={{ disabled: inviteDisabled }} disabled={inviteDisabled} onPress={() => press(inviting ? onInvite : onOpenChat)}
      style={({ pressed }) => [styles.mainAction, showMini && styles.miniAction, inviteDisabled && styles.disabled, pressed && styles.pressed]}>
      {showMini ? (
        <View testID="迷你观看胶囊" accessible={false} importantForAccessibility="no-hide-descendants">
          {renderAvatar(avatar)}
          {unreadCount > 0 && <View testID="观看胶囊未读消息" style={styles.miniDot} />}
        </View>
      ) : <>
        <View style={styles.avatars} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {inviting ? <View style={styles.inviteTile}><UserPlus size={17} color={colors.accentButton.ink} /></View> : visiblePeers.map(renderAvatar)}
          {extraPeers > 0 && <View style={[styles.avatarRing, styles.overlap, styles.extraTile]}>
            <Text style={styles.extraCount} numberOfLines={1}>+{extraPeers}</Text>
          </View>}
        </View>
        <View style={[styles.copy, preview && styles.previewCopy]}>
          <Text numberOfLines={1} style={[styles.label, (partnerOffline || allPeersOffline) && styles.offlineLabel]}>{label}</Text>
          {preview
            ? <Text testID="观看胶囊消息预览" numberOfLines={1} style={styles.previewText}>{preview}</Text>
            : <Text numberOfLines={1} style={[styles.status, (partnerOffline || allPeersOffline) && styles.offlineText, speaking && !audioHandshake && styles.speakingText, (isCallingOut || partnerReconnecting || Boolean(audioHandshake)) && styles.callingText]}>{status}</Text>}
        </View>
        {!inviting && <View style={styles.chatIcon} accessible={false}>
          <MessageCircle size={16} color={APP_ACCENT} />
          {unreadCount > 0 && <View testID="观看胶囊未读消息" style={styles.dot} />}
        </View>}
      </>}
    </Pressable>
    {(voiceConnected || voiceReconnecting) ? (
      <Pressable testID="全局麦克风按钮" accessibilityRole="button"
        accessibilityLabel={
          voiceReconnecting
            ? '语音重连中'
            : isMuted
              ? '麦克风已静音，点击开麦'
              : audioHandshake === 'pending_peer'
                ? '等待对方接入，点击可提前静音'
                : audioHandshake === 'syncing_audio'
                  ? '语音对接中，点击可提前静音'
                  : '麦克风已开启，点击静音'
        }
        accessibilityState={{ disabled: !voiceConnected }} disabled={!voiceConnected} onPress={() => press(toggleMute)}
        style={({ pressed }) => [styles.micAction, showMini && styles.miniMic, pressed && styles.pressed]}>
        {isMuted ? (
          <MicOff size={18} color={colors.watchControls.mutedMic} />
        ) : audioHandshake ? (
          <ActivityIndicator size="small" color={APP_ACCENT} />
        ) : (
          <Mic size={18} color={voiceConnected && stats.isLocalSpeaking ? ROOM_SPEAKING : colors.watchControls.secondary} />
        )}
      </Pressable>
    ) : !inviting && roomConnected && !voiceConnecting && !isVoiceFull ? (
      <Pressable
        testID="观看胶囊语音入口"
        accessibilityRole="button"
        accessibilityLabel={isIncomingCall ? '接听语音邀请' : isCallingOut ? '取消语音呼叫' : isJoinableActive ? '加入房间语音' : voiceNeedsLogin ? '登录后开启语音连麦' : '发起语音连麦'}
        onPress={() => press(() => {
          if (isIncomingCall) void acceptVoice(false);
          else if (isCallingOut) void cancelVoice();
          else if (!isJoinableActive && voiceNeedsLogin && onRequireVoiceLogin) onRequireVoiceLogin();
          else void requestVoice(false);
        })}
        style={({ pressed }) => [styles.micAction, showMini && styles.miniMic, pressed && styles.pressed]}
      >
        {isIncomingCall ? (
          <PhoneIncoming size={17} color={ROOM_SPEAKING} />
        ) : isCallingOut ? (
          <CallingPulseIcon />
        ) : isJoinableActive ? (
          <PhoneCall size={16} color={ROOM_SPEAKING} />
        ) : (
          <Phone size={16} color={colors.watchControls.secondary} style={allPeersOffline ? styles.offlineIcon : undefined} />
        )}
      </Pressable>
    ) : null}
  </>;
  if (!floating) return hidden ? null : <View style={styles.controls} testID="固定观看胶囊">{content(action => action())}</View>;
  const idleOpacity = ringing || speaker || preview ? 1 : collapsed ? 0.65 : 0.55;
  return <FloatingWatchCapsule hidden={hidden} idleOpacity={idleOpacity}
    mode={collapsed ? (preview ? 'bubble' : 'avatar') : showMini ? 'mini' : 'full'}
    placement={inviting ? undefined : placement}
    onPlace={canCollapse ? rememberPlacement : undefined}
    onMinimize={canCollapse && !collapsed && !mini && !preview ? minimize : undefined}
    style={collapsed ? [styles.avatarRow, placement.x > 0.5 && styles.avatarRight] : styles.controls}>
    {collapsed ? press => <>
      <Pressable testID="收起的观看头像" accessibilityRole="button"
        accessibilityLabel={`${accessibilityLabel}${voiceConnected && isMuted ? '，麦克风已静音' : ''}，${unreadCount > 0 ? '打开快捷聊天' : '展开观看控件'}`}
        onPress={() => press(unreadCount > 0 ? onOpenChat : () => rememberPlacement({ ...placement, collapsed: false }))}
        style={({ pressed }) => [styles.compact, pressed && styles.compactPressed]}>
        {speaker && !hidden && <SpeakingHalo />}
        {renderAvatar(avatar)}
        {unreadCount > 0 && <View testID="观看胶囊未读消息" style={styles.compactDot} />}
        {voiceConnected && isMuted && <View testID="观看头像静音提示" style={styles.compactMute}>
          <MicOff size={11} color={colors.watchControls.mutedMic} strokeWidth={2.5} />
        </View>}
      </Pressable>
      {preview && <Pressable testID="观看头像消息气泡" accessibilityRole="button"
        accessibilityLabel={`${preview}，打开快捷聊天`} onPress={() => press(onOpenChat)}
        style={({ pressed }) => [styles.bubble, placement.x > 0.5 ? styles.bubbleRight : styles.bubbleLeft, pressed && styles.pressed]}>
        <Text numberOfLines={1} style={styles.previewText}>{preview}</Text>
      </Pressable>}
    </> : content}
  </FloatingWatchCapsule>;
}

const styles = StyleSheet.create({
  controls: { maxWidth: '100%', flexDirection: 'row', alignItems: 'stretch', overflow: 'hidden',
    backgroundColor: colors.watchControls.surface, borderRadius: 26, borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.watchControls.edge },
  floating: { position: 'absolute', left: 0, top: 0, maxWidth: '100%' },
  miniAction: { width: 44, minHeight: 44, paddingLeft: 5, paddingRight: 5, justifyContent: 'center' },
  miniMic: { minHeight: 44 },
  miniDot: { position: 'absolute', top: -1, right: -1, width: 10, height: 10, borderRadius: 5,
    backgroundColor: APP_ACCENT, borderWidth: 1.5, borderColor: colors.watchControls.surface },
  previewCopy: { maxWidth: 168 },
  previewText: { color: colors.ink, fontSize: 13, lineHeight: 17 },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  avatarRight: { flexDirection: 'row-reverse' },
  bubble: { maxWidth: 184, minHeight: 40, flexShrink: 1, justifyContent: 'center', paddingHorizontal: 13,
    borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.watchControls.edge,
    backgroundColor: colors.watchControls.surface },
  bubbleLeft: { borderBottomLeftRadius: 5 },
  bubbleRight: { borderBottomRightRadius: 5 },
  compact: { width: WATCH_CAPSULE_HEIGHT, height: WATCH_CAPSULE_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  compactPressed: { transform: [{ scale: 0.94 }] },
  compactRing: { width: 40, height: 40, borderRadius: 20 },
  halo: { position: 'absolute', width: 42, height: 42, borderRadius: 21, borderWidth: 2, borderColor: ROOM_SPEAKING },
  compactDot: { position: 'absolute', top: 4, right: 4, width: 11, height: 11, borderRadius: 6,
    backgroundColor: APP_ACCENT, borderWidth: 1.5, borderColor: colors.watchControls.surface },
  compactMute: { position: 'absolute', bottom: 1, right: 1, width: 18, height: 18, borderRadius: 9,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.watchControls.surface },
  mainAction: { minHeight: WATCH_CAPSULE_HEIGHT, flexShrink: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingTop: 4, paddingBottom: 4, paddingLeft: 6, paddingRight: 12 },
  pressed: { backgroundColor: colors.watchControls.pressed },
  disabled: { opacity: 0.6 },
  avatars: { flexDirection: 'row', alignItems: 'center' },
  avatarRing: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.watchControls.surface, borderWidth: 1, borderColor: colors.watchControls.edge },
  overlap: { marginLeft: -8 },
  speakingRing: { borderWidth: 2, borderColor: ROOM_SPEAKING },
  avatarOffline: { opacity: 0.45 },
  extraTile: { backgroundColor: colors.watchControls.accentSurface },
  extraCount: { color: APP_ACCENT, fontSize: 11, fontWeight: '600' },
  inviteTile: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center',
    backgroundColor: APP_ACCENT },
  copy: { gap: 1, minWidth: 0, maxWidth: 120, flexShrink: 1 },
  label: { color: colors.ink, fontWeight: '700', fontSize: 13 },
  offlineLabel: { opacity: 0.7 },
  status: { color: colors.watchControls.secondary, fontSize: 11 },
  offlineText: { opacity: 0.72 },
  offlineIcon: { opacity: 0.45 },
  speakingText: { color: ROOM_SPEAKING },
  callingText: { color: '#FDBA74' },
  callingIconWrap: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center' },
  callingRipple: { position: 'absolute', width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: APP_ACCENT },
  chatIcon: { position: 'relative' },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: APP_ACCENT, position: 'absolute', right: -3, top: -2 },
  micAction: { width: 44, minHeight: WATCH_CAPSULE_HEIGHT, alignItems: 'center', justifyContent: 'center',
    borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.line },
});
