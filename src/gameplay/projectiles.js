// Projectile, Poké Ball Capture Physics & Visual Rendering System
// Handles:
//  - Poké Balls (arc, bounce, capture vortex tether, 3-shake suspense sequence, catch or breakout!)
//  - Player elemental bolts (Arc-Volt, Hydro-Cryo, Pyro-Flare splash!)
//  - Enemy projectiles (fireballs, lightning spheres, shadow orbs, hydro jets, spore bombs, psychic waves)

import { m4TRS, clamp, segmentSphere, v3Dist, v3Sub, v3Norm } from '../core/math.js';
import { MAT } from '../engine/textures.js';
import { TYPE_COLORS, TYPES } from '../creatures/species.js';
import { applyDamageToCreature, getCreatureHitZones } from '../creatures/creatureAI.js';

export class ProjectileManager {
  constructor() {
    this.list = [];
    this.captures = []; // active shaking capture balls holding a creature!
  }

  clear() {
    this.list.length = 0;
    this.captures.length = 0;
  }

  spawnPlayerBolt(pos, dir, speed, opts) {
    this.list.push({
      kind: 'player_bolt',
      pos: [...pos],
      prev: [...pos],
      vel: [dir[0] * speed, dir[1] * speed, dir[2] * speed],
      radius: opts.radius ?? 0.24,
      damage: opts.damage ?? 28,
      type: opts.type ?? TYPES.ELECTRIC,
      splash: opts.splash ?? 0,
      gravity: opts.gravity ?? 0,
      life: 0,
      maxLife: opts.maxLife ?? 2.4,
      color: opts.color ?? TYPE_COLORS[opts.type ?? TYPES.ELECTRIC] ?? [0.4, 0.9, 1],
      weaponId: opts.weaponId,
      critBonus: opts.critBonus ?? 1.0,
    });
  }

  spawnPokeBall(pos, dir, speed, ballType) {
    this.list.push({
      kind: 'pokeball',
      pos: [...pos],
      prev: [...pos],
      vel: [dir[0] * speed, dir[1] * speed + 3.2, dir[2] * speed],
      radius: 0.28,
      ballType,
      spin: 0,
      bounces: 0,
      life: 0,
      maxLife: 4.5,
    });
  }

  spawnEnemyProjectile(pos, dir, speed, opts) {
    this.list.push({
      kind: 'enemy_proj',
      pos: [...pos],
      prev: [...pos],
      vel: [dir[0] * speed, dir[1] * speed, dir[2] * speed],
      radius: opts.radius ?? 0.34,
      damage: opts.damage ?? 12,
      type: opts.type ?? TYPES.FIRE,
      gravity: opts.gravity ?? 0,
      homing: opts.homing ?? 0,
      life: 0,
      maxLife: opts.maxLife ?? 4.2,
      color: opts.color ?? TYPE_COLORS[opts.type ?? TYPES.FIRE] ?? [1, 0.4, 0.1],
      sourceId: opts.sourceId,
    });
  }

