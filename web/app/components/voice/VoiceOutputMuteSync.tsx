import { useEffect, useRef } from "react";
import { useParticipants } from "@livekit/components-react";
import { RemoteParticipant, Track } from "livekit-client";
import { useVoiceUiStore } from "../../stores/voiceUiStore";

type VolumeSnapshot = {
  microphone: number;
  screenShareAudio: number;
};

const DEFAULT_VOLUME = 1;

export default function VoiceOutputMuteSync() {
  const isOutputMuted = useVoiceUiStore((s) => s.isOutputMuted);
  const participants = useParticipants();
  const snapshotsRef = useRef<Map<string, VolumeSnapshot>>(new Map());

  useEffect(() => {
    const remoteParticipants = participants.filter(
      (participant) => participant instanceof RemoteParticipant,
    ) as RemoteParticipant[];

    if (isOutputMuted) {
      for (const participant of remoteParticipants) {
        if (!snapshotsRef.current.has(participant.identity)) {
          snapshotsRef.current.set(participant.identity, {
            microphone:
              participant.getVolume(Track.Source.Microphone) ?? DEFAULT_VOLUME,
            screenShareAudio:
              participant.getVolume(Track.Source.ScreenShareAudio) ??
              DEFAULT_VOLUME,
          });
        }
        participant.setVolume(0, Track.Source.Microphone);
        participant.setVolume(0, Track.Source.ScreenShareAudio);
      }
      return;
    }

    for (const participant of remoteParticipants) {
      const snapshot = snapshotsRef.current.get(participant.identity);
      if (!snapshot) continue;

      participant.setVolume(snapshot.microphone, Track.Source.Microphone);
      participant.setVolume(
        snapshot.screenShareAudio,
        Track.Source.ScreenShareAudio,
      );
      snapshotsRef.current.delete(participant.identity);
    }
  }, [isOutputMuted, participants]);

  return null;
}
