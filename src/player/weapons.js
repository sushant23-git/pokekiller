// Pokémon-Tech Weapons, Capture Balls & Aether Nova System for AETHER BREACH
// Weapons (1-4 + Scroll):
//   0: capture_launcher — MK-IX Capture Railgun (high-velocity Poké Ball launcher, B/Tab cycles ball tier)
//   1: arc_volt         — Arc-Volt Disruptor (Electric hitscan + chain lightning)
//   2: hydro_cryo       — Cryo-Hydro Lance (Ice/Water pressurized frost bolts)
//   3: pyro_flare       — Pyro-Flare Cannon (Fire explosive magma shells)
// Plus G/F quick Poké Ball throw & Q Aether Nova radial shockwave ultimate!

import { clamp, raySphere, v3Dist, v3Sub, v3Norm } from '../core/math.js';
import { TYPES } from '../creatures/species.js';
import { applyDamageToCreature, getCreatureHitZones } from '../creatures/creatureAI.js';

export const BALL_TYPES = [
  {
    id: 'standard',
    name: 'TRAP ORB',
    short: 'POKE',
    mult: 1.0,
    top: [0.88, 0.14, 0.16],
    glow: [1.0, 0.34, 0.38],
    hex: '#ff4757',
    startCount: 24,
    maxCount: 48,
  },
  {
    id: 'great',
    name: 'GREAT BALL',
    short: 'GREAT',
    mult: 1.6,
    top: [0.12, 0.44, 0.94],
    glow: [0.24, 0.72, 1.0],
    hex: '#38a8ff',
    startCount: 10,
    maxCount: 26,
  },
  {
    id: 'ultra',
    name: 'ULTRA BALL',
    short: 'ULTRA',
    mult: 2.3,
    top: [0.15, 0.15, 0.19],
    glow: [1.0, 0.82, 0.18],
    hex: '#ffd22b',
    startCount: 5,
    maxCount: 16,
  },
  {
    id: 'master',
    name: 'MASTER BALL',
    short: 'MASTER',
    mult: 6.0,
    top: [0.46, 0.16, 0.78],
    glow: [0.92, 0.34, 1.0],
    hex: '#d95cff',
    startCount: 1,
    maxCount: 6,
  },
];

export const WEAPONS = [
  {
    id: 'capture_launcher',
    name: 'MK-IX TRAP CANNON',
    short: 'TRAP',
    element: 'CAPTURE',
    type: TYPES.NORMAL ?? 'normal',
    color: [0.28, 0.92, 1.0],
    hex: '#47ebff',
    fireRate: 0.46,
    damage: 0,
    magSize: 4,
    reserve: 999,
    reloadTime: 0.92,
    speed: 36,
    ballLauncher: true,
    recoilPitch: 0.032,
    recoilYaw: 0.004,
    recoilKick: 0.095,
    adsHint: 'LOCK & LAUNCH',
  },
  {
    id: 'arc_volt',
    name: 'ARC-VOLT DISRUPTOR',
    short: 'ARC-VOLT',
    element: 'ELECTRIC',
    type: TYPES.ELECTRIC,
    color: [0.35, 0.92, 1.0],
    hex: '#4be8ff',
    fireRate: 0.135,
    damage: 24,
    magSize: 28,
    reserve: 168,
    reloadTime: 1.12,
    hitscan: true,
    range: 76,
    chainTargets: 2,
    chainRadius: 11.5,
    recoilPitch: 0.014,
    recoilYaw: 0.004,
    recoilKick: 0.042,
    adsHint: 'CHAIN VOLT',
  },
  {
    id: 'hydro_cryo',
    name: 'CRYO-HYDRO LANCE',
    short: 'CRYO-LANCE',
    element: 'ICE / WATER',
    type: TYPES.ICE,
    color: [0.38, 0.82, 1.0],
    hex: '#61d1ff',
    fireRate: 0.25,
    damage: 38,
    magSize: 18,
    reserve: 108,
    reloadTime: 1.24,
    speed: 58,
    gravity: 2.0,
    radius: 0.26,
    recoilPitch: 0.022,
    recoilYaw: 0.005,
    recoilKick: 0.062,
    adsHint: 'CHILL & SHATTER',
  },
  {
    id: 'pyro_flare',
    name: 'PYRO-FLARE CANNON',
    short: 'PYRO-FLARE',
    element: 'FIRE',
    type: TYPES.FIRE,
    color: [1.0, 0.44, 0.14],
    hex: '#ff7024',
    fireRate: 0.62,
    damage: 80,
    magSize: 6,
    reserve: 36,
    reloadTime: 1.45,
    speed: 34,
    gravity: 6.5,
    radius: 0.34,
    splash: 5.5,
    recoilPitch: 0.056,
    recoilYaw: 0.008,
    recoilKick: 0.135,
    adsHint: 'PLASMA BLAST',
  },
];

