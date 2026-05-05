import { render, screen } from "@testing-library/react";
import VoiceChannelParticipants from "./VoiceChannelParticipants";
import { useVoiceUiStore } from "../../stores/voiceUiStore";
import { useServerStore } from "../../stores/serverStore";
import type { Participant, Room } from "../../types";

// Mock livekit-client Track enum
vi.mock("livekit-client", () => ({
  Track: { Source: { Microphone: "microphone", Camera: "camera", ScreenShare: "screen_share" } },
}));

const room: Room = {
  id: "room1",
  name: "Voice Room",
  type: "voice",
  position: 0,
  createdAt: "2024-01-01T00:00:00Z",
};

function makeParticipant(overrides: Partial<Participant> = {}): Participant {
  return {
    identity: "alice",
    sid: "PA_alice",
    isMuted: false,
    isCameraOn: false,
    isScreenSharing: false,
    isDeafened: false,
    ...overrides,
  };
}

function renderParticipants(participants: Participant[], overrides: Record<string, unknown> = {}) {
  return render(
    <VoiceChannelParticipants
      participants={participants}
      room={room}
      isConnectedRoom={false}
      localIdentity={undefined}
      speakingSet={new Set()}
      usersByName={new Map()}
      lkParticipants={[]}
      onParticipantClick={vi.fn()}
      {...overrides}
    />,
  );
}

describe("VoiceChannelParticipants", () => {
  beforeEach(() => {
    useVoiceUiStore.setState({ isOutputMuted: false });
    useServerStore.setState({ voiceParticipants: new Map() });
  });

  it("renders participant name", () => {
    renderParticipants([makeParticipant({ identity: "bob", sid: "PA_bob" })]);
    expect(screen.getByText("bob")).toBeInTheDocument();
  });

  it("shows mic muted icon when isMuted is true", () => {
    renderParticipants([makeParticipant({ isMuted: true })]);
    // MicrophoneIcon is rendered — check by accessible role or presence
    const icons = screen.getByText("alice").closest("button")!.querySelectorAll("svg");
    expect(icons.length).toBeGreaterThanOrEqual(1);
  });

  it("shows deafened icon when isDeafened is true (non-connected room)", () => {
    renderParticipants([makeParticipant({ isDeafened: true })]);
    const button = screen.getByText("alice").closest("button")!;
    const icons = button.querySelectorAll("svg");
    // Should have the SpeakerXMarkIcon for deafened
    expect(icons.length).toBeGreaterThanOrEqual(1);
  });

  it("shows both mic and deafened icons when both are true", () => {
    renderParticipants([makeParticipant({ isMuted: true, isDeafened: true })]);
    const button = screen.getByText("alice").closest("button")!;
    const icons = button.querySelectorAll("svg");
    // Should have MicrophoneIcon + SpeakerXMarkIcon = at least 2 icons
    expect(icons.length).toBeGreaterThanOrEqual(2);
  });

  it("shows no status icons when neither muted nor deafened", () => {
    renderParticipants([makeParticipant({ isMuted: false, isDeafened: false })]);
    const button = screen.getByText("alice").closest("button")!;
    // Icons are direct SVG children of a div sibling to the name span
    // Avatar also renders a div, so count only top-level SVGs in the button
    const svgs = button.querySelectorAll(":scope > div > svg");
    expect(svgs.length).toBe(0);
  });

  it("returns null when participants list is empty", () => {
    const { container } = renderParticipants([]);
    expect(container.innerHTML).toBe("");
  });

  it("does not render participants without an identity", () => {
    const { container } = renderParticipants([makeParticipant({ identity: "", sid: "" })]);
    expect(container.innerHTML).toBe("");
  });

  it("renders multiple participants with different states", () => {
    renderParticipants([
      makeParticipant({ identity: "alice", sid: "PA_alice", isMuted: true, isDeafened: false }),
      makeParticipant({ identity: "bob", sid: "PA_bob", isMuted: false, isDeafened: true }),
      makeParticipant({ identity: "carol", sid: "PA_carol", isMuted: true, isDeafened: true }),
    ]);

    expect(screen.getByText("alice")).toBeInTheDocument();
    expect(screen.getByText("bob")).toBeInTheDocument();
    expect(screen.getByText("carol")).toBeInTheDocument();

    // Count status icon SVGs for each participant
    // The icons container is a direct child div of the button that contains SVGs
    function countStatusIcons(name: string): number {
      const btn = screen.getByText(name).closest("button")!;
      // Get all SVGs that are inside the icons div (not the avatar div)
      // The icons div is the last direct child div of the button
      const children = Array.from(btn.children);
      const iconsDiv = children[children.length - 1] as HTMLElement;
      return iconsDiv.querySelectorAll("svg").length;
    }

    // alice: muted only (1 icon), bob: deafened only (1 icon), carol: both (2 icons)
    expect(countStatusIcons("alice")).toBe(1);
    expect(countStatusIcons("bob")).toBe(1);
    expect(countStatusIcons("carol")).toBe(2);
  });
});
