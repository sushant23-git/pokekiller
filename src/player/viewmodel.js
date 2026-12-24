// First-Person Articulated Armored Trainer Rig & 3D Weapon Viewmodel Renderer
// Uses renderer.drawViewmodel(meshKey, mat4, tint, mat, emis, fx) in view space (+X right, +Y up, -Z forward).

import { clamp, lerp, m4Create, m4Mul, m4TRS } from '../core/math.js';
import { MAT } from '../engine/textures.js';

const _tmp = m4Create();

function part(renderer, parent, meshKey, t, rx, ry, rz, s, tint, mat, emis = [0, 0, 0, 0], fx = [0, 0, 0, 0]) {
  m4TRS(t, rx, ry, rz, s, _tmp);
  const world = m4Mul(parent, _tmp, m4Create());
  renderer.drawViewmodel(meshKey, world, tint, mat, emis, fx);
  return world;
}

// Color-matched articulated Poké Ball (seated inside Railgun chamber OR cradled in trainer's left hand!)
function drawViewmodelBall(renderer, parent, pos, rotX, rotY, rotZ, scale, ballType, glowBoost = 1.0) {
  const m = m4Mul(parent, m4TRS(pos, rotX, rotY, rotZ, [1, 1, 1]), m4Create());
  const top = ballType?.top ?? [0.88, 0.14, 0.16];
  const glow = ballType?.glow ?? [1.0, 0.34, 0.38];

  // Upper colored dome
  part(renderer, m, 'sphere', [0, scale * 0.06, 0], 0, 0, 0, [scale, scale * 0.92, scale],
    [top[0], top[1], top[2], 1], [MAT.SMOOTH_COAT, 0.14, 0.42, 1],
    [glow[0] * 0.18 * glowBoost, glow[1] * 0.18 * glowBoost, glow[2] * 0.18 * glowBoost, 0], [0, 0, 0.6, 0]);
  // Lower white dome
  part(renderer, m, 'sphere', [0, -scale * 0.09, 0], 0, 0, 0, [scale * 0.94, scale * 0.78, scale * 0.94],
    [0.95, 0.96, 0.98, 1], [MAT.SMOOTH_COAT, 0.16, 0.12, 1]);
  // Center obsidian lock band
  part(renderer, m, 'cylinder', [0, 0, 0], 0, 0, 0, [scale * 1.03, scale * 0.15, scale * 1.03],
    [0.06, 0.07, 0.09, 1], [MAT.CARBON_TECH, 0.25, 0.85, 1]);
  // Front latch collar & glowing button
  part(renderer, m, 'cylinder', [0, 0, scale * 0.49], Math.PI * 0.5, 0, 0, [scale * 0.32, scale * 0.1, scale * 0.32],
    [0.09, 0.1, 0.13, 1], [MAT.CARBON_TECH, 0.22, 0.8, 1]);
  part(renderer, m, 'sphereLow', [0, 0, scale * 0.52], 0, 0, 0, [scale * 0.18, scale * 0.18, scale * 0.11],
    [1, 1, 1, 1], [MAT.SMOOTH_COAT, 0.1, 0.2, 1],
    [glow[0] * 2.4 * glowBoost, glow[1] * 2.4 * glowBoost, glow[2] * 2.4 * glowBoost, 0], [0, 0, 1.0, 0]);
}

