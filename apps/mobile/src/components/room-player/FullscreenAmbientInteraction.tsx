import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import {
  ROOM_REACTION_KINDS,
  ROOM_REACTION_MAX_BURST,
  ROOM_REACTION_META,
  ROOM_REACTION_RESONANCE_WINDOW_MS,
  type PartnerRelationType,
  type RoomReactionBroadcast,
  type RoomReactionKind,
} from '@yiqikan/shared';
import { fullscreenAmbientColors } from '../../theme/colors';
import { FULLSCREEN_HEADER_HEIGHT } from '../../webview/contracts';
import { socketService } from '../../services/socket';
import { haptics } from '../../services/haptics';
import { resolveWebUrl } from '../../services/environment';
import { avatarImageUrl } from '../../utils/profile-avatar';
import { useRoomStore } from '../../store/useRoomStore';
import { ProfileAvatarView } from '../app/profile-ui';
import {
  AmbientPetalSvg,
  AmbientReactionGlyph,
  AmbientTriggerGlyph,
} from './AmbientReactionArtwork';

export interface AmbientPeerInfo {
  id: string;
  name: string;
  avatarPath?: string | null;
}

interface FullscreenAmbientInteractionProps {
  /** Whether ambient reactions are enabled (receives in both portrait & fullscreen). */
  visible: boolean;
  /** Whether the player is currently in fullscreen (controls dock visibility & particle scale). */
  isFullscreen: boolean;
  dockHidden: boolean;
  showControls: boolean;
  roomId: string | null;
  myUserId: string | null;
  peerMember?: AmbientPeerInfo | null;
  isPeerSpeaking?: boolean;
  partnerRelationType?: PartnerRelationType | null;
}

interface FloatingParticle {
  id: string;
  kind: RoomReactionKind;
  variant: 'main' | 'petal';
  edge: 'left' | 'right';
  edgeOffset: number;
  startBottom: number;
  size: number;
  riseDistance: number;
  swayPrimary: number;
  swaySecondary: number;
  maxOpacity: number;
  tiltDeg: number;
  progress: Animated.Value;
}

interface WhisperState {
  id: string;
  text: string;
}

const MAX_ACTIVE_PARTICLES = 16;
const DOCK_AUTO_COLLAPSE_MS = 4500;
const EMIT_THROTTLE_MS = 280;
const RESONANCE_COOLDOWN_MS = 5000;
const IDLE_DOCK_OPACITY = 0.36;
const HUD_DOCK_OPACITY = 0.78;
const EXPANDED_DOCK_OPACITY = 0.96;
const BASE_DOCK_BOTTOM = 24;
const COLLAPSED_HEIGHT = 36;
const EXPANDED_CAPSULE_WIDTH = 276;
const HUD_BOTTOM_CLEARANCE = 82;
const HUD_TOP_CLEARANCE = FULLSCREEN_HEADER_HEIGHT + 8;

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(max, Math.max(min, value));
}

function shortName(name?: string | null, fallback = 'TA'): string {
  const trimmed = (name || '').trim();
  if (!trimmed) return fallback;
  return trimmed.length > 7 ? `${trimmed.slice(0, 7)}…` : trimmed;
}

function reactionButtonLabel(kind: RoomReactionKind, relationType?: PartnerRelationType | null): string {
  if (kind === 'hug' && relationType === 'buddy') return '贴贴';
  return ROOM_REACTION_META[kind].label;
}

const ReactionChipButton = memo(function ReactionChipButton({
  kind,
  label,
  onPress,
}: {
  kind: RoomReactionKind;
  label: string;
  onPress: (kind: RoomReactionKind) => void;
}) {
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const handlePress = () => {
    scaleAnim.stopAnimation();
    scaleAnim.setValue(0.82);
    Animated.spring(scaleAnim, {
      toValue: 1,
      friction: 5,
      tension: 260,
      useNativeDriver: true,
    }).start();
    onPress(kind);
  };

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={`发送${label}`}
      testID={`ambient-reaction-${kind}`}
      hitSlop={4}
      style={({ pressed }) => [
        styles.reactionBtn,
        pressed && styles.reactionBtnPressed,
      ]}
    >
      <Animated.View style={[styles.reactionBtnInner, { transform: [{ scale: scaleAnim }] }]}>
        <AmbientReactionGlyph kind={kind} size={20} opacity={0.94} />
        <Text style={styles.reactionLabel} numberOfLines={1}>
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
});

const FloatingParticleView = memo(function FloatingParticleView({
  particle,
}: {
  particle: FloatingParticle;
}) {
  const translateY = particle.progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -particle.riseDistance],
  });
  const translateX = particle.progress.interpolate({
    inputRange: [0, 0.25, 0.55, 0.82, 1],
    outputRange: [
      0,
      particle.swayPrimary,
      -particle.swaySecondary,
      particle.swayPrimary * 0.55,
      particle.swaySecondary * 0.3,
    ],
  });
  const scale = particle.progress.interpolate({
    inputRange: [0, 0.14, 0.55, 1],
    outputRange: [0.46, 1.06, 0.94, 0.7],
  });
  const opacity = particle.progress.interpolate({
    inputRange: [0, 0.12, 0.58, 0.86, 1],
    outputRange: [0, particle.maxOpacity, particle.maxOpacity * 0.86, particle.maxOpacity * 0.36, 0],
  });
  const rotate = particle.progress.interpolate({
    inputRange: [0, 0.35, 0.72, 1],
    outputRange: [
      `${-particle.tiltDeg}deg`,
      `${particle.tiltDeg}deg`,
      `${-particle.tiltDeg * 0.7}deg`,
      `${particle.tiltDeg * 0.5}deg`,
    ],
  });

  const horizontalPos =
    particle.edge === 'left'
      ? { left: particle.edgeOffset }
      : { right: particle.edgeOffset };

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.particleSlot,
        horizontalPos,
        {
          bottom: particle.startBottom,
          opacity,
          transform: [{ translateX }, { translateY }, { scale }, { rotate }],
        },
      ]}
    >
      {particle.variant === 'petal' ? (
        <AmbientPetalSvg size={particle.size} opacity={0.92} />
      ) : (
        <AmbientReactionGlyph kind={particle.kind} size={particle.size} opacity={0.95} />
      )}
    </Animated.View>
  );
});

