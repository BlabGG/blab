import { render, screen } from "@testing-library/react";
import RoomHeader from "./RoomHeader";

vi.mock("./MembersDrawerContext", () => ({
  useMembersDrawer: () => ({
    toggle: vi.fn(),
    wide: false,
    open: false,
    openMembers: vi.fn(),
    closeMembers: vi.fn(),
  }),
}));

vi.mock("./SidebarDrawerContext", () => ({
  useSidebarDrawer: () => ({
    toggleSidebar: vi.fn(),
    isMobile: false,
    sidebarOpen: false,
    openSidebar: vi.fn(),
    closeSidebar: vi.fn(),
  }),
}));

describe("RoomHeader", () => {
  it("renders children content", () => {
    render(
      <RoomHeader>
        <span data-testid="icon">#</span>
        <h2>general</h2>
      </RoomHeader>,
    );

    expect(screen.getByTestId("icon")).toHaveTextContent("#");
    expect(screen.getByText("general")).toBeInTheDocument();
  });

  it("shows members toggle when showMembersToggle is true", () => {
    render(
      <RoomHeader showMembersToggle>
        <h2>general</h2>
      </RoomHeader>,
    );

    expect(screen.getByLabelText("Toggle members")).toBeInTheDocument();
  });

  it("hides members toggle by default", () => {
    render(
      <RoomHeader>
        <h2>general</h2>
      </RoomHeader>,
    );

    expect(screen.queryByLabelText("Toggle members")).not.toBeInTheDocument();
  });

  it("applies style overrides", () => {
    const { container } = render(
      <RoomHeader style={{ gap: 12 }}>
        <h2>settings</h2>
      </RoomHeader>,
    );

    const header = container.firstChild as HTMLElement;
    expect(header.style.gap).toBe("12px");
  });
});