// Sculpted armored gloved forearm + wrist cuff LED + articulated palm/fingers/thumb
function drawArmoredHand(renderer, parent, opts) {
  const {
    side = 1,            // +1 right hand, -1 left hand
    wristPos = [0, 0, 0],
    wristRot = [0, 0, 0],
    ledColor = [0.3, 0.9, 1.0],
    ledBoost = 1.0,
    openPalm = 0,        // 0 = grip fist, 1 = open palm (ball cradle / nova flare)
  } = opts;

  const arm = m4Mul(parent, m4TRS(wristPos, wristRot[0], wristRot[1], wristRot[2], [1, 1, 1]), m4Create());

  const matArmor = [MAT.CARBON_TECH, 0.28, 0.72, 1];
  const matTrim = [MAT.LAB_PANEL, 0.24, 0.82, 1];
  const matGlove = [MAT.CARBON_TECH, 0.56, 0.22, 1];
  const slate = [0.16, 0.18, 0.22, 1];
  const titanium = [0.76, 0.80, 0.86, 1];
  const gloveDark = [0.09, 0.10, 0.12, 1];

  // Forearm trailing backward toward camera shoulder
  part(renderer, arm, 'box', [side * 0.015, -0.02, 0.19], -0.14, side * -0.08, 0, [0.096, 0.086, 0.34], slate, matArmor);
  // Top armor bracer plate
  part(renderer, arm, 'box', [side * 0.01, 0.028, 0.175], -0.14, side * -0.08, 0, [0.082, 0.024, 0.24], titanium, matTrim);
  // Wrist tactical cuff + glowing status LED ring
  part(renderer, arm, 'cylinder', [0, -0.002, 0.055], Math.PI * 0.5, 0, 0, [0.095, 0.044, 0.095], [0.12, 0.14, 0.18, 1], matArmor);
  part(renderer, arm, 'box', [0, 0.046, 0.055], 0, 0, 0, [0.062, 0.01, 0.02], [1, 1, 1, 1], [MAT.SMOOTH_COAT, 0.12, 0.3, 1],
    [ledColor[0] * 2.2 * ledBoost, ledColor[1] * 2.2 * ledBoost, ledColor[2] * 2.2 * ledBoost, 0], [0, 0, 0.8, 0]);
  part(renderer, arm, 'box', [side * -0.044, 0.006, 0.055], 0, 0, 0, [0.01, 0.036, 0.028], [1, 1, 1, 1], [MAT.SMOOTH_COAT, 0.12, 0.3, 1],
    [ledColor[0] * 1.8 * ledBoost, ledColor[1] * 1.8 * ledBoost, ledColor[2] * 1.8 * ledBoost, 0], [0, 0, 0.8, 0]);

  // Sculpted armored palm & knuckle guard
  part(renderer, arm, 'box', [0, 0.0, -0.018], openPalm * 0.35, 0, 0, [0.082, 0.042, 0.088], gloveDark, matGlove);
  part(renderer, arm, 'box', [0, 0.022, -0.024], openPalm * 0.35, 0, 0, [0.076, 0.014, 0.042], titanium, matTrim);

  // Articulated 4 fingers
  const curl = lerp(1.18, 0.24, openPalm);
  for (let i = 0; i < 4; i++) {
    const fx = (i - 1.5) * 0.019;
    const fLen = (i === 1 || i === 2) ? 0.046 : 0.04;
    const fBase = m4Mul(arm, m4TRS([fx, 0.006 - openPalm * 0.004, -0.058], curl * 0.65, 0, 0, [1, 1, 1]), m4Create());
    part(renderer, fBase, 'box', [0, 0, -fLen * 0.45], 0, 0, 0, [0.016, 0.016, fLen], gloveDark, matGlove);
    const fTip = m4Mul(fBase, m4TRS([0, 0, -fLen * 0.85], curl * 0.72, 0, 0, [1, 1, 1]), m4Create());
    part(renderer, fTip, 'box', [0, 0, -0.016], 0, 0, 0, [0.014, 0.014, 0.032], [0.22, 0.24, 0.28, 1], matArmor);
  }

  // Articulated thumb on inner edge
  const thumbX = side * -0.044;
  const thumbBase = m4Mul(arm, m4TRS([thumbX, 0.008, -0.026], lerp(0.45, 0.15, openPalm), side * lerp(0.4, -0.45, openPalm), side * -0.35, [1, 1, 1]), m4Create());
  part(renderer, thumbBase, 'box', [0, 0, -0.022], 0, 0, 0, [0.019, 0.018, 0.044], gloveDark, matGlove);
  part(renderer, thumbBase, 'box', [0, -0.004, -0.044], 0.35, 0, 0, [0.016, 0.015, 0.03], [0.25, 0.28, 0.32, 1], matArmor);
}

