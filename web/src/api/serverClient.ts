import type { User } from "../types";

export interface LoginResponse {
  user: User;
  token: string;
}

export class ServerApiClient {
  private serverUrl: string;
  private token: string;

  constructor(serverUrl: string, token: string) {
    // Strip trailing slash
    this.serverUrl = serverUrl.replace(/\/+$/, "");
    this.token = token;
  }

  getServerUrl(): string {
    return this.serverUrl;
  }

  getToken(): string {
    return this.token;
  }

  resolveUrl(path: string): string {
    if (path.startsWith("/")) {
      return this.serverUrl + path;
    }
    return path;
  }

  async request<T>(path: string, options?: RequestInit): Promise<T> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${this.token}`,
    };
    // Merge any extra headers from options, but don't set Content-Type for FormData
    if (options?.body instanceof FormData) {
      delete headers["Content-Type"];
    }

    const res = await fetch(`${this.serverUrl}/api${path}`, {
      ...options,
      headers: {
        ...headers,
        ...(options?.headers as Record<string, string>),
      },
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`API error ${res.status}: ${body}`);
    }
    if (res.status === 204) return undefined as T;
    return res.json();
  }

  connectEventsWS(): WebSocket {
    const url = new URL(this.serverUrl);
    const proto = url.protocol === "https:" ? "wss:" : "ws:";
    return new WebSocket(`${proto}//${url.host}/api/events?token=${encodeURIComponent(this.token)}`);
  }

  connectRoomWS(roomId: string): WebSocket {
    const url = new URL(this.serverUrl);
    const proto = url.protocol === "https:" ? "wss:" : "ws:";
    return new WebSocket(`${proto}//${url.host}/api/rooms/${roomId}/ws?token=${encodeURIComponent(this.token)}`);
  }

  async uploadAvatar(file: File): Promise<User> {
    const form = new FormData();
    form.append("avatar", file);
    const res = await fetch(`${this.serverUrl}/api/avatar`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}` },
      body: form,
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`API error ${res.status}: ${body}`);
    }
    return res.json();
  }

  // Static helpers for pre-auth calls (no token needed)

  static async probeServer(url: string): Promise<{ name: string }> {
    const base = url.replace(/\/+$/, "");
    const res = await fetch(`${base}/api/server-info`);
    if (!res.ok) {
      throw new Error(`Server unreachable (${res.status})`);
    }
    return res.json();
  }

  static async loginToServer(
    url: string,
    username: string,
    password: string,
    rememberMe: boolean
  ): Promise<LoginResponse> {
    const base = url.replace(/\/+$/, "");
    const res = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ username, password, rememberMe }),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`API error ${res.status}: ${body}`);
    }
    return res.json();
  }

  static async signupToServer(
    url: string,
    username: string,
    password: string,
    rememberMe: boolean
  ): Promise<LoginResponse> {
    const base = url.replace(/\/+$/, "");
    const res = await fetch(`${base}/api/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ username, password, rememberMe }),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`API error ${res.status}: ${body}`);
    }
    return res.json();
  }
}
