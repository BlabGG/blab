import { renderHook, act } from "@testing-library/react";
import { useRoles } from "./useRoles";

vi.mock("../api/client", () => ({
  listRoles: vi.fn(),
}));

vi.mock("../contexts/GlobalEventsContext", () => {
  const listeners = new Map<string, Set<(payload: unknown) => void>>();
  return {
    useGlobalEvents: () => ({
      addListener: (type: string, handler: (payload: unknown) => void) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(handler);
        return () => listeners.get(type)?.delete(handler);
      },
      reconnectCount: 0,
    }),
    __listeners: listeners,
  };
});

const { listRoles } = await import("../api/client");
const { __listeners: listeners } = await import("../contexts/GlobalEventsContext") as unknown as { __listeners: Map<string, Set<(p: unknown) => void>> };

function emit(type: string, payload: unknown) {
  listeners.get(type)?.forEach((h) => h(payload));
}

describe("useRoles", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listeners.clear();
    vi.mocked(listRoles).mockResolvedValue([]);
  });

  it("fetches roles on mount", async () => {
    const roles = [
      { id: "r1", name: "Admin", color: "#ff0000", icon: "⭐", position: 0, displaySeparately: true, mentionable: false, isSystem: true, isEveryone: false, permissions: { manageChannels: true, manageServerSettings: true, manageRoles: true, manageMessages: true }, createdAt: "" },
    ];
    vi.mocked(listRoles).mockResolvedValue(roles);

    const { result } = renderHook(() => useRoles());
    await act(async () => {});

    expect(listRoles).toHaveBeenCalled();
    expect(result.current.roles).toEqual(roles);
  });

  it("handles role_created event", async () => {
    vi.mocked(listRoles).mockResolvedValue([]);
    const { result } = renderHook(() => useRoles());
    await act(async () => {});

    const newRole = { id: "r2", name: "Mod", color: "#00ff00", icon: "", position: 1, displaySeparately: false, mentionable: true, isSystem: false, isEveryone: false, permissions: { manageChannels: false, manageServerSettings: false, manageRoles: false, manageMessages: true }, createdAt: "" };

    act(() => emit("role_created", newRole));

    expect(result.current.roles).toHaveLength(1);
    expect(result.current.roles[0].name).toBe("Mod");
  });

  it("handles role_updated event", async () => {
    const existing = { id: "r1", name: "Admin", color: "#ff0000", icon: "", position: 0, displaySeparately: false, mentionable: false, isSystem: false, isEveryone: false, permissions: { manageChannels: true, manageServerSettings: true, manageRoles: true, manageMessages: true }, createdAt: "" };
    vi.mocked(listRoles).mockResolvedValue([existing]);

    const { result } = renderHook(() => useRoles());
    await act(async () => {});

    const updated = { ...existing, name: "Super Admin", color: "#0000ff" };
    act(() => emit("role_updated", updated));

    expect(result.current.roles[0].name).toBe("Super Admin");
    expect(result.current.roles[0].color).toBe("#0000ff");
  });

  it("handles role_deleted event", async () => {
    const roles = [
      { id: "r1", name: "Admin", color: "", icon: "", position: 0, displaySeparately: false, mentionable: false, isSystem: false, isEveryone: false, permissions: { manageChannels: true, manageServerSettings: true, manageRoles: true, manageMessages: true }, createdAt: "" },
      { id: "r2", name: "Mod", color: "", icon: "", position: 1, displaySeparately: false, mentionable: false, isSystem: false, isEveryone: false, permissions: { manageChannels: false, manageServerSettings: false, manageRoles: false, manageMessages: false }, createdAt: "" },
    ];
    vi.mocked(listRoles).mockResolvedValue(roles);

    const { result } = renderHook(() => useRoles());
    await act(async () => {});

    act(() => emit("role_deleted", { roleId: "r1" }));

    expect(result.current.roles).toHaveLength(1);
    expect(result.current.roles[0].id).toBe("r2");
  });

  it("handles roles_reordered event", async () => {
    const roles = [
      { id: "r1", name: "A", color: "", icon: "", position: 0, displaySeparately: false, mentionable: false, isSystem: false, isEveryone: false, permissions: { manageChannels: false, manageServerSettings: false, manageRoles: false, manageMessages: false }, createdAt: "" },
      { id: "r2", name: "B", color: "", icon: "", position: 1, displaySeparately: false, mentionable: false, isSystem: false, isEveryone: false, permissions: { manageChannels: false, manageServerSettings: false, manageRoles: false, manageMessages: false }, createdAt: "" },
    ];
    vi.mocked(listRoles).mockResolvedValue(roles);

    const { result } = renderHook(() => useRoles());
    await act(async () => {});

    act(() => emit("roles_reordered", { roleIds: ["r2", "r1"] }));

    expect(result.current.roles[0].id).toBe("r2");
    expect(result.current.roles[0].position).toBe(0);
    expect(result.current.roles[1].id).toBe("r1");
    expect(result.current.roles[1].position).toBe(1);
  });

  it("does not add duplicate role on role_created", async () => {
    const existing = { id: "r1", name: "Admin", color: "", icon: "", position: 0, displaySeparately: false, mentionable: false, isSystem: false, isEveryone: false, permissions: { manageChannels: false, manageServerSettings: false, manageRoles: false, manageMessages: false }, createdAt: "" };
    vi.mocked(listRoles).mockResolvedValue([existing]);

    const { result } = renderHook(() => useRoles());
    await act(async () => {});

    act(() => emit("role_created", existing));

    expect(result.current.roles).toHaveLength(1);
  });

  it("returns null-safe when listRoles returns null", async () => {
    vi.mocked(listRoles).mockResolvedValue(null as unknown as never[]);

    const { result } = renderHook(() => useRoles());
    await act(async () => {});

    expect(result.current.roles).toEqual([]);
  });
});
