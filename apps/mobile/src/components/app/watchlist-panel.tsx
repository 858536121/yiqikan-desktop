import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, FlatList, Keyboard, KeyboardAvoidingView, Platform, Pressable,
  ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import {
  ArrowUpRight, Bookmark, Check, ChevronLeft, ChevronRight, ClipboardPaste, Compass,
  Ellipsis, Film, Link2, LockKeyhole, Pin, Play, Plus, Send, Share2, Trash2, Trophy, Users, X,
} from 'lucide-react-native';
import type { PartnerWatchlistItem, RoomWatchlistShowcaseItem } from '@yiqikan/shared';
import { APP_BACKGROUND, appControlColors as colors } from '../../theme/colors';
import { formatTime } from '../../utils/time';
import { historySiteName } from '../../services/playback-history';
import {
  createWatchlist, deleteWatchlist, loadWatchlists, nextWatchlistItem, removeWatchlistItem, renameWatchlist,
  saveWatchlistItem, useWatchlists, watchlistOpenUrl, type Watchlist, type WatchlistItem,
} from '../../services/watchlists';
import {
  PARTNER_WATCHLIST_ID, addToPartnerWatchlist, findPartnerWatchlistMatch, refreshPartnerWatchlist,
  removeFromPartnerWatchlist, usePartnerWatchlist,
} from '../../services/partner-watchlist';
import { createPartnerWaitingRoom, refreshPartnerStatus, usePartnerStore } from '../../services/partner';
import { useAccountProfile } from '../../services/account-auth';
import { isWatchlistLinkForMedia, sameWatchlistMedia, watchlistUrl, type WatchlistLocation } from '../../utils/watchlist-media';
import { showConfirm } from '../../store/useDialogStore';
import { useRoomStore } from '../../store/useRoomStore';
import { WatchlistCover } from './watchlist-ui';
import { AppActionRow, AppActionSheet, AppButton, AppIconButton } from './app-ui';
import { WatchlistShareSheet } from './watchlist-share-sheet';
import { PartnerBindSheet } from './partner-stage';
import { toShowcaseItemsFromPartner, toShowcaseItemsFromPersonal } from './room-watchlist-sheets';

type Editor = 'create' | 'rename' | 'link' | 'partner-link';
type PartnerFilter = 'todo' | 'done';

