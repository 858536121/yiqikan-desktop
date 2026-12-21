import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import {
  readResourceSubmission, type OwnResource, type PublicResource, type ResourceRank,
  type ResourceSubmission,
} from '@yiqikan/shared';
import { withClientAccessToken } from './account-auth';
import { resolveWebUrl } from './environment';
import { otaService } from './ota-service';

export type DirectorySite = {
  id: string;
  title: string;
  url: string;
};

export type DiscoveryCatalog = {
  resources: PublicResource[];
  rank: ResourceRank[];
  directory?: DirectorySite[];
  windowDays?: number;
};

async function request<T>(path: string, options: { authorized?: boolean; body?: unknown; signal?: AbortSignal } = {}) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  options.signal?.addEventListener('abort', abort);
  if (options.signal?.aborted) abort();
  const timeout = setTimeout(abort, 10000);
  try {
    const send = (token?: string) => {
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      if (options.body) headers['Content-Type'] = 'application/json';
      return fetch(`${resolveWebUrl()}/api/resources${path}`, {
        method: options.body ? 'POST' : 'GET', headers,
        ...(options.body ? { body: JSON.stringify(options.body) } : {}),
        signal: controller.signal,
      });
    };
    const response = options.authorized
      ? await withClientAccessToken(await AsyncStorage.getItem('@yiqikan_safety_token').catch(() => null), send, controller.signal)
      : await send();
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) {
      const message = typeof result?.error === 'string' ? result.error : '暂时无法读取资源，请稍后重试';
      throw Object.assign(new Error(message), { status: response.status });
    }
    return result as T;
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener('abort', abort);
  }
}

export const loadResourceCatalog = (signal?: AbortSignal) => {
  const query = `platform=${encodeURIComponent(Platform.OS)}&version=${encodeURIComponent(otaService.getBaseAppVersion())}`;
  return request<DiscoveryCatalog>(`?${query}`, { signal });
};
export const loadMyResources = (signal?: AbortSignal) => request<OwnResource[]>('/mine', { authorized: true, signal });
export const submitDiscoveryResource = (body: ResourceSubmission) => request<{ id: string }>('', { authorized: true, body });
export const reportDiscoveryResource = (id: string, reason: string) => request<{ ok: true }>('/report', { authorized: true, body: { id, reason } });

export async function resolveDiscoveryResource(id: string) {
  const result = await request<PublicResource & { url: string }>(`/${encodeURIComponent(id)}`);
  const validated = readResourceSubmission(result);
  if (!validated) throw new Error('这条资源已下架或不可用');
  return validated.url;
}

export const resourceRequestMessage = (error: unknown) => {
  if (error instanceof Error && error.name !== 'AbortError' && error.message !== 'Network request failed') return error.message;
  return '连接失败，请检查网络后重试';
};
