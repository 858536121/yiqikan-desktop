import { isAvailableAsync } from 'expo-apple-authentication';

const enabledUntil = new Map<string, number>();
const pending = new Map<string, Promise<boolean>>();

export function appleLoginCached(origin: string) {
  return (enabledUntil.get(origin) ?? 0) > Date.now();
}

async function probe(origin: string) {
  if (!await isAvailableAsync()) return false;
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch(origin + '/api/auth/apple/status', {
        cache: 'no-store', signal: controller.signal,
      });
      if (response.status >= 500) throw new Error('Apple 登录状态暂不可用');
      if (!response.ok || (await response.json()).ios !== true) return false;
      enabledUntil.set(origin, Date.now() + 60_000);
      return true;
    } catch {
      if (attempt === 1) return false;
    } finally {
      clearTimeout(timer);
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  return false;
}

// The profile and gift sheet can be visible together. Share their bounded request.
export function checkAppleLogin(origin: string): Promise<boolean> {
  if (appleLoginCached(origin)) return Promise.resolve(true);
  const existing = pending.get(origin);
  if (existing) return existing;
  const request = probe(origin).catch(() => false).finally(() => pending.delete(origin));
  pending.set(origin, request);
  return request;
}
