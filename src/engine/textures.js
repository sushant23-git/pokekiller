// Procedural 256×256 PBR Texture Array Generator (16 material layers)
// Produces Albedo (sRGB), Tangent Normal, and ORM (R=AO, G=Roughness, B=Metallic, A=EmissiveMask)
// Zero external asset downloads needed — crisp mipmapped PBR materials everywhere!

import { tileableFbm } from '../core/rng.js';
import { clamp } from '../core/math.js';

export const MAT = {
  LAB_PANEL: 0,
  LAB_FLOOR: 1,
  RUST_STEEL: 2,
  CONCRETE: 3,
  MOSS_STONE: 4,
  FOREST_GROUND: 5,
  BARK: 6,
  FOLIAGE: 7,
  CRYSTAL: 8,
  VOLCANIC: 9,
  GLACIAL_ICE: 10,
  ARENA_FLOOR: 11,
  CARBON_TECH: 12,
  CREATURE_SCALE: 13,
  CREATURE_FUR: 14,
  SMOOTH_COAT: 15,
};

const SIZE = 256;
const LAYERS = 16;

function srgbByte(linear) {
  const c = clamp(linear, 0, 1);
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.round(clamp(s, 0, 1) * 255);
}

function byte(v) { return Math.round(clamp(v, 0, 1) * 255); }

