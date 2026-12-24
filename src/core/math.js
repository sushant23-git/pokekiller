// Fast typed-array 3D math utilities for WebGPU engine (right-handed, clip depth [0, 1])

export const EPS = 1e-6;
export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}
export function damp(a, b, lambda, dt) { return lerp(a, b, 1 - Math.exp(-lambda * dt)); }

export function v3(x = 0, y = 0, z = 0) { return [x, y, z]; }
export function v3Add(a, b, out = [0, 0, 0]) {
  out[0] = a[0] + b[0]; out[1] = a[1] + b[1]; out[2] = a[2] + b[2]; return out;
}
export function v3Sub(a, b, out = [0, 0, 0]) {
  out[0] = a[0] - b[0]; out[1] = a[1] - b[1]; out[2] = a[2] - b[2]; return out;
}
export function v3Scale(a, s, out = [0, 0, 0]) {
  out[0] = a[0] * s; out[1] = a[1] * s; out[2] = a[2] * s; return out;
}
export function v3AddScaled(a, b, s, out = [0, 0, 0]) {
  out[0] = a[0] + b[0] * s; out[1] = a[1] + b[1] * s; out[2] = a[2] + b[2] * s; return out;
}
export function v3Dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
export function v3Cross(a, b, out = [0, 0, 0]) {
  const ax = a[0], ay = a[1], az = a[2], bx = b[0], by = b[1], bz = b[2];
  out[0] = ay * bz - az * by;
  out[1] = az * bx - ax * bz;
  out[2] = ax * by - ay * bx;
  return out;
}
export function v3Len(a) { return Math.hypot(a[0], a[1], a[2]); }
export function v3LenSq(a) { return a[0] * a[0] + a[1] * a[1] + a[2] * a[2]; }
export function v3Dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }
export function v3DistXZ(a, b) { return Math.hypot(a[0] - b[0], a[2] - b[2]); }
export function v3Norm(a, out = [0, 0, 0]) {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  out[0] = a[0] / l; out[1] = a[1] / l; out[2] = a[2] / l; return out;
}
export function v3Lerp(a, b, t, out = [0, 0, 0]) {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
  return out;
}

export function m4Create() {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}
export function m4Identity(out) {
  out.fill(0); out[0] = out[5] = out[10] = out[15] = 1; return out;
}
export function m4Copy(a, out) { out.set(a); return out; }

