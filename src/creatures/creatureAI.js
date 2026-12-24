// Intelligent Combat AI, Status Effects, Boss Phase Machine & Damage Resolver for AETHER BREACH
// Exports createCreature, updateCreature, applyDamageToCreature, and re-exports getCreatureHitZones.

import { clamp, lerp, angleWrap, v3DistXZ, v3Norm, v3Sub } from '../core/math.js';
import { SPECIES, TYPE_COLORS, TYPES, getEffectiveness } from './species.js';
import { getCreatureHitZones } from './meshFactory.js';

export { getCreatureHitZones };

let _nextUid = 1;

/**
 * Spawns a live creature instance with stats, animation state, timers, and shiny/wave scaling.
 */
export function createCreature(speciesId, pos, opts = {}) {
  const sp = SPECIES[speciesId] || SPECIES.lucario;
  const waveScale = opts.waveScale ?? 1.0;
  const shiny = opts.shiny ?? (Math.random() < (opts.shinyChance ?? 0.04));
  const maxHp = Math.round(sp.hp * waveScale * (shiny ? 1.18 : 1.0));
  const flyHeight = sp.flyHeight || 0;

  return {
    uid: _nextUid++,
    id: `${sp.id}_${_nextUid}`,
    species: sp,
    speciesId: sp.id,
    pos: [pos[0], (pos[1] ?? 0) + flyHeight, pos[2]],
    vel: [0, 0, 0],
    yaw: opts.yaw ?? Math.random() * Math.PI * 2,
    radius: (sp.tier === 'boss' || sp.tier === 'legendary' ? 0.95 : 0.62) * (sp.scale || 1),
    hp: maxHp,
    maxHp,
    stamina: sp.stamina || 100,
    speed: sp.speed * (1 + (waveScale - 1) * 0.08),
    shiny,
    waveScale,
    phase: 1,
    // AI state machine: 'approach' | 'strafe' | 'telegraph' | 'attack' | 'lunge' | 'retreat' | 'dazed' | 'stagger' | 'capturing' | 'captured' | 'dead'
    state: 'approach',
    stateTimer: 0,
    attackCooldown: 0.7 + Math.random() * (sp.attackCooldown * 0.65),
    attackWindup: 0,
    hasFiredAttack: false,
    strafeDir: Math.random() < 0.5 ? -1 : 1,
    strafeTimer: 1.5 + Math.random() * 2.2,
    teleportCooldown: 3.5 + Math.random() * 2.5,
    lungeDir: [0, 0, 1],
    // Animation & visual feedback
    animTime: Math.random() * 10,
    animSeed: Math.random() * Math.PI * 2,
    blinkTimer: Math.random() * 3.2,
    hitFlash: 0,
    staggerMeter: 0,
    staggerThreshold: sp.tier === 'legendary' ? 220 : (sp.tier === 'boss' ? 145 : (sp.tier === 'elite' ? 75 : 42)),
    captureProgress: 0,
    footstepAccum: 0,
    // Elemental status timers (seconds remaining)
    status: {
      burn: 0,
      shock: 0,
      freeze: 0,
      poison: 0,
      dotTick: 0,
    },
    targetAlt: flyHeight,
    dazedOnce: false,
    damageMult: waveScale * (shiny ? 1.15 : 1.0),
  };
}

