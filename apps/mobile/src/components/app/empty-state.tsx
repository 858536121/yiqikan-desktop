import AsyncStorage from '@react-native-async-storage/async-storage';
import { getRoomEntryName } from '../../services/account-auth';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, StyleSheet, View, Text, TouchableOpacity, TextInput, ScrollView, Platform, Linking } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient as NativeLinearGradient } from 'expo-linear-gradient';
import { Clipboard as ClipboardIcon, Film, ArrowRight, ArrowUpRight, Bookmark, ChevronRight, Clock, Gamepad2, Play, Plus, SlidersHorizontal, X } from 'lucide-react-native';
import { SquaresFour } from 'phosphor-react-native/src/icons/SquaresFour';
import { GlobeSimple } from 'phosphor-react-native/src/icons/GlobeSimple';
import Svg, { Defs, RadialGradient, Stop, Rect } from 'react-native-svg';
import { resolveWebUrl } from '../../services/environment';
import { socketService } from '../../services/socket';
import { mobileTelemetry } from '../../services/telemetry';
import { haptics } from '../../services/haptics';
import type { SiteSearchSource, TelemetryEntrySource } from '@yiqikan/shared';
import type { CardEntryRule } from '@yiqikan/shared/site-entry';
import { useRoomStore } from '../../store/useRoomStore';
import { formatTime } from '../../utils/time';
import { watchlistUrl } from '../../utils/watchlist-media';
import { PlaybackHistoryItem } from '../../services/playback-history';
import { WATCH_CAPSULE_BOTTOM_INSET, WATCH_CAPSULE_HEIGHT } from './watch-session-controls';
import { APP_ACCENT, APP_BACKGROUND, appControlColors } from '../../theme/colors';
import type { HomeConfigSnapshot, RecommendSite } from '../../services/home-config-client';
import {
  LOCAL_VIDEO_SITE_URL,
  MAX_CUSTOM_SITES,
  buildUnifiedHomeSites,
  canonicalCompareUrl,
  extractSiteDomain,
  hideDefaultSite,
  isLocalVideoUrl,
  loadCustomSites,
  moveHomeSite,
  removeCustomSite,
  restoreHiddenDefaultSites,
  useCustomSites,
} from '../../services/custom-sites';
import { findCachedLocalSiteIcon, useResolvedSiteIcon } from '../../services/site-icon-resolver';
import { AppActionRow } from './app-ui';
import {
  CustomSiteEditorSheet,
  CustomSiteManageSheet,
  CustomSiteQuickActionsSheet,
  type ManageableHomeSite,
} from './custom-site-sheets';
import { PartnerWatchBanner } from './partner-stage';
export { DEFAULT_POPULAR_SITES } from '../../services/home-config-client';

const HOME_CONTENT_PADDING = 24;
const DISMISSED_RESUME_STORAGE_KEY = '@yiqikan_dismissed_resume_key_v1';

interface EmptyStateProps {
  roomId: string;
  searchQuery: string;
  setSearchQuery: (val: string) => void;
  searchSources?: SiteSearchSource[];
  selectedSearchSourceId?: string;
  onSelectSearchSource?: (sourceId: string) => void;
  recentUrl: string;
  clipboardUrl?: string | null;
  onSearch: () => void;
  isInRoom: boolean;
  entryGuide?: React.ReactNode;
  capsuleVisible?: boolean;
  onManageRoom: () => void;
  isHost?: boolean;
  isFollowingHost?: boolean;
  onToggleFollowingHost?: () => void;
  onBrowseUrl?: (url: string) => void;
  onOpenRoomPage: (roomId: string, url: string, source: TelemetryEntrySource, rule?: CardEntryRule) => void;
  onSelectVideoUrl?: (url: string) => void;
  lastPlayback?: PlaybackHistoryItem | null;
  onContinuePlayback?: (item: PlaybackHistoryItem) => void;
  onDiscover?: () => void;
  watchlistShortcut?: { title: string; count: number; onOpen: () => void; onShare: () => void };
  homeConfig: HomeConfigSnapshot & { resolveEntryRule?: (url: string) => Promise<CardEntryRule | undefined> };
  onRetryHomeConfig: () => void;
}


function isArcadeHubUrl(urlStr: string): boolean {
  try {
    const formatted = urlStr.startsWith('http') ? urlStr : `https://${urlStr}`;
    const parsed = new URL(formatted);
    const path = parsed.pathname.replace(/\/+$/, '');
    return path === '/apps' || path === '/apps/index.html';
  } catch {
    return false;
  }
}

