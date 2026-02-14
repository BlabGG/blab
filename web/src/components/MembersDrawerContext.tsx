import { createContext, useContext, useState, useEffect, useCallback } from "react";

const RIGHT_SIDEBAR_BREAKPOINT = 960;

interface MembersDrawerState {
  open: boolean;
  openMembers: () => void;
  closeMembers: () => void;
  toggle: () => void;
  wide: boolean;
}

const MembersDrawerContext = createContext<MembersDrawerState>({
  open: false,
  openMembers: () => {},
  closeMembers: () => {},
  toggle: () => {},
  wide: true,
});

export function MembersDrawerProvider({ children }: { children: React.ReactNode }) {
  const [wide, setWide] = useState(() => window.innerWidth >= RIGHT_SIDEBAR_BREAKPOINT);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onResize = () => setWide(window.innerWidth >= RIGHT_SIDEBAR_BREAKPOINT);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Auto-close drawer when screen becomes wide
  useEffect(() => {
    if (wide) setOpen(false);
  }, [wide]);

  const openMembers = useCallback(() => setOpen(true), []);
  const closeMembers = useCallback(() => setOpen(false), []);
  const toggle = useCallback(() => setOpen((prev) => !prev), []);

  return (
    <MembersDrawerContext.Provider value={{ open, openMembers, closeMembers, toggle, wide }}>
      {children}
    </MembersDrawerContext.Provider>
  );
}

export function useMembersDrawer() {
  return useContext(MembersDrawerContext);
}
