import { create } from "zustand";

interface UIState {
  isMobile: boolean;
  sidebarOpen: boolean;
  leftSidebarWidth: number;
  membersOpen: boolean;
  membersWide: boolean;
  showCreateCategory: boolean;
  showCreateChannel: boolean;
  showAddServer: boolean;
  showAvatarModal: boolean;
  swNeedsRefresh: boolean;
  swUpdateFn: (() => Promise<void>) | null;
}

interface UIActions {
  openSidebar: () => void;
  closeSidebar: () => void;
  toggleSidebar: () => void;
  setLeftSidebarWidth: (width: number) => void;
  openMembers: () => void;
  closeMembers: () => void;
  toggleMembers: () => void;
  setShowCreateCategory: (show: boolean) => void;
  setShowCreateChannel: (show: boolean) => void;
  setShowAddServer: (show: boolean) => void;
  setShowAvatarModal: (show: boolean) => void;
  setSWNeedsRefresh: (updateFn: () => Promise<void>) => void;
  applySWUpdate: () => void;
  handleResize: () => void;
}

export type UIStore = UIState & UIActions;

const MOBILE_BREAKPOINT = 768;
const MEMBERS_BREAKPOINT = 1100;
export const LEFT_SIDEBAR_MIN_WIDTH = 220;
export const LEFT_SIDEBAR_MAX_WIDTH = 420;
export const LEFT_SIDEBAR_DEFAULT_WIDTH = 260;
const LEFT_SIDEBAR_WIDTH_STORAGE_KEY = "blab_left_sidebar_width";

function checkMobile(): boolean {
  return typeof window !== "undefined" ? window.innerWidth < MOBILE_BREAKPOINT : false;
}

function checkWide(): boolean {
  return typeof window !== "undefined" ? window.innerWidth >= MEMBERS_BREAKPOINT : false;
}

function clampLeftSidebarWidth(width: number): number {
  return Math.min(LEFT_SIDEBAR_MAX_WIDTH, Math.max(LEFT_SIDEBAR_MIN_WIDTH, Math.round(width)));
}

function loadLeftSidebarWidth(): number {
  if (typeof window === "undefined") return LEFT_SIDEBAR_DEFAULT_WIDTH;

  try {
    const value = window.localStorage.getItem(LEFT_SIDEBAR_WIDTH_STORAGE_KEY);
    if (value === null) return LEFT_SIDEBAR_DEFAULT_WIDTH;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? clampLeftSidebarWidth(parsed) : LEFT_SIDEBAR_DEFAULT_WIDTH;
  } catch {
    return LEFT_SIDEBAR_DEFAULT_WIDTH;
  }
}

function saveLeftSidebarWidth(width: number) {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(LEFT_SIDEBAR_WIDTH_STORAGE_KEY, String(width));
  } catch {
    // Ignore storage failures; the in-memory preference still applies for this session.
  }
}

export const useUIStore = create<UIStore>()((set, get) => ({
  isMobile: checkMobile(),
  sidebarOpen: false,
  leftSidebarWidth: loadLeftSidebarWidth(),
  membersOpen: checkWide(),
  membersWide: checkWide(),
  showCreateCategory: false,
  showCreateChannel: false,
  showAddServer: false,
  showAvatarModal: false,
  swNeedsRefresh: false,
  swUpdateFn: null,

  openSidebar: () => set({ sidebarOpen: true }),
  closeSidebar: () => set({ sidebarOpen: false }),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  setLeftSidebarWidth: (width) => {
    const nextWidth = clampLeftSidebarWidth(width);
    saveLeftSidebarWidth(nextWidth);
    set({ leftSidebarWidth: nextWidth });
  },
  openMembers: () => set({ membersOpen: true }),
  closeMembers: () => set({ membersOpen: false }),
  toggleMembers: () => set((s) => ({ membersOpen: !s.membersOpen })),
  setShowCreateCategory: (show) => set({ showCreateCategory: show }),
  setShowCreateChannel: (show) => set({ showCreateChannel: show }),
  setShowAddServer: (show) => set({ showAddServer: show }),
  setShowAvatarModal: (show) => set({ showAvatarModal: show }),
  setSWNeedsRefresh: (updateFn) => set({ swNeedsRefresh: true, swUpdateFn: updateFn }),
  applySWUpdate: () => { get().swUpdateFn?.(); },
  handleResize: () =>
    set((s) => {
      const isMobile = checkMobile();
      const membersWide = checkWide();
      return {
        isMobile,
        membersWide,
        membersOpen: membersWide === s.membersWide ? s.membersOpen : membersWide,
      };
    }),
}));

// Global resize listener
if (typeof window !== "undefined") {
  window.addEventListener("resize", () => {
    useUIStore.getState().handleResize();
  });
}
