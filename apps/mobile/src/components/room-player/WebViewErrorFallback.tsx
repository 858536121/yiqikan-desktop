import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Home, RotateCw, WifiOff } from 'lucide-react-native';
import { APP_ACCENT, APP_BACKGROUND, appControlColors } from '../../theme/colors';
import { describeWebViewLoadError } from '../../utils/webview-error';

interface WebViewErrorFallbackProps {
  errorDomain?: string;
  errorCode?: number;
  errorDesc?: string;
  url?: string;
  onRetry: () => void;
  onReturnHome?: () => void;
}

export function WebViewErrorFallback({
  errorDomain,
  errorCode,
  errorDesc,
  url,
  onRetry,
  onReturnHome,
}: WebViewErrorFallbackProps) {
  const copy = describeWebViewLoadError({ errorDomain, errorCode, errorDesc, url });
  const metaParts = [copy.host, copy.detail].filter(Boolean);

  return (
    <View style={styles.root} testID="webview-error-fallback">
      <View style={styles.card}>
        <View style={styles.iconBadge}>
          <WifiOff size={24} color={APP_ACCENT} />
        </View>
        <Text style={styles.title}>{copy.title}</Text>
        <Text style={styles.description}>{copy.description}</Text>
        {metaParts.length > 0 && (
          <Text style={styles.meta} numberOfLines={2}>
            {metaParts.join(' · ')}
          </Text>
        )}
        <View style={styles.actions}>
          <TouchableOpacity
            style={styles.primaryButton}
            activeOpacity={0.82}
            onPress={onRetry}
            accessibilityRole="button"
            accessibilityLabel="重新加载"
            testID="webview-error-retry"
          >
            <RotateCw size={15} color={appControlColors.accentButton.ink} />
            <Text style={styles.primaryButtonText}>重新加载</Text>
          </TouchableOpacity>
          {onReturnHome && (
            <TouchableOpacity
              style={styles.secondaryButton}
              activeOpacity={0.8}
              onPress={onReturnHome}
              accessibilityRole="button"
              accessibilityLabel="返回换站"
              testID="webview-error-home"
            >
              <Home size={15} color={appControlColors.ink} />
              <Text style={styles.secondaryButtonText}>返回换站</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </View>
  );
}

export function WebViewLoadingFallback() {
  return (
    <View style={styles.loadingRoot} testID="webview-reload-loading">
      <ActivityIndicator color={APP_ACCENT} />
      <Text style={styles.loadingText}>正在重新加载…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    backgroundColor: APP_BACKGROUND,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  loadingRoot: {
    ...StyleSheet.absoluteFill,
    backgroundColor: APP_BACKGROUND,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    color: appControlColors.muted,
    fontSize: 13,
  },
  card: {
    width: '100%',
    maxWidth: 320,
    alignItems: 'center',
    backgroundColor: appControlColors.surface,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: appControlColors.line,
    paddingHorizontal: 22,
    paddingVertical: 24,
  },
  iconBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(249, 115, 22, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(249, 115, 22, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    color: appControlColors.ink,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 8,
  },
  description: {
    color: appControlColors.muted,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  meta: {
    color: '#737684',
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
    marginTop: 10,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginTop: 20,
    width: '100%',
  },
  primaryButton: {
    flex: 1,
    minHeight: 40,
    borderRadius: 12,
    backgroundColor: appControlColors.accentButton.fill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
  },
  primaryButtonText: {
    color: appControlColors.accentButton.ink,
    fontSize: 14,
    fontWeight: '600',
  },
  secondaryButton: {
    flex: 1,
    minHeight: 40,
    borderRadius: 12,
    backgroundColor: appControlColors.watchControls.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: appControlColors.watchControls.edge,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
  },
  secondaryButtonText: {
    color: appControlColors.ink,
    fontSize: 14,
    fontWeight: '500',
  },
});