function generateLayer(layer) {
  const albedo = new Uint8Array(SIZE * SIZE * 4);
  const orm = new Uint8Array(SIZE * SIZE * 4);
  const height = new Float32Array(SIZE * SIZE);

  for (let y = 0; y < SIZE; y++) {
    const v = y / SIZE;
    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE;
      const idx = y * SIZE + x;
      const o = idx * 4;
      const n1 = tileableFbm(u, v, 6, 4, layer * 97 + 11);
      const n2 = tileableFbm(u, v, 16, 3, layer * 131 + 29);

      let r = 0.5, g = 0.5, b = 0.5;
      let ao = 1.0, rough = 0.65, metal = 0.0, emis = 0.0, h = n1;

      switch (layer) {
        case MAT.LAB_PANEL: {
          // Clean futuristic titanium wall panels with beveled seams & subtle grime
          const gx = Math.min(Math.abs((u * 2) % 1), 1 - Math.abs((u * 2) % 1));
          const gy = Math.min(Math.abs((v * 2) % 1), 1 - Math.abs((v * 2) % 1));
          const seam = Math.min(gx, gy) < 0.022 ? 0 : 1;
          const rivet = (Math.abs((u * 2) % 1 - 0.06) < 0.015 || Math.abs((u * 2) % 1 - 0.94) < 0.015) &&
                        (Math.abs((v * 2) % 1 - 0.06) < 0.015 || Math.abs((v * 2) % 1 - 0.94) < 0.015);
          const wear = Math.max(0, 1 - v * 2.5) * n1 * 0.3;
          const base = 0.42 + n1 * 0.09 + n2 * 0.04 - wear;
          r = base * 0.95; g = base * 0.98; b = base * 1.02;
          if (!seam) { r *= 0.25; g *= 0.28; b *= 0.32; ao = 0.35; rough = 0.8; h = 0.05; }
          else if (rivet) { r *= 0.72; g *= 0.75; b *= 0.78; metal = 0.8; rough = 0.32; h = 0.88; }
          else { metal = 0.42; rough = 0.34 + n2 * 0.22 + wear * 0.4; h = 0.7 + n2 * 0.08; }
          // Faint cyan accent line
          if (Math.abs(v - 0.5) < 0.008 && seam) { r = 0.15; g = 0.65; b = 0.82; emis = 0.4; }
          break;
        }
        case MAT.LAB_FLOOR: {
          // Polished concrete/epoxy lab tiles with subtle puddle & grit
          const tx = Math.min((u * 4) % 1, 1 - ((u * 4) % 1));
          const ty = Math.min((v * 4) % 1, 1 - ((v * 4) % 1));
          const grout = Math.min(tx, ty) < 0.018 ? 0 : 1;
          const shade = 0.16 + n1 * 0.08 + n2 * 0.03;
          r = shade * 0.92; g = shade * 1.0; b = shade * 1.05;
          rough = 0.24 + n1 * 0.34;
          metal = 0.1;
          ao = grout ? 0.92 + n2 * 0.08 : 0.42;
          h = grout ? 0.62 + n2 * 0.1 : 0.15;
          if (!grout) { r *= 0.4; g *= 0.4; b *= 0.42; rough = 0.85; }
          break;
        }
        case MAT.RUST_STEEL: {
          const rust = clamp((n1 * 1.35 - 0.52) * 2.2, 0, 1);
          const rib = Math.sin(u * Math.PI * 16) * 0.5 + 0.5;
          const base = 0.22 + rib * 0.08 + n2 * 0.05;
          r = base * (1 - rust) + (0.34 + n2 * 0.12) * rust;
          g = base * 1.04 * (1 - rust) + (0.12 + n2 * 0.05) * rust;
          b = base * 1.1 * (1 - rust) + (0.05 + n2 * 0.03) * rust;
          metal = 0.85 * (1 - rust * 0.88);
          rough = 0.32 + rust * 0.55 + n2 * 0.1;
          h = rib * 0.55 + n2 * 0.25 - rust * 0.12;
          ao = 0.72 + rib * 0.28;
          break;
        }
        case MAT.CONCRETE: {
          const crack = Math.abs(n1 - 0.5) < 0.018 && n2 > 0.38 ? 1 : 0;
          const base = 0.28 + n1 * 0.15 + n2 * 0.08;
          r = base * 1.0; g = base * 0.98; b = base * 0.94;
          rough = 0.78 + n2 * 0.18;
          ao = crack ? 0.3 : 0.82 + n1 * 0.18;
          h = crack ? 0.1 : 0.5 + n1 * 0.3 + n2 * 0.2;
          if (crack) { r *= 0.4; g *= 0.4; b *= 0.4; }
          break;
        }
        case MAT.MOSS_STONE: {
          const row = Math.floor(v * 6);
          const shift = (row % 2) * 0.5;
          const bx = Math.min(((u * 3 + shift) % 1), 1 - ((u * 3 + shift) % 1));
          const by = Math.min((v * 6) % 1, 1 - ((v * 6) % 1));
          const mortar = Math.min(bx, by) < 0.04 ? 1 : 0;
          const moss = clamp((n1 * 1.4 - 0.58) * 2.5 + mortar * 0.45, 0, 1);
          const st = 0.24 + n2 * 0.14;
          r = st * (1 - moss) + (0.09 + n2 * 0.06) * moss;
          g = st * 0.98 * (1 - moss) + (0.24 + n2 * 0.12) * moss;
          b = st * 0.92 * (1 - moss) + (0.07 + n2 * 0.04) * moss;
          rough = 0.82 + moss * 0.15;
          ao = mortar ? 0.4 : 0.85 + n2 * 0.15;
          h = mortar ? 0.15 : 0.65 + n2 * 0.25;
          break;
        }
        case MAT.FOREST_GROUND: {
          const grass = clamp((n1 * 1.3 - 0.38) * 2.0, 0, 1);
          const dirtR = 0.18 + n2 * 0.08, dirtG = 0.12 + n2 * 0.05, dirtB = 0.07 + n2 * 0.03;
          const gR = 0.08 + n2 * 0.05, gG = 0.26 + n2 * 0.14, gB = 0.06 + n2 * 0.04;
          r = dirtR * (1 - grass) + gR * grass;
          g = dirtG * (1 - grass) + gG * grass;
          b = dirtB * (1 - grass) + gB * grass;
          rough = 0.86 + n2 * 0.1;
          ao = 0.65 + n1 * 0.35;
          h = n1 * 0.55 + n2 * 0.45;
          break;
        }
        case MAT.BARK: {
          const ridge = tileableFbm(u * 2.5, v * 0.45, 8, 4, 701);
          const base = 0.14 + ridge * 0.14 + n2 * 0.05;
          r = base * 1.15; g = base * 0.84; b = base * 0.6;
          rough = 0.9;
          ao = 0.55 + ridge * 0.45;
          h = ridge * 0.8 + n2 * 0.2;
          break;
        }
        case MAT.FOLIAGE: {
          const leaf = tileableFbm(u, v, 10, 4, 809);
          const bright = clamp(leaf * 1.2, 0.2, 1);
          r = 0.06 + bright * 0.16;
          g = 0.22 + bright * 0.34;
          b = 0.05 + bright * 0.10;
          rough = 0.62 + n2 * 0.22;
          ao = 0.5 + bright * 0.5;
          h = leaf;
          break;
        }
        case MAT.CRYSTAL: {
          const facet = Math.abs(Math.sin((u + n1 * 0.3) * Math.PI * 6) * Math.cos((v - n2 * 0.2) * Math.PI * 5));
          const vein = clamp(Math.pow(1 - Math.abs(n1 - 0.5) * 4.5, 2.0), 0, 1);
          r = 0.24 + facet * 0.35 + vein * 0.4;
          g = 0.52 + facet * 0.38 + vein * 0.5;
          b = 0.82 + facet * 0.28 + vein * 0.5;
          rough = 0.10 + facet * 0.12;
          metal = 0.22;
          emis = vein * 0.9 + facet * 0.25;
          h = facet * 0.7 + n2 * 0.3;
          break;
        }
        case MAT.VOLCANIC: {
          const crack = clamp(1.0 - Math.abs(n1 - 0.5) * 14.0, 0, 1);
          const base = 0.08 + n2 * 0.08;
          r = base * 1.05 + crack * 0.95;
          g = base * 0.95 + crack * 0.32;
          b = base * 0.90 + crack * 0.04;
          rough = mixNum(0.88, 0.25, crack);
          emis = crack * 1.0;
          ao = 0.55 + n2 * 0.4;
          h = crack > 0.2 ? 0.12 : 0.65 + n2 * 0.35;
          break;
        }
        case MAT.GLACIAL_ICE: {
          const crack = Math.abs(n1 - 0.52) < 0.024 ? 1 : 0;
          const frost = n2 * 0.25 + n1 * 0.25;
          r = 0.52 + frost * 0.42 + crack * 0.25;
          g = 0.76 + frost * 0.24 + crack * 0.2;
          b = 0.94 + frost * 0.1 + crack * 0.1;
          rough = 0.11 + frost * 0.35 + crack * 0.3;
          metal = 0.08;
          h = crack ? 0.15 : 0.6 + n2 * 0.2;
          break;
        }
        case MAT.ARENA_FLOOR: {
          const ring = Math.abs(Math.hypot(u - 0.5, v - 0.5) - 0.34);
          const stripe = ring < 0.022 || Math.abs(v - 0.5) < 0.016;
          const base = 0.22 + n1 * 0.09 + n2 * 0.04;
          r = base * 1.06; g = base * 0.98; b = base * 0.88;
          if (stripe) { r = 0.78; g = 0.22; b = 0.18; }
          rough = 0.62 + n2 * 0.25;
          ao = 0.8 + n1 * 0.2;
          h = 0.5 + n2 * 0.25;
          break;
        }
        case MAT.CARBON_TECH: {
          const wx = Math.floor(u * 24) % 2;
          const wy = Math.floor(v * 24) % 2;
          const weave = ((wx + wy) % 2) ? 0.24 : 0.14;
          const base = weave + n2 * 0.04;
          r = base * 0.96; g = base; b = base * 1.08;
          metal = 0.68;
          rough = 0.26 + ((wx + wy) % 2) * 0.12;
          h = 0.4 + ((wx + wy) % 2) * 0.3;
          break;
        }
        case MAT.CREATURE_SCALE: {
          const sx = (u * 16) % 1 - 0.5;
          const sy = (v * 16 + (Math.floor(u * 16) % 2) * 0.5) % 1 - 0.5;
          const d = Math.hypot(sx * 1.1, sy);
          const cell = clamp(1 - d * 2.0, 0, 1);
          const base = 0.78 + cell * 0.22 - (1 - cell) * 0.14 + n2 * 0.06;
          r = base; g = base; b = base;
          rough = 0.38 + (1 - cell) * 0.25;
          h = cell * 0.85 + n2 * 0.15;
          ao = 0.76 + cell * 0.24;
          break;
        }
        case MAT.CREATURE_FUR: {
          const streak = tileableFbm(u * 3.0, v * 0.6, 10, 3, 1409);
          const base = 0.84 + streak * 0.18 + n2 * 0.06;
          r = base; g = base; b = base;
          rough = 0.74 + streak * 0.18;
          h = streak * 0.7 + n2 * 0.3;
          ao = 0.82 + streak * 0.18;
          break;
        }
        case MAT.SMOOTH_COAT:
        default: {
          const base = 0.96 + n2 * 0.04;
          r = base; g = base; b = base;
          rough = 0.14 + n2 * 0.06;
          metal = 0.12;
          h = 0.5 + n2 * 0.04;
          break;
        }
      }

      albedo[o]     = srgbByte(r);
      albedo[o + 1] = srgbByte(g);
      albedo[o + 2] = srgbByte(b);
      albedo[o + 3] = 255;

      orm[o]     = byte(ao);
      orm[o + 1] = byte(rough);
      orm[o + 2] = byte(metal);
      orm[o + 3] = byte(emis);

      height[idx] = h;
    }
  }

  // Tangent-space normal map derived from height field (Sobel wrap-around)
  const normal = new Uint8Array(SIZE * SIZE * 4);
  const strength = (layer === MAT.SMOOTH_COAT) ? 1.0 : (layer === MAT.CREATURE_FUR ? 2.4 : 4.2);
  for (let y = 0; y < SIZE; y++) {
    const ym = (y - 1 + SIZE) % SIZE, yp = (y + 1) % SIZE;
    for (let x = 0; x < SIZE; x++) {
      const xm = (x - 1 + SIZE) % SIZE, xp = (x + 1) % SIZE;
      const dx = (height[y * SIZE + xp] - height[y * SIZE + xm]) * strength;
      const dy = (height[yp * SIZE + x] - height[ym * SIZE + x]) * strength;
      let nx = -dx, ny = -dy, nz = 1.0;
      const l = Math.hypot(nx, ny, nz) || 1;
      const o = (y * SIZE + x) * 4;
      normal[o]     = byte((nx / l) * 0.5 + 0.5);
      normal[o + 1] = byte((ny / l) * 0.5 + 0.5);
      normal[o + 2] = byte((nz / l) * 0.5 + 0.5);
      normal[o + 3] = 255;
    }
  }

  return { albedo, normal, orm };
}

