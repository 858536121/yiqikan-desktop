import { create } from 'zustand';
import { RoomState, ChatMessage, type VoiceRoomSnapshot } from '@yiqikan/shared';
import type { MobilePlayerEvent } from '../utils/playback-sync';
import { recordDiagnosticEvent } from '../services/diagnostic-trail';

export interface RoomChatEntry extends ChatMessage {
  /** Local-only ambient micro-note (e.g. poke / hug / resonance); skipped by danmaku & unread count. */
  localAmbient?: boolean;
  ambientKey?: string;
  ambientCount?: number;
  /** Server message ID immediately preceding this local note, immune to client/server clock skew. */
  afterMessageId?: string | null;
  localSeq?: number;
}

export interface LocalAmbientNoteInput {
  roomId: string;
  key: string;
  text: string;
  formatRepeated?: (count: number) => string;
}

const AMBIENT_MERGE_WINDOW_MS = 30_000;
const MAX_LOCAL_AMBIENT_NOTES = 24;
let localAmbientSeq = 0;

export function mergeChatWithLocalAmbient(
  serverMessages: ChatMessage[],
  prevMessages: RoomChatEntry[],
  roomId: string,
): RoomChatEntry[] {
  const localNotes = (prevMessages ?? [])
    .filter((m) => m.localAmbient && m.roomId === roomId)
    .sort((a, b) => (a.localSeq ?? 0) - (b.localSeq ?? 0));
  if (localNotes.length === 0) return serverMessages;

  // Deduplicate server messages while preserving exact server arrival order.
  const seenServerIds = new Set<string>();
  const uniqueServer: ChatMessage[] = [];
  for (const msg of serverMessages) {
    if (msg.id && seenServerIds.has(msg.id)) continue;
    if (msg.id) seenServerIds.add(msg.id);
    uniqueServer.push(msg);
  }

  const byAnchor = new Map<string | null, RoomChatEntry[]>();
  for (const note of localNotes) {
    const anchor = note.afterMessageId ?? null;
    if (anchor !== null && !seenServerIds.has(anchor)) continue;
    const bucket = byAnchor.get(anchor);
    if (bucket) bucket.push(note);
    else byAnchor.set(anchor, [note]);
  }

  const merged: RoomChatEntry[] = [];
  const leading = byAnchor.get(null);
  if (leading) merged.push(...leading);

  for (const msg of uniqueServer) {
    merged.push(msg);
    const attached = byAnchor.get(msg.id);
    if (attached) merged.push(...attached);
  }
  return merged;
}

interface RoomStoreState {
  isConnected: boolean;
  error: string | null;
  errorCode: string | null;
  roomState: RoomState | null;
  voiceRoomState: VoiceRoomSnapshot | null;
  isHost: boolean;
  savedPassword: string;
  memberLocalPause: boolean;
  memberMediaPending: boolean;
  currentPlaybackRate: number;
  chatMessages: RoomChatEntry[];
  lastRemotePlayerEvent: MobilePlayerEvent | null;
  toastMessage: string;
  
  setConnected: (connected: boolean) => void;
  setError: (error: string | null, code?: string | null) => void;
  setRoomState: (state: RoomState) => void;
  updateRoomPlayback: (playback: RoomState['playback']) => void;
  setVoiceRoomState: (state: VoiceRoomSnapshot | null) => void;
  setIsHost: (isHost: boolean) => void;
  setSavedPassword: (password: string) => void;
  setMemberLocalPause: (paused: boolean) => void;
  setMemberMediaPending: (pending: boolean) => void;
  setCurrentPlaybackRate: (rate: number) => void;
  addChatMessage: (message: ChatMessage) => void;
  addLocalAmbientNote: (input: LocalAmbientNoteInput) => void;
  handleRemotePlayerEvent: (event: MobilePlayerEvent) => void;
  showToast: (message: string) => void;
  reset: () => void;
}

