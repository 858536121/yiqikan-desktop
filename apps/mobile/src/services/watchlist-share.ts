import AsyncStorage from '@react-native-async-storage/async-storage';
import { shareableWatchlistUrl, WATCHLIST_SHARE_ID, type SharedWatchlistInput, type SharedWatchlistItem } from '@yiqikan/shared/watchlist-share';
import { withClientAccessToken } from './account-auth';
import { resolveWebUrl } from './environment';

async function watchlistRequest(path: string, options?: RequestInit) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(`${resolveWebUrl()}/api/watchlist-shares${path}`, { ...options, signal: controller.signal });
    return { status: response.status, data: await response.json().catch(() => null) };
  } catch {
    throw new Error('连接失败，请检查网络后重试');
  } finally { clearTimeout(timeout); }
}

export async function createWatchlistShare(snapshot: SharedWatchlistInput) {
  const legacy = await AsyncStorage.getItem('@yiqikan_safety_token').catch(() => null);
  const result = await withClientAccessToken(legacy, token => watchlistRequest('', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(snapshot),
  }));
  const { data } = result;
  if (result.status !== 201 || typeof data?.id !== 'string' || !WATCHLIST_SHARE_ID.test(data.id) || !Number.isFinite(Date.parse(data.expiresAt))) {
    throw new Error(typeof data?.error === 'string' ? data.error : '暂时无法生成分享链接，请重试');
  }
  return { url: `${resolveWebUrl()}/s/${data.id}`, expiresAt: data.expiresAt as string };
}

export async function getSharedWatchlistFilm(id: string, index: number): Promise<SharedWatchlistItem> {
  const { status, data } = await watchlistRequest(`/${id}/${index}`);
  const url = shareableWatchlistUrl(data?.url);
  if (status !== 200 || !url || typeof data?.title !== 'string' || !data.title.trim()) {
    throw new Error(typeof data?.error === 'string' ? data.error : '暂时无法读取片单影片，请重试');
  }
  return { title: data.title, url, episode: typeof data.episode === 'string' ? data.episode : undefined };
}
