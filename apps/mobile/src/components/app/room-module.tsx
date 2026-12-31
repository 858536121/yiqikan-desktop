import { APP_ACCENT, APP_BACKGROUND, APP_ON_ACCENT, ROOM_SPEAKING, roomStageColors, vipColors } from '../../theme/colors';
import React, { useEffect, useRef, useState } from 'react';
import { Modal, Platform, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Clock, Copy, Ellipsis, Gem, UserPlus, Users, X } from 'lucide-react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import * as Clipboard from 'expo-clipboard';
import { haptics } from '../../services/haptics';
import type { ChatMessage, RoomState, RoomWatchlistShowcaseItem } from '@yiqikan/shared';
import { roomInvite } from '../../services/room-invite';
import { resolveWebUrl } from '../../services/environment';
import { useRoomStore } from '../../store/useRoomStore';
import { ChatPanel } from './chat-panel';
import { MembersPanel, RoomEntryRequest } from './members-panel';
import { VoicePanel } from './voice-panel';
import { mobileTelemetry } from '../../services/telemetry';
import { RoomMemberStrip, RoomMemberToggle } from './room-member-strip';
import { useVipRoomAccess, vipRoomInviteCopy } from '../../services/vip';
import { useVoice } from '../../services/voice-service';
import { useVoiceHandshake } from '../../services/use-voice-handshake';
import { MODAL_SUPPORTED_ORIENTATIONS } from '../../utils/modal-orientations';

