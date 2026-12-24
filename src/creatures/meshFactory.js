// Real 3D Pokémon GLB Renderer & Hit-Zone System for AETHER BREACH
// Renders ONLY the 4 authentic textured 3D GLB models from Pokemon-3D-api/assets:
//   Charizard (#006), Lucario (#448), Blastoise (#009), Venusaur (#003) + Shiny GLBs!
// Includes procedural breathing, walk hop, attack lunge lean, hovering flight,
// stagger/dizzy wobble, capture ball suction shrink, shiny golden rim, and hit flashes.

import { MAT } from '../engine/textures.js';
import { m4Create, m4TRS, clamp } from '../core/math.js';
import { TYPE_COLORS } from './species.js';
import { loadGLBModel } from '../engine/gltfLoader.js';

const glbModels = new Map();
const GLB_HEIGHTS = {
  charizard: 3.45,
  lucario:   2.15,
  blastoise: 2.55,
  venusaur:  2.55,
};
const ROSTER_IDS = Object.keys(GLB_HEIGHTS);

let _glbStarted = false;
function preloadCreatureGLBs(renderer) {
  if (_glbStarted || !renderer?.device) return;
  _glbStarted = true;
  for (const id of ROSTER_IDS) {
    const h = GLB_HEIGHTS[id];
    loadGLBModel(renderer, `./assets/models/${id}.glb`, h)
      .then((mdl) => { glbModels.set(id, mdl); })
      .catch((err) => console.warn(`GLB load failed for ${id}:`, err.message));
    loadGLBModel(renderer, `./assets/models/${id}_shiny.glb`, h)
      .then((mdl) => { glbModels.set(`${id}_shiny`, mdl); })
      .catch(() => {});
  }
}

export function registerCreatureMeshes(renderer) {
  preloadCreatureGLBs(renderer);
}

const MAT_POOL = Array.from({ length: 64 }, () => m4Create());
let _poolIdx = 0;
function nextMat() {
  const m = MAT_POOL[_poolIdx];
  _poolIdx = (_poolIdx + 1) % MAT_POOL.length;
  return m;
}

function buildFX(c, isShiny) {
  const hitFlash = clamp(c.hitFlash || 0, 0, 1);
  let statusOverlay = 0;
  if (c.status) {
    if (c.status.freeze > 0)      statusOverlay = 2.0 + clamp(c.status.freeze * 0.25, 0.2, 0.92);
    else if (c.status.shock > 0)  statusOverlay = 1.0 + clamp(c.status.shock * 0.35, 0.2, 0.92);
    else if (c.status.poison > 0) statusOverlay = 3.0 + clamp(c.status.poison * 0.22, 0.2, 0.92);
    else if (c.status.burn > 0)   statusOverlay = 0.0 + clamp(c.status.burn * 0.22, 0.2, 0.92);
  }
  const captureScan = c.state === 'capturing' ? clamp(0.35 + (c.captureProgress || 0) * 0.65, 0, 1) : 0;
  const rimBoost = isShiny ? 1.0 : (c.state === 'telegraph' ? 0.72 : (c.species.tier === 'boss' ? 0.42 : 0.2));
  return [hitFlash, statusOverlay, captureScan, rimBoost];
}

