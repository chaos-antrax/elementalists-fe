import { useEffect, useMemo, useRef, useState, type PointerEvent, type WheelEvent } from "react";
import type { MatchState, TerrainPoint, TerrainState } from "../api/client";
import { getSpellPresentation, type SpellId } from "../spells/catalog";

const PLAYER_RENDER_HEIGHT = 18;
const SHIELD_PLACE_RADIUS = 84;
const SHIELD_VARIATION_ROTATIONS = [0, 45, 90, 135] as const;

interface CanvasProps {
  angle: number;
  isSubmitting: boolean;
  isMyTurn: boolean;
  match: MatchState;
  onAimChange: (nextAim: {
    angle: number;
    power: number;
    targetX: number;
    targetY: number;
  }) => void;
  onCast: (nextAim?: {
    angle: number;
    power: number;
    targetX: number;
    targetY: number;
  }) => void;
  onVariationChange: (nextVariation: number) => void;
  playerId: string | null;
  power: number;
  selectedSpellId: SpellId;
  selectedVariation: number;
  targetX: number;
  targetY: number;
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

function getTerrainSurfaceY(terrain: TerrainState, x: number) {
  const boundedX = clamp(x, 0, terrain.width);
  const step = terrain.samples[1]?.x ?? 6;
  const leftIndex = Math.min(terrain.samples.length - 1, Math.max(0, Math.floor(boundedX / step)));
  const rightIndex = Math.min(terrain.samples.length - 1, leftIndex + 1);
  const left = terrain.samples[leftIndex];
  const right = terrain.samples[rightIndex];

  if (!left || !right || leftIndex === rightIndex) {
    return left?.y ?? terrain.height - 80;
  }

  const span = right.x - left.x || 1;
  const ratio = (boundedX - left.x) / span;
  return left.y + (right.y - left.y) * ratio;
}

function clampShieldPlacement(
  casterX: number,
  casterY: number,
  targetX: number,
  targetY: number,
) {
  const dx = targetX - casterX;
  const dy = targetY - casterY;
  const distance = Math.hypot(dx, dy);

  if (distance === 0 || distance <= SHIELD_PLACE_RADIUS) {
    return { x: targetX, y: targetY };
  }

  const ratio = SHIELD_PLACE_RADIUS / distance;
  return {
    x: casterX + dx * ratio,
    y: casterY + dy * ratio,
  };
}

function getShieldRotation(variation: number) {
  return SHIELD_VARIATION_ROTATIONS[variation] ?? SHIELD_VARIATION_ROTATIONS[0];
}

function getTrajectoryDistance(points: TerrainPoint[]) {
  if (points.length < 2) {
    return 0;
  }

  let distance = 0;
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const next = points[index];
    distance += Math.hypot(next.x - previous.x, next.y - previous.y);
  }

  return distance;
}

function buildEarthenPreviewPath(
  centerX: number,
  surfaceY: number,
  variation: number,
) {
  switch (variation) {
    case 0:
      return `M ${centerX - 10} ${surfaceY} L ${centerX - 10} ${surfaceY - 56} L ${centerX + 10} ${surfaceY - 56} L ${centerX + 10} ${surfaceY} Z`;
    case 1:
      return `M ${centerX - 34} ${surfaceY} Q ${centerX - 18} ${surfaceY - 34} ${centerX} ${surfaceY - 42} Q ${centerX + 18} ${surfaceY - 34} ${centerX + 34} ${surfaceY} Z`;
    case 2:
      return `M ${centerX - 42} ${surfaceY} L ${centerX + 26} ${surfaceY} L ${centerX + 26} ${surfaceY - 12} L ${centerX - 10} ${surfaceY - 54} L ${centerX - 42} ${surfaceY - 54} Z`;
    case 3:
      return `M ${centerX - 26} ${surfaceY} L ${centerX + 42} ${surfaceY} L ${centerX + 42} ${surfaceY - 54} L ${centerX + 10} ${surfaceY - 54} L ${centerX - 26} ${surfaceY - 12} Z`;
    default:
      return null;
  }
}

