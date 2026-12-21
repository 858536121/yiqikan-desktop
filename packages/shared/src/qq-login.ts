const QQ_IDENTITY_URL = "https://graph.qq.com/oauth2.0/me";
export const QQ_APP_ID = "1112545470";
export type QqAccountIntent = 'bind' | 'login';
export type QqProfile = { nickname?: string; avatarUrl?: string };
export type QqProfilePreview = QqProfile & { grant: string };

const qqAvatarHosts = new Set(['q.qlogo.cn', 'qq.qlogo.cn', 'thirdqq.qlogo.cn']);
export function normalizeQqAvatarUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || !qqAvatarHosts.has(url.hostname) || url.port || url.username || url.password) return null;
    url.protocol = 'https:';
    url.hash = '';
    return url.href.length <= 2048 ? url.href : null;
  } catch { return null; }
}

export type QqVerifiedIdentity = {
  openId: string;
  unionId: string | null;
};

export class QqVerificationUnavailable extends Error {}

async function fetchQqMeJson(accessToken: string, includeUnionId: boolean): Promise<Record<string, unknown>> {
  const url = new URL(QQ_IDENTITY_URL);
  url.searchParams.set("access_token", accessToken);
  if (includeUnionId) {
    url.searchParams.set("unionid", "1");
  }
  url.searchParams.set("fmt", "json");

  let responseBody: string;
  try {
    const response = await fetch(url, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) throw new QqVerificationUnavailable();
    responseBody = await response.text();
  } catch (error) {
    if (error instanceof QqVerificationUnavailable) throw error;
    // The URL contains a credential. Do not attach the original fetch error.
    throw new QqVerificationUnavailable("QQ identity service unavailable");
  }

  const json = /^callback\s*\(\s*([\s\S]*?)\s*\)\s*;?$/.exec(responseBody.trim())?.[1] ?? responseBody;
  let identity: unknown;
  try {
    identity = JSON.parse(json);
  } catch {
    throw new QqVerificationUnavailable("Invalid response from QQ identity service");
  }

  if (!identity || typeof identity !== "object") {
    throw new QqVerificationUnavailable("Invalid response from QQ identity service");
  }
  return identity as Record<string, unknown>;
}

// A null result means Tencent rejected the token or it belongs to another app.
export async function verifyQqAccessTokenIdentity(accessToken: string): Promise<QqVerifiedIdentity | null> {
  if (!/^[!-~]{1,1024}$/.test(accessToken)) return null;

  let identity = await fetchQqMeJson(accessToken, true);
  // Fall back to OpenID-only if UnionID permission is unavailable (e.g. error 100048).
  if ("error" in identity) {
    identity = await fetchQqMeJson(accessToken, false);
  }

  if ("error" in identity) return null;
  if (!("client_id" in identity) || String(identity.client_id) !== QQ_APP_ID) return null;
  if (!("openid" in identity) || typeof identity.openid !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(identity.openid)) return null;

  const rawUnionId = identity.unionid;
  const unionId = typeof rawUnionId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(rawUnionId) ? rawUnionId : null;
  return { openId: identity.openid, unionId };
}

export async function verifyQqAccessToken(accessToken: string): Promise<string | null> {
  const identity = await verifyQqAccessTokenIdentity(accessToken);
  return identity?.openId ?? null;
}

export type QqMergeIdentity = {
  provider: string;
  providerAppId: string;
  subjectHash: string;
};

export type QqMergeCandidate = {
  id: string;
  publicId: string;
  disabled: boolean;
  banned?: boolean;
  legacyId: string | null;
  createdAtMs: number;
  hasRealEmail: boolean;
  hasAppleHistory: boolean;
  hasPendingCheckout: boolean;
  activeVipExpiresAtMs: number | null;
  paidOrderCount: number;
  identities: QqMergeIdentity[];
};

export type QqMergePlan =
  | { allowed: true; targetId: string; sourceId: string; reason: string }
  | { allowed: false; reason: string };

export function computeActiveVipUntilMs(
  grants: ReadonlyArray<{ startsAtMs: number; expiresAtMs: number; revokedAtMs: number | null }>,
  nowMs: number,
): number | null {
  const active = grants
    .filter((g) => g.revokedAtMs === null && g.expiresAtMs > nowMs)
    .sort((a, b) => a.startsAtMs - b.startsAtMs);
  let until: number | null = null;
  for (const grant of active) {
    const cursor = until ?? nowMs;
    if (grant.startsAtMs <= cursor) {
      until = Math.max(cursor, grant.expiresAtMs);
    }
  }
  return until;
}

