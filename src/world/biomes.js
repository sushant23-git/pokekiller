// Biome definitions and smooth environmental blending for POKEKILLER
// 5 interconnected hunting grounds radiating from Killzone Alpha [0, 0].

import { clamp, lerp, smoothstep, v3Norm } from '../core/math.js';
import { MAT } from '../engine/textures.js';

export const BIOMES = [
  {
    id: 'lab',
    name: 'Killzone Alpha',
    code: 'PK-01 // SLAUGHTERHOUSE',
    center: [0, 0],
    radius: 30,
    groundMat: MAT.LAB_FLOOR,
    ambientMood: 'Crimson-lit abandoned hunting compound — ember haze, wet tactical floor, shattered containment pods.',
    env: {
      biomeIndex: 0,
      sunDir: v3Norm([0.38, 0.72, -0.58]),
      sunColor: [1.0, 0.62, 0.42],
      sunIntensity: 1.72,
      fogColor: [0.13, 0.05, 0.06],
      fogDensity: 0.0095,
      fogHeightFalloff: 0.11,
      ambientSky: [0.42, 0.22, 0.24],
      ambientGround: [0.15, 0.09, 0.09],
      exposure: 1.15,
      wetness: 0.75,
      bloom: 0.62,
      thunder: 0,
      weather: {
        color: [1.0, 0.42, 0.12],
        rate: 22,
        vx: 0.35,
        vy: 0.55,
        vz: 0.15,
        size: 0.065,
        sizeEnd: 0.01,
        life: 3.4,
        shape: 0,
        stretch: 1.0,
        rise: 1.0,
        a: 0.72,
      },
    },
  },
  {
    id: 'forest',
    name: 'Overgrown Biosphere Forest',
    code: 'SEC-01 // BIO',
    center: [0, -56],
    radius: 32,
    groundMat: MAT.FOREST_GROUND,
    ambientMood: 'Lush reclaimed biosphere dome — golden sunbeams piercing towering canopy, emerald moss, waterfall & reflective river.',
    env: {
      biomeIndex: 1,
      sunDir: v3Norm([0.48, 0.76, -0.42]),
      sunColor: [1.0, 0.92, 0.70],
      sunIntensity: 2.35,
      fogColor: [0.16, 0.28, 0.20],
      fogDensity: 0.0085,
      fogHeightFalloff: 0.09,
      ambientSky: [0.34, 0.56, 0.44],
      ambientGround: [0.10, 0.19, 0.09],
      exposure: 1.10,
      wetness: 0.34,
      bloom: 0.44,
      thunder: 0,
      weather: {
        color: [0.78, 1.0, 0.52],
        rate: 44,
        vx: 0.45,
        vy: -0.42,
        vz: 0.25,
        size: 0.07,
        sizeEnd: 0.02,
        life: 4.6,
        shape: 0,
        stretch: 1.0,
        rise: 0.08,
        a: 0.72,
      },
    },
  },
  {
    id: 'cavern',
    name: 'Subterranean Crystal Cavern',
    code: 'SEC-02 // GEO',
    center: [58, 0],
    radius: 30,
    groundMat: MAT.CRYSTAL,
    ambientMood: 'Deep indigo subterranean fissure — bioluminescent cyan & amethyst crystal spires, reflective underground pool.',
    env: {
      biomeIndex: 2,
      sunDir: v3Norm([-0.22, 0.94, 0.25]),
      sunColor: [0.56, 0.72, 1.0],
      sunIntensity: 1.05,
      fogColor: [0.06, 0.05, 0.16],
      fogDensity: 0.0135,
      fogHeightFalloff: 0.07,
      ambientSky: [0.18, 0.18, 0.44],
      ambientGround: [0.07, 0.06, 0.18],
      exposure: 1.24,
      wetness: 0.62,
      bloom: 0.72,
      thunder: 0,
      weather: {
        color: [0.52, 0.88, 1.0],
        rate: 42,
        vx: 0.08,
        vy: 0.22,
        vz: -0.06,
        size: 0.065,
        sizeEnd: 0.015,
        life: 4.2,
        shape: 0,
        stretch: 1.0,
        rise: 0.18,
        a: 0.82,
      },
    },
  },
  {
    id: 'arena',
    name: 'Ruined Battle Arena',
    code: 'SEC-03 // COL',
    center: [-58, 0],
    radius: 30,
    groundMat: MAT.ARENA_FLOOR,
    ambientMood: 'Collapsed championship stadium under blazing sunset amber sky — painted Poké-ring combat floor, floodlight towers, drifting ash.',
    env: {
      biomeIndex: 3,
      sunDir: v3Norm([-0.78, 0.34, 0.52]),
      sunColor: [1.0, 0.56, 0.24],
      sunIntensity: 2.55,
      fogColor: [0.30, 0.14, 0.09],
      fogDensity: 0.009,
      fogHeightFalloff: 0.08,
      ambientSky: [0.52, 0.26, 0.20],
      ambientGround: [0.18, 0.10, 0.07],
      exposure: 1.08,
      wetness: 0.18,
      bloom: 0.52,
      thunder: 0,
      weather: {
        color: [1.0, 0.58, 0.28],
        rate: 38,
        vx: 1.05,
        vy: -0.18,
        vz: 0.32,
        size: 0.06,
        sizeEnd: 0.015,
        life: 3.4,
        shape: 2,
        stretch: 1.8,
        rise: 0.05,
        a: 0.72,
      },
    },
  },
  {
    id: 'sanctum',
    name: 'Extremes Wing & Legendary Sanctum',
    code: 'SEC-04 // APEX',
    center: [0, 58],
    radius: 34,
    groundMat: MAT.GLACIAL_ICE,
    ambientMood: 'Aurora-lit dual-climate apex chamber — molten magma river west, glacial ice spires east, elevated Legendary Sanctum dais.',
    env: {
      biomeIndex: 4,
      sunDir: v3Norm([0.38, 0.48, 0.79]),
      sunColor: [0.72, 0.88, 1.0],
      sunIntensity: 1.65,
      fogColor: [0.07, 0.11, 0.18],
      fogDensity: 0.0082,
      fogHeightFalloff: 0.065,
      ambientSky: [0.18, 0.36, 0.52],
      ambientGround: [0.14, 0.10, 0.12],
      exposure: 1.18,
      wetness: 0.52,
      bloom: 0.68,
      thunder: 0,
      weather: {
        color: [0.75, 0.94, 1.0],
        rate: 48,
        vx: 0.55,
        vy: -0.58,
        vz: 0.22,
        size: 0.068,
        sizeEnd: 0.02,
        life: 4.0,
        shape: 0,
        stretch: 1.0,
        rise: 0.06,
        a: 0.78,
      },
    },
  },
];

