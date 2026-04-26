export interface PlayerProfile {
  id: string;
  username: string;
  wizardClass?: string;
  xp?: number;
  wins?: number;
  losses?: number;
  createdAt?: string;
}

export interface MatchPlayer {
  slot: number;
  id: string;
  username: string;
  health: number;
  positionX: number;
  positionY: number;
  isAlive: boolean;
  isConnected: boolean;
  shield: {
    isActive: boolean;
    positionX: number;
    positionY: number;
    width: number;
    height: number;
    rotationDeg: number;
    variation: number;
  };
}

export interface TerrainPoint {
  x: number;
  y: number;
}

export interface TerrainState {
  seed: string;
  width: number;
  height: number;
  samples: TerrainPoint[];
}

export interface TurnImpact {
  playerId: string;
  damage: number;
  remainingHealth: number;
  eliminated: boolean;
  blocked?: boolean;
}

export interface MatchState {
  id: string;
  code: string;
  hostPlayerId: string;
  maxPlayers: number;
  maxMovementPerTurn: number;
  movementRemaining: number;
  isResolvingTurn: boolean;
  status: "waiting" | "active" | "finished";
  terrain: TerrainState;
  gravity: number;
  currentTurnPlayerId: string | null;
  turnNumber: number;
  lastTurn: {
    playerId: string;
    spell: string;
    variation: number;
    angle: number;
    power: number;
    targetX: number;
    targetY: number;
    targetPlayerId: string | null;
    impactX: number;
    impactY: number;
    impactRadius: number;
    damage: number;
    affectedPlayers: TurnImpact[];
    trajectory: TerrainPoint[];
    nextPlayerId: string | null;
    eliminatedPlayerId: string | null;
  } | null;
  players: MatchPlayer[];
}

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, "") ??
  "http://localhost:3000";

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string,
): Promise<T> {
  const headers = new Headers(options.headers);
  const hasBody = options.body !== undefined && options.body !== null;

  if (hasBody && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      payload && typeof payload.error === "string"
        ? payload.error
        : "Request failed";
    throw new Error(message);
  }

  return payload as T;
}

export const api = {
  login(username: string, password: string) {
    return request<{ token: string; player: PlayerProfile }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
  },
  register(username: string, password: string) {
    return request<{ token: string; player: PlayerProfile }>(
      "/api/auth/register",
      {
        method: "POST",
        body: JSON.stringify({ username, password }),
      },
    );
  },
  logout(token?: string) {
    return request<void>(
      "/api/auth/logout",
      {
        method: "POST",
      },
      token,
    );
  },
  getMe(token: string) {
    return request<{ player: PlayerProfile }>("/api/player/me", {}, token);
  },
  createMatch(token: string) {
    return request<{ matchId: string; code: string }>(
      "/api/match/create",
      {
        method: "POST",
      },
      token,
    );
  },
  joinMatch(token: string, code: string) {
    return request<{ matchId: string; code: string }>(
      `/api/match/join/${encodeURIComponent(code)}`,
      {
        method: "POST",
      },
      token,
    );
  },
  getMatch(token: string, matchId: string) {
    return request<{ match: MatchState }>(`/api/match/${matchId}`, {}, token);
  },
};
