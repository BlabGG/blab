export interface Room {
  id: string;
  name: string;
  createdAt: string;
}

export interface TokenResponse {
  token: string;
  wsUrl: string;
}

export interface Participant {
  identity: string;
  sid: string;
}

export interface User {
  id: string;
  username: string;
  createdAt: string;
}

export interface AuthResponse {
  id: string;
  username: string;
  createdAt: string;
}
