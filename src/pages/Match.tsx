import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useLocation, useParams } from "react-router-dom";
import type { Socket } from "socket.io-client";
import Canvas from "../components/Canvas";
import { api, type MatchState } from "../api/client";
import { useAuth } from "../auth/useAuth";
import { projectLocalMove } from "../game/physics";
import {
  readMatchLaunchState,
  saveMatchLaunchState,
  type MatchLaunchState,
} from "../game/session";
import {
  createAuthenticatedSocket,
  type MatchEndPayload,
  type SpellAnnouncementPayload,
  type SocketErrorPayload,
  type TurnResultPayload,
} from "../socket/client";
import {
  getSpellPresentation,
  SPELL_ORDER,
  type SpellId,
} from "../spells/catalog";

const MOVE_REPEAT_MS = 32;
const MOVE_COMMIT_DELAY_MS = 300;

export default function Match() {
  const { matchId } = useParams<{ matchId: string }>();
  const location = useLocation();
  const { session } = useAuth();
  const socketRef = useRef<Socket | null>(null);
  const displayMatchRef = useRef<MatchState | null>(null);
  const sessionRef = useRef(session);
  const moveDirectionRef = useRef<-1 | 0 | 1>(0);
  const moveIntervalRef = useRef<number | null>(null);
  const moveCommitTimeoutRef = useRef<number | null>(null);
  const moveCommitPendingRef = useRef(false);
  const navigationState = location.state as
    | { launch?: MatchLaunchState }
    | null;
  const initialLaunch = matchId
    ? navigationState?.launch ?? readMatchLaunchState(matchId)
    : null;
  const [match, setMatch] = useState<MatchState | null>(
    initialLaunch
      ? {
          id: initialLaunch.matchId,
          code: initialLaunch.code,
          hostPlayerId: initialLaunch.hostPlayerId,
          maxPlayers: initialLaunch.maxPlayers,
          maxMovementPerTurn: initialLaunch.maxMovementPerTurn,
          movementRemaining: initialLaunch.movementRemaining,
          isResolvingTurn: initialLaunch.isResolvingTurn,
          status: initialLaunch.status,
          terrain: initialLaunch.terrain,
          gravity: initialLaunch.gravity,
          currentTurnPlayerId: initialLaunch.currentTurnPlayerId,
          turnNumber: initialLaunch.turnNumber,
          lastTurn: null,
          players: initialLaunch.players,
        }
      : null,
  );
  const [isLoading, setIsLoading] = useState(!initialLaunch);
  const [error, setError] = useState<string | null>(null);
  const [socketState, setSocketState] = useState<
    "connecting" | "connected" | "disconnected"
  >("connecting");
  const [socketMessage, setSocketMessage] = useState<string | null>(null);
  const [turnMessage, setTurnMessage] = useState<string | null>(null);
  const [winnerId, setWinnerId] = useState<string | null>(null);
  const [angle, setAngle] = useState(42);
  const [power, setPower] = useState(72);
  const [targetX, setTargetX] = useState(520);
  const [targetY, setTargetY] = useState(220);
  const [variation, setVariation] = useState(0);
  const [selectedSpellId, setSelectedSpellId] = useState<SpellId>("fireball");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [localMovementDraft, setLocalMovementDraft] = useState<{
    movementRemaining: number;
    positionX: number;
    positionY: number;
  } | null>(null);
  const [spellAnnouncement, setSpellAnnouncement] = useState<SpellAnnouncementPayload | null>(null);

  useEffect(() => {
    if (!matchId || !session || match) {
      return;
    }

    let isMounted = true;

    const loadFallbackMatch = async () => {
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
          loadError instanceof Error
            ? loadError.message
            : "Unable to restore the match",
        );
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    void loadFallbackMatch();

    return () => {
      isMounted = false;
    };
  }, [match, matchId, session]);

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
      setSocketMessage("Realtime match connection dropped. Reconnecting...");
      setIsSubmitting(false);
    });

    socket.on("connect_error", () => {
      setSocketState("disconnected");
      setSocketMessage("Unable to establish realtime match connection.");
      setIsSubmitting(false);
    });

    socket.on("match:sync", (nextMatch: MatchState) => {
      setLocalMovementDraft((currentLocalMovementDraft) => {
        if (!currentLocalMovementDraft || !session) {
          return null;
        }

        const nextPlayer = nextMatch.players.find(
          (player) => player.id === session.player.id,
        );
        if (!nextPlayer) {
          return null;
        }

        const positionDelta = Math.abs(
          nextPlayer.positionX - currentLocalMovementDraft.positionX,
        );
        const budgetDelta = Math.abs(
          nextMatch.movementRemaining - currentLocalMovementDraft.movementRemaining,
        );

        if (positionDelta <= 2 && budgetDelta <= 2) {
          moveCommitPendingRef.current = false;
          return null;
        }

        return currentLocalMovementDraft;
      });
      setMatch(nextMatch);
      setIsLoading(false);
      setError(null);

      const launchState = readMatchLaunchState(matchId);
      if (launchState) {
        saveMatchLaunchState({
          ...launchState,
          status: nextMatch.status,
          players: nextMatch.players,
          maxMovementPerTurn: nextMatch.maxMovementPerTurn,
          movementRemaining: nextMatch.movementRemaining,
          isResolvingTurn: nextMatch.isResolvingTurn,
          terrain: nextMatch.terrain,
          gravity: nextMatch.gravity,
          currentTurnPlayerId: nextMatch.currentTurnPlayerId,
          turnNumber: nextMatch.turnNumber,
        });
      }
    });

    socket.on("turn:result", (payload: TurnResultPayload) => {
      const spellName = getSpellPresentation(payload.spell)?.name ?? payload.spell;
      const impactSummary =
        payload.affectedPlayers.length > 0
          ? payload.affectedPlayers
              .map((entry) =>
                entry.blocked
                  ? `${entry.playerId.slice(0, 6)} blocked it`
                  : `${entry.damage} to ${entry.playerId.slice(0, 6)}`,
              )
              .join(", ")
          : "no damage dealt";

      setTurnMessage(`${spellName} resolved at x ${Math.round(payload.impactX)} with ${impactSummary}.`);
      setIsSubmitting(false);
      setSpellAnnouncement(null);
    });

    socket.on("player:died", ({ playerId }: { playerId: string }) => {
      setSocketMessage(`Player ${playerId.slice(0, 6)} has been defeated.`);
    });

    socket.on("spell:announce", (payload: SpellAnnouncementPayload) => {
      setSpellAnnouncement(payload);
    });

    socket.on("match:end", (payload: MatchEndPayload) => {
      setWinnerId(payload.winnerId);
      setIsSubmitting(false);
    });

    socket.on("error", (payload: SocketErrorPayload) => {
      setSocketMessage(payload.message);
      setIsSubmitting(false);
      moveCommitPendingRef.current = false;
      setLocalMovementDraft(null);
      setSpellAnnouncement(null);
    });

    socket.connect();

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [matchId, session]);

  const currentUserPlayer = useMemo(() => {
    if (!match || !session) {
      return null;
    }

    return match.players.find((player) => player.id === session.player.id) ?? null;
  }, [match, session]);

  const currentTurnPlayer = useMemo(() => {
    if (!match?.currentTurnPlayerId) {
      return null;
    }

    return (
      match.players.find((player) => player.id === match.currentTurnPlayerId) ?? null
    );
  }, [match]);

  const isMyTurn =
    !!session &&
    !!match &&
    match.currentTurnPlayerId === session.player.id &&
    match.status === "active";

  const displayMatch = useMemo(() => {
    if (!match || !session || !localMovementDraft) {
      return match;
    }

    return {
      ...match,
      movementRemaining: localMovementDraft.movementRemaining,
      players: match.players.map((entry) =>
        entry.id === session.player.id
          ? {
              ...entry,
              positionX: localMovementDraft.positionX,
              positionY: localMovementDraft.positionY,
            }
          : entry,
      ),
    };
  }, [localMovementDraft, match, session]);

  const alivePlayers = displayMatch?.players.filter((player) => player.isAlive) ?? [];
  const boundedTargetX = displayMatch
    ? Math.max(0, Math.min(targetX, displayMatch.terrain.width))
    : targetX;
  const movementPercentage = displayMatch
    ? Math.round((displayMatch.movementRemaining / displayMatch.maxMovementPerTurn) * 100)
    : 0;
  const activeMatchId = matchId ?? "";

  useEffect(() => {
    displayMatchRef.current = displayMatch;
  }, [displayMatch]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    return () => {
      if (moveIntervalRef.current !== null) {
        window.clearInterval(moveIntervalRef.current);
      }
      if (moveCommitTimeoutRef.current !== null) {
        window.clearTimeout(moveCommitTimeoutRef.current);
      }
    };
  }, []);

  const handleCast = useCallback((nextAim?: {
    angle: number;
    power: number;
    targetX: number;
    targetY: number;
  }) => {
    if (!socketRef.current || !displayMatch || !session) {
      return;
    }

    const spell = getSpellPresentation(selectedSpellId);
    if (!spell) {
      return;
    }

    const resolvedAngle = nextAim?.angle ?? angle;
    const resolvedPower = nextAim?.power ?? power;
    const resolvedTargetX = nextAim?.targetX ?? boundedTargetX;
    const resolvedTargetY = nextAim?.targetY ?? targetY;

    setIsSubmitting(true);
    setTurnMessage(null);
    setSocketMessage(null);
    socketRef.current.emit("turn:submit", {
      matchId: activeMatchId,
      spell: selectedSpellId,
      variation,
      angle: spell.usesAimAngle ? resolvedAngle : 0,
      power: spell.usesPower ? resolvedPower : 0,
      targetX: spell.usesTargetX ? resolvedTargetX : displayMatch.terrain.width / 2,
      targetY: resolvedTargetY,
    });
  }, [activeMatchId, angle, boundedTargetX, displayMatch, power, selectedSpellId, session, targetY, variation]);

  const handleAimChange = useCallback(
    (nextAim: { angle: number; power: number; targetX: number; targetY: number }) => {
      setAngle(nextAim.angle);
      setPower(nextAim.power);
      setTargetX(nextAim.targetX);
      setTargetY(nextAim.targetY);
    },
    [],
  );

  useEffect(() => {
    const maxVariations = getSpellPresentation(selectedSpellId)?.maxVariations ?? 1;
    setVariation((currentVariation) => Math.min(currentVariation, maxVariations - 1));
  }, [selectedSpellId]);

  useEffect(() => {
    if (!isMyTurn || !activeMatchId || socketState !== "connected" || !match || match.isResolvingTurn) {
      return;
    }

    const clearPendingCommit = () => {
      if (moveCommitTimeoutRef.current !== null) {
        window.clearTimeout(moveCommitTimeoutRef.current);
        moveCommitTimeoutRef.current = null;
      }
      moveCommitPendingRef.current = false;
    };

    const applyLocalMove = (direction: -1 | 1) => {
      const nextDisplayMatch = displayMatchRef.current;
      const nextSession = sessionRef.current;
      if (!nextDisplayMatch || !nextSession) {
        return;
      }

      const projectedMove = projectLocalMove(
        nextDisplayMatch,
        nextSession.player.id,
        direction,
        nextDisplayMatch.movementRemaining,
      );
      if (!projectedMove) {
        return;
      }

      setLocalMovementDraft(projectedMove);
    };

    const commitDraftMove = () => {
      const nextDisplayMatch = displayMatchRef.current;
      const nextSession = sessionRef.current;
      if (!socketRef.current || isSubmitting || !nextDisplayMatch || !nextSession || !match) {
        return;
      }

      const committedPlayer = match.players.find(
        (player) => player.id === nextSession.player.id,
      );
      const draftPlayer = nextDisplayMatch.players.find(
        (player) => player.id === nextSession.player.id,
      );
      if (!committedPlayer || !draftPlayer) {
        return;
      }

      if (Math.abs(draftPlayer.positionX - committedPlayer.positionX) < 1) {
        setLocalMovementDraft(null);
        return;
      }

      moveCommitPendingRef.current = true;
      socketRef.current.emit("player:move_commit", {
        matchId: activeMatchId,
        targetX: draftPlayer.positionX,
      });
    };

    const scheduleMoveCommit = () => {
      clearPendingCommit();
      moveCommitTimeoutRef.current = window.setTimeout(() => {
        moveCommitTimeoutRef.current = null;
        commitDraftMove();
      }, MOVE_COMMIT_DELAY_MS);
    };

    const startMoving = (direction: -1 | 1) => {
      clearPendingCommit();
      moveDirectionRef.current = direction;
      applyLocalMove(direction);

      if (moveIntervalRef.current !== null) {
        window.clearInterval(moveIntervalRef.current);
      }

      moveIntervalRef.current = window.setInterval(() => {
        if (moveDirectionRef.current === 0) {
          return;
        }

        applyLocalMove(moveDirectionRef.current);
      }, MOVE_REPEAT_MS);
    };

    const stopMoving = (direction?: -1 | 1) => {
      if (direction && moveDirectionRef.current !== direction) {
        return;
      }

      moveDirectionRef.current = 0;
      if (moveIntervalRef.current !== null) {
        window.clearInterval(moveIntervalRef.current);
        moveIntervalRef.current = null;
      }
      scheduleMoveCommit();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const targetTag = target?.tagName;
      if (targetTag === "INPUT" || targetTag === "TEXTAREA") {
        return;
      }

      let direction = 0;
      if (event.key === "a" || event.key === "A" || event.key === "ArrowLeft") {
        direction = -1;
      } else if (
        event.key === "d" ||
        event.key === "D" ||
        event.key === "ArrowRight"
      ) {
        direction = 1;
      }

      if (!direction) {
        return;
      }
      event.preventDefault();

      if (moveDirectionRef.current === direction) {
        return;
      }

      startMoving(direction as -1 | 1);
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      let direction: -1 | 1 | 0 = 0;

      if (event.key === "a" || event.key === "A" || event.key === "ArrowLeft") {
        direction = -1;
      } else if (
        event.key === "d" ||
        event.key === "D" ||
        event.key === "ArrowRight"
      ) {
        direction = 1;
      }

      if (!direction) {
        return;
      }

      stopMoving(direction);
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      clearPendingCommit();
      if (moveIntervalRef.current !== null) {
        window.clearInterval(moveIntervalRef.current);
        moveIntervalRef.current = null;
      }
      moveDirectionRef.current = 0;
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [activeMatchId, isMyTurn, isSubmitting, match, socketState]);

  if (!matchId) {
    return <Navigate to="/lobby" replace />;
  }

  if (isLoading) {
    return (
      <div className="screen page-shell">
        <section className="panel hero-panel">
          <p className="eyebrow">Match</p>
          <h1>Preparing battlefield</h1>
          <p className="muted-copy">
            We&apos;re restoring the live match state and socket session.
          </p>
        </section>
      </div>
    );
  }

  if (error || !match || !displayMatch) {
    return (
      <div className="screen page-shell">
        <section className="panel hero-panel">
          <p className="eyebrow">Match unavailable</p>
          <h2>{error ?? "Unable to load match"}</h2>
          <p className="muted-copy">
            The match exists, but we could not restore enough live state to keep
            playing yet.
          </p>
          <Link className="secondary-button" to={`/lobby/${matchId}`}>
            Return to lobby
          </Link>
        </section>
      </div>
    );
  }

  const winnerPlayer = winnerId
    ? displayMatch.players.find((player) => player.id === winnerId)
    : null;
  const selectedSpell = getSpellPresentation(selectedSpellId);
  const selectedSpellName = selectedSpell?.name ?? "Fireball";
  const selectedVariationLabel =
    selectedSpell?.variationLabels[variation] ?? selectedSpell?.variationLabels[0] ?? "Standard";
  const spellOptions = SPELL_ORDER.map((spellId) => getSpellPresentation(spellId)).filter(
    (spell): spell is NonNullable<typeof spell> => !!spell && spell.isImplemented,
  );

  return (
    <div className="screen page-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Live match</p>
          <h1>Match {match.code}</h1>
        </div>
        <div className="topbar-actions">
          <Link className="ghost-button" to={`/lobby/${matchId}`}>
            Back to room
          </Link>
        </div>
      </header>

      <main className="match-layout">
        <section className="panel match-stage">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Arena</p>
              <h2>Battlefield shell</h2>
            </div>
          </div>
          <Canvas
            angle={angle}
            isSubmitting={isSubmitting}
            isMyTurn={isMyTurn}
            match={displayMatch}
            onAimChange={handleAimChange}
            onCast={handleCast}
            onVariationChange={setVariation}
            playerId={session?.player.id ?? null}
            power={power}
            selectedSpellId={selectedSpellId}
            selectedVariation={variation}
            targetX={targetX}
            targetY={targetY}
          />

          {spellAnnouncement ? (
            <div className="spell-banner" role="status" aria-live="polite">
              <span className="spell-banner-label">{spellAnnouncement.username}</span>
              <strong>
                {getSpellPresentation(spellAnnouncement.spell)?.name ?? spellAnnouncement.spell}
              </strong>
            </div>
          ) : null}

          {displayMatch.lastTurn ? (
            <div className="notice notice-muted">
              <p>
                Last cast: {getSpellPresentation(displayMatch.lastTurn.spell)?.name ?? displayMatch.lastTurn.spell} impacted at x{" "}
                {Math.round(displayMatch.lastTurn.impactX)} and y{" "}
                {Math.round(displayMatch.lastTurn.impactY)}, dealing {displayMatch.lastTurn.damage} total
                damage.
              </p>
            </div>
          ) : null}
        </section>

        <section className="panel match-sidebar">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Turn state</p>
              <h2>First playable loop</h2>
            </div>
          </div>

          <div className="stack-form">
            <div className="stat-block">
              <span className="stat-label">Realtime</span>
              <strong>{socketState}</strong>
            </div>
            <div className="stat-block">
              <span className="stat-label">Turn</span>
              <strong>{displayMatch.turnNumber}</strong>
            </div>
            <div className="stat-block">
              <span className="stat-label">Current caster</span>
              <strong>{currentTurnPlayer?.username ?? "Pending"}</strong>
            </div>
            <div className="stat-block">
              <span className="stat-label">Alive players</span>
              <strong>{alivePlayers.length}</strong>
            </div>
            <div className="stat-block">
              <span className="stat-label">Movement left</span>
              <strong>{displayMatch.movementRemaining}</strong>
            </div>
            <div className="stat-block">
              <span className="stat-label">Phase</span>
              <strong>{displayMatch.isResolvingTurn ? "Casting" : "Ready"}</strong>
            </div>
          </div>

          <div className="stack-form">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Action</p>
                <h2>Spell aim and movement</h2>
              </div>
            </div>

            <div className="spell-selector" role="tablist" aria-label="Spell selection">
              {spellOptions.map((spell) => (
                <button
                  aria-selected={selectedSpellId === spell.id}
                  className={`spell-option ${selectedSpellId === spell.id ? "active" : ""}`}
                  key={spell.id}
                  onClick={() => setSelectedSpellId(spell.id)}
                  role="tab"
                  type="button"
                >
                  <strong>{spell.name}</strong>
                  <span>{spell.description}</span>
                </button>
              ))}
            </div>

            <div className="aim-grid">
              <div className="stat-block">
                <span className="stat-label">Angle</span>
                <strong>
                  {selectedSpell?.usesAimAngle ? `${((angle % 360) + 360) % 360} deg` : "N/A"}
                </strong>
              </div>
              <div className="stat-block">
                <span className="stat-label">Power</span>
                <strong>{selectedSpell?.usesPower ? power : "N/A"}</strong>
              </div>
              <div className="stat-block">
                <span className="stat-label">Target X</span>
                <strong>{selectedSpell?.usesTargetX ? Math.round(boundedTargetX) : "N/A"}</strong>
              </div>
              <div className="stat-block">
                <span className="stat-label">Variation</span>
                <strong>
                  {selectedSpell ? `${variation + 1}/${selectedSpell.maxVariations}` : "N/A"}
                </strong>
              </div>
              <div className="stat-block">
                <span className="stat-label">Move budget</span>
                <strong>{movementPercentage}%</strong>
              </div>
            </div>

            <div className="notice notice-muted">
              <p>
                Move with A / D or Left / Right. Aim with your mouse over the battlefield, use the scroll wheel for spell variations, then click the arena or use the button below to cast.
              </p>
            </div>

            {selectedSpell && selectedSpell.maxVariations > 1 ? (
              <div className="notice notice-muted">
                <p>
                  {selectedSpell.name} variation: {selectedVariationLabel}.
                </p>
              </div>
            ) : null}

            <button
              className="primary-button"
              onClick={() => handleCast()}
              disabled={
                !isMyTurn ||
                isSubmitting ||
                socketState !== "connected" ||
                displayMatch.isResolvingTurn
              }
              type="button"
            >
              {isSubmitting ? "Casting..." : isMyTurn ? `Cast ${selectedSpellName}` : "Waiting"}
            </button>
          </div>

          {currentUserPlayer ? (
            <div className="notice">
              <p>
                You are {currentUserPlayer.username} with {currentUserPlayer.health}
                {" "}health. {isMyTurn ? "Your move." : "Stand by for your turn."}
              </p>
            </div>
          ) : null}

          {turnMessage ? (
            <div className="notice notice-success">
              <p>{turnMessage}</p>
            </div>
          ) : null}

          {socketMessage ? (
            <div className="notice notice-muted">
              <p>{socketMessage}</p>
            </div>
          ) : null}

          {winnerPlayer ? (
            <div className="notice notice-success">
              <p>{winnerPlayer.username} wins the match.</p>
            </div>
          ) : null}
        </section>

        <section className="panel hero-panel">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Players</p>
              <h2>Combat roster</h2>
            </div>
          </div>

          <div className="player-grid">
            {displayMatch.players.map((player) => (
              <article className="player-card occupied" key={player.id}>
                <div className="player-card-top">
                  <span className="slot-label">Slot {player.slot + 1}</span>
                  <span
                    className={`presence-badge ${
                      player.isAlive ? "online" : "offline"
                    }`}
                  >
                    {player.isAlive ? "Alive" : "Defeated"}
                  </span>
                </div>
                <strong>{player.username}</strong>
                <p className="muted-copy">
                  Health {player.health} - Position {Math.round(player.positionX)},
                  {Math.round(player.positionY)}
                </p>
                {player.shield.isActive ? (
                  <p className="muted-copy">Shielded</p>
                ) : null}
                {!player.isConnected ? (
                  <p className="muted-copy">Disconnected</p>
                ) : null}
              </article>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
