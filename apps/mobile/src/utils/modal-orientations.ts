import type { ModalProps } from 'react-native';

// React Native Modal defaults to portrait-only on iPhone; presenting a Modal while
// fullscreen playback holds a landscape lock crashes iOS with
// UIApplicationInvalidInterfaceOrientation.
export const MODAL_SUPPORTED_ORIENTATIONS: NonNullable<ModalProps['supportedOrientations']> = [
  'portrait',
  'landscape',
  'landscape-left',
  'landscape-right',
];