// WEAPON 0: MK-IX Capture Railgun
function drawCaptureRailgun(renderer, gunRoot, weaponMgr, time) {
  const ball = weaponMgr.currentBall;
  const ammo = weaponMgr.getAmmoState(0);
  const glow = ball.glow;
  const white = [0.89, 0.91, 0.95, 1];
  const slate = [0.14, 0.16, 0.20, 1];
  const gunmetal = [0.30, 0.34, 0.40, 1];

  const matWhite = [MAT.SMOOTH_COAT, 0.22, 0.28, 1];
  const matSlate = [MAT.CARBON_TECH, 0.34, 0.72, 1];
  const matMetal = [MAT.LAB_PANEL, 0.24, 0.85, 1];

  // Lower chassis & angled ergonomic grip
  part(renderer, gunRoot, 'box', [0, -0.028, -0.14], 0, 0, 0, [0.095, 0.072, 0.56], slate, matSlate);
  part(renderer, gunRoot, 'box', [0, -0.11, 0.04], 0.24, 0, 0, [0.048, 0.13, 0.068], slate, matSlate);
  // Swept white titanium receiver shroud
  part(renderer, gunRoot, 'box', [0, 0.022, -0.02], 0, 0, 0, [0.112, 0.068, 0.30], white, matWhite);
  part(renderer, gunRoot, 'box', [0, 0.015, -0.32], 0, 0, 0, [0.104, 0.056, 0.14], white, matWhite);

  // Twin magnetic guide rails extending forward (open cradle channel!)
  for (const s of [-1, 1]) {
    part(renderer, gunRoot, 'box', [s * 0.056, 0.018, -0.45], 0, 0, 0, [0.024, 0.044, 0.46], white, matWhite);
    part(renderer, gunRoot, 'box', [s * 0.042, 0.018, -0.45], 0, 0, 0, [0.010, 0.018, 0.42], [1, 1, 1, 1], [MAT.SMOOTH_COAT, 0.12, 0.2, 1],
      [glow[0] * 2.1, glow[1] * 2.1, glow[2] * 2.1, 0], [0, 0, 1.0, 0]);
    part(renderer, gunRoot, 'box', [s * 0.058, -0.014, -0.48], 0, 0, 0, [0.018, 0.022, 0.34], gunmetal, matMetal);
  }

  // Containment ring torus around forward barrel
  part(renderer, gunRoot, 'torus', [0, 0.02, -0.58], Math.PI * 0.5, 0, time * 1.4, [0.088, 0.088, 0.088], gunmetal, matMetal);
  part(renderer, gunRoot, 'torus', [0, 0.02, -0.58], Math.PI * 0.5, 0, -time * 2.8, [0.072, 0.055, 0.072], [1, 1, 1, 1], [MAT.SMOOTH_COAT, 0.1, 0.1, 1],
    [glow[0] * 2.4, glow[1] * 2.4, glow[2] * 2.4, 0], [0, 0, 1.0, 0]);
  // Secondary magnetic gimbal ring near breech
  part(renderer, gunRoot, 'torus', [0, 0.045, -0.22], Math.PI * 0.5, 0, time * 2.2, [0.082, 0.06, 0.082], slate, matSlate);

  // Visible SPINNING POKÉ BALL seated in top chamber!
  const ballVisible = ammo.reserve > 0 || weaponMgr.reloading;
  if (ballVisible) {
    const hover = Math.sin(time * 5.2) * 0.005;
    const reloadLift = weaponMgr.reloading ? Math.sin(weaponMgr.reloadProgress * Math.PI) * 0.095 : 0;
    drawViewmodelBall(renderer, gunRoot, [0, 0.086 + hover + reloadLift, -0.18], time * 1.8, time * 3.1, 0, 0.088, ball, 1.15);
  }

  // Side charge-bar pips (matches remaining chambered balls!)
  for (let i = 0; i < 4; i++) {
    const lit = i < ammo.mag;
    const pz = -0.02 - i * 0.036;
    const em = lit ? [glow[0] * 2.6, glow[1] * 2.6, glow[2] * 2.6, 0] : [0.04, 0.05, 0.07, 0];
    part(renderer, gunRoot, 'box', [-0.061, 0.028, pz], 0, 0, 0, [0.008, 0.016, 0.022], lit ? [1, 1, 1, 1] : slate, [MAT.SMOOTH_COAT, 0.14, 0.3, 1], em);
    part(renderer, gunRoot, 'box', [0.061, 0.028, pz], 0, 0, 0, [0.008, 0.016, 0.022], lit ? [1, 1, 1, 1] : slate, [MAT.SMOOTH_COAT, 0.14, 0.3, 1], em);
  }

  // Holo-sight frame on top rear rail
  part(renderer, gunRoot, 'box', [0, 0.068, 0.05], 0, 0, 0, [0.058, 0.034, 0.018], slate, matSlate);
  part(renderer, gunRoot, 'box', [0, 0.078, 0.046], 0, 0, 0, [0.016, 0.016, 0.008], [1, 1, 1, 1], [MAT.SMOOTH_COAT, 0.1, 0.1, 1],
    [glow[0] * 3.0, glow[1] * 3.0, glow[2] * 3.0, 0]);
}

