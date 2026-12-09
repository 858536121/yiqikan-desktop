export const FIREWORKS_NAMESPACE = "/fireworks";
export const FIREWORKS_EVENTS = {
    Join: "fireworks:join",
    Launch: "fireworks:launch",
    Count: "fireworks:count",
};
export const FIREWORKS_USER_NAME_MAX_LENGTH = 24;
export const FIREWORKS_DEFAULT_USER_NAME = "无名烟火";
export function sanitizeFireworksRoomId(value) {
    if (typeof value !== "string")
        return null;
    const normalized = value
        .replace(/[\u0000-\u001F\u007F]/g, "")
        .trim()
        .toLowerCase()
        .slice(0, 12);
    return normalized ? normalized : null;
}
export function sanitizeFireworksUserName(value) {
    if (typeof value !== "string")
        return FIREWORKS_DEFAULT_USER_NAME;
    const cleaned = value
        .replace(/[\u0000-\u001F\u007F]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, FIREWORKS_USER_NAME_MAX_LENGTH);
    return cleaned || FIREWORKS_DEFAULT_USER_NAME;
}
export function clampFireworksRatio(value, fallback = 0.5) {
    const num = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(num))
        return fallback;
    return Math.min(0.98, Math.max(0.02, num));
}
export function isFireworksPageUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== "string")
        return false;
    try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:")
            return false;
        const host = parsed.hostname.toLowerCase();
        const isTrustedHost = host === "yiqikan.club" ||
            host.endsWith(".yiqikan.club") ||
            host === "localhost" ||
            host === "127.0.0.1" ||
            host.startsWith("192.168.") ||
            host.startsWith("10.") ||
            host.endsWith(".local");
        if (!isTrustedHost)
            return false;
        const path = parsed.pathname.replace(/\/+$/, "") || "/";
        return path === "/fireworks";
    }
    catch {
        return false;
    }
}
//# sourceMappingURL=fireworks.js.map