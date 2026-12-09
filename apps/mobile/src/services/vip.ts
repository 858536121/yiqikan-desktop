import AsyncStorage from '@react-native-async-storage/async-storage';
import { Dimensions, NativeModules, Platform } from 'react-native';
import { create } from 'zustand';
import {
  extractVipInviteFromText,
  normalizeVipInviteCode,
  VIP_INVITE_REWARD_DAYS,
  VIP_SHORT_INVITE_PATTERN,
  type VipInvitation,
  type VipInviteMatch,
  type VipRoomAccess,
  type VipStatus,
  type VipXhsSubmissionSummary,
} from '@yiqikan/shared';
import { useAccountProfile, withClientAccessToken } from './account-auth';
import { resolveWebUrl } from './environment';
import { otaService } from './ota-service';

const pendingKey = () => `yiqikan:vip-order:${resolveWebUrl()}`;
const alipayModule: { isInstalled(): Promise<boolean>; pay(orderInfo: string): Promise<string> } | undefined =
  Platform.OS === 'android' ? NativeModules.YiqikanAlipay : undefined;
export const supportsVipAlipayApp = typeof alipayModule?.pay === 'function' && typeof alipayModule?.isInstalled === 'function';
export const useVipRoomAccess = create<{ access: VipRoomAccess | null }>(() => ({ access: null }));
export const useVipStatusStore = create<{ status: VipStatus | null }>(() => ({ status: null }));

export type VipInviteIntent = {
  code: string;
  inviter?: string;
  roomId?: string;
  password?: string;
  source?: 'link' | 'clipboard' | 'manual' | 'ip';
};

export function readVipInvite(url: string, source: VipInviteIntent['source'] = 'link'): VipInviteIntent | null {
  try {
    const parsed = new URL(url);
    const base = new URL(resolveWebUrl());
    const path = parsed.protocol === 'yiqikan:' && parsed.hostname === 'vip'
      ? `/vip${parsed.pathname}`
      : parsed.origin === base.origin ? parsed.pathname : '';
    const rawCode = /^\/(?:vip\/invite|i)\/([^/]+)$/.exec(path)?.[1];
    const code = normalizeVipInviteCode(rawCode);
    if (!code) return null;
    const rawRoom = parsed.searchParams.get('room') ?? parsed.searchParams.get('r') ?? undefined;
    const roomId = rawRoom && /^[a-zA-Z0-9_-]{1,12}$/.test(rawRoom) ? rawRoom.toLowerCase() : undefined;
    const rawPassword = parsed.searchParams.get('password') ?? parsed.searchParams.get('p') ?? undefined;
    return { code, roomId, password: roomId && rawPassword ? rawPassword.slice(0, 80) : undefined, source };
  } catch {
    return null;
  }
}

export function readVipInviteText(text: string, source: VipInviteIntent['source'] = 'clipboard'): VipInviteIntent | null {
  const parsed = extractVipInviteFromText(text);
  if (!parsed) return null;
  return { ...parsed, source };
}

export function vipInviteUrl(code: string, roomId?: string, password?: string) {
  const path = VIP_SHORT_INVITE_PATTERN.test(code) ? `/i/${code}` : `/vip/invite/${code}`;
  const url = new URL(path, resolveWebUrl());
  if (roomId) url.searchParams.set('r', roomId);
  if (roomId && password) url.searchParams.set('p', password);
  return url.href;
}

export function formatVipRoomInviteMessage(code: string, roomId: string, password?: string, movieTitle?: string) {
  const url = vipInviteUrl(code, roomId, password);
  const titleLine = movieTitle ? `今晚一起看《${movieTitle}》吧～` : '给你留了个座位，今晚一起看电影吧～';
  const pwdText = password ? ` 密码: ${password}` : '';
  return `【异起看】${titleLine}\n复制整段打开「异起看」直接进房：￥${roomId}￥${pwdText}\n还没装点这里（送你 ${VIP_INVITE_REWARD_DAYS} 天不限时体验券）：${url}`;
}

export function formatVipGiftInviteMessage(code: string) {
  const url = vipInviteUrl(code);
  const codeHint = VIP_SHORT_INVITE_PATTERN.test(code) ? `（邀请码 ${code}）` : '';
  return `【异起看】异地同步看电影还能开麦聊～送你一张 ${VIP_INVITE_REWARD_DAYS} 天不限时观影券${codeHint}，打开就能领：${url}`;
}