function buildAimPreview(
  match: MatchState,
  playerId: string | null,
  spellId: SpellId,
  angle: number,
  power: number,
  variation: number,
  targetX: number,
  targetY: number,
) {
  if (!playerId) {
    return null;
  }

  const player = match.players.find((entry) => entry.id === playerId);
  const spell = getSpellPresentation(spellId);
  if (!player || !spell) {
    return null;
  }

  const startX = player.positionX;
  const startY = player.positionY - PLAYER_RENDER_HEIGHT;

  if (spell.targetingMode === "point-select") {
    if (spell.id === "lightning") {
      const surfaceY = getTerrainSurfaceY(match.terrain, targetX);
      const impactY = Math.min(targetY, surfaceY);
      return {
        endX: targetX,
        endY: impactY,
        path: `M ${targetX} 0 L ${targetX} ${impactY}`,
        showGuide: false,
        shieldRotation: undefined,
        terrainPreviewPath: undefined,
      };
    }

    return {
      endX: targetX,
      endY: targetY,
      path: `M ${startX} ${startY} L ${targetX} ${targetY}`,
      showGuide: true,
      shieldRotation: undefined,
      terrainPreviewPath: undefined,
    };
  }

  if (spell.targetingMode === "ground-line") {
    const surfaceY = getTerrainSurfaceY(match.terrain, targetX);
    const terrainPreviewPath =
      spell.id === "earthenSoul"
        ? buildEarthenPreviewPath(targetX, surfaceY, variation) ?? undefined
        : undefined;
    return {
      endX: targetX,
      endY: surfaceY - 48,
      path: `M ${targetX} ${surfaceY + 8} L ${targetX} ${surfaceY - 96}`,
      showGuide: true,
      shieldRotation: undefined,
      terrainPreviewPath,
    };
  }

  if (spell.targetingMode === "directional-barrier") {
    const placement = clampShieldPlacement(startX, startY, targetX, targetY);
    return {
      endX: placement.x,
      endY: placement.y,
      path: `M ${startX} ${startY} L ${placement.x} ${placement.y}`,
      showGuide: true,
      shieldRotation: getShieldRotation(variation),
      terrainPreviewPath: undefined,
    };
  }

  const normalizedAngle = ((angle % 360) + 360) % 360;
  const radians = (normalizedAngle * Math.PI) / 180;
  const previewDistance = spell.usesPower ? power * 1.45 : 36;
  const endX = startX + Math.cos(radians) * previewDistance;
  const endY = startY - Math.sin(radians) * previewDistance;

  return {
    endX,
    endY,
    path: `M ${startX} ${startY} L ${endX} ${endY}`,
    showGuide: spell.usesTargetX,
    shieldRotation: undefined,
    terrainPreviewPath: undefined,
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

function getShotKey(match: MatchState) {
  const shot = match.lastTurn;
  if (!shot) {
    return null;
  }

  return `${shot.playerId}:${shot.spell}:${shot.impactX}:${shot.impactY}:${shot.trajectory.length}`;
}

function getShieldMap(match: MatchState) {
  return Object.fromEntries(match.players.map((player) => [player.id, player.shield]));
}

export default function Canvas({
  angle,
  isSubmitting,
  isMyTurn,
  match,
  onAimChange,
  onCast,
  onVariationChange,
  playerId,
  power,
  selectedSpellId,
  selectedVariation,
  targetX,
  targetY,
}: CanvasProps) {
  const animationFrameRef = useRef<number | null>(null);
  const lastAnimatedShotRef = useRef<string | null>(null);
  const playerAnimationFrameRef = useRef<number | null>(null);
  const pendingTerrainRef = useRef<TerrainState | null>(null);
  const pendingShieldsRef = useRef<Record<string, MatchState["players"][number]["shield"]> | null>(
    null,
  );
  const [projectilePoint, setProjectilePoint] = useState<TerrainPoint | null>(null);
  const [isAnimatingShot, setIsAnimatingShot] = useState(false);
  const [renderedTerrain, setRenderedTerrain] = useState<TerrainState>(match.terrain);
  const [renderedShields, setRenderedShields] = useState<
    Record<
      string,
      MatchState["players"][number]["shield"]
    >
  >({});
  const [renderedPlayers, setRenderedPlayers] = useState<
    Record<string, { positionX: number; positionY: number }>
  >({});
  const terrainPath = useMemo(() => describeTerrain(renderedTerrain), [renderedTerrain]);
  const aimPreview = useMemo(
    () =>
      buildAimPreview(
        match,
        playerId,
        selectedSpellId,
        angle,
        power,
        selectedVariation,
        targetX,
        targetY,
      ),
    [angle, match, playerId, power, selectedSpellId, selectedVariation, targetX, targetY],
  );
  const aimTargetX = clamp(targetX, 0, match.terrain.width);
  const lastTurnSpell = match.lastTurn ? getSpellPresentation(match.lastTurn.spell) : null;
  const shotKey = getShotKey(match);

  useEffect(() => {
    const shotSpell = match.lastTurn ? getSpellPresentation(match.lastTurn.spell) : null;
    const shouldAnimateTravel =
      !!match.lastTurn &&
      shotKey !== lastAnimatedShotRef.current &&
      !!shotSpell &&
      (shotSpell.isProjectile || (shotSpell.isTerrainAffected && match.lastTurn.trajectory.length > 1));

    if (shouldAnimateTravel) {
      pendingTerrainRef.current = match.terrain;
      pendingShieldsRef.current = getShieldMap(match);
      return;
    }

    if (!isAnimatingShot) {
      setRenderedTerrain(match.terrain);
      setRenderedShields(getShieldMap(match));
    }
  }, [isAnimatingShot, match, shotKey]);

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
        playerIds.map((entryPlayerId) => [
          entryPlayerId,
          currentRenderedPlayers[entryPlayerId] ?? targetPositions[entryPlayerId],
        ]),
      );

      if (playerAnimationFrameRef.current !== null) {
        window.cancelAnimationFrame(playerAnimationFrameRef.current);
      }

      const animatePlayers = (now: number) => {
        const progress = clamp((now - startedAt) / duration, 0, 1);
        const interpolatedPositions = Object.fromEntries(
          playerIds.map((entryPlayerId) => {
            const start = startPositions[entryPlayerId];
            const target = targetPositions[entryPlayerId];
            return [
              entryPlayerId,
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
      pendingTerrainRef.current = null;
      pendingShieldsRef.current = null;
      return;
    }

    if (lastAnimatedShotRef.current === shotKey) {
      return;
    }

    lastAnimatedShotRef.current = shotKey;

    const shotSpell = getSpellPresentation(shotToAnimate.spell);
    if (!shotSpell) {
      setIsAnimatingShot(false);
      setProjectilePoint(null);
      setRenderedTerrain(match.terrain);
      setRenderedShields(getShieldMap(match));
      return;
    }
    const trajectory = shotToAnimate.trajectory;
    const shouldAnimateTravel =
      shotSpell.isProjectile || (shotSpell.isTerrainAffected && trajectory.length > 1);

    if (!shouldAnimateTravel) {
      setIsAnimatingShot(false);
      setProjectilePoint(null);
      setRenderedTerrain(match.terrain);
      setRenderedShields(getShieldMap(match));
      return;
    }

    pendingTerrainRef.current ??= match.terrain;
    pendingShieldsRef.current ??= getShieldMap(match);
    setIsAnimatingShot(true);

    const trajectoryDistance = getTrajectoryDistance(trajectory);
    const duration = Math.max(
      240,
      Math.round((trajectoryDistance / Math.max(shotSpell.projectileSpeed, 1)) * 1000),
    );
    const startedAt = performance.now();

    const animate = (now: number) => {
      const progress = clamp((now - startedAt) / duration, 0, 1);
      setProjectilePoint(
        shotSpell.isProjectile ? interpolateTrajectoryPoint(trajectory, progress) : null,
      );

      if (progress < 1) {
        animationFrameRef.current = window.requestAnimationFrame(animate);
        return;
      }

      setIsAnimatingShot(false);
      setProjectilePoint(null);
      setRenderedTerrain(pendingTerrainRef.current ?? match.terrain);
      setRenderedShields(pendingShieldsRef.current ?? getShieldMap(match));
      pendingTerrainRef.current = null;
      pendingShieldsRef.current = null;
      animationFrameRef.current = null;
    };

    animationFrameRef.current = window.requestAnimationFrame(animate);

    return () => {
      if (animationFrameRef.current !== null) {
        window.cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
    };
  }, [match, shotKey]);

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
    const originY = player.positionY - PLAYER_RENDER_HEIGHT;
    const dx = coordinates.x - originX;
    const dy = coordinates.y - originY;
    const distance = Math.hypot(dx, dy);
    const rawAngle = (Math.atan2(-dy, dx) * 180) / Math.PI;
    const nextAngle = ((Math.round(rawAngle) % 360) + 360) % 360;
    const nextPower = clamp(Math.round(distance / 2.35), 20, 100);

    const shieldPlacement =
      selectedSpellId === "shield"
        ? clampShieldPlacement(
            originX,
            originY,
            clamp(coordinates.x, 0, match.terrain.width),
            clamp(coordinates.y, 0, match.terrain.height),
          )
        : null;

    const nextAim = {
      angle: nextAngle,
      power: nextPower,
      targetX: shieldPlacement?.x ?? clamp(coordinates.x, 0, match.terrain.width),
      targetY: shieldPlacement?.y ?? clamp(coordinates.y, 0, match.terrain.height),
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

  const handleWheel = (event: WheelEvent<SVGSVGElement>) => {
    if (!isMyTurn) {
      return;
    }

    const spell = getSpellPresentation(selectedSpellId);
    if (!spell || spell.maxVariations <= 1 || event.deltaY === 0) {
      return;
    }

    event.preventDefault();
    const direction = event.deltaY > 0 ? 1 : -1;
    onVariationChange(
      (selectedVariation + direction + spell.maxVariations) % spell.maxVariations,
    );
  };

  return (
    <div className="canvas-shell">
      <div className="canvas-frame">
        <svg
          aria-label="Battlefield"
          className={`battlefield ${isMyTurn ? "interactive" : ""}`}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onWheel={handleWheel}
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
              className={`trajectory-line ${
                lastTurnSpell?.id === "lightning"
                  ? "lightning"
                  : lastTurnSpell?.isProjectile
                    ? ""
                    : "instant"
              }`}
              fill="none"
              points={match.lastTurn.trajectory.map((point) => `${point.x},${point.y}`).join(" ")}
            />
          ) : null}

          {isMyTurn && aimPreview ? (
            <>
              <path className="aim-line" d={aimPreview.path} fill="none" />
              {aimPreview.showGuide ? (
                <line
                  className="aim-guide"
                  x1={aimTargetX}
                  x2={aimTargetX}
                  y1="0"
                  y2={match.terrain.height}
                />
              ) : null}
              <circle className="aim-point" cx={aimPreview.endX} cy={aimPreview.endY} r="5" />
              {aimPreview.terrainPreviewPath ? (
                <path className="terrain-preview" d={aimPreview.terrainPreviewPath} />
              ) : null}
              {selectedSpellId === "shield" ? (
                <rect
                  className="player-shield"
                  height="44"
                  opacity="0.55"
                  rx="2"
                  width="10"
                  x={aimPreview.endX - 5}
                  y={aimPreview.endY - 22}
                  transform={`rotate(${aimPreview.shieldRotation ?? 0} ${aimPreview.endX} ${aimPreview.endY})`}
                />
              ) : null}
            </>
          ) : null}

          <path className="terrain-fill" d={terrainPath} />

          {projectilePoint ? (
            lastTurnSpell?.id === "lightning" ? (
              <>
                <line
                  className="lightning-shot"
                  x1={projectilePoint.x}
                  x2={projectilePoint.x}
                  y1="0"
                  y2={projectilePoint.y}
                />
                <circle
                  className="projectile-shot lightning-core"
                  cx={projectilePoint.x}
                  cy={projectilePoint.y}
                  r="5"
                />
              </>
            ) : (
              <circle
                className="projectile-shot"
                cx={projectilePoint.x}
                cy={projectilePoint.y}
                r="6"
              />
            )
          ) : null}

          {match.lastTurn && !isAnimatingShot && match.lastTurn.impactRadius > 0 ? (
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
            const renderedShield = renderedShields[player.id] ?? player.shield;
            const playerTopY = renderedPosition.positionY - 30;
            const shieldLocalX = renderedShield.positionX - renderedPosition.positionX;
            const shieldLocalY =
              renderedShield.positionY - playerTopY - renderedShield.height / 2;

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
                {renderedShield.isActive ? (
                  <rect
                    className="player-shield"
                    height={renderedShield.height}
                    rx="2"
                    width={renderedShield.width}
                    x={shieldLocalX - renderedShield.width / 2}
                    y={shieldLocalY}
                    transform={`rotate(${renderedShield.rotationDeg ?? 0} ${shieldLocalX} ${shieldLocalY + renderedShield.height / 2})`}
                  />
                ) : null}
              </g>
            );
          })}
        </svg>

        <div className="canvas-overlay">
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
