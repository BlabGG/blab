import type { Room, TokenResponse, Participant } from "../types";

const API_BASE = "/api";

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`API error ${res.status}: ${body}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export function listRooms(): Promise<Room[]> {
  return request<Room[]>("/rooms");
}

export function createRoom(name: string): Promise<Room> {
  return request<Room>("/rooms", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

export function getRoom(roomID: string): Promise<Room> {
  return request<Room>(`/rooms/${roomID}`);
}

export function deleteRoom(roomID: string): Promise<void> {
  return request<void>(`/rooms/${roomID}`, { method: "DELETE" });
}

export function listParticipants(roomID: string): Promise<Participant[]> {
  return request<Participant[]>(`/rooms/${roomID}/participants`);
}

export function getToken(
  roomName: string,
  identity: string
): Promise<TokenResponse> {
  return request<TokenResponse>("/token", {
    method: "POST",
    body: JSON.stringify({ roomName, identity }),
  });
}
