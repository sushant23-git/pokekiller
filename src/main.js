// POKEKILLER — Main Game Loop, State Machine, Input, WebGPU Engine Wiring & Combat Orchestration

import { WebGPURenderer } from './engine/renderer.js';
import { ParticleSystem } from './engine/particles.js';
import { BIOMES, getBiomeAt, blendEnv } from './world/biomes.js';
import { buildWorld, updateWorldDynamic } from './world/levelBuilder.js';
import { buildJaegerDarkWorld, updateJaegerDarkDynamic, getJaegerDarkBiomeAt, JAEGERDARK_ENV, JAEGERDARK_BIOMES } from './world/jaegerdarkBuilder.js';
import { SPECIES, TYPE_COLORS } from './creatures/species.js';
import { registerCreatureMeshes, renderCreature } from './creatures/meshFactory.js';
import { createCreature, updateCreature } from './creatures/creatureAI.js';
import { PlayerController } from './player/controller.js';
import { WeaponManager, WEAPONS, BALL_TYPES } from './player/weapons.js';
import { renderViewmodel } from './player/viewmodel.js';
import { ProjectileManager } from './gameplay/projectiles.js';
import { ProgressionManager } from './gameplay/progression.js';
import { AudioEngine } from './audio/audioEngine.js';
import { HUDController } from './ui/hud.js';
import { TouchControls } from './ui/touchControls.js';
import { m4LookAt, m4Mul, m4Perspective, m4Create, clamp, v3Dist, v3Norm } from './core/math.js';

const $ = (s) => document.querySelector(s);

class Game {
  constructor() {
    this.canvas = $('#gpu');
    this.renderer = new WebGPURenderer(this.canvas);
    this.particles = new ParticleSystem();
    this.player = new PlayerController([0, 0, 13], 0);
    this.weapons = new WeaponManager();
    this.projectiles = new ProjectileManager();
    this.prog = new ProgressionManager();
    this.audio = new AudioEngine();
    this.hud = new HUDController();
    this.touch = new TouchControls({
      onFireStart: () => {
        if (this.mode !== 'playing') return;
        this.audio.unlock();
        this.mouseDown = true;
        this.weapons.queueFire();
        this._handlePlayerFire();
      },
      onFireEnd: () => { this.mouseDown = false; },
      onOrb: () => {
        if (this.mode !== 'playing') return;
        const res = this.weapons.throwQuickBall(this.player, this.projectiles, this.particles, this.audio);
        if (res?.fired) this.prog.shots++;
        else if (res?.emptyBall) this.hud.toast('OUT OF ORBS — TAP [B] OR CRATE', 'warn');
      },
      onAdsToggle: (ads) => { this.rmbDown = ads; },
      onJump: () => { if (this.mode === 'playing') this.player.requestJump(); },
      onDash: () => { if (this.mode === 'playing') this.player.requestDash(); },
      onReload: () => {
        if (this.mode !== 'playing') return;
        const started = this.weapons.startReload(this.audio);
        if (started) this.hud.toast('RELOADING...');
      },
      onNova: () => {
        if (this.mode !== 'playing') return;
        const res = this.weapons.useNova(this.player, this.creatures, this.particles, this.audio);
        if (res?.used) {
          this.hud.triggerNovaFlash();
          this.hud.toast(`NOVA BLAST! ${res.affected} STUNNED`, 'shiny');
        }
      },
      onUse: () => { if (this.mode === 'playing' && this.nearSupply) this._useSupplyStation(this.nearSupply); },
      onPause: () => {
        if (this.mode === 'playing') this._pause();
        else if (this.mode === 'paused') this._resume();
      },
      onLook: (dx, dy) => {
        if (this.mode === 'playing') this.player.onMouseMove(dx, dy, 0.0032);
      },
    });

    this.world = null;
    this.mapId = 'killzone'; // 'killzone' | 'jaegerdark'
    this.creatures = [];
    this.keys = new Set();
    this.mouseDown = false;
    this.rmbDown = false;
    this.dragging = false;
    this.pointerLocked = false;
    this.mode = 'start'; // 'start' | 'playing' | 'paused' | 'upgrade' | 'dex' | 'lb' | 'gameover'
    this.prevMode = 'start';
    this.time = 0;
    this.lastFrame = performance.now();
    this.fps = 60;
    this.fpsSmooth = 60;
    this.waveClearDelay = 0;
    this.nearSupply = null;
    this.currentBiome = BIOMES[0];
    this.orbitAngle = 0.25;
  }

