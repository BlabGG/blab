import { useState, useEffect, useCallback } from "react";
import type { Category } from "../types";
import { listCategories } from "../api/client";
import { useGlobalEvents } from "../contexts/GlobalEventsContext";
import { logError } from "../utils/logger";

export function useCategories() {
  const [categories, setCategories] = useState<Category[]>([]);
  const { addListener, reconnectCount } = useGlobalEvents();

  const fetchCategories = useCallback(async () => {
    try {
      const data = await listCategories();
      setCategories(data ?? []);
    } catch (e) {
      logError("Categories.listCategories", e);
    }
  }, []);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories, reconnectCount]);

  useEffect(() => {
    const unsubs = [
      addListener("category_created", (category) => {
        setCategories((prev) => {
          if (prev.some((c) => c.id === category.id)) return prev;
          return [...prev, category];
        });
      }),
      addListener("category_updated", (category) => {
        setCategories((prev) => prev.map((c) => (c.id === category.id ? category : c)));
      }),
      addListener("category_deleted", ({ categoryId }) => {
        setCategories((prev) => prev.filter((c) => c.id !== categoryId));
      }),
      addListener("categories_reordered", ({ categoryIds }) => {
        setCategories((prev) => {
          const byId = new Map(prev.map((c) => [c.id, c]));
          return categoryIds
            .map((id, i) => {
              const cat = byId.get(id);
              return cat ? { ...cat, position: i } : null;
            })
            .filter((c): c is Category => c !== null);
        });
      }),
    ];
    return () => unsubs.forEach((u) => u());
  }, [addListener]);

  return { categories, setCategories };
}