export function WatchlistPanel({
  listId,
  startSharing = false,
  inRoom = false,
  isHost = false,
  onSelect,
  onClose,
  onPlay,
  onPlayPartnerItem,
  onWantItem,
  onShowcaseToRoom,
  onBrowse,
  onBrowsePartner,
  registerBack,
}: {
  listId?: string;
  startSharing?: boolean;
  inRoom?: boolean;
  isHost?: boolean;
  onSelect: (id?: string) => void;
  onClose: () => void;
  onPlay: (item: WatchlistItem, listId: string) => void;
  onPlayPartnerItem?: (item: PartnerWatchlistItem) => void;
  onWantItem?: (item: RoomWatchlistShowcaseItem) => Promise<void> | void;
  onShowcaseToRoom?: (payload: { listName: string; isShared: boolean; items: RoomWatchlistShowcaseItem[] }) => Promise<void> | void;
  onBrowse: (list: Watchlist) => void;
  onBrowsePartner?: () => void;
  registerBack: (handler: (() => void) | null) => void;
}) {
  const { data, status } = useWatchlists();
  const partnerStatus = usePartnerStore(state => state.status);
  const myAccountId = useAccountProfile(state => state.summary?.userId ?? null);
  const partnerWatchlist = usePartnerWatchlist(state => state.snapshot);
  const partnerLoading = usePartnerWatchlist(state => state.loading);

  const isPartnerDetail = listId === PARTNER_WATCHLIST_ID;
  const list = !isPartnerDetail ? data.lists.find(entry => entry.id === listId) : undefined;
  const hasPartner = Boolean(partnerStatus?.relation || partnerWatchlist.relationId);
  const partnerNickname = partnerStatus?.relation?.partner.nickname || partnerWatchlist.partnerNickname || '搭子';

  const [editor, setEditor] = useState<Editor>();
  const [name, setName] = useState('');
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [options, setOptions] = useState(false);
  const [addMenu, setAddMenu] = useState(false);
  const [sharing, setSharing] = useState(startSharing);
  const [bindSheetOpen, setBindSheetOpen] = useState(false);
  const [partnerFilter, setPartnerFilter] = useState<PartnerFilter>('todo');
  const [addingToSharedId, setAddingToSharedId] = useState<string | null>(null);
  const [showcasing, setShowcasing] = useState(false);

  const next = list && nextWatchlistItem(list);
  const finished = list?.items.filter(item => item.finished).length ?? 0;
  const partnerTodo = partnerWatchlist.items.filter(item => !item.finished);
  const partnerDone = partnerWatchlist.items.filter(item => item.finished);
  const partnerVisibleItems = partnerFilter === 'done' ? partnerDone : partnerTodo;

  const notify = (message: string) => useRoomStore.getState().showToast(message);

  useEffect(() => {
    void refreshPartnerStatus().catch(() => {});
    void refreshPartnerWatchlist().catch(() => {});
  }, []);

  const goBack = () => {
    if (saving) return;
    Keyboard.dismiss();
    if (bindSheetOpen) setBindSheetOpen(false);
    else if (sharing) setSharing(false);
    else if (addMenu) setAddMenu(false);
    else if (editor) setEditor(undefined);
    else if (options) setOptions(false);
    else if (list || isPartnerDetail) onSelect();
    else onClose();
  };
  useEffect(() => {
    registerBack(goBack);
    return () => registerBack(null);
  });
  useEffect(() => {
    setEditor(undefined);
    setOptions(false);
    setAddMenu(false);
    setSharing(startSharing);
    setPartnerFilter('todo');
  }, [listId, startSharing]);

  function edit(mode: Editor) {
    setName(mode === 'rename' ? list?.name ?? '' : '');
    setLink('');
    setError('');
    setOptions(false);
    setEditor(mode);
  }

  function fillLink(value: string) {
    const text = value.trim();
    if (!text) { setError('剪贴板没有可粘贴的链接'); return; }
    setLink(text.slice(0, 4096));
    setError('');
  }

  async function pasteLink() {
    try { fillLink(await Clipboard.getStringAsync()); }
    catch { setError('无法读取剪贴板，可长按输入框粘贴'); }
  }

  async function save() {
    if (saving || !editor) return;
    const isLinkEditor = editor === 'link' || editor === 'partner-link';
    const url = isLinkEditor ? watchlistUrl(link) : undefined;
    if (isLinkEditor && !url) { setError('请输入完整的 http 或 https 视频链接'); return; }
    if (!isLinkEditor && !name.trim()) { setError('请输入片单名称'); return; }
    setSaving(true);
    setError('');
    try {
      if (editor === 'create') onSelect((await createWatchlist(name)).id);
      if (editor === 'rename' && list) await renameWatchlist(list.id, name);
      if (editor === 'link' && list && url) {
        const result = await saveWatchlistItem({ url }, name, undefined, list.id);
        if (!result.added) { setError('这个链接已经在片单里'); return; }
      }
      if (editor === 'partner-link' && url) {
        const result = await addToPartnerWatchlist({ url, title: name.trim() || undefined });
        if (!result.added) { notify('已在双人片单中，已同步更新'); }
        else { notify(`已加入双人片单，${partnerNickname}打开就能看到`); }
        Keyboard.dismiss();
        setEditor(undefined);
        return;
      }
      Keyboard.dismiss();
      setEditor(undefined);
      notify(isLinkEditor ? '链接已保存' : '片单已保存');
    } catch (cause) { setError(cause instanceof Error ? cause.message : '保存失败，请重试'); }
    finally { setSaving(false); }
  }

  const removeItem = (item: WatchlistItem, from: Watchlist) => showConfirm({
    title: '移出片单', message: `从「${from.name}」移出「${item.title}」？`, confirmText: '移出', type: 'danger',
    onConfirm: async () => { await removeWatchlistItem(from.id, item.id); notify('已移出片单'); },
  });
  const removePartnerItem = (item: PartnerWatchlistItem) => showConfirm({
    title: '移出双人片单', message: `从「我们的片单」移出「${item.title}」？双方都会同步移除。`, confirmText: '移出', type: 'danger',
    onConfirm: async () => {
      try {
        await removeFromPartnerWatchlist({ itemId: item.id });
        notify('已从双人片单移出');
      } catch (cause) {
        notify(cause instanceof Error ? cause.message : '移出失败，请重试');
      }
    },
  });
  const removeList = (target: Watchlist) => showConfirm({
    title: '删除片单', message: `删除「${target.name}」及其中的片单记录？`, confirmText: '删除', type: 'danger',
    onConfirm: async () => { await deleteWatchlist(target.id); onSelect(); notify('已删除片单'); },
  });

  async function handleCopyToShared(item: WatchlistItem) {
    if (!hasPartner) {
      setBindSheetOpen(true);
      return;
    }
    if (addingToSharedId) return;
    setAddingToSharedId(item.id);
    try {
      const result = await addToPartnerWatchlist({
        url: item.url,
        episodeUrl: item.episodeUrl,
        episode: item.episode,
        contentId: item.contentId,
        title: item.title,
        currentTime: item.currentTime,
        duration: item.duration,
        finished: item.finished,
        watchedAt: item.watchedAt,
      });
      notify(result.added ? `已加入双人片单，${partnerNickname}打开就能看到` : '已在双人片单中');
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : '加入双人片单失败，请重试');
    } finally {
      setAddingToSharedId(null);
    }
  }

  async function handleShowcase(payload: { listName: string; isShared: boolean; items: RoomWatchlistShowcaseItem[] }) {
    if (!onShowcaseToRoom || showcasing) return;
    if (!payload.items.length) {
      notify('片单里还没有可展示的网页视频');
      return;
    }
    setShowcasing(true);
    try {
      await onShowcaseToRoom(payload);
    } finally {
      setShowcasing(false);
    }
  }

  function handlePartnerRowPress(item: PartnerWatchlistItem) {
    if (inRoom && !isHost && onWantItem) {
      void onWantItem({
        id: item.id,
        title: item.title,
        url: item.url,
        ...(item.episodeUrl ? { episodeUrl: item.episodeUrl } : {}),
        ...(item.episode ? { episode: item.episode } : {}),
        ...(item.contentId ? { contentId: item.contentId } : {}),
      });
      return;
    }
    onPlayPartnerItem?.(item);
  }

  function handlePersonalRowPress(item: WatchlistItem, targetListId: string) {
    if (inRoom && !isHost && onWantItem) {
      void onWantItem({
        id: item.id,
        title: item.title,
        url: watchlistOpenUrl(item),
        ...(item.episodeUrl ? { episodeUrl: item.episodeUrl } : {}),
        ...(item.episode ? { episode: item.episode } : {}),
        ...(item.contentId ? { contentId: item.contentId } : {}),
      });
      return;
    }
    onPlay(item, targetListId);
  }

  const isLinkEditor = editor === 'link' || editor === 'partner-link';
  const editorTitle = editor === 'partner-link'
    ? '加入双人片单'
    : editor === 'link'
      ? '添加视频链接'
      : editor === 'rename'
        ? '重命名片单'
        : '新建片单';

  const canShowcasePartner = inRoom && !!onShowcaseToRoom && toShowcaseItemsFromPartner(partnerWatchlist.items).length > 0;
  const canShowcasePersonal = inRoom && !!onShowcaseToRoom && !!list && toShowcaseItemsFromPersonal(list).length > 0;

  return <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <View style={styles.nav}>
      <AppIconButton label="返回" testID="watchlist-back" icon={ChevronLeft} onPress={goBack} />
      <Text style={styles.navTitle} numberOfLines={1}>
        {editor ? '' : isPartnerDetail ? '我们的片单' : list?.name ?? '我的'}
      </Text>
      {!editor && status === 'ready' && (isPartnerDetail ? <>
        {canShowcasePartner && (
          <AppButton
            compact
            tone="accent"
            label="给对方看"
            icon={Send}
            busy={showcasing}
            testID="watchlist-showcase-partner"
            onPress={() => void handleShowcase({
              listName: '我们的片单',
              isShared: true,
              items: toShowcaseItemsFromPartner(partnerWatchlist.items),
            })}
          />
        )}
        <AppIconButton label="添加视频" icon={Plus} highlighted testID="watchlist-partner-add" onPress={() => setAddMenu(true)} />
        <AppIconButton label="管理片单" icon={options ? X : Ellipsis} expanded={options} onPress={() => setOptions(value => !value)} />
      </> : list ? <>
        {canShowcasePersonal && (
          <AppButton
            compact
            tone="accent"
            label="给对方看"
            icon={Send}
            busy={showcasing}
            testID="watchlist-showcase-personal"
            onPress={() => void handleShowcase({
              listName: list.name,
              isShared: false,
              items: toShowcaseItemsFromPersonal(list),
            })}
          />
        )}
        {!!list.items.length && <AppIconButton label="分享片单" icon={Share2} testID="watchlist-share" onPress={() => setSharing(true)} />}
        {!!list.items.length && <AppIconButton label="添加视频" icon={Plus} highlighted testID="watchlist-add-link" onPress={() => setAddMenu(true)} />}
        <AppIconButton label="片单设置" icon={options ? X : Ellipsis} expanded={options} onPress={() => setOptions(value => !value)} />
      </> : <AppButton label="新建片单" icon={Plus} testID="watchlist-create" onPress={() => edit('create')} />)}
    </View>

    {editor ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={styles.pageTitle}>{editorTitle}</Text>
      {isLinkEditor && <View style={styles.destination}>
        {editor === 'partner-link' ? <Users size={15} color={colors.accent} /> : <Bookmark size={15} color={colors.accent} />}
        <Text style={styles.meta} numberOfLines={1}>
          {editor === 'partner-link' ? `存入我们的片单 · 与 ${partnerNickname} 同步` : `存入 ${list?.name || ''}`}
        </Text>
      </View>}
      <View style={styles.form}>
        {isLinkEditor && <>
          <View style={styles.fieldHeader}>
            <Text style={styles.fieldLabel}>视频链接</Text>
            {Clipboard.isPasteButtonAvailable ? <Clipboard.ClipboardPasteButton
              style={styles.nativePaste} displayMode="iconAndLabel" acceptedContentTypes={['plain-text']}
              backgroundColor={colors.surface} foregroundColor={colors.paper}
              onPress={data => { if (!saving && data.type === 'text') fillLink(data.text); }} />
              : <AppButton label="粘贴" icon={ClipboardPaste} tone="quiet" disabled={saving} onPress={() => void pasteLink()} />}
          </View>
          <TextInput testID="watchlist-url" accessibilityLabel="视频链接" style={styles.input} placeholder="https://"
            placeholderTextColor={colors.muted} value={link} onChangeText={setLink} editable={!saving}
            autoCapitalize="none" autoCorrect={false} keyboardType="url" maxLength={4096} />
        </>}
        <Text style={styles.fieldLabel}>{isLinkEditor ? '视频标题（选填）' : '片单名称'}</Text>
        <TextInput testID="watchlist-name" accessibilityLabel={isLinkEditor ? '视频标题' : '片单名称'} style={styles.input}
          placeholder={isLinkEditor ? '例如：周五一起看这部' : '例如：周五电影夜'} placeholderTextColor={colors.muted} value={name}
          onChangeText={setName} editable={!saving} maxLength={isLinkEditor ? 80 : 30} onSubmitEditing={() => void save()} />
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        <AppButton label={isLinkEditor ? '保存链接' : '保存片单'} tone="primary" testID="watchlist-submit" busy={saving} onPress={() => void save()} />
      </View>
    </ScrollView> : status === 'loading' ? <ActivityIndicator style={styles.center} color={colors.accent} /> :
      status === 'error' ? <View style={styles.center}><Text style={styles.meta}>暂时无法读取片单</Text>
        <AppButton label="重试" onPress={() => void loadWatchlists()} /></View> :
      isPartnerDetail ? <FlatList key="partner-watchlist" data={partnerVisibleItems} keyExtractor={item => item.id} contentContainerStyle={styles.content}
        ListHeaderComponent={<>
          <View style={styles.partnerDetailTop}>
            <View style={styles.partnerSyncPill}>
              <Users size={12} color={colors.accent} />
              <Text style={styles.partnerSyncText}>与 {partnerNickname} 共建 · 双方实时同步</Text>
            </View>
            <View style={styles.filterPills}>
              <Pressable
                testID="partner-filter-todo"
                onPress={() => setPartnerFilter('todo')}
                style={[styles.filterPill, partnerFilter === 'todo' && styles.filterPillActive]}
              >
                <Text style={[styles.filterPillText, partnerFilter === 'todo' && styles.filterPillTextActive]}>
                  待看 ({partnerTodo.length})
                </Text>
              </Pressable>
              <Pressable
                testID="partner-filter-done"
                onPress={() => setPartnerFilter('done')}
                style={[styles.filterPill, partnerFilter === 'done' && styles.filterPillActive]}
              >
                <Text style={[styles.filterPillText, partnerFilter === 'done' && styles.filterPillTextActive]}>
                  一起看过 ({partnerDone.length})
                </Text>
              </Pressable>
            </View>
          </View>
          {partnerLoading && !partnerWatchlist.items.length && <ActivityIndicator style={styles.partnerLoading} color={colors.accent} />}
          {!partnerLoading && !partnerVisibleItems.length && (
            <WatchlistCover tall>
              <View style={styles.hero}>
                <View style={styles.heroTag}><Users size={14} color={colors.paper} /><Text style={styles.heroTagText}>我们的片单</Text></View>
                <Text accessibilityRole="header" style={styles.heroTitle}>
                  {partnerFilter === 'done' ? '还没有一起看完的影片' : '一起攒想看的片吧'}
                </Text>
                <Text style={styles.heroMeta}>
                  {partnerFilter === 'done'
                    ? '两人在房间一起看完后会自动记在这里。'
                    : `存进来的影片，${partnerNickname}打开片单就能立刻看到。`}
                </Text>
                {partnerFilter === 'todo' && (
                  <View style={styles.heroAction}>
                    <AppButton label="添加视频" icon={Plus} tone="primary" testID="partner-watchlist-empty-add" onPress={() => setAddMenu(true)} />
                  </View>
                )}
              </View>
            </WatchlistCover>
          )}
        </>}
        ItemSeparatorComponent={Separator}
        renderItem={({ item }) => {
          const addedByMe = Boolean(myAccountId && item.addedByAccountId === myAccountId);
          const addedLabel = addedByMe ? '你加入' : `${item.addedByNickname || partnerNickname}加入`;
          const subtitle = [
            item.episode,
            item.finished ? '已一起看完' : item.currentTime ? `看到 ${formatTime(item.currentTime)}` : '待看',
            addedLabel,
            historySiteName(item.url),
          ].filter(Boolean).join(' · ');
          return <View style={styles.mediaRow}>
            <Pressable accessibilityRole="button" testID={`partner-watchlist-item-${item.id}`}
              accessibilityLabel={`${item.title}，${subtitle}`}
              android_ripple={{ color: '#FFFFFF12' }} style={({ pressed }) => [styles.mediaBody, pressed && styles.pressed]}
              onPress={() => handlePartnerRowPress(item)}>
              <View style={[styles.mediaTile, item.finished && styles.completedTile]}>
                {item.finished ? <Check size={18} strokeWidth={2.2} color={colors.done} /> : <Film size={17} strokeWidth={1.75} color={colors.accent} />}
              </View>
              <View style={styles.mediaCopy}>
                <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
                <Text style={styles.meta} numberOfLines={1}>{subtitle}</Text>
              </View>
              {!options && (
                inRoom && !isHost ? (
                  <View style={styles.wantTag}><Text style={styles.wantTagText}>想看</Text></View>
                ) : (
                  <View style={styles.playDisc}><Play size={13} color={colors.paper} fill={colors.paper} /></View>
                )
              )}
            </Pressable>
            {options && <AppIconButton label={`移出 ${item.title}`} color="#DDA39A" icon={Trash2} onPress={() => removePartnerItem(item)} />}
          </View>;
        }} /> :
      list ? <FlatList key={list.id} data={list.items} keyExtractor={item => item.id} contentContainerStyle={styles.content}
        ListHeaderComponent={<>
          {options && <View style={styles.menu}>
            <AppButton label="重命名" onPress={() => edit('rename')} />
            {data.lists.length > 1 && <AppButton label="删除片单" icon={Trash2} tone="quiet" onPress={() => {
              setOptions(false);
              removeList(list);
            }} />}
          </View>}
          {next ? <ResumeCard item={next} onPlay={() => handlePersonalRowPress(next, list.id)} inRoomMember={inRoom && !isHost} /> :
            list.items.length ? <WatchlistCover tall><View style={styles.hero}>
              <View style={styles.heroTag}><Trophy size={14} color={colors.paper} /><Text style={styles.heroTagText}>全部完成</Text></View>
              <Text accessibilityRole="header" style={styles.heroTitle}>片单已看完</Text>
              <Text style={styles.heroMeta}>{finished} 部视频已看完</Text>
            </View></WatchlistCover> : <WatchlistCover tall><View style={styles.hero}>
              <Text accessibilityRole="header" style={styles.heroTitle}>把想看的留到下次</Text>
              <Text style={styles.heroMeta}>存下视频或剧集，下次打开接着看。</Text>
              <View style={styles.heroAction}><AppButton label="添加视频" icon={Plus} tone="primary"
                testID="watchlist-add-link" onPress={() => setAddMenu(true)} /></View>
            </View></WatchlistCover>}
          {!!list.items.length && <SectionTitle title="片单内容" subtitle={`${finished} / ${list.items.length} 个已看完`} />}
        </>}
        ItemSeparatorComponent={Separator}
        renderItem={({ item }) => {
          const alreadyInShared = Boolean(hasPartner && findPartnerWatchlistMatch(partnerWatchlist.items, item));
          const isCopying = addingToSharedId === item.id;
          return <View style={styles.mediaRow}>
            <Pressable accessibilityRole="button" testID="watchlist-play-item" accessibilityLabel={`播放 ${item.title}，${itemSubtitle(item)}`}
              android_ripple={{ color: '#FFFFFF12' }} style={({ pressed }) => [styles.mediaBody, pressed && styles.pressed]}
              onPress={() => handlePersonalRowPress(item, list.id)}>
              <View style={[styles.mediaTile, item.finished && styles.completedTile]}>
                {item.finished ? <Check size={18} strokeWidth={2.2} color={colors.done} /> : <Film size={17} strokeWidth={1.75} color={colors.accent} />}
              </View>
              <View style={styles.mediaCopy}>
                <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
                <Text style={styles.meta} numberOfLines={1}>{itemSubtitle(item)}</Text>
              </View>
            </Pressable>
            {!options && hasPartner && (
              <Pressable
                testID={`watchlist-copy-shared-${item.id}`}
                accessibilityRole="button"
                accessibilityLabel={alreadyInShared ? '已在双人片单' : `将 ${item.title} 加入双人片单`}
                disabled={alreadyInShared || isCopying}
                onPress={() => void handleCopyToShared(item)}
                style={({ pressed }) => [
                  styles.joinDualBtn,
                  alreadyInShared && styles.joinDualBtnDone,
                  pressed && styles.pressed,
                ]}
              >
                {alreadyInShared ? <Check size={12} color={colors.muted} strokeWidth={2.4} /> : <Users size={12} color={colors.accent} strokeWidth={2} />}
                <Text style={[styles.joinDualText, alreadyInShared && styles.joinDualTextDone]}>
                  {alreadyInShared ? '已在双人' : '加入双人'}
                </Text>
              </Pressable>
            )}
            {!options && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={inRoom && !isHost ? `想看 ${item.title}` : `播放 ${item.title}`}
                onPress={() => handlePersonalRowPress(item, list.id)}
                style={styles.playBtnHit}
              >
                {inRoom && !isHost ? (
                  <View style={styles.wantTag}><Text style={styles.wantTagText}>想看</Text></View>
                ) : (
                  <View style={styles.playDisc}><Play size={13} color={colors.paper} fill={colors.paper} /></View>
                )}
              </Pressable>
            )}
            {options && <AppIconButton label={`移出 ${item.title}`} color="#DDA39A" icon={Trash2} onPress={() => removeItem(item, list)} />}
          </View>;
        }} /> :
        <FlatList data={data.lists} keyExtractor={entry => entry.id} contentContainerStyle={styles.content}
          ListHeaderComponent={<>
            <Text accessibilityRole="header" style={styles.pageTitle}>片单</Text>
            {hasPartner ? (
              <DualWatchlistHeroCard
                partnerNickname={partnerNickname}
                todoCount={partnerTodo.length}
                doneCount={partnerDone.length}
                inRoom={inRoom}
                canShowcase={canShowcasePartner}
                showcasing={showcasing}
                onOpen={() => onSelect(PARTNER_WATCHLIST_ID)}
                onShowcase={() => void handleShowcase({
                  listName: '我们的片单',
                  isShared: true,
                  items: toShowcaseItemsFromPartner(partnerWatchlist.items),
                })}
                onCreatePartnerRoom={() => void createPartnerWaitingRoom().catch(() => {})}
              />
            ) : (
              <DualWatchlistBindHeroCard onBind={() => setBindSheetOpen(true)} />
            )}
            <View style={styles.section}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>我的片单</Text>
              <View style={styles.localInline}><LockKeyhole size={12} color={colors.muted} /><Text style={styles.meta}>仅自己可见</Text></View>
            </View>
          </>}
          ItemSeparatorComponent={Separator}
          renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={item.name} testID="watchlist-select"
            android_ripple={{ color: '#FFFFFF12' }} style={({ pressed }) => [styles.mediaBody, pressed && styles.pressed]} onPress={() => onSelect(item.id)}>
            <View style={styles.mediaTile}><Bookmark size={17} strokeWidth={1.75} color={colors.accent} /></View>
            <View style={styles.mediaCopy}>
              <Text style={styles.title} numberOfLines={2}>{item.name}</Text>
              <Text style={styles.meta}>{item.items.length} 个视频 · 仅本机</Text>
            </View>
            <ArrowUpRight size={17} color={colors.muted} />
          </Pressable>} />}
    {sharing && list && <WatchlistShareSheet key={list.id} list={list} onClose={() => setSharing(false)} />}
    <WatchlistAddMenu
      listName={addMenu ? (isPartnerDetail ? '我们的片单（双人）' : list?.name) : undefined}
      onClose={() => setAddMenu(false)}
      onPaste={() => { setAddMenu(false); edit(isPartnerDetail ? 'partner-link' : 'link'); }}
      onBrowse={() => {
        setAddMenu(false);
        if (isPartnerDetail) onBrowsePartner?.();
        else if (list) onBrowse(list);
      }}
    />
    <PartnerBindSheet
      visible={bindSheetOpen}
      onClose={() => setBindSheetOpen(false)}
      onBound={() => {
        setBindSheetOpen(false);
        void refreshPartnerStatus({ force: true }).catch(() => {});
        void refreshPartnerWatchlist({ force: true }).catch(() => {});
      }}
    />
  </KeyboardAvoidingView>;
}

