// HUD, Tactical Radar Minimap, Floating Damage Popups, Boss Bar, Field Log & Overlays

import { projectToScreen, clamp } from '../core/math.js';
import { BIOMES } from '../world/biomes.js';
import { SPECIES, TYPE_LABELS } from '../creatures/species.js';
import { WEAPONS, BALL_TYPES } from '../player/weapons.js';

const $ = (s) => document.querySelector(s);

export class HUDController {
  constructor() {
    this.radar = $('#radar');
    this.rctx = this.radar.getContext('2d');
    this.worldLayer = $('#world-layer');
    this.pops = []; // { el, x, y, z, vy, life, maxLife }
    this.hitTimer = 0;
    this.bannerTimer = 0;
    this.shinyTimer = 0;
    this.captureFlash = 0;
    this.novaFlash = 0;
    this.plates = [];
  }

  showHUD(v) { $('#hud').classList.toggle('hidden', !v); }
  showStart(v) { $('#start-screen').classList.toggle('hidden', !v); }
  showPause(v) { $('#pause-screen').classList.toggle('hidden', !v); }
  showGameOver(v) { $('#gameover-screen').classList.toggle('hidden', !v); }
  showUpgrades(v) { $('#upgrade-screen').classList.toggle('hidden', !v); }
  showDex(v) { $('#dex-screen').classList.toggle('hidden', !v); }
  showLB(v) { $('#lb-screen').classList.toggle('hidden', !v); }

