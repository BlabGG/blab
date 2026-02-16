import { renderHook, act } from "@testing-library/react";
import { useNavigation } from "./useNavigation";

// Mock dependencies
vi.mock("../api/client", () => ({
  listRooms: vi.fn(),
  getRoom: vi.fn(),
}));

vi.mock("../components/VoiceContext", () => ({
  useVoice: () => ({
    voiceRoom: null,
    joinVoice: vi.fn(),
    leaveVoice: vi.fn(),
  }),
}));

const { listRooms, getRoom } = await import("../api/client");

describe("useNavigation", () => {
  let pushStateSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    pushStateSpy = vi.spyOn(history, "pushState").mockImplementation(() => {});
    vi.spyOn(history, "replaceState").mockImplementation(() => {});
    Object.defineProperty(window, "location", {
      value: { pathname: "/" },
      writable: true,
    });
    vi.mocked(listRooms).mockResolvedValue([
      { id: "r1", name: "general", type: "text", position: 0, createdAt: "" },
    ]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("navigateToRoom pushes correct URL for text room", async () => {
    const { result } = renderHook(() => useNavigation());

    // Wait for mount effect
    await act(async () => {});

    act(() => {
      result.current.navigateToRoom({
        id: "r1",
        name: "general",
        type: "text",
        position: 0,
        createdAt: "",
      });
    });

    expect(pushStateSpy).toHaveBeenCalledWith(null, "", "/channels/general");
  });

  it("navigateToRoom pushes correct URL for DM room", async () => {
    const { result } = renderHook(() => useNavigation());

    await act(async () => {});

    act(() => {
      result.current.navigateToRoom({
        id: "dm1",
        name: "dm-room",
        type: "dm",
        position: 0,
        createdAt: "",
      });
    });

    expect(pushStateSpy).toHaveBeenCalledWith(null, "", "/dm/dm1");
  });

  it("mount syncs with current URL for channels", async () => {
    Object.defineProperty(window, "location", {
      value: { pathname: "/channels/general" },
      writable: true,
    });

    const { result } = renderHook(() => useNavigation());
    await act(async () => {});

    expect(result.current.currentRoom).toEqual(
      expect.objectContaining({ name: "general" }),
    );
  });
});
