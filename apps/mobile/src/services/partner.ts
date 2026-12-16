import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import type {
  PartnerInviteLinkResult,
  PartnerPreviewResult,
  PartnerRelationType,
  PartnerStatusResponse,
} from '@yiqikan/shared';
import { getRoomEntryName, hasDeviceAuthentication, withClientAccessToken } from './account-auth';
import { resolveWebUrl } from './environment';
import { socketService } from './socket';
import { refreshVipStatus } from './vip';
import { useRoomStore } from '../store/useRoomStore';

interface PartnerStoreState {
  status: PartnerStatusResponse | null;
  loading: boolean;
  error: string;
  lastFetchedAt: number;
}

export const usePartnerStore = create<PartnerStoreState>(() => ({
  status: null,
  loading: false,
  error: '',
  lastFetchedAt: 0,
}));

let inFlightRefresh: Promise<PartnerStatusResponse | null> | null = null;

export async function partnerRequest<T>(action: string, input: Record<string, unknown> = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14_000);
  const send = (token?: string) =>
    fetch(`${resolveWebUrl()}/api/partner/${action}`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(input),
    });
  try {
    const response = await withClientAccessToken(
      await AsyncStorage.getItem('@yiqikan_safety_token'),
      send,
      controller.signal,
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw Object.assign(new Error(data.error ?? '双人空间暂不可用'), { code: data.code });
    }
    return data as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function refreshPartnerStatus(options?: { force?: boolean }): Promise<PartnerStatusResponse | null> {
  if (!hasDeviceAuthentication()) return null;
  const now = Date.now();
  const current = usePartnerStore.getState();
  if (!options?.force && current.status && now - current.lastFetchedAt < 4_000) {
    return current.status;
  }
  if (inFlightRefresh) return inFlightRefresh;
  usePartnerStore.setState({ loading: true, error: '' });
  inFlightRefresh = partnerRequest<PartnerStatusResponse>('status')
    .then(status => {
      usePartnerStore.setState({ status, loading: false, error: '', lastFetchedAt: Date.now() });
      return status;
    })
    .catch(err => {
      usePartnerStore.setState({
        loading: false,
        error: err instanceof Error ? err.message : '双人状态获取失败',
      });
      return null;
    })
    .finally(() => {
      inFlightRefresh = null;
    });
  return inFlightRefresh;
}

export function clearPartnerStatusCache() {
  usePartnerStore.setState({ status: null, loading: false, error: '', lastFetchedAt: 0 });
}

export async function previewPartner(query: string): Promise<PartnerPreviewResult> {
  return partnerRequest<PartnerPreviewResult>('preview', { query });
}

export async function requestPartner(input: {
  publicId?: string;
  code?: string;
  targetAccountId?: string;
  relationType?: PartnerRelationType;
}) {
  const result = await partnerRequest<{
    outcome: 'pending' | 'accepted';
    relationId: string;
    status: PartnerStatusResponse;
  }>('request', input);
  usePartnerStore.setState({ status: result.status, error: '', lastFetchedAt: Date.now() });
  if (result.outcome === 'accepted') {
    void refreshVipStatus().catch(() => {});
  }
  return result;
}

export async function createPartnerInviteLink(relationType: PartnerRelationType = 'couple') {
  return partnerRequest<PartnerInviteLinkResult>('invite-link', { relationType });
}

export async function respondPartnerRequest(relationId: string, action: 'accept' | 'reject' | 'cancel') {
  const result = await partnerRequest<{
    outcome: 'accepted' | 'rejected' | 'canceled';
    status: PartnerStatusResponse;
  }>('respond', { relationId, action });
  usePartnerStore.setState({ status: result.status, error: '', lastFetchedAt: Date.now() });
  if (result.outcome === 'accepted') {
    void refreshVipStatus().catch(() => {});
  }
  return result;
}

export async function updatePartnerSettings(input: {
  relationType?: PartnerRelationType;
  invisible?: boolean;
}) {
  const status = await partnerRequest<PartnerStatusResponse>('settings', input);
  usePartnerStore.setState({ status, error: '', lastFetchedAt: Date.now() });
  return status;
}

export async function unbindPartner() {
  const result = await partnerRequest<{ ok: true; status: PartnerStatusResponse }>('unbind');
  usePartnerStore.setState({ status: result.status, error: '', lastFetchedAt: Date.now() });
  void refreshVipStatus().catch(() => {});
  return result;
}

export async function quickJoinPartnerRoom(roomId: string) {
  const userName = (await getRoomEntryName()).trim() || '影迷';
  socketService.joinRoom(userName, roomId, undefined, 'manual', { partnerJoin: true });
  useRoomStore.getState().showToast('正在一键免密进入 TA 的房间…');
}

export async function createPartnerWaitingRoom() {
  const userName = (await getRoomEntryName()).trim() || '影迷';
  socketService.createRoom(userName, undefined, undefined, 'manual', { reuseLastRoomId: true });
  useRoomStore.getState().showToast('已开好房间，TA 打开异起看就能一键进房');
}