  update(dt, ctx) {
    const { world, creatures, player, particles, audio, onHit, onCaptureSuccess, onCaptureFail, onPlayerHit } = ctx;

    // Update flying projectiles
    let write = 0;
    for (let i = 0; i < this.list.length; i++) {
      const p = this.list[i];
      p.life += dt;
      if (p.life >= p.maxLife) continue;

      p.prev[0] = p.pos[0]; p.prev[1] = p.pos[1]; p.prev[2] = p.pos[2];

      // Subtle homing for psychic legendary orbs
      if (p.kind === 'enemy_proj' && p.homing > 0) {
        const target = [player.pos[0], player.pos[1] + 1.25, player.pos[2]];
        const to = v3Norm(v3Sub(target, p.pos));
        const spd = Math.hypot(p.vel[0], p.vel[1], p.vel[2]);
        p.vel[0] = p.vel[0] * (1 - p.homing * dt) + to[0] * spd * p.homing * dt;
        p.vel[1] = p.vel[1] * (1 - p.homing * dt) + to[1] * spd * p.homing * dt;
        p.vel[2] = p.vel[2] * (1 - p.homing * dt) + to[2] * spd * p.homing * dt;
      }

      p.vel[1] -= p.gravity * dt;
      p.pos[0] += p.vel[0] * dt;
      p.pos[1] += p.vel[1] * dt;
      p.pos[2] += p.vel[2] * dt;

      const groundY = world.getGroundHeight(p.pos[0], p.pos[2]);

      if (p.kind === 'pokeball') {
        p.spin += dt * 16;
        // Trail sparkle
        if (Math.random() < 0.7) {
          particles.spawn({
            x: p.pos[0], y: p.pos[1], z: p.pos[2],
            life: 0.24, size: 0.14, sizeEnd: 0.02,
            r: p.ballType.glow[0], g: p.ballType.glow[1], b: p.ballType.glow[2], a: 0.85,
            shape: 0, drag: 0.96,
          });
        }
        // Check creature impact for capture!
        let capturedTarget = null;
        for (const c of creatures) {
          if (c.state === 'dead' || c.state === 'captured' || c.state === 'capturing') continue;
          const center = [c.pos[0], c.pos[1] + c.species.scale * 0.95, c.pos[2]];
          if (segmentSphere(p.prev, p.pos, center, Math.max(0.85, c.radius * 1.25)) >= 0) {
            capturedTarget = c;
            break;
          }
        }
        if (capturedTarget) {
          this._startCapture(p, capturedTarget, particles, audio);
          continue;
        }
        // Ground bounce
        if (p.pos[1] < groundY + p.radius) {
          p.pos[1] = groundY + p.radius;
          p.vel[1] = Math.abs(p.vel[1]) * 0.48;
          p.vel[0] *= 0.72; p.vel[2] *= 0.72;
          p.bounces++;
          audio.playBallBounce(p.pos);
          if (p.bounces >= 3) continue;
        }
      } else if (p.kind === 'player_bolt') {
        // Trail particles
        particles.spawn({
          x: p.pos[0], y: p.pos[1], z: p.pos[2],
          life: 0.18, size: p.radius * 1.25, sizeEnd: 0.03,
          r: p.color[0] * 1.4, g: p.color[1] * 1.4, b: p.color[2] * 1.4, a: 0.95,
          shape: 0, drag: 0.98,
        });
        let hit = false;
        for (const c of creatures) {
          if (c.state === 'dead' || c.state === 'captured' || c.state === 'capturing') continue;
          const zones = getCreatureHitZones(c);
          let bestZone = null;
          for (const z of zones) {
            if (segmentSphere(p.prev, p.pos, z.center, z.radius + p.radius) >= 0) {
              if (!bestZone || z.mult > bestZone.mult) bestZone = z;
            }
          }
          if (bestZone) {
            const res = applyDamageToCreature(c, p.damage * p.critBonus, bestZone.part, p.type, { particles, audio, time: ctx.time });
            onHit?.(c, res, p.pos, bestZone.part);
            particles.burst(p.pos[0], p.pos[1], p.pos[2], 12, p.color, 6.5, 0.24, 0.35, 5, 2);
            if (p.splash > 0) {
              particles.ring(p.pos[0], p.pos[1], p.pos[2], p.color, 0.4, p.splash * 1.15, 0.34);
              for (const other of creatures) {
                if (other === c || other.state === 'dead' || other.state === 'captured') continue;
                const d = v3Dist(p.pos, [other.pos[0], other.pos[1] + 0.9, other.pos[2]]);
                if (d < p.splash) {
                  const sRes = applyDamageToCreature(other, p.damage * 0.55, 'body', p.type, { particles, audio, time: ctx.time });
                  onHit?.(other, sRes, other.pos, 'body');
                }
              }
            }
            hit = true;
            break;
          }
        }
        if (hit || p.pos[1] < groundY + 0.1) {
          if (!hit && p.splash > 0) {
            particles.burst(p.pos[0], groundY + 0.2, p.pos[2], 14, p.color, 7, 0.28, 0.42, 6, 2);
            particles.ring(p.pos[0], groundY + 0.25, p.pos[2], p.color, 0.5, p.splash * 1.1, 0.36);
          }
          continue;
        }
      } else if (p.kind === 'enemy_proj') {
        if (Math.random() < 0.8) {
          particles.spawn({
            x: p.pos[0], y: p.pos[1], z: p.pos[2],
            life: 0.22, size: p.radius * 1.4, sizeEnd: 0.04,
            r: p.color[0] * 1.5, g: p.color[1] * 1.5, b: p.color[2] * 1.5, a: 0.9,
            shape: 0, drag: 0.96,
          });
        }
        // Hit player?
        const pCenter = [player.pos[0], player.pos[1] + 1.15, player.pos[2]];
        if (segmentSphere(p.prev, p.pos, pCenter, p.radius + 0.58) >= 0) {
          const knock = v3Norm(v3Sub(player.pos, p.pos));
          onPlayerHit?.(p.damage, knock, p.color);
          particles.burst(p.pos[0], p.pos[1], p.pos[2], 10, p.color, 5.5, 0.25, 0.32, 4, 2);
          continue;
        }
        if (p.pos[1] < groundY + 0.1) {
          particles.burst(p.pos[0], groundY + 0.2, p.pos[2], 8, p.color, 5, 0.2, 0.28, 5, 2);
          continue;
        }
      }

      this.list[write++] = p;
    }
    this.list.length = write;

    // Update active shaking Poké Ball captures!
    let cWrite = 0;
    for (let i = 0; i < this.captures.length; i++) {
      const cap = this.captures[i];
      cap.timer += dt;
      const c = cap.creature;
      const groundY = world.getGroundHeight(cap.pos[0], cap.pos[2]) + 0.28;

      if (cap.phase === 'suction') {
        c.state = 'capturing';
        c.captureProgress = clamp(cap.timer / 0.55, 0, 1);
        // Hover ball above creature
        cap.pos[1] += (groundY + 1.6 - cap.pos[1]) * Math.min(1, dt * 8);
        if (Math.random() < 0.85) {
          particles.beam(
            cap.pos[0], cap.pos[1], cap.pos[2],
            c.pos[0], c.pos[1] + c.species.scale * 0.9, c.pos[2],
            [1.0, 0.35, 0.45], 6, 0.12, 0.15, 0.08
          );
        }
        if (cap.timer >= 0.55) {
          cap.phase = 'shake';
          cap.timer = 0;
          cap.shakesDone = 0;
          particles.ring(cap.pos[0], cap.pos[1], cap.pos[2], cap.ballType.glow, 0.3, 2.8, 0.4);
        }
      } else if (cap.phase === 'shake') {
        // Drop ball cleanly to ground
        cap.pos[1] += (groundY - cap.pos[1]) * Math.min(1, dt * 10);
        const shakePeriod = 0.52;
        const idx = Math.floor(cap.timer / shakePeriod);
        const frac = (cap.timer % shakePeriod) / shakePeriod;
        cap.wiggle = Math.sin(frac * Math.PI * 2) * (1 - frac * 0.4) * 0.55;

        if (idx > cap.shakesDone) {
          cap.shakesDone = idx;
          if (idx <= 3) {
            if (Math.random() <= cap.shakeChance) {
              audio.playCaptureWiggle(cap.pos, idx);
              particles.burst(cap.pos[0], cap.pos[1] + 0.25, cap.pos[2], 6, cap.ballType.glow, 3.2, 0.14, 0.25, 2, 0);
            } else {
              // Broke free!
              c.state = 'approach';
              c.captureProgress = 0;
              c.hitFlash = 0.8;
              particles.burst(cap.pos[0], cap.pos[1] + 0.3, cap.pos[2], 22, [1, 0.55, 0.35], 7.5, 0.28, 0.45, 5, 2);
              particles.ring(cap.pos[0], cap.pos[1] + 0.3, cap.pos[2], [1, 0.4, 0.25], 0.4, 4.0, 0.35);
              audio.playCaptureBreak(cap.pos);
              onCaptureFail?.(c);
              continue;
            }
          }
          if (idx >= 3) {
            // CAUGHT!!
            c.state = 'captured';
            c.captureProgress = 1;
            particles.burst(cap.pos[0], cap.pos[1] + 0.3, cap.pos[2], 32, [1.0, 0.9, 0.3], 8.5, 0.26, 0.65, 3, 2);
            particles.ring(cap.pos[0], cap.pos[1] + 0.3, cap.pos[2], [0.35, 1.0, 0.85], 0.4, 5.2, 0.55);
            audio.playCaptureSuccess(c.shiny);
            onCaptureSuccess?.(c, cap.ballType);
            continue;
          }
        }
      }

      this.captures[cWrite++] = cap;
    }
    this.captures.length = cWrite;
  }

