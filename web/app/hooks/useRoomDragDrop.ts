import { useState, useRef } from "react";
import type { Room } from "../types";
import type { ScopedApi } from "../services/api/client";
import { logError } from "../utils/logger";

const sortByPosition = (a: Room, b: Room) => a.position - b.position;

export function useRoomDragDrop(
  rooms: Room[],
  setRooms: (rooms: Room[]) => void,
  api: ScopedApi,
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

  const clearDragState = () => {
    dragSection.current = null;
    dragIndex.current = -1;
    dragRoomId.current = null;
    setDropTarget(null);
  };

  const handleDragEnd = () => {
    clearDragState();
  };

  const handleDragOver = (e: React.DragEvent, section: string, index: number) => {
    if (!dragRoomId.current) return;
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

  const handleDrop = (e: React.DragEvent, section: string, index: number) => {
    if (!dragRoomId.current) return;
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    const targetIndex = e.clientY < midY ? index : index + 1;

    const sourceSectionId = dragSection.current;
    const sourceIndex = dragIndex.current;
    const roomId = dragRoomId.current;

    if (!sourceSectionId || !roomId) {
      clearDragState();
      return;
    }

    if (sourceSectionId !== section) {
      const targetCategoryRooms = rooms
        .filter((r) => r.categoryId === section)
        .sort(sortByPosition);

      const finalIndex = targetIndex > targetCategoryRooms.length ? targetCategoryRooms.length : targetIndex;
      const newTargetRooms = [...targetCategoryRooms];
      const movedRoom = rooms.find((r) => r.id === roomId);
      if (!movedRoom) return;

      newTargetRooms.splice(finalIndex, 0, movedRoom);
      const newTargetIds = newTargetRooms.map((r) => r.id);

      const prevRooms = rooms;
      setRooms(
        rooms.map((r) => {
          if (r.id === roomId) return { ...r, categoryId: section };
          const idx = newTargetIds.indexOf(r.id);
          if (idx !== -1) return { ...r, position: idx };
          return r;
        })
      );

      api.updateRoom(roomId, { name: movedRoom.name, categoryId: section })
        .then(() => api.reorderRooms(newTargetIds))
        .catch((err) => {
          logError("RoomDragDrop.crossCategoryDrop", err);
          setRooms(prevRooms);
        });
      clearDragState();
      return;
    }

    const finalIndex = sourceIndex < targetIndex ? targetIndex - 1 : targetIndex;
    if (sourceIndex === finalIndex) {
      clearDragState();
      return;
    }

    const sectionRooms = rooms
      .filter((r) => r.categoryId === section)
      .sort(sortByPosition);

    const reordered = [...sectionRooms];
    const [moved] = reordered.splice(sourceIndex, 1);
    reordered.splice(finalIndex, 0, moved);

    const newIDs = reordered.map((r) => r.id);
    const updatedRooms = rooms.map((r) => {
      const idx = newIDs.indexOf(r.id);
      if (idx !== -1) return { ...r, position: idx };
      return r;
    });
    const prevRooms = rooms;
    setRooms(updatedRooms);

    api.reorderRooms(newIDs).catch((err) => {
      logError("RoomDragDrop.reorder", err);
      setRooms(prevRooms);
    });
    clearDragState();
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropTarget(null);
  };

  return { dropTarget, dragSection, dragIndex, dragRoomId, handleDragStart, handleDragOver, handleDrop, handleDragLeave, handleDragEnd };
}