  showGpuError(msg) {
    const el = $('#gpu-error');
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  toast(text, kind = '') {
    const stack = $('#toast-stack');
    const div = document.createElement('div');
    div.className = `toast ${kind}`;
    div.textContent = text;
    stack.appendChild(div);
    while (stack.children.length > 4) stack.removeChild(stack.firstChild);
    setTimeout(() => {
      div.style.transition = 'opacity 0.25s, transform 0.25s';
      div.style.opacity = '0';
      div.style.transform = 'translateY(-6px)';
      setTimeout(() => div.remove(), 260);
    }, 2200);
  }

  showBanner(kicker, title, dur = 2.8) {
    $('#banner-kicker').textContent = kicker;
    $('#banner-title').textContent = title;
    $('#banner').classList.remove('hidden');
    this.bannerTimer = dur;
  }

  showShinyAlert(name) {
    $('#shiny-text').textContent = `RARE SHINY ${name.toUpperCase()} DETECTED!`;
    $('#shiny-alert').classList.remove('hidden');
    this.shinyTimer = 4.2;
  }

  triggerHitmarker(crit = false, eff = 1.0) {
    const hm = $('#hitmarker');
    hm.className = crit ? 'crit' : (eff > 1.2 ? 'weak' : '');
    hm.style.opacity = '1';
    this.hitTimer = 0.14;
  }

  triggerCaptureFlash() { this.captureFlash = 1.0; }
  triggerNovaFlash() { this.novaFlash = 1.0; }

  spawnDamagePop(worldPos, text, kind = '') {
    const el = document.createElement('div');
    el.className = `dmg-pop ${kind}`;
    el.textContent = text;
    this.worldLayer.appendChild(el);
    this.pops.push({
      el,
      x: worldPos[0] + (Math.random() - 0.5) * 0.55,
      y: worldPos[1] + 0.3,
      z: worldPos[2] + (Math.random() - 0.5) * 0.55,
      vy: 1.9,
      life: 0,
      maxLife: kind === 'crit' ? 0.95 : 0.72,
    });
  }

  openUpgradePicker(waveNum, choices, onPick) {
    $('#upg-wave').textContent = String(waveNum).padStart(2, '0');
    const grid = $('#upgrade-cards');
    grid.innerHTML = '';
    for (const c of choices) {
      const btn = document.createElement('button');
      btn.className = 'upg-card';
      btn.innerHTML = `<span class="upg-tag" style="color:${c.color}">${c.tag}</span><h3>${c.title}</h3><p>${c.desc}</p>`;
      btn.onclick = () => {
        this.showUpgrades(false);
        onPick(c.id);
      };
      grid.appendChild(btn);
    }
    this.showUpgrades(true);
  }

  renderDex(caughtSet) {
    const grid = $('#dex-grid');
    grid.innerHTML = '';
    for (const sp of Object.values(SPECIES)) {
      const caught = caughtSet.has(sp.id);
      const card = document.createElement('div');
      card.className = `dex-card ${caught ? 'caught' : ''}`;
      const types = sp.types.map((t) => TYPE_LABELS[t] || t).join(' / ');
      card.innerHTML = `
        <div class="dx-top"><span>${sp.code}</span><span>${sp.tier.toUpperCase()}</span></div>
        <h4>${sp.name}</h4>
        <div style="font-size:10px;color:#cbd6de;margin-bottom:3px">${types}</div>
        <div class="dx-weak">WEAK: ${sp.weakHint}</div>
        <div class="dx-status">${caught ? '✓ CONTAINED' : 'UNCAUGHT'}</div>
      `;
      grid.appendChild(card);
    }
  }

  renderLeaderboard(list) {
    const el = $('#lb-list');
    if (!list.length) {
      el.innerHTML = '<div style="padding:18px;text-align:center;color:#8ea3b0;font-size:11px">No records saved yet. Deploy and set the first high score!</div>';
      return;
    }
    el.innerHTML = list.map((r, i) => `
      <div class="lb-row">
        <b>#${i + 1}</b>
        <div>${r.name} <small style="color:#789;font-size:9px">W${r.wave} · ${r.captures} CAP</small></div>
        <span>${Number(r.score).toLocaleString()}</span>
        <span>${r.shiny ? '★' + r.shiny : ''}</span>
      </div>
    `).join('');
  }

  updateGameOver(prog) {
    const rank = prog.getRank();
    $('#go-rank').textContent = rank.tier;
    $('#go-rank-lbl').textContent = rank.label;
    $('#go-score').textContent = prog.score.toLocaleString();
    $('#go-wave').textContent = prog.wave;
    $('#go-caps').textContent = prog.captures;
    $('#go-kills').textContent = prog.kills;
    $('#go-shiny').textContent = prog.shinyCount;
    const acc = prog.shots > 0 ? Math.round((prog.hits / prog.shots) * 100) : 0;
    $('#go-acc').textContent = `${acc}%`;
  }

  update(dt, state) {
    const { fps, biome, player, weaponMgr, prog, creatures, supplyStations, vp, viewW, viewH, nearSupply, muted } = state;

    // Timers
    if (this.hitTimer > 0) {
      this.hitTimer -= dt;
      if (this.hitTimer <= 0) $('#hitmarker').style.opacity = '0';
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) $('#banner').classList.add('hidden');
    }
    if (this.shinyTimer > 0) {
      this.shinyTimer -= dt;
      if (this.shinyTimer <= 0) $('#shiny-alert').classList.add('hidden');
    }
    if (this.captureFlash > 0) {
      this.captureFlash = Math.max(0, this.captureFlash - dt * 2.2);
      $('#capture-flash').style.opacity = String(this.captureFlash);
    }
    if (this.novaFlash > 0) {
      this.novaFlash = Math.max(0, this.novaFlash - dt * 1.8);
      $('#nova-flash').style.opacity = String(this.novaFlash);
    }

    $('#dmg-vignette').style.opacity = String(clamp(player.damageFlash * 0.9, 0, 0.9));

    // Top-left
    $('#hud-fps').textContent = `${Math.round(fps)} FPS`;
    $('#hud-biome').textContent = biome.name;
    $('#hud-biome-code').textContent = biome.code;
    $('#hud-dex').textContent = `${prog.caughtDex.size}/${Object.keys(SPECIES).length}`;
    $('#hud-audio').textContent = muted ? 'MUTE' : 'SFX';

    // Top-right
    $('#hud-wave').textContent = String(prog.wave).padStart(2, '0');
    const alive = creatures.filter((c) => c.state !== 'dead' && c.state !== 'captured').length + prog.pendingSpawns.length;
    $('#hud-remaining').textContent = String(alive);
    $('#hud-score').textContent = String(prog.score).padStart(6, '0');
    if (prog.combo > 1.01) {
      $('#combo-wrap').classList.remove('hidden');
      $('#hud-combo').textContent = `x${prog.combo.toFixed(1)}`;
      $('#combo-fill').style.width = `${clamp((prog.comboTimer / 5.5) * 100, 0, 100)}%`;
    } else {
      $('#combo-wrap').classList.add('hidden');
    }

    // Boss bar
    const boss = creatures.find((c) => (c.species.tier === 'boss' || c.species.tier === 'legendary') && c.state !== 'dead' && c.state !== 'captured');
    if (boss) {
      $('#boss-bar').classList.remove('hidden');
      const pct = clamp((boss.hp / boss.maxHp) * 100, 0, 100);
      $('#boss-tier').textContent = boss.species.tier === 'legendary' ? '★ LEGENDARY ANOMALY' : 'APEX BOSS';
      $('#boss-name').textContent = (boss.shiny ? 'SHINY ' : '') + boss.species.name.toUpperCase();
      $('#boss-hp-txt').textContent = `${Math.ceil(pct)}%`;
      $('#boss-fill').style.width = `${pct}%`;
      $('#boss-lag').style.width = `${pct}%`;
      $('#boss-sub').textContent = `WEAK TO: ${boss.species.weakHint}`;
    } else {
      $('#boss-bar').classList.add('hidden');
    }

    // Bottom-left vitals & Nova
    const sPct = clamp((player.shield / player.maxShield) * 100, 0, 100);
    const hPct = clamp((player.hp / player.maxHp) * 100, 0, 100);
    $('#shield-fill').style.width = `${sPct}%`;
    $('#shield-val').textContent = Math.ceil(player.shield);
    $('#hp-fill').style.width = `${hPct}%`;
    $('#hp-fill').classList.toggle('low', hPct < 30);
    $('#hp-val').textContent = Math.ceil(player.hp);
    $('#stam-fill').style.width = `${clamp(player.stamina, 0, 100)}%`;
    $('#stam-tag').textContent = player.dashCooldown > 0 ? 'COOL' : 'READY';

    const nPct = clamp(player.energy, 0, 100);
    $('#nova-pct').textContent = `${Math.floor(nPct)}%`;
    $('#nova-ring').style.strokeDashoffset = String(125.6 * (1 - nPct / 100));
    $('#nova-badge').classList.toggle('ready', nPct >= 99.5);

    // Bottom-right weapons & balls
    const w = WEAPONS[weaponMgr.index];
    $('#hud-w-name').textContent = w.name;
    $('#hud-w-type').textContent = w.id === 'capture_launcher' ? 'CAPTURE' : (w.element || TYPE_LABELS[w.type] || w.type);
    if (w.id === 'capture_launcher') {
      const b = BALL_TYPES[weaponMgr.ballIndex];
      $('#hud-ammo').textContent = weaponMgr.ballCounts[b.id] ?? 0;
      $('#hud-reserve').textContent = `${b.name.toUpperCase()}`;
    } else {
      const st = weaponMgr.ammo[weaponMgr.index];
      $('#hud-ammo').textContent = st?.mag ?? 0;
      $('#hud-reserve').textContent = `/ ${st?.reserve ?? 0}`;
    }
    $('#hud-reload-tag').classList.toggle('hidden', !weaponMgr.reloading);

    document.querySelectorAll('.w-slot').forEach((el) => {
      el.classList.toggle('active', Number(el.dataset.slot) === weaponMgr.index);
    });
    const curBallId = BALL_TYPES[weaponMgr.ballIndex].id;
    document.querySelectorAll('.ball-chip').forEach((el) => {
      el.classList.toggle('active', el.dataset.ball === curBallId);
    });
    for (const bt of BALL_TYPES) {
      const node = document.getElementById(`b-${bt.id}`);
      if (node) node.textContent = weaponMgr.ballCounts[bt.id] ?? 0;
    }

    // Supply prompt
    $('#interact-prompt').classList.toggle('hidden', !nearSupply);

    // Crosshair spread
    const speed = Math.hypot(player.vel[0], player.vel[2]);
    $('#crosshair').classList.toggle('spread', speed > 6 || weaponMgr.recoil > 0.25);

    // Update floating damage pops (world -> screen)
    const cssW = window.innerWidth;
    const cssH = window.innerHeight;
    let pw = 0;
    for (let i = 0; i < this.pops.length; i++) {
      const p = this.pops[i];
      p.life += dt;
      if (p.life >= p.maxLife) { p.el.remove(); continue; }
      p.y += p.vy * dt;
      p.vy *= 0.92;
      const scr = projectToScreen(vp, [p.x, p.y, p.z], cssW, cssH);
      if (scr && scr.onScreen) {
        p.el.style.display = 'block';
        p.el.style.left = `${scr.x}px`;
        p.el.style.top = `${scr.y}px`;
        p.el.style.opacity = String(1 - Math.pow(p.life / p.maxLife, 1.8));
      } else {
        p.el.style.display = 'none';
      }
      this.pops[pw++] = p;
    }
    this.pops.length = pw;

    // Update compact floating enemy HP plates (nearest 8 visible non-boss enemies)
    const visibleEnemies = creatures
      .filter((c) => c.state !== 'dead' && c.state !== 'captured' && c.species.tier !== 'legendary' && c.species.tier !== 'boss')
      .map((c) => ({ c, d: Math.hypot(c.pos[0] - player.pos[0], c.pos[2] - player.pos[2]) }))
      .filter((o) => o.d < 36)
      .sort((a, b) => a.d - b.d)
      .slice(0, 8);

    while (this.plates.length < visibleEnemies.length) {
      const el = document.createElement('div');
      el.className = 'enemy-plate';
      el.innerHTML = `<div class="enemy-plate-name"></div><div class="enemy-hp-bar"><i></i></div><div class="enemy-tag"></div>`;
      this.worldLayer.appendChild(el);
      this.plates.push(el);
    }
    let catchHint = '';
    for (let i = 0; i < this.plates.length; i++) {
      const el = this.plates[i];
      if (i >= visibleEnemies.length) { el.style.display = 'none'; continue; }
      const { c } = visibleEnemies[i];
      const topPos = [c.pos[0], c.pos[1] + c.species.scale * 2.15 + 0.35, c.pos[2]];
      const scr = projectToScreen(vp, topPos, cssW, cssH);
      if (!scr || !scr.onScreen) { el.style.display = 'none'; continue; }
      el.style.display = 'flex';
      el.style.left = `${scr.x}px`;
      el.style.top = `${scr.y}px`;
      const nameEl = el.children[0];
      nameEl.textContent = (c.shiny ? '★ ' : '') + c.species.name.toUpperCase();
      nameEl.className = `enemy-plate-name ${c.shiny ? 'shiny' : ''}`;
      const bar = el.children[1];
      const hpPct = clamp((c.hp / c.maxHp) * 100, 0, 100);
      bar.children[0].style.width = `${hpPct}%`;
      bar.className = `enemy-hp-bar ${c.state === 'dazed' || hpPct < 35 ? 'dazed' : ''}`;
      const tag = el.children[2];
      tag.textContent = c.state === 'dazed' ? 'DAZED · CATCH!' : (hpPct < 35 ? 'LOW HP · [G] ORB' : '');
      if (Math.hypot(scr.x - cssW * 0.5, scr.y - cssH * 0.5) < 95 && hpPct < 45) {
        catchHint = '[G] LAUNCH CAPTURE ORB';
      }
    }
    $('#ch-status').textContent = catchHint;
    $('#crosshair').classList.toggle('catch-ready', !!catchHint);

    // Draw tactical radar minimap
    this._drawRadar(player, creatures, supplyStations);
  }

