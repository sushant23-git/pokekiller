// Procedural 3D Geometry Builder (vertex stride = 12 floats: pos3, normal3, uv2, color4)
// Used for environment architecture, props, first-person weapons, AND articulated creatures.

export class MeshBuilder {
  constructor() {
    this.verts = [];
    this.indices = [];
  }

  get vertCount() { return this.verts.length / 12; }

  addVert(px, py, pz, nx, ny, nz, u, v, r = 1, g = 1, b = 1, a = 1) {
    const idx = this.verts.length / 12;
    this.verts.push(px, py, pz, nx, ny, nz, u, v, r, g, b, a);
    return idx;
  }

  addTri(a, b, c) { this.indices.push(a, b, c); }
  addQuad(a, b, c, d) { this.indices.push(a, b, c, a, c, d); }

  addBox(cx, cy, cz, sx, sy, sz, uvScale = 1, color = [1, 1, 1, 1]) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const [r, g, b, a] = color;
    const faces = [
      { n: [0, 0, 1],  p: [[-hx,-hy,hz],[hx,-hy,hz],[hx,hy,hz],[-hx,hy,hz]], su: sx, sv: sy },
      { n: [0, 0, -1], p: [[hx,-hy,-hz],[-hx,-hy,-hz],[-hx,hy,-hz],[hx,hy,-hz]], su: sx, sv: sy },
      { n: [1, 0, 0],  p: [[hx,-hy,hz],[hx,-hy,-hz],[hx,hy,-hz],[hx,hy,hz]], su: sz, sv: sy },
      { n: [-1, 0, 0], p: [[-hx,-hy,-hz],[-hx,-hy,hz],[-hx,hy,hz],[-hx,hy,-hz]], su: sz, sv: sy },
      { n: [0, 1, 0],  p: [[-hx,hy,hz],[hx,hy,hz],[hx,hy,-hz],[-hx,hy,-hz]], su: sx, sv: sz },
      { n: [0, -1, 0], p: [[-hx,-hy,-hz],[hx,-hy,-hz],[hx,-hy,hz],[-hx,-hy,hz]], su: sx, sv: sz },
    ];
    for (const f of faces) {
      const u = f.su * uvScale, v = f.sv * uvScale;
      const i0 = this.addVert(cx+f.p[0][0], cy+f.p[0][1], cz+f.p[0][2], f.n[0], f.n[1], f.n[2], 0, v, r, g, b, a);
      const i1 = this.addVert(cx+f.p[1][0], cy+f.p[1][1], cz+f.p[1][2], f.n[0], f.n[1], f.n[2], u, v, r, g, b, a);
      const i2 = this.addVert(cx+f.p[2][0], cy+f.p[2][1], cz+f.p[2][2], f.n[0], f.n[1], f.n[2], u, 0, r, g, b, a);
      const i3 = this.addVert(cx+f.p[3][0], cy+f.p[3][1], cz+f.p[3][2], f.n[0], f.n[1], f.n[2], 0, 0, r, g, b, a);
      this.addQuad(i0, i1, i2, i3);
    }
    return this;
  }

  addPlaneXZ(w, d, segX = 1, segZ = 1, uvScale = 1, heightFn = null, colorFn = null) {
    const start = this.vertCount;
    for (let z = 0; z <= segZ; z++) {
      const tz = z / segZ;
      const pz = (tz - 0.5) * d;
      for (let x = 0; x <= segX; x++) {
        const tx = x / segX;
        const px = (tx - 0.5) * w;
        const py = heightFn ? heightFn(px, pz) : 0;
        let nx = 0, ny = 1, nz = 0;
        if (heightFn) {
          const e = 0.25;
          const hl = heightFn(px - e, pz), hr = heightFn(px + e, pz);
          const hd = heightFn(px, pz - e), hu = heightFn(px, pz + e);
          nx = hl - hr; ny = 2 * e; nz = hd - hu;
          const l = Math.hypot(nx, ny, nz) || 1;
          nx /= l; ny /= l; nz /= l;
        }
        const col = colorFn ? colorFn(px, py, pz) : [1, 1, 1, 1];
        this.addVert(px, py, pz, nx, ny, nz, tx * w * uvScale, tz * d * uvScale, col[0], col[1], col[2], col[3]);
      }
    }
    const stride = segX + 1;
    for (let z = 0; z < segZ; z++) {
      for (let x = 0; x < segX; x++) {
        const a = start + z * stride + x;
        const b = a + 1;
        const c = a + stride + 1;
        const dd = a + stride;
        this.addQuad(a, dd, c, b);
      }
    }
    return this;
  }

  addSphere(radius = 1, latSegs = 14, lonSegs = 20, sx = 1, sy = 1, sz = 1, cx = 0, cy = 0, cz = 0, color = [1, 1, 1, 1]) {
    const start = this.vertCount;
    const [r, g, b, a] = color;
    for (let y = 0; y <= latSegs; y++) {
      const v = y / latSegs;
      const theta = v * Math.PI;
      const st = Math.sin(theta), ct = Math.cos(theta);
      for (let x = 0; x <= lonSegs; x++) {
        const u = x / lonSegs;
        const phi = u * Math.PI * 2;
        const sp = Math.sin(phi), cp = Math.cos(phi);
        const nx = cp * st, ny = ct, nz = sp * st;
        const px = cx + nx * radius * sx;
        const py = cy + ny * radius * sy;
        const pz = cz + nz * radius * sz;
        // Normal adjusted for non-uniform scale
        const nnx = nx / sx, nny = ny / sy, nnz = nz / sz;
        const nl = Math.hypot(nnx, nny, nnz) || 1;
        this.addVert(px, py, pz, nnx / nl, nny / nl, nnz / nl, u, v, r, g, b, a);
      }
    }
    const stride = lonSegs + 1;
    for (let y = 0; y < latSegs; y++) {
      for (let x = 0; x < lonSegs; x++) {
        const i0 = start + y * stride + x;
        const i1 = i0 + 1;
        const i2 = i0 + stride + 1;
        const i3 = i0 + stride;
        this.addQuad(i0, i1, i2, i3);
      }
    }
    return this;
  }

  addCylinder(rTop = 0.5, rBot = 0.5, height = 1, segs = 16, caps = true, cx = 0, cy = 0, cz = 0, color = [1, 1, 1, 1], uvScale = 1) {
    const hh = height * 0.5;
    const [r, g, b, a] = color;
    const start = this.vertCount;
    const slope = (rBot - rTop) / Math.max(height, 0.001);
    for (let y = 0; y <= 1; y++) {
      const rad = y === 0 ? rBot : rTop;
      const py = cy + (y === 0 ? -hh : hh);
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const ang = u * Math.PI * 2;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        const nl = Math.hypot(ca, slope, sa) || 1;
        this.addVert(cx + ca * rad, py, cz + sa * rad, ca / nl, slope / nl, sa / nl, u * Math.PI * (rTop + rBot) * uvScale, y * height * uvScale, r, g, b, a);
      }
    }
    for (let i = 0; i < segs; i++) {
      const a0 = start + i;
      const a1 = a0 + 1;
      const b0 = a0 + segs + 1;
      const b1 = b0 + 1;
      this.addQuad(a0, b0, b1, a1);
    }
    if (caps) {
      if (rTop > 0.001) {
        const cTop = this.addVert(cx, cy + hh, cz, 0, 1, 0, 0.5, 0.5, r, g, b, a);
        const sTop = this.vertCount;
        for (let i = 0; i <= segs; i++) {
          const ang = (i / segs) * Math.PI * 2;
          this.addVert(cx + Math.cos(ang) * rTop, cy + hh, cz + Math.sin(ang) * rTop, 0, 1, 0, 0.5 + Math.cos(ang) * 0.5, 0.5 + Math.sin(ang) * 0.5, r, g, b, a);
        }
        for (let i = 0; i < segs; i++) this.addTri(cTop, sTop + i + 1, sTop + i);
      }
      if (rBot > 0.001) {
        const cBot = this.addVert(cx, cy - hh, cz, 0, -1, 0, 0.5, 0.5, r, g, b, a);
        const sBot = this.vertCount;
        for (let i = 0; i <= segs; i++) {
          const ang = (i / segs) * Math.PI * 2;
          this.addVert(cx + Math.cos(ang) * rBot, cy - hh, cz + Math.sin(ang) * rBot, 0, -1, 0, 0.5 + Math.cos(ang) * 0.5, 0.5 + Math.sin(ang) * 0.5, r, g, b, a);
        }
        for (let i = 0; i < segs; i++) this.addTri(cBot, sBot + i, sBot + i + 1);
      }
    }
    return this;
  }

  addCone(radius = 0.5, height = 1, segs = 12, cx = 0, cy = 0, cz = 0, color = [1, 1, 1, 1]) {
    return this.addCylinder(0.001, radius, height, segs, true, cx, cy, cz, color);
  }

  // Smooth capsule along Y axis
  addCapsule(radius = 0.3, length = 0.8, segs = 12, hemiSegs = 6, color = [1, 1, 1, 1]) {
    const start = this.vertCount;
    const [r, g, b, a] = color;
    const half = length * 0.5;
    const rings = [];
    for (let i = 0; i <= hemiSegs; i++) {
      const ang = (i / hemiSegs) * (Math.PI * 0.5);
      rings.push({ y: -half - Math.cos(ang) * radius, rad: Math.sin(ang) * radius, ny: -Math.cos(ang), nr: Math.sin(ang) });
    }
    for (let i = 0; i <= hemiSegs; i++) {
      const ang = (i / hemiSegs) * (Math.PI * 0.5);
      rings.push({ y: half + Math.sin(ang) * radius, rad: Math.cos(ang) * radius, ny: Math.sin(ang), nr: Math.cos(ang) });
    }
    for (let j = 0; j < rings.length; j++) {
      const ring = rings[j];
      const v = j / (rings.length - 1);
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const phi = u * Math.PI * 2;
        const cp = Math.cos(phi), sp = Math.sin(phi);
        this.addVert(cp * ring.rad, ring.y, sp * ring.rad, cp * ring.nr, ring.ny, sp * ring.nr, u, v, r, g, b, a);
      }
    }
    const stride = segs + 1;
    for (let j = 0; j < rings.length - 1; j++) {
      for (let i = 0; i < segs; i++) {
        const i0 = start + j * stride + i;
        const i1 = i0 + 1;
        const i2 = i0 + stride + 1;
        const i3 = i0 + stride;
        this.addQuad(i0, i3, i2, i1);
      }
    }
    return this;
  }

  // Torus ring (great for containment rings, muzzle coils, energy halos, stadium arches)
  addTorus(majorR = 0.5, minorR = 0.1, majorSegs = 24, minorSegs = 10, color = [1, 1, 1, 1]) {
    const start = this.vertCount;
    const [r, g, b, a] = color;
    for (let j = 0; j <= majorSegs; j++) {
      const u = j / majorSegs;
      const theta = u * Math.PI * 2;
      const ct = Math.cos(theta), st = Math.sin(theta);
      for (let i = 0; i <= minorSegs; i++) {
        const v = i / minorSegs;
        const phi = v * Math.PI * 2;
        const cp = Math.cos(phi), sp = Math.sin(phi);
        const rad = majorR + minorR * cp;
        this.addVert(rad * ct, minorR * sp, rad * st, cp * ct, sp, cp * st, u * 4, v, r, g, b, a);
      }
    }
    const stride = minorSegs + 1;
    for (let j = 0; j < majorSegs; j++) {
      for (let i = 0; i < minorSegs; i++) {
        const i0 = start + j * stride + i;
        const i1 = i0 + 1;
        const i2 = i0 + stride + 1;
        const i3 = i0 + stride;
        this.addQuad(i0, i1, i2, i3);
      }
    }
    return this;
  }

  // Organic curved tube along 3D points (great for tails, vines, cables, serpent bodies, horns!)
  addTube(points, radii, segs = 10, color = [1, 1, 1, 1]) {
    const start = this.vertCount;
    const [r, g, b, a] = color;
    const n = points.length;
    for (let j = 0; j < n; j++) {
      const p = points[j];
      const rad = Array.isArray(radii) ? radii[j] : radii;
      const pPrev = points[Math.max(0, j - 1)];
      const pNext = points[Math.min(n - 1, j + 1)];
      let tx = pNext[0] - pPrev[0], ty = pNext[1] - pPrev[1], tz = pNext[2] - pPrev[2];
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      let upx = 0, upy = 1, upz = 0;
      if (Math.abs(ty) > 0.92) { upx = 1; upy = 0; upz = 0; }
      let rx = upy * tz - upz * ty, ry = upz * tx - upx * tz, rz = upx * ty - upy * tx;
      const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl;
      const ux = ty * rz - tz * ry, uy = tz * rx - tx * rz, uz = tx * ry - ty * rx;
      const v = j / Math.max(n - 1, 1);
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const phi = u * Math.PI * 2;
        const cp = Math.cos(phi), sp = Math.sin(phi);
        const nx = rx * cp + ux * sp;
        const ny = ry * cp + uy * sp;
        const nz = rz * cp + uz * sp;
        this.addVert(p[0] + nx * rad, p[1] + ny * rad, p[2] + nz * rad, nx, ny, nz, u, v, r, g, b, a);
      }
    }
    const stride = segs + 1;
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < segs; i++) {
        const i0 = start + j * stride + i;
        const i1 = i0 + 1;
        const i2 = i0 + stride + 1;
        const i3 = i0 + stride;
        this.addQuad(i0, i3, i2, i1);
      }
    }
    return this;
  }

  // Faceted crystal cluster prism (glowing cave/biome crystals)
  addCrystal(radius = 0.4, height = 2.0, sides = 6, color = [1, 1, 1, 1]) {
    const [r, g, b, a] = color;
    const baseY = 0;
    const shoulderY = height * 0.72;
    const tipY = height;
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const cm = Math.cos((a0 + a1) * 0.5), sm = Math.sin((a0 + a1) * 0.5);
      // Side facet
      const i0 = this.addVert(c0 * radius, baseY, s0 * radius, cm, 0.08, sm, 0, 0, r, g, b, a);
      const i1 = this.addVert(c1 * radius, baseY, s1 * radius, cm, 0.08, sm, 1, 0, r, g, b, a);
      const i2 = this.addVert(c1 * radius * 0.78, shoulderY, s1 * radius * 0.78, cm, 0.15, sm, 1, 0.7, r, g, b, a);
      const i3 = this.addVert(c0 * radius * 0.78, shoulderY, s0 * radius * 0.78, cm, 0.15, sm, 0, 0.7, r, g, b, a);
      this.addQuad(i0, i3, i2, i1);
      // Tip triangle
      const t0 = this.addVert(c0 * radius * 0.78, shoulderY, s0 * radius * 0.78, cm * 0.85, 0.55, sm * 0.85, 0, 0.7, r, g, b, a);
      const t1 = this.addVert(c1 * radius * 0.78, shoulderY, s1 * radius * 0.78, cm * 0.85, 0.55, sm * 0.85, 1, 0.7, r, g, b, a);
      const t2 = this.addVert(0, tipY, 0, cm * 0.7, 0.7, sm * 0.7, 0.5, 1, r, g, b, a);
      this.addTri(t0, t2, t1);
    }
    return this;
  }

  // Faceted displaced rock boulder
  addRock(radius = 1, segs = 10, seed = 1, squashY = 0.7, color = [1, 1, 1, 1]) {
    const start = this.vertCount;
    const [r, g, b, a] = color;
    const lat = Math.max(6, Math.floor(segs * 0.75));
    for (let y = 0; y <= lat; y++) {
      const v = y / lat;
      const theta = v * Math.PI;
      const st = Math.sin(theta), ct = Math.cos(theta);
      for (let x = 0; x <= segs; x++) {
        const u = x / segs;
        const phi = u * Math.PI * 2;
        const nx = Math.cos(phi) * st, ny = ct, nz = Math.sin(phi) * st;
        const n = Math.sin(nx * 3.1 + seed) * Math.cos(nz * 2.7 - seed * 0.6) * 0.22
                + Math.sin(ny * 4.3 + nx * 2.1 + seed * 1.4) * 0.14;
        const rad = radius * (1 + n);
        this.addVert(nx * rad, ny * rad * squashY, nz * rad, nx, ny, nz, u * 2, v * 2, r, g, b, a);
      }
    }
    const stride = segs + 1;
    for (let y = 0; y < lat; y++) {
      for (let x = 0; x < segs; x++) {
        const i0 = start + y * stride + x;
        const i1 = i0 + 1;
        const i2 = i0 + stride + 1;
        const i3 = i0 + stride;
        this.addQuad(i0, i1, i2, i3);
      }
    }
    this.recomputeFlatNormals(start);
    return this;
  }

  // Flat-sided double-faced wing membrane or blade fin
  addWingMembrane(pts, thickness = 0.025, color = [1, 1, 1, 1]) {
    const [r, g, b, a] = color;
    const n = pts.length;
    if (n < 3) return this;
    for (let side = -1; side <= 1; side += 2) {
      const base = this.vertCount;
      for (let i = 0; i < n; i++) {
        const p = pts[i];
        this.addVert(p[0], p[1], p[2] + side * thickness * 0.5, 0, 0, side, i / n, p[1] * 0.5 + 0.5, r, g, b, a);
      }
      for (let i = 1; i < n - 1; i++) {
        if (side > 0) this.addTri(base, base + i, base + i + 1);
        else this.addTri(base, base + i + 1, base + i);
      }
    }
    return this;
  }

  // Archway segment (for futuristic lab doors & stadium arches)
  addArch(innerR = 3.0, outerR = 3.8, depth = 1.0, segs = 16, angleSpan = Math.PI, color = [1, 1, 1, 1]) {
    const [r, g, b, a] = color;
    const hz = depth * 0.5;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * angleSpan;
      const a1 = ((i + 1) / segs) * angleSpan;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      // Front face
      const f0 = this.addVert(c0*innerR, s0*innerR, hz, 0, 0, 1, i/segs, 0, r, g, b, a);
      const f1 = this.addVert(c1*innerR, s1*innerR, hz, 0, 0, 1, (i+1)/segs, 0, r, g, b, a);
      const f2 = this.addVert(c1*outerR, s1*outerR, hz, 0, 0, 1, (i+1)/segs, 1, r, g, b, a);
      const f3 = this.addVert(c0*outerR, s0*outerR, hz, 0, 0, 1, i/segs, 1, r, g, b, a);
      this.addQuad(f0, f1, f2, f3);
      // Back face
      const b0 = this.addVert(c0*innerR, s0*innerR, -hz, 0, 0, -1, i/segs, 0, r, g, b, a);
      const b1 = this.addVert(c1*innerR, s1*innerR, -hz, 0, 0, -1, (i+1)/segs, 0, r, g, b, a);
      const b2 = this.addVert(c1*outerR, s1*outerR, -hz, 0, 0, -1, (i+1)/segs, 1, r, g, b, a);
      const b3 = this.addVert(c0*outerR, s0*outerR, -hz, 0, 0, -1, i/segs, 1, r, g, b, a);
      this.addQuad(b0, b3, b2, b1);
      // Inner face
      const m0 = this.addVert(c0*innerR, s0*innerR, -hz, -c0, -s0, 0, i/segs, 0, r, g, b, a);
      const m1 = this.addVert(c1*innerR, s1*innerR, -hz, -c1, -s1, 0, (i+1)/segs, 0, r, g, b, a);
      const m2 = this.addVert(c1*innerR, s1*innerR, hz, -c1, -s1, 0, (i+1)/segs, 1, r, g, b, a);
      const m3 = this.addVert(c0*innerR, s0*innerR, hz, -c0, -s0, 0, i/segs, 1, r, g, b, a);
      this.addQuad(m0, m1, m2, m3);
      // Outer face
      const o0 = this.addVert(c0*outerR, s0*outerR, hz, c0, s0, 0, i/segs, 0, r, g, b, a);
      const o1 = this.addVert(c1*outerR, s1*outerR, hz, c1, s1, 0, (i+1)/segs, 0, r, g, b, a);
      const o2 = this.addVert(c1*outerR, s1*outerR, -hz, c1, s1, 0, (i+1)/segs, 1, r, g, b, a);
      const o3 = this.addVert(c0*outerR, s0*outerR, -hz, c0, s0, 0, i/segs, 1, r, g, b, a);
      this.addQuad(o0, o1, o2, o3);
    }
    return this;
  }

  // Transform all verts added after startVert
  transform(startVert, tx = 0, ty = 0, tz = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const cx = Math.cos(rx), sxr = Math.sin(rx);
    const cy = Math.cos(ry), syr = Math.sin(ry);
    const cz = Math.cos(rz), szr = Math.sin(rz);
    const m00 = cy * cz + syr * sxr * szr, m01 = cx * szr, m02 = -syr * cz + cy * sxr * szr;
    const m10 = -cy * szr + syr * sxr * cz, m11 = cx * cz, m12 = syr * szr + cy * sxr * cz;
    const m20 = syr * cx, m21 = -sxr, m22 = cy * cx;
    for (let i = startVert * 12; i < this.verts.length; i += 12) {
      const px = this.verts[i] * sx, py = this.verts[i+1] * sy, pz = this.verts[i+2] * sz;
      this.verts[i]   = m00*px + m10*py + m20*pz + tx;
      this.verts[i+1] = m01*px + m11*py + m21*pz + ty;
      this.verts[i+2] = m02*px + m12*py + m22*pz + tz;
      const nx = this.verts[i+3], ny = this.verts[i+4], nz = this.verts[i+5];
      let rnx = m00*nx + m10*ny + m20*nz;
      let rny = m01*nx + m11*ny + m21*nz;
      let rnz = m02*nx + m12*ny + m22*nz;
      const nl = Math.hypot(rnx, rny, rnz) || 1;
      this.verts[i+3] = rnx / nl;
      this.verts[i+4] = rny / nl;
      this.verts[i+5] = rnz / nl;
    }
    return this;
  }

  recomputeFlatNormals(startVert = 0) {
    const startIdx = this.indices.length;
    const v = this.verts, idx = this.indices;
    // accumulate smooth-weighted face normals on verts >= startVert
    const nx = new Float32Array(v.length / 12);
    const ny = new Float32Array(v.length / 12);
    const nz = new Float32Array(v.length / 12);
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i], b = idx[i + 1], c = idx[i + 2];
      if (a < startVert && b < startVert && c < startVert) continue;
      const ax = v[a*12], ay = v[a*12+1], az = v[a*12+2];
      const bx = v[b*12] - ax, by = v[b*12+1] - ay, bz = v[b*12+2] - az;
      const cx = v[c*12] - ax, cy = v[c*12+1] - ay, cz = v[c*12+2] - az;
      const fx = by*cz - bz*cy, fy = bz*cx - bx*cz, fz = bx*cy - by*cx;
      if (a >= startVert) { nx[a]+=fx; ny[a]+=fy; nz[a]+=fz; }
      if (b >= startVert) { nx[b]+=fx; ny[b]+=fy; nz[b]+=fz; }
      if (c >= startVert) { nx[c]+=fx; ny[c]+=fy; nz[c]+=fz; }
    }
    for (let k = startVert; k < v.length / 12; k++) {
      const l = Math.hypot(nx[k], ny[k], nz[k]) || 1;
      v[k*12+3] = nx[k]/l; v[k*12+4] = ny[k]/l; v[k*12+5] = nz[k]/l;
    }
    return startIdx;
  }

  build() {
    return {
      vertices: new Float32Array(this.verts),
      indices: new Uint32Array(this.indices),
      indexCount: this.indices.length,
    };
  }
}

export function createStandardMeshes() {
  return {
    box:       new MeshBuilder().addBox(0, 0, 0, 1, 1, 1, 1).build(),
    unitPlane: new MeshBuilder().addPlaneXZ(1, 1, 1, 1, 1).build(),
    sphere:    new MeshBuilder().addSphere(0.5, 16, 22).build(),
    sphereLow: new MeshBuilder().addSphere(0.5, 10, 14).build(),
    cylinder:  new MeshBuilder().addCylinder(0.5, 0.5, 1, 16, true).build(),
    cone:      new MeshBuilder().addCone(0.5, 1, 12).build(),
    capsule:   new MeshBuilder().addCapsule(0.32, 0.72, 12, 5).build(),
    torus:     new MeshBuilder().addTorus(0.5, 0.08, 26, 10).build(),
    crystal:   new MeshBuilder().addCrystal(0.45, 2.2, 6).build(),
    rock1:     new MeshBuilder().addRock(1.0, 10, 1.3, 0.65).build(),
    rock2:     new MeshBuilder().addRock(1.0, 10, 4.7, 0.85).build(),
    arch:      new MeshBuilder().addArch(3.4, 4.3, 1.1, 18, Math.PI).build(),
  };
}
