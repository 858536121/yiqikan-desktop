export const ROOM_REACTION_KINDS = [
  'flower',
  'heart',
  'laugh',
  'hug',
  'poke',
] as const;

export type RoomReactionKind = (typeof ROOM_REACTION_KINDS)[number];

export const ROOM_REACTION_MAX_BURST = 3;
export const ROOM_REACTION_RESONANCE_WINDOW_MS = 3200;

export const ROOM_REACTION_META: Record<
  RoomReactionKind,
  {
    label: string;
    verb: string;
    accentColor: string;
    softColor: string;
  }
> = {
  flower: {
    label: '送花',
    verb: '送了一朵花',
    accentColor: '#FDA4AF',
    softColor: 'rgba(251, 113, 133, 0.24)',
  },
  heart: {
    label: '心动',
    verb: '送来一颗心动',
    accentColor: '#FF9EAA',
    softColor: 'rgba(255, 123, 137, 0.24)',
  },
  laugh: {
    label: '哈哈',
    verb: '笑出了声',
    accentColor: '#FDE68A',
    softColor: 'rgba(251, 191, 36, 0.22)',
  },
  hug: {
    label: '抱抱',
    verb: '给了你一个抱抱',
    accentColor: '#FED7AA',
    softColor: 'rgba(249, 115, 22, 0.22)',
  },
  poke: {
    label: '拍一拍',
    verb: '轻轻拍了拍你',
    accentColor: '#FFC299',
    softColor: 'rgba(249, 115, 22, 0.20)',
  },
};

export interface RoomReactionPayload {
  roomId: string;
  kind: RoomReactionKind;
  /** Coalesced rapid-tap count clamped to [1, ROOM_REACTION_MAX_BURST]. */
  burst?: number;
}

export interface RoomReactionBroadcast {
  id: string;
  roomId: string;
  actorId: string;
  actorName: string;
  kind: RoomReactionKind;
  burst: number;
  createdAt: number;
}

export function isRoomReactionKind(value: unknown): value is RoomReactionKind {
  return (
    typeof value === 'string' &&
    (ROOM_REACTION_KINDS as readonly string[]).includes(value)
  );
}

export function clampRoomReactionBurst(value: unknown): number {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return 1;
  return Math.min(ROOM_REACTION_MAX_BURST, Math.max(1, Math.round(numeric)));
}
