import { APP_ACCENT, APP_BACKGROUND, appControlColors as colors } from '../theme/colors';
import { getRoomEntryName, hasDeviceAuthentication, useAccountProfile } from '../services/account-auth';
import { siteRuleService } from '../services/site-rules';
import { SITE_ENTRY_TRIAL_TIMEOUT_MS, type SiteEntryTrial } from '../webview/site-entry-trial';
import type { PendingSiteSearch } from '../webview/site-search-autofill';
import type { CardEntryRule } from '@yiqikan/shared/site-entry';
import {
  buildSiteSearchSources,
  buildSiteSearchTarget,
  resolveActiveSearchSource,
  type SiteSearchSource,
} from '@yiqikan/shared/site-search';
import { readSharedWatchlistIntent, shareableWatchlistUrl } from '@yiqikan/shared/watchlist-share';
import { formatInviteReward, coWatchMediaContext, isArcadeLobbyUrl, wantsLandscapeGame, type PartnerWatchlistItem, type RoomWatchlistShowcaseItem } from '@yiqikan/shared';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { useAndroidBackNavigation } from '../hooks/use-android-back-navigation';
import { useHomeConfig } from '../hooks/use-home-config';
import { useHomeRoomGuide } from '../hooks/use-home-room-guide';
import { useWatchActivity } from '../hooks/use-watch-activity';
import { usePlayerFullscreen } from '../hooks/use-player-fullscreen';
import { parseRoomInvitation, roomInvite } from '../services/room-invite';
import { getSharedWatchlistFilm } from '../services/watchlist-share';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View, Animated, Text, TouchableOpacity, Image, Keyboard, Platform, Linking, AppState, KeyboardAvoidingView, BackHandler } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Lock, Users, PlusCircle, LogIn, ChevronRight, BookmarkCheck, CheckCircle2, Ticket } from 'lucide-react-native';
import { ClockCounterClockwise } from 'phosphor-react-native/src/icons/ClockCounterClockwise';
import { RootStackParamList } from '../navigation/AppNavigator';
import RoomWebView, { RoomWebViewRef, PlayerPresentationState, type WatchlistLaunch } from '../components/RoomWebView';
import { useRoomStore } from '../store/useRoomStore';
import { socketService } from '../services/socket';
import { showConfirm } from '../store/useDialogStore';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { BrowserToolbar } from '../components/app/browser-toolbar';
import { SafetySheet } from '../components/app/safety-sheet';
import { EmptyState } from '../components/app/empty-state';
import { ResourceDiscoveryPanel } from '../components/app/resource-discovery-panel';
import { APP_TAB_BAR_HEIGHT, AppTabBar } from '../components/app/app-tab-bar';
import { AppActionRow, AppActionSheet, AppButton } from '../components/app/app-ui';
import { RoomGuideHint } from '../components/app/room-guide-hint';
import { ModuleShell, AppTab } from '../components/app/module-shell';
import { RoomModule } from '../components/app/room-module';
import { ChatPanel } from '../components/app/chat-panel';
import { ChatComposerHost, closeAndroidOverlay } from '../components/app/chat-composer-layer';
import { FloatingWatchCapsule, WATCH_CAPSULE_BOTTOM_INSET, WATCH_CAPSULE_HEIGHT, WatchSessionControls } from '../components/app/watch-session-controls';
import { VoiceInviteBanner } from '../components/app/voice-invite-banner';
import { CompactPlaybackControls } from '../components/app/compact-playback-controls';
import { PlaybackHistoryPanel } from '../components/app/playback-history-panel';
import { WatchlistPanel, WatchlistPicker } from '../components/app/watchlist-panel';
import { WatchlistSelectionBar } from '../components/app/watchlist-ui';
import { haptics } from '../services/haptics';
import {
  CustomSiteEditorSheet,
  CustomSiteQuickActionsSheet,
  type ManageableHomeSite,
} from '../components/app/custom-site-sheets';
import {
  addCustomSite,
  buildUnifiedHomeSites,
  canonicalCompareUrl,
  deriveSiteName,
  extractRootSiteUrl,
  extractSiteDomain,
  findPinnedSiteForUrl,
  isLocalVideoUrl,
  loadCustomSites,
  moveHomeSite,
  recordRecentVisitedSite,
  removeCustomSite,
  sameSiteDomain,
  useCustomSites,
  type CustomSite,
} from '../services/custom-sites';
import { hasWatchlistProgressTarget, loadWatchlists, recordWatchlistProgress,
  rememberWatchlist, removeWatchlistItem, saveWatchlistItem, useWatchlists, watchlistOpenUrl, type Watchlist, type WatchlistItem } from '../services/watchlists';
import { isWatchlistLinkForMedia, sameWatchlistMedia, watchlistUrl, type WatchlistSample } from '../utils/watchlist-media';
import { getUnreadChatCount } from '../utils/chat-unread';
import { ProfileModal } from '../components/app/profile-modal';
import { VipInviteGiftSheet, type VipGiftSheetState } from '../components/app/vip-invite-gift-sheet';
import { VipLimitSheet } from '../components/app/vip-limit-sheet';
import {
  evaluateClipboardVipInvite,
  matchVipInviteByIp,
  readVipInvite,
  readVipInviteText,
  refreshVipStatus,
  useVipRoomAccess,
  useVipStatusStore,
  vipRequest,
  vipRoomInviteCopy,
  type VipInviteIntent,
} from '../services/vip';
import { applyPartnerStatusUpdate, refreshPartnerStatus, usePartnerStore } from '../services/partner';
import {
  PARTNER_WATCHLIST_ID,
  addToPartnerWatchlist,
  applyPartnerWatchlistUpdate,
  findPartnerWatchlistMatch,
  refreshPartnerWatchlist,
  removeFromPartnerWatchlist,
  syncPartnerWatchlistProgress,
  usePartnerWatchlist,
} from '../services/partner-watchlist';
import {
  RoomWatchlistBanner,
  RoomWatchlistSendSheet,
  RoomWatchlistViewerSheet,
  type RoomWatchlistBannerState,
  type RoomWatchlistViewerData,
} from '../components/app/room-watchlist-sheets';
import { ConfirmDialog } from '../components/app/confirm-dialog';
import { LAST_ROOM_ID_CACHE_KEY, LAST_ROOM_PASSWORD_CACHE_KEY } from '../components/app/members-panel';
import { ForceUpdateOverlay } from '../components/app/force-update-overlay';
import { useVoice } from '../services/voice-service';
import { otaService } from '../services/ota-service';
import { mobileTelemetry } from '../services/telemetry';
import { automaticUpdates, registerUpdateHome } from '../services/automatic-updates';
import { resolveWebUrl } from '../services/environment';
import { formatTime } from '../utils/time';
import { 
  getLatestPlayback, 
  getPlaybackProgress, 
  savePlaybackProgress, 
  cleanHistoryTitle,
  resolvePlaybackHistoryTitle,
  flushPlaybackProgress,
  PlaybackHistoryItem 
} from '../services/playback-history';
import { ResumePlaybackPill } from '../components/app/resume-playback-pill';


type Props = NativeStackScreenProps<RootStackParamList, 'Home'>;



