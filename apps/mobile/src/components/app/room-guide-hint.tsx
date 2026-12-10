import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppButton } from './app-ui';
import { appControlColors } from '../../theme/colors';

export function RoomGuideHint({ message, onDismiss, testID, placement = 'inline' }: {
  message: string;
  onDismiss: () => void;
  testID: string;
  placement?: 'inline' | 'above-capsule';
}) {
  const floating = placement === 'above-capsule';
  return <View style={floating ? styles.floatingWrap : undefined} pointerEvents="box-none">
    <View testID={testID} style={[styles.hint, floating && styles.floatingHint]}>
      <Text style={styles.message} accessibilityLiveRegion="polite">{message}</Text>
      <AppButton label="知道了" tone="quiet" onPress={onDismiss} testID={`${testID}-dismiss`} />
    </View>
    {floating && <View pointerEvents="none" style={styles.caret} />}
  </View>;
}

const styles = StyleSheet.create({
  floatingWrap: { maxWidth: 440, width: '100%', alignItems: 'flex-end' },
  hint: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, borderCurve: 'continuous',
    backgroundColor: appControlColors.surface, borderWidth: StyleSheet.hairlineWidth,
    borderColor: appControlColors.line, paddingLeft: 12, paddingVertical: 2 },
  floatingHint: { width: '100%', backgroundColor: '#1a1922', borderColor: 'rgba(249, 115, 22, 0.32)',
    shadowColor: '#000', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.42, shadowRadius: 12, elevation: 6 },
  caret: { width: 10, height: 10, marginTop: -5, marginRight: 42, transform: [{ rotate: '45deg' }],
    backgroundColor: '#1a1922', borderRightWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(249, 115, 22, 0.32)' },
  message: { flex: 1, color: appControlColors.warmMuted, fontSize: 13, paddingVertical: 8 },
});