function mixNum(a, b, t) { return a + (b - a) * t; }

function buildMipChain(src, size) {
  const mips = [{ data: src, size }];
  let cur = src, curSize = size;
  while (curSize > 1) {
    const nextSize = curSize >> 1;
    const next = new Uint8Array(nextSize * nextSize * 4);
    for (let y = 0; y < nextSize; y++) {
      for (let x = 0; x < nextSize; x++) {
        const i00 = ((y * 2) * curSize + (x * 2)) * 4;
        const i10 = i00 + 4;
        const i01 = i00 + curSize * 4;
        const i11 = i01 + 4;
        const o = (y * nextSize + x) * 4;
        for (let c = 0; c < 4; c++) {
          next[o + c] = (cur[i00 + c] + cur[i10 + c] + cur[i01 + c] + cur[i11 + c] + 2) >> 2;
        }
      }
    }
    mips.push({ data: next, size: nextSize });
    cur = next;
    curSize = nextSize;
  }
  return mips;
}

export function createPBRTextureArrays(device) {
  const mipLevels = Math.floor(Math.log2(SIZE)) + 1;
  const makeArray = (format) => device.createTexture({
    size: [SIZE, SIZE, LAYERS],
    mipLevelCount: mipLevels,
    format,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });

  const albedoTex = makeArray('rgba8unorm-srgb');
  const normalTex = makeArray('rgba8unorm');
  const ormTex    = makeArray('rgba8unorm');

  for (let layer = 0; layer < LAYERS; layer++) {
    const { albedo, normal, orm } = generateLayer(layer);
    const albMips = buildMipChain(albedo, SIZE);
    const nrmMips = buildMipChain(normal, SIZE);
    const ormMips = buildMipChain(orm, SIZE);
    for (let m = 0; m < mipLevels; m++) {
      const sz = albMips[m].size;
      const bpr = sz * 4;
      device.queue.writeTexture({ texture: albedoTex, mipLevel: m, origin: [0, 0, layer] }, albMips[m].data, { bytesPerRow: bpr }, [sz, sz, 1]);
      device.queue.writeTexture({ texture: normalTex, mipLevel: m, origin: [0, 0, layer] }, nrmMips[m].data, { bytesPerRow: bpr }, [sz, sz, 1]);
      device.queue.writeTexture({ texture: ormTex,    mipLevel: m, origin: [0, 0, layer] }, ormMips[m].data, { bytesPerRow: bpr }, [sz, sz, 1]);
    }
  }

  const sampler = device.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 8,
  });

  return {
    albedoTex, normalTex, ormTex, sampler,
    albedoView: albedoTex.createView({ dimension: '2d-array' }),
    normalView: normalTex.createView({ dimension: '2d-array' }),
    ormView:    ormTex.createView({ dimension: '2d-array' }),
  };
}