export const useRoomStore = create<RoomStoreState>((set) => ({
  isConnected: false,
  error: null,
  errorCode: null,
  roomState: null,
  voiceRoomState: null,
  isHost: false,
  savedPassword: '',
  memberLocalPause: false,
  memberMediaPending: false,
  currentPlaybackRate: 1,
  chatMessages: [],
  lastRemotePlayerEvent: null,
  toastMessage: '',

  setConnected: (connected) => set({ isConnected: connected }),
  setError: (error, code = null) => {
    if (error) recordDiagnosticEvent(code || 'APP_ERROR', error);
    set({ error, errorCode: code });
  },
  setIsHost: (isHost) => set({ isHost }),
  setSavedPassword: (savedPassword) => set({ savedPassword }),
  setMemberLocalPause: (memberLocalPause) => set({ memberLocalPause }),
  setMemberMediaPending: (memberMediaPending) => set({ memberMediaPending }),
  setCurrentPlaybackRate: (currentPlaybackRate) => set({ currentPlaybackRate }),
  showToast: (message: string) => set({ toastMessage: message }),
  setRoomState: (state) => set((prev) => {
    const roomChanged = Boolean(
      prev.roomState && (prev.roomState.id !== state.id || prev.roomState.instanceId !== state.instanceId),
    );
    const reusedStaleChat = !roomChanged
      && Boolean(prev.roomState)
      && state.chatMessages === prev.roomState?.chatMessages;
    const nextMessages = reusedStaleChat
      ? prev.chatMessages
      : state.chatMessages
        ? (roomChanged
            ? state.chatMessages
            : mergeChatWithLocalAmbient(state.chatMessages, prev.chatMessages, state.id))
        : (roomChanged ? [] : prev.chatMessages);
    return {
      roomState: state,
      ...(roomChanged ? { voiceRoomState: null } : {}),
      chatMessages: nextMessages,
    };
  }),
  updateRoomPlayback: (playback) => set((prev) => (
    prev.roomState
      ? { roomState: { ...prev.roomState, playback } }
      : prev
  )),
  setVoiceRoomState: (voiceRoomState) => set({ voiceRoomState }),
  addChatMessage: (message) => set((state) => {
    if (message.id && state.chatMessages.some((item) => item.id === message.id)) {
      return state;
    }
    return { chatMessages: [...state.chatMessages, message] };
  }),
  addLocalAmbientNote: ({ roomId, key, text, formatRepeated }) => set((state) => {
    if (!roomId || state.roomState?.id !== roomId) return state;
    const now = Date.now();
    // Only collapse repeated identical notes if no regular message arrived in between.
    for (let i = state.chatMessages.length - 1; i >= 0; i -= 1) {
      const existing = state.chatMessages[i];
      if (!existing.localAmbient) break;
      if (now - existing.createdAt > AMBIENT_MERGE_WINDOW_MS) break;
      if (existing.ambientKey === key) {
        const nextCount = (existing.ambientCount ?? 1) + 1;
        const nextMessage = formatRepeated ? formatRepeated(nextCount) : `${text} ×${nextCount}`;
        const updated = [...state.chatMessages];
        updated[i] = {
          ...existing,
          message: nextMessage,
          ambientCount: nextCount,
          createdAt: now,
        };
        return { chatMessages: updated };
      }
    }

    let afterMessageId: string | null = null;
    for (let i = state.chatMessages.length - 1; i >= 0; i -= 1) {
      const candidate = state.chatMessages[i];
      if (!candidate.localAmbient && candidate.id) {
        afterMessageId = candidate.id;
        break;
      }
    }

    localAmbientSeq += 1;
    const entry: RoomChatEntry = {
      id: `ambient_${now.toString(36)}_${localAmbientSeq}`,
      roomId,
      actorId: 'system',
      actorName: '互动',
      kind: 'system',
      message: text,
      createdAt: now,
      localAmbient: true,
      ambientKey: key,
      ambientCount: 1,
      afterMessageId,
      localSeq: localAmbientSeq,
    };

    const next = [...state.chatMessages, entry];
    let localCount = 0;
    for (const item of next) {
      if (item.localAmbient) localCount += 1;
    }
    if (localCount > MAX_LOCAL_AMBIENT_NOTES) {
      const oldestLocalIndex = next.findIndex((item) => item.localAmbient);
      if (oldestLocalIndex >= 0) next.splice(oldestLocalIndex, 1);
    }
    return { chatMessages: next };
  }),
  handleRemotePlayerEvent: (event) => set({ lastRemotePlayerEvent: event }),
  reset: () => set((state) => ({
    isConnected: state.isConnected,
    error: null,
    errorCode: null,
    roomState: null,
    voiceRoomState: null,
    isHost: false,
    savedPassword: '',
    memberLocalPause: false,
    memberMediaPending: false,
    currentPlaybackRate: 1,
    chatMessages: [],
    lastRemotePlayerEvent: null,
  })),
}));