  _startCapture(ballProj, creature, particles, audio) {
    // Authentic catch formula: low HP + dazed/frozen/shocked + ball tier = huge catch odds!
    const hpRatio = clamp(creature.hp / Math.max(1, creature.maxHp), 0, 1);
    const statusBonus = creature.state === 'dazed' ? 0.35 : (creature.status?.freeze > 0 ? 0.22 : (creature.status?.shock > 0 ? 0.14 : 0));
    const bossPenalty = creature.species.tier === 'legendary' ? 0.42 : (creature.species.tier === 'boss' ? 0.62 : 1.0);
    let catchProb = (creature.species.catchBase * (1.28 - hpRatio * 0.88) + statusBonus) * ballProj.ballType.mult * bossPenalty;
    if (ballProj.ballType.id === 'master') catchProb = 0.99;
    catchProb = clamp(catchProb, 0.08, 0.99);
    // Per-shake probability so P^3 = catchProb
    const shakeChance = Math.cbrt(catchProb);

    particles.burst(ballProj.pos[0], ballProj.pos[1], ballProj.pos[2], 18, [1, 0.35, 0.45], 6.5, 0.25, 0.42, 3, 0);
    particles.ring(ballProj.pos[0], ballProj.pos[1], ballProj.pos[2], ballProj.ballType.glow, 0.3, 3.6, 0.4);
    audio.playBallBounce(ballProj.pos);

    creature.state = 'capturing';
    creature.captureProgress = 0.02;
    this.captures.push({
      pos: [creature.pos[0], Math.max(ballProj.pos[1], creature.pos[1] + 1.2), creature.pos[2]],
      ballType: ballProj.ballType,
      creature,
      timer: 0,
      phase: 'suction',
      shakesDone: 0,
      wiggle: 0,
      shakeChance,
    });
  }

