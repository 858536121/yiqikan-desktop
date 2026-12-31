// Shared canvas for app pages, the status-bar safe area and bottom navigation.
export const APP_BACKGROUND = '#0c0d12';
export const APP_ACCENT = '#F97316';
export const APP_ON_ACCENT = '#FFFFFF';
export const ROOM_SPEAKING = '#75DFA8';
export const DEFAULT_AVATAR_BACKGROUND = '#2A2E38';
export const DEFAULT_AVATAR_FOREGROUND = '#FFFFFF';

export const appControlColors = {
  ink: '#FAF4EE',
  muted: '#ABA5A9',
  warmMuted: '#E1C9BD',
  accent: '#FFC299',
  accentButton: {
    fill: APP_ACCENT,
    qqLoginFill: '#FF7A18',
    ink: '#281306',
    edge: '#FFAA72',
    pressed: '#E46513',
    ripple: '#28130624',
  },
  accentSheet: {
    surface: '#17161B',
    edge: '#3B2A22',
    handle: '#876550',
    row: '#24201E',
    tile: '#30231C',
    pressed: '#36271F',
    ripple: '#F973161A',
  },
  watchControls: {
    surface: '#161719',
    edge: '#35363A',
    secondary: '#A6A8B0',
    accentSurface: '#30231A',
    pressed: '#36271D',
    mutedMic: '#F08A8E',
  },
  chatSelection: {
    edge: '#865A3A',
  },
  paper: '#FFE4CD',
  surface: '#17171F',
  line: '#FFFFFF17',
  done: '#A6DBBF',
};

export const vipColors = {
  gold: '#FFD3B0',
  goldStrong: '#FFC394',
  goldMuted: '#D9AE88',
  goldRing: '#E8A66E',
  goldHalo: 'rgba(255, 178, 122, 0.14)',
  badgeBg: 'rgba(249, 115, 22, 0.16)',
  badgeBorder: 'rgba(255, 190, 140, 0.36)',
  miniTagBg: 'rgba(255, 195, 148, 0.16)',
  miniTagBorder: 'rgba(255, 195, 148, 0.38)',
  sharedBg: 'rgba(255, 184, 128, 0.13)',
  sharedBorder: 'rgba(255, 184, 128, 0.30)',
  sharedRing: 'rgba(255, 195, 148, 0.52)',
  stageBg: '#191416',
  stageBorder: 'rgba(255, 184, 128, 0.26)',
  stageDivider: 'rgba(255, 195, 148, 0.14)',
  hostBadgeBg: '#2C1E16',
} as const;

export const roomStageColors = {
  surface: '#14161E',
  border: 'rgba(255, 255, 255, 0.08)',
  divider: 'rgba(255, 255, 255, 0.07)',
  heartBadgeBg: '#1C1E28',
  heartBadgeBorder: 'rgba(255, 255, 255, 0.14)',
  heartBadgeLiveBorder: 'rgba(251, 113, 133, 0.42)',
  heartBadgeVipBg: '#2A1D16',
  heartBadgeVipBorder: 'rgba(255, 195, 148, 0.44)',
  heartLineWaiting: 'rgba(255, 255, 255, 0.22)',
  heartLineOffline: 'rgba(255, 255, 255, 0.13)',
  heartLineLive: 'rgba(251, 113, 133, 0.52)',
  heartLineVipWaiting: 'rgba(255, 195, 148, 0.42)',
  heartLineVipLive: 'rgba(255, 195, 148, 0.72)',
  heartIconWaiting: '#C89B84',
  heartIconOffline: '#6B7280',
  heartIconLive: '#FB7185',
  heartIconVipLive: '#FF9E7D',
} as const;

export const fullscreenAmbientColors = {
  pearlBg: 'rgba(14, 15, 21, 0.34)',
  pearlActiveBg: 'rgba(18, 19, 27, 0.56)',
  pearlBorder: 'rgba(255, 255, 255, 0.16)',
  pearlHighlightBorder: 'rgba(255, 224, 200, 0.30)',
  capsuleBg: 'rgba(14, 15, 21, 0.62)',
  capsuleBorder: 'rgba(255, 255, 255, 0.15)',
  itemPressedBg: 'rgba(255, 255, 255, 0.10)',
  whisperBg: 'rgba(14, 15, 21, 0.50)',
  whisperBorder: 'rgba(255, 255, 255, 0.13)',
  whisperInk: 'rgba(255, 248, 242, 0.86)',
  whisperMuted: 'rgba(255, 232, 214, 0.66)',
  divider: 'rgba(255, 255, 255, 0.14)',
  peerDotIdle: '#FDBA74',
  peerDotSpeaking: '#75DFA8',
  resonanceBorder: 'rgba(255, 196, 170, 0.44)',
  resonanceGlow: '#FDA4AF',
  resonanceWarm: '#FDBA74',
  pokeGlow: '#FB923C',
  hugGlow: '#FB7185',
  hugGlowSoft: '#FDA4AF',
  flowerPrimary: '#FDA4AF',
  flowerSecondary: '#FFE4E6',
  flowerCore: '#FDE68A',
  heartPrimary: '#FF9EAA',
  heartHighlight: '#FFF1F2',
  laughPrimary: '#FDE68A',
  laughAccent: '#FDBA74',
  hugPrimary: '#FED7AA',
  hugInner: '#FDA4AF',
  pokePrimary: '#FFC299',
} as const;