export async function vipRoomInviteCopy(roomId: string, password?: string, movieTitle?: string): Promise<string | null> {
  if (!useAccountProfile.getState().summary?.profileEditable) return null;
  const { code } = await vipRequest<VipInvitation>('invitation').catch(() => ({ code: '' }));
  return code ? formatVipRoomInviteMessage(code, roomId, password, movieTitle) : null;
}

export async function vipRoomInviteUrl(roomId: string, password?: string) {
  if (!useAccountProfile.getState().summary?.profileEditable) return null;
  const { code } = await vipRequest<{ code: string }>('invitation').catch(() => ({ code: '' }));
  return code ? vipInviteUrl(code, roomId, password) : null;
}

function deviceScreenToken() {
  const { width, height } = Dimensions.get('screen');
  return `${Math.round(Math.min(width, height))}x${Math.round(Math.max(width, height))}`;
}

export async function matchVipInviteByIp(): Promise<VipInviteIntent | null> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return null;
  try {
    const result = await vipRequest<{ match: VipInviteMatch | null }>('match-invite', {
      platform: Platform.OS,
      screen: deviceScreenToken(),
    });
    if (!result.match) return null;
    return {
      code: result.match.code,
      inviter: result.match.inviter,
      roomId: result.match.roomId,
      password: result.match.password,
      source: 'ip',
    };
  } catch {
    return null;
  }
}

export async function dismissVipInviteMatch() {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return;
  await vipRequest('dismiss-invite-match', { platform: Platform.OS }).catch(() => {});
}

export async function vipRequest<T>(action: string, input: Record<string, unknown> = {}, authenticated = true): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14_000);
  const send = (token?: string) => fetch(`${resolveWebUrl()}/api/vip/${action}`, {
    method: 'POST', signal: controller.signal,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(input),
  });
  try {
    const response = authenticated ? await withClientAccessToken(await AsyncStorage.getItem('@yiqikan_safety_token'), send, controller.signal) : await send();
    const data = await response.json();
    if (!response.ok) throw Object.assign(new Error(data.error ?? '会员服务暂不可用'), { code: data.code });
    return data as T;
  } finally { clearTimeout(timer); }
}

export async function payVipWithAlipayApp() {
  if (!supportsVipAlipayApp || !alipayModule) throw new Error('请更新异起看后使用支付宝 App 支付');
  if (!await alipayModule.isInstalled()) throw new Error('请先安装支付宝 App');
  const { orderId } = await vipRequest<{ orderId: string }>('order', { method: 'alipay-app', source: 'android' });
  const { orderInfo } = await vipRequest<{ orderInfo: string }>('alipay-app-checkout', { orderId });
  await AsyncStorage.setItem(pendingKey(), orderId);
  return alipayModule.pay(orderInfo);
}

function vipClientContext() {
  return {
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    appVersion: otaService.getBaseAppVersion(),
  };
}

export async function submitVipXhsNote(noteUrl: string) {
  const result = await vipRequest<{
    granted: boolean;
    rewardDays: number;
    expiresAt: number | null;
    message: string;
    submission: VipXhsSubmissionSummary;
  }>('submit-xhs', { noteUrl, ...vipClientContext() });
  void refreshVipStatus().catch(() => {});
  return result;
}

export async function refreshVipStatus() {
  const pending = await AsyncStorage.getItem(pendingKey());
  const clientCtx = vipClientContext();
  if (!pending) {
    const status = await vipRequest<VipStatus>('status', clientCtx);
    useVipStatusStore.setState({ status });
    return { status, paid: false, pending: Boolean(status.pendingOrder) };
  }
  try {
    const order = await vipRequest<{ state: string }>('order-status', { orderId: pending });
    const status = await vipRequest<VipStatus>('status', clientCtx);
    useVipStatusStore.setState({ status });
    if (order.state !== 'pending' && pending === await AsyncStorage.getItem(pendingKey())) {
      await AsyncStorage.removeItem(pendingKey());
    }
    return { status, paid: order.state === 'paid',
      paidOrderId: order.state === 'paid' ? pending : undefined, pending: order.state === 'pending' };
  } catch (error) {
    if ((error as { code?: string }).code !== 'ORDER_NOT_FOUND') throw error;
    if (pending === await AsyncStorage.getItem(pendingKey())) await AsyncStorage.removeItem(pendingKey());
    const status = await vipRequest<VipStatus>('status', clientCtx);
    useVipStatusStore.setState({ status });
    return { status, paid: false, pending: false };
  }
}
