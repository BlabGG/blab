import { useState, useEffect, useCallback } from "react";
import type { Room, Participant } from "../types";
import { listRooms, listParticipants } from "../api/client";

const sortByPosition = (a: Room, b: Room) => a.position - b.position;

export function useRooms() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [voiceParticipants, setVoiceParticipants] = useState<Map<string, Participant[]>>(new Map());

  const fetchRooms = useCallback(async () => {
    try {
      const data = await listRooms();
      const roomList = data ?? [];
      setRooms(roomList);

      const voiceRooms = roomList.filter((r) => r.type === "voice");
      const entries = await Promise.all(
        voiceRooms.map(async (r) => {
          try {
            const parts = await listParticipants(r.id);
            return [r.id, parts] as const;
          } catch {
            return [r.id, []] as const;
          }
        }),
      );
      setVoiceParticipants(new Map(entries));
    } catch {
      /* ignore polling errors */
    }
  }, []);

  useEffect(() => {
    fetchRooms();
    const id = setInterval(fetchRooms, 5000);
    return () => clearInterval(id);
  }, [fetchRooms]);

  const textRooms = rooms.filter((r) => r.type === "text").sort(sortByPosition);
  const voiceRooms = rooms.filter((r) => r.type !== "text").sort(sortByPosition);

  return { rooms, setRooms, textRooms, voiceRooms, voiceParticipants, refreshRooms: fetchRooms };
}