function DualWatchlistHeroCard({
  partnerNickname,
  todoCount,
  doneCount,
  inRoom,
  canShowcase,
  showcasing,
  onOpen,
  onShowcase,
  onCreatePartnerRoom,
}: {
  partnerNickname: string;
  todoCount: number;
  doneCount: number;
  inRoom: boolean;
  canShowcase: boolean;
  showcasing: boolean;
  onOpen: () => void;
  onShowcase: () => void;
  onCreatePartnerRoom: () => void;
}) {
  const total = todoCount + doneCount;
  return (
    <Pressable testID="partner-watchlist-hero" accessibilityRole="button" accessibilityLabel="我们的片单"
      onPress={onOpen} android_ripple={{ color: '#FFFFFF20' }} style={({ pressed }) => [styles.featured, pressed && styles.pressed]}>
      <WatchlistCover compact>
        <View style={styles.dualHero}>
          <View style={styles.dualHeroTop}>
            <View style={styles.heroTag}>
              <Users size={12} color={colors.paper} />
              <Text style={styles.heroTagText}>和 {partnerNickname} 共建 · 双方同步</Text>
            </View>
            {inRoom && canShowcase ? (
              <Pressable
                testID="partner-hero-showcase"
                accessibilityRole="button"
                accessibilityLabel="将我们的片单发到房间给对方看"
                disabled={showcasing}
                onPress={event => {
                  event.stopPropagation?.();
                  onShowcase();
                }}
                style={({ pressed }) => [styles.heroChipAction, pressed && styles.pressed]}
              >
                <Send size={11} color={colors.accentButton.ink} strokeWidth={2.3} />
                <Text style={styles.heroChipActionText}>{showcasing ? '发送中' : '发给 TA'}</Text>
              </Pressable>
            ) : !inRoom && total > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="约搭子一起看"
                onPress={event => {
                  event.stopPropagation?.();
                  onCreatePartnerRoom();
                }}
                style={({ pressed }) => [styles.heroChipSubtle, pressed && styles.pressed]}
              >
                <Text style={styles.heroChipSubtleText}>约 TA 看</Text>
              </Pressable>
            ) : null}
          </View>
          <View style={styles.dualHeroFoot}>
            <View style={styles.dualHeroCopy}>
              <Text style={styles.dualHeroTitle} numberOfLines={1}>我们的片单</Text>
              <Text style={styles.heroMeta} numberOfLines={1}>
                {total ? `${todoCount} 部待看 · 已一起看完 ${doneCount} 部` : '一起攒想看的剧，双方打开就能看到'}
              </Text>
              {total > 0 && <Progress value={doneCount / total} />}
            </View>
            <View style={styles.openDisc}>
              <ArrowUpRight size={19} strokeWidth={2} color="#332016" />
            </View>
          </View>
        </View>
      </WatchlistCover>
    </Pressable>
  );
}

