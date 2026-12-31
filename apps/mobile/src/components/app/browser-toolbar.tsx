import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, ScrollView, StyleSheet, View, TouchableOpacity, TextInput, Text, Platform, Keyboard } from 'react-native';
import { ChevronDown, ChevronLeft, ChevronUp, House, Pin, Plus, RotateCw, Search, ArrowRight, Compass, CornerUpLeft, X } from 'lucide-react-native';
import type { SiteSearchSource } from '@yiqikan/shared';
import { RotateToLandscapeIcon } from '../icons/ScreenRotationIcons';
import { APP_ACCENT, APP_BACKGROUND, appControlColors } from '../../theme/colors';

export interface SearchSourceSwitcherProps {
  query: string;
  sources: SiteSearchSource[];
  activeSourceId: string;
  onSelectSource: (source: SiteSearchSource) => void;
  onOpenDiscover?: () => void;
  onDismiss: () => void;
}

interface BrowserToolbarProps {
  currentUrl: string;
  urlInputValue: string;
  setUrlInputValue: (val: string) => void;
  onGoBack: () => void;
  onGoForward?: () => void;
  onReload: () => void;
  onHome: () => void;
  onSubmit: () => void;
  isHost?: boolean;
  isFollowingHost?: boolean;
  browseHint?: 'address' | 'link' | null;
  onAddressBlocked?: () => void;
  onRetryVideo?: () => void;
  onToggleFollowing?: () => void;
  onFocusChange?: (focused: boolean) => void;
  searchSwitcher?: SearchSourceSwitcherProps | null;
  pinSite?: { pinned: boolean; onPress: () => void } | null;
  onLandscapeBrowse?: () => void;
  renderPlayback?: () => React.ReactNode;
}

export function browserAddressLabel(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.host.replace(/^www\./i, '');
    if (parsed.protocol === 'file:' || parsed.protocol === 'local:' || parsed.protocol === 'yiqikan:') return '本地视频';
  } catch {}
  return '网址与搜索';
}

