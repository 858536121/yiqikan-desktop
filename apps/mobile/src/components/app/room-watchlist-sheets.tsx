import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Bookmark, Check, ChevronRight, Film, Play, Plus, Send, Users, X } from 'lucide-react-native';
import type { PartnerWatchlistItem, RoomWatchlistShowcaseItem } from '@yiqikan/shared';
import { shareableWatchlistUrl } from '@yiqikan/shared/watchlist-share';
import { appControlColors as colors } from '../../theme/colors';
import { historySiteName } from '../../services/playback-history';
import { formatTime } from '../../utils/time';
import { type Watchlist, watchlistOpenUrl } from '../../services/watchlists';
import { PARTNER_WATCHLIST_ID, findPartnerWatchlistMatch, usePartnerWatchlist } from '../../services/partner-watchlist';
import { AppActionSheet, AppIconButton } from './app-ui';

export function toShowcaseItemsFromPersonal(list: Watchlist): RoomWatchlistShowcaseItem[] {
  const todo = list.items.filter(item => !item.finished);
  const source = todo.length ? todo : list.items;
  const result: RoomWatchlistShowcaseItem[] = [];
  for (const item of source) {
    const url = shareableWatchlistUrl(watchlistOpenUrl(item));
    if (!url) continue;
    result.push({
      id: item.id,
      title: item.title,
      url,
      ...(item.episodeUrl ? { episodeUrl: shareableWatchlistUrl(item.episodeUrl) ?? undefined } : {}),
      ...(item.episode ? { episode: item.episode } : {}),
      ...(item.contentId ? { contentId: item.contentId } : {}),
      progressText: item.finished ? '已看完' : item.currentTime > 0 ? `看到 ${formatTime(item.currentTime)}` : '待看',
    });
  }
  return result;
}

export function toShowcaseItemsFromPartner(items: readonly PartnerWatchlistItem[]): RoomWatchlistShowcaseItem[] {
  const todo = items.filter(item => !item.finished);
  const source = todo.length ? todo : items;
  const result: RoomWatchlistShowcaseItem[] = [];
  for (const item of source) {
    const url = shareableWatchlistUrl(item.episodeUrl || item.url);
    if (!url) continue;
    result.push({
      id: item.id,
      title: item.title,
      url: shareableWatchlistUrl(item.url) ?? url,
      ...(item.episodeUrl ? { episodeUrl: shareableWatchlistUrl(item.episodeUrl) ?? undefined } : {}),
      ...(item.episode ? { episode: item.episode } : {}),
      ...(item.contentId ? { contentId: item.contentId } : {}),
      progressText: item.finished ? '已一起看完' : item.currentTime > 0 ? `看到 ${formatTime(item.currentTime)}` : '待看',
    });
  }
  return result;
}

