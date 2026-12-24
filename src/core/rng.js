// Seeded PRNG and multi-octave procedural noise utilities

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix, iy, seed = 0) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function tileableNoise2D(x, y, period, seed = 0) {
  const px = ((x % period) + period) % period;
  const py = ((y % period) + period) % period;
  const ix = Math.floor(px), iy = Math.floor(py);
  const fx = px - ix, fy = py - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const ix1 = (ix + 1) % period, iy1 = (iy + 1) % period;
  const a = hash2(ix, iy, seed);
  const b = hash2(ix1, iy, seed);
  const c = hash2(ix, iy1, seed);
  const d = hash2(ix1, iy1, seed);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

export function tileableFbm(u, v, basePeriod = 8, octaves = 4, seed = 0) {
  let sum = 0, amp = 0.5, norm = 0, period = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += tileableNoise2D(u * period, v * period, period, seed + i * 37) * amp;
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / norm;
}

export function fbm2D(x, y, octaves = 4, seed = 1337) {
  let sum = 0, amp = 0.5, norm = 0, freq = 1;
  for (let i = 0; i < octaves; i++) {
    const px = x * freq, py = y * freq;
    const ix = Math.floor(px), iy = Math.floor(py);
    const fx = px - ix, fy = py - iy;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy, seed + i * 19);
    const b = hash2(ix + 1, iy, seed + i * 19);
    const c = hash2(ix, iy + 1, seed + i * 19);
    const d = hash2(ix + 1, iy + 1, seed + i * 19);
    sum += ((a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}
