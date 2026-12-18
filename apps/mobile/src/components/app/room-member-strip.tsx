import React, { memo, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { ChevronDown, ChevronUp, Crown, Gem, Heart, MicOff, Plus, Users } from 'lucide-react-native';
import type { PartnerRelationType, RoomState } from '@yiqikan/shared';
import { usePartnerStore } from '../../services/partner';
import { RelationEmblemSvg } from '../icons/PartnerArtworkIcons';
import { useVoice } from '../../services/voice-service';
import { avatarImageUrl } from '../../utils/profile-avatar';
import { resolveWebUrl } from '../../services/environment';
import { ProfileAvatarView } from './profile-ui';
import { APP_ACCENT, APP_BACKGROUND, ROOM_SPEAKING, roomStageColors, vipColors } from '../../theme/colors';

type Member = RoomState['members'][number];
type DuoBridgeState = 'waiting' | 'connected' | 'voice' | 'offline';

const STRIP_PADDING_TOP = 14;
const BRIDGE_HEIGHT = 28;

export function RoomMemberToggle({ room, expanded, onPress }: {
  room: RoomState; expanded: boolean; onPress: () => void;
}) {
  const count = room.members.length;
  const Chevron = expanded ? ChevronUp : ChevronDown;
  return <TouchableOpacity testID="room-members-toggle" accessibilityRole="button" accessibilityState={{ expanded }}
    accessibilityLabel={`${count} 人，${expanded ? '收起' : '展开'}成员`} style={styles.toggle} onPress={onPress} activeOpacity={0.7}>
    {!expanded && <View style={styles.summaryAvatars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {room.members.slice(0, 2).map((member, index) => <View key={member.id} style={[styles.summaryAvatar, index > 0 && styles.overlap, member.online === false && styles.avatarOffline]}>
        <ProfileAvatarView name={member.name} avatar={member.avatar} size={19}
          imageUri={avatarImageUrl(member.avatarPath, resolveWebUrl())} />
      </View>)}
    </View>}
    <Text style={styles.count}>{count} 人</Text><Chevron size={14} color="#a0a4b0" />
  </TouchableOpacity>;
}

const DuoHeartBridge = memo(function DuoHeartBridge({ state, vip, active, reduceMotion, width, top, relationType }: {
  state: DuoBridgeState; vip: boolean; active: boolean; reduceMotion: boolean; width: number; top: number; relationType?: PartnerRelationType | null;
}) {
  const beat = useRef(new Animated.Value(0)).current;
  const animateBeat = state === 'voice' && active && !reduceMotion;
  useEffect(() => {
    beat.setValue(0);
    if (!animateBeat) return;
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(beat, { toValue: 1, duration: 520, useNativeDriver: true, isInteraction: false }),
      Animated.timing(beat, { toValue: 0, duration: 680, useNativeDriver: true, isInteraction: false }),
    ]));
    animation.start();
    return () => { animation.stop(); beat.setValue(0); };
  }, [animateBeat, beat]);

  const isLive = state === 'connected' || state === 'voice';
  const isOffline = state === 'offline';
  const lineColor = isOffline
    ? roomStageColors.heartLineOffline
    : vip
      ? (isLive ? roomStageColors.heartLineVipLive : roomStageColors.heartLineVipWaiting)
      : (isLive ? roomStageColors.heartLineLive : roomStageColors.heartLineWaiting);
  const heartColor = isOffline
    ? roomStageColors.heartIconOffline
    : vip
      ? (isLive ? roomStageColors.heartIconVipLive : vipColors.goldStrong)
      : (isLive ? roomStageColors.heartIconLive : roomStageColors.heartIconWaiting);
  const badgeStyle = [
    styles.heartBadge,
    vip ? styles.heartBadgeVip : styles.heartBadgeNormal,
    isLive && (vip ? styles.heartBadgeVipLive : styles.heartBadgeLive),
    isOffline && styles.heartBadgeOffline,
  ];

  const renderArm = (side: 'left' | 'right') => {
    if (!isLive) {
      return <View style={styles.dashArm}>
        {[0, 1, 2].map(index => (
          <View key={index} style={[styles.dashDot, { backgroundColor: lineColor, opacity: index === 1 ? 0.9 : 0.65 }]} />
        ))}
      </View>;
    }
    const outer = <View style={[styles.solidSegmentOuter, { backgroundColor: lineColor }]} />;
    const inner = <View style={[styles.solidSegmentInner, { backgroundColor: lineColor }]} />;
    return <View style={styles.solidArm}>
      {side === 'left' ? <>{outer}{inner}</> : <>{inner}{outer}</>}
    </View>;
  };

  return (
    <View
      testID="room-duo-heart-bridge"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.duoBridgeLayer, { top }]}
    >
      <View style={[styles.duoBridgeRow, { width }]}>
        {renderArm('left')}
        <View style={styles.heartWrap}>
          {isLive && (
            <Animated.View style={[
              styles.heartGlow,
              vip ? styles.heartGlowVip : styles.heartGlowNormal,
              animateBeat && {
                opacity: beat.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.8] }),
                transform: [{ scale: beat.interpolate({ inputRange: [0, 1], outputRange: [1, 1.22] }) }],
              },
            ]} />
          )}
          <Animated.View style={[
            badgeStyle,
            animateBeat && { transform: [{ scale: beat.interpolate({ inputRange: [0, 1], outputRange: [1, 1.1] }) }] },
          ]}>
            {relationType ? (
              <RelationEmblemSvg type={relationType} size={14} active={!isOffline} />
            ) : (
              <Heart
                size={12}
                color={heartColor}
                fill={isLive ? heartColor : 'transparent'}
                strokeWidth={2.1}
              />
            )}
          </Animated.View>
        </View>
        {renderArm('right')}
      </View>
    </View>
  );
});

