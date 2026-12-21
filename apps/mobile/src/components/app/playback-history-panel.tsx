import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Check, ChevronLeft, Clock, Film, ImagePlus, LockKeyhole, Play, Trash2 } from 'lucide-react-native';
import {
  cleanHistoryTitle,
  clearPlaybackHistory,
  getRecentPlaybackList,
  historySiteName,
  isHistorySiteIcon,
  removeHistoryItem,
  type PlaybackHistoryItem,
} from '../../services/playback-history';
import { showConfirm } from '../../store/useDialogStore';
import { useRoomStore } from '../../store/useRoomStore';
import { APP_BACKGROUND, appControlColors as colors } from '../../theme/colors';
import { formatTime } from '../../utils/time';
import { AppButton, AppIconButton } from './app-ui';
import { ViewingMemoryEditor } from './viewing-memory-editor';
import type { ViewingMemorySource } from '../../webview/viewing-memory-artwork';

function formatHistoryWhen(ts: number, now = Date.now()): string {
  if (!Number.isFinite(ts) || ts <= 0) return '';
  const diffMs = Math.max(0, now - ts);
  if (diffMs < 60_000) return '刚刚';
  if (diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)} 分钟前`;
  const target = new Date(ts);
  const current = new Date(now);
  const startToday = new Date(current.getFullYear(), current.getMonth(), current.getDate()).getTime();
  const hh = String(target.getHours()).padStart(2, '0');
  const mm = String(target.getMinutes()).padStart(2, '0');
  if (ts >= startToday) return `今天 ${hh}:${mm}`;
  if (ts >= startToday - 86_400_000) return `昨天 ${hh}:${mm}`;
  if (target.getFullYear() === current.getFullYear()) {
    return `${target.getMonth() + 1}月${target.getDate()}日`;
  }
  return `${target.getFullYear()}.${target.getMonth() + 1}.${target.getDate()}`;
}

function historyBucket(ts: number, now = Date.now()): '今天' | '昨天' | '更早' {
  const current = new Date(now);
  const startToday = new Date(current.getFullYear(), current.getMonth(), current.getDate()).getTime();
  if (ts >= startToday) return '今天';
  if (ts >= startToday - 86_400_000) return '昨天';
  return '更早';
}

function computeProgressRatio(item: PlaybackHistoryItem): number {
  if (item.isFinished) return 1;
  if (item.duration > 0 && item.currentTime > 0) {
    return Math.min(1, Math.max(0, item.currentTime / item.duration));
  }
  if (item.progressPercent > 0) {
    return Math.min(1, Math.max(0, item.progressPercent / 100));
  }
  return 0;
}

function HistorySiteBadge({ item, size = 'md' }: { item: PlaybackHistoryItem; size?: 'sm' | 'md' }) {
  const [failed, setFailed] = useState(false);
  const site = historySiteName(item.url);
  const isFinished = Boolean(item.isFinished);
  const hasIcon = !failed && isHistorySiteIcon(item.siteIcon);
  if (size === 'sm') {
    return (
      <View style={styles.heroSiteMark} accessibilityLabel={site}>
        {hasIcon ? (
          <ExpoImage testID="history-site-icon" source={{ uri: item.siteIcon }} style={styles.heroSiteImage} contentFit="contain" cachePolicy="memory-disk" transition={120} onError={() => setFailed(true)} />
        ) : (
          <Film size={13} color={colors.accent} strokeWidth={1.9} />
        )}
      </View>
    );
  }
  return (
    <View style={[styles.posterTile, isFinished && styles.posterTileDone]} accessibilityLabel={site}>
      {hasIcon ? (
        <ExpoImage testID="history-site-icon" source={{ uri: item.siteIcon }} style={styles.siteImage} contentFit="contain" cachePolicy="memory-disk" transition={120} onError={() => setFailed(true)} />
      ) : isFinished ? (
        <Check size={17} strokeWidth={2.2} color={colors.done} />
      ) : (
        <Text style={styles.siteLetter}>{site === '本地视频' ? '影' : Array.from(site)[0]?.toUpperCase() || '影'}</Text>
      )}
    </View>
  );
}

function ProgressTrack({ ratio, done, height = 3 }: { ratio: number; done?: boolean; height?: number }) {
  const clamped = Math.min(1, Math.max(0, ratio));
  return (
    <View style={[styles.track, { height }]}>
      <View style={[styles.fill, done && styles.fillDone, { width: `${Math.max(clamped > 0 ? 4 : 0, clamped * 100)}%` }]} />
    </View>
  );
}

export function PlaybackHistoryPanel({
  active,
  onBack,
  onPlay,
  backLabel = '返回我的',
}: {
  active: boolean;
  onBack: () => void;
  onPlay: (item: PlaybackHistoryItem) => void;
  backLabel?: string;
}) {
  const [items, setItems] = useState<PlaybackHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [managing, setManaging] = useState(false);
  const [poster, setPoster] = useState<ViewingMemorySource | null>(null);

  useEffect(() => {
    if (!active) {
      setPoster(null);
      setManaging(false);
      return;
    }
    let alive = true;
    setLoading(true);
    void getRecentPlaybackList(20).then(list => {
      if (alive) {
        setItems(list);
        setLoading(false);
      }
    });
    return () => { alive = false; };
  }, [active]);

  const notify = (msg: string) => useRoomStore.getState().showToast(msg);

  const handleDeleteOne = (item: PlaybackHistoryItem) => {
    const title = cleanHistoryTitle(item.title, item.url);
    showConfirm({
      title: '删除这条记录',
      message: `从观看历史中移除「${title}」？`,
      confirmText: '删除',
      cancelText: '取消',
      type: 'danger',
      onConfirm: async () => {
        await removeHistoryItem(item.url);
        setItems(prev => {
          const next = prev.filter(entry => entry.url !== item.url);
          if (!next.length) setManaging(false);
          return next;
        });
        notify('已删除记录');
      },
    });
  };

  const handleClearAll = () => {
    showConfirm({
      title: '清空观看历史',
      message: '将清除本机全部观看记录，清除后无法恢复。',
      confirmText: '确认清空',
      cancelText: '取消',
      type: 'danger',
      icon: 'alert',
      onConfirm: async () => {
        await clearPlaybackHistory();
        setItems([]);
        setManaging(false);
        notify('观看历史已清空');
      },
    });
  };

  const [featured, restGrouped] = useMemo(() => {
    if (!items.length) return [null, [] as Array<{ label: string; entries: Array<{ item: PlaybackHistoryItem; index: number }> }>];
    const [head, ...tail] = items;
    const now = Date.now();
    const groups = new Map<string, Array<{ item: PlaybackHistoryItem; index: number }>>();
    tail.forEach((item, offset) => {
      const label = historyBucket(item.updatedAt, now);
      const bucket = groups.get(label) ?? [];
      bucket.push({ item, index: offset + 1 });
      groups.set(label, bucket);
    });
    const order: Array<'今天' | '昨天' | '更早'> = ['今天', '昨天', '更早'];
    const ordered = order
      .map(label => ({ label, entries: groups.get(label) ?? [] }))
      .filter(group => group.entries.length > 0);
    return [head, ordered];
  }, [items]);

  const featuredTitle = featured ? cleanHistoryTitle(featured.title, featured.url) : '';
  const featuredRatio = featured ? computeProgressRatio(featured) : 0;

  return (
    <View style={styles.container}>
      <View style={styles.nav}>
        <AppIconButton label={backLabel} icon={ChevronLeft} color={colors.accent} onPress={onBack} testID="history-back" />
        <Text style={styles.navTitle} numberOfLines={1}>观看历史</Text>
        {items.length > 0 && (
          <View style={styles.navActions}>
            {managing && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="清空全部观看历史"
                onPress={handleClearAll}
                style={({ pressed }) => [styles.navTextBtn, pressed && styles.pressed]}
              >
                <Text style={styles.navDangerText}>清空</Text>
              </Pressable>
            )}
            <Pressable
              testID="history-manage-toggle"
              accessibilityRole="button"
              accessibilityLabel={managing ? '完成管理' : '管理观看历史'}
              onPress={() => setManaging(v => !v)}
              style={({ pressed }) => [styles.navPillBtn, managing && styles.navPillBtnActive, pressed && styles.pressed]}
            >
              <Text style={[styles.navPillText, managing && styles.navPillTextActive]}>{managing ? '完成' : '管理'}</Text>
            </Pressable>
          </View>
        )}
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : !featured ? (
        <View style={styles.center}>
          <View style={styles.emptyOrb}>
            <Clock size={28} color={colors.accent} strokeWidth={1.8} />
          </View>
          <Text style={styles.emptyTitle}>还没有观看记录</Text>
          <Text style={styles.emptyDesc}>看过电影或剧集后，播放进度会自动留在这里，下次点开接着看</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.pageHead}>
            <Text accessibilityRole="header" style={styles.pageTitle}>最近看过</Text>
            <View style={styles.localMeta}>
              <LockKeyhole size={12} color={colors.muted} />
              <Text style={styles.metaText}>仅保存在本机 · 共 {items.length} 条</Text>
            </View>
          </View>

          {/* Featured latest watch card */}
          <View style={styles.heroCard}>
            <View pointerEvents="none" style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants">
              <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
                <Defs>
                  <LinearGradient id="historyHeroBg" x1="0%" y1="0%" x2="100%" y2="100%">
                    <Stop offset="0" stopColor="#312120" stopOpacity={1} />
                    <Stop offset="0.52" stopColor="#201820" stopOpacity={1} />
                    <Stop offset="1" stopColor="#15151D" stopOpacity={1} />
                  </LinearGradient>
                  <RadialGradient id="historyHeroGlow" cx="92%" cy="10%" rx="60%" ry="70%">
                    <Stop offset="0" stopColor="#FF9F5A" stopOpacity={0.22} />
                    <Stop offset="1" stopColor="#FF9F5A" stopOpacity={0} />
                  </RadialGradient>
                </Defs>
                <Rect width="100%" height="100%" fill="url(#historyHeroBg)" />
                <Rect width="100%" height="100%" fill="url(#historyHeroGlow)" />
              </Svg>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`继续观看 ${featuredTitle}`}
              onPress={() => onPlay(featured)}
              android_ripple={{ color: '#FFFFFF18' }}
              style={({ pressed }) => [styles.heroTouch, pressed && styles.pressed]}
            >
              <View style={styles.heroTopRow}>
                <View style={[styles.heroTag, featured.isFinished && styles.heroTagDone]}>
                  {featured.isFinished ? (
                    <Check size={12} color={colors.done} strokeWidth={2.4} />
                  ) : (
                    <Play size={11} color={colors.paper} fill={colors.paper} />
                  )}
                  <Text style={[styles.heroTagText, featured.isFinished && styles.heroTagTextDone]}>
                    {featured.isFinished ? '最近看完' : '继续观看'}
                  </Text>
                </View>
                <View style={styles.heroSourceRow}>
                  <HistorySiteBadge item={featured} size="sm" />
                  <Text style={styles.heroSourceText} numberOfLines={1}>
                    {historySiteName(featured.url)}
                    {featured.updatedAt ? ` · ${formatHistoryWhen(featured.updatedAt)}` : ''}
                  </Text>
                </View>
              </View>

              <Text style={styles.heroTitle} numberOfLines={2}>{featuredTitle}</Text>

              <View style={styles.heroProgressWrap}>
                {(featuredRatio > 0 || featured.isFinished) && (
                  <ProgressTrack ratio={featuredRatio} done={featured.isFinished} height={3.5} />
                )}
                <View style={styles.heroTimeRow}>
                  <Text style={[styles.heroTimeText, featured.isFinished && styles.heroTimeDone]}>
                    {featured.isFinished
                      ? '已看完'
                      : featured.currentTime > 0
                        ? `上次看到 ${formatTime(featured.currentTime)}`
                        : '点击继续观看'}
                  </Text>
                  {featured.duration > 0 && !featured.isFinished && (
                    <Text style={styles.heroDurationText}>共 {formatTime(featured.duration)}</Text>
                  )}
                </View>
              </View>
            </Pressable>

            <View style={styles.heroActions}>
              <AppButton
                icon={Play}
                label={featured.isFinished ? '再看一遍' : '继续播放'}
                tone="primary"
                onPress={() => onPlay(featured)}
                testID="history-hero-play"
              />
              <AppButton
                icon={ImagePlus}
                label="纪念海报"
                tone="quiet"
                testID="history-poster-0"
                onPress={() => setPoster({ kind: 'history', title: featured.title ? featuredTitle : '', date: featured.updatedAt })}
              />
              {managing && (
                <AppIconButton
                  label={`删除 ${featuredTitle}`}
                  icon={Trash2}
                  color="#F08A8E"
                  onPress={() => handleDeleteOne(featured)}
                />
              )}
            </View>
          </View>

          {/* Grouped remaining items */}
          {restGrouped.map(group => (
            <View key={group.label} style={styles.sectionBlock}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>{group.label}</Text>
                <Text style={styles.sectionCount}>{group.entries.length} 条</Text>
              </View>
              <View style={styles.groupCard}>
                {group.entries.map(({ item, index }, idx) => {
                  const title = cleanHistoryTitle(item.title, item.url);
                  const ratio = computeProgressRatio(item);
                  const when = formatHistoryWhen(item.updatedAt);
                  const metaLine = [
                    historySiteName(item.url),
                    item.isFinished ? '已看完' : item.currentTime > 0 ? `看到 ${formatTime(item.currentTime)}` : '待续播',
                    when,
                  ].filter(Boolean).join(' · ');
                  return (
                    <View key={item.url}>
                      {idx > 0 && <View style={styles.divider} />}
                      <View style={styles.rowWrap}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`继续观看 ${title}`}
                          onPress={() => onPlay(item)}
                          android_ripple={{ color: '#FFFFFF12' }}
                          style={({ pressed }) => [styles.rowPlay, pressed && styles.pressed]}
                        >
                          <HistorySiteBadge item={item} />
                          <View style={styles.rowCopy}>
                            <Text style={styles.rowTitle} numberOfLines={2}>{title}</Text>
                            <Text style={[styles.rowMeta, item.isFinished && styles.rowMetaDone]} numberOfLines={1}>{metaLine}</Text>
                            {ratio > 0 && !item.isFinished && (
                              <View style={styles.rowTrackWrap}>
                                <ProgressTrack ratio={ratio} height={2.5} />
                              </View>
                            )}
                          </View>
                        </Pressable>

                        {managing ? (
                          <AppIconButton
                            label={`删除 ${title}`}
                            icon={Trash2}
                            color="#F08A8E"
                            onPress={() => handleDeleteOne(item)}
                          />
                        ) : (
                          <View style={styles.rowTrailing}>
                            <Pressable
                              testID={`history-poster-${index}`}
                              accessibilityRole="button"
                              accessibilityLabel={`生成海报 ${title}`}
                              onPress={() => setPoster({ kind: 'history', title: item.title ? title : '', date: item.updatedAt })}
                              hitSlop={6}
                              style={({ pressed }) => [styles.posterBtn, pressed && styles.pressed]}
                            >
                              <ImagePlus size={15} color={colors.warmMuted} strokeWidth={1.85} />
                            </Pressable>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`播放 ${title}`}
                              onPress={() => onPlay(item)}
                              hitSlop={6}
                              style={({ pressed }) => [styles.playDisc, pressed && styles.pressed]}
                            >
                              <Play size={12.5} color={colors.paper} fill={colors.paper} />
                            </Pressable>
                          </View>
                        )}
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          ))}
        </ScrollView>
      )}

      {active && poster && <ViewingMemoryEditor source={poster} onClose={() => setPoster(null)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: APP_BACKGROUND },
  nav: {
    minHeight: 56,
    paddingLeft: 8,
    paddingRight: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  navTitle: { flex: 1, minWidth: 0, color: colors.ink, fontSize: 16, fontWeight: '600' },
  navActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  navTextBtn: { paddingHorizontal: 8, paddingVertical: 6 },
  navDangerText: { color: '#F08A8E', fontSize: 13, fontWeight: '600' },
  navPillBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  navPillBtnActive: {
    backgroundColor: 'rgba(255, 194, 153, 0.16)',
    borderColor: 'rgba(255, 194, 153, 0.36)',
  },
  navPillText: { color: colors.warmMuted, fontSize: 12.5, fontWeight: '600' },
  navPillTextActive: { color: colors.accent },
  content: { paddingHorizontal: 18, paddingTop: 6, paddingBottom: 32, gap: 16 },
  pageHead: { gap: 4 },
  pageTitle: { color: colors.ink, fontSize: 28, fontWeight: '800', lineHeight: 36 },
  localMeta: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: { color: colors.muted, fontSize: 12, lineHeight: 17 },

  heroCard: {
    borderRadius: 20,
    borderCurve: 'continuous',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 184, 128, 0.24)',
    backgroundColor: '#1E181D',
  },
  heroTouch: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 14, gap: 11 },
  heroTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  heroTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(249, 115, 22, 0.2)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 194, 153, 0.38)',
  },
  heroTagDone: {
    backgroundColor: 'rgba(166, 219, 191, 0.14)',
    borderColor: 'rgba(166, 219, 191, 0.34)',
  },
  heroTagText: { color: colors.paper, fontSize: 11, fontWeight: '700' },
  heroTagTextDone: { color: colors.done },
  heroSourceRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  heroSiteMark: {
    width: 20,
    height: 20,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroSiteImage: { width: 14, height: 14 },
  heroSourceText: { color: colors.warmMuted, fontSize: 11.5, flexShrink: 1 },
  heroTitle: { color: colors.ink, fontSize: 20, fontWeight: '800', lineHeight: 27 },
  heroProgressWrap: { gap: 6 },
  heroTimeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  heroTimeText: { color: colors.warmMuted, fontSize: 12, fontWeight: '500', fontVariant: ['tabular-nums'] },
  heroTimeDone: { color: colors.done },
  heroDurationText: { color: colors.muted, fontSize: 11.5, fontVariant: ['tabular-nums'] },
  heroActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    paddingBottom: 16,
    paddingTop: 2,
  },

  sectionBlock: { gap: 8 },
  sectionHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 2 },
  sectionTitle: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  sectionCount: { color: colors.muted, fontSize: 11.5, fontVariant: ['tabular-nums'] },
  groupCard: {
    backgroundColor: '#15151C',
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
  },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 70, backgroundColor: colors.line },
  rowWrap: { flexDirection: 'row', alignItems: 'center', paddingRight: 12 },
  rowPlay: {
    flex: 1,
    minWidth: 0,
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  posterTile: {
    width: 42,
    height: 50,
    borderRadius: 11,
    borderCurve: 'continuous',
    backgroundColor: '#261E24',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 188, 149, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  posterTileDone: {
    backgroundColor: '#182622',
    borderColor: 'rgba(166, 219, 191, 0.26)',
  },
  siteImage: { width: 24, height: 24 },
  siteLetter: { color: colors.accent, fontSize: 18, fontWeight: '700' },
  rowCopy: { flex: 1, minWidth: 0, gap: 4 },
  rowTitle: { color: colors.ink, fontSize: 14.5, fontWeight: '600', lineHeight: 20 },
  rowMeta: { color: colors.muted, fontSize: 11.5, lineHeight: 16, fontVariant: ['tabular-nums'] },
  rowMetaDone: { color: '#9BCBB2' },
  rowTrackWrap: { marginTop: 2, maxWidth: 180 },
  rowTrailing: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  posterBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.09)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playDisc: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 220, 191, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 194, 153, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  track: { backgroundColor: 'rgba(255, 236, 219, 0.16)', borderRadius: 99, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.accent, borderRadius: 99 },
  fillDone: { backgroundColor: colors.done },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, gap: 10 },
  emptyOrb: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#231B21',
    borderWidth: 1,
    borderColor: 'rgba(255, 194, 153, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  emptyDesc: { color: colors.muted, fontSize: 13, lineHeight: 20, textAlign: 'center' },
  pressed: { opacity: 0.76 },
});
