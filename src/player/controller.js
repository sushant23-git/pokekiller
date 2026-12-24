// First-Person Bodycam Controller for AETHER BREACH
// Responsive movement (WASD, Shift sprint, Space jump w/ coyote time + jump buffer, Ctrl/C dash-slide),
// right-click ADS, circle collision sliding, ground height tracking, and procedural bodycam motion.

import {
  DEG2RAD,
  clamp,
  damp,
  forwardFromYawPitch,
  lerp,
  m4Create,
  m4LookAt,
  m4Perspective,
  rightFromYaw,
  v3Add,
  v3Norm,
} from '../core/math.js';

const MAX_PITCH = 82 * DEG2RAD;
const MIN_PITCH = -82 * DEG2RAD;

export class PlayerController {
  constructor(spawnPos = [0, 0, 12], yaw = 0) {
    this.radius = 0.55;
    this.eyeHeight = 1.72;
    this.crouchEyeHeight = 1.12;
    this.slideEyeHeight = 0.96;

    this.baseFovDeg = 78;
    this.adsFovDeg = 54;
    this.sprintFovBoost = 7;
    this.dashFovBoost = 15;

    this.walkSpeed = 8.4;
    this.sprintSpeed = 12.8;
    this.adsSpeed = 5.4;
    this.crouchSpeed = 4.6;
    this.dashSpeed = 23.0;
    this.jumpSpeed = 8.6;
    this.gravity = 22.5;

    this.maxHp = 120;
    this.maxShield = 60;
    this.maxStamina = 100;
    this.maxEnergy = 100;
    this.shieldRegenRate = 12;

    this.reset(spawnPos, yaw);
  }

  reset(spawnPos = [0, 0, 12], yaw = 0) {
    this.pos = [spawnPos[0], spawnPos[1], spawnPos[2]];
    this.vel = [0, 0, 0];
    this.yaw = yaw;
    this.pitch = 0;

    this.hp = this.maxHp;
    this.shield = this.maxShield;
    this.shieldRegenDelay = 0;
    this.stamina = this.maxStamina;
    this.energy = 40; // Partial start charge so Aether Nova is immediately readable on HUD

    this.grounded = true;
    this.prevGrounded = true;
    this.sprinting = false;
    this.crouching = false;
    this.dashing = false;
    this.sliding = false;
    this.ads = false;
    this.alive = true;

    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.dashDir = [0, 0, -1];

    // Bodycam motion & juice
    this.currentEyeHeight = this.eyeHeight;
    this.currentFovDeg = this.baseFovDeg;
    this.bobPhase = 0;
    this.bobAmount = 0;
    this.stepAccum = 0;
    this.landDip = 0;
    this.landDipVel = 0;
    this.roll = 0;
    this.moveSpeed = 0;
    this.strafeInput = 0;
    this.forwardInput = 0;

    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.recoilKick = 0;
    this.shake = 0;
    this.damageFlash = 0;
    this.hitFlash = 0;
    this.captureFlash = 0;
    this.novaFlare = 0;
    this.hitStop = 0;
    this.time = 0;

    this._view = m4Create();
    this._proj = m4Create();
    this._camPos = [0, 0, 0];
    this._target = [0, 0, 0];
  }

  onMouseMove(dx, dy, sensitivity = 0.0022) {
    if (!this.alive) return;
    const sens = this.ads ? sensitivity * 0.62 : sensitivity;
    this.yaw -= dx * sens;
    this.pitch = clamp(this.pitch - dy * sens, MIN_PITCH, MAX_PITCH);
  }

  requestJump() {
    this.jumpBufferTimer = 0.14;
  }

