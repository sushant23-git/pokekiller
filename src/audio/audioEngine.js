// Procedural Cinematic Web Audio Engine for AETHER BREACH
// Pure Web Audio API synthesis + HRTF 3D spatial PannerNodes
// Zero copyrighted music or external audio assets required!
// Includes: weapon FX, Poké Ball launch/bounce/wiggle/capture fanfare, unique creature calls,
// elemental hits, footsteps, boss entrance drop, biome ambience, and adaptive pulsing music!

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.ambGain = null;
    this.muted = false;
    this.ready = false;
    this.musicTimer = null;
    this.musicStep = 0;
    this.currentBiome = 0;
    this.intensity = 0.25; // 0..1 adaptive combat intensity
    this.bossActive = false;
    this.noiseBuffer = null;
  }

  unlock() {
    if (this.ready) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.72;
    this.master.connect(this.ctx.destination);

    // Subtle master limiter/compressor
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.ratio.value = 5;
    comp.connect(this.master);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.85;
    this.sfxGain.connect(comp);

    this.ambGain = this.ctx.createGain();
    this.ambGain.gain.value = 0.24;
    this.ambGain.connect(comp);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.26;
    this.musicGain.connect(comp);

    // Shared white noise buffer
    const sr = this.ctx.sampleRate;
    this.noiseBuffer = this.ctx.createBuffer(1, sr * 2, sr);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    this._startAmbience();
    this._startMusic();
    this.ready = true;
  }

  setMute(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.72;
  }

  updateListener(pos, yaw, pitch) {
    if (!this.ready) return;
    const L = this.ctx.listener;
    const fx = -Math.sin(yaw) * Math.cos(pitch);
    const fy = Math.sin(pitch);
    const fz = -Math.cos(yaw) * Math.cos(pitch);
    const t = this.ctx.currentTime;
    if (L.positionX) {
      L.positionX.setTargetAtTime(pos[0], t, 0.04);
      L.positionY.setTargetAtTime(pos[1], t, 0.04);
      L.positionZ.setTargetAtTime(pos[2], t, 0.04);
      L.forwardX.setTargetAtTime(fx, t, 0.04);
      L.forwardY.setTargetAtTime(fy, t, 0.04);
      L.forwardZ.setTargetAtTime(fz, t, 0.04);
      L.upX.setTargetAtTime(0, t, 0.04);
      L.upY.setTargetAtTime(1, t, 0.04);
      L.upZ.setTargetAtTime(0, t, 0.04);
    }
  }

  setBiome(biomeIdx, bossActive = false, intensity = 0.3) {
    const idx = Number.isFinite(Number(biomeIdx)) ? Math.abs(Math.floor(Number(biomeIdx))) % 5 : 0;
    this.currentBiome = idx;
    this.bossActive = bossActive;
    this.intensity = Math.max(0.15, Math.min(1, intensity));
    if (this.ambFilter && this.ctx) {
      const freqs = [240, 620, 420, 340, 520];
      this.ambFilter.frequency.setTargetAtTime(freqs[idx] ?? 320, this.ctx.currentTime, 0.6);
    }
  }

  _makePanner(pos) {
    if (!pos) return this.sfxGain;
    const p = this.ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = 5;
    p.maxDistance = 85;
    p.rolloffFactor = 1.1;
    p.positionX.value = pos[0];
    p.positionY.value = pos[1];
    p.positionZ.value = pos[2];
    p.connect(this.sfxGain);
    return p;
  }

  _tone(freq0, freq1, dur, type = 'sine', vol = 0.2, dest = null, delay = 0) {
    if (!this.ready) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq0), t);
    if (freq1 && freq1 !== freq0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq1), t + dur);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.015, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(dest || this.sfxGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  _noise(dur, filterFreq = 1200, filterType = 'bandpass', vol = 0.2, dest = null, q = 1.0, delay = 0) {
    if (!this.ready || !this.noiseBuffer) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.setValueAtTime(filterFreq, t);
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(dest || this.sfxGain);
    src.start(t, Math.random() * 1.2, dur + 0.02);
  }

  _startAmbience() {
    // Soft filtered air/facility hum bed
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 260;
    f.Q.value = 1.4;
    this.ambFilter = f;
    src.connect(f);
    f.connect(this.ambGain);
    src.start();
    // Low lab drone oscillator
    const hum = this.ctx.createOscillator();
    const hg = this.ctx.createGain();
    hum.type = 'sine';
    hum.frequency.value = 54;
    hg.gain.value = 0.14;
    hum.connect(hg);
    hg.connect(this.ambGain);
    hum.start();
  }

  _startMusic() {
    // Original adaptive pulsing sci-fi synth groove (shifts key & urgency by biome/boss!)
    const scales = [
      [110, 130.8, 146.8, 164.8, 196, 220],   // Lab (A minor sci-fi)
      [130.8, 146.8, 164.8, 196, 220, 261.6], // Forest (C pentatonic wonder)
      [98, 116.5, 130.8, 146.8, 174.6, 196],  // Crystal Cavern (G minor shimmer)
      [123.5, 146.8, 164.8, 185, 220, 246.9], // Arena (B minor drive)
      [82.4, 98, 110, 123.5, 146.8, 164.8],   // Extremes / Legendary (E minor epic)
    ];
    const stepMs = 200;
    this.musicTimer = setInterval(() => {
      if (!this.ready || this.muted || this.ctx.state !== 'running') return;
      const sc = scales[this.currentBiome % scales.length];
      const s = this.musicStep++;
      const t = this.ctx.currentTime;
      const bossBoost = this.bossActive ? 1.45 : 1.0;

      // Sub pulse bass on beats
      if (s % 2 === 0 && (this.bossActive || s % 4 === 0 || this.intensity > 0.45)) {
        const note = sc[(s % 8 === 0) ? 0 : (s % 8 === 4 ? 2 : 0)] * (this.bossActive ? 0.5 : 0.5);
        this._tone(note, note * 0.96, 0.19, this.bossActive ? 'sawtooth' : 'triangle', 0.13 * bossBoost, this.musicGain);
      }

      // Soft melodic arpeggio
      if (this.intensity > 0.22 || s % 4 === 0) {
        const idx = (s * 3 + (this.currentBiome === 2 ? 2 : 0)) % sc.length;
        const arpF = sc[idx] * (this.currentBiome === 2 ? 2.0 : 1.0);
        const vol = (this.bossActive ? 0.085 : 0.055) * (0.5 + this.intensity * 0.7);
        this._tone(arpF, arpF, 0.16, this.bossActive ? 'square' : 'sine', vol, this.musicGain);
      }

      // Subtle percussive kick/hat when fighting
      if (this.bossActive || this.intensity > 0.5) {
        if (s % 4 === 0) this._tone(115, 38, 0.14, 'sine', 0.22 * bossBoost, this.musicGain);
        if (s % 2 === 1) this._noise(0.05, 6500, 'highpass', 0.045, this.musicGain, 0.8);
      }

      // Rare atmospheric shimmer chime in cavern
      if (this.currentBiome === 2 && s % 12 === 0 && t > 0) {
        this._tone(sc[4] * 4, sc[4] * 4, 0.55, 'sine', 0.04, this.musicGain);
      }
    }, stepMs);
  }

  // --- Weapon & Action SFX ---
  playWeaponFire(weaponId) {
    if (!this.ready) return;
    if (weaponId === 'capture_launcher') {
      this._tone(210, 620, 0.14, 'triangle', 0.26);
      this._tone(480, 120, 0.18, 'sine', 0.22, null, 0.02);
      this._noise(0.11, 2200, 'bandpass', 0.16, null, 2.0);
    } else if (weaponId === 'arc_volt') {
      this._tone(960, 260, 0.09, 'sawtooth', 0.14);
      this._noise(0.08, 4200, 'highpass', 0.18);
    } else if (weaponId === 'hydro_cryo') {
      this._noise(0.16, 1500, 'bandpass', 0.24, null, 1.2);
      this._tone(520, 180, 0.13, 'triangle', 0.15);
    } else if (weaponId === 'pyro_flare') {
      this._tone(165, 52, 0.28, 'sawtooth', 0.24);
      this._noise(0.24, 650, 'lowpass', 0.3);
    }
  }

  playReload() {
    this._tone(340, 480, 0.08, 'square', 0.09);
    this._tone(520, 740, 0.09, 'square', 0.09, null, 0.16);
    this._tone(680, 420, 0.07, 'triangle', 0.12, null, 0.34);
  }

  playDryFire() {
    this._tone(920, 260, 0.045, 'square', 0.07);
    this._noise(0.03, 3200, 'highpass', 0.06);
  }

  playNova() {
    this._tone(140, 980, 0.35, 'sawtooth', 0.25);
    this._tone(88, 36, 0.65, 'sine', 0.42, null, 0.1);
    this._noise(0.55, 1800, 'bandpass', 0.32, null, 0.7, 0.08);
    this._tone(523, 1046, 0.45, 'triangle', 0.16, null, 0.18);
  }

  playDash() {
    this._noise(0.18, 900, 'bandpass', 0.16, null, 0.9);
    this._tone(240, 110, 0.15, 'sine', 0.1);
  }

  playFootstep(sprint = false) {
    this._noise(0.06, sprint ? 420 : 280, 'lowpass', sprint ? 0.12 : 0.07);
  }

  playHit(crit = false, eff = 1.0, pos = null) {
    const dest = pos ? this._makePanner(pos) : this.sfxGain;
    if (crit) {
      this._tone(1180, 1680, 0.08, 'triangle', 0.2);
      this._tone(640, 320, 0.09, 'square', 0.12);
    } else if (eff > 1.2) {
      this._tone(740, 1040, 0.09, 'triangle', 0.18, dest);
    } else {
      this._tone(420, 190, 0.06, 'sine', 0.12, dest);
    }
  }

  // --- Capture Mechanics SFX ---
  playBallBounce(pos) {
    const dest = this._makePanner(pos);
    this._tone(680, 420, 0.07, 'sine', 0.16, dest);
  }

  playCaptureWiggle(pos, shakeIndex = 1) {
    const dest = this._makePanner(pos);
    const base = 320 + shakeIndex * 90;
    this._tone(base, base * 1.18, 0.11, 'triangle', 0.22, dest);
    this._tone(base * 1.5, base * 1.2, 0.08, 'sine', 0.1, dest, 0.04);
  }

  playCaptureSuccess(shiny = false) {
    // Original bright heroic chord chime (sparkly arpeggio, zero copyrighted melody!)
    const notes = shiny ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [440, 554.37, 659.25, 880];
    notes.forEach((f, i) => {
      this._tone(f, f * 1.01, 0.34, 'triangle', 0.22, this.sfxGain, i * 0.085);
      this._tone(f * 2, f * 2, 0.22, 'sine', 0.08, this.sfxGain, i * 0.085);
    });
    this._tone(100, 160, 0.14, 'sine', 0.18);
  }

  playCaptureBreak(pos) {
    const dest = this._makePanner(pos);
    this._tone(540, 140, 0.22, 'sawtooth', 0.18, dest);
    this._noise(0.16, 2600, 'highpass', 0.16, dest);
  }

  // --- Creature Vocalizations & Combat SFX ---
  playCreatureCry(speciesId, pos, rage = false) {
    const dest = this._makePanner(pos);
    const m = rage ? 0.82 : 1.0;
    if (speciesId === 'charizard') {
      this._tone(145 * m, 58 * m, 0.55, 'sawtooth', 0.28, dest);
      this._noise(0.45, 580, 'bandpass', 0.22, dest, 0.7);
    } else if (speciesId === 'lucario') {
      this._tone(340 * m, 620 * m, 0.24, 'triangle', 0.18, dest);
      this._tone(520 * m, 280 * m, 0.2, 'sine', 0.12, dest, 0.08);
    } else if (speciesId === 'blastoise') {
      this._tone(160 * m, 95 * m, 0.36, 'sawtooth', 0.22, dest);
      this._noise(0.28, 460, 'lowpass', 0.2, dest);
    } else if (speciesId === 'venusaur') {
      this._tone(125 * m, 82 * m, 0.42, 'triangle', 0.24, dest);
      this._noise(0.32, 340, 'lowpass', 0.16, dest);
    } else {
      this._tone(260 * m, 170 * m, 0.22, 'triangle', 0.16, dest);
    }
  }

  playBossIntro() {
    this._tone(92, 42, 1.35, 'sawtooth', 0.34);
    this._tone(184, 92, 1.1, 'triangle', 0.2, null, 0.08);
    this._noise(1.0, 420, 'lowpass', 0.28);
    this._tone(440, 220, 0.6, 'square', 0.1, null, 0.55);
  }

  playPlayerHurt() {
    this._tone(150, 58, 0.2, 'sawtooth', 0.28);
    this._noise(0.14, 700, 'lowpass', 0.24);
  }

  playWaveClear() {
    [392, 493.88, 587.33, 783.99].forEach((f, i) => {
      this._tone(f, f, 0.32, 'triangle', 0.18, this.sfxGain, i * 0.1);
    });
  }

  playPickup() {
    this._tone(587, 880, 0.12, 'sine', 0.18);
    this._tone(880, 1174, 0.14, 'triangle', 0.14, null, 0.08);
  }

  destroy() {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.ctx?.close().catch(() => {});
  }
}
