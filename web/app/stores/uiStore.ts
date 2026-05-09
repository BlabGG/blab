import { create } from "zustand";

interface UIState {
  isMobile: boolean;
  sidebarOpen: boolean;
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

function checkMobile(): boolean {
  return typeof window !== "undefined" ? window.innerWidth < MOBILE_BREAKPOINT : false;
}

function checkWide(): boolean {
  return typeof window !== "undefined" ? window.innerWidth >= MEMBERS_BREAKPOINT : false;
}

export const useUIStore = create<UIStore>()((set, get) => ({
  isMobile: checkMobile(),
  sidebarOpen: false,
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
