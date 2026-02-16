import { useState, useRef } from "react";
import type { Room } from "../types";
import { reorderRooms } from "../api/client";
import { logError } from "../utils/logger";

const sortByPosition = (a: Room, b: Room) => a.position - b.position;

export function useRoomDragDrop(
  rooms: Room[],
  setRooms: React.Dispatch<React.SetStateAction<Room[]>>,
) {
  const dragSection = useRef<"text" | "voice" | null>(null);
  const dragIndex = useRef<number>(-1);
  const [dropTarget, setDropTarget] = useState<{ section: "text" | "voice"; index: number } | null>(null);

  const handleDragStart = (section: "text" | "voice", index: number) => {
    dragSection.current = section;
    dragIndex.current = index;
  };

  const handleDragOver = (
    e: React.DragEvent,
    section: "text" | "voice",
    index: number,
  ) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    const targetIndex = e.clientY < midY ? index : index + 1;
    setDropTarget((prev) =>
      prev?.section === section && prev.index === targetIndex
        ? prev
        : { section, index: targetIndex },
    );
  };

  const handleDrop = (
    e: React.DragEvent,
    section: "text" | "voice",
    index: number,
  ) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    const targetIndex = e.clientY < midY ? index : index + 1;
    const finalIndex =
      dragIndex.current < targetIndex ? targetIndex - 1 : targetIndex;

    setDropTarget(null);
    if (dragSection.current !== section || dragIndex.current === finalIndex) return;

    const sectionRooms = rooms
      .filter((r) => (section === "text" ? r.type === "text" : r.type !== "text"))
      .sort(sortByPosition);

    const reordered = [...sectionRooms];
    const [moved] = reordered.splice(dragIndex.current, 1);
    reordered.splice(finalIndex, 0, moved);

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

    reorderRooms(newIDs).catch((e) => {
      logError("RoomDragDrop.reorder", e);
      setRooms(prevRooms);
    });
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropTarget(null);
  };

  return { dropTarget, dragSection, dragIndex, handleDragStart, handleDragOver, handleDrop, handleDragLeave };
}