  requestDash(moveDirXZ = null) {
    if (!this.alive || this.dashCooldown > 0 || this.stamina < 24) return false;
    let dx = 0, dz = 0;
    if (moveDirXZ && Math.hypot(moveDirXZ[0], moveDirXZ[1]) > 0.05) {
      dx = moveDirXZ[0];
      dz = moveDirXZ[1];
    } else {
      const fwd = forwardFromYawPitch(this.yaw, 0);
      const rgt = rightFromYaw(this.yaw);
      dx = fwd[0] * this.forwardInput + rgt[0] * this.strafeInput;
      dz = fwd[2] * this.forwardInput + rgt[2] * this.strafeInput;
      if (Math.hypot(dx, dz) < 0.05) {
        dx = fwd[0];
        dz = fwd[2];
      }
    }
    const len = Math.hypot(dx, dz) || 1;
    this.dashDir[0] = dx / len;
    this.dashDir[1] = 0;
    this.dashDir[2] = dz / len;

    this.dashTimer = 0.24;
    this.dashCooldown = 0.72;
    this.dashing = true;
    this.sliding = this.grounded;
    this.stamina = Math.max(0, this.stamina - 24);
    this.vel[0] = this.dashDir[0] * this.dashSpeed;
    this.vel[2] = this.dashDir[2] * this.dashSpeed;
    if (!this.grounded) this.vel[1] = Math.max(this.vel[1], 1.2);
    this.addShake(0.14);
    return true;
  }

  addRecoil(pitchKick, yawKick = 0, pushback = 0.05) {
    this.recoilPitch = clamp(this.recoilPitch + pitchKick, 0, 0.22);
    this.recoilYaw = clamp(this.recoilYaw + yawKick, -0.1, 0.1);
    this.recoilKick = clamp(this.recoilKick + pushback, 0, 0.22);
  }

  addShake(amount) {
    this.shake = clamp(this.shake + amount, 0, 1.4);
  }

  addEnergy(amount) {
    this.energy = clamp(this.energy + amount, 0, this.maxEnergy);
  }

  triggerHitStop(duration = 0.04) {
    this.hitStop = Math.max(this.hitStop, duration);
  }

  triggerHitFlash(strength = 0.55) {
    this.hitFlash = clamp(Math.max(this.hitFlash, strength), 0, 1);
  }

  triggerCaptureFlash(strength = 0.9) {
    this.captureFlash = clamp(Math.max(this.captureFlash, strength), 0, 1);
  }

  triggerNovaFlare(strength = 1.0) {
    this.novaFlare = clamp(Math.max(this.novaFlare, strength), 0, 1);
  }

