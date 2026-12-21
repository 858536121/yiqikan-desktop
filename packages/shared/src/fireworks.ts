export const FIREWORKS_NAMESPACE = "/fireworks";

export const FIREWORKS_EVENTS = {
  Join: "fireworks:join",
  Launch: "fireworks:launch",
  Count: "fireworks:count",
} as const;

export type FireworksEventName =
  (typeof FIREWORKS_EVENTS)[keyof typeof FIREWORKS_EVENTS];

export type FireworksChannelMode = "room" | "plaza";

export const FIREWORKS_USER_NAME_MAX_LENGTH = 24;
export const FIREWORKS_DEFAULT_USER_NAME = "无名烟火";

export interface FireworksHostContext {
  userName?: string | null;
  roomId?: string | null;
  userId?: string | null;
  avatarPath?: string | null;
  source?: "mobile" | "web" | "desktop";
}

export interface FireworksJoinPayload {
  mode?: FireworksChannelMode;
  roomId?: string | null;
  userName?: string | null;
  userId?: string | null;
  avatarPath?: string | null;
}

export interface FireworksLaunchPayload {
  /** Normalized horizontal viewport ratio in [0, 1]. */
  x: number;
  /** Normalized vertical viewport ratio in [0, 1]. */
  y: number;
  userName?: string | null;
  avatarPath?: string | null;
}

export interface FireworksBroadcastPayload {
  id: string;
  userName: string;
  avatarPath?: string | null;
  /** Normalized horizontal viewport ratio in [0, 1]. */
  x: number;
  /** Normalized vertical viewport ratio in [0, 1]. */
  y: number;
  mode: FireworksChannelMode;
  roomId: string | null;
  ts: number;
}

export interface FireworksCountPayload {
  count: number;
  mode: FireworksChannelMode;
  roomId: string | null;
}

export function sanitizeFireworksRoomId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .trim()
    .toLowerCase()
    .slice(0, 12);
  return normalized ? normalized : null;
}

export function sanitizeFireworksUserName(value: unknown): string {
  if (typeof value !== "string") return FIREWORKS_DEFAULT_USER_NAME;
  const cleaned = value
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, FIREWORKS_USER_NAME_MAX_LENGTH);
  return cleaned || FIREWORKS_DEFAULT_USER_NAME;
}

export function clampFireworksRatio(value: unknown, fallback = 0.5): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(0.98, Math.max(0.02, num));
}

export function isFireworksPageUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    const isTrustedHost =
      host === "yiqikan.club" ||
      host.endsWith(".yiqikan.club") ||
      host === "localhost" ||
      host === "127.0.0.1" ||
      host.startsWith("192.168.") ||
      host.startsWith("10.") ||
      host.endsWith(".local");
    if (!isTrustedHost) return false;
    const path = parsed.pathname.replace(/\/+$/, "") || "/";
    return path === "/fireworks";
  } catch {
    return false;
  }
}
