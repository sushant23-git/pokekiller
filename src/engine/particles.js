// High-capacity GPU-instanced Particle, Lightning, Shockwave & Beam FX system
// Supports up to 4096 active HDR particles uploaded every frame into a WebGPU vertex buffer.

const MAX_P = 4096;

export class ParticleSystem {
  constructor() {
    this.count = 0;
    this.data = new Float32Array(MAX_P * 12);
    this.meta = []; // { vx, vy, vz, life, maxLife, gravity, drag, size0, size1, r, g, b, a, shape, rot, rotSpd, stretch, soft }
  }

  clear() { this.meta.length = 0; this.count = 0; }

  spawn(opts) {
    if (this.meta.length >= MAX_P) return;
    this.meta.push({
      x: opts.x ?? 0, y: opts.y ?? 0, z: opts.z ?? 0,
      vx: opts.vx ?? 0, vy: opts.vy ?? 0, vz: opts.vz ?? 0,
      life: 0, maxLife: opts.life ?? 0.5,
      gravity: opts.gravity ?? 0,
      drag: opts.drag ?? 0.96,
      size0: opts.size ?? 0.25,
      size1: opts.sizeEnd ?? (opts.size ?? 0.25) * 0.1,
      r: opts.r ?? 1, g: opts.g ?? 1, b: opts.b ?? 1, a: opts.a ?? 1,
      shape: opts.shape ?? 0, // 0=glow, 1=ring, 2=spark, 3=smoke
      rot: opts.rot ?? Math.random() * Math.PI * 2,
      rotSpd: opts.rotSpd ?? 0,
      stretch: opts.stretch ?? 1,
      soft: opts.soft ?? 0.5,
    });
  }

  burst(x, y, z, count, color, speed = 7, size = 0.28, life = 0.45, gravity = 6, shape = 2) {
    for (let i = 0; i < count; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = (Math.random() - 0.32) * Math.PI;
      const spd = speed * (0.35 + Math.random() * 0.85);
      this.spawn({
        x, y, z,
        vx: Math.cos(th) * Math.cos(ph) * spd,
        vy: Math.sin(ph) * spd + (gravity > 0 ? 1.8 : 0),
        vz: Math.sin(th) * Math.cos(ph) * spd,
        life: life * (0.55 + Math.random() * 0.7),
        gravity,
        drag: 0.94,
        size: size * (0.65 + Math.random() * 0.7),
        sizeEnd: 0.02,
        r: color[0], g: color[1], b: color[2], a: color[3] ?? 1.2,
        shape,
        stretch: shape === 2 ? 1.7 : 1.0,
      });
    }
  }

  ring(x, y, z, color, size0 = 0.3, size1 = 3.2, life = 0.38) {
    this.spawn({
      x, y, z, life, size: size0, sizeEnd: size1,
      r: color[0], g: color[1], b: color[2], a: color[3] ?? 1.4,
      shape: 1, drag: 1, gravity: 0,
    });
  }

  beam(ax, ay, az, bx, by, bz, color, steps = 10, size = 0.14, jitter = 0.12, life = 0.11) {
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const j = (i === 0 || i === steps) ? 0 : jitter;
      this.spawn({
        x: ax + (bx - ax) * t + (Math.random() - 0.5) * j,
        y: ay + (by - ay) * t + (Math.random() - 0.5) * j,
        z: az + (bz - az) * t + (Math.random() - 0.5) * j,
        life: life * (0.75 + Math.random() * 0.45),
        size: size * (0.8 + Math.random() * 0.5),
        sizeEnd: size * 0.1,
        r: color[0], g: color[1], b: color[2], a: color[3] ?? 1.5,
        shape: 0, drag: 1, gravity: 0, soft: 0.25,
      });
    }
  }

  update(dt, camPos, biomeWeather) {
    // Ambient weather particles around player (spores, embers, snow, crystal dust, lab sparks)
    if (biomeWeather && Math.random() < 0.92) {
      const count = biomeWeather.rate ?? 2;
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const rad = 2 + Math.random() * 24;
        const px = camPos[0] + Math.cos(ang) * rad;
        const pz = camPos[2] + Math.sin(ang) * rad;
        const py = camPos[1] + (biomeWeather.rise ? -2.5 : 8.5 + Math.random() * 5);
        this.spawn({
          x: px, y: py, z: pz,
          vx: (biomeWeather.vx ?? 0.5) + (Math.random() - 0.5) * 0.6,
          vy: biomeWeather.vy ?? -1.2,
          vz: (biomeWeather.vz ?? 0.2) + (Math.random() - 0.5) * 0.6,
          life: biomeWeather.life ?? 2.8,
          size: biomeWeather.size ?? 0.09,
          sizeEnd: biomeWeather.sizeEnd ?? 0.04,
          r: biomeWeather.color[0], g: biomeWeather.color[1], b: biomeWeather.color[2], a: biomeWeather.a ?? 0.85,
          shape: biomeWeather.shape ?? 0,
          stretch: biomeWeather.stretch ?? 1,
          drag: 0.995,
          gravity: 0,
          soft: 0.6,
        });
      }
    }

    const dragPow = Math.pow(1, dt);
    let write = 0;
    for (let i = 0; i < this.meta.length; i++) {
      const p = this.meta[i];
      p.life += dt;
      if (p.life >= p.maxLife) continue;
      p.vy -= p.gravity * dt;
      const d = Math.pow(p.drag, dt * 60) * dragPow;
      p.vx *= d; p.vy *= d; p.vz *= d;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rot += p.rotSpd * dt;
      this.meta[write++] = p;
    }
    this.meta.length = write;
    this.count = write;
  }

  upload(device, gpuBuffer) {
    const n = Math.min(this.meta.length, MAX_P);
    for (let i = 0; i < n; i++) {
      const p = this.meta[i];
      const t = p.life / p.maxLife;
      const fade = t < 0.12 ? t / 0.12 : Math.pow(1 - (t - 0.12) / 0.88, 1.35);
      const sz = p.size0 + (p.size1 - p.size0) * t;
      const o = i * 12;
      this.data[o]     = p.x;
      this.data[o + 1] = p.y;
      this.data[o + 2] = p.z;
      this.data[o + 3] = sz;
      this.data[o + 4] = p.r;
      this.data[o + 5] = p.g;
      this.data[o + 6] = p.b;
      this.data[o + 7] = p.a * fade;
      this.data[o + 8] = p.shape;
      this.data[o + 9] = p.rot;
      this.data[o + 10] = p.stretch;
      this.data[o + 11] = p.soft;
    }
    if (n > 0) device.queue.writeBuffer(gpuBuffer, 0, this.data, 0, n * 12);
    return n;
  }
}
