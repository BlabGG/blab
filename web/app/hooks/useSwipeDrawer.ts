import { useRef, useState, useEffect } from "react";

interface UseSwipeDrawerOptions {
  side: "left" | "right";
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  drawerWidth: number;
  enabled: boolean;
}

interface UseSwipeDrawerResult {
  dragOffset: number;
  isDragging: boolean;
  backdropOpacity: number;
}

const EDGE_THRESHOLD = 20; // px from edge to trigger swipe
const VELOCITY_THRESHOLD = 0.3; // px/ms
const SNAP_THRESHOLD = 0.5; // fraction of drawer width

// Module-level guard: only one side can own a gesture at a time
let activeSide: "left" | "right" | null = null;

export default function useSwipeDrawer(
  containerRef: React.RefObject<HTMLElement | null>,
  options: UseSwipeDrawerOptions,
): UseSwipeDrawerResult {
  const { side, isOpen, onOpen, onClose, drawerWidth, enabled } = options;

  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  // Keep mutable values in refs so the effect stays stable
  const onOpenRef = useRef(onOpen);
  const onCloseRef = useRef(onClose);
  onOpenRef.current = onOpen;
  onCloseRef.current = onClose;

  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !enabled) return;

    // Touch state lives in the closure — resets automatically when effect re-runs
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let committed: "horizontal" | "vertical" | null = null;
    let tracking = false;

    function handleTouchStart(e: TouchEvent) {
      const touch = e.touches[0];
      const x = touch.clientX;
      const screenW = window.innerWidth;

      let shouldTrack = false;
      if (isOpenRef.current) {
        shouldTrack = true;
      } else if (side === "left" && x <= EDGE_THRESHOLD) {
        shouldTrack = true;
      } else if (side === "right" && x >= screenW - EDGE_THRESHOLD) {
        shouldTrack = true;
      }

      // Don't start if another side already owns this gesture
      if (!shouldTrack || (activeSide !== null && activeSide !== side)) return;

      // Suppress browser back/forward swipe gesture for edge touches
      if (!isOpenRef.current) {
        e.preventDefault();
      }

      startX = x;
      startY = touch.clientY;
      startTime = Date.now();
      committed = null;
      tracking = true;
    }

    function handleTouchMove(e: TouchEvent) {
      if (!tracking || startTime === 0) return;

      const touch = e.touches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;

      if (committed === null) {
        if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return;
        if (Math.abs(dy) > Math.abs(dx)) {
          committed = "vertical";
          tracking = false;
          startTime = 0;
          return;
        }
        committed = "horizontal";
        activeSide = side;
        setIsDragging(true);
      }

      if (committed !== "horizontal") return;

      e.preventDefault();

      const baseOffset = isOpenRef.current ? drawerWidth : 0;
      let newOffset = side === "left" ? baseOffset + dx : baseOffset - dx;
      newOffset = Math.max(0, Math.min(drawerWidth, newOffset));
      setDragOffset(newOffset);
    }

    function handleTouchEnd(e: TouchEvent) {
      if (!tracking || startTime === 0 || committed !== "horizontal") {
        tracking = false;
        startTime = 0;
        committed = null;
        if (activeSide === side) activeSide = null;
        return;
      }

      const elapsed = Date.now() - startTime;
      const touch = e.changedTouches[0];
      const dx = touch.clientX - startX;

      const baseOffset = isOpenRef.current ? drawerWidth : 0;
      let finalOffset = side === "left" ? baseOffset + dx : baseOffset - dx;
      finalOffset = Math.max(0, Math.min(drawerWidth, finalOffset));

      const velocity = Math.abs(dx) / Math.max(elapsed, 1);
      let shouldOpen: boolean;

      if (velocity > VELOCITY_THRESHOLD) {
        shouldOpen = side === "left" ? dx > 0 : dx < 0;
      } else {
        shouldOpen = finalOffset > drawerWidth * SNAP_THRESHOLD;
      }

      if (shouldOpen && !isOpenRef.current) {
        onOpenRef.current();
      } else if (!shouldOpen && isOpenRef.current) {
        onCloseRef.current();
      }

      setIsDragging(false);
      setDragOffset(0);
      tracking = false;
      startTime = 0;
      committed = null;
      activeSide = null;
    }

    el.addEventListener("touchstart", handleTouchStart, { passive: false });
    el.addEventListener("touchmove", handleTouchMove, { passive: false });
    el.addEventListener("touchend", handleTouchEnd, { passive: true });
    el.addEventListener("touchcancel", handleTouchEnd, { passive: true });

    return () => {
      el.removeEventListener("touchstart", handleTouchStart);
      el.removeEventListener("touchmove", handleTouchMove);
      el.removeEventListener("touchend", handleTouchEnd);
      el.removeEventListener("touchcancel", handleTouchEnd);
      if (activeSide === side) activeSide = null;
    };
  }, [containerRef, enabled, side, drawerWidth]);

  const backdropOpacity = isDragging ? dragOffset / drawerWidth : 0;

  return { dragOffset, isDragging, backdropOpacity };
}