// Return the dominant biome at world position (x, z), attaching blend weight info
export function getBiomeAt(x, z) {
  let best = BIOMES[0];
  let bestScore = Infinity;
  let weights = new Array(BIOMES.length).fill(0);
  let totalW = 0;

  for (let i = 0; i < BIOMES.length; i++) {
    const b = BIOMES[i];
    const dist = Math.hypot(x - b.center[0], z - b.center[1]);
    // Normalized radial distance so outer biomes smoothly take over near their portals
    const nd = dist / b.radius;
    if (nd < bestScore) {
      bestScore = nd;
      best = b;
    }
    const w = Math.pow(Math.max(0.001, 1.0 / (0.18 + nd * nd * 1.65)), 2.2);
    weights[i] = w;
    totalW += w;
  }

  const blend = weights.map((w) => w / (totalW || 1));
  return {
    ...best,
    blendWeights: blend,
    isTransition: Math.max(...blend) < 0.72,
  };
}

function lerpVec3(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

// Smoothly interpolate all environmental lighting, fog, sky, wetness, and weather across biomes
export function blendEnv(x, z, time = 0) {
  const weights = new Array(BIOMES.length);
  let total = 0;

  for (let i = 0; i < BIOMES.length; i++) {
    const b = BIOMES[i];
    const d = Math.hypot(x - b.center[0], z - b.center[1]);
    const nd = d / b.radius;
    // Strong interior hold with silky-smooth 14m corridor blending
    const coreHold = 1.0 - smoothstep(0.62, 1.38, nd);
    const falloff = 1.0 / (0.04 + nd * nd * nd * 1.35);
    const w = coreHold * 6.0 + falloff;
    weights[i] = w;
    total += w;
  }

  let sunDir = [0, 0, 0];
  let sunColor = [0, 0, 0];
  let fogColor = [0, 0, 0];
  let ambientSky = [0, 0, 0];
  let ambientGround = [0, 0, 0];
  let weatherColor = [0, 0, 0];

  let sunIntensity = 0;
  let fogDensity = 0;
  let fogHeightFalloff = 0;
  let exposure = 0;
  let wetness = 0;
  let bloom = 0;
  let biomeIndex = 0;

  let wRate = 0, wVx = 0, wVy = 0, wVz = 0, wSize = 0, wSizeEnd = 0, wLife = 0, wStretch = 0, wRise = 0, wA = 0;
  let dominantIdx = 0;
  let dominantW = -1;

  for (let i = 0; i < BIOMES.length; i++) {
    const w = weights[i] / (total || 1);
    const e = BIOMES[i].env;
    const wx = e.weather;
    if (w > dominantW) { dominantW = w; dominantIdx = i; }

    sunDir[0] += e.sunDir[0] * w; sunDir[1] += e.sunDir[1] * w; sunDir[2] += e.sunDir[2] * w;
    sunColor[0] += e.sunColor[0] * w; sunColor[1] += e.sunColor[1] * w; sunColor[2] += e.sunColor[2] * w;
    fogColor[0] += e.fogColor[0] * w; fogColor[1] += e.fogColor[1] * w; fogColor[2] += e.fogColor[2] * w;
    ambientSky[0] += e.ambientSky[0] * w; ambientSky[1] += e.ambientSky[1] * w; ambientSky[2] += e.ambientSky[2] * w;
    ambientGround[0] += e.ambientGround[0] * w; ambientGround[1] += e.ambientGround[1] * w; ambientGround[2] += e.ambientGround[2] * w;

    sunIntensity += e.sunIntensity * w;
    fogDensity += e.fogDensity * w;
    fogHeightFalloff += e.fogHeightFalloff * w;
    exposure += e.exposure * w;
    wetness += e.wetness * w;
    bloom += e.bloom * w;
    biomeIndex += e.biomeIndex * w;

    weatherColor[0] += wx.color[0] * w; weatherColor[1] += wx.color[1] * w; weatherColor[2] += wx.color[2] * w;
    wRate += wx.rate * w;
    wVx += wx.vx * w; wVy += wx.vy * w; wVz += wx.vz * w;
    wSize += wx.size * w; wSizeEnd += wx.sizeEnd * w;
    wLife += wx.life * w;
    wStretch += wx.stretch * w;
    wRise += wx.rise * w;
    wA += wx.a * w;
  }

  // Subtle thermal/cryo micro-shift inside Extremes Wing (west magma = warm ember tint, east ice = crisp frost)
  const sanctumW = weights[4] / (total || 1);
  if (sanctumW > 0.15) {
    const sideT = clamp(x / 18.0, -1, 1); // -1 west magma, +1 east ice
    if (sideT < 0) {
      const m = -sideT * sanctumW * 0.52;
      fogColor = lerpVec3(fogColor, [0.24, 0.08, 0.04], m);
      ambientGround = lerpVec3(ambientGround, [0.36, 0.11, 0.04], m * 0.85);
      weatherColor = lerpVec3(weatherColor, [1.0, 0.42, 0.12], m * 0.9);
      wVy = lerp(wVy, 0.35, m * 0.7);
      wRise = lerp(wRise, 0.42, m * 0.7);
    } else {
      const c = sideT * sanctumW * 0.42;
      fogColor = lerpVec3(fogColor, [0.09, 0.18, 0.28], c);
      ambientSky = lerpVec3(ambientSky, [0.24, 0.52, 0.72], c * 0.65);
      weatherColor = lerpVec3(weatherColor, [0.85, 0.96, 1.0], c);
    }
  }

  // Subtle alive atmospheric modulation over time
  const labW = weights[0] / (total || 1);
  const labFlicker = 1.0 + labW * (Math.sin(time * 9.3) * Math.sin(time * 21.7) > 0.82 ? -0.10 : 0.0);
  const sanctumPulse = sanctumW * (0.08 * Math.sin(time * 1.4));
  // Rare distant aurora/storm shimmer in Extremes Wing
  const thunder = sanctumW > 0.45 && Math.sin(time * 0.55) * Math.sin(time * 3.1) > 0.985 ? 0.32 : 0;

  // Keep sky aurora active when approaching Sanctum
  const finalBiomeIndex = sanctumW > 0.35 ? lerp(biomeIndex, 4.0, smoothstep(0.35, 0.65, sanctumW)) : biomeIndex;

  return {
    biomeIndex: finalBiomeIndex,
    dominantBiome: BIOMES[dominantIdx],
    sunDir: v3Norm(sunDir),
    sunColor,
    sunIntensity: sunIntensity * labFlicker,
    fogColor,
    fogDensity,
    fogHeightFalloff,
    ambientSky,
    ambientGround,
    exposure,
    wetness: clamp(wetness, 0, 1),
    bloom: bloom + sanctumPulse,
    thunder,
    weather: {
      color: weatherColor,
      rate: wRate,
      vx: wVx,
      vy: wVy,
      vz: wVz,
      size: wSize,
      sizeEnd: wSizeEnd,
      life: wLife,
      shape: BIOMES[dominantIdx].env.weather.shape,
      stretch: wStretch,
      rise: wRise,
      a: wA,
    },
  };
}
