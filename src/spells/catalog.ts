export type SpellId = "fireball" | "lightning" | "eruption" | "shield";

export interface SpellPresentation {
  id: SpellId;
  name: string;
  description: string;
  isImplemented: boolean;
  isProjectile: boolean;
  usesGravity: boolean;
  gravityWeight: number;
  usesAimAngle: boolean;
  usesPower: boolean;
  usesTargetX: boolean;
  targetingMode: "ballistic-arc" | "point-select" | "ground-line" | "directional-barrier";
  hasAreaOfEffect: boolean;
  areaOfEffectRadius: number;
  isTerrainAffected: boolean;
  terrainBreakValue: number;
  isBlockable: boolean;
  impactDisplayRadius: number;
}

export const SPELL_PRESENTATION: Record<SpellId, SpellPresentation> = {
  fireball: {
    id: "fireball",
    name: "Fireball",
    description: "Arcing explosive projectile",
    isImplemented: true,
    isProjectile: true,
    usesGravity: true,
    gravityWeight: 12,
    usesAimAngle: true,
    usesPower: true,
    usesTargetX: true,
    targetingMode: "ballistic-arc",
    hasAreaOfEffect: true,
    areaOfEffectRadius: 54,
    isTerrainAffected: true,
    terrainBreakValue: 54,
    isBlockable: true,
    impactDisplayRadius: 54,
  },
  lightning: {
    id: "lightning",
    name: "Lightning Bolt",
    description: "Instant strike at the clicked point",
    isImplemented: true,
    isProjectile: false,
    usesGravity: false,
    gravityWeight: 0,
    usesAimAngle: false,
    usesPower: false,
    usesTargetX: true,
    targetingMode: "point-select",
    hasAreaOfEffect: true,
    areaOfEffectRadius: 24,
    isTerrainAffected: true,
    terrainBreakValue: 36,
    isBlockable: true,
    impactDisplayRadius: 28,
  },
  eruption: {
    id: "eruption",
    name: "Eruption",
    description: "Ground burst that scorches a short area",
    isImplemented: true,
    isProjectile: false,
    usesGravity: false,
    gravityWeight: 0,
    usesAimAngle: false,
    usesPower: false,
    usesTargetX: true,
    targetingMode: "ground-line",
    hasAreaOfEffect: true,
    areaOfEffectRadius: 80,
    isTerrainAffected: false,
    terrainBreakValue: 0,
    isBlockable: false,
    impactDisplayRadius: 80,
  },
  shield: {
    id: "shield",
    name: "Shield",
    description: "Placeable mid-air barrier that blocks projectile spells",
    isImplemented: true,
    isProjectile: false,
    usesGravity: false,
    gravityWeight: 0,
    usesAimAngle: false,
    usesPower: false,
    usesTargetX: true,
    targetingMode: "directional-barrier",
    hasAreaOfEffect: false,
    areaOfEffectRadius: 0,
    isTerrainAffected: false,
    terrainBreakValue: 0,
    isBlockable: false,
    impactDisplayRadius: 0,
  },
};

export function getSpellPresentation(spellId: string) {
  return SPELL_PRESENTATION[spellId as SpellId] ?? null;
}

export const SPELL_ORDER: SpellId[] = ["fireball", "lightning", "eruption", "shield"];
