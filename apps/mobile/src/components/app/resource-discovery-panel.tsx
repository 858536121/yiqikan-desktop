import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Keyboard, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { ArrowUpRight, Check, ChevronLeft, Copy, Mail, Plus } from 'lucide-react-native';
import { GlobeSimple } from 'phosphor-react-native/src/icons/GlobeSimple';
import * as Clipboard from 'expo-clipboard';
import { DEVELOPER_EMAIL } from '../../services/help-feedback';
import {
  addCustomSite,
  extractRootSiteUrl,
  findPinnedSiteForUrl,
  loadCustomSites,
  pickSiteColor,
  removeCustomSite,
  useCustomSites,
} from '../../services/custom-sites';
import { useRoomStore } from '../../store/useRoomStore';
import { haptics } from '../../services/haptics';
import { mobileTelemetry } from '../../services/telemetry';
import { getRecentPlaybackList } from '../../services/playback-history';
import {
  buildPlaybackIconMap,
  findCachedLocalSiteIcon,
  useResolvedSiteIcon,
} from '../../services/site-icon-resolver';
import { APP_BACKGROUND, appControlColors as colors } from '../../theme/colors';
import { AppActionSheet, AppButton, AppIconButton } from './app-ui';
import {
  loadResourceCatalog,
  resourceRequestMessage,
  type DirectorySite,
  type DiscoveryCatalog,
} from '../../services/resource-discovery';