const MemberPortrait = memo(function MemberPortrait({ member, me, host, vip, shared, speaking, muted, connected, reconnecting = false, offline, size, width, reduceMotion, onManage }: {
  member: Member; me: boolean; host: boolean; speaking: boolean; muted: boolean; connected: boolean; reconnecting?: boolean; offline: boolean;
  size: number; width: number; reduceMotion: boolean; onManage: () => void; vip: boolean; shared: boolean;
}) {
  const pulse = useRef(new Animated.Value(0)).current;
  const showSpeaking = speaking && !offline && !reconnecting;
  useEffect(() => {
    pulse.setValue(0);
    if (!showSpeaking || reduceMotion) return;
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 600, useNativeDriver: true, isInteraction: false }),
      Animated.timing(pulse, { toValue: 0, duration: 600, useNativeDriver: true, isInteraction: false }),
    ]));
    animation.start();
    return () => { animation.stop(); pulse.setValue(0); };
  }, [showSpeaking, reduceMotion, pulse]);
  const presence = offline ? '暂时离线' : reconnecting ? '重连中…' : showSpeaking ? '正在讲话' : connected && muted ? '仅收听' : connected ? '已连麦' : host ? '房主' : '在房间';
  const status = me ? `我 · ${presence}` : presence;
  const content = <>
    <View style={styles.portrait}>
      {showSpeaking && <Animated.View pointerEvents="none" style={[styles.halo, {
        width: size + 16, height: size + 16, borderRadius: (size + 16) / 2,
        opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.75] }),
        transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.1] }) }],
      }]} />}
      <View
        testID={`room-presence-ring-${member.id}`}
        style={[
          styles.avatarRing,
          vip && styles.vipAvatarRing,
          !vip && shared && styles.sharedAvatarRing,
          showSpeaking && styles.speakingRing,
          (offline || reconnecting) && styles.avatarOffline,
        ]}
      >
        <ProfileAvatarView name={member.name} avatar={member.avatar} size={size}
          imageUri={avatarImageUrl(member.avatarPath, resolveWebUrl())} />
      </View>
      {host && (
        <View style={[styles.hostBadge, vip && styles.vipCornerBadge, offline && styles.avatarOffline]}>
          <Crown size={11} color={vip ? vipColors.goldStrong : APP_ACCENT} />
        </View>
      )}
      {!host && vip && (
        <View style={[styles.hostBadge, styles.vipCornerBadge, offline && styles.avatarOffline]}>
          <Gem size={10} color={vipColors.goldStrong} />
        </View>
      )}
      {!offline && connected && muted && <View style={styles.muteBadge}><MicOff size={11} color="#fda4af" /></View>}
    </View>
    <Text style={[styles.name, vip && styles.vipName, offline && styles.offlineName]} numberOfLines={1}>{member.name}</Text>
    <View style={styles.statusRow}>
      <Text style={[styles.status, showSpeaking && styles.speakingText, offline && styles.offlineStatus]} numberOfLines={2}>{status}</Text>
      {vip && (
        <View testID={`room-member-vip-${member.id}`} style={styles.vipMiniTag}>
          <Text style={styles.vipMiniTagText}>VIP</Text>
        </View>
      )}
      {!vip && shared && (
        <View testID={`room-member-shared-${member.id}`} style={styles.sharedMiniTag}>
          <Text style={styles.sharedMiniTagText}>共享不限时</Text>
        </View>
      )}
    </View>
  </>;
  const label = `${member.name}，${me ? '我，' : ''}${host ? '房主，' : ''}${vip ? 'VIP，' : ''}${!vip && shared ? '共享不限时，' : ''}${status}`;
  return me ? <View testID={`room-presence-${member.id}`} style={[styles.member, { width }]} accessible accessibilityLabel={label}>{content}</View>
    : <TouchableOpacity testID={`room-presence-${member.id}`} style={[styles.member, { width }]} accessibilityRole="button"
      accessibilityLabel={`${label}，查看成员与设置`} onPress={onManage} activeOpacity={0.75}>{content}</TouchableOpacity>;
});

