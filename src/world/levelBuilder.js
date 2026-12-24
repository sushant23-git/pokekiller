// Interconnected Multi-Biome World Builder for AETHER BREACH
// Builds 5 distinct, heavily detailed PBR biomes connected by wide atmospheric corridors:
//   0: Central Containment Lab [0, 0]
//   1: Overgrown Biosphere Forest [0, -56] (with cliff waterfall & reflective river)
//   2: Subterranean Crystal Cavern [58, 0] (bioluminescent crystal spires & glowing pool)
//   3: Ruined Battle Arena [-58, 0] (sunset stadium, Poké-ring floor, floodlights)
//   4: Extremes Wing & Legendary Sanctum [0, 58] (magma west, ice east, elevated Sanctum dais)

import { m4TRS, clamp, smoothstep, lerp } from '../core/math.js';
import { mulberry32, fbm2D } from '../core/rng.js';
import { MeshBuilder } from '../engine/geometry.js';
import { MAT } from '../engine/textures.js';
import { INSTANCE_FLOATS } from '../engine/renderer.js';
import { BIOMES } from './biomes.js';

const WORLD_BOUNDS = { minX: -90, maxX: 90, minZ: -90, maxZ: 90 };

// Biome & feature anchor coordinates
const LAB_C = [0, 0];
const FOREST_C = [0, -56];
const CAVERN_C = [58, 0];
const ARENA_C = [-58, 0];
const SANCTUM_C = [0, 58];

// Water & Magma surface heights
const FOREST_WATER_Y = -0.18;
const CAVERN_WATER_Y = -0.16;
const MAGMA_Y = -0.22;

// Forest terrain height (shared identically between terrain mesh & physics!)
function forestHeightAt(wx, wz) {
  const lx = wx - FOREST_C[0];
  const lz = wz - FOREST_C[1];
  const r = Math.hypot(lx, lz);

  // Smooth flat entry corridor from the South (Lab)
  const entryMask = smoothstep(5.5, 16.0, Math.abs(lx)) + smoothstep(-35.0, -48.0, wz);
  const flatCore = clamp(entryMask, 0, 1);

  // Gentle mossy rolling hills toward outer edges
  const rim = smoothstep(14.0, 31.0, r);
  const hill = (fbm2D(wx * 0.08, wz * 0.08, 3, 211) - 0.45) * 1.45 * flatCore + rim * 1.15;

  // River & plunge pool carved across the north-east glade
  const poolDist = Math.hypot(wx - 4.0, wz + 69.5);
  const poolCarve = 1.0 - smoothstep(6.0, 10.5, poolDist);

  // Winding stream running from plunge pool east-southeast
  const streamCenterZ = -66.0 + Math.sin(wx * 0.14) * 3.8 + Math.max(0, wx - 4) * 0.12;
  const streamDist = Math.abs(wz - streamCenterZ);
  const streamSpan = smoothstep(-18.0, -11.0, wx) * (1.0 - smoothstep(20.0, 26.0, wx));
  const streamCarve = (1.0 - smoothstep(2.4, 5.2, streamDist)) * streamSpan;

  const waterCarve = Math.max(poolCarve, streamCarve * 0.92);

  // Flatten center clearing for crisp gameplay sightlines
  const clearingFlat = smoothstep(6.0, 13.0, Math.hypot(lx, lz + 2.0));
  let h = hill * clearingFlat;

  // Keep transition into corridor flush at y = 0
  const labFade = smoothstep(23.5, 33.5, Math.hypot(wx, wz));
  h *= labFade;

  // Carve basin below water surface
  h = lerp(h, -0.82, waterCarve);
  return h;
}

// Cavern basin height (subtle sunken underground pool around [66, 0])
function cavernHeightAt(wx, wz) {
  const poolDist = Math.hypot(wx - 66.0, wz - 0.0);
  const carve = 1.0 - smoothstep(5.8, 10.2, poolDist);
  const rockRipple = (fbm2D(wx * 0.14, wz * 0.14, 2, 409) - 0.5) * 0.24;
  const edgeFade = smoothstep(32.0, 44.0, wx) * (1.0 - smoothstep(22.0, 31.0, Math.hypot(wx - CAVERN_C[0], wz)));
  return lerp(rockRipple * edgeFade, -0.78, carve);
}

// Extremes wing & Sanctum elevated dais height (walkable 4-side ramps!)
function sanctumHeightAt(wx, wz) {
  const dx = wx - SANCTUM_C[0];
  const dz = wz - SANCTUM_C[1];
  const r = Math.hypot(dx, dz);

  // Upper sanctum dais (radius 7.0 -> y = 1.2)
  if (r <= 6.85) return 1.20;

  // 4 wide walkable ramps on N/S/E/W (width 5.4m, from r=14.8 up to r=6.85)
  const adx = Math.abs(dx), adz = Math.abs(dz);
  const inRampX = adz < 2.7 && adx >= 6.85 && adx <= 15.0;
  const inRampZ = adx < 2.7 && adz >= 6.85 && adz <= 15.0;
  if (inRampX || inRampZ) {
    const dAxis = inRampZ ? adz : adx;
    const t = clamp((14.6 - dAxis) / (14.6 - 6.85), 0, 1);
    return t * 1.20;
  }

  // Outer circular step ring (radius 10.6 -> y = 0.55)
  if (r <= 10.4) return 0.55;

  // Slight magma trench west side (visual river channel)
  if (wx < -12.0 && wz > 36.0 && wz < 84.0) {
    const riverX = -19.5 + Math.sin(wz * 0.11) * 2.8;
    const distRiver = Math.abs(wx - riverX);
    if (distRiver < 4.8) {
      // Footbridge crossing magma river around z = 58
      if (Math.abs(wz - 58.0) < 2.65) return 0.28;
      const c = 1.0 - smoothstep(2.6, 4.8, distRiver);
      return lerp(0.0, -0.72, c);
    }
  }
  return 0.0;
}

// Unified continuous world ground height query
export function getGroundHeight(x, z) {
  // Forest biome zone
  if (z < -27.5 && Math.abs(x) < 35.0) {
    const w = smoothstep(-27.5, -35.0, z);
    return forestHeightAt(x, z) * w;
  }
  // Crystal Cavern zone
  if (x > 31.0 && Math.abs(z) < 32.0) {
    const w = smoothstep(31.0, 39.0, x);
    return cavernHeightAt(x, z) * w;
  }
  // Extremes Wing & Sanctum zone
  if (z > 28.0 && Math.abs(x) < 36.0) {
    return sanctumHeightAt(x, z);
  }
  return 0.0;
}

// Pack a single 32-float GPU instance record
function makeInst(pos, rx, ry, rz, scale, tint, mat, emis = [0, 0, 0, 0], fx = null) {
  const d = new Float32Array(INSTANCE_FLOATS);
  m4TRS(pos, rx, ry, rz, scale, d.subarray(0, 16));
  d[16] = tint[0]; d[17] = tint[1]; d[18] = tint[2]; d[19] = tint[3] ?? 0.0;
  d[20] = mat[0];  d[21] = mat[1];  d[22] = mat[2];  d[23] = mat[3] ?? 1.0;
  d[24] = emis[0]; d[25] = emis[1]; d[26] = emis[2]; d[27] = emis[3] ?? 0.0;
  if (fx) {
    d[28] = fx[0]; d[29] = fx[1]; d[30] = fx[2]; d[31] = fx[3];
  }
  return d;
}

function pushGroup(map, key, inst) {
  let list = map.get(key);
  if (!list) { list = []; map.set(key, list); }
  list.push(inst);
}

// ---------------------------------------------------------------------------
// Custom High-Detail Procedural Meshes
// ---------------------------------------------------------------------------
function addFlatRingXZ(mb, innerR, outerR, segs = 40, y = 0, startAng = 0, spanAng = Math.PI * 2) {
  const base = mb.vertCount;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const a = startAng + t * spanAng;
    const c = Math.cos(a), s = Math.sin(a);
    mb.addVert(c * innerR, y, s * innerR, 0, 1, 0, t * 4, 0, 1, 1, 1, 1);
    mb.addVert(c * outerR, y, s * outerR, 0, 1, 0, t * 4, 1, 1, 1, 1, 1);
  }
  for (let i = 0; i < segs; i++) {
    const i0 = base + i * 2;
    mb.addQuad(i0, i0 + 2, i0 + 3, i0 + 1);
  }
  return mb;
}

function addSemiCircleXZ(mb, radius, segs = 32, y = 0, startAng = 0, spanAng = Math.PI) {
  const center = mb.addVert(0, y, 0, 0, 1, 0, 0.5, 0.5, 1, 1, 1, 1);
  const start = mb.vertCount;
  for (let i = 0; i <= segs; i++) {
    const a = startAng + (i / segs) * spanAng;
    const c = Math.cos(a), s = Math.sin(a);
    mb.addVert(c * radius, y, s * radius, 0, 1, 0, 0.5 + c * 0.5, 0.5 + s * 0.5, 1, 1, 1, 1);
  }
  for (let i = 0; i < segs; i++) {
    mb.addTri(center, start + i + 1, start + i);
  }
  return mb;
}

function addHemisphere(mb, radius = 0.5, top = true, latSegs = 8, lonSegs = 18) {
  const start = mb.vertCount;
  for (let y = 0; y <= latSegs; y++) {
    const v = y / latSegs;
    const theta = top ? v * Math.PI * 0.5 : Math.PI * 0.5 + v * Math.PI * 0.5;
    const st = Math.sin(theta), ct = Math.cos(theta);
    for (let x = 0; x <= lonSegs; x++) {
      const u = x / lonSegs;
      const phi = u * Math.PI * 2;
      const nx = Math.cos(phi) * st, ny = ct, nz = Math.sin(phi) * st;
      mb.addVert(nx * radius, ny * radius, nz * radius, nx, ny, nz, u, v, 1, 1, 1, 1);
    }
  }
  const stride = lonSegs + 1;
  for (let y = 0; y < latSegs; y++) {
    for (let x = 0; x < lonSegs; x++) {
      const i0 = start + y * stride + x;
      mb.addQuad(i0, i0 + 1, i0 + stride + 1, i0 + stride);
    }
  }
  return mb;
}

