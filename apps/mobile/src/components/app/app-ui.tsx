import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ImageSourcePropType,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Reanimated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X, type LucideIcon } from 'lucide-react-native';
import { appControlColors as colors } from '../../theme/colors';
import { haptics } from '../../services/haptics';
import { MODAL_SUPPORTED_ORIENTATIONS } from '../../utils/modal-orientations';

type ButtonTone = 'primary' | 'secondary' | 'quiet' | 'muted' | 'accent' | 'qqLogin';

const buttonInk: Record<ButtonTone, string> = {
  primary: '#321D15',
  secondary: colors.ink,
  quiet: colors.accent,
  muted: colors.muted,
  accent: colors.accentButton.ink,
  qqLogin: colors.accentButton.ink,
};

export function AppButton({ label, icon: Icon, iconImage, tone = 'secondary', onPress, testID, busy = false, disabled = false, compact = false }: {
  label: string; icon?: LucideIcon; iconImage?: ImageSourcePropType; tone?: ButtonTone;
  onPress: () => void; testID?: string; busy?: boolean; disabled?: boolean; compact?: boolean;
}) {
  const color = buttonInk[tone];
  const isAccent = tone === 'accent' || tone === 'qqLogin';
  const surface = tone === 'muted' ? styles.quiet : styles[tone];
  const handlePress = () => {
    if (tone === 'primary' || isAccent) haptics.impact('light');
    onPress();
  };
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ busy, disabled: disabled || busy }}
    testID={testID} onPress={handlePress} disabled={disabled || busy}
    android_ripple={{ color: isAccent ? colors.accentButton.ripple : tone === 'primary' ? '#36160C17' : '#FFFFFF16' }}
    style={({ pressed }) => [styles.button, isAccent && styles.accentBase, surface, compact && styles.compactButton, disabled && styles.disabled,
      pressed && (isAccent ? styles.accentPressed : styles.pressed)]}>
    {iconImage ? <View style={[styles.buttonImageTile, busy && styles.busyContent]}>
      <Image source={iconImage} accessible={false} resizeMode="contain" fadeDuration={0} style={styles.buttonImage} />
    </View> : Icon && <Icon size={isAccent ? 18 : 17} color={color} strokeWidth={2} opacity={busy ? 0 : 1} />}
    <Text style={[styles.buttonText, { color }, busy && styles.busyContent]}>{label}</Text>
    {busy && <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.buttonProgress]}>
      <ActivityIndicator size="small" color={color} />
    </View>}
  </Pressable>;
}

export function AppIconButton({ label, icon: Icon, onPress, testID, highlighted = false, expanded, color }: {
  label: string; icon: LucideIcon; onPress: () => void; testID?: string; highlighted?: boolean;
  expanded?: boolean; color?: string;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded }} testID={testID}
    onPress={onPress} android_ripple={{ color: '#FFFFFF20', borderless: false }}
    style={({ pressed }) => [styles.iconButton, highlighted && styles.iconHighlighted, pressed && styles.pressed]}>
    <Icon size={20} strokeWidth={1.85} color={color ?? (highlighted ? colors.accent : colors.ink)} />
  </Pressable>;
}

export function useAndroidKeyboardInset(active = true): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android' || !active) {
      setHeight(0);
      return;
    }
    const showSub = Keyboard.addListener('keyboardDidShow', event => {
      const next = event.endCoordinates?.height ?? 0;
      setHeight(next > 0 ? next : 0);
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => setHeight(0));
    return () => {
      showSub.remove();
      hideSub.remove();
      setHeight(0);
    };
  }, [active]);
  return height;
}