export function RoomModule({ room, myUserId, active, messages, chatInput, setChatInput, onSend, sendError, onMessagesRead,
  onSelectionBackChange, onLeaveRoom, entryRequest, onEntryFormClose, inviteGuide, onInviteCopied,
  voiceNeedsLogin = false, onRequireVoiceLogin, onOpenRoomWatchlist, onOpenWatchlistCard, onPlayWantItem }: {
  room: RoomState | null; myUserId: string; active: boolean; messages: ChatMessage[];
  chatInput: string; setChatInput: (value: string) => void; onSend: () => Promise<boolean>; sendError?: string | null;
  onMessagesRead: (id: string) => void; onLeaveRoom: () => void; entryRequest?: RoomEntryRequest; onEntryFormClose: () => void;
  inviteGuide?: React.ReactNode; onInviteCopied?: () => void;
  onSelectionBackChange?: (handler: (() => boolean) | null) => void;
  voiceNeedsLogin?: boolean; onRequireVoiceLogin?: () => void;
  onOpenRoomWatchlist?: () => void;
  onOpenWatchlistCard?: (card: {
    listName: string;
    ownerName: string;
    isShared: boolean;
    items: RoomWatchlistShowcaseItem[];
  }) => void;
  onPlayWantItem?: (item: RoomWatchlistShowcaseItem) => void;
}) {
  const [managing, setManaging] = useState(false);
  const [vipInfoOpen, setVipInfoOpen] = useState(false);
  const [collapsedRoom, setCollapsedRoom] = useState<string | null>(null);
  const roomKey = room ? JSON.stringify([room.id, room.instanceId]) : null;
  const expanded = !roomKey || collapsedRoom !== roomKey;
  useEffect(() => {
    setCollapsedRoom(current => current === roomKey ? current : null);
  }, [roomKey]);
  const { width, fontScale } = useWindowDimensions();
  const [contentWidth, setContentWidth] = useState(width);
  const [controlWidth, setControlWidth] = useState(0);
  const stackVoice = contentWidth - 60 - 12 - controlWidth < 96 * fontScale;
  const leaveAfterDismiss = useRef(false);
  const password = useRoomStore(state => state.savedPassword);
  const vip = useVipRoomAccess(state => state.access?.instanceId === room?.instanceId ? state.access : null);
  const { voiceStatus, voiceRoomState, remoteAudioPeerIds } = useVoice();
  const isVipRoom = Boolean(vip?.hostVip);
  const me = room?.members.find(member => member.id === myUserId);
  const hasInvitePlaceholder = room?.members.length === 1;
  const voiceLive = voiceStatus === 'connected';
  const audioHandshake = useVoiceHandshake(voiceLive, voiceRoomState, myUserId, remoteAudioPeerIds ?? []);
  const voiceOccupiedCount = new Set([
    ...(voiceRoomState?.participants.map(p => p.userId) ?? []),
    ...(voiceRoomState?.pendingConnectIds ?? []),
  ]).size;
  const voiceHasActiveCall = voiceRoomState?.mode === 'active' && voiceOccupiedCount > 0;
  const voiceLabel = voiceLive
    ? (audioHandshake === 'pending_peer' ? '等待对方接入' : audioHandshake ? '正在对接音频…' : '语音通话中')
    : voiceStatus === 'connecting' || voiceStatus === 'reconnecting'
      ? '正在连接语音'
      : voiceRoomState?.mode === 'waiting' && voiceRoomState.initiatorId === myUserId
        ? '等待 TA 进房连麦'
        : voiceRoomState?.mode === 'ringing'
          ? (voiceRoomState.initiatorId === myUserId ? '正在呼叫 TA' : 'TA 邀请语音连麦')
          : voiceHasActiveCall
            ? '房间语音进行中'
            : voiceNeedsLogin
              ? '登录后开启高清语音'
              : hasInvitePlaceholder
                ? '连麦等 TA 进房'
                : '开麦边看边聊';
  const entitlement = vip?.mode === 'shared'
    ? { text: '房主已为你共享不限时', gold: true }
    : vip?.mode === 'host'
      ? {
          text: vip.sharedMemberId
            ? 'VIP 不限时 · 好友共享中'
            : hasInvitePlaceholder
              ? 'VIP 不限时 · 可邀 1 位好友共享'
              : 'VIP 房间 · 全员不限时观影',
          gold: true,
        }
      : vip?.mode === 'vip'
        ? { text: 'VIP 不限时观影生效中', gold: true }
        : vip?.mode === 'free' && vip.enforced
          ? {
              text: `今日剩 ${Math.ceil(vip.remainingSeconds / 60)} 分钟${vip.hostVip && vip.sharedMemberId ? ' · 共享席已占用' : ''}`,
              gold: false,
            }
          : null;
  const openMembers = React.useCallback(() => setManaging(true), []);
  useEffect(() => {
    if (!active || !room) {
      setManaging(false);
      setVipInfoOpen(false);
    }
  }, [active, room?.id]);
  const canOpenVipInfo = Boolean(isVipRoom || entitlement?.gold);
  const sharedMemberName = vip?.sharedMemberId ? room?.members.find(member => member.id === vip.sharedMemberId)?.name : undefined;
  const vipSheetSummary = vip?.mode === 'host'
    ? (vip.sharedMemberId
        ? `你作为 VIP 房主享有全天不限时，并正在为「${sharedMemberName || '同房好友'}」共享不限时席位。`
        : '你作为 VIP 房主享有全天不限时，邀请 1 位好友进房即可自动共享不限时。')
    : vip?.mode === 'shared'
      ? '房主已为你自动开启共享不限时席位，只要房主在房内即可不限时一起看。'
      : vip?.mode === 'vip'
        ? '你的 VIP 会员正在生效，在本房内享有全天不限时观影。'
        : `本房为 VIP 房间，当前共享席位已被占用；你今日免费剩余 ${Math.ceil((vip?.remainingSeconds ?? 0) / 60)} 分钟。`;
  const copyRoomCode = async () => {
    if (!room) return;
    try {
      await Clipboard.setStringAsync(room.id);
      haptics.notify('success');
      void mobileTelemetry.track('invite:action', { action: 'copy_code', outcome: 'success', source: 'room' });
      useRoomStore.getState().showToast('房间号已复制');
    } catch {
      void mobileTelemetry.track('invite:action', { action: 'copy_code', outcome: 'failure', source: 'room' });
      useRoomStore.getState().showToast('复制失败，请重试');
    }
  };
  const members = <MembersPanel members={room?.members || []} hostId={room?.hostId || ''} myUserId={myUserId} isInRoom={!!room}
    voiceNeedsLogin={voiceNeedsLogin}
    onRequireVoiceLogin={onRequireVoiceLogin ? () => {
      setManaging(false);
      onRequireVoiceLogin();
    } : undefined}
    onLeaveRoom={() => {
      if (Platform.OS === 'ios' && managing) { leaveAfterDismiss.current = true; setManaging(false); }
      else { setManaging(false); onLeaveRoom(); }
    }} entryRequest={entryRequest} onEntryFormClose={onEntryFormClose} />;
  const copyInvitation = async () => {
    if (!room) return;
    try {
      const rewarded = await vipRoomInviteCopy(room.id, room.hasPassword ? password : undefined, room.playback?.media?.title || room.playback?.pageTitle || undefined);
      await Clipboard.setStringAsync(rewarded ?? roomInvite(room.id, !!room.hasPassword, password, resolveWebUrl()));
      haptics.notify('success');
      onInviteCopied?.();
      void mobileTelemetry.track('invite:action', { action: 'copy', outcome: 'success', source: 'room' });
      useRoomStore.getState().showToast('邀请已复制，发给 TA 就能加入');
    } catch {
      void mobileTelemetry.track('invite:action', { action: 'copy', outcome: 'failure', source: 'room' });
      useRoomStore.getState().showToast('复制失败，请重试');
    }
  };
  return (
    <View style={styles.container} onLayout={event => setContentWidth(event.nativeEvent.layout.width)}>
      <View style={styles.header}>
        <View style={styles.heading}>
          <Text style={styles.title}>房间</Text>
          {room ? <View style={styles.roomDetails}>
            <TouchableOpacity
              testID="房间复制房号"
              accessibilityRole="button"
              accessibilityLabel={`复制房号 ${room.id}`}
              onPress={copyRoomCode}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              style={styles.roomCodeBtn}
            >
              <Text style={styles.subtitle} numberOfLines={1}>房号 {room.id}</Text>
              <Copy size={11} color="#8c909d" />
            </TouchableOpacity>
            {isVipRoom && (
              <TouchableOpacity
                testID="room-vip-badge"
                accessibilityRole="button"
                accessibilityLabel="查看本房 VIP 权益说明"
                onPress={() => setVipInfoOpen(true)}
                activeOpacity={0.75}
                hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                style={styles.vipRoomPill}
              >
                <Gem size={10} color={vipColors.goldStrong} strokeWidth={2.2} />
                <Text style={styles.vipRoomPillText}>VIP 房间</Text>
              </TouchableOpacity>
            )}
            <Text style={styles.metaDot} accessible={false}>·</Text>
            <RoomMemberToggle room={room} expanded={expanded} onPress={() => setCollapsedRoom(expanded ? roomKey : null)} />
          </View> : <Text style={styles.subtitle}>同步播放，边看边聊</Text>}
        </View>
        {room && <>
          <TouchableOpacity testID="房间复制邀请" accessibilityRole="button" accessibilityLabel="复制邀请" onPress={copyInvitation} style={styles.invite} activeOpacity={0.8}>
            <View pointerEvents="none" style={[styles.inviteFace, hasInvitePlaceholder && styles.inviteFaceSecondary]}>
              <UserPlus size={15} color={hasInvitePlaceholder ? '#c5c9d3' : APP_ON_ACCENT} strokeWidth={2.2} />
              <Text style={[styles.inviteText, hasInvitePlaceholder && styles.inviteTextSecondary]}>邀请</Text>
            </View>
          </TouchableOpacity>
          <TouchableOpacity testID="房间成员入口" accessibilityLabel={`成员与设置，${room.members.length}位成员`} onPress={openMembers} style={styles.action}><Ellipsis size={21} color="#b0b4bf" /></TouchableOpacity>
        </>}
      </View>
      {room ? <>
        {inviteGuide && <View style={styles.inviteGuide}>{inviteGuide}</View>}
        <View testID="room-stage-card" style={[styles.stageCard, isVipRoom && styles.stageCardVip]}>
          {isVipRoom && (
            <View pointerEvents="none" style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants">
              <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
                <Defs>
                  <LinearGradient id="roomVipStageBg" x1="0%" y1="0%" x2="100%" y2="100%">
                    <Stop offset="0" stopColor="#2C1E16" stopOpacity={1} />
                    <Stop offset="0.55" stopColor="#1B1517" stopOpacity={1} />
                    <Stop offset="1" stopColor="#13141B" stopOpacity={1} />
                  </LinearGradient>
                  <RadialGradient id="roomVipStageGlow" cx="50%" cy="18%" rx="58%" ry="60%">
                    <Stop offset="0" stopColor="#FF9F5A" stopOpacity={0.16} />
                    <Stop offset="1" stopColor="#FF9F5A" stopOpacity={0} />
                  </RadialGradient>
                </Defs>
                <Rect width="100%" height="100%" fill="url(#roomVipStageBg)" />
                <Rect width="100%" height="100%" fill="url(#roomVipStageGlow)" />
              </Svg>
            </View>
          )}
          {expanded && (
            <>
              <RoomMemberStrip
                key={`members:${roomKey}`}
                room={room}
                myUserId={myUserId}
                active={active && !managing}
                vipMemberIds={vip?.vipMemberIds}
                hostVip={isVipRoom}
                sharedMemberId={vip?.sharedMemberId ?? null}
                onInvite={copyInvitation}
                onManage={openMembers}
              />
              <View style={[styles.stageDivider, isVipRoom && styles.stageDividerVip]} />
            </>
          )}
          <View style={[styles.voiceRow, stackVoice && styles.voiceStack]}>
            <View style={[styles.voiceText, stackVoice && styles.voiceStackText]}>
              <View style={styles.voiceTitleRow}>
                {voiceLive && <View style={[styles.voiceLiveDot, audioHandshake && styles.voiceHandshakeDot]} />}
                <Text
                  style={[styles.voiceTitle, voiceLive && (audioHandshake ? styles.voiceTitleHandshake : styles.voiceTitleLive)]}
                  numberOfLines={1}
                >
                  {voiceLabel}
                </Text>
              </View>
              {entitlement && (
                canOpenVipInfo ? (
                  <TouchableOpacity
                    testID="room-vip-entitlement"
                    accessibilityRole="button"
                    accessibilityLabel={`${entitlement.text}，查看 VIP 权益说明`}
                    onPress={() => setVipInfoOpen(true)}
                    activeOpacity={0.75}
                    hitSlop={{ top: 6, bottom: 6, left: 4, right: 8 }}
                    style={styles.entitlementRow}
                  >
                    {entitlement.gold && <Gem size={10} color={vipColors.goldStrong} strokeWidth={2.1} />}
                    <Text style={[styles.entitlementText, entitlement.gold ? styles.entitlementGold : styles.entitlementQuota]} numberOfLines={1}>
                      {entitlement.text}
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <View testID="room-vip-entitlement" style={styles.entitlementRow}>
                    <Text style={[styles.entitlementText, styles.entitlementQuota]} numberOfLines={1}>
                      {entitlement.text}
                    </Text>
                  </View>
                )
              )}
            </View>
            <View style={styles.voiceControls} onLayout={event => setControlWidth(event.nativeEvent.layout.width)}>
              <VoicePanel compact={false} roomId={room.id} myUserId={myUserId} myName={me?.name || '影迷'}
                requiresLogin={voiceNeedsLogin} onRequireLogin={onRequireVoiceLogin} />
            </View>
          </View>
        </View>
        <ChatPanel key={roomKey} roomId={room.id} members={room.members} messages={messages} chatInput={chatInput}
          setChatInput={setChatInput} onSend={onSend} sendError={sendError} isActive={active && !managing && !vipInfoOpen} onReadMessages={onMessagesRead}
          enableMemory memoryTitle={room.playback?.media?.title || room.playback?.pageTitle || undefined} vipMemberIds={vip?.vipMemberIds}
          isHost={room.hostId === myUserId} onOpenRoomWatchlist={onOpenRoomWatchlist}
          onOpenWatchlistCard={onOpenWatchlistCard} onPlayWantItem={onPlayWantItem}
          onSelectionBackChange={onSelectionBackChange} />
      </> : members}
      {room && <Modal visible={vipInfoOpen && active} transparent animationType="slide" supportedOrientations={MODAL_SUPPORTED_ORIENTATIONS} onRequestClose={() => setVipInfoOpen(false)}>
        <View style={styles.modalBackdrop}>
          <TouchableOpacity style={StyleSheet.absoluteFill} onPress={() => setVipInfoOpen(false)} accessibilityLabel="关闭 VIP 权益说明背景" />
          <SafeAreaView edges={['bottom']} testID="room-vip-info-sheet" style={styles.vipSheet}>
            <View style={styles.vipSheetHandle} />
            <View style={styles.vipSheetHeader}>
              <View style={styles.vipSheetBrand}>
                <View style={styles.vipSheetIconBox}>
                  <Gem size={15} color={vipColors.goldStrong} strokeWidth={2} />
                </View>
                <Text style={styles.vipSheetTitle}>本房 VIP 权益</Text>
              </View>
              <TouchableOpacity style={styles.action} onPress={() => setVipInfoOpen(false)} accessibilityLabel="关闭 VIP 权益说明">
                <X size={20} color="#b0b4bf" />
              </TouchableOpacity>
            </View>
            <View style={styles.vipSheetBody}>
              <View style={styles.vipSummaryBox}>
                <Text style={styles.vipSummaryText}>{vipSheetSummary}</Text>
              </View>
              <View style={styles.vipBenefitList}>
                <View style={styles.vipBenefitRow}>
                  <View style={styles.vipBenefitIcon}>
                    <Clock size={16} color={vipColors.goldStrong} strokeWidth={1.9} />
                  </View>
                  <View style={styles.vipBenefitCopy}>
                    <Text style={styles.vipBenefitTitle}>全天不限时观影</Text>
                    <Text style={styles.vipBenefitDesc}>突破每日免费时长限制，追剧聊天不断档</Text>
                  </View>
                </View>
                <View style={styles.vipBenefitDivider} />
                <View style={styles.vipBenefitRow}>
                  <View style={styles.vipBenefitIcon}>
                    <Users size={16} color={vipColors.goldStrong} strokeWidth={1.9} />
                  </View>
                  <View style={styles.vipBenefitCopy}>
                    <Text style={styles.vipBenefitTitle}>双人共享不限时席位</Text>
                    <Text style={styles.vipBenefitDesc}>VIP 房主在房内时，同房 1 位好友自动免费共享不限时</Text>
                  </View>
                </View>
              </View>
              {vip?.mode === 'host' && hasInvitePlaceholder && (
                <TouchableOpacity
                  testID="room-vip-info-invite"
                  accessibilityRole="button"
                  accessibilityLabel="复制邀请，共享不限时席位"
                  activeOpacity={0.82}
                  style={styles.vipSheetCta}
                  onPress={() => {
                    setVipInfoOpen(false);
                    void copyInvitation();
                  }}
                >
                  <UserPlus size={16} color="#281306" strokeWidth={2.2} />
                  <Text style={styles.vipSheetCtaText}>复制邀请，共享不限时席位</Text>
                </TouchableOpacity>
              )}
            </View>
          </SafeAreaView>
        </View>
      </Modal>}
      {room && <Modal visible={managing && active} transparent animationType="slide" supportedOrientations={MODAL_SUPPORTED_ORIENTATIONS} onRequestClose={() => setManaging(false)}
        onDismiss={() => { if (leaveAfterDismiss.current) { leaveAfterDismiss.current = false; onLeaveRoom(); } }}>
        <View style={styles.modalBackdrop}><TouchableOpacity style={StyleSheet.absoluteFill} onPress={() => setManaging(false)} accessibilityLabel="关闭房间设置背景" />
          <SafeAreaView edges={['bottom']} style={styles.sheet}>
            <View style={styles.sheetHeader}><Text style={styles.sheetTitle}>成员与房间设置</Text><TouchableOpacity style={styles.action} onPress={() => setManaging(false)} accessibilityLabel="关闭房间设置"><X size={20} color="#b0b4bf" /></TouchableOpacity></View>
            {members}
          </SafeAreaView>
        </View>
      </Modal>}
    </View>
  );
}

