import AsyncStorage from '@react-native-async-storage/async-storage';
import { Dimensions, NativeModules, Platform } from 'react-native';
import { create } from 'zustand';
import {
  extractVipInviteFromText,
  normalizeVipInviteCode,
  formatInviteReward,
  VIP_SHORT_INVITE_PATTERN,
  type VipInvitation,
  type VipInviteMatch,
  type VipPlanId,
  type VipRoomAccess,
  type VipStatus,
  type VipXhsSubmissionSummary,
} from '@yiqikan/shared';
import { useAccountProfile, withClientAccessToken } from './account-auth';
import { resolveWebUrl } from './environment';
import { otaService } from './ota-service';

const pendingKey = () => `yiqikan:vip-order:${resolveWebUrl()}`;
const OWN_INVITE_CODES_KEY = '@yiqikan_vip_own_invite_codes';
const HANDLED_INVITE_CODES_KEY = '@yiqikan_vip_handled_invite_codes';
const SELF_COPIED_TEXTS_KEY = '@yiqikan_vip_self_copied_texts';

let clipboardGuardLoaded = false;
let clipboardGuardLoadPromise: Promise<void> | null = null;
const ownInviteCodes = new Set<string>();
const handledInviteCodes = new Set<string>();
const selfCopiedTexts = new Set<string>();

function readStringArray(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string' && item.length > 0) : [];
  } catch {
    return [];
  }
}

async function ensureClipboardGuardLoaded() {
  if (clipboardGuardLoaded) return;
  if (!clipboardGuardLoadPromise) {
    clipboardGuardLoadPromise = Promise.all([
      AsyncStorage.getItem(OWN_INVITE_CODES_KEY).catch(() => null),
      AsyncStorage.getItem(HANDLED_INVITE_CODES_KEY).catch(() => null),
      AsyncStorage.getItem(SELF_COPIED_TEXTS_KEY).catch(() => null),
    ]).then(([ownRaw, handledRaw, copiedRaw]) => {
      for (const item of readStringArray(ownRaw)) ownInviteCodes.add(item);
      for (const item of readStringArray(handledRaw)) handledInviteCodes.add(item);
      for (const item of readStringArray(copiedRaw)) selfCopiedTexts.add(item);
      clipboardGuardLoaded = true;
    }).finally(() => {
      clipboardGuardLoadPromise = null;
    });
  }
  await clipboardGuardLoadPromise;
}

function persistBoundedSet(key: string, set: Set<string>, limit: number) {
  const items = Array.from(set).slice(-limit);
  set.clear();
  for (const item of items) set.add(item);
  void AsyncStorage.setItem(key, JSON.stringify(items)).catch(() => {});
}

export function markOwnInviteCode(code?: string | null) {
  const normalized = normalizeVipInviteCode(code ?? undefined);
  if (!normalized) return;
  ownInviteCodes.add(normalized);
  persistBoundedSet(OWN_INVITE_CODES_KEY, ownInviteCodes, 12);
}

export function markClipboardInviteHandled(code?: string | null) {
  const normalized = normalizeVipInviteCode(code ?? undefined);
  if (!normalized) return;
  handledInviteCodes.add(normalized);
  persistBoundedSet(HANDLED_INVITE_CODES_KEY, handledInviteCodes, 40);
}

export function markClipboardTextSelfCopied(text: string, code?: string | null) {
  const trimmed = text.trim();
  if (trimmed) {
    selfCopiedTexts.add(trimmed);
    persistBoundedSet(SELF_COPIED_TEXTS_KEY, selfCopiedTexts, 16);
  }
  if (code) markOwnInviteCode(code);
}

export type ClipboardVipInviteDecision = 'show-gift' | 'fallback-room' | 'ignore';