function emitStatusParticles(c, particles, time) {
  if (!particles || !c.status) return;
  const s = c.species.scale || 1;
  if (c.status.burn > 0 && Math.random() < 0.45) {
    particles.spawn({
      x: c.pos[0] + (Math.random() - 0.5) * c.radius,
      y: c.pos[1] + Math.random() * s * 1.2,
      z: c.pos[2] + (Math.random() - 0.5) * c.radius,
      vx: (Math.random() - 0.5) * 0.8,
      vy: 2.2 + Math.random() * 1.8,
      vz: (Math.random() - 0.5) * 0.8,
      life: 0.45, size: 0.18, sizeEnd: 0.03,
      r: 1.4, g: 0.52, b: 0.10, a: 1.1, shape: 0, gravity: -1,
    });
  }
  if (c.status.shock > 0 && Math.random() < 0.4) {
    particles.spawn({
      x: c.pos[0] + (Math.random() - 0.5) * c.radius * 1.3,
      y: c.pos[1] + 0.3 + Math.random() * s * 1.2,
      z: c.pos[2] + (Math.random() - 0.5) * c.radius * 1.3,
      vx: (Math.random() - 0.5) * 3.5,
      vy: (Math.random() - 0.5) * 3.5,
      vz: (Math.random() - 0.5) * 3.5,
      life: 0.16, size: 0.14, sizeEnd: 0.02,
      r: 0.45, g: 1.35, b: 1.5, a: 1.3, shape: 2, stretch: 2.2,
    });
  }
  if (c.status.freeze > 0 && Math.random() < 0.32) {
    particles.spawn({
      x: c.pos[0] + (Math.random() - 0.5) * c.radius,
      y: c.pos[1] + 0.2 + Math.random() * s * 1.1,
      z: c.pos[2] + (Math.random() - 0.5) * c.radius,
      vx: (Math.random() - 0.5) * 0.5,
      vy: -0.6 + Math.sin(time * 3) * 0.2,
      vz: (Math.random() - 0.5) * 0.5,
      life: 0.55, size: 0.14, sizeEnd: 0.05,
      r: 0.58, g: 0.92, b: 1.4, a: 1.0, shape: 0,
    });
  }
  if (c.status.poison > 0 && Math.random() < 0.32) {
    particles.spawn({
      x: c.pos[0] + (Math.random() - 0.5) * c.radius,
      y: c.pos[1] + 0.3 + Math.random() * s,
      z: c.pos[2] + (Math.random() - 0.5) * c.radius,
      vx: (Math.random() - 0.5) * 0.7,
      vy: 1.0 + Math.random() * 0.8,
      vz: (Math.random() - 0.5) * 0.7,
      life: 0.55, size: 0.16, sizeEnd: 0.04,
      r: 0.92, g: 0.34, b: 1.25, a: 0.95, shape: 3,
    });
  }
}

function tickBossPhases(c, particles, onBossPhase) {
  const sp = c.species;
  if (sp.tier !== 'boss' && sp.tier !== 'legendary') return;
  const hpRatio = c.hp / Math.max(1, c.maxHp);
  const col = TYPE_COLORS[sp.types[0]] || sp.emissive;

  if (c.phase === 1 && hpRatio <= 0.65) {
    c.phase = 2;
    c.state = 'stagger';
    c.stateTimer = 0.65;
    c.hitFlash = 0.9;
    if (particles) {
      particles.burst(c.pos[0], c.pos[1] + sp.scale * 1.1, c.pos[2], 32, col, 10, 0.34, 0.65, 2, 2);
      particles.ring(c.pos[0], c.pos[1] + 0.35, c.pos[2], col, 0.5, 6.8, 0.55);
    }
    onBossPhase?.(c, 2);
  } else if (c.phase === 2 && hpRatio <= 0.30) {
    c.phase = 3;
    c.state = 'stagger';
    c.stateTimer = 0.85;
    c.hitFlash = 1.0;
    if (particles) {
      particles.burst(c.pos[0], c.pos[1] + sp.scale * 1.1, c.pos[2], 44, [1.0, 0.32, 0.25], 12.5, 0.38, 0.75, 1.5, 2);
      particles.ring(c.pos[0], c.pos[1] + 0.4, c.pos[2], [1.0, 0.45, 0.18], 0.5, 8.6, 0.65);
      particles.ring(c.pos[0], c.pos[1] + 1.4, c.pos[2], col, 0.4, 7.2, 0.55);
    }
    onBossPhase?.(c, 3);
  }
}

/**
 * Updates creature AI, boids separation steering, world collision sliding,
 * flying/hover altitude, boss phase transitions, and elemental status ticking.
 */