  takeDamage(dmg, knockDir = null) {
    if (!this.alive || dmg <= 0) return 0;
    // Brief dash invulnerability mitigation makes tactical sliding feel rewarding
    const mult = this.dashing ? 0.35 : 1.0;
    const actual = dmg * mult;

    let rem = actual;
    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, rem);
      this.shield -= absorbed;
      rem -= absorbed;
    }
    if (rem > 0) {
      this.hp = Math.max(0, this.hp - rem);
    }

    this.shieldRegenDelay = 3.2;
    this.damageFlash = clamp(this.damageFlash + 0.35 + actual / 45, 0, 1.0);
    this.addShake(clamp(0.28 + actual / 65, 0.25, 0.95));

    if (knockDir) {
      const kn = v3Norm([knockDir[0] || 0, 0, knockDir[2] || 0]);
      const push = clamp(4.5 + actual * 0.16, 4.0, 12.0);
      this.vel[0] += kn[0] * push;
      this.vel[2] += kn[2] * push;
      if (this.grounded && actual >= 16) this.vel[1] = Math.max(this.vel[1], 2.8);
    }

    if (this.hp <= 0) this.alive = false;
    return actual;
  }

  update(dt, input = {}, world = null, audio = null) {
    const safeDt = clamp(dt, 0, 0.05);
    this.time += safeDt;

    // Hit-stop freezes brief impact beat while letting flashes decay slightly
    if (this.hitStop > 0) {
      this.hitStop = Math.max(0, this.hitStop - safeDt);
      this.shake = Math.max(0, this.shake - safeDt * 1.4);
      return { stepped: false, landed: false, dashed: false };
    }

    // Cooldowns & timers
    this.coyoteTimer = Math.max(0, this.coyoteTimer - safeDt);
    this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - safeDt);
    this.dashCooldown = Math.max(0, this.dashCooldown - safeDt);
    this.damageFlash = Math.max(0, this.damageFlash - safeDt * 2.2);
    this.hitFlash = Math.max(0, this.hitFlash - safeDt * 3.8);
    this.captureFlash = Math.max(0, this.captureFlash - safeDt * 1.8);
    this.novaFlare = Math.max(0, this.novaFlare - safeDt * 1.9);
    this.shake = Math.max(0, this.shake - safeDt * 2.6);

    // Shield regeneration after brief delay
    if (this.alive) {
      if (this.shieldRegenDelay > 0) {
        this.shieldRegenDelay = Math.max(0, this.shieldRegenDelay - safeDt);
      } else if (this.shield < this.maxShield) {
        this.shield = Math.min(this.maxShield, this.shield + this.shieldRegenRate * safeDt);
      }
    }

    // Read movement input axes
    let moveZ = 0, moveX = 0;
    if (this.alive) {
      if (input.forward || input.w) moveZ += 1;
      if (input.back || input.s) moveZ -= 1;
      if (input.right || input.d) moveX += 1;
      if (input.left || input.a) moveX -= 1;
      if (typeof input.z === 'number') moveZ = input.z;
      if (typeof input.x === 'number') moveX = input.x;
    }
    this.forwardInput = clamp(moveZ, -1, 1);
    this.strafeInput = clamp(moveX, -1, 1);

    const hasMove = Math.hypot(moveX, moveZ) > 0.05;
    const wishLen = Math.hypot(moveX, moveZ) || 1;
    const nX = hasMove ? moveX / wishLen : 0;
    const nZ = hasMove ? moveZ / wishLen : 0;

    const fwd = forwardFromYawPitch(this.yaw, 0);
    const rgt = rightFromYaw(this.yaw);
    const wishX = fwd[0] * nZ + rgt[0] * nX;
    const wishZ = fwd[2] * nZ + rgt[2] * nX;

    this.ads = Boolean(this.alive && input.ads && !this.dashing);
    this.crouching = Boolean(this.alive && (input.crouch || input.ctrl));
    if (this.alive && input.jump) this.requestJump();

    let dashed = false;
    if (this.alive && input.dash && this.dashCooldown <= 0 && !this.dashing) {
      dashed = this.requestDash([wishX, wishZ]);
      if (dashed) audio?.playDash?.();
    }

    // Stamina & sprint state
    const wantsSprint = Boolean(this.alive && input.sprint && moveZ > 0.2 && !this.ads && !this.crouching && !this.dashing);
    if (wantsSprint && this.stamina > (this.sprinting ? 2 : 12)) {
      this.sprinting = true;
      this.stamina = Math.max(0, this.stamina - 16 * safeDt);
    } else {
      this.sprinting = false;
      if (!this.dashing) {
        this.stamina = Math.min(this.maxStamina, this.stamina + (hasMove ? 18 : 26) * safeDt);
      }
    }

    // Horizontal velocity control
    if (this.dashing) {
      this.dashTimer -= safeDt;
      const t = clamp(this.dashTimer / 0.24, 0, 1);
      const targetSpd = lerp(this.walkSpeed * 1.15, this.dashSpeed, t);
      this.vel[0] = damp(this.vel[0], this.dashDir[0] * targetSpd, 16, safeDt);
      this.vel[2] = damp(this.vel[2], this.dashDir[2] * targetSpd, 16, safeDt);
      if (this.dashTimer <= 0) {
        this.dashing = false;
        this.sliding = false;
      }
    } else {
      let maxSpd = this.walkSpeed;
      if (this.crouching) maxSpd = this.crouchSpeed;
      else if (this.ads) maxSpd = this.adsSpeed;
      else if (this.sprinting) maxSpd = this.sprintSpeed;

      const accel = this.grounded ? (hasMove ? 16.5 : 12.0) : (hasMove ? 6.2 : 1.4);
      const targetVx = wishX * maxSpd;
      const targetVz = wishZ * maxSpd;
      this.vel[0] = damp(this.vel[0], targetVx, accel, safeDt);
      this.vel[2] = damp(this.vel[2], targetVz, accel, safeDt);
    }

    // Jump with coyote time & jump buffer
    if (this.grounded) this.coyoteTimer = 0.13;
    if (this.alive && this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.vel[1] = this.jumpSpeed;
      this.grounded = false;
      this.sliding = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.landDipVel -= 1.4; // Subtle upward lift push on crouch/bob spring
      audio?.playFootstep?.(true);
    }

    // Gravity & integration
    this.vel[1] -= this.gravity * safeDt;
    this.pos[0] += this.vel[0] * safeDt;
    this.pos[1] += this.vel[1] * safeDt;
    this.pos[2] += this.vel[2] * safeDt;

    // World collision sliding
    if (world && typeof world.resolveCircleCollision === 'function') {
      world.resolveCircleCollision(this.pos, this.radius);
    }

    // Ground height tracking
    const groundY = (world && typeof world.getGroundHeight === 'function')
      ? world.getGroundHeight(this.pos[0], this.pos[2])
      : 0;

    this.prevGrounded = this.grounded;
    let landed = false;
    if (this.pos[1] <= groundY) {
      if (!this.prevGrounded && this.vel[1] < -3.5) {
        const impact = clamp((-this.vel[1] - 3.0) / 14.0, 0, 1);
        this.landDipVel -= (2.4 + impact * 4.8);
        this.addShake(impact * 0.24);
        audio?.playFootstep?.(true);
        landed = true;
      }
      this.pos[1] = groundY;
      this.vel[1] = 0;
      this.grounded = true;
    } else if (this.pos[1] > groundY + 0.08) {
      this.grounded = false;
    }

    // Smooth eye height (stand / crouch / slide)
    const targetEye = this.sliding
      ? this.slideEyeHeight
      : (this.crouching ? this.crouchEyeHeight : this.eyeHeight);
    this.currentEyeHeight = damp(this.currentEyeHeight, targetEye, 13.5, safeDt);

    // Bodycam spring for landing dip
    const springK = 140;
    const dampC = 17;
    this.landDipVel += (-springK * this.landDip - dampC * this.landDipVel) * safeDt;
    this.landDip = clamp(this.landDip + this.landDipVel * safeDt, -0.32, 0.14);

    // Walk / sprint head-bob & footstep triggers
    this.moveSpeed = Math.hypot(this.vel[0], this.vel[2]);
    let stepped = false;
    if (this.grounded && !this.sliding && this.moveSpeed > 0.7) {
      const rate = this.sprinting ? 11.4 : (this.crouching || this.ads ? 6.8 : 8.8);
      const targetBob = clamp(this.moveSpeed / this.sprintSpeed, 0, 1) * (this.ads ? 0.35 : 1.0);
      this.bobPhase += rate * safeDt;
      this.bobAmount = damp(this.bobAmount, targetBob, 10, safeDt);
      this.stepAccum += this.moveSpeed * safeDt;
      const stepDist = this.sprinting ? 2.55 : 2.25;
      if (this.stepAccum >= stepDist) {
        this.stepAccum = 0;
        stepped = true;
        audio?.playFootstep?.(this.sprinting);
      }
    } else {
      this.bobAmount = damp(this.bobAmount, 0, 10, safeDt);
    }

    // Subtle bodycam roll (strafe tilt + slide lean)
    const slideRoll = this.sliding ? (this.strafeInput >= 0 ? -0.055 : 0.055) : 0;
    const targetRoll = -this.strafeInput * (this.sprinting ? 0.032 : 0.022) + slideRoll;
    this.roll = damp(this.roll, targetRoll, 11, safeDt);

    // Smooth recoil recovery
    this.recoilPitch = damp(this.recoilPitch, 0, 14, safeDt);
    this.recoilYaw = damp(this.recoilYaw, 0, 14, safeDt);
    this.recoilKick = damp(this.recoilKick, 0, 16, safeDt);

    // Dynamic FOV kick (ADS zoom / sprint / tactical dash)
    let targetFov = this.baseFovDeg;
    if (this.ads) targetFov = this.adsFovDeg;
    else if (this.dashing) targetFov = this.baseFovDeg + this.dashFovBoost;
    else if (this.sprinting) targetFov = this.baseFovDeg + this.sprintFovBoost;
    this.currentFovDeg = damp(this.currentFovDeg, targetFov, 11, safeDt);

    return { stepped, landed, dashed };
  }

  getAimRay() {
    const pitch = clamp(this.pitch + this.recoilPitch, MIN_PITCH, MAX_PITCH);
    const yaw = this.yaw + this.recoilYaw;
    const dir = v3Norm(forwardFromYawPitch(yaw, pitch));
    const right = rightFromYaw(yaw);
    const origin = [
      this.pos[0],
      this.pos[1] + this.currentEyeHeight + this.landDip,
      this.pos[2],
    ];
    return { origin, dir, right };
  }

  getCamera(aspect = 16 / 9) {
    const bobY = Math.sin(this.bobPhase * 2.0) * 0.048 * this.bobAmount;
    const bobX = Math.cos(this.bobPhase) * 0.032 * this.bobAmount;

    // Micro-trauma bodycam shake
    const s2 = this.shake * this.shake;
    const t = this.time * 47.0;
    const shakeX = Math.sin(t * 1.13) * 0.055 * s2;
    const shakeY = Math.cos(t * 1.71) * 0.055 * s2;
    const shakeRoll = Math.sin(t * 2.03) * 0.038 * s2;
    const shakePitch = Math.cos(t * 1.37) * 0.022 * s2;

    const pitch = clamp(this.pitch + this.recoilPitch + shakePitch, MIN_PITCH, MAX_PITCH);
    const yaw = this.yaw + this.recoilYaw;
    const forward = v3Norm(forwardFromYawPitch(yaw, pitch));
    const right = rightFromYaw(yaw);

    // Rolled up vector (bodycam subtle tilt)
    const totalRoll = this.roll + shakeRoll;
    const sr = Math.sin(totalRoll), cr = Math.cos(totalRoll);
    const up = [right[0] * sr, cr, right[2] * sr];

    this._camPos[0] = this.pos[0] + right[0] * (bobX + shakeX);
    this._camPos[1] = this.pos[1] + this.currentEyeHeight + this.landDip + bobY + shakeY;
    this._camPos[2] = this.pos[2] + right[2] * (bobX + shakeX);

    v3Add(this._camPos, forward, this._target);
    m4LookAt(this._camPos, this._target, up, this._view);

    const fov = this.currentFovDeg * DEG2RAD;
    m4Perspective(fov, Math.max(0.5, aspect), 0.12, 420.0, this._proj);

    return {
      pos: [this._camPos[0], this._camPos[1], this._camPos[2]],
      view: this._view,
      proj: this._proj,
      forward,
      right,
      fov,
    };
  }

  getPostFx() {
    const speedFactor = this.dashing ? 1.0 : clamp((this.moveSpeed - this.walkSpeed) / 7.0, 0, 0.45);
    return {
      damage: this.damageFlash,
      hit: this.hitFlash,
      capture: this.captureFlash,
      speed: speedFactor,
    };
  }
}
