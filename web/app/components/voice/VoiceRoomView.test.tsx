import { render, screen } from "@testing-library/react";
import type { Room } from "../../types";
import { useVoiceStore } from "../../stores/voiceStore";
import { VoiceSessionActiveContext } from "./VoiceSessionContext";
import VoiceRoomView from "./VoiceRoomView";

vi.mock("./ParticipantList", () => ({
  default: () => <div data-testid="participant-list" />,
}));

vi.mock("./ControlBar", () => ({
  default: () => <button type="button">Leave voice</button>,
}));

const room: Room = {
  id: "voice-1",
  name: "Voice",
  type: "voice",
  position: 0,
  createdAt: "",
};

function setVoiceState(overrides: Partial<ReturnType<typeof useVoiceStore.getState>>) {
  useVoiceStore.setState({
    voiceRoom: null,
    token: null,
    wsUrl: null,
    connecting: false,
    error: "",
    ...overrides,
  });
}

describe("VoiceRoomView", () => {
  beforeEach(() => {
    setVoiceState({});
  });

  it("waits for the LiveKit context before mounting voice controls", () => {
    setVoiceState({ voiceRoom: room, token: "token", wsUrl: "wss://voice.blab.test" });

    render(<VoiceRoomView room={room} onLeave={vi.fn()} />);

    expect(screen.getByText("Connecting to voice...")).toBeInTheDocument();
    expect(screen.queryByTestId("participant-list")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Leave voice" })).not.toBeInTheDocument();
  });

  it("renders participants and controls once the active voice context is available", () => {
    setVoiceState({ voiceRoom: room, token: "token", wsUrl: "wss://voice.blab.test" });

    render(
      <VoiceSessionActiveContext.Provider value>
        <VoiceRoomView room={room} onLeave={vi.fn()} />
      </VoiceSessionActiveContext.Provider>,
    );

    expect(screen.queryByText("Connecting to voice...")).not.toBeInTheDocument();
    expect(screen.getByTestId("participant-list")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Leave voice" })).toBeInTheDocument();
  });

  it("keeps waiting when the active voice session belongs to another room", () => {
    setVoiceState({
      voiceRoom: { ...room, id: "other-voice-room" },
      token: "token",
      wsUrl: "wss://voice.blab.test",
    });

    render(
      <VoiceSessionActiveContext.Provider value>
        <VoiceRoomView room={room} onLeave={vi.fn()} />
      </VoiceSessionActiveContext.Provider>,
    );

    expect(screen.getByText("Connecting to voice...")).toBeInTheDocument();
    expect(screen.queryByTestId("participant-list")).not.toBeInTheDocument();
  });
});