  render(renderer, time) {
    for (const p of this.list) {
      if (p.kind === 'pokeball') {
        this._drawBall(renderer, p.pos, 0.42, p.spin, 0, p.ballType, false);
        renderer.addLight(p.pos[0], p.pos[1], p.pos[2], 5, p.ballType.glow[0], p.ballType.glow[1], p.ballType.glow[2], 1.2);
      } else {
        const s = p.radius * 1.9;
        const m = m4TRS(p.pos, time * 8, time * 6, 0, [s, s, s]);
        renderer.draw('sphereLow', m, [p.color[0], p.color[1], p.color[2], 1], [MAT.SMOOTH_COAT, 0.15, 0, 1], [p.color[0] * 3.4, p.color[1] * 3.4, p.color[2] * 3.4, 0], [0, 0, 0, 1]);
        renderer.addLight(p.pos[0], p.pos[1], p.pos[2], p.kind === 'enemy_proj' ? 7 : 6, p.color[0], p.color[1], p.color[2], 1.6);
      }
    }

    for (const cap of this.captures) {
      this._drawBall(renderer, cap.pos, 0.56, 0, cap.wiggle, cap.ballType, cap.phase === 'shake');
      renderer.addLight(cap.pos[0], cap.pos[1] + 0.2, cap.pos[2], 8, cap.ballType.glow[0], cap.ballType.glow[1], cap.ballType.glow[2], 2.2);
    }
  }

  _drawBall(renderer, pos, size, pitch, roll, ballType, glowing) {
    // Upper colored dome + lower white dome + dark center band + glowing button!
    const mBody = m4TRS(pos, pitch, 0, roll, [size, size, size]);
    renderer.draw('sphereLow', mBody, [...ballType.top, 1], [MAT.SMOOTH_COAT, 0.14, 0.35, 1], glowing ? [ballType.glow[0] * 0.8, ballType.glow[1] * 0.8, ballType.glow[2] * 0.8, 1] : [0, 0, 0, 1], [0, 0, 0, 0.7]);
    const mBand = m4TRS(pos, pitch, 0, roll, [size * 1.03, size * 0.18, size * 1.03]);
    renderer.draw('cylinder', mBand, [0.06, 0.07, 0.09, 1], [MAT.CARBON_TECH, 0.28, 0.8, 1], [0, 0, 0, 0], [0, 0, 0, 0.4]);
    const mBot = m4TRS([pos[0], pos[1] - size * 0.16, pos[2]], pitch, 0, roll, [size * 0.94, size * 0.68, size * 0.94]);
    renderer.draw('sphereLow', mBot, [0.95, 0.95, 0.96, 1], [MAT.SMOOTH_COAT, 0.16, 0.1, 1], [0, 0, 0, 1], [0, 0, 0, 0.3]);
    const btnPos = [pos[0], pos[1], pos[2] + size * 0.46];
    const mBtn = m4TRS(btnPos, pitch, 0, roll, [size * 0.28, size * 0.28, size * 0.18]);
    renderer.draw('sphereLow', mBtn, [1, 1, 1, 1], [MAT.SMOOTH_COAT, 0.1, 0.2, 1], glowing ? [ballType.glow[0] * 3.5, ballType.glow[1] * 3.5, ballType.glow[2] * 3.5, 0] : [0.8, 0.9, 1, 0], [0, 0, 0, 0]);
  }
}
