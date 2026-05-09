import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import RoomHeader from "./RoomHeader";
import { useUIStore } from "../../stores/uiStore";

// Reset the Zustand store between tests
function resetUIStore(overrides: Partial<ReturnType<typeof useUIStore.getState>> = {}) {
  useUIStore.setState({
    isMobile: false,
    sidebarOpen: false,
    membersOpen: false,
    membersWide: false,
    showCreateCategory: false,
    showCreateChannel: false,
    showAddServer: false,
    showAvatarModal: false,
    ...overrides,
  });
}

describe("RoomHeader", () => {
  beforeEach(() => {
    resetUIStore();
  });

  it("renders children content", () => {
    render(
      <RoomHeader>
        <span>general</span>
      </RoomHeader>,
    );
    expect(screen.getByText("general")).toBeInTheDocument();
  });

  it("does not show hamburger button on desktop", () => {
    resetUIStore({ isMobile: false });
    render(
      <RoomHeader>
        <span>general</span>
      </RoomHeader>,
    );
    expect(screen.queryByLabelText("Open sidebar")).not.toBeInTheDocument();
  });

  it("shows hamburger button on mobile", () => {
    resetUIStore({ isMobile: true });
    render(
      <RoomHeader>
        <span>general</span>
      </RoomHeader>,
    );
    expect(screen.getByLabelText("Open sidebar")).toBeInTheDocument();
  });

  it("toggles sidebar when hamburger button is clicked", async () => {
    const user = userEvent.setup();
    resetUIStore({ isMobile: true, sidebarOpen: false });
    render(
      <RoomHeader>
        <span>general</span>
      </RoomHeader>,
    );

    await user.click(screen.getByLabelText("Open sidebar"));
    expect(useUIStore.getState().sidebarOpen).toBe(true);
  });

  it("does not show members toggle when showMembersToggle is false", () => {
    render(
      <RoomHeader>
        <span>general</span>
      </RoomHeader>,
    );
    expect(screen.queryByLabelText("Toggle members")).not.toBeInTheDocument();
  });

  it("shows members toggle when showMembersToggle is true and not wide", () => {
    resetUIStore({ membersWide: false });
    render(
      <RoomHeader showMembersToggle>
        <span>general</span>
      </RoomHeader>,
    );
    expect(screen.getByLabelText("Toggle members")).toBeInTheDocument();
  });

  it("shows members toggle when membersWide is true", () => {
    resetUIStore({ membersWide: true });
    render(
      <RoomHeader showMembersToggle>
        <span>general</span>
      </RoomHeader>,
    );
    expect(screen.getByLabelText("Toggle members")).toBeInTheDocument();
  });

  it("toggles members panel when members button is clicked", async () => {
    const user = userEvent.setup();
    resetUIStore({ membersOpen: false, membersWide: false });
    render(
      <RoomHeader showMembersToggle>
        <span>general</span>
      </RoomHeader>,
    );

    await user.click(screen.getByLabelText("Toggle members"));
    expect(useUIStore.getState().membersOpen).toBe(true);
  });

  it("toggles the persistent members panel when wide", async () => {
    const user = userEvent.setup();
    resetUIStore({ membersOpen: true, membersWide: true });
    render(
      <RoomHeader showMembersToggle>
        <span>general</span>
      </RoomHeader>,
    );

    await user.click(screen.getByLabelText("Toggle members"));
    expect(useUIStore.getState().membersOpen).toBe(false);
  });
});