export function updateCreature(c, dt, ctx = {}) {
  if (!c || c.state === 'dead' || c.state === 'captured') return;

  const {
    playerPos = [0, 0, 0],
    time = 0,
    creatures = [],
    world = null,
    onAttack = null,
    onFootstep = null,
    onBossPhase = null,
    particles = null,
  } = ctx;

  // Decay visual timers
  c.hitFlash = Math.max(0, c.hitFlash - dt * 4.2);
  c.blinkTimer = (c.blinkTimer || 0) + dt;
  c.stateTimer += dt;
  c.attackCooldown = Math.max(0, c.attackCooldown - dt);
  c.teleportCooldown = Math.max(0, c.teleportCooldown - dt);
  c.staggerMeter = Math.max(0, c.staggerMeter - dt * 8.0);

  // While being sucked into a capture ball, freeze combat movement
  if (c.state === 'capturing') {
    c.animTime += dt * 4.0;
    return;
  }

  // Shiny sparkle aura
  if (c.shiny && particles && Math.random() < 0.14) {
    const s = c.species.scale || 1;
    particles.spawn({
      x: c.pos[0] + (Math.random() - 0.5) * c.radius * 1.6,
      y: c.pos[1] + Math.random() * s * 1.6,
      z: c.pos[2] + (Math.random() - 0.5) * c.radius * 1.6,
      vx: (Math.random() - 0.5) * 0.6,
      vy: 0.7 + Math.random() * 0.9,
      vz: (Math.random() - 0.5) * 0.6,
      life: 0.55, size: 0.18, sizeEnd: 0.02,
      r: 1.5, g: 1.32, b: 0.42, a: 1.25, shape: 2,
    });
  }

  // Tick elemental statuses (Burn, Shock, Freeze, Poison)
  let speedMult = 1.0;
  let cdMult = 1.0;
  if (c.status) {
    c.status.burn   = Math.max(0, c.status.burn - dt);
    c.status.shock  = Math.max(0, c.status.shock - dt);
    c.status.freeze = Math.max(0, c.status.freeze - dt);
    c.status.poison = Math.max(0, c.status.poison - dt);
    c.status.dotTick += dt;

    if (c.status.freeze > 0) { speedMult *= 0.38; cdMult *= 1.55; }
    if (c.status.shock > 0)  { speedMult *= 0.58; cdMult *= 1.30; }

    if (c.status.dotTick >= 0.55) {
      c.status.dotTick = 0;
      let dot = 0;
      if (c.status.burn > 0)   dot += Math.max(3, Math.round(c.maxHp * 0.024));
      if (c.status.poison > 0) dot += Math.max(2, Math.round(c.maxHp * 0.020));
      if (dot > 0) {
        c.hp = Math.max(1, c.hp - dot); // DoT leaves 1 HP so player gets satisfying finisher/capture!
        tickBossPhases(c, particles, onBossPhase);
      }
    }
    emitStatusParticles(c, particles, time);
  }

  // Phase enrage speed/cooldown bonuses
  const phaseSpeed = c.phase >= 3 ? 1.32 : (c.phase >= 2 ? 1.16 : 1.0);
  const phaseCd    = c.phase >= 3 ? 0.62 : (c.phase >= 2 ? 0.78 : 1.0);
  const effSpeed = c.speed * speedMult * phaseSpeed;

  // Player vector & distance
  const dx = playerPos[0] - c.pos[0];
  const dz = playerPos[2] - c.pos[2];
  const dist = Math.hypot(dx, dz) || 0.001;
  const dirX = dx / dist;
  const dirZ = dz / dist;
  const targetYaw = Math.atan2(dx, dz);

  // Smooth turn toward player unless mid-lunge
  if (c.state !== 'lunge' && c.state !== 'dazed') {
    const turnSpeed = c.state === 'telegraph' ? 7.5 : 5.2;
    const diff = angleWrap(targetYaw - c.yaw);
    c.yaw = angleWrap(c.yaw + diff * Math.min(1, turnSpeed * dt));
  }

  // Boids separation steering so packs fan out organically!
  let sepX = 0, sepZ = 0;
  for (let i = 0; i < creatures.length; i++) {
    const o = creatures[i];
    if (!o || o === c || o.state === 'dead' || o.state === 'captured') continue;
    const ox = c.pos[0] - o.pos[0];
    const oz = c.pos[2] - o.pos[2];
    const dSq = ox * ox + oz * oz;
    const minSep = (c.radius + o.radius) * 1.45;
    if (dSq > 0.0001 && dSq < minSep * minSep) {
      const d = Math.sqrt(dSq);
      const push = (minSep - d) / minSep;
      sepX += (ox / d) * push * 4.5;
      sepZ += (oz / d) * push * 4.5;
    }
  }

  // Flip strafe direction occasionally
  c.strafeTimer -= dt;
  if (c.strafeTimer <= 0) {
    c.strafeDir *= -1;
    c.strafeTimer = 1.6 + Math.random() * 2.4;
  }

  // Desired horizontal velocity
  let moveX = 0, moveZ = 0;
  const sp = c.species;
  const idealMin = sp.attackMode === 'scythe_charge' ? 5.5 : 9.0;
  const idealMax = Math.max(idealMin + 5.0, (sp.attackRange || 20) * 0.72);

  // Low HP triggers brief wobble / dazed catch window once!
  if (!c.dazedOnce && c.hp > 0 && c.hp / Math.max(1, c.maxHp) < 0.24 && c.state !== 'stagger' && c.state !== 'dazed') {
    c.dazedOnce = true;
    c.state = 'dazed';
    c.stateTimer = 0;
    c.attackWindup = 0;
  }

  // Lucario agile aura-step dash!
  if (sp.id === 'lucario' && c.teleportCooldown <= 0 && c.state === 'strafe' && dist > 6) {
    c.teleportCooldown = c.phase >= 2 ? 4.2 : 6.0;
    if (particles) particles.burst(c.pos[0], c.pos[1] + 1.0, c.pos[2], 14, [0.58, 0.22, 1.0], 5.5, 0.28, 0.38, 0, 0);
    const ang = Math.atan2(c.pos[2] - playerPos[2], c.pos[0] - playerPos[0]) + (Math.random() < 0.5 ? 1.15 : -1.15);
    const rDist = clamp(dist * 0.75, 8, 16);
    c.pos[0] = playerPos[0] + Math.cos(ang) * rDist;
    c.pos[2] = playerPos[2] + Math.sin(ang) * rDist;
    if (particles) particles.burst(c.pos[0], c.pos[1] + 1.0, c.pos[2], 16, [0.85, 0.22, 0.65], 5.5, 0.26, 0.38, 0, 0);
  }

  switch (c.state) {
    case 'dazed': {
      // Wobble in place — huge capture window!
      if (c.stateTimer >= 3.2) {
        c.state = 'approach';
        c.stateTimer = 0;
      }
      break;
    }

    case 'stagger': {
      if (c.stateTimer >= 0.55) {
        c.state = 'approach';
        c.stateTimer = 0;
      }
      break;
    }

    case 'approach': {
      const sideX = -dirZ * c.strafeDir;
      const sideZ = dirX * c.strafeDir;
      moveX = dirX * effSpeed + sideX * effSpeed * 0.24 + sepX;
      moveZ = dirZ * effSpeed + sideZ * effSpeed * 0.24 + sepZ;
      if (dist <= idealMax) {
        c.state = 'strafe';
        c.stateTimer = 0;
      }
      break;
    }

    case 'strafe': {
      const sideX = -dirZ * c.strafeDir;
      const sideZ = dirX * c.strafeDir;
      const pull = dist < idealMin ? -0.65 : (dist > idealMax ? 0.65 : 0);
      moveX = sideX * effSpeed * 0.85 + dirX * effSpeed * pull + sepX;
      moveZ = sideZ * effSpeed * 0.85 + dirZ * effSpeed * pull + sepZ;

      if (c.attackCooldown <= 0 && dist <= (sp.attackRange || 22)) {
        c.state = 'telegraph';
        c.stateTimer = 0;
        c.attackWindup = 0;
        c.hasFiredAttack = false;
        // Blastoise sometimes retreats defensively into its shell
        if (sp.id === 'blastoise' && c.hp / c.maxHp < 0.5 && Math.random() < 0.22) {
          c.state = 'retreat';
          c.stateTimer = 0;
        }
      }
      break;
    }

    case 'retreat': {
      moveX = -dirX * effSpeed * 0.85 + sepX;
      moveZ = -dirZ * effSpeed * 0.85 + sepZ;
      if (c.stateTimer >= 1.5) {
        c.state = 'strafe';
        c.stateTimer = 0;
      }
      break;
    }

    case 'telegraph': {
      const windupDur = sp.tier === 'legendary' ? 0.78 : (sp.tier === 'boss' ? 0.72 : 0.58);
      c.attackWindup = clamp(c.stateTimer / windupDur, 0, 1);
      // Slight slow track step
      moveX = sepX * 0.35;
      moveZ = sepZ * 0.35;
      if (c.stateTimer >= windupDur) {
        c.attackWindup = 1;
        if (sp.attackMode === 'scythe_charge' || (sp.id === 'lucario' && Math.random() < 0.45)) {
          c.state = 'lunge';
          c.stateTimer = 0;
          c.hasFiredAttack = false;
          c.lungeDir = [dirX, 0, dirZ];
        } else {
          c.state = 'attack';
          c.stateTimer = 0;
          c.hasFiredAttack = false;
        }
      }
      break;
    }

    case 'lunge': {
      const lungeSpd = effSpeed * 2.75;
      moveX = c.lungeDir[0] * lungeSpd;
      moveZ = c.lungeDir[2] * lungeSpd;
      if (!c.hasFiredAttack && dist < c.radius + 2.2) {
        c.hasFiredAttack = true;
        const aimDir = v3Norm(v3Sub([playerPos[0], playerPos[1] + 1.1, playerPos[2]], [c.pos[0], c.pos[1] + 1.0, c.pos[2]]));
        onAttack?.(c, sp.attackMode, aimDir, sp.attackDamage * c.damageMult);
      }
      if (c.stateTimer >= 0.48) {
        c.attackCooldown = sp.attackCooldown * phaseCd * cdMult * (0.88 + Math.random() * 0.25);
        c.attackWindup = 0;
        c.state = 'strafe';
        c.stateTimer = 0;
      }
      break;
    }

    case 'attack': {
      if (!c.hasFiredAttack) {
        c.hasFiredAttack = true;
        const originY = c.pos[1] + sp.scale * 1.05;
        const aimDir = v3Norm(v3Sub([playerPos[0], playerPos[1] + 1.18, playerPos[2]], [c.pos[0], originY, c.pos[2]]));
        onAttack?.(c, sp.attackMode, aimDir, sp.attackDamage * c.damageMult);
      }
      if (c.stateTimer >= 0.34) {
        c.attackCooldown = sp.attackCooldown * phaseCd * cdMult * (0.88 + Math.random() * 0.28);
        c.attackWindup = 0;
        c.state = 'strafe';
        c.stateTimer = 0;
      }
      break;
    }

    default:
      c.state = 'approach';
      break;
  }

  // Smooth velocity blending
  const accel = c.state === 'lunge' ? 14 : 6.5;
  c.vel[0] = lerp(c.vel[0], moveX, Math.min(1, accel * dt));
  c.vel[2] = lerp(c.vel[2], moveZ, Math.min(1, accel * dt));

  c.pos[0] += c.vel[0] * dt;
  c.pos[2] += c.vel[2] * dt;

  // World circle collision sliding
  if (world && typeof world.resolveCircleCollision === 'function') {
    world.resolveCircleCollision(c.pos, c.radius);
  }

  // Ground height clamping & smooth hover/flying altitude
  const groundY = (world && typeof world.getGroundHeight === 'function')
    ? world.getGroundHeight(c.pos[0], c.pos[2])
    : 0;
  const hoverOffset = sp.hover
    ? (sp.flyHeight || 1.4) + Math.sin(time * 2.2 + c.animSeed) * 0.35 + (c.phase >= 2 ? 0.5 : 0)
    : 0;
  const desiredY = groundY + hoverOffset;
  c.pos[1] = lerp(c.pos[1], desiredY, Math.min(1, (sp.hover ? 3.5 : 14) * dt));

  // Sync locomotion stride animation & footstep callbacks
  const hSpeed = Math.hypot(c.vel[0], c.vel[2]);
  c.animTime += dt * (2.2 + hSpeed * 1.45);
  if (!sp.hover && hSpeed > 1.2) {
    c.footstepAccum += dt * hSpeed;
    if (c.footstepAccum >= 3.6) {
      c.footstepAccum = 0;
      onFootstep?.(c, c.pos);
    }
  }
}

