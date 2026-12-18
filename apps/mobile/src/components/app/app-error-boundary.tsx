import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import * as Updates from 'expo-updates';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  escalateError: Error | null;
  recoveryKey: number;
  recovering: boolean;
  statusText: string;
}

const CHECK_TIMEOUT_MS = 8000;
const FETCH_TIMEOUT_MS = 20000;

let startupHealthy = false;

export function markAppStartupHealthy(): void {
  startupHealthy = true;
}

export function resetAppStartupHealthyForTest(): void {
  startupHealthy = false;
}

/**
 * 热更包在首屏完成渲染前就发生渲染异常时，必须放行给 expo-updates 原生 ErrorRecovery，
 * 避免兜底恢复页触发 RCTContentDidAppear 把坏热更误判为“启动成功”而阻断自动回滚到底包。
 */
export function shouldEscalateStartupCrashToNativeRollback(
  isStartupHealthy: boolean = startupHealthy,
  updates: { isEnabled?: boolean; isEmbeddedLaunch?: boolean } = Updates
): boolean {
  return !isStartupHealthy && Boolean(updates.isEnabled) && !updates.isEmbeddedLaunch;
}

function withTimeout<T>(task: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    task,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
    }),
  ]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

/**
 * 根级渲染错误兜底，避免热更或首屏业务异常触发未捕获闪退循环。
 * 保持零业务/状态库依赖，防止恢复页自身二次崩溃。
 */
export class AppErrorBoundary extends React.Component<Props, State> {
  private mounted = false;

  state: State = {
    hasError: false,
    escalateError: null,
    recoveryKey: 0,
    recovering: false,
    statusText: '',
  };

  static getDerivedStateFromError(error: Error): Partial<State> {
    if (shouldEscalateStartupCrashToNativeRollback()) {
      return { hasError: true, escalateError: error };
    }
    return { hasError: true, escalateError: null };
  }

  componentDidMount() {
    this.mounted = true;
  }

  componentWillUnmount() {
    this.mounted = false;
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    if (shouldEscalateStartupCrashToNativeRollback()) {
      console.error('[AppErrorBoundary] Startup OTA crash escalated for native rollback:', error?.message || error, info?.componentStack);
      return;
    }
    // 防止启动图常驻遮挡恢复界面
    void SplashScreen.hideAsync().catch(() => {});
    console.error('[AppErrorBoundary] Uncaught render error:', error?.message || error, info?.componentStack);
    void this.prefetchRecoveryUpdate();
  }

  private safeSetState(patch: Partial<State>) {
    if (this.mounted) this.setState(prev => ({ ...prev, ...patch }));
  }

  private async prefetchRecoveryUpdate(): Promise<boolean> {
    if (!Updates.isEnabled) return false;
    try {
      const check = await withTimeout(Updates.checkForUpdateAsync(), CHECK_TIMEOUT_MS, '检查修复超时');
      const needsFetch = check.isAvailable || ('isRollBackToEmbedded' in check && check.isRollBackToEmbedded);
      if (!needsFetch) return false;
      this.safeSetState({ statusText: '检测到可用修复版本，正在后台准备…' });
      const fetched = await withTimeout(Updates.fetchUpdateAsync(), FETCH_TIMEOUT_MS, '下载修复超时');
      const ready = fetched.isNew || ('isRollBackToEmbedded' in fetched && fetched.isRollBackToEmbedded);
      if (ready) {
        this.safeSetState({ statusText: '修复版本已就绪，点击下方按钮重启即可恢复。' });
      }
      return ready;
    } catch {
      return false;
    }
  }

  private handleRepairAndRestart = async () => {
    if (this.state.recovering) return;
    this.safeSetState({ recovering: true, statusText: '正在检查修复并重启…' });
    try {
      if (Updates.isEnabled) {
        await this.prefetchRecoveryUpdate();
        await Updates.reloadAsync({
          reloadScreenOptions: { backgroundColor: '#0c0d12', spinner: { enabled: false }, fade: true },
        });
        return;
      }
    } catch (error: any) {
      console.warn('[AppErrorBoundary] Reload failed:', error?.message || error);
      this.safeSetState({
        recovering: false,
        statusText: '自动重启失败，请完全关闭后重新打开应用，或点击下方重试。',
      });
      return;
    }
    // 未启用 expo-updates 时回退为重建组件树
    this.safeSetState({
      hasError: false,
      recovering: false,
      statusText: '',
      recoveryKey: this.state.recoveryKey + 1,
    });
  };

  private handleRetryRender = () => {
    if (this.state.recovering) return;
    this.setState(prev => ({
      hasError: false,
      recovering: false,
      statusText: '',
      recoveryKey: prev.recoveryKey + 1,
    }));
  };

  render() {
    if (this.state.escalateError) {
      throw this.state.escalateError;
    }
    if (!this.state.hasError) {
      return <React.Fragment key={this.state.recoveryKey}>{this.props.children}</React.Fragment>;
    }
    return (
      <View style={styles.container} testID="app-error-boundary">
        <View style={styles.card}>
          <Text style={styles.title}>应用遇到了一点问题</Text>
          <Text style={styles.description}>
            为避免持续闪退，已进入安全恢复模式。点击下方按钮尝试修复并重启应用。
          </Text>
          {!!this.state.statusText && <Text style={styles.status}>{this.state.statusText}</Text>}
          <Pressable
            accessibilityRole="button"
            testID="error-boundary-restart"
            disabled={this.state.recovering}
            onPress={() => void this.handleRepairAndRestart()}
            style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed, this.state.recovering && styles.disabled]}
          >
            {this.state.recovering
              ? <ActivityIndicator size="small" color="#321D15" />
              : <Text style={styles.primaryLabel}>修复并重启应用</Text>}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            testID="error-boundary-retry"
            disabled={this.state.recovering}
            onPress={this.handleRetryRender}
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed, this.state.recovering && styles.disabled]}
          >
            <Text style={styles.secondaryLabel}>尝试重新加载页面</Text>
          </Pressable>
        </View>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0c0d12',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#19171F',
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FFFFFF1A',
    padding: 24,
    gap: 12,
  },
  title: {
    color: '#F5F2EE',
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  description: {
    color: '#A1A1AA',
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
  },
  status: {
    color: '#F7AE77',
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
  primaryButton: {
    marginTop: 6,
    minHeight: 46,
    borderRadius: 23,
    backgroundColor: '#F7AE77',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  primaryLabel: {
    color: '#321D15',
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryButton: {
    minHeight: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF0B',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FFFFFF22',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  secondaryLabel: {
    color: '#E4E4E7',
    fontSize: 13,
    fontWeight: '600',
  },
  pressed: { opacity: 0.78 },
  disabled: { opacity: 0.5 },
});
