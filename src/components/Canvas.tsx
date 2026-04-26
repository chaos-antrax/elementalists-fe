import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import type { MatchState, TerrainPoint, TerrainState } from "../api/client";

interface CanvasProps {
  angle: number;
  isSubmitting: boolean;
  isMyTurn: boolean;
  match: MatchState;
  onAimChange: (nextAim: {
    angle: number;
    power: number;
    targetX: number;
  }) => void;
  onCast: (nextAim?: { angle: number; power: number; targetX: number }) => void;
  playerId: string | null;
  power: number;
  targetX: number;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function describeTerrain(terrain: TerrainState) {
  const { samples, width, height } = terrain;
  const path = samples
    .map((sample, index) => `${index === 0 ? "M" : "L"} ${sample.x} ${sample.y}`)
    .join(" ");

  return `${path} L ${width} ${height} L 0 ${height} Z`;
}

function buildAimPreview(
  match: MatchState,
  playerId: string | null,
  angle: number,
  power: number,
) {
  if (!playerId) {
    return null;
  }

  const player = match.players.find((entry) => entry.id === playerId);
  if (!player) {
    return null;
  }

  const normalizedAngle = ((angle % 360) + 360) % 360;
  const radians = (normalizedAngle * Math.PI) / 180;
  const previewDistance = power * 1.45;
  const endX = player.positionX + Math.cos(radians) * previewDistance;
  const endY = player.positionY - 18 - Math.sin(radians) * previewDistance;

  return {
    endX,
    endY,
    path: `M ${player.positionX} ${player.positionY - 18} L ${endX} ${endY}`,
    startX: player.positionX,
    startY: player.positionY - 18,
  };
}

function getSvgCoordinates(
  event: PointerEvent<SVGSVGElement>,
  width: number,
  height: number,
) {
  const bounds = event.currentTarget.getBoundingClientRect();
  return {
    x: ((event.clientX - bounds.left) / bounds.width) * width,
    y: ((event.clientY - bounds.top) / bounds.height) * height,
  };
}

function interpolateTrajectoryPoint(points: TerrainPoint[], progress: number) {
  if (points.length === 0) {
    return null;
  }

  if (points.length === 1) {
    return points[0];
  }

  const scaledIndex = progress * (points.length - 1);
  const leftIndex = Math.floor(scaledIndex);
  const rightIndex = Math.min(points.length - 1, leftIndex + 1);
  const ratio = scaledIndex - leftIndex;
  const left = points[leftIndex];
  const right = points[rightIndex];

  return {
    x: left.x + (right.x - left.x) * ratio,
    y: left.y + (right.y - left.y) * ratio,
  };
}

export default function Canvas({
  angle,
  isSubmitting,
  isMyTurn,
  match,
  onAimChange,
  onCast,
  playerId,
  power,
  targetX,
}: CanvasProps) {
  const animationFrameRef = useRef<number | null>(null);
  const lastAnimatedShotRef = useRef<string | null>(null);
  const playerAnimationFrameRef = useRef<number | null>(null);
  const [projectilePoint, setProjectilePoint] = useState<TerrainPoint | null>(null);
  const [isAnimatingShot, setIsAnimatingShot] = useState(false);
  const [renderedTerrain, setRenderedTerrain] = useState<TerrainState>(match.terrain);
  const [renderedPlayers, setRenderedPlayers] = useState<
    Record<string, { positionX: number; positionY: number }>
  >({});
  const terrainPath = useMemo(() => describeTerrain(renderedTerrain), [renderedTerrain]);
  const aimPreview = useMemo(
    () => buildAimPreview(match, playerId, angle, power),
    [angle, match, playerId, power],
  );
  const aimTargetX = clamp(targetX, 0, match.terrain.width);

  useEffect(() => {
    if (!isAnimatingShot && !match.lastTurn) {
      setRenderedTerrain(match.terrain);
    }
  }, [isAnimatingShot, match.lastTurn, match.terrain]);

  useEffect(() => {
    const targetPositions = Object.fromEntries(
      match.players.map((player) => [
        player.id,
        {
          positionX: player.positionX,
          positionY: player.positionY,
        },
      ]),
    );

    setRenderedPlayers((currentRenderedPlayers) => {
      if (Object.keys(currentRenderedPlayers).length === 0) {
        return targetPositions;
      }

      const nextRenderedPlayers = { ...currentRenderedPlayers };
      const startedAt = performance.now();
      const duration = 240;
      const playerIds = match.players.map((player) => player.id);
      const startPositions = Object.fromEntries(
        playerIds.map((playerId) => [
          playerId,
          currentRenderedPlayers[playerId] ?? targetPositions[playerId],
        ]),
      );

      if (playerAnimationFrameRef.current !== null) {
        window.cancelAnimationFrame(playerAnimationFrameRef.current);
      }

      const animatePlayers = (now: number) => {
        const progress = clamp((now - startedAt) / duration, 0, 1);
        const interpolatedPositions = Object.fromEntries(
          playerIds.map((playerId) => {
            const start = startPositions[playerId];
            const target = targetPositions[playerId];
            return [
              playerId,
              {
                positionX: start.positionX + (target.positionX - start.positionX) * progress,
                positionY: start.positionY + (target.positionY - start.positionY) * progress,
              },
            ];
          }),
        );

        setRenderedPlayers(interpolatedPositions);

        if (progress < 1) {
          playerAnimationFrameRef.current = window.requestAnimationFrame(animatePlayers);
          return;
        }

        playerAnimationFrameRef.current = null;
      };

      playerAnimationFrameRef.current = window.requestAnimationFrame(animatePlayers);
      return nextRenderedPlayers;
    });

    return () => {
      if (playerAnimationFrameRef.current !== null) {
        window.cancelAnimationFrame(playerAnimationFrameRef.current);
        playerAnimationFrameRef.current = null;
      }
    };
  }, [match.players]);

  useEffect(() => {
    const shotToAnimate = match.lastTurn;
    if (!shotToAnimate) {
      lastAnimatedShotRef.current = null;
      return;
    }

    const shotKey = `${shotToAnimate.playerId}:${shotToAnimate.impactX}:${shotToAnimate.impactY}:${shotToAnimate.trajectory.length}`;

    if (lastAnimatedShotRef.current === shotKey) {
      return;
    }

    lastAnimatedShotRef.current = shotKey;
    setIsAnimatingShot(true);

    const trajectory = shotToAnimate.trajectory;
    const duration = Math.max(450, trajectory.length * 18);
    const startedAt = performance.now();

    const animate = (now: number) => {
      const progress = clamp((now - startedAt) / duration, 0, 1);
      setProjectilePoint(interpolateTrajectoryPoint(trajectory, progress));

      if (progress < 1) {
        animationFrameRef.current = window.requestAnimationFrame(animate);
        return;
      }

      setIsAnimatingShot(false);
      setProjectilePoint(null);
      setRenderedTerrain(match.terrain);
      animationFrameRef.current = null;
    };

    animationFrameRef.current = window.requestAnimationFrame(animate);

    return () => {
      if (animationFrameRef.current !== null) {
        window.cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
    };
  }, [match.lastTurn, match.terrain, match.turnNumber]);

  const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (!isMyTurn || !playerId) {
      return;
    }

    const player = match.players.find((entry) => entry.id === playerId);
    if (!player) {
      return;
    }

    const coordinates = getSvgCoordinates(
      event,
      match.terrain.width,
      match.terrain.height,
    );
    const originX = player.positionX;
    const originY = player.positionY - 18;
    const dx = coordinates.x - originX;
    const dy = coordinates.y - originY;
    const distance = Math.hypot(dx, dy);
    const rawAngle = (Math.atan2(-dy, dx) * 180) / Math.PI;
    const nextAngle = ((Math.round(rawAngle) % 360) + 360) % 360;
    const nextPower = clamp(Math.round(distance / 2.35), 20, 100);

    const nextAim = {
      angle: nextAngle,
      power: nextPower,
      targetX: clamp(coordinates.x, 0, match.terrain.width),
    };

    onAimChange(nextAim);
    return nextAim;
  };

  const handlePointerUp = (event: PointerEvent<SVGSVGElement>) => {
    if (!isMyTurn || isAnimatingShot || isSubmitting) {
      return;
    }

    event.preventDefault();
    const nextAim = handlePointerMove(event);
    onCast(nextAim);
  };

  return (
    <div className="canvas-shell">
      <div className="canvas-frame">
        <svg
          aria-label="Battlefield"
          className={`battlefield ${isMyTurn ? "interactive" : ""}`}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          role="img"
          viewBox={`0 0 ${match.terrain.width} ${match.terrain.height}`}
        >
          <defs>
            <linearGradient id="battlefield-sky" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#d8dee6" />
              <stop offset="100%" stopColor="#f4efe7" />
            </linearGradient>
            <linearGradient id="battlefield-ground" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#8d9d93" />
              <stop offset="100%" stopColor="#66756c" />
            </linearGradient>
          </defs>

          <rect
            fill="url(#battlefield-sky)"
            height={match.terrain.height}
            width={match.terrain.width}
            x="0"
            y="0"
          />

          {match.lastTurn?.trajectory.length ? (
            <polyline
              className="trajectory-line"
              fill="none"
              points={match.lastTurn.trajectory.map((point) => `${point.x},${point.y}`).join(" ")}
            />
          ) : null}

          {isMyTurn && aimPreview ? (
            <>
              <path className="aim-line" d={aimPreview.path} fill="none" />
              <line
                className="aim-guide"
                x1={aimTargetX}
                x2={aimTargetX}
                y1="0"
                y2={match.terrain.height}
              />
              <circle className="aim-point" cx={aimPreview.endX} cy={aimPreview.endY} r="5" />
            </>
          ) : null}

          <path className="terrain-fill" d={terrainPath} />

          {projectilePoint ? (
            <circle
              className="projectile-shot"
              cx={projectilePoint.x}
              cy={projectilePoint.y}
              r="6"
            />
          ) : null}

          {match.lastTurn && !isAnimatingShot ? (
            <>
              <circle
                className="impact-ring"
                cx={match.lastTurn.impactX}
                cy={match.lastTurn.impactY}
                r={match.lastTurn.impactRadius}
              />
              <circle
                className="impact-core"
                cx={match.lastTurn.impactX}
                cy={match.lastTurn.impactY}
                r="6"
              />
            </>
          ) : null}

          {match.players.map((player) => {
            const isCurrentTurn = player.id === match.currentTurnPlayerId;
            const isSelf = player.id === playerId;
            const renderedPosition = renderedPlayers[player.id] ?? {
              positionX: player.positionX,
              positionY: player.positionY,
            };
            const playerTopY = renderedPosition.positionY - 30;

            return (
              <g
                className={`battlefield-player ${
                  player.isAlive ? "alive" : "defeated"
                } ${isCurrentTurn ? "active" : ""} ${isSelf ? "self" : ""}`}
                key={player.id}
                transform={`translate(${renderedPosition.positionX}, ${playerTopY})`}
              >
                <line x1="0" x2="0" y1="0" y2="30" />
                <circle cx="0" cy="8" r="8" />
                <rect height="14" rx="4" width="20" x="-10" y="14" />
                <text x="0" y="-10">
                  {player.username}
                </text>
              </g>
            );
          })}
        </svg>

        <div className="canvas-overlay">
          <div className="canvas-chip">
            <span>Wind</span>
            <strong>{match.wind.toFixed(2)}</strong>
          </div>
          <div className="canvas-chip">
            <span>Gravity</span>
            <strong>{match.gravity.toFixed(1)}</strong>
          </div>
          <div className="canvas-chip">
            <span>Seed</span>
            <strong>{match.terrain.seed}</strong>
          </div>
        </div>
      </div>
    </div>
  );
}
