import { useRef, useState } from "react";
import type { Category } from "../types";
import type { ScopedApi } from "../services/api/client";
import { logError } from "../utils/logger";

const sortByPosition = (a: Category, b: Category) => a.position - b.position;

export function useCategoryDragDrop(
  categories: Category[],
  setCategories: (categories: Category[]) => void,
  api: ScopedApi,
  isVisibleCategory: (category: Category) => boolean,
) {
  const draggedCategoryId = useRef<string | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);

  const handleDragStart = (categoryId: string) => {
    draggedCategoryId.current = categoryId;
  };

  const handleDragEnd = () => {
    draggedCategoryId.current = null;
    setDropTargetIndex(null);
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    if (!draggedCategoryId.current) return;
    e.preventDefault();

    const rect = e.currentTarget.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    const targetIndex = e.clientY < midY ? index : index + 1;

    setDropTargetIndex((prev) => (prev === targetIndex ? prev : targetIndex));
  };

  const handleDrop = (e: React.DragEvent, index: number) => {
    if (!draggedCategoryId.current) return;
    e.preventDefault();

    const rect = e.currentTarget.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    const targetIndex = e.clientY < midY ? index : index + 1;

    const ordered = [...categories].sort(sortByPosition);
    const visibleCategories = ordered.filter(isVisibleCategory);
    const sourceIndex = visibleCategories.findIndex((c) => c.id === draggedCategoryId.current);

    draggedCategoryId.current = null;
    setDropTargetIndex(null);

    if (sourceIndex === -1) return;

    const finalIndex = sourceIndex < targetIndex ? targetIndex - 1 : targetIndex;
    if (sourceIndex === finalIndex) return;

    const reorderedVisible = [...visibleCategories];
    const [moved] = reorderedVisible.splice(sourceIndex, 1);
    reorderedVisible.splice(finalIndex, 0, moved);

    let visibleIdx = 0;
    const reorderedAll = ordered.map((category) =>
      isVisibleCategory(category) ? reorderedVisible[visibleIdx++] : category,
    );

    const reorderedIds = reorderedAll.map((category) => category.id);
    const updatedCategories = reorderedAll.map((category, position) => ({ ...category, position }));
    const previousCategories = categories;

    setCategories(updatedCategories);
    api.reorderCategories(reorderedIds).catch((err) => {
      logError("CategoryDragDrop.reorder", err);
      setCategories(previousCategories);
    });
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setDropTargetIndex(null);
    }
  };

  return {
    dropTargetIndex,
    handleDragStart,
    handleDragOver,
    handleDrop,
    handleDragEnd,
    handleDragLeave,
  };
}