export function m4Mul(a, b, out = new Float32Array(16)) {
  const a00=a[0],a01=a[1],a02=a[2],a03=a[3];
  const a10=a[4],a11=a[5],a12=a[6],a13=a[7];
  const a20=a[8],a21=a[9],a22=a[10],a23=a[11];
  const a30=a[12],a31=a[13],a32=a[14],a33=a[15];
  for (let i = 0; i < 4; i++) {
    const b0 = b[i * 4], b1 = b[i * 4 + 1], b2 = b[i * 4 + 2], b3 = b[i * 4 + 3];
    out[i * 4]     = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
    out[i * 4 + 1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
    out[i * 4 + 2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
    out[i * 4 + 3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
  }
  return out;
}

// Perspective projection for WebGPU depth range [0, 1]
export function m4Perspective(fovy, aspect, near, far, out = new Float32Array(16)) {
  const f = 1.0 / Math.tan(fovy * 0.5);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = far / (near - far);
  out[11] = -1;
  out[14] = (far * near) / (near - far);
  return out;
}

export function m4Ortho(left, right, bottom, top, near, far, out = new Float32Array(16)) {
  out.fill(0);
  out[0] = 2 / (right - left);
  out[5] = 2 / (top - bottom);
  out[10] = 1 / (near - far);
  out[12] = (left + right) / (left - right);
  out[13] = (top + bottom) / (bottom - top);
  out[14] = near / (near - far);
  out[15] = 1;
  return out;
}

export function m4LookAt(eye, center, up, out = new Float32Array(16)) {
  let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
  let zl = Math.hypot(zx, zy, zz) || 1; zx /= zl; zy /= zl; zz /= zl;
  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  let xl = Math.hypot(xx, xy, xz) || 1; xx /= xl; xy /= xl; xz /= xl;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
  out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
  out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
  return out;
}

export function m4TRS(t, rx, ry, rz, s, out = new Float32Array(16)) {
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  const scaleX = Array.isArray(s) ? s[0] : s;
  const scaleY = Array.isArray(s) ? s[1] : s;
  const scaleZ = Array.isArray(s) ? s[2] : s;

  // Rotation order: Y * X * Z (natural for characters/fps)
  const r00 = cy * cz + sy * sx * sz;
  const r01 = cx * sz;
  const r02 = -sy * cz + cy * sx * sz;
  const r10 = -cy * sz + sy * sx * cz;
  const r11 = cx * cz;
  const r12 = sy * sz + cy * sx * cz;
  const r20 = sy * cx;
  const r21 = -sx;
  const r22 = cy * cx;

  out[0] = r00 * scaleX; out[1] = r01 * scaleX; out[2] = r02 * scaleX; out[3] = 0;
  out[4] = r10 * scaleY; out[5] = r11 * scaleY; out[6] = r12 * scaleY; out[7] = 0;
  out[8] = r20 * scaleZ; out[9] = r21 * scaleZ; out[10] = r22 * scaleZ; out[11] = 0;
  out[12] = t[0]; out[13] = t[1]; out[14] = t[2]; out[15] = 1;
  return out;
}

export function m4Invert(m, out = new Float32Array(16)) {
  const a00=m[0],a01=m[1],a02=m[2],a03=m[3];
  const a10=m[4],a11=m[5],a12=m[6],a13=m[7];
  const a20=m[8],a21=m[9],a22=m[10],a23=m[11];
  const a30=m[12],a31=m[13],a32=m[14],a33=m[15];
  const b00 = a00*a11 - a01*a10, b01 = a00*a12 - a02*a10, b02 = a00*a13 - a03*a10;
  const b03 = a01*a12 - a02*a11, b04 = a01*a13 - a03*a11, b05 = a02*a13 - a03*a12;
  const b06 = a20*a31 - a21*a30, b07 = a20*a32 - a22*a30, b08 = a20*a33 - a23*a30;
  const b09 = a21*a32 - a22*a31, b10 = a21*a33 - a23*a31, b11 = a22*a33 - a23*a32;
  let det = b00*b11 - b01*b10 + b02*b09 + b03*b08 - b04*b07 + b05*b06;
  if (Math.abs(det) < 1e-12) return null;
  det = 1 / det;
  out[0] = (a11*b11 - a12*b10 + a13*b09)*det;
  out[1] = (a02*b10 - a01*b11 - a03*b09)*det;
  out[2] = (a31*b05 - a32*b04 + a33*b03)*det;
  out[3] = (a22*b04 - a21*b05 - a23*b03)*det;
  out[4] = (a12*b08 - a10*b11 - a13*b07)*det;
  out[5] = (a00*b11 - a02*b08 + a03*b07)*det;
  out[6] = (a32*b02 - a30*b05 - a33*b01)*det;
  out[7] = (a20*b05 - a22*b02 + a23*b01)*det;
  out[8] = (a10*b10 - a11*b08 + a13*b06)*det;
  out[9] = (a01*b08 - a00*b10 - a03*b06)*det;
  out[10]= (a30*b04 - a31*b02 + a33*b00)*det;
  out[11]= (a21*b02 - a20*b04 - a23*b00)*det;
  out[12]= (a11*b07 - a10*b09 - a12*b06)*det;
  out[13]= (a00*b09 - a01*b07 + a02*b06)*det;
  out[14]= (a31*b01 - a30*b03 - a32*b00)*det;
  out[15]= (a20*b03 - a21*b01 + a22*b00)*det;
  return out;
}

export function transformPoint(m, p, out = [0, 0, 0]) {
  const x = p[0], y = p[1], z = p[2];
  out[0] = m[0]*x + m[4]*y + m[8]*z + m[12];
  out[1] = m[1]*x + m[5]*y + m[9]*z + m[13];
  out[2] = m[2]*x + m[6]*y + m[10]*z + m[14];
  return out;
}

export function projectToScreen(vp, p, width, height) {
  const x = p[0], y = p[1], z = p[2];
  const w = vp[3]*x + vp[7]*y + vp[11]*z + vp[15];
  if (w <= 0.05) return null;
  const nx = (vp[0]*x + vp[4]*y + vp[8]*z + vp[12]) / w;
  const ny = (vp[1]*x + vp[5]*y + vp[9]*z + vp[13]) / w;
  const nz = (vp[2]*x + vp[6]*y + vp[10]*z + vp[14]) / w;
  if (nz < 0 || nz > 1) return null;
  return {
    x: (nx * 0.5 + 0.5) * width,
    y: (0.5 - ny * 0.5) * height,
    z: nz,
    w,
    onScreen: nx >= -1.05 && nx <= 1.05 && ny >= -1.05 && ny <= 1.05
  };
}

// Ray vs sphere intersection (returns distance t >= 0 or -1)
export function raySphere(ro, rd, center, radius) {
  const ox = ro[0] - center[0], oy = ro[1] - center[1], oz = ro[2] - center[2];
  const b = ox * rd[0] + oy * rd[1] + oz * rd[2];
  const c = ox * ox + oy * oy + oz * oz - radius * radius;
  if (c > 0 && b > 0) return -1;
  const disc = b * b - c;
  if (disc < 0) return -1;
  let t = -b - Math.sqrt(disc);
  if (t < 0) t = 0;
  return t;
}

// Ray vs AABB intersection
export function rayAABB(ro, rd, min, max) {
  let tmin = -Infinity, tmax = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(rd[i]) < 1e-8) {
      if (ro[i] < min[i] || ro[i] > max[i]) return -1;
    } else {
      const inv = 1 / rd[i];
      let t1 = (min[i] - ro[i]) * inv;
      let t2 = (max[i] - ro[i]) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return -1;
    }
  }
  return tmax >= 0 ? Math.max(0, tmin) : -1;
}

// Segment vs sphere distance test (for fast projectiles)
export function segmentSphere(a, b, center, radius) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const lenSq = dx*dx + dy*dy + dz*dz;
  let t = 0;
  if (lenSq > 1e-8) {
    t = clamp(((center[0]-a[0])*dx + (center[1]-a[1])*dy + (center[2]-a[2])*dz) / lenSq, 0, 1);
  }
  const px = a[0] + dx*t - center[0];
  const py = a[1] + dy*t - center[1];
  const pz = a[2] + dz*t - center[2];
  return (px*px + py*py + pz*pz) <= radius * radius ? t : -1;
}

export function angleWrap(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function forwardFromYawPitch(yaw, pitch) {
  const cp = Math.cos(pitch);
  return [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
}

export function rightFromYaw(yaw) {
  return [Math.cos(yaw), 0, -Math.sin(yaw)];
}
