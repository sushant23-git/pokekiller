// Elemental Type Chart & Species Registry for AETHER BREACH
// Active Roster (4 iconic 3D GLB Pokémon from Pokemon-3D-api/assets):
//   - Charizard (#006) — Fire / Flying
//   - Lucario   (#448) — Fighting / Steel
//   - Blastoise (#009) — Water
//   - Venusaur  (#003) — Grass / Poison

export const TYPES = {
  ELECTRIC: 'electric',
  FIRE:     'fire',
  WATER:    'water',
  GRASS:    'grass',
  GHOST:    'ghost',
  FIGHTING: 'fighting',
  DRAGON:   'dragon',
  ICE:      'ice',
  PSYCHIC:  'psychic',
  ROCK:     'rock',
  GROUND:   'ground',
  FLYING:   'flying',
  STEEL:    'steel',
  POISON:   'poison',
};

export const TYPE_COLORS = {
  [TYPES.ELECTRIC]: [1.0,  0.86, 0.16],
  [TYPES.FIRE]:     [1.0,  0.38, 0.10],
  [TYPES.WATER]:    [0.18, 0.62, 1.0],
  [TYPES.GRASS]:    [0.26, 0.88, 0.34],
  [TYPES.GHOST]:    [0.62, 0.30, 0.96],
  [TYPES.FIGHTING]: [0.92, 0.32, 0.22],
  [TYPES.DRAGON]:   [0.44, 0.36, 1.0],
  [TYPES.ICE]:      [0.48, 0.92, 1.0],
  [TYPES.PSYCHIC]:  [0.98, 0.34, 0.78],
  [TYPES.ROCK]:     [0.72, 0.62, 0.44],
  [TYPES.GROUND]:   [0.82, 0.64, 0.34],
  [TYPES.FLYING]:   [0.56, 0.74, 1.0],
  [TYPES.STEEL]:    [0.74, 0.80, 0.88],
  [TYPES.POISON]:   [0.70, 0.32, 0.88],
};

export const TYPE_LABELS = {
  [TYPES.ELECTRIC]: 'ELECTRIC',
  [TYPES.FIRE]:     'FIRE',
  [TYPES.WATER]:    'WATER',
  [TYPES.GRASS]:    'GRASS',
  [TYPES.GHOST]:    'GHOST',
  [TYPES.FIGHTING]: 'FIGHTING',
  [TYPES.DRAGON]:   'DRAGON',
  [TYPES.ICE]:      'ICE',
  [TYPES.PSYCHIC]:  'PSYCHIC',
  [TYPES.ROCK]:     'ROCK',
  [TYPES.GROUND]:   'GROUND',
  [TYPES.FLYING]:   'FLYING',
  [TYPES.STEEL]:    'STEEL',
  [TYPES.POISON]:   'POISON',
};

const SUPER_EFFECTIVE = {
  [TYPES.ELECTRIC]: [TYPES.WATER, TYPES.FLYING],
  [TYPES.FIRE]:     [TYPES.GRASS, TYPES.ICE, TYPES.STEEL],
  [TYPES.WATER]:    [TYPES.FIRE, TYPES.ROCK, TYPES.GROUND],
  [TYPES.GRASS]:    [TYPES.WATER, TYPES.ROCK, TYPES.GROUND],
  [TYPES.ICE]:      [TYPES.GRASS, TYPES.DRAGON, TYPES.FLYING, TYPES.GROUND],
  [TYPES.FIGHTING]: [TYPES.ROCK, TYPES.ICE, TYPES.STEEL],
  [TYPES.ROCK]:     [TYPES.FIRE, TYPES.ICE, TYPES.FLYING],
  [TYPES.GROUND]:   [TYPES.FIRE, TYPES.ELECTRIC, TYPES.ROCK, TYPES.STEEL],
};

const RESISTED = {
  [TYPES.ELECTRIC]: [TYPES.GRASS, TYPES.ELECTRIC, TYPES.DRAGON],
  [TYPES.FIRE]:     [TYPES.FIRE, TYPES.WATER, TYPES.ROCK, TYPES.DRAGON],
  [TYPES.WATER]:    [TYPES.WATER, TYPES.GRASS, TYPES.DRAGON],
  [TYPES.GRASS]:    [TYPES.FIRE, TYPES.GRASS, TYPES.DRAGON, TYPES.FLYING, TYPES.POISON, TYPES.STEEL],
  [TYPES.ICE]:      [TYPES.FIRE, TYPES.WATER, TYPES.ICE, TYPES.STEEL],
};

