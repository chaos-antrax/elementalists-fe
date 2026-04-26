import { io, type Socket } from "socket.io-client";
import {
  API_BASE_URL,
  type MatchState,
  type MatchPlayer,
  type TerrainState,
  type TurnImpact,
  type TerrainPoint,
} from "../api/client";

export interface MatchStartPayload {
  players: MatchPlayer[];
  terrain: TerrainState;
  gravity: number;
  firstPlayerId: string;
}

export interface SocketErrorPayload {
  message: string;
}

export interface SpellAnnouncementPayload {
  playerId: string;
  spell: string;
  username: string;
}

export interface TurnResultPayload {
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
}

export interface MatchEndPayload {
  winnerId: string | null;
  stats: {
    playerId: string;
    health: number;
    isAlive: boolean;
  }[];
}

const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL?.replace(/\/$/, "") ?? API_BASE_URL;

export function createAuthenticatedSocket(token: string): Socket {
  return io(SOCKET_URL, {
    autoConnect: false,
    auth: {
      token,
    },
    transports: ["websocket"],
  });
}

export type { MatchState };