function getDomainFromUrl(urlStr: string): string {
  try {
    if (urlStr.startsWith('yiqikan://') || urlStr.startsWith('local://')) {
      return '本地放映';
    }
    const formatted = urlStr.startsWith('http') ? urlStr : `https://${urlStr}`;
    const urlObj = new URL(formatted);
    return urlObj.hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function RecommendSiteCard({
  site,
  locked,
  loading = false,
  fullWidth = false,
  iconOverride,
  onPress,
  onLongPress,
}: {
  site: RecommendSite;
  locked: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  iconOverride?: string;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const domain = getDomainFromUrl(site.url);
  const { iconUri, handleIconError } = useResolvedSiteIcon(site.url, iconOverride);

  // 提取首字符（自动过滤开头的括号与空格，如 '【首推】Libvio' -> '首', 'Libvio' -> 'L'）
  const cleanName = (site.name || site.tag || '影').replace(/^[【\[\(（\s]+/, '');
  const firstChar = (cleanName.charAt(0) || '影').toUpperCase();

  // 净化 Tag 文字：去除全角/半角方括号与圆括号（如 'Lib【首推】' -> 'Lib首推'，'【首推】' -> '首推'）
  // 杜绝思源黑体（Android）在西文与全角括号拼接处自带的左侧大空白，并避免多余括号导致换行截断
  const displayTag = (site.tag || '').replace(/[【】\[\]（）\(\)]/g, '').trim();

  const siteColor = site.color || '#F97316';
  const glowId = `cardGlow_${cleanName.replace(/[^a-zA-Z0-9]/g, '_')}`;

  return (
    <TouchableOpacity
      testID={`推荐站点-${site.name}`}
      accessibilityLabel={`常用站点-${site.name}`}
      accessibilityHint={onLongPress ? '点击打开，长按编辑或排序' : undefined}
      style={[
        styles.quickNavCard,
        locked && styles.quickNavCardDisabled,
      ]}
      disabled={loading}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={360}
      activeOpacity={locked ? 0.85 : 0.72}
    >
      {/* 卡片右上角极细腻的主题色柔光晕（真正径向渐变，零硬边缘） */}
      <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <RadialGradient id={glowId} cx="95%" cy="5%" rx="75%" ry="75%">
            <Stop offset="0%" stopColor={siteColor} stopOpacity="0.2" />
            <Stop offset="45%" stopColor={siteColor} stopOpacity="0.06" />
            <Stop offset="100%" stopColor={siteColor} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${glowId})`} rx="16" />
      </Svg>

      {/* 站点 Logo 容器：毛玻璃渐变微发光底座 */}
      <View 
        style={[
          styles.quickNavBadge, 
          { 
            backgroundColor: `${siteColor}20`,
            borderColor: Platform.OS === 'android' ? `${siteColor}40` : undefined,
            borderTopColor: Platform.OS !== 'android' ? `${siteColor}60` : undefined,
            borderBottomColor: Platform.OS !== 'android' ? `${siteColor}25` : undefined,
            borderLeftColor: Platform.OS !== 'android' ? `${siteColor}40` : undefined,
            borderRightColor: Platform.OS !== 'android' ? `${siteColor}40` : undefined,
            shadowColor: siteColor,
          }
        ]}
      >
        {iconUri ? (
          <ExpoImage
            source={{ uri: iconUri }}
            style={styles.faviconImage}
            contentFit="contain"
            cachePolicy="memory-disk"
            transition={150}
            onError={handleIconError}
          />
        ) : (
          <Text style={[styles.fallbackChar, { color: siteColor }]}>
            {firstChar}
          </Text>
        )}
      </View>

      {/* 站点详情：标题与自适应长 Tag 徽章 */}
      <View style={styles.siteInfoContainer}>
        <View style={styles.siteTitleRow}>
          <Text style={styles.quickNavName} numberOfLines={1}>
            {site.name}
          </Text>
        </View>
        
        <View style={styles.siteSubRow}>
          {displayTag ? (
            <View 
              style={[
                styles.tagBadge, 
                { 
                  backgroundColor: `${siteColor}18`,
                  borderColor: `${siteColor}35`,
                }
              ]}
            >
              <Text 
                style={[styles.tagBadgeText, { color: siteColor }]} 
                numberOfLines={1}
              >
                {displayTag}
              </Text>
            </View>
          ) : domain ? (
            <Text style={styles.domainText} numberOfLines={1}>
              {domain}
            </Text>
          ) : null}
          {fullWidth && displayTag && !!domain && (
            <Text style={styles.fullWidthDesc} numberOfLines={1}>
              {domain}
            </Text>
          )}
        </View>
      </View>

      {loading ? (
        <ActivityIndicator size="small" color={siteColor} style={styles.cardArrow} />
      ) : (
        <ArrowUpRight size={13} color="rgba(255, 255, 255, 0.22)" style={styles.cardArrow} />
      )}
    </TouchableOpacity>
  );
}

function AddCustomSiteCard({ onPress, hint = '一键直达常看站点' }: { onPress: () => void; hint?: string }) {
  return (
    <TouchableOpacity
      testID="home-add-custom-site"
      accessibilityRole="button"
      accessibilityLabel="添加常用网站"
      accessibilityHint="将常看的网站添加到首页"
      style={styles.addSiteCard}
      onPress={onPress}
      activeOpacity={0.74}
    >
      <View style={styles.addSiteBadge}>
        <Plus size={18} color="#FB923C" strokeWidth={2.3} />
      </View>
      <View style={styles.siteInfoContainer}>
        <Text style={styles.addSiteTitle} numberOfLines={1}>添加常用网站</Text>
        <Text style={styles.addSiteHint} numberOfLines={1}>{hint}</Text>
      </View>
    </TouchableOpacity>
  );
}


export function EmptyState({
  roomId,
  searchQuery,
  setSearchQuery,
  searchSources,
  selectedSearchSourceId,
  onSelectSearchSource,
  recentUrl,
  clipboardUrl,
  onSearch,
  isInRoom,
  entryGuide,
  capsuleVisible,
  onManageRoom,
  isHost = true,
  isFollowingHost = true,
  onToggleFollowingHost,
  onBrowseUrl,
  onOpenRoomPage,
  onSelectVideoUrl,
  lastPlayback,
  onContinuePlayback,
  onDiscover,
  watchlistShortcut,
  homeConfig,
  onRetryHomeConfig,
}: EmptyStateProps) {
  const navigationAttempt = useRef(0);
  const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);
  const [searchFocused, setSearchFocused] = useState(false);
  const searchInputRef = useRef<TextInput>(null);
  const submitSearch = () => {
    searchInputRef.current?.blur();
    Keyboard.dismiss();
    onSearch();
  };
  useEffect(() => () => {
    navigationAttempt.current++;
    if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
  }, []);
  const [dismissedClipboardUrl, setDismissedClipboardUrl] = useState<string | null>(null);
  const [dismissedResumeKey, setDismissedResumeKey] = useState<string | null>(null);
  const [editorVisible, setEditorVisible] = useState(false);
  const [editingCustomSite, setEditingCustomSite] = useState<ManageableHomeSite | null>(null);
  const [manageVisible, setManageVisible] = useState(false);
  const [quickActionSite, setQuickActionSite] = useState<ManageableHomeSite | null>(null);
  const customSitesData = useCustomSites(state => state.data);
  const recentSites = useCustomSites(state => state.recentSites);
  useEffect(() => {
    void loadCustomSites();
    let active = true;
    void AsyncStorage.getItem?.(DISMISSED_RESUME_STORAGE_KEY)
      ?.then(saved => { if (active && saved) setDismissedResumeKey(saved); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const isLobby = !onSelectVideoUrl;
  const isHome = isLobby && !isInRoom;
  const isMemberInRoom = isLobby && isInRoom && !isHost;
  const resumePlayback = isHome && (!lastPlayback || lastPlayback.isFinished || lastPlayback.currentTime < 10) ? null : lastPlayback;
  const resumeUrl = isHome ? '' : recentUrl;
  const resumeKey = resumePlayback
    ? `playback:${resumePlayback.url}|${resumePlayback.updatedAt}`
    : resumeUrl
      ? `url:${resumeUrl}`
      : null;
  const showResumeCapsule = Boolean(resumeKey && dismissedResumeKey !== resumeKey);
  const dismissResumeCard = () => {
    if (!resumeKey) return;
    haptics.selection();
    setDismissedResumeKey(resumeKey);
    void AsyncStorage.setItem?.(DISMISSED_RESUME_STORAGE_KEY, resumeKey)?.catch(() => {});
  };
  const customSites = customSitesData.sites;
  const hiddenDefaultUrls = customSitesData.hiddenDefaultUrls ?? [];
  const siteOrder = customSitesData.siteOrder ?? [];
  const showLocalVideoCard = customSitesData.showLocalVideo && !onSelectVideoUrl;

  const remoteDefaultSites = useMemo(
    () =>
      (onSelectVideoUrl
        ? homeConfig.recommendSites.filter(site => watchlistUrl(site.url))
        : homeConfig.recommendSites
      )
        .filter(site => !isArcadeHubUrl(site.url))
        .filter(site => !isLocalVideoUrl(site.url)),
    [homeConfig.recommendSites, onSelectVideoUrl],
  );

  const remoteDefaultKeys = useMemo(
    () => remoteDefaultSites.map(site => canonicalCompareUrl(site.url)),
    [remoteDefaultSites],
  );

  const unifiedSites = useMemo(
    () =>
      buildUnifiedHomeSites({
        customSites,
        defaultSites: remoteDefaultSites,
        hiddenDefaultUrls,
        siteOrder,
        showLocalVideo: showLocalVideoCard,
      }),
    [customSites, remoteDefaultSites, hiddenDefaultUrls, siteOrder, showLocalVideoCard],
  );

  const hiddenDefaultCount = useMemo(() => {
    if (hiddenDefaultUrls.length === 0) return 0;
    const hiddenSet = new Set(hiddenDefaultUrls.map(k => canonicalCompareUrl(k)));
    const customKeySet = new Set(customSites.map(s => canonicalCompareUrl(s.url)));
    let count = 0;
    const seen = new Set<string>();
    for (const key of remoteDefaultKeys) {
      if (seen.has(key)) continue;
      seen.add(key);
      if (hiddenSet.has(key) && !customKeySet.has(key)) count += 1;
    }
    return count;
  }, [customSites, hiddenDefaultUrls, remoteDefaultKeys]);

  const visibleSiteKeys = useMemo(
    () => unifiedSites.map(item => item.key),
    [unifiedSites],
  );

  type HomeSiteEntry =
    | { kind: 'site'; item: (typeof unifiedSites)[number]; site: RecommendSite }
    | { kind: 'add' };

  const canAddCustomSite = !onSelectVideoUrl && customSites.length < MAX_CUSTOM_SITES;
  const totalVisibleSites = unifiedSites.length;
  const showHeaderAddAction = canAddCustomSite && totalVisibleSites >= 4;
  const showGridAddCard = canAddCustomSite && totalVisibleSites < 4;
  const showHeaderManageAction = !onSelectVideoUrl && (totalVisibleSites > 0 || hiddenDefaultCount > 0);
  const emphasizeDiscoveryCard = Boolean(
    onDiscover && !onSelectVideoUrl && customSites.length === 0 && remoteDefaultSites.length <= 1,
  );

  const siteGridEntries = useMemo<HomeSiteEntry[]>(() => {
    const entries: HomeSiteEntry[] = unifiedSites.map(item => ({
      kind: 'site',
      item,
      site: item.kind === 'default' && item.defaultSite
        ? item.defaultSite
        : {
            name: item.name,
            url: item.url,
            color: item.color,
            tag: item.tag,
            ...(item.defaultSite?.entryRule ? { entryRule: item.defaultSite.entryRule } : {}),
          },
    }));
    if (showGridAddCard) {
      entries.push({ kind: 'add' });
    }
    return entries;
  }, [unifiedSites, showGridAddCard]);

  const existingSiteUrls = useMemo(
    () => unifiedSites.map(item => item.url),
    [unifiedSites],
  );

  const handleMoveHomeSite = (target: ManageableHomeSite, direction: 'up' | 'down' | 'top') => {
    void moveHomeSite(target.key, direction, visibleSiteKeys).then(moved => {
      if (moved && direction === 'top') {
        useRoomStore.getState().showToast(`已将「${target.name}」置顶`);
      }
    });
  };

  const handleRemoveHomeSite = (target: ManageableHomeSite) => {
    if (target.custom) {
      void removeCustomSite(target.custom.id, { hideIfDefaultKeys: remoteDefaultKeys }).then(removed => {
        if (removed) useRoomStore.getState().showToast(`已移除「${target.name}」`);
      });
      return;
    }
    void hideDefaultSite(target.url).then(removed => {
      if (removed) useRoomStore.getState().showToast(`已移除「${target.name}」`);
    });
  };

  const handleRestoreDefaultSites = () => {
    void restoreHiddenDefaultSites().then(restored => {
      if (restored > 0) useRoomStore.getState().showToast('已恢复默认站点');
    });
  };
  const appWebHost = useMemo(() => extractSiteDomain(resolveWebUrl()), []);
  const arcadeHubUrl = `${resolveWebUrl().replace(/\/+$/, '')}/apps/index.html`;

  const clearPendingUrl = () => {
    if (pendingTimerRef.current) {
      clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }
    setPendingUrl(null);
  };

  const notifyFollowLocked = () => {
    useRoomStore.getState().showToast(
      onToggleFollowingHost
        ? '当前跟随房主，点上方「自己找片」可独立找源'
        : '当前跟随房主观影，正在等待房主选片',
    );
  };

  const handleNavigateUrl = async (url: string, source: TelemetryEntrySource = 'recommendation') => {
    if (!url) return;
    if (!canControl) {
      notifyFollowLocked();
      return;
    }
    if (pendingUrl === url) return;
    const attempt = ++navigationAttempt.current;
    setPendingUrl(url);
    if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
    pendingTimerRef.current = setTimeout(() => {
      if (attempt === navigationAttempt.current) setPendingUrl(null);
    }, 6000);
    void mobileTelemetry.track('app:entry', { source });
    if (onSelectVideoUrl) {
      clearPendingUrl();
      onSelectVideoUrl(url);
      return;
    }
    const rule = source === 'recommendation' ? await homeConfig.resolveEntryRule?.(url) : undefined;
    if (attempt !== navigationAttempt.current) return;
    if (!roomId) {
      const storedName = await getRoomEntryName();
      if (attempt !== navigationAttempt.current) return;
      socketService.createRoom(storedName, undefined, undefined, source, { reuseLastRoomId: true });
      const unsubscribe = useRoomStore.subscribe((state) => {
        if (state.roomState?.id) {
          unsubscribe();
          clearPendingUrl();
          onOpenRoomPage(state.roomState.id, url, source, rule);
        } else if (state.error) {
          unsubscribe();
          clearPendingUrl();
        }
      });
      return;
    }
    clearPendingUrl();
    if (onBrowseUrl) {
      onBrowseUrl(url);
      return;
    }
    if (!isHost) return;
    onOpenRoomPage(roomId, url, source, rule);
  };

  const canControl = !isInRoom || isHost || Boolean(onBrowseUrl);
  const activeSearchSource = searchSources?.find(source => source.id === selectedSearchSourceId) ?? searchSources?.[0];
  const showSearchDiscoverChip = Boolean(!onSelectVideoUrl && customSites.length === 0 && onDiscover);
  const showSearchSourceBar = Boolean(
    onSelectSearchSource &&
    searchSources &&
    (searchSources.length > 1 || (searchSources.length >= 1 && showSearchDiscoverChip)),
  );
  const trimmedSearch = searchQuery.trim();
  const isSearchUrl = trimmedSearch.startsWith('http://')
    || trimmedSearch.startsWith('https://')
    || trimmedSearch.startsWith('yiqikan://')
    || trimmedSearch.startsWith('local://')
    || /^[^\s]+\.[^\s]+$/.test(trimmedSearch);
  const room = useRoomStore(state => state.roomState);
  const connected = useRoomStore(state => state.isConnected);
  const headingText = onSelectVideoUrl
    ? '找一部想存的视频'
    : isInRoom
      ? !connected
        ? '正在重新连接房间'
        : !isHost
          ? (canControl ? '自由找片中' : '等待房主选片')
          : (room?.members.length ?? 0) <= 1
            ? '房间已准备，等待 TA 加入'
            : '你们已在同一房间'
      : '千里同屏，与 TA 一起看';
  const subHeadingText = onSelectVideoUrl
    ? '搜索片名，或打开常用的视频网站'
    : isInRoom
      ? (isHost
        ? '输入视频网址或搜索，房间成员将实时跟播'
        : canControl
          ? '可以搜索或打开自己的网页，仅自己可见'
          : '房主打开视频后将自动同步播放')
      : null;

  return (
    <View style={styles.containerRoot}>
      {/* 沉浸式电影放映厅局部环境微光（零硬边缘，纯净克制） */}
      <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <RadialGradient id="heroBloom" cx="50%" cy="18%" rx="75%" ry="40%">
            <Stop offset="0%" stopColor="#F97316" stopOpacity="0.08" />
            <Stop offset="45%" stopColor="#F97316" stopOpacity="0.02" />
            <Stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#heroBloom)" />
      </Svg>

      <ScrollView style={styles.scroll} contentContainerStyle={[styles.emptyStateContainer, isLobby && styles.homeContent,
        isLobby && capsuleVisible && styles.capsuleClearance]} showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">

      <PartnerWatchBanner isInRoom={isInRoom} />

      {/* 顶部品牌与房间态 */}
      <View style={[styles.headerSection, isLobby && styles.homeHeading]}>
        <Text accessibilityRole="header" style={[styles.emptyStateTitle, isLobby && styles.homeTitle]}>{headingText}</Text>
        {!isHome && !!subHeadingText && <Text style={[styles.emptyStateDesc, isLobby && styles.homeDescription]}>
          {subHeadingText}
        </Text>}
      </View>

      <View style={styles.actionSection}>
        {/* 成员态：跟随房主 / 自己找片快捷切换条 */}
        {isMemberInRoom && onToggleFollowingHost ? (
          <View
            testID="home-member-mode-bar"
            style={[styles.memberModeBar, !isFollowingHost && styles.memberModeBarFree]}
          >
            <View style={styles.memberModeInfo}>
              <View style={[styles.memberModeDot, !isFollowingHost && styles.memberModeDotFree]} />
              <Text style={styles.memberModeText} numberOfLines={1}>
                {isFollowingHost ? '正在跟随房主 · 等待开播' : '自由找片中 · 不影响房主'}
              </Text>
            </View>
            <TouchableOpacity
              testID="home-toggle-follow-host"
              accessibilityRole="button"
              accessibilityLabel={isFollowingHost ? '切换为自己找片' : '恢复跟随房主'}
              style={[styles.memberModeBtn, !isFollowingHost && styles.memberModeBtnFree]}
              activeOpacity={0.78}
              onPress={() => {
                haptics.selection();
                onToggleFollowingHost();
              }}
            >
              <Text style={[styles.memberModeBtnText, !isFollowingHost && styles.memberModeBtnTextFree]}>
                {isFollowingHost ? '自己找片' : '跟随房主'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* 搜索/网址栏 */}
        <View style={[
          styles.searchBox,
          searchFocused && canControl && styles.searchBoxFocused,
          !canControl && styles.searchBoxReadOnly,
        ]}>
          <View style={[StyleSheet.absoluteFill, styles.searchSurface]} pointerEvents="none">
            <NativeLinearGradient
              colors={['#252527', '#1B1B1E', '#151518']}
              locations={[0, 0.5, 1]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          </View>
          <Film size={18} color={canControl ? (searchFocused ? '#FF8A28' : '#F97316') : '#666'} style={{ marginLeft: 14, marginRight: 8 }} />
          <TextInput
            ref={searchInputRef}
            accessibilityLabel="视频网址或搜索输入框"
            style={styles.searchInput}
            placeholder={canControl ? '搜片名或粘贴网址' : '等待房主选片...'}
            multiline={false}
            numberOfLines={1}
            maxFontSizeMultiplier={1.15}
            placeholderTextColor={appControlColors.muted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            onSubmitEditing={submitSearch}
            returnKeyType={isSearchUrl ? 'go' : 'search'}
            submitBehavior="blurAndSubmit"
            autoCapitalize="none"
            autoCorrect={false}
            editable={canControl}
          />
          {canControl && searchQuery.length > 0 && (
            <TouchableOpacity
              testID="home-search-clear"
              accessibilityRole="button"
              accessibilityLabel="清空输入"
              style={styles.searchClearButton}
              onPress={() => setSearchQuery('')}
              hitSlop={6}
              activeOpacity={0.7}
            >
              <X size={14} color="#a1a1aa" />
            </TouchableOpacity>
          )}
          <TouchableOpacity
            accessibilityLabel="搜索或前往按钮"
            style={[
              styles.searchButton,
              (!canControl || !trimmedSearch) && styles.searchButtonIdle,
            ]}
            onPress={() => {
              if (!canControl) {
                notifyFollowLocked();
                return;
              }
              submitSearch();
            }}
            disabled={canControl && !trimmedSearch}
            activeOpacity={0.8}
          >
            {canControl && !!trimmedSearch && (
              <View style={[StyleSheet.absoluteFill, styles.searchButtonSurface]} pointerEvents="none">
                <NativeLinearGradient
                  colors={['#FF8A28', '#FF7412', '#F56608']}
                  locations={[0, 0.55, 1]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
              </View>
            )}
            <Text style={[styles.searchButtonText, (!canControl || !trimmedSearch) && styles.searchButtonTextIdle]}>
              {isSearchUrl ? '前往' : '搜索'}
            </Text>
          </TouchableOpacity>
          {!canControl && (
            <TouchableOpacity
              style={StyleSheet.absoluteFill}
              activeOpacity={1}
              accessibilityRole="button"
              accessibilityLabel="当前跟随房主，点击查看提示"
              onPress={notifyFollowLocked}
            />
          )}
        </View>

        {/* 快捷搜索源切换胶囊 */}
        {showSearchSourceBar && searchSources && onSelectSearchSource ? (
          <View
            testID="首页搜索源栏"
            style={[styles.searchSourceRow, (isSearchUrl || !canControl) && styles.searchSourceRowDimmed]}
          >
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.searchSourceScrollContent}
            >
              {searchSources.map(source => {
                const selected = source.id === activeSearchSource?.id;
                return (
                  <TouchableOpacity
                    key={source.id}
                    testID={`搜索源-${source.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`使用 ${source.name} 搜索`}
                    accessibilityState={{ selected, disabled: !canControl }}
                    style={[styles.searchSourceChip, selected && canControl && styles.searchSourceChipActive]}
                    onPress={() => {
                      if (!canControl) {
                        notifyFollowLocked();
                        return;
                      }
                      if (!selected) haptics.selection();
                      onSelectSearchSource(source.id);
                    }}
                    activeOpacity={0.75}
                  >
                    <View
                      style={[
                        styles.searchSourceDot,
                        { backgroundColor: source.color || '#F97316', opacity: selected && canControl ? 1 : 0.65 },
                      ]}
                    />
                    <Text
                      style={[styles.searchSourceChipText, selected && canControl && styles.searchSourceChipTextActive]}
                      numberOfLines={1}
                    >
                      {source.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
              {showSearchDiscoverChip ? (
                <TouchableOpacity
                  testID="home-search-more-sites"
                  accessibilityRole="button"
                  accessibilityLabel="添加站点"
                  accessibilityHint="打开常用网址导航"
                  accessibilityState={{ disabled: !canControl }}
                  style={styles.searchMoreChip}
                  onPress={() => {
                    if (!canControl) {
                      notifyFollowLocked();
                      return;
                    }
                    haptics.selection();
                    void mobileTelemetry.track('app:entry', { source: 'search', action: 'open' });
                    onDiscover?.();
                  }}
                  activeOpacity={0.75}
                >
                  <Plus size={12} color="#FDBA74" strokeWidth={2.3} />
                  <Text style={styles.searchMoreChipText} numberOfLines={1}>
                    添加站点
                  </Text>
                </TouchableOpacity>
              ) : null}
            </ScrollView>
            <NativeLinearGradient
              pointerEvents="none"
              colors={['rgba(12, 13, 18, 0)', APP_BACKGROUND]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={styles.searchSourceRightFade}
            />
          </View>
        ) : null}

        {/* 智能剪贴板一键前往 */}
        {clipboardUrl && (!onSelectVideoUrl || watchlistUrl(clipboardUrl)) && clipboardUrl !== dismissedClipboardUrl && canControl ? (
          <View style={styles.clipboardBanner} testID="clipboard-banner">
            <TouchableOpacity
              style={styles.clipboardOpenArea}
              accessibilityRole="button"
              accessibilityLabel="打开剪贴板链接"
              onPress={() => {
                handleNavigateUrl(clipboardUrl, 'clipboard');
                setDismissedClipboardUrl(clipboardUrl);
              }}
              activeOpacity={0.8}
            >
              <ClipboardIcon size={14} color="#F97316" style={{ marginRight: 8 }} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.clipboardHint}>检测到剪贴板中的链接：</Text>
                <Text style={styles.clipboardUrlText} numberOfLines={1}>{clipboardUrl}</Text>
              </View>
              <View style={styles.quickOpenBtn}>
                <Text style={styles.quickOpenBtnText}>打开</Text>
                <ArrowRight size={12} color="#fff" />
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              testID="dismiss-clipboard-banner"
              accessibilityRole="button"
              accessibilityLabel="忽略剪贴板链接"
              style={styles.clipboardDismissBtn}
              hitSlop={8}
              activeOpacity={0.7}
              onPress={() => setDismissedClipboardUrl(clipboardUrl)}
            >
              <X size={15} color="#a1a1aa" />
            </TouchableOpacity>
          </View>
        ) : null}

        {/* 上次观看 / 继续观看卡片（优先展示上次播放进度，操作路径最短） */}
        {showResumeCapsule ? (
          <View style={[styles.recentCapsuleWrapper, !canControl && { opacity: 0.5 }]}>
            <View style={styles.recentCapsule}>
              <TouchableOpacity
                testID="首页继续观看胶囊"
                accessibilityRole="button"
                accessibilityLabel="继续上次播放"
                accessibilityState={{ disabled: !canControl }}
                style={[styles.recentCapsuleMain, !canControl && styles.recentCapsuleMainNoDismiss]}
                onPress={() => {
                  if (!canControl) {
                    notifyFollowLocked();
                    return;
                  }
                  if (resumePlayback && onContinuePlayback) {
                    onContinuePlayback(resumePlayback);
                  } else if (resumeUrl) {
                    handleNavigateUrl(resumeUrl, 'history');
                  }
                }}
                activeOpacity={canControl ? 0.78 : 0.85}
              >
                <View style={styles.recentCapsuleLeft}>
                  <View style={styles.recentCapsuleIconBadge}>
                    <Clock size={16} color="#FB923C" />
                  </View>
                  <View style={styles.recentCapsuleTextWrap}>
                    <Text style={styles.recentCapsuleTitle} numberOfLines={1}>
                      {resumePlayback?.title || resumeUrl}
                    </Text>
                    {(() => {
                      const resumeDomain = getDomainFromUrl(resumePlayback?.url || resumeUrl || '');
                      if (resumePlayback && resumePlayback.currentTime >= 10) {
                        const progressText = resumePlayback.isFinished
                          ? '已看完'
                          : `看到 ${formatTime(resumePlayback.currentTime)}${resumePlayback.progressPercent > 0 ? ` · ${resumePlayback.progressPercent}%` : ''}`;
                        return (
                          <Text style={styles.recentCapsuleSub} numberOfLines={1}>
                            {resumeDomain ? `${progressText} · ${resumeDomain}` : progressText}
                          </Text>
                        );
                      }
                      return resumeDomain ? (
                        <Text style={styles.recentCapsuleSub} numberOfLines={1}>
                          {resumeDomain}
                        </Text>
                      ) : null;
                    })()}
                  </View>
                </View>

                <View style={styles.recentCapsuleAction}>
                  <Text style={styles.recentCapsuleActionText}>
                    {resumePlayback?.isFinished ? '重看' : '继续'}
                  </Text>
                  <Play size={10} color="#FB923C" fill="#FB923C" />
                </View>
              </TouchableOpacity>

              {canControl ? (
                <TouchableOpacity
                  testID="dismiss-resume-capsule"
                  accessibilityRole="button"
                  accessibilityLabel="隐藏继续观看"
                  style={styles.recentCapsuleDismissBtn}
                  hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}
                  activeOpacity={0.68}
                  onPress={dismissResumeCard}
                >
                  <X size={14} color={appControlColors.muted} strokeWidth={2} />
                </TouchableOpacity>
              ) : null}

              {/* 底部微进度轨道 */}
              {resumePlayback && resumePlayback.progressPercent > 0 ? (
                <View style={styles.recentCapsuleProgressTrack} pointerEvents="none">
                  <View
                    style={[
                      styles.recentCapsuleProgress,
                      { width: `${Math.min(100, resumePlayback.progressPercent)}%` }
                    ]}
                  />
                </View>
              ) : null}
            </View>
          </View>
        ) : null}

        {homeConfig.unavailable && <View style={styles.networkNotice} testID="home-network-notice">
          <Text style={styles.networkNoticeText} accessibilityLiveRegion="polite">
            {homeConfig.refreshing ? '正在重新加载首页…' : '首页内容暂未更新，请检查网络'}
          </Text>
          <View style={styles.networkNoticeActions}>
            <TouchableOpacity testID="home-config-retry" accessibilityRole="button" accessibilityLabel="重新加载首页"
              disabled={homeConfig.refreshing} accessibilityState={{ disabled: homeConfig.refreshing }}
              onPress={onRetryHomeConfig} style={styles.networkNoticeButton}>
              <Text style={[styles.networkNoticeAction, homeConfig.refreshing && styles.networkNoticeDisabled]}>
                {homeConfig.refreshing ? '更新中…' : '重试'}
              </Text>
            </TouchableOpacity>
            {homeConfig.showSettings && <TouchableOpacity testID="home-network-settings" accessibilityRole="button"
              accessibilityLabel="前往系统设置检查网络" style={styles.networkNoticeButton}
              onPress={() => { void Linking.openSettings().catch(() => useRoomStore.getState().showToast('请在系统设置中检查异起看的网络权限')); }}>
              <Text style={styles.networkNoticeAction}>前往设置</Text>
            </TouchableOpacity>}
          </View>
        </View>}

        {/* 常用站点（自定义站点优先，内置默认站点次之；未满 4 个时用网格引导卡，满 4 个后收至标题栏右侧避免挤下首屏模块） */}
        {siteGridEntries.length > 0 && <View style={styles.quickNavSection}>
          <View style={styles.quickNavHeader}>
            <View style={styles.quickNavHeaderLeft}>
              <SquaresFour size={14} weight="fill" color={APP_ACCENT} />
              <Text style={styles.quickNavTitle}>常用站点</Text>
            </View>
            {(showHeaderAddAction || showHeaderManageAction) && (
              <View style={styles.quickNavHeaderActions}>
                {showHeaderAddAction && (
                  <TouchableOpacity
                    testID="home-add-custom-site-header"
                    accessibilityRole="button"
                    accessibilityLabel="添加常用网站"
                    onPress={() => {
                      haptics.selection();
                      setEditingCustomSite(null);
                      setEditorVisible(true);
                    }}
                    style={styles.quickNavAddBtn}
                    activeOpacity={0.72}
                  >
                    <Plus size={12} color="#FB923C" strokeWidth={2.4} />
                    <Text style={styles.quickNavAddText}>添加</Text>
                  </TouchableOpacity>
                )}
                {showHeaderManageAction && (
                  <TouchableOpacity
                    testID="home-manage-custom-sites"
                    accessibilityRole="button"
                    accessibilityLabel="管理常用站点"
                    onPress={() => {
                      haptics.selection();
                      setManageVisible(true);
                    }}
                    style={styles.quickNavManageBtn}
                    activeOpacity={0.72}
                  >
                    <SlidersHorizontal size={12} color={appControlColors.muted} />
                    <Text style={styles.quickNavManageText}>管理</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
          </View>
          <View style={styles.quickNavGrid}>
            {Array.from({ length: Math.ceil(siteGridEntries.length / 2) }, (_, row) => {
              const rowEntries = siteGridEntries.slice(row * 2, row * 2 + 2);
              return (
                <View key={row} style={styles.quickNavRow}>
                  {rowEntries.map((entry) => {
                    if (entry.kind === 'add') {
                      return (
                        <AddCustomSiteCard
                          key="add-custom-site"
                          hint={emphasizeDiscoveryCard ? '输网址或从导航添加' : undefined}
                          onPress={() => {
                            haptics.selection();
                            setEditingCustomSite(null);
                            setEditorVisible(true);
                          }}
                        />
                      );
                    }
                    const { item, site } = entry;
                    return (
                      <RecommendSiteCard
                        key={item.key}
                        site={site}
                        iconOverride={item.icon ?? findCachedLocalSiteIcon(site.url, { customSites, recentSites })}
                        locked={!canControl}
                        loading={pendingUrl === site.url}
                        fullWidth={rowEntries.length === 1}
                        onPress={() => handleNavigateUrl(site.url, item.defaultSite ? 'recommendation' : 'manual')}
                        onLongPress={!onSelectVideoUrl ? () => {
                          haptics.impact('light');
                          setQuickActionSite(item);
                        } : undefined}
                      />
                    );
                  })}
                </View>
              );
            })}
          </View>
        </View>}
        {onDiscover && <TouchableOpacity accessible accessibilityRole="button"
          accessibilityLabel="常用网址导航"
          accessibilityHint={emphasizeDiscoveryCard ? '找大家常一起用的网站，可一键加到首页' : '浏览更多大家常用的公开网站，可一键加到首页'}
          accessibilityState={{ disabled: !canControl }}
          testID="home-co-watch-ranking"
          style={[
            styles.discoveryCard,
            emphasizeDiscoveryCard && styles.discoveryCardFeatured,
            !canControl && styles.quickNavCardDisabled,
          ]}
          activeOpacity={canControl ? 0.78 : 0.85}
          onPress={() => {
            if (!canControl) {
              notifyFollowLocked();
              return;
            }
            onDiscover();
          }}>
          {emphasizeDiscoveryCard && (
            <NativeLinearGradient
              pointerEvents="none"
              colors={['rgba(249, 115, 22, 0.14)', 'rgba(251, 146, 60, 0.05)', 'rgba(22, 22, 25, 0)']}
              locations={[0, 0.55, 1]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          )}
          <View style={styles.discoveryIcon}><GlobeSimple size={21} weight="duotone" color="#FB923C" /></View>
          <View style={styles.discoveryCopy}>
            <Text style={styles.discoveryTitle}>常用网址导航</Text>
            <Text style={styles.discoveryHint} numberOfLines={1}>
              {emphasizeDiscoveryCard ? '找大家常一起用的网站 · 一键加到首页' : '浏览更多大家常用的公开网站，可一键加到首页'}
            </Text>
          </View>
          {emphasizeDiscoveryCard ? (
            <View style={styles.discoveryActionPill} testID="home-co-watch-ranking-cta">
              <Text style={styles.discoveryActionPillText}>去挑选</Text>
              <ChevronRight size={13} color="#FB923C" strokeWidth={2.2} />
            </View>
          ) : (
            <ChevronRight size={18} color={appControlColors.muted} strokeWidth={1.65} />
          )}
        </TouchableOpacity>}
        {isLobby && homeConfig.arcadeEnabled && <TouchableOpacity accessible accessibilityRole="button"
          accessibilityLabel="双人异起玩" accessibilityHint="打开双人互动游戏与自习室大厅"
          accessibilityState={{ disabled: !canControl }}
          testID="home-arcade-hub" style={[styles.arcadeCard, !onDiscover && styles.arcadeCardStandalone, !canControl && styles.quickNavCardDisabled]} activeOpacity={canControl ? 0.78 : 0.85}
          disabled={pendingUrl === arcadeHubUrl}
          onPress={() => handleNavigateUrl(arcadeHubUrl, 'recommendation')}>
          <NativeLinearGradient
            pointerEvents="none"
            colors={['rgba(168, 85, 247, 0.14)', 'rgba(236, 72, 153, 0.06)', 'rgba(22, 22, 25, 0)']}
            locations={[0, 0.55, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.arcadeIcon}><Gamepad2 size={22} color="#F472B6" strokeWidth={1.75} /></View>
          <View style={styles.discoveryCopy}>
            <View style={styles.arcadeTitleRow}>
              <Text style={styles.discoveryTitle}>双人异起玩</Text>
              <View style={styles.arcadeBadge}>
                <Text style={styles.arcadeBadgeText}>联机大厅</Text>
              </View>
            </View>
            <Text style={styles.discoveryHint} numberOfLines={1}>微缩躲猫猫 · 五子棋 · 自习室 · 开麦畅玩</Text>
          </View>
          {pendingUrl === arcadeHubUrl ? (
            <ActivityIndicator size="small" color="#F472B6" />
          ) : (
            <ChevronRight size={18} color="rgba(244, 114, 182, 0.72)" strokeWidth={1.65} />
          )}
        </TouchableOpacity>}
        {isHome && watchlistShortcut && <View style={styles.watchlistShortcut}>
          <AppActionRow title={watchlistShortcut.title} description={`${watchlistShortcut.count} 部待看影片`} icon={Bookmark} tone="accent"
            trailingIcon={ChevronRight} onPress={watchlistShortcut.onOpen} testID="home-watchlist-detail" />
        </View>}
      </View>
      </ScrollView>
      {isLobby && capsuleVisible && !!entryGuide && (
        <View style={styles.entryGuideOverlay} pointerEvents="box-none" testID="home-guide-overlay">
          {entryGuide}
        </View>
      )}
      {!onSelectVideoUrl && (
        <>
          <CustomSiteEditorSheet
            visible={editorVisible}
            editingSite={editingCustomSite}
            existingUrls={existingSiteUrls}
            visibleKeys={visibleSiteKeys}
            excludeHost={appWebHost}
            onClose={() => {
              setEditorVisible(false);
              setEditingCustomSite(null);
            }}
            onSaved={(saved, mode) => {
              useRoomStore.getState().showToast(
                mode === 'added' ? `已添加「${saved.name}」到首页` : `已更新「${saved.name}」`,
              );
            }}
            onOpenDiscover={onDiscover ? () => {
              if (!canControl) {
                notifyFollowLocked();
                return;
              }
              onDiscover();
            } : undefined}
            onOpenLocalVideo={() => {
              void handleNavigateUrl(LOCAL_VIDEO_SITE_URL, 'manual');
            }}
          />
          <CustomSiteManageSheet
            visible={manageVisible}
            sites={unifiedSites}
            hiddenDefaultCount={hiddenDefaultCount}
            onClose={() => setManageVisible(false)}
            onAddNew={() => {
              setEditingCustomSite(null);
              setEditorVisible(true);
            }}
            onEditSite={site => {
              setEditingCustomSite(site);
              setEditorVisible(true);
            }}
            onMoveSite={(site, direction) => handleMoveHomeSite(site, direction)}
            onRemoveSite={handleRemoveHomeSite}
            onRestoreDefaults={handleRestoreDefaultSites}
          />
          <CustomSiteQuickActionsSheet
            site={quickActionSite}
            isFirst={Boolean(quickActionSite && unifiedSites[0]?.key === quickActionSite.key)}
            onClose={() => setQuickActionSite(null)}
            onPinTop={site => {
              haptics.selection();
              handleMoveHomeSite(site, 'top');
            }}
            onEdit={site => {
              setEditingCustomSite(site);
              setEditorVisible(true);
            }}
            onRemove={site => {
              haptics.impact('light');
              handleRemoveHomeSite(site);
            }}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  discoveryCard: { width: '100%', maxWidth: 440, minHeight: 68, marginTop: 14, padding: 12, overflow: 'hidden',
    flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: StyleSheet.hairlineWidth,
    borderColor: appControlColors.line, backgroundColor: appControlColors.surface, borderRadius: 16, borderCurve: 'continuous' },
  discoveryCardFeatured: { borderColor: 'rgba(251, 146, 60, 0.34)' },
  discoveryActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    flexShrink: 0,
    backgroundColor: 'rgba(249, 115, 22, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(251, 146, 60, 0.36)',
    borderRadius: 12,
    paddingLeft: 9,
    paddingRight: 6,
    paddingVertical: 5,
  },
  discoveryActionPillText: { color: '#FDBA74', fontSize: 12, fontWeight: '700' },
  discoveryIcon: { width: 42, height: 42, borderRadius: 12, borderCurve: 'continuous', backgroundColor: 'rgba(249, 115, 22, 0.14)',
    borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(251, 146, 60, 0.32)',
    alignItems: 'center', justifyContent: 'center' },
  arcadeCard: { width: '100%', maxWidth: 440, minHeight: 68, marginTop: 10, padding: 12, overflow: 'hidden',
    flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(236, 72, 153, 0.28)', backgroundColor: appControlColors.surface, borderRadius: 16, borderCurve: 'continuous' },
  arcadeCardStandalone: { marginTop: 14 },
  arcadeIcon: { width: 42, height: 42, borderRadius: 12, borderCurve: 'continuous', backgroundColor: 'rgba(236, 72, 153, 0.14)',
    borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(244, 114, 182, 0.3)',
    alignItems: 'center', justifyContent: 'center' },
  arcadeTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  arcadeBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6,
    backgroundColor: 'rgba(236, 72, 153, 0.16)', borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(244, 114, 182, 0.35)' },
  arcadeBadgeText: { fontSize: 10, fontWeight: '700', color: '#F9A8D4' },
  discoveryCopy: { flex: 1, minWidth: 0, gap: 3 },
  discoveryTitle: { fontSize: 16, fontWeight: '700', color: appControlColors.ink },
  discoveryHint: { fontSize: 12, color: appControlColors.muted },
  watchlistShortcut: { width: '100%', maxWidth: 440, marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 3,
    borderRadius: 16, paddingRight: 4, backgroundColor: appControlColors.accentSheet.row },
  networkNotice: { width: '100%', maxWidth: 440, marginTop: 14, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: '#ffffff08' },
  networkNoticeText: { color: '#a1a1aa', fontSize: 12, lineHeight: 18 },
  networkNoticeActions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 },
  networkNoticeButton: { minHeight: 44, justifyContent: 'center' },
  networkNoticeAction: { color: '#fb923c', fontSize: 12 },
  networkNoticeDisabled: { opacity: 0.5 },
  containerRoot: {
    flex: 1,
    backgroundColor: 'transparent',
    position: 'relative',
  },
  scroll: { flex: 1 },
  emptyStateContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: HOME_CONTENT_PADDING,
    backgroundColor: 'transparent',
  },
  homeContent: { justifyContent: 'flex-start', paddingTop: 18 },
  capsuleClearance: { paddingBottom: HOME_CONTENT_PADDING + WATCH_CAPSULE_HEIGHT + WATCH_CAPSULE_BOTTOM_INSET + 2 * StyleSheet.hairlineWidth },
  entryGuideOverlay: {
    position: 'absolute',
    left: HOME_CONTENT_PADDING,
    right: HOME_CONTENT_PADDING,
    bottom: WATCH_CAPSULE_BOTTOM_INSET + WATCH_CAPSULE_HEIGHT + 12,
    alignItems: 'flex-end',
  },
  headerSection: {
    alignItems: 'center',
    marginBottom: 26,
  },
  homeHeading: { width: '100%', maxWidth: 440, alignItems: 'flex-start', marginBottom: 16 },
  homeTitle: { textAlign: 'left', marginBottom: 0, letterSpacing: 0 },
  homeDescription: { textAlign: 'left', marginTop: 5 },
  brandBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(249, 115, 22, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(249, 115, 22, 0.28)',
    paddingHorizontal: 13,
    paddingVertical: 5.5,
    borderRadius: 18,
    marginBottom: 14,
    shadowColor: '#F97316',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
  },
  brandBadgeText: {
    color: '#F97316',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
  },
  emptyStateTitle: {
    color: '#ffffff',
    fontSize: 23,
    fontWeight: '800',
    marginBottom: 8,
    textAlign: 'center',
    letterSpacing: 0.4,
  },
  emptyStateDesc: {
    color: '#9090a0',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    maxWidth: 320,
  },
  profileBtn: {
    position: 'absolute',
    top: 20,
    right: 20,
    padding: 10,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  actionSection: {
    width: '100%',
    maxWidth: 440,
    alignItems: 'center',
  },
  memberModeBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
    paddingLeft: 13,
    paddingRight: 7,
    paddingVertical: 7,
    borderRadius: 14,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(249, 115, 22, 0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(249, 115, 22, 0.28)',
  },
  memberModeBarFree: {
    backgroundColor: 'rgba(52, 211, 153, 0.08)',
    borderColor: 'rgba(52, 211, 153, 0.28)',
  },
  memberModeInfo: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  memberModeDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#F97316',
    flexShrink: 0,
  },
  memberModeDotFree: {
    backgroundColor: '#34D399',
  },
  memberModeText: {
    flex: 1,
    color: '#E4E4E7',
    fontSize: 12.5,
    fontWeight: '500',
  },
  memberModeBtn: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 11,
    backgroundColor: 'rgba(249, 115, 22, 0.18)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(249, 115, 22, 0.45)',
    flexShrink: 0,
  },
  memberModeBtnFree: {
    backgroundColor: 'rgba(52, 211, 153, 0.16)',
    borderColor: 'rgba(52, 211, 153, 0.42)',
  },
  memberModeBtnText: {
    color: '#FDBA74',
    fontSize: 12,
    fontWeight: '700',
  },
  memberModeBtnTextFree: {
    color: '#6EE7B7',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    backgroundColor: '#1B1B1D',
    borderRadius: 26,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.22)',
    borderBottomColor: 'rgba(255, 255, 255, 0.05)',
    borderLeftColor: 'rgba(255, 255, 255, 0.10)',
    borderRightColor: 'rgba(255, 255, 255, 0.08)',
    paddingRight: 5,
    height: 52,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 4,
  },
  searchBoxFocused: {
    borderColor: 'rgba(249, 115, 22, 0.58)',
    borderTopColor: 'rgba(251, 146, 60, 0.72)',
    borderBottomColor: 'rgba(249, 115, 22, 0.38)',
    borderLeftColor: 'rgba(249, 115, 22, 0.52)',
    borderRightColor: 'rgba(249, 115, 22, 0.52)',
    shadowColor: '#F97316',
    shadowOpacity: 0.2,
  },
  searchSurface: {
    borderRadius: 25,
    overflow: 'hidden',
  },
  searchBoxReadOnly: {
    opacity: 0.6,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    color: '#fff',
    paddingLeft: 2,
    paddingRight: 6,
    paddingVertical: 0,
    fontSize: 13.5,
    height: '100%',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  searchClearButton: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  searchButton: {
    backgroundColor: '#FF7412',
    borderRadius: 21,
    paddingHorizontal: 20,
    height: 42,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Platform.OS === 'android' ? '#FFA65B' : undefined,
    borderTopColor: Platform.OS !== 'android' ? '#FFD0A0' : undefined,
    borderBottomColor: Platform.OS !== 'android' ? '#B95212' : undefined,
    borderLeftColor: Platform.OS !== 'android' ? '#FFA65B' : undefined,
    borderRightColor: Platform.OS !== 'android' ? '#F58A39' : undefined,
    shadowColor: '#F97316',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.42,
    shadowRadius: 10,
    elevation: Platform.OS === 'android' ? 0 : 4,
  },
  searchButtonSurface: {
    borderRadius: 20,
    overflow: 'hidden',
  },
  searchButtonIdle: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderColor: 'rgba(255, 255, 255, 0.09)',
    borderTopColor: 'rgba(255, 255, 255, 0.12)',
    borderBottomColor: 'rgba(255, 255, 255, 0.05)',
    borderLeftColor: 'rgba(255, 255, 255, 0.08)',
    borderRightColor: 'rgba(255, 255, 255, 0.08)',
    shadowOpacity: 0,
    elevation: 0,
  },
  searchButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 13.5,
  },
  searchButtonTextIdle: {
    color: '#8E929E',
    fontWeight: '600',
  },
  searchSourceRow: {
    width: '100%',
    marginTop: 10,
    position: 'relative',
  },
  searchSourceRowDimmed: {
    opacity: 0.45,
  },
  searchSourceScrollContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 2,
    paddingRight: 24,
  },
  searchSourceRightFade: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: 26,
  },
  searchSourceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 30,
    paddingHorizontal: 11,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
  },
  searchSourceChipActive: {
    backgroundColor: 'rgba(249, 115, 22, 0.16)',
    borderColor: 'rgba(249, 115, 22, 0.52)',
  },
  searchSourceDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  searchSourceChipText: {
    color: '#a1a1aa',
    fontSize: 12,
    fontWeight: '500',
  },
  searchSourceChipTextActive: {
    color: '#fff',
    fontWeight: '600',
  },
  searchMoreChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 30,
    paddingHorizontal: 10,
    borderRadius: 15,
    backgroundColor: 'rgba(249, 115, 22, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(249, 115, 22, 0.28)',
  },
  searchMoreChipText: {
    color: '#FDBA74',
    fontSize: 12,
    fontWeight: '600',
  },
  clipboardBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    marginTop: 14,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(249, 115, 22, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(249, 115, 22, 0.28)',
  },
  clipboardOpenArea: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 5,
  },
  clipboardDismissBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 4,
  },
  clipboardHint: {
    color: '#aaa',
    fontSize: 11,
    marginBottom: 2,
  },
  clipboardUrlText: {
    color: '#F97316',
    fontSize: 12.5,
    fontWeight: '600',
  },
  quickOpenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F97316',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    marginLeft: 8,
    gap: 3,
  },
  quickOpenBtnText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: 'bold',
  },
  quickNavSection: {
    width: '100%',
    marginTop: 12,
  },
  quickNavHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    gap: 8,
  },
  quickNavHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  quickNavHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  quickNavAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: 'rgba(249, 115, 22, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(249, 115, 22, 0.34)',
  },
  quickNavAddText: {
    color: '#FDBA74',
    fontSize: 11.5,
    fontWeight: '600',
  },
  quickNavManageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.09)',
  },
  quickNavManageText: {
    color: appControlColors.muted,
    fontSize: 11.5,
    fontWeight: '600',
  },
  addSiteCard: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.025)',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 194, 153, 0.28)',
    borderRadius: 16,
    borderCurve: 'continuous',
    paddingVertical: 13,
    paddingHorizontal: 12,
  },
  addSiteBadge: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: 'rgba(249, 115, 22, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(249, 115, 22, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  addSiteTitle: {
    color: appControlColors.ink,
    fontSize: 13.5,
    fontWeight: '600',
    marginBottom: 2,
  },
  addSiteHint: {
    color: appControlColors.muted,
    fontSize: 11,
  },
  quickNavTitle: {
    color: '#D4D6DE',
    fontSize: 12.5,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  quickNavGrid: {
    gap: 10,
  },
  // Explicit rows keep two columns when home mounts during the fullscreen
  // landscape -> portrait transition. Percentage flex bases can retain a
  // full-row measurement after the available width changes.
  quickNavRow: {
    flexDirection: 'row',
    gap: 10,
  },
  quickNavCard: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: Platform.OS === 'android' ? 'rgba(255, 255, 255, 0.10)' : undefined,
    borderTopColor: Platform.OS !== 'android' ? 'rgba(255, 255, 255, 0.22)' : undefined,
    borderBottomColor: Platform.OS !== 'android' ? 'rgba(255, 255, 255, 0.04)' : undefined,
    borderLeftColor: Platform.OS !== 'android' ? 'rgba(255, 255, 255, 0.08)' : undefined,
    borderRightColor: Platform.OS !== 'android' ? 'rgba(255, 255, 255, 0.06)' : undefined,
    borderRadius: 16,
    borderCurve: 'continuous',
    paddingVertical: 13,
    paddingHorizontal: 12,
    position: 'relative',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: Platform.OS === 'android' ? 0 : 3,
  },
  quickNavCardDisabled: {
    opacity: 0.5,
  },
  quickNavBadge: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    overflow: 'hidden',
    position: 'relative',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 5,
    elevation: Platform.OS === 'android' ? 0 : 2,
  },
  faviconImage: {
    width: 22,
    height: 22,
    borderRadius: 4,
  },
  fallbackChar: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  siteInfoContainer: {
    flex: 1,
    justifyContent: 'center',
    minWidth: 0,
  },
  siteTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 3,
  },
  quickNavName: {
    color: '#fff',
    fontSize: 13.5,
    fontWeight: '600',
    letterSpacing: 0.2,
    flexShrink: 1,
  },
  siteSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fullWidthDesc: {
    flex: 1,
    minWidth: 0,
    color: '#9094A0',
    fontSize: 11.5,
  },
  tagBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 0.5,
    maxWidth: '100%',
    alignSelf: 'flex-start',
  },
  tagBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  domainText: {
    color: '#666',
    fontSize: 10.5,
    fontFamily: 'monospace',
  },
  cardArrow: {
    marginLeft: 4,
  },
  recentCapsuleWrapper: {
    marginTop: 14,
    width: '100%',
  },
  recentCapsule: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: appControlColors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: appControlColors.line,
    borderRadius: 16,
    borderCurve: 'continuous',
    paddingLeft: 12,
    paddingRight: 6,
    position: 'relative',
    overflow: 'hidden',
  },
  recentCapsuleMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
  },
  recentCapsuleMainNoDismiss: {
    paddingRight: 6,
  },
  recentCapsuleDismissBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 4,
    flexShrink: 0,
  },
  recentCapsuleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
    gap: 10,
  },
  recentCapsuleIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderCurve: 'continuous',
    backgroundColor: appControlColors.accentSheet.tile,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(249, 115, 22, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  recentCapsuleTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  recentCapsuleTitle: {
    color: appControlColors.ink,
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '600',
  },
  recentCapsuleSub: {
    color: appControlColors.muted,
    fontSize: 11,
    lineHeight: 15,
    marginTop: 2,
  },
  recentCapsuleAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
    backgroundColor: 'rgba(249, 115, 22, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(249, 115, 22, 0.32)',
    borderRadius: 12,
    paddingHorizontal: 9,
    paddingVertical: 5.5,
  },
  recentCapsuleActionText: {
    color: '#FB923C',
    fontSize: 12,
    fontWeight: '700',
  },
  recentCapsuleProgressTrack: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 2.5,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  recentCapsuleProgress: {
    height: '100%',
    backgroundColor: '#F97316',
  },
});