function landscapeBrowsePageKey(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return url.split(/[?#]/, 1)[0] || url;
  }
}

function RoomScreenContent({ route, navigation }: Props) {
  const roomState = useRoomStore((state) => state.roomState);
  const roomConnected = useRoomStore((state) => state.isConnected);
  const savedRoomPassword = useRoomStore((state) => state.savedPassword);
  const roomId = roomState?.id || '';
  const { leaveVoice, voiceStatus } = useVoice();
  const voiceAttempt = useRef<number | null>(null);
  useEffect(() => {
    if (voiceStatus === 'connecting' && voiceAttempt.current === null) {
      voiceAttempt.current = Date.now();
      void mobileTelemetry.track('voice:result', { outcome: 'request' });
    } else if (voiceAttempt.current !== null && ['connected', 'error', 'idle'].includes(voiceStatus)) {
      void mobileTelemetry.track('voice:result', { outcome: voiceStatus === 'connected' ? 'success' : voiceStatus === 'error' ? 'failure' : 'cancelled',
        elapsedMs: Date.now() - voiceAttempt.current });
      voiceAttempt.current = null;
    }
  }, [voiceStatus]);
  
  const [isPanelCollapsed, setIsPanelCollapsed] = useState(true);
  const [watchDockHeight, setWatchDockHeight] = useState(0);
  const { bottom: bottomInset } = useSafeAreaInsets();
  const [clipboardUrl, setClipboardUrl] = useState<string | null>(null);
  const [vipTarget, setVipTarget] = useState<{ section: 'vip' | 'invite'; invite?: VipInviteIntent; source?: 'vip_warning' | 'vip_expired' | 'profile' }>();
  const dismissVipInvite = React.useCallback(() => setVipTarget(undefined), []);
  const [vipGiftSheet, setVipGiftSheet] = useState<VipGiftSheetState | null>(null);
  const [vipPrompt, setVipPrompt] = useState<'warning' | 'expired' | null>(null);
  const [voiceLoginPromptOpen, setVoiceLoginPromptOpen] = useState(false);
  const vipLimitTrackedRef = useRef('');
  const vipStatus = useVipStatusStore(state => state.status);
  const accountSignedIn = useAccountProfile(state => state.summary?.profileEditable === true || state.canReturnFromAccount);
  const isVoiceSignedIn = accountSignedIn || vipStatus?.signedIn === true;
  const voiceNeedsLogin = !isVoiceSignedIn && (hasDeviceAuthentication() || Boolean(vipStatus?.qqLoginEnabled));
  const ipMatchCheckedRef = useRef(false);
  const claimPromptedRef = useRef(false);
  const wasInRoomRef = useRef(false);
  const vipResumeRoom = useRef<{ roomId: string; password?: string } | null>(null);
  const [vipResumeRoomState, setVipResumeRoomState] = useState<{ roomId: string; password?: string } | null>(null);
  const clearVipResumeRoom = () => {
    vipResumeRoom.current = null;
    setVipResumeRoomState(null);
  };
  const vipAccess = useVipRoomAccess(state => state.access);
  const vipQuotaError = useRoomStore(state => state.errorCode === 'VIP_QUOTA');
  const clipboardReadRef = useRef({ busy: false, denied: false, lastRead: 0 });
  const [searchQuery, setSearchQuery] = useState('');
  const [urlInputValue, setUrlInputValue] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isLandscapeBrowse, setIsLandscapeBrowse] = useState(false);
  const fullscreenReturnToBrowseRef = useRef(false);
  const landscapeBrowseDismissedKeyRef = useRef<string | null>(null);
  const autoLandscapeAppliedKeyRef = useRef<string | null>(null);
  const gameAutoRotated = useRef(false);
  const autoLandscapeHintShownRef = useRef(false);
  const [androidPip, setAndroidPip] = useState(false);
  const isLandscapeLayout = isFullscreen || isLandscapeBrowse;
  const videoFillsScreen = isLandscapeLayout || androidPip;
  usePlayerFullscreen(isLandscapeLayout);
  const [chatInput, setChatInput] = useState('');
  const [chatSendError, setChatSendError] = useState<string | null>(null);
  const chatSendingRef = useRef(false);
  const [videoState, setVideoState] = useState({ currentTime: 0, duration: 0, paused: true });
  const [roomEntryRequest, setRoomEntryRequest] = useState<{ mode: 'create' | 'join'; id: number }>();
  const roomEntryRequestIdRef = useRef(0);
  const [roomChoicesOpen, setRoomChoicesOpen] = useState(false);
  const entryAfterDismiss = useRef<'create' | 'join' | undefined>(undefined);
  const manualRoomEntryOpen = useRef(false);
  manualRoomEntryOpen.current = roomChoicesOpen || !!roomEntryRequest;
  const { step: roomGuideStep, finishEntry, finishInvite } = useHomeRoomGuide();
  const [activeAppTab, setActiveAppTab] = useState<AppTab>('watch');
  const [hasVisitedProfile, setHasVisitedProfile] = useState(false);
  const [historyOrigin, setHistoryOrigin] = useState<'profile' | 'home' | null>(null);
  const isHistoryVisible = historyOrigin === 'profile';
  const isHomeHistoryVisible = historyOrigin === 'home';
  const [resourceDiscoveryOpen, setResourceDiscoveryOpen] = useState(false);
  const discoveryBack = useRef<(() => void) | null>(null);
  const registerDiscoveryBack = React.useCallback((handler: (() => void) | null) => { discoveryBack.current = handler; }, []);
  const coWatch = useRef({ context: '', position: 0, observedAt: 0, progressMs: 0, sentAt: 0 });
  const [watchlistPage, setWatchlistPage] = useState<{ listId?: string; fromHome?: boolean; startSharing?: boolean } | null>(null);
  const [watchlistSelection, setWatchlistSelection] = useState<{ listId: string; fromHome?: boolean } | null>(null);
  const watchlistSelectionRef = useRef(watchlistSelection);
  const selectingVideo = !!watchlistSelection;
  const selectionInProgress = () => !!watchlistSelectionRef.current;
  const [savingSelection, setSavingSelection] = useState(false);
  const [watchlistPicker, setWatchlistPicker] = useState<WatchlistSample | null>(null);
  const [watchlistSource, setWatchlistSource] = useState<WatchlistSample | null>(null);
  const [watchlistLaunch, setWatchlistLaunch] = useState<WatchlistLaunch | null>(null);
  const selectedWatchlistItem = useRef<WatchlistItem | null>(null);
  const savingBookmark = useRef(false);
  const lastWatchlistSample = useRef<{ sample: WatchlistSample; recordedAt: number } | null>(null);
  const watchlistBackHandler = useRef<(() => void) | null>(null);
  const registerWatchlistBack = React.useCallback((handler: (() => void) | null) => { watchlistBackHandler.current = handler; }, []);
  const { data: watchlistData, status: watchlistStatus } = useWatchlists();
  const partnerWatchlist = usePartnerWatchlist(state => state.snapshot);
  const selectionList = watchlistSelection
    ? watchlistSelection.listId === PARTNER_WATCHLIST_ID
      ? { id: PARTNER_WATCHLIST_ID, name: '我们的片单', items: [] }
      : watchlistData.lists.find(list => list.id === watchlistSelection.listId)
    : undefined;
  const [roomWatchlistSendOpen, setRoomWatchlistSendOpen] = useState(false);
  const [roomWatchlistSending, setRoomWatchlistSending] = useState(false);
  const [roomWatchlistViewer, setRoomWatchlistViewer] = useState<RoomWatchlistViewerData | null>(null);
  const [roomWatchlistBanner, setRoomWatchlistBanner] = useState<RoomWatchlistBannerState | null>(null);
  useEffect(() => { void loadWatchlists(); }, []);
  useEffect(() => { void loadCustomSites(); }, []);
  const customSitesData = useCustomSites(state => state.data);
  const customSites = customSitesData.sites;
  const [pinnedSiteMenu, setPinnedSiteMenu] = useState<CustomSite | null>(null);
  const [editingPinnedSite, setEditingPinnedSite] = useState<CustomSite | null>(null);
  const appWebHost = React.useMemo(() => extractSiteDomain(resolveWebUrl()), []);
  const [isQuickChatOpen, setIsQuickChatOpen] = useState(false);
  const chatSelectionBackHandler = useRef<(() => boolean) | null>(null);
  const registerChatSelectionBack = React.useCallback((handler: (() => boolean) | null) => {
    chatSelectionBackHandler.current = handler;
  }, []);
  const profileBackHandler = useRef<(() => boolean) | null>(null);
  const registerProfileBackHandler = React.useCallback((handler: (() => boolean) | null) => {
    profileBackHandler.current = handler;
  }, []);
  const [playerPresentation, setPlayerPresentation] = useState<PlayerPresentationState>({ hasVideo: false, mode: 'page' });
  const [chatReadMark, setChatReadMark] = useState<{ roomId: string; id: string | null }>({ roomId: '', id: null });
  const [forceUpdateInfo, setForceUpdateInfo] = useState<{ releaseNotes: string; downloadUrl: string } | null>(null);

  // 软键盘状态
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const [isAddressFocused, setIsAddressFocused] = useState(false);
  const editingAddress = isAddressFocused && activeAppTab === 'watch' && !isLandscapeLayout && !isQuickChatOpen;
  const quickChatVisible = isQuickChatOpen && activeAppTab === 'watch' && !isLandscapeLayout;
  
  const webviewRef = useRef<RoomWebViewRef>(null);
  const isResettingUrlRef = useRef(false);
  const videoStateRef = useRef(videoState);
  const currentUrlRef = useRef('');
  const browserCanGoBackRef = useRef(false);
  const [browserCanGoBack, setBrowserCanGoBack] = useState(false);
  const currentHistoryItemRef = useRef<PlaybackHistoryItem | null>(null);
  const pageMetadataRef = useRef<{ url: string; title?: string; siteIcon?: string }>({ url: '' });
  const getPlaybackTitle = (url: string) => resolvePlaybackHistoryTitle(url, pageMetadataRef.current, currentHistoryItemRef.current);
  
  const chatMessages = useRoomStore((state) => state.chatMessages);
  const partnerStatus = usePartnerStore((state) => state.status);
  const hasPartner = Boolean(partnerStatus?.relation || partnerWatchlist.relationId);
  const partnerNickname = partnerStatus?.relation?.partner.nickname || partnerWatchlist.partnerNickname || '搭子';
  const hasPartnerInvite = Boolean(!partnerStatus?.relation && (partnerStatus?.incomingRequests.length ?? 0) > 0);
  const myUserId = socketService.getUserId();
  const unreadCount = roomId && chatReadMark.roomId === roomId ? getUnreadChatCount(chatMessages, chatReadMark.id, myUserId) : 0;
  const markMessagesRead = React.useCallback((id: string) => {
    setChatReadMark(mark => mark.roomId === roomId && mark.id === id ? mark : { roomId, id });
  }, [roomId]);
  const changeWatchlistSelection = (selection: typeof watchlistSelection) => {
    watchlistSelectionRef.current = selection;
    setWatchlistSelection(selection);
  };
  const selectAppTab = (tab: AppTab) => {
    automaticUpdates.interaction();
    if (tab !== activeAppTab) void mobileTelemetry.track('app:entry', { action: tab });
    Keyboard.dismiss();
    setIsAddressFocused(false);
    setIsQuickChatOpen(false);
    if (tab !== 'watch') {
      setResourceDiscoveryOpen(false);
      setWatchlistLaunch(null);
      changeWatchlistSelection(null);
      setWatchlistPage(page => page?.fromHome ? null : page);
      setHistoryOrigin(origin => origin === 'home' ? null : origin);
    }
    if (tab === 'room') finishEntry();
    if (tab === 'profile') setHasVisitedProfile(true);
    if ((tab === 'room' || tab === 'profile') && hasDeviceAuthentication()) {
      void refreshPartnerStatus({ force: true });
    }
    setActiveAppTab(tab);
  };
  useEffect(() => {
    setChatReadMark({ roomId, id: chatMessages[chatMessages.length - 1]?.id || null });
    setChatInput('');
    setChatSendError(null);
    setIsQuickChatOpen(false);
  }, [roomId]);
  const isHost = useRoomStore((state) => state.isHost);
  const [soloUrl, setSoloUrl] = useState('');
  const [isFollowingHost, setIsFollowingHost] = useState(true);
  const [browserHint, setBrowserHint] = useState<'address' | 'link' | null>(null);
  const [memberCustomUrl, setMemberCustomUrl] = useState('');
  const roomUrl = roomState?.playback?.url || '';
  const roomNavigationKey = isHost && roomState ? `${roomState.id}|${roomState.instanceId ?? ''}|${roomState.hostId}` : '';
  const [localRoomPage, setLocalRoomPage] = useState<{
    roomKey: string; url: string; trial?: SiteEntryTrial & { fallbackUrl: string };
  } | null>(null);
  const activeLocalRoomPage = localRoomPage?.roomKey === roomNavigationKey ? localRoomPage : null;
  const entryTrialSequence = useRef(0);
  const completedEntryTrial = useRef({ id: 0, ready: false });
  const entryTrial = activeLocalRoomPage?.trial;
  const activeEntryTrial = entryTrial && entryTrial.id > completedEntryTrial.current.id ? entryTrial : undefined;
  const pendingRoomPage = useRef<{ page: typeof localRoomPage; url: string } | null>(null);
  useEffect(() => {
    if (localRoomPage && (!activeLocalRoomPage ||
      (pendingRoomPage.current?.page === localRoomPage && pendingRoomPage.current.url === roomUrl))) {
      pendingRoomPage.current = null;
      setLocalRoomPage(null);
    }
  }, [localRoomPage, activeLocalRoomPage, roomUrl]);
  const effectiveMemberUrl = isFollowingHost ? roomUrl : memberCustomUrl;
  // Creating a room carries solo playback asynchronously. Keep its document
  // alive while the initial room snapshot still has an empty playback URL.
  const currentUrl = roomId ? (isHost ? activeLocalRoomPage?.url || roomUrl || soloUrl : effectiveMemberUrl) : soloUrl;
  const effectiveIsHost = !roomId ? true : isHost;
  const canBrowseOwnPages = Boolean(roomId && !isHost && !isFollowingHost);
  const retryHostVideo = playerPresentation.sourceRecoveryMediaId && playerPresentation.sourceRecoveryMediaId === roomState?.playback.media?.id
    ? () => webviewRef.current?.retryMediaTransition() : undefined;
  useEffect(() => { setBrowserHint(null); }, [roomId, currentUrl, isFollowingHost, isHost, isFullscreen, activeAppTab]);
  // 房间在线期间保持屏幕常亮，避免自习室/待机聊天/等片时熄屏断房
  useEffect(() => {
    if (roomId) {
      activateKeepAwakeAsync('room-session').catch(() => {});
    } else {
      deactivateKeepAwake('room-session').catch(() => {});
    }
    return () => {
      deactivateKeepAwake('room-session').catch(() => {});
    };
  }, [roomId]);
  const [recentUrl, setRecentUrl] = useState('');
  const [lastPlayback, setLastPlayback] = useState<PlaybackHistoryItem | null>(null);
  const [currentHistoryItem, setCurrentHistoryItem] = useState<PlaybackHistoryItem | null>(null);
  const playbackTitle = currentUrl ? getPlaybackTitle(currentUrl) : undefined;
  const displayPlaybackTitle = playbackTitle === cleanHistoryTitle(undefined, currentUrl) ? undefined : playbackTitle;
  const savedMedia = watchlistSource && watchlistSource.location.url === watchlistUrl(currentUrl) ? watchlistSource.location : null;
  const isBookmarked = Boolean(savedMedia && (
    (hasPartner && findPartnerWatchlistMatch(partnerWatchlist.items, savedMedia))
    || watchlistData.lists.some(list => list.items.some(item =>
      sameWatchlistMedia(item, savedMedia) || isWatchlistLinkForMedia(item, savedMedia)))
  ));
  const [showResumePill, setShowResumePill] = useState(false);
  const [targetResumeTime, setTargetResumeTime] = useState(0);
  const [targetResumePercent, setTargetResumePercent] = useState(0);
  
  const [confirmDialogConfig, setConfirmDialogConfig] = useState<{
    visible: boolean;
    title: string;
    message?: string;
    confirmText?: string;
    cancelText?: string;
    type?: 'danger' | 'warning' | 'info';
    icon?: 'alert' | 'logout' | 'info';
    clipboardInvite?: boolean;
    onConfirm: () => void;
    onCancel?: () => void;
  }>({
    visible: false,
    title: '',
    onConfirm: () => {},
  });

  type ToastAction = { label: string; run: () => void };
  const [toastConfig, setToastConfig] = useState<{ message: string; type: 'success' | 'info' | 'none'; actions?: ToastAction[] } | null>(null);
  const toastOpacity = useRef(new Animated.Value(0)).current;
  const toastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (msg: string, options?: { type?: 'success' | 'info' | 'none'; actions?: ToastAction[]; durationMs?: number }) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    toastOpacity.stopAnimation();
    if (!msg) {
      setToastConfig(null);
      return;
    }
    const type = options?.type ?? 'success';
    const actionable = Boolean(options?.actions?.length);
    const durationMs = options?.durationMs ?? (actionable ? 3200 : 3000);
    setToastConfig({ message: msg, type, actions: options?.actions });
    Animated.timing(toastOpacity, {
      toValue: 1,
      duration: 200,
      useNativeDriver: true,
    }).start();

    toastTimeoutRef.current = setTimeout(() => {
      Animated.timing(toastOpacity, {
        toValue: 0,
        duration: actionable ? 160 : 300,
        useNativeDriver: true,
      }).start(({ finished }) => { if (finished) setToastConfig(null); });
    }, durationMs);
  };

  const hasWatchUpdate = useWatchActivity(roomState, isHost, activeAppTab, message => showToast(message, { type: 'info' }));

  // 全局响应跨组件轻量 Tip 派发
  const storeToastMessage = useRoomStore(s => s.toastMessage);
  useEffect(() => {
    if (storeToastMessage) {
      showToast(storeToastMessage);
      useRoomStore.getState().showToast('');
    }
  }, [storeToastMessage]);

  // 1. 初始化加载最近播放记录与历史
  useEffect(() => {
    getLatestPlayback().then((item) => {
      if (item) {
        setLastPlayback(item);
        setRecentUrl(item.url);
      } else {
        AsyncStorage.getItem('@recent_url').then(url => {
          if (url) setRecentUrl(url);
        }).catch(() => {});
      }
    }).catch(e => console.log('Failed to load playback history', e));
  }, []);

  // 2. 监听当前 URL 变更，匹配断点记忆并唤起续播提醒
  useEffect(() => {
    currentUrlRef.current = currentUrl;
    let stale = false;
    if (currentUrl && !currentUrl.startsWith('about:blank')) {
      AsyncStorage.setItem('@recent_url', currentUrl).catch(() => {});
      getPlaybackProgress(currentUrl).then((item) => {
        if (stale || selectedWatchlistItem.current) return;
        if (item && item.currentTime >= 10 && !item.isFinished) {
          setCurrentHistoryItem(item);
          currentHistoryItemRef.current = item;
          setTargetResumeTime(item.currentTime);
          setTargetResumePercent(item.progressPercent);
          setShowResumePill(true);
        } else {
          setCurrentHistoryItem(null);
          currentHistoryItemRef.current = null;
          setShowResumePill(false);
        }
      }).catch(() => {
        if (stale) return;
        setCurrentHistoryItem(null);
        currentHistoryItemRef.current = null;
        setShowResumePill(false);
      });
    } else {
      setCurrentHistoryItem(null);
      currentHistoryItemRef.current = null;
      setShowResumePill(false);
      // 返回大厅时刷新最新记录
      getLatestPlayback().then((item) => {
        if (item) {
          setLastPlayback(item);
          setRecentUrl(item.url);
        }
      }).catch(() => {});
    }
    return () => { stale = true; };
  }, [currentUrl]);

  // Browser navigation is independent of module navigation and playback controls.
  // A URL alone is not evidence of a playable video.
  useEffect(() => { setIsPanelCollapsed(true); }, [currentUrl]);

  // 屏蔽、被移出等退出路径也恢复首页入口，避免停在创建表单。
  const previousRoomId = useRef(roomId);
  useEffect(() => {
    if (roomId) setRoomEntryRequest(undefined);
    if (previousRoomId.current && !roomId) {
      Keyboard.dismiss();
      setIsPanelCollapsed(true);
      if (!currentUrl) setActiveAppTab('room');
    }
    previousRoomId.current = roomId;
  }, [roomId, currentUrl]);

  // 保持记录房间播放地址，以便离开房间或房间解散时平滑保留在当前页面继续看
  useEffect(() => {
    if (roomState?.playback?.url) {
      setSoloUrl(roomState.playback.url);
    }
  }, [roomState?.playback?.url]);

  // 成员在跟随模式下，房主切换 URL 时自动同步输入框显示
  useEffect(() => {
    if (roomId && !isHost && isFollowingHost && roomUrl) {
      setUrlInputValue(roomUrl);
    }
  }, [roomId, isHost, isFollowingHost, roomUrl]);

  // 离开房间或房间重置时，恢复跟随模式与重置自定义 URL
  useEffect(() => {
    if (!roomId) {
      setIsFollowingHost(true);
      setMemberCustomUrl('');
    }
  }, [roomId]);

  // 从单人播放模式新建房间时，自动将单人播放地址带入新房间
  useEffect(() => {
    if (roomId && isHost && soloUrl && !activeLocalRoomPage && !roomUrl
      && !siteRuleService.localRoomNavigation(soloUrl) && !siteRuleService.privatePlaybackPage(soloUrl)) {
      socketService.sendPlayerEvent({
        roomId,
        actorId: socketService.getUserId(),
        action: 'load_url',
        url: soloUrl,
      });
    }
  }, [roomId, isHost, soloUrl, activeLocalRoomPage, roomUrl]);

  // Connect socket on mount
  useEffect(() => {
    socketService.setRoomEntryObserver(event => mobileTelemetry.observeRoomEntry(event), () => mobileTelemetry.measurementEnabled());
    const unsubPartner = socketService.onPartnerStatusUpdate(applyPartnerStatusUpdate);
    const unsubPartnerWatchlist = socketService.onPartnerWatchlistUpdate(applyPartnerWatchlistUpdate);
    const unsubRoomShowcase = socketService.onRoomWatchlistShowcase(broadcast => {
      const state = useRoomStore.getState();
      if (!state.roomState || state.roomState.id !== broadcast.roomId) return;
      if (broadcast.actorId === socketService.getUserId()) return;
      setRoomWatchlistBanner({
        kind: 'showcase',
        id: broadcast.id,
        text: `${broadcast.actorName} 展示了「${broadcast.listName}」（${broadcast.items.length} 部）`,
        cta: '去挑片',
        viewer: {
          listName: broadcast.listName,
          ownerName: broadcast.actorName,
          isShared: broadcast.isShared,
          items: broadcast.items,
        },
      });
    });
    const unsubRoomWant = socketService.onRoomWatchlistWant(broadcast => {
      const state = useRoomStore.getState();
      if (!state.roomState || state.roomState.id !== broadcast.roomId) return;
      if (!state.isHost || broadcast.actorId === socketService.getUserId()) return;
      setRoomWatchlistBanner({
        kind: 'want',
        id: broadcast.id,
        text: `${broadcast.actorName} 想看《${broadcast.item.title}》`,
        cta: '立即播放',
        item: broadcast.item,
      });
    });
    const unsubConnect = socketService.onConnect(() => {
      if (hasDeviceAuthentication()) {
        void refreshPartnerStatus({ force: true });
        void refreshPartnerWatchlist({ force: true });
      }
    });
    void socketService.connect().catch(error => socketService.reportConnectionError(error, { background: true }));
    return () => {
      unsubPartner();
      unsubPartnerWatchlist();
      unsubRoomShowcase();
      unsubRoomWant();
      unsubConnect();
      socketService.setRoomEntryObserver(null);
    };
  }, []);

  useEffect(() => {
    mobileTelemetry.setRoomState(Boolean(roomId), roomId || null, roomState?.members.length || 0, isHost);
  }, [roomId, roomState?.hasPassword, roomState?.members.length, isHost]);

  useEffect(() => {
    if (!roomId) return;
    finishEntry();
    setClipboardUrl(null);
    setConfirmDialogConfig(dialog => dialog.clipboardInvite && dialog.visible ? { ...dialog, visible: false } : dialog);
  }, [roomId]);

  useEffect(() => {
    if (!roomId || (roomState?.hasPassword !== false && !savedRoomPassword)) return;
    const password = roomState?.hasPassword === false ? '' : savedRoomPassword;
    void AsyncStorage.multiSet([[LAST_ROOM_ID_CACHE_KEY, roomId], [LAST_ROOM_PASSWORD_CACHE_KEY, password]]).catch(() => {});
  }, [roomId, roomState?.hasPassword, savedRoomPassword]);

  // 深度链接（Deep Link）与剪贴板邀请口令监听
  const lastCheckedTokenRef = useRef<string>('');
  const initialLinkResolved = useRef(false);
  const [initialLinkStatus, setInitialLinkStatus] = useState<'pending' | 'ready' | 'invite'>('pending');
  const deepLinkAttempt = useRef(0);

  const handleDeepLinkUrl = async (rawUrl: string | null) => {
    if (!rawUrl) return;
    const vipInvite = readVipInvite(rawUrl, 'link');
    if (vipInvite) {
      setInitialLinkStatus('invite');
      setVipGiftSheet({ mode: 'gift', intent: vipInvite });
      return;
    }
    const shared = readSharedWatchlistIntent(rawUrl);
    const parsed = shared ? null : parseRoomInvitation(rawUrl);
    if (!shared && !parsed) return;
    automaticUpdates.interaction();
    const attempt = ++deepLinkAttempt.current;
    if (shared) {
      setInitialLinkStatus('invite');
      try {
        const film = await getSharedWatchlistFilm(shared.id, shared.index);
        if (attempt !== deepLinkAttempt.current) return;
        showConfirm({ title: '邀请好友看这部？', message: [film.title, film.episode].filter(Boolean).join(' · '),
          confirmText: '创建房间', cancelText: '取消', type: 'info', onConfirm: async () => {
            if (attempt !== deepLinkAttempt.current) return;
            try {
              const name = await getRoomEntryName();
              if (attempt !== deepLinkAttempt.current) return;
              if (socketService.hasRoomActivity()) { showToast('请先退出当前房间，再打开片单链接'); return; }
              setWatchlistPage(null);
              selectAppTab('watch');
              socketService.createRoom(name, undefined, undefined, 'deep_link', {
                initialPlayback: { url: film.url, pageTitle: film.title, paused: true, currentTime: 0 },
              });
            } catch (error) {
              if (attempt === deepLinkAttempt.current) showToast(error instanceof Error ? error.message : '暂时无法创建房间');
            }
          } });
      } catch (error) {
        if (attempt === deepLinkAttempt.current) showToast(error instanceof Error ? error.message : '无法打开片单影片');
      }
      return;
    }
    if (!parsed) return;
    setInitialLinkStatus('invite');
    entryAfterDismiss.current = undefined;
    setRoomChoicesOpen(false);
    const { roomId: targetRoomId, password: targetPassword } = parsed;

    if (useRoomStore.getState().roomState?.id === targetRoomId) {
      return;
    }

    const storedName = await getRoomEntryName();
    if (attempt !== deepLinkAttempt.current) return;
    showToast(`正在通过专属链接加入房间: ${targetRoomId}`);
    void mobileTelemetry.track('invite:action', { source: 'deep_link', action: 'open' });
    socketService.joinRoom(storedName, targetRoomId, targetPassword, 'deep_link');
  };

  const checkClipboardForRoomInvite = async () => {
    const read = clipboardReadRef.current;
    const entryInProgress = () => Boolean(automaticUpdates.isBlockingHome?.()) || selectionInProgress() || manualRoomEntryOpen.current || !!entryAfterDismiss.current ||
      !!useRoomStore.getState().roomState || socketService.hasRoomActivity();
    if (entryInProgress() || read.busy || read.denied || Date.now() - read.lastRead < 2000) return;
    read.busy = true;
    read.lastRead = Date.now();
    let foundInvite = false;
    try {
      const hasString = await Clipboard.hasStringAsync();
      if (!hasString || entryInProgress()) return;

      const content = await Clipboard.getStringAsync();
      if (entryInProgress()) return;
      if (!content) { read.denied = true; return; }
      if (content === lastCheckedTokenRef.current) return;

      const vipClipboard = readVipInviteText(content, 'clipboard');
      if (vipClipboard) {
        let latestStatus = useVipStatusStore.getState().status;
        if (!latestStatus && hasDeviceAuthentication()) {
          latestStatus = (await refreshVipStatus().catch(() => null))?.status ?? null;
          if (entryInProgress()) return;
        }
        const decision = await evaluateClipboardVipInvite(content, vipClipboard, latestStatus);
        if (entryInProgress()) return;
        if (decision === 'ignore') {
          lastCheckedTokenRef.current = content;
          return;
        }
        if (decision === 'show-gift') {
          const preview = await vipRequest<{ inviter: string }>('preview-invite', { code: vipClipboard.code }, false).catch(() => null);
          if (entryInProgress()) return;
          if (!preview) {
            if (!vipClipboard.roomId) {
              lastCheckedTokenRef.current = content;
              return;
            }
            // Invalid VIP code on a room invite: fall through to room join.
          } else {
            lastCheckedTokenRef.current = content;
            foundInvite = true;
            setVipGiftSheet({ mode: 'gift', intent: { ...vipClipboard, inviter: preview.inviter } });
            return;
          }
        }
        // decision === 'fallback-room': skip ineligible/handled VIP gift and fall through to room join invite
      }

      const parsed = parseRoomInvitation(content);
      if (!parsed) {
        const text = content.trim();
        setClipboardUrl(/^https?:\/\/\S+$/i.test(text) ? text : null);
        return;
      }
      setClipboardUrl(null);

      foundInvite = true;
      automaticUpdates.interaction();
      lastCheckedTokenRef.current = content;

      void mobileTelemetry.track('invite:action', { source: 'clipboard', action: 'open' });

      setConfirmDialogConfig({
        visible: true,
        title: '发现房间邀请',
        message: `检测到好友邀请口令，是否立即加入放映房间「${parsed.roomId}」？`,
        confirmText: '立即加入',
        cancelText: '忽略',
        type: 'info',
        icon: 'info',
        clipboardInvite: true,
        onConfirm: async () => {
          setConfirmDialogConfig((prev) => ({ ...prev, visible: false }));
          const storedName = await getRoomEntryName();
          if (useRoomStore.getState().roomState) return;
          void mobileTelemetry.track('invite:action', { source: 'clipboard', action: 'accept' });
          socketService.joinRoom(storedName, parsed.roomId, parsed.password, 'clipboard');
          showToast(`正在加入房间: ${parsed.roomId}`);
        },
      });
    } catch {
      // A denied automatic read is not retried during this app session; manual paste stays available.
      read.denied = true;
    } finally {
      read.busy = false;
      if (!foundInvite) automaticUpdates.safetyChanged();
    }
  };

  useEffect(() => {
    // 1. 处理启动时的 Deep Link
    void Linking.getInitialURL().then(handleDeepLinkUrl).catch(error => socketService.reportConnectionError(error))
      .finally(() => {
        initialLinkResolved.current = true;
        setInitialLinkStatus(status => status === 'pending' ? 'ready' : status);
        automaticUpdates.safetyChanged();
      });

    const linkSub = Linking.addEventListener('url', (e) => {
      if (e.url) void handleDeepLinkUrl(e.url).catch(error => socketService.reportConnectionError(error));
    });

    // 2. 延迟检查剪贴板口令（等 Socket 与界面初始化完成），随后兜底 10 分钟 IP 归因匹配
    const clipTimer = setTimeout(() => {
      if (automaticUpdates.isBlockingHome?.()) return;
      void Promise.resolve(checkClipboardForRoomInvite()).finally(() => {
        if (automaticUpdates.isBlockingHome?.() || !hasDeviceAuthentication()) return;
        void refreshPartnerStatus();
        void refreshVipStatus().then(async ({ status }) => {
          if (automaticUpdates.isBlockingHome?.() || useRoomStore.getState().roomState || socketService.hasRoomActivity()) return;
          if (status.referral?.status === 'qualified' && status.referral.requiresLogin && !claimPromptedRef.current) {
            claimPromptedRef.current = true;
            setVipGiftSheet(curr => curr ?? { mode: 'claim', referral: status.referral! });
            return;
          }
          if (status.canEnterInviteCode && !ipMatchCheckedRef.current) {
            ipMatchCheckedRef.current = true;
            const matched = await matchVipInviteByIp();
            if (matched && !automaticUpdates.isBlockingHome?.() && !useRoomStore.getState().roomState && !socketService.hasRoomActivity()) {
              setVipGiftSheet(curr => curr ?? { mode: 'gift', intent: matched });
            }
          }
        }).catch(() => {});
      });
    }, 1000);

    // 3. 监听 AppState（切后台与切回前台事件）
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState.match(/inactive|background/)) {
        flushWatchlistProgress();
        // 用户按 Home 键返回桌面、上滑进多任务或锁屏时，立即强行将当前播放进度刷入磁盘
        const curUrl = currentUrlRef.current;
        const curVideo = videoStateRef.current;
        if (curUrl && !curUrl.startsWith('about:blank') && curVideo.currentTime >= 5) {
          savePlaybackProgress({
            url: curUrl,
            currentTime: curVideo.currentTime,
            duration: curVideo.duration,
            title: getPlaybackTitle(curUrl),
            siteIcon: pageMetadataRef.current.url === curUrl ? pageMetadataRef.current.siteIcon : undefined,
          }, true);
        } else {
          flushPlaybackProgress();
        }
      } else if (nextState === 'active') {
        void socketService.recoverRoom().catch(error => socketService.reportConnectionError(error, { background: true }));
        void refreshPartnerStatus({ force: true });
        checkClipboardForRoomInvite();
      }
    });

    return () => {
      linkSub.remove();
      clearTimeout(clipTimer);
      appStateSub.remove();
      flushPlaybackProgress();
    };
  }, []);

  useEffect(() => {
    if (roomState || !hasDeviceAuthentication()) return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') {
        void refreshPartnerStatus({ force: true });
      }
    }, 25_000);
    return () => clearInterval(timer);
  }, [roomState]);

  // 监听软键盘弹出与隐藏
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, () => setIsKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setIsKeyboardVisible(false);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  React.useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: false,
    });
  }, [navigation]);

  useEffect(() => {
    if (currentUrl && !urlInputValue) {
      setUrlInputValue(currentUrl);
    }
  }, [currentUrl]);

  const homeConfig = useHomeConfig(!currentUrl && activeAppTab === 'watch', () => {
    automaticUpdates.networkRecovered?.();
    void socketService.recoverRoom().catch(error => socketService.reportConnectionError(error, { background: true }));
  });
  const { searchTemplate, searchEngineName, recommendSites } = homeConfig;

  const PREFERRED_SEARCH_SOURCE_KEY = '@yiqikan_preferred_search_source';
  const [preferredSearchSourceId, setPreferredSearchSourceId] = useState<string | null>(null);
  const [activeSearchSession, setActiveSearchSession] = useState<{ query: string; sourceId: string } | null>(null);
  const [pendingSiteSearch, setPendingSiteSearch] = useState<PendingSiteSearch | null>(null);
  const siteSearchSequence = useRef(0);
  const searchAttemptRef = useRef(0);

  useEffect(() => {
    void AsyncStorage.getItem(PREFERRED_SEARCH_SOURCE_KEY)
      .then(saved => { if (saved) setPreferredSearchSourceId(saved); })
      .catch(() => {});
  }, []);

  const unifiedHomeSites = useMemo(() => {
    const remoteDefaults = recommendSites.filter(site => {
      if (isLocalVideoUrl(site.url)) return false;
      try {
        const formatted = site.url.startsWith('http') ? site.url : `https://${site.url}`;
        const path = new URL(formatted).pathname.replace(/\/+$/, '');
        return path !== '/apps' && path !== '/apps/index.html';
      } catch {
        return true;
      }
    });
    return buildUnifiedHomeSites({
      customSites: customSitesData.sites,
      defaultSites: remoteDefaults,
      hiddenDefaultUrls: customSitesData.hiddenDefaultUrls ?? [],
      siteOrder: customSitesData.siteOrder ?? [],
      showLocalVideo: customSitesData.showLocalVideo,
    });
  }, [recommendSites, customSitesData]);

  const searchCandidateSites = useMemo(
    () =>
      unifiedHomeSites
        .filter(item => item.kind !== 'local')
        .map(item => {
          const matchedDefault =
            item.defaultSite ?? recommendSites.find(site => sameSiteDomain(site.url, item.url));
          return {
            name: item.name,
            url: item.url,
            color: item.color,
            tag: item.tag,
            ...(matchedDefault?.searchUrl ? { searchUrl: matchedDefault.searchUrl } : {}),
            ...(matchedDefault?.searchAutofill ? { searchAutofill: matchedDefault.searchAutofill } : {}),
          };
        }),
    [unifiedHomeSites, recommendSites],
  );

  const searchSources = useMemo(
    () => buildSiteSearchSources(searchCandidateSites, { name: searchEngineName, templateUrl: searchTemplate }),
    [searchCandidateSites, searchEngineName, searchTemplate],
  );
  const activeSearchSource = useMemo(
    () => resolveActiveSearchSource(searchSources, preferredSearchSourceId),
    [searchSources, preferredSearchSourceId],
  );

  const handleSelectSearchSource = (sourceId: string) => {
    setPreferredSearchSourceId(sourceId);
    void AsyncStorage.setItem(PREFERRED_SEARCH_SOURCE_KEY, sourceId).catch(() => {});
  };

  useEffect(() => {
    if (!currentUrl || playerPresentation.hasVideo) {
      setActiveSearchSession(null);
    }
  }, [currentUrl, playerPresentation.hasVideo]);

  const isDirectUrlInput = (input: string) => {
    const trimmed = input.trim();
    return trimmed.startsWith('http://')
      || trimmed.startsWith('https://')
      || trimmed.startsWith('yiqikan://')
      || trimmed.startsWith('local://')
      || /^[^\s]+\.[^\s]+$/.test(trimmed);
  };

  const formatInputToUrl = (input: string) => {
    const trimmed = input.trim();
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      return trimmed;
    }
    if (trimmed.startsWith('yiqikan://') || trimmed.startsWith('local://')) {
      return trimmed;
    }
    if (/^[^\s]+\.[^\s]+$/.test(trimmed)) {
      return `https://${trimmed}`;
    }
    const template = searchTemplate || 'https://www.baidu.com/s?wd=%s';
    return template.includes('%s')
      ? template.replace(/%s/g, encodeURIComponent(trimmed))
      : `${template}${encodeURIComponent(trimmed)}`;
  };

  const openMemberPage = (url: string) => {
    setMemberCustomUrl(url);
    setUrlInputValue(url);
    webviewRef.current?.navigateTo?.(url);
  };

  const publishRoomPage = (targetRoomId: string, url: string) => {
    if (activeLocalRoomPage) {
      if (pendingRoomPage.current?.page === activeLocalRoomPage && pendingRoomPage.current.url === url) return;
      pendingRoomPage.current = { page: activeLocalRoomPage, url };
    }
    socketService.sendPlayerEvent({ roomId: targetRoomId, actorId: socketService.getUserId(), action: 'load_url', url });
  };

  const openRoomPage = (targetRoomId: string, url: string, immediately = false, entryRule?: CardEntryRule) => {
    const { roomState: room, isHost: ownsRoom } = useRoomStore.getState();
    if (!ownsRoom || !room || room.id !== targetRoomId) return;
    if (activeEntryTrial && activeEntryTrial.id > completedEntryTrial.current.id) {
      completedEntryTrial.current = { id: activeEntryTrial.id, ready: false };
    }
    if (siteRuleService.localRoomNavigation(url) || siteRuleService.privatePlaybackPage(url)) {
      // Keep the WebView mounted while the site completes its own routing.
      const candidate = siteRuleService.trialRoomEntry(url, entryRule);
      const trial = candidate ? { ...candidate, id: ++entryTrialSequence.current, fallbackUrl: url } : undefined;
      const targetUrl = trial?.url ?? url;
      pendingRoomPage.current = null;
      setLocalRoomPage({ roomKey: `${room.id}|${room.instanceId ?? ''}|${room.hostId}`, url: targetUrl, trial });
      setUrlInputValue(url);
      webviewRef.current?.navigateTo?.(targetUrl);
      return;
    }
    publishRoomPage(targetRoomId, url);
    if (immediately || activeLocalRoomPage) webviewRef.current?.navigateTo?.(url);
    if (activeLocalRoomPage && room.playback.url === url) setLocalRoomPage(null);
  };

  const settleEntryTrial = (id: number, ready: boolean) => {
    if (!activeEntryTrial || activeEntryTrial.id !== id || id <= completedEntryTrial.current.id || isResettingUrlRef.current) return;
    const { roomState: room, isHost: ownsRoom } = useRoomStore.getState();
    if (!ownsRoom || !room || room.id !== roomId || room.instanceId !== roomState?.instanceId || room.hostId !== roomState?.hostId) return;
    completedEntryTrial.current = { id, ready };
    if (!ready) {
      webviewRef.current?.stopLoading?.();
      openRoomPage(roomId, activeEntryTrial.fallbackUrl);
      return;
    }
    setUrlInputValue(activeEntryTrial.url);
    if (room.playback.url === activeEntryTrial.url) setLocalRoomPage(null);
    else publishRoomPage(roomId, activeEntryTrial.url);
  };
  useEffect(() => {
    if (!activeEntryTrial) return;
    const timer = setTimeout(() => settleEntryTrial(activeEntryTrial.id, false), activeEntryTrial.timeoutMs ?? SITE_ENTRY_TRIAL_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [activeEntryTrial]);

  const openSelectionVideoUrl = (input: string) => {
    if (!selectionInProgress() || useRoomStore.getState().roomState || socketService.hasRoomActivity()) return;
    const url = watchlistUrl(input);
    if (!url) {
      showToast('请输入可打开的视频网页链接', { type: 'info' });
      return;
    }
    Keyboard.dismiss();
    isResettingUrlRef.current = false;
    setUrlInputValue(url);
    setSoloUrl(url);
    webviewRef.current?.navigateTo?.(url);
  };

  const executeSiteSearch = async (
    rawQuery: string,
    source: SiteSearchSource,
    entrySource: 'search' | 'address',
    immediately = false,
  ) => {
    const trimmed = rawQuery.trim();
    if (!trimmed) return;
    const attempt = ++searchAttemptRef.current;
    cancelWatchlistLaunch();
    void mobileTelemetry.track('app:entry', { source: entrySource });

    const target = buildSiteSearchTarget(source, trimmed);
    let targetUrl: string;
    let entryRule: CardEntryRule | undefined;

    if (target.mode === 'autofill') {
      const taskId = ++siteSearchSequence.current;
      setPendingSiteSearch({
        id: taskId,
        query: target.query,
        siteUrl: target.siteUrl,
        ...(target.autofill ? { autofill: target.autofill } : {}),
      });
      const cachedRule = recommendSites.find(site => site.url === target.siteUrl || sameSiteDomain(site.url, target.siteUrl))?.entryRule;
      const resolvedRule = await homeConfig.resolveEntryRule?.(target.entryUrl);
      if (attempt !== searchAttemptRef.current) return;
      entryRule = resolvedRule ?? cachedRule;
      targetUrl = target.entryUrl;
    } else {
      setPendingSiteSearch(null);
      targetUrl = target.url;
    }

    setActiveSearchSession(
      searchSources.length > 1 || (homeConfig.discoveryEnabled !== false && customSites.length === 0)
        ? { query: trimmed, sourceId: source.id }
        : null,
    );

    if (selectionInProgress()) {
      openSelectionVideoUrl(targetUrl);
    } else if (!roomId) {
      if (entrySource === 'address') {
        setSoloUrl(targetUrl);
        webviewRef.current?.navigateTo?.(targetUrl);
        return;
      }
      const storedName = await getRoomEntryName();
      if (attempt !== searchAttemptRef.current) return;
      socketService.createRoom(storedName, undefined, undefined, entrySource, { reuseLastRoomId: true });
      const unsubscribe = useRoomStore.subscribe((state) => {
        if (state.roomState?.id) {
          unsubscribe();
          if (attempt === searchAttemptRef.current) {
            openRoomPage(state.roomState.id, targetUrl, immediately, entryRule);
          }
        } else if (state.error) {
          unsubscribe();
        }
      });
    } else if (isHost) {
      openRoomPage(roomId, targetUrl, immediately, entryRule);
    } else if (canBrowseOwnPages) {
      Keyboard.dismiss();
      openMemberPage(targetUrl);
    }
  };

  const handleSearch = async () => {
    const trimmed = searchQuery.trim();
    if (!trimmed) return;
    Keyboard.dismiss();
    setSearchQuery('');
    if (!isDirectUrlInput(trimmed)) {
      await executeSiteSearch(trimmed, activeSearchSource, 'search', false);
      return;
    }
    searchAttemptRef.current++;
    setActiveSearchSession(null);
    setPendingSiteSearch(null);
    cancelWatchlistLaunch();
    const finalUrl = formatInputToUrl(trimmed);
    void mobileTelemetry.track('app:entry', { source: 'search' });
    if (selectionInProgress()) {
      openSelectionVideoUrl(finalUrl);
    } else if (!roomId) {
      const storedName = await getRoomEntryName();
      socketService.createRoom(storedName, undefined, undefined, 'search', { reuseLastRoomId: true });
      const unsubscribe = useRoomStore.subscribe((state) => {
        if (state.roomState?.id) {
          unsubscribe();
          openRoomPage(state.roomState.id, finalUrl);
        } else if (state.error) {
          unsubscribe();
        }
      });
    } else if (isHost) {
      openRoomPage(roomId, finalUrl);
    } else if (canBrowseOwnPages) {
      Keyboard.dismiss();
      openMemberPage(finalUrl);
    }
  };

  const handleUrlSubmit = () => {
    const trimmed = urlInputValue.trim();
    if (!trimmed) return;
    Keyboard.dismiss();
    if (!isDirectUrlInput(trimmed)) {
      void executeSiteSearch(trimmed, activeSearchSource, 'address', true);
      return;
    }
    searchAttemptRef.current++;
    setActiveSearchSession(null);
    setPendingSiteSearch(null);
    cancelWatchlistLaunch();
    void mobileTelemetry.track('app:entry', { source: 'address' });
    const finalUrl = formatInputToUrl(trimmed);
    if (selectionInProgress()) {
      openSelectionVideoUrl(finalUrl);
      return;
    }
    if (!roomId) {
      setSoloUrl(finalUrl);
      webviewRef.current?.navigateTo?.(finalUrl);
      return;
    }
    if (isHost) {
      openRoomPage(roomId, finalUrl, true);
    } else if (canBrowseOwnPages) {
      openMemberPage(finalUrl);
    }
  };

  const handleSwitchSearchSource = (source: SiteSearchSource) => {
    if (!activeSearchSession) return;
    handleSelectSearchSource(source.id);
    void executeSiteSearch(activeSearchSession.query, source, 'search', true);
  };

  const handleToggleFollowingHost = () => {
    cancelWatchlistLaunch();
    if (isFollowingHost) {
      setIsFollowingHost(false);
      setMemberCustomUrl(currentUrl || roomUrl);
    } else {
      setActiveSearchSession(null);
      setPendingSiteSearch(null);
      setIsFollowingHost(true);
      setMemberCustomUrl('');
      const targetUrl = roomUrl;
      if (targetUrl) {
        setUrlInputValue(targetUrl);
        if (targetUrl !== currentUrlRef.current) {
          webviewRef.current?.navigateTo?.(targetUrl);
        }
      }
    }
  };

  const handleJumpToResume = (time?: number) => {
    const target = time ?? targetResumeTime;
    if (target > 0) {
      if (!effectiveIsHost) {
        showToast('只有房主可以调整房间进度');
        return;
      }
      webviewRef.current?.seekTo(target);
      setShowResumePill(false);
      showToast(`已恢复至上次进度 ${formatTime(target)}`);
    }
  };

  const handleContinuePlayback = (item: PlaybackHistoryItem) => {
    searchAttemptRef.current++;
    setActiveSearchSession(null);
    setPendingSiteSearch(null);
    cancelWatchlistLaunch();
    void mobileTelemetry.track('app:entry', { source: 'history' });
    const finalUrl = formatInputToUrl(item.url);
    setUrlInputValue(finalUrl);
    if (!roomId) {
      setSoloUrl(finalUrl);
    } else if (isHost) {
      openRoomPage(roomId, finalUrl);
    } else if (canBrowseOwnPages) {
      openMemberPage(finalUrl);
    }
    selectAppTab('watch');
    setIsPanelCollapsed(true);
    if (item.currentTime >= 10 && !item.isFinished) {
      setCurrentHistoryItem(item);
      setTargetResumeTime(item.currentTime);
      setTargetResumePercent(item.progressPercent);
      setShowResumePill(true);
    }
  };

  function cancelWatchlistLaunch() {
    flushWatchlistProgress();
    selectedWatchlistItem.current = null;
    setWatchlistLaunch(null);
  }

  function flushWatchlistProgress() {
    const sample = lastWatchlistSample.current?.sample;
    const itemId = selectedWatchlistItem.current?.id;
    if (sample && hasWatchlistProgressTarget(sample, itemId)) void recordWatchlistProgress(sample, itemId).catch(() => {});
  }

  const openWatchlists = (listId?: string, fromHome = false) => {
    setHistoryOrigin(null);
    setWatchlistPage({ listId, fromHome });
    if (fromHome) changeWatchlistSelection(null);
    else selectAppTab('profile');
  };

  const handleBrowseForWatchlist = (list: Watchlist) => {
    if (useRoomStore.getState().roomState || socketService.hasRoomActivity()) {
      showToast('房间正在使用中，可用播放器的收藏按钮保存当前视频，或粘贴新链接', { type: 'info' });
      return;
    }
    cancelWatchlistLaunch();
    if (watchlistPage?.fromHome) setWatchlistPage(null);
    changeWatchlistSelection({ listId: list.id, fromHome: watchlistPage?.fromHome });
    selectAppTab('watch');
  };

  const handleBrowseForPartnerWatchlist = () => {
    if (useRoomStore.getState().roomState || socketService.hasRoomActivity()) {
      showToast('房间正在使用中，可用播放器的收藏按钮加入双人片单，或粘贴新链接', { type: 'info' });
      return;
    }
    cancelWatchlistLaunch();
    if (watchlistPage?.fromHome) setWatchlistPage(null);
    changeWatchlistSelection({ listId: PARTNER_WATCHLIST_ID, fromHome: watchlistPage?.fromHome });
    selectAppTab('watch');
  };

  useEffect(() => {
    if (!roomId) {
      setRoomWatchlistSendOpen(false);
      setRoomWatchlistViewer(null);
      setRoomWatchlistBanner(null);
    }
  }, [roomId]);

  const closeWatchlistSelection = () => {
    const selection = watchlistSelectionRef.current;
    if (!selection) return false;
    openWatchlists(selection.listId, selection.fromHome);
    return true;
  };

  useEffect(() => {
    if (!watchlistSelection) return;
    if (roomId) {
      changeWatchlistSelection(null);
    } else if (watchlistStatus === 'ready' && !selectionList) {
      openWatchlists();
    }
  }, [roomId, selectionList, watchlistSelection, watchlistStatus]);

  const watchlistSampleTitle = (sample: WatchlistSample) => resolvePlaybackHistoryTitle(sample.location.url,
    { url: sample.location.url, title: sample.title }, pageMetadataRef.current);

  const selectedVideoSample = () => {
    const sample = webviewRef.current?.getWatchlistSample();
    if (!sample || !savedMedia || !sameWatchlistMedia(sample.location, savedMedia) || !sameWatchlistMedia(savedMedia, sample.location)) {
      showToast('视频正在切换，请稍后再选择', { type: 'info' });
      return null;
    }
    return sample;
  };

  const confirmWatchlistSelection = async () => {
    const selection = watchlistSelectionRef.current;
    if (!selection || savingBookmark.current || useRoomStore.getState().roomState || socketService.hasRoomActivity()) return;
    const sample = selectedVideoSample();
    if (!sample) return;
    savingBookmark.current = true;
    setSavingSelection(true);
    try {
      if (selection.listId === PARTNER_WATCHLIST_ID) {
        const result = await addToPartnerWatchlist({
          url: sample.location.url,
          episodeUrl: sample.location.episodeUrl,
          episode: sample.location.episode,
          contentId: sample.location.contentId,
          title: watchlistSampleTitle(sample),
          currentTime: sample.currentTime,
          duration: sample.duration,
          finished: sample.ended,
        });
        if (watchlistSelectionRef.current === selection) openWatchlists(PARTNER_WATCHLIST_ID, selection.fromHome);
        showToast(result.added ? `已加入双人片单，${partnerNickname}打开就能看到` : '已在双人片单中');
        return;
      }
      const result = await saveWatchlistItem(sample.location, watchlistSampleTitle(sample), sample, selection.listId);
      if (watchlistSelectionRef.current === selection) openWatchlists(result.listId, selection.fromHome);
      showToast(result.added ? `已存到「${result.listName}」` : `已在「${result.listName}」中`);
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : '片单保存失败，请重试', { type: 'info' });
    } finally {
      savingBookmark.current = false;
      setSavingSelection(false);
    }
  };

  const storeBookmark = async (sample: WatchlistSample, listId?: string) => {
    if (savingBookmark.current) return;
    savingBookmark.current = true;
    try {
      const result = await saveWatchlistItem(sample.location, watchlistSampleTitle(sample), sample, listId);
      showToast(`已存到「${result.listName}」`, { actions: [
        { label: '查看片单', run: () => openWatchlists(result.listId) },
        ...(result.added ? [{ label: '撤销', run: () => {
          void removeWatchlistItem(result.listId, result.item.id).then(() => showToast('已撤销保存'))
            .catch(() => showToast('撤销失败，请重试', { type: 'info' }));
        } }] : []),
      ] });
    } catch { showToast('片单保存失败，请重试', { type: 'info' }); }
    finally { savingBookmark.current = false; }
  };

  const storePartnerBookmark = async (sample: WatchlistSample) => {
    if (savingBookmark.current) return;
    savingBookmark.current = true;
    try {
      const result = await addToPartnerWatchlist({
        url: sample.location.url,
        episodeUrl: sample.location.episodeUrl,
        episode: sample.location.episode,
        contentId: sample.location.contentId,
        title: watchlistSampleTitle(sample),
        currentTime: sample.currentTime,
        duration: sample.duration,
        finished: sample.ended,
      });
      showToast(
        result.added ? `已加入双人片单，${partnerNickname}打开就能看到` : '已在双人片单中',
        { actions: [{ label: '查看双人片单', run: () => openWatchlists(PARTNER_WATCHLIST_ID) }] },
      );
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : '加入双人片单失败，请重试', { type: 'info' });
    } finally {
      savingBookmark.current = false;
    }
  };

  const currentSiteRootUrl = React.useMemo(() => extractRootSiteUrl(currentUrl), [currentUrl]);
  const currentSiteDomain = React.useMemo(() => extractSiteDomain(currentSiteRootUrl), [currentSiteRootUrl]);
  const canPinCurrentSite = Boolean(
    !selectingVideo &&
    currentSiteRootUrl &&
    currentSiteDomain &&
    currentSiteDomain !== appWebHost,
  );
  const pinnedCurrentSite = React.useMemo(
    () => (canPinCurrentSite ? findPinnedSiteForUrl(customSites, currentUrl) : undefined),
    [canPinCurrentSite, currentUrl, customSites],
  );

  const pinCurrentSiteToHome = async () => {
    if (!currentSiteRootUrl) return;
    const meta = pageMetadataRef.current;
    const siteName = deriveSiteName(currentUrl, meta.url === currentUrl ? meta.title : undefined);
    const siteIcon = meta.url === currentUrl ? meta.siteIcon : undefined;
    try {
      const result = await addCustomSite({
        url: currentSiteRootUrl,
        name: siteName,
        icon: siteIcon,
      });
      haptics.impact('light');
      showToast(`已固定「${result.site.name}」到首页`, {
        actions: [
          { label: '编辑', run: () => setEditingPinnedSite(result.site) },
          {
            label: '撤销',
            run: () => {
              void removeCustomSite(result.site.id).then(removed => {
                if (removed) showToast('已撤销固定', { type: 'info' });
              });
            },
          },
        ],
      });
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : '固定到首页失败', { type: 'info' });
    }
  };

  const handleToggleBrowserPinSite = () => {
    if (!canPinCurrentSite) return;
    if (pinnedCurrentSite) {
      haptics.selection();
      setPinnedSiteMenu(pinnedCurrentSite);
      return;
    }
    void pinCurrentSiteToHome();
  };

  const handleBookmark = () => {
    const sample = webviewRef.current?.getWatchlistSample();
    if (!sample) { showToast('视频正在切换，请稍后再保存', { type: 'info' }); return; }
    const lists = useWatchlists.getState().data.lists;
    const savedLocally = lists.some(list => list.items.some(item =>
      sameWatchlistMedia(item, sample.location) || isWatchlistLinkForMedia(item, sample.location)));
    if (hasPartner || lists.length > 1 || savedLocally) {
      setWatchlistPicker(sample);
    } else {
      void storeBookmark(sample);
    }
  };

  const handleWatchlistSample = (sample: WatchlistSample) => {
    const previous = lastWatchlistSample.current;
    const same = previous && sameWatchlistMedia(previous.sample.location, sample.location) &&
      sameWatchlistMedia(sample.location, previous.sample.location);
    if (!same) setWatchlistSource(sample);
    const timestamp = Date.now();
    const itemId = selectedWatchlistItem.current?.id;
    const pauseOrEndEdge = Boolean(previous && ((!previous.sample.paused && sample.paused) || (!previous.sample.ended && sample.ended)));
    if (!same || timestamp - previous.recordedAt > 5000 || pauseOrEndEdge) {
      if (hasWatchlistProgressTarget(sample, itemId)) void recordWatchlistProgress(sample, itemId).catch(() => {});
      if (hasPartner) {
        void syncPartnerWatchlistProgress(
          {
            url: sample.location.url,
            episodeUrl: sample.location.episodeUrl,
            episode: sample.location.episode,
            contentId: sample.location.contentId,
            title: watchlistSampleTitle(sample),
            currentTime: sample.currentTime ?? 0,
            duration: sample.duration ?? 0,
            finished: sample.ended ? true : undefined,
          },
          pauseOrEndEdge,
        );
      }
      lastWatchlistSample.current = { sample, recordedAt: timestamp };
    } else {
      lastWatchlistSample.current = { sample, recordedAt: same ? previous.recordedAt : 0 };
    }
  };

  const handlePlayShowcaseItem = (item: {
    id: string;
    title: string;
    url: string;
    episodeUrl?: string;
    episode?: string;
    contentId?: string;
    currentTime?: number;
    duration?: number;
    finished?: boolean;
    watchedAt?: number;
  }) => {
    const targetUrl = item.episodeUrl || item.url;
    const latest = useRoomStore.getState();
    const room = latest.roomState;
    if (room && latest.isHost && !latest.isConnected) {
      showToast('房间正在重连，请稍后播放', { type: 'info' });
      return;
    }
    flushWatchlistProgress();
    setRoomWatchlistViewer(null);
    setRoomWatchlistBanner(null);
    setIsQuickChatOpen(false);
    isResettingUrlRef.current = false;
    setShowResumePill(false);
    setTargetResumeTime(0);
    setUrlInputValue(targetUrl);
    if (watchlistPage) setWatchlistPage(null);
    selectAppTab('watch');
    setIsPanelCollapsed(true);
    const syntheticItem: WatchlistItem = {
      id: item.id,
      title: item.title,
      url: item.url,
      ...(item.episodeUrl ? { episodeUrl: item.episodeUrl } : {}),
      ...(item.episode ? { episode: item.episode } : {}),
      ...(item.contentId ? { contentId: item.contentId } : {}),
      currentTime: item.currentTime ?? 0,
      duration: item.duration ?? 0,
      finished: Boolean(item.finished),
      watchedAt: item.watchedAt ?? 0,
    };
    if (room && !latest.isHost) {
      setWatchlistLaunch(null);
      setIsFollowingHost(false);
      openMemberPage(targetUrl);
      return;
    }
    setWatchlistLaunch({ item: syntheticItem, roomId: room?.id, roomInstanceId: room?.instanceId });
    if (!room) {
      setSoloUrl(targetUrl);
      webviewRef.current?.navigateTo?.(targetUrl);
    } else if (room.playback.url !== targetUrl) {
      openRoomPage(room.id, targetUrl);
    }
  };

  const handleShowcaseWatchlistToRoom = async (payload: {
    listName: string;
    isShared: boolean;
    items: RoomWatchlistShowcaseItem[];
  }) => {
    const activeRoom = useRoomStore.getState().roomState;
    if (!activeRoom) {
      showToast('当前不在房间，请先进入双人房间', { type: 'info' });
      return;
    }
    setRoomWatchlistSending(true);
    try {
      await socketService.sendRoomWatchlistShowcase({
        roomId: activeRoom.id,
        listName: payload.listName,
        isShared: payload.isShared,
        items: payload.items,
      });
      setRoomWatchlistSendOpen(false);
      showToast('已把片单展示给房间里的 TA');
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : '发送片单失败，请重试', { type: 'info' });
    } finally {
      setRoomWatchlistSending(false);
    }
  };

  const handleWantWatchlistItem = async (item: RoomWatchlistShowcaseItem) => {
    const activeRoom = useRoomStore.getState().roomState;
    if (!activeRoom) return;
    try {
      await socketService.sendRoomWatchlistWant({ roomId: activeRoom.id, item });
      setRoomWatchlistViewer(null);
      showToast(`已告诉房主你想看《${item.title}》`);
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : '发送失败，请重试', { type: 'info' });
    }
  };

  const handleWatchlistPlay = (item: WatchlistItem, listId: string) => {
    const url = watchlistOpenUrl(item);
    const before = useRoomStore.getState();
    const room = before.roomState;
    const start = () => {
      const latest = useRoomStore.getState();
      if (latest.roomState?.id !== room?.id || latest.roomState?.instanceId !== room?.instanceId || latest.isHost !== before.isHost ||
        latest.roomState?.playback.url !== room?.playback.url || latest.roomState?.playback.media?.id !== room?.playback.media?.id) {
        showToast('房间已变化，请重新选择视频', { type: 'info' });
        return;
      }
      if (room && before.isHost && !latest.isConnected) {
        showToast('房间正在重连，请稍后播放', { type: 'info' });
        return;
      }
      flushWatchlistProgress();
      isResettingUrlRef.current = false;
      selectedWatchlistItem.current = item;
      setShowResumePill(false);
      setTargetResumeTime(0);
      setUrlInputValue(url);
      if (watchlistPage?.fromHome) setWatchlistPage(null);
      selectAppTab('watch');
      setIsPanelCollapsed(true);
      void rememberWatchlist(listId).catch(() => {});
      if (room && !before.isHost) {
        setWatchlistLaunch(null);
        setIsFollowingHost(false);
        openMemberPage(url);
        return;
      }
      setWatchlistLaunch({ item, roomId: room?.id, roomInstanceId: room?.instanceId });
      if (!room) {
        setSoloUrl(url);
        webviewRef.current?.navigateTo?.(url);
      } else if (room.playback.url !== url) {
        openRoomPage(room.id, url);
      }
    };
    if (room && before.isHost && room.members.length > 1 && room.playback.url) {
      showConfirm({ title: '在当前房间播放？', message: `播放「${item.title}」会改变全房片源或进度。`, confirmText: '一起播放', onConfirm: start });
    } else if (room && !before.isHost && isFollowingHost) {
      showConfirm({ title: '在自己的网页打开？', message: '网页只在本机切换，房间播放仍由房主控制。', confirmText: '打开网页', onConfirm: start });
    } else start();
  };

  useEffect(() => {
    if (!watchlistLaunch) return;
    const timer = setTimeout(() => {
      setWatchlistLaunch(null);
      showToast(watchlistLaunch.item.episode ? `请在网页选择「${watchlistLaunch.item.episode}」并播放` : '请在网页中手动开始播放', { type: 'info' });
    }, 15000);
    return () => clearTimeout(timer);
  }, [watchlistLaunch]);

  const observeCoWatch = (state: { currentTime: number; duration: number; paused: boolean }) => {
    const room = useRoomStore.getState().roomState;
    const previous = coWatch.current;
    if (!room?.instanceId || room.members.length < 2 || !room.playback.url || currentUrl !== room.playback.url ||
        (!isHost && !isFollowingHost) || !roomConnected || !Number.isFinite(state.currentTime) || state.paused ||
        AppState.currentState !== 'active' || !shareableWatchlistUrl(room.playback.url)) {
      previous.observedAt = previous.progressMs = 0;
      return;
    }

    const mediaContext = coWatchMediaContext(room.playback.url, room.playback.media?.id);
    const context = room.instanceId + mediaContext;
    const now = Date.now();
    const elapsed = now - previous.observedAt;
    const difference = state.currentTime - previous.position;
    const advancing = previous.context === context && elapsed > 0 && elapsed < 5000 && difference > 0 && difference <= elapsed / 250 + 1;
    const progressMs = advancing ? previous.progressMs + elapsed : 0;
    const sentAt = previous.context === context ? previous.sentAt : 0;
    coWatch.current = { context, position: state.currentTime, observedAt: now, progressMs, sentAt };
    if (progressMs >= 3000 && now - sentAt >= 12000) {
      coWatch.current.sentAt = now;
      const sample = {
        instanceId: room.instanceId,
        mediaKey: bytesToHex(sha256(utf8ToBytes(mediaContext))),
        platform: (Platform.OS === 'ios' ? 'ios' : 'android') as 'ios' | 'android',
      };
      if (mobileTelemetry.measurementEnabled()) socketService.reportCoWatch(sample);
      if (useVipRoomAccess.getState().access?.instanceId === room.instanceId) socketService.reportVipCoWatch(sample);
    }
  };

  const handleVideoStateChange = (state: { currentTime: number; duration: number; paused: boolean }) => {
    mobileTelemetry.samplePlayback(state.currentTime, state.paused);
    observeCoWatch(state);
    const wasPaused = videoStateRef.current.paused;
    videoStateRef.current = state;
    setVideoState(state);
    if (currentUrl && !currentUrl.startsWith('about:blank') && state.currentTime >= 5) {
      // 若刚从播放切换为暂停，说明用户主动停住，立即强制落盘；常态播放中按3秒节流存盘
      const isJustPaused = !wasPaused && state.paused;
      savePlaybackProgress({
        url: currentUrl,
        currentTime: state.currentTime,
        duration: state.duration,
        title: getPlaybackTitle(currentUrl),
        siteIcon: pageMetadataRef.current.url === currentUrl ? pageMetadataRef.current.siteIcon : undefined,
      }, isJustPaused);
    }
    // 当播放进度已经越过或对齐续播目标点时，自动收起浮条
    if (targetResumeTime > 0 && Math.abs(state.currentTime - targetResumeTime) < 5) {
      setShowResumePill(false);
    }
  };

  const performExitRoom = (options?: { silent?: boolean }) => {
    leaveVoice();
    if (currentUrl) {
      setSoloUrl(currentUrl);
      setUrlInputValue(currentUrl);
    }
    socketService.leaveRoom(roomId);
    setIsPanelCollapsed(true);
    setIsFollowingHost(true);
    setMemberCustomUrl('');
    if (!options?.silent) {
      showToast(isHost ? '已解散房间' : '已退出房间');
    }
  };

  const handleExitRoom = () => {
    if (isHost) {
      setConfirmDialogConfig({
        visible: true,
        title: '解散房间',
        message: '确认要解散当前观影房间吗？解散后所有成员将立即退出观影。',
        confirmText: '确定',
        cancelText: '取消',
        type: 'danger',
        icon: 'logout',
        onConfirm: () => {
          setConfirmDialogConfig((prev) => ({ ...prev, visible: false }));
          performExitRoom();
        },
      });
    } else {
      setConfirmDialogConfig({
        visible: true,
        title: '退出房间',
        message: '确认要退出当前观影房间吗？',
        confirmText: '确定',
        cancelText: '取消',
        type: 'danger',
        icon: 'logout',
        onConfirm: () => {
          setConfirmDialogConfig((prev) => ({ ...prev, visible: false }));
          performExitRoom();
        },
      });
    }
  };

  const handleSendChat = async () => {
    const draft = chatInput;
    if (!draft.trim() || !roomId || chatSendingRef.current) return false;
    chatSendingRef.current = true;
    setChatSendError(null);
    try {
      await socketService.sendChatMessage(roomId, draft.trim());
      if (useRoomStore.getState().roomState?.id !== roomId) return false;
      setChatInput(current => current === draft ? '' : current);
      return true;
    } catch (error) {
      setChatSendError((error as Error).message);
      return false;
    } finally { chatSendingRef.current = false; }
  };

  const handleHome = () => {
    if (selectionInProgress() && (useRoomStore.getState().roomState || socketService.hasRoomActivity())) return;
    if (!effectiveIsHost && !canBrowseOwnPages) return;
    searchAttemptRef.current++;
    setActiveSearchSession(null);
    setPendingSiteSearch(null);
    cancelWatchlistLaunch();
    if (activeEntryTrial) completedEntryTrial.current = { id: activeEntryTrial.id, ready: false };

    Keyboard.dismiss();
    setIsAddressFocused(false);
    browserCanGoBackRef.current = false;
    // 0. 返回首页前立即保存最新进度
    if (currentUrl && !currentUrl.startsWith('about:blank') && videoState.currentTime >= 5) {
      savePlaybackProgress({
        url: currentUrl,
        currentTime: videoState.currentTime,
        duration: videoState.duration,
        title: getPlaybackTitle(currentUrl),
        siteIcon: pageMetadataRef.current.url === currentUrl ? pageMetadataRef.current.siteIcon : undefined,
      }, true);
    }

    // 1. 立即停止 WebView 继续加载或重定向
    webviewRef.current?.stopLoading?.();

    if (canBrowseOwnPages) {
      setMemberCustomUrl('');
      setUrlInputValue('');
      setIsPanelCollapsed(true);
      setPlayerPresentation({ hasVideo: false, mode: 'page' });
      return;
    }

    // 2. 设置重置锁，避免后续异步 navigationStateChange 事件将重定向地址再次回传同步
    isResettingUrlRef.current = true;
    setTimeout(() => {
      isResettingUrlRef.current = false;
    }, 1500);

    // 3. 清空地址栏与单人播放地址
    setUrlInputValue('');
    setSoloUrl('');
    setLocalRoomPage(null);
    setIsPanelCollapsed(true);

    // 4. 乐观更新本地状态，立即切回首页，不依赖网络/Socket往返延迟
    const currentRoom = useRoomStore.getState().roomState;
    if (currentRoom) {
      useRoomStore.getState().updateRoomPlayback({
        ...currentRoom.playback,
        url: '',
        pageTitle: '',
      });
    }

    // 5. 同步给服务端通知房间所有成员
    if (roomId) {
      socketService.sendPlayerEvent({
        roomId,
        actorId: socketService.getUserId(),
        action: 'load_url',
        url: '',
      });
    }
  };

  const handleRateChange = (rate: number) => {
    useRoomStore.getState().setCurrentPlaybackRate(rate);
    webviewRef.current?.setPlaybackRate(rate);
    if (isHost && roomId) {
      socketService.sendPlayerEvent({
        roomId,
        actorId: socketService.getUserId(),
        action: 'rate_change',
        playbackRate: rate,
        currentTime: videoState.currentTime,
      });
    }
  };

  const handleCatchUp = () => {
    useRoomStore.getState().setMemberLocalPause(false);
    if (roomId) {
      socketService.requestPlaybackSync(roomId);
      showToast('正在追赶房主播放进度...');
    }
  };

  const exitAllLandscape = () => {
    fullscreenReturnToBrowseRef.current = false;
    setIsFullscreen(false);
    setIsLandscapeBrowse(false);
  };

  const handleEnterLandscapeBrowse = () => {
    if (!currentUrl || isLocalVideoUrl(currentUrl)) return;
    Keyboard.dismiss();
    setIsAddressFocused(false);
    setIsQuickChatOpen(false);
    selectAppTab('watch');
    landscapeBrowseDismissedKeyRef.current = null;
    fullscreenReturnToBrowseRef.current = false;
    setIsFullscreen(false);
    setIsLandscapeBrowse(true);
  };

  const handleExitLandscapeBrowse = () => {
    if (currentUrl) {
      landscapeBrowseDismissedKeyRef.current = landscapeBrowsePageKey(currentUrl);
    }
    fullscreenReturnToBrowseRef.current = false;
    setIsLandscapeBrowse(false);
  };

  const handleToggleFullscreen = (force?: boolean) => {
    const nextFullscreen = force !== undefined ? force : !isFullscreen;
    if (nextFullscreen) {
      selectAppTab('watch');
      if (isLandscapeBrowse) {
        fullscreenReturnToBrowseRef.current = true;
        setIsLandscapeBrowse(false);
      }
      setIsFullscreen(true);
    } else {
      setIsFullscreen(false);
      if (fullscreenReturnToBrowseRef.current && currentUrl) {
        fullscreenReturnToBrowseRef.current = false;
        setIsLandscapeBrowse(true);
      } else {
        fullscreenReturnToBrowseRef.current = false;
      }
    }
  };

  useAndroidBackNavigation({
    fullscreen: isLandscapeLayout, keyboardVisible: isKeyboardVisible, addressEditing: isAddressFocused,
    quickChatOpen: isQuickChatOpen, activeTab: activeAppTab, historyVisible: isHistoryVisible,
    floatingPlayer: !!currentUrl && playerPresentation.mode === 'floating', canNavigate: effectiveIsHost || !isFollowingHost,
    canGoBack: () => !!currentUrl && browserCanGoBackRef.current,
    closeOverlay: closeAndroidOverlay,
    closeChatSelection: () => chatSelectionBackHandler.current?.() ?? false,
    closeQuickChat: () => setIsQuickChatOpen(false), closeHistory: () => setHistoryOrigin(null),
    profileBack: () => {
      if (watchlistPage) { watchlistBackHandler.current?.(); return true; }
      return profileBackHandler.current?.() || false;
    },
    closeWatchlistSelection: () => {
      if (resourceDiscoveryOpen && (!roomId || isHost || canBrowseOwnPages)) { discoveryBack.current?.(); return true; }
      if (isHomeHistoryVisible && !currentUrl) { setHistoryOrigin(null); return true; }
      if (!watchlistPage?.fromHome) return closeWatchlistSelection();
      watchlistBackHandler.current?.();
      return true;
    },
    watch: () => selectAppTab('watch'), browserBack: () => { cancelWatchlistLaunch(); webviewRef.current?.goBack(); },
    requestExit: () => setConfirmDialogConfig({
      visible: true, title: '退出应用', message: roomId ? '你还在观影房间中，确定退出应用吗？' : '确定退出应用吗？',
      confirmText: '退出', cancelText: '继续使用', type: 'warning', icon: 'logout',
      onConfirm: () => { setConfirmDialogConfig(previous => ({ ...previous, visible: false })); BackHandler.exitApp(); },
    }),
  });

  // 当播放地址被清空时（如房主点击 Home 返回首页），自动退出横屏/全屏恢复竖屏
  useEffect(() => {
    if (!currentUrl) {
      if (isFullscreen || isLandscapeBrowse) exitAllLandscape();
      browserCanGoBackRef.current = false;
      setBrowserCanGoBack(false);
      landscapeBrowseDismissedKeyRef.current = null;
      autoLandscapeAppliedKeyRef.current = null;
    }
  }, [currentUrl, isFullscreen, isLandscapeBrowse]);

  // Returning to the arcade also ends manual fullscreen. Keep manual rotation on other pages.
  useEffect(() => {
    const lobby = isArcadeLobbyUrl(currentUrl);
    if (!lobby && (!gameAutoRotated.current || wantsLandscapeGame(currentUrl))) return;
    gameAutoRotated.current = false;
    autoLandscapeAppliedKeyRef.current = null;
    landscapeBrowseDismissedKeyRef.current = null;
    if (lobby) exitAllLandscape();
    else setIsLandscapeBrowse(false);
  }, [currentUrl]);

  // Only games can opt into rotation. Video sites keep the user's browsing
  // orientation across navigation, even when their viewport rule prefers landscape.
  useEffect(() => {
    if (
      activeAppTab !== 'watch'
      || !currentUrl
      || isLocalVideoUrl(currentUrl)
      || selectingVideo
      || isAddressFocused
      || isQuickChatOpen
      || isFullscreen
      || isLandscapeBrowse
      || confirmDialogConfig.visible
      || Boolean(forceUpdateInfo)
    ) {
      return;
    }
    if (!wantsLandscapeGame(currentUrl)) return;
    const pageKey = landscapeBrowsePageKey(currentUrl);
    if (landscapeBrowseDismissedKeyRef.current === pageKey || autoLandscapeAppliedKeyRef.current === pageKey) {
      return;
    }
    autoLandscapeAppliedKeyRef.current = pageKey;
    gameAutoRotated.current = true;
    Keyboard.dismiss();
    setIsLandscapeBrowse(true);
    if (!autoLandscapeHintShownRef.current) {
      autoLandscapeHintShownRef.current = true;
      showToast('已切换横屏网页，点右侧悬浮条可切回竖屏或全屏', { type: 'info' });
    }
  }, [
    activeAppTab,
    currentUrl,
    selectingVideo,
    isAddressFocused,
    isQuickChatOpen,
    isFullscreen,
    isLandscapeBrowse,
    confirmDialogConfig.visible,
    forceUpdateInfo,
  ]);

  // Allow home-level update prompt whenever not watching/in-room/in-voice or presenting another native Modal.
  const updateSafety = useRef<() => boolean>(() => false);
  updateSafety.current = () => initialLinkResolved.current && !roomId && !currentUrl &&
    !socketService.hasRoomActivity() && voiceStatus === 'idle' &&
    !roomChoicesOpen && !watchlistPicker && !vipPrompt && !vipGiftSheet &&
    !confirmDialogConfig.visible && !forceUpdateInfo;
  useEffect(() => registerUpdateHome(() => updateSafety.current(), result => {
    setForceUpdateInfo({ releaseNotes: result.releaseNotes || '请更新应用以继续使用。', downloadUrl: result.appDownloadUrl || '' });
  }), []);
  const canShowUpdate = updateSafety.current();
  useEffect(() => { automaticUpdates.safetyChanged(); }, [canShowUpdate]);

  const selectionVideo = playerPresentation.hasVideo && savedMedia && watchlistSource
    ? [savedMedia.episode, watchlistSampleTitle(watchlistSource)].filter(Boolean).join(' · ') : undefined;
  const selectionBar = selectionList && !roomId ? <WatchlistSelectionBar listName={selectionList?.name}
    video={selectionVideo}
    saving={savingSelection}
    onCancel={closeWatchlistSelection}
    onConfirm={confirmWatchlistSelection}
    playback={selectionVideo ? { paused: videoState.paused, onToggle: () => {
      if (!socketService.hasRoomActivity()) webviewRef.current?.setPaused(!videoState.paused);
    } } : undefined} /> : null;

  const hasHomeEntry = !roomId && !selectingVideo && !currentUrl;
  const openRoomForm = (mode: 'create' | 'join') => {
    if (!useRoomStore.getState().roomState) setRoomEntryRequest({ mode, id: ++roomEntryRequestIdRef.current });
  };
  const chooseRoomAction = (mode: 'create' | 'join') => {
    automaticUpdates.interaction();
    setRoomChoicesOpen(false);
    if (Platform.OS === 'ios') entryAfterDismiss.current = mode;
    else openRoomForm(mode);
  };
  const inviteGuide = (label: string, placement: 'inline' | 'above-capsule' = 'inline') =>
    roomGuideStep === 'invite' && roomConnected && isHost && roomState?.members.length === 1
      ? <RoomGuideHint message={`点「${label}」，把房间发给好友。`} onDismiss={finishInvite} testID="first-room-invite-guide" placement={placement} /> : null;
  useEffect(() => {
    const inRoomNow = Boolean(roomState);
    if (wasInRoomRef.current && !inRoomNow && hasDeviceAuthentication()) {
      void refreshVipStatus().then(({ status }) => {
        if (status.referral?.status === 'qualified' && status.referral.requiresLogin) {
          setVipGiftSheet(curr => curr ?? { mode: 'claim', referral: status.referral! });
        }
      }).catch(() => {});
    }
    wasInRoomRef.current = inRoomNow;
  }, [roomState]);

  const copyWatchInvitation = async () => {
    const { roomState: room, savedPassword, isConnected } = useRoomStore.getState();
    if (!room || !isConnected) return;
    try {
      const rewarded = await vipRoomInviteCopy(room.id, room.hasPassword ? savedPassword : undefined, room.playback?.media?.title || room.playback?.pageTitle || undefined);
      if (!await Clipboard.setStringAsync(rewarded ?? roomInvite(room.id, room.hasPassword, savedPassword, resolveWebUrl()))) {
        showToast('复制失败，请重试', { type: 'info' });
        return;
      }
      finishInvite();
      showToast('邀请已复制，可发给 TA');
    } catch {
      showToast('复制失败，请重试', { type: 'info' });
    }
  };
  const openVoiceLoginPrompt = () => {
    if (isLandscapeLayout) exitAllLandscape();
    setVoiceLoginPromptOpen(true);
  };
  const goToVoiceLogin = () => {
    setVoiceLoginPromptOpen(false);
    setVipTarget(undefined);
    selectAppTab('profile');
  };
  const hideWatchCapsule = videoFillsScreen || editingAddress || isKeyboardVisible || quickChatVisible;
  const roomControls = roomState ? <WatchSessionControls key={JSON.stringify([roomId, roomState.instanceId])} floating
    previewRoomId={activeAppTab === 'watch' && !isHistoryVisible && !watchlistPage ? roomId : undefined}
    hidden={hideWatchCapsule} members={roomState.members} myUserId={myUserId} roomConnected={roomConnected}
    unreadCount={unreadCount} onInvite={copyWatchInvitation}
    voiceNeedsLogin={voiceNeedsLogin} onRequireVoiceLogin={openVoiceLoginPrompt}
    onOpenChat={() => { Keyboard.dismiss(); setIsQuickChatOpen(true); }} /> : null;
  const bookmarkToastBottom = bottomInset + APP_TAB_BAR_HEIGHT + (currentUrl ? watchDockHeight : 0) + 12
    + (roomControls && !hideWatchCapsule ? WATCH_CAPSULE_HEIGHT + WATCH_CAPSULE_BOTTOM_INSET : 0);
  const openRoomChoices = () => {
    if (entryAfterDismiss.current || roomEntryRequest) return;
    Keyboard.dismiss();
    finishEntry();
    setRoomChoicesOpen(true);
  };
  const homeEntryAction = hasHomeEntry && (
    <FloatingWatchCapsule hidden={hideWatchCapsule}>
      {press => <AppButton label="一起看" icon={Users} tone="accent" testID="home-room-entry" onPress={() => press(openRoomChoices)} />}
    </FloatingWatchCapsule>
  );
  const showEntryGuide = hasHomeEntry && initialLinkStatus === 'ready' && roomGuideStep === 'entry' && !confirmDialogConfig.visible && !forceUpdateInfo;
  const homeGuide = roomState ? inviteGuide('邀请好友', 'above-capsule') : showEntryGuide
    ? <RoomGuideHint message="点「一起看」建房，或用好友发来的邀请加入。" onDismiss={finishEntry} testID="home-room-guide" placement="above-capsule" /> : null;
  const discoveryEnabled = homeConfig.discoveryEnabled !== false;
  const watchlistPanel = watchlistPage && <WatchlistPanel
    listId={watchlistPage.listId}
    startSharing={watchlistPage.startSharing}
    inRoom={Boolean(roomId)}
    isHost={isHost}
    onSelect={listId => setWatchlistPage(page => !listId && page?.fromHome ? null : { ...page, listId, startSharing: false })}
    onClose={() => setWatchlistPage(null)}
    onPlay={handleWatchlistPlay}
    onPlayPartnerItem={(item: PartnerWatchlistItem) => handlePlayShowcaseItem(item)}
    onWantItem={handleWantWatchlistItem}
    onShowcaseToRoom={handleShowcaseWatchlistToRoom}
    onBrowse={handleBrowseForWatchlist}
    onBrowsePartner={handleBrowseForPartnerWatchlist}
    registerBack={registerWatchlistBack}
  />;

  const showDiscoveryEntry = discoveryEnabled;
  const canOpenDiscovery = showDiscoveryEntry && (!roomId || isHost || canBrowseOwnPages);
  const openDiscoveryPanel = (fromSearch = false) => {
    if (!canOpenDiscovery) return;
    automaticUpdates.interaction();
    Keyboard.dismiss();
    if (fromSearch) {
      void mobileTelemetry.track('app:entry', { source: 'search', action: 'open' });
    }
    void mobileTelemetry.track('app:entry', { source: 'navigation', action: 'open' });
    setResourceDiscoveryOpen(true);
  };
  useEffect(() => { if (!discoveryEnabled || (roomId && !isHost && !canBrowseOwnPages)) setResourceDiscoveryOpen(false); }, [roomId, isHost, canBrowseOwnPages, discoveryEnabled]);
  useEffect(() => { if (currentUrl) setHistoryOrigin(origin => origin === 'home' ? null : origin); }, [currentUrl]);
  const discoveryPanel = resourceDiscoveryOpen && (!roomId || isHost || canBrowseOwnPages) && <ResourceDiscoveryPanel
    onClose={() => setResourceDiscoveryOpen(false)} registerBack={registerDiscoveryBack} onOpen={url => {
      automaticUpdates.interaction();
      cancelWatchlistLaunch();
      isResettingUrlRef.current = false;
      searchAttemptRef.current++;
      setActiveSearchSession(null);
      setPendingSiteSearch(null);
      setResourceDiscoveryOpen(false);
      void mobileTelemetry.track('app:entry', { source: 'navigation', action: 'watch' });
      if (watchlistSelectionRef.current) {
        openSelectionVideoUrl(url);
        return;
      }
      setWatchlistPage(page => page?.fromHome ? null : page);
      const activeRoom = useRoomStore.getState().roomState;
      const ownsRoom = useRoomStore.getState().isHost;
      if (activeRoom) {
        if (ownsRoom) openRoomPage(activeRoom.id, url);
        else if (canBrowseOwnPages) openMemberPage(url);
        return;
      }
      if (socketService.hasRoomActivity()) return;
      setUrlInputValue(url);
      setSoloUrl(url);
    }} />;

  useEffect(() => {
    if (roomState?.id) {
      vipResumeRoom.current = null;
      setVipResumeRoomState(null);
    }
  }, [roomState?.id]);

  useEffect(() => {
    if (vipAccess?.mode === 'expired' || vipQuotaError) {
      if (vipAccess?.mode === 'expired') {
        const nextResume = { roomId: vipAccess.roomId, password: savedRoomPassword || undefined };
        vipResumeRoom.current = nextResume;
        setVipResumeRoomState(nextResume);
      }
      const outcome = vipAccess?.mode === 'expired' ? 'expired' : 'quota_error';
      const trackKey = `${vipAccess?.instanceId || 'none'}:${outcome}`;
      if (vipLimitTrackedRef.current !== trackKey) {
        vipLimitTrackedRef.current = trackKey;
        void mobileTelemetry.track('vip:limit_hit', { outcome, source: 'room' });
      }
      if (isLandscapeLayout) exitAllLandscape();
      setVipPrompt('expired');
      return;
    }
    if (vipAccess?.warning === 15) {
      const trackKey = `${vipAccess.instanceId}:warning_15`;
      if (vipLimitTrackedRef.current !== trackKey) {
        vipLimitTrackedRef.current = trackKey;
        void mobileTelemetry.track('vip:limit_hit', { outcome: 'warning_15', source: 'room' });
      }
      showToast('今日免费时长还剩 15 分钟', { type: 'info' });
    } else if (vipAccess?.warning === 5) {
      const trackKey = `${vipAccess.instanceId}:warning_5`;
      if (vipLimitTrackedRef.current !== trackKey) {
        vipLimitTrackedRef.current = trackKey;
        if (!videoFillsScreen) setVipPrompt('warning');
        else showToast('今日免费时长仅剩 5 分钟，到点将退出房间同步与语音', { type: 'info', durationMs: 4500 });
      }
    } else if (vipAccess?.warning) {
      showToast(`今日免费时长还剩 ${vipAccess.warning} 分钟`, { type: 'info' });
    } else if (!vipAccess && !vipQuotaError) {
      vipLimitTrackedRef.current = '';
    }
  }, [vipAccess?.instanceId, vipAccess?.mode, vipAccess?.warning, vipQuotaError]);

  const openVipCenter = () => {
    const source = vipPrompt === 'expired' ? 'vip_expired' : vipPrompt === 'warning' ? 'vip_warning' : 'profile';
    setVipPrompt(null);
    if (isLandscapeLayout) exitAllLandscape();
    setVipTarget({ section: 'vip', source });
    selectAppTab('profile');
  };

  const openInviteCenter = () => {
    setVipPrompt(null);
    if (isLandscapeLayout) exitAllLandscape();
    setVipTarget({ section: 'invite' });
    selectAppTab('profile');
  };

  const handleVipPaid = () => {
    const current = useRoomStore.getState().roomState;
    const previous = vipResumeRoom.current;
    if (current) { selectAppTab('watch'); return; }
    if (!previous) return;
    showToast('VIP 已开通', { actions: [{ label: '返回房间', run: () => {
      void getRoomEntryName().then(name => socketService.joinRoom(name, previous.roomId, previous.password));
    } }] });
  };

  const handlePlayHistoryItem = (item: PlaybackHistoryItem) => {
    setHistoryOrigin(null);
    if (roomId && !isHost) {
      setIsFollowingHost(false);
      setMemberCustomUrl(formatInputToUrl(item.url));
    }
    handleContinuePlayback(item);
  };

  return (
    <>
      {/* 强制更新全屏遮罩（不可跳过） */}
      <ForceUpdateOverlay
        visible={forceUpdateInfo !== null}
        releaseNotes={forceUpdateInfo?.releaseNotes || ''}
        downloadUrl={forceUpdateInfo?.downloadUrl || ''}
      />
      <View style={[styles.container, videoFillsScreen && styles.fullscreenContainer]}>
      <ChatComposerHost>
      <SafeAreaView style={styles.safeArea}
        edges={videoFillsScreen ? [] : editingAddress && isKeyboardVisible ? ['top', 'left', 'right'] : ['top', 'left', 'right', 'bottom']}>
      {/* Toast Notification */}
      {!androidPip && toastConfig?.message ? (
        <Animated.View testID={toastConfig.actions?.length ? 'watchlist-save-toast' : undefined}
          style={[styles.toastContainer, toastConfig.actions && activeAppTab === 'watch' && !videoFillsScreen && !isKeyboardVisible &&
          [styles.bookmarkToast, { bottom: bookmarkToastBottom }], { opacity: toastOpacity }]}
          pointerEvents={toastConfig.actions?.length ? 'auto' : 'none'} accessibilityLiveRegion="polite">
          <View style={[styles.toastBody, toastConfig.actions && styles.bookmarkToastBody]}>
            {toastConfig.actions ? <View style={styles.bookmarkToastMark}><BookmarkCheck size={17} strokeWidth={1.8} color={APP_ACCENT} /></View> :
              toastConfig.type === 'success' && <CheckCircle2 size={15} color="#34D399" />}
            <Text style={styles.toastText}>{toastConfig.message}</Text>
          </View>
          {toastConfig.actions && <View style={styles.toastActions}>
            {toastConfig.actions.map((action, index) => <TouchableOpacity key={action.label}
              activeOpacity={0.7} style={[styles.toastAction, index === 0 && styles.toastPrimary]} accessibilityRole="button" onPress={() => {
                showToast('');
                action.run();
              }}><Text style={[styles.toastActionText, index === 0 && styles.toastPrimaryText]}>{action.label}</Text></TouchableOpacity>)}
          </View>}
        </Animated.View>
      ) : null}

      <KeyboardAvoidingView style={styles.moduleContent} behavior="padding"
        enabled={editingAddress} accessibilityElementsHidden={quickChatVisible}
        importantForAccessibility={quickChatVisible ? 'no-hide-descendants' : 'auto'}>
      <ModuleShell activeTab={videoFillsScreen ? 'watch' : activeAppTab}
        watch={discoveryPanel || (isHomeHistoryVisible && !currentUrl && !selectingVideo ? (
          <PlaybackHistoryPanel active={activeAppTab === 'watch'} backLabel="返回首页" onBack={() => setHistoryOrigin(null)} onPlay={handlePlayHistoryItem} />
        ) : watchlistPage?.fromHome && !roomId ? watchlistPanel : <>
      {!isLandscapeLayout && !currentUrl ? (
        <View style={styles.lobbyHeader}>
          {roomState?.id && !selectingVideo ? (
            <TouchableOpacity
              testID="home-manage-room"
              accessibilityRole="button"
              accessibilityLabel={`房间 ${roomState.id}，${roomState.members.length} 位成员${voiceStatus === 'connected' ? '，语音已连接' : ''}${roomState.hasPassword ? '，已设密码' : ''}，点击进入房间`}
              style={[styles.lobbyRoomPill, voiceStatus === 'connected' && styles.lobbyRoomPillVoice]}
              hitSlop={8}
              activeOpacity={0.72}
              onPress={() => selectAppTab('room')}
            >
              <View style={[
                styles.lobbyRoomDot,
                !roomConnected ? styles.lobbyRoomDotOffline : voiceStatus === 'connected' ? styles.lobbyRoomDotVoice : styles.lobbyRoomDotIdle,
              ]} />
              <Text style={styles.lobbyRoomText} numberOfLines={1}>
                <Text style={styles.lobbyRoomCode}>房间 {roomState.id}</Text>
                {' · '}
                {roomState.members.length}人
                {!roomConnected ? ' · 重连中' : voiceStatus === 'connected' ? (
                  <Text style={styles.lobbyRoomVoiceText}> · 语音中</Text>
                ) : null}
              </Text>
              {roomState.hasPassword && <Lock size={11} color="#9296a2" />}
              <ChevronRight size={14} color="#8B8F9C" />
            </TouchableOpacity>
          ) : (
            <View style={styles.brandTitleGroup}>
              <Image 
                source={require('../../assets/icon.png')} 
                style={styles.brandLogo} 
                resizeMode="contain" 
              />
              <Text style={styles.lobbyBrandTitle}>异起看</Text>
            </View>
          )}
          {!selectingVideo && (
            <TouchableOpacity style={styles.lobbyHistoryBtn} hitSlop={8} activeOpacity={0.7}
              accessibilityRole="button" accessibilityLabel="观看历史" testID="首页历史记录按钮"
              onPress={() => { Keyboard.dismiss(); automaticUpdates.interaction(); setHistoryOrigin('home'); }}>
              <ClockCounterClockwise color="#FB923C" size={14.5} weight="bold" />
              <Text style={styles.lobbyHistoryText}>历史</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : null}

      <View 
        style={[
          styles.videoContainer, 
          videoFillsScreen && styles.fullscreenVideo,
        ]}
      >
        {currentUrl ? (
          <>
            <RoomWebView 
              ref={webviewRef}
              initialUrl={currentUrl} 
              siteEntryTrial={activeEntryTrial}
              onSiteEntryTrialResult={settleEntryTrial}
              pendingSiteSearch={pendingSiteSearch}
              onSiteSearchSubmitted={taskId => setPendingSiteSearch(current => current?.id === taskId ? null : current)}
              entryLoadingMessage={activeEntryTrial ? '正在连接访问线路' :
                siteRuleService.localRoomNavigation(currentUrl) ? '正在分配访问线路' : undefined}
              isFullscreen={isFullscreen}
              isLandscapeBrowse={isLandscapeBrowse}
              onExitLandscapeBrowse={handleExitLandscapeBrowse}
              canGoBack={browserCanGoBack}
              unreadChatCount={unreadCount}
              allowPictureInPicture={activeAppTab === 'watch' && !editingAddress && !quickChatVisible && !watchlistPicker && !selectingVideo && !confirmDialogConfig.visible && !forceUpdateInfo}
              onAndroidPictureInPicture={setAndroidPip}
              isHost={effectiveIsHost}
              isFollowingHost={isFollowingHost}
              voiceNeedsLogin={voiceNeedsLogin}
              onRequireVoiceLogin={openVoiceLoginPrompt}
              onShowToast={showToast}
              onBrowserNavigationBlocked={(reason) => {
                if (reason === 'arcade-exit') {
                  landscapeBrowseDismissedKeyRef.current = landscapeBrowsePageKey(currentUrl);
                  exitAllLandscape();
                  showToast('正在跟随房主，请让房主返回大厅或先取消跟随', { type: 'info' });
                  return;
                }
                setBrowserHint(hint => hint ?? 'link');
              }}
              onReturnHome={effectiveIsHost || canBrowseOwnPages ? handleHome : undefined}
              onToggleFullscreen={handleToggleFullscreen} 
              onNavigationStateChange={(canGoBack, canGoForward, navUrl, navTitle) => {
                if (isResettingUrlRef.current) return;
                if (selectingVideo && (useRoomStore.getState().roomState || socketService.hasRoomActivity())) return;
                browserCanGoBackRef.current = canGoBack;
                setBrowserCanGoBack(canGoBack);
                if (entryTrial && (completedEntryTrial.current.id !== entryTrial.id || !completedEntryTrial.current.ready)) return;
                if (navUrl && !navUrl.startsWith('about:blank')) {
                  if (siteRuleService.localRoomNavigation(navUrl)) return;
                  // Keep titles tied to their URL so a delayed callback or old
                  // history item cannot label the next movie incorrectly.
                  pageMetadataRef.current = { ...(pageMetadataRef.current.url === navUrl ? pageMetadataRef.current : {}), url: navUrl, title: resolvePlaybackHistoryTitle(navUrl, { url: navUrl, title: navTitle }, pageMetadataRef.current) };
                  void recordRecentVisitedSite({
                    url: navUrl,
                    title: navTitle,
                    icon: pageMetadataRef.current.url === navUrl ? pageMetadataRef.current.siteIcon : undefined,
                    excludeHost: appWebHost,
                  }).catch(() => {});
                  if (!isAddressFocused) setUrlInputValue(navUrl);
                  if (!roomId) {
                    setSoloUrl(navUrl);
                  } else if (isHost && siteRuleService.privatePlaybackPage(navUrl)) {
                    // Search stays local until the selected movie opens its public player.
                    return;
                  } else if (isHost) {
                    if (navUrl !== (activeLocalRoomPage ? roomUrl : currentUrl)) publishRoomPage(roomId, navUrl);
                    else if (activeLocalRoomPage && !pendingRoomPage.current) setLocalRoomPage(null);
                  } else if (!isHost && !isFollowingHost) {
                    setMemberCustomUrl(url => url ? navUrl : url);
                  }
                }
              }}
              onSiteIcon={(pageUrl, siteIcon) => {
                if (pageMetadataRef.current.url === pageUrl) {
                  pageMetadataRef.current = { ...pageMetadataRef.current, siteIcon };
                  void recordRecentVisitedSite({
                    url: pageUrl,
                    title: pageMetadataRef.current.title,
                    icon: siteIcon,
                    excludeHost: appWebHost,
                  }).catch(() => {});
                }
              }}
              onVideoStateChange={handleVideoStateChange}
              onPlayerPresentationChange={setPlayerPresentation}
              watchlistLaunch={watchlistLaunch}
              onWatchlistSample={handleWatchlistSample}
              onWatchlistResumed={launch => setWatchlistLaunch(current => current === launch ? null : current)}
            />
            <ResumePlaybackPill
              visible={showResumePill && effectiveIsHost && !videoFillsScreen && !selectingVideo}
              targetTime={targetResumeTime}
              progressPercent={targetResumePercent}
              onJump={() => handleJumpToResume(targetResumeTime)}
              onDismiss={() => setShowResumePill(false)}
            />
          </>
        ) : (
          <EmptyState 
            homeConfig={homeConfig}
            onRetryHomeConfig={homeConfig.retry}
            roomId={roomId}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            searchSources={searchSources}
            selectedSearchSourceId={activeSearchSource.id}
            onSelectSearchSource={handleSelectSearchSource}
            recentUrl={selectingVideo ? '' : recentUrl}
            clipboardUrl={clipboardUrl}
            onSearch={handleSearch}
            isInRoom={!!roomState}
            entryGuide={hideWatchCapsule ? null : homeGuide}
            capsuleVisible={!!(roomControls || homeEntryAction) && !hideWatchCapsule}
            onManageRoom={() => selectAppTab('room')}
            isHost={effectiveIsHost}
            isFollowingHost={isFollowingHost}
            onToggleFollowingHost={roomId && !isHost ? handleToggleFollowingHost : undefined}
            onBrowseUrl={canBrowseOwnPages ? (url) => {
              searchAttemptRef.current++;
              setActiveSearchSession(null);
              setPendingSiteSearch(null);
              openMemberPage(url);
            } : undefined}
              onOpenRoomPage={(id, url, source, rule) => {
                searchAttemptRef.current++;
                setActiveSearchSession(null);
                setPendingSiteSearch(null);
                openRoomPage(id, url, false, source === 'recommendation' ? rule : undefined);
              }}
            onSelectVideoUrl={selectingVideo ? openSelectionVideoUrl : undefined}
            lastPlayback={selectingVideo ? null : lastPlayback}
            onContinuePlayback={handleContinuePlayback}
            onDiscover={showDiscoveryEntry ? () => openDiscoveryPanel(false) : undefined}
          />
        )}
        {roomControls || homeEntryAction}
      </View>


          {!videoFillsScreen && !currentUrl && selectionBar}
          {!videoFillsScreen && (currentUrl || canBrowseOwnPages) && <View style={styles.watchDock} testID="观看底部工具区"
            onLayout={event => setWatchDockHeight(event.nativeEvent.layout.height)}>
            <BrowserToolbar
              currentUrl={currentUrl} urlInputValue={urlInputValue} setUrlInputValue={setUrlInputValue}
              onGoBack={() => { cancelWatchlistLaunch(); webviewRef.current?.goBack(); }}
              onGoForward={() => { cancelWatchlistLaunch(); webviewRef.current?.goForward(); }}
              onReload={retryHostVideo ?? (() => webviewRef.current?.reload())} onHome={handleHome}
              onSubmit={() => { Keyboard.dismiss(); setIsAddressFocused(false); handleUrlSubmit(); }}
              onFocusChange={setIsAddressFocused} isHost={effectiveIsHost}
              browseHint={browserHint} onAddressBlocked={() => setBrowserHint('address')}
              onRetryVideo={retryHostVideo}
              isFollowingHost={isFollowingHost} onToggleFollowing={handleToggleFollowingHost}
              searchSwitcher={!selectingVideo && !playerPresentation.hasVideo && activeSearchSession && (searchSources.length > 1 || (canOpenDiscovery && customSites.length === 0)) ? {
                query: activeSearchSession.query,
                sources: searchSources,
                activeSourceId: activeSearchSession.sourceId,
                onSelectSource: handleSwitchSearchSource,
                onOpenDiscover: canOpenDiscovery && customSites.length === 0
                  ? () => openDiscoveryPanel(true)
                  : undefined,
                onDismiss: () => setActiveSearchSession(null),
              } : null}
              pinSite={canPinCurrentSite ? {
                pinned: Boolean(pinnedCurrentSite),
                onPress: handleToggleBrowserPinSite,
              } : null}
              onLandscapeBrowse={currentUrl && !isLocalVideoUrl(currentUrl) && !selectingVideo ? handleEnterLandscapeBrowse : undefined}
              renderPlayback={selectionBar ? () => selectionBar : currentUrl && playerPresentation.hasVideo && playerPresentation.mode === 'page' ? () => (
                <CompactPlaybackControls title={displayPlaybackTitle} paused={videoState.paused} currentTime={videoState.currentTime} duration={videoState.duration}
                  mediaKey={`${roomState?.id || ''}|${currentUrl}|${roomState?.playback.media?.id || ''}`}
                  isHost={effectiveIsHost} expanded={!isPanelCollapsed}
                  bookmark={!selectingVideo && savedMedia && watchlistStatus === 'ready' ? { saved: isBookmarked, onPress: handleBookmark } : undefined}
                  onExpand={() => setIsPanelCollapsed(value => !value)}
                  onPlayPause={() => {
                    setWatchlistLaunch(null);
                    if (!effectiveIsHost && videoState.paused) { handleCatchUp(); return; }
                    webviewRef.current?.setPaused(!videoState.paused);
                  }}
                  onSeek={time => { if (effectiveIsHost) { setWatchlistLaunch(null); webviewRef.current?.seekTo(time); setShowResumePill(false); } }}
                  onFullscreen={() => handleToggleFullscreen(true)} />
              ) : undefined} />
          </View>}
        </>)}
        room={<>
          <RoomModule room={roomState} myUserId={myUserId} active={activeAppTab === 'room' && !isLandscapeLayout}
            messages={chatMessages} chatInput={chatInput} setChatInput={value => { setChatInput(value); setChatSendError(null); }}
            onSend={handleSendChat} sendError={chatSendError} onMessagesRead={markMessagesRead} onSelectionBackChange={registerChatSelectionBack}
            onLeaveRoom={handleExitRoom}
            voiceNeedsLogin={voiceNeedsLogin} onRequireVoiceLogin={openVoiceLoginPrompt}
            onOpenRoomWatchlist={() => {
              void refreshPartnerWatchlist().catch(() => {});
              setRoomWatchlistSendOpen(true);
            }}
            onOpenWatchlistCard={card => setRoomWatchlistViewer(card)}
            onPlayWantItem={item => handlePlayShowcaseItem(item)}
            entryRequest={roomEntryRequest} onEntryFormClose={() => setRoomEntryRequest(undefined)}
            inviteGuide={inviteGuide('邀请')} onInviteCopied={finishInvite} />
        </>}
        profile={hasVisitedProfile ? <>
          <View style={{ flex: 1 }}>
            <View style={[StyleSheet.absoluteFill, (isHistoryVisible || watchlistPage) && { opacity: 0 }]} pointerEvents={isHistoryVisible || watchlistPage ? 'none' : 'auto'}
              accessibilityElementsHidden={isHistoryVisible || !!watchlistPage} importantForAccessibility={isHistoryVisible || watchlistPage ? 'no-hide-descendants' : 'auto'}>
              <ProfileModal embedded visible active={activeAppTab === 'profile' && !isHistoryVisible && !watchlistPage} onBackHandlerChange={registerProfileBackHandler}
                onClose={() => {}} onOpenHistory={() => setHistoryOrigin('profile')} onOpenWatchlists={() => openWatchlists()} onForceUpdate={info => setForceUpdateInfo(info)}
                vipTarget={vipTarget} vipResumeRoom={vipResumeRoomState} onClearVipResumeRoom={clearVipResumeRoom} onDismissVipInvite={dismissVipInvite} onVipPaid={handleVipPaid}
                onOpenGiftSheet={next => setVipGiftSheet(next)}
                onExitRoomForAccount={performExitRoom}
                onRejoinRoom={async (targetRoomId, targetPassword) => {
                  socketService.joinRoom(await getRoomEntryName(), targetRoomId, targetPassword, 'manual');
                  selectAppTab('room');
                }}
                onJoinVipInvite={async () => {
                  const invite = vipTarget?.invite;
                  if (invite?.roomId) socketService.joinRoom(await getRoomEntryName(), invite.roomId, invite.password, 'deep_link');
                }}
                onCreateInviteRoom={() => {
                  selectAppTab('room');
                  openRoomForm('create');
                }} />
            </View>
            {isHistoryVisible && <PlaybackHistoryPanel active={activeAppTab === 'profile'} onBack={() => setHistoryOrigin(null)} onPlay={handlePlayHistoryItem} />}
            {watchlistPage && !watchlistPage.fromHome && watchlistPanel}
          </View>
        </> : null}
      />
      </KeyboardAvoidingView>
      <AppActionSheet visible={voiceLoginPromptOpen && !androidPip} tone="accent" onClose={() => setVoiceLoginPromptOpen(false)}
        heading="登录后开启高清语音"
        description="登录后可使用自建高清语音连麦，更清晰不掉线。同房只要有 1 人登录，另一方即可直接接听。">
        <AppButton tone="accent" label="前往登录" icon={LogIn} testID="voice-login-confirm" onPress={goToVoiceLogin} />
        <AppButton tone="quiet" label="暂不登录" onPress={() => setVoiceLoginPromptOpen(false)} />
      </AppActionSheet>
      <VipLimitSheet
        mode={!androidPip ? vipPrompt : null}
        vipStatus={vipStatus}
        onClose={() => setVipPrompt(null)}
        onOpenVip={openVipCenter}
        onOpenInvite={openInviteCenter}
      />
      <AppActionSheet visible={roomChoicesOpen && hasHomeEntry} heading="一起看" tone="accent" closeTestID="home-room-entry-close"
        onClose={() => setRoomChoicesOpen(false)} onDismiss={() => {
          const mode = entryAfterDismiss.current;
          entryAfterDismiss.current = undefined;
          if (mode) openRoomForm(mode);
        }}>
        <AppActionRow title="创建房间" description="建好后，把邀请发给好友" icon={PlusCircle} trailingIcon={ChevronRight} tone="accentPrimary"
          testID="home-create-room" onPress={() => chooseRoomAction('create')} />
        <AppActionRow title="加入房间" description="输入房间号，或粘贴好友的邀请" icon={LogIn} trailingIcon={ChevronRight} tone="accent"
          testID="home-join-room" onPress={() => chooseRoomAction('join')} />
        {vipStatus?.canEnterInviteCode && (
          <AppActionRow title="填写好友邀请码" description={`新好友登录后，双方各得 ${formatInviteReward(vipStatus?.inviteRewardDays)}`} icon={Ticket} trailingIcon={ChevronRight} tone="accent"
            testID="home-enter-invite-code" onPress={() => {
              setRoomChoicesOpen(false);
              setVipGiftSheet({ mode: 'enter-code' });
            }} />
        )}
      </AppActionSheet>
      <VipInviteGiftSheet
        state={vipGiftSheet}
        onClose={() => setVipGiftSheet(null)}
        onJoinRoom={(targetRoomId, targetPwd) => {
          void getRoomEntryName().then(name => {
            selectAppTab('watch');
            socketService.joinRoom(name, targetRoomId, targetPwd, 'deep_link');
          });
        }}
      />
      {!videoFillsScreen && !editingAddress && !selectionBar && <View style={styles.tabDock} accessibilityElementsHidden={quickChatVisible}
        importantForAccessibility={quickChatVisible ? 'no-hide-descendants' : 'auto'}>
        <AppTabBar activeTab={activeAppTab} onChange={selectAppTab} unreadCount={unreadCount} hasWatchUpdate={hasWatchUpdate} hasProfileUpdate={hasPartnerInvite} />
      </View>}
      {/* Keep the sheet mounted so iOS can finish dismissing its input modal. */}
      {roomState && <View style={[styles.quickChatOverlay, !quickChatVisible && styles.quickChatHidden]}
        pointerEvents={quickChatVisible ? 'auto' : 'none'} accessibilityViewIsModal={quickChatVisible}
        accessibilityElementsHidden={!quickChatVisible} importantForAccessibility={quickChatVisible ? 'auto' : 'no-hide-descendants'}>
        <View style={styles.quickChatBackdrop}>
          <TouchableOpacity style={StyleSheet.absoluteFill} accessibilityLabel="关闭快捷聊天" onPress={() => setIsQuickChatOpen(false)} />
          <SafeAreaView style={styles.quickChatSheet} edges={['bottom']}>
            <View style={styles.quickChatHeader}><Text style={styles.quickChatTitle}>房间聊天</Text><TouchableOpacity style={styles.quickChatClose} accessibilityLabel="收起快捷聊天" onPress={() => setIsQuickChatOpen(false)}><Text style={styles.quickChatLink}>收起</Text></TouchableOpacity></View>
            <ChatPanel key={JSON.stringify([roomId, roomState.instanceId])} roomId={roomId} members={roomState.members} messages={chatMessages}
              chatInput={chatInput} setChatInput={value => { setChatInput(value); setChatSendError(null); }}
              onSend={handleSendChat} onSent={() => setIsQuickChatOpen(false)} sendError={chatSendError} isActive={quickChatVisible}
              onReadMessages={markMessagesRead} onSelectionBackChange={registerChatSelectionBack}
              isHost={isHost}
              onOpenRoomWatchlist={() => {
                setIsQuickChatOpen(false);
                void refreshPartnerWatchlist().catch(() => {});
                setRoomWatchlistSendOpen(true);
              }}
              onOpenWatchlistCard={card => {
                setIsQuickChatOpen(false);
                setRoomWatchlistViewer(card);
              }}
              onPlayWantItem={item => handlePlayShowcaseItem(item)}
              enableMemory memoryTitle={roomState.playback?.media?.title || roomState.playback?.pageTitle || undefined} />
          </SafeAreaView>
        </View>
      </View>}

      <WatchlistPicker
        target={watchlistPicker?.location ?? null}
        title={watchlistPicker?.title}
        hasPartner={hasPartner}
        partnerNickname={partnerNickname}
        pinSite={canPinCurrentSite ? {
          domain: currentSiteDomain,
          pinned: Boolean(pinnedCurrentSite),
          onPress: () => {
            setWatchlistPicker(null);
            if (pinnedCurrentSite) {
              haptics.impact('light');
              void removeCustomSite(pinnedCurrentSite.id).then(removed => {
                if (removed) showToast(`已从首页移除「${pinnedCurrentSite.name}」`, { type: 'info' });
              });
            } else {
              void pinCurrentSiteToHome();
            }
          },
        } : null}
        onClose={() => setWatchlistPicker(null)}
        onSelectPartner={() => {
          if (!watchlistPicker) return;
          const sample = watchlistPicker;
          setWatchlistPicker(null);
          void storePartnerBookmark(sample);
        }}
        onRemovePartner={() => {
          const target = watchlistPicker?.location;
          if (!target) return;
          setWatchlistPicker(null);
          void removeFromPartnerWatchlist({ url: target.url, contentId: target.contentId })
            .then(() => showToast('已从双人片单移出'))
            .catch(() => showToast('移出失败，请重试', { type: 'info' }));
        }}
        onSelect={list => {
          if (!watchlistPicker) return;
          setWatchlistPicker(null);
          void storeBookmark(watchlistPicker, list.id);
        }}
        onRemove={list => {
          const target = watchlistPicker?.location;
          const item = target && list.items.find(entry => sameWatchlistMedia(entry, target) || isWatchlistLinkForMedia(entry, target));
          if (!item) return;
          setWatchlistPicker(null);
          void removeWatchlistItem(list.id, item.id).then(() => showToast('已移出片单')).catch(() => showToast('移出失败，请重试', { type: 'info' }));
        }}
      />

      <CustomSiteQuickActionsSheet
        site={pinnedSiteMenu ? {
          key: canonicalCompareUrl(pinnedSiteMenu.url),
          kind: 'custom',
          name: pinnedSiteMenu.name,
          url: pinnedSiteMenu.url,
          color: pinnedSiteMenu.color,
          icon: pinnedSiteMenu.icon,
          custom: pinnedSiteMenu,
        } : null}
        isFirst={Boolean(
          pinnedSiteMenu &&
            unifiedHomeSites[0]?.key === canonicalCompareUrl(pinnedSiteMenu.url),
        )}
        onClose={() => setPinnedSiteMenu(null)}
        onPinTop={site => {
          haptics.selection();
          void moveHomeSite(
            site.key,
            'top',
            unifiedHomeSites.map(item => item.key),
          ).then(moved => {
            if (moved) showToast(`已将「${site.name}」置顶`, { type: 'info' });
          });
        }}
        onEdit={site => {
          if (site.custom) setEditingPinnedSite(site.custom);
        }}
        onRemove={site => {
          if (!site.custom) return;
          haptics.impact('light');
          void removeCustomSite(site.custom.id, {
            hideIfDefaultKeys: homeConfig.recommendSites.map(item => item.url),
          }).then(removed => {
            if (removed) showToast(`已从首页移除「${site.name}」`, { type: 'info' });
          });
        }}
      />
      <CustomSiteEditorSheet
        visible={Boolean(editingPinnedSite)}
        editingSite={editingPinnedSite ? ({
          key: canonicalCompareUrl(editingPinnedSite.url),
          kind: 'custom',
          name: editingPinnedSite.name,
          url: editingPinnedSite.url,
          color: editingPinnedSite.color,
          icon: editingPinnedSite.icon,
          custom: editingPinnedSite,
        } satisfies ManageableHomeSite) : null}
        existingUrls={customSites.map(site => site.url)}
        excludeHost={appWebHost}
        onClose={() => setEditingPinnedSite(null)}
        onSaved={saved => showToast(`已更新「${saved.name}」`, { type: 'info' })}
      />

      <RoomWatchlistSendSheet
        visible={roomWatchlistSendOpen && Boolean(roomId)}
        hasPartner={hasPartner}
        partnerNickname={partnerNickname}
        sharedItems={partnerWatchlist.items}
        personalLists={watchlistData.lists}
        sending={roomWatchlistSending}
        onSend={payload => void handleShowcaseWatchlistToRoom(payload)}
        onManageList={targetListId => openWatchlists(targetListId)}
        onClose={() => setRoomWatchlistSendOpen(false)}
      />

      <RoomWatchlistViewerSheet
        data={roomWatchlistViewer}
        isHost={isHost}
        hasPartner={hasPartner}
        onPlay={item => handlePlayShowcaseItem(item)}
        onWant={handleWantWatchlistItem}
        onAddToShared={async item => {
          try {
            const res = await addToPartnerWatchlist({
              url: item.url,
              episodeUrl: item.episodeUrl,
              episode: item.episode,
              contentId: item.contentId,
              title: item.title,
            });
            showToast(res.added ? `已加入双人片单，${partnerNickname}打开就能看到` : '已在双人片单中');
          } catch (cause) {
            showToast(cause instanceof Error ? cause.message : '加入双人片单失败，请重试', { type: 'info' });
          }
        }}
        onClose={() => setRoomWatchlistViewer(null)}
      />

      <RoomWatchlistBanner
        banner={roomId ? roomWatchlistBanner : null}
        topOffset={videoFillsScreen ? 12 : 56}
        onAction={banner => {
          setRoomWatchlistBanner(null);
          if (banner.kind === 'showcase') setRoomWatchlistViewer(banner.viewer);
          else handlePlayShowcaseItem(banner.item);
        }}
        onDismiss={() => setRoomWatchlistBanner(null)}
      />

      <ConfirmDialog
        visible={confirmDialogConfig.visible}
        title={confirmDialogConfig.title}
        message={confirmDialogConfig.message}
        confirmText={confirmDialogConfig.confirmText}
        cancelText={confirmDialogConfig.cancelText}
        type={confirmDialogConfig.type}
        icon={confirmDialogConfig.icon}
        onConfirm={() => { void Promise.resolve().then(() => confirmDialogConfig.onConfirm()).catch(error => socketService.reportConnectionError(error)); }}
        onCancel={() => {
          confirmDialogConfig.onCancel?.();
          setConfirmDialogConfig((prev) => ({ ...prev, visible: false }));
        }}
      />
      {/* 全局跨 Tab（房间 / 观看 / 我的 / 全屏）顶部语音邀请轻浮条 */}
      <VoiceInviteBanner myUserId={myUserId} compactTop={videoFillsScreen} />
    </SafeAreaView>
    </ChatComposerHost>
    </View>
    </>
  );
}

const styles = StyleSheet.create({
  moduleContent: { flex: 1 },
  tabDock: { flexShrink: 0 },
  watchDock: { backgroundColor: APP_BACKGROUND, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.08)' },
  quickChatOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 30 },
  quickChatHidden: { opacity: 0 },
  quickChatBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  quickChatSheet: { height: '58%', backgroundColor: APP_BACKGROUND, borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: 'hidden' },
  quickChatHeader: { height: 56, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  quickChatTitle: { color: '#e5e7eb', fontSize: 16, fontWeight: '500' },
  quickChatClose: { minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  quickChatLink: { color: '#fb923c', fontSize: 13 },
  container: {
    flex: 1,
    backgroundColor: APP_BACKGROUND,
  },
  fullscreenContainer: { backgroundColor: '#000' },
  safeArea: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  lobbyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    minHeight: 52,
    paddingVertical: 3,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.05)',
    backgroundColor: APP_BACKGROUND,
  },
  brandTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandLogo: {
    width: 22,
    height: 22,
    borderRadius: 5,
    marginRight: 7,
  },
  lobbyBrandTitle: {
    color: '#fff',
    fontSize: 15,
    fontWeight: 'bold',
    letterSpacing: 0.3,
  },
  lobbyRoomPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
    minWidth: 0,
    maxWidth: '74%',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  lobbyRoomPillVoice: {
    borderColor: 'rgba(74, 222, 128, 0.32)',
  },
  lobbyRoomDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    flexShrink: 0,
  },
  lobbyRoomDotIdle: {
    backgroundColor: APP_ACCENT,
  },
  lobbyRoomDotVoice: {
    backgroundColor: '#4ade80',
  },
  lobbyRoomDotOffline: {
    backgroundColor: '#71717a',
  },
  lobbyRoomText: {
    color: '#b4b8c4',
    fontSize: 12,
    flexShrink: 1,
  },
  lobbyRoomCode: {
    color: '#f4f4f5',
    fontWeight: '600',
  },
  lobbyRoomVoiceText: {
    color: '#4ade80',
    fontWeight: '600',
  },
  lobbyHistoryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  lobbyHistoryText: {
    color: '#d4d6de',
    fontSize: 12,
    fontWeight: '600',
  },
  lobbyContent: {
    flex: 1,
  },
  videoContainer: {
    flex: 1,
    minHeight: 250,
    backgroundColor: 'transparent',
  },
  fullscreenVideo: {
    flex: 1,
    minHeight: 0,
    height: '100%',
  },
  toastContainer: {
    position: 'absolute',
    top: 54,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    maxWidth: '94%',
    backgroundColor: 'rgba(22, 23, 31, 0.98)',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 22,
    borderWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.35)',
    borderBottomColor: 'rgba(0, 0, 0, 0.50)',
    borderLeftColor: 'rgba(255, 255, 255, 0.12)',
    borderRightColor: 'rgba(255, 255, 255, 0.12)',
    zIndex: 9999,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.6,
    shadowRadius: 14,
    elevation: 10,
  },
  toastBody: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  bookmarkToastBody: { flex: 1, minWidth: 125 },
  bookmarkToast: { top: undefined, left: 14, right: 14, maxWidth: undefined, alignSelf: 'stretch', gap: 4,
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.watchControls.edge, borderBottomColor: colors.watchControls.edge,
    borderLeftColor: colors.watchControls.edge, borderRightColor: colors.watchControls.edge,
    backgroundColor: colors.watchControls.surface, justifyContent: 'flex-start',
    shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.24, shadowRadius: 8, elevation: 5 },
  bookmarkToastMark: { backgroundColor: colors.watchControls.accentSurface, height: 30, width: 30, borderRadius: 9,
    justifyContent: 'center', alignItems: 'center' },
  toastText: {
    flexShrink: 1,
    color: '#F3F4F6',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'left',
  },
  toastAction: { minHeight: 44, minWidth: 44, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  toastActions: { marginLeft: 'auto', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end',
    alignItems: 'center', gap: 2 },
  toastPrimary: { borderRadius: 11, backgroundColor: colors.watchControls.accentSurface, paddingHorizontal: 10 },
  toastActionText: { color: colors.watchControls.secondary, fontSize: 13, fontWeight: '600' },
  toastPrimaryText: { color: APP_ACCENT, fontWeight: '700' },
});

export default function RoomScreen(props: Props) {
  return (
    <>
      <RoomScreenContent {...props} />
      <SafetySheet />
    </>
  );
}