function DualWatchlistBindHeroCard({ onBind }: { onBind: () => void }) {
  return (
    <Pressable testID="partner-watchlist-bind-card" accessibilityRole="button" accessibilityLabel="绑定搭子开启双人片单"
      onPress={onBind} android_ripple={{ color: '#FFFFFF20' }} style={({ pressed }) => [styles.featured, pressed && styles.pressed]}>
      <WatchlistCover compact>
        <View style={styles.dualHero}>
          <View style={styles.dualHeroTop}>
            <View style={styles.heroTag}>
              <Users size={12} color={colors.paper} />
              <Text style={styles.heroTagText}>双人片单</Text>
            </View>
            <View testID="partner-watchlist-bind-btn" style={styles.heroChipAction}>
              <Text style={styles.heroChipActionText}>去绑定</Text>
              <ArrowUpRight size={12} color={colors.accentButton.ink} strokeWidth={2.3} />
            </View>
          </View>
          <View style={styles.dualHeroCopy}>
            <Text style={styles.dualHeroTitle}>绑定搭子，一起攒片</Text>
            <Text style={styles.heroMeta} numberOfLines={2}>绑定后各自存的剧会自动同步到「我们的片单」，开房一键挑片。</Text>
          </View>
        </View>
      </WatchlistCover>
    </Pressable>
  );
}

function SectionTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return <View style={styles.section}>
    <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
    {!!subtitle && <Text style={styles.meta}>{subtitle}</Text>}
  </View>;
}

function Separator() {
  return <View style={styles.separator} />;
}

function itemSubtitle(item: WatchlistItem) {
  return [item.episode, item.finished ? '已看完' : item.currentTime ? `看到 ${formatTime(item.currentTime)}` : '待看', historySiteName(item.url)].filter(Boolean).join(' · ');
}

function Progress({ value }: { value: number }) {
  return <View style={styles.track}><View style={[styles.fill, { width: `${Math.min(1, Math.max(0, value)) * 100}%` }]} /></View>;
}

function ResumeCard({ item, onPlay, inRoomMember }: { item: WatchlistItem; onPlay: () => void; inRoomMember?: boolean }) {
  return <WatchlistCover tall><View style={styles.hero}>
    <View style={styles.heroTag}><Play size={13} color={colors.paper} fill={colors.paper} /><Text style={styles.heroTagText}>{item.currentTime ? '接着看' : '下次看'}</Text></View>
    <Text accessibilityRole="header" style={styles.heroTitle} numberOfLines={2}>{item.title}</Text>
    <Text style={styles.heroMeta} numberOfLines={1}>{[item.episode, historySiteName(item.url)].filter(Boolean).join(' · ')}</Text>
    {item.currentTime > 0 && item.duration > 0 && <View style={styles.resumeProgress}>
      <Progress value={item.currentTime / item.duration} />
      <View style={styles.timeRow}><Text style={styles.time}>{formatTime(item.currentTime)}</Text><Text style={styles.time}>{formatTime(item.duration)}</Text></View>
    </View>}
    <View style={styles.heroAction}><AppButton label={inRoomMember ? '想看这部' : item.currentTime ? '继续播放' : '打开播放'} icon={Play}
      tone="primary" testID="watchlist-resume" onPress={onPlay} /></View>
  </View></WatchlistCover>;
}

