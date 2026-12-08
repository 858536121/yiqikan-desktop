import { useEffect, useState } from 'react';
import type { VoiceRoomSnapshot } from '@yiqikan/shared';

export type VoiceAudioHandshakePhase = 'pending_peer' | 'syncing_audio' | null;

const SYNC_FALLBACK_MS = 6000;

/**
 * Tracks whether local voice is connected to the SFU while still waiting for
 * the remote peer to finish joining or for their WebRTC audio track to arrive.
 * Includes a 6s safety fallback so UI never stalls if a peer's track is silent.
 */
export function useVoiceHandshake(
  voiceConnected: boolean,
  voiceRoomState: VoiceRoomSnapshot | null,
  myUserId: string | null | undefined,
  remoteAudioPeerIds: readonly string[],
): VoiceAudioHandshakePhase {
  const hasPendingRemotePeer = Boolean(
    voiceConnected &&
      myUserId &&
      voiceRoomState?.pendingConnectIds?.some(id => id !== myUserId),
  );
  const hasUnmutedRemotePeer = Boolean(
    voiceConnected &&
      myUserId &&
      voiceRoomState?.participants.some(p => p.userId !== myUserId && !p.muted),
  );
  const awaitingRemoteTrack =
    voiceConnected && !hasPendingRemotePeer && hasUnmutedRemotePeer && remoteAudioPeerIds.length === 0;

  const [fallbackElapsed, setFallbackElapsed] = useState(false);

  useEffect(() => {
    if (!awaitingRemoteTrack) {
      setFallbackElapsed(false);
      return;
    }
    const timer = setTimeout(() => setFallbackElapsed(true), SYNC_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [awaitingRemoteTrack]);

  if (hasPendingRemotePeer) return 'pending_peer';
  if (awaitingRemoteTrack && !fallbackElapsed) return 'syncing_audio';
  return null;
}
