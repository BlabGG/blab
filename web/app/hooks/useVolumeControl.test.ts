import { renderHook, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import type { Room as LKRoom } from "livekit-client";
import { useVolumeControl } from "./useVolumeControl";
import type { ScopedApi } from "../services/api/client";
import type { Room } from "../types";

function makeRoom(overrides: Partial<Room> = {}): Room {
  return {
    id: "voice1",
    name: "Voice",
    type: "voice",
    position: 0,
    createdAt: "2024-01-01T00:00:00Z",
    ...overrides,
  };
}

function makeLiveKitRoom(): LKRoom {
  return {
    on: vi.fn(),
    off: vi.fn(),
  } as unknown as LKRoom;
}

function makeApi() {
  return {
    listVolumePrefs: vi.fn().mockResolvedValue([
      { targetUsername: "alice", volume: 80 },
    ]),
    setVolumePref: vi.fn().mockResolvedValue(undefined),
  } as unknown as ScopedApi;
}

describe("useVolumeControl", () => {
  it("loads volume prefs only after joining a voice room", async () => {
    const api = makeApi();
    const lkRoom = makeLiveKitRoom();
    const voiceRoom = makeRoom();
    const initialProps: { activeRoom: Room | null } = { activeRoom: null };

    const { rerender } = renderHook(
      ({ activeRoom }: { activeRoom: Room | null }) =>
        useVolumeControl([], lkRoom, activeRoom, api),
      { initialProps },
    );

    expect(api.listVolumePrefs).not.toHaveBeenCalled();

    rerender({ activeRoom: voiceRoom });

    await waitFor(() => expect(api.listVolumePrefs).toHaveBeenCalledTimes(1));
  });

  it("loads again when rejoining after leaving", async () => {
    const api = makeApi();
    const lkRoom = makeLiveKitRoom();
    const voiceRoom = makeRoom();
    const initialProps: { activeRoom: Room | null } = { activeRoom: voiceRoom };

    const { rerender } = renderHook(
      ({ activeRoom }: { activeRoom: Room | null }) =>
        useVolumeControl([], lkRoom, activeRoom, api),
      { initialProps },
    );

    await waitFor(() => expect(api.listVolumePrefs).toHaveBeenCalledTimes(1));

    rerender({ activeRoom: null });
    rerender({ activeRoom: voiceRoom });

    await waitFor(() => expect(api.listVolumePrefs).toHaveBeenCalledTimes(2));
  });
});
