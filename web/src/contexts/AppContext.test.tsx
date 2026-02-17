import { renderHook, render, screen, act } from "@testing-library/react";
import { useState } from "react";
import { AppProvider, useApp } from "./AppContext";
import type { AppContextValue } from "./AppContext";

function makeValue(overrides: Partial<AppContextValue> = {}): AppContextValue {
  return {
    user: { id: "u1", username: "alice", avatarUrl: "", createdAt: "" },
    currentRoomId: null,
    onSelectRoom: vi.fn(),
    onOpenSettings: vi.fn(),
    onLeaveVoice: vi.fn(),
    hasUnread: () => false,
    getMentionCount: () => 0,
    onSendMessage: vi.fn(),
    conversations: [],
    serverName: "Test Server",
    onOpenServerSettings: vi.fn(),
    onLogout: vi.fn(),
    onUserUpdate: vi.fn(),
    onAddServer: vi.fn(),
    roles: [],
    permissions: {
      manageChannels: false,
      manageServerSettings: false,
      manageRoles: false,
      manageMessages: false,
      isSuperAdmin: false,
    },
    onOpenRolesSettings: vi.fn(),
    ...overrides,
  };
}

describe("AppContext", () => {
  it("useApp throws when used outside provider", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderHook(() => useApp())).toThrow(
      "useApp must be used within AppProvider",
    );
    spy.mockRestore();
  });

  it("useApp returns the provided value", () => {
    const value = makeValue({ serverName: "My Server" });
    const { result } = renderHook(() => useApp(), {
      wrapper: ({ children }) => (
        <AppProvider value={value}>{children}</AppProvider>
      ),
    });
    expect(result.current.serverName).toBe("My Server");
    expect(result.current.user.username).toBe("alice");
  });

  it("consumers re-render when context value changes", () => {
    function Wrapper({ children }: { children: React.ReactNode }) {
      const [name, setName] = useState("Server A");
      return (
        <AppProvider value={makeValue({ serverName: name })}>
          {children}
          <button onClick={() => setName("Server B")}>change</button>
        </AppProvider>
      );
    }

    function Consumer() {
      const { serverName } = useApp();
      return <span data-testid="name">{serverName}</span>;
    }

    render(
      <Wrapper>
        <Consumer />
      </Wrapper>,
    );

    expect(screen.getByTestId("name").textContent).toBe("Server A");

    act(() => {
      screen.getByText("change").click();
    });

    expect(screen.getByTestId("name").textContent).toBe("Server B");
  });
});