export class WeaponManager {
  constructor() {
    this.reset();
  }

  reset() {
    this.index = 1; // Start with Arc-Volt Disruptor ready; key 1 selects Capture Railgun, G/F quick-throws
    this.ballIndex = 0;

    this.damageMult = 1.0;
    this.fireRateMult = 1.0;
    this.critMult = 1.0;
    this.ammoBonus = 0.0;

    this.ballCounts = {};
    for (const b of BALL_TYPES) this.ballCounts[b.id] = b.startCount;

    this.ammo = WEAPONS.map((w) => ({
      mag: w.magSize,
      reserve: w.reserve,
    }));

    this.fireCooldown = 0;
    this.reloading = false;
    this.reloadTimer = 0;
    this.reloadDuration = 1.0;

    this.switchTimer = 0;
    this.switchDuration = 0.18;
    this.pendingIndex = -1;
    this.fireBuffer = 0;
    this.dryFireCd = 0;
    this.regenTimer = 0;

    this.quickThrowTimer = 0;
    this.quickThrowDuration = 0.38;
    this.quickThrowCooldown = 0;

    this.muzzleFlash = 0;
    this.recoil = 0;
    this.novaAnim = 0;
    this.novaCooldown = 0;
    this.lockTarget = null;
    this.lockStrength = 0;
    this.shotCounter = 0;
  }

  get current() { return WEAPONS[this.index]; }
  get currentBall() { return BALL_TYPES[this.ballIndex]; }

  get reloadProgress() {
    if (!this.reloading || this.reloadDuration <= 0) return 0;
    return clamp(1 - this.reloadTimer / this.reloadDuration, 0, 1);
  }

  get switchDip() {
    if (this.switchTimer <= 0) return 0;
    const t = 1 - this.switchTimer / this.switchDuration;
    return Math.sin(clamp(t, 0, 1) * Math.PI);
  }

  getEffectiveMag(w = this.current) {
    if (w.ballLauncher) return w.magSize;
    return Math.max(1, Math.round(w.magSize * (1 + this.ammoBonus)));
  }

  getEffectiveReserve(w = this.current) {
    if (w.ballLauncher) return this.getTotalBalls();
    return Math.max(0, Math.round(w.reserve * (1 + this.ammoBonus)));
  }

  getAmmoState(idx = this.index) {
    const w = WEAPONS[idx];
    const st = this.ammo[idx];
    if (w.ballLauncher) {
      const b = this.currentBall;
      return {
        mag: Math.min(st.mag, this.ballCounts[b.id] ?? 0),
        magMax: w.magSize,
        reserve: this.ballCounts[b.id] ?? 0,
        totalBalls: this.getTotalBalls(),
      };
    }
    return {
      mag: st.mag,
      magMax: this.getEffectiveMag(w),
      reserve: st.reserve,
      totalBalls: this.getTotalBalls(),
    };
  }

  getTotalBalls() {
    let sum = 0;
    for (const b of BALL_TYPES) sum += (this.ballCounts[b.id] ?? 0);
    return sum;
  }