export function RoomWatchlistSendSheet({
  visible,
  hasPartner,
  partnerNickname,
  sharedItems,
  personalLists,
  sending,
  onSend,
  onManageList,
  onClose,
}: {
  visible: boolean;
  hasPartner: boolean;
  partnerNickname?: string | null;
  sharedItems: readonly PartnerWatchlistItem[];
  personalLists: readonly Watchlist[];
  sending: boolean;
  onSend: (payload: { listName: string; isShared: boolean; items: RoomWatchlistShowcaseItem[] }) => void;
  onManageList?: (listId: string) => void;
  onClose: () => void;
}) {
  const sharedShowcase = toShowcaseItemsFromPartner(sharedItems);
  const sharedTodoCount = sharedItems.filter(item => !item.finished).length;
  return (
    <AppActionSheet
      visible={visible}
      tone="accent"
      heading="展示片单给对方"
      description="发送片单卡片到房间，双方可直接打开一起挑片"
      onClose={() => { if (!sending) onClose(); }}
      closeTestID="room-watchlist-send-close"
    >
      <ScrollView style={styles.scroll} contentContainerStyle={styles.listBody}>
        {hasPartner && (
          <Pressable
            testID="room-watchlist-send-shared"
            accessibilityRole="button"
            accessibilityLabel="我们的片单（双人）"
            disabled={sending || (!sharedShowcase.length && !onManageList)}
            onPress={() => {
              if (sharedShowcase.length) {
                onSend({ listName: '我们的片单', isShared: true, items: sharedShowcase });
              } else {
                onClose();
                onManageList?.(PARTNER_WATCHLIST_ID);
              }
            }}
            style={({ pressed }) => [styles.sendCard, styles.sendCardDual, pressed && styles.pressed]}
          >
            <View style={[styles.sendCardIcon, styles.sendCardIconDual]}>
              <Users size={18} color={colors.accent} strokeWidth={1.9} />
            </View>
            <View style={styles.sendCardCopy}>
              <View style={styles.sendCardTitleRow}>
                <Text style={styles.sendCardTitle} numberOfLines={1}>我们的片单</Text>
                <View style={styles.sendDualTag}>
                  <Text style={styles.sendDualTagText}>双人</Text>
                </View>
              </View>
              <Text style={styles.sendCardDesc} numberOfLines={1}>
                {sharedShowcase.length
                  ? `${sharedTodoCount || sharedShowcase.length} 部待看 · 与 ${partnerNickname || '搭子'} 共建`
                  : '还没有待看影片，先去添几部吧'}
              </Text>
            </View>
            {sharedShowcase.length ? (
              <View style={styles.sendActionPill}>
                <Send size={11} color={colors.accentButton.ink} strokeWidth={2.3} />
                <Text style={styles.sendActionText}>发送</Text>
              </View>
            ) : (
              <View style={styles.emptyActionPill}>
                <Text style={styles.emptyActionText}>去添加</Text>
                <ChevronRight size={12} color={colors.muted} />
              </View>
            )}
          </Pressable>
        )}
        {personalLists.map(list => {
          const items = toShowcaseItemsFromPersonal(list);
          return (
            <Pressable
              key={list.id}
              testID={`room-watchlist-send-${list.id}`}
              accessibilityRole="button"
              accessibilityLabel={list.name}
              disabled={sending || (!items.length && !onManageList)}
              onPress={() => {
                if (items.length) {
                  onSend({ listName: list.name, isShared: false, items });
                } else {
                  onClose();
                  onManageList?.(list.id);
                }
              }}
              style={({ pressed }) => [styles.sendCard, pressed && styles.pressed]}
            >
              <View style={styles.sendCardIcon}>
                <Bookmark size={18} color={colors.accent} strokeWidth={1.85} />
              </View>
              <View style={styles.sendCardCopy}>
                <Text style={styles.sendCardTitle} numberOfLines={1}>{list.name}</Text>
                <Text style={styles.sendCardDesc} numberOfLines={1}>
                  {items.length ? `${items.length} 部影片 · 仅本房临时展示` : '暂无可展示的网页视频'}
                </Text>
              </View>
              {items.length ? (
                <View style={styles.sendActionPill}>
                  <Send size={11} color={colors.accentButton.ink} strokeWidth={2.3} />
                  <Text style={styles.sendActionText}>发送</Text>
                </View>
              ) : (
                <View style={styles.emptyActionPill}>
                  <Text style={styles.emptyActionText}>去添加</Text>
                  <ChevronRight size={12} color={colors.muted} />
                </View>
              )}
            </Pressable>
          );
        })}
      </ScrollView>
    </AppActionSheet>
  );
}

export interface RoomWatchlistViewerData {
  listName: string;
  ownerName: string;
  isShared: boolean;
  items: RoomWatchlistShowcaseItem[];
}

