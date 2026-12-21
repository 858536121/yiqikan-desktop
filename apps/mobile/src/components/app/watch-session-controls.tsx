import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, PanResponder, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { MessageCircle, Mic, MicOff, Phone, PhoneCall, PhoneIncoming, PhoneOutgoing, UserPlus } from 'lucide-react-native';
import type { MemberPresence } from '@yiqikan/shared';
import { APP_ACCENT, ROOM_SPEAKING, appControlColors as colors } from '../../theme/colors';
import { haptics } from '../../services/haptics';
import { useVoice } from '../../services/voice-service';
import { useVoiceHandshake } from '../../services/use-voice-handshake';
import { resolveWebUrl } from '../../services/environment';
import { avatarImageUrl } from '../../utils/profile-avatar';
import { ProfileAvatarView } from './profile-ui';

export const WATCH_CAPSULE_INSET = 24;
export const WATCH_CAPSULE_BOTTOM_INSET = 12;
export const WATCH_CAPSULE_HEIGHT = 48;

type CapsulePress = (action: () => void) => void;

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

export function FloatingWatchCapsule({ children, hidden = false, style }: {
  children: (press: CapsulePress) => React.ReactNode;
  hidden?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const [size, setSize] = useState({ width: 0, height: 0 });
  const pan = useRef(new Animated.ValueXY()).current;
  const placement = useRef({ edge: 'right' as 'left' | 'right', ratio: 1 });
  const origin = useRef({ x: 0, y: 0 });
  const dragging = useRef(false);
  const suppressUntil = useRef(0);
  const geometry = useRef({ minX: 0, maxX: 0, minY: 0, maxY: 0 });
  const insetX = Math.min(WATCH_CAPSULE_INSET, Math.max(0, (bounds.width - size.width) / 2));
  const insetY = Math.min(WATCH_CAPSULE_BOTTOM_INSET, Math.max(0, (bounds.height - size.height) / 2));
  geometry.current = { minX: insetX, maxX: Math.max(insetX, bounds.width - size.width - insetX),
    minY: insetY, maxY: Math.max(insetY, bounds.height - size.height - insetY) };
  const clamp = (dx: number, dy: number) => {
    const g = geometry.current;
    return { x: Math.min(g.maxX, Math.max(g.minX, origin.current.x + dx)),
      y: Math.min(g.maxY, Math.max(g.minY, origin.current.y + dy)) };
  };
  const finishDrag = (dx: number, dy: number) => {
    const g = geometry.current, next = clamp(dx, dy);
    const edge = next.x < (g.minX + g.maxX) / 2 ? 'left' : 'right';
    placement.current = { edge, ratio: g.maxY > g.minY ? (next.y - g.minY) / (g.maxY - g.minY) : 1 };
    dragging.current = false;
    suppressUntil.current = Date.now() + 150;
    haptics.selection();
    Animated.spring(pan, { toValue: { x: edge === 'left' ? g.minX : g.maxX, y: next.y },
      damping: 24, stiffness: 260, mass: 0.8, useNativeDriver: false }).start();
  };
  // Geometry is read from refs so one responder stays valid while the viewport
  // resizes or voice controls appear. Only movement captures a button's touch.
  const responder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponderCapture: (_event, gesture) => Math.abs(gesture.dx) > 6 || Math.abs(gesture.dy) > 6,
    onPanResponderGrant: () => { dragging.current = true; pan.stopAnimation(value => { origin.current = value; }); },
    onPanResponderMove: (_event, gesture) => pan.setValue(clamp(gesture.dx, gesture.dy)),
    onPanResponderRelease: (_event, gesture) => finishDrag(gesture.dx, gesture.dy),
    onPanResponderTerminate: (_event, gesture) => finishDrag(gesture.dx, gesture.dy),
  })).current;
  useEffect(() => {
    pan.stopAnimation();
    dragging.current = false;
    const g = geometry.current;
    pan.setValue({ x: placement.current.edge === 'left' ? g.minX : g.maxX,
      y: g.minY + placement.current.ratio * (g.maxY - g.minY) });
  }, [bounds.width, bounds.height, size.width, size.height, pan]);
  const press = (action: () => void) => { if (!dragging.current && Date.now() >= suppressUntil.current) action(); };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={hidden ? 'none' : 'box-none'} testID="观看浮层范围"
      accessibilityElementsHidden={hidden} importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      onLayout={event => { const { width, height } = event.nativeEvent.layout; setBounds({ width, height }); }}>
      <Animated.View {...responder.panHandlers} testID="可拖动观看控件"
        onLayout={event => { const { width, height } = event.nativeEvent.layout; setSize({ width, height }); }}
        style={[style, styles.floating, { opacity: hidden || !bounds.width || !size.width ? 0 : 1, transform: pan.getTranslateTransform() }]}>
        {children(press)}
      </Animated.View>
    </View>
  );
}

