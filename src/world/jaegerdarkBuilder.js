// JaegerDark City — PUBG-style urban combat map for POKEKILLER
// Recreates the layout from the JaegerDark .c4d preview (wide asphalt boulevard,
// crashed military cargo plane, Czech hedgehog tank barricades, bombed-out brick &
// slate apartment towers, curved entry steps, iron streetlamps, autumn aspen trees,
// concrete rubble, wooden supply crates, hangars) using the REAL textures extracted
// from the JaegerDark `tex/` folder!
//
// Also automatically loads `./assets/maps/jaegerdark/map.glb` if the user later
// exports the proprietary .c4d file to .glb via Cinema 4D or an online converter.

import { m4TRS, clamp, v3Norm } from '../core/math.js';
import { MeshBuilder } from '../engine/geometry.js';
import { MAT } from '../engine/textures.js';
import { loadGLBModel } from '../engine/gltfLoader.js';

export const JAEGERDARK_BIOMES = [
  {
    id: 'crash',
    name: 'Crash Boulevard',
    code: 'JD-01 // PLANE WRECK',
    center: [0, 0],
    radius: 34,
    groundMat: MAT.CONCRETE,
    env: null,
  },
  {
    id: 'hangar',
    name: 'Hangar Yard',
    code: 'JD-02 // NORTH BLOCK',
    center: [0, -48],
    radius: 30,
    groundMat: MAT.RUST_STEEL,
    env: null,
  },
  {
    id: 'east_ruins',
    name: 'Brick Tenements',
    code: 'JD-03 // EAST QUARTER',
    center: [48, 0],
    radius: 30,
    groundMat: MAT.MOSS_STONE,
    env: null,
  },
  {
    id: 'west_admin',
    name: 'Admin Plaza',
    code: 'JD-04 // WEST QUARTER',
    center: [-48, 0],
    radius: 30,
    groundMat: MAT.CONCRETE,
    env: null,
  },
  {
    id: 'south_gate',
    name: 'Checkpoints South',
    code: 'JD-05 // ROADBLOCK',
    center: [0, 48],
    radius: 30,
    groundMat: MAT.CONCRETE,
    env: null,
  },
];

export const JAEGERDARK_ENV = {
  biomeIndex: 0,
  sunDir: v3Norm([0.42, 0.68, -0.58]),
  sunColor: [0.96, 0.91, 0.84],
  sunIntensity: 1.72,
  fogColor: [0.34, 0.36, 0.39],
  fogDensity: 0.0085,
  fogHeightFalloff: 0.06,
  ambientSky: [0.46, 0.49, 0.54],
  ambientGround: [0.19, 0.18, 0.17],
  exposure: 1.06,
  wetness: 0.48,
  bloom: 0.38,
  thunder: 0,
  weather: {
    color: [0.78, 0.74, 0.68],
    rate: 16,
    vx: 0.65,
    vy: -0.45,
    vz: 0.25,
    size: 0.075,
    sizeEnd: 0.02,
    life: 3.6,
    shape: 3,
    stretch: 1.0,
    rise: 0.0,
    a: 0.32,
  },
};

function makeInst(pos, rx, ry, rz, scale, tint, mat, emis, fx = [0, 0, 0, 0]) {
  const d = new Float32Array(32);
  d.set(m4TRS(pos, rx, ry, rz, scale), 0);
  d[16] = tint[0]; d[17] = tint[1]; d[18] = tint[2]; d[19] = tint[3] ?? 0.3;
  d[20] = mat[0];  d[21] = mat[1];  d[22] = mat[2];  d[23] = mat[3] ?? 1.0;
  d[24] = emis[0]; d[25] = emis[1]; d[26] = emis[2]; d[27] = emis[3] ?? 0.0;
  d[28] = fx[0];   d[29] = fx[1];   d[30] = fx[2];   d[31] = fx[3];
  return d;
}

function pushGroup(map, key, inst) {
  let list = map.get(key);
  if (!list) { list = []; map.set(key, list); }
  list.push(inst);
}

