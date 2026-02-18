import { useState, useRef } from "react";
import type { Room } from "../types";
import { reorderRooms, updateRoom } from "../api/client";
import { logError } from "../utils/logger";

const sortByPosition = (a: Room, b: Room) => a.position - b.position;

export function useRoomDragDrop(
  rooms: Room[],
  setRooms: React.Dispatch<React.SetStateAction<Room[]>>,
) {
  const dragSection = useRef<string | null>(null);
  const dragIndex = useRef<number>(-1);
  const dragRoomId = useRef<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ section: string; index: number } | null>(null);

  const handleDragStart = (section: string, index: number, roomId: string) => {
    dragSection.current = section;
    dragIndex.current = index;
    dragRoomId.current = roomId;
  };

  const handleDragOver = (
    e: React.DragEvent,
    section: string,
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
    section: string,
    index: number,
  ) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    const targetIndex = e.clientY < midY ? index : index + 1;

    setDropTarget(null);

    const sourceSectionId = dragSection.current;
    const sourceIndex = dragIndex.current;
    const roomId = dragRoomId.current;

    if (!sourceSectionId || !roomId) return;

    if (sourceSectionId !== section) {
      // Cross-category drop: move room to new category
      const targetCategoryRooms = rooms
        .filter((r) => r.categoryId === section)
        .sort(sortByPosition);

      const finalIndex = targetIndex > targetCategoryRooms.length ? targetCategoryRooms.length : targetIndex;

      const newTargetRooms = [...targetCategoryRooms];
      const movedRoom = rooms.find((r) => r.id === roomId);
      if (!movedRoom) return;

      newTargetRooms.splice(finalIndex, 0, movedRoom);
      const newTargetIds = newTargetRooms.map((r) => r.id);

      // Optimistically update
      const prevRooms = rooms;
      setRooms((prev) =>
        prev.map((r) => {
          if (r.id === roomId) return { ...r, categoryId: section };
          const idx = newTargetIds.indexOf(r.id);
          if (idx !== -1) return { ...r, position: idx };
          return r;
        })
      );

      updateRoom(roomId, { name: movedRoom.name, categoryId: section })
        .then(() => reorderRooms(newTargetIds))
        .catch((err) => {
          logError("RoomDragDrop.crossCategoryDrop", err);
          setRooms(prevRooms);
        });
      return;
    }

    // Same-category drop: reorder within category
    const finalIndex =
      sourceIndex < targetIndex ? targetIndex - 1 : targetIndex;

    if (sourceIndex === finalIndex) return;

    const sectionRooms = rooms
      .filter((r) => r.categoryId === section)
      .sort(sortByPosition);

    const reordered = [...sectionRooms];
    const [moved] = reordered.splice(sourceIndex, 1);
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

    reorderRooms(newIDs).catch((err) => {
      logError("RoomDragDrop.reorder", err);
      setRooms(prevRooms);
    });
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropTarget(null);
  };

  return { dropTarget, dragSection, dragIndex, dragRoomId, handleDragStart, handleDragOver, handleDrop, handleDragLeave };
}