export const FullscreenAmbientInteraction = memo(function FullscreenAmbientInteraction({
  visible,
  isFullscreen,
  dockHidden,
  showControls,
  roomId,
  myUserId,
  peerMember,
  isPeerSpeaking = false,
  partnerRelationType = null,
}: FullscreenAmbientInteractionProps) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [expanded, setExpanded] = useState(false);
  const [settledPos, setSettledPos] = useState({ x: 0, y: 0 });
  const [particles, setParticles] = useState<FloatingParticle[]>([]);
  const [whisper, setWhisper] = useState<WhisperState | null>(null);
  const [auraKind, setAuraKind] = useState<'poke' | 'hug' | 'resonance' | null>(null);

  const dockTranslateY = useRef(new Animated.Value(showControls ? -58 : 0)).current;
  const dragX = useRef(new Animated.Value(0)).current;
  const dragY = useRef(new Animated.Value(0)).current;
  const dragScale = useRef(new Animated.Value(1)).current;
  const dockOpacity = useRef(new Animated.Value(IDLE_DOCK_OPACITY)).current;
  const capsuleReveal = useRef(new Animated.Value(0)).current;
  const whisperOpacity = useRef(new Animated.Value(0)).current;
  const whisperTranslateY = useRef(new Animated.Value(-6)).current;
  const auraOpacity = useRef(new Animated.Value(0)).current;
  const speakingPulse = useRef(new Animated.Value(0)).current;

  const dockLeft = Math.max(16, insets.left + 8);
  const dockRightInset = Math.max(16, insets.right + 8);
  const dockTopInset = Math.max(16, insets.top + 8);
  const collapsedWidth = peerMember ? 70 : 36;

  const boundsRef = useRef({ minX: 0, maxX: 0, minY: 0, maxY: 0 });
  boundsRef.current = {
    minX: 0,
    maxX: Math.max(0, windowWidth - dockLeft - dockRightInset - collapsedWidth),
    minY: -Math.max(0, windowHeight - BASE_DOCK_BOTTOM - COLLAPSED_HEIGHT - dockTopInset),
    maxY: 0,
  };

  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;
  const restingOpacityRef = useRef(IDLE_DOCK_OPACITY);
  restingOpacityRef.current = dockHidden
    ? 0
    : expanded
      ? EXPANDED_DOCK_OPACITY
      : showControls
        ? HUD_DOCK_OPACITY
        : IDLE_DOCK_OPACITY;
  const dragPosRef = useRef({ x: 0, y: 0 });
  const dragStartRef = useRef({ x: 0, y: 0 });
  const isDraggingRef = useRef(false);
  const dragReleaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const settleDrag = useCallback(
    (animateEdgeSnap: boolean) => {
      const bounds = boundsRef.current;
      const current = dragPosRef.current;
      const finalX = clamp(current.x, bounds.minX, bounds.maxX);
      const finalY = clamp(current.y, bounds.minY, bounds.maxY);
      const needsEdgeSnap = animateEdgeSnap && (finalX !== current.x || finalY !== current.y);
      dragPosRef.current = { x: finalX, y: finalY };

      if (animateEdgeSnap) haptics.selection();

      if (needsEdgeSnap) {
        Animated.parallel([
          Animated.spring(dragX, {
            toValue: finalX,
            friction: 9,
            tension: 280,
            useNativeDriver: true,
          }),
          Animated.spring(dragY, {
            toValue: finalY,
            friction: 9,
            tension: 280,
            useNativeDriver: true,
          }),
        ]).start();
      } else {
        dragX.setValue(finalX);
        dragY.setValue(finalY);
      }

      Animated.parallel([
        Animated.timing(dragScale, {
          toValue: 1,
          duration: 120,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(dockOpacity, {
          toValue: restingOpacityRef.current,
          duration: 380,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start();

      setSettledPos({ x: finalX, y: finalY });
      dragReleaseTimerRef.current = setTimeout(() => {
        dragReleaseTimerRef.current = null;
        isDraggingRef.current = false;
      }, 80);
    },
    [dockOpacity, dragScale, dragX, dragY],
  );

  const dragPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onStartShouldSetPanResponderCapture: () => false,
      // Capture drag before child Pressables swallow touch moves on Android.
      onMoveShouldSetPanResponderCapture: (_evt, gs) =>
        !expandedRef.current && (Math.abs(gs.dx) > 4 || Math.abs(gs.dy) > 4),
      onMoveShouldSetPanResponder: (_evt, gs) =>
        !expandedRef.current && (Math.abs(gs.dx) > 4 || Math.abs(gs.dy) > 4),
      onShouldBlockNativeResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        if (dragReleaseTimerRef.current) {
          clearTimeout(dragReleaseTimerRef.current);
          dragReleaseTimerRef.current = null;
        }
        // Zero React setState during drag so Android renders at a locked 60fps.
        isDraggingRef.current = true;
        dragStartRef.current = { ...dragPosRef.current };
        dragX.stopAnimation();
        dragY.stopAnimation();
        Animated.parallel([
          Animated.timing(dragScale, {
            toValue: 1.06,
            duration: 90,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(dockOpacity, {
            toValue: 0.92,
            duration: 90,
            useNativeDriver: true,
          }),
        ]).start();
      },
      onPanResponderMove: (_evt, gs) => {
        const bounds = boundsRef.current;
        const nextX = clamp(dragStartRef.current.x + gs.dx, bounds.minX - 6, bounds.maxX + 6);
        const nextY = clamp(dragStartRef.current.y + gs.dy, bounds.minY - 6, bounds.maxY + 6);
        dragPosRef.current = { x: nextX, y: nextY };
        dragX.setValue(nextX);
        dragY.setValue(nextY);
      },
      onPanResponderRelease: () => settleDrag(true),
      onPanResponderTerminate: () => settleDrag(false),
    }),
  ).current;

  const seqRef = useRef(0);
  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const collapseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const whisperTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Coalesced network emit state so rapid taps feel silky without risking rate limits.
  const lastEmitAtRef = useRef(0);
  const pendingEmitRef = useRef<{
    roomId: string;
    kind: RoomReactionKind;
    count: number;
    timer: ReturnType<typeof setTimeout> | null;
  } | null>(null);

  // Dual-user sync resonance trackers.
  const lastSelfByKindRef = useRef<Partial<Record<RoomReactionKind, number>>>({});
  const lastPeerByKindRef = useRef<Partial<Record<RoomReactionKind, number>>>({});
  const lastResonanceAtRef = useRef(0);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timersRef.current.delete(id);
      fn();
    }, ms);
    timersRef.current.add(id);
    return id;
  }, []);

  const clearAllTimers = useCallback(() => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current.clear();
    if (collapseTimerRef.current) {
      clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
    if (whisperTimerRef.current) {
      clearTimeout(whisperTimerRef.current);
      whisperTimerRef.current = null;
    }
    if (pendingEmitRef.current?.timer) {
      clearTimeout(pendingEmitRef.current.timer);
      pendingEmitRef.current = null;
    }
    if (dragReleaseTimerRef.current) {
      clearTimeout(dragReleaseTimerRef.current);
      dragReleaseTimerRef.current = null;
    }
  }, []);

  const showWhisperPill = useCallback(
    (text: string, durationMs = 2100) => {
      if (whisperTimerRef.current) clearTimeout(whisperTimerRef.current);
      seqRef.current += 1;
      const next: WhisperState = { id: `wh_${seqRef.current}`, text };
      setWhisper(next);
      whisperOpacity.stopAnimation();
      whisperTranslateY.stopAnimation();
      whisperOpacity.setValue(0);
      whisperTranslateY.setValue(-6);
      Animated.parallel([
        Animated.timing(whisperOpacity, {
          toValue: 1,
          duration: 220,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(whisperTranslateY, {
          toValue: 0,
          duration: 240,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();

      whisperTimerRef.current = setTimeout(() => {
        whisperTimerRef.current = null;
        Animated.parallel([
          Animated.timing(whisperOpacity, {
            toValue: 0,
            duration: 360,
            easing: Easing.in(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(whisperTranslateY, {
            toValue: -4,
            duration: 360,
            useNativeDriver: true,
          }),
        ]).start(({ finished }) => {
          if (finished) {
            setWhisper((curr) => (curr?.id === next.id ? null : curr));
          }
        });
      }, durationMs);
    },
    [whisperOpacity, whisperTranslateY],
  );

  const triggerEdgeAura = useCallback(
    (kind: 'poke' | 'hug' | 'resonance') => {
      setAuraKind(kind);
      auraOpacity.stopAnimation();
      auraOpacity.setValue(0);
      const sequence =
        kind === 'resonance'
          ? Animated.sequence([
              Animated.timing(auraOpacity, {
                toValue: 0.72,
                duration: 420,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
              }),
              Animated.timing(auraOpacity, {
                toValue: 0.42,
                duration: 520,
                easing: Easing.inOut(Easing.sin),
                useNativeDriver: true,
              }),
              Animated.timing(auraOpacity, {
                toValue: 0.64,
                duration: 480,
                easing: Easing.inOut(Easing.sin),
                useNativeDriver: true,
              }),
              Animated.timing(auraOpacity, {
                toValue: 0,
                duration: 920,
                easing: Easing.in(Easing.quad),
                useNativeDriver: true,
              }),
            ])
          : kind === 'hug'
            ? Animated.sequence([
                Animated.timing(auraOpacity, {
                  toValue: 0.56,
                  duration: 580,
                  easing: Easing.out(Easing.sin),
                  useNativeDriver: true,
                }),
                Animated.timing(auraOpacity, {
                  toValue: 0.48,
                  duration: 420,
                  easing: Easing.inOut(Easing.sin),
                  useNativeDriver: true,
                }),
                Animated.timing(auraOpacity, {
                  toValue: 0,
                  duration: 960,
                  easing: Easing.inOut(Easing.quad),
                  useNativeDriver: true,
                }),
              ])
            : Animated.sequence([
                Animated.timing(auraOpacity, {
                  toValue: 0.58,
                  duration: 240,
                  easing: Easing.out(Easing.cubic),
                  useNativeDriver: true,
                }),
                Animated.timing(auraOpacity, {
                  toValue: 0.18,
                  duration: 240,
                  useNativeDriver: true,
                }),
                Animated.timing(auraOpacity, {
                  toValue: 0.46,
                  duration: 260,
                  useNativeDriver: true,
                }),
                Animated.timing(auraOpacity, {
                  toValue: 0,
                  duration: 620,
                  easing: Easing.in(Easing.quad),
                  useNativeDriver: true,
                }),
              ]);

      sequence.start(({ finished }) => {
        if (finished) setAuraKind(null);
      });
    },
    [auraOpacity],
  );

  const spawnSingleParticle = useCallback(
    (kind: RoomReactionKind, side: 'self' | 'peer', variant: 'main' | 'petal' = 'main') => {
      seqRef.current += 1;
      const id = `pt_${Date.now().toString(36)}_${seqRef.current}`;
      const progress = new Animated.Value(0);
      const isPetal = variant === 'petal';
      const directionSign = Math.random() > 0.5 ? 1 : -1;
      const dockCenterX = dockLeft + dragPosRef.current.x + collapsedWidth / 2;
      const dockOnRightHalf = isFullscreen && dockCenterX > windowWidth / 2;
      const edge: 'left' | 'right' =
        side === 'self'
          ? (dockOnRightHalf ? 'right' : 'left')
          : (dockOnRightHalf ? 'left' : 'right');

      const edgeBase = isFullscreen
        ? (edge === 'left' ? Math.max(24, insets.left + 16) : Math.max(26, insets.right + 18))
        : 14;
      const edgeSpread = isFullscreen ? 64 : 34;

      const selfBottomBase = clamp(
        BASE_DOCK_BOTTOM - dragPosRef.current.y + 18,
        showControls ? 86 : 42,
        Math.max(100, windowHeight - 170),
      );
      const startBottom = isFullscreen
        ? (side === 'self' ? selfBottomBase : (showControls ? 88 : 42)) + Math.round(Math.random() * 24)
        : 14 + Math.round(Math.random() * 18);

      const particle: FloatingParticle = {
        id,
        kind,
        variant,
        edge,
        edgeOffset: edgeBase + Math.round(Math.random() * edgeSpread),
        startBottom,
        size: isFullscreen
          ? (isPetal ? 13 + Math.round(Math.random() * 5) : 26 + Math.round(Math.random() * 7))
          : (isPetal ? 11 + Math.round(Math.random() * 3) : 20 + Math.round(Math.random() * 4)),
        riseDistance: isFullscreen
          ? (isPetal ? 155 : 185) + Math.round(Math.random() * 68)
          : (isPetal ? 82 : 102) + Math.round(Math.random() * 34),
        swayPrimary: directionSign * ((isFullscreen ? 10 : 6) + Math.round(Math.random() * (isFullscreen ? 14 : 8))),
        swaySecondary: directionSign * ((isFullscreen ? 8 : 5) + Math.round(Math.random() * (isFullscreen ? 12 : 7))),
        maxOpacity: isPetal ? 0.54 : 0.74,
        tiltDeg: isPetal ? 18 : 9,
        progress,
      };

      setParticles((prev) => {
        const next = prev.length >= MAX_ACTIVE_PARTICLES ? prev.slice(-(MAX_ACTIVE_PARTICLES - 1)) : prev;
        return [...next, particle];
      });

      const duration = (isPetal ? 2450 : 2850) + Math.round(Math.random() * 550);
      Animated.timing(progress, {
        toValue: 1,
        duration,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(() => {
        setParticles((prev) => prev.filter((item) => item.id !== id));
      });
    },
    [collapsedWidth, dockLeft, insets.left, insets.right, isFullscreen, showControls, windowHeight, windowWidth],
  );

  const spawnReactionVisuals = useCallback(
    (kind: RoomReactionKind, side: 'self' | 'peer', burst = 1) => {
      if (kind === 'poke') {
        triggerEdgeAura('poke');
        spawnSingleParticle('poke', side, 'main');
        return;
      }

      if (kind === 'hug') {
        triggerEdgeAura('hug');
      }

      const clampedBurst = Math.min(ROOM_REACTION_MAX_BURST, Math.max(1, burst));
      for (let i = 0; i < clampedBurst; i += 1) {
        const delay = i * 110;
        const launch = () => {
          spawnSingleParticle(kind, side, 'main');
          if (kind === 'flower') {
            scheduleTimer(() => spawnSingleParticle('flower', side, 'petal'), 90);
            if (i === 0) {
              scheduleTimer(() => spawnSingleParticle('flower', side, 'petal'), 210);
            }
          } else if (kind === 'heart' && i === 0) {
            scheduleTimer(() => spawnSingleParticle('heart', side, 'petal'), 140);
          }
        };
        if (delay === 0) launch();
        else scheduleTimer(launch, delay);
      }
    },
    [scheduleTimer, spawnSingleParticle, triggerEdgeAura],
  );

  const maybeTriggerResonance = useCallback(
    (kind: RoomReactionKind, source: 'self' | 'peer', now: number) => {
      if (now - lastResonanceAtRef.current < RESONANCE_COOLDOWN_MS) return;
      const counterpartTime =
        source === 'self' ? lastPeerByKindRef.current[kind] : lastSelfByKindRef.current[kind];
      if (!counterpartTime || now - counterpartTime > ROOM_REACTION_RESONANCE_WINDOW_MS) return;

      lastResonanceAtRef.current = now;
      haptics.ambientResonance();
      triggerEdgeAura('resonance');
      showWhisperPill('心有灵犀', 2100);
      if (roomId) {
        const label = reactionButtonLabel(kind, partnerRelationType);
        useRoomStore.getState().addLocalAmbientNote({
          roomId,
          key: `resonance:${kind}`,
          text: `心有灵犀 · 你们同时点了「${label}」`,
        });
      }

      // Symmetrical gentle drifting petals from both edges
      spawnSingleParticle(kind, 'self', 'petal');
      spawnSingleParticle(kind, 'peer', 'petal');
      scheduleTimer(() => {
        spawnSingleParticle('flower', 'self', 'petal');
        spawnSingleParticle('flower', 'peer', 'petal');
      }, 180);
    },
    [partnerRelationType, roomId, scheduleTimer, showWhisperPill, spawnSingleParticle, triggerEdgeAura],
  );

  const armAutoCollapse = useCallback(() => {
    if (collapseTimerRef.current) clearTimeout(collapseTimerRef.current);
    collapseTimerRef.current = setTimeout(() => {
      collapseTimerRef.current = null;
      setExpanded(false);
    }, DOCK_AUTO_COLLAPSE_MS);
  }, []);

  const emitCoalescedReaction = useCallback(
    (kind: RoomReactionKind) => {
      if (!roomId) return;
      const now = Date.now();
      const pending = pendingEmitRef.current;

      if (pending && pending.roomId === roomId && pending.kind === kind) {
        pending.count = Math.min(ROOM_REACTION_MAX_BURST, pending.count + 1);
        return;
      }

      if (pending?.timer) {
        clearTimeout(pending.timer);
        socketService.sendRoomReaction(pending.roomId, pending.kind, pending.count);
        lastEmitAtRef.current = now;
        pendingEmitRef.current = null;
      }

      const elapsed = now - lastEmitAtRef.current;
      if (elapsed >= EMIT_THROTTLE_MS) {
        lastEmitAtRef.current = now;
        socketService.sendRoomReaction(roomId, kind, 1);
        return;
      }

      const waitMs = EMIT_THROTTLE_MS - elapsed;
      const nextPending = {
        roomId,
        kind,
        count: 1,
        timer: setTimeout(() => {
          if (pendingEmitRef.current !== nextPending) return;
          pendingEmitRef.current = null;
          lastEmitAtRef.current = Date.now();
          socketService.sendRoomReaction(nextPending.roomId, nextPending.kind, nextPending.count);
        }, waitMs),
      };
      pendingEmitRef.current = nextPending;
    },
    [roomId],
  );

  const handleSendReaction = useCallback(
    (kind: RoomReactionKind) => {
      const now = Date.now();
      lastSelfByKindRef.current[kind] = now;

      haptics.ambientSend(kind);
      spawnReactionVisuals(kind, 'self', 1);
      if (roomId && peerMember && (kind === 'poke' || kind === 'hug')) {
        const target = shortName(peerMember.name);
        const text =
          kind === 'poke'
            ? `你轻轻拍了拍 ${target}`
            : partnerRelationType === 'buddy'
              ? `你和 ${target} 贴贴了一下`
              : `你给了 ${target} 一个抱抱`;
        useRoomStore.getState().addLocalAmbientNote({
          roomId,
          key: `self:${kind}`,
          text,
        });
      }
      maybeTriggerResonance(kind, 'self', now);
      emitCoalescedReaction(kind);
      if (expanded) armAutoCollapse();
    },
    [
      armAutoCollapse,
      emitCoalescedReaction,
      expanded,
      maybeTriggerResonance,
      partnerRelationType,
      peerMember,
      roomId,
      spawnReactionVisuals,
    ],
  );

  // Subscribe to incoming room reactions while visible in fullscreen.
  useEffect(() => {
    if (!visible || !roomId) return;
    return socketService.onRoomReaction((event: RoomReactionBroadcast) => {
      if (event.roomId !== roomId) return;
      if (myUserId && event.actorId === myUserId) return;

      const now = Date.now();
      lastPeerByKindRef.current[event.kind] = now;
      spawnReactionVisuals(event.kind, 'peer', event.burst);

      if (event.kind === 'poke' || event.kind === 'hug') {
        const sender = shortName(event.actorName);
        const text =
          event.kind === 'poke'
            ? `${sender} 轻轻拍了拍你`
            : partnerRelationType === 'buddy'
              ? `${sender} 和你贴贴了一下`
              : `${sender} 给了你一个抱抱`;
        useRoomStore.getState().addLocalAmbientNote({
          roomId,
          key: `peer:${event.actorId}:${event.kind}`,
          text,
        });
      }

      haptics.ambientReceive(event.kind);

      maybeTriggerResonance(event.kind, 'peer', now);
    });
  }, [visible, roomId, myUserId, maybeTriggerResonance, partnerRelationType, spawnReactionVisuals]);

  // Smooth vertical nudge only when HUD bars would overlap the dock's current resting spot.
  useEffect(() => {
    let targetNudge = 0;
    if (showControls) {
      const effectiveBottom = BASE_DOCK_BOTTOM - settledPos.y;
      const effectiveTop = windowHeight - effectiveBottom - COLLAPSED_HEIGHT;
      if (effectiveBottom < HUD_BOTTOM_CLEARANCE) {
        targetNudge = -(HUD_BOTTOM_CLEARANCE - effectiveBottom);
      } else if (effectiveTop < HUD_TOP_CLEARANCE) {
        targetNudge = HUD_TOP_CLEARANCE - effectiveTop;
      }
    }
    Animated.timing(dockTranslateY, {
      toValue: targetNudge,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [showControls, settledPos.y, windowHeight, dockTranslateY]);

  // Keep dragged position inside safe bounds if viewport or peer slot width changes.
  useEffect(() => {
    if (isDraggingRef.current) return;
    const { minX, maxX, minY, maxY } = boundsRef.current;
    const clampedX = clamp(dragPosRef.current.x, minX, maxX);
    const clampedY = clamp(dragPosRef.current.y, minY, maxY);
    if (clampedX !== dragPosRef.current.x || clampedY !== dragPosRef.current.y) {
      dragPosRef.current = { x: clampedX, y: clampedY };
      dragX.setValue(clampedX);
      dragY.setValue(clampedY);
      setSettledPos({ x: clampedX, y: clampedY });
    }
  }, [windowWidth, windowHeight, dockLeft, dockRightInset, dockTopInset, collapsedWidth, dragX, dragY]);

  // Gentle opacity transition between ultra-faint idle pearl, HUD-synced, and expanded capsule.
  useEffect(() => {
    if (isDraggingRef.current) return;
    const targetOpacity = dockHidden
      ? 0
      : expanded
        ? EXPANDED_DOCK_OPACITY
        : showControls
          ? HUD_DOCK_OPACITY
          : IDLE_DOCK_OPACITY;
    Animated.timing(dockOpacity, {
      toValue: targetOpacity,
      duration: expanded ? 160 : showControls ? 220 : 650,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [dockHidden, expanded, showControls, dockOpacity]);

  // Capsule expand/collapse spring animation & auto-collapse timer.
  useEffect(() => {
    Animated.timing(capsuleReveal, {
      toValue: expanded ? 1 : 0,
      duration: expanded ? 220 : 170,
      easing: expanded ? Easing.out(Easing.cubic) : Easing.in(Easing.quad),
      useNativeDriver: true,
    }).start();

    if (expanded) {
      armAutoCollapse();
    } else if (collapseTimerRef.current) {
      clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
  }, [expanded, capsuleReveal, armAutoCollapse]);

  // Subtle breathing pulse when peer is speaking over voice.
  useEffect(() => {
    if (!visible || !isPeerSpeaking || !peerMember) {
      speakingPulse.stopAnimation();
      speakingPulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(speakingPulse, {
          toValue: 1,
          duration: 720,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(speakingPulse, {
          toValue: 0,
          duration: 720,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [visible, isPeerSpeaking, peerMember, speakingPulse]);

  // Collapse when drawer/menus open.
  useEffect(() => {
    if (dockHidden && expanded) setExpanded(false);
  }, [dockHidden, expanded]);

  // Reset dock position & expanded state when leaving fullscreen.
  useEffect(() => {
    if (isFullscreen) return;
    isDraggingRef.current = false;
    dragPosRef.current = { x: 0, y: 0 };
    dragX.setValue(0);
    dragY.setValue(0);
    dragScale.setValue(1);
    setSettledPos({ x: 0, y: 0 });
    setExpanded(false);
  }, [isFullscreen, dragX, dragY, dragScale]);

  // Clean everything up when disabling ambient mode completely.
  useEffect(() => {
    if (visible) return;
    clearAllTimers();
    isDraggingRef.current = false;
    dragPosRef.current = { x: 0, y: 0 };
    dragX.setValue(0);
    dragY.setValue(0);
    dragScale.setValue(1);
    setSettledPos({ x: 0, y: 0 });
    setExpanded(false);
    setParticles([]);
    setWhisper(null);
    setAuraKind(null);
  }, [visible, clearAllTimers, dragX, dragY, dragScale]);

  useEffect(() => clearAllTimers, [clearAllTimers]);

  const peerAvatarUri = useMemo(
    () => (peerMember?.avatarPath ? avatarImageUrl(peerMember.avatarPath, resolveWebUrl()) : null),
    [peerMember?.avatarPath],
  );

  if (!visible) return null;

  const anchorLeftX = dockLeft + settledPos.x;
  const availableRight = windowWidth - dockRightInset - anchorLeftX;
  const expandLeft = availableRight < EXPANDED_CAPSULE_WIDTH;
  const rawExpandedOffset = expandLeft ? collapsedWidth - EXPANDED_CAPSULE_WIDTH : 0;
  const minExpandedOffset = dockLeft - anchorLeftX;
  const maxExpandedOffset = Math.max(
    minExpandedOffset,
    windowWidth - dockRightInset - EXPANDED_CAPSULE_WIDTH - anchorLeftX,
  );
  const expandedLeftOffset = clamp(rawExpandedOffset, minExpandedOffset, maxExpandedOffset);

  const whisperTop = !isFullscreen
    ? 10
    : showControls
      ? FULLSCREEN_HEADER_HEIGHT + 6
      : Math.max(16, insets.top + 8);
  const auraColor =
    auraKind === 'resonance'
      ? fullscreenAmbientColors.resonanceGlow
      : auraKind === 'hug'
        ? fullscreenAmbientColors.hugGlow
        : fullscreenAmbientColors.pokeGlow;
  const auraSecondary =
    auraKind === 'resonance'
      ? fullscreenAmbientColors.resonanceWarm
      : auraKind === 'hug'
        ? fullscreenAmbientColors.hugGlowSoft
        : fullscreenAmbientColors.pokePrimary;

  return (
    <View style={styles.root} pointerEvents="box-none">
      {/* Layer B: Ultra-delicate edge-only luminous aura for poke & dual resonance */}
      {auraKind && (
        <Animated.View
          pointerEvents="none"
          style={[styles.edgeAuraLayer, { opacity: auraOpacity }]}
        >
          <Svg style={StyleSheet.absoluteFill} viewBox="0 0 100 100" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="amb-aura-top" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0%" stopColor={auraColor} stopOpacity={0.42} />
                <Stop offset="100%" stopColor={auraColor} stopOpacity={0} />
              </LinearGradient>
              <LinearGradient id="amb-aura-bottom" x1="0" y1="1" x2="0" y2="0">
                <Stop offset="0%" stopColor={auraSecondary} stopOpacity={0.38} />
                <Stop offset="100%" stopColor={auraSecondary} stopOpacity={0} />
              </LinearGradient>
              <LinearGradient id="amb-aura-left" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0%" stopColor={auraColor} stopOpacity={0.42} />
                <Stop offset="100%" stopColor={auraColor} stopOpacity={0} />
              </LinearGradient>
              <LinearGradient id="amb-aura-right" x1="1" y1="0" x2="0" y2="0">
                <Stop offset="0%" stopColor={auraSecondary} stopOpacity={0.42} />
                <Stop offset="100%" stopColor={auraSecondary} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100" height="12" fill="url(#amb-aura-top)" />
            <Rect x="0" y="88" width="100" height="12" fill="url(#amb-aura-bottom)" />
            <Rect x="0" y="0" width="8" height="100" fill="url(#amb-aura-left)" />
            <Rect x="92" y="0" width="8" height="100" fill="url(#amb-aura-right)" />
          </Svg>
        </Animated.View>
      )}

      {/* Layer A: Floating translucent particles strictly along outer screen margins */}
      <View pointerEvents="none" style={styles.particleLayer}>
        {particles.map((particle) => (
          <FloatingParticleView key={particle.id} particle={particle} />
        ))}
      </View>

      {/* Layer C: Minimal frosted whisper pill (reserved exclusively for dual resonance) */}
      {whisper && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.whisperPosition,
            {
              top: whisperTop,
              opacity: whisperOpacity,
              transform: [{ translateY: whisperTranslateY }],
            },
          ]}
        >
          <View style={[styles.whisperPill, styles.whisperPillResonance]}>
            <AmbientTriggerGlyph size={13} color={fullscreenAmbientColors.flowerPrimary} />
            <Text style={styles.whisperText} numberOfLines={1}>
              {whisper.text}
            </Text>
          </View>
        </Animated.View>
      )}

      {/* Layer D: Ultra-faint draggable glass dock (shown in fullscreen only; portrait is clean passive receiver) */}
      {isFullscreen && (
      <Animated.View
        pointerEvents={dockHidden ? 'none' : 'box-none'}
        style={[
          styles.dockAnchor,
          {
            left: dockLeft,
            transform: [{ translateY: dockTranslateY }],
          },
        ]}
      >
        <Animated.View
          {...dragPanResponder.panHandlers}
          pointerEvents={dockHidden ? 'none' : 'box-none'}
          style={{
            opacity: dockOpacity,
            transform: [
              { translateX: dragX },
              { translateY: dragY },
              { scale: dragScale },
            ],
          }}
        >
        {!expanded ? (
          <View
            style={[
              styles.collapsedPill,
              peerMember ? styles.collapsedPillWithPeer : styles.collapsedPearlSolo,
              showControls && styles.collapsedPillActive,
            ]}
          >
            {Platform.OS === 'ios' && <BlurView tint="dark" intensity={26} style={StyleSheet.absoluteFill} />}
            {peerMember && (
              <>
                <Pressable
                  onPress={() => {
                    if (isDraggingRef.current) return;
                    handleSendReaction('poke');
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`轻轻拍一拍${peerMember.name}`}
                  testID="ambient-peer-poke"
                  hitSlop={6}
                  style={({ pressed }) => [
                    styles.peerAvatarSlot,
                    pressed && styles.pressedSoft,
                  ]}
                >
                  <View
                    style={[
                      styles.peerRing,
                      isPeerSpeaking && styles.peerRingSpeaking,
                    ]}
                  >
                    <ProfileAvatarView
                      size={20}
                      name={peerMember.name}
                      imageUri={peerAvatarUri}
                    />
                  </View>
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      styles.peerPresenceDot,
                      isPeerSpeaking ? styles.peerPresenceDotSpeaking : styles.peerPresenceDotIdle,
                      isPeerSpeaking && {
                        opacity: speakingPulse.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0.55, 1],
                        }),
                        transform: [
                          {
                            scale: speakingPulse.interpolate({
                              inputRange: [0, 1],
                              outputRange: [0.9, 1.25],
                            }),
                          },
                        ],
                      },
                    ]}
                  />
                </Pressable>
                <View style={styles.collapsedDivider} />
              </>
            )}

            <Pressable
              onPress={() => {
                if (isDraggingRef.current) return;
                haptics.selection();
                setExpanded(true);
              }}
              accessibilityRole="button"
              accessibilityLabel="展开全屏轻互动"
              testID="ambient-dock-trigger"
              hitSlop={8}
              style={({ pressed }) => [
                styles.triggerSlot,
                pressed && styles.pressedSoft,
              ]}
            >
              <AmbientTriggerGlyph size={17} opacity={0.92} />
            </Pressable>
          </View>
        ) : (
          <Animated.View
            style={[
              styles.expandedCapsule,
              {
                marginLeft: expandedLeftOffset,
                opacity: capsuleReveal,
                transform: [
                  {
                    scale: capsuleReveal.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.92, 1],
                    }),
                  },
                  {
                    translateX: capsuleReveal.interpolate({
                      inputRange: [0, 1],
                      outputRange: [expandLeft ? 8 : -8, 0],
                    }),
                  },
                ],
              },
            ]}
          >
            {Platform.OS === 'ios' && <BlurView tint="dark" intensity={34} style={StyleSheet.absoluteFill} />}
            {!expandLeft && (
              <>
                <Pressable
                  onPress={() => setExpanded(false)}
                  accessibilityRole="button"
                  accessibilityLabel="收起全屏轻互动"
                  testID="ambient-dock-collapse"
                  hitSlop={6}
                  style={({ pressed }) => [
                    styles.collapseBtn,
                    pressed && styles.reactionBtnPressed,
                  ]}
                >
                  <X size={14} color={fullscreenAmbientColors.whisperMuted} />
                </Pressable>
                <View style={styles.expandedDivider} />
              </>
            )}
            <View style={styles.reactionRow}>
              {ROOM_REACTION_KINDS.map((kind) => (
                <ReactionChipButton
                  key={kind}
                  kind={kind}
                  label={reactionButtonLabel(kind, partnerRelationType)}
                  onPress={handleSendReaction}
                />
              ))}
            </View>
            {expandLeft && (
              <>
                <View style={styles.expandedDivider} />
                <Pressable
                  onPress={() => setExpanded(false)}
                  accessibilityRole="button"
                  accessibilityLabel="收起全屏轻互动"
                  testID="ambient-dock-collapse"
                  hitSlop={6}
                  style={({ pressed }) => [
                    styles.collapseBtn,
                    pressed && styles.reactionBtnPressed,
                  ]}
                >
                  <X size={14} color={fullscreenAmbientColors.whisperMuted} />
                </Pressable>
              </>
            )}
          </Animated.View>
        )}
        </Animated.View>
      </Animated.View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    zIndex: 58,
  },
  edgeAuraLayer: {
    ...StyleSheet.absoluteFill,
    zIndex: 71,
  },
  particleLayer: {
    ...StyleSheet.absoluteFill,
    zIndex: 72,
    overflow: 'hidden',
  },
  particleSlot: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  whisperPosition: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 73,
  },
  whisperPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: fullscreenAmbientColors.whisperBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: fullscreenAmbientColors.whisperBorder,
  },
  whisperPillResonance: {
    borderColor: fullscreenAmbientColors.resonanceBorder,
  },
  whisperText: {
    color: fullscreenAmbientColors.whisperInk,
    fontSize: 11.5,
    fontWeight: '500',
    letterSpacing: 0.2,
  },
  dockAnchor: {
    position: 'absolute',
    bottom: 24,
    zIndex: 58,
  },
  collapsedPill: {
    height: 36,
    borderRadius: 18,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: fullscreenAmbientColors.pearlBg,
    borderWidth: 1,
    borderColor: fullscreenAmbientColors.pearlBorder,
  },
  collapsedPearlSolo: {
    width: 36,
  },
  collapsedPillWithPeer: {
    paddingHorizontal: 6,
    gap: 6,
  },
  collapsedPillActive: {
    backgroundColor: fullscreenAmbientColors.pearlActiveBg,
    borderColor: fullscreenAmbientColors.pearlHighlightBorder,
  },
  peerAvatarSlot: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  peerRing: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  peerRingSpeaking: {
    borderColor: fullscreenAmbientColors.peerDotSpeaking,
  },
  peerPresenceDot: {
    position: 'absolute',
    right: 1,
    bottom: 1,
    width: 6,
    height: 6,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: 'rgba(12, 13, 18, 0.9)',
  },
  peerPresenceDotIdle: {
    backgroundColor: fullscreenAmbientColors.peerDotIdle,
  },
  peerPresenceDotSpeaking: {
    backgroundColor: fullscreenAmbientColors.peerDotSpeaking,
  },
  collapsedDivider: {
    width: StyleSheet.hairlineWidth,
    height: 14,
    backgroundColor: fullscreenAmbientColors.divider,
  },
  triggerSlot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressedSoft: {
    opacity: 0.65,
  },
  expandedCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 46,
    paddingHorizontal: 6,
    borderRadius: 23,
    overflow: 'hidden',
    backgroundColor: fullscreenAmbientColors.capsuleBg,
    borderWidth: 1,
    borderColor: fullscreenAmbientColors.capsuleBorder,
  },
  collapseBtn: {
    width: 28,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandedDivider: {
    width: StyleSheet.hairlineWidth,
    height: 18,
    marginHorizontal: 3,
    backgroundColor: fullscreenAmbientColors.divider,
  },
  reactionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  reactionBtn: {
    width: 44,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reactionBtnPressed: {
    backgroundColor: fullscreenAmbientColors.itemPressedBg,
  },
  reactionBtnInner: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1.5,
  },
  reactionLabel: {
    color: fullscreenAmbientColors.whisperInk,
    fontSize: 9.5,
    fontWeight: '500',
    opacity: 0.82,
  },
});