export function WatchSessionControls({ members, myUserId, onInvite, onOpenChat, unreadCount = 0, roomConnected, floating, hidden = false, voiceNeedsLogin = false, onRequireVoiceLogin }: {
  members: readonly MemberPresence[];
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
  const voiceParticipantsById = new Map((voiceRoomState?.participants ?? []).map(p => [p.userId, p]));
  const partnerVoice = partner ? voiceParticipantsById.get(partner.id) : undefined;
  const partnerReconnecting = Boolean(partnerVoice?.reconnecting && !partnerOffline);
  const peerSpeaking = (member: MemberPresence) => !isMemberOffline(member) && !voiceParticipantsById.get(member.id)?.reconnecting && roomConnected && voiceConnected && stats.remoteSpeakingByUserId[member.id] === true;
  const speaking = partner ? peerSpeaking(partner) : false;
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
  const accessibilityLabel = [label, status, !inviting && unreadCount > 0 ? `${unreadCount}条未读消息` : null].filter(Boolean).join('，');
  const inviteDisabled = inviting && !roomConnected;
  const content = (press: CapsulePress) => <>
    <Pressable testID={inviting ? 'home-copy-invite' : '观看页聊天入口'}
      accessibilityRole="button" accessibilityLabel={accessibilityLabel}
      accessibilityHint={inviting ? '复制房间邀请' : '打开快捷聊天'}
      accessibilityState={{ disabled: inviteDisabled }} disabled={inviteDisabled} onPress={() => press(inviting ? onInvite : onOpenChat)}
      style={({ pressed }) => [styles.mainAction, inviteDisabled && styles.disabled, pressed && styles.pressed]}>
      <View style={styles.avatars} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {inviting ? <View style={styles.inviteTile}><UserPlus size={17} color={colors.accentButton.ink} /></View> : visiblePeers.map((member, index) => (
          <View key={member.id} testID={`watch-avatar-${member.id}`}
            style={[styles.avatarRing, index > 0 && styles.overlap, peerSpeaking(member) && styles.speakingRing, (isMemberOffline(member) || voiceParticipantsById.get(member.id)?.reconnecting) && styles.avatarOffline]}>
            <ProfileAvatarView name={member.name} avatar={member.avatar} size={30}
              imageUri={avatarImageUrl(member.avatarPath, resolveWebUrl())} />
          </View>
        ))}
        {extraPeers > 0 && <View style={[styles.avatarRing, styles.overlap, styles.extraTile]}>
          <Text style={styles.extraCount} numberOfLines={1}>+{extraPeers}</Text>
        </View>}
      </View>
      <View style={styles.copy}>
        <Text numberOfLines={1} style={[styles.label, (partnerOffline || allPeersOffline) && styles.offlineLabel]}>{label}</Text>
        <Text numberOfLines={1} style={[styles.status, (partnerOffline || allPeersOffline) && styles.offlineText, speaking && !audioHandshake && styles.speakingText, (isCallingOut || partnerReconnecting || Boolean(audioHandshake)) && styles.callingText]}>{status}</Text>
      </View>
      {!inviting && <View style={styles.chatIcon} accessible={false}>
        <MessageCircle size={16} color={APP_ACCENT} />
        {unreadCount > 0 && <View testID="观看胶囊未读消息" style={styles.dot} />}
      </View>}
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
        style={({ pressed }) => [styles.micAction, pressed && styles.pressed]}>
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
        style={({ pressed }) => [styles.micAction, pressed && styles.pressed]}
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
  return <FloatingWatchCapsule hidden={hidden} style={styles.controls}>{content}</FloatingWatchCapsule>;
}

const styles = StyleSheet.create({
  controls: { maxWidth: '100%', flexDirection: 'row', alignItems: 'stretch', overflow: 'hidden',
    backgroundColor: colors.watchControls.surface, borderRadius: 26, borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.watchControls.edge },
  floating: { position: 'absolute', left: 0, top: 0, maxWidth: '100%' },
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