// WEAPON 1: Arc-Volt Disruptor
function drawArcVolt(renderer, gunRoot, weaponMgr, time) {
  const gunmetal = [0.22, 0.25, 0.30, 1];
  const carbon = [0.11, 0.12, 0.15, 1];
  const yellow = [0.98, 0.78, 0.12, 1];
  const copper = [0.76, 0.42, 0.20, 1];
  const arcCol = [0.32, 0.92, 1.0];
  const boost = 1.0 + weaponMgr.muzzleFlash * 2.2;

  const matMetal = [MAT.LAB_PANEL, 0.26, 0.82, 1];
  const matCarbon = [MAT.CARBON_TECH, 0.38, 0.65, 1];
  const matYellow = [MAT.SMOOTH_COAT, 0.28, 0.2, 1];
  const matCopper = [MAT.RUST_STEEL, 0.25, 0.9, 1];

  // Main receiver & grip
  part(renderer, gunRoot, 'box', [0, 0.0, -0.18], 0, 0, 0, [0.088, 0.092, 0.46], gunmetal, matMetal);
  part(renderer, gunRoot, 'box', [0, -0.105, 0.02], 0.25, 0, 0, [0.046, 0.13, 0.066], carbon, matCarbon);
  // High-voltage yellow armor cowls
  for (const s of [-1, 1]) {
    part(renderer, gunRoot, 'box', [s * 0.048, 0.028, -0.14], 0, 0, 0, [0.016, 0.036, 0.28], yellow, matYellow);
  }
  part(renderer, gunRoot, 'box', [0, 0.056, -0.04], 0, 0, 0, [0.072, 0.022, 0.20], yellow, matYellow);

  // Pulsing cyan energy core tube inside upper receiver cutout
  part(renderer, gunRoot, 'cylinder', [0, 0.038, -0.26], Math.PI * 0.5, 0, 0, [0.046, 0.26, 0.046], [1, 1, 1, 1], [MAT.SMOOTH_COAT, 0.1, 0.15, 1],
    [arcCol[0] * 2.2 * boost, arcCol[1] * 2.2 * boost, arcCol[2] * 2.2 * boost, 0], [0, 0, 1.0, 0]);

  // Twin copper Tesla coils flanking barrel
  for (const s of [-1, 1]) {
    part(renderer, gunRoot, 'cylinder', [s * 0.058, 0.008, -0.34], Math.PI * 0.5, 0, 0, [0.044, 0.16, 0.044], copper, matCopper);
    for (let r = 0; r < 3; r++) {
      part(renderer, gunRoot, 'torus', [s * 0.058, 0.008, -0.29 - r * 0.048], Math.PI * 0.5, 0, 0, [0.028, 0.045, 0.028], [1, 1, 1, 1], [MAT.SMOOTH_COAT, 0.12, 0.3, 1],
        [arcCol[0] * 2.0 * boost, arcCol[1] * 2.0 * boost, arcCol[2] * 2.0 * boost, 0], [0, 0, 1.0, 0]);
    }
  }

  // Forward crackling prongs
  for (const s of [-1, 1]) {
    part(renderer, gunRoot, 'box', [s * 0.036, 0.012, -0.52], 0, s * -0.06, 0, [0.016, 0.024, 0.26], gunmetal, matMetal);
    part(renderer, gunRoot, 'cone', [s * 0.028, 0.012, -0.66], -Math.PI * 0.5, 0, 0, [0.018, 0.068, 0.018], [1, 1, 1, 1], [MAT.SMOOTH_COAT, 0.1, 0.2, 1],
      [arcCol[0] * 3.0 * boost, arcCol[1] * 3.0 * boost, 0.55 * boost, 0], [0, 0, 1.0, 0]);
  }
  // Crackling mini-arc between prongs
  const jitter = Math.sin(time * 38.0) * 0.008;
  part(renderer, gunRoot, 'box', [0, 0.012 + jitter, -0.61], 0, 0, Math.sin(time * 24) * 0.28, [0.052, 0.008, 0.008], [1, 1, 1, 1], [MAT.SMOOTH_COAT, 0.1, 0.1, 1],
    [1.0 * boost, 0.96 * boost, 0.38 * boost, 0]);

  // Ammo capacitor bar on rear top
  const ammo = weaponMgr.getAmmoState(1);
  const ratio = ammo.magMax > 0 ? ammo.mag / ammo.magMax : 0;
  part(renderer, gunRoot, 'box', [0, 0.072, 0.0], 0, 0, 0, [0.044 * Math.max(0.08, ratio), 0.01, 0.012], [1, 1, 1, 1], [MAT.SMOOTH_COAT, 0.1, 0.2, 1],
    [arcCol[0] * 2.5, arcCol[1] * 2.5, arcCol[2] * 2.5, 0]);
}

