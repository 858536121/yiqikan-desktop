// Native orchestration. Browser runtime/build/bridge map: ../webview/README.md.
import React, { useRef, useEffect, useState, useMemo, useCallback } from 'react';
import { ActivityIndicator, StyleSheet, View, Text, TouchableOpacity, Animated, AppState, Alert, Platform, BackHandler, Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { WebView } from 'react-native-webview';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import {
  buildMobileActivityBridgeScript,
  hasPlaybackDurationMismatch,
  isArcadeLobbyUrl,
  isFireworksPageUrl,
  isTrustedActivityUrl,
  samePlaybackSource,
  type ActivityRoomSnapshot,
  type FireworksHostContext,
  type PlaybackMedia,
  type PlaybackSource,
} from '@yiqikan/shared';
import { getRoomEntryName } from '../services/account-auth';
import { haptics } from '../services/haptics';
import { useRoomStore } from '../store/useRoomStore';
import { socketService } from '../services/socket';
import { mobileTelemetry } from '../services/telemetry';
import { mobileSyncCommand, type RealtimePlayback } from '../utils/playback-sync';
import { Lightbulb, FastForward } from 'lucide-react-native';
import { DanmakuOverlay } from './app/danmaku-overlay';
import { LandscapeBrowseDock } from './app/landscape-browse-dock';
import { LandscapeDrawer } from './app/landscape-drawer';
import { VoiceVolumePopover } from './app/voice-volume-popover';
import { usePlaybackScrub } from '../hooks/use-playback-scrub';
import { FullscreenGestureLayer } from './app/fullscreen-gesture-layer';
import { clampSeekTime, readPlayerControl } from '../utils/fullscreen-gesture';
import { useVoice } from '../services/voice-service';
import { useVoiceHandshake } from '../services/use-voice-handshake';
import { formatTime } from '../utils/time';
import { generateLocalVideoPlayerHtml } from '../utils/local-player-html';
import { PC_USER_AGENT } from '../utils/browser-user-agent';
import { createWebPlayerScript } from '../utils/web-player-script';
import { siteRuleService } from '../services/site-rules';
import { PlayerTransitionNotice } from './app/player-transition-notice';
import { PlayerTransition, type LocalMedia, type PlayerMode } from '../utils/player-transition';

import { parsePageMessage } from '../webview/messages';
import { siteEntryTrialScript, type SiteEntryTrial } from '../webview/site-entry-trial';
import { matchesPendingSiteSearchUrl, siteSearchAutofillScript, type PendingSiteSearch } from '../webview/site-search-autofill';
import { androidAutoPictureInPicture, readAndroidPictureInPicture, usePictureInPicture } from '../hooks/use-picture-in-picture';
import {
  FULLSCREEN_ACTION_BUTTON_SIZE, FULLSCREEN_ACTION_GAP, FULLSCREEN_DANMAKU_BUTTON_SIZE, FULLSCREEN_HEADER_HEIGHT, FULLSCREEN_MIC_BUTTON_SIZE,
  FULLSCREEN_PIP_RIGHT_INSET, IOS_PIP_ENTRY_TIMEOUT_MS,
} from '../webview/contracts';
import { usePlayerHud } from './room-player/usePlayerHud';
import { PlayerHeader, type FullscreenVoiceCallState } from './room-player/PlayerHeader';
import { PlayerTransport } from './room-player/PlayerTransport';
import { WebViewErrorFallback, WebViewLoadingFallback } from './room-player/WebViewErrorFallback';
import { FullscreenAmbientInteraction, type AmbientPeerInfo } from './room-player/FullscreenAmbientInteraction';
import { BilibiliLoginOverlay, type BilibiliLoginState } from './room-player/BilibiliLoginOverlay';
import { isBilibiliUrl, normalizeBilibiliDesktopUrl } from '../utils/bilibili-url';
import { usePartnerStore } from '../services/partner';
import { styles } from './room-player/styles';
import { APP_ACCENT } from '../theme/colors';
import { INJECTED_BEFORE_LOAD_SCRIPT, INJECTED_SCRIPT } from '../webview/generated/scripts';
import type { WatchlistItem } from '../services/watchlists';
import { matchesWatchlistLaunch, readWatchlistLocation, watchlistResumeTarget, type WatchlistSample } from '../utils/watchlist-media';

export interface WatchlistLaunch {
  item: WatchlistItem;
  roomId?: string;
  roomInstanceId?: string;
}

export interface RoomWebViewRef {
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
  retryMediaTransition: () => void;
  stopLoading?: () => void;
  navigateTo?: (url: string) => void;
  togglePlayPause: () => void;
  seekRelative: (seconds: number) => void;
  seekTo: (time: number) => void;
  getWatchlistSample: () => WatchlistSample | null;
  setPaused: (paused: boolean) => void;
  setRate: (rate: number) => void;
  setPlaybackRate: (rate: number) => void;
}

export interface PlayerPresentationState {
  hasVideo: boolean;
  mode: 'page' | 'floating' | 'fullscreen';
  sourceRecoveryMediaId?: string;
}

interface RoomWebViewProps {
  initialUrl: string;
  entryLoadingMessage?: string;
  siteEntryTrial?: SiteEntryTrial;
  onSiteEntryTrialResult?: (id: number, ready: boolean) => void;
  pendingSiteSearch?: PendingSiteSearch | null;
  onSiteSearchSubmitted?: (taskId: number) => void;
  isFullscreen: boolean;
  onToggleFullscreen: (force?: boolean) => void;
  isLandscapeBrowse?: boolean;
  onExitLandscapeBrowse?: () => void;
  canGoBack?: boolean;
  unreadChatCount?: number;
  onSiteIcon?: (pageUrl: string, siteIcon: string) => void;
  onNavigationStateChange?: (canGoBack: boolean, canGoForward: boolean, currentUrl: string, title?: string) => void;
  onLampPress?: () => void;
  isPortraitPanelExpanded?: boolean;
  onVideoStateChange?: (state: { currentTime: number; duration: number; paused: boolean }) => void;
  onPlayerPresentationChange?: (state: PlayerPresentationState) => void;
  watchlistLaunch?: WatchlistLaunch | null;
  onWatchlistSample?: (sample: WatchlistSample) => void;
  onWatchlistResumed?: (launch: WatchlistLaunch) => void;
  onBrowserNavigationBlocked?: (reason?: 'arcade-exit') => void;
  onReturnHome?: () => void;
  allowPictureInPicture?: boolean;
  onAndroidPictureInPicture?: (active: boolean) => void;
  isHost?: boolean;
  isFollowingHost?: boolean;
  voiceNeedsLogin?: boolean;
  onRequireVoiceLogin?: () => void;
  onShowToast?: (msg: string, options?: { type?: 'success' | 'info' | 'none' }) => void;
}


function parseExpectedFileName(urlStr: string | null | undefined): string | null {
  if (!urlStr) return null;
  try {
    if (urlStr.startsWith('yiqikan://player') || urlStr.startsWith('local://')) {
      const match = urlStr.match(/[?&](?:file|name)=([^&]+)/);
      if (match) return decodeURIComponent(match[1]);
    }
  } catch {}
  return null;
}

function libvioPageKey(url: string | null | undefined): string | undefined {
  const page = url?.split('#', 1)[0];
  if (page === 'https://libvio.host') return page + '/';
  if (page?.startsWith('https://libvio.host/')) return page;
}

const LIBVIO_VERIFICATION_TITLE = '正在验证您的浏览器';

const isWebViewBootstrapUrl = (url: string) => Platform.OS === 'ios' && (url === '' || url === 'about:blank');

function buildDesktopPlatformOverrideScript(platform: 'MacIntel' | 'Win32'): string {
  const p = JSON.stringify(platform);
  return `(function(){try{if(navigator.platform!==${p}){try{Object.defineProperty(navigator,'platform',{get:function(){return ${p};},configurable:true});}catch(_){if(typeof Navigator!=='undefined'&&Navigator.prototype){Object.defineProperty(Navigator.prototype,'platform',{get:function(){return ${p};},configurable:true});}}}}catch(_){}})();true;`;
}

const RoomWebView = React.forwardRef((
  { initialUrl, isFullscreen, onToggleFullscreen, isLandscapeBrowse = false, onExitLandscapeBrowse, canGoBack = false, unreadChatCount = 0, onNavigationStateChange, onSiteIcon, onLampPress, isPortraitPanelExpanded, onVideoStateChange, onPlayerPresentationChange,
    watchlistLaunch, onWatchlistSample, onWatchlistResumed, onBrowserNavigationBlocked, onReturnHome, allowPictureInPicture = false,
    onAndroidPictureInPicture, isHost = true, isFollowingHost = true, voiceNeedsLogin = false, onRequireVoiceLogin, onShowToast,
    entryLoadingMessage, siteEntryTrial, onSiteEntryTrialResult, pendingSiteSearch, onSiteSearchSubmitted }: RoomWebViewProps,
  ref: React.ForwardedRef<RoomWebViewRef>
) => {
  const webviewRef = useRef<WebView>(null);
  const playerSession = useRef('player-' + Date.now().toString(36) + Math.random().toString(36).slice(2));
  const playerDocument = useRef<string | null>(null);
  const [siteRuleRevision, setSiteRuleRevision] = useState(0);
  useEffect(() => siteRuleService.subscribe(() => setSiteRuleRevision(value => value + 1)), []);
  // Updating the prop supplies the next document's bootstrap. An installed page
  // script refuses replacement, so a cache refresh cannot change an active page.
  const playerScript = useMemo(() => {
    const pipPlatform = `window.__yiqikanPictureInPicturePlatform=${JSON.stringify(Platform.OS)};\n`;
    return pipPlatform + createWebPlayerScript(playerSession.current, siteRuleService.pageScript());
  }, [siteRuleRevision]);
  const [isFloatingPlayer, setIsFloatingPlayer] = useState(false);
  const transition = useRef(new PlayerTransition(url => (url ? (siteRuleService.canonicalPlaybackUrl?.(url) ?? null) : null)));
  const localMedia = useRef<LocalMedia | null>(null);
  const watchlistFrame = useRef<{ media: LocalMedia; sample: WatchlistSample } | null>(null);
  const attemptedWatchlistResume = useRef<{ launch: WatchlistLaunch; target: number } | null>(null);
  const hostMediaKey = useRef('');
  const hostMediaAdoption = useRef(false);
  const episodeAttempt = useRef('');
  const episodeNavigation = useRef('');
  const [switchPhase, setSwitchPhase] = useState<'loading' | 'choose' | null>(null);
  const [currentUrl, setCurrentUrl] = useState(() => normalizeBilibiliDesktopUrl(initialUrl));
  const [activeRuleUrl, setActiveRuleUrl] = useState(() => normalizeBilibiliDesktopUrl(initialUrl));
  const actualUrlRef = useRef(normalizeBilibiliDesktopUrl(initialUrl));
  const [biliLoginState, setBiliLoginState] = useState<BilibiliLoginState>({
    modalVisible: false,
    loggedIn: false,
    hasQr: false,
    onVideoPage: false,
  });
  const biliLoginStateRef = useRef(biliLoginState);
  biliLoginStateRef.current = biliLoginState;
  const biliLoginFlowActiveRef = useRef(false);
  const [biliGuestHintDismissed, setBiliGuestHintDismissed] = useState(false);
  const [biliModalHelperDismissed, setBiliModalHelperDismissed] = useState(false);
  const [biliSavingQr, setBiliSavingQr] = useState(false);
  const biliQrRequestRef = useRef<{ id: string; timer: ReturnType<typeof setTimeout> } | null>(null);

  useEffect(() => {
    void AsyncStorage.getItem('yiqikan:bili_guest_hint_dismissed_v1').then(val => {
      if (val === '1') setBiliGuestHintDismissed(true);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && isBilibiliUrl(actualUrlRef.current || currentUrl)) {
        webviewRef.current?.injectJavaScript('if(window.__yiqikanBiliLogin)window.__yiqikanBiliLogin.refreshState();true;');
      }
    });
    return () => sub.remove();
  }, [currentUrl]);

  useEffect(() => () => {
    if (biliQrRequestRef.current) {
      clearTimeout(biliQrRequestRef.current.timer);
      biliQrRequestRef.current = null;
    }
  }, []);
  const lastErrorUrlRef = useRef<string | undefined>(undefined);
  const earlyDesktopPlatformPrefix = useMemo(() => {
    const target = Platform.OS === 'android' ? siteRuleService.desktopNavigatorPlatform(activeRuleUrl) : null;
    return target ? `${buildDesktopPlatformOverrideScript(target)}\n` : '';
  }, [activeRuleUrl, siteRuleRevision]);
  const ruledBlockedSubresourceHosts = useMemo(
    () => siteRuleService.blockedSubresourceHosts(activeRuleUrl),
    [activeRuleUrl, siteRuleRevision],
  );
  const ruledContentMode = useMemo(
    () => siteRuleService.webviewContentMode(activeRuleUrl) ?? 'desktop',
    [activeRuleUrl, siteRuleRevision],
  );
  const lastDesktopPlatformInjectedRef = useRef('');
  const injectAndroidDesktopPlatformIfNeeded = useCallback((url: string | undefined) => {
    if (Platform.OS !== 'android' || !url || lastDesktopPlatformInjectedRef.current === url) return;
    const target = siteRuleService.desktopNavigatorPlatform(url);
    if (!target) return;
    lastDesktopPlatformInjectedRef.current = url;
    webviewRef.current?.injectJavaScript(buildDesktopPlatformOverrideScript(target));
  }, []);
  const failSiteEntryTrial = (url: string) => {
    if (!siteEntryTrial || url !== siteEntryTrial.url) return false;
    onSiteEntryTrialResult?.(siteEntryTrial.id, false);
    return true;
  };
  const canNavigate = isHost || !isFollowingHost;
  // 搜索与视频站始终使用同一个电脑 UA，避免搜索后变成 App 引导页。
  const [initialNavigationReady, setInitialNavigationReady] = useState(Platform.OS !== 'ios');

  useEffect(() => {
    if (initialNavigationReady) return;
    // iOS 首次先提交电脑 UA 与 contentMode，再加载远端页面。
    const frame = requestAnimationFrame(() => setInitialNavigationReady(true));
    return () => cancelAnimationFrame(frame);
  }, [initialNavigationReady]);

  const isLocalVideoMode = Boolean(
    currentUrl && (currentUrl.startsWith('yiqikan://player') || currentUrl.startsWith('local://'))
  );
  const expectedFileName = useMemo(() => parseExpectedFileName(currentUrl), [currentUrl]);

  const [videoTitle, setVideoTitle] = useState(() => expectedFileName || '当前视频');
  const [headers, setHeaders] = useState<any>({});
  const [videoState, setVideoState] = useState<{ currentTime: number; duration: number; paused: boolean; ended?: boolean; control?: unknown }>({ currentTime: 0, duration: 0, paused: true });
  const videoStateRef = useRef(videoState);
  videoStateRef.current = videoState;
  const [hasVideo, setHasVideo] = useState(false);
  const canGoBackRef = useRef(canGoBack);
  canGoBackRef.current = canGoBack;
  const [loadProgress, setLoadProgress] = useState<number | null>(isLocalVideoMode ? null : 0);
  const [initialPageLoading, setInitialPageLoading] = useState(true);
  const [pageLoaded, setPageLoaded] = useState(false);

  useEffect(() => {
    if (!pendingSiteSearch || siteEntryTrial || !pageLoaded) return;
    if (matchesPendingSiteSearchUrl(pendingSiteSearch, actualUrlRef.current)) {
      webviewRef.current?.injectJavaScript(siteSearchAutofillScript(pendingSiteSearch));
    }
  }, [pendingSiteSearch, siteEntryTrial, pageLoaded]);

  const finishPageLoading = () => {
    setLoadProgress(null);
    setInitialPageLoading(false);
  };
  const playerControl = readPlayerControl(videoState.control);
  const hasWebPipVideo = allowPictureInPicture && !isLocalVideoMode && hasVideo &&
    (isFloatingPlayer || isFullscreen) && !videoState.ended && !switchPhase;
  const pipEligible = hasWebPipVideo && (!videoState.paused || playerControl?.ready === true);
  const autoPip = androidAutoPictureInPicture && pipEligible && !videoState.paused && playerControl?.ready === true;
  const pip = usePictureInPicture(autoPip);
  const pipActive = pip.activeRef;
  const androidPip = Platform.OS === 'android' && pip.active;
  const pipCandidate = useRef(false);
  const stopBackgroundPlayback = useRef<() => void>(() => {});
  const wasPip = useRef(false);
  pipCandidate.current = (Platform.OS === 'ios' ? hasWebPipVideo : pipEligible) && pip.supported;
  const waitForAndroidPip = useRef(false);
  waitForAndroidPip.current = autoPip && pip.supported;
  const androidPipRequestedAt = useRef(0);
  const iosPipRequestedAt = useRef(0);
  const iosPipConfirmation = useRef(0);
  const backgroundPauseSequence = useRef(0);
  const pendingBackgroundPause = useRef<{ id: number; commit: (currentTime: number) => void } | null>(null);
  const appState = useRef(AppState.currentState);
  useEffect(() => { onAndroidPictureInPicture?.(androidPip); }, [androidPip, onAndroidPictureInPicture]);
  useEffect(() => () => onAndroidPictureInPicture?.(false), [onAndroidPictureInPicture]);

  const libvioVerification = useRef<{
    page: string;
    verifying: boolean;
    failedDocument: boolean;
    probeId?: number;
    timeout: ReturnType<typeof setTimeout>;
  } | null>(null);
  const libvioProbeSequence = useRef(0);

  const clearLibvioVerification = () => {
    if (libvioVerification.current) clearTimeout(libvioVerification.current.timeout);
    libvioVerification.current = null;
  };
  useEffect(() => clearLibvioVerification, []);

  const showHttpError = (url: string, statusCode: number) => {
    if (url === actualUrlRef.current) {
      mobileTelemetry.playbackFailure('HTTP');
      if (!canNavigate) failMediaTransition();
    }
    onShowToast?.(`网站返回错误 ${statusCode}，请检查网址或刷新重试`, { type: 'info' });
  };

  const observeLibvioPage = (url: string) => {
    const pending = libvioVerification.current;
    if (!pending || pending.page !== libvioPageKey(url)) return;
    const probeId = ++libvioProbeSequence.current;
    pending.probeId = probeId;
    // WKWebView can emit onLoad before its native title reflects this document.
    webviewRef.current?.injectJavaScript(`(() => {
      if (window !== window.top || location.href.split('#', 1)[0] !== ${JSON.stringify(pending.page)}) return;
      const expected = ${JSON.stringify(LIBVIO_VERIFICATION_TITLE)};
      const heading = document.querySelector('h1')?.textContent?.trim();
      const verifying = document.title.trim() === expected || heading === expected;
      const text = document.body?.innerText?.trim().slice(0, 256) || '';
      const denied = /\\b(?:403\\s+Forbidden|Forbidden|Access Denied)\\b|拒绝访问|禁止访问/i;
      const hasLibvioContent = Boolean(document.querySelector('.MacPlayer, #playleft, .stui-play__list, .stui-vodlist, .stui-header'));
      const status = verifying ? 'verifying' : denied.test(document.title) || denied.test(heading || '') || denied.test(text)
        ? 'denied' : hasLibvioContent ? 'ready' : 'unknown';
      window.ReactNativeWebView.postMessage(JSON.stringify({type: 'LIBVIO_DOCUMENT_STATUS', probeId: ${probeId}, pageUrl: location.href, status}));
    })(); true;`);
  };

  const reportLibvioWaitTimeout = (message: string) => {
    clearLibvioVerification();
    mobileTelemetry.playbackFailure('HTTP');
    if (!canNavigate) failMediaTransition();
    onShowToast?.(message, { type: 'info' });
  };

  const handleLibvioDocumentStatus = ({ probeId, pageUrl, status }: { probeId: number; pageUrl: string; status: 'verifying' | 'denied' | 'ready' | 'unknown' }) => {
    const pending = libvioVerification.current;
    if (!pending || pending.probeId !== probeId || pending.page !== libvioPageKey(pageUrl)) return;
    pending.probeId = undefined;
    if (status === 'verifying') {
      if (pending.verifying) return;
      pending.verifying = true;
      clearTimeout(pending.timeout);
      pending.timeout = setTimeout(() => {
        if (libvioVerification.current === pending) reportLibvioWaitTimeout('Libvio 验证等待超时，请刷新重试');
      }, 60000);
      onShowToast?.('Libvio 正在验证浏览器，完成后将自动进入', { type: 'info' });
    } else if (pending.failedDocument && status === 'denied') {
      clearLibvioVerification();
      showHttpError(pageUrl, 403);
    } else if (status === 'ready' || !pending.failedDocument) {
      clearLibvioVerification();
      setPageLoaded(true);
    }
  };

  // 本地视频模式下保持 HTML 模板的单例稳定性，避免由于 expectedFileName 改变导致 WebView reload 丢失已载入的视频 Blob
  const localPlayerHtml = useMemo(() => {
    if (!isLocalVideoMode) return '';
    return generateLocalVideoPlayerHtml({
      expectedFileName,
      isHost,
    });
    // 注意：仅在初次进入本地模式时生成初始 HTML，后续片名与角色同步全部通过 injectJavaScript 更新
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLocalVideoMode]);

  const webviewSource = useMemo(() => {
    // iOS 部分 WebView 版本会把 about:blank URI 当成本地文件加载并抛出异常。
    // 使用内存 HTML 等待电脑模式配置，不发网络请求，也不进入文件加载路径。
    if (!initialNavigationReady) return { html: '<!doctype html><html><head></head><body></body></html>' };
    if (isLocalVideoMode) {
      return { html: localPlayerHtml, baseUrl: 'https://yiqikan.club' };
    }
    return { uri: currentUrl, headers };
  }, [initialNavigationReady, isLocalVideoMode, localPlayerHtml, isLocalVideoMode ? null : currentUrl, headers]);

  // 本地视频模式下，URL 片名或房主角色发生变更时，动态调用网页内部方法更新而无需重载页面
  useEffect(() => {
    if (!isLocalVideoMode) return;
    webviewRef.current?.injectJavaScript(`
      if (typeof window.__updateExpectedMedia === 'function') {
        window.__updateExpectedMedia(${JSON.stringify(expectedFileName || '')}, ${isHost});
      }
      true;
    `);
  }, [isLocalVideoMode, expectedFileName, isHost]);

  // 全屏 HUD 控制栏显示状态
  const [recoveryLag, setRecoveryLag] = useState<number | null>(null);
  const [localSource, setLocalSource] = useState<PlaybackSource | null>(null);
  const [sourceFollowPending, setSourceFollowPending] = useState(false);
  const [sourceSwitchSupported, setSourceSwitchSupported] = useState(true);
  const [dismissedSourceKey, setDismissedSourceKey] = useState('');
  const sourceAttemptRef = useRef('');
  const manualSourceMediaRef = useRef('');
  const hostSourcePublishedRef = useRef('');
  const currentPlaybackRate = useRoomStore(state => state.currentPlaybackRate);
  const setCurrentPlaybackRate = useRoomStore(state => state.setCurrentPlaybackRate);
  
  const roomState = useRoomStore(state => state.roomState);
  const [fallbackFireworksName, setFallbackFireworksName] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void getRoomEntryName().then((name) => {
      if (active && name) setFallbackFireworksName(name);
    }).catch(() => {});
    return () => { active = false; };
  }, []);
  const fireworksUserId = socketService.getUserId() || null;
  const fireworksRoomId = roomState?.id || null;
  const fireworksMember = useMemo(
    () => (fireworksUserId ? roomState?.members?.find((m) => m.id === fireworksUserId) : undefined),
    [roomState?.members, fireworksUserId],
  );
  const fireworksUserName = useMemo(() => {
    return fireworksMember?.name || fallbackFireworksName || null;
  }, [fireworksMember?.name, fallbackFireworksName]);
  const fireworksContextScript = useMemo(() => {
    const ctx: FireworksHostContext = {
      roomId: fireworksRoomId,
      userName: fireworksUserName,
      userId: fireworksUserId,
      avatarPath: fireworksMember?.avatarPath ?? null,
      source: 'mobile',
    };
    return `(function(){try{var h=location.hostname.toLowerCase(),p=location.pathname.replace(/\\/+$/,'')||'/';if(p==='/fireworks'&&(h==='yiqikan.club'||h.endsWith('.yiqikan.club')||h==='localhost'||h==='127.0.0.1'||h.startsWith('192.168.')||h.startsWith('10.')||h.endsWith('.local'))){var c=${JSON.stringify(ctx)};window.__YIQIKAN_FIREWORKS__=c;window.dispatchEvent(new CustomEvent('yiqikan:fireworks-context',{detail:c}));}}catch(_){}})();`;
  }, [fireworksRoomId, fireworksUserName, fireworksUserId, fireworksMember?.avatarPath]);
  const activityRoomSnapshot = useMemo<ActivityRoomSnapshot>(() => {
    const members = (roomState?.members || []).map((m) => ({
      id: m.id,
      name: m.name,
      isHost: Boolean(m.isHost || roomState?.hostId === m.id),
      avatar: m.avatar,
      avatarPath: m.avatarPath ?? null,
    }));
    const me = members.find((m) => m.id === fireworksUserId) || {
      id: fireworksUserId || 'guest',
      name: fireworksUserName || '无名烟火',
      isHost,
      avatar: fireworksMember?.avatar,
      avatarPath: fireworksMember?.avatarPath ?? null,
    };
    return {
      roomId: fireworksRoomId,
      me,
      members,
      isHost,
      source: 'mobile',
    };
  }, [roomState?.members, roomState?.hostId, fireworksUserId, fireworksUserName, fireworksRoomId, isHost, fireworksMember?.avatar, fireworksMember?.avatarPath]);
  const activityBridgeScript = useMemo(
    () => `${buildMobileActivityBridgeScript(activityRoomSnapshot)}window.__YIQIKAN_NATIVE_SAVE_IMAGE__=true;window.__YIQIKAN_NATIVE_COPY_TEXT__=true;window.__YIQIKAN_NATIVE_HAPTICS__=true;`,
    [activityRoomSnapshot],
  );
  const activityJoinedRef = useRef(false);
  useEffect(() => {
    if (!isTrustedActivityUrl(actualUrlRef.current || currentUrl)) {
      if (activityJoinedRef.current) {
        activityJoinedRef.current = false;
        socketService.emitActivityLeave();
      }
      return;
    }
    webviewRef.current?.injectJavaScript(`${activityBridgeScript}true;`);
  }, [activityBridgeScript, currentUrl]);
  useEffect(() => {
    const unsubscribe = socketService.subscribeActivityEvents((ev) => {
      if (!isTrustedActivityUrl(actualUrlRef.current || currentUrl)) return;
      webviewRef.current?.injectJavaScript(
        `if(window.__yiqikanActivityBus){window.__yiqikanActivityBus.dispatch(${JSON.stringify(ev)});}true;`,
      );
    });
    return () => {
      unsubscribe();
      if (activityJoinedRef.current) {
        activityJoinedRef.current = false;
        socketService.emitActivityLeave();
      }
    };
  }, [currentUrl]);
  useEffect(() => {
    if (!isFireworksPageUrl(actualUrlRef.current || currentUrl)) return;
    webviewRef.current?.injectJavaScript(`${fireworksContextScript}true;`);
  }, [fireworksContextScript, currentUrl]);
  const previousHostRole = useRef({ isHost, roomId: roomState?.id });
  const scrub = usePlaybackScrub({ currentTime: videoState.currentTime, duration: videoState.duration, enabled: isHost && isFullscreen && !switchPhase,
    mediaKey: `${roomState?.id || ''}|${currentUrl}|${roomState?.playback.media?.id || ''}|${playerControl?.key || ''}`,
    onSeek: time => { sendRemoteSeek(time); resetTimers(); } });
  const isConnected = useRoomStore(state => state.isConnected);
  const memberLocalPause = useRoomStore(state => state.memberLocalPause);
  const memberMediaPending = useRoomStore(state => state.memberMediaPending);
  const setMemberLocalPause = useRoomStore(state => state.setMemberLocalPause);
  const lastRemotePlayerEvent = useRoomStore(state => state.lastRemotePlayerEvent);
  useEffect(() => { setRecoveryLag(null); }, [isHost, memberLocalPause, memberMediaPending, roomState?.id, roomState?.hostId, roomState?.playback.media?.id]);

  const { showControls, showRateMenu, setShowRateMenu, isLandscapeDrawerOpen, setIsLandscapeDrawerOpen,
    hudOpacityAnim, lampOpacityAnim, idleTimerRef, pan, isDraggingLamp, resetTimers, toggleControls, gestureActivity, lampPanResponder }
    = usePlayerHud({ isFullscreen, allowLandscapeDrawer: isFullscreen || isLandscapeBrowse, scrub, videoStateRef, onLampPress });
  const [isDanmakuEnabled, setIsDanmakuEnabled] = useState(true);
  const [isFullscreenVoiceMenuOpen, setIsFullscreenVoiceMenuOpen] = useState(false);
  const [isAmbientEnabled, setIsAmbientEnabledState] = useState(true);
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem('@yiqikan_fullscreen_ambient_enabled')
      .then((raw) => {
        if (active && raw === '0') setIsAmbientEnabledState(false);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);
  const handleSetAmbientEnabled = useCallback((next: boolean) => {
    setIsAmbientEnabledState(next);
    void AsyncStorage.setItem('@yiqikan_fullscreen_ambient_enabled', next ? '1' : '0').catch(() => {});
  }, []);
  const partnerRelation = usePartnerStore(state => state.status?.relation ?? null);
  const ambientPeer = useMemo<AmbientPeerInfo | null>(() => {
    const members = roomState?.members;
    if (!members || members.length === 0) return null;
    const peers = fireworksUserId
      ? members.filter((m) => m.id !== fireworksUserId && m.online !== false)
      : [];
    if (peers.length === 0) return null;
    const boundPartnerId = partnerRelation?.partner?.accountId;
    const matched = (boundPartnerId ? peers.find((m) => m.id === boundPartnerId) : undefined) || peers[0];
    return matched ? { id: matched.id, name: matched.name, avatarPath: matched.avatarPath ?? null } : null;
  }, [roomState?.members, fireworksUserId, partnerRelation?.partner?.accountId]);
  const {
    voiceStatus, voiceRoomState, isMuted, isDeafened, callVolume,
    toggleMute, toggleDeafen, setCallVolume, hangupVoice,
    requestVoice, acceptVoice, cancelVoice, stats, remoteAudioPeerIds, notifyVideoPlayback,
  } = useVoice();
  const showWebPip = pipCandidate.current && !pip.active;
  const fullscreenPipAvailable = isFullscreen && hasWebPipVideo && pip.supported && !pip.active &&
    !isLandscapeDrawerOpen && !showRateMenu;
  const iosFullscreenPipAvailable = Platform.OS === 'ios' && fullscreenPipAvailable;
  const showIosFullscreenPip = iosFullscreenPipAvailable && showControls;
  const isVoiceReconnecting = voiceStatus === 'reconnecting';
  const showMic = voiceStatus === 'connected' || isVoiceReconnecting;
  const fullscreenAudioHandshake = useVoiceHandshake(voiceStatus === 'connected', voiceRoomState, fireworksUserId, remoteAudioPeerIds);
  const hasRoomPeers = Boolean(roomState && fireworksUserId && roomState.members.some((m) => m.id !== fireworksUserId));
  const isVoiceInactive = voiceStatus === 'idle' || voiceStatus === 'error';
  const isVoiceCallingOut = isVoiceInactive && voiceRoomState?.mode === 'ringing' && voiceRoomState.initiatorId === fireworksUserId;
  const isVoiceIncomingCall = isVoiceInactive && voiceRoomState?.mode === 'ringing' && voiceRoomState.initiatorId !== fireworksUserId;
  const voiceOccupiedCount = new Set([
    ...(voiceRoomState?.participants.map((p) => p.userId) ?? []),
    ...(voiceRoomState?.pendingConnectIds ?? []),
  ]).size;
  const isVoiceFull = Boolean(
    voiceRoomState?.mode === 'active' &&
      voiceRoomState.maxSeats !== null &&
      voiceOccupiedCount >= voiceRoomState.maxSeats &&
      !voiceRoomState.participants.some((p) => p.userId === fireworksUserId),
  );
  const isVoiceJoinableActive = Boolean(
    isVoiceInactive &&
      voiceRoomState?.mode === 'active' &&
      !voiceRoomState.participants.some((p) => p.userId === fireworksUserId) &&
      !isVoiceFull &&
      voiceOccupiedCount > 0,
  );
  const fullscreenVoiceCallState: FullscreenVoiceCallState | null =
    !showMic && hasRoomPeers && isConnected && voiceStatus !== 'connecting' && !isVoiceFull
      ? isVoiceIncomingCall
        ? 'incoming'
        : isVoiceCallingOut
          ? 'calling'
          : isVoiceJoinableActive
            ? 'join'
            : 'call'
      : null;
  const handleFullscreenVoiceCall = () => {
    if (isVoiceIncomingCall) void acceptVoice(false);
    else if (isVoiceCallingOut) void cancelVoice();
    else if (!isVoiceJoinableActive && voiceNeedsLogin && onRequireVoiceLogin) onRequireVoiceLogin();
    else void requestVoice(false);
  };
  const fullscreenVoiceSlotCount = showMic ? 2 : fullscreenVoiceCallState ? 1 : 0;
  const fullscreenPipRightInset =
    FULLSCREEN_PIP_RIGHT_INSET +
    FULLSCREEN_DANMAKU_BUTTON_SIZE +
    FULLSCREEN_ACTION_GAP +
    fullscreenVoiceSlotCount * (FULLSCREEN_MIC_BUTTON_SIZE + FULLSCREEN_ACTION_GAP);
  useEffect(() => {
    if ((!isFullscreen || !showMic) && isFullscreenVoiceMenuOpen) {
      setIsFullscreenVoiceMenuOpen(false);
    }
  }, [isFullscreen, showMic, isFullscreenVoiceMenuOpen]);
  const webPipPolicy = `window.__yiqikanAllowPictureInPicture=${showWebPip};window.__yiqikanFullscreenPipAvailable=${iosFullscreenPipAvailable};window.__yiqikanShowFullscreenPip=${showIosFullscreenPip};window.__yiqikanFullscreenPipRightInset=${fullscreenPipRightInset};window.__yiqikanAndroidPip=${androidPip};`;
  useEffect(() => {
    webviewRef.current?.injectJavaScript(`${webPipPolicy}window.__yiqikanPlayer?.refreshPictureInPicture();true;`);
  }, [webPipPolicy]);

  const enterAndroidPip = () => {
    if (Platform.OS !== 'android' || pipActive.current) return;
    if (!pipCandidate.current) {
      if (fullscreenPipAvailable) onShowToast?.('视频还在加载，稍后再试');
      return;
    }
    const failed = () => {
      androidPipRequestedAt.current = 0;
      onShowToast?.('系统未能打开小窗');
    };
    androidPipRequestedAt.current = Date.now();
    void pip.enterAndroid()?.then(entered => { if (!entered) failed(); }).catch(failed);
  };

  useEffect(() => {
    if (hasVideo) notifyVideoPlayback(videoState.paused);
  }, [hasVideo, videoState.paused, voiceStatus, notifyVideoPlayback]);

  const chatMessages = useRoomStore(state => state.chatMessages);
  useEffect(() => {
    // 严格限制仅在本地开发测试环境下响应调试用视频注入指令
    if (!__DEV__) return;
    if (!chatMessages || chatMessages.length === 0) return;
    const latest = chatMessages[chatMessages.length - 1];
    if (latest && typeof latest.message === 'string' && latest.message.startsWith('/test_load_media')) {
      const parts = latest.message.split(' ');
      const mediaUrl = parts[1] || 'http://127.0.0.1:9999/real_sample.mp4';
      const mediaName = parts[2] || '流浪地球2.2023.IMAX.mkv';
      webviewRef.current?.injectJavaScript(`
        if (typeof window.__loadTestVideo === 'function') {
          window.__loadTestVideo(${JSON.stringify(mediaUrl)}, ${JSON.stringify(mediaName)});
        }
        true;
      `);
    }
  }, [chatMessages]);

  // 注册全局回传当前播放状态的 getter
  const currentPlaybackRateRef = useRef(currentPlaybackRate);
  currentPlaybackRateRef.current = currentPlaybackRate;

  const querySequenceRef = useRef(0);
  const pendingPlaybackQueryRef = useRef<{
    id: number; promise: Promise<RealtimePlayback | null>;
    resolve: (value: RealtimePlayback | null) => void;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const lastHostReportRef = useRef<{ paused: boolean; rate: number } | null>(null);
  const wasBufferingRef = useRef(false);

  const presentationMode = (): PlayerMode => isFullscreen ? 'fullscreen' : isFloatingPlayer ? 'floating' : 'page';
  const cancelHostEpisode = () => {
    episodeAttempt.current = '';
    episodeNavigation.current = '';
    webviewRef.current?.injectJavaScript('if(window.__yiqikanPlayer)window.__yiqikanPlayer.cancelFollowMedia?.(); true;');
  };
  const cancelHostSource = () => {
    setSourceFollowPending(false);
    webviewRef.current?.injectJavaScript('if(window.__yiqikanPlayer)window.__yiqikanPlayer.cancelFollowSource?.(); true;');
  };
  const publishHostSourceIfNeeded = (source?: PlaybackSource) => {
    if (!source?.label) return;
    const state = useRoomStore.getState();
    const room = state.roomState;
    const known = room?.playback.media;
    if (!state.isHost || !room?.id || !known?.id) return;
    if (known.source && known.source.label === source.label && known.source.id === source.id) return;
    const sentKey = `${known.id}|${source.id || ''}:${source.label}`;
    if (hostSourcePublishedRef.current === sentKey) return;
    hostSourcePublishedRef.current = sentKey;
    const updatedMedia: PlaybackMedia = { ...known, source };
    socketService.sendPlayerEvent({
      roomId: room.id,
      actorId: socketService.getUserId(),
      action: 'video_sync',
      currentTime: videoStateRef.current.currentTime,
      paused: videoStateRef.current.paused,
      playbackRate: currentPlaybackRateRef.current,
      duration: videoStateRef.current.duration || room.playback.duration,
      media: updatedMedia,
    });
  };
  const attemptHostSource = (force = false) => {
    const state = useRoomStore.getState();
    const room = state.roomState;
    const hostMedia = room?.playback.media;
    const hostSource = hostMedia?.source;
    const local = localMedia.current;
    if (state.isHost || !room || !isFollowingHost || isLocalVideoMode || AppState.currentState !== 'active'
      || transition.current.pending || !playerDocument.current || !local?.ready || !hostMedia?.id || !hostSource?.label) return;
    const sameCanonicalMedia = Boolean(
      hostMedia.pageUrl && local.pageUrl
      && siteRuleService.canonicalPlaybackUrl?.(hostMedia.pageUrl)
      && siteRuleService.canonicalPlaybackUrl?.(hostMedia.pageUrl) === siteRuleService.canonicalPlaybackUrl?.(local.pageUrl)
      && (!hostMedia.episode || (local.episode && hostMedia.episode.label === local.episode.label))
    );
    if (hostMedia.contentId && local.contentId && hostMedia.contentId !== local.contentId && !sameCanonicalMedia) return;
    if (!force && manualSourceMediaRef.current === hostMedia.id) return;
    if (local.source && samePlaybackSource(hostSource, local.source)) {
      setSourceFollowPending(false);
      return;
    }
    const key = `${hostMedia.id}|${hostSource.label}|${playerDocument.current}`;
    if (!force && sourceAttemptRef.current === key) return;
    sourceAttemptRef.current = key;
    setSourceFollowPending(true);
    setSourceSwitchSupported(true);
    webviewRef.current?.injectJavaScript(`if(window.__yiqikanPlayer)window.__yiqikanPlayer.followSource(${JSON.stringify(hostSource)}); true;`);
  };
  const reflectTransition = () => {
    const phase = transition.current.noticePhase(isHost);
    setSwitchPhase(phase);
    const state = useRoomStore.getState();
    state.setMemberMediaPending(!state.isHost && Boolean(transition.current.pending));
  };
  const suspendOldPlayer = (pause = true) => {
    cancelHostEpisode();
    cancelHostSource();
    reflectTransition();
    webviewRef.current?.injectJavaScript(`window.__followSyncEnabled=false;if(window.__resetVideoSync)window.__resetVideoSync();if(window.__yiqikanPlayer){${pause ? 'window.__yiqikanPlayer.pauseAll();' : ''}window.__yiqikanPlayer.restore(false);} true;`);
    setIsFloatingPlayer(false);
    if (isFullscreen) onToggleFullscreen(false);
  };
  const restorePresentation = (mode: PlayerMode) => {
    cancelHostEpisode();
    reflectTransition();
    const state = useRoomStore.getState();
    webviewRef.current?.injectJavaScript(`window.__followSyncEnabled=${!state.isHost && !state.memberLocalPause && !state.memberMediaPending && Boolean(state.roomState) && (AppState.currentState === 'active' || pipActive.current)};if(window.__yiqikanPlayer)window.__yiqikanPlayer.present(${JSON.stringify(mode)}); true;`);
    if (mode === 'fullscreen') onToggleFullscreen(true);
    if (!isHost) {
      attemptHostSource();
      requestLatestPlayback();
    }
  };
  const observeHostMedia = () => {
    const state = useRoomStore.getState(), room = state.roomState;
    if (state.isHost || !room) { cancelHostEpisode(); return; }
    if (!isFollowingHost || transition.current.host?.room !== `${room.id}|${room.hostId}`) cancelHostEpisode();
    const wasPending = Boolean(transition.current.pending);
    const priorPhase = transition.current.pending?.phase;
    const priorMode = transition.current.pending?.mode || presentationMode();
    const changed = transition.current.observe(`${room.id}|${room.hostId}`, room.playback.url || '', room.playback.media,
      isFollowingHost && !isLocalVideoMode, presentationMode(), localMedia.current);
    if (changed) suspendOldPlayer();
    // Host metadata can arrive after a deduplicated local readiness report.
    // Reconcile both orders instead of waiting for the page to report it again.
    const mode = localMedia.current ? transition.current.ready(localMedia.current) : null;
    if (mode !== null) { restorePresentation(mode); return; }
    if (!changed) {
      if (wasPending && !transition.current.pending) restorePresentation(priorMode);
      else if (priorPhase !== transition.current.pending?.phase) reflectTransition();
      return;
    }
    const pending = transition.current.pending;
    const canonicalPending = pending?.targetUrl ? siteRuleService.canonicalPlaybackUrl?.(pending.targetUrl) : null;
    const canonicalLocal = localMedia.current?.pageUrl ? siteRuleService.canonicalPlaybackUrl?.(localMedia.current.pageUrl) : null;
    const sameTargetPath = Boolean(
      pending?.targetUrl && localMedia.current?.pageUrl && (
        pending.targetUrl.split(/[?#]/)[0] === localMedia.current.pageUrl.split(/[?#]/)[0]
        || (canonicalPending && canonicalLocal && canonicalPending === canonicalLocal)
      )
    );
    if (pending && (!pending.newDocument || (sameTargetPath && playerDocument.current !== pending.documentId))) {
      attemptHostEpisode();
    }
  };
  const startPageTransition = (event?: { nativeEvent?: { url?: string; isHistoryUpdate?: boolean } }) => {
    // Android also reports pushState/replaceState/back-forward history through
    // onLoadStart. Only a real main-document load invalidates its media.
    if (event?.nativeEvent?.isHistoryUpdate) return;
    if (event) setPageLoaded(false);
    const libvioPending = libvioVerification.current;
    if (event?.nativeEvent?.url && libvioPending) {
      if (libvioPageKey(event.nativeEvent.url) !== libvioPending.page) clearLibvioVerification();
      else {
        libvioPending.failedDocument = false;
        libvioPending.probeId = undefined;
      }
    }
    mobileTelemetry.beginPlayback(event?.nativeEvent?.url || actualUrlRef.current || currentUrl);
    cancelHostEpisode();
    cancelHostSource();
    setLocalSource(null);
    if (!isBilibiliUrl(event?.nativeEvent?.url || actualUrlRef.current || currentUrl)) {
      setBiliLoginState({ modalVisible: false, loggedIn: false, hasQr: false, onVideoPage: false });
      setBiliModalHelperDismissed(false);
      biliLoginFlowActiveRef.current = false;
    }
    if (isLocalVideoMode) return;
    if (!localMedia.current && !hasVideo && !transition.current.pending && presentationMode() === 'page') { setHasVideo(false); return; }
    transition.current.loading(presentationMode(), localMedia.current, event?.nativeEvent?.url);
    suspendOldPlayer();
    setHasVideo(false);
    webviewRef.current?.injectJavaScript('if(window.__yiqikanPlayer)window.__yiqikanPlayer.invalidateContext(); true;');
  };
  const attemptHostEpisode = () => {
    const pending = transition.current.pending;
    const state = useRoomStore.getState();
    if (state.isHost || !state.roomState || !isFollowingHost || isLocalVideoMode || AppState.currentState !== 'active'
      || transition.current.host?.room !== `${state.roomState.id}|${state.roomState.hostId}` || !playerDocument.current
      || pending?.phase !== 'loading' || !pending.media?.episode
      || (pending.newDocument && playerDocument.current === pending.documentId)) return;
    const key = `${pending.media.id}|${playerDocument.current}`;
    if (episodeAttempt.current === key) return;
    episodeAttempt.current = key;
    webviewRef.current?.injectJavaScript(`if(window.__yiqikanPlayer)window.__yiqikanPlayer.followMedia(${JSON.stringify(pending.media)}); true;`);
  };
  const failMediaTransition = (discoveryTimedOut = false) => {
    cancelHostEpisode();
    transition.current.fail(discoveryTimedOut);
    reflectTransition();
    if (isFullscreen) onToggleFullscreen(false);
  };
  const retryMediaTransition = () => {
    const state = useRoomStore.getState();
    if (state.isHost || !isFollowingHost || !state.roomState?.playback.url || !transition.current.retry()) return;
    cancelHostEpisode();
    reflectTransition();
    // Re-run discovery without a document/source change first. Only a member
    // action reloads the page; passive host samples never trigger reload loops.
    const mode = localMedia.current ? transition.current.ready(localMedia.current) : null;
    if (mode !== null) { restorePresentation(mode); return; }
    clearLibvioVerification();
    setPageLoaded(false);
    const target = state.roomState.playback.url;
    actualUrlRef.current = target;
    if (currentUrl !== target) setCurrentUrl(target);
    else webviewRef.current?.reload();
  };
  const confirmMemberMedia = () => {
    if (isHost || useRoomStore.getState().isHost || isFollowingHost) return;
    if (!hasVideo || !localMedia.current?.ready) { onShowToast?.('请先在网页中打开对应视频'); return; }
    const mode = transition.current.confirm();
    setMemberLocalPause(false);
    restorePresentation(mode);
  };

  useEffect(() => {
    if (isHost) {
      if (localMedia.current?.ready && localMedia.current.source) {
        publishHostSourceIfNeeded(localMedia.current.source);
      }
      return;
    }
    attemptHostSource();
  }, [
    isHost,
    isFollowingHost,
    isLocalVideoMode,
    roomState?.playback.media?.id,
    roomState?.playback.media?.source?.id,
    roomState?.playback.media?.source?.label,
  ]);

  // Publish the role/navigation policy before an episode attempt in this render.
  // Returning from free browsing otherwise makes the WebView reject the attempt
  // under its previous permission, while native dedup prevents another attempt.
  useEffect(() => {
    if (canNavigate) cancelHostEpisode();
    webviewRef.current?.injectJavaScript(`
      window.__canNavigate = ${canNavigate};
      window.__isHost = ${isHost};
      if (typeof window.__updateHostRole === 'function') {
        window.__updateHostRole(${isHost});
      }
      true;
    `);
  }, [canNavigate, isHost]);

  useEffect(() => {
    observeHostMedia();
  }, [roomState?.id, roomState?.hostId, roomState?.playback.url, roomState?.playback.media?.id, isFollowingHost]);

  useEffect(() => {
    // A host SPA can finish decoding before its later navigation/load_url
    // clears room media. Ask the current document to publish readiness again.
    if (!isHost || !roomState?.playback.url || roomState.playback.media) return;
    hostMediaKey.current = '';
    webviewRef.current?.injectJavaScript('if(window.__yiqikanPlayer)window.__yiqikanPlayer.invalidateContext(); true;');
  }, [isHost, roomState?.playback.url, roomState?.playback.media?.id]);

  useEffect(() => {
    const previous = previousHostRole.current;
    previousHostRole.current = { isHost, roomId: roomState?.id };
    hostMediaAdoption.current = Boolean(isHost && !previous.isHost && previous.roomId === roomState?.id && roomState?.playback.media);
    if (!isHost) return;
    cancelHostEpisode();
    transition.current.pending = null;
    transition.current.host = null;
    hostMediaKey.current = '';
    reflectTransition();
    webviewRef.current?.injectJavaScript('if(window.__yiqikanPlayer)window.__yiqikanPlayer.invalidateContext(); true;');
  }, [isHost, roomState?.id]);

  useEffect(() => {
    if (switchPhase !== 'loading' || (!isHost && !isLocalVideoMode && !pageLoaded)) return;
    const pending = transition.current.pending;
    const timer = setTimeout(() => {
      if (transition.current.pending === pending && transition.current.noticePhase(isHost) === 'loading'
        && !libvioVerification.current) failMediaTransition(true);
    }, 12000);
    return () => clearTimeout(timer);
  }, [switchPhase, isHost, isLocalVideoMode, pageLoaded, roomState?.playback.url, roomState?.playback.media?.id]);

  useEffect(() => () => { cancelHostEpisode(); useRoomStore.getState().setMemberMediaPending(false); }, []);

  useEffect(() => {
    if (isConnected) lastHostReportRef.current = null; // Publish one live state after reconnect.
  }, [isConnected]);

  useEffect(() => {
    socketService.registerPlaybackGetter(() => {
      if (transition.current.pending || siteRuleService.privatePlaybackPage(actualUrlRef.current)) return Promise.resolve(null);
      if (pendingPlaybackQueryRef.current) return pendingPlaybackQueryRef.current.promise;
      if (!webviewRef.current) return Promise.resolve(null);
      const id = ++querySequenceRef.current;
      let resolve!: (value: RealtimePlayback | null) => void;
      const promise = new Promise<RealtimePlayback | null>(done => { resolve = done; });
      const timer = setTimeout(() => {
        if (pendingPlaybackQueryRef.current?.id === id) pendingPlaybackQueryRef.current = null;
        resolve(null); // Never label a stale React cache as a fresh host sample.
      }, 800);
      pendingPlaybackQueryRef.current = { id, promise, resolve, timer };
      try {
        webviewRef.current.injectJavaScript(`if(window.__queryRealtimeStatus) window.__queryRealtimeStatus(${id}); true;`);
      } catch {
        clearTimeout(timer);
        pendingPlaybackQueryRef.current = null;
        resolve(null);
      }
      return promise;
    });
    return () => {
      socketService.unregisterPlaybackGetter();
      const pending = pendingPlaybackQueryRef.current;
      if (pending) { clearTimeout(pending.timer); pending.resolve(null); }
      pendingPlaybackQueryRef.current = null;
    };
  }, []);

  useEffect(() => {
    lastHostReportRef.current = null;
    wasBufferingRef.current = false;
    const pending = pendingPlaybackQueryRef.current;
    if (pending) { clearTimeout(pending.timer); pending.resolve(null); pendingPlaybackQueryRef.current = null; }
    webviewRef.current?.injectJavaScript('if(window.__resetVideoSync) window.__resetVideoSync(); true;');
  }, [roomState?.id, roomState?.hostId, roomState?.playback.url]);

  useEffect(() => {
    webviewRef.current?.injectJavaScript(`window.__followSyncEnabled = ${(AppState.currentState === 'active' || pip.active) && !isHost && !memberLocalPause && !memberMediaPending && Boolean(roomState)}; if(!window.__followSyncEnabled && window.__resetVideoSync) window.__resetVideoSync(); true;`);
  }, [isHost, memberLocalPause, memberMediaPending, roomState?.id, pip.active]);

  useEffect(() => {
    if (scrub.seekFailed) {
      scrub.dismissSeekFailure();
      onShowToast?.('未能跳转，请重试');
    }
  }, [scrub.seekFailed, onShowToast]);

  // AppState 切后台与恢复
  const wasHostPlayingBeforeBackground = useRef(false);

  useEffect(() => {
    let backgroundTimer: ReturnType<typeof setTimeout> | undefined;
    const disableFollow = () => {
      cancelHostEpisode();
      webviewRef.current?.injectJavaScript('window.__followSyncEnabled = false; if(window.__resetVideoSync) window.__resetVideoSync(); true;');
    };
    const pauseInBackground = () => {
      if (appState.current !== 'background' || pipActive.current) return;
      disableFollow();
      const state = useRoomStore.getState();
      const roomId = state.roomState?.id;
      if (!state.isHost || !roomId || transition.current.pending || siteRuleService.privatePlaybackPage(actualUrlRef.current)
        || videoStateRef.current.paused) return;
      const commit = (currentTime: number) => {
        const latest = useRoomStore.getState();
        if (appState.current !== 'background' || pipActive.current || !latest.isHost || latest.roomState?.id !== roomId
          || transition.current.pending || siteRuleService.privatePlaybackPage(actualUrlRef.current)) return;
        wasHostPlayingBeforeBackground.current = true;
        socketService.sendPlayerEvent({
          roomId, actorId: socketService.getUserId(), action: 'pause',
          currentTime, paused: true, playbackRate: currentPlaybackRateRef.current,
        });
        setVideoState(prev => ({ ...prev, currentTime, paused: true }));
      };
      if (Platform.OS === 'ios' && (pipCandidate.current || iosPipRequestedAt.current) && playerDocument.current) {
        // A delayed WebKit message is not proof that the video is outside PiP.
        if (pendingBackgroundPause.current) return;
        const id = ++backgroundPauseSequence.current;
        pendingBackgroundPause.current = { id, commit };
        webviewRef.current?.injectJavaScript(`window.__yiqikanPlayer?.pauseOutsidePictureInPicture(${id}); true;`);
        return;
      }
      webviewRef.current?.injectJavaScript('if(window.__syncCmd) window.__syncCmd({ paused: true }); true;');
      commit(videoStateRef.current.currentTime);
    };
    stopBackgroundPlayback.current = pauseInBackground;
    const subscription = AppState.addEventListener('change', nextAppState => {
      const previous = appState.current;
      if (nextAppState === previous) return;
      appState.current = nextAppState;
      pendingBackgroundPause.current = null;
      if (backgroundTimer) clearTimeout(backgroundTimer);
      const iosPipRequest = iosPipRequestedAt.current;
      const iosPipWait = iosPipRequest
        ? IOS_PIP_ENTRY_TIMEOUT_MS - (Date.now() - iosPipRequest)
        : 0;
      if (!pipActive.current && nextAppState === 'inactive' && iosPipWait <= 0) disableFollow();
      if (nextAppState === 'background' && !pipActive.current) {
        if (Platform.OS === 'ios' && (iosPipWait > 0 || pipCandidate.current)) {
          // AppState can overtake both the click and the mode event from an iframe.
          const confirmation = iosPipConfirmation.current;
          webviewRef.current?.injectJavaScript('window.__yiqikanPlayer?.reportPictureInPicture(); true;');
          backgroundTimer = setTimeout(() => {
            if (iosPipConfirmation.current !== confirmation) return;
            // If the click arrived after AppState, wait out the rest of that request.
            const request = iosPipRequestedAt.current;
            const remaining = request ? IOS_PIP_ENTRY_TIMEOUT_MS - (Date.now() - request) : 0;
            if (request !== iosPipRequest && remaining > 0) {
              backgroundTimer = setTimeout(() => {
                if (iosPipConfirmation.current === confirmation) pauseInBackground();
              }, remaining);
            } else pauseInBackground();
          }, iosPipWait > 0 ? iosPipWait : 450);
        } else if (waitForAndroidPip.current || Date.now() - androidPipRequestedAt.current < 1000) {
          // AppState can reach JS before Android confirms either entry path.
          backgroundTimer = setTimeout(() => {
            const nativeStatus = readAndroidPictureInPicture();
            if (!nativeStatus) { pauseInBackground(); return; }
            void nativeStatus.then(active => { if (!active) pauseInBackground(); }).catch(pauseInBackground);
          }, 450);
        } else pauseInBackground();
      }

      // 2. 切回前台：精准获取 DOM 真实状态，杜绝使用陈旧进度倒带广播
      if (previous.match(/inactive|background/) && nextAppState === 'active') {
        androidPipRequestedAt.current = 0;
        if (previous === 'background') iosPipRequestedAt.current = 0;
        const state = useRoomStore.getState();
        webviewRef.current?.injectJavaScript(`window.__followSyncEnabled = ${!state.isHost && !state.memberLocalPause && !state.memberMediaPending && Boolean(state.roomState)}; true;`);
        if (state.roomState?.id) {
          // 向 WebView 注入查询真实状态
          webviewRef.current?.injectJavaScript(`
            if (typeof window.__queryRealtimeStatus === 'function') {
              window.__queryRealtimeStatus();
            } else {
              var v = document.querySelector('video');
              if (v && window.ReactNativeWebView) {
                window.ReactNativeWebView.postMessage(JSON.stringify({
                  type: 'MEDIA_REALTIME_STATUS',
                  payload: { paused: v.paused, currentTime: v.currentTime, duration: v.duration || 0, playbackRate: v.playbackRate || 1 }
                }));
              }
            }
            true;
          `);

          if (state.isHost) {
            if (wasHostPlayingBeforeBackground.current) {
              wasHostPlayingBeforeBackground.current = false;
              const msg = '已切回前台，房间处于暂停状态，点击继续播放';
              if (onShowToast) onShowToast(msg);
              else useRoomStore.getState().showToast(msg);
            }
            // 房主切回前台：绝不主动广播陈旧 video_sync，等房主点击播放时自然以校准后的真实进度广播
          } else {
            // 普通成员切回前台：主动向房主请求最新对齐进度
            attemptHostEpisode();
            socketService.requestPlaybackSync(state.roomState.id);
          }
        }
      }

    });

    return () => {
      if (backgroundTimer) clearTimeout(backgroundTimer);
      pendingBackgroundPause.current = null;
      stopBackgroundPlayback.current = () => {};
      subscription.remove();
    };
  }, [onShowToast, isFollowingHost, isLocalVideoMode]);

  useEffect(() => {
    const exited = wasPip.current && !pip.active;
    wasPip.current = pip.active;
    if (!exited) return;
    const timer = setTimeout(() => stopBackgroundPlayback.current(), 450);
    return () => clearTimeout(timer);
  }, [pip.active]);

  useEffect(() => {
    if (isHost || !roomState?.id || !hasVideo || memberLocalPause || memberMediaPending) return;
    const roomId = roomState.id;
    const timer = setInterval(() => {
      if (appState.current === 'active' || pipActive.current) socketService.requestPlaybackSync(roomId, false);
    }, 1000);
    return () => clearInterval(timer);
  }, [isHost, roomState?.id, hasVideo, memberLocalPause, memberMediaPending]);

  // 保持常亮（播放视频或打开游乐场/自习室/烟花等互动页时均防熄屏）
  const isActivityPage = isTrustedActivityUrl(currentUrl);
  useEffect(() => {
    if ((hasVideo && !videoState.paused) || isActivityPage) {
      activateKeepAwakeAsync('webview-active').catch(() => {});
    } else {
      deactivateKeepAwake('webview-active').catch(() => {});
    }
    return () => {
      deactivateKeepAwake('webview-active').catch(() => {});
    };
  }, [hasVideo, videoState.paused, isActivityPage]);

  const handleTogglePlayPause = () => {
    if (!isHost) {
      if (useRoomStore.getState().memberMediaPending) { onShowToast?.('房主已切换视频，请先选择对应影片或集数'); return; }
      // 普通成员本地暂停或追赶
      if (videoState.paused) {
        // 恢复跟播
        setMemberLocalPause(false);
        socketService.requestPlaybackSync(roomState?.id || '');
        if (onShowToast) onShowToast('已恢复跟播房主进度');
      } else {
        // 本地暂停
        setMemberLocalPause(true);
        applyLocalPause();
        if (onShowToast) onShowToast('已临时本地暂停，点击追赶即可同步');
      }
      return;
    }
    sendRemoteSync(!videoState.paused);
  };

  const handleCatchUpHost = () => {
    if (useRoomStore.getState().memberMediaPending) { onShowToast?.('请先选择对应影片或集数，再继续同步'); return; }
    setMemberLocalPause(false);
    setRecoveryLag(null);
    if (roomState?.id) {
      socketService.requestPlaybackSync(roomState.id);
      onShowToast?.('正在追赶房主播放进度...');
    }
  };

  const handleSelectPlaybackRate = (rate: number) => {
    if (!isHost || transition.current.pending) return;
    setCurrentPlaybackRate(rate);
    setShowRateMenu(false);
    resetTimers();

    const script = `if(window.__syncCmd) window.__syncCmd({ playbackRate: ${rate} }); true;`;
    webviewRef.current?.injectJavaScript(script);

    if (isHost && roomState && !siteRuleService.privatePlaybackPage(actualUrlRef.current)) {
      socketService.sendPlayerEvent({
        roomId: roomState.id,
        actorId: socketService.getUserId(),
        action: 'rate_change',
        currentTime: videoState.currentTime,
        paused: videoState.paused,
        playbackRate: rate,
      });
      if (onShowToast) onShowToast(`已设置倍速: ${rate}x (全员已同步)`);
    } else {
      if (onShowToast) onShowToast(`已设置本地倍速: ${rate}x`);
    }
  };

  const reloadCurrentPage = () => {
    clearLibvioVerification();
    setPageLoaded(false);
    cancelHostEpisode();
    webviewRef.current?.reload();
  };

  React.useImperativeHandle(ref, () => ({
    goBack: () => { clearLibvioVerification(); cancelHostEpisode(); webviewRef.current?.goBack(); },
    goForward: () => { clearLibvioVerification(); cancelHostEpisode(); webviewRef.current?.goForward(); },
    reload: reloadCurrentPage,
    retryMediaTransition,
    stopLoading: () => {
      finishPageLoading();
      clearLibvioVerification();
      cancelHostEpisode();
      webviewRef.current?.stopLoading();
    },
    navigateTo: (rawUrl: string) => {
      if (!rawUrl) return;
      const url = normalizeBilibiliDesktopUrl(rawUrl);
      cancelHostEpisode();
      const needsHistoryNavigation = url === currentUrl && url !== actualUrlRef.current;
      if (url !== currentUrl || needsHistoryNavigation) {
        clearLibvioVerification();
        setPageLoaded(false);
      }
      actualUrlRef.current = url;
      setCurrentUrl(url);
      setActiveRuleUrl(url);
      const parsedName = parseExpectedFileName(url);
      if (parsedName) setVideoTitle(parsedName);
      const isLocal = url.startsWith('yiqikan://') || url.startsWith('local://');
      // A new source already loads natively. Only use JS when returning to the
      // unchanged source prop after a browser-history navigation.
      if (needsHistoryNavigation && !isLocal && initialNavigationReady) {
        webviewRef.current?.injectJavaScript(`window.location.href = ${JSON.stringify(url)}; true;`);
      }
    },
    togglePlayPause: handleTogglePlayPause,
    seekRelative: (seconds: number) => {
      const targetTime = Math.max(0, Math.min(videoState.duration || 99999, videoState.currentTime + seconds));
      sendRemoteSeek(targetTime);
    },
    seekTo: (time: number) => sendRemoteSeek(time),
    getWatchlistSample: () => {
      const frame = watchlistFrame.current;
      return frame && frame.media === localMedia.current && !transition.current.pending && !siteRuleService.privatePlaybackPage(actualUrlRef.current)
        && readWatchlistLocation(actualUrlRef.current, frame.media) ? frame.sample : null;
    },
    setPaused: (paused: boolean) => {
      if (isHost) sendRemoteSync(paused);
      else {
        setMemberLocalPause(paused);
        if (paused) applyLocalPause();
        else if (roomState?.id) socketService.requestPlaybackSync(roomState.id);
      }
    },
    setRate: handleSelectPlaybackRate,
    setPlaybackRate: handleSelectPlaybackRate,
  }));

  // 全屏 / 横屏网页返回键处理
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isLandscapeDrawerOpen && (isFullscreen || isLandscapeBrowse)) {
        setIsLandscapeDrawerOpen(false);
        return true;
      }
      if (isFullscreen) { onToggleFullscreen(false); return true; }
      if (isLandscapeBrowse) {
        if (canNavigate && canGoBackRef.current) {
          webviewRef.current?.goBack();
        } else {
          onExitLandscapeBrowse?.();
        }
        return true;
      }
      if (isFloatingPlayer) {
        webviewRef.current?.injectJavaScript('if(window.__yiqikanPlayer) window.__yiqikanPlayer.restore(); true;');
        return true;
      }
      return false;
    });
    return () => listener.remove();
  }, [isFullscreen, isLandscapeBrowse, isLandscapeDrawerOpen, isFloatingPlayer, canNavigate, onToggleFullscreen, onExitLandscapeBrowse, setIsLandscapeDrawerOpen]);

  useEffect(() => {
    if (isFullscreen && transition.current.pending) { onToggleFullscreen(false); return; }
    const script = `if(window.__syncCmd) window.__syncCmd({ fullscreen: ${isFullscreen || androidPip} }); true;`;
    webviewRef.current?.injectJavaScript(script);
  }, [isFullscreen, androidPip]);

  useEffect(() => {
    webviewRef.current?.injectJavaScript(`window.__yiqikanLandscapeBrowse=${isLandscapeBrowse};true;`);
  }, [isLandscapeBrowse]);

  // 远端同步事件响应
  useEffect(() => {
    if (!lastRemotePlayerEvent) return;
    const { action, currentTime, paused, actorId, playbackRate } = lastRemotePlayerEvent;
    
    // 如果是房主自己，或事件来自自己，不回环执行
    if (isHost || actorId === socketService.getUserId()) {
      return;
    }

    observeHostMedia();
    if (useRoomStore.getState().memberMediaPending || transition.current.pending) return;
    const expectedMedia = useRoomStore.getState().roomState?.playback.media?.id;
    if (lastRemotePlayerEvent.media?.id && expectedMedia && lastRemotePlayerEvent.media.id !== expectedMedia) return;

    // 自由浏览只解除页面跟随；成员使用自己的片源时仍同步房主的播放状态。

    // 如果当前成员处于本地暂停，且不是房主切新视频，暂不强制改变播放状态
    if (memberLocalPause && action !== 'load_url') {
      return;
    }
    
    if (typeof playbackRate === 'number' && Number.isFinite(playbackRate) && playbackRate > 0) setCurrentPlaybackRate(playbackRate);
    const rate = typeof playbackRate === 'number' ? playbackRate : currentPlaybackRate;

    // 提取房主称谓（个性化提示）
    const hostMember = roomState?.members?.find(m => m.id === roomState?.hostId);
    const partnerName = hostMember?.name ? `「${hostMember.name}」` : 'TA';

    let script = '';
    if (action === 'play' || action === 'pause' || action === 'seek' || action === 'rate_change' || action === 'video_sync') {
      const cmd = mobileSyncCommand(lastRemotePlayerEvent);
      script = `if(window.__syncCmd) window.__syncCmd(${JSON.stringify(cmd)}); true;`;
      if (action === 'play') onShowToast?.(`▶️ ${partnerName} 恢复了播放`, { type: 'info' });
      if (action === 'pause') onShowToast?.(`☕ ${partnerName} 暂停了播放`, { type: 'info' });
      if (action === 'seek') onShowToast?.(`⏩ ${partnerName} 调整进度至 ${formatTime(Math.round(currentTime || 0))}`, { type: 'info' });
      if (action === 'rate_change') onShowToast?.(`⚡ ${partnerName} 将播放倍速调整为 ${rate}x`, { type: 'info' });
    } else if (action === 'load_url' && !lastRemotePlayerEvent.url) {
      onShowToast?.(`🎬 ${partnerName} 关闭了播放`, { type: 'info' });
    }

    if (script) {
      webviewRef.current?.injectJavaScript(script);
    }
  }, [lastRemotePlayerEvent, isHost, memberLocalPause]);

  // URL 变更
  useEffect(() => {
    if (initialUrl && initialUrl !== actualUrlRef.current) {
      const wasLocal = Boolean(
        actualUrlRef.current && (actualUrlRef.current.startsWith('yiqikan://') || actualUrlRef.current.startsWith('local://'))
      );
      const isNowLocal = Boolean(
        initialUrl.startsWith('yiqikan://') || initialUrl.startsWith('local://')
      );

      // Android can report onLoadStart after the response begins. Invalidate
      // the previous document's discovery window when requesting the source.
      clearLibvioVerification();
      setPageLoaded(false);
      actualUrlRef.current = initialUrl;
      setCurrentUrl(initialUrl);
      setActiveRuleUrl(initialUrl);

      const parsedName = parseExpectedFileName(initialUrl);
      if (parsedName) {
        setVideoTitle(parsedName);
      }

      if (wasLocal && isNowLocal) {
        // 本地模式内部切换（例如房主广播了带片名的伪协议），仅动态同步片名与角色，不破坏当前播放器
        webviewRef.current?.injectJavaScript(`
          if (typeof window.__updateExpectedMedia === 'function') {
            window.__updateExpectedMedia(${JSON.stringify(parsedName || '')}, ${isHost});
          }
          true;
        `);
        return;
      }

      if (initialUrl === currentUrl && !isNowLocal && initialNavigationReady) {
        webviewRef.current?.injectJavaScript(`window.location.href = ${JSON.stringify(initialUrl)}; true;`);
      }

      setHasVideo(false);
    }
  }, [initialUrl, isHost, setMemberLocalPause]);

  const requestLatestPlayback = (force = true) => {
    const state = useRoomStore.getState();
    if (state.isHost || state.memberLocalPause || state.memberMediaPending || transition.current.pending || !state.roomState?.id) return;
    socketService.requestPlaybackSync(state.roomState.id, force);
    // Buffer recovery asks for a fresh observation, never replays an old seek/play.
    if (!force) return;
    const latest = state.lastRemotePlayerEvent;
    if (latest && latest.action !== 'media_change' && latest.action !== 'load_url' && latest.action !== 'navigate'
      && (!latest.media?.id || latest.media.id === state.roomState.playback.media?.id)
      && latest.roomId === state.roomState.id && latest.receivedAt && Date.now() - latest.receivedAt < 3000) {
      const cmd = mobileSyncCommand({ ...latest, forceSync: true });
      webviewRef.current?.injectJavaScript(`if(window.__syncCmd) window.__syncCmd(${JSON.stringify(cmd)}); true;`);
    }
  };

  const handleMessage = (event: { nativeEvent: { data: string } }) => {
    try {
      let data = parsePageMessage(event.nativeEvent.data);
      if (!data) return;
      const playerMessage = data.type === 'WEB_PLAYER_MESSAGE';
      if (data.type === 'WEB_PLAYER_MESSAGE') {
        if (data.session !== playerSession.current || !data.payload || typeof data.payload.type !== 'string') return;
        if (data.payload.type === 'PLAYER_DOCUMENT') {
          if (playerDocument.current === data.documentId) return;
          if (playerDocument.current && playerDocument.current !== data.documentId) startPageTransition();
          if (Platform.OS === 'ios' && pipActive.current) pip.onWebMode(false);
          iosPipRequestedAt.current = 0;
          pendingBackgroundPause.current = null;
          playerDocument.current = data.documentId;
          localMedia.current = null;
          hostMediaKey.current = '';
          setIsFloatingPlayer(false);
          return;
        }
        if (playerDocument.current && data.documentId !== playerDocument.current) return;
        if (data.payload.type === 'PICTURE_IN_PICTURE') {
          if (data.documentId === playerDocument.current && Platform.OS === 'ios' &&
              (!data.payload.active || pipCandidate.current || pipActive.current)) {
            if (data.payload.active) {
              iosPipRequestedAt.current = 0;
              iosPipConfirmation.current++;
              pendingBackgroundPause.current = null;
            }
            pip.onWebMode(data.payload.active);
          }
          return;
        }
        if (data.payload.type === 'BACKGROUND_PLAYBACK_PAUSED') {
          const pending = pendingBackgroundPause.current;
          if (data.documentId === playerDocument.current && pending?.id === data.payload.id) {
            pendingBackgroundPause.current = null;
            pending.commit(data.payload.currentTime);
          }
          return;
        }
        if (data.payload.type === 'REQUEST_PICTURE_IN_PICTURE') {
          if (data.documentId === playerDocument.current) {
            if (Platform.OS === 'ios' && pipCandidate.current && !pipActive.current) iosPipRequestedAt.current = Date.now();
            if (Platform.OS === 'android') enterAndroidPip();
          }
          return;
        }
        data = data.payload;
      }
      if (data.type === 'YIQIKAN_ACTIVITY_CMD') {
        if (!isTrustedActivityUrl(actualUrlRef.current || currentUrl)) return;
        const cmd = data.cmd;
        const payload = data.payload;
        if (cmd === 'join' && typeof payload?.activityId === 'string') {
          activityJoinedRef.current = true;
          socketService.emitActivityJoin({
            activityId: payload.activityId,
            scope: payload.scope === 'plaza' ? 'plaza' : 'room',
          });
        } else if (cmd === 'leave') {
          activityJoinedRef.current = false;
          socketService.emitActivityLeave(
            typeof payload?.activityId === 'string' ? { activityId: payload.activityId } : undefined,
          );
        } else if (cmd === 'message' && typeof payload?.activityId === 'string' && typeof payload?.type === 'string') {
          socketService.emitActivityMessage({
            activityId: payload.activityId,
            type: payload.type,
            payload: payload.payload,
            to: typeof payload.to === 'string' ? payload.to : undefined,
          });
        } else if (
          cmd === 'state_set'
          && typeof payload?.activityId === 'string'
          && payload.patch
          && typeof payload.patch === 'object'
          && !Array.isArray(payload.patch)
        ) {
          socketService.emitActivityStateSet({
            activityId: payload.activityId,
            patch: payload.patch as Record<string, unknown>,
            replace: Boolean(payload.replace),
          });
        }
        return;
      }
      if (data.type === 'SAVE_ACTIVITY_IMAGE') {
        const requestId = data.requestId;
        const dispatchSaveResult = (result: { ok: boolean; error?: string }) => {
          webviewRef.current?.injectJavaScript(
            `window.dispatchEvent(new CustomEvent('yiqikan:save-image-result',{detail:${JSON.stringify({ requestId, ...result })}}));true;`,
          );
        };
        if (!isTrustedActivityUrl(actualUrlRef.current || currentUrl)) {
          dispatchSaveResult({ ok: false, error: '当前页面不支持直接保存到相册' });
          return;
        }
        const match = /^data:image\/png;base64,([A-Za-z0-9+/=\s]+)$/.exec(data.dataUrl);
        if (!match) {
          dispatchSaveResult({ ok: false, error: '图片格式无效，保存失败' });
          return;
        }
        const base64 = match[1].replace(/\s+/g, '');
        void (async () => {
          try {
            const { saveArtworkImage } = await import('../services/invite-image');
            await saveArtworkImage(base64, () => {}, 'activity-artwork');
            haptics.notify('success');
            dispatchSaveResult({ ok: true });
          } catch (error) {
            const raw = error instanceof Error && error.message ? error.message : '保存失败，请检查相册权限';
            const msg = raw.includes('请允许添加照片') ? '请允许访问相册以保存画作' : raw;
            dispatchSaveResult({ ok: false, error: msg });
          }
        })();
        return;
      }
      if (data.type === 'BILIBILI_LOGIN_STATE') {
        const prev = biliLoginStateRef.current;
        if (!prev.modalVisible && data.modalVisible) {
          setBiliModalHelperDismissed(false);
        }
        if (!prev.loggedIn && data.loggedIn && (prev.modalVisible || biliLoginFlowActiveRef.current)) {
          biliLoginFlowActiveRef.current = false;
          haptics.notify('success');
          onShowToast?.('B 站已登录，后续将自动保持登录态', { type: 'info' });
        }
        setBiliLoginState({
          modalVisible: data.modalVisible,
          loggedIn: data.loggedIn,
          hasQr: data.hasQr,
          onVideoPage: data.onVideoPage,
        });
        return;
      }
      if (data.type === 'BILIBILI_QR_IMAGE') {
        const pending = biliQrRequestRef.current;
        if (!pending || pending.id !== data.requestId) return;
        clearTimeout(pending.timer);
        biliQrRequestRef.current = null;
        if (data.error || !data.dataUrl) {
          setBiliSavingQr(false);
          onShowToast?.(data.error || '二维码保存失败，请改用短信登录', { type: 'info' });
          return;
        }
        const match = /^data:image\/png;base64,([A-Za-z0-9+/=\s]+)$/.exec(data.dataUrl);
        if (!match) {
          setBiliSavingQr(false);
          onShowToast?.('二维码格式异常，请改用短信登录', { type: 'info' });
          return;
        }
        const base64 = match[1].replace(/\s+/g, '');
        void (async () => {
          try {
            const { saveArtworkImage } = await import('../services/invite-image');
            await saveArtworkImage(base64, () => {}, 'bilibili-qr');
            haptics.notify('success');
            biliLoginFlowActiveRef.current = true;
            try {
              await Linking.openURL('bilibili://');
              onShowToast?.('二维码已存相册，请在 B 站「扫一扫 → 相册」确认登录，完成后返回即可', { type: 'info' });
            } catch {
              onShowToast?.('二维码已存相册，请打开 B 站「扫一扫 → 相册」确认登录，完成后返回即可', { type: 'info' });
            }
          } catch (error) {
            const raw = error instanceof Error && error.message ? error.message : '保存失败，请检查相册权限';
            onShowToast?.(raw.includes('请允许添加照片') ? '请允许访问相册以保存 B 站登录二维码' : raw, { type: 'info' });
          } finally {
            setBiliSavingQr(false);
          }
        })();
        return;
      }
      if (data.type === 'COPY_ACTIVITY_TEXT') {
        const requestId = data.requestId;
        const dispatchCopyResult = (result: { ok: boolean; error?: string }) => {
          webviewRef.current?.injectJavaScript(
            `window.dispatchEvent(new CustomEvent('yiqikan:copy-text-result',{detail:${JSON.stringify({ requestId, ...result })}}));true;`,
          );
        };
        if (!isTrustedActivityUrl(actualUrlRef.current || currentUrl)) {
          dispatchCopyResult({ ok: false, error: '当前页面不支持直接复制到剪贴板' });
          return;
        }
        void (async () => {
          try {
            const Clipboard = await import('expo-clipboard');
            await Clipboard.setStringAsync(data.text);
            haptics.notify('success');
            dispatchCopyResult({ ok: true });
          } catch {
            dispatchCopyResult({ ok: false, error: '复制失败，请手动长按复制' });
          }
        })();
        return;
      }
      if (data.type === 'ACTIVITY_HAPTIC') {
        if (isTrustedActivityUrl(actualUrlRef.current || currentUrl)) {
          haptics.activity(data.style);
        }
        return;
      }
      if (data.type === 'LIBVIO_DOCUMENT_STATUS') {
        handleLibvioDocumentStatus(data);
        return;
      }
      if (data.type === 'LIBVIO_PLAYER_UNAVAILABLE') {
        const page = libvioPageKey(data.pageUrl);
        if (!playerMessage || canNavigate || !page || page !== libvioPageKey(actualUrlRef.current)) return;
        mobileTelemetry.playbackFailure('NETWORK');
        if (transition.current.pending?.phase === 'loading') failMediaTransition(true);
        onShowToast?.('Libvio 播放器加载失败，可点刷新重试', { type: 'info' });
        return;
      }
      if (data.type === 'SITE_ENTRY_READY') {
        if (siteEntryTrial?.id === data.trialId && siteEntryTrial.url === data.pageUrl && actualUrlRef.current === data.pageUrl) {
          onSiteEntryTrialResult?.(data.trialId, true);
        }
        return;
      }
      if (data.type === 'SITE_SEARCH_SUBMITTED') {
        if (pendingSiteSearch?.id === data.taskId) {
          onSiteSearchSubmitted?.(data.taskId);
        }
        return;
      }
      if (data.type === 'PAGE_SITE_ICON') {
        if (data.session === playerSession.current && typeof data.pageUrl === 'string' && typeof data.siteIcon === 'string' && data.siteIcon.length <= 12000) onSiteIcon?.(data.pageUrl, data.siteIcon);
        return;
      }
      if (data.type === 'SYNC_RECOVERY') {
        const state = useRoomStore.getState();
        if (state.isHost || state.memberLocalPause || state.memberMediaPending) return;
        if (data.phase === 'limited') mobileTelemetry.syncLimited();
        setRecoveryLag(data.phase === 'limited' && typeof data.gap === 'number' && Number.isFinite(data.gap) ? Math.max(0, data.gap) : null);
        return;
      }
      if (data.type === 'MEDIA_CONTEXT') {
        if (isLocalVideoMode || siteEntryTrial || typeof data.key !== 'string') return;
        const state = useRoomStore.getState();
        if (isHost && data.privatePage) {
          const shareUrl = data.ready && siteRuleService.publicPlaybackUrl(actualUrlRef.current, data.shareUrl);
          if (shareUrl && currentUrl !== shareUrl) {
            setCurrentUrl(shareUrl);
            onNavigationStateChange?.(false, false, shareUrl, data.title);
          }
          return;
        }
        if (state.isHost && state.roomState?.id && typeof data.pageUrl === 'string') {
          const identity = data.contentKey || data.key;
          const known = state.roomState.playback.media;
          // A manual handover of the same identified film/episode changes
          // authority, not content. Do not reset peers to a new generation at 0.
          if (hostMediaAdoption.current && data.ready && known?.contentId && known.contentId === data.contentId
            && known.episode?.label === data.episode?.label) {
            hostMediaKey.current = identity;
            hostMediaAdoption.current = false;
            if (data.source) publishHostSourceIfNeeded(data.source);
          } else if (hostMediaKey.current !== identity && (!hostMediaAdoption.current || data.ready)) {
            hostMediaAdoption.current = false;
            hostMediaKey.current = identity;
            hostSourcePublishedRef.current = '';
            // media_change resets the room clock. The new video can already
            // be playing at the previous rate without another play event.
            lastHostReportRef.current = null;
            socketService.sendPlayerEvent({ roomId: state.roomState.id, actorId: socketService.getUserId(), action: 'media_change',
              media: { id: `media-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,10)}`, pageUrl: data.pageUrl,
                title: String(data.title || '').slice(0,300), contentId: data.contentId, episode: data.episode,
                ...(data.source ? { source: data.source } : {}) }, paused: true, currentTime: 0 });
          } else if (data.ready && data.source) {
            publishHostSourceIfNeeded(data.source);
          }
        } else observeHostMedia();
        if (!data.ready) {
          if (isHost && (localMedia.current || hasVideo || transition.current.pending || presentationMode() !== 'page')) {
            transition.current.replacement(presentationMode(), localMedia.current);
            suspendOldPlayer(false);
          }
          localMedia.current = null;
          setLocalSource(null);
          setHasVideo(false);
          return;
        }
        const media: LocalMedia = { key: data.key, documentId: playerDocument.current || '', pageUrl: data.pageUrl, title: data.title, contentId: data.contentId, episode: data.episode, source: data.source, ready: true };
        localMedia.current = media;
        setLocalSource(data.source || null);
        setHasVideo(true);
        // Solo playback owns its player too; the room store intentionally has
        // isHost=false when no room exists. Use the effective component role.
        const mode = transition.current.ready(media, isHost);
        if (mode !== null) restorePresentation(mode);
        else { attemptHostEpisode(); if (!isHost) { attemptHostSource(); requestLatestPlayback(); } }
        return;
      }
      if (data.type === 'PLAYER_SOURCE_FOLLOW_RESULT') {
        setSourceFollowPending(false);
        if (data.outcome === 'unsupported') setSourceSwitchSupported(false);
        if (data.outcome === 'switched') setDismissedSourceKey('');
        return;
      }
      if (data.type === 'PLAYER_SOURCE_MANUAL') {
        setSourceFollowPending(false);
        const currentMediaId = useRoomStore.getState().roomState?.playback.media?.id;
        if (!isHost && currentMediaId) manualSourceMediaRef.current = currentMediaId;
        return;
      }
      if (data.type === 'PLAYER_EPISODE_NAVIGATION') {
        if (transition.current.pending?.phase === 'loading' && typeof data.url === 'string') episodeNavigation.current = data.url;
        return;
      }
      if (data.type === 'TOUCH_INTERACT') {
        // Legacy frame scripts may still send this. Floating controls own their
        // DOM click toggle; native touch wakeups race it on Android and hide
        // the controls again as soon as the finger is released.
        return;
      }
      if (data.type === 'PLAYER_IFRAME_SELECTED') {
        // An iframe shell has its own fullscreen button. Wait for the frame's
        // VIDEO_FOUND / MEDIA_CONTEXT before enabling room playback controls.
        setIsFloatingPlayer(true);
        if (data.title) setVideoTitle(data.title);
        return;
      }
      if (data.type === 'PLAYER_SELECTED') {
        setIsFloatingPlayer(true);
        setHasVideo(true);
        if (data.title) setVideoTitle(data.title);
        if (isHost) lastHostReportRef.current = null;
        resetTimers();
        if (isHost && transition.current.canConfirmHostSelection(playerDocument.current, actualUrlRef.current)) {
          transition.current.confirm();
          reflectTransition();
          webviewRef.current?.injectJavaScript('if(window.__yiqikanPlayer)window.__yiqikanPlayer.invalidateContext(); true;');
        }
        if (!isHost) requestLatestPlayback();
        return;
      }
      if (data.type === 'PLAYER_CONTROL') {
        if (data.action === 'pause' && !isHost) {
          setMemberLocalPause(true);
          applyLocalPause();
        } else if (data.action === 'resume' && !isHost) handleCatchUpHost();
        return;
      }
      if (data.type === 'TOGGLE_CONTROLS') {
        if (isFullscreen) toggleControls();
        return;
      }
      if (data.type === 'PLAYER_RELEASED' || data.type === 'PLAYER_EXPIRED') {
        if (Platform.OS === 'ios' && pipActive.current) pip.onWebMode(false);
        iosPipRequestedAt.current = 0;
        pendingBackgroundPause.current = null;
        if ((data.type === 'PLAYER_EXPIRED' || data.reason === 'navigation') && !transition.current.pending) {
          transition.current.replacement(data.previousMode || presentationMode(), localMedia.current);
          reflectTransition();
        }
        if (data.type === 'PLAYER_EXPIRED' || data.reason === 'navigation') { localMedia.current = null; setHasVideo(false); }
        setIsFloatingPlayer(false);
        if (isFullscreen) onToggleFullscreen(false);
        // A new source can report ready before the old selection expires.
        // Re-request after invalidation so reportMedia's dedup cannot strand us.
        if (data.type === 'PLAYER_EXPIRED' || data.reason === 'navigation') {
          webviewRef.current?.injectJavaScript('if(window.__yiqikanPlayer)window.__yiqikanPlayer.invalidateContext(); true;');
        }
        if (data.message) onShowToast?.(data.message);
        return;
      }
      if (data.type === 'VIDEO_FOUND') {
        setHasVideo(true);
        if (data.title) setVideoTitle(data.title);
        // Some original website players expose a playback API instead of an
        // accessible video node. Preserve their existing navigation/sync path.
        if (data.platformAdapter) {
          const media: LocalMedia = { key: `adapter-${playerDocument.current}`, documentId: playerDocument.current || '', pageUrl: actualUrlRef.current, title: data.title, ready: true, platformAdapter: true };
          localMedia.current = media;
          const mode = transition.current.ready(media, isHost);
          if (mode !== null) restorePresentation(mode);
        }
        
        if (!isHost) { attemptHostEpisode(); requestLatestPlayback(); }
      } 
      else if (data.type === 'REQUEST_FULLSCREEN') {
        if (transition.current.pending) {
          onShowToast?.(isHost ? '视频加载中，请先在网页播放后再全屏' : '请先确认新视频，再进入全屏');
          return;
        }
        onToggleFullscreen(true);
      }
      else if (data.type === 'EXIT_FULLSCREEN') {
        onToggleFullscreen(false);
      }
      else if (data.type === 'TOGGLE_FULLSCREEN') {
        onToggleFullscreen();
      } 
      else if (data.type === 'FOUND_IFRAME') {
        // A player iframe is part of the current page, not a navigation request.
        // Child media reports and commands use the frame transport above.
        return;
      }
      else if (data.type === 'SYNC_EVENT') {
        // inactive 期间仍可能继续播放，保留真实进度和播放器事件。
        // 否则随后进入后台会用打开通知栏前的旧时间暂停全房。
        if (appState.current === 'background' && !pipActive.current) return;

        setVideoState({
          currentTime: data.payload.currentTime,
          duration: data.payload.duration ?? videoStateRef.current.duration,
          paused: data.payload.paused,
          ended: data.payload.ended,
          control: data.payload.control,
        });

        if (data.payload.videoTitle) {
          setVideoTitle(data.payload.videoTitle);
        }
        
        const storeState = useRoomStore.getState();
        const payload = data.payload;
        const media = localMedia.current;
        const location = playerMessage && media && !transition.current.pending && !siteRuleService.privatePlaybackPage(actualUrlRef.current)
          && readWatchlistLocation(actualUrlRef.current, media);
        if (media && location && !payload.seeking) {
          const sample = { location, title: media.title || payload.videoTitle, currentTime: payload.currentTime,
            duration: payload.duration ?? 0, paused: payload.paused, ended: payload.ended };
          watchlistFrame.current = { media, sample };
          const launch = watchlistLaunch;
          if (launch && isHost && storeState.roomState?.id === launch.roomId
            && storeState.roomState?.instanceId === launch.roomInstanceId && (!storeState.roomState || (storeState.isHost && storeState.isConnected))
            && matchesWatchlistLaunch(launch.item, location)) {
            const pending = attemptedWatchlistResume.current;
            if (pending?.launch === launch) {
              // Confirm the bridge has actually moved the selected player before saving its clock.
              if (Math.abs(sample.currentTime - pending.target) < 3) onWatchlistResumed?.(launch);
            } else if (!payload.buffering) {
              const control = readPlayerControl(payload.control);
              const resume = control?.ready ? watchlistResumeTarget(launch.item, sample, control.ranges) : null;
              if (control && resume && webviewRef.current) {
                const { target } = resume;
                attemptedWatchlistResume.current = { launch, target };
                webviewRef.current.injectJavaScript(`if(window.__syncCmd)window.__syncCmd(${JSON.stringify({
                  paused: false, allowRetry: true, playbackRate: currentPlaybackRate, currentTime: target, controlKey: control.key,
                })}); true;`);
              }
            }
          } else {
            onWatchlistSample?.(sample);
          }
        }
        // Web controls and the native full-screen HUD share the host/solo rate.
        // Follower correction rates are temporary, not a new baseline.
        if (isHost && typeof payload.playbackRate === 'number' && Number.isFinite(payload.playbackRate) && payload.playbackRate > 0) {
          setCurrentPlaybackRate(payload.playbackRate);
        }
        const buffering = Boolean(payload.buffering || payload.seeking);
        const memberBuffering = Boolean(payload.buffering);
        if (!storeState.isHost && wasBufferingRef.current && !memberBuffering) requestLatestPlayback(false);
        wasBufferingRef.current = memberBuffering;
        if (!storeState.isHost && storeState.memberMediaPending && !payload.paused) applyLocalPause();
        if (storeState.isHost && !payload.seeking && !transition.current.pending && !siteRuleService.privatePlaybackPage(actualUrlRef.current)
          && storeState.roomState && storeState.isConnected !== false) {
          const eventName = payload.eventName;
          const effectivePaused = Boolean(payload.paused || buffering || payload.ended);
          const rate = typeof payload.playbackRate === 'number' && Number.isFinite(payload.playbackRate) && payload.playbackRate > 0 ? payload.playbackRate : currentPlaybackRate;
          const last = lastHostReportRef.current;
          const explicit = eventName === 'play' || eventName === 'pause' || eventName === 'seeked' || eventName === 'ratechange';
          if (explicit || !last || last.paused !== effectivePaused || last.rate !== rate) {
            lastHostReportRef.current = { paused: effectivePaused, rate };
            socketService.sendPlayerEvent({
              roomId: storeState.roomState.id,
              actorId: socketService.getUserId() || 'mobile-host',
              action: eventName === 'seeked' ? 'seek' : eventName === 'ratechange' ? 'rate_change'
                : eventName === 'pause' ? 'pause' : eventName === 'play' && !effectivePaused ? 'play' : 'video_sync',
              currentTime: payload.currentTime,
              paused: effectivePaused,
              playbackRate: rate,
              duration: payload.duration,
              localTimestamp: (payload.sampledAt ?? Date.now()) / 1000,
            });
          }
        }
      }
      else if (data.type === 'LOCAL_VIDEO_SELECTED') {
        const selectedFileName = data.fileName;
        if (selectedFileName) {
          setVideoTitle(selectedFileName);
        }
        setHasVideo(true);
        const storeState = useRoomStore.getState();
        if (storeState.isHost && storeState.roomState?.id) {
          const newUrl = `yiqikan://player?file=${encodeURIComponent(selectedFileName || 'video')}`;
          actualUrlRef.current = newUrl;
          setCurrentUrl(newUrl);
          socketService.sendPlayerEvent({
            roomId: storeState.roomState.id,
            actorId: socketService.getUserId(),
            action: 'load_url',
            url: newUrl,
            pageTitle: selectedFileName,
          });
          onShowToast?.(`已开播本地视频: ${selectedFileName}`);
        } else {
          const expected = parseExpectedFileName(storeState.roomState?.playback.url || '');
          if (transition.current.pending && selectedFileName && expected && selectedFileName === expected) {
            const mode = transition.current.confirm();
            reflectTransition();
            if (mode === 'fullscreen') onToggleFullscreen(true);
          }
          requestLatestPlayback();
          onShowToast?.(`已载入本地视频: ${selectedFileName || '本地视频'}`);
        }
      }
      else if (data.type === 'TOAST') {
        if (data.message) {
          onShowToast?.(data.message);
        }
      }
      else if (data.type === 'BROWSER_NAVIGATION_BLOCKED') {
        if (!canNavigate && !isFullscreen) onBrowserNavigationBlocked?.();
      }
      else if (data.type === 'HOST_ONLY_WARNING') {
        if (onShowToast) onShowToast(data.message);
        else useRoomStore.getState().showToast(data.message);
      }
      else if (data.type === 'REQUEST_RESYNC') {
        requestLatestPlayback();
      }
      else if (data.type === 'MEDIA_REALTIME_STATUS') {
        const pending = pendingPlaybackQueryRef.current;
        if (pending && pending.id === data.queryId) {
          clearTimeout(pending.timer);
          pendingPlaybackQueryRef.current = null;
          const p = data.payload;
          pending.resolve(p && !siteRuleService.privatePlaybackPage(actualUrlRef.current) && Number.isFinite(p.currentTime) && Number.isFinite(p.playbackRate)
            ? { ...p, currentTime: p.currentTime!, playbackRate: p.playbackRate!, paused: p.paused ?? true, duration: p.duration ?? 0, sampledAt: p.sampledAt ?? Date.now() } : null);
        }
        if (data.payload) {
          if (isHost && typeof data.payload.playbackRate === 'number' && Number.isFinite(data.payload.playbackRate) && data.payload.playbackRate > 0) {
            setCurrentPlaybackRate(data.payload.playbackRate);
          }
          setVideoState(prev => ({
            ...prev,
            currentTime: typeof data.payload!.currentTime === 'number' ? data.payload!.currentTime : prev.currentTime,
            duration: typeof data.payload!.duration === 'number' ? data.payload!.duration : prev.duration,
            paused: typeof data.payload!.paused === 'boolean' ? data.payload!.paused : prev.paused,
          }));
        }
      }
    } catch (e) {
      console.error('WebView msg error:', e);
    }
  };

  const applyLocalPause = () => {
    webviewRef.current?.injectJavaScript('if(window.__syncCmd) window.__syncCmd({ paused: true }); true;');
    setVideoState(prev => ({ ...prev, paused: true }));
  };

  const applyLocalSync = (paused: boolean, currentTime: number, rate: number = currentPlaybackRate) => {
    const script = `if(window.__syncCmd) window.__syncCmd({ paused: ${paused}, currentTime: ${currentTime}, playbackRate: ${rate} }); true;`;
    webviewRef.current?.injectJavaScript(script);
    // Scrub controls own the pending preview. Only a player report can confirm
    // its position; an optimistic clock would acknowledge the seek too early.
  };

  const sendRemoteSync = (paused: boolean) => {
    if (transition.current.pending || siteRuleService.privatePlaybackPage(actualUrlRef.current)) return;
    webviewRef.current?.injectJavaScript(`if(window.__syncCmd) window.__syncCmd({ paused: ${paused}, playbackRate: ${currentPlaybackRate} }); true;`);
    setVideoState(prev => ({ ...prev, paused }));
    socketService.publishCurrentPlayback(paused ? 'pause' : 'play');
  };

  const sendRemoteSeek = (time: number, controlKey?: string) => {
    if (!isHost || transition.current.pending || siteRuleService.privatePlaybackPage(actualUrlRef.current)) return;
    if (controlKey) {
      webviewRef.current?.injectJavaScript(`if(window.__syncCmd)window.__syncCmd(${JSON.stringify({ currentTime: time, paused: videoState.paused,
        playbackRate: currentPlaybackRate, controlKey })});true;`);
    } else applyLocalSync(videoState.paused, time, currentPlaybackRate);
    // The player's completed seek is the only authoritative room broadcast.
  };

  const commitGestureSeek = (time: number) => {
    // Room role can change before React has rendered the new props.
    const state = useRoomStore.getState();
    if ((state.roomState && !state.isHost) || !isHost || !isFullscreen || transition.current.pending || !playerControl?.ready) { scrub.cancel(); return; }
    const target = clampSeekTime(time, playerControl.ranges);
    if (target === null) { scrub.cancel(); return; }
    // The bridge rechecks the key/ranges in the actual selected child document.
    sendRemoteSeek(target, playerControl.key);
  };

  const showHours = (videoState.duration >= 3600) || (videoState.currentTime >= 3600);
  const displayTime = scrub.displayTime;

  useEffect(() => {
    if (onVideoStateChange) {
      onVideoStateChange(videoState);
    }
  }, [videoState.currentTime, videoState.duration, videoState.paused]);

  const RNCWebView = WebView as any;

  const pendingMedia = transition.current.pending;
  const hasReadyTransitionVideo = Boolean(localMedia.current?.ready &&
    (localMedia.current.documentId !== pendingMedia?.documentId || localMedia.current.key !== pendingMedia?.key));
  const sourceRecoveryMediaId = !canNavigate && !isFullscreen && !isLocalVideoMode &&
    switchPhase === 'choose' && pendingMedia?.discoveryTimedOut && !hasReadyTransitionVideo
    ? pendingMedia.media?.id : undefined;
  useEffect(() => {
    if (hasVideo) mobileTelemetry.playerReady();
  }, [hasVideo]);
  useEffect(() => {
    onPlayerPresentationChange?.({ hasVideo, mode: isFullscreen ? 'fullscreen' : isFloatingPlayer ? 'floating' : 'page', sourceRecoveryMediaId });
  }, [hasVideo, isFullscreen, isFloatingPlayer, sourceRecoveryMediaId, onPlayerPresentationChange]);

  const exitFullscreen = () => {
    if (transition.current.pending) transition.current.pending.mode = isFloatingPlayer ? 'floating' : 'page';
    onToggleFullscreen(false);
  };

  return (
    <View style={styles.container}>
      {/* 核心 WebView 容器：所有协议先进入导航检查，避免库默认用 Linking 打开外部 App。 */}
      <RNCWebView
        ref={webviewRef}
        source={webviewSource}
        originWhitelist={['*']}
        userAgent={PC_USER_AGENT}
        contentMode={ruledContentMode}
        blockedSubresourceHosts={ruledBlockedSubresourceHosts}
        scalesPageToFit={true}
        setBuiltInZoomControls={true}
        setDisplayZoomControls={false}
        setSupportMultipleWindows={true}
        javaScriptCanOpenWindowsAutomatically={false}
        allowsLinkPreview={false}
        // iOS accepts this setting; Android forwards it to an array-only Fabric
        // parser, where a string can crash the process before the view mounts.
        dataDetectorTypes={Platform.OS === 'ios' ? 'none' : undefined}
        domStorageEnabled={true}
        thirdPartyCookiesEnabled={true}
        sharedCookiesEnabled={true}
        mixedContentMode="always"
        allowsBackForwardNavigationGestures={!isFullscreen && !isLandscapeBrowse && !isFloatingPlayer}
        injectedJavaScriptBeforeContentLoaded={`${earlyDesktopPlatformPrefix}window.__yiqikanScanSameOriginFrames = ${Platform.OS === 'android'};\nwindow.__yiqikanLandscapeBrowse = ${isLandscapeBrowse};\nwindow.__canNavigate = ${canNavigate};\nwindow.__isHost = ${isHost};\nwindow.__followSyncEnabled = ${!isHost && !memberLocalPause && !memberMediaPending && Boolean(roomState) && (AppState.currentState === 'active' || pip.active)};\n${activityBridgeScript}\n${fireworksContextScript}\n${playerScript}\n${INJECTED_BEFORE_LOAD_SCRIPT}`}
        injectedJavaScriptBeforeContentLoadedForMainFrameOnly={false}
        injectedJavaScript={`window.__yiqikanScanSameOriginFrames = ${Platform.OS === 'android'};\nwindow.__yiqikanLandscapeBrowse = ${isLandscapeBrowse};\nwindow.__canNavigate = ${canNavigate};\nwindow.__isHost = ${isHost};\nwindow.__followSyncEnabled = ${!isHost && !memberLocalPause && !memberMediaPending && Boolean(roomState) && (AppState.currentState === 'active' || pip.active)};\n${activityBridgeScript}\n${fireworksContextScript}\n${webPipPolicy}\n${playerScript}\n${INJECTED_SCRIPT}\nif(window.__yiqikanPlayer) window.__yiqikanPlayer.attach(); true;`}
        injectedJavaScriptForMainFrameOnly={false}
        onMessage={handleMessage}
        onOpenWindow={(syntheticEvent: any) => {
          const { targetUrl, isUserGesture } = syntheticEvent?.nativeEvent || {};
          if (!targetUrl || typeof targetUrl !== 'string') return;
          const lower = targetUrl.trim().toLowerCase();
          const isAllowedScheme = lower.startsWith('http://') || lower.startsWith('https://');
          if (!isAllowedScheme) {
            console.log('[WebView] 已拦截非法第三方外链协议:', targetUrl);
            return;
          }
          if (!canNavigate) return;
          let sameSite = false;
          let nextHost = '';
          try {
            const currHost = new URL(actualUrlRef.current || currentUrl).hostname.toLowerCase();
            nextHost = new URL(targetUrl).hostname.toLowerCase();
            const rootDomain = (h: string) => h.split('.').slice(-2).join('.');
            sameSite = currHost === nextHost || rootDomain(currHost) === rootDomain(nextHost);
          } catch {}
          // 拦截第三方广告诱导跳转 App Store 落地页
          if (nextHost === 'apps.apple.com' || nextHost === 'itunes.apple.com') {
            console.log('[WebView] 已拦截 App Store 广告弹窗:', targetUrl);
            return;
          }
          // 非用户手势触发的跨站脚本弹窗，直接拦截（1.46.0+ 原生透传 isUserGesture）
          if (isUserGesture === false && !sameSite) {
            console.log('[WebView] 已拦截非手势跨站脚本弹窗:', targetUrl);
            return;
          }
          // 正在播放视频时，拦截跨站第三方弹窗广告，但放行同站视频卡片/推荐跳转
          if (hasVideo && !sameSite) {
            console.log('[WebView] 正在播放视频，已拦截第三方弹窗页面:', targetUrl);
            return;
          }
          webviewRef.current?.injectJavaScript(`window.location.href = ${JSON.stringify(targetUrl)}; true;`);
        }}
        mediaPlaybackRequiresUserAction={false}
        mediaTypesRequiringUserActionForPlayback="none"
        allowsInlineMediaPlayback={true}
        androidHardwareAccelerationDisabled={false}
        androidLayerType="hardware"
        style={styles.webview}
        containerStyle={{ backgroundColor: '#000' }}
        opaque={false}
        backgroundColor="#000000"
        onShouldStartLoadWithRequest={(request: any) => {
          const url = request?.url;
          if (!url || typeof url !== 'string') return false;

          // 本地视频模式放行内部页面与媒体流
          if (isLocalVideoMode) {
            const lower = url.trim().toLowerCase();
            if (/^about:(blank|srcdoc)([?#]|$)/.test(lower) || lower.startsWith('https://yiqikan.club') || lower.startsWith('blob:') || lower.startsWith('data:')) {
              return true;
            }
          }

          // 1. 强力拦截所有非 Web 协议（如 alipays://, weixin://, tbopen://, itms-appss://, market:// 等）
          const lower = url.trim().toLowerCase();
          const isAllowedScheme = 
            lower.startsWith('http://') || 
            lower.startsWith('https://') || 
            /^about:(blank|srcdoc)([?#]|$)/.test(lower) ||
            lower.startsWith('data:') || 
            lower.startsWith('blob:');

          if (!isAllowedScheme) {
            console.log('[WebView] 已拦截第三方应用/私有协议跳转:', url);
            return false;
          }

          // 2. 针对受限模式的顶层跳转拦截
          const allowBiliPassportLogin = biliLoginFlowActiveRef.current
            && isBilibiliUrl(url)
            && isBilibiliUrl(actualUrlRef.current || currentUrl);
          if (!canNavigate && !allowBiliPassportLogin && request.isTopFrame && url !== 'about:blank' && url !== currentUrl && url !== actualUrlRef.current
            && !(transition.current.pending?.phase === 'loading' && url === episodeNavigation.current)
            && !siteRuleService.allowSameSiteMemberNavigation?.(currentUrl, url)) {
             if (isArcadeLobbyUrl(url) && isTrustedActivityUrl(actualUrlRef.current || currentUrl)) {
               onBrowserNavigationBlocked?.('arcade-exit');
             } else if (!isFullscreen && (request.navigationType === 'click' || request.navigationType === 'formsubmit')) onBrowserNavigationBlocked?.();
             return false;
          }

          return true;
        }}
        onNavigationStateChange={(navState: any) => {
          // The added Android document-start signal is for invalidation only.
          // Publish URL/history at commit (the history notification) or finish,
          // as before; a provisional/cancelled load must not change the room URL.
          if (Platform.OS === 'android' && navState.isHistoryUpdate === false) return;
          if (isLocalVideoMode) {
            if (navState.title) {
              setVideoTitle(expectedFileName || '本地视频');
            }
            if (onNavigationStateChange) {
              onNavigationStateChange(false, false, currentUrl, expectedFileName || '本地视频');
            }
            return;
          }
          // 原生重定向只记录实际 URL，不回写 source，避免重复加载中间页面。
          if (navState.url && !navState.url.startsWith('about:blank')) {
            actualUrlRef.current = navState.url;
            setActiveRuleUrl(prev => (prev === navState.url ? prev : navState.url));
          }
          if (navState.title) {
            setVideoTitle(navState.title);
          }
          if (onNavigationStateChange) {
            onNavigationStateChange(navState.canGoBack, navState.canGoForward, navState.url, navState.title);
          }
        }}
        onLoadStart={(event: { nativeEvent: { url: string; isHistoryUpdate?: boolean } }) => {
          if (!event.nativeEvent.isHistoryUpdate) lastDesktopPlatformInjectedRef.current = '';
          if (!event.nativeEvent.isHistoryUpdate && !isWebViewBootstrapUrl(event.nativeEvent.url)) setLoadProgress(0);
          startPageTransition(event);
        }}
        onLoad={({ nativeEvent }: { nativeEvent: { url: string; title?: string } }) => {
          if (siteEntryTrial?.url === nativeEvent.url) webviewRef.current?.injectJavaScript(siteEntryTrialScript(siteEntryTrial));
          if (!siteEntryTrial && pendingSiteSearch && matchesPendingSiteSearchUrl(pendingSiteSearch, nativeEvent.url)) {
            webviewRef.current?.injectJavaScript(siteSearchAutofillScript(pendingSiteSearch));
          }
          if (libvioVerification.current) observeLibvioPage(nativeEvent.url);
          setPageLoaded(!libvioVerification.current && nativeEvent.title !== LIBVIO_VERIFICATION_TITLE);
        }}
        onLoadEnd={({ nativeEvent }: { nativeEvent: { url: string; navigationType?: string } }) => {
          // iOS also reports completion for the startup HTML and History API updates.
          if (isWebViewBootstrapUrl(nativeEvent.url) || (Platform.OS === 'ios' && nativeEvent.navigationType)) return;
          finishPageLoading();
        }}
        onLoadProgress={({ nativeEvent }: { nativeEvent: { url: string; progress: number } }) => {
          if (isWebViewBootstrapUrl(nativeEvent.url)) return;
          if (nativeEvent.progress > 0) injectAndroidDesktopPlatformIfNeeded(nativeEvent.url);
          if (nativeEvent.progress >= 1) finishPageLoading();
          else setLoadProgress(previous => previous === null ? null : nativeEvent.progress);
        }}
        onError={(event: any) => {
          const { nativeEvent } = event;
          if (failSiteEntryTrial(nativeEvent.url)) {
            event.preventDefault?.();
            return;
          }
          lastErrorUrlRef.current = typeof nativeEvent.url === 'string' && nativeEvent.url
            ? nativeEvent.url
            : (actualUrlRef.current || currentUrl);
          finishPageLoading();
          clearLibvioVerification();
          mobileTelemetry.playbackFailure('NETWORK');
          failMediaTransition();
          setHasVideo(false);
          if (isFloatingPlayer || androidPip) {
            onShowToast?.(`网页加载失败（${nativeEvent.code ?? '未知错误'}）：${nativeEvent.description || '请刷新重试'}`, { type: 'info' });
          }
        }}
        renderLoading={() => <WebViewLoadingFallback />}
        renderError={(errorDomain: string | undefined, errorCode: number, errorDesc: string) => (
          <WebViewErrorFallback
            errorDomain={errorDomain}
            errorCode={errorCode}
            errorDesc={errorDesc}
            url={lastErrorUrlRef.current || actualUrlRef.current || currentUrl}
            onRetry={reloadCurrentPage}
            onReturnHome={canNavigate && onReturnHome ? onReturnHome : undefined}
          />
        )}
        onHttpError={({ nativeEvent }: { nativeEvent: { url: string; statusCode: number } }) => {
          const { url, statusCode } = nativeEvent;
          if (failSiteEntryTrial(url)) return;
          const page = statusCode === 403 ? libvioPageKey(url) : undefined;
          if (!page) {
            clearLibvioVerification();
            showHttpError(url, statusCode);
            return;
          }
          const current = libvioVerification.current;
          if (current?.page === page) {
            current.failedDocument = true;
            current.probeId = undefined;
            return;
          }
          clearLibvioVerification();
          const timeout = setTimeout(() => {
            if (libvioVerification.current?.timeout === timeout) reportLibvioWaitTimeout('Libvio 页面加载未完成，请刷新重试');
          }, 5000);
          libvioVerification.current = { page, timeout, verifying: false, failedDocument: true };
        }}
        onContentProcessDidTerminate={finishPageLoading}
        onRenderProcessGone={() => {
          finishPageLoading();
          if (Platform.OS === 'ios' && pipActive.current) pip.onWebMode(false);
          iosPipRequestedAt.current = 0;
          clearLibvioVerification();
          mobileTelemetry.playbackFailure('RENDER_PROCESS');
          failMediaTransition();
          setHasVideo(false);
          onShowToast?.('网页显示进程已退出，请刷新重试', { type: 'info' });
        }}
      />

      {!androidPip && <>
      {!isFullscreen && !isFloatingPlayer && !isLocalVideoMode &&
        (initialPageLoading || siteEntryTrial || (entryLoadingMessage && loadProgress !== null)) && (
        <View testID="webview-initial-loading" pointerEvents="none" style={styles.initialPageLoading}>
          <ActivityIndicator color={APP_ACCENT} />
          <Text style={styles.initialPageLoadingText}>{entryLoadingMessage || '网页加载中'}</Text>
        </View>
      )}
      {/* 页面加载细进度条 */}
      {!isFullscreen && !isFloatingPlayer && loadProgress !== null && loadProgress > 0 && (
        <View testID="webview-load-progress" pointerEvents="none" style={[styles.progressBar, { width: `${loadProgress * 100}%` }]} />
      )}
      
      {/* 弹幕浮层 */}
      <DanmakuOverlay 
        enabled={isFullscreen && isDanmakuEnabled} 
        isDrawerOpen={isLandscapeDrawerOpen}
      />

      {/* 微光轻互动：横屏完整收发（可拖拽小花胶囊+飘屏+微光）；竖屏无按钮静默接收对方飘屏与边光 */}
      <FullscreenAmbientInteraction
        visible={isAmbientEnabled}
        isFullscreen={isFullscreen}
        dockHidden={isLandscapeDrawerOpen || showRateMenu || Boolean(switchPhase)}
        showControls={showControls}
        roomId={roomState?.id ?? null}
        myUserId={fireworksUserId}
        peerMember={ambientPeer}
        isPeerSpeaking={Boolean(voiceStatus === 'connected' && stats.isRemoteSpeaking)}
        partnerRelationType={partnerRelation?.relationType ?? null}
      />

      {isFullscreen && hasVideo && playerControl && (
        <FullscreenGestureLayer topInset={showIosFullscreenPip ? FULLSCREEN_HEADER_HEIGHT : undefined}
          enabled={playerControl.ready && !switchPhase && !showRateMenu && !isLandscapeDrawerOpen}
          contextKey={`${roomState?.id || ''}|${roomState?.hostId || ''}|${currentUrl}|${playerDocument.current}|${localMedia.current?.key || ''}|${playerControl.key}|${isHost}`}
          isHost={isHost} canSeek={scrub.canSeek && playerControl.ranges.length > 0}
          currentTime={displayTime} duration={videoState.duration} ranges={playerControl.ranges} isSeeking={scrub.isSeeking}
          onBeginSeek={scrub.beginSurface} onPreviewSeek={scrub.previewSurface}
          onCommitSeek={time => scrub.onSlidingComplete(time, commitGestureSeek)} onCancelSeek={scrub.cancel}
          onTap={toggleControls} onActivity={gestureActivity}
        />
      )}

      {/* 全屏台灯随控制栏变淡；竖屏使用固定播放条，不再重复悬浮入口。 */}
      {isFullscreen && <Animated.View
        {...lampPanResponder.panHandlers}
        pointerEvents="auto"
        style={[
          styles.draggableLampContainer, 
          isFloatingPlayer && !isFullscreen && { display: 'none' },
          isFullscreen ? styles.lampFullscreenPos : styles.lampPortraitPos,
          { 
            opacity: lampOpacityAnim, 
            transform: pan.getTranslateTransform()
          }
        ]}
      >
        {(() => {
          const isLampLit = isFullscreen ? showControls : !!isPortraitPanelExpanded;
          return (
            <TouchableOpacity 
              testID="辅助灯光与面板控制按钮"
              accessibilityLabel="辅助灯光与面板控制按钮"
              style={[styles.lampButton, isLampLit && styles.lampButtonActive]} 
              onPress={() => {
                if (isDraggingLamp.current) return;
                if (isFullscreen) {
                  toggleControls();
                } else if (onLampPress) {
                  onLampPress();
                }
              }}
              activeOpacity={0.75}
            >
              <Lightbulb 
                color={isLampLit ? "#FFF7ED" : "rgba(255, 255, 255, 0.45)"} 
                fill={isLampLit ? "#F97316" : "transparent"} 
                strokeWidth={isLampLit ? 2.2 : 1.8}
                size={21} 
              />
            </TouchableOpacity>
          );
        })()}
      </Animated.View>}

      {/* 全屏控制 HUD: 顶部导航条 */}
      {isFullscreen && (
        <TouchableOpacity
          testID="fullscreen-header-controls-trigger"
          accessibilityLabel="显示全屏控制栏"
          accessibilityRole="button"
          style={[styles.fullscreenTopBar, styles.fullscreenHeaderTrigger,
            showIosFullscreenPip && { right: fullscreenPipRightInset + FULLSCREEN_ACTION_BUTTON_SIZE }]}
          onPress={resetTimers}
          activeOpacity={1}
        />
      )}
      {showIosFullscreenPip && (
        <TouchableOpacity
          testID="fullscreen-header-controls-trigger-right"
          accessible={false}
          style={[styles.fullscreenTopBar, styles.fullscreenHeaderTrigger, { left: 'auto', width: fullscreenPipRightInset }]}
          onPress={resetTimers}
          activeOpacity={1}
        />
      )}
      {isFullscreen && (
        <PlayerHeader {...{ showControls, hudOpacityAnim, videoTitle, roomState, showMic, isVoiceReconnecting, isMuted, isDeafened, callVolume, stats,
          toggleMute, resetTimers, isDanmakuEnabled, setIsDanmakuEnabled, isLandscapeDrawerOpen, setIsLandscapeDrawerOpen }}
          isVoiceVolumeOpen={isFullscreenVoiceMenuOpen}
          onPressVoiceVolume={() => setIsFullscreenVoiceMenuOpen((open) => !open)}
          isAmbientEnabled={isAmbientEnabled}
          setIsAmbientEnabled={handleSetAmbientEnabled}
          audioHandshake={fullscreenAudioHandshake}
          voiceCallState={fullscreenVoiceCallState} onPressVoiceCall={handleFullscreenVoiceCall}
          onExitFullscreen={exitFullscreen} reserveWebPip={iosFullscreenPipAvailable}
          onPictureInPicture={Platform.OS === 'android' && fullscreenPipAvailable ? enterAndroidPip : undefined} />
      )}
      {isFullscreen && showMic && (
        <VoiceVolumePopover
          visible={isFullscreenVoiceMenuOpen}
          onClose={() => {
            setIsFullscreenVoiceMenuOpen(false);
            resetTimers();
          }}
          callVolume={callVolume}
          onChangeCallVolume={setCallVolume}
          isMuted={isMuted}
          onToggleMute={toggleMute}
          isDeafened={isDeafened}
          onToggleDeafen={toggleDeafen}
          onHangup={() => void hangupVoice()}
          compactLandscape
        />
      )}

      {/* 普通成员本地暂停时的【追赶房主】胶囊提示 */}
      {!isHost && (memberLocalPause || recoveryLag !== null) && !switchPhase && roomState && (
        <View style={[styles.catchUpBanner, isFullscreen ? styles.catchUpBannerFullscreen : styles.catchUpBannerPortrait]}>
          <Text style={styles.catchUpText}>{memberLocalPause ? '已临时本地暂停' : `仍落后约 ${Math.ceil(recoveryLag || 0)} 秒`}</Text>
          <TouchableOpacity testID="player-catch-up" style={styles.catchUpBtn} onPress={handleCatchUpHost} activeOpacity={0.7}>
            <FastForward size={14} color="#fff" style={{ marginRight: 4 }} />
            <Text style={styles.catchUpBtnText}>追赶房主</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* 视频源或总时长与房主不一致时的轻量兜底提示 */}
      {(() => {
        const hostMedia = roomState?.playback.media;
        const hostSource = hostMedia?.source;
        const sameCanonicalLocal = Boolean(
          hostMedia?.pageUrl && localMedia.current?.pageUrl
          && siteRuleService.canonicalPlaybackUrl?.(hostMedia.pageUrl)
          && siteRuleService.canonicalPlaybackUrl?.(hostMedia.pageUrl) === siteRuleService.canonicalPlaybackUrl?.(localMedia.current.pageUrl)
          && (!hostMedia.episode || (localMedia.current.episode && hostMedia.episode.label === localMedia.current.episode.label))
        );
        const sameLocalEpisode = Boolean(!hostMedia?.contentId || !localMedia.current?.contentId || hostMedia.contentId === localMedia.current.contentId || sameCanonicalLocal);
        const namedMismatch = Boolean(
          !isHost && roomState && !isLocalVideoMode && hasVideo && !switchPhase && !sourceFollowPending
          && sameLocalEpisode && hostSource?.label && localSource?.label && !samePlaybackSource(hostSource, localSource)
        );
        const durationMismatch = Boolean(
          !isHost && roomState && !isLocalVideoMode && hasVideo && !switchPhase && !sourceFollowPending
          && sameLocalEpisode && !namedMismatch && !hostSource?.label
          && hasPlaybackDurationMismatch(roomState.playback.duration, videoState.duration)
        );
        const dismissKey = `${hostMedia?.id || ''}|${hostSource?.label || ''}|${localSource?.label || ''}|${durationMismatch ? Math.round(roomState?.playback.duration || 0) : ''}`;
        if ((!namedMismatch && !durationMismatch) || memberLocalPause || recoveryLag !== null || dismissedSourceKey === dismissKey) return null;
        return (
          <View
            testID="player-source-mismatch-banner"
            style={[styles.catchUpBanner, styles.sourceMismatchBanner, isFullscreen ? styles.catchUpBannerFullscreen : styles.catchUpBannerPortrait]}
          >
            <Text style={styles.catchUpText} numberOfLines={1}>
              {namedMismatch ? `源不同（房主：${hostSource?.label}），画面可能错位` : '片源时长与房主不同，画面可能错位'}
            </Text>
            {namedMismatch && isFollowingHost && sourceSwitchSupported && (
              <TouchableOpacity
                testID="player-source-retry"
                style={styles.catchUpBtn}
                onPress={() => {
                  manualSourceMediaRef.current = '';
                  attemptHostSource(true);
                }}
                activeOpacity={0.7}
              >
                <Text style={styles.catchUpBtnText}>切同源</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              testID="player-source-dismiss"
              style={styles.sourceMismatchDismiss}
              onPress={() => setDismissedSourceKey(dismissKey)}
              activeOpacity={0.7}
            >
              <Text style={styles.sourceMismatchDismissText}>×</Text>
            </TouchableOpacity>
          </View>
        );
      })()}

      {switchPhase && !(sourceRecoveryMediaId && onPlayerPresentationChange) &&
        <PlayerTransitionNotice phase={switchPhase} isHost={isHost} isFollowingHost={isFollowingHost}
          hasReadyVideo={hasReadyTransitionVideo} episodeLabel={roomState?.playback.media?.episode?.label}
          onConfirm={confirmMemberMedia} onRetry={retryMediaTransition} />}

      <BilibiliLoginOverlay
        visible={!isLocalVideoMode && isBilibiliUrl(actualUrlRef.current || currentUrl)}
        state={biliLoginState}
        isFullscreen={isFullscreen}
        isFloatingPlayer={isFloatingPlayer}
        guestHintDismissed={biliGuestHintDismissed}
        modalHelperDismissed={biliModalHelperDismissed}
        savingQr={biliSavingQr}
        onOpenLogin={() => {
          haptics.impact('light');
          biliLoginFlowActiveRef.current = true;
          setBiliModalHelperDismissed(false);
          if (isFullscreen) exitFullscreen();
          if (isFloatingPlayer) {
            setIsFloatingPlayer(false);
            webviewRef.current?.injectJavaScript('if(window.__yiqikanPlayer)window.__yiqikanPlayer.fullscreen(false);true;');
          }
          setTimeout(() => {
            webviewRef.current?.injectJavaScript('if(window.__yiqikanBiliLogin)window.__yiqikanBiliLogin.openLogin();true;');
          }, isFullscreen || isFloatingPlayer ? 220 : 0);
        }}
        onDismissAndResume={() => {
          webviewRef.current?.injectJavaScript('if(window.__yiqikanBiliLogin)window.__yiqikanBiliLogin.dismissAndResume();true;');
        }}
        onSaveQrAndOpenBili={() => {
          if (biliSavingQr) return;
          const requestId = `bqr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
          if (biliQrRequestRef.current) clearTimeout(biliQrRequestRef.current.timer);
          setBiliSavingQr(true);
          const timer = setTimeout(() => {
            if (biliQrRequestRef.current?.id === requestId) {
              biliQrRequestRef.current = null;
              setBiliSavingQr(false);
              onShowToast?.('获取二维码超时，请重试或使用短信登录', { type: 'info' });
            }
          }, 6000);
          biliQrRequestRef.current = { id: requestId, timer };
          webviewRef.current?.injectJavaScript(`if(window.__yiqikanBiliLogin)window.__yiqikanBiliLogin.captureQr(${JSON.stringify(requestId)});true;`);
        }}
        onSwitchToSms={() => {
          biliLoginFlowActiveRef.current = true;
          webviewRef.current?.injectJavaScript('if(window.__yiqikanBiliLogin)window.__yiqikanBiliLogin.switchToSms();true;');
        }}
        onDismissGuestHint={() => {
          setBiliGuestHintDismissed(true);
          void AsyncStorage.setItem('yiqikan:bili_guest_hint_dismissed_v1', '1').catch(() => {});
        }}
        onDismissModalHelper={() => setBiliModalHelperDismissed(true)}
      />

      {/* 全屏控制 HUD: 底部控制条 */}
      {isFullscreen && hasVideo && (
        <PlayerTransport {...{ showControls, hudOpacityAnim, videoState, handleTogglePlayPause, resetTimers,
          scrub, displayTime, showHours, idleTimerRef, isHost, showRateMenu, setShowRateMenu, currentPlaybackRate,
          handleSelectPlaybackRate }} onExitFullscreen={exitFullscreen} />
      )}

      {/* 横屏全屏模式下的半透明极简互动抽屉（横屏网页浏览模式也复用） */}
      {(isFullscreen || isLandscapeBrowse) && (
        <LandscapeDrawer
          visible={isLandscapeDrawerOpen}
          onClose={() => setIsLandscapeDrawerOpen(false)}
          onShowToast={onShowToast}
          isHost={isHost}
        />
      )}

      {/* 横屏网页浏览模式下的贴边控制浮标（首次展开 5 秒，明确展示「竖屏」与「全屏」入口） */}
      {isLandscapeBrowse && !isFullscreen && (
        <LandscapeBrowseDock
          visible={!isLandscapeDrawerOpen}
          hasVideo={hasVideo}
          inRoom={Boolean(roomState)}
          canNavigate={canNavigate}
          canGoBack={canGoBack}
          unreadChatCount={unreadChatCount}
          showMic={showMic}
          isMuted={isMuted}
          isSpeaking={Boolean(stats.isLocalSpeaking || stats.isRemoteSpeaking)}
          isVoiceReconnecting={isVoiceReconnecting}
          onExitLandscapeBrowse={() => onExitLandscapeBrowse?.()}
          onEnterFullscreen={() => onToggleFullscreen(true)}
          onOpenChat={() => setIsLandscapeDrawerOpen(true)}
          onToggleMute={toggleMute}
          onGoBack={() => webviewRef.current?.goBack()}
          onReload={reloadCurrentPage}
        />
      )}
      </>}
    </View>
  );
});

export default RoomWebView;