function WatchlistAddMenu({ listName, onClose, onPaste, onBrowse }: {
  listName?: string;
  onClose: () => void;
  onPaste: () => void;
  onBrowse: () => void;
}) {
  const actions = [
    { id: 'watchlist-add-paste', title: '粘贴链接', description: '手里已经有视频网址', icon: Link2, onPress: onPaste },
    { id: 'watchlist-add-browse', title: '去观看页选', description: '找到视频或某一集再保存', icon: Compass, onPress: onBrowse },
  ];
  return <AppActionSheet visible={!!listName} heading="添加视频" description={listName} onClose={onClose}>
    <View style={styles.sheetLists}>
      {actions.map(({ id, title, description, icon: Icon, onPress }, index) => <React.Fragment key={id}>
        {!!index && <Separator />}
        <AppActionRow testID={id} title={title} description={description} icon={Icon} trailingIcon={ChevronRight} onPress={onPress} />
      </React.Fragment>)}
    </View>
  </AppActionSheet>;
}

export function WatchlistPicker({
  target,
  title,
  hasPartner = false,
  partnerNickname,
  pinSite,
  onClose,
  onSelect,
  onRemove,
  onSelectPartner,
  onRemovePartner,
}: {
  target: WatchlistLocation | null;
  title?: string;
  hasPartner?: boolean;
  partnerNickname?: string | null;
  pinSite?: { domain: string; pinned: boolean; onPress: () => void } | null;
  onClose: () => void;
  onSelect: (list: Watchlist) => void;
  onRemove: (list: Watchlist) => void;
  onSelectPartner?: () => void;
  onRemovePartner?: () => void;
}) {
  const lists = useWatchlists(state => state.data.lists);
  const partnerItems = usePartnerWatchlist(state => state.snapshot.items);
  const savedInPartner = Boolean(target && hasPartner && findPartnerWatchlistMatch(partnerItems, target));

  return <AppActionSheet visible={!!target} tone="accent" heading="存入片单" description={title} onClose={onClose} closeTestID="watchlist-picker-close">
    <ScrollView style={styles.pickerScroll} contentContainerStyle={styles.pickerListBody}>
      {target && hasPartner && onSelectPartner && (
        <View style={[styles.pickerCard, styles.pickerCardDual]}>
          <Pressable
            testID="watchlist-picker-partner"
            accessibilityRole="button"
            accessibilityLabel="加入双人片单"
            disabled={savedInPartner}
            onPress={onSelectPartner}
            style={({ pressed }) => [styles.pickerCardMain, pressed && styles.pressed]}
          >
            <View style={[styles.pickerIconBox, styles.pickerIconBoxDual, savedInPartner && styles.pickerIconBoxDone]}>
              {savedInPartner
                ? <Check size={17} color={colors.done} strokeWidth={2.3} />
                : <Users size={17} color={colors.accent} strokeWidth={1.9} />}
            </View>
            <View style={styles.pickerCopy}>
              <View style={styles.pickerTitleRow}>
                <Text style={styles.pickerTitle} numberOfLines={1}>我们的片单</Text>
                <View style={styles.pickerDualTag}>
                  <Text style={styles.pickerDualTagText}>双人</Text>
                </View>
              </View>
              <Text style={styles.pickerDesc} numberOfLines={1}>
                {savedInPartner
                  ? `已存入 · 与 ${partnerNickname || '搭子'} 同步`
                  : `与 ${partnerNickname || '搭子'} 双方可见`}
              </Text>
            </View>
            {!savedInPartner && (
              <View style={styles.pickerAddPillAccent}>
                <Plus size={12} color={colors.accentButton.ink} strokeWidth={2.4} />
                <Text style={styles.pickerAddPillAccentText}>存入</Text>
              </View>
            )}
          </Pressable>
          {savedInPartner && onRemovePartner && (
            <AppIconButton label="从双人片单移出" icon={Trash2} color={colors.muted} onPress={onRemovePartner} />
          )}
        </View>
      )}
      {target && lists.map(list => (
        <WatchlistPickerRow key={list.id} target={target} list={list} onSelect={onSelect} onRemove={onRemove} />
      ))}
      {target && pinSite && (
        <View style={styles.pickerPinDivider}>
          <Pressable
            testID="watchlist-picker-pin-site"
            accessibilityRole="button"
            accessibilityLabel={pinSite.pinned ? `从首页移除 ${pinSite.domain}` : `固定 ${pinSite.domain} 到首页`}
            onPress={pinSite.onPress}
            style={({ pressed }) => [styles.pickerPinRow, pressed && styles.pressed]}
          >
            <View style={[styles.pickerIconBox, pinSite.pinned && styles.pickerIconBoxDone]}>
              {pinSite.pinned
                ? <Check size={17} color={colors.done} strokeWidth={2.3} />
                : <Pin size={17} color={colors.accent} strokeWidth={1.85} />}
            </View>
            <View style={styles.pickerCopy}>
              <Text style={styles.pickerTitle} numberOfLines={1}>
                {pinSite.pinned ? '已固定到首页常用' : '固定当前网站到首页'}
              </Text>
              <Text style={styles.pickerDesc} numberOfLines={1}>
                {pinSite.pinned ? `${pinSite.domain} · 点此移出首页` : `${pinSite.domain} · 下次从首页一键打开`}
              </Text>
            </View>
            <View style={styles.pickerAddPill}>
              <Text style={styles.pickerAddPillText}>{pinSite.pinned ? '移除' : '固定'}</Text>
            </View>
          </Pressable>
        </View>
      )}
    </ScrollView>
  </AppActionSheet>;
}