  selectWeapon(idx) {
    const target = clamp(idx, 0, WEAPONS.length - 1);
    if (target === this.index && this.pendingIndex === -1) return false;
    if (target === this.pendingIndex) return false;
    this.reloading = false;
    this.reloadTimer = 0;
    this.pendingIndex = target;
    this.switchTimer = this.switchDuration;
    return true;
  }

  cycleWeapon(delta = 1) {
    const dir = delta >= 0 ? 1 : -1;
    const base = this.pendingIndex >= 0 ? this.pendingIndex : this.index;
    const next = (base + dir + WEAPONS.length) % WEAPONS.length;
    return this.selectWeapon(next);
  }

  selectBall(idxOrId) {
    let idx = -1;
    if (typeof idxOrId === 'number') {
      idx = clamp(idxOrId, 0, BALL_TYPES.length - 1);
    } else {
      idx = BALL_TYPES.findIndex((b) => b.id === idxOrId);
    }
    if (idx < 0) return false;
    this.ballIndex = idx;
    if (this.current.ballLauncher) {
      const avail = this.ballCounts[BALL_TYPES[idx].id] ?? 0;
      this.ammo[0].mag = Math.min(WEAPONS[0].magSize, avail);
    }
    return true;
  }

  cycleBall(dir = 1) {
    const step = dir >= 0 ? 1 : -1;
    for (let i = 1; i <= BALL_TYPES.length; i++) {
      const cand = (this.ballIndex + step * i + BALL_TYPES.length * 4) % BALL_TYPES.length;
      if ((this.ballCounts[BALL_TYPES[cand].id] ?? 0) > 0) {
        this.ballIndex = cand;
        this.ammo[0].mag = Math.min(WEAPONS[0].magSize, this.ballCounts[BALL_TYPES[cand].id]);
        return BALL_TYPES[cand];
      }
    }
    this.ballIndex = (this.ballIndex + step + BALL_TYPES.length) % BALL_TYPES.length;
    return this.currentBall;
  }

  addBalls(id, count = 1) {
    const b = BALL_TYPES.find((x) => x.id === id);
    if (!b) return 0;
    const prev = this.ballCounts[id] ?? 0;
    const next = Math.min(b.maxCount + 12, prev + count);
    this.ballCounts[id] = next;
    if (this.currentBall.id === id) {
      this.ammo[0].mag = Math.min(WEAPONS[0].magSize, Math.max(this.ammo[0].mag, Math.min(WEAPONS[0].magSize, next)));
    }
    return next - prev;
  }

  refillAll() {
    for (let i = 0; i < WEAPONS.length; i++) {
      const w = WEAPONS[i];
      this.ammo[i].mag = this.getEffectiveMag(w);
      this.ammo[i].reserve = this.getEffectiveReserve(w);
    }
    // Keep standard balls generously stocked
    this.ballCounts.standard = Math.max(this.ballCounts.standard, BALL_TYPES[0].startCount);
    this.ammo[0].mag = Math.min(WEAPONS[0].magSize, this.ballCounts[this.currentBall.id] ?? 0);
  }

  startReload(audio = null) {
    if (this.reloading || this.switchTimer > 0) return false;
    const w = this.current;
    const st = this.ammo[this.index];
    if (w.ballLauncher) {
      const avail = this.ballCounts[this.currentBall.id] ?? 0;
      if (avail <= 0 || st.mag >= Math.min(w.magSize, avail)) return false;
    } else {
      const magMax = this.getEffectiveMag(w);
      if (st.mag >= magMax || st.reserve <= 0) return false;
    }
    this.reloading = true;
    this.reloadDuration = w.reloadTime / Math.max(0.7, this.fireRateMult);
    this.reloadTimer = this.reloadDuration;
    audio?.playReload?.();
    return true;
  }