export function RoomMemberStrip({ room, myUserId, active, onInvite, onManage, vipMemberIds, hostVip = false, sharedMemberId = null }: {
  room: RoomState; myUserId: string; active: boolean; onInvite: () => void; onManage: () => void;
  vipMemberIds?: string[];
  hostVip?: boolean;
  sharedMemberId?: string | null;
}) {
  const { width, fontScale } = useWindowDimensions();
  const [contentWidth, setContentWidth] = useState(width);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const { voiceStatus, voiceRoomState, isMuted, stats } = useVoice();
  const partnerRelation = usePartnerStore(state => state.status?.relation ?? null);
  const voiceParticipantsById = new Map((voiceRoomState?.participants ?? []).map(p => [p.userId, p]));
  useEffect(() => {
    let current = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (current) setReduceMotion(value); }).catch(() => {});
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    const appState = AppState.addEventListener('change', value => setForeground(value === 'active'));
    return () => { current = false; motion.remove(); appState.remove(); };
  }, []);
  // Preserve room order while keeping yourself first; speech never reorders people.
  const ordered = [...room.members.filter(member => member.id === myUserId), ...room.members.filter(member => member.id !== myUserId)];
  const solo = ordered.length === 1;
  const overflow = ordered.length > 5;
  const visible = ordered.slice(0, overflow ? 4 : 5);
  const available = Math.max(0, contentWidth - 32);
  const slots = solo ? 2 : overflow ? 5 : visible.length;
  const columns = Math.max(1, Math.min(slots, 5, Math.floor(available / (64 * Math.max(1, fontScale)))));
  const small = ordered.length > 2;
  const showDuoBridge = !small && columns >= 2;
  const duoGap = showDuoBridge ? Math.min(34, Math.max(16, Math.round(available * 0.1))) : 0;
  const itemWidth = small
    ? available / columns
    : showDuoBridge
      ? Math.min(108, (available - duoGap) / 2)
      : Math.min(104, available);
  const size = ordered.length >= 5 ? 36 : small ? 40 : 48;
  const connected = voiceStatus === 'connected';
  const canShowSpeech = active && foreground && connected;

  const peer = ordered[1];
  const peerOffline = Boolean(peer && peer.online === false);
  const bothVoice = Boolean(peer && !peerOffline && connected && voiceParticipantsById.has(peer.id));
  const bridgeState: DuoBridgeState = solo ? 'waiting' : peerOffline ? 'offline' : bothVoice ? 'voice' : 'connected';
  const bridgeWidth = Math.max(50, Math.min(76, Math.round(itemWidth + duoGap - (size + 12))));
  const bridgeTop = STRIP_PADDING_TOP + Math.round(((size + 6) - BRIDGE_HEIGHT) / 2);

  return <ScrollView testID="房间常驻成员" style={styles.container} contentContainerStyle={[styles.members, showDuoBridge && { columnGap: duoGap }]}
    onLayout={event => setContentWidth(event.nativeEvent.layout.width)}>
    {visible.map(member => {
      const isMe = member.id === myUserId;
      const isOffline = !isMe && member.online === false;
      const peerVoice = voiceParticipantsById.get(member.id);
      const memberReconnecting = isMe ? voiceStatus === 'reconnecting' : Boolean(peerVoice?.reconnecting);
      const memberConnected = isMe ? (connected || voiceStatus === 'reconnecting') : Boolean(peerVoice);
      const memberMuted = isMe ? (memberConnected && isMuted) : Boolean(peerVoice?.muted);
      const memberSpeaking = canShowSpeech && !isOffline && !memberReconnecting && (isMe ? !isMuted && stats.isLocalSpeaking : !memberMuted && stats.remoteSpeakingByUserId[member.id] === true);
      const isVip = vipMemberIds?.includes(member.id) === true;
      const isShared = Boolean(sharedMemberId && sharedMemberId === member.id);
      return <MemberPortrait key={member.id} member={member} width={itemWidth} size={size}
        me={isMe} host={member.id === room.hostId} vip={isVip} shared={isShared} reduceMotion={reduceMotion}
        connected={memberConnected} reconnecting={memberReconnecting} muted={memberMuted} offline={isOffline}
        speaking={memberSpeaking}
        onManage={onManage} />;
    })}
    {solo && <TouchableOpacity testID="room-presence-invite" accessibilityRole="button" accessibilityLabel={partnerRelation ? `等待 ${partnerRelation.partner.nickname} 进房，点击也可复制邀请` : hostVip ? '邀请 TA 共享不限时一起看' : '邀请 TA 一起看'}
      style={[styles.member, { width: itemWidth }]} onPress={onInvite} activeOpacity={0.75}>
      {partnerRelation ? (
        <View style={[
          styles.avatarRing,
          hostVip && styles.vipAvatarRing,
          { width: size + 6, height: size + 6, borderRadius: (size + 6) / 2, opacity: 0.72 },
        ]}>
          <ProfileAvatarView
            name={partnerRelation.partner.nickname}
            avatar={partnerRelation.partner.avatar as any}
            size={size}
            imageUri={avatarImageUrl(partnerRelation.partner.avatarPath, resolveWebUrl())}
          />
        </View>
      ) : (
        <View style={[
          styles.inviteAvatar,
          hostVip ? styles.inviteAvatarVip : styles.inviteAvatarPrimary,
          { width: size + 6, height: size + 6, borderRadius: (size + 6) / 2 },
        ]}>
          <Plus size={24} color={hostVip ? vipColors.goldStrong : APP_ACCENT} />
        </View>
      )}
      <Text style={[styles.name, hostVip ? styles.inviteNameVip : styles.inviteName]} numberOfLines={1}>
        {partnerRelation ? `等 ${partnerRelation.partner.nickname}` : '邀请 TA'}
      </Text>
      <Text style={[styles.status, hostVip && styles.inviteStatusVip]} numberOfLines={1}>
        {partnerRelation ? 'TA 打开即可一键进房' : hostVip ? '共享不限时席位' : '等 TA 来一起看'}
      </Text>
    </TouchableOpacity>}
    {overflow && <TouchableOpacity testID="room-presence-all" accessibilityRole="button" accessibilityLabel={`查看全部 ${ordered.length} 位成员`}
      style={[styles.member, { width: itemWidth }]} onPress={onManage} activeOpacity={0.75}>
      <View style={[styles.inviteAvatar, { width: size + 6, height: size + 6, borderRadius: (size + 6) / 2 }]}><Users size={21} color="#a0a4b0" /></View>
      <Text style={styles.name}>全部 {ordered.length} 人</Text><Text style={styles.status}>查看成员</Text>
    </TouchableOpacity>}
    {showDuoBridge && (
      <DuoHeartBridge
        state={bridgeState}
        vip={hostVip}
        active={active && foreground}
        reduceMotion={reduceMotion}
        width={bridgeWidth}
        top={bridgeTop}
        relationType={partnerRelation && (!peer || peer.id === partnerRelation.partner.accountId) ? partnerRelation.relationType : null}
      />
    )}
  </ScrollView>;
}