function WatchlistPickerRow({ target, list, onSelect, onRemove }: {
  target: WatchlistLocation; list: Watchlist; onSelect: (list: Watchlist) => void; onRemove: (list: Watchlist) => void;
}) {
  const saved = list.items.some(item => sameWatchlistMedia(item, target) || isWatchlistLinkForMedia(item, target));
  return (
    <View style={styles.pickerCard}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={list.name}
        disabled={saved}
        onPress={() => onSelect(list)}
        style={({ pressed }) => [styles.pickerCardMain, pressed && styles.pressed]}
      >
        <View style={[styles.pickerIconBox, saved && styles.pickerIconBoxDone]}>
          {saved
            ? <Check size={17} color={colors.done} strokeWidth={2.3} />
            : <Bookmark size={17} color={colors.accent} strokeWidth={1.85} />}
        </View>
        <View style={styles.pickerCopy}>
          <Text style={styles.pickerTitle} numberOfLines={1}>{list.name}</Text>
          <Text style={styles.pickerDesc} numberOfLines={1}>{saved ? '已存入 · 仅自己可见' : '仅自己可见'}</Text>
        </View>
        {!saved && (
          <View style={styles.pickerAddPill}>
            <Plus size={12} color={colors.paper} strokeWidth={2.3} />
            <Text style={styles.pickerAddPillText}>存入</Text>
          </View>
        )}
      </Pressable>
      {saved && <AppIconButton label={`从 ${list.name} 移出`} icon={Trash2} color={colors.muted} onPress={() => onRemove(list)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: APP_BACKGROUND },
  nav: { minHeight: 58, paddingLeft: 9, paddingRight: 16, flexDirection: 'row', alignItems: 'center', gap: 6 },
  navTitle: { flex: 1, minWidth: 0, color: colors.ink, fontWeight: '600', fontSize: 16 },
  pageTitle: { color: colors.ink, fontSize: 32, fontWeight: '800', lineHeight: 41, marginBottom: 12 },
  content: { paddingHorizontal: 18, paddingTop: 9, paddingBottom: 27 },
  localInline: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  featured: { overflow: 'hidden', borderRadius: 20 },
  hero: { flex: 1, minHeight: 226, padding: 20, justifyContent: 'flex-end', gap: 9 },
  dualHero: { flex: 1, minHeight: 134, paddingHorizontal: 16, paddingVertical: 14, justifyContent: 'space-between', gap: 12 },
  dualHeroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  dualHeroFoot: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 14 },
  dualHeroCopy: { flex: 1, minWidth: 0, gap: 5 },
  dualHeroTitle: { color: colors.ink, fontSize: 22, lineHeight: 28, fontWeight: '800' },
  openDisc: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.paper, justifyContent: 'center', alignItems: 'center' },
  heroChipAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: colors.accentButton.fill,
  },
  heroChipActionText: { color: colors.accentButton.ink, fontSize: 11.5, fontWeight: '700' },
  heroChipSubtle: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: '#241319B8',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FFE4CD45',
  },
  heroChipSubtleText: { color: colors.paper, fontSize: 11.5, fontWeight: '600' },
  heroTag: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#241319B5',
    borderColor: '#FFE4CD45', borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 4 },
  heroTagText: { color: colors.paper, fontWeight: '700', fontSize: 11 },
  heroTitle: { color: colors.ink, fontSize: 26, lineHeight: 34, fontWeight: '800' },
  heroMeta: { color: colors.warmMuted, fontSize: 13, lineHeight: 19 },
  heroAction: { alignSelf: 'flex-start', marginTop: 4 },
  heroActionRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  section: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 7, marginTop: 22, marginBottom: 8 },
  sectionTitle: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  partnerDetailTop: { gap: 10, marginBottom: 14 },
  partnerSyncPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: '#F9731616',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#F973163D',
  },
  partnerSyncText: { color: colors.paper, fontSize: 12, fontWeight: '600' },
  partnerLoading: { paddingVertical: 18 },
  filterPills: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  filterPill: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  filterPillActive: {
    backgroundColor: colors.accentButton.fill,
    borderColor: colors.accentButton.fill,
  },
  filterPillText: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  filterPillTextActive: { color: colors.accentButton.ink, fontWeight: '700' },
  mediaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  mediaBody: { flex: 1, minHeight: 69, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 3, paddingVertical: 10, borderRadius: 12, overflow: 'hidden' },
  mediaTile: { width: 38, height: 45, borderRadius: 12, backgroundColor: '#291E25',
    borderColor: '#FFBC9522', borderWidth: StyleSheet.hairlineWidth, justifyContent: 'center', alignItems: 'center' },
  completedTile: { borderColor: '#A6DBBF28', backgroundColor: '#182823' },
  mediaCopy: { flex: 1, minWidth: 0, gap: 5 },
  title: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  meta: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  joinDualBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#F973161A',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#F9731644',
  },
  joinDualBtnDone: {
    backgroundColor: '#FFFFFF08',
    borderColor: colors.line,
  },
  joinDualText: { color: colors.accent, fontSize: 11, fontWeight: '600' },
  joinDualTextDone: { color: colors.muted },
  playBtnHit: { paddingLeft: 2, paddingVertical: 8 },
  playDisc: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFDCBF10' },
  wantTag: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#F9731624',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#F9731648',
  },
  wantTagText: { color: colors.accent, fontSize: 12, fontWeight: '700' },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 50, backgroundColor: colors.line },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 13 },
  resumeProgress: { marginTop: 2, gap: 5 },
  track: { height: 3, backgroundColor: '#FFECDB3A', borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.paper, borderRadius: 4 },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between' },
  time: { color: colors.warmMuted, fontSize: 11, fontVariant: ['tabular-nums'] },
  menu: { marginBottom: 12, flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  destination: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  form: { marginTop: 18, gap: 10 },
  fieldHeader: { minHeight: 45, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  fieldLabel: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  input: { minHeight: 53, paddingHorizontal: 15, paddingVertical: 12, borderRadius: 16, color: colors.ink,
    backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF29', fontSize: 16 },
  nativePaste: { width: 97, height: 44 },
  error: { color: '#FFB7A5', fontSize: 13 },
  sheetLists: { paddingBottom: 6 },
  pickerScroll: { flexGrow: 0, flexShrink: 1, maxHeight: 360 },
  pickerListBody: { gap: 10, paddingTop: 10, paddingBottom: 12 },
  pickerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    paddingRight: 10,
    paddingVertical: 11,
    borderRadius: 16,
    backgroundColor: '#1E1C24',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FFFFFF16',
    gap: 6,
  },
  pickerCardDual: {
    backgroundColor: '#281C23',
    borderColor: '#FF9F5A45',
  },
  pickerCardMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minWidth: 0,
  },
  pickerIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#29222C',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FFFFFF14',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerIconBoxDual: {
    backgroundColor: '#F9731622',
    borderColor: '#FF9F5A44',
  },
  pickerIconBoxDone: {
    backgroundColor: '#182823',
    borderColor: '#A6DBBF35',
  },
  pickerCopy: { flex: 1, minWidth: 0, gap: 3 },
  pickerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pickerTitle: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  pickerDualTag: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
    backgroundColor: '#F9731628',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FF9F5A4D',
  },
  pickerDualTagText: { color: '#FFD2B3', fontSize: 10, fontWeight: '700' },
  pickerDesc: { color: colors.muted, fontSize: 12 },
  pickerAddPillAccent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 11,
    backgroundColor: colors.accentButton.fill,
  },
  pickerAddPillAccentText: { color: colors.accentButton.ink, fontSize: 12, fontWeight: '700' },
  pickerAddPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 11,
    backgroundColor: '#FFFFFF12',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FFFFFF20',
  },
  pickerAddPillText: { color: colors.paper, fontSize: 12, fontWeight: '600' },
  pickerPinDivider: {
    marginTop: 4,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  pickerPinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    padding: 12,
    borderRadius: 16,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  pressed: { opacity: 0.79 },
});
