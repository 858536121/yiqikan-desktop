import AsyncStorage from '@react-native-async-storage/async-storage';
import { Linking, Platform } from 'react-native';
import Constants from 'expo-constants';
import { requireOptionalNativeModule } from 'expo';
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_MAX_ATTACHMENTS,
  FEEDBACK_STATUS_LABELS,
  type ClientFeedbackItem,
  type ClientFeedbackPage,
  type FeedbackCategory,
  type FeedbackDiagnostics,
} from '@yiqikan/shared';
import { accountDeviceRequest, uploadFeedbackImage } from './account-auth';
import { getDiagnosticEvents } from './diagnostic-trail';
import { resolveWebUrl } from './environment';
import { iosAudioSession } from './ios-audio-session';
import { useRoomStore } from '../store/useRoomStore';

export const DEVELOPER_XHS_URL = 'https://xhslink.com/m/3Ollypp9zy4';
export const DEVELOPER_EMAIL = '858536121@qq.com';
export const feedbackDraftKey = (accountId: string) =>
  `@yiqikan_feedback_draft:${JSON.stringify([resolveWebUrl(), accountId])}`;
const feedbackSeenReplyKey = (accountId: string) =>
  `@yiqikan_feedback_reply_seen:${JSON.stringify([resolveWebUrl(), accountId])}`;

export function newFeedbackRequestId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const n = Math.floor(Math.random() * 16);
    return (c === 'x' ? n : (n & 3) | 8).toString(16);
  });
}

type ExpoDeviceModule = typeof import('expo-device');

let cachedDeviceModule: ExpoDeviceModule | null | undefined;
function getExpoDevice(): ExpoDeviceModule | null {
  if (cachedDeviceModule !== undefined) return cachedDeviceModule;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cachedDeviceModule = require('expo-device') as ExpoDeviceModule;
  } catch {
    cachedDeviceModule = null;
  }
  return cachedDeviceModule;
}

const safe = (value: unknown, max: number) =>
  String(value ?? 'unknown')
    .replace(/[^a-zA-Z0-9._ -]/g, '_')
    .slice(0, max) || 'unknown';

function safeSiteHost(rawUrl?: string | null): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
    const host = parsed.hostname.replace(/^www\./, '').replace(/[^a-zA-Z0-9.-]/g, '').slice(0, 80);
    return host || undefined;
  } catch {
    return undefined;
  }
}

export function feedbackDiagnostics(bundleVersion: string, errorCode: string | null): FeedbackDiagnostics {
  const store = useRoomStore.getState();
  const room = store?.roomState ?? null;
  const isConnected = Boolean(store?.isConnected);
  const isHost = Boolean(store?.isHost);
  const voice = store?.voiceRoomState ?? null;
  const siteHost = safeSiteHost(room?.playback?.url);
  const roomState = !room
    ? 'idle'
    : isConnected
      ? (isHost ? 'host_connected' : 'member_connected')
      : (isHost ? 'host_reconnecting' : 'member_reconnecting');
  const baseVoiceState = voice
    ? `${voice.mode}:${voice.participants.length}`
    : 'idle';
  const audioTag = voice ? iosAudioSession.getCompactDiagnosticTag() : null;
  const voiceState = audioTag
    ? `${baseVoiceState}:${audioTag}`.replace(/[^a-zA-Z0-9_:-]/g, '_').slice(0, 40)
    : baseVoiceState;
  const recentErrors = getDiagnosticEvents();
  const device = getExpoDevice();
  const detectedModel = device?.modelName || device?.modelId;
  const model = detectedModel
    ? safe(detectedModel, 80)
    : Platform.OS === 'android'
      ? safe((Platform.constants as { Model?: string } | undefined)?.Model, 80)
      : (Platform.OS === 'ios' && (Platform as { isPad?: boolean }).isPad ? 'iPad' : 'iPhone');
  const osVersion = safe(device?.osVersion || Platform.Version, 40);

  return {
    platform: Platform.OS,
    osVersion,
    model,
    appVersion: safe(Constants.nativeAppVersion || Constants.expoConfig?.version, 40),
    bundleVersion: safe(bundleVersion, 40),
    errorCode: (errorCode || '').replace(/[^A-Z0-9_:-]/g, '_').slice(0, 64),
    ...(siteHost ? { siteHost } : {}),
    roomState,
    voiceState,
    ...(recentErrors.length ? { recentErrors } : {}),
  };
}

