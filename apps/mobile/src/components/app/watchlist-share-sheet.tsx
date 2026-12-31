import React, { useRef, useState } from 'react';
import { Platform, ScrollView, Share, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Check, Circle, Copy, Film, Link2, Share2 } from 'lucide-react-native';
import Svg, { Defs, Line, LinearGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { shareableWatchlistUrl, WATCHLIST_SHARE_MAX_ITEMS, type SharedWatchlistInput } from '@yiqikan/shared/watchlist-share';
import { type Watchlist, watchlistOpenUrl } from '../../services/watchlists';
import { createWatchlistShare } from '../../services/watchlist-share';
import { appControlColors as colors } from '../../theme/colors';
import { captureArtwork } from '../../utils/capture-artwork';
import { AppActionRow, AppActionSheet, AppButton } from './app-ui';
import { QrStamp } from './invite-artwork';

const WIDTH = 720;
const HEIGHT = 880;
const ios = Platform.OS === 'ios';
const CAPTURE_SCALE = ios ? 0.5 : 1;
const truncate = (value: string, limit: number) => {
  const text = Array.from(value);
  return text.length > limit ? text.slice(0, limit - 1).join('') + '…' : value;
};

function WatchlistPoster({ artwork, width, snapshot, url }: {
  artwork: React.RefObject<Svg | null>; width: number; snapshot: SharedWatchlistInput; url: string;
}) {
  const headline = truncate(snapshot.name, 22);
  const title = Array.from(headline);
  return <Svg ref={artwork} width={width} height={width * HEIGHT / WIDTH} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
    accessible accessibilityLabel={`${snapshot.name} · ${snapshot.items.length} 部影片 · 片单二维码`}>
    <Defs><LinearGradient id="watchlistPoster" x1="0%" y1="0%" x2="100%" y2="100%">
      <Stop offset="0%" stopColor="#412331" /><Stop offset="100%" stopColor="#171117" />
    </LinearGradient></Defs>
    <Rect width={WIDTH} height={HEIGHT} fill="url(#watchlistPoster)" />
    <Rect x={24} y={24} width={672} height={832} rx={18} stroke="#e2b797" strokeOpacity=".55" fill="none" />
    <SvgText x={56} y={91} fontSize={30} fill="#ffc299" fontWeight="700">异起看</SvgText>
    <SvgText x={663} y={91} fontSize={25} fill="#e1c9bd" textAnchor="end">分享片单</SvgText>
    <Line x1={56} x2={663} y1={119} y2={119} stroke="#e2b797" strokeOpacity=".44" />
    <SvgText x={55} y={215} fontSize={52} fill="#ffeed8" fontWeight="700">{title.slice(0, 11).join('')}</SvgText>
    {title.length > 11 && <SvgText x={55} y={281} fontSize={52} fill="#ffeed8" fontWeight="700">{title.slice(11).join('')}</SvgText>}
    <SvgText x={57} y={342} fontSize={29} fill="#ffc299">{`${snapshot.items.length} 部影片`}</SvgText>
    {snapshot.items.slice(0, 3).map((item, index) => <React.Fragment key={index}>
      <Rect x={58} y={384 + index * 66} width={7} height={30} rx={3} fill="#f97316" />
      <SvgText x={80} y={410 + index * 66} fontSize={33} fill="#ffeed8">{truncate([item.title, item.episode].filter(Boolean).join(' · '), 16)}</SvgText>
    </React.Fragment>)}
    <Line x1={56} x2={663} y1={594} y2={594} stroke="#e2b797" strokeOpacity=".44" />
    <SvgText x={56} y={704} fontSize={37} fill="#ffeed8" fontWeight="700">今晚一起看？</SvgText>
    <SvgText x={58} y={753} fontSize={25} fill="#e1c9bd">扫码打开完整片单</SvgText>
    <QrStamp url={url} y={627} maxSize={213} />
  </Svg>;
}

export function WatchlistShareSheet({ list, onClose }: {
  list: Watchlist; onClose: () => void;
}) {
  const rows = list.items.map(item => ({ item, url: shareableWatchlistUrl(watchlistOpenUrl(item)) }));
  const [picked, setPicked] = useState(() => new Set(rows.filter(row => row.url).slice(0, WATCHLIST_SHARE_MAX_ITEMS).map(row => row.item.id)));
  const [share, setShare] = useState<(Awaited<ReturnType<typeof createWatchlistShare>> & { snapshot: SharedWatchlistInput }) | null>(null);
  const [action, setAction] = useState<'create' | 'poster' | 'link' | 'copy' | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const processing = useRef(false);
  const artwork = useRef<Svg>(null);
  const window = useWindowDimensions();
  const width = Math.max(90, Math.min(242, window.width - 58, window.height * 0.34));
  const selected = rows.flatMap(({ item, url }) => url && picked.has(item.id) ? [{ title: item.title, url, episode: item.episode }] : []);

  function toggle(id: string) {
    if (!picked.has(id) && picked.size >= WATCHLIST_SHARE_MAX_ITEMS) { setError(`一次最多分享 ${WATCHLIST_SHARE_MAX_ITEMS} 部影片`); return; }
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
    setError('');
  }

  async function run(next: NonNullable<typeof action>) {
    if (processing.current) return;
    processing.current = true;
    setAction(next);
    setError('');
    try {
      if (next === 'create') {
        const snapshot = { name: list.name, items: selected };
        setCopied(false);
        setShare({ ...await createWatchlistShare(snapshot), snapshot });
      } else if (share && Date.parse(share.expiresAt) <= Date.now()) {
        setShare(null);
        throw new Error('链接已过期，请重新生成');
      } else if (next === 'copy' && share) {
        if (!await Clipboard.setStringAsync(share.url)) throw new Error('复制失败，请重试');
        setCopied(true);
      } else if (next === 'link' && share) {
        await Share.share({ message: share.url }, { dialogTitle: '分享片单链接' });
      } else if (next === 'poster') {
        if (!artwork.current) throw new Error('海报正在准备，请重试');
        const image = await captureArtwork(artwork.current, WIDTH * CAPTURE_SCALE, HEIGHT * CAPTURE_SCALE);
        const { shareArtworkImage } = await import('../../services/invite-image');
        await shareArtworkImage(image, '分享片单海报', () => {}, 'watchlist-artwork');
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : '分享失败，请重试'); }
    finally { processing.current = false; setAction(null); }
  }

  return <AppActionSheet visible tone="accent" heading={share ? '片单可以分享了' : '分享片单'}
    description={share ? '海报二维码和链接会打开同一张片单' : '获得链接的人可以查看所选影片'}
    onClose={() => { if (!processing.current) onClose(); }} closeTestID="watchlist-share-close">
    {share ? <ScrollView style={styles.scroll} contentContainerStyle={styles.previewBody}>
      <View style={[styles.preview, { width, height: width * HEIGHT / WIDTH }]}>
        <View style={ios ? [styles.iosArtwork, { transform: [{ scale: width / (WIDTH * CAPTURE_SCALE) }] }] : undefined}>
          <WatchlistPoster artwork={artwork} width={ios ? WIDTH * CAPTURE_SCALE : width} snapshot={share.snapshot} url={share.url} />
        </View>
      </View>
      <Text style={styles.meta}>链接有效至 {new Date(share.expiresAt).toLocaleDateString('zh-CN')}</Text>
    </ScrollView> : <ScrollView style={styles.scroll} contentContainerStyle={styles.rows}>
      {rows.map(({ item, url }) => <View key={item.id} style={!url && styles.unavailable}>
        <AppActionRow title={item.title} description={url ? [item.episode, new URL(url).hostname].filter(Boolean).join(' · ') : '这个链接不能分享给好友'}
          icon={Film} trailingIcon={picked.has(item.id) ? Check : Circle} tone={picked.has(item.id) ? 'accent' : 'default'}
          toggle selected={picked.has(item.id)} disabled={!url || !!action} testID={`watchlist-share-item-${item.id}`} onPress={() => toggle(item.id)} />
      </View>)}
    </ScrollView>}
    {!!error && <Text role="alert" style={styles.error}>{error}</Text>}
    {share && copied && !error && <Text accessibilityLiveRegion="polite" style={styles.copyStatus}>链接已复制，可以粘贴到聊天</Text>}
    <View style={styles.actions}>
      {share ? <>
        <AppButton label="分享海报" tone="accent" icon={Share2} testID="watchlist-share-poster" busy={action === 'poster'} disabled={!!action && action !== 'poster'} onPress={() => void run('poster')} />
        <View style={styles.linkActions}>
          <View style={styles.linkAction}><AppButton label="分享链接" tone="quiet" icon={Link2} testID="watchlist-share-link" busy={action === 'link'} disabled={!!action && action !== 'link'} onPress={() => void run('link')} /></View>
          <View style={styles.linkAction}><AppButton label="复制链接" tone="quiet" icon={Copy} testID="watchlist-share-copy" busy={action === 'copy'} disabled={!!action && action !== 'copy'} onPress={() => void run('copy')} /></View>
        </View>
      </> : <AppButton label={selected.length ? `生成分享 · ${selected.length} 部` : '请选择影片'} tone="accent"
        testID="watchlist-share-create" busy={action === 'create'} disabled={!selected.length} onPress={() => void run('create')} />}
    </View>
  </AppActionSheet>;
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0, flexShrink: 1 },
  rows: { paddingTop: 8, paddingBottom: 4, gap: 6 },
  previewBody: { alignItems: 'center', paddingTop: 8, paddingBottom: 4, gap: 9 },
  preview: { overflow: 'hidden', borderRadius: 13 },
  iosArtwork: { position: 'absolute', top: 0, left: 0, transformOrigin: 'top left' },
  meta: { color: colors.muted, fontSize: 12 },
  error: { color: '#ffb6ac', fontSize: 13, paddingVertical: 5 },
  copyStatus: { color: colors.done, fontSize: 12, textAlign: 'center', paddingTop: 4 },
  unavailable: { opacity: 0.48 },
  actions: { paddingTop: 8, paddingBottom: 4, gap: 4 },
  linkActions: { flexDirection: 'row', gap: 4 },
  linkAction: { flex: 1 },
});
