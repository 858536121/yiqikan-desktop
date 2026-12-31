import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Platform,
  StyleSheet,
  View,
  Text,
  Modal,
  TouchableOpacity,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { AlertTriangle, AlertCircle, Info, LogOut } from 'lucide-react-native';
import { haptics } from '../../services/haptics';
import { MODAL_SUPPORTED_ORIENTATIONS } from '../../utils/modal-orientations';

export interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message?: string;
  confirmText?: string;
  cancelText?: string | null;
  type?: 'danger' | 'warning' | 'info';
  icon?: 'alert' | 'logout' | 'info';
  onConfirm: () => void;
  onCancel?: () => void;
  confirmTestID?: string;
  cancelTestID?: string;
  useNativeModal?: boolean;
  onDismiss?: () => void;
}

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmText = '确定',
  cancelText = '取消',
  type = 'warning',
  icon = 'alert',
  useNativeModal = true,
  onDismiss,
  onConfirm,
  onCancel,
  confirmTestID,
  cancelTestID,
}: ConfirmDialogProps) {
  const scaleAnim = useRef(new Animated.Value(0.94)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;
    scaleAnim.setValue(0.94);
    opacityAnim.setValue(0);
    Animated.parallel([
      Animated.spring(scaleAnim, {
        toValue: 1,
        damping: 20,
        stiffness: 320,
        mass: 0.75,
        useNativeDriver: true,
      }),
      Animated.timing(opacityAnim, {
        toValue: 1,
        duration: 140,
        useNativeDriver: true,
      }),
    ]).start();
  }, [opacityAnim, scaleAnim, visible]);

  // Keep the native Modal mounted while iOS finishes its dismissal animation.
  if (!visible && !useNativeModal) return null;

  const actualConfirmTestID = confirmTestID || confirmText;
  const actualCancelTestID = cancelTestID || cancelText || undefined;
  const handleCancel = onCancel || onConfirm;
  const pressCancel = () => {
    haptics.selection();
    handleCancel();
  };
  const pressConfirm = () => {
    if (type === 'danger') haptics.notify('warning');
    else haptics.impact('light');
    onConfirm();
  };

  const renderIcon = () => {
    if (icon === 'logout') {
      return (
        <View style={[styles.iconWrapper, styles.iconWrapperDanger]}>
          <LogOut size={24} color="#EF4444" />
        </View>
      );
    }
    if (type === 'danger') {
      return (
        <View style={[styles.iconWrapper, styles.iconWrapperDanger]}>
          <AlertTriangle size={24} color="#EF4444" />
        </View>
      );
    }
    if (type === 'info') {
      return (
        <View style={[styles.iconWrapper, styles.iconWrapperInfo]}>
          <Info size={24} color="#38BDF8" />
        </View>
      );
    }
    return (
      <View style={[styles.iconWrapper, styles.iconWrapperWarning]}>
        <AlertCircle size={24} color="#F59E0B" />
      </View>
    );
  };

  const dialogBody = (
    <View style={styles.overlay}>
      {/* 点击遮罩关闭区域 */}
      <TouchableOpacity
        style={StyleSheet.absoluteFill}
        activeOpacity={1}
        onPress={handleCancel}
        accessible={false}
      />

      <Animated.View
        style={[
          styles.dialogContainer,
          { opacity: opacityAnim, transform: [{ scale: scaleAnim }] },
        ]}
      >
        {Platform.OS === 'ios' && (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.dialogBlurClip]}>
            <BlurView tint="dark" intensity={44} style={StyleSheet.absoluteFill} />
          </View>
        )}
        {/* 顶部图标徽章 */}
        {renderIcon()}

        {/* 标题 */}
        <Text style={styles.titleText}>{title}</Text>

        {/* 描述信息 */}
        {!!message && <Text style={styles.messageText}>{message}</Text>}

        {/* 操作按钮组 */}
        <View style={styles.actionRow}>
          {!!cancelText && (
            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={pressCancel}
              activeOpacity={0.75}
              testID={actualCancelTestID}
            >
              <Text style={styles.cancelBtnText}>{cancelText}</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[
              styles.confirmBtn,
              type === 'danger' ? styles.confirmBtnDanger : styles.confirmBtnNormal,
            ]}
            onPress={pressConfirm}
            activeOpacity={0.8}
            testID={actualConfirmTestID}
          >
            <Text style={styles.confirmBtnText}>{confirmText}</Text>
          </TouchableOpacity>
        </View>
      </Animated.View>
    </View>
  );

  if (!useNativeModal) {
    return (
      <View style={[StyleSheet.absoluteFill, { zIndex: 99999, elevation: 99999 }]}>
        {dialogBody}
      </View>
    );
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      supportedOrientations={MODAL_SUPPORTED_ORIENTATIONS}
      onRequestClose={handleCancel}
      onDismiss={onDismiss}
    >
      {dialogBody}
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
  },
  dialogContainer: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: Platform.OS === 'ios' ? 'rgba(24, 24, 31, 0.76)' : '#18181f',
    borderRadius: 20,
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.5,
    shadowRadius: 16,
    elevation: 10,
  },
  dialogBlurClip: {
    borderRadius: 20,
    overflow: 'hidden',
  },
  iconWrapper: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    borderWidth: 1,
  },
  iconWrapperDanger: {
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderColor: 'rgba(239, 68, 68, 0.3)',
  },
  iconWrapperWarning: {
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    borderColor: 'rgba(245, 158, 11, 0.3)',
  },
  iconWrapperInfo: {
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    borderColor: 'rgba(56, 189, 248, 0.3)',
  },
  titleText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
    letterSpacing: 0.3,
  },
  messageText: {
    color: '#9CA3AF',
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 22,
    paddingHorizontal: 6,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    width: '100%',
  },
  cancelBtn: {
    flex: 1,
    height: 42,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  cancelBtnText: {
    color: '#C4C4D0',
    fontSize: 14,
    fontWeight: '600',
  },
  confirmBtn: {
    flex: 1,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  confirmBtnDanger: {
    backgroundColor: '#EF4444',
    shadowColor: '#EF4444',
  },
  confirmBtnNormal: {
    backgroundColor: '#F97316',
    shadowColor: '#F97316',
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
