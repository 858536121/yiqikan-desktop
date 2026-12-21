import React, { useState, useRef, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Animated,
  Keyboard,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { X, Send, Copy, Users, Crown, Mic } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { haptics } from '../../services/haptics';
import { socketService } from '../../services/socket';
import { useRoomStore } from '../../store/useRoomStore';
import { useVoice } from '../../services/voice-service';
import { roomInvite } from '../../services/room-invite';
import { resolveWebUrl } from '../../services/environment';
import { useChatKeyboard } from '../../hooks/use-chat-keyboard';

interface LandscapeDrawerProps {
  visible: boolean;
  onClose: () => void;
  onShowToast?: (msg: string) => void;
  isHost?: boolean;
}

const QUICK_DANMAKU_CHIPS = [
  '哈哈哈哈',
  '666',
  '前方高能！',
  '暂停下',
  '笑死我了',
  '太甜了吧❤️',
  '👍',
  '神作！',
];

const DRAWER_WIDTH = 320;

export function LandscapeDrawer({
  visible,
  onClose,
  onShowToast,
  isHost = false,
}: LandscapeDrawerProps) {
  const insets = useSafeAreaInsets();
  const roomState = useRoomStore((state) => state.roomState);
  const chatMessages = useRoomStore((state) => state.chatMessages);
  const roomId = roomState?.id || '';
  const myUserId = socketService.getUserId();
  const { voiceStatus, stats } = useVoice();

  const [inputMessage, setInputMessage] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const sendingRef = useRef(false);
  const [mounted, setMounted] = useState(visible);
  const keyboard = useChatKeyboard(visible);

  const slideAnim = useRef(new Animated.Value(DRAWER_WIDTH)).current;
  const backdropAnim = useRef(new Animated.Value(0)).current;
  const scrollViewRef = useRef<ScrollView>(null);

  // 动画控制：滑入与滑出
  useEffect(() => {
    if (visible) {
      setMounted(true);
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: 240,
          useNativeDriver: true,
        }),
        Animated.timing(backdropAnim, {
          toValue: 1,
          duration: 240,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: DRAWER_WIDTH,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.timing(backdropAnim, {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start(() => {
        setMounted(false);
      });
    }
  }, [visible, slideAnim, backdropAnim]);

  const scrollToLatest = (animated: boolean) => {
    requestAnimationFrame(() => {
      scrollViewRef.current?.scrollToEnd({ animated });
    });
  };

  // 新消息到达、抽屉打开或键盘弹出/收起时稳定滚动到最新消息底部
  useEffect(() => {
    if (!visible || !mounted) return;
    const timer = setTimeout(() => {
      scrollToLatest(true);
    }, 60);
    return () => clearTimeout(timer);
  }, [chatMessages, visible, mounted, keyboard.visible]);

  if (!mounted) return null;

  // 发送自定义消息
  const sendMessage = async (text: string, draft?: string) => {
    if (!text || !roomId || sendingRef.current) return;
    sendingRef.current = true; setSendError(null);
    try {
      await socketService.sendChatMessage(roomId, text);
      if (draft !== undefined && useRoomStore.getState().roomState?.id === roomId) {
        setInputMessage(current => current === draft ? '' : current);
      }
    } catch (error) { setSendError((error as Error).message); }
    finally { sendingRef.current = false; }
  };
  const handleSend = () => sendMessage(inputMessage.trim(), inputMessage);

  // 点击快捷短语直接发送，免唤起键盘
  const handleSendQuickChip = (text: string) => {
    haptics.selection();
    void sendMessage(text);
  };

  // 复制房间邀请口令
  const handleCopyRoomInfo = async () => {
    if (!roomId) return;
    try {
      const shareText = roomInvite(roomId, Boolean(roomState?.hasPassword), useRoomStore.getState().savedPassword, resolveWebUrl());
      await Clipboard.setStringAsync(shareText);
      haptics.notify('success');
      onShowToast?.('邀请已复制，可发给 TA');
    } catch {
      onShowToast?.('复制失败，请手动记录房间号');
    }
  };

  const memberCount = roomState?.members?.length || 1;
  const isSpeaking = (stats.isLocalSpeaking || stats.isRemoteSpeaking) && voiceStatus === 'connected';
  const hasInputText = inputMessage.trim().length > 0;
  const safeRightOffset = insets.right > 0 ? Math.min(insets.right, 14) : 0;

  // 点击左侧画面空白区：若键盘已弹出先收起键盘继续透着看聊天，否则收起抽屉
  const handleBackdropPress = () => {
    if (keyboard.visible) {
      Keyboard.dismiss();
      return;
    }
    onClose();
  };

  return (
    <View style={styles.fullscreenOverlay} pointerEvents="box-none">
      {/* 左侧全透明区域：保持视频 100% 原画亮度，轻点收起键盘或抽屉 */}
      <Animated.View
        style={[styles.backdrop, { opacity: backdropAnim }]}
        pointerEvents={visible ? 'auto' : 'none'}
      >
        <TouchableOpacity
          style={styles.backdropTouch}
          activeOpacity={1}
          onPress={handleBackdropPress}
          accessibilityLabel={keyboard.visible ? '收起键盘' : '收起聊天抽屉'}
        />
      </Animated.View>

      {/* 右侧无硬边界渐变通透抽屉主体 */}
      <Animated.View
        style={[
          styles.drawerContainer,
          { transform: [{ translateX: slideAnim }] },
        ]}
      >
        <LinearGradient
          pointerEvents="none"
          colors={[
            'rgba(9, 11, 16, 0)',
            'rgba(9, 11, 16, 0.34)',
            'rgba(9, 11, 16, 0.54)',
            'rgba(9, 11, 16, 0.72)',
          ]}
          locations={[0, 0.16, 0.48, 1]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />

        <View style={[styles.drawerInner, { paddingBottom: keyboard.inset }]} onLayout={keyboard.onLayout}>
          {/* 1. 顶部极简透明状态头（横屏键盘弹起时自动收起，最大化留出视频与消息视野） */}
          {!keyboard.visible && (
            <View style={styles.header}>
              <View style={styles.headerLeftGroup}>
                {/* 房间号胶囊（支持点击复制） */}
                <TouchableOpacity
                  style={styles.roomBadge}
                  activeOpacity={0.7}
                  onPress={handleCopyRoomInfo}
                  testID="landscape-copy-invite"
                  accessibilityLabel="复制房间邀请"
                >
                  <View style={styles.roomLiveDot} />
                  <Text style={styles.roomBadgeText}>房间 {roomId}</Text>
                  <Copy size={11} color="rgba(255, 255, 255, 0.65)" style={{ marginLeft: 4 }} />
                </TouchableOpacity>

                {/* 在线人数 */}
                <View style={styles.memberBadge}>
                  <Users size={11.5} color="rgba(255, 255, 255, 0.72)" style={styles.badgeIcon} />
                  <Text style={styles.memberBadgeText}>{memberCount}人</Text>
                </View>

                {/* 语音中说话提示 */}
                {isSpeaking && (
                  <View style={styles.speakingBadge}>
                    <Mic size={11} color="#4ADE80" style={styles.badgeIcon} />
                    <Text style={styles.speakingBadgeText}>语音中</Text>
                  </View>
                )}
              </View>

              {/* 右上角贴角半透明关闭按钮 */}
              <TouchableOpacity
                style={[
                  styles.cornerCloseBtn,
                  safeRightOffset > 0 && { paddingRight: safeRightOffset },
                ]}
                onPress={onClose}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                activeOpacity={0.7}
                accessibilityLabel="关闭聊天抽屉"
              >
                <X size={17} color="rgba(255, 255, 255, 0.85)" />
              </TouchableOpacity>
            </View>
          )}

          {/* 2. 中部通透互动流 (Chat & Events) */}
          <ScrollView
            ref={scrollViewRef}
            style={styles.chatScroll}
            contentContainerStyle={styles.chatContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => {
              if (visible && mounted) scrollToLatest(false);
            }}
          >
            {chatMessages.length === 0 ? (
              <View style={styles.emptyStateContainer}>
                <Text style={styles.emptyStateText}>暂无弹幕与互动消息</Text>
                <Text style={styles.emptyStateSubText}>可边看剧边发消息，点击左侧画面收起</Text>
              </View>
            ) : (
              chatMessages.map((msg, index) => {
                const isSystem = (msg as any).kind === 'system';
                const isMe = msg.actorId === myUserId;
                const isHostSender = msg.actorId && roomState?.hostId === msg.actorId;

                // 系统消息（进房、改进度等）以轻量居中微透胶囊显示
                if (isSystem) {
                  return (
                    <View key={msg.id || `sys_${index}`} style={styles.systemMsgContainer}>
                      <Text style={styles.systemMsgText}>{msg.message}</Text>
                    </View>
                  );
                }

                return (
                  <View
                    key={msg.id || `chat_${index}`}
                    style={[styles.msgRow, isMe && styles.msgRowMe]}
                  >
                    <View style={styles.msgHeader}>
                      {isHostSender && (
                        <View style={styles.hostPill}>
                          <Crown size={9.5} color="#FDBA74" style={{ marginRight: 2 }} />
                          <Text style={styles.hostPillText}>房主</Text>
                        </View>
                      )}
                      <Text style={[styles.senderName, isMe && styles.senderNameMe]} numberOfLines={1}>
                        {isMe ? '我' : msg.actorName || '成员'}
                      </Text>
                    </View>
                    <View style={[styles.msgBubble, isMe ? styles.msgBubbleMe : styles.msgBubbleOther]}>
                      <Text style={[styles.msgText, isMe && styles.msgTextMe]}>
                        {msg.message}
                      </Text>
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>

          {/* 3. 底部快捷反应短语胶囊 (免打字，键盘弹出时自动收起保全聊天视野) */}
          {!keyboard.visible && (
            <View style={styles.quickChipsWrapper}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.quickChipsContent}
                keyboardShouldPersistTaps="handled"
              >
                {QUICK_DANMAKU_CHIPS.map((chip, idx) => (
                  <TouchableOpacity
                    key={`chip_${idx}`}
                    style={styles.quickChip}
                    activeOpacity={0.7}
                    onPress={() => handleSendQuickChip(chip)}
                  >
                    <Text style={styles.quickChipText}>{chip}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {/* 4. 底部轻量透明输入条（键盘弹起时紧凑贴合键盘上方，随时边播边打字） */}
          {!!sendError && (
            <Text accessibilityRole="alert" style={styles.sendErrorText}>
              {sendError}
            </Text>
          )}
          <View style={[styles.inputBar, safeRightOffset > 0 && { paddingRight: safeRightOffset }]}>
            <TextInput
              style={styles.inputField}
              placeholder="边看边聊，发一条弹幕..."
              placeholderTextColor="rgba(255, 255, 255, 0.48)"
              value={inputMessage}
              onChangeText={value => { setInputMessage(value); setSendError(null); }}
              returnKeyType="send"
              onSubmitEditing={handleSend}
              maxLength={120}
              disableFullscreenUI={true}
              keyboardAppearance="dark"
              cursorColor="#F97316"
              selectionColor="#F97316"
              testID="横屏弹幕输入框"
              accessibilityLabel="横屏弹幕输入框"
            />

            <TouchableOpacity
              style={[
                styles.sendBtn,
                hasInputText && styles.sendBtnActive,
              ]}
              onPress={handleSend}
              disabled={!hasInputText}
              activeOpacity={0.75}
              testID="横屏弹幕发送按钮"
              accessibilityLabel="横屏弹幕发送按钮"
            >
              <Send
                size={15}
                color={hasInputText ? '#fff' : 'rgba(255, 255, 255, 0.42)'}
              />
            </TouchableOpacity>
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  fullscreenOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    zIndex: 100, // 高于全屏 HUD
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  backdropTouch: {
    flex: 1,
  },
  drawerContainer: {
    width: DRAWER_WIDTH,
    height: '100%',
    backgroundColor: 'transparent',
  },
  drawerInner: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    paddingLeft: 18,
  },
  // 顶部极简透明状态头
  header: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 4,
    paddingRight: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255, 255, 255, 0.10)',
  },
  headerLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  roomLiveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#F97316',
    marginRight: 5,
  },
  roomBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(14, 16, 22, 0.42)',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 190, 140, 0.34)',
  },
  roomBadgeText: {
    color: '#FDBA74',
    fontSize: 11.5,
    fontWeight: '600',
    textShadowColor: 'rgba(0, 0, 0, 0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  memberBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(14, 16, 22, 0.36)',
    paddingHorizontal: 7,
    paddingVertical: 3.5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  memberBadgeText: {
    color: 'rgba(255, 255, 255, 0.82)',
    fontSize: 11,
    fontWeight: '500',
    textShadowColor: 'rgba(0, 0, 0, 0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  speakingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(20, 42, 30, 0.52)',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(74, 222, 128, 0.42)',
  },
  speakingBadgeText: {
    color: '#86EFAC',
    fontSize: 10.5,
    fontWeight: '600',
  },
  badgeIcon: {
    marginRight: 3.5,
  },
  // 右上角轻量关闭按钮
  cornerCloseBtn: {
    width: 42,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // 聊天流
  chatScroll: {
    flex: 1,
  },
  chatContent: {
    paddingLeft: 4,
    paddingRight: 12,
    paddingVertical: 10,
    gap: 8,
  },
  emptyStateContainer: {
    paddingVertical: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyStateText: {
    color: 'rgba(255, 255, 255, 0.72)',
    fontSize: 12.5,
    fontWeight: '500',
    marginBottom: 4,
    textShadowColor: 'rgba(0, 0, 0, 0.72)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  emptyStateSubText: {
    color: 'rgba(255, 255, 255, 0.48)',
    fontSize: 11,
    textShadowColor: 'rgba(0, 0, 0, 0.72)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  systemMsgContainer: {
    alignSelf: 'center',
    backgroundColor: 'rgba(12, 14, 20, 0.42)',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    marginVertical: 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.10)',
  },
  systemMsgText: {
    color: 'rgba(255, 255, 255, 0.78)',
    fontSize: 10.5,
    textShadowColor: 'rgba(0, 0, 0, 0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  msgRow: {
    alignItems: 'flex-start',
  },
  msgRowMe: {
    alignItems: 'flex-end',
  },
  msgHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2.5,
    gap: 4,
  },
  hostPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(249, 115, 22, 0.24)',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(253, 186, 116, 0.35)',
  },
  hostPillText: {
    color: '#FDBA74',
    fontSize: 9.5,
    fontWeight: '600',
  },
  senderName: {
    color: 'rgba(255, 255, 255, 0.76)',
    fontSize: 10.5,
    fontWeight: '500',
    maxWidth: 160,
    textShadowColor: 'rgba(0, 0, 0, 0.78)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  senderNameMe: {
    color: 'rgba(253, 186, 116, 0.92)',
  },
  msgBubble: {
    maxWidth: '90%',
    paddingHorizontal: 10.5,
    paddingVertical: 6.5,
    borderRadius: 13,
    borderWidth: StyleSheet.hairlineWidth,
  },
  msgBubbleOther: {
    backgroundColor: 'rgba(14, 16, 22, 0.50)',
    borderColor: 'rgba(255, 255, 255, 0.14)',
    borderTopLeftRadius: 4,
  },
  msgBubbleMe: {
    backgroundColor: 'rgba(234, 88, 12, 0.64)',
    borderColor: 'rgba(255, 198, 160, 0.30)',
    borderTopRightRadius: 4,
  },
  msgText: {
    color: 'rgba(255, 255, 255, 0.96)',
    fontSize: 12.5,
    lineHeight: 17.5,
    textShadowColor: 'rgba(0, 0, 0, 0.55)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  msgTextMe: {
    color: '#fff',
    fontWeight: '500',
  },
  // 底部快捷短语胶囊
  quickChipsWrapper: {
    height: 34,
    justifyContent: 'center',
  },
  quickChipsContent: {
    paddingLeft: 4,
    paddingRight: 12,
    alignItems: 'center',
    gap: 6,
  },
  quickChip: {
    backgroundColor: 'rgba(14, 16, 22, 0.44)',
    paddingHorizontal: 9.5,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  quickChipText: {
    color: 'rgba(255, 255, 255, 0.88)',
    fontSize: 11,
    fontWeight: '500',
    textShadowColor: 'rgba(0, 0, 0, 0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  sendErrorText: {
    color: '#FCA5A5',
    fontSize: 11.5,
    paddingHorizontal: 6,
    paddingVertical: 4,
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  // 底部轻透明输入条
  inputBar: {
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 4,
    paddingRight: 10,
    gap: 7,
  },
  inputField: {
    flex: 1,
    height: 34,
    backgroundColor: 'rgba(14, 16, 22, 0.52)',
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 12,
    color: '#fff',
    fontSize: 12.5,
  },
  sendBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(14, 16, 22, 0.48)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnActive: {
    backgroundColor: 'rgba(249, 115, 22, 0.88)',
    borderColor: 'rgba(255, 198, 160, 0.45)',
  },
});