  _finishReload() {
    const w = this.current;
    const st = this.ammo[this.index];
    if (w.ballLauncher) {
      const avail = this.ballCounts[this.currentBall.id] ?? 0;
      st.mag = Math.min(w.magSize, avail);
    } else {
      const magMax = this.getEffectiveMag(w);
      const need = magMax - st.mag;
      const take = Math.min(need, st.reserve);
      st.mag += take;
      st.reserve -= take;
    }
    this.reloading = false;
    this.reloadTimer = 0;
  }

  update(dt, player = null, creatures = null) {
    const safeDt = clamp(dt, 0, 0.05);
    this.fireCooldown = Math.max(0, this.fireCooldown - safeDt);
    this.fireBuffer = Math.max(0, this.fireBuffer - safeDt);
    this.dryFireCd = Math.max(0, this.dryFireCd - safeDt);
    this.quickThrowCooldown = Math.max(0, this.quickThrowCooldown - safeDt);
    this.quickThrowTimer = Math.max(0, this.quickThrowTimer - safeDt);
    this.novaCooldown = Math.max(0, this.novaCooldown - safeDt);
    this.novaAnim = Math.max(0, this.novaAnim - safeDt * 1.8);
    this.muzzleFlash = Math.max(0, this.muzzleFlash - safeDt * 12.0);
    this.recoil = Math.max(0, this.recoil - safeDt * 5.8);

    // Passive ammo safeguard: never permanently soft-lock dry!
    this.regenTimer += safeDt;
    if (this.regenTimer >= 2.2) {
      this.regenTimer = 0;
      const wArc = this.ammo[1];
      if (wArc && wArc.mag === 0 && wArc.reserve < 12) wArc.reserve += 14;
      if (this.getTotalBalls() === 0) this.addBalls('standard', 2);
    }

    // Keep Capture Railgun magazine synced when balls exist
    if (this.index === 0 && !this.reloading) {
      const avail = this.ballCounts[this.currentBall.id] ?? 0;
      if (avail <= 0 && this.getTotalBalls() > 0) this.cycleBall(1);
      const curAvail = this.ballCounts[this.currentBall.id] ?? 0;
      if (this.ammo[0].mag === 0 && curAvail > 0) {
        this.ammo[0].mag = Math.min(WEAPONS[0].magSize, curAvail);
      }
    }

    // Weapon switch midpoint swap
    if (this.switchTimer > 0) {
      const prev = this.switchTimer;
      this.switchTimer = Math.max(0, this.switchTimer - safeDt);
      const mid = this.switchDuration * 0.5;
      if (prev > mid && this.switchTimer <= mid && this.pendingIndex >= 0) {
        this.index = this.pendingIndex;
        this.pendingIndex = -1;
        if (this.current.ballLauncher) {
          this.ammo[0].mag = Math.min(WEAPONS[0].magSize, this.ballCounts[this.currentBall.id] ?? 0);
        }
      }
      if (this.switchTimer === 0 && this.pendingIndex >= 0) {
        this.index = this.pendingIndex;
        this.pendingIndex = -1;
      }
    }

    // Reload timer
    if (this.reloading) {
      this.reloadTimer -= safeDt;
      if (this.reloadTimer <= 0) this._finishReload();
    }

    // Soft lock-on scanner for Capture Railgun HUD reticle
    this.lockTarget = null;
    if (player && creatures && creatures.length) {
      const { origin, dir } = player.getAimRay();
      let bestDist = 42;
      for (const c of creatures) {
        if (c.state === 'dead' || c.state === 'captured' || c.state === 'capturing') continue;
        const center = [c.pos[0], c.pos[1] + (c.species?.scale ?? 1) * 0.95, c.pos[2]];
        const t = raySphere(origin, dir, center, Math.max(1.2, (c.radius ?? 0.9) * 1.6));
        if (t >= 0 && t < bestDist) {
          bestDist = t;
          this.lockTarget = c;
        }
      }
    }
    this.lockStrength = this.lockTarget
      ? Math.min(1, this.lockStrength + safeDt * 6.5)
      : Math.max(0, this.lockStrength - safeDt * 5.0);
  }

