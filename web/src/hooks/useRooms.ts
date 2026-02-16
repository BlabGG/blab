import { useState, useEffect, useCallback, useRef } from "react";
import type { Room, Participant } from "../types";
import { listRooms, listParticipants } from "../api/client";
import { useGlobalEvents } from "../contexts/GlobalEventsContext";

const sortByPosition = (a: Room, b: Room) => a.position - b.position;

export function useRooms() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [voiceParticipants, setVoiceParticipants] = useState<Map<string, Participant[]>>(new Map());
  const { addListener, reconnectCount } = useGlobalEvents();
  const roomsRef = useRef(rooms);
  roomsRef.current = rooms;

  const fetchRooms = useCallback(async () => {
    try {
      const data = await listRooms();
      setRooms(data ?? []);
    } catch {
      /* ignore */
    }
  }, []);

  const fetchVoiceParticipants = useCallback(async () => {
    const voiceRooms = roomsRef.current.filter((r) => r.type === "voice");
    const entries = await Promise.all(
      voiceRooms.map(async (r) => {
        try {
          const parts = await listParticipants(r.id);
          return [r.id, parts] as const;
        } catch {
          return [r.id, [] as Participant[]] as const;
        }
      }),
    );
    setVoiceParticipants(new Map(entries));
  }, []);

  // Initial fetch + re-fetch on reconnect
  useEffect(() => {
    fetchRooms();
    fetchVoiceParticipants();
  }, [fetchRooms, fetchVoiceParticipants, reconnectCount]);

  // 30-second fallback poll for voice participants only
  useEffect(() => {
    const id = setInterval(fetchVoiceParticipants, 30000);
    return () => clearInterval(id);
  }, [fetchVoiceParticipants]);

  // Event listeners for room CRUD
  useEffect(() => {
    const unsubs = [
      addListener("room_created", (payload) => {
        const room = payload as Room;
        setRooms((prev) => {
          if (prev.some((r) => r.id === room.id)) return prev;
          return [...prev, room];
        });
      }),
      addListener("room_updated", (payload) => {
        const room = payload as Room;
        setRooms((prev) => prev.map((r) => (r.id === room.id ? room : r)));
      }),
      addListener("room_deleted", (payload) => {
        const { roomId } = payload as { roomId: string };
        setRooms((prev) => prev.filter((r) => r.id !== roomId));
      }),
      addListener("rooms_reordered", (payload) => {
        const { roomIds } = payload as { roomIds: string[] };
        setRooms((prev) => {
          const byId = new Map(prev.map((r) => [r.id, r]));
          const reordered = roomIds
            .map((id, i) => {
              const room = byId.get(id);
              return room ? { ...room, position: i } : null;
            })
            .filter((r): r is Room => r !== null);
          // Keep any rooms not in the reorder payload
          const reorderedIds = new Set(roomIds);
          const rest = prev.filter((r) => !reorderedIds.has(r.id));
          return [...reordered, ...rest];
        });
      }),
      addListener("voice_participant_joined", (payload) => {
        const { roomId, identity } = payload as { roomId: string; identity: string };
        setVoiceParticipants((prev) => {
          const next = new Map(prev);
          const current = next.get(roomId) ?? [];
          if (current.some((p) => p.identity === identity)) return prev;
          next.set(roomId, [...current, { identity, sid: identity, isMuted: true, isCameraOn: false, isScreenSharing: false }]);
          return next;
        });
      }),
      addListener("voice_participant_left", (payload) => {
        const { roomId, identity } = payload as { roomId: string; identity: string };
        setVoiceParticipants((prev) => {
          const next = new Map(prev);
          const current = next.get(roomId);
          if (!current) return prev;
          const filtered = current.filter((p) => p.identity !== identity);
          next.set(roomId, filtered);
          return next;
        });
      }),
      addListener("voice_track_status_changed", (payload) => {
        const { roomId, identity, isMuted, isCameraOn, isScreenSharing } = payload as {
          roomId: string; identity: string; isMuted: boolean; isCameraOn: boolean; isScreenSharing: boolean;
        };
        setVoiceParticipants((prev) => {
          const current = prev.get(roomId);
          if (!current) return prev;
          const idx = current.findIndex((p) => p.identity === identity);
          if (idx === -1) return prev;
          const updated = [...current];
          updated[idx] = { ...updated[idx], isMuted, isCameraOn, isScreenSharing };
          const next = new Map(prev);
          next.set(roomId, updated);
          return next;
        });
      }),
    ];
    return () => unsubs.forEach((u) => u());
  }, [addListener]);

  const textRooms = rooms.filter((r) => r.type === "text").sort(sortByPosition);
  const voiceRooms = rooms.filter((r) => r.type !== "text").sort(sortByPosition);

  return { rooms, setRooms, textRooms, voiceRooms, voiceParticipants, refreshRooms: fetchRooms };
}
