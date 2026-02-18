import { Bars3Icon, UsersIcon } from "@heroicons/react/24/outline";
import { useUIStore } from "../../stores/uiStore";
import { hamburgerBtn, membersBtn, roomHeader } from "../../styles/shared";

interface Props {
  children: React.ReactNode;
  showMembersToggle?: boolean;
  style?: React.CSSProperties;
}

export default function RoomHeader({ children, showMembersToggle = false, style }: Props) {
  const isMobile = useUIStore((s) => s.isMobile);
  const membersWide = useUIStore((s) => s.membersWide);
  const membersOpen = useUIStore((s) => s.membersOpen);
  const toggleSidebar = () => useUIStore.getState().sidebarOpen ? useUIStore.setState({ sidebarOpen: false }) : useUIStore.setState({ sidebarOpen: true });
  const toggleMembers = () => useUIStore.setState({ membersOpen: !membersOpen });

  return (
    <div style={{ ...styles.header, ...style }}>
      {isMobile && (
        <button onClick={toggleSidebar} style={styles.hamburgerBtn} aria-label="Open sidebar">
          <Bars3Icon style={{ width: 24, height: 24 }} />
        </button>
      )}
      {children}
      {showMembersToggle && !membersWide && (
        <button onClick={toggleMembers} style={styles.membersBtn} aria-label="Toggle members">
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