/**
 * Applies damage to a creature with hit-zone multipliers, elemental effectiveness,
 * status effect chance, hit-flash, stagger buildup, and boss phase checks.
 * Returns { actualDamage, eff, crit, killed, staggered }.
 */
export function applyDamageToCreature(c, amount, hitPart = 'body', attackType = null, ctx = {}) {
  if (!c || c.state === 'dead' || c.state === 'captured') {
    return { actualDamage: 0, eff: 1.0, crit: false, killed: false, staggered: false };
  }

  const { particles = null, audio = null, onBossPhase = null } = ctx;
  const eff = attackType ? getEffectiveness(attackType, c.species.types) : 1.0;

  let zoneMult = 1.0;
  if (hitPart === 'head') zoneMult = 1.75;
  else if (hitPart === 'weak') zoneMult = 1.9;
  else if (hitPart === 'armor') zoneMult = 0.65;

  const crit = hitPart === 'head' || hitPart === 'weak';
  const actualDamage = Math.max(1, Math.round(amount * eff * zoneMult));

  c.hp = Math.max(0, c.hp - actualDamage);
  c.hitFlash = crit ? 1.0 : 0.72;

  // Inflict elemental status effects!
  if (c.status && attackType) {
    if (attackType === TYPES.FIRE && Math.random() < 0.34)     c.status.burn = Math.max(c.status.burn, 4.0);
    if (attackType === TYPES.ELECTRIC && Math.random() < 0.32) c.status.shock = Math.max(c.status.shock, 2.8);
    if (attackType === TYPES.ICE && Math.random() < 0.36)      c.status.freeze = Math.max(c.status.freeze, 3.6);
    if ((attackType === TYPES.GRASS || attackType === TYPES.GHOST) && Math.random() < 0.28) {
      c.status.poison = Math.max(c.status.poison, 4.5);
    }
  }

  // Stagger buildup
  let staggered = false;
  c.staggerMeter += actualDamage * (crit ? 1.4 : 0.9);
  if (c.staggerMeter >= c.staggerThreshold && c.hp > 0 && c.state !== 'capturing') {
    c.staggerMeter = 0;
    staggered = true;
    c.state = 'stagger';
    c.stateTimer = 0;
    c.attackWindup = 0;
  }

  // Check boss phase transitions
  if (c.hp > 0) {
    tickBossPhases(c, particles, onBossPhase);
  }

  // Check kill
  let killed = false;
  if (c.hp <= 0) {
    killed = true;
    c.state = 'dead';
    c.stateTimer = 0;
    if (particles) {
      const col = TYPE_COLORS[c.species.types[0]] || c.species.emissive;
      const isBoss = c.species.tier === 'boss' || c.species.tier === 'legendary';
      particles.burst(c.pos[0], c.pos[1] + c.species.scale * 0.9, c.pos[2], isBoss ? 48 : 24, col, isBoss ? 11 : 7.5, isBoss ? 0.36 : 0.26, 0.65, 4, 2);
      particles.ring(c.pos[0], c.pos[1] + 0.5, c.pos[2], col, 0.4, isBoss ? 7.5 : 3.8, 0.48);
    }
    audio?.playCreatureDefeat?.(c.pos, c.species.tier);
  } else {
    audio?.playCreatureHit?.(c.pos, crit, eff);
  }

  return { actualDamage, eff, crit, killed, staggered };
}