export function AppModalKeyboardView({
  active = true,
  style,
  children,
}: {
  active?: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode | ((androidKeyboardOpen: boolean) => React.ReactNode);
}) {
  const androidInset = useAndroidKeyboardInset(active);
  const content = typeof children === 'function' ? children(androidInset > 0) : children;
  return (
    <KeyboardAvoidingView
      style={[style, androidInset > 0 && { paddingBottom: androidInset }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {content}
    </KeyboardAvoidingView>
  );
}

export function AppActionSheet({ visible, heading, description, onClose, onDismiss, closeTestID, children, tone = 'default', dismissible = true }: {
  visible: boolean;
  heading: string;
  description?: string;
  onClose: () => void;
  onDismiss?: () => void;
  closeTestID?: string;
  children: React.ReactNode;
  tone?: 'default' | 'accent';
  dismissible?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const isAccent = tone === 'accent';
  const handleClose = dismissible ? onClose : () => {};
  const translateY = useSharedValue(0);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (visible) translateY.value = 0;
  }, [translateY, visible]);

  const dismissWithHaptic = useCallback(() => {
    haptics.selection();
    onCloseRef.current();
  }, []);

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(dismissible)
        .activeOffsetY([6, 9999])
        .failOffsetX([-24, 24])
        .onUpdate((event) => {
          translateY.value = event.translationY > 0 ? event.translationY : event.translationY * 0.16;
        })
        .onEnd((event) => {
          if (event.translationY > 88 || event.velocityY > 750) {
            translateY.value = withTiming(360, { duration: 170 }, (finished) => {
              if (finished) scheduleOnRN(dismissWithHaptic);
            });
          } else {
            translateY.value = withSpring(0, { damping: 22, stiffness: 280 });
          }
        }),
    [dismissWithHaptic, dismissible, translateY],
  );

  const animatedSheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  return <Modal visible={visible} animationType="slide" transparent statusBarTranslucent supportedOrientations={MODAL_SUPPORTED_ORIENTATIONS} onRequestClose={handleClose} onDismiss={onDismiss}>
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppModalKeyboardView active={visible} style={styles.backdrop}>
        {androidKeyboardOpen => <>
          <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={dismissible ? onClose : undefined} />
          <Reanimated.View accessibilityViewIsModal style={[styles.sheet, isAccent && styles.accentSheet, { paddingBottom: androidKeyboardOpen ? 14 : Math.max(insets.bottom, 14) }, animatedSheetStyle]}>
            <GestureDetector gesture={panGesture}>
              <View>
                <View style={[styles.sheetHandle, isAccent && styles.accentSheetHandle]} />
                <View style={styles.sheetHeader}>
                  <View style={styles.copy}><Text accessibilityRole="header" style={[styles.sheetTitle, isAccent && styles.accentSheetTitle]}>{heading}</Text>
                    {!!description && <Text style={styles.description} numberOfLines={2}>{description}</Text>}
                  </View>
                  {dismissible && <AppIconButton label="关闭" icon={X} testID={closeTestID} onPress={onClose} />}
                </View>
              </View>
            </GestureDetector>
            {children}
          </Reanimated.View>
        </>}
      </AppModalKeyboardView>
    </GestureHandlerRootView>
  </Modal>;
}

export function AppActionRow({ title, description, icon: Icon, trailingIcon: TrailingIcon, selected = false, toggle = false, disabled = false, onPress, testID, tone = 'default' }: {
  title: string;
  description: string;
  icon: LucideIcon;
  trailingIcon?: LucideIcon;
  selected?: boolean;
  toggle?: boolean;
  disabled?: boolean;
  onPress: () => void;
  testID?: string;
  tone?: 'default' | 'accent' | 'accentPrimary' | 'filledAccent';
}) {
  const isDisabled = disabled || (selected && !toggle);
  const isAccent = tone !== 'default';
  const primary = tone === 'accentPrimary';
  const filled = tone === 'filledAccent';
  const iconColor = selected ? colors.done : primary || filled ? colors.accentButton.ink : isAccent ? colors.accentButton.edge : colors.accent;
  const handlePress = () => {
    if (toggle || primary || filled) haptics.selection();
    onPress();
  };
  return <Pressable testID={testID} accessibilityRole={toggle ? 'checkbox' : 'button'} accessibilityLabel={title} accessibilityHint={description}
    accessibilityState={toggle ? { checked: selected, disabled: isDisabled } : { selected, disabled: isDisabled }} disabled={isDisabled} onPress={handlePress}
    android_ripple={{ color: filled ? colors.accentButton.ripple : isAccent ? colors.accentSheet.ripple : '#FFFFFF12' }}
    style={({ pressed }) => [styles.actionRow, isAccent && styles.accentActionRow, primary && styles.primaryActionRow,
      filled && styles.filledActionRow, pressed && (filled ? styles.accentPressed : isAccent ? styles.accentActionPressed : styles.pressed)]}>
    <View style={[styles.actionTile, isAccent && styles.accentActionTile, primary && styles.primaryActionTile,
      filled && styles.filledActionTile, selected && styles.selectedTile]}>
      <Icon size={19} color={iconColor} strokeWidth={1.8} />
    </View>
    <View style={styles.copy}>
      <Text style={[styles.actionTitle, filled && styles.filledActionText]} numberOfLines={2}>{title}</Text>
      <Text style={[styles.description, filled && styles.filledActionText]}>{description}</Text>
    </View>
    {TrailingIcon && <TrailingIcon size={18} color={filled ? colors.accentButton.ink : primary ? colors.accentButton.edge : colors.muted} />}
  </Pressable>;
}