  _getMuzzleWorldPos(player, offsetX = 0.28, offsetY = -0.22, offsetZ = 0.72) {
    const { origin, dir, right } = player.getAimRay();
    return [
      origin[0] + right[0] * offsetX + dir[0] * offsetZ,
      origin[1] + offsetY + dir[1] * offsetZ,
      origin[2] + right[2] * offsetX + dir[2] * offsetZ,
    ];
  }

  queueFire() {
    this.fireBuffer = 0.2;
  }

  fire(player, projectiles, creatures, particles, audio, opts = {}) {
    if (!player?.alive) return { fired: false };
    // Never swallow clicks during weapon switch or cooldown — buffer them cleanly!
    if (this.fireCooldown > 0 || this.switchTimer > this.switchDuration * 0.45) {
      this.fireBuffer = Math.max(this.fireBuffer, 0.14);
      return { fired: false, buffered: true };
    }
    if (this.reloading) {
      this.fireBuffer = Math.max(this.fireBuffer, 0.12);
      return { fired: false, reloading: true };
    }

    const w = this.current;
    const st = this.ammo[this.index];
    const { origin, dir } = player.getAimRay();
    const muzzlePos = this._getMuzzleWorldPos(player, player.ads ? 0.06 : 0.28, player.ads ? -0.14 : -0.22, 0.78);
    const time = opts.time ?? performance.now() * 0.001;

    // 1. Capture Railgun (Poké Ball Launcher)
    if (w.ballLauncher) {
      let ball = this.currentBall;
      let avail = this.ballCounts[ball.id] ?? 0;
      if (avail <= 0) {
        const nextBall = this.cycleBall(1);
        avail = this.ballCounts[nextBall.id] ?? 0;
        if (avail <= 0) {
          if (this.dryFireCd <= 0) {
            this.dryFireCd = 0.35;
            audio?.playDryFire?.();
          }
          this.fireBuffer = 0;
          return { fired: false, emptyBall: true, weaponId: w.id };
        }
        // Immediately sync magazine to the newly selected ball tier!
        st.mag = Math.min(w.magSize, avail);
      }
      const chosen = this.currentBall;
      if (st.mag <= 0) {
        st.mag = Math.min(w.magSize, this.ballCounts[chosen.id] ?? 0);
      }

      // Soft aim-assist toward locked creature so moving catches feel crisp
      let launchDir = dir;
      if (this.lockTarget) {
        const target = [
          this.lockTarget.pos[0],
          this.lockTarget.pos[1] + (this.lockTarget.species?.scale ?? 1) * 0.9,
          this.lockTarget.pos[2],
        ];
        const dist = v3Dist(origin, target);
        // Compensate gently for gravity arc
        target[1] += clamp(dist * 0.045, 0.1, 1.8);
        launchDir = v3Norm(v3Sub(target, origin));
      }

      this.ballCounts[chosen.id] = Math.max(0, (this.ballCounts[chosen.id] ?? 1) - 1);
      st.mag = Math.max(0, Math.min(st.mag - 1, this.ballCounts[chosen.id]));

      projectiles?.spawnPokeBall?.(muzzlePos, launchDir, w.speed, chosen);
      particles?.ring?.(muzzlePos[0], muzzlePos[1], muzzlePos[2], chosen.glow, 0.12, 0.95, 0.18);
      particles?.burst?.(muzzlePos[0], muzzlePos[1], muzzlePos[2], 8, chosen.glow, 5.2, 0.12, 0.22, 0, 2);

      this.fireCooldown = w.fireRate / this.fireRateMult;
      this.fireBuffer = 0;
      this.muzzleFlash = 1.0;
      this.recoil = 1.0;
      this.shotCounter++;
      player.addRecoil(w.recoilPitch, (Math.random() - 0.5) * w.recoilYaw * 2, w.recoilKick);
      player.addShake(0.11);
      audio?.playWeaponFire?.(w.id);

      if ((this.ballCounts[chosen.id] ?? 0) <= 0) {
        const nxt = this.cycleBall(1);
        st.mag = Math.min(w.magSize, this.ballCounts[nxt.id] ?? 0);
      } else if (st.mag <= 0) {
        this.startReload(audio);
      }

      return {
        fired: true,
        weaponId: w.id,
        ballThrown: true,
        ballType: chosen,
        muzzlePos,
        shotId: this.shotCounter,
      };
    }

    // 2. Elemental Weapons ammo check
    if (st.mag <= 0) {
      if (st.reserve > 0) {
        this.startReload(audio);
        this.fireBuffer = 0.15;
        return { fired: false, reloading: true, weaponId: w.id };
      }
      if (this.dryFireCd <= 0) {
        this.dryFireCd = 0.35;
        audio?.playDryFire?.();
      }
      this.fireBuffer = 0;
      return { fired: false, outOfAmmo: true, weaponId: w.id };
    }

    st.mag--;
    this.fireCooldown = w.fireRate / this.fireRateMult;
    this.fireBuffer = 0;
    this.muzzleFlash = 1.0;
    this.recoil = 1.0;
    this.shotCounter++;

    const adsMult = player.ads ? 0.65 : 1.0;
    player.addRecoil(w.recoilPitch * adsMult, (Math.random() - 0.5) * w.recoilYaw * 2 * adsMult, w.recoilKick * adsMult);
    player.addShake(w.id === 'pyro_flare' ? 0.22 : (w.id === 'hydro_cryo' ? 0.08 : 0.05));
    audio?.playWeaponFire?.(w.id);

    const baseDmg = w.damage * this.damageMult;
    const telemetry = {
      fired: true,
      weaponId: w.id,
      type: w.type,
      hit: false,
      crit: false,
      eff: 1.0,
      damage: 0,
      chainHits: 0,
      muzzlePos,
      hitPos: null,
      shotId: this.shotCounter,
    };

    if (w.hitscan) {
      // Arc-Volt Disruptor — crisp hitscan ray + chain lightning!
      let bestCreature = null;
      let bestZone = null;
      let bestT = w.range;

      if (creatures) {
        for (const c of creatures) {
          if (c.state === 'dead' || c.state === 'captured' || c.state === 'capturing') continue;
          const zones = getCreatureHitZones(c);
          for (const z of zones) {
            const t = raySphere(origin, dir, z.center, z.radius + 0.28);
            if (t >= 0 && t < bestT) {
              bestT = t;
              bestCreature = c;
              bestZone = z;
            }
          }
        }
      }

      const endPos = [
        origin[0] + dir[0] * bestT,
        origin[1] + dir[1] * bestT,
        origin[2] + dir[2] * bestT,
      ];
      telemetry.hitPos = endPos;

      // Primary electric beam + bright core
      particles?.beam?.(muzzlePos[0], muzzlePos[1], muzzlePos[2], endPos[0], endPos[1], endPos[2], [0.42, 0.94, 1.0], 14, 0.13, 0.18, 0.11);
      particles?.beam?.(muzzlePos[0], muzzlePos[1], muzzlePos[2], endPos[0], endPos[1], endPos[2], [1.0, 0.96, 0.45], 10, 0.08, 0.24, 0.09);
      particles?.burst?.(muzzlePos[0], muzzlePos[1], muzzlePos[2], 5, w.color, 4.5, 0.09, 0.14, 0, 2);

      if (bestCreature && bestZone) {
        const res = applyDamageToCreature(bestCreature, baseDmg * this.critMult, bestZone.part, w.type, { particles, audio, time });
        telemetry.hit = true;
        telemetry.crit = Boolean(res?.crit);
        telemetry.eff = res?.eff ?? 1.0;
        telemetry.damage += res?.actualDamage ?? res?.damage ?? baseDmg;
        opts.onHit?.(bestCreature, res, endPos, bestZone.part);

        player.addEnergy(res?.crit ? 7.5 : 4.2);
        player.triggerHitFlash(res?.crit ? 0.85 : 0.48);
        particles?.burst?.(endPos[0], endPos[1], endPos[2], 12, [0.45, 0.95, 1.0], 7.0, 0.18, 0.28, 4, 2);

        // Chain-lightning arcs to nearby creatures!
        const hitSet = new Set([bestCreature]);
        let prevCenter = endPos;
        for (let ch = 0; ch < (w.chainTargets ?? 0); ch++) {
          let nextC = null;
          let nextDist = w.chainRadius ?? 11;
          for (const other of creatures) {
            if (hitSet.has(other) || other.state === 'dead' || other.state === 'captured' || other.state === 'capturing') continue;
            const oc = [other.pos[0], other.pos[1] + (other.species?.scale ?? 1) * 0.9, other.pos[2]];
            const d = v3Dist(prevCenter, oc);
            if (d < nextDist) {
              nextDist = d;
              nextC = other;
            }
          }
          if (!nextC) break;
          hitSet.add(nextC);
          const nc = [nextC.pos[0], nextC.pos[1] + (nextC.species?.scale ?? 1) * 0.9, nextC.pos[2]];
          particles?.beam?.(prevCenter[0], prevCenter[1], prevCenter[2], nc[0], nc[1], nc[2], [0.95, 0.92, 0.35], 10, 0.14, 0.35, 0.15);
          const cRes = applyDamageToCreature(nextC, baseDmg * 0.52, 'body', w.type, { particles, audio, time });
          telemetry.chainHits++;
          telemetry.damage += cRes?.actualDamage ?? cRes?.damage ?? baseDmg * 0.52;
          opts.onHit?.(nextC, cRes, nc, 'body');
          player.addEnergy(2.2);
          prevCenter = nc;
        }
      }
    } else {
      // Projectile weapons: Cryo-Hydro Lance & Pyro-Flare Cannon
      projectiles?.spawnPlayerBolt?.(muzzlePos, dir, w.speed, {
        damage: baseDmg,
        type: w.type,
        radius: w.radius,
        splash: w.splash ?? 0,
        gravity: w.gravity ?? 0,
        color: w.color,
        weaponId: w.id,
        critBonus: this.critMult,
      });
      particles?.burst?.(
        muzzlePos[0], muzzlePos[1], muzzlePos[2],
        w.id === 'pyro_flare' ? 14 : 8,
        w.color,
        w.id === 'pyro_flare' ? 6.5 : 4.2,
        w.id === 'pyro_flare' ? 0.22 : 0.14,
        0.24,
        w.id === 'pyro_flare' ? -1.5 : 1.0,
        w.id === 'pyro_flare' ? 2 : 0
      );
      if (w.id === 'pyro_flare') {
        particles?.ring?.(muzzlePos[0], muzzlePos[1], muzzlePos[2], [1.0, 0.55, 0.18], 0.15, 1.35, 0.22);
      }
    }

    if (st.mag <= 0 && st.reserve > 0) this.startReload(audio);
    return telemetry;
  }

