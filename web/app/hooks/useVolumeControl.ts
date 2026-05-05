import { useState, useEffect, useRef, useCallback } from "react";
import { RoomEvent, RemoteParticipant } from "livekit-client";
import type { Room as LKRoom, Participant as LKParticipant } from "livekit-client";
import type { ScopedApi } from "../services/api/client";
import type { Room } from "../types";
import { useVoiceUiStore } from "../stores/voiceUiStore";
import { logError } from "../utils/logger";

export function useVolumeControl(
  lkParticipants: LKParticipant[],
  lkRoom: LKRoom,
  voiceRoom: Room | null,
  api: ScopedApi | null,
) {
  const [volumeMap, setVolumeMap] = useState<Map<string, number>>(new Map());
  const isOutputMuted = useVoiceUiStore((s) => s.isOutputMuted);
  const saveTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const apiRef = useRef(api);
  const voiceRoomId = voiceRoom?.id ?? null;
  apiRef.current = api;

  useEffect(() => {
    if (!api || !voiceRoomId) return;
    const controller = new AbortController();
    api.listVolumePrefs({ signal: controller.signal })
      .then((prefs) => {
        setVolumeMap(new Map((prefs ?? []).map((p) => [p.targetUsername, p.volume])));
      })
      .catch((e) => { if (!controller.signal.aborted) logError("Volume.loadPrefs", e); });
    return () => controller.abort();
  }, [api, voiceRoomId]);

  const handleVolumeChange = useCallback((identity: string, volume: number) => {
    setVolumeMap((prev) => {
      const next = new Map(prev);
      next.set(identity, volume);
      return next;
    });

    const existing = saveTimers.current.get(identity);
    if (existing) clearTimeout(existing);
    saveTimers.current.set(
      identity,
      setTimeout(() => {
        saveTimers.current.delete(identity);
        apiRef.current?.setVolumePref(identity, volume).catch((e) => logError("Volume.savePref", e));
      }, 500),
    );
  }, []);

  useEffect(() => {
    if (isOutputMuted) return;

    // Apply saved volumes to all current remote participants
    for (const p of lkParticipants) {
      if (p instanceof RemoteParticipant) {
        const saved = volumeMap.get(p.identity);
        if (saved !== undefined) {
          p.setVolume(saved / 100);
        }
      }
    }

    // Apply saved volume to newly joining participants
    const onParticipantConnected = (participant: LKParticipant) => {
      if (participant instanceof RemoteParticipant) {
        const saved = volumeMap.get(participant.identity);
        if (saved !== undefined) {
          participant.setVolume(saved / 100);
        }
      }
    };
    lkRoom.on(RoomEvent.ParticipantConnected, onParticipantConnected);
    return () => {
      lkRoom.off(RoomEvent.ParticipantConnected, onParticipantConnected);
    };
  }, [isOutputMuted, lkParticipants, volumeMap, lkRoom]);

  return { volumeMap, handleVolumeChange };
}