const styles = StyleSheet.create({
  vipRoomPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: vipColors.badgeBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: vipColors.badgeBorder,
  },
  vipRoomPillText: { color: vipColors.gold, fontSize: 10.5, fontWeight: '700', letterSpacing: 0.2 },
  metaDot: { color: '#5c606d', fontSize: 12 },
  container: { flex: 1, backgroundColor: APP_BACKGROUND },
  header: { minHeight: 68, paddingVertical: 8, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#292c35' },
  heading: { flex: 1, minWidth: 0, gap: 4 },
  roomDetails: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 6, marginTop: -6, marginBottom: -6 },
  roomCodeBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 28, flexShrink: 1 },
  inviteGuide: { marginHorizontal: 16, marginTop: 8 },
  title: { color: '#f4f4f5', fontSize: 24, fontWeight: '600' },
  subtitle: { color: '#9296a2', fontSize: 12, flexShrink: 1 },
  action: { minWidth: 44, height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  invite: { minHeight: 44, justifyContent: 'center' },
  inviteFace: { minHeight: 32, paddingHorizontal: 12, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 10, backgroundColor: APP_ACCENT, borderWidth: 1, borderTopColor: 'rgba(255,255,255,0.45)', borderBottomColor: 'rgba(0,0,0,0.3)', borderLeftColor: 'rgba(255,255,255,0.15)', borderRightColor: 'rgba(255,255,255,0.15)', shadowColor: APP_ACCENT, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 5, elevation: 3 },
  inviteText: { color: APP_ON_ACCENT, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  inviteFaceSecondary: { backgroundColor: '#1b1e27', borderTopColor: '#3a3f4b', borderBottomColor: '#14161d', borderLeftColor: '#2c303a', borderRightColor: '#2c303a', shadowOpacity: 0, elevation: 0 },
  inviteTextSecondary: { color: '#c5c9d3' },
  stageCard: {
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 4,
    borderRadius: 18,
    borderCurve: 'continuous',
    overflow: 'hidden',
    backgroundColor: roomStageColors.surface,
    borderWidth: 1,
    borderColor: roomStageColors.border,
  },
  stageCardVip: {
    backgroundColor: vipColors.stageBg,
    borderColor: vipColors.stageBorder,
  },
  stageDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: roomStageColors.divider,
    marginHorizontal: 14,
  },
  stageDividerVip: {
    backgroundColor: vipColors.stageDivider,
  },
  voiceRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 6 },
  voiceControls: { flexShrink: 0 },
  voiceText: { flex: 1, minWidth: 0, gap: 2 },
  voiceStack: { flexDirection: 'column', alignItems: 'flex-start', gap: 4, paddingVertical: 8 },
  voiceStackText: { flex: 0 },
  voiceTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  voiceLiveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: ROOM_SPEAKING },
  voiceHandshakeDot: { backgroundColor: '#F97316' },
  voiceTitle: { color: '#e5e7eb', fontSize: 13.5, fontWeight: '500', flexShrink: 1 },
  voiceTitleLive: { color: ROOM_SPEAKING },
  voiceTitleHandshake: { color: '#FDBA74' },
  entitlementRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  entitlementText: { fontSize: 11.5, lineHeight: 16, flexShrink: 1 },
  entitlementGold: { color: vipColors.goldMuted },
  entitlementQuota: { color: APP_ACCENT },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { height: '80%', borderTopLeftRadius: 20, borderTopRightRadius: 20, backgroundColor: '#11131a', overflow: 'hidden' },
  sheetHeader: { height: 56, paddingHorizontal: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sheetTitle: { color: '#f4f4f5', fontSize: 16, fontWeight: '500' },
  vipSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: '#171519',
    borderTopWidth: 1,
    borderColor: vipColors.stageBorder,
    paddingTop: 10,
    overflow: 'hidden',
  },
  vipSheetHandle: {
    width: 34,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    backgroundColor: 'rgba(255, 195, 148, 0.28)',
  },
  vipSheetHeader: {
    paddingLeft: 20,
    paddingRight: 10,
    paddingTop: 10,
    paddingBottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  vipSheetBrand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  vipSheetIconBox: {
    width: 28,
    height: 28,
    borderRadius: 9,
    borderCurve: 'continuous',
    backgroundColor: vipColors.badgeBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: vipColors.badgeBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vipSheetTitle: { color: '#FFF4E8', fontSize: 17, fontWeight: '700' },
  vipSheetBody: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 18, gap: 12 },
  vipSummaryBox: {
    backgroundColor: 'rgba(255, 184, 128, 0.08)',
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: vipColors.stageBorder,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  vipSummaryText: { color: vipColors.gold, fontSize: 13, lineHeight: 19 },
  vipBenefitList: {
    backgroundColor: '#1E1D23',
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
  },
  vipBenefitRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  vipBenefitIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 178, 122, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 178, 122, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  vipBenefitCopy: { flex: 1, minWidth: 0, gap: 2 },
  vipBenefitTitle: { color: '#F4EFEA', fontSize: 14, fontWeight: '600' },
  vipBenefitDesc: { color: '#9E9B97', fontSize: 12, lineHeight: 17 },
  vipBenefitDivider: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255, 255, 255, 0.08)', marginLeft: 58, marginRight: 14 },
  vipSheetCta: {
    minHeight: 46,
    borderRadius: 14,
    borderCurve: 'continuous',
    backgroundColor: APP_ACCENT,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FFAA72',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 16,
  },
  vipSheetCtaText: { color: '#281306', fontSize: 14.5, fontWeight: '700' },
});
