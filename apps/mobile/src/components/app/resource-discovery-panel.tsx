import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ArrowUpRight, Bookmark, ChevronLeft, ChevronRight, ClipboardPaste, Compass, Film, Flag, Globe, ListOrdered, Plus } from 'lucide-react-native';
import * as Clipboard from 'expo-clipboard';
import { RESOURCE_REPORT_REASONS, readResourceSubmission, type OwnResource, type PublicResource, type ResourceKind, type ResourceRank, type ResourceSubmission } from '@yiqikan/shared';
import { useWatchlists, watchlistOpenUrl, type WatchlistItem } from '../../services/watchlists';
import { haptics } from '../../services/haptics';
import { APP_BACKGROUND, appControlColors as colors } from '../../theme/colors';
import { AppActionRow, AppActionSheet, AppButton, AppIconButton } from './app-ui';
import {
  loadMyResources, loadResourceCatalog, reportDiscoveryResource, resolveDiscoveryResource,
  resourceRequestMessage, submitDiscoveryResource, type DirectorySite, type DiscoveryCatalog,
} from '../../services/resource-discovery';

export type DiscoveryTab = 'rank' | 'shares';
export type ResourceComposeOrigin = 'list' | 'mine' | 'close';
type Page = 'list' | 'compose' | 'pick' | 'mine' | 'detail';
const tabs: { key: DiscoveryTab; title: string }[] = [
  { key: 'rank', title: '热门榜单' }, { key: 'shares', title: '大家分享' },
];
const statuses = { published: '已发布', rejected: '未发布', removed: '已下架' } as const;

