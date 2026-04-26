import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { api, type MatchState } from "../api/client";
import { useAuth } from "../auth/useAuth";
import {
  createMatchLaunchState,
  saveMatchLaunchState,
} from "../game/session";
import {
  createAuthenticatedSocket,
  type SocketErrorPayload,
} from "../socket/client";
import type { Socket } from "socket.io-client";

export default function LobbyRoom() {
  const { matchId } = useParams<{ matchId: string }>();
  const navigate = useNavigate();
  const { session } = useAuth();
  const socketRef = useRef<Socket | null>(null);
  const matchRef = useRef<MatchState | null>(null);
  const [match, setMatch] = useState<MatchState | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [socketState, setSocketState] = useState<
    "connecting" | "connected" | "disconnected"
  >("connecting");
  const [socketMessage, setSocketMessage] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);

  useEffect(() => {
    matchRef.current = match;
  }, [match]);

  useEffect(() => {
    if (!matchId || !session) {
      return;
    }

    let isMounted = true;

    const loadMatch = async (showSpinner = false) => {
      if (showSpinner) {
        setIsLoading(true);
      }

      try {
        const response = await api.getMatch(session.token, matchId);
        if (!isMounted) {
          return;
        }

        setMatch(response.match);
        setError(null);
      } catch (loadError) {
        if (!isMounted) {
          return;
        }

        setError(
          loadError instanceof Error ? loadError.message : "Unable to load room",
        );
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    void loadMatch(true);
    const intervalId = window.setInterval(() => {
      void loadMatch(false);
    }, 3000);

    return () => {
      isMounted = false;
      window.clearInterval(intervalId);
    };
  }, [matchId, session]);

  useEffect(() => {
    if (!matchId || !session) {
      return;
    }

    const socket = createAuthenticatedSocket(session.token);
    socketRef.current = socket;

    socket.on("connect", () => {
      setSocketState("connected");
      setSocketMessage(null);
      socket.emit("match:join", { matchId });
    });

    socket.on("disconnect", () => {
      setSocketState("disconnected");
      setSocketMessage("Live updates paused. Reconnecting...");
      setIsStarting(false);
    });

    socket.on("connect_error", () => {
      setSocketState("disconnected");
      setSocketMessage("Unable to establish realtime lobby connection.");
      setIsStarting(false);
    });

    socket.on("match:sync", (nextMatch: MatchState) => {
      setMatch(nextMatch);
      setError(null);
      setIsLoading(false);
    });

    socket.on("player:disconnected", ({ playerId }: { playerId: string }) => {
      setSocketMessage(`Player ${playerId.slice(0, 6)} disconnected from the room.`);
    });

    socket.on("match:start", (payload) => {
      if (!matchRef.current) {
        return;
      }

      const launchState = createMatchLaunchState(matchRef.current, payload);
      saveMatchLaunchState(launchState);
      setIsStarting(false);
      navigate(`/match/${matchId}`, {
        replace: true,
        state: { launch: launchState },
      });
    });

    socket.on("error", (payload: SocketErrorPayload) => {
      setSocketMessage(payload.message);
      setIsStarting(false);
    });

    socket.connect();

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [matchId, navigate, session]);

  const isHost = useMemo(() => {
    if (!match || !session) {
      return false;
    }

    return match.hostPlayerId === session.player.id;
  }, [match, session]);

  if (!matchId) {
    return <Navigate to="/lobby" replace />;
  }

  const handleCopyCode = async () => {
    if (!match) {
      return;
    }

    await navigator.clipboard.writeText(match.code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  const handleStartMatch = () => {
    if (!matchId || !socketRef.current) {
      return;
    }

    setIsStarting(true);
    setSocketMessage(null);
    socketRef.current.emit("match:start_request", { matchId });
  };

  return (
    <div className="screen page-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Room</p>
          <h1>Lobby {match?.code ?? "..."}</h1>
        </div>
        <div className="topbar-actions">
          <button className="ghost-button" onClick={() => navigate("/lobby")}>
            Back
          </button>
        </div>
      </header>

      {isLoading ? (
        <section className="panel hero-panel">
          <p className="muted-copy">Loading room state...</p>
        </section>
      ) : error ? (
        <section className="panel hero-panel">
          <p className="eyebrow">Room unavailable</p>
          <h2>{error}</h2>
          <p className="muted-copy">
            The match may not exist yet in Redis, or this account is not a
            member of it.
          </p>
          <Link className="secondary-button" to="/lobby">
            Return to lobby list
          </Link>
        </section>
      ) : match ? (
        <main className="grid-layout">
          <section className="panel hero-panel">
            <div className="code-row">
              <div>
                <p className="eyebrow">Invite code</p>
                <div className="code-pill">{match.code}</div>
              </div>
              <button className="secondary-button" onClick={handleCopyCode}>
                {copied ? "Copied" : "Copy code"}
              </button>
            </div>

            <div className="stats-row">
              <div className="stat-block">
                <span className="stat-label">Status</span>
                <strong>{match.status}</strong>
              </div>
              <div className="stat-block">
                <span className="stat-label">Players</span>
                <strong>
                  {match.players.length}/{match.maxPlayers}
                </strong>
              </div>
              <div className="stat-block">
                <span className="stat-label">Wind</span>
                <strong>{match.wind.toFixed(2)}</strong>
              </div>
              <div className="stat-block">
                <span className="stat-label">Gravity</span>
                <strong>{match.gravity.toFixed(1)}</strong>
              </div>
            </div>

            <div className="notice">
              <p>
                {isHost
                  ? "You created this room. Presence and lobby state now update over Socket.IO, and you can start the match once at least two players are connected."
                  : "This room is connected live. Presence and room status update as players join or drop."}
              </p>
            </div>

            <div className="stats-row">
              <div className="stat-block">
                <span className="stat-label">Realtime</span>
                <strong>{socketState}</strong>
              </div>
              <div className="stat-block">
                <span className="stat-label">Connected players</span>
                <strong>
                  {match.players.filter((player) => player.isConnected).length}
                </strong>
              </div>
              <div className="stat-block">
                <span className="stat-label">Host control</span>
                <strong>{isHost ? "Available" : "View only"}</strong>
              </div>
              <div className="stat-block">
                <span className="stat-label">Flow</span>
                <strong>{match.status === "waiting" ? "Lobby" : "Started"}</strong>
              </div>
            </div>

            {socketMessage ? (
              <div className="notice notice-muted">
                <p>{socketMessage}</p>
              </div>
            ) : null}

            {isHost && match.status === "waiting" ? (
              <div className="host-actions">
                <button
                  className="primary-button"
                  disabled={
                    isStarting ||
                    socketState !== "connected" ||
                    match.players.filter((player) => player.isConnected).length < 2
                  }
                  onClick={handleStartMatch}
                  type="button"
                >
                  {isStarting ? "Starting..." : "Start match"}
                </button>
              </div>
            ) : null}
          </section>

          <section className="panel">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Roster</p>
                <h2>Players in room</h2>
              </div>
            </div>

            <div className="player-grid">
              {Array.from({ length: match.maxPlayers }, (_, slot) => {
                const member = match.players.find((player) => player.slot === slot);

                return (
                  <article
                    className={`player-card ${member ? "occupied" : "empty"}`}
                    key={slot}
                  >
                    <div className="player-card-top">
                      <span className="slot-label">Slot {slot + 1}</span>
                      {member ? (
                        <span
                          className={`presence-badge ${
                            member.isConnected ? "online" : "offline"
                          }`}
                        >
                          {member.isConnected ? "Connected" : "Away"}
                        </span>
                      ) : (
                        <span className="presence-badge idle">Open</span>
                      )}
                    </div>
                    <strong>{member?.username ?? "Waiting for player"}</strong>
                    <p className="muted-copy">
                      {member
                        ? member.id === match.hostPlayerId
                          ? "Host"
                          : "Joined"
                        : "Invite another player with the room code."}
                    </p>
                  </article>
                );
              })}
            </div>
          </section>
        </main>
      ) : null}
    </div>
  );
}
