import { Bars3Icon, UsersIcon } from "@heroicons/react/24/outline";
import { useMembersDrawer } from "./MembersDrawerContext";
import { useSidebarDrawer } from "./SidebarDrawerContext";
import { hamburgerBtn, membersBtn, roomHeader } from "../styles/shared";

interface Props {
  children: React.ReactNode;
  showMembersToggle?: boolean;
  style?: React.CSSProperties;
}

export default function RoomHeader({ children, showMembersToggle = false, style }: Props) {
  const { toggle, wide } = useMembersDrawer();
  const { toggleSidebar, isMobile } = useSidebarDrawer();

  return (
    <div style={{ ...styles.header, ...style }}>
      {isMobile && (
        <button onClick={toggleSidebar} style={styles.hamburgerBtn} aria-label="Open sidebar">
          <Bars3Icon style={{ width: 24, height: 24 }} />
        </button>
      )}
      {children}
      {showMembersToggle && !wide && (
        <button onClick={toggle} style={styles.membersBtn} aria-label="Toggle members">
          <UsersIcon style={{ width: 20, height: 20 }} />
        </button>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  header: roomHeader,
  hamburgerBtn,
  membersBtn,
};
