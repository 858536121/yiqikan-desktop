export const ACTIVITY_EVENTS = {
  Join: "activity:join",
  Leave: "activity:leave",
  Message: "activity:message",
  StateSet: "activity:state_set",
  StateSync: "activity:state_sync",
  Presence: "activity:presence",
} as const;

export type ActivityEventName =
  (typeof ACTIVITY_EVENTS)[keyof typeof ACTIVITY_EVENTS];

export type ActivityScope = "room" | "plaza";

export const ACTIVITY_BRIDGE_CHANNEL = "yiqikan:activity";
export const ACTIVITY_MAX_MESSAGE_BYTES = 8 * 1024;
export const ACTIVITY_MAX_STATE_BYTES = 32 * 1024;

export const ACTIVITY_HAPTIC_STYLES = [
  "selection",
  "light",
  "medium",
  "heavy",
  "soft",
  "rigid",
  "success",
  "warning",
  "error",
] as const;

export type ActivityHapticStyle = (typeof ACTIVITY_HAPTIC_STYLES)[number];

export function isActivityHapticStyle(value: unknown): value is ActivityHapticStyle {
  return (
    typeof value === "string" &&
    (ACTIVITY_HAPTIC_STYLES as readonly string[]).includes(value)
  );
}

export interface ActivityParticipant {
  id: string;
  name: string;
  isHost?: boolean;
  avatar?: string;
  avatarPath?: string | null;
}

const CLIENT_AVATAR_PATH_RE = /^\/api\/client-avatar\/image\/[a-f0-9-]{36}$/;

export function sanitizeActivityAvatarPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return CLIENT_AVATAR_PATH_RE.test(trimmed) ? trimmed : null;
}

export interface ActivityRoomSnapshot {
  roomId: string | null;
  me: ActivityParticipant;
  members: ActivityParticipant[];
  isHost: boolean;
  source: "mobile" | "web" | "desktop";
}

export interface ActivityJoinPayload {
  activityId: string;
  scope?: ActivityScope;
}

export interface ActivityLeavePayload {
  activityId?: string;
}

export interface ActivityMessagePayload {
  activityId: string;
  type: string;
  payload?: unknown;
  to?: string;
}

export interface ActivityBroadcastPayload {
  id: string;
  activityId: string;
  scope: ActivityScope;
  roomId: string | null;
  from: ActivityParticipant;
  type: string;
  payload: unknown;
  ts: number;
}

export interface ActivityStateSetPayload {
  activityId: string;
  patch: Record<string, unknown>;
  replace?: boolean;
}

export interface ActivityStateSyncPayload {
  activityId: string;
  scope: ActivityScope;
  roomId: string | null;
  state: Record<string, unknown>;
  version: number;
  updatedBy?: ActivityParticipant;
  ts: number;
}

export interface ActivityPresencePayload {
  activityId: string;
  scope: ActivityScope;
  roomId: string | null;
  count: number;
  participants: ActivityParticipant[];
}

export type ActivityBridgeCommand =
  | { cmd: "ready" }
  | { cmd: "join"; payload: ActivityJoinPayload }
  | { cmd: "leave"; payload?: ActivityLeavePayload }
  | { cmd: "message"; payload: ActivityMessagePayload }
  | { cmd: "state_set"; payload: ActivityStateSetPayload };

export type ActivityBridgeEvent =
  | { event: "room"; payload: ActivityRoomSnapshot }
  | { event: "message"; payload: ActivityBroadcastPayload }
  | { event: "state_sync"; payload: ActivityStateSyncPayload }
  | { event: "presence"; payload: ActivityPresencePayload };

export interface YiqikanActivitySdk {
  readonly version: number;
  readonly isAvailable: boolean;
  getRoom(): ActivityRoomSnapshot | null;
  getState(): Record<string, unknown>;
  getPresence(): ActivityPresencePayload | null;
  join(activityId: string, options?: { scope?: ActivityScope }): void;
  leave(): void;
  send(type: string, payload?: unknown, options?: { to?: string }): void;
  setState(patch: Record<string, unknown>, options?: { replace?: boolean }): void;
  onRoomChange(listener: (room: ActivityRoomSnapshot) => void): () => void;
  onMessage(listener: (message: ActivityBroadcastPayload) => void): () => void;
  onStateChange(listener: (sync: ActivityStateSyncPayload) => void): () => void;
  onPresenceChange(listener: (presence: ActivityPresencePayload) => void): () => void;
  haptic?(style?: ActivityHapticStyle): void;
}

export function sanitizeActivityId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9_-]{0,31}$/.test(normalized) ? normalized : null;
}