function registerCustomMeshes(renderer) {
  // 1. Forest mossy undulating terrain with carved river & plunge pool
  const fTerr = new MeshBuilder();
  fTerr.addPlaneXZ(
    68, 68, 52, 52, 0.22,
    (lx, lz) => forestHeightAt(FOREST_C[0] + lx, FOREST_C[1] + lz),
    (lx, py, lz) => {
      if (py < -0.25) return [0.58, 0.62, 0.54, 0.72]; // wet darker riverbed
      const mossVar = 0.85 + 0.22 * fbm2D(lx * 0.12, lz * 0.12, 2, 77);
      return [mossVar * 0.92, mossVar * 1.06, mossVar * 0.86, 1.0];
    }
  );
  renderer.uploadMesh('forestTerrain', fTerr.build());

  // 2. Crystal Cavern terrain with sunken glowing pool basin
  const cTerr = new MeshBuilder();
  cTerr.addPlaneXZ(
    64, 64, 40, 40, 0.25,
    (lx, lz) => cavernHeightAt(CAVERN_C[0] + lx, CAVERN_C[1] + lz),
    (lx, py, lz) => {
      if (py < -0.2) return [0.45, 0.78, 1.0, 0.85];
      const v = 0.76 + 0.24 * fbm2D(lx * 0.15, lz * 0.15, 2, 99);
      return [v * 0.88, v * 0.90, v * 1.12, 1.0];
    }
  );
  renderer.uploadMesh('cavernTerrain', cTerr.build());

  // 3. Curved dramatic Waterfall ribbon (top curls over cliff lip, plunges to pool)
  const wf = new MeshBuilder();
  const cols = 10, rows = 14;
  for (let j = 0; j <= rows; j++) {
    const v = j / rows; // 0 top, 1 bottom
    const py = 1.0 - v; // normalized height 1 -> 0
    const pz = Math.pow(v, 0.55) * 0.22; // arches outward over cliff lip
    for (let i = 0; i <= cols; i++) {
      const u = i / cols;
      const px = u - 0.5;
      const ripple = Math.sin(u * Math.PI * 3.0) * 0.025 * v;
      wf.addVert(px, py, pz + ripple, 0, 0.2 * (1 - v), 1, u, v, 1, 1, 1, 1);
    }
  }
  const wStr = cols + 1;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * wStr + i;
      wf.addQuad(a, a + wStr, a + wStr + 1, a + 1);
    }
  }
  renderer.uploadMesh('waterfallRibbon', wf.build());

  // 4. Flared Tree Trunk (base y=0, top y=1)
  const trunk = new MeshBuilder();
  trunk.addCylinder(0.22, 0.40, 1.0, 10, true, 0, 0.5, 0, [1, 1, 1, 1], 1.2);
  // Root flare buttresses
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.35;
    const sv = trunk.vertCount;
    trunk.addCylinder(0.08, 0.24, 0.36, 7, true, 0, 0, 0);
    trunk.transform(sv, Math.cos(a) * 0.30, 0.14, Math.sin(a) * 0.30, 0, -a, 0.42, 1, 1, 1);
  }
  renderer.uploadMesh('treeTrunk', trunk.build());

  // 5. Multi-lobe Lush Tree Canopy (unit cluster for wind-swaying mode=2!)
  const canopy = new MeshBuilder();
  canopy.addSphere(0.72, 8, 12, 1.25, 0.72, 1.22, 0, 0.25, 0, [0.95, 1.0, 0.92, 1.0]);
  canopy.addSphere(0.54, 7, 10, 1.15, 0.68, 1.1, -0.58, 0.05, 0.36, [0.85, 0.98, 0.80, 0.92]);
  canopy.addSphere(0.56, 7, 10, 1.12, 0.68, 1.15, 0.55, 0.10, -0.32, [0.92, 1.02, 0.84, 0.94]);
  canopy.addSphere(0.48, 7, 10, 1.08, 0.72, 1.08, 0.14, 0.55, 0.22, [1.05, 1.10, 0.94, 1.0]);
  canopy.addSphere(0.46, 7, 10, 1.1, 0.64, 1.05, -0.22, -0.02, -0.52, [0.80, 0.92, 0.76, 0.88]);
  renderer.uploadMesh('treeCanopy', canopy.build());

  // 6. Double-sided Tall Grass Tuft (wind-swaying mode=2!)
  const grass = new MeshBuilder();
  const bladeCount = 5;
  for (let i = 0; i < bladeCount; i++) {
    const a = (i / bladeCount) * Math.PI * 2 + 0.2;
    const ca = Math.cos(a), sa = Math.sin(a);
    const lean = 0.14 + (i % 2) * 0.12;
    const h = 0.72 + (i % 3) * 0.18;
    const w = 0.075;
    const ox = -sa * w, oz = ca * w;
    const tx = ca * lean, tz = sa * lean;
    const r = 0.85 + (i % 2) * 0.15;
    // Front face
    const f0 = grass.addVert(ca * 0.05 + ox, 0, sa * 0.05 + oz, ca, 0.25, sa, 0, 0, r * 0.6, 0.85, 0.55, 0.82);
    const f1 = grass.addVert(ca * 0.05 - ox, 0, sa * 0.05 - oz, ca, 0.25, sa, 1, 0, r * 0.6, 0.85, 0.55, 0.82);
    const f2 = grass.addVert(tx, h, tz, ca, 0.4, sa, 0.5, 1, r, 1.12, 0.72, 1.0);
    grass.addTri(f0, f1, f2);
    // Back face (for back-face culled PBR shader)
    const b0 = grass.addVert(ca * 0.05 - ox, 0, sa * 0.05 - oz, -ca, 0.25, -sa, 0, 0, r * 0.6, 0.85, 0.55, 0.82);
    const b1 = grass.addVert(ca * 0.05 + ox, 0, sa * 0.05 + oz, -ca, 0.25, -sa, 1, 0, r * 0.6, 0.85, 0.55, 0.82);
    const b2 = grass.addVert(tx, h, tz, -ca, 0.4, -sa, 0.5, 1, r, 1.12, 0.72, 1.0);
    grass.addTri(b0, b1, b2);
  }
  renderer.uploadMesh('grassTuft', grass.build());

  // 7. Multi-prong Faceted Crystal Cluster
  const cc = new MeshBuilder();
  cc.addCrystal(0.36, 2.5, 6);
  let sv = cc.vertCount;
  cc.addCrystal(0.26, 1.75, 6);
  cc.transform(sv, 0.34, -0.05, 0.14, 0.22, 0.5, -0.36, 1, 1, 1);
  sv = cc.vertCount;
  cc.addCrystal(0.23, 1.45, 5);
  cc.transform(sv, -0.28, -0.05, -0.22, -0.32, -0.8, 0.28, 1, 1, 1);
  sv = cc.vertCount;
  cc.addCrystal(0.18, 0.95, 5);
  cc.transform(sv, -0.08, -0.04, 0.34, 0.42, 0.2, 0.18, 1, 1, 1);
  renderer.uploadMesh('crystalCluster', cc.build());

  // 8. Arena Poké-ring geometric floor meshes (ultra-crisp markings!)
  renderer.uploadMesh('arenaOuterRing', addFlatRingXZ(new MeshBuilder(), 13.8, 15.0, 48, 0).build());
  renderer.uploadMesh('arenaInnerRing', addFlatRingXZ(new MeshBuilder(), 3.2, 4.1, 36, 0).build());
  renderer.uploadMesh('arenaRedHalf', addSemiCircleXZ(new MeshBuilder(), 13.8, 36, 0, Math.PI, Math.PI).build());
  renderer.uploadMesh('arenaWhiteHalf', addSemiCircleXZ(new MeshBuilder(), 13.8, 36, 0, 0, Math.PI).build());
  renderer.uploadMesh('arenaCenterDisc', addSemiCircleXZ(new MeshBuilder(), 3.2, 32, 0, 0, Math.PI * 2).build());

  // 9. Poké Ball hemispheres
  renderer.uploadMesh('hemiTop', addHemisphere(new MeshBuilder(), 0.5, true, 8, 16).build());
  renderer.uploadMesh('hemiBot', addHemisphere(new MeshBuilder(), 0.5, false, 8, 16).build());

  // 10. Sanctum decorative floor ring
  renderer.uploadMesh('floorRing', addFlatRingXZ(new MeshBuilder(), 0.86, 1.0, 44, 0).build());

  // 11. Magma river curved strip
  const mr = new MeshBuilder();
  mr.addPlaneXZ(
    11.5, 56.0, 12, 32, 1.0,
    (lx, lz) => 0,
    () => [1, 1, 1, 1]
  );
  // Shift vertices laterally to follow sin curve matching sanctumHeightAt!
  for (let i = 0; i < mr.verts.length; i += 12) {
    const wz = SANCTUM_C[1] + mr.verts[i + 2];
    mr.verts[i] += Math.sin(wz * 0.11) * 2.8;
  }
  renderer.uploadMesh('magmaRiver', mr.build());
}

