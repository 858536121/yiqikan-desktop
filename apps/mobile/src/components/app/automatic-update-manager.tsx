import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import {
  Animated,
  AppState,
  Easing,
  Image,
  Modal,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useUpdates } from 'expo-updates';
import { AlertCircle, Check } from 'lucide-react-native';
import { automaticUpdates } from '../../services/automatic-updates';
import { observeHomeNetwork } from '../../services/home-config';
import { useDialogStore } from '../../store/useDialogStore';
import { useRegistrationVerification } from '../../services/registration-verification';
import { APP_ACCENT, ROOM_SPEAKING, appControlColors, vipColors } from '../../theme/colors';
import { AppButton } from './app-ui';
import { MODAL_SUPPORTED_ORIENTATIONS } from '../../utils/modal-orientations';

const brandIcon = require('../../../assets/icon.png');

function formatVersionBadge(version?: string): string | null {
  const trimmed = version?.trim();
  if (!trimmed || trimmed === '最新版本') return null;
  return /^v/i.test(trimmed) ? trimmed : `v${trimmed}`;
}

export function AutomaticUpdateManager() {
  const state = useUpdates();
  const overlay = useSyncExternalStore(automaticUpdates.subscribe, automaticUpdates.getOverlayState);
  const dialog = useDialogStore(s => s.currentDialog);
  const verification = useRegistrationVerification(s => s.pending);

  const progressAnim = useRef(new Animated.Value(0)).current;
  const shimmerAnim = useRef(new Animated.Value(0)).current;
  const spinAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => { automaticUpdates.safetyChanged(); }, [dialog, verification]);

  useEffect(() => {
    automaticUpdates.appState(AppState.currentState == null || AppState.currentState === 'active');
    automaticUpdates.start();
    const appSub = AppState.addEventListener('change', next => automaticUpdates.appState(next === 'active'));
    const stopNetwork = observeHomeNetwork(() => automaticUpdates.networkRecovered());
    return () => {
      appSub.remove();
      stopNetwork();
      automaticUpdates.stop();
    };
  }, []);

  useEffect(() => {
    const pendingManifest = state.isUpdatePending ? state.downloadedUpdate?.manifest : undefined;
    const rollbackPending = state.isUpdatePending && state.downloadedUpdate?.type === 'rollback';
    const rollbackAvailable = rollbackPending || (state.isUpdateAvailable && state.availableUpdate?.type === 'rollback');
    automaticUpdates.updateNative({
      startupRunning: state.isStartupProcedureRunning,
      checking: state.isChecking,
      downloading: state.isDownloading,
      downloadProgress: state.downloadProgress,
      pendingManifest,
      rollbackAvailable,
      rollbackPending,
      restartCount: state.restartCount,
      checkedAt: state.lastCheckForUpdateTimeSinceRestart?.getTime(),
      checkFailed: Boolean(state.checkError),
      manifest: (state.isUpdateAvailable ? state.availableUpdate?.manifest : undefined) || pendingManifest,
    });
  }, [
    state.isStartupProcedureRunning,
    state.isChecking,
    state.isDownloading,
    state.downloadProgress,
    state.isUpdatePending,
    state.isUpdateAvailable,
    state.restartCount,
    state.lastCheckForUpdateTimeSinceRestart,
    state.checkError,
    state.downloadedUpdate,
    state.availableUpdate,
  ]);

  const visible = overlay.phase !== null;
  const isDownloading = overlay.phase === 'downloading';
  const isReloading = overlay.phase === 'reloading';
  const isDownloadFailed = overlay.phase === 'downloadFailed';
  const isRestartFailed = overlay.phase === 'restartFailed';
  const isError = isDownloadFailed || isRestartFailed;
  const showIndeterminate = isDownloading && !overlay.progressKnown;

  useEffect(() => {
    if (!visible) {
      progressAnim.setValue(0);
      return;
    }
    const target = isReloading ? 100 : overlay.progress;
    Animated.timing(progressAnim, {
      toValue: target,
      duration: isReloading ? 200 : 160,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [visible, isReloading, overlay.progress, progressAnim]);

  useEffect(() => {
    if (!visible || !showIndeterminate) {
      shimmerAnim.stopAnimation();
      shimmerAnim.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(shimmerAnim, {
        toValue: 1,
        duration: 1050,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [visible, showIndeterminate, shimmerAnim]);

  useEffect(() => {
    if (!visible || !isDownloading) {
      spinAnim.stopAnimation();
      spinAnim.setValue(0);
      pulseAnim.stopAnimation();
      pulseAnim.setValue(0);
      return;
    }
    const spinLoop = Animated.loop(
      Animated.timing(spinAnim, {
        toValue: 1,
        duration: 1350,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1100,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0,
          duration: 300,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
      ]),
    );
    spinLoop.start();
    pulseLoop.start();
    return () => {
      spinLoop.stop();
      pulseLoop.stop();
    };
  }, [visible, isDownloading, spinAnim, pulseAnim]);

  const versionBadge = formatVersionBadge(overlay.targetVersion);
  const title = isReloading
    ? '更新完成'
    : isDownloadFailed
      ? '更新下载中断'
      : isRestartFailed
        ? '新版本已就绪'
        : overlay.isRollback
          ? '正在恢复稳定版本'
          : '正在更新';

  const statusText = isReloading
    ? '即将为你呈现最新版本'
    : overlay.progressKnown
      ? `正在同步资源 · ${overlay.progress}%`
      : '正在同步最新资源…';

  const fillWidth = progressAnim.interpolate({
    inputRange: [0, 100],
    outputRange: ['0%', '100%'],
  });

  const shimmerTranslateX = shimmerAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-84, 224],
  });

  const spinRotate = spinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const pulseScale = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.96, 1.24],
  });

  const pulseOpacity = pulseAnim.interpolate({
    inputRange: [0, 0.35, 1],
    outputRange: [0.34, 0.24, 0],
  });

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      statusBarTranslucent
      supportedOrientations={MODAL_SUPPORTED_ORIENTATIONS}
      onRequestClose={isError ? automaticUpdates.updateLater : () => {}}
    >
      <View style={styles.backdrop} testID="home-ota-overlay">
        <View style={[styles.card, isError && styles.cardError]}>
          {isError ? (
            <View style={styles.errorIconBadge}>
              <AlertCircle color={APP_ACCENT} size={26} strokeWidth={2} />
            </View>
          ) : (
            <View style={styles.heroWrap} testID="home-ota-icon">
              {isDownloading && (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.pulseHalo,
                    {
                      opacity: pulseOpacity,
                      transform: [{ scale: pulseScale }],
                    },
                  ]}
                />
              )}
              <View style={[styles.ringBase, isReloading && styles.ringDone]} />
              {isDownloading && (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.ringSpinner,
                    { transform: [{ rotate: spinRotate }] },
                  ]}
                />
              )}
              <Image
                source={brandIcon}
                accessible={false}
                resizeMode="cover"
                fadeDuration={0}
                style={styles.brandIcon}
              />
              {isReloading && (
                <View style={styles.doneBadge}>
                  <Check color="#0C1712" size={12} strokeWidth={3} />
                </View>
              )}
            </View>
          )}

          <View style={styles.titleRow}>
            <Text style={styles.title} testID="home-ota-title">{title}</Text>
            {versionBadge && (
              <View style={styles.versionPill}>
                <Text style={styles.versionText}>{versionBadge}</Text>
              </View>
            )}
          </View>

          {isError ? (
            <View style={styles.errorSection}>
              <Text style={styles.errorHint}>
                {isDownloadFailed
                  ? '网络连接波动，未能完成下载，请重试'
                  : '自动刷新未完成，点击重试或重新打开应用即可生效'}
              </Text>
              <View style={styles.actions}>
                <AppButton
                  label={isDownloadFailed ? '重试更新' : '立即刷新'}
                  tone="accent"
                  onPress={automaticUpdates.updateNow}
                  testID="home-ota-update-now"
                />
                <AppButton
                  label={isDownloadFailed ? '稍后进入' : '下次启动生效'}
                  tone="quiet"
                  onPress={automaticUpdates.updateLater}
                  testID="home-ota-update-later"
                />
              </View>
            </View>
          ) : (
            <View style={styles.progressSection} testID="home-ota-progress">
              <View style={styles.track}>
                {showIndeterminate ? (
                  <Animated.View
                    style={[
                      styles.shimmerBar,
                      { transform: [{ translateX: shimmerTranslateX }] },
                    ]}
                  />
                ) : (
                  <Animated.View
                    style={[
                      styles.fillBar,
                      isReloading && styles.fillBarDone,
                      { width: fillWidth },
                    ]}
                  />
                )}
              </View>

              <Text style={[styles.statusText, isReloading && styles.statusTextDone]}>
                {statusText}
              </Text>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(8, 9, 13, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  card: {
    width: '100%',
    maxWidth: 264,
    backgroundColor: appControlColors.accentSheet.surface,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: appControlColors.accentSheet.edge,
    paddingHorizontal: 22,
    paddingTop: 26,
    paddingBottom: 22,
    alignItems: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.45,
    shadowRadius: 28,
    elevation: 16,
  },
  cardError: {
    maxWidth: 296,
    paddingTop: 24,
    paddingBottom: 20,
  },
  heroWrap: {
    width: 76,
    height: 76,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  pulseHalo: {
    position: 'absolute',
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: 'rgba(249, 115, 22, 0.24)',
  },
  ringBase: {
    position: 'absolute',
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 2,
    borderColor: 'rgba(255, 195, 148, 0.14)',
  },
  ringDone: {
    borderColor: 'rgba(117, 223, 168, 0.55)',
  },
  ringSpinner: {
    position: 'absolute',
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 2,
    borderColor: 'transparent',
    borderTopColor: APP_ACCENT,
    borderRightColor: 'rgba(249, 115, 22, 0.45)',
  },
  brandIcon: {
    width: 50,
    height: 50,
    borderRadius: 14,
  },
  doneBadge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: ROOM_SPEAKING,
    borderWidth: 2,
    borderColor: appControlColors.accentSheet.surface,
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorIconBadge: {
    width: 54,
    height: 54,
    borderRadius: 18,
    backgroundColor: vipColors.badgeBg,
    borderWidth: 1,
    borderColor: vipColors.badgeBorder,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 7,
    marginBottom: 16,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: appControlColors.ink,
    letterSpacing: 0.2,
  },
  versionPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: vipColors.miniTagBg,
    borderWidth: 1,
    borderColor: vipColors.miniTagBorder,
  },
  versionText: {
    fontSize: 11,
    fontWeight: '600',
    color: vipColors.gold,
    fontVariant: ['tabular-nums'],
  },
  progressSection: {
    width: '100%',
    alignItems: 'center',
    gap: 10,
  },
  track: {
    height: 5,
    width: '100%',
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    overflow: 'hidden',
  },
  fillBar: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: APP_ACCENT,
  },
  fillBarDone: {
    backgroundColor: ROOM_SPEAKING,
  },
  shimmerBar: {
    width: 84,
    height: '100%',
    borderRadius: 999,
    backgroundColor: APP_ACCENT,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '500',
    color: appControlColors.muted,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  statusTextDone: {
    color: ROOM_SPEAKING,
  },
  errorSection: {
    width: '100%',
    gap: 14,
  },
  errorHint: {
    fontSize: 12,
    lineHeight: 18,
    color: appControlColors.muted,
    textAlign: 'center',
  },
  actions: {
    gap: 8,
  },
});
