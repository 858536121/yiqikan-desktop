import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Mic, MicOff, PhoneIncoming, X } from 'lucide-react-native';
import { useRoomStore } from '../../store/useRoomStore';
import { useVoice } from '../../services/voice-service';
import { haptics } from '../../services/haptics';
import { APP_ACCENT } from '../../theme/colors';

interface VoiceInviteBannerProps {
  myUserId: string;
  compactTop?: boolean;
}

export function VoiceInviteBanner({ myUserId, compactTop = false }: VoiceInviteBannerProps) {
  const insets = useSafeAreaInsets();
  const roomState = useRoomStore(state => state.roomState);
  const {
    voiceStatus,
    voiceRoomState,
    acceptVoice,
    declineVoice,
    requestVoice,
  } = useVoice();

  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const lastVibratedBannerRef = useRef<string | null>(null);
  const pulse = useRef(new Animated.Value(0)).current;

  const inLocalVoice = voiceStatus === 'connecting' || voiceStatus === 'connected' || voiceStatus === 'reconnecting';
  const inParticipants = Boolean(voiceRoomState?.participants.some(p => p.userId === myUserId));
  const isPendingMe = Boolean(voiceRoomState?.pendingConnectIds?.includes(myUserId));
  const isInitiator = Boolean(voiceRoomState?.initiatorId && voiceRoomState.initiatorId === myUserId);

  const isRingingForMe = Boolean(
    roomState &&
      myUserId &&
      voiceRoomState?.mode === 'ringing' &&
      !isInitiator &&
      !inLocalVoice &&
      !isPendingMe,
  );

  const occupiedCount = new Set([
    ...(voiceRoomState?.participants.map(p => p.userId) ?? []),
    ...(voiceRoomState?.pendingConnectIds ?? []),
  ]).size;

  const seatsFull = Boolean(
    voiceRoomState &&
      voiceRoomState.maxSeats !== null &&
      occupiedCount >= voiceRoomState.maxSeats,
  );

  const isActiveBroadcastForMe = Boolean(
    roomState &&
      myUserId &&
      voiceRoomState?.mode === 'active' &&
      !inLocalVoice &&
      !inParticipants &&
      !isPendingMe &&
      !seatsFull &&
      occupiedCount > 0,
  );

  const bannerKey = useMemo(() => {
    if (!voiceRoomState) return null;
    if (isRingingForMe) return `ring:${voiceRoomState.roomId}:${voiceRoomState.startedAt ?? 0}:${voiceRoomState.initiatorId ?? ''}`;
    if (isActiveBroadcastForMe) return `active:${voiceRoomState.roomId}:${voiceRoomState.startedAt ?? 0}`;
    return null;
  }, [isActiveBroadcastForMe, isRingingForMe, voiceRoomState]);

  const visible = Boolean(bannerKey && dismissedKey !== bannerKey);

  useEffect(() => {
    if (!visible || !isRingingForMe) {
      pulse.setValue(0);
      return;
    }
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 750, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 750, useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [isRingingForMe, pulse, visible]);

  useEffect(() => {
    if (!visible || !isRingingForMe || !bannerKey) return;
    if (lastVibratedBannerRef.current === bannerKey) return;
    lastVibratedBannerRef.current = bannerKey;
    haptics.voiceIncoming();
  }, [bannerKey, isRingingForMe, visible]);

  // Auto-hide low-friction multi-person broadcast after 6 seconds.
  useEffect(() => {
    if (!visible || !isActiveBroadcastForMe || !bannerKey) return;
    const timer = setTimeout(() => setDismissedKey(bannerKey), 6000);
    return () => clearTimeout(timer);
  }, [bannerKey, isActiveBroadcastForMe, visible]);

  if (!visible || !voiceRoomState) return null;

  const callerName =
    voiceRoomState.initiatorName ||
    roomState?.members.find(m => m.id === voiceRoomState.initiatorId)?.name ||
    voiceRoomState.participants[0]?.name ||
    '对方';

  const topOffset = compactTop ? Math.max(10, insets.top + 4) : Math.max(12, insets.top + 8);

  if (isRingingForMe) {
    return (
      <View pointerEvents="box-none" style={[styles.host, { top: topOffset }]} testID="语音邀请浮条">
        <View style={styles.ringCard}>
          {Platform.OS === 'ios' && (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.ringCardBlurClip]}>
              <BlurView tint="dark" intensity={38} style={StyleSheet.absoluteFill} />
            </View>
          )}
          <View style={styles.ringHeader}>
            <View style={styles.callerRow}>
              <View style={styles.iconWrap}>
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.iconHalo,
                    {
                      opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.8] }),
                      transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.25] }) }],
                    },
                  ]}
                />
                <PhoneIncoming size={16} color={APP_ACCENT} />
              </View>
              <View style={styles.copy}>
                <Text numberOfLines={1} style={styles.title}>
                  {callerName} 邀请你开启语音
                </Text>
                <Text numberOfLines={1} style={styles.subtitle}>
                  原地接听，不打断当前页面与观影
                </Text>
              </View>
            </View>
            <Pressable
              onPress={() => {
                setDismissedKey(bannerKey);
                void declineVoice();
              }}
              hitSlop={8}
              style={styles.closeBtn}
              accessibilityLabel="暂不接听语音"
            >
              <X size={16} color="#A1A1AA" />
            </Pressable>
          </View>

          <View style={styles.actions}>
            <Pressable
              onPress={() => {
                haptics.selection();
                setDismissedKey(bannerKey);
                void declineVoice();
              }}
              style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
              testID="语音邀请暂不按钮"
            >
              <Text style={styles.secondaryText}>暂不</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                haptics.impact('light');
                setDismissedKey(bannerKey);
                void acceptVoice(true);
              }}
              style={({ pressed }) => [styles.listenBtn, pressed && styles.pressed]}
              testID="语音邀请仅收听按钮"
            >
              <MicOff size={13} color="#FDA4AF" />
              <Text style={styles.listenText}>仅收听</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                haptics.impact('light');
                setDismissedKey(bannerKey);
                void acceptVoice(false);
              }}
              style={({ pressed }) => [styles.acceptBtn, pressed && styles.pressed]}
              testID="语音邀请接听按钮"
            >
              <Mic size={13} color="#FFFFFF" />
              <Text style={styles.acceptText}>接听</Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View pointerEvents="box-none" style={[styles.host, { top: topOffset }]} testID="语音广播浮条">
      <View style={styles.broadcastPill}>
        {Platform.OS === 'ios' && (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.broadcastBlurClip]}>
            <BlurView tint="dark" intensity={34} style={StyleSheet.absoluteFill} />
          </View>
        )}
        <View style={styles.broadcastInfo}>
          <View style={styles.liveDot} />
          <Text numberOfLines={1} style={styles.broadcastText}>
            {callerName} 正在语音中{occupiedCount > 1 ? `（${occupiedCount}人）` : ''}
          </Text>
        </View>
        <View style={styles.broadcastActions}>
          <Pressable
            onPress={() => {
              haptics.impact('light');
              setDismissedKey(bannerKey);
              void requestVoice(true);
            }}
            style={({ pressed }) => [styles.miniListenBtn, pressed && styles.pressed]}
          >
            <MicOff size={12} color="#FDA4AF" />
            <Text style={styles.miniListenText}>仅听</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              haptics.impact('light');
              setDismissedKey(bannerKey);
              void requestVoice(false);
            }}
            style={({ pressed }) => [styles.miniJoinBtn, pressed && styles.pressed]}
          >
            <Mic size={12} color="#FFFFFF" />
            <Text style={styles.miniJoinText}>加入</Text>
          </Pressable>
          <Pressable
            onPress={() => setDismissedKey(bannerKey)}
            hitSlop={8}
            style={styles.closeBtn}
            accessibilityLabel="收起语音提示"
          >
            <X size={14} color="#A1A1AA" />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: 12,
    right: 12,
    alignItems: 'center',
    zIndex: 9990,
  },
  ringCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 18,
    backgroundColor: Platform.OS === 'ios' ? 'rgba(20, 20, 24, 0.72)' : 'rgba(20, 20, 24, 0.96)',
    borderWidth: 1,
    borderColor: 'rgba(249, 115, 22, 0.42)',
    paddingHorizontal: 14,
    paddingVertical: 11,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.48,
    shadowRadius: 16,
    elevation: 12,
  },
  ringCardBlurClip: {
    borderRadius: 18,
    overflow: 'hidden',
  },
  ringHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  callerRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(249, 115, 22, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(249, 115, 22, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconHalo: {
    position: 'absolute',
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    borderColor: 'rgba(249, 115, 22, 0.55)',
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  subtitle: {
    color: '#A1A1AA',
    fontSize: 11,
    marginTop: 1,
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    marginTop: 10,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
  },
  secondaryBtn: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: {
    color: '#D4D4D8',
    fontSize: 12,
    fontWeight: '600',
  },
  listenBtn: {
    height: 32,
    paddingHorizontal: 11,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  listenText: {
    color: '#F4F4F5',
    fontSize: 12,
    fontWeight: '600',
  },
  acceptBtn: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#22C55E',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  acceptText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  broadcastPill: {
    maxWidth: 400,
    width: '100%',
    borderRadius: 22,
    backgroundColor: Platform.OS === 'ios' ? 'rgba(20, 20, 24, 0.72)' : 'rgba(20, 20, 24, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(74, 222, 128, 0.35)',
    paddingVertical: 7,
    paddingLeft: 12,
    paddingRight: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.42,
    shadowRadius: 12,
    elevation: 10,
  },
  broadcastBlurClip: {
    borderRadius: 22,
    overflow: 'hidden',
  },
  broadcastInfo: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#4ADE80',
  },
  broadcastText: {
    flex: 1,
    color: '#F4F4F5',
    fontSize: 12,
    fontWeight: '600',
  },
  broadcastActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  miniListenBtn: {
    height: 28,
    paddingHorizontal: 9,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  miniListenText: {
    color: '#E4E4E7',
    fontSize: 11,
    fontWeight: '600',
  },
  miniJoinBtn: {
    height: 28,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: '#22C55E',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  miniJoinText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.78,
  },
});