// ---------------------------------------------------------------------------
// World Builder Entry Point
// ---------------------------------------------------------------------------
export function buildWorld(renderer) {
  registerCustomMeshes(renderer);

  const rng = mulberry32(20261224);
  const opaque = new Map();
  const glass = new Map();
  const water = new Map();

  const colliders = [];
  const spawnNodes = [];
  const supplyStations = [];
  const worldLights = [];
  const waterPlanes = [];
  const interactables = [];

  // Helpers
  const addBox = (x, y, z, sx, sy, sz, tint, mat, emis = [0, 0, 0, 0], ry = 0, rx = 0, rz = 0, fx = null) => {
    pushGroup(opaque, 'box', makeInst([x, y, z], rx, ry, rz, [sx, sy, sz], tint, mat, emis, fx));
  };
  const addCyl = (x, y, z, r, h, tint, mat, emis = [0, 0, 0, 0], ry = 0, rx = 0, rz = 0, fx = null) => {
    pushGroup(opaque, 'cylinder', makeInst([x, y, z], rx, ry, rz, [r * 2, h, r * 2], tint, mat, emis, fx));
  };
  const addColBox = (x, y, z, sx, sy, sz) => {
    colliders.push({
      minX: x - sx * 0.5, maxX: x + sx * 0.5,
      minY: y - sy * 0.5, maxY: y + sy * 0.5,
      minZ: z - sz * 0.5, maxZ: z + sz * 0.5,
    });
  };
  const addColCyl = (x, minY, maxY, z, r) => {
    colliders.push({
      minX: x - r, maxX: x + r,
      minY, maxY,
      minZ: z - r, maxZ: z + r,
    });
  };
  const addLight = (x, y, z, radius, r, g, b, intensity, biome, pulse = 0) => {
    worldLights.push({ x, y, z, radius, r, g, b, intensity, biome, pulse });
  };
  const addPokeBall = (x, y, z, scale = 0.24, ry = 0, tilted = 0) => {
    pushGroup(opaque, 'hemiTop', makeInst([x, y, z], tilted, ry, 0, [scale, scale, scale], [0.92, 0.14, 0.16, 0.85], [MAT.SMOOTH_COAT, 0.16, 0.12, 1], [0, 0, 0, 1], [0, 0, 0, 0.55]));
    pushGroup(opaque, 'hemiBot', makeInst([x, y, z], tilted, ry, 0, [scale, scale, scale], [0.94, 0.94, 0.96, 0.85], [MAT.SMOOTH_COAT, 0.18, 0.08, 1], [0, 0, 0, 1], [0, 0, 0, 0.45]));
    pushGroup(opaque, 'torus', makeInst([x, y, z], tilted, ry, 0, [scale * 0.96, scale * 0.45, scale * 0.96], [0.06, 0.07, 0.09, 0.95], [MAT.CARBON_TECH, 0.28, 0.72, 1], [0, 0, 0, 0]));
    pushGroup(opaque, 'sphereLow', makeInst([x + Math.sin(ry) * scale * 0.46, y + Math.sin(tilted) * 0.02, z + Math.cos(ry) * scale * 0.46], 0, 0, 0, [scale * 0.22, scale * 0.22, scale * 0.22], [1, 1, 1, 0.95], [MAT.SMOOTH_COAT, 0.1, 0.2, 1], [0.75, 0.92, 1.0, 0]));
  };
  const addSupplyPad = (x, y, z, biomeId, accentColor) => {
    supplyStations.push({ x, y, z, biome: biomeId, cooldown: 0 });
    interactables.push({ type: 'supply', x, y: y + 0.5, z, radius: 2.2, biome: biomeId });
    addCyl(x, y + 0.12, z, 1.35, 0.24, [0.18, 0.22, 0.26, 0.75], [MAT.CARBON_TECH, 0.30, 0.75, 1.5], [0, 0, 0, 0]);
    pushGroup(opaque, 'floorRing', makeInst([x, y + 0.25, z], 0, 0, 0, [1.22, 1, 1.22], [...accentColor, 0.9], [MAT.SMOOTH_COAT, 0.15, 0.2, 1], [accentColor[0] * 1.9, accentColor[1] * 1.9, accentColor[2] * 1.9, 0]));
    // Compact side dispenser pylon
    addBox(x + 1.15, y + 0.9, z, 0.38, 1.8, 0.52, [0.22, 0.25, 0.30, 0.75], [MAT.LAB_PANEL, 0.35, 0.55, 1.0]);
    addBox(x + 0.95, y + 1.25, z, 0.08, 0.55, 0.38, [...accentColor, 0.9], [MAT.SMOOTH_COAT, 0.1, 0.1, 1], [accentColor[0] * 2.2, accentColor[1] * 2.2, accentColor[2] * 2.2, 0]);
    addColBox(x + 1.15, y + 0.9, z, 0.45, 1.8, 0.58);
    addLight(x, y + 1.4, z, 9.5, accentColor[0], accentColor[1], accentColor[2], 1.6, biomeId, 1.4);
  };

  // Sector Archway builder (12.6m wide clear opening!)
  const addSectorArch = (x, z, ry, color, labelBiome) => {
    pushGroup(opaque, 'arch', makeInst([x, 0.1, z], 0, ry, 0, [1.85, 1.62, 1.45], [0.26, 0.29, 0.34, 0.6], [MAT.LAB_PANEL, 0.40, 0.60, 0.5]));
    // Glowing inner trim ring
    pushGroup(opaque, 'arch', makeInst([x, 0.1, z], 0, ry, 0, [1.74, 1.54, 0.35], [...color, 0.95], [MAT.SMOOTH_COAT, 0.15, 0.1, 1], [color[0] * 2.6, color[1] * 2.6, color[2] * 2.6, 0]));
    // Flanking heavy concrete/titanium piers with collision
    const px = Math.cos(ry) * 7.2, pz = -Math.sin(ry) * 7.2;
    for (const s of [-1, 1]) {
      const bx = x + px * s, bz = z + pz * s;
      addBox(bx, 3.2, bz, 2.2, 6.4, 2.4, [0.24, 0.27, 0.31, 0.55], [MAT.CONCRETE, 0.72, 0.2, 0.5], [0, 0, 0, 0], ry);
      addBox(bx, 5.2, bz, 2.35, 0.35, 2.55, [...color, 0.95], [MAT.SMOOTH_COAT, 0.12, 0.1, 1], [color[0] * 2.4, color[1] * 2.4, color[2] * 2.4, 0], ry);
      addColBox(bx, 3.2, bz, 2.3, 6.4, 2.3);
    }
    // Overhead illuminated signage bar
    addBox(x, 6.95, z, 8.8, 0.95, 1.05, [0.10, 0.12, 0.15, 0.85], [MAT.CARBON_TECH, 0.28, 0.8, 1], [0, 0, 0, 0], ry);
    addBox(x, 6.95, z, 7.6, 0.42, 1.12, [...color, 0.95], [MAT.SMOOTH_COAT, 0.1, 0.05, 1], [color[0] * 2.8, color[1] * 2.8, color[2] * 2.8, 0], ry);
    addLight(x, 5.8, z, 15, color[0], color[1], color[2], 2.1, labelBiome, 0.4);
  };

  // =========================================================================
  // 0. CENTRAL CONTAINMENT LAB [0, 0]
  // =========================================================================
  // Main glossy wet epoxy lab floor
  pushGroup(opaque, 'unitPlane', makeInst([0, 0, 0], 0, 0, 0, [54, 1, 54], [0.85, 0.92, 0.98, 0.25], [MAT.LAB_FLOOR, 0.24, 0.18, 10.0], [0, 0, 0, 1]));

  // Central octagonal emblem floor rings & N/E/W/S directional guide strips
  pushGroup(opaque, 'floorRing', makeInst([0, 0.02, 0], 0, 0, 0, [6.2, 1, 6.2], [0.15, 0.72, 0.95, 0.85], [MAT.SMOOTH_COAT, 0.18, 0.2, 1], [0.22, 1.25, 1.75, 0]));
  pushGroup(opaque, 'floorRing', makeInst([0, 0.022, 0], 0, 0, 0, [4.2, 1, 4.2], [0.95, 0.65, 0.15, 0.85], [MAT.SMOOTH_COAT, 0.2, 0.2, 1], [0.9, 0.55, 0.1, 0]));
  // Directional runway guide strips toward each sector
  const labGuides = [
    { x: 0, z: -15.5, sx: 0.35, sz: 18.0, col: [0.25, 0.95, 0.48] }, // N Forest
    { x: 15.5, z: 0, sx: 18.0, sz: 0.35, col: [0.38, 0.72, 1.0] },  // E Cavern
    { x: -15.5, z: 0, sx: 18.0, sz: 0.35, col: [1.0, 0.52, 0.20] }, // W Arena
    { x: 0, z: 15.5, sx: 0.35, sz: 18.0, col: [0.95, 0.75, 0.28] }, // S Sanctum
  ];
  for (const g of labGuides) {
    for (const side of [-1, 1]) {
      const ox = g.sx < g.sz ? side * 3.1 : 0;
      const oz = g.sz < g.sx ? side * 3.1 : 0;
      addBox(g.x + ox, 0.015, g.z + oz, g.sx, 0.03, g.sz, [...g.col, 0.9], [MAT.SMOOTH_COAT, 0.22, 0.1, 1], [g.col[0] * 1.1, g.col[1] * 1.1, g.col[2] * 1.1, 0]);
    }
  }

  // Painted yellow/black hazard frame around central containment zone
  for (const [hx, hz, sx, sz] of [
    [0, -6.2, 12.6, 0.28], [0, 6.2, 12.6, 0.28],
    [-6.2, 0, 0.28, 12.6], [6.2, 0, 0.28, 12.6],
  ]) {
    addBox(hx, 0.012, hz, sx, 0.025, sz, [0.92, 0.72, 0.14, 0.85], [MAT.CONCRETE, 0.5, 0.05, 1]);
  }

  // Outer Lab Perimeter Walls (leaving wide 14m openings on N/S/E/W!)
  const wallH = 8.4;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      // L-shaped corner wall segments at ±25
      addBox(sx * 16.5, wallH * 0.5, sz * 25.2, 17.5, wallH, 1.8, [0.75, 0.80, 0.86, 0.25], [MAT.LAB_PANEL, 0.42, 0.42, 0.32]);
      addColBox(sx * 16.5, wallH * 0.5, sz * 25.2, 17.6, wallH, 2.0);
      addBox(sx * 25.2, wallH * 0.5, sz * 16.5, 1.8, wallH, 17.5, [0.75, 0.80, 0.86, 0.25], [MAT.LAB_PANEL, 0.42, 0.42, 0.32]);
      addColBox(sx * 25.2, wallH * 0.5, sz * 16.5, 2.0, wallH, 17.6);
      // Heavy diagonal steel reinforcement buttresses
      addBox(sx * 23.0, wallH * 0.5, sz * 23.0, 3.8, wallH + 0.8, 3.8, [0.35, 0.38, 0.42, 0.45], [MAT.RUST_STEEL, 0.52, 0.72, 0.5], [0, 0, 0, 0], Math.PI * 0.25);
      addColBox(sx * 23.0, wallH * 0.5, sz * 23.0, 3.4, wallH + 0.8, 3.4);
      // Partial upper skylight rim ceiling overhang (open sky in center!)
      addBox(sx * 16.5, wallH + 0.4, sz * 16.5, 16.0, 0.8, 16.0, [0.22, 0.25, 0.30, 0.55], [MAT.RUST_STEEL, 0.48, 0.75, 0.3]);
    }
  }

  // Overhead industrial steel ceiling beam arches & glowing fluorescent strips
  for (const offset of [-14, 0, 14]) {
    addBox(offset, 8.6, 0, 0.65, 0.9, 48.0, [0.28, 0.31, 0.36, 0.5], [MAT.RUST_STEEL, 0.45, 0.8, 0.35]);
    addBox(0, 8.6, offset, 48.0, 0.9, 0.65, [0.28, 0.31, 0.36, 0.5], [MAT.RUST_STEEL, 0.45, 0.8, 0.35]);
    // Hanging fluorescent tubes
    if (offset !== 0) {
      addBox(offset, 8.05, -7.5, 0.24, 0.14, 5.2, [0.85, 0.98, 1.0, 0.95], [MAT.SMOOTH_COAT, 0.1, 0, 1], [1.6, 2.5, 3.1, 0]);
      addBox(offset, 8.05, 7.5, 0.24, 0.14, 5.2, [1.0, 0.82, 0.55, 0.95], [MAT.SMOOTH_COAT, 0.1, 0, 1], [2.4, 1.5, 0.65, 0]);
    }
  }

  // 4 Hero Cylindrical Stasis Containment Pods (diagonal quadrants — clear of walkways!)
  const podCoords = [
    { x: -11.5, z: -11.5, broken: true,  col: [0.22, 0.95, 0.78] },
    { x:  11.5, z: -11.5, broken: false, col: [0.28, 0.85, 1.0] },
    { x: -11.5, z:  11.5, broken: false, col: [0.85, 0.38, 1.0] },
    { x:  11.5, z:  11.5, broken: true,  col: [0.95, 0.52, 0.22] },
  ];
  for (const p of podCoords) {
    // Base pedestal & top cap
    addCyl(p.x, 0.42, p.z, 2.05, 0.84, [0.22, 0.26, 0.31, 0.5], [MAT.CARBON_TECH, 0.32, 0.75, 1.2]);
    addCyl(p.x, 5.25, p.z, 2.1, 0.72, [0.20, 0.24, 0.29, 0.55], [MAT.CARBON_TECH, 0.36, 0.78, 1.2]);
    // Glowing liquid containment core at base
    addCyl(p.x, 0.98, p.z, 1.62, 0.38, [...p.col, 0.95], [MAT.SMOOTH_COAT, 0.1, 0, 1], [p.col[0] * 1.9, p.col[1] * 1.9, p.col[2] * 1.9, 1]);
    // Top glowing collar ring
    pushGroup(opaque, 'torus', makeInst([p.x, 4.9, p.z], 0, 0, 0, [3.6, 1.8, 3.6], [...p.col, 0.9], [MAT.SMOOTH_COAT, 0.12, 0.2, 1], [p.col[0] * 2.2, p.col[1] * 2.2, p.col[2] * 2.2, 0]));
    // 3 Steel cage struts
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4;
      addCyl(p.x + Math.cos(a) * 1.95, 2.85, p.z + Math.sin(a) * 1.95, 0.14, 4.4, [0.34, 0.38, 0.42, 0.45], [MAT.RUST_STEEL, 0.42, 0.82, 0.8]);
    }
    // Transparent Glass Cylinder Shell (broken pods tilted & cracked!)
    const gTiltX = p.broken ? 0.14 : 0.0;
    const gTiltZ = p.broken ? -0.11 : 0.0;
    const gH = p.broken ? 2.55 : 4.05;
    pushGroup(glass, 'cylinder', makeInst([p.x, 0.84 + gH * 0.5, p.z], gTiltX, 0.5, gTiltZ, [3.35, gH, 3.35], [p.col[0] * 0.85, p.col[1] * 0.95, p.col[2] * 1.0, 0.55], [MAT.SMOOTH_COAT, 0.08, 0.1, 1], [p.col[0] * 0.45, p.col[1] * 0.55, p.col[2] * 0.65, 3], [0, 0, 0, 0.9]));
    if (p.broken) {
      // Spilled glowing puddle & shattered glass shards around base
      pushGroup(glass, 'unitPlane', makeInst([p.x + 1.8, 0.025, p.z + 1.1], 0, 0.4, 0, [3.4, 1, 2.6], [...p.col, 0.65], [MAT.SMOOTH_COAT, 0.05, 0.1, 1], [p.col[0] * 0.85, p.col[1] * 0.85, p.col[2] * 0.85, 3]));
      for (let s = 0; s < 4; s++) {
        const sa = s * 1.45 + 0.3;
        pushGroup(glass, 'crystal', makeInst([p.x + Math.cos(sa) * 2.5, 0.02, p.z + Math.sin(sa) * 2.5], 1.15, sa, 0.35, [0.4, 0.55, 0.4], [0.75, 0.95, 1.0, 0.6], [MAT.SMOOTH_COAT, 0.05, 0.08, 1], [p.col[0] * 0.4, p.col[1] * 0.4, p.col[2] * 0.4, 3]));
      }
    }
    addColCyl(p.x, 0, 5.6, p.z, 2.15);
    addLight(p.x, 3.0, p.z, 13.0, p.col[0], p.col[1], p.col[2], p.broken ? 1.85 : 1.5, 'lab', p.broken ? 3.2 : 0.7);
    interactables.push({ type: 'stasis_pod', x: p.x, y: 2.0, z: p.z, radius: 3.1, broken: p.broken });
  }

  // Damaged computer consoles, tilted server racks & research tables with Poké Balls
  const consoleSpots = [
    [-7.8, -14.5, 0.3], [7.8, -14.5, -0.3], [-15.2, -7.8, 1.4], [15.2, -7.8, -1.4],
    [-15.2, 7.8, 1.8], [15.2, 7.8, -1.8], [-7.8, 14.5, 2.9], [7.8, 14.5, -2.9],
  ];
  for (let i = 0; i < consoleSpots.length; i++) {
    const [cx, cz, ry] = consoleSpots[i];
    const scrCol = i % 2 === 0 ? [0.22, 0.85, 1.0] : [1.0, 0.62, 0.18];
    addBox(cx, 0.55, cz, 2.4, 1.1, 0.95, [0.26, 0.29, 0.34, 0.5], [MAT.LAB_PANEL, 0.38, 0.55, 1], [0, 0, 0, 0], ry);
    addBox(cx, 1.32, cz, 2.1, 0.68, 0.12, [0.10, 0.12, 0.16, 0.85], [MAT.CARBON_TECH, 0.2, 0.6, 1], [0, 0, 0, 0], ry, -0.25);
    addBox(cx + Math.sin(ry) * 0.08, 1.32, cz + Math.cos(ry) * 0.08, 1.88, 0.52, 0.06, [...scrCol, 0.95], [MAT.SMOOTH_COAT, 0.1, 0, 1], [scrCol[0] * 1.9, scrCol[1] * 1.9, scrCol[2] * 1.9, 0], ry, -0.25);
    addColBox(cx, 0.65, cz, 2.0, 1.3, 1.3);
    if (i % 3 === 0) {
      addPokeBall(cx + Math.cos(ry) * 0.65, 1.24, cz - Math.sin(ry) * 0.65, 0.25, ry + 0.5);
    }
  }
  // Abandoned Poké Balls near floor & benches
  addPokeBall(-5.2, 0.12, -5.6, 0.26, 0.9, 0.25);
  addPokeBall(5.6, 0.12, -4.8, 0.24, -1.2, 0.15);
  addPokeBall(-6.4, 0.12, 6.2, 0.25, 2.1, -0.2);

  // Server racks along outer walls (some tilted!)
  for (const [rx, rz, ry, tilt] of [
    [-21.2, -16.5, 0, 0.0], [-21.2, -13.5, 0, 0.09], [21.2, -16.5, Math.PI, 0.0],
    [21.2, -13.5, Math.PI, -0.06], [-21.2, 16.5, 0, 0.0], [21.2, 16.5, Math.PI, 0.0],
  ]) {
    addBox(rx, 1.9, rz, 1.3, 3.8, 1.9, [0.16, 0.19, 0.24, 0.72], [MAT.CARBON_TECH, 0.35, 0.72, 1.2], [0, 0, 0, 0], ry, tilt);
    addBox(rx + (rx < 0 ? 0.66 : -0.66), 2.5, rz, 0.06, 0.16, 1.2, [0.22, 0.92, 0.65, 0.9], [MAT.SMOOTH_COAT, 0.1, 0, 1], [0.4, 2.2, 1.5, 0], ry, tilt);
    addBox(rx + (rx < 0 ? 0.66 : -0.66), 1.6, rz, 0.06, 0.16, 1.2, [1.0, 0.45, 0.15, 0.9], [MAT.SMOOTH_COAT, 0.1, 0, 1], [2.2, 0.85, 0.2, 0], ry, tilt);
    addColBox(rx, 1.9, rz, 1.5, 3.8, 2.1);
  }

  // Tactical FPS concrete blast-barricades (cover around central hall without blocking lanes)
  for (const [bx, bz, ry] of [
    [-8.2, -4.4, 0.35], [8.2, -4.4, -0.35], [-8.2, 4.4, -0.35], [8.2, 4.4, 0.35],
    [-4.8, -19.2, 0.0], [4.8, 19.2, 0.0],
  ]) {
    addBox(bx, 0.62, bz, 2.8, 1.24, 0.78, [0.46, 0.48, 0.50, 0.35], [MAT.CONCRETE, 0.78, 0.05, 0.8], [0, 0, 0, 0], ry);
    addBox(bx, 1.26, bz, 2.84, 0.10, 0.82, [0.92, 0.72, 0.16, 0.88], [MAT.CONCRETE, 0.5, 0.1, 1], [0, 0, 0, 0], ry);
    addColBox(bx, 0.65, bz, Math.abs(Math.cos(ry)) * 2.8 + 0.6, 1.3, Math.abs(Math.sin(ry)) * 2.8 + 0.75);
  }

  // 4 Sector Signage Archways leading N / E / W / S
  addSectorArch(0, -25.2, 0, [0.22, 0.98, 0.48], 'forest');
  addSectorArch(25.2, 0, Math.PI * 0.5, [0.32, 0.72, 1.0], 'cavern');
  addSectorArch(-25.2, 0, Math.PI * 0.5, [1.0, 0.48, 0.18], 'arena');
  addSectorArch(0, 25.2, 0, [0.95, 0.76, 0.25], 'sanctum');

  addLight(0, 6.2, 0, 22, 0.72, 0.92, 1.0, 1.85, 'lab', 0.2);
  addSupplyPad(4.4, 0, 10.5, 'lab', [0.22, 0.95, 1.0]);

  // =========================================================================
  // CONNECTING CORRIDORS / BRIDGES (12m+ wide, clear sightlines!)
  // =========================================================================
  const buildCorridor = (x, z, isZ, length, colA, colB) => {
    const sx = isZ ? 14.0 : length;
    const sz = isZ ? length : 14.0;
    pushGroup(opaque, 'unitPlane', makeInst([x, 0.01, z], 0, 0, 0, [sx, 1, sz], [0.58, 0.62, 0.66, 0.3], [MAT.LAB_FLOOR, 0.32, 0.25, 3.0]));
    // Low side guardrails & glowing floor chevrons
    for (const s of [-1, 1]) {
      const rx = isZ ? x + s * 6.5 : x;
      const rz = isZ ? z : z + s * 6.5;
      addBox(rx, 0.58, rz, isZ ? 0.65 : length, 1.16, isZ ? length : 0.65, [0.28, 0.31, 0.36, 0.5], [MAT.RUST_STEEL, 0.45, 0.78, 0.6]);
      addColBox(rx, 0.65, rz, isZ ? 0.75 : length, 1.3, isZ ? length : 0.75);
      // Glowing rail cap strip
      const rCol = s < 0 ? colA : colB;
      addBox(rx, 1.22, rz, isZ ? 0.35 : length * 0.9, 0.14, isZ ? length * 0.9 : 0.35, [...rCol, 0.95], [MAT.SMOOTH_COAT, 0.1, 0.1, 1], [rCol[0] * 2.2, rCol[1] * 2.2, rCol[2] * 2.2, 0]);
    }
    // Overhead steel rib frames every 5m
    const steps = 2;
    for (let i = 0; i < steps; i++) {
      const o = (i - 0.5) * (length * 0.5);
      const fx = isZ ? x : x + o;
      const fz = isZ ? z + o : z;
      pushGroup(opaque, 'arch', makeInst([fx, 0.1, fz], 0, isZ ? 0 : Math.PI * 0.5, 0, [1.85, 1.55, 0.75], [0.26, 0.29, 0.33, 0.55], [MAT.RUST_STEEL, 0.5, 0.72, 0.6]));
      // Floor chevron indicator bar
      addBox(fx, 0.025, fz, isZ ? 4.4 : 0.55, 0.04, isZ ? 0.55 : 4.4, [...colA, 0.9], [MAT.SMOOTH_COAT, 0.15, 0.1, 1], [colA[0] * 1.5, colA[1] * 1.5, colA[2] * 1.5, 0]);
    }
  };
  buildCorridor(0, -30.5, true, 12.0, [0.22, 0.95, 0.48], [0.35, 0.92, 0.62]);   // N -> Forest
  buildCorridor(30.5, 0, false, 12.0, [0.28, 0.85, 1.0], [0.72, 0.35, 1.0]);   // E -> Cavern
  buildCorridor(-30.5, 0, false, 12.0, [1.0, 0.52, 0.18], [1.0, 0.75, 0.25]);  // W -> Arena
  buildCorridor(0, 30.5, true, 12.0, [1.0, 0.34, 0.10], [0.35, 0.88, 1.0]);    // S -> Extremes (Magma left / Ice right!)

  // =========================================================================
  // 1. OVERGROWN BIOSPHERE FOREST [0, -56]
  // =========================================================================
  pushGroup(opaque, 'forestTerrain', makeInst([FOREST_C[0], -0.015, FOREST_C[1]], 0, 0, 0, [1, 1, 1], [1, 1, 1, 0], [MAT.FOREST_GROUND, 0.85, 0.0, 1.0]));

  // Reflective forest plunge pool & winding river water
  pushGroup(water, 'unitPlane', makeInst([4.0, FOREST_WATER_Y, -69.5], 0, 0, 0, [24.0, 1, 16.0], [0.14, 0.52, 0.66, 0.9], [0, 0, 0, 1], [0, 0, 0, 0]));
  pushGroup(water, 'unitPlane', makeInst([10.5, FOREST_WATER_Y - 0.01, -64.5], 0, -0.18, 0, [28.0, 1, 8.8], [0.14, 0.50, 0.62, 0.9], [0, 0, 0, 1], [0, 0, 0, 0]));
  waterPlanes.push({ type: 'water', minX: -8, maxX: 25, minZ: -78, maxZ: -60, y: FOREST_WATER_Y, biome: 'forest' });

  // Dramatic Tiered Mossy Waterfall Cliff Wall at Far North (z ~ -80..-84)
  const cliffBoulders = [
    [-12, 6.2, -82, 7.5, 11.0, 5.5], [-4.5, 7.0, -83.5, 6.8, 12.2, 5.2],
    [1.0, 6.8, -84.2, 7.8, 12.0, 5.4], [7.5, 7.2, -83.5, 7.4, 12.6, 5.6],
    [14.5, 6.0, -82.0, 7.2, 10.6, 5.2], [-18.5, 4.4, -79.0, 5.5, 7.8, 4.6],
    [20.5, 4.6, -78.5, 5.8, 8.2, 4.8],
  ];
  for (let i = 0; i < cliffBoulders.length; i++) {
    const [bx, by, bz, sx, sy, sz] = cliffBoulders[i];
    const rk = i % 2 === 0 ? 'rock1' : 'rock2';
    pushGroup(opaque, rk, makeInst([bx, by, bz], 0.08 * (i - 3), i * 0.9, 0.05, [sx, sy, sz], [0.68, 0.74, 0.64, 0.2], [MAT.MOSS_STONE, 0.85, 0.0, 1.5]));
    addColBox(bx, by, bz, sx * 1.4, sy * 1.5, sz * 1.4);
  }
  // 3 Layered Animated Waterfall Ribbons plunging down into plunge pool!
  pushGroup(water, 'waterfallRibbon', makeInst([2.4, -0.35, -77.6], 0, 0, 0, [5.8, 13.8, 4.2], [0.75, 0.95, 1.0, 1.0], [0, 0, 0, 1], [0, 0, 0, 1]));
  pushGroup(water, 'waterfallRibbon', makeInst([1.1, -0.35, -77.1], 0, 0.06, 0, [3.0, 13.4, 3.6], [0.85, 0.98, 1.0, 1.0], [0, 0, 0, 1], [0, 0, 0, 1]));
  pushGroup(water, 'waterfallRibbon', makeInst([4.1, -0.35, -77.2], 0, -0.05, 0, [2.6, 13.2, 3.4], [0.80, 0.96, 1.0, 1.0], [0, 0, 0, 1], [0, 0, 0, 1]));
  addLight(2.6, 4.2, -74.0, 20.0, 0.55, 0.92, 1.0, 2.0, 'forest', 1.1);

  // 22+ Tall Realistic Trees (furrowed trunks + multi-lobe wind-swaying canopies mode=2)
  const treePositions = [
    [-19, -39, 12.2], [-14, -46, 10.6], [-23, -52, 13.4], [-17, -58, 11.4],
    [-25, -63, 12.8], [-12, -64, 9.8],  [-21, -70, 11.8], [-14, -74, 13.0],
    [13, -38, 11.6],  [19, -42, 13.0],  [24, -49, 11.2],  [17, -51, 10.0],
    [26, -57, 13.6],  [22, -72, 12.2],  [14, -75, 11.8],  [28, -66, 12.8],
    [-9, -38, 9.4],   [10, -45, 9.8],   [-28, -45, 12.4], [27, -42, 11.6],
    [-6, -77, 10.5],  [10, -56, 10.8],  [-15, -33, 9.8],  [15, -33, 10.2],
  ];
  for (let i = 0; i < treePositions.length; i++) {
    const [tx, tz, h] = treePositions[i];
    const gy = getGroundHeight(tx, tz);
    if (gy < FOREST_WATER_Y + 0.08) continue;
    const radScale = 0.85 + (i % 4) * 0.14;
    const ry = rng() * Math.PI * 2;
    pushGroup(opaque, 'treeTrunk', makeInst([tx, gy - 0.15, tz], 0.02 * (rng() - 0.5), ry, 0.02 * (rng() - 0.5), [radScale * 1.15, h * 0.72, radScale * 1.15], [0.88, 0.78, 0.68, 0.25], [MAT.BARK, 0.9, 0.0, 1.5]));
    // 2–3 tiered lush wind-swaying foliage canopies (mode = 2!)
    const gShade = 0.82 + (i % 3) * 0.18;
    const cTint1 = [0.68 * gShade, 0.96 * gShade, 0.52 * gShade, 0.3];
    const cTint2 = [0.82 * gShade, 1.08 * gShade, 0.56 * gShade, 0.32];
    const cScale = h * 0.29;
    pushGroup(opaque, 'treeCanopy', makeInst([tx, gy + h * 0.62, tz], 0, ry, 0, [cScale * 1.25, cScale * 0.95, cScale * 1.25], cTint1, [MAT.FOLIAGE, 0.65, 0.0, 1.5], [0, 0, 0, 2]));
    pushGroup(opaque, 'treeCanopy', makeInst([tx + 0.4, gy + h * 0.78, tz - 0.3], 0.08, ry + 1.8, -0.05, [cScale * 0.92, cScale * 0.82, cScale * 0.92], cTint2, [MAT.FOLIAGE, 0.62, 0.0, 1.5], [0, 0, 0, 2]));
    addColCyl(tx, gy, gy + h * 0.6, tz, 0.52 * radScale);
  }

  // Overgrown ruined moss-stone pillars & broken archway framing the glade
  for (const [px, pz, ph] of [
    [-7.5, -48.5, 5.2], [7.5, -48.5, 4.4], [-7.5, -58.5, 3.6], [7.5, -58.5, 5.6],
  ]) {
    const gy = getGroundHeight(px, pz);
    addBox(px, gy + ph * 0.5, pz, 1.45, ph, 1.45, [0.84, 0.92, 0.80, 0.2], [MAT.MOSS_STONE, 0.84, 0.0, 0.8]);
    addBox(px, gy + 0.25, pz, 1.9, 0.5, 1.9, [0.80, 0.88, 0.78, 0.2], [MAT.MOSS_STONE, 0.86, 0.0, 0.8]);
    addColBox(px, gy + ph * 0.5, pz, 1.55, ph, 1.55);
  }
  pushGroup(opaque, 'arch', makeInst([0, getGroundHeight(0, -48.5), -48.5], 0, 0, 0, [2.15, 1.65, 1.3], [0.82, 0.90, 0.78, 0.2], [MAT.MOSS_STONE, 0.82, 0.0, 0.5]));

  // Mossy boulders, wind-swaying tall grass tufts & glowing spore mushrooms
  for (let i = 0; i < 16; i++) {
    const ang = rng() * Math.PI * 2;
    const rad = 11 + rng() * 19;
    const bx = FOREST_C[0] + Math.cos(ang) * rad;
    const bz = FOREST_C[1] + Math.sin(ang) * rad;
    if (Math.abs(bx) < 6.0 && bz > -48) continue;
    const gy = getGroundHeight(bx, bz);
    const sc = 1.0 + rng() * 1.4;
    pushGroup(opaque, i % 2 === 0 ? 'rock1' : 'rock2', makeInst([bx, gy + sc * 0.25, bz], rng() * 0.2, rng() * Math.PI * 2, rng() * 0.2, [sc, sc * 0.72, sc * 0.9], [0.76, 0.86, 0.72, 0.22], [MAT.MOSS_STONE, 0.85, 0.0, 1.2]));
    if (sc > 1.6) addColCyl(bx, gy, gy + sc * 1.1, bz, sc * 0.85);
  }
  for (let i = 0; i < 54; i++) {
    const gx = FOREST_C[0] + (rng() - 0.5) * 48;
    const gz = FOREST_C[1] + (rng() - 0.5) * 46;
    if (Math.abs(gx) < 3.6 && gz > -46) continue;
    const gy = getGroundHeight(gx, gz);
    if (gy < FOREST_WATER_Y + 0.05) continue;
    const sc = 0.75 + rng() * 0.95;
    pushGroup(opaque, 'grassTuft', makeInst([gx, gy - 0.05, gz], 0, rng() * Math.PI * 2, 0, [sc, sc * 1.1, sc], [0.65, 0.98, 0.45, 0.35], [MAT.FOLIAGE, 0.65, 0.0, 1], [0, 0, 0, 2]));
  }
  // Glowing spore mushrooms near clearing & pool edge
  const mushSpots = [
    [-5.5, -52], [-10.5, -57], [-8.2, -62], [6.5, -52], [11.5, -55], [-4.5, -67], [13.5, -68],
  ];
  for (const [mx, mz] of mushSpots) {
    const gy = getGroundHeight(mx, mz);
    if (gy < FOREST_WATER_Y) continue;
    for (let k = 0; k < 3; k++) {
      const ox = (k - 1) * 0.42, oz = (rng() - 0.5) * 0.5;
      const h = 0.45 + rng() * 0.45;
      addCyl(mx + ox, gy + h * 0.5, mz + oz, 0.07, h, [0.78, 0.88, 0.82, 0.5], [MAT.SMOOTH_COAT, 0.5, 0, 1]);
      pushGroup(opaque, 'hemiTop', makeInst([mx + ox, gy + h, mz + oz], 0, 0, 0, [0.48 + k * 0.08, 0.28, 0.48 + k * 0.08], [0.28, 1.0, 0.75, 0.9], [MAT.SMOOTH_COAT, 0.2, 0, 1], [0.35, 1.65, 1.25, 0]));
    }
    addLight(mx, gy + 0.9, mz, 7.5, 0.28, 1.0, 0.76, 1.15, 'forest', 1.2);
  }
  addSupplyPad(-9.5, getGroundHeight(-9.5, -45.5), -45.5, 'forest', [0.32, 1.0, 0.52]);

  // =========================================================================
  // 2. SUBTERRANEAN CRYSTAL CAVERN [58, 0]
  // =========================================================================
  pushGroup(opaque, 'cavernTerrain', makeInst([CAVERN_C[0], -0.015, CAVERN_C[1]], 0, 0, 0, [1, 1, 1], [0.72, 0.72, 0.88, 0.22], [MAT.MOSS_STONE, 0.65, 0.08, 1.0]));
  // Subterranean glowing reflective pool
  pushGroup(water, 'unitPlane', makeInst([66.0, CAVERN_WATER_Y, 0.0], 0, 0, 0, [22.0, 1, 22.0], [0.18, 0.68, 0.95, 0.92], [0, 0, 0, 1], [0, 0, 0, 0]));
  waterPlanes.push({ type: 'water', minX: 55, maxX: 77, minZ: -11, maxZ: 11, y: CAVERN_WATER_Y, biome: 'cavern' });

  // Perimeter ring of jagged basalt cave boulders (leaving wide West opening for Lab corridor!)
  const cavWallCount = 16;
  for (let i = 0; i < cavWallCount; i++) {
    const a = (i / cavWallCount) * Math.PI * 2;
    const bx = CAVERN_C[0] + Math.cos(a) * 26.8;
    const bz = CAVERN_C[1] + Math.sin(a) * 25.8;
    // Leave wide west entrance opening toward Lab corridor
    if (bx < 40 && Math.abs(bz) < 9.5) continue;
    const h = 11.5 + rng() * 6.5;
    const w = 5.4 + rng() * 2.4;
    pushGroup(opaque, i % 2 === 0 ? 'rock1' : 'rock2', makeInst([bx, h * 0.35, bz], (rng() - 0.5) * 0.2, a, (rng() - 0.5) * 0.2, [w, h, w], [0.22, 0.20, 0.32, 0.55], [MAT.VOLCANIC, 0.78, 0.1, 1.2]));
    addColCyl(bx, 0, h, bz, w * 0.72);
  }
  // Dramatic partial cavern ceiling rock ribs framing central open skylight
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const cx = CAVERN_C[0] + Math.cos(a) * 18.0;
    const cz = CAVERN_C[1] + Math.sin(a) * 18.0;
    pushGroup(opaque, 'rock2', makeInst([cx, 13.5, cz], 0.45, a, 0.2, [7.8, 3.2, 5.2], [0.16, 0.14, 0.26, 0.65], [MAT.CONCRETE, 0.85, 0.05, 1]));
  }

  // 28+ Glowing Faceted Cyan / Magenta / Amethyst Crystal Clusters!
  const crystalPalette = [
    [0.24, 0.88, 1.0],
    [0.82, 0.32, 1.0],
    [0.44, 0.52, 1.0],
    [0.18, 1.0, 0.82],
  ];
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2 + rng() * 0.18;
    const ring = i < 16 ? (17.0 + rng() * 5.8) : (10.5 + rng() * 5.5);
    const cx = CAVERN_C[0] + Math.cos(a) * ring;
    const cz = CAVERN_C[1] + Math.sin(a) * ring;
    if (cx < 42 && Math.abs(cz) < 7.8) continue;
    const gy = getGroundHeight(cx, cz);
    const col = crystalPalette[i % crystalPalette.length];
    const sc = i < 16 ? (1.45 + rng() * 1.4) : (0.72 + rng() * 0.72);
    pushGroup(opaque, 'crystalCluster', makeInst([cx, gy - 0.15, cz], (rng() - 0.5) * 0.28, rng() * Math.PI * 2, (rng() - 0.5) * 0.28, [sc, sc * (1.1 + rng() * 0.45), sc], [...col, 0.88], [MAT.CRYSTAL, 0.12, 0.25, 1.2], [col[0] * 1.65, col[1] * 1.65, col[2] * 1.65, 1], [0, 0, 0, 0.9]));
    if (sc > 1.35) addColCyl(cx, gy, gy + sc * 2.4, cz, sc * 0.55);
    if (i % 5 === 0) {
      addLight(cx, gy + sc * 1.4, cz, 14.5, col[0], col[1], col[2], 1.9, 'cavern', 0.9 + (i % 3) * 0.4);
    }
  }
  // Hero twin crystals flanking central skylight pool
  for (const [hx, hz, col] of [[66, -9.2, [0.24, 0.92, 1.0]], [66, 9.2, [0.85, 0.34, 1.0]]]) {
    pushGroup(opaque, 'crystalCluster', makeInst([hx, -0.25, hz], 0.15, hz > 0 ? 0.8 : -0.6, 0.1, [2.35, 3.3, 2.35], [...col, 0.88], [MAT.CRYSTAL, 0.1, 0.28, 1.2], [col[0] * 2.1, col[1] * 2.1, col[2] * 2.1, 1], [0, 0, 0, 1.1]));
    addColCyl(hx, 0, 6.0, hz, 1.35);
    addLight(hx, 3.2, hz, 18.0, col[0], col[1], col[2], 2.25, 'cavern', 1.1);
  }

  // Abandoned research scanning tripods & amber hazard beacons
  for (const [tx, tz, ry] of [[50, -6.5, 0.5], [50, 6.5, -0.5], [56, 11.5, 2.4]]) {
    const gy = getGroundHeight(tx, tz);
    for (let k = 0; k < 3; k++) {
      const la = (k / 3) * Math.PI * 2 + ry;
      addCyl(tx + Math.cos(la) * 0.45, gy + 0.85, tz + Math.sin(la) * 0.45, 0.055, 1.9, [0.32, 0.34, 0.38, 0.5], [MAT.RUST_STEEL, 0.4, 0.8, 1], [0, 0, 0, 0], -la, 0, 0.38);
    }
    addBox(tx, gy + 1.85, tz, 0.52, 0.36, 0.65, [0.18, 0.22, 0.28, 0.7], [MAT.CARBON_TECH, 0.3, 0.75, 1], [0, 0, 0, 0], ry);
    addBox(tx + Math.sin(ry) * 0.34, gy + 1.85, tz + Math.cos(ry) * 0.34, 0.22, 0.22, 0.12, [1.0, 0.62, 0.18, 0.95], [MAT.SMOOTH_COAT, 0.1, 0, 1], [2.4, 1.3, 0.25, 0], ry);
    addColCyl(tx, gy, gy + 2.0, tz, 0.55);
  }
  addSupplyPad(45.5, 0, -9.0, 'cavern', [0.42, 0.78, 1.0]);

  // =========================================================================
  // 3. RUINED BATTLE ARENA [-58, 0]
  // =========================================================================
  pushGroup(opaque, 'unitPlane', makeInst([ARENA_C[0], 0, ARENA_C[1]], 0, 0, 0, [62, 1, 62], [0.95, 0.86, 0.78, 0.22], [MAT.ARENA_FLOOR, 0.66, 0.05, 8.0]));

  // Iconic crisp painted Red/White Poké-ring combat floor!
  pushGroup(opaque, 'arenaRedHalf', makeInst([ARENA_C[0], 0.025, ARENA_C[1]], 0, Math.PI * 0.5, 0, [1, 1, 1], [0.84, 0.16, 0.14, 0.88], [MAT.CONCRETE, 0.65, 0.02, 1]));
  pushGroup(opaque, 'arenaWhiteHalf', makeInst([ARENA_C[0], 0.025, ARENA_C[1]], 0, Math.PI * 0.5, 0, [1, 1, 1], [0.90, 0.86, 0.80, 0.88], [MAT.CONCRETE, 0.65, 0.02, 1]));
  addBox(ARENA_C[0], 0.032, ARENA_C[1], 0.72, 0.02, 27.6, [0.10, 0.10, 0.12, 0.92], [MAT.CONCRETE, 0.55, 0.05, 1]);
  pushGroup(opaque, 'arenaOuterRing', makeInst([ARENA_C[0], 0.034, ARENA_C[1]], 0, 0, 0, [1, 1, 1], [0.12, 0.12, 0.14, 0.92], [MAT.CONCRETE, 0.55, 0.05, 1]));
  pushGroup(opaque, 'arenaInnerRing', makeInst([ARENA_C[0], 0.036, ARENA_C[1]], 0, 0, 0, [1, 1, 1], [0.10, 0.10, 0.12, 0.95], [MAT.CONCRETE, 0.5, 0.08, 1]));
  pushGroup(opaque, 'arenaCenterDisc', makeInst([ARENA_C[0], 0.038, ARENA_C[1]], 0, 0, 0, [1, 1, 1], [0.95, 0.90, 0.82, 0.95], [MAT.SMOOTH_COAT, 0.35, 0.1, 1], [0.35, 0.22, 0.10, 0]));

  // Tiered Ruined Circular Stadium Walls & Bleacher Seating (wide E entrance toward Lab!)
  const seatSegs = 20;
  for (let i = 0; i < seatSegs; i++) {
    const a = (i / seatSegs) * Math.PI * 2;
    const cosA = Math.cos(a), sinA = Math.sin(a);
    // Open east corridor entrance
    if (cosA > 0.78 && Math.abs(sinA) < 0.42) continue;
    // Ruined dramatic gap on far NW side revealing sunset sky!
    const ruined = (i === 11 || i === 12);
    const tierCount = ruined ? 2 : 3;
    for (let t = 0; t < tierCount; t++) {
      const r = 19.2 + t * 2.6;
      const h = (t + 1) * 1.45;
      const bx = ARENA_C[0] + cosA * r;
      const bz = ARENA_C[1] + sinA * r;
      addBox(bx, h * 0.5, bz, 6.2, h, 2.6, [0.54 - t * 0.05, 0.46 - t * 0.04, 0.42 - t * 0.03, 0.38], [MAT.CONCRETE, 0.84, 0.04, 0.6], [0, 0, 0, 0], -a + Math.PI * 0.5);
      if (t === 0) addColBox(bx, 1.5, bz, 4.6, 3.0, 4.6);
    }
    // Outer upper perimeter wall facade
    if (!ruined) {
      const wx = ARENA_C[0] + cosA * 27.0;
      const wz = ARENA_C[1] + sinA * 27.0;
      addBox(wx, 4.2, wz, 8.6, 8.4, 2.2, [0.46, 0.38, 0.34, 0.42], [MAT.CONCRETE, 0.86, 0.06, 0.5], [0, 0, 0, 0], -a + Math.PI * 0.5);
    }
  }

  // 4 Massive Ruined Concrete Floodlight Towers (one tilted for dramatic ruin feel!)
  const towerAngles = [Math.PI * 0.28, Math.PI * 0.72, Math.PI * 1.28, Math.PI * 1.72];
  for (let i = 0; i < towerAngles.length; i++) {
    const a = towerAngles[i];
    const tx = ARENA_C[0] + Math.cos(a) * 26.2;
    const tz = ARENA_C[1] + Math.sin(a) * 26.2;
    const tilt = i === 1 ? 0.14 : 0.0;
    const h = i === 1 ? 14.5 : 16.5;
    addBox(tx, h * 0.5, tz, 2.2, h, 2.2, [0.38, 0.34, 0.32, 0.45], [MAT.CONCRETE, 0.8, 0.15, 0.6], [0, 0, 0, 0], -a, tilt);
    // Angled lamp bank head
    const lCol = i === 1 ? [1.0, 0.45, 0.16] : [1.0, 0.82, 0.52];
    addBox(tx - Math.cos(a) * 1.1, h - 0.8, tz - Math.sin(a) * 1.1, 4.8, 2.1, 1.4, [0.22, 0.22, 0.25, 0.7], [MAT.RUST_STEEL, 0.45, 0.8, 0.6], [0, 0, 0, 0], -a + Math.PI * 0.5, 0.35);
    addBox(tx - Math.cos(a) * 1.7, h - 1.1, tz - Math.sin(a) * 1.7, 4.1, 1.35, 0.22, [...lCol, 0.95], [MAT.SMOOTH_COAT, 0.1, 0, 1], [lCol[0] * 3.0, lCol[1] * 3.0, lCol[2] * 3.0, 0], -a + Math.PI * 0.5, 0.35);
    addColBox(tx, h * 0.5, tz, 2.6, h, 2.6);
    addLight(tx - Math.cos(a) * 3.5, h - 3.5, tz - Math.sin(a) * 3.5, 24.0, lCol[0], lCol[1], lCol[2], 2.2, 'arena', i === 1 ? 4.2 : 0.0);
  }

  // Scorched tactical blast pillars & broken energy barriers around outer combat circle
  for (const a of [0.65, 2.48, 3.8, 5.62]) {
    const px = ARENA_C[0] + Math.cos(a) * 11.4;
    const pz = ARENA_C[1] + Math.sin(a) * 11.4;
    addBox(px, 1.35, pz, 1.8, 2.7, 1.8, [0.34, 0.30, 0.28, 0.45], [MAT.CONCRETE, 0.82, 0.08, 0.8], [0, 0, 0, 0], a);
    addBox(px, 2.75, pz, 2.1, 0.24, 2.1, [0.95, 0.45, 0.18, 0.9], [MAT.RUST_STEEL, 0.45, 0.65, 1], [1.4, 0.48, 0.12, 0], a);
    addColBox(px, 1.35, pz, 1.95, 2.7, 1.95);
    // Cracked energy barrier panel
    pushGroup(glass, 'box', makeInst([px + Math.cos(a + 1.57) * 2.0, 1.0, pz + Math.sin(a + 1.57) * 2.0], 0, -a + Math.PI * 0.5, 0.08, [2.4, 1.85, 0.14], [1.0, 0.48, 0.22, 0.55], [MAT.SMOOTH_COAT, 0.1, 0.1, 1], [0.95, 0.36, 0.12, 3]));
  }
  addSupplyPad(-46.8, 0, 7.2, 'arena', [1.0, 0.54, 0.18]);

  // =========================================================================
  // 4. EXTREMES WING & LEGENDARY SANCTUM [0, 58]
  // =========================================================================
  // West Half: Scorched Volcanic Basalt Terrain
  pushGroup(opaque, 'unitPlane', makeInst([-17.5, 0, SANCTUM_C[1]], 0, 0, 0, [35.0, 1, 64.0], [0.52, 0.42, 0.40, 0.35], [MAT.VOLCANIC, 0.72, 0.08, 7.0]));
  // East Half: Shimmering Glacial Ice Floor (clearcoat wet mode = 1!)
  pushGroup(opaque, 'unitPlane', makeInst([17.5, 0, SANCTUM_C[1]], 0, 0, 0, [35.0, 1, 64.0], [0.78, 0.92, 1.0, 0.35], [MAT.GLACIAL_ICE, 0.14, 0.12, 7.0], [0, 0, 0, 1]));

  // Glowing Molten Magma River on the West Wing (waterGroups mode = 2!)
  pushGroup(water, 'magmaRiver', makeInst([-19.5, MAGMA_Y, SANCTUM_C[1]], 0, 0, 0, [1, 1, 1], [1.0, 0.42, 0.08, 1.0], [0, 0, 0, 1], [0, 0, 0, 2]));
  waterPlanes.push({ type: 'magma', minX: -27, maxX: -12, minZ: 31, maxZ: 86, y: MAGMA_Y, biome: 'sanctum' });

  // Reinforced Steel Footbridge crossing the Magma River at z = 58
  addBox(-19.5, 0.16, 58.0, 12.2, 0.34, 5.2, [0.24, 0.25, 0.28, 0.65], [MAT.RUST_STEEL, 0.45, 0.78, 1.0]);
  for (const s of [-1, 1]) {
    addBox(-19.5, 0.85, 58.0 + s * 2.5, 11.8, 0.9, 0.28, [0.34, 0.28, 0.26, 0.6], [MAT.RUST_STEEL, 0.45, 0.78, 1]);
  }
  addLight(-19.5, 1.4, 50.0, 20.0, 1.0, 0.38, 0.08, 2.3, 'sanctum', 1.8);
  addLight(-19.5, 1.4, 67.0, 20.0, 1.0, 0.42, 0.08, 2.3, 'sanctum', 1.5);

  // West Volcanic Obsidian Pillars & Glowing Ember Vents
  for (const [vx, vz, h] of [
    [-28, 44, 12.5], [-29, 58, 14.2], [-27, 72, 13.0], [-14, 79, 10.6], [-23, 37, 9.2],
  ]) {
    pushGroup(opaque, 'rock2', makeInst([vx, h * 0.38, vz], 0.08, vx * 0.2, -0.06, [3.6, h * 0.68, 3.6], [0.18, 0.12, 0.12, 0.55], [MAT.VOLCANIC, 0.75, 0.15, 1.4]));
    addColCyl(vx, 0, h, vz, 2.4);
  }
  for (const [ex, ez] of [[-12.5, 44.5], [-13.2, 70.5], [-26.2, 51.0]]) {
    pushGroup(opaque, 'cone', makeInst([ex, 1.1, ez], 0, 0, 0, [2.6, 2.2, 2.6], [0.18, 0.12, 0.10, 0.55], [MAT.VOLCANIC, 0.85, 0.05, 1]));
    pushGroup(opaque, 'sphereLow', makeInst([ex, 2.0, ez], 0, 0, 0, [0.95, 0.5, 0.95], [1.0, 0.42, 0.08, 0.95], [MAT.SMOOTH_COAT, 0.1, 0, 1], [3.2, 1.1, 0.15, 0]));
    addColCyl(ex, 0, 2.2, ez, 1.15);
  }

  // East Wing: Shimmering Translucent Glacial Ice Spires & Frost Clusters!
  const iceSpires = [
    [16, 40, 1.9, 9.5, -0.18], [23, 46, 2.6, 13.0, -0.22], [27, 56, 2.8, 15.0, -0.16],
    [24, 67, 2.5, 12.8, 0.18], [17, 76, 2.2, 11.2, 0.22], [11, 79, 1.6, 7.6, -0.14],
    [29, 43, 2.4, 11.0, 0.2],  [28, 74, 2.2, 10.6, -0.22],
  ];
  for (const [ix, iz, sc, h, tilt] of iceSpires) {
    // Solid core frost spire
    pushGroup(opaque, 'crystal', makeInst([ix, -0.2, iz], tilt * 0.5, ix * 0.4, tilt, [sc * 1.45, h * 0.52, sc * 1.45], [0.68, 0.90, 1.0, 0.52], [MAT.GLACIAL_ICE, 0.1, 0.15, 1.2], [0.18, 0.46, 0.72, 1], [0, 0, 0, 0.95]));
    // Translucent outer ice sheath
    pushGroup(glass, 'crystal', makeInst([ix, -0.1, iz], tilt * 0.5, ix * 0.4 + 0.5, tilt, [sc * 1.85, h * 0.58, sc * 1.85], [0.76, 0.96, 1.0, 0.65], [MAT.SMOOTH_COAT, 0.06, 0.1, 1], [0.22, 0.58, 0.92, 3], [0, 0, 0, 1.0]));
    addColCyl(ix, 0, h, iz, sc * 0.95);
  }
  addLight(20.0, 4.8, 52.0, 22.0, 0.42, 0.85, 1.0, 2.1, 'sanctum', 0.6);
  addLight(20.0, 4.8, 67.0, 22.0, 0.52, 0.90, 1.0, 2.0, 'sanctum', 0.8);

  // Far South Enclosure Walls (dramatic framing horizon behind Sanctum!)
  for (const [sx, sz, w, h] of [
    [-20, 88.5, 22, 11], [20, 88.5, 22, 11], [-33.5, 58, 4, 12], [33.5, 58, 4, 12],
  ]) {
    const isMagmaSide = sx < 0;
    pushGroup(opaque, 'rock1', makeInst([sx, h * 0.35, sz], 0, 0.3, 0, [w * 0.55, h * 0.8, isMagmaSide ? 4.5 : 32.0], isMagmaSide ? [0.22, 0.16, 0.16, 0.5] : [0.68, 0.86, 0.98, 0.42], isMagmaSide ? [MAT.VOLCANIC, 0.8, 0.1, 1.5] : [MAT.GLACIAL_ICE, 0.25, 0.1, 1.5]));
  }

  // Elevated Central Legendary Sanctum Dais [0, 58] (matches sanctumHeightAt exactly!)
  addCyl(SANCTUM_C[0], 0.275, SANCTUM_C[1], 10.5, 0.55, [0.26, 0.28, 0.34, 0.48], [MAT.LAB_PANEL, 0.32, 0.48, 2.0]);
  addCyl(SANCTUM_C[0], 0.60, SANCTUM_C[1], 7.0, 1.20, [0.20, 0.22, 0.28, 0.55], [MAT.CARBON_TECH, 0.22, 0.65, 2.0]);
  // Glowing golden-cyan apex ring inlaid on upper dais platform
  pushGroup(opaque, 'floorRing', makeInst([SANCTUM_C[0], 1.22, SANCTUM_C[1]], 0, 0, 0, [6.4, 1, 6.4], [0.45, 0.92, 1.0, 0.92], [MAT.SMOOTH_COAT, 0.12, 0.2, 1], [0.45, 1.45, 2.15, 0]));
  pushGroup(opaque, 'floorRing', makeInst([SANCTUM_C[0], 1.225, SANCTUM_C[1]], 0, 0, 0, [4.2, 1, 4.2], [1.0, 0.78, 0.28, 0.92], [MAT.SMOOTH_COAT, 0.12, 0.2, 1], [1.85, 1.22, 0.32, 0]));

  // 4 Wide Walkable Ramps on N / S / E / W
  const rampLen = 7.95;
  const rampSlope = Math.atan2(1.20, 7.75);
  for (const [rx, rz, rotX, rotZ, sx, sz] of [
    [0, 58 - 10.75, -rampSlope, 0, 5.4, rampLen], // N ramp
    [0, 58 + 10.75,  rampSlope, 0, 5.4, rampLen], // S ramp
    [10.75, 58, 0,  rampSlope, rampLen, 5.4],     // E ramp
    [-10.75, 58, 0, -rampSlope, rampLen, 5.4],    // W ramp
  ]) {
    addBox(rx, 0.56, rz, sx, 0.26, sz, [0.30, 0.32, 0.38, 0.5], [MAT.LAB_PANEL, 0.36, 0.55, 0.8], [0, 0, 0, 0], 0, rotX, rotZ);
  }

  // 8 Obsidian Monolith Columns ringing the Sanctum dais!
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const mx = SANCTUM_C[0] + Math.cos(a) * 8.2;
    const mz = SANCTUM_C[1] + Math.sin(a) * 8.2;
    const isWest = Math.cos(a) < 0;
    const runeCol = isWest ? [1.0, 0.58, 0.18] : [0.32, 0.92, 1.0];
    addBox(mx, 4.4, mz, 1.15, 7.6, 1.15, [0.10, 0.11, 0.15, 0.82], [MAT.CARBON_TECH, 0.26, 0.65, 1.0], [0, 0, 0, 0], -a);
    // Glowing rune inlay facing inward
    addBox(mx - Math.cos(a) * 0.58, 4.2, mz - Math.sin(a) * 0.58, 0.18, 5.2, 0.14, [...runeCol, 0.95], [MAT.SMOOTH_COAT, 0.1, 0.1, 1], [runeCol[0] * 2.5, runeCol[1] * 2.5, runeCol[2] * 2.5, 0], -a);
    addColBox(mx, 4.4, mz, 1.25, 7.6, 1.25);
  }

  // Central Legendary Sanctum Altar Pedestal
  addCyl(SANCTUM_C[0], 1.75, SANCTUM_C[1], 1.15, 1.1, [0.18, 0.20, 0.26, 0.72], [MAT.CARBON_TECH, 0.22, 0.78, 1.2]);
  addCyl(SANCTUM_C[0], 2.34, SANCTUM_C[1], 1.32, 0.16, [0.95, 0.80, 0.35, 0.92], [MAT.SMOOTH_COAT, 0.14, 0.75, 1], [1.4, 0.98, 0.28, 0]);
  addColCyl(SANCTUM_C[0], 1.2, 2.6, SANCTUM_C[1], 1.25);
  interactables.push({ type: 'sanctum_altar', x: SANCTUM_C[0], y: 2.5, z: SANCTUM_C[1], radius: 4.5, biome: 'sanctum' });
  addLight(SANCTUM_C[0], 5.6, SANCTUM_C[1], 28.0, 0.62, 0.88, 1.0, 2.8, 'sanctum', 1.2);
  addSupplyPad(-5.2, 0, 41.5, 'sanctum', [1.0, 0.84, 0.32]);

  // Upload all static GPU batches in one shot!
  renderer.setStaticBatches(opaque, glass, water);

  // =========================================================================
  // SPAWN NODES (6+ per biome, guaranteed clear of colliders & water!)
  // =========================================================================
  const rawSpawns = [
    // Lab
    [-5.5, -12], [5.5, -12], [-16.5, 0], [16.5, 0], [-5.5, 13.5], [5.5, 13.5],
    // Forest
    [-5.5, -42], [5.5, -42], [-11, -54], [8.5, -51], [0, -57], [-10.5, -66], [4.5, -55],
    // Cavern
    [46, 0], [52, -12], [52, 12], [60, -13], [60, 13], [73.5, -11.5], [73.5, 11.5],
    // Arena
    [-44, 0], [-52, -9], [-52, 9], [-58, 0], [-64.5, -5.5], [-64.5, 5.5], [-58, -14],
    // Sanctum
    [-8.5, 48], [8.5, 48], [-10, 58], [10, 58], [0, 72], [-8, 70], [8, 70],
  ];
  for (const [sx, sz] of rawSpawns) {
    let biomeId = 'lab';
    if (sz < -28) biomeId = 'forest';
    else if (sx > 32) biomeId = 'cavern';
    else if (sx < -32) biomeId = 'arena';
    else if (sz > 28) biomeId = 'sanctum';
    spawnNodes.push({ x: sx, y: getGroundHeight(sx, sz), z: sz, biome: biomeId });
  }

  // Dynamic prop list for updateWorldDynamic
  const arenaDrones = [
    { x: -64, y: 5.4, z: -8, phase: 0.0, tilt: 0.25 },
    { x: -52, y: 6.2, z: 10, phase: 2.1, tilt: -0.18 },
    { x: -67, y: 4.8, z: 9,  phase: 4.2, tilt: 0.30 },
  ];

  // Circle-vs-AABB collision resolver (respects step height & head clearance)
  function resolveCircleCollision(pos, radius = 0.55) {
    const stepH = 0.62;
    const headH = 1.95;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        if (c.maxY <= pos[1] + stepH || c.minY >= pos[1] + headH) continue;
        const nx = clamp(pos[0], c.minX, c.maxX);
        const nz = clamp(pos[2], c.minZ, c.maxZ);
        const dx = pos[0] - nx;
        const dz = pos[2] - nz;
        const distSq = dx * dx + dz * dz;
        if (distSq < radius * radius) {
          if (distSq > 1e-6) {
            const d = Math.sqrt(distSq);
            const push = radius - d;
            pos[0] += (dx / d) * push;
            pos[2] += (dz / d) * push;
          } else {
            // Inside box — push out nearest side
            const l = pos[0] - c.minX, r = c.maxX - pos[0];
            const b = pos[2] - c.minZ, t = c.maxZ - pos[2];
            const m = Math.min(l, r, b, t);
            if (m === l) pos[0] = c.minX - radius;
            else if (m === r) pos[0] = c.maxX + radius;
            else if (m === b) pos[2] = c.minZ - radius;
            else pos[2] = c.maxZ + radius;
          }
        }
      }
      pos[0] = clamp(pos[0], WORLD_BOUNDS.minX + radius, WORLD_BOUNDS.maxX - radius);
      pos[2] = clamp(pos[2], WORLD_BOUNDS.minZ + radius, WORLD_BOUNDS.maxZ - radius);
    }
    return pos;
  }

  return {
    biomes: BIOMES,
    colliders,
    spawnNodes,
    supplyStations,
    worldLights,
    waterPlanes,
    interactables,
    arenaDrones,
    getGroundHeight,
    resolveCircleCollision,
    bounds: WORLD_BOUNDS,
  };
}