const styles = StyleSheet.create({
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingHorizontal: 2 },
  count: { color: '#a0a4b0', fontSize: 12 },
  summaryAvatars: { flexDirection: 'row', alignItems: 'center' },
  summaryAvatar: { borderWidth: 1, borderColor: APP_BACKGROUND, borderRadius: 12 },
  overlap: { marginLeft: -4 },
  container: { flexGrow: 0, flexShrink: 1, maxHeight: 250 },
  members: { position: 'relative', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'flex-start', paddingHorizontal: 16, paddingTop: STRIP_PADDING_TOP, paddingBottom: 12, rowGap: 12 },
  member: { minHeight: 80, alignItems: 'center', gap: 4, paddingHorizontal: 3 },
  portrait: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  avatarRing: { padding: 1.5, borderWidth: 1.5, borderColor: '#424550', borderRadius: 40 },
  vipAvatarRing: { borderColor: vipColors.goldRing, backgroundColor: vipColors.goldHalo },
  sharedAvatarRing: { borderColor: vipColors.sharedRing },
  speakingRing: { borderColor: ROOM_SPEAKING },
  avatarOffline: { opacity: 0.42 },
  halo: { position: 'absolute', backgroundColor: 'rgba(117,223,168,0.13)', borderWidth: 1, borderColor: 'rgba(117,223,168,0.35)' },
  name: { color: '#e5e7eb', fontSize: 13, lineHeight: 18, textAlign: 'center' },
  vipName: { color: '#FFF4E8', fontWeight: '500' },
  offlineName: { opacity: 0.6 },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 4 },
  status: { color: '#a0a4b0', fontSize: 11, lineHeight: 16, textAlign: 'center' },
  offlineStatus: { opacity: 0.72 },
  speakingText: { color: ROOM_SPEAKING },
  vipMiniTag: { paddingHorizontal: 5, paddingVertical: 1, borderRadius: 999, backgroundColor: vipColors.miniTagBg, borderWidth: 1, borderColor: vipColors.miniTagBorder },
  vipMiniTagText: { color: vipColors.gold, fontSize: 9.5, lineHeight: 12, fontWeight: '700', letterSpacing: 0.3 },
  sharedMiniTag: { paddingHorizontal: 5, paddingVertical: 1, borderRadius: 999, backgroundColor: vipColors.sharedBg, borderWidth: 1, borderColor: vipColors.sharedBorder },
  sharedMiniTagText: { color: vipColors.gold, fontSize: 9.5, lineHeight: 12, fontWeight: '600' },
  hostBadge: { position: 'absolute', bottom: -1, right: -1, width: 19, height: 19, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#22252e', borderWidth: 2, borderColor: roomStageColors.surface },
  vipCornerBadge: { backgroundColor: vipColors.hostBadgeBg, borderColor: vipColors.stageBg },
  muteBadge: { position: 'absolute', bottom: -1, left: -1, width: 19, height: 19, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#38212a', borderWidth: 2, borderColor: roomStageColors.surface },
  inviteAvatar: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: '#555b69', backgroundColor: '#171a22' },
  inviteAvatarPrimary: { borderColor: 'rgba(249,115,22,0.55)' },
  inviteAvatarVip: { borderColor: vipColors.sharedRing, backgroundColor: 'rgba(255, 184, 128, 0.08)' },
  inviteName: { color: APP_ACCENT },
  inviteNameVip: { color: vipColors.gold },
  inviteStatusVip: { color: vipColors.goldMuted },
  duoBridgeLayer: { position: 'absolute', left: 0, right: 0, height: BRIDGE_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  duoBridgeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  dashArm: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly' },
  dashDot: { width: 4, height: 1.5, borderRadius: 1 },
  solidArm: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  solidSegmentOuter: { flex: 1, height: 1.5, borderRadius: 1, opacity: 0.35 },
  solidSegmentInner: { flex: 1.3, height: 1.5, borderRadius: 1, opacity: 0.9 },
  heartWrap: { position: 'relative', width: 26, height: 26, alignItems: 'center', justifyContent: 'center' },
  heartGlow: { position: 'absolute', width: 28, height: 28, borderRadius: 14 },
  heartGlowNormal: { backgroundColor: 'rgba(251, 113, 133, 0.16)' },
  heartGlowVip: { backgroundColor: 'rgba(255, 184, 128, 0.22)' },
  heartBadge: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  heartBadgeNormal: { backgroundColor: roomStageColors.heartBadgeBg, borderColor: roomStageColors.heartBadgeBorder },
  heartBadgeLive: { borderColor: roomStageColors.heartBadgeLiveBorder },
  heartBadgeVip: { backgroundColor: roomStageColors.heartBadgeVipBg, borderColor: 'rgba(255, 195, 148, 0.32)' },
  heartBadgeVipLive: { borderColor: roomStageColors.heartBadgeVipBorder },
  heartBadgeOffline: { opacity: 0.55 },
});
