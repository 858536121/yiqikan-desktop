import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View, Text, TouchableOpacity, Modal, ActivityIndicator } from 'react-native';
import Slider from '@react-native-community/slider';
import { 
  Mic, 
  MicOff, 
  Volume2, 
  VolumeX, 
  Phone,
  PhoneCall,
  PhoneOff, 
  PhoneIncoming,
  PhoneOutgoing,
  Clock,
  LogIn,
  X
} from 'lucide-react-native';
import { useVoice } from '../../services/voice-service';
import { useVoiceHandshake } from '../../services/use-voice-handshake';
import { APP_ACCENT, APP_ON_ACCENT } from '../../theme/colors';

function CallingWaveIcon({ size }: { size: number }) {
  const wave = useRef(new Animated.Value(0)).current;
  const breath = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const waveAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(wave, { toValue: 1, duration: 1350, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(wave, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]),
    );
    const breathAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(breath, { toValue: 1, duration: 675, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(breath, { toValue: 0, duration: 675, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    waveAnim.start();
    breathAnim.start();
    return () => {
      waveAnim.stop();
      breathAnim.stop();
    };
  }, [breath, wave]);

  const boxSize = size + 8;
  return (
    <View style={[styles.callingWaveWrap, { width: boxSize, height: boxSize }]}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.callingWaveRing,
          {
            width: boxSize,
            height: boxSize,
            borderRadius: boxSize / 2,
            opacity: wave.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.72, 0] }),
            transform: [{ scale: wave.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1.72] }) }],
          },
        ]}
      />
      <Animated.View
        style={{
          transform: [{ scale: breath.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1.08] }) }],
        }}
      >
        <PhoneOutgoing size={size} color="#FB923C" strokeWidth={2.1} />
      </Animated.View>
    </View>
  );
}

interface VoicePanelProps {
  roomId: string;
  myUserId: string;
  myName: string;
  compact?: boolean;
  requiresLogin?: boolean;
  onRequireLogin?: () => void;
}