function item(value: any): ClientFeedbackItem {
  if (
    !value ||
    typeof value.id !== 'string' ||
    typeof value.reference !== 'string' ||
    !/^FK-[A-F0-9]{16}$/.test(value.reference) ||
    !FEEDBACK_CATEGORIES.includes(value.category) ||
    typeof value.description !== 'string' ||
    value.description.length > 1500 ||
    typeof value.status !== 'string' ||
    !Object.hasOwn(FEEDBACK_STATUS_LABELS, value.status) ||
    (value.reply !== null && typeof value.reply !== 'string') ||
    !Number.isSafeInteger(value.createdAt) ||
    !Number.isSafeInteger(value.updatedAt)
  ) {
    throw Error('反馈响应无效，请重试');
  }
  const attachments = Array.isArray(value.attachments)
    ? value.attachments.filter((id: unknown): id is string => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id))
    : undefined;
  return {
    id: value.id,
    reference: value.reference,
    category: value.category,
    description: value.description,
    status: value.status,
    reply: value.reply,
    ...(attachments?.length ? { attachments } : {}),
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

export async function submitFeedback(input: {
  requestId: string;
  category: FeedbackCategory;
  description: string;
  diagnostics?: FeedbackDiagnostics;
  attachments?: string[];
}) {
  return item(await accountDeviceRequest({ operation: 'feedback-create', ...input }));
}

export async function listFeedback(cursor: string | null = null): Promise<ClientFeedbackPage> {
  const result = await accountDeviceRequest({ operation: 'feedback-list', cursor });
  if (!result || !Array.isArray(result.items) || result.items.length > 20 || (result.nextCursor !== null && typeof result.nextCursor !== 'string')) {
    throw Error('反馈列表响应无效');
  }
  return { items: result.items.map(item), nextCursor: result.nextCursor };
}

export async function selectFeedbackScreenshot(): Promise<{ uri: string; base64: string } | null> {
  if (!requireOptionalNativeModule('ExponentImagePicker') || !requireOptionalNativeModule('ExpoImageManipulator')) {
    throw new Error('当前安装包暂不支持相册截图，请更新至最新版');
  }
  const picker = await import('expo-image-picker');
  let result: Awaited<ReturnType<typeof picker.launchImageLibraryAsync>>;
  try {
    result = await picker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      allowsMultipleSelection: false,
      quality: 0.9,
      exif: false,
      base64: false,
    });
  } catch {
    throw new Error('无法打开相册选择截图，请检查相册权限后重试');
  }
  if (result.canceled) return null;
  const asset = result.assets?.[0];
  if (
    !asset ||
    typeof asset.uri !== 'string' ||
    !asset.uri.startsWith('file://') ||
    !Number.isFinite(asset.width) ||
    !Number.isFinite(asset.height) ||
    asset.width < 1 ||
    asset.height < 1 ||
    (asset.fileSize ?? 0) > 15 * 1024 * 1024
  ) {
    throw new Error('这张截图无法处理，请选择 15 MB 以内的图片');
  }
  const { ImageManipulator, SaveFormat } = await import('expo-image-manipulator');
  const maxSide = 1280;
  const scale = Math.min(1, maxSide / Math.max(asset.width, asset.height));
  const targetWidth = Math.max(1, Math.round(asset.width * scale));
  const context = ImageManipulator.manipulate(asset.uri);
  let rendered: Awaited<ReturnType<typeof context.renderAsync>> | undefined;
  try {
    if (scale < 1) context.resize({ width: targetWidth });
    rendered = await context.renderAsync();
    let output = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.76, base64: true });
    if (!output.base64 || output.base64.length > 410_000) {
      output = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.52, base64: true });
    }
    if (!output.base64 || output.base64.length > 420_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(output.base64)) {
      throw new Error('截图体积过大，请换一张或裁剪后再试');
    }
    return { uri: output.uri || asset.uri, base64: output.base64 };
  } catch (err) {
    throw err instanceof Error ? err : new Error('截图处理失败，请重试');
  } finally {
    rendered?.release();
    context.release();
  }
}

export async function uploadFeedbackScreenshot(base64: string, requestId: string): Promise<string> {
  const { imageId } = await uploadFeedbackImage(base64, requestId);
  return imageId;
}

export async function markFeedbackRepliesSeen(accountId: string, items: readonly ClientFeedbackItem[]) {
  if (!accountId) return;
  const maxReplyTs = items.reduce((max, entry) => (entry.reply ? Math.max(max, entry.updatedAt) : max), 0);
  if (maxReplyTs <= 0) return;
  try {
    const prevRaw = await AsyncStorage.getItem(feedbackSeenReplyKey(accountId));
    const prev = prevRaw ? Number(prevRaw) : 0;
    if (maxReplyTs > prev) {
      await AsyncStorage.setItem(feedbackSeenReplyKey(accountId), String(maxReplyTs));
    }
  } catch {}
}

let lastReplyCheckAt = 0;
let lastReplyCheckAccount = '';
let lastReplyUnreadCount = 0;

export async function checkUnreadFeedbackReplies(accountId: string, force = false): Promise<number> {
  if (!accountId) return 0;
  const now = Date.now();
  if (!force && lastReplyCheckAccount === accountId && now - lastReplyCheckAt < 60_000) {
    return lastReplyUnreadCount;
  }
  try {
    const [seenRaw, page] = await Promise.all([
      AsyncStorage.getItem(feedbackSeenReplyKey(accountId)),
      listFeedback(null),
    ]);
    const seen = seenRaw ? Number(seenRaw) : 0;
    const unread = page.items.filter(entry => Boolean(entry.reply) && entry.updatedAt > seen).length;
    lastReplyCheckAt = now;
    lastReplyCheckAccount = accountId;
    lastReplyUnreadCount = unread;
    return unread;
  } catch {
    return lastReplyUnreadCount;
  }
}

export function clearUnreadFeedbackCache() {
  lastReplyUnreadCount = 0;
  lastReplyCheckAt = 0;
}

export async function openDeveloperProfile() {
  await Linking.openURL(DEVELOPER_XHS_URL);
}

export async function loadFeedbackDraft(accountId: string) {
  try {
    const raw = await AsyncStorage.getItem(feedbackDraftKey(accountId));
    const value = raw ? JSON.parse(raw) : null;
    if (
      value &&
      typeof value.description === 'string' &&
      value.description.length <= 1500 &&
      FEEDBACK_CATEGORIES.includes(value.category) &&
      typeof value.requestId === 'string' &&
      /^[a-f0-9-]{36}$/.test(value.requestId) &&
      typeof value.updatedAt === 'number' &&
      Date.now() - value.updatedAt < 7 * 86400000
    ) {
      return value as {
        description: string;
        category: FeedbackCategory;
        requestId: string;
        updatedAt: number;
        pending?: Parameters<typeof submitFeedback>[0];
        attachments?: Array<{ id: string; uri: string }>;
      };
    }
  } catch {}
  return null;
}

export { FEEDBACK_MAX_ATTACHMENTS };
