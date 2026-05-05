import { LiveKitRoom, RoomAudioRenderer } from "@livekit/components-react";
import { AudioPresets } from "livekit-client";
import "@livekit/components-styles";
import VoiceOutputMuteSync from "./VoiceOutputMuteSync";
import { VoiceSessionActiveContext } from "./VoiceSessionContext";

interface Props {
  token: string;
  serverUrl: string;
  audioQuality?: string;
  onDisconnected: () => void;
  children: React.ReactNode;
}

export default function VoiceSessionProvider({
  token,
  serverUrl,
  audioQuality,
  onDisconnected,
  children,
}: Props) {
  const audioPreset =
    audioQuality === "low"
      ? AudioPresets.speech
      : audioQuality === "high"
        ? AudioPresets.musicHighQuality
        : AudioPresets.music;

  return (
    <LiveKitRoom
      serverUrl={serverUrl}
      token={token}
      connect
      audio
      video={false}
      options={{ webAudioMix: true, publishDefaults: { audioPreset } }}
      style={{ display: "contents" }}
      onDisconnected={onDisconnected}
      onError={(err) => console.error("[LiveKit] error:", err)}
    >
      <RoomAudioRenderer />
      <VoiceOutputMuteSync />
      <VoiceSessionActiveContext.Provider value>
        {children}
      </VoiceSessionActiveContext.Provider>
    </LiveKitRoom>
  );
}
