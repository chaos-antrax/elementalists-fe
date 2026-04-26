export type SpellId = "fireball" | "lightning" | "eruption" | "shield";

export interface SpellPresentation {
  id: SpellId;
  name: string;
  isProjectile: boolean;
  usesGravity: boolean;
  gravityWeight: number;
  hasAreaOfEffect: boolean;
  areaOfEffectRadius: number;
  isBlockable: boolean;
}

export const SPELL_PRESENTATION: Record<SpellId, SpellPresentation> = {
  fireball: {
    id: "fireball",
    name: "Fireball",
    isProjectile: true,
    usesGravity: true,
    gravityWeight: 12,
    hasAreaOfEffect: true,
    areaOfEffectRadius: 68,
    isBlockable: true,
  },
  lightning: {
    id: "lightning",
    name: "Lightning Bolt",
    isProjectile: false,
    usesGravity: false,
    gravityWeight: 0,
    hasAreaOfEffect: false,
    areaOfEffectRadius: 0,
    isBlockable: false,
  },
  eruption: {
    id: "eruption",
    name: "Eruption",
    isProjectile: false,
    usesGravity: false,
    gravityWeight: 0,
    hasAreaOfEffect: true,
    areaOfEffectRadius: 80,
    isBlockable: false,
  },
  shield: {
    id: "shield",
    name: "Shield",
    isProjectile: false,
    usesGravity: false,
    gravityWeight: 0,
    hasAreaOfEffect: false,
    areaOfEffectRadius: 0,
    isBlockable: false,
  },
};

export function getSpellPresentation(spellId: string) {
  return SPELL_PRESENTATION[spellId as SpellId] ?? null;
}