// WEAPON 2: Cryo-Hydro Lance
function drawHydroCryo(renderer, gunRoot, weaponMgr, time) {
  const steel = [0.68, 0.74, 0.80, 1];
  const slate = [0.16, 0.21, 0.27, 1];
  const brass = [0.78, 0.60, 0.26, 1];
  const ice = [0.34, 0.82, 1.0];
  const boost = 1.0 + weaponMgr.muzzleFlash * 1.8;

  const matSteel = [MAT.LAB_PANEL, 0.22, 0.88, 1];
  const matSlate = [MAT.CARBON_TECH, 0.36, 0.65, 1];
  const matBrass = [MAT.RUST_STEEL, 0.22, 0.92, 1];

  // Pressurized receiver & grip
  part(renderer, gunRoot, 'box', [0, -0.008, -0.16], 0, 0, 0, [0.094, 0.084, 0.44], slate, matSlate);
  part(renderer, gunRoot, 'box', [0, -0.105, 0.03], 0.24, 0, 0, [0.046, 0.13, 0.066], slate, matSlate);
  part(renderer, gunRoot, 'box', [0, 0.042, -0.10], 0, 0, 0, [0.082, 0.034, 0.28], steel, matSteel);

  // Side pressurized glowing liquid cryo tank
  part(renderer, gunRoot, 'cylinder', [0.064, 0.014, -0.19], Math.PI * 0.5, 0, 0, [0.062, 0.26, 0.062], [0.55, 0.9, 1.0, 1], [MAT.SMOOTH_COAT, 0.08, 0.15, 1],
    [ice[0] * 1.9 * boost, ice[1] * 1.9 * boost, ice[2] * 2.1 * boost, 0], [0, 0, 0.7, 0]);
  part(renderer, gunRoot, 'cylinder', [0.064, 0.014, -0.06], Math.PI * 0.5, 0, 0, [0.068, 0.032, 0.068], brass, matBrass);
  part(renderer, gunRoot, 'cylinder', [0.064, 0.014, -0.32], Math.PI * 0.5, 0, 0, [0.068, 0.032, 0.068], brass, matBrass);

  // Brass pressure valves & top gauge
  part(renderer, gunRoot, 'torus', [-0.056, 0.02, -0.15], 0, Math.PI * 0.5, time * 0.8, [0.028, 0.028, 0.028], brass, matBrass);
  part(renderer, gunRoot, 'cylinder', [0, 0.068, -0.02], 0, 0, 0, [0.038, 0.022, 0.038], brass, matBrass);
  part(renderer, gunRoot, 'cylinder', [0, 0.08, -0.02], 0, 0, 0, [0.026, 0.006, 0.026], [1, 1, 1, 1], [MAT.SMOOTH_COAT, 0.1, 0.1, 1],
    [ice[0] * 2.4, ice[1] * 2.4, ice[2] * 2.4, 0]);

  // Wide tapered lance barrel & frost collar
  part(renderer, gunRoot, 'cylinder', [0, 0.01, -0.49], Math.PI * 0.5, 0, 0, [0.072, 0.30, 0.072], steel, matSteel);
  part(renderer, gunRoot, 'torus', [0, 0.01, -0.45], Math.PI * 0.5, 0, 0, [0.044, 0.048, 0.044], brass, matBrass);
  part(renderer, gunRoot, 'torus', [0, 0.01, -0.62], Math.PI * 0.5, 0, time * 1.6, [0.048, 0.046, 0.048], [0.75, 0.96, 1, 1], [MAT.CRYSTAL, 0.12, 0.25, 1],
    [ice[0] * 2.4 * boost, ice[1] * 2.4 * boost, ice[2] * 2.6 * boost, 0], [0, 0, 0.9, 0]);
  // Frost crystal fins around nozzle
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    part(renderer, gunRoot, 'crystal', [Math.cos(a) * 0.046, 0.01 + Math.sin(a) * 0.046, -0.56], -Math.PI * 0.5, 0, a, [0.022, 0.052, 0.022], [0.72, 0.94, 1, 1], [MAT.CRYSTAL, 0.1, 0.2, 1],
      [ice[0] * 1.6 * boost, ice[1] * 1.6 * boost, ice[2] * 2.0 * boost, 0]);
  }
}

