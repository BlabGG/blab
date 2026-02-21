import { useVoiceUiStore } from "./voiceUiStore";

describe("voiceUiStore", () => {
  beforeEach(() => {
    useVoiceUiStore.setState({ isOutputMuted: false });
  });

  it("starts with output unmuted", () => {
    expect(useVoiceUiStore.getState().isOutputMuted).toBe(false);
  });

  it("toggleOutputMuted flips the state", () => {
    useVoiceUiStore.getState().toggleOutputMuted();
    expect(useVoiceUiStore.getState().isOutputMuted).toBe(true);

    useVoiceUiStore.getState().toggleOutputMuted();
    expect(useVoiceUiStore.getState().isOutputMuted).toBe(false);
  });

  it("setOutputMuted sets the exact value", () => {
    useVoiceUiStore.getState().setOutputMuted(true);
    expect(useVoiceUiStore.getState().isOutputMuted).toBe(true);

    useVoiceUiStore.getState().setOutputMuted(false);
    expect(useVoiceUiStore.getState().isOutputMuted).toBe(false);
  });

  it("setOutputMuted(true) followed by toggle produces false", () => {
    useVoiceUiStore.getState().setOutputMuted(true);
    useVoiceUiStore.getState().toggleOutputMuted();
    expect(useVoiceUiStore.getState().isOutputMuted).toBe(false);
  });
});