export function planQqSplitAccountMerge(
  a: QqMergeCandidate,
  b: QqMergeCandidate,
  options?: { preferredTargetId?: string },
): QqMergePlan {
  if (a.id === b.id) return { allowed: false, reason: "SAME_ACCOUNT" };
  if (a.disabled || b.disabled) return { allowed: false, reason: "ACCOUNT_DISABLED" };
  if (a.banned || b.banned) return { allowed: false, reason: "ACCOUNT_BANNED" };
  if (a.hasRealEmail && b.hasRealEmail) return { allowed: false, reason: "BOTH_HAVE_REAL_EMAIL" };
  if (a.hasAppleHistory && b.hasAppleHistory) return { allowed: false, reason: "BOTH_HAVE_APPLE_SUBSCRIPTION" };
  if (a.legacyId && b.legacyId && a.legacyId !== b.legacyId) {
    return { allowed: false, reason: "BOTH_HAVE_LEGACY_ID" };
  }

  const aByProvider = new Map<string, QqMergeIdentity>();
  for (const ident of a.identities) aByProvider.set(ident.provider, ident);
  for (const ident of b.identities) {
    const existing = aByProvider.get(ident.provider);
    if (
      existing &&
      (existing.providerAppId !== ident.providerAppId || existing.subjectHash !== ident.subjectHash)
    ) {
      return { allowed: false, reason: `CONFLICTING_PROVIDER:${ident.provider}` };
    }
  }

  let target: QqMergeCandidate;
  let source: QqMergeCandidate;
  let reason: string;

  if (options?.preferredTargetId === a.id || options?.preferredTargetId === b.id) {
    target = options.preferredTargetId === a.id ? a : b;
    source = target === a ? b : a;
    if (source.hasRealEmail && !target.hasRealEmail) {
      return { allowed: false, reason: "CANNOT_DROP_REAL_EMAIL_ACCOUNT" };
    }
    if (source.hasAppleHistory && !target.hasAppleHistory) {
      return { allowed: false, reason: "CANNOT_DROP_APPLE_SUBSCRIPTION" };
    }
    reason = "preferred_target";
  } else if (a.hasRealEmail !== b.hasRealEmail) {
    target = a.hasRealEmail ? a : b;
    source = target === a ? b : a;
    reason = "real_email_primary";
  } else if (a.hasAppleHistory !== b.hasAppleHistory) {
    target = a.hasAppleHistory ? a : b;
    source = target === a ? b : a;
    reason = "apple_subscription_primary";
  } else if ((a.activeVipExpiresAtMs ?? 0) !== (b.activeVipExpiresAtMs ?? 0)) {
    target = (a.activeVipExpiresAtMs ?? 0) > (b.activeVipExpiresAtMs ?? 0) ? a : b;
    source = target === a ? b : a;
    reason = "active_vip_primary";
  } else if (a.paidOrderCount !== b.paidOrderCount) {
    target = a.paidOrderCount > b.paidOrderCount ? a : b;
    source = target === a ? b : a;
    reason = "paid_orders_primary";
  } else if (Boolean(a.legacyId) !== Boolean(b.legacyId)) {
    target = a.legacyId ? a : b;
    source = target === a ? b : a;
    reason = "legacy_id_primary";
  } else if (a.createdAtMs !== b.createdAtMs) {
    target = a.createdAtMs < b.createdAtMs ? a : b;
    source = target === a ? b : a;
    reason = "older_account_primary";
  } else {
    target = a.id < b.id ? a : b;
    source = target === a ? b : a;
    reason = "id_tiebreaker";
  }

  if (source.hasPendingCheckout) {
    return { allowed: false, reason: "SOURCE_HAS_PENDING_CHECKOUT" };
  }

  return { allowed: true, targetId: target.id, sourceId: source.id, reason };
}

export type StackedVipGrantMove = {
  id: string;
  startsAtMs: number;
  expiresAtMs: number;
  shifted: boolean;
};

export function planStackedVipGrantMoves(
  targetActiveUntilMs: number | null,
  sourceGrants: ReadonlyArray<{
    id: string;
    startsAtMs: number;
    expiresAtMs: number;
    revokedAtMs: number | null;
  }>,
  nowMs: number,
): StackedVipGrantMove[] {
  const ordered = [...sourceGrants].sort((a, b) => a.startsAtMs - b.startsAtMs);
  const targetHasActive = targetActiveUntilMs !== null && targetActiveUntilMs > nowMs;
  let cursor = targetHasActive ? targetActiveUntilMs : null;

  return ordered.map((grant) => {
    if (!targetHasActive || grant.revokedAtMs !== null || grant.expiresAtMs <= nowMs) {
      return {
        id: grant.id,
        startsAtMs: grant.startsAtMs,
        expiresAtMs: grant.expiresAtMs,
        shifted: false,
      };
    }
    const effectiveStart = Math.max(nowMs, grant.startsAtMs);
    const remainingMs = Math.max(0, grant.expiresAtMs - effectiveStart);
    const nextStart = cursor!;
    const nextEnd = nextStart + remainingMs;
    cursor = nextEnd;
    return {
      id: grant.id,
      startsAtMs: nextStart,
      expiresAtMs: nextEnd,
      shifted: nextStart !== grant.startsAtMs || nextEnd !== grant.expiresAtMs,
    };
  });
}
