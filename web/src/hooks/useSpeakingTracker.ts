import { useState, useEffect } from "react";
import { RoomEvent } from "livekit-client";
import type { Room as LKRoom, Participant as LKParticipant } from "livekit-client";

export function useSpeakingTracker(lkRoom: LKRoom) {
  const [speakingSet, setSpeakingSet] = useState<Set<string>>(new Set());

  useEffect(() => {
    const onSpeakersChanged = (speakers: LKParticipant[]) => {
      setSpeakingSet(new Set(speakers.map((p) => p.identity)));
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        // Re-sync from actual participant state after tab was backgrounded
        setSpeakingSet(new Set(
          lkRoom.activeSpeakers.map((p) => p.identity),
        ));
      } else {
        // Clear when hidden — browser will throttle audio processing
        setSpeakingSet(new Set());
      }
    };
    lkRoom.on(RoomEvent.ActiveSpeakersChanged, onSpeakersChanged);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      lkRoom.off(RoomEvent.ActiveSpeakersChanged, onSpeakersChanged);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [lkRoom]);

  return { speakingSet };
}
