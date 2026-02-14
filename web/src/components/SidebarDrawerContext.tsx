import { createContext, useContext, useState, useEffect, useCallback } from "react";

const LEFT_SIDEBAR_BREAKPOINT = 768;

interface SidebarDrawerState {
  sidebarOpen: boolean;
  openSidebar: () => void;
  toggleSidebar: () => void;
  closeSidebar: () => void;
  isMobile: boolean;
}

const SidebarDrawerContext = createContext<SidebarDrawerState>({
  sidebarOpen: false,
  openSidebar: () => {},
  toggleSidebar: () => {},
  closeSidebar: () => {},
  isMobile: false,
});

export function SidebarDrawerProvider({ children }: { children: React.ReactNode }) {
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < LEFT_SIDEBAR_BREAKPOINT);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < LEFT_SIDEBAR_BREAKPOINT);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Auto-close drawer when screen becomes desktop width
  useEffect(() => {
    if (!isMobile) setSidebarOpen(false);
  }, [isMobile]);

  const openSidebar = useCallback(() => setSidebarOpen(true), []);
  const toggleSidebar = useCallback(() => setSidebarOpen((prev) => !prev), []);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  return (
    <SidebarDrawerContext.Provider value={{ sidebarOpen, openSidebar, toggleSidebar, closeSidebar, isMobile }}>
      {children}
    </SidebarDrawerContext.Provider>
  );
}

export function useSidebarDrawer() {
  return useContext(SidebarDrawerContext);
}