export function RoomWatchlistViewerSheet({
  data,
  isHost,
  hasPartner,
  onPlay,
  onWant,
  onAddToShared,
  onClose,
}: {
  data: RoomWatchlistViewerData | null;
  isHost: boolean;
  hasPartner: boolean;
  onPlay: (item: RoomWatchlistShowcaseItem) => void;
  onWant: (item: RoomWatchlistShowcaseItem) => Promise<void> | void;
  onAddToShared?: (item: RoomWatchlistShowcaseItem) => Promise<void> | void;
  onClose: () => void;
}) {
  const sharedItems = usePartnerWatchlist(state => state.snapshot.items);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);

  return (
    <AppActionSheet
      visible={!!data}
      tone="accent"
      heading={data?.listName || '房间片单'}
      description={data
        ? `${data.ownerName} 展示 · ${isHost ? '点影片立即同步播放' : '点「想看这部」通知房主开播'}`
        : undefined}
      onClose={onClose}
      closeTestID="room-watchlist-viewer-close"
    >
      <ScrollView style={styles.scroll} contentContainerStyle={styles.viewerBody}>
        {data?.items.map(item => {
          const alreadyShared = Boolean(hasPartner && findPartnerWatchlistMatch(sharedItems, item));
          const hostName = historySiteName(item.url);
          const subtitle = [item.episode, item.progressText, hostName].filter(Boolean).join(' · ');
          const isBusy = busyId === item.id;
          const isAdding = addingId === item.id;
          return (
            <Pressable
              key={item.id}
              testID={`room-watchlist-item-${item.id}`}
              accessibilityRole="button"
              accessibilityLabel={`${isHost ? '一起播放' : '想看'} ${item.title}`}
              disabled={!!busyId}
              onPress={() => {
                if (isHost) {
                  onPlay(item);
                } else {
                  setBusyId(item.id);
                  void Promise.resolve(onWant(item)).finally(() => setBusyId(null));
                }
              }}
              style={({ pressed }) => [styles.viewerRow, pressed && styles.pressed]}
            >
              <View style={styles.viewerIcon}>
                <Film size={16} color={colors.accent} strokeWidth={1.8} />
              </View>
              <View style={styles.viewerCopy}>
                <Text style={styles.viewerTitle} numberOfLines={2}>{item.title}</Text>
                {!!subtitle && <Text style={styles.viewerMeta} numberOfLines={1}>{subtitle}</Text>}
              </View>
              <View style={styles.viewerActions}>
                {!data.isShared && hasPartner && onAddToShared && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={alreadyShared ? '已在双人片单' : `将 ${item.title} 加入双人片单`}
                    disabled={alreadyShared || isAdding}
                    onPress={event => {
                      event.stopPropagation?.();
                      setAddingId(item.id);
                      void Promise.resolve(onAddToShared(item)).finally(() => setAddingId(null));
                    }}
                    style={({ pressed }) => [
                      styles.miniAddBtn,
                      alreadyShared && styles.miniAddBtnDone,
                      pressed && styles.pressed,
                    ]}
                  >
                    {alreadyShared ? (
                      <Check size={12} color={colors.muted} strokeWidth={2.3} />
                    ) : (
                      <Plus size={12} color={colors.accent} strokeWidth={2.3} />
                    )}
                    <Text style={[styles.miniAddText, alreadyShared && styles.miniAddTextDone]}>
                      双人
                    </Text>
                  </Pressable>
                )}
                <View style={styles.viewerPlayPill}>
                  {isBusy ? (
                    <ActivityIndicator size="small" color={colors.accentButton.ink} />
                  ) : (
                    <>
                      {isHost && <Play size={11} color={colors.accentButton.ink} fill={colors.accentButton.ink} />}
                      <Text style={styles.viewerPlayText}>{isHost ? '一起播' : '想看'}</Text>
                    </>
                  )}
                </View>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </AppActionSheet>
  );
}

export type RoomWatchlistBannerState =
  | {
      kind: 'showcase';
      id: string;
      text: string;
      cta: string;
      viewer: RoomWatchlistViewerData;
    }
  | {
      kind: 'want';
      id: string;
      text: string;
      cta: string;
      item: RoomWatchlistShowcaseItem;
    };

export function RoomWatchlistBanner({
  banner,
  topOffset,
  onAction,
  onDismiss,
}: {
  banner: RoomWatchlistBannerState | null;
  topOffset: number;
  onAction: (banner: RoomWatchlistBannerState) => void;
  onDismiss: () => void;
}) {
  if (!banner) return null;
  return (
    <View style={[styles.bannerWrap, { top: topOffset }]} pointerEvents="box-none">
      <View style={styles.bannerCard} testID="room-watchlist-banner">
        <View style={styles.bannerIcon}>
          <Bookmark size={15} color={colors.accent} strokeWidth={2} />
        </View>
        <Text style={styles.bannerText} numberOfLines={2}>{banner.text}</Text>
        <TouchableOpacity
          testID="room-watchlist-banner-cta"
          accessibilityRole="button"
          accessibilityLabel={banner.cta}
          activeOpacity={0.82}
          style={styles.bannerCta}
          onPress={() => onAction(banner)}
        >
          <Text style={styles.bannerCtaText}>{banner.cta}</Text>
        </TouchableOpacity>
        <AppIconButton label="关闭提示" icon={X} color={colors.muted} onPress={onDismiss} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0, flexShrink: 1, maxHeight: 360 },
  listBody: { gap: 10, paddingTop: 10, paddingBottom: 12 },
  sendCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 16,
    backgroundColor: '#1E1C24',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FFFFFF16',
  },
  sendCardDual: {
    backgroundColor: '#281C23',
    borderColor: '#FF9F5A45',
  },
  sendCardIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#29222C',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FFFFFF14',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendCardIconDual: {
    backgroundColor: '#F9731622',
    borderColor: '#FF9F5A44',
  },
  sendCardCopy: { flex: 1, minWidth: 0, gap: 3 },
  sendCardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sendCardTitle: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  sendDualTag: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
    backgroundColor: '#F9731628',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FF9F5A4D',
  },
  sendDualTagText: { color: '#FFD2B3', fontSize: 10, fontWeight: '700' },
  sendCardDesc: { color: colors.muted, fontSize: 12 },
  sendActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: colors.accentButton.fill,
  },
  sendActionText: { color: colors.accentButton.ink, fontSize: 12, fontWeight: '700' },
  emptyActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: '#FFFFFF0C',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FFFFFF18',
  },
  emptyActionText: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  viewerBody: { gap: 8, paddingTop: 6, paddingBottom: 12 },
  viewerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 16,
    backgroundColor: '#1E1C24',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FFFFFF16',
  },
  viewerIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: '#291E25',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FFBC9522',
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerCopy: { flex: 1, minWidth: 0, gap: 3 },
  viewerTitle: { color: colors.ink, fontSize: 14.5, fontWeight: '600' },
  viewerMeta: { color: colors.muted, fontSize: 11.5 },
  viewerActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  viewerPlayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minWidth: 68,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 11,
    backgroundColor: colors.accentButton.fill,
  },
  viewerPlayText: {
    color: colors.accentButton.ink,
    fontSize: 12,
    fontWeight: '700',
  },
  miniAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#F9731618',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#F9731644',
  },
  miniAddBtnDone: {
    backgroundColor: '#FFFFFF0A',
    borderColor: colors.line,
  },
  miniAddText: { color: colors.accent, fontSize: 11, fontWeight: '600' },
  miniAddTextDone: { color: colors.muted },
  pressed: { opacity: 0.78 },
  bannerWrap: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 55,
  },
  bannerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 12,
    paddingRight: 4,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: '#251A22F2',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FF9F5A66',
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  bannerIcon: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: '#F9731624',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerText: { flex: 1, color: colors.paper, fontSize: 12, fontWeight: '600', lineHeight: 17 },
  bannerCta: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: colors.accentButton.fill,
  },
  bannerCtaText: { color: colors.accentButton.ink, fontSize: 12, fontWeight: '700' },
});