export function ResourceDiscoveryPanel({
  onClose,
  onOpen,
  registerBack,
}: {
  onClose: () => void;
  onOpen: (url: string) => void;
  registerBack: (back: (() => void) | null) => void;
}) {
  const [catalog, setCatalog] = useState<DiscoveryCatalog>();
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [takedownSheetOpen, setTakedownSheetOpen] = useState(false);
  const [playbackIcons, setPlaybackIcons] = useState<Map<string, string>>(() => new Map());
  const customSites = useCustomSites(state => state.data.sites);
  const recentSites = useCustomSites(state => state.recentSites);

  useEffect(() => {
    void loadCustomSites();
    let active = true;
    void getRecentPlaybackList()
      .then(list => {
        if (active) setPlaybackIcons(buildPlaybackIconMap(list));
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    void loadResourceCatalog(controller.signal)
      .then(setCatalog)
      .catch(err => {
        if (!controller.signal.aborted) setError(resourceRequestMessage(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [refresh]);

  function back() {
    Keyboard.dismiss();
    setError('');
    setNotice('');
    if (takedownSheetOpen) setTakedownSheetOpen(false);
    else onClose();
  }

  useEffect(() => {
    registerBack(back);
    return () => registerBack(null);
  });

  const rankedIds = new Set((catalog?.rank ?? []).map(site => site.id));
  const extraDirectory = (catalog?.directory ?? []).filter(site => !rankedIds.has(site.id));
  const directorySites: (DirectorySite & { testIdPrefix: 'rank' | 'directory' })[] = [
    ...(catalog?.rank ?? []).map(site => ({ id: site.id, title: site.title, url: site.url, testIdPrefix: 'rank' as const })),
    ...extraDirectory.map(site => ({ ...site, testIdPrefix: 'directory' as const })),
  ];

  return (
    <View style={styles.panel} testID="resource-discovery">
      <View style={styles.header}>
        <AppIconButton label="返回" icon={ChevronLeft} onPress={back} testID="resource-back" />
        <Text accessibilityRole="header" style={styles.title}>网址导航</Text>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.body}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => setRefresh(value => value + 1)}
            tintColor={colors.accent}
            colors={[colors.accent]}
          />
        }
      >
        {!!error && (
          <View style={styles.message}>
            <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>
            <AppButton label="重试" tone="quiet" onPress={() => setRefresh(value => value + 1)} />
          </View>
        )}
        {!!notice && <Text accessibilityLiveRegion="polite" style={styles.info}>{notice}</Text>}

        {!!directorySites.length && (
          <>
            <View style={styles.rankHeading}>
              <Text accessibilityRole="header" style={styles.rankTitle}>常用公开网站</Text>
              <Text style={styles.info}>点击名称直接打开，点右侧按钮一键加到首页</Text>
            </View>
            <View style={styles.rankList}>
              {directorySites.map((site, index) => {
                const pinnedSite = findPinnedSiteForUrl(customSites, site.url);
                const cachedIcon = findCachedLocalSiteIcon(site.url, {
                  customSites,
                  recentSites,
                  playbackIcons,
                });
                return (
                  <DirectoryRow
                    key={site.id}
                    site={site}
                    first={index === 0}
                    pinned={Boolean(pinnedSite)}
                    cachedIcon={cachedIcon}
                    testID={`resource-${site.testIdPrefix}-${site.id}`}
                    onOpen={onOpen}
                    onTogglePin={() => {
                      if (pinnedSite) {
                        haptics.selection();
                        void removeCustomSite(pinnedSite.id).then(removed => {
                          if (removed) useRoomStore.getState().showToast(`已从首页移出「${pinnedSite.name}」`);
                        });
                      } else {
                        const rootUrl = extractRootSiteUrl(site.url) || site.url;
                        void addCustomSite({ url: rootUrl, name: site.title, icon: cachedIcon })
                          .then(res => {
                            haptics.impact('light');
                            void mobileTelemetry.track('app:entry', { source: 'navigation', action: 'accept' });
                            useRoomStore.getState().showToast(`已将「${res.site.name}」加到首页`);
                          })
                          .catch(cause => {
                            useRoomStore.getState().showToast(cause instanceof Error ? cause.message : '添加失败，请重试');
                          });
                      }
                    }}
                  />
                );
              })}
            </View>
          </>
        )}

        {!!catalog && !directorySites.length && (
          <View style={styles.rankEmpty}>
            <GlobeSimple size={28} weight="duotone" color={colors.muted} />
            <Text style={styles.sectionTitle}>暂时没有可展示的网站</Text>
          </View>
        )}

        <Pressable
          testID="resource-takedown-feedback"
          accessibilityRole="button"
          accessibilityLabel="侵权投诉与下架"
          onPress={() => {
            haptics.selection();
            setTakedownSheetOpen(true);
          }}
          style={({ pressed }) => [styles.complianceFooter, pressed && styles.pressed]}
        >
          <Text style={styles.complianceText}>
            本页仅提供公开网址快捷导航，异起看不存储、不上传任何视频内容，第三方网页由原网站独立运营。
          </Text>
          <Text style={styles.complianceText}>
            如发现失效、违规或涉嫌侵权链接，请点此 <Text style={styles.complianceLink}>侵权投诉与下架</Text>
          </Text>
        </Pressable>

        {loading && !catalog && <ActivityIndicator size="small" color={colors.accent} />}
      </ScrollView>

      <AppActionSheet
        visible={takedownSheetOpen}
        heading="侵权投诉与下架"
        description="第三方公开网页由原网站独立运营"
        onClose={() => setTakedownSheetOpen(false)}
        tone="accent"
      >
        <View style={styles.takedownSheetBody}>
          <Text style={styles.takedownHintText}>
            异起看仅提供网页浏览与多端同步播放工具，不存储、不制作也不分发第三方网页中的任何视听内容。如权利人或用户认为目录中的第三方链接涉嫌侵权、违规或已失效，请将涉及网址、问题说明及相应权属证明发送至下方邮箱，我们将在收到有效通知后 24 小时内核实并断开屏蔽处理。
          </Text>
          <View style={styles.takedownEmailBox}>
            <Text style={styles.takedownEmailLabel}>投诉与反馈邮箱</Text>
            <Text style={styles.takedownEmailValue} selectable>{DEVELOPER_EMAIL}</Text>
          </View>
          <AppButton
            label="复制投诉邮箱"
            icon={Copy}
            tone="accent"
            onPress={() => {
              void Clipboard.setStringAsync(DEVELOPER_EMAIL)
                .then(() => {
                  setTakedownSheetOpen(false);
                  setNotice(`已复制投诉邮箱 ${DEVELOPER_EMAIL}`);
                })
                .catch(() => {
                  setTakedownSheetOpen(false);
                  setError('复制失败，请手动记录邮箱地址');
                });
            }}
          />
          <AppButton
            label="打开邮件投诉"
            icon={Mail}
            tone="secondary"
            onPress={() => {
              const subject = encodeURIComponent('异起看网址导航侵权投诉/下架申请');
              const body = encodeURIComponent('涉及网址：\n问题或权属说明：\n');
              void Linking.openURL(`mailto:${DEVELOPER_EMAIL}?subject=${subject}&body=${body}`)
                .then(() => setTakedownSheetOpen(false))
                .catch(() => {
                  setTakedownSheetOpen(false);
                  setNotice(`请发送邮件至 ${DEVELOPER_EMAIL}，我们将在 24 小时内核实处理。`);
                });
            }}
          />
        </View>
      </AppActionSheet>
    </View>
  );
}

function DirectoryRow({
  site,
  first,
  pinned,
  cachedIcon,
  testID,
  onOpen,
  onTogglePin,
}: {
  site: DirectorySite;
  first: boolean;
  pinned: boolean;
  cachedIcon?: string;
  testID: string;
  onOpen: (url: string) => void;
  onTogglePin: () => void;
}) {
  const host = site.url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/.*$/, '');
  const { iconUri, handleIconError } = useResolvedSiteIcon(site.url, cachedIcon);
  const siteColor = pickSiteColor(site.url);
  const cleanTitle = (site.title || host || '站').replace(/^[【\[\(（\s]+/, '');
  const firstLetter = (cleanTitle.charAt(0) || '站').toUpperCase();

  return (
    <View style={[styles.rankRow, first && styles.directoryFirstRow]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${site.title}，${host}`}
        accessibilityHint="在浏览页打开网站"
        testID={testID}
        onPress={() => onOpen(site.url)}
        android_ripple={{ color: colors.line }}
        style={({ pressed }) => [styles.rowMainTrigger, pressed && styles.pressed]}
      >
        <View style={[styles.directoryIcon, { backgroundColor: `${siteColor}1E`, borderColor: `${siteColor}42` }]}>
          {iconUri ? (
            <ExpoImage
              source={{ uri: iconUri }}
              style={styles.directoryFavicon}
              contentFit="contain"
              cachePolicy="memory-disk"
              onError={handleIconError}
            />
          ) : (
            <Text style={[styles.directoryFallbackLetter, { color: siteColor }]}>{firstLetter}</Text>
          )}
        </View>
        <View style={styles.rankCopy}>
          <Text style={styles.rankSite} numberOfLines={1}>{site.title}</Text>
          <Text style={styles.rankHeat} numberOfLines={1}>{host}</Text>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={pinned ? `${site.title} 已在首页，点击移出` : `将 ${site.title} 加到首页`}
        accessibilityState={{ selected: pinned }}
        testID={`${testID}-pin`}
        onPress={onTogglePin}
        hitSlop={6}
        style={({ pressed }) => [styles.pinBtn, pinned && styles.pinBtnActive, pressed && styles.pressed]}
      >
        {pinned ? (
          <Check size={12.5} strokeWidth={2.4} color={colors.done} />
        ) : (
          <Plus size={12.5} strokeWidth={2.35} color="#FDBA74" />
        )}
        <Text style={[styles.pinBtnText, pinned && styles.pinBtnTextActive]} numberOfLines={1}>
          {pinned ? '已在首页' : '加到首页'}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`打开 ${site.title}`}
        onPress={() => onOpen(site.url)}
        hitSlop={4}
        style={({ pressed }) => [styles.rankOpen, pressed && styles.pressed]}
      >
        <ArrowUpRight color={colors.muted} size={16} strokeWidth={1.65} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { flex: 1, backgroundColor: APP_BACKGROUND },
  header: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderBottomColor: colors.line,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
  },
  title: { flex: 1, fontSize: 20, fontWeight: '800', color: colors.ink },
  body: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: 16, paddingBottom: 32, gap: 12 },
  rankHeading: { gap: 3, paddingTop: 4 },
  rankTitle: { color: colors.ink, fontSize: 22, fontWeight: '700' },
  rankList: {
    overflow: 'hidden',
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderWidth: StyleSheet.hairlineWidth,
  },
  rankRow: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopColor: colors.line,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  rowMainTrigger: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
  directoryFirstRow: { borderTopWidth: 0 },
  directoryIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    flexShrink: 0,
  },
  directoryFavicon: { width: 20, height: 20, borderRadius: 4 },
  directoryFallbackLetter: { fontSize: 15, fontWeight: '800' },
  pinBtn: {
    flexDirection: 'row',
    height: 30,
    paddingHorizontal: 9,
    gap: 3.5,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(249, 115, 22, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(251, 146, 60, 0.36)',
    flexShrink: 0,
  },
  pinBtnActive: {
    backgroundColor: 'rgba(166, 219, 191, 0.12)',
    borderColor: 'rgba(166, 219, 191, 0.32)',
  },
  pinBtnText: {
    color: '#FDBA74',
    fontSize: 12,
    fontWeight: '700',
  },
  pinBtnTextActive: {
    color: colors.done,
    fontWeight: '600',
  },
  complianceFooter: {
    marginTop: 6,
    paddingVertical: 10,
    paddingHorizontal: 8,
    gap: 4,
    alignItems: 'center',
  },
  complianceText: {
    color: colors.muted,
    fontSize: 11.5,
    lineHeight: 17,
    opacity: 0.72,
    textAlign: 'center',
  },
  complianceLink: {
    color: '#D4D6DE',
    fontWeight: '600',
  },
  takedownSheetBody: {
    gap: 10,
    paddingTop: 6,
    paddingBottom: 8,
  },
  takedownHintText: {
    color: colors.warmMuted,
    fontSize: 13,
    lineHeight: 20,
  },
  takedownEmailBox: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    borderCurve: 'continuous',
    backgroundColor: colors.accentSheet.row,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    gap: 3,
  },
  takedownEmailLabel: {
    color: colors.muted,
    fontSize: 12,
  },
  takedownEmailValue: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  rankCopy: { flex: 1, minWidth: 0, gap: 2 },
  rankSite: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  rankHeat: { color: colors.muted, fontSize: 12 },
  rankOpen: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    borderColor: colors.line,
    borderWidth: StyleSheet.hairlineWidth,
  },
  rankEmpty: {
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 28,
    borderRadius: 16,
    borderColor: colors.line,
    borderWidth: StyleSheet.hairlineWidth,
    backgroundColor: colors.surface,
  },
  sectionTitle: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  info: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  error: { color: colors.watchControls.mutedMic, fontSize: 13 },
  message: { gap: 4, padding: 12, borderRadius: 12, backgroundColor: colors.surface },
  pressed: { opacity: 0.78 },
});
