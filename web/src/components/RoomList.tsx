import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useParticipants, useRoomContext } from "@livekit/components-react";
import { RoomEvent, RemoteParticipant } from "livekit-client";
import type { Participant as LKParticipant } from "livekit-client";
import type { Room, Participant, User } from "../types";
import { listRooms, listParticipants, listUsers, createRoom, reorderRooms, listVolumePrefs, setVolumePref } from "../api/client";
import { useVoice } from "./VoiceContext";
import RoomItem from "./RoomItem";
import VoiceStatusBar from "./VoiceStatusBar";
import ParticipantPopover from "./ParticipantPopover";
import Avatar from "./Avatar";

interface Props {
  currentRoomId: string | null;
  onSelectRoom: (room: Room) => void;
  onOpenSettings: (room: Room) => void;
}

export default function RoomList({ currentRoomId, onSelectRoom, onOpenSettings }: Props) {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState<"text" | "voice">("text");
  const [error, setError] = useState("");
  const [voiceParticipants, setVoiceParticipants] = useState<Map<string, Participant[]>>(new Map());
  const [users, setUsers] = useState<User[]>([]);
  const [volumeMap, setVolumeMap] = useState<Map<string, number>>(new Map());
  const [popover, setPopover] = useState<{ participant: Participant; room: Room; x: number; y: number } | null>(null);

  const { voiceRoom } = useVoice();
  const lkParticipants = useParticipants();
  const lkRoom = useRoomContext();
  const [speakingSet, setSpeakingSet] = useState<Set<string>>(new Set());

  useEffect(() => {
    const onSpeakersChanged = (speakers: LKParticipant[]) => {
      setSpeakingSet(new Set(speakers.map((p) => p.identity)));
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        // Re-sync from actual participant state after tab was backgrounded
        setSpeakingSet(new Set(
          lkRoom.activeSpeakers.map((p) => p.identity),
        ));
      } else {
        // Clear when hidden — browser will throttle audio processing
        setSpeakingSet(new Set());
      }
    };
    lkRoom.on(RoomEvent.ActiveSpeakersChanged, onSpeakersChanged);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      lkRoom.off(RoomEvent.ActiveSpeakersChanged, onSpeakersChanged);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [lkRoom]);

  const usersByName = useMemo(
    () => new Map(users.map((u) => [u.username, u])),
    [users],
  );

  const saveTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const dragSection = useRef<"text" | "voice" | null>(null);
  const dragIndex = useRef<number>(-1);
  const [dropTarget, setDropTarget] = useState<{ section: "text" | "voice"; index: number } | null>(null);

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

  useEffect(() => {
    listUsers().then(setUsers).catch(() => {});
  }, []);

  useEffect(() => {
    listVolumePrefs()
      .then((prefs) => {
        if (prefs && prefs.length > 0) {
          setVolumeMap(new Map(prefs.map((p) => [p.targetUsername, p.volume])));
        }
      })
      .catch(() => {});
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    setError("");
    try {
      const room = await createRoom(trimmed, newType);
      setNewName("");
      setRooms((prev) => [...prev, room]);
      onSelectRoom(room);
    } catch {
      setError("Failed to create room");
    }
  };

  const sortByPosition = (a: Room, b: Room) => a.position - b.position;

  const handleDrop = (
    section: "text" | "voice",
    dropIndex: number,
  ) => {
    setDropTarget(null);
    if (dragSection.current !== section || dragIndex.current === dropIndex) return;

    const sectionRooms = rooms
      .filter((r) => (section === "text" ? r.type === "text" : r.type !== "text"))
      .sort(sortByPosition);

    const reordered = [...sectionRooms];
    const [moved] = reordered.splice(dragIndex.current, 1);
    reordered.splice(dropIndex, 0, moved);

    const newIDs = reordered.map((r) => r.id);

    // Optimistically update positions
    const updatedRooms = rooms.map((r) => {
      const idx = newIDs.indexOf(r.id);
      if (idx !== -1) {
        return { ...r, position: idx };
      }
      return r;
    });
    const prevRooms = rooms;
    setRooms(updatedRooms);

    reorderRooms(newIDs).catch(() => {
      setRooms(prevRooms);
    });
  };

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
        setVolumePref(identity, volume).catch(() => {});
      }, 500),
    );
  }, []);

  useEffect(() => {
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
  }, [lkParticipants, volumeMap, lkRoom]);

  const handleParticipantClick = (e: React.MouseEvent, participant: Participant, room: Room) => {
    setPopover({ participant, room, x: e.clientX, y: e.clientY });
  };

  const textRooms = rooms.filter((r) => r.type === "text").sort(sortByPosition);
  const voiceRooms = rooms.filter((r) => r.type !== "text").sort(sortByPosition);

  const renderSection = (
    section: "text" | "voice",
    sectionRooms: Room[],
  ) =>
    sectionRooms.map((room, index) => {
      const showBefore =
        dropTarget?.section === section &&
        dropTarget.index === index &&
        dragSection.current === section &&
        dragIndex.current !== index &&
        dragIndex.current !== index - 1;
      const showAfter =
        index === sectionRooms.length - 1 &&
        dropTarget?.section === section &&
        dropTarget.index === sectionRooms.length &&
        dragSection.current === section &&
        dragIndex.current !== sectionRooms.length - 1;

      // Use real-time LiveKit data for the connected room, polled API data for others
      const participants: Participant[] = section === "voice"
        ? (voiceRoom?.id === room.id
          ? lkParticipants.map((p) => ({ identity: p.identity, sid: p.sid }))
          : voiceParticipants.get(room.id) ?? [])
        : [];

      return (
        <div key={room.id} style={{ position: "relative" }}>
          {showBefore && <div style={styles.indicator} />}
          <RoomItem
            room={room}
            isActive={room.id === currentRoomId}
            onClick={() => onSelectRoom(room)}
            onSettings={() => onOpenSettings(room)}
            onDragStart={() => {
              dragSection.current = section;
              dragIndex.current = index;
            }}
            onDragOver={(e) => {
              e.preventDefault();
              const rect = e.currentTarget.getBoundingClientRect();
              const midY = rect.top + rect.height / 2;
              const targetIndex = e.clientY < midY ? index : index + 1;
              setDropTarget((prev) =>
                prev?.section === section && prev.index === targetIndex
                  ? prev
                  : { section, index: targetIndex },
              );
            }}
            onDrop={(e) => {
              e.preventDefault();
              const rect = e.currentTarget.getBoundingClientRect();
              const midY = rect.top + rect.height / 2;
              const targetIndex = e.clientY < midY ? index : index + 1;
              const finalIndex =
                dragIndex.current < targetIndex ? targetIndex - 1 : targetIndex;
              handleDrop(section, finalIndex);
            }}
          />
          {section === "voice" && participants.length > 0 && (
            <div style={styles.participantList}>
              {participants.map((p) => {
                const isSpeaking = voiceRoom?.id === room.id && speakingSet.has(p.identity);
                const pUser = usersByName.get(p.identity);
                return (
                  <button
                    key={p.sid}
                    style={styles.participantBtn}
                    onClick={(e) => handleParticipantClick(e, p, room)}
                  >
                    <span style={{
                      ...styles.avatarWrap,
                      boxShadow: isSpeaking ? "0 0 0 2.5px #60a5fa, 0 0 6px #3b82f6" : "none",
                    }}>
                      <Avatar user={pUser ?? { id: "", username: p.identity, createdAt: "" }} size={18} />
                    </span>
                    <span style={styles.participantName}>{p.identity}</span>
                  </button>
                );
              })}
            </div>
          )}
          {showAfter && <div style={styles.indicatorBottom} />}
        </div>
      );
    });

  return (
    <div style={styles.container}>
      <div style={styles.list}>
        <h3 style={styles.header}>Text Channels</h3>
        <div onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropTarget(null);
        }}>
          {renderSection("text", textRooms)}
        </div>
        {textRooms.length === 0 && (
          <p style={styles.empty}>No text channels</p>
        )}

        <h3 style={{ ...styles.header, marginTop: 8 }}>Voice Channels</h3>
        <div onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropTarget(null);
        }}>
          {renderSection("voice", voiceRooms)}
        </div>
        {voiceRooms.length === 0 && (
          <p style={styles.empty}>No voice channels</p>
        )}
      </div>
      <VoiceStatusBar />
      <form onSubmit={handleCreate} style={styles.form}>
        <button
          type="button"
          onClick={() => setNewType("text")}
          style={{
            ...styles.typeBtn,
            background: newType === "text" ? "var(--accent)" : "var(--bg-tertiary)",
            color: newType === "text" ? "white" : "var(--text-secondary)",
          }}
          title="Text channel"
        >
          #
        </button>
        <button
          type="button"
          onClick={() => setNewType("voice")}
          style={{
            ...styles.typeBtn,
            background: newType === "voice" ? "var(--accent)" : "var(--bg-tertiary)",
            color: newType === "voice" ? "white" : "var(--text-secondary)",
          }}
          title="Voice channel"
        >
          {"\uD83D\uDD0A"}
        </button>
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="New channel name..."
          maxLength={48}
          style={styles.input}
        />
        <button type="submit" disabled={!newName.trim()} style={styles.button}>
          +
        </button>
      </form>
      {error && <p style={styles.errorText}>{error}</p>}
      {popover && (
        <ParticipantPopover
          participant={popover.participant}
          room={popover.room}
          x={popover.x}
          y={popover.y}
          users={users}
          volume={volumeMap.get(popover.participant.identity) ?? 100}
          onVolumeChange={handleVolumeChange}
          onClose={() => setPopover(null)}
        />
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: "flex",
    flexDirection: "column",
    height: "100%",
  },
  header: {
    padding: "16px 16px 8px",
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 1,
    color: "var(--text-secondary)",
  },
  list: {
    flex: 1,
    overflow: "auto",
    padding: "4px 8px",
  },
  empty: {
    padding: "12px 8px",
    color: "var(--text-secondary)",
    fontSize: 13,
  },
  form: {
    display: "flex",
    gap: 8,
    padding: 12,
    borderTop: "1px solid var(--border)",
  },
  typeBtn: {
    width: 32,
    height: 32,
    padding: 0,
    fontSize: 14,
    fontWeight: 700,
    borderRadius: 4,
    border: "none",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  input: {
    flex: 1,
    minWidth: 0,
  },
  button: {
    background: "var(--accent)",
    color: "white",
    width: 36,
    padding: 0,
    fontSize: 18,
    fontWeight: 700,
  },
  errorText: {
    color: "var(--danger)",
    fontSize: 12,
    padding: "0 12px 8px",
  },
  indicator: {
    position: "absolute",
    top: -1,
    left: 4,
    right: 4,
    height: 2,
    background: "#3b82f6",
    borderRadius: 1,
    pointerEvents: "none",
    zIndex: 1,
  },
  indicatorBottom: {
    position: "absolute",
    bottom: -1,
    left: 4,
    right: 4,
    height: 2,
    background: "#3b82f6",
    borderRadius: 1,
    pointerEvents: "none",
    zIndex: 1,
  },
  participantList: {
    display: "flex",
    flexDirection: "column",
    paddingLeft: 36,
    gap: 2,
    padding: "4px 0 4px 36px",
  },
  participantBtn: {
    background: "none",
    border: "none",
    color: "var(--text-secondary)",
    fontSize: 12,
    padding: "4px 8px",
    textAlign: "left",
    cursor: "pointer",
    borderRadius: 4,
    display: "flex",
    alignItems: "center",
    gap: 6,
    overflow: "hidden",
  },
  avatarWrap: {
    borderRadius: "50%",
    flexShrink: 0,
    display: "flex",
    transition: "box-shadow 0.2s",
  },
  participantName: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap" as const,
  },
};
