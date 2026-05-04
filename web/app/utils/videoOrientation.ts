import type { LocalVideoTrack, Participant, TrackPublication } from "livekit-client";

export const CAMERA_ORIENTATION_ATTRIBUTE = "blab.cameraOrientation";

export type VideoOrientation = "landscape" | "portrait";

export function normalizeVideoOrientation(value: string | undefined): VideoOrientation | null {
  return value === "portrait" || value === "landscape" ? value : null;
}

export function orientationFromDimensions(dimensions: { width?: number; height?: number } | undefined): VideoOrientation | null {
  const width = dimensions?.width ?? 0;
  const height = dimensions?.height ?? 0;
  if (width <= 0 || height <= 0 || width === height) return null;
  return height > width ? "portrait" : "landscape";
}

export function orientationFromViewport(): VideoOrientation {
  if (typeof window === "undefined") return "landscape";
  return window.innerHeight > window.innerWidth ? "portrait" : "landscape";
}

type Dimensions = { width?: number; height?: number };

function dimensionsFromTrack(track: unknown): Dimensions | undefined {
  if (!track || typeof track !== "object" || !("dimensions" in track)) return undefined;
  return (track as { dimensions?: Dimensions }).dimensions;
}

export function cameraOrientationForParticipant(
  participant: Participant,
  publication?: TrackPublication
): VideoOrientation {
  return normalizeVideoOrientation(participant.attributes[CAMERA_ORIENTATION_ATTRIBUTE])
    ?? orientationFromDimensions(publication?.dimensions)
    ?? orientationFromDimensions(dimensionsFromTrack(publication?.videoTrack))
    ?? "landscape";
}

export function localCameraOrientation(track: LocalVideoTrack | undefined): VideoOrientation {
  return orientationFromDimensions(track?.dimensions)
    ?? orientationFromDimensions(track?.getSourceTrackSettings())
    ?? orientationFromViewport();
}
