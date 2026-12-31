import { isActivityHapticStyle } from '@yiqikan/shared';
import type { PageMessage, PlayerEnvelope } from './contracts';

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown) => value === undefined || typeof value === 'string';
const flag = (value: unknown) => value === undefined || typeof value === 'boolean';
function sample(value: unknown): boolean {
  return record(value) && ['currentTime', 'duration', 'playbackRate', 'sampledAt'].every(key => value[key] === undefined || typeof value[key] === 'number')
    && flag(value.paused);
}
function message(value: unknown): value is PageMessage {
  if (!record(value)) return false;
  switch (value.type) {
    case 'REQUEST_FULLSCREEN': case 'EXIT_FULLSCREEN': case 'TOGGLE_FULLSCREEN': case 'BROWSER_NAVIGATION_BLOCKED':
    case 'TOGGLE_CONTROLS': case 'REQUEST_RESYNC': case 'TOUCH_INTERACT': case 'PLAYER_DOCUMENT': case 'REQUEST_PICTURE_IN_PICTURE': return true;
    case 'LOG': return typeof value.msg === 'string';
    case 'HOST_ONLY_WARNING': case 'TOAST': return typeof value.message === 'string';
    case 'VIDEO_FOUND': return text(value.title) && flag(value.platformAdapter);
    case 'FOUND_IFRAME': return typeof value.url === 'string' && typeof value.parentHost === 'string';
    case 'PAGE_SITE_ICON': return typeof value.session === 'string' && typeof value.pageUrl === 'string' && typeof value.siteIcon === 'string';
    case 'SITE_ENTRY_READY': return typeof value.trialId === 'number' && Number.isSafeInteger(value.trialId) && typeof value.pageUrl === 'string';
    case 'SITE_SEARCH_SUBMITTED': return typeof value.taskId === 'number' && Number.isSafeInteger(value.taskId) && typeof value.pageUrl === 'string';
    case 'LIBVIO_DOCUMENT_STATUS': return typeof value.probeId === 'number' && Number.isSafeInteger(value.probeId)
      && typeof value.pageUrl === 'string' && (value.status === 'verifying' || value.status === 'denied' || value.status === 'ready' || value.status === 'unknown');
    case 'LIBVIO_PLAYER_UNAVAILABLE': return typeof value.pageUrl === 'string';
    case 'PLAYER_EPISODE_NAVIGATION': return typeof value.url === 'string';
    case 'PLAYER_SOURCE_FOLLOW_RESULT': return typeof value.targetLabel === 'string' && typeof value.outcome === 'string'
      && ['already_matched', 'switched', 'not_found', 'ambiguous', 'timeout', 'unsupported'].includes(value.outcome);
    case 'PLAYER_SOURCE_MANUAL': return true;
    case 'PLAYER_IFRAME_SELECTED': case 'PLAYER_SELECTED': return text(value.title);
    case 'PICTURE_IN_PICTURE': return typeof value.active === 'boolean';
    case 'BACKGROUND_PLAYBACK_PAUSED': return typeof value.id === 'number' && Number.isSafeInteger(value.id)
      && typeof value.currentTime === 'number' && Number.isFinite(value.currentTime) && value.currentTime >= 0;
    case 'PLAYER_CONTROL': return value.action === 'pause' || value.action === 'resume';
    case 'PLAYER_RELEASED': case 'PLAYER_EXPIRED': return text(value.reason) && text(value.message)
      && (value.previousMode === undefined || (typeof value.previousMode === 'string' && ['page', 'floating', 'fullscreen'].includes(value.previousMode)));
    case 'LOCAL_VIDEO_SELECTED': return text(value.fileName);
    case 'YIQIKAN_ACTIVITY_CMD': return typeof value.cmd === 'string'
      && ['join', 'leave', 'message', 'state_set', 'ready'].includes(value.cmd)
      && (value.payload === undefined || record(value.payload));
    case 'SAVE_ACTIVITY_IMAGE': return typeof value.requestId === 'string' && value.requestId.length > 0 && value.requestId.length <= 64
      && typeof value.dataUrl === 'string' && value.dataUrl.length <= 12 * 1024 * 1024 && text(value.filename);
    case 'COPY_ACTIVITY_TEXT': return typeof value.requestId === 'string' && value.requestId.length > 0 && value.requestId.length <= 64
      && typeof value.text === 'string' && value.text.length > 0 && value.text.length <= 16384;
    case 'ACTIVITY_HAPTIC': return value.style === undefined || isActivityHapticStyle(value.style);
    case 'SYNC_RECOVERY': return typeof value.phase === 'string' && (value.gap === undefined || typeof value.gap === 'number');
    case 'BILIBILI_LOGIN_STATE': return typeof value.modalVisible === 'boolean' && typeof value.loggedIn === 'boolean'
      && typeof value.hasQr === 'boolean' && typeof value.onVideoPage === 'boolean';
    case 'BILIBILI_QR_IMAGE': return typeof value.requestId === 'string' && value.requestId.length > 0 && value.requestId.length <= 64
      && text(value.dataUrl) && text(value.error)
      && (value.dataUrl === undefined || value.dataUrl.length <= 4 * 1024 * 1024);
    case 'MEDIA_REALTIME_STATUS': return (value.queryId === undefined || typeof value.queryId === 'number')
      && (value.payload === null || sample(value.payload));
    case 'SYNC_EVENT': return sample(value.payload) && record(value.payload)
      && typeof value.payload.currentTime === 'number' && typeof value.payload.paused === 'boolean' && text(value.payload.eventName)
      && text(value.payload.videoTitle) && flag(value.payload.buffering) && flag(value.payload.seeking) && flag(value.payload.ended);
    case 'MEDIA_CONTEXT': return typeof value.key === 'string' && typeof value.ready === 'boolean'
      && text(value.pageUrl) && text(value.title) && text(value.contentId) && text(value.contentKey) && flag(value.privatePage)
      && (value.episode === undefined || (record(value.episode) && typeof value.episode.label === 'string' && text(value.episode.url)))
      && (value.source === undefined || (record(value.source) && typeof value.source.label === 'string' && text(value.source.id)));
    default: return false;
  }
}
// HTMLMediaElement.duration is Infinity for live media. JSON.stringify encodes
// that as null; old frame/local scripts still send this shape. Keep the sample
// usable for play/pause and clocks, while exposing no finite seek duration.
function normalizeDuration(value: Record<string, unknown>) {
  if ((value.type === 'SYNC_EVENT' || value.type === 'MEDIA_REALTIME_STATUS')
    && record(value.payload) && value.payload.duration === null) value.payload.duration = 0;
}
/** The JSON bridge is a runtime boundary; a TypeScript assertion cannot validate it. */
export function parsePageMessage(raw: string): PageMessage | PlayerEnvelope | null {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return null; }
  if (!record(value)) return null;
  if (value.type === 'WEB_PLAYER_MESSAGE') {
    if (record(value.payload)) normalizeDuration(value.payload);
    if (typeof value.session !== 'string' || typeof value.documentId !== 'string' || !message(value.payload)) return null;
    return value as unknown as PlayerEnvelope;
  }
  normalizeDuration(value);
  return message(value) ? value : null;
}