// WEAPON 3: Pyro-Flare Cannon
function drawPyroFlare(renderer, gunRoot, weaponMgr, time) {
  const obsidian = [0.10, 0.10, 0.12, 1];
  const copper = [0.72, 0.36, 0.18, 1];
  const fire = [1.0, 0.38, 0.08];
  const boost = 1.0 + weaponMgr.muzzleFlash * 2.4;

  const matObs = [MAT.CARBON_TECH, 0.34, 0.72, 1];
  const matCop = [MAT.RUST_STEEL, 0.26, 0.88, 1];

  // Heavy cannon body & grip
  part(renderer, gunRoot, 'box', [0, 0.0, -0.17], 0, 0, 0, [0.128, 0.116, 0.44], obsidian, matObs);
  part(renderer, gunRoot, 'box', [0, -0.118, 0.03], 0.24, 0, 0, [0.052, 0.135, 0.072], obsidian, matObs);
  // Copper top shroud cage
  part(renderer, gunRoot, 'box', [0, 0.068, -0.14], 0, 0, 0, [0.098, 0.022, 0.32], copper, matCop);

  // Fiery pressurized chamber core glowing through side vents
  part(renderer, gunRoot, 'cylinder', [0, 0.014, -0.22], Math.PI * 0.5, 0, 0, [0.078, 0.22, 0.078], [1, 0.65, 0.22, 1], [MAT.SMOOTH_COAT, 0.1, 0.1, 1],
    [fire[0] * 2.5 * boost, fire[1] * 2.2 * boost, fire[2] * 1.4 * boost, 0], [0, 0, 1.0, 0]);

  // Vented glowing orange-red heat-sink fins along both sides
  for (let i = 0; i < 4; i++) {
    const fz = -0.10 - i * 0.072;
    for (const s of [-1, 1]) {
      part(renderer, gunRoot, 'box', [s * 0.074, 0.012, fz], 0, 0, 0, [0.022, 0.088, 0.024], obsidian, matObs);
      part(renderer, gunRoot, 'box', [s * 0.068, 0.012, fz - 0.03], 0, 0, 0, [0.012, 0.052, 0.016], [1, 0.72, 0.3, 1], [MAT.SMOOTH_COAT, 0.1, 0.1, 1],
        [fire[0] * 2.4 * boost, fire[1] * 1.9 * boost, 0.12 * boost, 0], [0, 0, 1.0, 0]);
    }
  }

  // Heavy wide fluted plasma nozzle
  part(renderer, gunRoot, 'cylinder', [0, 0.008, -0.49], Math.PI * 0.5, 0, 0, [0.118, 0.24, 0.118], obsidian, matObs);
  part(renderer, gunRoot, 'torus', [0, 0.008, -0.58], Math.PI * 0.5, 0, time * 1.1, [0.066, 0.068, 0.068], copper, matCop);
  part(renderer, gunRoot, 'torus', [0, 0.008, -0.60], Math.PI * 0.5, 0, 0, [0.052, 0.052, 0.052], [1, 0.85, 0.4, 1], [MAT.SMOOTH_COAT, 0.1, 0.1, 1],
    [fire[0] * 3.0 * boost, fire[1] * 2.6 * boost, 0.25 * boost, 0], [0, 0, 1.0, 0]);
}