async function loadImageTexBG(renderer, url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Missing tex ${url}`);
  const blob = await res.blob();
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none' });
  const tex = renderer.device.createTexture({
    size: [bmp.width, bmp.height],
    format: 'rgba8unorm-srgb',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  renderer.device.queue.copyExternalImageToTexture({ source: bmp }, { texture: tex }, [bmp.width, bmp.height]);
  bmp.close?.();
  return renderer.device.createBindGroup({
    layout: renderer.modelTexBGL,
    entries: [
      { binding: 0, resource: renderer.modelSampler },
      { binding: 1, resource: tex.createView() },
    ],
  });
}

function makeTexturedBoxPart(renderer, texBG, sx, sy, sz, tileU = 1, tileV = 1, rough = 0.78, metal = 0.05) {
  const mb = new MeshBuilder().addBox(0, 0, 0, sx, sy, sz, 1);
  // Scale UVs cleanly so real city textures repeat accurately!
  for (let i = 0; i < mb.verts.length; i += 12) {
    mb.verts[i + 6] *= tileU;
    mb.verts[i + 7] *= tileV;
  }
  const data = mb.build();
  const vb = renderer.device.createBuffer({ size: data.vertices.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
  renderer.device.queue.writeBuffer(vb, 0, data.vertices);
  const ib = renderer.device.createBuffer({ size: data.indices.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
  renderer.device.queue.writeBuffer(ib, 0, data.indices);
  return {
    parts: [{
      vb, ib,
      indexCount: data.indexCount,
      texBG,
      hasTex: 1,
      baseCol: [1, 1, 1, 1],
      rough,
      metal,
      emissive: [0, 0, 0],
    }],
  };
}

export function getJaegerDarkGroundHeight(x, z) {
  // Raised concrete sidewalks flanking the central asphalt cross-boulevard (width ~14m)
  const inMainNS = Math.abs(x) < 7.5;
  const inMainEW = Math.abs(z) < 7.5;
  if (inMainNS || inMainEW) return 0.0;
  return 0.16;
}

export function buildJaegerDarkWorld(renderer) {
  const opaque = new Map();
  const glass = new Map();
  const water = new Map();
  const colliders = [];
  const spawnNodes = [];
  const supplyStations = [];
  const worldLights = [];
  const texturedBuildings = []; // { model, matrix } drawn using real JaegerDark textures!

  const addCollider = (cx, cz, sx, sz, maxY = 18) => {
    colliders.push({
      minX: cx - sx * 0.5, maxX: cx + sx * 0.5,
      minY: 0, maxY,
      minZ: cz - sz * 0.5, maxZ: cz + sz * 0.5,
    });
  };

  // --- Ground Asphalt Boulevards & Sidewalk Pads (fallback PBR immediately visible!) ---
  pushGroup(opaque, 'box', makeInst([0, -0.2, 0], 0, 0, 0, [160, 0.4, 160], [0.22, 0.23, 0.25, 0.55], [MAT.CONCRETE, 0.85, 0.05, 0.08], [0, 0, 0, 0]));
  // Main N-S and E-W asphalt roads
  pushGroup(opaque, 'box', makeInst([0, 0.02, 0], 0, 0, 0, [15, 0.04, 152], [0.16, 0.17, 0.19, 0.72], [MAT.CONCRETE, 0.62, 0.08, 0.12], [0, 0, 0, 0]));
  pushGroup(opaque, 'box', makeInst([0, 0.02, 0], 0, 0, 0, [152, 0.04, 15], [0.16, 0.17, 0.19, 0.72], [MAT.CONCRETE, 0.62, 0.08, 0.12], [0, 0, 0, 0]));
  // Faded dashed white road markings
  for (let i = -66; i <= 66; i += 6) {
    if (Math.abs(i) < 10) continue;
    pushGroup(opaque, 'box', makeInst([0, 0.05, i], 0, 0, 0, [0.28, 0.02, 3.0], [0.84, 0.84, 0.82, 0.9], [MAT.SMOOTH_COAT, 0.8, 0, 1], [0, 0, 0, 0]));
    pushGroup(opaque, 'box', makeInst([i, 0.05, 0], 0, 0, 0, [3.0, 0.02, 0.28], [0.84, 0.84, 0.82, 0.9], [MAT.SMOOTH_COAT, 0.8, 0, 1], [0, 0, 0, 0]));
  }
  // Raised concrete sidewalks in the 4 quadrants
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      pushGroup(opaque, 'box', makeInst([sx * 41, 0.08, sz * 41], 0, 0, 0, [67, 0.16, 67], [0.46, 0.45, 0.43, 0.65], [MAT.CONCRETE, 0.86, 0.04, 0.12], [0, 0, 0, 0]));
    }
  }

  // --- HERO CENTERPIECE: Crashed Military Cargo Plane across the main boulevard! ---
  const planePos = [3.5, 2.55, -14.5];
  const planeYaw = -0.58;
  const planePitch = 0.09;
  const fuselageM = m4TRS(planePos, planePitch, planeYaw, 0.12, [4.6, 4.4, 21.5]);
  // Main fuselage + nose + dark cockpit + tail fin + swept wings + twin nacelles + bent propellers
  pushGroup(opaque, 'cylinder', makeInst(planePos, Math.PI * 0.5 + planePitch, planeYaw, 0.12, [4.3, 19.5, 4.1], [0.36, 0.39, 0.43, 0.78], [MAT.RUST_STEEL, 0.48, 0.65, 0.4], [0, 0, 0, 0]));
  pushGroup(opaque, 'sphere', makeInst([planePos[0] - Math.sin(planeYaw) * 9.8, planePos[1] - 0.5, planePos[2] - Math.cos(planeYaw) * 9.8], planePitch, planeYaw, 0.1, [4.1, 3.6, 5.2], [0.30, 0.33, 0.37, 0.85], [MAT.RUST_STEEL, 0.44, 0.62, 0.5], [0, 0, 0, 0]));
  // Armored cockpit windshield (dark tinted glass!)
  pushGroup(glass, 'box', makeInst([planePos[0] - Math.sin(planeYaw) * 10.6, planePos[1] + 0.7, planePos[2] - Math.cos(planeYaw) * 10.6], planePitch - 0.35, planeYaw, 0.1, [2.7, 1.15, 1.5], [0.08, 0.12, 0.15, 0.85], [MAT.SMOOTH_COAT, 0.12, 0.3, 1], [0.04, 0.06, 0.08, 3]));
  // High-mounted massive cargo wings
  pushGroup(opaque, 'box', makeInst([planePos[0] - Math.sin(planeYaw) * 1.2, planePos[1] + 2.3, planePos[2] - Math.cos(planeYaw) * 1.2], planePitch, planeYaw, 0.14, [26.0, 0.75, 4.4], [0.38, 0.41, 0.44, 0.82], [MAT.RUST_STEEL, 0.55, 0.58, 0.25], [0, 0, 0, 0]));
  // Twin engine nacelles + spinning/bent propellers on wing!
  for (const side of [-1, 1]) {
    const wx = planePos[0] + Math.cos(planeYaw) * (side * 6.8) - Math.sin(planeYaw) * 2.2;
    const wz = planePos[2] - Math.sin(planeYaw) * (side * 6.8) - Math.cos(planeYaw) * 2.2;
    const wy = planePos[1] + 2.05 + side * 0.9;
    pushGroup(opaque, 'cylinder', makeInst([wx, wy, wz], Math.PI * 0.5, planeYaw, 0, [1.55, 4.0, 1.55], [0.18, 0.2, 0.23, 0.88], [MAT.CARBON_TECH, 0.38, 0.75, 0.8], [0, 0, 0, 0]));
    // 3 propeller blades
    for (let b = 0; b < 3; b++) {
      const a = (b * Math.PI * 2) / 3 + side * 0.4;
      pushGroup(opaque, 'box', makeInst([wx - Math.sin(planeYaw) * 2.25, wy + Math.sin(a) * 1.3, wz - Math.cos(planeYaw) * 2.25], 0, planeYaw, a, [0.22, 2.7, 0.08], [0.12, 0.12, 0.14, 0.95], [MAT.CARBON_TECH, 0.3, 0.7, 1], [0, 0, 0, 0]));
    }
  }
  // Fallen detached propeller sitting on the boulevard (just like the .c4d preview!)
  pushGroup(opaque, 'sphereLow', makeInst([-4.8, 0.45, -4.5], 0, 0, 0, [0.55, 0.55, 0.55], [0.12, 0.12, 0.14, 0.95], [MAT.CARBON_TECH, 0.35, 0.8, 1], [0, 0, 0, 0]));
  for (let b = 0; b < 3; b++) {
    const a = (b * Math.PI * 2) / 3 + 0.35;
    pushGroup(opaque, 'box', makeInst([-4.8 + Math.cos(a) * 1.35, 0.22, -4.5 + Math.sin(a) * 1.35], 0, -a, 0, [2.7, 0.12, 0.28], [0.14, 0.14, 0.16, 0.95], [MAT.CARBON_TECH, 0.32, 0.75, 1], [0, 0, 0, 0]));
  }
  // Glowing wreck fire inside cracked fuselage!
  worldLights.push({ x: planePos[0] - 2.5, y: 2.2, z: planePos[2] + 3.5, radius: 18, r: 1.0, g: 0.42, b: 0.10, intensity: 2.6, pulse: 1 });
  addCollider(planePos[0], planePos[2], 7.5, 13.5, 8);

  // --- Red-and-White Czech Hedgehog Anti-Tank Barricades (exact signature prop from preview!) ---
  const hedgehogPositions = [
    [-4.2, -1.8], [-1.3, -1.2], [1.6, -2.0], [4.5, -1.5],
    [-3.5, 22], [3.5, 22], [-22, -3.5], [22, 3.5],
  ];
  for (const [hx, hz] of hedgehogPositions) {
    for (let k = 0; k < 3; k++) {
      const rx = k === 0 ? 0.65 : (k === 1 ? -0.65 : 0.0);
      const rz = k === 0 ? 0.4 : (k === 1 ? 0.4 : -0.7);
      pushGroup(opaque, 'box', makeInst([hx, 0.72, hz], rx, k * 0.9, rz, [0.22, 1.95, 0.22], k === 0 ? [0.85, 0.16, 0.16, 0.9] : [0.88, 0.88, 0.86, 0.9], [MAT.RUST_STEEL, 0.55, 0.45, 1], [0, 0, 0, 0]));
    }
    addCollider(hx, hz, 1.4, 1.4, 2.2);
  }

  // --- City Buildings (multi-story bombed-out brick, slate & plaster blocks!) ---
  const buildings = [
    // Hero intersection corners framing the plane crash!
    { x: -19, z: -20, w: 18, h: 17, d: 18, tex: 'brick',  trim: [0.58, 0.54, 0.47, 0.72] },
    { x: 22,  z: -21, w: 20, h: 22, d: 20, tex: 'slate',  trim: [0.28, 0.30, 0.33, 0.78] },
    { x: -21, z: 22,  w: 18, h: 14, d: 18, tex: 'plaster',trim: [0.56, 0.52, 0.46, 0.72] },
    { x: 22,  z: 22,  w: 18, h: 18, d: 18, tex: 'brick',  trim: [0.48, 0.44, 0.40, 0.72] },
    // Outer skyline blocks framing the arena
    { x: -46, z: -24, w: 22, h: 16, d: 20, tex: 'hangar', trim: [0.36, 0.38, 0.40, 0.75] },
    { x: 48,  z: -26, w: 22, h: 20, d: 18, tex: 'slate',  trim: [0.32, 0.33, 0.36, 0.78] },
    { x: -48, z: 26,  w: 22, h: 18, d: 20, tex: 'brick',  trim: [0.52, 0.48, 0.42, 0.72] },
    { x: 48,  z: 28,  w: 22, h: 15, d: 20, tex: 'hangar', trim: [0.40, 0.41, 0.43, 0.75] },
    // North warehouse / hangar & South checkpoint walls
    { x: -22, z: -56, w: 26, h: 12, d: 18, tex: 'hangar', trim: [0.34, 0.36, 0.39, 0.75] },
    { x: 24,  z: -56, w: 22, h: 14, d: 18, tex: 'plaster',trim: [0.54, 0.50, 0.44, 0.72] },
    { x: -22, z: 56,  w: 20, h: 15, d: 18, tex: 'slate',  trim: [0.30, 0.32, 0.34, 0.78] },
    { x: 22,  z: 56,  w: 20, h: 12, d: 18, tex: 'brick',  trim: [0.50, 0.46, 0.42, 0.72] },
  ];

  for (const b of buildings) {
    // Architectural fallback PBR box (immediately swapped/layered when real JaegerDark textures finish loading!)
    const matLayer = b.tex === 'hangar' ? MAT.RUST_STEEL : (b.tex === 'brick' ? MAT.MOSS_STONE : MAT.CONCRETE);
    pushGroup(opaque, 'box', makeInst([b.x, b.h * 0.5, b.z], 0, 0, 0, [b.w, b.h, b.d], b.trim, [matLayer, 0.85, 0.08, 0.22], [0, 0, 0, 0]));
    // Roof parapet ledge
    pushGroup(opaque, 'box', makeInst([b.x, b.h + 0.35, b.z], 0, 0, 0, [b.w + 0.55, 0.7, b.d + 0.55], [0.28, 0.28, 0.29, 0.8], [MAT.CONCRETE, 0.85, 0.05, 0.25], [0, 0, 0, 0]));
    // Recessed dark blasted window grids on all 4 facades!
    const floors = Math.max(2, Math.floor(b.h / 4.2));
    for (let f = 0; f < floors; f++) {
      const wy = 2.6 + f * 3.9;
      if (wy > b.h - 1.5) continue;
      for (const off of [-b.w * 0.28, 0, b.w * 0.28]) {
        pushGroup(opaque, 'box', makeInst([b.x + off, wy, b.z + b.d * 0.5 + 0.06], 0, 0, 0, [2.1, 2.2, 0.16], [0.06, 0.07, 0.08, 0.96], [MAT.SMOOTH_COAT, 0.4, 0.2, 1], [0, 0, 0, 0]));
        pushGroup(opaque, 'box', makeInst([b.x + off, wy, b.z - b.d * 0.5 - 0.06], 0, 0, 0, [2.1, 2.2, 0.16], [0.06, 0.07, 0.08, 0.96], [MAT.SMOOTH_COAT, 0.4, 0.2, 1], [0, 0, 0, 0]));
      }
      for (const off of [-b.d * 0.28, 0, b.d * 0.28]) {
        pushGroup(opaque, 'box', makeInst([b.x + b.w * 0.5 + 0.06, wy, b.z + off], 0, 0, 0, [0.16, 2.2, 2.1], [0.06, 0.07, 0.08, 0.96], [MAT.SMOOTH_COAT, 0.4, 0.2, 1], [0, 0, 0, 0]));
        pushGroup(opaque, 'box', makeInst([b.x - b.w * 0.5 - 0.06, wy, b.z + off], 0, 0, 0, [0.16, 2.2, 2.1], [0.06, 0.07, 0.08, 0.96], [MAT.SMOOTH_COAT, 0.4, 0.2, 1], [0, 0, 0, 0]));
      }
    }
    addCollider(b.x, b.z, b.w, b.d, b.h + 2);
  }

  // --- Curved Stone Corner Steps on NW Brick Building ---
  for (let s = 0; s < 5; s++) {
    pushGroup(opaque, 'box', makeInst([-10.2 + s * 0.45, 0.16 + (4 - s) * 0.22, -11.5], 0, 0.78, 0, [6.2, 0.22, 1.1], [0.56, 0.54, 0.50, 0.75], [MAT.CONCRETE, 0.88, 0.04, 0.3], [0, 0, 0, 0]));
  }

  // --- Classic Dark Iron Streetlamps along the Boulevard ---
  const lamps = [
    [-8.5, 9.5], [8.5, 9.5], [-8.5, -9.5], [8.5, -9.5],
    [-8.5, 28], [8.5, 28], [-8.5, -28], [8.5, -28],
    [28, -8.5], [28, 8.5], [-28, -8.5], [-28, 8.5],
  ];
  for (const [lx, lz] of lamps) {
    pushGroup(opaque, 'cylinder', makeInst([lx, 3.3, lz], 0, 0, 0, [0.18, 6.6, 0.18], [0.11, 0.12, 0.13, 0.9], [MAT.RUST_STEEL, 0.5, 0.7, 1], [0, 0, 0, 0]));
    pushGroup(opaque, 'box', makeInst([lx, 6.75, lz], 0, 0, 0, [0.55, 0.42, 0.55], [1.0, 0.76, 0.38, 1.0], [MAT.SMOOTH_COAT, 0.15, 0.1, 1], [1.8, 1.15, 0.45, 0]));
    worldLights.push({ x: lx, y: 6.4, z: lz, radius: 19, r: 1.0, g: 0.72, b: 0.34, intensity: 1.55, pulse: 0 });
  }

  // --- Tactical FPS Cover: Wooden Crates, Jersey Barriers, Concrete Rubble ---
  const crates = [
    [-5.5, 11], [6.2, 8], [-12, 4.5], [12.5, -4], [-4, -29], [5, -34], [14, 14], [-14, 13],
    [32, -2], [-33, 3], [0, 32], [-6, -44],
  ];
  for (const [cx, cz] of crates) {
    pushGroup(opaque, 'box', makeInst([cx, 0.72, cz], 0, (cx + cz) * 0.12, 0, [1.55, 1.44, 1.55], [0.58, 0.44, 0.28, 0.78], [MAT.BARK, 0.85, 0.05, 0.8], [0, 0, 0, 0]));
    addCollider(cx, cz, 1.6, 1.6, 2);
  }

  const barriers = [
    [0, 14], [-9, 16], [9, 15], [17, 0], [-17, 0], [0, -39], [-27, -14], [27, 14],
  ];
  for (const [bx, bz] of barriers) {
    const rot = Math.abs(bx) > Math.abs(bz) ? Math.PI * 0.5 : 0;
    pushGroup(opaque, 'box', makeInst([bx, 0.55, bz], 0, rot, 0, [3.6, 1.1, 0.72], [0.50, 0.50, 0.48, 0.72], [MAT.CONCRETE, 0.88, 0.05, 0.4], [0, 0, 0, 0]));
    addCollider(bx, bz, rot === 0 ? 3.6 : 0.9, rot === 0 ? 0.9 : 3.6, 1.5);
  }

  // --- Autumn Olive-Brown Aspen Trees lining sidewalks ---
  const trees = [
    [-11.5, 14], [11.5, 13], [-12.5, -34], [12.5, -34],
    [-34, -10.5], [34, -10.5], [-34, 10.5], [34, 10.5],
    [-11.5, 36], [11.5, 36],
  ];
  for (const [tx, tz] of trees) {
    pushGroup(opaque, 'cylinder', makeInst([tx, 2.8, tz], 0, 0, 0, [0.42, 5.6, 0.42], [0.34, 0.28, 0.22, 0.78], [MAT.BARK, 0.92, 0, 1], [0, 0, 0, 0]));
    pushGroup(opaque, 'sphereLow', makeInst([tx, 6.2, tz], 0, tx * 0.3, 0, [4.2, 3.2, 4.2], [0.46, 0.39, 0.18, 0.82], [MAT.FOLIAGE, 0.82, 0, 1], [0, 0, 0, 2]));
    pushGroup(opaque, 'sphereLow', makeInst([tx + 1.2, 5.1, tz - 0.9], 0, 0.4, 0, [3.0, 2.5, 3.0], [0.54, 0.42, 0.16, 0.82], [MAT.FOLIAGE, 0.82, 0, 1], [0, 0, 0, 2]));
    addCollider(tx, tz, 0.8, 0.8, 6);
  }

  // --- Outer Perimeter Concrete Blast Walls (keeps players inside the city arena!) ---
  const wallR = 72;
  for (const s of [-1, 1]) {
    pushGroup(opaque, 'box', makeInst([0, 4.5, s * wallR], 0, 0, 0, [148, 9, 2.4], [0.34, 0.34, 0.33, 0.75], [MAT.CONCRETE, 0.88, 0.05, 0.15], [0, 0, 0, 0]));
    pushGroup(opaque, 'box', makeInst([s * wallR, 4.5, 0], 0, 0, 0, [2.4, 9, 148], [0.34, 0.34, 0.33, 0.75], [MAT.CONCRETE, 0.88, 0.05, 0.15], [0, 0, 0, 0]));
  }

  // --- 5 Ammo Crate Resupply Stations ---
  const stationPos = [
    { x: -6.5, z: 18, biome: 'crash' },
    { x: 0,    z: -48, biome: 'hangar' },
    { x: 46,   z: 0, biome: 'east_ruins' },
    { x: -46,  z: 0, biome: 'west_admin' },
    { x: 0,    z: 48, biome: 'south_gate' },
  ];
  for (const st of stationPos) {
    supplyStations.push({ x: st.x, y: getJaegerDarkGroundHeight(st.x, st.z), z: st.z, biome: st.biome, cooldown: 0 });
    pushGroup(opaque, 'cylinder', makeInst([st.x, 0.15, st.z], 0, 0, 0, [2.2, 0.3, 2.2], [0.16, 0.16, 0.16, 0.9], [MAT.CARBON_TECH, 0.35, 0.75, 1], [0.8, 0.55, 0.08, 0]));
    worldLights.push({ x: st.x, y: 1.5, z: st.z, radius: 10, r: 1.0, g: 0.78, b: 0.18, intensity: 1.4, pulse: 0 });
  }

  // --- Clear Spawn Nodes across the Boulevard & Side Streets ---
  const rawSpawns = [
    [-4, -22, 'crash'], [5, -24, 'crash'], [-12, -5, 'crash'], [12, 4, 'crash'], [0, -28, 'crash'],
    [-8, -42, 'hangar'], [8, -44, 'hangar'], [0, -56, 'hangar'],
    [32, -4, 'east_ruins'], [38, 4, 'east_ruins'], [48, -6, 'east_ruins'],
    [-32, 4, 'west_admin'], [-38, -4, 'west_admin'], [-48, 6, 'west_admin'],
    [-5, 36, 'south_gate'], [6, 38, 'south_gate'], [0, 52, 'south_gate'],
  ];
  for (const [x, z, biome] of rawSpawns) {
    spawnNodes.push({ x, y: getJaegerDarkGroundHeight(x, z), z, biome });
  }

  renderer.setStaticBatches(opaque, glass, water);

  // --- Stream REAL JaegerDark textures onto the road, buildings, crates & plane! ---
  const world = {
    mapId: 'jaegerdark',
    biomes: JAEGERDARK_BIOMES,
    colliders,
    spawnNodes,
    supplyStations,
    worldLights,
    waterPlanes: [],
    interactables: supplyStations,
    texturedOverlays: [],
    customMapGLB: null,
    getGroundHeight: getJaegerDarkGroundHeight,
    resolveCircleCollision(pos, radius = 0.55) {
      const bound = 69.5 - radius;
      pos[0] = clamp(pos[0], -bound, bound);
      pos[2] = clamp(pos[2], -bound, bound);
      for (const c of colliders) {
        if (pos[1] + 1.8 < c.minY || pos[1] > c.maxY) continue;
        const nx = clamp(pos[0], c.minX, c.maxX);
        const nz = clamp(pos[2], c.minZ, c.maxZ);
        const dx = pos[0] - nx;
        const dz = pos[2] - nz;
        const dSq = dx * dx + dz * dz;
        if (dSq < radius * radius) {
          if (dSq > 1e-6) {
            const d = Math.sqrt(dSq);
            const push = radius - d;
            pos[0] += (dx / d) * push;
            pos[2] += (dz / d) * push;
          } else {
            pos[0] = c.maxX + radius;
          }
        }
      }
    },
    bounds: { minX: -70, maxX: 70, minZ: -70, maxZ: 70 },
  };

  // Async load real JaegerDark PNG/JPG textures from ./assets/maps/jaegerdark/tex/!
  Promise.allSettled([
    loadImageTexBG(renderer, './assets/maps/jaegerdark/tex/asfalto02.jpg'),
    loadImageTexBG(renderer, './assets/maps/jaegerdark/tex/tile_brick_DIFF.png'),
    loadImageTexBG(renderer, './assets/maps/jaegerdark/tex/tile_wall_DIFF.png'),
    loadImageTexBG(renderer, './assets/maps/jaegerdark/tex/plaster_admin_DIFF.png'),
    loadImageTexBG(renderer, './assets/maps/jaegerdark/tex/metal_hangar_DIFF.png'),
    loadImageTexBG(renderer, './assets/maps/jaegerdark/tex/wooden_box_DIFF.png'),
  ]).then((results) => {
    const texBG = {
      asphalt: results[0].status === 'fulfilled' ? results[0].value : null,
      brick:   results[1].status === 'fulfilled' ? results[1].value : null,
      slate:   results[2].status === 'fulfilled' ? results[2].value : null,
      plaster: results[3].status === 'fulfilled' ? results[3].value : null,
      hangar:  results[4].status === 'fulfilled' ? results[4].value : null,
      wood:    results[5].status === 'fulfilled' ? results[5].value : null,
    };
    const overlays = [];
    if (texBG.asphalt) {
      const roadNS = makeTexturedBoxPart(renderer, texBG.asphalt, 15.2, 0.04, 152, 2, 18, 0.72, 0.05);
      const roadEW = makeTexturedBoxPart(renderer, texBG.asphalt, 152, 0.04, 15.2, 18, 2, 0.72, 0.05);
      overlays.push({ model: roadNS, matrix: m4TRS([0, 0.03, 0], 0, 0, 0, [1, 1, 1]) });
      overlays.push({ model: roadEW, matrix: m4TRS([0, 0.032, 0], 0, 0, 0, [1, 1, 1]) });
    }
    for (const b of buildings) {
      const bg = texBG[b.tex] || texBG.slate;
      if (!bg) continue;
      const m = makeTexturedBoxPart(renderer, bg, b.w + 0.08, b.h, b.d + 0.08, Math.max(2, Math.round(b.w / 6)), Math.max(2, Math.round(b.h / 5)), 0.84, 0.06);
      overlays.push({ model: m, matrix: m4TRS([b.x, b.h * 0.5, b.z], 0, 0, 0, [1, 1, 1]) });
    }
    if (texBG.wood) {
      for (const [cx, cz] of crates) {
        const cm = makeTexturedBoxPart(renderer, texBG.wood, 1.58, 1.47, 1.58, 1, 1, 0.85, 0.04);
        overlays.push({ model: cm, matrix: m4TRS([cx, 0.73, cz], 0, (cx + cz) * 0.12, 0, [1, 1, 1]) });
      }
    }
    world.texturedOverlays = overlays;
    console.log(`[JaegerDark] Applied ${overlays.length} real PUBG JaegerDark textured meshes!`);
  });

  // Drop-in hook: set window.JAEGERDARK_CUSTOM_GLB = './assets/maps/jaegerdark/map.glb'
  // after exporting the proprietary .c4d file to .glb to render the exact original mesh.
  if (typeof window !== 'undefined' && window.JAEGERDARK_CUSTOM_GLB) {
    loadGLBModel(renderer, window.JAEGERDARK_CUSTOM_GLB, 24).then((mdl) => {
      world.customMapGLB = mdl;
      console.log('[JaegerDark] Loaded custom exported map.glb!');
    }).catch((err) => console.warn('[JaegerDark] Custom GLB load failed:', err.message));
  }

  return world;
}

export function updateJaegerDarkDynamic(renderer, world, time, camPos) {
  // Draw real JaegerDark textured city overlays
  if (world.customMapGLB) {
    renderer.drawModel(world.customMapGLB, m4TRS([0, 0, 0], 0, 0, 0, [1, 1, 1]), [0, 0, 0, 0.12], 1.0);
  } else if (world.texturedOverlays?.length) {
    for (const o of world.texturedOverlays) {
      renderer.drawModel(o.model, o.matrix, [0, 0, 0, 0.08], 1.0);
    }
  }

  // Animated supply station rings
  for (const st of world.supplyStations) {
    const active = st.cooldown <= 0;
    const mRing = m4TRS([st.x, st.y + 0.55 + Math.sin(time * 2.5) * 0.12, st.z], 0, time * 1.4, 0, [2.0, 0.5, 2.0]);
    renderer.draw('torus', mRing, active ? [1.0, 0.85, 0.18, 1] : [0.4, 0.4, 0.4, 1], [MAT.SMOOTH_COAT, 0.2, 0.4, 1], active ? [1.6, 1.2, 0.2, 0] : [0, 0, 0, 0], [0, 0, 0, 0.5]);
  }

  // Pick 24 nearest lights
  const sorted = [...world.worldLights].sort((a, b) => {
    const da = (a.x - camPos[0]) ** 2 + (a.z - camPos[2]) ** 2;
    const db = (b.x - camPos[0]) ** 2 + (b.z - camPos[2]) ** 2;
    return da - db;
  });
  for (let i = 0; i < Math.min(20, sorted.length); i++) {
    const l = sorted[i];
    const flicker = l.pulse ? (0.78 + 0.22 * Math.sin(time * 9 + l.x)) : 1.0;
    renderer.addLight(l.x, l.y, l.z, l.radius, l.r, l.g, l.b, l.intensity * flicker);
  }
}

export function getJaegerDarkBiomeAt(x, z) {
  let best = JAEGERDARK_BIOMES[0];
  let bestD = Infinity;
  for (const b of JAEGERDARK_BIOMES) {
    const d = Math.hypot(x - b.center[0], z - b.center[1]);
    if (d < bestD) { bestD = d; best = b; }
  }
  return best;
}
