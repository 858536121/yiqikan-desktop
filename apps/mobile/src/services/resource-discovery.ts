import { Platform } from 'react-native';
import type { ResourceRank } from '@yiqikan/shared';
import { resolveWebUrl } from './environment';
import { otaService } from './ota-service';

export type DirectorySite = {
  id: string;
  title: string;
  url: string;
};

export type DiscoveryCatalog = {
  rank: ResourceRank[];
  directory?: DirectorySite[];
  windowDays?: number;
};

async function request<T>(path: string, options: { signal?: AbortSignal } = {}) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  options.signal?.addEventListener('abort', abort);
  if (options.signal?.aborted) abort();
  const timeout = setTimeout(abort, 10000);
  try {
    const response = await fetch(`${resolveWebUrl()}/api/resources${path}`, {
      method: 'GET',
      signal: controller.signal,
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) {
      const message = typeof result?.error === 'string' ? result.error : '暂时无法读取网址目录，请稍后重试';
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

export const resourceRequestMessage = (error: unknown) => {
  if (error instanceof Error && error.name !== 'AbortError' && error.message !== 'Network request failed') return error.message;
  return '连接失败，请检查网络后重试';
};