export const VoicePanel: React.FC<VoicePanelProps> = ({
  roomId,
  myUserId,
  myName,
  compact = true,
  requiresLogin = false,
  onRequireLogin,
}) => {
  const {
    voiceStatus,
    voiceRoomState,
    isMuted,
    isDeafened,
    callVolume,
    stats,
    remoteAudioPeerIds,
    requestVoice,
    acceptVoice,
    cancelVoice,
    hangupVoice,
    toggleMute,
    toggleDeafen,
    setCallVolume,
  } = useVoice();

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isRequesting, setIsRequesting] = useState(false);
  const audioHandshake = useVoiceHandshake(voiceStatus === 'connected', voiceRoomState, myUserId, remoteAudioPeerIds);
  const iconSize = compact ? 14 : 18;
  const control = (icon: React.ReactNode, activeStyle?: object) => compact ? icon : (
    <View pointerEvents="none" style={[styles.controlFace, activeStyle]}>{icon}</View>
  );
  const pill = (content: React.ReactNode, tone: 'join' | 'login' | 'connecting' | 'error' | 'live' | 'muted' = 'connecting') => compact ? content : (
    <View pointerEvents="none" style={[
      styles.regularPillFace,
      tone === 'join' && styles.regularJoinFace,
      tone === 'login' && styles.regularLoginFace,
      tone === 'error' && styles.regularErrorFace,
      tone === 'live' && styles.regularLiveFace,
      tone === 'muted' && styles.regularMutedFace,
    ]}>{content}</View>
  );

  const handleRequestVoice = async () => {
    if (isRequesting) return;
    setIsRequesting(true);
    try {
      await requestVoice(false);
    } finally {
      setIsRequesting(false);
    }
  };

  const occupiedCount = new Set([
    ...(voiceRoomState?.participants.map(p => p.userId) ?? []),
    ...(voiceRoomState?.pendingConnectIds ?? []),
  ]).size;
  const isInactiveVoice = voiceStatus === 'idle' || voiceStatus === 'error';
  const inParticipants = Boolean(voiceRoomState?.participants.some(p => p.userId === myUserId));
  const isPendingSelf = Boolean(voiceRoomState?.pendingConnectIds?.includes(myUserId));
  const isWaitingForPeer = isInactiveVoice && voiceRoomState?.mode === 'waiting' && voiceRoomState.initiatorId === myUserId;
  const isCallingOut = isInactiveVoice && voiceRoomState?.mode === 'ringing' && voiceRoomState.initiatorId === myUserId;
  const isIncomingCall = isInactiveVoice && voiceRoomState?.mode === 'ringing' && voiceRoomState.initiatorId !== myUserId;
  const isVoiceFull =
    isInactiveVoice &&
    voiceRoomState?.mode === 'active' &&
    voiceRoomState.maxSeats !== null &&
    occupiedCount >= voiceRoomState.maxSeats &&
    !inParticipants &&
    !isPendingSelf;
  const isJoinableActive =
    isInactiveVoice &&
    voiceRoomState?.mode === 'active' &&
    !inParticipants &&
    !isPendingSelf &&
    !isVoiceFull &&
    occupiedCount > 0;

  // 1. 连接中、接通中或断线重连中状态
  if (voiceStatus === 'connecting' || voiceStatus === 'reconnecting' || (isInactiveVoice && isPendingSelf)) {
    return (
      <TouchableOpacity style={[styles.compactConnectingPill, !compact && styles.regularPill]} onPress={() => void hangupVoice()} activeOpacity={0.7} testID="连麦状态胶囊">
        {pill(<><ActivityIndicator size="small" color="#F97316" style={{ marginRight: 4, transform: [{ scale: 0.75 }] }} />
        <Text style={styles.compactConnectingText}>
          {voiceStatus === 'reconnecting' ? '重连中…' : '连麦中…'}
        </Text></>)}
      </TouchableOpacity>
    );
  }

  // 2. 单人预约等待好友进房
  if (isWaitingForPeer) {
    return (
      <TouchableOpacity style={[styles.compactWaitingPill, !compact && styles.regularPill]} onPress={() => void cancelVoice()} activeOpacity={0.75} testID="预约语音胶囊">
        {pill(<>
          <Clock size={iconSize} color="#FBBF24" style={{ marginRight: 4 }} />
          <Text style={styles.compactWaitingText}>等 TA 进房 · 取消</Text>
        </>)}
      </TouchableOpacity>
    );
  }

  // 3. 正在呼叫对方（含刚点击发起呼叫的即时反馈态，30s 内不占 SFU 带宽）
  if (isCallingOut || (isInactiveVoice && isRequesting)) {
    return (
      <TouchableOpacity
        style={[styles.compactCallingPill, !compact && styles.regularPill]}
        onPress={() => { if (isCallingOut) void cancelVoice(); }}
        activeOpacity={0.75}
        testID="呼叫语音胶囊"
      >
        {pill(<>
          <CallingWaveIcon size={compact ? 12 : 14} />
          <Text style={styles.compactCallingText}>{isCallingOut ? '呼叫中' : '呼叫中…'}</Text>
          {isCallingOut && (
            <>
              <View style={styles.callingDivider} />
              <Text style={styles.compactCancelText}>取消</Text>
            </>
          )}
        </>)}
      </TouchableOpacity>
    );
  }

  // 4. 收到对方呼叫（快捷接听入口）
  if (isIncomingCall) {
    return (
      <TouchableOpacity style={[styles.compactLiveJoinPill, !compact && styles.regularPill]} onPress={() => void acceptVoice(false)} activeOpacity={0.75} testID="进入语音按钮">
        {pill(<>
          <PhoneIncoming size={iconSize} color="#FFFFFF" style={{ marginRight: 4 }} />
          <Text style={styles.compactJoinBtnText}>接听语音</Text>
        </>, 'live')}
      </TouchableOpacity>
    );
  }

  // 5. 托管房已达席位上限
  if (isVoiceFull) {
    return (
      <TouchableOpacity style={[styles.compactMutedPill, !compact && styles.regularPill]} onPress={() => void handleRequestVoice()} activeOpacity={0.75} testID="语音已满胶囊">
        {pill(<>
          <MicOff size={iconSize} color="#A1A1AA" style={{ marginRight: 4 }} />
          <Text style={styles.compactMutedText}>已满 ({occupiedCount}/{voiceRoomState?.maxSeats ?? 2})</Text>
        </>, 'muted')}
      </TouchableOpacity>
    );
  }

  // 6. 房内已有语音进行中，可直接加入
  if (isJoinableActive) {
    return (
      <TouchableOpacity style={[styles.compactLiveJoinPill, !compact && styles.regularPill]} onPress={() => void handleRequestVoice()} activeOpacity={0.75} testID="进入语音按钮">
        {pill(<>
          <PhoneCall size={compact ? iconSize : 15} color="#FFFFFF" style={{ marginRight: 4 }} />
          <Text style={styles.compactJoinBtnText}>加入语音 ({occupiedCount})</Text>
        </>, 'live')}
      </TouchableOpacity>
    );
  }

  // 7. 未登录空闲态：引导登录使用高清语音（有对方呼叫或进行中语音时已在上方分支允许直接接听/加入）
  if (isInactiveVoice && requiresLogin && onRequireLogin) {
    return (
      <TouchableOpacity
        style={[styles.compactLoginPill, !compact && styles.regularPill]}
        onPress={onRequireLogin}
        activeOpacity={0.75}
        testID="语音登录引导按钮"
        accessibilityRole="button"
        accessibilityLabel="登录开启高清语音连麦"
      >
        {pill(<>
          <LogIn size={compact ? iconSize : 14} color="#FED7AA" style={{ marginRight: 4 }} />
          <Text style={styles.compactLoginText}>登录连麦</Text>
        </>, 'login')}
      </TouchableOpacity>
    );
  }

  // 8. 未加入语音 (Idle 状态)
  if (voiceStatus === 'idle') {
    return (
      <TouchableOpacity 
        style={[styles.compactJoinBtn, !compact && styles.regularPill]}
        onPress={() => void handleRequestVoice()}
        activeOpacity={0.75}
        testID="进入语音按钮"
      >
        {pill(<>
          <Phone size={compact ? iconSize : 15} color={APP_ON_ACCENT} style={{ marginRight: 4 }} />
          <Text style={styles.compactJoinBtnText}>语音连麦</Text>
        </>, 'join')}
      </TouchableOpacity>
    );
  }

  // 8. 错误状态（断连后需重新发起呼叫）
  if (voiceStatus === 'error') {
    return (
      <TouchableOpacity 
        style={[styles.compactErrorPill, !compact && styles.regularPill]}
        onPress={() => void handleRequestVoice()}
        activeOpacity={0.7}
        testID="重试语音按钮"
      >
        {pill(<><PhoneOutgoing size={iconSize} color="#FB7185" style={{ marginRight: 4 }} />
        <Text style={styles.compactErrorText}>重新呼叫</Text></>, 'error')}
      </TouchableOpacity>
    );
  }

  // 4. 语音已连接通话中 (Connected 状态)
  return (
    <>
      <View testID="语音控制组" style={[styles.compactConnectedRow, !compact && styles.regularConnectedRow]}>
        {/* 说话呼吸绿点 / 双向音频对接中状态 */}
        {audioHandshake ? (
          <View style={styles.handshakeBadge} testID="语音对接中提示">
            <ActivityIndicator size="small" color="#F97316" style={styles.handshakeSpinner} />
            {!compact && (
              <Text style={styles.handshakeText} numberOfLines={1}>
                {audioHandshake === 'pending_peer' ? '等对方接入' : '对接音频…'}
              </Text>
            )}
          </View>
        ) : (
          <View style={[
            styles.compactLivingDot, 
            isMuted && styles.compactLivingDotMuted, 
            stats.isLocalSpeaking && styles.compactLivingDotSpeaking
          ]} />
        )}

        {/* 麦克风静音切换 */}
        <TouchableOpacity
          style={compact ? [styles.compactIconBtn, isMuted && styles.compactIconBtnMuted] : styles.controlTarget}
          accessibilityLabel={isMuted ? '开启麦克风' : '静音麦克风'}
          onPress={toggleMute}
          activeOpacity={0.7}
          hitSlop={compact ? { top: 6, bottom: 6, left: 6, right: 6 } : undefined}
          testID="语音麦克风按钮"
        >
          {control(isMuted ? (
            <MicOff size={iconSize} color="#FB7185" />
          ) : (
            <Mic size={iconSize} color={stats.isLocalSpeaking ? "#4ADE80" : "#E4E4E7"} />
          ), isMuted ? styles.compactIconBtnMuted : undefined)}
        </TouchableOpacity>

        {/* 听筒/音量设置 */}
        <TouchableOpacity
          style={compact ? [styles.compactIconBtn, (isDeafened || isSettingsOpen) && styles.compactIconBtnActive] : styles.controlTarget}
          accessibilityLabel="语音音量与扬声器设置"
          onPress={() => setIsSettingsOpen(true)}
          activeOpacity={0.7}
          hitSlop={compact ? { top: 6, bottom: 6, left: 6, right: 6 } : undefined}
          testID="语音设置按钮"
        >
          {control(isDeafened ? (
            <VolumeX size={iconSize} color="#FB7185" />
          ) : (
            <Volume2 size={iconSize} color={stats.isRemoteSpeaking ? "#60A5FA" : "#E4E4E7"} />
          ), (isDeafened || isSettingsOpen) ? styles.compactIconBtnActive : undefined)}
        </TouchableOpacity>

        {/* 挂断按钮 */}
        <TouchableOpacity
          style={compact ? styles.compactHangupBtn : styles.controlTarget}
          accessibilityLabel="挂断语音"
          onPress={() => void hangupVoice()}
          activeOpacity={0.7}
          hitSlop={compact ? { top: 6, bottom: 6, left: 6, right: 6 } : undefined}
          testID="语音挂断按钮"
        >
          {control(<PhoneOff size={iconSize} color="#FB7185" />, styles.hangupFace)}
        </TouchableOpacity>
      </View>

      {/* 语音高级设置弹窗 (音量 / 闭听 / 降噪) */}
      <Modal 
        visible={isSettingsOpen} 
        transparent 
        animationType="fade" 
        onRequestClose={() => setIsSettingsOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity 
            style={StyleSheet.absoluteFill} 
            activeOpacity={1} 
            onPress={() => setIsSettingsOpen(false)}
            accessibilityLabel="关闭弹窗背景"
          />
          <View style={styles.modalDialog} accessibilityViewIsModal={true} testID="语音设置弹窗">
            <View style={styles.modalHeader}>
              <Text style={styles.modalDialogTitle} testID="语音通话控制标题" accessibilityLabel="语音通话控制">语音通话控制</Text>
              <TouchableOpacity onPress={() => setIsSettingsOpen(false)} style={styles.controlTarget} testID="语音设置关闭按钮" accessibilityLabel="语音设置关闭按钮">
                <X size={18} color="#888" />
              </TouchableOpacity>
            </View>

            {/* 闭听切换 */}
            <View style={styles.drawerRow}>
              <Text style={styles.drawerLabel}>静音所有成员 (闭听)</Text>
              <TouchableOpacity 
                style={[styles.togglePill, isDeafened && styles.togglePillActive]} 
                onPress={toggleDeafen}
                activeOpacity={0.7}
              >
                <Text style={[styles.togglePillText, isDeafened && styles.togglePillTextActive]}>
                  {isDeafened ? '已开启闭听' : '正常接收声音'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* 通话音量调节 */}
            <View style={styles.drawerRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={styles.drawerLabel}>通话音量</Text>
                <Text style={styles.volumeValueText}>{callVolume}%</Text>
              </View>
              <Slider
                style={styles.volumeSlider}
                minimumValue={0}
                maximumValue={100}
                value={callVolume}
                minimumTrackTintColor="#F97316"
                maximumTrackTintColor="rgba(255, 255, 255, 0.15)"
                thumbTintColor="#F97316"
                onValueChange={setCallVolume}
              />
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  regularPill: { height: 'auto', minHeight: 44, paddingHorizontal: 0, backgroundColor: 'transparent', borderWidth: 0, shadowOpacity: 0, elevation: 0 },
  regularPillFace: { minHeight: 32, paddingHorizontal: 10, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#2d2119', borderWidth: 1, borderColor: '#634126' },
  regularJoinFace: { backgroundColor: APP_ACCENT, borderColor: APP_ACCENT, borderTopColor: 'rgba(255,255,255,0.4)', borderBottomColor: 'rgba(0,0,0,0.25)', borderLeftColor: 'rgba(255,255,255,0.15)', borderRightColor: 'rgba(255,255,255,0.15)', shadowColor: APP_ACCENT, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.35, shadowRadius: 5, elevation: 3 },
  regularLoginFace: { backgroundColor: 'rgba(249, 115, 22, 0.16)', borderColor: 'rgba(251, 146, 60, 0.45)' },
  regularErrorFace: { backgroundColor: '#2b1a22', borderColor: '#63303d' },
  regularLiveFace: { backgroundColor: '#16A34A', borderColor: '#22C55E' },
  regularMutedFace: { backgroundColor: '#1c1d24', borderColor: 'rgba(255,255,255,0.12)' },
  compactWaitingPill: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.4)',
  },
  compactWaitingText: {
    color: '#FDE68A',
    fontSize: 11,
    fontWeight: '600',
  },
  compactLiveJoinPill: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#16A34A',
    paddingHorizontal: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(74, 222, 128, 0.5)',
  },
  compactMutedPill: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  compactMutedText: {
    color: '#A1A1AA',
    fontSize: 11,
    fontWeight: '600',
  },
  compactLoginPill: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(249, 115, 22, 0.16)',
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(251, 146, 60, 0.45)',
  },
  compactLoginText: {
    color: '#FED7AA',
    fontSize: 11.5,
    fontWeight: '700',
  },
  regularConnectedRow: { height: 44, paddingHorizontal: 0, borderWidth: 0, backgroundColor: 'transparent', shadowOpacity: 0, elevation: 0, flexShrink: 0, gap: 0 },
  controlTarget: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  controlFace: { width: 32, height: 32, borderRadius: 9, backgroundColor: 'rgba(255,255,255,0.06)', alignItems: 'center', justifyContent: 'center' },
  hangupFace: { backgroundColor: 'rgba(244,63,94,0.18)' },
  // 紧凑胶囊按钮 (Idle)
  compactJoinBtn: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F97316',
    paddingHorizontal: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.40)',
    borderBottomColor: 'rgba(0, 0, 0, 0.25)',
    borderLeftColor: 'rgba(255, 255, 255, 0.15)',
    borderRightColor: 'rgba(255, 255, 255, 0.15)',
    shadowColor: '#F97316',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 5,
    elevation: 3,
  },
  compactJoinBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },

  // 紧凑连接中 (Connecting)
  compactConnectingPill: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(249, 115, 22, 0.12)',
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderTopColor: 'rgba(249, 115, 22, 0.45)',
    borderBottomColor: 'rgba(0, 0, 0, 0.30)',
    borderLeftColor: 'rgba(249, 115, 22, 0.25)',
    borderRightColor: 'rgba(249, 115, 22, 0.25)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 2,
  },
  compactConnectingText: {
    color: '#FDBA74',
    fontSize: 11,
    fontWeight: '600',
  },

  // 紧凑呼叫中 (Ringing Out — 信号波纹代替加载转圈)
  compactCallingPill: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(249, 115, 22, 0.14)',
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(251, 146, 60, 0.42)',
  },
  callingWaveWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 5,
  },
  callingWaveRing: {
    position: 'absolute',
    borderWidth: 1.5,
    borderColor: '#FB923C',
  },
  compactCallingText: {
    color: '#FED7AA',
    fontSize: 11.5,
    fontWeight: '600',
  },
  callingDivider: {
    width: StyleSheet.hairlineWidth,
    height: 11,
    backgroundColor: 'rgba(253, 186, 116, 0.35)',
    marginHorizontal: 6,
  },
  compactCancelText: {
    color: '#FDBA74',
    fontSize: 11,
    fontWeight: '600',
  },

  // 紧凑错误 (Error)
  compactErrorPill: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(244, 63, 94, 0.12)',
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderTopColor: 'rgba(251, 113, 133, 0.45)',
    borderBottomColor: 'rgba(0, 0, 0, 0.30)',
    borderLeftColor: 'rgba(244, 63, 94, 0.25)',
    borderRightColor: 'rgba(244, 63, 94, 0.25)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 2,
  },
  compactErrorText: {
    color: '#FB7185',
    fontSize: 11,
    fontWeight: '600',
  },

  // 紧凑通话控制条 (Connected)
  compactConnectedRow: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    paddingHorizontal: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.22)',
    borderBottomColor: 'rgba(0, 0, 0, 0.35)',
    borderLeftColor: 'rgba(255, 255, 255, 0.10)',
    borderRightColor: 'rgba(255, 255, 255, 0.10)',
    gap: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 2,
  },
  compactLivingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#22C55E',
    marginRight: 2,
    marginLeft: 2,
  },
  compactLivingDotMuted: {
    backgroundColor: '#FB7185',
  },
  compactLivingDotSpeaking: {
    backgroundColor: '#4ADE80',
    shadowColor: '#4ADE80',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 4,
    elevation: 3,
  },
  compactIconBtn: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactIconBtnMuted: {
    backgroundColor: 'rgba(244, 63, 94, 0.15)',
  },
  compactIconBtnActive: {
    backgroundColor: 'rgba(249, 115, 22, 0.2)',
  },
  compactHangupBtn: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: 'rgba(244, 63, 94, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // 设置 Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalDialog: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#1c1c22',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.06)',
    paddingBottom: 10,
  },
  modalDialogTitle: {
    color: '#fff',
    fontSize: 15,
    fontWeight: 'bold',
  },
  drawerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.04)',
  },
  drawerLabel: {
    color: '#ccc',
    fontSize: 12,
    fontWeight: '500',
  },
  volumeValueText: {
    color: '#F97316',
    fontSize: 11,
    fontWeight: '700',
    marginLeft: 6,
  },
  volumeSlider: {
    width: 130,
    height: 30,
  },
  togglePill: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  togglePillActive: {
    backgroundColor: 'rgba(249, 115, 22, 0.15)',
    borderColor: 'rgba(249, 115, 22, 0.4)',
  },
  togglePillText: {
    color: '#888',
    fontSize: 11,
  },
  togglePillTextActive: {
    color: '#F97316',
    fontWeight: '600',
  },
  handshakeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginRight: 2,
  },
  handshakeSpinner: {
    transform: [{ scale: 0.72 }],
  },
  handshakeText: {
    color: '#FDBA74',
    fontSize: 11,
    fontWeight: '600',
  },
});