  // Quick-throw Poké Ball from left armored hand (G / F key)
  throwQuickBall(player, projectiles, particles, audio) {
    if (!player?.alive || this.quickThrowCooldown > 0) return { fired: false };
    let ball = this.currentBall;
    if ((this.ballCounts[ball.id] ?? 0) <= 0) {
      ball = this.cycleBall(1);
      if ((this.ballCounts[ball.id] ?? 0) <= 0) {
        return { fired: false, emptyBall: true };
      }
    }

    const { origin, dir } = player.getAimRay();
    const handPos = this._getMuzzleWorldPos(player, -0.32, -0.18, 0.62);
    let throwDir = dir;
    if (this.lockTarget) {
      const target = [
        this.lockTarget.pos[0],
        this.lockTarget.pos[1] + (this.lockTarget.species?.scale ?? 1) * 0.9,
        this.lockTarget.pos[2],
      ];
      const dist = v3Dist(origin, target);
      target[1] += clamp(dist * 0.048, 0.1, 1.9);
      throwDir = v3Norm(v3Sub(target, origin));
    }

    this.ballCounts[ball.id] = Math.max(0, (this.ballCounts[ball.id] ?? 1) - 1);
    if (this.current.ballLauncher) {
      this.ammo[0].mag = Math.min(this.ammo[0].mag, this.ballCounts[ball.id]);
    }

    this.quickThrowTimer = this.quickThrowDuration;
    this.quickThrowCooldown = 0.58;
    projectiles?.spawnPokeBall?.(handPos, throwDir, 31, ball);
    particles?.ring?.(handPos[0], handPos[1], handPos[2], ball.glow, 0.1, 0.72, 0.16);
    audio?.playWeaponFire?.('capture_launcher');

    if ((this.ballCounts[ball.id] ?? 0) <= 0) this.cycleBall(1);
    return { fired: true, ballThrown: true, ballType: ball };
  }

