import { create } from 'zustand';
import {
  partnerWatchlistMediaKey,
  type PartnerWatchlistItem,
  type PartnerWatchlistSnapshot,
  type PartnerWatchlistUpdatePayload,
} from '@yiqikan/shared';
import { hasDeviceAuthentication } from './account-auth';
import { partnerRequest, usePartnerStore } from './partner';
import { createWatchlist, loadWatchlists, saveWatchlistItem, useWatchlists } from './watchlists';
import { useRoomStore } from '../store/useRoomStore';

export const PARTNER_WATCHLIST_ID = '__partner__';

interface PartnerWatchlistStoreState {
  snapshot: PartnerWatchlistSnapshot;
  loading: boolean;
  error: string;
  lastFetchedAt: number;
}

const EMPTY_SNAPSHOT: PartnerWatchlistSnapshot = {
  relationId: null,
  partnerNickname: null,
  items: [],
  updatedAt: 0,
};

export const usePartnerWatchlist = create<PartnerWatchlistStoreState>(() => ({
  snapshot: EMPTY_SNAPSHOT,
  loading: false,
  error: '',
  lastFetchedAt: 0,
}));

let inFlightRefresh: Promise<PartnerWatchlistSnapshot | null> | null = null;
const lastProgressSyncByKey = new Map<string, number>();

export async function refreshPartnerWatchlist(options?: { force?: boolean }): Promise<PartnerWatchlistSnapshot | null> {
  if (!hasDeviceAuthentication()) {
    usePartnerWatchlist.setState({ snapshot: EMPTY_SNAPSHOT, loading: false, error: '', lastFetchedAt: 0 });
    return EMPTY_SNAPSHOT;
  }
  const now = Date.now();
  const current = usePartnerWatchlist.getState();
  if (!options?.force && current.lastFetchedAt > 0 && now - current.lastFetchedAt < 4_000) {
    return current.snapshot;
  }
  if (inFlightRefresh) return inFlightRefresh;
  usePartnerWatchlist.setState({ loading: true, error: '' });
  inFlightRefresh = partnerRequest<PartnerWatchlistSnapshot>('watchlist')
    .then(snapshot => {
      usePartnerWatchlist.setState({ snapshot, loading: false, error: '', lastFetchedAt: Date.now() });
      return snapshot;
    })
    .catch(err => {
      usePartnerWatchlist.setState({
        loading: false,
        error: err instanceof Error ? err.message : '双人片单读取失败',
      });
      return null;
    })
    .finally(() => {
      inFlightRefresh = null;
    });
  return inFlightRefresh;
}

export function clearPartnerWatchlistCache() {
  lastProgressSyncByKey.clear();
  usePartnerWatchlist.setState({ snapshot: EMPTY_SNAPSHOT, loading: false, error: '', lastFetchedAt: 0 });
}

export function findPartnerWatchlistMatch(
  items: readonly PartnerWatchlistItem[],
  location: { url: string; contentId?: string | null },
): PartnerWatchlistItem | undefined {
  const key = partnerWatchlistMediaKey(location.url, location.contentId);
  if (!key) return undefined;
  return items.find(item => partnerWatchlistMediaKey(item.url, item.contentId) === key);
}

export async function addToPartnerWatchlist(input: {
  url: string;
  episodeUrl?: string;
  episode?: string;
  contentId?: string;
  title?: string;
  currentTime?: number;
  duration?: number;
  finished?: boolean;
  watchedAt?: number;
}): Promise<{ added: boolean; item: PartnerWatchlistItem; snapshot: PartnerWatchlistSnapshot }> {
  const result = await partnerRequest<{
    added: boolean;
    item: PartnerWatchlistItem;
    snapshot: PartnerWatchlistSnapshot;
  }>('watchlist-add', input);
  usePartnerWatchlist.setState({
    snapshot: result.snapshot,
    loading: false,
    error: '',
    lastFetchedAt: Date.now(),
  });
  return result;
}

export async function removeFromPartnerWatchlist(input: {
  itemId?: string;
  url?: string;
  contentId?: string;
}): Promise<{ removed: boolean; snapshot: PartnerWatchlistSnapshot }> {
  const result = await partnerRequest<{
    removed: boolean;
    snapshot: PartnerWatchlistSnapshot;
  }>('watchlist-remove', input);
  usePartnerWatchlist.setState({
    snapshot: result.snapshot,
    loading: false,
    error: '',
    lastFetchedAt: Date.now(),
  });
  return result;
}

export async function syncPartnerWatchlistProgress(
  input: {
    url: string;
    episodeUrl?: string;
    episode?: string;
    contentId?: string;
    title?: string;
    currentTime: number;
    duration: number;
    finished?: boolean;
  },
  force = false,
) {
  const { snapshot } = usePartnerWatchlist.getState();
  if (!snapshot.relationId || !snapshot.items.length) return;
  const match = findPartnerWatchlistMatch(snapshot.items, input);
  if (!match) return;
  const key = match.id;
  const now = Date.now();
  const prev = lastProgressSyncByKey.get(key) ?? 0;
  if (!force && now - prev < 15_000) return;
  lastProgressSyncByKey.set(key, now);
  try {
    const result = await partnerRequest<{ updated: boolean; snapshot: PartnerWatchlistSnapshot }>('watchlist-progress', {
      itemId: match.id,
      ...input,
    });
    if (result.updated) {
      usePartnerWatchlist.setState({
        snapshot: result.snapshot,
        lastFetchedAt: Date.now(),
      });
    }
  } catch {
    // Ignore transient network failures during background progress sync.
  }
}

export function applyPartnerWatchlistUpdate(payload: PartnerWatchlistUpdatePayload) {
  if (!payload || !Array.isArray(payload.items)) return;
  const partnerNickname =
    usePartnerStore.getState().status?.relation?.partner.nickname
    || usePartnerWatchlist.getState().snapshot.partnerNickname
    || payload.actorNickname
    || '搭子';
  usePartnerWatchlist.setState({
    snapshot: {
      relationId: payload.relationId,
      partnerNickname,
      items: payload.items,
      updatedAt: payload.updatedAt || Date.now(),
    },
    loading: false,
    error: '',
    lastFetchedAt: Date.now(),
  });
  if (payload.action === 'added' && payload.itemTitle) {
    const actor = payload.actorNickname?.trim() || partnerNickname;
    useRoomStore.getState().showToast(`「${actor}」往双人片单加了《${payload.itemTitle}》`);
  }
}

export async function backupPartnerWatchlistToLocal(): Promise<number> {
  const items = usePartnerWatchlist.getState().snapshot.items;
  if (!items.length) return 0;
  try {
    await loadWatchlists();
    const lists = useWatchlists.getState().data.lists;
    const baseName = '双人片单备份';
    let target = lists.find(entry => entry.name === baseName);
    if (!target) {
      target = await createWatchlist(baseName);
    }
    let copied = 0;
    for (const item of items) {
      const res = await saveWatchlistItem(
        {
          url: item.url,
          episodeUrl: item.episodeUrl,
          episode: item.episode,
          contentId: item.contentId,
        },
        item.title,
        {
          location: {
            url: item.url,
            episodeUrl: item.episodeUrl,
            episode: item.episode,
            contentId: item.contentId,
          },
          title: item.title,
          currentTime: item.currentTime,
          duration: item.duration,
          paused: true,
        },
        target.id,
      );
      if (res.added) copied++;
    }
    return copied;
  } catch {
    return 0;
  }
}