export function ResourceDiscoveryPanel({ initialTab, initialDraft, initialListId, initialComposeOrigin, onBrowse, onClose, onOpen, registerBack }: {
  initialTab: DiscoveryTab;
  initialDraft?: ResourceSubmission;
  initialListId?: string;
  initialComposeOrigin?: ResourceComposeOrigin;
  onBrowse: (draft: ResourceSubmission, origin: ResourceComposeOrigin) => void;
  onClose: () => void;
  onOpen: (url: string) => void;
  registerBack: (back: (() => void) | null) => void;
}) {
  const [tab, setTab] = useState(initialTab);
  const [page, setPage] = useState<Page>(initialDraft ? 'compose' : initialListId ? 'pick' : 'list');
  const [composeFrom, setComposeFrom] = useState<ResourceComposeOrigin>(initialComposeOrigin ?? 'list');
  const [pickerFrom, setPickerFrom] = useState<'compose' | 'close'>(initialListId && !initialDraft ? 'close' : 'compose');
  const watchlists = useWatchlists();
  const [entry, setEntry] = useState<PublicResource>();
  const [catalog, setCatalog] = useState<DiscoveryCatalog>();
  const [mine, setMine] = useState<OwnResource[]>([]);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [kind, setKind] = useState<ResourceKind>(initialDraft?.kind ?? 'website');
  const [url, setUrl] = useState(initialDraft?.url ?? '');
  const [title, setTitle] = useState(initialDraft?.title ?? '');
  const [note, setNote] = useState(initialDraft?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (page !== 'list' && page !== 'mine') return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const load = page === 'mine' ? loadMyResources(controller.signal).then(setMine) : loadResourceCatalog(controller.signal).then(setCatalog);
    void load.catch(error => {
      if (!controller.signal.aborted) setError(resourceRequestMessage(error));
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [page, refresh]);

  function back() {
    if (busy) return;
    Keyboard.dismiss();
    setError('');
    setNotice('');
    if (report) setReport(false);
    else if (page === 'pick') {
      if (pickerFrom === 'close') onClose();
      else setPage(pickerFrom);
    } else if (page === 'compose') {
      if (composeFrom === 'close') onClose();
      else setPage(composeFrom);
    }
    else if (page !== 'list') setPage('list');
    else onClose();
  }

  useEffect(() => {
    registerBack(back);
    return () => registerBack(null);
  });

  function compose() {
    setComposeFrom(page === 'mine' ? 'mine' : 'list');
    setError('');
    setNotice('');
    setPage('compose');
  }

  function selectWatchlistItem(item: WatchlistItem) {
    const video = watchlistResource(item);
    if (!video) return;
    setKind('video');
    setUrl(video.url);
    setTitle(video.title);
    setError('');
    setPage('compose');
  }

  function selectResource(resource: PublicResource) {
    setEntry(resource);
    setUnavailable(false);
    setError('');
    setNotice('');
    setPage('detail');
  }

  async function submit() {
    const submission = readResourceSubmission({ kind, url, title, note });
    if (!submission) { setError('请填写名称和有效的公开网页链接'); return; }
    Keyboard.dismiss();
    setBusy(true);
    setError('');
    try {
      await submitDiscoveryResource(submission);
      setTitle('');
      setNote('');
      setUrl('');
      setTab('shares');
      setPage('list');
      setNotice('已发布到「大家分享」。');
    } catch (error) { setError(resourceRequestMessage(error)); }
    finally { setBusy(false); }
  }

  async function openEntry(resource: PublicResource) {
    setBusy(true);
    setError('');
    try { onOpen(await resolveDiscoveryResource(resource.id)); }
    catch (error) {
      setError(resourceRequestMessage(error));
      if (error && typeof error === 'object' && 'status' in error && error.status === 404) setUnavailable(true);
    } finally { setBusy(false); }
  }

  async function sendReport(resource: PublicResource, reason: string) {
    setBusy(true);
    setReport(false);
    setError('');
    try {
      await reportDiscoveryResource(resource.id, reason);
      setNotice('举报已提交，管理员会核实这条资源。');
    } catch (error) { setError(resourceRequestMessage(error)); }
    finally { setBusy(false); }
  }

  async function paste() {
    try {
      const text = (await Clipboard.getStringAsync()).trim();
      if (text) { setUrl(text.slice(0, 4096)); setError(''); }
      else setError('剪贴板里没有链接');
    } catch { setError('无法读取剪贴板，可以长按输入框粘贴'); }
  }

  const showSharesTab = tab === 'shares';
  const rankedIds = new Set((catalog?.rank ?? []).map(site => site.id));
  const extraDirectory = (catalog?.directory ?? []).filter(site => !rankedIds.has(site.id));
  const heading = { compose: '分享资源', pick: '从片单选视频', mine: '我的分享', detail: '资源详情', list: '更多视频站' }[page];
  const choices = page === 'pick' ? watchlists.data.lists
    .filter(list => !initialListId || list.id === initialListId)
    .map(list => ({ ...list, items: list.items.filter(item => watchlistResource(item)) }))
    .filter(list => list.items.length) : [];
  const refreshable = page === 'list' || page === 'mine';
  return <View style={styles.panel} testID="resource-discovery">
    <View style={styles.header}>
      <AppIconButton label="返回" icon={ChevronLeft} onPress={back} testID="resource-back" />
      <Text accessibilityRole="header" style={styles.title}>{heading}</Text>
      {(page === 'mine' || (page === 'list' && tab === 'shares')) && <AppButton label="分享资源" icon={Plus} tone="quiet" onPress={compose} testID="resource-compose" />}
    </View>
    {page === 'list' && showSharesTab && <View style={styles.tabArea}><View accessibilityRole="tablist" style={styles.tabs}>
      {tabs.map(item => <Pressable key={item.key} accessibilityRole="tab" accessibilityState={{ selected: tab === item.key }}
        testID={`resource-tab-${item.key}`}
        onPress={() => { if (item.key !== tab) haptics.tabSwitch(); setTab(item.key); }}
        style={({ pressed }) => [styles.tab, tab === item.key && styles.tabActive, pressed && styles.pressed]}>
        <Text style={[styles.tabText, tab === item.key && styles.tabSelectedText]}>{item.title}</Text>
      </Pressable>)}
    </View></View>}
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}
      refreshControl={refreshable ? <RefreshControl refreshing={loading} onRefresh={() => setRefresh(value => value + 1)} tintColor={colors.accent} colors={[colors.accent]} /> : undefined}>
      {!!error && <View style={styles.message}><Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>
        {refreshable && <AppButton label="重试" tone="quiet" onPress={() => setRefresh(value => value + 1)} />}</View>}
      {!!notice && <Text accessibilityLiveRegion="polite" style={styles.info}>{notice}</Text>}

      {page === 'list' && tab === 'shares' && <>
        <View style={styles.sectionHeading}><Text accessibilityRole="header" style={styles.sectionTitle}>最近分享</Text>
          <AppButton label="我的分享" tone="quiet" testID="resource-mine" onPress={() => { setNotice(''); setPage('mine'); }} /></View>
        {!!catalog?.resources.length && <View style={styles.group}>{catalog.resources.map(resource =>
          <AppActionRow key={resource.id} title={resource.title}
            description={`${resource.kind === 'video' ? '视频' : '网站'} · ${resource.domain}${resource.note ? '\n' + resource.note : ''}`}
            icon={resource.kind === 'video' ? Film : Globe} trailingIcon={ChevronRight} onPress={() => selectResource(resource)} />)}</View>}
        {!!catalog && !catalog.resources.length && <Text style={styles.info}>还没有公开分享，发现好链接可以分享给其他朋友。</Text>}
      </>}

      {page === 'list' && tab === 'rank' && <>
        {!!catalog?.rank.length && <>
          <View style={styles.rankHeading}>
            <Text accessibilityRole="header" style={styles.rankTitle}>近 {catalog.windowDays ?? 7} 天热门站点</Text>
            <Text style={styles.info}>常用网页站点 · 点击直接打开</Text>
          </View>
          <View style={styles.rankList}>
            {catalog.rank.map((site, index) => <RankingRow key={site.id} site={site} position={site.position ?? index + 1} onOpen={onOpen} />)}
          </View>
        </>}
        {!!extraDirectory.length && <>
          <View style={styles.rankHeading}>
            <Text accessibilityRole="header" style={catalog?.rank.length ? styles.sectionTitle : styles.rankTitle}>
              {catalog?.rank.length ? '更多常用站点' : '常用视频站'}
            </Text>
            {!catalog?.rank.length && <Text style={styles.info}>常用网页站点 · 点击直接打开</Text>}
          </View>
          <View style={styles.rankList}>
            {extraDirectory.map((site, index) => <DirectoryRow key={site.id} site={site} first={index === 0} onOpen={onOpen} />)}
          </View>
        </>}
        {!!catalog && !catalog.rank.length && !extraDirectory.length && <View style={styles.rankEmpty}>
          <ListOrdered size={26} color={colors.muted} strokeWidth={1.45} />
          <Text style={styles.sectionTitle}>暂时没有可展示的视频站点</Text>
        </View>}
      </>}

      {page === 'pick' && <>
        {choices.map(list => <View key={list.id} style={styles.choices}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>{list.name}</Text>
          <View style={styles.group}>{list.items.map(item => <AppActionRow key={item.id} title={item.title}
            description={item.episode || '网页视频'} icon={Film} trailingIcon={ChevronRight}
            onPress={() => selectWatchlistItem(item)} testID="resource-pick-item" />)}</View>
        </View>)}
        {!choices.length && <View style={styles.message}>
          <Text style={styles.info}>{watchlists.status === 'loading' ? '正在读取片单…' : '这里还没有可分享的网页视频。'}</Text>
        </View>}
      </>}

      {page === 'mine' && <>
        {!loading && !error && !mine.length && <Text style={styles.info}>你还没有分享过资源。</Text>}
        {!!mine.length && <View style={styles.group}>{mine.map(resource => <View key={resource.id} style={styles.mineRow}>
          <View style={styles.sectionHeading}><Text style={styles.rowTitle}>{resource.title}</Text>
            <Text style={[styles.info, resource.status === 'published' && styles.done]}>{statuses[resource.status]}</Text></View>
          <Text style={styles.info}>{resource.domain}</Text>
          {!!resource.reviewNote && <Text style={styles.info}>{resource.reviewNote}</Text>}
        </View>)}</View>}
      </>}

      {page === 'compose' && <>
        <View style={styles.formChoices}>
          <AppButton label="从片单选" icon={Bookmark} tone="secondary" disabled={busy}
            testID="resource-pick-watchlist" onPress={() => { setPickerFrom('compose'); setPage('pick'); }} />
          <AppButton label="去网页选" icon={Compass} tone="secondary" disabled={busy}
            testID="resource-browse-video" onPress={() => onBrowse({ kind, url, title, note }, composeFrom)} />
        </View>
        <View style={styles.kindChoices} accessibilityRole="radiogroup">
          {(['website', 'video'] as const).map(value => <Pressable key={value} accessibilityRole="radio"
            accessibilityState={{ checked: kind === value, disabled: busy }} disabled={busy} onPress={() => setKind(value)}
            style={({ pressed }) => [styles.kind, kind === value && styles.kindActive, pressed && styles.pressed]}>
            <Text style={[styles.tabText, kind === value && styles.activeText]}>{value === 'website' ? '网站' : '具体视频'}</Text>
          </Pressable>)}
        </View>
        <View style={styles.field}><Text style={styles.label}>链接</Text>
          <View style={styles.fieldLine}><TextInput accessibilityLabel="资源链接" testID="resource-url" style={[styles.input, styles.urlInput]} autoCapitalize="none"
            autoCorrect={false} keyboardType="url" value={url} onChangeText={setUrl} editable={!busy} maxLength={4096}
            placeholder="https://" placeholderTextColor={colors.muted} />
            <AppIconButton icon={ClipboardPaste} label="粘贴链接" onPress={() => void paste()} /></View></View>
        <View style={styles.field}><Text style={styles.label}>名称</Text><TextInput accessibilityLabel="资源名称" testID="resource-title" style={styles.input}
          value={title} onChangeText={setTitle} editable={!busy} maxLength={60} placeholder="网站名或视频名" placeholderTextColor={colors.muted} /></View>
        <View style={styles.field}><Text style={styles.label}>推荐理由（选填）</Text><TextInput accessibilityLabel="推荐理由" style={[styles.input, styles.note]}
          multiline value={note} onChangeText={setNote} editable={!busy} maxLength={140}
          placeholder="这条链接帮你找到了什么？" placeholderTextColor={colors.muted} /></View>
        <Text style={styles.info}>发布后，其他朋友就能在「大家分享」看到这条推荐。</Text>
        <AppButton label="发布资源" tone="primary" testID="resource-submit" busy={busy} onPress={() => void submit()} />
      </>}

      {page === 'detail' && !!entry && <>
        <View style={styles.detail}>
          <Text style={styles.info}>{entry.kind === 'video' ? '具体视频' : '网站'} · {entry.domain}</Text>
          <Text style={styles.title}>{entry.title}</Text>
          {!!entry.note && <Text style={styles.info}>{entry.note}</Text>}
        </View>
        {!unavailable && <><AppButton label={entry.kind === 'video' ? '打开视频' : '打开网站'} tone="primary" icon={ArrowUpRight}
          busy={busy} testID="resource-open" onPress={() => void openEntry(entry)} />
          <AppButton label="举报资源" tone="muted" icon={Flag} disabled={busy} onPress={() => setReport(true)} /></>}
      </>}
      {refreshable && loading && !catalog && !mine.length && <ActivityIndicator size="small" color={colors.accent} />}
    </ScrollView>
    {!!entry && <AppActionSheet visible={report} heading="举报资源" onClose={() => setReport(false)} tone="accent">
      {RESOURCE_REPORT_REASONS.map(reason => <AppButton key={reason} label={reason} tone="quiet" disabled={busy}
        onPress={() => void sendReport(entry, reason)} />)}
    </AppActionSheet>}
  </View>;
}

function RankingRow({ site, position, onOpen }: { site: ResourceRank; position: number; onOpen: (url: string) => void }) {
  const featured = position === 1;
  const heat = site.heat === 'popular' ? '近期热门' : '近期活跃';
  return <Pressable accessibilityRole="button" accessibilityLabel={`第 ${position} 名，${site.title}，${heat}`}
    accessibilityHint="在观看页打开站点" testID={`resource-rank-${site.id}`} onPress={() => onOpen(site.url)}
    android_ripple={{ color: colors.line }} style={({ pressed }) => [styles.rankRow, featured && styles.rankFeatured, pressed && styles.pressed]}>
    <Text style={[styles.rankPosition, featured && styles.rankPositionFeatured]}>{position}</Text>
    <View style={styles.rankCopy}>
      <Text style={styles.rankSite}>{site.title}</Text>
      <Text style={[styles.rankHeat, featured && styles.rankHeatFeatured]}>{heat}</Text>
    </View>
    <View style={styles.rankOpen}><ArrowUpRight color={featured ? colors.accent : colors.muted} size={17} strokeWidth={1.65} /></View>
  </Pressable>;
}

function DirectoryRow({ site, first, onOpen }: { site: DirectorySite; first: boolean; onOpen: (url: string) => void }) {
  const host = site.url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/.*$/, '');
  return <Pressable accessibilityRole="button" accessibilityLabel={`${site.title}，${host}`}
    accessibilityHint="在观看页打开站点" testID={`resource-directory-${site.id}`} onPress={() => onOpen(site.url)}
    android_ripple={{ color: colors.line }} style={({ pressed }) => [styles.rankRow, first && styles.directoryFirstRow, pressed && styles.pressed]}>
    <View style={styles.directoryIcon}><Globe color={colors.muted} size={16} strokeWidth={1.65} /></View>
    <View style={styles.rankCopy}>
      <Text style={styles.rankSite}>{site.title}</Text>
      <Text style={styles.rankHeat}>{host}</Text>
    </View>
    <View style={styles.rankOpen}><ArrowUpRight color={colors.muted} size={17} strokeWidth={1.65} /></View>
  </Pressable>;
}

