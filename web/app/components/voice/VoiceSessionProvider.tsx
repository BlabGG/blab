import { LiveKitRoom, RoomAudioRenderer, useConnectionState } from "@livekit/components-react";
import { AudioPresets } from "livekit-client";
import "@livekit/components-styles";
import VoiceOutputMuteSync from "./VoiceOutputMuteSync";
import {
  VoiceSessionActiveContext,
  VoiceSessionConnectionStateContext,
} from "./VoiceSessionContext";
import { logError } from "../../utils/logger";

interface Props {
  token: string | null;
  serverUrl: string | null;
  audioQuality?: string;
  onConnected: () => void;
  onDisconnected: () => void;
  children: React.ReactNode;
}

function VoiceSessionStateProvider({
  active,
  children,
}: {
  active: boolean;
  children: React.ReactNode;
}) {
  const connectionState = useConnectionState();

  return (
    <VoiceSessionConnectionStateContext.Provider value={connectionState}>
      <VoiceSessionActiveContext.Provider value={active}>
        {children}
      </VoiceSessionActiveContext.Provider>
    </VoiceSessionConnectionStateContext.Provider>
  );
}

export default function VoiceSessionProvider({
  token,
  serverUrl,
  audioQuality,
  onConnected,
  onDisconnected,
  children,
}: Props) {
  const active = Boolean(token && serverUrl);
  const audioPreset =
    audioQuality === "low"
      ? AudioPresets.speech
      : audioQuality === "high"
        ? AudioPresets.musicHighQuality
        : AudioPresets.music;

  return (
    <LiveKitRoom
      serverUrl={serverUrl ?? undefined}
      token={token ?? undefined}
      connect={active}
      audio
      video={false}
      options={{ webAudioMix: true, publishDefaults: { audioPreset } }}
      style={{ display: "contents" }}
      onConnected={onConnected}
      onDisconnected={onDisconnected}
      onError={(err) => logError("LiveKit.session", err)}
    >
      <RoomAudioRenderer />
      <VoiceOutputMuteSync />
      <VoiceSessionStateProvider active={active}>
        {children}
      </VoiceSessionStateProvider>
    </LiveKitRoom>
  );
}
