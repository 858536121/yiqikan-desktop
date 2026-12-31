import React, { useRef } from 'react';
import { Modal, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { BlurView } from 'expo-blur';
import Slider from '@react-native-community/slider';
import { Mic, MicOff, PhoneOff, RotateCcw, Volume2, VolumeX, X } from 'lucide-react-native';
import { VOICE_VOLUME_DEFAULT, VOICE_VOLUME_MAX, VOICE_VOLUME_MIN } from '../../services/voice-types';
import { haptics } from '../../services/haptics';
import { MODAL_SUPPORTED_ORIENTATIONS } from '../../utils/modal-orientations';

const VOLUME_PRESETS: ReadonlyArray<{ label: string; value: number }> = [
  { label: '轻声 50%', value: 50 },
  { label: '标准 100%', value: 100 },
  { label: '放大 160%', value: 160 },
];

export interface VoiceVolumePopoverProps {
  visible: boolean;
  onClose: () => void;
  callVolume: number;
  onChangeCallVolume: (vol: number) => void;
  isMuted: boolean;
  onToggleMute: () => void;
  isDeafened: boolean;
  onToggleDeafen: () => void;
  onHangup?: () => void;
  compactLandscape?: boolean;
}

export const VoiceVolumePopover: React.FC<VoiceVolumePopoverProps> = ({
  visible,
  onClose,
  callVolume,
  onChangeCallVolume,
  isMuted,
  onToggleMute,
  isDeafened,
  onToggleDeafen,
  onHangup,
  compactLandscape = false,
}) => {
  const effectiveVolume = isDeafened ? 0 : callVolume;
  const lastSliderVolRef = useRef(effectiveVolume);
  const volumeHint = isDeafened
    ? '已闭听，开启收听后可调人声大小'
    : callVolume < 100
      ? '已压低人声，可拉大手机音量听清影片'
      : callVolume > 100
        ? '已增强对方人声（最大 200%）'
        : Platform.OS === 'ios'
          ? '影片声随手机音量键；觉得片源小可调低人声后拉大手机音量'
          : '影片声随手机音量键；可在此单独调低或放大对方人声';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      supportedOrientations={MODAL_SUPPORTED_ORIENTATIONS}
      onRequestClose={onClose}
    >
      <View style={[styles.overlay, compactLandscape && styles.overlayLandscape]}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
          accessibilityLabel="关闭弹窗背景"
        />
        <View
          style={[styles.dialog, compactLandscape && styles.dialogLandscape]}
          accessibilityViewIsModal={true}
          testID="语音设置弹窗"
        >
          {Platform.OS === 'ios' && (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.dialogBlurClip]}>
              <BlurView tint="dark" intensity={42} style={StyleSheet.absoluteFill} />
            </View>
          )}
          <View style={styles.header}>
            <Text style={styles.title} testID="语音通话控制标题" accessibilityLabel="语音通话控制">
              语音通话控制
            </Text>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              testID="语音设置关闭按钮"
              accessibilityLabel="语音设置关闭按钮"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <X size={18} color="#9CA3AF" />
            </TouchableOpacity>
          </View>

          <View style={styles.volumeCard}>
            <View style={styles.volumeTopRow}>
              <View style={styles.volumeTitleGroup}>
                {isDeafened || effectiveVolume === 0 ? (
                  <VolumeX size={15} color="#FB7185" />
                ) : (
                  <Volume2 size={15} color="#F97316" />
                )}
                <Text style={styles.sectionLabel}>对方人声音量</Text>
                <Text style={[styles.volumeBadge, isDeafened && styles.volumeBadgeMuted]}>
                  {isDeafened ? '已闭听' : `${callVolume}%`}
                </Text>
              </View>
              {!isDeafened && callVolume !== VOICE_VOLUME_DEFAULT && (
                <TouchableOpacity
                  style={styles.resetBtn}
                  onPress={() => { haptics.selection(); onChangeCallVolume(VOICE_VOLUME_DEFAULT); }}
                  activeOpacity={0.7}
                  accessibilityLabel="重置对方人声音量为 100%"
                >
                  <RotateCcw size={11} color="#D4D4D8" />
                  <Text style={styles.resetBtnText}>还原</Text>
                </TouchableOpacity>
              )}
            </View>

            <Slider
              style={styles.slider}
              minimumValue={VOICE_VOLUME_MIN}
              maximumValue={VOICE_VOLUME_MAX}
              step={5}
              value={effectiveVolume}
              minimumTrackTintColor={isDeafened ? '#71717A' : '#F97316'}
              maximumTrackTintColor="rgba(255, 255, 255, 0.16)"
              thumbTintColor={isDeafened ? '#A1A1AA' : '#F97316'}
              onValueChange={(value) => {
                const prev = lastSliderVolRef.current;
                lastSliderVolRef.current = value;
                if ((prev < VOICE_VOLUME_DEFAULT && value >= VOICE_VOLUME_DEFAULT)
                  || (prev > VOICE_VOLUME_DEFAULT && value <= VOICE_VOLUME_DEFAULT)) {
                  haptics.selection();
                } else if ((value === VOICE_VOLUME_MIN && prev !== VOICE_VOLUME_MIN)
                  || (value === VOICE_VOLUME_MAX && prev !== VOICE_VOLUME_MAX)) {
                  haptics.impact('light');
                }
                if (isDeafened && value > 0) onToggleDeafen();
                onChangeCallVolume(value);
              }}
              accessibilityLabel="对方人声音量滑块"
            />

            <View style={styles.presetRow}>
              {VOLUME_PRESETS.map((preset) => {
                const active = !isDeafened && Math.abs(callVolume - preset.value) <= 2;
                return (
                  <TouchableOpacity
                    key={preset.value}
                    style={[styles.presetBtn, active && styles.presetBtnActive]}
                    onPress={() => {
                      haptics.selection();
                      if (isDeafened) onToggleDeafen();
                      onChangeCallVolume(preset.value);
                    }}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel={`设置对方人声音量为 ${preset.label}`}
                  >
                    <Text style={[styles.presetText, active && styles.presetTextActive]}>
                      {preset.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.hintText}>{volumeHint}</Text>
          </View>

          <View style={styles.actionRow}>
            <TouchableOpacity
              style={[styles.actionPill, isMuted && styles.actionPillDanger]}
              onPress={() => { haptics.selection(); onToggleMute(); }}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={isMuted ? '取消静音麦克风' : '静音麦克风'}
            >
              {isMuted ? <MicOff size={15} color="#FB7185" /> : <Mic size={15} color="#E4E4E7" />}
              <Text style={[styles.actionPillText, isMuted && styles.actionPillTextDanger]}>
                {isMuted ? '已闭麦' : '麦克风开'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.actionPill, isDeafened && styles.actionPillDanger]}
              onPress={() => { haptics.selection(); onToggleDeafen(); }}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={isDeafened ? '关闭闭听' : '静音所有成员'}
            >
              {isDeafened ? <VolumeX size={15} color="#FB7185" /> : <Volume2 size={15} color="#E4E4E7" />}
              <Text style={[styles.actionPillText, isDeafened && styles.actionPillTextDanger]}>
                {isDeafened ? '已闭听' : '闭听对方'}
              </Text>
            </TouchableOpacity>

            {onHangup && (
              <TouchableOpacity
                style={[styles.actionPill, styles.hangupPill]}
                onPress={() => {
                  haptics.notify('warning');
                  onClose();
                  onHangup();
                }}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="挂断语音"
              >
                <PhoneOff size={15} color="#FB7185" />
                <Text style={styles.actionPillTextDanger}>挂断</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.58)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  overlayLandscape: {
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
    justifyContent: 'flex-start',
    alignItems: 'flex-end',
    paddingTop: 58,
    paddingRight: 20,
  },
  dialog: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: Platform.OS === 'ios' ? 'rgba(24, 24, 27, 0.74)' : '#18181B',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 20,
    elevation: 12,
  },
  dialogBlurClip: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  dialogLandscape: {
    maxWidth: 300,
    padding: 14,
    backgroundColor: Platform.OS === 'ios' ? 'rgba(20, 20, 24, 0.72)' : 'rgba(20, 20, 24, 0.94)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: {
    color: '#F4F4F5',
    fontSize: 15,
    fontWeight: '700',
  },
  closeBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  volumeCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  volumeTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  volumeTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionLabel: {
    color: '#E4E4E7',
    fontSize: 13,
    fontWeight: '600',
  },
  volumeBadge: {
    color: '#FB923C',
    fontSize: 12,
    fontWeight: '700',
    backgroundColor: 'rgba(249, 115, 22, 0.14)',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
    overflow: 'hidden',
  },
  volumeBadgeMuted: {
    color: '#FB7185',
    backgroundColor: 'rgba(251, 113, 133, 0.14)',
  },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
  },
  resetBtnText: {
    color: '#D4D4D8',
    fontSize: 11,
  },
  slider: {
    width: '100%',
    height: 34,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 2,
  },
  presetBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  presetBtnActive: {
    backgroundColor: 'rgba(249, 115, 22, 0.16)',
    borderColor: 'rgba(249, 115, 22, 0.5)',
  },
  presetText: {
    color: '#A1A1AA',
    fontSize: 11,
    fontWeight: '500',
  },
  presetTextActive: {
    color: '#FB923C',
    fontWeight: '700',
  },
  hintText: {
    color: '#9CA3AF',
    fontSize: 11,
    lineHeight: 15,
    marginTop: 10,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  actionPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
  },
  actionPillDanger: {
    backgroundColor: 'rgba(251, 113, 133, 0.14)',
    borderColor: 'rgba(251, 113, 133, 0.35)',
  },
  hangupPill: {
    flex: 0.72,
    backgroundColor: 'rgba(244, 63, 94, 0.14)',
    borderColor: 'rgba(244, 63, 94, 0.35)',
  },
  actionPillText: {
    color: '#E4E4E7',
    fontSize: 12,
    fontWeight: '600',
  },
  actionPillTextDanger: {
    color: '#FB7185',
    fontSize: 12,
    fontWeight: '600',
  },
});