export function renderViewmodel(renderer, player, weaponMgr, time) {
  if (!player || !weaponMgr || !player.alive) return;

  const w = weaponMgr.current;
  const energyReady = player.energy >= player.maxEnergy;
  const ledColor = energyReady ? [1.0, 0.84, 0.22] : (w.ballLauncher ? weaponMgr.currentBall.glow : w.color);
  const ledBoost = energyReady ? (1.35 + Math.sin(time * 9.0) * 0.35) : 1.0;

  // Procedural motion offsets
  const ads = player.ads ? 1 : 0;
  const bobScale = lerp(1.0, 0.22, ads);
  const bobX = Math.cos(player.bobPhase) * 0.015 * player.bobAmount * bobScale;
  const bobY = Math.sin(player.bobPhase * 2.0) * 0.012 * player.bobAmount * bobScale;
  const breathY = Math.sin(time * 2.1) * 0.004 * bobScale;
  const sprintTilt = (player.sprinting && !player.ads) ? 1.0 : 0.0;
  const switchDip = weaponMgr.switchDip;
  const reloadT = weaponMgr.reloading ? Math.sin(weaponMgr.reloadProgress * Math.PI) : 0.0;
  const recoil = weaponMgr.recoil;
  const landY = player.landDip * 0.18;

  // Base weapon placement (smoothly centers during ADS)
  const gx = lerp(0.28, 0.01, ads) + bobX - sprintTilt * 0.07 - player.strafeInput * 0.018;
  const gy = lerp(-0.26, -0.175, ads) + bobY + breathY + landY - switchDip * 0.36 - reloadT * 0.12 - sprintTilt * 0.045;
  const gz = lerp(-0.46, -0.37, ads) + recoil * 0.10 + switchDip * 0.08;

  const rx = recoil * 0.16 + switchDip * -0.58 - reloadT * 0.22 + sprintTilt * -0.14;
  const ry = lerp(-0.04, 0.0, ads) + reloadT * 0.28 + sprintTilt * 0.24 - player.strafeInput * 0.03;
  const rz = reloadT * 0.62 - player.roll * 1.4 + sprintTilt * 0.28;

  const gunRoot = m4TRS([gx, gy, gz], rx, ry, rz, [1, 1, 1]);

  // Draw sculpted weapon geometry
  if (w.id === 'capture_launcher') drawCaptureRailgun(renderer, gunRoot, weaponMgr, time);
  else if (w.id === 'arc_volt') drawArcVolt(renderer, gunRoot, weaponMgr, time);
  else if (w.id === 'hydro_cryo') drawHydroCryo(renderer, gunRoot, weaponMgr, time);
  else drawPyroFlare(renderer, gunRoot, weaponMgr, time);

  // Right armored gloved hand gripping the weapon handle
  drawArmoredHand(renderer, gunRoot, {
    side: 1,
    wristPos: [0.008, -0.105, 0.095],
    wristRot: [-0.18, 0.06, -0.12],
    ledColor,
    ledBoost,
    openPalm: 0,
  });

  // Left armored forearm/hand:
  //   - Aether Nova flare!
  //   - Quick Poké Ball throw!
  //   - Dramatic reload swap!
  //   - Standard foregrip support!
  const identity = m4Create();
  if (player.novaFlare > 0.05 || weaponMgr.novaAnim > 0.05) {
    const f = Math.max(player.novaFlare, weaponMgr.novaAnim);
    const nPos = [-0.18 + (1 - f) * -0.1, -0.14 + Math.sin(f * Math.PI) * 0.08, -0.44 - Math.sin(f * Math.PI) * 0.14];
    drawArmoredHand(renderer, identity, {
      side: -1,
      wristPos: nPos,
      wristRot: [0.75, 0.22, -0.32],
      ledColor: [1.0, 0.86, 0.25],
      ledBoost: 2.2,
      openPalm: 1.0,
    });
    // Blazing energy nova orb & torus on open palm!
    const orbM = m4TRS([nPos[0] + 0.02, nPos[1] + 0.04, nPos[2] - 0.1], time * 6, time * 8, 0, [1, 1, 1]);
    part(renderer, orbM, 'sphereLow', [0, 0, 0], 0, 0, 0, [0.12 * f, 0.12 * f, 0.12 * f], [1, 0.95, 0.6, 1], [MAT.SMOOTH_COAT, 0.1, 0.1, 1],
      [3.8 * f, 3.1 * f, 1.0 * f, 0]);
    part(renderer, orbM, 'torus', [0, 0, 0], time * 9, time * 5, 0, [0.18 * f, 0.18 * f, 0.18 * f], [0.4, 0.95, 1.0, 1], [MAT.SMOOTH_COAT, 0.1, 0.1, 1],
      [1.2 * f, 3.4 * f, 4.0 * f, 0]);
  } else if (weaponMgr.quickThrowTimer > 0) {
    const t = 1 - weaponMgr.quickThrowTimer / weaponMgr.quickThrowDuration;
    const arc = Math.sin(t * Math.PI);
    const hPos = [-0.28 + arc * 0.14, -0.22 + arc * 0.16, -0.34 - arc * 0.28];
    drawArmoredHand(renderer, identity, {
      side: -1,
      wristPos: hPos,
      wristRot: [0.35 + arc * 0.4, -0.22, 0.18],
      ledColor: weaponMgr.currentBall.glow,
      ledBoost: 1.8,
      openPalm: 0.9,
    });
    if (t < 0.55) {
      drawViewmodelBall(renderer, identity, [hPos[0] + 0.01, hPos[1] + 0.06, hPos[2] - 0.09], time * 6, time * 4, 0, 0.095, weaponMgr.currentBall, 1.4);
    }
  } else if (weaponMgr.reloading) {
    const rt = Math.sin(weaponMgr.reloadProgress * Math.PI);
    const lPos = [-0.05 - rt * 0.12, -0.09 - rt * 0.16, -0.22 + rt * 0.10];
    drawArmoredHand(renderer, gunRoot, {
      side: -1,
      wristPos: lPos,
      wristRot: [0.22 + rt * 0.5, 0.35, 0.45],
      ledColor,
      ledBoost: 1.4,
      openPalm: 0.65,
    });
    // Reloading a Capture Railgun visibly cradles the fresh spinning Poké Ball!
    if (w.ballLauncher) {
      drawViewmodelBall(renderer, gunRoot, [lPos[0] + 0.03, lPos[1] + 0.065, lPos[2] - 0.06], time * 5, time * 3, 0, 0.075, weaponMgr.currentBall, 1.3);
    }
  } else {
    // Standard left foregrip support (tailored cleanly per weapon silhouette)
    const forePos = w.id === 'pyro_flare'
      ? [-0.068, -0.062, -0.32]
      : (w.id === 'hydro_cryo' ? [-0.058, -0.052, -0.30] : [-0.055, -0.048, -0.33]);
    drawArmoredHand(renderer, gunRoot, {
      side: -1,
      wristPos: forePos,
      wristRot: [0.18, 0.42, 0.72],
      ledColor,
      ledBoost,
      openPalm: 0.2,
    });
  }

  // Crisp glowing muzzle flash burst on shot!
  if (weaponMgr.muzzleFlash > 0.04) {
    const mf = weaponMgr.muzzleFlash;
    const fc = w.ballLauncher ? weaponMgr.currentBall.glow : w.color;
    part(renderer, gunRoot, 'sphereLow', [0, 0.015, -0.70], 0, 0, time * 20, [0.14 * mf, 0.14 * mf, 0.22 * mf],
      [1, 1, 1, 1], [MAT.SMOOTH_COAT, 0.1, 0.1, 1],
      [fc[0] * 4.5 * mf, fc[1] * 4.5 * mf, fc[2] * 4.5 * mf, 0]);
    part(renderer, gunRoot, 'torus', [0, 0.015, -0.68], Math.PI * 0.5, 0, time * 14, [0.16 * (1.2 - mf * 0.4), 0.16 * (1.2 - mf * 0.4), 0.16],
      [1, 1, 1, 1], [MAT.SMOOTH_COAT, 0.1, 0.1, 1],
      [fc[0] * 3.0 * mf, fc[1] * 3.0 * mf, fc[2] * 3.0 * mf, 0]);
  }
}
