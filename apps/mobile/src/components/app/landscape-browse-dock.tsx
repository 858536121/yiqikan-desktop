import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ChevronLeft,
  ChevronRight,
  Maximize,
  MessageSquareText,
  Mic,
  MicOff,
  RotateCw,
} from 'lucide-react-native';
import { RotateToPortraitIcon } from '../icons/ScreenRotationIcons';
import { haptics } from '../../services/haptics';
import { APP_ACCENT, ROOM_SPEAKING, appControlColors as colors } from '../../theme/colors';

const AUTO_COLLAPSE_MS = 5000;
const EDGE_MARGIN = 10;
const VERTICAL_MARGIN = 14;

export interface LandscapeBrowseDockProps {
  visible: boolean;
  hasVideo: boolean;
  inRoom: boolean;
  canNavigate: boolean;
  canGoBack: boolean;
  unreadChatCount?: number;
  showMic?: boolean;
  isMuted?: boolean;
  isSpeaking?: boolean;
  isVoiceReconnecting?: boolean;
  onExitLandscapeBrowse: () => void;
  onEnterFullscreen: () => void;
  onOpenChat: () => void;
  onToggleMute?: () => void;
  onGoBack: () => void;
  onReload: () => void;
}

export function LandscapeBrowseDock({
  visible,
  hasVideo,
  inRoom,
  canNavigate,
  canGoBack,
  unreadChatCount = 0,
  showMic = false,
  isMuted = false,
  isSpeaking = false,
  isVoiceReconnecting = false,
  onExitLandscapeBrowse,
  onEnterFullscreen,
  onOpenChat,
  onToggleMute,
  onGoBack,
  onReload,
}: LandscapeBrowseDockProps) {
  const insets = useSafeAreaInsets();
  const [expanded, setExpanded] = useState(true);
  const [edge, setEdge] = useState<'left' | 'right'>('right');
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const [size, setSize] = useState({ width: 0, height: 0 });

  const pan = useRef(new Animated.ValueXY()).current;
  const placement = useRef({ edge: 'right' as 'left' | 'right', ratio: 0.34 });
  const origin = useRef({ x: 0, y: 0 });
  const dragging = useRef(false);
  const suppressUntil = useRef(0);
  const geometry = useRef({ minX: 0, maxX: 0, minY: 0, maxY: 0 });
  const collapseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const leftPad = Math.max(EDGE_MARGIN, insets.left + 6);
  const rightPad = Math.max(EDGE_MARGIN, insets.right + 6);
  const topPad = Math.max(VERTICAL_MARGIN, insets.top + 8);
  const bottomPad = Math.max(VERTICAL_MARGIN, insets.bottom + 8);

  const minX = Math.min(leftPad, Math.max(0, (bounds.width - size.width) / 2));
  const maxX = Math.max(minX, bounds.width - size.width - rightPad);
  const minY = Math.min(topPad, Math.max(0, (bounds.height - size.height) / 2));
  const maxY = Math.max(minY, bounds.height - size.height - bottomPad);
  geometry.current = { minX, maxX, minY, maxY };

  const clearCollapseTimer = () => {
    if (collapseTimer.current) {
      clearTimeout(collapseTimer.current);
      collapseTimer.current = null;
    }
  };

  const scheduleCollapse = () => {
    clearCollapseTimer();
    collapseTimer.current = setTimeout(() => {
      if (!dragging.current) setExpanded(false);
    }, AUTO_COLLAPSE_MS);
  };

  // Start expanded whenever landscape browse becomes visible so the "竖屏" exit
  // button is immediately visible and never hidden behind a mystery icon.
  useEffect(() => {
    if (!visible) {
      clearCollapseTimer();
      return;
    }
    setExpanded(true);
    scheduleCollapse();
    return clearCollapseTimer;
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    if (expanded) scheduleCollapse();
    else clearCollapseTimer();
    return clearCollapseTimer;
  }, [expanded, visible]);

  const clamp = (dx: number, dy: number) => {
    const g = geometry.current;
    return {
      x: Math.min(g.maxX, Math.max(g.minX, origin.current.x + dx)),
      y: Math.min(g.maxY, Math.max(g.minY, origin.current.y + dy)),
    };
  };

  const finishDrag = (dx: number, dy: number) => {
    const g = geometry.current;
    const next = clamp(dx, dy);
    const nextEdge: 'left' | 'right' = next.x < (g.minX + g.maxX) / 2 ? 'left' : 'right';
    placement.current = {
      edge: nextEdge,
      ratio: g.maxY > g.minY ? (next.y - g.minY) / (g.maxY - g.minY) : 0.34,
    };
    setEdge(nextEdge);
    dragging.current = false;
    suppressUntil.current = Date.now() + 160;
    haptics.selection();
    Animated.spring(pan, {
      toValue: { x: nextEdge === 'left' ? g.minX : g.maxX, y: next.y },
      damping: 24,
      stiffness: 260,
      mass: 0.8,
      useNativeDriver: false,
    }).start();
    if (expanded) scheduleCollapse();
  };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponderCapture: (_event, gesture) =>
        Math.abs(gesture.dx) > 6 || Math.abs(gesture.dy) > 6,
      onPanResponderGrant: () => {
        dragging.current = true;
        clearCollapseTimer();
        pan.stopAnimation((value) => {
          origin.current = value;
        });
      },
      onPanResponderMove: (_event, gesture) => {
        pan.setValue(clamp(gesture.dx, gesture.dy));
      },
      onPanResponderRelease: (_event, gesture) => finishDrag(gesture.dx, gesture.dy),
      onPanResponderTerminate: (_event, gesture) => finishDrag(gesture.dx, gesture.dy),
    }),
  ).current;

  useEffect(() => {
    if (!bounds.width || !size.width) return;
    pan.stopAnimation();
    dragging.current = false;
    const g = geometry.current;
    pan.setValue({
      x: placement.current.edge === 'left' ? g.minX : g.maxX,
      y: g.minY + placement.current.ratio * (g.maxY - g.minY),
    });
  }, [bounds.width, bounds.height, size.width, size.height, leftPad, rightPad, topPad, bottomPad, pan]);

  if (!visible) return null;

  const runAction = (action: () => void, keepOpen = false) => {
    if (dragging.current || Date.now() < suppressUntil.current) return;
    haptics.selection();
    action();
    if (keepOpen) scheduleCollapse();
  };

  const CollapseIcon = edge === 'right' ? ChevronRight : ChevronLeft;
  const ExpandIcon = edge === 'right' ? ChevronLeft : ChevronRight;
  const hasAlertDot = unreadChatCount > 0 || (showMic && isSpeaking && !isMuted);

  return (
    <View
      style={styles.overlay}
      pointerEvents="box-none"
      testID="横屏网页浮标范围"
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setBounds({ width, height });
      }}
    >
      <Animated.View
        {...responder.panHandlers}
        testID="横屏网页控制浮标"
        onLayout={(event) => {
          const { width, height } = event.nativeEvent.layout;
          setSize({ width, height });
        }}
        style={[
          styles.dockPosition,
          {
            opacity: bounds.width && size.width ? 1 : 0,
            transform: pan.getTranslateTransform(),
          },
        ]}
      >
        {expanded ? (
          <View style={styles.expandedDock} testID="横屏网页展开工具条">
            {/* 1. Primary unmistakable exit to portrait */}
            <Pressable
              testID="横屏网页返回竖屏按钮"
              accessibilityRole="button"
              accessibilityLabel="切回竖屏"
              accessibilityHint="退出横屏网页模式并返回竖屏浏览"
              onPress={() => runAction(onExitLandscapeBrowse)}
              style={({ pressed }) => [styles.actionBtn, styles.portraitBtn, pressed && styles.pressed]}
            >
              <RotateToPortraitIcon color={colors.ink} size={19} />
              <Text style={styles.portraitLabel}>竖屏</Text>
            </Pressable>

            {/* 2. Smooth upgrade to pure video fullscreen when video is detected */}
            {hasVideo && (
              <>
                <View style={styles.divider} />
                <Pressable
                  testID="横屏网页进入全屏按钮"
                  accessibilityRole="button"
                  accessibilityLabel="视频全屏"
                  accessibilityHint="进入视频纯享全屏模式"
                  onPress={() => runAction(onEnterFullscreen)}
                  style={({ pressed }) => [styles.actionBtn, styles.fullscreenBtn, pressed && styles.pressed]}
                >
                  <Maximize color={APP_ACCENT} size={17} />
                  <Text style={styles.fullscreenLabel}>全屏</Text>
                </Pressable>
              </>
            )}

            {/* 3. Room chat drawer */}
            {inRoom && (
              <>
                <View style={styles.divider} />
                <Pressable
                  testID="横屏网页聊天按钮"
                  accessibilityRole="button"
                  accessibilityLabel={unreadChatCount > 0 ? `房间聊天，${unreadChatCount}条未读` : '房间聊天'}
                  onPress={() => runAction(onOpenChat)}
                  style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}
                >
                  <View style={styles.iconWrap}>
                    <MessageSquareText color="#E4E4E7" size={17} />
                    {unreadChatCount > 0 && <View style={styles.unreadDot} />}
                  </View>
                  <Text style={styles.actionLabel}>聊天</Text>
                </Pressable>
              </>
            )}

            {/* 4. Quick voice mute when voice call is active */}
            {showMic && onToggleMute && (
              <>
                <View style={styles.divider} />
                <Pressable
                  testID="横屏网页麦克风按钮"
                  accessibilityRole="button"
                  accessibilityLabel={isMuted ? '麦克风已静音，点击开麦' : '麦克风已开启，点击静音'}
                  disabled={isVoiceReconnecting}
                  onPress={() => runAction(onToggleMute, true)}
                  style={({ pressed }) => [
                    styles.actionBtn,
                    isVoiceReconnecting && styles.disabled,
                    pressed && styles.pressed,
                  ]}
                >
                  {isMuted ? (
                    <MicOff color={colors.watchControls.mutedMic} size={17} />
                  ) : (
                    <Mic color={isSpeaking ? ROOM_SPEAKING : '#E4E4E7'} size={17} />
                  )}
                  <Text style={[styles.actionLabel, isMuted && styles.mutedLabel]}>
                    {isMuted ? '静音' : '麦开'}
                  </Text>
                </Pressable>
              </>
            )}

            {/* 5. Compact browser navigation row */}
            {canNavigate && (
              <>
                <View style={styles.divider} />
                <View style={styles.navRow}>
                  <Pressable
                    testID="横屏网页后退按钮"
                    accessibilityRole="button"
                    accessibilityLabel="网页后退"
                    disabled={!canGoBack}
                    onPress={() => runAction(onGoBack, true)}
                    style={({ pressed }) => [
                      styles.navBtn,
                      !canGoBack && styles.disabled,
                      pressed && styles.pressed,
                    ]}
                  >
                    <ChevronLeft color="#D4D4D8" size={17} />
                  </Pressable>
                  <View style={styles.navDivider} />
                  <Pressable
                    testID="横屏网页刷新按钮"
                    accessibilityRole="button"
                    accessibilityLabel="刷新网页"
                    onPress={() => runAction(onReload, true)}
                    style={({ pressed }) => [styles.navBtn, pressed && styles.pressed]}
                  >
                    <RotateCw color="#D4D4D8" size={15} />
                  </Pressable>
                </View>
              </>
            )}

            {/* 6. Collapse to low-profile edge handle */}
            <View style={styles.divider} />
            <Pressable
              testID="收起横屏网页工具条"
              accessibilityRole="button"
              accessibilityLabel="收起横屏控制条"
              onPress={() => runAction(() => setExpanded(false))}
              style={({ pressed }) => [styles.collapseBtn, pressed && styles.pressed]}
            >
              <CollapseIcon color="rgba(255, 255, 255, 0.56)" size={14} />
              <Text style={styles.collapseLabel}>收起</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable
            testID="展开横屏网页工具条"
            accessibilityRole="button"
            accessibilityLabel="展开横屏控制，可切回竖屏或进入全屏"
            onPress={() => runAction(() => setExpanded(true))}
            style={({ pressed }) => [
              styles.collapsedPill,
              edge === 'left' ? styles.collapsedPillLeft : styles.collapsedPillRight,
              pressed && styles.collapsedPressed,
            ]}
          >
            <View style={styles.collapsedTopRow}>
              {edge === 'right' && <ExpandIcon color="rgba(255, 255, 255, 0.65)" size={12} />}
              <View style={styles.iconWrap}>
                <RotateToPortraitIcon color={colors.ink} size={17} />
                {hasAlertDot && (
                  <View
                    style={[
                      styles.collapsedDot,
                      unreadChatCount > 0 ? styles.collapsedDotUnread : styles.collapsedDotSpeaking,
                    ]}
                  />
                )}
              </View>
              {edge === 'left' && <ExpandIcon color="rgba(255, 255, 255, 0.65)" size={12} />}
            </View>
            <Text style={styles.collapsedLabel}>切屏</Text>
          </Pressable>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 45,
  },
  dockPosition: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  expandedDock: {
    width: 60,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: 'rgba(16, 17, 22, 0.86)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.36,
    shadowRadius: 12,
    elevation: 8,
  },
  actionBtn: {
    minHeight: 44,
    paddingVertical: 6,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  portraitBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  fullscreenBtn: {
    backgroundColor: 'rgba(249, 115, 22, 0.14)',
  },
  portraitLabel: {
    color: colors.ink,
    fontSize: 10.5,
    fontWeight: '700',
  },
  fullscreenLabel: {
    color: colors.accent,
    fontSize: 10.5,
    fontWeight: '700',
  },
  actionLabel: {
    color: 'rgba(255, 255, 255, 0.84)',
    fontSize: 10,
    fontWeight: '500',
  },
  mutedLabel: {
    color: colors.watchControls.mutedMic,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    marginHorizontal: 8,
  },
  iconWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadDot: {
    position: 'absolute',
    top: -2,
    right: -4,
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: APP_ACCENT,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 34,
  },
  navBtn: {
    flex: 1,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navDivider: {
    width: StyleSheet.hairlineWidth,
    height: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  collapseBtn: {
    height: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
  },
  collapseLabel: {
    color: 'rgba(255, 255, 255, 0.56)',
    fontSize: 9.5,
    fontWeight: '500',
  },
  collapsedPill: {
    minWidth: 44,
    paddingHorizontal: 7,
    paddingVertical: 8,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    backgroundColor: 'rgba(16, 17, 22, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  collapsedPillRight: {
    borderColor: 'rgba(255, 224, 200, 0.28)',
  },
  collapsedPillLeft: {
    borderColor: 'rgba(255, 224, 200, 0.28)',
  },
  collapsedTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  collapsedLabel: {
    color: 'rgba(250, 244, 238, 0.9)',
    fontSize: 9.5,
    fontWeight: '600',
  },
  collapsedDot: {
    position: 'absolute',
    top: -3,
    right: -3,
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  collapsedDotUnread: {
    backgroundColor: APP_ACCENT,
  },
  collapsedDotSpeaking: {
    backgroundColor: ROOM_SPEAKING,
  },
  pressed: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  collapsedPressed: {
    backgroundColor: 'rgba(28, 30, 38, 0.9)',
  },
  disabled: {
    opacity: 0.38,
  },
});
