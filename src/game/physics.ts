import type { MatchPlayer, MatchState, TerrainPoint, TerrainState } from "../api/client";
import { SPELL_PRESENTATION } from "../spells/catalog";

export const PLAYER_RENDER_HEIGHT = 18;
const PROJECTILE_DT = 0.09;
const PLAYER_HIT_RADIUS = 16;
const MOVE_STEP = 4;
const PLAYER_PADDING = 26;
const PLAYER_MIN_SPACING = 34;
const FIREBALL = SPELL_PRESENTATION.fireball;

export function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

export function getTerrainSurfaceY(terrain: TerrainState, x: number) {
  const boundedX = clamp(x, 0, terrain.width);
  const samples = terrain.samples;
  const step = samples[1]?.x ?? 6;
  const leftIndex = Math.min(samples.length - 1, Math.max(0, Math.floor(boundedX / step)));
  const rightIndex = Math.min(samples.length - 1, leftIndex + 1);
  const left = samples[leftIndex];
  const right = samples[rightIndex];

  if (!left || !right || leftIndex === rightIndex) {
    return left?.y ?? terrain.height - 80;
  }

  const span = right.x - left.x || 1;
  const ratio = (boundedX - left.x) / span;
  return left.y + (right.y - left.y) * ratio;
}

function distanceBetween(leftX: number, leftY: number, rightX: number, rightY: number) {
  return Math.hypot(leftX - rightX, leftY - rightY);
}

function getMovementBounds(players: MatchPlayer[], terrainWidth: number, playerId: string) {
  const player = players.find((entry) => entry.id === playerId);
  if (!player) {
    return null;
  }

  let minX = PLAYER_PADDING;
  let maxX = terrainWidth - PLAYER_PADDING;

  for (const otherPlayer of players) {
    if (!otherPlayer.isAlive || otherPlayer.id === player.id) {
      continue;
    }

    if (otherPlayer.positionX < player.positionX) {
      minX = Math.max(minX, otherPlayer.positionX + PLAYER_MIN_SPACING);
      continue;
    }

    maxX = Math.min(maxX, otherPlayer.positionX - PLAYER_MIN_SPACING);
  }

  return { maxX, minX, player };
}

export function projectLocalMove(
  match: MatchState,
  playerId: string,
  direction: -1 | 1,
  movementRemaining: number,
) {
  const movementBounds = getMovementBounds(match.players, match.terrain.width, playerId);
  if (!movementBounds || !movementBounds.player.isAlive || movementRemaining <= 0) {
    return null;
  }

  const requestedDistance = Math.min(MOVE_STEP, movementRemaining);
  const rawTargetX = movementBounds.player.positionX + requestedDistance * direction;
  const resolvedTargetX = clamp(rawTargetX, movementBounds.minX, movementBounds.maxX);
  const travelledDistance = Math.round(
    Math.abs(resolvedTargetX - movementBounds.player.positionX),
  );

  if (travelledDistance < 1) {
    return null;
  }

  return {
    movementRemaining: Math.max(0, movementRemaining - travelledDistance),
    positionX: resolvedTargetX,
    positionY: getTerrainSurfaceY(match.terrain, resolvedTargetX),
  };
}

export function simulateFireball(match: MatchState, shooterId: string, angle: number, power: number) {
  const shooter = match.players.find((player) => player.id === shooterId);
  if (!shooter) {
    return null;
  }

  const clampedPower = clamp(power, 20, 100);
  const normalizedAngle = ((angle % 360) + 360) % 360;
  const radians = (normalizedAngle * Math.PI) / 180;
  const launchSpeed = clampedPower * (FIREBALL.projectileSpeed / 100);
  let vx = Math.cos(radians) * launchSpeed;
  let vy = -Math.sin(radians) * launchSpeed;
  let x = shooter.positionX;
  let y = shooter.positionY - PLAYER_RENDER_HEIGHT;
  const trajectory: TerrainPoint[] = [{ x, y }];
  let impactX = x;
  let impactY = y;

  for (let step = 0; step < 240; step += 1) {
    x += vx * PROJECTILE_DT;
    y += vy * PROJECTILE_DT;
    if (FIREBALL.usesGravity) {
      vy += match.gravity * FIREBALL.gravityWeight * PROJECTILE_DT;
    }

    const boundedX = clamp(x, 0, match.terrain.width);
    const boundedY = clamp(y, 0, match.terrain.height + 40);

    if (step % 2 === 0) {
      trajectory.push({
        x: boundedX,
        y: boundedY,
      });
    }

    const hitPlayer = match.players.find((player) => {
      if (!player.isAlive || player.id === shooterId) {
        return false;
      }

      const playerCenterY = player.positionY - PLAYER_RENDER_HEIGHT;
      return (
        distanceBetween(boundedX, boundedY, player.positionX, playerCenterY) <=
        PLAYER_HIT_RADIUS
      );
    });

    const terrainSurfaceY = getTerrainSurfaceY(match.terrain, boundedX);
    const hitTerrain = boundedY >= terrainSurfaceY;
    const outOfBounds =
      x < 0 || x > match.terrain.width || y > match.terrain.height + 30;

    if (hitPlayer || hitTerrain || outOfBounds) {
      impactX = boundedX;
      impactY = hitPlayer ? boundedY : Math.min(boundedY, terrainSurfaceY);
      break;
    }
  }

  return {
    impactX,
    impactY,
    trajectory,
  };
}