// ---------------------------------------------------------------------------
// Per-Frame Animated World Elements & Nearest-24 Point Light Selection
// ---------------------------------------------------------------------------
const _lightScratch = [];

export function updateWorldDynamic(renderer, world, time = 0, camPos = [0, 0, 0]) {
  // 1. Levitating Legendary Sanctum Energy Torus Rings + Core Crystal
  const sx = SANCTUM_C[0], sz = SANCTUM_C[1];
  const baseY = 5.4 + Math.sin(time * 1.1) * 0.35;

  // Outer giant cyan ring
  renderer.draw(
    'torus',
    m4TRS([sx, baseY, sz], time * 0.42, time * 0.65, 0.25, [7.2, 2.2, 7.2]),
    [0.24, 0.92, 1.0, 0.92],
    [MAT.SMOOTH_COAT, 0.1, 0.3, 1],
    [0.45, 2.15, 2.95, 0],
    [0, 0, 0, 1.2]
  );
  // Mid counter-rotating radiant gold ring
  renderer.draw(
    'torus',
    m4TRS([sx, baseY, sz], -time * 0.68, time * 0.38, -0.55, [5.1, 1.8, 5.1]),
    [1.0, 0.78, 0.26, 0.95],
    [MAT.SMOOTH_COAT, 0.1, 0.5, 1],
    [2.65, 1.65, 0.35, 0],
    [0, 0, 0, 1.1]
  );
  // Inner steep violet-white harmonic ring
  renderer.draw(
    'torus',
    m4TRS([sx, baseY, sz], Math.PI * 0.38 + Math.sin(time * 0.9) * 0.4, -time * 1.15, 0.1, [3.2, 1.4, 3.2]),
    [0.82, 0.52, 1.0, 0.95],
    [MAT.SMOOTH_COAT, 0.08, 0.2, 1],
    [2.1, 1.05, 3.1, 0],
    [0, 0, 0, 1.0]
  );
  // Floating glowing apex core crystal
  const corePulse = 1.0 + Math.sin(time * 3.2) * 0.12;
  renderer.draw(
    'crystal',
    m4TRS([sx, baseY - 1.15, sz], 0, time * 0.9, 0, [1.05 * corePulse, 1.15 * corePulse, 1.05 * corePulse]),
    [0.85, 0.96, 1.0, 0.92],
    [MAT.CRYSTAL, 0.06, 0.3, 1],
    [1.5, 2.8, 3.6, 0],
    [0, 0, 0, 1.4]
  );

  // 2. Supply Station Floating Recharge Halos
  for (let i = 0; i < world.supplyStations.length; i++) {
    const st = world.supplyStations[i];
    const ready = (st.cooldown ?? 0) <= 0;
    const hCol = ready ? [0.28, 1.0, 0.65] : [1.0, 0.42, 0.18];
    const bob = 0.72 + Math.sin(time * 2.4 + i) * 0.16;
    renderer.draw(
      'torus',
      m4TRS([st.x, st.y + bob, st.z], 0, time * 1.6 + i, 0, [1.45, 0.65, 1.45]),
      [...hCol, 0.92],
      [MAT.SMOOTH_COAT, 0.1, 0.2, 1],
      [hCol[0] * (ready ? 2.1 : 1.0), hCol[1] * (ready ? 2.1 : 1.0), hCol[2] * (ready ? 2.1 : 1.0), 0]
    );
    // Floating mini supply core orb
    renderer.draw(
      'sphereLow',
      m4TRS([st.x, st.y + bob + 0.35, st.z], 0, -time * 2.0, 0, [0.36, 0.36, 0.36]),
      [...hCol, 0.95],
      [MAT.SMOOTH_COAT, 0.08, 0.25, 1],
      [hCol[0] * 2.4, hCol[1] * 2.4, hCol[2] * 2.4, 0]
    );
  }

  // 3. Floating Broken Arena Drone Pods
  if (world.arenaDrones) {
    for (const d of world.arenaDrones) {
      const dy = d.y + Math.sin(time * 1.7 + d.phase) * 0.45;
      const ry = time * 0.5 + d.phase;
      renderer.draw('sphere', m4TRS([d.x, dy, d.z], d.tilt, ry, 0, [1.1, 0.85, 1.1]), [0.22, 0.24, 0.28, 0.7], [MAT.CARBON_TECH, 0.3, 0.8, 1]);
      renderer.draw('torus', m4TRS([d.x, dy, d.z], d.tilt, ry, 0, [1.45, 0.7, 1.45]), [0.35, 0.36, 0.40, 0.6], [MAT.RUST_STEEL, 0.4, 0.75, 1]);
      const blink = Math.sin(time * 5.0 + d.phase) > 0.2 ? 2.6 : 0.4;
      renderer.draw('sphereLow', m4TRS([d.x + Math.sin(ry) * 0.52, dy, d.z + Math.cos(ry) * 0.52], 0, 0, 0, [0.24, 0.24, 0.24]), [1.0, 0.42, 0.14, 0.95], [MAT.SMOOTH_COAT, 0.1, 0, 1], [blink, blink * 0.35, 0.05, 0]);
    }
  }

  // 4. Flickering Lab Hazard Beacons (near sector arches)
  const labBeaconFlicker = 0.55 + 0.45 * Math.sin(time * 6.5);
  renderer.draw(
    'sphereLow',
    m4TRS([0, 7.65, -25.2], 0, 0, 0, [0.42, 0.42, 0.42]),
    [0.24, 1.0, 0.55, 0.95],
    [MAT.SMOOTH_COAT, 0.1, 0, 1],
    [0.4 * labBeaconFlicker, 2.8 * labBeaconFlicker, 1.1 * labBeaconFlicker, 0]
  );

  // 5. Select the 24 nearest world point lights to the camera
  _lightScratch.length = 0;
  const cx = camPos[0], cy = camPos[1], cz = camPos[2];
  for (let i = 0; i < world.worldLights.length; i++) {
    const l = world.worldLights[i];
    const dx = l.x - cx, dy = l.y - cy, dz = l.z - cz;
    _lightScratch.push({ l, distSq: dx * dx + dy * dy + dz * dz });
  }
  _lightScratch.sort((a, b) => a.distSq - b.distSq);

  const count = Math.min(_lightScratch.length, 24);
  for (let i = 0; i < count; i++) {
    const l = _lightScratch[i].l;
    let inten = l.intensity;
    if (l.pulse > 0) {
      inten *= 0.86 + 0.14 * Math.sin(time * l.pulse * 2.4 + l.x * 0.7 + l.z * 0.5);
      // Extra sharp electrical flicker on broken pods / tilted arena tower
      if (l.pulse >= 3.0 && Math.sin(time * 19.3 + l.x) * Math.sin(time * 31.1) > 0.78) {
        inten *= 0.35;
      }
    }
    renderer.addLight(l.x, l.y, l.z, l.radius, l.r, l.g, l.b, inten);
  }
}