export function BrowserToolbar({
  currentUrl, urlInputValue, setUrlInputValue, onGoBack, onReload, onHome, onSubmit,
  isHost = true, isFollowingHost = true, browseHint, onAddressBlocked, onRetryVideo, onToggleFollowing, onFocusChange, searchSwitcher, pinSite, onLandscapeBrowse, renderPlayback,
}: BrowserToolbarProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [sourceChoicesOpen, setSourceChoicesOpen] = useState(false);
  const inputRef = useRef<TextInput>(null);
  const editingRef = useRef(false);
  const canNavigate = isHost || !isFollowingHost;
  const retryVideo = !isHost && isFollowingHost && onRetryVideo;
  const sourceHighlighted = isFollowingHost && Boolean(browseHint || retryVideo);
  const showFollowStatus = isFollowingHost && !sourceHighlighted;
  const showRecovery = !isEditing && Boolean(retryVideo);
  const [recoveryPulse] = useState(() => new Animated.Value(0));

  useEffect(() => { setSourceChoicesOpen(false); }, [currentUrl, isHost, showFollowStatus]);

  useEffect(() => {
    if (!showRecovery) return;
    let active = true;
    const pulse = Animated.sequence([
      Animated.timing(recoveryPulse, { toValue: 0.85, duration: 180, useNativeDriver: true, isInteraction: false }),
      Animated.timing(recoveryPulse, { toValue: 0, duration: 620, useNativeDriver: true, isInteraction: false }),
    ]);
    void AccessibilityInfo.isReduceMotionEnabled().then(reduced => {
      if (active && !reduced) pulse.start();
    }).catch(() => {});
    return () => {
      active = false;
      pulse.stop();
      recoveryPulse.setValue(0);
    };
  }, [showRecovery, recoveryPulse]);

  const finishEditing = () => {
    if (!editingRef.current) return;
    editingRef.current = false;
    setIsEditing(false);
    onFocusChange?.(false);
  };
  useEffect(() => {
    if (!isEditing) return;
    const ios = Platform.OS === 'ios';
    let keyboardShown = false;
    const showListener = ios ? Keyboard.addListener('keyboardWillShow', () => { keyboardShown = true; }) : undefined;
    // Android can hide the IME without blurring the input. Do not reset the
    // draft here: keyboard dismissal can also happen during URL submission.
    const hideListener = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => {
      // iOS can deliver a hide event from the previous responder before this field gains focus.
      if (ios && !keyboardShown) return;
      finishEditing();
      inputRef.current?.blur();
    });
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      showListener?.remove();
      hideListener.remove();
    };
  }, [isEditing, onFocusChange]);
  useEffect(() => {
    if (isEditing && (!canNavigate || !currentUrl)) {
      finishEditing();
      Keyboard.dismiss();
    }
  }, [isEditing, canNavigate, currentUrl]);

  const beginEditing = () => {
    setUrlInputValue(currentUrl);
    editingRef.current = true;
    setIsEditing(true);
    onFocusChange?.(true);
  };
  if (!currentUrl && (isHost || isFollowingHost)) return null;
  const submit = () => {
    inputRef.current?.blur();
    Keyboard.dismiss();
    onSubmit();
    finishEditing();
  };
  const cancel = () => {
    inputRef.current?.blur();
    Keyboard.dismiss();
    setUrlInputValue(currentUrl);
    finishEditing();
  };
  const switchSource = () => {
    if (!onToggleFollowing) return;
    setSourceChoicesOpen(false);
    onToggleFollowing();
    if (isFollowingHost && browseHint === 'address') beginEditing();
  };
  const isMemberFollowing = !isHost && isFollowingHost;
  const isMemberBrowsing = !isHost && !isFollowingHost;
  const followIconColor = sourceHighlighted ? APP_ACCENT : '#9296a2';
  const SourceChevron = sourceChoicesOpen ? ChevronUp : ChevronDown;
  const followButton = isMemberFollowing && <TouchableOpacity testID="跟随房主徽章按钮"
    accessibilityRole="button" accessibilityLabel={showFollowStatus ? '跟随房主中' : '自己找视频'}
    accessibilityState={showFollowStatus ? { expanded: sourceChoicesOpen } : undefined}
    accessibilityHint={showFollowStatus ? '查看网页跟随选项' : '可以换个网页找同一部或同一集，播放进度仍跟随房主'}
    style={styles.followTrigger} activeOpacity={0.65} onPress={() => {
      if (showFollowStatus) setSourceChoicesOpen(open => !open);
      else switchSource();
    }}>
    <View style={[
      styles.followSurface,
      showFollowStatus && sourceChoicesOpen && styles.followSurfaceOpen,
      sourceHighlighted && styles.sourceButtonEmphasis,
    ]}>
      {showRecovery && <Animated.View pointerEvents="none" style={[styles.followPulse, { opacity: recoveryPulse }]} />}
      {showFollowStatus ? <View style={styles.sourceDot} /> : <Compass size={13} color={followIconColor} />}
      <Text style={[styles.followText, sourceHighlighted && styles.sourceTextEmphasis]} numberOfLines={1}>
        {showFollowStatus ? '跟随房主' : '自己找视频'}
      </Text>
      {showFollowStatus && <SourceChevron size={12} color={followIconColor} />}
    </View>
  </TouchableOpacity>;

  return (
    <View testID="浏览器导航栏">
      {!isEditing && <>
        {renderPlayback?.()}
        {searchSwitcher && (searchSwitcher.sources.length > 1 || Boolean(searchSwitcher.onOpenDiscover)) && canNavigate && (
          <View style={styles.searchSwitchRow} testID="搜索换源条">
            <View style={styles.searchSwitchLabel}>
              <Search size={12} color="#fb923c" />
              <Text style={styles.searchSwitchQuery} numberOfLines={1}>
                换源搜「{searchSwitcher.query}」
              </Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              style={styles.searchSwitchScroll}
              contentContainerStyle={styles.searchSwitchChips}
            >
              {searchSwitcher.sources.map(source => {
                const active = source.id === searchSwitcher.activeSourceId;
                return (
                  <TouchableOpacity
                    key={source.id}
                    testID={`换源-${source.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`切换到 ${source.name} 搜索 ${searchSwitcher.query}`}
                    accessibilityState={{ selected: active }}
                    style={[styles.searchSwitchChip, active && styles.searchSwitchChipActive]}
                    onPress={() => searchSwitcher.onSelectSource(source)}
                    activeOpacity={0.72}
                  >
                    <View style={[styles.searchSwitchDot, { backgroundColor: source.color || '#F97316' }]} />
                    <Text style={[styles.searchSwitchChipText, active && styles.searchSwitchChipTextActive]} numberOfLines={1}>
                      {source.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
              {searchSwitcher.onOpenDiscover ? (
                <TouchableOpacity
                  testID="换源-添加站点"
                  accessibilityRole="button"
                  accessibilityLabel="添加站点"
                  accessibilityHint="打开常用网址导航"
                  style={styles.searchSwitchMoreChip}
                  onPress={searchSwitcher.onOpenDiscover}
                  activeOpacity={0.72}
                >
                  <Plus size={11} color="#FDBA74" strokeWidth={2.3} />
                  <Text style={styles.searchSwitchMoreChipText} numberOfLines={1}>
                    添加站点
                  </Text>
                </TouchableOpacity>
              ) : null}
            </ScrollView>
            <TouchableOpacity
              testID="关闭搜索换源条"
              accessibilityRole="button"
              accessibilityLabel="关闭换源搜索条"
              style={styles.searchSwitchDismiss}
              onPress={searchSwitcher.onDismiss}
              hitSlop={6}
              activeOpacity={0.65}
            >
              <X size={14} color="#9296a2" />
            </TouchableOpacity>
          </View>
        )}
        {isMemberFollowing && showFollowStatus && sourceChoicesOpen && <View style={[styles.sourceRow, styles.sourceChoices]} testID="网页跟随选项">
          <View style={styles.sourceCopy}>
            <Text style={styles.sourceText}>可换个网页找同一部或同一集</Text>
            <Text style={styles.sourceDetail}>只影响你这边，播放进度仍跟房主</Text>
          </View>
          <TouchableOpacity style={styles.sourceButton} accessibilityRole="button" accessibilityLabel="自己找视频"
            onPress={switchSource} activeOpacity={0.65} testID="选择自己找视频">
            <View style={[styles.sourceButtonSurface, styles.sourceButtonEmphasis]}>
              <Text style={[styles.sourceButtonText, styles.sourceTextEmphasis]}>自己找视频</Text>
            </View>
          </TouchableOpacity>
        </View>}
        {isMemberFollowing && (retryVideo || browseHint) && <View style={[styles.sourceRow, styles.sourceNotice]}>
          <View style={styles.sourceCopy} accessibilityLiveRegion="polite">
            {retryVideo && <Text style={styles.sourceText} testID="浏览器视频恢复提示">暂未找到房主的视频</Text>}
            {browseHint && <Text style={retryVideo ? styles.sourceDetail : styles.sourceText}>可自己打开网页，进度仍跟房主</Text>}
          </View>
          {retryVideo && <TouchableOpacity style={styles.retryButton} onPress={retryVideo} testID="player-retry-media"
            accessibilityRole="button" accessibilityLabel="重试切换视频" activeOpacity={0.65}>
            <Text style={styles.retryText}>重试</Text>
          </TouchableOpacity>}
        </View>}
        {isMemberBrowsing && <View style={[styles.sourceRow, styles.sourceBrowsing]}>
          <View style={styles.sourceCopy} accessibilityLiveRegion="polite">
            <View style={styles.sourceStatus}>
              <View style={[styles.sourceDot, styles.sourceDotOwn]} />
              <Text style={styles.sourceText}>自己选网页</Text>
            </View>
            <Text style={styles.sourceDetail}>播放进度跟随房主</Text>
          </View>
          <TouchableOpacity testID="自由浏览徽章按钮" accessibilityRole="button" accessibilityLabel="回到房主页面"
            accessibilityHint="打开房主当前的网页并恢复页面跟随" style={styles.sourceButton} activeOpacity={0.65}
            onPress={switchSource}>
            <View style={[styles.sourceButtonSurface, styles.returnHostSurface]}>
              <CornerUpLeft size={13} color={APP_ACCENT} />
              <Text style={[styles.sourceButtonText, styles.sourceTextEmphasis]}>回到房主页面</Text>
            </View>
          </TouchableOpacity>
        </View>}
      </>}
      {!!currentUrl && <View style={styles.browserToolbar}>
        {!isEditing && (canNavigate ? <>
          <TouchableOpacity testID="后退按钮" accessibilityLabel="后退" accessibilityRole="button"
            style={styles.compactIconButton} hitSlop={4} onPress={onGoBack} activeOpacity={0.5}>
            <ChevronLeft color="#b0b4bf" size={22} />
          </TouchableOpacity>
          <TouchableOpacity testID="返回主页按钮" accessibilityLabel="返回首页" accessibilityRole="button"
            style={styles.compactIconButton} hitSlop={4} onPress={onHome} activeOpacity={0.5}>
            <House color="#b0b4bf" size={20} />
          </TouchableOpacity>
        </> : followButton)}
        <View style={styles.address}>
          <View pointerEvents="none" style={[styles.addressFill, isEditing && styles.addressFillEditing]} />
          {canNavigate && <Search size={15} color={isEditing ? '#fb923c' : '#787e8c'} style={styles.searchIcon} />}
          {isEditing ? <TextInput ref={inputRef} testID="浏览器网址输入框" accessibilityLabel="浏览器网址输入框"
            style={styles.input} value={urlInputValue} onChangeText={setUrlInputValue}
            onBlur={finishEditing} onSubmitEditing={submit} returnKeyType="go" submitBehavior="blurAndSubmit"
            autoCapitalize="none" autoCorrect={false} selectTextOnFocus
            placeholder="输入网址或搜索关键词" placeholderTextColor="#787e8c" /> :
            <TouchableOpacity testID="浏览器网址输入框" accessibilityRole="button"
              accessibilityLabel="浏览器网址输入框" accessibilityHint={canNavigate ? `当前网址 ${browserAddressLabel(currentUrl)}，点击编辑` : `当前网址 ${browserAddressLabel(currentUrl)}，点击了解如何打开其他网页`}
              onPress={canNavigate ? beginEditing : onAddressBlocked}
              style={[styles.addressDisplay, !canNavigate && styles.addressDisplayFollowing]} activeOpacity={0.6}>
              <Text style={styles.addressText} numberOfLines={1} ellipsizeMode="middle">{browserAddressLabel(currentUrl)}</Text>
            </TouchableOpacity>}
          {isEditing ? <TouchableOpacity testID="前往网址按钮" accessibilityLabel="前往网址" accessibilityRole="button"
            style={styles.iconButton} onPress={submit} activeOpacity={0.6}>
            <View style={styles.goSurface}><ArrowRight size={18} color="#fff" /></View>
          </TouchableOpacity> : <TouchableOpacity testID="刷新页面按钮" accessibilityLabel="刷新页面" accessibilityRole="button"
            style={styles.iconButton} onPress={onReload} activeOpacity={0.5}>
            <RotateCw size={18} color="#9296a2" />
          </TouchableOpacity>}
        </View>
        {isEditing ? <TouchableOpacity testID="取消网址编辑按钮" accessibilityLabel="取消网址编辑" accessibilityRole="button"
          style={styles.cancelButton} onPress={cancel} activeOpacity={0.6}><Text style={styles.cancelText}>取消</Text></TouchableOpacity> : <>
          {onLandscapeBrowse ? (
            <TouchableOpacity
              testID="横屏浏览网页按钮"
              accessibilityRole="button"
              accessibilityLabel="横屏浏览网页"
              accessibilityHint="旋转为横屏完整浏览电脑版网页"
              style={styles.compactIconButton}
              hitSlop={4}
              onPress={onLandscapeBrowse}
              activeOpacity={0.6}
            >
              <RotateToLandscapeIcon color="#c9cdd7" size={20} />
            </TouchableOpacity>
          ) : null}
          {pinSite ? (
            <TouchableOpacity
              testID="browser-pin-site"
              accessibilityRole="button"
              accessibilityLabel={pinSite.pinned ? '管理已固定到首页的网站' : '固定当前网站到首页'}
              accessibilityState={{ selected: pinSite.pinned }}
              style={styles.compactIconButton}
              hitSlop={4}
              onPress={pinSite.onPress}
              activeOpacity={0.6}
            >
              <View style={[styles.pinSurface, pinSite.pinned && styles.pinSurfaceActive]}>
                <Pin
                  size={18}
                  strokeWidth={1.85}
                  color={pinSite.pinned ? APP_ACCENT : '#b0b4bf'}
                  fill={pinSite.pinned ? APP_ACCENT : 'none'}
                />
              </View>
            </TouchableOpacity>
          ) : null}
        </>}
      </View>}
    </View>
  );
}

const styles = StyleSheet.create({
  browserToolbar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 2, backgroundColor: APP_BACKGROUND },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  compactIconButton: { width: 38, height: 44, alignItems: 'center', justifyContent: 'center' },
  followTrigger: { height: 44, justifyContent: 'center', marginRight: 6, flexShrink: 0 },
  followSurface: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 34, paddingHorizontal: 10, borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' },
  followSurfaceOpen: { backgroundColor: 'rgba(255,255,255,0.11)', borderColor: 'rgba(255,255,255,0.22)' },
  followPulse: { position: 'absolute', top: -3, right: -3, bottom: -3, left: -3, borderRadius: 15, borderWidth: 2, borderColor: APP_ACCENT },
  followText: { color: '#d5d8e1', fontSize: 12.5, fontWeight: '600' },
  address: { flex: 1, minWidth: 0, height: 44, flexDirection: 'row', alignItems: 'center' },
  addressFill: { position: 'absolute', left: 0, right: 0, top: 5, bottom: 5, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.06)' },
  addressFillEditing: { backgroundColor: 'rgba(255,255,255,0.09)', borderWidth: 1, borderColor: 'rgba(251,146,60,0.3)' },
  searchIcon: { marginLeft: 10, marginRight: 7 },
  addressDisplay: { flex: 1, minWidth: 0, height: 44, justifyContent: 'center' },
  addressDisplayFollowing: { paddingLeft: 12 },
  addressText: { color: '#aeb3be', fontSize: 13 },
  input: { flex: 1, minWidth: 0, height: 44, paddingHorizontal: 0, paddingVertical: 0, color: '#eef0f4', fontSize: 14 },
  goSurface: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#f97316', alignItems: 'center', justifyContent: 'center' },
  pinSurface: { width: 32, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  pinSurfaceActive: { backgroundColor: appControlColors.watchControls.accentSurface },
  cancelButton: { minWidth: 48, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: 4 },
  cancelText: { color: '#c9cdd7', fontSize: 14 },
  sourceRow: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.08)',
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.08)' },
  sourceChoices: { backgroundColor: 'rgba(255,255,255,0.04)' },
  sourceNotice: { backgroundColor: 'rgba(255,255,255,0.03)' },
  sourceBrowsing: { backgroundColor: 'rgba(249,115,22,0.07)', borderTopColor: 'rgba(249,115,22,0.16)', borderBottomColor: 'rgba(249,115,22,0.16)' },
  sourceCopy: { flex: 1, paddingVertical: 5 },
  sourceStatus: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sourceDot: { width: 6, height: 6, borderRadius: 3, flexShrink: 0, backgroundColor: '#34d399' },
  sourceDotOwn: { backgroundColor: APP_ACCENT },
  sourceText: { flexShrink: 1, color: '#d5d8e1', fontSize: 12.5 },
  sourceDetail: { color: '#9296a2', fontSize: 11, marginTop: 1 },
  sourceButton: { maxWidth: '48%', minHeight: 42, paddingVertical: 4, justifyContent: 'center' },
  sourceButtonSurface: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 30, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 15,
    borderWidth: 1, borderColor: '#ffffff26' },
  sourceButtonEmphasis: { borderColor: APP_ACCENT, backgroundColor: APP_ACCENT + '1A' },
  returnHostSurface: { borderColor: 'rgba(249,115,22,0.4)', backgroundColor: 'rgba(249,115,22,0.12)' },
  sourceButtonText: { flexShrink: 1, color: '#c9cdd7', fontSize: 12.5, fontWeight: '600' },
  sourceTextEmphasis: { color: APP_ACCENT },
  retryButton: { minHeight: 42, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  retryText: { color: APP_ACCENT, fontSize: 13, fontWeight: '600' },
  searchSwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 40,
    paddingLeft: 12,
    paddingRight: 6,
    paddingVertical: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  searchSwitchLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: 118,
    flexShrink: 0,
  },
  searchSwitchQuery: {
    color: '#c9cdd7',
    fontSize: 11.5,
    fontWeight: '500',
  },
  searchSwitchScroll: {
    flex: 1,
    minWidth: 0,
  },
  searchSwitchChips: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingRight: 4,
  },
  searchSwitchChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 28,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  searchSwitchChipActive: {
    backgroundColor: 'rgba(249, 115, 22, 0.16)',
    borderColor: 'rgba(249, 115, 22, 0.5)',
  },
  searchSwitchDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  searchSwitchChipText: {
    color: '#aeb3be',
    fontSize: 11.5,
    fontWeight: '500',
  },
  searchSwitchChipTextActive: {
    color: '#fff',
    fontWeight: '600',
  },
  searchSwitchMoreChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 28,
    paddingHorizontal: 9,
    borderRadius: 14,
    backgroundColor: 'rgba(249, 115, 22, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(249, 115, 22, 0.28)',
  },
  searchSwitchMoreChipText: {
    color: '#FDBA74',
    fontSize: 11.5,
    fontWeight: '600',
  },
  searchSwitchDismiss: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
});
