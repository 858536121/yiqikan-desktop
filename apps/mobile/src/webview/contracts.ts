/** Shared RN ↔ page contracts. No React Native or browser runtime imports here. */
export const THEATER_STYLE_ID = '__yiqikan_theater_style';
export const THEATER_TARGET_CLASS = 'yiqikan-fullscreen-target';
export const FULLSCREEN_HEADER_HEIGHT = 60;
export const FULLSCREEN_HEADER_PADDING = 20;
export const FULLSCREEN_ACTION_BUTTON_SIZE = 48;
export const FULLSCREEN_ACTION_GAP = 8;
export const FULLSCREEN_DANMAKU_BUTTON_SIZE = 30;
export const FULLSCREEN_MIC_BUTTON_SIZE = 36;
export const FULLSCREEN_PIP_RIGHT_INSET =
  FULLSCREEN_HEADER_PADDING + FULLSCREEN_ACTION_BUTTON_SIZE + FULLSCREEN_DANMAKU_BUTTON_SIZE + 2 * FULLSCREEN_ACTION_GAP;
export const FULLSCREEN_PIP_ICON_SIZE = 24;
export const FULLSCREEN_HUD_FADE_IN_MS = 220;
export const FULLSCREEN_HUD_FADE_OUT_MS = 300;
export const IOS_PIP_ENTRY_TIMEOUT_MS = 1200;

export interface SeekRange { start: number; end: number }
export interface PlayerControl { key: string; ranges: SeekRange[]; ready: boolean }
export interface PlaybackSample {
  paused: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  sampledAt: number;
}
export interface PlayerReport extends PlaybackSample {
  eventName: string;
  videoTitle: string;
  buffering: boolean;
  seeking: boolean;
  ended: boolean;
  control: PlayerControl | null;
}
export type NativeMessage =
  | { type: 'SYNC_EVENT'; payload: PlayerReport }
  | { type: 'MEDIA_REALTIME_STATUS'; queryId?: number; payload: PlaybackSample | null }
  | { type: 'VIDEO_FOUND'; title: string; platformAdapter: boolean }
  | { type: 'FOUND_IFRAME'; url: string; parentHost: string }
  | { type: 'HOST_ONLY_WARNING'; message: string }
  | { type: 'BROWSER_NAVIGATION_BLOCKED' }
  | { type: 'LOG'; msg: string }
  | { type: 'SYNC_RECOVERY'; phase: 'aligned' }
  | { type: 'SYNC_RECOVERY'; phase: 'limited'; gap: number }
  | { type: 'BILIBILI_LOGIN_STATE'; modalVisible: boolean; loggedIn: boolean; hasQr: boolean; onVideoPage: boolean }
  | { type: 'BILIBILI_QR_IMAGE'; requestId: string; dataUrl?: string; error?: string }
  | { type: 'REQUEST_FULLSCREEN' | 'EXIT_FULLSCREEN' | 'TOGGLE_CONTROLS' | 'REQUEST_RESYNC' };

export interface SyncCommand {
  currentTime?: number;
  paused?: boolean;
  playbackRate?: number;
  sampledAt?: number;
  remote?: boolean;
  force?: boolean;
  allowRetry?: boolean;
  fullscreen?: boolean;
  controlKey?: string;
  controlId?: string;
}


// Older local/frame scripts omit some metadata. Validate the fields actually
// consumed by RN, while keeping this compatibility surface explicit.
export type ReceivedSample = Partial<PlaybackSample>;
export type ReceivedReport = ReceivedSample & Pick<PlaybackSample, 'currentTime' | 'paused'> & Partial<Omit<PlayerReport, keyof PlaybackSample | 'control'>> & { control?: unknown };
export type PageMessage =
  | Exclude<NativeMessage, { type: 'SYNC_EVENT' | 'MEDIA_REALTIME_STATUS' | 'VIDEO_FOUND' | 'SYNC_RECOVERY' }>
  | { type: 'SYNC_RECOVERY'; phase: string; gap?: number }
  | { type: 'VIDEO_FOUND'; title?: string; platformAdapter?: boolean }
  | { type: 'SYNC_EVENT'; payload: ReceivedReport }
  | { type: 'MEDIA_REALTIME_STATUS'; queryId?: number; payload: ReceivedSample | null }
  | { type: 'PLAYER_DOCUMENT' | 'TOUCH_INTERACT' | 'TOGGLE_FULLSCREEN' | 'REQUEST_PICTURE_IN_PICTURE' }
  | { type: 'PAGE_SITE_ICON'; session: string; pageUrl: string; siteIcon: string }
  | { type: 'SITE_ENTRY_READY'; trialId: number; pageUrl: string }
  | { type: 'SITE_SEARCH_SUBMITTED'; taskId: number; pageUrl: string }
  | { type: 'LIBVIO_DOCUMENT_STATUS'; probeId: number; pageUrl: string; status: 'verifying' | 'denied' | 'ready' | 'unknown' }
  | { type: 'LIBVIO_PLAYER_UNAVAILABLE'; pageUrl: string }
  | { type: 'MEDIA_CONTEXT'; key: string; pageUrl?: string; title?: string; contentId?: string;
      contentKey?: string; ready: boolean; privatePage?: boolean; shareUrl?: unknown;
      episode?: { label: string; url?: string }; source?: { id?: string; label: string } }
  | { type: 'PLAYER_EPISODE_NAVIGATION'; url: string }
  | { type: 'PLAYER_SOURCE_FOLLOW_RESULT'; targetLabel: string; outcome: 'already_matched' | 'switched' | 'not_found' | 'ambiguous' | 'timeout' | 'unsupported' }
  | { type: 'PLAYER_SOURCE_MANUAL' }
  | { type: 'PLAYER_IFRAME_SELECTED' | 'PLAYER_SELECTED'; title?: string }
  | { type: 'PICTURE_IN_PICTURE'; active: boolean }
  | { type: 'BACKGROUND_PLAYBACK_PAUSED'; id: number; currentTime: number }
  | { type: 'PLAYER_CONTROL'; action: 'pause' | 'resume' }
  | { type: 'PLAYER_RELEASED' | 'PLAYER_EXPIRED'; reason?: string; message?: string;
      previousMode?: 'page' | 'floating' | 'fullscreen' }
  | { type: 'LOCAL_VIDEO_SELECTED'; fileName?: string }
  | { type: 'TOAST'; message: string }
  | { type: 'YIQIKAN_ACTIVITY_CMD'; cmd: 'join' | 'leave' | 'message' | 'state_set' | 'ready'; payload?: Record<string, unknown> }
  | { type: 'SAVE_ACTIVITY_IMAGE'; requestId: string; dataUrl: string; filename?: string }
  | { type: 'COPY_ACTIVITY_TEXT'; requestId: string; text: string }
  | { type: 'ACTIVITY_HAPTIC'; style?: 'selection' | 'light' | 'medium' | 'heavy' | 'soft' | 'rigid' | 'success' | 'warning' | 'error' };
export interface PlayerEnvelope {
  type: 'WEB_PLAYER_MESSAGE'; session: string; documentId: string; payload: PageMessage;
}
