import type { MatchState, MatchPlayer, TerrainState } from "../api/client";

export interface MatchStartEvent {
  players: MatchPlayer[];
  terrain: TerrainState;
  wind: number;
  gravity: number;
  firstPlayerId: string;
}

export interface MatchLaunchState {
  matchId: string;
  code: string;
  hostPlayerId: string;
  status: MatchState["status"];
  maxPlayers: number;
  maxMovementPerTurn: number;
  movementRemaining: number;
  isResolvingTurn: boolean;
  players: MatchPlayer[];
  terrain: TerrainState;
  wind: number;
  gravity: number;
  firstPlayerId: string;
  currentTurnPlayerId: string | null;
  turnNumber: number;
}

const storageKey = (matchId: string) => `elementalists.match.${matchId}`;

export function createMatchLaunchState(
  match: MatchState,
  startEvent: MatchStartEvent,
): MatchLaunchState {
  return {
    matchId: match.id,
    code: match.code,
    hostPlayerId: match.hostPlayerId,
    status: match.status,
    maxPlayers: match.maxPlayers,
    maxMovementPerTurn: match.maxMovementPerTurn,
    movementRemaining: match.movementRemaining,
    isResolvingTurn: match.isResolvingTurn,
    players: startEvent.players,
    terrain: startEvent.terrain,
    wind: startEvent.wind,
    gravity: startEvent.gravity,
    firstPlayerId: startEvent.firstPlayerId,
    currentTurnPlayerId: match.currentTurnPlayerId ?? startEvent.firstPlayerId,
    turnNumber: match.turnNumber,
  };
}

export function saveMatchLaunchState(state: MatchLaunchState) {
  sessionStorage.setItem(storageKey(state.matchId), JSON.stringify(state));
}

export function readMatchLaunchState(matchId: string): MatchLaunchState | null {
  const rawValue = sessionStorage.getItem(storageKey(matchId));
  if (!rawValue) {
    return null;
  }

  try {
    const parsed = JSON.parse(rawValue) as MatchLaunchState;
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      typeof parsed.matchId !== "string" ||
      typeof parsed.maxMovementPerTurn !== "number" ||
      typeof parsed.movementRemaining !== "number" ||
      typeof parsed.isResolvingTurn !== "boolean" ||
      typeof parsed.terrain !== "object" ||
      parsed.terrain === null ||
      !Array.isArray(parsed.terrain.samples)
    ) {
      sessionStorage.removeItem(storageKey(matchId));
      return null;
    }

    return parsed;
  } catch {
    sessionStorage.removeItem(storageKey(matchId));
    return null;
  }
}
