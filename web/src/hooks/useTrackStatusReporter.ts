import { useEffect, useRef, useCallback } from "react";
import { RoomEvent, Track } from "livekit-client";
import type { Room as LKRoom, TrackPublication, Participant, RemoteTrackPublication, LocalTrackPublication, RemoteParticipant, LocalParticipant } from "livekit-client";
import type { Room } from "../types";
import { reportTrackStatus } from "../api/client";
import { logError } from "../utils/logger";

function getParticipantTrackStatus(participant: RemoteParticipant | LocalParticipant) {
  const micPub = participant.getTrackPublication(Track.Source.Microphone);
  const cameraPub = participant.getTrackPublication(Track.Source.Camera);
  const screenPub = participant.getTrackPublication(Track.Source.ScreenShare);

  return {
    identity: participant.identity,
    isMuted: !micPub || micPub.isMuted,
    isCameraOn: !!cameraPub && !cameraPub.isMuted,
    isScreenSharing: !!screenPub && !screenPub.isMuted,
  };
}

export function useTrackStatusReporter(lkRoom: LKRoom, voiceRoom: Room | null) {
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const roomIdRef = useRef<string | null>(null);
  roomIdRef.current = voiceRoom?.id ?? null;

  const reportForParticipant = useCallback((participant: RemoteParticipant | LocalParticipant) => {
    const identity = participant.identity;
    if (!identity || !roomIdRef.current) return;

    const existing = timers.current.get(identity);
    if (existing) clearTimeout(existing);

    timers.current.set(identity, setTimeout(() => {
      timers.current.delete(identity);
      const roomId = roomIdRef.current;
      if (!roomId) return;
      const status = getParticipantTrackStatus(participant);
      reportTrackStatus(roomId, status).catch((e) => logError("TrackStatus.report", e));
    }, 500));
  }, []);

  useEffect(() => {
    if (!voiceRoom) return;

    // Report initial state for all participants
    for (const p of lkRoom.remoteParticipants.values()) {
      reportForParticipant(p);
    }
    reportForParticipant(lkRoom.localParticipant);

    const onTrackMuted = (_pub: TrackPublication, participant: Participant) => {
      reportForParticipant(participant as RemoteParticipant | LocalParticipant);
    };

    const onTrackUnmuted = (_pub: TrackPublication, participant: Participant) => {
      reportForParticipant(participant as RemoteParticipant | LocalParticipant);
    };

    const onTrackPublished = (_pub: RemoteTrackPublication, participant: RemoteParticipant) => {
      reportForParticipant(participant);
    };

    const onTrackUnpublished = (_pub: RemoteTrackPublication, participant: RemoteParticipant) => {
      reportForParticipant(participant);
    };

    const onLocalTrackPublished = (_pub: LocalTrackPublication, participant: LocalParticipant) => {
      reportForParticipant(participant);
    };

    const onLocalTrackUnpublished = (_pub: LocalTrackPublication, participant: LocalParticipant) => {
      reportForParticipant(participant);
    };

    lkRoom.on(RoomEvent.TrackMuted, onTrackMuted);
    lkRoom.on(RoomEvent.TrackUnmuted, onTrackUnmuted);
    lkRoom.on(RoomEvent.TrackPublished, onTrackPublished);
    lkRoom.on(RoomEvent.TrackUnpublished, onTrackUnpublished);
    lkRoom.on(RoomEvent.LocalTrackPublished, onLocalTrackPublished);
    lkRoom.on(RoomEvent.LocalTrackUnpublished, onLocalTrackUnpublished);

    const currentTimers = timers.current;
    return () => {
      lkRoom.off(RoomEvent.TrackMuted, onTrackMuted);
      lkRoom.off(RoomEvent.TrackUnmuted, onTrackUnmuted);
      lkRoom.off(RoomEvent.TrackPublished, onTrackPublished);
      lkRoom.off(RoomEvent.TrackUnpublished, onTrackUnpublished);
      lkRoom.off(RoomEvent.LocalTrackPublished, onLocalTrackPublished);
      lkRoom.off(RoomEvent.LocalTrackUnpublished, onLocalTrackUnpublished);

      for (const timer of currentTimers.values()) {
        clearTimeout(timer);
      }
      currentTimers.clear();
    };
  }, [lkRoom, voiceRoom, reportForParticipant]);
}
