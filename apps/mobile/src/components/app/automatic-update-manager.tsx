import { useEffect, useSyncExternalStore } from 'react';
import { AppState, View } from 'react-native';
import { useUpdates } from 'expo-updates';
import { automaticUpdates } from '../../services/automatic-updates';
import { useDialogStore } from '../../store/useDialogStore';
import { useRegistrationVerification } from '../../services/registration-verification';
import { AppActionSheet, AppButton } from './app-ui';

const promptCopy = {
  ready: { title: '发现新版本', description: '新版本已准备就绪，点击立即刷新生效' },
  updating: { title: '正在刷新应用', description: '马上为您呈现最新版本' },
  restartFailed: { title: '新版本已就绪', description: '重新打开应用即可生效' },
};

export function AutomaticUpdateManager() {
  const state = useUpdates();
  const prompt = useSyncExternalStore(automaticUpdates.subscribe, automaticUpdates.getPrompt);
  const dialog = useDialogStore(state => state.currentDialog);
  const verification = useRegistrationVerification(state => state.pending);
  useEffect(() => { automaticUpdates.safetyChanged(); }, [dialog, verification]);
  useEffect(() => {
    automaticUpdates.appState(AppState.currentState == null || AppState.currentState === 'active');
    automaticUpdates.start();
    const subscription = AppState.addEventListener('change', next => automaticUpdates.appState(next === 'active'));
    return () => { subscription.remove(); automaticUpdates.stop(); };
  }, []);
  useEffect(() => {
    const pendingManifest = state.isUpdatePending ? state.downloadedUpdate?.manifest : undefined;
    const rollbackPending = state.isUpdatePending && state.downloadedUpdate?.type === 'rollback';
    const rollbackAvailable = rollbackPending || (state.isUpdateAvailable && state.availableUpdate?.type === 'rollback');
    automaticUpdates.updateNative({
      startupRunning: state.isStartupProcedureRunning, checking: state.isChecking,
      downloading: state.isDownloading, pendingManifest, rollbackAvailable, rollbackPending,
      restartCount: state.restartCount,
      checkedAt: state.lastCheckForUpdateTimeSinceRestart?.getTime(),
      checkFailed: Boolean(state.checkError),
      manifest: (state.isUpdateAvailable ? state.availableUpdate?.manifest : undefined) || pendingManifest,
    });
  }, [state.isStartupProcedureRunning, state.isChecking, state.isDownloading, state.isUpdatePending,
    state.isUpdateAvailable, state.restartCount, state.lastCheckForUpdateTimeSinceRestart, state.checkError,
    state.downloadedUpdate, state.availableUpdate]);

  const copy = promptCopy[prompt ?? 'ready'];
  const allowEscape = prompt === 'restartFailed';
  return (
    <AppActionSheet visible={prompt !== null} heading={copy.title} description={copy.description}
      tone="accent" dismissible={allowEscape} onClose={automaticUpdates.updateLater} closeTestID="home-ota-close">
      <View style={{ gap: 8 }}>
        <AppButton label={allowEscape ? '重新启动' : '立即更新'}
          tone="accent" busy={prompt === 'updating'} onPress={automaticUpdates.updateNow} testID="home-ota-update-now" />
        {allowEscape && <AppButton label="下次启动生效" tone="quiet" onPress={automaticUpdates.updateLater} testID="home-ota-update-later" />}
      </View>
    </AppActionSheet>
  );
}