const styles = StyleSheet.create({
  button: { borderRadius: 26, minHeight: 46, justifyContent: 'center', alignItems: 'center',
    flexDirection: 'row', gap: 7, paddingHorizontal: 15, paddingVertical: 10, overflow: 'hidden' },
  compactButton: { minWidth: 48, minHeight: 48, paddingHorizontal: 8 },
  primary: { backgroundColor: colors.paper, borderColor: '#FFF0E4', borderWidth: StyleSheet.hairlineWidth },
  accentBase: { minHeight: 48, paddingHorizontal: 18, gap: 8,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.accentButton.edge },
  accent: { backgroundColor: colors.accentButton.fill },
  qqLogin: { backgroundColor: colors.accentButton.qqLoginFill },
  accentPressed: { backgroundColor: colors.accentButton.pressed },
  secondary: { backgroundColor: '#FFFFFF0B', borderColor: '#FFFFFF22', borderWidth: StyleSheet.hairlineWidth },
  quiet: { backgroundColor: 'transparent' },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.77 },
  buttonText: { fontSize: 14, fontWeight: '700', flexShrink: 1, textAlign: 'center' },
  buttonImageTile: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.ink,
    alignItems: 'center', justifyContent: 'center' },
  buttonImage: { width: 20, height: 20 },
  busyContent: { opacity: 0 },
  buttonProgress: { alignItems: 'center', justifyContent: 'center' },
  iconButton: { width: 44, minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  iconHighlighted: { backgroundColor: '#F7AE771C' },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#000A' },
  sheet: { maxHeight: '78%', backgroundColor: '#19171F', borderTopLeftRadius: 30, borderTopRightRadius: 30,
    paddingHorizontal: 19, paddingTop: 10 },
  sheetHandle: { width: 32, height: 4, borderRadius: 2, alignSelf: 'center', backgroundColor: '#675965' },
  accentSheet: { backgroundColor: colors.accentSheet.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.accentSheet.edge },
  accentSheetHandle: { backgroundColor: colors.accentSheet.handle },
  accentSheetTitle: { color: colors.accentButton.edge },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 22, marginBottom: 8 },
  sheetTitle: { color: colors.ink, fontSize: 23, fontWeight: '800' },
  copy: { flex: 1, minWidth: 0, gap: 5 },
  actionRow: { flex: 1, minHeight: 69, flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 3, paddingVertical: 10, borderRadius: 12, overflow: 'hidden' },
  actionTile: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#291E25',
    borderColor: '#FFBC9522', borderWidth: StyleSheet.hairlineWidth, justifyContent: 'center', alignItems: 'center' },
  accentActionRow: { paddingHorizontal: 10, marginBottom: 4 },
  primaryActionRow: { backgroundColor: colors.accentSheet.row },
  accentActionPressed: { backgroundColor: colors.accentSheet.pressed },
  accentActionTile: { width: 40, height: 40, backgroundColor: colors.accentSheet.tile, borderColor: colors.accentSheet.edge },
  primaryActionTile: { backgroundColor: colors.accentButton.fill, borderColor: colors.accentButton.edge },
  filledActionRow: { backgroundColor: colors.accentButton.fill, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.accentButton.edge },
  filledActionTile: { backgroundColor: colors.paper, borderColor: colors.accentButton.edge },
  filledActionText: { color: colors.accentButton.ink },
  selectedTile: { borderColor: '#A6DBBF28', backgroundColor: '#182823' },
  actionTitle: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  description: { color: colors.muted, fontSize: 12, lineHeight: 17 },
});