  // Q Key Ultimate: Aether Nova radial shockwave — damages, pushes back, and DAZES nearby creatures!
  useNova(player, creatures, particles, audio, opts = {}) {
    if (!player?.alive || player.energy < player.maxEnergy || this.novaCooldown > 0) {
      return { used: false };
    }
    const time = opts.time ?? performance.now() * 0.001;
    player.energy = 0;
    this.novaCooldown = 1.2;
    this.novaAnim = 1.0;

    player.triggerNovaFlare(1.0);
    player.triggerCaptureFlash(0.65);
    player.triggerHitStop(0.055);
    player.addShake(0.68);
    audio?.playNova?.();

    const origin = [player.pos[0], player.pos[1] + 1.15, player.pos[2]];
    const radius = 22.0;

    // Dramatic layered golden/cyan shockwave rings & radial energy bursts
    particles?.ring?.(origin[0], origin[1], origin[2], [0.35, 0.95, 1.0], 0.8, 18.0, 0.52);
    particles?.ring?.(origin[0], origin[1] + 0.15, origin[2], [1.0, 0.84, 0.25], 0.6, 14.5, 0.44);
    particles?.burst?.(origin[0], origin[1], origin[2], 38, [1.0, 0.86, 0.3], 16.0, 0.34, 0.65, 1.5, 2);
    particles?.burst?.(origin[0], origin[1], origin[2], 26, [0.32, 0.94, 1.0], 13.0, 0.28, 0.55, 0, 0);

    let affected = 0;
    const novaDmg = 68 * this.damageMult;
    if (creatures) {
      for (const c of creatures) {
        if (c.state === 'dead' || c.state === 'captured' || c.state === 'capturing') continue;
        const cPos = [c.pos[0], c.pos[1] + (c.species?.scale ?? 1) * 0.9, c.pos[2]];
        const dist = v3Dist(origin, cPos);
        if (dist > radius) continue;

        const falloff = clamp(1 - (dist / radius) * 0.55, 0.45, 1.0);
        const res = applyDamageToCreature(c, novaDmg * falloff, 'body', TYPES.ELECTRIC, { particles, audio, time });
        opts.onHit?.(c, res, cPos, 'body');

        // Knockback + DAZE for huge capture combos!
        const away = v3Norm(v3Sub(cPos, origin));
        const push = (c.species?.tier === 'legendary' || c.species?.tier === 'boss') ? 7.5 : 15.0;
        if (c.vel) {
          c.vel[0] += away[0] * push;
          c.vel[2] += away[2] * push;
        } else {
          c.pos[0] += away[0] * push * 0.14;
          c.pos[2] += away[2] * push * 0.14;
        }
        c.state = 'dazed';
        c.dazeTimer = Math.max(c.dazeTimer ?? 0, 4.4);
        c.hitFlash = 1.0;

        particles?.beam?.(origin[0], origin[1], origin[2], cPos[0], cPos[1], cPos[2], [1.0, 0.88, 0.32], 12, 0.18, 0.28, 0.24);
        affected++;
      }
    }

    return { used: true, affected, radius };
  }
}