/**
 * Computes elemental multiplier:
 *   1.75 (Super Effective), 0.6 (Resisted), or 1.0 (Normal).
 */
export function getEffectiveness(attackType, defenderTypes) {
  if (!attackType || !defenderTypes?.length) return 1.0;
  let score = 0;
  const se = SUPER_EFFECTIVE[attackType] || [];
  const rs = RESISTED[attackType] || [];
  for (const dt of defenderTypes) {
    if (se.includes(dt)) score += 1;
    else if (rs.includes(dt)) score -= 1;
  }
  if (score > 0) return 1.75;
  if (score < 0) return 0.6;
  return 1.0;
}

export const SPECIES = {
  charizard: {
    id: 'charizard',
    name: 'Charizard',
    code: '#006',
    types: [TYPES.FIRE, TYPES.FLYING],
    tier: 'boss',
    hp: 380,
    stamina: 140,
    speed: 4.8,
    scale: 1.55,
    score: 1200,
    catchBase: 0.34,
    weakHint: 'ELECTRIC · WATER · ROCK',
    attackMode: 'fire_volley',
    attackCooldown: 2.0,
    attackRange: 34,
    attackDamage: 16,
    colorPrimary: [0.92, 0.38, 0.12],
    colorSecondary: [0.96, 0.84, 0.56],
    colorAccent: [0.12, 0.56, 0.58],
    emissive: [1.0, 0.45, 0.12],
    material: 'scale',
    biomes: [0, 3, 4],
    hover: true,
    flyHeight: 0.55,
    shinyBonus: 3.0,
  },

  lucario: {
    id: 'lucario',
    name: 'Lucario',
    code: '#448',
    types: [TYPES.FIGHTING, TYPES.STEEL],
    tier: 'elite',
    hp: 195,
    stamina: 130,
    speed: 6.2,
    scale: 1.15,
    score: 650,
    catchBase: 0.44,
    weakHint: 'FIRE · FIGHTING · GROUND',
    attackMode: 'aura_sphere',
    attackCooldown: 1.9,
    attackRange: 28,
    attackDamage: 12,
    colorPrimary: [0.16, 0.42, 0.88],
    colorSecondary: [0.12, 0.14, 0.18],
    colorAccent: [0.94, 0.86, 0.62],
    emissive: [0.28, 0.72, 1.0],
    material: 'fur',
    biomes: [0, 1, 2, 3, 4],
    shinyBonus: 3.0,
  },

  blastoise: {
    id: 'blastoise',
    name: 'Blastoise',
    code: '#009',
    types: [TYPES.WATER],
    tier: 'elite',
    hp: 255,
    stamina: 120,
    speed: 3.9,
    scale: 1.32,
    score: 780,
    catchBase: 0.40,
    weakHint: 'ELECTRIC · GRASS',
    attackMode: 'hydro_cannon',
    attackCooldown: 2.35,
    attackRange: 30,
    attackDamage: 14,
    colorPrimary: [0.18, 0.50, 0.86],
    colorSecondary: [0.46, 0.28, 0.14],
    colorAccent: [0.92, 0.86, 0.66],
    emissive: [0.25, 0.78, 1.0],
    material: 'scale',
    biomes: [0, 1, 2, 3],
    shinyBonus: 3.0,
  },

  venusaur: {
    id: 'venusaur',
    name: 'Venusaur',
    code: '#003',
    types: [TYPES.GRASS, TYPES.POISON],
    tier: 'elite',
    hp: 270,
    stamina: 115,
    speed: 3.7,
    scale: 1.35,
    score: 820,
    catchBase: 0.39,
    weakHint: 'FIRE · ICE · FLYING',
    attackMode: 'spore_bomb',
    attackCooldown: 2.45,
    attackRange: 28,
    attackDamage: 13,
    colorPrimary: [0.18, 0.62, 0.56],
    colorSecondary: [0.88, 0.26, 0.40],
    colorAccent: [0.28, 0.74, 0.26],
    emissive: [0.42, 0.95, 0.42],
    material: 'scale',
    biomes: [0, 1, 2, 3],
    shinyBonus: 3.0,
  },
};

export const SPECIES_LIST = Object.values(SPECIES);

export function getShinyColors(species) {
  return {
    primary:   species.colorPrimary,
    secondary: species.colorSecondary,
    accent:    [1.0, 0.86, 0.26],
    emissive:  [1.0, 0.86, 0.28],
  };
}