export function sanitizeActivityMessageType(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return /^[a-zA-Z0-9._:-]{1,64}$/.test(trimmed) ? trimmed : null;
}

export function isTrustedActivityUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.replace(/\/+$/, "") || "/";

    // Dedicated static apps subdomain can serve any path.
    if (host === "apps.yiqikan.club") {
      return true;
    }

    const isTrustedHost =
      host === "yiqikan.club" ||
      host.endsWith(".yiqikan.club") ||
      host === "localhost" ||
      host === "127.0.0.1" ||
      host.startsWith("192.168.") ||
      host.startsWith("10.") ||
      host.endsWith(".local");
    if (!isTrustedHost) return false;

    return path === "/fireworks" || path === "/apps" || path.startsWith("/apps/");
  } catch {
    return false;
  }
}

/**
 * Generates an inline bootstrap script that exposes `window.Yiqikan` inside
 * a trusted WebView (Mobile) or iframe. Transport is provided via `postCmd`.
 */
export function buildMobileActivityBridgeScript(room: ActivityRoomSnapshot): string {
  const serializedRoom = JSON.stringify(room);
  return `(function(){
try{
  var h=location.hostname.toLowerCase(),p=location.pathname.replace(/\\/+$/,'')||'/';
  var trusted=(h==='apps.yiqikan.club')||((h==='yiqikan.club'||h.endsWith('.yiqikan.club')||h==='localhost'||h==='127.0.0.1'||h.startsWith('192.168.')||h.startsWith('10.')||h.endsWith('.local'))&&(p==='/fireworks'||p==='/apps'||p.indexOf('/apps/')===0));
  if(!trusted)return;
  var room=${serializedRoom};
  if(!window.__yiqikanActivityBus){
    var state={room:room,activityId:null,sharedState:{},presence:null,listeners:{room:[],message:[],state:[],presence:[]}};
    function notify(k,v){var list=state.listeners[k]||[];for(var i=0;i<list.length;i++){try{list[i](v);}catch(_){}}}
    function post(cmd,payload){try{if(window.ReactNativeWebView&&window.ReactNativeWebView.postMessage){window.ReactNativeWebView.postMessage(JSON.stringify({type:'YIQIKAN_ACTIVITY_CMD',cmd:cmd,payload:payload}));}}catch(_){}}
    function addListener(k,fn){if(typeof fn!=='function')return function(){};state.listeners[k].push(fn);return function(){var idx=state.listeners[k].indexOf(fn);if(idx>=0)state.listeners[k].splice(idx,1);};}
    window.__yiqikanActivityBus={
      dispatch:function(ev){
        if(!ev||!ev.event)return;
        if(ev.event==='room'){state.room=ev.payload;notify('room',ev.payload);}
        else if(ev.event==='message'){notify('message',ev.payload);}
        else if(ev.event==='state_sync'){state.sharedState=(ev.payload&&ev.payload.state)||{};notify('state',ev.payload);}
        else if(ev.event==='presence'){state.presence=ev.payload;notify('presence',ev.payload);}
      }
    };
    window.Yiqikan={
      version:1,
      isAvailable:true,
      getRoom:function(){return state.room;},
      getState:function(){return state.sharedState;},
      getPresence:function(){return state.presence;},
      join:function(activityId,opts){state.activityId=activityId;post('join',{activityId:activityId,scope:opts&&opts.scope});},
      leave:function(){var id=state.activityId;state.activityId=null;state.presence=null;post('leave',{activityId:id||undefined});},
      send:function(type,payload,opts){if(!state.activityId)return;post('message',{activityId:state.activityId,type:type,payload:payload,to:opts&&opts.to});},
      setState:function(patch,opts){if(!state.activityId)return;post('state_set',{activityId:state.activityId,patch:patch||{},replace:Boolean(opts&&opts.replace)});},
      onRoomChange:function(fn){return addListener('room',fn);},
      onMessage:function(fn){return addListener('message',fn);},
      onStateChange:function(fn){return addListener('state',fn);},
      onPresenceChange:function(fn){return addListener('presence',fn);},
      haptic:function(style){try{var s=typeof style==='string'?style:'light';if(window.ReactNativeWebView&&window.ReactNativeWebView.postMessage){window.ReactNativeWebView.postMessage(JSON.stringify({type:'ACTIVITY_HAPTIC',style:s}));}}catch(_){}}
    };
    window.dispatchEvent(new CustomEvent('yiqikan:ready',{detail:window.Yiqikan}));
  }else{
    window.__yiqikanActivityBus.dispatch({event:'room',payload:room});
  }
}catch(_){}
})();`;
}