function watchlistResource(item: WatchlistItem) {
  return readResourceSubmission({
    kind: 'video', title: [item.title, item.episode].filter(Boolean).join(' · '), url: watchlistOpenUrl(item),
  });
}

const styles = StyleSheet.create({
  panel: { flex: 1, backgroundColor: APP_BACKGROUND },
  header: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomColor: colors.line, borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12 },
  title: { flex: 1, fontSize: 20, fontWeight: '800', color: colors.ink },
  tabArea: { paddingHorizontal: 16, paddingTop: 12 },
  tabs: { width: '100%', maxWidth: 560, alignSelf: 'center', flexDirection: 'row', gap: 4, paddingHorizontal: 4,
    paddingVertical: 4, borderRadius: 14, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  tab: { flex: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center', padding: 8, borderRadius: 10 },
  tabActive: { backgroundColor: colors.watchControls.accentSurface },
  tabText: { textAlign: 'center', color: colors.muted, fontWeight: '700', fontSize: 14 },
  tabSelectedText: { color: colors.accent },
  activeText: { color: colors.accent },
  body: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: 16, paddingBottom: 32, gap: 12 },
  rankHeading: { gap: 3, paddingTop: 4 },
  rankTitle: { color: colors.ink, fontSize: 24, fontWeight: '700' },
  rankList: { overflow: 'hidden', borderRadius: 16, backgroundColor: colors.surface,
    borderColor: colors.line, borderWidth: StyleSheet.hairlineWidth },
  rankRow: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12,
    paddingVertical: 8, borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth },
  rankFeatured: { backgroundColor: colors.accentSheet.row, borderTopWidth: 0 },
  directoryFirstRow: { borderTopWidth: 0 },
  directoryIcon: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  rankPosition: { minWidth: 23, color: colors.muted, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  rankPositionFeatured: { color: colors.accent },
  rankCopy: { flex: 1, minWidth: 0, gap: 2 },
  rankSite: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  rankHeat: { color: colors.muted, fontSize: 12 },
  rankHeatFeatured: { color: colors.warmMuted },
  rankOpen: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 14,
    borderColor: colors.line, borderWidth: StyleSheet.hairlineWidth },
  rankEmpty: { alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 28, borderRadius: 16,
    borderColor: colors.line, borderWidth: StyleSheet.hairlineWidth, backgroundColor: colors.surface },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  sectionTitle: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  info: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  error: { color: colors.watchControls.mutedMic, fontSize: 13 },
  message: { gap: 4, padding: 12, borderRadius: 12, backgroundColor: colors.surface },
  group: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, backgroundColor: colors.surface, overflow: 'hidden', paddingHorizontal: 10 },
  mineRow: { paddingVertical: 12, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  rowTitle: { color: colors.ink, fontSize: 15, fontWeight: '700', flex: 1 },
  done: { color: colors.done },
  formChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kindChoices: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 12, backgroundColor: colors.surface },
  kind: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 9, padding: 6 },
  kindActive: { backgroundColor: colors.accentSheet.tile },
  pressed: { opacity: 0.78 },
  choices: { gap: 8 },
  field: { gap: 6 },
  fieldLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  label: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  input: { minHeight: 48, backgroundColor: colors.surface, color: colors.ink, fontSize: 16, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, padding: 12 },
  urlInput: { flex: 1 },
  note: { minHeight: 76, textAlignVertical: 'top' },
  detail: { gap: 8, borderRadius: 14, padding: 16, backgroundColor: colors.surface },
});
