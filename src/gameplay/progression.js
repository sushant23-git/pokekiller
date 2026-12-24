// Wave Director, Arcade Scoring, Upgrades, Pokédex Tracking & localStorage Leaderboard

import { BIOMES } from '../world/biomes.js';

export const UPGRADES = [
  { id: 'dmg',    title: 'OVERCLOCKED COILS',  desc: '+20% Elemental Damage',       tag: 'OFFENSE', color: '#ff8a3d' },
  { id: 'rate',   title: 'RAPID CAPACITORS',   desc: '+18% Fire Rate & Reload',     tag: 'OFFENSE', color: '#ffd93d' },
  { id: 'shield', title: 'AEGIS PLATING',      desc: '+30 Max Shield & Full Heal',  tag: 'DEFENSE', color: '#38d9ff' },
  { id: 'balls',  title: 'ULTRA SUPPLY DROP',  desc: '+4 Ultra · +1 Master Ball',   tag: 'CAPTURE', color: '#c77dff' },
  { id: 'crit',   title: 'NEURAL OPTICS',      desc: '+35% Weakspot Crit Bonus',    tag: 'PRECISION', color: '#6eff8a' },
  { id: 'ammo',   title: 'EXPANDED CELLS',     desc: '+35% Mag & Max Ammo Capacity', tag: 'UTILITY', color: '#78b4ff' },
];

export const WAVE_TABLE = [
  { biome: 0, title: 'FIRST BLOOD',          spawns: ['lucario', 'blastoise', 'venusaur'] },
  { biome: 1, title: 'OVERGROWN SLAUGHTER',  spawns: ['venusaur', 'venusaur', 'blastoise', 'lucario'] },
  { biome: 2, title: 'CRYSTAL AMBUSH',       spawns: ['lucario', 'lucario', 'blastoise', 'venusaur'] },
  { biome: 3, title: 'CHARIZARD INFERNO',    spawns: ['charizard', 'lucario', 'blastoise', 'venusaur'], boss: 'charizard' },
  { biome: 4, title: 'APEX EXTINCTION',      spawns: ['charizard', 'blastoise', 'venusaur', 'lucario', 'lucario'], boss: 'charizard' },
];

const LB_KEY = 'pokekiller_leaderboard_v1';

export class ProgressionManager {
  constructor() {
    this.reset();
  }

  reset() {
    this.wave = 1;
    this.score = 0;
    this.combo = 1.0;
    this.bestCombo = 1.0;
    this.comboTimer = 0;
    this.captures = 0;
    this.kills = 0;
    this.shinyCount = 0;
    this.crits = 0;
    this.shots = 0;
    this.hits = 0;
    this.caughtDex = new Set();
    this.waveState = 'idle'; // 'idle' | 'active' | 'upgrade' | 'boss_intro'
    this.pendingSpawns = [];
    this.spawnTimer = 0;
    this.bossIntroTimer = 0;
    this.activeBoss = null;
    this.upgradeChoices = [];
    this.biomeHint = 0;
    this.waveTitle = 'CONTAINMENT BREACH';
    this.waveTotal = 0;
  }

  getWaveConfig(waveNum) {
    if (waveNum <= WAVE_TABLE.length) return WAVE_TABLE[waveNum - 1];
    const cycle = (waveNum - 1) % WAVE_TABLE.length;
    const base = WAVE_TABLE[cycle];
    const pool = ['lucario', 'blastoise', 'venusaur', 'charizard'];
    const spawns = [...base.spawns];
    const extraCount = Math.min(6, Math.floor((waveNum - 4) * 1.1));
    for (let i = 0; i < extraCount; i++) {
      spawns.push(pool[(waveNum + i) % pool.length]);
    }
    const boss = 'charizard';
    if (!spawns.includes(boss)) spawns.unshift(boss);
    return {
      biome: base.biome,
      title: `${BIOMES[base.biome].name} // TIER ${waveNum}`,
      spawns,
      boss,
    };
  }

  startWave(waveNum) {
    this.wave = waveNum;
    const cfg = this.getWaveConfig(waveNum);
    this.biomeHint = cfg.biome;
    this.waveTitle = cfg.title;
    this.pendingSpawns = [...cfg.spawns];
    this.waveTotal = cfg.spawns.length;
    this.spawnTimer = 0.6;
    this.waveState = 'active';
    this.activeBoss = null;
    return cfg;
  }

  updateCombo(dt) {
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 1.0;
    }
  }

  addScore(basePts, bumpCombo = 0.25) {
    this.combo = Math.min(8.0, +(this.combo + bumpCombo).toFixed(2));
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.comboTimer = 5.5;
    const gained = Math.round(basePts * this.combo);
    this.score += gained;
    return gained;
  }

  rollUpgradeChoices() {
    const pool = [...UPGRADES];
    const out = [];
    while (out.length < 3 && pool.length) {
      const idx = Math.floor(Math.random() * pool.length);
      out.push(pool.splice(idx, 1)[0]);
    }
    this.upgradeChoices = out;
    this.waveState = 'upgrade';
    return out;
  }

  applyUpgrade(id, player, weaponMgr) {
    if (id === 'dmg') weaponMgr.damageMult *= 1.2;
    else if (id === 'rate') weaponMgr.fireRateMult *= 1.18;
    else if (id === 'crit') weaponMgr.critMult *= 1.35;
    else if (id === 'ammo') {
      weaponMgr.ammoBonus = (weaponMgr.ammoBonus || 0) + 0.35;
      weaponMgr.refillAll();
    } else if (id === 'shield') {
      player.maxShield += 30;
      player.shield = player.maxShield;
      player.hp = player.maxHp;
    } else if (id === 'balls') {
      weaponMgr.addBalls('ultra', 4);
      weaponMgr.addBalls('master', 1);
      weaponMgr.addBalls('great', 5);
    }
  }

  getRank() {
    if (this.score >= 45000) return { tier: 'S+', label: 'APEX KILLER' };
    if (this.score >= 25000) return { tier: 'S',  label: 'HEADHUNTER' };
    if (this.score >= 12000) return { tier: 'A',  label: 'BOUNTY SLAYER' };
    if (this.score >= 5500)  return { tier: 'B',  label: 'FIELD HUNTER' };
    return { tier: 'C', label: 'FRESH BLOOD' };
  }

  getLeaderboard() {
    try {
      const raw = localStorage.getItem(LB_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch { return []; }
  }

  saveScore(name = 'RANGER') {
    const list = this.getLeaderboard();
    list.push({
      name: (name || 'RANGER').toUpperCase().slice(0, 12),
      score: this.score,
      wave: this.wave,
      captures: this.captures,
      kills: this.kills,
      shiny: this.shinyCount,
      date: new Date().toLocaleDateString(),
    });
    list.sort((a, b) => b.score - a.score);
    const trimmed = list.slice(0, 8);
    try { localStorage.setItem(LB_KEY, JSON.stringify(trimmed)); } catch {}
    return trimmed;
  }
}