  async init() {
    try {
      await this.renderer.init();
    } catch (err) {
      console.error(err);
      this.hud.showGpuError(err.message || 'Failed to initialize WebGPU engine.');
      return;
    }

    registerCreatureMeshes(this.renderer);
    this._loadMap('killzone');
    this._bindEvents();
    this._exposeDebug();

    // Start live 3D render loop immediately!
    this.lastFrame = performance.now();
    requestAnimationFrame((t) => this._loop(t));
  }

  _seedShowcaseCreatures() {
    // Live animated showcase of all 4 real 3D Pokémon right in the Central Lab orbit!
    this.creatures = [
      createCreature('charizard', [0, 0, -9], { waveScale: 1 }),
      createCreature('lucario',   [-6.5, 0, -2], { waveScale: 1 }),
      createCreature('blastoise', [6.5, 0, -2], { waveScale: 1 }),
      createCreature('venusaur',  [0, 0, 5], { waveScale: 1 }),
    ];
  }

  _loadMap(mapId) {
    this.mapId = mapId === 'jaegerdark' ? 'jaegerdark' : 'killzone';
    if (this.mapId === 'jaegerdark') {
      this.world = buildJaegerDarkWorld(this.renderer);
      this.currentBiome = JAEGERDARK_BIOMES[0];
      this.creatures = [
        createCreature('charizard', [0, 0, -24], { waveScale: 1 }),
        createCreature('lucario',   [-6.5, 0, -6], { waveScale: 1 }),
        createCreature('blastoise', [6.5, 0, -5], { waveScale: 1 }),
        createCreature('venusaur',  [-2, 0, 8], { waveScale: 1 }),
      ];
    } else {
      this.world = buildWorld(this.renderer);
      this.currentBiome = BIOMES[0];
      this._seedShowcaseCreatures();
    }
    document.querySelectorAll('.map-card').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.map === this.mapId);
    });
  }

  _bindEvents() {
    window.addEventListener('resize', () => this.renderer.resize());
    const onFsChange = () => setTimeout(() => this.renderer.resize(), 80);
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);

    document.querySelectorAll('.map-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.mapId === btn.dataset.map) return;
        this._loadMap(btn.dataset.map);
      });
    });

    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      const k = e.code;
      this.keys.add(k);

      if (k === 'KeyM') {
        this.audio.setMute(!this.audio.muted);
        this.hud.toast(this.audio.muted ? 'AUDIO MUTED' : 'AUDIO ACTIVE');
        return;
      }

      if (k === 'KeyP') {
        if (this.mode === 'dex') this._closeDex();
        else if (this.mode === 'playing' || this.mode === 'paused' || this.mode === 'start') this._openDex();
        return;
      }

      if (k === 'Escape') {
        if (this.mode === 'dex') { this._closeDex(); return; }
        if (this.mode === 'lb') { this.hud.showLB(false); this.mode = this.prevMode; return; }
        if (this.mode === 'playing') { this._pause(); return; }
        if (this.mode === 'paused') { this._resume(); return; }
      }

      if (this.mode !== 'playing') return;

      if (k === 'Space') { e.preventDefault(); this.player.requestJump(); }
      if (k === 'KeyC' || k === 'ControlLeft') this.player.requestDash();
      if (k === 'KeyR') this.weapons.startReload(this.audio);
      if (k === 'Digit1') this.weapons.selectWeapon(0);
      if (k === 'Digit2') this.weapons.selectWeapon(1);
      if (k === 'Digit3') this.weapons.selectWeapon(2);
      if (k === 'Digit4') this.weapons.selectWeapon(3);
      if (k === 'KeyB' || k === 'Tab') {
        e.preventDefault();
        const b = this.weapons.cycleBall(1);
        this.hud.toast(`BALL: ${b.name}`);
      }
      if (k === 'KeyG' || k === 'KeyF') {
        const res = this.weapons.throwQuickBall(this.player, this.projectiles, this.particles, this.audio);
        if (res?.fired) this.prog.shots++;
        else if (res?.emptyBall) this.hud.toast('OUT OF SELECTED BALLS — PRESS B', 'warn');
      }
      if (k === 'KeyQ') {
        const res = this.weapons.useNova(this.player, this.creatures, this.particles, this.audio);
        if (res?.used) {
          this.hud.triggerNovaFlash();
          this.hud.toast(`NOVA BLAST! ${res.affected} STUNNED`, 'shiny');
        }
      }
      if (k === 'KeyE' && this.nearSupply) {
        this._useSupplyStation(this.nearSupply);
      }
    });

    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); });

    window.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'playing') return;
      if (e.pointerType === 'touch') return; // Handled cleanly by TouchControls on smartphones!
      if (e.target.closest('button, input, .overlay, .w-slot, .ball-chip, #touch-ui')) return;
      this.audio.unlock();
      if (!this.pointerLocked) {
        try {
          const pl = this.canvas.requestPointerLock?.();
          if (pl && typeof pl.catch === 'function') pl.catch(() => {});
        } catch {}
      }
      if (e.button === 0) {
        this.mouseDown = true;
        this.dragging = true;
        this.weapons.queueFire();
        this._handlePlayerFire();
      }
      if (e.button === 2) { this.rmbDown = true; }
    });
    window.addEventListener('pointerup', (e) => {
      if (e.button === 0) { this.mouseDown = false; this.dragging = false; }
      if (e.button === 2) { this.rmbDown = false; }
    });
    window.addEventListener('blur', () => {
      this.mouseDown = false;
      this.rmbDown = false;
      this.dragging = false;
      this.keys.clear();
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('mousemove', (e) => {
      if (this.mode !== 'playing') return;
      if (this.pointerLocked || this.dragging) {
        this.player.onMouseMove(e.movementX, e.movementY);
      }
    });

    window.addEventListener('wheel', (e) => {
      if (this.mode !== 'playing') return;
      this.weapons.cycleWeapon(e.deltaY > 0 ? 1 : -1);
    }, { passive: true });

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
      if (!this.pointerLocked && this.mode === 'playing') {
        // Don't forcibly break flow on headless browsers that reject pointer lock; allow Esc pause!
      }
    });

    // Make HUD weapon slots, ball chips, ammo readout, and top pills tappable/clickable on mobile & desktop!
    const bindWeaponPick = (el) => {
      let lastTap = 0;
      const pick = (e) => {
        const now = performance.now();
        if (now - lastTap < 120) return;
        lastTap = now;
        e.stopPropagation();
        if (this.mode !== 'playing') return;
        const idx = Number(el.dataset.slot);
        this.weapons.selectWeapon(idx);
        // Immediate visual feedback on mobile tap
        document.querySelectorAll('.w-slot').forEach((s) => s.classList.toggle('active', Number(s.dataset.slot) === idx));
        const w = WEAPONS[idx];
        if (w) this.hud.toast(w.name);
      };
      el.addEventListener('click', pick);
      el.addEventListener('touchstart', (e) => { e.preventDefault(); pick(e); }, { passive: false });
    };
    document.querySelectorAll('.w-slot').forEach(bindWeaponPick);

    document.querySelectorAll('.ball-chip').forEach((el) => {
      let lastTap = 0;
      const pick = (e) => {
        const now = performance.now();
        if (now - lastTap < 120) return;
        lastTap = now;
        e.stopPropagation();
        if (this.mode !== 'playing') return;
        this.weapons.selectBall(el.dataset.ball);
        document.querySelectorAll('.ball-chip').forEach((b) => b.classList.toggle('active', b.dataset.ball === el.dataset.ball));
        this.hud.toast(`ORB: ${el.dataset.ball.toUpperCase()}`);
      };
      el.addEventListener('click', pick);
      el.addEventListener('touchstart', (e) => { e.preventDefault(); pick(e); }, { passive: false });
    });

    // Tapping ammo box on mobile also triggers reload!
    const ammoBox = document.querySelector('.weapon-readout');
    if (ammoBox) {
      ammoBox.addEventListener('touchstart', (e) => {
        if (e.target.closest('.ball-chip')) return;
        if (this.mode !== 'playing') return;
        e.preventDefault();
        e.stopPropagation();
        const started = this.weapons.startReload(this.audio);
        if (started) this.hud.toast('RELOADING...');
      }, { passive: false });
    }

    const bindPill = (sel, fn) => {
      const el = $(sel);
      if (!el) return;
      let lastTap = 0;
      const run = (e) => {
        const now = performance.now();
        if (now - lastTap < 180) return;
        lastTap = now;
        e.stopPropagation();
        fn();
      };
      el.addEventListener('click', run);
      el.addEventListener('touchstart', (e) => { e.preventDefault(); run(e); }, { passive: false });
    };
    bindPill('#pill-dex', () => {
      if (this.mode === 'dex') this._closeDex();
      else this._openDex();
    });
    bindPill('#pill-mute', () => {
      this.audio.setMute(!this.audio.muted);
      this.hud.toast(this.audio.muted ? 'AUDIO MUTED' : 'AUDIO ACTIVE');
    });

    // UI Buttons
    $('#btn-play').onclick = () => this.startGame();
    $('#btn-again').onclick = () => this.startGame();
    $('#btn-resume').onclick = () => this._resume();
    $('#btn-restart-pause').onclick = () => this.startGame();
    $('#btn-dex-start').onclick = () => this._openDex();
    $('#btn-dex-pause').onclick = () => this._openDex();
    $('#btn-dex-close').onclick = () => this._closeDex();
    $('#btn-lb').onclick = () => this._openLB();
    $('#btn-lb-end').onclick = () => this._openLB();
    $('#btn-lb-close').onclick = () => { this.hud.showLB(false); this.mode = this.prevMode; };
    $('#btn-save-score').onclick = () => {
      const name = $('#go-callsign').value.trim() || 'RANGER';
      const list = this.prog.saveScore(name);
      this.hud.renderLeaderboard(list);
      this.hud.toast(`RECORD SAVED: ${name.toUpperCase()}`, 'shiny');
      $('#btn-save-score').disabled = true;
    };
  }

  _openDex() {
    this.prevMode = this.mode;
    this.mode = 'dex';
    document.exitPointerLock?.();
    this.hud.renderDex(this.prog.caughtDex);
    this.hud.showDex(true);
  }
  _closeDex() {
    this.hud.showDex(false);
    this.mode = this.prevMode;
    if (this.mode === 'playing') {
      try {
        const pl = this.canvas.requestPointerLock?.();
        if (pl && typeof pl.catch === 'function') pl.catch(() => {});
      } catch {}
    }
  }
  _openLB() {
    this.prevMode = this.mode;
    this.mode = 'lb';
    this.hud.renderLeaderboard(this.prog.getLeaderboard());
    this.hud.showLB(true);
  }

  _pause() {
    this.mode = 'paused';
    this.touch.resetState();
    document.exitPointerLock?.();
    this.hud.showPause(true);
  }
  _resume() {
    if (this.touch.enabled) this.touch.enterFullscreen();
    this.hud.showPause(false);
    this.mode = 'playing';
    if (!this.touch.enabled) {
      try {
        const pl = this.canvas.requestPointerLock?.();
        if (pl && typeof pl.catch === 'function') pl.catch(() => {});
      } catch {}
    }
  }

  startGame() {
    this.audio.unlock();
    if (this.touch.enabled) this.touch.enterFullscreen();
    const spawnPos = this.mapId === 'jaegerdark' ? [0, 0, 19] : [0, 0, 14];
    this.player.reset(spawnPos, 0);
    this.weapons.reset();
    this.projectiles.clear();
    this.particles.clear();
    this.prog.reset();
    this.creatures = [];
    this.waveClearDelay = 0;
    $('#btn-save-score').disabled = false;

    this.hud.showStart(false);
    this.hud.showPause(false);
    this.hud.showGameOver(false);
    this.hud.showUpgrades(false);
    this.hud.showDex(false);
    this.hud.showLB(false);
    this.hud.showHUD(true);

    this.mode = 'playing';
    try {
      const pl = this.canvas.requestPointerLock?.();
      if (pl && typeof pl.catch === 'function') pl.catch(() => {});
    } catch {}
    this._launchWave(1);
  }

  _launchWave(waveNum) {
    const cfg = this.prog.startWave(waveNum);
    const biome = this.mapId === 'jaegerdark'
      ? JAEGERDARK_BIOMES[cfg.biome % JAEGERDARK_BIOMES.length]
      : BIOMES[cfg.biome];
    this.hud.showBanner(`ROUND ${String(waveNum).padStart(2, '0')} // ${biome.name}`, cfg.title, 3.0);
    if (cfg.boss) {
      this.audio.playBossIntro();
    } else {
      this.audio.playWaveClear();
    }
  }

  _spawnNextCreature() {
    const speciesId = this.prog.pendingSpawns.shift();
    if (!speciesId || !SPECIES[speciesId]) return;
    const sp = SPECIES[speciesId];
    const isBoss = sp.tier === 'boss' || sp.tier === 'legendary';

    // Pick a spawn node near player's current biome (or boss's home biome!)
    let pool = this.world.spawnNodes.filter((n) => n.biome === (isBoss ? BIOMES[this.prog.biomeHint]?.id : this.currentBiome.id) || n.biome === (isBoss ? this.prog.biomeHint : this.currentBiome.env?.biomeIndex));
    if (!pool.length) pool = this.world.spawnNodes;

    // Prefer nodes at comfortable sightline distance (14–36m from player)
    const ranked = pool
      .map((n) => ({ n, d: Math.hypot(n.x - this.player.pos[0], n.z - this.player.pos[2]) }))
      .sort((a, b) => Math.abs(a.d - 22) - Math.abs(b.d - 22));
    const pick = ranked[Math.floor(Math.random() * Math.min(4, ranked.length))].n;

    const jitterX = (Math.random() - 0.5) * 4.5;
    const jitterZ = (Math.random() - 0.5) * 4.5;
    const shiny = !isBoss ? Math.random() < 0.14 : Math.random() < 0.08;
    const c = createCreature(speciesId, [pick.x + jitterX, pick.y, pick.z + jitterZ], {
      waveScale: 1 + (this.prog.wave - 1) * 0.14,
      shiny,
    });
    this.creatures.push(c);

    // Spawn portal energy burst
    const col = TYPE_COLORS[sp.types[0]] || [0.4, 0.9, 1];
    this.particles.ring(c.pos[0], c.pos[1] + 1.0, c.pos[2], shiny ? [1, 0.85, 0.25] : col, 0.4, isBoss ? 8.5 : 4.2, 0.6);
    this.particles.burst(c.pos[0], c.pos[1] + 1.2, c.pos[2], isBoss ? 28 : 14, shiny ? [1, 0.9, 0.35] : col, 7.5, 0.3, 0.55, 2, 0);
    this.audio.playCreatureCry(speciesId, c.pos, isBoss);

    if (shiny) {
      this.hud.showShinyAlert(sp.name);
      this.hud.toast(`★ RARE SHINY ${sp.name.toUpperCase()}!`, 'shiny');
    } else if (isBoss) {
      this.hud.toast(`WARNING: ${sp.name.toUpperCase()} ARRIVED`, 'warn');
    }
  }

  _useSupplyStation(st) {
    st.cooldown = 20;
    this.weapons.refillAll();
    this.weapons.addBalls('standard', 8);
    this.weapons.addBalls('great', 3);
    this.weapons.addBalls('ultra', 1);
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + 45);
    this.player.shield = this.player.maxShield;
    this.particles.ring(st.x, st.y + 0.5, st.z, [0.3, 1.0, 0.65], 0.5, 5.5, 0.5);
    this.audio.playPickup();
    this.hud.toast('RESUPPLIED · +AMMO · +BALLS · +VITALS', 'capture');
  }

  _handlePlayerFire() {
    const res = this.weapons.fire(this.player, this.projectiles, this.creatures, this.particles, this.audio, {
      time: this.time,
      onHit: (c, hitRes, hitPos) => {
        const dmg = hitRes.actualDamage ?? hitRes.damage ?? 0;
        this.prog.hits++;
        this.hud.triggerHitmarker(hitRes.crit, hitRes.eff);
        if (hitRes.crit) this.prog.crits++;
        const lbl = hitRes.crit ? `CRIT ${dmg}` : (hitRes.eff > 1.2 ? `WEAK ${dmg}` : (hitRes.eff < 0.8 ? `${dmg}` : `${dmg}`));
        const kind = hitRes.crit ? 'crit' : (hitRes.eff > 1.2 ? 'weak' : (hitRes.eff < 0.8 ? 'resist' : ''));
        if (hitPos) this.hud.spawnDamagePop(hitPos, lbl, kind);
        if (hitRes.killed) this._onCreatureDefeated(c);
      },
    });
    if (!res?.fired) {
      if (res?.emptyBall) this.hud.toast('OUT OF BALLS — RESUPPLY [E] OR SWITCH [2-4]', 'warn');
      else if (res?.outOfAmmo) this.hud.toast('EMPTY CELL — SWITCH [1-4] OR RESUPPLY [E]', 'warn');
      return;
    }
    this.prog.shots++;
  }

  _onCreatureDefeated(c) {
    this.prog.kills++;
    const base = Math.round(c.species.score * (c.shiny ? 2.5 : 1.0));
    const gained = this.prog.addScore(base, c.species.tier === 'boss' ? 0.75 : 0.3);
    this.player.addEnergy(c.species.tier === 'boss' || c.species.tier === 'legendary' ? 40 : 14);
    this.hud.spawnDamagePop([c.pos[0], c.pos[1] + 2.0, c.pos[2]], `+${gained}`, 'crit');
    if (c.species.tier === 'boss' || c.species.tier === 'legendary') {
      this.weapons.addBalls('ultra', 2);
      this.hud.toast(`${c.species.name.toUpperCase()} NEUTRALIZED! +2 ULTRA`, 'shiny');
    }
  }

  _onCreatureCaptured(c, ballType) {
    this.prog.captures++;
    this.prog.caughtDex.add(c.species.id);
    if (c.shiny) this.prog.shinyCount++;
    const bonus = Math.round(c.species.score * 2.2 * (c.shiny ? 3.0 : 1.0));
    const gained = this.prog.addScore(bonus, 0.85);
    this.player.triggerCaptureFlash(1.0);
    this.player.addEnergy(28);
    this.hud.triggerCaptureFlash();
    this.hud.toast(
      `${c.shiny ? '★ SHINY ' : ''}CAUGHT ${c.species.name.toUpperCase()}! +${gained}`,
      c.shiny ? 'shiny' : 'capture'
    );
    // Small reward drop on capture
    if (c.species.tier === 'boss' || c.species.tier === 'legendary') {
      this.weapons.addBalls('master', 1);
      this.hud.toast('BOSS CAPTURE BONUS: +1 MASTER BALL!', 'shiny');
    }
  }

  _onEnemyAttack(c, attackMode, aimDir, damage) {
    const sp = c.species;
    const col = TYPE_COLORS[sp.types[0]] || [1, 0.4, 0.1];
    const origin = [c.pos[0], c.pos[1] + sp.scale * 1.15, c.pos[2]];

    if (attackMode === 'scythe_charge') {
      // Melee slash hit check
      if (v3Dist(c.pos, this.player.pos) < c.radius + 3.0) {
        const knock = v3Norm([this.player.pos[0] - c.pos[0], 0, this.player.pos[2] - c.pos[2]]);
        this.player.takeDamage(damage, knock);
        this.audio.playPlayerHurt();
      }
      return;
    }

    this.audio.playCreatureCry(sp.id, c.pos, true);
    const speed = sp.tier === 'legendary' ? 24 : (sp.tier === 'boss' ? 22 : 18);
    const volley = sp.tier === 'legendary' ? 3 : (sp.tier === 'boss' && c.phase >= 2 ? 3 : 1);

    for (let i = 0; i < volley; i++) {
      const spread = volley === 1 ? 0 : (i - 1) * 0.16;
      const ca = Math.cos(spread), sa = Math.sin(spread);
      const dx = aimDir[0] * ca - aimDir[2] * sa;
      const dz = aimDir[0] * sa + aimDir[2] * ca;
      this.projectiles.spawnEnemyProjectile(origin, [dx, aimDir[1], dz], speed, {
        damage: volley > 1 ? damage * 0.72 : damage,
        type: sp.types[0],
        color: col,
        radius: sp.tier === 'boss' || sp.tier === 'legendary' ? 0.52 : 0.34,
        homing: sp.tier === 'legendary' ? 1.1 : 0,
        sourceId: c.id,
      });
    }
  }

  _update(dt) {
    this.time += dt;
    this.fpsSmooth = this.fpsSmooth * 0.92 + (1 / Math.max(dt, 0.001)) * 0.08;
    this.fps = this.fpsSmooth;

    if (this.mode === 'start') {
      // Sweeping cinematic live camera around the selected map
      this.orbitAngle += dt * 0.14;
      for (const c of this.creatures) {
        c.animTime += dt;
      }
      const r = this.mapId === 'jaegerdark' ? 24 : 18;
      const h = this.mapId === 'jaegerdark' ? 9.5 : 5.2;
      const camPos = [Math.sin(this.orbitAngle) * r, h + Math.sin(this.orbitAngle * 1.7) * 0.9, Math.cos(this.orbitAngle) * r];
      const env = this.mapId === 'jaegerdark' ? JAEGERDARK_ENV : blendEnv(0, 0, this.time);
      this.particles.update(dt, camPos, env.weather);
      return;
    }

    if (this.mode !== 'playing') return;

    // Input vector (combines desktop keyboard AND mobile analog joystick seamlessly!)
    const input = {
      forward: this.keys.has('KeyW'),
      back: this.keys.has('KeyS'),
      left: this.keys.has('KeyA'),
      right: this.keys.has('KeyD'),
      sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touch.sprinting,
      crouch: this.keys.has('KeyC') || this.keys.has('ControlLeft'),
      ads: this.rmbDown,
    };
    if (this.touch.enabled && (Math.abs(this.touch.moveX) > 0.04 || Math.abs(this.touch.moveZ) > 0.04)) {
      input.x = this.touch.moveX;
      input.z = this.touch.moveZ;
    }
    // Optional arrow-key look fallback (handy on trackpads or when pointer lock is unavailable)
    const turnSpd = 2.1;
    if (this.keys.has('ArrowLeft')) this.player.yaw += turnSpd * dt;
    if (this.keys.has('ArrowRight')) this.player.yaw -= turnSpd * dt;
    if (this.keys.has('ArrowUp')) this.player.pitch = clamp(this.player.pitch + 1.4 * dt, -1.42, 1.42);
    if (this.keys.has('ArrowDown')) this.player.pitch = clamp(this.player.pitch - 1.4 * dt, -1.42, 1.42);

    const hitStopScale = this.player.hitStop > 0 ? 0.25 : 1.0;
    const gdt = dt * hitStopScale;

    this.player.update(dt, input, this.world, this.audio);
    this.currentBiome = this.mapId === 'jaegerdark'
      ? getJaegerDarkBiomeAt(this.player.pos[0], this.player.pos[2])
      : getBiomeAt(this.player.pos[0], this.player.pos[2]);
    this.weapons.update(dt, this.player, this.creatures);
    this.prog.updateCombo(dt);

    // Continuous fire while LMB held OR buffered rapid click!
    if (this.mouseDown || this.weapons.fireBuffer > 0) this._handlePlayerFire();

    // Audio HRTF listener & adaptive music intensity
    this.audio.updateListener(this.player.pos, this.player.yaw, this.player.pitch);
    const activeCount = this.creatures.filter((c) => c.state !== 'dead' && c.state !== 'captured').length;
    const bossAlive = this.creatures.some((c) => (c.species.tier === 'boss' || c.species.tier === 'legendary') && c.state !== 'dead' && c.state !== 'captured');
    const bIdx = this.currentBiome?.env?.biomeIndex ?? BIOMES.indexOf(this.currentBiome);
    this.audio.setBiome(bIdx >= 0 ? bIdx : 0, bossAlive, clamp(activeCount / 6, 0.22, 1.0));

    // Wave spawning
    if (this.prog.waveState === 'active') {
      if (this.prog.pendingSpawns.length > 0 && activeCount < 8) {
        this.prog.spawnTimer -= gdt;
        if (this.prog.spawnTimer <= 0) {
          this._spawnNextCreature();
          this.prog.spawnTimer = Math.max(0.85, 2.1 - this.prog.wave * 0.1);
        }
      } else if (this.prog.pendingSpawns.length === 0 && activeCount === 0 && this.projectiles.captures.length === 0) {
        this.waveClearDelay += dt;
        if (this.waveClearDelay > 1.4) {
          this.waveClearDelay = 0;
          this.audio.playWaveClear();
          const choices = this.prog.rollUpgradeChoices();
          document.exitPointerLock?.();
          this.mode = 'upgrade';
          this.hud.openUpgradePicker(this.prog.wave, choices, (pickedId) => {
            this.prog.applyUpgrade(pickedId, this.player, this.weapons);
            this.mode = 'playing';
            this.canvas.requestPointerLock?.();
            this._launchWave(this.prog.wave + 1);
          });
          return;
        }
      }
    }

    // Update creatures AI
    const aiCtx = {
      playerPos: this.player.pos,
      time: this.time,
      creatures: this.creatures,
      world: this.world,
      particles: this.particles,
      onAttack: (c, mode, dir, dmg) => this._onEnemyAttack(c, mode, dir, dmg),
      onFootstep: () => {},
      onBossPhase: (c, phase) => {
        this.hud.toast(`${c.species.name.toUpperCase()} — PHASE ${phase} ENRAGED!`, 'warn');
        this.audio.playBossIntro();
      },
    };
    for (const c of this.creatures) {
      updateCreature(c, gdt, aiCtx);
    }

    // Prune fully dead/captured creatures after short fade
    this.creatures = this.creatures.filter((c) => {
      if (c.state === 'captured') return false;
      if (c.state === 'dead') return (c.stateTimer || 0) < 0.7;
      return true;
    });

    // Update projectiles & shaking Poké Balls
    this.projectiles.update(gdt, {
      world: this.world,
      creatures: this.creatures,
      player: this.player,
      particles: this.particles,
      audio: this.audio,
      time: this.time,
      onHit: (c, res, hitPos) => {
        const dmg = res.actualDamage ?? res.damage ?? 0;
        this.prog.hits++;
        this.hud.triggerHitmarker(res.crit, res.eff);
        this.player.addEnergy(res.crit ? 8 : 4);
        if (res.crit) this.prog.crits++;
        const lbl = res.crit ? `CRIT ${dmg}` : (res.eff > 1.2 ? `WEAK ${dmg}` : `${dmg}`);
        this.hud.spawnDamagePop(hitPos, lbl, res.crit ? 'crit' : (res.eff > 1.2 ? 'weak' : ''));
        if (res.killed) this._onCreatureDefeated(c);
      },
      onCaptureSuccess: (c, bt) => this._onCreatureCaptured(c, bt),
      onCaptureFail: (c) => this.hud.toast(`${c.species.name.toUpperCase()} BROKE FREE!`, 'warn'),
      onPlayerHit: (dmg, knock) => {
        this.player.takeDamage(dmg, knock);
        this.audio.playPlayerHurt();
      },
    });

    // Supply station cooldowns & proximity prompt
    this.nearSupply = null;
    for (const st of this.world.supplyStations) {
      if (st.cooldown > 0) st.cooldown = Math.max(0, st.cooldown - dt);
      if (st.cooldown <= 0 && Math.hypot(st.x - this.player.pos[0], st.z - this.player.pos[2]) < 4.2) {
        this.nearSupply = st;
      }
    }

    // Weather particles around player (lighter density on mobile GPUs for silky 60 FPS)
    const env = this.mapId === 'jaegerdark' ? JAEGERDARK_ENV : blendEnv(this.player.pos[0], this.player.pos[2], this.time);
    const weather = this.touch.enabled
      ? { ...env.weather, rate: Math.max(4, Math.floor((env.weather?.rate ?? 16) * 0.45)) }
      : env.weather;
    this.particles.update(dt, this.player.pos, weather);
    this.touch.setNovaReady(this.player.energy >= 99.5);
    this.touch.setUseVisible(Boolean(this.nearSupply));

    // Player defeated?
    if (this.player.hp <= 0) {
      this.mode = 'gameover';
      this.touch.resetState();
      document.exitPointerLock?.();
      this.hud.updateGameOver(this.prog);
      this.hud.showHUD(false);
      this.hud.showGameOver(true);
    }
  }

  _render() {
    if (!this.renderer.ready) return;
    const aspect = this.renderer.width / this.renderer.height;

    let camera, env, postFx;
    if (this.mode === 'start') {
      const r = this.mapId === 'jaegerdark' ? 24 : 18;
      const h = this.mapId === 'jaegerdark' ? 9.5 : 5.2;
      const camPos = [Math.sin(this.orbitAngle) * r, h + Math.sin(this.orbitAngle * 1.7) * 0.9, Math.cos(this.orbitAngle) * r];
      const view = m4LookAt(camPos, this.mapId === 'jaegerdark' ? [0, 3.0, -8] : [0, 2.2, -2], [0, 1, 0]);
      const proj = m4Perspective(62 * Math.PI / 180, aspect, 0.15, 280);
      camera = { pos: camPos, view, proj };
      env = this.mapId === 'jaegerdark' ? JAEGERDARK_ENV : blendEnv(0, 0, this.time);
      postFx = { damage: 0, hit: 0, capture: 0, speed: 0 };
    } else {
      camera = this.player.getCamera(aspect);
      env = this.mapId === 'jaegerdark' ? JAEGERDARK_ENV : blendEnv(camera.pos[0], camera.pos[2], this.time);
      postFx = this.player.getPostFx();
    }

    this.renderer.beginFrame();
    if (this.mapId === 'jaegerdark') {
      updateJaegerDarkDynamic(this.renderer, this.world, this.time, camera.pos);
    } else {
      updateWorldDynamic(this.renderer, this.world, this.time, camera.pos);
    }

    for (const c of this.creatures) {
      renderCreature(this.renderer, c, this.time);
    }
    this.projectiles.render(this.renderer, this.time);

    if (this.mode === 'playing' || this.mode === 'paused' || this.mode === 'upgrade') {
      renderViewmodel(this.renderer, this.player, this.weapons, this.time);
    }

    this.renderer.render(camera, env, this.particles, postFx, this.time);

    if (this.mode === 'playing') {
      const vp = m4Mul(camera.proj, camera.view, m4Create());
      this.hud.update(1 / 60, {
        fps: this.fps,
        biome: this.currentBiome,
        player: this.player,
        weaponMgr: this.weapons,
        prog: this.prog,
        creatures: this.creatures,
        supplyStations: this.world.supplyStations,
        vp,
        viewW: this.renderer.width,
        viewH: this.renderer.height,
        nearSupply: this.nearSupply,
        muted: this.audio.muted,
      });
    }
  }

  _loop(now) {
    const dt = clamp((now - this.lastFrame) / 1000, 0.001, 0.05);
    this.lastFrame = now;
    this._update(dt);
    this._render();
    requestAnimationFrame((t) => this._loop(t));
  }

  _exposeDebug() {
    window.__GAME__ = {
      getState: () => ({
        mode: this.mode,
        fps: Math.round(this.fps),
        drawCalls: this.renderer.drawCalls,
        instances: this.renderer.instanceCount,
        biome: this.currentBiome.name,
        pos: [...this.player.pos],
        wave: this.prog.wave,
        score: this.prog.score,
        creatures: this.creatures.map((c) => ({ id: c.species.id, hp: Math.round(c.hp), state: c.state, shiny: c.shiny })),
      }),
      teleport: (x, z, yaw = 0, pitch = -0.05) => {
        this.player.pos = [x, this.world.getGroundHeight(x, z), z];
        this.player.vel = [0, 0, 0];
        this.player.yaw = yaw;
        this.player.pitch = pitch;
      },
      spawn: (speciesId, x, z, shiny = false) => {
        const c = createCreature(speciesId, [x, this.world.getGroundHeight(x, z), z], { shiny });
        this.creatures.push(c);
        return c;
      },
      selectWeapon: (i) => this.weapons.selectWeapon(i),
      fireOnce: () => this._handlePlayerFire(),
      throwBall: () => this.weapons.throwQuickBall(this.player, this.projectiles, this.particles, this.audio),
      giveEnergy: () => { this.player.energy = 100; },
      start: () => this.startGame(),
    };
  }
}

const game = new Game();
game.init();