  _drawRadar(player, creatures, supplyStations) {
    const ctx = this.rctx;
    const w = this.radar.width, h = this.radar.height, cx = w * 0.5, cy = h * 0.5;
    ctx.clearRect(0, 0, w, h);

    // Biome colors on radar
    const scale = 0.85; // px per meter
    ctx.save();
    ctx.translate(cx, cy);
    for (const b of BIOMES) {
      const dx = (b.center[0] - player.pos[0]) * scale;
      const dz = (b.center[1] - player.pos[2]) * scale;
      ctx.beginPath();
      ctx.arc(dx, dz, b.radius * scale * 0.65, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 31, 61, 0.10)';
      ctx.fill();
    }

    // Supply stations (gold squares)
    for (const s of supplyStations || []) {
      const dx = (s.x - player.pos[0]) * scale;
      const dz = (s.z - player.pos[2]) * scale;
      if (Math.hypot(dx, dz) > cx - 6) continue;
      ctx.fillStyle = s.cooldown > 0 ? 'rgba(255,224,51,0.32)' : '#ffe033';
      ctx.fillRect(dx - 3, dz - 3, 6, 6);
    }

    // Targets (crimson = normal, gold = shiny, large magenta = Charizard boss)
    for (const c of creatures) {
      if (c.state === 'dead' || c.state === 'captured') continue;
      let dx = (c.pos[0] - player.pos[0]) * scale;
      let dz = (c.pos[2] - player.pos[2]) * scale;
      const dist = Math.hypot(dx, dz);
      if (dist > cx - 7) {
        const f = (cx - 7) / dist;
        dx *= f; dz *= f;
      }
      ctx.beginPath();
      const isBoss = c.species.tier === 'boss' || c.species.tier === 'legendary';
      ctx.arc(dx, dz, isBoss ? 5.2 : (c.shiny ? 4.2 : 3.2), 0, Math.PI * 2);
      ctx.fillStyle = c.shiny ? '#ffe033' : (isBoss ? '#ff6a00' : '#ff1f3d');
      ctx.fill();
    }

    // Player view cone + arrow
    ctx.rotate(-player.yaw);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 24, -Math.PI * 0.5 - 0.45, -Math.PI * 0.5 + 0.45);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 106, 0, 0.2)';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fillStyle = '#ffe033';
    ctx.fill();
    ctx.restore();
  }
}