export async function evaluateClipboardVipInvite(
  rawText: string,
  intent: VipInviteIntent,
  status: VipStatus | null,
): Promise<ClipboardVipInviteDecision> {
  await ensureClipboardGuardLoaded();
  const trimmed = rawText.trim();
  const code = normalizeVipInviteCode(intent.code) ?? intent.code.trim().toUpperCase();
  if (trimmed && selfCopiedTexts.has(trimmed)) {
    return 'ignore';
  }
  if (ownInviteCodes.has(code) || handledInviteCodes.has(code)) {
    return intent.roomId ? 'fallback-room' : 'ignore';
  }
  if (status?.enabled && (status.referral || status.canEnterInviteCode === false)) {
    return intent.roomId ? 'fallback-room' : 'ignore';
  }
  return 'show-gift';
}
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
  // Never auto-trigger clipboard popups on pure numeric strings (e.g. 6-digit SMS/email verification codes).
  if (source === 'clipboard' && /^\s*\d+\s*$/.test(text)) return null;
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

export function formatVipRoomInviteMessage(code: string, roomId: string, password?: string, movieTitle?: string, rewardDays?: number) {
  const url = vipInviteUrl(code, roomId, password);
  const titleLine = movieTitle ? `今晚一起看《${movieTitle}》吧～` : '给你留了个座位，今晚一起看电影吧～';
  const pwdText = password ? ` 密码: ${password}` : '';
  return `【异起看】${titleLine}\n复制整段打开「异起看」直接进房：￥${roomId}￥${pwdText}\n还没装点这里（送你 ${formatInviteReward(rewardDays, '不限时体验券')}）：${url}`;
}

export function formatVipGiftInviteMessage(code: string, rewardDays?: number) {
  const url = vipInviteUrl(code);
  const codeHint = VIP_SHORT_INVITE_PATTERN.test(code) ? `（邀请码 ${code}）` : '';
  return `【异起看】异地同步看电影还能开麦聊～送你一张 ${formatInviteReward(rewardDays, '不限时观影券')}${codeHint}，打开就能领：${url}`;
}

export async function vipRoomInviteCopy(roomId: string, password?: string, movieTitle?: string): Promise<string | null> {
  if (!useAccountProfile.getState().summary?.profileEditable) return null;
  const { code, rewardDays } = await vipRequest<VipInvitation>('invitation').catch((): VipInvitation => ({}));
  if (!code) return null;
  const message = formatVipRoomInviteMessage(code, roomId, password, movieTitle, rewardDays);
  markClipboardTextSelfCopied(message, code);
  return message;
}

export async function vipRoomInviteUrl(roomId: string, password?: string) {
  if (!useAccountProfile.getState().summary?.profileEditable) return null;
  const { code } = await vipRequest<{ code: string }>('invitation').catch(() => ({ code: '' }));
  if (code) markOwnInviteCode(code);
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

export async function payVipWithAlipayApp(planId: VipPlanId, expectedAmount: number) {
  if (!supportsVipAlipayApp || !alipayModule) throw new Error('请更新异起看后使用支付宝 App 支付');
  if (!await alipayModule.isInstalled()) throw new Error('请先安装支付宝 App');
  const quote = { planId, expectedAmount };
  const { orderId, amount, planId: orderedPlan } = await vipRequest<{
    orderId: string; amount: number; planId: VipPlanId;
  }>('order', { method: 'alipay-app', source: 'android', ...quote });
  if (orderedPlan !== planId || amount !== expectedAmount) {
    throw new Error('套餐或价格已变动，请确认后重新支付');
  }
  const { orderInfo } = await vipRequest<{ orderInfo: string }>('alipay-app-checkout', { orderId, ...quote });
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
    initialDays?: number;
    bonusDays?: number;
    recheckAfter?: number | null;
    expiresAt: number | null;
    message: string;
    submission: VipXhsSubmissionSummary;
  }>('submit-xhs', { noteUrl, ...vipClientContext() });
  void refreshVipStatus().catch(() => {});
  return result;
}

export async function claimVipXhsLikes(noteUrl: string) {
  const result = await vipRequest<{
    granted: boolean;
    manual: boolean;
    likeCount: number | null;
    deltaDays: number;
    totalDays: number;
    expiresAt: number | null;
    message: string;
    submission: VipXhsSubmissionSummary;
  }>('claim-xhs-likes', { noteUrl, ...vipClientContext() });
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