export function renderCreature(renderer, c, time) {
  const sp = c.species;
  const isShiny = Boolean(c.shiny);
  const fx = buildFX(c, isShiny);

  const flare = c.state === 'telegraph'
    ? clamp(c.attackWindup || 0.65, 0, 1)
    : (c.state === 'attack' ? 1.0 : (c.state === 'lunge' ? 0.85 : 0));

  let captureSpin = 0;
  let captureLift = 0;
  let capScale = 1.0;
  if (c.state === 'capturing') {
    const pCap = clamp(c.captureProgress || 0, 0, 1);
    capScale = Math.max(0.06, 1 - pCap * 0.94);
    captureSpin = pCap * pCap * Math.PI * 6;
    captureLift = pCap * 1.25;
  }

  let wobbleZ = 0;
  let wobbleX = 0;
  if (c.state === 'dazed') {
    wobbleZ = Math.sin(time * 7.5 + (c.animSeed || 0)) * 0.16;
    wobbleX = Math.cos(time * 5.5 + (c.animSeed || 0)) * 0.08;
  } else if (c.state === 'stagger') {
    wobbleX = -0.22 * clamp((c.stateTimer || 0) * 2, 0, 1);
  }

  const realModel = (isShiny && glbModels.get(`${sp.id}_shiny`)) || glbModels.get(sp.id);
  const spd = Math.hypot(c.vel?.[0] || 0, c.vel?.[2] || 0);
  const moving = clamp(spd / 4.2, 0, 1);
  const stride = c.animTime || time * 6;
  const breath = Math.sin(time * 2.8 + (c.animSeed || 0));
  const hop = Math.abs(Math.sin(stride * 1.35)) * 0.15 * moving;
  const hoverLift = sp.id === 'charizard'
    ? Math.sin(time * 2.3 + (c.animSeed || 0)) * 0.22 + 0.35
    : 0;
  const swayRoll = Math.sin(stride * 1.05) * 0.06 * moving;
  const atkLean = flare * 0.22;
  const deadDrop = c.state === 'dead' ? clamp((c.stateTimer || 0) * 2.4, 0, 1) : 0;
  const deadPitch = deadDrop * 1.35;
  const deadScale = 1 - deadDrop * 0.25;

  const sx = (1.0 - breath * 0.024 + flare * 0.05) * capScale * deadScale;
  const sy = (1.0 + breath * 0.032 - hop * 0.07 + flare * 0.04) * capScale * deadScale;
  const sz = (1.0 - breath * 0.024 + flare * 0.05) * capScale * deadScale;

  const m = nextMat();
  m4TRS(
    [c.pos[0], c.pos[1] + captureLift + hop + hoverLift, c.pos[2]],
    wobbleX + atkLean + deadPitch,
    (c.yaw || 0) + captureSpin,
    wobbleZ + swayRoll,
    [sx, sy, sz],
    m
  );

  if (realModel) {
    renderer.drawModel(realModel, m, fx, 1.12 + flare * 0.85);
  } else {
    // Brief placeholder silhouette while GLB loads on first frame
    const ph = nextMat();
    m4TRS([c.pos[0], c.pos[1] + 1.0, c.pos[2]], 0, c.yaw || 0, 0, [1.2, 1.8, 1.2], ph);
    renderer.draw('capsule', ph, [...sp.colorPrimary, 1], [MAT.SMOOTH_COAT, 0.35, 0.1, 1], [...sp.emissive.map((v) => v * 0.3), 0], fx);
  }

  // Orbiting dizzy stars when dazed (clear visual cue to launch Poké Ball!)
  if (c.state === 'dazed') {
    const hTop = (GLB_HEIGHTS[sp.id] || 2.2) + 0.35;
    for (let i = 0; i < 3; i++) {
      const a = time * 4.5 + (i * Math.PI * 2) / 3;
      const sm = nextMat();
      m4TRS([c.pos[0] + Math.cos(a) * 0.72, c.pos[1] + hTop, c.pos[2] + Math.sin(a) * 0.72], time * 3, a, 0, [0.22, 0.22, 0.22], sm);
      renderer.draw('sphereLow', sm, [1.0, 0.9, 0.2, 1], [MAT.SMOOTH_COAT, 0.1, 0.2, 1], [2.4, 2.0, 0.4, 0], [0, 0, 0, 0.6]);
    }
  }

  // Dynamic point light for shiny specimens, telegraphs, and Charizard boss aura
  const typeCol = TYPE_COLORS[sp.types[0]] || sp.emissive;
  if (isShiny || flare > 0.35 || sp.id === 'charizard') {
    const lCol = isShiny ? [1.0, 0.88, 0.32] : typeCol;
    const inten = isShiny ? 1.8 : (0.7 + flare * 1.5);
    renderer.addLight(c.pos[0], c.pos[1] + (GLB_HEIGHTS[sp.id] || 2.2) * 0.6, c.pos[2], 7.5, lCol[0], lCol[1], lCol[2], inten);
  }
}

export function getCreatureHitZones(c) {
  const x = c.pos[0], y = c.pos[1], z = c.pos[2];
  const yaw = c.yaw || 0;
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const at = (fwd, up, rad, part, mult) => ({
    part,
    center: [x + fx * fwd, y + up, z + fz * fwd],
    radius: rad,
    mult,
  });

  switch (c.species.id) {
    case 'charizard':
      return [
        at(0.55, 2.95, 0.58, 'head', 1.75),
        at(0.0,  1.85, 1.08, 'body', 1.0),
      ];
    case 'lucario':
      return [
        at(0.18, 1.82, 0.42, 'head', 1.75),
        at(0.0,  1.10, 0.62, 'body', 1.0),
      ];
    case 'blastoise':
      return [
        at(0.52, 1.85, 0.48, 'head', 1.75),
        at(-0.42, 1.35, 0.92, 'armor', 0.65),
        at(0.12, 1.15, 0.78, 'body', 1.0),
      ];
    case 'venusaur':
      return [
        at(0.78, 1.25, 0.56, 'head', 1.75),
        at(-0.18, 2.05, 0.78, 'weak', 1.9), // Giant flower weakspot!
        at(0.0,  1.02, 1.05, 'body', 1.0),
      ];
    default:
      return [at(0, 1.1, 0.85, 'body', 1.0)];
  }
}
