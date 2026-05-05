import { render, screen } from "@testing-library/react";
import ParticipantList from "./ParticipantList";
import { useServerStore } from "../../stores/serverStore";

const liveKitState = vi.hoisted(() => ({
  participants: [] as Array<{ identity: string; sid: string; isSpeaking: boolean }>,
  tracks: [] as Array<{
    participant: { identity: string; sid: string; isSpeaking: boolean };
    publication: { trackSid: string; isMuted: boolean; track?: unknown };
    source: string;
  }>,
  room: {
    on: vi.fn(),
    off: vi.fn(),
  },
}));

vi.mock("livekit-client", () => ({
  RoomEvent: {
    ParticipantAttributesChanged: "participantAttributesChanged",
    TrackSubscribed: "trackSubscribed",
  },
  Track: {
    Source: {
      Camera: "camera",
      ScreenShare: "screen_share",
    },
  },
}));

vi.mock("@livekit/components-react", () => ({
  useParticipants: () => liveKitState.participants,
  useRoomContext: () => liveKitState.room,
  useTracks: () => liveKitState.tracks,
  VideoTrack: ({ trackRef }: { trackRef: { publication: { trackSid: string } } }) => (
    <div data-testid={`video-track-${trackRef.publication.trackSid}`} />
  ),
}));

vi.mock("../../utils/videoOrientation", () => ({
  cameraOrientationForParticipant: () => "landscape",
}));

vi.mock("./ParticipantTile", () => ({
  default: ({ participant }: { participant: { identity: string } }) => (
    <div data-testid={`participant-tile-${participant.identity}`}>{participant.identity}</div>
  ),
}));

function participant(identity: string) {
  return { identity, sid: `PA_${identity}`, isSpeaking: false };
}

function trackRef({
  participant: trackParticipant,
  source,
  isMuted = false,
  hasTrack = true,
}: {
  participant: ReturnType<typeof participant>;
  source: "camera" | "screen_share";
  isMuted?: boolean;
  hasTrack?: boolean;
}) {
  return {
    participant: trackParticipant,
    publication: {
      trackSid: `${trackParticipant.sid}_${source}`,
      isMuted,
      track: hasTrack ? {} : undefined,
    },
    source,
  };
}

describe("ParticipantList", () => {
  beforeEach(() => {
    liveKitState.participants = [];
    liveKitState.tracks = [];
    liveKitState.room.on.mockClear();
    liveKitState.room.off.mockClear();
    useServerStore.setState({ users: [] });
  });

  it("places participants with active video tracks in the video section", () => {
    const alice = participant("alice");
    const bob = participant("bob");
    liveKitState.participants = [alice, bob];
    liveKitState.tracks = [trackRef({ participant: alice, source: "camera" })];

    render(<ParticipantList />);

    expect(screen.getByText("Video — 1")).toBeInTheDocument();
    expect(screen.getByTestId("video-track-PA_alice_camera")).toBeInTheDocument();
    expect(screen.getByText("Audio Only — 1")).toBeInTheDocument();
    expect(screen.getByTestId("participant-tile-bob")).toBeInTheDocument();
    expect(screen.queryByTestId("participant-tile-alice")).not.toBeInTheDocument();
  });

  it("returns a participant to audio-only when their video publication is muted", () => {
    const alice = participant("alice");
    const bob = participant("bob");
    liveKitState.participants = [alice, bob];
    liveKitState.tracks = [
      trackRef({ participant: alice, source: "camera", isMuted: true, hasTrack: false }),
    ];

    render(<ParticipantList />);

    expect(screen.queryByText(/Video/)).not.toBeInTheDocument();
    expect(screen.getByText("In Room — 2")).toBeInTheDocument();
    expect(screen.getByTestId("participant-tile-alice")).toBeInTheDocument();
    expect(screen.getByTestId("participant-tile-bob")).toBeInTheDocument();
  });

  it("does not render the pre-connect local participant before LiveKit has an identity", () => {
    liveKitState.participants = [participant("")];

    render(<ParticipantList />);

    expect(screen.queryByText(/In Room/)).not.toBeInTheDocument();
    expect(screen.queryByTestId("participant-tile-")).not.toBeInTheDocument();
  });

  it("keeps muted video publications out of the video section while other video remains active", () => {
    const alice = participant("alice");
    const bob = participant("bob");
    liveKitState.participants = [alice, bob];
    liveKitState.tracks = [
      trackRef({ participant: alice, source: "screen_share", isMuted: true, hasTrack: false }),
      trackRef({ participant: bob, source: "camera" }),
    ];

    render(<ParticipantList />);

    expect(screen.getByText("Video — 1")).toBeInTheDocument();
    expect(screen.getByText("Audio Only — 1")).toBeInTheDocument();
    expect(screen.getByTestId("participant-tile-alice")).toBeInTheDocument();
    expect(screen.queryByTestId("video-track-PA_alice_screen_share")).not.toBeInTheDocument();
  });
});
